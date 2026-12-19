import {
  BOARD_SIZE,
  COL_LETTERS,
  applyMove,
  createEmptyBoard,
  getLegalMovesForPiece,
  isKingInCheck,
  oppositeColor,
} from './saikumathon.ts';
import type { BoardGrid, PieceColor, PieceType } from './saikumathon.ts';
import type { DailyChallenge } from './curriculum.ts';

export type ChallengeCategory =
  | 'mate_dog'
  | 'mate_knight'
  | 'mate_heavy'
  | 'fork'
  | 'capture'
  | 'surge_promo';

export type CategorizedDailyChallenge = DailyChallenge & {
  category?: ChallengeCategory;
  indexNumber?: number;
};

type SetupPiece = { r: number; c: number; type: PieceType; color: PieceColor };

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sqLabel(r: number, c: number): string {
  return `${COL_LETTERS[c]}${10 - r}`;
}

function inBounds(r: number, c: number): boolean {
  return r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE;
}

function buildGrid(setup: SetupPiece[]): BoardGrid {
  const board = createEmptyBoard();
  for (const p of setup) {
    if (inBounds(p.r, p.c)) {
      board[p.r][p.c] = { type: p.type, color: p.color };
    }
  }
  return board;
}

function makeState(setup: SetupPiece[], playerColor: PieceColor) {
  return {
    board: buildGrid(setup),
    currentPlayer: playerColor,
    captured: { blanca: [] as PieceType[], negra: [] as PieceType[] },
    kingMoved: { blanca: true, negra: true },
    rookMoved: { blanca: true, negra: true },
    history: [],
    status: 'playing' as const,
    winner: null as PieceColor | null,
  };
}

function transformCoord(
  r: number,
  c: number,
  flipH: boolean,
  flipV: boolean
): { r: number; c: number } {
  return {
    r: flipV ? BOARD_SIZE - 1 - r : r,
    c: flipH ? BOARD_SIZE - 1 - c : c,
  };
}

function isSquareEmpty(setup: SetupPiece[], r: number, c: number): boolean {
  return inBounds(r, c) && !setup.some((p) => p.r === r && p.c === c);
}

function boardSignature(setup: SetupPiece[], playerColor: PieceColor): string {
  return `${playerColor}|${setup
    .map((p) => `${p.color[0]}${p.type[0]}${p.r}${p.c}`)
    .sort()
    .join(',')}`;
}

function addDecoys(
  base: SetupPiece[],
  playerColor: PieceColor,
  rng: () => number,
  desiredCount: number,
  keepClearCoords: Array<{ r: number; c: number }> = []
): SetupPiece[] {
  const opp = oppositeColor(playerColor);
  const pool: PieceType[] = ['peon', 'peon', 'caballo', 'alfil', 'perro', 'torre'];
  const next = [...base];
  let attempts = 0;

  while (next.length - base.length < desiredCount && attempts < 45) {
    attempts++;
    const r = Math.floor(rng() * BOARD_SIZE);
    const c = Math.floor(rng() * BOARD_SIZE);
    if (!isSquareEmpty(next, r, c)) continue;
    if (keepClearCoords.some((k) => k.r === r && k.c === c)) continue;

    // Keep decoys away from enemy king box and own king box so motifs stay clean
    const oppKing = next.find((p) => p.type === 'rey' && p.color === opp);
    if (oppKing && Math.max(Math.abs(oppKing.r - r), Math.abs(oppKing.c - c)) <= 2) continue;
    const myKing = next.find((p) => p.type === 'rey' && p.color === playerColor);
    if (myKing && Math.max(Math.abs(myKing.r - r), Math.abs(myKing.c - c)) <= 1) continue;

    const type = pool[Math.floor(rng() * pool.length)];
    if (type === 'peon' && (r <= 1 || r >= 8)) continue;
    const color: PieceColor = rng() < 0.5 ? opp : playerColor;
    const candidate = [...next, { r, c, type, color }];
    const testState = makeState(candidate, playerColor);
    if (isKingInCheck(playerColor, testState.board) || isKingInCheck(opp, testState.board)) {
      continue;
    }
    next.push({ r, c, type, color });
  }

  return next;
}

function findMatchingMateMoves(
  setup: SetupPiece[],
  playerColor: PieceColor
): Array<{ fromRow: number; fromCol: number; toRow: number; toCol: number }> {
  const state = makeState(setup, playerColor);
  const mates: Array<{ fromRow: number; fromCol: number; toRow: number; toCol: number }> = [];
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const p = state.board[r][c];
      if (!p || p.color !== playerColor) continue;
      const legal = getLegalMovesForPiece(r, c, state);
      for (const m of legal) {
        const res = applyMove(state, r, c, m.row, m.col);
        if (res.valid && res.nextState.status === 'checkmate') {
          mates.push({ fromRow: r, fromCol: c, toRow: m.row, toCol: m.col });
        }
      }
    }
  }
  return mates;
}

function pathSquares(r1: number, c1: number, r2: number, c2: number): Array<{ r: number; c: number }> {
  const dr = Math.sign(r2 - r1);
  const dc = Math.sign(c2 - c1);
  const out: Array<{ r: number; c: number }> = [];
  let r = r1;
  let c = c1;
  while (r !== r2 || c !== c2) {
    out.push({ r, c });
    if (r !== r2) r += dr;
    if (c !== c2) c += dc;
  }
  out.push({ r: r2, c: c2 });
  return out;
}

function buildDogMate(num: number, rng: () => number): CategorizedDailyChallenge | null {
  const flipH = rng() < 0.5;
  const flipV = rng() < 0.5;
  const playerColor: PieceColor = flipV ? 'negra' : 'blanca';
  const opp = oppositeColor(playerColor);
  const variant = num % 3;

  let raw: SetupPiece[];
  let fromR = 3;
  let fromC = 1;
  let toR = 1;
  let toC = 1;
  const keepClear: Array<{ r: number; c: number }> = [];

  if (variant === 0) {
    const supRow = 4 + Math.floor(rng() * 5);
    const supType: PieceType = rng() < 0.5 ? 'torre' : 'dama';
    raw = [
      { r: 9, c: 4 + Math.floor(rng() * 5), type: 'rey', color: playerColor },
      { r: 0, c: 0, type: 'rey', color: opp },
      { r: 1, c: 2, type: 'peon', color: opp },
      { r: 3, c: 1, type: 'perro', color: playerColor },
      { r: supRow, c: 1, type: supType, color: playerColor },
    ];
    fromR = 3;
    fromC = 1;
    toR = 1;
    toC = 1;
    keepClear.push(...pathSquares(supRow, 1, 1, 1));
  } else if (variant === 1) {
    const kCol = 2 + Math.floor(rng() * 6);
    const supRow = 5 + Math.floor(rng() * 4);
    const blocker: PieceType = rng() < 0.5 ? 'torre' : 'caballo';
    raw = [
      { r: 9, c: (kCol + 4) % 9, type: 'rey', color: playerColor },
      { r: 0, c: kCol, type: 'rey', color: opp },
      { r: 0, c: kCol - 1, type: blocker, color: opp },
      { r: 0, c: kCol + 1, type: 'torre', color: opp },
      { r: 3, c: kCol, type: 'perro', color: playerColor },
      { r: supRow, c: kCol, type: 'dama', color: playerColor },
    ];
    fromR = 3;
    fromC = kCol;
    toR = 1;
    toC = kCol;
    keepClear.push(...pathSquares(supRow, kCol, 1, kCol));
  } else {
    const kRow = 2 + Math.floor(rng() * 5);
    const supCol = 5 + Math.floor(rng() * 4);
    raw = [
      { r: 9, c: 7, type: 'rey', color: playerColor },
      { r: kRow, c: 0, type: 'rey', color: opp },
      { r: kRow - 1, c: 0, type: 'torre', color: opp },
      { r: kRow + 1, c: 0, type: 'torre', color: opp },
      { r: kRow, c: 3, type: 'perro', color: playerColor },
      { r: kRow, c: supCol, type: 'dama', color: playerColor },
    ];
    fromR = kRow;
    fromC = 3;
    toR = kRow;
    toC = 1;
    keepClear.push(...pathSquares(kRow, supCol, kRow, 1));
  }

  const transformed = raw.map((p) => ({ ...p, ...transformCoord(p.r, p.c, flipH, flipV) }));
  const tClear = keepClear.map((k) => transformCoord(k.r, k.c, flipH, flipV));
  const f = transformCoord(fromR, fromC, flipH, flipV);
  const t = transformCoord(toR, toC, flipH, flipV);
  const withDecoys = addDecoys(transformed, playerColor, rng, 3 + (num % 4), tClear);

  const state = makeState(withDecoys, playerColor);
  if (isKingInCheck(playerColor, state.board) || isKingInCheck(opp, state.board)) return null;
  const checkRes = applyMove(state, f.r, f.c, t.r, t.c);
  if (!checkRes.valid || checkRes.nextState.status !== 'checkmate') return null;

  const solutions = findMatchingMateMoves(withDecoys, playerColor);
  if (solutions.length === 0) return null;

  return {
    id: `dc-gen-${String(num).padStart(4, '0')}`,
    category: 'mate_dog',
    title: {
      es: `Mate del Guardián #${num}`,
      en: `Guardian Mate #${num}`,
    },
    prompt: {
      es: 'Encuentra el jaque mate en 1 jugada aprovechando el alcance del Perro Guardián.',
      en: 'Find checkmate in 1 move using the reach of the Guardian Dog.',
    },
    hint: {
      es: `Mueve de ${sqLabel(solutions[0].fromRow, solutions[0].fromCol)} hacia ${sqLabel(solutions[0].toRow, solutions[0].toCol)}.`,
      en: `Move from ${sqLabel(solutions[0].fromRow, solutions[0].fromCol)} to ${sqLabel(solutions[0].toRow, solutions[0].toCol)}.`,
    },
    difficulty: { es: 'Experto · Mate en 1', en: 'Expert · Mate in 1' },
    coinsReward: 90,
    xpReward: 75,
    playerColor,
    setup: withDecoys,
    solutions,
  };
}

function buildKnightMate(num: number, rng: () => number): CategorizedDailyChallenge | null {
  const flipH = rng() < 0.5;
  const flipV = rng() < 0.5;
  const playerColor: PieceColor = flipV ? 'negra' : 'blanca';
  const opp = oppositeColor(playerColor);

  // Box king in corner with pieces that CANNOT capture diagonally onto (2,2)
  const b1: PieceType = rng() < 0.5 ? 'torre' : 'caballo';
  const b2: PieceType = rng() < 0.5 ? 'torre' : 'caballo';
  const raw: SetupPiece[] = [
    { r: 9, c: 4 + Math.floor(rng() * 5), type: 'rey', color: playerColor },
    { r: 0, c: 0, type: 'rey', color: opp },
    { r: 0, c: 1, type: b1, color: opp },
    { r: 1, c: 0, type: b2, color: opp },
    { r: 1, c: 1, type: 'torre', color: opp },
    { r: 4, c: 4, type: 'caballo', color: playerColor },
  ];

  // Add piece on (3,3) so knight leaps right over it!
  if (rng() < 0.75) {
    const leapOver: PieceType = rng() < 0.5 ? 'peon' : 'alfil';
    raw.push({ r: 3, c: 3, type: leapOver, color: opp });
  }

  const transformed = raw.map((p) => ({ ...p, ...transformCoord(p.r, p.c, flipH, flipV) }));
  const f = transformCoord(4, 4, flipH, flipV);
  const t = transformCoord(2, 2, flipH, flipV);
  const withDecoys = addDecoys(transformed, playerColor, rng, 3 + (num % 4), [t]);

  const state = makeState(withDecoys, playerColor);
  if (isKingInCheck(playerColor, state.board) || isKingInCheck(opp, state.board)) return null;
  const checkRes = applyMove(state, f.r, f.c, t.r, t.c);
  if (!checkRes.valid || checkRes.nextState.status !== 'checkmate') return null;

  const solutions = findMatchingMateMoves(withDecoys, playerColor);
  if (solutions.length === 0) return null;

  return {
    id: `dc-gen-${String(num).padStart(4, '0')}`,
    category: 'mate_knight',
    title: {
      es: `Salto Mortal #${num}`,
      en: `Fatal Leap #${num}`,
    },
    prompt: {
      es: 'El caballo salta en diagonal (±2, ±2) sobre las piezas. Halla el jaque mate en 1.',
      en: 'The knight leaps diagonally (±2, ±2) over pieces. Find checkmate in 1.',
    },
    hint: {
      es: `Salta con el caballo desde ${sqLabel(solutions[0].fromRow, solutions[0].fromCol)} hasta ${sqLabel(solutions[0].toRow, solutions[0].toCol)}.`,
      en: `Leap the knight from ${sqLabel(solutions[0].fromRow, solutions[0].fromCol)} to ${sqLabel(solutions[0].toRow, solutions[0].toCol)}.`,
    },
    difficulty: { es: 'Maestro · Caballo ±2,±2', en: 'Master · Knight ±2,±2' },
    coinsReward: 95,
    xpReward: 80,
    playerColor,
    setup: withDecoys,
    solutions,
  };
}

function buildHeavyMate(num: number, rng: () => number): CategorizedDailyChallenge | null {
  const flipH = rng() < 0.5;
  const flipV = rng() < 0.5;
  const playerColor: PieceColor = flipV ? 'negra' : 'blanca';
  const opp = oppositeColor(playerColor);
  const mode = num % 3;

  let raw: SetupPiece[];
  let fromR = 0;
  let fromC = 0;
  let toR = 0;
  let toC = 0;
  const keepClear: Array<{ r: number; c: number }> = [];

  if (mode === 0) {
    // Back-rank mate with pawn shield
    const kCol = 2 + Math.floor(rng() * 6);
    const rookCol = rng() < 0.5 ? 0 : 9;
    const rookStartRow = 4 + Math.floor(rng() * 5);
    const heavy: PieceType = rng() < 0.5 ? 'torre' : 'dama';
    raw = [
      { r: 9, c: (kCol + 4) % 9, type: 'rey', color: playerColor },
      { r: 0, c: kCol, type: 'rey', color: opp },
      { r: 1, c: kCol - 1, type: 'peon', color: opp },
      { r: 1, c: kCol, type: 'peon', color: opp },
      { r: 1, c: kCol + 1, type: 'peon', color: opp },
      { r: rookStartRow, c: rookCol, type: heavy, color: playerColor },
    ];
    fromR = rookStartRow;
    fromC = rookCol;
    toR = 0;
    toC = rookCol;
    keepClear.push(...pathSquares(fromR, fromC, 0, kCol));
  } else if (mode === 1) {
    // Supported Queen kiss mate on edge rank
    const kCol = 2 + Math.floor(rng() * 6);
    const supRow = 4 + Math.floor(rng() * 4);
    raw = [
      { r: 9, c: 0, type: 'rey', color: playerColor },
      { r: 0, c: kCol, type: 'rey', color: opp },
      { r: supRow, c: kCol, type: 'torre', color: playerColor },
      { r: 3, c: kCol + 2, type: 'dama', color: playerColor },
    ];
    fromR = 3;
    fromC = kCol + 2;
    toR = 1;
    toC = kCol;
    keepClear.push(...pathSquares(fromR, fromC, toR, toC));
    keepClear.push(...pathSquares(supRow, kCol, 1, kCol));
  } else {
    // Double rook ladder mate on file 0
    const kRow = 1 + Math.floor(rng() * 6);
    const startR = kRow <= 4 ? kRow + 3 : kRow - 3;
    raw = [
      { r: 9, c: 8, type: 'rey', color: playerColor },
      { r: kRow, c: 0, type: 'rey', color: opp },
      { r: 8, c: 1, type: 'torre', color: playerColor },
      { r: startR, c: 5, type: 'torre', color: playerColor },
    ];
    fromR = startR;
    fromC = 5;
    toR = startR;
    toC = 0;
    keepClear.push(...pathSquares(8, 1, 0, 1));
    keepClear.push(...pathSquares(startR, 5, startR, 0));
    keepClear.push(...pathSquares(startR, 0, kRow, 0));
  }

  const transformed = raw.map((p) => ({ ...p, ...transformCoord(p.r, p.c, flipH, flipV) }));
  const tClear = keepClear.map((k) => transformCoord(k.r, k.c, flipH, flipV));
  const f = transformCoord(fromR, fromC, flipH, flipV);
  const t = transformCoord(toR, toC, flipH, flipV);
  const withDecoys = addDecoys(transformed, playerColor, rng, 3 + (num % 4), tClear);

  const state = makeState(withDecoys, playerColor);
  if (isKingInCheck(playerColor, state.board) || isKingInCheck(opp, state.board)) return null;
  const checkRes = applyMove(state, f.r, f.c, t.r, t.c);
  if (!checkRes.valid || checkRes.nextState.status !== 'checkmate') return null;

  const solutions = findMatchingMateMoves(withDecoys, playerColor);
  if (solutions.length === 0) return null;

  return {
    id: `dc-gen-${String(num).padStart(4, '0')}`,
    category: 'mate_heavy',
    title: {
      es: `Red de Jaque Mate #${num}`,
      en: `Checkmate Net #${num}`,
    },
    prompt: {
      es: 'Posición crítica de torneo: descubre el único remate que cierra todas las salidas del rey.',
      en: 'Critical tournament position: uncover the mating blow that seals every escape square.',
    },
    hint: {
      es: `Juega de ${sqLabel(solutions[0].fromRow, solutions[0].fromCol)} a ${sqLabel(solutions[0].toRow, solutions[0].toCol)}.`,
      en: `Play from ${sqLabel(solutions[0].fromRow, solutions[0].fromCol)} to ${sqLabel(solutions[0].toRow, solutions[0].toCol)}.`,
    },
    difficulty: { es: 'Gran Maestro · Mate en 1', en: 'Grandmaster · Mate in 1' },
    coinsReward: 85,
    xpReward: 70,
    playerColor,
    setup: withDecoys,
    solutions,
  };
}

function buildFork(num: number, rng: () => number): CategorizedDailyChallenge | null {
  const flipH = rng() < 0.5;
  const flipV = rng() < 0.5;
  const playerColor: PieceColor = flipV ? 'negra' : 'blanca';
  const opp = oppositeColor(playerColor);
  const useDog = num % 2 === 1;

  const cr = 3 + Math.floor(rng() * 3);
  const cc = 3 + Math.floor(rng() * 4);
  const targetPiece: PieceType = rng() < 0.65 ? 'dama' : 'torre';

  let raw: SetupPiece[];
  const fromR = cr + 2;
  const fromC = cc - 2;
  const toR = cr;
  const toC = cc;
  const keepClear: Array<{ r: number; c: number }> = [{ r: toR, c: toC }];

  if (!useDog) {
    raw = [
      { r: 9, c: (cc + 3) % 9, type: 'rey', color: playerColor },
      { r: cr - 2, c: cc - 2, type: 'rey', color: opp },
      { r: cr - 2, c: cc + 2, type: targetPiece, color: opp },
      { r: fromR, c: fromC, type: 'caballo', color: playerColor },
    ];
  } else {
    raw = [
      { r: 9, c: (cc + 3) % 9, type: 'rey', color: playerColor },
      { r: cr - 2, c: cc, type: 'rey', color: opp },
      { r: cr, c: cc + 2, type: targetPiece, color: opp },
      { r: fromR, c: fromC, type: 'perro', color: playerColor },
    ];
    keepClear.push(
      { r: cr + 1, c: cc - 1 },
      { r: cr - 1, c: cc },
      { r: cr, c: cc + 1 }
    );
  }

  const transformed = raw.map((p) => ({ ...p, ...transformCoord(p.r, p.c, flipH, flipV) }));
  const tClear = keepClear.map((k) => transformCoord(k.r, k.c, flipH, flipV));
  const f = transformCoord(fromR, fromC, flipH, flipV);
  const t = transformCoord(toR, toC, flipH, flipV);
  const withDecoys = addDecoys(transformed, playerColor, rng, 3 + (num % 4), tClear);

  const state = makeState(withDecoys, playerColor);
  if (isKingInCheck(playerColor, state.board) || isKingInCheck(opp, state.board)) return null;
  const res = applyMove(state, f.r, f.c, t.r, t.c);
  if (!res.valid || !res.isCheck) return null;

  const threats = getLegalMovesForPiece(t.r, t.c, {
    board: res.nextState.board,
    kingMoved: res.nextState.kingMoved,
    rookMoved: res.nextState.rookMoved,
  });
  const forksMajor = threats.some((m) => {
    const p = res.nextState.board[m.row][m.col];
    return p && p.color === opp && (p.type === 'dama' || p.type === 'torre');
  });
  if (!forksMajor) return null;

  return {
    id: `dc-gen-${String(num).padStart(4, '0')}`,
    category: 'fork',
    title: {
      es: `Horquilla Suprema #${num}`,
      en: `Supreme Fork #${num}`,
    },
    prompt: {
      es: useDog
        ? 'Desplaza el Perro Guardián para dar jaque y atacar a la vez una pieza mayor.'
        : 'Salta con tu caballo en diagonal para dar jaque al rey y capturar material decisivo.',
      en: useDog
        ? 'Move the Guardian Dog to check the king and fork a major piece.'
        : 'Leap diagonally with your knight to check the king and fork major material.',
    },
    hint: {
      es: `Lleva tu pieza de ${sqLabel(f.r, f.c)} a ${sqLabel(t.r, t.c)}.`,
      en: `Move your piece from ${sqLabel(f.r, f.c)} to ${sqLabel(t.r, t.c)}.`,
    },
    difficulty: { es: 'Experto · Doble ataque', en: 'Expert · Double Attack' },
    coinsReward: 90,
    xpReward: 75,
    playerColor,
    setup: withDecoys,
    solutions: [{ fromRow: f.r, fromCol: f.c, toRow: t.r, toCol: t.c }],
  };
}

function buildCaptureTactic(num: number, rng: () => number): CategorizedDailyChallenge | null {
  const flipH = rng() < 0.5;
  const flipV = rng() < 0.5;
  const playerColor: PieceColor = flipV ? 'negra' : 'blanca';
  const opp = oppositeColor(playerColor);

  const attackerType: PieceType = (['caballo', 'perro', 'alfil', 'torre'] as PieceType[])[num % 4];
  const victimType: PieceType = rng() < 0.65 ? 'dama' : 'torre';
  const targetR = 2 + Math.floor(rng() * 5);
  const targetC = 3 + Math.floor(rng() * 4);

  let fromR = targetR;
  let fromC = targetC;
  if (attackerType === 'caballo') {
    fromR = targetR + 2;
    fromC = targetC - 2;
  } else if (attackerType === 'perro') {
    fromR = targetR + 2;
    fromC = targetC;
  } else if (attackerType === 'alfil') {
    fromR = targetR + 3;
    fromC = targetC + 3;
  } else {
    fromR = targetR;
    fromC = targetC - 3;
  }

  if (!inBounds(fromR, fromC)) return null;

  const raw: SetupPiece[] = [
    { r: 9, c: (targetC + 3) % 9, type: 'rey', color: playerColor },
    { r: 0, c: (targetC + 4) % 9, type: 'rey', color: opp },
    { r: targetR, c: targetC, type: victimType, color: opp },
    { r: fromR, c: fromC, type: attackerType, color: playerColor },
  ];

  const keepClear =
    attackerType === 'caballo' ? [{ r: targetR, c: targetC }] : pathSquares(fromR, fromC, targetR, targetC);

  if (attackerType === 'caballo' && inBounds(targetR + 1, targetC - 1)) {
    raw.push({ r: targetR + 1, c: targetC - 1, type: 'peon', color: opp });
  }

  const transformed = raw.map((p) => ({ ...p, ...transformCoord(p.r, p.c, flipH, flipV) }));
  const tClear = keepClear.map((k) => transformCoord(k.r, k.c, flipH, flipV));
  const f = transformCoord(fromR, fromC, flipH, flipV);
  const t = transformCoord(targetR, targetC, flipH, flipV);
  const withDecoys = addDecoys(transformed, playerColor, rng, 3 + (num % 4), tClear);

  const state = makeState(withDecoys, playerColor);
  if (isKingInCheck(playerColor, state.board) || isKingInCheck(opp, state.board)) return null;
  const res = applyMove(state, f.r, f.c, t.r, t.c);
  if (!res.valid || !res.wasCapture) return null;

  return {
    id: `dc-gen-${String(num).padStart(4, '0')}`,
    category: 'capture',
    title: {
      es: `Caza Táctica #${num}`,
      en: `Tactical Hunt #${num}`,
    },
    prompt: {
      es: 'Encuentra la captura decisiva escondida en el tablero 10×10.',
      en: 'Find the decisive tactical capture hidden on the 10×10 board.',
    },
    hint: {
      es: `Captura en ${sqLabel(t.r, t.c)} saliendo desde ${sqLabel(f.r, f.c)}.`,
      en: `Capture on ${sqLabel(t.r, t.c)} from ${sqLabel(f.r, f.c)}.`,
    },
    difficulty: { es: 'Difícil · Captura decisiva', en: 'Hard · Decisive Capture' },
    coinsReward: 75,
    xpReward: 65,
    playerColor,
    setup: withDecoys,
    solutions: [{ fromRow: f.r, fromCol: f.c, toRow: t.r, toCol: t.c }],
  };
}

function buildSurgePromo(num: number, rng: () => number): CategorizedDailyChallenge | null {
  const playerColor: PieceColor = rng() < 0.5 ? 'blanca' : 'negra';
  const opp = oppositeColor(playerColor);
  const isBreakthrough = num % 2 === 0;
  const isWhite = playerColor === 'blanca';
  const side = rng() < 0.5 ? 1 : -1;

  const pCol = 2 + Math.floor(rng() * 6);
  let raw: SetupPiece[];
  let fromR: number;
  let fromC: number;
  let toR: number;
  let toC: number;
  let keepClear: Array<{ r: number; c: number }> = [];

  if (isBreakthrough) {
    // Pawn diagonal breakthrough capturing a major piece (or delivering check) on the back rank
    const targetCol = pCol + side;
    if (!inBounds(0, targetCol)) return null;
    fromR = isWhite ? 1 : 8;
    toR = isWhite ? 0 : 9;
    fromC = pCol;
    toC = targetCol;
    const victim: PieceType = rng() < 0.65 ? 'dama' : 'torre';
    const oppKingCol = (pCol + 4) % 10;
    const safeOppKingCol = Math.abs(oppKingCol - targetCol) <= 1 ? (targetCol + 4) % 10 : oppKingCol;
    raw = [
      { r: isWhite ? 9 : 0, c: (pCol + 3) % 9, type: 'rey', color: playerColor },
      { r: isWhite ? 0 : 9, c: safeOppKingCol, type: 'rey', color: opp },
      { r: fromR, c: fromC, type: 'peon', color: playerColor },
      { r: toR, c: toC, type: victim, color: opp },
    ];
    keepClear = [{ r: toR, c: toC }];
    // Add an extra defending rook/bishop file blocker away from the capture square
    const blockerR = isWhite ? 2 : 7;
    if (isSquareEmpty(raw, blockerR, pCol)) {
      raw.push({ r: blockerR, c: pCol, type: 'peon', color: opp });
    }
  } else {
    // Authentic Saikumathon 3-step starting pawn push delivering direct check (optionally forking a major piece)
    const kingCol = pCol + side;
    const forkCol = pCol - side;
    if (!inBounds(0, kingCol) || !inBounds(0, forkCol)) return null;
    fromR = isWhite ? 8 : 1;
    toR = isWhite ? 5 : 4;
    fromC = pCol;
    toC = pCol;
    const attackRow = isWhite ? 4 : 5;
    const safeMyKingCol = Math.abs((pCol + 4) % 9 - pCol) <= 1 ? 0 : (pCol + 4) % 9;
    raw = [
      { r: isWhite ? 9 : 0, c: safeMyKingCol, type: 'rey', color: playerColor },
      { r: attackRow, c: kingCol, type: 'rey', color: opp },
      { r: fromR, c: fromC, type: 'peon', color: playerColor },
      { r: attackRow, c: forkCol, type: rng() < 0.6 ? 'dama' : 'torre', color: opp },
    ];
    keepClear = pathSquares(fromR, fromC, toR, toC);
  }

  const withDecoys = addDecoys(raw, playerColor, rng, 3 + (num % 4), keepClear);
  const state = makeState(withDecoys, playerColor);
  if (isKingInCheck(playerColor, state.board) || isKingInCheck(opp, state.board)) return null;
  const res = applyMove(state, fromR, fromC, toR, toC);
  if (!res.valid) return null;
  if (!isBreakthrough && !res.isCheck) return null;
  if (isBreakthrough && !res.wasCapture) return null;

  return {
    id: `dc-gen-${String(num).padStart(4, '0')}`,
    category: 'surge_promo',
    title: {
      es: isBreakthrough ? `Ruptura en Última Fila #${num}` : `Triple Impulso #${num}`,
      en: isBreakthrough ? `Back-Rank Breakthrough #${num}` : `Triple Surge #${num}`,
    },
    prompt: {
      es: isBreakthrough
        ? 'Rompe la última fila con tu peón capturando la pieza mayor clave.'
        : 'Usa el avance inicial de 3 casillas del peón Saikumathon para dar jaque y atacar otra pieza.',
      en: isBreakthrough
        ? 'Break through the back rank with your pawn by capturing the key major piece.'
        : 'Use the unique 3-square Saikumathon pawn push to deliver check and fork a piece.',
    },
    hint: {
      es: `Mueve tu peón de ${sqLabel(fromR, fromC)} a ${sqLabel(toR, toC)}.`,
      en: `Move your pawn from ${sqLabel(fromR, fromC)} to ${sqLabel(toR, toC)}.`,
    },
    difficulty: {
      es: isBreakthrough ? 'Difícil · Ruptura de peón' : 'Experto · Triple arranque',
      en: isBreakthrough ? 'Hard · Pawn Breakthrough' : 'Expert · Triple Surge',
    },
    coinsReward: 80,
    xpReward: 70,
    playerColor,
    setup: withDecoys,
    solutions: [{ fromRow: fromR, fromCol: fromC, toRow: toR, toCol: toC }],
  };
}

export function generateHardDailyChallenges(targetCount = 996): CategorizedDailyChallenge[] {
  const rng = mulberry32(20261010);
  const out: CategorizedDailyChallenge[] = [];
  const seen = new Set<string>();
  const builders = [
    buildDogMate,
    buildKnightMate,
    buildHeavyMate,
    buildFork,
    buildCaptureTactic,
    buildSurgePromo,
  ];

  let bCursor = 0;
  let guard = 0;
  while (out.length < targetCount && guard < targetCount * 20) {
    guard++;
    const num = out.length + 5;
    const builder = builders[bCursor % builders.length];
    bCursor++;
    const built = builder(num, rng);
    if (!built) continue;
    const sig = boardSignature(built.setup, built.playerColor);
    if (seen.has(sig)) continue;
    seen.add(sig);
    out.push({ ...built, indexNumber: num });
  }

  return out;
}
