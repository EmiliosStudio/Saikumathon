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
  verifyBeforeUpdateEmail,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import type { UserProfile } from './components/AuthModal.tsx';

export const firebaseApp = initializeApp(firebaseConfig);
export const auth = getAuth(firebaseApp);
export const db = getFirestore(firebaseApp, firebaseConfig.firestoreDatabaseId);
export const googleProvider = new GoogleAuthProvider();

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

export async function syncVerifiedUserToFirestore(profile: UserProfile): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified) {
    return;
  }

  const uid = currentUser.uid;
  const userPath = `users/${uid}`;
  const usernameLower = profile.username.toLowerCase();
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
        username: profile.username,
        usernameLower,
        email: profile.email || currentUser.email || '',
        avatarUrl: safeAvatar,
        elo: Math.max(100, Math.min(5000, profile.elo)),
        coins: Math.max(0, profile.coins),
        xp: Math.max(0, profile.xp),
        streak: Math.max(0, profile.streak),
        previousStreak: Math.max(0, profile.previousStreak),
        streakFreezes: Math.max(0, profile.streakFreezes),
        hintCredits: Math.max(0, profile.hintCredits),
        undoTokens: Math.max(0, profile.undoTokens),
        lastDailyDate: profile.lastDailyDate || '',
        wins: Math.max(0, profile.wins),
        losses: Math.max(0, profile.losses),
        draws: Math.max(0, profile.draws),
        completedChallenges: profile.completedChallenges.slice(0, 50),
        ...(hasExisting ? {} : { createdAt: serverTimestamp() }),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );

    await setDoc(
      doc(db, 'leaderboard', uid),
      {
        uid,
        username: profile.username,
        avatarUrl: safeAvatar,
        elo: Math.max(100, Math.min(5000, profile.elo)),
        wins: Math.max(0, profile.wins),
        xp: Math.max(0, profile.xp),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );

    await setDoc(
      doc(db, 'usernames', usernameLower),
      {
        uid,
        username: profile.username,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    // Only surface structured errors if unexpected; never crash casual gameplay on transient offline
    if (err instanceof Error && err.message.includes('Missing or insufficient permissions')) {
      handleFirestoreError(err, OperationType.WRITE, userPath);
    }
  }
}

export async function syncLessonToFirestore(lessonId: string): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified) return;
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
      firebaseUid: uid,
    };
  } catch {
    return null;
  }
}

export async function fetchLeaderboardFromFirestore(): Promise<
  Array<{ username: string; avatarUrl?: string; elo: number; wins: number; xp: number }>
> {
  if (!auth.currentUser) return [];
  try {
    const q = query(collection(db, 'leaderboard'), orderBy('elo', 'desc'), limit(20));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        username: String(data.username || 'Player'),
        avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : './assets/blanca-perro.png',
        elo: Number(data.elo ?? 1200),
        wins: Number(data.wins ?? 0),
        xp: Number(data.xp ?? 0),
      };
    });
  } catch {
    return [];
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
  verifyBeforeUpdateEmail,
};
