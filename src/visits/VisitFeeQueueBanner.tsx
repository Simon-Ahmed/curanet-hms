import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CreditCard } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { FEE_STAGE_LABELS, type ClinicalVisitRow } from './types';

export default function VisitFeeQueueBanner({ hospitalId }: { hospitalId: string }) {
  const navigate = useNavigate();
  const [waiting, setWaiting] = useState<ClinicalVisitRow[]>([]);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from('clinical_visits')
      .select('id, visit_number, pending_fee_stage, is_emergency, department_name, patient:clinical_patients(full_name, mrn)')
      .eq('hospital_id', hospitalId)
      .eq('status', 'waiting_payment')
      .order('created_at', { ascending: true })
      .limit(10);
    setWaiting((data ?? []) as unknown as ClinicalVisitRow[]);
  }, [hospitalId]);

  useEffect(() => {
    void load();
    const ch = supabase
      .channel(`cashier-visits-${hospitalId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'clinical_visits', filter: `hospital_id=eq.${hospitalId}` }, () => { void load(); })
      .subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [hospitalId, load]);

  if (waiting.length === 0) return null;

  return (
    <div className="space-y-2 rounded-2xl border border-[#FED7AA] bg-[#FFF7ED] p-4 text-xs">
      <p className="flex items-center gap-1.5 font-bold text-[#9A3412]">
        <CreditCard className="h-4 w-4" /> Outpatient Visits Waiting Payment ({waiting.length})
      </p>
      <div className="flex flex-wrap gap-2">
        {waiting.map((v) => (
          <button
            key={v.id}
            type="button"
            onClick={() => navigate(`/hms/visit/${v.id}`)}
            className="rounded-xl border border-[#FED7AA] bg-white px-3 py-2 text-left hover:bg-[#FEF2F2]"
          >
            <span className="font-mono font-bold text-[#582BE8]">{v.visit_number}</span>{' '}
            <span className="font-semibold text-[#16132b]">{v.patient?.full_name ?? 'Patient'}</span>
            <span className="block text-[10px] text-[#C2410C]">
              {FEE_STAGE_LABELS[v.pending_fee_stage ?? ''] ?? 'Visit fee'}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
