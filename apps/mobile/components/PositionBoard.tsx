import * as Haptics from "expo-haptics";
import { ChessPiece, NATIVE_CHESS_PIECE_RATIO } from "@/components/ChessPiece";
import { useEffect, useMemo, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { Chess, type Square } from "chess.js";
import { squareAccessibilityLabel, squareTestId } from "@/lib/boardA11y";
import { matchExpectedMove } from "@/lib/puzzleMove";

const files = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;

export type BoardMove = { from: Square; to: Square };
/** Pieces to slide into place. A new `id` starts a new animation. */
export type BoardAnimation = { id: number; moves: ReadonlyArray<BoardMove> };

type Props = {
  fen: string;
  /** Puzzle mode: the single UCI move that solves the position. */
  expectedMove?: string;
  onCorrect?: () => void;
  onWrong?: () => void;
  /**
   * Lesson mode: every attempted move is reported and the parent decides what
   * happens, then supplies the next `fen`. Takes precedence over puzzle mode.
   */
  onAttempt?: (from: Square, to: Square) => void;
  locked?: boolean;
  /** Side shown at the bottom. Chess Universe lessons are usually played as Black. */
  orientation?: "w" | "b";
  /** Board edge in points. Defaults to the full width of an iPhone screen. */
  size?: number;
  animation?: BoardAnimation | null;
  lastMove?: BoardMove | null;
  hintSquares?: ReadonlyArray<string>;
};

function useReduceMotion() {
  const [reduceMotion, setReduceMotion] = useState(false);
  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => { if (live) setReduceMotion(enabled); });
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduceMotion);
    return () => { live = false; subscription.remove(); };
  }, []);
  return reduceMotion;
}

function displayPosition(square: string, orientation: "w" | "b") {
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]);
  return orientation === "b" ? { col: 7 - file, row: rank - 1 } : { col: file, row: 8 - rank };
}

export function PositionBoard({ fen, expectedMove, onCorrect, onWrong, onAttempt, locked = false, orientation = "w", size: sizeProp, animation = null, lastMove = null, hintSquares }: Props) {
  const { width } = useWindowDimensions();
  const size = sizeProp ?? Math.min(width - 44, 500);
  const cell = size / 8;
  const reduceMotion = useReduceMotion();

  const position = useMemo(() => new Chess(fen), [fen]);
  // Puzzle mode keeps the solved position on screen; both are tied to the fen they belong to.
  const [solved, setSolved] = useState<{ fen: string; game: Chess } | null>(null);
  const [selection, setSelection] = useState<{ fen: string; square: Square } | null>(null);
  const game = solved?.fen === fen ? solved.game : position;
  const selected = selection?.fen === fen ? selection.square : null;
  const targets = useMemo(() => selected ? new Set(game.moves({ square: selected, verbose: true }).map((m) => m.to)) : new Set<Square>(), [game, selected]);
  const hints = useMemo(() => new Set(hintSquares ?? []), [hintSquares]);

  // A fresh value per animation starts the piece on its origin square from the very first frame.
  const animationId = animation?.id;
  const slide = useMemo(() => new Animated.Value(animationId === undefined ? 1 : 0), [animationId]);
  useEffect(() => {
    if (animationId === undefined) return;
    const run = Animated.timing(slide, { toValue: 1, duration: reduceMotion ? 0 : 420, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    run.start();
    return () => run.stop();
  }, [animationId, slide, reduceMotion]);

  const tap = (square: Square) => {
    if (locked) return;
    const piece = game.get(square);
    if (!selected) {
      if (piece?.color === game.turn()) { setSelection({ fen, square }); void Haptics.selectionAsync(); }
      return;
    }
    if (piece?.color === game.turn()) { setSelection({ fen, square }); return; }
    if (onAttempt) { setSelection(null); onAttempt(selected, square); return; }
    if (!targets.has(square)) { setSelection(null); onWrong?.(); return; }
    if (!expectedMove) return;
    // Compare squares only: promotion solutions such as "a7a8q" carry a piece suffix.
    const match = matchExpectedMove(selected, square, expectedMove);
    if (!match.ok) { setSelection(null); onWrong?.(); return; }
    const next = new Chess(fen);
    next.move({ from: selected, to: square, promotion: match.promotion });
    setSolved({ fen, game: next }); setSelection(null); onCorrect?.();
  };

  const ranks = orientation === "b" ? [1, 2, 3, 4, 5, 6, 7, 8] : [8, 7, 6, 5, 4, 3, 2, 1];
  const rowFiles = orientation === "b" ? [...files].reverse() : files;

  return <View style={[styles.board, { width: size, height: size }]}>{ranks.flatMap((rank, row) => rowFiles.map((file, col) => {
    const square = `${file}${rank}` as Square;
    const piece = game.get(square);
    const dark = (row + col) % 2 === 1;
    const target = targets.has(square);
    const recent = lastMove?.from === square || lastMove?.to === square;
    const hinted = hints.has(square);
    const incoming = animation?.moves.find((move) => move.to === square);
    const origin = incoming ? displayPosition(incoming.from, orientation) : null;
    const pieceNode = piece ? <ChessPiece piece={piece} size={cell * NATIVE_CHESS_PIECE_RATIO} /> : null;
    return <Pressable key={square} testID={squareTestId(square)} accessibilityRole="button" accessibilityLabel={squareAccessibilityLabel(square, piece, { selected: selected === square, target, lastMove: recent, hint: hinted })} accessibilityState={{ selected: selected === square, disabled: locked }} onPress={() => tap(square)} style={[styles.square, { width: cell, height: cell }, dark ? styles.dark : styles.light, recent && styles.recent, hinted && styles.hint, selected === square && styles.active, origin && styles.moving]}>
      {target && <View style={styles.target} />}
      {pieceNode && origin
        ? <Animated.View style={{ transform: [
            { translateX: slide.interpolate({ inputRange: [0, 1], outputRange: [(origin.col - col) * cell, 0] }) },
            { translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [(origin.row - row) * cell, 0] }) },
          ] }}>{pieceNode}</Animated.View>
        : pieceNode}
    </Pressable>;
  }))}</View>;
}

const styles = StyleSheet.create({ board: { flexDirection: "row", flexWrap: "wrap", borderRadius: 14, overflow: "hidden", alignSelf: "center" }, square: { alignItems: "center", justifyContent: "center" }, light: { backgroundColor: "#E8DCC4" }, dark: { backgroundColor: "#526E8D" }, active: { backgroundColor: "#F2C064" }, recent: { borderWidth: 3, borderColor: "#F2C06499" }, hint: { borderWidth: 4, borderColor: "#F2C064" }, moving: { zIndex: 2 }, target: { position: "absolute", width: 13, height: 13, borderRadius: 8, backgroundColor: "#08152D66" }, piece: { color: "#08152D", textAlign: "center" } });
