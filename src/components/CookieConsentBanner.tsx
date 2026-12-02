import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Check, ChevronDown, ChevronUp, Cookie, ShieldCheck, SlidersHorizontal, X } from 'lucide-react';

export const COOKIE_CONSENT_NAME = 'mediq_cookie_consent';
export const COOKIE_PREF_NAME = 'mediq_pref_cookies';
export const COOKIE_PERF_NAME = 'mediq_perf_cookies';
export const COOKIE_CONSENT_EVENT = 'mediq-cookie-consent-updated';
export const COOKIE_OPEN_SETTINGS_EVENT = 'mediq-open-cookie-settings';

const ONE_EIGHTY_DAYS = 60 * 60 * 24 * 180;

export interface CookieConsentPrefs {
  necessary: true;
  functional: boolean;
  analytics: boolean;
  decidedAt: string;
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const prefix = `${encodeURIComponent(name)}=`;
  const parts = document.cookie.split(';');
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      try {
        return decodeURIComponent(trimmed.slice(prefix.length));
      } catch {
        return trimmed.slice(prefix.length);
      }
    }
  }
  return null;
}

function writeCookie(name: string, value: string, maxAgeSeconds = ONE_EIGHTY_DAYS): void {
  if (typeof document === 'undefined') return;
  const secureFlag =
    typeof window !== 'undefined' && window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${encodeURIComponent(name)}=${encodeURIComponent(
    value
  )}; Path=/; Max-Age=${maxAgeSeconds}; SameSite=Lax${secureFlag}`;
}

function deleteCookie(name: string): void {
  if (typeof document === 'undefined') return;
  const secureFlag =
    typeof window !== 'undefined' && window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${encodeURIComponent(name)}=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax${secureFlag}`;
}

export function getStoredCookieConsent(): CookieConsentPrefs | null {
  const raw = readCookie(COOKIE_CONSENT_NAME);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<CookieConsentPrefs>;
    if (parsed && parsed.necessary === true && typeof parsed.decidedAt === 'string') {
      return {
        necessary: true,
        functional: Boolean(parsed.functional),
        analytics: Boolean(parsed.analytics),
        decidedAt: parsed.decidedAt,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function hasSessionCookieConsent(): boolean {
  return Boolean(getStoredCookieConsent());
}

export function saveCookieConsent(prefs: {
  functional: boolean;
  analytics: boolean;
}): CookieConsentPrefs {
  const payload: CookieConsentPrefs = {
    necessary: true,
    functional: prefs.functional,
    analytics: prefs.analytics,
    decidedAt: new Date().toISOString(),
  };

  // Write real first-party HTTP cookies (visible in DevTools -> Application -> Cookies)
  writeCookie(COOKIE_CONSENT_NAME, JSON.stringify(payload), ONE_EIGHTY_DAYS);

  if (prefs.functional) {
    writeCookie(COOKIE_PREF_NAME, 'enabled', ONE_EIGHTY_DAYS);
  } else {
    deleteCookie(COOKIE_PREF_NAME);
    // Clear optional theme/display storage keys when functional cookies are declined
    try {
      window.localStorage.removeItem('mediq-theme');
      window.localStorage.removeItem('fy-theme');
    } catch {
      // ignore storage errors
    }
  }

  if (prefs.analytics) {
    writeCookie(COOKIE_PERF_NAME, 'enabled', ONE_EIGHTY_DAYS);
  } else {
    deleteCookie(COOKIE_PERF_NAME);
  }

  window.dispatchEvent(new CustomEvent(COOKIE_CONSENT_EVENT, { detail: payload }));
  return payload;
}

export function clearAllOptionalCookies(): void {
  deleteCookie(COOKIE_CONSENT_NAME);
  deleteCookie(COOKIE_PREF_NAME);
  deleteCookie(COOKIE_PERF_NAME);
  window.dispatchEvent(new CustomEvent(COOKIE_CONSENT_EVENT, { detail: null }));
}

export function openCookieSettings(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(COOKIE_OPEN_SETTINGS_EVENT));
}

function ToggleSwitch({
  checked,
  disabled,
  label,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  label: string;
  onChange?: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => !disabled && onChange?.(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
        disabled ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'
      } ${
        checked
          ? 'border-[#cfe2fc]/60 bg-[#a9c8f2]'
          : 'border-white/20 bg-white/[0.08]'
      }`}
    >
      <span
        className={`inline-block h-4.5 w-4.5 rounded-full shadow-sm transition-transform ${
          checked ? 'translate-x-[21px] bg-[#070f20]' : 'translate-x-[3px] bg-[#d0ddf0]'
        }`}
      />
    </button>
  );
}

export function CookieConsentBanner() {
  const location = useLocation();
  const [consent, setConsent] = useState<CookieConsentPrefs | null>(getStoredCookieConsent);
  const [modalOpen, setModalOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [functionalToggle, setFunctionalToggle] = useState<boolean>(
    () => getStoredCookieConsent()?.functional ?? true
  );
  const [analyticsToggle, setAnalyticsToggle] = useState<boolean>(
    () => getStoredCookieConsent()?.analytics ?? false
  );

  useEffect(() => {
    const onOpenSettings = () => {
      const current = getStoredCookieConsent();
      setFunctionalToggle(current?.functional ?? true);
      setAnalyticsToggle(current?.analytics ?? false);
      setModalOpen(true);
    };
    const onUpdated = () => setConsent(getStoredCookieConsent());

    window.addEventListener(COOKIE_OPEN_SETTINGS_EVENT, onOpenSettings);
    window.addEventListener(COOKIE_CONSENT_EVENT, onUpdated);
    return () => {
      window.removeEventListener(COOKIE_OPEN_SETTINGS_EVENT, onOpenSettings);
      window.removeEventListener(COOKIE_CONSENT_EVENT, onUpdated);
    };
  }, []);

  const handleAcceptAll = () => {
    const saved = saveCookieConsent({ functional: true, analytics: true });
    setConsent(saved);
    setFunctionalToggle(true);
    setAnalyticsToggle(true);
    setModalOpen(false);
  };

  const handleRejectOptional = () => {
    const saved = saveCookieConsent({ functional: false, analytics: false });
    setConsent(saved);
    setFunctionalToggle(false);
    setAnalyticsToggle(false);
    setModalOpen(false);
  };

  const handleSaveCustom = () => {
    const saved = saveCookieConsent({
      functional: functionalToggle,
      analytics: analyticsToggle,
    });
    setConsent(saved);
    setModalOpen(false);
  };

  const showBanner = consent === null && !modalOpen;

  if (!showBanner && !modalOpen) {
    return null;
  }

  const hasMobileBottomNav =
    /^\/(employee|hr|accounting|boss)(\/|$)/.test(location.pathname) &&
    !location.pathname.endsWith('/login');

  const bannerPositionClass = hasMobileBottomNav
    ? 'bottom-[calc(82px+env(safe-area-inset-bottom))] lg:bottom-4'
    : 'bottom-[calc(10px+env(safe-area-inset-bottom))] sm:bottom-4';

  return (
    <>
      {/* Airy Translucent Frosted-Glass Standard Website Cookie Bar */}
      {showBanner && (
        <div
          role="dialog"
          aria-label="Cookie Consent Banner"
          className={`no-print fixed inset-x-3 z-50 mx-auto max-w-5xl sm:inset-x-6 ${bannerPositionClass}`}
        >
          <div
            className="flex flex-col gap-3 rounded-2xl border border-[#cfe2fc]/28 px-4 py-3.5 text-[#eef3fb] backdrop-blur-md backdrop-saturate-150 sm:flex-row sm:items-center sm:justify-between sm:gap-5 sm:px-5 sm:py-3.5"
            style={{
              background:
                'linear-gradient(135deg, rgba(7, 14, 30, 0.24) 0%, rgba(12, 24, 48, 0.18) 58%, rgba(22, 42, 78, 0.16) 100%)',
              boxShadow:
                '0 18px 46px -14px rgba(0, 0, 0, 0.52), inset 0 1px 0 rgba(226, 239, 255, 0.36), inset 0 -1px 0 rgba(154, 188, 235, 0.14)',
            }}
          >
            {/* Mobile Compact Header + Description / Desktop Inline Header + Description */}
            <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:gap-3.5">
              <div className="flex items-center justify-between gap-2 sm:block">
                <div className="flex items-center gap-2.5">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl border border-[#cfe2fc]/30 bg-white/[0.08] text-[#dceafb] sm:h-9 sm:w-9">
                    <Cookie className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
                  </span>
                  <p className="text-[12.5px] font-bold text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.55)] sm:hidden">
                    We use cookies
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setModalOpen(true)}
                  className="inline-flex min-h-[30px] cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold text-[#d2e2f7] transition hover:bg-white/10 hover:text-white sm:hidden"
                >
                  <SlidersHorizontal className="h-3 w-3" />
                  Settings
                </button>
              </div>

              <div className="min-w-0">
                <p className="hidden text-[13px] font-bold text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.55)] sm:block">
                  We use cookies
                </p>
                <p className="text-[11.5px] leading-[1.45] text-[#dce7f7] drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)] sm:mt-0.5 sm:text-xs">
                  This website uses strictly necessary cookies for secure sign-in, plus optional
                  functional and performance cookies under the PH Data Privacy Act (RA 10173).
                </p>
              </div>
            </div>

            {/* Balanced 2-Column Pills on Mobile, Single-Row Actions on Desktop */}
            <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0 sm:items-center sm:gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(true)}
                className="hidden min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[11.5px] font-semibold text-[#d2e2f7] transition hover:bg-white/10 hover:text-white sm:inline-flex"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Cookie Settings
              </button>
              <button
                type="button"
                onClick={handleRejectOptional}
                className="inline-flex min-h-[38px] cursor-pointer items-center justify-center whitespace-nowrap rounded-full border border-[#cfe2fc]/30 bg-white/[0.08] px-3 py-1.5 text-[11px] font-semibold text-[#edf4fe] backdrop-blur-md transition hover:border-[#cfe2fc]/55 hover:bg-white/[0.14] hover:text-white sm:min-h-[36px] sm:px-3.5 sm:text-[11.5px]"
              >
                Reject Non-Essential
              </button>
              <button
                type="button"
                onClick={handleAcceptAll}
                className="inline-flex min-h-[38px] cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-[#dceafd] px-3 py-1.5 text-[11px] font-bold text-[#070f20] shadow-[0_4px_16px_rgba(3,7,18,0.42)] transition hover:brightness-105 sm:min-h-[36px] sm:px-4 sm:text-[11.5px]"
                style={{
                  background:
                    'linear-gradient(165deg, #edf4fe 0%, #cadcf5 40%, #9cb8df 100%)',
                }}
              >
                <Check className="h-3.5 w-3.5 shrink-0" />
                <span className="sm:hidden">Accept All</span>
                <span className="hidden sm:inline">Accept All Cookies</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Airy Translucent Frosted-Glass Cookie Settings Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Cookie Settings"
          className="no-print fixed inset-0 z-[60] flex items-end justify-center bg-[#04070f]/32 p-4 backdrop-blur-[4px] sm:items-center"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-[24px] border border-[#cfe2fc]/30 p-5 text-[#eef3fb] backdrop-blur-md backdrop-saturate-150"
            style={{
              background:
                'linear-gradient(142deg, rgba(7, 14, 30, 0.28) 0%, rgba(12, 24, 48, 0.22) 56%, rgba(22, 42, 78, 0.18) 100%)',
              boxShadow:
                '0 28px 72px -16px rgba(0, 0, 0, 0.65), inset 0 1px 0 rgba(226, 239, 255, 0.38), inset 0 -1px 0 rgba(154, 188, 235, 0.14)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-[#cfe2fc]/32 bg-white/[0.08] text-[#dceafb]">
                  <ShieldCheck className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.5)]">
                    Cookie Settings
                  </h3>
                  <p className="text-[11.5px] text-[#c7d7ed]">
                    MediQ Pharma Inc. · PH Data Privacy Act (RA 10173)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close cookie settings"
                className="grid h-8 w-8 cursor-pointer place-items-center rounded-full border border-white/15 bg-white/[0.08] text-white transition hover:bg-white/20"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-2.5">
              {/* Strictly Necessary Cookies */}
              <div className="flex items-start justify-between gap-3 rounded-xl border border-white/[0.14] bg-white/[0.04] p-3.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-xs font-bold text-white">Strictly Necessary Cookies</p>
                    <span className="rounded-full bg-emerald-500/18 px-2 py-0.5 text-[10px] font-bold text-emerald-300 ring-1 ring-emerald-400/35">
                      Required
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-[#cfdcef]">
                    Essential cookies for secure login sessions, role access control, and saving
                    your cookie consent choice.
                  </p>
                </div>
                <ToggleSwitch checked={true} disabled label="Strictly Necessary Cookies" />
              </div>

              {/* Functional Cookies */}
              <div className="flex items-start justify-between gap-3 rounded-xl border border-white/[0.14] bg-white/[0.04] p-3.5">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-white">Functional Cookies</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-[#cfdcef]">
                    Remembers your display theme, calendar view, and personal interface preferences
                    on this browser.
                  </p>
                </div>
                <ToggleSwitch
                  checked={functionalToggle}
                  label="Functional Cookies"
                  onChange={setFunctionalToggle}
                />
              </div>

              {/* Performance & Analytics Cookies */}
              <div className="flex items-start justify-between gap-3 rounded-xl border border-white/[0.14] bg-white/[0.04] p-3.5">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-white">Performance Cookies</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-[#cfdcef]">
                    Helps measure load times and portal reliability. No third-party advertising
                    cookies are set.
                  </p>
                </div>
                <ToggleSwitch
                  checked={analyticsToggle}
                  label="Performance Cookies"
                  onChange={setAnalyticsToggle}
                />
              </div>
            </div>

            {/* Collapsible Real Cookie Declaration Table */}
            <div className="mt-3 rounded-xl border border-white/[0.13] bg-white/[0.03] px-3.5 py-2.5">
              <button
                type="button"
                onClick={() => setDetailsOpen((v) => !v)}
                className="flex w-full cursor-pointer items-center justify-between text-[11px] font-semibold text-[#c7d7ed] hover:text-white"
              >
                <span>View First-Party Cookies Used (3)</span>
                {detailsOpen ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>
              {detailsOpen && (
                <div className="mt-2.5 space-y-1.5 border-t border-white/10 pt-2 text-[10.5px] text-[#9eb0c8]">
                  <div className="flex items-center justify-between gap-2">
                    <code className="text-[#cfe2fc]">{COOKIE_CONSENT_NAME}</code>
                    <span>Necessary · 180 days</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <code className="text-[#cfe2fc]">{COOKIE_PREF_NAME}</code>
                    <span>Functional · 180 days</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <code className="text-[#cfe2fc]">{COOKIE_PERF_NAME}</code>
                    <span>Performance · 180 days</span>
                  </div>
                </div>
              )}
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleRejectOptional}
                className="inline-flex min-h-[38px] cursor-pointer items-center rounded-full border border-[#b9d4f7]/28 bg-white/[0.07] px-4 py-2 text-xs font-semibold text-[#e6f0fc] transition hover:border-[#b9d4f7]/55 hover:bg-white/[0.13] hover:text-white"
              >
                Reject Non-Essential
              </button>
              <button
                type="button"
                onClick={handleSaveCustom}
                className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full border border-[#d7e6fb] px-4 py-2 text-xs font-bold text-[#070f20] transition hover:brightness-105"
                style={{
                  background:
                    'linear-gradient(165deg, #edf4fe 0%, #cadcf5 40%, #9cb8df 100%)',
                }}
              >
                <Check className="h-3.5 w-3.5" />
                Save Preferences
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
