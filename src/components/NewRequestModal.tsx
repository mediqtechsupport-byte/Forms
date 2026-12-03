import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  X,
  Upload,
  Plus,
  Trash2,
  Send,
  Loader2,
  Paperclip,
  AlertCircle,
  ShieldAlert,
  CheckCircle2,
  MapPin,
  Camera,
  FileText,
  Receipt,
  Save,
  RotateCcw,
  FileCheck2,
  ShoppingCart,
  Star,
  Lock,
  Check,
} from 'lucide-react';
import {
  CA_BUDGET_CATEGORIES,
  COE_PURPOSES,
  DOLE_OT_RATES,
  EXPENSE_COST_CENTERS,
  EXPENSE_LINE_CATEGORIES,
  OB_TRANSPORT_MODES,
  PAYMENT_METHOD_LABELS,
  PR_PAYMENT_TERMS,
  PR_UNIT_OPTIONS,
  REQUEST_TYPE_META,
  RFP_EWT_OPTIONS,
  SUBTYPE_OPTIONS,
  addDaysIso,
  calculateBusinessDays,
  calculateHours,
  formatPHP,
  getCashAdvanceLiquidationState,
  getDefaultPayrollCutoff,
  getPayrollCutoffOptions,
} from '../lib/constants';
import { useAppData } from '../contexts/DataContext';
import { useToast } from '../contexts/ToastContext';
import { compressReceiptImage, formatFileSize } from '../lib/imageCompression';
import { RequestTypeIcon } from './StatusBadges';
import { SignaturePad } from './SignaturePad';
import type {
  CashAdvanceBudgetItem,
  ExpenseLineItem,
  FormRequest,
  ObItineraryStop,
  PaymentMethod,
  PurchaseLineItem,
  RequestAttachment,
  RequestType,
  VendorQuoteItem,
} from '../types/database';

interface NewRequestModalProps {
  open: boolean;
  formType: RequestType;
  editingRequest?: FormRequest | null;
  defaultParentCaId?: string | null;
  onClose: () => void;
}

const todayIso = () => new Date().toISOString().slice(0, 10);

function nextWorkingDayIso(dateIso: string): string {
  if (!dateIso) return '';
  const d = new Date(`${dateIso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return '';
  d.setDate(d.getDate() + 1);
  while (d.getDay() === 0 || d.getDay() === 6) {
    d.setDate(d.getDate() + 1);
  }
  return d.toISOString().slice(0, 10);
}

/* Shared Enterprise Editorial Form Classes (Ramp / Stripe / Linear Precision) */
const SECTION_CARD =
  'space-y-4 border-b border-[#dfd5c5] py-5 first:pt-1 last:border-b-0 sm:py-6';
const SECTION_EYEBROW =
  'text-[11px] font-semibold tracking-[0.08em] text-[#5c6370] uppercase';
const LABEL_CLS = 'mb-1.5 block text-xs font-medium text-[#3f4959]';
const INPUT_CLS =
  'w-full rounded-[10px] border border-[#dfd5c5] bg-[#f4efe6]/70 px-3 py-2.5 text-sm text-[#0d1c36] placeholder:text-[#88837b] transition focus:border-[#163362] focus:bg-[#fdfbf7] focus:ring-2 focus:ring-[#163362]/15 focus:outline-none';
const COMPACT_INPUT =
  'w-full rounded-lg border border-[#dfd5c5] bg-[#f4efe6]/60 px-2.5 py-2 text-xs text-[#0d1c36] placeholder:text-[#88837b] transition focus:border-[#163362] focus:bg-[#fdfbf7] focus:outline-none';
const ADD_CHIP_BTN =
  'inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#dfd5c5] bg-[#fdfbf7] px-3 py-1.5 text-xs font-semibold text-[#10264a] transition hover:border-[#163362] hover:bg-[#ede6d8]';

export function NewRequestModal({
  open,
  formType,
  editingRequest = null,
  defaultParentCaId = null,
  onClose,
}: NewRequestModalProps) {
  const {
    activeProfile: profile,
    myRequests,
    requests: allRequests,
    submitForm,
    updateForm,
    deleteDraft,
    getAttachments,
  } = useAppData();
  const { toast } = useToast();

  const requestType: RequestType = editingRequest?.request_type ?? formType;
  const isEditingDraft = editingRequest?.status === 'draft';
  const isEditingRevision = editingRequest?.status === 'needs_revision';

  const [subtype, setSubtype] = useState(SUBTYPE_OPTIONS[requestType][0].value);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<'normal' | 'urgent'>('normal');

  // 1. Leave fields
  const [startDate, setStartDate] = useState(todayIso());
  const [endDate, setEndDate] = useState(todayIso());
  const [leaveDays, setLeaveDays] = useState('1');
  const [leavePayType, setLeavePayType] = useState<'with_pay' | 'without_pay'>('with_pay');
  const [returnToWorkDate, setReturnToWorkDate] = useState(nextWorkingDayIso(todayIso()));
  const [halfDay, setHalfDay] = useState(false);
  const [halfDayPeriod, setHalfDayPeriod] = useState<'AM' | 'PM'>('AM');
  const [coverPerson, setCoverPerson] = useState('');
  const [contactDuringLeave, setContactDuringLeave] = useState('');
  const [handoverNotes, setHandoverNotes] = useState('');

  // 2. Overtime fields (PH DOLE)
  const [otFilingMode, setOtFilingMode] = useState<'pre_approval' | 'post_rendered'>('pre_approval');
  const [startTime, setStartTime] = useState('17:30');
  const [endTime, setEndTime] = useState('20:30');
  const [breakMinutes, setBreakMinutes] = useState('0');
  const [payrollCutoff, setPayrollCutoff] = useState(getDefaultPayrollCutoff());
  const [deliverableRef, setDeliverableRef] = useState('');

  // 3. Reimbursement fields (PH BIR)
  const [costCenter, setCostCenter] = useState<string>(EXPENSE_COST_CENTERS[0]);
  const [chargeToAccount, setChargeToAccount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('bank_transfer');
  const [bankOrGcashDetails, setBankOrGcashDetails] = useState('');
  const [lineItems, setLineItems] = useState<ExpenseLineItem[]>([
    {
      expense_date: todayIso(),
      description: '',
      vendor: '',
      category: EXPENSE_LINE_CATEGORIES[0],
      amount: 0,
      receipt_no: '',
      is_vat: true,
    },
  ]);

  // 4. Official Business / Field Work fields
  const [destination, setDestination] = useState('');
  const [dtrCredit, setDtrCredit] = useState<'full_day_ob' | 'partial_day_office'>('full_day_ob');
  const [transportationMode, setTransportationMode] = useState<string>(OB_TRANSPORT_MODES[0]);
  const [vehiclePlateNo, setVehiclePlateNo] = useState('');
  const [estimatedFieldBudget, setEstimatedFieldBudget] = useState('');
  const [obItinerary, setObItinerary] = useState<ObItineraryStop[]>([
    { time: '09:00', hospital_or_client: '', contact_person: '', purpose: '' },
  ]);

  // 5. Cash Advance fields
  const [dateNeeded, setDateNeeded] = useState(todayIso());
  const [liquidationDate, setLiquidationDate] = useState(addDaysIso(todayIso(), 7));
  const [tripLocation, setTripLocation] = useState('');
  const [caBudgetItems, setCaBudgetItems] = useState<CashAdvanceBudgetItem[]>([
    { category: CA_BUDGET_CATEGORIES[0], description: '', amount: 0 },
  ]);
  const [liquidationAccepted, setLiquidationAccepted] = useState(false);

  // 5b. Cash Advance Liquidation fields (MQ-FIN-03)
  const [parentCaId, setParentCaId] = useState<string>('');
  const [cashAdvancedAmount, setCashAdvancedAmount] = useState<string>('');
  const [refundMethod, setRefundMethod] = useState<string>('Bank Transfer to MediQ Account');
  const [refundReference, setRefundReference] = useState<string>('');

  // 5c. Purchase Request fields (MQ-FIN-04)
  const [prNeededByDate, setPrNeededByDate] = useState(addDaysIso(todayIso(), 7));
  const [prDeliveryLocation, setPrDeliveryLocation] = useState('MediQ Main Office — Marikina / Pasig');
  const [prBudgetStatus, setPrBudgetStatus] = useState<'budgeted' | 'unbudgeted'>('budgeted');
  const [prItems, setPrItems] = useState<PurchaseLineItem[]>([
    { item_name: '', specification: '', qty: 1, unit: 'pcs', unit_price: 0 },
  ]);
  const [prVendorQuotes, setPrVendorQuotes] = useState<VendorQuoteItem[]>([
    { vendor_name: '', quoted_amount: 0, payment_terms: PR_PAYMENT_TERMS[0], lead_time: '3–5 business days', recommended: true },
  ]);
  const [prVendorJustification, setPrVendorJustification] = useState('');

  // 5d. Request for Payment fields (MQ-FIN-05)
  const [parentPrId, setParentPrId] = useState<string>('');
  const [rfpPayeeName, setRfpPayeeName] = useState('');
  const [rfpPayeeTin, setRfpPayeeTin] = useState('');
  const [rfpInvoiceNo, setRfpInvoiceNo] = useState('');
  const [rfpInvoiceDate, setRfpInvoiceDate] = useState(todayIso());
  const [rfpDueDate, setRfpDueDate] = useState(addDaysIso(todayIso(), 7));
  const [rfpGrossAmount, setRfpGrossAmount] = useState('');
  const [rfpVatStatus, setRfpVatStatus] = useState<'vat_inclusive' | 'non_vat' | 'vat_exempt'>('vat_inclusive');
  const [rfpEwtRate, setRfpEwtRate] = useState<number>(0);
  const [rfpBankName, setRfpBankName] = useState('');
  const [rfpAccountName, setRfpAccountName] = useState('');
  const [rfpAccountNumber, setRfpAccountNumber] = useState('');

  // Existing attachments when editing a Draft or Needs Revision form
  const [existingAttachments, setExistingAttachments] = useState<
    (RequestAttachment & { signedUrl?: string })[]
  >([]);
  const [removedAttachments, setRemovedAttachments] = useState<{ id: string; file_path: string }[]>(
    []
  );
  const [savingDraft, setSavingDraft] = useState(false);
  const [deletingDraft, setDeletingDraft] = useState(false);

  // 6. Dynamic Other HR / Admin fields
  const [undertimeDeparture, setUndertimeDeparture] = useState('15:00');
  const [undertimeRegularEnd, setUndertimeRegularEnd] = useState('17:30');
  const [scheduleWorkMode, setScheduleWorkMode] = useState<'shift_change' | 'wfh' | 'hybrid'>('wfh');
  const [currentSchedule, setCurrentSchedule] = useState('8:30 AM – 5:30 PM (Office)');
  const [requestedSchedule, setRequestedSchedule] = useState('');
  const [coePurpose, setCoePurpose] = useState<string>(COE_PURPOSES[0]);
  const [coeWithComp, setCoeWithComp] = useState(false);
  const [coeAddressedTo, setCoeAddressedTo] = useState('');
  const [coeFormat, setCoeFormat] = useState<'digital_pdf' | 'printed_copy'>('digital_pdf');
  const [payrollDocType, setPayrollDocType] = useState('Monthly Payslips');
  const [payrollCoverage, setPayrollCoverage] = useState('');
  const [supplyCategory, setSupplyCategory] = useState('Laptop / IT Support');
  const [supplyQuantity, setSupplyQuantity] = useState('1 unit');

  const [files, setFiles] = useState<File[]>([]);
  const [compressingFiles, setCompressingFiles] = useState(false);
  const [compressionBadges, setCompressionBadges] = useState<Record<string, string>>({});
  const [dragActive, setDragActive] = useState(false);
  const [signature, setSignature] = useState(profile?.signature_data || profile?.full_name || '');
  const [signatureMode, setSignatureMode] = useState<'drawn' | 'typed'>(
    profile?.signature_data?.startsWith('data:image') ? 'drawn' : 'typed'
  );
  const [submitting, setSubmitting] = useState(false);

  const payrollCutoffOptions = useMemo(() => getPayrollCutoffOptions(), []);

  const filePreviews = useMemo(
    () =>
      files.map((file) => ({
        file,
        isImage: file.type.startsWith('image/'),
        url: file.type.startsWith('image/') ? URL.createObjectURL(file) : null,
      })),
    [files]
  );

  useEffect(() => {
    return () => {
      filePreviews.forEach((p) => {
        if (p.url) URL.revokeObjectURL(p.url);
      });
    };
  }, [filePreviews]);

  const eligibleCashAdvances = useMemo(() => {
    return myRequests.filter((r) => {
      if (r.request_type !== 'cash_advance') return false;
      if (['draft', 'cancelled', 'rejected'].includes(r.status)) return false;
      if (r.id === parentCaId || r.id === editingRequest?.parent_request_id) return true;
      const st = getCashAdvanceLiquidationState(r, allRequests.length ? allRequests : myRequests);
      return st.status !== 'liquidated';
    });
  }, [myRequests, allRequests, parentCaId, editingRequest]);

  const eligiblePurchaseRequests = useMemo(() => {
    const pool = allRequests.length ? allRequests : myRequests;
    return pool.filter((r) => {
      if (r.request_type !== 'purchase_request') return false;
      if (r.id === parentPrId || r.id === editingRequest?.parent_request_id) return true;
      return ['approved', 'paid'].includes(r.status);
    });
  }, [allRequests, myRequests, parentPrId, editingRequest]);

  useEffect(() => {
    if (!open) return;
    const today = todayIso();
    setFiles([]);
    setCompressionBadges({});
    setDragActive(false);
    setRemovedAttachments([]);

    if (editingRequest) {
      const m = editingRequest.metadata ?? {};
      const rType = editingRequest.request_type;
      setSubtype(editingRequest.subtype || SUBTYPE_OPTIONS[rType][0].value);
      setTitle(editingRequest.title || '');
      setDescription(editingRequest.description || '');
      setPriority(editingRequest.priority || 'normal');

      setStartDate(editingRequest.start_date || today);
      setEndDate(editingRequest.end_date || editingRequest.start_date || today);
      setLeaveDays(editingRequest.total_days != null ? String(editingRequest.total_days) : '1');
      setLeavePayType(m.leave_pay_type === 'without_pay' ? 'without_pay' : 'with_pay');
      setReturnToWorkDate(m.return_to_work_date || nextWorkingDayIso(editingRequest.end_date || today));
      setHalfDay(Boolean(m.half_day));
      setHalfDayPeriod(m.half_day_period === 'PM' ? 'PM' : 'AM');
      setCoverPerson(m.cover_person || '');
      setContactDuringLeave(m.contact_during_leave || '');
      setHandoverNotes(m.handover_notes || '');

      setOtFilingMode(m.ot_filing_mode === 'post_rendered' ? 'post_rendered' : 'pre_approval');
      setStartTime(editingRequest.start_time?.slice(0, 5) || (rType === 'overtime' ? '17:30' : '09:00'));
      setEndTime(editingRequest.end_time?.slice(0, 5) || (rType === 'overtime' ? '20:30' : '17:00'));
      setBreakMinutes(m.break_minutes != null ? String(m.break_minutes) : '0');
      setPayrollCutoff(m.payroll_cutoff || getDefaultPayrollCutoff());
      setDeliverableRef(String(m.deliverable_ref || m.deliverable_reference || ''));

      setCostCenter(m.cost_center || EXPENSE_COST_CENTERS[0]);
      setChargeToAccount(m.charge_to_account || editingRequest.client_or_hospital || '');
      setPaymentMethod(editingRequest.payment_method || 'bank_transfer');
      setBankOrGcashDetails(m.bank_or_gcash_details || '');
      setLineItems(
        Array.isArray(m.line_items) && m.line_items.length > 0
          ? m.line_items
          : [
              {
                expense_date: today,
                description: '',
                vendor: '',
                category: EXPENSE_LINE_CATEGORIES[0],
                amount: 0,
                receipt_no: '',
                is_vat: true,
              },
            ]
      );

      setDestination(editingRequest.destination || '');
      setDtrCredit(m.dtr_attendance_credit === 'partial_day_office' ? 'partial_day_office' : 'full_day_ob');
      setTransportationMode(m.transportation_mode || OB_TRANSPORT_MODES[0]);
      setVehiclePlateNo(m.vehicle_plate_no || '');
      setEstimatedFieldBudget(m.estimated_field_budget != null ? String(m.estimated_field_budget) : '');
      setObItinerary(
        Array.isArray(m.ob_itinerary) && m.ob_itinerary.length > 0
          ? m.ob_itinerary
          : [{ time: '09:00', hospital_or_client: '', contact_person: '', purpose: '' }]
      );

      setDateNeeded(m.date_needed || editingRequest.start_date || today);
      setLiquidationDate(m.liquidation_date || addDaysIso(today, 7));
      setTripLocation(m.trip_or_event_location || editingRequest.destination || '');
      setCaBudgetItems(
        Array.isArray(m.budget_items) && m.budget_items.length > 0
          ? m.budget_items
          : [{ category: CA_BUDGET_CATEGORIES[0], description: '', amount: 0 }]
      );
      setLiquidationAccepted(Boolean(m.liquidation_undertaking_accepted));

      setParentCaId(editingRequest.parent_request_id || '');
      setCashAdvancedAmount(
        m.cash_advanced_amount != null ? String(m.cash_advanced_amount) : ''
      );
      setRefundMethod(m.refund_method || 'Bank Transfer to MediQ Account');
      setRefundReference(m.refund_reference || '');

      // Purchase Request (MQ-FIN-04) hydration
      setPrNeededByDate(m.pr_needed_by_date || editingRequest.start_date || addDaysIso(today, 7));
      setPrDeliveryLocation(
        m.pr_delivery_location || editingRequest.destination || 'MediQ Main Office — Marikina / Pasig'
      );
      setPrBudgetStatus(m.pr_budget_status === 'unbudgeted' ? 'unbudgeted' : 'budgeted');
      setPrItems(
        Array.isArray(m.pr_items) && m.pr_items.length > 0
          ? m.pr_items
          : [{ item_name: '', specification: '', qty: 1, unit: 'pcs', unit_price: 0 }]
      );
      setPrVendorQuotes(
        Array.isArray(m.pr_vendor_quotes) && m.pr_vendor_quotes.length > 0
          ? m.pr_vendor_quotes
          : [
              {
                vendor_name: editingRequest.merchant_name || '',
                quoted_amount: editingRequest.amount ?? 0,
                payment_terms: PR_PAYMENT_TERMS[0],
                lead_time: '3–5 business days',
                recommended: true,
              },
            ]
      );
      setPrVendorJustification(m.pr_vendor_justification || '');

      // Request for Payment (MQ-FIN-05) hydration
      setParentPrId(rType === 'payment_request' ? editingRequest.parent_request_id || '' : '');
      setRfpPayeeName(m.rfp_payee_name || editingRequest.merchant_name || '');
      setRfpPayeeTin(m.rfp_payee_tin || '');
      setRfpInvoiceNo(m.rfp_invoice_no || editingRequest.receipt_or_number || '');
      setRfpInvoiceDate(m.rfp_invoice_date || editingRequest.expense_date || today);
      setRfpDueDate(m.rfp_due_date || editingRequest.start_date || addDaysIso(today, 7));
      setRfpGrossAmount(
        m.rfp_gross_amount != null
          ? String(m.rfp_gross_amount)
          : editingRequest.amount != null
            ? String(editingRequest.amount)
            : ''
      );
      setRfpVatStatus(
        m.rfp_vat_status === 'non_vat' || m.rfp_vat_status === 'vat_exempt'
          ? m.rfp_vat_status
          : 'vat_inclusive'
      );
      setRfpEwtRate(Number(m.rfp_ewt_rate ?? 0));
      setRfpBankName(m.rfp_bank_name || '');
      setRfpAccountName(m.rfp_account_name || '');
      setRfpAccountNumber(m.rfp_account_number || '');

      setUndertimeDeparture(m.undertime_departure_time || '15:00');
      setUndertimeRegularEnd(m.undertime_regular_end || '17:30');
      setScheduleWorkMode(m.schedule_work_mode || 'wfh');
      setCurrentSchedule(m.current_schedule || '8:30 AM – 5:30 PM (Office)');
      setRequestedSchedule(m.requested_schedule || '');
      setCoePurpose(m.coe_purpose || COE_PURPOSES[0]);
      setCoeWithComp(Boolean(m.coe_with_compensation));
      setCoeAddressedTo(m.coe_addressed_to || '');
      setCoeFormat(m.coe_format || 'digital_pdf');
      setPayrollDocType(m.payroll_doc_type || 'Monthly Payslips');
      setPayrollCoverage(m.payroll_coverage_period || '');
      setSupplyCategory(m.supply_category || 'Laptop / IT Support');
      setSupplyQuantity(m.supply_quantity || '1 unit');

      getAttachments(editingRequest.id)
        .then((atts) => setExistingAttachments(atts))
        .catch(() => setExistingAttachments([]));
      return;
    }

    setExistingAttachments([]);
    setSubtype(SUBTYPE_OPTIONS[formType][0].value);
    setTitle('');
    setDescription('');
    setPriority('normal');

    setStartDate(today);
    setEndDate(today);
    setLeaveDays('1');
    setLeavePayType('with_pay');
    setReturnToWorkDate(nextWorkingDayIso(today));
    setHalfDay(false);
    setHalfDayPeriod('AM');
    setCoverPerson('');
    setContactDuringLeave('');
    setHandoverNotes('');

    setOtFilingMode('pre_approval');
    setStartTime(formType === 'overtime' ? '17:30' : '09:00');
    setEndTime(formType === 'overtime' ? '20:30' : '17:00');
    setBreakMinutes('0');
    setPayrollCutoff(getDefaultPayrollCutoff());
    setDeliverableRef('');

    setCostCenter(EXPENSE_COST_CENTERS[0]);
    setChargeToAccount('');
    setPaymentMethod('bank_transfer');
    setBankOrGcashDetails('');
    setLineItems([
      {
        expense_date: today,
        description: '',
        vendor: '',
        category: EXPENSE_LINE_CATEGORIES[0],
        amount: 0,
        receipt_no: '',
        is_vat: true,
      },
    ]);

    setDestination('');
    setDtrCredit('full_day_ob');
    setTransportationMode(OB_TRANSPORT_MODES[0]);
    setVehiclePlateNo('');
    setEstimatedFieldBudget('');
    setObItinerary([{ time: '09:00', hospital_or_client: '', contact_person: '', purpose: '' }]);

    setDateNeeded(today);
    setLiquidationDate(addDaysIso(today, 7));
    setTripLocation('');
    setCaBudgetItems([{ category: CA_BUDGET_CATEGORIES[0], description: '', amount: 0 }]);
    setLiquidationAccepted(false);

    if (formType === 'liquidation' && defaultParentCaId) {
      const ca = myRequests.find((r) => r.id === defaultParentCaId);
      setParentCaId(defaultParentCaId);
      if (ca) {
        setCashAdvancedAmount(ca.amount != null ? String(ca.amount) : '');
        setTripLocation(ca.metadata?.trip_or_event_location || ca.destination || '');
        setTitle(`Liquidation for ${ca.reference_no} — ${ca.title}`);
      } else {
        setCashAdvancedAmount('');
      }
    } else {
      setParentCaId('');
      setCashAdvancedAmount('');
    }
    setRefundMethod('Bank Transfer to MediQ Account');
    setRefundReference('');

    // Purchase Request (MQ-FIN-04) reset
    setPrNeededByDate(addDaysIso(today, 7));
    setPrDeliveryLocation('MediQ Main Office — Marikina / Pasig');
    setPrBudgetStatus('budgeted');
    setPrItems([{ item_name: '', specification: '', qty: 1, unit: 'pcs', unit_price: 0 }]);
    setPrVendorQuotes([
      {
        vendor_name: '',
        quoted_amount: 0,
        payment_terms: PR_PAYMENT_TERMS[0],
        lead_time: '3–5 business days',
        recommended: true,
      },
    ]);
    setPrVendorJustification('');

    // Request for Payment (MQ-FIN-05) reset + optional PR auto-fill
    setRfpPayeeTin('');
    setRfpInvoiceNo('');
    setRfpInvoiceDate(today);
    setRfpDueDate(addDaysIso(today, 7));
    setRfpVatStatus('vat_inclusive');
    setRfpEwtRate(0);
    setRfpBankName('');
    setRfpAccountName('');
    setRfpAccountNumber('');

    if (formType === 'payment_request' && defaultParentCaId) {
      const pool = allRequests.length ? allRequests : myRequests;
      const pr = pool.find((r) => r.id === defaultParentCaId);
      setParentPrId(defaultParentCaId);
      if (pr) {
        const prefVendor =
          pr.metadata?.pr_preferred_vendor ||
          pr.merchant_name ||
          pr.metadata?.pr_vendor_quotes?.find((q) => q.recommended)?.vendor_name ||
          '';
        setRfpPayeeName(prefVendor);
        setRfpAccountName(prefVendor);
        setRfpGrossAmount(pr.amount != null ? String(pr.amount) : '');
        if (pr.metadata?.cost_center) setCostCenter(pr.metadata.cost_center);
        setTitle(`Payment for ${pr.reference_no} — ${pr.title}`);
      } else {
        setRfpPayeeName('');
        setRfpGrossAmount('');
      }
    } else {
      setParentPrId('');
      setRfpPayeeName('');
      setRfpGrossAmount('');
    }

    setUndertimeDeparture('15:00');
    setUndertimeRegularEnd('17:30');
    setScheduleWorkMode('wfh');
    setCurrentSchedule('8:30 AM – 5:30 PM (Office)');
    setRequestedSchedule('');
    setCoePurpose(COE_PURPOSES[0]);
    setCoeWithComp(false);
    setCoeAddressedTo('');
    setCoeFormat('digital_pdf');
    setPayrollDocType('Monthly Payslips');
    setPayrollCoverage('');
    setSupplyCategory('Laptop / IT Support');
    setSupplyQuantity('1 unit');
  }, [open, formType, editingRequest, defaultParentCaId, getAttachments, myRequests, allRequests]);

  const handleSignatureChange = useCallback((val: string, mode: 'drawn' | 'typed') => {
    setSignature(val);
    setSignatureMode(mode);
  }, []);

  // Support Esc key to dismiss modal cleanly (Linear/Stripe keyboard ergonomics)
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting && !savingDraft && !deletingDraft) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, submitting, savingDraft, deletingDraft, onClose]);

  // All React hooks strictly above this guard
  if (!open || !profile) return null;

  const parsedLeaveDays = parseFloat(leaveDays);
  const computedDays =
    requestType === 'leave'
      ? Number.isFinite(parsedLeaveDays) && parsedLeaveDays > 0
        ? parsedLeaveDays
        : null
      : requestType === 'official_business'
        ? calculateBusinessDays(startDate, endDate)
        : null;

  const grossOtHours = requestType === 'overtime' ? calculateHours(startTime, endTime) : 0;
  const breakHrs = (Number(breakMinutes) || 0) / 60;
  const netOtHours =
    requestType === 'overtime'
      ? Math.max(0, Math.round((grossOtHours - breakHrs) * 100) / 100)
      : null;

  const undertimeHours =
    requestType === 'other' && subtype === 'undertime'
      ? calculateHours(undertimeDeparture, undertimeRegularEnd)
      : null;

  const vatTotal = lineItems.reduce(
    (sum, item) => sum + (item.is_vat ? Number(item.amount) || 0 : 0),
    0
  );
  const nonVatTotal = lineItems.reduce(
    (sum, item) => sum + (!item.is_vat ? Number(item.amount) || 0 : 0),
    0
  );
  const reimbursementTotal = Math.round((vatTotal + nonVatTotal) * 100) / 100;

  const cashAdvanceTotal =
    Math.round(caBudgetItems.reduce((sum, i) => sum + (Number(i.amount) || 0), 0) * 100) / 100;

  // Cash Advance Liquidation calculations (MQ-FIN-03)
  const selectedParentCa = myRequests.find((r) => r.id === parentCaId) ?? null;
  const parsedCashAdvanced = Math.max(0, parseFloat(cashAdvancedAmount) || 0);
  const liquidationNetDiff = Math.round((reimbursementTotal - parsedCashAdvanced) * 100) / 100;
  const settlementDirection: 'refund_to_company' | 'reimburse_employee' | 'exact_match' =
    liquidationNetDiff > 0.009
      ? 'reimburse_employee'
      : liquidationNetDiff < -0.009
        ? 'refund_to_company'
        : 'exact_match';
  const netSettlementAbs = Math.round(Math.abs(liquidationNetDiff) * 100) / 100;

  // Purchase Request calculations (MQ-FIN-04)
  const prEstimatedTotal =
    Math.round(
      prItems.reduce((sum, i) => sum + (Number(i.qty) || 0) * (Number(i.unit_price) || 0), 0) * 100
    ) / 100;
  const prRecommendedQuote =
    prVendorQuotes.find((q) => q.recommended && q.vendor_name.trim()) ??
    prVendorQuotes.find((q) => q.vendor_name.trim()) ??
    null;

  // Request for Payment calculations (MQ-FIN-05 · PH BIR EWT)
  const selectedParentPr =
    (allRequests.length ? allRequests : myRequests).find((r) => r.id === parentPrId) ?? null;
  const rfpParsedGross = Math.max(0, parseFloat(rfpGrossAmount) || 0);
  const rfpTaxBase =
    rfpVatStatus === 'vat_inclusive'
      ? Math.round((rfpParsedGross / 1.12) * 100) / 100
      : rfpParsedGross;
  const rfpEwtAmount = Math.round(rfpTaxBase * ((Number(rfpEwtRate) || 0) / 100) * 100) / 100;
  const rfpNetPayable = Math.max(0, Math.round((rfpParsedGross - rfpEwtAmount) * 100) / 100);

  const totalAttachmentCount = files.length + existingAttachments.length;
  const isReceiptForm = requestType === 'reimbursement' || requestType === 'liquidation';
  const requiresReceipt = isReceiptForm;
  const requiresSupplierInvoice = requestType === 'payment_request';
  const requiresMedCert =
    requestType === 'leave' && subtype === 'sick' && (computedDays ?? 0) >= 2;
  const attachmentRequired = requiresReceipt || requiresMedCert || requiresSupplierInvoice;

  const addValidatedFiles = async (incoming: File[]) => {
    if (incoming.length === 0) return;

    const allowedMime = (f: File) =>
      f.type.startsWith('image/') ||
      f.type === 'application/pdf' ||
      /\.(jpe?g|png|webp|heic|pdf)$/i.test(f.name);

    const validType = incoming.filter(allowedMime);
    if (validType.length < incoming.length) {
      toast(
        'Unsupported file type',
        'Only receipt images (JPG, PNG, WEBP, HEIC) or PDF files are accepted.',
        'error'
      );
    }

    // Allow raw mobile camera photos up to 25 MB before client-side compression; PDFs max 10 MB
    const withinRawLimit = validType.filter((f) => {
      const isPdf = f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
      return isPdf ? f.size <= 10 * 1024 * 1024 : f.size <= 25 * 1024 * 1024;
    });
    if (withinRawLimit.length < validType.length) {
      toast(
        'File too large',
        'PDFs must be 10 MB or smaller; raw receipt photos up to 25 MB are auto-compressed.',
        'error'
      );
    }
    if (withinRawLimit.length === 0) return;

    setCompressingFiles(true);
    try {
      const processed = await Promise.all(withinRawLimit.map((f) => compressReceiptImage(f)));
      const finalReady = processed.filter((res) => res.file.size <= 10 * 1024 * 1024);
      if (finalReady.length < processed.length) {
        toast('File still too large', 'Each attachment must be 10 MB or smaller.', 'error');
      }
      if (finalReady.length > 0) {
        const nextBadges: Record<string, string> = {};
        let totalOriginal = 0;
        let totalCompressed = 0;
        let compressedCount = 0;
        for (const item of finalReady) {
          if (item.wasCompressed) {
            compressedCount += 1;
            totalOriginal += item.originalSize;
            totalCompressed += item.compressedSize;
            nextBadges[`${item.file.name}-${item.file.size}`] =
              `${formatFileSize(item.originalSize)} → ${formatFileSize(item.compressedSize)} (-${item.savedPercent}%)`;
          }
        }
        if (compressedCount > 0) {
          setCompressionBadges((prev) => ({ ...prev, ...nextBadges }));
          toast(
            `Optimized ${compressedCount} receipt ${compressedCount === 1 ? 'photo' : 'photos'}`,
            `Shrunk ${formatFileSize(totalOriginal)} → ${formatFileSize(totalCompressed)} for fast mobile upload.`,
            'info'
          );
        }
        setFiles((prev) => [...prev, ...finalReady.map((r) => r.file)]);
      }
    } finally {
      setCompressingFiles(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    void addValidatedFiles(Array.from(e.target.files ?? []));
    e.target.value = '';
  };

  const handleFileDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    void addValidatedFiles(Array.from(e.dataTransfer.files ?? []));
  };

  // Reimbursement line helpers
  const addLineItem = () =>
    setLineItems((prev) => [
      ...prev,
      {
        expense_date: todayIso(),
        description: '',
        vendor: '',
        category: EXPENSE_LINE_CATEGORIES[0],
        amount: 0,
        receipt_no: '',
        is_vat: true,
      },
    ]);

  const updateLineItem = (
    index: number,
    field: keyof ExpenseLineItem,
    value: string | number | boolean
  ) =>
    setLineItems((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, [field]: value } : item))
    );

  const removeLineItem = (index: number) =>
    setLineItems((prev) => (prev.length > 1 ? prev.filter((_, idx) => idx !== index) : prev));

  // OB multi-stop helpers
  const addObStop = () =>
    setObItinerary((prev) => [
      ...prev,
      { time: '14:00', hospital_or_client: '', contact_person: '', purpose: '' },
    ]);

  const updateObStop = (index: number, field: keyof ObItineraryStop, value: string) =>
    setObItinerary((prev) =>
      prev.map((stop, idx) => (idx === index ? { ...stop, [field]: value } : stop))
    );

  const removeObStop = (index: number) =>
    setObItinerary((prev) => (prev.length > 1 ? prev.filter((_, idx) => idx !== index) : prev));

  // Cash Advance budget helpers
  const addCaItem = () =>
    setCaBudgetItems((prev) => [
      ...prev,
      { category: CA_BUDGET_CATEGORIES[1], description: '', amount: 0 },
    ]);

  const updateCaItem = (
    index: number,
    field: keyof CashAdvanceBudgetItem,
    value: string | number
  ) =>
    setCaBudgetItems((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, [field]: value } : item))
    );

  const removeCaItem = (index: number) =>
    setCaBudgetItems((prev) => (prev.length > 1 ? prev.filter((_, idx) => idx !== index) : prev));

  // Purchase Request (MQ-FIN-04) item & vendor quote helpers
  const addPrItem = () =>
    setPrItems((prev) => [
      ...prev,
      { item_name: '', specification: '', qty: 1, unit: 'pcs', unit_price: 0 },
    ]);

  const updatePrItem = (
    index: number,
    field: keyof PurchaseLineItem,
    value: string | number
  ) =>
    setPrItems((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, [field]: value } : item))
    );

  const removePrItem = (index: number) =>
    setPrItems((prev) => (prev.length > 1 ? prev.filter((_, idx) => idx !== index) : prev));

  const addVendorQuote = () =>
    setPrVendorQuotes((prev) =>
      prev.length >= 3
        ? prev
        : [
            ...prev,
            {
              vendor_name: '',
              quoted_amount: 0,
              payment_terms: PR_PAYMENT_TERMS[0],
              lead_time: '3–5 business days',
              recommended: false,
            },
          ]
    );

  const updateVendorQuote = (
    index: number,
    field: keyof VendorQuoteItem,
    value: string | number | boolean
  ) =>
    setPrVendorQuotes((prev) =>
      prev.map((q, idx) => (idx === index ? { ...q, [field]: value } : q))
    );

  const selectRecommendedQuote = (index: number) =>
    setPrVendorQuotes((prev) => prev.map((q, idx) => ({ ...q, recommended: idx === index })));

  const removeVendorQuote = (index: number) =>
    setPrVendorQuotes((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((_, idx) => idx !== index);
      if (!next.some((q) => q.recommended) && next[0]) {
        next[0] = { ...next[0], recommended: true };
      }
      return next;
    });

  const buildRequestPayload = (targetStatus: 'draft' | 'pending') => {
    const cleanTitle =
      title.trim() ||
      `${REQUEST_TYPE_META[requestType].shortLabel} — ${
        SUBTYPE_OPTIONS[requestType].find((s) => s.value === subtype)?.label ?? subtype
      }`;

    const cleanLineItems = isReceiptForm
      ? lineItems.filter((i) => i.description.trim() || Number(i.amount) > 0)
      : undefined;

    const cleanObStops =
      requestType === 'official_business'
        ? obItinerary.filter((s) => s.hospital_or_client.trim())
        : undefined;

    const cleanCaItems =
      requestType === 'cash_advance'
        ? caBudgetItems.filter((i) => i.description.trim() || Number(i.amount) > 0)
        : undefined;

    const cleanPrItems =
      requestType === 'purchase_request'
        ? prItems.filter((i) => i.item_name.trim() || Number(i.unit_price) > 0)
        : undefined;

    const cleanVendorQuotes =
      requestType === 'purchase_request'
        ? prVendorQuotes.filter((q) => q.vendor_name.trim() || Number(q.quoted_amount) > 0)
        : undefined;

    const firstReceipt = cleanLineItems?.[0];
    const allOrNumbers = cleanLineItems
      ?.map((i) => i.receipt_no?.trim())
      .filter(Boolean)
      .join(', ');
    const allVendors = Array.from(
      new Set(cleanLineItems?.map((i) => i.vendor?.trim()).filter(Boolean))
    ).join(', ');
    const obHospitals = cleanObStops?.map((s) => s.hospital_or_client.trim()).join(' · ');

    return {
      employee_id: profile.id,
      parent_request_id:
        requestType === 'liquidation'
          ? parentCaId || null
          : requestType === 'payment_request'
            ? parentPrId || null
            : null,
      status: targetStatus,
      request_type: requestType,
      subtype,
      title: cleanTitle,
      description: description.trim() || cleanTitle,
      priority,
      start_date:
        requestType === 'leave' ||
        requestType === 'overtime' ||
        requestType === 'official_business' ||
        requestType === 'other'
          ? startDate
          : requestType === 'cash_advance'
            ? dateNeeded
            : requestType === 'purchase_request'
              ? prNeededByDate
              : requestType === 'payment_request'
                ? rfpDueDate
                : null,
      end_date:
        requestType === 'leave'
          ? halfDay
            ? startDate
            : endDate
          : requestType === 'official_business' ||
              (requestType === 'other' && subtype === 'schedule_change')
            ? endDate
            : null,
      start_time:
        requestType === 'overtime' || requestType === 'official_business'
          ? startTime
          : requestType === 'other' && subtype === 'undertime'
            ? undertimeDeparture
            : null,
      end_time:
        requestType === 'overtime' || requestType === 'official_business'
          ? endTime
          : requestType === 'other' && subtype === 'undertime'
            ? undertimeRegularEnd
            : null,
      total_days: computedDays,
      total_hours:
        requestType === 'overtime'
          ? netOtHours
          : requestType === 'other' && subtype === 'undertime'
            ? undertimeHours
            : null,
      destination:
        requestType === 'official_business'
          ? destination.trim()
          : requestType === 'cash_advance' || requestType === 'liquidation'
            ? tripLocation.trim()
            : requestType === 'purchase_request'
              ? prDeliveryLocation.trim() || null
              : null,
      client_or_hospital:
        requestType === 'official_business'
          ? obHospitals || null
          : isReceiptForm
            ? chargeToAccount.trim() || costCenter
            : requestType === 'purchase_request' || requestType === 'payment_request'
              ? costCenter
              : null,
      amount: isReceiptForm
        ? reimbursementTotal
        : requestType === 'cash_advance'
          ? cashAdvanceTotal
          : requestType === 'purchase_request'
            ? prEstimatedTotal
            : requestType === 'payment_request'
              ? rfpNetPayable
              : null,
      expense_date: isReceiptForm
        ? firstReceipt?.expense_date || todayIso()
        : requestType === 'payment_request'
          ? rfpInvoiceDate || todayIso()
          : null,
      merchant_name: isReceiptForm
        ? allVendors || firstReceipt?.vendor || null
        : requestType === 'purchase_request'
          ? prRecommendedQuote?.vendor_name.trim() || null
          : requestType === 'payment_request'
            ? rfpPayeeName.trim() || null
            : null,
      receipt_or_number: isReceiptForm
        ? allOrNumbers || null
        : requestType === 'payment_request'
          ? rfpInvoiceNo.trim() || null
          : null,
      payment_method:
        requestType === 'reimbursement' ||
        requestType === 'cash_advance' ||
        requestType === 'payment_request' ||
        (requestType === 'liquidation' && settlementDirection === 'reimburse_employee')
          ? paymentMethod
          : null,
      metadata: {
        employee_signature: signature || undefined,
        employee_signature_type: signatureMode,

        ...(requestType === 'leave' && {
          leave_pay_type: leavePayType,
          half_day: halfDay,
          half_day_period: halfDay ? halfDayPeriod : undefined,
          return_to_work_date: returnToWorkDate || undefined,
          cover_person: coverPerson.trim() || undefined,
          contact_during_leave: contactDuringLeave.trim() || undefined,
          handover_notes: handoverNotes.trim() || undefined,
        }),

        ...(requestType === 'overtime' && {
          ot_filing_mode: otFilingMode,
          dole_rate_label: DOLE_OT_RATES[subtype]?.multiplier,
          break_minutes: Number(breakMinutes) || 0,
          payroll_cutoff: payrollCutoff,
          deliverable_ref: deliverableRef.trim() || undefined,
        }),

        ...(isReceiptForm && {
          cost_center: costCenter,
          charge_to_account: chargeToAccount.trim() || undefined,
          line_items: cleanLineItems,
          vat_total: Math.round(vatTotal * 100) / 100,
          non_vat_total: Math.round(nonVatTotal * 100) / 100,
          bank_or_gcash_details: bankOrGcashDetails.trim() || undefined,
        }),

        ...(requestType === 'liquidation' && {
          parent_ca_reference:
            selectedParentCa?.reference_no ||
            editingRequest?.metadata?.parent_ca_reference ||
            undefined,
          parent_ca_title:
            selectedParentCa?.title || editingRequest?.metadata?.parent_ca_title || undefined,
          trip_or_event_location: tripLocation.trim() || undefined,
          cash_advanced_amount: parsedCashAdvanced,
          total_liquidated_amount: reimbursementTotal,
          net_settlement_amount: netSettlementAbs,
          settlement_direction: settlementDirection,
          refund_method:
            settlementDirection === 'refund_to_company' ? refundMethod : undefined,
          refund_reference:
            settlementDirection === 'refund_to_company'
              ? refundReference.trim() || undefined
              : undefined,
        }),

        ...(requestType === 'official_business' && {
          ob_itinerary: cleanObStops,
          dtr_attendance_credit: dtrCredit,
          transportation_mode: transportationMode,
          vehicle_plate_no: vehiclePlateNo.trim() || undefined,
          estimated_field_budget:
            Number(estimatedFieldBudget) > 0 ? Number(estimatedFieldBudget) : undefined,
        }),

        ...(requestType === 'cash_advance' && {
          date_needed: dateNeeded || undefined,
          liquidation_date: liquidationDate || undefined,
          trip_or_event_location: tripLocation.trim() || undefined,
          budget_items: cleanCaItems,
          bank_or_gcash_details: bankOrGcashDetails.trim() || undefined,
          liquidation_undertaking_accepted: liquidationAccepted,
        }),

        ...(requestType === 'purchase_request' && {
          cost_center: costCenter,
          pr_needed_by_date: prNeededByDate || undefined,
          pr_delivery_location: prDeliveryLocation.trim() || undefined,
          pr_budget_status: prBudgetStatus,
          pr_items: cleanPrItems,
          pr_vendor_quotes: cleanVendorQuotes,
          pr_preferred_vendor: prRecommendedQuote?.vendor_name.trim() || undefined,
          pr_vendor_justification: prVendorJustification.trim() || undefined,
        }),

        ...(requestType === 'payment_request' && {
          cost_center: costCenter,
          parent_pr_reference:
            selectedParentPr?.reference_no ||
            editingRequest?.metadata?.parent_pr_reference ||
            undefined,
          parent_pr_title:
            selectedParentPr?.title || editingRequest?.metadata?.parent_pr_title || undefined,
          rfp_payee_name: rfpPayeeName.trim() || undefined,
          rfp_payee_tin: rfpPayeeTin.trim() || undefined,
          rfp_invoice_no: rfpInvoiceNo.trim() || undefined,
          rfp_invoice_date: rfpInvoiceDate || undefined,
          rfp_due_date: rfpDueDate || undefined,
          rfp_gross_amount: rfpParsedGross,
          rfp_vat_status: rfpVatStatus,
          rfp_ewt_rate: Number(rfpEwtRate) || 0,
          rfp_ewt_amount: rfpEwtAmount,
          rfp_net_payable: rfpNetPayable,
          rfp_bank_name: rfpBankName.trim() || undefined,
          rfp_account_name: rfpAccountName.trim() || undefined,
          rfp_account_number: rfpAccountNumber.trim() || undefined,
          bank_or_gcash_details:
            [rfpBankName.trim(), rfpAccountName.trim(), rfpAccountNumber.trim()]
              .filter(Boolean)
              .join(' · ') || undefined,
        }),

        ...(requestType === 'other' && {
          ...(subtype === 'undertime' && {
            undertime_departure_time: undertimeDeparture,
            undertime_regular_end: undertimeRegularEnd,
            undertime_hours: undertimeHours ?? undefined,
          }),
          ...(subtype === 'schedule_change' && {
            schedule_work_mode: scheduleWorkMode,
            current_schedule: currentSchedule.trim() || undefined,
            requested_schedule: requestedSchedule.trim() || undefined,
          }),
          ...(subtype === 'coe' && {
            coe_purpose: coePurpose,
            coe_with_compensation: coeWithComp,
            coe_addressed_to: coeAddressedTo.trim() || undefined,
            coe_format: coeFormat,
          }),
          ...(subtype === 'payslip_copy' && {
            payroll_doc_type: payrollDocType,
            payroll_coverage_period: payrollCoverage.trim() || undefined,
          }),
          ...(subtype === 'supply_it' && {
            supply_category: supplyCategory,
            supply_quantity: supplyQuantity.trim() || undefined,
          }),
        }),
      },
    };
  };

  const handleSaveDraft = async () => {
    setSavingDraft(true);
    try {
      const payload = buildRequestPayload('draft');
      const saved =
        editingRequest && isEditingDraft
          ? await updateForm(editingRequest.id, payload, files, removedAttachments, 'draft')
          : await submitForm(payload, files);

      toast(
        `Draft saved (${saved.reference_no})`,
        'Private to you — snap more receipts anytime and sign when ready to submit.',
        'info'
      );
      onClose();
    } catch (err) {
      toast(
        'Could not save draft',
        err instanceof Error ? err.message : 'Unable to save draft right now.',
        'error'
      );
    } finally {
      setSavingDraft(false);
    }
  };

  const handleDeleteDraft = async () => {
    if (!editingRequest || !isEditingDraft) return;
    setDeletingDraft(true);
    try {
      await deleteDraft(editingRequest.id);
      toast('Draft deleted', `${editingRequest.reference_no} was removed permanently.`, 'info');
      onClose();
    } catch (err) {
      toast(
        'Delete failed',
        err instanceof Error ? err.message : 'Unable to delete draft.',
        'error'
      );
    } finally {
      setDeletingDraft(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!signature.trim()) {
      toast('Signature required', 'Please sign the digital form before submitting.', 'error');
      return;
    }

    if (requestType === 'leave' && (!computedDays || computedDays <= 0)) {
      toast('Enter leave days', 'Please enter how many days of leave you are filing.', 'error');
      return;
    }

    if (requiresMedCert && totalAttachmentCount === 0) {
      toast(
        'Medical Certificate required',
        'Please attach a photo or PDF of your Medical Certificate for Sick Leave of 2 or more days.',
        'error'
      );
      return;
    }

    if (requestType === 'overtime' && (!netOtHours || netOtHours <= 0)) {
      toast(
        'Invalid OT hours',
        'Net payable overtime hours must be greater than 0 after break deduction.',
        'error'
      );
      return;
    }

    if (requestType === 'reimbursement' || requestType === 'liquidation') {
      if (requestType === 'liquidation' && parsedCashAdvanced <= 0) {
        toast(
          'Enter Cash Advanced amount',
          'Select your disbursed Cash Advance or enter the Cash Advanced amount in PHP.',
          'error'
        );
        return;
      }
      if (reimbursementTotal <= 0) {
        toast(
          'Enter receipt amount',
          'Add at least one itemized BIR receipt row with an amount greater than ₱0.',
          'error'
        );
        return;
      }
      if (totalAttachmentCount === 0) {
        toast(
          'Official Receipt required',
          'Please upload at least 1 photo or PDF of your BIR Sales Invoice / Official Receipt.',
          'error'
        );
        return;
      }
    }

    if (requestType === 'official_business') {
      const validStops = obItinerary.filter((s) => s.hospital_or_client.trim());
      if (validStops.length === 0) {
        toast(
          'Add at least 1 stop',
          'Please enter the Hospital, Clinic, or Client you are visiting.',
          'error'
        );
        return;
      }
    }

    if (requestType === 'cash_advance') {
      if (cashAdvanceTotal <= 0) {
        toast(
          'Enter cash advance budget',
          'Add at least one budget line item with an amount greater than ₱0.',
          'error'
        );
        return;
      }
      if (!liquidationDate) {
        toast(
          'Liquidation date required',
          'Please set your target liquidation date for Accounting tracking.',
          'error'
        );
        return;
      }
      if (!liquidationAccepted) {
        toast(
          'Liquidation undertaking required',
          'Please check the liquidation agreement box before submitting a Cash Advance.',
          'error'
        );
        return;
      }
    }

    if (requestType === 'purchase_request') {
      const validPrItems = prItems.filter(
        (i) => i.item_name.trim() && (Number(i.qty) || 0) > 0 && (Number(i.unit_price) || 0) > 0
      );
      if (validPrItems.length === 0 || prEstimatedTotal <= 0) {
        toast(
          'Add purchase items',
          'Add at least one item with a description, quantity, and estimated unit cost greater than ₱0.',
          'error'
        );
        return;
      }
      if (!prNeededByDate) {
        toast(
          'Date needed required',
          'Please set the target delivery / needed-by date for this Purchase Request.',
          'error'
        );
        return;
      }
    }

    if (requestType === 'payment_request') {
      if (!rfpPayeeName.trim()) {
        toast(
          'Payee / Supplier required',
          'Enter the official supplier, contractor, or payee legal name.',
          'error'
        );
        return;
      }
      if (!rfpInvoiceNo.trim()) {
        toast(
          'Invoice / Billing # required',
          'Enter the Supplier Sales Invoice, Billing Statement, or SOA reference number.',
          'error'
        );
        return;
      }
      if (rfpParsedGross <= 0) {
        toast(
          'Enter billing amount',
          'Enter a Gross Invoice / Billing Amount greater than ₱0.',
          'error'
        );
        return;
      }
      if (paymentMethod !== 'cash' && (!rfpAccountName.trim() || !rfpAccountNumber.trim())) {
        toast(
          'Payee disbursement details required',
          'Enter the payee bank/check account name and account/wallet number so Accounting can disburse payment.',
          'error'
        );
        return;
      }
      if (totalAttachmentCount === 0) {
        toast(
          'Supplier Invoice / SOA required',
          'Please upload at least 1 photo or PDF of the Supplier Invoice, Billing Statement, or SOA.',
          'error'
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      const payload = buildRequestPayload('pending');
      const result = editingRequest
        ? await updateForm(
            editingRequest.id,
            payload,
            files,
            removedAttachments,
            editingRequest.status
          )
        : await submitForm(payload, files);

      toast(
        isEditingRevision
          ? `Revision resubmitted (${result.reference_no})`
          : `Digital form submitted (${result.reference_no})`,
        isEditingRevision
          ? `Updated form returned to ${REQUEST_TYPE_META[requestType].routedTo} under the same reference number.`
          : `Delivered immediately to ${REQUEST_TYPE_META[requestType].routedTo}.`
      );
      onClose();
    } catch (err) {
      toast(
        'Submission failed',
        err instanceof Error ? err.message : 'Could not save your form.',
        'error'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const formMeta = REQUEST_TYPE_META[requestType];
  const needsVehiclePlate =
    transportationMode.includes('Company Vehicle') ||
    transportationMode.includes('Personal Vehicle');

  // Dynamic Live Executive Summary model (Ramp / Stripe two-column summary rail)
  const subtypeLabel =
    SUBTYPE_OPTIONS[requestType].find((s) => s.value === subtype)?.label ?? subtype;

  const summaryModel: {
    heroLabel: string;
    heroValue: string;
    heroSub?: string;
    rows: { label: string; value: string; accent?: 'emerald' | 'amber' | 'rose' }[];
  } = (() => {
    switch (requestType) {
      case 'payment_request':
        return {
          heroLabel: 'Net Payable',
          heroValue: formatPHP(rfpNetPayable),
          heroSub: rfpPayeeName.trim() || 'Enter payee / supplier legal name',
          rows: [
            { label: 'Gross Invoice', value: formatPHP(rfpParsedGross) },
            {
              label: `Less BIR EWT (${rfpEwtRate}%)`,
              value: `− ${formatPHP(rfpEwtAmount)}`,
              accent: rfpEwtAmount > 0 ? 'amber' : undefined,
            },
            {
              label: 'VAT Mode',
              value:
                rfpVatStatus === 'vat_inclusive'
                  ? 'VAT-Inclusive (12%)'
                  : rfpVatStatus === 'non_vat'
                    ? 'Non-VAT'
                    : 'VAT-Exempt',
            },
            { label: 'Invoice / SOA #', value: rfpInvoiceNo.trim() || '—' },
            { label: 'Due Date', value: rfpDueDate || '—' },
            { label: 'Payment Mode', value: PAYMENT_METHOD_LABELS[paymentMethod] ?? paymentMethod },
          ],
        };
      case 'cash_advance':
        return {
          heroLabel: 'Total Cash Advance',
          heroValue: formatPHP(cashAdvanceTotal),
          heroSub: tripLocation.trim() || 'Enter trip or event location',
          rows: [
            {
              label: 'Budget Lines',
              value: `${caBudgetItems.length} ${caBudgetItems.length === 1 ? 'item' : 'items'}`,
            },
            { label: 'Funds Needed', value: dateNeeded || '—' },
            { label: 'Liquidation Due', value: liquidationDate || '—', accent: 'amber' },
            { label: 'Release Method', value: PAYMENT_METHOD_LABELS[paymentMethod] ?? paymentMethod },
          ],
        };
      case 'reimbursement':
        return {
          heroLabel: 'Total Claimed',
          heroValue: formatPHP(reimbursementTotal),
          heroSub: costCenter || subtypeLabel,
          rows: [
            { label: 'VATable Items', value: formatPHP(vatTotal) },
            { label: 'Non-VAT Items', value: formatPHP(nonVatTotal) },
            {
              label: 'Expense Lines',
              value: `${lineItems.length} ${lineItems.length === 1 ? 'line' : 'lines'}`,
            },
            {
              label: 'Receipts Attached',
              value: `${totalAttachmentCount} ${totalAttachmentCount === 1 ? 'file' : 'files'}`,
              accent: totalAttachmentCount > 0 ? 'emerald' : 'amber',
            },
            { label: 'Payout Mode', value: PAYMENT_METHOD_LABELS[paymentMethod] ?? paymentMethod },
          ],
        };
      case 'liquidation':
        return {
          heroLabel:
            settlementDirection === 'refund_to_company'
              ? 'Refund to Company'
              : settlementDirection === 'reimburse_employee'
                ? 'Reimburse Employee'
                : 'Exact Settlement',
          heroValue: formatPHP(netSettlementAbs),
          heroSub: selectedParentCa
            ? `Settling ${selectedParentCa.reference_no}`
            : 'Select parent Cash Advance',
          rows: [
            { label: 'Cash Advanced', value: formatPHP(parsedCashAdvanced) },
            { label: 'Total Liquidated', value: formatPHP(reimbursementTotal) },
            {
              label: 'Receipts Attached',
              value: `${totalAttachmentCount} ${totalAttachmentCount === 1 ? 'file' : 'files'}`,
              accent: totalAttachmentCount > 0 ? 'emerald' : 'amber',
            },
          ],
        };
      case 'purchase_request':
        return {
          heroLabel: 'Estimated Total',
          heroValue: formatPHP(prEstimatedTotal),
          heroSub: prRecommendedQuote?.vendor_name || 'Add supplier quotation',
          rows: [
            {
              label: 'Line Items',
              value: `${prItems.length} ${prItems.length === 1 ? 'item' : 'items'}`,
            },
            {
              label: 'Budget Status',
              value: prBudgetStatus === 'budgeted' ? 'Budgeted' : 'Unbudgeted',
              accent: prBudgetStatus === 'unbudgeted' ? 'amber' : 'emerald',
            },
            { label: 'Needed By', value: prNeededByDate || '—' },
            { label: 'Cost Center', value: costCenter || '—' },
          ],
        };
      case 'leave':
        return {
          heroLabel: 'Leave Duration',
          heroValue:
            computedDays != null
              ? `${computedDays} ${computedDays === 1 ? 'day' : 'days'}`
              : '—',
          heroSub: subtypeLabel,
          rows: [
            { label: 'Date Range', value: startDate === endDate ? startDate : `${startDate} → ${endDate}` },
            {
              label: 'Pay Type',
              value: leavePayType === 'with_pay' ? 'With Pay' : 'Without Pay (LWOP)',
            },
            { label: 'Return to Work', value: returnToWorkDate || '—' },
            { label: 'Reliever / Cover', value: coverPerson.trim() || 'Not specified' },
          ],
        };
      case 'overtime':
        return {
          heroLabel: 'Net Payable OT',
          heroValue: `${netOtHours ?? 0} hrs`,
          heroSub: DOLE_OT_RATES[subtype]?.multiplier
            ? `PH DOLE Rate · ${DOLE_OT_RATES[subtype].multiplier}`
            : subtypeLabel,
          rows: [
            { label: 'OT Date', value: startDate || '—' },
            { label: 'Time Window', value: `${startTime} – ${endTime}` },
            { label: 'Filing Mode', value: otFilingMode === 'pre_approval' ? 'Pre-Approval' : 'Rendered (Post-OT)' },
            { label: 'Payroll Cutoff', value: payrollCutoff || '—' },
          ],
        };
      case 'official_business':
        return {
          heroLabel: 'Field Work / OB',
          heroValue: `${computedDays ?? 1} ${(computedDays ?? 1) === 1 ? 'day' : 'days'}`,
          heroSub: `${obItinerary.length} ${obItinerary.length === 1 ? 'hospital / client stop' : 'hospital / client stops'}`,
          rows: [
            { label: 'Dates', value: startDate === endDate ? startDate : `${startDate} → ${endDate}` },
            { label: 'Transport', value: transportationMode || '—' },
            {
              label: 'Est. Budget',
              value: estimatedFieldBudget ? formatPHP(parseFloat(estimatedFieldBudget) || 0) : '₱0.00',
            },
          ],
        };
      default:
        return {
          heroLabel: 'Admin Request',
          heroValue: subtypeLabel,
          heroSub: profile.department,
          rows: [
            { label: 'Priority', value: priority === 'urgent' ? 'Urgent' : 'Normal', accent: priority === 'urgent' ? 'rose' : undefined },
            {
              label: 'Attachments',
              value: `${totalAttachmentCount} ${totalAttachmentCount === 1 ? 'file' : 'files'}`,
            },
          ],
        };
    }
  })();

  const stage1Label =
    requestType === 'overtime'
      ? 'HR & Accounting Review'
      : ['reimbursement', 'cash_advance', 'liquidation', 'purchase_request', 'payment_request'].includes(
            requestType
          )
        ? 'Accounting Admin Review'
        : 'HR Admin Review';

  const hasSubjectReady = title.trim().length > 0;
  const hasAttachmentsReady = !attachmentRequired || totalAttachmentCount > 0;
  const hasSignatureReady = Boolean(signature.trim());

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#040812]/80 p-0 pt-3 backdrop-blur-md sm:items-center sm:p-5"
      style={{
        fontFamily: 'var(--font-sans)',
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      <div className="mq-navy-modal flex max-h-[95dvh] w-full max-w-[1060px] flex-col overflow-hidden rounded-t-[24px] border border-[#dfd5c5] bg-[#fdfbf7] shadow-[0_36px_96px_-18px_rgba(3,8,20,0.78)] sm:max-h-[90dvh] sm:rounded-[22px]">
        {/* Slim Minimal Top Sheet Header (Linear / Ramp / Stripe Style) */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#dfd5c5] bg-[#f4efe6] px-4 py-3 sm:px-6 sm:py-3.5">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#dfd5c5] bg-[#fdfbf7] text-[#163362]">
              <RequestTypeIcon type={requestType} className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h2 className="truncate text-[15px] font-semibold tracking-[-0.015em] text-[#0d1c36] sm:text-[16px]">
                  {isEditingRevision
                    ? `Revise ${formMeta.label}`
                    : isEditingDraft
                      ? `Continue ${formMeta.label}`
                      : formMeta.label}
                </h2>
                <span className="shrink-0 rounded-md border border-[#dfd5c5] bg-[#fdfbf7] px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-[#5c6370]">
                  {formMeta.formCode}
                </span>
              </div>
              <p className="mt-0.5 truncate text-[11px] text-[#646159] lg:hidden">
                {profile.full_name} · {formMeta.routedTo}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <span className="hidden rounded-md border border-[#dfd5c5] bg-[#fdfbf7] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#646159] lg:inline-flex">
              Esc
            </span>
            <button
              type="button"
              onClick={onClose}
              className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-lg text-[#5c5951] transition hover:bg-[#ede6d8] hover:text-[#0d1c36]"
              aria-label="Close form modal"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Two-Column Split Form Workspace (Left: Scrollable Editorial Sections · Right: Sticky Live Summary & Actions) */}
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col lg:flex-row">
          <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-7 sm:py-5">
            {isEditingRevision && editingRequest && (
              <div className="mb-4 flex items-start gap-3 rounded-xl border border-orange-300 bg-orange-50/95 p-3.5 text-xs text-orange-950">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-orange-500 text-white">
                  <RotateCcw className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-bold tracking-wide text-orange-900 uppercase">
                    Returned for Revision · {editingRequest.reference_no}
                  </p>
                  <p className="mt-1 text-sm font-medium text-orange-950">
                    “
                    {editingRequest.boss_remarks ||
                      editingRequest.accounting_remarks ||
                      editingRequest.hr_remarks ||
                      'Please review the flagged items, update your details or receipts, and resubmit.'}
                    ”
                  </p>
                  <p className="mt-1 text-[11px] text-orange-800">
                    Resubmitting keeps the same reference number and restarts review.
                  </p>
                </div>
              </div>
            )}

            {isEditingDraft && editingRequest && (
              <div className="mb-4 flex items-center gap-2.5 rounded-xl border border-[#163362]/20 bg-[#ede6d8]/90 px-3.5 py-2.5 text-xs text-[#0f2344]">
                <Save className="h-4 w-4 shrink-0 text-[#163362]" />
                <span>
                  <strong>Draft ({editingRequest.reference_no}):</strong> Private until you tap{' '}
                  <strong>Sign &amp; Submit</strong>.
                </span>
              </div>
            )}

            {/* Section 01: Classification & Subject */}
            <div className={SECTION_CARD}>
              <div className="flex items-center justify-between gap-2">
                <span className={SECTION_EYEBROW}>01 · Classification &amp; Subject</span>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className={LABEL_CLS}>
                    {requestType === 'leave'
                      ? 'Leave Type'
                      : requestType === 'overtime'
                        ? 'Overtime Type (PH DOLE)'
                        : requestType === 'reimbursement'
                          ? 'Primary Expense Category'
                          : requestType === 'official_business'
                            ? 'Field Work / OB Type'
                            : requestType === 'cash_advance'
                              ? 'Cash Advance Type'
                              : requestType === 'liquidation'
                                ? 'Liquidation Category'
                                : requestType === 'purchase_request'
                                  ? 'Procurement Category'
                                  : requestType === 'payment_request'
                                    ? 'Payment / Billing Category'
                                    : 'HR / Admin Request Type'}
                  </label>
                  <select
                    value={subtype}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSubtype(val);
                      if (requestType === 'leave' && val === 'unpaid') {
                        setLeavePayType('without_pay');
                      }
                    }}
                    className={INPUT_CLS}
                  >
                    {SUBTYPE_OPTIONS[requestType].map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={LABEL_CLS}>Priority Level</label>
                  <div className="grid grid-cols-2 gap-1 rounded-[10px] border border-[#dfd5c5] bg-[#f4efe6] p-1">
                    {(['normal', 'urgent'] as const).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setPriority(p)}
                        className={`h-8.5 cursor-pointer rounded-[7px] text-xs font-semibold capitalize transition ${
                          priority === p
                            ? p === 'urgent'
                              ? 'bg-[#b53636] text-[#fdfbf7]'
                              : 'bg-gradient-to-b from-[#163362] to-[#071329] text-[#f7f2e8]'
                            : 'text-[#5c6370] hover:text-[#0d1c36]'
                        }`}
                      >
                        {p === 'urgent' ? 'Urgent' : 'Normal'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label className={LABEL_CLS}>Subject / Short Title *</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    requestType === 'leave'
                      ? 'e.g., Family vacation in Cebu / Annual medical checkup'
                      : requestType === 'overtime'
                        ? 'e.g., UK Rayner IOL shipment receiving & cold-chain encoding'
                        : requestType === 'reimbursement'
                          ? 'e.g., St. Luke’s BGC surgical support — fuel, parking & doctor lunch'
                          : requestType === 'official_business'
                            ? 'e.g., RayOne EMV clinical support — Makati Med & Asian Hospital'
                            : requestType === 'cash_advance'
                              ? 'e.g., Cebu 3-day hospital coverage & hotel allowance'
                              : requestType === 'liquidation'
                                ? 'e.g., Liquidation for CA-2026-0014 — Cebu 3-day hospital coverage'
                                : requestType === 'purchase_request'
                                  ? 'e.g., 2 Field Laptops for Clinical Applications / PAO Conference Booth Printouts'
                                  : requestType === 'payment_request'
                                    ? 'e.g., PAO 2026 Exhibition Booth Settlement — Acme Events Corp (SI #4481)'
                                    : 'e.g., COE with compensation for Japan visa / Undertime permit'
                  }
                  className={INPUT_CLS}
                />
              </div>
            </div>

            {/* ================= 1. LEAVE APPLICATION ================= */}
            {requestType === 'leave' && (
              <div className={SECTION_CARD}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className={SECTION_EYEBROW}>02 · Leave Schedule &amp; Handover</span>
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="inline-flex rounded-full border border-[#dfd5c5] bg-[#f4efe6] p-0.5 text-xs">
                      <button
                        type="button"
                        onClick={() => setLeavePayType('with_pay')}
                        className={`cursor-pointer rounded-full px-3 py-1 font-semibold transition ${
                          leavePayType === 'with_pay'
                            ? 'bg-[#163362] text-[#f7f2e8]'
                            : 'text-[#5c6370] hover:text-[#0d1c36]'
                        }`}
                      >
                        With Pay
                      </button>
                      <button
                        type="button"
                        onClick={() => setLeavePayType('without_pay')}
                        className={`cursor-pointer rounded-full px-3 py-1 font-semibold transition ${
                          leavePayType === 'without_pay'
                            ? 'bg-[#071329] text-[#f7f2e8]'
                            : 'text-[#5c6370] hover:text-[#0d1c36]'
                        }`}
                      >
                        Without Pay
                      </button>
                    </div>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-[#0d1c36]">
                      <input
                        type="checkbox"
                        checked={halfDay}
                        onChange={(e) => {
                          const next = e.target.checked;
                          setHalfDay(next);
                          setLeaveDays(
                            next ? '0.5' : String(calculateBusinessDays(startDate, endDate))
                          );
                        }}
                        className="h-4 w-4 rounded border-[#dfd5c5] accent-[#163362]"
                      />
                      Half-day (0.5)
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <label className={LABEL_CLS}>{halfDay ? 'Leave Date' : 'Start Date'}</label>
                    <input
                      type="date"
                      required
                      value={startDate}
                      onChange={(e) => {
                        const nextStart = e.target.value;
                        setStartDate(nextStart);
                        const nextEnd = nextStart > endDate ? nextStart : endDate;
                        if (nextStart > endDate) setEndDate(nextStart);
                        setReturnToWorkDate(nextWorkingDayIso(halfDay ? nextStart : nextEnd));
                        if (!halfDay) {
                          setLeaveDays(String(calculateBusinessDays(nextStart, nextEnd)));
                        }
                      }}
                      className={INPUT_CLS}
                    />
                  </div>
                  {halfDay ? (
                    <div>
                      <label className={LABEL_CLS}>Half-Day Session</label>
                      <select
                        value={halfDayPeriod}
                        onChange={(e) => setHalfDayPeriod(e.target.value as 'AM' | 'PM')}
                        className={INPUT_CLS}
                      >
                        <option value="AM">Morning (AM)</option>
                        <option value="PM">Afternoon (PM)</option>
                      </select>
                    </div>
                  ) : (
                    <div>
                      <label className={LABEL_CLS}>End Date</label>
                      <input
                        type="date"
                        required
                        min={startDate}
                        value={endDate}
                        onChange={(e) => {
                          const nextEnd = e.target.value;
                          setEndDate(nextEnd);
                          setReturnToWorkDate(nextWorkingDayIso(nextEnd));
                          setLeaveDays(String(calculateBusinessDays(startDate, nextEnd)));
                        }}
                        className={INPUT_CLS}
                      />
                    </div>
                  )}
                  <div>
                    <label className={LABEL_CLS}>Number of Days *</label>
                    <input
                      type="number"
                      step="0.5"
                      min="0.5"
                      required
                      value={leaveDays}
                      onChange={(e) => setLeaveDays(e.target.value)}
                      placeholder="e.g., 1, 2, 0.5"
                      className={`${INPUT_CLS} border-[#163362]/45 bg-[#ede6d8]/60 font-bold text-[#0f2344]`}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Return to Work</label>
                    <input
                      type="date"
                      value={returnToWorkDate}
                      onChange={(e) => setReturnToWorkDate(e.target.value)}
                      className={INPUT_CLS}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className={LABEL_CLS}>Work Reliever / Cover Person</label>
                    <input
                      type="text"
                      value={coverPerson}
                      onChange={(e) => setCoverPerson(e.target.value)}
                      placeholder="Colleague handling urgent hospital / office items"
                      className={INPUT_CLS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Reachable Contact Number</label>
                    <input
                      type="text"
                      value={contactDuringLeave}
                      onChange={(e) => setContactDuringLeave(e.target.value)}
                      placeholder="e.g., 0917-xxx-xxxx (Viber / Call)"
                      className={INPUT_CLS}
                    />
                  </div>
                </div>

                <div>
                  <label className={LABEL_CLS}>
                    Surgical Cases / Work Handover Checklist (Optional)
                  </label>
                  <input
                    type="text"
                    value={handoverNotes}
                    onChange={(e) => setHandoverNotes(e.target.value)}
                    placeholder="e.g., Endorsed Dec 10 St. Luke's OR kit & pending deliveries to Kevin"
                    className={INPUT_CLS}
                  />
                </div>
              </div>
            )}

            {/* ================= 2. OVERTIME AUTHORIZATION (PH DOLE) ================= */}
            {requestType === 'overtime' && (
              <div className={SECTION_CARD}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className={SECTION_EYEBROW}>02 · Overtime &amp; PH DOLE Payroll</span>
                  <div className="inline-flex rounded-full border border-[#dfd5c5] bg-[#f4efe6] p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setOtFilingMode('pre_approval')}
                      className={`cursor-pointer rounded-full px-3 py-1 font-semibold transition ${
                        otFilingMode === 'pre_approval'
                          ? 'bg-[#163362] text-[#f7f2e8]'
                          : 'text-[#5c6370]'
                      }`}
                    >
                      Pre-Approval
                    </button>
                    <button
                      type="button"
                      onClick={() => setOtFilingMode('post_rendered')}
                      className={`cursor-pointer rounded-full px-3 py-1 font-semibold transition ${
                        otFilingMode === 'post_rendered'
                          ? 'bg-[#071329] text-[#f7f2e8]'
                          : 'text-[#5c6370]'
                      }`}
                    >
                      Rendered (Post-OT)
                    </button>
                  </div>
                </div>

                {DOLE_OT_RATES[subtype] && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#dfd5c5] bg-[#ede6d8]/75 px-3.5 py-2.5 text-xs">
                    <span className="font-bold text-[#10264a]">
                      PH DOLE Rate: {DOLE_OT_RATES[subtype].multiplier}
                    </span>
                    <span className="text-[#4a5568]">{DOLE_OT_RATES[subtype].note}</span>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                  <div className="col-span-2 sm:col-span-1">
                    <label className={LABEL_CLS}>OT Date</label>
                    <input
                      type="date"
                      required
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className={INPUT_CLS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Time From</label>
                    <input
                      type="time"
                      required
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                      className={INPUT_CLS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Time To</label>
                    <input
                      type="time"
                      required
                      value={endTime}
                      onChange={(e) => setEndTime(e.target.value)}
                      className={INPUT_CLS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Meal Break</label>
                    <select
                      value={breakMinutes}
                      onChange={(e) => setBreakMinutes(e.target.value)}
                      className={INPUT_CLS}
                    >
                      <option value="0">0 mins</option>
                      <option value="30">30 mins</option>
                      <option value="45">45 mins</option>
                      <option value="60">60 mins</option>
                      <option value="90">90 mins</option>
                    </select>
                  </div>
                  <div className="flex flex-col justify-center rounded-xl border border-[#a9c8f2]/25 bg-gradient-to-br from-[#163362] to-[#071329] px-3.5 py-2 text-[#f7f2e8]">
                    <span className="text-[10px] font-semibold tracking-wider text-[#e6d8bf] uppercase">
                      Net Payable OT
                    </span>
                    <span className="mt-0.5 text-lg font-bold tabular-nums">
                      {netOtHours} hrs
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className={LABEL_CLS}>Target Payroll Cutoff</label>
                    <select
                      value={payrollCutoff}
                      onChange={(e) => setPayrollCutoff(e.target.value)}
                      className={INPUT_CLS}
                    >
                      {payrollCutoffOptions.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Deliverable / Reference # (Optional)</label>
                    <input
                      type="text"
                      value={deliverableRef}
                      onChange={(e) => setDeliverableRef(e.target.value)}
                      placeholder="e.g., AWB-88412 / Dr. Reyes OR Case / Month-end Audit"
                      className={INPUT_CLS}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* ================= 3 & 5B. EXPENSE REIMBURSEMENT / CASH ADVANCE LIQUIDATION (PH BIR) ================= */}
            {isReceiptForm && (
              <div className={SECTION_CARD}>
                <span className={SECTION_EYEBROW}>
                  {requestType === 'liquidation'
                    ? '02 · Cash Advance Link, BIR Receipts & Settlement'
                    : '02 · Expense Details & BIR Receipts'}
                </span>

                {requestType === 'liquidation' && (
                  <div className="space-y-3 rounded-2xl border border-[#163362]/20 bg-[#ede6d8]/65 p-3.5 sm:p-4">
                    <div className="flex items-center gap-2 text-xs font-bold text-[#0f2344]">
                      <FileCheck2 className="h-4 w-4 text-[#163362]" />
                      <span>Link Disbursed Cash Advance (MQ-FIN-02)</span>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div className="sm:col-span-2">
                        <label className={LABEL_CLS}>Select Your Cash Advance</label>
                        <select
                          value={parentCaId}
                          onChange={(e) => {
                            const id = e.target.value;
                            setParentCaId(id);
                            const ca = myRequests.find((r) => r.id === id);
                            if (ca) {
                              if (ca.amount != null) setCashAdvancedAmount(String(ca.amount));
                              if (ca.metadata?.trip_or_event_location || ca.destination) {
                                setTripLocation(
                                  String(ca.metadata?.trip_or_event_location || ca.destination || '')
                                );
                              }
                              if (!title.trim()) {
                                setTitle(`Liquidation for ${ca.reference_no} — ${ca.title}`);
                              }
                            }
                          }}
                          className={INPUT_CLS}
                        >
                          <option value="">
                            {eligibleCashAdvances.length > 0
                              ? '— Select an active Cash Advance (or enter manually) —'
                              : '— No unliquidated portal Cash Advance found (manual entry) —'}
                          </option>
                          {eligibleCashAdvances.map((ca) => (
                            <option key={ca.id} value={ca.id}>
                              {ca.reference_no} · {formatPHP(ca.amount)} · {ca.title}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className={LABEL_CLS}>Cash Advanced (PHP) *</label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          required
                          value={cashAdvancedAmount}
                          onChange={(e) => setCashAdvancedAmount(e.target.value)}
                          placeholder="₱0.00"
                          className={`${INPUT_CLS} border-[#163362]/45 bg-[#fdfbf7] font-bold text-[#0f2344]`}
                        />
                      </div>
                    </div>
                    <div>
                      <label className={LABEL_CLS}>Trip / Event / Activity Location</label>
                      <input
                        type="text"
                        value={tripLocation}
                        onChange={(e) => setTripLocation(e.target.value)}
                        placeholder="e.g., Cebu / Davao / SMX Convention"
                        className={INPUT_CLS}
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className={LABEL_CLS}>Cost Center / Charge-To *</label>
                    <select
                      value={costCenter}
                      onChange={(e) => setCostCenter(e.target.value)}
                      className={INPUT_CLS}
                    >
                      {EXPENSE_COST_CENTERS.map((cc) => (
                        <option key={cc} value={cc}>
                          {cc}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={LABEL_CLS}>
                      Hospital / Client / Project Reference (Optional)
                    </label>
                    <input
                      type="text"
                      value={chargeToAccount}
                      onChange={(e) => setChargeToAccount(e.target.value)}
                      placeholder="e.g., St. Luke's BGC — Dr. Alcantara"
                      className={INPUT_CLS}
                    />
                  </div>
                </div>

                {/* BIR Itemized Expense Builder */}
                <div>
                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold tracking-wide text-[#0d1c36] uppercase">
                      BIR Itemized Receipts &amp; Sales Invoices (PHP)
                    </span>
                    <button type="button" onClick={addLineItem} className={ADD_CHIP_BTN}>
                      <Plus className="h-3.5 w-3.5" />
                      Add Receipt Row
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    {lineItems.map((item, idx) => (
                      <div
                        key={idx}
                        className="mq-line-row space-y-2.5 rounded-xl border border-[#dfd5c5] bg-[#f4efe6]/50 p-3"
                      >
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                          <input
                            type="date"
                            value={item.expense_date ?? todayIso()}
                            onChange={(e) => updateLineItem(idx, 'expense_date', e.target.value)}
                            className={`${COMPACT_INPUT} sm:col-span-3`}
                            title="Receipt Date"
                          />
                          <input
                            type="text"
                            required
                            value={item.description}
                            onChange={(e) => updateLineItem(idx, 'description', e.target.value)}
                            placeholder="Particulars / Expense description *"
                            className={`${COMPACT_INPUT} sm:col-span-5`}
                          />
                          <select
                            value={item.category}
                            onChange={(e) => updateLineItem(idx, 'category', e.target.value)}
                            className={`${COMPACT_INPUT} sm:col-span-4`}
                          >
                            {EXPENSE_LINE_CATEGORIES.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="grid grid-cols-2 items-center gap-2 sm:grid-cols-12">
                          <input
                            type="text"
                            value={item.vendor ?? ''}
                            onChange={(e) => updateLineItem(idx, 'vendor', e.target.value)}
                            placeholder="Vendor / Store (e.g., Shell, Grab)"
                            className={`${COMPACT_INPUT} col-span-2 sm:col-span-4`}
                          />
                          <input
                            type="text"
                            value={item.receipt_no ?? ''}
                            onChange={(e) => updateLineItem(idx, 'receipt_no', e.target.value)}
                            placeholder="BIR SI / OR #"
                            className={`${COMPACT_INPUT} font-mono sm:col-span-3`}
                          />
                          <label className="inline-flex h-[34px] cursor-pointer items-center justify-center gap-1.5 rounded-lg border-[1.5px] border-[#dfd5c5] bg-[#fdfbf7] px-2 text-[11px] font-semibold text-[#0d1c36] sm:col-span-2">
                            <input
                              type="checkbox"
                              checked={Boolean(item.is_vat)}
                              onChange={(e) => updateLineItem(idx, 'is_vat', e.target.checked)}
                              className="h-3.5 w-3.5 rounded accent-[#163362]"
                            />
                            VAT
                          </label>
                          <div className="col-span-2 flex items-center gap-1.5 sm:col-span-3">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              required
                              value={item.amount || ''}
                              onChange={(e) =>
                                updateLineItem(idx, 'amount', parseFloat(e.target.value) || 0)
                              }
                              placeholder="₱0.00"
                              className={`${COMPACT_INPUT} border-[#163362]/45 bg-[#fdfbf7] text-right font-bold text-[#0f2344]`}
                            />
                            <button
                              type="button"
                              onClick={() => removeLineItem(idx)}
                              className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-full text-[#757982] transition hover:bg-[#fbeaea] hover:text-[#b53636]"
                              title="Remove row"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Executive Dark Navy & Champagne Live Total Strip */}
                  <div
                    className="mt-3 grid grid-cols-3 gap-2 rounded-2xl p-3.5 text-center text-[#f7f2e8] shadow-sm"
                    style={{
                      background: 'linear-gradient(135deg, #163362 0%, #071329 100%)',
                    }}
                  >
                    <div>
                      <p className="text-[10px] font-semibold tracking-wider text-[#dfd0b6] uppercase">
                        VATable
                      </p>
                      <p className="mt-0.5 text-xs font-bold sm:text-sm">{formatPHP(vatTotal)}</p>
                    </div>
                    <div className="border-x border-white/15">
                      <p className="text-[10px] font-semibold tracking-wider text-[#dfd0b6] uppercase">
                        Non-VAT
                      </p>
                      <p className="mt-0.5 text-xs font-bold sm:text-sm">
                        {formatPHP(nonVatTotal)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold tracking-wider text-[#e6d8bf] uppercase">
                        {requestType === 'liquidation' ? 'Total Liquidated' : 'Grand Total'}
                      </p>
                      <p className="mt-0.5 text-sm font-extrabold text-[#fdfbf7] sm:text-base">
                        {formatPHP(reimbursementTotal)}
                      </p>
                    </div>
                  </div>

                  {/* Cash Advance Liquidation Net Settlement Card */}
                  {requestType === 'liquidation' && (
                    <div
                      className={`mt-2.5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-3.5 ${
                        settlementDirection === 'refund_to_company'
                          ? 'border-amber-300 bg-amber-50 text-amber-950'
                          : settlementDirection === 'reimburse_employee'
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                            : 'border-teal-300 bg-teal-50 text-teal-950'
                      }`}
                    >
                      <div className="space-y-0.5 text-xs">
                        <p className="font-bold tracking-wider uppercase opacity-80">
                          {settlementDirection === 'refund_to_company'
                            ? 'Unspent Cash — Refund Due to MediQ'
                            : settlementDirection === 'reimburse_employee'
                              ? 'Over-Budget — Excess Payable to Employee'
                              : 'Exact Match — Fully Liquidated'}
                        </p>
                        <p className="text-[11px] opacity-85">
                          Cash Advanced {formatPHP(parsedCashAdvanced)} − Receipts{' '}
                          {formatPHP(reimbursementTotal)}
                        </p>
                      </div>
                      <p className="text-lg font-extrabold tabular-nums">
                        {settlementDirection === 'exact_match'
                          ? '₱0.00'
                          : formatPHP(netSettlementAbs)}
                      </p>
                    </div>
                  )}
                </div>

                {/* Dedicated Official Receipt File Uploader */}
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={handleFileDrop}
                  className={`rounded-2xl border-2 border-dashed p-4 transition ${
                    dragActive
                      ? 'border-[#163362] bg-[#ede6d8]'
                      : totalAttachmentCount === 0
                        ? 'border-[#c8bba4] bg-[#f4efe6]/75'
                        : 'border-[#163362]/50 bg-[#ede6d8]/55'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-b from-[#163362] to-[#071329] text-[#f5efe4]">
                        <Receipt className="h-4 w-4" />
                      </span>
                      <div>
                        <p className="text-xs font-bold text-[#0d1c36]">
                          Upload Official Receipt / BIR Sales Invoice *
                        </p>
                        <p className="text-[11px] text-[#5c6370]">
                          Drag &amp; drop files, browse, or take a photo (JPG, PNG, PDF · Max 10 MB)
                        </p>
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        totalAttachmentCount > 0
                          ? 'bg-[#163362] text-[#f5efe4]'
                          : 'bg-[#fbeaea] text-[#b53636]'
                      }`}
                    >
                      {totalAttachmentCount > 0 ? (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {totalAttachmentCount} Receipt{totalAttachmentCount === 1 ? '' : 's'} Ready
                        </>
                      ) : (
                        <>
                          <AlertCircle className="h-3.5 w-3.5" />
                          Receipt Required
                        </>
                      )}
                    </span>
                  </div>

                  <div className="mt-3.5 flex flex-wrap items-center gap-2.5">
                    <label className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full bg-gradient-to-b from-[#163362] to-[#071329] px-4 text-xs font-semibold text-[#f7f2e8] shadow-xs transition hover:from-[#214580] hover:to-[#0d2040]">
                      <Upload className="h-3.5 w-3.5" />
                      Choose Receipt File(s)
                      <input
                        type="file"
                        multiple
                        accept="image/*,application/pdf"
                        onChange={handleFileChange}
                        className="hidden"
                      />
                    </label>
                    <label className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full border-[1.5px] border-[#163362] bg-[#fdfbf7] px-4 text-xs font-semibold text-[#0d1c36] transition hover:bg-[#ede6d8]">
                      <Camera className="h-3.5 w-3.5 text-[#163362]" />
                      Take Photo (Mobile)
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        onChange={handleFileChange}
                        className="hidden"
                      />
                    </label>
                    <span className="text-[11px] text-[#757982]">
                      {compressingFiles
                        ? 'Optimizing mobile photo for fast upload...'
                        : 'Auto-compressed for mobile · Private MediQ storage'}
                    </span>
                  </div>

                  {(existingAttachments.length > 0 || filePreviews.length > 0) && (
                    <div className="mt-3.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {existingAttachments.map((att) => (
                        <div
                          key={att.id}
                          className="flex items-center gap-2.5 rounded-xl border border-[#163362]/25 bg-[#fdfbf7] p-2 shadow-2xs"
                        >
                          {att.mime_type.startsWith('image/') && att.signedUrl ? (
                            <img
                              src={att.signedUrl}
                              alt={att.file_name}
                              className="h-12 w-12 shrink-0 rounded-lg border border-[#dfd5c5] object-cover"
                            />
                          ) : (
                            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-[#dfd5c5] bg-[#f4efe6] text-[#163362]">
                              <FileText className="h-5 w-5" />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-[#0d1c36]">
                              {att.file_name}
                            </p>
                            <p className="text-[11px] text-[#163362]">
                              Saved Attachment · {(att.file_size / 1024).toFixed(0)} KB
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setExistingAttachments((prev) => prev.filter((a) => a.id !== att.id));
                              setRemovedAttachments((prev) => [
                                ...prev,
                                { id: att.id, file_path: att.file_path },
                              ]);
                            }}
                            className="grid h-7 w-7 cursor-pointer place-items-center rounded-full text-[#757982] hover:bg-[#fbeaea] hover:text-[#b53636]"
                            title="Remove saved receipt"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      ))}
                      {filePreviews.map(({ file, isImage, url }, idx) => (
                        <div
                          key={`${file.name}-${idx}`}
                          className="flex items-center gap-2.5 rounded-xl border border-[#dfd5c5] bg-[#fdfbf7] p-2 shadow-2xs"
                        >
                          {isImage && url ? (
                            <img
                              src={url}
                              alt={file.name}
                              className="h-12 w-12 shrink-0 rounded-lg border border-[#dfd5c5] object-cover"
                            />
                          ) : (
                            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-[#dfd5c5] bg-[#f4efe6] text-[#163362]">
                              <FileText className="h-5 w-5" />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-[#0d1c36]">
                              {file.name}
                            </p>
                            <p className="text-[11px] text-[#5c6370]">
                              {isImage ? 'Receipt Photo' : 'PDF Invoice'} ·{' '}
                              {formatFileSize(file.size)}
                            </p>
                            {compressionBadges[`${file.name}-${file.size}`] && (
                              <p className="mt-0.5 text-[10px] font-semibold text-emerald-700">
                                Optimized: {compressionBadges[`${file.name}-${file.size}`]}
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                            className="grid h-7 w-7 cursor-pointer place-items-center rounded-full text-[#757982] hover:bg-[#fbeaea] hover:text-[#b53636]"
                            title="Remove receipt"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {requestType === 'liquidation' && settlementDirection === 'refund_to_company' ? (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className={LABEL_CLS}>Unspent Cash Refund Method</label>
                      <select
                        value={refundMethod}
                        onChange={(e) => setRefundMethod(e.target.value)}
                        className={INPUT_CLS}
                      >
                        <option value="Bank Transfer to MediQ Account">
                          Bank Transfer to MediQ Account
                        </option>
                        <option value="GCash Transfer to Accounting">
                          GCash Transfer to Accounting
                        </option>
                        <option value="Cash Returned to Accounting Desk">
                          Cash Returned to Accounting Desk
                        </option>
                        <option value="Deduct from Next Payroll">Deduct from Next Payroll</option>
                      </select>
                    </div>
                    <div>
                      <label className={LABEL_CLS}>
                        Deposit / Transfer Ref # (Optional — attach slip above)
                      </label>
                      <input
                        type="text"
                        value={refundReference}
                        onChange={(e) => setRefundReference(e.target.value)}
                        placeholder="e.g., BPI-REF-20261201 or Cash Receipt #"
                        className={INPUT_CLS}
                      />
                    </div>
                  </div>
                ) : requestType === 'reimbursement' ||
                  (requestType === 'liquidation' && settlementDirection === 'reimburse_employee') ? (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className={LABEL_CLS}>
                        {requestType === 'liquidation'
                          ? 'Excess Reimbursement Payout Method'
                          : 'Preferred Payout Method'}
                      </label>
                      <select
                        value={paymentMethod}
                        onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                        className={INPUT_CLS}
                      >
                        {Object.entries(PAYMENT_METHOD_LABELS).map(([k, label]) => (
                          <option key={k} value={k}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={LABEL_CLS}>Bank Account / GCash Number *</label>
                      <input
                        type="text"
                        required
                        value={bankOrGcashDetails}
                        onChange={(e) => setBankOrGcashDetails(e.target.value)}
                        placeholder="e.g., BPI 3049-xxxx-xx or GCash 0917-xxx-xxxx"
                        className={INPUT_CLS}
                      />
                    </div>
                  </div>
                ) : null}
              </div>
            )}

            {/* ================= 4. OFFICIAL BUSINESS / FIELD WORK ================= */}
            {requestType === 'official_business' && (
              <div className={SECTION_CARD}>
                <span className={SECTION_EYEBROW}>02 · Field Itinerary &amp; Logistics</span>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className={LABEL_CLS}>City / Territory / Region *</label>
                    <input
                      type="text"
                      required
                      value={destination}
                      onChange={(e) => setDestination(e.target.value)}
                      placeholder="e.g., BGC Taguig / Cebu City / Davao"
                      className={INPUT_CLS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>HR Attendance / DTR Credit</label>
                    <select
                      value={dtrCredit}
                      onChange={(e) =>
                        setDtrCredit(e.target.value as 'full_day_ob' | 'partial_day_office')
                      }
                      className={INPUT_CLS}
                    >
                      <option value="full_day_ob">Full Workday OB (No Office Biometric Needed)</option>
                      <option value="partial_day_office">
                        Partial Day OB (Will Punch In/Out at Office)
                      </option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div>
                    <label className={LABEL_CLS}>Start Date</label>
                    <input
                      type="date"
                      required
                      value={startDate}
                      onChange={(e) => {
                        setStartDate(e.target.value);
                        if (e.target.value > endDate) setEndDate(e.target.value);
                      }}
                      className={INPUT_CLS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>End Date</label>
                    <input
                      type="date"
                      required
                      min={startDate}
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className={INPUT_CLS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Time Out</label>
                    <input
                      type="time"
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                      className={INPUT_CLS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Expected Return</label>
                    <input
                      type="time"
                      value={endTime}
                      onChange={(e) => setEndTime(e.target.value)}
                      className={INPUT_CLS}
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold tracking-wide text-[#0d1c36] uppercase">
                      <MapPin className="h-3.5 w-3.5 text-[#163362]" />
                      Hospital / Doctor / Client Itinerary
                    </span>
                    <button type="button" onClick={addObStop} className={ADD_CHIP_BTN}>
                      <Plus className="h-3.5 w-3.5" />
                      Add Stop
                    </button>
                  </div>
                  <div className="space-y-2">
                    {obItinerary.map((stop, idx) => (
                      <div
                        key={idx}
                        className="mq-line-row grid grid-cols-1 items-center gap-2 rounded-xl border border-[#dfd5c5] bg-[#f4efe6]/50 p-2.5 sm:grid-cols-12"
                      >
                        <input
                          type="time"
                          value={stop.time}
                          onChange={(e) => updateObStop(idx, 'time', e.target.value)}
                          className={`${COMPACT_INPUT} sm:col-span-2`}
                        />
                        <input
                          type="text"
                          required
                          value={stop.hospital_or_client}
                          onChange={(e) => updateObStop(idx, 'hospital_or_client', e.target.value)}
                          placeholder="Hospital / Clinic / Account *"
                          className={`${COMPACT_INPUT} sm:col-span-4`}
                        />
                        <input
                          type="text"
                          value={stop.contact_person}
                          onChange={(e) => updateObStop(idx, 'contact_person', e.target.value)}
                          placeholder="Doctor / Contact Person"
                          className={`${COMPACT_INPUT} sm:col-span-3`}
                        />
                        <div className="flex items-center gap-1.5 sm:col-span-3">
                          <input
                            type="text"
                            value={stop.purpose}
                            onChange={(e) => updateObStop(idx, 'purpose', e.target.value)}
                            placeholder="Purpose / Case"
                            className={COMPACT_INPUT}
                          />
                          <button
                            type="button"
                            onClick={() => removeObStop(idx)}
                            className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-full text-[#757982] hover:bg-[#fbeaea] hover:text-[#b53636]"
                            title="Remove stop"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className={LABEL_CLS}>Mode of Transportation</label>
                    <select
                      value={transportationMode}
                      onChange={(e) => setTransportationMode(e.target.value)}
                      className={INPUT_CLS}
                    >
                      {OB_TRANSPORT_MODES.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                  {needsVehiclePlate && (
                    <div>
                      <label className={LABEL_CLS}>Vehicle Plate #</label>
                      <input
                        type="text"
                        value={vehiclePlateNo}
                        onChange={(e) => setVehiclePlateNo(e.target.value)}
                        placeholder="e.g., NGA 4821"
                        className={`${INPUT_CLS} font-mono uppercase`}
                      />
                    </div>
                  )}
                  <div>
                    <label className={LABEL_CLS}>Est. Field Budget (PHP, Optional)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={estimatedFieldBudget}
                      onChange={(e) => setEstimatedFieldBudget(e.target.value)}
                      placeholder="0.00"
                      className={INPUT_CLS}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* ================= 5. CASH ADVANCE & BUDGET ================= */}
            {requestType === 'cash_advance' && (
              <div className={SECTION_CARD}>
                <span className={SECTION_EYEBROW}>02 · Cash Advance Budget &amp; Liquidation</span>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className={LABEL_CLS}>Trip / Event Location *</label>
                    <input
                      type="text"
                      required
                      value={tripLocation}
                      onChange={(e) => setTripLocation(e.target.value)}
                      placeholder="e.g., Cebu / Davao / SMX Convention"
                      className={INPUT_CLS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Date Funds Needed *</label>
                    <input
                      type="date"
                      required
                      value={dateNeeded}
                      onChange={(e) => {
                        setDateNeeded(e.target.value);
                        setLiquidationDate(addDaysIso(e.target.value, 7));
                      }}
                      className={INPUT_CLS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Target Liquidation Date *</label>
                    <input
                      type="date"
                      required
                      min={dateNeeded}
                      value={liquidationDate}
                      onChange={(e) => setLiquidationDate(e.target.value)}
                      className={`${INPUT_CLS} border-[#163362]/45 font-semibold`}
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold tracking-wide text-[#0d1c36] uppercase">
                      Itemized Cash Advance Budget (PHP)
                    </span>
                    <button type="button" onClick={addCaItem} className={ADD_CHIP_BTN}>
                      <Plus className="h-3.5 w-3.5" />
                      Add Budget Line
                    </button>
                  </div>
                  <div className="space-y-2">
                    {caBudgetItems.map((item, idx) => (
                      <div
                        key={idx}
                        className="mq-line-row grid grid-cols-1 items-center gap-2 rounded-xl border border-[#dfd5c5] bg-[#f4efe6]/50 p-2.5 sm:grid-cols-12"
                      >
                        <select
                          value={item.category}
                          onChange={(e) => updateCaItem(idx, 'category', e.target.value)}
                          className={`${COMPACT_INPUT} sm:col-span-4`}
                        >
                          {CA_BUDGET_CATEGORIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          required
                          value={item.description}
                          onChange={(e) => updateCaItem(idx, 'description', e.target.value)}
                          placeholder="Details (e.g., 2 nights hotel)"
                          className={`${COMPACT_INPUT} sm:col-span-4`}
                        />
                        <div className="flex items-center gap-1.5 sm:col-span-4">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            required
                            value={item.amount || ''}
                            onChange={(e) =>
                              updateCaItem(idx, 'amount', parseFloat(e.target.value) || 0)
                            }
                            placeholder="₱0.00"
                            className={`${COMPACT_INPUT} border-[#163362]/45 bg-[#fdfbf7] text-right font-bold text-[#0f2344]`}
                          />
                          <button
                            type="button"
                            onClick={() => removeCaItem(idx)}
                            className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-full text-[#757982] hover:bg-[#fbeaea] hover:text-[#b53636]"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div
                    className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-3 text-[#f7f2e8]"
                    style={{
                      background: 'linear-gradient(135deg, #163362 0%, #071329 100%)',
                    }}
                  >
                    <span className="text-xs font-semibold tracking-wider text-[#e6d8bf] uppercase">
                      Total Cash Advance Requested
                    </span>
                    <span className="text-lg font-extrabold tabular-nums">
                      {formatPHP(cashAdvanceTotal)}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className={LABEL_CLS}>Release Method</label>
                    <select
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                      className={INPUT_CLS}
                    >
                      {Object.entries(PAYMENT_METHOD_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Bank / GCash Account Details *</label>
                    <input
                      type="text"
                      required
                      value={bankOrGcashDetails}
                      onChange={(e) => setBankOrGcashDetails(e.target.value)}
                      placeholder="Account name & number"
                      className={INPUT_CLS}
                    />
                  </div>
                </div>

                <label className="flex cursor-pointer items-start gap-2.5 rounded-2xl border border-[#dfd5c5] bg-[#ede6d8]/75 p-3.5 text-xs text-[#0d1c36]">
                  <input
                    type="checkbox"
                    checked={liquidationAccepted}
                    onChange={(e) => setLiquidationAccepted(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[#163362]"
                  />
                  <span>
                    <strong>Employee Liquidation Undertaking:</strong> I agree to liquidate this
                    cash advance with BIR Official Receipts within <strong>5 working days</strong>{' '}
                    after the activity, or authorize payroll deduction per MediQ Pharma finance
                    policy.
                  </span>
                </label>
              </div>
            )}

            {/* ================= 5C. PURCHASE REQUEST (MQ-FIN-04) ================= */}
            {requestType === 'purchase_request' && (
              <>
                <div className={SECTION_CARD}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className={SECTION_EYEBROW}>02 · Purchase Items &amp; Delivery</span>
                    <div className="inline-flex rounded-full border border-[#dfd5c5] bg-[#f4efe6] p-0.5 text-xs">
                      {(['budgeted', 'unbudgeted'] as const).map((b) => (
                        <button
                          key={b}
                          type="button"
                          onClick={() => setPrBudgetStatus(b)}
                          className={`cursor-pointer rounded-full px-3 py-1 font-semibold transition ${
                            prBudgetStatus === b
                              ? b === 'unbudgeted'
                                ? 'bg-[#b53636] text-[#fdfbf7]'
                                : 'bg-[#163362] text-[#f7f2e8]'
                              : 'text-[#5c6370] hover:text-[#0d1c36]'
                          }`}
                        >
                          {b === 'budgeted' ? 'Budgeted' : 'Unbudgeted'}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label className={LABEL_CLS}>Date Needed *</label>
                      <input
                        type="date"
                        required
                        value={prNeededByDate}
                        onChange={(e) => setPrNeededByDate(e.target.value)}
                        className={INPUT_CLS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLS}>Cost Center *</label>
                      <select
                        value={costCenter}
                        onChange={(e) => setCostCenter(e.target.value)}
                        className={INPUT_CLS}
                      >
                        {EXPENSE_COST_CENTERS.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={LABEL_CLS}>Delivery Location *</label>
                      <input
                        type="text"
                        required
                        value={prDeliveryLocation}
                        onChange={(e) => setPrDeliveryLocation(e.target.value)}
                        placeholder="e.g., MediQ Main Office / Warehouse"
                        className={INPUT_CLS}
                      />
                    </div>
                  </div>

                  {/* Clean 2-Row Spacious Item Cards */}
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-bold text-[#0d1c36]">
                        Items / Services to Purchase *
                      </label>
                      <button
                        type="button"
                        onClick={addPrItem}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#ede6d8] px-3 py-1 text-xs font-semibold text-[#0d1c36] transition hover:bg-[#e1d7c4]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add Item
                      </button>
                    </div>

                    {prItems.map((item, idx) => {
                      const lineTotal =
                        Math.round((Number(item.qty) || 0) * (Number(item.unit_price) || 0) * 100) /
                        100;
                      return (
                        <div
                          key={idx}
                          className="mq-line-row space-y-2 rounded-xl border border-[#dfd5c5] bg-[#f4efe6]/50 p-3"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-bold tracking-wider text-[#5c6370] uppercase">
                              Item #{idx + 1} · {formatPHP(lineTotal)}
                            </span>
                            {prItems.length > 1 && (
                              <button
                                type="button"
                                onClick={() => removePrItem(idx)}
                                className="cursor-pointer rounded-full p-1 text-[#757982] transition hover:bg-[#fbeaea] hover:text-[#b53636]"
                                aria-label="Remove item"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            <input
                              type="text"
                              value={item.item_name}
                              onChange={(e) => updatePrItem(idx, 'item_name', e.target.value)}
                              placeholder="Item / Service description *"
                              className={COMPACT_INPUT}
                            />
                            <input
                              type="text"
                              value={item.specification ?? ''}
                              onChange={(e) => updatePrItem(idx, 'specification', e.target.value)}
                              placeholder="Model / spec / size (optional)"
                              className={COMPACT_INPUT}
                            />
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            <input
                              type="number"
                              min="1"
                              step="1"
                              value={item.qty || ''}
                              onChange={(e) =>
                                updatePrItem(
                                  idx,
                                  'qty',
                                  Math.max(1, parseInt(e.target.value, 10) || 0)
                                )
                              }
                              placeholder="Qty"
                              className={COMPACT_INPUT}
                            />
                            <select
                              value={item.unit}
                              onChange={(e) => updatePrItem(idx, 'unit', e.target.value)}
                              className={COMPACT_INPUT}
                            >
                              {PR_UNIT_OPTIONS.map((u) => (
                                <option key={u} value={u}>
                                  {u}
                                </option>
                              ))}
                            </select>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={item.unit_price || ''}
                              onChange={(e) =>
                                updatePrItem(idx, 'unit_price', parseFloat(e.target.value) || 0)
                              }
                              placeholder="Unit Price ₱"
                              className={COMPACT_INPUT}
                            />
                          </div>
                        </div>
                      );
                    })}

                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#163362]/20 bg-[#163362] px-4 py-3 text-[#f5efe4]">
                      <div className="flex items-center gap-2 text-xs">
                        <ShoppingCart className="h-4 w-4 text-[#d9c7a7]" />
                        <span className="font-semibold">Total Estimated Cost</span>
                      </div>
                      <span className="text-base font-extrabold text-[#f7f2e8]">
                        {formatPHP(prEstimatedTotal)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Dedicated Card 03 · Vendor Quotation(s) */}
                <div className={SECTION_CARD}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className={SECTION_EYEBROW}>03 · Preferred Supplier &amp; Quotes</span>
                    {prVendorQuotes.length < 3 && (
                      <button
                        type="button"
                        onClick={addVendorQuote}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#ede6d8] px-3 py-1 text-xs font-semibold text-[#0d1c36] transition hover:bg-[#e1d7c4]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Compare Quote ({prVendorQuotes.length}/3)
                      </button>
                    )}
                  </div>

                  {prVendorQuotes.map((quote, idx) => (
                    <div
                      key={idx}
                      className={`space-y-2 rounded-2xl border p-3 transition ${
                        prVendorQuotes.length > 1 && quote.recommended
                          ? 'border-[#163362] bg-[#163362]/[0.04]'
                          : 'border-[#dfd5c5] bg-[#f4efe6]/60'
                      }`}
                    >
                      {prVendorQuotes.length > 1 && (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => selectRecommendedQuote(idx)}
                            className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold transition ${
                              quote.recommended
                                ? 'bg-[#163362] text-[#f7f2e8]'
                                : 'border border-[#c8bba4] bg-white text-[#5c6370] hover:border-[#163362] hover:text-[#0d1c36]'
                            }`}
                          >
                            <Star
                              className={`h-3 w-3 ${quote.recommended ? 'fill-current text-[#d9c7a7]' : ''}`}
                            />
                            {quote.recommended ? 'Recommended' : `Choose Quote #${idx + 1}`}
                          </button>
                          <button
                            type="button"
                            onClick={() => removeVendorQuote(idx)}
                            className="cursor-pointer rounded-full p-1 text-[#757982] transition hover:bg-[#fbeaea] hover:text-[#b53636]"
                            aria-label="Remove vendor quote"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <input
                          type="text"
                          value={quote.vendor_name}
                          onChange={(e) => updateVendorQuote(idx, 'vendor_name', e.target.value)}
                          placeholder="Supplier / Vendor Legal Name"
                          className={COMPACT_INPUT}
                        />
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={quote.quoted_amount || ''}
                          onChange={(e) =>
                            updateVendorQuote(idx, 'quoted_amount', parseFloat(e.target.value) || 0)
                          }
                          placeholder="Quoted Total ₱"
                          className={COMPACT_INPUT}
                        />
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <select
                          value={quote.payment_terms || PR_PAYMENT_TERMS[0]}
                          onChange={(e) => updateVendorQuote(idx, 'payment_terms', e.target.value)}
                          className={COMPACT_INPUT}
                        >
                          {PR_PAYMENT_TERMS.map((term) => (
                            <option key={term} value={term}>
                              {term}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={quote.lead_time ?? ''}
                          onChange={(e) => updateVendorQuote(idx, 'lead_time', e.target.value)}
                          placeholder="Lead time (e.g., 3–5 days)"
                          className={COMPACT_INPUT}
                        />
                      </div>
                    </div>
                  ))}

                  {prVendorQuotes.length > 1 && (
                    <div>
                      <label className={LABEL_CLS}>
                        Why this supplier? (Optional — required if not lowest quote)
                      </label>
                      <input
                        type="text"
                        value={prVendorJustification}
                        onChange={(e) => setPrVendorJustification(e.target.value)}
                        placeholder="e.g., Authorized distributor with 1-year warranty and fastest delivery"
                        className={INPUT_CLS}
                      />
                    </div>
                  )}
                </div>
              </>
            )}

            {/* ================= 5D. REQUEST FOR PAYMENT (MQ-FIN-05) ================= */}
            {requestType === 'payment_request' && (
              <>
                <div className={SECTION_CARD}>
                  <span className={SECTION_EYEBROW}>02 · Payee &amp; Supplier Invoice</span>

                  {eligiblePurchaseRequests.length > 0 && (
                    <div>
                      <label className={LABEL_CLS}>
                        Link Approved Purchase Request (Optional)
                      </label>
                      <select
                        value={parentPrId}
                        onChange={(e) => {
                          const nextId = e.target.value;
                          setParentPrId(nextId);
                          const pr = eligiblePurchaseRequests.find((r) => r.id === nextId);
                          if (pr) {
                            const prefVendor =
                              pr.metadata?.pr_preferred_vendor ||
                              pr.merchant_name ||
                              pr.metadata?.pr_vendor_quotes?.find((q) => q.recommended)
                                ?.vendor_name ||
                              '';
                            if (prefVendor) {
                              setRfpPayeeName(prefVendor);
                              if (!rfpAccountName) setRfpAccountName(prefVendor);
                            }
                            if (pr.amount != null && pr.amount > 0) {
                              setRfpGrossAmount(String(pr.amount));
                            }
                            if (pr.metadata?.cost_center) setCostCenter(pr.metadata.cost_center);
                            if (!title.trim())
                              setTitle(`Payment for ${pr.reference_no} — ${pr.title}`);
                          }
                        }}
                        className={INPUT_CLS}
                      >
                        <option value="">Direct Vendor Billing (No linked PR)</option>
                        {eligiblePurchaseRequests.map((pr) => (
                          <option key={pr.id} value={pr.id}>
                            {pr.reference_no} · {pr.title} ({formatPHP(pr.amount)})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className={LABEL_CLS}>Payee / Supplier Legal Name *</label>
                      <input
                        type="text"
                        required
                        value={rfpPayeeName}
                        onChange={(e) => setRfpPayeeName(e.target.value)}
                        placeholder="e.g., Acme Medical Print & Booths Inc."
                        className={INPUT_CLS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLS}>Payee BIR TIN (Optional · Form 2307)</label>
                      <input
                        type="text"
                        value={rfpPayeeTin}
                        onChange={(e) => setRfpPayeeTin(e.target.value)}
                        placeholder="e.g., 009-412-881-00000"
                        className={INPUT_CLS}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label className={LABEL_CLS}>Invoice / Billing / SOA # *</label>
                      <input
                        type="text"
                        required
                        value={rfpInvoiceNo}
                        onChange={(e) => setRfpInvoiceNo(e.target.value)}
                        placeholder="e.g., SI-004821"
                        className={INPUT_CLS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLS}>Invoice Date *</label>
                      <input
                        type="date"
                        required
                        value={rfpInvoiceDate}
                        onChange={(e) => setRfpInvoiceDate(e.target.value)}
                        className={INPUT_CLS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLS}>Payment Due Date *</label>
                      <input
                        type="date"
                        required
                        value={rfpDueDate}
                        onChange={(e) => setRfpDueDate(e.target.value)}
                        className={INPUT_CLS}
                      />
                    </div>
                  </div>

                  <div>
                    <label className={LABEL_CLS}>Cost Center</label>
                    <select
                      value={costCenter}
                      onChange={(e) => setCostCenter(e.target.value)}
                      className={INPUT_CLS}
                    >
                      {EXPENSE_COST_CENTERS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Dedicated Card 03 · Tax, Net Payable & Payee Bank Account */}
                <div className={SECTION_CARD}>
                  <span className={SECTION_EYEBROW}>
                    03 · Amount, BIR Withholding Tax &amp; Payee Account
                  </span>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className={LABEL_CLS}>Gross Invoice Amount (PHP) *</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        required
                        value={rfpGrossAmount}
                        onChange={(e) => setRfpGrossAmount(e.target.value)}
                        placeholder="0.00"
                        className={INPUT_CLS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLS}>VAT Classification</label>
                      <select
                        value={rfpVatStatus}
                        onChange={(e) =>
                          setRfpVatStatus(
                            e.target.value as 'vat_inclusive' | 'non_vat' | 'vat_exempt'
                          )
                        }
                        className={INPUT_CLS}
                      >
                        <option value="vat_inclusive">VAT-Inclusive (12%)</option>
                        <option value="non_vat">Non-VAT Registered</option>
                        <option value="vat_exempt">VAT-Exempt</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className={LABEL_CLS}>Expanded Withholding Tax (BIR EWT)</label>
                    <select
                      value={rfpEwtRate}
                      onChange={(e) => setRfpEwtRate(Number(e.target.value) || 0)}
                      className={INPUT_CLS}
                    >
                      {RFP_EWT_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-2xl border border-[#163362]/20 bg-[#163362] p-3.5 text-[#f5efe4]">
                    <div>
                      <p className="text-[10px] font-bold tracking-wider text-[#b7c7e2] uppercase">
                        Gross
                      </p>
                      <p className="mt-0.5 text-sm font-bold sm:text-base">
                        {formatPHP(rfpParsedGross)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-bold tracking-wider text-[#f5d08a] uppercase">
                        Less EWT ({rfpEwtRate}%)
                      </p>
                      <p className="mt-0.5 text-sm font-bold text-[#f5d08a] sm:text-base">
                        − {formatPHP(rfpEwtAmount)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[10px] font-bold tracking-wider text-[#93c5fd] uppercase">
                        Net Payable
                      </p>
                      <p className="mt-0.5 text-sm font-extrabold text-white sm:text-base">
                        {formatPHP(rfpNetPayable)}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className={LABEL_CLS}>Payment Mode *</label>
                      <select
                        value={paymentMethod}
                        onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                        className={INPUT_CLS}
                      >
                        <option value="bank_transfer">Bank Transfer (InstaPay / PESONet)</option>
                        <option value="check">Company Check</option>
                        <option value="gcash">GCash / Maya E-Wallet</option>
                        <option value="cash">Petty Cash / Counter</option>
                      </select>
                    </div>
                    {paymentMethod !== 'cash' && (
                      <div>
                        <label className={LABEL_CLS}>
                          {paymentMethod === 'check'
                            ? 'Check Handling / Branch'
                            : paymentMethod === 'gcash'
                              ? 'E-Wallet Provider'
                              : 'Bank Name *'}
                        </label>
                        <input
                          type="text"
                          value={rfpBankName}
                          onChange={(e) => setRfpBankName(e.target.value)}
                          placeholder={
                            paymentMethod === 'check'
                              ? 'e.g., Pickup at Marikina office'
                              : paymentMethod === 'gcash'
                                ? 'e.g., GCash / Maya'
                                : 'e.g., BDO / BPI / Metrobank'
                          }
                          className={INPUT_CLS}
                        />
                      </div>
                    )}
                  </div>

                  {paymentMethod !== 'cash' && (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className={LABEL_CLS}>
                          {paymentMethod === 'check' ? 'Check Payable To *' : 'Account Name *'}
                        </label>
                        <input
                          type="text"
                          value={rfpAccountName}
                          onChange={(e) => setRfpAccountName(e.target.value)}
                          placeholder="Exact account / payee legal name"
                          className={INPUT_CLS}
                        />
                      </div>
                      <div>
                        <label className={LABEL_CLS}>
                          {paymentMethod === 'check'
                            ? 'Payee Contact / Ref #'
                            : paymentMethod === 'gcash'
                              ? 'Mobile / Wallet # *'
                              : 'Bank Account # *'}
                        </label>
                        <input
                          type="text"
                          value={rfpAccountNumber}
                          onChange={(e) => setRfpAccountNumber(e.target.value)}
                          placeholder={
                            paymentMethod === 'gcash' ? 'e.g., 0917-123-4567' : 'e.g., 0041-8821-9034'
                          }
                          className={INPUT_CLS}
                        />
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}

            {/* ================= 6. DYNAMIC OTHER HR / ADMIN REQUESTS ================= */}
            {requestType === 'other' && (
              <div className={SECTION_CARD}>
                <span className={SECTION_EYEBROW}>02 · Request Specifications</span>

                {subtype === 'undertime' && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                    <div>
                      <label className={LABEL_CLS}>Undertime Date *</label>
                      <input
                        type="date"
                        required
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                        className={INPUT_CLS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLS}>Time Leaving *</label>
                      <input
                        type="time"
                        required
                        value={undertimeDeparture}
                        onChange={(e) => setUndertimeDeparture(e.target.value)}
                        className={INPUT_CLS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLS}>Regular Shift End</label>
                      <input
                        type="time"
                        value={undertimeRegularEnd}
                        onChange={(e) => setUndertimeRegularEnd(e.target.value)}
                        className={INPUT_CLS}
                      />
                    </div>
                    <div className="flex flex-col justify-center rounded-xl bg-gradient-to-br from-[#163362] to-[#071329] px-3.5 py-2 text-[#f7f2e8]">
                      <span className="text-[10px] font-semibold tracking-wider text-[#e6d8bf] uppercase">
                        Undertime Hours
                      </span>
                      <span className="mt-0.5 text-lg font-bold tabular-nums">
                        {undertimeHours} hrs
                      </span>
                    </div>
                  </div>
                )}

                {subtype === 'schedule_change' && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div>
                        <label className={LABEL_CLS}>Adjustment Mode</label>
                        <select
                          value={scheduleWorkMode}
                          onChange={(e) =>
                            setScheduleWorkMode(e.target.value as 'shift_change' | 'wfh' | 'hybrid')
                          }
                          className={INPUT_CLS}
                        >
                          <option value="wfh">Work From Home (WFH)</option>
                          <option value="shift_change">Office Shift Change</option>
                          <option value="hybrid">Hybrid / Flexible Arrangement</option>
                        </select>
                      </div>
                      <div>
                        <label className={LABEL_CLS}>Effective From *</label>
                        <input
                          type="date"
                          required
                          value={startDate}
                          onChange={(e) => {
                            setStartDate(e.target.value);
                            if (e.target.value > endDate) setEndDate(e.target.value);
                          }}
                          className={INPUT_CLS}
                        />
                      </div>
                      <div>
                        <label className={LABEL_CLS}>Effective Until *</label>
                        <input
                          type="date"
                          required
                          min={startDate}
                          value={endDate}
                          onChange={(e) => setEndDate(e.target.value)}
                          className={INPUT_CLS}
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className={LABEL_CLS}>Current Schedule</label>
                        <input
                          type="text"
                          value={currentSchedule}
                          onChange={(e) => setCurrentSchedule(e.target.value)}
                          className={INPUT_CLS}
                        />
                      </div>
                      <div>
                        <label className={LABEL_CLS}>Requested Schedule *</label>
                        <input
                          type="text"
                          required
                          value={requestedSchedule}
                          onChange={(e) => setRequestedSchedule(e.target.value)}
                          placeholder="e.g., 7:30 AM – 4:30 PM or WFH on Friday"
                          className={INPUT_CLS}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {subtype === 'coe' && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className={LABEL_CLS}>COE Purpose *</label>
                      <select
                        value={coePurpose}
                        onChange={(e) => setCoePurpose(e.target.value)}
                        className={INPUT_CLS}
                      >
                        {COE_PURPOSES.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={LABEL_CLS}>
                        Addressed To (Embassy / Bank / Institution)
                      </label>
                      <input
                        type="text"
                        value={coeAddressedTo}
                        onChange={(e) => setCoeAddressedTo(e.target.value)}
                        placeholder="e.g., Embassy of Japan / BPI / To Whom It May Concern"
                        className={INPUT_CLS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLS}>Delivery Format</label>
                      <select
                        value={coeFormat}
                        onChange={(e) =>
                          setCoeFormat(e.target.value as 'digital_pdf' | 'printed_copy')
                        }
                        className={INPUT_CLS}
                      >
                        <option value="digital_pdf">Signed Digital PDF (Email)</option>
                        <option value="printed_copy">Printed Hard Copy (Wet Signature)</option>
                      </select>
                    </div>
                    <div className="flex items-end">
                      <label className="flex w-full cursor-pointer items-center gap-2 rounded-xl border-[1.5px] border-[#dfd5c5] bg-[#f4efe6]/70 px-3.5 py-2.5 text-xs font-semibold text-[#0d1c36]">
                        <input
                          type="checkbox"
                          checked={coeWithComp}
                          onChange={(e) => setCoeWithComp(e.target.checked)}
                          className="h-4 w-4 rounded accent-[#163362]"
                        />
                        Include Annual / Monthly Compensation
                      </label>
                    </div>
                  </div>
                )}

                {subtype === 'payslip_copy' && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className={LABEL_CLS}>Document Type *</label>
                      <select
                        value={payrollDocType}
                        onChange={(e) => setPayrollDocType(e.target.value)}
                        className={INPUT_CLS}
                      >
                        <option value="Monthly Payslips">Official Monthly Payslips</option>
                        <option value="BIR Form 2316">BIR Form 2316 (ITR)</option>
                        <option value="Government Contributions Summary">
                          SSS / PhilHealth / Pag-IBIG Summary
                        </option>
                      </select>
                    </div>
                    <div>
                      <label className={LABEL_CLS}>Coverage Period / Tax Year *</label>
                      <input
                        type="text"
                        required
                        value={payrollCoverage}
                        onChange={(e) => setPayrollCoverage(e.target.value)}
                        placeholder="e.g., Aug–Oct 2026 or Full Year 2025"
                        className={INPUT_CLS}
                      />
                    </div>
                  </div>
                )}

                {subtype === 'supply_it' && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label className={LABEL_CLS}>Item Category</label>
                      <select
                        value={supplyCategory}
                        onChange={(e) => setSupplyCategory(e.target.value)}
                        className={INPUT_CLS}
                      >
                        <option value="Laptop / IT Support">Laptop / IT Support</option>
                        <option value="Clinical Demo Kit / Brochure">
                          Clinical Demo Kit / Brochures
                        </option>
                        <option value="Office Supplies">Office Supplies</option>
                        <option value="Company ID / Uniform">Company ID / Uniform</option>
                      </select>
                    </div>
                    <div>
                      <label className={LABEL_CLS}>Quantity / Spec</label>
                      <input
                        type="text"
                        value={supplyQuantity}
                        onChange={(e) => setSupplyQuantity(e.target.value)}
                        placeholder="e.g., 2 boxes / 1 laptop charger"
                        className={INPUT_CLS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLS}>Date Needed</label>
                      <input
                        type="date"
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                        className={INPUT_CLS}
                      />
                    </div>
                  </div>
                )}

                {subtype === 'general_request' && (
                  <div>
                    <label className={LABEL_CLS}>Effective / Needed Date</label>
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className={`${INPUT_CLS} max-w-xs`}
                    />
                  </div>
                )}
              </div>
            )}

            {/* Final Section: Form-Specific Notes, Attachments & E-Signature */}
            <div className={SECTION_CARD}>
              <span className={SECTION_EYEBROW}>
                {requestType === 'purchase_request' || requestType === 'payment_request' ? '04' : '03'}{' '}
                ·{' '}
                {requestType === 'purchase_request'
                  ? 'Business Justification, Quotes & E-Signature'
                  : requestType === 'payment_request'
                    ? 'Billing Remarks, Invoice & E-Signature'
                    : `Justification${!isReceiptForm ? ', Attachments' : ''} & E-Signature`}
              </span>

              <div>
                <label className={LABEL_CLS}>
                  {requestType === 'purchase_request'
                    ? 'Business Justification / Purpose *'
                    : requestType === 'payment_request'
                      ? 'Payment / Billing Remarks *'
                      : requestType === 'leave'
                        ? 'Leave Reason / Notes *'
                        : requestType === 'overtime'
                          ? 'Overtime Work Accomplished / Justification *'
                          : 'Reason / Detailed Notes *'}
                </label>
                <textarea
                  rows={3}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={
                    requestType === 'purchase_request'
                      ? 'Why is this purchase needed and how will it support operations or hospital coverage?'
                      : requestType === 'payment_request'
                        ? 'Summarize what this supplier billing covers (e.g., booth setup, monthly utility, delivery fee)...'
                        : 'Write complete details so reviewers can approve without follow-up...'
                  }
                  className={`${INPUT_CLS} resize-none`}
                />
              </div>

              {/* Supporting Attachment Upload for Non-Reimbursement Forms */}
              {!isReceiptForm && (
                <div>
                  {requiresMedCert && (
                    <div className="mb-3 flex items-start gap-2.5 rounded-2xl border border-[#e8c6c6] bg-[#fbeaea] px-3.5 py-3 text-xs text-[#7c1d1d]">
                      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#b53636]" />
                      <div>
                        <p className="font-bold">Medical Certificate Required (2+ Day Sick Leave)</p>
                        <p className="mt-0.5">
                          Upload a clear photo or PDF of your doctor&apos;s medical certificate to
                          submit this Sick Leave application.
                        </p>
                      </div>
                    </div>
                  )}

                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragActive(true);
                    }}
                    onDragLeave={() => setDragActive(false)}
                    onDrop={handleFileDrop}
                    className={`rounded-2xl border-2 border-dashed p-4 transition ${
                      dragActive
                        ? 'border-[#163362] bg-[#ede6d8]'
                        : attachmentRequired && totalAttachmentCount === 0
                          ? 'border-[#d49a9a] bg-[#fbeaea]/50'
                          : 'border-[#c8bba4] bg-[#f4efe6]/70'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0d1c36]">
                        <Paperclip className="h-3.5 w-3.5 text-[#163362]" />
                        {requiresMedCert
                          ? 'Upload Medical Certificate * (JPG, PNG, PDF · Max 10 MB)'
                          : requiresSupplierInvoice
                            ? 'Upload Supplier Invoice / SOA / BIR 2303 * (JPG, PNG, PDF · Max 10 MB)'
                            : requestType === 'purchase_request'
                              ? 'Attach Vendor Quotations / Proposals (Recommended · JPG, PNG, PDF)'
                              : 'Attach Supporting Documents (Optional · JPG, PNG, PDF · Max 10 MB)'}
                      </span>
                      {attachmentRequired && (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            totalAttachmentCount > 0
                              ? 'bg-[#163362] text-[#f5efe4]'
                              : 'bg-[#fbeaea] text-[#b53636]'
                          }`}
                        >
                          {totalAttachmentCount > 0 ? (
                            <>
                              <CheckCircle2 className="h-3 w-3" />
                              {totalAttachmentCount} attached
                            </>
                          ) : (
                            <>
                              <AlertCircle className="h-3 w-3" />
                              Required
                            </>
                          )}
                        </span>
                      )}
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-gradient-to-b from-[#163362] to-[#071329] px-3.5 text-xs font-semibold text-[#f7f2e8]">
                        <Upload className="h-3.5 w-3.5" />
                        Browse Files
                        <input
                          type="file"
                          multiple
                          accept="image/*,application/pdf"
                          onChange={handleFileChange}
                          className="hidden"
                        />
                      </label>
                      <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border-[1.5px] border-[#163362] bg-[#fdfbf7] px-3.5 text-xs font-semibold text-[#0d1c36] hover:bg-[#ede6d8]">
                        <Camera className="h-3.5 w-3.5 text-[#163362]" />
                        Take Photo
                        <input
                          type="file"
                          accept="image/*"
                          capture="environment"
                          onChange={handleFileChange}
                          className="hidden"
                        />
                      </label>
                    </div>

                    {(existingAttachments.length > 0 || filePreviews.length > 0) && (
                      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {existingAttachments.map((att) => (
                          <div
                            key={att.id}
                            className="flex items-center gap-2.5 rounded-xl border border-[#163362]/25 bg-[#fdfbf7] p-2"
                          >
                            {att.mime_type.startsWith('image/') && att.signedUrl ? (
                              <img
                                src={att.signedUrl}
                                alt={att.file_name}
                                className="h-11 w-11 shrink-0 rounded-lg border border-[#dfd5c5] object-cover"
                              />
                            ) : (
                              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#dfd5c5] bg-[#f4efe6] text-[#163362]">
                                <FileText className="h-4 w-4" />
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-semibold text-[#0d1c36]">
                                {att.file_name}
                              </p>
                              <p className="text-[11px] text-[#163362]">
                                Saved · {(att.file_size / 1024).toFixed(0)} KB
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setExistingAttachments((prev) =>
                                  prev.filter((a) => a.id !== att.id)
                                );
                                setRemovedAttachments((prev) => [
                                  ...prev,
                                  { id: att.id, file_path: att.file_path },
                                ]);
                              }}
                              className="grid h-7 w-7 cursor-pointer place-items-center rounded-full text-[#757982] hover:bg-[#fbeaea] hover:text-[#b53636]"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </div>
                        ))}
                        {filePreviews.map(({ file, isImage, url }, idx) => (
                          <div
                            key={`${file.name}-${idx}`}
                            className="flex items-center gap-2.5 rounded-xl border border-[#dfd5c5] bg-[#fdfbf7] p-2"
                          >
                            {isImage && url ? (
                              <img
                                src={url}
                                alt={file.name}
                                className="h-11 w-11 shrink-0 rounded-lg border border-[#dfd5c5] object-cover"
                              />
                            ) : (
                              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#dfd5c5] bg-[#f4efe6] text-[#163362]">
                                <FileText className="h-4 w-4" />
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-semibold text-[#0d1c36]">
                                {file.name}
                              </p>
                              <p className="text-[11px] text-[#5c6370]">
                                {(file.size / 1024).toFixed(0)} KB
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                              className="grid h-7 w-7 cursor-pointer place-items-center rounded-full text-[#757982] hover:bg-[#fbeaea] hover:text-[#b53636]"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Employee Digital E-Signature */}
              <SignaturePad
                signerName={profile.full_name}
                initialSignature={profile.signature_data || profile.full_name}
                onChange={handleSignatureChange}
                compact
              />
            </div>
          </div>

          {/* Desktop Right Column: Live Executive Summary & Action Sidebar (Stripe / Ramp Architecture) */}
          <aside className="mq-summary-rail hidden shrink-0 flex-col border-l border-[#dfd5c5] bg-[#f4efe6] lg:flex lg:w-[348px] xl:w-[372px]">
            <div className="flex-1 space-y-5 overflow-y-auto p-5">
              {/* Live Hero Metric Card */}
              <div className="rounded-xl border border-[#dfd5c5] bg-[#fdfbf7] p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10.5px] font-semibold tracking-[0.09em] text-[#5c6370] uppercase">
                    {summaryModel.heroLabel}
                  </span>
                  {priority === 'urgent' && (
                    <span className="text-[10.5px] font-semibold text-rose-700">Urgent</span>
                  )}
                </div>
                <p className="mt-1.5 text-[28px] leading-tight font-bold tracking-[-0.025em] text-[#0d1c36]">
                  {summaryModel.heroValue}
                </p>
                {summaryModel.heroSub && (
                  <p className="mt-1 truncate text-xs text-[#646159]">{summaryModel.heroSub}</p>
                )}

                {summaryModel.rows.length > 0 && (
                  <dl className="mt-4 space-y-2 border-t border-[#dfd5c5] pt-3.5 text-xs">
                    {summaryModel.rows.map((row) => (
                      <div key={row.label} className="flex items-center justify-between gap-3">
                        <dt className="shrink-0 text-[#646159]">{row.label}</dt>
                        <dd
                          className={`truncate text-right font-semibold ${
                            row.accent === 'emerald'
                              ? 'text-emerald-700'
                              : row.accent === 'amber'
                                ? 'text-amber-800'
                                : row.accent === 'rose'
                                  ? 'text-rose-700'
                                  : 'text-[#0d1c36]'
                          }`}
                        >
                          {row.value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
              </div>

              {/* Dynamic Approval Routing Path */}
              <div className="space-y-2.5">
                <p className="text-[10.5px] font-semibold tracking-[0.09em] text-[#5c6370] uppercase">
                  Approval Routing
                </p>
                <ol className="space-y-2.5 text-xs">
                  <li className="flex items-start gap-2.5">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[#163362] bg-[#fdfbf7] font-mono text-[10px] font-bold text-[#163362]">
                      01
                    </span>
                    <div className="min-w-0">
                      <p className="font-semibold text-[#0d1c36]">{profile.full_name}</p>
                      <p className="truncate text-[11px] text-[#646159]">
                        {profile.employee_code} · {profile.department}
                      </p>
                    </div>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[#dfd5c5] bg-[#fdfbf7] font-mono text-[10px] font-semibold text-[#5c6370]">
                      02
                    </span>
                    <div className="min-w-0">
                      <p className="font-medium text-[#0d1c36]">{stage1Label}</p>
                      <p className="text-[11px] text-[#646159]">Stage 1 verification &amp; check</p>
                    </div>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[#dfd5c5] bg-[#fdfbf7] font-mono text-[10px] font-semibold text-[#5c6370]">
                      03
                    </span>
                    <div className="min-w-0">
                      <p className="font-medium text-[#0d1c36]">Boss Executive Sign-Off</p>
                      <p className="text-[11px] text-[#646159]">Final approval &amp; history lock</p>
                    </div>
                  </li>
                </ol>
              </div>

              {/* Submission Readiness Checklist */}
              <div className="space-y-2 border-t border-[#dfd5c5] pt-4">
                <p className="text-[10.5px] font-semibold tracking-[0.09em] text-[#5c6370] uppercase">
                  Submission Check
                </p>
                <div className="space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[#646159]">Subject / Title</span>
                    <span
                      className={`inline-flex items-center gap-1 font-medium ${
                        hasSubjectReady ? 'text-emerald-700' : 'text-[#8a8478]'
                      }`}
                    >
                      {hasSubjectReady ? <Check className="h-3.5 w-3.5" /> : null}
                      {hasSubjectReady ? 'Ready' : 'Required'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#646159]">
                      {attachmentRequired ? 'Supporting File' : 'Attachments'}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 font-medium ${
                        hasAttachmentsReady ? 'text-emerald-700' : 'text-amber-800'
                      }`}
                    >
                      {hasAttachmentsReady ? <Check className="h-3.5 w-3.5" /> : null}
                      {totalAttachmentCount > 0
                        ? `${totalAttachmentCount} attached`
                        : attachmentRequired
                          ? 'Required'
                          : 'Optional'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#646159]">Digital E-Signature</span>
                    <span
                      className={`inline-flex items-center gap-1 font-medium ${
                        hasSignatureReady ? 'text-emerald-700' : 'text-[#8a8478]'
                      }`}
                    >
                      {hasSignatureReady ? <Check className="h-3.5 w-3.5" /> : null}
                      {hasSignatureReady ? 'Signed' : 'Required'}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Pinned Sidebar Action Footer (Desktop) */}
            <div className="shrink-0 space-y-2.5 border-t border-[#dfd5c5] p-5">
              <button
                type="submit"
                disabled={submitting || savingDraft || deletingDraft}
                className="mq-cta-primary inline-flex h-10.5 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#0f2344] px-4 text-xs font-semibold text-[#f7f2e8] transition hover:brightness-110 disabled:opacity-55"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : isEditingRevision ? (
                  <RotateCcw className="h-3.5 w-3.5" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                {submitting
                  ? isEditingRevision
                    ? 'Resubmitting...'
                    : `Submitting ${formMeta.shortLabel}...`
                  : isEditingRevision
                    ? `Sign & Resubmit Rev #${(editingRequest?.revision_count ?? 0) + 1}`
                    : `Sign & Submit ${formMeta.shortLabel}`}
              </button>

              <div className={`grid gap-2 ${!isEditingRevision ? 'grid-cols-2' : 'grid-cols-1'}`}>
                {!isEditingRevision && (
                  <button
                    type="button"
                    disabled={submitting || savingDraft || deletingDraft}
                    onClick={handleSaveDraft}
                    className="inline-flex h-9.5 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-[#dfd5c5] bg-[#fdfbf7] px-3 text-xs font-semibold text-[#0d1c36] transition hover:border-[#163362] hover:bg-[#ede6d8] disabled:opacity-60"
                  >
                    {savingDraft ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    {savingDraft ? 'Saving...' : isEditingDraft ? 'Update Draft' : 'Save Draft'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex h-9.5 cursor-pointer items-center justify-center whitespace-nowrap rounded-xl border border-[#dfd5c5] bg-transparent px-3 text-xs font-medium text-[#5c6370] transition hover:border-[#163362] hover:text-[#0d1c36]"
                >
                  Cancel
                </button>
              </div>

              {isEditingDraft && (
                <button
                  type="button"
                  disabled={submitting || savingDraft || deletingDraft}
                  onClick={handleDeleteDraft}
                  className="inline-flex h-8.5 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-60"
                >
                  {deletingDraft ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" />
                  )}
                  Delete Draft
                </button>
              )}

              <p className="flex items-center justify-center gap-1.5 pt-0.5 text-[10.5px] text-[#646159]">
                <Lock className="h-3 w-3 opacity-75" />
                Encrypted live sync · {formMeta.routedTo}
              </p>
            </div>
          </aside>

          {/* Mobile & Tablet Sticky Footer (< lg) with Live Total Summary Strip */}
          <div className="shrink-0 space-y-2.5 border-t border-[#dfd5c5] bg-[#f4efe6] px-4 py-3 pb-[calc(14px+env(safe-area-inset-bottom))] sm:px-6 lg:hidden">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-[#646159]">{summaryModel.heroLabel}</span>
              <span className="font-mono text-sm font-bold text-[#0d1c36]">
                {summaryModel.heroValue}
              </span>
            </div>

            <button
              type="submit"
              disabled={submitting || savingDraft || deletingDraft}
              className="mq-cta-primary inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#0f2344] px-5 text-xs font-semibold text-[#f7f2e8] transition hover:brightness-110 disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : isEditingRevision ? (
                <RotateCcw className="h-3.5 w-3.5" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              {submitting
                ? isEditingRevision
                  ? 'Resubmitting...'
                  : `Submitting ${formMeta.shortLabel}...`
                : isEditingRevision
                  ? `Sign & Resubmit Rev #${(editingRequest?.revision_count ?? 0) + 1}`
                  : `Sign & Submit ${formMeta.shortLabel}`}
            </button>

            <div className={`grid gap-2 ${!isEditingRevision ? 'grid-cols-2' : 'grid-cols-1'}`}>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex h-9.5 cursor-pointer items-center justify-center whitespace-nowrap rounded-xl border border-[#dfd5c5] bg-[#fdfbf7] px-4 text-xs font-semibold text-[#5c6370] transition hover:border-[#163362] hover:text-[#0d1c36]"
              >
                Cancel
              </button>
              {!isEditingRevision && (
                <button
                  type="button"
                  disabled={submitting || savingDraft || deletingDraft}
                  onClick={handleSaveDraft}
                  className="inline-flex h-9.5 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-[#dfd5c5] bg-[#fdfbf7] px-4 text-xs font-semibold text-[#0d1c36] transition hover:bg-[#ede6d8] disabled:opacity-60"
                >
                  {savingDraft ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  {savingDraft ? 'Saving...' : isEditingDraft ? 'Update Draft' : 'Save Draft'}
                </button>
              )}
            </div>

            {isEditingDraft && (
              <button
                type="button"
                disabled={submitting || savingDraft || deletingDraft}
                onClick={handleDeleteDraft}
                className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-60"
              >
                {deletingDraft ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
                Delete Draft
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
