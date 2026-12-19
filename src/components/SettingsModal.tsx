import React, { useRef, useState } from 'react';
import { Camera, CheckCircle2, Lock, Mail, User, X } from 'lucide-react';
import { auth, updatePassword, updateProfile, verifyBeforeUpdateEmail } from '../firebase.ts';
import { TRANSLATIONS } from '../i18n/translations.ts';
import type { Lang } from '../i18n/translations.ts';
import {
  findLocalAccountByIdentifier,
  isStaticHosting,
  parseJsonSafe,
  saveLocalAccount,
  saveStaticUser,
  verifyLocalPassword,
} from '../utils/api.ts';
import type { UserProfile } from './AuthModal.tsx';

interface SettingsModalProps {
  lang: Lang;
  user: UserProfile;
  authToken: string;
  onClose: () => void;
  onUpdated: (user: UserProfile) => void;
}

const AVATAR_PRESETS = [
  './assets/blanca-perro.png',
  './assets/blanca-caballo.png',
  './assets/blanca-dama.png',
  './assets/blanca-rey.png',
  './assets/negra-perro.png',
  './assets/negra-dama.png',
];

async function resizeImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 160;
        const scale = Math.min(maxSide / img.width, maxSide / img.height, 1);
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('No canvas'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => reject(new Error('Invalid image'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Read error'));
    reader.readAsDataURL(file);
  });
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  lang,
  user,
  authToken,
  onClose,
  onUpdated,
}) => {
  const t = TRANSLATIONS[lang].settings;
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [avatarUrl, setAvatarUrl] = useState(user.avatarUrl || './assets/blanca-perro.png');
  const [username, setUsername] = useState(user.username);
  const [email, setEmail] = useState(user.email || '');
  const [hideLeaderboardName, setHideLeaderboardName] = useState(Boolean(user.hideLeaderboardName));
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [savedMsg, setSavedMsg] = useState('');

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    try {
      const resized = await resizeImageToDataUrl(file);
      setAvatarUrl(resized);
    } catch {
      setErrorMsg(t.avatarError);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSavedMsg('');
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        username: username.trim(),
        email: email.trim(),
        avatarUrl,
        hideLeaderboardName,
      };
      if (newPassword.trim()) {
        payload.currentPassword = currentPassword;
        payload.newPassword = newPassword.trim();
      }

      let updatedUser: UserProfile | null = null;
      if (!isStaticHosting()) {
        const res = await fetch('/api/user/settings', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
            ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
          },
          body: JSON.stringify(payload),
        }).catch(() => null);
        const data = res ? await parseJsonSafe<{ user: UserProfile; error?: string }>(res) : null;

        if (data) {
          if (!res?.ok) {
            setErrorMsg(data.error || 'Error al guardar cambios.');
            setSaving(false);
            return;
          }
          updatedUser = data.user;
        }
      }

      if (!updatedUser) {
        // Static hosting / offline fallback (GitHub Pages without Node backend)
        if (newPassword.trim() && !user.firebaseUid) {
          const existingLocal = findLocalAccountByIdentifier(user.id);
          if (existingLocal?.passwordHash) {
            const ok = await verifyLocalPassword(currentPassword, existingLocal.passwordHash);
            if (!ok) {
              setErrorMsg(
                lang === 'es'
                  ? 'La contraseña actual no es correcta.'
                  : 'Current password is incorrect.'
              );
              setSaving(false);
              return;
            }
          }
        }
        updatedUser = {
          ...user,
          username: username.trim() || user.username,
          email: email.trim() || null,
          avatarUrl,
          hideLeaderboardName,
        };
      }

      await saveLocalAccount(updatedUser, newPassword.trim() || undefined);
      saveStaticUser(updatedUser);
      onUpdated(updatedUser);

      // Sync username/email/password changes to Firebase Auth if signed into Firebase
      if (auth.currentUser) {
        if (updatedUser.username !== auth.currentUser.displayName) {
          await updateProfile(auth.currentUser, { displayName: updatedUser.username }).catch(
            () => undefined
          );
        }
        if (newPassword.trim()) {
          await updatePassword(auth.currentUser, newPassword.trim()).catch(() => undefined);
        }
        if (email.trim() && email.trim() !== auth.currentUser.email) {
          await verifyBeforeUpdateEmail(auth.currentUser, email.trim()).catch(() => undefined);
        }
      }

      setCurrentPassword('');
      setNewPassword('');
      setSavedMsg(t.savedNotice);
    } catch {
      setErrorMsg('No se pudieron guardar los ajustes.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
      <div className="bg-[#1b1915] border border-white/10 rounded-xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-5">
          <h2 className="font-display font-bold tracking-tight text-xl text-[#f5f2eb]">
            {t.title}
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

        <form onSubmit={handleSave} className="space-y-5">
          {/* Avatar Upload & Presets */}
          <div className="space-y-3">
            <label className="block text-xs font-medium text-neutral-300">{t.avatarLabel}</label>
            <div className="flex items-center gap-4">
              <img
                src={avatarUrl}
                alt={username}
                className="w-16 h-16 rounded-full object-cover bg-[#25221b] border-2 border-[#d4a843]"
              />
              <div className="space-y-2">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#25221b] hover:bg-white/10 border border-white/15 text-xs font-medium text-[#f5f2eb]"
                >
                  <Camera className="w-4 h-4 text-[#d4a843]" />
                  <span>{t.uploadPhotoBtn}</span>
                </button>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {AVATAR_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAvatarUrl(preset)}
                  className={`p-1.5 rounded-lg border transition-colors ${
                    avatarUrl === preset
                      ? 'bg-[#3d3a28] border-[#d4a843]'
                      : 'bg-[#12110e] border-white/10 hover:border-white/30'
                  }`}
                >
                  <img src={preset} alt="Avatar" className="w-8 h-8 object-contain" />
                </button>
              ))}
            </div>
          </div>

          {/* Username */}
          <div>
            <label htmlFor="settings-username" className="block text-xs font-medium text-neutral-300 mb-1.5">
              {t.usernameLabel}
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="settings-username"
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-[#12110e] border border-white/15 text-sm text-[#f5f2eb] focus:outline-none focus:border-[#d4a843]"
              />
            </div>
          </div>

          {/* Email */}
          <div>
            <label htmlFor="settings-email" className="block text-xs font-medium text-neutral-300 mb-1.5">
              {t.emailLabel}
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="settings-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="tu@correo.com"
                className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-[#12110e] border border-white/15 text-sm text-[#f5f2eb] focus:outline-none focus:border-[#d4a843]"
              />
            </div>
          </div>

          {/* Leaderboard Name Privacy Toggle */}
          <label className="flex items-start gap-3 p-3 rounded-xl bg-[#12110e] border border-white/10 cursor-pointer hover:border-[#d4a843]/40 transition-colors">
            <input
              type="checkbox"
              data-testid="settings-hide-name-checkbox"
              checked={hideLeaderboardName}
              onChange={(e) => setHideLeaderboardName(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-[#d4a843] shrink-0"
            />
            <span className="space-y-0.5">
              <span className="block text-xs font-semibold text-[#f5f2eb]">{t.hideNameLabel}</span>
              <span className="block text-[11px] text-neutral-400 leading-snug">{t.hideNameDesc}</span>
            </span>
          </label>

          {/* Password change section */}
          <div className="pt-3 border-t border-white/10 space-y-3">
            <p className="text-xs font-semibold text-neutral-300">{t.changePwSection}</p>
            {!user.firebaseUid && (
              <div>
                <label htmlFor="settings-cur-pw" className="block text-xs text-neutral-400 mb-1">
                  {t.currentPwLabel}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="settings-cur-pw"
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#12110e] border border-white/15 text-sm text-[#f5f2eb] focus:outline-none focus:border-[#d4a843]"
                  />
                </div>
              </div>
            )}
            <div>
              <label htmlFor="settings-new-pw" className="block text-xs text-neutral-400 mb-1">
                {t.newPwLabel}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="settings-new-pw"
                  type="password"
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder={t.newPwPlaceholder}
                  className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#12110e] border border-white/15 text-sm text-[#f5f2eb] focus:outline-none focus:border-[#d4a843]"
                />
              </div>
            </div>
          </div>

          {errorMsg && (
            <div className="px-3 py-2 rounded-lg bg-red-950/70 border border-red-500/40 text-red-200 text-xs">
              {errorMsg}
            </div>
          )}

          {savedMsg && (
            <div className="px-3 py-2 rounded-lg bg-emerald-950/60 border border-emerald-500/40 text-emerald-200 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{savedMsg}</span>
            </div>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-[#25221b] border border-white/10 text-xs font-medium text-neutral-300"
            >
              {TRANSLATIONS[lang].info.closeBtn}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-lg bg-[#d4a843] hover:bg-[#e0b653] text-[#121212] font-bold text-xs disabled:opacity-50"
            >
              {t.saveBtn}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
