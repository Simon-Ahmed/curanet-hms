import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarCheck,
  Printer,
  RefreshCw,
  Search,
  Siren,
  UserPlus,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import {
  EXEMPTION_LABELS,
  VISIT_PAYER_LABELS,
  type ReceptionVisitRow,
  type VisitEntryRoute,
} from './types';
import { formatWaitingTime, isCardValid, proposeCardType } from './visitLogic';
import {
  listReceptionVisits,
  logPatientCardPrint,
  startOutpatientVisit,
} from './visitsApi';

interface PatientSearchHit {
  id: string;
  mrn: string;
  full_name: string;
  sex: string;
  age_years: number;
  phone: string;
  fayda_fin: string | null;
  payer_type: string;
  card_issued_at: string | null;
  card_expires_at: string | null;
}

interface AppointmentHit {
  id: string;
  patient_id: string;
  department: string;
  provider_name: string;
  scheduled_time: string;
  status: string;
  patient?: { id: string; mrn: string; full_name: string; phone: string; payer_type: string; card_issued_at: string | null; card_expires_at: string | null } | null;
}

export default function ReceptionFlowPage({
  hospitalId,
  hospitalName,
  activeBranchId,
  brandColor,
  canCreateVisit,
  canPrintCard,
  onOpenRegistration,
}: {
  hospitalId: string;
  hospitalName: string;
  activeBranchId: string;
  brandColor?: string;
  canCreateVisit: boolean;
  canPrintCard: boolean;
  onOpenRegistration: () => void;
}) {
  const accent = /^#[0-9a-fA-F]{6}$/.test(brandColor ?? '') ? String(brandColor) : '#582BE8';
  const [tab, setTab] = useState<'search' | 'visits' | 'appointments'>('search');
  const [visits, setVisits] = useState<ReceptionVisitRow[]>([]);
  const [validityDays, setValidityDays] = useState(90);
  const [appts, setAppts] = useState<AppointmentHit[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<PatientSearchHit[]>([]);
  const [searching, setSearching] = useState(false);

  // Start visit modal (no clinical fields!)
  const [startTarget, setStartTarget] = useState<{
    patient: PatientSearchHit;
    route: VisitEntryRoute;
    appointmentId?: string | null;
  } | null>(null);
  const [exemption, setExemption] = useState('');
  const [busy, setBusy] = useState(false);

  const loadVisits = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const todayIso = new Date().toISOString().slice(0, 10);
      const [visRes, apRes] = await Promise.all([
        listReceptionVisits(hospitalId, activeBranchId),
        supabase
          .from('clinical_appointments')
          .select('id, patient_id, department, provider_name, scheduled_time, status, patient:clinical_patients(id, mrn, full_name, phone, payer_type, card_issued_at, card_expires_at)')
          .eq('hospital_id', hospitalId)
          .eq('appointment_date', todayIso)
          .in('status', ['scheduled', 'confirmed'])
          .order('scheduled_time', { ascending: true })
          .limit(80),
      ]);
      setVisits(visRes.visits ?? []);
      setValidityDays(visRes.cardValidityDays ?? 90);
      if (!apRes.error && Array.isArray(apRes.data)) {
        setAppts(apRes.data as unknown as AppointmentHit[]);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load reception workspace.');
    } finally {
      setLoading(false);
    }
  }, [activeBranchId, hospitalId]);

  useEffect(() => {
    void loadVisits();
    const channel = supabase
      .channel(`reception-visits-${hospitalId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'clinical_visits', filter: `hospital_id=eq.${hospitalId}` }, () => {
        void loadVisits();
      })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [hospitalId, loadVisits]);

  // Live patient search (MRN, Fayda FIN, name, phone)
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setHits([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      const safe = q.replace(/[%_,]/g, '');
      const { data, error: sErr } = await supabase
        .from('clinical_patients')
        .select('id, mrn, full_name, sex, age_years, phone, fayda_fin, payer_type, card_issued_at, card_expires_at')
        .eq('hospital_id', hospitalId)
        .or(`full_name.ilike.%${safe}%,mrn.ilike.%${safe}%,phone.ilike.%${safe}%,fayda_fin.ilike.%${safe}%`)
        .order('full_name')
        .limit(20);
      if (!sErr && Array.isArray(data)) setHits(data as PatientSearchHit[]);
      setSearching(false);
    }, 250);
    return () => clearTimeout(timer);
  }, [hospitalId, query]);

  const cardBadge = (p: { card_issued_at?: string | null; card_expires_at?: string | null }) => {
    if (!p.card_issued_at) return { label: 'None', cls: 'bg-[#F1F5F9] text-[#64748B] border-[#CBD5E1]' };
    const valid = isCardValid(p.card_expires_at, validityDays);
    return valid
      ? { label: 'Valid', cls: 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]' }
      : { label: 'Expired', cls: 'bg-[#FFF7ED] text-[#C2410C] border-[#FED7AA]' };
  };

  const confirmStartVisit = async () => {
    if (!startTarget || busy) return;
    setBusy(true);
    setToast(null);
    try {
      const res = await startOutpatientVisit({
        hospitalId,
        branchCode: activeBranchId === 'all' ? undefined : activeBranchId,
        patientId: startTarget.patient.id,
        appointmentId: startTarget.appointmentId ?? null,
        entryRoute: startTarget.route,
        isEmergency: startTarget.route === 'emergency',
        exemptionCategory: exemption,
      });
      setStartTarget(null);
      setExemption('');
      setToast({
        kind: 'ok',
        text: res.alreadyCheckedIn
          ? `Already checked in as ${res.visit.visit_number}.`
          : `${res.visit.visit_number} created — ${res.sentMessage || res.visit.plain_location}.`,
      });
      setTab('visits');
      await loadVisits();
    } catch (e) {
      setToast({ kind: 'err', text: e instanceof Error ? e.message : 'Could not start visit.' });
    } finally {
      setBusy(false);
    }
  };

  const handlePrintCard = async (v: ReceptionVisitRow) => {
    if (busy) return;
    setBusy(true);
    setToast(null);
    try {
      const res = await logPatientCardPrint(hospitalId, v.id);
      const win = window.open('', '_blank', 'width=420,height=280');
      if (win) {
        win.document.write(
          `<html><head><title>Patient Card</title><style>body{font-family:Inter,sans-serif;padding:24px;color:#1E293B}.card{border:2px solid #E2E8F0;border-radius:12px;padding:18px}</style></head><body><div class="card"><h2 style="margin:0 0 6px;color:${accent}">${hospitalName}</h2><p style="margin:2px 0;font-weight:700;font-size:18px">${v.patient?.full_name ?? ''}</p><p style="margin:2px 0">MRN: <strong>${v.patient?.mrn ?? ''}</strong></p><p style="margin:2px 0">Visit: ${v.visit_number}</p><p style="margin:8px 0 0;font-size:11px;color:#64748B">Print #${res.printCount} · ${new Date().toLocaleString()}</p></div><script>window.print();</script></body></html>`,
        );
        win.document.close();
      }
      setToast({ kind: 'ok', text: `Card print #${res.printCount} logged for ${v.patient?.mrn ?? v.visit_number}.` });
      await loadVisits();
    } catch (e) {
      setToast({ kind: 'err', text: e instanceof Error ? e.message : 'Cannot print card yet.' });
    } finally {
      setBusy(false);
    }
  };

  const todayVisits = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return visits.filter((v) => v.created_at.slice(0, 10) === today);
  }, [visits]);

  return (
    <div className="space-y-5" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#1E293B]">Reception</h1>
          <p className="text-sm text-[#64748B]">Search, start visits, check in bookings, and see plain locations (no clinical details).</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadVisits()}
            className="inline-flex h-10 items-center gap-1.5 rounded-[8px] border border-[#E2E8F0] bg-white px-3 text-sm font-medium text-[#1E293B] hover:bg-[#F8F9FD]"
          >
            <RefreshCw className="h-4 w-4" /> Refresh
          </button>
          {canCreateVisit && (
            <button
              type="button"
              onClick={onOpenRegistration}
              style={{ backgroundColor: accent }}
              className="inline-flex h-10 items-center gap-1.5 rounded-[8px] px-4 text-sm font-semibold text-white hover:opacity-90"
            >
              <UserPlus className="h-4 w-4" /> Register new patient
            </button>
          )}
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Today's visits", val: todayVisits.length },
          { label: 'At cashier', val: todayVisits.filter((v) => v.plain_location === 'At cashier').length },
          { label: 'At triage', val: todayVisits.filter((v) => v.plain_location === 'At triage').length },
          { label: 'Bookings to check in', val: appts.length },
        ].map((c) => (
          <div key={c.label} className="rounded-[12px] border border-[#E2E8F0] bg-white p-4">
            <p className="text-xs font-medium text-[#64748B]">{c.label}</p>
            <p className="mt-1 text-2xl font-bold text-[#1E293B]">{c.val}</p>
          </div>
        ))}
      </div>

      {toast && (
        <div className={`flex items-center justify-between gap-2 rounded-[10px] border px-4 py-2.5 text-sm font-medium ${toast.kind === 'ok' ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]' : 'border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]'}`}>
          <span>{toast.text}</span>
          <button type="button" onClick={() => setToast(null)}><X className="h-4 w-4" /></button>
        </div>
      )}

      {/* Own menu tabs ONLY (Search and register | Today's visits | Appointments) */}
      <div className="flex flex-wrap gap-2 border-b border-[#E2E8F0] pb-2">
        {[
          { id: 'search' as const, label: 'Search and register' },
          { id: 'visits' as const, label: `Today's visits (${todayVisits.length})` },
          { id: 'appointments' as const, label: `Appointments (${appts.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            style={tab === t.id ? { backgroundColor: accent } : undefined}
            className={`h-10 rounded-[8px] px-4 text-sm font-semibold transition ${tab === t.id ? 'text-white' : 'bg-white text-[#1E293B] border border-[#E2E8F0] hover:bg-[#EEECFE]'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="flex items-center justify-between rounded-[10px] border border-[#FECACA] bg-[#FEF2F2] p-4 text-sm text-[#DC2626]">
          <span>{error}</span>
          <button type="button" onClick={() => void loadVisits()} className="font-semibold underline">Retry</button>
        </div>
      )}

      {tab === 'search' && (
        <div className="space-y-4 rounded-[12px] border border-[#E2E8F0] bg-white p-5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-3.5 h-5 w-5 text-[#64748B]" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by MRN, Fayda FIN (12 digits), full name, or phone…"
              className="h-12 w-full rounded-[8px] border border-[#E2E8F0] bg-[#F8F9FD] pl-11 pr-24 text-sm text-[#1E293B] outline-none focus:border-[#582BE8] focus:bg-white"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-3 top-2.5 h-7 rounded px-2 text-xs font-semibold text-[#582BE8] hover:bg-[#EEECFE]"
              >
                Clear search
              </button>
            )}
          </div>

          {searching && <div className="h-14 animate-pulse rounded-[8px] bg-[#F1F5F9]" />}
          {!searching && query.trim().length >= 2 && hits.length === 0 && (
            <div className="rounded-[8px] border border-dashed border-[#CBD5E1] p-6 text-center text-sm text-[#64748B]">
              No matching patient found.{' '}
              <button type="button" onClick={onOpenRegistration} className="font-semibold text-[#582BE8] underline">
                Register new patient
              </button>
            </div>
          )}

          {hits.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#E2E8F0] bg-[#F8F9FD] text-xs font-semibold uppercase text-[#64748B]">
                  <tr>
                    <th className="px-4 py-3">Patient</th>
                    <th className="px-4 py-3">MRN</th>
                    <th className="px-4 py-3">Age / Sex</th>
                    <th className="px-4 py-3">Phone</th>
                    <th className="px-4 py-3">Card status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {hits.map((p) => {
                    const cb = cardBadge(p);
                    const proposed = proposeCardType(p.card_issued_at, p.card_expires_at, validityDays);
                    return (
                      <tr key={p.id} className="h-[56px] hover:bg-[#F8F9FD]">
                        <td className="px-4 font-semibold text-[#1E293B]">{p.full_name}</td>
                        <td className="px-4 font-mono text-xs text-[#475569]">{p.mrn}</td>
                        <td className="px-4 text-xs text-[#64748B]">{p.age_years}y · {p.sex}</td>
                        <td className="px-4 text-xs text-[#64748B]">{p.phone || '—'}</td>
                        <td className="px-4">
                          <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${cb.cls}`}>
                            {cb.label}
                          </span>
                        </td>
                        <td className="space-x-2 px-4 text-right">
                          {canCreateVisit && (
                            <>
                              <button
                                type="button"
                                onClick={() => setStartTarget({ patient: p, route: proposed === 'new' ? 'walk_in' : 'returning' })}
                                style={{ backgroundColor: accent }}
                                className="h-9 rounded-[8px] px-3 text-xs font-semibold text-white hover:opacity-90"
                              >
                                Start visit
                              </button>
                              <button
                                type="button"
                                onClick={() => setStartTarget({ patient: p, route: 'emergency' })}
                                className="inline-flex h-9 items-center gap-1 rounded-[8px] bg-[#DC2626] px-3 text-xs font-semibold text-white hover:bg-[#B91C1C]"
                              >
                                <Siren className="h-3.5 w-3.5" /> Emergency
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'visits' && (
        <div className="overflow-hidden rounded-[12px] border border-[#E2E8F0] bg-white">
          {loading ? (
            <div className="space-y-2 p-5">
              <div className="h-12 animate-pulse rounded bg-[#F1F5F9]" />
              <div className="h-12 animate-pulse rounded bg-[#F1F5F9]" />
            </div>
          ) : todayVisits.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#64748B]">No patients checked in today.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#E2E8F0] bg-[#F8F9FD] text-xs font-semibold uppercase text-[#64748B]">
                  <tr>
                    <th className="px-4 py-3">Visit #</th>
                    <th className="px-4 py-3">Patient</th>
                    <th className="px-4 py-3">MRN</th>
                    <th className="px-4 py-3">Department</th>
                    <th className="px-4 py-3">Location</th>
                    <th className="px-4 py-3">Waiting</th>
                    <th className="px-4 py-3 text-right">Card</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {todayVisits.map((v) => (
                    <tr key={v.id} className="h-[56px]">
                      <td className="px-4 font-mono text-xs font-semibold text-[#1E293B]">
                        {v.visit_number}
                        {v.is_emergency && (
                          <span className="ml-2 rounded-full bg-[#FEF2F2] px-2 py-0.5 text-[10px] font-bold text-[#DC2626]">EMERGENCY</span>
                        )}
                      </td>
                      <td className="px-4 font-medium text-[#1E293B]">{v.patient?.full_name ?? '—'}</td>
                      <td className="px-4 font-mono text-xs text-[#64748B]">{v.patient?.mrn ?? '—'}</td>
                      <td className="px-4 text-xs text-[#64748B]">{v.department_name || 'Pending triage'}</td>
                      <td className="px-4">
                        <span className="inline-flex rounded-full border border-[#CBD5E1] bg-[#F8F9FD] px-2.5 py-0.5 text-xs font-semibold text-[#1E293B]">
                          {v.plain_location}
                        </span>
                      </td>
                      <td className="px-4 text-xs text-[#64748B]">{formatWaitingTime(v.created_at)}</td>
                      <td className="px-4 text-right">
                        {canPrintCard && v.card_fee_status !== 'pending' ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handlePrintCard(v)}
                            className="inline-flex h-9 items-center gap-1 rounded-[8px] border border-[#E2E8F0] bg-white px-3 text-xs font-semibold text-[#1E293B] hover:bg-[#F8F9FD] disabled:opacity-50"
                          >
                            <Printer className="h-3.5 w-3.5" /> Print card{v.card_printed_count > 0 ? ` (${v.card_printed_count})` : ''}
                          </button>
                        ) : (
                          <span className="text-xs text-[#C2410C]">Pay card first</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'appointments' && (
        <div className="overflow-hidden rounded-[12px] border border-[#E2E8F0] bg-white">
          {appts.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#64748B]">No scheduled bookings waiting for check-in today.</div>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#E2E8F0] bg-[#F8F9FD] text-xs font-semibold uppercase text-[#64748B]">
                <tr>
                  <th className="px-4 py-3">Time</th>
                  <th className="px-4 py-3">Patient</th>
                  <th className="px-4 py-3">Department</th>
                  <th className="px-4 py-3">Doctor</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {appts.map((a) => (
                  <tr key={a.id} className="h-[56px]">
                    <td className="px-4 font-mono text-xs">{a.scheduled_time}</td>
                    <td className="px-4 font-medium text-[#1E293B]">{a.patient?.full_name ?? '—'} <span className="text-xs text-[#64748B]">({a.patient?.mrn ?? ''})</span></td>
                    <td className="px-4 text-xs text-[#64748B]">{a.department}</td>
                    <td className="px-4 text-xs text-[#64748B]">{a.provider_name}</td>
                    <td className="px-4 text-right">
                      {a.patient && canCreateVisit && (
                        <button
                          type="button"
                          onClick={() => setStartTarget({
                            patient: {
                              id: a.patient!.id,
                              mrn: a.patient!.mrn,
                              full_name: a.patient!.full_name,
                              sex: '',
                              age_years: 0,
                              phone: a.patient!.phone,
                              fayda_fin: null,
                              payer_type: a.patient!.payer_type,
                              card_issued_at: a.patient!.card_issued_at,
                              card_expires_at: a.patient!.card_expires_at,
                            },
                            route: 'app_booking',
                            appointmentId: a.id,
                          })}
                          style={{ backgroundColor: accent }}
                          className="inline-flex h-9 items-center gap-1 rounded-[8px] px-3 text-xs font-semibold text-white"
                        >
                          <CalendarCheck className="h-3.5 w-3.5" /> Check in
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Start Visit Dialog (non-clinical only!) */}
      {startTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md space-y-4 rounded-[12px] bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-lg font-semibold text-[#1E293B]">
                  {startTarget.route === 'emergency' ? 'Start Emergency Visit' : 'Start Outpatient Visit'}
                </h2>
                <p className="text-xs text-[#64748B]">
                  {startTarget.patient.full_name} · {startTarget.patient.mrn}
                </p>
              </div>
              <button type="button" onClick={() => setStartTarget(null)}><X className="h-4 w-4 text-[#64748B]" /></button>
            </div>

            <div className="rounded-[8px] border border-[#E2E8F0] bg-[#F8F9FD] p-3 text-xs space-y-1">
              <p><strong>Proposed card type:</strong> {proposeCardType(startTarget.patient.card_issued_at, startTarget.patient.card_expires_at, validityDays).toUpperCase()}</p>
              <p><strong>Payer:</strong> {VISIT_PAYER_LABELS[startTarget.patient.payer_type] ?? startTarget.patient.payer_type}</p>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#1E293B]">Exemption category (if applicable)</label>
              <select value={exemption} onChange={(e) => setExemption(e.target.value)} className="h-10 w-full rounded-[8px] border border-[#E2E8F0] px-3 text-sm">
                {EXEMPTION_LABELS.map((ex) => (
                  <option key={ex.id} value={ex.id}>{ex.label}</option>
                ))}
              </select>
            </div>

            {startTarget.route === 'emergency' && (
              <div className="rounded-[8px] border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#DC2626]">
                Emergency bypass: patient goes straight to triage; unpaid fees go to Outstanding balances.
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setStartTarget(null)} className="h-10 rounded-[8px] border border-[#E2E8F0] px-4 text-sm font-medium text-[#1E293B]">Cancel</button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void confirmStartVisit()}
                style={startTarget.route === 'emergency' ? { backgroundColor: '#DC2626' } : { backgroundColor: accent }}
                className="h-10 rounded-[8px] px-4 text-sm font-semibold text-white disabled:opacity-50"
              >
                {busy ? 'Sending…' : 'Send'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
