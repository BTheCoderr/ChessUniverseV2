import { useEffect, useMemo, useRef, useState } from "react";
import { Chess, type Square } from "chess.js";
import { ChessBoard } from "./ChessBoard";
import { TUTORIAL_LESSONS, type TutorialLesson } from "../lib/academyTutorial";
import {
  attemptMove,
  buildDemoFrames,
  castlingRookMove,
  currentHint,
  currentStep,
  exercisePlayerColor,
  playOpponentStep,
  requestHint,
  startExercise,
  type TutorialBoardMove,
} from "../lib/academyTutorialEngine";
import {
  completedLessonCount,
  emptyTutorialProgress,
  isLessonComplete,
  mergeTutorialProgress,
  nextExerciseIndex,
  recordExerciseSolved,
  solvedExerciseCount,
  type TutorialProgress,
} from "../lib/academyTutorialProgress";
import { loadGuidedLessonProgress, recordGuidedLessonExercise } from "../lib/academyTutorialStore";

const OPPONENT_REPLY_DELAY_MS = 900;
const DEMO_FIRST_MOVE_DELAY_MS = 500;
const DEMO_MOVE_INTERVAL_MS = 1900;

type Props = {
  userId?: string;
};

type Feedback = { kind: "correct" | "wrong" | "illegal"; text: string };
type Reply = { label: string; text: string };
type Slide = { move: TutorialBoardMove; companion: TutorialBoardMove | null };

function boardPieces(fen: string) {
  return new Chess(fen).board().flatMap((rank, rankIndex) =>
    rank.flatMap((piece, fileIndex) => {
      if (!piece) return [];
      const file = String.fromCharCode(97 + fileIndex);
      return [{
        square: `${file}${8 - rankIndex}` as Square,
        type: piece.type,
        color: piece.color,
      }];
    })
  );
}

/** Slide the moved piece; when the king castles, slide the rook with it. */
function slideFor(move: TutorialBoardMove, fenAfter: string): Slide {
  return { move: { from: move.from, to: move.to }, companion: castlingRookMove(move, fenAfter) };
}

function sideName(color: "w" | "b") {
  return color === "w" ? "White" : "Black";
}

export function GuidedLessons({ userId }: Props) {
  const owner = userId ?? null;
  const [progress, setProgress] = useState<TutorialProgress>(emptyTutorialProgress);
  const [synced, setSynced] = useState(false);
  const [lessonIndex, setLessonIndex] = useState(0);
  const currentOwner = useRef(owner);
  currentOwner.current = owner;

  // Progress belongs to one owner (an account, or the guest in this browser).
  // Start from nothing on every owner change so one account's progress is
  // never shown to the next.
  useEffect(() => {
    let live = true;
    setProgress(emptyTutorialProgress());
    setSynced(false);

    void loadGuidedLessonProgress(owner)
      .then((result) => {
        if (!live) return;
        setProgress(result.progress);
        setSynced(result.synced);
      })
      .catch(() => undefined);

    return () => {
      live = false;
    };
  }, [owner]);

  /** The only way progress grows: an exercise was solved on the board. */
  const exerciseSolved = (exerciseId: string) => {
    const solvedFor = owner;
    setProgress((current) => recordExerciseSolved(current, exerciseId).progress);

    void recordGuidedLessonExercise(owner, exerciseId)
      .then((result) => {
        if (currentOwner.current !== solvedFor) return;
        setProgress((current) => mergeTutorialProgress(current, result.progress));
        setSynced(result.synced);
      })
      .catch(() => undefined);
  };

  const lesson = TUTORIAL_LESSONS[lessonIndex];
  const nextLesson = TUTORIAL_LESSONS[lessonIndex + 1] ?? null;
  const done = completedLessonCount(progress);
  const saveNote = !owner
    ? "Saved in this browser. Sign in to sync with your account and the iOS app."
    : synced
      ? "Synced with your Chess Universe account."
      : "Saved in this browser. It syncs to your account when you are online.";

  return (
    <div className="guided-lessons">
      <div className="piece-school-header">
        <div>
          <div className="eyebrow">GUIDED LESSONS</div>
          <h2>Watch the idea. Then play it.</h2>
          <p>
            Each lesson shows an animated demonstration, then asks you to find the moves yourself.
            A lesson is complete when you have solved every exercise on the board.
          </p>
          <p className="guided-save-note">{saveNote}</p>
        </div>
        <div className="piece-school-score">
          <strong>{done}<span>/{TUTORIAL_LESSONS.length}</span></strong>
          <small>lessons complete</small>
        </div>
      </div>

      <div className="academy-card-picker guided-picker" aria-label="Guided lessons">
        {TUTORIAL_LESSONS.map((item, index) => {
          const complete = isLessonComplete(progress, item.id);
          const solved = solvedExerciseCount(progress, item);
          return (
            <button
              key={item.id}
              className={index === lessonIndex ? "active" : ""}
              aria-pressed={index === lessonIndex}
              onClick={() => setLessonIndex(index)}
            >
              <span>{complete ? "COMPLETED ✓" : `${item.track} · ${solved}/${item.exercises.length}`}</span>
              <strong>{item.title}</strong>
              <small>{item.summary}</small>
            </button>
          );
        })}
      </div>

      <GuidedLessonPlayer
        key={lesson.id}
        lesson={lesson}
        lessonNumber={lessonIndex + 1}
        progress={progress}
        saveNote={saveNote}
        onSolved={exerciseSolved}
        onNextLesson={nextLesson ? () => setLessonIndex(lessonIndex + 1) : null}
        nextLessonTitle={nextLesson?.title ?? null}
      />
    </div>
  );
}

type PlayerProps = {
  lesson: TutorialLesson;
  lessonNumber: number;
  progress: TutorialProgress;
  saveNote: string;
  onSolved: (exerciseId: string) => void;
  onNextLesson: (() => void) | null;
  nextLessonTitle: string | null;
};

function GuidedLessonPlayer({ lesson, lessonNumber, progress, saveNote, onSolved, onNextLesson, nextLessonTitle }: PlayerProps) {
  const [stage, setStage] = useState<"learn" | "practice">("learn");
  const completeWhenOpened = useRef(isLessonComplete(progress, lesson.id)).current;

  // Demonstration: `index` moves have been shown.
  const frames = useMemo(() => buildDemoFrames(lesson.demo), [lesson]);
  const [demoIndex, setDemoIndex] = useState(0);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!playing) return;
    if (demoIndex >= frames.length) {
      setPlaying(false);
      return;
    }

    const timer = window.setTimeout(
      () => setDemoIndex(demoIndex + 1),
      demoIndex === 0 ? DEMO_FIRST_MOVE_DELAY_MS : DEMO_MOVE_INTERVAL_MS
    );
    return () => window.clearTimeout(timer);
  }, [playing, demoIndex, frames]);

  const demoFrame = demoIndex > 0 ? frames[demoIndex - 1] : null;
  const demoFinished = demoIndex >= frames.length;
  const demoFen = demoFrame?.fen ?? lesson.demo.fen;
  const demoSlide = demoFrame ? slideFor(demoFrame.move, demoFrame.fen) : null;

  const toggleDemo = () => {
    if (playing) {
      setPlaying(false);
      return;
    }
    if (demoFinished) setDemoIndex(0);
    setPlaying(true);
  };

  // Practice.
  const [exerciseIndex, setExerciseIndex] = useState(0);
  const exercise = lesson.exercises[exerciseIndex];
  const [state, setState] = useState(() => startExercise(lesson.exercises[0]));
  const [selected, setSelected] = useState<Square | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [reply, setReply] = useState<Reply | null>(null);
  const [slide, setSlide] = useState<Slide | null>(null);

  const openExercise = (index: number) => {
    setPlaying(false);
    setExerciseIndex(index);
    setState(startExercise(lesson.exercises[index]));
    setSelected(null);
    setFeedback(null);
    setReply(null);
    setSlide(null);
    setStage("practice");
  };

  const step = currentStep(exercise, state);
  const waitingForOpponent = step?.actor === "opponent";
  const playerColor = exercisePlayerColor(exercise);
  const hint = currentHint(exercise, state);
  const playerSteps = exercise.steps.filter((item) => item.actor === "player").length;
  const playerStepNumber = exercise.steps.slice(0, state.stepIndex + 1).filter((item) => item.actor === "player").length;
  const boardLocked = state.complete || waitingForOpponent;

  // The scripted opponent answers on its own, with the move animated.
  useEffect(() => {
    if (stage !== "practice" || !waitingForOpponent) return;

    const timer = window.setTimeout(() => {
      const result = playOpponentStep(exercise, state);
      if (!result) return;
      setState(result.state);
      setSlide(slideFor(result.move, result.state.fen));
      setReply({
        label: `${sideName(result.move.color)} replies · ${result.move.label}`,
        text: result.note,
      });
    }, OPPONENT_REPLY_DELAY_MS);

    return () => window.clearTimeout(timer);
  }, [stage, waitingForOpponent, exercise, state]);

  // Completion is recorded here, and only here: when the exercise was solved on the board.
  const solvedCallback = useRef(onSolved);
  solvedCallback.current = onSolved;
  useEffect(() => {
    if (stage !== "practice" || !state.complete) return;
    solvedCallback.current(exercise.id);
  }, [stage, state.complete, exercise.id]);

  const game = useMemo(() => new Chess(stage === "practice" ? state.fen : demoFen), [stage, state.fen, demoFen]);
  const pieces = useMemo(() => boardPieces(game.fen()), [game]);
  const legalTargets = useMemo(() => {
    if (stage !== "practice" || !selected || boardLocked) return [];
    return game.moves({ square: selected, verbose: true }).map((move) => move.to as Square);
  }, [stage, selected, boardLocked, game]);

  const attempt = (from: Square, to: Square) => {
    if (stage !== "practice" || boardLocked) return;
    setSelected(null);

    const outcome = attemptMove(exercise, state, from, to);
    if (outcome.kind === "ignored") return;

    setState(outcome.state);
    setFeedback({ kind: outcome.kind, text: outcome.feedback });
    if (outcome.kind === "correct") {
      setReply(null);
      setSlide(slideFor(outcome.move, outcome.state.fen));
    }
  };

  const onSquareClick = (square: Square) => {
    if (stage !== "practice" || boardLocked) return;
    const piece = game.get(square);

    if (!selected) {
      if (piece?.color === game.turn()) setSelected(square);
      return;
    }
    if (piece?.color === game.turn()) {
      setSelected(square);
      return;
    }
    attempt(selected, square);
  };

  const solvedIds = new Set(progress.exercises);
  if (state.complete && stage === "practice") solvedIds.add(exercise.id);
  const lessonDone = lesson.exercises.every((item) => solvedIds.has(item.id));
  const lastExercise = exerciseIndex === lesson.exercises.length - 1;
  const firstUnsolved = lesson.exercises.findIndex((item) => !solvedIds.has(item.id));
  const showLessonComplete = state.complete && lessonDone && (lastExercise || !completeWhenOpened);
  const solvedCount = solvedExerciseCount(progress, lesson);

  const practicing = stage === "practice";
  const activeSlide = practicing ? slide : demoSlide;

  return (
    <>
      <div className="puzzle-theme-filter guided-stage-tabs" aria-label="Lesson stages">
        <button className={practicing ? "" : "active"} aria-pressed={!practicing} onClick={() => setStage("learn")}>
          1 · Learn
        </button>
        <button
          className={practicing ? "active" : ""}
          aria-pressed={practicing}
          onClick={() => {
            if (!practicing) openExercise(nextExerciseIndex(progress, lesson));
          }}
        >
          2 · Practice {solvedCount}/{lesson.exercises.length}
        </button>
      </div>

      <div className="learn-layout">
        <div className="board-shell tutorial-board">
          <ChessBoard
            pieces={pieces}
            selected={practicing ? selected : null}
            legalTargets={legalTargets}
            lastMove={practicing ? state.lastMove : demoFrame?.move ?? null}
            animatedMove={activeSlide?.move ?? null}
            companionMove={activeSlide?.companion ?? null}
            hintSquares={practicing ? hint?.squares : undefined}
            onSquareClick={onSquareClick}
            onMoveAttempt={practicing ? attempt : undefined}
            disabled={!practicing || boardLocked}
            orientation={practicing ? exercise.orientation : lesson.demo.orientation}
          />
        </div>

        {practicing ? (
          <aside className="game-panel tutorial-panel guided-panel">
            <div className="guided-exercise-tabs" aria-label="Exercises">
              {lesson.exercises.map((item, index) => (
                <button
                  key={item.id}
                  className={index === exerciseIndex ? "active" : ""}
                  aria-pressed={index === exerciseIndex}
                  aria-label={`Exercise ${index + 1}${solvedIds.has(item.id) ? ", solved" : ""}`}
                  onClick={() => openExercise(index)}
                >
                  {solvedIds.has(item.id) ? "✓ " : ""}{index + 1}
                </button>
              ))}
              <span className="guided-side-chip">You are {sideName(playerColor)}</span>
            </div>

            <div className="eyebrow">EXERCISE {exerciseIndex + 1}/{lesson.exercises.length}</div>
            <h2>{exercise.title}</h2>
            <p>{exercise.goal}</p>

            <div aria-live="polite">
              {feedback ? (
                <div className={feedback.kind === "correct" ? "guided-feedback correct" : "guided-feedback wrong"}>
                  <strong>
                    {feedback.kind === "correct" ? "Correct" : feedback.kind === "wrong" ? "Not quite" : "Not a legal move"}
                  </strong>
                  <span>{feedback.text}</span>
                </div>
              ) : null}

              {reply ? (
                <div className="academy-explanation">
                  <strong>{reply.label}</strong>
                  <span>{reply.text}</span>
                </div>
              ) : null}

              {!state.complete ? (
                <div className="academy-explanation takeaway">
                  <strong>
                    {waitingForOpponent
                      ? `${sideName(playerColor === "w" ? "b" : "w")} is replying…`
                      : `Your move · step ${playerStepNumber}/${playerSteps}`}
                  </strong>
                  <span>{step?.actor === "player" ? step.prompt : "Watch the reply, then find your next move."}</span>
                </div>
              ) : null}

              {hint && !state.complete ? (
                <div className="academy-explanation">
                  <strong>Hint {hint.level}/{hint.maxLevel}</strong>
                  <span>{hint.text}</span>
                </div>
              ) : null}
            </div>

            {!state.complete ? (
              <div className="guided-actions">
                <button
                  className="secondary-action"
                  disabled={waitingForOpponent || Boolean(hint?.revealed)}
                  onClick={() => setState((current) => requestHint(exercise, current))}
                >
                  {hint?.revealed ? "Move shown" : hint ? "Next hint" : "Show hint"}
                </button>
                <button className="secondary-action" onClick={() => openExercise(exerciseIndex)}>
                  Start over
                </button>
              </div>
            ) : null}

            {state.complete ? (
              <div className="academy-explanation takeaway">
                <strong>Takeaway</strong>
                <span>{exercise.takeaway}</span>
              </div>
            ) : null}

            {state.complete && showLessonComplete ? (
              <div className="guided-complete" role="status">
                <div className="eyebrow">LESSON COMPLETE</div>
                <h3>{lesson.title} ✓</h3>
                <p>You solved all {lesson.exercises.length} exercises on the board. {saveNote}</p>
                {onNextLesson ? (
                  <button className="primary-action" onClick={onNextLesson}>
                    Next lesson: {nextLessonTitle}
                  </button>
                ) : null}
              </div>
            ) : null}

            {state.complete && !showLessonComplete ? (
              <button
                className="primary-action"
                onClick={() => openExercise(lastExercise ? Math.max(firstUnsolved, 0) : exerciseIndex + 1)}
              >
                {lastExercise ? "Go to an unsolved exercise" : "Next exercise"}
              </button>
            ) : null}
          </aside>
        ) : (
          <aside className="game-panel tutorial-panel guided-panel">
            <div className="eyebrow">{lesson.track} · LESSON {lessonNumber}</div>
            <h2>{lesson.title}</h2>
            <p>{lesson.idea}</p>

            <div className="academy-concept-card">
              <strong>Learning objectives</strong>
              <ul className="guided-objectives">
                {lesson.objectives.map((objective) => (
                  <li key={objective}>{objective}</li>
                ))}
              </ul>
              {lesson.blackFirst ? (
                <span className="guided-rule">
                  Chess Universe rule: Black moves first, so you play this lesson as Black.
                </span>
              ) : null}
            </div>

            <div className="academy-explanation" aria-live="polite">
              <strong>
                Demonstration · move {demoIndex} of {frames.length}
                {demoFrame ? ` · ${demoFrame.move.label}` : ""}
              </strong>
              <span>{demoFrame ? demoFrame.note : lesson.demo.intro}</span>
            </div>

            {demoFinished ? (
              <div className="academy-explanation takeaway">
                <strong>Demonstration complete</strong>
                <span>{lesson.demo.outro}</span>
              </div>
            ) : null}

            <div className="guided-actions">
              <button className="secondary-action" onClick={toggleDemo}>
                {playing ? "Pause" : demoFinished ? "Watch again" : demoIndex > 0 ? "Resume" : "Watch"}
              </button>
              <button
                className="secondary-action"
                disabled={demoFinished}
                onClick={() => {
                  setPlaying(false);
                  setDemoIndex(demoIndex + 1);
                }}
              >
                Next move
              </button>
            </div>

            <button className="primary-action" onClick={() => openExercise(nextExerciseIndex(progress, lesson))}>
              {solvedCount > 0 && !lessonDone ? "Continue practice" : "Start practice"}
            </button>
          </aside>
        )}
      </div>
    </>
  );
}
