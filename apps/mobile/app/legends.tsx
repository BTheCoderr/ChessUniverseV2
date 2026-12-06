import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { ChessPiece, NATIVE_CHESS_PIECE_RATIO } from "@/components/ChessPiece";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Chess, type Color, type Move, type Square } from "chess.js";
import { famousGames } from "@/lib/famousGameData";
import { squareAccessibilityLabel, squareTestId } from "@/lib/boardA11y";
import { chooseAiMove } from "@/lib/ai";
import {
  firstHeroPly,
  heroColor,
  heroMoveCount,
  legendHistory,
  legendPosition,
  playFullGameMove,
  promotionFor,
  rewriteResult,
  sameMove,
} from "@/lib/legends";
import {
  awardLegendMedal,
  countLegendAttempt,
  loadLegendsProgress,
  medalCount,
  mergeLegendsProgress,
  recordLegendAttempt,
  recordLegendMedal,
  totalMedals,
  type LegendMedal,
  type LegendsProgress,
} from "@/lib/legendsProgress";
import { useSession } from "@/lib/session";

const files = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;
type Mode = "replay" | "find" | "play" | "rewrite";
const MODES: { id: Mode; label: string }[] = [
  { id: "replay", label: "Replay" },
  { id: "find", label: "Find the Move" },
  { id: "play", label: "Play the Game" },
  { id: "rewrite", label: "vs Computer" },
];

type BoardProps = {
  board: Chess;
  size: number;
  orientation: Color;
  /** Side the player may move, or null when the board is read-only. */
  movable: Color | null;
  lastMove?: Pick<Move, "from" | "to"> | null;
  hint?: Square | null;
  onMove?: (from: Square, to: Square) => void;
};

function LegendBoard({ board, size, orientation, movable, lastMove, hint, onMove }: BoardProps) {
  const [selected, setSelected] = useState<Square | null>(null);
  const fen = board.fen();
  useEffect(() => setSelected(null), [fen, movable]);
  const targets = useMemo(
    () => (selected ? new Set(board.moves({ square: selected, verbose: true }).map((m) => m.to)) : new Set<Square>()),
    [board, selected, fen]
  );
  const ranks = orientation === "b" ? [1, 2, 3, 4, 5, 6, 7, 8] : [8, 7, 6, 5, 4, 3, 2, 1];
  const columns = orientation === "b" ? [...files].reverse() : files;
  const canMove = movable !== null && board.turn() === movable && !board.isGameOver();

  const tap = (square: Square) => {
    if (!canMove) return;
    const piece = board.get(square);
    if (selected && targets.has(square)) {
      setSelected(null);
      onMove?.(selected, square);
      return;
    }
    if (piece?.color === movable) {
      setSelected(square);
      void Haptics.selectionAsync();
    } else setSelected(null);
  };

  return (
    <View style={[s.board, { width: size, height: size }]}>
      {ranks.flatMap((rank, row) =>
        columns.map((file, col) => {
          const sq = `${file}${rank}` as Square;
          const p = board.get(sq);
          const recent = Boolean(lastMove && (lastMove.from === sq || lastMove.to === sq));
          const target = targets.has(sq);
          return (
            <Pressable
              key={sq}
              testID={squareTestId(sq)}
              accessibilityRole={canMove ? "button" : undefined}
              accessibilityLabel={squareAccessibilityLabel(sq, p, { selected: selected === sq, target, lastMove: recent })}
              accessibilityState={{ selected: selected === sq, disabled: !canMove }}
              onPress={() => tap(sq)}
              style={[
                s.square,
                { width: size / 8, height: size / 8 },
                (row + col) % 2 ? s.dark : s.light,
                recent && s.last,
                hint === sq && s.hint,
                selected === sq && s.selected,
              ]}
            >
              {target && <View style={s.target} />}
              {p && <ChessPiece piece={p} size={(size / 8) * NATIVE_CHESS_PIECE_RATIO} />}
            </Pressable>
          );
        })
      )}
    </View>
  );
}

export default function Legends() {
  const { width } = useWindowDimensions();
  const size = Math.min(width - 44, 500);
  const { session } = useSession();
  const [gameIndex, setGameIndex] = useState(0);
  const [mode, setMode] = useState<Mode>("replay");
  const [progress, setProgress] = useState<LegendsProgress>({});
  const progressRef = useRef(progress);
  progressRef.current = progress;
  const item = famousGames[gameIndex];
  const history = useMemo(() => legendHistory(item), [item.id]);
  const hero = heroColor(item);
  const expected = history[item.criticalPly];

  // Medals belong to one owner (an account, or the guest on this device): start empty on every owner change.
  // A medal earned while the load is still in flight is kept on screen when the load arrives.
  useEffect(() => {
    let live = true;
    setProgress({});
    void loadLegendsProgress(session).then((p) => live && setProgress((shown) => mergeLegendsProgress(shown, p)));
    return () => {
      live = false;
    };
  }, [session?.user.id]);

  // Only the change is saved (this medal, this attempt), never the medals held on screen,
  // so nothing shown for a previous owner can be written to the current one.
  const award = useCallback(
    (medal: LegendMedal) => {
      const next = awardLegendMedal(progressRef.current, item.id, medal);
      if (next === progressRef.current) return;
      setProgress(next);
      void recordLegendMedal(session, item.id, medal);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    },
    [item.id, session]
  );
  const countAttempt = useCallback(() => {
    setProgress(countLegendAttempt(progressRef.current, item.id));
    void recordLegendAttempt(session, item.id);
  }, [item.id, session]);

  // ---- Replay
  const [step, setStep] = useState(0);
  const replayBoard = useMemo(() => legendPosition(history, step), [history, step]);
  useEffect(() => {
    if (mode === "replay" && step === history.length && history.length > 0) award("replay");
  }, [mode, step, history.length, award]);

  // ---- Find the Move
  const [findState, setFindState] = useState<"trying" | "wrong" | "solved" | "revealed">("trying");
  const [findHint, setFindHint] = useState(false);
  const findBoard = useMemo(
    () => legendPosition(history, findState === "solved" || findState === "revealed" ? item.criticalPly + 1 : item.criticalPly),
    [history, item.criticalPly, findState]
  );
  const onFindMove = (from: Square, to: Square) => {
    if (sameMove(expected, from, to, promotionFor(expected, from, to))) {
      setFindState("solved");
      award("historical");
    } else {
      setFindState("wrong");
      countAttempt();
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    }
  };

  // ---- Play the full game
  const startPly = Math.max(0, firstHeroPly(history, hero));
  const [playPly, setPlayPly] = useState(startPly);
  const [playNote, setPlayNote] = useState<{ tone: "good" | "warn"; text: string } | null>(null);
  const [playAssists, setPlayAssists] = useState(0);
  const [playLast, setPlayLast] = useState<Move | null>(null);
  const playBoard = useMemo(() => legendPosition(history, playPly), [history, playPly]);
  const playFinished = playPly >= history.length;
  const heroDone = history.slice(0, playPly).filter((m) => m.color === hero).length;
  const advance = (fromPly: number, assisted: boolean) => {
    const own = history[fromPly];
    const reply = history[fromPly + 1];
    setPlayLast(reply ?? own);
    setPlayPly(reply ? fromPly + 2 : fromPly + 1);
    if (assisted) setPlayAssists((n) => n + 1);
    const finished = (reply ? fromPly + 2 : fromPly + 1) >= history.length;
    if (finished) {
      setPlayNote({ tone: "good", text: `You played ${item.heroName}'s game to the end${assisted || playAssists ? ` with ${playAssists + (assisted ? 1 : 0)} assist(s)` : " without help"}.` });
      if (!assisted && playAssists === 0) award("historical");
    } else {
      setPlayNote(assisted ? { tone: "warn", text: `${item.heroName} played ${own.san}.` } : { tone: "good", text: `${own.san} — that's the move ${item.heroName} played.${reply ? ` Reply: ${reply.san}.` : ""}` });
    }
  };
  const onPlayMove = (from: Square, to: Square) => {
    const result = playFullGameMove(history, playPly, from, to);
    if (result.kind === "correct") advance(playPly, false);
    else if (result.kind === "off-script") {
      setPlayNote({ tone: "warn", text: `Legal, but ${item.heroName} chose a different move here. Try again or tap Show move.` });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    }
  };

  // ---- vs Computer from the turning point (Rewrite history)
  const [rwBoard, setRwBoard] = useState(() => legendPosition(history, item.criticalPly));
  const [rwLast, setRwLast] = useState<Move | null>(null);
  const [rwThinking, setRwThinking] = useState(false);
  const rwOutcome = rewriteResult(rwBoard, hero);
  useEffect(() => {
    if (mode !== "rewrite" || rwOutcome || rwBoard.turn() === hero) return;
    setRwThinking(true);
    const timer = setTimeout(() => {
      const next = new Chess(rwBoard.fen());
      const move = chooseAiMove(next, "medium");
      if (move) {
        next.move({ from: move.from, to: move.to, promotion: move.promotion ?? "q" });
        setRwLast(move);
        setRwBoard(next);
      }
      setRwThinking(false);
    }, 650);
    return () => clearTimeout(timer);
  }, [mode, rwBoard, rwOutcome, hero]);
  useEffect(() => {
    if (mode === "rewrite" && rwOutcome === "win") award("rewrite");
  }, [mode, rwOutcome, award]);
  const onRewriteMove = (from: Square, to: Square) => {
    const next = new Chess(rwBoard.fen());
    try {
      const move = next.move({ from, to, promotion: "q" });
      setRwLast(move);
      setRwBoard(next);
    } catch {
      // Illegal taps are ignored by the board already.
    }
  };

  const resetModes = useCallback(
    (game = item, nextHistory = history) => {
      setStep(0);
      setFindState("trying");
      setFindHint(false);
      const h = heroColor(game);
      const start = Math.max(0, firstHeroPly(nextHistory, h));
      setPlayPly(start);
      setPlayLast(start > 0 ? nextHistory[start - 1] : null);
      setPlayNote(null);
      setPlayAssists(0);
      setRwBoard(legendPosition(nextHistory, game.criticalPly));
      setRwLast(game.criticalPly > 0 ? nextHistory[game.criticalPly - 1] : null);
      setRwThinking(false);
    },
    [item, history]
  );
  const choose = (i: number) => {
    const game = famousGames[i];
    setGameIndex(i);
    resetModes(game, legendHistory(game));
  };
  useEffect(() => {
    resetModes();
    // Reset each mode's board when switching modes.
  }, [mode]);

  const last = step ? history[step - 1] : null;
  const medals = medalCount(progress, item.id);
  const heroName = hero === "w" ? "White" : "Black";

  return (
    <SafeAreaView style={s.safe}>
      <ScrollView contentContainerStyle={s.content}>
        <Pressable testID="back" accessibilityRole="button" accessibilityLabel="Back" hitSlop={12} onPress={() => router.back()}>
          <Text style={s.back}>← Universe</Text>
        </Pressable>
        <Text style={s.eyebrow}>LEGENDS · {totalMedals(progress)}/{famousGames.length * 3} MEDALS</Text>
        <Text style={s.title}>Replay greatness.</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.tabs}>
          {famousGames.map((g, i) => (
            <Pressable
              key={g.id}
              testID={`legend-${g.id}`}
              accessibilityRole="button"
              accessibilityLabel={`${g.year}, ${g.title}, ${medalCount(progress, g.id)} of 3 medals`}
              accessibilityState={{ selected: i === gameIndex }}
              onPress={() => choose(i)}
              style={[s.tab, i === gameIndex && s.tabActive]}
            >
              <Text style={[s.tabText, i === gameIndex && s.tabTextActive]}>
                {g.year} · {g.title}
                {medalCount(progress, g.id) ? `  ${"★".repeat(medalCount(progress, g.id))}` : ""}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
        <Text style={s.gameTitle}>
          {item.white} vs {item.black}
        </Text>
        <Text style={s.meta}>
          {item.event} · {item.year} · {item.result} · {medals}/3 medals
        </Text>
        <Text style={s.summary}>{item.summary}</Text>

        <View style={s.modes} accessibilityRole="tablist">
          {MODES.map((m) => (
            <Pressable
              key={m.id}
              testID={`legend-mode-${m.id}`}
              accessibilityRole="tab"
              accessibilityState={{ selected: mode === m.id }}
              onPress={() => setMode(m.id)}
              style={[s.mode, mode === m.id && s.modeActive]}
            >
              <Text style={[s.modeText, mode === m.id && s.modeTextActive]}>{m.label}</Text>
            </Pressable>
          ))}
        </View>

        {mode === "replay" && (
          <>
            <LegendBoard board={replayBoard} size={size} orientation="w" movable={null} lastMove={last} />
            <View style={s.controls}>
              <Pressable accessibilityRole="button" testID="step-first" accessibilityLabel="First move" hitSlop={8} disabled={!step} onPress={() => setStep(0)}>
                <Text style={[s.control, !step && s.disabled]}>|←</Text>
              </Pressable>
              <Pressable accessibilityRole="button" testID="step-prev" accessibilityLabel="Previous move" hitSlop={8} disabled={!step} onPress={() => setStep((v) => Math.max(0, v - 1))}>
                <Text style={[s.control, !step && s.disabled]}>←</Text>
              </Pressable>
              <Text style={s.counter}>
                {step}/{history.length}
              </Text>
              <Pressable accessibilityRole="button" testID="step-next" accessibilityLabel="Next move" hitSlop={8} disabled={step === history.length} onPress={() => setStep((v) => Math.min(history.length, v + 1))}>
                <Text style={[s.control, step === history.length && s.disabled]}>→</Text>
              </Pressable>
              <Pressable accessibilityRole="button" testID="step-last" accessibilityLabel="Last move" hitSlop={8} disabled={step === history.length} onPress={() => setStep(history.length)}>
                <Text style={[s.control, step === history.length && s.disabled]}>→|</Text>
              </Pressable>
            </View>
            <View style={s.lesson}>
              <Text style={s.lessonLabel}>WHAT TO LEARN</Text>
              <Text style={s.lessonText}>{item.lesson}</Text>
            </View>
            <View style={s.moves}>
              {history.map((m, i) => (
                <Pressable key={i} onPress={() => setStep(i + 1)}>
                  <Text style={[s.move, step === i + 1 && s.moveActive]}>
                    {i % 2 === 0 ? `${Math.floor(i / 2) + 1}. ` : ""}
                    {m.san}
                  </Text>
                </Pressable>
              ))}
            </View>
          </>
        )}

        {mode === "find" && (
          <>
            <View style={s.panel}>
              <Text style={s.lessonLabel}>FIND THE MOVE · {heroName.toUpperCase()} TO PLAY</Text>
              <Text testID="legend-find-prompt" style={s.panelTitle}>{item.criticalLabel}</Text>
              <Text style={s.lessonText}>Play the move {item.heroName} found in this position.</Text>
            </View>
            <LegendBoard
              board={findBoard}
              size={size}
              orientation={hero}
              movable={findState === "solved" || findState === "revealed" ? null : hero}
              lastMove={findState === "solved" || findState === "revealed" ? expected : history[item.criticalPly - 1] ?? null}
              hint={findHint && findState !== "solved" && findState !== "revealed" ? expected?.from : null}
              onMove={onFindMove}
            />
            <View testID="legend-feedback" accessibilityLiveRegion="polite" style={[s.panel, findState === "solved" && s.panelGood, findState === "wrong" && s.panelWarn]}>
              {findState === "trying" && <Text style={s.lessonText}>Tap a piece, then its destination.</Text>}
              {findState === "wrong" && <Text style={s.lessonText}>That's legal, but not what {item.heroName} played. Look for a forcing move: checks, captures and threats first.</Text>}
              {(findState === "solved" || findState === "revealed") && (
                <>
                  <Text style={s.lessonLabel}>{findState === "solved" ? "YOU FOUND IT" : "THE HISTORICAL MOVE"}</Text>
                  <Text style={s.panelTitle}>{item.historicalMove}</Text>
                  <Text style={s.lessonText}>{item.lesson}</Text>
                </>
              )}
            </View>
            <View style={s.row}>
              {findState !== "solved" && findState !== "revealed" ? (
                <>
                  <Pressable testID="legend-hint" accessibilityRole="button" onPress={() => setFindHint(true)} style={s.secondary}>
                    <Text style={s.secondaryText}>Show hint</Text>
                  </Pressable>
                  <Pressable testID="legend-reveal" accessibilityRole="button" onPress={() => setFindState("revealed")} style={s.secondary}>
                    <Text style={s.secondaryText}>Reveal move</Text>
                  </Pressable>
                </>
              ) : (
                <>
                  <Pressable testID="legend-try-again" accessibilityRole="button" onPress={() => { setFindState("trying"); setFindHint(false); }} style={s.secondary}>
                    <Text style={s.secondaryText}>Try again</Text>
                  </Pressable>
                  <Pressable testID="legend-to-rewrite" accessibilityRole="button" onPress={() => setMode("rewrite")} style={s.primary}>
                    <Text style={s.primaryText}>Play on vs computer</Text>
                  </Pressable>
                </>
              )}
            </View>
          </>
        )}

        {mode === "play" && (
          <>
            <View style={s.panel}>
              <Text style={s.lessonLabel}>PLAY THE GAME · YOU ARE {heroName.toUpperCase()}</Text>
              <Text style={s.panelTitle}>Play every move {item.heroName} made.</Text>
              <Text style={s.lessonText}>
                Move {Math.min(heroDone + 1, heroMoveCount(history, hero))} of {heroMoveCount(history, hero)}. The opponent replies with the historical moves.
              </Text>
            </View>
            <LegendBoard board={playBoard} size={size} orientation={hero} movable={playFinished ? null : hero} lastMove={playLast} onMove={onPlayMove} />
            {playNote && (
              <View testID="legend-play-note" accessibilityLiveRegion="polite" style={[s.panel, playNote.tone === "good" ? s.panelGood : s.panelWarn]}>
                <Text style={s.lessonText}>{playNote.text}</Text>
              </View>
            )}
            <View style={s.row}>
              {!playFinished && (
                <Pressable testID="legend-show-move" accessibilityRole="button" onPress={() => advance(playPly, true)} style={s.secondary}>
                  <Text style={s.secondaryText}>Show move</Text>
                </Pressable>
              )}
              <Pressable testID="legend-play-restart" accessibilityRole="button" onPress={() => resetModes()} style={s.secondary}>
                <Text style={s.secondaryText}>Restart</Text>
              </Pressable>
            </View>
          </>
        )}

        {mode === "rewrite" && (
          <>
            <View style={s.panel}>
              <Text style={s.lessonLabel}>VS COMPUTER · YOU ARE {heroName.toUpperCase()}</Text>
              <Text style={s.panelTitle}>Take over at the turning point.</Text>
              <Text style={s.lessonText}>Play on from the moment before {item.historicalMove}. Can you win against the computer?</Text>
            </View>
            <LegendBoard board={rwBoard} size={size} orientation={hero} movable={rwOutcome || rwThinking ? null : hero} lastMove={rwLast} onMove={onRewriteMove} />
            <View testID="legend-rewrite-status" accessibilityLiveRegion="polite" style={[s.panel, rwOutcome === "win" && s.panelGood, rwOutcome === "loss" && s.panelWarn]}>
              <Text style={s.lessonText}>
                {rwOutcome === "win"
                  ? "Checkmate — you rewrote history. Medal earned."
                  : rwOutcome === "loss"
                    ? "The computer found a mate. Restart and try another plan."
                    : rwOutcome === "draw"
                      ? "Draw. Restart to look for a win."
                      : rwThinking
                        ? "Computer is thinking…"
                        : rwBoard.inCheck()
                          ? "You're in check."
                          : "Your move."}
              </Text>
            </View>
            <View style={s.row}>
              <Pressable testID="legend-rewrite-restart" accessibilityRole="button" onPress={() => resetModes()} style={s.secondary}>
                <Text style={s.secondaryText}>Restart from turning point</Text>
              </Pressable>
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#08152D" },
  content: { padding: 22, paddingBottom: 44 },
  back: { color: "#A6B7CB", fontSize: 15, fontWeight: "700", marginTop: 8 },
  eyebrow: { color: "#F2C064", fontSize: 11, fontWeight: "900", letterSpacing: 2, marginTop: 28 },
  title: { color: "#F9F3E8", fontSize: 36, fontWeight: "900", marginTop: 5 },
  tabs: { gap: 7, paddingVertical: 15 },
  tab: { borderWidth: 1, borderColor: "#2F4563", borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9 },
  tabActive: { backgroundColor: "#F2C064", borderColor: "#F2C064" },
  tabText: { color: "#A6B7CB", fontSize: 10, fontWeight: "800" },
  tabTextActive: { color: "#08152D" },
  gameTitle: { color: "#F9F3E8", fontSize: 18, fontWeight: "900", marginBottom: 2 },
  meta: { color: "#91A6C1", fontSize: 11, fontWeight: "800", marginBottom: 6 },
  summary: { color: "#A6B7CB", fontSize: 13, lineHeight: 19, marginBottom: 12 },
  modes: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 12 },
  mode: { flexGrow: 1, borderWidth: 1, borderColor: "#2F4563", borderRadius: 12, paddingVertical: 10, paddingHorizontal: 8, alignItems: "center" },
  modeActive: { backgroundColor: "#182C4A", borderColor: "#F2C064" },
  modeText: { color: "#A6B7CB", fontSize: 11, fontWeight: "900" },
  modeTextActive: { color: "#F2C064" },
  board: { flexDirection: "row", flexWrap: "wrap", alignSelf: "center", borderRadius: 12, overflow: "hidden" },
  square: { alignItems: "center", justifyContent: "center" },
  light: { backgroundColor: "#E8DCC4" },
  dark: { backgroundColor: "#526E8D" },
  last: { borderWidth: 3, borderColor: "#F2C064" },
  hint: { borderWidth: 3, borderColor: "#FFDA8B", backgroundColor: "#F2C06455" },
  selected: { backgroundColor: "#F2C064" },
  target: { position: "absolute", width: 13, height: 13, borderRadius: 8, backgroundColor: "#08152D66" },
  controls: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", backgroundColor: "#11233F", borderRadius: 15, padding: 14, marginTop: 12 },
  control: { color: "#F2C064", fontSize: 19, fontWeight: "900" },
  disabled: { opacity: 0.25 },
  counter: { color: "#F9F3E8", fontSize: 12, fontWeight: "800" },
  lesson: { backgroundColor: "#11233F", borderRadius: 16, padding: 15, marginTop: 12, borderWidth: 1, borderColor: "#2F4563" },
  lessonLabel: { color: "#F2C064", fontSize: 9, fontWeight: "900", letterSpacing: 1.5 },
  lessonText: { color: "#E7EBF2", fontSize: 13, lineHeight: 19, marginTop: 5 },
  panel: { backgroundColor: "#11233F", borderRadius: 16, padding: 15, marginVertical: 10, borderWidth: 1, borderColor: "#2F4563" },
  panelGood: { borderColor: "#F2C064", backgroundColor: "#182C4A" },
  panelWarn: { borderColor: "#8f4641" },
  panelTitle: { color: "#F9F3E8", fontSize: 17, fontWeight: "900", marginTop: 4 },
  row: { flexDirection: "row", gap: 10, marginTop: 4 },
  secondary: { flex: 1, borderWidth: 1, borderColor: "#415677", borderRadius: 14, padding: 13, alignItems: "center" },
  secondaryText: { color: "#F9F3E8", fontSize: 13, fontWeight: "800" },
  primary: { flex: 1, backgroundColor: "#F2C064", borderRadius: 14, padding: 13, alignItems: "center" },
  primaryText: { color: "#08152D", fontSize: 13, fontWeight: "900" },
  moves: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginTop: 12 },
  move: { color: "#A6B7CB", fontSize: 12, fontWeight: "700", padding: 5 },
  moveActive: { color: "#08152D", backgroundColor: "#F2C064", borderRadius: 6 },
});
