import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  Save,
  Siren,
  UserCheck,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { AlertLimits, OnDutyDoctor, TriageQueueRow } from './types';
import {
  calculateBmi,
  checkVitalAlerts,
  DEFAULT_ALERT_LIMITS,
  formatWaitingTime,
  validateVitalsImpossible,
} from './visitLogic';
import {
  completeVisitTriage,
  listOnDutyDoctors,
  listTriageQueue,
  reassignWaitingDoctor,
  recallTriagePatient,
  saveTriageDraft,
} from './visitsApi';

interface DeptOption {
  id: string;
  name: string;
}

const URGENCY_META: Record<'red' | 'orange' | 'yellow' | 'green', { label: string; cls: string }> = {
  red: { label: 'Red — Immediate', cls: 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]' },
  orange: { label: 'Orange — Very Urgent', cls: 'bg-[#FFF7ED] text-[#C2410C] border-[#FED7AA]' },
  yellow: { label: 'Yellow — Urgent', cls: 'bg-[#FEFCE8] text-[#A16207] border-[#FDE047]' },
  green: { label: 'Green — Standard', cls: 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]' },
};

export default function TriageFlowPage({
  hospitalId,
  activeBranchId,
  brandColor,
  canPerformTriage,
  canReassignDoctor,
}: {
  hospitalId: string;
  activeBranchId: string;
  brandColor?: string;
  canPerformTriage: boolean;
  canReassignDoctor: boolean;
}) {
  const accent = /^#[0-9a-fA-F]{6}$/.test(brandColor ?? '') ? String(brandColor) : '#582BE8';
  const [tab, setTab] = useState<'queue' | 'waiting_doc' | 'done'>('queue');
  const [queue, setQueue] = useState<TriageQueueRow[]>([]);
  const [waitingDoc, setWaitingDoc] = useState<TriageQueueRow[]>([]);
  const [doneToday, setDoneToday] = useState<Array<{ id: string; visit_id: string | null; urgency: string; chief_complaint: string; recorded_by_name: string; recorded_at: string; patient?: { mrn: string; full_name: string; age_years: number; sex: string } | null }>>([]);
  const [limits, setLimits] = useState<AlertLimits>(DEFAULT_ALERT_LIMITS);
  const [departments, setDepartments] = useState<DeptOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [selected, setSelected] = useState<TriageQueueRow | null>(null);
  const [doctors, setDoctors] = useState<OnDutyDoctor[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(false);

  // Triage Form
  const [chiefComplaint, setChiefComplaint] = useState('');
  const [duration, setDuration] = useState('');
  const [urgency, setUrgency] = useState<'red' | 'orange' | 'yellow' | 'green'>('green');
  const [tempC, setTempC] = useState('');
  const [pulseBpm, setPulseBpm] = useState('');
  const [bpSys, setBpSys] = useState('');
  const [bpDia, setBpDia] = useState('');
  const [respRate, setRespRate] = useState('');
  const [spo2, setSpo2] = useState('');
  const [weightKg, setWeightKg] = useState('');
  const [heightCm, setHeightCm] = useState('');
  const [painScore, setPainScore] = useState('');
  const [pregnancy, setPregnancy] = useState('');
  const [allergiesText, setAllergiesText] = useState('');
  const [currentMeds, setCurrentMeds] = useState('');
  const [notes, setNotes] = useState('');
  const [deptId, setDeptId] = useState('');
  const [deptName, setDeptName] = useState('');
  const [assignedDocId, setAssignedDocId] = useState('');
  const [changeReason, setChangeReason] = useState('');
  const [busy, setBusy] = useState(false);

  // Off-duty reassign modal
  const [reassignTarget, setReassignTarget] = useState<TriageQueueRow | null>(null);
  const [reassignDocs, setReassignDocs] = useState<OnDutyDoctor[]>([]);
  const [newDocId, setNewDocId] = useState('');
  const [reassignReason, setReassignReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [qRes, dRes] = await Promise.all([
        listTriageQueue(hospitalId, activeBranchId),
        supabase
          .from('hospital_departments')
          .select('*')
          .eq('hospital_id', hospitalId)
          .eq('is_active', true)
          .order('name'),
      ]);
      setQueue(qRes.queue ?? []);
      setWaitingDoc(qRes.waitingForDoctor ?? []);
      setDoneToday(qRes.doneToday ?? []);
      if (qRes.alertLimits) setLimits({ ...DEFAULT_ALERT_LIMITS, ...qRes.alertLimits });
      if (!dRes.error && Array.isArray(dRes.data)) {
        const NON_MEDICAL_MODULES = new Set([
          'billing', 'finance', 'pharmacy', 'laboratory', 'lab', 'nursing', 'outpatient', 'opd',
          'imaging', 'radiology', 'inventory', 'procurement', 'reception', 'records', 'medical records',
          'triage', 'hr', 'admin', 'administration', 'settings', 'audit',
        ]);
        const medicalOnly = (dRes.data as Array<{ id: string; name: string; department_kind?: string }>)
          .filter((d) => {
            if (d.department_kind) return d.department_kind === 'medical';
            return !NON_MEDICAL_MODULES.has(d.name.trim().toLowerCase());
          })
          .map((d) => ({ id: d.id, name: d.name }));
        setDepartments(medicalOnly);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load triage queue.');
    } finally {
      setLoading(false);
    }
  }, [activeBranchId, hospitalId]);

  useEffect(() => {
    void load();
    const channel = supabase
      .channel(`triage-queue-${hospitalId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'clinical_visits', filter: `hospital_id=eq.${hospitalId}` }, () => {
        void load();
      })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [hospitalId, load]);

  const openVisit = (v: TriageQueueRow) => {
    setSelected(v);
    const d = v.triage_draft ?? {};
    setChiefComplaint(d.chiefComplaint || v.chief_complaint || '');
    setDuration(d.duration || '');
    const u = d.urgency || v.urgency;
    setUrgency(['red', 'orange', 'yellow', 'green'].includes(u) ? (u as typeof urgency) : v.is_emergency ? 'red' : 'green');
    setTempC(d.tempC || '');
    setPulseBpm(d.pulseBpm || '');
    setBpSys(d.bpSys || '');
    setBpDia(d.bpDia || '');
    setRespRate(d.respRate || '');
    setSpo2(d.spo2 || '');
    setWeightKg(d.weightKg || '');
    setHeightCm(d.heightCm || '');
    setPainScore(d.painScore || '');
    setPregnancy(d.pregnancy || '');
    setAllergiesText(d.allergiesText || '');
    setCurrentMeds(d.currentMeds || '');
    setNotes(d.notes || '');
    setDeptId(d.deptId || v.department_id || '');
    setDeptName(d.deptName || v.department_name || '');
    setAssignedDocId(v.booked_doctor_id || v.assigned_doctor_id || d.assignedDocId || '');
    setChangeReason('');
  };

  useEffect(() => {
    if (!selected || (!deptId && !deptName)) {
      setDoctors([]);
      return;
    }
    setLoadingDocs(true);
    void listOnDutyDoctors(hospitalId, deptId || null, deptName || null)
      .then((res) => setDoctors(res.doctors ?? []))
      .catch(() => setDoctors([]))
      .finally(() => setLoadingDocs(false));
  }, [deptId, deptName, hospitalId, selected]);

  const numOrNull = (s: string) => (s.trim() === '' ? null : Number.isFinite(Number(s)) ? Number(s) : null);
  const bmi = useMemo(() => calculateBmi(numOrNull(weightKg), numOrNull(heightCm)), [weightKg, heightCm]);
  const liveVitals = useMemo(() => ({
    tempC: numOrNull(tempC),
    bpSystolic: numOrNull(bpSys),
    bpDiastolic: numOrNull(bpDia),
    pulseBpm: numOrNull(pulseBpm),
    respRate: numOrNull(respRate),
    spo2Pct: numOrNull(spo2),
    weightKg: numOrNull(weightKg),
    heightCm: numOrNull(heightCm),
    painScore: numOrNull(painScore),
  }), [tempC, bpSys, bpDia, pulseBpm, respRate, spo2, weightKg, heightCm, painScore]);

  const impossibleErrors = useMemo(() => validateVitalsImpossible(liveVitals), [liveVitals]);
  const warnings = useMemo(() => checkVitalAlerts(liveVitals, limits), [liveVitals, limits]);

  const handleSaveDraft = async () => {
    if (!selected || busy) return;
    setBusy(true);
    try {
      await saveTriageDraft(hospitalId, selected.id, {
        chiefComplaint, duration, urgency, tempC, pulseBpm, bpSys, bpDia, respRate, spo2, weightKg, heightCm, painScore, pregnancy, allergiesText, currentMeds, notes, deptId, deptName, assignedDocId,
      });
      setToast({ kind: 'ok', text: `Draft saved for ${selected.visit_number}.` });
    } catch (e) {
      setToast({ kind: 'err', text: e instanceof Error ? e.message : 'Could not save draft.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (sendToEmergency = false) => {
    if (!selected || busy) return;
    if (impossibleErrors.length > 0) {
      setToast({ kind: 'err', text: impossibleErrors.join(' ') });
      return;
    }
    setBusy(true);
    setToast(null);
    try {
      const res = await completeVisitTriage({
        hospitalId,
        visitId: selected.id,
        departmentId: deptId || null,
        departmentName: deptName,
        assignedDoctorId: assignedDocId || null,
        doctorChangeReason: changeReason.trim() || undefined,
        urgency: sendToEmergency ? 'red' : urgency,
        chiefComplaint,
        duration,
        pregnancyStatus: pregnancy,
        allergiesText,
        currentMeds,
        notes,
        tempC,
        bpSystolic: bpSys,
        bpDiastolic: bpDia,
        pulseBpm,
        respRate,
        spo2Pct: spo2,
        weightKg,
        heightCm,
        painScore,
        sendToEmergency,
        expectedVersion: selected.version,
      });
      setToast({
        kind: 'ok',
        text: `${selected.visit_number} triaged -> ${res.visit.status === 'waiting_consultation_payment' ? 'Sent to Cashier (consultation fee)' : 'Sent to doctor queue'}.`,
      });
      setSelected(null);
      await load();
    } catch (e) {
      setToast({ kind: 'err', text: e instanceof Error ? e.message : 'Could not complete triage.' });
    } finally {
      setBusy(false);
    }
  };

  const openReassign = (v: TriageQueueRow) => {
    setReassignTarget(v);
    setNewDocId('');
    setReassignReason('');
    void listOnDutyDoctors(hospitalId, v.department_id, v.department_name)
      .then((res) => setReassignDocs(res.doctors ?? []))
      .catch(() => setReassignDocs([]));
  };

  const handleReassign = async () => {
    if (!reassignTarget || !newDocId || busy) return;
    setBusy(true);
    try {
      await reassignWaitingDoctor({
        hospitalId,
        visitId: reassignTarget.id,
        newDoctorId: newDocId,
        reason: reassignReason.trim(),
      });
      setToast({ kind: 'ok', text: `Reassigned ${reassignTarget.visit_number}.` });
      setReassignTarget(null);
      await load();
    } catch (e) {
      setToast({ kind: 'err', text: e instanceof Error ? e.message : 'Could not reassign doctor.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#1E293B]">Triage</h1>
          <p className="text-sm text-[#64748B]">Emergencies first, then urgency, then arrival time. Choose department and an on-duty doctor.</p>
        </div>
        <div className="flex gap-2">
          {queue.length > 0 && canPerformTriage && (
            <button
              type="button"
              onClick={() => openVisit(queue[0])}
              style={{ backgroundColor: accent }}
              className="h-10 rounded-[8px] px-4 text-sm font-semibold text-white"
            >
              Call next
            </button>
          )}
          <button type="button" onClick={() => void load()} className="inline-flex h-10 items-center gap-1.5 rounded-[8px] border border-[#E2E8F0] bg-white px-3 text-sm font-medium">
            <RefreshCw className="h-4 w-4" /> Refresh
          </button>
        </div>
      </div>

      {toast && (
        <div className={`flex items-center justify-between rounded-[10px] border px-4 py-2.5 text-sm font-medium ${toast.kind === 'ok' ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]' : 'border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]'}`}>
          <span>{toast.text}</span>
          <button type="button" onClick={() => setToast(null)}><X className="h-4 w-4" /></button>
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-b border-[#E2E8F0] pb-2">
        {[
          { id: 'queue' as const, label: `Triage queue (${queue.length})` },
          { id: 'waiting_doc' as const, label: `Reassign waiting (${waitingDoc.length})` },
          { id: 'done' as const, label: `Done today (${doneToday.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            style={tab === t.id ? { backgroundColor: accent } : undefined}
            className={`h-10 rounded-[8px] px-4 text-sm font-semibold ${tab === t.id ? 'text-white' : 'border border-[#E2E8F0] bg-white text-[#1E293B]'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-[10px] border border-[#FECACA] bg-[#FEF2F2] p-4 text-sm text-[#DC2626] flex justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => void load()} className="underline font-semibold">Retry</button>
        </div>
      )}

      {tab === 'queue' && (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="overflow-hidden rounded-[12px] border border-[#E2E8F0] bg-white lg:col-span-5">
            {loading ? (
              <div className="space-y-2 p-5"><div className="h-12 animate-pulse rounded bg-[#F1F5F9]" /></div>
            ) : queue.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#64748B]">No patients waiting for triage.</div>
            ) : (
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#E2E8F0] bg-[#F8F9FD] text-xs font-semibold uppercase text-[#64748B]">
                  <tr>
                    <th className="px-4 py-3">Patient</th>
                    <th className="px-4 py-3">Waiting</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {queue.map((v) => (
                    <tr key={v.id} className={`h-[56px] ${selected?.id === v.id ? 'bg-[#EEECFE]' : 'hover:bg-[#F8F9FD]'}`}>
                      <td className="px-4">
                        <div className="font-semibold text-[#1E293B]">
                          {v.patient?.full_name ?? '—'}
                          {v.is_emergency && <span className="ml-1.5 rounded bg-[#FEF2F2] px-1.5 py-0.5 text-[10px] font-bold text-[#DC2626]">EMERGENCY</span>}
                        </div>
                        <div className="font-mono text-xs text-[#64748B]">{v.visit_number} · {v.patient?.mrn} · {v.patient?.age_years}y</div>
                      </td>
                      <td className="px-4 text-xs text-[#64748B]">{formatWaitingTime(v.created_at)}</td>
                      <td className="px-4 text-right">
                        <button type="button" onClick={() => openVisit(v)} className="h-9 rounded-[8px] border border-[#E2E8F0] bg-white px-3 text-xs font-semibold text-[#582BE8]">
                          Start triage
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="rounded-[12px] border border-[#E2E8F0] bg-white p-5 lg:col-span-7">
            {!selected ? (
              <div className="flex min-h-[300px] flex-col items-center justify-center text-center text-sm text-[#64748B]">
                <Activity className="mb-2 h-8 w-8 text-[#CBD5E1]" />
                Select a patient or click <strong>Call next</strong> to start triage.
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
                  <div>
                    <h2 className="text-lg font-semibold text-[#1E293B]">{selected.patient?.full_name}</h2>
                    <p className="text-xs text-[#64748B]">{selected.visit_number} · MRN {selected.patient?.mrn} · {selected.patient?.age_years}y · {selected.patient?.sex}</p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void recallTriagePatient(hospitalId, selected.id).then(() => setToast({ kind: 'ok', text: `Recalled ${selected.patient?.full_name}.` }))}
                      className="h-9 rounded-[8px] border border-[#FED7AA] bg-white px-3 text-xs font-semibold text-[#C2410C]"
                    >
                      Recall
                    </button>
                    <button type="button" onClick={() => void handleSaveDraft()} className="inline-flex h-9 items-center gap-1 rounded-[8px] border border-[#E2E8F0] bg-white px-3 text-xs font-semibold text-[#1E293B]">
                      <Save className="h-3.5 w-3.5" /> Save draft
                    </button>
                  </div>
                </div>

                {impossibleErrors.length > 0 && (
                  <div className="rounded-[8px] border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs font-medium text-[#DC2626]">
                    {impossibleErrors.join(' ')}
                  </div>
                )}
                {warnings.length > 0 && (
                  <div className="flex items-start gap-2 rounded-[8px] border border-[#FED7AA] bg-[#FFF7ED] p-3 text-xs font-medium text-[#C2410C]">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <div>Hospital limit warning: {warnings.join(' · ')}</div>
                  </div>
                )}

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#1E293B]">Main complaint / symptoms *</label>
                    <input value={chiefComplaint} onChange={(e) => setChiefComplaint(e.target.value)} className="h-10 w-full rounded-[8px] border border-[#E2E8F0] px-3 text-sm" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#1E293B]">Duration</label>
                    <input value={duration} onChange={(e) => setDuration(e.target.value)} placeholder="e.g. 3 days" className="h-10 w-full rounded-[8px] border border-[#E2E8F0] px-3 text-sm" />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#1E293B]">Urgency</label>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {(['red', 'orange', 'yellow', 'green'] as const).map((u) => (
                      <button
                        key={u}
                        type="button"
                        onClick={() => setUrgency(u)}
                        className={`h-10 rounded-[8px] border px-2 text-xs font-semibold ${urgency === u ? URGENCY_META[u].cls + ' ring-2 ring-[#582BE8]/30' : 'border-[#E2E8F0] bg-white text-[#475569]'}`}
                      >
                        {URGENCY_META[u].label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {[
                    { label: 'Temp (°C)', val: tempC, set: setTempC },
                    { label: 'Pulse (bpm)', val: pulseBpm, set: setPulseBpm },
                    { label: 'BP Systolic', val: bpSys, set: setBpSys },
                    { label: 'BP Diastolic', val: bpDia, set: setBpDia },
                    { label: 'Resp rate (/m)', val: respRate, set: setRespRate },
                    { label: 'SpO2 (%)', val: spo2, set: setSpo2 },
                    { label: 'Weight (kg)', val: weightKg, set: setWeightKg },
                    { label: 'Height (cm)', val: heightCm, set: setHeightCm },
                    { label: 'Pain (0–10)', val: painScore, set: setPainScore },
                  ].map((f) => (
                    <div key={f.label}>
                      <label className="mb-1 block text-[11px] font-semibold text-[#64748B]">{f.label}</label>
                      <input type="number" step="any" value={f.val} onChange={(e) => f.set(e.target.value)} className="h-10 w-full rounded-[8px] border border-[#E2E8F0] px-2.5 text-sm" />
                    </div>
                  ))}
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#64748B]">BMI (auto)</label>
                    <div className="flex h-10 items-center rounded-[8px] border border-[#E2E8F0] bg-[#F8F9FD] px-2.5 text-sm font-semibold text-[#1E293B]">
                      {bmi ?? '—'}
                    </div>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-[11px] font-semibold text-[#64748B]">Pregnancy (where relevant)</label>
                    <select value={pregnancy} onChange={(e) => setPregnancy(e.target.value)} className="h-10 w-full rounded-[8px] border border-[#E2E8F0] px-2.5 text-sm">
                      <option value="">N/A</option>
                      <option value="No">No</option>
                      <option value="Yes">Yes</option>
                      <option value="Unknown">Unknown</option>
                    </select>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#1E293B]">Allergies (if reported)</label>
                    <input value={allergiesText} onChange={(e) => setAllergiesText(e.target.value)} placeholder="e.g. Penicillin" className="h-10 w-full rounded-[8px] border border-[#E2E8F0] px-3 text-sm" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#1E293B]">Current medicines</label>
                    <input value={currentMeds} onChange={(e) => setCurrentMeds(e.target.value)} className="h-10 w-full rounded-[8px] border border-[#E2E8F0] px-3 text-sm" />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#1E293B]">Triage note</label>
                  <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full rounded-[8px] border border-[#E2E8F0] p-2.5 text-sm" />
                </div>

                {/* Department + On-duty Doctor Cards (§8) */}
                <div className="space-y-3 rounded-[10px] border border-[#E2E8F0] bg-[#F8F9FD] p-4">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#1E293B]">Department *</label>
                    <select
                      value={deptId}
                      onChange={(e) => {
                        const chosen = departments.find((d) => d.id === e.target.value);
                        setDeptId(chosen?.id ?? '');
                        setDeptName(chosen?.name ?? '');
                        setAssignedDocId('');
                      }}
                      className="h-10 w-full rounded-[8px] border border-[#E2E8F0] bg-white px-3 text-sm"
                    >
                      <option value="">Choose department…</option>
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>{d.name}</option>
                      ))}
                    </select>
                  </div>

                  {deptName && (
                    <div>
                      <p className="mb-2 text-xs font-semibold text-[#1E293B]">On-duty doctors in {deptName}</p>
                      {loadingDocs ? (
                        <div className="h-14 animate-pulse rounded bg-[#E2E8F0]" />
                      ) : doctors.length === 0 ? (
                        <div className="rounded-[8px] border border-[#FED7AA] bg-[#FFF7ED] p-3 text-xs text-[#C2410C]">
                          No doctors are currently on duty in {deptName}. Ask a doctor to switch to <strong>On duty</strong> or choose another department.
                        </div>
                      ) : (
                        <div className="grid gap-2 sm:grid-cols-2">
                          {doctors.map((doc) => {
                            const active = assignedDocId === doc.user_id;
                            return (
                              <button
                                key={doc.user_id}
                                type="button"
                                onClick={() => setAssignedDocId(doc.user_id)}
                                className={`flex items-center justify-between rounded-[8px] border p-3 text-left transition ${active ? 'border-[#582BE8] bg-[#EEECFE]' : 'border-[#E2E8F0] bg-white hover:bg-[#F1F5F9]'}`}
                              >
                                <div>
                                  <p className="text-sm font-semibold text-[#1E293B]">{doc.full_name}</p>
                                  <p className="text-xs text-[#64748B]">{doc.specialty} · Room {doc.room_number}</p>
                                </div>
                                <div className="text-right">
                                  <span className="inline-flex items-center gap-1 rounded-full bg-[#F0FDF4] px-2 py-0.5 text-[11px] font-semibold text-[#15803D]">
                                    <UserCheck className="h-3 w-3" /> {doc.queue_count} waiting
                                  </span>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {selected.booked_doctor_id && assignedDocId && selected.booked_doctor_id !== assignedDocId && (
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#C2410C]">Reason for changing booked doctor *</label>
                      <input value={changeReason} onChange={(e) => setChangeReason(e.target.value)} className="h-10 w-full rounded-[8px] border border-[#FED7AA] bg-white px-3 text-sm" />
                    </div>
                  )}
                </div>

                {canPerformTriage && (
                  <div className="flex flex-wrap justify-end gap-2 pt-2">
                    <button
                      type="button"
                      disabled={busy || !deptName || !chiefComplaint.trim()}
                      onClick={() => void handleSubmit(true)}
                      className="inline-flex h-10 items-center gap-1.5 rounded-[8px] bg-[#DC2626] px-4 text-sm font-semibold text-white hover:bg-[#B91C1C] disabled:opacity-50"
                    >
                      <Siren className="h-4 w-4" /> Send to emergency
                    </button>
                    <button
                      type="button"
                      disabled={busy || !deptName || !chiefComplaint.trim() || (!selected.is_emergency && urgency !== 'red' && !assignedDocId)}
                      onClick={() => void handleSubmit(false)}
                      style={{ backgroundColor: accent }}
                      className="inline-flex h-10 items-center gap-1.5 rounded-[8px] px-4 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-4 w-4" /> {busy ? 'Sending…' : 'Send to doctor'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'waiting_doc' && (
        <div className="overflow-hidden rounded-[12px] border border-[#E2E8F0] bg-white">
          {waitingDoc.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#64748B]">No triaged patients waiting for a doctor.</div>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#E2E8F0] bg-[#F8F9FD] text-xs font-semibold uppercase text-[#64748B]">
                <tr>
                  <th className="px-4 py-3">Visit #</th>
                  <th className="px-4 py-3">Patient</th>
                  <th className="px-4 py-3">Department</th>
                  <th className="px-4 py-3">Assigned doctor</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {waitingDoc.map((v) => (
                  <tr key={v.id} className="h-[56px]">
                    <td className="px-4 font-mono text-xs">{v.visit_number}</td>
                    <td className="px-4 font-medium">{v.patient?.full_name}</td>
                    <td className="px-4 text-xs text-[#64748B]">{v.department_name}</td>
                    <td className="px-4 text-xs">{v.assigned_doctor_name || 'Unassigned'}</td>
                    <td className="px-4 text-right">
                      {canReassignDoctor && (
                        <button type="button" onClick={() => openReassign(v)} className="h-9 rounded-[8px] border border-[#E2E8F0] px-3 text-xs font-semibold text-[#582BE8]">
                          Reassign
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {tab === 'done' && (
        <div className="overflow-hidden rounded-[12px] border border-[#E2E8F0] bg-white">
          {doneToday.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#64748B]">No triages completed today yet.</div>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#E2E8F0] bg-[#F8F9FD] text-xs font-semibold uppercase text-[#64748B]">
                <tr>
                  <th className="px-4 py-3">Patient</th>
                  <th className="px-4 py-3">Complaint</th>
                  <th className="px-4 py-3">Urgency</th>
                  <th className="px-4 py-3">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {doneToday.map((d) => (
                  <tr key={d.id} className="h-[56px]">
                    <td className="px-4 font-medium">{d.patient?.full_name ?? '—'} <span className="text-xs text-[#64748B]">{d.patient?.mrn}</span></td>
                    <td className="px-4 text-xs text-[#475569]">{d.chief_complaint}</td>
                    <td className="px-4 text-xs uppercase font-semibold">{d.urgency}</td>
                    <td className="px-4 text-xs text-[#64748B]">{new Date(d.recorded_at).toLocaleTimeString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {reassignTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md space-y-4 rounded-[12px] bg-white p-6 shadow-xl">
            <h2 className="text-lg font-semibold text-[#1E293B]">Reassign waiting doctor</h2>
            <p className="text-xs text-[#64748B]">{reassignTarget.visit_number} · {reassignTarget.department_name}</p>
            <select value={newDocId} onChange={(e) => setNewDocId(e.target.value)} className="h-10 w-full rounded-[8px] border border-[#E2E8F0] px-3 text-sm">
              <option value="">Choose on-duty doctor…</option>
              {reassignDocs.map((d) => (
                <option key={d.user_id} value={d.user_id}>{d.full_name} (Room {d.room_number} · {d.queue_count} waiting)</option>
              ))}
            </select>
            <input value={reassignReason} onChange={(e) => setReassignReason(e.target.value)} placeholder="Reason (e.g. Dr went off duty)" className="h-10 w-full rounded-[8px] border border-[#E2E8F0] px-3 text-sm" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReassignTarget(null)} className="h-10 rounded-[8px] border border-[#E2E8F0] px-4 text-sm">Cancel</button>
              <button
                type="button"
                disabled={busy || !newDocId || reassignReason.trim().length < 3}
                onClick={() => void handleReassign()}
                style={{ backgroundColor: accent }}
                className="h-10 rounded-[8px] px-4 text-sm font-semibold text-white disabled:opacity-50"
              >
                Reassign
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
