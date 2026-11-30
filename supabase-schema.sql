create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  role text not null default 'donor' check (role in ('donor','requester','admin')),
  phone text,
  gov text,
  created_at timestamptz not null default now()
);
create table public.donors (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  blood_type text not null check (blood_type in ('O-','O+','A-','A+','B-','B+','AB-','AB+')),
  gov text not null,
  city text,
  available boolean not null default true,
  last_donation date,
  created_at timestamptz not null default now()
);
create table public.requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid references auth.users(id) on delete set null,
  patient_name text not null,
  blood_type text not null check (blood_type in ('O-','O+','A-','A+','B-','B+','AB-','AB+')),
  gov text not null,
  hospital text not null,
  note text,
  contact_phone text,
  urgent boolean not null default false,
  status text not null default 'open' check (status in ('open','fulfilled','expired','cancelled')),
  verified boolean not null default false,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days')
);
create table public.responses (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete cascade,
  donor_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pledged' check (status in ('pledged','donated','cancelled')),
  created_at timestamptz not null default now(),
  unique (request_id, donor_id)
);
create index on public.requests (status, expires_at);
create index on public.requests (blood_type, gov);
create index on public.responses (request_id);

alter table public.profiles enable row level security;
alter table public.donors enable row level security;
alter table public.requests enable row level security;
alter table public.responses enable row level security;

create policy profiles_self on public.profiles for all to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy donors_self on public.donors for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy requests_insert_own on public.requests for insert to authenticated with check (requester_id = (select auth.uid()) and verified = false and is_demo = false);
create policy requests_select_own on public.requests for select to authenticated using (requester_id = (select auth.uid()));
create policy requests_update_own on public.requests for update to authenticated using (requester_id = (select auth.uid())) with check (requester_id = (select auth.uid()));
create policy responses_donor on public.responses for all to authenticated using (donor_id = (select auth.uid())) with check (donor_id = (select auth.uid()));
create policy responses_requester_read on public.responses for select to authenticated using (exists (select 1 from public.requests r where r.id = request_id and r.requester_id = (select auth.uid())));

-- public read model: no phone, no requester id
create view public.public_requests with (security_invoker = false) as
  select id, patient_name, blood_type, gov, hospital, note, urgent, verified, is_demo, created_at, expires_at
  from public.requests where status = 'open' and expires_at > now();

grant usage on schema public to anon, authenticated;
grant select on public.public_requests to anon, authenticated;
grant select, insert, update, delete on public.profiles, public.donors, public.responses to authenticated;
grant select, insert, update on public.requests to authenticated;

insert into public.requests (patient_name, blood_type, gov, hospital, note, urgent, is_demo, created_at) values
 ('أ. محمود سعيد','O-','القاهرة','مستشفى القصر العيني','3 أكياس، الحالة مستقرة',true,true,now()-interval '18 minutes'),
 ('م. سارة حسن','A+','الجيزة','مستشفى الشيخ زايد التخصصي','كيسين قبل عملية',false,true,now()-interval '55 minutes'),
 ('أ. كريم فؤاد','B+','الإسكندرية','مستشفى الجامعة الرئيسي','حالة طارئة، محتاج متبرعين',true,true,now()-interval '2 hours'),
 ('أ. هدى عبد الله','AB+','القاهرة','مستشفى دار الفؤاد','كيس واحد، بعد الولادة',false,true,now()-interval '4 hours'),
 ('أ. عمر الشريف','A-','المنيا','مستشفى المنيا الجامعي','كيسين، الحالة عاجلة',true,true,now()-interval '5 hours'),
 ('أ. نور الهدى','O+','الدقهلية','مستشفى المنصورة الدولي','كيس واحد، متابعة',false,true,now()-interval '12 hours');
drop view if exists public.public_requests;
create view public.public_requests with (security_invoker = false) as
  select r.id, r.patient_name, r.blood_type, r.gov, r.hospital, r.note, r.urgent, r.verified, r.is_demo, r.created_at, r.expires_at,
         (select count(*) from public.responses s where s.request_id = r.id and s.status <> 'cancelled') as pledges
  from public.requests r where r.status = 'open' and r.expires_at > now();
grant select on public.public_requests to anon, authenticated;

create or replace function public.pledge_request(p_request uuid, p_name text, p_phone text)
returns json language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); r record;
begin
  if uid is null then raise exception 'login required'; end if;
  if p_phone !~ '^01[0-9]{9}$' then raise exception 'bad phone'; end if;
  insert into public.profiles (id, full_name, phone) values (uid, left(p_name, 80), p_phone)
    on conflict (id) do update set full_name = excluded.full_name, phone = excluded.phone;
  select * into r from public.requests where id = p_request and status = 'open' and expires_at > now();
  if not found then raise exception 'request not open'; end if;
  if r.requester_id = uid then raise exception 'own request'; end if;
  insert into public.responses (request_id, donor_id) values (p_request, uid) on conflict (request_id, donor_id) do update set status = 'pledged';
  return json_build_object('patient_name', r.patient_name, 'contact_phone', r.contact_phone, 'hospital', r.hospital);
end $$;

create or replace function public.my_request_responses(p_request uuid)
returns table (donor_name text, donor_phone text, status text, created_at timestamptz)
language sql security definer set search_path = '' as $$
  select p.full_name, p.phone, s.status, s.created_at
  from public.responses s join public.profiles p on p.id = s.donor_id
  join public.requests r on r.id = s.request_id
  where s.request_id = p_request and r.requester_id = auth.uid() and s.status <> 'cancelled'
  order by s.created_at;
$$;

create or replace function public.my_requests()
returns table (id uuid, patient_name text, blood_type text, hospital text, status text, created_at timestamptz, pledges bigint)
language sql security definer set search_path = '' as $$
  select r.id, r.patient_name, r.blood_type, r.hospital, r.status, r.created_at,
    (select count(*) from public.responses s where s.request_id = r.id and s.status <> 'cancelled')
  from public.requests r where r.requester_id = auth.uid() order by r.created_at desc;
$$;

create or replace function public.close_request(p_request uuid)
returns void language sql security definer set search_path = '' as $$
  update public.requests set status = 'fulfilled' where id = p_request and requester_id = auth.uid();
$$;

revoke execute on function public.pledge_request(uuid,text,text), public.my_request_responses(uuid), public.my_requests(), public.close_request(uuid) from public, anon;
grant execute on function public.pledge_request(uuid,text,text), public.my_request_responses(uuid), public.my_requests(), public.close_request(uuid) to authenticated;

-- social links shown in the site footer (managed from the admin panel)
create table public.social_links (
  platform text primary key,
  url text not null default '',
  enabled boolean not null default false,
  sort int not null default 0
);
alter table public.social_links enable row level security;
create policy social_public_read on public.social_links for select to anon, authenticated using (enabled = true and url <> '');
create policy social_admin_read on public.social_links for select to authenticated using ((select public.is_admin()));
grant select on public.social_links to anon, authenticated;

create or replace function public.admin_social_links()
returns table (platform text, url text, enabled boolean)
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  return query select s.platform, s.url, s.enabled from public.social_links s order by s.sort, s.platform;
end $$;

create or replace function public.admin_save_social_link(p_platform text, p_url text, p_enabled boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if p_platform not in ('facebook','instagram','tiktok','youtube','x','whatsapp','telegram') then raise exception 'bad platform'; end if;
  if p_enabled and coalesce(trim(p_url), '') !~ '^https?://' then raise exception 'bad url'; end if;
  insert into public.social_links (platform, url, enabled) values (p_platform, left(coalesce(trim(p_url), ''), 300), p_enabled)
  on conflict (platform) do update set url = excluded.url, enabled = excluded.enabled;
end $$;

revoke execute on function public.admin_social_links(), public.admin_save_social_link(text, text, boolean) from public, anon;
grant execute on function public.admin_social_links(), public.admin_save_social_link(text, text, boolean) to authenticated;

insert into public.social_links (platform, url, enabled, sort) values
  ('facebook', 'https://www.facebook.com/dammasreg', true, 1),
  ('instagram', '', false, 2),
  ('tiktok', '', false, 3),
  ('youtube', '', false, 4),
  ('x', '', false, 5),
  ('whatsapp', '', false, 6),
  ('telegram', '', false, 7);
