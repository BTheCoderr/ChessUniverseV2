-- 024: Make player_progress saves merge atomically instead of overwriting.
--
-- Problem: the website and the iOS app both save player_progress with
-- read-modify-write upserts of whole JSON columns. Two saves at the same time
-- (or an older client, such as TestFlight 1.0 (4), that writes its local list
-- without reading) can replace progress the other one just saved.
--
-- Fix: a BEFORE UPDATE trigger merges every update into the row that is
-- currently stored. It runs while Postgres holds the row lock, so concurrent
-- saves are serialized and each one is merged into the latest committed value.
-- No client change is required, and every existing client becomes safe.
--
-- Merge rules (progress only ever grows; deleting the account removes the row):
--   puzzle_progress   array of puzzle ids         -> set union
--   legends_progress  { gameId: { replay, historical, rewrite, attempts } }
--                     -> medals OR-ed, attempts = max, other keys kept
--   preferences       object                       -> existing keys kept, incoming
--                     keys win, except the progress lists below, which are unioned:
--                     mobileAcademyComplete, academyExercises, academyPositions
--
-- Safe to re-run. Does not modify existing rows when applied.

create or replace function public.cu_union_id_array(existing jsonb, incoming jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select coalesce(jsonb_agg(v order by first_seen), '[]'::jsonb)
  from (
    select v, min(ord) as first_seen
    from (
      select e.value as v, e.ordinality as ord
      from jsonb_array_elements(case when jsonb_typeof(existing) = 'array' then existing else '[]'::jsonb end)
        with ordinality as e(value, ordinality)
      union all
      select i.value, 1000000 + i.ordinality
      from jsonb_array_elements(case when jsonb_typeof(incoming) = 'array' then incoming else '[]'::jsonb end)
        with ordinality as i(value, ordinality)
    ) all_ids
    where jsonb_typeof(v) = 'string' and char_length(v #>> '{}') between 1 and 120
    group by v
  ) ids;
$$;

create or replace function public.cu_merge_legend_record(existing jsonb, incoming jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  -- This runs inside the trigger, so it must never raise: an error here would
  -- reject every later save for that account. Attempts are therefore compared
  -- as numerics (no integer cast that could overflow), and a value that is not
  -- a record is kept as it is rather than replaced by null.
  select case
    when jsonb_typeof(existing) is distinct from 'object' then coalesce(incoming, existing)
    when jsonb_typeof(incoming) is distinct from 'object' then existing
    else existing || incoming || jsonb_build_object(
      'replay', coalesce(existing -> 'replay' = 'true'::jsonb, false) or coalesce(incoming -> 'replay' = 'true'::jsonb, false),
      'historical', coalesce(existing -> 'historical' = 'true'::jsonb, false) or coalesce(incoming -> 'historical' = 'true'::jsonb, false),
      'rewrite', coalesce(existing -> 'rewrite' = 'true'::jsonb, false) or coalesce(incoming -> 'rewrite' = 'true'::jsonb, false),
      'attempts', greatest(
        case when jsonb_typeof(existing -> 'attempts') = 'number' then greatest(floor((existing ->> 'attempts')::numeric), 0) else 0 end,
        case when jsonb_typeof(incoming -> 'attempts') = 'number' then greatest(floor((incoming ->> 'attempts')::numeric), 0) else 0 end
      )
    )
  end;
$$;

create or replace function public.cu_merge_legends(existing jsonb, incoming jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(k, public.cu_merge_legend_record(e -> k, i -> k)), '{}'::jsonb)
  from (select case when jsonb_typeof(existing) = 'object' then existing else '{}'::jsonb end as e,
               case when jsonb_typeof(incoming) = 'object' then incoming else '{}'::jsonb end as i) src,
  lateral (select jsonb_object_keys(src.e) as k union select jsonb_object_keys(src.i)) keys;
$$;

create or replace function public.cu_merge_preferences(existing jsonb, incoming jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  with src as (
    select case when jsonb_typeof(existing) = 'object' then existing else '{}'::jsonb end as e,
           case when jsonb_typeof(incoming) = 'object' then incoming else '{}'::jsonb end as i
  )
  select (src.e || src.i)
    || coalesce((
      select jsonb_object_agg(f, public.cu_union_id_array(src.e -> f, src.i -> f))
      from unnest(array['mobileAcademyComplete', 'academyExercises', 'academyPositions']) as f
      where src.e ? f or src.i ? f
    ), '{}'::jsonb)
  from src;
$$;

-- security definer: the helpers above are not executable by client roles, so
-- the trigger runs them as the function owner. It only rewrites NEW for the
-- row the client is already allowed (by RLS) to update.
create or replace function public.player_progress_merge_on_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.puzzle_progress := public.cu_union_id_array(old.puzzle_progress, new.puzzle_progress);
  new.legends_progress := public.cu_merge_legends(old.legends_progress, new.legends_progress);
  new.preferences := public.cu_merge_preferences(old.preferences, new.preferences);
  return new;
end;
$$;

drop trigger if exists player_progress_merge_on_update on public.player_progress;
create trigger player_progress_merge_on_update
before update on public.player_progress
for each row
execute function public.player_progress_merge_on_update();

-- Helpers are internal: clients keep using their normal upserts.
revoke all on function public.cu_union_id_array(jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.cu_merge_legend_record(jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.cu_merge_legends(jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.cu_merge_preferences(jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.player_progress_merge_on_update() from public, anon, authenticated;
