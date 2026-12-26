-- HabitTrack: gym sync between the app and Claude.
-- Run once in Supabase → SQL Editor. Only adds tables; safe to re-run.

-- Which split goes on each day. Written by the app and by Claude.
create table if not exists split_calendar (
  date         text primary key,          -- YYYY-MM-DD
  template_id  text not null              -- id inside workout_plans.templates, or 'rest'
);

-- Live copy of the day's routine. Written by the app; Claude only reads it.
create table if not exists gym_days (
  date         text primary key,
  template_id  text not null,
  items        jsonb not null default '[]', -- [{name, target, sets:[{reps, weight, unit, rir?, drops?}], savedId?}]
  updated_at   timestamptz default now()
);

-- Routine changes requested by Claude; the app applies them once, on their date.
create table if not exists gym_commands (
  id           text primary key default gen_random_uuid()::text,
  date         text not null,
  mode         text not null default 'replace' check (mode in ('replace', 'add')),
  routine      text not null,             -- one exercise per line: "Name 4x10 @16"
  created_at   timestamptz not null default now(),
  applied_at   timestamptz,
  result       text
);

alter table split_calendar enable row level security;
alter table gym_days       enable row level security;
alter table gym_commands   enable row level security;
drop policy if exists "allow all" on split_calendar;
drop policy if exists "allow all" on gym_days;
drop policy if exists "allow all" on gym_commands;
create policy "allow all" on split_calendar for all using (true) with check (true);
create policy "allow all" on gym_days       for all using (true) with check (true);
create policy "allow all" on gym_commands   for all using (true) with check (true);
