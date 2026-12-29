import { useEffect, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { ensureStarterData, fetchAlertLimits, saveAlertLimits } from './clinicalApi';
import { FeedbackBanner } from './ClinicalUi';
import type { ClinicalActor, HospitalAlertLimits } from './types';

export default function AlertLimitsCard({ actor }: { actor: ClinicalActor }) {
  const [limits, setLimits] = useState<Omit<HospitalAlertLimits, 'hospital_id' | 'updated_by_name' | 'updated_at'>>({
    temp_low: 35.5,
    temp_high: 38.0,
    bp_sys_low: 90,
    bp_sys_high: 140,
    bp_dia_low: 60,
    bp_dia_high: 90,
    pulse_low: 55,
    pulse_high: 105,
    rr_low: 12,
    rr_high: 22,
    spo2_low: 94,
    pain_high: 7,
  });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; msg: string } | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        await ensureStarterData(actor.hospitalId, actor.branchId);
        const row = await fetchAlertLimits(actor.hospitalId);
        if (row) {
          setLimits({
            temp_low: Number(row.temp_low),
            temp_high: Number(row.temp_high),
            bp_sys_low: Number(row.bp_sys_low),
            bp_sys_high: Number(row.bp_sys_high),
            bp_dia_low: Number(row.bp_dia_low),
            bp_dia_high: Number(row.bp_dia_high),
            pulse_low: Number(row.pulse_low),
            pulse_high: Number(row.pulse_high),
            rr_low: Number(row.rr_low),
            rr_high: Number(row.rr_high),
            spo2_low: Number(row.spo2_low),
            pain_high: Number(row.pain_high),
          });
        }
      } catch (e) {
        setFeedback({ kind: 'error', msg: e instanceof Error ? e.message : 'Run nurse backend migration to configure alert limits.' });
      } finally {
        setLoading(false);
      }
    })();
  }, [actor.hospitalId, actor.branchId]);

  const field = (key: keyof typeof limits, label: string, step = '1') => (
    <div key={key}>
      <label className="mb-1 block text-[11px] font-medium text-[#5d5878]">{label}</label>
      <input
        type="number"
        step={step}
        value={limits[key]}
        onChange={(e) => setLimits({ ...limits, [key]: Number(e.target.value) })}
        className="w-full rounded-xl border border-[#ddd5fa] bg-white px-3 py-2 text-xs outline-none focus:border-[#582BE8]"
      />
    </div>
  );

  return (
    <section className="rounded-2xl border border-[#e7e3f3] bg-white p-5 shadow-sm lg:col-span-2">
      <div className="mb-3 flex items-center gap-2">
        <SlidersHorizontal className="h-4 w-4 text-[#582BE8]" />
        <div>
          <h3 className="text-sm font-semibold text-[#16132b]">Clinical Vital Alert Limits</h3>
          <p className="text-xs text-[#6b6485]">
            Used live by Triage and Vitals to flag abnormal readings for this hospital (never fixed in code).
          </p>
        </div>
      </div>

      {feedback && <div className="mb-3"><FeedbackBanner kind={feedback.kind} message={feedback.msg} onClose={() => setFeedback(null)} /></div>}

      {loading ? (
        <p className="text-xs text-[#6b6485]">Loading limits…</p>
      ) : (
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              await saveAlertLimits(actor, limits);
              setFeedback({ kind: 'success', msg: 'Hospital vital alert limits saved.' });
            } catch (err) {
              setFeedback({ kind: 'error', msg: err instanceof Error ? err.message : 'Failed to save limits.' });
            } finally {
              setBusy(false);
            }
          }}
        >
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {field('temp_low', 'Temp Min (°C)', '0.1')}
            {field('temp_high', 'Temp Max (°C)', '0.1')}
            {field('bp_sys_low', 'BP Sys Min')}
            {field('bp_sys_high', 'BP Sys Max')}
            {field('bp_dia_low', 'BP Dia Min')}
            {field('bp_dia_high', 'BP Dia Max')}
            {field('pulse_low', 'Pulse Min')}
            {field('pulse_high', 'Pulse Max')}
            {field('rr_low', 'Resp Rate Min')}
            {field('rr_high', 'Resp Rate Max')}
            {field('spo2_low', 'SpO₂ Min (%)')}
            {field('pain_high', 'Pain Alert (≥)')}
          </div>
          <button type="submit" disabled={busy} className="rounded-xl bg-[#582BE8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4620C4] disabled:opacity-60">
            {busy ? 'Saving…' : 'Save Alert Limits'}
          </button>
        </form>
      )}
    </section>
  );
}
