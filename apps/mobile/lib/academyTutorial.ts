/**
 * Generated from ../../src/lib/academyTutorial.ts (the website's guided Academy).
 * Do not edit directly. Regenerate: node scripts/sync-mobile-academy.mjs
 */
/**
 * Chess Universe Academy — guided, interactive lessons.
 *
 * Source of truth for the website AND the native iOS app. The native copy in
 * apps/mobile/lib is generated: node scripts/sync-mobile-academy.mjs
 *
 * Every lesson has learning objectives, an animated demonstration and
 * exercises that are played on a real board. A lesson is only completed by
 * solving all of its exercises (see academyTutorialProgress.ts).
 *
 * Lesson ids are stable: they are the ids the first native release stored in
 * `player_progress.preferences.mobileAcademyComplete`, so earlier progress is
 * kept.
 */

export type TutorialColor = "w" | "b";

/** Chess Universe games start with Black to move. */
export const TUTORIAL_BLACK_FIRST_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 1";

export type TutorialDemoStep = {
  /** UCI, e.g. "e7e5" or "d7d8q". */
  uci: string;
  /** Narration shown while the move is animated. */
  note: string;
};

export type TutorialDemo = {
  fen: string;
  orientation: TutorialColor;
  intro: string;
  steps: TutorialDemoStep[];
  outro: string;
};

export type TutorialPlayerStep = {
  actor: "player";
  /**
   * Accepted moves in UCI. The first one that is legal in the current position
   * is the model answer revealed by the final hint.
   */
  accept: string[];
  prompt: string;
  /** Progressive hints, from a nudge to a specific pointer (at least two). */
  hints: string[];
  success: string;
  /** Fallback explanation for a legal move that misses the point. */
  mistake: string;
  /**
   * Contextual feedback. Keys are either an exact UCI move ("d5d1") or a moved
   * piece type ("piece:n"). Exact moves win over piece types.
   */
  responses?: Record<string, string>;
};

export type TutorialOpponentStep = {
  actor: "opponent";
  uci: string;
  note: string;
};

export type TutorialStep = TutorialPlayerStep | TutorialOpponentStep;

export type TutorialExercise = {
  /** Globally unique and stable: it is what progress stores. */
  id: string;
  title: string;
  fen: string;
  orientation: TutorialColor;
  goal: string;
  steps: TutorialStep[];
  takeaway: string;
};

export type TutorialLesson = {
  id: string;
  track: string;
  title: string;
  summary: string;
  idea: string;
  objectives: string[];
  /** True when the lesson starts from the Chess Universe Black-first position. */
  blackFirst: boolean;
  demo: TutorialDemo;
  exercises: TutorialExercise[];
};

export const TUTORIAL_LESSONS: TutorialLesson[] = [
  {
    id: "board-basics",
    track: "START HERE",
    title: "Control the center",
    summary: "Why the middle of the board matters.",
    idea: "Central squares give your pieces more choices. In the opening, fight for e4, d4, e5 and d5 while developing pieces instead of repeatedly moving the same piece.",
    objectives: [
      "Name the four central squares: e4, d4, e5 and d5.",
      "Open with a central pawn — in Chess Universe, Black moves first.",
      "Develop knights and bishops toward the center without moving a piece twice.",
    ],
    blackFirst: true,
    demo: {
      fen: TUTORIAL_BLACK_FIRST_FEN,
      orientation: "b",
      intro: "In Chess Universe, Black moves first. Watch both sides fight for the four central squares while bringing out a new piece with every move.",
      steps: [
        { uci: "e7e5", note: "Black starts. …e5 puts a pawn on a central square and opens lines for the queen and the f8 bishop." },
        { uci: "e2e4", note: "White answers in the center and stops the e5 pawn from advancing." },
        { uci: "g8f6", note: "…Nf6 develops a knight and attacks the e4 pawn. One move, two jobs." },
        { uci: "b1c3", note: "Nc3 develops and defends e4. Neither side has moved a piece twice." },
        { uci: "b8c6", note: "…Nc6 develops the second knight and protects e5." },
        { uci: "g1f3", note: "Nf3 attacks e5, but the pawn is already defended." },
        { uci: "f8c5", note: "…Bc5 puts the bishop on an active diagonal that runs through the center. Three pieces are out in four moves." },
      ],
      outro: "Every Black move either occupied the center or developed a piece that influences it.",
    },
    exercises: [
      {
        id: "board-basics/claim",
        title: "Claim a central square",
        fen: TUTORIAL_BLACK_FIRST_FEN,
        orientation: "b",
        goal: "You are Black and you move first. Put a pawn on one of the four central squares.",
        steps: [
          {
            actor: "player",
            accept: ["e7e5", "d7d5"],
            prompt: "Play a pawn two squares forward so it lands on e5 or d5.",
            hints: [
              "The central squares are e4, d4, e5 and d5. Which of your pawns can reach one of them in a single move?",
              "Use the pawn in front of your king or the pawn in front of your queen.",
            ],
            success: "That pawn now controls central squares and opens lines for your queen and a bishop.",
            mistake: "That move does not put a pawn on a central square. Fight for e5 or d5 first.",
            responses: {
              e7e6: "…e6 is solid, but it claims less space. Take two steps and occupy the central square itself.",
              d7d6: "…d6 is solid, but it claims less space. Take two steps and occupy the central square itself.",
              "piece:n": "Developing a knight is a good idea soon, but this exercise asks you to claim a central square with a pawn first.",
            },
          },
        ],
        takeaway: "A pawn in the center takes space and frees your pieces at the same time.",
      },
      {
        id: "board-basics/knights",
        title: "Develop toward the center",
        fen: "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2",
        orientation: "b",
        goal: "Bring out both knights so each one influences the center, without moving any piece twice.",
        steps: [
          {
            actor: "player",
            accept: ["g8f6", "b8c6"],
            prompt: "Develop a knight to a square where it influences the center.",
            hints: [
              "A knight in the middle of the board reaches up to eight squares. On the edge it reaches far fewer.",
              "Your knights belong on f6 and c6, not on h6 or a6.",
            ],
            success: "A developed knight that looks at the center.",
            mistake: "That move does not develop a knight toward the center.",
            responses: {
              g8h6: "…Nh6 develops the knight, but on the rim it does not touch e4, d4, e5 or d5. Aim it at the center.",
              b8a6: "…Na6 develops the knight, but on the rim it does not touch e4, d4, e5 or d5. Aim it at the center.",
              g8e7: "…Ne7 is playable, but it blocks your bishop and attacks nothing in the center. Find the more active square.",
              "piece:q": "Bringing the queen out early gives White targets to develop against. Start with a knight.",
              "piece:p": "Another pawn move leaves your pieces at home. Develop a knight toward the center.",
              "piece:b": "The bishop can come next. This step asks for a knight.",
            },
          },
          { actor: "opponent", uci: "g1f3", note: "White develops a knight and attacks your e5 pawn." },
          {
            actor: "player",
            accept: ["b8c6", "g8f6"],
            prompt: "Develop your other knight toward the center.",
            hints: [
              "You have one knight left on its starting square. From where does it influence the center?",
              "The remaining knight goes to c6 or f6, whichever is still free.",
            ],
            success: "Both knights are out, both look at the center, and no piece has moved twice.",
            mistake: "Your second knight is still at home. Bring it toward the center.",
            responses: {
              "piece:n": "Use the knight that has not moved yet, and send it toward the center rather than the rim.",
              "piece:p": "Another pawn move leaves your second knight at home.",
            },
          },
        ],
        takeaway: "In the opening, give every move a job: occupy the center or develop a piece that influences it.",
      },
      {
        id: "board-basics/board-check",
        title: "Board check: develop and influence",
        fen: "r1bqkb1r/pppp1ppp/2n2n2/4p3/4P3/2N2N2/PPPP1PPP/R1BQKB1R b KQkq - 4 4",
        orientation: "b",
        goal: "Can your next move develop a piece and influence the center? Find the bishop move that does both.",
        steps: [
          {
            actor: "player",
            accept: ["f8b4", "f8c5"],
            prompt: "Develop your f8 bishop to an active square.",
            hints: [
              "Both of your knights are developed. Which kingside piece is still on its starting square?",
              "From b4 the bishop pressures the knight that guards e4. From c5 it aims through the center.",
            ],
            success: "The bishop is developed and working on the center, and your king is ready to castle.",
            mistake: "That move does not develop your last kingside piece to an active square.",
            responses: {
              f8e7: "…Be7 is safe but passive: from e7 the bishop has no influence on the center. Choose a more active diagonal.",
              f8d6: "…Bd6 blocks your own d-pawn, which shuts in your other bishop. Choose a diagonal that leaves the d-pawn free.",
              "piece:n": "That moves a developed knight a second time while your bishop is still at home.",
              "piece:p": "A pawn move can wait. You still have a piece on its starting square.",
            },
          },
        ],
        takeaway: "Before each opening move ask the board-check question: does this develop a piece and influence the center?",
      },
    ],
  },
  {
    id: "safe-king",
    track: "BEGINNER",
    title: "Get your king safe",
    summary: "Castle before starting unnecessary attacks.",
    idea: "Development and king safety usually come before pawn hunting. Castle, connect your rooks, then look for tactics once your pieces are participating.",
    objectives: [
      "Clear the squares between your king and rook by developing.",
      "Castle before you start an attack.",
      "Keep the pawns in front of the castled king as a shield.",
    ],
    blackFirst: true,
    demo: {
      fen: TUTORIAL_BLACK_FIRST_FEN,
      orientation: "b",
      intro: "Watch Black develop the two pieces that stand between the king and the rook, then castle.",
      steps: [
        { uci: "e7e5", note: "Black starts in the center." },
        { uci: "e2e4", note: "White does the same." },
        { uci: "g8f6", note: "The knight leaves g8. One of the two squares between king and rook is now clear." },
        { uci: "b1c3", note: "White defends the e4 pawn." },
        { uci: "f8c5", note: "The bishop leaves f8. Nothing stands between the king and the h8 rook any more." },
        { uci: "f1c4", note: "White develops too." },
        { uci: "e8g8", note: "Castle. The king jumps two squares to g8 and the rook lands on f8 — the only move that moves two pieces." },
        { uci: "d2d3", note: "White supports the center." },
        { uci: "d7d6", note: "…d6 opens the last bishop. The pawns on f7, g7 and h7 have not moved: they are the king's shield." },
      ],
      outro: "Develop, castle, and keep the pawn shield in place. Only then look for an attack.",
    },
    exercises: [
      {
        id: "safe-king/clear-and-castle",
        title: "Clear the path and castle",
        fen: "rnbqkb1r/pppp1ppp/5n2/4p3/4P3/2N5/PPPP1PPP/R1BQKBNR b KQkq - 2 3",
        orientation: "b",
        goal: "One piece still stands between your king and rook. Develop it, then castle.",
        steps: [
          {
            actor: "player",
            accept: ["f8c5", "f8b4", "f8e7"],
            prompt: "Develop the piece that blocks your king from castling.",
            hints: [
              "To castle, every square between the king and the rook must be empty.",
              "The bishop on f8 is in the way. Move it out.",
            ],
            success: "The squares between your king and rook are empty.",
            mistake: "Your bishop still blocks the path between king and rook.",
            responses: {
              f8d6: "…Bd6 clears the path, but it blocks your own d-pawn. Develop the bishop to a square that keeps the d-pawn free.",
              "piece:n": "That knight move can wait. Your king cannot castle until the f8 bishop moves.",
              "piece:k": "Moving the king by hand gives up the right to castle. Clear the path with the bishop instead.",
              "piece:p": "A pawn move does not clear the path. The f8 bishop is the piece in the way.",
            },
          },
          { actor: "opponent", uci: "f1c4", note: "White develops a bishop and eyes f7, the square next to your king." },
          {
            actor: "player",
            accept: ["e8g8"],
            prompt: "Castle: move your king two squares toward the rook.",
            hints: [
              "The path is clear, and neither the king nor the rook has moved.",
              "Select the king on e8, then the square g8. The rook moves by itself.",
            ],
            success: "Castled. The king sits behind three pawns and the rook has joined the game.",
            mistake: "Your king is still in the middle of the board.",
            responses: {
              e8f8: "…Kf8 moves the king by hand and gives up castling for good, leaving the rook shut in on h8. Castle instead.",
              e8e7: "…Ke7 walks the king into the middle and blocks your own pieces. Castle instead.",
              "piece:n": "A knight move can wait one turn. Castle while the path is clear.",
              "piece:p": "A pawn move can wait one turn. Your king is the priority.",
            },
          },
        ],
        takeaway: "Develop the pieces between king and rook, then castle before you attack.",
      },
      {
        id: "safe-king/before-attacking",
        title: "Board check: count before you attack",
        fen: "r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQK2R b KQkq - 0 5",
        orientation: "b",
        goal: "Before attacking, count how many of your pieces are developed — and check where your king is.",
        steps: [
          {
            actor: "player",
            accept: ["e8g8"],
            prompt: "Three of your minor pieces are out. Make the move that comes before any attack.",
            hints: [
              "Your knights and one bishop are developed, but one important piece is still in the center.",
              "Your king can castle right now.",
            ],
            success: "Castled. Your king is safe before the fight starts.",
            mistake: "Your king is still uncastled in the center.",
            responses: {
              f6g4: "…Ng4 starts an attack on f2 while your own king is still in the middle. White simply castles, and h3 will chase the knight away.",
              c6d4: "…Nd4 moves a developed piece a second time while your king is still in the center.",
              d7d6: "…d6 is a useful move, but your king is still in the middle. Castle first — …d6 can wait one turn.",
              "piece:n": "That moves a developed knight again while your king is still in the center.",
              "piece:k": "Moving the king by hand gives up the right to castle. Castle instead.",
              "piece:p": "A pawn move can wait one turn. Your king is the priority.",
            },
          },
          { actor: "opponent", uci: "e1g1", note: "White castles as well. Both kings are safe." },
          {
            actor: "player",
            accept: ["d7d6"],
            prompt: "Open a path for your last bishop so your rooks can connect.",
            hints: [
              "The bishop on c8 is your only undeveloped minor piece. Which pawn is blocking it?",
              "Move the d-pawn one square. It frees the bishop and supports e5.",
            ],
            success: "…d6 frees the c8 bishop and supports e5. One more bishop move and your rooks are connected.",
            mistake: "Your c8 bishop is still shut in behind the d-pawn.",
            responses: {
              d7d5: "…d5 frees the bishop, but it opens the center while White's bishop and knight both aim at d5. The quiet one-square move is safer.",
              "piece:n": "Your knights are already developed. Free the last bishop instead.",
            },
          },
        ],
        takeaway: "Castle, then finish development. Attacks work when all of your pieces take part.",
      },
      {
        id: "safe-king/open-file",
        title: "Leave the open file",
        fen: "4k3/6pp/8/8/8/8/8/4R1K1 b - - 0 1",
        orientation: "b",
        goal: "Your king is in check on an open file. Step toward shelter.",
        steps: [
          {
            actor: "player",
            accept: ["e8f7", "e8f8"],
            prompt: "Get out of check by moving the king toward its own pawns.",
            hints: [
              "A king is safest next to its own pawns and away from open files.",
              "Your pawns are on g7 and h7. Step onto the f-file, beside them.",
            ],
            success: "The king has left the open file and stands beside its pawns.",
            mistake: "The king is out of check, but not heading for shelter.",
            responses: {
              e8d7: "…Kd7 leaves the e-file, but it walks away from your pawns into open space where the rook can keep checking. Head toward the g- and h-pawns.",
              e8d8: "…Kd8 leaves the e-file, but it walks away from your pawns into open space where the rook can keep checking. Head toward the g- and h-pawns.",
            },
          },
        ],
        takeaway: "When your king is exposed, fix that first. King safety comes before every other plan.",
      },
    ],
  },
  {
    id: "checks-captures",
    track: "TACTICS",
    title: "Checks, captures, threats",
    summary: "A calculation routine for every position.",
    idea: "Start with forcing moves. Calculate checks first, then profitable captures, then direct threats. Do not stop after seeing your move — calculate the opponent's best reply.",
    objectives: [
      "Scan forcing moves in order: checks, then captures, then threats.",
      "Count the defenders before you capture.",
      "Find the opponent's strongest reply before you commit to a move.",
    ],
    blackFirst: true,
    demo: {
      fen: TUTORIAL_BLACK_FIRST_FEN,
      orientation: "b",
      intro: "White is about to make two careless pawn moves. Watch how looking at checks first ends the game.",
      steps: [
        { uci: "e7e5", note: "Black starts by taking the center, which also opens the queen's diagonal." },
        { uci: "f2f3", note: "White weakens the diagonal that leads to the king on e1." },
        { uci: "b8c6", note: "Black develops." },
        { uci: "g2g4", note: "A second weakening move. Now scan the forcing moves — checks first." },
        { uci: "d8h4", note: "…Qh4 is check. The king has no square, nothing can block and nothing can capture the queen: checkmate." },
      ],
      outro: "Forcing moves limit the opponent's replies. Look at checks first, then captures, then threats.",
    },
    exercises: [
      {
        id: "checks-captures/checks",
        title: "Checks first",
        fen: "3r2k1/5ppp/8/8/8/8/5PPP/6K1 b - - 0 1",
        orientation: "b",
        goal: "You are Black. Start your scan with checks.",
        steps: [
          {
            actor: "player",
            accept: ["d8d1"],
            prompt: "Find the check that ends the game.",
            hints: [
              "Look at every check you can give. There is only one.",
              "White's king is boxed in by its own pawns. Send the rook to White's back rank.",
            ],
            success: "…Rd1 is checkmate. The king's own pawns took away every escape square.",
            mistake: "That is not a forcing move. Start with checks.",
            responses: {
              "piece:r": "The rook moved, but it did not give check. Look down the d-file to White's back rank.",
              "piece:k": "A quiet king move gives White time to make an escape square. Look for a check.",
              "piece:p": "A quiet pawn move gives White time to make an escape square. Look for a check.",
            },
          },
        ],
        takeaway: "A check is the most forcing move there is. Always look at checks first.",
      },
      {
        id: "checks-captures/captures",
        title: "Captures second",
        fen: "6k1/5ppp/8/3q4/8/1R3N1P/5PP1/6K1 b - - 0 1",
        orientation: "b",
        goal: "You are Black. Look at your only check first, then scan the captures.",
        steps: [
          {
            actor: "player",
            accept: ["d5b3"],
            prompt: "Which capture wins material safely?",
            hints: [
              "Your only check, …Qd1+, leads nowhere after Kh2. Move on to captures: what can your queen take?",
              "Two white pieces can be captured. One is defended by a pawn; the other is not defended at all.",
            ],
            success: "…Qxb3 wins a rook for nothing. No white piece can recapture.",
            mistake: "That move does not win material. Scan your captures.",
            responses: {
              d5d1: "…Qd1+ is your only check, so it was right to look at it first. But after Kh2 the king is safe and you have nothing more. Next in the routine: captures.",
              d5f3: "…Qxf3 is a capture, but the knight is defended: gxf3 wins your queen for a knight. Count the defenders before you take.",
            },
          },
        ],
        takeaway: "After checks, look at captures — and count the defenders before you take.",
      },
      {
        id: "checks-captures/best-reply",
        title: "Board check: their best reply",
        fen: "r5k1/5ppp/8/8/8/8/P4PPP/4R1K1 b - - 0 1",
        orientation: "b",
        goal: "You want to play …Rxa2. First ask the board-check question: what is White's strongest reply?",
        steps: [
          {
            actor: "player",
            accept: ["h7h6", "g7g6", "h7h5", "g8f8", "f7f6", "f7f5", "g7g5"],
            prompt: "Take away White's strongest reply first: give your king an escape square, and keep the rook aimed at a2.",
            hints: [
              "If you take on a2, which white piece can reach your back rank with check — and where would your king go?",
              "Your king is boxed in by the f-, g- and h-pawns. Move one of them a square, for example the h-pawn, so the king has an exit.",
            ],
            success: "Now Re8+ would only be a check. You asked what the opponent's best reply was before grabbing the pawn.",
            mistake: "That move does not deal with White's back-rank threat.",
            responses: {
              a8a2: "…Rxa2 wins a pawn and loses the game: White's strongest reply is Re8#, because your king is boxed in by its own pawns. Calculate the opponent's best reply before you capture.",
              "piece:r": "That guards the back rank, but the rook stops attacking a2 and becomes a passive defender. Use a pawn or the king so the rook stays active.",
            },
          },
          { actor: "opponent", uci: "g2g3", note: "White makes an escape square for the king too." },
          {
            actor: "player",
            accept: ["a8a2"],
            prompt: "Ask the question again: is …Rxa2 safe now?",
            hints: [
              "Check White's forcing replies to …Rxa2. Is Re8+ still checkmate?",
              "The back-rank mate is gone, so the pawn on a2 is free to take.",
            ],
            success: "…Rxa2 wins the pawn safely. White's back-rank check is no longer mate.",
            mistake: "The danger is gone. Finish the plan you prepared.",
          },
        ],
        takeaway: "Before every capture, ask what the opponent's strongest reply is. If you do not like the answer, fix it first.",
      },
    ],
  },
  {
    id: "rook-endings",
    track: "ENDGAMES",
    title: "Activate the rook",
    summary: "Rooks belong behind passed pawns and on active files.",
    idea: "In rook endings, activity is often more important than grabbing a pawn. Cut off the enemy king, activate your own king, and place the rook where it can attack from a distance.",
    objectives: [
      "Put a rook behind a passed pawn before pushing it.",
      "Use the rook as a wall to cut off the enemy king.",
      "Choose an active rook over a passive, defending one.",
    ],
    blackFirst: false,
    demo: {
      fen: "6k1/8/8/3P4/8/8/8/R5K1 w - - 0 1",
      orientation: "w",
      intro: "White has a passed pawn on d5 and a rook doing nothing on a1. Watch the rook find its best square before the pawn moves.",
      steps: [
        { uci: "a1d1", note: "Rd1 puts the rook behind the passed pawn. From here it protects every square the pawn will step on." },
        { uci: "g8f7", note: "Black's king hurries toward the pawn." },
        { uci: "d5d6", note: "Now the pawn advances, supported from behind." },
        { uci: "f7e6", note: "The king attacks the pawn but cannot take it: the rook guards d6." },
        { uci: "d6d7", note: "Another step. The rook's reach grows as the pawn advances." },
        { uci: "e6e7", note: "The king tries to cover the queening square." },
        { uci: "d7d8q", note: "The pawn promotes under the rook's protection. The rook never had to leave d1." },
      ],
      outro: "Rooks belong behind passed pawns: the further the pawn goes, the more the rook does.",
    },
    exercises: [
      {
        id: "rook-endings/behind",
        title: "Rook behind the passed pawn",
        fen: "r5k1/8/8/8/3p4/8/8/6K1 b - - 0 1",
        orientation: "b",
        goal: "You are Black with a passed pawn on d4. Activate the rook before the pawn moves.",
        steps: [
          {
            actor: "player",
            accept: ["a8d8"],
            prompt: "Place the rook where it supports every future step of the d-pawn.",
            hints: [
              "Rooks belong behind passed pawns.",
              "Your pawn is on the d-file. Put the rook on the same file, behind it, on d8.",
            ],
            success: "…Rd8 gets behind the passed pawn. Every push is now protected.",
            mistake: "The rook is still not supporting the pawn from behind.",
            responses: {
              d4d3: "…d3 pushes first and leaves the rook doing nothing on a8. Without support, White's king walks over and wins the pawn. Improve the rook, then push.",
              "piece:k": "King activity matters in endings, but your rook is still doing nothing. Improve the rook first.",
              "piece:r": "The rook moved, but it is not behind the d-pawn. Find the square on the d-file.",
            },
          },
          { actor: "opponent", uci: "g1f2", note: "White's king heads for the pawn." },
          {
            actor: "player",
            accept: ["d4d3"],
            prompt: "The rook is in place. Now advance the passed pawn.",
            hints: [
              "The pawn is protected from behind, so it can step forward safely.",
              "Push the d-pawn one square.",
            ],
            success: "…d3. If White's king attacks the pawn, the rook on d8 defends it.",
            mistake: "The rook is ready. Use the pawn it supports.",
            responses: {
              "piece:r": "The rook is already on its best square, behind the pawn. Use this move to advance the pawn.",
            },
          },
        ],
        takeaway: "Rook first, pawn second: a passed pawn with a rook behind it is very hard to stop.",
      },
      {
        id: "rook-endings/cut-off",
        title: "Cut the king off",
        fen: "8/8/5k2/8/1P6/8/2K5/R7 w - - 0 1",
        orientation: "w",
        goal: "You are White. Black's king wants to cross the board and stop your b-pawn. Build a wall with the rook.",
        steps: [
          {
            actor: "player",
            accept: ["a1e1"],
            prompt: "Use the rook to take an entire file away from Black's king.",
            hints: [
              "The king is on the f-file and has to cross the e-file to reach your pawn.",
              "A rook on e1 controls every square of the e-file.",
            ],
            success: "Re1 builds the wall. Black's king cannot cross the e-file, so it cannot reach your pawn.",
            mistake: "Black's king can still walk toward your pawn.",
            responses: {
              a1f1: "Rf1+ is a check, but it pushes the king onto the e-file — exactly where it wants to go. Here restriction is stronger than a check.",
              a1d1: "Rd1 also builds a wall, but one file closer to your pawn than necessary. Take the e-file and keep the king as far away as possible.",
              b4b5: "b5 advances, but Black's king simply walks across to stop the pawn. Cut the king off first.",
              "piece:k": "Your king will help later. First stop Black's king from crossing.",
              "piece:r": "That rook move leaves the e-file open for Black's king.",
            },
          },
          { actor: "opponent", uci: "f6f5", note: "Black's king can only wait on the far side of the wall." },
          {
            actor: "player",
            accept: ["b4b5"],
            prompt: "The wall holds. Advance the passed pawn.",
            hints: [
              "Black's king cannot cross the e-file, so nothing stops the pawn.",
              "Push the b-pawn.",
            ],
            success: "b5. The pawn advances while the rook keeps Black's king cut off.",
            mistake: "The king is cut off. Use the time to advance the pawn.",
            responses: {
              "piece:r": "The rook is already doing its job on the e-file. Use this move to advance the pawn.",
            },
          },
        ],
        takeaway: "A rook can win an ending just by restricting the enemy king. Look for a wall before you look for a check.",
      },
      {
        id: "rook-endings/board-check",
        title: "Board check: active or defending?",
        fen: "3r2k1/pp3pp1/7p/8/8/8/PPP2PPP/R5K1 b - - 0 1",
        orientation: "b",
        goal: "Is your rook active, or is it only defending? Send it where it attacks.",
        steps: [
          {
            actor: "player",
            accept: ["d8d2"],
            prompt: "Move the rook to the rank where White's pawns stand.",
            hints: [
              "An active rook attacks something. Which rank holds White's pawns?",
              "The d-file is open all the way down. Go to d2 and attack the c2 pawn.",
            ],
            success: "…Rd2 puts the rook on the rank where White's pawns live and attacks c2.",
            mistake: "The rook is still not attacking anything.",
            responses: {
              "piece:r": "The rook moved, but from there it attacks nothing. Go down the open d-file to White's pawns.",
              "piece:k": "The king can come later. Your rook can become active in one move.",
              "piece:p": "Pawn moves can wait. Activate the rook while the d-file is open.",
            },
          },
          { actor: "opponent", uci: "a1c1", note: "White's rook has to defend c2. Your rook is active; White's is only defending." },
        ],
        takeaway: "Ask of every rook: is it attacking, or merely defending? Activity is often worth more than a pawn.",
      },
    ],
  },
];

export function tutorialLessonById(id: string, lessons: readonly TutorialLesson[] = TUTORIAL_LESSONS) {
  return lessons.find((lesson) => lesson.id === id) ?? null;
}
