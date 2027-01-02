import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Lock, ShieldAlert } from 'lucide-react';
import { VISIT_STATUS_META, type VisitDetailPayload } from './types';
import { fetchVisitDetail } from './visitsApi';

/**
 * Permission-aware single-visit viewer (/hms/visit/:id).
 * Enforces strict server-side access & assignment checks via `get_visit_detail`.
 * ZERO role-name checks!
 */
export default function VisitDetailPage({
  hospitalId,
  visitId,
  brandColor,
  onBack,
}: {
  hospitalId: string;
  visitId: string;
  brandColor?: string;
  onBack: () => void;
}) {
  const accent = /^#[0-9a-fA-F]{6}$/.test(brandColor ?? '') ? String(brandColor) : '#582BE8';
  const [data, setData] = useState<VisitDetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchVisitDetail(hospitalId, visitId);
      setData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Access denied or visit unavailable.');
    } finally {
      setLoading(false);
    }
  }, [hospitalId, visitId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <div className="space-y-3">
        <div className="h-10 w-32 animate-pulse rounded bg-[#E2E8F0]" />
        <div className="h-44 animate-pulse rounded-[12px] bg-[#E2E8F0]" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-lg space-y-4 rounded-[12px] border border-[#FECACA] bg-[#FEF2F2] p-6 text-center">
        <ShieldAlert className="mx-auto h-10 w-10 text-[#DC2626]" />
        <h2 className="text-lg font-bold text-[#1E293B]">No access</h2>
        <p className="text-sm text-[#DC2626]">{error || 'You do not have permission to open this visit.'}</p>
        <p className="text-xs text-[#64748B]">This blocked attempt has been logged in the hospital audit log.</p>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex h-10 items-center gap-1.5 rounded-[8px] border border-[#E2E8F0] bg-white px-4 text-sm font-semibold text-[#1E293B]"
        >
          <ArrowLeft className="h-4 w-4" /> Back
        </button>
      </div>
    );
  }

  const v = data.visit;
  const meta = VISIT_STATUS_META[v.status] ?? {
    label: v.status.replace(/_/g, ' '),
    color: '#475569',
    bg: '#F1F5F9',
    border: '#CBD5E1',
  };

  return (
    <div className="space-y-5" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex h-10 items-center gap-1.5 rounded-[8px] border border-[#E2E8F0] bg-white px-3 text-sm font-medium text-[#1E293B]"
        >
          <ArrowLeft className="h-4 w-4" /> Back to queue
        </button>
        <span
          className="inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold"
          style={{ color: meta.color, backgroundColor: meta.bg, borderColor: meta.border }}
        >
          {data.clinicalLocked ? v.plain_location || meta.label : meta.label}
        </span>
      </div>

      <div className="rounded-[12px] border border-[#E2E8F0] bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-mono text-xs text-[#64748B]">{v.visit_number}</p>
            <h1 className="text-xl font-bold text-[#1E293B]">{String(data.patient?.full_name ?? 'Patient')}</h1>
            <p className="text-sm text-[#64748B]">
              MRN: {String(data.patient?.mrn ?? '—')} · Department: {v.department_name || 'Pending triage'}
            </p>
          </div>
          {v.locked && (
            <span className="inline-flex items-center gap-1 rounded-full border border-[#BBF7D0] bg-[#F0FDF4] px-3 py-1 text-xs font-semibold text-[#15803D]">
              <Lock className="h-3.5 w-3.5" /> Signed &amp; locked
            </span>
          )}
        </div>
      </div>

      {data.clinicalLocked ? (
        <div className="rounded-[12px] border border-[#E2E8F0] bg-[#F8F9FD] p-5 text-sm text-[#475569]">
          <p className="font-semibold text-[#1E293B]">Location: {v.plain_location || meta.label}</p>
          <p className="mt-1 text-xs text-[#64748B]">Clinical notes, vitals, and diagnoses are restricted to permitted clinical roles.</p>
          {data.invoices.length > 0 && (
            <div className="mt-4 space-y-2">
              <h3 className="text-xs font-semibold uppercase text-[#64748B]">Invoices</h3>
              {data.invoices.map((inv) => (
                <div key={inv.id} className="flex items-center justify-between rounded-[8px] border border-[#E2E8F0] bg-white px-4 py-2 text-xs">
                  <span>{inv.invoice_number} · {inv.service_name}</span>
                  <span className="font-bold">{Number(inv.patient_payable_etb ?? inv.amount_etb)} ETB ({inv.status})</span>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-3 rounded-[12px] border border-[#E2E8F0] bg-white p-5">
            <h2 className="text-base font-semibold" style={{ color: accent }}>Vitals &amp; Diagnoses</h2>
            {data.vitals[0] ? (
              <p className="text-xs text-[#475569]">
                Temp {String(data.vitals[0].temp_c ?? '—')}°C · BP {String(data.vitals[0].bp_systolic ?? '—')}/{String(data.vitals[0].bp_diastolic ?? '—')} · Pulse {String(data.vitals[0].pulse_bpm ?? '—')} · SpO2 {String(data.vitals[0].spo2_pct ?? '—')}% · BMI {String(data.vitals[0].bmi ?? '—')}
              </p>
            ) : (
              <p className="text-xs text-[#64748B]">No vitals recorded yet.</p>
            )}
            <div className="space-y-1.5 pt-2">
              {(data.diagnoses ?? []).map((dx) => (
                <div key={dx.id} className="flex items-center justify-between rounded border border-[#E2E8F0] px-3 py-2 text-xs">
                  <span><strong>{dx.diagnosis_name}</strong>{dx.icd_code ? ` (${dx.icd_code})` : ''}</span>
                  <span className="capitalize text-[#582BE8]">{dx.certainty}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-3 rounded-[12px] border border-[#E2E8F0] bg-white p-5">
            <h2 className="text-base font-semibold text-[#1E293B]">Signed Notes &amp; Timeline</h2>
            {(data.signedNotes ?? []).length === 0 ? (
              <p className="text-xs text-[#64748B]">No signed consultation note yet.</p>
            ) : (
              data.signedNotes!.map((n) => (
                <div key={n.id} className="rounded border border-[#BBF7D0] bg-[#F0FDF4] p-3 text-xs space-y-1">
                  <p className="font-semibold text-[#15803D]">Signed by {n.author_name}</p>
                  {n.assessment_text && <p><strong>Assessment:</strong> {n.assessment_text}</p>}
                  {n.plan_text && <p><strong>Plan:</strong> {n.plan_text}</p>}
                </div>
              ))
            )}
            <div className="space-y-1 border-t border-[#E2E8F0] pt-2 text-[11px] text-[#64748B]">
              {data.events.map((ev) => (
                <p key={ev.id}>{new Date(ev.created_at).toLocaleTimeString()} · <strong>{ev.event_type}</strong> — {ev.notes}</p>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
