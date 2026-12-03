import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { canAccessRolePortal, fetchLeaveBalance, fetchProfile } from '../lib/api';
import { logSecurityEvent } from '../lib/security';
import type { LeaveBalance, Profile, UserRole } from '../types/database';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  leaveBalance: LeaveBalance | null;
  loading: boolean;
  /** True when user has enrolled 2FA (TOTP) and must verify a 6-digit code before entering the portal */
  mfaRequired: boolean;
  mfaFactorId: string | null;
  hasMfaEnrolled: boolean;
  aal: 'aal1' | 'aal2' | null;
  /** Set if the session was automatically closed (account disabled, role changed, or idle timeout) */
  sessionRevokedReason: string | null;
  clearSessionRevokedReason: () => void;
  refreshProfile: () => Promise<void>;
  refreshMfaState: () => Promise<{ mfaRequired: boolean; factorId: string | null; hasMfa: boolean }>;
  verifyMfaChallenge: (code: string) => Promise<void>;
  signInForPortal: (
    email: string,
    password: string,
    targetPortal: UserRole
  ) => Promise<{ profile: Profile; requiresMfa: boolean }>;
  signOut: (reason?: string) => Promise<void>;
  signOutAllDevices: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [leaveBalance, setLeaveBalance] = useState<LeaveBalance | null>(null);
  const [loading, setLoading] = useState(true);

  const [mfaRequired, setMfaRequired] = useState(false);
  const [mfaFactorId, setMfaFactorId] = useState<string | null>(null);
  const [hasMfaEnrolled, setHasMfaEnrolled] = useState(false);
  const [aal, setAal] = useState<'aal1' | 'aal2' | null>(null);
  const [sessionRevokedReason, setSessionRevokedReason] = useState<string | null>(null);

  // Prevents onAuthStateChange from exposing a session while signInForPortal is verifying role match
  const portalAuthInFlightRef = useRef(false);
  const profileRef = useRef<Profile | null>(null);
  profileRef.current = profile;

  const clearSessionRevokedReason = useCallback(() => {
    setSessionRevokedReason(null);
  }, []);

  const refreshMfaState = useCallback(async () => {
    try {
      const [{ data: aalData }, { data: factorsData }] = await Promise.all([
        supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
        supabase.auth.mfa.listFactors(),
      ]);

      const verifiedTotp = (factorsData?.totp ?? []).find((f) => f.status === 'verified') ?? null;
      const currentLevel = (aalData?.currentLevel as 'aal1' | 'aal2' | null) ?? null;
      const nextLevel = (aalData?.nextLevel as 'aal1' | 'aal2' | null) ?? null;
      const needsStepUp = Boolean(verifiedTotp && currentLevel !== 'aal2' && nextLevel === 'aal2');

      setAal(currentLevel);
      setHasMfaEnrolled(Boolean(verifiedTotp));
      setMfaFactorId(verifiedTotp?.id ?? null);
      setMfaRequired(needsStepUp);

      return {
        mfaRequired: needsStepUp,
        factorId: verifiedTotp?.id ?? null,
        hasMfa: Boolean(verifiedTotp),
      };
    } catch {
      setAal(null);
      setHasMfaEnrolled(false);
      setMfaFactorId(null);
      setMfaRequired(false);
      return { mfaRequired: false, factorId: null, hasMfa: false };
    }
  }, []);

  const forceLocalSignOut = useCallback(async (reason?: string) => {
    await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
    setSession(null);
    setProfile(null);
    setLeaveBalance(null);
    setMfaRequired(false);
    setMfaFactorId(null);
    setHasMfaEnrolled(false);
    setAal(null);
    if (reason) {
      setSessionRevokedReason(reason);
    }
  }, []);

  const loadUserContext = useCallback(
    async (uid: string) => {
      try {
        const [prof, bal] = await Promise.all([fetchProfile(uid), fetchLeaveBalance(uid)]);
        if (!prof || !prof.is_active) {
          await forceLocalSignOut(
            'Your account has been disabled by an administrator. Please contact HR or Executive Admin.'
          );
          return;
        }
        setProfile(prof);
        setLeaveBalance(bal);
        await refreshMfaState();
      } catch (err) {
        console.error('Failed loading user profile:', err);
      }
    },
    [forceLocalSignOut, refreshMfaState]
  );

  const refreshProfile = useCallback(async () => {
    if (session?.user?.id) {
      await loadUserContext(session.user.id);
    }
  }, [session?.user?.id, loadUserContext]);

  useEffect(() => {
    let mounted = true;

    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      if (data.session?.user?.id) {
        await loadUserContext(data.session.user.id);
      }
      if (mounted) setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      if (portalAuthInFlightRef.current) return;

      setSession(nextSession);
      if (nextSession?.user?.id) {
        setTimeout(() => {
          if (mounted && !portalAuthInFlightRef.current) {
            loadUserContext(nextSession.user.id).finally(() => {
              if (mounted) setLoading(false);
            });
          }
        }, 0);
      } else {
        setProfile(null);
        setLeaveBalance(null);
        setMfaRequired(false);
        setMfaFactorId(null);
        setHasMfaEnrolled(false);
        setAal(null);
        setLoading(false);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [loadUserContext]);

  // Real-time Instant Kick-Out when Boss/HR disables this account or changes its role
  useEffect(() => {
    const uid = session?.user?.id;
    if (!uid) return;

    const channel = supabase
      .channel(`mediq-session-guard-${uid}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'profiles',
          filter: `id=eq.${uid}`,
        },
        (payload) => {
          const updated = payload.new as Partial<Profile> | undefined;
          if (!updated) return;
          if (updated.is_active === false) {
            void forceLocalSignOut(
              'Your portal access was disabled by an administrator. You have been signed out immediately.'
            );
            return;
          }
          if (
            updated.role &&
            profileRef.current?.role &&
            updated.role !== profileRef.current.role
          ) {
            void forceLocalSignOut(
              'Your assigned portal role was updated by an administrator. Please sign in to your updated portal.'
            );
            return;
          }
          void loadUserContext(uid);
        }
      )
      .subscribe();

    // Also re-verify account active status when tab regains focus (throttled to 45s)
    let lastCheckedAt = Date.now();
    const handleVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastCheckedAt < 45_000) return;
      lastCheckedAt = Date.now();
      void fetchProfile(uid)
        .then((latest) => {
          if (!latest || !latest.is_active) {
            void forceLocalSignOut(
              'Your portal access was disabled by an administrator. You have been signed out.'
            );
          } else if (profileRef.current?.role && latest.role !== profileRef.current.role) {
            void forceLocalSignOut(
              'Your assigned portal role changed. Please sign in to your new portal.'
            );
          }
        })
        .catch(() => undefined);
    };

    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      void supabase.removeChannel(channel);
    };
  }, [session?.user?.id, forceLocalSignOut, loadUserContext]);

  const signInForPortal = useCallback(
    async (
      email: string,
      password: string,
      targetPortal: UserRole
    ): Promise<{ profile: Profile; requiresMfa: boolean }> => {
      portalAuthInFlightRef.current = true;
      setSessionRevokedReason(null);
      try {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) {
          throw new Error('Invalid email or password. Please verify your credentials.');
        }
        if (!data.user || !data.session) {
          throw new Error('Unable to establish an authenticated session.');
        }

        const [prof, bal] = await Promise.all([
          fetchProfile(data.user.id),
          fetchLeaveBalance(data.user.id),
        ]);

        if (!prof || !prof.is_active) {
          await supabase.auth.signOut({ scope: 'local' });
          setSession(null);
          setProfile(null);
          setLeaveBalance(null);
          throw new Error('This account is inactive or unavailable. Please contact HR Admin.');
        }

        // Prevent portal/role enumeration — never reveal which role/portal an email belongs to
        if (!canAccessRolePortal(prof.role, targetPortal)) {
          await supabase.auth.signOut({ scope: 'local' });
          setSession(null);
          setProfile(null);
          setLeaveBalance(null);
          throw new Error(
            'Access denied. Your credentials are not authorized for this portal workspace.'
          );
        }

        setSession(data.session);
        setProfile(prof);
        setLeaveBalance(bal);

        const mfaState = await refreshMfaState();

        if (!mfaState.mfaRequired) {
          void logSecurityEvent({
            actorId: prof.id,
            actorEmail: prof.email,
            actorName: prof.full_name,
            actorRole: prof.role,
            eventType: 'sign_in',
            severity: 'info',
            portal: targetPortal,
            summary: `${prof.full_name} signed in to the ${targetPortal.toUpperCase()} portal`,
          });
        }

        return { profile: prof, requiresMfa: mfaState.mfaRequired };
      } finally {
        portalAuthInFlightRef.current = false;
      }
    },
    [refreshMfaState]
  );

  const verifyMfaChallenge = useCallback(
    async (rawCode: string) => {
      const code = rawCode.replace(/\D/g, '');
      if (code.length !== 6) {
        throw new Error('Please enter the 6-digit code from your authenticator app.');
      }

      let factorId = mfaFactorId;
      if (!factorId) {
        const refreshed = await refreshMfaState();
        factorId = refreshed.factorId;
      }
      if (!factorId) {
        throw new Error('No active 2FA authenticator factor was found for this account.');
      }

      const { data: challenge, error: chErr } = await supabase.auth.mfa.challenge({ factorId });
      if (chErr || !challenge) {
        throw new Error(chErr?.message || 'Unable to start 2FA verification challenge.');
      }

      const { error: verErr } = await supabase.auth.mfa.verify({
        factorId,
        challengeId: challenge.id,
        code,
      });
      if (verErr) {
        throw new Error('Incorrect or expired 6-digit code. Please try again.');
      }

      const { data: sessData } = await supabase.auth.getSession();
      if (sessData.session) {
        setSession(sessData.session);
      }
      await refreshMfaState();

      const prof = profileRef.current;
      if (prof) {
        void logSecurityEvent({
          actorId: prof.id,
          actorEmail: prof.email,
          actorName: prof.full_name,
          actorRole: prof.role,
          eventType: 'mfa_verified',
          severity: 'info',
          portal: prof.role,
          summary: `${prof.full_name} verified 2FA and unlocked the ${prof.role.toUpperCase()} portal`,
        });
      }
    },
    [mfaFactorId, refreshMfaState]
  );

  const signOut = useCallback(
    async (reason?: string) => {
      const prof = profileRef.current;
      if (prof) {
        await logSecurityEvent({
          actorId: prof.id,
          actorEmail: prof.email,
          actorName: prof.full_name,
          actorRole: prof.role,
          eventType: reason?.toLowerCase().includes('inactiv') ? 'idle_timeout' : 'sign_out',
          severity: reason?.toLowerCase().includes('inactiv') ? 'warning' : 'info',
          portal: prof.role,
          summary: reason
            ? `${prof.full_name} signed out (${reason})`
            : `${prof.full_name} signed out of the ${prof.role.toUpperCase()} portal`,
        });
      }
      await forceLocalSignOut(reason);
    },
    [forceLocalSignOut]
  );

  const signOutAllDevices = useCallback(async () => {
    const prof = profileRef.current;
    if (prof) {
      await logSecurityEvent({
        actorId: prof.id,
        actorEmail: prof.email,
        actorName: prof.full_name,
        actorRole: prof.role,
        eventType: 'sessions_revoked',
        severity: 'warning',
        portal: prof.role,
        summary: `${prof.full_name} signed out of all active devices`,
      });
    }
    await supabase.auth.signOut({ scope: 'global' }).catch(() => undefined);
    setSession(null);
    setProfile(null);
    setLeaveBalance(null);
    setMfaRequired(false);
    setMfaFactorId(null);
    setHasMfaEnrolled(false);
    setAal(null);
    setSessionRevokedReason('You signed out of all active devices.');
  }, []);

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        profile,
        leaveBalance,
        loading,
        mfaRequired,
        mfaFactorId,
        hasMfaEnrolled,
        aal,
        sessionRevokedReason,
        clearSessionRevokedReason,
        refreshProfile,
        refreshMfaState,
        verifyMfaChallenge,
        signInForPortal,
        signOut,
        signOutAllDevices,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
