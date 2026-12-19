export const MAX_FRIENDLY_DAYS = 14;
export const SECONDS_PER_DAY = 86400;
export const MAX_FRIENDLY_SECONDS = MAX_FRIENDLY_DAYS * SECONDS_PER_DAY; // 1,209,600s
export const MAX_INCREMENT_SECS = 30;

export const CORRESPONDENCE_DAY_PRESETS = [1, 7, 14] as const;

export const REALTIME_PRESETS = [
  { label: '1m', secs: 60 },
  { label: '5m', secs: 300 },
  { label: '10m', secs: 600 },
  { label: '15m', secs: 900 },
  { label: '30m', secs: 1800 },
  { label: '1h', secs: 3600 },
] as const;

export interface FriendlyTimeControl {
  timed: boolean;
  timeSeconds: number;
  incrementSecs: number;
  daysPerMove: number; // 0 for untimed or real-time, 1..14 for correspondence
}

export function clampFriendlyTimeControl(input: Partial<FriendlyTimeControl>): FriendlyTimeControl {
  if (!input.timed) {
    return {
      timed: false,
      timeSeconds: 0,
      incrementSecs: 0,
      daysPerMove: 0,
    };
  }
  const rawDays = Math.round(Number(input.daysPerMove ?? 0));
  if (rawDays > 0) {
    const safeDays = Math.max(1, Math.min(MAX_FRIENDLY_DAYS, rawDays));
    return {
      timed: true,
      timeSeconds: safeDays * SECONDS_PER_DAY,
      incrementSecs: 0,
      daysPerMove: safeDays,
    };
  }
  const rawSecs = Math.round(Number(input.timeSeconds ?? 600));
  const safeSecs = Math.max(60, Math.min(MAX_FRIENDLY_SECONDS, rawSecs));
  const safeInc = Math.max(0, Math.min(MAX_INCREMENT_SECS, Math.round(Number(input.incrementSecs ?? 0))));
  return {
    timed: true,
    timeSeconds: safeSecs,
    incrementSecs: safeInc,
    daysPerMove: 0,
  };
}

export function makePairId(uidA: string, uidB: string): string {
  const a = uidA.trim();
  const b = uidB.trim();
  return a < b ? `${a}_${b}` : `${b}_${a}`;
}

export function inferDaysPerMove(timeSeconds: number): number {
  if (!timeSeconds || timeSeconds < SECONDS_PER_DAY) return 0;
  if (timeSeconds % SECONDS_PER_DAY === 0) {
    return Math.min(MAX_FRIENDLY_DAYS, Math.round(timeSeconds / SECONDS_PER_DAY));
  }
  return 0;
}

export function formatFriendlyTimeControl(
  ctrl: { timed: boolean; timeSeconds: number; incrementSecs?: number; daysPerMove?: number },
  lang: 'es' | 'en'
): string {
  if (!ctrl.timed || ctrl.timeSeconds <= 0) {
    return lang === 'es' ? 'Sin tiempo' : 'Untimed';
  }
  const days = ctrl.daysPerMove && ctrl.daysPerMove > 0
    ? Math.min(MAX_FRIENDLY_DAYS, ctrl.daysPerMove)
    : inferDaysPerMove(ctrl.timeSeconds);
  if (days > 0) {
    if (lang === 'es') {
      return `${days} ${days === 1 ? 'día' : 'días'} / jugada`;
    }
    return `${days} ${days === 1 ? 'day' : 'days'} / move`;
  }
  const mins = Math.round(ctrl.timeSeconds / 60);
  const inc = Math.max(0, Math.round(ctrl.incrementSecs ?? 0));
  if (inc > 0) return `${mins}m + ${inc}s`;
  return mins >= 60 && mins % 60 === 0 ? `${mins / 60}h` : `${mins}m`;
}

export function formatFriendlyClock(seconds: number, isCorrespondence: boolean): string {
  const safe = Math.max(0, Math.floor(seconds));
  if (isCorrespondence || safe >= 3600) {
    const days = Math.floor(safe / SECONDS_PER_DAY);
    const hours = Math.floor((safe % SECONDS_PER_DAY) / 3600);
    const mins = Math.floor((safe % 3600) / 60);
    if (days > 0) return `${days}d ${hours}h`;
    if (hours > 0) return `${hours}h ${mins.toString().padStart(2, '0')}m`;
  }
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}
