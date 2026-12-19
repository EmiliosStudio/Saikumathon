import React, { useEffect, useState } from 'react';
import { CheckCircle2, Link2, Loader2, MessageSquare, RefreshCw, X } from 'lucide-react';
import {
  auth,
  clearCachedFormsAccessToken,
  fetchContactFormConfigFromFirestore,
  formatFirebaseAuthError,
  getCachedFormsAccessToken,
  saveContactFormConfigToFirestore,
  signInForGoogleForms,
} from '../firebase.ts';
import { TRANSLATIONS } from '../i18n/translations.ts';
import type { Lang } from '../i18n/translations.ts';
import {
  DEFAULT_CONTACT_FORM,
  createGoogleContactForm,
  loadLocalContactForm,
  parseGoogleFormEmbedUrl,
  saveLocalContactForm,
} from '../utils/googleForms.ts';
import type { ContactFormConfig } from '../utils/googleForms.ts';

interface ContactModalProps {
  lang: Lang;
  onClose: () => void;
}

const OWNER_EMAIL = 'emiliojosearjonaortigosa@gmail.com';

export const ContactModal: React.FC<ContactModalProps> = ({ lang, onClose }) => {
  const t = TRANSLATIONS[lang].contact;

  const [config, setConfig] = useState<ContactFormConfig | null>(
    () => loadLocalContactForm() || DEFAULT_CONTACT_FORM
  );
  const [loadingConfig, setLoadingConfig] = useState(false);
  const [iframeLoaded, setIframeLoaded] = useState(false);

  const [showSetup, setShowSetup] = useState(false);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [creating, setCreating] = useState(false);
  const [manualUrl, setManualUrl] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      const remote = await fetchContactFormConfigFromFirestore();
      if (!active) return;
      if (remote) {
        setConfig(remote);
        saveLocalContactForm(remote);
      }
      setLoadingConfig(false);
    })();
    return () => {
      active = false;
    };
  }, []);

  const currentUser = auth.currentUser;
  const canManageForm =
    !config ||
    Boolean(
      currentUser &&
        !currentUser.isAnonymous &&
        ((config.updatedByUid && currentUser.uid === config.updatedByUid) ||
          (currentUser.emailVerified && currentUser.email === OWNER_EMAIL))
    );

  const handleCreateGoogleForm = async () => {
    setErrorMsg('');
    setSuccessMsg('');
    setCreating(true);
    try {
      let accessToken = getCachedFormsAccessToken();
      let uid = auth.currentUser?.uid || '';

      if (!accessToken) {
        const signInRes = await signInForGoogleForms();
        accessToken = signInRes.accessToken;
        uid = signInRes.uid;
      }

      let created: { formId: string; embedUrl: string };
      try {
        created = await createGoogleContactForm(accessToken, lang);
      } catch (err) {
        const status = (err as { status?: number })?.status;
        if (status === 401 || status === 403) {
          clearCachedFormsAccessToken();
          const retryRes = await signInForGoogleForms();
          uid = retryRes.uid;
          created = await createGoogleContactForm(retryRes.accessToken, lang);
        } else {
          throw err;
        }
      }

      const nextConfig: ContactFormConfig = {
        formId: created.formId,
        embedUrl: created.embedUrl,
        updatedByUid: uid || auth.currentUser?.uid || '',
      };

      saveLocalContactForm(nextConfig);
      await saveContactFormConfigToFirestore(created).catch(() => false);
      setConfig(nextConfig);
      setIframeLoaded(false);
      setShowSetup(false);
      setConfirmReplace(false);
      setSuccessMsg(t.createdSuccess);
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if (status === 401 || status === 403) {
        setErrorMsg(t.permissionDenied);
      } else {
        const fbMsg = formatFirebaseAuthError(err, lang);
        if (fbMsg) {
          setErrorMsg(fbMsg);
        }
      }
    } finally {
      setCreating(false);
    }
  };

  const handleSaveManualUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    const parsed = parseGoogleFormEmbedUrl(manualUrl);
    if (!parsed) {
      setErrorMsg(t.invalidUrl);
      return;
    }
    const nextConfig: ContactFormConfig = {
      formId: parsed.formId,
      embedUrl: parsed.embedUrl,
      updatedByUid: auth.currentUser?.uid || '',
    };
    saveLocalContactForm(nextConfig);
    await saveContactFormConfigToFirestore(parsed).catch(() => false);
    setConfig(nextConfig);
    setIframeLoaded(false);
    setManualUrl('');
    setShowSetup(false);
    setConfirmReplace(false);
  };

  const showingEmbed = Boolean(config && !showSetup);

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-3 sm:p-5">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="contact-modal-title"
        className="bg-[#1b1915] border border-white/10 rounded-xl w-full max-w-2xl h-[86vh] max-h-[820px] flex flex-col shadow-2xl overflow-hidden"
      >
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-white/10 shrink-0">
          <div className="min-w-0">
            <h2
              id="contact-modal-title"
              className="font-display font-bold tracking-tight text-xl text-[#f5f2eb] flex items-center gap-2"
            >
              <MessageSquare className="w-5 h-5 text-[#d4a843] shrink-0" />
              <span>{t.title}</span>
            </h2>
            <p className="text-xs text-neutral-400 mt-0.5">{t.subtitle}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {showingEmbed && canManageForm && (
              <button
                type="button"
                onClick={() => {
                  setErrorMsg('');
                  setConfirmReplace(true);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#25221b] hover:bg-white/10 border border-white/10 text-xs text-neutral-300"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t.replaceBtn}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={TRANSLATIONS[lang].info.closeBtn}
              className="p-2 rounded-lg text-neutral-300 hover:bg-white/10"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 flex flex-col overflow-y-auto p-4 sm:p-5">
          {successMsg && (
            <div className="mb-3 px-3 py-2 rounded-lg bg-emerald-950/70 border border-emerald-500/40 text-emerald-200 text-xs flex items-center gap-2 shrink-0">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {errorMsg && (
            <div className="mb-3 px-3 py-2 rounded-lg bg-red-950/70 border border-red-500/40 text-red-200 text-xs shrink-0">
              {errorMsg}
            </div>
          )}

          {confirmReplace && (
            <div className="mb-4 p-4 rounded-xl bg-[#25221b] border border-[#d4a843]/40 space-y-3 shrink-0">
              <h3 className="text-sm font-semibold text-[#f5f2eb]">{t.confirmReplaceTitle}</h3>
              <p className="text-xs text-neutral-300">{t.confirmReplaceDesc}</p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmReplace(false)}
                  className="px-3 py-1.5 rounded-lg bg-[#12110e] border border-white/15 text-xs text-neutral-200"
                >
                  {t.cancelBtn}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmReplace(false);
                    setShowSetup(true);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#d4a843] text-[#121212] text-xs font-bold"
                >
                  {t.confirmBtn}
                </button>
              </div>
            </div>
          )}

          {loadingConfig && !config ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-3 text-neutral-400">
              <Loader2 className="w-6 h-6 animate-spin text-[#d4a843]" />
              <span className="text-sm">{t.loading}</span>
            </div>
          ) : showingEmbed && config ? (
            <div className="flex-1 min-h-0 relative rounded-xl overflow-hidden border border-white/10 bg-white">
              {!iframeLoaded && (
                <div className="absolute inset-0 bg-[#12110e] flex flex-col items-center justify-center gap-2 text-neutral-400">
                  <Loader2 className="w-6 h-6 animate-spin text-[#d4a843]" />
                  <span className="text-xs">{t.loading}</span>
                </div>
              )}
              <iframe
                title={t.title}
                src={config.embedUrl}
                onLoad={() => setIframeLoaded(true)}
                className="w-full h-full border-0"
                data-testid="contact-google-form-iframe"
              >
                {t.loading}
              </iframe>
            </div>
          ) : (
            <div className="my-auto max-w-md mx-auto w-full space-y-5 py-4">
              <div className="text-center space-y-2">
                <h3 className="text-lg font-bold text-[#f5f2eb]">{t.emptyTitle}</h3>
                <p className="text-xs text-neutral-400 leading-relaxed">{t.emptyDesc}</p>
              </div>

              <button
                type="button"
                onClick={handleCreateGoogleForm}
                disabled={creating}
                className="w-full py-3 px-4 rounded-lg bg-white hover:bg-neutral-100 text-[#1f1f1f] font-medium text-sm flex items-center justify-center gap-3 transition-colors disabled:opacity-60 shadow-sm"
              >
                {creating ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#4285F4]" />
                ) : (
                  <svg
                    version="1.1"
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 48 48"
                    className="w-4 h-4 shrink-0"
                    aria-hidden="true"
                  >
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                  </svg>
                )}
                <span>{creating ? t.creatingBtn : t.createBtn}</span>
              </button>

              <div className="flex items-center gap-3">
                <div className="h-px flex-1 bg-white/10" />
                <span className="text-[11px] text-neutral-500">o</span>
                <div className="h-px flex-1 bg-white/10" />
              </div>

              <form onSubmit={handleSaveManualUrl} className="space-y-2.5">
                <label
                  htmlFor="contact-form-url"
                  className="block text-xs font-medium text-neutral-300"
                >
                  {t.orPasteLabel}
                </label>
                <div className="relative">
                  <Link2 className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="contact-form-url"
                    type="url"
                    required
                    value={manualUrl}
                    onChange={(e) => setManualUrl(e.target.value)}
                    placeholder={t.urlPlaceholder}
                    className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-[#12110e] border border-white/15 text-xs text-[#f5f2eb] focus:outline-none focus:border-[#d4a843]"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-lg bg-[#d4a843] hover:bg-[#e0b653] text-[#121212] font-semibold text-xs transition-colors"
                >
                  {t.saveLinkBtn}
                </button>
              </form>

              {config && showSetup && (
                <div className="text-center pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setShowSetup(false);
                      setErrorMsg('');
                    }}
                    className="text-xs text-neutral-400 hover:text-[#f5f2eb]"
                  >
                    {t.cancelBtn}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
