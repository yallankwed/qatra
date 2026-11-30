-- Qatra donors v2 (2026-11-30): account-free donor registration (Mohamed's decision 23:50).
-- donors reshaped self-contained; user_id kept nullable so legacy auth RPCs keep working.
-- DB has 0 donors, recreate is lossless. Returns the edit token as the donor's personal link key.
drop table public.donors;
create table public.donors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete cascade,
  full_name text,
  phone text check (phone is null or phone ~ '^01[0-9]{9}$'),
  blood_type text not null check (blood_type in ('O-','O+','A-','A+','B-','B+','AB-','AB+')),
  gov text not null,
  city text,
  available boolean not null default true,
  last_donation date,
  phone_public_consent boolean not null default false,
  consent_at timestamptz,
  edit_token uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  unique (user_id)
);
create unique index donors_phone_unique on public.donors (phone) where phone is not null;
create index donors_matching on public.donors (blood_type, gov) where available;
alter table public.donors enable row level security;
create policy donors_self on public.donors for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.donors to authenticated;

-- anonymous registration (form-only, no account). Returns the edit token for the personal link.
create or replace function public.register_donor(p_name text, p_phone text, p_blood text, p_gov text, p_city text default null, p_last date default null, p_consent boolean default false)
returns uuid language plpgsql security definer set search_path = '' as $$
declare tok uuid;
begin
  if coalesce(trim(p_name),'') = '' then raise exception 'bad name'; end if;
  if p_phone !~ '^01[0-9]{9}$' then raise exception 'bad phone'; end if;
  if p_blood not in ('O-','O+','A-','A+','B-','B+','AB-','AB+') then raise exception 'bad blood type'; end if;
  if coalesce(trim(p_gov),'') = '' then raise exception 'bad gov'; end if;
  if p_last is not null and p_last > current_date then raise exception 'bad date'; end if;
  if exists (select 1 from public.donors where phone = p_phone) then raise exception 'phone already registered'; end if;
  insert into public.donors (full_name, phone, blood_type, gov, city, last_donation, phone_public_consent, consent_at)
    values (left(trim(p_name), 80), p_phone, p_blood, trim(p_gov), nullif(left(coalesce(trim(p_city),''),80),''), p_last,
            coalesce(p_consent,false), case when p_consent then now() else null end)
    returning edit_token into tok;
  return tok;
end $$;
revoke execute on function public.register_donor(text,text,text,text,text,date,boolean) from public;
grant execute on function public.register_donor(text,text,text,text,text,date,boolean) to anon, authenticated;

-- personal link read (token's own row only)
create or replace function public.donor_by_token(p_token uuid)
returns table (full_name text, phone text, blood_type text, gov text, city text, available boolean, last_donation date, phone_public_consent boolean)
language sql stable security definer set search_path = '' as $$
  select d.full_name, d.phone, d.blood_type, d.gov, d.city, d.available, d.last_donation, d.phone_public_consent
  from public.donors d where d.edit_token = p_token
$$;
revoke execute on function public.donor_by_token(uuid) from public;
grant execute on function public.donor_by_token(uuid) to anon, authenticated;

-- personal link update: availability / consent withdrawal / city / last donation
create or replace function public.update_donor_by_token(p_token uuid, p_available boolean, p_consent boolean, p_city text default null, p_last date default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_last is not null and p_last > current_date then raise exception 'bad date'; end if;
  update public.donors d set
    available = coalesce(p_available, d.available),
    city = nullif(left(coalesce(trim(p_city),''),80),''),
    last_donation = p_last,
    phone_public_consent = coalesce(p_consent, false),
    consent_at = case when p_consent and not d.phone_public_consent then now()
                      when not coalesce(p_consent,false) then null
                      else d.consent_at end
  where d.edit_token = p_token;
  if not found then raise exception 'not found'; end if;
end $$;
revoke execute on function public.update_donor_by_token(uuid,boolean,boolean,text,date) from public;
grant execute on function public.update_donor_by_token(uuid,boolean,boolean,text,date) to anon, authenticated;

-- availability toggle now targets the donor row id (covers anonymous + legacy donors)
create or replace function public.admin_set_donor_availability(p_user uuid, p_available boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.donors set available = p_available where id = p_user;
  if not found then raise exception 'donor not found'; end if;
end $$;

-- admin edit for account-free donors (keyed by donor row id)
create or replace function public.admin_update_donor_anon(p_id uuid, p_full_name text, p_phone text, p_gov text, p_city text, p_blood_type text, p_available boolean, p_last_donation date)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_blood_type not in ('O-','O+','A-','A+','B-','B+','AB-','AB+') then raise exception 'bad blood type'; end if;
  if coalesce(trim(p_full_name),'') = '' or coalesce(trim(p_gov),'') = '' then raise exception 'missing required fields'; end if;
  if p_phone !~ '^01[0-9]{9}$' then raise exception 'bad phone'; end if;
  update public.donors set
    full_name = left(trim(p_full_name), 80), phone = p_phone,
    gov = trim(p_gov), city = nullif(trim(coalesce(p_city, '')), ''),
    blood_type = p_blood_type, available = coalesce(p_available, true), last_donation = p_last_donation
  where id = p_id and user_id is null;
  if not found then raise exception 'donor not found'; end if;
end $$;
revoke execute on function public.admin_update_donor_anon(uuid,text,text,text,text,text,boolean,date) from public, anon;
grant execute on function public.admin_update_donor_anon(uuid,text,text,text,text,text,boolean,date) to authenticated;

-- people panel: legacy accounts + account-free donors in one list
create or replace function public.admin_people(p_q text default null, p_role text default null, p_blood text default null, p_gov text default null, p_limit integer default 300)
returns table (user_id uuid, full_name text, phone text, email text, role text, gov text, blood_type text, city text, available boolean, last_donation date, requests bigint, pledges bigint, donations bigint, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
  select t.user_id, t.full_name, t.phone, t.email, t.role, t.gov, t.blood_type, t.city, t.available, t.last_donation, t.requests, t.pledges, t.donations, t.created_at from (
    select p.id as user_id, p.full_name, p.phone, u.email::text as email, p.role, coalesce(p.gov, d.gov) as gov,
           d.blood_type, d.city, d.available, d.last_donation,
           (select count(*) from public.requests r where r.requester_id = p.id) as requests,
           (select count(*) from public.responses s where s.donor_id = p.id and s.status = 'pledged') as pledges,
           (select count(*) from public.responses s where s.donor_id = p.id and s.status = 'donated') as donations,
           p.created_at
    from public.profiles p
    left join public.donors d on d.user_id = p.id
    left join auth.users u on u.id = p.id
    union all
    select d2.id as user_id, d2.full_name, d2.phone, null::text as email, 'donor'::text as role, d2.gov,
           d2.blood_type, d2.city, d2.available, d2.last_donation,
           0::bigint as requests, 0::bigint as pledges, 0::bigint as donations, d2.created_at
    from public.donors d2
    where d2.user_id is null
  ) t
  where (p_role is null or p_role = '' or t.role = p_role)
    and (p_blood is null or p_blood = '' or t.blood_type = p_blood)
    and (p_gov is null or p_gov = '' or t.gov = p_gov)
    and (p_q is null or p_q = '' or t.full_name ilike '%' || p_q || '%' or t.phone ilike '%' || p_q || '%'
         or t.email ilike '%' || p_q || '%' or t.gov ilike '%' || p_q || '%')
  order by t.created_at desc
  limit greatest(1, least(coalesce(p_limit, 300), 500));
end $$;
