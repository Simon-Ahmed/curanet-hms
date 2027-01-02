import { useState } from 'react';
import {
  AlertTriangle,
  FlaskConical,
  Printer,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  evaluatePriceOnDate,
} from '../settings/impactEngine';
import {
  formatEffectiveRefRange,
  validateAmendmentForm,
  validateCollectionForm,
  validateCriticalCallForm,
  validateRejectionForm,
} from './labLogic';
import {
  LAB_FLAG_META,
  SAMPLE_CONDITION_OPTIONS,
  type CriticalNotificationRecord,
  type LabOrderM10,
  type LabPriority,
  type LabResultRecord,
  type LabTestRecord,
  type ResultVersionRecord,
  type SampleCondition,
} from './types';

function escapeHtml(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function ModalShell({
  title,
  subtitle,
  danger,
  maxWidth = 'max-w-lg',
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  danger?: boolean;
  maxWidth?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#16132b]/55 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        className={`max-h-[90vh] w-full ${maxWidth} overflow-y-auto rounded-2xl border border-[#e0dbf0] bg-white shadow-2xl`}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={`flex items-start justify-between gap-3 border-b px-5 py-4 ${
            danger ? 'border-[#FECACA] bg-[#FEF2F2]' : 'border-[#ebe7f5] bg-[#faf9fd]'
          }`}
        >
          <div>
            <h3 className={`text-sm font-bold ${danger ? 'text-[#DC2626]' : 'text-[#16132b]'}`}>{title}</h3>
            {subtitle && <p className="mt-0.5 text-xs text-[#6b6485]">{subtitle}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1 text-[#6b6485] hover:bg-black/5">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

const INPUT_CLS =
  'w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#16132b] outline-none focus:border-[#582BE8]';

/* ─── 1. New Lab Order Modal ─────────────────────────────────────────────── */
export function NewLabOrderModal({
  patients,
  tests,
  servicePrices,
  allergiesByPatient,
  outsideReferralMode,
  busy,
  onClose,
  onSubmit,
}: {
  patients: Array<{ id: string; mrn: string; full_name: string; age_years: number; sex: string }>;
  tests: LabTestRecord[];
  servicePrices: Array<{ service_code: string; service_name: string; amount_etb: number; effective_from: string }>;
  allergiesByPatient: Record<string, string[]>;
  outsideReferralMode: boolean;
  busy: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    patientId: string;
    testIds: string[];
    customTestName: string;
    specimenType: string;
    priority: LabPriority;
    clinicalReason: string;
    assignNurseTask: boolean;
    clientRequestId: string;
  }) => void;
}) {
  const [clientRequestId] = useState(() => `labord-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const [patientId, setPatientId] = useState(patients[0]?.id ?? '');
  const [selectedTestIds, setSelectedTestIds] = useState<string[]>([]);
  const [customTestName, setCustomTestName] = useState('');
  const [specimenType, setSpecimenType] = useState('Blood (EDTA)');
  const [priority, setPriority] = useState<LabPriority>('Routine');
  const [clinicalReason, setClinicalReason] = useState('');
  const [assignNurseTask, setAssignNurseTask] = useState(true);
  const [err, setErr] = useState('');

  const activeTests = tests.filter((t) => t.is_active);
  const today = new Date().toISOString().slice(0, 10);
  const selectedPatient = patients.find((p) => p.id === patientId);
  const allergies = patientId ? allergiesByPatient[patientId] ?? [] : [];

  const toggleTest = (id: string) => {
    setSelectedTestIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    if (!patientId) return setErr('Select a patient.');
    if (!outsideReferralMode && activeTests.length > 0 && selectedTestIds.length === 0 && !customTestName.trim()) {
      return setErr('Select at least one test or enter an external/custom test name.');
    }
    if (selectedTestIds.length === 0 && !customTestName.trim()) {
      return setErr('Enter the test name to order.');
    }
    if (clinicalReason.trim().length < 3) {
      return setErr('Enter a clinical reason for this laboratory order.');
    }
    onSubmit({
      patientId,
      testIds: selectedTestIds,
      customTestName: customTestName.trim(),
      specimenType: specimenType.trim() || 'Blood',
      priority,
      clinicalReason: clinicalReason.trim(),
      assignNurseTask,
      clientRequestId,
    });
  };

  return (
    <ModalShell
      title={outsideReferralMode ? 'Create Outside Lab Referral' : 'New Laboratory Order'}
      subtitle={
        outsideReferralMode
          ? 'The Laboratory module is disabled for this hospital — this order will be routed as an outside referral.'
          : 'Creates a worklist order, optional nurse collection task, and effective-dated Billing charge.'
      }
      maxWidth="max-w-2xl"
      onClose={() => !busy && onClose()}
    >
      <form onSubmit={handleSave} className="space-y-4 text-xs">
        {err && (
          <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 font-medium text-[#DC2626]">{err}</div>
        )}

        <div>
          <label className="mb-1 block font-semibold text-[#16132b]">Patient *</label>
          <select value={patientId} onChange={(e) => setPatientId(e.target.value)} className={INPUT_CLS}>
            <option value="">Select patient…</option>
            {patients.map((p) => (
              <option key={p.id} value={p.id}>
                {p.full_name} ({p.mrn}) · {p.age_years}y {p.sex}
              </option>
            ))}
          </select>
          {selectedPatient && (
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-[#ebe7f5] bg-[#faf9fd] px-3 py-2 text-[11px]">
              <span className="font-semibold text-[#16132b]">{selectedPatient.full_name}</span>
              <span className="font-mono text-[#582BE8]">{selectedPatient.mrn}</span>
              <span className="text-[#6b6485]">{selectedPatient.age_years}y · {selectedPatient.sex}</span>
              {allergies.length > 0 ? (
                <span className="rounded-full border border-[#FECACA] bg-[#FEF2F2] px-2 py-0.5 font-semibold text-[#DC2626]">
                  Allergies: {allergies.join(', ')}
                </span>
              ) : (
                <span className="rounded-full border border-[#BBF7D0] bg-[#F0FDF4] px-2 py-0.5 text-[#15803D]">
                  No active allergies recorded
                </span>
              )}
            </div>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block font-semibold text-[#16132b]">Urgency / Priority *</label>
            <select value={priority} onChange={(e) => setPriority(e.target.value as LabPriority)} className={INPUT_CLS}>
              <option value="Routine">Routine</option>
              <option value="Urgent">Urgent</option>
              <option value="STAT">STAT (Emergency)</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block font-semibold text-[#16132b]">Default Sample Type</label>
            <input value={specimenType} onChange={(e) => setSpecimenType(e.target.value)} className={INPUT_CLS} placeholder="e.g. Blood (EDTA), Urine" />
          </div>
        </div>

        {activeTests.length > 0 && !outsideReferralMode && (
          <div>
            <label className="mb-1.5 block font-semibold text-[#16132b]">Select Tests from Catalogue</label>
            <div className="grid max-h-48 gap-2 overflow-y-auto rounded-xl border border-[#e5e0f4] bg-[#faf9fd] p-2.5 sm:grid-cols-2">
              {activeTests.map((t) => {
                const effPrice = evaluatePriceOnDate(servicePrices, t.service_code, today);
                const checked = selectedTestIds.includes(t.id);
                return (
                  <label
                    key={t.id}
                    className={`flex cursor-pointer items-start gap-2 rounded-lg border px-2.5 py-2 transition ${
                      checked ? 'border-[#582BE8] bg-[#EEECFE]' : 'border-[#E2E8F0] bg-white'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleTest(t.id)}
                      className="mt-0.5 accent-[#582BE8]"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold text-[#16132b]">{t.test_name}</span>
                      <span className="block text-[10px] text-[#6b6485]">
                        {t.section} · {t.sample_type}
                        {effPrice !== null ? ` · ${effPrice.toLocaleString()} ETB` : ' · Price unset'}
                        {t.is_sensitive ? ' · Sensitive' : ''}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        <div>
          <label className="mb-1 block font-semibold text-[#16132b]">
            {outsideReferralMode ? 'Referral Test Name *' : 'Or enter custom test name'}
          </label>
          <input
            value={customTestName}
            onChange={(e) => setCustomTestName(e.target.value)}
            className={INPUT_CLS}
            placeholder="e.g. Malaria RDT, CBC, Fasting Blood Sugar"
          />
        </div>

        <div>
          <label className="mb-1 block font-semibold text-[#16132b]">Clinical Reason *</label>
          <textarea
            rows={2}
            value={clinicalReason}
            onChange={(e) => setClinicalReason(e.target.value)}
            className={INPUT_CLS}
            placeholder="Indication / symptoms / follow-up reason…"
          />
        </div>

        {!outsideReferralMode && (
          <label className="flex items-center gap-2 text-[#16132b]">
            <input
              type="checkbox"
              checked={assignNurseTask}
              onChange={(e) => setAssignNurseTask(e.target.checked)}
              className="accent-[#582BE8]"
            />
            Create a nursing sample-collection task automatically
          </label>
        )}

        <div className="flex justify-end gap-2 border-t border-[#ebe7f5] pt-3">
          <button type="button" disabled={busy} onClick={onClose} className="rounded-xl border border-[#e0dbf0] bg-white px-4 py-2 font-semibold text-[#5d5878]">
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-[#582BE8] px-4 py-2 font-semibold text-white hover:bg-[#4419C6] disabled:opacity-60"
          >
            {busy ? 'Submitting…' : outsideReferralMode ? 'Create Referral' : 'Place Lab Order'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

/* ─── 2. Sample Collection Modal (2 Patient Identifiers Required!) ───────── */
export function CollectSampleModal({
  order,
  busy,
  onClose,
  onSubmit,
}: {
  order: LabOrderM10;
  busy: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    orderId: string;
    identifiersVerified: string[];
    sampleType: string;
    collectedAt: string;
    clientRequestId: string;
  }) => void;
}) {
  const [clientRequestId] = useState(() => `col-${order.id}-${Date.now()}`);
  const [checkName, setCheckName] = useState(false);
  const [checkMrn, setCheckMrn] = useState(false);
  const [checkAgeSex, setCheckAgeSex] = useState(false);
  const [sampleType, setSampleType] = useState(order.specimen_type || 'Blood');
  const [collectedAt, setCollectedAt] = useState(() => new Date().toISOString().slice(0, 16));
  const [err, setErr] = useState('');

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    const ids: string[] = [];
    if (checkName) ids.push('full_name');
    if (checkMrn) ids.push('mrn');
    if (checkAgeSex) ids.push('age_sex');
    const check = validateCollectionForm({ identifiersVerified: ids, sampleType });
    if (!check.valid) return setErr(check.error ?? 'Confirm two patient identifiers.');
    setErr('');
    onSubmit({
      orderId: order.id,
      identifiersVerified: ids,
      sampleType: sampleType.trim(),
      collectedAt: new Date(collectedAt).toISOString(),
      clientRequestId,
    });
  };

  return (
    <ModalShell
      title="Collect Sample"
      subtitle={`${order.test_name} · ${order.barcode}`}
      onClose={() => !busy && onClose()}
    >
      <form onSubmit={handleConfirm} className="space-y-4 text-xs">
        {err && <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 font-medium text-[#DC2626]">{err}</div>}

        <div className="rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] p-3 text-[#1D4ED8]">
          <p className="font-semibold">Confirm at least TWO patient identifiers before drawing/collecting:</p>
          <div className="mt-2 space-y-1.5 text-[#16132b]">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={checkName} onChange={(e) => setCheckName(e.target.checked)} className="accent-[#582BE8]" />
              Full name: <strong>{order.patient?.full_name ?? 'Unknown'}</strong>
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={checkMrn} onChange={(e) => setCheckMrn(e.target.checked)} className="accent-[#582BE8]" />
              MRN: <strong className="font-mono">{order.patient?.mrn ?? '—'}</strong>
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={checkAgeSex} onChange={(e) => setCheckAgeSex(e.target.checked)} className="accent-[#582BE8]" />
              Age / Sex: <strong>{order.patient?.age_years ?? '—'}y · {order.patient?.sex ?? '—'}</strong>
            </label>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block font-semibold text-[#16132b]">Sample Type *</label>
            <input value={sampleType} onChange={(e) => setSampleType(e.target.value)} className={INPUT_CLS} />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-[#16132b]">Collection Time *</label>
            <input type="datetime-local" value={collectedAt} onChange={(e) => setCollectedAt(e.target.value)} className={INPUT_CLS} />
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-[#ebe7f5] pt-3">
          <button type="button" disabled={busy} onClick={onClose} className="rounded-xl border border-[#e0dbf0] bg-white px-4 py-2 font-semibold text-[#5d5878]">Cancel</button>
          <button type="submit" disabled={busy} className="rounded-xl bg-[#1D4ED8] px-4 py-2 font-semibold text-white hover:opacity-95 disabled:opacity-60">
            {busy ? 'Saving…' : 'Confirm Collection'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

/* ─── 3. Sample Rejection Modal (wrong_patient => incident!) ────────────── */
export function RejectSampleModal({
  order,
  busy,
  onClose,
  onSubmit,
}: {
  order: LabOrderM10;
  busy: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    orderId: string;
    condition: SampleCondition;
    reason: string;
    note: string;
    newSampleNeeded: boolean;
  }) => void;
}) {
  const [condition, setCondition] = useState<SampleCondition>('hemolyzed');
  const [reason, setReason] = useState('Hemolyzed specimen');
  const [note, setNote] = useState('');
  const [newSampleNeeded, setNewSampleNeeded] = useState(true);
  const [err, setErr] = useState('');

  const isIncident = condition === 'wrong_patient' || /wrong[_\s-]*patient/i.test(reason);

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateRejectionForm({ condition, reason });
    if (!check.valid) return setErr(check.error ?? 'Provide a rejection reason.');
    setErr('');
    onSubmit({ orderId: order.id, condition, reason: reason.trim(), note: note.trim(), newSampleNeeded });
  };

  return (
    <ModalShell
      danger
      title="Reject Laboratory Sample"
      subtitle={`${order.test_name} · ${order.barcode} · ${order.patient?.full_name ?? ''}`}
      onClose={() => !busy && onClose()}
    >
      <form onSubmit={handleConfirm} className="space-y-4 text-xs">
        {err && <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 font-medium text-[#DC2626]">{err}</div>}
        {isIncident && (
          <div className="flex items-start gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-3 text-[#DC2626]">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              <strong>Incident Alert:</strong> Rejecting as a wrong-patient sample automatically creates a critical audit incident and notifies clinical leadership.
            </span>
          </div>
        )}

        <div>
          <label className="mb-1 block font-semibold text-[#16132b]">Rejection Reason *</label>
          <select
            value={condition}
            onChange={(e) => {
              const val = e.target.value as SampleCondition;
              setCondition(val);
              const opt = SAMPLE_CONDITION_OPTIONS.find((o) => o.value === val);
              if (opt) setReason(opt.label);
            }}
            className={INPUT_CLS}
          >
            {SAMPLE_CONDITION_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block font-semibold text-[#16132b]">Details / Note</label>
          <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} className={INPUT_CLS} placeholder="Describe specimen condition or corrective steps…" />
        </div>

        <label className="flex items-center gap-2 text-[#16132b]">
          <input type="checkbox" checked={newSampleNeeded} onChange={(e) => setNewSampleNeeded(e.target.checked)} className="accent-[#DC2626]" />
          Request a new replacement sample (no duplicate charge to patient)
        </label>

        <div className="flex justify-end gap-2 border-t border-[#ebe7f5] pt-3">
          <button type="button" disabled={busy} onClick={onClose} className="rounded-xl border border-[#e0dbf0] bg-white px-4 py-2 font-semibold text-[#5d5878]">Cancel</button>
          <button type="submit" disabled={busy} className="rounded-xl bg-[#DC2626] px-4 py-2 font-semibold text-white hover:opacity-95 disabled:opacity-60">
            {busy ? 'Rejecting…' : isIncident ? 'Reject & Log Incident' : 'Reject Sample'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

/* ─── 4. Critical Value Callback Modal (repeat-back required!) ───────────── */
export function CriticalCallModal({
  notification,
  busy,
  onClose,
  onSubmit,
}: {
  notification: CriticalNotificationRecord;
  busy: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    notificationId: string;
    personInformed: string;
    informedAt: string;
    repeatBackConfirmed: boolean;
    notes: string;
  }) => void;
}) {
  const [personInformed, setPersonInformed] = useState('');
  const [informedAt, setInformedAt] = useState(() => new Date().toISOString().slice(0, 16));
  const [repeatBackConfirmed, setRepeatBackConfirmed] = useState(false);
  const [notes, setNotes] = useState('');
  const [err, setErr] = useState('');

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateCriticalCallForm({ personInformed, informedAt, repeatBackConfirmed });
    if (!check.valid) return setErr(check.error ?? 'Complete all required fields.');
    setErr('');
    onSubmit({
      notificationId: notification.id,
      personInformed: personInformed.trim(),
      informedAt: new Date(informedAt).toISOString(),
      repeatBackConfirmed: true,
      notes: notes.trim(),
    });
  };

  return (
    <ModalShell
      danger
      title="Critical Result Callback Log"
      subtitle={`${notification.test_name_snapshot}: ${notification.value_summary} (Attempt #${notification.attempt_count})`}
      onClose={() => !busy && onClose()}
    >
      <form onSubmit={handleConfirm} className="space-y-4 text-xs">
        {err && <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 font-medium text-[#DC2626]">{err}</div>}
        <div className="flex items-start gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-3 text-[#DC2626]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Critical values continue repeating & escalating until acknowledged with repeat-back confirmation.</span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block font-semibold text-[#16132b]">Person Informed *</label>
            <input value={personInformed} onChange={(e) => setPersonInformed(e.target.value)} className={INPUT_CLS} placeholder="Dr. / Nurse full name" />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-[#16132b]">Time Informed *</label>
            <input type="datetime-local" value={informedAt} onChange={(e) => setInformedAt(e.target.value)} className={INPUT_CLS} />
          </div>
        </div>
        <label className="flex items-start gap-2 rounded-xl border border-[#FED7AA] bg-[#FFF7ED] p-3 text-[#16132b]">
          <input type="checkbox" checked={repeatBackConfirmed} onChange={(e) => setRepeatBackConfirmed(e.target.checked)} className="mt-0.5 accent-[#C2410C]" />
          <span>I confirm the informed person <strong>repeated the critical value and patient identity back</strong> accurately.</span>
        </label>
        <div>
          <label className="mb-1 block font-semibold text-[#16132b]">Callback Notes</label>
          <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className={INPUT_CLS} />
        </div>
        <div className="flex justify-end gap-2 border-t border-[#ebe7f5] pt-3">
          <button type="button" disabled={busy} onClick={onClose} className="rounded-xl border border-[#e0dbf0] bg-white px-4 py-2 font-semibold text-[#5d5878]">Cancel</button>
          <button type="submit" disabled={busy} className="rounded-xl bg-[#DC2626] px-4 py-2 font-semibold text-white hover:opacity-95 disabled:opacity-60">
            {busy ? 'Saving…' : 'Acknowledge Critical Call'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

/* ─── 5. Result Amendment Modal (preserves old version & range!) ────────── */
export function AmendResultModal({
  result,
  busy,
  onClose,
  onSubmit,
}: {
  result: LabResultRecord;
  busy: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    orderId: string;
    valueNumeric: number | null;
    valueText: string;
    comment: string;
    reason: string;
  }) => void;
}) {
  const [valueNumeric, setValueNumeric] = useState(result.value_numeric !== null ? String(result.value_numeric) : '');
  const [valueText, setValueText] = useState(result.value_text);
  const [comment, setComment] = useState(result.comment);
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = valueNumeric.trim() === '' ? null : Number(valueNumeric);
    const finalText = valueText.trim() || (numeric !== null && Number.isFinite(numeric) ? String(numeric) : '');
    const check = validateAmendmentForm({ currentStatus: result.status, valueText: finalText, reason });
    if (!check.valid) return setErr(check.error ?? 'Invalid amendment.');
    setErr('');
    onSubmit({
      orderId: result.lab_order_id,
      valueNumeric: numeric !== null && Number.isFinite(numeric) ? numeric : null,
      valueText: finalText,
      comment: comment.trim(),
      reason: reason.trim(),
    });
  };

  return (
    <ModalShell
      title={`Amend Signed Result (v${result.current_version} -> v${result.current_version + 1})`}
      subtitle={`${result.test_name_snapshot} · Previous version stays immutable; doctor and app receive a correction notice.`}
      onClose={() => !busy && onClose()}
    >
      <form onSubmit={handleSave} className="space-y-4 text-xs">
        {err && <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 font-medium text-[#DC2626]">{err}</div>}
        <div className="rounded-xl border border-[#FED7AA] bg-[#FFF7ED] p-3 text-[#C2410C]">
          Original v{result.current_version}: <strong>{result.value_text} {result.unit_snapshot}</strong> (range used: {formatEffectiveRefRange({ refLow: result.ref_low_snapshot, refHigh: result.ref_high_snapshot, refText: result.ref_text_snapshot, unit: result.unit_snapshot })})
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block font-semibold text-[#16132b]">Corrected Numeric Value</label>
            <input type="number" step="any" value={valueNumeric} onChange={(e) => { setValueNumeric(e.target.value); if (e.target.value) setValueText(e.target.value); }} className={INPUT_CLS} />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-[#16132b]">Corrected Text Value *</label>
            <input value={valueText} onChange={(e) => setValueText(e.target.value)} className={INPUT_CLS} />
          </div>
        </div>
        <div>
          <label className="mb-1 block font-semibold text-[#16132b]">Comment</label>
          <textarea rows={2} value={comment} onChange={(e) => setComment(e.target.value)} className={INPUT_CLS} />
        </div>
        <div>
          <label className="mb-1 block font-semibold text-[#16132b]">Amendment Reason * (min 5 chars)</label>
          <textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} className={INPUT_CLS} placeholder="e.g. Dilution error detected on repeat run…" />
        </div>
        <div className="flex justify-end gap-2 border-t border-[#ebe7f5] pt-3">
          <button type="button" disabled={busy} onClick={onClose} className="rounded-xl border border-[#e0dbf0] bg-white px-4 py-2 font-semibold text-[#5d5878]">Cancel</button>
          <button type="submit" disabled={busy} className="rounded-xl bg-[#C2410C] px-4 py-2 font-semibold text-white hover:opacity-95 disabled:opacity-60">
            {busy ? 'Saving…' : 'Create Amended Version'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

/* ─── 6. Printable Label & Signed Report Modal (live hospital branding!) ── */
export function PrintLabModal({
  mode,
  order,
  result,
  versions,
  hospitalName,
  logoUrl,
  brandColor,
  onPrinted,
  onClose,
}: {
  mode: 'label' | 'report';
  order: LabOrderM10;
  result?: LabResultRecord | null;
  versions?: ResultVersionRecord[];
  hospitalName: string;
  logoUrl?: string;
  brandColor?: string;
  onPrinted: () => void;
  onClose: () => void;
}) {
  const accent = /^#[0-9a-fA-F]{6}$/.test(brandColor ?? '') ? String(brandColor) : '#582BE8';
  const sortedVersions = [...(versions ?? [])].sort((a, b) => b.version_number - a.version_number);

  const openPrintWindow = () => {
    const win = window.open('', '_blank', 'width=720,height=640');
    if (!win) return;
    const bodyHtml =
      mode === 'label'
        ? `<div style="font-family:Inter,Arial,sans-serif;border:2px dashed #333;padding:18px;max-width:340px">
            <div style="font-weight:700;font-size:13px">${escapeHtml(hospitalName)}</div>
            <div style="font-family:monospace;font-size:20px;font-weight:800;margin:8px 0;color:${escapeHtml(accent)}">${escapeHtml(order.barcode)}</div>
            <div style="font-size:13px"><strong>${escapeHtml(order.patient?.full_name)}</strong> (${escapeHtml(order.patient?.mrn)})</div>
            <div style="font-size:12px;margin-top:4px">${escapeHtml(order.test_name)} · ${escapeHtml(order.specimen_type)}</div>
            <div style="font-size:11px;color:#555;margin-top:6px">Priority: ${escapeHtml(order.priority)} · Collected: ${escapeHtml(order.collected_at ? new Date(order.collected_at).toLocaleString() : 'Pending')}</div>
          </div>`
        : `<div style="font-family:Inter,Arial,sans-serif;padding:24px;color:#16132b">
            <div style="display:flex;align-items:center;gap:12px;border-bottom:2px solid ${escapeHtml(accent)};padding-bottom:12px">
              ${logoUrl ? `<img src="${escapeHtml(logoUrl)}" style="height:44px;width:44px;object-fit:contain" />` : ''}
              <div><h1 style="margin:0;font-size:18px">${escapeHtml(hospitalName)}</h1><div style="font-size:12px;color:#64748B">Signed Laboratory Report</div></div>
            </div>
            <p style="font-size:12px;margin-top:12px"><strong>Patient:</strong> ${escapeHtml(order.patient?.full_name)} (${escapeHtml(order.patient?.mrn)}) · ${escapeHtml(order.patient?.age_years)}y ${escapeHtml(order.patient?.sex)}</p>
            <p style="font-size:12px"><strong>Test:</strong> ${escapeHtml(result?.test_name_snapshot ?? order.test_name)} · <strong>Barcode:</strong> ${escapeHtml(order.barcode)}</p>
            <div style="margin:14px 0;padding:12px;border:1px solid #cbd5e1;border-radius:8px">
              <div style="font-size:16px;font-weight:700">${escapeHtml(result?.value_text ?? order.result_text ?? 'Pending')} ${escapeHtml(result?.unit_snapshot ?? '')}</div>
              <div style="font-size:12px;color:#475569;margin-top:4px">Reference range used: ${escapeHtml(result ? formatEffectiveRefRange({ refLow: result.ref_low_snapshot, refHigh: result.ref_high_snapshot, refText: result.ref_text_snapshot, unit: result.unit_snapshot }) : '—')}</div>
              <div style="font-size:12px;margin-top:4px">Flag: <strong>${escapeHtml((result?.flag ?? order.result_flag ?? 'normal').toUpperCase())}</strong> · Version: v${escapeHtml(result?.current_version ?? 1)}</div>
            </div>
            <p style="font-size:11px;color:#475569">Verified by: ${escapeHtml(result?.verified_by_name ?? order.verified_by_name ?? '—')} · ${escapeHtml(result?.verified_at ? new Date(result.verified_at).toLocaleString() : '')}</p>
            ${sortedVersions.length > 1 ? `<h3 style="font-size:12px;margin-top:16px">Amendment History</h3>${sortedVersions.map((v) => `<div style="font-size:11px;margin-top:4px">v${v.version_number} (${escapeHtml(v.action_kind)}): ${escapeHtml(v.value_text)} ${escapeHtml(v.unit_snapshot)} — ${escapeHtml(v.reason)} (${escapeHtml(v.verified_by_name)})</div>`).join('')}` : ''}
          </div>`;
    win.document.write(`<html><head><title>${escapeHtml(order.barcode)}</title></head><body>${bodyHtml}<script>window.print();</script></body></html>`);
    win.document.close();
    onPrinted();
  };

  return (
    <ModalShell
      title={mode === 'label' ? 'Sample Barcode Label' : 'Signed Laboratory Report'}
      subtitle={`${hospitalName} · ${order.barcode}`}
      maxWidth="max-w-xl"
      onClose={onClose}
    >
      <div className="space-y-4 text-xs">
        {mode === 'label' ? (
          <div className="rounded-xl border-2 border-dashed border-[#cbd5e1] bg-[#faf9fd] p-5 text-center">
            <p className="font-bold text-[#16132b]">{hospitalName}</p>
            <p className="mt-2 font-mono text-xl font-extrabold" style={{ color: accent }}>{order.barcode}</p>
            <p className="mt-2 font-semibold text-[#16132b]">{order.patient?.full_name} ({order.patient?.mrn})</p>
            <p className="text-[#6b6485]">{order.test_name} · {order.specimen_type} · {order.priority}</p>
          </div>
        ) : (
          <div className="space-y-3 rounded-xl border border-[#e5e0f4] p-4">
            <div className="flex items-center gap-3 border-b pb-3" style={{ borderColor: accent }}>
              {logoUrl && <img src={logoUrl} alt={hospitalName} className="h-9 w-9 rounded-lg object-contain" />}
              <div>
                <p className="font-bold text-[#16132b]">{hospitalName}</p>
                <p className="text-[11px] text-[#64748B]">Signed Lab Report · v{result?.current_version ?? 1}</p>
              </div>
            </div>
            <div className="grid gap-1 sm:grid-cols-2">
              <p><span className="text-[#64748B]">Patient:</span> <strong>{order.patient?.full_name}</strong> ({order.patient?.mrn})</p>
              <p><span className="text-[#64748B]">Test:</span> <strong>{result?.test_name_snapshot ?? order.test_name}</strong></p>
              <p><span className="text-[#64748B]">Method:</span> {result?.method || '—'}</p>
              <p><span className="text-[#64748B]">Verified by:</span> {result?.verified_by_name ?? order.verified_by_name ?? '—'}</p>
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-[#faf9fd] p-3">
              <p className="text-base font-bold text-[#16132b]">
                {result?.value_text ?? order.result_text ?? 'Pending'} {result?.unit_snapshot ?? ''}
              </p>
              <p className="mt-0.5 text-[#64748B]">
                Range used at time of testing:{' '}
                {result
                  ? formatEffectiveRefRange({
                      refLow: result.ref_low_snapshot,
                      refHigh: result.ref_high_snapshot,
                      refText: result.ref_text_snapshot,
                      unit: result.unit_snapshot,
                    })
                  : '—'}
              </p>
              {result && (
                <span
                  className="mt-2 inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-bold"
                  style={{
                    color: LAB_FLAG_META[result.flag].color,
                    backgroundColor: LAB_FLAG_META[result.flag].bg,
                    borderColor: LAB_FLAG_META[result.flag].border,
                  }}
                >
                  {LAB_FLAG_META[result.flag].label}
                </span>
              )}
              {result?.comment && <p className="mt-2 text-[#16132b]">Comment: {result.comment}</p>}
            </div>
            {sortedVersions.length > 0 && (
              <div className="border-t border-[#ebe7f5] pt-2">
                <p className="mb-1.5 font-semibold text-[#16132b]">Version History (Immutable)</p>
                <div className="space-y-1">
                  {sortedVersions.map((v) => (
                    <div key={v.id} className="flex flex-wrap justify-between gap-2 rounded-lg bg-[#f8f7fc] px-2.5 py-1.5 text-[11px]">
                      <span>
                        <strong>v{v.version_number}</strong> ({v.action_kind}): {v.value_text} {v.unit_snapshot}
                        {v.reason ? ` — ${v.reason}` : ''}
                      </span>
                      <span className="text-[#64748B]">{v.verified_by_name}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-xl border border-[#e0dbf0] bg-white px-4 py-2 font-semibold text-[#5d5878]">Close</button>
          <button type="button" onClick={openPrintWindow} className="inline-flex items-center gap-1.5 rounded-xl bg-[#582BE8] px-4 py-2 font-semibold text-white">
            <Printer className="h-3.5 w-3.5" /> Print
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

/* ─── 7. Test Catalogue Add/Edit Modal ───────────────────────────────────── */
export function TestCatalogueModal({
  initial,
  sections,
  busy,
  onClose,
  onSubmit,
}: {
  initial?: LabTestRecord | null;
  sections: string[];
  busy: boolean;
  onClose: () => void;
  onSubmit: (payload: Record<string, unknown>) => void;
}) {
  const [testCode, setTestCode] = useState(initial?.test_code ?? '');
  const [testName, setTestName] = useState(initial?.test_name ?? '');
  const [section, setSection] = useState(initial?.section ?? sections[0] ?? 'General Lab');
  const [sampleType, setSampleType] = useState(initial?.sample_type ?? 'Blood (EDTA)');
  const [unit, setUnit] = useState(initial?.unit ?? '');
  const [refLow, setRefLow] = useState(initial?.ref_low !== null && initial?.ref_low !== undefined ? String(initial.ref_low) : '');
  const [refHigh, setRefHigh] = useState(initial?.ref_high !== null && initial?.ref_high !== undefined ? String(initial.ref_high) : '');
  const [refText, setRefText] = useState(initial?.ref_text ?? '');
  const [criticalLow, setCriticalLow] = useState(initial?.critical_low !== null && initial?.critical_low !== undefined ? String(initial.critical_low) : '');
  const [criticalHigh, setCriticalHigh] = useState(initial?.critical_high !== null && initial?.critical_high !== undefined ? String(initial.critical_high) : '');
  const [targetTurnaroundMin, setTargetTurnaroundMin] = useState(String(initial?.target_turnaround_min ?? 60));
  const [serviceCode, setServiceCode] = useState(initial?.service_code ?? '');
  const [isSensitive, setIsSensitive] = useState(Boolean(initial?.is_sensitive));
  const [err, setErr] = useState('');

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!testCode.trim() || !testName.trim()) return setErr('Test code and name are required.');
    setErr('');
    onSubmit({
      testId: initial?.id,
      testCode: testCode.trim().toUpperCase(),
      testName: testName.trim(),
      section,
      sampleType: sampleType.trim() || 'Blood',
      unit: unit.trim(),
      refLow: refLow.trim() === '' ? null : Number(refLow),
      refHigh: refHigh.trim() === '' ? null : Number(refHigh),
      refText: refText.trim(),
      criticalLow: criticalLow.trim() === '' ? null : Number(criticalLow),
      criticalHigh: criticalHigh.trim() === '' ? null : Number(criticalHigh),
      targetTurnaroundMin: Number(targetTurnaroundMin) || 60,
      serviceCode: (serviceCode.trim() || testCode.trim()).toUpperCase(),
      isSensitive,
    });
  };

  return (
    <ModalShell
      title={initial ? `Edit Lab Test: ${initial.test_code}` : 'Add Lab Test to Catalogue'}
      subtitle="Approved reference ranges apply to future results only; old results keep their snapshot range. Prices resolve via Hospital Settings service tariffs."
      maxWidth="max-w-xl"
      onClose={() => !busy && onClose()}
    >
      <form onSubmit={handleSave} className="space-y-3 text-xs">
        {err && <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 font-medium text-[#DC2626]">{err}</div>}
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block font-semibold text-[#16132b]">Test Code *</label>
            <input value={testCode} onChange={(e) => setTestCode(e.target.value)} className={INPUT_CLS} placeholder="CBC" />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-[#16132b]">Test Name *</label>
            <input value={testName} onChange={(e) => setTestName(e.target.value)} className={INPUT_CLS} placeholder="Complete Blood Count" />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-[#16132b]">Section</label>
            <input value={section} onChange={(e) => setSection(e.target.value)} list="lab-sections-list" className={INPUT_CLS} />
            <datalist id="lab-sections-list">
              {sections.map((s) => <option key={s} value={s} />)}
            </datalist>
          </div>
          <div>
            <label className="mb-1 block font-semibold text-[#16132b]">Sample Type</label>
            <input value={sampleType} onChange={(e) => setSampleType(e.target.value)} className={INPUT_CLS} />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-[#16132b]">Unit</label>
            <input value={unit} onChange={(e) => setUnit(e.target.value)} className={INPUT_CLS} placeholder="g/dL, mmol/L" />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-[#16132b]">Billing Service Code</label>
            <input value={serviceCode} onChange={(e) => setServiceCode(e.target.value)} className={INPUT_CLS} placeholder="Links to service_prices" />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-[#16132b]">Ref Low</label>
            <input type="number" step="any" value={refLow} onChange={(e) => setRefLow(e.target.value)} className={INPUT_CLS} />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-[#16132b]">Ref High</label>
            <input type="number" step="any" value={refHigh} onChange={(e) => setRefHigh(e.target.value)} className={INPUT_CLS} />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-[#16132b]">Critical Low</label>
            <input type="number" step="any" value={criticalLow} onChange={(e) => setCriticalLow(e.target.value)} className={INPUT_CLS} />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-[#16132b]">Critical High</label>
            <input type="number" step="any" value={criticalHigh} onChange={(e) => setCriticalHigh(e.target.value)} className={INPUT_CLS} />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-[#16132b]">Target Turnaround (min)</label>
            <input type="number" min={5} value={targetTurnaroundMin} onChange={(e) => setTargetTurnaroundMin(e.target.value)} className={INPUT_CLS} />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-[#16132b]">Text Reference Range</label>
            <input value={refText} onChange={(e) => setRefText(e.target.value)} className={INPUT_CLS} placeholder="e.g. Negative / Non-reactive" />
          </div>
        </div>
        <label className="flex items-center gap-2 rounded-xl border border-[#FED7AA] bg-[#FFF7ED] p-3 text-[#16132b]">
          <input type="checkbox" checked={isSensitive} onChange={(e) => setIsSensitive(e.target.checked)} className="accent-[#C2410C]" />
          Sensitive result (requires hospital counselling rule before patient app displays value)
        </label>
        <div className="flex justify-end gap-2 border-t border-[#ebe7f5] pt-3">
          <button type="button" disabled={busy} onClick={onClose} className="rounded-xl border border-[#e0dbf0] bg-white px-4 py-2 font-semibold text-[#5d5878]">Cancel</button>
          <button type="submit" disabled={busy} className="inline-flex items-center gap-1.5 rounded-xl bg-[#582BE8] px-4 py-2 font-semibold text-white disabled:opacity-60">
            <FlaskConical className="h-3.5 w-3.5" /> {busy ? 'Saving…' : 'Approve & Save Test'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

/* ─── 8. QC Check & Reagent Batch Modals ─────────────────────────────────── */
export function RecordQcModal({
  sections,
  busy,
  onClose,
  onSubmit,
}: {
  sections: string[];
  busy: boolean;
  onClose: () => void;
  onSubmit: (payload: Record<string, unknown>) => void;
}) {
  const [clientRequestId] = useState(() => `qc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  const [section, setSection] = useState(sections[0] ?? 'General Lab');
  const [controlMaterial, setControlMaterial] = useState('');
  const [controlLevel, setControlLevel] = useState<'low' | 'normal' | 'high'>('normal');
  const [expectedMin, setExpectedMin] = useState('');
  const [expectedMax, setExpectedMax] = useState('');
  const [measuredValue, setMeasuredValue] = useState('');
  const [unit, setUnit] = useState('');
  const [outcome, setOutcome] = useState<'pass' | 'warn' | 'fail'>('pass');
  const [correctiveAction, setCorrectiveAction] = useState('');
  const [err, setErr] = useState('');

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!controlMaterial.trim()) return setErr('Enter the control material name.');
    if (outcome === 'fail' && correctiveAction.trim().length < 3) return setErr('Record corrective action for failed QC.');
    setErr('');
    onSubmit({
      section,
      controlMaterial: controlMaterial.trim(),
      controlLevel,
      expectedMin: expectedMin === '' ? null : Number(expectedMin),
      expectedMax: expectedMax === '' ? null : Number(expectedMax),
      measuredValue: measuredValue === '' ? null : Number(measuredValue),
      unit: unit.trim(),
      outcome,
      correctiveAction: correctiveAction.trim(),
      clientRequestId,
    });
  };

  return (
    <ModalShell title="Record Quality Control Check" onClose={() => !busy && onClose()}>
      <form onSubmit={submit} className="space-y-3 text-xs">
        {err && <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 font-medium text-[#DC2626]">{err}</div>}
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="mb-1 block font-semibold">Section</label><input value={section} onChange={(e) => setSection(e.target.value)} className={INPUT_CLS} /></div>
          <div><label className="mb-1 block font-semibold">Control Material *</label><input value={controlMaterial} onChange={(e) => setControlMaterial(e.target.value)} className={INPUT_CLS} placeholder="e.g. Tri-Level Hematology QC" /></div>
          <div>
            <label className="mb-1 block font-semibold">Level</label>
            <select value={controlLevel} onChange={(e) => setControlLevel(e.target.value as 'low' | 'normal' | 'high')} className={INPUT_CLS}>
              <option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block font-semibold">Outcome</label>
            <select value={outcome} onChange={(e) => setOutcome(e.target.value as 'pass' | 'warn' | 'fail')} className={INPUT_CLS}>
              <option value="pass">Pass</option><option value="warn">Warning</option><option value="fail">Fail</option>
            </select>
          </div>
          <div><label className="mb-1 block font-semibold">Expected Min</label><input type="number" step="any" value={expectedMin} onChange={(e) => setExpectedMin(e.target.value)} className={INPUT_CLS} /></div>
          <div><label className="mb-1 block font-semibold">Expected Max</label><input type="number" step="any" value={expectedMax} onChange={(e) => setExpectedMax(e.target.value)} className={INPUT_CLS} /></div>
          <div><label className="mb-1 block font-semibold">Measured Value</label><input type="number" step="any" value={measuredValue} onChange={(e) => setMeasuredValue(e.target.value)} className={INPUT_CLS} /></div>
          <div><label className="mb-1 block font-semibold">Unit</label><input value={unit} onChange={(e) => setUnit(e.target.value)} className={INPUT_CLS} /></div>
        </div>
        <div><label className="mb-1 block font-semibold">Corrective Action</label><textarea rows={2} value={correctiveAction} onChange={(e) => setCorrectiveAction(e.target.value)} className={INPUT_CLS} /></div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" disabled={busy} onClick={onClose} className="rounded-xl border border-[#e0dbf0] bg-white px-4 py-2 font-semibold text-[#5d5878]">Cancel</button>
          <button type="submit" disabled={busy} className="rounded-xl bg-[#582BE8] px-4 py-2 font-semibold text-white disabled:opacity-60">{busy ? 'Saving…' : 'Record Check'}</button>
        </div>
      </form>
    </ModalShell>
  );
}

export function ReceiveReagentModal({
  sections,
  busy,
  onClose,
  onSubmit,
}: {
  sections: string[];
  busy: boolean;
  onClose: () => void;
  onSubmit: (payload: Record<string, unknown>) => void;
}) {
  const [clientRequestId] = useState(() => `rgt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  const [reagentName, setReagentName] = useState('');
  const [section, setSection] = useState(sections[0] ?? 'General Lab');
  const [lotNumber, setLotNumber] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unit, setUnit] = useState('kit');
  const [reorderLevel, setReorderLevel] = useState('2');
  const [supplierName, setSupplierName] = useState('');
  const [err, setErr] = useState('');

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reagentName.trim() || !lotNumber.trim() || !expiryDate) return setErr('Reagent name, lot number, and expiry date are required.');
    setErr('');
    onSubmit({
      reagentName: reagentName.trim(),
      section,
      lotNumber: lotNumber.trim(),
      expiryDate,
      quantity: Number(quantity) || 0,
      unit: unit.trim() || 'kit',
      reorderLevel: Number(reorderLevel) || 0,
      supplierName: supplierName.trim(),
      clientRequestId,
    });
  };

  return (
    <ModalShell title="Receive Reagent Batch" onClose={() => !busy && onClose()}>
      <form onSubmit={submit} className="space-y-3 text-xs">
        {err && <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 font-medium text-[#DC2626]">{err}</div>}
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="mb-1 block font-semibold">Reagent Name *</label><input value={reagentName} onChange={(e) => setReagentName(e.target.value)} className={INPUT_CLS} /></div>
          <div><label className="mb-1 block font-semibold">Section</label><input value={section} onChange={(e) => setSection(e.target.value)} className={INPUT_CLS} /></div>
          <div><label className="mb-1 block font-semibold">Lot Number *</label><input value={lotNumber} onChange={(e) => setLotNumber(e.target.value)} className={INPUT_CLS} /></div>
          <div><label className="mb-1 block font-semibold">Expiry Date *</label><input type="date" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} className={INPUT_CLS} /></div>
          <div><label className="mb-1 block font-semibold">Quantity</label><input type="number" min={0} step="any" value={quantity} onChange={(e) => setQuantity(e.target.value)} className={INPUT_CLS} /></div>
          <div><label className="mb-1 block font-semibold">Unit</label><input value={unit} onChange={(e) => setUnit(e.target.value)} className={INPUT_CLS} /></div>
          <div><label className="mb-1 block font-semibold">Reorder Level</label><input type="number" min={0} value={reorderLevel} onChange={(e) => setReorderLevel(e.target.value)} className={INPUT_CLS} /></div>
          <div><label className="mb-1 block font-semibold">Supplier</label><input value={supplierName} onChange={(e) => setSupplierName(e.target.value)} className={INPUT_CLS} /></div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" disabled={busy} onClick={onClose} className="rounded-xl border border-[#e0dbf0] bg-white px-4 py-2 font-semibold text-[#5d5878]">Cancel</button>
          <button type="submit" disabled={busy} className="rounded-xl bg-[#582BE8] px-4 py-2 font-semibold text-white disabled:opacity-60">{busy ? 'Saving…' : 'Receive Batch'}</button>
        </div>
      </form>
    </ModalShell>
  );
}

/* ─── 9. Simple Branded Confirm Modal (in-app, no native browser dialogs) ─── */
export function LabConfirmModal({
  title,
  message,
  confirmLabel,
  danger,
  busy,
  onCancel,
  onConfirm,
}: {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <ModalShell title={title} danger={danger} maxWidth="max-w-md" onClose={() => !busy && onCancel()}>
      <p className="text-xs leading-relaxed text-[#5d5878]">{message}</p>
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" disabled={busy} onClick={onCancel} className="rounded-xl border border-[#e0dbf0] bg-white px-4 py-2 text-xs font-semibold text-[#5d5878]">Cancel</button>
        <button
          type="button"
          disabled={busy}
          onClick={onConfirm}
          className={`rounded-xl px-4 py-2 text-xs font-semibold text-white disabled:opacity-60 ${danger ? 'bg-[#DC2626]' : 'bg-[#582BE8]'}`}
        >
          {busy ? 'Processing…' : confirmLabel}
        </button>
      </div>
    </ModalShell>
  );
}
