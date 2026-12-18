import type { UserProfile } from '../components/AuthModal.tsx';

const STATIC_USER_KEY = 'saiku_static_user_v1';

export function isStaticHosting(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.location.protocol === 'file:' ||
    window.location.hostname.endsWith('.github.io')
  );
}

export async function parseJsonSafe<T = Record<string, unknown>>(
  res: Response
): Promise<T | null> {
  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('application/json')) return null;
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export function loadStaticUser(): UserProfile | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STATIC_USER_KEY);
    return raw ? (JSON.parse(raw) as UserProfile) : null;
  } catch {
    return null;
  }
}

export function saveStaticUser(user: UserProfile | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!user) {
      window.localStorage.removeItem(STATIC_USER_KEY);
    } else {
      window.localStorage.setItem(STATIC_USER_KEY, JSON.stringify(user));
    }
  } catch {
    // Ignore storage errors
  }
}
