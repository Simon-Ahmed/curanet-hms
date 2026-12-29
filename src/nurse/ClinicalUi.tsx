import { AlertTriangle, CheckCircle2, Lock, Printer, ShieldAlert, X } from 'lucide-react';
import { ENTERPRISE_NURSE_MODULES, type ClinicalPatient, type LabOrderRecord, type PatientAllergy } from './types';

export function FeedbackBanner({
  kind,
  message,
  onClose,
}: {
  kind: 'success' | 'error';
  message: string;
  onClose: () => void;
}) {
  const ok = kind === 'success';
  return (
    <div
      className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-medium ${
        ok ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-700'
      }`}
    >
      <div className="flex items-start gap-2">
        {ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />}
        <span>{message}</span>
      </div>
      <button type="button" onClick={onClose} className="rounded p-0.5 hover:bg-black/5">
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

export function ConfirmDialog({
  title,
  message,
  confirmLabel = 'Confirm',
  danger = false,
  busy = false,
  onCancel,
  onConfirm,
}: {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#16132b]/55 p-4 backdrop-blur-[2px]"
      onClick={() => !busy && onCancel()}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-md rounded-2xl border border-[#e0dbf0] bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="text-base font-bold text-[#16132b]">{title}</h3>
        <p className="mt-2 text-xs leading-relaxed text-[#5d5878]">{message}</p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="rounded-xl border border-[#e0dbf0] bg-white px-4 py-2 text-xs font-semibold text-[#5d5878] hover:bg-[#faf9fd]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`rounded-xl px-4 py-2 text-xs font-semibold text-white disabled:opacity-60 ${
              danger ? 'bg-red-600 hover:bg-red-700' : 'bg-[#582BE8] hover:bg-[#4620C4]'
            }`}
          >
            {busy ? 'Saving…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function PatientHeaderCard({
  patient,
  allergies,
  onBack,
}: {
  patient: ClinicalPatient;
  allergies: PatientAllergy[];
  onBack?: () => void;
}) {
  const activeAllergies = allergies.filter((a) => a.status === 'active');
  return (
    <div className="sticky top-[57px] z-[5] overflow-hidden rounded-2xl border border-[#ddd5fa] bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r from-[#19113d] via-[#2b1a6e] to-[#582BE8] px-5 py-4 text-white">
        <div className="flex flex-wrap items-center gap-3">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="rounded-lg border border-white/25 bg-white/10 px-2.5 py-1 text-xs font-medium text-white hover:bg-white/20"
            >
              ← Back
            </button>
          )}
          <div>
            <h2 className="text-lg font-bold leading-tight">{patient.full_name}</h2>
            <p className="mt-0.5 text-xs text-white/85">
              <span className="font-mono font-semibold text-[#ddd6fe]">{patient.mrn}</span>
              {' · '}
              {patient.age_years} yrs · {patient.sex}
              {' · '}
              {patient.department}
            </p>
          </div>
        </div>
        <span
          className={`rounded-full px-3 py-1 text-[11px] font-semibold uppercase tracking-wide ${
            patient.status === 'admitted'
              ? 'bg-emerald-400/20 text-emerald-100 ring-1 ring-emerald-300/40'
              : patient.status === 'discharged'
                ? 'bg-slate-400/25 text-white'
                : 'bg-white/15 text-white'
          }`}
        >
          {patient.status}
        </span>
      </div>

      {/* Always-visible Allergies Strip */}
      <div
        className={`flex flex-wrap items-center gap-2 px-5 py-2.5 text-xs ${
          activeAllergies.length > 0 ? 'bg-red-50 text-red-900' : 'bg-[#faf9fd] text-[#5d5878]'
        }`}
      >
        <ShieldAlert className={`h-4 w-4 shrink-0 ${activeAllergies.length > 0 ? 'text-red-600' : 'text-[#8c86a8]'}`} />
        <span className="font-semibold">Allergies:</span>
        {activeAllergies.length === 0 ? (
          <span>No known allergies recorded</span>
        ) : (
          activeAllergies.map((a) => (
            <span
              key={a.id}
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                a.severity === 'life_threatening' || a.severity === 'severe'
                  ? 'border-red-400 bg-red-600 text-white'
                  : 'border-amber-300 bg-amber-100 text-amber-900'
              }`}
            >
              ⚠ {a.substance} ({a.severity.replace('_', ' ')}) — {a.reaction}
            </span>
          ))
        )}
      </div>
    </div>
  );
}

export function BarcodeLabelModal({
  order,
  patient,
  onClose,
}: {
  order: LabOrderRecord;
  patient: ClinicalPatient;
  onClose: () => void;
}) {
  // Deterministic crisp SVG barcode bars derived from barcode string
  const bars: number[] = [];
  for (let i = 0; i < order.barcode.length; i++) {
    const code = order.barcode.charCodeAt(i);
    bars.push(1 + (code % 3), 1, 1 + ((code >> 2) % 2), 1);
  }
  let x = 8;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#16132b]/55 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-2xl border border-[#e0dbf0] bg-white p-6 text-center shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#582BE8]">
          Sample Barcode Label
        </p>
        <div className="mt-3 rounded-xl border-2 border-dashed border-[#16132b] bg-white p-4">
          <p className="text-sm font-bold text-[#16132b]">{patient.full_name}</p>
          <p className="font-mono text-xs text-[#4b4663]">{patient.mrn} · {patient.age_years}y {patient.sex[0]}</p>
          <svg viewBox={`0 0 ${Math.max(200, bars.reduce((s, w) => s + w * 2, 16))} 56`} className="mx-auto my-3 h-14 w-full max-w-[240px]">
            {bars.map((w, idx) => {
              const rx = x;
              x += w * 2;
              return idx % 2 === 0 ? <rect key={idx} x={rx} y={4} width={w * 2} height={48} fill="#16132b" /> : null;
            })}
          </svg>
          <p className="font-mono text-xs font-bold tracking-widest text-[#16132b]">{order.barcode}</p>
          <p className="mt-1 text-[11px] font-medium text-[#4b4663]">
            {order.test_name} · {order.specimen_type}
          </p>
          <p className="mt-0.5 text-[10px] text-[#7c7696]">Priority: {order.priority}</p>
        </div>
        <div className="mt-4 flex justify-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#582BE8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4620C4]"
          >
            <Printer className="h-3.5 w-3.5" /> Print Label
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#e0dbf0] bg-white px-4 py-2 text-xs font-semibold text-[#5d5878]"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

export function EnterpriseComingSoonPanel({ singleModuleId }: { singleModuleId?: string }) {
  const list = singleModuleId
    ? ENTERPRISE_NURSE_MODULES.filter((m) => m.id === singleModuleId)
    : ENTERPRISE_NURSE_MODULES;

  return (
    <div className="rounded-2xl border border-[#e7e3f3] bg-white p-5 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[#16132b]">
            {singleModuleId && list[0] ? `${list[0].name} — Coming soon` : 'Enterprise Specialty Modules (Coming soon)'}
          </h3>
          <p className="text-xs text-[#6b6485]">
            Planned for Enterprise tier once Starter and Professional nurse workflows are live.
          </p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-[#ddd5fa] bg-[#f4f1fd] px-3 py-1 text-[11px] font-semibold text-[#4620c4]">
          <Lock className="h-3 w-3" /> Coming soon
        </span>
      </div>
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((m) => (
          <div key={m.id} className="rounded-xl border border-dashed border-[#d9d2f2] bg-[#faf9fd] p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#16132b]">{m.name}</p>
              <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-medium text-slate-700">
                Coming soon
              </span>
            </div>
            <p className="mt-1 text-[11px] text-[#6b6485]">{m.summary}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
