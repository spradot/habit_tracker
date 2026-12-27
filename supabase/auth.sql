-- HabitTrack: login. Only the owner account can read or write the data.
-- Before: create your user in Supabase → Authentication → Users → Add user (Auto Confirm User on).
-- Then replace TU_CORREO below with that email and run this in the SQL Editor. Safe to re-run.
-- Nothing is applied if the user does not exist. No data is deleted.

begin;

create table if not exists public.app_owner (
  only_row boolean primary key default true check (only_row),
  user_id  uuid not null
);
alter table public.app_owner enable row level security;
revoke all on public.app_owner from anon, authenticated;

do $$
declare
  owner_email constant text := 'TU_CORREO';
  owner_id uuid;
begin
  select id into owner_id from auth.users where lower(email) = lower(trim(owner_email));
  if owner_id is null then
    raise exception 'No hay ningún usuario con el correo %. Créalo en Authentication → Users.', owner_email;
  end if;
  insert into public.app_owner (user_id) values (owner_id)
  on conflict (only_row) do update set user_id = excluded.user_id;
end $$;

create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.app_owner where user_id = auth.uid())
$$;
revoke execute on function public.is_owner() from public, anon;
grant execute on function public.is_owner() to authenticated;

-- Replaces every policy of the app's tables, "allow all" included. Without a session the API answers
-- with an error instead of an empty list, so older app versions keep their local copy.
do $$
declare
  t text;
  p record;
begin
  foreach t in array array[
    'food_entries', 'exercise_entries', 'weight_entries', 'steps_entries', 'workout_plans',
    'body_measurements', 'sleep_entries', 'exercises', 'day_scores', 'habit_logs',
    'journal_entries', 'meal_prep', 'split_calendar', 'gym_days', 'gym_commands'
  ] loop
    continue when to_regclass('public.' || t) is null;
    execute format('alter table public.%I enable row level security', t);
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;
    execute format('create policy "owner only" on public.%I for all to authenticated using ((select public.is_owner())) with check ((select public.is_owner()))', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

commit;
