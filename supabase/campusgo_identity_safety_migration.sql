-- CampusGo identity IDs
-- Run once in Supabase SQL Editor. This does not modify existing ride/seat triggers.

-- Every profile receives a public CampusGo ID. Actual university ID numbers
-- should remain private and must never be used as public ride identifiers.
create or replace function public.assign_campusgo_id()
returns trigger
language plpgsql
as $$
declare
  id_prefix text;
begin
  if tg_op = 'UPDATE' then
    new.campusgo_id := old.campusgo_id;
    return new;
  end if;

  if new.campusgo_id is null or btrim(new.campusgo_id) = '' then
    id_prefix := case
      when coalesce(new.account_type, 'iub_student') = 'general_passenger' then 'CG-GEN-'
      else 'CG-IUB-'
    end;
    new.campusgo_id := id_prefix || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  end if;
  return new;
end;
$$;

alter table public.profiles
  add column if not exists campusgo_id text;

-- Backfill existing accounts with unique IDs.
update public.profiles
set campusgo_id =
  (case when account_type = 'general_passenger' then 'CG-GEN-' else 'CG-IUB-' end)
  || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))
where campusgo_id is null or btrim(campusgo_id) = '';

create unique index if not exists profiles_campusgo_id_unique
  on public.profiles(campusgo_id);

-- Assign an ID automatically to all future profiles, including profiles created
-- by the existing handle_new_user() trigger.
drop trigger if exists set_campusgo_id on public.profiles;
create trigger set_campusgo_id
before insert or update on public.profiles
for each row execute function public.assign_campusgo_id();

