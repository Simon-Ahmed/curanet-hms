import { useEffect, useState } from 'react';
import { MonitorSmartphone, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { formatLocalAuditTime, SEVERITY_STYLE, type AuditEventRow } from './types';

export function MySignInHistoryPanel({
  hospitalId,
  userId,
  compact = false,
}: {
  hospitalId: string;
  userId: string;
  compact?: boolean;
}) {
  const [rows, setRows] = useState<AuditEventRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    const { data, error: qErr } = await supabase
      .from('audit_events')
      .select('*')
      .eq('hospital_id', hospitalId)
      .eq('user_id', userId)
      .eq('module_id', 'auth')
      .order('created_at', { ascending: false })
      .limit(compact ? 15 : 50);
    if (qErr) {
      setError(qErr.message);
    } else {
      setRows((data ?? []) as AuditEventRow[]);
    }
    setLoading(false);
  };

  useEffect(() => {
    if (!hospitalId || !userId) return;
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hospitalId, userId]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-[#1D4ED8]" />
          <div>
            <h3 className="text-sm font-semibold text-[#16132b]">My sign-in history</h3>
            <p className="text-[11px] text-[#64748B]">
              Read-only record of your own sign-ins, sign-outs, and blocked attempts.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-medium text-[#1E293B] hover:bg-[#F8F9FD] disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#DC2626]">
          Couldn&apos;t load your sign-in history: {error}
        </div>
      )}

      {loading ? (
        <p className="py-6 text-center text-xs text-[#64748B]">Loading sign-in history…</p>
      ) : rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#E2E8F0] bg-[#F8F9FD] px-4 py-6 text-center text-xs text-[#64748B]">
          No sign-in events recorded yet for this account.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[#E2E8F0]">
          <table className="w-full min-w-[540px] border-collapse text-left text-xs">
            <thead className="bg-[#F8F9FD] text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
              <tr>
                <th className="px-3 py-2.5">Time (local)</th>
                <th className="px-3 py-2.5">Action</th>
                <th className="px-3 py-2.5">Result</th>
                <th className="px-3 py-2.5">IP</th>
                <th className="px-3 py-2.5">Device</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9] bg-white">
              {rows.map((ev) => {
                const sev = SEVERITY_STYLE[ev.severity] ?? SEVERITY_STYLE.info;
                return (
                  <tr key={ev.id} className="hover:bg-[#F8F9FD]">
                    <td className="whitespace-nowrap px-3 py-2.5 text-[#1E293B]" title={`UTC: ${ev.created_at}`}>
                      {formatLocalAuditTime(ev.created_at)}
                    </td>
                    <td className="px-3 py-2.5 font-medium text-[#16132b]">
                      <span
                        className="inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold"
                        style={{ color: sev.color, backgroundColor: sev.bg, borderColor: sev.border }}
                      >
                        {ev.action.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 capitalize">
                      <span
                        className={
                          ev.result === 'success'
                            ? 'font-semibold text-[#15803D]'
                            : ev.result === 'blocked'
                              ? 'font-semibold text-[#C2410C]'
                              : 'font-semibold text-[#DC2626]'
                        }
                      >
                        {ev.result}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[11px] text-[#64748B]">{ev.ip_address || '—'}</td>
                    <td className="max-w-[200px] truncate px-3 py-2.5 text-[11px] text-[#64748B]" title={ev.device_info ?? ''}>
                      <span className="inline-flex items-center gap-1">
                        <MonitorSmartphone className="h-3 w-3 shrink-0" />
                        <span className="truncate">{ev.device_info || 'Browser'}</span>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function MyProfileSignInModal({
  hospitalId,
  hospitalName,
  userId,
  userName,
  userEmail,
  roleName,
  onClose,
}: {
  hospitalId: string;
  hospitalName: string;
  userId: string;
  userName: string;
  userEmail: string;
  roleName: string;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-6 py-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">My profile · {hospitalName}</p>
            <h2 className="text-base font-bold text-[#16132b]">{userName}</h2>
            <p className="text-xs text-[#64748B]">
              {userEmail} · {roleName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-[#64748B] hover:bg-[#F8F9FD] hover:text-[#16132b]"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-6">
          <MySignInHistoryPanel hospitalId={hospitalId} userId={userId} />
        </div>
      </div>
    </div>
  );
}
