import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  getAuth,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  verifyBeforeUpdateEmail,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  serverTimestamp,
  setDoc,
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

export {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  verifyBeforeUpdateEmail,
};
