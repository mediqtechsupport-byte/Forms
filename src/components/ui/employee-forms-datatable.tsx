import { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Search,
  SlidersHorizontal,
  Download,
  Eye,
  Printer,
  XCircle,
  X,
  AlertTriangle,
  FileSpreadsheet,
  CheckCircle2,
  Lock,
} from 'lucide-react';

import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ButtonGroup } from '@/components/ui/button-group';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@/components/ui/input-group';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Separator } from '@/components/ui/separator';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { RequestTypeIcon } from '@/components/StatusBadges';
import { useAppData } from '@/contexts/DataContext';
import { useToast } from '@/contexts/ToastContext';
import { matchesRequestSearch } from '@/components/ui/portal-search-bar';
import {
  REQUEST_TYPE_META,
  STATUS_META,
  exportRequestsToCsv,
  formatDate,
  formatPHP,
  getBossWaitReason,
  getSubtypeLabel,
  isReadyForBoss,
} from '@/lib/constants';
import type { FormRequest, RequestStatus, RequestType } from '@/types/database';

const ITEMS_PER_PAGE = 6;

const HEAD_CLASS =
  'p-4 font-medium text-xs text-muted-foreground uppercase tracking-wider whitespace-nowrap';

const STATUS_BADGE_CLASSES: Record<RequestStatus, string> = {
  draft: 'bg-slate-500/12 text-slate-700 [.fy-dark_&]:text-slate-300 border-slate-400/40',
  needs_revision: 'bg-orange-500/15 text-orange-800 [.fy-dark_&]:text-orange-300 border-orange-500/40',
  approved: 'bg-emerald-500/15 text-emerald-700 [.fy-dark_&]:text-emerald-300 border-emerald-500/35',
  paid: 'bg-teal-500/15 text-teal-700 [.fy-dark_&]:text-teal-300 border-teal-500/35',
  pending: 'bg-[var(--fy-amber-bg)] text-[var(--fy-amber)] border-amber-500/35',
  hr_endorsed: 'bg-sky-500/15 text-sky-700 [.fy-dark_&]:text-sky-300 border-sky-500/35',
  accounting_verified: 'bg-cyan-500/15 text-cyan-700 [.fy-dark_&]:text-cyan-300 border-cyan-500/35',
  rejected: 'bg-[var(--fy-rose-bg)] text-[var(--fy-rose)] border-rose-500/35',
  cancelled: 'bg-muted text-muted-foreground border-border',
};

interface EmployeeFormsDatatableProps {
  requests: FormRequest[];
  allowedTypes?: RequestType[];
  csvFilename?: string;
  emptyMessage?: string;
  showEmployee?: boolean;
  allowCancel?: boolean;
  externalQuery?: string;
  initialTypeFilter?: string;
  initialStatusFilter?: string;
  onQuickApprove?: (req: FormRequest) => void;
  quickApprovingId?: string | null;
  onQuickEndorse?: (req: FormRequest) => void;
  quickEndorsingId?: string | null;
  onQuickVerify?: (req: FormRequest) => void;
  quickVerifyingId?: string | null;
  onInspect: (req: FormRequest) => void;
}

export function EmployeeFormsDatatable({
  requests,
  allowedTypes,
  csvFilename = 'my-mediq-digital-forms.csv',
  emptyMessage = "You haven't submitted any digital forms yet.",
  showEmployee = false,
  allowCancel = true,
  externalQuery = '',
  initialTypeFilter = 'all',
  initialStatusFilter = 'all',
  onQuickApprove,
  quickApprovingId = null,
  onQuickEndorse,
  quickEndorsingId = null,
  onQuickVerify,
  quickVerifyingId = null,
  onInspect,
}: EmployeeFormsDatatableProps) {
  const { performReview } = useAppData();
  const { toast } = useToast();

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>(initialTypeFilter);
  const [statusFilter, setStatusFilter] = useState<string>(initialStatusFilter);
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  useEffect(() => {
    setTypeFilter(initialTypeFilter);
  }, [initialTypeFilter]);

  useEffect(() => {
    setStatusFilter(initialStatusFilter);
  }, [initialStatusFilter]);

  const typeChoices: RequestType[] = allowedTypes ?? [
    'leave',
    'overtime',
    'reimbursement',
    'official_business',
    'cash_advance',
    'liquidation',
    'purchase_request',
    'payment_request',
    'other',
  ];

  const filtered = useMemo(() => {
    return requests.filter((r) => {
      if (typeFilter !== 'all' && r.request_type !== typeFilter) return false;
      if (statusFilter === 'open') {
        if (
          r.boss_status === 'approved' ||
          !['pending', 'hr_endorsed', 'accounting_verified'].includes(r.status)
        )
          return false;
      } else if (statusFilter === 'ready_for_boss') {
        if (!isReadyForBoss(r)) return false;
      } else if (statusFilter === 'stage1_review') {
        if (
          r.boss_status !== 'pending' ||
          ['rejected', 'cancelled'].includes(r.status) ||
          isReadyForBoss(r)
        )
          return false;
      } else if (statusFilter === 'boss_approved') {
        if (r.boss_status !== 'approved') return false;
      } else if (statusFilter === 'approved_or_paid') {
        if (!['approved', 'paid'].includes(r.status)) return false;
      } else if (statusFilter !== 'all' && r.status !== (statusFilter as RequestStatus)) {
        return false;
      }
      if (externalQuery.trim() && !matchesRequestSearch(r, externalQuery)) return false;
      if (search.trim() && !matchesRequestSearch(r, search)) return false;
      return true;
    });
  }, [requests, search, externalQuery, typeFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE));

  useEffect(() => {
    setCurrentPage(1);
  }, [search, externalQuery, typeFilter, statusFilter]);

  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(totalPages);
  }, [currentPage, totalPages]);

  const currentItems = useMemo(
    () =>
      filtered.slice((currentPage - 1) * ITEMS_PER_PAGE, currentPage * ITEMS_PER_PAGE),
    [filtered, currentPage]
  );

  const allOnPageSelected =
    currentItems.length > 0 && currentItems.every((item) => selectedIds.includes(item.id));

  const toggleRowSelection = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleAllOnPage = () => {
    if (allOnPageSelected) {
      const pageIdSet = new Set(currentItems.map((i) => i.id));
      setSelectedIds((prev) => prev.filter((id) => !pageIdSet.has(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...currentItems.map((i) => i.id)])));
    }
  };

  const activeFilterCount =
    (typeFilter !== 'all' ? 1 : 0) + (statusFilter !== 'all' ? 1 : 0);

  const handleExport = () => {
    const source =
      selectedIds.length > 0
        ? filtered.filter((r) => selectedIds.includes(r.id))
        : filtered;

    exportRequestsToCsv(
      csvFilename,
      source.map((r) => ({
        reference_no: r.reference_no,
        employee_name: r.employee?.full_name ?? '',
        employee_code: r.employee?.employee_code ?? '',
        department: r.employee?.department ?? '',
        request_type: REQUEST_TYPE_META[r.request_type].label,
        subtype: getSubtypeLabel(r.request_type, r.subtype),
        title: r.title,
        status: r.status,
        start_date: r.start_date ?? r.expense_date ?? '',
        end_date: r.end_date ?? '',
        total_days: r.total_days != null ? String(r.total_days) : '',
        total_hours: r.total_hours != null ? String(r.total_hours) : '',
        amount: r.amount != null ? String(r.amount) : '',
        receipt_or_number: r.receipt_or_number ?? '',
        disbursement_reference: r.disbursement_reference ?? '',
        created_at: r.created_at,
      }))
    );
  };

  const handleCancelRequest = async (req: FormRequest) => {
    setCancellingId(req.id);
    try {
      await performReview({
        requestId: req.id,
        action: 'cancel',
        remarks: 'Cancelled by employee',
      });
      toast('Request cancelled', `${req.reference_no} has been cancelled.`);
    } catch (err) {
      toast(
        'Cannot cancel',
        err instanceof Error ? err.message : 'Unable to cancel this form.',
        'error'
      );
    } finally {
      setCancellingId(null);
    }
  };

  const startIdx = filtered.length === 0 ? 0 : (currentPage - 1) * ITEMS_PER_PAGE + 1;
  const endIdx = Math.min(currentPage * ITEMS_PER_PAGE, filtered.length);

  return (
    <Card className="gap-0 overflow-hidden pb-0">
      {/* Datatable Toolbar */}
      <CardHeader className="gap-0 border-b border-border p-3.5 sm:p-5">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
          <div className="flex flex-1 items-center gap-2.5">
            <InputGroup className="w-full sm:max-w-sm">
              <InputGroupAddon align="inline-start">
                <Search className="size-4 text-muted-foreground" />
              </InputGroupAddon>
              <InputGroupInput
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  showEmployee
                    ? 'Search ref #, employee, or form...'
                    : 'Search ref #, subject, or form...'
                }
                className="text-xs"
              />
              {search && (
                <InputGroupAddon align="inline-end">
                  <InputGroupButton
                    size="icon-xs"
                    onClick={() => setSearch('')}
                    aria-label="Clear search"
                  >
                    <X className="size-3.5" />
                  </InputGroupButton>
                </InputGroupAddon>
              )}
            </InputGroup>

            {selectedIds.length > 0 && (
              <Badge
                variant="secondary"
                className="hidden gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold sm:inline-flex"
              >
                {selectedIds.length} selected
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="ml-0.5 text-muted-foreground hover:text-foreground"
                >
                  <X className="size-3" />
                </button>
              </Badge>
            )}
          </div>

          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
            {/* Filter Popover */}
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-9 w-full justify-center gap-1.5 text-xs cursor-pointer sm:w-auto"
                >
                  <SlidersHorizontal className="size-3.5" />
                  Filter
                  {activeFilterCount > 0 && (
                    <Badge className="ml-0.5 h-4 min-w-4 rounded-full px-1 text-[10px]">
                      {activeFilterCount}
                    </Badge>
                  )}
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-72 space-y-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-foreground">Filter Digital Forms</p>
                  {activeFilterCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setTypeFilter('all');
                        setStatusFilter('all');
                      }}
                      className="text-[11px] font-semibold text-[#163362] hover:underline dark:text-[#e6d8bf]"
                    >
                      Reset all
                    </button>
                  )}
                </div>
                <Separator />
                {typeChoices.length > 1 && (
                  <div className="space-y-1.5">
                    <Label htmlFor="dt-type-filter">Form Type</Label>
                    <select
                      id="dt-type-filter"
                      value={typeFilter}
                      onChange={(e) => setTypeFilter(e.target.value)}
                      className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-xs text-foreground"
                    >
                      <option value="all">All Form Types</option>
                      {typeChoices.map((t) => (
                        <option key={t} value={t}>
                          {REQUEST_TYPE_META[t].label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div className="space-y-1.5">
                  <Label htmlFor="dt-status-filter">Approval Status</Label>
                  <select
                    id="dt-status-filter"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-xs text-foreground"
                  >
                    <option value="all">All Statuses</option>
                    <option value="boss_approved">Boss Approved (Locked History)</option>
                    <option value="ready_for_boss">Ready for Boss Sign-Off</option>
                    <option value="stage1_review">In HR / Accounting Review</option>
                    <option value="open">Pending / In Review</option>
                    <option value="approved_or_paid">Approved &amp; Paid</option>
                    <option value="pending">Pending Only</option>
                    <option value="hr_endorsed">HR Endorsed</option>
                    <option value="accounting_verified">Accounting Verified</option>
                    <option value="approved">Approved</option>
                    <option value="paid">Disbursed / Paid</option>
                    <option value="rejected">Rejected</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
              </PopoverContent>
            </Popover>

            <Button
              variant="outline"
              size="sm"
              disabled={filtered.length === 0}
              onClick={handleExport}
              className="h-9 w-full justify-center gap-1.5 text-xs cursor-pointer sm:w-auto"
            >
              <Download className="size-3.5" />
              {selectedIds.length > 0 ? `Export (${selectedIds.length})` : 'Export CSV'}
            </Button>
          </div>
        </div>
      </CardHeader>

      {/* Datatable Body */}
      <CardContent className="p-0">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <FileSpreadsheet className="size-6" />
            </div>
            <p className="mt-3 text-sm font-semibold text-foreground">{emptyMessage}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              File any digital form above and it will appear here in real time.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Clean List Rows (< md) */}
            <div className="divide-y divide-border/70 md:hidden">
              {currentItems.map((req) => {
                const meta = REQUEST_TYPE_META[req.request_type];
                const statusMeta = STATUS_META[req.status];
                const isOpen = ['pending', 'hr_endorsed', 'accounting_verified'].includes(
                  req.status
                );
                const canBossQuick = Boolean(onQuickApprove && isReadyForBoss(req));
                const canHrQuick = Boolean(
                  onQuickEndorse &&
                    req.hr_status === 'pending' &&
                    !['rejected', 'cancelled'].includes(req.status) &&
                    req.boss_status !== 'approved'
                );
                const canAcctQuick = Boolean(
                  onQuickVerify &&
                    req.accounting_status === 'pending' &&
                    !['rejected', 'cancelled'].includes(req.status) &&
                    req.boss_status !== 'approved'
                );
                const canCancelRow = Boolean(allowCancel && isOpen && req.boss_status !== 'approved');
                const hasQuickActions = canBossQuick || canHrQuick || canAcctQuick || canCancelRow;
                const waitReason = getBossWaitReason(req);

                return (
                  <div
                    key={req.id}
                    onClick={() => onInspect(req)}
                    className="cursor-pointer px-3.5 py-3.5 transition-colors active:bg-muted/40 hover:bg-muted/25"
                  >
                    <div className="flex items-start gap-3">
                      <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg border border-border/80 bg-muted/60 text-muted-foreground">
                        <RequestTypeIcon type={req.request_type} className="size-4" />
                      </div>

                      <div className="min-w-0 flex-1">
                        {/* Row 1: Title + inline status dot & chevron */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span className="truncate text-[13.5px] font-semibold text-foreground">
                              {req.title}
                            </span>
                            {req.priority === 'urgent' && (
                              <span className="shrink-0 text-[10.5px] font-semibold text-[var(--fy-rose)]">
                                · Urgent
                              </span>
                            )}
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-foreground/90">
                              <span className={`size-1.5 rounded-full ${statusMeta.dotClass}`} />
                              {statusMeta.label}
                            </span>
                            <ChevronRight className="size-3.5 text-muted-foreground/60" />
                          </div>
                        </div>

                        {/* Row 2: Ref · Type · Employee (single clean line, no dangling dot) */}
                        <p className="mt-0.5 truncate text-[11.5px] text-muted-foreground">
                          <span className="font-mono font-medium text-foreground/80">
                            {req.reference_no}
                          </span>
                          {' · '}
                          {meta.shortLabel}
                          {showEmployee && req.employee?.full_name
                            ? ` · ${req.employee.full_name}`
                            : ''}
                        </p>

                        {/* Row 3: Primary Value / Dates on left · Subtle Filed Date / Lock on right */}
                        <div className="mt-2 flex items-center justify-between gap-2 text-[12px]">
                          <div className="min-w-0 truncate">
                            {req.amount != null ? (
                              <span className="font-semibold text-emerald-700 [.fy-dark_&]:text-emerald-300">
                                {formatPHP(req.amount)}
                              </span>
                            ) : req.total_hours != null ? (
                              <span className="font-medium text-foreground/90">
                                {req.total_hours} hrs · {formatDate(req.start_date)}
                              </span>
                            ) : (
                              <span className="font-medium text-foreground/90">
                                {formatDate(req.start_date)}
                                {req.end_date && req.end_date !== req.start_date
                                  ? ` – ${formatDate(req.end_date)}`
                                  : ''}
                                {req.total_days != null
                                  ? ` (${req.total_days} ${Number(req.total_days) === 1 ? 'day' : 'days'})`
                                  : ''}
                              </span>
                            )}
                          </div>
                          <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground">
                            {req.boss_status === 'approved' ? (
                              <>
                                <Lock className="size-2.5 opacity-75" />
                                <span>{formatDate(req.created_at)}</span>
                              </>
                            ) : isReadyForBoss(req) ? (
                              <span className="font-medium text-[var(--fy-text)]">
                                Ready for Boss
                              </span>
                            ) : waitReason ? (
                              <span className="max-w-[140px] truncate">{waitReason}</span>
                            ) : (
                              <span>Filed {formatDate(req.created_at)}</span>
                            )}
                          </span>
                        </div>

                        {/* Optional Inline Quick Actions (only rendered when actionable) */}
                        {hasQuickActions && (
                          <div
                            className="mt-2.5 flex items-center justify-end gap-2 border-t border-border/50 pt-2.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {canBossQuick && onQuickApprove && (
                              <Button
                                variant="default"
                                size="sm"
                                disabled={quickApprovingId === req.id}
                                onClick={() => onQuickApprove(req)}
                                className="h-7.5 rounded-lg px-3 text-[11.5px] font-semibold cursor-pointer"
                              >
                                {quickApprovingId === req.id ? 'Approving...' : 'Approve'}
                              </Button>
                            )}
                            {canHrQuick && onQuickEndorse && (
                              <Button
                                variant="default"
                                size="sm"
                                disabled={quickEndorsingId === req.id}
                                onClick={() => onQuickEndorse(req)}
                                className="h-7.5 rounded-lg px-3 text-[11.5px] font-semibold cursor-pointer"
                              >
                                {quickEndorsingId === req.id ? 'Sending...' : 'Send to Boss'}
                              </Button>
                            )}
                            {canAcctQuick && onQuickVerify && (
                              <Button
                                variant="default"
                                size="sm"
                                disabled={quickVerifyingId === req.id}
                                onClick={() => onQuickVerify(req)}
                                className="h-7.5 rounded-lg px-3 text-[11.5px] font-semibold cursor-pointer"
                              >
                                {quickVerifyingId === req.id ? 'Sending...' : 'Send to Boss'}
                              </Button>
                            )}
                            {canCancelRow && (
                              <Button
                                variant="ghost"
                                size="sm"
                                disabled={cancellingId === req.id}
                                onClick={() => handleCancelRequest(req)}
                                className="h-7.5 rounded-lg px-2.5 text-[11.5px] text-destructive hover:text-destructive cursor-pointer"
                              >
                                Cancel
                              </Button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/50 hover:bg-muted/50">
                  <TableHead className="w-12 p-4">
                    <Checkbox
                      checked={allOnPageSelected}
                      onCheckedChange={toggleAllOnPage}
                      aria-label="Select all forms on this page"
                    />
                  </TableHead>
                  <TableHead className={HEAD_CLASS}>Form / Subject</TableHead>
                  {showEmployee && <TableHead className={HEAD_CLASS}>Employee</TableHead>}
                  <TableHead className={HEAD_CLASS}>Type</TableHead>
                  <TableHead className={HEAD_CLASS}>Dates / Value</TableHead>
                  <TableHead className={`${HEAD_CLASS} text-center`}>Status</TableHead>
                  <TableHead className={HEAD_CLASS}>Filed Date</TableHead>
                  <TableHead className={`${HEAD_CLASS} text-right`}>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {currentItems.map((req) => {
                  const meta = REQUEST_TYPE_META[req.request_type];
                  const statusMeta = STATUS_META[req.status];
                  const isOpen = ['pending', 'hr_endorsed', 'accounting_verified'].includes(
                    req.status
                  );
                  const isSelected = selectedIds.includes(req.id);

                  return (
                    <TableRow
                      key={req.id}
                      data-state={isSelected ? 'selected' : undefined}
                      onClick={() => onInspect(req)}
                      className="cursor-pointer hover:bg-muted/30"
                    >
                      <TableCell
                        className="p-4"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Checkbox
                          checked={isSelected}
                          onCheckedChange={() => toggleRowSelection(req.id)}
                          aria-label={`Select ${req.reference_no}`}
                        />
                      </TableCell>

                      <TableCell className="p-4">
                        <div className="flex items-center gap-3">
                          <Avatar className="size-10 border border-border bg-[var(--fy-soft)]">
                            <AvatarFallback className="bg-[var(--fy-soft)] text-[var(--fy-text)]">
                              <RequestTypeIcon type={req.request_type} className="size-4" />
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0 max-w-[260px]">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-sm font-medium text-foreground">
                                {req.title}
                              </span>
                              {req.priority === 'urgent' && (
                                <AlertTriangle className="size-3.5 shrink-0 text-[var(--fy-rose)]" />
                              )}
                            </div>
                            <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                              <span className="font-mono font-semibold text-foreground/85">
                                {req.reference_no}
                              </span>
                              <span>·</span>
                              <span className="truncate">
                                {getSubtypeLabel(req.request_type, req.subtype)}
                              </span>
                            </div>
                          </div>
                        </div>
                      </TableCell>

                      {showEmployee && (
                        <TableCell className="p-4 text-xs">
                          <div className="font-medium text-foreground">
                            {req.employee?.full_name ?? 'Staff Member'}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {req.employee?.department ?? ''}
                          </div>
                        </TableCell>
                      )}

                      <TableCell className="p-4 text-xs text-muted-foreground">
                        <div className="font-medium text-foreground">{meta.shortLabel}</div>
                        <div className="text-[11px]">{meta.routedTo}</div>
                      </TableCell>

                      <TableCell className="p-4 text-xs">
                        {req.amount != null ? (
                          <div>
                            <div className="font-semibold text-emerald-700 [.fy-dark_&]:text-emerald-300">
                              {formatPHP(req.amount)}
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              {req.request_type === 'payment_request' &&
                              (req.metadata?.rfp_due_date || req.start_date)
                                ? `Due: ${formatDate(req.metadata?.rfp_due_date || req.start_date)}`
                                : req.request_type === 'purchase_request' &&
                                    (req.metadata?.pr_needed_by_date || req.start_date)
                                  ? `Need: ${formatDate(req.metadata?.pr_needed_by_date || req.start_date)}`
                                  : req.expense_date
                                    ? formatDate(req.expense_date)
                                    : req.metadata?.liquidation_date
                                      ? `Liq: ${formatDate(req.metadata.liquidation_date)}`
                                      : meta.formCode}
                            </div>
                          </div>
                        ) : req.total_hours != null ? (
                          <div>
                            <div className="font-semibold text-[var(--fy-text)]">
                              {req.total_hours} hrs
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              {formatDate(req.start_date)}
                            </div>
                          </div>
                        ) : (
                          <div>
                            <div className="font-medium text-foreground">
                              {formatDate(req.start_date)}
                              {req.end_date && req.end_date !== req.start_date
                                ? ` – ${formatDate(req.end_date)}`
                                : ''}
                            </div>
                            {req.total_days != null && (
                              <div className="text-[11px] font-semibold text-[var(--fy-text)]">
                                {req.total_days}{' '}
                                {Number(req.total_days) === 1 ? 'day' : 'days'}
                              </div>
                            )}
                          </div>
                        )}
                      </TableCell>

                      <TableCell className="p-4 text-center">
                        <div className="inline-flex flex-col items-center gap-1">
                          <Badge
                            variant="outline"
                            className={`px-2.5 py-0.5 font-semibold ${STATUS_BADGE_CLASSES[req.status]}`}
                          >
                            {statusMeta.label}
                          </Badge>
                          {req.boss_status === 'approved' ? (
                            <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-muted-foreground">
                              <Lock className="size-2.5 opacity-80" />
                              Locked
                            </span>
                          ) : getBossWaitReason(req) ? (
                            <span className="text-[10px] font-medium text-muted-foreground">
                              {getBossWaitReason(req)}
                            </span>
                          ) : isReadyForBoss(req) ? (
                            <span className="text-[10px] font-semibold text-[var(--fy-text)]">
                              Ready for Boss
                            </span>
                          ) : null}
                        </div>
                      </TableCell>

                      <TableCell className="whitespace-nowrap p-4 text-xs text-muted-foreground">
                        {formatDate(req.created_at)}
                      </TableCell>

                      <TableCell
                        className="p-4 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-8 px-3 text-xs cursor-pointer"
                            >
                              Actions
                              <ChevronDown className="size-3.5" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuGroup>
                              <DropdownMenuItem
                                className="cursor-pointer py-2"
                                onClick={() => onInspect(req)}
                              >
                                <Eye className="size-3.5 text-primary" />
                                View Digital Slip
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                className="cursor-pointer py-2"
                                onClick={() => {
                                  onInspect(req);
                                  setTimeout(() => window.print(), 250);
                                }}
                              >
                                <Printer className="size-3.5 text-muted-foreground" />
                                Print / Save PDF
                              </DropdownMenuItem>
                              {req.boss_status === 'approved' ? (
                                <>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem
                                    disabled
                                    className="py-2 text-[11px] font-semibold text-muted-foreground"
                                  >
                                    <Lock className="size-3.5" />
                                    Locked in History (Read-Only)
                                  </DropdownMenuItem>
                                </>
                              ) : (
                                <>
                                  {onQuickVerify &&
                                    req.accounting_status === 'pending' &&
                                    !['rejected', 'cancelled'].includes(req.status) && (
                                      <>
                                        <DropdownMenuSeparator />
                                        <DropdownMenuItem
                                          disabled={quickVerifyingId === req.id}
                                          onClick={() => onQuickVerify(req)}
                                          className="cursor-pointer py-2 font-semibold text-teal-600 focus:text-teal-600 dark:text-teal-300 dark:focus:text-teal-300"
                                        >
                                          <CheckCircle2 className="size-3.5" />
                                          {quickVerifyingId === req.id
                                            ? 'Sending to Boss...'
                                            : 'Approve & Send to Boss'}
                                        </DropdownMenuItem>
                                      </>
                                    )}
                                  {onQuickEndorse &&
                                    req.hr_status === 'pending' &&
                                    !['rejected', 'cancelled'].includes(req.status) && (
                                      <>
                                        <DropdownMenuSeparator />
                                        <DropdownMenuItem
                                          disabled={quickEndorsingId === req.id}
                                          onClick={() => onQuickEndorse(req)}
                                          className="cursor-pointer py-2 font-semibold text-sky-600 focus:text-sky-600 dark:text-sky-300 dark:focus:text-sky-300"
                                        >
                                          <CheckCircle2 className="size-3.5" />
                                          {quickEndorsingId === req.id
                                            ? 'Sending to Boss...'
                                            : 'Approve & Send to Boss'}
                                        </DropdownMenuItem>
                                      </>
                                    )}
                                  {onQuickApprove && isReadyForBoss(req) && (
                                      <>
                                        <DropdownMenuSeparator />
                                        <DropdownMenuItem
                                          disabled={quickApprovingId === req.id}
                                          onClick={() => onQuickApprove(req)}
                                          className="cursor-pointer py-2 font-semibold text-emerald-600 focus:text-emerald-600 dark:text-emerald-300 dark:focus:text-emerald-300"
                                        >
                                          <CheckCircle2 className="size-3.5" />
                                          {quickApprovingId === req.id
                                            ? 'Approving...'
                                            : '1-Click Boss Approve'}
                                        </DropdownMenuItem>
                                      </>
                                    )}
                                  {allowCancel && isOpen && (
                                    <>
                                      <DropdownMenuSeparator />
                                      <DropdownMenuItem
                                        disabled={cancellingId === req.id}
                                        onClick={() => handleCancelRequest(req)}
                                        className="cursor-pointer py-2 text-destructive focus:text-destructive"
                                      >
                                        <XCircle className="size-3.5" />
                                        {cancellingId === req.id
                                          ? 'Cancelling...'
                                          : 'Cancel Request'}
                                      </DropdownMenuItem>
                                    </>
                                  )}
                                </>
                              )}
                            </DropdownMenuGroup>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            </div>

            {/* Datatable-1 Pagination Footer */}
            <div className="flex flex-col items-center justify-between gap-3 border-t border-border px-4 py-3.5 sm:flex-row sm:px-5">
              <p className="text-xs text-muted-foreground">
                Showing <span className="font-semibold text-foreground">{startIdx}</span> to{' '}
                <span className="font-semibold text-foreground">{endIdx}</span> of{' '}
                <span className="font-semibold text-foreground">{filtered.length}</span> digital{' '}
                {filtered.length === 1 ? 'form' : 'forms'}
              </p>

              <ButtonGroup>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="h-8 gap-1 px-2.5 text-xs cursor-pointer"
                >
                  <ChevronLeft className="size-3.5" />
                  Prev
                </Button>
                {Array.from({ length: totalPages }, (_, i) => i + 1)
                  .filter(
                    (p) =>
                      p === 1 ||
                      p === totalPages ||
                      Math.abs(p - currentPage) <= 1
                  )
                  .map((p) => (
                    <Button
                      key={p}
                      variant={p === currentPage ? 'default' : 'outline'}
                      size="sm"
                      onClick={() => setCurrentPage(p)}
                      className="h-8 min-w-8 px-2.5 text-xs cursor-pointer"
                    >
                      {p}
                    </Button>
                  ))}
                <Button
                  variant="outline"
                  size="sm"
                  disabled={currentPage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="h-8 gap-1 px-2.5 text-xs cursor-pointer"
                >
                  Next
                  <ChevronRight className="size-3.5" />
                </Button>
              </ButtonGroup>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

export default EmployeeFormsDatatable;
