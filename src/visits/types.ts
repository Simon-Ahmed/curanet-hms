export type VisitStatus =
  | 'registered'
  | 'waiting_payment'
  | 'triage'
  | 'waiting_doctor'
  | 'in_consultation'
  | 'waiting_test'
  | 'sample_rejected'
  | 'results_ready'
  | 'pharmacy'
  | 'admitted'
  | 'referred_external'
  | 'completed'
  | 'left_early'
  | 'cancelled';

export type VisitEntryRoute = 'walk_in' | 'returning' | 'app_booking' | 'emergency';
export type PaymentTiming = 'pay_before_service' | 'pay_after_service' | 'pay_at_exit';

export interface ClinicalVisitRow {
  id: string;
  hospital_id: string;
  branch_code: string;
  visit_number: string;
  patient_id: string;
  appointment_id: string | null;
  entry_route: VisitEntryRoute;
  is_emergency: boolean;
  status: VisitStatus;
  pending_fee_stage: string | null;
  pending_order_batch_id: string | null;
  pending_invoice_id: string | null;
  next_status_after_payment: string | null;
  deferred_balance_etb: number;
  card_fee_status: 'pending' | 'paid' | 'not_needed_valid' | 'exempt' | 'deferred';
  department_id: string | null;
  department_name: string;
  assigned_doctor_id: string | null;
  assigned_doctor_name: string;
  urgency: 'red' | 'orange' | 'yellow' | 'green' | 'routine';
  chief_complaint: string;
  clinical_summary: string;
  diagnosis: string;
  payer_type_snapshot: string;
  payer_number_snapshot: string;
  exemption_category: string;
  has_early_results: boolean;
  has_critical_result: boolean;
  refund_status: 'none' | 'requested' | 'approved' | 'refunded';
  outcome: string | null;
  outcome_notes: string;
  cancel_reason: string;
  hospital_name_snapshot: string;
  logo_url_snapshot: string;
  created_by_name: string;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
  patient?: {
    id: string;
    mrn: string;
    full_name: string;
    sex: string;
    age_years: number;
    phone: string;
    payer_type: string;
    card_expires_at?: string | null;
  } | null;
}

export interface VisitEventRow {
  id: string;
  visit_id: string;
  from_status: string | null;
  to_status: string;
  event_type: string;
  department_name: string;
  actor_name: string;
  actor_role: string;
  notes: string;
  created_at: string;
}

export interface OrderBatchRow {
  id: string;
  visit_id: string;
  batch_number: number;
  is_repeat: boolean;
  repeat_reason: string;
  payment_status: string;
  invoice_id: string | null;
  status: string;
  total_etb: number;
  ordered_by_doctor: string;
  created_at: string;
}

export interface VisitLabOrderRow {
  id: string;
  order_batch_id?: string | null;
  test_name: string;
  specimen_type: string;
  barcode: string;
  priority: string;
  status: string;
  payment_status?: string;
  result_text: string | null;
  result_flag: string | null;
  verified_by_name: string | null;
  verified_at: string | null;
  released_by_name?: string | null;
  released_at?: string | null;
  created_at: string;
}

export interface VisitImagingOrderRow {
  id: string;
  order_batch_id?: string | null;
  modality: string;
  study_name: string;
  priority: string;
  is_critical: boolean;
  status: string;
  payment_status: string;
  report_text: string;
  impression: string;
  verified_by_name: string | null;
  verified_at: string | null;
  released_by_name?: string | null;
  released_at?: string | null;
  created_at: string;
}

export interface VisitDetailPayload {
  visit: ClinicalVisitRow;
  patient: Record<string, unknown> | null;
  events: VisitEventRow[];
  batches: OrderBatchRow[];
  invoices: Array<Record<string, unknown>>;
  labOrders: VisitLabOrderRow[];
  imagingOrders: VisitImagingOrderRow[];
  vitals: Array<Record<string, unknown>>;
  triageAssessments: Array<Record<string, unknown>>;
  referrals: Array<Record<string, unknown>>;
  allergies: Array<Record<string, unknown>>;
  clinicalLocked: boolean;
}

export type VisitQueueTab =
  | 'active'
  | 'cashier'
  | 'triage'
  | 'doctor'
  | 'waiting_test'
  | 'exceptions'
  | 'completed';

/** Semantic status colours — NEVER overridden by hospital brand colour. */
export const VISIT_STATUS_META: Record<VisitStatus, { label: string; color: string; bg: string; border: string }> = {
  registered: { label: 'Registered', color: '#475569', bg: '#F1F5F9', border: '#CBD5E1' },
  waiting_payment: { label: 'Waiting payment', color: '#C2410C', bg: '#FFF7ED', border: '#FED7AA' },
  triage: { label: 'Triage', color: '#1D4ED8', bg: '#EFF6FF', border: '#BFDBFE' },
  waiting_doctor: { label: 'Waiting doctor', color: '#1D4ED8', bg: '#EFF6FF', border: '#BFDBFE' },
  in_consultation: { label: 'In consultation', color: '#582BE8', bg: '#EEECFE', border: '#DDD6FE' },
  waiting_test: { label: 'Waiting test', color: '#C2410C', bg: '#FFF7ED', border: '#FED7AA' },
  sample_rejected: { label: 'Sample rejected', color: '#DC2626', bg: '#FEF2F2', border: '#FECACA' },
  results_ready: { label: 'Results ready', color: '#15803D', bg: '#F0FDF4', border: '#BBF7D0' },
  pharmacy: { label: 'Pharmacy', color: '#1D4ED8', bg: '#EFF6FF', border: '#BFDBFE' },
  admitted: { label: 'Admitted', color: '#582BE8', bg: '#EEECFE', border: '#DDD6FE' },
  referred_external: { label: 'Referred out', color: '#475569', bg: '#F1F5F9', border: '#CBD5E1' },
  completed: { label: 'Completed', color: '#15803D', bg: '#F0FDF4', border: '#BBF7D0' },
  left_early: { label: 'Left early', color: '#64748B', bg: '#F1F5F9', border: '#CBD5E1' },
  cancelled: { label: 'Cancelled', color: '#DC2626', bg: '#FEF2F2', border: '#FECACA' },
};

export const FEE_STAGE_LABELS: Record<string, string> = {
  card: 'Card fee',
  card_renewal: 'Card renewal fee',
  consultation: 'Consultation fee',
  lab: 'Lab fee',
  imaging: 'Imaging fee',
  diagnostics: 'Diagnostic test batch',
  pharmacy: 'Medicine fee',
};

/** Social health insurance terminology (replaces legacy NHIF everywhere). */
export const VISIT_PAYER_LABELS: Record<string, string> = {
  self: 'Self pay',
  community: 'Community-based (CBHI)',
  social: 'Social health insurance',
  private: 'Private insurance',
  company: 'Company / Employer',
};

export const EXEMPTION_LABELS: Array<{ id: string; label: string }> = [
  { id: '', label: 'None (standard fee)' },
  { id: 'under_5', label: 'Under-5 child (exempt)' },
  { id: 'maternal_free', label: 'Maternal / ANC (exempt)' },
  { id: 'tb_hiv', label: 'TB / HIV program (exempt)' },
  { id: 'indigent', label: 'Fee waiver / indigent' },
  { id: 'staff', label: 'Hospital staff' },
];
