-- Business types: LocalScout lists local businesses (health and wellness, for now) as well as restaurants.
-- 1. Every listing and every partner application has a kind: 'restaurant' or 'business'. Existing rows become 'restaurant'.
-- 2. The tables keep their names. For a business, the cuisine column holds its service type (Hair Salon, Gym & Fitness...),
--    so the admin form, filters and map work for both kinds without new columns.
-- 3. submit_partner_application takes p_kind (default 'restaurant', so older pages keep working).
-- Safe to run more than once. Nothing here drops or rewrites existing data.

alter table public.restaurants add column if not exists kind text not null default 'restaurant';
alter table public.partner_applications add column if not exists kind text not null default 'restaurant';

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'restaurants_kind_check') then
    alter table public.restaurants add constraint restaurants_kind_check check (kind in ('restaurant', 'business'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'partner_applications_kind_check') then
    alter table public.partner_applications add constraint partner_applications_kind_check check (kind in ('restaurant', 'business'));
  end if;
end $$;

-- Replaces the 23-argument version (20261106040000_phones_and_hours.sql) with one that also takes p_kind.
drop function if exists public.submit_partner_application(text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, jsonb);

create or replace function public.submit_partner_application(
  p_restaurant_name text, p_contact_name text, p_contact_reach text, p_description text,
  p_address text default null, p_district text default null, p_cuisine text default null, p_proposed_offer text default null,
  p_slow_nights text default null, p_hp text default null, p_first_name text default null, p_last_name text default null,
  p_phone text default null, p_email text default null, p_address_line1 text default null, p_address_line2 text default null,
  p_city text default null, p_state text default null, p_zip text default null, p_website text default null,
  p_public_phone text default null, p_hours text default null, p_hours_json jsonb default null, p_kind text default 'restaurant'
) returns void
language plpgsql security definer set search_path to ''
as $function$
declare
  v_name text := btrim(coalesce(p_restaurant_name, ''));
  v_reach text := btrim(coalesce(p_contact_reach, ''));
  v_kind text := case when p_kind = 'business' then 'business' else 'restaurant' end;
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
     public_phone, hours, hours_json)
  values (
    v_kind, v_name, btrim(p_contact_name), v_reach, btrim(p_description),
    nullif(btrim(p_address), ''), nullif(btrim(p_district), ''), nullif(btrim(p_cuisine), ''),
    nullif(btrim(p_proposed_offer), ''), nullif(btrim(p_slow_nights), ''),
    nullif(btrim(p_first_name), ''), nullif(btrim(p_last_name), ''), nullif(btrim(p_phone), ''), nullif(btrim(p_email), ''),
    nullif(btrim(p_address_line1), ''), nullif(btrim(p_address_line2), ''), nullif(btrim(p_city), ''),
    nullif(upper(btrim(p_state)), ''), nullif(btrim(p_zip), ''), nullif(btrim(p_website), ''),
    nullif(btrim(p_public_phone), ''), nullif(btrim(p_hours), ''),
    case when jsonb_typeof(p_hours_json) = 'array' and jsonb_array_length(p_hours_json) between 1 and 7 then p_hours_json end
  );
end $function$;

revoke all on function public.submit_partner_application(text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, jsonb, text) from public;
grant execute on function public.submit_partner_application(text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text, jsonb, text) to anon, authenticated;
