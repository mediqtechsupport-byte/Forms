import { useEffect, useState, type FormEvent } from 'react';
import {
  X,
  Printer,
  FileText,
  ExternalLink,
  CheckCircle2,
  XCircle,
  BadgeCheck,
  Banknote,
  Clock,
  Paperclip,
  History,
  Loader2,
  Check,
  Lock,
  RotateCcw,
  Pencil,
  Trash2,
  FileCheck2,
  ArrowUpRight,
  ShoppingCart,
  CreditCard,
  Star,
  ShieldCheck,
} from 'lucide-react';
import type { ReviewAction } from '../lib/api';
import {
  PAYMENT_METHOD_LABELS,
  REQUEST_TYPE_META,
  STATUS_META,
  formatDate,
  formatDateTime,
  formatPHP,
  getBossWaitReason,
  getCashAdvanceLiquidationState,
  getPurchaseRequestPaymentState,
  getSubtypeLabel,
  isReadyForBoss,
} from '../lib/constants';
import { supabase } from '../lib/supabase';
import {
  HIGH_VALUE_APPROVAL_THRESHOLD_PHP,
  logSecurityEvent,
  requiresHighValueConfirmation,
} from '../lib/security';
import { useAuth } from '../contexts/AuthContext';
import { useAppData } from '../contexts/DataContext';
import { useToast } from '../contexts/ToastContext';
import { SignatureDisplay } from './SignaturePad';
import type {
  FormRequest,
  RequestActivityLog,
  RequestAttachment,
  UserRole,
} from '../types/database';

interface DigitalFormModalProps {
  request: FormRequest | null;
  portalContext: UserRole;
  onClose: () => void;
  onEditRequest?: (req: FormRequest) => void;
  onLiquidateAdvance?: (ca: FormRequest) => void;
  onFilePaymentForPr?: (pr: FormRequest) => void;
  onInspectRequest?: (req: FormRequest) => void;
}

export function DigitalFormModal({
  request,
  portalContext,
  onClose,
  onEditRequest,
  onLiquidateAdvance,
  onFilePaymentForPr,
  onInspectRequest,
}: DigitalFormModalProps) {
  const { hasMfaEnrolled, mfaFactorId } = useAuth();
  const {
    activeProfile: profile,
    requests: allRequests,
    getAttachments,
    getActivityLogs,
    performReview,
    deleteDraft,
  } = useAppData();
  const { toast } = useToast();
  const [attachments, setAttachments] = useState<(RequestAttachment & { signedUrl?: string })[]>(
    []
  );
  const [logs, setLogs] = useState<RequestActivityLog[]>([]);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [remarks, setRemarks] = useState('');
  const [disbursementRef, setDisbursementRef] = useState('');
  const [submitting, setSubmitting] = useState<ReviewAction | null>(null);
  const [pendingStepUpAction, setPendingStepUpAction] = useState<ReviewAction | null>(null);
  const [stepUpSecret, setStepUpSecret] = useState('');
  const [stepUpError, setStepUpError] = useState<string | null>(null);
  const [verifyingStepUp, setVerifyingStepUp] = useState(false);

  useEffect(() => {
    if (!request) return;
    setRemarks('');
    setDisbursementRef(request.disbursement_reference ?? '');
    setPendingStepUpAction(null);
    setStepUpSecret('');
    setStepUpError(null);
    setLoadingDetails(true);
    Promise.all([getAttachments(request.id), getActivityLogs(request.id)])
      .then(([att, act]) => {
        setAttachments(att);
        setLogs(act);
      })
      .catch((err) => console.error(err))
      .finally(() => setLoadingDetails(false));
  }, [request, getAttachments, getActivityLogs]);

  if (!request) return null;

  const meta = REQUEST_TYPE_META[request.request_type];
  const isOwner = profile?.id === request.employee_id;
  const isBossLocked = request.boss_status === 'approved';
  const isDraft = request.status === 'draft';
  const isNeedsRevision = request.status === 'needs_revision';
  const readyForBoss = isReadyForBoss(request);
  const bossWaitReason = getBossWaitReason(request);
  const isOpen =
    !isBossLocked && ['pending', 'hr_endorsed', 'accounting_verified'].includes(request.status);

  const caLiquidationState =
    request.request_type === 'cash_advance'
      ? getCashAdvanceLiquidationState(request, allRequests)
      : null;

  const parentCashAdvance =
    request.request_type === 'liquidation' && request.parent_request_id
      ? allRequests.find((r) => r.id === request.parent_request_id) ?? null
      : null;

  const prPaymentState =
    request.request_type === 'purchase_request'
      ? getPurchaseRequestPaymentState(request, allRequests)
      : null;

  const parentPurchaseRequest =
    request.request_type === 'payment_request' && request.parent_request_id
      ? allRequests.find((r) => r.id === request.parent_request_id) ?? null
      : null;

  // Strict sequential routing: HR clears HR forms first, Accounting clears Money forms first, ONLY THEN Boss signs off
  const canHrAct =
    !isBossLocked &&
    portalContext === 'hr' &&
    profile?.role === 'hr' &&
    ['leave', 'overtime', 'official_business', 'other'].includes(request.request_type) &&
    request.hr_status === 'pending' &&
    !['draft', 'needs_revision', 'cancelled', 'rejected'].includes(request.status);

  const canAccountingAct =
    !isBossLocked &&
    portalContext === 'accounting' &&
    profile?.role === 'accounting' &&
    [
      'reimbursement',
      'cash_advance',
      'liquidation',
      'purchase_request',
      'payment_request',
      'overtime',
    ].includes(request.request_type) &&
    request.accounting_status === 'pending' &&
    !['draft', 'needs_revision', 'cancelled', 'rejected'].includes(request.status);

  const canBossAct =
    !isBossLocked &&
    portalContext === 'boss' &&
    profile?.role === 'boss' &&
    readyForBoss;

  const isBossWaitingOnStage1 =
    !isBossLocked &&
    portalContext === 'boss' &&
    profile?.role === 'boss' &&
    request.boss_status === 'pending' &&
    !['draft', 'needs_revision', 'cancelled', 'rejected'].includes(request.status) &&
    !readyForBoss;

  const executeReviewAction = async (action: ReviewAction, verifiedHighValue = false) => {
    const isReturn =
      action === 'hr_return' || action === 'boss_return' || action === 'accounting_return';

    setSubmitting(action);
    try {
      await performReview({
        requestId: request.id,
        action,
        remarks,
        disbursementReference: disbursementRef,
      });

      if (verifiedHighValue && profile) {
        void logSecurityEvent({
          actorId: profile.id,
          actorEmail: profile.email,
          actorName: profile.full_name,
          actorRole: profile.role,
          eventType: 'high_value_approval',
          severity: 'warning',
          portal: portalContext,
          summary: `${profile.full_name} verified step-up auth for ${action.replace(/_/g, ' ')} on ${request.reference_no} (${formatPHP(request.amount)})`,
          metadata: {
            request_id: request.id,
            reference_no: request.reference_no,
            amount: request.amount,
            action,
            method: hasMfaEnrolled ? 'totp_mfa' : 'password',
          },
        });
      }

      toast(
        action === 'boss_approve'
          ? 'Approved & Locked in History'
          : isReturn
            ? 'Returned to Employee for Revision'
            : action === 'hr_endorse'
              ? 'Approved by HR & Sent to Boss'
              : action === 'accounting_verify' || action === 'accounting_pay'
                ? 'Approved by Accounting & Sent to Boss'
                : 'Digital form updated',
        action === 'boss_approve'
          ? `${request.reference_no} is now permanently archived in History and read-only for everyone.`
          : isReturn
            ? `${request.reference_no} was sent back with your remarks. The employee can edit & resubmit under the same Ref #.`
            : action === 'hr_endorse'
              ? `${request.reference_no} has been forwarded to the Boss Executive for final sign-off.`
              : action === 'accounting_verify' || action === 'accounting_pay'
                ? `${request.reference_no} has been verified and forwarded to the Boss Executive for final sign-off.`
                : `${request.reference_no} status and digital signature stamp have been recorded.`
      );
      onClose();
    } catch (err) {
      toast(
        'Action failed',
        err instanceof Error ? err.message : 'Unable to update this request.',
        'error'
      );
    } finally {
      setSubmitting(null);
    }
  };

  const handleAction = async (action: ReviewAction) => {
    if (isBossLocked) {
      toast(
        'Locked in History',
        'This form has already been approved by the Boss and cannot be edited by anyone.',
        'error'
      );
      return;
    }
    const isReject =
      action === 'hr_reject' || action === 'boss_reject' || action === 'accounting_reject';
    const isReturn =
      action === 'hr_return' || action === 'boss_return' || action === 'accounting_return';

    if ((isReject || isReturn) && !remarks.trim()) {
      toast(
        'Remarks required',
        isReturn
          ? 'Please specify what the employee needs to fix or attach when returning for revision.'
          : 'Please provide a brief reason when rejecting a form.',
        'error'
      );
      return;
    }

    // High-value financial step-up verification (PHP 10,000+)
    if (requiresHighValueConfirmation(request, action)) {
      setPendingStepUpAction(action);
      setStepUpSecret('');
      setStepUpError(null);
      return;
    }

    await executeReviewAction(action, false);
  };

  const handleConfirmStepUp = async (e: FormEvent) => {
    e.preventDefault();
    if (!pendingStepUpAction || !profile) return;
    setStepUpError(null);
    setVerifyingStepUp(true);
    try {
      if (hasMfaEnrolled && mfaFactorId) {
        const cleanCode = stepUpSecret.replace(/\D/g, '');
        if (cleanCode.length !== 6) {
          throw new Error('Enter the 6-digit code from your authenticator app.');
        }
        const { data: ch, error: chErr } = await supabase.auth.mfa.challenge({
          factorId: mfaFactorId,
        });
        if (chErr || !ch) {
          throw new Error(chErr?.message || 'Unable to verify 2FA challenge.');
        }
        const { error: verErr } = await supabase.auth.mfa.verify({
          factorId: mfaFactorId,
          challengeId: ch.id,
          code: cleanCode,
        });
        if (verErr) {
          throw new Error('Incorrect or expired 6-digit code. Please try again.');
        }
      } else {
        if (!stepUpSecret) {
          throw new Error('Enter your account password to confirm this high-value approval.');
        }
        const { error: pwErr } = await supabase.auth.signInWithPassword({
          email: profile.email,
          password: stepUpSecret,
        });
        if (pwErr) {
          throw new Error('Incorrect password. High-value approval was not processed.');
        }
      }

      const confirmedAction = pendingStepUpAction;
      setPendingStepUpAction(null);
      setStepUpSecret('');
      await executeReviewAction(confirmedAction, true);
    } catch (err) {
      setStepUpError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setVerifyingStepUp(false);
    }
  };

  const handleDeleteDraft = async () => {
    try {
      await deleteDraft(request.id);
      toast('Draft deleted', `${request.reference_no} was removed.`, 'info');
      onClose();
    } catch (err) {
      toast('Delete failed', err instanceof Error ? err.message : 'Unable to delete draft.', 'error');
    }
  };

  const stampColor =
    request.status === 'approved' || request.status === 'paid'
      ? 'border-emerald-600 text-emerald-700 bg-emerald-50/80'
      : request.status === 'rejected'
        ? 'border-rose-600 text-rose-700 bg-rose-50/80'
        : request.status === 'needs_revision'
          ? 'border-orange-500 text-orange-800 bg-orange-50/90'
          : request.status === 'draft' || request.status === 'cancelled'
            ? 'border-slate-400 text-slate-600 bg-slate-50'
            : 'border-amber-500 text-amber-800 bg-amber-50/80';

  // Sequential Visual Workflow Pipeline Steps: Submitted -> HR / Accounting First -> Boss Final Sign-Off
  const pipelineSteps = [
    {
      label: isDraft ? 'Saved Draft' : 'Submitted',
      state: isDraft ? ('pending' as const) : ('done' as const),
      sub: isDraft
        ? 'Not submitted yet'
        : (request.revision_count ?? 0) > 0
          ? `Rev #${request.revision_count} · ${formatDate(request.updated_at)}`
          : formatDate(request.created_at),
    },
    ...(request.hr_status !== 'not_required'
      ? [
          {
            label: 'HR Approval',
            state:
              request.hr_status === 'approved' || request.hr_status === 'endorsed'
                ? ('done' as const)
                : request.hr_status === 'rejected'
                  ? ('rejected' as const)
                  : request.hr_status === 'revision_requested'
                    ? ('revision' as const)
                    : ('pending' as const),
            sub:
              request.hr_status === 'pending'
                ? 'Step 1 · Awaiting HR'
                : request.hr_status === 'endorsed'
                  ? 'Approved · Sent to Boss'
                  : request.hr_status === 'revision_requested'
                    ? 'Returned for Revision'
                    : request.hr_status,
          },
        ]
      : []),
    ...(request.accounting_status !== 'not_required'
      ? [
          {
            label: 'Accounting Approval',
            state:
              request.accounting_status === 'paid' || request.accounting_status === 'verified'
                ? ('done' as const)
                : request.accounting_status === 'rejected'
                  ? ('rejected' as const)
                  : request.accounting_status === 'revision_requested'
                    ? ('revision' as const)
                    : ('pending' as const),
            sub:
              request.accounting_status === 'pending'
                ? 'Step 1 · Awaiting Finance'
                : request.accounting_status === 'verified' || request.accounting_status === 'paid'
                  ? 'Approved · Sent to Boss'
                  : request.accounting_status === 'revision_requested'
                    ? 'Returned for Revision'
                    : request.accounting_status,
          },
        ]
      : []),
    {
      label: 'Boss Final Sign-Off',
      state:
        request.boss_status === 'approved'
          ? ('done' as const)
          : request.boss_status === 'rejected'
            ? ('rejected' as const)
            : request.boss_status === 'revision_requested'
              ? ('revision' as const)
              : ('pending' as const),
      sub:
        request.boss_status === 'approved'
          ? 'Locked in History'
          : request.boss_status === 'revision_requested'
            ? 'Returned for Revision'
            : request.boss_status === 'pending'
              ? readyForBoss
                ? 'Ready for Boss'
                : bossWaitReason ?? 'Waiting Step 1'
              : request.boss_status,
    },
  ];

  const showHrSignOff = request.hr_status !== 'not_required';
  const showAcctSignOff = request.accounting_status !== 'not_required';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#040812]/78 p-0 pt-4 backdrop-blur-md sm:items-center sm:p-6 print:static print:block print:bg-transparent print:p-0"
      style={{ fontFamily: 'var(--font-sans)' }}
    >
      <div className="print-slip-container mq-navy-modal relative flex max-h-[94dvh] w-full max-w-4xl flex-col overflow-hidden rounded-t-[26px] border border-[#dfd5c5] bg-white shadow-[0_28px_70px_rgba(3,8,20,0.68)] sm:max-h-[90dvh] sm:rounded-[28px] print:max-h-none print:overflow-visible print:rounded-none print:border-0 print:shadow-none">
        {/* Minimal Sticky Top Sheet Header (Hidden on Print) */}
        <div className="no-print flex shrink-0 items-center justify-between gap-3 border-b border-[#dfd5c5] bg-[#f4efe6] px-4 py-3 sm:px-6">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="truncate font-mono text-[13px] font-semibold tracking-tight text-[#0d1c36]">
                {request.reference_no}
              </span>
              <span className="text-[#8a8478]" aria-hidden="true">
                ·
              </span>
              <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-[#0d1c36]">
                <span className={`h-1.5 w-1.5 rounded-full ${STATUS_META[request.status].dotClass}`} />
                {STATUS_META[request.status].label}
              </span>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] font-medium text-[#646159]">
              <span>{meta.shortLabel}</span>
              {isBossLocked && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <Lock className="h-2.5 w-2.5" />
                    Locked
                  </span>
                </>
              )}
              {request.priority === 'urgent' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-rose-700">Urgent</span>
                </>
              )}
              {(request.revision_count ?? 0) > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-orange-800">
                    Rev #{request.revision_count}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#dfd5c5] bg-[#fdfbf7] px-2.5 text-xs font-medium text-[#0f2344] transition hover:border-[#163362] sm:px-3"
            >
              <Printer className="h-3.5 w-3.5" />
              <span className="sm:hidden">Print</span>
              <span className="hidden sm:inline">Print PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[#5c5951] transition hover:bg-[#ede6d8] hover:text-[#0d1c36]"
              aria-label="Close modal"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Official Paperless Digital Document Slip (Scrollable Body) */}
        <div className="flex-1 overflow-y-auto p-4 pb-[calc(24px+env(safe-area-inset-bottom))] sm:p-8 print:overflow-visible print:p-0">
          {/* Corporate Letterhead */}
          <div className="border-b-2 border-[#0f2344] pb-4 sm:pb-5">
            {/* Mobile Row 1: Logo + Status Stamp side-by-side; Desktop: Full horizontal letterhead */}
            <div className="flex flex-col justify-between gap-3.5 sm:flex-row sm:items-center">
              <div className="flex items-center justify-between gap-3 sm:justify-start sm:gap-3.5">
                <div className="shrink-0">
                  <img
                    src="./brand/mediq-logo-white.png"
                    alt="MediQ Pharma"
                    className="mq-logo-dark h-7 w-auto object-contain sm:h-9"
                  />
                  <img
                    src="./brand/mediq-logo-official.png"
                    alt="MediQ Pharma"
                    className="mq-logo-light h-7 w-auto object-contain sm:h-9"
                  />
                </div>
                <div className="hidden border-l border-[#dfd5c5] pl-3.5 sm:block">
                  <p className="text-[11px] font-bold tracking-widest text-[#163362] uppercase">
                    Official Paperless Digital Form
                  </p>
                  <h2 className="text-xl font-extrabold text-[#0d1c36]">{meta.label}</h2>
                  <p className="text-xs text-[#646159]">
                    Form Code:{' '}
                    <span className="font-mono font-semibold text-[#0f2344]">{meta.formCode}</span> ·
                    Filed {formatDateTime(request.created_at)}
                  </p>
                </div>
                {/* Mobile Status Stamp aligned opposite Logo */}
                <div
                  className={`rounded-xl border-2 px-2.5 py-1 text-center font-mono text-[11px] font-extrabold tracking-widest uppercase sm:hidden ${stampColor}`}
                >
                  {request.status.replace('_', ' ')}
                </div>
              </div>

              {/* Mobile Title & Form Code Block (Clean full-width row below logo) */}
              <div className="sm:hidden">
                <p className="text-[10px] font-bold tracking-[0.12em] text-[#163362] uppercase">
                  Official Paperless Digital Form
                </p>
                <h2 className="mt-0.5 text-lg font-extrabold tracking-[-0.02em] text-[#0d1c36]">
                  {meta.label}
                </h2>
                <p className="mt-0.5 text-[11.5px] text-[#646159]">
                  <span className="font-mono font-semibold text-[#0f2344]">{meta.formCode}</span> ·
                  Filed {formatDateTime(request.created_at)}
                </p>
              </div>

              {/* Desktop Right Stamp + REF */}
              <div className="hidden flex-col items-end sm:flex">
                <div
                  className={`rounded-xl border-2 px-3 py-1 text-center font-mono text-xs font-extrabold tracking-widest uppercase ${stampColor}`}
                >
                  {request.status.replace('_', ' ')}
                </div>
                <p className="mt-1.5 font-mono text-xs font-semibold text-[#0f2344]">
                  REF: {request.reference_no}
                </p>
              </div>
            </div>
          </div>

          {/* Visual Approval Progress Pipeline */}
          <div className="no-print mt-4 rounded-2xl border border-[#dfd5c5] bg-[#f4efe6]/70 px-3.5 py-3.5 sm:mt-5 sm:px-4">
            <div className="grid grid-cols-1 gap-3 sm:flex sm:items-center sm:justify-between sm:gap-2">
              {pipelineSteps.map((step, index) => (
                <div key={step.label} className="flex flex-1 items-center">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                        step.state === 'done'
                          ? 'bg-gradient-to-b from-[#163362] to-[#071329] text-[#f7f2e8] shadow-xs'
                          : step.state === 'rejected'
                            ? 'bg-rose-600 text-white'
                            : step.state === 'revision'
                              ? 'bg-orange-500 text-white'
                              : 'border border-[#d5c6ac] bg-[#fdfbf7] text-[#8a6823]'
                      }`}
                    >
                      {step.state === 'done' ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : step.state === 'rejected' ? (
                        <X className="h-3.5 w-3.5" />
                      ) : step.state === 'revision' ? (
                        <RotateCcw className="h-3.5 w-3.5" />
                      ) : (
                        index + 1
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#0d1c36]">{step.label}</p>
                      <p className="text-[11px] font-medium text-[#646159] capitalize">
                        {step.sub}
                      </p>
                    </div>
                  </div>
                  {index < pipelineSteps.length - 1 && (
                    <div
                      className={`mx-3 hidden h-0.5 flex-1 rounded-full sm:block ${
                        step.state === 'done' ? 'bg-[#163362]' : 'bg-[#dfd5c5]'
                      }`}
                    />
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Employee Summary */}
          <div className="mt-4 grid grid-cols-2 gap-x-3.5 gap-y-3.5 rounded-xl border border-slate-200 bg-white p-3.5 sm:grid-cols-2 sm:gap-4 sm:p-4 lg:grid-cols-4">
            <div className="min-w-0">
              <p className="text-[10.5px] font-semibold tracking-wider text-slate-500 uppercase sm:text-[11px]">
                Employee Name
              </p>
              <p className="mt-0.5 truncate text-sm font-bold text-slate-900">
                {request.employee?.full_name ?? 'Employee'}
              </p>
              <p className="truncate text-[11px] text-slate-500 sm:text-xs">
                {request.employee?.email}
              </p>
            </div>
            <div className="min-w-0">
              <p className="text-[10.5px] font-semibold tracking-wider text-slate-500 uppercase sm:text-[11px]">
                Employee ID
              </p>
              <p className="mt-0.5 font-mono text-sm font-bold text-slate-900">
                {request.employee?.employee_code ?? '—'}
              </p>
              <p className="truncate text-[11px] text-slate-500 sm:text-xs">
                {request.employee?.position}
              </p>
            </div>
            <div className="min-w-0">
              <p className="text-[10.5px] font-semibold tracking-wider text-slate-500 uppercase sm:text-[11px]">
                Department
              </p>
              <p className="mt-0.5 truncate text-sm font-bold text-slate-900">
                {request.employee?.department ?? '—'}
              </p>
              <p className="truncate text-[11px] text-slate-500 sm:text-xs">
                Routed: {meta.routedTo}
              </p>
            </div>
            <div className="min-w-0">
              <p className="text-[10.5px] font-semibold tracking-wider text-slate-500 uppercase sm:text-[11px]">
                Category
              </p>
              <p className="mt-0.5 truncate text-sm font-bold text-slate-900">
                {getSubtypeLabel(request.request_type, request.subtype)}
              </p>
              <p className="text-[11px] text-slate-500 sm:text-xs">
                Priority: {request.priority.toUpperCase()}
              </p>
            </div>
          </div>

          {/* Subject & Structured Details */}
          <div className="mt-5 space-y-4">
            <div>
              <p className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                Subject / Purpose
              </p>
              <h3 className="mt-0.5 text-base font-bold text-slate-900">{request.title}</h3>
              {request.description && (
                <p className="mt-1.5 whitespace-pre-wrap rounded-xl border border-slate-100 bg-slate-50/60 p-3.5 text-sm leading-relaxed text-slate-700">
                  {request.description}
                </p>
              )}
            </div>

            {/* Form-Specific Details Grid — Only displays fields belonging to this exact form */}
            {request.request_type === 'leave' && (
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-4">
                {request.start_date && (
                  <div>
                    <p className="text-[11px] font-semibold text-slate-500 uppercase">Leave Start</p>
                    <p className="mt-0.5 text-sm font-semibold text-slate-900">
                      {formatDate(request.start_date)}
                    </p>
                  </div>
                )}
                {request.end_date && (
                  <div>
                    <p className="text-[11px] font-semibold text-slate-500 uppercase">Leave End</p>
                    <p className="mt-0.5 text-sm font-semibold text-slate-900">
                      {formatDate(request.end_date)}
                    </p>
                  </div>
                )}
                {request.total_days != null && (
                  <div>
                    <p className="text-[11px] font-semibold text-slate-500 uppercase">Total Days</p>
                    <p className="mt-0.5 text-sm font-bold text-sky-700">
                      {request.total_days} {Number(request.total_days) === 1 ? 'day' : 'days'}
                      {request.metadata?.half_day ? ` (${request.metadata.half_day_period})` : ''}
                    </p>
                  </div>
                )}
                {request.metadata?.leave_pay_type && (
                  <div>
                    <p className="text-[11px] font-semibold text-slate-500 uppercase">Pay Type</p>
                    <p className="mt-0.5 text-sm font-semibold text-slate-900">
                      {request.metadata.leave_pay_type === 'with_pay'
                        ? 'With Pay'
                        : 'Without Pay (LWOP)'}
                    </p>
                  </div>
                )}
                {request.metadata?.return_to_work_date && (
                  <div>
                    <p className="text-[11px] font-semibold text-slate-500 uppercase">
                      Return to Work
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-slate-900">
                      {formatDate(request.metadata.return_to_work_date)}
                    </p>
                  </div>
                )}
                {request.metadata?.cover_person && (
                  <div className="col-span-2">
                    <p className="text-[11px] font-semibold text-slate-500 uppercase">
                      Work Handover / Reliever
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-slate-900">
                      {request.metadata.cover_person}
                    </p>
                  </div>
                )}
                {request.metadata?.contact_during_leave && (
                  <div>
                    <p className="text-[11px] font-semibold text-slate-500 uppercase">
                      Emergency Contact
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-slate-900">
                      {request.metadata.contact_during_leave}
                    </p>
                  </div>
                )}
                {request.metadata?.handover_notes && (
                  <div className="col-span-2 sm:col-span-4">
                    <p className="text-[11px] font-semibold text-slate-500 uppercase">
                      Surgical Cases / Work Handover Checklist
                    </p>
                    <p className="mt-0.5 text-sm font-medium text-slate-800">
                      {request.metadata.handover_notes}
                    </p>
                  </div>
                )}
              </div>
            )}

            {request.request_type === 'overtime' && (
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-4">
                {request.start_date && (
                  <div>
                    <p className="text-[11px] font-semibold text-slate-500 uppercase">
                      Overtime Date
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-slate-900">
                      {formatDate(request.start_date)}
                    </p>
                  </div>
                )}
                {request.start_time && request.end_time && (
                  <div>
                    <p className="text-[11px] font-semibold text-slate-500 uppercase">
                      Time Window
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-slate-900">
                      {request.start_time.slice(0, 5)} – {request.end_time.slice(0, 5)}
                    </p>
                  </div>
                )}
                {request.total_hours != null && (
                  <div>
                    <p className="text-[11px] font-semibold text-slate-500 uppercase">
                      Net OT Hours
                    </p>
                    <p className="mt-0.5 text-sm font-bold text-indigo-700">
                      {request.total_hours} hrs
                    </p>
                  </div>
                )}
                {request.metadata?.ot_filing_mode && (
                  <div>
                    <p className="text-[11px] font-semibold text-slate-500 uppercase">OT Filing</p>
                    <p className="mt-0.5 text-sm font-semibold text-slate-900">
                      {request.metadata.ot_filing_mode === 'pre_approval'
                        ? 'Pre-Approval'
                        : 'Rendered (Post-OT)'}
                    </p>
                  </div>
                )}
                {request.metadata?.dole_rate_label && (
                  <div>
                    <p className="text-[11px] font-semibold text-indigo-700 uppercase">
                      PH DOLE Rate
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-indigo-900">
                      {request.metadata.dole_rate_label}
                    </p>
                  </div>
                )}
                {request.metadata?.payroll_cutoff && (
                  <div>
                    <p className="text-[11px] font-semibold text-slate-500 uppercase">
                      Payroll Cutoff
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-slate-900">
                      {request.metadata.payroll_cutoff}
                    </p>
                  </div>
                )}
                {request.metadata?.break_minutes != null && Number(request.metadata.break_minutes) > 0 && (
                  <div>
                    <p className="text-[11px] font-semibold text-slate-500 uppercase">
                      Break Deducted
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-slate-900">
                      {request.metadata.break_minutes} mins
                    </p>
                  </div>
                )}
                {request.metadata?.deliverable_ref && (
                  <div className="col-span-2">
                    <p className="text-[11px] font-semibold text-slate-500 uppercase">
                      Deliverable / Reference #
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-slate-900">
                      {request.metadata.deliverable_ref}
                    </p>
                  </div>
                )}
                {request.disbursement_reference && (
                  <div className="col-span-2">
                    <p className="text-[11px] font-semibold text-emerald-700 uppercase">
                      Payroll Ref #
                    </p>
                    <p className="mt-0.5 font-mono text-sm font-bold text-emerald-800">
                      {request.disbursement_reference}
                      {request.paid_at ? ` (${formatDate(request.paid_at)})` : ''}
                    </p>
                  </div>
                )}
              </div>
            )}

            {request.request_type === 'reimbursement' && (
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-4">
                <div>
                  <p className="text-[11px] font-semibold text-slate-500 uppercase">
                    Total Claimed
                  </p>
                  <p className="mt-0.5 text-base font-extrabold text-emerald-700">
                    {formatPHP(request.amount)}
                  </p>
                </div>
                {request.metadata?.cost_center && (
                  <div>
                    <p className="text-[11px] font-semibold text-slate-500 uppercase">
                      Cost Center
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-slate-900">
                      {request.metadata.cost_center}
                    </p>
                  </div>
                )}
                {request.metadata?.charge_to_account && (
                  <div>
                    <p className="text-[11px] font-semibold text-slate-500 uppercase">
                      Hospital / Account
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-slate-900">
                      {request.metadata.charge_to_account}
                    </p>
                  </div>
                )}
                {request.payment_method && (
                  <div>
                    <p className="text-[11px] font-semibold text-slate-500 uppercase">
                      Preferred Payout
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-slate-900">
                      {PAYMENT_METHOD_LABELS[request.payment_method] ?? request.payment_method}
                    </p>
                  </div>
                )}
                {request.metadata?.bank_or_gcash_details && (
                  <div className="col-span-2">
                    <p className="text-[11px] font-semibold text-slate-500 uppercase">
                      Payout Account Details
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-slate-900">
                      {request.metadata.bank_or_gcash_details}
                    </p>
                  </div>
                )}
                {request.disbursement_reference && (
                  <div className="col-span-2">
                    <p className="text-[11px] font-semibold text-emerald-700 uppercase">
                      Disbursement / Payment Ref #
                    </p>
                    <p className="mt-0.5 font-mono text-sm font-bold text-emerald-800">
                      {request.disbursement_reference}
                      {request.paid_at ? ` (${formatDate(request.paid_at)})` : ''}
                    </p>
                  </div>
                )}
              </div>
            )}

            {request.request_type === 'official_business' && (
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-4">
                {request.start_date && (
                  <div>
                    <p className="text-[11px] font-semibold text-slate-500 uppercase">OB Start</p>
                    <p className="mt-0.5 text-sm font-semibold text-slate-900">
                      {formatDate(request.start_date)}
                    </p>
                  </div>
                )}
                {request.end_date && (
                  <div>
                    <p className="text-[11px] font-semibold text-slate-500 uppercase">OB End</p>
                    <p className="mt-0.5 text-sm font-semibold text-slate-900">
                      {formatDate(request.end_date)}
                    </p>
                  </div>
                )}
                {request.total_days != null && (
                  <div>
                    <p className="text-[11px] font-semibold text-slate-500 uppercase">Total Days</p>
                    <p className="mt-0.5 text-sm font-bold text-cyan-700">
                      {request.total_days} {Number(request.total_days) === 1 ? 'day' : 'days'}
                    </p>
                  </div>
                )}
                {request.start_time && request.end_time && (
                  <div>
                    <p className="text-[11px] font-semibold text-slate-500 uppercase">
                      Field Window
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-slate-900">
                      {request.start_time.slice(0, 5)} – {request.end_time.slice(0, 5)}
                    </p>
                  </div>
                )}
                {request.destination && (
                  <div className="col-span-2">
                    <p className="text-[11px] font-semibold text-slate-500 uppercase">
                      Area / Territory
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-slate-900">
                      {request.destination}
                    </p>
                  </div>
                )}
                {request.metadata?.transportation_mode && (
                  <div className="col-span-2">
                    <p className="text-[11px] font-semibold text-slate-500 uppercase">
                      Transportation
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-slate-900">
                      {request.metadata.transportation_mode}
                      {request.metadata.vehicle_plate_no
                        ? ` · Plate: ${request.metadata.vehicle_plate_no}`
                        : ''}
                    </p>
                  </div>
                )}
                {request.metadata?.dtr_attendance_credit && (
                  <div className="col-span-2">
                    <p className="text-[11px] font-semibold text-cyan-700 uppercase">
                      HR DTR Attendance Credit
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-slate-900">
                      {request.metadata.dtr_attendance_credit === 'full_day_ob'
                        ? 'Full Workday OB (No Biometric Punch Needed)'
                        : 'Partial Day OB (Office Punch Required)'}
                    </p>
                  </div>
                )}
              </div>
            )}

            {request.request_type === 'cash_advance' && (
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-4">
                <div>
                  <p className="text-[11px] font-semibold text-slate-500 uppercase">
                    Cash Advance Total
                  </p>
                  <p className="mt-0.5 text-base font-extrabold text-amber-800">
                    {formatPHP(request.amount)}
                  </p>
                </div>
                {(request.metadata?.date_needed || request.start_date) && (
                  <div>
                    <p className="text-[11px] font-semibold text-slate-500 uppercase">
                      Date Needed
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-slate-900">
                      {formatDate(request.metadata?.date_needed || request.start_date)}
                    </p>
                  </div>
                )}
                {request.metadata?.liquidation_date && (
                  <div>
                    <p className="text-[11px] font-semibold text-slate-500 uppercase">
                      Target Liquidation
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-slate-900">
                      {formatDate(request.metadata.liquidation_date)}
                    </p>
                  </div>
                )}
                {request.destination && (
                  <div>
                    <p className="text-[11px] font-semibold text-slate-500 uppercase">
                      Trip / Activity Location
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-slate-900">
                      {request.destination}
                    </p>
                  </div>
                )}
                {request.payment_method && (
                  <div>
                    <p className="text-[11px] font-semibold text-slate-500 uppercase">
                      Release Mode
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-slate-900">
                      {PAYMENT_METHOD_LABELS[request.payment_method] ?? request.payment_method}
                    </p>
                  </div>
                )}
                {request.metadata?.bank_or_gcash_details && (
                  <div className="col-span-2">
                    <p className="text-[11px] font-semibold text-slate-500 uppercase">
                      Release Account Details
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-slate-900">
                      {request.metadata.bank_or_gcash_details}
                    </p>
                  </div>
                )}
                {request.disbursement_reference && (
                  <div className="col-span-2">
                    <p className="text-[11px] font-semibold text-emerald-700 uppercase">
                      Disbursement Ref #
                    </p>
                    <p className="mt-0.5 font-mono text-sm font-bold text-emerald-800">
                      {request.disbursement_reference}
                      {request.paid_at ? ` (${formatDate(request.paid_at)})` : ''}
                    </p>
                  </div>
                )}
              </div>
            )}

            {request.request_type === 'other' && (
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-4">
                {request.start_date && (
                  <div>
                    <p className="text-[11px] font-semibold text-slate-500 uppercase">
                      Effective / Needed Date
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-slate-900">
                      {formatDate(request.start_date)}
                    </p>
                  </div>
                )}
                {request.end_date && (
                  <div>
                    <p className="text-[11px] font-semibold text-slate-500 uppercase">End Date</p>
                    <p className="mt-0.5 text-sm font-semibold text-slate-900">
                      {formatDate(request.end_date)}
                    </p>
                  </div>
                )}
                {request.start_time && request.end_time && (
                  <div>
                    <p className="text-[11px] font-semibold text-slate-500 uppercase">
                      Undertime Window
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-slate-900">
                      {request.start_time.slice(0, 5)} – {request.end_time.slice(0, 5)}
                    </p>
                  </div>
                )}
                {request.total_hours != null && (
                  <div>
                    <p className="text-[11px] font-semibold text-slate-500 uppercase">
                      Undertime Hours
                    </p>
                    <p className="mt-0.5 text-sm font-bold text-slate-900">
                      {request.total_hours} hrs
                    </p>
                  </div>
                )}
                {request.metadata?.coe_purpose && (
                  <>
                    <div>
                      <p className="text-[11px] font-semibold text-slate-500 uppercase">
                        COE Purpose
                      </p>
                      <p className="mt-0.5 text-sm font-semibold text-slate-900">
                        {request.metadata.coe_purpose}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-semibold text-slate-500 uppercase">
                        Include Salary
                      </p>
                      <p className="mt-0.5 text-sm font-semibold text-slate-900">
                        {request.metadata.coe_with_compensation
                          ? 'Yes (With Compensation)'
                          : 'No (Basic COE)'}
                      </p>
                    </div>
                    {request.metadata.coe_addressed_to && (
                      <div>
                        <p className="text-[11px] font-semibold text-slate-500 uppercase">
                          Addressed To
                        </p>
                        <p className="mt-0.5 text-sm font-semibold text-slate-900">
                          {request.metadata.coe_addressed_to}
                        </p>
                      </div>
                    )}
                    {request.metadata.coe_format && (
                      <div>
                        <p className="text-[11px] font-semibold text-slate-500 uppercase">
                          Delivery Format
                        </p>
                        <p className="mt-0.5 text-sm font-semibold text-slate-900">
                          {request.metadata.coe_format === 'digital_pdf'
                            ? 'Signed Digital PDF'
                            : 'Printed Hard Copy'}
                        </p>
                      </div>
                    )}
                  </>
                )}
                {request.metadata?.schedule_work_mode && (
                  <>
                    <div>
                      <p className="text-[11px] font-semibold text-slate-500 uppercase">
                        Work Mode
                      </p>
                      <p className="mt-0.5 text-sm font-semibold text-slate-900 uppercase">
                        {request.metadata.schedule_work_mode.replace('_', ' ')}
                      </p>
                    </div>
                    {request.metadata.current_schedule && (
                      <div>
                        <p className="text-[11px] font-semibold text-slate-500 uppercase">
                          Current Shift
                        </p>
                        <p className="mt-0.5 text-sm font-semibold text-slate-900">
                          {request.metadata.current_schedule}
                        </p>
                      </div>
                    )}
                    {request.metadata.requested_schedule && (
                      <div className="col-span-2">
                        <p className="text-[11px] font-semibold text-sky-700 uppercase">
                          Requested Shift
                        </p>
                        <p className="mt-0.5 text-sm font-bold text-slate-900">
                          {request.metadata.requested_schedule}
                        </p>
                      </div>
                    )}
                  </>
                )}
                {request.metadata?.payroll_doc_type && (
                  <>
                    <div className="col-span-2">
                      <p className="text-[11px] font-semibold text-slate-500 uppercase">
                        Requested HR/Payroll Document
                      </p>
                      <p className="mt-0.5 text-sm font-semibold text-slate-900">
                        {request.metadata.payroll_doc_type}
                      </p>
                    </div>
                    {request.metadata.payroll_coverage_period && (
                      <div className="col-span-2">
                        <p className="text-[11px] font-semibold text-slate-500 uppercase">
                          Coverage / Tax Year
                        </p>
                        <p className="mt-0.5 text-sm font-semibold text-slate-900">
                          {request.metadata.payroll_coverage_period}
                        </p>
                      </div>
                    )}
                  </>
                )}
                {request.metadata?.supply_category && (
                  <>
                    <div className="col-span-2">
                      <p className="text-[11px] font-semibold text-slate-500 uppercase">
                        IT / Supply Category
                      </p>
                      <p className="mt-0.5 text-sm font-semibold text-slate-900">
                        {request.metadata.supply_category}
                      </p>
                    </div>
                    {request.metadata.supply_quantity && (
                      <div className="col-span-2">
                        <p className="text-[11px] font-semibold text-slate-500 uppercase">
                          Quantity / Spec
                        </p>
                        <p className="mt-0.5 text-sm font-semibold text-slate-900">
                          {request.metadata.supply_quantity}
                        </p>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* Cash Advance Liquidation (MQ-FIN-03) Executive Settlement Card */}
            {request.request_type === 'liquidation' && (
              <div className="overflow-hidden rounded-2xl border border-teal-200 bg-gradient-to-br from-teal-50/80 via-white to-[#f4efe6]/70 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="grid h-8 w-8 place-items-center rounded-xl bg-teal-700 text-white">
                      <FileCheck2 className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-[11px] font-bold tracking-wider text-teal-800 uppercase">
                        Liquidation Report Settlement (MQ-FIN-03)
                      </p>
                      <p className="text-xs text-slate-600">
                        {request.metadata?.parent_ca_reference
                          ? `Linked Advance: ${request.metadata.parent_ca_reference}`
                          : 'Manual Cash Advance Settlement'}
                        {request.metadata?.parent_ca_title
                          ? ` — ${request.metadata.parent_ca_title}`
                          : ''}
                      </p>
                    </div>
                  </div>
                  {parentCashAdvance && onInspectRequest && (
                    <button
                      type="button"
                      onClick={() => onInspectRequest(parentCashAdvance)}
                      className="no-print inline-flex cursor-pointer items-center gap-1 rounded-full border border-teal-300 bg-white px-3 py-1 text-xs font-bold text-teal-800 transition hover:bg-teal-50"
                    >
                      Open {parentCashAdvance.reference_no}
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
                    <p className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                      Cash Advanced
                    </p>
                    <p className="mt-0.5 text-base font-extrabold text-slate-900">
                      {formatPHP(request.metadata?.cash_advanced_amount ?? 0)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
                    <p className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                      Total Liquidated Receipts
                    </p>
                    <p className="mt-0.5 text-base font-extrabold text-[#163362]">
                      {formatPHP(request.metadata?.total_liquidated_amount ?? request.amount ?? 0)}
                    </p>
                  </div>
                  <div
                    className={`rounded-xl border px-3.5 py-2.5 ${
                      request.metadata?.settlement_direction === 'refund_to_company'
                        ? 'border-amber-300 bg-amber-50 text-amber-950'
                        : request.metadata?.settlement_direction === 'reimburse_employee'
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                          : 'border-teal-300 bg-teal-50 text-teal-950'
                    }`}
                  >
                    <p className="text-[10px] font-bold tracking-wider uppercase opacity-80">
                      {request.metadata?.settlement_direction === 'refund_to_company'
                        ? 'Refund Due to Company'
                        : request.metadata?.settlement_direction === 'reimburse_employee'
                          ? 'Excess Payable to Employee'
                          : 'Exact Match'}
                    </p>
                    <p className="mt-0.5 text-base font-extrabold">
                      {formatPHP(request.metadata?.net_settlement_amount ?? 0)}
                    </p>
                  </div>
                </div>

                {(request.metadata?.refund_method ||
                  request.metadata?.refund_reference ||
                  request.metadata?.cost_center ||
                  request.metadata?.trip_or_event_location ||
                  request.metadata?.bank_or_gcash_details ||
                  request.disbursement_reference) && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-700">
                    {request.metadata?.cost_center && (
                      <span>
                        <strong>Cost Center:</strong> {request.metadata.cost_center}
                      </span>
                    )}
                    {request.metadata?.trip_or_event_location && (
                      <span>
                        <strong>Location:</strong> {request.metadata.trip_or_event_location}
                      </span>
                    )}
                    {request.metadata?.refund_method && (
                      <span>
                        <strong>Refund Method:</strong> {request.metadata.refund_method}
                      </span>
                    )}
                    {request.metadata?.refund_reference && (
                      <span>
                        <strong>Transfer / Deposit Ref #:</strong>{' '}
                        <span className="font-semibold">{request.metadata.refund_reference}</span>
                      </span>
                    )}
                    {request.metadata?.settlement_direction === 'reimburse_employee' &&
                      request.metadata?.bank_or_gcash_details && (
                        <span>
                          <strong>Excess Payout:</strong>{' '}
                          {request.payment_method
                            ? `${PAYMENT_METHOD_LABELS[request.payment_method] ?? request.payment_method} · `
                            : ''}
                          {request.metadata.bank_or_gcash_details}
                        </span>
                      )}
                    {request.disbursement_reference && (
                      <span className="font-bold text-emerald-800">
                        Disbursement Ref #: {request.disbursement_reference}
                        {request.paid_at ? ` (${formatDate(request.paid_at)})` : ''}
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Cash Advance (MQ-FIN-02) Live Liquidation Status Banner */}
            {request.request_type === 'cash_advance' && caLiquidationState && !isDraft && (
              <div
                className={`no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-3.5 text-xs ${
                  caLiquidationState.status === 'liquidated'
                    ? 'border-teal-200 bg-teal-50 text-teal-950'
                    : caLiquidationState.status === 'overdue'
                      ? 'border-rose-200 bg-rose-50 text-rose-950'
                      : caLiquidationState.status === 'in_progress'
                        ? 'border-sky-200 bg-sky-50 text-sky-950'
                        : 'border-amber-200 bg-amber-50 text-amber-950'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <FileCheck2 className="h-4.5 w-4.5 shrink-0" />
                  <div>
                    <p className="font-bold tracking-wide uppercase">
                      {caLiquidationState.status === 'liquidated'
                        ? `Liquidated · ${caLiquidationState.liquidation?.reference_no}`
                        : caLiquidationState.status === 'overdue'
                          ? `Liquidation Overdue by ${caLiquidationState.daysOverdue} day${caLiquidationState.daysOverdue === 1 ? '' : 's'}`
                          : caLiquidationState.status === 'in_progress'
                            ? `Liquidation In Review · ${caLiquidationState.liquidation?.reference_no}`
                            : 'Awaiting Cash Advance Liquidation (MQ-FIN-03)'}
                    </p>
                    <p className="mt-0.5 text-[11px] opacity-85">
                      {caLiquidationState.status === 'liquidated'
                        ? 'This advance has been reconciled with BIR receipts and approved.'
                        : caLiquidationState.dueDate
                          ? `Target liquidation deadline: ${formatDate(caLiquidationState.dueDate)}`
                          : 'Attach BIR official receipts once your trip or activity is completed.'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {caLiquidationState.liquidation && onInspectRequest && (
                    <button
                      type="button"
                      onClick={() => onInspectRequest(caLiquidationState.liquidation!)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#163362] px-3.5 py-1.5 text-xs font-bold text-[#f7f2e8] transition hover:brightness-110"
                    >
                      Open {caLiquidationState.liquidation.reference_no}
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                  {isOwner &&
                    !caLiquidationState.liquidation &&
                    !['cancelled', 'rejected'].includes(request.status) &&
                    onLiquidateAdvance && (
                      <button
                        type="button"
                        onClick={() => onLiquidateAdvance(request)}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-gradient-to-b from-[#163362] to-[#071329] px-4 py-1.5 text-xs font-bold text-[#f7f2e8] shadow-xs transition hover:brightness-110"
                      >
                        <FileCheck2 className="h-3.5 w-3.5" />
                        File Liquidation (MQ-FIN-03)
                      </button>
                    )}
                </div>
              </div>
            )}

            {/* Purchase Request (MQ-FIN-04) Procurement Summary, Line Items & Vendor Quotes */}
            {request.request_type === 'purchase_request' && (
              <div className="space-y-4">
                <div className="overflow-hidden rounded-2xl border border-blue-200 bg-gradient-to-br from-blue-50/80 via-white to-[#f4efe6]/70 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="grid h-8 w-8 place-items-center rounded-xl bg-blue-700 text-white">
                        <ShoppingCart className="h-4 w-4" />
                      </span>
                      <div>
                        <p className="text-[11px] font-bold tracking-wider text-blue-900 uppercase">
                          Purchase Request &amp; Vendor Canvass (MQ-FIN-04)
                        </p>
                        <p className="text-xs text-slate-600">
                          {request.metadata?.pr_preferred_vendor || request.merchant_name
                            ? `Recommended Supplier: ${request.metadata?.pr_preferred_vendor || request.merchant_name}`
                            : 'Pre-purchase spending & quotation approval'}
                          {request.metadata?.cost_center ? ` · ${request.metadata.cost_center}` : ''}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                        request.metadata?.pr_budget_status === 'unbudgeted'
                          ? 'bg-amber-100 text-amber-900'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {request.metadata?.pr_budget_status === 'unbudgeted'
                        ? 'Unbudgeted / Special'
                        : 'Budgeted Opex'}
                    </span>
                  </div>

                  <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
                      <p className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                        Target Date Needed
                      </p>
                      <p className="mt-0.5 text-sm font-bold text-slate-900">
                        {formatDate(request.metadata?.pr_needed_by_date || request.start_date)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
                      <p className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                        Delivery Location
                      </p>
                      <p className="mt-0.5 text-sm font-bold text-slate-900">
                        {request.metadata?.pr_delivery_location || request.destination || '—'}
                      </p>
                    </div>
                    <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-2.5">
                      <p className="text-[10px] font-bold tracking-wider text-blue-800 uppercase">
                        Total Estimated Cost
                      </p>
                      <p className="mt-0.5 text-base font-extrabold text-blue-950">
                        {formatPHP(request.amount ?? 0)}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Live Request for Payment Link Banner (once Boss-approved) */}
                {prPaymentState && !isDraft && ['approved', 'paid'].includes(request.status) && (
                  <div
                    className={`no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-3.5 text-xs ${
                      prPaymentState.status === 'paid'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                        : prPaymentState.status === 'in_progress'
                          ? 'border-violet-200 bg-violet-50 text-violet-950'
                          : 'border-blue-200 bg-blue-50 text-blue-950'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <CreditCard className="h-4.5 w-4.5 shrink-0" />
                      <div>
                        <p className="font-bold tracking-wide uppercase">
                          {prPaymentState.status === 'paid'
                            ? `Vendor Payment Approved · ${prPaymentState.paymentRequest?.reference_no}`
                            : prPaymentState.status === 'in_progress'
                              ? `Payment Request In Review · ${prPaymentState.paymentRequest?.reference_no}`
                              : 'Purchase Approved — Ready for Supplier Payment (MQ-FIN-05)'}
                        </p>
                        <p className="mt-0.5 text-[11px] opacity-85">
                          {prPaymentState.status === 'paid'
                            ? 'Linked Request for Payment has been cleared by Accounting and Boss.'
                            : 'Once the supplier sends the invoice/SOA, file an RFP linked to this PR.'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {prPaymentState.paymentRequest && onInspectRequest && (
                        <button
                          type="button"
                          onClick={() => onInspectRequest(prPaymentState.paymentRequest!)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#163362] px-3.5 py-1.5 text-xs font-bold text-[#f7f2e8] transition hover:brightness-110"
                        >
                          Open {prPaymentState.paymentRequest.reference_no}
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {isOwner && !prPaymentState.paymentRequest && onFilePaymentForPr && (
                        <button
                          type="button"
                          onClick={() => onFilePaymentForPr(request)}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-gradient-to-b from-[#163362] to-[#071329] px-4 py-1.5 text-xs font-bold text-[#f7f2e8] shadow-xs transition hover:brightness-110"
                        >
                          <CreditCard className="h-3.5 w-3.5" />
                          File Request for Payment (MQ-FIN-05)
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* Itemized Purchase Requisition Table */}
                {Array.isArray(request.metadata?.pr_items) && request.metadata.pr_items.length > 0 && (
                  <div className="overflow-hidden rounded-xl border border-slate-200">
                    <div className="bg-blue-50/80 px-4 py-2 text-xs font-bold tracking-wider text-blue-900 uppercase">
                      Itemized Purchase Requisition ({request.metadata.pr_items.length}{' '}
                      {request.metadata.pr_items.length === 1 ? 'Item' : 'Items'})
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[480px] text-left text-xs sm:text-sm">
                        <thead className="border-y border-slate-200 bg-white text-xs text-slate-500">
                          <tr>
                            <th className="px-3 py-2 font-semibold">Item &amp; Specification</th>
                            <th className="px-3 py-2 text-center font-semibold">Qty</th>
                            <th className="px-3 py-2 text-right font-semibold">Unit Cost</th>
                            <th className="px-3 py-2 text-right font-semibold">Line Total</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {request.metadata.pr_items.map((item, idx) => (
                            <tr key={idx}>
                              <td className="px-3 py-2">
                                <p className="font-semibold text-slate-800">{item.item_name}</p>
                                {item.specification && (
                                  <p className="text-[11px] text-slate-500">{item.specification}</p>
                                )}
                              </td>
                              <td className="whitespace-nowrap px-3 py-2 text-center text-slate-700">
                                {item.qty} {item.unit}
                              </td>
                              <td className="whitespace-nowrap px-3 py-2 text-right text-slate-700">
                                {formatPHP(item.unit_price)}
                              </td>
                              <td className="whitespace-nowrap px-3 py-2 text-right font-semibold text-slate-900">
                                {formatPHP((Number(item.qty) || 0) * (Number(item.unit_price) || 0))}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot className="border-t border-slate-200 bg-slate-50 font-bold">
                          <tr>
                            <td colSpan={3} className="px-3 py-2.5 text-right text-xs uppercase">
                              Total Estimated Purchase Cost
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-right text-blue-800">
                              {formatPHP(request.amount ?? 0)}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>
                )}

                {/* Vendor Quotation Canvass Comparison */}
                {Array.isArray(request.metadata?.pr_vendor_quotes) &&
                  request.metadata.pr_vendor_quotes.length > 0 && (
                    <div className="overflow-hidden rounded-xl border border-slate-200">
                      <div className="bg-slate-50 px-4 py-2 text-xs font-bold tracking-wider text-slate-700 uppercase">
                        Vendor Quotation Comparison ({request.metadata.pr_vendor_quotes.length}{' '}
                        {request.metadata.pr_vendor_quotes.length === 1 ? 'Quote' : 'Quotes'})
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[460px] text-left text-xs sm:text-sm">
                          <thead className="border-y border-slate-200 bg-white text-xs text-slate-500">
                            <tr>
                              <th className="px-3 py-2 font-semibold">Supplier / Vendor</th>
                              <th className="px-3 py-2 font-semibold">Payment Terms</th>
                              <th className="px-3 py-2 font-semibold">Lead Time</th>
                              <th className="px-3 py-2 text-right font-semibold">Quoted Total</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {request.metadata.pr_vendor_quotes.map((q, idx) => (
                              <tr key={idx} className={q.recommended ? 'bg-blue-50/45' : ''}>
                                <td className="px-3 py-2 font-semibold text-slate-900">
                                  <span className="inline-flex items-center gap-1.5">
                                    {q.vendor_name}
                                    {q.recommended && (
                                      <span className="inline-flex items-center gap-0.5 rounded-full bg-blue-700 px-2 py-0.5 text-[10px] font-bold text-white">
                                        <Star className="h-2.5 w-2.5 fill-current" />
                                        Recommended
                                      </span>
                                    )}
                                  </span>
                                </td>
                                <td className="px-3 py-2 text-xs text-slate-600">
                                  {q.payment_terms || '—'}
                                </td>
                                <td className="px-3 py-2 text-xs text-slate-600">
                                  {q.lead_time || '—'}
                                </td>
                                <td className="whitespace-nowrap px-3 py-2 text-right font-bold text-slate-900">
                                  {formatPHP(q.quoted_amount)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      {request.metadata.pr_vendor_justification && (
                        <div className="border-t border-slate-200 bg-slate-50/70 px-4 py-2 text-xs text-slate-700">
                          <strong>Supplier Selection Justification:</strong>{' '}
                          {request.metadata.pr_vendor_justification}
                        </div>
                      )}
                    </div>
                  )}
              </div>
            )}

            {/* Request for Payment (MQ-FIN-05) Vendor Settlement & BIR EWT Card */}
            {request.request_type === 'payment_request' && (
              <div className="overflow-hidden rounded-2xl border border-violet-200 bg-gradient-to-br from-violet-50/80 via-white to-[#f4efe6]/70 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="grid h-8 w-8 place-items-center rounded-xl bg-violet-700 text-white">
                      <CreditCard className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-[11px] font-bold tracking-wider text-violet-900 uppercase">
                        Request for Payment &amp; BIR EWT Summary (MQ-FIN-05)
                      </p>
                      <p className="text-xs text-slate-600">
                        Payee: <strong className="text-slate-900">{request.metadata?.rfp_payee_name || request.merchant_name || '—'}</strong>
                        {request.metadata?.rfp_payee_tin ? ` · TIN: ${request.metadata.rfp_payee_tin}` : ''}
                      </p>
                    </div>
                  </div>
                  {parentPurchaseRequest && onInspectRequest ? (
                    <button
                      type="button"
                      onClick={() => onInspectRequest(parentPurchaseRequest)}
                      className="no-print inline-flex cursor-pointer items-center gap-1 rounded-full border border-violet-300 bg-white px-3 py-1 text-xs font-bold text-violet-800 transition hover:bg-violet-50"
                    >
                      Linked PR: {parentPurchaseRequest.reference_no}
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>
                  ) : request.metadata?.parent_pr_reference ? (
                    <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-[11px] font-bold text-violet-800">
                      Linked PR: {request.metadata.parent_pr_reference}
                    </span>
                  ) : null}
                </div>

                <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
                    <p className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                      Gross Invoice Amount
                    </p>
                    <p className="mt-0.5 text-base font-extrabold text-slate-900">
                      {formatPHP(request.metadata?.rfp_gross_amount ?? request.amount ?? 0)}
                    </p>
                    <p className="text-[10px] text-slate-500">
                      {request.metadata?.rfp_vat_status === 'non_vat'
                        ? 'Non-VAT'
                        : request.metadata?.rfp_vat_status === 'vat_exempt'
                          ? 'VAT-Exempt'
                          : 'VAT-Inclusive (12%)'}
                    </p>
                  </div>
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5">
                    <p className="text-[10px] font-bold tracking-wider text-amber-900 uppercase">
                      Less: BIR EWT ({request.metadata?.rfp_ewt_rate ?? 0}%)
                    </p>
                    <p className="mt-0.5 text-base font-extrabold text-amber-950">
                      − {formatPHP(request.metadata?.rfp_ewt_amount ?? 0)}
                    </p>
                    <p className="text-[10px] text-amber-800">BIR Form 2307 Creditable</p>
                  </div>
                  <div className="rounded-xl border border-violet-300 bg-violet-50 px-3.5 py-2.5">
                    <p className="text-[10px] font-bold tracking-wider text-violet-900 uppercase">
                      Net Amount Payable
                    </p>
                    <p className="mt-0.5 text-base font-extrabold text-violet-950">
                      {formatPHP(request.metadata?.rfp_net_payable ?? request.amount ?? 0)}
                    </p>
                    <p className="text-[10px] text-violet-800">
                      Due: {formatDate(request.metadata?.rfp_due_date || request.start_date)}
                    </p>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-white p-3 text-xs sm:grid-cols-3">
                  <div>
                    <p className="text-[10px] font-bold text-slate-500 uppercase">Invoice / Billing #</p>
                    <p className="mt-0.5 font-semibold text-slate-900">
                      {request.metadata?.rfp_invoice_no || request.receipt_or_number || '—'}
                    </p>
                    {(request.metadata?.rfp_invoice_date || request.expense_date) && (
                      <p className="text-[10px] text-slate-500">
                        Dated {formatDate(request.metadata?.rfp_invoice_date || request.expense_date)}
                      </p>
                    )}
                  </div>
                  <div>
                    <p className="text-[10px] font-bold text-slate-500 uppercase">Disbursement Mode</p>
                    <p className="mt-0.5 font-semibold text-slate-900">
                      {request.payment_method
                        ? PAYMENT_METHOD_LABELS[request.payment_method] ?? request.payment_method
                        : '—'}
                      {request.metadata?.rfp_bank_name ? ` · ${request.metadata.rfp_bank_name}` : ''}
                    </p>
                    {request.metadata?.cost_center && (
                      <p className="text-[10px] text-slate-500">{request.metadata.cost_center}</p>
                    )}
                  </div>
                  <div>
                    <p className="text-[10px] font-bold text-slate-500 uppercase">Payee Account / Check</p>
                    <p className="mt-0.5 font-semibold text-slate-900">
                      {request.metadata?.rfp_account_name || '—'}
                      {request.metadata?.rfp_account_number ? ` · ${request.metadata.rfp_account_number}` : ''}
                    </p>
                    {request.disbursement_reference && (
                      <p className="text-[10px] font-bold text-emerald-700">
                        Paid Ref: {request.disbursement_reference}
                        {request.paid_at ? ` (${formatDate(request.paid_at)})` : ''}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* BIR Itemized Expense Breakdown Table */}
            {Array.isArray(request.metadata?.line_items) &&
              request.metadata.line_items.length > 0 && (
                <div className="overflow-hidden rounded-xl border border-slate-200">
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 px-4 py-2 text-xs font-bold tracking-wider text-slate-600 uppercase">
                    <span>BIR Itemized Expense Breakdown</span>
                    {request.metadata.vat_total != null && (
                      <span className="font-semibold text-slate-500 normal-case">
                        VATable: {formatPHP(request.metadata.vat_total)} · Non-VAT:{' '}
                        {formatPHP(request.metadata.non_vat_total ?? 0)}
                      </span>
                    )}
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs sm:text-sm">
                      <thead className="border-y border-slate-200 bg-white text-xs text-slate-500">
                        <tr>
                          <th className="px-3 py-2 font-semibold">Date</th>
                          <th className="px-3 py-2 font-semibold">Particulars / Vendor</th>
                          <th className="px-3 py-2 font-semibold">Category</th>
                          <th className="px-3 py-2 font-semibold">BIR SI / OR #</th>
                          <th className="px-3 py-2 font-semibold">Tax</th>
                          <th className="px-3 py-2 text-right font-semibold">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {request.metadata.line_items.map((item, idx) => (
                          <tr key={idx}>
                            <td className="whitespace-nowrap px-3 py-2 text-xs text-slate-600">
                              {item.expense_date ? formatDate(item.expense_date) : '—'}
                            </td>
                            <td className="px-3 py-2">
                              <p className="font-medium text-slate-800">{item.description}</p>
                              {item.vendor && (
                                <p className="text-[11px] text-slate-500">{item.vendor}</p>
                              )}
                            </td>
                            <td className="px-3 py-2 text-xs text-slate-600">{item.category}</td>
                            <td className="px-3 py-2 font-mono text-xs text-slate-600">
                              {item.receipt_no || '—'}
                            </td>
                            <td className="px-3 py-2 text-xs">
                              {item.is_vat != null ? (
                                <span
                                  className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                    item.is_vat
                                      ? 'bg-emerald-50 text-emerald-700'
                                      : 'bg-slate-100 text-slate-600'
                                  }`}
                                >
                                  {item.is_vat ? 'VAT' : 'Non-VAT'}
                                </span>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2 text-right font-semibold text-slate-900">
                              {formatPHP(item.amount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot className="border-t border-slate-200 bg-slate-50 font-bold">
                        <tr>
                          <td colSpan={5} className="px-3 py-2.5 text-right text-xs uppercase">
                            Total Claimed Amount
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right text-emerald-700">
                            {formatPHP(request.amount)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              )}

            {/* Multi-Stop Official Business Itinerary Table */}
            {Array.isArray(request.metadata?.ob_itinerary) &&
              request.metadata.ob_itinerary.length > 0 && (
                <div className="overflow-hidden rounded-xl border border-slate-200">
                  <div className="bg-cyan-50/80 px-4 py-2 text-xs font-bold tracking-wider text-cyan-900 uppercase">
                    Hospital / Client Field Itinerary ({request.metadata.ob_itinerary.length}{' '}
                    {request.metadata.ob_itinerary.length === 1 ? 'Stop' : 'Stops'})
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs sm:text-sm">
                      <thead className="border-y border-slate-200 bg-white text-xs text-slate-500">
                        <tr>
                          <th className="px-3 py-2 font-semibold">Time</th>
                          <th className="px-3 py-2 font-semibold">Hospital / Clinic / Account</th>
                          <th className="px-3 py-2 font-semibold">Doctor / Contact</th>
                          <th className="px-3 py-2 font-semibold">Purpose</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {request.metadata.ob_itinerary.map((stop, idx) => (
                          <tr key={idx}>
                            <td className="whitespace-nowrap px-3 py-2 font-mono text-xs font-semibold text-cyan-800">
                              {stop.time || '—'}
                            </td>
                            <td className="px-3 py-2 font-semibold text-slate-800">
                              {stop.hospital_or_client}
                            </td>
                            <td className="px-3 py-2 text-slate-600">
                              {stop.contact_person || '—'}
                            </td>
                            <td className="px-3 py-2 text-slate-600">{stop.purpose || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

            {/* Itemized Cash Advance Budget Table */}
            {Array.isArray(request.metadata?.budget_items) &&
              request.metadata.budget_items.length > 0 && (
                <div className="overflow-hidden rounded-xl border border-slate-200">
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-50/80 px-4 py-2 text-xs font-bold tracking-wider text-amber-900 uppercase">
                    <span>Itemized Cash Advance Budget</span>
                    {request.metadata.liquidation_undertaking_accepted && (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800 normal-case">
                        Liquidation Undertaking Signed
                      </span>
                    )}
                  </div>
                  <div className="overflow-x-auto">
                  <table className="w-full min-w-[420px] text-left text-xs sm:text-sm">
                    <thead className="border-y border-slate-200 bg-white text-xs text-slate-500">
                      <tr>
                        <th className="px-4 py-2 font-semibold">Category</th>
                        <th className="px-4 py-2 font-semibold">Details</th>
                        <th className="px-4 py-2 text-right font-semibold">Estimated PHP</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {request.metadata.budget_items.map((item, idx) => (
                        <tr key={idx}>
                          <td className="px-4 py-2 font-semibold text-slate-800">
                            {item.category}
                          </td>
                          <td className="px-4 py-2 text-slate-600">{item.description}</td>
                          <td className="px-4 py-2 text-right font-semibold text-slate-900">
                            {formatPHP(item.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="border-t border-slate-200 bg-slate-50 font-bold">
                      <tr>
                        <td colSpan={2} className="px-4 py-2.5 text-right text-xs uppercase">
                          Total Cash Advance Requested
                        </td>
                        <td className="px-4 py-2.5 text-right text-amber-700">
                          {formatPHP(request.amount)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                  </div>
                </div>
              )}

            {/* Supporting Receipts & Attachments */}
            <div>
              <div className="mb-2 flex items-center gap-1.5 text-xs font-bold tracking-wider text-slate-600 uppercase">
                <Paperclip className="h-3.5 w-3.5" />
                Receipts & Supporting Attachments ({attachments.length})
              </div>
              {loadingDetails ? (
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Loading secure attachments...
                </div>
              ) : attachments.length === 0 ? (
                <p className="text-xs text-slate-400">No files attached to this form.</p>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {attachments.map((att) => {
                    const isImage = att.mime_type.startsWith('image/');
                    return (
                      <div
                        key={att.id}
                        className="flex items-center gap-3 rounded-2xl border border-[#dfd5c5] bg-[#f4efe6]/50 p-2.5"
                      >
                        {isImage && att.signedUrl ? (
                          <a
                            href={att.signedUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-[#dfd5c5] bg-white"
                          >
                            <img
                              src={att.signedUrl}
                              alt={att.file_name}
                              className="h-full w-full object-contain p-1"
                            />
                          </a>
                        ) : (
                          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-[#dfd5c5] bg-white text-[#163362]">
                            <FileText className="h-6 w-6" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-[#0d1c36]">
                            {att.file_name}
                          </p>
                          <p className="text-[11px] text-[#646159]">
                            {(att.file_size / 1024).toFixed(1)} KB
                          </p>
                          {att.signedUrl && (
                            <a
                              href={att.signedUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="no-print mt-1 inline-flex items-center gap-1 text-xs font-semibold text-[#163362] hover:underline"
                            >
                              View / Download
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Official Digital Signatures & Approval Blocks */}
            <div className="pt-2">
              <p className="mb-2.5 text-xs font-bold tracking-wider text-slate-600 uppercase">
                Official Digital Sign-Offs
              </p>
              <div
                className={`grid grid-cols-1 gap-3 sm:grid-cols-2 print:grid-cols-4 ${
                  showHrSignOff && showAcctSignOff ? 'lg:grid-cols-4' : 'lg:grid-cols-3'
                }`}
              >
                <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-3.5 text-center">
                  <p className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                    Requested By
                  </p>
                  <div className="my-3 flex min-h-12 items-center justify-center border-b border-slate-200 pb-2">
                    <SignatureDisplay
                      signature={
                        request.metadata?.employee_signature || request.employee?.signature_data
                      }
                      fallbackName={request.employee?.full_name}
                    />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-900">
                      {request.employee?.full_name}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {formatDateTime(request.created_at)}
                    </p>
                  </div>
                </div>

                <div
                  className={`${
                    showHrSignOff ? 'flex' : 'hidden print:flex'
                  } flex-col justify-between rounded-xl border border-slate-200 bg-white p-3.5 text-center`}
                >
                  <p className="text-[10px] font-bold tracking-wider text-violet-700 uppercase">
                    HR Review
                  </p>
                  <div className="my-3 flex min-h-12 items-center justify-center border-b border-slate-200 pb-2">
                    {request.hr_status === 'not_required' ? (
                      <span className="text-xs text-slate-400">Not Required</span>
                    ) : request.hr_reviewed_by ? (
                      <SignatureDisplay
                        signature={request.hr_reviewer?.signature_data}
                        fallbackName={request.hr_reviewer?.full_name}
                      />
                    ) : (
                      <span className="text-xs text-amber-600 italic">Pending HR</span>
                    )}
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-900">
                      {request.hr_reviewer?.full_name ??
                        (request.hr_status === 'not_required' ? '—' : 'Awaiting HR')}
                    </p>
                    <p className="text-[11px] text-slate-500 capitalize">
                      {request.hr_status.replace('_', ' ')}
                      {request.hr_reviewed_at ? ` · ${formatDate(request.hr_reviewed_at)}` : ''}
                    </p>
                    {request.hr_remarks && (
                      <p className="mt-1 rounded bg-violet-50 px-2 py-1 text-[11px] text-violet-900">
                        “{request.hr_remarks}”
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-3.5 text-center">
                  <p className="text-[10px] font-bold tracking-wider text-amber-700 uppercase">
                    Boss Executive Sign-Off
                  </p>
                  <div className="my-3 flex min-h-12 items-center justify-center border-b border-slate-200 pb-2">
                    {request.boss_reviewed_by ? (
                      <SignatureDisplay
                        signature={request.boss_reviewer?.signature_data}
                        fallbackName={request.boss_reviewer?.full_name}
                      />
                    ) : (
                      <span className="text-xs text-amber-600 italic">Pending Boss</span>
                    )}
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-900">
                      {request.boss_reviewer?.full_name ?? 'Awaiting Boss'}
                    </p>
                    <p className="text-[11px] text-slate-500 capitalize">
                      {request.boss_status.replace('_', ' ')}
                      {request.boss_reviewed_at ? ` · ${formatDate(request.boss_reviewed_at)}` : ''}
                    </p>
                    {request.boss_remarks && (
                      <p className="mt-1 rounded bg-amber-50 px-2 py-1 text-[11px] text-amber-900">
                        “{request.boss_remarks}”
                      </p>
                    )}
                  </div>
                </div>

                <div
                  className={`${
                    showAcctSignOff ? 'flex' : 'hidden print:flex'
                  } flex-col justify-between rounded-xl border border-slate-200 bg-white p-3.5 text-center`}
                >
                  <p className="text-[10px] font-bold tracking-wider text-emerald-700 uppercase">
                    Accounting / Finance
                  </p>
                  <div className="my-3 flex min-h-12 items-center justify-center border-b border-slate-200 pb-2">
                    {request.accounting_status === 'not_required' ? (
                      <span className="text-xs text-slate-400">Not Required</span>
                    ) : request.accounting_reviewed_by ? (
                      <SignatureDisplay
                        signature={request.accounting_reviewer?.signature_data}
                        fallbackName={request.accounting_reviewer?.full_name}
                      />
                    ) : (
                      <span className="text-xs text-amber-600 italic">Pending Accounting</span>
                    )}
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-900">
                      {request.accounting_reviewer?.full_name ??
                        (request.accounting_status === 'not_required' ? '—' : 'Awaiting Finance')}
                    </p>
                    <p className="text-[11px] text-slate-500 capitalize">
                      {request.accounting_status.replace('_', ' ')}
                      {request.accounting_reviewed_at
                        ? ` · ${formatDate(request.accounting_reviewed_at)}`
                        : ''}
                    </p>
                    {request.accounting_remarks && (
                      <p className="mt-1 rounded bg-emerald-50 px-2 py-1 text-[11px] text-emerald-900">
                        “{request.accounting_remarks}”
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Employee Draft or Needs Revision Action Banner */}
          {!isBossLocked && isOwner && (isNeedsRevision || isDraft) ? (
            <div
              className={`no-print mt-6 flex flex-wrap items-center justify-between gap-4 rounded-[20px] border p-4 sm:p-5 ${
                isNeedsRevision
                  ? 'border-orange-300 bg-orange-50/90 text-orange-950'
                  : 'border-[#dfd5c5] bg-[#f4efe6] text-[#0d1c36]'
              }`}
            >
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <span
                  className={`mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-full ${
                    isNeedsRevision
                      ? 'bg-orange-500 text-white'
                      : 'bg-[#163362] text-[#f7f2e8]'
                  }`}
                >
                  {isNeedsRevision ? (
                    <RotateCcw className="h-5 w-5" />
                  ) : (
                    <Pencil className="h-4.5 w-4.5" />
                  )}
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-bold tracking-[0.06em] uppercase">
                    {isNeedsRevision
                      ? 'Returned for Revision — Action Needed'
                      : 'Saved Draft — Private Until Submitted'}
                  </p>
                  <p className="mt-1 text-sm font-semibold">
                    {isNeedsRevision
                      ? `“${
                          request.boss_remarks ||
                          request.accounting_remarks ||
                          request.hr_remarks ||
                          'Please review the remarks, update the form, and resubmit.'
                        }”`
                      : 'Add receipts or update fields whenever you are ready, then sign and submit.'}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {isDraft && (
                  <button
                    type="button"
                    onClick={handleDeleteDraft}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-rose-200 bg-white px-4 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete Draft
                  </button>
                )}
                {onEditRequest && (
                  <button
                    type="button"
                    onClick={() => onEditRequest(request)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-gradient-to-b from-[#163362] to-[#071329] px-5 py-2.5 text-xs font-bold text-[#f7f2e8] shadow-sm transition hover:brightness-110"
                  >
                    {isNeedsRevision ? (
                      <>
                        <RotateCcw className="h-3.5 w-3.5" />
                        Edit &amp; Resubmit (Same Ref #)
                      </>
                    ) : (
                      <>
                        <Pencil className="h-3.5 w-3.5" />
                        Continue Editing Draft
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          ) : isBossLocked ? (
            <div className="mq-keep-surface no-print mt-6 flex items-start gap-3.5 rounded-[20px] border border-[#a9c8f2]/25 bg-gradient-to-br from-[#163362] via-[#0f2344] to-[#071329] p-4 text-[#f5efe4] shadow-[0_12px_28px_rgba(7,19,41,0.3)] sm:p-5">
              <span className="mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#f5efe4]/15 text-[#e6d8bf]">
                <Lock className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold tracking-[0.06em] text-[#e6d8bf] uppercase">
                  Permanently Locked in History · Boss Approved
                </p>
                <p className="mt-1 text-sm font-semibold text-[#fdfbf7]">
                  Signed off by {request.boss_reviewer?.full_name || 'Boss Executive'}
                  {request.boss_reviewed_at ? ` on ${formatDateTime(request.boss_reviewed_at)}` : ''}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#dfd0b6]">
                  This official record is archived as read-only in History. No one — including
                  Employee, HR, Accounting, or Boss — can edit, re-open, reject, cancel, or delete
                  this form. You may still inspect details and Print / Save PDF.
                </p>
              </div>
            </div>
          ) : isBossWaitingOnStage1 ? (
            <div className="no-print mt-6 flex items-start gap-3.5 rounded-[20px] border border-[#dfd5c5] bg-[#f4efe6] p-4 sm:p-5">
              <span className="mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#163362]/10 text-[#163362]">
                <Clock className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold tracking-[0.06em] text-[#0f2344] uppercase">
                  Stage 1 Review In Progress · {bossWaitReason}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#5c5951]">
                  Per MediQ sequential approval policy, HR forms go to <strong>HR Admin first</strong>{' '}
                  and money forms go to <strong>Accounting Admin first</strong>. Once they approve
                  this slip, it will automatically move into your <strong>Pending Sign-Off</strong>{' '}
                  queue for final Boss approval.
                </p>
              </div>
            </div>
          ) : (canHrAct || canBossAct || canAccountingAct || (isOwner && isOpen)) && (
            <div className="no-print mt-6 rounded-[20px] border border-[#dfd5c5] bg-[#f4efe6]/85 p-4 sm:p-5">
              <p className="text-[11px] font-bold tracking-[0.06em] text-[#0f2344] uppercase">
                {portalContext === 'boss'
                  ? 'Boss Executive Action'
                  : portalContext === 'hr'
                    ? 'HR Admin Action'
                    : portalContext === 'accounting'
                      ? 'Accounting / Disbursement Action'
                      : 'Requester Action'}
              </p>

              {(canHrAct || canBossAct || canAccountingAct) && (
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className={canAccountingAct ? '' : 'sm:col-span-2'}>
                    <label className="mb-1.5 block text-xs font-semibold text-[#5c5951]">
                      Remarks / Revision Instructions (required when returning or rejecting)
                    </label>
                    <input
                      type="text"
                      value={remarks}
                      onChange={(e) => setRemarks(e.target.value)}
                      placeholder="Add approval note, payroll cutoff, or reason..."
                      className="w-full rounded-[14px] border border-[#dfd5c5] bg-white px-3.5 py-2.5 text-sm text-[#0d1c36] placeholder:text-[#8a8478] transition focus:border-[#163362] focus:ring-2 focus:ring-[#163362]/15 focus:outline-none"
                    />
                  </div>
                  {canAccountingAct && (
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-[#5c5951]">
                        Disbursement / Check / Bank Ref # (for Paid)
                      </label>
                      <input
                        type="text"
                        value={disbursementRef}
                        onChange={(e) => setDisbursementRef(e.target.value)}
                        placeholder="e.g., BPI-20261126-8841 or CHK-00412"
                        className="w-full rounded-[14px] border border-[#dfd5c5] bg-white px-3.5 py-2.5 font-mono text-sm text-[#0d1c36] placeholder:text-[#8a8478] transition focus:border-[#163362] focus:ring-2 focus:ring-[#163362]/15 focus:outline-none"
                      />
                    </div>
                  )}
                </div>
              )}

              {pendingStepUpAction && (
                <form
                  onSubmit={handleConfirmStepUp}
                  className="mt-4 space-y-3 rounded-2xl border border-amber-300 bg-amber-50/80 p-3.5 sm:p-4"
                >
                  <div className="flex items-start gap-2.5">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-800" />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-amber-900">
                        High-Value Financial Verification ({formatPHP(request.amount)})
                      </p>
                      <p className="mt-0.5 text-[11.5px] leading-relaxed text-amber-800">
                        Approvals ≥ {formatPHP(HIGH_VALUE_APPROVAL_THRESHOLD_PHP)} require quick
                        re-authentication. Enter your{' '}
                        {hasMfaEnrolled
                          ? '6-digit authenticator app code'
                          : 'account password'}{' '}
                        to confirm.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <input
                      type={hasMfaEnrolled ? 'text' : 'password'}
                      inputMode={hasMfaEnrolled ? 'numeric' : undefined}
                      autoComplete={hasMfaEnrolled ? 'one-time-code' : 'current-password'}
                      autoFocus
                      maxLength={hasMfaEnrolled ? 6 : undefined}
                      value={stepUpSecret}
                      onChange={(e) =>
                        setStepUpSecret(
                          hasMfaEnrolled
                            ? e.target.value.replace(/\D/g, '').slice(0, 6)
                            : e.target.value
                        )
                      }
                      placeholder={hasMfaEnrolled ? '6-digit 2FA code' : 'Enter account password'}
                      className="flex-1 rounded-xl border border-[#dfd5c5] bg-white px-3.5 py-2 text-sm text-[#0d1c36] outline-none focus:border-[#163362]"
                    />
                    <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
                      <button
                        type="submit"
                        disabled={verifyingStepUp}
                        className="inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-gradient-to-b from-[#163362] to-[#071329] px-4 text-xs font-bold text-[#f7f2e8] disabled:opacity-60"
                      >
                        {verifyingStepUp && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        Confirm &amp; Sign Off
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPendingStepUpAction(null);
                          setStepUpSecret('');
                          setStepUpError(null);
                        }}
                        className="inline-flex h-10 cursor-pointer items-center justify-center rounded-xl border border-[#dfd5c5] bg-[#fdfbf7] px-3.5 text-xs font-semibold text-[#5c5951]"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                  {stepUpError && (
                    <p className="text-xs font-semibold text-rose-700">{stepUpError}</p>
                  )}
                </form>
              )}

              <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-2.5">
                {canBossAct && (
                  <>
                    <button
                      type="button"
                      disabled={submitting !== null}
                      onClick={() => handleAction('boss_approve')}
                      className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full bg-gradient-to-b from-[#163362] to-[#071329] px-5 py-2.5 text-xs font-bold text-[#f7f2e8] shadow-[0_6px_16px_rgba(7,19,41,0.22)] transition hover:brightness-110 disabled:opacity-60 sm:w-auto"
                    >
                      {submitting === 'boss_approve' ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4" />
                      )}
                      Final Boss Approve (Lock in History)
                    </button>
                    <div className="grid grid-cols-2 gap-2 sm:contents">
                      <button
                        type="button"
                        disabled={submitting !== null}
                        onClick={() => handleAction('boss_return')}
                        className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full border border-orange-300 bg-orange-50 px-4 py-2.5 text-xs font-bold text-orange-800 transition hover:bg-orange-100 disabled:opacity-60"
                      >
                        {submitting === 'boss_return' ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <RotateCcw className="h-4 w-4" />
                        )}
                        Return for Revision
                      </button>
                      <button
                        type="button"
                        disabled={submitting !== null}
                        onClick={() => handleAction('boss_reject')}
                        className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-700 transition hover:bg-rose-100 disabled:opacity-60"
                      >
                        {submitting === 'boss_reject' ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <XCircle className="h-4 w-4" />
                        )}
                        Reject Request
                      </button>
                    </div>
                  </>
                )}

                {portalContext === 'hr' && canHrAct && (
                  <>
                    <button
                      type="button"
                      disabled={submitting !== null}
                      onClick={() => handleAction('hr_endorse')}
                      className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full bg-gradient-to-b from-[#163362] to-[#071329] px-5 py-2.5 text-xs font-bold text-[#f7f2e8] shadow-[0_6px_16px_rgba(7,19,41,0.22)] transition hover:brightness-110 disabled:opacity-60 sm:w-auto"
                    >
                      {submitting === 'hr_endorse' ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <BadgeCheck className="h-4 w-4" />
                      )}
                      Approve &amp; Send to Boss
                    </button>
                    <div className="grid grid-cols-2 gap-2 sm:contents">
                      <button
                        type="button"
                        disabled={submitting !== null}
                        onClick={() => handleAction('hr_return')}
                        className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full border border-orange-300 bg-orange-50 px-4 py-2.5 text-xs font-bold text-orange-800 transition hover:bg-orange-100 disabled:opacity-60"
                      >
                        {submitting === 'hr_return' ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <RotateCcw className="h-4 w-4" />
                        )}
                        Return for Revision
                      </button>
                      <button
                        type="button"
                        disabled={submitting !== null}
                        onClick={() => handleAction('hr_reject')}
                        className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-700 transition hover:bg-rose-100 disabled:opacity-60"
                      >
                        <XCircle className="h-4 w-4" />
                        Reject
                      </button>
                    </div>
                  </>
                )}

                {portalContext === 'accounting' && canAccountingAct && (
                  <>
                    <button
                      type="button"
                      disabled={submitting !== null}
                      onClick={() => handleAction('accounting_verify')}
                      className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full bg-gradient-to-b from-[#163362] to-[#071329] px-5 py-2.5 text-xs font-bold text-[#f7f2e8] shadow-[0_6px_16px_rgba(7,19,41,0.22)] transition hover:brightness-110 disabled:opacity-60 sm:w-auto"
                    >
                      {submitting === 'accounting_verify' ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <BadgeCheck className="h-4 w-4" />
                      )}
                      Approve &amp; Send to Boss
                    </button>
                    {request.request_type !== 'purchase_request' && (
                      <button
                        type="button"
                        disabled={submitting !== null}
                        onClick={() => handleAction('accounting_pay')}
                        className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[#dfd5c5] bg-[#fdfbf7] px-4 py-2.5 text-xs font-bold text-[#0f2344] transition hover:border-[#163362] hover:bg-white disabled:opacity-60 sm:w-auto"
                      >
                        {submitting === 'accounting_pay' ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Banknote className="h-4 w-4" />
                        )}
                        Mark Paid &amp; Send to Boss
                      </button>
                    )}
                    <div className="grid grid-cols-2 gap-2 sm:contents">
                      <button
                        type="button"
                        disabled={submitting !== null}
                        onClick={() => handleAction('accounting_return')}
                        className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full border border-orange-300 bg-orange-50 px-4 py-2.5 text-xs font-bold text-orange-800 transition hover:bg-orange-100 disabled:opacity-60"
                      >
                        {submitting === 'accounting_return' ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <RotateCcw className="h-4 w-4" />
                        )}
                        Return for Revision
                      </button>
                      <button
                        type="button"
                        disabled={submitting !== null}
                        onClick={() => handleAction('accounting_reject')}
                        className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-700 transition hover:bg-rose-100 disabled:opacity-60"
                      >
                        <XCircle className="h-4 w-4" />
                        Reject Claim
                      </button>
                    </div>
                  </>
                )}

                {portalContext === 'employee' && isOwner && isOpen && (
                  <button
                    type="button"
                    disabled={submitting !== null}
                    onClick={() => handleAction('cancel')}
                    className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full border border-rose-300 bg-white px-4 py-2.5 text-xs font-bold text-rose-700 transition hover:bg-rose-50 disabled:opacity-60 sm:w-auto"
                  >
                    <XCircle className="h-4 w-4" />
                    Cancel My Request
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Immutable Audit History */}
          <div className="no-print mt-6 border-t border-[#dfd5c5] pt-5">
            <div className="mb-3 flex items-center gap-1.5 text-[11px] font-bold tracking-[0.06em] text-[#0f2344] uppercase">
              <History className="h-3.5 w-3.5" />
              Approval & Activity Audit Trail
            </div>
            {logs.length === 0 ? (
              <p className="text-xs text-[#8a8478]">No activity recorded yet.</p>
            ) : (
              <ol className="space-y-2.5 border-l-2 border-[#dfd5c5] pl-4">
                {logs.map((log) => (
                  <li key={log.id} className="relative text-xs">
                    <span className="mq-timeline-dot absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full border-2 border-white bg-[#163362]" />
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-[#0d1c36]">{log.actor_name}</span>
                      <span className="rounded-full bg-[#ede6d8] px-2 py-0.5 text-[10px] font-bold text-[#0f2344] uppercase">
                        {log.actor_role}
                      </span>
                      <span className="font-semibold text-[#163362] capitalize">
                        {log.action.replace(/_/g, ' ')}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[#8a8478]">
                        <Clock className="h-3 w-3" />
                        {formatDateTime(log.created_at)}
                      </span>
                    </div>
                    {log.remarks && <p className="mt-0.5 text-[#5c5951]">{log.remarks}</p>}
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
