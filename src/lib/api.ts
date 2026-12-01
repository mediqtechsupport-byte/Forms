import { supabase } from './supabase';
import { compressReceiptImage } from './imageCompression';
import type {
  Announcement,
  FormRequest,
  HistoryExportArchive,
  HistoryExportSnapshotRow,
  LeaveBalance,
  NotificationItem,
  PaymentMethod,
  Profile,
  RequestActivityLog,
  RequestAttachment,
  RequestMetadata,
  RequestType,
  StaffInvitation,
  UserRole,
} from '../types/database';

const REQUEST_SELECT = `
  *,
  employee:profiles!form_requests_employee_id_fkey (
    id, employee_code, email, full_name, department, position, phone, role, hire_date, is_active, avatar_url, signature_data
  ),
  hr_reviewer:profiles!form_requests_hr_reviewed_by_fkey (
    id, full_name, position, avatar_url, signature_data
  ),
  boss_reviewer:profiles!form_requests_boss_reviewed_by_fkey (
    id, full_name, position, avatar_url, signature_data
  ),
  accounting_reviewer:profiles!form_requests_accounting_reviewed_by_fkey (
    id, full_name, position, avatar_url, signature_data
  )
`;

export async function fetchProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();
  if (error) throw error;
  return data as Profile | null;
}

export async function fetchAllProfiles(): Promise<Profile[]> {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data ?? []) as Profile[];
}

export async function updateProfile(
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
): Promise<Profile> {
  const { data, error } = await supabase
    .from('profiles')
    .update(updates)
    .eq('id', profileId)
    .select('*')
    .single();
  if (error) throw error;
  return data as Profile;
}

async function optimizeAvatarImage(file: File): Promise<{ blob: Blob; contentType: string; ext: string }> {
  const mime = resolveAllowedMimeType(file);
  if (!mime.startsWith('image/')) {
    throw new Error('Please choose an image file (JPG, PNG, or WebP).');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Image is larger than 5 MB. Please pick a smaller photo.');
  }

  // Center-crop to a clean 384x384 square JPEG for crisp, fast-loading avatars across all portals
  try {
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('decode_failed'));
        el.src = objectUrl;
      });

      const side = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
      const sx = Math.max(0, Math.floor(((img.naturalWidth || img.width) - side) / 2));
      const sy = Math.max(0, Math.floor(((img.naturalHeight || img.height) - side) / 2));

      const targetSize = 384;
      const canvas = document.createElement('canvas');
      canvas.width = targetSize;
      canvas.height = targetSize;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('no_ctx');

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, sx, sy, side, side, 0, 0, targetSize, targetSize);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.88)
      );
      if (blob) {
        return { blob, contentType: 'image/jpeg', ext: 'jpg' };
      }
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch {
    // Fallback to original file if browser canvas cannot decode format (e.g. HEIC)
  }

  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : mime === 'image/heic' ? 'heic' : 'jpg';
  return { blob: file, contentType: mime, ext };
}

export async function uploadProfileAvatar(profileId: string, file: File): Promise<Profile> {
  const { blob, contentType, ext } = await optimizeAvatarImage(file);
  const storagePath = `${profileId}/avatar.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from('profile-avatars')
    .upload(storagePath, blob, {
      cacheControl: '3600',
      upsert: true,
      contentType,
    });

  if (uploadError) {
    throw new Error(`Avatar upload failed: ${uploadError.message}`);
  }

  const { data: publicData } = supabase.storage.from('profile-avatars').getPublicUrl(storagePath);
  const cacheBustedUrl = `${publicData.publicUrl}?v=${Date.now()}`;

  return updateProfile(profileId, { avatar_url: cacheBustedUrl });
}

export async function removeProfileAvatar(profileId: string): Promise<Profile> {
  const { data: listed } = await supabase.storage.from('profile-avatars').list(profileId);
  if (listed && listed.length > 0) {
    const paths = listed.map((item) => `${profileId}/${item.name}`);
    await supabase.storage.from('profile-avatars').remove(paths);
  }
  return updateProfile(profileId, { avatar_url: null });
}

export async function fetchLeaveBalance(
  employeeId: string,
  year = new Date().getFullYear()
): Promise<LeaveBalance | null> {
  const { data, error } = await supabase
    .from('leave_balances')
    .select('*')
    .eq('employee_id', employeeId)
    .eq('year', year)
    .maybeSingle();
  if (error) throw error;
  return data as LeaveBalance | null;
}

export async function fetchAllLeaveBalances(
  year = new Date().getFullYear()
): Promise<LeaveBalance[]> {
  const { data, error } = await supabase
    .from('leave_balances')
    .select('*')
    .eq('year', year);
  if (error) throw error;
  return (data ?? []) as LeaveBalance[];
}

export async function upsertLeaveBalance(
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
): Promise<LeaveBalance> {
  const { data, error } = await supabase
    .from('leave_balances')
    .upsert({ employee_id: employeeId, year, ...values }, { onConflict: 'employee_id,year' })
    .select('*')
    .single();
  if (error) throw error;
  return data as LeaveBalance;
}

export async function fetchFormRequests(options: {
  scope: 'mine' | 'all';
  userId: string;
}): Promise<FormRequest[]> {
  let query = supabase
    .from('form_requests')
    .select(REQUEST_SELECT)
    .order('created_at', { ascending: false });

  if (options.scope === 'mine') {
    query = query.eq('employee_id', options.userId);
  }

  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as unknown as FormRequest[];
}

export interface CreateFormRequestInput {
  employee_id: string;
  request_type: RequestType;
  subtype: string;
  title: string;
  description: string;
  priority: 'normal' | 'urgent';
  status?: 'draft' | 'pending';
  parent_request_id?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  total_days?: number | null;
  total_hours?: number | null;
  destination?: string | null;
  client_or_hospital?: string | null;
  amount?: number | null;
  expense_date?: string | null;
  merchant_name?: string | null;
  receipt_or_number?: string | null;
  payment_method?: PaymentMethod | null;
  metadata?: RequestMetadata;
}

function resolveAllowedMimeType(file: File): string {
  const raw = (file.type || '').toLowerCase().trim();
  if (raw === 'image/jpg') return 'image/jpeg';
  if (['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf'].includes(raw)) {
    return raw;
  }
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'heic' || ext === 'heif') return 'image/heic';
  if (ext === 'pdf') return 'application/pdf';
  return raw || 'image/jpeg';
}

export async function createFormRequestWithFiles(
  input: CreateFormRequestInput,
  files: File[]
): Promise<FormRequest> {
  const { data: created, error } = await supabase
    .from('form_requests')
    .insert({
      reference_no: '',
      employee_id: input.employee_id,
      parent_request_id: input.parent_request_id || null,
      status: input.status === 'draft' ? 'draft' : 'pending',
      request_type: input.request_type,
      subtype: input.subtype,
      title: input.title,
      description: input.description,
      priority: input.priority,
      start_date: input.start_date || null,
      end_date: input.end_date || null,
      start_time: input.start_time || null,
      end_time: input.end_time || null,
      total_days: input.total_days ?? null,
      total_hours: input.total_hours ?? null,
      destination: input.destination || null,
      client_or_hospital: input.client_or_hospital || null,
      amount: input.amount ?? null,
      expense_date: input.expense_date || null,
      merchant_name: input.merchant_name || null,
      receipt_or_number: input.receipt_or_number || null,
      payment_method: input.payment_method || null,
      metadata: input.metadata ?? {},
    })
    .select(REQUEST_SELECT)
    .single();

  if (error) throw error;

  const request = created as unknown as FormRequest;

  // Upload any attached receipts / supporting documents to private bucket (with safety-net mobile photo compression)
  for (const rawFile of files) {
    const { file } = await compressReceiptImage(rawFile);
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const storagePath = `${input.employee_id}/${request.id}/${Date.now()}-${safeName}`;
    const mimeType = resolveAllowedMimeType(file);

    const { error: uploadError } = await supabase.storage
      .from('request-attachments')
      .upload(storagePath, file, {
        cacheControl: '3600',
        upsert: true,
        contentType: mimeType,
      });

    if (uploadError) {
      throw new Error(`Form saved (${request.reference_no}), but attachment "${file.name}" failed: ${uploadError.message}`);
    }

    const { error: metaError } = await supabase.from('request_attachments').insert({
      request_id: request.id,
      uploaded_by: input.employee_id,
      file_name: file.name,
      file_path: storagePath,
      mime_type: mimeType,
      file_size: file.size,
    });

    if (metaError) throw metaError;
  }

  return request;
}

export async function updateFormRequestWithFiles(
  requestId: string,
  input: CreateFormRequestInput,
  newFiles: File[],
  removedAttachments: { id: string; file_path: string }[] = []
): Promise<FormRequest> {
  const { data: updated, error } = await supabase
    .from('form_requests')
    .update({
      parent_request_id: input.parent_request_id || null,
      status: input.status === 'draft' ? 'draft' : 'pending',
      subtype: input.subtype,
      title: input.title,
      description: input.description,
      priority: input.priority,
      start_date: input.start_date || null,
      end_date: input.end_date || null,
      start_time: input.start_time || null,
      end_time: input.end_time || null,
      total_days: input.total_days ?? null,
      total_hours: input.total_hours ?? null,
      destination: input.destination || null,
      client_or_hospital: input.client_or_hospital || null,
      amount: input.amount ?? null,
      expense_date: input.expense_date || null,
      merchant_name: input.merchant_name || null,
      receipt_or_number: input.receipt_or_number || null,
      payment_method: input.payment_method || null,
      metadata: input.metadata ?? {},
    })
    .eq('id', requestId)
    .select(REQUEST_SELECT)
    .single();

  if (error) throw error;
  const request = updated as unknown as FormRequest;

  if (removedAttachments.length > 0) {
    const ids = removedAttachments.map((a) => a.id);
    const paths = removedAttachments.map((a) => a.file_path).filter(Boolean);
    await supabase.from('request_attachments').delete().in('id', ids);
    if (paths.length > 0) {
      await supabase.storage.from('request-attachments').remove(paths);
    }
  }

  for (const rawFile of newFiles) {
    const { file } = await compressReceiptImage(rawFile);
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const storagePath = `${input.employee_id}/${request.id}/${Date.now()}-${safeName}`;
    const mimeType = resolveAllowedMimeType(file);

    const { error: uploadError } = await supabase.storage
      .from('request-attachments')
      .upload(storagePath, file, {
        cacheControl: '3600',
        upsert: true,
        contentType: mimeType,
      });

    if (uploadError) {
      throw new Error(`Form updated (${request.reference_no}), but attachment "${file.name}" failed: ${uploadError.message}`);
    }

    const { error: metaError } = await supabase.from('request_attachments').insert({
      request_id: request.id,
      uploaded_by: input.employee_id,
      file_name: file.name,
      file_path: storagePath,
      mime_type: mimeType,
      file_size: file.size,
    });

    if (metaError) throw metaError;
  }

  return request;
}

export async function deleteDraftRequest(requestId: string): Promise<void> {
  const { data: atts } = await supabase
    .from('request_attachments')
    .select('file_path')
    .eq('request_id', requestId);
  const paths = (atts ?? []).map((a) => a.file_path).filter(Boolean);
  if (paths.length > 0) {
    await supabase.storage.from('request-attachments').remove(paths);
  }
  const { error } = await supabase
    .from('form_requests')
    .delete()
    .eq('id', requestId)
    .eq('status', 'draft');
  if (error) throw error;
}

export async function fetchNotifications(userId: string): Promise<NotificationItem[]> {
  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(40);
  if (error) throw error;
  return (data ?? []) as NotificationItem[];
}

export async function markNotificationRead(id: string): Promise<void> {
  const { error } = await supabase
    .from('notifications')
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw error;
}

export async function markAllNotificationsRead(userId: string): Promise<void> {
  const { error } = await supabase
    .from('notifications')
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq('user_id', userId)
    .eq('is_read', false);
  if (error) throw error;
}

export type ReviewAction =
  | 'cancel'
  | 'hr_endorse'
  | 'hr_approve'
  | 'hr_reject'
  | 'hr_return'
  | 'boss_approve'
  | 'boss_reject'
  | 'boss_return'
  | 'accounting_verify'
  | 'accounting_pay'
  | 'accounting_reject'
  | 'accounting_return';

export async function reviewFormRequest(params: {
  requestId: string;
  action: ReviewAction;
  remarks?: string;
  disbursementReference?: string;
}): Promise<FormRequest> {
  const { data, error } = await supabase.rpc('review_form_request', {
    p_request_id: params.requestId,
    p_action: params.action,
    p_remarks: params.remarks?.trim() || null,
    p_disbursement_reference: params.disbursementReference?.trim() || null,
  });

  if (error) throw error;
  return data as unknown as FormRequest;
}

export async function fetchRequestAttachments(
  requestId: string
): Promise<(RequestAttachment & { signedUrl?: string })[]> {
  const { data, error } = await supabase
    .from('request_attachments')
    .select('*')
    .eq('request_id', requestId)
    .order('created_at', { ascending: true });

  if (error) throw error;
  const rows = (data ?? []) as RequestAttachment[];

  return Promise.all(
    rows.map(async (row) => {
      const { data: signed } = await supabase.storage
        .from('request-attachments')
        .createSignedUrl(row.file_path, 600);
      return { ...row, signedUrl: signed?.signedUrl };
    })
  );
}

export async function fetchRequestActivityLogs(requestId: string): Promise<RequestActivityLog[]> {
  const { data, error } = await supabase
    .from('request_activity_logs')
    .select('*')
    .eq('request_id', requestId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return (data ?? []) as RequestActivityLog[];
}

export async function fetchAnnouncements(): Promise<Announcement[]> {
  const { data, error } = await supabase
    .from('announcements')
    .select(
      `
      *,
      author:profiles!announcements_published_by_fkey (id, full_name, role)
    `
    )
    .order('is_pinned', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(12);

  if (error) throw error;
  return (data ?? []) as unknown as Announcement[];
}

export async function createAnnouncement(input: {
  title: string;
  body: string;
  category: Announcement['category'];
  is_pinned: boolean;
  published_by: string;
}): Promise<Announcement> {
  const { data, error } = await supabase
    .from('announcements')
    .insert(input)
    .select(
      `
      *,
      author:profiles!announcements_published_by_fkey (id, full_name, role)
    `
    )
    .single();
  if (error) throw error;
  return data as unknown as Announcement;
}

export async function deleteAnnouncement(id: number): Promise<void> {
  const { error } = await supabase.from('announcements').delete().eq('id', id);
  if (error) throw error;
}

export async function fetchHistoryExportArchives(): Promise<HistoryExportArchive[]> {
  const { data, error } = await supabase
    .from('history_export_archives')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw error;
  return (data ?? []) as unknown as HistoryExportArchive[];
}

export interface SaveHistoryExportArchiveInput {
  exported_by: string;
  exported_by_name: string;
  exported_by_role: 'boss' | 'hr';
  target_employee_id: string | null;
  target_employee_name: string;
  target_employee_code: string | null;
  report_title: string;
  filter_summary: {
    statusFilter?: string;
    typeFilter?: string;
    dateFrom?: string;
    dateTo?: string;
  };
  record_count: number;
  total_leave_days: number;
  total_ot_hours: number;
  total_amount: number;
  snapshot_rows: HistoryExportSnapshotRow[];
  notes?: string | null;
}

export async function saveHistoryExportArchive(
  input: SaveHistoryExportArchiveInput
): Promise<HistoryExportArchive> {
  const { data, error } = await supabase
    .from('history_export_archives')
    .insert({
      archive_code: '',
      exported_by: input.exported_by,
      exported_by_name: input.exported_by_name,
      exported_by_role: input.exported_by_role,
      target_employee_id: input.target_employee_id,
      target_employee_name: input.target_employee_name,
      target_employee_code: input.target_employee_code,
      report_title: input.report_title,
      filter_summary: input.filter_summary,
      record_count: input.record_count,
      total_leave_days: input.total_leave_days,
      total_ot_hours: input.total_ot_hours,
      total_amount: input.total_amount,
      snapshot_rows: input.snapshot_rows,
      notes: input.notes?.trim() || null,
    })
    .select('*')
    .single();
  if (error) throw error;
  return data as unknown as HistoryExportArchive;
}

export function canAccessRolePortal(userRole: UserRole, targetPortal: UserRole): boolean {
  return userRole === targetPortal;
}

/* -------------------------------------------------------------------------- */
/*                     Staff Email Invitations & Acceptance                   */
/* -------------------------------------------------------------------------- */

async function extractFnError(data: unknown, error: unknown, fallback: string): Promise<string> {
  if (data && typeof data === 'object' && 'error' in data && typeof (data as { error?: unknown }).error === 'string') {
    return (data as { error: string }).error;
  }
  if (error && typeof error === 'object' && 'context' in error) {
    const ctx = (error as { context?: unknown }).context;
    if (ctx instanceof Response) {
      try {
        const parsed = await ctx.json();
        if (parsed && typeof parsed.error === 'string') return parsed.error;
      } catch {
        // ignore JSON parse issues
      }
    }
  }
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

export async function fetchStaffInvitations(): Promise<StaffInvitation[]> {
  const { data, error } = await supabase
    .from('staff_invitations')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw error;
  return (data ?? []) as StaffInvitation[];
}

async function invokeAuthEdgeFunction<T>(
  fnName: string,
  body: Record<string, unknown>,
  fallbackError: string
): Promise<T> {
  const getToken = async (forceRefresh = false): Promise<string> => {
    if (forceRefresh) {
      const { data: refreshed } = await supabase.auth.refreshSession();
      if (refreshed.session?.access_token) return refreshed.session.access_token;
    }
    const { data: sessionData } = await supabase.auth.getSession();
    const session = sessionData.session;
    const expiresAtMs = (session?.expires_at ?? 0) * 1000;
    if (!session?.access_token || expiresAtMs < Date.now() + 60_000) {
      const { data: refreshed } = await supabase.auth.refreshSession();
      if (refreshed.session?.access_token) return refreshed.session.access_token;
    }
    if (session?.access_token) return session.access_token;
    throw new Error('Your session expired or changed in another tab. Please sign in again.');
  };

  let token = await getToken(false);
  let res = await supabase.functions.invoke(fnName, {
    body,
    headers: { Authorization: `Bearer ${token}` },
  });

  // Auto-retry once with a freshly refreshed JWT on 401
  const status =
    res.error && typeof res.error === 'object' && 'context' in res.error && res.error.context instanceof Response
      ? res.error.context.status
      : null;

  if (status === 401) {
    token = await getToken(true);
    res = await supabase.functions.invoke(fnName, {
      body,
      headers: { Authorization: `Bearer ${token}` },
    });
  }

  if (res.error || (res.data && typeof res.data === 'object' && 'error' in res.data)) {
    throw new Error(await extractFnError(res.data, res.error, fallbackError));
  }
  return res.data as T;
}

export async function sendStaffInvite(input: {
  full_name: string;
  email: string;
  department: string;
  position: string;
  role: UserRole;
  portal_base_url: string;
}): Promise<{
  invitation: StaffInvitation;
  accept_url: string;
  email_sent: boolean;
  email_delivery_note: string;
}> {
  return invokeAuthEdgeFunction(
    'send-staff-invite',
    { action: 'send', ...input },
    'Unable to send staff invitation.'
  );
}

export async function revokeStaffInvite(invitationId: string): Promise<void> {
  await invokeAuthEdgeFunction(
    'send-staff-invite',
    { action: 'revoke', invitation_id: invitationId },
    'Unable to revoke invitation.'
  );
}

export interface InvitePreview {
  email: string;
  full_name: string;
  department: string;
  position: string;
  role: UserRole;
  invited_by_name: string;
  invited_by_role: 'boss' | 'hr';
  status: StaffInvitation['status'];
  expires_at: string;
  created_at: string;
}

export async function lookupStaffInvite(token: string): Promise<InvitePreview> {
  const { data, error } = await supabase.functions.invoke('accept-staff-invite', {
    body: { mode: 'lookup', token },
  });
  if (error || (data && typeof data === 'object' && 'error' in data)) {
    throw new Error(await extractFnError(data, error, 'Invitation not found or expired.'));
  }
  return (data as { invitation: InvitePreview }).invitation;
}

export async function acceptStaffInvite(params: {
  token: string;
  password: string;
  full_name: string;
}): Promise<{ ok: boolean; email: string; role: UserRole; full_name: string }> {
  const { data, error } = await supabase.functions.invoke('accept-staff-invite', {
    body: { mode: 'accept', ...params },
  });
  if (error || (data && typeof data === 'object' && 'error' in data)) {
    throw new Error(await extractFnError(data, error, 'Unable to accept invitation.'));
  }
  return data as { ok: boolean; email: string; role: UserRole; full_name: string };
}

export async function declineStaffInvite(token: string): Promise<void> {
  const { data, error } = await supabase.functions.invoke('accept-staff-invite', {
    body: { mode: 'decline', token },
  });
  if (error || (data && typeof data === 'object' && 'error' in data)) {
    throw new Error(await extractFnError(data, error, 'Unable to decline invitation.'));
  }
}

export type FormNotificationEvent =
  | 'submitted'
  | 'resubmitted'
  | 'stage1_approved'
  | 'boss_approved'
  | 'revision_requested'
  | 'rejected';

export async function notifyFormEvent(
  requestId: string,
  event: FormNotificationEvent,
  portalBaseUrl?: string
): Promise<void> {
  const resolvedBase =
    portalBaseUrl ||
    (typeof window !== 'undefined' && window.location.origin.startsWith('https://')
      ? `${window.location.origin}${window.location.pathname}`.replace(/\/+$/, '')
      : 'https://mediqtechsupport-byte.github.io/Forms');

  await invokeAuthEdgeFunction(
    'notify-form-event',
    {
      request_id: requestId,
      event,
      portal_base_url: resolvedBase,
    },
    'Unable to dispatch form email notification.'
  );
}
