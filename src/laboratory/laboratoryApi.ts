import { supabase } from '../lib/supabase';
import type {
  CriticalNotificationRecord,
  LabChargeRow,
  LabOrderM10,
  LabResultRecord,
  LabTestRecord,
  QualityCheckRecord,
  ReagentBatchRecord,
  ResultVersionRecord,
  SampleRecord,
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
  return 'Laboratory request failed.';
}

export async function callLaboratoryAdmin<T = Record<string, unknown>>(
  body: Record<string, unknown>,
  timeoutMs = 20000,
): Promise<T> {
  const invokeOnce = async (): Promise<T> => {
    const timer = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('Server request timed out. Please retry.')), timeoutMs),
    );
    const req = supabase.functions.invoke('laboratory-admin', { body }).then(async ({ data, error }) => {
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
    const transient = err instanceof Error && (err.name === 'FunctionsFetchError' || /failed to send a request/i.test(msg));
    if (transient) {
      await new Promise((r) => setTimeout(r, 700));
      try {
        return await invokeOnce();
      } catch {
        throw new Error(
          'Could not reach the laboratory-admin server function. Ensure the Module 10 SQL migration and Edge Function are deployed in Supabase.',
        );
      }
    }
    throw err;
  }
}

export interface LabWorkspaceData {
  orders: LabOrderM10[];
  samples: SampleRecord[];
  results: LabResultRecord[];
  versions: ResultVersionRecord[];
  criticals: CriticalNotificationRecord[];
  tests: LabTestRecord[];
  qcChecks: QualityCheckRecord[];
  reagents: ReagentBatchRecord[];
  patients: Array<{ id: string; mrn: string; full_name: string; age_years: number; sex: string }>;
  allergiesByPatient: Record<string, string[]>;
  servicePrices: Array<{ service_code: string; service_name: string; amount_etb: number; effective_from: string }>;
  singlePersonPolicyEnabled: boolean;
  counsellingRequired: boolean;
}

export async function loadLaboratoryWorkspace(
  hospitalId: string,
  activeBranchId: string,
): Promise<LabWorkspaceData> {
  let ordQ = supabase
    .from('lab_orders')
    .select('*, patient:clinical_patients(id, mrn, full_name, age_years, sex)')
    .eq('hospital_id', hospitalId)
    .order('created_at', { ascending: false })
    .limit(300);

  if (activeBranchId && activeBranchId !== 'all') {
    ordQ = ordQ.eq('branch_id', activeBranchId);
  }

  const [ordRes, samRes, resRes, verRes, critRes, testRes, qcRes, rgtRes, ptRes, alRes, priceRes, setRes] =
    await Promise.all([
      ordQ,
      supabase.from('samples').select('*').eq('hospital_id', hospitalId).order('created_at', { ascending: false }).limit(300),
      supabase.from('lab_results').select('*').eq('hospital_id', hospitalId).order('updated_at', { ascending: false }).limit(300),
      supabase.from('result_versions').select('*').eq('hospital_id', hospitalId).order('version_number', { ascending: false }).limit(400),
      supabase.from('critical_notifications').select('*').eq('hospital_id', hospitalId).order('created_at', { ascending: false }).limit(150),
      supabase.from('lab_tests').select('*').eq('hospital_id', hospitalId).order('test_name', { ascending: true }),
      supabase.from('quality_checks').select('*').eq('hospital_id', hospitalId).order('checked_at', { ascending: false }).limit(150),
      supabase.from('reagent_batches').select('*').eq('hospital_id', hospitalId).order('expiry_date', { ascending: true }).limit(200),
      supabase.from('clinical_patients').select('id, mrn, full_name, age_years, sex').eq('hospital_id', hospitalId).order('full_name', { ascending: true }).limit(250),
      supabase.from('patient_allergies').select('patient_id, substance, severity').eq('hospital_id', hospitalId).eq('status', 'active'),
      supabase.from('service_prices').select('service_code, service_name, amount_etb, effective_from').eq('hospital_id', hospitalId).order('effective_from', { ascending: false }),
      supabase.from('hospital_settings').select('lab_single_person_policy, lab_sensitive_counselling_required').eq('hospital_id', hospitalId).maybeSingle(),
    ]);

  if (ordRes.error) throw new Error(ordRes.error.message);

  const allergiesByPatient: Record<string, string[]> = {};
  if (!alRes.error && Array.isArray(alRes.data)) {
    for (const a of alRes.data as Array<{ patient_id: string; substance: string; severity: string }>) {
      if (!allergiesByPatient[a.patient_id]) allergiesByPatient[a.patient_id] = [];
      allergiesByPatient[a.patient_id].push(`${a.substance} (${a.severity})`);
    }
  }

  return {
    orders: (ordRes.data ?? []) as LabOrderM10[],
    samples: (samRes.error ? [] : samRes.data ?? []) as SampleRecord[],
    results: (resRes.error ? [] : resRes.data ?? []) as LabResultRecord[],
    versions: (verRes.error ? [] : verRes.data ?? []) as ResultVersionRecord[],
    criticals: (critRes.error ? [] : critRes.data ?? []) as CriticalNotificationRecord[],
    tests: (testRes.error ? [] : testRes.data ?? []) as LabTestRecord[],
    qcChecks: (qcRes.error ? [] : qcRes.data ?? []) as QualityCheckRecord[],
    reagents: (rgtRes.error ? [] : rgtRes.data ?? []) as ReagentBatchRecord[],
    patients: (ptRes.error ? [] : ptRes.data ?? []) as LabWorkspaceData['patients'],
    allergiesByPatient,
    servicePrices: (priceRes.error ? [] : priceRes.data ?? []) as LabWorkspaceData['servicePrices'],
    singlePersonPolicyEnabled: Boolean((setRes.data as { lab_single_person_policy?: boolean } | null)?.lab_single_person_policy),
    counsellingRequired: (setRes.data as { lab_sensitive_counselling_required?: boolean } | null)?.lab_sensitive_counselling_required !== false,
  };
}

export async function loadLabCharges(hospitalId: string): Promise<LabChargeRow[]> {
  const res = await callLaboratoryAdmin<{ charges: LabChargeRow[] }>({
    action: 'list_charges',
    hospitalId,
  });
  return res.charges ?? [];
}

export async function loadLiveLabCounts(hospitalId: string, activeBranchId: string): Promise<{
  totalOrders: number;
  pendingOrders: number;
  openCriticals: number;
}> {
  let ordQ = supabase.from('lab_orders').select('status').eq('hospital_id', hospitalId);
  if (activeBranchId && activeBranchId !== 'all') {
    ordQ = ordQ.eq('branch_id', activeBranchId);
  }
  const [ordRes, critRes] = await Promise.all([
    ordQ,
    supabase
      .from('critical_notifications')
      .select('id', { count: 'exact', head: true })
      .eq('hospital_id', hospitalId)
      .in('status', ['open', 'escalated']),
  ]);

  const rows = (ordRes.error ? [] : ordRes.data ?? []) as Array<{ status: string }>;
  const pendingOrders = rows.filter(
    (r) => !['verified', 'released', 'rejected', 'referred_out'].includes(r.status),
  ).length;
  return {
    totalOrders: rows.length,
    pendingOrders,
    openCriticals: critRes.error ? 0 : (critRes.count ?? 0),
  };
}

export async function escalateDueCriticals(hospitalId: string): Promise<void> {
  try {
    await supabase.rpc('escalate_due_critical_labs', { p_hospital_id: hospitalId });
  } catch {
    // Gracefully ignore until Module 10 SQL migration is applied
  }
}
