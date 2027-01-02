import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  CreditCard,
  Percent,
  Plus,
  Printer,
  RefreshCw,
  Search,
  UserPlus,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { PAYMENT_METHODS } from '../lib/onboarding/options';
import type { ApprovalRequestRow } from '../approvals/types';
import type { ClinicalPatient } from '../nurse/types';
import type { HmsPageProps } from '../hms/HmsPages';
import {
  bookLiveAppointment,
  fetchEffectiveServicePrice,
  issueLiveInvoice,
  loadLiveAppointmentsAndHolidays,
  loadLiveBillingData,
  loadLivePatients,
  markLiveInvoicePaid,
  registerLivePatient,
  submitDiscountRequestToApprovals,
  updateLiveAppointmentStatus,
  voidLiveInvoice,
  type LiveAppointmentView,
} from './coreApi';
import {
  computeBillingSummary,
  computeInvoiceBalance,
  findBlockingHoliday,
  INVOICE_STATUS_META,
  listDistinctServiceTariffs,
  validateDiscountRequest,
  type HolidayRow,
  type LiveInvoiceRow,
  type ServicePriceRow,
} from './coreLogic';
import VisitFeeQueueBanner from '../visits/VisitFeeQueueBanner';

function escapeHtml(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function Notice({ msg, onClose }: { msg: { kind: 'ok' | 'err'; text: string } | null; onClose: () => void }) {
  if (!msg) return null;
  return (
    <div
      className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs font-medium ${
        msg.kind === 'ok'
          ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]'
          : 'border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]'
      }`}
    >
      <span>{msg.text}</span>
      <button type="button" onClick={onClose} aria-label="Dismiss">
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

/* ───────────────────────────────────────────────────────────────────────────
   1. LIVE PATIENT REGISTRATION & DIRECTORY (public.clinical_patients)
   Reception & Nurse read/write the EXACT SAME Supabase table in real time!
   ─────────────────────────────────────────────────────────────────────────── */
export function LivePatientsPage({
  hospital,
  config,
  activeBranchId,
  effectivePermissions,
  currentUserId,
  currentUserName,
}: HmsPageProps) {
  const canCreate = Boolean(effectivePermissions?.patient_registration?.create);
  const depts = config.organization?.departments ?? [];
  const branches = config.organization?.branches ?? [];
  const defaultBranch = activeBranchId === 'all' ? (branches[0]?.id ?? 'main') : activeBranchId;

  const [patients, setPatients] = useState<ClinicalPatient[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [query, setQuery] = useState('');

  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fullName, setFullName] = useState('');
  const [ageYears, setAgeYears] = useState('30');
  const [sex, setSex] = useState<'Female' | 'Male'>('Female');
  const [phone, setPhone] = useState('');
  const [emergencyName, setEmergencyName] = useState('');
  const [emergencyPhone, setEmergencyPhone] = useState('');
  const [department, setDepartment] = useState(depts[0]?.name ?? 'Outpatient');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setPatients(await loadLivePatients(hospital.id, activeBranchId, query));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn\'t load patients.');
    } finally {
      setLoading(false);
    }
  }, [activeBranchId, hospital.id, query]);

  useEffect(() => {
    const t = setTimeout(() => { void load(); }, 120);
    return () => clearTimeout(t);
  }, [load]);

  useEffect(() => {
    const ch = supabase
      .channel(`live-patients-${hospital.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'clinical_patients', filter: `hospital_id=eq.${hospital.id}` }, () => {
        void load();
      })
      .subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [hospital.id, load]);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      setNotice({ kind: 'err', text: 'Enter the patient\'s full name.' });
      return;
    }
    const ageNum = Number(ageYears);
    if (!Number.isFinite(ageNum) || ageNum < 0 || ageNum > 130) {
      setNotice({ kind: 'err', text: 'Enter a valid age between 0 and 130.' });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const created = await registerLivePatient({
        hospitalId: hospital.id,
        branchId: defaultBranch,
        fullName,
        ageYears: Math.round(ageNum),
        sex,
        phone,
        emergencyContactName: emergencyName,
        emergencyContactPhone: emergencyPhone,
        department,
        actorUserId: currentUserId ?? '',
        actorName: currentUserName ?? 'Reception',
      });
      setFullName('');
      setPhone('');
      setEmergencyName('');
      setEmergencyPhone('');
      setShowForm(false);
      setNotice({ kind: 'ok', text: `Registered ${created.full_name} with MRN ${created.mrn}. Now immediately visible to Nurses, Doctors, and Billing.` });
      await load();
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Could not register patient.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-[#16132b]">Patient Registration</h2>
          <p className="text-xs text-[#64748B]">
            {patients.length} live patient record(s) · Shared directly with Nursing, Appointments, and Billing
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-semibold text-[#1E293B] hover:bg-[#F8F9FD]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
          {canCreate && (
            <button
              type="button"
              onClick={() => setShowForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#582BE8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4419C6]"
            >
              <UserPlus className="h-4 w-4" /> Register Patient
            </button>
          )}
        </div>
      </div>

      <Notice msg={notice} onClose={() => setNotice(null)} />
      {error && (
        <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs text-[#DC2626]">
          Couldn&apos;t load patients: {error}
        </div>
      )}

      {showForm && canCreate && (
        <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
          <h3 className="mb-1 text-sm font-semibold text-[#16132b]">New Patient Registration</h3>
          <p className="mb-4 text-xs text-[#64748B]">MRN is generated automatically by the server from your live Hospital Settings format.</p>
          <form onSubmit={(e) => void handleRegister(e)} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <input required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Full name *" className="rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs focus:border-[#582BE8] focus:outline-none" />
            <input required type="number" min={0} max={130} value={ageYears} onChange={(e) => setAgeYears(e.target.value)} placeholder="Age (years) *" className="rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs focus:border-[#582BE8] focus:outline-none" />
            <select value={sex} onChange={(e) => setSex(e.target.value as 'Female' | 'Male')} className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#582BE8] focus:outline-none">
              <option value="Female">Female</option>
              <option value="Male">Male</option>
            </select>
            <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone (+251...)" className="rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs focus:border-[#582BE8] focus:outline-none" />
            <input value={emergencyName} onChange={(e) => setEmergencyName(e.target.value)} placeholder="Emergency contact name" className="rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs focus:border-[#582BE8] focus:outline-none" />
            <input value={emergencyPhone} onChange={(e) => setEmergencyPhone(e.target.value)} placeholder="Emergency contact phone" className="rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs focus:border-[#582BE8] focus:outline-none" />
            <select value={department} onChange={(e) => setDepartment(e.target.value)} className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#582BE8] focus:outline-none">
              {(depts.length ? depts : [{ id: 'opd', name: 'Outpatient' }]).map((d) => (
                <option key={d.id} value={d.name}>{d.name}</option>
              ))}
            </select>
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-[#582BE8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4419C6] disabled:opacity-50"
            >
              {busy ? 'Saving…' : 'Save Patient'}
            </button>
          </form>
        </section>
      )}

      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-[#16132b]">Patient Directory</h3>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, MRN or phone…"
              className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] py-1.5 pl-8 pr-3 text-xs focus:border-[#582BE8] focus:outline-none"
            />
          </div>
        </div>

        {loading ? (
          <p className="py-10 text-center text-xs text-[#64748B]">Loading live patient records…</p>
        ) : patients.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#E2E8F0] bg-[#F8F9FD] py-10 text-center text-xs text-[#64748B]">
            No patients registered yet. Click <strong>Register Patient</strong> to add your first real patient.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[660px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-[10px] font-semibold uppercase tracking-wide text-[#64748B]">
                  <th className="py-2.5 pr-3">MRN</th>
                  <th className="py-2.5 pr-3">Patient</th>
                  <th className="py-2.5 pr-3">Sex / Age</th>
                  <th className="py-2.5 pr-3">Phone</th>
                  <th className="py-2.5 pr-3">Department</th>
                  <th className="py-2.5 pr-3">Branch</th>
                  <th className="py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {patients.map((p) => (
                  <tr key={p.id} className="hover:bg-[#F8F9FD]">
                    <td className="py-3 pr-3 font-mono font-semibold text-[#582BE8]">{p.mrn}</td>
                    <td className="py-3 pr-3 font-semibold text-[#16132b]">{p.full_name}</td>
                    <td className="py-3 pr-3 text-[#64748B]">{p.sex} · {p.age_years}</td>
                    <td className="py-3 pr-3 text-[#64748B]">{p.phone || '—'}</td>
                    <td className="py-3 pr-3 text-[#64748B]">{p.department}</td>
                    <td className="py-3 pr-3 text-[#64748B]">{p.branch_id}</td>
                    <td className="py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-semibold capitalize ${
                          p.status === 'admitted'
                            ? 'bg-[#FFF7ED] text-[#C2410C]'
                            : p.status === 'active'
                              ? 'bg-[#F0FDF4] text-[#15803D]'
                              : 'bg-[#F1F5F9] text-[#64748B]'
                        }`}
                      >
                        {p.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

/* ───────────────────────────────────────────────────────────────────────────
   2. LIVE APPOINTMENTS & QUEUE (public.clinical_appointments + hospital_holidays)
   Blocks routine bookings on holidays at BOTH UI and DB trigger level; emergency stays OPEN!
   ─────────────────────────────────────────────────────────────────────────── */
export function LiveAppointmentsPage({
  hospital,
  config,
  activeBranchId,
  effectivePermissions,
  currentUserId,
  currentUserName,
}: HmsPageProps) {
  const canCreate = Boolean(effectivePermissions?.appointments?.create);
  const canEdit = Boolean(effectivePermissions?.appointments?.edit);
  const depts = config.organization?.departments ?? [];
  const branches = config.organization?.branches ?? [];
  const defaultBranch = activeBranchId === 'all' ? (branches[0]?.id ?? 'main') : activeBranchId;

  const [appointments, setAppointments] = useState<LiveAppointmentView[]>([]);
  const [patients, setPatients] = useState<ClinicalPatient[]>([]);
  const [holidays, setHolidays] = useState<HolidayRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const [patientId, setPatientId] = useState('');
  const [department, setDepartment] = useState(depts[0]?.name ?? 'Outpatient');
  const [providerName, setProviderName] = useState('On-duty Physician');
  const [appointmentDate, setAppointmentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [scheduledTime, setScheduledTime] = useState('09:30');
  const [urgency, setUrgency] = useState<'routine' | 'green' | 'yellow' | 'orange' | 'red'>('routine');

  const blockingHoliday = useMemo(
    () => findBlockingHoliday(holidays, appointmentDate, urgency),
    [appointmentDate, holidays, urgency],
  );
  const dateHoliday = useMemo(
    () => holidays.find((h) => h.holiday_date.slice(0, 10) === appointmentDate.slice(0, 10) && h.blocks_routine) ?? null,
    [appointmentDate, holidays],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [aptData, ptList] = await Promise.all([
        loadLiveAppointmentsAndHolidays(hospital.id, activeBranchId),
        loadLivePatients(hospital.id, 'all', ''),
      ]);
      setAppointments(aptData.appointments);
      setHolidays(aptData.holidays);
      setPatients(ptList);
      setPatientId((prev) => prev || ptList[0]?.id || '');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn\'t load appointments.');
    } finally {
      setLoading(false);
    }
  }, [activeBranchId, hospital.id]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    const ch = supabase
      .channel(`live-appts-${hospital.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'clinical_appointments', filter: `hospital_id=eq.${hospital.id}` }, () => { void load(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'hospital_holidays', filter: `hospital_id=eq.${hospital.id}` }, () => { void load(); })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'clinical_patients', filter: `hospital_id=eq.${hospital.id}` }, () => { void load(); })
      .subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [hospital.id, load]);

  const handleBook = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    if (!patientId) {
      setNotice({ kind: 'err', text: 'Select a registered patient first (register them in Patient Registration).' });
      return;
    }
    if (blockingHoliday) {
      setNotice({
        kind: 'err',
        text: `Routine bookings are blocked on ${appointmentDate} (${blockingHoliday.name}). Emergency care (Red) stays open.`,
      });
      return;
    }
    setBusy(true);
    try {
      const created = await bookLiveAppointment({
        hospitalId: hospital.id,
        branchId: defaultBranch,
        patientId,
        department,
        providerName,
        appointmentDate,
        scheduledTime,
        urgency,
        actorUserId: currentUserId ?? '',
        actorName: currentUserName ?? 'Reception',
      });
      setNotice({
        kind: 'ok',
        text: `Booked ${created.patient?.full_name ?? 'patient'} for ${appointmentDate} at ${scheduledTime}${urgency === 'red' ? ' (Emergency)' : ''}.`,
      });
      await load();
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Booking failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleStatus = async (aptId: string, next: LiveAppointmentView['status']) => {
    setBusy(true);
    try {
      await updateLiveAppointmentStatus(aptId, next, currentUserId ?? '', currentUserName ?? 'Staff');
      await load();
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Could not update status.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-[#16132b]">Appointments &amp; Queue</h2>
          <p className="text-xs text-[#64748B]">
            Live hospital schedule · Routine booking automatically blocked on Hospital Settings holidays; Emergency stays open
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-semibold text-[#1E293B]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      <Notice msg={notice} onClose={() => setNotice(null)} />
      {error && (
        <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs text-[#DC2626]">
          Couldn&apos;t load appointments: {error}
        </div>
      )}

      {canCreate && (
        <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-[#582BE8]" />
            <h3 className="text-sm font-semibold text-[#16132b]">Book Appointment / Add to Queue</h3>
          </div>

          {dateHoliday && (
            <div
              className={`mb-3 flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                urgency === 'red'
                  ? 'border-[#FED7AA] bg-[#FFF7ED] text-[#C2410C]'
                  : 'border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]'
              }`}
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                <strong>{dateHoliday.name}</strong> ({dateHoliday.holiday_date}) is a hospital holiday. Routine bookings are blocked.
                {urgency === 'red' ? ' Emergency (Red) booking is allowed.' : ' Change date or select Emergency (Red) for urgent care.'}
              </span>
            </div>
          )}

          <form onSubmit={(e) => void handleBook(e)} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <select
              required
              value={patientId}
              onChange={(e) => setPatientId(e.target.value)}
              className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#582BE8] focus:outline-none"
            >
              {patients.length === 0 && <option value="">No registered patients yet</option>}
              {patients.map((p) => (
                <option key={p.id} value={p.id}>{p.full_name} ({p.mrn})</option>
              ))}
            </select>
            <select value={department} onChange={(e) => setDepartment(e.target.value)} className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#582BE8] focus:outline-none">
              {(depts.length ? depts : [{ id: 'opd', name: 'Outpatient' }]).map((d) => (
                <option key={d.id} value={d.name}>{d.name}</option>
              ))}
            </select>
            <input type="date" required value={appointmentDate} onChange={(e) => setAppointmentDate(e.target.value)} className="rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs focus:border-[#582BE8] focus:outline-none" />
            <input type="time" required value={scheduledTime} onChange={(e) => setScheduledTime(e.target.value)} className="rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs focus:border-[#582BE8] focus:outline-none" />
            <select value={urgency} onChange={(e) => setUrgency(e.target.value as typeof urgency)} className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#582BE8] focus:outline-none">
              <option value="routine">Routine</option>
              <option value="green">Green (Non-urgent)</option>
              <option value="yellow">Yellow (Urgent)</option>
              <option value="orange">Orange (Very urgent)</option>
              <option value="red">Red (Emergency — open on holidays)</option>
            </select>
            <button
              type="submit"
              disabled={busy || Boolean(blockingHoliday) || !patientId}
              className="rounded-xl bg-[#582BE8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4419C6] disabled:bg-[#CBD5E1]"
            >
              {busy ? 'Booking…' : blockingHoliday ? 'Blocked (Holiday)' : 'Book / Queue'}
            </button>
            <input
              value={providerName}
              onChange={(e) => setProviderName(e.target.value)}
              placeholder="Assigned clinician"
              className="rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs focus:border-[#582BE8] focus:outline-none sm:col-span-2"
            />
          </form>
        </section>
      )}

      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
        <h3 className="mb-3 text-sm font-semibold text-[#16132b]">Active Queue &amp; Bookings ({appointments.length})</h3>
        {loading ? (
          <p className="py-10 text-center text-xs text-[#64748B]">Loading live appointments…</p>
        ) : appointments.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#E2E8F0] bg-[#F8F9FD] py-10 text-center text-xs text-[#64748B]">
            No appointments scheduled yet.
          </div>
        ) : (
          <div className="space-y-2.5">
            {appointments.map((apt) => (
              <div key={apt.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-4 py-3 text-xs">
                <div>
                  <p className="font-semibold text-[#16132b]">
                    {apt.patient?.full_name ?? 'Patient'}{' '}
                    <span className="font-mono font-normal text-[#64748B]">({apt.patient?.mrn ?? '—'})</span>
                    {apt.urgency === 'red' && (
                      <span className="ml-2 rounded-full bg-[#FEF2F2] px-2 py-0.5 text-[10px] font-bold text-[#DC2626]">EMERGENCY</span>
                    )}
                    {apt.holiday_flagged && (
                      <span className="ml-2 rounded-full bg-[#FFF7ED] px-2 py-0.5 text-[10px] font-semibold text-[#C2410C]">Holiday flagged</span>
                    )}
                    {apt.outside_new_hours && (
                      <span className="ml-2 rounded-full bg-[#FFF7ED] px-2 py-0.5 text-[10px] font-semibold text-[#C2410C]">Outside hours</span>
                    )}
                  </p>
                  <p className="text-[#64748B]">
                    {apt.department} · {apt.provider_name} · {apt.appointment_date} {apt.scheduled_time}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full border border-[#E2E8F0] bg-white px-2.5 py-0.5 text-[10px] font-semibold capitalize text-[#334155]">
                    {apt.status.replace(/_/g, ' ')}
                  </span>
                  {canEdit && apt.status === 'scheduled' && (
                    <button type="button" disabled={busy} onClick={() => void handleStatus(apt.id, 'checked_in')} className="rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1 font-medium text-[#1D4ED8]">Check in</button>
                  )}
                  {canEdit && ['waiting', 'checked_in'].includes(apt.status) && (
                    <button type="button" disabled={busy} onClick={() => void handleStatus(apt.id, 'called')} className="rounded-lg border border-[#FED7AA] bg-[#FFF7ED] px-2.5 py-1 font-medium text-[#C2410C]">Call next</button>
                  )}
                  {canEdit && ['waiting', 'checked_in', 'called'].includes(apt.status) && (
                    <button type="button" disabled={busy} onClick={() => void handleStatus(apt.id, 'with_doctor')} className="rounded-lg bg-[#582BE8] px-2.5 py-1 font-medium text-white">Send to doctor</button>
                  )}
                  {canEdit && apt.status === 'with_doctor' && (
                    <button type="button" disabled={busy} onClick={() => void handleStatus(apt.id, 'completed')} className="rounded-lg bg-[#15803D] px-2.5 py-1 font-medium text-white">Complete</button>
                  )}
                  {canEdit && ['scheduled', 'waiting'].includes(apt.status) && (
                    <button type="button" disabled={busy} onClick={() => void handleStatus(apt.id, 'no_show')} className="rounded-lg border border-[#FECACA] bg-white px-2.5 py-1 font-medium text-[#DC2626]">No show</button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

/* ───────────────────────────────────────────────────────────────────────────
   3. LIVE BILLING & CASHIER (public.billing_invoices + effective service price + Module 4 Approvals)
   ─────────────────────────────────────────────────────────────────────────── */
export function LiveBillingPage({
  hospital,
  config,
  activeBranchId,
  effectivePermissions,
  liveLogoUrl,
}: HmsPageProps) {
  const canCreate = Boolean(effectivePermissions?.billing?.create);
  const canEdit = Boolean(effectivePermissions?.billing?.edit || effectivePermissions?.billing?.approve);
  const enabledMethodIds = config.finance?.paymentMethods ?? ['cash'];
  const currency = config.finance?.currency ?? 'ETB';
  const defaultBranch = activeBranchId === 'all' ? (config.organization?.branches?.[0]?.id ?? 'main') : activeBranchId;

  const [invoices, setInvoices] = useState<LiveInvoiceRow[]>([]);
  const [servicePrices, setServicePrices] = useState<ServicePriceRow[]>([]);
  const [patients, setPatients] = useState<ClinicalPatient[]>([]);
  const [appointments, setAppointments] = useState<LiveAppointmentView[]>([]);
  const [discountRequests, setDiscountRequests] = useState<ApprovalRequestRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Issue invoice form
  const [patientId, setPatientId] = useState('');
  const [appointmentId, setAppointmentId] = useState('');
  const [serviceCode, setServiceCode] = useState('OPD_CONSULT');
  const [serviceDate, setServiceDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [paymentMethod, setPaymentMethod] = useState(enabledMethodIds[0] ?? 'cash');
  const [effectivePrice, setEffectivePrice] = useState<number | null>(null);
  const [priceLoading, setPriceLoading] = useState(false);

  // Discount request modal -> Module 4 Approvals!
  const [discountTarget, setDiscountTarget] = useState<LiveInvoiceRow | null>(null);
  const [discountAmount, setDiscountAmount] = useState('');
  const [discountReason, setDiscountReason] = useState('');

  // Void modal
  const [voidTarget, setVoidTarget] = useState<LiveInvoiceRow | null>(null);
  const [voidReason, setVoidReason] = useState('');

  useEffect(() => {
    if (!enabledMethodIds.includes(paymentMethod)) {
      setPaymentMethod(enabledMethodIds[0] ?? 'cash');
    }
  }, [enabledMethodIds, paymentMethod]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await loadLiveBillingData(hospital.id, activeBranchId);
      setInvoices(data.invoices);
      setServicePrices(data.servicePrices);
      setPatients(data.patients);
      setAppointments(data.appointments);
      setDiscountRequests(data.discountRequests);
      setPatientId((prev) => prev || data.patients[0]?.id || '');
      if (data.servicePrices.length > 0 && !data.servicePrices.some((p) => p.service_code.toUpperCase() === serviceCode.toUpperCase())) {
        setServiceCode(data.servicePrices[0].service_code.toUpperCase());
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn\'t load billing.');
    } finally {
      setLoading(false);
    }
  }, [activeBranchId, hospital.id, serviceCode]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    const ch = supabase
      .channel(`live-billing-${hospital.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'billing_invoices', filter: `hospital_id=eq.${hospital.id}` }, () => { void load(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'service_prices', filter: `hospital_id=eq.${hospital.id}` }, () => { void load(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'approval_requests', filter: `hospital_id=eq.${hospital.id}` }, () => { void load(); })
      .subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [hospital.id, load]);

  // Live server lookup of effective service price on selected serviceDate
  useEffect(() => {
    if (!serviceCode || !serviceDate) return;
    let cancelled = false;
    setPriceLoading(true);
    void fetchEffectiveServicePrice(hospital.id, serviceCode, serviceDate)
      .then((amt) => { if (!cancelled) setEffectivePrice(amt); })
      .catch(() => { if (!cancelled) setEffectivePrice(null); })
      .finally(() => { if (!cancelled) setPriceLoading(false); });
    return () => { cancelled = true; };
  }, [hospital.id, serviceCode, serviceDate]);

  const serviceOptions = useMemo(
    () => listDistinctServiceTariffs(servicePrices, serviceDate),
    [serviceDate, servicePrices],
  );
  const summary = useMemo(() => computeBillingSummary(invoices), [invoices]);

  const requestsForInvoice = useCallback(
    (invoiceId: string) =>
      discountRequests.filter(
        (r) => r.linked_entity_id === invoiceId || String(r.payload?.invoiceId ?? '') === invoiceId,
      ),
    [discountRequests],
  );

  const handleIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const pt = patients.find((p) => p.id === patientId) ?? null;
    if (!pt) {
      setNotice({ kind: 'err', text: 'Select a registered patient before issuing an invoice.' });
      return;
    }
    if (effectivePrice === null) {
      setNotice({ kind: 'err', text: `No effective price exists for ${serviceCode} on ${serviceDate}. Add a tariff in Hospital Settings first.` });
      return;
    }
    setBusy(true);
    try {
      const inv = await issueLiveInvoice({
        hospitalId: hospital.id,
        branchCode: defaultBranch,
        patientId: pt.id,
        patientName: pt.full_name,
        patientMrn: pt.mrn,
        appointmentId: appointmentId || null,
        serviceCode,
        serviceDate,
        paymentMethod,
      });
      setAppointmentId('');
      setNotice({
        kind: 'ok',
        text: `Issued ${inv.invoice_number} for ${inv.patient_name} at effective price ${currency} ${Number(inv.amount_etb).toLocaleString()}.`,
      });
      await load();
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Could not issue invoice.' });
    } finally {
      setBusy(false);
    }
  };

  const handlePay = async (inv: LiveInvoiceRow) => {
    setBusy(true);
    setNotice(null);
    try {
      const paid = await markLiveInvoicePaid(hospital.id, inv.id, paymentMethod);
      setNotice({
        kind: 'ok',
        text: `Payment recorded (${paid.receipt_number}). Receipt is now permanently locked.`,
      });
      await load();
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Payment failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleDiscountSubmit = async () => {
    if (!discountTarget) return;
    const bal = computeInvoiceBalance(discountTarget);
    const amt = Number(discountAmount);
    const check = validateDiscountRequest(amt, bal, discountReason);
    if (!check.valid) {
      setNotice({ kind: 'err', text: check.error ?? 'Invalid discount request.' });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const req = await submitDiscountRequestToApprovals({
        hospitalId: hospital.id,
        branchCode: discountTarget.branch_code,
        invoice: discountTarget,
        amountEtb: amt,
        reason: discountReason,
      });
      setDiscountTarget(null);
      setDiscountAmount('');
      setDiscountReason('');
      setNotice({
        kind: 'ok',
        text: `Discount request ${req.request_number} sent to Module 4 Approvals (${req.status.replace(/_/g, ' ')}).`,
      });
      await load();
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Could not submit discount request.' });
    } finally {
      setBusy(false);
    }
  };

  const handleVoidSubmit = async () => {
    if (!voidTarget) return;
    setBusy(true);
    setNotice(null);
    try {
      await voidLiveInvoice(hospital.id, voidTarget.id, voidReason);
      setVoidTarget(null);
      setVoidReason('');
      setNotice({ kind: 'ok', text: `Invoice ${voidTarget.invoice_number} voided.` });
      await load();
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Could not void invoice.' });
    } finally {
      setBusy(false);
    }
  };

  const printReceipt = (inv: LiveInvoiceRow) => {
    // Immutable snapshot: ALWAYS prints the hospital name & logo captured when issued!
    const snapName = inv.hospital_name_snapshot || hospital.hospital_name;
    const snapLogo = inv.logo_url_snapshot || liveLogoUrl || '';
    const bal = computeInvoiceBalance(inv);
    const win = window.open('', '_blank', 'width=520,height=640');
    if (!win) return;
    win.document.write(`<!doctype html><html><head><title>${escapeHtml(inv.receipt_number || inv.invoice_number)}</title>
      <style>body{font-family:Inter,Arial,sans-serif;padding:24px;color:#16132b;font-size:12px}
      h1{font-size:16px;margin:0}dl{margin:16px 0}dt{color:#64748B;font-size:10px;text-transform:uppercase;margin-top:8px}
      dd{margin:2px 0;font-weight:600}.box{border:1px solid #E2E8F0;border-radius:12px;padding:16px}</style></head><body>
      <div class="box">
        <div style="display:flex;align-items:center;gap:10px">
          ${snapLogo ? `<img src="${escapeHtml(snapLogo)}" style="height:36px;width:36px;object-fit:contain"/>` : ''}
          <div><h1>${escapeHtml(snapName)}</h1><p style="margin:2px 0;color:#64748B">${escapeHtml(inv.receipt_number || inv.invoice_number)}</p></div>
        </div>
        <dl>
          <dt>Patient</dt><dd>${escapeHtml(inv.patient_name)} ${inv.patient_mrn ? `(${escapeHtml(inv.patient_mrn)})` : ''}</dd>
          <dt>Service (${escapeHtml(inv.service_date)})</dt><dd>${escapeHtml(inv.service_name)} (${escapeHtml(inv.service_code)})</dd>
          <dt>Base Price</dt><dd>${escapeHtml(currency)} ${Number(inv.amount_etb).toLocaleString()}</dd>
          <dt>Discount / Waiver</dt><dd>${escapeHtml(currency)} ${(Number(inv.discount_etb ?? 0) + Number(inv.waived_etb ?? 0)).toLocaleString()}</dd>
          <dt>Net Total</dt><dd style="font-size:16px">${escapeHtml(currency)} ${bal.toLocaleString()}</dd>
          <dt>Payment Method</dt><dd style="text-transform:uppercase">${escapeHtml(inv.payment_method)}</dd>
          <dt>Status</dt><dd style="text-transform:uppercase">${escapeHtml(inv.status)}</dd>
        </dl>
        <p style="font-size:10px;color:#64748B;margin-top:16px">Issued snapshot preserved — historical receipts never change when hospital settings update.</p>
      </div></body></html>`);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 200);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-[#16132b]">Billing &amp; Cashier</h2>
          <p className="text-xs text-[#64748B]">
            Live effective-dated prices · Enabled methods from Hospital Settings · Discounts routed through Module 4 Approvals
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {enabledMethodIds.map((m) => (
            <span key={m} className="rounded-full border border-[#BBF7D0] bg-[#F0FDF4] px-2.5 py-0.5 text-[11px] font-semibold text-[#15803D]">
              {PAYMENT_METHODS.find((p) => p.value === m)?.label ?? m}
            </span>
          ))}
        </div>
      </div>

      <Notice msg={notice} onClose={() => setNotice(null)} />
      <VisitFeeQueueBanner hospitalId={hospital.id} />
      {error && (
        <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs text-[#DC2626]">
          Couldn&apos;t load billing: {error}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-sm">
          <p className="text-[11px] font-medium text-[#64748B]">Outstanding Balance</p>
          <p className="mt-1 text-xl font-bold text-[#C2410C]">{currency} {summary.unpaidTotal.toLocaleString()}</p>
          <p className="text-[11px] text-[#64748B]">{summary.unpaidCount} unpaid invoice(s)</p>
        </div>
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-sm">
          <p className="text-[11px] font-medium text-[#64748B]">Collected Revenue</p>
          <p className="mt-1 text-xl font-bold text-[#15803D]">{currency} {summary.paidRevenue.toLocaleString()}</p>
          <p className="text-[11px] text-[#64748B]">{summary.paidCount} paid receipt(s)</p>
        </div>
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-sm">
          <p className="text-[11px] font-medium text-[#64748B]">Discount Requests</p>
          <p className="mt-1 text-xl font-bold text-[#582BE8]">
            {discountRequests.filter((r) => ['submitted', 'in_review', 'pending_approval'].includes(r.status)).length}
          </p>
          <p className="text-[11px] text-[#64748B]">Open in Module 4 Approvals</p>
        </div>
      </div>

      {canCreate && (
        <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-[#16132b]">
              <CreditCard className="h-4 w-4 text-[#582BE8]" /> Issue Invoice (Server Tariff)
            </h3>
            <span className="text-xs font-semibold text-[#582BE8]">
              {priceLoading
                ? 'Checking tariff…'
                : effectivePrice !== null
                  ? `Effective price on ${serviceDate}: ${currency} ${effectivePrice.toLocaleString()}`
                  : `No tariff for ${serviceCode} on ${serviceDate}`}
            </span>
          </div>

          <form onSubmit={(e) => void handleIssue(e)} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <select required value={patientId} onChange={(e) => setPatientId(e.target.value)} className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#582BE8] focus:outline-none">
              {patients.length === 0 && <option value="">No registered patients yet</option>}
              {patients.map((p) => (
                <option key={p.id} value={p.id}>{p.full_name} ({p.mrn})</option>
              ))}
            </select>
            <select value={serviceCode} onChange={(e) => setServiceCode(e.target.value)} className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#582BE8] focus:outline-none">
              {serviceOptions.map((s) => (
                <option key={s.service_code} value={s.service_code}>
                  {s.service_name} ({s.effective_amount_etb !== null ? `${currency} ${s.effective_amount_etb}` : 'No price'})
                </option>
              ))}
            </select>
            <input type="date" required value={serviceDate} onChange={(e) => setServiceDate(e.target.value)} className="rounded-xl border border-[#E2E8F0] px-3 py-2 text-xs focus:border-[#582BE8] focus:outline-none" />
            <select value={appointmentId} onChange={(e) => setAppointmentId(e.target.value)} className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#582BE8] focus:outline-none">
              <option value="">No linked visit</option>
              {appointments.filter((a) => !patientId || a.patient_id === patientId).map((a) => (
                <option key={a.id} value={a.id}>{a.appointment_date} {a.scheduled_time} · {a.department}</option>
              ))}
            </select>
            <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs focus:border-[#582BE8] focus:outline-none">
              {enabledMethodIds.map((m) => (
                <option key={m} value={m}>{PAYMENT_METHODS.find((p) => p.value === m)?.label ?? m}</option>
              ))}
            </select>
            <button
              type="submit"
              disabled={busy || effectivePrice === null || !patientId}
              className="inline-flex items-center justify-center gap-1 rounded-xl bg-[#582BE8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4419C6] disabled:bg-[#CBD5E1]"
            >
              <Plus className="h-3.5 w-3.5" /> {busy ? 'Issuing…' : 'Issue Invoice'}
            </button>
          </form>
        </section>
      )}

      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
        <h3 className="mb-3 text-sm font-semibold text-[#16132b]">Invoices &amp; Receipts ({invoices.length})</h3>
        {loading ? (
          <p className="py-10 text-center text-xs text-[#64748B]">Loading live invoices…</p>
        ) : invoices.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#E2E8F0] bg-[#F8F9FD] py-10 text-center text-xs text-[#64748B]">
            No invoices issued yet.
          </div>
        ) : (
          <div className="space-y-2.5">
            {invoices.map((inv) => {
              const meta = INVOICE_STATUS_META[inv.status] ?? INVOICE_STATUS_META.unpaid;
              const balance = computeInvoiceBalance(inv);
              const reqs = requestsForInvoice(inv.id);
              const latestReq = reqs[0];
              return (
                <div key={inv.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-4 py-3 text-xs">
                  <div>
                    <p className="font-semibold text-[#16132b]">
                      {inv.invoice_number} · {inv.patient_name}
                      {inv.patient_mrn && <span className="ml-1 font-mono font-normal text-[#64748B]">({inv.patient_mrn})</span>}
                    </p>
                    <p className="text-[#64748B]">
                      {inv.service_name} · Service date {inv.service_date} · Base {currency} {Number(inv.amount_etb).toLocaleString()}
                      {Number(inv.discount_etb ?? 0) > 0 && ` − Discount ${Number(inv.discount_etb).toLocaleString()}`}
                      {Number(inv.waived_etb ?? 0) > 0 && ` − Waived ${Number(inv.waived_etb).toLocaleString()}`}
                      {inv.receipt_number && ` · ${inv.receipt_number}`}
                    </p>
                    {latestReq && (
                      <p className="mt-0.5 text-[11px] font-medium text-[#582BE8]">
                        Approval {latestReq.request_number}: {latestReq.status.replace(/_/g, ' ')} ({currency} {Number(latestReq.amount_etb ?? 0).toLocaleString()})
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-[#16132b]">{currency} {balance.toLocaleString()}</span>
                    <span
                      className="inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-semibold"
                      style={{ color: meta.color, backgroundColor: meta.bg, borderColor: meta.border }}
                    >
                      {meta.label}
                    </span>
                    <button
                      type="button"
                      onClick={() => printReceipt(inv)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1 font-medium text-[#1E293B]"
                    >
                      <Printer className="h-3 w-3" /> Receipt
                    </button>
                    {canCreate && inv.status === 'unpaid' && (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handlePay(inv)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#15803D] px-2.5 py-1 font-semibold text-white hover:bg-[#166534] disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-3 w-3" /> Take Payment
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDiscountTarget(inv);
                            setDiscountAmount(String(Math.round(balance * 0.1) || ''));
                            setDiscountReason('');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#DDD6FE] bg-[#EEECFE] px-2.5 py-1 font-semibold text-[#582BE8]"
                        >
                          <Percent className="h-3 w-3" /> Request Discount
                        </button>
                      </>
                    )}
                    {canEdit && inv.status === 'unpaid' && (
                      <button
                        type="button"
                        onClick={() => { setVoidTarget(inv); setVoidReason(''); }}
                        className="rounded-lg border border-[#FECACA] bg-white px-2.5 py-1 font-medium text-[#DC2626]"
                      >
                        Void
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Module 4 Discount Approval Modal */}
      {discountTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-2xl">
            <h3 className="text-base font-bold text-[#16132b]">Request Discount via Module 4 Approvals</h3>
            <p className="mt-1 text-xs text-[#64748B]">
              Invoice <strong>{discountTarget.invoice_number}</strong> · Remaining balance: {currency} {computeInvoiceBalance(discountTarget).toLocaleString()}
            </p>
            <div className="mt-4 space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-semibold text-[#1E293B]">Discount amount ({currency})</label>
                <input
                  type="number"
                  min={1}
                  max={computeInvoiceBalance(discountTarget)}
                  value={discountAmount}
                  onChange={(e) => setDiscountAmount(e.target.value)}
                  className="w-full rounded-xl border border-[#E2E8F0] px-3 py-2 focus:border-[#582BE8] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-[#1E293B]">Reason (required)</label>
                <textarea
                  rows={3}
                  value={discountReason}
                  onChange={(e) => setDiscountReason(e.target.value)}
                  placeholder="e.g. Verified financial hardship discount"
                  className="w-full rounded-xl border border-[#E2E8F0] p-2.5 focus:border-[#582BE8] focus:outline-none"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setDiscountTarget(null)} className="rounded-xl border border-[#E2E8F0] px-4 py-2 text-xs font-semibold text-[#1E293B]">Cancel</button>
              <button type="button" disabled={busy} onClick={() => void handleDiscountSubmit()} className="rounded-xl bg-[#582BE8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4419C6] disabled:opacity-50">
                {busy ? 'Submitting…' : 'Send to Approvals'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Void Unpaid Invoice Modal */}
      {voidTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-2xl">
            <h3 className="text-base font-bold text-[#16132b]">Void Unpaid Invoice</h3>
            <p className="mt-1 text-xs text-[#64748B]">Invoice <strong>{voidTarget.invoice_number}</strong>. Voided invoices stay in history and cannot be reopened.</p>
            <textarea
              rows={3}
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              placeholder="Reason required (min 5 characters)…"
              className="mt-3 w-full rounded-xl border border-[#E2E8F0] p-2.5 text-xs focus:border-[#582BE8] focus:outline-none"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setVoidTarget(null)} className="rounded-xl border border-[#E2E8F0] px-4 py-2 text-xs font-semibold text-[#1E293B]">Cancel</button>
              <button type="button" disabled={busy || voidReason.trim().length < 5} onClick={() => void handleVoidSubmit()} className="rounded-xl bg-[#DC2626] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
                Confirm Void
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
