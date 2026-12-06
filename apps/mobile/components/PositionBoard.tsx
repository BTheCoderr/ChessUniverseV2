import * as Haptics from "expo-haptics";
import { ChessPiece, NATIVE_CHESS_PIECE_RATIO } from "@/components/ChessPiece";
import { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { Chess, type Square } from "chess.js";
import { squareAccessibilityLabel, squareTestId } from "@/lib/boardA11y";
import { matchExpectedMove } from "@/lib/puzzleMove";

const files = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;

type Props = { fen: string; expectedMove: string; onCorrect: () => void; onWrong: () => void; locked?: boolean; /** Side shown at the bottom (default White). */ orientation?: "w" | "b" };

export function PositionBoard({ fen, expectedMove, onCorrect, onWrong, locked = false, orientation = "w" }: Props) {
  const { width } = useWindowDimensions();
  const size = Math.min(width - 44, 500);
  const [game, setGame] = useState(() => new Chess(fen));
  const [selected, setSelected] = useState<Square | null>(null);
  useEffect(() => { setGame(new Chess(fen)); setSelected(null); }, [fen]);
  const targets = useMemo(() => selected ? new Set(game.moves({ square: selected, verbose: true }).map((m) => m.to)) : new Set<Square>(), [game, selected]);

  const tap = (square: Square) => {
    if (locked) return;
    const piece = game.get(square);
    if (!selected) {
      if (piece?.color === game.turn()) { setSelected(square); void Haptics.selectionAsync(); }
      return;
    }
    if (piece?.color === game.turn()) { setSelected(square); return; }
    if (!targets.has(square)) { setSelected(null); onWrong(); return; }
    // Compare squares only: promotion solutions such as "a7a8q" carry a piece suffix.
    const match = matchExpectedMove(selected, square, expectedMove);
    if (!match.ok) { setSelected(null); onWrong(); return; }
    const next = new Chess(fen);
    next.move({ from: selected, to: square, promotion: match.promotion });
    setGame(next); setSelected(null); onCorrect();
  };

  const ranks = orientation === "b" ? [1, 2, 3, 4, 5, 6, 7, 8] : [8, 7, 6, 5, 4, 3, 2, 1];
  const columns = orientation === "b" ? [...files].reverse() : files;
  return <View style={[styles.board, { width: size, height: size }]}>{ranks.flatMap((rank, row) => columns.map((file, col) => {
    const square = `${file}${rank}` as Square;
    const piece = game.get(square);
    const dark = (row + col) % 2 === 1;
    const target = targets.has(square);
    return <Pressable key={square} testID={squareTestId(square)} accessibilityRole="button" accessibilityLabel={squareAccessibilityLabel(square, piece, { selected: selected === square, target })} accessibilityState={{ selected: selected === square, disabled: locked }} onPress={() => tap(square)} style={[styles.square, { width: size / 8, height: size / 8 }, dark ? styles.dark : styles.light, selected === square && styles.active]}>
      {target && <View style={styles.target} />}
      {piece && <ChessPiece piece={piece} size={(size / 8) * NATIVE_CHESS_PIECE_RATIO} />}
    </Pressable>;
  }))}</View>;
}

const styles = StyleSheet.create({ board: { flexDirection: "row", flexWrap: "wrap", borderRadius: 14, overflow: "hidden", alignSelf: "center" }, square: { alignItems: "center", justifyContent: "center" }, light: { backgroundColor: "#E8DCC4" }, dark: { backgroundColor: "#526E8D" }, active: { backgroundColor: "#F2C064" }, target: { position: "absolute", width: 13, height: 13, borderRadius: 8, backgroundColor: "#08152D66" }, piece: { color: "#08152D", textAlign: "center" } });
