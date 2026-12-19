import {
  collection,
  deleteDoc,
  doc,
  getDoc,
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
import {
  auth,
  db,
  getOnlineTabSessionId,
  sanitizeValidUsername,
} from './firebase.ts';
import type { PieceColor } from './engine/saikumathon.ts';
import { clampFriendlyTimeControl, makePairId } from './utils/friends.ts';
import type { FriendlyTimeControl } from './utils/friends.ts';

export interface FriendshipRecord {
  friendshipId: string;
  userA: string;
  userB: string;
  nameA: string;
  nameB: string;
  avatarA: string;
  avatarB: string;
  requesterUid: string;
  status: 'pending' | 'accepted' | 'declined';
  updatedAtMs: number;
}

export interface FriendChatMessageRecord {
  messageId: string;
  senderUid: string;
  senderName: string;
  text: string;
  createdAtMs: number;
}

export interface FriendChallengeRecord {
  challengeId: string;
  fromUid: string;
  toUid: string;
  fromName: string;
  toName: string;
  fromAvatar: string;
  toAvatar: string;
  timed: boolean;
  timeSeconds: number;
  incrementSecs: number;
  daysPerMove: number;
  colorChoice: 'random' | 'blanca' | 'negra';
  status: 'pending' | 'accepted' | 'declined' | 'cancelled';
  matchId: string;
  updatedAtMs: number;
}

export interface FriendlyMatchSummary {
  matchId: string;
  blancaUid: string;
  negraUid: string;
  blancaName: string;
  negraName: string;
  timed: boolean;
  timeSeconds: number;
  incrementSecs: number;
  blancaRemaining: number;
  negraRemaining: number;
  turn: PieceColor;
  moveCount: number;
  status: 'playing' | 'checkmate' | 'stalemate' | 'timeout' | 'resign' | 'draw';
  winnerColor: PieceColor | null;
  updatedAtMs: number;
}

function toMs(val: unknown): number {
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis?: unknown }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

function safeAvatar(raw?: string | null): string {
  return raw && raw.length <= 75000 ? raw : './assets/blanca-perro.png';
}

export function getFriendCounterpart(f: FriendshipRecord, myUid: string): {
  uid: string;
  name: string;
  avatar: string;
} {
  return f.userA === myUid
    ? { uid: f.userB, name: f.nameB, avatar: f.avatarB }
    : { uid: f.userA, name: f.nameA, avatar: f.avatarA };
}

export async function sendFriendRequestByUsername(options: {
  targetUsername: string;
  myUsername: string;
  myAvatar: string;
}): Promise<{ ok: true; friendName: string } | { ok: false; error: string }> {
  const me = auth.currentUser;
  if (!me || me.isAnonymous) {
    return { ok: false, error: 'auth' };
  }
  const normalizedInput = options.targetUsername
    .trim()
    .replace(/\s+/g, '_')
    .replace(/[^a-zA-Z0-9_\-.]/g, '')
    .toLowerCase();
  const cleanTarget = normalizedInput;
  if (!/^[a-z0-9_\-.]{3,24}$/.test(cleanTarget)) {
    return { ok: false, error: 'invalid_username' };
  }

  let lookupSnap;
  try {
    lookupSnap = await getDoc(doc(db, 'usernames', cleanTarget));
  } catch (err) {
    console.error('Friend username lookup failed:', err);
    return { ok: false, error: 'permission' };
  }
  if (!lookupSnap.exists()) {
    return { ok: false, error: 'not_found' };
  }
  const targetUid = String(lookupSnap.data().uid || '');
  const targetName = sanitizeValidUsername(String(lookupSnap.data().username || cleanTarget), targetUid);
  if (!targetUid || targetUid === me.uid) {
    return { ok: false, error: 'self' };
  }

  // Fetch public leaderboard avatar if available (non-PII)
  const lbSnap = await getDoc(doc(db, 'leaderboard', targetUid)).catch(() => null);
  const targetAvatar = safeAvatar(
    lbSnap && lbSnap.exists() ? String(lbSnap.data().avatarUrl || '') : ''
  );

  const friendshipId = makePairId(me.uid, targetUid);
  const ref = doc(db, 'friendships', friendshipId);
  try {
    const existing = await getDoc(ref).catch(() => null);
    if (existing && existing.exists()) {
      const st = String(existing.data().status || '');
      if (st === 'accepted') return { ok: false, error: 'already_friends' };
      if (st === 'pending') return { ok: false, error: 'already_pending' };
      await deleteDoc(ref);
    }

    const myName = sanitizeValidUsername(options.myUsername, me.uid);
    const myAv = safeAvatar(options.myAvatar);
    const meIsA = me.uid < targetUid;

    await setDoc(ref, {
      friendshipId,
      userA: meIsA ? me.uid : targetUid,
      userB: meIsA ? targetUid : me.uid,
      nameA: meIsA ? myName : targetName,
      nameB: meIsA ? targetName : myName,
      avatarA: meIsA ? myAv : targetAvatar,
      avatarB: meIsA ? targetAvatar : myAv,
      requesterUid: me.uid,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    console.error('Could not create friend request:', err);
    return { ok: false, error: 'permission' };
  }

  return { ok: true, friendName: targetName };
}

export async function respondFriendRequest(
  friendship: FriendshipRecord,
  action: 'accept' | 'decline' | 'remove'
): Promise<void> {
  const me = auth.currentUser;
  if (!me || me.isAnonymous) return;
  const ref = doc(db, 'friendships', friendship.friendshipId);
  if (action === 'remove') {
    await deleteDoc(ref);
    return;
  }
  await updateDoc(ref, {
    status: action === 'accept' ? 'accepted' : 'declined',
    updatedAt: serverTimestamp(),
  });
}

export function subscribeFriendships(
  onUpdate: (friendships: FriendshipRecord[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const me = auth.currentUser;
  if (!me || me.isAnonymous) {
    onUpdate([]);
    return () => undefined;
  }
  const mapA = new Map<string, FriendshipRecord>();
  const mapB = new Map<string, FriendshipRecord>();

  const emit = () => {
    const merged = new Map<string, FriendshipRecord>();
    mapA.forEach((v, k) => merged.set(k, v));
    mapB.forEach((v, k) => merged.set(k, v));
    const list = Array.from(merged.values()).sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    onUpdate(list);
  };

  const toRecord = (d: Record<string, unknown>, id: string): FriendshipRecord => ({
    friendshipId: String(d.friendshipId || id),
    userA: String(d.userA || ''),
    userB: String(d.userB || ''),
    nameA: String(d.nameA || 'Player'),
    nameB: String(d.nameB || 'Player'),
    avatarA: safeAvatar(typeof d.avatarA === 'string' ? d.avatarA : ''),
    avatarB: safeAvatar(typeof d.avatarB === 'string' ? d.avatarB : ''),
    requesterUid: String(d.requesterUid || ''),
    status: String(d.status || 'pending') as FriendshipRecord['status'],
    updatedAtMs: toMs(d.updatedAt),
  });

  const unsubA = onSnapshot(
    query(collection(db, 'friendships'), where('userA', '==', me.uid), limit(50)),
    (snap) => {
      mapA.clear();
      snap.forEach((docSnap) => mapA.set(docSnap.id, toRecord(docSnap.data(), docSnap.id)));
      emit();
    },
    (err) => {
      console.error('subscribeFriendships (A) error:', err);
      onError?.(err);
    }
  );
  const unsubB = onSnapshot(
    query(collection(db, 'friendships'), where('userB', '==', me.uid), limit(50)),
    (snap) => {
      mapB.clear();
      snap.forEach((docSnap) => mapB.set(docSnap.id, toRecord(docSnap.data(), docSnap.id)));
      emit();
    },
    (err) => {
      console.error('subscribeFriendships (B) error:', err);
      onError?.(err);
    }
  );

  return () => {
    unsubA();
    unsubB();
  };
}

export function subscribeOnlineFriendUids(
  onUpdate: (uids: Set<string>) => void,
  onError?: (err: unknown) => void
): () => void {
  const me = auth.currentUser;
  if (!me || me.isAnonymous) {
    onUpdate(new Set());
    return () => undefined;
  }
  return onSnapshot(
    query(collection(db, 'online_presence'), limit(50)),
    (snap) => {
      const now = Date.now();
      const online = new Set<string>();
      snap.forEach((d) => {
        const uid = String(d.data().uid || '');
        const ts = toMs(d.data().lastSeen);
        if (uid && now - ts <= 80_000) online.add(uid);
      });
      onUpdate(online);
    },
    (err) => {
      console.error('subscribeOnlineFriendUids error:', err);
      onError?.(err);
    }
  );
}

export function subscribeFriendChat(
  friendUid: string,
  onMessages: (messages: FriendChatMessageRecord[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const me = auth.currentUser;
  if (!me || me.isAnonymous || !friendUid) {
    onMessages([]);
    return () => undefined;
  }
  const chatId = makePairId(me.uid, friendUid);
  return onSnapshot(
    query(
      collection(db, 'friend_chats', chatId, 'messages'),
      orderBy('createdAt', 'asc'),
      limit(100)
    ),
    (snap) => {
      const msgs: FriendChatMessageRecord[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          messageId: String(d.messageId || docSnap.id),
          senderUid: String(d.senderUid || ''),
          senderName: String(d.senderName || 'Player'),
          text: String(d.text || ''),
          createdAtMs: toMs(d.createdAt),
        };
      });
      onMessages(msgs);
    },
    (err) => {
      console.error('subscribeFriendChat error:', err);
      onError?.(err);
      onMessages([]);
    }
  );
}

export async function sendFriendChatMessage(options: {
  friendUid: string;
  myUsername: string;
  text: string;
}): Promise<void> {
  const me = auth.currentUser;
  if (!me || me.isAnonymous) {
    throw new Error('NOT_AUTHENTICATED');
  }
  const cleanText = options.text.trim().slice(0, 500);
  if (!cleanText) return;

  const chatId = makePairId(me.uid, options.friendUid);
  const chatRef = doc(db, 'friend_chats', chatId);
  const messageId = `msg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const msgRef = doc(db, 'friend_chats', chatId, 'messages', messageId);

  const chatSnap = await getDoc(chatRef);
  const meIsA = me.uid < options.friendUid;
  const batch = writeBatch(db);

  if (!chatSnap.exists()) {
    batch.set(chatRef, {
      chatId,
      userA: meIsA ? me.uid : options.friendUid,
      userB: meIsA ? options.friendUid : me.uid,
      lastMessage: cleanText,
      lastSenderUid: me.uid,
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.update(chatRef, {
      lastMessage: cleanText,
      lastSenderUid: me.uid,
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(msgRef, {
    messageId,
    senderUid: me.uid,
    senderName: sanitizeValidUsername(options.myUsername, me.uid),
    text: cleanText,
    createdAt: serverTimestamp(),
  });

  await batch.commit();
}

export async function sendFriendChallenge(options: {
  friendUid: string;
  friendName: string;
  friendAvatar: string;
  myUsername: string;
  myAvatar: string;
  control: FriendlyTimeControl;
  colorChoice: 'random' | 'blanca' | 'negra';
}): Promise<string> {
  const me = auth.currentUser;
  if (!me || me.isAnonymous) {
    throw new Error('NOT_AUTHENTICATED');
  }
  const safeCtrl = clampFriendlyTimeControl(options.control);
  const challengeId = `ch_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  await setDoc(doc(db, 'friend_challenges', challengeId), {
    challengeId,
    fromUid: me.uid,
    toUid: options.friendUid,
    fromName: sanitizeValidUsername(options.myUsername, me.uid),
    toName: sanitizeValidUsername(options.friendName, options.friendUid),
    fromAvatar: safeAvatar(options.myAvatar),
    toAvatar: safeAvatar(options.friendAvatar),
    timed: safeCtrl.timed,
    timeSeconds: safeCtrl.timeSeconds,
    incrementSecs: safeCtrl.incrementSecs,
    daysPerMove: safeCtrl.daysPerMove,
    colorChoice: options.colorChoice,
    status: 'pending',
    matchId: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return challengeId;
}

export function subscribeFriendChallenges(
  onUpdate: (challenges: FriendChallengeRecord[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const me = auth.currentUser;
  if (!me || me.isAnonymous) {
    onUpdate([]);
    return () => undefined;
  }
  const mapFrom = new Map<string, FriendChallengeRecord>();
  const mapTo = new Map<string, FriendChallengeRecord>();

  const emit = () => {
    const merged = new Map<string, FriendChallengeRecord>();
    mapFrom.forEach((v, k) => merged.set(k, v));
    mapTo.forEach((v, k) => merged.set(k, v));
    onUpdate(Array.from(merged.values()).sort((a, b) => b.updatedAtMs - a.updatedAtMs));
  };

  const toRecord = (d: Record<string, unknown>, id: string): FriendChallengeRecord => ({
    challengeId: String(d.challengeId || id),
    fromUid: String(d.fromUid || ''),
    toUid: String(d.toUid || ''),
    fromName: String(d.fromName || 'Player'),
    toName: String(d.toName || 'Player'),
    fromAvatar: safeAvatar(typeof d.fromAvatar === 'string' ? d.fromAvatar : ''),
    toAvatar: safeAvatar(typeof d.toAvatar === 'string' ? d.toAvatar : ''),
    timed: Boolean(d.timed),
    timeSeconds: Number(d.timeSeconds ?? 0),
    incrementSecs: Number(d.incrementSecs ?? 0),
    daysPerMove: Number(d.daysPerMove ?? 0),
    colorChoice: (String(d.colorChoice || 'random') as FriendChallengeRecord['colorChoice']),
    status: (String(d.status || 'pending') as FriendChallengeRecord['status']),
    matchId: String(d.matchId || ''),
    updatedAtMs: toMs(d.updatedAt),
  });

  const unsubFrom = onSnapshot(
    query(collection(db, 'friend_challenges'), where('fromUid', '==', me.uid), limit(40)),
    (snap) => {
      mapFrom.clear();
      snap.forEach((s) => mapFrom.set(s.id, toRecord(s.data(), s.id)));
      emit();
    },
    (err) => {
      console.error('subscribeFriendChallenges (from) error:', err);
      onError?.(err);
    }
  );
  const unsubTo = onSnapshot(
    query(collection(db, 'friend_challenges'), where('toUid', '==', me.uid), limit(40)),
    (snap) => {
      mapTo.clear();
      snap.forEach((s) => mapTo.set(s.id, toRecord(s.data(), s.id)));
      emit();
    },
    (err) => {
      console.error('subscribeFriendChallenges (to) error:', err);
      onError?.(err);
    }
  );

  return () => {
    unsubFrom();
    unsubTo();
  };
}

export async function acceptFriendChallenge(
  challenge: FriendChallengeRecord
): Promise<string> {
  const me = auth.currentUser;
  if (!me || me.isAnonymous || challenge.toUid !== me.uid) {
    throw new Error('NOT_ALLOWED');
  }
  const matchId = `fm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const challengeRef = doc(db, 'friend_challenges', challenge.challengeId);
  const matchRef = doc(db, 'online_matches', matchId);

  const challengerIsWhite =
    challenge.colorChoice === 'blanca'
      ? true
      : challenge.colorChoice === 'negra'
        ? false
        : Math.random() < 0.5;

  const blanca = challengerIsWhite
    ? { uid: challenge.fromUid, sessionId: `sid_${challenge.fromUid}`, name: challenge.fromName }
    : { uid: challenge.toUid, sessionId: getOnlineTabSessionId(me.uid), name: challenge.toName };
  const negra = challengerIsWhite
    ? { uid: challenge.toUid, sessionId: getOnlineTabSessionId(me.uid), name: challenge.toName }
    : { uid: challenge.fromUid, sessionId: `sid_${challenge.fromUid}`, name: challenge.fromName };

  const safeCtrl = clampFriendlyTimeControl({
    timed: challenge.timed,
    timeSeconds: challenge.timeSeconds,
    incrementSecs: challenge.incrementSecs,
    daysPerMove: challenge.daysPerMove,
  });

  await runTransaction(db, async (tx) => {
    const cSnap = await tx.get(challengeRef);
    if (!cSnap.exists() || cSnap.data().status !== 'pending') {
      throw new Error('CHALLENGE_UNAVAILABLE');
    }

    tx.set(matchRef, {
      matchId,
      blancaUid: blanca.uid,
      negraUid: negra.uid,
      blancaSessionId: blanca.sessionId,
      negraSessionId: negra.sessionId,
      blancaName: sanitizeValidUsername(blanca.name, blanca.uid),
      negraName: sanitizeValidUsername(negra.name, negra.uid),
      blancaElo: 1200,
      negraElo: 1200,
      timed: safeCtrl.timed,
      timeSeconds: safeCtrl.timeSeconds,
      incrementSecs: safeCtrl.incrementSecs,
      blancaRemaining: safeCtrl.timeSeconds,
      negraRemaining: safeCtrl.timeSeconds,
      turn: 'blanca',
      moveCount: 0,
      status: 'playing',
      winnerColor: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    tx.update(challengeRef, {
      status: 'accepted',
      matchId,
      updatedAt: serverTimestamp(),
    });
  });

  return matchId;
}

export async function updateFriendChallengeStatus(
  challengeId: string,
  status: 'declined' | 'cancelled'
): Promise<void> {
  await updateDoc(doc(db, 'friend_challenges', challengeId), {
    status,
    updatedAt: serverTimestamp(),
  });
}

export function subscribeMyFriendlyMatches(
  onUpdate: (matches: FriendlyMatchSummary[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const me = auth.currentUser;
  if (!me || me.isAnonymous) {
    onUpdate([]);
    return () => undefined;
  }
  const mapW = new Map<string, FriendlyMatchSummary>();
  const mapB = new Map<string, FriendlyMatchSummary>();

  const emit = () => {
    const merged = new Map<string, FriendlyMatchSummary>();
    mapW.forEach((v, k) => merged.set(k, v));
    mapB.forEach((v, k) => merged.set(k, v));
    onUpdate(Array.from(merged.values()).sort((a, b) => b.updatedAtMs - a.updatedAtMs));
  };

  const toSummary = (d: Record<string, unknown>, id: string): FriendlyMatchSummary => {
    const rawW = String(d.winnerColor || '');
    return {
      matchId: String(d.matchId || id),
      blancaUid: String(d.blancaUid || ''),
      negraUid: String(d.negraUid || ''),
      blancaName: String(d.blancaName || 'Blancas'),
      negraName: String(d.negraName || 'Negras'),
      timed: Boolean(d.timed),
      timeSeconds: Number(d.timeSeconds ?? 0),
      incrementSecs: Number(d.incrementSecs ?? 0),
      blancaRemaining: Number(d.blancaRemaining ?? 0),
      negraRemaining: Number(d.negraRemaining ?? 0),
      turn: String(d.turn || 'blanca') as PieceColor,
      moveCount: Number(d.moveCount ?? 0),
      status: String(d.status || 'playing') as FriendlyMatchSummary['status'],
      winnerColor: rawW === 'blanca' ? 'blanca' : rawW === 'negra' ? 'negra' : null,
      updatedAtMs: toMs(d.updatedAt),
    };
  };

  const unsubW = onSnapshot(
    query(collection(db, 'online_matches'), where('blancaUid', '==', me.uid), limit(30)),
    (snap) => {
      mapW.clear();
      snap.forEach((s) => mapW.set(s.id, toSummary(s.data(), s.id)));
      emit();
    },
    (err) => {
      console.error('subscribeMyFriendlyMatches (W) error:', err);
      onError?.(err);
    }
  );
  const unsubB = onSnapshot(
    query(collection(db, 'online_matches'), where('negraUid', '==', me.uid), limit(30)),
    (snap) => {
      mapB.clear();
      snap.forEach((s) => mapB.set(s.id, toSummary(s.data(), s.id)));
      emit();
    },
    (err) => {
      console.error('subscribeMyFriendlyMatches (B) error:', err);
      onError?.(err);
    }
  );

  return () => {
    unsubW();
    unsubB();
  };
}
