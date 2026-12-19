import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
  verifyBeforeUpdateEmail,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import type { UserProfile } from './components/AuthModal.tsx';
import { applyMove, createInitialGameState } from './engine/saikumathon.ts';
import type { GameState, PieceColor } from './engine/saikumathon.ts';
import type { ContactFormConfig } from './utils/googleForms.ts';

export const firebaseApp = initializeApp(firebaseConfig);
export const auth = getAuth(firebaseApp);
export const db = getFirestore(firebaseApp, firebaseConfig.firestoreDatabaseId);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Separate least-privilege provider used only when creating/configuring the Google Form
export const FORMS_SCOPES = ['https://www.googleapis.com/auth/forms.body'] as const;
const googleFormsProvider = new GoogleAuthProvider();
for (const scope of FORMS_SCOPES) {
  googleFormsProvider.addScope(scope);
}
googleFormsProvider.setCustomParameters({ prompt: 'select_account' });

// Strictly in-memory OAuth access token cache (never stored in localStorage/sessionStorage)
let cachedFormsAccessToken: string | null = null;

export function getCachedFormsAccessToken(): string | null {
  return cachedFormsAccessToken;
}

export function clearCachedFormsAccessToken(): void {
  cachedFormsAccessToken = null;
}

export async function signInForGoogleForms(): Promise<{ accessToken: string; uid: string }> {
  const result = await signInWithPopup(auth, googleFormsProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error('NO_FORMS_ACCESS_TOKEN');
  }
  cachedFormsAccessToken = credential.accessToken;
  return { accessToken: cachedFormsAccessToken, uid: result.user.uid };
}

if (typeof window !== 'undefined') {
  onAuthStateChanged(auth, (fbUser) => {
    if (!fbUser) {
      cachedFormsAccessToken = null;
    }
  });
}

export function isFirebaseUserReady(
  fbUser: { isAnonymous?: boolean } | null | undefined
): boolean {
  return Boolean(fbUser && !fbUser.isAnonymous);
}

export function formatFirebaseAuthError(err: unknown, lang: 'es' | 'en' = 'es'): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const msg = err instanceof Error ? err.message : String(err || '');
  const host = typeof window !== 'undefined' ? window.location.hostname : '';

  if (code === 'auth/popup-closed-by-user' || msg.includes('popup-closed-by-user')) {
    return '';
  }
  if (code === 'auth/cancelled-popup-request') {
    return lang === 'es'
      ? 'Se canceló la ventana anterior. Pulsa de nuevo para iniciar con Google.'
      : 'Previous popup was cancelled. Click again to sign in with Google.';
  }
  if (code === 'auth/unauthorized-domain' || msg.includes('unauthorized-domain')) {
    return lang === 'es'
      ? `El dominio "${host}" no está autorizado en Firebase. Añádelo en Firebase Console -> Authentication -> Settings -> Authorized domains.`
      : `Domain "${host}" is not authorized in Firebase. Add it in Firebase Console -> Authentication -> Settings -> Authorized domains.`;
  }
  if (code === 'auth/popup-blocked' || msg.includes('popup-blocked')) {
    return lang === 'es'
      ? 'El navegador bloqueó la ventana emergente de Google. Permite las ventanas emergentes para este sitio e inténtalo de nuevo.'
      : 'Your browser blocked the Google sign-in popup. Please allow popups for this site and try again.';
  }
  if (code === 'auth/operation-not-allowed') {
    return lang === 'es'
      ? 'Este método de acceso no está habilitado todavía en Firebase Authentication.'
      : 'This sign-in method is not enabled in Firebase Authentication yet.';
  }
  if (code === 'auth/email-already-in-use') {
    return lang === 'es'
      ? 'Ese correo electrónico ya está registrado. Inicia sesión o restaura tu contraseña.'
      : 'That email is already registered. Sign in or reset your password.';
  }
  if (code === 'auth/weak-password') {
    return lang === 'es'
      ? 'La contraseña debe tener al menos 6 caracteres.'
      : 'Password must be at least 6 characters.';
  }
  if (code === 'auth/invalid-email') {
    return lang === 'es'
      ? 'El correo electrónico no tiene un formato válido.'
      : 'Invalid email address format.';
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return lang === 'es'
      ? 'Usuario, correo o contraseña incorrectos.'
      : 'Incorrect username, email, or password.';
  }
  if (code === 'auth/too-many-requests') {
    return lang === 'es'
      ? 'Demasiados intentos seguidos. Espera unos minutos e inténtalo de nuevo.'
      : 'Too many attempts. Please wait a few minutes and try again.';
  }
  if (code === 'auth/network-request-failed') {
    return lang === 'es'
      ? 'Error de red al conectar con Firebase. Revisa tu conexión.'
      : 'Network error connecting to Firebase. Check your connection.';
  }
  if (code === 'auth/account-exists-with-different-credential') {
    return lang === 'es'
      ? 'Ya existe una cuenta con ese correo usando otro método de inicio de sesión.'
      : 'An account already exists with this email using a different sign-in method.';
  }

  return lang === 'es'
    ? `No se pudo completar el acceso con Firebase${code ? ` (${code})` : ''}.`
    : `Could not complete Firebase sign-in${code ? ` (${code})` : ''}.`;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

if (typeof window !== 'undefined') {
  testConnection();
}

export function sanitizeValidUsername(raw: string, fallbackUid?: string): string {
  const cleaned = raw
    .trim()
    .replace(/\s+/g, '_')
    .replace(/[^a-zA-Z0-9_\-.]/g, '')
    .slice(0, 24);
  if (cleaned.length >= 3) return cleaned;
  const suffix = (fallbackUid || 'user').replace(/[^a-zA-Z0-9]/g, '').slice(0, 6) || '1234';
  return `Player_${suffix}`.slice(0, 24);
}

export function getOnlineTabSessionId(uid: string): string {
  const safeUid = uid.replace(/[^a-zA-Z0-9_\-.]/g, '').slice(0, 32) || 'user';
  if (typeof window !== 'undefined' && window.sessionStorage) {
    const key = `saiku_online_sid_${safeUid}`;
    const existing = window.sessionStorage.getItem(key);
    if (existing && /^[a-zA-Z0-9_\-.]{6,128}$/.test(existing)) {
      return existing;
    }
    const rand = Math.random().toString(36).slice(2, 10);
    const created = `${safeUid}_${rand}`.slice(0, 128);
    window.sessionStorage.setItem(key, created);
    return created;
  }
  return `${safeUid}_${Math.random().toString(36).slice(2, 10)}`;
}

export async function syncVerifiedUserToFirestore(profile: UserProfile): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser || currentUser.isAnonymous) {
    return;
  }

  const uid = currentUser.uid;
  const safeUsername = sanitizeValidUsername(profile.username, uid);
  const usernameLower = safeUsername.toLowerCase();
  const safeAvatar =
    profile.avatarUrl && profile.avatarUrl.length <= 75000
      ? profile.avatarUrl
      : './assets/blanca-perro.png';

  try {
    const existingSnap = await getDocFromServer(doc(db, 'users', uid)).catch(() => null);
    const hasExisting = Boolean(existingSnap && existingSnap.exists());

    await setDoc(
      doc(db, 'users', uid),
      {
        uid,
        username: safeUsername,
        usernameLower,
        email: profile.email || currentUser.email || '',
        avatarUrl: safeAvatar,
        elo: Math.max(100, Math.min(5000, Math.round(profile.elo))),
        coins: Math.max(0, Math.round(profile.coins)),
        xp: Math.max(0, Math.round(profile.xp)),
        streak: Math.max(0, Math.round(profile.streak)),
        previousStreak: Math.max(0, Math.round(profile.previousStreak)),
        streakFreezes: Math.max(0, Math.round(profile.streakFreezes)),
        hintCredits: Math.max(0, Math.round(profile.hintCredits)),
        undoTokens: Math.max(0, Math.round(profile.undoTokens)),
        lastDailyDate: profile.lastDailyDate || '',
        wins: Math.max(0, Math.round(profile.wins)),
        losses: Math.max(0, Math.round(profile.losses)),
        draws: Math.max(0, Math.round(profile.draws)),
        completedChallenges: profile.completedChallenges.slice(-50),
        hideLeaderboardName: Boolean(profile.hideLeaderboardName),
        ...(hasExisting ? {} : { createdAt: serverTimestamp() }),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    console.warn('Could not sync user profile:', err);
  }

  try {
    const hideName = Boolean(profile.hideLeaderboardName);
    await setDoc(
      doc(db, 'leaderboard', uid),
      {
        uid,
        username: hideName ? 'Anonimo' : safeUsername,
        avatarUrl: safeAvatar,
        elo: Math.max(100, Math.min(5000, Math.round(profile.elo))),
        wins: Math.max(0, Math.round(profile.wins)),
        xp: Math.max(0, Math.round(profile.xp)),
        hideName,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    console.warn('Could not sync leaderboard entry:', err);
  }

  try {
    const unameRef = doc(db, 'usernames', usernameLower);
    const existingUnameSnap = await getDocFromServer(unameRef).catch(() => null);
    if (!existingUnameSnap || !existingUnameSnap.exists()) {
      await setDoc(unameRef, {
        uid,
        username: safeUsername,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (existingUnameSnap.data()?.uid === uid && existingUnameSnap.data()?.username !== safeUsername) {
      await updateDoc(unameRef, {
        username: safeUsername,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    console.warn('Could not sync username lookup:', err);
  }
}

export async function syncLessonToFirestore(lessonId: string): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser || currentUser.isAnonymous) return;
  const uid = currentUser.uid;
  const path = `users/${uid}/lessons/${lessonId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'lessons', lessonId), {
      uid,
      lessonId,
      completedAt: serverTimestamp(),
    });
  } catch (err) {
    if (err instanceof Error && err.message.includes('Missing or insufficient permissions')) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  }
}

export async function loadUserProfileFromFirestore(uid: string): Promise<UserProfile | null> {
  if (!auth.currentUser || auth.currentUser.uid !== uid) return null;
  try {
    const snap = await getDocFromServer(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const data = snap.data();
    const lessonsSnap = await getDocs(
      query(collection(db, 'users', uid, 'lessons'), where('uid', '==', uid))
    ).catch(() => null);
    const completedLessons = lessonsSnap
      ? lessonsSnap.docs.map((d) => String(d.data().lessonId || d.id))
      : [];

    return {
      id: uid,
      username: String(data.username || 'Player'),
      email: typeof data.email === 'string' ? data.email : auth.currentUser.email,
      avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : './assets/blanca-perro.png',
      elo: Number(data.elo ?? 1200),
      coins: Number(data.coins ?? 100),
      xp: Number(data.xp ?? 0),
      streak: Number(data.streak ?? 0),
      previousStreak: Number(data.previousStreak ?? 0),
      streakFreezes: Number(data.streakFreezes ?? 0),
      hintCredits: Number(data.hintCredits ?? 2),
      undoTokens: Number(data.undoTokens ?? 1),
      lastDailyDate: typeof data.lastDailyDate === 'string' && data.lastDailyDate ? data.lastDailyDate : null,
      wins: Number(data.wins ?? 0),
      losses: Number(data.losses ?? 0),
      draws: Number(data.draws ?? 0),
      completedLessons,
      completedChallenges: Array.isArray(data.completedChallenges)
        ? data.completedChallenges.map(String)
        : [],
      hideLeaderboardName: Boolean(data.hideLeaderboardName),
      firebaseUid: uid,
    };
  } catch {
    return null;
  }
}

export async function fetchLeaderboardFromFirestore(): Promise<
  Array<{
    username: string;
    avatarUrl?: string;
    elo: number;
    wins: number;
    xp: number;
    hideName?: boolean;
  }>
> {
  if (!auth.currentUser) return [];
  try {
    const q = query(collection(db, 'leaderboard'), orderBy('xp', 'desc'), limit(20));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const rawName = String(data.username || 'Player');
      const hideName = Boolean(data.hideName || rawName === 'Anonimo');
      return {
        username: hideName ? 'Anonimo' : rawName,
        avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : './assets/blanca-perro.png',
        elo: Number(data.elo ?? 1200),
        wins: Number(data.wins ?? 0),
        xp: Number(data.xp ?? 0),
        hideName,
      };
    });
  } catch {
    return [];
  }
}

// =========================================================================
// Real-Time Multiplayer via Firestore (Cross-PC on GitHub Pages / Web)
// =========================================================================

export function startFirestorePresence(
  username: string,
  elo: number,
  onCountsChange: (onlineCount: number, queueCount: number) => void
): () => void {
  const currentUser = auth.currentUser;
  if (!currentUser || currentUser.isAnonymous) {
    return () => undefined;
  }

  const uid = currentUser.uid;
  const sessionId = getOnlineTabSessionId(uid);
  const safeName = sanitizeValidUsername(username, uid);
  const safeElo = Math.max(100, Math.min(5000, Math.round(elo || 1200)));
  const presenceRef = doc(db, 'online_presence', sessionId);

  let activeOnline = 1;
  let activeQueue = 0;

  const publishPresence = () => {
    setDoc(presenceRef, {
      sessionId,
      uid,
      username: safeName,
      elo: safeElo,
      lastSeen: serverTimestamp(),
    }).catch((err) => {
      console.warn('Could not publish online presence:', err);
    });
  };

  publishPresence();
  const heartbeatId = setInterval(publishPresence, 25_000);

  const presenceQuery = query(collection(db, 'online_presence'), limit(50));
  const unsubPresence = onSnapshot(
    presenceQuery,
    (snap) => {
      const now = Date.now();
      let count = 0;
      snap.forEach((d) => {
        const ts = d.data().lastSeen as { toMillis?: () => number } | null | undefined;
        if (!ts || typeof ts.toMillis !== 'function') {
          count += 1;
        } else if (now - ts.toMillis() <= 75_000) {
          count += 1;
        }
      });
      activeOnline = Math.max(1, count);
      onCountsChange(activeOnline, activeQueue);
    },
    (err) => {
      console.warn('Online presence listener error:', err);
    }
  );

  const queueQuery = query(
    collection(db, 'online_queue'),
    where('status', '==', 'waiting'),
    limit(50)
  );
  const unsubQueue = onSnapshot(
    queueQuery,
    (snap) => {
      const now = Date.now();
      let count = 0;
      snap.forEach((d) => {
        const ts = d.data().updatedAt as { toMillis?: () => number } | null | undefined;
        if (!ts || typeof ts.toMillis !== 'function') {
          count += 1;
        } else if (now - ts.toMillis() <= 90_000) {
          count += 1;
        }
      });
      activeQueue = count;
      onCountsChange(activeOnline, activeQueue);
    },
    (err) => {
      console.warn('Online queue listener error:', err);
    }
  );

  const onPageHide = () => {
    deleteDoc(presenceRef).catch(() => undefined);
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', onPageHide);
  }

  return () => {
    clearInterval(heartbeatId);
    unsubPresence();
    unsubQueue();
    if (typeof window !== 'undefined') {
      window.removeEventListener('pagehide', onPageHide);
    }
    deleteDoc(presenceRef).catch(() => undefined);
  };
}

export interface FirestoreMatchJoined {
  matchId: string;
  myColor: PieceColor;
  mySessionId: string;
}

export function enterFirestoreMatchmaking(options: {
  username: string;
  elo: number;
  timed: boolean;
  timeSeconds: number;
  incrementSecs: number;
  onWaiting: () => void;
  onNoPlayersYet: () => void;
  onMatched: (info: FirestoreMatchJoined) => void;
  onError?: (err: unknown) => void;
}): () => Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser || currentUser.isAnonymous) {
    options.onNoPlayersYet();
    return async () => undefined;
  }

  const uid = currentUser.uid;
  const sessionId = getOnlineTabSessionId(uid);
  const safeName = sanitizeValidUsername(options.username, uid);
  const safeElo = Math.max(100, Math.min(5000, Math.round(options.elo || 1200)));
  const safeTime = options.timed ? Math.max(60, Math.min(7200, Math.round(options.timeSeconds))) : 0;
  const safeInc = options.timed ? Math.max(0, Math.min(30, Math.round(options.incrementSecs))) : 0;
  const myQueueRef = doc(db, 'online_queue', sessionId);

  let disposed = false;
  let matchedDelivered = false;
  let matchingInFlight = false;
  let unsubSelf: (() => void) | null = null;
  let unsubPool: (() => void) | null = null;
  let noPlayersTimer: ReturnType<typeof setTimeout> | null = null;
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null;

  const cleanup = async (removeQueueDoc: boolean) => {
    disposed = true;
    if (noPlayersTimer) clearTimeout(noPlayersTimer);
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    if (unsubSelf) unsubSelf();
    if (unsubPool) unsubPool();
    if (removeQueueDoc) {
      await deleteDoc(myQueueRef).catch(() => undefined);
    }
  };

  const deliverMatch = async (matchId: string, colorHint?: PieceColor) => {
    if (matchedDelivered || disposed) return;
    matchedDelivered = true;
    await cleanup(true);
    let myColor: PieceColor | undefined = colorHint;
    if (!myColor) {
      const mSnap = await getDoc(doc(db, 'online_matches', matchId)).catch(() => null);
      if (mSnap && mSnap.exists()) {
        const md = mSnap.data();
        myColor = md.blancaSessionId === sessionId ? 'blanca' : 'negra';
      }
    }
    options.onMatched({
      matchId,
      myColor: myColor || 'blanca',
      mySessionId: sessionId,
    });
  };

  const tryClaimOpponent = async (
    oppData: {
      sessionId: string;
      uid: string;
      username: string;
      elo: number;
      timed: boolean;
      timeSeconds: number;
      incrementSecs: number;
    },
    alsoUpdateMyQueueDoc: boolean
  ): Promise<boolean> => {
    if (disposed || matchedDelivered || matchingInFlight) return false;
    matchingInFlight = true;
    try {
      const matchId = `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      const oppRef = doc(db, 'online_queue', oppData.sessionId);
      const matchRef = doc(db, 'online_matches', matchId);
      const blancaFirst = Math.random() < 0.5;
      const myColor: PieceColor = blancaFirst ? 'blanca' : 'negra';

      const matchTimed = Boolean(oppData.timed || options.timed);
      const matchTimeSecs = matchTimed
        ? Math.max(60, Math.min(7200, Math.round(oppData.timeSeconds || safeTime || 600)))
        : 0;
      const matchInc = matchTimed
        ? Math.max(0, Math.min(30, Math.round(oppData.timed ? oppData.incrementSecs : safeInc)))
        : 0;

      const blanca = blancaFirst
        ? { uid, sessionId, name: safeName, elo: safeElo }
        : {
            uid: oppData.uid,
            sessionId: oppData.sessionId,
            name: sanitizeValidUsername(oppData.username, oppData.uid),
            elo: Math.max(100, Math.min(5000, Math.round(oppData.elo || 1200))),
          };
      const negra = blancaFirst
        ? {
            uid: oppData.uid,
            sessionId: oppData.sessionId,
            name: sanitizeValidUsername(oppData.username, oppData.uid),
            elo: Math.max(100, Math.min(5000, Math.round(oppData.elo || 1200))),
          }
        : { uid, sessionId, name: safeName, elo: safeElo };

      await runTransaction(db, async (tx) => {
        const oppSnap = await tx.get(oppRef);
        if (!oppSnap.exists() || oppSnap.data().status !== 'waiting') {
          throw new Error('OPPONENT_UNAVAILABLE');
        }
        if (alsoUpdateMyQueueDoc) {
          const mySnap = await tx.get(myQueueRef);
          if (!mySnap.exists() || mySnap.data().status !== 'waiting') {
            throw new Error('SELF_ALREADY_MATCHED');
          }
        }

        tx.set(matchRef, {
          matchId,
          blancaUid: blanca.uid,
          negraUid: negra.uid,
          blancaSessionId: blanca.sessionId,
          negraSessionId: negra.sessionId,
          blancaName: blanca.name,
          negraName: negra.name,
          blancaElo: blanca.elo,
          negraElo: negra.elo,
          timed: matchTimed,
          timeSeconds: matchTimeSecs,
          incrementSecs: matchInc,
          blancaRemaining: matchTimeSecs,
          negraRemaining: matchTimeSecs,
          turn: 'blanca',
          moveCount: 0,
          status: 'playing',
          winnerColor: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        tx.update(oppRef, {
          status: 'matched',
          matchId,
          updatedAt: serverTimestamp(),
        });

        if (alsoUpdateMyQueueDoc) {
          tx.update(myQueueRef, {
            status: 'matched',
            matchId,
            updatedAt: serverTimestamp(),
          });
        }
      });

      await deliverMatch(matchId, myColor);
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg !== 'OPPONENT_UNAVAILABLE' && msg !== 'SELF_ALREADY_MATCHED') {
        console.warn('Matchmaking claim failed:', err);
      }
      matchingInFlight = false;
      return false;
    }
  };

  (async () => {
    try {
      const waitingSnap = await getDocs(
        query(collection(db, 'online_queue'), where('status', '==', 'waiting'), limit(20))
      );
      if (disposed) return;

      const now = Date.now();
      const candidates = waitingSnap.docs
        .map((d) => d.data())
        .filter((d) => {
          if (d.sessionId === sessionId) return false;
          const ts = d.updatedAt as { toMillis?: () => number } | null | undefined;
          return !ts || typeof ts.toMillis !== 'function' || now - ts.toMillis() <= 90_000;
        })
        .sort((a, b) => Number(a.uid !== uid ? 0 : 1) - Number(b.uid !== uid ? 0 : 1));

      for (const opp of candidates) {
        const ok = await tryClaimOpponent(
          {
            sessionId: String(opp.sessionId),
            uid: String(opp.uid),
            username: String(opp.username || 'Player'),
            elo: Number(opp.elo ?? 1200),
            timed: Boolean(opp.timed),
            timeSeconds: Number(opp.timeSeconds ?? 0),
            incrementSecs: Number(opp.incrementSecs ?? 0),
          },
          false
        );
        if (ok) return;
      }

      if (disposed) return;
      // Delete any stale queue document first so setDoc is guaranteed to be a clean create.
      await deleteDoc(myQueueRef).catch(() => undefined);
      await setDoc(myQueueRef, {
        sessionId,
        uid,
        username: safeName,
        elo: safeElo,
        timed: options.timed,
        timeSeconds: safeTime,
        incrementSecs: safeInc,
        status: 'waiting',
        matchId: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      options.onWaiting();

      unsubSelf = onSnapshot(
        myQueueRef,
        (snap) => {
          if (!snap.exists() || disposed) return;
          const d = snap.data();
          if (d.status === 'matched' && typeof d.matchId === 'string' && d.matchId) {
            deliverMatch(d.matchId);
          }
        },
        (err) => {
          console.error('Matchmaking self listener error:', err);
          options.onError?.(err);
        }
      );

      unsubPool = onSnapshot(
        query(collection(db, 'online_queue'), where('status', '==', 'waiting'), limit(20)),
        async (snap) => {
          if (disposed || matchedDelivered || matchingInFlight) return;
          const curNow = Date.now();
          for (const d of snap.docs) {
            const opp = d.data();
            const oppSid = String(opp.sessionId || '');
            if (!oppSid || oppSid === sessionId) continue;
            const ts = opp.updatedAt as { toMillis?: () => number } | null | undefined;
            if (ts && typeof ts.toMillis === 'function' && curNow - ts.toMillis() > 90_000) {
              continue;
            }
            // Deterministic tie-breaker when two players enter queue simultaneously
            if (sessionId < oppSid) {
              const ok = await tryClaimOpponent(
                {
                  sessionId: oppSid,
                  uid: String(opp.uid),
                  username: String(opp.username || 'Player'),
                  elo: Number(opp.elo ?? 1200),
                  timed: Boolean(opp.timed),
                  timeSeconds: Number(opp.timeSeconds ?? 0),
                  incrementSecs: Number(opp.incrementSecs ?? 0),
                },
                true
              );
              if (ok) return;
            }
          }
        },
        (err) => {
          console.error('Matchmaking pool listener error:', err);
          options.onError?.(err);
        }
      );

      heartbeatTimer = setInterval(() => {
        if (disposed || matchedDelivered) return;
        updateDoc(myQueueRef, {
          timed: options.timed,
          timeSeconds: safeTime,
          incrementSecs: safeInc,
          updatedAt: serverTimestamp(),
        }).catch(() => undefined);
      }, 25_000);

      noPlayersTimer = setTimeout(() => {
        if (!disposed && !matchedDelivered) {
          options.onNoPlayersYet();
        }
      }, 10_000);
    } catch (err) {
      console.error('Failed to enter matchmaking queue:', err);
      if (options.onError) {
        options.onError(err);
      } else {
        options.onNoPlayersYet();
      }
    }
  })();

  return () => cleanup(true);
}

export interface FirestoreSyncedMatchSnapshot {
  matchId: string;
  myColor: PieceColor;
  state: GameState;
  timers: { blanca: number; negra: number };
  timed: boolean;
  timeSeconds: number;
  incrementSecs: number;
  players: {
    blanca: { name: string; elo: number; uid: string };
    negra: { name: string; elo: number; uid: string };
  };
  status: 'playing' | 'checkmate' | 'stalemate' | 'timeout' | 'resign' | 'draw';
  winnerColor: PieceColor | null;
  moveCount: number;
  lastEvent: 'init' | 'move' | 'capture' | 'check';
}

export function subscribeFirestoreMatch(
  matchId: string,
  mySessionId: string,
  onSync: (snapshot: FirestoreSyncedMatchSnapshot) => void,
  onError?: (err: unknown) => void
): () => void {
  let latestMeta: Record<string, unknown> | null = null;
  let latestMoves: Array<{
    moveIndex: number;
    fromRow: number;
    fromCol: number;
    toRow: number;
    toCol: number;
  }> = [];

  const emitCombined = () => {
    if (!latestMeta) return;
    let state = createInitialGameState();
    let lastEvent: 'init' | 'move' | 'capture' | 'check' = 'init';
    for (const m of latestMoves) {
      const res = applyMove(state, m.fromRow, m.fromCol, m.toRow, m.toCol);
      if (res.valid) {
        state = res.nextState;
        lastEvent = res.isCheck ? 'check' : res.wasCapture ? 'capture' : 'move';
      }
    }

    const blancaUid = String(latestMeta.blancaUid || '');
    const negraUid = String(latestMeta.negraUid || '');
    const blancaSid = String(latestMeta.blancaSessionId || '');
    const negraSid = String(latestMeta.negraSessionId || '');
    const currentUid = auth.currentUser?.uid || '';

    const myColor: PieceColor =
      blancaSid === mySessionId
        ? 'blanca'
        : negraSid === mySessionId
          ? 'negra'
          : blancaUid === currentUid
            ? 'blanca'
            : 'negra';

    const rawWinner = String(latestMeta.winnerColor || '');
    const winnerColor: PieceColor | null =
      rawWinner === 'blanca' ? 'blanca' : rawWinner === 'negra' ? 'negra' : null;

    const status = String(
      latestMeta.status || 'playing'
    ) as FirestoreSyncedMatchSnapshot['status'];

    onSync({
      matchId,
      myColor,
      state,
      timers: {
        blanca: Number(latestMeta.blancaRemaining ?? 0),
        negra: Number(latestMeta.negraRemaining ?? 0),
      },
      timed: Boolean(latestMeta.timed),
      timeSeconds: Number(latestMeta.timeSeconds ?? 0),
      incrementSecs: Number(latestMeta.incrementSecs ?? 0),
      players: {
        blanca: {
          name: String(latestMeta.blancaName || 'Blancas'),
          elo: Number(latestMeta.blancaElo ?? 1200),
          uid: blancaUid,
        },
        negra: {
          name: String(latestMeta.negraName || 'Negras'),
          elo: Number(latestMeta.negraElo ?? 1200),
          uid: negraUid,
        },
      },
      status,
      winnerColor,
      moveCount: Number(latestMeta.moveCount ?? latestMoves.length),
      lastEvent,
    });
  };

  const unsubMeta = onSnapshot(
    doc(db, 'online_matches', matchId),
    (snap) => {
      if (!snap.exists()) return;
      latestMeta = snap.data() as Record<string, unknown>;
      emitCombined();
    },
    (err) => onError?.(err)
  );

  const unsubMoves = onSnapshot(
    query(collection(db, 'online_matches', matchId, 'moves'), orderBy('moveIndex', 'asc'), limit(500)),
    (snap) => {
      latestMoves = snap.docs.map((d) => {
        const md = d.data();
        return {
          moveIndex: Number(md.moveIndex ?? 0),
          fromRow: Number(md.fromRow ?? 0),
          fromCol: Number(md.fromCol ?? 0),
          toRow: Number(md.toRow ?? 0),
          toCol: Number(md.toCol ?? 0),
        };
      });
      emitCombined();
    },
    (err) => onError?.(err)
  );

  return () => {
    unsubMeta();
    unsubMoves();
  };
}

export async function submitFirestoreMove(params: {
  matchId: string;
  moveIndex: number;
  color: PieceColor;
  fromRow: number;
  fromCol: number;
  toRow: number;
  toCol: number;
  nextTurn: PieceColor;
  nextStatus: 'playing' | 'checkmate' | 'stalemate';
  winnerColor: PieceColor | null;
  blancaRemaining: number;
  negraRemaining: number;
}): Promise<boolean> {
  const currentUser = auth.currentUser;
  if (!currentUser || currentUser.isAnonymous) return false;
  const uid = currentUser.uid;
  const batch = writeBatch(db);
  const matchRef = doc(db, 'online_matches', params.matchId);
  const moveRef = doc(db, 'online_matches', params.matchId, 'moves', String(params.moveIndex));

  batch.set(moveRef, {
    moveIndex: params.moveIndex,
    playerUid: uid,
    color: params.color,
    fromRow: params.fromRow,
    fromCol: params.fromCol,
    toRow: params.toRow,
    toCol: params.toCol,
    createdAt: serverTimestamp(),
  });

  batch.update(matchRef, {
    turn: params.nextTurn,
    moveCount: params.moveIndex + 1,
    blancaRemaining: Math.max(0, Math.min(1209600, Math.round(params.blancaRemaining))),
    negraRemaining: Math.max(0, Math.min(1209600, Math.round(params.negraRemaining))),
    status: params.nextStatus,
    winnerColor: params.winnerColor || '',
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return true;
  } catch {
    return false;
  }
}

export async function finishFirestoreMatch(params: {
  matchId: string;
  status: 'resign' | 'timeout' | 'draw';
  winnerColor: PieceColor | null;
  blancaRemaining: number;
  negraRemaining: number;
}): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser || currentUser.isAnonymous) return;
  try {
    await updateDoc(doc(db, 'online_matches', params.matchId), {
      status: params.status,
      winnerColor: params.winnerColor || '',
      blancaRemaining: Math.max(0, Math.min(1209600, Math.round(params.blancaRemaining))),
      negraRemaining: Math.max(0, Math.min(1209600, Math.round(params.negraRemaining))),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Match may already be finalized
  }
}

export async function fetchContactFormConfigFromFirestore(): Promise<ContactFormConfig | null> {
  try {
    const snap = await getDoc(doc(db, 'app_config', 'contact_form'));
    if (!snap.exists()) return null;
    const d = snap.data();
    if (typeof d.formId === 'string' && typeof d.embedUrl === 'string') {
      return {
        formId: d.formId,
        embedUrl: d.embedUrl,
        updatedByUid: typeof d.updatedByUid === 'string' ? d.updatedByUid : '',
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function saveContactFormConfigToFirestore(
  config: { formId: string; embedUrl: string }
): Promise<boolean> {
  const currentUser = auth.currentUser;
  if (!currentUser || currentUser.isAnonymous) return false;
  const path = 'app_config/contact_form';
  try {
    await setDoc(doc(db, 'app_config', 'contact_form'), {
      formId: config.formId,
      embedUrl: config.embedUrl,
      updatedByUid: currentUser.uid,
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    if (err instanceof Error && err.message.includes('Missing or insufficient permissions')) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
    return false;
  }
}

export {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
  verifyBeforeUpdateEmail,
};
