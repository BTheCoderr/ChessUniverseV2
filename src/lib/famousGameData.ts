/**
 * Curated historical games (data only, no chess.js) shared by the website and,
 * via scripts/sync-mobile-famous-games.mjs, the iOS app.
 */
export type FamousGame = {
  id: string;
  title: string;
  year: number;
  white: string;
  black: string;
  result: string;
  event: string;
  summary: string;
  lesson: string;
  pgn: string;
  criticalPly: number;
  criticalLabel: string;
  heroName: string;
  historicalMove: string;
  /** How the recorded game finished. */
  ending: "checkmate" | "resignation";
};

export const FAMOUS_GAMES: FamousGame[] = [
  {
    id: "opera",
    title: "The Opera Game",
    year: 1858,
    white: "Paul Morphy",
    black: "Duke Karl / Count Isouard",
    result: "1-0",
    event: "Paris Opera",
    summary: "Morphy turns rapid development into a 17-move attack.",
    lesson: "Development, open lines, and king safety can matter more than material.",
    criticalPly: 30,
    criticalLabel: "Find Morphy's final combination",
    heroName: "Paul Morphy",
    historicalMove: "Qb8+",
    ending: "checkmate",
    pgn: `[Event "Paris Opera"]
[Site "Paris, France"]
[Date "1858.??.??"]
[White "Paul Morphy"]
[Black "Duke Karl / Count Isouard"]
[Result "1-0"]
[ECO "C41"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5
6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5
11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6
15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`,
  },
  {
    id: "immortal",
    title: "The Immortal Game",
    year: 1851,
    white: "Adolf Anderssen",
    black: "Lionel Kieseritzky",
    result: "1-0",
    event: "London",
    summary: "Anderssen gives up enormous material to build a mating net.",
    lesson: "A coordinated attack can outweigh material when the enemy king cannot escape.",
    criticalPly: 42,
    criticalLabel: "Find Anderssen's queen sacrifice",
    heroName: "Adolf Anderssen",
    historicalMove: "Qf6+",
    ending: "checkmate",
    pgn: `[Event "Casual game"]
[Site "London, England"]
[Date "1851.06.21"]
[White "Adolf Anderssen"]
[Black "Lionel Kieseritzky"]
[Result "1-0"]
[ECO "C33"]

1. e4 e5 2. f4 exf4 3. Bc4 Qh4+ 4. Kf1 b5 5. Bxb5 Nf6
6. Nf3 Qh6 7. d3 Nh5 8. Nh4 Qg5 9. Nf5 c6 10. g4 Nf6
11. Rg1 cxb5 12. h4 Qg6 13. h5 Qg5 14. Qf3 Ng8
15. Bxf4 Qf6 16. Nc3 Bc5 17. Nd5 Qxb2 18. Bd6 Bxg1
19. e5 Qxa1+ 20. Ke2 Na6 21. Nxg7+ Kd8 22. Qf6+ Nxf6
23. Be7# 1-0`,
  },
  {
    id: "century",
    title: "Game of the Century",
    year: 1956,
    white: "Donald Byrne",
    black: "Bobby Fischer",
    result: "0-1",
    event: "Rosenwald Trophy, New York",
    summary: "A 13-year-old Fischer lets his queen go and takes over the board.",
    lesson: "Piece activity, forcing moves, and king exposure can justify a queen sacrifice.",
    criticalPly: 33,
    criticalLabel: "Find Fischer's famous queen offer",
    heroName: "Bobby Fischer",
    historicalMove: "Be6",
    ending: "checkmate",
    pgn: `[Event "Third Rosenwald Trophy"]
[Site "New York, NY USA"]
[Date "1956.10.17"]
[Round "8"]
[White "Donald Byrne"]
[Black "Robert James Fischer"]
[Result "0-1"]
[ECO "D92"]

1. Nf3 Nf6 2. c4 g6 3. Nc3 Bg7 4. d4 O-O 5. Bf4 d5
6. Qb3 dxc4 7. Qxc4 c6 8. e4 Nbd7 9. Rd1 Nb6 10. Qc5 Bg4
11. Bg5 Na4 12. Qa3 Nxc3 13. bxc3 Nxe4 14. Bxe7 Qb6
15. Bc4 Nxc3 16. Bc5 Rfe8+ 17. Kf1 Be6 18. Bxb6 Bxc4+
19. Kg1 Ne2+ 20. Kf1 Nxd4+ 21. Kg1 Ne2+ 22. Kf1 Nc3+
23. Kg1 axb6 24. Qb4 Ra4 25. Qxb6 Nxd1 26. h3 Rxa2
27. Kh2 Nxf2 28. Re1 Rxe1 29. Qd8+ Bf8 30. Nxe1 Bd5
31. Nf3 Ne4 32. Qb8 b5 33. h4 h5 34. Ne5 Kg7
35. Kg1 Bc5+ 36. Kf1 Ng3+ 37. Ke1 Bb4+ 38. Kd1 Bb3+
39. Kc1 Ne2+ 40. Kb1 Nc3+ 41. Kc1 Rc2# 0-1`,
  },
  {
    id: "evergreen",
    title: "The Evergreen Game",
    year: 1852,
    white: "Adolf Anderssen",
    black: "Jean Dufresne",
    result: "1-0",
    event: "Berlin",
    summary: "Anderssen lets Black take a rook and queen, then mates with minor pieces.",
    lesson: "When the enemy king is stuck in the center, every check and open file counts.",
    criticalPly: 38,
    criticalLabel: "Find Anderssen's rook sacrifice",
    heroName: "Adolf Anderssen",
    historicalMove: "Rxe7+",
    ending: "checkmate",
    pgn: `[Event "Berlin"]
[Site "Berlin, Germany"]
[Date "1852.??.??"]
[White "Adolf Anderssen"]
[Black "Jean Dufresne"]
[Result "1-0"]
[ECO "C52"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. b4 Bxb4 5. c3 Ba5 6. d4 exd4 7. O-O d3
8. Qb3 Qf6 9. e5 Qg6 10. Re1 Nge7 11. Ba3 b5 12. Qxb5 Rb8 13. Qa4 Bb6
14. Nbd2 Bb7 15. Ne4 Qf5 16. Bxd3 Qh5 17. Nf6+ gxf6 18. exf6 Rg8 19. Rad1 Qxf3
20. Rxe7+ Nxe7 21. Qxd7+ Kxd7 22. Bf5+ Ke8 23. Bd7+ Kf8 24. Bxe7# 1-0`,
  },
  {
    id: "legal",
    title: "Légal's Mate",
    year: 1750,
    white: "Sire de Légal",
    black: "Saint Brie",
    result: "1-0",
    event: "Café de la Régence",
    summary: "Légal gives away his queen and mates with three minor pieces on move seven.",
    lesson: "A pin is only real if breaking it costs more than it gains.",
    criticalPly: 8,
    criticalLabel: "Find Légal's queen sacrifice",
    heroName: "Sire de Légal",
    historicalMove: "Nxe5",
    ending: "checkmate",
    pgn: `[Event "Cafe de la Regence"]
[Site "Paris, France"]
[Date "1750.??.??"]
[White "Sire de Legal"]
[Black "Saint Brie"]
[Result "1-0"]
[ECO "C41"]

1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6 5. Nxe5 Bxd1 6. Bxf7+ Ke7 7. Nd5# 1-0`,
  },
  {
    id: "greco",
    title: "Greco's Trap",
    year: 1620,
    white: "Gioachino Greco",
    black: "Analysis opponent",
    result: "1-0",
    event: "Greco's notebook",
    summary: "One of the oldest recorded games: a greedy bishop lets the queen and pawns tear the king open.",
    lesson: "Grabbing material with your king exposed invites forcing checks.",
    criticalPly: 8,
    criticalLabel: "Find Greco's queen check",
    heroName: "Gioachino Greco",
    historicalMove: "Qh5+",
    ending: "checkmate",
    pgn: `[Event "Greco notebook"]
[Site "Europe"]
[Date "1620.??.??"]
[White "Gioachino Greco"]
[Black "NN"]
[Result "1-0"]
[ECO "B00"]

1. e4 b6 2. d4 Bb7 3. Bd3 f5 4. exf5 Bxg2 5. Qh5+ g6 6. fxg6 Nf6 7. gxh7+ Nxh5
8. Bg6# 1-0`,
  },
  {
    id: "reti-tartakower",
    title: "Réti's Queen Sacrifice",
    year: 1910,
    white: "Richard Réti",
    black: "Savielly Tartakower",
    result: "1-0",
    event: "Vienna",
    summary: "Réti castles long, then sacrifices his queen for a double-check mate in eleven moves.",
    lesson: "Double check forces the king to move; look for it when your pieces aim at the same king.",
    criticalPly: 16,
    criticalLabel: "Find Réti's queen sacrifice",
    heroName: "Richard Réti",
    historicalMove: "Qd8+",
    ending: "checkmate",
    pgn: `[Event "Vienna"]
[Site "Vienna, Austria"]
[Date "1910.??.??"]
[White "Richard Reti"]
[Black "Savielly Tartakower"]
[Result "1-0"]
[ECO "B15"]

1. e4 c6 2. d4 d5 3. Nc3 dxe4 4. Nxe4 Nf6 5. Qd3 e5 6. dxe5 Qa5+ 7. Bd2 Qxe5
8. O-O-O Nxe4 9. Qd8+ Kxd8 10. Bg5+ Kc7 11. Bd8# 1-0`,
  },
  {
    id: "lasker-thomas",
    title: "The King Hunt",
    year: 1912,
    white: "Edward Lasker",
    black: "George Thomas",
    result: "1-0",
    event: "London",
    summary: "A queen sacrifice drags the black king from h8 all the way to g1.",
    lesson: "Once the king is forced into the open, keep checking and bring every piece closer.",
    criticalPly: 20,
    criticalLabel: "Find Lasker's queen sacrifice",
    heroName: "Edward Lasker",
    historicalMove: "Qxh7+",
    ending: "checkmate",
    pgn: `[Event "London"]
[Site "London, England"]
[Date "1912.??.??"]
[White "Edward Lasker"]
[Black "George Alan Thomas"]
[Result "1-0"]
[ECO "A84"]

1. d4 e6 2. Nf3 f5 3. Nc3 Nf6 4. Bg5 Be7 5. Bxf6 Bxf6 6. e4 fxe4 7. Nxe4 b6
8. Ne5 O-O 9. Bd3 Bb7 10. Qh5 Qe7 11. Qxh7+ Kxh7 12. Nxf6+ Kh6 13. Neg4+ Kg5
14. h4+ Kf4 15. g3+ Kf3 16. Be2+ Kg2 17. Rh2+ Kg1 18. Kd2# 1-0`,
  },
  {
    id: "rubinstein-immortal",
    title: "Rubinstein's Immortal",
    year: 1907,
    white: "Georg Rotlewi",
    black: "Akiba Rubinstein",
    result: "0-1",
    event: "Łódź",
    summary: "Rubinstein offers his queen, then two rooks, while his bishops aim at the white king.",
    lesson: "Long diagonals aimed at a castled king can be worth more than a queen.",
    criticalPly: 43,
    criticalLabel: "Find Rubinstein's rook sacrifice",
    heroName: "Akiba Rubinstein",
    historicalMove: "Rxc3",
    ending: "resignation",
    pgn: `[Event "Lodz"]
[Site "Lodz, Poland"]
[Date "1907.??.??"]
[White "Georg Rotlewi"]
[Black "Akiba Rubinstein"]
[Result "0-1"]
[ECO "D40"]

1. d4 d5 2. Nf3 e6 3. e3 c5 4. c4 Nc6 5. Nc3 Nf6 6. dxc5 Bxc5 7. a3 a6 8. b4 Bd6
9. Bb2 O-O 10. Qd2 Qe7 11. Bd3 dxc4 12. Bxc4 b5 13. Bd3 Rd8 14. Qe2 Bb7 15. O-O Ne5
16. Nxe5 Bxe5 17. f4 Bc7 18. e4 Rac8 19. e5 Bb6+ 20. Kh1 Ng4 21. Be4 Qh4 22. g3 Rxc3
23. gxh4 Rd2 24. Qxd2 Bxe4+ 25. Qg2 Rh3 0-1`,
  },
  {
    id: "deep-blue",
    title: "Deep Blue Beats Kasparov",
    year: 1997,
    white: "Deep Blue",
    black: "Garry Kasparov",
    result: "1-0",
    event: "IBM Man vs. Machine, Game 6",
    summary: "The computer sacrifices a knight on e6 and wins the match in 19 moves.",
    lesson: "Opening preparation matters: one inaccurate move order can hand over the initiative.",
    criticalPly: 14,
    criticalLabel: "Find Deep Blue's knight sacrifice",
    heroName: "Deep Blue",
    historicalMove: "Nxe6",
    ending: "resignation",
    pgn: `[Event "IBM Man-Machine, Game 6"]
[Site "New York, USA"]
[Date "1997.05.11"]
[White "Deep Blue"]
[Black "Garry Kasparov"]
[Result "1-0"]
[ECO "B17"]

1. e4 c6 2. d4 d5 3. Nc3 dxe4 4. Nxe4 Nd7 5. Ng5 Ngf6 6. Bd3 e6 7. N1f3 h6
8. Nxe6 Qe7 9. O-O fxe6 10. Bg6+ Kd8 11. Bf4 b5 12. a4 Bb7 13. Re1 Nd5 14. Bg3 Kc8
15. axb5 cxb5 16. Qd3 Bc6 17. Bf5 exf5 18. Rxe7 Bxe7 19. c4 1-0`,
  },
];

export const FAMOUS_GAME_IDS = FAMOUS_GAMES.map((game) => game.id);
