import {
  clearTutorialProgress,
  loadTutorialProgress,
  saveExerciseSolved,
  type TutorialRemote,
  type TutorialStorage,
  type TutorialStoreOptions,
} from "./academyTutorialProgress";
import { loadPlayerPreferences, savePlayerPreferences } from "./playerPreferences";
import { supabase } from "./supabase";

/**
 * Website storage for the guided Academy lessons. The rules (who owns which
 * progress, what is merged, when a lesson is awarded) live in
 * academyTutorialProgress.ts and are shared with the iOS app.
 */
const STORAGE_PREFIX = "chess-universe-";

const browserStorage: TutorialStorage = {
  async getItem(key) {
    try {
      return window.localStorage.getItem(STORAGE_PREFIX + key);
    } catch {
      return null;
    }
  },
  async setItem(key, value) {
    try {
      window.localStorage.setItem(STORAGE_PREFIX + key, value);
    } catch {
      // Lessons stay playable when browser storage is unavailable.
    }
  },
  async removeItem(key) {
    try {
      window.localStorage.removeItem(STORAGE_PREFIX + key);
    } catch {
      // Nothing else is required when browser storage is unavailable.
    }
  },
};

const accountRemote: TutorialRemote = {
  loadPreferences: loadPlayerPreferences,
  savePreferences: savePlayerPreferences,
};

function store(): TutorialStoreOptions {
  return { storage: browserStorage, remote: supabase ? accountRemote : null };
}

export function loadGuidedLessonProgress(userId: string | null) {
  return loadTutorialProgress(store(), userId);
}

export function recordGuidedLessonExercise(userId: string | null, exerciseId: string) {
  return saveExerciseSolved(store(), userId, exerciseId);
}

/** Remove one account's lesson progress from this browser, e.g. after the account was deleted. */
export function clearGuidedLessonProgress(userId: string) {
  return clearTutorialProgress(browserStorage, userId);
}
