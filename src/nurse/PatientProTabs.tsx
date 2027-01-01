import { useState } from 'react';
import {
  AlertTriangle,
  BedDouble,
  Check,
  ClipboardCheck,
  Droplets,
  FlaskConical,
  Pill,
  Printer,
  ShieldAlert,
} from 'lucide-react';
import {
  acknowledgeCriticalLab,
  addFluidEntry,
  admitPatientToBed,
  collectLabSample,
  completeOrSkipTask,
  confirmWardMedReceived,
  createNursingTask,
  detectAllergyConflict,
  recordMedicationAdmin,
  recordVitals,
  prepareDischarge,
  requestWardMedReturn,
  saveCarePlan,
  saveNursingAssessment,
  saveTriage,
  transferPatientBed,
} from './clinicalApi';
import { BarcodeLabelModal, ConfirmDialog } from './ClinicalUi';
import {
  URGENCY_META,
  type AdmissionOrder,
  type BedEvent,
  type CarePlan,
  type ClinicalActor,
  type ClinicalPatient,
  type FluidEntry,
  type HospitalAlertLimits,
  type LabOrderRecord,
  type MedicationAdministration,
  type MedicationOrder,
  type NursingAssessment,
  type NursingTask,
  type PatientAllergy,
  type PharmacyWardOrder,
  type TriageAssessment,
  type UrgencyLevel,
  type WardBed,
} from './types';

interface NotifyFn {
  (kind: 'success' | 'error', msg: string): void;
}

const inputCls =
  'w-full rounded-xl border border-[#ddd5fa] bg-white px-3 py-2 text-xs text-[#16132b] outline-none focus:border-[#582BE8] focus:ring-2 focus:ring-[#582BE8]/15';

// ─── TRIAGE TAB ──────────────────────────────────────────────────────────────
export function TriageTab({
  actor,
  patient,
  limits,
  history,
  canWrite,
  onReload,
  notify,
}: {
  actor: ClinicalActor;
  patient: ClinicalPatient;
  limits: HospitalAlertLimits | null;
  history: TriageAssessment[];
  canWrite: boolean;
  onReload: () => Promise<void>;
  notify: NotifyFn;
}) {
  const [complaint, setComplaint] = useState('');
  const [urgency, setUrgency] = useState<UrgencyLevel>('yellow');
  const [notes, setNotes] = useState('');
  const [temp, setTemp] = useState('');
  const [bpSys, setBpSys] = useState('');
  const [bpDia, setBpDia] = useState('');
  const [pulse, setPulse] = useState('');
  const [spo2, setSpo2] = useState('');
  const [reassessOf, setReassessOf] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const num = (v: string) => (v.trim() === '' ? null : Number(v));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      let vitalsId: string | null = null;
      if (temp || bpSys || pulse || spo2) {
        const v = await recordVitals(
          actor,
          patient.id,
          'triage',
          {
            temp_c: num(temp),
            bp_systolic: num(bpSys),
            bp_diastolic: num(bpDia),
            pulse_bpm: num(pulse),
            resp_rate: null,
            spo2_pct: num(spo2),
            weight_kg: null,
            height_cm: null,
            pain_score: null,
          },
          limits,
        );
        vitalsId = v.id;
      }
      await saveTriage(actor, patient.id, {
        chief_complaint: complaint,
        urgency,
        notes,
        vitals_id: vitalsId,
        reassessment_of_id: reassessOf,
      });
      setComplaint('');
      setNotes('');
      setTemp('');
      setBpSys('');
      setBpDia('');
      setPulse('');
      setSpo2('');
      setReassessOf(null);
      notify('success', reassessOf ? 'Re-assessment saved (previous entry kept).' : 'Triage saved and queue re-ordered by urgency.');
      await onReload();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not save triage.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      {canWrite && (
        <form onSubmit={submit} className="space-y-3 rounded-2xl border border-[#e7e3f3] bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#16132b]">
              {reassessOf ? 'Re-assess Triage (keeps previous entry)' : 'New Triage Assessment'}
            </h3>
            {reassessOf && (
              <button type="button" onClick={() => setReassessOf(null)} className="text-[11px] font-medium text-[#582BE8]">
                Cancel re-assess
              </button>
            )}
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-[#5d5878]">Chief complaint *</label>
            <input required value={complaint} onChange={(e) => setComplaint(e.target.value)} placeholder="e.g. Chest pain radiating to left arm" className={inputCls} />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-[#5d5878]">Urgency level *</label>
            <div className="grid grid-cols-2 gap-2">
              {(['red', 'orange', 'yellow', 'green'] as UrgencyLevel[]).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => setUrgency(u)}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${
                    urgency === u ? `${URGENCY_META[u].cls} ring-2 ring-offset-1 ring-[#582BE8]` : 'border-[#e5e0f4] bg-[#faf9fd] text-[#4b4663]'
                  }`}
                >
                  <span className={`h-2.5 w-2.5 rounded-full ${URGENCY_META[u].dot}`} />
                  {URGENCY_META[u].label}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            <input type="number" step="0.1" value={temp} onChange={(e) => setTemp(e.target.value)} placeholder="Temp °C" className={inputCls} />
            <input type="number" value={bpSys} onChange={(e) => setBpSys(e.target.value)} placeholder="BP Sys" className={inputCls} />
            <input type="number" value={bpDia} onChange={(e) => setBpDia(e.target.value)} placeholder="BP Dia" className={inputCls} />
            <input type="number" value={pulse} onChange={(e) => setPulse(e.target.value)} placeholder="Pulse" className={inputCls} />
            <input type="number" value={spo2} onChange={(e) => setSpo2(e.target.value)} placeholder="SpO₂ %" className={inputCls} />
          </div>
          <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Clinical observations / triage notes" className={inputCls} />
          <button type="submit" disabled={busy} className="rounded-xl bg-[#582BE8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4620C4] disabled:opacity-60">
            {busy ? 'Saving…' : reassessOf ? 'Save Re-assessment' : 'Save Triage & Order Queue'}
          </button>
        </form>
      )}

      <div className="space-y-3 rounded-2xl border border-[#e7e3f3] bg-white p-5 shadow-sm">
        <h3 className="text-sm font-semibold text-[#16132b]">Triage History ({history.length})</h3>
        {history.length === 0 ? (
          <p className="text-xs text-[#6b6485]">No triage entries recorded yet.</p>
        ) : (
          history.map((t) => (
            <div key={t.id} className="rounded-xl border border-[#eeeaf8] bg-[#faf9fd] p-3.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${URGENCY_META[t.urgency].cls}`}>
                  <span className={`h-2 w-2 rounded-full ${URGENCY_META[t.urgency].dot}`} />
                  {URGENCY_META[t.urgency].label}
                </span>
                {canWrite && (
                  <button
                    type="button"
                    onClick={() => {
                      setReassessOf(t.id);
                      setComplaint(t.chief_complaint);
                      setUrgency(t.urgency);
                    }}
                    className="rounded-lg border border-[#ddd5fa] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#582BE8] hover:bg-[#f4f1fd]"
                  >
                    Re-assess
                  </button>
                )}
              </div>
              <p className="mt-2 font-semibold text-[#16132b]">{t.chief_complaint}</p>
              {t.reassessment_of_id && (
                <p className="mt-0.5 text-[10px] font-semibold text-[#582BE8]">Re-assessment (previous entry preserved)</p>
              )}
              {t.notes && <p className="mt-1 text-[#5d5878]">{t.notes}</p>}
              <p className="mt-1.5 text-[10px] text-[#7c7696]">
                {t.recorded_by_name} · {new Date(t.recorded_at).toLocaleString()}
              </p>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

// ─── INPATIENT TAB ───────────────────────────────────────────────────────────
export function InpatientTab({
  actor,
  patient,
  beds,
  admissionOrders,
  bedEvents,
  canWrite,
  onReload,
  notify,
}: {
  actor: ClinicalActor;
  patient: ClinicalPatient;
  beds: WardBed[];
  admissionOrders: AdmissionOrder[];
  bedEvents: BedEvent[];
  canWrite: boolean;
  onReload: () => Promise<void>;
  notify: NotifyFn;
}) {
  const currentBed = beds.find((b) => b.patient_id === patient.id && b.status === 'occupied') ?? null;
  const freeBeds = beds.filter((b) => b.status === 'free');
  const pendingOrder = admissionOrders.find((o) => o.status === 'pending') ?? null;

  const [selectedBedId, setSelectedBedId] = useState(freeBeds[0]?.id ?? '');
  const [transferBedId, setTransferBedId] = useState(freeBeds[0]?.id ?? '');
  const [transferReason, setTransferReason] = useState('');
  const [checklist, setChecklist] = useState<Record<string, boolean>>({
    medsExplained: false,
    followUpDate: false,
    belongingsReturned: false,
    ivLineRemoved: false,
  });
  const [instructions, setInstructions] = useState('');
  const [confirm, setConfirm] = useState<{ title: string; message: string; action: () => Promise<void> } | null>(null);
  const [busy, setBusy] = useState(false);

  const runConfirm = async () => {
    if (!confirm) return;
    setBusy(true);
    try {
      await confirm.action();
      setConfirm(null);
      await onReload();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-2">
        {/* Admit or Transfer */}
        <div className="rounded-2xl border border-[#e7e3f3] bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2">
            <BedDouble className="h-4 w-4 text-[#582BE8]" />
            <h3 className="text-sm font-semibold text-[#16132b]">
              {currentBed ? `Currently in ${currentBed.ward_name} — ${currentBed.bed_label}` : 'Admit to Bed'}
            </h3>
          </div>

          {!currentBed ? (
            <div className="mt-3 space-y-3 text-xs">
              {!pendingOrder ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-800">
                  No active doctor admission order found. A doctor must place an admission order before admitting this patient to a bed.
                </div>
              ) : (
                <>
                  <div className="rounded-xl border border-[#ddd5fa] bg-[#f4f1fd] p-3">
                    <p className="font-semibold text-[#4620c4]">Doctor Admission Order — {pendingOrder.ordered_by_doctor}</p>
                    <p className="mt-0.5 text-[#3b3556]">Target: {pendingOrder.target_ward} · {pendingOrder.reason}</p>
                  </div>
                  {canWrite && (
                    <>
                      <select value={selectedBedId} onChange={(e) => setSelectedBedId(e.target.value)} className={inputCls}>
                        <option value="">Choose free bed…</option>
                        {freeBeds.map((b) => (
                          <option key={b.id} value={b.id}>{b.ward_name} — {b.bed_label}</option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!selectedBedId}
                        onClick={() => {
                          const bed = freeBeds.find((b) => b.id === selectedBedId);
                          if (!bed) return;
                          setConfirm({
                            title: 'Confirm Bed Admission',
                            message: `Admit ${patient.full_name} (${patient.mrn}) to ${bed.ward_name} — ${bed.bed_label}?`,
                            action: async () => {
                              await admitPatientToBed(actor, {
                                patientId: patient.id,
                                orderId: pendingOrder.id,
                                bed,
                                reason: pendingOrder.reason,
                              });
                              notify('success', `Admitted to ${bed.ward_name} — ${bed.bed_label}.`);
                            },
                          });
                        }}
                        className="rounded-xl bg-[#582BE8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4620C4] disabled:opacity-50"
                      >
                        Admit to Bed
                      </button>
                    </>
                  )}
                </>
              )}
            </div>
          ) : (
            canWrite && (
              <div className="mt-3 space-y-3 text-xs">
                <p className="font-medium text-[#5d5878]">Transfer to another free bed</p>
                <select value={transferBedId} onChange={(e) => setTransferBedId(e.target.value)} className={inputCls}>
                  <option value="">Select destination bed…</option>
                  {freeBeds.map((b) => (
                    <option key={b.id} value={b.id}>{b.ward_name} — {b.bed_label}</option>
                  ))}
                </select>
                <input value={transferReason} onChange={(e) => setTransferReason(e.target.value)} placeholder="Transfer reason (required)" className={inputCls} />
                <button
                  type="button"
                  disabled={!transferBedId || !transferReason.trim()}
                  onClick={() => {
                    const toBed = freeBeds.find((b) => b.id === transferBedId);
                    if (!toBed) return;
                    setConfirm({
                      title: 'Confirm Bed Transfer',
                      message: `Transfer ${patient.full_name} from ${currentBed.ward_name} ${currentBed.bed_label} to ${toBed.ward_name} ${toBed.bed_label}? Previous bed will be marked Cleaning.`,
                      action: async () => {
                        await transferPatientBed(actor, {
                          patientId: patient.id,
                          fromBed: currentBed,
                          toBed,
                          reason: transferReason,
                        });
                        setTransferReason('');
                        notify('success', `Transferred to ${toBed.ward_name} — ${toBed.bed_label}.`);
                      },
                    });
                  }}
                  className="rounded-xl bg-[#582BE8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4620C4] disabled:opacity-50"
                >
                  Transfer Patient
                </button>
              </div>
            )
          )}
        </div>

        {/* Prepare discharge (NEVER finalizes discharge!) */}
        <div className="rounded-2xl border border-[#e7e3f3] bg-white p-5 shadow-sm">
          <h3 className="text-sm font-semibold text-[#16132b]">Prepare Discharge</h3>
          <p className="mt-0.5 text-[11px] text-amber-700">
            Nurses prepare the checklist and instructions only. Only a doctor can approve final discharge.
          </p>
          {canWrite && (
            <div className="mt-3 space-y-2.5 text-xs">
              {[
                { key: 'medsExplained', label: 'Take-home medications explained' },
                { key: 'followUpDate', label: 'Follow-up date confirmed' },
                { key: 'belongingsReturned', label: 'Patient belongings returned' },
                { key: 'ivLineRemoved', label: 'IV cannula removed & site intact' },
              ].map((item) => (
                <label key={item.key} className="flex items-center gap-2 text-[#3b3556]">
                  <input
                    type="checkbox"
                    checked={Boolean(checklist[item.key])}
                    onChange={(e) => setChecklist({ ...checklist, [item.key]: e.target.checked })}
                    className="h-4 w-4 accent-[#582BE8]"
                  />
                  {item.label}
                </label>
              ))}
              <textarea
                rows={2}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder="Patient discharge instructions…"
                className={inputCls}
              />
              <button
                type="button"
                disabled={!instructions.trim()}
                onClick={() =>
                  setConfirm({
                    title: 'Submit Discharge Preparation',
                    message: 'Save discharge checklist and patient instructions for doctor approval? The patient remains admitted until the doctor approves.',
                    action: async () => {
                      await prepareDischarge(actor, { patientId: patient.id, checklist, instructions });
                      setInstructions('');
                      notify('success', 'Discharge preparation saved — awaiting doctor approval.');
                    },
                  })
                }
                className="rounded-xl bg-[#582BE8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4620C4] disabled:opacity-50"
              >
                Save Discharge Prep
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Bed Movement Log */}
      <div className="rounded-2xl border border-[#e7e3f3] bg-white p-5 shadow-sm">
        <h3 className="mb-3 text-sm font-semibold text-[#16132b]">Admission & Movement History ({bedEvents.length})</h3>
        {bedEvents.length === 0 ? (
          <p className="text-xs text-[#6b6485]">No bed events recorded for this patient.</p>
        ) : (
          <div className="space-y-2 text-xs">
            {bedEvents.map((ev) => (
              <div key={ev.id} className="rounded-xl border border-[#eeeaf8] bg-[#faf9fd] px-4 py-2.5">
                <p className="font-semibold capitalize text-[#16132b]">
                  {ev.event_type.replace('_', ' ')}
                  {ev.to_ward ? ` → ${ev.to_ward} ${ev.to_bed}` : ''}
                </p>
                {ev.reason && <p className="text-[#5d5878]">{ev.reason}</p>}
                {ev.instructions && <p className="mt-0.5 text-[#3b3556]">Instructions: {ev.instructions}</p>}
                <p className="mt-1 text-[10px] text-[#7c7696]">
                  {ev.recorded_by_name} · {new Date(ev.recorded_at).toLocaleString()}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {confirm && (
        <ConfirmDialog
          title={confirm.title}
          message={confirm.message}
          busy={busy}
          onCancel={() => setConfirm(null)}
          onConfirm={() => void runConfirm()}
        />
      )}
    </div>
  );
}

// ─── NURSING TAB (Tasks, MAR, Care Plan, Fluid Chart, Wound & Fall Risk) ─────
export function NursingTab({
  actor,
  patient,
  allergies,
  tasks,
  medOrders,
  medAdmins,
  carePlans,
  fluids,
  assessments,
  canWrite,
  onReload,
  notify,
}: {
  actor: ClinicalActor;
  patient: ClinicalPatient;
  allergies: PatientAllergy[];
  tasks: NursingTask[];
  medOrders: MedicationOrder[];
  medAdmins: MedicationAdministration[];
  carePlans: CarePlan[];
  fluids: FluidEntry[];
  assessments: NursingAssessment[];
  canWrite: boolean;
  onReload: () => Promise<void>;
  notify: NotifyFn;
}) {
  // Tasks
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [skipTaskId, setSkipTaskId] = useState<string | null>(null);
  const [skipReason, setSkipReason] = useState('');

  // MAR
  const [marOrder, setMarOrder] = useState<MedicationOrder | null>(null);
  const [marMrn, setMarMrn] = useState('');
  const [marDose, setMarDose] = useState('');
  const [marRoute, setMarRoute] = useState('');
  const [marStatus, setMarStatus] = useState<'given' | 'refused' | 'held'>('given');
  const [marReason, setMarReason] = useState('');
  const [marAllergyAck, setMarAllergyAck] = useState(false);
  const [marBusy, setMarBusy] = useState(false);

  // Care plan
  const [cpProblem, setCpProblem] = useState('');
  const [cpGoal, setCpGoal] = useState('');
  const [cpActions, setCpActions] = useState('');
  const [cpReview, setCpReview] = useState('');

  // Fluid chart
  const [fluidType, setFluidType] = useState<'intake' | 'output'>('intake');
  const [fluidCategory, setFluidCategory] = useState('Oral fluid');
  const [fluidAmount, setFluidAmount] = useState('');

  // Wound & Fall risk
  const [woundSite, setWoundSite] = useState('');
  const [woundStage, setWoundStage] = useState('Clean / Healing');
  const [fallFactors, setFallFactors] = useState({ historyFall: false, unsteadyGait: false, sedated: false, needsAid: false });

  const totalIntake = fluids.filter((f) => f.entry_type === 'intake').reduce((s, f) => s + f.amount_ml, 0);
  const totalOutput = fluids.filter((f) => f.entry_type === 'output').reduce((s, f) => s + f.amount_ml, 0);
  const fluidBalance = totalIntake - totalOutput;

  const conflictAllergy = marOrder ? detectAllergyConflict(marOrder.medication_name, allergies) : null;

  const submitMar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!marOrder) return;
    if (marMrn.trim().toUpperCase() !== patient.mrn.toUpperCase()) {
      notify('error', `MRN mismatch — enter ${patient.mrn} to confirm patient identity.`);
      return;
    }
    if (marStatus === 'given' && conflictAllergy && !marAllergyAck) {
      notify('error', 'Acknowledge the allergy warning before proceeding (or choose Held / Refused).');
      return;
    }
    if (marStatus !== 'given' && !marReason.trim()) {
      notify('error', 'A reason is required when marking a medicine Refused or Held.');
      return;
    }
    setMarBusy(true);
    try {
      await recordMedicationAdmin(actor, {
        patientId: patient.id,
        orderId: marOrder.id,
        scheduledSlot: marOrder.scheduled_slot,
        confirmedMrn: marMrn,
        confirmedDose: marDose,
        confirmedRoute: marRoute,
        status: marStatus,
        reason: marReason,
        allergyWarningText: conflictAllergy ? `${conflictAllergy.substance}: ${conflictAllergy.reaction}` : null,
        allergyWarningAcknowledged: marAllergyAck,
      });
      setMarOrder(null);
      setMarMrn('');
      setMarReason('');
      setMarAllergyAck(false);
      notify('success', `Medication recorded as ${marStatus.toUpperCase()}.`);
      await onReload();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not record medication.');
    } finally {
      setMarBusy(false);
    }
  };

  const fallScore = Object.values(fallFactors).filter(Boolean).length;
  const fallRiskLevel = fallScore >= 3 ? 'high' : fallScore >= 1 ? 'moderate' : 'low';

  return (
    <div className="space-y-5">
      {/* 1. Give Medicine (MAR) */}
      <section className="rounded-2xl border border-[#e7e3f3] bg-white p-5 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Pill className="h-4 w-4 text-[#582BE8]" />
            <h3 className="text-sm font-semibold text-[#16132b]">Give Medicine (MAR — against Doctor&apos;s Orders)</h3>
          </div>
          <span className="text-[11px] text-[#6b6485]">Doctor orders are read-only</span>
        </div>

        {medOrders.length === 0 ? (
          <p className="text-xs text-[#6b6485]">No active doctor medication orders.</p>
        ) : (
          <div className="space-y-2.5">
            {medOrders.map((ord) => {
              const given = medAdmins.find((a) => a.order_id === ord.id && a.scheduled_slot === ord.scheduled_slot && a.status === 'given');
              const allergyHit = detectAllergyConflict(ord.medication_name, allergies);
              return (
                <div key={ord.id} className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5 text-xs ${allergyHit ? 'border-red-300 bg-red-50/70' : 'border-[#eeeaf8] bg-[#faf9fd]'}`}>
                  <div>
                    <p className="font-semibold text-[#16132b]">
                      {ord.medication_name} · {ord.dose} · {ord.route} · {ord.frequency} (Slot {ord.scheduled_slot})
                    </p>
                    <p className="text-[11px] text-[#6b6485]">Prescribed by {ord.prescribed_by_name}</p>
                    {allergyHit && (
                      <p className="mt-1 inline-flex items-center gap-1 font-semibold text-red-700">
                        <ShieldAlert className="h-3.5 w-3.5" /> ALLERGY ALERT: {allergyHit.substance} ({allergyHit.severity.replace('_', ' ')})
                      </p>
                    )}
                    {given && (
                      <p className="mt-1 font-semibold text-emerald-700">
                        ✓ Recorded Given by {given.recorded_by_name} at {new Date(given.recorded_at).toLocaleTimeString()} (double recording blocked)
                      </p>
                    )}
                  </div>
                  {canWrite && (
                    <button
                      type="button"
                      disabled={Boolean(given)}
                      onClick={() => {
                        setMarOrder(ord);
                        setMarDose(ord.dose);
                        setMarRoute(ord.route);
                        setMarMrn('');
                        setMarStatus(allergyHit ? 'held' : 'given');
                        setMarReason('');
                        setMarAllergyAck(false);
                      }}
                      className="rounded-xl bg-[#582BE8] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#4620C4] disabled:cursor-not-allowed disabled:bg-emerald-600/70"
                    >
                      {given ? 'Already Given' : 'Give / Record'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {medAdmins.length > 0 && (
          <div className="mt-4 border-t border-[#efecf7] pt-3">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[#7c7696]">Administration Log</p>
            <div className="space-y-1.5 text-xs">
              {medAdmins.map((a) => (
                <div key={a.id} className="flex flex-wrap justify-between gap-2 rounded-lg bg-[#faf9fd] px-3 py-2">
                  <span>
                    <strong className="uppercase">{a.status}</strong> · {a.confirmed_dose} {a.confirmed_route} (Slot {a.scheduled_slot})
                    {a.reason ? ` — ${a.reason}` : ''}
                  </span>
                  <span className="text-[10px] text-[#7c7696]">{a.recorded_by_name} · {new Date(a.recorded_at).toLocaleString()}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* MAR Confirm Modal */}
      {marOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#16132b]/55 p-4 backdrop-blur-[2px]">
          <form onSubmit={submitMar} className="w-full max-w-md space-y-3 rounded-2xl border border-[#e0dbf0] bg-white p-6 shadow-2xl">
            <h3 className="text-base font-bold text-[#16132b]">Confirm Medication Administration</h3>
            <p className="text-xs text-[#5d5878]">
              {marOrder.medication_name} · Scheduled {marOrder.scheduled_slot} · Prescribed by {marOrder.prescribed_by_name}
            </p>
            {conflictAllergy && (
              <div className="rounded-xl border border-red-300 bg-red-50 p-3 text-xs text-red-800">
                <p className="font-bold">⚠ ALLERGY WARNING: {conflictAllergy.substance}</p>
                <p>{conflictAllergy.reaction} ({conflictAllergy.severity.replace('_', ' ')})</p>
              </div>
            )}
            <div className="grid gap-2 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#5d5878]">Confirm Patient MRN *</label>
                <input required value={marMrn} onChange={(e) => setMarMrn(e.target.value)} placeholder={patient.mrn} className={inputCls} />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#5d5878]">Status *</label>
                <select value={marStatus} onChange={(e) => setMarStatus(e.target.value as 'given' | 'refused' | 'held')} className={inputCls}>
                  <option value="given">Given</option>
                  <option value="held">Held</option>
                  <option value="refused">Refused</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#5d5878]">Dose</label>
                <input required value={marDose} onChange={(e) => setMarDose(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#5d5878]">Route</label>
                <input required value={marRoute} onChange={(e) => setMarRoute(e.target.value)} className={inputCls} />
              </div>
            </div>
            {marStatus !== 'given' && (
              <input required value={marReason} onChange={(e) => setMarReason(e.target.value)} placeholder="Reason required (e.g. Allergy alert / patient refused)" className={inputCls} />
            )}
            {marStatus === 'given' && conflictAllergy && (
              <label className="flex items-start gap-2 text-xs text-red-700">
                <input type="checkbox" checked={marAllergyAck} onChange={(e) => setMarAllergyAck(e.target.checked)} className="mt-0.5 accent-red-600" />
                I have confirmed with the prescribing doctor to override this allergy warning.
              </label>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setMarOrder(null)} className="rounded-xl border border-[#e0dbf0] px-4 py-2 text-xs font-semibold text-[#5d5878]">Cancel</button>
              <button type="submit" disabled={marBusy} className="rounded-xl bg-[#582BE8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4620C4]">
                {marBusy ? 'Saving…' : 'Confirm & Record'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 2. Tasks & Fluid Chart */}
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="rounded-2xl border border-[#e7e3f3] bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center gap-2">
            <ClipboardCheck className="h-4 w-4 text-[#582BE8]" />
            <h3 className="text-sm font-semibold text-[#16132b]">Nursing Tasks ({tasks.length})</h3>
          </div>
          {canWrite && (
            <div className="mb-3 flex gap-2">
              <input value={newTaskTitle} onChange={(e) => setNewTaskTitle(e.target.value)} placeholder="Add task (e.g. Turn patient)" className={inputCls} />
              <button
                type="button"
                disabled={!newTaskTitle.trim()}
                onClick={async () => {
                  try {
                    await createNursingTask(actor, patient.id, { title: newTaskTitle, category: 'Ward Care', due_at: new Date().toISOString() });
                    setNewTaskTitle('');
                    notify('success', 'Task added.');
                    await onReload();
                  } catch (e) {
                    notify('error', e instanceof Error ? e.message : 'Failed to add task.');
                  }
                }}
                className="shrink-0 rounded-xl bg-[#582BE8] px-3 py-2 text-xs font-semibold text-white"
              >
                Add
              </button>
            </div>
          )}
          <div className="space-y-2 text-xs">
            {tasks.map((t) => {
              const overdue = t.status === 'due' && new Date(t.due_at).getTime() < Date.now();
              return (
                <div key={t.id} className={`rounded-xl border p-3 ${overdue ? 'border-red-200 bg-red-50/70' : 'border-[#eeeaf8] bg-[#faf9fd]'}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-[#16132b]">{t.title}</p>
                      <p className="text-[10px] text-[#7c7696]">
                        {overdue ? 'OVERDUE · ' : ''}Due {new Date(t.due_at).toLocaleString()} · Status: {t.status}
                        {t.skip_reason ? ` (${t.skip_reason})` : ''}
                      </p>
                    </div>
                    {canWrite && t.status === 'due' && (
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            await completeOrSkipTask(actor, t.id, 'done');
                            notify('success', 'Task marked Done.');
                            await onReload();
                          }}
                          className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white"
                        >
                          Done
                        </button>
                        <button type="button" onClick={() => setSkipTaskId(t.id)} className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
                          Skip
                        </button>
                      </div>
                    )}
                  </div>
                  {skipTaskId === t.id && (
                    <div className="mt-2 flex gap-2">
                      <input value={skipReason} onChange={(e) => setSkipReason(e.target.value)} placeholder="Reason required to skip…" className={inputCls} />
                      <button
                        type="button"
                        disabled={!skipReason.trim()}
                        onClick={async () => {
                          await completeOrSkipTask(actor, t.id, 'skipped', skipReason);
                          setSkipTaskId(null);
                          setSkipReason('');
                          notify('success', 'Task skipped with reason.');
                          await onReload();
                        }}
                        className="rounded-lg bg-amber-600 px-3 py-1 text-[11px] font-semibold text-white"
                      >
                        Save
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Fluid Chart */}
        <section className="rounded-2xl border border-[#e7e3f3] bg-white p-5 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Droplets className="h-4 w-4 text-[#582BE8]" />
              <h3 className="text-sm font-semibold text-[#16132b]">Fluid Balance Chart</h3>
            </div>
            <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${fluidBalance >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}>
              Balance: {fluidBalance >= 0 ? `+${fluidBalance}` : fluidBalance} mL
            </span>
          </div>
          <div className="mb-3 grid grid-cols-3 gap-2 text-center text-xs">
            <div className="rounded-xl bg-[#f4f1fd] p-2"><p className="text-[10px] text-[#6b6485]">Intake</p><p className="font-bold text-[#4620c4]">{totalIntake} mL</p></div>
            <div className="rounded-xl bg-[#faf9fd] p-2"><p className="text-[10px] text-[#6b6485]">Output</p><p className="font-bold text-[#16132b]">{totalOutput} mL</p></div>
            <div className="rounded-xl bg-[#faf9fd] p-2"><p className="text-[10px] text-[#6b6485]">Net</p><p className="font-bold text-[#16132b]">{fluidBalance} mL</p></div>
          </div>
          {canWrite && (
            <div className="mb-3 grid gap-2 sm:grid-cols-4">
              <select value={fluidType} onChange={(e) => setFluidType(e.target.value as 'intake' | 'output')} className={inputCls}>
                <option value="intake">Intake</option>
                <option value="output">Output</option>
              </select>
              <input value={fluidCategory} onChange={(e) => setFluidCategory(e.target.value)} placeholder="IV / Oral / Urine" className={inputCls} />
              <input type="number" min={1} value={fluidAmount} onChange={(e) => setFluidAmount(e.target.value)} placeholder="mL" className={inputCls} />
              <button
                type="button"
                disabled={!fluidAmount}
                onClick={async () => {
                  try {
                    await addFluidEntry(actor, patient.id, { entry_type: fluidType, category: fluidCategory, amount_ml: Number(fluidAmount) });
                    setFluidAmount('');
                    notify('success', 'Fluid entry recorded.');
                    await onReload();
                  } catch (e) {
                    notify('error', e instanceof Error ? e.message : 'Failed to save fluid entry.');
                  }
                }}
                className="rounded-xl bg-[#582BE8] px-3 py-2 text-xs font-semibold text-white"
              >
                Add
              </button>
            </div>
          )}
          <div className="max-h-40 space-y-1.5 overflow-y-auto text-xs">
            {fluids.map((f) => (
              <div key={f.id} className="flex justify-between rounded-lg bg-[#faf9fd] px-3 py-1.5">
                <span className="capitalize"><strong>{f.entry_type}</strong> · {f.category}: {f.amount_ml} mL</span>
                <span className="text-[10px] text-[#7c7696]">{f.recorded_by_name}</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* 3. Care Plan + Wound & Fall Risk */}
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="space-y-3 rounded-2xl border border-[#e7e3f3] bg-white p-5 shadow-sm">
          <h3 className="text-sm font-semibold text-[#16132b]">Care Plan ({carePlans.length})</h3>
          {canWrite && (
            <div className="space-y-2">
              <input value={cpProblem} onChange={(e) => setCpProblem(e.target.value)} placeholder="Nursing problem" className={inputCls} />
              <input value={cpGoal} onChange={(e) => setCpGoal(e.target.value)} placeholder="Expected goal" className={inputCls} />
              <textarea rows={2} value={cpActions} onChange={(e) => setCpActions(e.target.value)} placeholder="Nursing actions / interventions" className={inputCls} />
              <input value={cpReview} onChange={(e) => setCpReview(e.target.value)} placeholder="Review note (optional)" className={inputCls} />
              <button
                type="button"
                disabled={!cpProblem.trim() || !cpGoal.trim() || !cpActions.trim()}
                onClick={async () => {
                  try {
                    await saveCarePlan(actor, patient.id, { problem: cpProblem, goal: cpGoal, actions: cpActions, review_note: cpReview });
                    setCpProblem(''); setCpGoal(''); setCpActions(''); setCpReview('');
                    notify('success', 'Care plan saved.');
                    await onReload();
                  } catch (e) {
                    notify('error', e instanceof Error ? e.message : 'Failed to save care plan.');
                  }
                }}
                className="rounded-xl bg-[#582BE8] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                Save Care Plan
              </button>
            </div>
          )}
          <div className="space-y-2 text-xs">
            {carePlans.map((cp) => (
              <div key={cp.id} className="rounded-xl border border-[#eeeaf8] bg-[#faf9fd] p-3">
                <p className="font-semibold text-[#16132b]">{cp.problem}</p>
                <p className="text-[#5d5878]">Goal: {cp.goal}</p>
                <p className="text-[#5d5878]">Actions: {cp.actions}</p>
                {cp.review_note && <p className="text-[#4620c4]">Review: {cp.review_note}</p>}
                <p className="mt-1 text-[10px] text-[#7c7696]">{cp.recorded_by_name} · {new Date(cp.recorded_at).toLocaleString()}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-4 rounded-2xl border border-[#e7e3f3] bg-white p-5 shadow-sm">
          <h3 className="text-sm font-semibold text-[#16132b]">Wound & Fall Risk Assessments ({assessments.length})</h3>
          {canWrite && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2 rounded-xl border border-[#eeeaf8] bg-[#faf9fd] p-3">
                <p className="text-xs font-semibold text-[#16132b]">Wound Assessment</p>
                <input value={woundSite} onChange={(e) => setWoundSite(e.target.value)} placeholder="Site (e.g. Right forearm)" className={inputCls} />
                <select value={woundStage} onChange={(e) => setWoundStage(e.target.value)} className={inputCls}>
                  <option>Clean / Healing</option>
                  <option>Erythema / Mild</option>
                  <option>Exudate / Dressing needed</option>
                  <option>Suspected Infection</option>
                </select>
                <button
                  type="button"
                  disabled={!woundSite.trim()}
                  onClick={async () => {
                    await saveNursingAssessment(actor, patient.id, {
                      assessment_type: 'wound',
                      score: null,
                      risk_level: woundStage.includes('Infection') ? 'high' : 'low',
                      details: { site: woundSite, condition: woundStage },
                    });
                    setWoundSite('');
                    notify('success', 'Wound assessment saved.');
                    await onReload();
                  }}
                  className="rounded-lg bg-[#582BE8] px-3 py-1.5 text-[11px] font-semibold text-white disabled:opacity-50"
                >
                  Save Wound
                </button>
              </div>
              <div className="space-y-2 rounded-xl border border-[#eeeaf8] bg-[#faf9fd] p-3 text-xs">
                <p className="font-semibold text-[#16132b]">Fall Risk (Score: {fallScore} — {fallRiskLevel})</p>
                {[
                  { k: 'historyFall', l: 'History of falling' },
                  { k: 'unsteadyGait', l: 'Unsteady gait' },
                  { k: 'sedated', l: 'Sedated / confused' },
                  { k: 'needsAid', l: 'Needs walking aid' },
                ].map((f) => (
                  <label key={f.k} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={fallFactors[f.k as keyof typeof fallFactors]}
                      onChange={(e) => setFallFactors({ ...fallFactors, [f.k]: e.target.checked })}
                      className="accent-[#582BE8]"
                    />
                    {f.l}
                  </label>
                ))}
                <button
                  type="button"
                  onClick={async () => {
                    await saveNursingAssessment(actor, patient.id, {
                      assessment_type: 'fall_risk',
                      score: fallScore,
                      risk_level: fallRiskLevel,
                      details: fallFactors,
                    });
                    notify('success', `Fall risk saved (${fallRiskLevel}).`);
                    await onReload();
                  }}
                  className="rounded-lg bg-[#582BE8] px-3 py-1.5 text-[11px] font-semibold text-white"
                >
                  Save Fall Risk
                </button>
              </div>
            </div>
          )}
          <div className="space-y-1.5 text-xs">
            {assessments.map((a) => (
              <div key={a.id} className="flex justify-between rounded-lg bg-[#faf9fd] px-3 py-2">
                <span className="capitalize font-medium">{a.assessment_type.replace('_', ' ')} — Risk: {a.risk_level} {a.score !== null ? `(Score ${a.score})` : ''}</span>
                <span className="text-[10px] text-[#7c7696]">{a.recorded_by_name}</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

// ─── LAB TAB (Collect + Print Barcode + View Verified + Ack Critical) ────────
export function LabTab({
  actor,
  patient,
  orders,
  onReload,
  notify,
}: {
  actor: ClinicalActor;
  patient: ClinicalPatient;
  orders: LabOrderRecord[];
  onReload: () => Promise<void>;
  notify: NotifyFn;
}) {
  const [labelOrder, setLabelOrder] = useState<LabOrderRecord | null>(null);

  return (
    <div className="space-y-4 rounded-2xl border border-[#e7e3f3] bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FlaskConical className="h-4 w-4 text-[#582BE8]" />
          <h3 className="text-sm font-semibold text-[#16132b]">Laboratory Orders & Verified Results</h3>
        </div>
        <span className="text-[11px] text-[#6b6485]">Only lab staff verify results</span>
      </div>
      {orders.length === 0 ? (
        <p className="text-xs text-[#6b6485]">No laboratory orders for this patient.</p>
      ) : (
        <div className="space-y-2.5 text-xs">
          {orders.map((ord) => (
            <div key={ord.id} className={`rounded-xl border p-3.5 ${ord.result_flag === 'critical' && !ord.critical_ack_at ? 'border-red-400 bg-red-50' : 'border-[#eeeaf8] bg-[#faf9fd]'}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-semibold text-[#16132b]">
                    {ord.test_name} · <span className="font-mono text-[#582BE8]">{ord.barcode}</span>
                  </p>
                  <p className="text-[11px] text-[#6b6485]">
                    {ord.specimen_type} · Priority: {ord.priority} · Ordered by {ord.ordered_by_doctor}
                  </p>
                  {ord.status === 'collected' && (
                    <p className="mt-1 text-emerald-700">Collected by {ord.collected_by_name} at {ord.collected_at ? new Date(ord.collected_at).toLocaleString() : ''}</p>
                  )}
                  {(ord.status === 'verified' || ord.status === 'released') && (
                    <div className="mt-1.5">
                      <p className={`font-semibold ${ord.result_flag === 'critical' ? 'text-red-700' : 'text-[#15803D]'}`}>
                        {ord.status === 'released' ? 'Released Result' : 'Verified Result'}: {ord.result_text} ({ord.result_flag?.toUpperCase()})
                      </p>
                      <p className="text-[10px] text-[#7c7696]">Verified by {ord.verified_by_name}</p>
                      {ord.critical_ack_at && (
                        <p className="mt-0.5 text-emerald-700">✓ Critical acknowledged by {ord.critical_ack_by_name}</p>
                      )}
                    </div>
                  )}
                  {ord.status === 'rejected' && (
                    <p className="mt-1 font-semibold text-[#DC2626]">Rejected{ord.rejected_reason ? `: ${ord.rejected_reason}` : ''}</p>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {ord.status === 'ordered' && (
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await collectLabSample(actor, ord.id);
                          setLabelOrder(ord);
                          notify('success', `Sample ${ord.barcode} marked Collected.`);
                          await onReload();
                        } catch (e) {
                          notify('error', e instanceof Error ? e.message : 'Failed to collect sample.');
                        }
                      }}
                      className="rounded-xl bg-[#582BE8] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4620C4]"
                    >
                      Collect Sample
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setLabelOrder(ord)}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#ddd5fa] bg-white px-3 py-1.5 text-xs font-medium text-[#4620c4]"
                  >
                    <Printer className="h-3.5 w-3.5" /> Label
                  </button>
                  {(ord.status === 'verified' || ord.status === 'released') && ord.result_flag === 'critical' && !ord.critical_ack_at && (
                    <button
                      type="button"
                      onClick={async () => {
                        await acknowledgeCriticalLab(actor, ord.id);
                        notify('success', 'Critical result acknowledged.');
                        await onReload();
                      }}
                      className="inline-flex items-center gap-1 rounded-xl bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                    >
                      <AlertTriangle className="h-3.5 w-3.5" /> Acknowledge
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      {labelOrder && <BarcodeLabelModal order={labelOrder} patient={patient} onClose={() => setLabelOrder(null)} />}
    </div>
  );
}

// ─── PHARMACY TAB (Ward Medicines: Confirm Received / Request Return) ────────
export function PharmacyTab({
  actor,
  orders,
  onReload,
  notify,
}: {
  actor: ClinicalActor;
  orders: PharmacyWardOrder[];
  onReload: () => Promise<void>;
  notify: NotifyFn;
}) {
  const [returnId, setReturnId] = useState<string | null>(null);
  const [reason, setReason] = useState('');

  return (
    <div className="space-y-4 rounded-2xl border border-[#e7e3f3] bg-white p-5 shadow-sm">
      <h3 className="text-sm font-semibold text-[#16132b]">Ward Medicines Status ({orders.length})</h3>
      {orders.length === 0 ? (
        <p className="text-xs text-[#6b6485]">No ward medicine orders for this patient.</p>
      ) : (
        <div className="space-y-2.5 text-xs">
          {orders.map((ord) => (
            <div key={ord.id} className="rounded-xl border border-[#eeeaf8] bg-[#faf9fd] p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-[#16132b]">{ord.medication_name} · {ord.quantity}</p>
                  <p className="text-[11px] text-[#6b6485]">Ward: {ord.ward_name} · Status: <strong className="uppercase">{ord.status.replace('_', ' ')}</strong></p>
                  {ord.return_reason && <p className="mt-0.5 text-amber-700">Return reason: {ord.return_reason}</p>}
                  {ord.confirmed_by_name && <p className="mt-0.5 text-emerald-700">Received by {ord.confirmed_by_name}</p>}
                </div>
                <div className="flex flex-wrap gap-2">
                  {(ord.status === 'dispensed' || ord.status === 'ordered') && (
                    <button
                      type="button"
                      onClick={async () => {
                        await confirmWardMedReceived(actor, ord.id);
                        notify('success', 'Ward medicine receipt confirmed.');
                        await onReload();
                      }}
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      <Check className="h-3.5 w-3.5" /> Confirm Received
                    </button>
                  )}
                  {ord.status !== 'return_requested' && (
                    <button
                      type="button"
                      onClick={() => setReturnId(ord.id)}
                      className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800"
                    >
                      Request Return
                    </button>
                  )}
                </div>
              </div>
              {returnId === ord.id && (
                <div className="mt-2 flex gap-2">
                  <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason for return (required)" className={inputCls} />
                  <button
                    type="button"
                    disabled={!reason.trim()}
                    onClick={async () => {
                      await requestWardMedReturn(actor, ord.id, reason);
                      setReturnId(null);
                      setReason('');
                      notify('success', 'Return request submitted to pharmacy.');
                      await onReload();
                    }}
                    className="rounded-xl bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Submit
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
