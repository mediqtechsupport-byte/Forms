import { useCallback, useEffect, useState } from 'react';
import { Download, PlusSquare, Share, Smartphone, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const DISMISS_KEY = 'mediq-pwa-install-dismissed-until';

function isRunningStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    nav.standalone === true
  );
}

function isIosSafari(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent;
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
  const isWebKit = /WebKit/.test(ua) && !/CriOS|FxiOS|OPiOS|EdgiOS/.test(ua);
  return isIos && isWebKit;
}

export function usePwaInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [standalone, setStandalone] = useState<boolean>(isRunningStandalone);
  const [iosSafari] = useState<boolean>(isIosSafari);
  const [iosGuideOpen, setIosGuideOpen] = useState(false);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setStandalone(true);
      setDeferredPrompt(null);
    };
    const onOpenIosGuide = () => setIosGuideOpen(true);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    window.addEventListener('mediq-open-ios-install', onOpenIosGuide);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
      window.removeEventListener('mediq-open-ios-install', onOpenIosGuide);
    };
  }, []);

  const canInstall = !standalone && (Boolean(deferredPrompt) || iosSafari);

  const triggerInstall = useCallback(async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setStandalone(true);
      }
      setDeferredPrompt(null);
      return;
    }
    if (iosSafari) {
      window.dispatchEvent(new Event('mediq-open-ios-install'));
    }
  }, [deferredPrompt, iosSafari]);

  return {
    canInstall,
    standalone,
    iosSafari,
    iosGuideOpen,
    setIosGuideOpen,
    triggerInstall,
  };
}

export function InstallAppBanner() {
  const { canInstall, iosGuideOpen, setIosGuideOpen, triggerInstall, iosSafari } = usePwaInstall();
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      const until = Number(localStorage.getItem(DISMISS_KEY) || 0);
      return until > Date.now();
    } catch {
      return false;
    }
  });

  const handleDismiss = () => {
    setDismissed(true);
    try {
      // Remind again after 7 days
      localStorage.setItem(DISMISS_KEY, String(Date.now() + 7 * 24 * 60 * 60 * 1000));
    } catch {
      // ignore
    }
  };

  if (!canInstall && !iosGuideOpen) {
    return null;
  }

  return (
    <>
      {canInstall && !dismissed && (
      <div className="no-print fixed right-3 bottom-[calc(84px+env(safe-area-inset-bottom))] left-3 z-40 mx-auto max-w-md sm:right-5 sm:left-auto lg:bottom-5">
        <div className="flex items-center gap-3 rounded-2xl border border-[#283f66] bg-[#0b172b]/95 p-3 text-[#f5efe4] shadow-[0_20px_50px_-12px_rgba(0,0,0,0.65)] backdrop-blur-md">
          <img
            src="./icons/icon-192.png"
            alt="MediQ Forms"
            className="h-11 w-11 shrink-0 rounded-xl border border-white/15 object-cover"
          />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-[#fdfbf7]">Install MediQ Forms App</p>
            <p className="mt-0.5 text-[11px] leading-snug text-[#b7afa2]">
              {iosSafari
                ? 'Add to your iPhone Home Screen for 1-tap full-screen access.'
                : 'Launch full-screen on mobile with instant receipt photo uploads.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void triggerInstall()}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-gradient-to-b from-[#29508f] to-[#142e5c] px-3.5 py-2 text-xs font-bold text-[#f7f2e8] transition hover:brightness-110"
          >
            {iosSafari ? <Smartphone className="h-3.5 w-3.5" /> : <Download className="h-3.5 w-3.5" />}
            Install
          </button>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Dismiss install prompt"
            className="grid h-7 w-7 shrink-0 cursor-pointer place-items-center rounded-full text-[#948e84] transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
      )}

      {iosGuideOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#060e1c]/75 p-4 backdrop-blur-sm sm:items-center"
          onClick={() => setIosGuideOpen(false)}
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
                  <h3 className="text-sm font-bold text-white">Add MediQ Forms to iPhone</h3>
                  <p className="text-xs text-[#b7afa2]">Takes 5 seconds in Safari</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIosGuideOpen(false)}
                className="grid h-8 w-8 cursor-pointer place-items-center rounded-full bg-white/10 text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <ol className="mt-4 space-y-3 text-xs text-[#dfd5c5]">
              <li className="flex items-center gap-3 rounded-xl border border-[#203456] bg-[#11213c] p-3">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#1f4fa8] text-white">
                  <Share className="h-3.5 w-3.5" />
                </span>
                <span>
                  Tap the <strong>Share</strong> icon in Safari&apos;s bottom toolbar.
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

            <button
              type="button"
              onClick={() => setIosGuideOpen(false)}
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
