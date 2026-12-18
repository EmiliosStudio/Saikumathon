import type { UserProfile } from '../components/AuthModal.tsx';

const STATIC_USER_KEY = 'saiku_static_user_v1';
const STATIC_ACCOUNTS_KEY = 'saiku_static_accounts_v1';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface StoredLocalAccount {
  profile: UserProfile;
  passwordHash: string;
  resetCodeHash?: string;
  resetExpiresAt?: number;
  updatedAt: number;
}

function getDefaultStorage(): StorageLike | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  return window.localStorage;
}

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

export function loadStaticUser(storage: StorageLike | null = getDefaultStorage()): UserProfile | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(STATIC_USER_KEY);
    return raw ? (JSON.parse(raw) as UserProfile) : null;
  } catch {
    return null;
  }
}

export function saveStaticUser(
  user: UserProfile | null,
  storage: StorageLike | null = getDefaultStorage()
): void {
  if (!storage) return;
  try {
    if (!user) {
      storage.removeItem(STATIC_USER_KEY);
    } else {
      storage.setItem(STATIC_USER_KEY, JSON.stringify(user));
    }
  } catch {
    // Ignore storage errors
  }
}

function randomHex(bytes = 12): string {
  const arr = new Uint8Array(bytes);
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < bytes; i++) arr[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}

// Fallback digest for non-secure origins (e.g. file:// HTML opening) where crypto.subtle is undefined
function fallbackDigestHex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

async function sha256Hex(input: string): Promise<string> {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle) {
    const encoded = new TextEncoder().encode(input);
    const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `fb:${fallbackDigestHex(input)}`;
}

export async function hashLocalPassword(password: string, existingSalt?: string): Promise<string> {
  const salt = existingSalt || randomHex(12);
  const hash = await sha256Hex(`${salt}:${password}`);
  return `${salt}:${hash}`;
}

export async function verifyLocalPassword(password: string, storedHash: string): Promise<boolean> {
  if (!storedHash) return false;
  const idx = storedHash.indexOf(':');
  if (idx === -1) return false;
  const salt = storedHash.slice(0, idx);
  const expected = storedHash.slice(idx + 1);
  if (!salt || !expected) return false;
  const actual = await sha256Hex(`${salt}:${password}`);
  return actual === expected;
}

function readAccountsMap(
  storage: StorageLike | null = getDefaultStorage()
): Record<string, StoredLocalAccount> {
  if (!storage) return {};
  try {
    const raw = storage.getItem(STATIC_ACCOUNTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, StoredLocalAccount>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeAccountsMap(
  map: Record<string, StoredLocalAccount>,
  storage: StorageLike | null = getDefaultStorage()
): void {
  if (!storage) return;
  try {
    storage.setItem(STATIC_ACCOUNTS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function findLocalAccountByIdentifier(
  identifier: string,
  storage: StorageLike | null = getDefaultStorage()
): StoredLocalAccount | null {
  const needle = identifier.trim().toLowerCase();
  if (!needle) return null;
  const map = readAccountsMap(storage);
  if (map[needle]) return map[needle];
  for (const entry of Object.values(map)) {
    const u = entry.profile.username.trim().toLowerCase();
    const e = entry.profile.email?.trim().toLowerCase() || '';
    if (u === needle || (e && e === needle) || entry.profile.id === identifier.trim()) {
      return entry;
    }
  }
  return null;
}

export async function saveLocalAccount(
  profile: UserProfile,
  passwordPlain?: string,
  storage: StorageLike | null = getDefaultStorage()
): Promise<void> {
  if (!storage) return;
  const map = readAccountsMap(storage);

  // Locate any existing entry for the same user (even if username/email changed)
  let prevEntry: StoredLocalAccount | undefined = map[profile.id];
  if (!prevEntry) {
    for (const [key, entry] of Object.entries(map)) {
      if (
        entry.profile.id === profile.id ||
        (profile.firebaseUid && entry.profile.firebaseUid === profile.firebaseUid) ||
        entry.profile.username.toLowerCase() === profile.username.toLowerCase() ||
        (profile.email && entry.profile.email?.toLowerCase() === profile.email.toLowerCase())
      ) {
        prevEntry = entry;
        if (key !== profile.id) {
          delete map[key];
        }
      }
    }
  }

  const nextHash = passwordPlain
    ? await hashLocalPassword(passwordPlain)
    : prevEntry?.passwordHash || '';

  map[profile.id] = {
    profile,
    passwordHash: nextHash,
    resetCodeHash: prevEntry?.resetCodeHash,
    resetExpiresAt: prevEntry?.resetExpiresAt,
    updatedAt: Date.now(),
  };

  writeAccountsMap(map, storage);
}

export function syncLocalAccountProfile(
  profile: UserProfile,
  storage: StorageLike | null = getDefaultStorage()
): void {
  saveStaticUser(profile, storage);
  if (!storage) return;
  const map = readAccountsMap(storage);
  let prevEntry = map[profile.id];
  if (!prevEntry) {
    for (const entry of Object.values(map)) {
      if (
        entry.profile.id === profile.id ||
        entry.profile.username.toLowerCase() === profile.username.toLowerCase()
      ) {
        prevEntry = entry;
        break;
      }
    }
  }
  map[profile.id] = {
    profile,
    passwordHash: prevEntry?.passwordHash || '',
    resetCodeHash: prevEntry?.resetCodeHash,
    resetExpiresAt: prevEntry?.resetExpiresAt,
    updatedAt: Date.now(),
  };
  writeAccountsMap(map, storage);
}

export async function authenticateLocalAccount(
  identifier: string,
  password: string,
  storage: StorageLike | null = getDefaultStorage()
): Promise<
  | { ok: true; user: UserProfile }
  | { ok: false; reason: 'not_found' | 'wrong_password' }
> {
  const found = findLocalAccountByIdentifier(identifier, storage);
  if (!found) {
    return { ok: false, reason: 'not_found' };
  }
  if (!found.passwordHash) {
    return { ok: false, reason: 'wrong_password' };
  }
  const valid = await verifyLocalPassword(password, found.passwordHash);
  if (!valid) {
    return { ok: false, reason: 'wrong_password' };
  }
  saveStaticUser(found.profile, storage);
  return { ok: true, user: found.profile };
}

export async function createLocalPasswordResetCode(
  identifier: string,
  storage: StorageLike | null = getDefaultStorage()
): Promise<
  | { ok: true; code: string; username: string; maskedEmail: string | null }
  | { ok: false; error: string }
> {
  const found = findLocalAccountByIdentifier(identifier, storage);
  if (!found) {
    return { ok: false, error: 'No existe ningún usuario con ese nombre o correo.' };
  }
  const code = String(100000 + Math.floor(Math.random() * 900000));
  const codeHash = await hashLocalPassword(code);
  const map = readAccountsMap(storage);
  map[found.profile.id] = {
    ...found,
    resetCodeHash: codeHash,
    resetExpiresAt: Date.now() + 15 * 60 * 1000,
    updatedAt: Date.now(),
  };
  writeAccountsMap(map, storage);
  const maskedEmail = found.profile.email
    ? found.profile.email.replace(
        /^(.{1,2})(.*)(@.*)$/,
        (_m, a, b, c) => `${a}${'*'.repeat(Math.max(2, b.length))}${c}`
      )
    : null;
  return {
    ok: true,
    code,
    username: found.profile.username,
    maskedEmail,
  };
}

export async function confirmLocalPasswordReset(
  identifier: string,
  code: string,
  newPassword: string,
  storage: StorageLike | null = getDefaultStorage()
): Promise<{ ok: true; user: UserProfile } | { ok: false; error: string }> {
  const found = findLocalAccountByIdentifier(identifier, storage);
  if (!found || !found.resetCodeHash || !found.resetExpiresAt) {
    return { ok: false, error: 'Código inválido o caducado.' };
  }
  if (found.resetExpiresAt < Date.now()) {
    return { ok: false, error: 'El código de recuperación ha caducado.' };
  }
  const codeOk = await verifyLocalPassword(code.trim(), found.resetCodeHash);
  if (!codeOk) {
    return { ok: false, error: 'Código inválido o caducado.' };
  }
  const nextHash = await hashLocalPassword(newPassword);
  const map = readAccountsMap(storage);
  map[found.profile.id] = {
    ...found,
    passwordHash: nextHash,
    resetCodeHash: undefined,
    resetExpiresAt: undefined,
    updatedAt: Date.now(),
  };
  writeAccountsMap(map, storage);
  saveStaticUser(found.profile, storage);
  return { ok: true, user: found.profile };
}
