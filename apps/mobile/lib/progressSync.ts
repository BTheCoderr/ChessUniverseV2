import type { Session } from "@supabase/supabase-js";
import { loadTutorialProgress,saveExerciseSolved,type TutorialRemote,type TutorialStoreOptions } from "@/lib/academyTutorialProgress";
import { prefixedStorage } from "@/lib/storage";
import { idList,loadOwned,mergeIds,sameIds,updateOwned,type OwnedRemote,type OwnedStoreOptions } from "@/lib/ownedStore";
import { supabase } from "@/lib/supabase";
const PUZZLE_KEY="puzzle-progress-v1";
/** Unscoped key written by 1.0 (4). It is migrated into owner-scoped storage on first load, then removed. */
const LEGACY_ACADEMY_KEY="academy-complete-v1";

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

// Puzzle progress is stored per owner on the device (fixes progress leaking
// between accounts on one iPhone) and merged with player_progress.puzzle_progress,
// the same column the website uses. The account is always read before writing.
const puzzleRemote:OwnedRemote<string[]>={
  async load(userId){const {data,error}=await supabase!.from("player_progress").select("puzzle_progress").eq("user_id",userId).maybeSingle();if(error)return null;return idList(data?.puzzle_progress)},
  async save(userId,value){const {error}=await supabase!.from("player_progress").upsert({user_id:userId,puzzle_progress:value,updated_at:new Date().toISOString()},{onConflict:"user_id"});return !error},
};
function puzzleStore():OwnedStoreOptions<string[]>{return {storage:prefixedStorage,key:"puzzle-progress-v2",legacyKey:PUZZLE_KEY,remote:supabase?puzzleRemote:null,empty:()=>[],normalize:idList,merge:mergeIds,same:sameIds}}
export async function loadPuzzleProgress(session:Session|null){return (await loadOwned(puzzleStore(),session?.user.id??null)).value}
export async function recordPuzzleSolved(session:Session|null,id:string,_existing?:string[]){return (await updateOwned(puzzleStore(),session?.user.id??null,(current)=>mergeIds(current,[id]))).value}

// Piece-decision positions (website ACADEMY_POSITIONS) live next to the guided
// lessons in player_progress.preferences, under their own field. Writes start
// from the preferences row that was just read, so other settings are kept.
const POSITIONS_FIELD="academyPositions";
const positionsRemote:OwnedRemote<string[]>={
  async load(userId){const prefs=await academyRemote.loadPreferences(userId);return prefs===null?null:idList(prefs[POSITIONS_FIELD])},
  async save(userId,value){const prefs=await academyRemote.loadPreferences(userId);if(prefs===null)return false;return academyRemote.savePreferences(userId,{...prefs,[POSITIONS_FIELD]:value})},
};
function positionsStore():OwnedStoreOptions<string[]>{return {storage:prefixedStorage,key:"academy-positions-v1",remote:supabase?positionsRemote:null,empty:()=>[],normalize:idList,merge:mergeIds,same:sameIds}}
export async function loadAcademyPositions(session:Session|null){return loadOwned(positionsStore(),session?.user.id??null)}
export async function recordAcademyPosition(session:Session|null,id:string){return updateOwned(positionsStore(),session?.user.id??null,(current)=>mergeIds(current,[id]))}
