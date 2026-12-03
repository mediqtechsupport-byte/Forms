import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import {
  evaluatePasswordStrength,
  fetchSecurityAuditLogs,
  getIdleTimeoutMinutes,
  logSecurityEvent,
} from '../lib/security';
import { formatDateTime } from '../lib/constants';
import type { SecurityAuditLog } from '../types/database';

interface TotpEnrollmentDraft {
  factorId: string;
  qrCode: string;
  secret: string;
}

export function AccountSecurityCard() {
  const {
    profile,
    hasMfaEnrolled,
    mfaFactorId,
    refreshMfaState,
    signOutAllDevices,
  } = useAuth();
  const { toast } = useToast();

  // 2FA Enrollment / Removal state
  const [enrolling, setEnrolling] = useState(false);
  const [enrollment, setEnrollment] = useState<TotpEnrollmentDraft | null>(null);
  const [verifyCode, setVerifyCode] = useState('');
  const [verifyingEnroll, setVerifyingEnroll] = useState(false);
  const [copiedSecret, setCopiedSecret] = useState(false);

  const [showDisableMfa, setShowDisableMfa] = useState(false);
  const [disablePassword, setDisablePassword] = useState('');
  const [disablingMfa, setDisablingMfa] = useState(false);

  // Change Password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);

  // Global sign out state
  const [revokingAll, setRevokingAll] = useState(false);

  // Audit log state
  const [auditLogs, setAuditLogs] = useState<SecurityAuditLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  const pwStrength = useMemo(() => evaluatePasswordStrength(newPassword), [newPassword]);
  const isAdminRole = Boolean(profile && ['boss', 'accounting', 'hr'].includes(profile.role));
  const idleMinutes = profile ? getIdleTimeoutMinutes(profile.role) : 30;

  const loadLogs = useCallback(async () => {
    setLoadingLogs(true);
    try {
      const list = await fetchSecurityAuditLogs(profile?.role === 'boss' ? 30 : 12);
      setAuditLogs(list);
    } catch {
      // Ignore if audit logs fail on offline mode
    } finally {
      setLoadingLogs(false);
    }
  }, [profile?.role]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  if (!profile) return null;

  const startTotpEnrollment = async () => {
    setEnrolling(true);
    try {
      // Clean up any stale unverified TOTP factors so re-enrollment never conflicts
      const { data: existing } = await supabase.auth.mfa.listFactors();
      const unverified = (existing?.all ?? []).filter(
        (f) => f.factor_type === 'totp' && f.status !== 'verified'
      );
      for (const stale of unverified) {
        await supabase.auth.mfa.unenroll({ factorId: stale.id }).catch(() => undefined);
      }

      const { data, error } = await supabase.auth.mfa.enroll({
        factorType: 'totp',
        issuer: 'MediQ Pharma Forms',
        friendlyName: `MediQ ${profile.role.toUpperCase()} (${profile.employee_code || profile.email})`,
      });
      if (error || !data) {
        throw new Error(error?.message || 'Unable to start 2FA enrollment.');
      }
      setEnrollment({
        factorId: data.id,
        qrCode: data.totp.qr_code,
        secret: data.totp.secret,
      });
      setVerifyCode('');
    } catch (err) {
      toast(
        '2FA setup failed',
        err instanceof Error ? err.message : 'Unable to generate authenticator QR code.',
        'error'
      );
    } finally {
      setEnrolling(false);
    }
  };

  const cancelTotpEnrollment = async () => {
    if (enrollment) {
      await supabase.auth.mfa.unenroll({ factorId: enrollment.factorId }).catch(() => undefined);
    }
    setEnrollment(null);
    setVerifyCode('');
  };

  const confirmTotpEnrollment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!enrollment) return;
    const clean = verifyCode.replace(/\D/g, '');
    if (clean.length !== 6) {
      toast('Invalid code', 'Enter the 6-digit code shown in your authenticator app.', 'error');
      return;
    }

    setVerifyingEnroll(true);
    try {
      const { data: challenge, error: chErr } = await supabase.auth.mfa.challenge({
        factorId: enrollment.factorId,
      });
      if (chErr || !challenge) {
        throw new Error(chErr?.message || 'Unable to create 2FA verification challenge.');
      }

      const { error: verErr } = await supabase.auth.mfa.verify({
        factorId: enrollment.factorId,
        challengeId: challenge.id,
        code: clean,
      });
      if (verErr) {
        throw new Error('Incorrect or expired 6-digit code. Please check your app and try again.');
      }

      await refreshMfaState();
      setEnrollment(null);
      setVerifyCode('');

      await logSecurityEvent({
        actorId: profile.id,
        actorEmail: profile.email,
        actorName: profile.full_name,
        actorRole: profile.role,
        eventType: 'mfa_enrolled',
        severity: 'info',
        portal: profile.role,
        summary: `${profile.full_name} enabled Authenticator App 2FA`,
      });
      void loadLogs();
      toast('2FA Activated', 'Your account now requires an authenticator code on sign-in.');
    } catch (err) {
      toast(
        'Verification failed',
        err instanceof Error ? err.message : 'Could not verify 2FA code.',
        'error'
      );
    } finally {
      setVerifyingEnroll(false);
    }
  };

  const handleDisableMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaFactorId || !disablePassword) return;
    setDisablingMfa(true);
    try {
      // Confirm current account password before allowing 2FA removal
      const { error: pwErr } = await supabase.auth.signInWithPassword({
        email: profile.email,
        password: disablePassword,
      });
      if (pwErr) {
        throw new Error('Current password is incorrect.');
      }

      const { error: unErr } = await supabase.auth.mfa.unenroll({ factorId: mfaFactorId });
      if (unErr) {
        throw new Error(unErr.message || 'Unable to disable 2FA.');
      }

      await refreshMfaState();
      setShowDisableMfa(false);
      setDisablePassword('');

      await logSecurityEvent({
        actorId: profile.id,
        actorEmail: profile.email,
        actorName: profile.full_name,
        actorRole: profile.role,
        eventType: 'mfa_disabled',
        severity: 'warning',
        portal: profile.role,
        summary: `${profile.full_name} disabled Authenticator App 2FA`,
      });
      void loadLogs();
      toast('2FA Disabled', 'Authenticator app 2FA has been removed from your account.', 'info');
    } catch (err) {
      toast(
        'Could not disable 2FA',
        err instanceof Error ? err.message : 'Please try again.',
        'error'
      );
    } finally {
      setDisablingMfa(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pwStrength.valid) {
      toast('Weak password', pwStrength.error || 'Choose a stronger password.', 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast('Mismatch', 'New password and confirmation do not match.', 'error');
      return;
    }

    setChangingPassword(true);
    try {
      const { error: reauthErr } = await supabase.auth.signInWithPassword({
        email: profile.email,
        password: currentPassword,
      });
      if (reauthErr) {
        throw new Error('Current password is incorrect.');
      }

      const { error: updErr } = await supabase.auth.updateUser({ password: newPassword });
      if (updErr) {
        throw new Error(updErr.message || 'Unable to update password.');
      }

      await logSecurityEvent({
        actorId: profile.id,
        actorEmail: profile.email,
        actorName: profile.full_name,
        actorRole: profile.role,
        eventType: 'password_changed',
        severity: 'warning',
        portal: profile.role,
        summary: `${profile.full_name} updated their account password`,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      void loadLogs();
      toast('Password updated', 'Your new password is active across your portal.');
    } catch (err) {
      toast(
        'Password update failed',
        err instanceof Error ? err.message : 'Unable to update password.',
        'error'
      );
    } finally {
      setChangingPassword(false);
    }
  };

  const handleRevokeAllSessions = async () => {
    setRevokingAll(true);
    try {
      await signOutAllDevices();
    } finally {
      setRevokingAll(false);
    }
  };

  const copySecret = async (secret: string) => {
    try {
      await navigator.clipboard.writeText(secret);
      setCopiedSecret(true);
      toast('Secret copied', 'Paste this key into your authenticator app if you prefer manual setup.');
      window.setTimeout(() => setCopiedSecret(false), 2000);
    } catch {
      toast('Copy failed', 'Please copy the setup key manually.', 'error');
    }
  };

  const inputCls =
    'w-full rounded-xl border border-border bg-muted px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/70 outline-none transition focus:border-[var(--fy-text)] focus:ring-2 focus:ring-[var(--fy-soft)]';

  return (
    <div className="space-y-6 border-t border-border pt-6">
      {/* Section Heading */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-[18px] font-semibold tracking-[-0.02em] text-foreground">
            Account Security &amp; 2FA
          </h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Protect approvals with Authenticator App 2FA, strong passwords, and {idleMinutes}-minute
            idle auto-lock.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground/90">
          <span
            className={`h-2 w-2 rounded-full ${
              hasMfaEnrolled ? 'bg-emerald-500' : 'bg-amber-400'
            }`}
          />
          {hasMfaEnrolled ? '2FA Protected' : '2FA Not Set Up'}
        </span>
      </div>

      {/* 1. Two-Factor Authentication (TOTP) */}
      <div className="rounded-2xl border border-border bg-muted/40 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-card text-foreground">
              <Smartphone className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-foreground">
                Two-Factor Authentication (Authenticator App)
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                {hasMfaEnrolled
                  ? 'Every login and high-value financial approval (₱10,000+) is verified with a 6-digit code from your authenticator app.'
                  : isAdminRole
                    ? 'Strongly recommended for Boss, Accounting, and HR portals. Works with Google Authenticator, Apple Passwords, or Microsoft Authenticator.'
                    : 'Add an extra 6-digit verification step on sign-in using Google Authenticator, Apple Passwords, or Microsoft Authenticator.'}
              </p>
            </div>
          </div>

          {!hasMfaEnrolled && !enrollment && (
            <button
              type="button"
              disabled={enrolling}
              onClick={() => void startTotpEnrollment()}
              className="fy-primary fy-focus inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl px-4 text-xs font-semibold disabled:opacity-60"
            >
              {enrolling ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ShieldCheck className="h-3.5 w-3.5" />
              )}
              {enrolling ? 'Generating QR...' : 'Enable 2FA'}
            </button>
          )}

          {hasMfaEnrolled && !showDisableMfa && (
            <button
              type="button"
              onClick={() => setShowDisableMfa(true)}
              className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 text-xs font-medium text-muted-foreground transition hover:border-rose-500/40 hover:text-[var(--fy-rose)]"
            >
              Remove 2FA
            </button>
          )}
        </div>

        {/* Active Enrollment QR & Verify Step */}
        {enrollment && (
          <form
            onSubmit={confirmTotpEnrollment}
            className="mt-4 grid gap-4 border-t border-border/80 pt-4 sm:grid-cols-[auto_1fr]"
          >
            <div className="flex flex-col items-center gap-2">
              <div className="rounded-xl border border-border bg-white p-2.5">
                <img
                  src={enrollment.qrCode}
                  alt="Scan QR code with your authenticator app"
                  className="h-36 w-36 object-contain"
                />
              </div>
              <span className="text-[10.5px] text-muted-foreground">Scan with Authenticator</span>
            </div>

            <div className="space-y-3">
              <div>
                <p className="text-xs font-semibold text-foreground">
                  1. Scan QR or copy manual setup key
                </p>
                <div className="mt-1.5 flex items-center gap-2">
                  <code className="flex-1 truncate rounded-lg border border-border bg-card px-2.5 py-1.5 font-mono text-[11px] text-foreground">
                    {enrollment.secret}
                  </code>
                  <button
                    type="button"
                    onClick={() => void copySecret(enrollment.secret)}
                    className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-border bg-card px-2.5 text-[11px] font-medium text-foreground hover:bg-muted"
                  >
                    {copiedSecret ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    {copiedSecret ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-foreground">
                  2. Enter the 6-digit code to activate
                </label>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={verifyCode}
                    onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="000000"
                    className="w-36 rounded-xl border border-border bg-card px-3 py-2 text-center font-mono text-base font-bold tracking-[0.28em] text-foreground outline-none focus:border-[var(--fy-text)]"
                  />
                  <button
                    type="submit"
                    disabled={verifyingEnroll || verifyCode.length !== 6}
                    className="fy-primary inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl px-4 text-xs font-semibold disabled:opacity-50"
                  >
                    {verifyingEnroll && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Verify &amp; Activate
                  </button>
                  <button
                    type="button"
                    onClick={() => void cancelTotpEnrollment()}
                    className="inline-flex h-10 cursor-pointer items-center rounded-xl border border-border bg-card px-3 text-xs font-medium text-muted-foreground hover:text-foreground"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          </form>
        )}

        {/* Confirm Password to Disable 2FA */}
        {showDisableMfa && (
          <form
            onSubmit={handleDisableMfa}
            className="mt-4 space-y-3 border-t border-border/80 pt-4"
          >
            <p className="text-xs font-medium text-[var(--fy-rose)]">
              Confirm your current password to disable Two-Factor Authentication.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="password"
                required
                value={disablePassword}
                onChange={(e) => setDisablePassword(e.target.value)}
                placeholder="Current password"
                className="min-w-[200px] flex-1 rounded-xl border border-border bg-card px-3.5 py-2 text-xs text-foreground outline-none focus:border-[var(--fy-text)]"
              />
              <button
                type="submit"
                disabled={disablingMfa}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {disablingMfa && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Disable 2FA
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowDisableMfa(false);
                  setDisablePassword('');
                }}
                className="inline-flex h-9 cursor-pointer items-center rounded-xl border border-border bg-card px-3 text-xs font-medium text-muted-foreground hover:text-foreground"
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>

      {/* 2. Change Password */}
      <form
        onSubmit={handleChangePassword}
        className="space-y-4 rounded-2xl border border-border bg-muted/40 p-4 sm:p-5"
      >
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-card text-foreground">
            <KeyRound className="h-4 w-4" />
          </div>
          <div>
            <p className="text-sm font-semibold text-foreground">Change Password</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Minimum 10 characters with uppercase, lowercase, and at least one number.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
            Current Password
            <input
              type="password"
              required
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Current password"
              className={inputCls}
            />
          </label>
          <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
            New Password
            <input
              type="password"
              required
              minLength={10}
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Min. 10 characters"
              className={inputCls}
            />
          </label>
          <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
            Confirm New Password
            <input
              type="password"
              required
              minLength={10}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter password"
              className={inputCls}
            />
          </label>
        </div>

        {newPassword.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-muted-foreground">Strength</span>
              <span
                className={`font-semibold ${
                  pwStrength.score >= 3
                    ? 'text-emerald-500'
                    : pwStrength.score === 2
                      ? 'text-amber-500'
                      : 'text-[var(--fy-rose)]'
                }`}
              >
                {pwStrength.label}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1">
              {[1, 2, 3, 4].map((step) => (
                <div
                  key={step}
                  className={`h-1 rounded-full ${
                    pwStrength.score >= step
                      ? pwStrength.score >= 3
                        ? 'bg-emerald-500'
                        : 'bg-amber-400'
                      : 'bg-border'
                  }`}
                />
              ))}
            </div>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={changingPassword || !currentPassword || !pwStrength.valid}
            className="fy-primary inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl px-4 text-xs font-semibold disabled:opacity-50"
          >
            {changingPassword ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Lock className="h-3.5 w-3.5" />
            )}
            {changingPassword ? 'Updating...' : 'Update Password'}
          </button>
        </div>
      </form>

      {/* 3. Active Sessions & Device Control */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-muted/40 p-4 sm:p-5">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-foreground">Active Device Sessions</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Lost a phone or signed in on a shared office computer? Revoke all active tokens
            immediately.
          </p>
        </div>
        <button
          type="button"
          disabled={revokingAll}
          onClick={() => void handleRevokeAllSessions()}
          className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 text-xs font-semibold text-foreground transition hover:border-rose-500/40 hover:text-[var(--fy-rose)] disabled:opacity-50"
        >
          {revokingAll ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <LogOut className="h-3.5 w-3.5" />
          )}
          Sign Out All Devices
        </button>
      </div>

      {/* 4. Immutable Security Activity Feed */}
      <div className="rounded-2xl border border-border bg-muted/40 p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-muted-foreground" />
            <p className="text-sm font-semibold text-foreground">
              {profile.role === 'boss' ? 'Company Security Audit Log' : 'Recent Security Activity'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadLogs()}
            disabled={loadingLogs}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border border-border bg-card px-2.5 text-[11px] font-medium text-muted-foreground hover:text-foreground"
          >
            <RefreshCw className={`h-3 w-3 ${loadingLogs ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {auditLogs.length === 0 ? (
          <p className="mt-3 text-xs text-muted-foreground">
            No security events recorded yet. Sign-ins, 2FA activations, password updates, role
            changes, and high-value approvals are logged automatically.
          </p>
        ) : (
          <div className="mt-3 max-h-64 divide-y divide-border/60 overflow-y-auto pr-1">
            {auditLogs.map((entry) => (
              <div key={entry.id} className="flex items-start justify-between gap-3 py-2.5 text-xs">
                <div className="flex min-w-0 items-start gap-2.5">
                  <span
                    className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${
                      entry.severity === 'critical'
                        ? 'bg-rose-500'
                        : entry.severity === 'warning'
                          ? 'bg-amber-400'
                          : 'bg-emerald-500'
                    }`}
                  />
                  <div className="min-w-0">
                    <p className="font-medium text-foreground">{entry.summary}</p>
                    <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                      {entry.actor_name || entry.actor_email || 'System'}
                      {entry.actor_role ? ` · ${entry.actor_role.toUpperCase()}` : ''} ·{' '}
                      {entry.event_type.replace(/_/g, ' ')}
                    </p>
                  </div>
                </div>
                <span className="shrink-0 whitespace-nowrap text-[11px] text-muted-foreground">
                  {formatDateTime(entry.created_at)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
