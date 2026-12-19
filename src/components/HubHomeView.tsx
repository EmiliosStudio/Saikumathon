import React from 'react';
import { ArrowRight, Bot, Coins, Compass, Eye, EyeOff, Flame, GraduationCap, Trophy, Users, Wifi } from 'lucide-react';
import { TRANSLATIONS } from '../i18n/translations.ts';
import type { Lang } from '../i18n/translations.ts';
import type { UserProfile } from './AuthModal.tsx';

export type AppSection = 'home' | 'online' | 'bots' | 'local' | 'friends' | 'learn' | 'daily';

interface HubHomeViewProps {
  lang: Lang;
  user: UserProfile | null;
  onlineCount: number;
  queueCount: number;
  leaderboard: Array<{
    username: string;
    avatarUrl?: string;
    elo: number;
    wins: number;
    xp: number;
    hideName?: boolean;
  }>;
  onNavigate: (section: AppSection) => void;
  onOpenAuth: () => void;
  onOpenStore: () => void;
  onToggleHideLeaderboardName?: () => void;
}

export const HubHomeView: React.FC<HubHomeViewProps> = ({
  lang,
  user,
  onlineCount,
  queueCount,
  leaderboard,
  onNavigate,
  onOpenAuth,
  onOpenStore,
  onToggleHideLeaderboardName,
}) => {
  const t = TRANSLATIONS[lang];
  const visibleLeaderboard = leaderboard.slice(0, 3);

  return (
    <div className="max-w-6xl mx-auto space-y-3.5">
      {/* Hero Banner with 10x10 Board Centerpiece & Original Logo */}
      <section className="bg-[#1b1915] border border-white/10 rounded-2xl p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-[1.25fr_0.75fr] gap-5 items-center">
        <div className="space-y-3">
          <div className="flex items-center gap-2.5 text-xs text-neutral-400 font-mono-num">
            <span>10×10 Saikumathon</span>
            <span aria-hidden="true">·</span>
            <span>
              {onlineCount} {t.hub.onlinePlayersLabel}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {queueCount} {t.hub.queueLabel}
            </span>
          </div>

          <div className="flex items-center gap-3.5">
            <img
              src="./logo.png"
              alt="Logo Saikumathon"
              className="w-11 h-11 sm:w-12 sm:h-12 object-contain rounded-lg shrink-0"
            />
            <h1 className="font-emilio text-3xl sm:text-4xl text-[#f5f2eb] leading-tight">
              {t.brand}
            </h1>
          </div>

          <p className="text-neutral-300 text-sm max-w-xl leading-snug">
            {t.hub.heroSubtitle}
          </p>

          <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
            <button
              type="button"
              onClick={() => onNavigate('online')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#d4a843] hover:bg-[#e0b653] text-[#121212] font-bold text-sm transition-colors whitespace-nowrap"
            >
              <Wifi className="w-4 h-4" />
              <span>{t.hub.quickOnlineTitle}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('bots')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#3d3a28] hover:bg-[#4e4a33] text-[#f5f2eb] font-semibold text-sm border border-white/15 transition-colors whitespace-nowrap"
            >
              <Bot className="w-4 h-4 text-[#d4a843]" />
              <span>{t.hub.quickBotsTitle}</span>
            </button>
            {!user && (
              <button
                type="button"
                onClick={onOpenAuth}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#25221b] hover:bg-white/10 text-neutral-200 font-medium text-sm border border-white/10 transition-colors whitespace-nowrap"
              >
                <span>{t.auth.loginBtn}</span>
              </button>
            )}
          </div>
        </div>

        {/* Visual Showcase of Saikumathon Board & Perro Guardián */}
        <div className="flex items-center justify-center">
          <div className="relative p-3 rounded-2xl bg-[#25221b] border border-white/10 shadow-xl">
            <img
              src="./tableros/tablero_numerado.png"
              alt="Tablero 10x10 de Saikumathon"
              className="w-36 h-36 sm:w-40 sm:h-40 object-contain rounded-lg mx-auto"
            />
            <div className="flex items-center justify-center gap-2.5 mt-2">
              <img src="./assets/blanca-perro.png" alt="Perro Guardián" className="w-7 h-7 object-contain" />
              <img src="./assets/blanca-rey.png" alt="Rey" className="w-7 h-7 object-contain" />
              <img src="./assets/blanca-dama.png" alt="Dama" className="w-7 h-7 object-contain" />
              <img src="./assets/negra-caballo.png" alt="Caballo" className="w-7 h-7 object-contain" />
              <img src="./assets/negra-perro.png" alt="Perro Negro" className="w-7 h-7 object-contain" />
            </div>
          </div>
        </div>
      </section>

      {/* Chess.com / Lichess Style Compact Action Grid */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        <button
          type="button"
          onClick={() => onNavigate('online')}
          className="text-left p-3.5 rounded-xl bg-[#1b1915] hover:bg-[#25221b] border border-white/10 transition-colors space-y-1"
        >
          <div className="flex items-center justify-between">
            <Wifi className="w-5 h-5 text-[#d4a843]" />
            <span className="text-xs font-mono-num text-neutral-400">
              {onlineCount} {t.hub.onlinePlayersLabel}
            </span>
          </div>
          <h2 className="font-display font-bold tracking-tight text-lg text-[#f5f2eb]">{t.hub.quickOnlineTitle}</h2>
          <p className="text-xs text-neutral-300 leading-snug line-clamp-2">{t.hub.quickOnlineDesc}</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('bots')}
          className="text-left p-3.5 rounded-xl bg-[#1b1915] hover:bg-[#25221b] border border-white/10 transition-colors space-y-1"
        >
          <div className="flex items-center justify-between">
            <Bot className="w-5 h-5 text-[#d4a843]" />
            <span className="text-xs font-mono-num text-neutral-400">5 Niveles</span>
          </div>
          <h2 className="font-display font-bold tracking-tight text-lg text-[#f5f2eb]">{t.hub.quickBotsTitle}</h2>
          <p className="text-xs text-neutral-300 leading-snug line-clamp-2">{t.hub.quickBotsDesc}</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('learn')}
          className="text-left p-3.5 rounded-xl bg-[#1b1915] hover:bg-[#25221b] border border-white/10 transition-colors space-y-1"
        >
          <div className="flex items-center justify-between">
            <GraduationCap className="w-5 h-5 text-[#d4a843]" />
            <span className="text-xs font-mono-num text-neutral-400">100 Niveles</span>
          </div>
          <h2 className="font-display font-bold tracking-tight text-lg text-[#f5f2eb]">{t.hub.quickLearnTitle}</h2>
          <p className="text-xs text-neutral-300 leading-snug line-clamp-2">{t.hub.quickLearnDesc}</p>
        </button>

        {/* Clean Daily Challenge Button Card (does not preview/spoil today's puzzle on Home) */}
        <button
          type="button"
          data-testid="hub-daily-btn"
          onClick={() => onNavigate('daily')}
          className="text-left p-3.5 rounded-xl bg-[#1b1915] hover:bg-[#25221b] border border-amber-500/30 transition-colors space-y-1"
        >
          <div className="flex items-center justify-between">
            <Flame className="w-5 h-5 text-amber-400" />
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#d4a843]">
              <span>{t.hub.quickDailyBtn}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </div>
          <h2 className="font-display font-bold tracking-tight text-lg text-[#f5f2eb]">{t.hub.quickDailyTitle}</h2>
          <p className="text-xs text-neutral-300 leading-snug line-clamp-2">{t.hub.quickDailyDesc}</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('local')}
          className="text-left p-3.5 rounded-xl bg-[#1b1915] hover:bg-[#25221b] border border-white/10 transition-colors space-y-1"
        >
          <div className="flex items-center justify-between">
            <Users className="w-5 h-5 text-[#d4a843]" />
            <span className="text-xs font-mono-num text-neutral-400">10×10</span>
          </div>
          <h2 className="font-display font-bold tracking-tight text-lg text-[#f5f2eb]">{t.hub.quickLocalTitle}</h2>
          <p className="text-xs text-neutral-300 leading-snug line-clamp-2">{t.hub.quickLocalDesc}</p>
        </button>

        <div className="p-3.5 rounded-xl bg-[#3d3a28]/60 border border-white/10 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {user ? (
                <img
                  src={user.avatarUrl || './assets/blanca-perro.png'}
                  alt={user.username}
                  className="w-6 h-6 rounded-full object-cover border border-[#d4a843]/60 shrink-0"
                />
              ) : (
                <Compass className="w-5 h-5 text-[#d4a843] shrink-0" />
              )}
              <h2 className="font-display font-bold tracking-tight text-lg text-[#f5f2eb] truncate">
                {user ? user.username : 'Saikumathon'}
              </h2>
            </div>
            {user && (
              <button
                type="button"
                onClick={onOpenStore}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#1b1915] hover:bg-[#25221b] border border-[#d4a843]/40 text-xs font-semibold text-[#d4a843] shrink-0"
              >
                <Coins className="w-3 h-3" />
                <span>{lang === 'es' ? 'Tienda' : 'Store'}</span>
              </button>
            )}
          </div>
          {user ? (
            <div className="grid grid-cols-4 gap-1.5 text-[11px] font-mono-num">
              <div className="p-1.5 rounded bg-[#1b1915]/80">
                <span className="text-neutral-400 block">{t.hub.winsCol}</span>
                <span className="text-sm font-bold text-[#f5f2eb]">{user.wins}</span>
              </div>
              <div className="p-1.5 rounded bg-[#1b1915]/80">
                <span className="text-neutral-400 block">Coins</span>
                <span className="text-sm font-bold text-[#d4a843]">{user.coins}</span>
              </div>
              <div className="p-1.5 rounded bg-[#1b1915]/80">
                <span className="text-neutral-400 block">XP</span>
                <span className="text-sm font-bold text-[#f5f2eb]">{user.xp}</span>
              </div>
              <div className="p-1.5 rounded bg-[#1b1915]/80">
                <span className="text-neutral-400 block">{t.daily.streakLabel}</span>
                <span className="text-sm font-bold text-amber-300">{user.streak}</span>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-neutral-200 leading-snug line-clamp-2">{t.play.guestPromptReward}</p>
              <button
                type="button"
                onClick={onOpenAuth}
                className="px-3 py-1.5 rounded-lg bg-[#d4a843] text-[#121212] text-xs font-bold shrink-0"
              >
                {t.auth.registerBtn}
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Compact Leaderboard */}
      <section className="bg-[#1b1915] border border-white/10 rounded-xl p-3.5 sm:p-4 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Trophy className="w-4 h-4 text-[#d4a843]" />
            <h2 className="font-display font-bold tracking-tight text-base text-[#f5f2eb]">{t.hub.leaderboardTitle}</h2>
          </div>
          {user && onToggleHideLeaderboardName && (
            <button
              type="button"
              data-testid="leaderboard-privacy-toggle"
              onClick={onToggleHideLeaderboardName}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors whitespace-nowrap ${
                user.hideLeaderboardName
                  ? 'bg-[#3d3a28] border-[#d4a843]/60 text-[#d4a843]'
                  : 'bg-[#12110e] border-white/10 text-neutral-300 hover:text-white hover:border-white/25'
              }`}
              title={t.settings.hideNameDesc}
            >
              {user.hideLeaderboardName ? (
                <>
                  <EyeOff className="w-3.5 h-3.5" />
                  <span>{t.hub.anonymousName}</span>
                </>
              ) : (
                <>
                  <Eye className="w-3.5 h-3.5" />
                  <span>{t.hub.hideNameToggle}</span>
                </>
              )}
            </button>
          )}
        </div>

        {visibleLeaderboard.length === 0 ? (
          <p className="text-xs text-neutral-400">{t.hub.emptyLeaderboard}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm text-left">
              <thead>
                <tr className="border-b border-white/10 text-[11px] text-neutral-400">
                  <th className="py-1 pr-3">{t.hub.rankCol}</th>
                  <th className="py-1 pr-3">{t.hub.playerCol}</th>
                  <th className="py-1 pr-3">{t.hub.winsCol}</th>
                  <th className="py-1">{t.hub.xpCol}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {visibleLeaderboard.map((row, idx) => {
                  const isHidden = Boolean(row.hideName || row.username === 'Anonimo');
                  const displayName = isHidden ? t.hub.anonymousName : row.username;
                  return (
                    <tr key={`${row.username}-${idx}`}>
                      <td className="py-1.5 pr-3 font-mono-num text-neutral-400">{idx + 1}</td>
                      <td className="py-1.5 pr-3 font-semibold text-[#f5f2eb]">
                        <div className="flex items-center gap-2">
                          <img
                            src={row.avatarUrl || './assets/blanca-perro.png'}
                            alt={displayName}
                            className="w-5 h-5 rounded-full object-cover border border-white/15"
                          />
                          <span className={isHidden ? 'italic text-neutral-300' : ''}>
                            {displayName}
                          </span>
                        </div>
                      </td>
                      <td className="py-1.5 pr-3 font-mono-num text-[#d4a843]">{row.wins}</td>
                      <td className="py-1.5 font-mono-num text-neutral-300">{row.xp}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
