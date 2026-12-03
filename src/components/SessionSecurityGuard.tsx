import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Clock, KeyRound, Loader2, LogOut, ShieldCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { getIdleTimeoutMinutes } from '../lib/security';

const WARNING_SECONDS = 60;

export function SessionSecurityGuard() {
  const {
    profile,
    mfaRequired,
    verifyMfaChallenge,
    signOut,
    sessionRevokedReason,
    clearSessionRevokedReason,
  } = useAuth();
  const { toast } = useToast();

  // 2FA challenge UI state
  const [code, setCode] = useState('');
  const [mfaError, setMfaError] = useState<string | null>(null);
  const [verifyingMfa, setVerifyingMfa] = useState(false);

  // Idle auto-logout countdown state
  const [warningRemaining, setWarningRemaining] = useState<number | null>(null);
  const lastActivityRef = useRef<number>(Date.now());
  const signingOutIdleRef = useRef(false);

  // Surface any automatic kick-out / revocation reason in the Apple top notification banner
  useEffect(() => {
    if (!sessionRevokedReason) return;
    toast('Security notice', sessionRevokedReason, 'info');
    clearSessionRevokedReason();
  }, [sessionRevokedReason, toast, clearSessionRevokedReason]);

  // Reset MFA code input whenever challenge opens/closes
  useEffect(() => {
    if (mfaRequired) {
      setCode('');
      setMfaError(null);
    }
  }, [mfaRequired]);

  const resetIdleClock = useCallback(() => {
    lastActivityRef.current = Date.now();
    setWarningRemaining(null);
  }, []);

  // Track user activity & enforce role-scoped idle timeout when logged in
  useEffect(() => {
    if (!profile || !profile.is_active || mfaRequired) {
      setWarningRemaining(null);
      return;
    }

    const timeoutMs = getIdleTimeoutMinutes(profile.role) * 60 * 1000;
    const warningMs = WARNING_SECONDS * 1000;
    lastActivityRef.current = Date.now();
    signingOutIdleRef.current = false;

    const onActivity = () => {
      // Only auto-reset silently while warning modal is NOT showing; once countdown appears, require explicit "Stay Signed In"
      if (Date.now() - lastActivityRef.current < timeoutMs - warningMs) {
        lastActivityRef.current = Date.now();
      }
    };

    const events: (keyof WindowEventMap)[] = ['pointerdown', 'keydown', 'scroll', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, onActivity, { passive: true }));

    const intervalId = window.setInterval(() => {
      const elapsed = Date.now() - lastActivityRef.current;
      const remainingMs = timeoutMs - elapsed;

      if (remainingMs <= 0) {
        if (!signingOutIdleRef.current) {
          signingOutIdleRef.current = true;
          setWarningRemaining(null);
          void signOut(
            `Signed out automatically after ${getIdleTimeoutMinutes(profile.role)} minutes of inactivity.`
          );
        }
        return;
      }

      if (remainingMs <= warningMs) {
        setWarningRemaining(Math.max(1, Math.ceil(remainingMs / 1000)));
      } else {
        setWarningRemaining(null);
      }
    }, 1000);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, onActivity));
      window.clearInterval(intervalId);
    };
  }, [profile, mfaRequired, signOut]);

  const handleMfaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMfaError(null);
    setVerifyingMfa(true);
    try {
      await verifyMfaChallenge(code);
      toast('2FA Verified', 'Your secure workspace is unlocked.');
    } catch (err) {
      setMfaError(err instanceof Error ? err.message : 'Invalid verification code.');
    } finally {
      setVerifyingMfa(false);
    }
  };

  // Full-screen 2FA Verification Gate (blocks portal access until TOTP code is verified)
  if (profile && mfaRequired) {
    return (
      <div
        className="fixed inset-0 z-[100] flex items-center justify-center bg-[#050811]/94 p-4 backdrop-blur-xl"
        style={{ fontFamily: 'var(--font-sans)' }}
        role="dialog"
        aria-modal="true"
        aria-label="Two-factor authentication verification"
      >
        <div className="w-full max-w-md overflow-hidden rounded-[26px] border border-[#a9c8f2]/20 bg-gradient-to-br from-[#0b1529] via-[#081020] to-[#0f1f3d] p-6 text-[#eef3fb] shadow-[0_32px_90px_rgba(0,0,0,0.85)] sm:p-7">
          <div className="flex items-center justify-between gap-3">
            <img
              src="./brand/mediq-logo-white.png"
              alt="MediQ Pharma"
              className="h-6 w-auto object-contain"
            />
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#a9c8f2]">
              <ShieldCheck className="h-3.5 w-3.5" />
              2FA Required
            </span>
          </div>

          <div className="mt-5">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[#a9c8f2]/22 bg-[#132546] text-[#a9c8f2]">
              <KeyRound className="h-5 w-5" />
            </div>
            <h2 className="mt-4 text-xl font-bold tracking-[-0.02em] text-[#f3f6fc]">
              Enter Authenticator Code
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-[#96a8c2]">
              Signed in as <span className="font-semibold text-[#eef3fb]">{profile.email}</span>.
              Enter the 6-digit code from your authenticator app to unlock your portal.
            </p>
          </div>

          <form onSubmit={handleMfaSubmit} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="mediq-mfa-code"
                className="mb-1.5 block text-[11px] font-semibold tracking-wider text-[#96a8c2] uppercase"
              >
                6-Digit Verification Code
              </label>
              <input
                id="mediq-mfa-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                className="w-full rounded-xl border border-[#a9c8f2]/24 bg-[#060c1a] px-4 py-3 text-center font-mono text-2xl font-bold tracking-[0.42em] text-[#f3f6fc] placeholder:text-[#445675] focus:border-[#a9c8f2] focus:ring-2 focus:ring-[#a9c8f2]/20 focus:outline-none"
              />
            </div>

            {mfaError && (
              <p className="rounded-xl border border-rose-400/30 bg-rose-500/12 px-3.5 py-2.5 text-xs font-medium text-rose-300">
                {mfaError}
              </p>
            )}

            <button
              type="submit"
              disabled={verifyingMfa || code.length !== 6}
              className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#d7e6fb]/40 bg-gradient-to-b from-[#e4effe] to-[#b5cef2] text-sm font-bold text-[#071021] transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {verifyingMfa ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Verifying...
                </>
              ) : (
                'Verify & Unlock Portal'
              )}
            </button>

            <button
              type="button"
              onClick={() => void signOut()}
              className="flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] text-xs font-semibold text-[#96a8c2] transition hover:bg-white/[0.08] hover:text-[#eef3fb]"
            >
              <LogOut className="h-3.5 w-3.5" />
              Cancel &amp; Sign Out
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Idle Auto-Logout 60-Second Warning Modal
  if (profile && warningRemaining !== null) {
    return (
      <div
        className="no-print fixed inset-0 z-[95] flex items-center justify-center bg-[#040812]/78 p-4 backdrop-blur-md"
        style={{ fontFamily: 'var(--font-sans)' }}
        role="alertdialog"
        aria-modal="true"
        aria-label="Inactivity session timeout warning"
      >
        <div className="w-full max-w-sm rounded-[24px] border border-[#a9c8f2]/22 bg-[#0a1428]/96 p-5 text-[#eef3fb] shadow-[0_28px_70px_rgba(0,0,0,0.75)] sm:p-6">
          <div className="flex items-start gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-300/25 bg-amber-400/12 text-amber-200">
              <Clock className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="text-base font-bold text-[#f3f6fc]">Session Expiring Soon</h3>
              <p className="mt-1 text-xs leading-relaxed text-[#96a8c2]">
                For security on shared or unattended devices, your session will automatically sign
                out in{' '}
                <span className="font-mono font-bold text-amber-200 tabular-nums">
                  {warningRemaining}s
                </span>
                .
              </p>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => void signOut('Signed out from inactivity warning.')}
              className="inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.04] text-xs font-semibold text-[#c5d4ea] transition hover:bg-white/[0.09]"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
            <button
              type="button"
              onClick={resetIdleClock}
              className="inline-flex h-10 cursor-pointer items-center justify-center rounded-xl border border-[#a9c8f2]/30 bg-[#1b3869] text-xs font-semibold text-[#f3f6fc] transition hover:bg-[#234782]"
            >
              Stay Signed In
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
}
