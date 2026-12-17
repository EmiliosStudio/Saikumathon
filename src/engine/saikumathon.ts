export type PieceColor = 'blanca' | 'negra';
export type PieceType = 'peon' | 'perro' | 'caballo' | 'alfil' | 'torre' | 'dama' | 'rey';

export interface Piece {
  type: PieceType;
  color: PieceColor;
}

export type BoardGrid = (Piece | null)[][];

export interface MoveCandidate {
  row: number;
  col: number;
  isCapture: boolean;
  isCastling?: boolean;
}

export interface FullMove {
  fromRow: number;
  fromCol: number;
  toRow: number;
  toCol: number;
  isCapture: boolean;
  isCastling?: boolean;
}

export interface MoveMeta {
  pieceType: PieceType;
  pieceColor: PieceColor;
  fromRow: number;
  fromCol: number;
  toRow: number;
  toCol: number;
  isCastling: boolean;
  capturedType?: PieceType | null;
}

export interface GameSnapshot {
  board: BoardGrid;
  currentPlayer: PieceColor;
  captured: { blanca: PieceType[]; negra: PieceType[] };
  kingMoved: { blanca: boolean; negra: boolean };
  rookMoved: { blanca: boolean; negra: boolean };
  moveMeta: MoveMeta | null;
}

export interface GameState {
  board: BoardGrid;
  currentPlayer: PieceColor;
  captured: { blanca: PieceType[]; negra: PieceType[] };
  kingMoved: { blanca: boolean; negra: boolean };
  rookMoved: { blanca: boolean; negra: boolean };
  history: GameSnapshot[];
  status: 'playing' | 'checkmate' | 'stalemate';
  winner: PieceColor | null;
}

export const BOARD_SIZE = 10;

export const PIECE_ORDER: PieceType[] = [
  'torre',
  'caballo',
  'perro',
  'alfil',
  'rey',
  'dama',
  'alfil',
  'perro',
  'caballo',
  'torre',
];

export const CAPTURE_ORDER: PieceType[] = [
  'peon',
  'perro',
  'caballo',
  'alfil',
  'torre',
  'dama',
  'rey',
];

export const PIECE_VALUE: Record<PieceType, number> = {
  peon: 1,
  perro: 2,
  caballo: 3,
  alfil: 3,
  torre: 5,
  dama: 9,
  rey: 99,
};

export const COL_LETTERS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'] as const;

export const PIECE_NAMES = {
  es: {
    peon: 'peón',
    caballo: 'caballo',
    alfil: 'alfil',
    torre: 'torre',
    dama: 'dama',
    rey: 'rey',
    perro: 'perro',
  },
  en: {
    peon: 'pawn',
    caballo: 'knight',
    alfil: 'bishop',
    torre: 'rook',
    dama: 'queen',
    rey: 'king',
    perro: 'dog',
  },
} as const;

export function oppositeColor(color: PieceColor): PieceColor {
  return color === 'blanca' ? 'negra' : 'blanca';
}

export function cloneBoard(board: BoardGrid): BoardGrid {
  return board.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
}

export function createEmptyBoard(): BoardGrid {
  return Array.from({ length: BOARD_SIZE }, () => Array<Piece | null>(BOARD_SIZE).fill(null));
}

export function createInitialBoard(): BoardGrid {
  const board = createEmptyBoard();
  for (let c = 0; c < BOARD_SIZE; c++) {
    board[0][c] = { type: PIECE_ORDER[c], color: 'negra' };
    board[1][c] = { type: 'peon', color: 'negra' };
    board[8][c] = { type: 'peon', color: 'blanca' };
    board[9][c] = { type: PIECE_ORDER[c], color: 'blanca' };
  }
  return board;
}

export function createInitialGameState(): GameState {
  return {
    board: createInitialBoard(),
    currentPlayer: 'blanca',
    captured: { blanca: [], negra: [] },
    kingMoved: { blanca: false, negra: false },
    rookMoved: { blanca: false, negra: false },
    history: [],
    status: 'playing',
    winner: null,
  };
}

export function findKing(color: PieceColor, board: BoardGrid): { r: number; c: number } | null {
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const p = board[r][c];
      if (p && p.type === 'rey' && p.color === color) {
        return { r, c };
      }
    }
  }
  return null;
}

export function calculatePseudoMoves(
  row: number,
  col: number,
  type: PieceType,
  color: PieceColor,
  board: BoardGrid,
  options?: {
    isSimulation?: boolean;
    kingMoved?: { blanca: boolean; negra: boolean };
    rookMoved?: { blanca: boolean; negra: boolean };
  }
): MoveCandidate[] {
  const moves: MoveCandidate[] = [];
  const isSimulation = options?.isSimulation ?? false;
  const getAt = (r: number, c: number): Piece | null | 'out' =>
    r < 0 || r >= BOARD_SIZE || c < 0 || c >= BOARD_SIZE ? 'out' : board[r][c];

  if (type === 'peon') {
    const dir = color === 'blanca' ? -1 : 1;
    const filaInicial = color === 'blanca' ? 8 : 1;
    const pasos = row === filaInicial ? 3 : 1;
    for (let i = 1; i <= pasos; i++) {
      const t = getAt(row + dir * i, col);
      if (t === null) {
        moves.push({ row: row + dir * i, col, isCapture: false });
      } else {
        break;
      }
    }
    for (const dc of [-1, 1]) {
      const t = getAt(row + dir, col + dc);
      if (t && t !== 'out' && t.color !== color) {
        moves.push({ row: row + dir, col: col + dc, isCapture: true });
      }
    }
  }

  // En Saikumathon el caballo salta exactamente (±2, ±2) en diagonal
  if (type === 'caballo') {
    for (const [dr, dc] of [
      [2, 2],
      [2, -2],
      [-2, 2],
      [-2, -2],
    ]) {
      const t = getAt(row + dr, col + dc);
      if (t !== 'out' && (t === null || t.color !== color)) {
        moves.push({ row: row + dr, col: col + dc, isCapture: t !== null });
      }
    }
  }

  // El Perro Guardián: 1 o 2 casillas en cualquier dirección sin saltar piezas
  if (type === 'perro') {
    for (const [dr, dc] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ]) {
      const s1 = getAt(row + dr, col + dc);
      if (s1 !== 'out') {
        if (s1 === null || s1.color !== color) {
          moves.push({ row: row + dr, col: col + dc, isCapture: s1 !== null });
        }
        if (s1 === null) {
          const s2 = getAt(row + dr * 2, col + dc * 2);
          if (s2 !== 'out' && (s2 === null || s2.color !== color)) {
            moves.push({ row: row + dr * 2, col: col + dc * 2, isCapture: s2 !== null });
          }
        }
      }
    }
  }

  if (type === 'torre' || type === 'dama') {
    for (const [dr, dc] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      for (let i = 1; i < BOARD_SIZE; i++) {
        const nr = row + dr * i;
        const nc = col + dc * i;
        const t = getAt(nr, nc);
        if (t === 'out') break;
        if (t === null) {
          moves.push({ row: nr, col: nc, isCapture: false });
        } else {
          if (t.color !== color) {
            moves.push({ row: nr, col: nc, isCapture: true });
          }
          break;
        }
      }
    }
  }

  if (type === 'alfil' || type === 'dama') {
    for (const [dr, dc] of [
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ]) {
      for (let i = 1; i < BOARD_SIZE; i++) {
        const nr = row + dr * i;
        const nc = col + dc * i;
        const t = getAt(nr, nc);
        if (t === 'out') break;
        if (t === null) {
          moves.push({ row: nr, col: nc, isCapture: false });
        } else {
          if (t.color !== color) {
            moves.push({ row: nr, col: nc, isCapture: true });
          }
          break;
        }
      }
    }
  }

  if (type === 'rey') {
    for (const [dr, dc] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ]) {
      const t = getAt(row + dr, col + dc);
      if (t !== 'out' && (t === null || t.color !== color)) {
        moves.push({ row: row + dr, col: col + dc, isCapture: t !== null });
      }
    }

    const kingMoved = options?.kingMoved?.[color] ?? true;
    const rookMoved = options?.rookMoved?.[color] ?? true;
    if (!isSimulation && !kingMoved && !rookMoved) {
      const rookRow = color === 'blanca' ? 9 : 0;
      const rook = board[rookRow][0];
      if (row === rookRow && col === 4 && rook && rook.type === 'torre' && rook.color === color) {
        if (!board[rookRow][1] && !board[rookRow][2] && !board[rookRow][3]) {
          moves.push({ row: rookRow, col: 1, isCastling: true, isCapture: false });
        }
      }
    }
  }

  return moves;
}

export function isKingInCheck(color: PieceColor, board: BoardGrid): boolean {
  const kingPos = findKing(color, board);
  if (!kingPos) return false;
  const enemyColor = oppositeColor(color);
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const p = board[r][c];
      if (p && p.color === enemyColor) {
        const moves = calculatePseudoMoves(r, c, p.type, p.color, board, { isSimulation: true });
        if (moves.some((m) => m.row === kingPos.r && m.col === kingPos.c)) {
          return true;
        }
      }
    }
  }
  return false;
}

export function getLegalMovesForPiece(
  row: number,
  col: number,
  state: Pick<GameState, 'board' | 'kingMoved' | 'rookMoved'>
): MoveCandidate[] {
  const piece = state.board[row]?.[col];
  if (!piece) return [];
  const pseudo = calculatePseudoMoves(row, col, piece.type, piece.color, state.board, {
    isSimulation: false,
    kingMoved: state.kingMoved,
    rookMoved: state.rookMoved,
  });

  return pseudo.filter((m) => {
    const virtual = cloneBoard(state.board);
    if (m.isCastling) {
      if (isKingInCheck(piece.color, state.board)) return false;
      const rookRow = piece.color === 'blanca' ? 9 : 0;
      virtual[rookRow][0] = null;
      virtual[rookRow][col] = null;
      virtual[rookRow][1] = { ...piece };
      virtual[rookRow][2] = { type: 'torre', color: piece.color };
      return !isKingInCheck(piece.color, virtual);
    }
    virtual[m.row][m.col] = { ...piece };
    virtual[row][col] = null;
    return !isKingInCheck(piece.color, virtual);
  });
}

export function getAllLegalMoves(
  color: PieceColor,
  state: Pick<GameState, 'board' | 'kingMoved' | 'rookMoved'>
): FullMove[] {
  const all: FullMove[] = [];
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const p = state.board[r][c];
      if (!p || p.color !== color) continue;
      const candidates = getLegalMovesForPiece(r, c, state);
      for (const m of candidates) {
        all.push({
          fromRow: r,
          fromCol: c,
          toRow: m.row,
          toCol: m.col,
          isCapture: m.isCapture,
          isCastling: m.isCastling,
        });
      }
    }
  }
  return all;
}

export function hasLegalMoves(
  color: PieceColor,
  state: Pick<GameState, 'board' | 'kingMoved' | 'rookMoved'>
): boolean {
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const p = state.board[r][c];
      if (!p || p.color !== color) continue;
      if (getLegalMovesForPiece(r, c, state).length > 0) {
        return true;
      }
    }
  }
  return false;
}

export interface ApplyMoveResult {
  valid: boolean;
  nextState: GameState;
  wasCapture: boolean;
  isCheck: boolean;
  isCastling: boolean;
  meta?: MoveMeta;
}

export function applyMove(
  state: GameState,
  fromRow: number,
  fromCol: number,
  toRow: number,
  toCol: number
): ApplyMoveResult {
  if (state.status !== 'playing') {
    return { valid: false, nextState: state, wasCapture: false, isCheck: false, isCastling: false };
  }

  const piece = state.board[fromRow]?.[fromCol];
  if (!piece || piece.color !== state.currentPlayer) {
    return { valid: false, nextState: state, wasCapture: false, isCheck: false, isCastling: false };
  }

  const legal = getLegalMovesForPiece(fromRow, fromCol, state);
  const chosen = legal.find((m) => m.row === toRow && m.col === toCol);
  if (!chosen) {
    return { valid: false, nextState: state, wasCapture: false, isCheck: false, isCastling: false };
  }

  const nextBoard = cloneBoard(state.board);
  const nextCaptured = {
    blanca: [...state.captured.blanca],
    negra: [...state.captured.negra],
  };
  const nextKingMoved = { ...state.kingMoved };
  const nextRookMoved = { ...state.rookMoved };

  const capturedPiece = nextBoard[toRow][toCol];
  const isCastling = Boolean(chosen.isCastling);

  const meta: MoveMeta = {
    pieceType: piece.type,
    pieceColor: piece.color,
    fromRow,
    fromCol,
    toRow,
    toCol,
    isCastling,
    capturedType: !isCastling && capturedPiece ? capturedPiece.type : null,
  };

  const snapshotBefore: GameSnapshot = {
    board: cloneBoard(state.board),
    currentPlayer: state.currentPlayer,
    captured: {
      blanca: [...state.captured.blanca],
      negra: [...state.captured.negra],
    },
    kingMoved: { ...state.kingMoved },
    rookMoved: { ...state.rookMoved },
    moveMeta: meta,
  };

  if (isCastling) {
    const rookRow = state.currentPlayer === 'blanca' ? 9 : 0;
    nextBoard[rookRow][0] = null;
    nextBoard[rookRow][fromCol] = null;
    nextBoard[rookRow][1] = { ...piece };
    nextBoard[rookRow][2] = { type: 'torre', color: state.currentPlayer };
    nextKingMoved[state.currentPlayer] = true;
    nextRookMoved[state.currentPlayer] = true;
  } else {
    if (capturedPiece) {
      nextCaptured[state.currentPlayer].push(capturedPiece.type);
    }
    if (piece.type === 'rey') nextKingMoved[state.currentPlayer] = true;
    if (piece.type === 'torre' && fromCol === 0) nextRookMoved[state.currentPlayer] = true;
    nextBoard[toRow][toCol] = { ...piece };
    nextBoard[fromRow][fromCol] = null;
  }

  const enemy = oppositeColor(state.currentPlayer);
  const inCheck = isKingInCheck(enemy, nextBoard);
  const enemyHasMoves = hasLegalMoves(enemy, {
    board: nextBoard,
    kingMoved: nextKingMoved,
    rookMoved: nextRookMoved,
  });

  let status: GameState['status'] = 'playing';
  let winner: PieceColor | null = null;
  if (!enemyHasMoves) {
    if (inCheck) {
      status = 'checkmate';
      winner = state.currentPlayer;
    } else {
      status = 'stalemate';
      winner = null;
    }
  }

  return {
    valid: true,
    wasCapture: !isCastling && capturedPiece !== null,
    isCheck: inCheck,
    isCastling,
    meta,
    nextState: {
      board: nextBoard,
      currentPlayer: enemy,
      captured: nextCaptured,
      kingMoved: nextKingMoved,
      rookMoved: nextRookMoved,
      history: [...state.history, snapshotBefore],
      status,
      winner,
    },
  };
}

export function undoLastMove(state: GameState, steps = 1): GameState {
  if (state.history.length === 0 || steps <= 0) return state;
  const targetIdx = Math.max(0, state.history.length - steps);
  const snap = state.history[targetIdx];
  return {
    board: cloneBoard(snap.board),
    currentPlayer: snap.currentPlayer,
    captured: {
      blanca: [...snap.captured.blanca],
      negra: [...snap.captured.negra],
    },
    kingMoved: { ...snap.kingMoved },
    rookMoved: { ...snap.rookMoved },
    history: state.history.slice(0, targetIdx),
    status: 'playing',
    winner: null,
  };
}

export function formatSquare(row: number, col: number): string {
  return `${COL_LETTERS[col]}${10 - row}`;
}

export function formatMoveNotation(meta: MoveMeta, lang: 'es' | 'en'): string {
  if (meta.isCastling) return 'O-O';
  const name = PIECE_NAMES[lang][meta.pieceType];
  return `${name} ${formatSquare(meta.toRow, meta.toCol)}`;
}

export type MoveQuality = 'bien' | 'regular' | 'mal';

export function getMoveQualityIcon(
  meta: MoveMeta | null,
  snapBefore: GameSnapshot | undefined,
  snapAfter: { captured: { blanca: PieceType[]; negra: PieceType[] } } | undefined
): MoveQuality | null {
  if (!meta || !snapBefore || !snapAfter) return null;
  if (meta.isCastling) return 'bien';
  const color = meta.pieceColor;
  const capBefore = snapBefore.captured[color].length;
  const capAfter = snapAfter.captured[color].length;
  if (capAfter > capBefore) {
    const capturedType = snapAfter.captured[color][capAfter - 1];
    const capVal = PIECE_VALUE[capturedType] || 1;
    const ownVal = PIECE_VALUE[meta.pieceType] || 1;
    if (capVal >= ownVal) return 'bien';
    if (capVal >= ownVal - 1) return 'regular';
    return 'mal';
  }
  return 'regular';
}
