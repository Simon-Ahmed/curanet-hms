import { supabase } from '../lib/supabase';
import type {
  AlertLimits,
  CashierInvoiceRow,
  ConsultationNoteRow,
  DoctorQueueRow,
  OnDutyDoctor,
  ReceptionVisitRow,
  TriageQueueRow,
  VisitDetailPayload,
  VisitDiagnosisRow,
} from './types';

async function extractError(err: unknown): Promise<string> {
  if (err && typeof err === 'object') {
    const ctx = (err as { context?: Response }).context;
    if (ctx && typeof ctx.json === 'function') {
      try {
        const body = (await ctx.json()) as { error?: { message?: string } };
        if (body?.error?.message) return body.error.message;
      } catch {
        // ignore JSON parse errors
      }
    }
    if ('message' in err && typeof (err as { message: unknown }).message === 'string') {
      return (err as { message: string }).message;
    }
  }
  return 'Visit flow request failed.';
}

export async function callVisitFlowAdmin<T = Record<string, unknown>>(
  body: Record<string, unknown>,
): Promise<T> {
  const { data, error } = await supabase.functions.invoke('visit-flow-admin', { body });
  if (error) throw new Error(await extractError(error));
  return data as T;
}

// ── Reception ──
export async function listReceptionVisits(hospitalId: string, branchCode = 'all') {
  return callVisitFlowAdmin<{ visits: ReceptionVisitRow[]; cardValidityDays: number }>({
    action: 'list_reception_visits',
    hospitalId,
    branchCode,
  });
}

export async function startOutpatientVisit(params: {
  hospitalId: string;
  branchCode?: string;
  patientId: string;
  appointmentId?: string | null;
  entryRoute: 'walk_in' | 'returning' | 'app_booking' | 'emergency';
  isEmergency?: boolean;
  exemptionCategory?: string;
}) {
  return callVisitFlowAdmin<{ visit: ReceptionVisitRow; sentMessage?: string; alreadyCheckedIn?: boolean }>({
    action: 'start_visit',
    ...params,
  });
}

export async function logPatientCardPrint(hospitalId: string, visitId: string) {
  return callVisitFlowAdmin<{ printCount: number }>({
    action: 'print_card_log',
    hospitalId,
    visitId,
  });
}

// ── Cashier ──
export async function listCashierQueue(hospitalId: string, branchCode = 'all') {
  return callVisitFlowAdmin<{
    invoices: CashierInvoiceRow[];
    enabledPaymentMethods: Array<{ id: string; label?: string; enabled: boolean }>;
  }>({
    action: 'list_cashier_queue',
    hospitalId,
    branchCode,
  });
}

export async function clearVisitPayment(params: {
  hospitalId: string;
  visitId: string;
  invoiceId?: string;
  paymentMethod: string;
  referenceNumber?: string;
  expectedVersion?: number;
}) {
  return callVisitFlowAdmin<{ visit: { id: string; status: string; version: number }; invoice: CashierInvoiceRow }>({
    action: 'record_payment_cleared',
    ...params,
  });
}

// ── Triage ──
export async function listTriageQueue(hospitalId: string, branchCode = 'all') {
  return callVisitFlowAdmin<{
    queue: TriageQueueRow[];
    waitingForDoctor: TriageQueueRow[];
    doneToday: Array<{ id: string; visit_id: string | null; urgency: string; chief_complaint: string; recorded_by_name: string; recorded_at: string; patient?: { mrn: string; full_name: string; age_years: number; sex: string } | null }>;
    alertLimits: AlertLimits;
  }>({
    action: 'list_triage_queue',
    hospitalId,
    branchCode,
  });
}

export async function listOnDutyDoctors(hospitalId: string, departmentId?: string | null, departmentName?: string | null) {
  return callVisitFlowAdmin<{ doctors: OnDutyDoctor[] }>({
    action: 'list_on_duty_doctors',
    hospitalId,
    departmentId,
    departmentName,
  });
}

export async function recallTriagePatient(hospitalId: string, visitId: string) {
  return callVisitFlowAdmin<{ recallCount: number }>({
    action: 'recall_triage',
    hospitalId,
    visitId,
  });
}

export async function saveTriageDraft(hospitalId: string, visitId: string, draft: Record<string, string>) {
  return callVisitFlowAdmin<{ saved: boolean }>({
    action: 'save_triage_draft',
    hospitalId,
    visitId,
    draft,
  });
}

export async function completeVisitTriage(params: {
  hospitalId: string;
  visitId: string;
  departmentId?: string | null;
  departmentName: string;
  assignedDoctorId?: string | null;
  doctorChangeReason?: string;
  urgency: 'red' | 'orange' | 'yellow' | 'green';
  chiefComplaint: string;
  duration?: string;
  pregnancyStatus?: string;
  allergiesText?: string;
  currentMeds?: string;
  notes?: string;
  tempC?: string;
  bpSystolic?: string;
  bpDiastolic?: string;
  pulseBpm?: string;
  respRate?: string;
  spo2Pct?: string;
  weightKg?: string;
  heightCm?: string;
  painScore?: string;
  sendToEmergency?: boolean;
  expectedVersion?: number;
}) {
  return callVisitFlowAdmin<{ visit: TriageQueueRow; alertWarnings: string[]; bmi: number | null }>({
    action: 'complete_triage',
    ...params,
  });
}

export async function reassignWaitingDoctor(params: {
  hospitalId: string;
  visitId: string;
  newDoctorId: string;
  reason: string;
}) {
  return callVisitFlowAdmin<{ visit: TriageQueueRow }>({
    action: 'reassign_doctor',
    ...params,
  });
}

// ── Doctor ──
export async function listDoctorQueue(hospitalId: string) {
  return callVisitFlowAdmin<{
    waiting: DoctorQueueRow[];
    inConsultation: DoctorQueueRow[];
    completedToday: DoctorQueueRow[];
    duty: { duty_status: 'on_duty' | 'off_duty'; room_number: string; department_id: string; licence_number?: string | null; licence_expiry_date?: string | null };
  }>({
    action: 'list_doctor_queue',
    hospitalId,
  });
}

export async function setMyDutyStatus(hospitalId: string, dutyStatus: 'on_duty' | 'off_duty', roomNumber?: string) {
  return callVisitFlowAdmin<{ staff: { duty_status: string; room_number: string } }>({
    action: 'set_my_duty_status',
    hospitalId,
    dutyStatus,
    roomNumber,
  });
}

export async function fetchVisitDetail(hospitalId: string, visitId: string): Promise<VisitDetailPayload> {
  return callVisitFlowAdmin<VisitDetailPayload>({
    action: 'get_visit_detail',
    hospitalId,
    visitId,
  });
}

export async function callDoctorPatient(hospitalId: string, visitId: string, expectedVersion?: number) {
  return callVisitFlowAdmin<{ visit: DoctorQueueRow }>({
    action: 'call_patient',
    hospitalId,
    visitId,
    expectedVersion,
  });
}

export async function recallDoctorPatient(hospitalId: string, visitId: string, returnToQueue = false, expectedVersion?: number) {
  return callVisitFlowAdmin<{ visit: DoctorQueueRow }>({
    action: 'recall_patient',
    hospitalId,
    visitId,
    returnToQueue,
    expectedVersion,
  });
}

export async function saveDoctorDraftNote(params: {
  hospitalId: string;
  visitId: string;
  historyText: string;
  examText: string;
  assessmentText: string;
  planText: string;
  adviceText: string;
  followUpDate?: string;
}) {
  return callVisitFlowAdmin<{ draftNote: ConsultationNoteRow }>({
    action: 'save_note_draft',
    ...params,
  });
}

export async function addVisitDiagnosis(params: {
  hospitalId: string;
  visitId: string;
  diagnosisName: string;
  icdCode?: string;
  certainty: 'suspected' | 'probable' | 'confirmed';
  isPrimary?: boolean;
  notes?: string;
}) {
  return callVisitFlowAdmin<{ diagnosis: VisitDiagnosisRow }>({
    action: 'add_diagnosis',
    ...params,
  });
}

export async function signAndFinishVisit(params: {
  hospitalId: string;
  visitId: string;
  historyText: string;
  examText: string;
  assessmentText: string;
  planText: string;
  adviceText: string;
  followUpDate?: string;
  expectedVersion?: number;
}) {
  return callVisitFlowAdmin<{ visit: DoctorQueueRow; signedNote: ConsultationNoteRow }>({
    action: 'sign_and_finish',
    ...params,
  });
}
