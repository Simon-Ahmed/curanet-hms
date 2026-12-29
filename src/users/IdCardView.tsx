import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Download, Printer, RefreshCw, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import { CURANET_BRAND } from '../lib/brand';
import type { StaffIdCard, StaffProfile } from './types';

export function IdCardPreview({
  staff,
  card,
  hospitalName,
  hospitalPhone,
  hospitalAddress,
  roleName,
  logoUrl,
  brandColor,
  onAction,
  busy = false,
}: {
  staff: StaffProfile;
  card: StaffIdCard;
  hospitalName: string;
  hospitalPhone: string;
  hospitalAddress: string;
  roleName: string;
  logoUrl?: string;
  brandColor?: string;
  onAction?: (action: 'print' | 'mark_lost' | 'reissue' | 'revoke', reason?: string) => void;
  busy?: boolean;
}) {
  const [qrUrl, setQrUrl] = useState<string>('');
  const [reasonMode, setReasonMode] = useState<'mark_lost' | 'revoke' | null>(null);
  const [reason, setReason] = useState('');

  useEffect(() => {
    const verifyUrl = `${window.location.origin}/verify-staff/${card.qr_token}`;
    void QRCode.toDataURL(verifyUrl, { width: 160, margin: 1, color: { dark: '#16132b', light: '#ffffff' } }).then(setQrUrl);
  }, [card.qr_token]);

  const cardValid =
    card.status === 'active' &&
    new Date(`${card.expires_at}T23:59:59`).getTime() >= Date.now() &&
    !['suspended', 'deactivated', 'cancelled'].includes(staff.status);

  return (
    <div className="space-y-4">
      {/* Status Badge */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
            cardValid
              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {cardValid ? <ShieldCheck className="h-3.5 w-3.5" /> : <ShieldAlert className="h-3.5 w-3.5" />}
          {cardValid ? 'Card Valid' : `Card Invalid (${card.status !== 'active' ? card.status : staff.status})`}
        </span>
        <span className="text-[11px] text-[#6b6485]">
          Card #{card.card_number} · Printed {card.print_count}× · Expires {card.expires_at}
        </span>
      </div>

      {/* Standard Bank-Card Ratio (85.6mm × 53.98mm ≈ 340px × 214px preview) */}
      <div className="flex flex-wrap justify-center gap-6 print:gap-4">
        {/* FRONT — NEVER prints National ID, phone, or home address */}
        <div className="relative h-[214px] w-[340px] overflow-hidden rounded-2xl border border-[#ddd5fa] bg-white shadow-lg print:shadow-none">
          <div
            className="flex items-center justify-between px-4 py-2.5 text-white"
            style={{ background: `linear-gradient(90deg, ${brandColor || '#582BE8'}, #1e1448)` }}
          >
            <div className="flex items-center gap-2">
              <img src={logoUrl || CURANET_BRAND.logoMark} alt={hospitalName} className="h-7 w-7 rounded-lg bg-white object-contain p-0.5" />
              <div className="min-w-0">
                <p className="truncate text-[11px] font-bold leading-tight">{hospitalName}</p>
                <p className="text-[8px] uppercase tracking-[0.14em] text-white/75">Official Staff ID</p>
              </div>
            </div>
            <span className="rounded bg-white/15 px-1.5 py-0.5 font-mono text-[8px] font-bold">
              {cardValid ? 'ACTIVE' : 'INVALID'}
            </span>
          </div>

          <div className="flex gap-3 p-3.5">
            <div className="h-[104px] w-[84px] shrink-0 overflow-hidden rounded-xl border border-[#e0dbf0] bg-[#f4f1fd]">
              {staff.photo_url ? (
                <img src={staff.photo_url} alt={staff.full_name} className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full items-center justify-center text-xl font-bold text-[#582BE8]">
                  {staff.full_name.slice(0, 2).toUpperCase()}
                </div>
              )}
            </div>
            <div className="min-w-0 flex-1 space-y-0.5 text-[10px]">
              <p className="truncate text-sm font-bold leading-tight text-[#16132b]">{staff.full_name}</p>
              {staff.full_name_amharic && (
                <p className="truncate text-[11px] font-medium text-[#4620c4]">{staff.full_name_amharic}</p>
              )}
              <p className="pt-1 font-semibold text-[#3b3556]">{staff.job_title || roleName}</p>
              <p className="text-[#6b6485]">{staff.department_id || 'Hospital Staff'}</p>
              <div className="pt-2">
                <span className="block text-[8px] uppercase tracking-wider text-[#8c86a8]">Staff ID</span>
                <span className="font-mono text-xs font-bold text-[#16132b]">{staff.staff_code || card.card_number}</span>
              </div>
            </div>
          </div>

          <div className="absolute inset-x-0 bottom-0 flex items-center justify-between border-t border-[#efecf7] bg-[#faf9fd] px-4 py-1.5 text-[9px] text-[#6b6485]">
            <span>Valid until: <strong className="text-[#16132b]">{card.expires_at}</strong></span>
            <span className="font-mono text-[#582BE8]">CuraNet Verified</span>
          </div>
        </div>

        {/* BACK — QR Code + return instructions + authorised signature */}
        <div className="relative flex h-[214px] w-[340px] flex-col justify-between overflow-hidden rounded-2xl border border-[#ddd5fa] bg-[#faf9fd] p-4 shadow-lg print:shadow-none">
          <div className="flex items-start gap-3.5">
            <div className="shrink-0 rounded-xl border border-[#e0dbf0] bg-white p-1.5">
              {qrUrl ? (
                <img src={qrUrl} alt="Verify QR" className="h-[88px] w-[88px]" />
              ) : (
                <div className="h-[88px] w-[88px] animate-pulse bg-slate-100" />
              )}
            </div>
            <div className="space-y-1 text-[10px] text-[#4b4663]">
              <p className="font-bold text-[#16132b]">Scan to verify card status</p>
              <p>Shows name, role, and active status only. Does not grant system login.</p>
              <p className="pt-1 font-medium text-[#16132b]">If found, please return to:</p>
              <p>{hospitalName}</p>
              <p>{hospitalAddress || 'Main Campus'}</p>
              <p>Tel: {hospitalPhone || '—'}</p>
            </div>
          </div>

          <div className="flex items-end justify-between border-t border-[#e0dbf0] pt-2 text-[9px] text-[#6b6485]">
            <div>
              <div className="mb-1 h-5 w-28 border-b border-dashed border-[#8c86a8]" />
              <span>Authorised Signature</span>
            </div>
            <span className="font-mono text-[8px] text-[#8c86a8]">{card.card_number}</span>
          </div>
        </div>
      </div>

      {onAction && (
        <div className="flex flex-wrap justify-center gap-2 print:hidden">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              onAction('print');
              setTimeout(() => window.print(), 250);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#582BE8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4620C4]"
          >
            <Printer className="h-3.5 w-3.5" /> Print Card
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              onAction('print');
              setTimeout(() => window.print(), 250);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#ddd5fa] bg-white px-4 py-2 text-xs font-semibold text-[#4620c4]"
          >
            <Download className="h-3.5 w-3.5" /> Download PDF
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onAction('reissue')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#ddd5fa] bg-white px-4 py-2 text-xs font-semibold text-[#4620c4]"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Reissue
          </button>
          {card.status === 'active' && (
            <>
              <button type="button" onClick={() => setReasonMode('mark_lost')} className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
                Mark Lost
              </button>
              <button type="button" onClick={() => setReasonMode('revoke')} className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                Revoke
              </button>
            </>
          )}
        </div>
      )}

      {reasonMode && onAction && (
        <div className="mx-auto max-w-md rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-semibold text-amber-900">
              {reasonMode === 'mark_lost' ? 'Mark card as lost' : 'Revoke ID card'}
            </span>
            <button type="button" onClick={() => setReasonMode(null)}><X className="h-3.5 w-3.5" /></button>
          </div>
          <div className="flex gap-2">
            <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (required)" className="flex-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs" />
            <button
              type="button"
              disabled={!reason.trim() || busy}
              onClick={() => {
                onAction(reasonMode, reason);
                setReasonMode(null);
                setReason('');
              }}
              className="rounded-lg bg-red-600 px-3 py-1.5 font-semibold text-white disabled:opacity-50"
            >
              Confirm
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
