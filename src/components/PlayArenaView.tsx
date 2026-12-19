import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Clock,
  Flag,
  Lightbulb,
  Pause,
  Play,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trophy,
  Undo2,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import { BOT_PROFILES, chooseBotMove } from '../engine/bots.ts';
import type { BotLevel } from '../engine/bots.ts';
import {
  applyMove,
  createInitialGameState,
  formatMoveNotation,
  oppositeColor,
  undoLastMove,
} from '../engine/saikumathon.ts';
import type { GameState, PieceColor } from '../engine/saikumathon.ts';
import {
  enterFirestoreMatchmaking,
  finishFirestoreMatch,
  submitFirestoreMove,
  subscribeFirestoreMatch,
} from '../firebase.ts';
import { TRANSLATIONS } from '../i18n/translations.ts';
import type { Lang } from '../i18n/translations.ts';
import { playGameSound } from '../utils/sounds.ts';
import { ReviewModal } from './ReviewModal.tsx';
import { SaikumathonBoard } from './SaikumathonBoard.tsx';

export type PlayModeTab = 'online' | 'bots' | 'local';

interface PlayArenaViewProps {
  lang: Lang;
  modeTab: PlayModeTab;
  onChangeModeTab: (tab: PlayModeTab) => void;
  onlineCount: number;
  queueCount: number;
  wsRef: React.MutableRefObject<WebSocket | null>;
  wsEvent: Record<string, unknown> | null;
  firebaseVerified?: boolean;
  playerName?: string;
  playerElo?: number;
  onQuickGoogleSignIn?: () => Promise<void>;
  onRecordBotMatch: (outcome: 'win' | 'loss' | 'draw', botLevel: BotLevel) => Promise<void>;
  onRecordOnlineMatch?: (outcome: 'win' | 'loss' | 'draw') => Promise<void>;
  onRefreshProfile: () => Promise<void>;
  onUseHint?: () => Promise<boolean>;
  hintCredits?: number;
  isLoggedIn?: boolean;
  autoStartBot?: boolean;
}

const TIME_PRESETS = [
  { label: '1m', secs: 60 },
  { label: '5m', secs: 300 },
  { label: '10m', secs: 600 },
  { label: '15m', secs: 900 },
  { label: '30m', secs: 1800 },
  { label: '1h', secs: 3600 },
];

function formatClock(s: number): string {
  const safe = Math.max(0, Math.floor(s));
  const m = Math.floor(safe / 60);
  const sec = safe % 60;
  return `${m}:${sec.toString().padStart(2, '0')}`;
}

export const PlayArenaView: React.FC<PlayArenaViewProps> = ({
  lang,
  modeTab,
  onChangeModeTab,
  onlineCount,
  queueCount,
  wsRef,
  wsEvent,
  firebaseVerified = false,
  playerName = 'Player',
  playerElo = 1200,
  onQuickGoogleSignIn,
  onRecordBotMatch,
  onRecordOnlineMatch,
  onRefreshProfile,
  onUseHint,
  hintCredits = 0,
  isLoggedIn = false,
  autoStartBot = false,
}) => {
  const t = TRANSLATIONS[lang].play;

  // Setup configuration
  const [timedMode, setTimedMode] = useState(false);
  const [timePerPlayer, setTimePerPlayer] = useState(600);
  const [customMinutes, setCustomMinutes] = useState('');
  const [incrementSecs, setIncrementSecs] = useState(0);
  const [rotateEachTurn, setRotateEachTurn] = useState(false);
  const [selectedBotLevel, setSelectedBotLevel] = useState<BotLevel>(2);
  const [preferredColor, setPreferredColor] = useState<PieceColor>('blanca');

  // Online queue / match state
  const [onlinePhase, setOnlinePhase] = useState<'idle' | 'searching' | 'no_players' | 'playing'>(
    'idle'
  );
  const [onlineTransport, setOnlineTransport] = useState<'ws' | 'firestore'>('ws');
  const [onlineRoomId, setOnlineRoomId] = useState<string | null>(null);
  const [onlineSessionId, setOnlineSessionId] = useState<string>('');
  const [onlineMyColor, setOnlineMyColor] = useState<PieceColor>('blanca');
  const [onlinePlayers, setOnlinePlayers] = useState<{
    blanca: { name: string; elo: number };
    negra: { name: string; elo: number };
  } | null>(null);
  const [connectingGoogle, setConnectingGoogle] = useState(false);
  const [onlineError, setOnlineError] = useState('');

  // Active match state (Local, Bot, or Online)
  const [activeType, setActiveType] = useState<'none' | 'local' | 'bot' | 'online'>('none');
  const [gameState, setGameState] = useState<GameState>(() => createInitialGameState());
  const [timers, setTimers] = useState<{ blanca: number; negra: number }>({
    blanca: 600,
    negra: 600,
  });
  const [activeTimed, setActiveTimed] = useState(false);
  const [activeIncrement, setActiveIncrement] = useState(0);
  const [paused, setPaused] = useState(false);
  const [botThinking, setBotThinking] = useState(false);
  const [illegalSq, setIllegalSq] = useState<{ row: number; col: number } | null>(null);
  const [hintMove, setHintMove] = useState<{
    fromRow: number;
    fromCol: number;
    toRow: number;
    toCol: number;
  } | null>(null);
  const [hintNotice, setHintNotice] = useState('');
  const [gameOverMsg, setGameOverMsg] = useState<string | null>(null);
  const [showReview, setShowReview] = useState(false);

  // Edit time modal (classic Saikumathon feature)
  const [showEditTime, setShowEditTime] = useState(false);
  const [editSelectedTime, setEditSelectedTime] = useState(600);
  const [editCustomMin, setEditCustomMin] = useState('');
  const [editInc, setEditInc] = useState(0);
  const [editError, setEditError] = useState('');

  const botRecordedRef = useRef(false);
  const onlineRecordedRef = useRef(false);
  const prevOnlineMoveCountRef = useRef(0);
  const cancelFirestoreQueueRef = useRef<(() => Promise<void>) | null>(null);
  const autoStartedRef = useRef(false);

  // Clean up Firestore matchmaking queue on unmount
  useEffect(() => {
    return () => {
      cancelFirestoreQueueRef.current?.().catch(() => undefined);
    };
  }, []);

  // Support ?autostart=1 directly into Bots match
  useEffect(() => {
    if (autoStartBot && !autoStartedRef.current) {
      autoStartedRef.current = true;
      startBotMatch(2);
    }
  }, [autoStartBot]);

  // React to incoming WebSocket events for Online Matchmaking / Live Match
  useEffect(() => {
    if (!wsEvent || typeof wsEvent.type !== 'string') return;

    if (wsEvent.type === 'queue_waiting') {
      setOnlinePhase('searching');
    } else if (wsEvent.type === 'no_players_online') {
      setOnlinePhase('no_players');
    } else if (wsEvent.type === 'match_found') {
      const roomId = String(wsEvent.roomId || '');
      const myColor = (wsEvent.myColor as PieceColor) || 'blanca';
      const state = wsEvent.state as GameState;
      const srvTimers = wsEvent.timers as { blanca: number; negra: number };
      const isTimed = Boolean(wsEvent.timed);
      const inc = Number(wsEvent.incrementSecs || 0);
      const players = wsEvent.players as {
        blanca: { name: string; elo: number };
        negra: { name: string; elo: number };
      };
      setOnlineTransport('ws');
      setOnlineRoomId(roomId);
      setOnlineMyColor(myColor);
      setOnlinePlayers(players);
      setOnlinePhase('playing');
      setActiveType('online');
      setGameState(state);
      setTimers(srvTimers);
      setActiveTimed(isTimed);
      setActiveIncrement(inc);
      setPaused(false);
      setGameOverMsg(null);
      playGameSound('empezar');
    } else if (wsEvent.type === 'room_state') {
      if (wsEvent.roomId !== onlineRoomId) return;
      const state = wsEvent.state as GameState;
      const srvTimers = wsEvent.timers as { blanca: number; negra: number };
      const ev = String(wsEvent.lastEvent || 'move');
      setGameState(state);
      setTimers(srvTimers);
      if (ev === 'check') playGameSound('jaque');
      else if (ev === 'capture') playGameSound('captura');
      else playGameSound('mover');
    } else if (wsEvent.type === 'timer_tick') {
      if (wsEvent.roomId !== onlineRoomId) return;
      setTimers(wsEvent.timers as { blanca: number; negra: number });
    } else if (wsEvent.type === 'room_over') {
      if (wsEvent.roomId !== onlineRoomId) return;
      const state = wsEvent.state as GameState;
      const reason = String(wsEvent.reason || '');
      const winnerColor = (wsEvent.winnerColor as PieceColor | null) ?? null;
      setGameState(state);
      setTimers(wsEvent.timers as { blanca: number; negra: number });
      playGameSound('fin');
      const winnerText =
        winnerColor === 'blanca'
          ? t.winnerWhite
          : winnerColor === 'negra'
            ? t.winnerBlack
            : '';
      if (reason === 'checkmate') setGameOverMsg(t.gameoverMate(winnerText));
      else if (reason === 'timeout') setGameOverMsg(t.gameoverTimeout(winnerText));
      else if (reason === 'resign') setGameOverMsg(t.gameoverResign(winnerText));
      else if (reason === 'disconnect') setGameOverMsg(t.gameoverDisconnect(winnerText));
      else setGameOverMsg(t.gameoverDraw);
      onRefreshProfile();
    } else if (wsEvent.type === 'move_rejected') {
      playGameSound('error');
    }
  }, [wsEvent]);

  // Subscribe to real-time Firestore online match updates (Cross-PC on GitHub Pages)
  useEffect(() => {
    if (
      activeType !== 'online' ||
      onlineTransport !== 'firestore' ||
      !onlineRoomId ||
      !onlineSessionId
    ) {
      return;
    }

    const unsub = subscribeFirestoreMatch(onlineRoomId, onlineSessionId, (snap) => {
      setOnlineMyColor(snap.myColor);
      setOnlinePlayers({
        blanca: { name: snap.players.blanca.name, elo: snap.players.blanca.elo },
        negra: { name: snap.players.negra.name, elo: snap.players.negra.elo },
      });
      setGameState(snap.state);
      setTimers(snap.timers);
      setActiveTimed(snap.timed);
      setActiveIncrement(snap.incrementSecs);

      if (snap.moveCount > prevOnlineMoveCountRef.current) {
        prevOnlineMoveCountRef.current = snap.moveCount;
        if (snap.lastEvent === 'check') playGameSound('jaque');
        else if (snap.lastEvent === 'capture') playGameSound('captura');
        else if (snap.lastEvent === 'move') playGameSound('mover');
      }

      if (snap.status !== 'playing') {
        playGameSound('fin');
        const winnerText =
          snap.winnerColor === 'blanca'
            ? t.winnerWhite
            : snap.winnerColor === 'negra'
              ? t.winnerBlack
              : '';
        if (snap.status === 'checkmate') setGameOverMsg(t.gameoverMate(winnerText));
        else if (snap.status === 'timeout') setGameOverMsg(t.gameoverTimeout(winnerText));
        else if (snap.status === 'resign') setGameOverMsg(t.gameoverResign(winnerText));
        else setGameOverMsg(t.gameoverDraw);

        if (!onlineRecordedRef.current && onRecordOnlineMatch) {
          onlineRecordedRef.current = true;
          const outcome = !snap.winnerColor
            ? 'draw'
            : snap.winnerColor === snap.myColor
              ? 'win'
              : 'loss';
          onRecordOnlineMatch(outcome);
        }
      }
    });

    return () => unsub();
  }, [activeType, onlineTransport, onlineRoomId, onlineSessionId]);

  // Local countdown display & timeout enforcement for timed Firestore online matches
  useEffect(() => {
    if (
      activeType !== 'online' ||
      onlineTransport !== 'firestore' ||
      !activeTimed ||
      gameState.status !== 'playing' ||
      gameOverMsg ||
      !onlineRoomId
    ) {
      return;
    }

    const interval = setInterval(() => {
      setTimers((prev) => {
        const turn = gameState.currentPlayer;
        const nextVal = prev[turn] - 1;
        if (nextVal <= 0) {
          const nextTimers = { ...prev, [turn]: 0 };
          finishFirestoreMatch({
            matchId: onlineRoomId,
            status: 'timeout',
            winnerColor: oppositeColor(turn),
            blancaRemaining: nextTimers.blanca,
            negraRemaining: nextTimers.negra,
          });
          return nextTimers;
        }
        return { ...prev, [turn]: nextVal };
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [activeType, onlineTransport, activeTimed, gameState.status, gameState.currentPlayer, gameOverMsg, onlineRoomId]);

  // Local & Bot clock countdown
  useEffect(() => {
    if (
      (activeType !== 'local' && activeType !== 'bot') ||
      !activeTimed ||
      paused ||
      gameState.status !== 'playing' ||
      gameOverMsg
    ) {
      return;
    }

    const interval = setInterval(() => {
      setTimers((prev) => {
        const turn = gameState.currentPlayer;
        const nextVal = prev[turn] - 1;
        if (nextVal <= 0) {
          const winner = turn === 'blanca' ? t.winnerBlack : t.winnerWhite;
          setGameOverMsg(t.gameoverTimeout(winner));
          playGameSound('fin');
          if (activeType === 'bot' && !botRecordedRef.current) {
            botRecordedRef.current = true;
            const humanWon = oppositeColor(turn) === preferredColor;
            onRecordBotMatch(humanWon ? 'win' : 'loss', selectedBotLevel);
          }
          return { ...prev, [turn]: 0 };
        }
        return { ...prev, [turn]: nextVal };
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [activeType, activeTimed, paused, gameState.status, gameState.currentPlayer, gameOverMsg]);

  // Bot automated turn execution
  useEffect(() => {
    if (
      activeType !== 'bot' ||
      paused ||
      gameState.status !== 'playing' ||
      gameOverMsg ||
      gameState.currentPlayer === preferredColor
    ) {
      return;
    }

    setBotThinking(true);
    const timer = setTimeout(() => {
      const botMove = chooseBotMove(gameState, selectedBotLevel);
      if (botMove) {
        const res = applyMove(
          gameState,
          botMove.fromRow,
          botMove.fromCol,
          botMove.toRow,
          botMove.toCol
        );
        if (res.valid) {
          setGameState(res.nextState);
          if (activeTimed) {
            const mover = oppositeColor(res.nextState.currentPlayer);
            setTimers((prev) => ({ ...prev, [mover]: prev[mover] + activeIncrement }));
          }
          if (res.isCheck) playGameSound('jaque');
          else if (res.wasCapture) playGameSound('captura');
          else playGameSound('mover');

          if (res.nextState.status === 'checkmate') {
            const winner = res.nextState.winner === 'blanca' ? t.winnerWhite : t.winnerBlack;
            setGameOverMsg(t.gameoverMate(winner));
            playGameSound('fin');
            if (!botRecordedRef.current) {
              botRecordedRef.current = true;
              onRecordBotMatch(
                res.nextState.winner === preferredColor ? 'win' : 'loss',
                selectedBotLevel
              );
            }
          } else if (res.nextState.status === 'stalemate') {
            setGameOverMsg(t.gameoverDraw);
            playGameSound('fin');
            if (!botRecordedRef.current) {
              botRecordedRef.current = true;
              onRecordBotMatch('draw', selectedBotLevel);
            }
          }
        }
      }
      setBotThinking(false);
    }, 480);

    return () => clearTimeout(timer);
  }, [activeType, paused, gameState, preferredColor, selectedBotLevel, gameOverMsg]);

  const startLocalMatch = () => {
    playGameSound('empezar');
    setActiveType('local');
    setGameState(createInitialGameState());
    setActiveTimed(timedMode);
    setActiveIncrement(incrementSecs);
    setTimers({ blanca: timePerPlayer, negra: timePerPlayer });
    setPaused(false);
    setGameOverMsg(null);
  };

  const startBotMatch = (lvlOverride?: BotLevel) => {
    const lvl = lvlOverride ?? selectedBotLevel;
    setSelectedBotLevel(lvl);
    botRecordedRef.current = false;
    playGameSound('empezar');
    setOnlinePhase('idle');
    setActiveType('bot');
    setGameState(createInitialGameState());
    setActiveTimed(timedMode);
    setActiveIncrement(incrementSecs);
    setTimers({ blanca: timePerPlayer, negra: timePerPlayer });
    setPaused(false);
    setGameOverMsg(null);
  };

  const startOnlineSearch = () => {
    setOnlineError('');
    if (firebaseVerified) {
      cancelFirestoreQueueRef.current?.().catch(() => undefined);
      setOnlineTransport('firestore');
      setOnlinePhase('searching');
      onlineRecordedRef.current = false;
      prevOnlineMoveCountRef.current = 0;

      const cancelFn = enterFirestoreMatchmaking({
        username: playerName,
        elo: playerElo,
        timed: timedMode,
        timeSeconds: timedMode ? timePerPlayer : 0,
        incrementSecs: timedMode ? incrementSecs : 0,
        onWaiting: () => {
          setOnlineError('');
          setOnlinePhase('searching');
        },
        onNoPlayersYet: () => setOnlinePhase('no_players'),
        onError: (err) => {
          console.error('Online matchmaking error:', err);
          setOnlinePhase('idle');
          setOnlineError(
            lang === 'es'
              ? 'No se pudo conectar con la sala online. Cierra sesión, vuelve a entrar e inténtalo de nuevo.'
              : 'Could not connect to the online room. Sign out, sign in again, and retry.'
          );
        },
        onMatched: ({ matchId, myColor, mySessionId }) => {
          cancelFirestoreQueueRef.current = null;
          setOnlineError('');
          setOnlineTransport('firestore');
          setOnlineSessionId(mySessionId);
          setOnlineRoomId(matchId);
          setOnlineMyColor(myColor);
          setOnlinePhase('playing');
          setActiveType('online');
          setGameState(createInitialGameState());
          setActiveTimed(timedMode);
          setActiveIncrement(timedMode ? incrementSecs : 0);
          setTimers({
            blanca: timedMode ? timePerPlayer : 0,
            negra: timedMode ? timePerPlayer : 0,
          });
          setPaused(false);
          setGameOverMsg(null);
          playGameSound('empezar');
        },
      });
      cancelFirestoreQueueRef.current = cancelFn;
      return;
    }

    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      setOnlineTransport('ws');
      setOnlinePhase('searching');
      ws.send(
        JSON.stringify({
          type: 'find_match',
          timeSeconds: timedMode ? timePerPlayer : 0,
          incrementSecs: timedMode ? incrementSecs : 0,
        })
      );
      return;
    }

    setOnlinePhase('no_players');
  };

  const cancelOnlineSearch = () => {
    setOnlineError('');
    const ws = wsRef.current;
    if (onlineTransport === 'ws' && ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'cancel_queue' }));
    }
    if (cancelFirestoreQueueRef.current) {
      cancelFirestoreQueueRef.current().catch(() => undefined);
      cancelFirestoreQueueRef.current = null;
    }
    setOnlinePhase('idle');
  };

  const handleBoardMove = (fromRow: number, fromCol: number, toRow: number, toCol: number) => {
    if (gameOverMsg || paused) return;

    if (activeType === 'online') {
      if (gameState.currentPlayer !== onlineMyColor) return;
      const checkLocal = applyMove(gameState, fromRow, fromCol, toRow, toCol);
      if (!checkLocal.valid) {
        playGameSound('error');
        setIllegalSq({ row: fromRow, col: fromCol });
        setTimeout(() => setIllegalSq(null), 600);
        return;
      }

      if (onlineTransport === 'firestore' && onlineRoomId) {
        const prevState = gameState;
        const prevTimers = timers;
        const moverColor = gameState.currentPlayer;
        const nextTimers = { ...timers };
        if (activeTimed) {
          nextTimers[moverColor] = Math.min(7200, nextTimers[moverColor] + activeIncrement);
        }
        const moveIndex = gameState.history.length;
        prevOnlineMoveCountRef.current = Math.max(prevOnlineMoveCountRef.current, moveIndex + 1);
        setGameState(checkLocal.nextState);
        setTimers(nextTimers);
        if (checkLocal.isCheck) playGameSound('jaque');
        else if (checkLocal.wasCapture) playGameSound('captura');
        else playGameSound('mover');

        submitFirestoreMove({
          matchId: onlineRoomId,
          moveIndex,
          color: moverColor,
          fromRow,
          fromCol,
          toRow,
          toCol,
          nextTurn: checkLocal.nextState.currentPlayer,
          nextStatus: checkLocal.nextState.status,
          winnerColor: checkLocal.nextState.winner,
          blancaRemaining: nextTimers.blanca,
          negraRemaining: nextTimers.negra,
        }).then((ok) => {
          if (!ok) {
            prevOnlineMoveCountRef.current = moveIndex;
            setGameState(prevState);
            setTimers(prevTimers);
            playGameSound('error');
            setOnlineError(
              lang === 'es'
                ? 'No se pudo enviar la jugada. Inténtalo de nuevo.'
                : 'Could not send move. Please try again.'
            );
          }
        });
        return;
      }

      wsRef.current?.send(
        JSON.stringify({ type: 'make_move', fromRow, fromCol, toRow, toCol })
      );
      return;
    }

    if (activeType === 'bot' && gameState.currentPlayer !== preferredColor) return;

    const res = applyMove(gameState, fromRow, fromCol, toRow, toCol);
    if (!res.valid) {
      playGameSound('error');
      setIllegalSq({ row: fromRow, col: fromCol });
      setTimeout(() => setIllegalSq(null), 600);
      return;
    }

    setHintMove(null);
    setHintNotice('');
    setGameState(res.nextState);
    if (activeTimed) {
      const mover = oppositeColor(res.nextState.currentPlayer);
      setTimers((prev) => ({ ...prev, [mover]: prev[mover] + activeIncrement }));
    }

    if (res.isCheck) playGameSound('jaque');
    else if (res.wasCapture) playGameSound('captura');
    else playGameSound('mover');

    if (res.nextState.status === 'checkmate') {
      const winner = res.nextState.winner === 'blanca' ? t.winnerWhite : t.winnerBlack;
      setGameOverMsg(t.gameoverMate(winner));
      playGameSound('fin');
      if (activeType === 'bot' && !botRecordedRef.current) {
        botRecordedRef.current = true;
        onRecordBotMatch(
          res.nextState.winner === preferredColor ? 'win' : 'loss',
          selectedBotLevel
        );
      }
    } else if (res.nextState.status === 'stalemate') {
      setGameOverMsg(t.gameoverDraw);
      playGameSound('fin');
      if (activeType === 'bot' && !botRecordedRef.current) {
        botRecordedRef.current = true;
        onRecordBotMatch('draw', selectedBotLevel);
      }
    }
  };

  const handleResign = () => {
    if (gameOverMsg) return;
    if (activeType === 'online') {
      if (onlineTransport === 'firestore' && onlineRoomId) {
        finishFirestoreMatch({
          matchId: onlineRoomId,
          status: 'resign',
          winnerColor: oppositeColor(onlineMyColor),
          blancaRemaining: timers.blanca,
          negraRemaining: timers.negra,
        });
        return;
      }
      wsRef.current?.send(JSON.stringify({ type: 'resign' }));
      return;
    }
    if (activeType === 'bot') {
      const winner = preferredColor === 'blanca' ? t.winnerBlack : t.winnerWhite;
      setGameOverMsg(t.gameoverResign(winner));
      playGameSound('fin');
      if (!botRecordedRef.current) {
        botRecordedRef.current = true;
        onRecordBotMatch('loss', selectedBotLevel);
      }
      return;
    }
    if (activeType === 'local') {
      const winner = gameState.currentPlayer === 'blanca' ? t.winnerBlack : t.winnerWhite;
      setGameOverMsg(t.gameoverResign(winner));
      playGameSound('fin');
    }
  };

  const handleUndo = () => {
    if (activeType === 'online' || gameOverMsg) return;
    if (activeType === 'bot') {
      if (botThinking || gameState.history.length < 2) return;
      setGameState((prev) => undoLastMove(prev, 2));
      return;
    }
    if (activeType === 'local') {
      setGameState((prev) => undoLastMove(prev, 1));
    }
  };

  const handleRequestHint = async () => {
    if (activeType === 'online' || gameOverMsg || botThinking) return;
    if (!isLoggedIn || !onUseHint) {
      setHintNotice(t.guestPromptReward);
      return;
    }
    setHintNotice('');
    const ok = await onUseHint();
    if (!ok) {
      setHintNotice(t.hintNoCredits);
      return;
    }
    const suggested = chooseBotMove(gameState, 5);
    if (suggested) {
      setHintMove({
        fromRow: suggested.fromRow,
        fromCol: suggested.fromCol,
        toRow: suggested.toRow,
        toCol: suggested.toCol,
      });
    }
  };

  const lastMoveMeta =
    gameState.history.length > 0
      ? gameState.history[gameState.history.length - 1].moveMeta
      : null;

  const movePairs = useMemo(() => {
    const pairs: Array<{ num: number; w?: string; b?: string }> = [];
    for (let i = 0; i < gameState.history.length; i += 2) {
      const wMeta = gameState.history[i]?.moveMeta;
      const bMeta = gameState.history[i + 1]?.moveMeta;
      pairs.push({
        num: Math.floor(i / 2) + 1,
        w: wMeta ? formatMoveNotation(wMeta, lang) : undefined,
        b: bMeta ? formatMoveNotation(bMeta, lang) : undefined,
      });
    }
    return pairs;
  }, [gameState.history, lang]);

  // Render active match screen
  if (activeType !== 'none') {
    const flipped =
      activeType === 'online'
        ? onlineMyColor === 'negra'
        : activeType === 'bot'
          ? preferredColor === 'negra'
          : rotateEachTurn && gameState.currentPlayer === 'negra';

    const topColor: PieceColor = flipped ? 'blanca' : 'negra';
    const bottomColor: PieceColor = flipped ? 'negra' : 'blanca';
    const botProfile = BOT_PROFILES.find((b) => b.level === selectedBotLevel)!;

    const getPlayerLabel = (c: PieceColor) => {
      if (activeType === 'online' && onlinePlayers) {
        return onlinePlayers[c].name;
      }
      if (activeType === 'bot') {
        return c === preferredColor
          ? lang === 'es'
            ? 'Tú'
            : 'You'
          : botProfile.name[lang];
      }
      return c === 'blanca' ? t.winnerWhite : t.winnerBlack;
    };

    const allowedColor: PieceColor | 'both' | 'none' = gameOverMsg || paused
      ? 'none'
      : activeType === 'online'
        ? onlineMyColor
        : activeType === 'bot'
          ? preferredColor
          : 'both';

    return (
      <div className="max-w-6xl mx-auto">
        <div className="grid grid-cols-1 lg:grid-cols-[auto_320px] gap-6 items-start justify-center">
          {/* Board + Player Bars */}
          <div className="flex flex-col items-center gap-3 w-full">
            {/* Top player bar */}
            <div className="w-full max-w-[460px] flex items-center justify-between px-4 py-2.5 rounded-xl bg-[#1b1915] border border-white/10">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className={`w-3 h-3 rounded-sm border border-white/30 shrink-0 ${
                    topColor === 'blanca' ? 'bg-[#f5f2eb]' : 'bg-[#191919]'
                  }`}
                />
                <span className="font-semibold text-sm text-[#f5f2eb] truncate">
                  {getPlayerLabel(topColor)}
                </span>
                {activeType === 'bot' && topColor !== preferredColor && botThinking && (
                  <span className="text-xs text-[#d4a843]">{t.botThinking}</span>
                )}
              </div>
              {activeTimed && (
                <span
                  className={`font-mono-num text-base font-bold px-2.5 py-1 rounded-md ${
                    gameState.currentPlayer === topColor && !gameOverMsg
                      ? 'bg-[#f5f2eb] text-[#121212]'
                      : 'bg-[#12110e] text-neutral-300'
                  }`}
                >
                  {formatClock(timers[topColor])}
                </span>
              )}
            </div>

            <SaikumathonBoard
              board={gameState.board}
              currentPlayer={gameState.currentPlayer}
              kingMoved={gameState.kingMoved}
              rookMoved={gameState.rookMoved}
              captured={gameState.captured}
              allowedColor={allowedColor}
              flipped={flipped}
              lastMove={lastMoveMeta}
              illegalSquare={illegalSq}
              hintSquare={hintMove}
              onMove={handleBoardMove}
              sizePx={460}
            />

            {/* Bottom player bar */}
            <div className="w-full max-w-[460px] flex items-center justify-between px-4 py-2.5 rounded-xl bg-[#1b1915] border border-white/10">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className={`w-3 h-3 rounded-sm border border-white/30 shrink-0 ${
                    bottomColor === 'blanca' ? 'bg-[#f5f2eb]' : 'bg-[#191919]'
                  }`}
                />
                <span className="font-semibold text-sm text-[#f5f2eb] truncate">
                  {getPlayerLabel(bottomColor)}
                </span>
              </div>
              {activeTimed && (
                <span
                  className={`font-mono-num text-base font-bold px-2.5 py-1 rounded-md ${
                    gameState.currentPlayer === bottomColor && !gameOverMsg
                      ? 'bg-[#f5f2eb] text-[#121212]'
                      : 'bg-[#12110e] text-neutral-300'
                  }`}
                >
                  {formatClock(timers[bottomColor])}
                </span>
              )}
            </div>
          </div>

          {/* Right HUD & Moves Column */}
          <aside className="bg-[#1b1915] border border-white/10 rounded-xl p-5 space-y-4 w-full">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <p className="text-xs text-neutral-400">
                  {activeType === 'online'
                    ? t.onlineHeading
                    : activeType === 'bot'
                      ? botProfile.title[lang]
                      : t.localHeading}
                </p>
                <p className="font-semibold text-[#f5f2eb] text-base mt-0.5">
                  {gameState.currentPlayer === 'blanca' ? t.whiteTurn : t.blackTurn}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (activeType === 'online' && !gameOverMsg) {
                    if (onlineTransport === 'firestore' && onlineRoomId) {
                      finishFirestoreMatch({
                        matchId: onlineRoomId,
                        status: 'resign',
                        winnerColor: oppositeColor(onlineMyColor),
                        blancaRemaining: timers.blanca,
                        negraRemaining: timers.negra,
                      });
                    } else {
                      wsRef.current?.send(JSON.stringify({ type: 'resign' }));
                    }
                  }
                  setActiveType('none');
                  setOnlinePhase('idle');
                  setOnlineRoomId(null);
                  setGameOverMsg(null);
                }}
                className="px-3 py-1.5 rounded-lg bg-[#25221b] hover:bg-white/10 border border-white/10 text-xs text-neutral-300 whitespace-nowrap"
              >
                {t.backToLobby}
              </button>
            </div>

            {gameOverMsg && (
              <div className="p-4 rounded-xl bg-[#3d3a28] border border-[#d4a843] space-y-3">
                <div className="flex items-center gap-2 text-[#f5f2eb] font-semibold">
                  <Trophy className="w-5 h-5 text-[#d4a843] shrink-0" />
                  <span>{gameOverMsg}</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setShowReview(true)}
                    className="flex-1 px-3 py-2 rounded-lg bg-[#1b1915] hover:bg-black/40 text-xs font-semibold text-[#f5f2eb] border border-white/15 whitespace-nowrap"
                  >
                    {t.reviewGame}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (activeType === 'bot') startBotMatch();
                      else if (activeType === 'local') startLocalMatch();
                      else {
                        setActiveType('none');
                        setOnlinePhase('idle');
                      }
                    }}
                    className="flex-1 px-3 py-2 rounded-lg bg-[#d4a843] hover:bg-[#e0b653] text-xs font-semibold text-[#121212] whitespace-nowrap"
                  >
                    {t.newGame}
                  </button>
                </div>
              </div>
            )}

            {/* Move history list */}
            <div className="bg-[#12110e] border border-white/10 rounded-lg p-3 h-56 overflow-y-auto">
              {movePairs.length === 0 ? (
                <p className="text-xs text-neutral-500 text-center py-16">
                  {TRANSLATIONS[lang].info.welcomeText}
                </p>
              ) : (
                <div className="space-y-1">
                  {movePairs.map((pair) => (
                    <div
                      key={pair.num}
                      className="grid grid-cols-[26px_1fr_1fr] gap-2 text-xs font-mono-num"
                    >
                      <span className="text-neutral-500 text-right">{pair.num}.</span>
                      <span className="text-neutral-200 truncate">{pair.w || ''}</span>
                      <span className="text-neutral-400 truncate">{pair.b || ''}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Action controls */}
            <div className="grid grid-cols-2 gap-2">
              {activeType !== 'online' && (
                <>
                  <button
                    type="button"
                    onClick={handleUndo}
                    disabled={gameState.history.length === 0 || Boolean(gameOverMsg)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#25221b] hover:bg-white/10 border border-white/10 text-xs font-medium disabled:opacity-35"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                    <span>{t.undo}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleRequestHint}
                    disabled={Boolean(gameOverMsg) || botThinking}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#25221b] hover:bg-white/10 border border-[#d4a843]/35 text-xs font-medium text-[#d4a843] disabled:opacity-35"
                  >
                    <Lightbulb className="w-3.5 h-3.5" />
                    <span>
                      {t.hintBtn} ({hintCredits})
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaused((p) => !p)}
                    disabled={!activeTimed || Boolean(gameOverMsg)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#25221b] hover:bg-white/10 border border-white/10 text-xs font-medium disabled:opacity-35"
                  >
                    {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                    <span>{paused ? t.resume : t.pause}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditSelectedTime(timePerPlayer);
                      setEditInc(activeIncrement);
                      setEditError('');
                      setShowEditTime(true);
                    }}
                    disabled={Boolean(gameOverMsg)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#25221b] hover:bg-white/10 border border-white/10 text-xs font-medium disabled:opacity-35"
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>{activeTimed ? t.editTime : t.setTime}</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={handleResign}
                disabled={Boolean(gameOverMsg)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-red-950/60 hover:bg-red-900/60 border border-red-500/30 text-xs font-medium text-red-200 disabled:opacity-35"
              >
                <Flag className="w-3.5 h-3.5" />
                <span>{t.resign}</span>
              </button>

              {hintNotice && (
                <p className="col-span-2 text-xs text-amber-300 bg-amber-950/40 border border-amber-500/30 rounded-lg px-3 py-2">
                  {hintNotice}
                </p>
              )}

              {gameState.history.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowReview(true)}
                  className="col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#3d3a28] hover:bg-[#4e4a33] border border-white/15 text-xs font-medium text-[#f5f2eb]"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{t.reviewGame}</span>
                </button>
              )}
            </div>
          </aside>
        </div>

        {/* Classic Edit Time Modal */}
        {showEditTime && (
          <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
            <div className="bg-[#1b1915] border border-white/10 rounded-xl max-w-md w-full p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold tracking-tight text-xl text-[#f5f2eb]">
                  {activeTimed ? t.editTime : t.setTime}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowEditTime(false)}
                  aria-label="Cerrar"
                  className="p-1.5 rounded-lg hover:bg-white/10"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {TIME_PRESETS.map((p) => (
                  <button
                    key={p.secs}
                    type="button"
                    onClick={() => {
                      setEditSelectedTime(p.secs);
                      setEditCustomMin('');
                    }}
                    className={`py-2 rounded-lg text-sm font-mono-num border ${
                      editSelectedTime === p.secs && !editCustomMin
                        ? 'bg-[#3d3a28] border-[#d4a843] text-[#f5f2eb]'
                        : 'bg-[#25221b] border-white/10 text-neutral-300'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-3 text-sm">
                <span className="text-neutral-300">{t.customLabel}</span>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={editCustomMin}
                  onChange={(e) => {
                    const v = Math.min(60, Math.max(1, parseInt(e.target.value, 10) || 0));
                    setEditCustomMin(e.target.value);
                    if (v > 0) setEditSelectedTime(v * 60);
                  }}
                  className="w-20 px-2.5 py-1.5 rounded bg-[#12110e] border border-white/15 font-mono-num text-sm"
                />
                <span className="text-neutral-400">min</span>
              </div>

              <div>
                <div className="flex justify-between text-xs text-neutral-300 mb-1">
                  <span>{t.incremento}</span>
                  <span className="font-mono-num">{editInc}s</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={15}
                  value={editInc}
                  onChange={(e) => setEditInc(Number(e.target.value))}
                  className="w-full accent-[#d4a843]"
                />
              </div>

              {editError && <p className="text-xs text-red-400">{editError}</p>}

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTimed(true);
                    setActiveIncrement(editInc);
                    setTimers({ blanca: editSelectedTime, negra: editSelectedTime });
                    setShowEditTime(false);
                  }}
                  className="flex-1 py-2 rounded-lg bg-[#d4a843] text-[#121212] font-semibold text-sm"
                >
                  {t.apply}
                </button>
                {activeTimed && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTimed(false);
                      setShowEditTime(false);
                    }}
                    className="py-2 px-3 rounded-lg bg-[#25221b] border border-white/15 text-xs text-neutral-300"
                  >
                    {t.removeTime}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {showReview && (
          <ReviewModal gameState={gameState} lang={lang} onClose={() => setShowReview(false)} />
        )}
      </div>
    );
  }

  // Lobby / Mode Setup View
  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center gap-2 p-1.5 bg-[#1b1915] border border-white/10 rounded-xl w-fit">
        <button
          type="button"
          onClick={() => onChangeModeTab('online')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold whitespace-nowrap transition-colors ${
            modeTab === 'online'
              ? 'bg-[#3d3a28] text-[#f5f2eb]'
              : 'text-neutral-400 hover:text-neutral-200'
          }`}
        >
          <Wifi className="w-4 h-4 text-[#d4a843]" />
          <span>{TRANSLATIONS[lang].nav.online}</span>
        </button>
        <button
          type="button"
          onClick={() => onChangeModeTab('bots')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold whitespace-nowrap transition-colors ${
            modeTab === 'bots'
              ? 'bg-[#3d3a28] text-[#f5f2eb]'
              : 'text-neutral-400 hover:text-neutral-200'
          }`}
        >
          <Bot className="w-4 h-4 text-[#d4a843]" />
          <span>{TRANSLATIONS[lang].nav.bots}</span>
        </button>
        <button
          type="button"
          onClick={() => onChangeModeTab('local')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold whitespace-nowrap transition-colors ${
            modeTab === 'local'
              ? 'bg-[#3d3a28] text-[#f5f2eb]'
              : 'text-neutral-400 hover:text-neutral-200'
          }`}
        >
          <Users className="w-4 h-4 text-[#d4a843]" />
          <span>{TRANSLATIONS[lang].nav.local}</span>
        </button>
      </div>

      {/* Shared Time Control Configurator */}
      <div className="bg-[#1b1915] border border-white/10 rounded-xl p-6 grid grid-cols-1 lg:grid-cols-[1.15fr_0.85fr] gap-8 items-start">
        <div className="space-y-5">
          {modeTab === 'online' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h1 className="font-display font-bold tracking-tight text-2xl sm:text-3xl text-[#f5f2eb]">
                  {t.onlineHeading}
                </h1>
                <span className="text-xs font-mono-num text-neutral-400">
                  {onlineCount} {TRANSLATIONS[lang].hub.onlinePlayersLabel} · {queueCount}{' '}
                  {TRANSLATIONS[lang].hub.queueLabel}
                </span>
              </div>

              {!firebaseVerified && (
                <div className="p-5 rounded-xl bg-[#25221b] border border-[#d4a843]/40 space-y-3">
                  <div>
                    <h2 className="font-semibold text-base text-[#d4a843]">
                      {t.onlineAuthNeededTitle}
                    </h2>
                    <p className="text-sm text-neutral-300 mt-1 leading-relaxed">
                      {t.onlineAuthNeededDesc}
                    </p>
                  </div>
                  {onQuickGoogleSignIn && (
                    <button
                      type="button"
                      disabled={connectingGoogle}
                      onClick={async () => {
                        setConnectingGoogle(true);
                        await onQuickGoogleSignIn().finally(() => setConnectingGoogle(false));
                      }}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#d4a843] hover:bg-[#e0b653] text-[#121212] font-bold text-sm transition-colors disabled:opacity-60"
                    >
                      <Wifi className="w-4 h-4" />
                      <span>{t.onlineConnectGoogleBtn}</span>
                    </button>
                  )}
                </div>
              )}

              {onlineError && (
                <div className="p-3.5 rounded-xl bg-red-950/40 border border-red-500/40 text-xs text-red-200">
                  {onlineError}
                </div>
              )}

              {firebaseVerified && (
                <>
                  {onlinePhase === 'idle' && (
                    <button
                      type="button"
                      onClick={startOnlineSearch}
                      className="inline-flex items-center gap-2.5 px-6 py-3 rounded-xl bg-[#d4a843] hover:bg-[#e0b653] text-[#121212] font-bold text-sm transition-colors"
                    >
                      <Search className="w-4 h-4" />
                      <span>{t.findOnlineBtn}</span>
                    </button>
                  )}

                  {onlinePhase === 'searching' && (
                    <div className="p-5 rounded-xl bg-[#25221b] border border-[#d4a843]/40 space-y-3">
                      <p className="text-sm font-medium text-[#f5f2eb]">{t.searchingMsg}</p>
                      <button
                        type="button"
                        onClick={cancelOnlineSearch}
                        className="px-4 py-2 rounded-lg bg-[#1b1915] hover:bg-white/10 border border-white/15 text-xs font-semibold text-neutral-200"
                      >
                        {t.cancelSearchBtn}
                      </button>
                    </div>
                  )}

                  {onlinePhase === 'no_players' && (
                    <div
                      data-testid="no-players-online-banner"
                      className="p-5 rounded-xl bg-[#25221b] border border-amber-500/45 space-y-4"
                    >
                      <div>
                        <h2 className="font-semibold text-base text-amber-300">
                          {t.noPlayersOnlineTitle}
                        </h2>
                        <p className="text-sm text-neutral-300 mt-1 leading-relaxed">
                          {t.noPlayersOnlineDesc}
                        </p>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {BOT_PROFILES.map((bot) => (
                          <button
                            key={bot.level}
                            type="button"
                            onClick={() => {
                              cancelOnlineSearch();
                              onChangeModeTab('bots');
                              startBotMatch(bot.level);
                            }}
                            className="flex items-center gap-3 p-3 rounded-lg bg-[#1b1915] hover:bg-[#3d3a28] border border-white/10 text-left transition-colors"
                          >
                            <img
                              src={`./assets/negra-${bot.avatarPiece}.png`}
                              alt={bot.name[lang]}
                              className="w-9 h-9 object-contain shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-[#f5f2eb] truncate">
                                {bot.name[lang]}
                              </p>
                              <p className="text-xs text-neutral-400 font-mono-num">
                                {bot.title[lang]}
                              </p>
                            </div>
                          </button>
                        ))}
                      </div>

                      <div className="flex flex-wrap gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            cancelOnlineSearch();
                            onChangeModeTab('bots');
                          }}
                          className="px-4 py-2 rounded-lg bg-[#d4a843] text-[#121212] text-xs font-bold"
                        >
                          {t.playBotInstead}
                        </button>
                        <button
                          type="button"
                          onClick={cancelOnlineSearch}
                          className="px-4 py-2 rounded-lg bg-[#1b1915] border border-white/15 text-xs text-neutral-300"
                        >
                          {t.cancelSearchBtn}
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {modeTab === 'bots' && (
            <div className="space-y-4">
              <h1 className="font-display font-bold tracking-tight text-2xl sm:text-3xl text-[#f5f2eb]">
                {t.botsHeading}
              </h1>
              <div className="space-y-2.5">
                {BOT_PROFILES.map((bot) => {
                  const selected = selectedBotLevel === bot.level;
                  return (
                    <button
                      key={bot.level}
                      type="button"
                      onClick={() => setSelectedBotLevel(bot.level)}
                      className={`w-full flex items-center gap-4 p-3.5 rounded-xl border text-left transition-colors ${
                        selected
                          ? 'bg-[#3d3a28] border-[#d4a843]'
                          : 'bg-[#25221b] hover:bg-white/5 border-white/10'
                      }`}
                    >
                      <img
                        src={`./assets/negra-${bot.avatarPiece}.png`}
                        alt={bot.name[lang]}
                        className="w-11 h-11 object-contain shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#f5f2eb] text-sm sm:text-base">
                            {bot.name[lang]}
                          </span>
                          <span className="font-mono-num text-xs text-[#d4a843] shrink-0">
                            {t.levelPrefix} {bot.level}
                          </span>
                        </div>
                        <p className="text-xs text-neutral-400">{bot.title[lang]}</p>
                        <p className="text-xs text-neutral-300 mt-1">{bot.description[lang]}</p>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setPreferredColor('blanca')}
                  className={`px-4 py-2 rounded-lg text-xs font-semibold border ${
                    preferredColor === 'blanca'
                      ? 'bg-[#f5f2eb] text-[#121212] border-[#f5f2eb]'
                      : 'bg-[#25221b] text-neutral-300 border-white/10'
                  }`}
                >
                  {t.playAsWhite}
                </button>
                <button
                  type="button"
                  onClick={() => setPreferredColor('negra')}
                  className={`px-4 py-2 rounded-lg text-xs font-semibold border ${
                    preferredColor === 'negra'
                      ? 'bg-[#12110e] text-[#f5f2eb] border-[#d4a843]'
                      : 'bg-[#25221b] text-neutral-300 border-white/10'
                  }`}
                >
                  {t.playAsBlack}
                </button>
              </div>

              <button
                type="button"
                onClick={() => startBotMatch()}
                className="px-6 py-3 rounded-xl bg-[#d4a843] hover:bg-[#e0b653] text-[#121212] font-bold text-sm transition-colors"
              >
                {t.empezar}
              </button>
            </div>
          )}

          {modeTab === 'local' && (
            <div className="space-y-4">
              <h1 className="font-display font-bold tracking-tight text-2xl sm:text-3xl text-[#f5f2eb]">
                {t.localHeading}
              </h1>
              <p className="text-sm text-neutral-300">{TRANSLATIONS[lang].info.welcomeText}</p>
              <label className="inline-flex items-center gap-2.5 text-sm text-neutral-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rotateEachTurn}
                  onChange={(e) => setRotateEachTurn(e.target.checked)}
                  className="accent-[#d4a843] w-4 h-4"
                />
                <span>{t.girarTablero}</span>
              </label>
              <div>
                <button
                  type="button"
                  onClick={startLocalMatch}
                  className="px-6 py-3 rounded-xl bg-[#d4a843] hover:bg-[#e0b653] text-[#121212] font-bold text-sm transition-colors"
                >
                  {t.empezar}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right: Classic Saikumathon Time Control Panel */}
        <div className="p-5 rounded-xl bg-[#25221b] border border-white/10 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#f5f2eb]">
            <SlidersHorizontal className="w-4 h-4 text-[#d4a843]" />
            <span>{t.timeLabel}</span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setTimedMode(false)}
              className={`py-2 px-3 rounded-lg text-xs font-semibold border ${
                !timedMode
                  ? 'bg-[#3d3a28] border-[#d4a843] text-[#f5f2eb]'
                  : 'bg-[#1b1915] border-white/10 text-neutral-400'
              }`}
            >
              {t.sinTiempo}
            </button>
            <button
              type="button"
              onClick={() => setTimedMode(true)}
              className={`py-2 px-3 rounded-lg text-xs font-semibold border ${
                timedMode
                  ? 'bg-[#3d3a28] border-[#d4a843] text-[#f5f2eb]'
                  : 'bg-[#1b1915] border-white/10 text-neutral-400'
              }`}
            >
              {t.conTiempo}
            </button>
          </div>

          <div className={timedMode ? 'space-y-4' : 'space-y-4 opacity-40 pointer-events-none'}>
            <div className="grid grid-cols-3 gap-2">
              {TIME_PRESETS.map((p) => (
                <button
                  key={p.secs}
                  type="button"
                  onClick={() => {
                    setTimePerPlayer(p.secs);
                    setCustomMinutes('');
                  }}
                  className={`py-2 rounded-lg text-sm font-mono-num border ${
                    timePerPlayer === p.secs && !customMinutes
                      ? 'bg-[#3d3a28] border-[#d4a843] text-[#f5f2eb]'
                      : 'bg-[#1b1915] border-white/10 text-neutral-300'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className="text-neutral-300">{t.tiempoPersonalizado}</span>
              <input
                type="number"
                min={1}
                max={60}
                value={customMinutes}
                placeholder="—"
                onChange={(e) => {
                  const v = Math.min(60, Math.max(1, parseInt(e.target.value, 10) || 0));
                  setCustomMinutes(e.target.value);
                  if (v > 0) setTimePerPlayer(v * 60);
                }}
                className="w-16 px-2 py-1 rounded bg-[#12110e] border border-white/15 font-mono-num text-sm"
              />
              <span className="text-neutral-400">min</span>
            </div>

            <div>
              <div className="flex justify-between text-xs text-neutral-300 mb-1">
                <span>{t.incremento}</span>
                <span className="font-mono-num">{incrementSecs}s</span>
              </div>
              <input
                type="range"
                min={0}
                max={15}
                value={incrementSecs}
                onChange={(e) => setIncrementSecs(Number(e.target.value))}
                className="w-full accent-[#d4a843]"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
