import { supabase } from '../lib/supabase';
import type { WorkingHoursMap } from './impactEngine';

export interface HospitalSettingsRow {
  hospital_id: string;
  hospital_name: string;
  logo_url: string;
  brand_color: string;
  working_hours: WorkingHoursMap;
  payment_methods: Array<{ id: string; label: string; enabled: boolean }>;
  mrn_format: string;
  mrn_next_seq: number;
  staff_id_format: string;
  staff_next_seq: number;
  version: number;
  updated_by_name: string | null;
  updated_at: string;
}

export interface HospitalBranchRow {
  id: string;
  hospital_id: string;
  code: string;
  name: string;
  address: string;
  phone: string;
  is_main: boolean;
  is_active: boolean;
  deactivate_reason: string | null;
}

export interface HospitalDepartmentRow {
  id: string;
  hospital_id: string;
  name: string;
  branch_code: string;
  head_staff_id: string | null;
  head_name: string | null;
  description?: string;
  consultation_service_code?: string | null;
  department_kind?: 'medical' | 'support' | 'admin';
  is_active: boolean;
}

export interface ApprovalRequestRow {
  id: string;
  department_id: string | null;
  department_name: string;
  title: string;
  status: string;
  reviewer_staff_id: string | null;
  reviewer_name: string;
  reviewer_status: string;
}

export interface HolidayRow {
  id: string;
  holiday_date: string;
  name: string;
  blocks_routine: boolean;
  emergency_open: boolean;
  reason: string;
}

export interface ServicePriceRow {
  id: string;
  service_code: string;
  service_name: string;
  category: string;
  amount_etb: number;
  effective_from: string;
  reason: string;
  created_by_name: string | null;
  created_at: string;
}

export interface BillingInvoiceRow {
  id: string;
  invoice_number: string;
  patient_name: string;
  appointment_id: string | null;
  service_code: string;
  service_name: string;
  amount_etb: number;
  service_date: string;
  status: string;
}

export interface LabCriticalRuleRow {
  id: string;
  test_name: string;
  unit: string;
  low_critical: number | null;
  high_critical: number | null;
  updated_by_name: string | null;
  updated_at: string;
}

export interface HospitalTemplateRow {
  id: string;
  template_key: 'receipt' | 'discharge_summary' | 'sms_reminder' | 'email_notice' | 'staff_id_card';
  title: string;
  body: string;
  version: number;
  updated_by_name: string | null;
  updated_at: string;
}

export interface SettingsHistoryRow {
  id: string;
  version: number;
  section: string;
  change_type: string;
  target_id: string | null;
  summary: string;
  impact_summary: string;
  old_value: Record<string, unknown> | null;
  new_value: Record<string, unknown> | null;
  reason: string;
  notified_audience: string;
  restored_from_id: string | null;
  actor_name: string;
  created_at: string;
}

export interface SystemNotificationRow {
  id: string;
  audience: string;
  title: string;
  message: string;
  category: string;
  is_read: boolean;
  created_at: string;
}

export interface SettingsWorkspaceData {
  settings: HospitalSettingsRow;
  branches: HospitalBranchRow[];
  departments: HospitalDepartmentRow[];
  approvals: ApprovalRequestRow[];
  holidays: HolidayRow[];
  prices: ServicePriceRow[];
  invoices: BillingInvoiceRow[];
  labRules: LabCriticalRuleRow[];
  templates: HospitalTemplateRow[];
  history: SettingsHistoryRow[];
  notifications: SystemNotificationRow[];
  beds: Array<{ id: string; ward_name: string; bed_label: string; branch_id: string; status: string; out_of_service_reason?: string | null }>;
  staff: Array<{ id: string; full_name: string; branch_id: string | null; department_id: string | null; status: string }>;
  appointments: Array<{ id: string; branch_id: string; department: string; appointment_date: string; scheduled_time: string; status: string; urgency: string; outside_new_hours?: boolean; holiday_flagged?: boolean }>;
  alertLimits: Record<string, number> | null;
  counts: { staff: number; appointments: number; vitals: number; labPending: number };
}

export async function fetchPublicHospitalBranding(): Promise<{
  hospital_id: string;
  hospital_name: string;
  logo_url: string;
  brand_color: string;
} | null> {
  const { data, error } = await supabase.rpc('get_public_hospital_branding', { p_hospital_id: null });
  if (error || !data) return null;
  return data as { hospital_id: string; hospital_name: string; logo_url: string; brand_color: string };
}

export async function loadSettingsWorkspace(hospitalId: string): Promise<SettingsWorkspaceData> {
  let settingsRes = await supabase
    .from('hospital_settings')
    .select('*')
    .eq('hospital_id', hospitalId)
    .maybeSingle();

  if (settingsRes.error) {
    throw new Error(settingsRes.error.message);
  }

  if (!settingsRes.data) {
    const seed = await supabase.rpc('seed_hospital_settings_defaults', { p_hospital_id: hospitalId });
    if (seed.error) throw new Error(seed.error.message);
    settingsRes = await supabase.from('hospital_settings').select('*').eq('hospital_id', hospitalId).single();
    if (settingsRes.error || !settingsRes.data) throw new Error('Could not initialize hospital settings.');
  }

  const [
    brRes,
    depRes,
    appRes,
    holRes,
    priceRes,
    invRes,
    labRes,
    tmplRes,
    histRes,
    notifRes,
    bedsRes,
    staffRes,
    apptRes,
    limitsRes,
    vitalsCntRes,
    pendingLabsCntRes,
  ] = await Promise.all([
    supabase.from('hospital_branches').select('*').eq('hospital_id', hospitalId).order('is_main', { ascending: false }).order('name'),
    supabase.from('hospital_departments').select('*').eq('hospital_id', hospitalId).order('name'),
    supabase.from('approval_requests').select('id, department_id, department_name, title, status, reviewer_staff_id, reviewer_name, reviewer_status').eq('hospital_id', hospitalId).order('created_at', { ascending: false }).limit(50),
    supabase.from('hospital_holidays').select('*').eq('hospital_id', hospitalId).order('holiday_date', { ascending: true }),
    supabase.from('service_prices').select('*').eq('hospital_id', hospitalId).order('effective_from', { ascending: false }).order('created_at', { ascending: false }),
    supabase.from('billing_invoices').select('id, invoice_number, patient_name, appointment_id, service_code, service_name, amount_etb, service_date, status').eq('hospital_id', hospitalId).order('created_at', { ascending: false }).limit(50),
    supabase.from('lab_critical_rules').select('*').eq('hospital_id', hospitalId).order('test_name'),
    supabase.from('hospital_templates').select('*').eq('hospital_id', hospitalId).order('title'),
    supabase.from('settings_history').select('*').eq('hospital_id', hospitalId).order('version', { ascending: false }).limit(100),
    supabase.from('system_notifications').select('id, audience, title, message, category, is_read, created_at').eq('hospital_id', hospitalId).order('created_at', { ascending: false }).limit(60),
    supabase.from('ward_beds').select('id, ward_name, bed_label, branch_id, status, out_of_service_reason').eq('hospital_id', hospitalId).order('ward_name').order('bed_label'),
    supabase.from('hospital_staff_directory').select('id, full_name, branch_id, department_id, status').eq('hospital_id', hospitalId).order('full_name'),
    supabase.from('clinical_appointments').select('id, branch_id, department, appointment_date, scheduled_time, status, urgency, outside_new_hours, holiday_flagged').eq('hospital_id', hospitalId).order('appointment_date', { ascending: false }).limit(200),
    supabase.from('hospital_alert_limits').select('temp_low, temp_high, bp_sys_low, bp_sys_high, bp_dia_low, bp_dia_high, pulse_low, pulse_high, rr_low, rr_high, spo2_low, pain_high').eq('hospital_id', hospitalId).maybeSingle(),
    supabase.from('clinical_vitals').select('id', { count: 'exact', head: true }).eq('hospital_id', hospitalId),
    supabase.from('lab_orders').select('id', { count: 'exact', head: true }).eq('hospital_id', hospitalId).neq('status', 'verified'),
  ]);

  let bedsList = (bedsRes.data ?? []) as SettingsWorkspaceData['beds'];
  if (bedsRes.error || bedsList.length === 0) {
    try {
      const serverBeds = await callSettingsAdmin<{ beds: SettingsWorkspaceData['beds'] }>({
        action: 'list_beds',
        hospitalId,
      });
      if (Array.isArray(serverBeds?.beds)) {
        bedsList = serverBeds.beds;
      }
    } catch {
      // keep direct result if server call fails
    }
  }

  return {
    settings: settingsRes.data as HospitalSettingsRow,
    branches: (brRes.data ?? []) as HospitalBranchRow[],
    departments: (depRes.data ?? []) as HospitalDepartmentRow[],
    approvals: (appRes.data ?? []) as ApprovalRequestRow[],
    holidays: (holRes.data ?? []) as HolidayRow[],
    prices: (priceRes.data ?? []) as ServicePriceRow[],
    invoices: (invRes.data ?? []) as BillingInvoiceRow[],
    labRules: (labRes.data ?? []) as LabCriticalRuleRow[],
    templates: (tmplRes.data ?? []) as HospitalTemplateRow[],
    history: (histRes.data ?? []) as SettingsHistoryRow[],
    notifications: (notifRes.data ?? []) as SystemNotificationRow[],
    beds: bedsList,
    staff: (staffRes.data ?? []) as SettingsWorkspaceData['staff'],
    appointments: (apptRes.data ?? []) as SettingsWorkspaceData['appointments'],
    alertLimits: (limitsRes.data as Record<string, number> | null) ?? null,
    counts: {
      staff: (staffRes.data ?? []).length,
      appointments: (apptRes.data ?? []).length,
      vitals: vitalsCntRes.count ?? 0,
      labPending: pendingLabsCntRes.count ?? 0,
    },
  };
}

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
  return 'Settings change failed. Nothing was changed.';
}

export async function callSettingsAdmin<T = { settings: HospitalSettingsRow }>(
  body: Record<string, unknown>,
  timeoutMs = 15000,
): Promise<T> {
  const timer = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error('Request timed out. Nothing was changed.')), timeoutMs),
  );
  const req = supabase.functions.invoke('settings-admin', { body }).then(async ({ data, error }) => {
    if (error) {
      const msg = await extractError(error);
      const errObj = new Error(msg) as Error & { status?: number };
      const ctx = (error as { context?: Response }).context;
      if (ctx?.status) errObj.status = ctx.status;
      throw errObj;
    }
    return data as T;
  });
  return Promise.race([req, timer]);
}

export async function markNotificationRead(id: string): Promise<void> {
  await supabase.from('system_notifications').update({ is_read: true }).eq('id', id);
}
