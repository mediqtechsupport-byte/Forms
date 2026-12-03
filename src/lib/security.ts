import { supabase } from './supabase';
import { updateProfile } from './api';
import type {
  FormRequest,
  Profile,
  RequestType,
  SecurityAuditLog,
  SecurityEventType,
  UserRole,
} from '../types/database';

/* -------------------------------------------------------------------------- */
/*                           Password Strength Policy                         */
/* -------------------------------------------------------------------------- */

export interface PasswordStrengthResult {
  valid: boolean;
  score: 0 | 1 | 2 | 3 | 4;
  label: 'Too weak' | 'Weak' | 'Fair' | 'Strong' | 'Very strong';
  error: string | null;
  checks: {
    minLength: boolean;
    hasUpper: boolean;
    hasLower: boolean;
    hasNumber: boolean;
    hasSymbol: boolean;
  };
}

export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  const checks = {
    minLength: password.length >= 10,
    hasUpper: /[A-Z]/.test(password),
    hasLower: /[a-z]/.test(password),
    hasNumber: /[0-9]/.test(password),
    hasSymbol: /[^A-Za-z0-9]/.test(password),
  };

  let score = 0;
  if (checks.minLength) score += 1;
  if (checks.hasUpper && checks.hasLower) score += 1;
  if (checks.hasNumber) score += 1;
  if (checks.hasSymbol || password.length >= 14) score += 1;

  let error: string | null = null;
  if (!checks.minLength) {
    error = 'Password must be at least 10 characters long.';
  } else if (!checks.hasUpper || !checks.hasLower || !checks.hasNumber) {
    error = 'Include uppercase, lowercase, and at least one number.';
  }

  const label: PasswordStrengthResult['label'] =
    score <= 0
      ? 'Too weak'
      : score === 1
        ? 'Weak'
        : score === 2
          ? 'Fair'
          : score === 3
            ? 'Strong'
            : 'Very strong';

  return {
    valid: error === null,
    score: score as 0 | 1 | 2 | 3 | 4,
    label,
    error,
    checks,
  };
}

/* -------------------------------------------------------------------------- */
/*                       Idle Session Timeout Policy                          */
/* -------------------------------------------------------------------------- */

export function getIdleTimeoutMinutes(role: UserRole): number {
  switch (role) {
    case 'boss':
    case 'accounting':
      return 15;
    case 'hr':
      return 20;
    default:
      return 30;
  }
}

/* -------------------------------------------------------------------------- */
/*                     High-Value Financial Step-Up Policy                    */
/* -------------------------------------------------------------------------- */

export const HIGH_VALUE_APPROVAL_THRESHOLD_PHP = 10_000;

const FINANCIAL_FORM_TYPES: ReadonlySet<RequestType> = new Set([
  'reimbursement',
  'cash_advance',
  'liquidation',
  'purchase_request',
  'payment_request',
]);

export function requiresHighValueConfirmation(
  request: FormRequest,
  action: string
): boolean {
  if (!['boss_approve', 'accounting_verify', 'accounting_pay'].includes(action)) {
    return false;
  }
  if (!FINANCIAL_FORM_TYPES.has(request.request_type)) {
    return false;
  }
  return Number(request.amount ?? 0) >= HIGH_VALUE_APPROVAL_THRESHOLD_PHP;
}

/* -------------------------------------------------------------------------- */
/*                   Client-Side Login Brute-Force Cooldown                   */
/* -------------------------------------------------------------------------- */

interface LoginThrottleState {
  failures: number;
  lockedUntil: number;
}

const THROTTLE_PREFIX = 'mediq_login_guard_';
const MAX_FAILED_ATTEMPTS = 5;
const COOLDOWN_SECONDS = 30;

function readThrottle(portal: UserRole): LoginThrottleState {
  try {
    const raw = sessionStorage.getItem(`${THROTTLE_PREFIX}${portal}`);
    if (!raw) return { failures: 0, lockedUntil: 0 };
    const parsed = JSON.parse(raw) as Partial<LoginThrottleState>;
    return {
      failures: Number(parsed.failures ?? 0),
      lockedUntil: Number(parsed.lockedUntil ?? 0),
    };
  } catch {
    return { failures: 0, lockedUntil: 0 };
  }
}

function writeThrottle(portal: UserRole, state: LoginThrottleState): void {
  try {
    sessionStorage.setItem(`${THROTTLE_PREFIX}${portal}`, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

export function getLoginLockoutSeconds(portal: UserRole): number {
  const state = readThrottle(portal);
  const remainingMs = state.lockedUntil - Date.now();
  return remainingMs > 0 ? Math.ceil(remainingMs / 1000) : 0;
}

export function recordFailedLogin(portal: UserRole): { lockedSeconds: number; attemptsLeft: number } {
  const prev = readThrottle(portal);
  const failures = prev.failures + 1;
  if (failures >= MAX_FAILED_ATTEMPTS) {
    const multiplier = Math.min(4, Math.floor(failures / MAX_FAILED_ATTEMPTS));
    const lockSeconds = COOLDOWN_SECONDS * multiplier;
    writeThrottle(portal, {
      failures,
      lockedUntil: Date.now() + lockSeconds * 1000,
    });
    return { lockedSeconds: lockSeconds, attemptsLeft: 0 };
  }
  writeThrottle(portal, { failures, lockedUntil: 0 });
  return { lockedSeconds: 0, attemptsLeft: MAX_FAILED_ATTEMPTS - failures };
}

export function clearFailedLogins(portal: UserRole): void {
  try {
    sessionStorage.removeItem(`${THROTTLE_PREFIX}${portal}`);
  } catch {
    // ignore
  }
}

/* -------------------------------------------------------------------------- */
/*                         Immutable Security Audit Logs                      */
/* -------------------------------------------------------------------------- */

export async function logSecurityEvent(params: {
  actorId?: string | null;
  actorEmail?: string | null;
  actorName?: string | null;
  actorRole?: string | null;
  eventType: SecurityEventType;
  severity?: 'info' | 'warning' | 'critical';
  portal?: string | null;
  summary: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    let uid = params.actorId ?? null;
    if (!uid) {
      const { data } = await supabase.auth.getUser();
      uid = data.user?.id ?? null;
    }
    if (!uid) return;

    const ua =
      typeof navigator !== 'undefined'
        ? navigator.userAgent.slice(0, 180)
        : null;

    await supabase.from('security_audit_logs').insert({
      actor_id: uid,
      actor_email: params.actorEmail ?? null,
      actor_name: params.actorName ?? null,
      actor_role: params.actorRole ?? null,
      event_type: params.eventType,
      severity: params.severity ?? 'info',
      portal: params.portal ?? params.actorRole ?? null,
      summary: params.summary,
      metadata: params.metadata ?? {},
      user_agent: ua,
    });
  } catch {
    // Audit logging is best-effort and never blocks primary user workflows
  }
}

export async function fetchSecurityAuditLogs(limit = 40): Promise<SecurityAuditLog[]> {
  const { data, error } = await supabase
    .from('security_audit_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as SecurityAuditLog[];
}

/* -------------------------------------------------------------------------- */
/*              Admin Account Disable / Instant Session Revocation            */
/* -------------------------------------------------------------------------- */

export async function setStaffAccountStatus(
  targetUserId: string,
  isActive: boolean
): Promise<Profile> {
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token;

  if (token) {
    const res = await supabase.functions.invoke('manage-account-status', {
      body: { target_user_id: targetUserId, is_active: isActive },
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!res.error && res.data && typeof res.data === 'object' && 'profile' in res.data) {
      return (res.data as { profile: Profile }).profile;
    }

    if (res.data && typeof res.data === 'object' && 'error' in res.data) {
      throw new Error(String((res.data as { error: unknown }).error));
    }
  }

  // Graceful fallback to direct RLS-protected profile update
  return updateProfile(targetUserId, { is_active: isActive });
}
