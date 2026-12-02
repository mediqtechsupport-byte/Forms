import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  CheckCircle2,
  FileText,
  Megaphone,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import { useAppData } from '../contexts/DataContext';
import { getCashAdvanceLiquidationState } from '../lib/constants';
import type { FormRequest, UserRole } from '../types/database';

interface PortalNotificationBellProps {
  portalRole: UserRole;
  requests: FormRequest[];
  onInspect: (req: FormRequest) => void;
  onOpenMemos?: () => void;
}

function relativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 604800) return `${Math.floor(diffSec / 86400)}d ago`;
  return new Date(iso).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' });
}

interface UnifiedAlert {
  id: string;
  dbId?: string;
  type: string;
  title: string;
  message: string;
  createdAt: string;
  isRead: boolean;
  requestId?: string | null;
  announcementId?: number | null;
}

export function PortalNotificationBell({
  portalRole,
  requests,
  onInspect,
  onOpenMemos,
}: PortalNotificationBellProps) {
  const {
    activeProfile,
    notifications,
    markNotificationRead,
    markAllNotificationsRead,
  } = useAppData();
  const [open, setOpen] = useState(false);
  const [dismissedOverdueIds, setDismissedOverdueIds] = useState<string[]>([]);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  // Dynamically compute overdue Cash Advance Liquidation alerts
  const overdueCaAlerts = useMemo<UnifiedAlert[]>(() => {
    if (!activeProfile) return [];
    const showAll = portalRole === 'accounting' || portalRole === 'boss';
    const alerts: UnifiedAlert[] = [];

    for (const r of requests) {
      if (r.request_type !== 'cash_advance') continue;
      if (!showAll && r.employee_id !== activeProfile.id) continue;
      const state = getCashAdvanceLiquidationState(r, requests);
      if (state.status !== 'overdue') continue;
      const synthId = `overdue-ca-${r.id}`;
      alerts.push({
        id: synthId,
        type: 'overdue_ca',
        title: `Overdue Liquidation (${r.reference_no})`,
        message: `${r.employee?.full_name ?? 'Employee'}'s Cash Advance is ${state.daysOverdue}d past liquidation due date (${state.dueDate}).`,
        createdAt: r.updated_at,
        isRead: dismissedOverdueIds.includes(synthId),
        requestId: r.id,
      });
    }
    return alerts;
  }, [activeProfile, portalRole, requests, dismissedOverdueIds]);

  const allAlerts = useMemo<UnifiedAlert[]>(() => {
    const dbAlerts: UnifiedAlert[] = notifications.map((n) => ({
      id: n.id,
      dbId: n.id,
      type: n.type,
      title: n.title,
      message: n.message,
      createdAt: n.created_at,
      isRead: n.is_read,
      requestId: n.request_id,
      announcementId: n.announcement_id,
    }));
    return [...overdueCaAlerts, ...dbAlerts];
  }, [overdueCaAlerts, notifications]);

  const unreadCount = useMemo(() => allAlerts.filter((a) => !a.isRead).length, [allAlerts]);

  const handleSelectAlert = (alert: UnifiedAlert) => {
    if (alert.dbId && !alert.isRead) {
      void markNotificationRead(alert.dbId);
    } else if (!alert.dbId && !alert.isRead) {
      setDismissedOverdueIds((prev) => [...prev, alert.id]);
    }
    setOpen(false);
    if (alert.requestId) {
      const target = requests.find((r) => r.id === alert.requestId);
      if (target) {
        onInspect(target);
        return;
      }
    }
    if (alert.announcementId && onOpenMemos) {
      onOpenMemos();
    }
  };

  const handleMarkAllRead = () => {
    setDismissedOverdueIds(overdueCaAlerts.map((a) => a.id));
    void markAllNotificationsRead();
  };

  const renderIcon = (type: string) => {
    switch (type) {
      case 'revision_requested':
        return (
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-orange-100 text-orange-700">
            <RotateCcw className="h-4 w-4" />
          </span>
        );
      case 'overdue_ca':
        return (
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-rose-100 text-rose-700">
            <AlertTriangle className="h-4 w-4" />
          </span>
        );
      case 'approved':
      case 'paid':
        return (
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-emerald-100 text-emerald-700">
            <CheckCircle2 className="h-4 w-4" />
          </span>
        );
      case 'rejected':
        return (
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-rose-100 text-rose-700">
            <XCircle className="h-4 w-4" />
          </span>
        );
      case 'memo_published':
        return (
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-violet-100 text-violet-700">
            <Megaphone className="h-4 w-4" />
          </span>
        );
      default:
        return (
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#163362]/10 text-[#163362]">
            <FileText className="h-4 w-4" />
          </span>
        );
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="fy-focus relative grid h-10 w-10 cursor-pointer place-items-center rounded-full border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] transition hover:-translate-y-0.5 hover:border-[#163362] sm:h-12 sm:w-12"
        aria-label="Open notifications"
      >
        <Bell className="h-[18px] w-[18px] sm:h-5 sm:w-5" strokeWidth={1.8} />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 grid min-h-[18px] min-w-[18px] place-items-center rounded-full bg-rose-600 px-1 text-[10px] font-extrabold text-white shadow-[0_0_0_2px_var(--card)]">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-x-3 top-[72px] z-50 overflow-hidden rounded-[22px] border border-[var(--border)] bg-[var(--popover)] text-[var(--popover-foreground)] shadow-[var(--fy-pop,0_24px_60px_-14px_rgba(7,19,41,0.45))] sm:absolute sm:inset-x-auto sm:top-[calc(100%+10px)] sm:right-0 sm:w-[376px]">
          <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--muted)] px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold tracking-wider text-[var(--foreground)] uppercase">
                Live Notifications
              </span>
              {unreadCount > 0 && (
                <span className="rounded-full bg-[var(--primary)] px-2 py-0.5 text-[10px] font-bold text-[var(--primary-foreground)]">
                  {unreadCount} new
                </span>
              )}
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-[var(--fy-text,var(--primary))] hover:underline"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark all read
              </button>
            )}
          </div>

          <div className="max-h-[380px] divide-y divide-[var(--border)] overflow-y-auto">
            {allAlerts.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <Bell className="mx-auto h-7 w-7 text-[var(--muted-foreground)] opacity-60" />
                <p className="mt-2 text-xs font-semibold text-[var(--foreground)]">
                  You&apos;re all caught up
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--muted-foreground)]">
                  Form approvals, revision alerts, HR memos &amp; overdue liquidations appear here live.
                </p>
              </div>
            ) : (
              allAlerts.slice(0, 20).map((alert) => (
                <button
                  key={alert.id}
                  type="button"
                  onClick={() => handleSelectAlert(alert)}
                  className={`flex w-full cursor-pointer items-start gap-3 px-4 py-3 text-left transition hover:bg-[var(--accent)] ${
                    !alert.isRead ? 'bg-[var(--fy-soft,var(--muted))]' : ''
                  }`}
                >
                  {renderIcon(alert.type)}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-bold text-[var(--foreground)]">{alert.title}</p>
                      <span className="shrink-0 text-[10px] font-medium text-[var(--muted-foreground)]">
                        {relativeTime(alert.createdAt)}
                      </span>
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-snug text-[var(--muted-foreground)]">
                      {alert.message}
                    </p>
                  </div>
                  {!alert.isRead && (
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[var(--primary)]" />
                  )}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
