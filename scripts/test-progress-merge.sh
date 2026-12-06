#!/usr/bin/env bash
# Tests supabase/migrations/024_player_progress_atomic_merge.sql against a real
# Postgres (local cluster or the CI service container), on top of the real
# migration 012 (player_progress table, grants and row-level security).
# Never touches production: it only runs against a database named cu_test.
#   PSQL="psql -h localhost -U postgres -d cu_test" scripts/test-progress-merge.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PSQL="${PSQL:-psql -d cu_test}"
q() { $PSQL -v ON_ERROR_STOP=1 -qtAX -c "$1"; }
# as_user <user id> <sql>: what a signed-in client can do (authenticated role, RLS applies, auth.uid() = user id).
as_user() { $PSQL -v ON_ERROR_STOP=1 -qtAX -c "set request.jwt.claim.sub = '$1'; set role authenticated; $2"; }
fail=0
check() { # name expected actual
  if [ "$2" == "$3" ]; then echo "ok   - $1"; else echo "FAIL - $1"; echo "       expected: $2"; echo "       actual:   $3"; fail=1; fi
}
A=00000000-0000-0000-0000-00000000000a
B=00000000-0000-0000-0000-00000000000b
progress_of() { q "select puzzle_progress::text || legends_progress::text || preferences::text from public.player_progress where user_id='$1'"; }

# The setup drops and recreates schemas, so refuse anything but the throwaway database.
DB="$(q "select current_database()")"
if [ "$DB" != "cu_test" ]; then echo "Refusing to run against database '$DB' (expected cu_test)."; exit 1; fi

$PSQL -v ON_ERROR_STOP=1 -q -f "$ROOT/supabase/tests/player_progress_merge_setup.sql" >/dev/null
$PSQL -v ON_ERROR_STOP=1 -q -f "$ROOT/supabase/migrations/012_account_progress_sync_foundation.sql" >/dev/null
# Existing progress before the migration must survive it untouched.
q "insert into public.player_progress(user_id, puzzle_progress, legends_progress, preferences)
   values ('$A', '[\"p1\",\"p2\"]', '{\"opera\":{\"replay\":true,\"historical\":false,\"rewrite\":false,\"attempts\":2}}', '{\"feedback\":{\"sound\":true},\"academyExercises\":[\"e1\"]}')"
BEFORE=$(progress_of "$A")
$PSQL -v ON_ERROR_STOP=1 -q -f "$ROOT/supabase/migrations/024_player_progress_atomic_merge.sql" >/dev/null
$PSQL -v ON_ERROR_STOP=1 -q -f "$ROOT/supabase/migrations/024_player_progress_atomic_merge.sql" >/dev/null # idempotent
check "applying the migration (twice) leaves existing progress unchanged" "$BEFORE" "$(progress_of "$A")"

# 1. A stale client (like 1.0 (4)) overwrites puzzle_progress with only its local list.
as_user $A "update public.player_progress set puzzle_progress='[\"p3\"]' where user_id='$A'"
check "stale puzzle write is unioned, not overwritten" '["p1", "p2", "p3"]' "$(q "select puzzle_progress::text from public.player_progress where user_id='$A'")"

# 2. Website-style upsert (insert ... on conflict do update) with a partial legends object.
as_user $A "insert into public.player_progress(user_id, legends_progress) values ('$A', '{\"opera\":{\"replay\":false,\"rewrite\":true,\"attempts\":1},\"evergreen\":{\"historical\":true,\"attempts\":0}}')
         on conflict (user_id) do update set legends_progress = excluded.legends_progress"
check "legend medals are OR-ed and attempts keep the max" \
  '{"replay": true, "rewrite": true, "attempts": 2, "historical": false}' \
  "$(q "select (legends_progress->'opera')::text from public.player_progress where user_id='$A'")"
check "medals for another game are added" 'true' "$(q "select legends_progress->'evergreen'->>'historical' from public.player_progress where user_id='$A'")"

# 3. Preferences: one feature writes only its own key; progress lists union.
as_user $A "update public.player_progress set preferences='{\"academyExercises\":[\"e2\"],\"academyPositions\":[\"queen-joins-attack\"]}' where user_id='$A'"
check "unrelated preferences (sound/haptics) are kept" '{"sound": true}' "$(q "select (preferences->'feedback')::text from public.player_progress where user_id='$A'")"
check "guided-lesson exercises are unioned" '["e1", "e2"]' "$(q "select (preferences->'academyExercises')::text from public.player_progress where user_id='$A'")"
as_user $A "update public.player_progress set preferences='{\"feedback\":{\"sound\":false}}' where user_id='$A'"
check "a preference the client owns still updates" '{"sound": false}' "$(q "select (preferences->'feedback')::text from public.player_progress where user_id='$A'")"
check "and progress lists survive that write" '["queen-joins-attack"]' "$(q "select (preferences->'academyPositions')::text from public.player_progress where user_id='$A'")"

# 4. Bad input is ignored, not stored.
as_user $A "update public.player_progress set puzzle_progress='[5, null, \"\", \"p4\"]' where user_id='$A'"
check "non-string / empty ids are dropped" '["p1", "p2", "p3", "p4"]' "$(q "select puzzle_progress::text from public.player_progress where user_id='$A'")"

# 5. Simultaneous writes: two sessions each save from the same stale read.
#    Session 1 holds its row lock for 2s; session 2 waits, then must merge into
#    session 1's committed value.
q "insert into public.player_progress(user_id) values ('$B')"
( $PSQL -v ON_ERROR_STOP=1 -qtAX -c "begin; set local request.jwt.claim.sub = '$B'; set local role authenticated; update public.player_progress set puzzle_progress='[\"web-1\"]' where user_id='$B'; select pg_sleep(2); commit;" >/dev/null ) &
sleep 0.5
( $PSQL -v ON_ERROR_STOP=1 -qtAX -c "begin; set local request.jwt.claim.sub = '$B'; set local role authenticated; insert into public.player_progress(user_id, puzzle_progress) values ('$B','[\"ios-1\"]') on conflict (user_id) do update set puzzle_progress = excluded.puzzle_progress; commit;" >/dev/null ) &
wait
check "concurrent website + iOS puzzle saves both survive" '["web-1", "ios-1"]' "$(q "select puzzle_progress::text from public.player_progress where user_id='$B'")"

#    Same race on Legends medals and on the shared preferences object.
( $PSQL -v ON_ERROR_STOP=1 -qtAX -c "begin; set local request.jwt.claim.sub = '$B'; set local role authenticated; insert into public.player_progress(user_id, legends_progress) values ('$B','{\"opera\":{\"replay\":true,\"historical\":false,\"rewrite\":false,\"attempts\":3}}') on conflict (user_id) do update set legends_progress = excluded.legends_progress; update public.player_progress set preferences='{\"feedback\":{\"sound\":false},\"academyExercises\":[\"web-lesson\"]}' where user_id='$B'; select pg_sleep(2); commit;" >/dev/null ) &
sleep 0.5
( $PSQL -v ON_ERROR_STOP=1 -qtAX -c "begin; set local request.jwt.claim.sub = '$B'; set local role authenticated; insert into public.player_progress(user_id, legends_progress) values ('$B','{\"opera\":{\"replay\":false,\"historical\":true,\"rewrite\":false,\"attempts\":1}}') on conflict (user_id) do update set legends_progress = excluded.legends_progress; insert into public.player_progress(user_id, preferences) values ('$B','{\"mobileAcademyComplete\":[\"board-basics\"],\"academyExercises\":[\"ios-lesson\"]}') on conflict (user_id) do update set preferences = excluded.preferences; commit;" >/dev/null ) &
wait
check "concurrent Legends saves keep both medals and the higher attempt count" \
  '{"replay": true, "rewrite": false, "attempts": 3, "historical": true}' \
  "$(q "select (legends_progress->'opera')::text from public.player_progress where user_id='$B'")"
check "concurrent guided-lesson saves keep both exercises" '["web-lesson", "ios-lesson"]' "$(q "select (preferences->'academyExercises')::text from public.player_progress where user_id='$B'")"
check "and the other client's sound setting and lessons are kept" '{"sound": false}["board-basics"]' "$(q "select (preferences->'feedback')::text || (preferences->'mobileAcademyComplete')::text from public.player_progress where user_id='$B'")"

# 6. Many parallel writers (offline devices reconnecting at once).
for n in $(seq 1 20); do as_user $B "update public.player_progress set puzzle_progress='[\"burst-$n\"]' where user_id='$B'" & done
wait
check "20 parallel writers: nothing lost" '22' "$(q "select jsonb_array_length(puzzle_progress) from public.player_progress where user_id='$B'")"

# 7. Accounts stay isolated: the merge only ever runs for the row that row-level
#    security already lets the signed-in user update.
A_BEFORE=$(progress_of "$A")
as_user $B "update public.player_progress set puzzle_progress='[\"from-b\"]', legends_progress='{\"opera\":{\"rewrite\":true,\"attempts\":99}}', preferences='{\"academyExercises\":[\"from-b\"]}' where user_id='$A'"
check "one account cannot merge progress into another account's row" "$A_BEFORE" "$(progress_of "$A")"
if as_user $B "insert into public.player_progress(user_id, puzzle_progress) values ('$A','[\"from-b\"]') on conflict (user_id) do update set puzzle_progress = excluded.puzzle_progress" >/dev/null 2>&1; then
  check "an upsert aimed at another account is rejected" rejected accepted; else check "an upsert aimed at another account is rejected" rejected rejected; fi
check "and that account is still unchanged" "$A_BEFORE" "$(progress_of "$A")"
check "one account cannot read another account's progress" '0' "$(as_user $B "select count(*) from public.player_progress where user_id='$A'")"
if $PSQL -v ON_ERROR_STOP=1 -qtAX -c "set role anon; select count(*) from public.player_progress" >/dev/null 2>&1; then
  check "signed-out clients have no access" denied allowed; else check "signed-out clients have no access" denied denied; fi

# 8. The merge never raises, so odd stored data can never block an account's
#    later saves. (Stored directly, the way data written before the migration would be.)
q "alter table public.player_progress disable trigger player_progress_merge_on_update;
   update public.player_progress set legends_progress='{\"odd\":5,\"big\":{\"replay\":true,\"attempts\":99999999999}}' where user_id='$B';
   alter table public.player_progress enable trigger player_progress_merge_on_update;"
if as_user $B "update public.player_progress set legends_progress='{\"big\":{\"attempts\":1},\"opera\":{\"attempts\":1e400}}' where user_id='$B'" >/dev/null 2>&1 \
   && as_user $B "update public.player_progress set puzzle_progress='[\"after-odd-data\"]' where user_id='$B'" >/dev/null 2>&1; then
  check "saves still succeed for a row holding out-of-range or malformed values" saved saved; else check "saves still succeed for a row holding out-of-range or malformed values" saved rejected; fi
check "an out-of-range attempt count is kept, not an error" '{"replay": true, "rewrite": false, "attempts": 99999999999, "historical": false}' \
  "$(q "select (legends_progress->'big')::text from public.player_progress where user_id='$B'")"
check "a value that is not a medal record is kept as it was" '5' "$(q "select (legends_progress->'odd')::text from public.player_progress where user_id='$B'")"
check "and the puzzle saved afterwards is there" 't' "$(q "select puzzle_progress ? 'after-odd-data' from public.player_progress where user_id='$B'")"

# 9. Client roles cannot call the internal helpers directly.
if as_user $A "select public.cu_union_id_array('[]','[]')" >/dev/null 2>&1; then check "helpers are not executable by clients" denied allowed; else check "helpers are not executable by clients" denied denied; fi

# 10. Account deletion still removes the row (cascade from profiles) and leaves the other account alone.
B_BEFORE=$(progress_of "$B")
q "delete from public.profiles where id='$A'"
check "deleting the account removes its progress" '0' "$(q "select count(*) from public.player_progress where user_id='$A'")"
check "and the other account's progress is untouched" "$B_BEFORE" "$(progress_of "$B")"

[ "$fail" = 0 ] && echo "All player_progress merge tests passed." || { echo "player_progress merge tests FAILED"; exit 1; }
