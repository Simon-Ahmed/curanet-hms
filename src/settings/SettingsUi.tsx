import { AlertTriangle, Info, Loader2 } from 'lucide-react';
import { IMPACT_SPECS, type SettingsChangeKey } from './impactEngine';

export const FIELD_BASE =
  'w-full rounded-[10px] border border-[#E2E8F0] bg-white px-3.5 py-2 text-sm text-[#1E293B] outline-none transition focus:border-[#582BE8] focus:ring-2 focus:ring-[#582BE8]/15';
export const FIELD_ERROR =
  'w-full rounded-[10px] border border-[#DC2626] bg-white px-3.5 py-2 text-sm text-[#1E293B] outline-none transition focus:border-[#DC2626] focus:ring-2 focus:ring-[#DC2626]/15';
export const FIELD_READONLY =
  'w-full rounded-[10px] border border-[#E2E8F0] bg-[#F1F5F9] px-3.5 py-2 text-sm text-[#64748B] cursor-not-allowed';

export function UnsavedBadge() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF7ED] px-3 py-1 text-xs font-semibold text-[#C2410C] ring-1 ring-[#FED7AA]">
      <span className="h-1.5 w-1.5 rounded-full bg-[#C2410C]" />
      Unsaved changes
    </span>
  );
}

export function ImpactBox({
  changeKey,
  affectedLine,
  extraNote,
}: {
  changeKey: SettingsChangeKey;
  affectedLine: string;
  extraNote?: string;
}) {
  const spec = IMPACT_SPECS[changeKey];
  return (
    <div className="rounded-[12px] border border-[#BFDBFE] bg-[#EFF6FF] p-4 text-xs text-[#1D4ED8]">
      <div className="flex items-start gap-2.5">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]" />
        <div className="space-y-1.5">
          <p className="font-bold text-[#1D4ED8]">{affectedLine}</p>
          <div className="grid gap-1 text-[11px] sm:grid-cols-3 sm:gap-3">
            <div>
              <span className="font-semibold">What updates:</span> {spec.whatUpdates}
            </div>
            <div>
              <span className="font-semibold">Stays the same:</span> {spec.whatStaysSame}
            </div>
            <div>
              <span className="font-semibold">Who is told:</span> {spec.whoIsTold}
            </div>
          </div>
          {extraNote && <p className="pt-0.5 font-medium">{extraNote}</p>}
        </div>
      </div>
    </div>
  );
}

export function DangerBox({ title, message }: { title?: string; message: string }) {
  return (
    <div className="flex items-start gap-2.5 rounded-[12px] border border-[#FECACA] bg-[#FEF2F2] p-4 text-xs text-[#DC2626]">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
      <div>
        {title && <p className="font-bold">{title}</p>}
        <p className={title ? 'mt-0.5' : 'font-medium'}>{message}</p>
      </div>
    </div>
  );
}

export function SaveActionButton({
  busy,
  disabled,
  label = 'Save changes',
  onClick,
  type = 'button',
}: {
  busy: boolean;
  disabled?: boolean;
  label?: string;
  onClick?: () => void;
  type?: 'button' | 'submit';
}) {
  const off = Boolean(disabled || busy);
  return (
    <button
      type={type}
      disabled={off}
      onClick={onClick}
      className={`inline-flex items-center justify-center gap-2 rounded-[10px] px-5 py-2.5 text-sm font-semibold text-white transition ${
        off
          ? 'cursor-not-allowed bg-[#CBD5E1] text-white'
          : 'bg-[#582BE8] hover:bg-[#4419C6]'
      }`}
    >
      {busy && <Loader2 className="h-4 w-4 animate-spin" />}
      {busy ? 'Saving…' : label}
    </button>
  );
}

export function CancelActionButton({
  disabled,
  label = 'Cancel',
  onClick,
}: {
  disabled?: boolean;
  label?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="rounded-[10px] border border-[#E2E8F0] bg-white px-4 py-2.5 text-sm font-semibold text-[#1E293B] transition hover:bg-[#F8F9FD] disabled:opacity-50"
    >
      {label}
    </button>
  );
}
