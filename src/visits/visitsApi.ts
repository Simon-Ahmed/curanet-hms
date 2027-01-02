import { supabase } from '../lib/supabase';
import type { ClinicalVisitRow, VisitDetailPayload } from './types';

async function extractError(err: unknown): Promise<string> {
  if (err && typeof err === 'object') {
    const ctx = (err as { context?: Response }).context;
    if (ctx && typeof ctx.json === 'function') {
      try {
        const body = (await ctx.json()) as { error?: { message?: string } };
        if (body?.error?.message) return body.error.message;
      } catch {
        // ignore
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

export async function loadHospitalVisits(
  hospitalId: string,
  branchCode = 'all',
): Promise<ClinicalVisitRow[]> {
  let q = supabase
    .from('clinical_visits')
    .select('*, patient:clinical_patients(id, mrn, full_name, sex, age_years, phone, payer_type, card_expires_at)')
    .eq('hospital_id', hospitalId)
    .order('created_at', { ascending: false })
    .limit(250);

  if (branchCode && branchCode !== 'all') {
    q = q.eq('branch_code', branchCode);
  }

  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []) as ClinicalVisitRow[];
}

export async function fetchVisitDetail(hospitalId: string, visitId: string): Promise<VisitDetailPayload> {
  return callVisitFlowAdmin<VisitDetailPayload>({
    action: 'get_visit_detail',
    hospitalId,
    visitId,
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
  chiefComplaint?: string;
}): Promise<{ visit: ClinicalVisitRow; alreadyCheckedIn?: boolean }> {
  return callVisitFlowAdmin<{ visit: ClinicalVisitRow; alreadyCheckedIn?: boolean }>({
    action: 'start_visit',
    ...params,
  });
}

export async function clearVisitPayment(hospitalId: string, visitId: string, paymentMethod: string) {
  return callVisitFlowAdmin<{ visit: ClinicalVisitRow }>({
    action: 'record_payment_cleared',
    hospitalId,
    visitId,
    paymentMethod,
  });
}

export async function completeVisitTriage(params: {
  hospitalId: string;
  visitId: string;
  departmentId?: string | null;
  departmentName: string;
  urgency: string;
  chiefComplaint: string;
  notes?: string;
  tempC?: string;
  bpSystolic?: string;
  bpDiastolic?: string;
  pulseBpm?: string;
  respRate?: string;
  spo2Pct?: string;
  weightKg?: string;
  painScore?: string;
}) {
  return callVisitFlowAdmin<{ visit: ClinicalVisitRow }>({
    action: 'complete_triage',
    ...params,
  });
}

export async function startVisitConsultation(hospitalId: string, visitId: string) {
  return callVisitFlowAdmin<{ visit: ClinicalVisitRow }>({
    action: 'start_consultation',
    hospitalId,
    visitId,
  });
}

export async function saveDoctorAssessment(
  hospitalId: string,
  visitId: string,
  diagnosis: string,
  clinicalSummary: string,
) {
  return callVisitFlowAdmin<{ visit: ClinicalVisitRow }>({
    action: 'doctor_save_assessment',
    hospitalId,
    visitId,
    diagnosis,
    clinicalSummary,
  });
}

export async function orderDiagnosticBatch(params: {
  hospitalId: string;
  visitId: string;
  priority: 'Routine' | 'Urgent' | 'STAT';
  isRepeat: boolean;
  repeatReason?: string;
  labTests: Array<{ testName: string; specimenType: string; serviceCode: string }>;
  imagingTests: Array<{ modality: string; studyName: string; serviceCode: string; indication?: string }>;
}) {
  return callVisitFlowAdmin<{ visit: ClinicalVisitRow }>({
    action: 'doctor_order_batch',
    ...params,
  });
}

export async function rejectSampleForVisit(hospitalId: string, visitId: string, labOrderId: string, reason: string) {
  return callVisitFlowAdmin<{ visit: ClinicalVisitRow }>({
    action: 'mark_sample_rejected',
    hospitalId,
    visitId,
    labOrderId,
    reason,
  });
}

export async function recollectSampleForVisit(hospitalId: string, visitId: string, labOrderId: string) {
  return callVisitFlowAdmin<{ visit: ClinicalVisitRow }>({
    action: 'recollect_rejected_sample',
    hospitalId,
    visitId,
    labOrderId,
  });
}

export async function finalizeVisitOutcome(params: {
  hospitalId: string;
  visitId: string;
  outcome: 'no_test_no_meds' | 'no_meds' | 'admitted' | 'referred_internal' | 'referred_external' | 'follow_up';
  notes?: string;
  targetWard?: string;
  toDepartmentId?: string | null;
  toDepartmentName?: string;
  destinationHospital?: string;
  urgency?: string;
  followUpDate?: string;
  followUpTime?: string;
}) {
  return callVisitFlowAdmin<{ visit: ClinicalVisitRow }>({
    action: 'doctor_finalize_outcome',
    ...params,
  });
}

export async function markVisitLeftEarlyOrCancel(params: {
  hospitalId: string;
  visitId: string;
  kind: 'left_early' | 'cancel';
  reason: string;
  requestRefund: boolean;
}) {
  return callVisitFlowAdmin<{ visit: ClinicalVisitRow; refundRequestId?: string | null; totalPaid?: number }>({
    action: params.kind === 'left_early' ? 'mark_left_early' : 'cancel_visit',
    hospitalId: params.hospitalId,
    visitId: params.visitId,
    reason: params.reason,
    requestRefund: params.requestRefund,
  });
}
