-- Business owner accounts (owner's decision, 2026-12-02).
-- 1. When a listing is approved, the contact email gets a LocalScout account (made by the partner-email server function)
--    and is linked to the listing in restaurant_owners. Sign-in is the same emailed code members use, no password.
-- 2. Each owner gets a free member pass while their listing is active. It's an entitlement with source
--    'partner:<listing id>', kept in step by the triggers below: pausing, ending or deleting the listing removes it.
-- 3. Owners edit their own listing (name, address and map pin, offer, hours, photo, description, phone, website).
--    Changes go live right away. No staff PINs or visit tracking: those stay parked.
-- Safe to run more than once.

-- ---------- Free partner pass ----------
create or replace function private.sync_partner_pass(p_user uuid, p_restaurant uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_source text := 'partner:' || p_restaurant::text;
begin
  if exists (select 1 from public.restaurant_owners o join public.restaurants r on r.id = o.restaurant_id
             where o.user_id = p_user and o.restaurant_id = p_restaurant and r.status = 'active') then
    insert into public.entitlements (user_id, feature, source, access_expires_at)
      values (p_user, 'membership', v_source, '2099-12-31T00:00:00Z')
      on conflict (user_id, feature, source) do update set access_expires_at = excluded.access_expires_at, grace_expires_at = null, updated_at = now();
  else
    delete from public.entitlements where user_id = p_user and feature = 'membership' and source = v_source;
  end if;
end $$;
revoke all on function private.sync_partner_pass(uuid, uuid) from public;

create or replace function private.partner_pass_on_owner_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op in ('DELETE', 'UPDATE') then perform private.sync_partner_pass(old.user_id, old.restaurant_id); end if;
  if tg_op in ('INSERT', 'UPDATE') then perform private.sync_partner_pass(new.user_id, new.restaurant_id); end if;
  return null;
end $$;
revoke all on function private.partner_pass_on_owner_change() from public;
create or replace trigger restaurant_owners_partner_pass after insert or update or delete on public.restaurant_owners
  for each row execute function private.partner_pass_on_owner_change();

create or replace function private.partner_pass_on_status_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare o record;
begin
  for o in select user_id from public.restaurant_owners where restaurant_id = new.id loop
    perform private.sync_partner_pass(o.user_id, new.id);
  end loop;
  return null;
end $$;
revoke all on function private.partner_pass_on_status_change() from public;
create or replace trigger restaurants_partner_pass after update of status on public.restaurants
  for each row when (old.status is distinct from new.status) execute function private.partner_pass_on_status_change();
-- Deleting a listing deletes its restaurant_owners rows (on delete cascade), which fires the owner trigger above.

-- ---------- Linking owners to listings ----------
-- Server only (partner-email, kind 'approved'): link the account with this email to the listing. Returns false if
-- there's no account with that email yet.
create or replace function public.link_restaurant_owner(p_restaurant uuid, p_email text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare uid uuid;
begin
  select id into uid from auth.users where lower(email) = lower(btrim(p_email)) limit 1;
  if uid is null then return false; end if;
  insert into public.restaurant_owners (user_id, restaurant_id) values (uid, p_restaurant) on conflict do nothing;
  return true;
end $$;
revoke all on function public.link_restaurant_owner(uuid, text) from public, anon, authenticated;
grant execute on function public.link_restaurant_owner(uuid, text) to service_role;

-- On every sign-in the website calls this: link the account to every listing whose contact email matches it, and
-- unlink listings whose contact email has since changed to someone else.
create or replace function public.claim_owner_restaurants() returns int
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); v_email text; n int;
begin
  if uid is null then return 0; end if;
  select lower(email) into v_email from auth.users where id = uid;
  if v_email is null or v_email = '' then return 0; end if;
  delete from public.restaurant_owners o
    where o.user_id = uid
      and not exists (select 1 from public.restaurant_contacts c where c.restaurant_id = o.restaurant_id and lower(btrim(c.email)) = v_email);
  insert into public.restaurant_owners (user_id, restaurant_id)
    select uid, c.restaurant_id from public.restaurant_contacts c where lower(btrim(c.email)) = v_email
    on conflict do nothing;
  select count(*) into n from public.restaurant_owners where user_id = uid;
  return n;
end $$;

-- When an admin changes a listing's contact email, the old email's account loses the listing (and its free pass) at once.
create or replace function private.unlink_old_owners() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.restaurant_owners o
    using auth.users u
    where o.restaurant_id = coalesce(new.restaurant_id, old.restaurant_id) and u.id = o.user_id
      and (tg_op = 'DELETE' or lower(u.email) is distinct from lower(btrim(new.email)));
  return null;
end $$;
revoke all on function private.unlink_old_owners() from public;
create or replace trigger restaurant_contacts_unlink_owners after update of email or delete on public.restaurant_contacts
  for each row execute function private.unlink_old_owners();

-- Admin "Send Owner Invite": when the welcome email last went out for a listing. A new contact email starts uninvited.
alter table public.restaurant_contacts add column if not exists owner_invited_at timestamptz;
create or replace function private.reset_owner_invite() returns trigger
language plpgsql set search_path = '' as $$
begin
  if lower(btrim(coalesce(new.email, ''))) is distinct from lower(btrim(coalesce(old.email, ''))) then new.owner_invited_at := null; end if;
  return new;
end $$;
revoke all on function private.reset_owner_invite() from public;
create or replace trigger restaurant_contacts_reset_invite before update of email on public.restaurant_contacts
  for each row execute function private.reset_owner_invite();

-- ---------- The owner's listings ----------
create or replace function public.owner_listings() returns json
language sql stable security definer set search_path = '' as $$
  select coalesce(json_agg(json_build_object(
    'id', r.id, 'kind', r.kind, 'name', r.name, 'status', r.status, 'cuisine', r.cuisine, 'description', r.description,
    'offer_text', r.offer_text, 'hours', r.hours, 'hours_json', r.hours_json, 'phone', r.phone, 'website_url', r.website_url,
    'address_line1', r.address_line1, 'address_line2', r.address_line2, 'city', r.city, 'state', r.state, 'zip', r.zip,
    'lat', r.lat, 'lng', r.lng, 'photo_url', r.photo_url
  ) order by r.name), '[]'::json)
  from public.restaurants r
  join public.restaurant_owners o on o.restaurant_id = r.id and o.user_id = auth.uid();
$$;

-- Owners save their listing. Only these fields; status, featured, founding and type stay with admins.
create or replace function public.owner_save_listing(p_restaurant uuid, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t text;
  v_name text := btrim(coalesce(p->>'name', ''));
  v_offer text := btrim(coalesce(p->>'offer_text', ''));
  v_desc text := btrim(coalesce(p->>'description', ''));
  v_photo text := nullif(btrim(coalesce(p->>'photo_url', '')), '');
  v_site text := nullif(btrim(coalesce(p->>'website_url', '')), '');
  v_lat double precision := nullif(p->>'lat', '')::double precision;
  v_lng double precision := nullif(p->>'lng', '')::double precision;
  v_hours jsonb := case when jsonb_typeof(p->'hours_json') = 'array' and jsonb_array_length(p->'hours_json') > 0 then p->'hours_json' else null end;
begin
  if not private.owns_restaurant(p_restaurant) then raise exception 'not_allowed' using errcode = 'P0001'; end if;
  if v_name = '' or length(v_name) > 120 then raise exception 'invalid_name' using errcode = 'P0001'; end if;
  if v_offer = '' or length(v_offer) > 120 then raise exception 'invalid_offer' using errcode = 'P0001'; end if;
  if length(v_desc) > 1000 then raise exception 'invalid_description' using errcode = 'P0001'; end if;
  foreach t in array array['phone', 'address_line1', 'address_line2', 'city', 'state', 'zip', 'hours', 'cuisine'] loop
    if length(coalesce(p->>t, '')) > 300 then raise exception 'invalid_%', t using errcode = 'P0001'; end if;
  end loop;
  if v_site is not null and (length(v_site) > 300 or v_site !~* '^https?://') then raise exception 'invalid_website' using errcode = 'P0001'; end if;
  if v_lat is null or v_lng is null or v_lat not between -90 and 90 or v_lng not between -180 and 180 then raise exception 'invalid_location' using errcode = 'P0001'; end if;
  -- Photos: the one already on the listing, or one the owner uploaded to owners/<listing id>/.
  if v_photo is not null
     and v_photo is distinct from (select photo_url from public.restaurants where id = p_restaurant)
     and v_photo !~ ('^https://mroiimqqklitidpzaqnk\.supabase\.co/storage/v1/object/public/restaurant-photos/owners/' || p_restaurant::text || '/') then
    raise exception 'invalid_photo' using errcode = 'P0001';
  end if;
  update public.restaurants set
    name = v_name, offer_text = v_offer, description = nullif(v_desc, ''),
    cuisine = nullif(btrim(coalesce(p->>'cuisine', '')), ''),
    phone = nullif(btrim(coalesce(p->>'phone', '')), ''), website_url = v_site,
    address_line1 = nullif(btrim(coalesce(p->>'address_line1', '')), ''), address_line2 = nullif(btrim(coalesce(p->>'address_line2', '')), ''),
    city = nullif(btrim(coalesce(p->>'city', '')), ''), state = nullif(btrim(coalesce(p->>'state', '')), ''), zip = nullif(btrim(coalesce(p->>'zip', '')), ''),
    address = nullif(btrim(coalesce(p->>'address', '')), ''),
    lat = v_lat, lng = v_lng,
    -- Hours: the picker wins. Left empty, hours typed before the picker existed are kept; picked hours cleared are removed.
    hours_json = v_hours,
    hours = case when v_hours is not null then nullif(btrim(coalesce(p->>'hours', '')), '') when hours_json is not null then null else hours end,
    photo_url = v_photo, updated_at = now()
  where id = p_restaurant;
end $$;

revoke all on function public.claim_owner_restaurants() from public, anon;
revoke all on function public.owner_listings() from public, anon;
revoke all on function public.owner_save_listing(uuid, jsonb) from public, anon;
grant execute on function public.claim_owner_restaurants() to authenticated;
grant execute on function public.owner_listings() to authenticated;
grant execute on function public.owner_save_listing(uuid, jsonb) to authenticated;
