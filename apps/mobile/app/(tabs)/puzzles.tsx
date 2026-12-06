import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { PositionBoard } from "@/components/PositionBoard";
import { nextUnsolvedIndex } from "@/lib/puzzleOrder";
import { puzzles } from "@/lib/puzzles";
import { loadPuzzleProgress, recordPuzzleSolved } from "@/lib/progressSync";
import { useSession } from "@/lib/session";
import { theme } from "@/lib/theme";

const ids = puzzles.map((puzzle) => puzzle.id);

export default function Puzzles() {
  const { session } = useSession();
  const ownerRef = useRef<string | null>(null);
  const resumed = useRef(false);
  ownerRef.current = session?.user.id ?? null;
  const [index, setIndex] = useState(0);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [solved, setSolved] = useState(false);
  const [progress, setProgress] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [showHint, setShowHint] = useState(false);
  const [menu, setMenu] = useState(false);
  const [replaying, setReplaying] = useState(false);
  const [replayKey, setReplayKey] = useState(0);
  const [finished, setFinished] = useState(false);
  const puzzle = puzzles[index];
  const solvedIds = new Set(progress);
  const everySolved = puzzles.every((item) => solvedIds.has(item.id));

  useEffect(() => {
    let live = true;
    resumed.current = false;
    setIndex(0);
    setFinished(false);
    setLoading(true);setProgress([]);
    void loadPuzzleProgress(session).then((value) => { if (live) setProgress(value); }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [session?.user.id]);

  useEffect(() => {
    if (loading || resumed.current) return;
    resumed.current = true;
    if (!progress.includes(puzzles[0].id)) return;
    const target = nextUnsolvedIndex(ids, new Set(progress), 0, puzzles[0].id);
    if (target !== null) setIndex(target);
  }, [loading, progress]);

  // Reset feedback only when the puzzle changes. Saving progress must not clear the explanation.
  useEffect(() => { setReplaying(false); setSolved(progress.includes(puzzle.id)); setFeedback(null);setShowHint(false); setNote(null)},[index]);
  useEffect(() => { if (replaying) return; if (progress.includes(puzzle.id)) setSolved(true); }, [progress, puzzle.id, replaying]);

  const correct = () => {
    setSolved(true);
    setReplaying(false);
    setFeedback(puzzle.success);
    const solvedFor = session?.user.id ?? null;
    void recordPuzzleSolved(session,puzzle.id).then((value) => { if (ownerRef.current === solvedFor) setProgress(value); });
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };
  const wrong = () => {
    setFeedback(puzzle.wrongMove);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
  };
  const goToUnsolved = (includeCurrent: boolean) => {
    const target = nextUnsolvedIndex(ids, solvedIds, index, includeCurrent ? puzzle.id : undefined);
    if (target === null) {
      if (includeCurrent) setFinished(true);
      else setNote("This is the last unsolved puzzle.");
      return;
    }
    setIndex(target);
  };
  const replay = () => {
    setReplayKey((value) => value + 1);
    setReplaying(true);
    setSolved(false);
    setFeedback(null);
    setShowHint(false);
    setNote(null);
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top", "left", "right"]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable testID="back" accessibilityRole="button" accessibilityLabel="Universe" hitSlop={12} onPress={() => router.navigate("/" as never)}>
          <Text style={styles.back}>← Universe</Text>
        </Pressable>
        <Text style={styles.eyebrow}>TRAIN · {index + 1}/{puzzles.length}</Text>
        <Text testID="puzzle-title" style={styles.title}>{puzzle.title}</Text>
        <Text testID="puzzle-count" style={styles.progress}>{progress.length}/{puzzles.length} solved · {session ? "account synced" : "device progress"}</Text>
        <Pressable testID="puzzle-menu" accessibilityRole="button" accessibilityLabel="Choose a puzzle" onPress={() => setMenu((open) => !open)} style={styles.menuToggle}>
          <Text style={styles.menuToggleText}>{menu ? "Hide puzzle list" : "Choose a puzzle"}</Text>
        </Pressable>
        {menu && (
          <View style={styles.menu}>
            {puzzles.map((item, itemIndex) => {
              const done = solvedIds.has(item.id);
              return (
                <Pressable key={item.id} testID={`puzzle-pick-${item.id}`} accessibilityRole="button" accessibilityLabel={`${item.title}, ${done ? "solved" : "unsolved"}`} onPress={() => { setIndex(itemIndex); setMenu(false); }} style={[styles.menuRow, itemIndex === index && styles.menuRowCurrent]}>
                  <Text style={[styles.menuMark, done && styles.menuMarkDone]}>{done ? "●" : "○"}</Text>
                  <View style={styles.menuCopy}>
                    <Text style={styles.menuTitle}>{item.title}</Text>
                    <Text style={styles.menuMeta}>{done ? "Solved" : "Unsolved"} · {item.level}</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}
        {!loading && (everySolved || finished) && (
          <View testID="puzzle-complete" style={styles.complete}>
            <Text style={styles.feedbackLabel}>SET COMPLETE</Text>
            <Text style={styles.completeTitle}>All {puzzles.length} puzzles solved</Text>
            <Text style={styles.feedbackText}>Progress for this account stays on the device and syncs with Chess Universe when you are signed in. Replay any puzzle from the list.</Text>
          </View>
        )}
        <Text style={styles.level}>{puzzle.level.toUpperCase()} · {puzzle.theme.toUpperCase()}</Text>
        <Text testID="puzzle-prompt" style={styles.prompt}>{puzzle.prompt}</Text>
        {loading ? <ActivityIndicator color={theme.accent} style={{ marginTop: 50 }} /> : (
          <View style={styles.boardWrap}>
            <PositionBoard key={`${puzzle.id}:${replayKey}`} orientation={puzzle.fen.split(" ")[1] === "b" ? "b" : "w"} fen={puzzle.fen} expectedMove={puzzle.solution[0]} onCorrect={correct} onWrong={wrong} locked={solved && !replaying} />
          </View>
        )}
        <Text style={styles.instruction}>{solved && !replaying ? "Solved. Replay it, or continue with an unsolved puzzle." : "Play the move directly on the board."}</Text>
        {feedback && (
          <View testID="puzzle-feedback" accessibilityLiveRegion="polite" style={[styles.feedback, solved && styles.solved]}>
            <Text style={styles.feedbackLabel}>{solved ? "WHY IT WORKS" : "WHY NOT"}</Text>
            <Text style={styles.feedbackText}>{feedback}</Text>
          </View>
        )}
        {note && <Text style={styles.note}>{note}</Text>}
        {!(solved && !replaying) && (
          <View style={styles.helpRow}>
            <Pressable testID="puzzle-hint" accessibilityRole="button" accessibilityState={{ expanded: showHint }} onPress={() => setShowHint((value) => !value)} style={styles.helpButton}>
              <Text style={styles.helpText}>{showHint ? "Hide hint" : "Show hint"}</Text>
            </Pressable>
            <Pressable testID="puzzle-skip" accessibilityRole="button" accessibilityLabel="Skip to the next unsolved puzzle" onPress={() => goToUnsolved(false)} style={styles.helpButton}>
              <Text style={styles.helpText}>Skip →</Text>
            </Pressable>
          </View>
        )}
        {showHint && !(solved && !replaying) && (
          <View style={styles.hint}>
            <Text style={styles.feedbackLabel}>HINT</Text>
            <Text style={styles.feedbackText}>{puzzle.hint}</Text>
          </View>
        )}
        {solved && !replaying && (
          <Pressable testID="puzzle-replay" accessibilityRole="button" accessibilityLabel="Replay this puzzle" onPress={replay} style={styles.replay}>
            <Text style={styles.replayText}>Replay</Text>
          </Pressable>
        )}
        {solved && !replaying && !everySolved && (
          <Pressable testID="puzzle-next" accessibilityRole="button" accessibilityLabel="Next unsolved puzzle" onPress={() => goToUnsolved(true)} style={styles.next}>
            <Text style={styles.nextText}>Next puzzle →</Text>
          </Pressable>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.background },
  content: { padding: 22, paddingBottom: 28 },
  back: { color: theme.muted, fontSize: 15, fontWeight: "700", marginTop: 8 },
  eyebrow: { color: theme.accent, fontSize: 11, fontWeight: "900", letterSpacing: 2, marginTop: 22 },
  title: { color: theme.text, fontSize: 35, fontWeight: "900", letterSpacing: -1.2, marginTop: 6 },
  progress: { color: theme.accent, fontSize: 10, fontWeight: "900", letterSpacing: 1, marginTop: 7 },
  menuToggle: { marginTop: 14, alignSelf: "flex-start", borderWidth: 1, borderColor: theme.surfaceBorder, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10 },
  menuToggleText: { color: theme.text, fontSize: 13, fontWeight: "800" },
  menu: { marginTop: 12, borderWidth: 1, borderColor: theme.surfaceBorder, borderRadius: 18, backgroundColor: theme.surface, overflow: "hidden" },
  menuRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: theme.surfaceBorder },
  menuRowCurrent: { backgroundColor: theme.surfaceElevated },
  menuMark: { color: theme.muted, fontSize: 14, width: 16 },
  menuMarkDone: { color: theme.accent },
  menuCopy: { flex: 1 },
  menuTitle: { color: theme.text, fontSize: 15, fontWeight: "800" },
  menuMeta: { color: theme.muted, fontSize: 11, marginTop: 2 },
  complete: { backgroundColor: "#192C38", borderRadius: 18, padding: 18, marginTop: 16, borderWidth: 1, borderColor: "#B88A44" },
  completeTitle: { color: theme.text, fontSize: 22, fontWeight: "900", marginTop: 6 },
  level: { color: "#91A6C1", fontSize: 10, fontWeight: "900", letterSpacing: 1.4, marginTop: 12 },
  prompt: { color: "#B8C5D6", fontSize: 16, lineHeight: 23, marginTop: 10 },
  boardWrap: { marginTop: 22 },
  instruction: { color: "#91A6C1", fontSize: 12, textAlign: "center", marginTop: 10 },
  feedback: { backgroundColor: "#302125", borderRadius: 18, padding: 18, marginTop: 16, borderWidth: 1, borderColor: "#84525A" },
  solved: { backgroundColor: "#192C38", borderColor: "#B88A44" },
  feedbackLabel: { color: theme.accent, fontSize: 10, fontWeight: "900", letterSpacing: 1.6 },
  feedbackText: { color: "#E9EFF4", fontSize: 14, lineHeight: 21, marginTop: 8 },
  note: { color: theme.accent, fontSize: 13, fontWeight: "700", marginTop: 12 },
  helpRow: { flexDirection: "row", gap: 10, marginTop: 16 },
  helpButton: { flex: 1, borderWidth: 1, borderColor: "#415677", borderRadius: 14, padding: 13, alignItems: "center" },
  helpText: { color: theme.text, fontSize: 13, fontWeight: "800" },
  hint: { backgroundColor: theme.surface, borderRadius: 18, padding: 18, marginTop: 12, borderWidth: 1, borderColor: theme.surfaceBorder },
  replay: { borderWidth: 1, borderColor: theme.accent, borderRadius: 16, padding: 16, marginTop: 16, alignItems: "center" },
  replayText: { color: theme.accent, fontSize: 15, fontWeight: "900" },
  next: { backgroundColor: theme.accent, borderRadius: 16, padding: 16, marginTop: 10, alignItems: "center" },
  nextText: { color: theme.accentInk, fontSize: 15, fontWeight: "900" },
});
