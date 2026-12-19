import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import { WebSocketServer, WebSocket } from 'ws';
import {
  applyMove,
  createInitialGameState,
  oppositeColor,
} from './src/engine/saikumathon.ts';
import type { GameState, PieceColor } from './src/engine/saikumathon.ts';
import { DAILY_CHALLENGES, LEARNING_UNITS, getTodayDateKey } from './src/engine/curriculum.ts';
import {
  consumeHintForUser,
  createPasswordResetCode,
  createSession,
  createUser,
  deleteSession,
  findUserById,
  findUserByIdentifier,
  getLeaderboard,
  getUserBySessionToken,
  markChallengeCompleted,
  markLessonCompleted,
  purchaseStoreItem,
  recordMatchResult,
  toPublicProfile,
  updateUserSettings,
  upsertFirebaseUser,
  verifyAndConsumeResetCode,
  verifyPassword,
} from './src/server/db.ts';
import type { StoreItemId } from './src/server/db.ts';

const PORT = 3000;
const SESSION_COOKIE_NAME = 'saikumathon_sid';

let firebaseWebApiKey = '';
try {
  const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    firebaseWebApiKey = typeof parsed.apiKey === 'string' ? parsed.apiKey : '';
  }
} catch {
  firebaseWebApiKey = '';
}

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '512kb' }));

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

function getAuthToken(req: express.Request): string {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[SESSION_COOKIE_NAME] || '';
}

function isSecureRequest(req: express.Request): boolean {
  return req.secure || req.headers['x-forwarded-proto'] === 'https';
}

function setSessionCookie(req: express.Request, res: express.Response, token: string): void {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${7 * 24 * 60 * 60}`,
  ];
  if (isSecureRequest(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: express.Request, res: express.Response): void {
  const parts = [`${SESSION_COOKIE_NAME}=`, 'Path=/', 'HttpOnly', 'Max-Age=0'];
  if (isSecureRequest(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function hasValidSameOrigin(req: express.Request): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  const rawHost = (req.headers['x-forwarded-host'] || req.headers.host || '') as string;
  const host = rawHost.split(',')[0].trim();
  try {
    const parsed = new URL(origin);
    return parsed.host === host;
  } catch {
    return false;
  }
}

function requireAuth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): void {
  if (req.method !== 'GET' && !hasValidSameOrigin(req)) {
    res.status(403).json({ error: 'Origen no permitido' });
    return;
  }
  const token = getAuthToken(req);
  const user = getUserBySessionToken(token);
  if (!user) {
    res.status(401).json({ error: 'Sesión no iniciada' });
    return;
  }
  (req as express.Request & { authUserId: string }).authUserId = user.id;
  next();
}

async function sendResetEmailIfConfigured(
  toEmail: string,
  username: string,
  code: string
): Promise<boolean> {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!host || !user || !pass) return false;

  const port = Number(process.env.SMTP_PORT || 587);
  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });

  await transporter.sendMail({
    from: process.env.SMTP_FROM || user,
    to: toEmail,
    subject: 'Saikumathon — Código para restaurar tu contraseña',
    text: `Hola ${username},\n\nTu código de recuperación para Saikumathon es: ${code}\n\nIntroduce este código en la web para crear una nueva contraseña. Caduca en 15 minutos.`,
  });
  return true;
}

// --- AUTH ROUTES ---

app.get('/api/auth/me', (req, res) => {
  const token = getAuthToken(req);
  const user = getUserBySessionToken(token);
  if (!user) {
    res.json({ user: null });
    return;
  }
  res.json({ user: toPublicProfile(user), token });
});

app.post('/api/auth/register', (req, res) => {
  if (!hasValidSameOrigin(req)) {
    res.status(403).json({ error: 'Origen no permitido' });
    return;
  }
  const { username, password, email, firebaseUid } = req.body ?? {};
  if (typeof username !== 'string' || typeof password !== 'string') {
    res.status(400).json({ error: 'Usuario y contraseña obligatorios' });
    return;
  }
  const cleanUser = username.trim();
  if (!/^[a-zA-Z0-9_\-.]{3,24}$/.test(cleanUser)) {
    res.status(400).json({
      error: 'El usuario debe tener entre 3 y 24 caracteres (letras, números, _ o -).',
    });
    return;
  }
  if (password.length < 6 || password.length > 100) {
    res.status(400).json({ error: 'La contraseña debe tener al menos 6 caracteres.' });
    return;
  }
  const cleanEmail = typeof email === 'string' && email.trim() ? email.trim() : null;
  if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    res.status(400).json({ error: 'El correo electrónico no tiene un formato válido.' });
    return;
  }

  if (findUserByIdentifier(cleanUser)) {
    res.status(409).json({ error: 'Ese nombre de usuario ya está registrado.' });
    return;
  }
  if (cleanEmail && findUserByIdentifier(cleanEmail)) {
    res.status(409).json({ error: 'Ese correo ya está vinculado a otra cuenta.' });
    return;
  }

  const cleanFirebaseUid =
    typeof firebaseUid === 'string' && firebaseUid.trim() ? firebaseUid.trim() : null;
  const created = createUser(cleanUser, password, cleanEmail, cleanFirebaseUid);
  const { token } = createSession(created.id);
  setSessionCookie(req, res, token);
  res.status(201).json({ user: toPublicProfile(created), token });
});

app.post('/api/auth/login', (req, res) => {
  if (!hasValidSameOrigin(req)) {
    res.status(403).json({ error: 'Origen no permitido' });
    return;
  }
  const { username, password } = req.body ?? {};
  if (typeof username !== 'string' || typeof password !== 'string') {
    res.status(400).json({ error: 'Introduce tu usuario y contraseña.' });
    return;
  }
  const user = findUserByIdentifier(username);
  if (!user || !verifyPassword(password, user.password_hash)) {
    res.status(401).json({ error: 'Usuario o contraseña incorrectos.' });
    return;
  }
  const { token } = createSession(user.id);
  setSessionCookie(req, res, token);
  res.json({ user: toPublicProfile(user), token });
});

app.post('/api/auth/logout', (req, res) => {
  const token = getAuthToken(req);
  deleteSession(token);
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

app.post('/api/auth/firebase-sync', async (req, res) => {
  if (!hasValidSameOrigin(req)) {
    res.status(403).json({ error: 'Origen no permitido' });
    return;
  }
  const { idToken, preferredUsername } = req.body ?? {};
  if (typeof idToken !== 'string' || !idToken || !firebaseWebApiKey) {
    res.status(400).json({ error: 'Token de Firebase no válido.' });
    return;
  }

  try {
    const refererHeader = req.headers.referer || req.headers.origin;
    const lookupHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
    if (typeof refererHeader === 'string' && refererHeader) {
      lookupHeaders.Referer = refererHeader;
    }
    const lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseWebApiKey)}`,
      {
        method: 'POST',
        headers: lookupHeaders,
        body: JSON.stringify({ idToken }),
      }
    );
    if (!lookupRes.ok) {
      res.status(401).json({ error: 'Sesión de Firebase no verificada.' });
      return;
    }
    const lookupJson = (await lookupRes.json()) as {
      users?: Array<{
        localId: string;
        email?: string;
        displayName?: string;
        photoUrl?: string;
      }>;
    };
    const fbUser = lookupJson.users?.[0];
    if (!fbUser?.localId) {
      res.status(401).json({ error: 'Usuario de Firebase inválido.' });
      return;
    }

    const synced = upsertFirebaseUser(
      fbUser.localId,
      fbUser.email || null,
      typeof preferredUsername === 'string' && preferredUsername.trim()
        ? preferredUsername.trim()
        : fbUser.displayName || null,
      fbUser.photoUrl || null
    );
    const { token } = createSession(synced.id);
    setSessionCookie(req, res, token);
    res.json({ user: toPublicProfile(synced), token });
  } catch (err) {
    console.error('Firebase sync error:', err);
    res.status(500).json({ error: 'No se pudo sincronizar la cuenta con el servidor.' });
  }
});

app.post('/api/auth/forgot', async (req, res) => {
  if (!hasValidSameOrigin(req)) {
    res.status(403).json({ error: 'Origen no permitido' });
    return;
  }
  const { identifier, deliveryPreference } = req.body ?? {};
  if (typeof identifier !== 'string' || !identifier.trim()) {
    res.status(400).json({ error: 'Escribe tu usuario o correo.' });
    return;
  }
  const user = findUserByIdentifier(identifier);
  if (!user) {
    res.status(404).json({ error: 'No existe ningún usuario con ese nombre o correo.' });
    return;
  }

  const code = createPasswordResetCode(user.id);
  const preferEmail = deliveryPreference !== 'web_code';
  let sentByEmail = false;
  if (preferEmail && user.email) {
    try {
      sentByEmail = await sendResetEmailIfConfigured(user.email, user.username, code);
    } catch (err) {
      console.error('SMTP send failed:', err);
      sentByEmail = false;
    }
  }

  const maskedEmail = user.email
    ? user.email.replace(/^(.{1,2})(.*)(@.*)$/, (_m, a, b, c) => `${a}${'*'.repeat(Math.max(2, b.length))}${c}`)
    : null;

  if (sentByEmail) {
    res.json({
      ok: true,
      delivery: 'email',
      username: user.username,
      maskedEmail,
      hasEmail: true,
    });
    return;
  }

  res.json({
    ok: true,
    delivery: 'web_code',
    username: user.username,
    maskedEmail,
    recoveryCode: code,
    hasEmail: Boolean(user.email),
    smtpConfigured: Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS),
  });
});

app.post('/api/auth/reset', (req, res) => {
  if (!hasValidSameOrigin(req)) {
    res.status(403).json({ error: 'Origen no permitido' });
    return;
  }
  const { identifier, code, newPassword } = req.body ?? {};
  if (
    typeof identifier !== 'string' ||
    typeof code !== 'string' ||
    typeof newPassword !== 'string'
  ) {
    res.status(400).json({ error: 'Datos incompletos.' });
    return;
  }
  if (newPassword.length < 6 || newPassword.length > 100) {
    res.status(400).json({ error: 'La nueva contraseña debe tener al menos 6 caracteres.' });
    return;
  }
  const user = findUserByIdentifier(identifier);
  if (!user) {
    res.status(404).json({ error: 'Cuenta no encontrada.' });
    return;
  }
  const ok = verifyAndConsumeResetCode(user.id, code, newPassword);
  if (!ok) {
    res.status(400).json({ error: 'Código inválido o caducado.' });
    return;
  }
  const { token } = createSession(user.id);
  setSessionCookie(req, res, token);
  res.json({ ok: true, user: toPublicProfile(user), token });
});

// --- USER SETTINGS, STORE & PROGRESS ROUTES ---

app.patch('/api/user/settings', requireAuth, (req, res) => {
  const userId = (req as express.Request & { authUserId: string }).authUserId;
  const currentRow = findUserById(userId);
  if (!currentRow) {
    res.status(404).json({ error: 'Usuario no encontrado.' });
    return;
  }

  const { username, email, avatarUrl, currentPassword, newPassword, hideLeaderboardName } = req.body ?? {};
  const updates: {
    username?: string;
    email?: string | null;
    avatarUrl?: string;
    newPassword?: string;
    hideLeaderboardName?: boolean;
  } = {};

  if (typeof username === 'string') {
    const cleanUser = username.trim();
    if (!/^[a-zA-Z0-9_\-.]{3,24}$/.test(cleanUser)) {
      res.status(400).json({
        error: 'El usuario debe tener entre 3 y 24 caracteres (letras, números, _ o -).',
      });
      return;
    }
    const taken = findUserByIdentifier(cleanUser);
    if (taken && taken.id !== userId) {
      res.status(409).json({ error: 'Ese nombre de usuario ya está en uso.' });
      return;
    }
    updates.username = cleanUser;
  }

  if (typeof email === 'string') {
    const cleanEmail = email.trim();
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({ error: 'El correo electrónico no tiene un formato válido.' });
      return;
    }
    if (cleanEmail) {
      const taken = findUserByIdentifier(cleanEmail);
      if (taken && taken.id !== userId) {
        res.status(409).json({ error: 'Ese correo ya está vinculado a otra cuenta.' });
        return;
      }
    }
    updates.email = cleanEmail || null;
  }

  if (typeof avatarUrl === 'string') {
    const safePreset = avatarUrl.startsWith('./assets/') || avatarUrl.startsWith('/assets/');
    const safeDataImg =
      avatarUrl.startsWith('data:image/') && avatarUrl.length <= 160000;
    const safeHttps = avatarUrl.startsWith('https://') && avatarUrl.length <= 1024;
    if (!safePreset && !safeDataImg && !safeHttps) {
      res.status(400).json({ error: 'Formato o tamaño de foto de perfil no válido (máx 150 KB).' });
      return;
    }
    updates.avatarUrl = avatarUrl;
  }

  if (typeof newPassword === 'string' && newPassword.length > 0) {
    if (newPassword.length < 6 || newPassword.length > 100) {
      res.status(400).json({ error: 'La nueva contraseña debe tener al menos 6 caracteres.' });
      return;
    }
    if (!currentRow.firebase_uid) {
      if (typeof currentPassword !== 'string' || !verifyPassword(currentPassword, currentRow.password_hash)) {
        res.status(401).json({ error: 'La contraseña actual no es correcta.' });
        return;
      }
    }
    updates.newPassword = newPassword;
  }

  if (typeof hideLeaderboardName === 'boolean') {
    updates.hideLeaderboardName = hideLeaderboardName;
  }

  const updated = updateUserSettings(userId, updates);
  res.json({ user: updated });
});

app.post('/api/store/buy', requireAuth, (req, res) => {
  const userId = (req as express.Request & { authUserId: string }).authUserId;
  const { itemId } = req.body ?? {};
  if (
    itemId !== 'streak_freeze' &&
    itemId !== 'recover_streak' &&
    itemId !== 'hint_pack' &&
    itemId !== 'undo_pack'
  ) {
    res.status(400).json({ error: 'Artículo de tienda no válido.' });
    return;
  }
  const result = purchaseStoreItem(userId, itemId as StoreItemId);
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  res.json({ user: result.user });
});

app.post('/api/store/use-hint', requireAuth, (req, res) => {
  const userId = (req as express.Request & { authUserId: string }).authUserId;
  const result = consumeHintForUser(userId);
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  res.json({ user: result.user });
});

app.post('/api/progress/lesson', requireAuth, (req, res) => {
  const userId = (req as express.Request & { authUserId: string }).authUserId;
  const { lessonId, jumpThroughUnitNumber } = req.body ?? {};

  if (typeof jumpThroughUnitNumber === 'number' && jumpThroughUnitNumber >= 2) {
    let latestUser = toPublicProfile(findUserById(userId)!);
    for (const unit of LEARNING_UNITS) {
      if (unit.unitNumber < jumpThroughUnitNumber) {
        const perXp = Math.max(2, Math.round(unit.xpReward / unit.lessons.length));
        const perCoins = Math.max(1, Math.round(unit.coinsReward / unit.lessons.length));
        for (const l of unit.lessons) {
          const next = markLessonCompleted(userId, l.id, perXp, perCoins);
          if (next) latestUser = next;
        }
      }
    }
    res.json({ user: latestUser });
    return;
  }

  if (typeof lessonId !== 'string') {
    res.status(400).json({ error: 'Lección no válida.' });
    return;
  }
  const unit = LEARNING_UNITS.find((u) => u.lessons.some((l) => l.id === lessonId));
  if (!unit) {
    res.status(404).json({ error: 'Lección desconocida.' });
    return;
  }
  const perLessonXp = Math.max(2, Math.round(unit.xpReward / unit.lessons.length));
  const perLessonCoins = Math.max(1, Math.round(unit.coinsReward / unit.lessons.length));
  const updated = markLessonCompleted(userId, lessonId, perLessonXp, perLessonCoins);
  res.json({ user: updated });
});

app.post('/api/progress/challenge', requireAuth, (req, res) => {
  const userId = (req as express.Request & { authUserId: string }).authUserId;
  const { challengeId, isDaily } = req.body ?? {};
  if (typeof challengeId !== 'string') {
    res.status(400).json({ error: 'Reto no válido.' });
    return;
  }
  const challenge = DAILY_CHALLENGES.find((c) => c.id === challengeId);
  if (!challenge) {
    res.status(404).json({ error: 'Reto no encontrado.' });
    return;
  }
  const todayKey = getTodayDateKey();
  const key = isDaily ? `${challenge.id}:${todayKey}` : challenge.id;
  const updated = markChallengeCompleted(
    userId,
    key,
    todayKey,
    Boolean(isDaily),
    challenge.xpReward,
    challenge.coinsReward
  );
  res.json({ user: updated });
});

app.post('/api/progress/bot-match', requireAuth, (req, res) => {
  const userId = (req as express.Request & { authUserId: string }).authUserId;
  const { outcome, botLevel } = req.body ?? {};
  if (outcome !== 'win' && outcome !== 'loss' && outcome !== 'draw') {
    res.status(400).json({ error: 'Resultado no válido.' });
    return;
  }
  const lvl = Number(botLevel) || 1;
  const coins = outcome === 'win' ? 15 + lvl * 10 : outcome === 'draw' ? 10 : 5;
  const xp = outcome === 'win' ? 25 + lvl * 10 : outcome === 'draw' ? 15 : 8;
  const updated = recordMatchResult(userId, outcome, 0, coins, xp);
  res.json({ user: updated });
});

app.get('/api/leaderboard', (_req, res) => {
  res.json({ players: getLeaderboard(10) });
});

// --- REAL-TIME WEBSOCKET MULTIPLAYER & MATCHMAKING ---

interface ClientConn {
  socket: WebSocket;
  connId: string;
  userId: string | null;
  username: string;
  elo: number;
  roomId: string | null;
}

interface QueueEntry {
  connId: string;
  timeSeconds: number;
  incrementSecs: number;
  joinedAt: number;
  timeoutHandle: NodeJS.Timeout;
}

interface OnlineRoom {
  id: string;
  blancaConnId: string;
  negraConnId: string;
  blancaUserId: string | null;
  negraUserId: string | null;
  blancaName: string;
  negraName: string;
  blancaElo: number;
  negraElo: number;
  state: GameState;
  timed: boolean;
  timers: { blanca: number; negra: number };
  incrementSecs: number;
  timerHandle: NodeJS.Timeout | null;
}

const clients = new Map<string, ClientConn>();
let waitingQueue: QueueEntry[] = [];
const rooms = new Map<string, OnlineRoom>();

function sendWs(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastPresence(): void {
  const onlineCount = clients.size;
  const queueCount = waitingQueue.length;
  for (const c of clients.values()) {
    sendWs(c.socket, {
      type: 'presence',
      onlineCount,
      queueCount,
    });
  }
}

function removeFromQueue(connId: string): void {
  const existing = waitingQueue.find((q) => q.connId === connId);
  if (existing) {
    clearTimeout(existing.timeoutHandle);
    waitingQueue = waitingQueue.filter((q) => q.connId !== connId);
  }
}

function finishRoom(
  room: OnlineRoom,
  reason: 'checkmate' | 'stalemate' | 'timeout' | 'resign' | 'disconnect',
  winnerColor: PieceColor | null
): void {
  if (room.timerHandle) {
    clearInterval(room.timerHandle);
    room.timerHandle = null;
  }

  // Update persisted Elo & rewards for authenticated players
  if (winnerColor === 'blanca' || winnerColor === 'negra') {
    const winnerId = winnerColor === 'blanca' ? room.blancaUserId : room.negraUserId;
    const loserId = winnerColor === 'blanca' ? room.negraUserId : room.blancaUserId;
    if (winnerId) recordMatchResult(winnerId, 'win', 18, 45, 50);
    if (loserId) recordMatchResult(loserId, 'loss', -14, 10, 15);
  } else {
    if (room.blancaUserId) recordMatchResult(room.blancaUserId, 'draw', 2, 20, 25);
    if (room.negraUserId) recordMatchResult(room.negraUserId, 'draw', 2, 20, 25);
  }

  const blancaClient = clients.get(room.blancaConnId);
  const negraClient = clients.get(room.negraConnId);
  const payload = {
    type: 'room_over',
    roomId: room.id,
    reason,
    winnerColor,
    state: room.state,
    timers: room.timers,
  };
  if (blancaClient) {
    blancaClient.roomId = null;
    sendWs(blancaClient.socket, payload);
  }
  if (negraClient) {
    negraClient.roomId = null;
    sendWs(negraClient.socket, payload);
  }
  rooms.delete(room.id);
}

function emitRoomState(room: OnlineRoom, lastEvent?: string): void {
  const payload = {
    type: 'room_state',
    roomId: room.id,
    state: room.state,
    timers: room.timers,
    timed: room.timed,
    incrementSecs: room.incrementSecs,
    lastEvent: lastEvent || 'move',
    players: {
      blanca: { name: room.blancaName, elo: room.blancaElo },
      negra: { name: room.negraName, elo: room.negraElo },
    },
  };
  const b = clients.get(room.blancaConnId);
  const n = clients.get(room.negraConnId);
  if (b) sendWs(b.socket, payload);
  if (n) sendWs(n.socket, payload);
}

function attachWebSockets(server: http.Server): void {
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (socket, req) => {
    const cookies = parseCookies(req.headers.cookie);
    const cookieToken = cookies[SESSION_COOKIE_NAME] || '';
    const authUser = getUserBySessionToken(cookieToken);

    const connId = crypto.randomUUID();
    const client: ClientConn = {
      socket,
      connId,
      userId: authUser ? authUser.id : null,
      username: authUser ? authUser.username : `Invitado-${connId.slice(0, 4)}`,
      elo: authUser ? authUser.elo : 1000,
      roomId: null,
    };
    clients.set(connId, client);

    sendWs(socket, {
      type: 'connected',
      connId,
      username: client.username,
      onlineCount: clients.size,
      queueCount: waitingQueue.length,
    });
    broadcastPresence();

    socket.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }

      if (msg.type === 'auth_sync') {
        const token = typeof msg.token === 'string' ? msg.token : '';
        const user = getUserBySessionToken(token);
        if (user) {
          client.userId = user.id;
          client.username = user.username;
          client.elo = user.elo;
        }
        return;
      }

      if (msg.type === 'find_match') {
        if (client.roomId) return;
        removeFromQueue(connId);

        const timeSeconds = typeof msg.timeSeconds === 'number' ? Math.max(0, msg.timeSeconds) : 600;
        const incrementSecs =
          typeof msg.incrementSecs === 'number' ? Math.max(0, Math.min(30, msg.incrementSecs)) : 0;

        // Look for another real human player currently waiting in queue
        const opponentIdx = waitingQueue.findIndex(
          (q) => q.connId !== connId && clients.has(q.connId)
        );

        if (opponentIdx !== -1) {
          const opponentEntry = waitingQueue[opponentIdx];
          removeFromQueue(opponentEntry.connId);
          const oppClient = clients.get(opponentEntry.connId)!;

          const blancaFirst = Math.random() < 0.5;
          const blancaClient = blancaFirst ? client : oppClient;
          const negraClient = blancaFirst ? oppClient : client;

          const roomId = crypto.randomUUID();
          const timed = timeSeconds > 0;
          const room: OnlineRoom = {
            id: roomId,
            blancaConnId: blancaClient.connId,
            negraConnId: negraClient.connId,
            blancaUserId: blancaClient.userId,
            negraUserId: negraClient.userId,
            blancaName: blancaClient.username,
            negraName: negraClient.username,
            blancaElo: blancaClient.elo,
            negraElo: negraClient.elo,
            state: createInitialGameState(),
            timed,
            timers: { blanca: timeSeconds, negra: timeSeconds },
            incrementSecs,
            timerHandle: null,
          };

          blancaClient.roomId = roomId;
          negraClient.roomId = roomId;
          rooms.set(roomId, room);

          if (timed) {
            room.timerHandle = setInterval(() => {
              if (!rooms.has(roomId)) return;
              const turn = room.state.currentPlayer;
              room.timers[turn] = Math.max(0, room.timers[turn] - 1);
              if (room.timers[turn] <= 0) {
                finishRoom(room, 'timeout', oppositeColor(turn));
              } else {
                const b = clients.get(room.blancaConnId);
                const n = clients.get(room.negraConnId);
                const tickPayload = { type: 'timer_tick', roomId, timers: room.timers };
                if (b) sendWs(b.socket, tickPayload);
                if (n) sendWs(n.socket, tickPayload);
              }
            }, 1000);
          }

          sendWs(blancaClient.socket, {
            type: 'match_found',
            roomId,
            myColor: 'blanca',
            state: room.state,
            timers: room.timers,
            timed,
            incrementSecs,
            players: {
              blanca: { name: room.blancaName, elo: room.blancaElo },
              negra: { name: room.negraName, elo: room.negraElo },
            },
          });

          sendWs(negraClient.socket, {
            type: 'match_found',
            roomId,
            myColor: 'negra',
            state: room.state,
            timers: room.timers,
            timed,
            incrementSecs,
            players: {
              blanca: { name: room.blancaName, elo: room.blancaElo },
              negra: { name: room.negraName, elo: room.negraElo },
            },
          });

          broadcastPresence();
          return;
        }

        // No opponent currently in queue — check briefly for real players before reporting none online
        const timeoutHandle = setTimeout(() => {
          const stillQueued = waitingQueue.some((q) => q.connId === connId);
          if (stillQueued && socket.readyState === WebSocket.OPEN) {
            sendWs(socket, {
              type: 'no_players_online',
              onlineCount: clients.size,
              queueCount: waitingQueue.length,
            });
          }
        }, 1600);

        waitingQueue.push({
          connId,
          timeSeconds,
          incrementSecs,
          joinedAt: Date.now(),
          timeoutHandle,
        });

        sendWs(socket, {
          type: 'queue_waiting',
          onlineCount: clients.size,
          queueCount: waitingQueue.length,
        });
        broadcastPresence();
        return;
      }

      if (msg.type === 'cancel_queue') {
        removeFromQueue(connId);
        broadcastPresence();
        return;
      }

      if (msg.type === 'make_move') {
        if (!client.roomId) return;
        const room = rooms.get(client.roomId);
        if (!room || room.state.status !== 'playing') return;

        const playerColor: PieceColor | null =
          room.blancaConnId === connId
            ? 'blanca'
            : room.negraConnId === connId
              ? 'negra'
              : null;

        if (!playerColor || room.state.currentPlayer !== playerColor) {
          sendWs(socket, { type: 'move_rejected', reason: 'not_your_turn' });
          return;
        }

        const fromRow = Number(msg.fromRow);
        const fromCol = Number(msg.fromCol);
        const toRow = Number(msg.toRow);
        const toCol = Number(msg.toCol);

        const res = applyMove(room.state, fromRow, fromCol, toRow, toCol);
        if (!res.valid) {
          sendWs(socket, { type: 'move_rejected', reason: 'illegal_move' });
          return;
        }

        room.state = res.nextState;
        if (room.timed) {
          room.timers[playerColor] += room.incrementSecs;
        }

        const eventTag = res.isCheck
          ? 'check'
          : res.wasCapture
            ? 'capture'
            : 'move';

        if (room.state.status === 'checkmate') {
          emitRoomState(room, eventTag);
          finishRoom(room, 'checkmate', room.state.winner);
        } else if (room.state.status === 'stalemate') {
          emitRoomState(room, eventTag);
          finishRoom(room, 'stalemate', null);
        } else {
          emitRoomState(room, eventTag);
        }
        return;
      }

      if (msg.type === 'resign') {
        if (!client.roomId) return;
        const room = rooms.get(client.roomId);
        if (!room) return;
        const loserColor: PieceColor | null =
          room.blancaConnId === connId ? 'blanca' : room.negraConnId === connId ? 'negra' : null;
        if (!loserColor) return;
        finishRoom(room, 'resign', oppositeColor(loserColor));
      }
    });

    socket.on('close', () => {
      removeFromQueue(connId);
      if (client.roomId) {
        const room = rooms.get(client.roomId);
        if (room) {
          const loserColor: PieceColor =
            room.blancaConnId === connId ? 'blanca' : 'negra';
          finishRoom(room, 'disconnect', oppositeColor(loserColor));
        }
      }
      clients.delete(connId);
      broadcastPresence();
    });
  });
}

async function startServer() {
  const server = http.createServer(app);
  attachWebSockets(server);

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProd || !fs.existsSync(distDir)) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Saikumathon server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
