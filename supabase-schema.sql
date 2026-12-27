-- FRANK INVESTMENTS: Supabase setup
-- Run this entire script in Supabase SQL Editor as the project owner.
-- The browser app uses only the public publishable/anon key. Never expose service_role.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  phone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.user_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('admin')),
  created_at timestamptz not null default now()
);

create table if not exists public.loan_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  customer_name text not null,
  customer_email text not null,
  customer_phone text not null,
  item_name text not null,
  item_category text not null,
  item_description text not null,
  estimated_item_value numeric(14,2) not null check (estimated_item_value > 0),
  loan_amount_requested numeric(14,2) not null check (loan_amount_requested > 0 and loan_amount_requested <= estimated_item_value),
  photo_paths text[] not null check (cardinality(photo_paths) >= 3 and cardinality(photo_paths) <= 8),
  status text not null default 'Submitted' check (status in ('Submitted','Under Review','Verification','Approved','Declined','Disbursed')),
  approved_amount numeric(14,2) check (approved_amount is null or approved_amount >= 0),
  disbursed_amount numeric(14,2) check (disbursed_amount is null or disbursed_amount >= 0),
  admin_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.loan_application_events (
  id bigint generated always as identity primary key,
  application_id uuid not null references public.loan_applications(id) on delete cascade,
  changed_by uuid references auth.users(id) on delete set null,
  old_status text,
  new_status text not null,
  note text,
  created_at timestamptz not null default now()
);

create index if not exists loan_applications_user_created_idx on public.loan_applications(user_id, created_at desc);
create index if not exists loan_applications_status_created_idx on public.loan_applications(status, created_at desc);
create index if not exists loan_events_application_idx on public.loan_application_events(application_id, created_at desc);

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = (select auth.uid()) and role = 'admin'
  );
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

create or replace function public.log_loan_application_event()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.loan_application_events(application_id, changed_by, old_status, new_status, note)
    values (new.id, auth.uid(), null, new.status, 'Application submitted');
    return new;
  end if;
  if new.status is distinct from old.status or new.admin_notes is distinct from old.admin_notes then
    insert into public.loan_application_events(application_id, changed_by, old_status, new_status, note)
    values (new.id, auth.uid(), old.status, new.status, new.admin_notes);
  end if;
  return new;
end;
$$;

drop trigger if exists loan_application_event_insert on public.loan_applications;
create trigger loan_application_event_insert after insert on public.loan_applications
for each row execute function public.log_loan_application_event();

drop trigger if exists loan_application_event_update on public.loan_applications;
create trigger loan_application_event_update after update on public.loan_applications
for each row execute function public.log_loan_application_event();

alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.loan_applications enable row level security;
alter table public.loan_application_events enable row level security;

drop policy if exists "Members read own profile" on public.profiles;
create policy "Members read own profile" on public.profiles for select to authenticated
using (user_id = (select auth.uid()) or public.is_admin());
drop policy if exists "Members insert own profile" on public.profiles;
create policy "Members insert own profile" on public.profiles for insert to authenticated
with check (user_id = (select auth.uid()));
drop policy if exists "Members update own profile" on public.profiles;
create policy "Members update own profile" on public.profiles for update to authenticated
using (user_id = (select auth.uid()) or public.is_admin())
with check (user_id = (select auth.uid()) or public.is_admin());

drop policy if exists "Members read own role" on public.user_roles;
create policy "Members read own role" on public.user_roles for select to authenticated
using (user_id = (select auth.uid()));

drop policy if exists "Customers read own applications and admins read all" on public.loan_applications;
create policy "Customers read own applications and admins read all" on public.loan_applications for select to authenticated
using (user_id = (select auth.uid()) or public.is_admin());
drop policy if exists "Customers submit own applications" on public.loan_applications;
create policy "Customers submit own applications" on public.loan_applications for insert to authenticated
with check (
  user_id = (select auth.uid())
  and status = 'Submitted'
  and approved_amount is null
  and disbursed_amount is null
  and admin_notes is null
  and cardinality(photo_paths) between 3 and 8
  and not exists (
    select 1 from unnest(photo_paths) as p
    where split_part(p, '/', 1) <> (select auth.uid())::text
  )
);
drop policy if exists "Admins update applications" on public.loan_applications;
create policy "Admins update applications" on public.loan_applications for update to authenticated
using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Admins read application events" on public.loan_application_events;
create policy "Admins read application events" on public.loan_application_events for select to authenticated
using (public.is_admin());
drop policy if exists "Customers read own application events" on public.loan_application_events;
create policy "Customers read own application events" on public.loan_application_events for select to authenticated
using (exists (select 1 from public.loan_applications a where a.id = application_id and a.user_id = (select auth.uid())));

grant usage on schema public to authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select on public.user_roles to authenticated;
grant select, insert, update on public.loan_applications to authenticated;
grant select on public.loan_application_events to authenticated;
grant usage, select on sequence public.loan_application_events_id_seq to authenticated;

-- Private photo storage. Users upload only inside their own UUID folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('loan-item-photos', 'loan-item-photos', false, 8388608, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false, file_size_limit = 8388608, allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists "Customers upload own item photos" on storage.objects;
create policy "Customers upload own item photos" on storage.objects for insert to authenticated
with check (bucket_id = 'loan-item-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Customers view own photos and admins view all" on storage.objects;
create policy "Customers view own photos and admins view all" on storage.objects for select to authenticated
using (bucket_id = 'loan-item-photos' and ((storage.foldername(name))[1] = (select auth.uid())::text or public.is_admin()));

-- IMPORTANT: After creating your first account on the website, replace the UUID below
-- with that account's auth.users.id, then run this insert as project owner.
-- insert into public.user_roles(user_id, role) values ('YOUR-AUTH-USER-UUID', 'admin')
-- on conflict (user_id) do update set role = excluded.role;

-- Supabase Dashboard > Authentication > URL Configuration:
-- Add your deployed website URL to Site URL and Redirect URLs.
