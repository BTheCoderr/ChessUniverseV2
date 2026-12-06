import type { Session } from "@supabase/supabase-js";
import { loadTutorialProgress,saveExerciseSolved,type TutorialRemote,type TutorialStoreOptions } from "@/lib/academyTutorialProgress";
import { prefixedStorage,readJson,writeJson } from "@/lib/storage";
import { supabase } from "@/lib/supabase";
const PUZZLE_KEY="puzzle-progress-v1";
/** Unscoped key written by 1.0 (4). It is migrated into owner-scoped storage on first load, then removed. */
const LEGACY_ACADEMY_KEY="academy-complete-v1";
function strings(value:unknown){return Array.isArray(value)?value.filter((v):v is string=>typeof v==="string"):[]}
function union(a:string[],b:string[]){return [...new Set([...a,...b])]}

// Guided Academy progress lives in player_progress.preferences next to other
// settings. Reads report failure as null so a failed request never overwrites
// those settings, and writes always start from the row that was just read.
const academyRemote:TutorialRemote={
  async loadPreferences(userId){
    const {data,error}=await supabase.from("player_progress").select("preferences").eq("user_id",userId).maybeSingle();
    if(error)return null;
    const preferences=data?.preferences;
    return preferences&&typeof preferences==="object"&&!Array.isArray(preferences)?preferences as Record<string,unknown>:{};
  },
  async savePreferences(userId,preferences){
    const {error}=await supabase.from("player_progress").upsert({user_id:userId,preferences,updated_at:new Date().toISOString()},{onConflict:"user_id"});
    return !error;
  },
};
function academyStore():TutorialStoreOptions{return {storage:prefixedStorage,remote:supabase?academyRemote:null,legacyKey:LEGACY_ACADEMY_KEY}}
/** Device progress for the signed-in user (or guest), merged with the account when online. */
export function loadAcademyProgress(session:Session|null){return loadTutorialProgress(academyStore(),session?.user.id??null)}
/** Called only when an exercise was actually solved on the board. */
export function recordAcademyExercise(session:Session|null,exerciseId:string){return saveExerciseSolved(academyStore(),session?.user.id??null,exerciseId)}

export async function loadPuzzleProgress(session:Session|null){const local=await readJson<string[]>(PUZZLE_KEY,[]);if(!session||!supabase)return local;const {data}=await supabase.from("player_progress").select("puzzle_progress").eq("user_id",session.user.id).maybeSingle();const merged=union(local,strings(data?.puzzle_progress));await writeJson(PUZZLE_KEY,merged);await supabase.from("player_progress").upsert({user_id:session.user.id,puzzle_progress:merged,updated_at:new Date().toISOString()},{onConflict:"user_id"});return merged}
export async function recordPuzzleSolved(session:Session|null,id:string,existing:string[]){const next=union(existing,[id]);await writeJson(PUZZLE_KEY,next);if(session&&supabase)await supabase.from("player_progress").upsert({user_id:session.user.id,puzzle_progress:next,updated_at:new Date().toISOString()},{onConflict:"user_id"});return next}
