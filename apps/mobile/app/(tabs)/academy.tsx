import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { Square } from "chess.js";
import { PositionBoard, type BoardAnimation } from "@/components/PositionBoard";
import { TUTORIAL_LESSONS, type TutorialLesson } from "@/lib/academyTutorial";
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
} from "@/lib/academyTutorialEngine";
import {
  completedLessonCount,
  emptyTutorialProgress,
  isLessonComplete,
  mergeTutorialProgress,
  nextExerciseIndex,
  recordExerciseSolved,
  solvedExerciseCount,
  type TutorialProgress,
} from "@/lib/academyTutorialProgress";
import { loadAcademyPositions, loadAcademyProgress, recordAcademyExercise, recordAcademyPosition } from "@/lib/progressSync";
import { academyPositions } from "@/lib/academyPositions";
import { useSession } from "@/lib/session";
import { theme } from "@/lib/theme";

const WIDE_LAYOUT_MIN_WIDTH = 768;
const OPPONENT_REPLY_DELAY_MS = 900;
const DEMO_FIRST_MOVE_DELAY_MS = 500;
const DEMO_MOVE_INTERVAL_MS = 1900;

type Feedback = { kind: "correct" | "wrong" | "illegal"; text: string };
type Reply = { label: string; text: string };

let animationSequence = 0;
/** Slide the moved piece; when the king castles, slide the rook with it. */
function boardAnimation(move: TutorialBoardMove, fenAfter: string): BoardAnimation {
  const rook = castlingRookMove(move, fenAfter);
  animationSequence += 1;
  return { id: animationSequence, moves: rook ? [move, rook] : [move] };
}

function sideName(color: "w" | "b") {
  return color === "w" ? "White" : "Black";
}

export default function Academy() {
  const { session } = useSession();
  const userId = session?.user.id ?? null;
  const { width, height } = useWindowDimensions();
  const wide = width >= WIDE_LAYOUT_MIN_WIDTH;
  const scroll = useRef<ScrollView>(null);

  const [progress, setProgress] = useState<TutorialProgress>(emptyTutorialProgress);
  const [loading, setLoading] = useState(true);
  const [synced, setSynced] = useState(false);
  const [lessonId, setLessonId] = useState<string | null>(null);
  const owner = useRef(userId);
  owner.current = userId;

  // Progress belongs to one owner (an account, or the guest on this device).
  // Start from nothing on every owner change so one account's progress is
  // never shown to the next.
  useEffect(() => {
    let live = true;
    setLoading(true);
    setProgress(emptyTutorialProgress());
    setSynced(false);
    void loadAcademyProgress(session)
      .then((result) => { if (live) { setProgress(result.progress); setSynced(result.synced); } })
      .catch(() => undefined)
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [userId]);

  /** The only way progress grows: an exercise was solved on the board. */
  const exerciseSolved = (exerciseId: string) => {
    const solvedFor = userId;
    setProgress((current) => recordExerciseSolved(current, exerciseId).progress);
    void recordAcademyExercise(session, exerciseId)
      .then((result) => {
        if (owner.current !== solvedFor) return;
        setProgress((current) => mergeTutorialProgress(current, result.progress));
        setSynced(result.synced);
      })
      .catch(() => undefined);
  };

  const scrollToTop = () => scroll.current?.scrollTo({ y: 0, animated: false });
  const scrollToEnd = () => scroll.current?.scrollToEnd({ animated: true });
  const scrollTo = (y: number) => scroll.current?.scrollTo({ y, animated: true });
  const openLesson = (id: string | null) => { setLessonId(id); scrollToTop(); };

  const lessonIndex = TUTORIAL_LESSONS.findIndex((lesson) => lesson.id === lessonId);
  const lesson = lessonIndex >= 0 ? TUTORIAL_LESSONS[lessonIndex] : null;
  const nextLesson = lessonIndex >= 0 ? TUTORIAL_LESSONS[lessonIndex + 1] ?? null : null;
  const done = completedLessonCount(progress);
  const saveNote = !session
    ? "Saved on this device. Sign in to sync across devices."
    : synced
      ? "Synced with your Chess Universe account."
      : "Saved on this device. It syncs to your account when you are online.";

  return (
    <SafeAreaView style={s.safe} edges={["top", "left", "right"]}>
      <ScrollView ref={scroll} contentContainerStyle={[s.content, wide && s.contentWide]} keyboardShouldPersistTaps="handled">
        {lesson ? (
          <LessonPlayer
            key={lesson.id}
            lesson={lesson}
            lessonNumber={lessonIndex + 1}
            progress={progress}
            saveNote={saveNote}
            wide={wide}
            width={width}
            height={height}
            onSolved={exerciseSolved}
            onClose={() => openLesson(null)}
            onNextLesson={nextLesson ? () => openLesson(nextLesson.id) : null}
            nextLessonTitle={nextLesson?.title ?? null}
            onScrollTop={scrollToTop}
            onScrollTo={scrollTo}
            onScrollEnd={scrollToEnd}
          />
        ) : (
          <>
            <Pressable testID="back" accessibilityRole="button" accessibilityLabel="Universe" hitSlop={12} onPress={() => router.navigate("/" as never)}><Text style={s.back}>← Universe</Text></Pressable>
            <Text style={s.eyebrow}>LEARN</Text>
            <Text style={s.title}>Academy</Text>
            <Text style={s.intro}>Watch the idea, then play it on the board. A lesson is complete when you have solved every exercise.</Text>
            <Text testID="academy-progress" style={s.progressText}>{done}/{TUTORIAL_LESSONS.length} lessons complete</Text>
            <Text style={s.saveNote}>{saveNote}</Text>
            <View style={s.progress} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: TUTORIAL_LESSONS.length, now: done }}>
              <View style={[s.progressFill, { width: `${(done / TUTORIAL_LESSONS.length) * 100}%` }]} />
            </View>
            {loading ? <ActivityIndicator color={theme.accent} style={s.loader} /> : (
              <View style={[s.cards, wide && s.cardsWide]}>
                {TUTORIAL_LESSONS.map((item, index) => {
                  const complete = isLessonComplete(progress, item.id);
                  const solved = solvedExerciseCount(progress, item);
                  const status = complete ? "Completed ✓" : solved > 0 ? `${solved}/${item.exercises.length} exercises solved` : `${item.exercises.length} exercises`;
                  const action = complete ? "Review lesson" : solved > 0 ? "Continue" : "Start lesson";
                  return (
                    <Pressable
                      key={item.id}
                      testID={`lesson-${item.id}`}
                      accessibilityRole="button"
                      accessibilityLabel={`${item.title}. ${item.summary} ${status}. ${action}.`}
                      onPress={() => { void Haptics.selectionAsync(); openLesson(item.id); }}
                      style={({ pressed }) => [s.card, wide && s.cardWide, complete && s.cardComplete, pressed && s.pressed]}
                    >
                      <View style={s.row}>
                        <Text style={s.track}>{item.track} · {index + 1}</Text>
                        <Text style={complete ? s.done : s.pending}>{complete ? "✓" : `${solved}/${item.exercises.length}`}</Text>
                      </View>
                      <Text style={s.lessonTitle}>{item.title}</Text>
                      <Text style={s.summary}>{item.summary}</Text>
                      <View style={s.cardFooter}>
                        <Text style={s.status}>{status}</Text>
                        <Text style={s.action}>{action} →</Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            )}
            {!loading && <PiecePositions />}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

type LessonPlayerProps = {
  lesson: TutorialLesson;
  lessonNumber: number;
  progress: TutorialProgress;
  saveNote: string;
  wide: boolean;
  width: number;
  height: number;
  onSolved: (exerciseId: string) => void;
  onClose: () => void;
  onNextLesson: (() => void) | null;
  nextLessonTitle: string | null;
  onScrollTop: () => void;
  onScrollTo: (y: number) => void;
  onScrollEnd: () => void;
};

function LessonPlayer({ lesson, lessonNumber, progress, saveNote, wide, width, height, onSolved, onClose, onNextLesson, nextLessonTitle, onScrollTop, onScrollTo, onScrollEnd }: LessonPlayerProps) {
  const [stage, setStage] = useState<"learn" | "practice">("learn");
  const completeWhenOpened = useRef(isLessonComplete(progress, lesson.id)).current;

  // Demonstration: `index` moves have been shown.
  const frames = useMemo(() => buildDemoFrames(lesson.demo), [lesson]);
  const [demo, setDemo] = useState<{ index: number; animation: BoardAnimation | null }>({ index: 0, animation: null });
  const [playing, setPlaying] = useState(false);
  const showDemoMove = (index: number) => {
    const frame = frames[index - 1];
    setDemo({ index, animation: frame ? boardAnimation(frame.move, frame.fen) : null });
  };
  useEffect(() => {
    if (!playing) return;
    if (demo.index >= frames.length) { setPlaying(false); return; }
    const timer = setTimeout(() => showDemoMove(demo.index + 1), demo.index === 0 ? DEMO_FIRST_MOVE_DELAY_MS : DEMO_MOVE_INTERVAL_MS);
    return () => clearTimeout(timer);
  }, [playing, demo.index, frames]);
  const demoFrame = demo.index > 0 ? frames[demo.index - 1] : null;
  const demoFinished = demo.index >= frames.length;
  const toggleDemo = () => {
    if (playing) { setPlaying(false); return; }
    if (demoFinished) setDemo({ index: 0, animation: null });
    setPlaying(true);
  };

  // Practice.
  const [exerciseIndex, setExerciseIndex] = useState(0);
  const exercise = lesson.exercises[exerciseIndex];
  const [state, setState] = useState(() => startExercise(lesson.exercises[0]));
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [reply, setReply] = useState<Reply | null>(null);
  const [animation, setAnimation] = useState<BoardAnimation | null>(null);

  const openExercise = (index: number) => {
    setPlaying(false);
    setExerciseIndex(index);
    setState(startExercise(lesson.exercises[index]));
    setFeedback(null);
    setReply(null);
    setAnimation(null);
    setStage("practice");
    onScrollTop();
  };

  const step = currentStep(exercise, state);
  const waitingForOpponent = step?.actor === "opponent";
  const playerColor = exercisePlayerColor(exercise);
  const hint = currentHint(exercise, state);
  const playerSteps = exercise.steps.filter((item) => item.actor === "player").length;
  const playerStepNumber = exercise.steps.slice(0, state.stepIndex + 1).filter((item) => item.actor === "player").length;

  // The scripted opponent answers on its own, with the move animated.
  useEffect(() => {
    if (stage !== "practice" || !waitingForOpponent) return;
    const timer = setTimeout(() => {
      const result = playOpponentStep(exercise, state);
      if (!result) return;
      setState(result.state);
      setAnimation(boardAnimation(result.move, result.state.fen));
      setReply({ label: `${sideName(result.move.color).toUpperCase()} REPLIES · ${result.move.label}`, text: result.note });
      AccessibilityInfo.announceForAccessibility(`${sideName(result.move.color)} replies ${result.move.san}. ${result.note}`);
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }, OPPONENT_REPLY_DELAY_MS);
    return () => clearTimeout(timer);
  }, [stage, waitingForOpponent, exercise, state]);

  // Completion is recorded here, and only here: when the exercise was solved on the board.
  const solved = useRef(onSolved);
  solved.current = onSolved;
  const scrollEnd = useRef(onScrollEnd);
  scrollEnd.current = onScrollEnd;
  useEffect(() => {
    if (stage !== "practice" || !state.complete) return;
    solved.current(exercise.id);
    const timer = setTimeout(() => scrollEnd.current(), 700);
    return () => clearTimeout(timer);
  }, [stage, state.complete, exercise.id]);

  // On a phone the coaching sits under the board: bring the board to the top so both are on screen.
  const boardTop = useRef(0);
  const revealCoaching = () => { if (!wide) setTimeout(() => onScrollTo(Math.max(boardTop.current - 10, 0)), 80); };

  const handleAttempt = (from: Square, to: Square) => {
    const outcome = attemptMove(exercise, state, from, to);
    if (outcome.kind === "ignored") return;
    setState(outcome.state);
    setFeedback({ kind: outcome.kind, text: outcome.feedback });
    revealCoaching();
    AccessibilityInfo.announceForAccessibility(outcome.feedback);
    if (outcome.kind === "correct") {
      setReply(null);
      setAnimation(boardAnimation(outcome.move, outcome.state.fen));
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } else {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    }
  };

  const solvedIds = new Set(progress.exercises);
  if (state.complete && stage === "practice") solvedIds.add(exercise.id);
  const lessonDone = lesson.exercises.every((item) => solvedIds.has(item.id));
  const lastExercise = exerciseIndex === lesson.exercises.length - 1;
  const firstUnsolved = lesson.exercises.findIndex((item) => !solvedIds.has(item.id));
  const showLessonComplete = state.complete && lessonDone && (lastExercise || !completeWhenOpened);
  const solvedCount = solvedExerciseCount(progress, lesson);

  const boardSize = wide ? Math.min((Math.min(width, 1180) - 84) * 0.55, height - 220, 640) : Math.min(width - 44, 500);

  const header = (
    <>
      <Pressable testID="lesson-back" accessibilityRole="button" accessibilityLabel="Back to Academy" hitSlop={12} onPress={onClose}><Text style={s.back}>← Academy</Text></Pressable>
      <Text style={s.eyebrow}>{lesson.track} · LESSON {lessonNumber}</Text>
      <Text style={s.lessonHeading}>{lesson.title}</Text>
      <View style={s.stages}>
        <Pressable testID="lesson-tab-learn" accessibilityRole="button" accessibilityState={{ selected: stage === "learn" }} onPress={() => { setStage("learn"); onScrollTop(); }} style={[s.stage, stage === "learn" && s.stageActive]}>
          <Text style={[s.stageText, stage === "learn" && s.stageTextActive]}>1 · LEARN</Text>
        </Pressable>
        <Pressable testID="lesson-tab-practice" accessibilityRole="button" accessibilityState={{ selected: stage === "practice" }} onPress={() => { if (stage !== "practice") openExercise(nextExerciseIndex(progress, lesson)); }} style={[s.stage, stage === "practice" && s.stageActive]}>
          <Text style={[s.stageText, stage === "practice" && s.stageTextActive]}>2 · PRACTICE {solvedCount}/{lesson.exercises.length}</Text>
        </Pressable>
      </View>
    </>
  );

  if (stage === "learn") {
    const objectives = (
      <>
        <Text style={s.body}>{lesson.idea}</Text>
        <View style={s.panel}>
          <Text style={s.label}>LEARNING OBJECTIVES</Text>
          {lesson.objectives.map((objective) => (
            <View key={objective} style={s.objective}>
              <Text style={s.bullet}>◆</Text>
              <Text style={s.objectiveText}>{objective}</Text>
            </View>
          ))}
          {lesson.blackFirst && <Text style={s.rule}>Chess Universe rule: Black moves first, so you play this lesson as Black.</Text>}
        </View>
      </>
    );
    const board = (
      <PositionBoard fen={demoFrame?.fen ?? lesson.demo.fen} orientation={lesson.demo.orientation} size={boardSize} locked animation={demo.animation} lastMove={demoFrame?.move ?? null} />
    );
    const narration = (
      <>
        <View testID="demo-narration" style={s.panel}>
          <View style={s.row}>
            <Text style={s.label}>DEMONSTRATION</Text>
            <Text style={s.counter}>Move {demo.index} of {frames.length}</Text>
          </View>
          {demoFrame && <Text style={s.moveLabel}>{demoFrame.move.label}</Text>}
          <Text style={s.panelText}>{demoFrame ? demoFrame.note : lesson.demo.intro}</Text>
        </View>
        {demoFinished && (
          <View style={[s.panel, s.panelGold]}>
            <Text style={s.label}>DEMONSTRATION COMPLETE</Text>
            <Text style={s.panelText}>{lesson.demo.outro}</Text>
          </View>
        )}
        <View style={s.buttonRow}>
          <Pressable testID="demo-play" accessibilityRole="button" accessibilityLabel={playing ? "Pause demonstration" : demoFinished ? "Watch demonstration again" : "Watch demonstration"} onPress={toggleDemo} style={s.secondary}>
            <Text style={s.secondaryText}>{playing ? "❚❚ Pause" : demoFinished ? "↺ Watch again" : demo.index > 0 ? "▶ Resume" : "▶ Watch"}</Text>
          </Pressable>
          <Pressable testID="demo-step" accessibilityRole="button" accessibilityLabel="Show next move" disabled={demoFinished} onPress={() => { setPlaying(false); showDemoMove(demo.index + 1); }} style={[s.secondary, demoFinished && s.disabled]}>
            <Text style={s.secondaryText}>Next move →</Text>
          </Pressable>
        </View>
        <Pressable testID="lesson-start-practice" accessibilityRole="button" onPress={() => openExercise(nextExerciseIndex(progress, lesson))} style={s.primary}>
          <Text style={s.primaryText}>{solvedCount > 0 && !lessonDone ? "Continue practice →" : "Start practice →"}</Text>
        </Pressable>
      </>
    );
    return wide ? (
      <>
        {header}
        <View style={s.columns}>
          <View style={s.boardColumn}>{board}</View>
          <View style={s.sideColumn}>{objectives}{narration}</View>
        </View>
      </>
    ) : (
      <>
        {header}
        {objectives}
        <View style={s.boardWrap}>{board}</View>
        {narration}
      </>
    );
  }

  const intro = (
    <>
      <View style={s.exerciseTabs}>
        {lesson.exercises.map((item, index) => {
          const isSolved = solvedIds.has(item.id);
          return (
            <Pressable key={item.id} testID={`exercise-tab-${index + 1}`} accessibilityRole="button" accessibilityLabel={`Exercise ${index + 1}${isSolved ? ", solved" : ""}`} accessibilityState={{ selected: index === exerciseIndex }} onPress={() => openExercise(index)} style={[s.exerciseTab, index === exerciseIndex && s.exerciseTabActive]}>
              <Text style={[s.exerciseTabText, index === exerciseIndex && s.exerciseTabTextActive]}>{isSolved ? "✓ " : ""}{index + 1}</Text>
            </Pressable>
          );
        })}
        <Text style={s.side}>YOU ARE {sideName(playerColor).toUpperCase()}</Text>
      </View>
      <Text testID="exercise-label" style={s.label}>EXERCISE {exerciseIndex + 1}/{lesson.exercises.length}</Text>
      <Text style={s.exerciseTitle}>{exercise.title}</Text>
      <Text style={s.body}>{exercise.goal}</Text>
    </>
  );

  const board = (
    <PositionBoard fen={state.fen} orientation={exercise.orientation} size={boardSize} locked={state.complete || waitingForOpponent} onAttempt={handleAttempt} animation={animation} lastMove={state.lastMove} hintSquares={hint?.squares} />
  );

  const coaching = (
    <>
      {feedback && (
        <View testID="lesson-feedback" style={[s.panel, feedback.kind === "correct" ? s.panelCorrect : s.panelWrong]}>
          <Text style={s.label}>{feedback.kind === "correct" ? "CORRECT" : feedback.kind === "wrong" ? "NOT QUITE" : "NOT A LEGAL MOVE"}</Text>
          <Text style={s.panelText}>{feedback.text}</Text>
        </View>
      )}
      {reply && (
        <View style={s.panel}>
          <Text style={s.label}>{reply.label}</Text>
          <Text style={s.panelText}>{reply.text}</Text>
        </View>
      )}
      {!state.complete && (
        <View style={[s.panel, s.panelGold]}>
          <Text testID="exercise-step" style={s.label}>{waitingForOpponent ? `${sideName(playerColor === "w" ? "b" : "w").toUpperCase()} IS REPLYING…` : `YOUR MOVE · STEP ${playerStepNumber}/${playerSteps}`}</Text>
          <Text testID="exercise-prompt" style={s.panelText}>{step?.actor === "player" ? step.prompt : "Watch the reply, then find your next move."}</Text>
        </View>
      )}
      {hint && !state.complete && (
        <View testID="lesson-hint-card" style={s.panel}>
          <Text style={s.label}>HINT {hint.level}/{hint.maxLevel}</Text>
          <Text style={s.panelText}>{hint.text}</Text>
        </View>
      )}
      {!state.complete && (
        <View style={s.buttonRow}>
          <Pressable testID="lesson-hint" accessibilityRole="button" disabled={waitingForOpponent || Boolean(hint?.revealed)} onPress={() => { setState((current) => requestHint(exercise, current)); revealCoaching(); }} style={[s.secondary, (waitingForOpponent || hint?.revealed) && s.disabled]}>
            <Text style={s.secondaryText}>{hint?.revealed ? "Move shown" : hint ? "Next hint" : "Show hint"}</Text>
          </Pressable>
          <Pressable testID="lesson-restart" accessibilityRole="button" accessibilityLabel="Start this exercise over" onPress={() => openExercise(exerciseIndex)} style={s.secondary}>
            <Text style={s.secondaryText}>↺ Start over</Text>
          </Pressable>
        </View>
      )}
      {state.complete && (
        <View style={[s.panel, s.panelGold]}>
          <Text style={s.label}>TAKEAWAY</Text>
          <Text style={s.panelText}>{exercise.takeaway}</Text>
        </View>
      )}
      {state.complete && showLessonComplete && (
        <View testID="lesson-complete" style={s.completeCard}>
          <Text style={s.completeLabel}>LESSON COMPLETE</Text>
          <Text style={s.completeTitle}>{lesson.title} ✓</Text>
          <Text style={s.panelText}>You solved all {lesson.exercises.length} exercises on the board. {saveNote}</Text>
          {onNextLesson && (
            <Pressable testID="lesson-next-lesson" accessibilityRole="button" onPress={onNextLesson} style={s.primary}>
              <Text style={s.primaryText}>Next lesson: {nextLessonTitle} →</Text>
            </Pressable>
          )}
          <Pressable testID="lesson-finish" accessibilityRole="button" onPress={onClose} style={onNextLesson ? s.secondaryWide : s.primary}>
            <Text style={onNextLesson ? s.secondaryText : s.primaryText}>Back to Academy</Text>
          </Pressable>
        </View>
      )}
      {state.complete && !showLessonComplete && (
        <Pressable testID="lesson-next" accessibilityRole="button" onPress={() => openExercise(lastExercise ? Math.max(firstUnsolved, 0) : exerciseIndex + 1)} style={s.primary}>
          <Text style={s.primaryText}>{lastExercise ? "Go to an unsolved exercise →" : "Next exercise →"}</Text>
        </Pressable>
      )}
    </>
  );

  return wide ? (
    <>
      {header}
      <View style={s.columns}>
        <View style={s.boardColumn}>{board}</View>
        <View style={s.sideColumn}>{intro}{coaching}</View>
      </View>
    </>
  ) : (
    <>
      {header}
      {intro}
      <View style={s.boardWrap} onLayout={(event) => { boardTop.current = event.nativeEvent.layout.y; }}>{board}</View>
      {coaching}
    </>
  );
}


/**
 * Piece-decision positions synced from the website (ACADEMY_POSITIONS): find
 * the move that does the piece's job. Completed by solving, never by a button;
 * progress is per owner and syncs through player_progress.preferences.
 */
function PiecePositions() {
  const { session } = useSession();
  const userId = session?.user.id ?? null;
  const owner = useRef(userId);
  owner.current = userId;
  const [done, setDone] = useState<string[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [state, setState] = useState<Record<string, "solved" | "wrong">>({});
  useEffect(() => {
    let live = true;
    setDone([]);
    setState({});
    void loadAcademyPositions(session).then((r) => { if (live) setDone(r.value); }).catch(() => undefined);
    return () => { live = false; };
  }, [userId]);
  const solved = (id: string) => {
    const solvedFor = userId;
    setState((v) => ({ ...v, [id]: "solved" }));
    setDone((v) => (v.includes(id) ? v : [...v, id]));
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    void recordAcademyPosition(session, id).then((r) => { if (owner.current === solvedFor) setDone(r.value); }).catch(() => undefined);
  };
  const count = academyPositions.filter((p) => done.includes(p.id)).length;
  return (
    <View style={s.positions}>
      <Text style={s.eyebrow}>PIECE DECISIONS</Text>
      <Text testID="academy-positions-progress" style={s.progressText}>{count}/{academyPositions.length} positions solved</Text>
      <Text style={s.intro}>Each one is a real position. Find the move that does the piece's job.</Text>
      {academyPositions.map((pos) => {
        const complete = done.includes(pos.id);
        const expanded = open === pos.id;
        const status = state[pos.id] ?? (complete ? "solved" : undefined);
        return (
          <View key={pos.id} style={[s.card, complete && s.cardComplete]}>
            <Pressable testID={`lesson-${pos.id}`} accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setOpen(expanded ? null : pos.id)}>
              <View style={s.row}>
                <Text style={s.track}>{pos.piece.toUpperCase()} · {pos.orientation === "w" ? "WHITE" : "BLACK"} TO MOVE</Text>
                <Text style={complete ? s.done : s.pending}>{complete ? "✓" : "⌄"}</Text>
              </View>
              <Text style={s.lessonTitle}>{pos.title}</Text>
              <Text style={s.summary}>{pos.concept}</Text>
            </Pressable>
            {expanded && (
              <View style={s.positionBody}>
                <Text style={s.summary}>{pos.question}</Text>
                <View style={s.positionBoard}>
                  <PositionBoard
                    key={pos.id}
                    fen={pos.fen}
                    expectedMove={pos.expectedMove}
                    orientation={pos.orientation}
                    locked={status === "solved"}
                    onCorrect={() => solved(pos.id)}
                    onWrong={() => setState((v) => ({ ...v, [pos.id]: "wrong" }))}
                  />
                </View>
                {status === "wrong" && (
                  <View testID={`lesson-feedback-${pos.id}`} accessibilityLiveRegion="polite" style={s.positionNote}>
                    <Text style={s.track}>NOT QUITE</Text>
                    <Text style={s.summary}>That move doesn't do this piece's job yet. Reread the question and try again.</Text>
                  </View>
                )}
                {status === "solved" && (
                  <>
                    <View testID={`lesson-feedback-${pos.id}`} accessibilityLiveRegion="polite" style={s.positionNote}>
                      <Text style={s.track}>WHY IT WORKS</Text>
                      <Text style={s.summary}>{pos.why}</Text>
                    </View>
                    <View style={s.positionNote}>
                      <Text style={s.track}>OPPONENT'S PLAN</Text>
                      <Text style={s.summary}>{pos.opponentPlan}</Text>
                    </View>
                    <View style={s.positionNote}>
                      <Text style={s.track}>TAKEAWAY</Text>
                      <Text style={s.summary}>{pos.takeaway}</Text>
                    </View>
                  </>
                )}
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  positions: { marginTop: 30 },
  positionBody: { marginTop: 12 },
  positionBoard: { marginTop: 12 },
  positionNote: { backgroundColor: theme.surface, borderRadius: 14, padding: 14, marginTop: 12, borderWidth: 1, borderColor: theme.surfaceBorder },
  safe: { flex: 1, backgroundColor: theme.background },
  content: { padding: 22, paddingBottom: 44 },
  contentWide: { paddingHorizontal: 42, width: "100%", maxWidth: 1180, alignSelf: "center" },
  back: { color: theme.muted, fontSize: 15, fontWeight: "700", marginTop: 8 },
  eyebrow: { color: theme.accent, fontSize: 11, fontWeight: "900", letterSpacing: 2, marginTop: 26 },
  title: { color: theme.text, fontSize: 39, fontWeight: "900", letterSpacing: -1.4, marginTop: 5 },
  intro: { color: theme.muted, fontSize: 14, lineHeight: 21, marginTop: 8 },
  progressText: { color: theme.text, fontSize: 15, fontWeight: "900", marginTop: 16 },
  saveNote: { color: theme.muted, fontSize: 12, lineHeight: 18, marginTop: 3 },
  progress: { height: 6, backgroundColor: "#1A2D4B", borderRadius: 4, overflow: "hidden", marginTop: 12, marginBottom: 18 },
  progressFill: { height: "100%", backgroundColor: theme.accent },
  loader: { marginTop: 40 },
  cards: { gap: 11 },
  cardsWide: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between" },
  card: { backgroundColor: theme.surface, borderRadius: 20, padding: 18, borderWidth: 1, borderColor: theme.surfaceBorder },
  cardWide: { width: "49%" },
  cardComplete: { borderColor: "#8C6A39" },
  pressed: { opacity: 0.72 },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10 },
  track: { color: theme.accent, fontSize: 9, fontWeight: "900", letterSpacing: 1.5 },
  done: { color: theme.accent, fontSize: 16, fontWeight: "900" },
  pending: { color: "#91A6C1", fontSize: 12, fontWeight: "800" },
  lessonTitle: { color: theme.text, fontSize: 21, fontWeight: "900", marginTop: 12 },
  summary: { color: theme.muted, fontSize: 13, lineHeight: 19, marginTop: 5 },
  cardFooter: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 14, gap: 10 },
  status: { color: "#91A6C1", fontSize: 11, fontWeight: "800", flexShrink: 1 },
  action: { color: theme.accent, fontSize: 12, fontWeight: "900" },

  lessonHeading: { color: theme.text, fontSize: 30, fontWeight: "900", letterSpacing: -1, marginTop: 4 },
  stages: { flexDirection: "row", gap: 8, marginTop: 14, marginBottom: 14 },
  stage: { flex: 1, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: theme.surfaceBorder, alignItems: "center" },
  stageActive: { backgroundColor: theme.accent, borderColor: theme.accent },
  stageText: { color: theme.muted, fontSize: 11, fontWeight: "900", letterSpacing: 0.8 },
  stageTextActive: { color: theme.accentInk },
  columns: { flexDirection: "row", gap: 28, alignItems: "flex-start" },
  boardColumn: { flexShrink: 0 },
  sideColumn: { flex: 1, minWidth: 0 },
  boardWrap: { marginTop: 14, marginBottom: 4 },
  body: { color: "#DCE4EF", fontSize: 14, lineHeight: 21 },
  panel: { backgroundColor: theme.surface, borderRadius: 16, padding: 15, marginTop: 12, borderWidth: 1, borderColor: theme.surfaceBorder },
  panelGold: { borderColor: "#8C6A39", backgroundColor: "#14243C" },
  panelCorrect: { backgroundColor: "#192C38", borderColor: "#B88A44" },
  panelWrong: { backgroundColor: "#302125", borderColor: "#84525A" },
  label: { color: theme.accent, fontSize: 10, fontWeight: "900", letterSpacing: 1.6 },
  counter: { color: "#91A6C1", fontSize: 11, fontWeight: "800" },
  moveLabel: { color: theme.text, fontSize: 20, fontWeight: "900", marginTop: 8 },
  panelText: { color: "#E9EFF4", fontSize: 14, lineHeight: 21, marginTop: 7 },
  objective: { flexDirection: "row", gap: 9, marginTop: 9 },
  bullet: { color: theme.accent, fontSize: 10, lineHeight: 21 },
  objectiveText: { color: "#E9EFF4", fontSize: 14, lineHeight: 21, flex: 1 },
  rule: { color: theme.accentBright, fontSize: 12, lineHeight: 18, fontWeight: "700", marginTop: 12 },
  buttonRow: { flexDirection: "row", gap: 10, marginTop: 12 },
  primary: { backgroundColor: theme.accent, borderRadius: 16, padding: 16, marginTop: 14, alignItems: "center" },
  primaryText: { color: theme.accentInk, fontSize: 15, fontWeight: "900", textAlign: "center" },
  secondary: { flex: 1, borderWidth: 1, borderColor: "#415677", borderRadius: 14, padding: 13, alignItems: "center" },
  secondaryWide: { borderWidth: 1, borderColor: "#415677", borderRadius: 14, padding: 13, alignItems: "center", marginTop: 10 },
  secondaryText: { color: theme.text, fontSize: 13, fontWeight: "800" },
  disabled: { opacity: 0.4 },
  exerciseTabs: { flexDirection: "row", alignItems: "center", gap: 7, marginBottom: 12 },
  exerciseTab: { minWidth: 44, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1, borderColor: theme.surfaceBorder, alignItems: "center" },
  exerciseTabActive: { borderColor: theme.accent, backgroundColor: theme.surfaceElevated },
  exerciseTabText: { color: theme.muted, fontSize: 12, fontWeight: "900" },
  exerciseTabTextActive: { color: theme.accent },
  side: { marginLeft: "auto", color: theme.accent, fontSize: 9, fontWeight: "900", letterSpacing: 1.2, borderWidth: 1, borderColor: "#957343", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6, overflow: "hidden" },
  exerciseTitle: { color: theme.text, fontSize: 22, fontWeight: "900", marginTop: 5, marginBottom: 5 },
  completeCard: { backgroundColor: "#162943", borderRadius: 20, padding: 18, marginTop: 14, borderWidth: 1, borderColor: theme.accent },
  completeLabel: { color: theme.accent, fontSize: 11, fontWeight: "900", letterSpacing: 2 },
  completeTitle: { color: theme.text, fontSize: 24, fontWeight: "900", marginTop: 6 },
});
