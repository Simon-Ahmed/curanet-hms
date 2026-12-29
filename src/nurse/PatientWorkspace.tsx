import { useCallback, useEffect, useState } from 'react';
import { Activity, AlertTriangle, Check, FileText, Phone, Send, ShieldAlert, Stethoscope } from 'lucide-react';
import type { ModuleAction, ModulePermissionSet } from '../lib/modules/catalogue';
import {
  addAllergy,
  calculateBmi,
  createNursingNote,
  evaluateVitalsAgainstLimits,
  fetchAdmissionOrders,
  fetchAlertLimits,
  fetchBedEvents,
  fetchCarePlans,
  fetchFluidEntries,
  fetchLabOrders,
  fetchMedicationAdministrations,
  fetchMedicationOrders,
  fetchNursingAssessments,
  fetchNursingNotes,
  fetchNursingTasks,
  fetchPatientAllergies,
  fetchPatientById,
  fetchPatientHistory,
  fetchPharmacyWardOrders,
  fetchTriageHistory,
  fetchVitals,
  fetchWardBeds,
  recordVitals,
  sendPatientToDoctor,
  updatePatientContacts,
} from './clinicalApi';
import { ConfirmDialog, EnterpriseComingSoonPanel, FeedbackBanner, PatientHeaderCard } from './ClinicalUi';
import { InpatientTab, LabTab, NursingTab, PharmacyTab, TriageTab } from './PatientProTabs';
import type {
  AdmissionOrder,
  AllergySeverity,
  BedEvent,
  CarePlan,
  ClinicalActor,
  ClinicalPatient,
  ClinicalVital,
  FluidEntry,
  HospitalAlertLimits,
  LabOrderRecord,
  MedicationAdministration,
  MedicationOrder,
  NursingAssessment,
  NursingNote,
  NursingTask,
  PatientAllergy,
  PatientHistoryEntry,
  PharmacyWardOrder,
  TriageAssessment,
  WardBed,
} from './types';

type TabId = 'history' | 'outpatient' | 'triage' | 'inpatient' | 'nursing' | 'laboratory' | 'pharmacy';

const inputCls =
  'w-full rounded-xl border border-[#ddd5fa] bg-white px-3 py-2 text-xs text-[#16132b] outline-none focus:border-[#582BE8] focus:ring-2 focus:ring-[#582BE8]/15';

export default function PatientWorkspace({
  actor,
  patientId,
  initialTab,
  effectivePermissions,
  onBack,
}: {
  actor: ClinicalActor;
  patientId: string;
  initialTab?: string;
  effectivePermissions: Record<string, ModulePermissionSet>;
  onBack: () => void;
}) {
  const can = useCallback(
    (mod: string, action: ModuleAction = 'view') => Boolean(effectivePermissions[mod]?.[action]),
    [effectivePermissions],
  );

  const tabs: Array<{ id: TabId; label: string; show: boolean }> = [
    { id: 'history', label: 'History & Profile', show: can('patient_registration') || can('medical_records') },
    { id: 'outpatient', label: 'Vitals & Notes', show: can('outpatient') },
    { id: 'triage', label: 'Triage', show: can('triage') },
    { id: 'inpatient', label: 'Inpatient', show: can('inpatient') },
    { id: 'nursing', label: 'Nursing', show: can('nursing') },
    { id: 'laboratory', label: 'Lab', show: can('laboratory') },
    { id: 'pharmacy', label: 'Pharmacy', show: can('pharmacy') },
  ];
  const visibleTabs = tabs.filter((t) => t.show);

  const [activeTab, setActiveTab] = useState<TabId>(() => {
    const found = visibleTabs.find((t) => t.id === initialTab);
    return found ? found.id : visibleTabs[0]?.id ?? 'history';
  });

  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; msg: string } | null>(null);
  const notify = (kind: 'success' | 'error', msg: string) => setFeedback({ kind, msg });

  const [patient, setPatient] = useState<ClinicalPatient | null>(null);
  const [allergies, setAllergies] = useState<PatientAllergy[]>([]);
  const [history, setHistory] = useState<PatientHistoryEntry[]>([]);
  const [limits, setLimits] = useState<HospitalAlertLimits | null>(null);
  const [vitals, setVitals] = useState<ClinicalVital[]>([]);
  const [notes, setNotes] = useState<NursingNote[]>([]);
  const [triage, setTriage] = useState<TriageAssessment[]>([]);
  const [beds, setBeds] = useState<WardBed[]>([]);
  const [admOrders, setAdmOrders] = useState<AdmissionOrder[]>([]);
  const [bedEvents, setBedEvents] = useState<BedEvent[]>([]);
  const [tasks, setTasks] = useState<NursingTask[]>([]);
  const [medOrders, setMedOrders] = useState<MedicationOrder[]>([]);
  const [medAdmins, setMedAdmins] = useState<MedicationAdministration[]>([]);
  const [carePlans, setCarePlans] = useState<CarePlan[]>([]);
  const [fluids, setFluids] = useState<FluidEntry[]>([]);
  const [assessments, setAssessments] = useState<NursingAssessment[]>([]);
  const [labOrders, setLabOrders] = useState<LabOrderRecord[]>([]);
  const [pharmOrders, setPharmOrders] = useState<PharmacyWardOrder[]>([]);

  // Starter form state: Add allergy
  const [showAllergyForm, setShowAllergyForm] = useState(false);
  const [algSub, setAlgSub] = useState('');
  const [algReact, setAlgReact] = useState('');
  const [algSev, setAlgSev] = useState<AllergySeverity>('moderate');

  // Starter form state: Edit contacts
  const [editingContacts, setEditingContacts] = useState(false);
  const [cPhone, setCPhone] = useState('');
  const [cName, setCName] = useState('');
  const [cEPhone, setCEPhone] = useState('');
  const [cRel, setCRel] = useState('');

  // Starter form state: Record vitals
  const [vTemp, setVTemp] = useState('');
  const [vSys, setVSys] = useState('');
  const [vDia, setVDia] = useState('');
  const [vPulse, setVPulse] = useState('');
  const [vRr, setVRr] = useState('');
  const [vSpo2, setVSpo2] = useState('');
  const [vWt, setVWt] = useState('');
  const [vHt, setVHt] = useState('');
  const [vPain, setVPain] = useState('');
  const [vNotes, setVNotes] = useState('');
  const [vCorrectsId, setVCorrectsId] = useState<string | null>(null);

  // Starter form state: Nursing note & Send to doctor
  const [noteText, setNoteText] = useState('');
  const [noteCorrectsId, setNoteCorrectsId] = useState<string | null>(null);
  const [confirmDoctor, setConfirmDoctor] = useState(false);
  const [busy, setBusy] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [pt, lim, algs] = await Promise.all([
        fetchPatientById(actor.hospitalId, patientId),
        fetchAlertLimits(actor.hospitalId),
        fetchPatientAllergies(actor.hospitalId, patientId),
      ]);
      if (!pt) {
        setPatient(null);
        setLoading(false);
        return;
      }
      setPatient(pt);
      setLimits(lim);
      setAllergies(algs);
      setCPhone(pt.phone);
      setCName(pt.emergency_contact_name);
      setCEPhone(pt.emergency_contact_phone);
      setCRel(pt.emergency_contact_relation);

      const tasksArr: Promise<void>[] = [];
      if (can('medical_records') || can('patient_registration')) {
        tasksArr.push(fetchPatientHistory(actor.hospitalId, patientId).then(setHistory));
      }
      if (can('outpatient') || can('triage') || can('nursing') || can('medical_records')) {
        tasksArr.push(fetchVitals(actor.hospitalId, patientId).then(setVitals));
        tasksArr.push(fetchNursingNotes(actor.hospitalId, patientId).then(setNotes));
      }
      if (can('triage')) {
        tasksArr.push(fetchTriageHistory(actor.hospitalId, patientId).then(setTriage));
      }
      if (can('inpatient')) {
        tasksArr.push(fetchWardBeds(actor.hospitalId).then(setBeds));
        tasksArr.push(fetchAdmissionOrders(actor.hospitalId, patientId).then(setAdmOrders));
        tasksArr.push(fetchBedEvents(actor.hospitalId, patientId).then(setBedEvents));
      }
      if (can('nursing')) {
        tasksArr.push(fetchNursingTasks(actor.hospitalId, patientId).then(setTasks));
        tasksArr.push(fetchMedicationOrders(actor.hospitalId, patientId).then(setMedOrders));
        tasksArr.push(fetchMedicationAdministrations(actor.hospitalId, patientId).then(setMedAdmins));
        tasksArr.push(fetchCarePlans(actor.hospitalId, patientId).then(setCarePlans));
        tasksArr.push(fetchFluidEntries(actor.hospitalId, patientId).then(setFluids));
        tasksArr.push(fetchNursingAssessments(actor.hospitalId, patientId).then(setAssessments));
      }
      if (can('laboratory')) {
        tasksArr.push(fetchLabOrders(actor.hospitalId, patientId).then(setLabOrders));
      }
      if (can('pharmacy')) {
        tasksArr.push(fetchPharmacyWardOrders(actor.hospitalId, patientId).then(setPharmOrders));
      }
      await Promise.all(tasksArr);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load patient chart.');
    } finally {
      setLoading(false);
    }
  }, [actor.hospitalId, patientId, can]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  if (loading) {
    return (
      <div className="flex min-h-[300px] items-center justify-center gap-2 text-xs text-[#6b6485]">
        <div className="h-5 w-5 animate-spin rounded-full border-2 border-[#582BE8] border-t-transparent" />
        Loading patient chart…
      </div>
    );
  }

  if (!patient) {
    return (
      <div className="rounded-2xl border border-[#e7e3f3] bg-white p-8 text-center">
        <p className="text-sm font-semibold text-[#16132b]">Patient not found</p>
        <button type="button" onClick={onBack} className="mt-3 rounded-xl bg-[#582BE8] px-4 py-2 text-xs font-semibold text-white">
          Back to list
        </button>
      </div>
    );
  }

  const num = (v: string) => (v.trim() === '' ? null : Number(v));
  const liveBmi = calculateBmi(num(vWt), num(vHt));
  const liveFlags = evaluateVitalsAgainstLimits(
    {
      temp_c: num(vTemp),
      bp_systolic: num(vSys),
      bp_diastolic: num(vDia),
      pulse_bpm: num(vPulse),
      resp_rate: num(vRr),
      spo2_pct: num(vSpo2),
      weight_kg: num(vWt),
      height_cm: num(vHt),
      pain_score: num(vPain),
    },
    limits,
  );

  const submitVitals = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await recordVitals(
        actor,
        patient.id,
        'outpatient',
        {
          temp_c: num(vTemp),
          bp_systolic: num(vSys),
          bp_diastolic: num(vDia),
          pulse_bpm: num(vPulse),
          resp_rate: num(vRr),
          spo2_pct: num(vSpo2),
          weight_kg: num(vWt),
          height_cm: num(vHt),
          pain_score: num(vPain),
          notes: vNotes,
          corrects_id: vCorrectsId,
        },
        limits,
      );
      setVTemp(''); setVSys(''); setVDia(''); setVPulse(''); setVRr('');
      setVSpo2(''); setVWt(''); setVHt(''); setVPain(''); setVNotes('');
      setVCorrectsId(null);
      notify('success', vCorrectsId ? 'Correction saved (original vitals preserved).' : 'Vitals saved.');
      await loadAll();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save vitals.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <PatientHeaderCard patient={patient} allergies={allergies} onBack={onBack} />

      {feedback && <FeedbackBanner kind={feedback.kind} message={feedback.msg} onClose={() => setFeedback(null)} />}

      {/* Module-driven Tab Bar */}
      <div className="flex flex-wrap gap-1.5 rounded-2xl border border-[#e7e3f3] bg-white p-1.5 shadow-sm">
        {visibleTabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              activeTab === t.id ? 'bg-[#582BE8] text-white shadow-sm' : 'text-[#5d5878] hover:bg-[#f4f1fd] hover:text-[#16132b]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* ─── STARTER: HISTORY & PROFILE ─── */}
      {activeTab === 'history' && (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="space-y-4">
            {/* Contacts */}
            <section className="rounded-2xl border border-[#e7e3f3] bg-white p-5 shadow-sm">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Phone className="h-4 w-4 text-[#582BE8]" />
                  <h3 className="text-sm font-semibold text-[#16132b]">Patient Contacts</h3>
                </div>
                {(can('patient_registration', 'edit') || can('medical_records', 'edit')) && (
                  <button
                    type="button"
                    onClick={() => setEditingContacts((v) => !v)}
                    className="rounded-lg border border-[#ddd5fa] px-2.5 py-1 text-[11px] font-semibold text-[#4620c4] hover:bg-[#f4f1fd]"
                  >
                    {editingContacts ? 'Cancel' : 'Edit Contacts'}
                  </button>
                )}
              </div>
              {!editingContacts ? (
                <dl className="space-y-1.5 text-xs">
                  <div className="flex justify-between"><dt className="text-[#6b6485]">Phone</dt><dd className="font-semibold text-[#16132b]">{patient.phone || '—'}</dd></div>
                  <div className="flex justify-between"><dt className="text-[#6b6485]">Emergency Contact</dt><dd className="font-semibold text-[#16132b]">{patient.emergency_contact_name || '—'} {patient.emergency_contact_relation ? `(${patient.emergency_contact_relation})` : ''}</dd></div>
                  <div className="flex justify-between"><dt className="text-[#6b6485]">Emergency Phone</dt><dd className="font-semibold text-[#16132b]">{patient.emergency_contact_phone || '—'}</dd></div>
                </dl>
              ) : (
                <form
                  className="space-y-2.5 text-xs"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setBusy(true);
                    try {
                      await updatePatientContacts(actor, patient, {
                        phone: cPhone,
                        emergency_contact_name: cName,
                        emergency_contact_phone: cEPhone,
                        emergency_contact_relation: cRel,
                      });
                      setEditingContacts(false);
                      notify('success', 'Contacts updated (previous values logged).');
                      await loadAll();
                    } catch (err) {
                      notify('error', err instanceof Error ? err.message : 'Failed to update contacts.');
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <input value={cPhone} onChange={(e) => setCPhone(e.target.value)} placeholder="Patient phone" className={inputCls} />
                  <input value={cName} onChange={(e) => setCName(e.target.value)} placeholder="Emergency contact name" className={inputCls} />
                  <div className="grid grid-cols-2 gap-2">
                    <input value={cEPhone} onChange={(e) => setCEPhone(e.target.value)} placeholder="Emergency phone" className={inputCls} />
                    <input value={cRel} onChange={(e) => setCRel(e.target.value)} placeholder="Relationship" className={inputCls} />
                  </div>
                  <button type="submit" disabled={busy} className="rounded-xl bg-[#582BE8] px-4 py-2 text-xs font-semibold text-white">
                    {busy ? 'Saving…' : 'Save Contacts'}
                  </button>
                </form>
              )}
            </section>

            {/* Allergies */}
            <section className="rounded-2xl border border-[#e7e3f3] bg-white p-5 shadow-sm">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 text-red-600" />
                  <h3 className="text-sm font-semibold text-[#16132b]">Allergies ({allergies.length})</h3>
                </div>
                {(can('medical_records', 'create') || can('outpatient', 'create') || can('patient_registration', 'create')) && (
                  <button
                    type="button"
                    onClick={() => setShowAllergyForm((v) => !v)}
                    className="rounded-lg bg-red-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-700"
                  >
                    + Add Allergy
                  </button>
                )}
              </div>
              {showAllergyForm && (
                <form
                  className="mb-3 space-y-2 rounded-xl border border-red-200 bg-red-50/70 p-3 text-xs"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setBusy(true);
                    try {
                      await addAllergy(actor, patient.id, { substance: algSub, reaction: algReact, severity: algSev });
                      setAlgSub(''); setAlgReact(''); setShowAllergyForm(false);
                      notify('success', 'Allergy recorded with warning badge.');
                      await loadAll();
                    } catch (err) {
                      notify('error', err instanceof Error ? err.message : 'Failed to save allergy.');
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <input required value={algSub} onChange={(e) => setAlgSub(e.target.value)} placeholder="Substance (e.g. Penicillin)" className={inputCls} />
                  <input required value={algReact} onChange={(e) => setAlgReact(e.target.value)} placeholder="Reaction (e.g. Hives / anaphylaxis)" className={inputCls} />
                  <select value={algSev} onChange={(e) => setAlgSev(e.target.value as AllergySeverity)} className={inputCls}>
                    <option value="mild">Mild</option>
                    <option value="moderate">Moderate</option>
                    <option value="severe">Severe</option>
                    <option value="life_threatening">Life-threatening</option>
                  </select>
                  <button type="submit" disabled={busy} className="rounded-xl bg-red-600 px-4 py-1.5 text-xs font-semibold text-white">Save Allergy</button>
                </form>
              )}
              <div className="space-y-2 text-xs">
                {allergies.length === 0 ? (
                  <p className="text-[#6b6485]">No allergies recorded.</p>
                ) : (
                  allergies.map((a) => (
                    <div key={a.id} className="rounded-xl border border-red-200 bg-red-50/50 p-3">
                      <p className="font-semibold text-red-900">⚠ {a.substance} — {a.severity.replace('_', ' ')}</p>
                      <p className="text-red-800">{a.reaction}</p>
                      <p className="mt-1 text-[10px] text-red-700/80">{a.recorded_by_name} · {new Date(a.recorded_at).toLocaleString()}</p>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>

          {/* Read-only Medical History */}
          <section className="rounded-2xl border border-[#e7e3f3] bg-white p-5 shadow-sm">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-[#582BE8]" />
                <h3 className="text-sm font-semibold text-[#16132b]">Medical History (Read-only)</h3>
              </div>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-medium text-slate-600">
                Past visits · diagnoses · meds
              </span>
            </div>
            {history.length === 0 ? (
              <p className="text-xs text-[#6b6485]">No prior visit history recorded.</p>
            ) : (
              <div className="space-y-2.5 text-xs">
                {history.map((h) => (
                  <div key={h.id} className="rounded-xl border border-[#eeeaf8] bg-[#faf9fd] p-3">
                    <span className="rounded-full bg-[#f4f1fd] px-2 py-0.5 text-[10px] font-semibold uppercase text-[#4620c4]">
                      {h.entry_type}
                    </span>
                    <p className="mt-1.5 font-semibold text-[#16132b]">{h.summary}</p>
                    <p className="mt-0.5 text-[10px] text-[#7c7696]">
                      {h.provider_name} · {new Date(h.recorded_at).toLocaleDateString()}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ─── STARTER: OUTPATIENT (Vitals, Nursing Note, Send to Doctor) ─── */}
      {activeTab === 'outpatient' && (
        <div className="space-y-5">
          <div className="grid gap-5 lg:grid-cols-2">
            <form onSubmit={submitVitals} className="space-y-3 rounded-2xl border border-[#e7e3f3] bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Activity className="h-4 w-4 text-[#582BE8]" />
                  <h3 className="text-sm font-semibold text-[#16132b]">
                    {vCorrectsId ? 'Correct Vitals Entry (keeps original)' : 'Record Vitals'}
                  </h3>
                </div>
                {vCorrectsId && (
                  <button type="button" onClick={() => setVCorrectsId(null)} className="text-[11px] font-medium text-[#582BE8]">
                    Cancel correction
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                <div><label className="mb-1 block text-[10px] text-[#6b6485]">Temp (°C)</label><input type="number" step="0.1" value={vTemp} onChange={(e) => setVTemp(e.target.value)} className={inputCls} /></div>
                <div><label className="mb-1 block text-[10px] text-[#6b6485]">BP Sys</label><input type="number" value={vSys} onChange={(e) => setVSys(e.target.value)} className={inputCls} /></div>
                <div><label className="mb-1 block text-[10px] text-[#6b6485]">BP Dia</label><input type="number" value={vDia} onChange={(e) => setVDia(e.target.value)} className={inputCls} /></div>
                <div><label className="mb-1 block text-[10px] text-[#6b6485]">Pulse (bpm)</label><input type="number" value={vPulse} onChange={(e) => setVPulse(e.target.value)} className={inputCls} /></div>
                <div><label className="mb-1 block text-[10px] text-[#6b6485]">Resp Rate</label><input type="number" value={vRr} onChange={(e) => setVRr(e.target.value)} className={inputCls} /></div>
                <div><label className="mb-1 block text-[10px] text-[#6b6485]">SpO₂ (%)</label><input type="number" value={vSpo2} onChange={(e) => setVSpo2(e.target.value)} className={inputCls} /></div>
                <div><label className="mb-1 block text-[10px] text-[#6b6485]">Weight (kg)</label><input type="number" step="0.1" value={vWt} onChange={(e) => setVWt(e.target.value)} className={inputCls} /></div>
                <div><label className="mb-1 block text-[10px] text-[#6b6485]">Height (cm)</label><input type="number" step="0.1" value={vHt} onChange={(e) => setVHt(e.target.value)} className={inputCls} /></div>
                <div><label className="mb-1 block text-[10px] text-[#6b6485]">Pain (0–10)</label><input type="number" min={0} max={10} value={vPain} onChange={(e) => setVPain(e.target.value)} className={inputCls} /></div>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span className="rounded-full bg-[#f4f1fd] px-3 py-1 font-semibold text-[#4620c4]">
                  BMI: {liveBmi ?? '—'}
                </span>
                {liveFlags.length > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-red-300 bg-red-50 px-3 py-1 font-semibold text-red-700">
                    <AlertTriangle className="h-3.5 w-3.5" /> {liveFlags.join(' · ')}
                  </span>
                )}
              </div>
              <input value={vNotes} onChange={(e) => setVNotes(e.target.value)} placeholder="Notes (optional)" className={inputCls} />
              <div className="flex flex-wrap gap-2">
                {(can('outpatient', 'create') || can('outpatient', 'edit')) && (
                  <button type="submit" disabled={busy} className="rounded-xl bg-[#582BE8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4620C4] disabled:opacity-60">
                    {busy ? 'Saving…' : vCorrectsId ? 'Save Correction' : 'Save Vitals'}
                  </button>
                )}
                {(can('outpatient', 'edit') || can('appointments', 'edit')) && (
                  <button
                    type="button"
                    onClick={() => setConfirmDoctor(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#582BE8] bg-white px-4 py-2 text-xs font-semibold text-[#582BE8] hover:bg-[#f4f1fd]"
                  >
                    <Send className="h-3.5 w-3.5" /> Send to Doctor
                  </button>
                )}
              </div>
            </form>

            {/* Nursing Note */}
            <div className="space-y-3 rounded-2xl border border-[#e7e3f3] bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Stethoscope className="h-4 w-4 text-[#582BE8]" />
                  <h3 className="text-sm font-semibold text-[#16132b]">
                    {noteCorrectsId ? 'Add Addendum / Correction Note' : 'Nursing Note (Write & Sign)'}
                  </h3>
                </div>
                {noteCorrectsId && (
                  <button type="button" onClick={() => setNoteCorrectsId(null)} className="text-[11px] font-medium text-[#582BE8]">Cancel</button>
                )}
              </div>
              {(can('outpatient', 'create') || can('outpatient', 'edit')) && (
                <form
                  className="space-y-2"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setBusy(true);
                    try {
                      await createNursingNote(actor, patient.id, 'outpatient', 'nursing_note', noteText, noteCorrectsId);
                      setNoteText(''); setNoteCorrectsId(null);
                      notify('success', 'Nursing note signed & saved.');
                      await loadAll();
                    } catch (err) {
                      notify('error', err instanceof Error ? err.message : 'Failed to save note.');
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <textarea required rows={3} value={noteText} onChange={(e) => setNoteText(e.target.value)} placeholder="Write nursing observation…" className={inputCls} />
                  <button type="submit" disabled={busy} className="inline-flex items-center gap-1.5 rounded-xl bg-[#582BE8] px-4 py-2 text-xs font-semibold text-white">
                    <Check className="h-3.5 w-3.5" /> Sign & Save Note
                  </button>
                </form>
              )}
              <div className="max-h-56 space-y-2 overflow-y-auto text-xs">
                {notes.map((n) => (
                  <div key={n.id} className="rounded-xl border border-[#eeeaf8] bg-[#faf9fd] p-3">
                    {n.corrects_id && <p className="mb-0.5 text-[10px] font-semibold text-[#582BE8]">Correction / Addendum (original kept)</p>}
                    <p className="text-[#16132b]">{n.content}</p>
                    <div className="mt-1 flex items-center justify-between text-[10px] text-[#7c7696]">
                      <span>Signed by {n.signed_by_name} · {new Date(n.signed_at).toLocaleString()}</span>
                      {(can('outpatient', 'edit') || can('outpatient', 'create')) && (
                        <button type="button" onClick={() => setNoteCorrectsId(n.id)} className="font-semibold text-[#582BE8]">Correct</button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Vitals History */}
          <section className="rounded-2xl border border-[#e7e3f3] bg-white p-5 shadow-sm">
            <h3 className="mb-3 text-sm font-semibold text-[#16132b]">Recorded Vitals ({vitals.length})</h3>
            {vitals.length === 0 ? (
              <p className="text-xs text-[#6b6485]">No vitals recorded yet.</p>
            ) : (
              <div className="space-y-2 text-xs">
                {vitals.map((v) => (
                  <div key={v.id} className={`rounded-xl border p-3 ${v.is_abnormal ? 'border-red-200 bg-red-50/60' : 'border-[#eeeaf8] bg-[#faf9fd]'}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold text-[#16132b]">
                        T {v.temp_c ?? '—'}°C · BP {v.bp_systolic ?? '—'}/{v.bp_diastolic ?? '—'} · P {v.pulse_bpm ?? '—'} · RR {v.resp_rate ?? '—'} · SpO₂ {v.spo2_pct ?? '—'}% · BMI {v.bmi ?? '—'} · Pain {v.pain_score ?? '—'}/10
                      </p>
                      {(can('outpatient', 'edit') || can('outpatient', 'create')) && (
                        <button type="button" onClick={() => setVCorrectsId(v.id)} className="text-[11px] font-semibold text-[#582BE8]">
                          Correct
                        </button>
                      )}
                    </div>
                    {v.is_abnormal && (
                      <p className="mt-1 font-semibold text-red-700">⚠ Abnormal: {v.abnormal_flags.join(' · ')}</p>
                    )}
                    {v.corrects_id && <p className="text-[10px] font-semibold text-[#582BE8]">Correction entry (original kept)</p>}
                    <p className="mt-1 text-[10px] text-[#7c7696]">{v.source_module} · {v.recorded_by_name} · {new Date(v.recorded_at).toLocaleString()}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {activeTab === 'triage' && can('triage') && (
        <TriageTab actor={actor} patient={patient} limits={limits} history={triage} canWrite={can('triage', 'create') || can('triage', 'edit')} onReload={loadAll} notify={notify} />
      )}
      {activeTab === 'inpatient' && can('inpatient') && (
        <InpatientTab actor={actor} patient={patient} beds={beds} admissionOrders={admOrders} bedEvents={bedEvents} canWrite={can('inpatient', 'create') || can('inpatient', 'edit')} onReload={loadAll} notify={notify} />
      )}
      {activeTab === 'nursing' && can('nursing') && (
        <NursingTab actor={actor} patient={patient} allergies={allergies} tasks={tasks} medOrders={medOrders} medAdmins={medAdmins} carePlans={carePlans} fluids={fluids} assessments={assessments} canWrite={can('nursing', 'create') || can('nursing', 'edit')} onReload={loadAll} notify={notify} />
      )}
      {activeTab === 'laboratory' && can('laboratory') && (
        <LabTab actor={actor} patient={patient} orders={labOrders} onReload={loadAll} notify={notify} />
      )}
      {activeTab === 'pharmacy' && can('pharmacy') && (
        <PharmacyTab actor={actor} orders={pharmOrders} onReload={loadAll} notify={notify} />
      )}

      <EnterpriseComingSoonPanel />

      {confirmDoctor && (
        <ConfirmDialog
          title="Send Patient to Doctor"
          message={`Move ${patient.full_name} (${patient.mrn}) to the doctor's consultation list?`}
          confirmLabel="Send to Doctor"
          busy={busy}
          onCancel={() => setConfirmDoctor(false)}
          onConfirm={async () => {
            setBusy(true);
            try {
              await sendPatientToDoctor(actor, patient.id);
              setConfirmDoctor(false);
              notify('success', `${patient.full_name} sent to the doctor's list.`);
            } catch (err) {
              notify('error', err instanceof Error ? err.message : 'Failed to send to doctor.');
            } finally {
              setBusy(false);
            }
          }}
        />
      )}
    </div>
  );
}
