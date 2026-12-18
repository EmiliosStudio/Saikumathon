import React, { useState } from 'react';
import { KeyRound, Lock, Mail, User, X } from 'lucide-react';
import {
  auth,
  createUserWithEmailAndPassword,
  googleProvider,
  loadUserProfileFromFirestore,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  syncVerifiedUserToFirestore,
} from '../firebase.ts';
import { TRANSLATIONS } from '../i18n/translations.ts';
import type { Lang } from '../i18n/translations.ts';
import { loadStaticUser, parseJsonSafe, saveStaticUser } from '../utils/api.ts';

export interface UserProfile {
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
  firebaseUid?: string | null;
}

interface AuthModalProps {
  lang: Lang;
  initialMode?: 'login' | 'register' | 'forgot';
  onClose: () => void;
  onAuthenticated: (user: UserProfile, token: string) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  lang,
  initialMode = 'login',
  onClose,
  onAuthenticated,
}) => {
  const t = TRANSLATIONS[lang].auth;
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>(initialMode);
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Forgot password state
  const [identifier, setIdentifier] = useState('');
  const [deliveryPref, setDeliveryPref] = useState<'email' | 'web_code'>('email');
  const [resetStage, setResetStage] = useState<'request' | 'confirm'>('request');
  const [issuedCode, setIssuedCode] = useState<string | null>(null);
  const [deliveryType, setDeliveryType] = useState<'email' | 'web_code' | null>(null);
  const [resetCodeInput, setResetCodeInput] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  const makeFallbackProfile = (
    uid: string,
    rawName: string,
    userEmail: string | null,
    avatar?: string | null
  ): UserProfile => {
    const clean = rawName
      .trim()
      .replace(/[^a-zA-Z0-9_.\-]/g, '_')
      .slice(0, 20);
    const safeName = clean.length >= 3 ? clean : `Player_${uid.slice(0, 6)}`;
    return {
      id: uid,
      username: safeName,
      email: userEmail,
      avatarUrl: avatar || './assets/blanca-perro.png',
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
      firebaseUid: uid,
    };
  };

  const syncFirebaseTokenToServer = async (
    idToken: string,
    preferredUsername?: string,
    firebaseUser?: { uid: string; email: string | null; displayName: string | null; photoURL: string | null }
  ) => {
    try {
      const res = await fetch('/api/auth/firebase-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({ idToken, preferredUsername }),
      });
      const data = await parseJsonSafe<{ user: UserProfile; token: string; error?: string }>(res);
      if (data) {
        if (!res.ok) {
          throw new Error(data.error || 'Error al sincronizar con Firebase');
        }
        await syncVerifiedUserToFirestore(data.user).catch(() => undefined);
        return { user: data.user, token: data.token };
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('sincronizar')) {
        throw err;
      }
    }

    // Static hosting fallback (GitHub Pages without Node API): use Firestore + local persistence
    const uid = firebaseUser?.uid || auth.currentUser?.uid || `fb_${Date.now()}`;
    const existingCloud = await loadUserProfileFromFirestore(uid);
    const existingLocal = loadStaticUser();
    const profile =
      existingCloud ||
      (existingLocal && existingLocal.id === uid ? existingLocal : null) ||
      makeFallbackProfile(
        uid,
        preferredUsername || firebaseUser?.displayName || firebaseUser?.email?.split('@')[0] || 'Player',
        firebaseUser?.email ?? auth.currentUser?.email ?? null,
        firebaseUser?.photoURL || null
      );
    await syncVerifiedUserToFirestore(profile).catch(() => undefined);
    saveStaticUser(profile);
    return { user: profile, token: idToken };
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg('');
    setLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const idToken = await cred.user.getIdToken();
      const synced = await syncFirebaseTokenToServer(idToken, cred.user.displayName || undefined, {
        uid: cred.user.uid,
        email: cred.user.email,
        displayName: cred.user.displayName,
        photoURL: cred.user.photoURL,
      });
      onAuthenticated(synced.user, synced.token);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('popup-closed-by-user')) {
        setErrorMsg('');
      } else {
        setErrorMsg('No se pudo completar el inicio con Google en Firebase.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({ username, password }),
      }).catch(() => null);
      const data = res ? await parseJsonSafe<{ user: UserProfile; token: string; error?: string }>(res) : null;

      if (res && res.ok && data) {
        const loginEmail = data.user?.email || (username.includes('@') ? username.trim() : '');
        if (loginEmail) {
          await signInWithEmailAndPassword(auth, loginEmail, password).catch(() => undefined);
          await syncVerifiedUserToFirestore(data.user).catch(() => undefined);
        }
        onAuthenticated(data.user, data.token);
        onClose();
        return;
      }

      // Firebase Email/Password fallback (works on static GitHub Pages too)
      if (username.includes('@')) {
        try {
          const cred = await signInWithEmailAndPassword(auth, username.trim(), password);
          const idToken = await cred.user.getIdToken();
          const synced = await syncFirebaseTokenToServer(idToken, undefined, {
            uid: cred.user.uid,
            email: cred.user.email,
            displayName: cred.user.displayName,
            photoURL: cred.user.photoURL,
          });
          onAuthenticated(synced.user, synced.token);
          onClose();
          return;
        } catch {
          // Continue to local/error fallback
        }
      }

      if (!data) {
        const localSaved = loadStaticUser();
        if (
          localSaved &&
          (localSaved.username.toLowerCase() === username.trim().toLowerCase() ||
            localSaved.email?.toLowerCase() === username.trim().toLowerCase())
        ) {
          onAuthenticated(localSaved, '');
          onClose();
          return;
        }
      }

      setErrorMsg(data?.error || 'Usuario o contraseña incorrectos.');
    } catch {
      setErrorMsg('No se pudo conectar con el servidor.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setLoading(true);
    try {
      let firebaseUid: string | null = null;
      let firebaseToken = '';
      const cleanEmail = email.trim();
      if (cleanEmail) {
        try {
          const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
          firebaseUid = cred.user.uid;
          firebaseToken = await cred.user.getIdToken();
          await sendEmailVerification(cred.user).catch(() => undefined);
        } catch {
          // If Firebase Email/Password isn't enabled in Firebase Console yet, fallback continues
        }
      }

      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({ username, password, email: cleanEmail, firebaseUid }),
      }).catch(() => null);
      const data = res ? await parseJsonSafe<{ user: UserProfile; token: string; error?: string }>(res) : null;

      if (data) {
        if (!res?.ok) {
          setErrorMsg(data.error || 'Error al crear cuenta');
        } else {
          onAuthenticated(data.user, data.token);
          onClose();
        }
      } else {
        // Static GitHub Pages fallback
        const localProfile = makeFallbackProfile(
          firebaseUid || `local_${Date.now()}`,
          username,
          cleanEmail || null
        );
        saveStaticUser(localProfile);
        onAuthenticated(localProfile, firebaseToken);
        onClose();
      }
    } catch {
      setErrorMsg('No se pudo conectar con el servidor.');
    } finally {
      setLoading(false);
    }
  };

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/forgot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({ identifier, deliveryPreference: deliveryPref }),
      }).catch(() => null);
      const data = res
        ? await parseJsonSafe<{
            error?: string;
            delivery?: 'email' | 'web_code';
            recoveryCode?: string;
            maskedEmail?: string;
            username?: string;
          }>(res)
        : null;

      if (data) {
        if (!res?.ok) {
          setErrorMsg(data.error || 'No se pudo encontrar ese usuario.');
        } else {
          setDeliveryType(data.delivery || null);
          setIssuedCode(data.recoveryCode || null);
          setResetStage('confirm');
          if (data.delivery === 'email') {
            setInfoMsg(`${t.recoveryEmailNotice} ${data.maskedEmail || ''}`);
          } else {
            setInfoMsg(`${t.recoveryWebNotice} ${data.username || ''}:`);
          }
        }
      } else if (identifier.includes('@')) {
        await sendPasswordResetEmail(auth, identifier.trim());
        setDeliveryType('email');
        setResetStage('confirm');
        setInfoMsg(`${t.recoveryEmailNotice} ${identifier.trim()}`);
      } else {
        setErrorMsg('Introduce tu correo electrónico para recuperar mediante Firebase.');
      }
    } catch {
      setErrorMsg('Error al solicitar recuperación.');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({ identifier, code: resetCodeInput, newPassword }),
      }).catch(() => null);
      const data = res ? await parseJsonSafe<{ user: UserProfile; token: string; error?: string }>(res) : null;
      if (!data || !res?.ok) {
        setErrorMsg(data?.error || 'Código inválido');
      } else {
        onAuthenticated(data.user, data.token);
        onClose();
      }
    } catch {
      setErrorMsg('Error al cambiar la contraseña.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
      <div className="bg-[#1b1915] border border-white/10 rounded-xl max-w-md w-full p-6 shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-5">
          <h2 className="font-display font-bold tracking-tight text-xl text-[#f5f2eb]">
            {mode === 'login' ? t.loginTitle : mode === 'register' ? t.registerTitle : t.forgotTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="p-2 rounded-lg text-neutral-300 hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {mode !== 'forgot' && (
          <>
            <div className="grid grid-cols-2 gap-1 p-1 bg-[#12110e] rounded-lg mb-4 border border-white/10">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setErrorMsg('');
                }}
                className={`py-2 text-sm font-medium rounded-md transition-colors ${
                  mode === 'login'
                    ? 'bg-[#3d3a28] text-[#f5f2eb]'
                    : 'text-neutral-400 hover:text-neutral-200'
                }`}
              >
                {t.loginBtn}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setErrorMsg('');
                }}
                className={`py-2 text-sm font-medium rounded-md transition-colors ${
                  mode === 'register'
                    ? 'bg-[#3d3a28] text-[#f5f2eb]'
                    : 'text-neutral-400 hover:text-neutral-200'
                }`}
              >
                {t.registerBtn}
              </button>
            </div>

            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={loading}
              className="w-full mb-4 py-2.5 px-4 rounded-lg bg-[#25221b] hover:bg-white/10 border border-white/15 text-sm font-medium text-[#f5f2eb] flex items-center justify-center gap-2.5 transition-colors disabled:opacity-50"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#EA4335"
                  d="M12 10.2v3.9h5.4c-.2 1.2-1.4 3.6-5.4 3.6-3.2 0-5.9-2.7-5.9-6s2.7-6 5.9-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.1 14.6 2.2 12 2.2 6.6 2.2 2.2 6.6 2.2 12s4.4 9.8 9.8 9.8c5.7 0 9.4-4 9.4-9.6 0-.6-.1-1.1-.2-1.6H12z"
                />
              </svg>
              <span>{t.googleBtn}</span>
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="h-px flex-1 bg-white/10" />
              <span className="text-[11px] text-neutral-400">{t.orDivider}</span>
              <div className="h-px flex-1 bg-white/10" />
            </div>
          </>
        )}

        {errorMsg && (
          <div className="mb-4 px-3 py-2.5 rounded-lg bg-red-950/70 border border-red-500/40 text-red-200 text-sm">
            {errorMsg}
          </div>
        )}

        {mode === 'login' && (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label htmlFor="login-username" className="block text-xs font-medium text-neutral-300 mb-1.5">
                {t.usernameLabel}
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="login-username"
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={t.usernamePlaceholder}
                  className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-[#12110e] border border-white/15 text-sm text-[#f5f2eb] focus:outline-none focus:border-[#d4a843]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="login-password" className="block text-xs font-medium text-neutral-300 mb-1.5">
                {t.passwordLabel}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="login-password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t.passwordPlaceholder}
                  className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-[#12110e] border border-white/15 text-sm text-[#f5f2eb] focus:outline-none focus:border-[#d4a843]"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setMode('forgot');
                  setResetStage('request');
                  setErrorMsg('');
                  setInfoMsg('');
                  setIssuedCode(null);
                }}
                className="text-xs text-[#d4a843] hover:underline"
              >
                {t.forgotLink}
              </button>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-lg bg-[#d4a843] hover:bg-[#e0b653] text-[#121212] font-semibold text-sm transition-colors disabled:opacity-50"
            >
              {t.loginBtn}
            </button>
          </form>
        )}

        {mode === 'register' && (
          <form onSubmit={handleRegister} className="space-y-4">
            <div>
              <label htmlFor="reg-username" className="block text-xs font-medium text-neutral-300 mb-1.5">
                {t.usernameLabel}
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="reg-username"
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={t.usernamePlaceholder}
                  className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-[#12110e] border border-white/15 text-sm text-[#f5f2eb] focus:outline-none focus:border-[#d4a843]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="reg-email" className="block text-xs font-medium text-neutral-300 mb-1.5">
                {t.emailLabel}
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="reg-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={t.emailPlaceholder}
                  className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-[#12110e] border border-white/15 text-sm text-[#f5f2eb] focus:outline-none focus:border-[#d4a843]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="reg-password" className="block text-xs font-medium text-neutral-300 mb-1.5">
                {t.passwordLabel}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="reg-password"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t.passwordPlaceholder}
                  className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-[#12110e] border border-white/15 text-sm text-[#f5f2eb] focus:outline-none focus:border-[#d4a843]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-lg bg-[#d4a843] hover:bg-[#e0b653] text-[#121212] font-semibold text-sm transition-colors disabled:opacity-50"
            >
              {t.registerBtn}
            </button>
          </form>
        )}

        {mode === 'forgot' && (
          <div className="space-y-4">
            {resetStage === 'request' ? (
              <form onSubmit={handleRequestReset} className="space-y-4">
                <div>
                  <label htmlFor="forgot-id" className="block text-xs font-medium text-neutral-300 mb-1.5">
                    {t.identifierLabel}
                  </label>
                  <input
                    id="forgot-id"
                    type="text"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder={t.identifierPlaceholder}
                    className="w-full px-3 py-2.5 rounded-lg bg-[#12110e] border border-white/15 text-sm text-[#f5f2eb] focus:outline-none focus:border-[#d4a843]"
                  />
                </div>

                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-xs text-neutral-300 cursor-pointer">
                    <input
                      type="radio"
                      name="deliveryPref"
                      checked={deliveryPref === 'email'}
                      onChange={() => setDeliveryPref('email')}
                      className="accent-[#d4a843]"
                    />
                    <span>{t.sendEmailOption}</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs text-neutral-300 cursor-pointer">
                    <input
                      type="radio"
                      name="deliveryPref"
                      checked={deliveryPref === 'web_code'}
                      onChange={() => setDeliveryPref('web_code')}
                      className="accent-[#d4a843]"
                    />
                    <span>{t.webCodeOption}</span>
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 rounded-lg bg-[#d4a843] hover:bg-[#e0b653] text-[#121212] font-semibold text-sm transition-colors disabled:opacity-50"
                >
                  {t.sendCodeBtn}
                </button>
              </form>
            ) : (
              <form onSubmit={handleConfirmReset} className="space-y-4">
                {infoMsg && (
                  <div className="p-3 rounded-lg bg-[#25221b] border border-[#d4a843]/40 text-sm text-[#f5f2eb]">
                    <p>{infoMsg}</p>
                    {deliveryType === 'web_code' && issuedCode && (
                      <p
                        data-testid="issued-recovery-code"
                        className="mt-2 font-mono-num text-2xl font-bold tracking-widest text-[#d4a843] text-center"
                      >
                        {issuedCode}
                      </p>
                    )}
                  </div>
                )}

                <div>
                  <label htmlFor="reset-code" className="block text-xs font-medium text-neutral-300 mb-1.5">
                    {t.codeLabel}
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="reset-code"
                      type="text"
                      required
                      value={resetCodeInput}
                      onChange={(e) => setResetCodeInput(e.target.value)}
                      placeholder={t.codePlaceholder}
                      className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-[#12110e] border border-white/15 text-sm font-mono-num text-[#f5f2eb] focus:outline-none focus:border-[#d4a843]"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="reset-new-pw" className="block text-xs font-medium text-neutral-300 mb-1.5">
                    {t.newPasswordLabel}
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="reset-new-pw"
                      type="password"
                      required
                      minLength={6}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder={t.passwordPlaceholder}
                      className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-[#12110e] border border-white/15 text-sm text-[#f5f2eb] focus:outline-none focus:border-[#d4a843]"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 rounded-lg bg-[#d4a843] hover:bg-[#e0b653] text-[#121212] font-semibold text-sm transition-colors disabled:opacity-50"
                >
                  {t.resetBtn}
                </button>
              </form>
            )}

            <div className="pt-2 text-center">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setErrorMsg('');
                }}
                className="text-xs text-neutral-400 hover:text-[#f5f2eb]"
              >
                {t.backToLogin}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
