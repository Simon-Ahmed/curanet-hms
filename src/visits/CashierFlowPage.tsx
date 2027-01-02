import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, CreditCard, Printer, RefreshCw, Search, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { FEE_STAGE_LABELS, VISIT_PAYER_LABELS, type CashierInvoiceRow } from './types';
import { formatWaitingTime, isNonCashMethod } from './visitLogic';
import { clearVisitPayment, listCashierQueue } from './visitsApi';

export default function CashierFlowPage({
  hospitalId,
  hospitalName,
  activeBranchId,
  brandColor,
  canTakePayment,
}: {
  hospitalId: string;
  hospitalName: string;
  activeBranchId: string;
  brandColor?: string;
  canTakePayment: boolean;
}) {
  const accent = /^#[0-9a-fA-F]{6}$/.test(brandColor ?? '') ? String(brandColor) : '#582BE8';
  const [tab, setTab] = useState<'queue' | 'outstanding' | 'receipts'>('queue');
  const [invoices, setInvoices] = useState<CashierInvoiceRow[]>([]);
  const [methods, setMethods] = useState<Array<{ id: string; label?: string; enabled: boolean }>>([
    { id: 'cash', label: 'Cash', enabled: true },
  ]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [selected, setSelected] = useState<CashierInvoiceRow | null>(null);
  const [payMethod, setPayMethod] = useState('cash');
  const [refNumber, setRefNumber] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await listCashierQueue(hospitalId, activeBranchId);
      setInvoices(res.invoices ?? []);
      const enabled = res.enabledPaymentMethods?.length ? res.enabledPaymentMethods : [{ id: 'cash', label: 'Cash', enabled: true }];
      setMethods(enabled);
      setPayMethod((prev) => (enabled.some((m) => m.id === prev) ? prev : enabled[0].id));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load cashier queue.');
    } finally {
      setLoading(false);
    }
  }, [activeBranchId, hospitalId]);

  useEffect(() => {
    void load();
    const channel = supabase
      .channel(`cashier-queue-${hospitalId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'billing_invoices', filter: `hospital_id=eq.${hospitalId}` }, () => {
        void load();
      })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [hospitalId, load]);

  const queueRows = useMemo(
    () => invoices.filter((i) => i.status === 'unpaid' && i.is_current_stage_pending),
    [invoices],
  );
  const outstandingRows = useMemo(
    () => invoices.filter((i) => i.status === 'unpaid' && !i.is_current_stage_pending),
    [invoices],
  );
  const receiptRows = useMemo(
    () => invoices.filter((i) => i.status === 'paid'),
    [invoices],
  );

  const activeList = tab === 'queue' ? queueRows : tab === 'outstanding' ? outstandingRows : receiptRows;
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return activeList;
    return activeList.filter(
      (i) =>
        i.patient_name.toLowerCase().includes(q) ||
        (i.patient_mrn || '').toLowerCase().includes(q) ||
        (i.visit_number || '').toLowerCase().includes(q) ||
        i.invoice_number.toLowerCase().includes(q),
    );
  }, [activeList, query]);

  const selectedPayable = Number(selected?.patient_payable_etb ?? selected?.balance_etb ?? selected?.amount_etb ?? 0);
  const selectedMethodLabel = methods.find((m) => m.id === payMethod)?.label || payMethod.replace(/_/g, ' ');
  const isManualElectronic = ['telebirr', 'cbe_birr', 'mpesa', 'bank', 'bank_transfer', 'card'].includes(payMethod.toLowerCase());

  const handleConfirmPayment = async () => {
    if (!selected || busy) return;
    setBusy(true);
    setToast(null);
    try {
      await clearVisitPayment({
        hospitalId,
        visitId: selected.visit_id,
        invoiceId: selected.id,
        paymentMethod: payMethod,
        referenceNumber: refNumber.trim() || undefined,
        expectedVersion: selected.visit_version,
      });
      setConfirmOpen(false);
      setToast({
        kind: 'ok',
        text: `Received ${selectedPayable} ETB from ${selected.patient_name} via ${selectedMethodLabel}. Patient moved forward.`,
      });
      setSelected(null);
      setRefNumber('');
      await load();
    } catch (e) {
      setConfirmOpen(false);
      setToast({ kind: 'err', text: e instanceof Error ? e.message : 'Payment failed.' });
    } finally {
      setBusy(false);
    }
  };

  const printReceipt = (inv: CashierInvoiceRow) => {
    const payable = Number(inv.patient_payable_etb ?? inv.amount_etb ?? 0);
    const win = window.open('', '_blank', 'width=440,height=520');
    if (!win) return;
    win.document.write(
      `<html><head><title>Receipt ${inv.invoice_number}</title><style>body{font-family:Inter,sans-serif;padding:24px;color:#1E293B}table{width:100%;border-collapse:collapse;margin-top:12px}td{padding:6px 0;border-bottom:1px solid #E2E8F0;font-size:13px}</style></head><body><h2 style="margin:0;color:${accent}">${inv.hospital_name_snapshot || hospitalName}</h2><p style="font-size:12px;color:#64748B">Receipt ${inv.invoice_number} · Visit ${inv.visit_number}</p><table><tr><td>Patient</td><td align="right"><strong>${inv.patient_name}</strong></td></tr><tr><td>MRN</td><td align="right">${inv.patient_mrn || '—'}</td></tr><tr><td>Charge</td><td align="right">${inv.service_name}</td></tr><tr><td>Method</td><td align="right">${inv.payment_method}${inv.reference_number ? ` (Ref: ${inv.reference_number})` : ''}</td></tr><tr><td>Entry mode</td><td align="right">${inv.payment_entry_mode === 'exempt' ? 'Covered / Exempt' : 'Manual entry'}</td></tr><tr><td><strong>Total Paid</strong></td><td align="right"><strong>${payable} ETB</strong></td></tr></table><p style="font-size:11px;color:#64748B;margin-top:16px">Paid at: ${inv.paid_at ? new Date(inv.paid_at).toLocaleString() : '—'}</p><script>window.print();</script></body></html>`,
    );
    win.document.close();
  };

  return (
    <div className="space-y-5" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#1E293B]">Cashier</h1>
          <p className="text-sm text-[#64748B]">Non-editable invoices for card and consultation fees. Zero clinical details exposed.</p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex h-10 items-center gap-1.5 rounded-[8px] border border-[#E2E8F0] bg-white px-3 text-sm font-medium text-[#1E293B]"
        >
          <RefreshCw className="h-4 w-4" /> Refresh
        </button>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-[12px] border border-[#E2E8F0] bg-white p-4">
          <p className="text-xs font-medium text-[#64748B]">Payment queue</p>
          <p className="mt-1 text-2xl font-bold text-[#C2410C]">{queueRows.length}</p>
        </div>
        <div className="rounded-[12px] border border-[#E2E8F0] bg-white p-4">
          <p className="text-xs font-medium text-[#64748B]">Outstanding balances</p>
          <p className="mt-1 text-2xl font-bold text-[#1E293B]">{outstandingRows.length}</p>
        </div>
        <div className="rounded-[12px] border border-[#E2E8F0] bg-white p-4">
          <p className="text-xs font-medium text-[#64748B]">Paid receipts</p>
          <p className="mt-1 text-2xl font-bold text-[#15803D]">{receiptRows.length}</p>
        </div>
      </div>

      {toast && (
        <div className={`flex items-center justify-between gap-2 rounded-[10px] border px-4 py-2.5 text-sm font-medium ${toast.kind === 'ok' ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]' : 'border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]'}`}>
          <span>{toast.text}</span>
          <button type="button" onClick={() => setToast(null)}><X className="h-4 w-4" /></button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] pb-2">
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'queue' as const, label: `Payment queue (${queueRows.length})` },
            { id: 'outstanding' as const, label: `Outstanding balances (${outstandingRows.length})` },
            { id: 'receipts' as const, label: `Receipts (${receiptRows.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => { setTab(t.id); setSelected(null); }}
              style={tab === t.id ? { backgroundColor: accent } : undefined}
              className={`h-10 rounded-[8px] px-4 text-sm font-semibold ${tab === t.id ? 'text-white' : 'border border-[#E2E8F0] bg-white text-[#1E293B]'}`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#64748B]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name, MRN, or visit #…"
            className="h-10 w-full rounded-[8px] border border-[#E2E8F0] bg-white pl-9 pr-3 text-sm"
          />
        </div>
      </div>

      {error && (
        <div className="rounded-[10px] border border-[#FECACA] bg-[#FEF2F2] p-4 text-sm text-[#DC2626] flex justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => void load()} className="underline font-semibold">Retry</button>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="overflow-hidden rounded-[12px] border border-[#E2E8F0] bg-white lg:col-span-7">
          {loading ? (
            <div className="space-y-2 p-5">
              <div className="h-12 animate-pulse rounded bg-[#F1F5F9]" />
              <div className="h-12 animate-pulse rounded bg-[#F1F5F9]" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#64748B]">
              {query ? (
                <>No matching invoices. <button type="button" onClick={() => setQuery('')} className="font-semibold text-[#582BE8] underline">Clear search</button></>
              ) : (
                'No patients waiting for payment.'
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#E2E8F0] bg-[#F8F9FD] text-xs font-semibold uppercase text-[#64748B]">
                  <tr>
                    <th className="px-4 py-3">Visit #</th>
                    <th className="px-4 py-3">Patient</th>
                    <th className="px-4 py-3">Charge</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3">Waiting</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {filtered.map((inv) => {
                    const isSel = selected?.id === inv.id;
                    const amt = Number(inv.patient_payable_etb ?? inv.amount_etb ?? 0);
                    return (
                      <tr
                        key={inv.id}
                        onClick={() => { setSelected(inv); setRefNumber(''); }}
                        className={`h-[56px] cursor-pointer transition ${isSel ? 'bg-[#EEECFE]' : 'hover:bg-[#F8F9FD]'}`}
                      >
                        <td className="px-4 font-mono text-xs font-semibold text-[#1E293B]">{inv.visit_number || inv.invoice_number}</td>
                        <td className="px-4">
                          <div className="font-medium text-[#1E293B]">{inv.patient_name}</div>
                          <div className="text-xs text-[#64748B]">{inv.patient_mrn}</div>
                        </td>
                        <td className="px-4 text-xs text-[#475569]">{FEE_STAGE_LABELS[inv.fee_stage ?? ''] ?? inv.service_name}</td>
                        <td className="px-4 text-right font-bold text-[#1E293B]">{amt} ETB</td>
                        <td className="px-4 text-xs text-[#64748B]">{formatWaitingTime(inv.created_at)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Right Detail / Payment Panel */}
        <div className="rounded-[12px] border border-[#E2E8F0] bg-white p-5 lg:col-span-5">
          {!selected ? (
            <div className="flex h-full min-h-[240px] flex-col items-center justify-center text-center text-sm text-[#64748B]">
              <CreditCard className="mb-2 h-8 w-8 text-[#CBD5E1]" />
              Select an item on the left to review or take payment.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-start justify-between">
                <div>
                  <p className="font-mono text-xs text-[#64748B]">{selected.invoice_number} · {selected.visit_number}</p>
                  <h2 className="text-lg font-semibold text-[#1E293B]">{selected.patient_name}</h2>
                  <p className="text-xs text-[#64748B]">MRN: {selected.patient_mrn || '—'} · {VISIT_PAYER_LABELS[selected.payer_type_snapshot] ?? selected.payer_type_snapshot}</p>
                </div>
                <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${selected.status === 'paid' ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]' : 'border-[#FED7AA] bg-[#FFF7ED] text-[#C2410C]'}`}>
                  {selected.status === 'paid' ? 'Paid' : 'Unpaid'}
                </span>
              </div>

              <div className="space-y-1.5 rounded-[8px] border border-[#E2E8F0] bg-[#F8F9FD] p-3 text-sm">
                <div className="flex justify-between">
                  <span className="text-[#64748B]">{selected.service_name}</span>
                  <span className="font-medium text-[#1E293B]">{selected.amount_etb} ETB</span>
                </div>
                {Number(selected.insurance_covered_etb ?? 0) > 0 && (
                  <div className="flex justify-between text-[#15803D]">
                    <span>Insurance covered</span>
                    <span>-{selected.insurance_covered_etb} ETB</span>
                  </div>
                )}
                {Number(selected.waived_etb ?? 0) > 0 && (
                  <div className="flex justify-between text-[#15803D]">
                    <span>Exemption / waiver</span>
                    <span>-{selected.waived_etb} ETB</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-[#E2E8F0] pt-2 text-base font-bold text-[#1E293B]">
                  <span>Amount due (locked)</span>
                  <span>{selectedPayable} ETB</span>
                </div>
              </div>

              {selected.status === 'unpaid' && canTakePayment ? (
                <div className="space-y-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#1E293B]">Payment method</label>
                    <select value={payMethod} onChange={(e) => setPayMethod(e.target.value)} className="h-10 w-full rounded-[8px] border border-[#E2E8F0] px-3 text-sm">
                      {methods.map((m) => (
                        <option key={m.id} value={m.id}>{m.label || m.id.replace(/_/g, ' ')}</option>
                      ))}
                    </select>
                  </div>

                  {isNonCashMethod(payMethod) && (
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#1E293B]">Transaction reference (required)</label>
                      <input
                        value={refNumber}
                        onChange={(e) => setRefNumber(e.target.value)}
                        placeholder="Enter bank / Telebirr / CBE Birr ref…"
                        className="h-10 w-full rounded-[8px] border border-[#E2E8F0] px-3 text-sm"
                      />
                      {isManualElectronic && (
                        <p className="mt-1 text-[11px] font-medium text-[#C2410C]">
                          Manual entry only — Telebirr/CBE Birr payments are not automatically verified yet.
                        </p>
                      )}
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={busy || (isNonCashMethod(payMethod) && refNumber.trim().length < 3)}
                    onClick={() => setConfirmOpen(true)}
                    className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-[8px] bg-[#15803D] text-sm font-semibold text-white hover:bg-[#166534] disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-4 w-4" /> Take payment ({selectedPayable} ETB)
                  </button>
                </div>
              ) : selected.status === 'paid' ? (
                <div className="space-y-3">
                  <div className="rounded-[8px] border border-[#BBF7D0] bg-[#F0FDF4] p-3 text-xs text-[#15803D]">
                    Paid via <strong>{selected.payment_method}</strong>
                    {selected.reference_number ? ` · Ref: ${selected.reference_number}` : ''} · {selected.payment_entry_mode === 'exempt' ? 'Exempt/Covered' : 'Manual entry'}.
                  </div>
                  <button
                    type="button"
                    onClick={() => printReceipt(selected)}
                    className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-[8px] border border-[#E2E8F0] bg-white text-sm font-semibold text-[#1E293B] hover:bg-[#F8F9FD]"
                  >
                    <Printer className="h-4 w-4" /> Print receipt
                  </button>
                </div>
              ) : (
                <p className="text-xs text-[#64748B]">View only — missing <code className="font-mono">billing.take_payment</code> permission.</p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* §6 Confirm Box */}
      {confirmOpen && selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm space-y-4 rounded-[12px] bg-white p-6 shadow-xl">
            <h2 className="text-lg font-semibold text-[#1E293B]">Confirm payment</h2>
            <p className="text-sm text-[#475569]">
              Receive <strong>{selectedPayable} ETB</strong> from <strong>{selected.patient_name}</strong> in <strong>{selectedMethodLabel}</strong>?
            </p>
            {refNumber.trim() && (
              <p className="text-xs text-[#64748B]">Reference: <span className="font-mono">{refNumber.trim()}</span> (manual entry)</p>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmOpen(false)} className="h-10 rounded-[8px] border border-[#E2E8F0] px-4 text-sm font-medium">Cancel</button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleConfirmPayment()}
                className="h-10 rounded-[8px] bg-[#15803D] px-4 text-sm font-semibold text-white hover:bg-[#166534] disabled:opacity-50"
              >
                {busy ? 'Saving…' : 'Confirm payment'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
