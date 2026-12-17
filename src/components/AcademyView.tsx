import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Brain,
  Check,
  CheckCircle2,
  Flag,
  Hammer,
  HelpCircle,
  RotateCcw,
  Star,
  Trophy,
} from 'lucide-react';
import { LEARNING_UNITS, buildBoardFromSetup } from '../engine/curriculum.ts';
import type { AcademyNodeKind, LearningUnit, LessonStep } from '../engine/curriculum.ts';
import { applyMove } from '../engine/saikumathon.ts';
import type { GameState } from '../engine/saikumathon.ts';
import { TRANSLATIONS } from '../i18n/translations.ts';
import type { Lang } from '../i18n/translations.ts';
import { playGameSound } from '../utils/sounds.ts';
import { SaikumathonBoard } from './SaikumathonBoard.tsx';

interface AcademyViewProps {
  lang: Lang;
  completedLessons: string[];
  isLoggedIn: boolean;
  onCompleteLesson: (lessonId: string) => Promise<void>;
  onJumpUnit: (unitNumber: number) => Promise<void>;
}

const NODE_OFFSETS = [0, 38, 56, 26, -24, -56, -38, 0, 36, 0];

function makeLessonState(lesson: LessonStep): GameState {
  return {
    board: buildBoardFromSetup(lesson.setup),
    currentPlayer: lesson.playerColor,
    captured: { blanca: [], negra: [] },
    kingMoved: lesson.kingMoved ?? { blanca: true, negra: true },
    rookMoved: lesson.rookMoved ?? { blanca: true, negra: true },
    history: [],
    status: 'playing',
    winner: null,
  };
}

function HexNodeButton({
  variant,
  kind,
  label,
  onClick,
}: {
  variant: 'completed' | 'active' | 'locked' | 'gold' | 'gold-locked';
  kind: AcademyNodeKind | 'star';
  label: string;
  onClick: () => void;
}) {
  const palette =
    variant === 'completed'
      ? { top: '#22c55e', lip: '#15803d', border: '#4ade80', icon: '#ffffff' }
      : variant === 'active'
        ? { top: '#0ea5e9', lip: '#0369a1', border: '#38bdf8', icon: '#ffffff' }
        : variant === 'gold'
          ? { top: '#f59e0b', lip: '#b45309', border: '#fcd34d', icon: '#ffffff' }
          : variant === 'gold-locked'
            ? { top: '#2d3038', lip: '#1c1e24', border: '#464b56', icon: '#7a808d' }
            : { top: '#353942', lip: '#23262d', border: '#4a4f5a', icon: '#9ca3af' };

  const renderIcon = () => {
    if (variant === 'completed') return <Check className="w-6 h-6 stroke-[3]" style={{ color: palette.icon }} />;
    if (variant === 'active') return <Brain className="w-6 h-6" style={{ color: palette.icon }} />;
    if (kind === 'star') {
      return <Star className="w-6 h-6 fill-current" style={{ color: palette.icon }} />;
    }
    if (kind === 'boss') return <Trophy className="w-5 h-5" style={{ color: palette.icon }} />;
    if (kind === 'checkpoint') return <Flag className="w-5 h-5" style={{ color: palette.icon }} />;
    if (kind === 'practice') return <Hammer className="w-5 h-5" style={{ color: palette.icon }} />;
    return <Flag className="w-5 h-5" style={{ color: palette.icon }} />;
  };

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="group relative w-[64px] h-[58px] flex items-center justify-center focus:outline-none transition-transform duration-150 hover:scale-105 active:translate-y-0.5 cursor-pointer"
    >
      {/* 3D extruded hexagon bottom lip */}
      <svg
        viewBox="0 0 100 90"
        className="absolute inset-0 w-full h-full translate-y-[6px] pointer-events-none"
        aria-hidden="true"
      >
        <polygon
          points="25,6 75,6 96,45 75,84 25,84 4,45"
          fill={palette.lip}
        />
      </svg>
      {/* Top hexagon face */}
      <svg
        viewBox="0 0 100 90"
        className={`absolute inset-0 w-full h-full pointer-events-none ${
          variant === 'active' ? 'drop-shadow-[0_0_12px_rgba(14,165,233,0.55)]' : ''
        }`}
        aria-hidden="true"
      >
        <polygon
          points="25,6 75,6 96,45 75,84 25,84 4,45"
          fill={palette.top}
          stroke={palette.border}
          strokeWidth="3"
        />
      </svg>
      <span className="relative z-10 flex items-center justify-center">{renderIcon()}</span>
    </button>
  );
}

export const AcademyView: React.FC<AcademyViewProps> = ({
  lang,
  completedLessons,
  isLoggedIn,
  onCompleteLesson,
  onJumpUnit,
}) => {
  const t = TRANSLATIONS[lang];
  const [activeLesson, setActiveLesson] = useState<{
    unit: LearningUnit;
    lesson: LessonStep;
    idxInUnit: number;
    isJumpTest?: boolean;
  } | null>(null);
  const [boardState, setBoardState] = useState<GameState | null>(null);
  const [feedback, setFeedback] = useState<'idle' | 'wrong' | 'success'>('idle');
  const [showHint, setShowHint] = useState(false);
  const [lockedNotice, setLockedNotice] = useState<string>('');

  const flatLessons = useMemo(
    () =>
      LEARNING_UNITS.flatMap((unit) =>
        unit.lessons.map((lesson, idxInUnit) => ({ unit, lesson, idxInUnit }))
      ),
    []
  );

  // First uncompleted lesson across the 100 levels becomes the glowing blue active node
  const currentActiveIndex = useMemo(() => {
    const idx = flatLessons.findIndex((item) => !completedLessons.includes(item.lesson.id));
    return idx === -1 ? flatLessons.length - 1 : idx;
  }, [flatLessons, completedLessons]);

  const openLesson = (
    unit: LearningUnit,
    lesson: LessonStep,
    idxInUnit: number,
    isJumpTest = false
  ) => {
    setLockedNotice('');
    setActiveLesson({ unit, lesson, idxInUnit, isJumpTest });
    setBoardState(makeLessonState(lesson));
    setFeedback('idle');
    setShowHint(false);
  };

  const handlePracticeMove = (fromRow: number, fromCol: number, toRow: number, toCol: number) => {
    if (!activeLesson || !boardState || feedback === 'success') return;
    const { expectedMove } = activeLesson.lesson;

    const res = applyMove(boardState, fromRow, fromCol, toRow, toCol);
    if (!res.valid) {
      playGameSound('error');
      return;
    }

    if (
      fromRow === expectedMove.fromRow &&
      fromCol === expectedMove.fromCol &&
      toRow === expectedMove.toRow &&
      toCol === expectedMove.toCol
    ) {
      setBoardState(res.nextState);
      setFeedback('success');
      playGameSound(res.wasCapture ? 'captura' : 'mover');
      if (activeLesson.isJumpTest) {
        onJumpUnit(activeLesson.unit.unitNumber);
      } else {
        onCompleteLesson(activeLesson.lesson.id);
      }
    } else {
      playGameSound('error');
      setFeedback('wrong');
    }
  };

  const goToNextLesson = () => {
    if (!activeLesson) return;
    const currentFlatIdx = flatLessons.findIndex(
      (item) => item.lesson.id === activeLesson.lesson.id
    );
    if (currentFlatIdx !== -1 && currentFlatIdx + 1 < flatLessons.length) {
      const next = flatLessons[currentFlatIdx + 1];
      openLesson(next.unit, next.lesson, next.idxInUnit, false);
    } else {
      setActiveLesson(null);
      setBoardState(null);
    }
  };

  if (activeLesson && boardState) {
    const { unit, lesson, isJumpTest } = activeLesson;
    const perLessonXp = Math.max(2, Math.round(unit.xpReward / unit.lessons.length));
    const perLessonCoins = Math.max(1, Math.round(unit.coinsReward / unit.lessons.length));

    return (
      <div className="max-w-5xl mx-auto space-y-5">
        <div className="flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => {
              setActiveLesson(null);
              setBoardState(null);
            }}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-[#25221b] hover:bg-white/10 border border-white/10 text-sm text-neutral-200"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{t.academy.backToPath}</span>
          </button>
          <span className="text-sm text-neutral-400 font-mono-num">
            {isJumpTest
              ? `${t.academy.jumpTestLabel} · ${t.academy.unitLabel} ${unit.unitNumber}`
              : `${t.academy.levelLabel} ${lesson.levelNumber}/100 · ${unit.title[lang]}`}
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[auto_1fr] gap-6 sm:gap-8 items-start bg-[#1b1915] border border-white/10 rounded-xl p-4 sm:p-6">
          <div className="flex justify-center w-full">
            <SaikumathonBoard
              board={boardState.board}
              currentPlayer={boardState.currentPlayer}
              kingMoved={boardState.kingMoved}
              rookMoved={boardState.rookMoved}
              captured={boardState.captured}
              allowedColor={feedback === 'success' ? 'none' : lesson.playerColor}
              onMove={handlePracticeMove}
              hintSquare={showHint ? lesson.expectedMove : null}
              sizePx={430}
            />
          </div>

          <div className="space-y-5">
            <div>
              <p className="text-xs text-[#d4a843] font-medium mb-1">
                {t.academy.unitLabel} {unit.unitNumber} · {unit.title[lang]}
              </p>
              <h2 className="font-display font-bold tracking-tight text-2xl sm:text-3xl text-[#f5f2eb]">
                {isJumpTest ? `${t.academy.jumpTestLabel}: ${lesson.title[lang]}` : lesson.title[lang]}
              </h2>
            </div>

            <div className="p-4 rounded-xl bg-[#25221b] border border-white/10">
              <p className="text-base text-[#f5f2eb] leading-relaxed">{lesson.instruction[lang]}</p>
            </div>

            {showHint && (
              <div className="p-3.5 rounded-xl bg-emerald-950/50 border border-emerald-500/35 text-sm text-emerald-200">
                {lesson.hint[lang]}
              </div>
            )}

            {feedback === 'wrong' && (
              <div className="p-3.5 rounded-xl bg-red-950/60 border border-red-500/40 text-sm text-red-200">
                {t.academy.wrongMove}
              </div>
            )}

            {feedback === 'success' && (
              <div className="p-4 rounded-xl bg-emerald-950/60 border border-emerald-500/40 space-y-3">
                <div className="flex items-center gap-2 text-emerald-300 font-semibold">
                  <CheckCircle2 className="w-5 h-5" />
                  <span>{lesson.successNote[lang]}</span>
                </div>
                <div className="flex flex-wrap items-center gap-4 text-sm text-amber-300 font-mono-num">
                  <span>+{perLessonXp} XP</span>
                  <span>+{perLessonCoins} SaikuCoins</span>
                </div>
                {!isLoggedIn && (
                  <p className="text-xs text-neutral-300">{t.play.guestPromptReward}</p>
                )}
                <button
                  type="button"
                  onClick={goToNextLesson}
                  className="px-5 py-2.5 rounded-lg bg-[#d4a843] hover:bg-[#e0b653] text-[#121212] font-semibold text-sm transition-colors"
                >
                  {t.academy.nextLesson}
                </button>
              </div>
            )}

            <div className="flex flex-wrap gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowHint((v) => !v)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#25221b] hover:bg-white/10 border border-white/10 text-sm text-neutral-200"
              >
                <HelpCircle className="w-4 h-4 text-[#d4a843]" />
                <span>{t.academy.hintBtn}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setBoardState(makeLessonState(lesson));
                  setFeedback('idle');
                }}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#25221b] hover:bg-white/10 border border-white/10 text-sm text-neutral-200"
              >
                <RotateCcw className="w-4 h-4" />
                <span>{t.academy.resetBtn}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const totalLessons = flatLessons.length;
  const completedCount = flatLessons.filter((item) =>
    completedLessons.includes(item.lesson.id)
  ).length;

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-16">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <h1 className="font-display font-bold tracking-tight text-2xl sm:text-3xl text-[#f5f2eb]">
            {t.academy.heading}
          </h1>
          <p className="text-neutral-300 text-sm sm:text-base mt-1 max-w-xl">
            {t.academy.subheading}
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0 font-mono-num text-sm">
          <span data-testid="academy-progress-count" className="text-neutral-300">
            {completedCount}/{totalLessons}
          </span>
          <div className="w-32 h-2.5 bg-[#25221b] rounded-full overflow-hidden border border-white/10">
            <div
              className="h-full bg-[#22c55e] transition-all duration-300"
              style={{ width: `${Math.round((completedCount / totalLessons) * 100)}%` }}
            />
          </div>
        </div>
      </div>

      {lockedNotice && (
        <div className="px-4 py-2.5 rounded-lg bg-[#1b1915] border border-[#0ea5e9]/40 text-xs text-sky-200 text-center">
          {lockedNotice}
        </div>
      )}

      {/* Duolingo / Coddy Winding Node Path (10 Units × 10 Levels = 100 Levels) */}
      <div data-testid="academy-node-path" className="space-y-8">
        {LEARNING_UNITS.map((unit) => {
          const unitStartFlatIdx = (unit.unitNumber - 1) * 10;
          const unitLocked = currentActiveIndex < unitStartFlatIdx;

          return (
            <section key={unit.id} className="space-y-4">
              {/* Centered Unit Section Divider */}
              <div className="flex items-center gap-4 py-2">
                <div className="h-px flex-1 bg-white/15" />
                <h2 className="text-sm font-semibold text-neutral-300 tracking-wide whitespace-nowrap">
                  {unit.unitNumber}. {unit.title[lang]}
                </h2>
                <div className="h-px flex-1 bg-white/15" />
              </div>

              {/* Vertical Winding Path */}
              <div className="flex flex-col items-center">
                {unitLocked && (
                  <div className="mb-3 relative flex flex-col items-center">
                    <button
                      type="button"
                      onClick={() => openLesson(unit, unit.lessons[0], 0, true)}
                      className="px-3.5 py-1.5 rounded-lg bg-[#1b1f26] hover:bg-[#232933] border border-[#38bdf8]/40 text-[11px] font-bold tracking-wide text-[#38bdf8] shadow-lg transition-colors"
                    >
                      {t.academy.jumpHere}
                    </button>
                    <div className="w-2.5 h-2.5 rotate-45 bg-[#1b1f26] border-r border-b border-[#38bdf8]/40 -mt-1.5" />
                  </div>
                )}

                {unit.lessons.map((lesson, idx) => {
                  const flatIdx = unitStartFlatIdx + idx;
                  const done = completedLessons.includes(lesson.id);
                  const isActive = flatIdx === currentActiveIndex && !done;
                  const isLocked = flatIdx > currentActiveIndex && !done;
                  const offsetX = NODE_OFFSETS[idx % NODE_OFFSETS.length];
                  const nextOffsetX =
                    idx < unit.lessons.length - 1
                      ? NODE_OFFSETS[(idx + 1) % NODE_OFFSETS.length]
                      : offsetX;

                  const variant = done
                    ? 'completed'
                    : isActive
                      ? 'active'
                      : 'locked';

                  const starSide = offsetX >= 0 ? 'left' : 'right';

                  return (
                    <div key={lesson.id} className="relative flex flex-col items-center w-full">
                      {/* Node Row + Optional Side Gold Bonus Branch */}
                      <div
                        className="relative flex items-center justify-center z-10"
                        style={{ transform: `translateX(${offsetX}px)` }}
                      >
                        {lesson.hasBonusBranch && starSide === 'left' && (
                          <div className="absolute right-[72px] flex items-center gap-2">
                            <HexNodeButton
                              variant={done || isActive ? 'gold' : 'gold-locked'}
                              kind="star"
                              label={`${lesson.title[lang]} ★`}
                              onClick={() => {
                                if (isLocked) {
                                  setLockedNotice(t.academy.lockedNotice);
                                } else {
                                  openLesson(unit, lesson, idx);
                                }
                              }}
                            />
                            <div className="flex items-center gap-1.5" aria-hidden="true">
                              {[0, 1, 2].map((d) => (
                                <span
                                  key={d}
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    done || isActive ? 'bg-amber-400' : 'bg-neutral-600'
                                  }`}
                                />
                              ))}
                            </div>
                          </div>
                        )}

                        <HexNodeButton
                          variant={variant}
                          kind={lesson.nodeKind}
                          label={`${lesson.levelNumber}. ${lesson.title[lang]}`}
                          onClick={() => {
                            if (isLocked) {
                              setLockedNotice(t.academy.lockedNotice);
                            } else {
                              openLesson(unit, lesson, idx);
                            }
                          }}
                        />

                        {lesson.hasBonusBranch && starSide === 'right' && (
                          <div className="absolute left-[72px] flex items-center gap-2">
                            <div className="flex items-center gap-1.5" aria-hidden="true">
                              {[0, 1, 2].map((d) => (
                                <span
                                  key={d}
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    done || isActive ? 'bg-amber-400' : 'bg-neutral-600'
                                  }`}
                                />
                              ))}
                            </div>
                            <HexNodeButton
                              variant={done || isActive ? 'gold' : 'gold-locked'}
                              kind="star"
                              label={`${lesson.title[lang]} ★`}
                              onClick={() => {
                                if (isLocked) {
                                  setLockedNotice(t.academy.lockedNotice);
                                } else {
                                  openLesson(unit, lesson, idx);
                                }
                              }}
                            />
                          </div>
                        )}
                      </div>

                      {/* Floating Popover Card for Current Active Blue Node */}
                      {isActive && (
                        <div
                          className="relative z-20 mt-3 mb-2 w-64 bg-[#161920] border border-white/15 rounded-xl p-4 shadow-2xl text-left"
                          style={{ transform: `translateX(${Math.round(offsetX * 0.45)}px)` }}
                        >
                          <div className="w-3 h-3 rotate-45 bg-[#161920] border-l border-t border-white/15 mx-auto -mt-5.5 mb-2" />
                          <p className="text-[11px] font-mono-num text-sky-400 mb-0.5">
                            {t.academy.levelLabel} {lesson.levelNumber} / {totalLessons}
                          </p>
                          <h3 className="text-sm font-semibold text-[#f5f2eb] mb-3 leading-snug">
                            {lesson.title[lang]}
                          </h3>
                          <button
                            type="button"
                            data-testid="academy-continue-btn"
                            onClick={() => openLesson(unit, lesson, idx)}
                            className="w-full py-2.5 rounded-lg bg-[#0ea5e9] hover:bg-[#38bdf8] text-white font-bold text-xs tracking-wider uppercase shadow-[0_3px_0_#0369a1] active:translate-y-0.5 transition-all"
                          >
                            {t.academy.continueBtn}
                          </button>
                        </div>
                      )}

                      {/* Connector SVG between nodes within the unit */}
                      {idx < unit.lessons.length - 1 && (
                        <svg
                          width="160"
                          height="34"
                          viewBox="-80 0 160 34"
                          className="overflow-visible pointer-events-none my-0.5"
                          aria-hidden="true"
                        >
                          <path
                            d={`M ${offsetX} 0 C ${offsetX} 16, ${nextOffsetX} 18, ${nextOffsetX} 34`}
                            fill="none"
                            stroke={done ? '#22c55e' : '#3a3f48'}
                            strokeWidth="4.5"
                            strokeLinecap="round"
                            strokeDasharray={isLocked ? '5 7' : undefined}
                          />
                        </svg>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
};
