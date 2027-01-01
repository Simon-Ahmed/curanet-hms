import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BedDouble,
  Check,
  Clock,
  FlaskConical,
  Pill,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Square,
  Users,
} from 'lucide-react';
import type { ModuleAction, ModulePermissionSet } from '../lib/modules/catalogue';
import {
  acknowledgeCriticalLab,
  acknowledgeHandover,
  collectLabSample,
  completeOrSkipTask,
  confirmWardMedReceived,
  createShiftHandover,
  endShift,
  ensureStarterData,
  fetchActiveShift,
  fetchAdmissionOrders,
  fetchLabOrders,
  fetchNursingTasks,
  fetchPatientAllergies,
  fetchPatients,
  fetchPharmacyWardOrders,
  fetchShiftHandovers,
  fetchTodayQueue,
  fetchVitals,
  fetchWardBeds,
  requestWardMedReturn,
  setBedStatus,
  startShift,
  updateAppointmentStatus,
} from './clinicalApi';
import { BarcodeLabelModal, EnterpriseComingSoonPanel, FeedbackBanner } from './ClinicalUi';
import {
  URGENCY_META,
  URGENCY_RANK,
  type ClinicalActor,
  type ClinicalAppointment,
  type ClinicalPatient,
  type ClinicalVital,
  type LabOrderRecord,
  type NurseShift,
  type NursingTask,
  type PatientAllergy,
  type PharmacyWardOrder,
  type ShiftHandover,
  type WardBed,
} from './types';

interface NurseCommonProps {
  actor: ClinicalActor;
  locations: Array<{ type: 'ward' | 'clinic'; name: string }>;
  effectivePermissions: Record<string, ModulePermissionSet>;
  onOpenPatient: (patientId: string, tab?: string) => void;
}

function useCan(effectivePermissions: Record<string, ModulePermissionSet>) {
  return useCallback(
    (mod: string, action: ModuleAction = 'view') => Boolean(effectivePermissions[mod]?.[action]),
    [effectivePermissions],
  );
}

// ─── DASHBOARD (Starter: 4 clickable KPI cards + Start shift + filtered lists) ──
export function NurseDashboard({ actor, locations, effectivePermissions, onOpenPatient }: NurseCommonProps) {
  const can = useCan(effectivePermissions);
  const [loading, setLoading] = useState(true);
  const [dbError, setDbError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; msg: string } | null>(null);
  const [shift, setShift] = useState<NurseShift | null>(null);
  const [shiftModal, setShiftModal] = useState(false);
  const [locChoice, setLocChoice] = useState(locations[0]?.name ?? 'Medical Ward A');
  const [locType, setLocType] = useState<'ward' | 'clinic'>(locations[0]?.type ?? 'ward');

  const [patients, setPatients] = useState<ClinicalPatient[]>([]);
  const [queue, setQueue] = useState<ClinicalAppointment[]>([]);
  const [tasks, setTasks] = useState<NursingTask[]>([]);
  const [vitals, setVitals] = useState<ClinicalVital[]>([]);
  const [allergies, setAllergies] = useState<PatientAllergy[]>([]);
  const [activeFilter, setActiveFilter] = useState<'my_patients' | 'waiting' | 'tasks_due' | 'alerts' | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setDbError(null);
    try {
      await ensureStarterData(actor.hospitalId, actor.branchId);
      const [sh, pts, q, vit, alg] = await Promise.all([
        fetchActiveShift(actor.hospitalId, actor.userId),
        fetchPatients(actor.hospitalId),
        can('appointments') || can('outpatient') || can('triage') ? fetchTodayQueue(actor.hospitalId) : Promise.resolve([]),
        fetchVitals(actor.hospitalId),
        fetchPatientAllergies(actor.hospitalId),
      ]);
      const tsk = can('nursing') ? await fetchNursingTasks(actor.hospitalId) : [];
      setShift(sh);
      setPatients(pts);
      setQueue(q);
      setVitals(vit);
      setAllergies(alg);
      setTasks(tsk);
    } catch (err) {
      setDbError(
        err instanceof Error
          ? `${err.message}. Make sure migration 20261229140000_nurse_clinical_backend.sql has been run in Supabase.`
          : 'Could not load nurse dashboard.',
      );
    } finally {
      setLoading(false);
    }
  }, [actor.hospitalId, actor.branchId, actor.userId, can]);

  useEffect(() => {
    void load();
  }, [load]);

  const waiting = useMemo(() => queue.filter((a) => ['waiting', 'checked_in', 'called'].includes(a.status)), [queue]);
  const dueTasks = useMemo(() => tasks.filter((t) => t.status === 'due'), [tasks]);
  const abnormalAlerts = useMemo(() => {
    const abVitals = vitals.filter((v) => v.is_abnormal).slice(0, 20);
    const sevAlg = allergies.filter((a) => a.status === 'active' && (a.severity === 'severe' || a.severity === 'life_threatening'));
    return { abVitals, sevAlg, total: abVitals.length + sevAlg.length };
  }, [vitals, allergies]);

  const cards = [
    { id: 'my_patients' as const, label: 'My Patients', value: patients.length, icon: Users, color: 'text-[#582BE8]' },
    { id: 'waiting' as const, label: 'Waiting', value: waiting.length, icon: Clock, color: 'text-amber-600' },
    { id: 'tasks_due' as const, label: 'Tasks Due', value: dueTasks.length, icon: ShieldCheck, color: 'text-emerald-600' },
    { id: 'alerts' as const, label: 'Alerts', value: abnormalAlerts.total, icon: AlertTriangle, color: 'text-red-600' },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-[#16132b]">Nurse Workstation</h2>
          <p className="text-xs text-[#6b6485]">
            {shift ? `Active shift: ${shift.location_name} (${shift.location_type}) · Started ${new Date(shift.started_at).toLocaleTimeString()}` : 'No active shift started yet.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void load()} className="inline-flex items-center gap-1.5 rounded-xl border border-[#e0dbf0] bg-white px-3 py-2 text-xs font-medium text-[#4b4663]">
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
          {!shift ? (
            <button type="button" onClick={() => setShiftModal(true)} className="inline-flex items-center gap-1.5 rounded-xl bg-[#582BE8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4620C4]">
              <Play className="h-3.5 w-3.5" /> Start Shift
            </button>
          ) : (
            <button
              type="button"
              onClick={async () => {
                await endShift(shift.id);
                setShift(null);
                setFeedback({ kind: 'success', msg: 'Shift ended.' });
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-red-700"
            >
              <Square className="h-3 w-3" /> End Shift
            </button>
          )}
        </div>
      </div>

      {dbError && <FeedbackBanner kind="error" message={dbError} onClose={() => setDbError(null)} />}
      {feedback && <FeedbackBanner kind={feedback.kind} message={feedback.msg} onClose={() => setFeedback(null)} />}

      {/* 4 clickable KPI cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c) => {
          const Icon = c.icon;
          const active = activeFilter === c.id;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => setActiveFilter(active ? null : c.id)}
              className={`rounded-2xl border bg-white p-5 text-left shadow-sm transition hover:border-[#582BE8] ${
                active ? 'border-[#582BE8] ring-2 ring-[#582BE8]/15' : 'border-[#e7e3f3]'
              }`}
            >
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#7c7696]">{c.label}</p>
                <Icon className={`h-4 w-4 ${c.color}`} />
              </div>
              <p className="mt-2 text-3xl font-bold text-[#16132b]">{loading ? '…' : c.value}</p>
              <p className="mt-1 text-[11px] text-[#582BE8]">{active ? 'Showing list below' : 'Click to view list →'}</p>
            </button>
          );
        })}
      </div>

      {/* Filtered List Drawer */}
      {activeFilter === 'my_patients' && (
        <section className="rounded-2xl border border-[#e7e3f3] bg-white p-5 shadow-sm">
          <h3 className="mb-3 text-sm font-semibold text-[#16132b]">My Patients ({patients.length})</h3>
          <div className="space-y-2 text-xs">
            {patients.map((pt) => (
              <button key={pt.id} type="button" onClick={() => onOpenPatient(pt.id)} className="flex w-full items-center justify-between rounded-xl border border-[#eeeaf8] bg-[#faf9fd] px-4 py-3 text-left hover:border-[#582BE8]">
                <div><p className="font-semibold text-[#16132b]">{pt.full_name}</p><p className="text-[#6b6485]">{pt.mrn} · {pt.age_years}y {pt.sex} · {pt.department}</p></div>
                <span className="text-xs font-semibold text-[#582BE8]">Open chart →</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {activeFilter === 'waiting' && (
        <section className="rounded-2xl border border-[#e7e3f3] bg-white p-5 shadow-sm">
          <h3 className="mb-3 text-sm font-semibold text-[#16132b]">Waiting Queue ({waiting.length})</h3>
          <div className="space-y-2 text-xs">
            {waiting.map((a) => (
              <button key={a.id} type="button" onClick={() => onOpenPatient(a.patient_id, 'outpatient')} className="flex w-full items-center justify-between rounded-xl border border-[#eeeaf8] bg-[#faf9fd] px-4 py-3 text-left hover:border-[#582BE8]">
                <div><p className="font-semibold text-[#16132b]">{a.patient?.full_name ?? 'Patient'}</p><p className="text-[#6b6485]">{a.scheduled_time} · {a.department} · Status: {a.status}</p></div>
                <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${URGENCY_META[a.urgency].cls}`}>{URGENCY_META[a.urgency].label}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {activeFilter === 'tasks_due' && (
        <section className="rounded-2xl border border-[#e7e3f3] bg-white p-5 shadow-sm">
          <h3 className="mb-3 text-sm font-semibold text-[#16132b]">Tasks Due ({dueTasks.length})</h3>
          {dueTasks.length === 0 ? <p className="text-xs text-[#6b6485]">No due tasks (or Nursing module not enabled on your plan).</p> : (
            <div className="space-y-2 text-xs">
              {dueTasks.map((t) => (
                <button key={t.id} type="button" onClick={() => onOpenPatient(t.patient_id, 'nursing')} className="flex w-full items-center justify-between rounded-xl border border-[#eeeaf8] bg-[#faf9fd] px-4 py-3 text-left hover:border-[#582BE8]">
                  <div><p className="font-semibold text-[#16132b]">{t.title}</p><p className="text-[#6b6485]">{t.patient?.full_name} · Due {new Date(t.due_at).toLocaleString()}</p></div>
                  <span className="text-xs font-semibold text-[#582BE8]">Open →</span>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {activeFilter === 'alerts' && (
        <section className="rounded-2xl border border-red-200 bg-white p-5 shadow-sm">
          <h3 className="mb-3 text-sm font-semibold text-red-800">Active Clinical Alerts ({abnormalAlerts.total})</h3>
          <div className="space-y-2 text-xs">
            {abnormalAlerts.sevAlg.map((a) => (
              <button key={a.id} type="button" onClick={() => onOpenPatient(a.patient_id, 'history')} className="flex w-full items-center justify-between rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-left">
                <span><strong className="text-red-900">Allergy: {a.substance}</strong> — {a.reaction} ({a.severity.replace('_', ' ')})</span>
                <span className="text-red-700">Open →</span>
              </button>
            ))}
            {abnormalAlerts.abVitals.map((v) => (
              <button key={v.id} type="button" onClick={() => onOpenPatient(v.patient_id, 'outpatient')} className="flex w-full items-center justify-between rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-left">
                <span><strong>Abnormal Vitals:</strong> {v.abnormal_flags.join(' · ')}</span>
                <span className="text-amber-800">Open →</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Safety boundary card */}
      <div className="rounded-2xl border border-[#e7e3f3] bg-[#faf9fd] px-5 py-3 text-[11px] text-[#5d5878]">
        <strong>Nurse Scope (enforced in backend & database):</strong> Nurses cannot diagnose, prescribe, modify doctor orders, verify lab results, approve final discharge, or change hospital bills.
      </div>

      <EnterpriseComingSoonPanel />

      {shiftModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#16132b]/55 p-4 backdrop-blur-[2px]" onClick={() => setShiftModal(false)}>
          <form
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm space-y-3 rounded-2xl border border-[#e0dbf0] bg-white p-6 shadow-2xl"
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                const s = await startShift(actor, locType, locChoice);
                setShift(s);
                setShiftModal(false);
                setFeedback({ kind: 'success', msg: `Shift started at ${s.location_name}.` });
              } catch (err) {
                setFeedback({ kind: 'error', msg: err instanceof Error ? err.message : 'Could not start shift.' });
              }
            }}
          >
            <h3 className="text-base font-bold text-[#16132b]">Start Shift</h3>
            <p className="text-xs text-[#6b6485]">Choose your assigned ward or clinic for this shift.</p>
            <select value={locType} onChange={(e) => setLocType(e.target.value as 'ward' | 'clinic')} className="w-full rounded-xl border border-[#ddd5fa] px-3 py-2 text-xs">
              <option value="ward">Ward</option>
              <option value="clinic">Clinic</option>
            </select>
            <input required value={locChoice} onChange={(e) => setLocChoice(e.target.value)} list="curanet-locations" placeholder="e.g. Medical Ward A" className="w-full rounded-xl border border-[#ddd5fa] px-3 py-2 text-xs" />
            <datalist id="curanet-locations">
              {locations.map((l) => <option key={l.name} value={l.name} />)}
            </datalist>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShiftModal(false)} className="rounded-xl border border-[#e0dbf0] px-4 py-2 text-xs font-semibold text-[#5d5878]">Cancel</button>
              <button type="submit" className="rounded-xl bg-[#582BE8] px-4 py-2 text-xs font-semibold text-white">Start Shift</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

// ─── PATIENTS SEARCH (Starter) ───────────────────────────────────────────────
export function NursePatientsPage({ actor, onOpenPatient }: Pick<NurseCommonProps, 'actor' | 'onOpenPatient'>) {
  const [query, setQuery] = useState('');
  const [rows, setRows] = useState<ClinicalPatient[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const search = useCallback(async (q: string) => {
    setLoading(true);
    setErr(null);
    try {
      await ensureStarterData(actor.hospitalId, actor.branchId);
      setRows(await fetchPatients(actor.hospitalId, q));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Search failed.');
    } finally {
      setLoading(false);
    }
  }, [actor.hospitalId, actor.branchId]);

  useEffect(() => {
    const t = setTimeout(() => void search(query), 200);
    return () => clearTimeout(t);
  }, [query, search]);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold text-[#16132b]">Patients & Medical Records</h2>
        <p className="text-xs text-[#6b6485]">Search by name, MRN, or phone — click any patient to open their unified chart.</p>
      </div>
      {err && <FeedbackBanner kind="error" message={err} onClose={() => setErr(null)} />}
      <div className="relative max-w-lg">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8c86a8]" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search name, MRN (e.g. MRN-10021), or phone…"
          className="w-full rounded-xl border border-[#ddd5fa] bg-white py-2.5 pl-10 pr-4 text-sm outline-none focus:border-[#582BE8] focus:ring-2 focus:ring-[#582BE8]/15"
        />
      </div>
      <div className="space-y-2">
        {loading ? (
          <p className="text-xs text-[#6b6485]">Searching patients…</p>
        ) : rows.length === 0 ? (
          <p className="text-xs text-[#6b6485]">No patients matched your search.</p>
        ) : (
          rows.map((pt) => (
            <button key={pt.id} type="button" onClick={() => onOpenPatient(pt.id, 'history')} className="flex w-full flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#e7e3f3] bg-white px-5 py-4 text-left shadow-sm transition hover:border-[#582BE8]">
              <div>
                <p className="text-sm font-bold text-[#16132b]">{pt.full_name}</p>
                <p className="text-xs text-[#6b6485]">
                  <span className="font-mono font-semibold text-[#582BE8]">{pt.mrn}</span> · {pt.age_years} yrs · {pt.sex} · {pt.phone} · {pt.department}
                </p>
              </div>
              <span className="rounded-full bg-[#f4f1fd] px-3 py-1 text-xs font-semibold text-[#4620c4]">Open Patient Page →</span>
            </button>
          ))
        )}
      </div>
    </div>
  );
}

// ─── APPOINTMENTS & QUEUE (Starter: ordered by urgency, Call Next, Check In, No Show) ──
export function NurseQueuePage({ actor, effectivePermissions, onOpenPatient }: Omit<NurseCommonProps, 'locations'>) {
  const can = useCan(effectivePermissions);
  const canEdit = can('appointments', 'edit') || can('triage', 'edit') || can('outpatient', 'edit');
  const [rows, setRows] = useState<ClinicalAppointment[]>([]);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; msg: string } | null>(null);

  const load = useCallback(async () => {
    try {
      await ensureStarterData(actor.hospitalId, actor.branchId);
      const list = await fetchTodayQueue(actor.hospitalId);
      list.sort((a, b) => (URGENCY_RANK[a.urgency] - URGENCY_RANK[b.urgency]) || a.scheduled_time.localeCompare(b.scheduled_time));
      setRows(list);
    } catch (e) {
      setFeedback({ kind: 'error', msg: e instanceof Error ? e.message : 'Failed to load queue.' });
    }
  }, [actor.hospitalId, actor.branchId]);

  useEffect(() => { void load(); }, [load]);

  const callNext = async () => {
    const next = rows.find((r) => r.status === 'waiting' || r.status === 'checked_in');
    if (!next) {
      setFeedback({ kind: 'error', msg: 'No waiting patients to call.' });
      return;
    }
    await updateAppointmentStatus(actor, next.id, 'called');
    setFeedback({ kind: 'success', msg: `Called ${next.patient?.full_name ?? 'next patient'} (${next.scheduled_time}).` });
    await load();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-[#16132b]">Today&apos;s Queue</h2>
          <p className="text-xs text-[#6b6485]">Ordered by urgency (Red → Orange → Yellow → Green), then scheduled time.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => void load()} className="rounded-xl border border-[#e0dbf0] bg-white px-3 py-2 text-xs font-medium text-[#4b4663]">Refresh</button>
          {canEdit && (
            <button type="button" onClick={() => void callNext()} className="rounded-xl bg-[#582BE8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4620C4]">
              Call Next
            </button>
          )}
        </div>
      </div>
      {feedback && <FeedbackBanner kind={feedback.kind} message={feedback.msg} onClose={() => setFeedback(null)} />}
      <div className="space-y-2.5">
        {rows.map((a) => (
          <div key={a.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e7e3f3] bg-white px-5 py-4 text-xs shadow-sm">
            <button type="button" onClick={() => onOpenPatient(a.patient_id, 'outpatient')} className="text-left">
              <p className="text-sm font-bold text-[#16132b]">{a.patient?.full_name ?? 'Patient'} <span className="font-mono text-xs text-[#582BE8]">({a.patient?.mrn})</span></p>
              <p className="text-[#6b6485]">{a.scheduled_time} · {a.department} · Status: <strong className="uppercase">{a.status.replace('_', ' ')}</strong></p>
            </button>
            <div className="flex flex-wrap items-center gap-2">
              <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${URGENCY_META[a.urgency].cls}`}>
                <span className={`h-2 w-2 rounded-full ${URGENCY_META[a.urgency].dot}`} /> {URGENCY_META[a.urgency].label}
              </span>
              {canEdit && a.status === 'scheduled' && (
                <button type="button" onClick={async () => { await updateAppointmentStatus(actor, a.id, 'waiting'); setFeedback({ kind: 'success', msg: 'Checked in to waiting queue.' }); await load(); }} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white">
                  Check In
                </button>
              )}
              {canEdit && ['scheduled', 'waiting', 'checked_in'].includes(a.status) && (
                <button type="button" onClick={async () => { await updateAppointmentStatus(actor, a.id, 'no_show'); setFeedback({ kind: 'success', msg: 'Marked as No Show.' }); await load(); }} className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-[11px] font-semibold text-red-700">
                  No Show
                </button>
              )}
              <button type="button" onClick={() => onOpenPatient(a.patient_id, can('triage') ? 'triage' : 'outpatient')} className="rounded-lg border border-[#ddd5fa] px-3 py-1.5 text-[11px] font-semibold text-[#582BE8]">
                Open Chart
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── TRIAGE ENTRY PAGE (Pro) ─────────────────────────────────────────────────
export function NurseTriagePage({ actor, onOpenPatient }: Pick<NurseCommonProps, 'actor' | 'onOpenPatient'>) {
  const [queue, setQueue] = useState<ClinicalAppointment[]>([]);
  useEffect(() => {
    void (async () => {
      await ensureStarterData(actor.hospitalId, actor.branchId);
      const list = await fetchTodayQueue(actor.hospitalId);
      list.sort((a, b) => URGENCY_RANK[a.urgency] - URGENCY_RANK[b.urgency]);
      setQueue(list);
    })();
  }, [actor.hospitalId, actor.branchId]);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold text-[#16132b]">Triage</h2>
        <p className="text-xs text-[#6b6485]">Select any patient to record triage acuity (Red / Orange / Yellow / Green) or re-assess.</p>
      </div>
      <div className="space-y-2.5">
        {queue.map((a) => (
          <button key={a.id} type="button" onClick={() => onOpenPatient(a.patient_id, 'triage')} className="flex w-full flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#e7e3f3] bg-white px-5 py-4 text-left text-xs shadow-sm hover:border-[#582BE8]">
            <div>
              <p className="text-sm font-bold text-[#16132b]">{a.patient?.full_name} <span className="font-mono text-xs text-[#582BE8]">{a.patient?.mrn}</span></p>
              <p className="text-[#6b6485]">{a.scheduled_time} · {a.department}</p>
            </div>
            <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold ${URGENCY_META[a.urgency].cls}`}>
              <Activity className="h-3.5 w-3.5" /> {URGENCY_META[a.urgency].label}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

// ─── INPATIENT WARD MAP (Pro) ────────────────────────────────────────────────
export function NurseInpatientPage({ actor, onOpenPatient }: Pick<NurseCommonProps, 'actor' | 'onOpenPatient'>) {
  const [beds, setBeds] = useState<WardBed[]>([]);
  const [pendingOrders, setPendingOrders] = useState<Array<{ id: string; patient_id: string; ordered_by_doctor: string; target_ward: string; reason: string }>>([]);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; msg: string } | null>(null);

  const load = useCallback(async () => {
    await ensureStarterData(actor.hospitalId, actor.branchId);
    const [b, o] = await Promise.all([fetchWardBeds(actor.hospitalId), fetchAdmissionOrders(actor.hospitalId)]);
    setBeds(b);
    setPendingOrders(o.filter((x) => x.status === 'pending'));
  }, [actor.hospitalId, actor.branchId]);

  useEffect(() => { void load(); }, [load]);

  const byWard = beds.reduce<Record<string, WardBed[]>>((acc, b) => {
    (acc[b.ward_name] ??= []).push(b);
    return acc;
  }, {});

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold text-[#16132b]">Inpatient Ward Map</h2>
        <p className="text-xs text-[#6b6485]">Free, Occupied, and Cleaning beds across hospital wards.</p>
      </div>
      {feedback && <FeedbackBanner kind={feedback.kind} message={feedback.msg} onClose={() => setFeedback(null)} />}
      {pendingOrders.length > 0 && (
        <div className="rounded-2xl border border-[#ddd5fa] bg-[#f4f1fd] p-4 text-xs">
          <p className="font-semibold text-[#4620c4]">Pending Doctor Admission Orders ({pendingOrders.length})</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {pendingOrders.map((o) => (
              <button key={o.id} type="button" onClick={() => onOpenPatient(o.patient_id, 'inpatient')} className="rounded-xl bg-[#582BE8] px-3 py-1.5 font-semibold text-white">
                Admit for {o.target_ward} ({o.ordered_by_doctor}) →
              </button>
            ))}
          </div>
        </div>
      )}
      {Object.entries(byWard).map(([ward, list]) => (
        <section key={ward} className="rounded-2xl border border-[#e7e3f3] bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center gap-2"><BedDouble className="h-4 w-4 text-[#582BE8]" /><h3 className="text-sm font-semibold text-[#16132b]">{ward}</h3></div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {list.map((b) => (
              <div
                key={b.id}
                className={`rounded-xl border p-3.5 text-xs ${
                  b.status === 'out_of_service'
                    ? 'border-slate-300 bg-slate-200 text-slate-600'
                    : b.status === 'free'
                      ? 'border-emerald-200 bg-emerald-50/70'
                      : b.status === 'occupied'
                        ? 'border-[#c8bcf7] bg-[#f4f1fd]'
                        : 'border-amber-200 bg-amber-50'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#16132b]">{b.bed_label}</span>
                  <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold uppercase">{b.status.replace(/_/g, ' ')}</span>
                </div>
                {b.status === 'out_of_service' ? (
                  <p className="mt-2 font-medium text-slate-600">Out of service — cannot be assigned</p>
                ) : b.patient ? (
                  <button type="button" onClick={() => onOpenPatient(b.patient!.id, 'inpatient')} className="mt-2 block text-left font-semibold text-[#582BE8] hover:underline">
                    {b.patient.full_name} ({b.patient.mrn}) →
                  </button>
                ) : b.status === 'cleaning' ? (
                  <button
                    type="button"
                    onClick={async () => {
                      await setBedStatus(actor, b.id, 'free');
                      setFeedback({ kind: 'success', msg: `${b.bed_label} marked Free.` });
                      await load();
                    }}
                    className="mt-2 rounded-lg bg-emerald-600 px-2.5 py-1 text-[10px] font-semibold text-white"
                  >
                    Mark Free
                  </button>
                ) : (
                  <p className="mt-2 text-[#4b4663]">Available</p>
                )}
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

// ─── NURSING WORKSTATION (Cross-patient Tasks + Shift Handover) ──────────────
export function NurseWorkstationPage({ actor, locations, onOpenPatient }: Omit<NurseCommonProps, 'effectivePermissions'>) {
  const [tasks, setTasks] = useState<NursingTask[]>([]);
  const [handovers, setHandovers] = useState<ShiftHandover[]>([]);
  const [wardName, setWardName] = useState(locations[0]?.name ?? 'Medical Ward A');
  const [summary, setSummary] = useState('');
  const [skipId, setSkipId] = useState<string | null>(null);
  const [skipReason, setSkipReason] = useState('');
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; msg: string } | null>(null);

  const load = useCallback(async () => {
    await ensureStarterData(actor.hospitalId, actor.branchId);
    const [t, h] = await Promise.all([fetchNursingTasks(actor.hospitalId), fetchShiftHandovers(actor.hospitalId)]);
    setTasks(t);
    setHandovers(h);
  }, [actor.hospitalId, actor.branchId]);

  useEffect(() => { void load(); }, [load]);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold text-[#16132b]">Nursing Tasks & Shift Handover</h2>
        <p className="text-xs text-[#6b6485]">Due & overdue tasks across patients, plus signed shift handovers.</p>
      </div>
      {feedback && <FeedbackBanner kind={feedback.kind} message={feedback.msg} onClose={() => setFeedback(null)} />}

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="rounded-2xl border border-[#e7e3f3] bg-white p-5 shadow-sm">
          <h3 className="mb-3 text-sm font-semibold text-[#16132b]">My Tasks ({tasks.filter((t) => t.status === 'due').length} due)</h3>
          <div className="space-y-2 text-xs">
            {tasks.map((t) => {
              const overdue = t.status === 'due' && new Date(t.due_at).getTime() < Date.now();
              return (
                <div key={t.id} className={`rounded-xl border p-3 ${overdue ? 'border-red-200 bg-red-50/70' : 'border-[#eeeaf8] bg-[#faf9fd]'}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button type="button" onClick={() => onOpenPatient(t.patient_id, 'nursing')} className="text-left">
                      <p className="font-semibold text-[#16132b]">{t.title}</p>
                      <p className="text-[10px] text-[#6b6485]">{t.patient?.full_name} · {overdue ? 'OVERDUE · ' : ''}{t.status}{t.skip_reason ? ` (${t.skip_reason})` : ''}</p>
                    </button>
                    {t.status === 'due' && (
                      <div className="flex gap-1.5">
                        <button type="button" onClick={async () => { await completeOrSkipTask(actor, t.id, 'done'); setFeedback({ kind: 'success', msg: 'Task marked Done.' }); await load(); }} className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white">Done</button>
                        <button type="button" onClick={() => setSkipId(t.id)} className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800">Skip</button>
                      </div>
                    )}
                  </div>
                  {skipId === t.id && (
                    <div className="mt-2 flex gap-2">
                      <input value={skipReason} onChange={(e) => setSkipReason(e.target.value)} placeholder="Reason required…" className="flex-1 rounded-xl border border-[#ddd5fa] bg-white px-3 py-1.5 text-xs" />
                      <button type="button" disabled={!skipReason.trim()} onClick={async () => { await completeOrSkipTask(actor, t.id, 'skipped', skipReason); setSkipId(null); setSkipReason(''); await load(); }} className="rounded-lg bg-amber-600 px-3 py-1 text-[11px] font-semibold text-white">Save</button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        <section className="space-y-3 rounded-2xl border border-[#e7e3f3] bg-white p-5 shadow-sm">
          <h3 className="text-sm font-semibold text-[#16132b]">Shift Handover</h3>
          <form
            className="space-y-2 text-xs"
            onSubmit={async (e) => {
              e.preventDefault();
              await createShiftHandover(actor, { wardOrClinic: wardName, summary });
              setSummary('');
              setFeedback({ kind: 'success', msg: 'Shift handover posted for incoming nurse.' });
              await load();
            }}
          >
            <input required value={wardName} onChange={(e) => setWardName(e.target.value)} placeholder="Ward or Clinic" className="w-full rounded-xl border border-[#ddd5fa] px-3 py-2 text-xs" />
            <textarea required rows={3} value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="SBAR handover summary for the next nurse…" className="w-full rounded-xl border border-[#ddd5fa] px-3 py-2 text-xs" />
            <button type="submit" className="rounded-xl bg-[#582BE8] px-4 py-2 text-xs font-semibold text-white">Post Handover</button>
          </form>
          <div className="space-y-2 text-xs">
            {handovers.map((h) => (
              <div key={h.id} className="rounded-xl border border-[#eeeaf8] bg-[#faf9fd] p-3">
                <p className="font-semibold text-[#16132b]">{h.ward_or_clinic}</p>
                <p className="mt-0.5 text-[#3b3556]">{h.summary}</p>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#7c7696]">
                  <span>From {h.created_by_name} · {new Date(h.created_at).toLocaleString()}</span>
                  {h.acknowledged_by_name ? (
                    <span className="font-semibold text-emerald-700">✓ Acknowledged by {h.acknowledged_by_name}</span>
                  ) : (
                    <button type="button" onClick={async () => { await acknowledgeHandover(actor, h.id); setFeedback({ kind: 'success', msg: 'Handover acknowledged.' }); await load(); }} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[10px] font-semibold text-white">
                      <Check className="h-3 w-3" /> Acknowledge
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

// ─── LAB & PHARMACY ENTRY PAGES (Pro) ────────────────────────────────────────
export function NurseLabPage({ actor, onOpenPatient }: Pick<NurseCommonProps, 'actor' | 'onOpenPatient'>) {
  const [orders, setOrders] = useState<LabOrderRecord[]>([]);
  const [labelTarget, setLabelTarget] = useState<LabOrderRecord | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; msg: string } | null>(null);

  const load = useCallback(async () => {
    await ensureStarterData(actor.hospitalId, actor.branchId);
    setOrders(await fetchLabOrders(actor.hospitalId));
  }, [actor.hospitalId, actor.branchId]);

  useEffect(() => { void load(); }, [load]);

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2"><FlaskConical className="h-5 w-5 text-[#582BE8]" /><h2 className="text-2xl font-bold text-[#16132b]">Laboratory (Nurse View)</h2></div>
      {feedback && <FeedbackBanner kind={feedback.kind} message={feedback.msg} onClose={() => setFeedback(null)} />}
      <div className="space-y-2.5 text-xs">
        {orders.map((ord) => (
          <div key={ord.id} className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 shadow-sm ${ord.result_flag === 'critical' && !ord.critical_ack_at ? 'border-red-300 bg-red-50' : 'border-[#e7e3f3] bg-white'}`}>
            <div>
              <button type="button" onClick={() => onOpenPatient(ord.patient_id, 'laboratory')} className="text-left text-sm font-bold text-[#16132b] hover:text-[#582BE8]">
                {ord.test_name} — {ord.patient?.full_name}
              </button>
              <p className="text-[#6b6485]"><span className="font-mono text-[#582BE8]">{ord.barcode}</span> · {ord.specimen_type} · Status: <strong className="uppercase">{ord.status.replace('_', ' ')}</strong></p>
              {(ord.status === 'verified' || ord.status === 'released') && <p className={`mt-1 font-semibold ${ord.result_flag === 'critical' ? 'text-red-700' : 'text-[#15803D]'}`}>{ord.status === 'released' ? 'Released' : 'Verified'}: {ord.result_text}</p>}
              {ord.status === 'rejected' && <p className="mt-1 font-semibold text-[#DC2626]">Rejected{ord.rejected_reason ? `: ${ord.rejected_reason}` : ''}</p>}
            </div>
            <div className="flex gap-2">
              {ord.status === 'ordered' && (
                <button type="button" onClick={async () => { await collectLabSample(actor, ord.id); setLabelTarget(ord); setFeedback({ kind: 'success', msg: 'Marked Collected.' }); await load(); }} className="rounded-xl bg-[#582BE8] px-3 py-1.5 font-semibold text-white">Collect Sample</button>
              )}
              {(ord.status === 'verified' || ord.status === 'released') && ord.result_flag === 'critical' && !ord.critical_ack_at && (
                <button type="button" onClick={async () => { await acknowledgeCriticalLab(actor, ord.id); setFeedback({ kind: 'success', msg: 'Critical result acknowledged.' }); await load(); }} className="rounded-xl bg-red-600 px-3 py-1.5 font-semibold text-white">Acknowledge Critical</button>
              )}
            </div>
          </div>
        ))}
      </div>
      {labelTarget && labelTarget.patient && <BarcodeLabelModal order={labelTarget} patient={labelTarget.patient} onClose={() => setLabelTarget(null)} />}
    </div>
  );
}

export function NursePharmacyPage({ actor, onOpenPatient }: Pick<NurseCommonProps, 'actor' | 'onOpenPatient'>) {
  const [orders, setOrders] = useState<PharmacyWardOrder[]>([]);
  const [retId, setRetId] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; msg: string } | null>(null);

  const load = useCallback(async () => {
    await ensureStarterData(actor.hospitalId, actor.branchId);
    setOrders(await fetchPharmacyWardOrders(actor.hospitalId));
  }, [actor.hospitalId, actor.branchId]);

  useEffect(() => { void load(); }, [load]);

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2"><Pill className="h-5 w-5 text-[#582BE8]" /><h2 className="text-2xl font-bold text-[#16132b]">Ward Medicines</h2></div>
      {feedback && <FeedbackBanner kind={feedback.kind} message={feedback.msg} onClose={() => setFeedback(null)} />}
      <div className="space-y-2.5 text-xs">
        {orders.map((ord) => (
          <div key={ord.id} className="rounded-2xl border border-[#e7e3f3] bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <button type="button" onClick={() => onOpenPatient(ord.patient_id, 'pharmacy')} className="text-sm font-bold text-[#16132b] hover:text-[#582BE8]">
                  {ord.medication_name} ({ord.quantity}) — {ord.patient?.full_name}
                </button>
                <p className="text-[#6b6485]">{ord.ward_name} · Status: <strong className="uppercase">{ord.status.replace('_', ' ')}</strong></p>
              </div>
              <div className="flex gap-2">
                {(ord.status === 'dispensed' || ord.status === 'ordered') && (
                  <button type="button" onClick={async () => { await confirmWardMedReceived(actor, ord.id); setFeedback({ kind: 'success', msg: 'Receipt confirmed.' }); await load(); }} className="rounded-xl bg-emerald-600 px-3 py-1.5 font-semibold text-white">Confirm Received</button>
                )}
                {ord.status !== 'return_requested' && (
                  <button type="button" onClick={() => setRetId(ord.id)} className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 font-semibold text-amber-800">Request Return</button>
                )}
              </div>
            </div>
            {retId === ord.id && (
              <div className="mt-2 flex gap-2">
                <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Return reason…" className="flex-1 rounded-xl border border-[#ddd5fa] px-3 py-1.5 text-xs" />
                <button type="button" disabled={!reason.trim()} onClick={async () => { await requestWardMedReturn(actor, ord.id, reason); setRetId(null); setReason(''); setFeedback({ kind: 'success', msg: 'Return requested.' }); await load(); }} className="rounded-xl bg-amber-600 px-3 py-1.5 font-semibold text-white">Submit</button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
