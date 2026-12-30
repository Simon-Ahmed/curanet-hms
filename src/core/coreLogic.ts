export interface HolidayRow {
  id: string;
  hospital_id: string;
  holiday_date: string;
  name: string;
  blocks_routine: boolean;
  emergency_open: boolean;
}

export interface ServicePriceRow {
  id: string;
  hospital_id: string;
  service_code: string;
  service_name: string;
  category: string;
  amount_etb: number;
  effective_from: string;
}

export interface LiveInvoiceRow {
  id: string;
  hospital_id: string;
  branch_code: string;
  invoice_number: string;
  patient_id: string | null;
  patient_name: string;
  patient_mrn: string;
  appointment_id: string | null;
  service_code: string;
  service_name: string;
  subtotal_etb: number | null;
  tax_etb: number;
  amount_etb: number;
  discount_etb: number;
  waived_etb: number;
  balance_etb: number | null;
  service_date: string;
  payment_method: string;
  status: 'unpaid' | 'paid' | 'void';
  hospital_name_snapshot: string;
  logo_url_snapshot: string;
  receipt_number: string | null;
  void_reason: string | null;
  paid_at: string | null;
  created_by_name: string | null;
  created_at: string;
}

/** Returns blocking holiday row for routine appointments; emergency ('red') is ALWAYS open! */
export function findBlockingHoliday(
  holidays: HolidayRow[],
  appointmentDate: string,
  urgency: string,
): HolidayRow | null {
  if (urgency === 'red') return null;
  const target = appointmentDate.slice(0, 10);
  return holidays.find((h) => h.holiday_date.slice(0, 10) === target && h.blocks_routine) ?? null;
}

/** Resolve effective-dated tariff on a given service date (latest effective_from <= serviceDate). */
export function resolveEffectiveTariff(
  prices: ServicePriceRow[],
  serviceCode: string,
  serviceDate: string,
): ServicePriceRow | null {
  const code = serviceCode.trim().toLowerCase();
  const date = serviceDate.slice(0, 10);
  const eligible = prices
    .filter((p) => p.service_code.trim().toLowerCase() === code && p.effective_from.slice(0, 10) <= date)
    .sort((a, b) => b.effective_from.localeCompare(a.effective_from));
  return eligible[0] ?? null;
}

/** Deduplicate latest tariff code list for dropdowns (display name/category per code). */
export function listDistinctServiceTariffs(
  prices: ServicePriceRow[],
  serviceDate: string,
): Array<{ service_code: string; service_name: string; category: string; effective_amount_etb: number | null }> {
  const codes = Array.from(new Set(prices.map((p) => p.service_code.toUpperCase()))).sort();
  return codes.map((code) => {
    const active = resolveEffectiveTariff(prices, code, serviceDate);
    const anyRow = prices.find((p) => p.service_code.toUpperCase() === code);
    return {
      service_code: code,
      service_name: active?.service_name ?? anyRow?.service_name ?? code,
      category: active?.category ?? anyRow?.category ?? 'General',
      effective_amount_etb: active ? Number(active.amount_etb) : null,
    };
  });
}

export function computeInvoiceBalance(inv: Pick<LiveInvoiceRow, 'amount_etb' | 'discount_etb' | 'waived_etb'>): number {
  return Math.max(0, Number(inv.amount_etb ?? 0) - Number(inv.discount_etb ?? 0) - Number(inv.waived_etb ?? 0));
}

export function validateDiscountRequest(
  amountEtb: number,
  balanceEtb: number,
  reason: string,
): { valid: boolean; error?: string } {
  if (!Number.isFinite(amountEtb) || amountEtb <= 0) {
    return { valid: false, error: 'Enter a discount amount greater than 0 ETB.' };
  }
  if (amountEtb > balanceEtb) {
    return { valid: false, error: `Discount cannot exceed the remaining balance (${balanceEtb.toLocaleString()} ETB).` };
  }
  if (reason.trim().length < 5) {
    return { valid: false, error: 'Provide a clear reason (at least 5 characters) for the approval team.' };
  }
  return { valid: true };
}

export function computeBillingSummary(invoices: LiveInvoiceRow[]) {
  const unpaid = invoices.filter((i) => i.status === 'unpaid');
  const paid = invoices.filter((i) => i.status === 'paid');
  return {
    unpaidCount: unpaid.length,
    unpaidTotal: unpaid.reduce((s, i) => s + computeInvoiceBalance(i), 0),
    paidCount: paid.length,
    paidRevenue: paid.reduce((s, i) => s + computeInvoiceBalance(i), 0),
  };
}

export const INVOICE_STATUS_META: Record<LiveInvoiceRow['status'], { label: string; color: string; bg: string; border: string }> = {
  paid: { label: 'Paid', color: '#15803D', bg: '#F0FDF4', border: '#BBF7D0' },
  unpaid: { label: 'Unpaid', color: '#C2410C', bg: '#FFF7ED', border: '#FED7AA' },
  void: { label: 'Void', color: '#64748B', bg: '#F1F5F9', border: '#CBD5E1' },
};
