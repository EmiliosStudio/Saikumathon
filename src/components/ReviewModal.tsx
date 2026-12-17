import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import {
  BOARD_SIZE,
  CAPTURE_ORDER,
  formatMoveNotation,
  getMoveQualityIcon,
} from '../engine/saikumathon.ts';
import type { GameState } from '../engine/saikumathon.ts';
import { TRANSLATIONS } from '../i18n/translations.ts';
import type { Lang } from '../i18n/translations.ts';

interface ReviewModalProps {
  gameState: GameState;
  lang: Lang;
  onClose: () => void;
}

export const ReviewModal: React.FC<ReviewModalProps> = ({ gameState, lang, onClose }) => {
  const t = TRANSLATIONS[lang];
  const steps = useMemo(() => {
    return [
      ...gameState.history,
      {
        board: gameState.board,
        currentPlayer: gameState.currentPlayer,
        captured: gameState.captured,
        kingMoved: gameState.kingMoved,
        rookMoved: gameState.rookMoved,
        moveMeta: null,
      },
    ];
  }, [gameState]);

  const [idx, setIdx] = useState(0);
  const total = Math.max(0, steps.length - 1);
  const snap = steps[idx];
  const prevSnap = idx > 0 ? steps[idx - 1] : undefined;
  const lastMeta = prevSnap?.moveMeta ?? null;
  const qualityIcon = idx > 0 ? getMoveQualityIcon(lastMeta, prevSnap, snap) : null;

  const movePairs = useMemo(() => {
    const pairs: Array<{
      num: number;
      whiteIdx: number;
      whiteText: string;
      blackIdx?: number;
      blackText?: string;
    }> = [];
    for (let i = 1; i <= total; i += 2) {
      const wMeta = steps[i - 1]?.moveMeta;
      const bMeta = i + 1 <= total ? steps[i]?.moveMeta : null;
      pairs.push({
        num: Math.floor((i - 1) / 2) + 1,
        whiteIdx: i,
        whiteText: wMeta ? formatMoveNotation(wMeta, lang) : '—',
        blackIdx: bMeta ? i + 1 : undefined,
        blackText: bMeta ? formatMoveNotation(bMeta, lang) : undefined,
      });
    }
    return pairs;
  }, [steps, total, lang]);

  return (
    <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4">
      <div className="bg-[#1b1915] border border-white/10 rounded-xl p-5 max-w-3xl w-full shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display font-bold tracking-tight text-xl text-[#f5f2eb]">
            {t.play.reviewGame}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.info.closeBtn}
            className="p-2 rounded-lg text-neutral-300 hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex flex-col md:flex-row gap-6 items-start">
          <div className="flex flex-col items-center gap-2 mx-auto">
            <div className="flex flex-wrap gap-1 min-h-[24px] w-[320px]">
              {[...snap.captured.negra]
                .sort((a, b) => CAPTURE_ORDER.indexOf(a) - CAPTURE_ORDER.indexOf(b))
                .map((type, i) => (
                  <img
                    key={`rn-${i}`}
                    src={`./assets/blanca-${type}.png`}
                    alt={type}
                    className="w-4 h-4 object-contain"
                  />
                ))}
            </div>

            <div
              className="grid grid-cols-10 grid-rows-10 w-full max-w-[320px] aspect-square p-[5%] border-2 border-black relative"
              style={{
                backgroundImage: "url('./tableros/tablero_numerado.png')",
                backgroundSize: '100% 100%',
              }}
            >
              {Array.from({ length: BOARD_SIZE }).map((_, r) =>
                Array.from({ length: BOARD_SIZE }).map((__, c) => {
                  const piece = snap.board[r][c];
                  const isDest =
                    lastMeta && !lastMeta.isCastling && lastMeta.toRow === r && lastMeta.toCol === c;
                  return (
                    <div
                      key={`${r}-${c}`}
                      className={`relative flex items-center justify-center ${
                        isDest ? 'bg-amber-400/35' : ''
                      }`}
                    >
                      {piece && (
                        <img
                          src={`./assets/${piece.color}-${piece.type}.png`}
                          alt={`${piece.color} ${piece.type}`}
                          className="w-[92%] h-[92%] object-contain"
                        />
                      )}
                      {isDest && qualityIcon && (
                        <img
                          src={`./assets/icons/${qualityIcon}.png`}
                          alt={qualityIcon}
                          className="absolute -top-1 -right-1 w-4 h-4 z-10 pointer-events-none"
                        />
                      )}
                    </div>
                  );
                })
              )}
            </div>

            <div className="flex flex-wrap gap-1 min-h-[24px] w-[320px]">
              {[...snap.captured.blanca]
                .sort((a, b) => CAPTURE_ORDER.indexOf(a) - CAPTURE_ORDER.indexOf(b))
                .map((type, i) => (
                  <img
                    key={`rb-${i}`}
                    src={`./assets/negra-${type}.png`}
                    alt={type}
                    className="w-4 h-4 object-contain"
                  />
                ))}
            </div>

            <div className="flex items-center gap-3 mt-1">
              <button
                type="button"
                disabled={idx <= 0}
                onClick={() => setIdx((v) => Math.max(0, v - 1))}
                aria-label="Previous move"
                className="px-3 py-1.5 rounded-lg bg-[#25221b] border border-white/15 disabled:opacity-35 hover:bg-white/10"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="font-mono-num text-sm min-w-[140px] text-center">
                {idx === 0 ? t.play.initialPosition : t.play.reviewCounter(idx, total)}
              </span>
              <button
                type="button"
                disabled={idx >= total}
                onClick={() => setIdx((v) => Math.min(total, v + 1))}
                aria-label="Next move"
                className="px-3 py-1.5 rounded-lg bg-[#25221b] border border-white/15 disabled:opacity-35 hover:bg-white/10"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 w-full max-h-[370px] overflow-y-auto bg-[#14120f] border border-white/10 rounded-lg p-3">
            {movePairs.length === 0 ? (
              <p className="text-sm text-neutral-400 text-center py-8">{t.play.initialPosition}</p>
            ) : (
              <div className="space-y-1">
                {movePairs.map((pair) => (
                  <div key={pair.num} className="grid grid-cols-[28px_1fr_1fr] gap-2 items-center text-sm">
                    <span className="font-mono-num text-xs text-neutral-500 text-right">{pair.num}.</span>
                    <button
                      type="button"
                      onClick={() => setIdx(pair.whiteIdx)}
                      className={`text-left px-2 py-1 rounded truncate ${
                        idx === pair.whiteIdx
                          ? 'bg-[#d4a843]/25 text-[#f5f2eb] font-semibold'
                          : 'text-neutral-300 hover:bg-white/5'
                      }`}
                    >
                      {pair.whiteText}
                    </button>
                    {pair.blackIdx !== undefined ? (
                      <button
                        type="button"
                        onClick={() => setIdx(pair.blackIdx!)}
                        className={`text-left px-2 py-1 rounded truncate ${
                          idx === pair.blackIdx
                            ? 'bg-[#d4a843]/25 text-[#f5f2eb] font-semibold'
                            : 'text-neutral-300 hover:bg-white/5'
                        }`}
                      >
                        {pair.blackText}
                      </button>
                    ) : (
                      <span />
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
