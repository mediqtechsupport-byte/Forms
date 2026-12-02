import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Download, MoreVertical, PlusSquare, Share, Smartphone, X } from 'lucide-react';
import { COOKIE_CONSENT_EVENT, hasSessionCookieConsent } from './CookieConsentBanner';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

function isRunningStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    nav.standalone === true
  );
}

function detectDevicePlatform(): 'ios' | 'android' | 'desktop' {
  if (typeof window === 'undefined') return 'desktop';
  const ua = window.navigator.userAgent;
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
  if (isIos) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}

export function usePwaInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(() => {
    if (typeof window === 'undefined') return null;
    return (window.__mediqDeferredInstallPrompt as BeforeInstallPromptEvent | null) ?? null;
  });
  const [standalone, setStandalone] = useState<boolean>(isRunningStandalone);
  const [platform] = useState<'ios' | 'android' | 'desktop'>(detectDevicePlatform);
  const [installGuideOpen, setInstallGuideOpen] = useState(false);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      window.__mediqDeferredInstallPrompt = e;
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      window.__mediqDeferredInstallPrompt = null;
      setStandalone(true);
      setDeferredPrompt(null);
      setInstallGuideOpen(false);
    };
    const onOpenInstallGuide = () => setInstallGuideOpen(true);

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    window.addEventListener('mediq-open-install-guide', onOpenInstallGuide);

    // Also keep standalone state synced if user launches in installed mode
    const mq = window.matchMedia('(display-mode: standalone)');
    const onDisplayChange = () => setStandalone(isRunningStandalone());
    mq.addEventListener?.('change', onDisplayChange);

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
      window.removeEventListener('mediq-open-install-guide', onOpenInstallGuide);
      mq.removeEventListener?.('change', onDisplayChange);
    };
  }, []);

  // Always show install affordance whenever NOT already running inside the installed PWA
  const canInstall = !standalone;
  const iosSafari = platform === 'ios';

  const triggerInstall = useCallback(async () => {
    const activePrompt =
      deferredPrompt ??
      ((typeof window !== 'undefined'
        ? (window.__mediqDeferredInstallPrompt as BeforeInstallPromptEvent | null)
        : null) ??
        null);

    if (activePrompt) {
      try {
        await activePrompt.prompt();
        const choice = await activePrompt.userChoice;
        if (choice.outcome === 'accepted') {
          setStandalone(true);
        }
        window.__mediqDeferredInstallPrompt = null;
        setDeferredPrompt(null);
        return;
      } catch {
        // Fallback to guided steps if native prompt was already consumed
      }
    }

    window.dispatchEvent(new Event('mediq-open-install-guide'));
  }, [deferredPrompt]);

  return {
    canInstall,
    standalone,
    platform,
    iosSafari,
    hasNativePrompt: Boolean(deferredPrompt),
    installGuideOpen,
    setInstallGuideOpen,
    triggerInstall,
  };
}

export function InstallAppBanner() {
  const {
    canInstall,
    platform,
    hasNativePrompt,
    installGuideOpen,
    setInstallGuideOpen,
    triggerInstall,
  } = usePwaInstall();
  const location = useLocation();
  const [dismissed, setDismissed] = useState(false);
  const [cookieDecided, setCookieDecided] = useState<boolean>(hasSessionCookieConsent);

  useEffect(() => {
    const onCookieUpdated = () => setCookieDecided(hasSessionCookieConsent());
    window.addEventListener(COOKIE_CONSENT_EVENT, onCookieUpdated);
    return () => window.removeEventListener(COOKIE_CONSENT_EVENT, onCookieUpdated);
  }, []);

  // Only hide if already opened as an installed full-screen standalone app
  if (!canInstall && !installGuideOpen) {
    return null;
  }

  // Inside portal dashboards there is a fixed mobile bottom nav pill, so float cleanly above it
  const hasMobileBottomNav =
    /^\/(employee|hr|accounting|boss)(\/|$)/.test(location.pathname) &&
    !location.pathname.endsWith('/login');

  const bottomOffsetClass = hasMobileBottomNav
    ? 'bottom-[calc(84px+env(safe-area-inset-bottom))] lg:bottom-5'
    : 'bottom-[calc(14px+env(safe-area-inset-bottom))] sm:bottom-5';

  return (
    <>
      {canInstall && !dismissed && cookieDecided && (
        <div
          className={`no-print fixed right-3 left-3 z-40 mx-auto max-w-md sm:right-5 sm:left-auto ${bottomOffsetClass}`}
        >
          <div
            className="flex items-center gap-2.5 rounded-2xl border border-[#cfe2fc]/28 p-3 text-[#eef3fb] backdrop-blur-md backdrop-saturate-150 sm:gap-3"
            style={{
              background:
                'linear-gradient(142deg, rgba(7, 14, 30, 0.28) 0%, rgba(12, 24, 48, 0.22) 58%, rgba(22, 42, 78, 0.20) 100%)',
              boxShadow:
                '0 18px 46px -14px rgba(0, 0, 0, 0.52), inset 0 1px 0 rgba(226, 239, 255, 0.34)',
            }}
          >
            <img
              src="./icons/icon-192.png"
              alt="MediQ Forms"
              className="h-10 w-10 shrink-0 rounded-xl border border-white/15 object-cover sm:h-11 sm:w-11"
            />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-[#fdfbf7]">Install MediQ Forms App</p>
              <p className="mt-0.5 text-[11px] leading-snug text-[#b7afa2]">
                {platform === 'ios'
                  ? 'Add to your iPhone Home Screen for 1-tap full-screen access.'
                  : 'Launch full-screen on mobile with instant receipt photo uploads.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void triggerInstall()}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-gradient-to-b from-[#29508f] to-[#142e5c] px-3.5 py-2 text-xs font-bold text-[#f7f2e8] transition hover:brightness-110"
            >
              {platform === 'ios' && !hasNativePrompt ? (
                <Smartphone className="h-3.5 w-3.5" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              Install
            </button>
            <button
              type="button"
              onClick={() => setDismissed(true)}
              aria-label="Hide install banner for this session"
              className="grid h-7 w-7 shrink-0 cursor-pointer place-items-center rounded-full text-[#948e84] transition hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {installGuideOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#060e1c]/75 p-4 backdrop-blur-sm sm:items-center"
          onClick={() => setInstallGuideOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-[24px] border border-[#283f66] bg-[#0b172b] p-5 text-[#f5efe4] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="./icons/apple-touch-icon.png"
                  alt="MediQ Forms"
                  className="h-12 w-12 rounded-xl border border-white/15"
                />
                <div>
                  <h3 className="text-sm font-bold text-white">
                    {platform === 'ios'
                      ? 'Install MediQ Forms on iPhone / iPad'
                      : platform === 'android'
                        ? 'Install MediQ Forms on Android'
                        : 'Install MediQ Forms App'}
                  </h3>
                  <p className="text-xs text-[#b7afa2]">Takes 5 seconds · full-screen app</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInstallGuideOpen(false)}
                aria-label="Close install instructions"
                className="grid h-8 w-8 cursor-pointer place-items-center rounded-full bg-white/10 text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {platform === 'ios' ? (
              <ol className="mt-4 space-y-3 text-xs text-[#dfd5c5]">
                <li className="flex items-center gap-3 rounded-xl border border-[#203456] bg-[#11213c] p-3">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#1f4fa8] text-white">
                    <Share className="h-3.5 w-3.5" />
                  </span>
                  <span>
                    Open in <strong>Safari</strong> (or Chrome) and tap the <strong>Share</strong>{' '}
                    icon on your toolbar.
                  </span>
                </li>
                <li className="flex items-center gap-3 rounded-xl border border-[#203456] bg-[#11213c] p-3">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#1f4fa8] text-white">
                    <PlusSquare className="h-3.5 w-3.5" />
                  </span>
                  <span>
                    Scroll down and tap <strong>Add to Home Screen</strong>, then tap{' '}
                    <strong>Add</strong>.
                  </span>
                </li>
              </ol>
            ) : platform === 'android' ? (
              <ol className="mt-4 space-y-3 text-xs text-[#dfd5c5]">
                <li className="flex items-center gap-3 rounded-xl border border-[#203456] bg-[#11213c] p-3">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#1f4fa8] text-white">
                    <MoreVertical className="h-3.5 w-3.5" />
                  </span>
                  <span>
                    Tap the <strong>⋮ Menu</strong> button at the top-right corner of Chrome, Edge,
                    or your mobile browser.
                  </span>
                </li>
                <li className="flex items-center gap-3 rounded-xl border border-[#203456] bg-[#11213c] p-3">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#1f4fa8] text-white">
                    <Download className="h-3.5 w-3.5" />
                  </span>
                  <span>
                    Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>, then
                    confirm <strong>Install</strong>.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="mt-4 space-y-3 text-xs text-[#dfd5c5]">
                <li className="flex items-center gap-3 rounded-xl border border-[#203456] bg-[#11213c] p-3">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#1f4fa8] text-white">
                    <Download className="h-3.5 w-3.5" />
                  </span>
                  <span>
                    Click the <strong>Install</strong> icon in your browser&apos;s address bar (or
                    browser menu → <strong>Install MediQ Forms</strong>).
                  </span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setInstallGuideOpen(false)}
              className="mt-4 w-full cursor-pointer rounded-full bg-gradient-to-b from-[#29508f] to-[#142e5c] py-2.5 text-xs font-bold text-white"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
