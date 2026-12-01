import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';
import { supabase } from '../lib/supabase';
import {
  createAnnouncement as apiCreateAnnouncement,
  createFormRequestWithFiles as apiCreateFormRequest,
  deleteAnnouncement as apiDeleteAnnouncement,
  deleteDraftRequest as apiDeleteDraftRequest,
  fetchAllLeaveBalances,
  fetchAllProfiles,
  fetchAnnouncements,
  fetchFormRequests,
  fetchNotifications,
  fetchRequestActivityLogs,
  fetchRequestAttachments,
  markAllNotificationsRead as apiMarkAllNotificationsRead,
  markNotificationRead as apiMarkNotificationRead,
  notifyFormEvent,
  reviewFormRequest as apiReviewFormRequest,
  updateFormRequestWithFiles as apiUpdateFormRequest,
  updateProfile as apiUpdateProfile,
  upsertLeaveBalance as apiUpsertLeaveBalance,
  type CreateFormRequestInput,
  type ReviewAction,
} from '../lib/api';
import type {
  Announcement,
  FormRequest,
  LeaveBalance,
  NotificationItem,
  Profile,
  RequestActivityLog,
  RequestAttachment,
} from '../types/database';

interface DataContextValue {
  logoutAll: () => Promise<void>;
  activeProfile: Profile | null;
  activeLeaveBalance: LeaveBalance | null;
  requests: FormRequest[];
  myRequests: FormRequest[];
  profiles: Profile[];
  leaveBalances: LeaveBalance[];
  announcements: Announcement[];
  notifications: NotificationItem[];
  unreadNotificationCount: number;
  loading: boolean;
  refreshAll: () => Promise<void>;
  submitForm: (input: CreateFormRequestInput, files: File[]) => Promise<FormRequest>;
  updateForm: (
    requestId: string,
    input: CreateFormRequestInput,
    newFiles: File[],
    removedAttachments?: { id: string; file_path: string }[],
    previousStatus?: FormRequest['status']
  ) => Promise<FormRequest>;
  deleteDraft: (requestId: string) => Promise<void>;
  markNotificationRead: (notificationId: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  performReview: (params: {
    requestId: string;
    action: ReviewAction;
    remarks?: string;
    disbursementReference?: string;
  }) => Promise<void>;
  saveProfile: (
    profileId: string,
    updates: Partial<
      Pick<
        Profile,
        | 'full_name'
        | 'department'
        | 'position'
        | 'phone'
        | 'role'
        | 'is_active'
        | 'employee_code'
        | 'avatar_url'
        | 'signature_data'
      >
    >
  ) => Promise<void>;
  saveLeaveBalance: (
    employeeId: string,
    year: number,
    values: {
      vacation_total: number;
      vacation_used: number;
      sick_total: number;
      sick_used: number;
      emergency_total: number;
      emergency_used: number;
    }
  ) => Promise<void>;
  publishAnnouncement: (input: {
    title: string;
    body: string;
    category: Announcement['category'];
    is_pinned: boolean;
  }) => Promise<void>;
  removeAnnouncement: (id: number) => Promise<void>;
  getAttachments: (requestId: string) => Promise<(RequestAttachment & { signedUrl?: string })[]>;
  getActivityLogs: (requestId: string) => Promise<RequestActivityLog[]>;
}

const DataContext = createContext<DataContextValue | undefined>(undefined);

export function DataProvider({ children }: { children: React.ReactNode }) {
  const { user, profile, leaveBalance, refreshProfile, signOut } = useAuth();
  const { toast } = useToast();

  const [requests, setRequests] = useState<FormRequest[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [leaveBalances, setLeaveBalances] = useState<LeaveBalance[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);

  const userId = user?.id ?? null;
  const profileId = profile?.id ?? null;
  const isAdmin = Boolean(profile && ['hr', 'boss', 'accounting'].includes(profile.role));

  const loadLiveData = useCallback(async () => {
    if (!userId || !profileId) {
      setRequests([]);
      setProfiles([]);
      setLeaveBalances([]);
      setAnnouncements([]);
      setNotifications([]);
      return;
    }
    setLoading(true);
    try {
      const [reqs, memos, notifs] = await Promise.all([
        fetchFormRequests({ scope: isAdmin ? 'all' : 'mine', userId }),
        fetchAnnouncements(),
        fetchNotifications(userId).catch(() => [] as NotificationItem[]),
      ]);
      setRequests(reqs);
      setAnnouncements(memos);
      setNotifications(notifs);

      if (isAdmin) {
        const [allProfs, allBals] = await Promise.all([
          fetchAllProfiles(),
          fetchAllLeaveBalances(),
        ]);
        setProfiles(allProfs);
        setLeaveBalances(allBals);
      } else {
        setProfiles([]);
        setLeaveBalances([]);
      }
    } catch (err) {
      console.error('Supabase data load error:', err);
      toast(
        'Sync error',
        err instanceof Error ? err.message : 'Unable to load latest records from Supabase.',
        'error'
      );
    } finally {
      setLoading(false);
    }
  }, [userId, profileId, isAdmin, toast]);

  useEffect(() => {
    loadLiveData();
  }, [loadLiveData]);

  // Live Supabase Realtime Postgres Subscriptions
  useEffect(() => {
    if (!userId || !profileId) return;

    const channel = supabase
      .channel('mediq-forms-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'form_requests' },
        (payload) => {
          loadLiveData();
          refreshProfile();
          if (payload.eventType === 'INSERT' && isAdmin) {
            const rec = payload.new as { reference_no?: string; title?: string; status?: string };
            if (rec.status !== 'draft') {
              toast(
                `New Digital Form Received (${rec.reference_no ?? 'New'})`,
                rec.title ?? 'An employee just submitted a digital form.',
                'info'
              );
            }
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'announcements' },
        () => loadLiveData()
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${userId}`,
        },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const item = payload.new as NotificationItem;
            setNotifications((prev) => [item, ...prev.filter((n) => n.id !== item.id)].slice(0, 40));
          } else {
            fetchNotifications(userId)
              .then((rows) => setNotifications(rows))
              .catch(() => {});
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId, profileId, isAdmin, loadLiveData, refreshProfile, toast]);

  const logoutAll = useCallback(async () => {
    await signOut();
    setRequests([]);
    setProfiles([]);
    setLeaveBalances([]);
    setAnnouncements([]);
    setNotifications([]);
    toast('Signed out', 'You have been logged out securely.', 'info');
  }, [signOut, toast]);

  const unreadNotificationCount = useMemo(
    () => notifications.filter((n) => !n.is_read).length,
    [notifications]
  );

  const myRequests = useMemo(() => {
    if (!profile) return [];
    return requests.filter((r) => r.employee_id === profile.id);
  }, [requests, profile]);

  const refreshAll = useCallback(async () => {
    await Promise.all([loadLiveData(), refreshProfile()]);
  }, [loadLiveData, refreshProfile]);

  const submitForm = useCallback(
    async (input: CreateFormRequestInput, files: File[]): Promise<FormRequest> => {
      const created = await apiCreateFormRequest(input, files);
      // Only send email notifications when actually submitted (never for private Drafts)
      if (created.status !== 'draft') {
        void notifyFormEvent(created.id, 'submitted').catch((err) => {
          console.warn('Form submission email notification warning:', err);
        });
      }
      await refreshAll();
      return created;
    },
    [refreshAll]
  );

  const updateForm = useCallback(
    async (
      requestId: string,
      input: CreateFormRequestInput,
      newFiles: File[],
      removedAttachments: { id: string; file_path: string }[] = [],
      previousStatus?: FormRequest['status']
    ): Promise<FormRequest> => {
      const updated = await apiUpdateFormRequest(requestId, input, newFiles, removedAttachments);
      if (updated.status === 'pending') {
        const eventType = previousStatus === 'needs_revision' ? 'resubmitted' : 'submitted';
        void notifyFormEvent(updated.id, eventType).catch((err) => {
          console.warn('Form update/resubmit email notification warning:', err);
        });
      }
      await refreshAll();
      return updated;
    },
    [refreshAll]
  );

  const deleteDraft = useCallback(
    async (requestId: string) => {
      await apiDeleteDraftRequest(requestId);
      await refreshAll();
    },
    [refreshAll]
  );

  const markNotificationRead = useCallback(async (notificationId: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === notificationId ? { ...n, is_read: true, read_at: new Date().toISOString() } : n))
    );
    await apiMarkNotificationRead(notificationId).catch(() => {});
  }, []);

  const markAllNotificationsRead = useCallback(async () => {
    if (!userId) return;
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true, read_at: n.read_at ?? new Date().toISOString() })));
    await apiMarkAllNotificationsRead(userId).catch(() => {});
  }, [userId]);

  const performReview = useCallback(
    async (params: {
      requestId: string;
      action: ReviewAction;
      remarks?: string;
      disbursementReference?: string;
    }) => {
      await apiReviewFormRequest(params);
      // Dispatch live Google email alerts on Stage-1 clearance (-> Boss), Boss Approval (-> Employee), Revision Requested, or Rejection
      if (
        params.action === 'hr_endorse' ||
        params.action === 'hr_approve' ||
        params.action === 'accounting_verify' ||
        params.action === 'accounting_pay'
      ) {
        void notifyFormEvent(params.requestId, 'stage1_approved').catch((err) => {
          console.warn('Stage 1 email notification warning:', err);
        });
      } else if (params.action === 'boss_approve') {
        void notifyFormEvent(params.requestId, 'boss_approved').catch((err) => {
          console.warn('Boss approval email notification warning:', err);
        });
      } else if (
        params.action === 'hr_return' ||
        params.action === 'accounting_return' ||
        params.action === 'boss_return'
      ) {
        void notifyFormEvent(params.requestId, 'revision_requested').catch((err) => {
          console.warn('Revision request email notification warning:', err);
        });
      } else if (
        params.action === 'hr_reject' ||
        params.action === 'accounting_reject' ||
        params.action === 'boss_reject'
      ) {
        void notifyFormEvent(params.requestId, 'rejected').catch((err) => {
          console.warn('Rejection email notification warning:', err);
        });
      }
      await refreshAll();
    },
    [refreshAll]
  );

  const saveProfile = useCallback(
    async (
      profileId: string,
      updates: Partial<
        Pick<
          Profile,
          | 'full_name'
          | 'department'
          | 'position'
          | 'phone'
          | 'role'
          | 'is_active'
          | 'employee_code'
          | 'avatar_url'
          | 'signature_data'
        >
      >
    ) => {
      await apiUpdateProfile(profileId, updates);
      await refreshAll();
    },
    [refreshAll]
  );

  const saveLeaveBalance = useCallback(
    async (
      employeeId: string,
      year: number,
      values: {
        vacation_total: number;
        vacation_used: number;
        sick_total: number;
        sick_used: number;
        emergency_total: number;
        emergency_used: number;
      }
    ) => {
      await apiUpsertLeaveBalance(employeeId, year, values);
      await refreshAll();
    },
    [refreshAll]
  );

  const publishAnnouncement = useCallback(
    async (input: {
      title: string;
      body: string;
      category: Announcement['category'];
      is_pinned: boolean;
    }) => {
      if (!profile) return;
      await apiCreateAnnouncement({ ...input, published_by: profile.id });
      await refreshAll();
    },
    [profile, refreshAll]
  );

  const removeAnnouncement = useCallback(
    async (id: number) => {
      await apiDeleteAnnouncement(id);
      await refreshAll();
    },
    [refreshAll]
  );

  const getAttachments = useCallback(async (requestId: string) => {
    return fetchRequestAttachments(requestId);
  }, []);

  const getActivityLogs = useCallback(async (requestId: string) => {
    return fetchRequestActivityLogs(requestId);
  }, []);

  return (
    <DataContext.Provider
      value={{
        logoutAll,
        activeProfile: profile,
        activeLeaveBalance: leaveBalance,
        requests,
        myRequests,
        profiles,
        leaveBalances,
        announcements,
        notifications,
        unreadNotificationCount,
        loading,
        refreshAll,
        submitForm,
        updateForm,
        deleteDraft,
        markNotificationRead,
        markAllNotificationsRead,
        performReview,
        saveProfile,
        saveLeaveBalance,
        publishAnnouncement,
        removeAnnouncement,
        getAttachments,
        getActivityLogs,
      }}
    >
      {children}
    </DataContext.Provider>
  );
}

export function useAppData(): DataContextValue {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useAppData must be used inside DataProvider');
  return ctx;
}
