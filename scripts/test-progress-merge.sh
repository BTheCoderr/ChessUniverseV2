#!/usr/bin/env bash
# Tests supabase/migrations/024_player_progress_atomic_merge.sql against a real
# Postgres (local cluster or the CI service container). Never touches production.
#   PSQL="psql -h localhost -U postgres -d cu_test" scripts/test-progress-merge.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PSQL="${PSQL:-psql -d cu_test}"
q() { $PSQL -v ON_ERROR_STOP=1 -qtAX -c "$1"; }
as_user() { $PSQL -v ON_ERROR_STOP=1 -qtAX -c "set role authenticated; $1"; }
fail=0
check() { # name expected actual
  if [ "$2" == "$3" ]; then echo "ok   - $1"; else echo "FAIL - $1"; echo "       expected: $2"; echo "       actual:   $3"; fail=1; fi
}
A=00000000-0000-0000-0000-00000000000a
B=00000000-0000-0000-0000-00000000000b

$PSQL -v ON_ERROR_STOP=1 -q -f "$ROOT/supabase/tests/player_progress_merge_setup.sql" >/dev/null
# Existing progress before the migration must survive it untouched.
q "insert into public.player_progress(user_id, puzzle_progress, legends_progress, preferences)
   values ('$A', '[\"p1\",\"p2\"]', '{\"opera\":{\"replay\":true,\"historical\":false,\"rewrite\":false,\"attempts\":2}}', '{\"feedback\":{\"sound\":true},\"academyExercises\":[\"e1\"]}')"
BEFORE=$(q "select puzzle_progress::text || legends_progress::text || preferences::text from public.player_progress where user_id='$A'")
$PSQL -v ON_ERROR_STOP=1 -q -f "$ROOT/supabase/migrations/024_player_progress_atomic_merge.sql" >/dev/null
$PSQL -v ON_ERROR_STOP=1 -q -f "$ROOT/supabase/migrations/024_player_progress_atomic_merge.sql" >/dev/null # idempotent
AFTER=$(q "select puzzle_progress::text || legends_progress::text || preferences::text from public.player_progress where user_id='$A'")
check "applying the migration (twice) leaves existing progress unchanged" "$BEFORE" "$AFTER"

# 1. A stale client (like 1.0 (4)) overwrites puzzle_progress with only its local list.
as_user "update public.player_progress set puzzle_progress='[\"p3\"]' where user_id='$A'"
check "stale puzzle write is unioned, not overwritten" '["p1", "p2", "p3"]' "$(q "select puzzle_progress::text from public.player_progress where user_id='$A'")"

# 2. Website-style upsert (insert ... on conflict do update) with a partial legends object.
as_user "insert into public.player_progress(user_id, legends_progress) values ('$A', '{\"opera\":{\"replay\":false,\"rewrite\":true,\"attempts\":1},\"evergreen\":{\"historical\":true,\"attempts\":0}}')
         on conflict (user_id) do update set legends_progress = excluded.legends_progress"
check "legend medals are OR-ed and attempts keep the max" \
  '{"replay": true, "rewrite": true, "attempts": 2, "historical": false}' \
  "$(q "select (legends_progress->'opera')::text from public.player_progress where user_id='$A'")"
check "medals for another game are added" 'true' "$(q "select legends_progress->'evergreen'->>'historical' from public.player_progress where user_id='$A'")"

# 3. Preferences: one feature writes only its own key; progress lists union.
as_user "update public.player_progress set preferences='{\"academyExercises\":[\"e2\"],\"academyPositions\":[\"queen-joins-attack\"]}' where user_id='$A'"
check "unrelated preferences (sound/haptics) are kept" '{"sound": true}' "$(q "select (preferences->'feedback')::text from public.player_progress where user_id='$A'")"
check "guided-lesson exercises are unioned" '["e1", "e2"]' "$(q "select (preferences->'academyExercises')::text from public.player_progress where user_id='$A'")"
as_user "update public.player_progress set preferences='{\"feedback\":{\"sound\":false}}' where user_id='$A'"
check "a preference the client owns still updates" '{"sound": false}' "$(q "select (preferences->'feedback')::text from public.player_progress where user_id='$A'")"
check "and progress lists survive that write" '["queen-joins-attack"]' "$(q "select (preferences->'academyPositions')::text from public.player_progress where user_id='$A'")"

# 4. Bad input is ignored, not stored.
as_user "update public.player_progress set puzzle_progress='[5, null, \"\", \"p4\"]' where user_id='$A'"
check "non-string / empty ids are dropped" '["p1", "p2", "p3", "p4"]' "$(q "select puzzle_progress::text from public.player_progress where user_id='$A'")"

# 5. Simultaneous writes: two sessions each save a different puzzle list from the
#    same stale read. Session 1 holds its row lock for 2s; session 2 waits, then
#    must merge into session 1's committed value.
q "insert into public.player_progress(user_id) values ('$B')"
( $PSQL -v ON_ERROR_STOP=1 -qtAX -c "begin; set local role authenticated; update public.player_progress set puzzle_progress='[\"web-1\"]' where user_id='$B'; select pg_sleep(2); commit;" >/dev/null ) &
sleep 0.5
( $PSQL -v ON_ERROR_STOP=1 -qtAX -c "begin; set local role authenticated; insert into public.player_progress(user_id, puzzle_progress) values ('$B','[\"ios-1\"]') on conflict (user_id) do update set puzzle_progress = excluded.puzzle_progress; commit;" >/dev/null ) &
wait
check "concurrent website + iOS saves both survive" '["web-1", "ios-1"]' "$(q "select puzzle_progress::text from public.player_progress where user_id='$B'")"

# 6. Many parallel writers (offline devices reconnecting at once).
for n in $(seq 1 20); do as_user "update public.player_progress set puzzle_progress='[\"burst-$n\"]' where user_id='$B'" & done
wait
check "20 parallel writers: nothing lost" '22' "$(q "select jsonb_array_length(puzzle_progress) from public.player_progress where user_id='$B'")"

# 7. Client roles cannot call the internal helpers directly.
if as_user "select public.cu_union_id_array('[]','[]')" >/dev/null 2>&1; then check "helpers are not executable by clients" denied allowed; else check "helpers are not executable by clients" denied denied; fi

# 8. Account deletion still removes the row (cascade from profiles).
q "delete from public.profiles where id='$A'"
check "deleting the account removes its progress" '0' "$(q "select count(*) from public.player_progress where user_id='$A'")"

[ "$fail" = 0 ] && echo "All player_progress merge tests passed." || { echo "player_progress merge tests FAILED"; exit 1; }
