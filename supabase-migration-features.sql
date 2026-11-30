-- Qatra features migration (2026-11-30): donor consent+city, feedback, availability toggle, public counters
-- 1) donor consent columns (city column already exists)
alter table public.donors add column if not exists phone_public_consent boolean not null default false;
alter table public.donors add column if not exists consent_at timestamptz;

-- 2) feedback table: anon insert only, staff reads/marks via RPC
create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  name text,
  contact text,
  message text not null,
  handled boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.feedback enable row level security;
drop policy if exists feedback_insert on public.feedback;
create policy feedback_insert on public.feedback for insert to anon, authenticated
  with check (char_length(message) between 3 and 2000
              and char_length(coalesce(name,'')) <= 80
              and char_length(coalesce(contact,'')) <= 120);
grant insert on public.feedback to anon, authenticated;

-- 3) staff RPCs for feedback
create or replace function public.admin_feedback(p_handled boolean default null)
returns table (id uuid, name text, contact text, message text, handled boolean, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query select f.id, f.name, f.contact, f.message, f.handled, f.created_at
    from public.feedback f
    where p_handled is null or f.handled = p_handled
    order by f.created_at desc limit 500;
end $$;

create or replace function public.admin_mark_feedback(p_id uuid, p_handled boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.feedback set handled = p_handled where id = p_id;
end $$;

-- 4) staff availability toggle for the people panel
create or replace function public.admin_set_donor_availability(p_user uuid, p_available boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.donors set available = p_available where user_id = p_user;
  if not found then raise exception 'donor not found'; end if;
end $$;

revoke execute on function public.admin_feedback(boolean), public.admin_mark_feedback(uuid, boolean), public.admin_set_donor_availability(uuid, boolean) from public, anon;
grant execute on function public.admin_feedback(boolean), public.admin_mark_feedback(uuid, boolean), public.admin_set_donor_availability(uuid, boolean) to authenticated;

-- 5) public homepage counters (aggregate numbers only)
create or replace function public.public_stats()
returns json language sql stable security definer set search_path = '' as $$
  select json_build_object(
    'donors', (select count(*) from public.donors),
    'available', (select count(*) from public.donors where available),
    'govs', (select count(distinct gov) from public.donors),
    'fulfilled', (select count(*) from public.requests where status = 'fulfilled' and not is_demo)
  )
$$;
grant execute on function public.public_stats() to anon, authenticated;

-- 6) donor profile gains city + consent (drop+create: parameter list changes)
drop function public.save_my_donor(text,text,text,boolean,date);
create function public.save_my_donor(p_name text, p_blood text, p_gov text, p_available boolean, p_last date, p_city text default null, p_consent boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'login required'; end if;
  if p_blood not in ('O-','O+','A-','A+','B-','B+','AB-','AB+') then raise exception 'bad blood type'; end if;
  if coalesce(trim(p_gov),'') = '' then raise exception 'bad gov'; end if;
  if p_last is not null and p_last > current_date then raise exception 'bad date'; end if;
  insert into public.profiles (id, full_name) values (uid, left(coalesce(p_name,''), 80))
    on conflict (id) do update set full_name = coalesce(nullif(left(coalesce(p_name,''),80),''), public.profiles.full_name);
  insert into public.donors (user_id, blood_type, gov, city, available, last_donation, phone_public_consent, consent_at)
    values (uid, p_blood, p_gov, left(coalesce(p_city,''), 80), coalesce(p_available, true), p_last, coalesce(p_consent,false), case when p_consent then now() else null end)
    on conflict (user_id) do update set blood_type = excluded.blood_type, gov = excluded.gov,
      city = excluded.city, available = excluded.available, last_donation = excluded.last_donation,
      phone_public_consent = excluded.phone_public_consent,
      consent_at = case when excluded.phone_public_consent and not public.donors.phone_public_consent then now()
                        when not excluded.phone_public_consent then null
                        else public.donors.consent_at end;
end $$;
revoke execute on function public.save_my_donor(text,text,text,boolean,date,text,boolean) from public, anon;
grant execute on function public.save_my_donor(text,text,text,boolean,date,text,boolean) to authenticated;

drop function public.my_donor();
create function public.my_donor()
returns table (blood_type text, gov text, city text, available boolean, last_donation date, phone_public_consent boolean)
language sql stable security definer set search_path = '' as $$
  select d.blood_type, d.gov, d.city, d.available, d.last_donation, d.phone_public_consent from public.donors d where d.user_id = auth.uid()
$$;
revoke execute on function public.my_donor() from public, anon;
grant execute on function public.my_donor() to authenticated;
