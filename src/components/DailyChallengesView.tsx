import React, { useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Coins,
  Flame,
  HelpCircle,
  RotateCcw,
  Shuffle,
} from 'lucide-react';
import {
  DAILY_CHALLENGES,
  buildBoardFromSetup,
  getTodayChallengeIndex,
  getTodayDateKey,
} from '../engine/curriculum.ts';
import type { DailyChallenge } from '../engine/curriculum.ts';
import { applyMove } from '../engine/saikumathon.ts';
import type { GameState } from '../engine/saikumathon.ts';
import { TRANSLATIONS } from '../i18n/translations.ts';
import type { Lang } from '../i18n/translations.ts';
import { playGameSound } from '../utils/sounds.ts';
import { SaikumathonBoard } from './SaikumathonBoard.tsx';

interface DailyChallengesViewProps {
  lang: Lang;
  streak: number;
  previousStreak?: number;
  completedChallenges: string[];
  isLoggedIn: boolean;
  onCompleteChallenge: (challengeId: string, isDaily: boolean) => Promise<void>;
  onOpenStore?: () => void;
}

type CategoryFilter = 'all' | NonNullable<DailyChallenge['category']>;

const PAGE_SIZE = 24;

function makeChallengeState(challenge: DailyChallenge): GameState {
  return {
    board: buildBoardFromSetup(challenge.setup),
    currentPlayer: challenge.playerColor,
    captured: { blanca: [], negra: [] },
    kingMoved: challenge.kingMoved ?? { blanca: true, negra: true },
    rookMoved: challenge.rookMoved ?? { blanca: true, negra: true },
    history: [],
    status: 'playing',
    winner: null,
  };
}

export const DailyChallengesView: React.FC<DailyChallengesViewProps> = ({
  lang,
  streak,
  previousStreak = 0,
  completedChallenges,
  isLoggedIn,
  onCompleteChallenge,
  onOpenStore,
}) => {
  const t = TRANSLATIONS[lang];
  const todayIdx = getTodayChallengeIndex();
  const todayKey = getTodayDateKey();
  const todayChallenge = DAILY_CHALLENGES[todayIdx];

  const [selectedChallenge, setSelectedChallenge] = useState<DailyChallenge>(todayChallenge);
  const [boardState, setBoardState] = useState<GameState>(() => makeChallengeState(todayChallenge));
  const [feedback, setFeedback] = useState<'idle' | 'wrong' | 'solved'>('idle');
  const [showHint, setShowHint] = useState(false);

  const [category, setCategory] = useState<CategoryFilter>('all');
  const [page, setPage] = useState<number>(Math.floor(todayIdx / PAGE_SIZE));
  const [jumpInput, setJumpInput] = useState('');

  const isSelectedDaily = selectedChallenge.id === todayChallenge.id;
  const selectedStorageKey = isSelectedDaily
    ? `${selectedChallenge.id}:${todayKey}`
    : selectedChallenge.id;
  const isAlreadyCompleted = completedChallenges.includes(selectedStorageKey);

  const selectChallenge = (ch: DailyChallenge) => {
    setSelectedChallenge(ch);
    setBoardState(makeChallengeState(ch));
    setFeedback('idle');
    setShowHint(false);
  };

  const filteredChallenges = useMemo(() => {
    if (category === 'all') return DAILY_CHALLENGES;
    return DAILY_CHALLENGES.filter((c) => c.category === category);
  }, [category]);

  const totalPages = Math.max(1, Math.ceil(filteredChallenges.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pageItems = useMemo(
    () => filteredChallenges.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE),
    [filteredChallenges, safePage]
  );

  const categoryTabs: Array<{ id: CategoryFilter; label: string }> = [
    { id: 'all', label: lang === 'es' ? `Todos (${DAILY_CHALLENGES.length})` : `All (${DAILY_CHALLENGES.length})` },
    { id: 'mate_dog', label: lang === 'es' ? 'Mate Perro' : 'Dog Mate' },
    { id: 'mate_knight', label: lang === 'es' ? 'Mate Caballo' : 'Knight Mate' },
    { id: 'mate_heavy', label: lang === 'es' ? 'Redes Mate' : 'Mate Nets' },
    { id: 'fork', label: lang === 'es' ? 'Horquillas' : 'Forks' },
    { id: 'capture', label: lang === 'es' ? 'Capturas' : 'Captures' },
    { id: 'surge_promo', label: lang === 'es' ? 'Ruptura y Peón' : 'Surge & Pawns' },
  ];

  const handleMove = (fromRow: number, fromCol: number, toRow: number, toCol: number) => {
    if (feedback === 'solved') return;
    const res = applyMove(boardState, fromRow, fromCol, toRow, toCol);
    if (!res.valid) {
      playGameSound('error');
      return;
    }

    const matched = selectedChallenge.solutions.some(
      (sol) =>
        sol.fromRow === fromRow &&
        sol.fromCol === fromCol &&
        sol.toRow === toRow &&
        sol.toCol === toCol
    );

    if (matched) {
      setBoardState(res.nextState);
      setFeedback('solved');
      playGameSound(res.isCheck ? 'jaque' : res.wasCapture ? 'captura' : 'mover');
      onCompleteChallenge(selectedChallenge.id, isSelectedDaily);
    } else {
      playGameSound('error');
      setFeedback('wrong');
    }
  };

  const handleJumpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Math.floor(Number(jumpInput));
    if (!Number.isFinite(num) || num < 1 || num > DAILY_CHALLENGES.length) return;
    const target = DAILY_CHALLENGES[num - 1];
    setCategory('all');
    setPage(Math.floor((num - 1) / PAGE_SIZE));
    selectChallenge(target);
    setJumpInput('');
  };

  const handleRandom = () => {
    const pool = filteredChallenges.length > 0 ? filteredChallenges : DAILY_CHALLENGES;
    const pickedIdx = Math.floor(Math.random() * pool.length);
    setPage(Math.floor(pickedIdx / PAGE_SIZE));
    selectChallenge(pool[pickedIdx]);
  };

  const lastMoveMeta =
    boardState.history.length > 0
      ? boardState.history[boardState.history.length - 1].moveMeta
      : null;

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <h1 className="font-display font-bold tracking-tight text-2xl sm:text-3xl text-[#f5f2eb]">
            {t.daily.heading}
          </h1>
          <p className="text-neutral-300 text-sm sm:text-base mt-1">
            {lang === 'es'
              ? `${DAILY_CHALLENGES.length} retos tácticos difíciles diarios verificados sobre el tablero 10×10.`
              : `${DAILY_CHALLENGES.length} verified hard daily tactical puzzles on the 10×10 board.`}
          </p>
        </div>
        <div className="flex items-center gap-3 text-sm font-mono-num shrink-0">
          <button
            type="button"
            onClick={handleRandom}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#25221b] hover:bg-white/10 border border-white/10 text-xs font-sans font-semibold text-[#f5f2eb]"
          >
            <Shuffle className="w-3.5 h-3.5 text-[#d4a843]" />
            <span>{lang === 'es' ? 'Aleatorio' : 'Random'}</span>
          </button>
          <div className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#1b1915] border border-white/10">
            <Flame className="w-4 h-4 text-amber-400" />
            <span className="text-neutral-400">{t.daily.streakLabel}:</span>
            <span className="font-bold text-[#f5f2eb]">
              {streak} {streak === 1 ? (lang === 'es' ? 'día' : 'day') : t.daily.daysUnit}
            </span>
          </div>
        </div>
      </div>

      {previousStreak > streak && onOpenStore && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-amber-950/40 border border-amber-500/40 text-sm text-amber-100">
          <span>
            {t.daily.recoverBanner} ({previousStreak} {t.daily.daysUnit})
          </span>
          <button
            type="button"
            onClick={onOpenStore}
            className="px-3.5 py-1.5 rounded-lg bg-[#d4a843] text-[#121212] font-bold text-xs"
          >
            {t.daily.recoverBtn}
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[auto_1fr] gap-6 sm:gap-8 items-start bg-[#1b1915] border border-white/10 rounded-xl p-4 sm:p-6">
        <div className="flex justify-center w-full">
          <SaikumathonBoard
            board={boardState.board}
            currentPlayer={boardState.currentPlayer}
            kingMoved={boardState.kingMoved}
            rookMoved={boardState.rookMoved}
            captured={boardState.captured}
            flipped={selectedChallenge.playerColor === 'negra'}
            allowedColor={feedback === 'solved' ? 'none' : selectedChallenge.playerColor}
            lastMove={lastMoveMeta}
            onMove={handleMove}
            hintSquare={showHint ? selectedChallenge.solutions[0] : null}
            sizePx={430}
          />
        </div>

        <div className="space-y-5">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-400 mb-1">
              {selectedChallenge.indexNumber && (
                <span className="font-mono-num text-neutral-300">
                  #{selectedChallenge.indexNumber} / {DAILY_CHALLENGES.length}
                </span>
              )}
              {isSelectedDaily && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#d4a843] font-semibold">{t.daily.todayBadge}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>{selectedChallenge.difficulty[lang]}</span>
              <span aria-hidden="true">·</span>
              <span className="text-neutral-200 font-medium">
                {selectedChallenge.playerColor === 'blanca'
                  ? lang === 'es'
                    ? 'Juegan Blancas'
                    : 'White to move'
                  : lang === 'es'
                    ? 'Juegan Negras'
                    : 'Black to move'}
              </span>
              {isAlreadyCompleted && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-emerald-400 inline-flex items-center gap-1 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {t.daily.completedBadge}
                  </span>
                </>
              )}
            </div>
            <h2 className="font-display font-bold tracking-tight text-2xl sm:text-3xl text-[#f5f2eb]">
              {selectedChallenge.title[lang]}
            </h2>
          </div>

          <div className="p-4 rounded-xl bg-[#25221b] border border-white/10 space-y-2">
            <p className="text-base text-[#f5f2eb] leading-relaxed">
              {selectedChallenge.prompt[lang]}
            </p>
            <div className="flex items-center gap-4 text-xs font-mono-num text-amber-300 pt-1">
              <span className="inline-flex items-center gap-1">
                <Coins className="w-3.5 h-3.5" />+{selectedChallenge.coinsReward} SaikuCoins
              </span>
              <span className="inline-flex items-center gap-1">
                <Award className="w-3.5 h-3.5" />+{selectedChallenge.xpReward} XP
              </span>
            </div>
          </div>

          {showHint && (
            <div className="p-3.5 rounded-xl bg-emerald-950/50 border border-emerald-500/35 text-sm text-emerald-200">
              {selectedChallenge.hint[lang]}
            </div>
          )}

          {feedback === 'wrong' && (
            <div className="p-3.5 rounded-xl bg-red-950/60 border border-red-500/40 text-sm text-red-200">
              {t.daily.wrongMove}
            </div>
          )}

          {feedback === 'solved' && (
            <div className="p-4 rounded-xl bg-emerald-950/60 border border-emerald-500/40 space-y-2">
              <div className="flex items-center gap-2 text-emerald-300 font-semibold">
                <CheckCircle2 className="w-5 h-5" />
                <span>{t.daily.solvedTitle}</span>
              </div>
              <p className="text-sm text-amber-300 font-mono-num">
                +{selectedChallenge.coinsReward} SaikuCoins · +{selectedChallenge.xpReward} XP
              </p>
              {!isLoggedIn && (
                <p className="text-xs text-neutral-300">{t.play.guestPromptReward}</p>
              )}
              <button
                type="button"
                onClick={() => {
                  const curIdx = DAILY_CHALLENGES.findIndex((c) => c.id === selectedChallenge.id);
                  const next = DAILY_CHALLENGES[(curIdx + 1) % DAILY_CHALLENGES.length];
                  selectChallenge(next);
                }}
                className="mt-1 px-4 py-1.5 rounded-lg bg-[#d4a843] text-[#121212] font-bold text-xs"
              >
                {lang === 'es' ? 'Siguiente reto' : 'Next challenge'}
              </button>
            </div>
          )}

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => setShowHint((v) => !v)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#25221b] hover:bg-white/10 border border-white/10 text-sm text-neutral-200"
            >
              <HelpCircle className="w-4 h-4 text-[#d4a843]" />
              <span>{t.daily.hintBtn}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setBoardState(makeChallengeState(selectedChallenge));
                setFeedback('idle');
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#25221b] hover:bg-white/10 border border-white/10 text-sm text-neutral-200"
            >
              <RotateCcw className="w-4 h-4" />
              <span>{t.daily.resetBtn}</span>
            </button>
            {!isSelectedDaily && (
              <button
                type="button"
                onClick={() => selectChallenge(todayChallenge)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#3d3a28] hover:bg-[#4e4a33] border border-[#d4a843]/40 text-sm text-[#f5f2eb]"
              >
                <Flame className="w-4 h-4 text-[#d4a843]" />
                <span>{t.daily.todayBadge}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Browse all 1,000 challenges with filters & pagination */}
      <section className="space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <h3 className="font-semibold text-base text-neutral-200">
            {t.daily.bonusHeading}{' '}
            <span className="text-xs font-mono-num text-neutral-400">
              ({filteredChallenges.length})
            </span>
          </h3>

          <form onSubmit={handleJumpSubmit} className="flex items-center gap-2">
            <input
              type="number"
              min={1}
              max={DAILY_CHALLENGES.length}
              value={jumpInput}
              onChange={(e) => setJumpInput(e.target.value)}
              placeholder={`#1–${DAILY_CHALLENGES.length}`}
              className="w-28 bg-[#1b1915] border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-[#f5f2eb] font-mono-num"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg bg-[#25221b] hover:bg-white/10 border border-white/10 text-xs font-semibold text-[#f5f2eb]"
            >
              {lang === 'es' ? 'Ir' : 'Go'}
            </button>
          </form>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {categoryTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setCategory(tab.id);
                setPage(0);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                category === tab.id
                  ? 'bg-[#3d3a28] border-[#d4a843] text-[#f5f2eb]'
                  : 'bg-[#1b1915] border-white/10 text-neutral-400 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {pageItems.map((ch) => {
            const isDaily = ch.id === todayChallenge.id;
            const key = isDaily ? `${ch.id}:${todayKey}` : ch.id;
            const done = completedChallenges.includes(key);
            const isActive = ch.id === selectedChallenge.id;

            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => selectChallenge(ch)}
                className={`text-left p-3.5 rounded-xl border transition-colors ${
                  isActive
                    ? 'bg-[#3d3a28] border-[#d4a843]'
                    : 'bg-[#1b1915] hover:bg-[#25221b] border-white/10'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs text-neutral-400 mb-1">
                  <span className="font-mono-num">
                    {isDaily ? t.daily.todayBadge : `#${ch.indexNumber ?? ''} · ${ch.difficulty[lang]}`}
                  </span>
                  {done && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />}
                </div>
                <p className="font-semibold text-sm text-[#f5f2eb] truncate">{ch.title[lang]}</p>
                <p className="text-xs font-mono-num text-[#d4a843] mt-1">
                  +{ch.coinsReward} SaikuCoins
                </p>
              </button>
            );
          })}
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              type="button"
              disabled={safePage === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#1b1915] border border-white/10 text-xs text-neutral-200 disabled:opacity-40"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>{lang === 'es' ? 'Anterior' : 'Prev'}</span>
            </button>
            <span className="text-xs font-mono-num text-neutral-400">
              {safePage + 1} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages - 1}
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#1b1915] border border-white/10 text-xs text-neutral-200 disabled:opacity-40"
            >
              <span>{lang === 'es' ? 'Siguiente' : 'Next'}</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </section>
    </div>
  );
};
