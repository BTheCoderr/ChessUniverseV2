-- Stand-in for the parts of a Supabase project that migrations 012 and 024
-- rely on: the anon/authenticated roles, auth.uid() and public.profiles.
-- scripts/test-progress-merge.sh then applies the real migration 012 (table,
-- grants, row-level security policies) and the real migration 024 on top.
-- Throwaway test database only (the script refuses any other database).
drop schema if exists public cascade;
create schema public;
drop schema if exists auth cascade;
create schema auth;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;
grant usage on schema public to anon, authenticated;
grant usage on schema auth to anon, authenticated;
-- Same contract as Supabase's auth.uid(): the signed-in user's id from the request's JWT claims.
create function auth.uid() returns uuid language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create table public.profiles (id uuid primary key);
insert into public.profiles values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b');
