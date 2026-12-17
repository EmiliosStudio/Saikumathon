import React from 'react';
import { ArrowRight, Bot, Coins, Compass, Flame, GraduationCap, Trophy, Users, Wifi } from 'lucide-react';
import { TRANSLATIONS } from '../i18n/translations.ts';
import type { Lang } from '../i18n/translations.ts';
import type { UserProfile } from './AuthModal.tsx';

export type AppSection = 'home' | 'online' | 'bots' | 'local' | 'learn' | 'daily';

interface HubHomeViewProps {
  lang: Lang;
  user: UserProfile | null;
  onlineCount: number;
  queueCount: number;
  leaderboard: Array<{ username: string; avatarUrl?: string; elo: number; wins: number; xp: number }>;
  onNavigate: (section: AppSection) => void;
  onOpenAuth: () => void;
  onOpenStore: () => void;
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
}) => {
  const t = TRANSLATIONS[lang];

  return (
    <div className="max-w-6xl mx-auto space-y-8">
      {/* Hero Banner with 10x10 Board Centerpiece */}
      <section className="bg-[#1b1915] border border-white/10 rounded-2xl p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-[1.2fr_0.8fr] gap-8 items-center">
        <div className="space-y-5">
          <div className="flex items-center gap-3 text-xs text-neutral-400 font-mono-num">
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

          <h1 className="font-emilio text-4xl sm:text-5xl text-[#f5f2eb] leading-tight">
            {t.brand}
          </h1>

          <p className="text-neutral-300 text-base max-w-xl leading-relaxed">
            {t.hub.heroSubtitle}
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => onNavigate('online')}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#d4a843] hover:bg-[#e0b653] text-[#121212] font-bold text-sm transition-colors whitespace-nowrap"
            >
              <Wifi className="w-4 h-4" />
              <span>{t.hub.quickOnlineTitle}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('bots')}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#3d3a28] hover:bg-[#4e4a33] text-[#f5f2eb] font-semibold text-sm border border-white/15 transition-colors whitespace-nowrap"
            >
              <Bot className="w-4 h-4 text-[#d4a843]" />
              <span>{t.hub.quickBotsTitle}</span>
            </button>
            {!user && (
              <button
                type="button"
                onClick={onOpenAuth}
                className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-[#25221b] hover:bg-white/10 text-neutral-200 font-medium text-sm border border-white/10 transition-colors whitespace-nowrap"
              >
                <span>{t.auth.loginBtn}</span>
              </button>
            )}
          </div>
        </div>

        {/* Visual Showcase of Saikumathon Board & Perro Guardián */}
        <div className="flex items-center justify-center">
          <div className="relative p-4 rounded-2xl bg-[#25221b] border border-white/10 shadow-2xl">
            <img
              src="./tableros/tablero_numerado.png"
              alt="Tablero 10x10 de Saikumathon"
              className="w-56 h-56 sm:w-64 sm:h-64 object-contain rounded-lg"
            />
            <div className="flex items-center justify-center gap-3 mt-3">
              <img src="./assets/blanca-perro.png" alt="Perro Guardián" className="w-10 h-10 object-contain" />
              <img src="./assets/blanca-rey.png" alt="Rey" className="w-10 h-10 object-contain" />
              <img src="./assets/blanca-dama.png" alt="Dama" className="w-10 h-10 object-contain" />
              <img src="./assets/negra-caballo.png" alt="Caballo" className="w-10 h-10 object-contain" />
              <img src="./assets/negra-perro.png" alt="Perro Negro" className="w-10 h-10 object-contain" />
            </div>
          </div>
        </div>
      </section>

      {/* Chess.com / Lichess Style Action Grid */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('online')}
          className="text-left p-5 rounded-xl bg-[#1b1915] hover:bg-[#25221b] border border-white/10 transition-colors space-y-2"
        >
          <div className="flex items-center justify-between">
            <Wifi className="w-6 h-6 text-[#d4a843]" />
            <span className="text-xs font-mono-num text-neutral-400">
              {onlineCount} {t.hub.onlinePlayersLabel}
            </span>
          </div>
          <h2 className="font-display font-bold tracking-tight text-xl text-[#f5f2eb]">{t.hub.quickOnlineTitle}</h2>
          <p className="text-sm text-neutral-300 leading-relaxed">{t.hub.quickOnlineDesc}</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('bots')}
          className="text-left p-5 rounded-xl bg-[#1b1915] hover:bg-[#25221b] border border-white/10 transition-colors space-y-2"
        >
          <div className="flex items-center justify-between">
            <Bot className="w-6 h-6 text-[#d4a843]" />
            <span className="text-xs font-mono-num text-neutral-400">5 Niveles</span>
          </div>
          <h2 className="font-display font-bold tracking-tight text-xl text-[#f5f2eb]">{t.hub.quickBotsTitle}</h2>
          <p className="text-sm text-neutral-300 leading-relaxed">{t.hub.quickBotsDesc}</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('learn')}
          className="text-left p-5 rounded-xl bg-[#1b1915] hover:bg-[#25221b] border border-white/10 transition-colors space-y-2"
        >
          <div className="flex items-center justify-between">
            <GraduationCap className="w-6 h-6 text-[#d4a843]" />
            <span className="text-xs font-mono-num text-neutral-400">100 Niveles</span>
          </div>
          <h2 className="font-display font-bold tracking-tight text-xl text-[#f5f2eb]">{t.hub.quickLearnTitle}</h2>
          <p className="text-sm text-neutral-300 leading-relaxed">{t.hub.quickLearnDesc}</p>
        </button>

        {/* Clean Daily Challenge Button Card (does not preview/spoil today's puzzle on Home) */}
        <button
          type="button"
          data-testid="hub-daily-btn"
          onClick={() => onNavigate('daily')}
          className="text-left p-5 rounded-xl bg-[#1b1915] hover:bg-[#25221b] border border-amber-500/30 transition-colors flex flex-col justify-between gap-4"
        >
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Flame className="w-6 h-6 text-amber-400" />
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#d4a843]">
                <span>{t.hub.quickDailyBtn}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </span>
            </div>
            <h2 className="font-display font-bold tracking-tight text-xl text-[#f5f2eb]">{t.hub.quickDailyTitle}</h2>
            <p className="text-sm text-neutral-300 leading-relaxed">{t.hub.quickDailyDesc}</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('local')}
          className="text-left p-5 rounded-xl bg-[#1b1915] hover:bg-[#25221b] border border-white/10 transition-colors space-y-2"
        >
          <div className="flex items-center justify-between">
            <Users className="w-6 h-6 text-[#d4a843]" />
            <span className="text-xs font-mono-num text-neutral-400">10×10</span>
          </div>
          <h2 className="font-display font-bold tracking-tight text-xl text-[#f5f2eb]">{t.hub.quickLocalTitle}</h2>
          <p className="text-sm text-neutral-300 leading-relaxed">{t.hub.quickLocalDesc}</p>
        </button>

        <div className="p-5 rounded-xl bg-[#3d3a28]/60 border border-white/10 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              {user ? (
                <img
                  src={user.avatarUrl || './assets/blanca-perro.png'}
                  alt={user.username}
                  className="w-7 h-7 rounded-full object-cover border border-[#d4a843]/60 shrink-0"
                />
              ) : (
                <Compass className="w-5 h-5 text-[#d4a843] shrink-0" />
              )}
              <h2 className="font-display font-bold tracking-tight text-xl text-[#f5f2eb] truncate">
                {user ? user.username : 'Saikumathon'}
              </h2>
            </div>
            {user && (
              <button
                type="button"
                onClick={onOpenStore}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#1b1915] hover:bg-[#25221b] border border-[#d4a843]/40 text-xs font-semibold text-[#d4a843] shrink-0"
              >
                <Coins className="w-3.5 h-3.5" />
                <span>{lang === 'es' ? 'Tienda' : 'Store'}</span>
              </button>
            )}
          </div>
          {user ? (
            <div className="grid grid-cols-2 gap-2 text-xs font-mono-num">
              <div className="p-2 rounded bg-[#1b1915]/80">
                <span className="text-neutral-400 block">Elo</span>
                <span className="text-base font-bold text-[#f5f2eb]">{user.elo}</span>
              </div>
              <div className="p-2 rounded bg-[#1b1915]/80">
                <span className="text-neutral-400 block">SaikuCoins</span>
                <span className="text-base font-bold text-[#d4a843]">{user.coins}</span>
              </div>
              <div className="p-2 rounded bg-[#1b1915]/80">
                <span className="text-neutral-400 block">XP</span>
                <span className="text-base font-bold text-[#f5f2eb]">{user.xp}</span>
              </div>
              <div className="p-2 rounded bg-[#1b1915]/80">
                <span className="text-neutral-400 block">{t.daily.streakLabel}</span>
                <span className="text-base font-bold text-amber-300">{user.streak}</span>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-xs text-neutral-200 leading-relaxed">{t.play.guestPromptReward}</p>
              <button
                type="button"
                onClick={onOpenAuth}
                className="px-4 py-2 rounded-lg bg-[#d4a843] text-[#121212] text-xs font-bold"
              >
                {t.auth.registerBtn}
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Leaderboard */}
      <section className="bg-[#1b1915] border border-white/10 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Trophy className="w-5 h-5 text-[#d4a843]" />
          <h2 className="font-display font-bold tracking-tight text-xl text-[#f5f2eb]">{t.hub.leaderboardTitle}</h2>
        </div>

        {leaderboard.length === 0 ? (
          <p className="text-sm text-neutral-400">{t.hub.emptyLeaderboard}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-white/10 text-xs text-neutral-400">
                  <th className="py-2 pr-4">{t.hub.rankCol}</th>
                  <th className="py-2 pr-4">{t.hub.playerCol}</th>
                  <th className="py-2 pr-4">{t.hub.eloCol}</th>
                  <th className="py-2 pr-4">{t.hub.winsCol}</th>
                  <th className="py-2">{t.hub.xpCol}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {leaderboard.map((row, idx) => (
                  <tr key={row.username}>
                    <td className="py-2.5 pr-4 font-mono-num text-neutral-400">{idx + 1}</td>
                    <td className="py-2.5 pr-4 font-semibold text-[#f5f2eb]">
                      <div className="flex items-center gap-2.5">
                        <img
                          src={row.avatarUrl || './assets/blanca-perro.png'}
                          alt={row.username}
                          className="w-6 h-6 rounded-full object-cover border border-white/15"
                        />
                        <span>{row.username}</span>
                      </div>
                    </td>
                    <td className="py-2.5 pr-4 font-mono-num text-[#d4a843]">{row.elo}</td>
                    <td className="py-2.5 pr-4 font-mono-num text-neutral-300">{row.wins}</td>
                    <td className="py-2.5 font-mono-num text-neutral-300">{row.xp}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
