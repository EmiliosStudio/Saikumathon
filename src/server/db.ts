import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import path from 'node:path';

const dbPath = path.resolve(process.cwd(), 'saikumathon.db');
const db = new DatabaseSync(dbPath);

db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    username_lower TEXT UNIQUE NOT NULL,
    email TEXT,
    password_hash TEXT NOT NULL,
    avatar_url TEXT NOT NULL DEFAULT './assets/blanca-perro.png',
    elo INTEGER NOT NULL DEFAULT 1000,
    coins INTEGER NOT NULL DEFAULT 100,
    xp INTEGER NOT NULL DEFAULT 0,
    streak INTEGER NOT NULL DEFAULT 0,
    previous_streak INTEGER NOT NULL DEFAULT 0,
    streak_freezes INTEGER NOT NULL DEFAULT 0,
    hint_credits INTEGER NOT NULL DEFAULT 2,
    undo_tokens INTEGER NOT NULL DEFAULT 1,
    last_daily_date TEXT,
    wins INTEGER NOT NULL DEFAULT 0,
    losses INTEGER NOT NULL DEFAULT 0,
    draws INTEGER NOT NULL DEFAULT 0,
    completed_lessons TEXT NOT NULL DEFAULT '[]',
    completed_challenges TEXT NOT NULL DEFAULT '[]',
    firebase_uid TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS password_resets (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    used INTEGER NOT NULL DEFAULT 0
  );
`);

// Safe additive migrations for pre-existing saikumathon.db files
const existingCols = new Set(
  (db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>).map((c) => c.name)
);
const columnMigrations: Array<[string, string]> = [
  ['avatar_url', "TEXT NOT NULL DEFAULT './assets/blanca-perro.png'"],
  ['previous_streak', 'INTEGER NOT NULL DEFAULT 0'],
  ['streak_freezes', 'INTEGER NOT NULL DEFAULT 0'],
  ['hint_credits', 'INTEGER NOT NULL DEFAULT 2'],
  ['undo_tokens', 'INTEGER NOT NULL DEFAULT 1'],
  ['firebase_uid', 'TEXT'],
  ['hide_leaderboard_name', 'INTEGER NOT NULL DEFAULT 0'],
];
for (const [col, def] of columnMigrations) {
  if (!existingCols.has(col)) {
    db.exec(`ALTER TABLE users ADD COLUMN ${col} ${def}`);
  }
}

export interface UserRow {
  id: string;
  username: string;
  username_lower: string;
  email: string | null;
  password_hash: string;
  avatar_url: string;
  elo: number;
  coins: number;
  xp: number;
  streak: number;
  previous_streak: number;
  streak_freezes: number;
  hint_credits: number;
  undo_tokens: number;
  last_daily_date: string | null;
  wins: number;
  losses: number;
  draws: number;
  completed_lessons: string;
  completed_challenges: string;
  firebase_uid: string | null;
  hide_leaderboard_name?: number;
  created_at: string;
}

export interface PublicUserProfile {
  id: string;
  username: string;
  email: string | null;
  avatarUrl: string;
  elo: number;
  coins: number;
  xp: number;
  streak: number;
  previousStreak: number;
  streakFreezes: number;
  hintCredits: number;
  undoTokens: number;
  lastDailyDate: string | null;
  wins: number;
  losses: number;
  draws: number;
  completedLessons: string[];
  completedChallenges: string[];
  hideLeaderboardName: boolean;
  firebaseUid: string | null;
}

export type StoreItemId = 'streak_freeze' | 'recover_streak' | 'hint_pack' | 'undo_pack';

export const STORE_ITEM_COSTS: Record<StoreItemId, number> = {
  streak_freeze: 35,
  recover_streak: 40,
  hint_pack: 25,
  undo_pack: 20,
};

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function reconcileDailyStreak(userId: string): void {
  const row = findUserById(userId);
  if (!row || row.streak <= 0 || !row.last_daily_date) return;
  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  if (row.last_daily_date === today || row.last_daily_date === yesterday) return;

  // Missed at least one day
  if (row.streak_freezes > 0) {
    db.prepare(
      'UPDATE users SET streak_freezes = streak_freezes - 1, last_daily_date = ? WHERE id = ?'
    ).run(yesterday, userId);
  } else {
    db.prepare(
      'UPDATE users SET previous_streak = ?, streak = 0 WHERE id = ?'
    ).run(row.streak, userId);
  }
}

export function toPublicProfile(row: UserRow): PublicUserProfile {
  let lessons: string[] = [];
  let challenges: string[] = [];
  try {
    lessons = JSON.parse(row.completed_lessons || '[]');
  } catch {
    lessons = [];
  }
  try {
    challenges = JSON.parse(row.completed_challenges || '[]');
  } catch {
    challenges = [];
  }
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    avatarUrl: row.avatar_url || './assets/blanca-perro.png',
    elo: row.elo,
    coins: row.coins,
    xp: row.xp,
    streak: row.streak,
    previousStreak: row.previous_streak ?? 0,
    streakFreezes: row.streak_freezes ?? 0,
    hintCredits: row.hint_credits ?? 2,
    undoTokens: row.undo_tokens ?? 1,
    lastDailyDate: row.last_daily_date,
    wins: row.wins,
    losses: row.losses,
    draws: row.draws,
    completedLessons: Array.isArray(lessons) ? lessons : [],
    completedChallenges: Array.isArray(challenges) ? challenges : [],
    hideLeaderboardName: Boolean(row.hide_leaderboard_name),
    firebaseUid: row.firebase_uid ?? null,
  };
}

export function findUserByIdentifier(identifier: string): UserRow | undefined {
  const trimmed = identifier.trim().toLowerCase();
  return db
    .prepare('SELECT * FROM users WHERE username_lower = ? OR lower(email) = ? LIMIT 1')
    .get(trimmed, trimmed) as UserRow | undefined;
}

export function findUserByFirebaseUid(firebaseUid: string): UserRow | undefined {
  return db
    .prepare('SELECT * FROM users WHERE firebase_uid = ? LIMIT 1')
    .get(firebaseUid) as UserRow | undefined;
}

export function findUserById(userId: string): UserRow | undefined {
  return db.prepare('SELECT * FROM users WHERE id = ? LIMIT 1').get(userId) as UserRow | undefined;
}

export function createUser(
  username: string,
  password: string,
  email: string | null,
  firebaseUid: string | null = null,
  avatarUrl = './assets/blanca-perro.png'
): UserRow {
  const id = crypto.randomUUID();
  const cleanUsername = username.trim();
  const cleanEmail = email && email.trim() ? email.trim().toLowerCase() : null;
  const now = new Date().toISOString();
  const passwordHash = hashPassword(password);
  db.prepare(
    `INSERT INTO users (id, username, username_lower, email, password_hash, avatar_url, firebase_uid, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    cleanUsername,
    cleanUsername.toLowerCase(),
    cleanEmail,
    passwordHash,
    avatarUrl,
    firebaseUid,
    now
  );
  return findUserById(id)!;
}

export function upsertFirebaseUser(
  firebaseUid: string,
  email: string | null,
  suggestedUsername: string | null,
  avatarUrl: string | null
): UserRow {
  const byUid = findUserByFirebaseUid(firebaseUid);
  if (byUid) {
    reconcileDailyStreak(byUid.id);
    return findUserById(byUid.id)!;
  }

  if (email) {
    const byEmail = findUserByIdentifier(email);
    if (byEmail) {
      db.prepare('UPDATE users SET firebase_uid = ? WHERE id = ?').run(firebaseUid, byEmail.id);
      reconcileDailyStreak(byEmail.id);
      return findUserById(byEmail.id)!;
    }
  }

  const baseRaw = (suggestedUsername || (email ? email.split('@')[0] : 'jugador') || 'jugador')
    .replace(/[^a-zA-Z0-9_\-.]/g, '')
    .slice(0, 18);
  const baseName = baseRaw.length >= 3 ? baseRaw : `saiku_${firebaseUid.slice(0, 6)}`;
  let candidate = baseName;
  let suffix = 1;
  while (findUserByIdentifier(candidate)) {
    candidate = `${baseName.slice(0, 19)}_${suffix++}`;
  }

  const safeAvatar = avatarUrl && avatarUrl.length < 1024 ? avatarUrl : './assets/blanca-perro.png';
  const randomSecret = crypto.randomBytes(24).toString('hex');
  return createUser(candidate, randomSecret, email, firebaseUid, safeAvatar);
}

export function updateUserSettings(
  userId: string,
  updates: {
    username?: string;
    email?: string | null;
    avatarUrl?: string;
    newPassword?: string;
    hideLeaderboardName?: boolean;
  }
): PublicUserProfile | undefined {
  const row = findUserById(userId);
  if (!row) return undefined;

  if (updates.username !== undefined) {
    const clean = updates.username.trim();
    db.prepare('UPDATE users SET username = ?, username_lower = ? WHERE id = ?').run(
      clean,
      clean.toLowerCase(),
      userId
    );
  }
  if (updates.email !== undefined) {
    const cleanEmail = updates.email && updates.email.trim() ? updates.email.trim().toLowerCase() : null;
    db.prepare('UPDATE users SET email = ? WHERE id = ?').run(cleanEmail, userId);
  }
  if (updates.avatarUrl !== undefined) {
    db.prepare('UPDATE users SET avatar_url = ? WHERE id = ?').run(updates.avatarUrl, userId);
  }
  if (updates.hideLeaderboardName !== undefined) {
    db.prepare('UPDATE users SET hide_leaderboard_name = ? WHERE id = ?').run(
      updates.hideLeaderboardName ? 1 : 0,
      userId
    );
  }
  if (updates.newPassword !== undefined) {
    const nextHash = hashPassword(updates.newPassword);
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(nextHash, userId);
  }

  return toPublicProfile(findUserById(userId)!);
}

export function purchaseStoreItem(
  userId: string,
  itemId: StoreItemId
): { ok: true; user: PublicUserProfile } | { ok: false; error: string } {
  const row = findUserById(userId);
  if (!row) return { ok: false, error: 'Cuenta no encontrada.' };
  const cost = STORE_ITEM_COSTS[itemId];
  if (row.coins < cost) {
    return { ok: false, error: 'No tienes suficientes SaikuCoins.' };
  }

  if (itemId === 'streak_freeze') {
    db.prepare(
      'UPDATE users SET coins = coins - ?, streak_freezes = streak_freezes + 1 WHERE id = ?'
    ).run(cost, userId);
  } else if (itemId === 'recover_streak') {
    if (row.previous_streak <= row.streak) {
      return {
        ok: false,
        error: 'No hay ninguna racha perdida pendiente de recuperar. Usa un Escudo de Racha si quieres prevenir pérdidas.',
      };
    }
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    db.prepare(
      'UPDATE users SET coins = coins - ?, streak = ?, previous_streak = 0, last_daily_date = ? WHERE id = ?'
    ).run(cost, row.previous_streak, yesterday, userId);
  } else if (itemId === 'hint_pack') {
    db.prepare(
      'UPDATE users SET coins = coins - ?, hint_credits = hint_credits + 3 WHERE id = ?'
    ).run(cost, userId);
  } else if (itemId === 'undo_pack') {
    db.prepare(
      'UPDATE users SET coins = coins - ?, undo_tokens = undo_tokens + 3 WHERE id = ?'
    ).run(cost, userId);
  }

  return { ok: true, user: toPublicProfile(findUserById(userId)!) };
}

export function consumeHintForUser(
  userId: string
): { ok: true; user: PublicUserProfile } | { ok: false; error: string } {
  const row = findUserById(userId);
  if (!row) return { ok: false, error: 'Cuenta no encontrada.' };

  if (row.hint_credits > 0) {
    db.prepare('UPDATE users SET hint_credits = hint_credits - 1 WHERE id = ?').run(userId);
    return { ok: true, user: toPublicProfile(findUserById(userId)!) };
  }
  if (row.coins >= 10) {
    db.prepare('UPDATE users SET coins = coins - 10 WHERE id = ?').run(userId);
    return { ok: true, user: toPublicProfile(findUserById(userId)!) };
  }
  return { ok: false, error: 'Sin ayudas disponibles (necesitas 1 ayuda o 10 SaikuCoins).' };
}

export function createSession(userId: string): { token: string; expiresAt: number } {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = sha256(token);
  const expiresAt = Date.now() + 7 * 24 * 60 * 60 * 1000;
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(
    tokenHash,
    userId,
    expiresAt
  );
  return { token, expiresAt };
}

export function getUserBySessionToken(token: string): UserRow | undefined {
  if (!token) return undefined;
  const tokenHash = sha256(token);
  const session = db
    .prepare('SELECT user_id, expires_at FROM sessions WHERE token_hash = ? LIMIT 1')
    .get(tokenHash) as { user_id: string; expires_at: number } | undefined;
  if (!session) return undefined;
  if (session.expires_at < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return undefined;
  }
  reconcileDailyStreak(session.user_id);
  return findUserById(session.user_id);
}

export function deleteSession(token: string): void {
  if (!token) return;
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
}

export function createPasswordResetCode(userId: string): string {
  db.prepare('UPDATE password_resets SET used = 1 WHERE user_id = ? AND used = 0').run(userId);
  const code = String(crypto.randomInt(100000, 999999));
  const id = crypto.randomUUID();
  const expiresAt = Date.now() + 15 * 60 * 1000;
  db.prepare(
    'INSERT INTO password_resets (id, user_id, code_hash, expires_at, used) VALUES (?, ?, ?, ?, 0)'
  ).run(id, userId, sha256(code), expiresAt);
  return code;
}

export function verifyAndConsumeResetCode(
  userId: string,
  code: string,
  newPassword: string
): boolean {
  const rows = db
    .prepare(
      'SELECT id, code_hash, expires_at FROM password_resets WHERE user_id = ? AND used = 0 ORDER BY expires_at DESC LIMIT 5'
    )
    .all(userId) as Array<{ id: string; code_hash: string; expires_at: number }>;

  const candidateHash = Buffer.from(sha256(code.trim()), 'hex');
  for (const row of rows) {
    if (row.expires_at < Date.now()) continue;
    const storedBuf = Buffer.from(row.code_hash, 'hex');
    if (candidateHash.length === storedBuf.length && crypto.timingSafeEqual(candidateHash, storedBuf)) {
      const nextPassHash = hashPassword(newPassword);
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(nextPassHash, userId);
      db.prepare('UPDATE password_resets SET used = 1 WHERE user_id = ?').run(userId);
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
      return true;
    }
  }
  return false;
}

export function markLessonCompleted(
  userId: string,
  lessonId: string,
  xpReward: number,
  coinsReward: number
): PublicUserProfile | undefined {
  const row = findUserById(userId);
  if (!row) return undefined;
  const profile = toPublicProfile(row);
  if (!profile.completedLessons.includes(lessonId)) {
    const updated = [...profile.completedLessons, lessonId];
    db.prepare(
      'UPDATE users SET completed_lessons = ?, xp = xp + ?, coins = coins + ? WHERE id = ?'
    ).run(JSON.stringify(updated), xpReward, coinsReward, userId);
  }
  return toPublicProfile(findUserById(userId)!);
}

export function markChallengeCompleted(
  userId: string,
  challengeKey: string,
  todayKey: string,
  isDailyChallenge: boolean,
  xpReward: number,
  coinsReward: number
): PublicUserProfile | undefined {
  const row = findUserById(userId);
  if (!row) return undefined;
  const profile = toPublicProfile(row);
  if (!profile.completedChallenges.includes(challengeKey)) {
    const updated = [...profile.completedChallenges, challengeKey];
    let nextStreak = row.streak;
    let nextLastDaily = row.last_daily_date;
    if (isDailyChallenge && row.last_daily_date !== todayKey) {
      const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
      nextStreak = row.last_daily_date === yesterday ? row.streak + 1 : 1;
      nextLastDaily = todayKey;
    }
    db.prepare(
      'UPDATE users SET completed_challenges = ?, xp = xp + ?, coins = coins + ?, streak = ?, last_daily_date = ? WHERE id = ?'
    ).run(JSON.stringify(updated), xpReward, coinsReward, nextStreak, nextLastDaily, userId);
  }
  return toPublicProfile(findUserById(userId)!);
}

export function recordMatchResult(
  userId: string,
  outcome: 'win' | 'loss' | 'draw',
  eloDelta: number,
  coinsDelta: number,
  xpDelta: number
): PublicUserProfile | undefined {
  const row = findUserById(userId);
  if (!row) return undefined;
  const nextElo = Math.max(100, row.elo + eloDelta);
  const winsInc = outcome === 'win' ? 1 : 0;
  const lossesInc = outcome === 'loss' ? 1 : 0;
  const drawsInc = outcome === 'draw' ? 1 : 0;
  db.prepare(
    'UPDATE users SET elo = ?, coins = coins + ?, xp = xp + ?, wins = wins + ?, losses = losses + ?, draws = draws + ? WHERE id = ?'
  ).run(nextElo, coinsDelta, xpDelta, winsInc, lossesInc, drawsInc, userId);
  return toPublicProfile(findUserById(userId)!);
}

export function getLeaderboard(limitCount = 10): Array<{
  username: string;
  avatarUrl: string;
  elo: number;
  wins: number;
  xp: number;
  hideName: boolean;
}> {
  const rows = db
    .prepare(
      'SELECT username, avatar_url as avatarUrl, elo, wins, xp, hide_leaderboard_name as hideFlag FROM users ORDER BY wins DESC, xp DESC LIMIT ?'
    )
    .all(limitCount) as Array<{
    username: string;
    avatarUrl: string;
    elo: number;
    wins: number;
    xp: number;
    hideFlag: number;
  }>;
  return rows.map((r) => {
    const hideName = Boolean(r.hideFlag);
    return {
      username: hideName ? 'Anonimo' : r.username,
      avatarUrl: r.avatarUrl,
      elo: r.elo,
      wins: r.wins,
      xp: r.xp,
      hideName,
    };
  });
}
