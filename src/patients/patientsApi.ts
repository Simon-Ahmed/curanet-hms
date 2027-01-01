import { supabase } from '../lib/supabase';
import type { LinkRequestRow, MatchCandidate, PatientMergeRow, PatientRecordM6 } from './types';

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
  return 'Patient registration request failed.';
}

export async function callPatientAdmin<T = Record<string, unknown>>(
  body: Record<string, unknown>,
  timeoutMs = 25000,
): Promise<T> {
  const invokeOnce = async (): Promise<T> => {
    const timer = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('Server request timed out. Please retry.')), timeoutMs),
    );
    const req = supabase.functions.invoke('patient-registration-admin', { body }).then(async ({ data, error }) => {
      if (error) {
        const msg = await extractError(error);
        const errObj = new Error(msg);
        (errObj as { name: string }).name = (error as { name?: string })?.name || 'Error';
        throw errObj;
      }
      return data as T;
    });
    return Promise.race([req, timer]);
  };

  try {
    return await invokeOnce();
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    const isTransient = err instanceof Error && (err.name === 'FunctionsFetchError' || /failed to send a request/i.test(msg));
    if (isTransient) {
      await new Promise((r) => setTimeout(r, 700));
      try {
        return await invokeOnce();
      } catch {
        throw new Error(
          'Could not reach the patient-registration-admin server function. Check your internet connection or redeploy the Edge Function in Supabase (patient-registration-admin).',
        );
      }
    }
    throw err;
  }
}

export interface PatientsWorkspaceData {
  patients: PatientRecordM6[];
  requests: LinkRequestRow[];
  merges: PatientMergeRow[];
}

export async function loadPatientsWorkspace(
  hospitalId: string,
  activeBranchId: string,
  query = '',
): Promise<PatientsWorkspaceData> {
  let ptQ = supabase
    .from('clinical_patients')
    .select('*')
    .eq('hospital_id', hospitalId)
    .order('created_at', { ascending: false })
    .limit(400);

  if (activeBranchId && activeBranchId !== 'all') {
    ptQ = ptQ.eq('branch_id', activeBranchId);
  }
  const trimmed = query.trim();
  if (trimmed) {
    const safe = trimmed.replace(/[,()]/g, '');
    ptQ = ptQ.or(`full_name.ilike.%${safe}%,mrn.ilike.%${safe}%,phone.ilike.%${safe}%,fayda_fin.ilike.%${safe}%`);
  }

  const [ptRes, reqRes, mergeRes] = await Promise.all([
    ptQ,
    supabase
      .from('link_requests')
      .select('id, hospital_id, patient_account_id, request_kind, submitted_details, status, staff_message, rejection_reason, reviewed_by_name, reviewed_at, created_at')
      .eq('hospital_id', hospitalId)
      .order('created_at', { ascending: false })
      .limit(150),
    supabase
      .from('patient_merges')
      .select('id, kept_mrn, merged_mrn, reason, merged_by_name, merged_at')
      .eq('hospital_id', hospitalId)
      .order('merged_at', { ascending: false })
      .limit(100),
  ]);

  if (ptRes.error) throw new Error(ptRes.error.message);

  return {
    patients: (ptRes.data ?? []) as PatientRecordM6[],
    requests: (reqRes.data ?? []) as LinkRequestRow[],
    merges: (mergeRes.data ?? []) as PatientMergeRow[],
  };
}

export async function lookupPatientByFaydaFin(
  hospitalId: string,
  faydaFin: string,
): Promise<import('./types').FinPortalLookupResult> {
  return callPatientAdmin<import('./types').FinPortalLookupResult>({
    action: 'lookup_by_fayda_fin',
    hospitalId,
    faydaFin: faydaFin.replace(/\D/g, '').slice(0, 12),
  });
}

export async function verifyAppRequest(hospitalId: string, requestId: string) {
  return callPatientAdmin<{ request: LinkRequestRow; candidates: MatchCandidate[] }>({
    action: 'verify_request',
    hospitalId,
    requestId,
  });
}

export async function approveNewPatientFromApp(hospitalId: string, requestId: string, verificationMethod: string) {
  return callPatientAdmin<{ patient: PatientRecordM6 }>({
    action: 'approve_new_from_request',
    hospitalId,
    requestId,
    verificationMethod,
  });
}

export async function linkExistingPatientAccount(
  hospitalId: string,
  requestId: string,
  patientId: string,
  verificationMethod: string,
) {
  return callPatientAdmin<{ linked: boolean; mrn: string }>({
    action: 'link_existing_account',
    hospitalId,
    requestId,
    patientId,
    verificationMethod,
  });
}

export async function sendRequestMoreInfo(hospitalId: string, requestId: string, message: string) {
  return callPatientAdmin({ action: 'request_more_info', hospitalId, requestId, message });
}

export async function rejectAppRequest(hospitalId: string, requestId: string, reason: string) {
  return callPatientAdmin({ action: 'reject_request', hospitalId, requestId, reason });
}

export async function unlinkPatientAccount(hospitalId: string, patientId: string, reason: string) {
  return callPatientAdmin({ action: 'unlink_account', hospitalId, patientId, reason });
}

export async function mergeDuplicatePatients(
  hospitalId: string,
  keptPatientId: string,
  mergedPatientId: string,
  reason: string,
) {
  return callPatientAdmin<{ merge: PatientMergeRow }>({
    action: 'merge_duplicates',
    hospitalId,
    keptPatientId,
    mergedPatientId,
    reason,
  });
}

export async function lookupPatientQrToken(hospitalId: string, qrCode: string) {
  return callPatientAdmin<{ patient: PatientRecordM6 }>({
    action: 'lookup_qr_token',
    hospitalId,
    qrCode,
  });
}

export async function logPatientCardPrint(hospitalId: string, patientId: string, printType: 'card' | 'wristband') {
  return callPatientAdmin<{ printCount: number }>({
    action: 'log_card_print',
    hospitalId,
    patientId,
    printType,
  });
}

export async function markPatientDeceased(hospitalId: string, patientId: string, reason: string) {
  return callPatientAdmin<{ patient: PatientRecordM6 }>({
    action: 'mark_deceased',
    hospitalId,
    patientId,
    reason,
  });
}

export async function deactivatePatientRecord(hospitalId: string, patientId: string, reason: string) {
  return callPatientAdmin<{ patient: PatientRecordM6 }>({
    action: 'deactivate_patient',
    hospitalId,
    patientId,
    reason,
  });
}

export async function updatePatientDetails(hospitalId: string, patientId: string, patch: Record<string, unknown>) {
  return callPatientAdmin<{ patient: PatientRecordM6 }>({
    action: 'update_patient',
    hospitalId,
    patientId,
    ...patch,
  });
}

export async function logPatientView(hospitalId: string, patientId: string) {
  return callPatientAdmin({ action: 'log_patient_view', hospitalId, patientId }).catch(() => undefined);
}

export async function sendActivationCode(hospitalId: string, patientId: string, phone?: string) {
  return callPatientAdmin<{ code: string; expiresAt: string; mrn: string; note: string }>({
    action: 'send_activation_code',
    hospitalId,
    patientId,
    phone,
  });
}

export async function proposePatientLink(hospitalId: string, patientId: string, faydaFin: string) {
  return callPatientAdmin<{ proposed: boolean }>({
    action: 'propose_patient_link',
    hospitalId,
    patientId,
    faydaFin,
  });
}

export async function applyProfileUpdateRequest(hospitalId: string, requestId: string) {
  return callPatientAdmin<{ applied: boolean; patient: PatientRecordM6 }>({
    action: 'apply_update_request',
    hospitalId,
    requestId,
  });
}

export async function sendPatientInvite(
  hospitalId: string,
  patientId: string,
  opts?: { email?: string; phone?: string; includeActivationCode?: boolean },
) {
  return callPatientAdmin<{ invite: import('./types').PatientInviteResult }>({
    action: 'send_patient_invite',
    hospitalId,
    patientId,
    email: opts?.email,
    phone: opts?.phone,
    includeActivationCode: opts?.includeActivationCode ?? true,
  });
}

export interface PatientMedicalSummary {
  locked: boolean;
  allergies: Array<{ id: string; substance: string; reaction: string; severity: string }>;
  vitals: Array<{
    id: string;
    bp_systolic?: number | null;
    bp_diastolic?: number | null;
    pulse_bpm?: number | null;
    temp_c?: number | null;
    spo2_pct?: number | null;
    recorded_at: string;
  }>;
  history: Array<{ id: string; entry_type: string; summary: string; provider_name: string; recorded_at: string }>;
  notes: Array<{ id: string; content: string; signed_by_name: string; signed_at: string }>;
}

/** Called ONLY when role is authorized for clinical access; database RLS enforces this too! */
export async function loadPatientMedicalSummary(
  hospitalId: string,
  patientId: string,
): Promise<PatientMedicalSummary> {
  const [alRes, vitRes, histRes, noteRes] = await Promise.all([
    supabase
      .from('patient_allergies')
      .select('id, substance, reaction, severity')
      .eq('hospital_id', hospitalId)
      .eq('patient_id', patientId)
      .eq('status', 'active')
      .order('recorded_at', { ascending: false })
      .limit(10),
    supabase
      .from('clinical_vitals')
      .select('id, bp_systolic, bp_diastolic, pulse_bpm, temp_c, spo2_pct, recorded_at')
      .eq('hospital_id', hospitalId)
      .eq('patient_id', patientId)
      .order('recorded_at', { ascending: false })
      .limit(3),
    supabase
      .from('patient_history_entries')
      .select('id, entry_type, summary, provider_name, recorded_at')
      .eq('hospital_id', hospitalId)
      .eq('patient_id', patientId)
      .order('recorded_at', { ascending: false })
      .limit(8),
    supabase
      .from('nursing_notes')
      .select('id, content, signed_by_name, signed_at')
      .eq('hospital_id', hospitalId)
      .eq('patient_id', patientId)
      .order('signed_at', { ascending: false })
      .limit(5),
  ]);

  const denied = [alRes.error, vitRes.error, histRes.error, noteRes.error].some(
    (e) => e && /permission|rls|denied|policy/i.test(e.message),
  );
  if (denied) {
    return { locked: true, allergies: [], vitals: [], history: [], notes: [] };
  }

  return {
    locked: false,
    allergies: (alRes.data ?? []) as PatientMedicalSummary['allergies'],
    vitals: (vitRes.data ?? []) as PatientMedicalSummary['vitals'],
    history: (histRes.data ?? []) as PatientMedicalSummary['history'],
    notes: (noteRes.data ?? []) as PatientMedicalSummary['notes'],
  };
}

export interface ExternalRecordsResponse {
  locked: boolean;
  requests: Array<{
    id: string;
    status: 'pending' | 'approved' | 'denied' | 'revoked' | 'expired';
    reason: string;
    duration_hours: number | null;
    requested_at: string;
    expires_at: string | null;
  }>;
  sharedRecords: Array<{
    shareId: string;
    sourceHospitalName: string;
    expiresAt: string | null;
    allergies: PatientMedicalSummary['allergies'];
    vitals: PatientMedicalSummary['vitals'];
    history: PatientMedicalSummary['history'];
    notes: PatientMedicalSummary['notes'];
  }>;
}

export async function getExternalRecords(hospitalId: string, patientId: string) {
  return callPatientAdmin<ExternalRecordsResponse>({
    action: 'get_external_records',
    hospitalId,
    patientId,
  });
}

export async function requestExternalRecords(
  hospitalId: string,
  patientId: string,
  reason: string,
  durationHours: 24 | 168 | 720 | null,
) {
  return callPatientAdmin({
    action: 'request_external_records',
    hospitalId,
    patientId,
    reason,
    durationHours,
  });
}


