import { COL_LETTERS, createEmptyBoard } from './saikumathon.ts';
import type { BoardGrid, PieceColor, PieceType } from './saikumathon.ts';
import { generateHardDailyChallenges } from './dailyGenerator.ts';

export type AcademyNodeKind = 'lesson' | 'practice' | 'checkpoint' | 'boss';

export interface LessonStep {
  id: string;
  levelNumber: number;
  nodeKind: AcademyNodeKind;
  hasBonusBranch?: boolean;
  title: { es: string; en: string };
  instruction: { es: string; en: string };
  hint: { es: string; en: string };
  successNote: { es: string; en: string };
  playerColor: PieceColor;
  setup: Array<{ r: number; c: number; type: PieceType; color: PieceColor }>;
  expectedMove: {
    fromRow: number;
    fromCol: number;
    toRow: number;
    toCol: number;
  };
  kingMoved?: { blanca: boolean; negra: boolean };
  rookMoved?: { blanca: boolean; negra: boolean };
}

export interface LearningUnit {
  id: string;
  unitNumber: number;
  title: { es: string; en: string };
  subtitle: { es: string; en: string };
  xpReward: number;
  coinsReward: number;
  lessons: LessonStep[];
}

export interface DailyChallenge {
  id: string;
  title: { es: string; en: string };
  prompt: { es: string; en: string };
  hint: { es: string; en: string };
  difficulty: { es: string; en: string };
  coinsReward: number;
  xpReward: number;
  playerColor: PieceColor;
  setup: Array<{ r: number; c: number; type: PieceType; color: PieceColor }>;
  solutions: Array<{
    fromRow: number;
    fromCol: number;
    toRow: number;
    toCol: number;
  }>;
  kingMoved?: { blanca: boolean; negra: boolean };
  rookMoved?: { blanca: boolean; negra: boolean };
  category?: 'mate_dog' | 'mate_knight' | 'mate_heavy' | 'fork' | 'capture' | 'surge_promo';
  indexNumber?: number;
}

export function buildBoardFromSetup(
  setup: Array<{ r: number; c: number; type: PieceType; color: PieceColor }>
): BoardGrid {
  const board = createEmptyBoard();
  for (const item of setup) {
    board[item.r][item.c] = { type: item.type, color: item.color };
  }
  return board;
}

function sq(r: number, c: number): string {
  return `${COL_LETTERS[c]}${10 - r}`;
}

type RawLesson = Omit<LessonStep, 'id' | 'levelNumber' | 'nodeKind'> & {
  nodeKind?: AcademyNodeKind;
  hasBonusBranch?: boolean;
};

function createUnit(
  unitNumber: number,
  id: string,
  title: { es: string; en: string },
  subtitle: { es: string; en: string },
  xpReward: number,
  coinsReward: number,
  rawLessons: RawLesson[]
): LearningUnit {
  const lessons: LessonStep[] = rawLessons.map((raw, idx) => {
    const levelNumber = (unitNumber - 1) * 10 + (idx + 1);
    const defaultKind: AcademyNodeKind =
      idx === 9 ? 'boss' : idx === 4 ? 'checkpoint' : idx % 3 === 2 ? 'practice' : 'lesson';
    return {
      ...raw,
      id: `u${unitNumber}-l${idx + 1}`,
      levelNumber,
      nodeKind: raw.nodeKind ?? defaultKind,
      hasBonusBranch: raw.hasBonusBranch ?? (idx === 1 || idx === 6),
    };
  });
  return { id, unitNumber, title, subtitle, xpReward, coinsReward, lessons };
}

// --- Unit 1: El Peón Veloz (10 niveles) ---
const unit1Lessons: RawLesson[] = [
  ...([4, 3, 5, 2] as const).map((col, idx) => ({
    title: {
      es: `Triple impulso en ${COL_LETTERS[col]}`,
      en: `Triple surge on ${COL_LETTERS[col]}-file`,
    },
    instruction: {
      es: `En Saikumathon, un peón en su fila inicial puede avanzar hasta 3 casillas. Lleva tu peón de ${sq(8, col)} hasta ${sq(5, col)}.`,
      en: `In Saikumathon, a pawn on its home row can surge up to 3 squares. Advance your pawn from ${sq(8, col)} to ${sq(5, col)}.`,
    },
    hint: {
      es: `Selecciona el peón en ${sq(8, col)} y muévelo 3 casillas hacia arriba a ${sq(5, col)}.`,
      en: `Select the pawn on ${sq(8, col)} and move 3 squares forward to ${sq(5, col)}.`,
    },
    successNote: {
      es: `Dominio central conseguido en ${sq(5, col)}.`,
      en: `Central control secured on ${sq(5, col)}.`,
    },
    playerColor: 'blanca' as PieceColor,
    setup: [
      { r: 9, c: 4, type: 'rey' as PieceType, color: 'blanca' as PieceColor },
      { r: 0, c: 4, type: 'rey' as PieceType, color: 'negra' as PieceColor },
      { r: 8, c: col, type: 'peon' as PieceType, color: 'blanca' as PieceColor },
      { r: 1, c: (col + 2) % 10, type: 'peon' as PieceType, color: 'negra' as PieceColor },
    ],
    expectedMove: { fromRow: 8, fromCol: col, toRow: 5, toCol: col },
    hasBonusBranch: idx === 1,
  })),
  ...([6, 7] as const).map((col) => ({
    title: {
      es: `Doble paso táctico (${COL_LETTERS[col]})`,
      en: `Tactical 2-step (${COL_LETTERS[col]}-file)`,
    },
    instruction: {
      es: `Evita el bloqueo en ${sq(5, col)} avanzando exactamente 2 casillas desde ${sq(8, col)} hasta ${sq(6, col)}.`,
      en: `Stop short of the blocker on ${sq(5, col)} by pushing 2 squares from ${sq(8, col)} to ${sq(6, col)}.`,
    },
    hint: {
      es: `Haz clic en ${sq(8, col)} y aterriza en ${sq(6, col)}.`,
      en: `Click ${sq(8, col)} and land on ${sq(6, col)}.`,
    },
    successNote: {
      es: 'Control preciso del avance inicial.',
      en: 'Precise control of the opening push.',
    },
    playerColor: 'blanca' as PieceColor,
    setup: [
      { r: 9, c: 4, type: 'rey' as PieceType, color: 'blanca' as PieceColor },
      { r: 0, c: 4, type: 'rey' as PieceType, color: 'negra' as PieceColor },
      { r: 8, c: col, type: 'peon' as PieceType, color: 'blanca' as PieceColor },
      { r: 5, c: col, type: 'perro' as PieceType, color: 'negra' as PieceColor },
    ],
    expectedMove: { fromRow: 8, fromCol: col, toRow: 6, toCol: col },
  })),
  ...[
    { r: 5, c: 4, tr: 4, tc: 5, target: 'peon' as PieceType },
    { r: 4, c: 3, tr: 3, tc: 2, target: 'perro' as PieceType },
    { r: 3, c: 6, tr: 2, tc: 7, target: 'alfil' as PieceType },
  ].map((item, idx) => ({
    title: {
      es: `Captura diagonal #${idx + 1}`,
      en: `Diagonal strike #${idx + 1}`,
    },
    instruction: {
      es: `El peón captura 1 casilla en diagonal hacia delante. Captura la pieza negra en ${sq(item.tr, item.tc)} desde ${sq(item.r, item.c)}.`,
      en: `Pawns capture 1 square diagonally forward. Capture the black piece on ${sq(item.tr, item.tc)} from ${sq(item.r, item.c)}.`,
    },
    hint: {
      es: `Mueve tu peón de ${sq(item.r, item.c)} a ${sq(item.tr, item.tc)}.`,
      en: `Move your pawn from ${sq(item.r, item.c)} to ${sq(item.tr, item.tc)}.`,
    },
    successNote: {
      es: 'Captura diagonal impecable.',
      en: 'Clean diagonal capture.',
    },
    playerColor: 'blanca' as PieceColor,
    setup: [
      { r: 9, c: 4, type: 'rey' as PieceType, color: 'blanca' as PieceColor },
      { r: 0, c: 4, type: 'rey' as PieceType, color: 'negra' as PieceColor },
      { r: item.r, c: item.c, type: 'peon' as PieceType, color: 'blanca' as PieceColor },
      { r: item.tr, c: item.tc, type: item.target, color: 'negra' as PieceColor },
    ],
    expectedMove: { fromRow: item.r, fromCol: item.c, toRow: item.tr, toCol: item.tc },
  })),
  {
    title: { es: 'Coronación a Dama', en: 'Queen Promotion' },
    instruction: {
      es: 'Lleva tu peón pasado de e9 hasta e10 para coronar automáticamente en Dama y dominar el final.',
      en: 'Push your passed pawn from e9 to e10 to promote immediately into a Queen.',
    },
    hint: {
      es: 'Avanza el peón de e9 a la fila 10 (e10).',
      en: 'Advance the pawn from e9 to the back rank (e10).',
    },
    successNote: {
      es: '¡Unidad 1 superada! Tu peón coronó en Dama.',
      en: 'Unit 1 complete! Your pawn promoted to a Queen.',
    },
    playerColor: 'blanca',
    setup: [
      { r: 9, c: 4, type: 'rey', color: 'blanca' },
      { r: 0, c: 8, type: 'rey', color: 'negra' },
      { r: 1, c: 4, type: 'peon', color: 'blanca' },
    ],
    expectedMove: { fromRow: 1, fromCol: 4, toRow: 0, toCol: 4 },
  },
];

// --- Unit 2: El Perro Guardián (10 niveles) ---
const unit2Lessons: RawLesson[] = [
  ...[
    { fr: 7, fc: 2, tr: 5, tc: 4, descEs: 'diagonal de 2 casillas', descEn: '2-square diagonal' },
    { fr: 7, fc: 7, tr: 5, tc: 7, descEs: 'patrulla recta de 2 casillas', descEn: '2-square vertical patrol' },
    { fr: 6, fc: 3, tr: 6, tc: 5, descEs: 'desplazamiento lateral de 2 casillas', descEn: '2-square horizontal shift' },
    { fr: 5, fc: 5, tr: 4, tc: 6, descEs: 'paso corto en diagonal', descEn: '1-square diagonal step' },
    { fr: 6, fc: 4, tr: 4, tc: 6, descEs: 'captura diagonal a 2 casillas', descEn: '2-square diagonal capture', target: 'torre' as PieceType, blocker: { r: 5, c: 4 } },
    { fr: 5, fc: 2, tr: 3, tc: 2, descEs: 'asalto vertical de 2 pasos', descEn: '2-step vertical capture', target: 'alfil' as PieceType },
    { fr: 4, fc: 6, tr: 4, tc: 4, descEs: 'emboscada horizontal de 2 pasos', descEn: '2-step horizontal ambush', target: 'caballo' as PieceType },
    { fr: 5, fc: 6, tr: 3, tc: 4, descEs: 'rodeo sobre el peón bloqueado', descEn: 'bypass around blocked lane', target: 'dama' as PieceType, blocker: { r: 4, c: 6 } },
    { fr: 3, fc: 4, tr: 1, tc: 4, descEs: 'jaque con apoyo real', descEn: 'check supported forward', target: 'peon' as PieceType },
  ].map((item, idx) => ({
    title: {
      es: `Patrulla del Perro #${idx + 1}`,
      en: `Dog Patrol #${idx + 1}`,
    },
    instruction: {
      es: `El Perro Guardián mueve 1 o 2 pasos en 8 direcciones sin saltar piezas. Ejecuta la ${item.descEs} desde ${sq(item.fr, item.fc)} hasta ${sq(item.tr, item.tc)}.`,
      en: `The Guardian Dog moves 1 or 2 steps in 8 directions without jumping. Execute the ${item.descEn} from ${sq(item.fr, item.fc)} to ${sq(item.tr, item.tc)}.`,
    },
    hint: {
      es: `Mueve el perro de ${sq(item.fr, item.fc)} a ${sq(item.tr, item.tc)}.`,
      en: `Move the dog from ${sq(item.fr, item.fc)} to ${sq(item.tr, item.tc)}.`,
    },
    successNote: {
      es: 'Movimiento del Perro Guardián ejecutado.',
      en: 'Guardian Dog maneuver complete.',
    },
    playerColor: 'blanca' as PieceColor,
    setup: [
      { r: 9, c: 4, type: 'rey' as PieceType, color: 'blanca' as PieceColor },
      { r: 0, c: 8, type: 'rey' as PieceType, color: 'negra' as PieceColor },
      { r: item.fr, c: item.fc, type: 'perro' as PieceType, color: 'blanca' as PieceColor },
      ...(item.target ? [{ r: item.tr, c: item.tc, type: item.target, color: 'negra' as PieceColor }] : []),
      ...(item.blocker ? [{ r: item.blocker.r, c: item.blocker.c, type: 'peon' as PieceType, color: 'blanca' as PieceColor }] : []),
    ],
    expectedMove: { fromRow: item.fr, fromCol: item.fc, toRow: item.tr, toCol: item.tc },
  })),
  {
    title: { es: 'Mate del Guardián', en: 'Guardian Checkmate' },
    instruction: {
      es: 'Acorrala al rey negro en a10 saltando con tu Perro Guardián a b9 protegido por la torre.',
      en: 'Trap the black king on a10 by advancing your Guardian Dog to b9 backed by your rook.',
    },
    hint: {
      es: 'Mueve el perro de b7 hasta b9.',
      en: 'Move the dog from b7 to b9.',
    },
    successNote: {
      es: '¡Jaque mate con el Perro Guardián!',
      en: 'Checkmate with the Guardian Dog!',
    },
    playerColor: 'blanca',
    setup: [
      { r: 9, c: 4, type: 'rey', color: 'blanca' },
      { r: 0, c: 0, type: 'rey', color: 'negra' },
      { r: 1, c: 2, type: 'peon', color: 'negra' },
      { r: 3, c: 1, type: 'perro', color: 'blanca' },
      { r: 6, c: 1, type: 'torre', color: 'blanca' },
    ],
    expectedMove: { fromRow: 3, fromCol: 1, toRow: 1, toCol: 1 },
  },
];

// --- Unit 3: Salto del Caballo Saikuma (10 niveles) ---
const unit3Lessons: RawLesson[] = [
  ...[
    { fr: 9, fc: 1, tr: 7, tc: 3, blockR: 8, blockC: 2 },
    { fr: 9, fc: 8, tr: 7, tc: 6, blockR: 8, blockC: 7 },
    { fr: 7, fc: 3, tr: 5, tc: 5, blockR: 6, blockC: 4 },
    { fr: 6, fc: 2, tr: 4, tc: 4, blockR: 5, blockC: 3, target: 'peon' as PieceType },
    { fr: 5, fc: 5, tr: 3, tc: 7, blockR: 4, blockC: 6, target: 'alfil' as PieceType },
    { fr: 5, fc: 7, tr: 3, tc: 5, blockR: 4, blockC: 6, target: 'perro' as PieceType },
    { fr: 4, fc: 4, tr: 2, tc: 6, blockR: 3, blockC: 5, target: 'torre' as PieceType },
    { fr: 4, fc: 5, tr: 2, tc: 3, blockR: 3, blockC: 4, target: 'dama' as PieceType },
    { fr: 3, fc: 2, tr: 5, tc: 4, blockR: 4, blockC: 3, target: 'caballo' as PieceType },
  ].map((item, idx) => ({
    title: {
      es: `Salto (±2, ±2) #${idx + 1}`,
      en: `(±2, ±2) Leap #${idx + 1}`,
    },
    instruction: {
      es: `En Saikumathon el caballo salta exactamente 2 filas y 2 columnas en diagonal por encima de cualquier pieza. Salta de ${sq(item.fr, item.fc)} a ${sq(item.tr, item.tc)}.`,
      en: `In Saikumathon the knight leaps exactly 2 ranks and 2 files diagonally over blockers. Leap from ${sq(item.fr, item.fc)} to ${sq(item.tr, item.tc)}.`,
    },
    hint: {
      es: `Selecciona el caballo en ${sq(item.fr, item.fc)} y salta sobre ${sq(item.blockR, item.blockC)} hasta ${sq(item.tr, item.tc)}.`,
      en: `Select the knight on ${sq(item.fr, item.fc)} and jump over ${sq(item.blockR, item.blockC)} to ${sq(item.tr, item.tc)}.`,
    },
    successNote: {
      es: 'Salto diagonal perfecto.',
      en: 'Perfect diagonal leap.',
    },
    playerColor: 'blanca' as PieceColor,
    setup: [
      { r: 9, c: 4, type: 'rey' as PieceType, color: 'blanca' as PieceColor },
      { r: 0, c: 9, type: 'rey' as PieceType, color: 'negra' as PieceColor },
      { r: item.fr, c: item.fc, type: 'caballo' as PieceType, color: 'blanca' as PieceColor },
      { r: item.blockR, c: item.blockC, type: 'peon' as PieceType, color: 'negra' as PieceColor },
      ...(item.target ? [{ r: item.tr, c: item.tc, type: item.target, color: 'negra' as PieceColor }] : []),
    ],
    expectedMove: { fromRow: item.fr, fromCol: item.fc, toRow: item.tr, toCol: item.tc },
  })),
  {
    title: { es: 'Doble Real del Caballo', en: 'Royal Knight Fork' },
    instruction: {
      es: 'Da jaque al rey negro y amenaza a la dama al mismo tiempo con un salto (±2, ±2) hacia f7.',
      en: 'Check the black king and fork the black queen simultaneously by leaping (±2, ±2) to f7.',
    },
    hint: {
      es: 'Salta con el caballo de d5 hasta f7.',
      en: 'Leap your knight from d5 to f7.',
    },
    successNote: {
      es: '¡Ataque doble perfecto! Has completado la Unidad 3.',
      en: 'Royal fork landed! Unit 3 complete.',
    },
    playerColor: 'blanca',
    setup: [
      { r: 9, c: 4, type: 'rey', color: 'blanca' },
      { r: 1, c: 3, type: 'rey', color: 'negra' },
      { r: 1, c: 7, type: 'dama', color: 'negra' },
      { r: 5, c: 3, type: 'caballo', color: 'blanca' },
    ],
    expectedMove: { fromRow: 5, fromCol: 3, toRow: 3, toCol: 5 },
  },
];

// --- Unit 4: El Alfil Imperial (10 niveles) ---
const unit4Lessons: RawLesson[] = [
  ...[
    { fr: 8, fc: 1, tr: 4, tc: 5, target: null },
    { fr: 8, fc: 8, tr: 3, tc: 3, target: 'peon' as PieceType },
    { fr: 7, fc: 2, tr: 2, tc: 7, target: 'torre' as PieceType },
    { fr: 6, fc: 0, tr: 1, tc: 5, target: 'perro' as PieceType },
    { fr: 9, fc: 3, tr: 4, tc: 8, target: 'caballo' as PieceType },
    { fr: 5, fc: 1, tr: 2, tc: 4, target: 'alfil' as PieceType },
    { fr: 7, fc: 6, tr: 2, tc: 1, target: 'dama' as PieceType },
    { fr: 8, fc: 4, tr: 3, tc: 9, target: 'torre' as PieceType },
    { fr: 6, fc: 8, tr: 1, tc: 3, target: null },
  ].map((item, idx) => ({
    title: {
      es: `Diagonal larga #${idx + 1}`,
      en: `Long diagonal #${idx + 1}`,
    },
    instruction: {
      es: `Desliza tu alfil a lo largo de la gran diagonal desde ${sq(item.fr, item.fc)} hasta ${sq(item.tr, item.tc)}.`,
      en: `Slide your bishop across the long diagonal from ${sq(item.fr, item.fc)} to ${sq(item.tr, item.tc)}.`,
    },
    hint: {
      es: `Conecta ${sq(item.fr, item.fc)} con ${sq(item.tr, item.tc)} en línea diagonal.`,
      en: `Connect ${sq(item.fr, item.fc)} to ${sq(item.tr, item.tc)} along the diagonal.`,
    },
    successNote: {
      es: 'Gran diagonal dominada.',
      en: 'Long diagonal controlled.',
    },
    playerColor: 'blanca' as PieceColor,
    setup: [
      { r: 9, c: 4, type: 'rey' as PieceType, color: 'blanca' as PieceColor },
      { r: 0, c: 0, type: 'rey' as PieceType, color: 'negra' as PieceColor },
      { r: item.fr, c: item.fc, type: 'alfil' as PieceType, color: 'blanca' as PieceColor },
      ...(item.target ? [{ r: item.tr, c: item.tc, type: item.target, color: 'negra' as PieceColor }] : []),
    ],
    expectedMove: { fromRow: item.fr, fromCol: item.fc, toRow: item.tr, toCol: item.tc },
  })),
  {
    title: { es: 'Mate en Diagonal con Alfil', en: 'Bishop Diagonal Mate' },
    instruction: {
      es: 'Tu dama encierra al rey negro en a10. Lleva tu alfil a d7 para dar jaque mate definitivo.',
      en: 'Your queen seals the black king in a10. Slide your bishop to d7 for checkmate.',
    },
    hint: {
      es: 'Mueve el alfil de g4 a d7.',
      en: 'Slide the bishop from g4 to d7.',
    },
    successNote: {
      es: '¡Jaque mate diagonal! Unidad 4 completada.',
      en: 'Diagonal checkmate! Unit 4 complete.',
    },
    playerColor: 'blanca',
    setup: [
      { r: 9, c: 4, type: 'rey', color: 'blanca' },
      { r: 0, c: 0, type: 'rey', color: 'negra' },
      { r: 1, c: 2, type: 'dama', color: 'blanca' },
      { r: 2, c: 2, type: 'torre', color: 'blanca' },
      { r: 6, c: 6, type: 'alfil', color: 'blanca' },
    ],
    expectedMove: { fromRow: 6, fromCol: 6, toRow: 3, toCol: 3 },
  },
];

// --- Unit 5: La Torre y el Enroque (10 niveles) ---
const unit5Lessons: RawLesson[] = [
  {
    title: { es: 'Enroque Saikumathon (Blancas)', en: 'Saikumathon Castling (White)' },
    instruction: {
      es: 'Con e1, a1 sin mover y b1–d1 libres, mueve tu rey de e1 a b1 para enrocar y activar la torre en c1.',
      en: 'With e1 and a1 unmoved and b1–d1 clear, move your king from e1 to b1 to castle and activate the rook to c1.',
    },
    hint: { es: 'Mueve el rey blanco de e1 a b1.', en: 'Move the white king from e1 to b1.' },
    successNote: { es: 'Enroque Saikumathon completado.', en: 'Saikumathon castling complete.' },
    playerColor: 'blanca',
    setup: [
      { r: 9, c: 0, type: 'torre', color: 'blanca' },
      { r: 9, c: 4, type: 'rey', color: 'blanca' },
      { r: 0, c: 4, type: 'rey', color: 'negra' },
    ],
    expectedMove: { fromRow: 9, fromCol: 4, toRow: 9, toCol: 1 },
    kingMoved: { blanca: false, negra: false },
    rookMoved: { blanca: false, negra: false },
  },
  {
    title: { es: 'Enroque con Negras', en: 'Castling as Black' },
    instruction: {
      es: 'También puedes enrocar con negras: lleva el rey de e10 a b10 para protegerlo detrás de la torre.',
      en: 'Castle with black too: move the king from e10 to b10 to tuck it safely behind the rook.',
    },
    hint: { es: 'Selecciona el rey negro en e10 y llévalo a b10.', en: 'Move the black king from e10 to b10.' },
    successNote: { es: 'Rey negro resguardado en b10.', en: 'Black king sheltered on b10.' },
    playerColor: 'negra',
    setup: [
      { r: 0, c: 0, type: 'torre', color: 'negra' },
      { r: 0, c: 4, type: 'rey', color: 'negra' },
      { r: 9, c: 4, type: 'rey', color: 'blanca' },
    ],
    expectedMove: { fromRow: 0, fromCol: 4, toRow: 0, toCol: 1 },
    kingMoved: { blanca: false, negra: false },
    rookMoved: { blanca: false, negra: false },
  },
  ...[
    { fr: 8, fc: 0, tr: 1, tc: 0, target: 'peon' as PieceType },
    { fr: 7, fc: 5, tr: 2, tc: 5, target: 'alfil' as PieceType },
    { fr: 5, fc: 1, tr: 5, tc: 8, target: 'torre' as PieceType },
    { fr: 6, fc: 9, tr: 0, tc: 9, target: 'caballo' as PieceType },
    { fr: 3, fc: 2, tr: 3, tc: 7, target: 'dama' as PieceType },
    { fr: 9, fc: 2, tr: 1, tc: 2, target: 'perro' as PieceType },
    { fr: 2, fc: 8, tr: 2, tc: 1, target: 'torre' as PieceType },
  ].map((item, idx) => ({
    title: {
      es: `Columna y fila abierta #${idx + 1}`,
      en: `Open file & rank raid #${idx + 1}`,
    },
    instruction: {
      es: `Desliza tu torre por la línea abierta desde ${sq(item.fr, item.fc)} para capturar la pieza en ${sq(item.tr, item.tc)}.`,
      en: `Slide your rook along the open line from ${sq(item.fr, item.fc)} to capture on ${sq(item.tr, item.tc)}.`,
    },
    hint: {
      es: `Lleva la torre de ${sq(item.fr, item.fc)} a ${sq(item.tr, item.tc)}.`,
      en: `Move the rook from ${sq(item.fr, item.fc)} to ${sq(item.tr, item.tc)}.`,
    },
    successNote: { es: 'Presión de torre imparable.', en: 'Unstoppable rook pressure.' },
    playerColor: 'blanca' as PieceColor,
    setup: [
      { r: 9, c: 4, type: 'rey' as PieceType, color: 'blanca' as PieceColor },
      { r: 0, c: 4, type: 'rey' as PieceType, color: 'negra' as PieceColor },
      { r: item.fr, c: item.fc, type: 'torre' as PieceType, color: 'blanca' as PieceColor },
      { r: item.tr, c: item.tc, type: item.target, color: 'negra' as PieceColor },
    ],
    expectedMove: { fromRow: item.fr, fromCol: item.fc, toRow: item.tr, toCol: item.tc },
  })),
  {
    title: { es: 'Mate del Pasillo 10x10', en: '10x10 Back-Rank Mate' },
    instruction: {
      es: 'Los peones negros bloquean la huida de su rey. Sube tu torre hasta la décima fila para dar jaque mate.',
      en: 'Black pawns trap their own king. Launch your rook to the 10th rank for checkmate.',
    },
    hint: { es: 'Mueve la torre de a2 hasta a10.', en: 'Move the rook from a2 to a10.' },
    successNote: { es: '¡Jaque mate en la décima fila!', en: 'Back-rank checkmate!' },
    playerColor: 'blanca',
    setup: [
      { r: 9, c: 4, type: 'rey', color: 'blanca' },
      { r: 0, c: 7, type: 'rey', color: 'negra' },
      { r: 1, c: 6, type: 'peon', color: 'negra' },
      { r: 1, c: 7, type: 'peon', color: 'negra' },
      { r: 1, c: 8, type: 'peon', color: 'negra' },
      { r: 8, c: 0, type: 'torre', color: 'blanca' },
    ],
    expectedMove: { fromRow: 8, fromCol: 0, toRow: 0, toCol: 0 },
  },
];

// --- Unit 6: La Dama Soberana (10 niveles) ---
const unit6Lessons: RawLesson[] = [
  ...[
    { fr: 8, fc: 5, tr: 3, tc: 5, target: 'peon' as PieceType },
    { fr: 7, fc: 2, tr: 2, tc: 7, target: 'alfil' as PieceType },
    { fr: 6, fc: 8, tr: 6, tc: 1, target: 'torre' as PieceType },
    { fr: 9, fc: 5, tr: 4, tc: 0, target: 'caballo' as PieceType },
    { fr: 4, fc: 4, tr: 1, tc: 7, target: 'dama' as PieceType },
    { fr: 5, fc: 1, tr: 1, tc: 5, target: 'perro' as PieceType },
    { fr: 8, fc: 7, tr: 2, tc: 1, target: 'torre' as PieceType },
    { fr: 3, fc: 6, tr: 3, tc: 0, target: 'dama' as PieceType },
    { fr: 6, fc: 3, tr: 1, tc: 8, target: 'alfil' as PieceType },
  ].map((item, idx) => ({
    title: { es: `Dominio de Dama #${idx + 1}`, en: `Queen Strike #${idx + 1}` },
    instruction: {
      es: `La dama recorre el tablero 10x10 en línea recta o diagonal. Captura la pieza objetivo en ${sq(item.tr, item.tc)} desde ${sq(item.fr, item.fc)}.`,
      en: `The queen sweeps across the 10x10 board along ranks, files, or diagonals. Capture on ${sq(item.tr, item.tc)} from ${sq(item.fr, item.fc)}.`,
    },
    hint: { es: `Lleva tu dama a ${sq(item.tr, item.tc)}.`, en: `Move your queen to ${sq(item.tr, item.tc)}.` },
    successNote: { es: 'Golpe de dama preciso.', en: 'Decisive queen strike.' },
    playerColor: 'blanca' as PieceColor,
    setup: [
      { r: 9, c: 4, type: 'rey' as PieceType, color: 'blanca' as PieceColor },
      { r: 0, c: 9, type: 'rey' as PieceType, color: 'negra' as PieceColor },
      { r: item.fr, c: item.fc, type: 'dama' as PieceType, color: 'blanca' as PieceColor },
      { r: item.tr, c: item.tc, type: item.target, color: 'negra' as PieceColor },
    ],
    expectedMove: { fromRow: item.fr, fromCol: item.fc, toRow: item.tr, toCol: item.tc },
  })),
  {
    title: { es: 'Mate con Dama y Perro', en: 'Queen & Dog Checkmate' },
    instruction: {
      es: 'Tu Perro Guardián en g8 protege la casilla i9. Desliza la dama de i5 a i9 para dar jaque mate.',
      en: 'Your Guardian Dog on g8 defends i9. Slide your queen from i5 to i9 for checkmate.',
    },
    hint: { es: 'Mueve la dama de i5 a i9.', en: 'Move the queen from i5 to i9.' },
    successNote: { es: '¡Jaque mate coordinado!', en: 'Coordinated checkmate!' },
    playerColor: 'blanca',
    setup: [
      { r: 9, c: 4, type: 'rey', color: 'blanca' },
      { r: 0, c: 9, type: 'rey', color: 'negra' },
      { r: 2, c: 6, type: 'perro', color: 'blanca' },
      { r: 5, c: 8, type: 'dama', color: 'blanca' },
    ],
    expectedMove: { fromRow: 5, fromCol: 8, toRow: 1, toCol: 8 },
  },
];

// --- Unit 7: Tácticas del Rey y Defensa (10 niveles) ---
const unit7Lessons: RawLesson[] = [
  ...[
    { kingR: 9, kingC: 4, toR: 9, toC: 3, atk: { r: 4, c: 4, type: 'torre' as PieceType } },
    { kingR: 8, kingC: 5, toR: 7, toC: 5, atk: { r: 5, c: 2, type: 'alfil' as PieceType } },
    { kingR: 9, kingC: 1, toR: 8, toC: 2, atk: { r: 9, c: 7, type: 'torre' as PieceType } },
    { kingR: 7, kingC: 4, toR: 6, toC: 3, atk: { r: 3, c: 4, type: 'dama' as PieceType } },
    { kingR: 8, kingC: 8, toR: 7, toC: 8, atk: { r: 6, c: 6, type: 'caballo' as PieceType } },
  ].map((item, idx) => ({
    title: { es: `Escapar del jaque #${idx + 1}`, en: `Escape check #${idx + 1}` },
    instruction: {
      es: `Tu rey está en jaque. Muévelo a la casilla segura ${sq(item.toR, item.toC)} para ponerlo a salvo.`,
      en: `Your king is in check. Step to the safe square ${sq(item.toR, item.toC)}.`,
    },
    hint: { es: `Mueve el rey a ${sq(item.toR, item.toC)}.`, en: `Move the king to ${sq(item.toR, item.toC)}.` },
    successNote: { es: 'Rey a salvo.', en: 'King safe.' },
    playerColor: 'blanca' as PieceColor,
    setup: [
      { r: item.kingR, c: item.kingC, type: 'rey' as PieceType, color: 'blanca' as PieceColor },
      { r: 0, c: 0, type: 'rey' as PieceType, color: 'negra' as PieceColor },
      { r: item.atk.r, c: item.atk.c, type: item.atk.type, color: 'negra' as PieceColor },
    ],
    expectedMove: { fromRow: item.kingR, fromCol: item.kingC, toRow: item.toR, toCol: item.toC },
  })),
  ...[
    { fr: 8, fc: 2, tr: 6, tc: 4, defType: 'perro' as PieceType, atk: { r: 3, c: 4, type: 'torre' as PieceType } },
    { fr: 5, fc: 2, tr: 5, tc: 4, defType: 'perro' as PieceType, atk: { r: 2, c: 4, type: 'dama' as PieceType } },
    { fr: 8, fc: 9, tr: 6, tc: 7, defType: 'caballo' as PieceType, atk: { r: 4, c: 9, type: 'alfil' as PieceType } },
    { fr: 7, fc: 2, tr: 9, tc: 2, defType: 'perro' as PieceType, atk: { r: 9, c: 0, type: 'torre' as PieceType } },
  ].map((item, idx) => ({
    title: { es: `Defensa táctica #${idx + 1}`, en: `Tactical defense #${idx + 1}` },
    instruction: {
      es: `Tu rey recibe jaque. Neutraliza la amenaza moviendo tu pieza de ${sq(item.fr, item.fc)} a ${sq(item.tr, item.tc)}.`,
      en: `Your king is under check. Neutralize the threat by moving from ${sq(item.fr, item.fc)} to ${sq(item.tr, item.tc)}.`,
    },
    hint: { es: `Interpone o captura llevando la pieza a ${sq(item.tr, item.tc)}.`, en: `Move the defender to ${sq(item.tr, item.tc)}.` },
    successNote: { es: 'Defensa sólida conseguida.', en: 'Solid defense achieved.' },
    playerColor: 'blanca' as PieceColor,
    setup: [
      { r: 9, c: 4, type: 'rey' as PieceType, color: 'blanca' as PieceColor },
      { r: 0, c: 9, type: 'rey' as PieceType, color: 'negra' as PieceColor },
      { r: item.fr, c: item.fc, type: item.defType, color: 'blanca' as PieceColor },
      { r: item.atk.r, c: item.atk.c, type: item.atk.type, color: 'negra' as PieceColor },
    ],
    expectedMove: { fromRow: item.fr, fromCol: item.fc, toRow: item.tr, toCol: item.tc },
  })),
  {
    title: { es: 'Captura al atacante en jaque', en: 'Capture the Checking Piece' },
    instruction: {
      es: 'La dama negra da jaque en e7, pero está indefensa ante tu perro en g5. Captúrala.',
      en: 'The black queen checks on e7, undefended against your dog on g5. Capture it.',
    },
    hint: { es: 'Captura en e7 con tu perro de g5.', en: 'Capture on e7 with your g5 dog.' },
    successNote: { es: '¡Amenaza eliminada con ganancia decisiva!', en: 'Threat eliminated with winning material!' },
    playerColor: 'blanca',
    setup: [
      { r: 9, c: 4, type: 'rey', color: 'blanca' },
      { r: 0, c: 0, type: 'rey', color: 'negra' },
      { r: 3, c: 4, type: 'dama', color: 'negra' },
      { r: 5, c: 6, type: 'perro', color: 'blanca' },
    ],
    expectedMove: { fromRow: 5, fromCol: 6, toRow: 3, toCol: 4 },
  },
];

// --- Unit 8: Ataques Dobles y Clavadas (10 niveles) ---
const unit8Lessons: RawLesson[] = [
  ...[
    { fr: 6, fc: 2, tr: 4, tc: 4, piece: 'caballo' as PieceType, oppKing: { r: 2, c: 2 }, prize: { r: 2, c: 6, type: 'torre' as PieceType } },
    { fr: 5, fc: 6, tr: 3, tc: 4, piece: 'caballo' as PieceType, oppKing: { r: 1, c: 2 }, prize: { r: 1, c: 6, type: 'dama' as PieceType } },
    { fr: 4, fc: 3, tr: 2, tc: 5, piece: 'perro' as PieceType, oppKing: { r: 0, c: 5 }, prize: { r: 1, c: 7, type: 'torre' as PieceType } },
    { fr: 7, fc: 1, tr: 4, tc: 4, piece: 'alfil' as PieceType, oppKing: { r: 1, c: 7 }, prize: { r: 3, c: 5, type: 'torre' as PieceType } },
    { fr: 6, fc: 7, tr: 3, tc: 4, piece: 'dama' as PieceType, oppKing: { r: 0, c: 4 }, prize: { r: 3, c: 1, type: 'torre' as PieceType } },
    { fr: 5, fc: 2, tr: 3, tc: 2, piece: 'torre' as PieceType, oppKing: { r: 0, c: 2 }, prize: { r: 2, c: 2, type: 'dama' as PieceType }, directCapture: true },
    { fr: 7, fc: 5, tr: 5, tc: 3, piece: 'caballo' as PieceType, oppKing: { r: 3, c: 1 }, prize: { r: 3, c: 5, type: 'dama' as PieceType } },
    { fr: 4, fc: 7, tr: 2, tc: 5, piece: 'perro' as PieceType, oppKing: { r: 0, c: 3 }, prize: { r: 0, c: 7, type: 'alfil' as PieceType } },
    { fr: 8, fc: 3, tr: 5, tc: 6, piece: 'alfil' as PieceType, oppKing: { r: 2, c: 9 }, prize: { r: 4, c: 7, type: 'dama' as PieceType } },
  ].map((item, idx) => ({
    title: { es: `Táctica combinada #${idx + 1}`, en: `Combined tactic #${idx + 1}` },
    instruction: {
      es: item.directCapture
        ? `La dama negra está clavada frente a su rey en la columna c. Captúrala con tu torre en ${sq(item.tr, item.tc)}.`
        : `Crea un ataque doble o clavada contra el rey negro y una pieza valiosa llevando tu pieza de ${sq(item.fr, item.fc)} a ${sq(item.tr, item.tc)}.`,
      en: item.directCapture
        ? `The black queen is pinned to its king on the c-file. Capture it with your rook on ${sq(item.tr, item.tc)}.`
        : `Create a fork or pin against the black king and a high-value piece by moving from ${sq(item.fr, item.fc)} to ${sq(item.tr, item.tc)}.`,
    },
    hint: { es: `Mueve de ${sq(item.fr, item.fc)} a ${sq(item.tr, item.tc)}.`, en: `Move from ${sq(item.fr, item.fc)} to ${sq(item.tr, item.tc)}.` },
    successNote: { es: 'Ventaja táctica decisiva.', en: 'Decisive tactical advantage.' },
    playerColor: 'blanca' as PieceColor,
    setup: [
      { r: 9, c: 4, type: 'rey' as PieceType, color: 'blanca' as PieceColor },
      { r: item.oppKing.r, c: item.oppKing.c, type: 'rey' as PieceType, color: 'negra' as PieceColor },
      { r: item.fr, c: item.fc, type: item.piece, color: 'blanca' as PieceColor },
      { r: item.prize.r, c: item.prize.c, type: item.prize.type, color: 'negra' as PieceColor },
    ],
    expectedMove: { fromRow: item.fr, fromCol: item.fc, toRow: item.tr, toCol: item.tc },
  })),
  {
    title: { es: 'Clavada con Peón Veloz', en: 'Fast Pawn Skewer Check' },
    instruction: {
      es: 'Avanza tu peón inicial 3 casillas hasta d5 para dar jaque mortal apoyado por el alfil.',
      en: 'Push your starting pawn 3 squares to d5 for a devastating check supported by your bishop.',
    },
    hint: { es: 'Mueve el peón de d2 hasta d5.', en: 'Advance the pawn from d2 to d5.' },
    successNote: { es: '¡Gran ataque coordinado! Unidad 8 superada.', en: 'Great coordinated ambush! Unit 8 complete.' },
    playerColor: 'blanca',
    setup: [
      { r: 9, c: 4, type: 'rey', color: 'blanca' },
      { r: 4, c: 4, type: 'rey', color: 'negra' },
      { r: 8, c: 3, type: 'peon', color: 'blanca' },
      { r: 7, c: 1, type: 'alfil', color: 'blanca' },
      { r: 3, c: 3, type: 'peon', color: 'negra' },
      { r: 3, c: 5, type: 'peon', color: 'negra' },
    ],
    expectedMove: { fromRow: 8, fromCol: 3, toRow: 5, toCol: 3 },
  },
];

// --- Unit 9: Redes de Jaque Mate (10 niveles) ---
const unit9Lessons: RawLesson[] = [
  ...[
    {
      title: { es: 'Mate de Torre en esquina', en: 'Corner Rook Mate' },
      setup: [
        { r: 0, c: 0, type: 'rey' as PieceType, color: 'negra' as PieceColor },
        { r: 1, c: 0, type: 'peon' as PieceType, color: 'negra' as PieceColor },
        { r: 1, c: 1, type: 'peon' as PieceType, color: 'negra' as PieceColor },
        { r: 9, c: 4, type: 'rey' as PieceType, color: 'blanca' as PieceColor },
        { r: 5, c: 2, type: 'torre' as PieceType, color: 'blanca' as PieceColor },
      ],
      move: { fromRow: 5, fromCol: 2, toRow: 0, toCol: 2 },
    },
    {
      title: { es: 'Mate del Beso (Dama + Rey)', en: 'Queen Kiss Mate' },
      setup: [
        { r: 2, c: 5, type: 'rey' as PieceType, color: 'blanca' as PieceColor },
        { r: 0, c: 5, type: 'rey' as PieceType, color: 'negra' as PieceColor },
        { r: 4, c: 8, type: 'dama' as PieceType, color: 'blanca' as PieceColor },
      ],
      move: { fromRow: 4, fromCol: 8, toRow: 1, toCol: 5 },
    },
    {
      title: { es: 'Mate de Escalera (2 Torres)', en: 'Ladder Checkmate' },
      setup: [
        { r: 9, c: 4, type: 'rey' as PieceType, color: 'blanca' as PieceColor },
        { r: 0, c: 5, type: 'rey' as PieceType, color: 'negra' as PieceColor },
        { r: 1, c: 1, type: 'torre' as PieceType, color: 'blanca' as PieceColor },
        { r: 4, c: 0, type: 'torre' as PieceType, color: 'blanca' as PieceColor },
      ],
      move: { fromRow: 4, fromCol: 0, toRow: 0, toCol: 0 },
    },
    {
      title: { es: 'Mate Perro + Torre en borde', en: 'Edge Dog & Rook Mate' },
      setup: [
        { r: 9, c: 4, type: 'rey' as PieceType, color: 'blanca' as PieceColor },
        { r: 4, c: 0, type: 'rey' as PieceType, color: 'negra' as PieceColor },
        { r: 4, c: 2, type: 'perro' as PieceType, color: 'blanca' as PieceColor },
        { r: 8, c: 1, type: 'torre' as PieceType, color: 'blanca' as PieceColor },
      ],
      move: { fromRow: 8, fromCol: 1, toRow: 8, toCol: 0 },
    },
    {
      title: { es: 'Mate en j10 con Dama y Alfil', en: 'Queen & Bishop j10 Mate' },
      setup: [
        { r: 9, c: 4, type: 'rey' as PieceType, color: 'blanca' as PieceColor },
        { r: 0, c: 9, type: 'rey' as PieceType, color: 'negra' as PieceColor },
        { r: 5, c: 4, type: 'alfil' as PieceType, color: 'blanca' as PieceColor },
        { r: 4, c: 8, type: 'dama' as PieceType, color: 'blanca' as PieceColor },
      ],
      move: { fromRow: 4, fromCol: 8, toRow: 1, toCol: 8 },
    },
    {
      title: { es: 'Mate en a10 con Dama y Caballo', en: 'Queen & Knight Corner Mate' },
      setup: [
        { r: 9, c: 4, type: 'rey' as PieceType, color: 'blanca' as PieceColor },
        { r: 0, c: 0, type: 'rey' as PieceType, color: 'negra' as PieceColor },
        { r: 3, c: 3, type: 'caballo' as PieceType, color: 'blanca' as PieceColor },
        { r: 5, c: 1, type: 'dama' as PieceType, color: 'blanca' as PieceColor },
      ],
      move: { fromRow: 5, fromCol: 1, toRow: 1, toCol: 1 },
    },
    {
      title: { es: 'Mate con Perro Guardián Central', en: 'Central Dog Checkmate' },
      setup: [
        { r: 9, c: 4, type: 'rey' as PieceType, color: 'blanca' as PieceColor },
        { r: 0, c: 9, type: 'rey' as PieceType, color: 'negra' as PieceColor },
        { r: 1, c: 7, type: 'peon' as PieceType, color: 'negra' as PieceColor },
        { r: 3, c: 8, type: 'perro' as PieceType, color: 'blanca' as PieceColor },
        { r: 6, c: 8, type: 'torre' as PieceType, color: 'blanca' as PieceColor },
      ],
      move: { fromRow: 3, fromCol: 8, toRow: 1, toCol: 8 },
    },
    {
      title: { es: 'Mate de Pasillo con Dama', en: 'Queen Back-Rank Mate' },
      setup: [
        { r: 9, c: 4, type: 'rey' as PieceType, color: 'blanca' as PieceColor },
        { r: 0, c: 6, type: 'rey' as PieceType, color: 'negra' as PieceColor },
        { r: 1, c: 5, type: 'peon' as PieceType, color: 'negra' as PieceColor },
        { r: 1, c: 6, type: 'peon' as PieceType, color: 'negra' as PieceColor },
        { r: 1, c: 7, type: 'peon' as PieceType, color: 'negra' as PieceColor },
        { r: 6, c: 2, type: 'dama' as PieceType, color: 'blanca' as PieceColor },
      ],
      move: { fromRow: 6, fromCol: 2, toRow: 0, toCol: 2 },
    },
    {
      title: { es: 'Mate con Doble Torre y Peón', en: 'Rook & Pawn Trap Mate' },
      setup: [
        { r: 9, c: 4, type: 'rey' as PieceType, color: 'blanca' as PieceColor },
        { r: 0, c: 3, type: 'rey' as PieceType, color: 'negra' as PieceColor },
        { r: 2, c: 3, type: 'peon' as PieceType, color: 'blanca' as PieceColor },
        { r: 1, c: 1, type: 'torre' as PieceType, color: 'blanca' as PieceColor },
        { r: 5, c: 9, type: 'torre' as PieceType, color: 'blanca' as PieceColor },
      ],
      move: { fromRow: 5, fromCol: 9, toRow: 0, toCol: 9 },
    },
    {
      title: { es: 'Red Definitiva de Unidad 9', en: 'Unit 9 Master Mate' },
      setup: [
        { r: 9, c: 4, type: 'rey' as PieceType, color: 'blanca' as PieceColor },
        { r: 0, c: 0, type: 'rey' as PieceType, color: 'negra' as PieceColor },
        { r: 3, c: 3, type: 'caballo' as PieceType, color: 'blanca' as PieceColor },
        { r: 3, c: 0, type: 'peon' as PieceType, color: 'blanca' as PieceColor },
        { r: 1, c: 5, type: 'dama' as PieceType, color: 'blanca' as PieceColor },
      ],
      move: { fromRow: 1, fromCol: 5, toRow: 1, toCol: 1 },
    },
  ].map((item) => ({
    title: item.title,
    instruction: {
      es: `Encuentra el jaque mate en 1 jugada llevando la pieza de ${sq(item.move.fromRow, item.move.fromCol)} hasta ${sq(item.move.toRow, item.move.toCol)}.`,
      en: `Deliver checkmate in 1 move from ${sq(item.move.fromRow, item.move.fromCol)} to ${sq(item.move.toRow, item.move.toCol)}.`,
    },
    hint: {
      es: `Juega ${sq(item.move.fromRow, item.move.fromCol)} → ${sq(item.move.toRow, item.move.toCol)} para dar jaque mate.`,
      en: `Play ${sq(item.move.fromRow, item.move.fromCol)} → ${sq(item.move.toRow, item.move.toCol)} for checkmate.`,
    },
    successNote: { es: '¡Jaque mate limpio en 1 jugada!', en: 'Clean checkmate in 1!' },
    playerColor: 'blanca' as PieceColor,
    setup: item.setup,
    expectedMove: item.move,
  })),
];

// --- Unit 10: Maestría Saikumathon 10×10 (10 niveles finales) ---
const unit10Lessons: RawLesson[] = [
  ...[
    {
      title: { es: 'Sacrificio ganador en h9', en: 'Winning Finish on h9' },
      instEs: 'Captura la torre defensora negra y da jaque mate en h9 aprovechando la clavada del alfil.',
      instEn: 'Capture on h9 to deliver checkmate backed by your long-range bishop.',
      setup: [
        { r: 9, c: 4, type: 'rey' as PieceType, color: 'blanca' as PieceColor },
        { r: 0, c: 8, type: 'rey' as PieceType, color: 'negra' as PieceColor },
        { r: 0, c: 7, type: 'peon' as PieceType, color: 'negra' as PieceColor },
        { r: 0, c: 9, type: 'peon' as PieceType, color: 'negra' as PieceColor },
        { r: 1, c: 7, type: 'torre' as PieceType, color: 'negra' as PieceColor },
        { r: 6, c: 2, type: 'alfil' as PieceType, color: 'blanca' as PieceColor },
        { r: 4, c: 7, type: 'dama' as PieceType, color: 'blanca' as PieceColor },
      ],
      move: { fromRow: 4, fromCol: 7, toRow: 1, toCol: 7 },
    },
    {
      title: { es: 'Enroque contra ataque', en: 'Defensive Counter-Castle' },
      instEs: 'Una torre negra amenaza tu fila. Enroca hacia b1 para proteger al rey y activar tu torre.',
      instEn: 'A black rook eyeballs your rank. Castle to b1 to shelter your king and activate the rook.',
      setup: [
        { r: 9, c: 0, type: 'torre' as PieceType, color: 'blanca' as PieceColor },
        { r: 9, c: 4, type: 'rey' as PieceType, color: 'blanca' as PieceColor },
        { r: 0, c: 4, type: 'rey' as PieceType, color: 'negra' as PieceColor },
        { r: 2, c: 6, type: 'torre' as PieceType, color: 'negra' as PieceColor },
      ],
      move: { fromRow: 9, fromCol: 4, toRow: 9, toCol: 1 },
      kingMoved: { blanca: false, negra: false },
      rookMoved: { blanca: false, negra: false },
    },
    {
      title: { es: 'Salto mortal del Caballo', en: 'Deadly Knight Leap' },
      instEs: 'Usa el salto (±2, ±2) para capturar la dama negra que bloqueaba tu ataque.',
      instEn: 'Use the (±2, ±2) leap to capture the black queen blocking your attack.',
      setup: [
        { r: 9, c: 4, type: 'rey' as PieceType, color: 'blanca' as PieceColor },
        { r: 0, c: 2, type: 'rey' as PieceType, color: 'negra' as PieceColor },
        { r: 5, c: 5, type: 'caballo' as PieceType, color: 'blanca' as PieceColor },
        { r: 4, c: 4, type: 'peon' as PieceType, color: 'negra' as PieceColor },
        { r: 3, c: 3, type: 'dama' as PieceType, color: 'negra' as PieceColor },
      ],
      move: { fromRow: 5, fromCol: 5, toRow: 3, toCol: 3 },
    },
    {
      title: { es: 'Triple impulso con jaque', en: 'Checking Triple Surge' },
      instEs: 'Aplica el arranque de 3 casillas desde f2 hasta f5 para dar jaque directo al rey enemigo.',
      instEn: 'Use the 3-square surge from f2 to f5 to deliver a direct check.',
      setup: [
        { r: 9, c: 4, type: 'rey' as PieceType, color: 'blanca' as PieceColor },
        { r: 4, c: 6, type: 'rey' as PieceType, color: 'negra' as PieceColor },
        { r: 8, c: 5, type: 'peon' as PieceType, color: 'blanca' as PieceColor },
      ],
      move: { fromRow: 8, fromCol: 5, toRow: 5, toCol: 5 },
    },
    {
      title: { es: 'Ruptura del Perro Guardián', en: 'Guardian Dog Breakthrough' },
      instEs: 'Avanza tu perro 2 casillas para capturar la torre que custodia la defensa negra.',
      instEn: 'Step your dog 2 squares to capture the rook guarding black’s defense.',
      setup: [
        { r: 9, c: 4, type: 'rey' as PieceType, color: 'blanca' as PieceColor },
        { r: 0, c: 4, type: 'rey' as PieceType, color: 'negra' as PieceColor },
        { r: 5, c: 3, type: 'perro' as PieceType, color: 'blanca' as PieceColor },
        { r: 3, c: 5, type: 'torre' as PieceType, color: 'negra' as PieceColor },
      ],
      move: { fromRow: 5, fromCol: 3, toRow: 3, toCol: 5 },
    },
    {
      title: { es: 'Diagonal imparable', en: 'Unstoppable Diagonal' },
      instEs: 'Tu alfil ve todo el tablero 10x10: captura la dama negra en j9 desde b1.',
      instEn: 'Your bishop spans the whole 10x10 board: capture the black queen on j9 from b1.',
      setup: [
        { r: 9, c: 4, type: 'rey' as PieceType, color: 'blanca' as PieceColor },
        { r: 0, c: 0, type: 'rey' as PieceType, color: 'negra' as PieceColor },
        { r: 9, c: 1, type: 'alfil' as PieceType, color: 'blanca' as PieceColor },
        { r: 1, c: 9, type: 'dama' as PieceType, color: 'negra' as PieceColor },
      ],
      move: { fromRow: 9, fromCol: 1, toRow: 1, toCol: 9 },
    },
    {
      title: { es: 'Torre en séptima y décima', en: 'Tenth-Rank Invasion' },
      instEs: 'Invade la décima fila con tu torre en c10 para capturar la dama y dar jaque.',
      instEn: 'Invade the 10th rank with your rook on c10 to capture the queen with check.',
      setup: [
        { r: 9, c: 4, type: 'rey' as PieceType, color: 'blanca' as PieceColor },
        { r: 0, c: 7, type: 'rey' as PieceType, color: 'negra' as PieceColor },
        { r: 5, c: 2, type: 'torre' as PieceType, color: 'blanca' as PieceColor },
        { r: 0, c: 2, type: 'dama' as PieceType, color: 'negra' as PieceColor },
      ],
      move: { fromRow: 5, fromCol: 2, toRow: 0, toCol: 2 },
    },
    {
      title: { es: 'Coronación decisiva en b10', en: 'Winning Promotion on b10' },
      instEs: 'Corona tu peón en b10 y da jaque al rey negro situado en g10.',
      instEn: 'Promote your pawn on b10 with check against the black king on g10.',
      setup: [
        { r: 9, c: 4, type: 'rey' as PieceType, color: 'blanca' as PieceColor },
        { r: 0, c: 6, type: 'rey' as PieceType, color: 'negra' as PieceColor },
        { r: 1, c: 1, type: 'peon' as PieceType, color: 'blanca' as PieceColor },
      ],
      move: { fromRow: 1, fromCol: 1, toRow: 0, toCol: 1 },
    },
    {
      title: { es: 'Coordinación Real Perro + Dama', en: 'Royal Dog & Queen Coordination' },
      instEs: 'Cierra la partida en 1 movimiento llevando la dama a b9 defendida por tu perro en d7.',
      instEn: 'Finish the match in 1 move by placing the queen on b9 defended by your dog on d7.',
      setup: [
        { r: 9, c: 4, type: 'rey' as PieceType, color: 'blanca' as PieceColor },
        { r: 0, c: 0, type: 'rey' as PieceType, color: 'negra' as PieceColor },
        { r: 3, c: 3, type: 'perro' as PieceType, color: 'blanca' as PieceColor },
        { r: 5, c: 1, type: 'dama' as PieceType, color: 'blanca' as PieceColor },
      ],
      move: { fromRow: 5, fromCol: 1, toRow: 1, toCol: 1 },
    },
    {
      title: { es: 'Gran Final Saikumathon (Nivel 100)', en: 'Grand Saikumathon Finale (Level 100)' },
      instEs: '¡Nivel 100! Demuestra todo lo aprendido: da jaque mate definitivo con el Perro Guardián y la Torre en b9.',
      instEn: 'Level 100! Prove your mastery with the decisive Guardian Dog & Rook checkmate on b9.',
      setup: [
        { r: 9, c: 4, type: 'rey' as PieceType, color: 'blanca' as PieceColor },
        { r: 0, c: 0, type: 'rey' as PieceType, color: 'negra' as PieceColor },
        { r: 1, c: 2, type: 'peon' as PieceType, color: 'negra' as PieceColor },
        { r: 2, c: 2, type: 'caballo' as PieceType, color: 'blanca' as PieceColor },
        { r: 3, c: 1, type: 'perro' as PieceType, color: 'blanca' as PieceColor },
        { r: 7, c: 1, type: 'torre' as PieceType, color: 'blanca' as PieceColor },
      ],
      move: { fromRow: 3, fromCol: 1, toRow: 1, toCol: 1 },
    },
  ].map((item) => ({
    title: item.title,
    instruction: { es: item.instEs, en: item.instEn },
    hint: {
      es: `Ejecuta ${sq(item.move.fromRow, item.move.fromCol)} → ${sq(item.move.toRow, item.move.toCol)}.`,
      en: `Play ${sq(item.move.fromRow, item.move.fromCol)} → ${sq(item.move.toRow, item.move.toCol)}.`,
    },
    successNote: { es: '¡Jugada de Gran Maestro Saikumathon!', en: 'Grandmaster Saikumathon move!' },
    playerColor: 'blanca' as PieceColor,
    setup: item.setup,
    expectedMove: item.move,
    kingMoved: item.kingMoved,
    rookMoved: item.rookMoved,
  })),
];

export const LEARNING_UNITS: LearningUnit[] = [
  createUnit(
    1,
    'unit-1-peon',
    { es: 'El Peón Veloz', en: 'The Fast Pawn' },
    {
      es: 'Arranque de hasta 3 casillas y capturas en el tablero 10x10',
      en: 'Up to 3-square surges and captures on the 10x10 board',
    },
    100,
    60,
    unit1Lessons
  ),
  createUnit(
    2,
    'unit-2-perro',
    { es: 'El Perro Guardián', en: 'The Guardian Dog' },
    {
      es: '1 o 2 pasos en 8 direcciones sin saltar piezas',
      en: '1 or 2 steps in 8 directions without jumping',
    },
    120,
    70,
    unit2Lessons
  ),
  createUnit(
    3,
    'unit-3-caballo',
    { es: 'Salto del Caballo Saikuma', en: 'Saikuma Knight Leap' },
    {
      es: 'Saltos exactos de 2 casillas en diagonal (±2, ±2)',
      en: 'Exact 2-square diagonal leaps (±2, ±2)',
    },
    130,
    80,
    unit3Lessons
  ),
  createUnit(
    4,
    'unit-4-alfil',
    { es: 'El Alfil Imperial', en: 'The Imperial Bishop' },
    {
      es: 'Control de grandes diagonales de 10 casillas',
      en: 'Control of sweeping 10-square diagonals',
    },
    130,
    80,
    unit4Lessons
  ),
  createUnit(
    5,
    'unit-5-enroque',
    { es: 'La Torre y el Enroque', en: 'Rook & Castling' },
    {
      es: 'Enroque propio de Saikumathon (e→b / a→c) y columnas abiertas',
      en: 'Saikumathon castling (e→b / a→c) and open files',
    },
    150,
    90,
    unit5Lessons
  ),
  createUnit(
    6,
    'unit-6-dama',
    { es: 'La Dama Soberana', en: 'The Sovereign Queen' },
    {
      es: 'Dominio total de filas, columnas y diagonales 10x10',
      en: 'Total command of 10x10 ranks, files, and diagonals',
    },
    150,
    90,
    unit6Lessons
  ),
  createUnit(
    7,
    'unit-7-defensa',
    { es: 'Tácticas del Rey y Defensa', en: 'King Safety & Defense' },
    {
      es: 'Escapar de jaques, bloquear ataques y contraatacar',
      en: 'Escape checks, block attacks, and counterstrike',
    },
    160,
    100,
    unit7Lessons
  ),
  createUnit(
    8,
    'unit-8-dobles',
    { es: 'Ataques Dobles y Clavadas', en: 'Forks & Pins' },
    {
      es: 'Combinaciones tácticas para ganar material decisivo',
      en: 'Tactical combinations to win decisive material',
    },
    180,
    110,
    unit8Lessons
  ),
  createUnit(
    9,
    'unit-9-mates',
    { es: 'Redes de Jaque Mate', en: 'Checkmate Nets' },
    {
      es: 'Remates limpios en 1 jugada con todas las piezas',
      en: 'Clean checkmates in 1 move with every piece',
    },
    200,
    120,
    unit9Lessons
  ),
  createUnit(
    10,
    'unit-10-maestria',
    { es: 'Maestría Saikumathon 10×10', en: 'Saikumathon 10×10 Mastery' },
    {
      es: 'Desafíos finales hasta el Nivel 100',
      en: 'Final mastery challenges up to Level 100',
    },
    250,
    150,
    unit10Lessons
  ),
];

const BASE_DAILY_CHALLENGES: DailyChallenge[] = [
  {
    id: 'dc-dog-mate',
    category: 'mate_dog',
    indexNumber: 1,
    title: { es: 'Asalto del Guardián', en: 'Guardian Strike' },
    prompt: {
      es: 'Encuentra el jaque mate en 1 jugada usando la movilidad de dos pasos del Perro Guardián.',
      en: 'Find checkmate in 1 move using the two-step reach of the Guardian Dog.',
    },
    hint: {
      es: 'El rey negro en a10 no puede escapar si el perro salta a b9 protegido por la torre en b4.',
      en: 'The black king on a10 cannot escape if the dog moves to b9 supported by the rook on b4.',
    },
    difficulty: { es: 'Táctico · Mate en 1', en: 'Tactical · Mate in 1' },
    coinsReward: 60,
    xpReward: 50,
    playerColor: 'blanca',
    setup: [
      { r: 9, c: 4, type: 'rey', color: 'blanca' },
      { r: 0, c: 0, type: 'rey', color: 'negra' },
      { r: 1, c: 2, type: 'peon', color: 'negra' },
      { r: 3, c: 1, type: 'perro', color: 'blanca' },
      { r: 6, c: 1, type: 'torre', color: 'blanca' },
    ],
    solutions: [{ fromRow: 3, fromCol: 1, toRow: 1, toCol: 1 }],
  },
  {
    id: 'dc-knight-fork',
    category: 'fork',
    indexNumber: 2,
    title: { es: 'Doble del Caballo Saikuma', en: 'Saikuma Knight Fork' },
    prompt: {
      es: 'Salta en diagonal (±2, ±2) para dar jaque al rey negro y amenazar a la dama.',
      en: 'Leap diagonally (±2, ±2) to check the black king and fork the queen.',
    },
    hint: {
      es: 'Desde d5, salta con el caballo a f7.',
      en: 'From d5, leap your knight to f7.',
    },
    difficulty: { es: 'Intermedio · Doble ataque', en: 'Intermediate · Fork' },
    coinsReward: 75,
    xpReward: 65,
    playerColor: 'blanca',
    setup: [
      { r: 9, c: 4, type: 'rey', color: 'blanca' },
      { r: 1, c: 4, type: 'rey', color: 'negra' },
      { r: 1, c: 6, type: 'dama', color: 'negra' },
      { r: 5, c: 3, type: 'caballo', color: 'blanca' },
    ],
    solutions: [{ fromRow: 5, fromCol: 3, toRow: 3, toCol: 5 }],
  },
  {
    id: 'dc-pawn-surge',
    category: 'surge_promo',
    indexNumber: 3,
    title: { es: 'Emboscada del Peón Veloz', en: 'Fast Pawn Ambush' },
    prompt: {
      es: 'Aprovecha la regla única de 3 casillas del peón inicial para dar un jaque mortal apoyado por el alfil.',
      en: 'Use the unique 3-square starting pawn push to deliver a decisive check supported by your bishop.',
    },
    hint: {
      es: 'Avanza el peón de d2 tres casillas hasta d5.',
      en: 'Advance your starting pawn 3 squares from d2 to d5.',
    },
    difficulty: { es: 'Astucia · Regla 10x10', en: 'Clever · 10x10 Rule' },
    coinsReward: 80,
    xpReward: 70,
    playerColor: 'blanca',
    setup: [
      { r: 9, c: 4, type: 'rey', color: 'blanca' },
      { r: 4, c: 4, type: 'rey', color: 'negra' },
      { r: 8, c: 3, type: 'peon', color: 'blanca' },
      { r: 7, c: 1, type: 'alfil', color: 'blanca' },
      { r: 3, c: 3, type: 'peon', color: 'negra' },
      { r: 3, c: 5, type: 'peon', color: 'negra' },
    ],
    solutions: [{ fromRow: 8, fromCol: 3, toRow: 5, toCol: 3 }],
  },
  {
    id: 'dc-queen-pin',
    category: 'mate_heavy',
    indexNumber: 4,
    title: { es: 'Remate en la Décima Fila', en: 'Back-Rank Finish' },
    prompt: {
      es: 'Encuentra la única jugada ganadora que da jaque mate inmediato en la última fila.',
      en: 'Find the only winning move that delivers instant back-rank checkmate.',
    },
    hint: {
      es: 'Sube la torre blanca de a2 hasta a10.',
      en: 'Slide your rook from a2 all the way to a10.',
    },
    difficulty: { es: 'Clásico · Mate en 1', en: 'Classic · Mate in 1' },
    coinsReward: 65,
    xpReward: 55,
    playerColor: 'blanca',
    setup: [
      { r: 9, c: 4, type: 'rey', color: 'blanca' },
      { r: 0, c: 7, type: 'rey', color: 'negra' },
      { r: 1, c: 6, type: 'peon', color: 'negra' },
      { r: 1, c: 7, type: 'peon', color: 'negra' },
      { r: 1, c: 8, type: 'peon', color: 'negra' },
      { r: 8, c: 0, type: 'torre', color: 'blanca' },
    ],
    solutions: [{ fromRow: 8, fromCol: 0, toRow: 0, toCol: 0 }],
  },
];

export const DAILY_CHALLENGES: DailyChallenge[] = [
  ...BASE_DAILY_CHALLENGES,
  ...generateHardDailyChallenges(996),
];

export function getTodayChallengeIndex(date = new Date()): number {
  const utcDay = Math.floor(date.getTime() / 86400000);
  return Math.abs(utcDay) % DAILY_CHALLENGES.length;
}

export function getTodayDateKey(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}
