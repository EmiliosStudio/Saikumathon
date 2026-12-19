import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BOARD_SIZE,
  CAPTURE_ORDER,
  COL_LETTERS,
  findKing,
  getLegalMovesForPiece,
  isKingInCheck,
} from '../engine/saikumathon.ts';
import type { BoardGrid, MoveCandidate, PieceColor, PieceType } from '../engine/saikumathon.ts';

interface SaikumathonBoardProps {
  board: BoardGrid;
  currentPlayer: PieceColor;
  kingMoved: { blanca: boolean; negra: boolean };
  rookMoved: { blanca: boolean; negra: boolean };
  captured: { blanca: PieceType[]; negra: PieceType[] };
  onMove: (fromRow: number, fromCol: number, toRow: number, toCol: number) => boolean | void;
  allowedColor?: PieceColor | 'both' | 'none';
  flipped?: boolean;
  lastMove?: { fromRow: number; fromCol: number; toRow: number; toCol: number } | null;
  illegalSquare?: { row: number; col: number } | null;
  hintSquare?: { fromRow: number; fromCol: number; toRow: number; toCol: number } | null;
  sizePx?: number;
  showCaptured?: boolean;
}

export const SaikumathonBoard: React.FC<SaikumathonBoardProps> = ({
  board,
  currentPlayer,
  kingMoved,
  rookMoved,
  captured,
  onMove,
  allowedColor = 'both',
  flipped = false,
  lastMove = null,
  illegalSquare = null,
  hintSquare = null,
  sizePx = 460,
  showCaptured = true,
}) => {
  const [selected, setSelected] = useState<{ row: number; col: number } | null>(null);
  const [dragFrom, setDragFrom] = useState<{ row: number; col: number } | null>(null);
  const [animMove, setAnimMove] = useState<{
    key: string;
    toRow: number;
    toCol: number;
    dx: number;
    dy: number;
    active: boolean;
  } | null>(null);
  const lastMoveKeyRef = useRef<string>('');
  const animTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!lastMove) {
      lastMoveKeyRef.current = '';
      setAnimMove(null);
      return;
    }
    const key = `${lastMove.fromRow}-${lastMove.fromCol}-${lastMove.toRow}-${lastMove.toCol}`;
    if (key === lastMoveKeyRef.current) return;
    lastMoveKeyRef.current = key;

    const dx = (lastMove.fromCol - lastMove.toCol) * 100;
    const dy = (lastMove.fromRow - lastMove.toRow) * 100;
    if (dx === 0 && dy === 0) return;

    if (animTimerRef.current) clearTimeout(animTimerRef.current);
    setAnimMove({ key, toRow: lastMove.toRow, toCol: lastMove.toCol, dx, dy, active: false });

    const raf1 = requestAnimationFrame(() => {
      const raf2 = requestAnimationFrame(() => {
        setAnimMove((prev) => (prev && prev.key === key ? { ...prev, active: true } : prev));
      });
      animTimerRef.current = setTimeout(() => {
        cancelAnimationFrame(raf2);
        setAnimMove((prev) => (prev && prev.key === key ? null : prev));
      }, 280);
    });

    return () => {
      cancelAnimationFrame(raf1);
      if (animTimerRef.current) clearTimeout(animTimerRef.current);
    };
  }, [lastMove?.fromRow, lastMove?.fromCol, lastMove?.toRow, lastMove?.toCol]);

  const canInteractWithColor = (color: PieceColor): boolean => {
    if (allowedColor === 'none') return false;
    if (allowedColor === 'both') return color === currentPlayer;
    return color === currentPlayer && color === allowedColor;
  };

  const possibleMoves = useMemo<MoveCandidate[]>(() => {
    if (!selected) return [];
    const piece = board[selected.row]?.[selected.col];
    if (!piece || !canInteractWithColor(piece.color)) return [];
    return getLegalMovesForPiece(selected.row, selected.col, {
      board,
      kingMoved,
      rookMoved,
    });
  }, [selected, board, kingMoved, rookMoved, currentPlayer, allowedColor]);

  const checkKingPos = useMemo(() => {
    if (isKingInCheck(currentPlayer, board)) {
      return findKing(currentPlayer, board);
    }
    return null;
  }, [board, currentPlayer]);

  const handleSquareClick = (r: number, c: number) => {
    if (selected) {
      const targetMove = possibleMoves.find((m) => m.row === r && m.col === c);
      if (targetMove) {
        onMove(selected.row, selected.col, r, c);
        setSelected(null);
        return;
      }
    }

    const piece = board[r][c];
    if (piece && canInteractWithColor(piece.color)) {
      setSelected({ row: r, col: c });
    } else {
      setSelected(null);
    }
  };

  const sortedCaptured = (collectorColor: PieceColor) =>
    [...captured[collectorColor]].sort(
      (a, b) => CAPTURE_ORDER.indexOf(a) - CAPTURE_ORDER.indexOf(b)
    );

  const topColor: PieceColor = flipped ? 'blanca' : 'negra';
  const bottomColor: PieceColor = flipped ? 'negra' : 'blanca';
  const topCaptured = sortedCaptured(topColor);
  const bottomCaptured = sortedCaptured(bottomColor);

  return (
    <div className="flex flex-col items-center select-none w-full" style={{ maxWidth: sizePx }}>
      {showCaptured && (
        <div
          className="flex flex-wrap items-center gap-1 min-h-[28px] px-2 py-1 w-full"
          style={{ maxWidth: sizePx }}
        >
          {topCaptured.map((type, idx) => (
            <img
              key={`${topColor}-cap-${idx}`}
              src={`./assets/${topColor === 'blanca' ? 'negra' : 'blanca'}-${type}.png`}
              alt={type}
              className="w-5 h-5 object-contain"
            />
          ))}
        </div>
      )}

      <div
        data-testid="saikumathon-board"
        className={`relative grid grid-cols-10 grid-rows-10 aspect-square w-full border-2 border-black shadow-2xl shrink-0 transition-transform duration-500 ${
          flipped ? 'rotate-180' : ''
        }`}
        style={{
          maxWidth: sizePx,
          padding: '5%',
          backgroundImage: "url('./tableros/tablero_numerado.png')",
          backgroundSize: '100% 100%',
        }}
      >
        {Array.from({ length: BOARD_SIZE }).map((_, r) =>
          Array.from({ length: BOARD_SIZE }).map((__, c) => {
            const piece = board[r][c];
            const isSelected = selected?.row === r && selected?.col === c;
            const candidate = possibleMoves.find((m) => m.row === r && m.col === c);
            const isCheck = checkKingPos?.r === r && checkKingPos?.c === c;
            const isLast =
              lastMove &&
              ((lastMove.fromRow === r && lastMove.fromCol === c) ||
                (lastMove.toRow === r && lastMove.toCol === c));
            const isIllegal = illegalSquare?.row === r && illegalSquare?.col === c;
            const isHintFrom = hintSquare?.fromRow === r && hintSquare?.fromCol === c;
            const isHintTo = hintSquare?.toRow === r && hintSquare?.toCol === c;
            const squareCoord = `${COL_LETTERS[c]}${10 - r}`;

            return (
              <button
                key={`${r}-${c}`}
                type="button"
                aria-label={`${squareCoord}${piece ? ` ${piece.color} ${piece.type}` : ''}`}
                data-square={squareCoord}
                onClick={() => handleSquareClick(r, c)}
                onDragOver={(e) => {
                  if (!dragFrom) return;
                  const dragMoves = getLegalMovesForPiece(dragFrom.row, dragFrom.col, {
                    board,
                    kingMoved,
                    rookMoved,
                  });
                  if (dragMoves.some((m) => m.row === r && m.col === c)) {
                    e.preventDefault();
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (!dragFrom) return;
                  onMove(dragFrom.row, dragFrom.col, r, c);
                  setDragFrom(null);
                  setSelected(null);
                }}
                className={`relative w-full h-full flex items-center justify-center p-0 border-0 bg-transparent focus-visible:outline-2 focus-visible:outline-[#d4a843] ${
                  isSelected ? 'selected-square' : ''
                } ${isLast ? 'last-move-square' : ''} ${
                  isHintFrom || isHintTo ? 'ring-2 ring-inset ring-emerald-400 bg-emerald-500/20' : ''
                }`}
              >
                {candidate && !candidate.isCapture && (
                  <span
                    className={`absolute w-[32%] h-[32%] rounded-full bg-neutral-700/55 pointer-events-none z-[1] ${
                      flipped ? 'rotate-180' : ''
                    }`}
                  />
                )}
                {candidate && candidate.isCapture && (
                  <span
                    className={`absolute w-[84%] h-[84%] rounded-full border-4 border-neutral-700/55 pointer-events-none z-[1] ${
                      flipped ? 'rotate-180' : ''
                    }`}
                  />
                )}
                {piece && (() => {
                  const isAnimating = animMove?.toRow === r && animMove?.toCol === c;
                  const slideStyle: React.CSSProperties | undefined = isAnimating
                    ? {
                        transform: animMove.active
                          ? 'translate(0%, 0%)'
                          : `translate(${animMove.dx}%, ${animMove.dy}%)`,
                        transition: animMove.active
                          ? 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1)'
                          : 'none',
                        zIndex: 20,
                      }
                    : undefined;
                  return (
                    <span
                      style={slideStyle}
                      className={`relative w-full h-full flex items-center justify-center pointer-events-none ${
                        isAnimating ? 'z-20' : 'z-[3]'
                      }`}
                    >
                      <img
                        src={`./assets/${piece.color}-${piece.type}.png`}
                        alt={`${piece.color} ${piece.type}`}
                        draggable={canInteractWithColor(piece.color)}
                        onDragStart={() => {
                          if (!canInteractWithColor(piece.color)) return;
                          setDragFrom({ row: r, col: c });
                          setSelected({ row: r, col: c });
                        }}
                        onDragEnd={() => setDragFrom(null)}
                        className={`w-[92%] h-[92%] object-contain pointer-events-auto transition-transform duration-150 ${
                          flipped ? 'rotate-180' : ''
                        } ${
                          isCheck
                            ? 'piece-in-check'
                            : 'drop-shadow-[0_2px_3px_rgba(0,0,0,0.65)]'
                        } ${isIllegal ? 'illegal-move-animation' : ''}`}
                      />
                    </span>
                  );
                })()}
              </button>
            );
          })
        )}
      </div>

      {showCaptured && (
        <div
          className="flex flex-wrap items-center gap-1 min-h-[28px] px-2 py-1 w-full"
          style={{ maxWidth: sizePx }}
        >
          {bottomCaptured.map((type, idx) => (
            <img
              key={`${bottomColor}-cap-${idx}`}
              src={`./assets/${bottomColor === 'blanca' ? 'negra' : 'blanca'}-${type}.png`}
              alt={type}
              className="w-5 h-5 object-contain"
            />
          ))}
        </div>
      )}
    </div>
  );
};
