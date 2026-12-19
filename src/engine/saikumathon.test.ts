import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyMove,
  createEmptyBoard,
  createInitialGameState,
  getLegalMovesForPiece,
  isKingInCheck,
} from './saikumathon.ts';
import { chooseBotMove } from './bots.ts';
import { DAILY_CHALLENGES, LEARNING_UNITS, buildBoardFromSetup } from './curriculum.ts';

test('initial board has 10x10 setup with Perro Guardián on c/h files', () => {
  const state = createInitialGameState();
  assert.equal(state.board.length, 10);
  assert.equal(state.board[0].length, 10);
  assert.equal(state.board[9][2]?.type, 'perro');
  assert.equal(state.board[9][7]?.type, 'perro');
  assert.equal(state.board[9][4]?.type, 'rey');
  assert.equal(state.board[9][5]?.type, 'dama');
  assert.equal(state.board[0][4]?.type, 'rey');
});

test('pawn on starting row can move 1, 2, or 3 squares forward', () => {
  const state = createInitialGameState();
  const moves = getLegalMovesForPiece(8, 4, state);
  const targets = moves.map((m) => `${m.row},${m.col}`).sort();
  assert.deepEqual(targets, ['5,4', '6,4', '7,4']);
});

test('caballo in Saikumathon leaps exactly (±2, ±2) diagonally over pieces', () => {
  const state = createInitialGameState();
  // White caballo at (9,1) should leap to (7,3) over pawn at (8,2)
  const moves = getLegalMovesForPiece(9, 1, state);
  assert.equal(moves.some((m) => m.row === 7 && m.col === 3), true);
  // Does NOT move in standard chess L-shape (7,2)
  assert.equal(moves.some((m) => m.row === 7 && m.col === 2), false);
});

test('perro moves 1 or 2 squares in 8 directions and cannot jump blocking piece', () => {
  const board = createEmptyBoard();
  board[9][4] = { type: 'rey', color: 'blanca' };
  board[0][4] = { type: 'rey', color: 'negra' };
  board[5][5] = { type: 'perro', color: 'blanca' };
  board[4][5] = { type: 'peon', color: 'blanca' }; // blocks straight up 2 steps (3,5)

  const state = {
    board,
    currentPlayer: 'blanca' as const,
    captured: { blanca: [], negra: [] },
    kingMoved: { blanca: true, negra: true },
    rookMoved: { blanca: true, negra: true },
    history: [],
    status: 'playing' as const,
    winner: null,
  };

  const moves = getLegalMovesForPiece(5, 5, state);
  assert.equal(moves.some((m) => m.row === 3 && m.col === 5), false);
  assert.equal(moves.some((m) => m.row === 3 && m.col === 7), true);
  assert.equal(moves.some((m) => m.row === 7 && m.col === 5), true);
});

test('Saikumathon castling moves king from col 4 to col 1 and rook from col 0 to col 2', () => {
  const board = createEmptyBoard();
  board[9][0] = { type: 'torre', color: 'blanca' };
  board[9][4] = { type: 'rey', color: 'blanca' };
  board[0][4] = { type: 'rey', color: 'negra' };

  const state = {
    board,
    currentPlayer: 'blanca' as const,
    captured: { blanca: [], negra: [] },
    kingMoved: { blanca: false, negra: false },
    rookMoved: { blanca: false, negra: false },
    history: [],
    status: 'playing' as const,
    winner: null,
  };

  const res = applyMove(state, 9, 4, 9, 1);
  assert.equal(res.valid, true);
  assert.equal(res.isCastling, true);
  assert.equal(res.nextState.board[9][1]?.type, 'rey');
  assert.equal(res.nextState.board[9][2]?.type, 'torre');
  assert.equal(res.nextState.board[9][0], null);
  assert.equal(res.nextState.board[9][4], null);
});

test('all 5 bot levels return legal moves on starting board', () => {
  const state = createInitialGameState();
  for (const level of [1, 2, 3, 4, 5] as const) {
    const move = chooseBotMove(state, level);
    assert.ok(move, `Bot level ${level} should return a move`);
    const res = applyMove(state, move.fromRow, move.fromCol, move.toRow, move.toCol);
    assert.equal(res.valid, true, `Bot level ${level} move should be legal`);
  }
});

test('all 100 learning lessons and daily challenges have valid expected moves', () => {
  assert.equal(LEARNING_UNITS.length, 10, 'Academy should have 10 units');
  let totalLessons = 0;

  for (const unit of LEARNING_UNITS) {
    assert.equal(unit.lessons.length, 10, `Unit ${unit.unitNumber} should have 10 lessons`);
    for (const lesson of unit.lessons) {
      totalLessons++;
      const state = {
        board: buildBoardFromSetup(lesson.setup),
        currentPlayer: lesson.playerColor,
        captured: { blanca: [], negra: [] },
        kingMoved: lesson.kingMoved ?? { blanca: true, negra: true },
        rookMoved: lesson.rookMoved ?? { blanca: true, negra: true },
        history: [],
        status: 'playing' as const,
        winner: null,
      };
      const { fromRow, fromCol, toRow, toCol } = lesson.expectedMove;
      const res = applyMove(state, fromRow, fromCol, toRow, toCol);
      assert.equal(
        res.valid,
        true,
        `Lesson ${lesson.id} (Level ${lesson.levelNumber}) expected move (${fromRow},${fromCol})->(${toRow},${toCol}) must be valid`
      );
      if (unit.unitNumber === 9) {
        assert.equal(
          res.nextState.status,
          'checkmate',
          `Unit 9 mate puzzle ${lesson.id} must end in checkmate`
        );
      }
    }
  }
  assert.equal(totalLessons, 100, 'Academy must contain exactly 100 interactive levels');

  assert.equal(DAILY_CHALLENGES.length, 1000, 'Should provide 1,000 daily challenges');
  for (const dc of DAILY_CHALLENGES) {
    const state = {
      board: buildBoardFromSetup(dc.setup),
      currentPlayer: dc.playerColor,
      captured: { blanca: [], negra: [] },
      kingMoved: dc.kingMoved ?? { blanca: true, negra: true },
      rookMoved: dc.rookMoved ?? { blanca: true, negra: true },
      history: [],
      status: 'playing' as const,
      winner: null,
    };
    assert.equal(
      isKingInCheck(dc.playerColor, state.board),
      false,
      `Challenge ${dc.id} must not start with player king in check`
    );
    const sol = dc.solutions[0];
    const res = applyMove(state, sol.fromRow, sol.fromCol, sol.toRow, sol.toCol);
    assert.equal(res.valid, true, `Daily challenge ${dc.id} solution must be valid`);
    if (
      dc.id === 'dc-dog-mate' ||
      dc.id === 'dc-queen-pin' ||
      dc.category === 'mate_dog' ||
      dc.category === 'mate_knight' ||
      dc.category === 'mate_heavy'
    ) {
      assert.equal(res.nextState.status, 'checkmate', `Challenge ${dc.id} should deliver checkmate`);
    }
    if (dc.id === 'dc-pawn-surge') {
      assert.equal(isKingInCheck('negra', res.nextState.board), true);
    }
  }
});
