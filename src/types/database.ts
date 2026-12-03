export type UserRole = 'employee' | 'hr' | 'boss' | 'accounting';

export type RequestType =
  | 'leave'
  | 'overtime'
  | 'reimbursement'
  | 'official_business'
  | 'cash_advance'
  | 'liquidation'
  | 'purchase_request'
  | 'payment_request'
  | 'other';

export type RequestStatus =
  | 'draft'
  | 'pending'
  | 'needs_revision'
  | 'hr_endorsed'
  | 'accounting_verified'
  | 'approved'
  | 'paid'
  | 'rejected'
  | 'cancelled';

export type HrStatus = 'not_required' | 'pending' | 'endorsed' | 'approved' | 'rejected' | 'revision_requested';
export type BossStatus = 'not_required' | 'pending' | 'approved' | 'rejected' | 'revision_requested';
export type AccountingStatus = 'not_required' | 'pending' | 'verified' | 'paid' | 'rejected' | 'revision_requested';
export type PaymentMethod = 'bank_transfer' | 'gcash' | 'check' | 'cash' | 'payroll';

export interface Profile {
  id: string;
  employee_code: string | null;
  email: string;
  full_name: string;
  department: string;
  position: string;
  phone: string | null;
  role: UserRole;
  hire_date: string;
  is_active: boolean;
  avatar_url: string | null;
  signature_data: string | null;
  created_at: string;
  updated_at: string;
}

export interface LeaveBalance {
  id: number;
  employee_id: string;
  year: number;
  vacation_total: number;
  vacation_used: number;
  sick_total: number;
  sick_used: number;
  emergency_total: number;
  emergency_used: number;
  created_at: string;
  updated_at: string;
}

export interface ExpenseLineItem {
  expense_date?: string;
  description: string;
  vendor?: string;
  category: string;
  amount: number;
  receipt_no?: string;
  is_vat?: boolean;
}

export interface ObItineraryStop {
  time: string;
  hospital_or_client: string;
  contact_person: string;
  purpose: string;
}

export interface CashAdvanceBudgetItem {
  category: string;
  description: string;
  amount: number;
}

export interface PurchaseLineItem {
  item_name: string;
  specification?: string;
  qty: number;
  unit: string;
  unit_price: number;
}

export interface VendorQuoteItem {
  vendor_name: string;
  quoted_amount: number;
  payment_terms?: string;
  lead_time?: string;
  recommended?: boolean;
}

export interface RequestMetadata {
  employee_signature?: string;
  employee_signature_type?: 'drawn' | 'typed';
  signed_at?: string;

  // Leave Application fields
  leave_pay_type?: 'with_pay' | 'without_pay';
  return_to_work_date?: string;
  cover_person?: string;
  contact_during_leave?: string;
  handover_notes?: string;
  half_day?: boolean;
  half_day_period?: 'AM' | 'PM';

  // Overtime Authorization fields (PH DOLE)
  ot_filing_mode?: 'pre_approval' | 'post_rendered';
  break_minutes?: number;
  gross_hours?: number;
  dole_rate_label?: string;
  payroll_cutoff?: string;
  deliverable_ref?: string;

  // Expense Reimbursement fields (PH BIR)
  cost_center?: string;
  charge_to_account?: string;
  line_items?: ExpenseLineItem[];
  vat_total?: number;
  non_vat_total?: number;
  bank_or_gcash_details?: string;

  // Official Business / Field Work fields
  ob_itinerary?: ObItineraryStop[];
  dtr_attendance_credit?: 'full_day_ob' | 'partial_day_office';
  transportation_mode?: string;
  vehicle_plate_no?: string;
  estimated_field_budget?: number;

  // Cash Advance fields
  date_needed?: string;
  liquidation_date?: string;
  trip_or_event_location?: string;
  budget_items?: CashAdvanceBudgetItem[];
  liquidation_undertaking_accepted?: boolean;

  // Cash Advance Liquidation fields (MQ-FIN-03)
  parent_ca_reference?: string;
  parent_ca_title?: string;
  cash_advanced_amount?: number;
  total_liquidated_amount?: number;
  net_settlement_amount?: number;
  settlement_direction?: 'refund_to_company' | 'reimburse_employee' | 'exact_match';
  refund_method?: string;
  refund_reference?: string;

  // Purchase Request fields (MQ-FIN-04)
  pr_needed_by_date?: string;
  pr_delivery_location?: string;
  pr_budget_status?: 'budgeted' | 'unbudgeted';
  pr_items?: PurchaseLineItem[];
  pr_vendor_quotes?: VendorQuoteItem[];
  pr_preferred_vendor?: string;
  pr_vendor_justification?: string;

  // Request for Payment fields (MQ-FIN-05)
  parent_pr_reference?: string;
  parent_pr_title?: string;
  rfp_payee_name?: string;
  rfp_payee_tin?: string;
  rfp_invoice_no?: string;
  rfp_invoice_date?: string;
  rfp_due_date?: string;
  rfp_gross_amount?: number;
  rfp_vat_status?: 'vat_inclusive' | 'non_vat' | 'vat_exempt';
  rfp_ewt_rate?: number;
  rfp_ewt_amount?: number;
  rfp_net_payable?: number;
  rfp_bank_name?: string;
  rfp_account_name?: string;
  rfp_account_number?: string;

  // Dynamic Other HR / Admin Request fields
  undertime_departure_time?: string;
  undertime_regular_end?: string;
  undertime_hours?: number;
  schedule_work_mode?: 'shift_change' | 'wfh' | 'hybrid';
  current_schedule?: string;
  requested_schedule?: string;
  coe_purpose?: string;
  coe_with_compensation?: boolean;
  coe_addressed_to?: string;
  coe_format?: 'digital_pdf' | 'printed_copy';
  payroll_doc_type?: string;
  payroll_coverage_period?: string;
  supply_category?: string;
  supply_quantity?: string;

  [key: string]: unknown;
}

export interface FormRequest {
  id: string;
  reference_no: string;
  employee_id: string;
  parent_request_id?: string | null;
  revision_count?: number;
  request_type: RequestType;
  subtype: string | null;
  title: string;
  description: string;
  status: RequestStatus;
  priority: 'normal' | 'urgent';
  start_date: string | null;
  end_date: string | null;
  start_time: string | null;
  end_time: string | null;
  total_days: number | null;
  total_hours: number | null;
  credits_deducted: boolean;
  destination: string | null;
  client_or_hospital: string | null;
  amount: number | null;
  currency: string;
  expense_date: string | null;
  merchant_name: string | null;
  receipt_or_number: string | null;
  payment_method: PaymentMethod | null;
  metadata: RequestMetadata;
  hr_status: HrStatus;
  hr_reviewed_by: string | null;
  hr_reviewed_at: string | null;
  hr_remarks: string | null;
  boss_status: BossStatus;
  boss_reviewed_by: string | null;
  boss_reviewed_at: string | null;
  boss_remarks: string | null;
  accounting_status: AccountingStatus;
  accounting_reviewed_by: string | null;
  accounting_reviewed_at: string | null;
  accounting_remarks: string | null;
  disbursement_reference: string | null;
  paid_at: string | null;
  created_at: string;
  updated_at: string;
  employee?: Profile;
  hr_reviewer?: Pick<Profile, 'id' | 'full_name' | 'position' | 'signature_data'> | null;
  boss_reviewer?: Pick<Profile, 'id' | 'full_name' | 'position' | 'signature_data'> | null;
  accounting_reviewer?: Pick<Profile, 'id' | 'full_name' | 'position' | 'signature_data'> | null;
}

export interface RequestAttachment {
  id: string;
  request_id: string;
  uploaded_by: string;
  file_name: string;
  file_path: string;
  mime_type: string;
  file_size: number;
  created_at: string;
}

export interface RequestActivityLog {
  id: number;
  request_id: string;
  actor_id: string | null;
  actor_name: string;
  actor_role: string;
  action: string;
  remarks: string | null;
  created_at: string;
}

export interface Announcement {
  id: number;
  title: string;
  body: string;
  category: 'general' | 'hr_policy' | 'payroll' | 'holiday' | 'urgent';
  is_pinned: boolean;
  published_by: string | null;
  created_at: string;
  updated_at: string;
  author?: Pick<Profile, 'id' | 'full_name' | 'role'> | null;
}

export interface HistoryExportSnapshotRow {
  reference_no: string;
  created_at: string;
  employee_name: string;
  employee_code: string;
  department: string;
  request_type: RequestType;
  request_type_label: string;
  subtype_label: string;
  title: string;
  description: string;
  status: RequestStatus;
  priority: 'normal' | 'urgent';
  start_date: string | null;
  end_date: string | null;
  total_days: number | null;
  total_hours: number | null;
  amount: number | null;
  receipt_or_number: string | null;
  disbursement_reference: string | null;
  hr_status: HrStatus;
  hr_reviewer_name: string | null;
  hr_reviewed_at: string | null;
  hr_remarks: string | null;
  accounting_status: AccountingStatus;
  accounting_reviewer_name: string | null;
  accounting_reviewed_at: string | null;
  accounting_remarks: string | null;
  boss_status: BossStatus;
  boss_reviewer_name: string | null;
  boss_reviewed_at: string | null;
  boss_remarks: string | null;
}

export interface HistoryExportArchive {
  id: string;
  archive_code: string;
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
  notes: string | null;
  created_at: string;
}

export type StaffInvitationStatus = 'pending' | 'accepted' | 'declined' | 'revoked' | 'expired';

export interface StaffInvitation {
  id: string;
  invite_token: string;
  email: string;
  full_name: string;
  department: string;
  position: string;
  role: UserRole;
  status: StaffInvitationStatus;
  invited_by: string;
  invited_by_name: string;
  invited_by_role: 'boss' | 'hr';
  invited_auth_user_id: string | null;
  email_sent: boolean;
  email_delivery_note: string | null;
  accepted_user_id: string | null;
  accepted_at: string | null;
  expires_at: string;
  created_at: string;
}

export type NotificationType =
  | 'form_submitted'
  | 'form_resubmitted'
  | 'stage1_cleared'
  | 'boss_ready'
  | 'approved'
  | 'paid'
  | 'rejected'
  | 'revision_requested'
  | 'memo_published'
  | 'overdue_ca';

export interface NotificationItem {
  id: string;
  user_id: string;
  actor_id: string | null;
  actor_name: string | null;
  request_id: string | null;
  announcement_id: number | null;
  type: NotificationType | string;
  title: string;
  message: string;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}

export type SecurityEventType =
  | 'sign_in'
  | 'sign_out'
  | 'idle_timeout'
  | 'password_changed'
  | 'mfa_enrolled'
  | 'mfa_verified'
  | 'mfa_disabled'
  | 'sessions_revoked'
  | 'high_value_approval'
  | 'history_exported'
  | 'role_changed'
  | 'account_disabled'
  | 'account_enabled'
  | 'invite_accepted';

export interface SecurityAuditLog {
  id: string;
  actor_id: string | null;
  actor_email: string | null;
  actor_name: string | null;
  actor_role: string | null;
  event_type: SecurityEventType | string;
  severity: 'info' | 'warning' | 'critical';
  portal: string | null;
  summary: string;
  metadata: Record<string, unknown>;
  user_agent: string | null;
  created_at: string;
}
