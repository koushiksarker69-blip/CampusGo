-- CampusGo starter schema for Supabase
-- Run this entire file in Supabase Dashboard > SQL Editor > New query.
-- This schema is a starting point. Review the security notes in README before public launch.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  university text not null default '',
  student_email text,
  verification_status text not null default 'pending'
    check (verification_status in ('pending','verified','rejected')),
  avatar_url text,
  created_at timestamptz not null default now()
);

create table if not exists public.vehicles (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  vehicle_type text not null check (vehicle_type in ('Bike','CNG','Car')),
  registration_number text,
  model text,
  seats integer not null default 1 check (seats between 1 and 6),
  verification_status text not null default 'pending'
    check (verification_status in ('pending','verified','rejected')),
  created_at timestamptz not null default now()
);

create table if not exists public.rides (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.profiles(id) on delete cascade,
  vehicle_id uuid references public.vehicles(id) on delete set null,
  origin text not null,
  destination text not null,
  pickup_lat double precision,
  pickup_lng double precision,
  dropoff_lat double precision,
  dropoff_lng double precision,
  vehicle_type text not null check (vehicle_type in ('Bike','CNG','Car')),
  departure_time timestamptz not null,
  total_seats integer not null check (total_seats between 1 and 6),
  available_seats integer not null check (available_seats between 0 and 6),
  fare_per_seat numeric(10,2) not null default 0 check (fare_per_seat >= 0),
  travel_preference text not null default 'open'
    check (travel_preference in ('open','private')),
  note text,
  status text not null default 'open'
    check (status in ('open','full','started','completed','cancelled')),
  created_at timestamptz not null default now()
);

create table if not exists public.ride_members (
  id uuid primary key default gen_random_uuid(),
  ride_id uuid not null references public.rides(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  seats_requested integer not null default 1 check (seats_requested between 1 and 6),
  status text not null default 'pending'
    check (status in ('pending','accepted','rejected','cancelled')),
  created_at timestamptz not null default now(),
  unique (ride_id, student_id)
);

create table if not exists public.location_updates (
  id uuid primary key default gen_random_uuid(),
  ride_id uuid not null references public.rides(id) on delete cascade,
  driver_id uuid not null references public.profiles(id) on delete cascade,
  latitude double precision not null,
  longitude double precision not null,
  recorded_at timestamptz not null default now()
);

create index if not exists rides_status_departure_idx on public.rides(status, departure_time);
create index if not exists rides_destination_idx on public.rides using gin (to_tsvector('simple', destination));
create index if not exists ride_members_student_idx on public.ride_members(student_id, created_at desc);
create index if not exists location_updates_ride_idx on public.location_updates(ride_id, recorded_at desc);

-- Automatically create a profile for each newly registered auth user.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, university, student_email)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name',''),
    coalesce(new.raw_user_meta_data->>'university',''),
    new.email
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.vehicles enable row level security;
alter table public.rides enable row level security;
alter table public.ride_members enable row level security;
alter table public.location_updates enable row level security;

-- Profiles: authenticated users can read basic campus profiles; users edit only their own.
create policy "Authenticated users can read profiles"
on public.profiles for select to authenticated using (true);
create policy "Users insert own profile"
on public.profiles for insert to authenticated with check (auth.uid() = id);
create policy "Users update own profile"
on public.profiles for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

-- Vehicles: owners manage their own; authenticated students can view approved/pending listings.
create policy "Authenticated users read vehicles"
on public.vehicles for select to authenticated using (true);
create policy "Owners add vehicles"
on public.vehicles for insert to authenticated with check (auth.uid() = owner_id);
create policy "Owners update vehicles"
on public.vehicles for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy "Owners delete vehicles"
on public.vehicles for delete to authenticated using (auth.uid() = owner_id);

-- Rides: users can view open rides, their own rides, and rides they requested.
create or replace function public.user_has_ride_request(p_ride_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.ride_members rm
    where rm.ride_id = p_ride_id and rm.student_id = auth.uid()
  );
$$;
grant execute on function public.user_has_ride_request(uuid) to authenticated;

create policy "Users read open rides or rides they participate in"
on public.rides for select to authenticated
using (
  status = 'open'
  or driver_id = auth.uid()
  or public.user_has_ride_request(id)
);
create policy "Drivers create rides"
on public.rides for insert to authenticated with check (auth.uid() = driver_id);
create policy "Drivers update own rides"
on public.rides for update to authenticated using (auth.uid() = driver_id) with check (auth.uid() = driver_id);
create policy "Drivers delete own rides"
on public.rides for delete to authenticated using (auth.uid() = driver_id);

-- Ride requests: students create their own; request owner and driver can read.
create policy "Students and ride drivers read requests"
on public.ride_members for select to authenticated
using (
  student_id = auth.uid() or exists (
    select 1 from public.rides r where r.id = ride_id and r.driver_id = auth.uid()
  )
);
create policy "Students request seats"
on public.ride_members for insert to authenticated with check (auth.uid() = student_id);
create policy "Students cancel own requests"
on public.ride_members for update to authenticated
using (student_id = auth.uid()) with check (student_id = auth.uid());

-- Driver location: only authenticated participants of the ride can read; driver writes own updates.
create policy "Ride participants read location"
on public.location_updates for select to authenticated
using (
  driver_id = auth.uid() or exists (
    select 1 from public.ride_members m
    where m.ride_id = location_updates.ride_id
      and m.student_id = auth.uid()
      and m.status = 'accepted'
  )
);
create policy "Drivers publish location"
on public.location_updates for insert to authenticated
with check (auth.uid() = driver_id);

-- Enable realtime for the tables used by the app (ignore if already included).
do $$
begin
  alter publication supabase_realtime add table public.rides;
exception when duplicate_object then null;
when others then
  raise notice 'Could not add rides to supabase_realtime publication: %', sqlerrm;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.ride_members;
exception when duplicate_object then null;
when others then
  raise notice 'Could not add ride_members to supabase_realtime publication: %', sqlerrm;
end $$;
