import type { Json } from "./database.types";
import { supabase } from "./supabase";

/**
 * `player_progress.preferences` is one JSON object shared by several features:
 * sound and haptics (`feedback`) and guided Academy progress
 * (`mobileAcademyComplete`, `academyExercises`). Every writer must keep the
 * keys it does not own, so writes always start from what the account has.
 */
export type PlayerPreferences = Record<string, unknown>;

/** Resolves `{}` when the account has no row yet and `null` when it could not be read. */
export async function loadPlayerPreferences(userId: string): Promise<PlayerPreferences | null> {
  if (!supabase) return null;

  const { data, error } = await supabase
    .from("player_progress")
    .select("preferences")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) return null;

  const preferences = data?.preferences;
  return preferences && typeof preferences === "object" && !Array.isArray(preferences)
    ? (preferences as PlayerPreferences)
    : {};
}

/** Replaces the whole object. Resolves true only when the write was confirmed. */
export async function savePlayerPreferences(userId: string, preferences: PlayerPreferences): Promise<boolean> {
  if (!supabase) return false;

  const { error } = await supabase
    .from("player_progress")
    .upsert(
      {
        user_id: userId,
        preferences: preferences as unknown as Json,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" }
    );
  return !error;
}

/**
 * Change some preferences and keep the rest. Nothing is written when the
 * current preferences could not be read, so a failed request can never erase
 * another feature's data.
 */
export async function updatePlayerPreferences(userId: string, changes: PlayerPreferences): Promise<boolean> {
  const current = await loadPlayerPreferences(userId);
  if (current === null) return false;
  return savePlayerPreferences(userId, { ...current, ...changes });
}
