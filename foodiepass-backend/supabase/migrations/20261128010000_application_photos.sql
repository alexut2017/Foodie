-- Application photos: a restaurant or business can attach the photo it wants on its listing when it applies.
-- 1. Anyone filling out the form can upload to applications/ in the restaurant-photos bucket. The bucket already allows
--    only JPG, PNG and WebP under 5 MB. Nobody but admins can change or remove those files.
-- 2. partner_applications.photo_url holds the uploaded photo; Create Listing in admin carries it over to the listing.
-- 3. submit_partner_application takes p_photo_url and only keeps URLs in this project's applications/ folder.
-- Safe to run more than once.

alter table public.partner_applications add column if not exists photo_url text;

do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'applicants upload application photos') then
    create policy "applicants upload application photos" on storage.objects for insert to anon, authenticated
      with check (bucket_id = 'restaurant-photos' and (storage.foldername(name))[1] = 'applications');
  end if;
end $$;

-- Replaces the 24-argument version (20261128000000_business_types.sql) with one that also takes p_photo_url.
drop function if exists public.submit_partner_application(text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, jsonb, text);

create or replace function public.submit_partner_application(
  p_restaurant_name text, p_contact_name text, p_contact_reach text, p_description text,
  p_address text default null, p_district text default null, p_cuisine text default null, p_proposed_offer text default null,
  p_slow_nights text default null, p_hp text default null, p_first_name text default null, p_last_name text default null,
  p_phone text default null, p_email text default null, p_address_line1 text default null, p_address_line2 text default null,
  p_city text default null, p_state text default null, p_zip text default null, p_website text default null,
  p_public_phone text default null, p_hours text default null, p_hours_json jsonb default null, p_kind text default 'restaurant',
  p_photo_url text default null
) returns void
language plpgsql security definer set search_path to ''
as $function$
declare
  v_name text := btrim(coalesce(p_restaurant_name, ''));
  v_reach text := btrim(coalesce(p_contact_reach, ''));
  v_kind text := case when p_kind = 'business' then 'business' else 'restaurant' end;
  v_photo text := case when p_photo_url ~ '^https://[a-z0-9]+\.supabase\.co/storage/v1/object/public/restaurant-photos/applications/[A-Za-z0-9-]+\.(jpeg|jpg|png|webp)$' then p_photo_url end;
begin
  if coalesce(p_hp, '') <> '' then return; end if;
  if v_name = '' or v_reach = '' or btrim(coalesce(p_contact_name, '')) = '' or btrim(coalesce(p_description, '')) = '' then
    raise exception 'invalid_application' using errcode = 'P0001';
  end if;
  if (select count(*) from public.partner_applications where created_at > now() - interval '1 hour') >= 30 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.partner_applications
    where lower(restaurant_name) = lower(v_name) and lower(contact_reach) = lower(v_reach)
      and created_at > now() - interval '1 day'
  ) then return; end if;
  insert into public.partner_applications
    (kind, restaurant_name, contact_name, contact_reach, description, address, district_text, cuisine, proposed_offer, slow_nights,
     first_name, last_name, phone, email, address_line1, address_line2, city, state, zip, website_url,
     public_phone, hours, hours_json, photo_url)
  values (
    v_kind, v_name, btrim(p_contact_name), v_reach, btrim(p_description),
    nullif(btrim(p_address), ''), nullif(btrim(p_district), ''), nullif(btrim(p_cuisine), ''),
    nullif(btrim(p_proposed_offer), ''), nullif(btrim(p_slow_nights), ''),
    nullif(btrim(p_first_name), ''), nullif(btrim(p_last_name), ''), nullif(btrim(p_phone), ''), nullif(btrim(p_email), ''),
    nullif(btrim(p_address_line1), ''), nullif(btrim(p_address_line2), ''), nullif(btrim(p_city), ''),
    nullif(upper(btrim(p_state)), ''), nullif(btrim(p_zip), ''), nullif(btrim(p_website), ''),
    nullif(btrim(p_public_phone), ''), nullif(btrim(p_hours), ''),
    case when jsonb_typeof(p_hours_json) = 'array' and jsonb_array_length(p_hours_json) between 1 and 7 then p_hours_json end,
    v_photo
  );
end $function$;

revoke all on function public.submit_partner_application(text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, jsonb, text, text) from public;
grant execute on function public.submit_partner_application(text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, jsonb, text, text) to anon, authenticated;
