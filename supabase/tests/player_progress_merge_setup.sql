-- Minimal stand-in for the production schema pieces migration 024 touches.
-- Used by scripts/test-progress-merge.sh (local Postgres or CI service).
drop schema if exists public cascade;
create schema public;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;
grant usage on schema public to anon, authenticated;
create table public.profiles (id uuid primary key);
create table public.player_progress (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  legends_progress jsonb not null default '{}'::jsonb,
  puzzle_progress jsonb not null default '[]'::jsonb,
  preferences jsonb not null default '{}'::jsonb,
  sync_version integer not null default 1 check (sync_version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (jsonb_typeof(legends_progress) = 'object'),
  check (jsonb_typeof(puzzle_progress) = 'array'),
  check (jsonb_typeof(preferences) = 'object')
);
grant select, insert, update, delete on public.player_progress to authenticated;
grant select, insert, delete on public.profiles to authenticated;
insert into public.profiles values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b');
