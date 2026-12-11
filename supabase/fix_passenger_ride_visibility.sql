-- CampusGo: allow a passenger to read the ride attached to their own request,
-- including after the ride is no longer open (e.g. full/started/completed).
-- Run once in Supabase Dashboard -> SQL Editor -> New query.

create or replace function public.user_has_ride_request(p_ride_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.ride_members rm
    where rm.ride_id = p_ride_id
      and rm.student_id = auth.uid()
  );
$$;

grant execute on function public.user_has_ride_request(uuid) to authenticated;

drop policy if exists "Authenticated users read open rides" on public.rides;
drop policy if exists "Users read open rides or rides they participate in" on public.rides;

create policy "Users read open rides or rides they participate in"
on public.rides
for select
to authenticated
using (
  status = 'open'
  or driver_id = auth.uid()
  or public.user_has_ride_request(id)
);
