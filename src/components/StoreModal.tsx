import React, { useState } from 'react';
import { CheckCircle2, Coins, Flame, Lightbulb, RotateCcw, Shield, X } from 'lucide-react';
import { TRANSLATIONS } from '../i18n/translations.ts';
import type { Lang } from '../i18n/translations.ts';
import { isStaticHosting, parseJsonSafe, syncLocalAccountProfile } from '../utils/api.ts';
import type { UserProfile } from './AuthModal.tsx';

interface StoreModalProps {
  lang: Lang;
  user: UserProfile;
  authToken: string;
  onClose: () => void;
  onUpdated: (user: UserProfile) => void;
}

type StoreItemKey = 'recover_streak' | 'streak_freeze' | 'hint_pack' | 'undo_pack';

export const StoreModal: React.FC<StoreModalProps> = ({
  lang,
  user,
  authToken,
  onClose,
  onUpdated,
}) => {
  const t = TRANSLATIONS[lang].store;
  const [loadingId, setLoadingId] = useState<StoreItemKey | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const items: Array<{
    id: StoreItemKey;
    cost: number;
    title: string;
    desc: string;
    badge: string;
    icon: React.ReactNode;
    disabled?: boolean;
  }> = [
    {
      id: 'recover_streak',
      cost: 40,
      title: t.recoverTitle,
      desc:
        user.previousStreak > user.streak
          ? `${t.recoverDescReady} (${user.previousStreak} ${TRANSLATIONS[lang].daily.daysUnit})`
          : t.recoverDescNone,
      badge: user.previousStreak > user.streak ? `${user.previousStreak}` : '0',
      icon: <Flame className="w-5 h-5 text-amber-400" />,
      disabled: user.previousStreak <= user.streak,
    },
    {
      id: 'streak_freeze',
      cost: 35,
      title: t.freezeTitle,
      desc: t.freezeDesc,
      badge: `${user.streakFreezes}`,
      icon: <Shield className="w-5 h-5 text-sky-400" />,
    },
    {
      id: 'hint_pack',
      cost: 25,
      title: t.hintTitle,
      desc: t.hintDesc,
      badge: `${user.hintCredits}`,
      icon: <Lightbulb className="w-5 h-5 text-[#d4a843]" />,
    },
    {
      id: 'undo_pack',
      cost: 20,
      title: t.undoTitle,
      desc: t.undoDesc,
      badge: `${user.undoTokens}`,
      icon: <RotateCcw className="w-5 h-5 text-emerald-400" />,
    },
  ];

  const handleBuy = async (itemId: StoreItemKey) => {
    setFeedback(null);
    setLoadingId(itemId);
    try {
      const res = isStaticHosting()
        ? null
        : await fetch('/api/store/buy', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Requested-With': 'XMLHttpRequest',
              ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
            },
            body: JSON.stringify({ itemId }),
          }).catch(() => null);
      const data = res ? await parseJsonSafe<{ user: UserProfile; error?: string }>(res) : null;
      if (data) {
        if (!res?.ok) {
          setFeedback({ ok: false, text: data.error || 'Error en la compra' });
        } else {
          syncLocalAccountProfile(data.user);
          onUpdated(data.user);
          setFeedback({ ok: true, text: t.purchasedMsg });
        }
      } else {
        // Static hosting fallback
        const item = items.find((x) => x.id === itemId);
        if (!item || user.coins < item.cost) {
          setFeedback({ ok: false, text: 'No tienes suficientes SaikuCoins.' });
        } else {
          const nextUser: UserProfile = {
            ...user,
            coins: user.coins - item.cost,
            streak: itemId === 'recover_streak' ? Math.max(user.streak, user.previousStreak) : user.streak,
            previousStreak: itemId === 'recover_streak' ? 0 : user.previousStreak,
            streakFreezes: itemId === 'streak_freeze' ? user.streakFreezes + 1 : user.streakFreezes,
            hintCredits: itemId === 'hint_pack' ? user.hintCredits + 3 : user.hintCredits,
            undoTokens: itemId === 'undo_pack' ? user.undoTokens + 3 : user.undoTokens,
          };
          syncLocalAccountProfile(nextUser);
          onUpdated(nextUser);
          setFeedback({ ok: true, text: t.purchasedMsg });
        }
      }
    } catch {
      setFeedback({ ok: false, text: 'No se pudo completar la compra.' });
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
      <div className="bg-[#1b1915] border border-white/10 rounded-xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-2xl space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display font-bold tracking-tight text-xl text-[#f5f2eb]">
              {t.title}
            </h2>
            <p className="text-xs text-neutral-400 mt-0.5">{t.subtitle}</p>
          </div>
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#25221b] border border-[#d4a843]/40 text-sm font-mono-num text-[#d4a843]">
              <Coins className="w-4 h-4" />
              <span data-testid="store-coins-balance">{user.coins}</span>
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar"
              className="p-2 rounded-lg text-neutral-300 hover:bg-white/10"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {feedback && (
          <div
            className={`px-3.5 py-2.5 rounded-lg border text-xs flex items-center gap-2 ${
              feedback.ok
                ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
                : 'bg-red-950/60 border-red-500/40 text-red-200'
            }`}
          >
            {feedback.ok && <CheckCircle2 className="w-4 h-4 shrink-0" />}
            <span>{feedback.text}</span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3">
          {items.map((item) => {
            const cantAfford = user.coins < item.cost;
            return (
              <div
                key={item.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-[#25221b] border border-white/10"
              >
                <div className="flex items-start gap-3">
                  <div className="p-2.5 rounded-lg bg-[#12110e] border border-white/10 shrink-0">
                    {item.icon}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-semibold text-sm text-[#f5f2eb]">{item.title}</h3>
                      <span className="text-[11px] font-mono-num px-2 py-0.5 rounded bg-[#1b1915] text-neutral-300 border border-white/10">
                        {t.ownedLabel}: {item.badge}
                      </span>
                    </div>
                    <p className="text-xs text-neutral-300 mt-1 leading-relaxed">{item.desc}</p>
                  </div>
                </div>

                <button
                  type="button"
                  data-testid={`buy-${item.id}`}
                  disabled={loadingId === item.id || cantAfford || Boolean(item.disabled)}
                  onClick={() => handleBuy(item.id)}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#d4a843] hover:bg-[#e0b653] text-[#121212] font-bold text-xs whitespace-nowrap shrink-0 disabled:opacity-40"
                >
                  <Coins className="w-3.5 h-3.5" />
                  <span>{item.cost}</span>
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
