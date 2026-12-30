import { supabase } from '../lib/supabase';
import { callApprovalsAdmin } from '../approvals/approvalsApi';
import type { ApprovalRequestRow } from '../approvals/types';
import type { ClinicalAppointment, ClinicalPatient } from '../nurse/types';
import type { HolidayRow, LiveInvoiceRow, ServicePriceRow } from './coreLogic';

function throwFriendly(error: { message: string } | null): void {
  if (!error) return;
  throw new Error(error.message);
}

export async function loadLivePatients(
  hospitalId: string,
  activeBranchId: string,
  query = '',
): Promise<ClinicalPatient[]> {
  let q = supabase
    .from('clinical_patients')
    .select('*')
    .eq('hospital_id', hospitalId)
    .order('created_at', { ascending: false })
    .limit(300);

  if (activeBranchId && activeBranchId !== 'all') {
    q = q.eq('branch_id', activeBranchId);
  }
  const trimmed = query.trim();
  if (trimmed) {
    const safe = trimmed.replace(/[,()]/g, '');
    q = q.or(`full_name.ilike.%${safe}%,mrn.ilike.%${safe}%,phone.ilike.%${safe}%`);
  }
  const { data, error } = await q;
  throwFriendly(error);
  return (data ?? []) as ClinicalPatient[];
}

export async function registerLivePatient(params: {
  hospitalId: string;
  branchId: string;
  fullName: string;
  ageYears: number;
  sex: 'Female' | 'Male';
  phone: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  emergencyContactRelation?: string;
  department: string;
  actorUserId: string;
  actorName: string;
}): Promise<ClinicalPatient> {
  const { data: mrn, error: mrnErr } = await supabase.rpc('generate_unique_mrn', {
    p_hospital_id: params.hospitalId,
  });
  throwFriendly(mrnErr);
  if (!mrn) {
    throw new Error('Could not generate a unique MRN from Hospital Settings.');
  }

  const { data, error } = await supabase
    .from('clinical_patients')
    .insert({
      hospital_id: params.hospitalId,
      branch_id: params.branchId || 'main',
      mrn: String(mrn),
      full_name: params.fullName.trim(),
      age_years: params.ageYears,
      sex: params.sex,
      phone: params.phone.trim(),
      emergency_contact_name: params.emergencyContactName?.trim() ?? '',
      emergency_contact_phone: params.emergencyContactPhone?.trim() ?? '',
      emergency_contact_relation: params.emergencyContactRelation?.trim() ?? '',
      department: params.department.trim() || 'Outpatient',
      status: 'active',
      created_by: params.actorUserId || null,
      created_by_name: params.actorName || 'Reception',
    })
    .select('*')
    .single();
  throwFriendly(error);
  return data as ClinicalPatient;
}

export interface LiveAppointmentView extends ClinicalAppointment {
  holiday_flagged?: boolean;
  outside_new_hours?: boolean;
}

export async function loadLiveAppointmentsAndHolidays(
  hospitalId: string,
  activeBranchId: string,
): Promise<{ appointments: LiveAppointmentView[]; holidays: HolidayRow[] }> {
  let aptQ = supabase
    .from('clinical_appointments')
    .select('*, patient:clinical_patients(*)')
    .eq('hospital_id', hospitalId)
    .order('appointment_date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(250);
  if (activeBranchId && activeBranchId !== 'all') {
    aptQ = aptQ.eq('branch_id', activeBranchId);
  }

  const [aptRes, holRes] = await Promise.all([
    aptQ,
    supabase
      .from('hospital_holidays')
      .select('id, hospital_id, holiday_date, name, blocks_routine, emergency_open')
      .eq('hospital_id', hospitalId)
      .order('holiday_date', { ascending: true }),
  ]);

  throwFriendly(aptRes.error);
  throwFriendly(holRes.error);

  return {
    appointments: (aptRes.data ?? []) as LiveAppointmentView[],
    holidays: (holRes.data ?? []) as HolidayRow[],
  };
}

export async function bookLiveAppointment(params: {
  hospitalId: string;
  branchId: string;
  patientId: string;
  department: string;
  providerName: string;
  appointmentDate: string;
  scheduledTime: string;
  urgency: 'routine' | 'green' | 'yellow' | 'orange' | 'red';
  actorUserId: string;
  actorName: string;
}): Promise<LiveAppointmentView> {
  const { data, error } = await supabase
    .from('clinical_appointments')
    .insert({
      hospital_id: params.hospitalId,
      branch_id: params.branchId || 'main',
      patient_id: params.patientId,
      department: params.department,
      provider_name: params.providerName.trim() || 'On-duty Physician',
      appointment_date: params.appointmentDate,
      scheduled_time: params.scheduledTime.trim(),
      urgency: params.urgency,
      status: 'waiting',
      updated_by: params.actorUserId || null,
      updated_by_name: params.actorName || 'Reception',
    })
    .select('*, patient:clinical_patients(*)')
    .single();
  throwFriendly(error);
  return data as LiveAppointmentView;
}

export async function updateLiveAppointmentStatus(
  appointmentId: string,
  status: ClinicalAppointment['status'],
  actorUserId: string,
  actorName: string,
): Promise<void> {
  const patch: Record<string, unknown> = {
    status,
    updated_by: actorUserId || null,
    updated_by_name: actorName || 'Staff',
    updated_at: new Date().toISOString(),
  };
  if (status === 'checked_in') patch.checked_in_at = new Date().toISOString();
  if (status === 'called') patch.called_at = new Date().toISOString();
  if (status === 'with_doctor') patch.sent_to_doctor_at = new Date().toISOString();
  const { error } = await supabase.from('clinical_appointments').update(patch).eq('id', appointmentId);
  throwFriendly(error);
}

export interface LiveBillingData {
  invoices: LiveInvoiceRow[];
  servicePrices: ServicePriceRow[];
  patients: ClinicalPatient[];
  appointments: LiveAppointmentView[];
  discountRequests: ApprovalRequestRow[];
}

export async function loadLiveBillingData(
  hospitalId: string,
  activeBranchId: string,
): Promise<LiveBillingData> {
  let invQ = supabase
    .from('billing_invoices')
    .select('*')
    .eq('hospital_id', hospitalId)
    .order('created_at', { ascending: false })
    .limit(250);
  if (activeBranchId && activeBranchId !== 'all') {
    invQ = invQ.eq('branch_code', activeBranchId);
  }

  const [invRes, priceRes, ptRes, aptRes, reqRes] = await Promise.all([
    invQ,
    supabase
      .from('service_prices')
      .select('id, hospital_id, service_code, service_name, category, amount_etb, effective_from')
      .eq('hospital_id', hospitalId)
      .order('effective_from', { ascending: false }),
    supabase
      .from('clinical_patients')
      .select('*')
      .eq('hospital_id', hospitalId)
      .order('full_name', { ascending: true })
      .limit(200),
    supabase
      .from('clinical_appointments')
      .select('*, patient:clinical_patients(*)')
      .eq('hospital_id', hospitalId)
      .order('appointment_date', { ascending: false })
      .limit(100),
    supabase
      .from('approval_requests')
      .select('*')
      .eq('hospital_id', hospitalId)
      .in('request_type', ['discount', 'fee_waiver', 'refund'])
      .order('created_at', { ascending: false })
      .limit(150),
  ]);

  throwFriendly(invRes.error);
  throwFriendly(priceRes.error);

  return {
    invoices: (invRes.data ?? []) as LiveInvoiceRow[],
    servicePrices: (priceRes.data ?? []) as ServicePriceRow[],
    patients: (ptRes.data ?? []) as ClinicalPatient[],
    appointments: (aptRes.data ?? []) as LiveAppointmentView[],
    discountRequests: (reqRes.data ?? []) as ApprovalRequestRow[],
  };
}

export async function fetchEffectiveServicePrice(
  hospitalId: string,
  serviceCode: string,
  serviceDate: string,
): Promise<number | null> {
  const { data, error } = await supabase.rpc('get_effective_service_price', {
    p_hospital_id: hospitalId,
    p_service_code: serviceCode,
    p_service_date: serviceDate,
  });
  throwFriendly(error);
  return data === null || data === undefined ? null : Number(data);
}

export async function issueLiveInvoice(params: {
  hospitalId: string;
  branchCode: string;
  patientId: string | null;
  patientName: string;
  patientMrn: string;
  appointmentId: string | null;
  serviceCode: string;
  serviceDate: string;
  paymentMethod: string;
}): Promise<LiveInvoiceRow> {
  const { data, error } = await supabase.rpc('create_billing_invoice_secure', {
    p_hospital_id: params.hospitalId,
    p_branch_code: params.branchCode || 'main',
    p_patient_id: params.patientId,
    p_patient_name: params.patientName,
    p_patient_mrn: params.patientMrn,
    p_appointment_id: params.appointmentId,
    p_service_code: params.serviceCode,
    p_service_date: params.serviceDate,
    p_payment_method: params.paymentMethod,
  });
  throwFriendly(error);
  return data as LiveInvoiceRow;
}

export async function markLiveInvoicePaid(
  hospitalId: string,
  invoiceId: string,
  paymentMethod: string,
): Promise<LiveInvoiceRow> {
  const { data, error } = await supabase.rpc('mark_billing_invoice_paid_secure', {
    p_hospital_id: hospitalId,
    p_invoice_id: invoiceId,
    p_payment_method: paymentMethod,
  });
  throwFriendly(error);
  return data as LiveInvoiceRow;
}

export async function voidLiveInvoice(
  hospitalId: string,
  invoiceId: string,
  reason: string,
): Promise<LiveInvoiceRow> {
  const { data, error } = await supabase.rpc('void_billing_invoice_secure', {
    p_hospital_id: hospitalId,
    p_invoice_id: invoiceId,
    p_reason: reason,
  });
  throwFriendly(error);
  return data as LiveInvoiceRow;
}

/** Sends Billing discount requests straight through Module 4 Approvals (NEVER localStorage!). */
export async function submitDiscountRequestToApprovals(params: {
  hospitalId: string;
  branchCode: string;
  invoice: LiveInvoiceRow;
  amountEtb: number;
  reason: string;
}): Promise<ApprovalRequestRow> {
  const res = await callApprovalsAdmin<{ request: ApprovalRequestRow }>({
    action: 'create_request',
    hospitalId: params.hospitalId,
    requestType: 'discount',
    subject: `Discount for ${params.invoice.invoice_number} (${params.invoice.patient_name})`,
    reason: params.reason.trim(),
    amountEtb: params.amountEtb,
    priority: 'normal',
    branchCode: params.branchCode || params.invoice.branch_code || 'main',
    submitNow: true,
    payload: {
      invoiceId: params.invoice.id,
      invoiceNumber: params.invoice.invoice_number,
      patientName: params.invoice.patient_name,
    },
  });
  return res.request;
}

export async function loadLiveOverviewCounts(hospitalId: string, activeBranchId: string) {
  let ptQ = supabase.from('clinical_patients').select('id, status', { count: 'exact' }).eq('hospital_id', hospitalId);
  let aptQ = supabase
    .from('clinical_appointments')
    .select('*, patient:clinical_patients(*)')
    .eq('hospital_id', hospitalId)
    .order('created_at', { ascending: false })
    .limit(50);
  let invQ = supabase.from('billing_invoices').select('amount_etb, discount_etb, waived_etb, status').eq('hospital_id', hospitalId);
  const aprQ = supabase
    .from('approval_requests')
    .select('id', { count: 'exact', head: true })
    .eq('hospital_id', hospitalId)
    .in('status', ['submitted', 'in_review', 'pending_approval']);

  if (activeBranchId && activeBranchId !== 'all') {
    ptQ = ptQ.eq('branch_id', activeBranchId);
    aptQ = aptQ.eq('branch_id', activeBranchId);
    invQ = invQ.eq('branch_code', activeBranchId);
  }

  const [ptRes, aptRes, invRes, aprRes] = await Promise.all([ptQ, aptQ, invQ, aprQ]);
  const ptRows = (ptRes.data ?? []) as Array<{ status: string }>;
  const aptRows = (aptRes.data ?? []) as LiveAppointmentView[];
  const invRows = (invRes.data ?? []) as Array<{ amount_etb: number; discount_etb: number; waived_etb: number; status: 'unpaid' | 'paid' | 'void' }>;

  const unpaidInvoices = invRows.filter((i) => i.status === 'unpaid');
  const paidInvoices = invRows.filter((i) => i.status === 'paid');
  const bal = (i: typeof invRows[number]) => Math.max(0, Number(i.amount_etb ?? 0) - Number(i.discount_etb ?? 0) - Number(i.waived_etb ?? 0));

  return {
    totalPatients: ptRes.count ?? ptRows.length,
    admittedPatients: ptRows.filter((p) => p.status === 'admitted').length,
    appointments: aptRows,
    waitingCount: aptRows.filter((a) => ['waiting', 'checked_in', 'called'].includes(a.status)).length,
    unpaidCount: unpaidInvoices.length,
    unpaidTotal: unpaidInvoices.reduce((s, i) => s + bal(i), 0),
    paidRevenue: paidInvoices.reduce((s, i) => s + bal(i), 0),
    pendingApprovals: aprRes.count ?? 0,
  };
}
