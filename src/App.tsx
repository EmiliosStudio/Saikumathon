import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Bot,
  ChevronDown,
  Coins,
  ExternalLink,
  Flame,
  GraduationCap,
  Home,
  Info,
  LogOut,
  MessageSquare,
  Settings,
  ShoppingBag,
  User,
  Users,
  UsersRound,
  Volume2,
  VolumeX,
  Wifi,
  X,
} from 'lucide-react';
import { AcademyView } from './components/AcademyView.tsx';
import { AuthModal } from './components/AuthModal.tsx';
import type { UserProfile } from './components/AuthModal.tsx';
import { ContactModal } from './components/ContactModal.tsx';
import { DailyChallengesView } from './components/DailyChallengesView.tsx';
import { FriendsView } from './components/FriendsView.tsx';
import { HowToMoveModal } from './components/HowToMoveModal.tsx';
import { HubHomeView } from './components/HubHomeView.tsx';
import type { AppSection } from './components/HubHomeView.tsx';
import { PlayArenaView } from './components/PlayArenaView.tsx';
import type { PlayModeTab } from './components/PlayArenaView.tsx';
import { SettingsModal } from './components/SettingsModal.tsx';
import { StoreModal } from './components/StoreModal.tsx';
import type { BotLevel } from './engine/bots.ts';
import {
  auth,
  clearCachedFormsAccessToken,
  fetchLeaderboardFromFirestore,
  signOut as firebaseSignOut,
  formatFirebaseAuthError,
  googleProvider,
  isFirebaseUserReady,
  loadUserProfileFromFirestore,
  onAuthStateChanged,
  signInWithPopup,
  startFirestorePresence,
  syncLessonToFirestore,
  syncVerifiedUserToFirestore,
} from './firebase.ts';
import { TRANSLATIONS } from './i18n/translations.ts';
import type { Lang } from './i18n/translations.ts';
import {
  isStaticHosting,
  loadStaticUser,
  parseJsonSafe,
  saveLocalAccount,
  saveStaticUser,
  syncLocalAccountProfile,
} from './utils/api.ts';
import { setSoundMuted } from './utils/sounds.ts';

export default function App() {
  const isAutostart =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('autostart') === '1';

  const [lang, setLang] = useState<Lang>('es');
  const [section, setSection] = useState<AppSection>(isAutostart ? 'bots' : 'home');
  const [muted, setMuted] = useState(false);

  // Auth & Profile state
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authToken, setAuthToken] = useState<string>('');
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register' | 'forgot' | null>(null);
  const [authModalError, setAuthModalError] = useState<string>('');
  const [guestLessons, setGuestLessons] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const saved = window.localStorage.getItem('saiku_guest_lessons');
      return saved ? (JSON.parse(saved) as string[]) : [];
    } catch {
      return [];
    }
  });

  // User dropdown & profile modals
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showStore, setShowStore] = useState(false);
  const userMenuRef = useRef<HTMLDivElement | null>(null);

  // Info modals
  const [showHowTo, setShowHowTo] = useState(false);
  const [showCredits, setShowCredits] = useState(false);
  const [showContact, setShowContact] = useState(false);
  const [showOfficialWeb, setShowOfficialWeb] = useState(false);

  // Leaderboard & Live WebSocket state
  const [leaderboard, setLeaderboard] = useState<
    Array<{
      username: string;
      avatarUrl?: string;
      elo: number;
      wins: number;
      xp: number;
      hideName?: boolean;
    }>
  >([]);
  const [onlineCount, setOnlineCount] = useState(1);
  const [queueCount, setQueueCount] = useState(0);
  const [wsConnected, setWsConnected] = useState(false);
  const [firebaseVerified, setFirebaseVerified] = useState<boolean>(() =>
    isFirebaseUserReady(auth.currentUser)
  );
  const [wsEvent, setWsEvent] = useState<Record<string, unknown> | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  const t = TRANSLATIONS[lang];

  // Close user dropdown on outside click or Escape
  useEffect(() => {
    if (!userMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setUserMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [userMenuOpen]);

  const fetchLeaderboard = useCallback(async () => {
    try {
      if (!isStaticHosting()) {
        const res = await fetch('/api/leaderboard');
        const data = await parseJsonSafe<{
          players?: Array<{
            username: string;
            avatarUrl?: string;
            elo: number;
            wins: number;
            xp: number;
            hideName?: boolean;
          }>;
        }>(res);
        if (res.ok && data) {
          setLeaderboard(data.players || []);
          return;
        }
      }
      const fsPlayers = await fetchLeaderboardFromFirestore();
      if (fsPlayers.length > 0) setLeaderboard(fsPlayers);
    } catch {
      // Ignore network hiccup
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    try {
      if (!isStaticHosting()) {
        const headers: Record<string, string> = {};
        if (authToken) headers.Authorization = `Bearer ${authToken}`;
        const res = await fetch('/api/auth/me', { headers });
        const data = await parseJsonSafe<{ user?: UserProfile | null; token?: string }>(res);
        if (res.ok && data?.user) {
          setUser(data.user);
          syncLocalAccountProfile(data.user);
          if (data.token) setAuthToken(data.token);
          fetchLeaderboard();
          return;
        }
      }
      const fbUid = auth.currentUser?.uid;
      if (fbUid) {
        const cloud = await loadUserProfileFromFirestore(fbUid);
        if (cloud) {
          setUser(cloud);
          syncLocalAccountProfile(cloud);
          fetchLeaderboard();
          return;
        }
      }
      const localUser = loadStaticUser();
      if (localUser) setUser(localUser);
    } catch {
      // Ignore
    }
    fetchLeaderboard();
  }, [authToken, fetchLeaderboard]);

  useEffect(() => {
    refreshProfile();
  }, []);

  // Track Firebase Auth readiness for real-time Firestore sync & online multiplayer
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      const ready = isFirebaseUserReady(fbUser);
      setFirebaseVerified(ready);
      if (ready && fbUser) {
        const cloud = await loadUserProfileFromFirestore(fbUser.uid).catch(() => null);
        if (cloud) {
          setUser((prev) => prev || cloud);
          syncLocalAccountProfile(cloud);
          syncVerifiedUserToFirestore(cloud).catch(() => undefined);
        } else {
          const fallbackProfile: UserProfile = {
            id: fbUser.uid,
            username: fbUser.displayName || fbUser.email?.split('@')[0] || 'Player',
            email: fbUser.email || '',
            avatarUrl: fbUser.photoURL || './assets/blanca-perro.png',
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
            firebaseUid: fbUser.uid,
          };
          syncVerifiedUserToFirestore(fallbackProfile).catch(() => undefined);
        }
        fetchLeaderboard();
      }
    });
    return () => unsub();
  }, [fetchLeaderboard]);

  // Connect real WebSocket to /ws (disabled on static-only hosts like github.io)
  useEffect(() => {
    if (typeof window === 'undefined' || isStaticHosting()) {
      setWsConnected(false);
      if (!firebaseVerified) setOnlineCount(0);
      return;
    }
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws`;
    let closed = false;
    let openedOnce = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (closed) return;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        openedOnce = true;
        setWsConnected(true);
        if (authToken) {
          ws.send(JSON.stringify({ type: 'auth_sync', token: authToken }));
        }
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data) as Record<string, unknown>;
          if (!firebaseVerified) {
            if (typeof msg.onlineCount === 'number') setOnlineCount(msg.onlineCount);
            if (typeof msg.queueCount === 'number') setQueueCount(msg.queueCount);
          }
          setWsEvent(msg);
        } catch {
          // Ignore malformed message
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!closed && openedOnce) {
          reconnectTimer = setTimeout(connect, 2500);
        } else if (!openedOnce && !firebaseVerified) {
          setOnlineCount(0);
        }
      };
    };

    connect();
    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [authToken, firebaseVerified]);

  // Real-time Firestore Presence whenever signed in (unified across ais-dev, ais-pre, GitHub Pages & all PCs)
  useEffect(() => {
    if (!firebaseVerified) {
      if (!wsConnected) {
        setOnlineCount(0);
        setQueueCount(0);
      }
      return;
    }
    const activeName =
      user?.username ||
      auth.currentUser?.displayName ||
      auth.currentUser?.email?.split('@')[0] ||
      'Player';
    const stop = startFirestorePresence(activeName, user?.elo ?? 1200, (online, inQueue) => {
      setOnlineCount(online);
      setQueueCount(inQueue);
    });
    return () => stop();
  }, [wsConnected, firebaseVerified, user?.username, user?.elo]);

  const handleAuthenticated = (nextUser: UserProfile, token: string) => {
    setUser(nextUser);
    setAuthToken(token);
    syncLocalAccountProfile(nextUser);
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'auth_sync', token }));
    }
    syncVerifiedUserToFirestore(nextUser).catch(() => undefined);
    fetchLeaderboard();
  };

  const handleProfileUpdated = (nextUser: UserProfile) => {
    setUser(nextUser);
    syncLocalAccountProfile(nextUser);
    syncVerifiedUserToFirestore(nextUser).catch(() => undefined);
    fetchLeaderboard();
  };

  const handleToggleHideLeaderboardName = async () => {
    if (!user) return;
    const nextHidden = !user.hideLeaderboardName;
    const optimisticUser: UserProfile = { ...user, hideLeaderboardName: nextHidden };
    setUser(optimisticUser);
    syncLocalAccountProfile(optimisticUser);
    saveStaticUser(optimisticUser);

    if (!isStaticHosting()) {
      try {
        const res = await fetch('/api/user/settings', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
            ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
          },
          body: JSON.stringify({ hideLeaderboardName: nextHidden }),
        });
        const data = await parseJsonSafe<{ user?: UserProfile }>(res);
        if (res.ok && data?.user) {
          setUser(data.user);
          syncLocalAccountProfile(data.user);
          saveStaticUser(data.user);
          await syncVerifiedUserToFirestore(data.user).catch(() => undefined);
          fetchLeaderboard();
          return;
        }
      } catch {
        // Fallback to direct Firestore sync below
      }
    }

    await syncVerifiedUserToFirestore(optimisticUser).catch(() => undefined);
    fetchLeaderboard();
  };

  const handleLogout = async () => {
    setUserMenuOpen(false);
    try {
      if (!isStaticHosting()) {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: {
            'X-Requested-With': 'XMLHttpRequest',
            ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
          },
        });
      }
    } catch {
      // Ignore
    }
    clearCachedFormsAccessToken();
    await firebaseSignOut(auth).catch(() => undefined);
    saveStaticUser(null);
    setUser(null);
    setAuthToken('');
  };

  const handleCompleteLesson = async (lessonId: string) => {
    if (!user) {
      setGuestLessons((prev) => {
        if (prev.includes(lessonId)) return prev;
        const next = [...prev, lessonId];
        try {
          window.localStorage.setItem('saiku_guest_lessons', JSON.stringify(next));
        } catch {
          // Ignore storage error
        }
        return next;
      });
      return;
    }
    try {
      if (!isStaticHosting()) {
        const res = await fetch('/api/progress/lesson', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
            ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
          },
          body: JSON.stringify({ lessonId }),
        });
        const data = await parseJsonSafe<{ user?: UserProfile }>(res);
        if (res.ok && data?.user) {
          setUser(data.user);
          syncLocalAccountProfile(data.user);
          syncVerifiedUserToFirestore(data.user).catch(() => undefined);
          syncLessonToFirestore(lessonId).catch(() => undefined);
          fetchLeaderboard();
          return;
        }
      }
      if (!user.completedLessons.includes(lessonId)) {
        const nextUser: UserProfile = {
          ...user,
          xp: user.xp + 12,
          coins: user.coins + 8,
          completedLessons: [...user.completedLessons, lessonId],
        };
        setUser(nextUser);
        syncLocalAccountProfile(nextUser);
        syncVerifiedUserToFirestore(nextUser).catch(() => undefined);
        syncLessonToFirestore(lessonId).catch(() => undefined);
      }
    } catch {
      // Ignore
    }
  };

  const handleJumpUnit = async (unitNumber: number) => {
    if (!user) {
      setGuestLessons((prev) => {
        const nextSet = new Set(prev);
        for (let u = 1; u < unitNumber; u++) {
          for (let l = 1; l <= 10; l++) {
            nextSet.add(`u${u}-l${l}`);
          }
        }
        const next = Array.from(nextSet);
        try {
          window.localStorage.setItem('saiku_guest_lessons', JSON.stringify(next));
        } catch {
          // Ignore storage error
        }
        return next;
      });
      return;
    }
    try {
      if (!isStaticHosting()) {
        const res = await fetch('/api/progress/lesson', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
            ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
          },
          body: JSON.stringify({ jumpThroughUnitNumber: unitNumber }),
        });
        const data = await parseJsonSafe<{ user?: UserProfile }>(res);
        if (res.ok && data?.user) {
          setUser(data.user);
          syncLocalAccountProfile(data.user);
          syncVerifiedUserToFirestore(data.user).catch(() => undefined);
          fetchLeaderboard();
          return;
        }
      }
      const nextSet = new Set(user.completedLessons);
      for (let u = 1; u < unitNumber; u++) {
        for (let l = 1; l <= 10; l++) nextSet.add(`u${u}-l${l}`);
      }
      const nextUser: UserProfile = {
        ...user,
        xp: user.xp + 30,
        coins: user.coins + 20,
        completedLessons: Array.from(nextSet),
      };
      setUser(nextUser);
      syncLocalAccountProfile(nextUser);
      syncVerifiedUserToFirestore(nextUser).catch(() => undefined);
    } catch {
      // Ignore
    }
  };

  const handleCompleteChallenge = async (challengeId: string, isDaily: boolean) => {
    if (!user) return;
    try {
      if (!isStaticHosting()) {
        const res = await fetch('/api/progress/challenge', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
            ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
          },
          body: JSON.stringify({ challengeId, isDaily }),
        });
        const data = await parseJsonSafe<{ user?: UserProfile }>(res);
        if (res.ok && data?.user) {
          setUser(data.user);
          syncLocalAccountProfile(data.user);
          syncVerifiedUserToFirestore(data.user).catch(() => undefined);
          fetchLeaderboard();
          return;
        }
      }
      if (!user.completedChallenges.includes(challengeId)) {
        const nextUser: UserProfile = {
          ...user,
          xp: user.xp + 35,
          coins: user.coins + 25,
          streak: isDaily ? user.streak + 1 : user.streak,
          completedChallenges: [...user.completedChallenges, challengeId],
        };
        setUser(nextUser);
        syncLocalAccountProfile(nextUser);
        syncVerifiedUserToFirestore(nextUser).catch(() => undefined);
      }
    } catch {
      // Ignore
    }
  };

  const handleRecordBotMatch = async (outcome: 'win' | 'loss' | 'draw', botLevel: BotLevel) => {
    if (!user) return;
    try {
      if (!isStaticHosting()) {
        const res = await fetch('/api/progress/bot-match', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
            ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
          },
          body: JSON.stringify({ outcome, botLevel }),
        });
        const data = await parseJsonSafe<{ user?: UserProfile }>(res);
        if (res.ok && data?.user) {
          setUser(data.user);
          syncLocalAccountProfile(data.user);
          syncVerifiedUserToFirestore(data.user).catch(() => undefined);
          fetchLeaderboard();
          return;
        }
      }
      const nextUser: UserProfile = {
        ...user,
        wins: outcome === 'win' ? user.wins + 1 : user.wins,
        losses: outcome === 'loss' ? user.losses + 1 : user.losses,
        draws: outcome === 'draw' ? user.draws + 1 : user.draws,
        xp: user.xp + (outcome === 'win' ? 40 : 10),
        coins: user.coins + (outcome === 'win' ? 20 : 5),
      };
      setUser(nextUser);
      syncLocalAccountProfile(nextUser);
      syncVerifiedUserToFirestore(nextUser).catch(() => undefined);
    } catch {
      // Ignore
    }
  };

  const handleRecordOnlineMatch = async (outcome: 'win' | 'loss' | 'draw') => {
    if (!user) return;
    const nextUser: UserProfile = {
      ...user,
      wins: outcome === 'win' ? user.wins + 1 : user.wins,
      losses: outcome === 'loss' ? user.losses + 1 : user.losses,
      draws: outcome === 'draw' ? user.draws + 1 : user.draws,
      xp: user.xp + (outcome === 'win' ? 50 : outcome === 'draw' ? 25 : 15),
      coins: user.coins + (outcome === 'win' ? 45 : outcome === 'draw' ? 20 : 10),
    };
    setUser(nextUser);
    syncLocalAccountProfile(nextUser);
    await syncVerifiedUserToFirestore(nextUser).catch(() => undefined);
    fetchLeaderboard();
  };

  const handleQuickGoogleSignIn = async () => {
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const idToken = await cred.user.getIdToken();
      if (!isStaticHosting()) {
        const res = await fetch('/api/auth/firebase-sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
          body: JSON.stringify({ idToken }),
        }).catch(() => null);
        const data = res ? await parseJsonSafe<{ user?: UserProfile; token?: string }>(res) : null;
        if (res?.ok && data?.user) {
          await saveLocalAccount(data.user);
          handleAuthenticated(data.user, data.token || idToken);
          return;
        }
      }
      const cloud = await loadUserProfileFromFirestore(cred.user.uid);
      const cleanName = (
        cred.user.displayName ||
        cred.user.email?.split('@')[0] ||
        'Player'
      )
        .trim()
        .replace(/[^a-zA-Z0-9_.\-]/g, '_')
        .slice(0, 20);
      const profile: UserProfile = cloud || {
        id: cred.user.uid,
        username: cleanName.length >= 3 ? cleanName : `Player_${cred.user.uid.slice(0, 6)}`,
        email: cred.user.email,
        avatarUrl: cred.user.photoURL || './assets/blanca-perro.png',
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
        firebaseUid: cred.user.uid,
      };
      await saveLocalAccount(profile);
      handleAuthenticated(profile, idToken);
    } catch (err) {
      setAuthModalError(formatFirebaseAuthError(err, lang));
      setAuthModalMode('login');
    }
  };

  const handleUseHint = async (): Promise<boolean> => {
    if (!user) return false;
    try {
      if (!isStaticHosting()) {
        const res = await fetch('/api/store/use-hint', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
            ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
          },
        });
        const data = await parseJsonSafe<{ user?: UserProfile }>(res);
        if (data) {
          if (!res.ok || !data.user) return false;
          setUser(data.user);
          syncLocalAccountProfile(data.user);
          syncVerifiedUserToFirestore(data.user).catch(() => undefined);
          return true;
        }
      }
      if (user.hintCredits <= 0) return false;
      const nextUser: UserProfile = { ...user, hintCredits: user.hintCredits - 1 };
      setUser(nextUser);
      syncLocalAccountProfile(nextUser);
      syncVerifiedUserToFirestore(nextUser).catch(() => undefined);
      return true;
    } catch {
      return false;
    }
  };

  const navItems: Array<{ id: AppSection; label: string; icon: React.ReactNode }> = [
    { id: 'home', label: t.nav.home, icon: <Home className="w-4 h-4" /> },
    { id: 'online', label: t.nav.online, icon: <Wifi className="w-4 h-4" /> },
    { id: 'bots', label: t.nav.bots, icon: <Bot className="w-4 h-4" /> },
    { id: 'local', label: t.nav.local, icon: <Users className="w-4 h-4" /> },
    { id: 'friends', label: t.nav.friends, icon: <UsersRound className="w-4 h-4" /> },
    { id: 'learn', label: t.nav.learn, icon: <GraduationCap className="w-4 h-4" /> },
    { id: 'daily', label: t.nav.daily, icon: <Flame className="w-4 h-4" /> },
  ];

  const isPlaySection = section === 'online' || section === 'bots' || section === 'local';

  return (
    <div className="min-h-screen bg-[#121212] text-[#f5f2eb] flex flex-col lg:flex-row">
      {/* Left Chess.com / Lichess.org Style Sidebar (Desktop) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 bg-[#181612] border-r border-white/10 shrink-0 justify-between p-4">
        <div className="space-y-6">
          <button
            type="button"
            onClick={() => setSection('home')}
            className="flex items-center gap-3 px-2 py-1 text-left w-full"
          >
            <img src="./logo.png" alt="Saikumathon" className="w-9 h-9 object-contain rounded" />
            <span className="font-emilio text-2xl text-[#f5f2eb] whitespace-nowrap">
              {t.brand}
            </span>
          </button>

          <nav aria-label="Menú principal" className="space-y-1">
            {navItems.map((item) => {
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#3d3a28] text-[#f5f2eb]'
                      : 'text-neutral-300 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <span className={active ? 'text-[#d4a843]' : 'text-neutral-400'}>
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="pt-4 border-t border-white/10 space-y-1">
            <button
              type="button"
              onClick={() => setShowHowTo(true)}
              className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-neutral-300 hover:bg-white/5"
            >
              <BookOpen className="w-4 h-4 text-neutral-400" />
              <span>{t.nav.howTo}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowCredits(true)}
              className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-neutral-300 hover:bg-white/5"
            >
              <Info className="w-4 h-4 text-neutral-400" />
              <span>{t.nav.credits}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowContact(true)}
              className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-neutral-300 hover:bg-white/5"
            >
              <MessageSquare className="w-4 h-4 text-neutral-400" />
              <span>{t.nav.contact}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowOfficialWeb(true)}
              className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-neutral-300 hover:bg-white/5"
            >
              <ExternalLink className="w-4 h-4 text-neutral-400" />
              <span>{t.nav.officialWeb}</span>
            </button>
          </div>
        </div>

        {/* Language & Audio Footer in Sidebar */}
        <div className="pt-4 border-t border-white/10 space-y-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLang('es')}
              className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg border text-xs ${
                lang === 'es'
                  ? 'bg-[#3d3a28] border-[#d4a843] text-[#f5f2eb]'
                  : 'bg-[#12110e] border-white/10 text-neutral-400'
              }`}
            >
              <img src="./assets/flags/es.png" alt="ES" className="w-4 h-3 object-cover rounded-xs" />
              <span>ES</span>
            </button>
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg border text-xs ${
                lang === 'en'
                  ? 'bg-[#3d3a28] border-[#d4a843] text-[#f5f2eb]'
                  : 'bg-[#12110e] border-white/10 text-neutral-400'
              }`}
            >
              <img src="./assets/flags/en.png" alt="EN" className="w-4 h-3 object-cover rounded-xs" />
              <span>EN</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const next = !muted;
                setMuted(next);
                setSoundMuted(next);
              }}
              aria-label={muted ? 'Activar sonido' : 'Silenciar sonido'}
              className="p-2 rounded-lg bg-[#12110e] border border-white/10 text-neutral-300 hover:bg-white/10"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>
          <div className="text-center space-y-0.5">
            <p className="text-[11px] text-neutral-500">Emilio&apos;s Studio - 2026</p>
            <p
              data-testid="beta-notice"
              className="text-[10px] text-[#d4a843]/85 font-medium tracking-wide"
            >
              {t.nav.betaNotice}
            </p>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean Top Header with User Avatar Dropdown */}
        <header className="flex items-center justify-between gap-4 px-5 py-2.5 border-b border-white/10 bg-[#161410]">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSection('home')}
              className="lg:hidden inline-flex items-center gap-2 font-emilio text-2xl text-[#f5f2eb] whitespace-nowrap shrink-0"
            >
              <img src="./logo.png" alt="Saikumathon" className="w-7 h-7 object-contain rounded" />
              <span>{t.brand}</span>
            </button>
            <span className="hidden lg:inline text-sm text-neutral-400 whitespace-nowrap">
              {navItems.find((n) => n.id === section)?.label}
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {user ? (
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowStore(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#25221b] hover:bg-white/10 border border-white/10 text-sm font-mono-num text-[#d4a843] whitespace-nowrap"
                >
                  <Coins className="w-4 h-4" />
                  <span>{user.coins}</span>
                </button>

                {/* User Dropdown Menu Trigger */}
                <div ref={userMenuRef} className="relative">
                  <button
                    type="button"
                    data-testid="user-menu-btn"
                    aria-expanded={userMenuOpen}
                    aria-haspopup="menu"
                    onClick={() => setUserMenuOpen((o) => !o)}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#25221b] hover:bg-white/10 border border-white/15 text-sm font-semibold text-[#f5f2eb] whitespace-nowrap transition-colors"
                  >
                    <img
                      src={user.avatarUrl || './assets/blanca-perro.png'}
                      alt={user.username}
                      className="w-6 h-6 rounded-full object-cover border border-[#d4a843]/60"
                    />
                    <span>{user.username}</span>
                    <ChevronDown className="w-3.5 h-3.5 text-neutral-400" />
                  </button>

                  {userMenuOpen && (
                    <div
                      role="menu"
                      data-testid="user-menu-dropdown"
                      className="absolute right-0 mt-2 w-60 rounded-xl bg-[#1b1915] border border-white/15 shadow-2xl py-2 z-50"
                    >
                      <div className="px-4 py-2.5 border-b border-white/10">
                        <p className="text-sm font-bold text-[#f5f2eb] truncate">{user.username}</p>
                        <p className="text-xs font-mono-num text-neutral-400">
                          {user.wins} {t.hub.winsCol} · {user.coins} SaikuCoins
                        </p>
                      </div>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setUserMenuOpen(false);
                          setShowSettings(true);
                        }}
                        className="w-full flex items-center gap-2.5 px-4 py-2.5 text-left text-sm text-neutral-200 hover:bg-white/5"
                      >
                        <Settings className="w-4 h-4 text-[#d4a843]" />
                        <span>{t.dropdown.settings}</span>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setUserMenuOpen(false);
                          setShowStore(true);
                        }}
                        className="w-full flex items-center gap-2.5 px-4 py-2.5 text-left text-sm text-neutral-200 hover:bg-white/5"
                      >
                        <ShoppingBag className="w-4 h-4 text-[#d4a843]" />
                        <span>{t.dropdown.store}</span>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setUserMenuOpen(false);
                          setSection('daily');
                        }}
                        className="w-full flex items-center gap-2.5 px-4 py-2.5 text-left text-sm text-neutral-200 hover:bg-white/5"
                      >
                        <Flame className="w-4 h-4 text-amber-400" />
                        <span>{t.dropdown.daily}</span>
                      </button>

                      <div className="my-1 border-t border-white/10" />

                      <button
                        type="button"
                        role="menuitem"
                        onClick={handleLogout}
                        className="w-full flex items-center gap-2.5 px-4 py-2.5 text-left text-sm text-red-300 hover:bg-red-950/40"
                      >
                        <LogOut className="w-4 h-4" />
                        <span>{t.dropdown.logout}</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setAuthModalError('');
                  setAuthModalMode('login');
                }}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#d4a843] hover:bg-[#e0b653] text-[#121212] font-semibold text-xs whitespace-nowrap"
              >
                <User className="w-3.5 h-3.5" />
                <span>{t.auth.loginBtn}</span>
              </button>
            )}
          </div>
        </header>

        {/* Mobile Compact Nav */}
        <nav className="flex lg:hidden items-center justify-between gap-2 overflow-x-auto px-4 py-2 border-b border-white/10 bg-[#181612]">
          <div className="flex items-center gap-1.5">
            {navItems.map((item) => {
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 ${
                    active ? 'bg-[#3d3a28] text-[#f5f2eb]' : 'text-neutral-300'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setShowHowTo(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-neutral-300 whitespace-nowrap shrink-0"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>{t.nav.howTo}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowContact(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-neutral-300 whitespace-nowrap shrink-0"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>{t.nav.contact}</span>
            </button>
          </div>
          <div className="flex items-center gap-1 shrink-0 pl-2 border-l border-white/10">
            <button
              type="button"
              onClick={() => setLang(lang === 'es' ? 'en' : 'es')}
              className="px-2 py-1 rounded bg-[#25221b] border border-white/10 text-[11px] font-mono-num text-neutral-200"
            >
              {lang.toUpperCase()}
            </button>
            <button
              type="button"
              onClick={() => {
                const next = !muted;
                setMuted(next);
                setSoundMuted(next);
              }}
              aria-label={muted ? 'Activar sonido' : 'Silenciar sonido'}
              className="p-1.5 rounded bg-[#25221b] border border-white/10 text-neutral-300"
            >
              {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            </button>
          </div>
        </nav>

        {/* Active View */}
        <main className="flex-1 p-3 sm:p-5 lg:py-4 lg:px-6 overflow-y-auto">
          {section === 'home' && (
            <HubHomeView
              lang={lang}
              user={user}
              onlineCount={onlineCount}
              queueCount={queueCount}
              leaderboard={leaderboard}
              onNavigate={setSection}
              onOpenAuth={() => {
                setAuthModalError('');
                setAuthModalMode('login');
              }}
              onOpenStore={() => setShowStore(true)}
              onToggleHideLeaderboardName={handleToggleHideLeaderboardName}
            />
          )}

          {isPlaySection && (
            <PlayArenaView
              lang={lang}
              modeTab={section as PlayModeTab}
              onChangeModeTab={(tab) => setSection(tab)}
              onlineCount={onlineCount}
              queueCount={queueCount}
              wsRef={wsRef}
              wsEvent={wsEvent}
              firebaseVerified={firebaseVerified}
              playerName={
                user?.username ||
                auth.currentUser?.displayName ||
                auth.currentUser?.email?.split('@')[0] ||
                'Player'
              }
              playerElo={user?.elo ?? 1200}
              onQuickGoogleSignIn={handleQuickGoogleSignIn}
              onRecordBotMatch={handleRecordBotMatch}
              onRecordOnlineMatch={handleRecordOnlineMatch}
              onRefreshProfile={refreshProfile}
              onUseHint={handleUseHint}
              hintCredits={user?.hintCredits ?? 0}
              isLoggedIn={Boolean(user)}
              autoStartBot={isAutostart && section === 'bots'}
            />
          )}

          {section === 'friends' && (
            <FriendsView
              lang={lang}
              firebaseVerified={firebaseVerified}
              user={user}
              onQuickGoogleSignIn={handleQuickGoogleSignIn}
              onRecordOnlineMatch={handleRecordOnlineMatch}
            />
          )}

          {section === 'learn' && (
            <AcademyView
              lang={lang}
              completedLessons={user?.completedLessons || guestLessons}
              isLoggedIn={Boolean(user)}
              onCompleteLesson={handleCompleteLesson}
              onJumpUnit={handleJumpUnit}
            />
          )}

          {section === 'daily' && (
            <DailyChallengesView
              lang={lang}
              streak={user?.streak || 0}
              previousStreak={user?.previousStreak || 0}
              completedChallenges={user?.completedChallenges || []}
              isLoggedIn={Boolean(user)}
              onCompleteChallenge={handleCompleteChallenge}
              onOpenStore={() => setShowStore(true)}
            />
          )}
        </main>
      </div>

      {/* Modals */}
      {authModalMode && (
        <AuthModal
          lang={lang}
          initialMode={authModalMode}
          initialError={authModalError}
          onClose={() => {
            setAuthModalMode(null);
            setAuthModalError('');
          }}
          onAuthenticated={handleAuthenticated}
        />
      )}

      {showSettings && user && (
        <SettingsModal
          lang={lang}
          user={user}
          authToken={authToken}
          onClose={() => setShowSettings(false)}
          onUpdated={handleProfileUpdated}
        />
      )}

      {showStore && user && (
        <StoreModal
          lang={lang}
          user={user}
          authToken={authToken}
          onClose={() => setShowStore(false)}
          onUpdated={handleProfileUpdated}
        />
      )}

      {showHowTo && <HowToMoveModal lang={lang} onClose={() => setShowHowTo(false)} />}

      {showContact && <ContactModal lang={lang} onClose={() => setShowContact(false)} />}

      {showCredits && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-[#1b1915] border border-white/10 rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold tracking-tight text-xl text-[#f5f2eb]">
                {t.info.creditsTitle}
              </h2>
              <button
                type="button"
                onClick={() => setShowCredits(false)}
                aria-label={t.info.closeBtn}
                className="p-1.5 rounded-lg hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-2 text-sm text-neutral-300">
              {t.info.creditsList.map(([label, value]) => (
                <p key={label}>
                  <strong className="text-[#f5f2eb]">{label}:</strong> {value}
                </p>
              ))}
            </div>
          </div>
        </div>
      )}

      {showOfficialWeb && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-[#1b1915] border border-white/10 rounded-xl max-w-md w-full p-6 space-y-4">
            <h2 className="font-display font-bold tracking-tight text-xl text-[#f5f2eb]">
              {t.info.officialWebTitle}
            </h2>
            <p className="text-sm text-neutral-300">{t.info.officialWebMessage}</p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowOfficialWeb(false)}
                className="px-4 py-2 rounded-lg bg-[#25221b] border border-white/15 text-xs font-medium text-neutral-200"
              >
                {t.info.cancelBtn}
              </button>
              <a
                href={t.info.officialWebUrl}
                target="_blank"
                rel="noreferrer"
                onClick={() => setShowOfficialWeb(false)}
                className="px-4 py-2 rounded-lg bg-[#d4a843] text-[#121212] text-xs font-bold"
              >
                {t.info.continueBtn}
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
