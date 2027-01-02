import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  FlaskConical,
  RefreshCw,
  Stethoscope,
  XCircle,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { OnboardingConfiguration } from '../lib/onboarding/types';
import {
  FEE_STAGE_LABELS,
  VISIT_PAYER_LABELS,
  VISIT_STATUS_META,
  type VisitDetailPayload,
} from './types';
import { getEarlyAndCriticalSummary } from './visitLogic';
import {
  clearVisitPayment,
  completeVisitTriage,
  fetchVisitDetail,
  finalizeVisitOutcome,
  markVisitLeftEarlyOrCancel,
  orderDiagnosticBatch,
  recollectSampleForVisit,
  rejectSampleForVisit,
  saveDoctorAssessment,
  startVisitConsultation,
} from './visitsApi';

const TERMINAL = new Set(['completed', 'admitted', 'referred_external', 'left_early', 'cancelled']);

export default function VisitDetailPage({
  hospitalId,
  visitId,
  config,
  activeRoleId,
  brandColor,
  onBack,
}: {
  hospitalId: string;
  visitId: string;
  config: OnboardingConfiguration;
  activeRoleId: string;
  brandColor?: string;
  onBack: () => void;
}) {
  const accent = /^#[0-9a-fA-F]{6}$/.test(brandColor ?? '') ? String(brandColor) : '#582BE8';
  const role = activeRoleId.toLowerCase();
  const isAdmin = role === 'hospital_admin';
  const isCashier = isAdmin || role === 'cashier';
  const isTriage = isAdmin || ['nurse', 'triage_nurse', 'registered_nurse', 'staff_nurse', 'midwife', 'doctor', 'clinical_officer'].includes(role);
  const isDoctor = isAdmin || ['doctor', 'physician', 'specialist', 'surgeon', 'clinical_officer', 'paediatrician', 'pediatrician'].includes(role);

  const departments = config.organization?.departments ?? [];
  const wards = config.services?.details?.inpatient?.wards ?? [];
  const enabledPayMethods = config.finance?.paymentMethods?.length ? config.finance.paymentMethods : ['cash'];

  const [data, setData] = useState<VisitDetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Cashier form
  const [payMethod, setPayMethod] = useState(enabledPayMethods[0] ?? 'cash');

  // Triage form
  const [tDept, setTDept] = useState(departments[0]?.name ?? 'Outpatient');
  const [tUrgency, setTUrgency] = useState('routine');
  const [tComplaint, setTComplaint] = useState('');
  const [tTemp, setTTemp] = useState('');
  const [tSys, setTSys] = useState('');
  const [tDia, setTDia] = useState('');
  const [tPulse, setTPulse] = useState('');
  const [tSpo2, setTSpo2] = useState('');
  const [tNotes, setTNotes] = useState('');

  // Doctor assessment & batch orders
  const [diagnosis, setDiagnosis] = useState('');
  const [summary, setSummary] = useState('');
  const [batchPriority, setBatchPriority] = useState<'Routine' | 'Urgent' | 'STAT'>('Routine');
  const [isRepeat, setIsRepeat] = useState(false);
  const [repeatReason, setRepeatReason] = useState('');
  const [labName, setLabName] = useState('');
  const [imgModality, setImgModality] = useState('X-Ray');
  const [imgName, setImgName] = useState('');
  const [pendingLabs, setPendingLabs] = useState<Array<{ testName: string; specimenType: string; serviceCode: string }>>([]);
  const [pendingImgs, setPendingImgs] = useState<Array<{ modality: string; studyName: string; serviceCode: string }>>([]);

  // Doctor outcomes
  const [outcome, setOutcome] = useState<'no_test_no_meds' | 'no_meds' | 'admitted' | 'referred_internal' | 'referred_external' | 'follow_up'>('no_test_no_meds');
  const [outcomeNotes, setOutcomeNotes] = useState('');
  const [targetWard, setTargetWard] = useState(wards[0]?.name ?? 'Medical Ward A');
  const [refDept, setRefDept] = useState(departments[0]?.name ?? '');
  const [destHospital, setDestHospital] = useState('');
  const [followDate, setFollowDate] = useState('');
  const [followTime, setFollowTime] = useState('09:00');

  // Side exit (left early / cancel + Module 4 refund)
  const [exitModal, setExitModal] = useState<'left_early' | 'cancel' | null>(null);
  const [exitReason, setExitReason] = useState('');
  const [reqRefund, setReqRefund] = useState(true);
  const [rejectLabId, setRejectLabId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const payload = await fetchVisitDetail(hospitalId, visitId);
      setData(payload);
      if (payload.visit.chief_complaint && !tComplaint) setTComplaint(payload.visit.chief_complaint);
      if (payload.visit.diagnosis && !diagnosis) setDiagnosis(payload.visit.diagnosis);
      if (payload.visit.clinical_summary && !summary) setSummary(payload.visit.clinical_summary);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load visit details.');
    } finally {
      setLoading(false);
    }
  }, [diagnosis, hospitalId, summary, tComplaint, visitId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const ch = supabase
      .channel(`visit-detail-${visitId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'clinical_visits', filter: `id=eq.${visitId}` }, () => { void load(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'lab_orders', filter: `visit_id=eq.${visitId}` }, () => { void load(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'imaging_orders', filter: `visit_id=eq.${visitId}` }, () => { void load(); })
      .subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [load, visitId]);

  const runAction = async (fn: () => Promise<unknown>, okText: string) => {
    setBusy(true);
    setNotice(null);
    try {
      await fn();
      setNotice({ kind: 'ok', text: okText });
      await load();
    } catch (e) {
      setNotice({ kind: 'err', text: e instanceof Error ? e.message : 'Action failed.' });
    } finally {
      setBusy(false);
    }
  };

  if (loading && !data) {
    return <div className="rounded-2xl border border-[#E2E8F0] bg-white p-8 text-center text-xs text-[#64748B]">Loading visit record…</div>;
  }
  if (error || !data) {
    return (
      <div className="space-y-3 rounded-2xl border border-[#FECACA] bg-[#FEF2F2] p-6 text-xs text-[#DC2626]">
        <p>{error || 'Visit not found.'}</p>
        <button type="button" onClick={onBack} className="rounded-lg bg-white px-3 py-1.5 font-semibold text-[#1E293B]">Back to queue</button>
      </div>
    );
  }

  const { visit, events, batches, invoices, labOrders, imagingOrders } = data;
  const pt = (data.patient ?? {}) as Record<string, unknown>;
  const meta = VISIT_STATUS_META[visit.status] ?? VISIT_STATUS_META.registered;
  const isClosed = TERMINAL.has(visit.status);
  const resultSummary = getEarlyAndCriticalSummary(labOrders, imagingOrders);
  const paidTotal = invoices
    .filter((i) => i.status === 'paid')
    .reduce((sum, i) => sum + Number(i.patient_payable_etb ?? i.amount_etb ?? 0), 0);
  const pendingInv = invoices.find((i) => i.id === visit.pending_invoice_id) ?? null;

  return (
    <div className="space-y-4" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      {/* Top Visit Banner */}
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#F8F9FD]"
          >
            <ArrowLeft className="h-4 w-4 text-[#1E293B]" />
          </button>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-base font-bold" style={{ color: accent }}>{visit.visit_number}</span>
              <span
                className="rounded-full border px-2.5 py-0.5 text-[11px] font-semibold"
                style={{ color: meta.color, backgroundColor: meta.bg, borderColor: meta.border }}
              >
                {meta.label}
              </span>
              {visit.is_emergency && (
                <span className="rounded-full bg-[#DC2626] px-2.5 py-0.5 text-[11px] font-bold text-white">EMERGENCY</span>
              )}
              {visit.department_name && (
                <span className="rounded-full bg-[#F1F5F9] px-2.5 py-0.5 text-[11px] font-semibold text-[#334155]">{visit.department_name}</span>
              )}
            </div>
            <p className="mt-1 text-sm font-bold text-[#16132b]">
              {String(pt.full_name ?? 'Patient')}{' '}
              <span className="font-mono text-xs font-medium text-[#64748B]">({String(pt.mrn ?? '')})</span>
            </p>
            <p className="text-[11px] text-[#64748B]">
              {String(pt.sex ?? '')} · {String(pt.age_years ?? '')}y · Payer: {VISIT_PAYER_LABELS[visit.payer_type_snapshot] ?? visit.payer_type_snapshot}
              {visit.card_fee_status === 'not_needed_valid' ? ' · Card valid' : ''}
              {visit.deferred_balance_etb > 0 ? ` · Deferred balance: ${visit.deferred_balance_etb} ETB` : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void load()} className="inline-flex items-center gap-1 rounded-xl border border-[#E2E8F0] px-3 py-1.5 text-xs font-semibold">
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
          {!isClosed && (
            <>
              <button
                type="button"
                onClick={() => { setExitModal('left_early'); setExitReason(''); setReqRefund(paidTotal > 0); }}
                className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-[#475569]"
              >
                Left early
              </button>
              <button
                type="button"
                onClick={() => { setExitModal('cancel'); setExitReason(''); setReqRefund(paidTotal > 0); }}
                className="inline-flex items-center gap-1 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-1.5 text-xs font-semibold text-[#DC2626]"
              >
                <XCircle className="h-3.5 w-3.5" /> Cancel visit
              </button>
            </>
          )}
        </div>
      </div>

      {notice && (
        <div className={`rounded-xl border px-4 py-2.5 text-xs font-medium ${notice.kind === 'ok' ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]' : 'border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]'}`}>
          {notice.text}
        </div>
      )}

      {/* Critical / Early Result Alert Banner — visible to doctor EVEN while waiting_test! */}
      {!data.clinicalLocked && (resultSummary.hasCritical || resultSummary.hasEarlyVerified) && (
        <div className={`rounded-2xl border p-4 text-xs ${resultSummary.hasCritical ? 'border-[#FCA5A5] bg-[#FEF2F2] text-[#991B1B]' : 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1E40AF]'}`}>
          <p className="flex items-center gap-1.5 font-bold">
            <AlertTriangle className="h-4 w-4" />
            {resultSummary.hasCritical
              ? 'CRITICAL RESULT AVAILABLE — Immediate clinician review required'
              : 'Early verified result(s) available for doctor review'}
          </p>
          <p className="mt-1">
            Verified (doctor-visible): <strong>{resultSummary.verifiedNotReleasedCount}</strong> · Released to patient app: <strong>{resultSummary.releasedToPatientCount}</strong>.
            *(Verification and patient release remain strictly separate.)*
          </p>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        {/* LEFT 2 COLUMNS: Active Step Workspace */}
        <div className="space-y-4 lg:col-span-2">
          {/* CASHIER PANEL */}
          {visit.status === 'waiting_payment' && pendingInv && (
            <section className="space-y-3 rounded-2xl border border-[#FED7AA] bg-[#FFF7ED] p-5 text-xs">
              <h2 className="flex items-center gap-2 text-sm font-bold text-[#9A3412]">
                <CreditCard className="h-4 w-4" /> Waiting Payment — {FEE_STAGE_LABELS[visit.pending_fee_stage ?? ''] ?? 'Visit Fee'}
              </h2>
              <p className="text-[#7C2D12]">
                Invoice <span className="font-mono font-bold">{String(pendingInv.invoice_number)}</span> ·{' '}
                {String(pendingInv.service_name)} · Payable:{' '}
                <strong>{String(pendingInv.patient_payable_etb ?? pendingInv.amount_etb)} ETB</strong>
              </p>
              {isCashier ? (
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value)}
                    className="rounded-xl border border-[#FED7AA] bg-white px-3 py-2 text-xs font-medium"
                  >
                    {enabledPayMethods.map((m) => (
                      <option key={m} value={m}>{m.replace(/_/g, ' ')}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void runAction(() => clearVisitPayment(hospitalId, visit.id, payMethod), 'Payment cleared — visit moved to the next queue.')}
                    className="rounded-xl bg-[#15803D] px-5 py-2 font-semibold text-white disabled:opacity-50"
                  >
                    {busy ? 'Saving…' : 'Confirm Payment & Advance'}
                  </button>
                </div>
              ) : (
                <p className="font-medium text-[#C2410C]">Waiting for Cashier to collect payment.</p>
              )}
            </section>
          )}

          {/* TRIAGE PANEL */}
          {(visit.status === 'triage' || visit.status === 'registered') && isTriage && (
            <section className="space-y-3 rounded-2xl border border-[#E2E8F0] bg-white p-5 text-xs shadow-sm">
              <h2 className="flex items-center gap-2 text-sm font-bold text-[#16132b]">
                <Activity className="h-4 w-4" style={{ color: accent }} /> Triage Intake &amp; Department Selection
              </h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold text-[#475569]">Route to department *</label>
                  <select value={tDept} onChange={(e) => setTDept(e.target.value)} className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2">
                    {departments.length === 0 && <option value="Outpatient">Outpatient</option>}
                    {departments.map((d) => <option key={d.id} value={d.name}>{d.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#475569]">Urgency *</label>
                  <select value={tUrgency} onChange={(e) => setTUrgency(e.target.value)} className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2">
                    <option value="routine">Routine</option>
                    <option value="green">Green — Standard</option>
                    <option value="yellow">Yellow — Priority</option>
                    <option value="orange">Orange — Very Urgent</option>
                    <option value="red">Red — Emergency (bypass payment)</option>
                  </select>
                </div>
                <input value={tComplaint} onChange={(e) => setTComplaint(e.target.value)} placeholder="Chief complaint / symptoms *" className="sm:col-span-2 rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2" />
                <input value={tTemp} onChange={(e) => setTTemp(e.target.value)} placeholder="Temp °C" className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2" />
                <div className="grid grid-cols-2 gap-2">
                  <input value={tSys} onChange={(e) => setTSys(e.target.value)} placeholder="BP sys" className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2" />
                  <input value={tDia} onChange={(e) => setTDia(e.target.value)} placeholder="BP dia" className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2" />
                </div>
                <input value={tPulse} onChange={(e) => setTPulse(e.target.value)} placeholder="Pulse bpm" className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2" />
                <input value={tSpo2} onChange={(e) => setTSpo2(e.target.value)} placeholder="SpO2 %" className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2" />
                <textarea value={tNotes} onChange={(e) => setTNotes(e.target.value)} placeholder="Triage notes" rows={2} className="sm:col-span-2 rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2" />
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  const matched = departments.find((d) => d.name === tDept);
                  void runAction(
                    () => completeVisitTriage({
                      hospitalId, visitId: visit.id, departmentId: matched?.id ?? null, departmentName: tDept,
                      urgency: tUrgency, chiefComplaint: tComplaint, notes: tNotes,
                      tempC: tTemp, bpSystolic: tSys, bpDiastolic: tDia, pulseBpm: tPulse, spo2Pct: tSpo2,
                    }),
                    `Triage saved — routed to ${tDept}.`,
                  );
                }}
                className="rounded-xl px-5 py-2.5 font-semibold text-white disabled:opacity-50"
                style={{ backgroundColor: accent }}
              >
                {busy ? 'Saving…' : 'Complete Triage & Route Patient'}
              </button>
            </section>
          )}

          {/* DOCTOR WORKSPACE */}
          {isDoctor && !isClosed && ['waiting_doctor', 'in_consultation', 'results_ready', 'waiting_test'].includes(visit.status) && (
            <section className="space-y-4 rounded-2xl border border-[#E2E8F0] bg-white p-5 text-xs shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-sm font-bold text-[#16132b]">
                  <Stethoscope className="h-4 w-4" style={{ color: accent }} /> Doctor Consultation
                </h2>
                {visit.status !== 'in_consultation' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void runAction(() => startVisitConsultation(hospitalId, visit.id), 'Visit moved to In consultation.')}
                    className="rounded-xl px-4 py-1.5 font-semibold text-white"
                    style={{ backgroundColor: accent }}
                  >
                    Start Consultation
                  </button>
                )}
              </div>

              {/* Assessment */}
              <div className="space-y-2">
                <input value={diagnosis} onChange={(e) => setDiagnosis(e.target.value)} placeholder="Diagnosis / clinical impression *" className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2" />
                <textarea value={summary} onChange={(e) => setSummary(e.target.value)} rows={2} placeholder="Examination findings & plan" className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2" />
                <button
                  type="button"
                  disabled={busy || !diagnosis.trim()}
                  onClick={() => void runAction(() => saveDoctorAssessment(hospitalId, visit.id, diagnosis, summary), 'Assessment saved.')}
                  className="rounded-xl border border-[#E2E8F0] bg-white px-4 py-2 font-semibold text-[#1E293B]"
                >
                  Save Diagnosis
                </button>
              </div>

              {/* Order Diagnostic Batch (1 combined invoice per batch; supports Repeat Tests!) */}
              <div className="space-y-2 border-t border-[#E2E8F0] pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-bold text-[#16132b]">Order Lab / Imaging Batch (Phase 1 stops at Waiting test)</p>
                  <label className="flex items-center gap-1.5 text-[11px] font-medium text-[#475569]">
                    <input type="checkbox" checked={isRepeat} onChange={(e) => setIsRepeat(e.target.checked)} /> Repeat test batch
                  </label>
                </div>
                {isRepeat && (
                  <input value={repeatReason} onChange={(e) => setRepeatReason(e.target.value)} placeholder="Reason for repeat test" className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2" />
                )}
                <div className="grid gap-2 sm:grid-cols-3">
                  <div className="flex gap-1 sm:col-span-2">
                    <input value={labName} onChange={(e) => setLabName(e.target.value)} placeholder="Lab test (e.g. CBC, Malaria RDT)" className="flex-1 rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2" />
                    <button
                      type="button"
                      onClick={() => {
                        if (!labName.trim()) return;
                        setPendingLabs((p) => [...p, { testName: labName.trim(), specimenType: 'Blood (EDTA)', serviceCode: 'LAB_TEST' }]);
                        setLabName('');
                      }}
                      className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 font-semibold"
                    >
                      + Lab
                    </button>
                  </div>
                  <select value={batchPriority} onChange={(e) => setBatchPriority(e.target.value as 'Routine' | 'Urgent' | 'STAT')} className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2">
                    <option value="Routine">Routine</option>
                    <option value="Urgent">Urgent</option>
                    <option value="STAT">STAT</option>
                  </select>
                </div>
                <div className="flex flex-wrap gap-2">
                  <select value={imgModality} onChange={(e) => setImgModality(e.target.value)} className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2">
                    <option value="X-Ray">X-Ray</option>
                    <option value="Ultrasound">Ultrasound</option>
                    <option value="CT">CT</option>
                    <option value="MRI">MRI</option>
                    <option value="ECG">ECG</option>
                  </select>
                  <input value={imgName} onChange={(e) => setImgName(e.target.value)} placeholder="Study name (e.g. Chest PA)" className="flex-1 rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2" />
                  <button
                    type="button"
                    onClick={() => {
                      if (!imgName.trim()) return;
                      setPendingImgs((p) => [...p, { modality: imgModality, studyName: imgName.trim(), serviceCode: 'IMG_TEST' }]);
                      setImgName('');
                    }}
                    className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 font-semibold"
                  >
                    + Imaging
                  </button>
                </div>
                {(pendingLabs.length > 0 || pendingImgs.length > 0) && (
                  <div className="space-y-1.5 rounded-xl border border-[#DDD6FE] bg-[#F6F5FF] p-3">
                    <p className="font-semibold text-[#4419C6]">Queued in this single invoice batch ({pendingLabs.length + pendingImgs.length}):</p>
                    <p className="text-[#334155]">
                      {[...pendingLabs.map((l) => l.testName), ...pendingImgs.map((i) => `${i.modality} ${i.studyName}`)].join(' • ')}
                    </p>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void runAction(async () => {
                        await orderDiagnosticBatch({
                          hospitalId, visitId: visit.id, priority: batchPriority, isRepeat, repeatReason,
                          labTests: pendingLabs, imagingTests: pendingImgs,
                        });
                        setPendingLabs([]);
                        setPendingImgs([]);
                        setIsRepeat(false);
                        setRepeatReason('');
                      }, 'Order batch created (one combined invoice).')}
                      className="rounded-xl px-4 py-2 font-semibold text-white"
                      style={{ backgroundColor: accent }}
                    >
                      Submit Order Batch
                    </button>
                  </div>
                )}
              </div>

              {/* Finalize Outcome */}
              <div className="space-y-2 border-t border-[#E2E8F0] pt-4">
                <p className="font-bold text-[#16132b]">Visit Outcome</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <select value={outcome} onChange={(e) => setOutcome(e.target.value as typeof outcome)} className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2">
                    <option value="no_test_no_meds">Complete (no test / no medicine needed)</option>
                    <option value="no_meds">Complete (no medicine needed)</option>
                    <option value="admitted">Admit to ward</option>
                    <option value="referred_internal">Refer to another department</option>
                    <option value="referred_external">Refer to another hospital</option>
                    <option value="follow_up">Schedule follow-up</option>
                  </select>
                  {outcome === 'admitted' && (
                    <select value={targetWard} onChange={(e) => setTargetWard(e.target.value)} className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2">
                      {wards.length === 0 && <option value="Medical Ward A">Medical Ward A</option>}
                      {wards.map((w) => <option key={w.id} value={w.name}>{w.name}</option>)}
                    </select>
                  )}
                  {outcome === 'referred_internal' && (
                    <select value={refDept} onChange={(e) => setRefDept(e.target.value)} className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2">
                      {departments.map((d) => <option key={d.id} value={d.name}>{d.name}</option>)}
                    </select>
                  )}
                  {outcome === 'referred_external' && (
                    <input value={destHospital} onChange={(e) => setDestHospital(e.target.value)} placeholder="Destination hospital name *" className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2" />
                  )}
                  {outcome === 'follow_up' && (
                    <div className="flex gap-2">
                      <input type="date" value={followDate} onChange={(e) => setFollowDate(e.target.value)} className="flex-1 rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2" />
                      <input type="time" value={followTime} onChange={(e) => setFollowTime(e.target.value)} className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2" />
                    </div>
                  )}
                </div>
                <input value={outcomeNotes} onChange={(e) => setOutcomeNotes(e.target.value)} placeholder="Outcome / referral notes" className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2" />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    const targetDept = departments.find((d) => d.name === refDept);
                    void runAction(
                      () => finalizeVisitOutcome({
                        hospitalId, visitId: visit.id, outcome, notes: outcomeNotes,
                        targetWard, toDepartmentId: targetDept?.id ?? null, toDepartmentName: refDept,
                        destinationHospital: destHospital, followUpDate: followDate, followUpTime: followTime,
                      }),
                      'Outcome saved.',
                    );
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#15803D] px-5 py-2 font-semibold text-white"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" /> Save Outcome
                </button>
              </div>
            </section>
          )}

          {/* DIAGNOSTIC BATCHES & EARLY RESULTS */}
          {(batches.length > 0 || labOrders.length > 0 || imagingOrders.length > 0) && (
            <section className="space-y-3 rounded-2xl border border-[#E2E8F0] bg-white p-5 text-xs shadow-sm">
              <h2 className="flex items-center gap-2 text-sm font-bold text-[#16132b]">
                <FlaskConical className="h-4 w-4" style={{ color: accent }} /> Diagnostic Batches &amp; Results
              </h2>
              {batches.map((b) => (
                <div key={b.id} className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] p-3">
                  <div className="flex flex-wrap justify-between gap-2">
                    <span className="font-bold text-[#16132b]">
                      Batch #{b.batch_number}{b.is_repeat ? ' (Repeat)' : ''} · {b.total_etb} ETB
                    </span>
                    <span className="font-semibold text-[#475569]">Payment: {b.payment_status} · {b.status}</span>
                  </div>
                </div>
              ))}
              {!data.clinicalLocked && labOrders.map((l) => (
                <div key={l.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2E8F0] p-3">
                  <div>
                    <p className="font-semibold text-[#16132b]">
                      {l.test_name} <span className="font-mono text-[10px] text-[#64748B]">({l.barcode})</span>
                      {l.result_flag === 'critical' && <span className="ml-2 rounded bg-[#DC2626] px-1.5 py-0.5 text-[10px] text-white">CRITICAL</span>}
                    </p>
                    <p className="text-[11px] text-[#64748B]">
                      Status: {l.status} · Pay: {l.payment_status ?? 'not_billed'}
                      {l.result_text ? ` · Result: ${l.result_text}` : ''}
                      {l.status === 'verified' ? ' (Verified — NOT yet released to patient)' : l.status === 'released' ? ' (Released to patient)' : ''}
                    </p>
                  </div>
                  <div className="flex gap-1.5">
                    {l.status === 'ordered' && (
                      <button type="button" onClick={() => setRejectLabId(l.id)} className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-1 text-[11px] font-semibold text-[#DC2626]">
                        Reject sample
                      </button>
                    )}
                    {l.status === 'rejected' && (
                      <button type="button" disabled={busy} onClick={() => void runAction(() => recollectSampleForVisit(hospitalId, visit.id, l.id), 'Recollection requested (no extra charge).')} className="rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 py-1 text-[11px] font-semibold text-[#1D4ED8]">
                        Recollect (free)
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {!data.clinicalLocked && imagingOrders.map((im) => (
                <div key={im.id} className="rounded-xl border border-[#E2E8F0] p-3">
                  <p className="font-semibold text-[#16132b]">
                    {im.modality} — {im.study_name}
                    {im.is_critical && <span className="ml-2 rounded bg-[#DC2626] px-1.5 py-0.5 text-[10px] text-white">CRITICAL</span>}
                  </p>
                  <p className="text-[11px] text-[#64748B]">
                    Status: {im.status} · Pay: {im.payment_status}
                    {im.impression ? ` · Impression: ${im.impression}` : ''}
                  </p>
                </div>
              ))}
            </section>
          )}
        </div>

        {/* RIGHT COLUMN: Immutable Visit Timeline + Invoices */}
        <div className="space-y-4">
          <section className="space-y-3 rounded-2xl border border-[#E2E8F0] bg-white p-5 text-xs shadow-sm">
            <h2 className="text-sm font-bold text-[#16132b]">Visit Timeline (Immutable)</h2>
            <div className="space-y-2.5">
              {events.map((ev) => (
                <div key={ev.id} className="border-l-2 border-[#DDD6FE] pl-3">
                  <p className="font-semibold text-[#16132b]">{ev.event_type.replace(/_/g, ' ')}</p>
                  {ev.notes && <p className="text-[#475569]">{ev.notes}</p>}
                  <p className="text-[10px] text-[#94A3B8]">
                    {ev.actor_name} ({ev.actor_role || 'system'}) · {new Date(ev.created_at).toLocaleString()}
                  </p>
                </div>
              ))}
            </div>
          </section>

          <section className="space-y-2 rounded-2xl border border-[#E2E8F0] bg-white p-5 text-xs shadow-sm">
            <h2 className="text-sm font-bold text-[#16132b]">Visit Invoices</h2>
            {invoices.length === 0 ? (
              <p className="text-[#64748B]">No invoices issued on this visit yet.</p>
            ) : (
              invoices.map((inv) => (
                <div key={String(inv.id)} className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] p-2.5">
                  <div className="flex justify-between font-semibold">
                    <span className="font-mono">{String(inv.invoice_number)}</span>
                    <span className={inv.status === 'paid' ? 'text-[#15803D]' : inv.status === 'void' ? 'text-[#DC2626]' : 'text-[#C2410C]'}>
                      {String(inv.status).toUpperCase()}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#475569]">{String(inv.service_name)}</p>
                  <p className="text-[11px] font-bold text-[#16132b]">{String(inv.patient_payable_etb ?? inv.amount_etb)} ETB</p>
                </div>
              ))
            )}
          </section>
        </div>
      </div>

      {/* Sample Reject Modal */}
      {rejectLabId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md space-y-3 rounded-2xl bg-white p-5 text-xs shadow-xl">
            <h3 className="text-sm font-bold text-[#DC2626]">Reject Lab Sample</h3>
            <p className="text-[#475569]">Recollection will NOT charge the patient a second time.</p>
            <input value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} placeholder="e.g. Hemolyzed, insufficient volume, unlabeled" className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRejectLabId(null)} className="rounded-xl border border-[#E2E8F0] px-4 py-2 font-semibold">Cancel</button>
              <button
                type="button"
                disabled={busy || !rejectReason.trim()}
                onClick={() => void runAction(async () => {
                  await rejectSampleForVisit(hospitalId, visit.id, rejectLabId, rejectReason);
                  setRejectLabId(null);
                  setRejectReason('');
                }, 'Sample marked rejected.')}
                className="rounded-xl bg-[#DC2626] px-4 py-2 font-semibold text-white"
              >
                Confirm Rejection
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Left Early / Cancel Visit Modal */}
      {exitModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md space-y-3 rounded-2xl bg-white p-5 text-xs shadow-xl">
            <h3 className="text-sm font-bold text-[#16132b]">
              {exitModal === 'left_early' ? 'Mark Patient Left Early' : 'Cancel Visit'}
            </h3>
            <input value={exitReason} onChange={(e) => setExitReason(e.target.value)} placeholder="Required reason…" className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2" />
            {paidTotal > 0 && (
              <label className="flex items-start gap-2 rounded-xl border border-[#FED7AA] bg-[#FFF7ED] p-3 text-[#9A3412]">
                <input type="checkbox" checked={reqRefund} onChange={(e) => setReqRefund(e.target.checked)} className="mt-0.5" />
                <span>
                  This visit has <strong>{paidTotal} ETB</strong> paid. Send a <strong>Refund request to Module 4 Approvals</strong> (original paid receipt stays immutable).
                </span>
              </label>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setExitModal(null)} className="rounded-xl border border-[#E2E8F0] px-4 py-2 font-semibold">Back</button>
              <button
                type="button"
                disabled={busy || exitReason.trim().length < 3}
                onClick={() => void runAction(async () => {
                  const res = await markVisitLeftEarlyOrCancel({
                    hospitalId, visitId: visit.id, kind: exitModal, reason: exitReason, requestRefund: reqRefund,
                  });
                  setExitModal(null);
                  if (res.refundRequestId) setNotice({ kind: 'ok', text: 'Closed and refund request queued in Module 4 Approvals.' });
                }, exitModal === 'left_early' ? 'Marked as left early.' : 'Visit cancelled.')}
                className="rounded-xl bg-[#DC2626] px-4 py-2 font-semibold text-white"
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
