import { useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { callSettingsAdmin } from '../settings/settingsApi';
import { FIELD_BASE, SaveActionButton } from '../settings/SettingsUi';

export default function VisitFlowSettingsCard({
  hospitalId,
  expectedVersion,
  onSaved,
}: {
  hospitalId: string;
  expectedVersion?: number;
  onSaved?: () => void;
}) {
  const [timing, setTiming] = useState<'pay_before_service' | 'pay_after_service' | 'pay_at_exit'>('pay_before_service');
  const [validityDays, setValidityDays] = useState('90');
  const [emergencyBypass, setEmergencyBypass] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    void supabase
      .from('hospital_settings')
      .select('payment_timing, card_validity_days, allow_emergency_bypass')
      .eq('hospital_id', hospitalId)
      .maybeSingle()
      .then(({ data }) => {
        if (!active || !data) return;
        const t = String(data.payment_timing ?? 'pay_before_service');
        if (t === 'pay_before_service' || t === 'pay_after_service' || t === 'pay_at_exit') {
          setTiming(t);
        }
        if (data.card_validity_days != null) setValidityDays(String(data.card_validity_days));
        if (data.allow_emergency_bypass != null) setEmergencyBypass(Boolean(data.allow_emergency_bypass));
      });
    return () => { active = false; };
  }, [hospitalId]);

  const handleSave = async () => {
    const days = Number(validityDays);
    if (!Number.isFinite(days) || days < 0 || days > 3650) {
      setMsg({ kind: 'err', text: 'Card validity must be between 0 (never expires) and 3650 days.' });
      return;
    }
    setSaving(true);
    setMsg(null);
    try {
      await callSettingsAdmin({
        action: 'update_visit_flow_settings',
        hospitalId,
        expectedVersion,
        paymentTiming: timing,
        cardValidityDays: Math.round(days),
        allowEmergencyBypass: emergencyBypass,
        reason: 'Updated Outpatient Visit Flow payment timing & card validity',
      });
      setMsg({ kind: 'ok', text: 'Visit flow rules saved. Applies immediately to new visits.' });
      onSaved?.();
    } catch (e) {
      setMsg({ kind: 'err', text: e instanceof Error ? e.message : 'Could not save visit flow rules.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 rounded-[12px] border border-[#E2E8F0] bg-white p-6">
      <div>
        <h2 className="text-base font-bold text-[#1E293B]">Outpatient Visit Flow &amp; Card Validity</h2>
        <p className="mt-0.5 text-xs text-[#64748B]">
          Controls when payment happens across Card, Consultation, Diagnostic Batches, and Pharmacy. Uses live tariffs: <code className="font-mono">CARD_NEW</code>, <code className="font-mono">CARD_RENEWAL</code>, <code className="font-mono">OPD_CONSULT</code>, <code className="font-mono">LAB_TEST</code>, <code className="font-mono">IMG_TEST</code>.
        </p>
      </div>

      {msg && (
        <div className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${msg.kind === 'ok' ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]' : 'border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]'}`}>
          {msg.kind === 'ok' && <CheckCircle2 className="h-3.5 w-3.5" />}
          <span>{msg.text}</span>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <label className="mb-1 block text-xs font-semibold text-[#1E293B]">Default payment timing</label>
          <select value={timing} onChange={(e) => setTiming(e.target.value as typeof timing)} className={FIELD_BASE}>
            <option value="pay_before_service">Pay before service (Cashier first)</option>
            <option value="pay_after_service">Pay after service</option>
            <option value="pay_at_exit">Pay at exit</option>
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-[#1E293B]">Card validity (days, 0 = never expires)</label>
          <input type="number" min={0} max={3650} value={validityDays} onChange={(e) => setValidityDays(e.target.value)} className={FIELD_BASE} />
        </div>
      </div>

      <label className="flex items-center gap-2 text-xs font-medium text-[#1E293B]">
        <input
          type="checkbox"
          checked={emergencyBypass}
          onChange={(e) => setEmergencyBypass(e.target.checked)}
          className="h-4 w-4 accent-[#582BE8]"
        />
        Allow emergency visits to bypass payment &amp; full registration (treat first, settle deferred balance later)
      </label>

      <div className="flex justify-end">
        <SaveActionButton busy={saving} disabled={saving} label="Save visit flow rules" onClick={() => void handleSave()} />
      </div>
    </div>
  );
}
