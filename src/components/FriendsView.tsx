import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CalendarClock,
  Check,
  Clock,
  Copy,
  Flag,
  Infinity as InfinityIcon,
  MessageCircle,
  RotateCcw,
  Send,
  Swords,
  Trash2,
  UserPlus,
  UsersRound,
  X,
} from 'lucide-react';
import {
  applyMove,
  createInitialGameState,
  formatMoveNotation,
  oppositeColor,
} from '../engine/saikumathon.ts';
import type { GameState, PieceColor } from '../engine/saikumathon.ts';
import {
  auth,
  finishFirestoreMatch,
  getOnlineTabSessionId,
  sanitizeValidUsername,
  submitFirestoreMove,
  subscribeFirestoreMatch,
  syncVerifiedUserToFirestore,
} from '../firebase.ts';
import {
  acceptFriendChallenge,
  getFriendCounterpart,
  respondFriendRequest,
  sendFriendChallenge,
  sendFriendChatMessage,
  sendFriendRequestByUsername,
  subscribeFriendChallenges,
  subscribeFriendChat,
  subscribeFriendships,
  subscribeMyFriendlyMatches,
  subscribeOnlineFriendUids,
  updateFriendChallengeStatus,
} from '../firebaseFriends.ts';
import type {
  FriendChallengeRecord,
  FriendChatMessageRecord,
  FriendlyMatchSummary,
  FriendshipRecord,
} from '../firebaseFriends.ts';
import { TRANSLATIONS } from '../i18n/translations.ts';
import type { Lang } from '../i18n/translations.ts';
import {
  CORRESPONDENCE_DAY_PRESETS,
  MAX_FRIENDLY_DAYS,
  REALTIME_PRESETS,
  SECONDS_PER_DAY,
  formatFriendlyClock,
  formatFriendlyTimeControl,
  inferDaysPerMove,
} from '../utils/friends.ts';
import type { FriendlyTimeControl } from '../utils/friends.ts';
import { playGameSound } from '../utils/sounds.ts';
import type { UserProfile } from './AuthModal.tsx';
import { SaikumathonBoard } from './SaikumathonBoard.tsx';

interface FriendsViewProps {
  lang: Lang;
  firebaseVerified: boolean;
  user: UserProfile | null;
  onQuickGoogleSignIn: () => Promise<void>;
  onRecordOnlineMatch: (outcome: 'win' | 'loss' | 'draw') => Promise<void>;
}

type LeftTab = 'friends' | 'challenges' | 'matches';
type RightPanelMode =
  | { kind: 'empty' }
  | { kind: 'chat'; friendUid: string; friendName: string; friendAvatar: string }
  | { kind: 'challenge'; friendUid: string; friendName: string; friendAvatar: string }
  | { kind: 'match'; matchId: string };

type TimeMode = 'untimed' | 'realtime' | 'days';

export const FriendsView: React.FC<FriendsViewProps> = ({
  lang,
  firebaseVerified,
  user,
  onQuickGoogleSignIn,
  onRecordOnlineMatch,
}) => {
  const t = TRANSLATIONS[lang].friends;
  const playT = TRANSLATIONS[lang].play;

  const myUid = auth.currentUser?.uid || '';
  const myUsername =
    user?.username ||
    auth.currentUser?.displayName ||
    auth.currentUser?.email?.split('@')[0] ||
    'Player';
  const myAvatar = user?.avatarUrl || auth.currentUser?.photoURL || './assets/blanca-perro.png';
  const mySearchHandle = sanitizeValidUsername(myUsername, myUid);

  const [connecting, setConnecting] = useState(false);
  const [leftTab, setLeftTab] = useState<LeftTab>('friends');
  const [rightMode, setRightMode] = useState<RightPanelMode>({ kind: 'empty' });
  const [actionError, setActionError] = useState<string>('');
  const [handleCopied, setHandleCopied] = useState(false);

  // Live Firestore collections
  const [friendships, setFriendships] = useState<FriendshipRecord[]>([]);
  const [onlineUids, setOnlineUids] = useState<Set<string>>(new Set());
  const [challenges, setChallenges] = useState<FriendChallengeRecord[]>([]);
  const [matches, setMatches] = useState<FriendlyMatchSummary[]>([]);

  // Add friend form
  const [addInput, setAddInput] = useState('');
  const [addBusy, setAddBusy] = useState(false);
  const [addFeedback, setAddFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [pendingRemoveId, setPendingRemoveId] = useState<string | null>(null);

  // Chat state
  const [messages, setMessages] = useState<FriendChatMessageRecord[]>([]);
  const [chatDraft, setChatDraft] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Challenge composer state
  const [timeMode, setTimeMode] = useState<TimeMode>('days');
  const [rtSeconds, setRtSeconds] = useState<number>(600);
  const [rtCustomMin, setRtCustomMin] = useState<string>('');
  const [rtIncrement, setRtIncrement] = useState<number>(0);
  const [daysPerMove, setDaysPerMove] = useState<number>(7);
  const [colorChoice, setColorChoice] = useState<'random' | 'blanca' | 'negra'>('random');
  const [challengeBusy, setChallengeBusy] = useState(false);
  const [challengeNotice, setChallengeNotice] = useState<string>('');

  // Active friendly match state
  const [matchState, setMatchState] = useState<GameState>(() => createInitialGameState());
  const [matchTimers, setMatchTimers] = useState<{ blanca: number; negra: number }>({
    blanca: 0,
    negra: 0,
  });
  const [matchTimed, setMatchTimed] = useState(false);
  const [matchTimeSeconds, setMatchTimeSeconds] = useState(0);
  const [matchInc, setMatchInc] = useState(0);
  const [matchMyColor, setMatchMyColor] = useState<PieceColor>('blanca');
  const [matchPlayers, setMatchPlayers] = useState<{
    blanca: { name: string; uid: string };
    negra: { name: string; uid: string };
  } | null>(null);
  const [matchStatus, setMatchStatus] = useState<
    'playing' | 'checkmate' | 'stalemate' | 'timeout' | 'resign' | 'draw'
  >('playing');
  const [matchOverMsg, setMatchOverMsg] = useState<string | null>(null);
  const [boardFlipped, setBoardFlipped] = useState(false);
  const [confirmResign, setConfirmResign] = useState(false);

  const prevMoveCountRef = useRef(0);
  const recordedMatchIdsRef = useRef<Set<string>>(new Set());

  // Ensure current user's searchable username doc exists whenever visiting Friends
  useEffect(() => {
    if (!firebaseVerified || !myUid) return;
    const baseProfile: UserProfile = user ?? {
      id: myUid,
      username: myUsername,
      email: auth.currentUser?.email || '',
      avatarUrl: myAvatar,
      elo: 1200,
      coins: 100,
      xp: 0,
      streak: 0,
      previousStreak: 0,
      streakFreezes: 0,
      hintCredits: 2,
      undoTokens: 1,
      lastDailyDate: null,
      wins: 0,
      losses: 0,
      draws: 0,
      completedLessons: [],
      completedChallenges: [],
      hideLeaderboardName: false,
      firebaseUid: myUid,
    };
    syncVerifiedUserToFirestore(baseProfile).catch(() => undefined);
  }, [firebaseVerified, myUid, user?.username, myUsername, myAvatar]);

  // Subscribe to friendships, online presence, challenges, and matches
  useEffect(() => {
    if (!firebaseVerified) {
      setFriendships([]);
      setOnlineUids(new Set());
      setChallenges([]);
      setMatches([]);
      setActionError('');
      return;
    }
    const handleErr = (err: unknown) => {
      const msg = err instanceof Error ? err.message : '';
      if (msg.toLowerCase().includes('permission')) {
        setActionError(t.errPermission);
      } else {
        setActionError(t.errGeneric);
      }
    };
    const u1 = subscribeFriendships(setFriendships, handleErr);
    const u2 = subscribeOnlineFriendUids(setOnlineUids, handleErr);
    const u3 = subscribeFriendChallenges(setChallenges, handleErr);
    const u4 = subscribeMyFriendlyMatches(setMatches, handleErr);
    return () => {
      u1();
      u2();
      u3();
      u4();
    };
  }, [firebaseVerified, t.errPermission, t.errGeneric]);

  // Subscribe to active chat thread
  useEffect(() => {
    if (!firebaseVerified || rightMode.kind !== 'chat') {
      setMessages([]);
      return;
    }
    const unsub = subscribeFriendChat(
      rightMode.friendUid,
      (msgs) => {
        setMessages(msgs);
      },
      (err) => {
        const msg = err instanceof Error ? err.message : '';
        setActionError(msg.toLowerCase().includes('permission') ? t.errPermission : t.errGeneric);
      }
    );
    return () => unsub();
  }, [firebaseVerified, rightMode, t.errPermission, t.errGeneric]);

  useEffect(() => {
    if (rightMode.kind === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, rightMode]);

  // Subscribe to active friendly match
  useEffect(() => {
    if (!firebaseVerified || rightMode.kind !== 'match') return;
    const matchId = rightMode.matchId;
    prevMoveCountRef.current = 0;
    setMatchOverMsg(null);
    setConfirmResign(false);

    const sessionId = myUid ? getOnlineTabSessionId(myUid) : '';
    const unsub = subscribeFirestoreMatch(matchId, sessionId, (snap) => {
      const derivedMyColor: PieceColor =
        myUid && snap.players.blanca.uid === myUid
          ? 'blanca'
          : myUid && snap.players.negra.uid === myUid
            ? 'negra'
            : snap.myColor;

      setMatchMyColor(derivedMyColor);
      setBoardFlipped((prev) => (prevMoveCountRef.current === 0 ? derivedMyColor === 'negra' : prev));
      setMatchPlayers({
        blanca: { name: snap.players.blanca.name, uid: snap.players.blanca.uid },
        negra: { name: snap.players.negra.name, uid: snap.players.negra.uid },
      });
      setMatchState(snap.state);
      setMatchTimers(snap.timers);
      setMatchTimed(snap.timed);
      setMatchTimeSeconds(snap.timeSeconds);
      setMatchInc(snap.incrementSecs);
      setMatchStatus(snap.status);

      if (snap.moveCount > prevMoveCountRef.current) {
        prevMoveCountRef.current = snap.moveCount;
        if (snap.lastEvent === 'check') playGameSound('jaque');
        else if (snap.lastEvent === 'capture') playGameSound('captura');
        else if (snap.lastEvent === 'move') playGameSound('mover');
      }

      if (snap.status !== 'playing') {
        const wLabel =
          snap.winnerColor === 'blanca'
            ? playT.winnerWhite
            : snap.winnerColor === 'negra'
              ? playT.winnerBlack
              : '';
        if (snap.status === 'checkmate') setMatchOverMsg(playT.gameoverMate(wLabel));
        else if (snap.status === 'timeout') setMatchOverMsg(playT.gameoverTimeout(wLabel));
        else if (snap.status === 'resign') setMatchOverMsg(playT.gameoverResign(wLabel));
        else setMatchOverMsg(playT.gameoverDraw);

        if (!recordedMatchIdsRef.current.has(matchId)) {
          recordedMatchIdsRef.current.add(matchId);
          playGameSound('fin');
          const outcome = !snap.winnerColor
            ? 'draw'
            : snap.winnerColor === derivedMyColor
              ? 'win'
              : 'loss';
          onRecordOnlineMatch(outcome).catch(() => undefined);
        }
      } else {
        setMatchOverMsg(null);
      }
    }, (err) => {
      console.error('Friendly match listener error:', err);
      setActionError(t.errGeneric);
    });

    return () => unsub();
  }, [firebaseVerified, rightMode, myUid]);

  const isCorrespondenceMatch = useMemo(
    () => matchTimed && inferDaysPerMove(matchTimeSeconds) > 0,
    [matchTimed, matchTimeSeconds]
  );

  // Local 1s countdown ONLY for live real-time friendly matches (never for 1/7/14-day correspondence)
  useEffect(() => {
    if (
      rightMode.kind !== 'match' ||
      !matchTimed ||
      isCorrespondenceMatch ||
      matchStatus !== 'playing' ||
      matchState.status !== 'playing' ||
      matchOverMsg
    ) {
      return;
    }
    const activeMatchId = rightMode.matchId;
    const interval = setInterval(() => {
      setMatchTimers((prev) => {
        const turn = matchState.currentPlayer;
        const nextVal = prev[turn] - 1;
        if (nextVal <= 0) {
          const nextTimers = { ...prev, [turn]: 0 };
          finishFirestoreMatch({
            matchId: activeMatchId,
            status: 'timeout',
            winnerColor: oppositeColor(turn),
            blancaRemaining: nextTimers.blanca,
            negraRemaining: nextTimers.negra,
          }).catch(() => undefined);
          return nextTimers;
        }
        return { ...prev, [turn]: nextVal };
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [rightMode, matchTimed, isCorrespondenceMatch, matchStatus, matchState.status, matchState.currentPlayer, matchOverMsg]);

  // Derived lists
  const acceptedFriends = useMemo(
    () => friendships.filter((f) => f.status === 'accepted'),
    [friendships]
  );
  const incomingRequests = useMemo(
    () => friendships.filter((f) => f.status === 'pending' && f.requesterUid !== myUid),
    [friendships, myUid]
  );
  const outgoingRequests = useMemo(
    () => friendships.filter((f) => f.status === 'pending' && f.requesterUid === myUid),
    [friendships, myUid]
  );
  const incomingChallenges = useMemo(
    () => challenges.filter((c) => c.status === 'pending' && c.toUid === myUid),
    [challenges, myUid]
  );
  const outgoingChallenges = useMemo(
    () => challenges.filter((c) => c.fromUid === myUid && (c.status === 'pending' || c.status === 'accepted')),
    [challenges, myUid]
  );
  const activeMatches = useMemo(() => matches.filter((m) => m.status === 'playing'), [matches]);
  const recentMatches = useMemo(() => matches.filter((m) => m.status !== 'playing').slice(0, 12), [matches]);
  const myTurnMatchesCount = useMemo(
    () =>
      activeMatches.filter((m) => {
        const myCol: PieceColor = m.blancaUid === myUid ? 'blanca' : 'negra';
        return m.turn === myCol;
      }).length,
    [activeMatches, myUid]
  );

  // Handlers
  const handleConnectGoogle = async () => {
    setConnecting(true);
    try {
      await onQuickGoogleSignIn();
    } finally {
      setConnecting(false);
    }
  };

  const handleAddFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addInput.trim() || addBusy) return;
    setAddBusy(true);
    setAddFeedback(null);
    try {
      const res = await sendFriendRequestByUsername({
        targetUsername: addInput.trim(),
        myUsername,
        myAvatar,
      });
      if (res.ok) {
        setAddInput('');
        setAddFeedback({ kind: 'ok', text: t.addSuccess(res.friendName) });
      } else {
        const errMap: Record<string, string> = {
          invalid_username: t.errInvalid,
          not_found: t.errNotFound,
          self: t.errSelf,
          already_friends: t.errAlreadyFriends,
          already_pending: t.errAlreadyPending,
          permission: t.errPermission,
        };
        setAddFeedback({ kind: 'err', text: errMap[res.error] || t.errGeneric });
      }
    } catch {
      setAddFeedback({ kind: 'err', text: t.errGeneric });
    } finally {
      setAddBusy(false);
    }
  };

  const handleRespondFriendRequest = async (
    req: FriendshipRecord,
    action: 'accept' | 'decline' | 'remove'
  ) => {
    setActionError('');
    try {
      await respondFriendRequest(req, action);
    } catch (err) {
      console.error('respondFriendRequest error:', err);
      setActionError(t.errPermission);
    }
  };

  const handleUpdateChallengeStatus = async (
    challengeId: string,
    status: 'declined' | 'cancelled'
  ) => {
    setActionError('');
    try {
      await updateFriendChallengeStatus(challengeId, status);
    } catch (err) {
      console.error('updateFriendChallengeStatus error:', err);
      setActionError(t.errGeneric);
    }
  };

  const handleCopyHandle = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(mySearchHandle);
        setHandleCopied(true);
        setTimeout(() => setHandleCopied(false), 1800);
      }
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (rightMode.kind !== 'chat' || !chatDraft.trim() || chatBusy) return;
    const text = chatDraft.trim();
    setChatDraft('');
    setChatBusy(true);
    setActionError('');
    try {
      await sendFriendChatMessage({
        friendUid: rightMode.friendUid,
        myUsername,
        text,
      });
    } catch (err) {
      console.error('sendFriendChatMessage error:', err);
      setChatDraft(text);
      setActionError(t.errChatSend);
    } finally {
      setChatBusy(false);
    }
  };

  const handleSendChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (rightMode.kind !== 'challenge' || challengeBusy) return;
    setChallengeBusy(true);
    setChallengeNotice('');
    setActionError('');
    try {
      const customMinVal = Number(rtCustomMin);
      const safeRtSeconds =
        rtCustomMin.trim() && Number.isFinite(customMinVal) && customMinVal >= 1
          ? Math.min(180, Math.round(customMinVal)) * 60
          : rtSeconds;

      const control: FriendlyTimeControl =
        timeMode === 'untimed'
          ? { timed: false, timeSeconds: 0, incrementSecs: 0, daysPerMove: 0 }
          : timeMode === 'days'
            ? {
                timed: true,
                timeSeconds: Math.min(MAX_FRIENDLY_DAYS, Math.max(1, daysPerMove)) * SECONDS_PER_DAY,
                incrementSecs: 0,
                daysPerMove: Math.min(MAX_FRIENDLY_DAYS, Math.max(1, daysPerMove)),
              }
            : {
                timed: true,
                timeSeconds: safeRtSeconds,
                incrementSecs: rtIncrement,
                daysPerMove: 0,
              };

      await sendFriendChallenge({
        friendUid: rightMode.friendUid,
        friendName: rightMode.friendName,
        friendAvatar: rightMode.friendAvatar,
        myUsername,
        myAvatar,
        control,
        colorChoice,
      });
      setChallengeNotice(t.challengeSent(rightMode.friendName));
      setLeftTab('challenges');
    } catch (err) {
      console.error('sendFriendChallenge error:', err);
      setActionError(t.errGeneric);
    } finally {
      setChallengeBusy(false);
    }
  };

  const handleAcceptChallenge = async (ch: FriendChallengeRecord) => {
    setActionError('');
    try {
      const matchId = await acceptFriendChallenge(ch);
      playGameSound('empezar');
      setLeftTab('matches');
      setRightMode({ kind: 'match', matchId });
    } catch (err) {
      console.error('acceptFriendChallenge error:', err);
      setActionError(t.errGeneric);
    }
  };

  const handleMatchMove = async (fromRow: number, fromCol: number, toRow: number, toCol: number) => {
    if (rightMode.kind !== 'match' || matchStatus !== 'playing' || matchState.currentPlayer !== matchMyColor) {
      return;
    }
    const prevState = matchState;
    const prevTimers = matchTimers;
    const moveIndex = matchState.history.length;
    const res = applyMove(matchState, fromRow, fromCol, toRow, toCol);
    if (!res.valid) {
      playGameSound('error');
      return;
    }

    const nextTimers = { ...matchTimers };
    if (matchTimed) {
      if (isCorrespondenceMatch) {
        // Daily / correspondence games reset the mover's clock back to full days per move
        nextTimers[matchMyColor] = matchTimeSeconds;
      } else if (matchInc > 0) {
        nextTimers[matchMyColor] = nextTimers[matchMyColor] + matchInc;
      }
    }

    const nextStatus =
      res.nextState.status === 'checkmate'
        ? 'checkmate'
        : res.nextState.status === 'stalemate'
          ? 'stalemate'
          : 'playing';

    setActionError('');
    setMatchState(res.nextState);
    setMatchTimers(nextTimers);

    const ok = await submitFirestoreMove({
      matchId: rightMode.matchId,
      moveIndex,
      color: matchMyColor,
      fromRow,
      fromCol,
      toRow,
      toCol,
      nextTurn: res.nextState.currentPlayer,
      nextStatus,
      winnerColor: res.nextState.winner,
      blancaRemaining: nextTimers.blanca,
      negraRemaining: nextTimers.negra,
    });
    if (!ok) {
      setMatchState(prevState);
      setMatchTimers(prevTimers);
      playGameSound('error');
      setActionError(t.errMoveSend);
    }
  };

  const handleResignMatch = async () => {
    if (rightMode.kind !== 'match') return;
    setConfirmResign(false);
    setActionError('');
    try {
      await finishFirestoreMatch({
        matchId: rightMode.matchId,
        status: 'resign',
        winnerColor: oppositeColor(matchMyColor),
        blancaRemaining: matchTimers.blanca,
        negraRemaining: matchTimers.negra,
      });
    } catch (err) {
      console.error('finishFirestoreMatch error:', err);
      setActionError(t.errGeneric);
    }
  };

  const moveStrip = useMemo(
    () =>
      matchState.history
        .map((m, idx) => (m.moveMeta ? `${idx + 1}. ${formatMoveNotation(m.moveMeta, lang)}` : ''))
        .filter(Boolean),
    [matchState.history, lang]
  );

  // Unauthenticated gate (clean, zero "Firebase" word)
  if (!firebaseVerified) {
    return (
      <div className="max-w-xl mx-auto mt-10 bg-[#1b1915] border border-white/10 rounded-2xl p-6 sm:p-8 text-center space-y-5">
        <div className="w-12 h-12 mx-auto rounded-xl bg-[#25221b] border border-[#d4a843]/40 flex items-center justify-center">
          <UsersRound className="w-6 h-6 text-[#d4a843]" />
        </div>
        <div className="space-y-2">
          <h1 className="font-emilio text-3xl text-[#f5f2eb]">{t.authTitle}</h1>
          <p className="text-sm text-neutral-300 leading-relaxed">{t.authDesc}</p>
        </div>
        <button
          type="button"
          data-testid="friends-google-signin-btn"
          disabled={connecting}
          onClick={handleConnectGoogle}
          className="inline-flex items-center justify-center gap-2.5 px-5 py-3 rounded-xl bg-[#d4a843] hover:bg-[#e0b653] disabled:opacity-60 text-[#121212] font-bold text-sm transition-colors"
        >
          <span>{t.connectBtn}</span>
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="font-emilio text-3xl text-[#f5f2eb] leading-tight">{t.heading}</h1>
          <p className="text-xs sm:text-sm text-neutral-400">{t.subheading}</p>
        </div>
      </div>

      {actionError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-red-950/40 border border-red-500/40 text-xs text-red-200"
        >
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError('')}
            className="p-1 rounded hover:bg-white/10 text-red-200 shrink-0"
            aria-label="Close"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[340px_1fr] gap-4 min-h-[540px]">
        {/* Left Panel: Friends / Challenges / Matches */}
        <section className="bg-[#1b1915] border border-white/10 rounded-2xl flex flex-col overflow-hidden">
          {/* Tabs */}
          <div className="grid grid-cols-3 border-b border-white/10 bg-[#161410] p-1 gap-1">
            <button
              type="button"
              data-testid="friends-tab-list"
              onClick={() => setLeftTab('friends')}
              className={`py-2 px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                leftTab === 'friends' ? 'bg-[#3d3a28] text-[#f5f2eb]' : 'text-neutral-400 hover:text-white'
              }`}
            >
              <span>{t.tabFriends}</span>
              {incomingRequests.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-[#d4a843] text-[#121212] text-[10px] font-bold font-mono-num">
                  {incomingRequests.length}
                </span>
              )}
            </button>
            <button
              type="button"
              data-testid="friends-tab-challenges"
              onClick={() => setLeftTab('challenges')}
              className={`py-2 px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                leftTab === 'challenges' ? 'bg-[#3d3a28] text-[#f5f2eb]' : 'text-neutral-400 hover:text-white'
              }`}
            >
              <span>{t.tabChallenges}</span>
              {incomingChallenges.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-[#d4a843] text-[#121212] text-[10px] font-bold font-mono-num">
                  {incomingChallenges.length}
                </span>
              )}
            </button>
            <button
              type="button"
              data-testid="friends-tab-matches"
              onClick={() => setLeftTab('matches')}
              className={`py-2 px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                leftTab === 'matches' ? 'bg-[#3d3a28] text-[#f5f2eb]' : 'text-neutral-400 hover:text-white'
              }`}
            >
              <span>{t.tabMatches}</span>
              {myTurnMatchesCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-[#d4a843] text-[#121212] text-[10px] font-bold font-mono-num">
                  {myTurnMatchesCount}
                </span>
              )}
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
            {/* TAB: FRIENDS */}
            {leftTab === 'friends' && (
              <>
                <div className="p-2.5 rounded-xl bg-[#161410] border border-white/10 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[10px] uppercase tracking-wider text-neutral-400 font-semibold">
                      {t.yourHandleLabel}
                    </p>
                    <p
                      data-testid="my-friends-handle"
                      className="text-xs font-mono-num font-bold text-[#d4a843] truncate"
                    >
                      {mySearchHandle}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyHandle}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#25221b] hover:bg-[#3d3a28] border border-white/10 text-[11px] font-semibold text-neutral-200 shrink-0"
                  >
                    <Copy className="w-3 h-3 text-[#d4a843]" />
                    <span>{handleCopied ? t.copiedHandle : t.copyHandleBtn}</span>
                  </button>
                </div>

                <form onSubmit={handleAddFriend} className="space-y-2">
                  <label className="text-[11px] uppercase tracking-wider text-neutral-400 font-semibold block">
                    {t.addLabel}
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={addInput}
                      onChange={(e) => setAddInput(e.target.value)}
                      placeholder={t.addPlaceholder}
                      className="flex-1 min-w-0 bg-[#12110e] border border-white/15 rounded-lg px-3 py-2 text-xs text-[#f5f2eb] placeholder-neutral-500 focus:outline-none focus:border-[#d4a843]"
                    />
                    <button
                      type="submit"
                      disabled={addBusy || !addInput.trim()}
                      className="px-3 py-2 rounded-lg bg-[#d4a843] hover:bg-[#e0b653] disabled:opacity-50 text-[#121212] font-bold text-xs inline-flex items-center gap-1 shrink-0"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span className="sr-only sm:not-sr-only">{t.addBtn}</span>
                    </button>
                  </div>
                  {addFeedback && (
                    <p
                      className={`text-xs ${
                        addFeedback.kind === 'ok' ? 'text-emerald-400' : 'text-red-300'
                      }`}
                    >
                      {addFeedback.text}
                    </p>
                  )}
                </form>

                {/* Incoming requests */}
                {incomingRequests.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-[11px] uppercase tracking-wider text-[#d4a843] font-semibold">
                      {t.incomingRequests}
                    </h3>
                    {incomingRequests.map((req) => {
                      const other = getFriendCounterpart(req, myUid);
                      return (
                        <div
                          key={req.friendshipId}
                          className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#25221b] border border-[#d4a843]/30"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <img
                              src={other.avatar}
                              alt={other.name}
                              className="w-8 h-8 rounded-full object-cover border border-white/15 shrink-0"
                            />
                            <span className="text-xs font-semibold text-[#f5f2eb] truncate">
                              {other.name}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => void handleRespondFriendRequest(req, 'accept')}
                              className="p-1.5 rounded-lg bg-[#d4a843] text-[#121212] hover:bg-[#e0b653]"
                              aria-label={t.acceptBtn}
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleRespondFriendRequest(req, 'decline')}
                              className="p-1.5 rounded-lg bg-[#161410] border border-white/10 text-neutral-300 hover:text-white"
                              aria-label={t.declineBtn}
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Outgoing requests */}
                {outgoingRequests.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-[11px] uppercase tracking-wider text-neutral-400 font-semibold">
                      {t.outgoingRequests}
                    </h3>
                    {outgoingRequests.map((req) => {
                      const other = getFriendCounterpart(req, myUid);
                      return (
                        <div
                          key={req.friendshipId}
                          className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#161410] border border-white/10"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <img
                              src={other.avatar}
                              alt={other.name}
                              className="w-7 h-7 rounded-full object-cover border border-white/10 shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-medium text-neutral-200 truncate">
                                {other.name}
                              </p>
                              <p className="text-[10px] text-neutral-500">{t.pendingBadge}</p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleRespondFriendRequest(req, 'remove')}
                            className="px-2 py-1 rounded text-[11px] text-neutral-400 hover:text-red-300"
                          >
                            {t.cancelBtn}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Accepted Friends */}
                <div className="space-y-2">
                  {acceptedFriends.length === 0 ? (
                    <p className="text-xs text-neutral-500 text-center py-6 px-2">
                      {t.noFriendsYet}
                    </p>
                  ) : (
                    acceptedFriends.map((f) => {
                      const other = getFriendCounterpart(f, myUid);
                      const isOnline = onlineUids.has(other.uid);
                      const isActiveChat =
                        rightMode.kind === 'chat' && rightMode.friendUid === other.uid;
                      return (
                        <div
                          key={f.friendshipId}
                          className={`p-2.5 rounded-xl border space-y-2 transition-colors ${
                            isActiveChat
                              ? 'bg-[#2b271d] border-[#d4a843]/50'
                              : 'bg-[#25221b] border-white/10'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="relative shrink-0">
                                <img
                                  src={other.avatar}
                                  alt={other.name}
                                  className="w-9 h-9 rounded-full object-cover border border-white/15"
                                />
                                <span
                                  className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-[#25221b] ${
                                    isOnline ? 'bg-emerald-400' : 'bg-neutral-500'
                                  }`}
                                />
                              </div>
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-[#f5f2eb] truncate">
                                  {other.name}
                                </p>
                                <p className="text-[11px] text-neutral-400">
                                  {isOnline ? t.onlineStatus : t.offlineStatus}
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              aria-label={t.removeBtn}
                              onClick={() =>
                                setPendingRemoveId(
                                  pendingRemoveId === f.friendshipId ? null : f.friendshipId
                                )
                              }
                              className="p-1.5 rounded-lg text-neutral-500 hover:text-red-300 hover:bg-red-950/30"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          {pendingRemoveId === f.friendshipId ? (
                            <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10 text-[11px]">
                              <span className="text-neutral-300 truncate">
                                {t.confirmRemove(other.name)}
                              </span>
                              <div className="flex gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPendingRemoveId(null);
                                    void handleRespondFriendRequest(f, 'remove');
                                  }}
                                  className="px-2 py-1 rounded bg-red-600/80 text-white font-semibold"
                                >
                                  {t.removeBtn}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setPendingRemoveId(null)}
                                  className="px-2 py-1 rounded bg-[#161410] text-neutral-300"
                                >
                                  {t.cancelBtn}
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="grid grid-cols-2 gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setRightMode({
                                    kind: 'chat',
                                    friendUid: other.uid,
                                    friendName: other.name,
                                    friendAvatar: other.avatar,
                                  })
                                }
                                className="flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-[#161410] hover:bg-white/10 border border-white/10 text-xs font-medium text-neutral-200"
                              >
                                <MessageCircle className="w-3.5 h-3.5 text-[#d4a843]" />
                                <span>{t.chatBtn}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setChallengeNotice('');
                                  setRightMode({
                                    kind: 'challenge',
                                    friendUid: other.uid,
                                    friendName: other.name,
                                    friendAvatar: other.avatar,
                                  });
                                }}
                                className="flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-[#3d3a28] hover:bg-[#4e4a33] border border-[#d4a843]/30 text-xs font-semibold text-[#f5f2eb]"
                              >
                                <Swords className="w-3.5 h-3.5 text-[#d4a843]" />
                                <span>{t.challengeBtn}</span>
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            )}

            {/* TAB: CHALLENGES */}
            {leftTab === 'challenges' && (
              <div className="space-y-4">
                {incomingChallenges.length === 0 && outgoingChallenges.length === 0 && (
                  <p className="text-xs text-neutral-500 text-center py-8">{t.noChallenges}</p>
                )}

                {incomingChallenges.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-[11px] uppercase tracking-wider text-[#d4a843] font-semibold">
                      {t.incomingChallenges}
                    </h3>
                    {incomingChallenges.map((ch) => (
                      <div
                        key={ch.challengeId}
                        className="p-3 rounded-xl bg-[#25221b] border border-[#d4a843]/40 space-y-2"
                      >
                        <div className="flex items-center gap-2.5">
                          <img
                            src={ch.fromAvatar}
                            alt={ch.fromName}
                            className="w-8 h-8 rounded-full object-cover border border-white/15 shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-[#f5f2eb] truncate">
                              {ch.fromName}
                            </p>
                            <p className="text-[11px] text-[#d4a843] font-mono-num">
                              {formatFriendlyTimeControl(ch, lang)}
                            </p>
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleAcceptChallenge(ch)}
                            className="py-1.5 rounded-lg bg-[#d4a843] hover:bg-[#e0b653] text-[#121212] text-xs font-bold"
                          >
                            {t.acceptBtn}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleUpdateChallengeStatus(ch.challengeId, 'declined')}
                            className="py-1.5 rounded-lg bg-[#161410] border border-white/10 text-xs text-neutral-300 hover:text-white"
                          >
                            {t.declineBtn}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {outgoingChallenges.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-[11px] uppercase tracking-wider text-neutral-400 font-semibold">
                      {t.outgoingChallenges}
                    </h3>
                    {outgoingChallenges.map((ch) => (
                      <div
                        key={ch.challengeId}
                        className="p-3 rounded-xl bg-[#161410] border border-white/10 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-neutral-200 truncate">
                            {ch.toName}
                          </p>
                          <p className="text-[11px] text-neutral-400 font-mono-num">
                            {formatFriendlyTimeControl(ch, lang)}
                          </p>
                        </div>
                        {ch.status === 'pending' ? (
                          <button
                            type="button"
                            onClick={() => void handleUpdateChallengeStatus(ch.challengeId, 'cancelled')}
                            className="px-2.5 py-1 rounded-lg border border-white/10 text-[11px] text-neutral-300 hover:text-red-300 shrink-0"
                          >
                            {t.cancelBtn}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              if (ch.matchId) {
                                setLeftTab('matches');
                                setRightMode({ kind: 'match', matchId: ch.matchId });
                              }
                            }}
                            className="px-2.5 py-1 rounded-lg bg-[#d4a843] text-[#121212] text-[11px] font-bold shrink-0"
                          >
                            {t.openMatchBtn}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB: MATCHES */}
            {leftTab === 'matches' && (
              <div className="space-y-4">
                {activeMatches.length === 0 && recentMatches.length === 0 && (
                  <p className="text-xs text-neutral-500 text-center py-8">{t.noMatches}</p>
                )}

                {activeMatches.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-[11px] uppercase tracking-wider text-[#d4a843] font-semibold">
                      {t.activeMatches}
                    </h3>
                    {activeMatches.map((m) => {
                      const myCol: PieceColor = m.blancaUid === myUid ? 'blanca' : 'negra';
                      const oppName = myCol === 'blanca' ? m.negraName : m.blancaName;
                      const isMyTurn = m.turn === myCol;
                      const isDaily = m.timed && inferDaysPerMove(m.timeSeconds) > 0;
                      const myClock = myCol === 'blanca' ? m.blancaRemaining : m.negraRemaining;
                      return (
                        <button
                          key={m.matchId}
                          type="button"
                          onClick={() => setRightMode({ kind: 'match', matchId: m.matchId })}
                          className={`w-full text-left p-3 rounded-xl border transition-colors space-y-1.5 ${
                            rightMode.kind === 'match' && rightMode.matchId === m.matchId
                              ? 'bg-[#2b271d] border-[#d4a843]/60'
                              : 'bg-[#25221b] border-white/10 hover:border-[#d4a843]/40'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-[#f5f2eb] truncate">
                              vs {oppName}
                            </span>
                            <span
                              className={`text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                                isMyTurn
                                  ? 'bg-[#d4a843] text-[#121212]'
                                  : 'bg-[#161410] text-neutral-400'
                              }`}
                            >
                              {isMyTurn ? t.yourTurnBadge : t.theirTurnBadge}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-[11px] text-neutral-400 font-mono-num">
                            <span>{formatFriendlyTimeControl(m, lang)}</span>
                            <span>
                              {m.timed ? formatFriendlyClock(myClock, isDaily) : t.movesLabel(m.moveCount)}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {recentMatches.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-[11px] uppercase tracking-wider text-neutral-400 font-semibold">
                      {t.recentMatches}
                    </h3>
                    {recentMatches.map((m) => {
                      const myCol: PieceColor = m.blancaUid === myUid ? 'blanca' : 'negra';
                      const oppName = myCol === 'blanca' ? m.negraName : m.blancaName;
                      const resultLabel = !m.winnerColor
                        ? t.drawLabel
                        : m.winnerColor === myCol
                          ? t.winLabel
                          : t.lossLabel;
                      return (
                        <button
                          key={m.matchId}
                          type="button"
                          onClick={() => setRightMode({ kind: 'match', matchId: m.matchId })}
                          className="w-full text-left p-2.5 rounded-xl bg-[#161410] border border-white/10 hover:border-white/25 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-neutral-200 truncate">
                              vs {oppName}
                            </p>
                            <p className="text-[10px] text-neutral-500 font-mono-num">
                              {formatFriendlyTimeControl(m, lang)}
                            </p>
                          </div>
                          <span className="text-[11px] font-semibold text-neutral-300 shrink-0">
                            {resultLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Right Panel: Empty / Chat / Challenge Composer / Live Match */}
        <section className="bg-[#1b1915] border border-white/10 rounded-2xl flex flex-col overflow-hidden min-h-[480px]">
          {rightMode.kind === 'empty' && (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
              <div className="w-12 h-12 rounded-xl bg-[#25221b] border border-white/10 flex items-center justify-center">
                <MessageCircle className="w-6 h-6 text-[#d4a843]" />
              </div>
              <p className="text-sm text-neutral-400 max-w-sm">{t.selectFriendPrompt}</p>
            </div>
          )}

          {/* CHAT PANEL */}
          {rightMode.kind === 'chat' && (
            <div className="flex-1 flex flex-col min-h-0">
              <header className="px-4 py-3 border-b border-white/10 bg-[#161410] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src={rightMode.friendAvatar}
                    alt={rightMode.friendName}
                    className="w-8 h-8 rounded-full object-cover border border-white/15 shrink-0"
                  />
                  <div className="min-w-0">
                    <h2 className="text-sm font-bold text-[#f5f2eb] truncate">
                      {t.chatTitle(rightMode.friendName)}
                    </h2>
                    <p className="text-[11px] text-neutral-400">
                      {onlineUids.has(rightMode.friendUid) ? t.onlineStatus : t.offlineStatus}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setChallengeNotice('');
                    setRightMode({
                      kind: 'challenge',
                      friendUid: rightMode.friendUid,
                      friendName: rightMode.friendName,
                      friendAvatar: rightMode.friendAvatar,
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#d4a843] hover:bg-[#e0b653] text-[#121212] text-xs font-bold shrink-0"
                >
                  <Swords className="w-3.5 h-3.5" />
                  <span>{t.challengeBtn}</span>
                </button>
              </header>

              <div className="flex-1 overflow-y-auto p-4 space-y-2.5 max-h-[400px]">
                {messages.length === 0 ? (
                  <p className="text-xs text-neutral-500 text-center py-10">{t.chatEmpty}</p>
                ) : (
                  messages.map((msg) => {
                    const isMine = msg.senderUid === myUid;
                    return (
                      <div
                        key={msg.messageId}
                        className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed ${
                            isMine
                              ? 'bg-[#d4a843] text-[#121212] font-medium'
                              : 'bg-[#25221b] border border-white/10 text-[#f5f2eb]'
                          }`}
                        >
                          <p className="break-words">{msg.text}</p>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={chatEndRef} />
              </div>

              <form
                onSubmit={handleSendChat}
                className="p-3 border-t border-white/10 bg-[#161410] flex gap-2"
              >
                <input
                  type="text"
                  value={chatDraft}
                  onChange={(e) => setChatDraft(e.target.value)}
                  maxLength={500}
                  placeholder={t.chatPlaceholder}
                  className="flex-1 bg-[#12110e] border border-white/15 rounded-xl px-3.5 py-2.5 text-xs text-[#f5f2eb] placeholder-neutral-500 focus:outline-none focus:border-[#d4a843]"
                />
                <button
                  type="submit"
                  disabled={chatBusy || !chatDraft.trim()}
                  className="px-4 py-2.5 rounded-xl bg-[#d4a843] hover:bg-[#e0b653] disabled:opacity-50 text-[#121212] text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{t.sendBtn}</span>
                </button>
              </form>
            </div>
          )}

          {/* CHALLENGE COMPOSER */}
          {rightMode.kind === 'challenge' && (
            <form onSubmit={handleSendChallenge} className="flex-1 flex flex-col">
              <header className="px-4 py-3 border-b border-white/10 bg-[#161410] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() =>
                      setRightMode({
                        kind: 'chat',
                        friendUid: rightMode.friendUid,
                        friendName: rightMode.friendName,
                        friendAvatar: rightMode.friendAvatar,
                      })
                    }
                    className="p-1.5 rounded-lg hover:bg-white/10 text-neutral-300"
                    aria-label={t.backToChatBtn}
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <h2 className="text-sm font-bold text-[#f5f2eb] truncate">
                    {t.challengeTitle(rightMode.friendName)}
                  </h2>
                </div>
              </header>

              <div className="p-5 space-y-5 flex-1">
                {/* Time Mode Selector */}
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setTimeMode('untimed')}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 ${
                      timeMode === 'untimed'
                        ? 'bg-[#3d3a28] border-[#d4a843] text-[#f5f2eb]'
                        : 'bg-[#161410] border-white/10 text-neutral-400'
                    }`}
                  >
                    <InfinityIcon className="w-3.5 h-3.5" />
                    <span>{t.modeUntimed}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTimeMode('realtime')}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 ${
                      timeMode === 'realtime'
                        ? 'bg-[#3d3a28] border-[#d4a843] text-[#f5f2eb]'
                        : 'bg-[#161410] border-white/10 text-neutral-400'
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>{t.modeRealtime}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="challenge-mode-days"
                    onClick={() => setTimeMode('days')}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 ${
                      timeMode === 'days'
                        ? 'bg-[#3d3a28] border-[#d4a843] text-[#f5f2eb]'
                        : 'bg-[#161410] border-white/10 text-neutral-400'
                    }`}
                  >
                    <CalendarClock className="w-3.5 h-3.5" />
                    <span>{t.modeDays}</span>
                  </button>
                </div>

                {/* Real-time presets */}
                {timeMode === 'realtime' && (
                  <div className="space-y-3 bg-[#25221b] border border-white/10 rounded-xl p-4">
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                      {REALTIME_PRESETS.map((p) => (
                        <button
                          key={p.label}
                          type="button"
                          onClick={() => {
                            setRtSeconds(p.secs);
                            setRtCustomMin('');
                          }}
                          className={`py-2 rounded-lg text-xs font-mono-num font-bold border ${
                            !rtCustomMin && rtSeconds === p.secs
                              ? 'bg-[#d4a843] text-[#121212] border-[#d4a843]'
                              : 'bg-[#161410] text-neutral-200 border-white/10'
                          }`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <label className="text-xs text-neutral-300 space-y-1 block">
                        <span>{t.customMinLabel}</span>
                        <input
                          type="number"
                          min={1}
                          max={180}
                          value={rtCustomMin}
                          onChange={(e) => setRtCustomMin(e.target.value)}
                          placeholder="10"
                          className="w-full bg-[#12110e] border border-white/15 rounded-lg px-3 py-1.5 text-xs text-[#f5f2eb] font-mono-num"
                        />
                      </label>
                      <label className="text-xs text-neutral-300 space-y-1 block">
                        <span>{t.incrementLabel}</span>
                        <input
                          type="number"
                          min={0}
                          max={30}
                          value={rtIncrement}
                          onChange={(e) =>
                            setRtIncrement(Math.max(0, Math.min(30, Number(e.target.value) || 0)))
                          }
                          className="w-full bg-[#12110e] border border-white/15 rounded-lg px-3 py-1.5 text-xs text-[#f5f2eb] font-mono-num"
                        />
                      </label>
                    </div>
                  </div>
                )}

                {/* Correspondence / Days presets (1d, 7d, max 14d) */}
                {timeMode === 'days' && (
                  <div className="space-y-3 bg-[#25221b] border border-white/10 rounded-xl p-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-neutral-200 font-medium">
                        {t.daysPerMoveLabel}
                      </span>
                      <span className="text-[11px] text-[#d4a843]">{t.maxDaysNote}</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2.5">
                      {CORRESPONDENCE_DAY_PRESETS.map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => setDaysPerMove(d)}
                          className={`py-3 rounded-xl text-sm font-bold border transition-colors ${
                            daysPerMove === d
                              ? 'bg-[#d4a843] text-[#121212] border-[#d4a843]'
                              : 'bg-[#161410] text-neutral-200 border-white/10 hover:border-[#d4a843]/50'
                          }`}
                        >
                          {t.dayUnit(d)}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-3 pt-1">
                      <input
                        type="range"
                        min={1}
                        max={MAX_FRIENDLY_DAYS}
                        value={daysPerMove}
                        onChange={(e) => setDaysPerMove(Number(e.target.value))}
                        className="flex-1 accent-[#d4a843]"
                      />
                      <span className="text-xs font-mono-num font-bold text-[#f5f2eb] w-16 text-right">
                        {t.dayUnit(daysPerMove)}
                      </span>
                    </div>
                  </div>
                )}

                {/* Color Selection */}
                <div className="space-y-2">
                  <span className="text-xs text-neutral-400 font-semibold block">
                    {t.colorLabel}
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        ['random', t.colorRandom],
                        ['blanca', t.colorWhite],
                        ['negra', t.colorBlack],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setColorChoice(val)}
                        className={`py-2 rounded-lg text-xs font-semibold border ${
                          colorChoice === val
                            ? 'bg-[#3d3a28] border-[#d4a843] text-[#f5f2eb]'
                            : 'bg-[#161410] border-white/10 text-neutral-400'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {challengeNotice && (
                  <p className="text-xs text-emerald-400 font-medium">{challengeNotice}</p>
                )}

                <button
                  type="submit"
                  disabled={challengeBusy}
                  className="w-full py-3 rounded-xl bg-[#d4a843] hover:bg-[#e0b653] disabled:opacity-60 text-[#121212] font-bold text-sm transition-colors"
                >
                  {t.sendChallengeBtn}
                </button>
              </div>
            </form>
          )}

          {/* LIVE FRIENDLY MATCH BOARD */}
          {rightMode.kind === 'match' && (
            <div className="flex-1 flex flex-col">
              <header className="px-4 py-2.5 border-b border-white/10 bg-[#161410] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setRightMode({ kind: 'empty' })}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#25221b] border border-white/10 text-xs text-neutral-200 hover:bg-white/10"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>{t.backToChatBtn}</span>
                  </button>
                  <span className="text-xs font-mono-num text-[#d4a843]">
                    {formatFriendlyTimeControl(
                      { timed: matchTimed, timeSeconds: matchTimeSeconds, incrementSecs: matchInc },
                      lang
                    )}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setBoardFlipped((f) => !f)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#25221b] border border-white/10 text-xs text-neutral-200 hover:bg-white/10"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{t.flipBtn}</span>
                  </button>
                  {matchStatus === 'playing' && !confirmResign && (
                    <button
                      type="button"
                      onClick={() => setConfirmResign(true)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#25221b] border border-red-500/30 text-xs text-red-300 hover:bg-red-950/30"
                    >
                      <Flag className="w-3.5 h-3.5" />
                      <span>{t.resignBtn}</span>
                    </button>
                  )}
                </div>
              </header>

              {confirmResign && (
                <div className="px-4 py-2 bg-red-950/40 border-b border-red-500/30 flex items-center justify-between gap-2 text-xs">
                  <span className="text-red-200">{t.confirmResign}</span>
                  <div className="flex gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleResignMatch}
                      className="px-2.5 py-1 rounded bg-red-600 text-white font-bold"
                    >
                      {t.resignBtn}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmResign(false)}
                      className="px-2.5 py-1 rounded bg-[#161410] text-neutral-200"
                    >
                      {t.cancelBtn}
                    </button>
                  </div>
                </div>
              )}

              <div className="p-4 flex-1 flex flex-col items-center gap-3">
                {/* Opponent Bar */}
                {(() => {
                  const topColor: PieceColor = boardFlipped ? 'blanca' : 'negra';
                  const botColor: PieceColor = boardFlipped ? 'negra' : 'blanca';
                  const lastM =
                    matchState.history.length > 0
                      ? matchState.history[matchState.history.length - 1].moveMeta
                      : null;
                  return (
                    <>
                      <div className="w-full max-w-[460px] flex items-center justify-between px-3 py-2 rounded-xl bg-[#25221b] border border-white/10">
                        <span className="text-xs font-bold text-[#f5f2eb]">
                          {matchPlayers?.[topColor]?.name || (topColor === 'blanca' ? playT.winnerWhite : playT.winnerBlack)}
                        </span>
                        {matchTimed && (
                          <span
                            className={`text-xs font-mono-num font-bold px-2 py-0.5 rounded ${
                              matchState.currentPlayer === topColor && matchStatus === 'playing'
                                ? 'bg-[#d4a843] text-[#121212]'
                                : 'bg-[#161410] text-neutral-300'
                            }`}
                          >
                            {formatFriendlyClock(matchTimers[topColor], isCorrespondenceMatch)}
                          </span>
                        )}
                      </div>

                      <SaikumathonBoard
                        board={matchState.board}
                        currentPlayer={matchState.currentPlayer}
                        kingMoved={matchState.kingMoved}
                        rookMoved={matchState.rookMoved}
                        captured={matchState.captured}
                        allowedColor={matchStatus === 'playing' ? matchMyColor : 'none'}
                        flipped={boardFlipped}
                        lastMove={lastM}
                        sizePx={460}
                        onMove={(fr, fc, tr, tc) => {
                          void handleMatchMove(fr, fc, tr, tc);
                        }}
                      />

                      <div className="w-full max-w-[460px] flex items-center justify-between px-3 py-2 rounded-xl bg-[#25221b] border border-white/10">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-[#f5f2eb]">
                            {matchPlayers?.[botColor]?.name || (botColor === 'blanca' ? playT.winnerWhite : playT.winnerBlack)}
                          </span>
                          {matchStatus === 'playing' && (
                            <span className="text-[10px] text-[#d4a843] font-semibold">
                              {matchState.currentPlayer === matchMyColor
                                ? playT.yourTurn
                                : playT.opponentTurn}
                            </span>
                          )}
                        </div>
                        {matchTimed && (
                          <span
                            className={`text-xs font-mono-num font-bold px-2 py-0.5 rounded ${
                              matchState.currentPlayer === botColor && matchStatus === 'playing'
                                ? 'bg-[#d4a843] text-[#121212]'
                                : 'bg-[#161410] text-neutral-300'
                            }`}
                          >
                            {formatFriendlyClock(matchTimers[botColor], isCorrespondenceMatch)}
                          </span>
                        )}
                      </div>
                    </>
                  );
                })()}

                {isCorrespondenceMatch && matchStatus === 'playing' && (
                  <p className="text-[11px] text-neutral-400 text-center">{t.correspondenceHint}</p>
                )}

                {matchOverMsg && (
                  <div className="w-full max-w-[460px] p-3 rounded-xl bg-[#2b271d] border border-[#d4a843]/50 text-center text-sm font-bold text-[#f5f2eb]">
                    {matchOverMsg}
                  </div>
                )}

                {moveStrip.length > 0 && (
                  <div className="w-full max-w-[460px] bg-[#161410] border border-white/10 rounded-xl px-3 py-2 overflow-x-auto whitespace-nowrap text-[11px] font-mono-num text-neutral-300">
                    {moveStrip.join('  ')}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
