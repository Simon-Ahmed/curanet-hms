import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Lock,
  Plus,
  RefreshCw,
  Save,
  Stethoscope,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { DoctorQueueRow, VisitDetailPayload } from './types';
import { formatWaitingTime } from './visitLogic';
import {
  addVisitDiagnosis,
  callDoctorPatient,
  fetchVisitDetail,
  listDoctorQueue,
  recallDoctorPatient,
  saveDoctorDraftNote,
  setMyDutyStatus,
  signAndFinishVisit,
} from './visitsApi';

export default function DoctorFlowPage({
  hospitalId,
  brandColor,
}: {
  hospitalId: string;
  brandColor?: string;
}) {
  const accent = /^#[0-9a-fA-F]{6}$/.test(brandColor ?? '') ? String(brandColor) : '#582BE8';
  const [tab, setTab] = useState<'waiting' | 'in_consultation' | 'completed'>('waiting');
  const [waiting, setWaiting] = useState<DoctorQueueRow[]>([]);
  const [inConsult, setInConsult] = useState<DoctorQueueRow[]>([]);
  const [completed, setCompleted] = useState<DoctorQueueRow[]>([]);
  const [dutyStatus, setDutyStatus] = useState<'on_duty' | 'off_duty'>('off_duty');
  const [roomNumber, setRoomNumber] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [detail, setDetail] = useState<VisitDetailPayload | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Consultation Note (private draft until Sign and finish!)
  const [historyText, setHistoryText] = useState('');
  const [examText, setExamText] = useState('');
  const [assessmentText, setAssessmentText] = useState('');
  const [planText, setPlanText] = useState('');
  const [adviceText, setAdviceText] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');

  // Diagnosis add form
  const [dxName, setDxName] = useState('');
  const [dxCode, setDxCode] = useState('');
  const [dxCertainty, setDxCertainty] = useState<'suspected' | 'probable' | 'confirmed'>('probable');

  const [signConfirmOpen, setSignConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const loadQueue = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await listDoctorQueue(hospitalId);
      setWaiting(res.waiting ?? []);
      setInConsult(res.inConsultation ?? []);
      setCompleted(res.completedToday ?? []);
      setDutyStatus(res.duty?.duty_status === 'on_duty' ? 'on_duty' : 'off_duty');
      setRoomNumber(res.duty?.room_number ?? '');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load your patients.');
    } finally {
      setLoading(false);
    }
  }, [hospitalId]);

  useEffect(() => {
    void loadQueue();
    const channel = supabase
      .channel(`doctor-queue-${hospitalId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'clinical_visits', filter: `hospital_id=eq.${hospitalId}` }, () => {
        void loadQueue();
      })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [hospitalId, loadQueue]);

  const openVisit = async (visitId: string) => {
    setLoadingDetail(true);
    setToast(null);
    try {
      const d = await fetchVisitDetail(hospitalId, visitId);
      setDetail(d);
      const draft = d.draftNote;
      const latestSigned = d.signedNotes?.[0];
      const src = draft ?? latestSigned;
      setHistoryText(src?.history_text ?? '');
      setExamText(src?.exam_text ?? '');
      setAssessmentText(src?.assessment_text ?? '');
      setPlanText(src?.plan_text ?? '');
      setAdviceText(src?.advice_text ?? '');
      setFollowUpDate(src?.follow_up_date ?? '');
    } catch (e) {
      setToast({ kind: 'err', text: e instanceof Error ? e.message : 'Access denied or visit unavailable.' });
      setDetail(null);
    } finally {
      setLoadingDetail(false);
    }
  };

  const toggleDuty = async (next: 'on_duty' | 'off_duty') => {
    setBusy(true);
    try {
      const res = await setMyDutyStatus(hospitalId, next, roomNumber.trim());
      setDutyStatus(res.staff.duty_status === 'on_duty' ? 'on_duty' : 'off_duty');
      setToast({
        kind: 'ok',
        text: `Duty status set to ${res.staff.duty_status === 'on_duty' ? 'On duty (visible to Triage)' : 'Off duty'}.`,
      });
    } catch (e) {
      setToast({ kind: 'err', text: e instanceof Error ? e.message : 'Could not update duty status.' });
    } finally {
      setBusy(false);
    }
  };

  const handleCall = async () => {
    if (!detail || busy) return;
    setBusy(true);
    try {
      await callDoctorPatient(hospitalId, detail.visit.id, detail.visit.version);
      await openVisit(detail.visit.id);
      await loadQueue();
      setToast({ kind: 'ok', text: `${detail.visit.visit_number} is now In consultation.` });
    } catch (e) {
      setToast({ kind: 'err', text: e instanceof Error ? e.message : 'Could not call patient.' });
    } finally {
      setBusy(false);
    }
  };

  const handleRecall = async (returnToQueue: boolean) => {
    if (!detail || busy) return;
    setBusy(true);
    try {
      await recallDoctorPatient(hospitalId, detail.visit.id, returnToQueue, detail.visit.version);
      await openVisit(detail.visit.id);
      await loadQueue();
      setToast({ kind: 'ok', text: returnToQueue ? 'Returned patient to waiting queue.' : 'Patient recalled.' });
    } catch (e) {
      setToast({ kind: 'err', text: e instanceof Error ? e.message : 'Could not recall patient.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveDraft = async () => {
    if (!detail || busy) return;
    setBusy(true);
    try {
      await saveDoctorDraftNote({
        hospitalId,
        visitId: detail.visit.id,
        historyText,
        examText,
        assessmentText,
        planText,
        adviceText,
        followUpDate,
      });
      setToast({ kind: 'ok', text: 'Private draft saved (only visible to you).' });
    } catch (e) {
      setToast({ kind: 'err', text: e instanceof Error ? e.message : 'Could not save draft.' });
    } finally {
      setBusy(false);
    }
  };

  const handleAddDx = async () => {
    if (!detail || busy || dxName.trim().length < 2) return;
    setBusy(true);
    try {
      await addVisitDiagnosis({
        hospitalId,
        visitId: detail.visit.id,
        diagnosisName: dxName.trim(),
        icdCode: dxCode.trim(),
        certainty: dxCertainty,
        isPrimary: (detail.diagnoses?.length ?? 0) === 0,
      });
      setDxName('');
      setDxCode('');
      await openVisit(detail.visit.id);
      setToast({ kind: 'ok', text: 'Diagnosis recorded.' });
    } catch (e) {
      setToast({ kind: 'err', text: e instanceof Error ? e.message : 'Could not add diagnosis.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSignAndFinish = async () => {
    if (!detail || busy) return;
    setBusy(true);
    try {
      await signAndFinishVisit({
        hospitalId,
        visitId: detail.visit.id,
        historyText,
        examText,
        assessmentText,
        planText,
        adviceText,
        followUpDate,
        expectedVersion: detail.visit.version,
      });
      setSignConfirmOpen(false);
      await openVisit(detail.visit.id);
      await loadQueue();
      setToast({ kind: 'ok', text: 'Consultation signed and locked. Visit completed.' });
    } catch (e) {
      setSignConfirmOpen(false);
      setToast({ kind: 'err', text: e instanceof Error ? e.message : 'Could not sign and finish.' });
    } finally {
      setBusy(false);
    }
  };

  const list = tab === 'waiting' ? waiting : tab === 'in_consultation' ? inConsult : completed;
  const latestVitals = detail?.vitals?.[0] as Record<string, unknown> | undefined;
  const latestTriage = detail?.triageAssessments?.[0] as Record<string, unknown> | undefined;
  const isLocked = Boolean(detail?.visit.locked || detail?.visit.status === 'completed');

  return (
    <div className="space-y-5" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#1E293B]">My Patients</h1>
          <p className="text-sm text-[#64748B]">Strictly patients assigned to you. Drafts stay private until signed.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 rounded-[10px] border border-[#E2E8F0] bg-white px-3 py-2">
          <input
            value={roomNumber}
            onChange={(e) => setRoomNumber(e.target.value)}
            placeholder="Room #"
            className="h-8 w-24 rounded border border-[#E2E8F0] px-2 text-xs"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => void toggleDuty(dutyStatus === 'on_duty' ? 'off_duty' : 'on_duty')}
            className={`h-8 rounded-full px-3 text-xs font-semibold transition ${dutyStatus === 'on_duty' ? 'bg-[#15803D] text-white' : 'bg-[#F1F5F9] text-[#475569] border border-[#CBD5E1]'}`}
          >
            {dutyStatus === 'on_duty' ? 'On duty' : 'Off duty'}
          </button>
          <button type="button" onClick={() => void loadQueue()} className="inline-flex h-8 items-center gap-1 rounded border border-[#E2E8F0] px-2 text-xs">
            <RefreshCw className="h-3.5 w-3.5" />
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
          { id: 'waiting' as const, label: `Waiting (${waiting.length})` },
          { id: 'in_consultation' as const, label: `In consultation (${inConsult.length})` },
          { id: 'completed' as const, label: `Completed today (${completed.length})` },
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
          <button type="button" onClick={() => void loadQueue()} className="underline font-semibold">Retry</button>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Left queue */}
        <div className="overflow-hidden rounded-[12px] border border-[#E2E8F0] bg-white lg:col-span-4">
          {loading ? (
            <div className="space-y-2 p-4"><div className="h-12 animate-pulse rounded bg-[#F1F5F9]" /></div>
          ) : list.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#64748B]">No patients in this tab.</div>
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {list.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => void openVisit(v.id)}
                  className={`flex w-full items-center justify-between p-4 text-left transition ${detail?.visit.id === v.id ? 'bg-[#EEECFE]' : 'hover:bg-[#F8F9FD]'}`}
                >
                  <div>
                    <p className="text-sm font-semibold text-[#1E293B]">
                      {v.patient?.full_name ?? '—'}
                      {v.is_emergency && <span className="ml-1.5 rounded bg-[#FEF2F2] px-1.5 py-0.5 text-[10px] font-bold text-[#DC2626]">EMERGENCY</span>}
                    </p>
                    <p className="font-mono text-xs text-[#64748B]">{v.visit_number} · {v.patient?.mrn}</p>
                  </div>
                  <span className="text-xs text-[#64748B]">{formatWaitingTime(v.created_at)}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right consultation chart & notes */}
        <div className="rounded-[12px] border border-[#E2E8F0] bg-white p-5 lg:col-span-8">
          {loadingDetail ? (
            <div className="space-y-3"><div className="h-20 animate-pulse rounded bg-[#F1F5F9]" /><div className="h-40 animate-pulse rounded bg-[#F1F5F9]" /></div>
          ) : !detail ? (
            <div className="flex min-h-[320px] flex-col items-center justify-center text-center text-sm text-[#64748B]">
              <Stethoscope className="mb-2 h-8 w-8 text-[#CBD5E1]" />
              Select one of your assigned patients to review triage vitals and start consultation.
            </div>
          ) : (
            <div className="space-y-4">
              {/* Patient Header with red allergy badge */}
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E2E8F0] pb-3">
                <div>
                  <h2 className="text-lg font-bold text-[#1E293B]">{String(detail.patient?.full_name ?? '')}</h2>
                  <p className="text-xs text-[#64748B]">
                    MRN: {String(detail.patient?.mrn ?? '')} · {String(detail.patient?.age_years ?? '')}y · {String(detail.patient?.sex ?? '')} · {detail.visit.visit_number} · {detail.visit.department_name}
                  </p>
                  {(detail.allergies?.length ?? 0) > 0 && (
                    <div className="mt-1.5 inline-flex items-center gap-1 rounded-full border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-0.5 text-xs font-bold text-[#DC2626]">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      Allergies: {detail.allergies.map((a) => String(a.substance)).join(', ')}
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {detail.visit.status === 'waiting_doctor' && (
                    <button type="button" disabled={busy} onClick={() => void handleCall()} style={{ backgroundColor: accent }} className="h-10 rounded-[8px] px-4 text-sm font-semibold text-white">
                      Call patient
                    </button>
                  )}
                  {detail.visit.status === 'in_consultation' && (
                    <>
                      <button type="button" disabled={busy} onClick={() => void handleRecall(false)} className="h-9 rounded-[8px] border border-[#FED7AA] px-3 text-xs font-semibold text-[#C2410C]">
                        Recall
                      </button>
                      <button type="button" disabled={busy} onClick={() => void handleRecall(true)} className="h-9 rounded-[8px] border border-[#E2E8F0] px-3 text-xs font-semibold text-[#475569]">
                        Not present
                      </button>
                    </>
                  )}
                  {isLocked && (
                    <span className="inline-flex h-9 items-center gap-1 rounded-full border border-[#BBF7D0] bg-[#F0FDF4] px-3 text-xs font-semibold text-[#15803D]">
                      <Lock className="h-3.5 w-3.5" /> Signed &amp; locked
                    </span>
                  )}
                </div>
              </div>

              {/* Today's Triage & Vitals Preview */}
              {(latestTriage || latestVitals) && (
                <div className="rounded-[10px] border border-[#E2E8F0] bg-[#F8F9FD] p-3 text-xs space-y-1.5">
                  <p className="font-semibold text-[#1E293B]">Today&apos;s triage &amp; vitals</p>
                  {latestTriage && <p><strong>Complaint:</strong> {String(latestTriage.chief_complaint ?? '')} · <strong>Urgency:</strong> {String(latestTriage.urgency ?? '').toUpperCase()}</p>}
                  {latestVitals && (
                    <p className="text-[#475569]">
                      Temp: {String(latestVitals.temp_c ?? '—')}°C · BP: {String(latestVitals.bp_systolic ?? '—')}/{String(latestVitals.bp_diastolic ?? '—')} · Pulse: {String(latestVitals.pulse_bpm ?? '—')} · SpO2: {String(latestVitals.spo2_pct ?? '—')}% · Weight: {String(latestVitals.weight_kg ?? '—')} kg · BMI: {String(latestVitals.bmi ?? '—')}
                    </p>
                  )}
                </div>
              )}

              {/* Consultation Notes */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-[#1E293B]">Consultation notes</h3>
                  {!isLocked && (
                    <button type="button" disabled={busy} onClick={() => void handleSaveDraft()} className="inline-flex h-9 items-center gap-1 rounded-[8px] border border-[#E2E8F0] px-3 text-xs font-semibold text-[#1E293B]">
                      <Save className="h-3.5 w-3.5" /> Save draft
                    </button>
                  )}
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {[
                    { label: 'History', val: historyText, set: setHistoryText },
                    { label: 'Examination', val: examText, set: setExamText },
                    { label: 'Assessment', val: assessmentText, set: setAssessmentText },
                    { label: 'Plan', val: planText, set: setPlanText },
                    { label: 'Patient advice', val: adviceText, set: setAdviceText },
                  ].map((f) => (
                    <div key={f.label}>
                      <label className="mb-1 block text-xs font-semibold text-[#64748B]">{f.label}</label>
                      <textarea rows={2} disabled={isLocked} value={f.val} onChange={(e) => f.set(e.target.value)} className="w-full rounded-[8px] border border-[#E2E8F0] p-2.5 text-sm disabled:bg-[#F8F9FD]" />
                    </div>
                  ))}
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#64748B]">Follow-up date (optional)</label>
                    <input type="date" disabled={isLocked} value={followUpDate} onChange={(e) => setFollowUpDate(e.target.value)} className="h-10 w-full rounded-[8px] border border-[#E2E8F0] px-3 text-sm disabled:bg-[#F8F9FD]" />
                  </div>
                </div>
              </div>

              {/* Diagnoses */}
              <div className="space-y-2 rounded-[10px] border border-[#E2E8F0] bg-[#F8F9FD] p-4">
                <h3 className="text-sm font-semibold text-[#1E293B]">Diagnoses</h3>
                {(detail.diagnoses ?? []).length === 0 ? (
                  <p className="text-xs text-[#64748B]">No diagnosis added yet (at least 1 required before signing).</p>
                ) : (
                  <ul className="space-y-1 text-xs">
                    {(detail.diagnoses ?? []).map((dx) => (
                      <li key={dx.id} className="flex items-center justify-between rounded bg-white px-3 py-2 border border-[#E2E8F0]">
                        <span><strong>{dx.diagnosis_name}</strong>{dx.icd_code ? ` (${dx.icd_code})` : ''}</span>
                        <span className="rounded-full bg-[#EEECFE] px-2 py-0.5 font-semibold text-[#582BE8] capitalize">{dx.certainty}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {!isLocked && (
                  <div className="grid gap-2 pt-1 sm:grid-cols-12">
                    <input value={dxName} onChange={(e) => setDxName(e.target.value)} placeholder="Diagnosis name" className="h-10 rounded-[8px] border border-[#E2E8F0] bg-white px-3 text-sm sm:col-span-5" />
                    <input value={dxCode} onChange={(e) => setDxCode(e.target.value)} placeholder="Code (optional)" className="h-10 rounded-[8px] border border-[#E2E8F0] bg-white px-3 text-sm sm:col-span-2" />
                    <select value={dxCertainty} onChange={(e) => setDxCertainty(e.target.value as typeof dxCertainty)} className="h-10 rounded-[8px] border border-[#E2E8F0] bg-white px-2 text-sm sm:col-span-3">
                      <option value="suspected">Suspected</option>
                      <option value="probable">Probable</option>
                      <option value="confirmed">Confirmed</option>
                    </select>
                    <button type="button" disabled={busy || dxName.trim().length < 2} onClick={() => void handleAddDx()} className="inline-flex h-10 items-center justify-center gap-1 rounded-[8px] border border-[#582BE8] bg-white px-3 text-xs font-semibold text-[#582BE8] sm:col-span-2 disabled:opacity-50">
                      <Plus className="h-3.5 w-3.5" /> Add
                    </button>
                  </div>
                )}
              </div>

              {!isLocked && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                  <p className="text-[11px] text-[#64748B]">Lab orders, prescriptions, referrals &amp; amendments arrive in later phases.</p>
                  <button
                    type="button"
                    disabled={busy || (detail.diagnoses?.length ?? 0) === 0}
                    onClick={() => setSignConfirmOpen(true)}
                    style={{ backgroundColor: accent }}
                    className="inline-flex h-10 items-center gap-2 rounded-[8px] px-5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-4 w-4" /> Sign and finish
                  </button>
                </div>
              )}

              {/* Previous visits summary */}
              {(detail.previousVisits?.length ?? 0) > 0 && (
                <div className="border-t border-[#E2E8F0] pt-3">
                  <p className="mb-1.5 text-xs font-semibold text-[#64748B]">Previous visits</p>
                  <div className="space-y-1 text-xs text-[#475569]">
                    {detail.previousVisits!.map((pv, idx) => (
                      <p key={idx}>{String(pv.visit_number)} · {String(pv.department_name || '—')} · {String(pv.diagnosis || pv.status)}</p>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {signConfirmOpen && detail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md space-y-4 rounded-[12px] bg-white p-6 shadow-xl">
            <h2 className="text-lg font-semibold text-[#1E293B]">Sign and finish consultation?</h2>
            <p className="text-sm text-[#475569]">
              Signing locks this consultation note permanently for <strong>{String(detail.patient?.full_name ?? detail.visit.visit_number)}</strong> and marks the visit Completed.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setSignConfirmOpen(false)} className="h-10 rounded-[8px] border border-[#E2E8F0] px-4 text-sm">Cancel</button>
              <button type="button" disabled={busy} onClick={() => void handleSignAndFinish()} style={{ backgroundColor: accent }} className="h-10 rounded-[8px] px-4 text-sm font-semibold text-white disabled:opacity-50">
                {busy ? 'Signing…' : 'Confirm & sign'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
