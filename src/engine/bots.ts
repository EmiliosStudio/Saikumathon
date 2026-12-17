import {
  BOARD_SIZE,
  PIECE_VALUE,
  applyMove,
  getAllLegalMoves,
  isKingInCheck,
  oppositeColor,
} from './saikumathon.ts';
import type { FullMove, GameState, PieceColor, PieceType } from './saikumathon.ts';

export type BotLevel = 1 | 2 | 3 | 4 | 5;

export interface BotProfile {
  level: BotLevel;
  elo: number;
  name: { es: string; en: string };
  title: { es: string; en: string };
  description: { es: string; en: string };
  avatarPiece: PieceType;
}

export const BOT_PROFILES: BotProfile[] = [
  {
    level: 1,
    elo: 450,
    name: { es: 'Toby el Cachorro', en: 'Toby the Pup' },
    title: { es: 'Nivel 1 · Principiante', en: 'Level 1 · Beginner' },
    description: {
      es: 'Juega jugadas intuitivas y a veces deja piezas sin defensa. Ideal para conocer el tablero 10x10.',
      en: 'Plays intuitive moves and occasionally leaves pieces undefended. Great for learning the 10x10 board.',
    },
    avatarPiece: 'peon',
  },
  {
    level: 2,
    elo: 780,
    name: { es: 'Sabueso Leal', en: 'Loyal Hound' },
    title: { es: 'Nivel 2 · Aficionado', en: 'Level 2 · Amateur' },
    description: {
      es: 'Detecta capturas inmediatas y protege a su rey cuando recibe jaque.',
      en: 'Spots immediate captures and defends its king when placed in check.',
    },
    avatarPiece: 'perro',
  },
  {
    level: 3,
    elo: 1150,
    name: { es: 'Centinela de Bronce', en: 'Bronze Sentinel' },
    title: { es: 'Nivel 3 · Intermedio', en: 'Level 3 · Intermediate' },
    description: {
      es: 'Calcula combinaciones de 2 turnos, domina el centro y castiga errores tácticos.',
      en: 'Calculates 2-turn combinations, contests the center, and punishes tactical slips.',
    },
    avatarPiece: 'caballo',
  },
  {
    level: 4,
    elo: 1520,
    name: { es: 'Estratega Imperial', en: 'Imperial Strategist' },
    title: { es: 'Nivel 4 · Avanzado', en: 'Level 4 · Advanced' },
    description: {
      es: 'Evalúa estructura de peones veloces, coordinación del perro guardián y seguridad del rey.',
      en: 'Evaluates fast pawn structure, guardian dog coordination, and king safety.',
    },
    avatarPiece: 'alfil',
  },
  {
    level: 5,
    elo: 1950,
    name: { es: 'Gran Saikuma', en: 'Grand Saikuma' },
    title: { es: 'Nivel 5 · Maestro 10x10', en: 'Level 5 · 10x10 Master' },
    description: {
      es: 'Búsqueda táctica profunda con poda alfa-beta y presión constante en todo el tablero.',
      en: 'Deep tactical alpha-beta search with relentless pressure across the entire board.',
    },
    avatarPiece: 'dama',
  },
];

const CENTER_WEIGHT = (r: number, c: number): number => {
  const dr = Math.abs(r - 4.5);
  const dc = Math.abs(c - 4.5);
  return Math.max(0, 5 - (dr + dc) * 0.65);
};

function evaluateBoard(state: GameState, perspective: PieceColor): number {
  if (state.status === 'checkmate') {
    return state.winner === perspective ? 100000 : -100000;
  }
  if (state.status === 'stalemate') {
    return 0;
  }

  let score = 0;
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const p = state.board[r][c];
      if (!p) continue;
      const base = (PIECE_VALUE[p.type] || 1) * 100;
      let pos = 0;
      if (p.type === 'peon') {
        const advancement = p.color === 'blanca' ? 8 - r : r - 1;
        pos = advancement * 9 + CENTER_WEIGHT(r, c) * 2;
      } else if (p.type === 'perro' || p.type === 'caballo' || p.type === 'alfil') {
        pos = CENTER_WEIGHT(r, c) * 6;
      } else if (p.type === 'dama') {
        pos = CENTER_WEIGHT(r, c) * 3;
      } else if (p.type === 'torre') {
        pos = (c >= 2 && c <= 7 ? 8 : 0);
      } else if (p.type === 'rey') {
        const homeRow = p.color === 'blanca' ? 9 : 0;
        pos = r === homeRow && c <= 2 ? 18 : -CENTER_WEIGHT(r, c) * 4;
      }
      const total = base + pos;
      score += p.color === perspective ? total : -total;
    }
  }

  if (isKingInCheck(oppositeColor(perspective), state.board)) {
    score += 35;
  }
  if (isKingInCheck(perspective, state.board)) {
    score -= 35;
  }

  return score;
}

function orderMoves(state: GameState, moves: FullMove[]): FullMove[] {
  return [...moves].sort((a, b) => {
    const scoreMove = (m: FullMove): number => {
      let s = 0;
      if (m.isCastling) s += 45;
      const target = state.board[m.toRow][m.toCol];
      const mover = state.board[m.fromRow][m.fromCol];
      if (target && mover) {
        s += (PIECE_VALUE[target.type] || 1) * 120 - (PIECE_VALUE[mover.type] || 1) * 10;
      }
      s += CENTER_WEIGHT(m.toRow, m.toCol) * 2;
      return s;
    };
    return scoreMove(b) - scoreMove(a);
  });
}

function alphabeta(
  state: GameState,
  depth: number,
  alpha: number,
  beta: number,
  maximizing: boolean,
  perspective: PieceColor,
  nodeBudget: { count: number; max: number }
): number {
  nodeBudget.count++;
  if (depth === 0 || state.status !== 'playing' || nodeBudget.count >= nodeBudget.max) {
    return evaluateBoard(state, perspective);
  }

  const moves = orderMoves(state, getAllLegalMoves(state.currentPlayer, state));
  if (moves.length === 0) {
    return evaluateBoard(state, perspective);
  }

  // Cap branching on 10x10 to stay responsive (<350ms)
  const limitedMoves = depth >= 3 ? moves.slice(0, 14) : moves.slice(0, 20);

  if (maximizing) {
    let value = -Infinity;
    for (const m of limitedMoves) {
      const res = applyMove(state, m.fromRow, m.fromCol, m.toRow, m.toCol);
      if (!res.valid) continue;
      const childScore = alphabeta(res.nextState, depth - 1, alpha, beta, false, perspective, nodeBudget);
      if (childScore > value) value = childScore;
      if (value > alpha) alpha = value;
      if (alpha >= beta) break;
    }
    return value;
  } else {
    let value = Infinity;
    for (const m of limitedMoves) {
      const res = applyMove(state, m.fromRow, m.fromCol, m.toRow, m.toCol);
      if (!res.valid) continue;
      const childScore = alphabeta(res.nextState, depth - 1, alpha, beta, true, perspective, nodeBudget);
      if (childScore < value) value = childScore;
      if (value < beta) beta = value;
      if (alpha >= beta) break;
    }
    return value;
  }
}

export function chooseBotMove(state: GameState, level: BotLevel): FullMove | null {
  const color = state.currentPlayer;
  const legal = getAllLegalMoves(color, state);
  if (legal.length === 0) return null;

  if (level === 1) {
    // Nivel 1: Mayormente aleatorio con ligera preferencia por capturas obvias
    const captures = legal.filter((m) => m.isCapture);
    if (captures.length > 0 && Math.random() < 0.45) {
      return captures[Math.floor(Math.random() * captures.length)];
    }
    return legal[Math.floor(Math.random() * legal.length)];
  }

  if (level === 2) {
    // Nivel 2: Evaluación 1-ply con algo de ruido humano
    const scored = legal.map((m) => {
      const res = applyMove(state, m.fromRow, m.fromCol, m.toRow, m.toCol);
      const val = evaluateBoard(res.nextState, color) + (Math.random() * 45 - 22);
      return { m, val };
    });
    scored.sort((a, b) => b.val - a.val);
    const pool = scored.slice(0, Math.min(3, scored.length));
    return pool[Math.floor(Math.random() * pool.length)].m;
  }

  const depth = level === 3 ? 2 : 3;
  const maxNodes = level === 3 ? 320 : level === 4 ? 750 : 1400;
  const ordered = orderMoves(state, legal);
  const candidatePool = level === 3 ? ordered.slice(0, 18) : ordered.slice(0, 22);
  const budget = { count: 0, max: maxNodes };

  let bestMove = candidatePool[0];
  let bestScore = -Infinity;

  for (const m of candidatePool) {
    const res = applyMove(state, m.fromRow, m.fromCol, m.toRow, m.toCol);
    if (!res.valid) continue;
    if (res.nextState.status === 'checkmate') {
      return m;
    }
    const score = alphabeta(
      res.nextState,
      depth - 1,
      -Infinity,
      Infinity,
      false,
      color,
      budget
    );
    const jitter = level === 3 ? Math.random() * 14 : level === 4 ? Math.random() * 4 : 0;
    if (score + jitter > bestScore) {
      bestScore = score + jitter;
      bestMove = m;
    }
  }

  return bestMove;
}
