import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Lock,
  Plus,
  Search,
  UserPlus,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { loadLiveOverviewCounts, type LiveAppointmentView } from '../core/coreApi';
import { loadLiveLabCounts } from '../laboratory/laboratoryApi';
import type {
  OnboardingConfiguration,
  OnboardingHospital,
  RoleTemplate,
} from '../lib/onboarding/types';
import {
  CAPABILITY_GROUPS,
  NOTIFICATION_CHANNELS,
  NOTIFICATION_EVENTS,
  PAYMENT_METHODS,
} from '../lib/onboarding/options';
import {
  getActiveWorkflows,
  getEnabledServiceSet,
  getModuleName,
  getTotalBeds,
  hasCap,
  resolveRoleLabel,
  roleCanAccessModule,
} from './configEngine';
import type {
  ApprovalRequest,
  AppointmentRecord,
  HmsStoreData,
  InvoiceRecord,
  PatientRecord,
  StaffMember,
} from './hmsStore';

import AlertLimitsCard from '../nurse/AlertLimitsCard';
import type {
  ModuleCatalogItem,
  ModulePermissionSet,
  ModulePlanInfo,
} from '../lib/modules/catalogue';

export interface HmsPageProps {
  hospital: OnboardingHospital;
  config: OnboardingConfiguration;
  activeBranchId: string;
  activeRole: RoleTemplate | null;
  store: HmsStoreData;
  updateStore: (updater: (prev: HmsStoreData) => HmsStoreData) => void;
  onSelectModule: (id: string) => void;
  effectivePermissions?: Record<string, ModulePermissionSet>;
  plan?: ModulePlanInfo;
  catalogue?: ModuleCatalogItem[];
  currentUserId?: string;
  currentUserName?: string;
  liveLogoUrl?: string;
  liveBrandColor?: string;
}

function Card({
  title,
  subtitle,
  action,
  children,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-[#e7e3f3] bg-white p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-[#16132b]">{title}</h3>
          {subtitle && <p className="mt-0.5 text-xs text-[#6b6485]">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function Kpi({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="rounded-2xl border border-[#e7e3f3] bg-white p-4 shadow-sm">
      <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#7c7696]">{label}</p>
      <p className="mt-1.5 text-2xl font-bold text-[#16132b]">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-[#6b6485]">{hint}</p>}
    </div>
  );
}

function Badge({
  children,
  tone = 'purple',
}: {
  children: React.ReactNode;
  tone?: 'purple' | 'green' | 'amber' | 'red' | 'slate';
}) {
  const cls =
    tone === 'green'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : tone === 'amber'
        ? 'bg-amber-50 text-amber-700 border-amber-200'
        : tone === 'red'
          ? 'bg-red-50 text-red-700 border-red-200'
          : tone === 'slate'
            ? 'bg-slate-100 text-slate-700 border-slate-200'
            : 'bg-[#f4f1fd] text-[#4620c4] border-[#ddd5fa]';
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${cls}`}>
      {children}
    </span>
  );
}

export function NoAccessView({ moduleId, reason }: { moduleId: string; reason: 'disabled' | 'role' }) {
  return (
    <div className="mx-auto mt-10 max-w-md rounded-2xl border border-[#e7e3f3] bg-white p-8 text-center shadow-sm">
      <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
        <Lock className="h-6 w-6" />
      </span>
      <h2 className="mt-4 text-lg font-bold text-[#16132b]">No access</h2>
      <p className="mt-2 text-sm text-[#6b6485]">
        {reason === 'disabled'
          ? `${getModuleName(moduleId)} is not enabled for this hospital.`
          : `Your current role does not have permission to open ${getModuleName(moduleId)}.`}
      </p>
    </div>
  );
}

export function DashboardPage({ hospital, config, activeBranchId, activeRole, store, onSelectModule, effectivePermissions }: HmsPageProps) {
  const enabled = getEnabledServiceSet(config);
  const branches = config.organization?.branches ?? [];
  const activeBranch = branches.find((b) => b.id === activeBranchId);
  const [live, setLive] = useState<{
    totalPatients: number;
    admittedPatients: number;
    appointments: LiveAppointmentView[];
    waitingCount: number;
    unpaidCount: number;
    unpaidTotal: number;
    pendingApprovals: number;
  }>({
    totalPatients: 0,
    admittedPatients: 0,
    appointments: [],
    waitingCount: 0,
    unpaidCount: 0,
    unpaidTotal: 0,
    pendingApprovals: 0,
  });

  const [liveLabs, setLiveLabs] = useState({ totalOrders: 0, pendingOrders: 0, openCriticals: 0 });

  useEffect(() => {
    const refresh = () => {
      void loadLiveOverviewCounts(hospital.id, activeBranchId).then(setLive).catch(() => undefined);
      void loadLiveLabCounts(hospital.id, activeBranchId).then(setLiveLabs).catch(() => undefined);
    };
    refresh();
    const ch = supabase
      .channel(`dash-live-${hospital.id}-${activeBranchId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'clinical_patients', filter: `hospital_id=eq.${hospital.id}` }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'clinical_appointments', filter: `hospital_id=eq.${hospital.id}` }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'billing_invoices', filter: `hospital_id=eq.${hospital.id}` }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'approval_requests', filter: `hospital_id=eq.${hospital.id}` }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'lab_orders', filter: `hospital_id=eq.${hospital.id}` }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'critical_notifications', filter: `hospital_id=eq.${hospital.id}` }, refresh)
      .subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [activeBranchId, hospital.id]);

  const pendingLabs = liveLabs.pendingOrders;
  const pendingRx = store.prescriptions.filter((r) => r.status === 'Pending').length;
  const totalBeds = getTotalBeds(config);
  const occupiedBeds = Object.values(store.wardOccupancy).reduce((a, b) => a + b, 0);
  const lowStock = store.stock.filter((s) => s.qty <= s.reorderLevel).length;
  const currency = config.finance?.currency ?? 'ETB';

  const canSee = (id: string) =>
    effectivePermissions ? Boolean(effectivePermissions[id]?.view) : roleCanAccessModule(id, activeRole, config);
  const canCreatePatient = effectivePermissions
    ? Boolean(effectivePermissions.patient_registration?.create)
    : hasCap(activeRole, 'registerPatients');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#6b6485]">
            {config.identity?.officialName || hospital.hospital_name}
            {activeBranch ? ` · ${activeBranch.name}` : ''}
          </p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-[#16132b]">
            {activeRole ? `${activeRole.name} Workspace` : 'Hospital Dashboard'}
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {canSee('patient_registration') && canCreatePatient && (
            <button
              type="button"
              onClick={() => onSelectModule('patient_registration')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#582BE8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4620C4]"
            >
              <Plus className="h-3.5 w-3.5" /> Register Patient
            </button>
          )}
          {canSee('appointments') && (
            <button
              type="button"
              onClick={() => onSelectModule('appointments')}
              className="rounded-xl border border-[#ddd5fa] bg-white px-4 py-2 text-xs font-semibold text-[#4620c4] hover:bg-[#f4f1fd]"
            >
              Open Queue
            </button>
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {canSee('patient_registration') && (
          <Kpi label="Registered Patients" value={live.totalPatients} hint={`${live.admittedPatients} currently admitted`} />
        )}
        {canSee('appointments') && (
          <Kpi label="Waiting in Queue" value={live.waitingCount} hint={`${live.appointments.length} total scheduled`} />
        )}
        {canSee('inpatient') && (
          <Kpi label="Inpatient Beds" value={`${occupiedBeds} / ${totalBeds}`} hint="Occupied across active wards" />
        )}
        {canSee('laboratory') && (
          <Kpi
            label="Pending Lab Orders"
            value={pendingLabs}
            hint={liveLabs.openCriticals > 0 ? `${liveLabs.openCriticals} critical unacknowledged` : 'Awaiting processing or verification'}
          />
        )}
        {canSee('pharmacy') && (
          <Kpi label="Pending Prescriptions" value={pendingRx} hint="Ready for dispensing" />
        )}
        {canSee('billing') && (
          <Kpi
            label="Outstanding Bills"
            value={`${currency} ${live.unpaidTotal.toLocaleString()}`}
            hint={`${live.unpaidCount} unpaid invoice(s)`}
          />
        )}
        {canSee('inventory') && (
          <Kpi label="Low Stock Alerts" value={lowStock} hint={`${store.stock.length} tracked items`} />
        )}
        <Kpi label="Pending Approvals" value={live.pendingApprovals} hint="Items waiting in Approvals" />
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        {canSee('appointments') && (
          <Card
            title="Live Queue"
            subtitle="Today's patient flow"
            action={
              <button type="button" onClick={() => onSelectModule('appointments')} className="text-xs font-semibold text-[#582BE8] hover:underline">
                View all
              </button>
            }
          >
            <div className="space-y-2.5">
              {live.appointments.length === 0 ? (
                <p className="text-xs text-[#6b6485]">No patients queued yet.</p>
              ) : (
                live.appointments.slice(0, 4).map((apt) => (
                  <div key={apt.id} className="flex items-center justify-between gap-2 rounded-xl border border-[#f0ecf8] bg-[#faf9fd] px-3 py-2.5 text-xs">
                    <div>
                      <p className="font-semibold text-[#16132b]">{apt.patient?.full_name ?? 'Patient'}</p>
                      <p className="text-[#6b6485]">{apt.department} · {apt.appointment_date} {apt.scheduled_time}</p>
                    </div>
                    <Badge tone={apt.status === 'with_doctor' ? 'green' : apt.status === 'called' ? 'amber' : 'purple'}>
                      {apt.status.replace(/_/g, ' ')}
                    </Badge>
                  </div>
                ))
              )}
            </div>
          </Card>
        )}

        {canSee('inpatient') && enabled.has('inpatient') && (
          <Card
            title="Ward Status"
            subtitle="Active inpatient capacity"
            action={
              <button type="button" onClick={() => onSelectModule('inpatient')} className="text-xs font-semibold text-[#582BE8] hover:underline">
                Manage wards
              </button>
            }
          >
            <div className="space-y-3">
              {(config.services?.details?.inpatient?.wards ?? []).map((ward) => {
                const cap = Number(ward.beds) || 0;
                const occ = store.wardOccupancy[ward.id] ?? 0;
                const pct = cap > 0 ? Math.round((occ / cap) * 100) : 0;
                return (
                  <div key={ward.id} className="text-xs">
                    <div className="mb-1 flex justify-between">
                      <span className="font-semibold text-[#16132b]">{ward.name}</span>
                      <span className="text-[#6b6485]">{occ} / {cap} beds</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-[#efeaf9]">
                      <div className="h-full rounded-full bg-[#582BE8]" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        )}

        <Card title="Departments" subtitle={activeBranch ? activeBranch.name : 'All hospital departments'}>
          <div className="flex flex-wrap gap-2">
            {(config.organization?.departments ?? [])
              .filter((d) => activeBranchId === 'all' || !d.branchIds?.length || d.branchIds.includes(activeBranchId))
              .map((dept) => (
                <Badge key={dept.id} tone="slate">{dept.name}</Badge>
              ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

export function PatientsPage({ config, activeBranchId, activeRole, store, updateStore }: HmsPageProps) {
  const [query, setQuery] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [fullName, setFullName] = useState('');
  const [age, setAge] = useState('30');
  const [sex, setSex] = useState<'Female' | 'Male'>('Female');
  const [phone, setPhone] = useState('');
  const depts = config.organization?.departments ?? [];
  const branches = config.organization?.branches ?? [];
  const [department, setDepartment] = useState(depts[0]?.name ?? 'General Medicine');
  const canRegister = hasCap(activeRole, 'registerPatients');

  const filtered = store.patients.filter((p) => {
    const matchBranch = activeBranchId === 'all' || p.branchId === activeBranchId;
    const q = query.toLowerCase().trim();
    const matchQ = !q || p.fullName.toLowerCase().includes(q) || p.mrn.toLowerCase().includes(q);
    return matchBranch && matchQ;
  });

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) return;
    const nextNum = 10025 + store.patients.length;
    const record: PatientRecord = {
      id: `pt-${Date.now()}`,
      mrn: `MRN-${nextNum}`,
      fullName: fullName.trim(),
      age: Number(age) || 30,
      sex,
      phone: phone.trim() || '—',
      department,
      branchId: activeBranchId === 'all' ? (branches[0]?.id ?? 'main') : activeBranchId,
      status: 'Active',
      registeredAt: new Date().toISOString(),
    };
    updateStore((prev) => ({ ...prev, patients: [record, ...prev.patients] }));
    setFullName('');
    setPhone('');
    setShowForm(false);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-[#16132b]">Patients</h2>
          <p className="text-xs text-[#6b6485]">{filtered.length} patient record(s)</p>
        </div>
        {canRegister && (
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#582BE8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4620C4]"
          >
            <UserPlus className="h-4 w-4" /> Register Patient
          </button>
        )}
      </div>

      {showForm && canRegister && (
        <Card title="New Patient Registration">
          <form onSubmit={handleAdd} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <input required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Full name" className="rounded-xl border border-[#ddd5fa] px-3 py-2 text-sm outline-none focus:border-[#582BE8]" />
            <input type="number" min={0} max={120} value={age} onChange={(e) => setAge(e.target.value)} placeholder="Age" className="rounded-xl border border-[#ddd5fa] px-3 py-2 text-sm outline-none focus:border-[#582BE8]" />
            <select value={sex} onChange={(e) => setSex(e.target.value as 'Female' | 'Male')} className="rounded-xl border border-[#ddd5fa] px-3 py-2 text-sm outline-none focus:border-[#582BE8]">
              <option value="Female">Female</option>
              <option value="Male">Male</option>
            </select>
            <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone (+251...)" className="rounded-xl border border-[#ddd5fa] px-3 py-2 text-sm outline-none focus:border-[#582BE8]" />
            <div className="flex gap-2">
              <select value={department} onChange={(e) => setDepartment(e.target.value)} className="min-w-0 flex-1 rounded-xl border border-[#ddd5fa] px-2.5 py-2 text-sm outline-none focus:border-[#582BE8]">
                {(depts.length ? depts : [{ id: 'g', name: 'General Medicine' }]).map((d) => (
                  <option key={d.id} value={d.name}>{d.name}</option>
                ))}
              </select>
              <button type="submit" className="rounded-xl bg-[#582BE8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4620C4]">Save</button>
            </div>
          </form>
        </Card>
      )}

      <Card
        title="Patient Directory"
        action={
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8c86a8]" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name or MRN…"
              className="rounded-xl border border-[#e3dff0] bg-[#faf9fd] py-1.5 pl-8 pr-3 text-xs outline-none focus:border-[#582BE8]"
            />
          </div>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#efecf7] text-[10px] uppercase tracking-[0.08em] text-[#7c7696]">
                <th className="py-2.5 pr-3">MRN</th>
                <th className="py-2.5 pr-3">Patient</th>
                <th className="py-2.5 pr-3">Sex / Age</th>
                <th className="py-2.5 pr-3">Phone</th>
                <th className="py-2.5 pr-3">Department</th>
                <th className="py-2.5">Status</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => (
                <tr key={p.id} className="border-b border-[#f5f2fb]">
                  <td className="py-3 pr-3 font-mono font-medium text-[#582BE8]">{p.mrn}</td>
                  <td className="py-3 pr-3 font-semibold text-[#16132b]">{p.fullName}</td>
                  <td className="py-3 pr-3 text-[#6b6485]">{p.sex} · {p.age}</td>
                  <td className="py-3 pr-3 text-[#6b6485]">{p.phone}</td>
                  <td className="py-3 pr-3 text-[#6b6485]">{p.department}</td>
                  <td className="py-3">
                    <Badge tone={p.status === 'Admitted' ? 'amber' : p.status === 'Active' ? 'green' : 'slate'}>{p.status}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

export function AppointmentsQueuePage({ config, activeBranchId, activeRole, store, updateStore }: HmsPageProps) {
  const [patientName, setPatientName] = useState('');
  const [time, setTime] = useState('11:00 AM');
  const depts = config.organization?.departments ?? [];
  const branches = config.organization?.branches ?? [];
  const [department, setDepartment] = useState(depts[0]?.name ?? 'General Medicine');
  const canManage = hasCap(activeRole, 'manageAppointments') || hasCap(activeRole, 'editClinical');

  const items = store.appointments.filter((a) => activeBranchId === 'all' || a.branchId === activeBranchId);

  const cycleStatus = (apt: AppointmentRecord, next: AppointmentRecord['queueStatus']) => {
    updateStore((prev) => ({
      ...prev,
      appointments: prev.appointments.map((x) => (x.id === apt.id ? { ...x, queueStatus: next } : x)),
    }));
  };

  const addAppointment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!patientName.trim()) return;
    const item: AppointmentRecord = {
      id: `apt-${Date.now()}`,
      patientName: patientName.trim(),
      mrn: 'WALK-IN',
      department,
      provider: 'Assigned Clinician',
      time,
      branchId: activeBranchId === 'all' ? (branches[0]?.id ?? 'main') : activeBranchId,
      queueStatus: 'Waiting',
    };
    updateStore((prev) => ({ ...prev, appointments: [item, ...prev.appointments] }));
    setPatientName('');
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold text-[#16132b]">Appointments & Queue</h2>
        <p className="text-xs text-[#6b6485]">
          {config.services?.details?.appointments?.selfBooking ? 'Patient self-booking is enabled via the CuraNet Patient App.' : 'Managed by hospital staff.'}
        </p>
      </div>

      {canManage && (
        <Card title="Add to Queue / Schedule">
          <form onSubmit={addAppointment} className="grid gap-3 sm:grid-cols-4">
            <input required value={patientName} onChange={(e) => setPatientName(e.target.value)} placeholder="Patient name" className="rounded-xl border border-[#ddd5fa] px-3 py-2 text-sm outline-none focus:border-[#582BE8]" />
            <select value={department} onChange={(e) => setDepartment(e.target.value)} className="rounded-xl border border-[#ddd5fa] px-3 py-2 text-sm outline-none focus:border-[#582BE8]">
              {(depts.length ? depts : [{ id: 'g', name: 'General Medicine' }]).map((d) => (
                <option key={d.id} value={d.name}>{d.name}</option>
              ))}
            </select>
            <input value={time} onChange={(e) => setTime(e.target.value)} placeholder="Time" className="rounded-xl border border-[#ddd5fa] px-3 py-2 text-sm outline-none focus:border-[#582BE8]" />
            <button type="submit" className="rounded-xl bg-[#582BE8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4620C4]">Add to Queue</button>
          </form>
        </Card>
      )}

      <Card title="Active Queue">
        <div className="space-y-2.5">
          {items.map((apt) => (
            <div key={apt.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#eeeaf8] bg-[#faf9fd] px-4 py-3 text-xs">
              <div>
                <p className="font-semibold text-[#16132b]">{apt.patientName} <span className="font-mono font-normal text-[#8c86a8]">({apt.mrn})</span></p>
                <p className="text-[#6b6485]">{apt.department} · {apt.provider} · {apt.time}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={apt.queueStatus === 'Completed' ? 'green' : apt.queueStatus === 'In Care' ? 'purple' : apt.queueStatus === 'Triage' ? 'amber' : 'slate'}>
                  {apt.queueStatus}
                </Badge>
                {canManage && apt.queueStatus === 'Waiting' && (
                  <button type="button" onClick={() => cycleStatus(apt, 'Triage')} className="rounded-lg border border-amber-200 bg-white px-2.5 py-1 font-medium text-amber-700 hover:bg-amber-50">Move to Triage</button>
                )}
                {canManage && (apt.queueStatus === 'Waiting' || apt.queueStatus === 'Triage') && (
                  <button type="button" onClick={() => cycleStatus(apt, 'In Care')} className="rounded-lg bg-[#582BE8] px-2.5 py-1 font-medium text-white hover:bg-[#4620C4]">Start Care</button>
                )}
                {canManage && apt.queueStatus === 'In Care' && (
                  <button type="button" onClick={() => cycleStatus(apt, 'Completed')} className="rounded-lg bg-emerald-600 px-2.5 py-1 font-medium text-white hover:bg-emerald-700">Complete</button>
                )}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

export function LaboratoryPage({ config, activeRole, store, updateStore }: HmsPageProps) {
  const sections = config.services?.details?.laboratory?.sections ?? ['General Lab'];
  const [patientName, setPatientName] = useState('');
  const [test, setTest] = useState('');
  const [section, setSection] = useState(sections[0]);
  const canRelease = hasCap(activeRole, 'releaseResults');
  const canOrder = hasCap(activeRole, 'editClinical') || canRelease;

  const addOrder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!patientName.trim() || !test.trim()) return;
    updateStore((prev) => ({
      ...prev,
      labOrders: [
        { id: `LAB-${403 + prev.labOrders.length}`, patientName: patientName.trim(), mrn: 'NEW', section, test: test.trim(), priority: 'Routine', status: 'Ordered' },
        ...prev.labOrders,
      ],
    }));
    setPatientName('');
    setTest('');
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold text-[#16132b]">Laboratory</h2>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {sections.map((s) => <Badge key={s}>{s}</Badge>)}
        </div>
      </div>

      {canOrder && (
        <Card title="New Lab Order">
          <form onSubmit={addOrder} className="grid gap-3 sm:grid-cols-4">
            <input required value={patientName} onChange={(e) => setPatientName(e.target.value)} placeholder="Patient name" className="rounded-xl border border-[#ddd5fa] px-3 py-2 text-sm outline-none focus:border-[#582BE8]" />
            <input required value={test} onChange={(e) => setTest(e.target.value)} placeholder="Test name (e.g. Malaria RDT)" className="rounded-xl border border-[#ddd5fa] px-3 py-2 text-sm outline-none focus:border-[#582BE8]" />
            <select value={section} onChange={(e) => setSection(e.target.value)} className="rounded-xl border border-[#ddd5fa] px-3 py-2 text-sm outline-none focus:border-[#582BE8]">
              {sections.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <button type="submit" className="rounded-xl bg-[#582BE8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4620C4]">Create Order</button>
          </form>
        </Card>
      )}

      <Card title="Order Queue">
        <div className="space-y-2.5">
          {store.labOrders.map((order) => (
            <div key={order.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#eeeaf8] bg-[#faf9fd] px-4 py-3 text-xs">
              <div>
                <p className="font-semibold text-[#16132b]">{order.id} · {order.test}</p>
                <p className="text-[#6b6485]">{order.patientName} ({order.mrn}) · {order.section}</p>
                {order.result && <p className="mt-1 font-medium text-emerald-700">Result: {order.result}</p>}
              </div>
              <div className="flex items-center gap-2">
                <Badge tone={order.priority === 'Urgent' || order.priority === 'STAT' ? 'red' : 'slate'}>{order.priority}</Badge>
                <Badge tone={order.status === 'Released' ? 'green' : order.status === 'Processing' ? 'amber' : 'purple'}>{order.status}</Badge>
                {canRelease && order.status === 'Ordered' && (
                  <button
                    type="button"
                    onClick={() => updateStore((prev) => ({ ...prev, labOrders: prev.labOrders.map((x) => (x.id === order.id ? { ...x, status: 'Processing' } : x)) }))}
                    className="rounded-lg border border-[#ddd5fa] bg-white px-2.5 py-1 font-medium text-[#4620c4]"
                  >
                    Start
                  </button>
                )}
                {canRelease && order.status !== 'Released' && (
                  <button
                    type="button"
                    onClick={() => updateStore((prev) => ({ ...prev, labOrders: prev.labOrders.map((x) => (x.id === order.id ? { ...x, status: 'Released', result: 'Verified & within normal range' } : x)) }))}
                    className="rounded-lg bg-emerald-600 px-2.5 py-1 font-medium text-white hover:bg-emerald-700"
                  >
                    Release Result
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

export function ImagingPage({ config, activeRole, store, updateStore }: HmsPageProps) {
  const modalities = config.services?.details?.imaging?.modalities ?? ['X-ray'];
  const canRelease = hasCap(activeRole, 'releaseResults');

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold text-[#16132b]">Imaging & Radiology</h2>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {modalities.map((m) => <Badge key={m}>{m}</Badge>)}
        </div>
      </div>

      <Card title="Radiology Worklist">
        <div className="space-y-2.5">
          {store.imagingOrders.map((order) => (
            <div key={order.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#eeeaf8] bg-[#faf9fd] px-4 py-3 text-xs">
              <div>
                <p className="font-semibold text-[#16132b]">{order.id} · {order.study}</p>
                <p className="text-[#6b6485]">{order.patientName} · {order.modality}</p>
                {order.report && <p className="mt-1 font-medium text-emerald-700">{order.report}</p>}
              </div>
              <div className="flex items-center gap-2">
                <Badge tone={order.status === 'Reported' ? 'green' : 'purple'}>{order.status}</Badge>
                {canRelease && order.status !== 'Reported' && (
                  <button
                    type="button"
                    onClick={() => updateStore((prev) => ({ ...prev, imagingOrders: prev.imagingOrders.map((x) => (x.id === order.id ? { ...x, status: 'Reported', report: 'Findings signed off by radiology.' } : x)) }))}
                    className="rounded-lg bg-emerald-600 px-2.5 py-1 font-medium text-white hover:bg-emerald-700"
                  >
                    Sign Off Report
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

export function PharmacyPage({ config, activeRole, store, updateStore }: HmsPageProps) {
  const canDispense = hasCap(activeRole, 'dispenseMedication');
  const controlledOn = Boolean(config.services?.details?.pharmacy?.controlledRegister);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold text-[#16132b]">Pharmacy</h2>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {(config.services?.details?.pharmacy?.locations ?? ['Main Pharmacy']).map((loc) => <Badge key={loc}>{loc}</Badge>)}
          {config.services?.details?.pharmacy?.afterHours && <Badge tone="green">After-hours Open</Badge>}
          {controlledOn && <Badge tone="amber">Controlled Register Active</Badge>}
        </div>
      </div>

      <Card title="Dispensing Queue">
        <div className="space-y-2.5">
          {store.prescriptions.map((rx) => (
            <div key={rx.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#eeeaf8] bg-[#faf9fd] px-4 py-3 text-xs">
              <div>
                <p className="font-semibold text-[#16132b]">{rx.medication} <span className="font-normal text-[#6b6485]">· {rx.dosage}</span></p>
                <p className="text-[#6b6485]">{rx.patientName} ({rx.mrn}) · {rx.location}</p>
              </div>
              <div className="flex items-center gap-2">
                {rx.controlled && <Badge tone="amber">Controlled</Badge>}
                <Badge tone={rx.status === 'Dispensed' ? 'green' : 'purple'}>{rx.status}</Badge>
                {canDispense && rx.status === 'Pending' && (
                  <button
                    type="button"
                    onClick={() => updateStore((prev) => ({ ...prev, prescriptions: prev.prescriptions.map((x) => (x.id === rx.id ? { ...x, status: 'Dispensed' } : x)) }))}
                    className="rounded-lg bg-[#582BE8] px-3 py-1 font-medium text-white hover:bg-[#4620C4]"
                  >
                    Dispense
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

export function InpatientPage({ config, activeRole, store, updateStore }: HmsPageProps) {
  const wards = config.services?.details?.inpatient?.wards ?? [];
  const canEdit = hasCap(activeRole, 'editClinical');

  const adjustBed = (wardId: string, maxBeds: number, delta: number) => {
    updateStore((prev) => {
      const current = prev.wardOccupancy[wardId] ?? 0;
      const next = Math.max(0, Math.min(maxBeds, current + delta));
      return { ...prev, wardOccupancy: { ...prev.wardOccupancy, [wardId]: next } };
    });
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold text-[#16132b]">Inpatient & Wards</h2>
        <p className="text-xs text-[#6b6485]">Live ward occupancy and admissions across {wards.length} ward(s).</p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {wards.map((w) => {
          const cap = Number(w.beds) || 0;
          const occ = store.wardOccupancy[w.id] ?? 0;
          const pct = cap > 0 ? Math.round((occ / cap) * 100) : 0;
          return (
            <Card key={w.id} title={w.name} subtitle={`Department: ${w.department || 'General'} · ${occ} of ${cap} beds occupied`}>
              <div className="mb-4 h-2.5 overflow-hidden rounded-full bg-[#efeaf9]">
                <div className="h-full rounded-full bg-[#582BE8] transition-all" style={{ width: `${pct}%` }} />
              </div>
              {canEdit && (
                <div className="flex gap-2">
                  <button type="button" onClick={() => adjustBed(w.id, cap, 1)} className="rounded-lg bg-[#582BE8] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4620C4]">Admit Patient</button>
                  <button type="button" onClick={() => adjustBed(w.id, cap, -1)} className="rounded-lg border border-[#ddd5fa] bg-white px-3 py-1.5 text-xs font-semibold text-[#4620c4] hover:bg-[#f4f1fd]">Discharge</button>
                </div>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
}

export function BillingPage({ config, activeRole, store, updateStore }: HmsPageProps) {
  const currency = config.finance?.currency ?? 'ETB';
  const taxRate = config.finance?.taxEnabled ? Number(config.finance.taxRate) || 0 : 0;
  const methods = config.finance?.paymentMethods ?? ['cash'];
  const canPay = hasCap(activeRole, 'processPayments') || hasCap(activeRole, 'manageFinancial');
  const canDiscount = hasCap(activeRole, 'applyDiscounts') || hasCap(activeRole, 'manageFinancial');
  const [patientName, setPatientName] = useState('');
  const [description, setDescription] = useState('');
  const [subtotal, setSubtotal] = useState('500');
  const [notice, setNotice] = useState<string | null>(null);

  const createInvoice = (e: React.FormEvent) => {
    e.preventDefault();
    if (!patientName.trim() || !description.trim()) return;
    const sub = Math.max(0, Number(subtotal) || 0);
    const tax = Math.round((sub * taxRate) / 100);
    const inv: InvoiceRecord = {
      id: `INV-${803 + store.invoices.length}`,
      patientName: patientName.trim(),
      mrn: 'BILLING',
      description: description.trim(),
      subtotal: sub,
      tax,
      discount: 0,
      total: sub + tax,
      method: methods[0] ?? 'cash',
      status: 'Pending',
      createdAt: new Date().toISOString(),
    };
    updateStore((prev) => ({ ...prev, invoices: [inv, ...prev.invoices] }));
    setPatientName('');
    setDescription('');
  };

  const requestDiscount = (inv: InvoiceRecord) => {
    const rule = config.workflows?.items?.discountsRefunds;
    const hasReviewer = Boolean(rule?.reviewer && rule.reviewer !== 'none');
    const req: ApprovalRequest = {
      id: `REQ-${Date.now().toString().slice(-5)}`,
      workflowId: 'discountsRefunds',
      title: `Discount request for ${inv.id} (${inv.patientName})`,
      amount: Math.round(inv.subtotal * 0.15),
      note: '15% financial hardship discount',
      requestedByRoleId: activeRole?.id ?? 'finance_officer',
      stage: rule?.template === 'auto' ? 'approved' : hasReviewer ? 'pending_review' : 'pending_approval',
      createdAt: new Date().toISOString(),
      history: [`Requested by ${activeRole?.name ?? 'Staff'}`],
    };
    updateStore((prev) => ({
      ...prev,
      approvals: [req, ...prev.approvals],
      invoices: prev.invoices.map((x) => (x.id === inv.id ? { ...x, status: 'Discount Pending' } : x)),
    }));
    setNotice(`Discount request ${req.id} sent to Approvals (${req.stage === 'pending_review' ? resolveRoleLabel(rule?.reviewer ?? '', config) : resolveRoleLabel(rule?.approver ?? '', config)}).`);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-[#16132b]">Billing & Cashier</h2>
          <p className="text-xs text-[#6b6485]">
            Currency: {currency} · Tax: {config.finance?.taxEnabled ? `${taxRate}%` : 'Exempt'} · Cash points: {config.services?.details?.billing?.cashPoints ?? 1}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {methods.map((m) => (
            <Badge key={m} tone="green">{PAYMENT_METHODS.find((p) => p.value === m)?.label ?? m}</Badge>
          ))}
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-[#ddd5fa] bg-[#f4f1fd] px-4 py-2.5 text-xs font-medium text-[#4620c4]">
          {notice}
        </div>
      )}

      {canPay && (
        <Card title="Create Invoice">
          <form onSubmit={createInvoice} className="grid gap-3 sm:grid-cols-4">
            <input required value={patientName} onChange={(e) => setPatientName(e.target.value)} placeholder="Patient name" className="rounded-xl border border-[#ddd5fa] px-3 py-2 text-sm outline-none focus:border-[#582BE8]" />
            <input required value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Service description" className="rounded-xl border border-[#ddd5fa] px-3 py-2 text-sm outline-none focus:border-[#582BE8]" />
            <input type="number" min={0} value={subtotal} onChange={(e) => setSubtotal(e.target.value)} placeholder={`Amount (${currency})`} className="rounded-xl border border-[#ddd5fa] px-3 py-2 text-sm outline-none focus:border-[#582BE8]" />
            <button type="submit" className="rounded-xl bg-[#582BE8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4620C4]">Issue Invoice</button>
          </form>
        </Card>
      )}

      <Card title="Invoices">
        <div className="space-y-2.5">
          {store.invoices.map((inv) => (
            <div key={inv.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#eeeaf8] bg-[#faf9fd] px-4 py-3 text-xs">
              <div>
                <p className="font-semibold text-[#16132b]">{inv.id} · {inv.patientName}</p>
                <p className="text-[#6b6485]">{inv.description} · Subtotal {currency} {inv.subtotal}{inv.tax > 0 ? ` + Tax ${inv.tax}` : ''}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-[#16132b]">{currency} {inv.total.toLocaleString()}</span>
                <Badge tone={inv.status === 'Paid' ? 'green' : inv.status === 'Discount Pending' ? 'amber' : 'purple'}>{inv.status}</Badge>
                {canPay && inv.status !== 'Paid' && (
                  <button
                    type="button"
                    onClick={() => updateStore((prev) => ({ ...prev, invoices: prev.invoices.map((x) => (x.id === inv.id ? { ...x, status: 'Paid' } : x)) }))}
                    className="rounded-lg bg-emerald-600 px-2.5 py-1 font-medium text-white hover:bg-emerald-700"
                  >
                    Mark Paid
                  </button>
                )}
                {canDiscount && inv.status === 'Pending' && (
                  <button
                    type="button"
                    onClick={() => requestDiscount(inv)}
                    className="rounded-lg border border-[#ddd5fa] bg-white px-2.5 py-1 font-medium text-[#4620c4] hover:bg-[#f4f1fd]"
                  >
                    Request Discount
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

export function InventoryPage({ config, activeRole, store, updateStore }: HmsPageProps) {
  const canManage = hasCap(activeRole, 'manageInventory');
  const trackBatches = Boolean(config.services?.details?.inventory?.trackBatches);
  const trackExpiry = Boolean(config.services?.details?.inventory?.trackExpiry);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold text-[#16132b]">Inventory & Stores</h2>
        <p className="text-xs text-[#6b6485]">
          {config.services?.details?.inventory?.storeCount ?? 1} store(s) · Batch tracking: {trackBatches ? 'On' : 'Off'} · Expiry tracking: {trackExpiry ? 'On' : 'Off'}
        </p>
      </div>
      <Card title="Stock Items">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[580px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#efecf7] text-[10px] uppercase tracking-[0.08em] text-[#7c7696]">
                <th className="py-2 pr-3">Item</th>
                <th className="py-2 pr-3">Category</th>
                {trackBatches && <th className="py-2 pr-3">Batch</th>}
                {trackExpiry && <th className="py-2 pr-3">Expiry</th>}
                <th className="py-2 pr-3">Quantity</th>
                <th className="py-2">Action</th>
              </tr>
            </thead>
            <tbody>
              {store.stock.map((s) => (
                <tr key={s.id} className="border-b border-[#f5f2fb]">
                  <td className="py-3 pr-3 font-semibold text-[#16132b]">{s.name}</td>
                  <td className="py-3 pr-3 text-[#6b6485]">{s.category}</td>
                  {trackBatches && <td className="py-3 pr-3 font-mono text-[#6b6485]">{s.batch}</td>}
                  {trackExpiry && <td className="py-3 pr-3 text-[#6b6485]">{s.expiry}</td>}
                  <td className="py-3 pr-3">
                    <Badge tone={s.qty <= s.reorderLevel ? 'red' : 'green'}>{s.qty} {s.unit}</Badge>
                  </td>
                  <td className="py-3">
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => updateStore((prev) => ({ ...prev, stock: prev.stock.map((x) => (x.id === s.id ? { ...x, qty: x.qty + 50 } : x)) }))}
                        className="rounded-lg border border-[#ddd5fa] bg-white px-2.5 py-1 font-medium text-[#4620c4] hover:bg-[#f4f1fd]"
                      >
                        +50 Receive
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

export function ApprovalsPage({ config, activeRole, store, updateStore }: HmsPageProps) {
  const activeWorkflows = useMemo(() => getActiveWorkflows(config), [config]);
  const [selectedId, setSelectedId] = useState(activeWorkflows[0]?.id ?? '');
  const [amount, setAmount] = useState('1000');
  const [note, setNote] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const currency = config.finance?.currency ?? 'ETB';

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const wf = activeWorkflows.find((w) => w.id === selectedId);
    if (!wf || !activeRole) return;
    const hasReviewer = Boolean(wf.rule.reviewer && wf.rule.reviewer !== 'none');
    const req: ApprovalRequest = {
      id: `REQ-${Date.now().toString().slice(-5)}`,
      workflowId: wf.id,
      title: wf.label,
      amount: Number(amount) || 0,
      note: note.trim() || 'Operational request',
      requestedByRoleId: activeRole.id,
      stage: wf.rule.template === 'auto' ? 'approved' : hasReviewer ? 'pending_review' : 'pending_approval',
      createdAt: new Date().toISOString(),
      history: [`Submitted by ${activeRole.name}`],
    };
    updateStore((prev) => ({ ...prev, approvals: [req, ...prev.approvals] }));
    setNote('');
    setFeedback(`${req.id} submitted.`);
  };

  const act = (req: ApprovalRequest, decision: 'advance' | 'reject') => {
    const wf = activeWorkflows.find((w) => w.id === req.workflowId);
    if (!wf || !activeRole) return;
    if (decision === 'advance' && wf.rule.separationOfDuties && req.requestedByRoleId === activeRole.id) {
      setFeedback('Self-approval is blocked. Switch role to a reviewer or approver to complete this request.');
      return;
    }
    const nextStage: ApprovalRequest['stage'] =
      decision === 'reject'
        ? 'rejected'
        : req.stage === 'pending_review'
          ? 'pending_approval'
          : 'approved';
    updateStore((prev) => ({
      ...prev,
      approvals: prev.approvals.map((x) =>
        x.id === req.id
          ? { ...x, stage: nextStage, history: [...x.history, `${nextStage.replace('_', ' ')} by ${activeRole.name}`] }
          : x,
      ),
    }));
    setFeedback(`${req.id} updated to ${nextStage.replace('_', ' ')}.`);
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold text-[#16132b]">Approvals</h2>
        <p className="text-xs text-[#6b6485]">Requests follow your hospital&apos;s approval rules and separation of duties.</p>
      </div>

      {feedback && (
        <div className="rounded-xl border border-[#ddd5fa] bg-[#f4f1fd] px-4 py-2.5 text-xs font-medium text-[#4620c4]">
          {feedback}
        </div>
      )}

      <Card title="New Request">
        <form onSubmit={submit} className="grid gap-3 sm:grid-cols-4">
          <select value={selectedId} onChange={(e) => setSelectedId(e.target.value)} className="rounded-xl border border-[#ddd5fa] px-3 py-2 text-sm outline-none focus:border-[#582BE8]">
            {activeWorkflows.map((wf) => <option key={wf.id} value={wf.id}>{wf.label}</option>)}
          </select>
          <input type="number" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={`Amount (${currency})`} className="rounded-xl border border-[#ddd5fa] px-3 py-2 text-sm outline-none focus:border-[#582BE8]" />
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Details / reason" className="rounded-xl border border-[#ddd5fa] px-3 py-2 text-sm outline-none focus:border-[#582BE8]" />
          <button type="submit" className="rounded-xl bg-[#582BE8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4620C4]">Submit Request</button>
        </form>
      </Card>

      <Card title="Approval Queue">
        {store.approvals.length === 0 ? (
          <p className="text-xs text-[#6b6485]">No requests yet.</p>
        ) : (
          <div className="space-y-2.5">
            {store.approvals.map((req) => (
              <div key={req.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#eeeaf8] bg-[#faf9fd] px-4 py-3 text-xs">
                <div>
                  <p className="font-semibold text-[#16132b]">{req.id} · {req.title} ({currency} {req.amount.toLocaleString()})</p>
                  <p className="text-[#6b6485]">{req.note} · Requested by {resolveRoleLabel(req.requestedByRoleId, config)}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={req.stage === 'approved' ? 'green' : req.stage === 'rejected' ? 'red' : 'amber'}>
                    {req.stage.replace('_', ' ')}
                  </Badge>
                  {(req.stage === 'pending_review' || req.stage === 'pending_approval') && (
                    <>
                      <button type="button" onClick={() => act(req, 'advance')} className="rounded-lg bg-emerald-600 px-2.5 py-1 font-medium text-white hover:bg-emerald-700">
                        {req.stage === 'pending_review' ? 'Review OK' : 'Approve'}
                      </button>
                      <button type="button" onClick={() => act(req, 'reject')} className="rounded-lg border border-red-200 bg-white px-2.5 py-1 font-medium text-red-600 hover:bg-red-50">
                        Reject
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

export function ReportsPage({ hospital, config, activeBranchId, activeRole, store }: HmsPageProps) {
  const canExport = hasCap(activeRole, 'exportData');
  const currency = config.finance?.currency ?? 'ETB';
  const [live, setLive] = useState({ totalPatients: 0, totalAppointments: 0, paidRevenue: 0, totalLabOrders: 0 });

  useEffect(() => {
    void Promise.all([
      loadLiveOverviewCounts(hospital.id, activeBranchId),
      loadLiveLabCounts(hospital.id, activeBranchId),
    ])
      .then(([res, labs]) =>
        setLive({
          totalPatients: res.totalPatients,
          totalAppointments: res.appointments.length,
          paidRevenue: res.paidRevenue,
          totalLabOrders: labs.totalOrders,
        }),
      )
      .catch(() => undefined);
  }, [activeBranchId, hospital.id]);

  const exportCsv = () => {
    const rows = [
      ['Metric', 'Value'],
      ['Patients', String(live.totalPatients)],
      ['Appointments', String(live.totalAppointments)],
      ['Lab Orders', String(live.totalLabOrders)],
      ['Paid Revenue', `${currency} ${live.paidRevenue}`],
    ];
    const blob = new Blob([rows.map((r) => r.join(',')).join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'hospital-summary.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold text-[#16132b]">Reports & Analytics</h2>
        {canExport && (
          <button type="button" onClick={exportCsv} className="inline-flex items-center gap-1.5 rounded-xl bg-[#582BE8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4620C4]">
            <Download className="h-3.5 w-3.5" /> Export CSV
          </button>
        )}
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Patients" value={live.totalPatients} />
        <Kpi label="Visits / Queue" value={live.totalAppointments} />
        <Kpi label="Diagnostic Orders" value={live.totalLabOrders + store.imagingOrders.length} />
        <Kpi label="Collected Revenue" value={`${currency} ${live.paidRevenue.toLocaleString()}`} />
      </div>
    </div>
  );
}

export function StaffRolesPage({ config, activeRole, store, updateStore }: HmsPageProps) {
  const roles = config.roles?.templates ?? [];
  const depts = config.organization?.departments ?? [];
  const branches = config.organization?.branches ?? [];
  const canManage = hasCap(activeRole, 'manageUsers');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [roleId, setRoleId] = useState(roles[1]?.id ?? roles[0]?.id ?? 'nurse');
  const [department, setDepartment] = useState(depts[0]?.name ?? 'General');
  const allCaps = CAPABILITY_GROUPS.flatMap((g) => g.items.map((item) => ({ key: item.key as string, label: item.label as string })));

  const invite = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !email.trim()) return;
    const member: StaffMember = {
      id: `stf-${Date.now()}`,
      fullName: fullName.trim(),
      email: email.trim().toLowerCase(),
      roleId,
      department,
      branchId: branches[0]?.id ?? 'main',
      status: 'Invited',
    };
    updateStore((prev) => ({ ...prev, staff: [...prev.staff, member] }));
    setFullName('');
    setEmail('');
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold text-[#16132b]">Staff & Roles</h2>
        <p className="text-xs text-[#6b6485]">
          {store.staff.length} of {config.capacity?.expectedAccounts ?? 50} accounts used
        </p>
      </div>

      {canManage && (
        <Card title="Add / Invite Staff Member">
          <form onSubmit={invite} className="grid gap-3 sm:grid-cols-5">
            <input required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Full name" className="rounded-xl border border-[#ddd5fa] px-3 py-2 text-sm outline-none focus:border-[#582BE8]" />
            <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" className="rounded-xl border border-[#ddd5fa] px-3 py-2 text-sm outline-none focus:border-[#582BE8]" />
            <select value={roleId} onChange={(e) => setRoleId(e.target.value)} className="rounded-xl border border-[#ddd5fa] px-3 py-2 text-sm outline-none focus:border-[#582BE8]">
              {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
            <select value={department} onChange={(e) => setDepartment(e.target.value)} className="rounded-xl border border-[#ddd5fa] px-3 py-2 text-sm outline-none focus:border-[#582BE8]">
              {(depts.length ? depts : [{ id: 'g', name: 'General' }]).map((d) => <option key={d.id} value={d.name}>{d.name}</option>)}
            </select>
            <button type="submit" className="rounded-xl bg-[#582BE8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4620C4]">Invite</button>
          </form>
        </Card>
      )}

      <Card title="Staff Directory">
        <div className="space-y-2">
          {store.staff.map((m) => (
            <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#eeeaf8] bg-[#faf9fd] px-4 py-2.5 text-xs">
              <div>
                <p className="font-semibold text-[#16132b]">{m.fullName}</p>
                <p className="text-[#6b6485]">{m.email} · {m.department}</p>
              </div>
              <div className="flex items-center gap-2">
                <Badge>{resolveRoleLabel(m.roleId, config)}</Badge>
                <Badge tone={m.status === 'Active' ? 'green' : 'amber'}>{m.status}</Badge>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card title="Role Permissions">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#efecf7] text-[10px] uppercase tracking-[0.08em] text-[#7c7696]">
                <th className="py-2 pr-3">Role</th>
                <th className="py-2 pr-3">Scope</th>
                <th className="py-2">Permissions</th>
              </tr>
            </thead>
            <tbody>
              {roles.map((r) => (
                <tr key={r.id} className="border-b border-[#f5f2fb] align-top">
                  <td className="py-3 pr-3 font-semibold text-[#16132b]">{r.name}</td>
                  <td className="py-3 pr-3 capitalize text-[#6b6485]">{r.scope}</td>
                  <td className="py-3">
                    <div className="flex flex-wrap gap-1">
                      {allCaps.filter((c) => r.capabilities?.[c.key]).map((c) => <Badge key={c.key}>{c.label}</Badge>)}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

export function HospitalSettingsPage({ hospital, config, activeBranchId, activeRole, currentUserId, currentUserName }: HmsPageProps) {
  return (
    <div className="space-y-5">
      <h2 className="text-2xl font-bold text-[#16132b]">Hospital Settings</h2>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Hospital Profile">
          <dl className="space-y-2 text-xs">
            <div className="flex justify-between"><dt className="text-[#6b6485]">Name</dt><dd className="font-semibold text-[#16132b]">{config.identity?.officialName || hospital.hospital_name}</dd></div>
            <div className="flex justify-between"><dt className="text-[#6b6485]">Location</dt><dd className="font-semibold text-[#16132b]">{config.identity?.city || hospital.city}, {config.identity?.region || hospital.region}</dd></div>
            <div className="flex justify-between"><dt className="text-[#6b6485]">License</dt><dd className="font-semibold text-[#16132b]">{config.identity?.licenseNumber || '—'}</dd></div>
            <div className="flex justify-between"><dt className="text-[#6b6485]">Phone</dt><dd className="font-semibold text-[#16132b]">{config.identity?.mainPhone || hospital.hospital_phone}</dd></div>
            <div className="flex justify-between"><dt className="text-[#6b6485]">Email</dt><dd className="font-semibold text-[#16132b]">{config.identity?.mainEmail || hospital.hospital_email}</dd></div>
          </dl>
        </Card>

        <Card title="Operations & Finance">
          <dl className="space-y-2 text-xs">
            <div className="flex justify-between"><dt className="text-[#6b6485]">Currency</dt><dd className="font-semibold text-[#16132b]">{config.finance?.currency ?? 'ETB'}</dd></div>
            <div className="flex justify-between"><dt className="text-[#6b6485]">Tax</dt><dd className="font-semibold text-[#16132b]">{config.finance?.taxEnabled ? `${config.finance.taxRate}%` : 'Disabled'}</dd></div>
            <div className="flex justify-between"><dt className="text-[#6b6485]">Alerts email</dt><dd className="font-semibold text-[#16132b]">{config.integrations?.alertsEmail || '—'}</dd></div>
            <div className="flex justify-between"><dt className="text-[#6b6485]">Patient App</dt><dd className="font-semibold text-[#16132b]">{config.integrations?.patientAppRequired ? 'Connected' : 'Off'}</dd></div>
          </dl>
        </Card>

        {currentUserId && (
          <AlertLimitsCard
            actor={{
              userId: currentUserId,
              userName: currentUserName || activeRole?.name || 'Hospital Admin',
              hospitalId: hospital.id,
              branchId: activeBranchId === 'all' ? (config.organization?.branches?.[0]?.id ?? 'main') : activeBranchId,
            }}
          />
        )}
      </div>
    </div>
  );
}

export function GenericClinicalModulePage({ moduleId, config }: HmsPageProps & { moduleId: string }) {
  const d = config.services?.details;
  const info: Record<string, { stats: Array<{ label: string; value: string | number }>; tags?: string[] }> = {
    outpatient: {
      stats: [{ label: 'Consultation Rooms', value: d?.outpatient?.consultationRooms ?? 0 }, { label: 'Specialties', value: d?.outpatient?.specialties?.length ?? 0 }],
      tags: d?.outpatient?.specialties ?? [],
    },
    emergency: {
      stats: [{ label: 'Hours', value: d?.emergency?.hours || '24/7' }, { label: 'Triage', value: d?.emergency?.triage ? 'Active' : 'Off' }, { label: 'Resuscitation Bays', value: d?.emergency?.resuscitationBays ?? 0 }],
    },
    surgery: { stats: [{ label: 'Operating Theatres', value: d?.surgery?.theatres ?? 0 }, { label: 'Recovery Beds', value: d?.surgery?.recoveryBeds ?? 0 }] },
    maternity: { stats: [{ label: 'Delivery Rooms', value: d?.maternity?.deliveryRooms ?? 0 }, { label: 'Antenatal Beds', value: d?.maternity?.antenatalBeds ?? 0 }] },
    dental: { stats: [{ label: 'Dental Chairs', value: d?.dental?.chairs ?? 0 }, { label: 'Specialists', value: d?.dental?.specialists ?? 0 }] },
    ophthalmology: { stats: [{ label: 'Consultation Rooms', value: d?.ophthalmology?.consultationRooms ?? 0 }, { label: 'Procedure Rooms', value: d?.ophthalmology?.procedureRooms ?? 0 }] },
    dialysis: { stats: [{ label: 'Dialysis Chairs', value: d?.dialysis?.chairs ?? 0 }, { label: 'Sessions / Week', value: d?.dialysis?.sessionsPerWeek ?? 0 }] },
    telehealth: { stats: [{ label: 'Status', value: d?.telehealth?.enabled ? 'Active' : 'Off' }, { label: 'Providers', value: d?.telehealth?.providers ?? 0 }] },
    insurance: { stats: [{ label: 'Claims Workflow', value: d?.insurance?.claimsWorkflow || 'Standard' }], tags: d?.insurance?.payers ?? [] },
    procurement: { stats: [{ label: 'Central Stores', value: d?.procurement?.centralStores ?? 0 }, { label: 'Branch Stores', value: d?.procurement?.branchStores ?? 0 }] },
    notifications: {
      stats: [{ label: 'Active Events', value: d?.notifications?.events?.length ?? 0 }],
      tags: [
        ...(d?.notifications?.events ?? []).map((e) => NOTIFICATION_EVENTS.find((x) => x.value === e)?.label ?? e),
        ...(d?.notifications?.channels ?? []).map((c) => NOTIFICATION_CHANNELS.find((x) => x.value === c)?.label ?? c),
      ],
    },
    patient_app: {
      stats: [{ label: 'Patient App', value: config.integrations?.patientAppRequired ? 'Active' : 'Available' }],
    },
  };

  const entry = info[moduleId] ?? { stats: [{ label: 'Status', value: 'Active' }] };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold text-[#16132b]">{getModuleName(moduleId)}</h2>
        <Badge tone="green"><CheckCircle2 className="mr-1 h-3 w-3" /> Active</Badge>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {entry.stats.map((s) => <Kpi key={s.label} label={s.label} value={s.value} />)}
      </div>
      {entry.tags && entry.tags.length > 0 && (
        <Card title="Active Services & Units">
          <div className="flex flex-wrap gap-2">
            {entry.tags.map((t) => <Badge key={t}>{t}</Badge>)}
          </div>
        </Card>
      )}
    </div>
  );
}

export function MissingConfigBanner({ message }: { message: string }) {
  return (
    <div className="mx-auto max-w-md rounded-2xl border border-amber-200 bg-white p-8 text-center shadow-sm">
      <AlertTriangle className="mx-auto h-10 w-10 text-amber-600" />
      <h2 className="mt-3 text-lg font-bold text-[#16132b]">Workspace unavailable</h2>
      <p className="mt-2 text-sm text-[#6b6485]">{message}</p>
    </div>
  );
}
