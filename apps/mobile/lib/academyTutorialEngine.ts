/**
 * Generated from ../../src/lib/academyTutorialEngine.ts (the website's guided Academy).
 * Do not edit directly. Regenerate: node scripts/sync-mobile-academy.mjs
 */
/**
 * Lesson engine for the guided Academy: move validation, contextual feedback,
 * progressive hints, scripted opponent replies and demonstration playback.
 *
 * Pure chess.js logic with no UI or storage, so the website, the native iOS
 * app and the Node test suites all run exactly the same rules. The native copy
 * in apps/mobile/lib is generated: node scripts/sync-mobile-academy.mjs
 */
import { Chess, type Move, type Square } from "chess.js";
import {
  TUTORIAL_BLACK_FIRST_FEN,
  TUTORIAL_LESSONS,
  type TutorialColor,
  type TutorialDemo,
  type TutorialExercise,
  type TutorialLesson,
  type TutorialPlayerStep,
  type TutorialStep,
} from "./academyTutorial.ts";

export type TutorialBoardMove = { from: Square; to: Square };

export type TutorialPlayedMove = TutorialBoardMove & {
  san: string;
  /** SAN with a leading "…" for Black, matching the lesson text. */
  label: string;
  color: TutorialColor;
};

export type ExerciseState = {
  fen: string;
  stepIndex: number;
  /** Hints revealed for the current step (0 = none). */
  hintLevel: number;
  /** Wrong moves on the current step. */
  mistakes: number;
  totalMistakes: number;
  hintsUsed: number;
  lastMove: TutorialBoardMove | null;
  complete: boolean;
};

export type AttemptOutcome =
  | { kind: "correct"; state: ExerciseState; feedback: string; move: TutorialPlayedMove }
  | { kind: "wrong"; state: ExerciseState; feedback: string; move: TutorialPlayedMove }
  | { kind: "illegal"; state: ExerciseState; feedback: string }
  | { kind: "ignored"; state: ExerciseState; feedback: string };

export type TutorialHint = {
  level: number;
  maxLevel: number;
  text: string;
  /** Squares to highlight: the piece to move, then also its destination. */
  squares: Square[];
  /** True once the model move itself has been shown. */
  revealed: boolean;
};

export type DemoFrame = {
  /** Position after the move. */
  fen: string;
  move: TutorialPlayedMove;
  note: string;
};

const PIECE_NAMES: Record<string, string> = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
const PIECE_VALUES: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

function colorName(color: TutorialColor) {
  return color === "w" ? "White" : "Black";
}

export function tutorialMoveLabel(color: TutorialColor, san: string) {
  return color === "b" ? `…${san}` : san;
}

export function tutorialMoveParts(uci: string) {
  return {
    from: uci.slice(0, 2) as Square,
    to: uci.slice(2, 4) as Square,
    promotion: uci.length > 4 ? uci[4] : undefined,
  };
}

function playUci(game: Chess, uci: string): Move | null {
  const parts = tutorialMoveParts(uci);
  try {
    return game.move({ from: parts.from, to: parts.to, ...(parts.promotion ? { promotion: parts.promotion } : {}) });
  } catch {
    return null;
  }
}

function played(move: Move): TutorialPlayedMove {
  return { from: move.from, to: move.to, san: move.san, label: tutorialMoveLabel(move.color, move.san), color: move.color };
}

export function startExercise(exercise: TutorialExercise): ExerciseState {
  return {
    fen: exercise.fen,
    stepIndex: 0,
    hintLevel: 0,
    mistakes: 0,
    totalMistakes: 0,
    hintsUsed: 0,
    lastMove: null,
    complete: exercise.steps.length === 0,
  };
}

export function currentStep(exercise: TutorialExercise, state: ExerciseState): TutorialStep | null {
  return state.complete ? null : exercise.steps[state.stepIndex] ?? null;
}

/** The side the learner plays in this exercise. */
export function exercisePlayerColor(exercise: TutorialExercise): TutorialColor {
  const turn: TutorialColor = exercise.fen.split(" ")[1] === "b" ? "b" : "w";
  const opponentMovesFirst = exercise.steps.findIndex((step) => step.actor === "player") % 2 === 1;
  return opponentMovesFirst ? (turn === "w" ? "b" : "w") : turn;
}

export function playerStepCount(exercise: TutorialExercise) {
  return exercise.steps.filter((step) => step.actor === "player").length;
}

function advance(exercise: TutorialExercise, state: ExerciseState, game: Chess, move: Move): ExerciseState {
  const stepIndex = state.stepIndex + 1;
  return {
    ...state,
    fen: game.fen(),
    stepIndex,
    hintLevel: 0,
    mistakes: 0,
    lastMove: { from: move.from, to: move.to },
    complete: stepIndex >= exercise.steps.length,
  };
}

/**
 * What goes concretely wrong after a move, if anything: it allows mate in one,
 * or it leaves the moved piece to be won.
 */
export function moveConsequence(after: Chess, made: Move): string | null {
  const opponent = colorName(after.turn());
  const replies = after.moves({ verbose: true });

  for (const reply of replies) {
    after.move({ from: reply.from, to: reply.to, promotion: reply.promotion });
    const mate = after.isCheckmate();
    after.undo();
    if (mate) return `${opponent} answers ${reply.san}, which is checkmate.`;
  }

  const movedType = made.promotion ?? made.piece;
  if (movedType === "k") return null;

  const captures = replies.filter((reply) => reply.to === made.to && reply.captured);
  if (captures.length === 0) return null;

  const cheapest = captures.reduce((best, reply) => (PIECE_VALUES[reply.piece] < PIECE_VALUES[best.piece] ? reply : best));
  const gained = made.captured ? PIECE_VALUES[made.captured] : 0;
  const defended = after.isAttacked(made.to, made.color);
  const loss = PIECE_VALUES[movedType] - gained - (defended ? PIECE_VALUES[cheapest.piece] : 0);
  if (loss <= 0) return null;

  return `${opponent} answers ${cheapest.san} and wins your ${PIECE_NAMES[movedType]}.`;
}

function wrongMoveFeedback(step: TutorialPlayerStep, after: Chess, made: Move) {
  const uci = `${made.from}${made.to}${made.promotion ?? ""}`;
  const exact = step.responses?.[uci] ?? step.responses?.[uci.slice(0, 4)];
  if (exact) return exact;

  const label = tutorialMoveLabel(made.color, made.san);
  const consequence = moveConsequence(after, made);
  if (consequence) return `You played ${label}, but ${consequence}`;

  return `You played ${label}. ${step.responses?.[`piece:${made.piece}`] ?? step.mistake}`;
}

function illegalMoveFeedback(game: Chess, from: string, to: string) {
  const piece = game.get(from as Square);
  if (!piece || piece.color !== game.turn()) return "Choose one of your own pieces first, then the square you want to move it to.";

  const name = PIECE_NAMES[piece.type];
  if (game.moves({ square: from as Square }).length === 0) {
    return game.inCheck()
      ? `Your king is in check and the ${name} on ${from} cannot help. Choose a move that answers the check.`
      : `The ${name} on ${from} has no legal moves in this position. Choose another piece.`;
  }
  if (game.inCheck()) return `Your king is in check, so the ${name} cannot go to ${to}. Only moves that answer the check are legal.`;
  return `The ${name} on ${from} cannot move to ${to}. Select the piece to see its legal squares.`;
}

/** Validate a move the learner tried on the board. Never mutates `state`. */
export function attemptMove(exercise: TutorialExercise, state: ExerciseState, from: string, to: string): AttemptOutcome {
  const step = currentStep(exercise, state);
  if (!step || step.actor !== "player") return { kind: "ignored", state, feedback: "" };

  const game = new Chess(state.fen);
  const candidates = game.moves({ verbose: true }).filter((move) => move.from === from && move.to === to);
  if (candidates.length === 0) return { kind: "illegal", state, feedback: illegalMoveFeedback(game, from, to) };

  const accepted = step.accept.find((uci) => uci.slice(0, 4) === `${from}${to}`);
  const promotion = accepted && accepted.length > 4 ? accepted[4] : "q";
  const chosen = candidates.find((move) => !move.promotion || move.promotion === promotion) ?? candidates[0];
  const made = game.move({ from: chosen.from, to: chosen.to, promotion: chosen.promotion });

  if (accepted) {
    return { kind: "correct", state: advance(exercise, state, game, made), feedback: step.success, move: played(made) };
  }

  return {
    kind: "wrong",
    state: { ...state, mistakes: state.mistakes + 1, totalMistakes: state.totalMistakes + 1 },
    feedback: wrongMoveFeedback(step, game, made),
    move: played(made),
  };
}

/** Play the scripted opponent reply, if it is the opponent's turn in the script. */
export function playOpponentStep(exercise: TutorialExercise, state: ExerciseState) {
  const step = currentStep(exercise, state);
  if (!step || step.actor !== "opponent") return null;

  const game = new Chess(state.fen);
  const made = playUci(game, step.uci);
  if (!made) return null;

  return { state: advance(exercise, state, game, made), move: played(made), note: step.note };
}

function modelMove(step: TutorialPlayerStep, fen: string) {
  for (const uci of step.accept) {
    const made = playUci(new Chess(fen), uci);
    if (made) return made;
  }
  return null;
}

/** The hint currently revealed for this step, or null when none was requested. */
export function currentHint(exercise: TutorialExercise, state: ExerciseState): TutorialHint | null {
  const step = currentStep(exercise, state);
  if (!step || step.actor !== "player" || state.hintLevel <= 0) return null;

  const maxLevel = step.hints.length + 1;
  const level = Math.min(state.hintLevel, maxLevel);
  const model = modelMove(step, state.fen);

  if (level <= step.hints.length) {
    return {
      level,
      maxLevel,
      text: step.hints[level - 1],
      squares: level >= 2 && model ? [model.from] : [],
      revealed: false,
    };
  }

  return {
    level,
    maxLevel,
    text: model
      ? `Play ${tutorialMoveLabel(model.color, model.san)}: move the ${PIECE_NAMES[model.piece]} from ${model.from} to ${model.to}.`
      : step.hints[step.hints.length - 1],
    squares: model ? [model.from, model.to] : [],
    revealed: true,
  };
}

/** Reveal the next hint. The last level shows the move itself. */
export function requestHint(exercise: TutorialExercise, state: ExerciseState): ExerciseState {
  const step = currentStep(exercise, state);
  if (!step || step.actor !== "player") return state;
  const maxLevel = step.hints.length + 1;
  if (state.hintLevel >= maxLevel) return state;
  return { ...state, hintLevel: state.hintLevel + 1, hintsUsed: state.hintsUsed + 1 };
}

/** Positions and narration for the animated demonstration. Throws on an illegal script. */
export function buildDemoFrames(demo: TutorialDemo): DemoFrame[] {
  const game = new Chess(demo.fen);
  return demo.steps.map((step, index) => {
    const made = playUci(game, step.uci);
    if (!made) throw new Error(`Demonstration move ${index + 1} (${step.uci}) is illegal`);
    return { fen: game.fen(), move: played(made), note: step.note };
  });
}

/**
 * When a king castles, the rook moves too. Boards use this to animate both.
 * Returns null for every other move.
 */
export function castlingRookMove(move: TutorialBoardMove, fenAfter: string): TutorialBoardMove | null {
  if (move.from[1] !== move.to[1]) return null;
  const fromFile = move.from.charCodeAt(0);
  const toFile = move.to.charCodeAt(0);
  if (Math.abs(fromFile - toFile) !== 2) return null;
  if (new Chess(fenAfter).get(move.to)?.type !== "k") return null;
  const rank = move.to[1];
  return toFile > fromFile
    ? { from: `h${rank}` as Square, to: `f${rank}` as Square }
    : { from: `a${rank}` as Square, to: `d${rank}` as Square };
}

const UCI_PATTERN = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
const PIECE_KEY_PATTERN = /^piece:[pnbrqk]$/;

/**
 * Structural and chess validation of the whole curriculum. Every branch of
 * accepted moves is walked, so a scripted reply can never be illegal for a
 * learner who chose a different accepted move. Returns a list of problems.
 */
export function validateTutorialLessons(lessons: readonly TutorialLesson[] = TUTORIAL_LESSONS): string[] {
  const problems: string[] = [];
  const lessonIds = new Set<string>();
  const exerciseIds = new Set<string>();

  for (const lesson of lessons) {
    const where = `lesson ${lesson.id}`;
    if (lessonIds.has(lesson.id)) problems.push(`${where}: duplicate lesson id`);
    lessonIds.add(lesson.id);
    if (lesson.objectives.length < 2) problems.push(`${where}: needs at least two learning objectives`);
    if (lesson.exercises.length < 2) problems.push(`${where}: needs at least two exercises`);
    if (lesson.blackFirst && lesson.demo.fen !== TUTORIAL_BLACK_FIRST_FEN) {
      problems.push(`${where}: a Black-first lesson must demonstrate from the Black-first start position`);
    }

    try {
      if (buildDemoFrames(lesson.demo).length < 4) problems.push(`${where}: demonstration needs at least four moves`);
    } catch (error) {
      problems.push(`${where}: ${error instanceof Error ? error.message : "invalid demonstration"}`);
    }

    for (const exercise of lesson.exercises) {
      const at = `exercise ${exercise.id}`;
      if (exerciseIds.has(exercise.id)) problems.push(`${at}: duplicate exercise id`);
      exerciseIds.add(exercise.id);
      if (!exercise.id.startsWith(`${lesson.id}/`)) problems.push(`${at}: id must start with "${lesson.id}/"`);
      if (!exercise.steps.some((step) => step.actor === "player")) problems.push(`${at}: has no move for the learner`);

      try {
        new Chess(exercise.fen);
      } catch {
        problems.push(`${at}: invalid FEN`);
        continue;
      }

      const responseSeen = new Map<string, boolean>();
      exercise.steps.forEach((step, index) => {
        if (step.actor !== "player") return;
        if (step.accept.length === 0) problems.push(`${at} step ${index + 1}: no accepted move`);
        if (step.hints.length < 2) problems.push(`${at} step ${index + 1}: needs at least two hints`);
        for (const key of Object.keys(step.responses ?? {})) {
          if (PIECE_KEY_PATTERN.test(key)) continue;
          if (!UCI_PATTERN.test(key)) problems.push(`${at} step ${index + 1}: bad response key "${key}"`);
          else if (step.accept.includes(key)) problems.push(`${at} step ${index + 1}: response "${key}" is also an accepted move`);
          else responseSeen.set(`${index}:${key}`, false);
        }
      });

      const walk = (fen: string, index: number) => {
        const step = exercise.steps[index];
        if (!step) return;

        if (step.actor === "opponent") {
          const game = new Chess(fen);
          if (!playUci(game, step.uci)) problems.push(`${at} step ${index + 1}: scripted reply ${step.uci} is illegal after ${fen}`);
          else walk(game.fen(), index + 1);
          return;
        }

        for (const key of Object.keys(step.responses ?? {})) {
          if (UCI_PATTERN.test(key) && playUci(new Chess(fen), key)) responseSeen.set(`${index}:${key}`, true);
        }

        let legal = 0;
        for (const uci of step.accept) {
          const game = new Chess(fen);
          const made = playUci(game, uci);
          if (!made) {
            if (index === 0) problems.push(`${at} step 1: accepted move ${uci} is illegal`);
            continue;
          }
          legal += 1;
          const consequence = moveConsequence(game, made);
          if (consequence) problems.push(`${at} step ${index + 1}: accepted move ${uci} is unsound — ${consequence}`);
          walk(game.fen(), index + 1);
        }
        if (legal === 0) problems.push(`${at} step ${index + 1}: no accepted move is legal after ${fen}`);
      };
      walk(exercise.fen, 0);

      for (const [key, seen] of responseSeen) {
        if (!seen) problems.push(`${at}: response for ${key.split(":")[1]} can never be played`);
      }
    }
  }

  return problems;
}
