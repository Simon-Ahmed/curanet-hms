export type SettingsChangeKey =
  | 'hospital_name'
  | 'logo'
  | 'brand_color'
  | 'add_branch'
  | 'deactivate_branch'
  | 'rename_department'
  | 'change_department_head'
  | 'remove_department_head'
  | 'add_beds'
  | 'bed_out_of_service'
  | 'working_hours'
  | 'add_holiday'
  | 'change_price'
  | 'payment_methods'
  | 'id_formats'
  | 'vital_limits'
  | 'lab_critical'
  | 'template';

export interface ImpactRuleSpec {
  key: SettingsChangeKey;
  label: string;
  whatUpdates: string;
  whatStaysSame: string;
  whoIsTold: string;
  danger?: boolean;
}

export const IMPACT_SPECS: Record<SettingsChangeKey, ImpactRuleSpec> = {
  hospital_name: {
    key: 'hospital_name',
    label: 'Hospital name',
    whatUpdates: 'Login page, sidebar, new receipts, reports, ID previews, patient app',
    whatStaysSame: 'Issued documents',
    whoIsTold: 'All staff',
  },
  logo: {
    key: 'logo',
    label: 'Logo',
    whatUpdates: 'Login, sidebar, new printouts, new ID cards',
    whatStaysSame: 'Printed cards',
    whoIsTold: 'Admin',
  },
  brand_color: {
    key: 'brand_color',
    label: 'Hospital colour',
    whatUpdates: 'Sidebar highlight, buttons, ID card, patient app header',
    whatStaysSame: 'Status and danger colours',
    whoIsTold: 'Nobody',
  },
  add_branch: {
    key: 'add_branch',
    label: 'Add branch',
    whatUpdates: 'Branch lists in staff, booking, stock and reports',
    whatStaysSame: 'Existing records',
    whoIsTold: 'Admin',
  },
  deactivate_branch: {
    key: 'deactivate_branch',
    label: 'Deactivate branch',
    whatUpdates: 'Hidden from new choices; staff and bookings must be moved first',
    whatStaysSame: 'Its history',
    whoIsTold: 'Affected staff and patients',
    danger: true,
  },
  rename_department: {
    key: 'rename_department',
    label: 'Rename department',
    whatUpdates: 'Staff profiles, booking, queue, reports',
    whatStaysSame: 'Signed documents',
    whoIsTold: 'Department staff',
  },
  change_department_head: {
    key: 'change_department_head',
    label: 'Change department head',
    whatUpdates: 'Pending approvals move to the new head',
    whatStaysSame: 'Past decisions',
    whoIsTold: 'Old and new head',
  },
  remove_department_head: {
    key: 'remove_department_head',
    label: 'Remove head, no replacement',
    whatUpdates: 'Workflows need another reviewer, or "No reviewer"',
    whatStaysSame: 'Completed requests',
    whoIsTold: 'Admin',
    danger: true,
  },
  add_beds: {
    key: 'add_beds',
    label: 'Add beds',
    whatUpdates: 'Bed map, occupancy figures',
    whatStaysSame: 'Past occupancy',
    whoIsTold: 'Ward staff',
  },
  bed_out_of_service: {
    key: 'bed_out_of_service',
    label: 'Bed out of service',
    whatUpdates: 'Grey on map, can’t be assigned',
    whatStaysSame: 'Previous stays',
    whoIsTold: 'Ward staff',
    danger: true,
  },
  working_hours: {
    key: 'working_hours',
    label: 'Working hours',
    whatUpdates: 'Available slots, reminders',
    whatStaysSame: 'Existing bookings, which are flagged',
    whoIsTold: 'Reception and patients',
  },
  add_holiday: {
    key: 'add_holiday',
    label: 'Add holiday',
    whatUpdates: 'Booking blocked that day',
    whatStaysSame: 'Emergency services',
    whoIsTold: 'Affected patients',
    danger: true,
  },
  change_price: {
    key: 'change_price',
    label: 'Change price',
    whatUpdates: 'New charges from the effective date',
    whatStaysSame: 'Old invoices',
    whoIsTold: 'Cashiers',
  },
  payment_methods: {
    key: 'payment_methods',
    label: 'Turn off payment method',
    whatUpdates: 'Hidden at cashier and in app',
    whatStaysSame: 'Past receipts',
    whoIsTold: 'Cashiers',
  },
  id_formats: {
    key: 'id_formats',
    label: 'MRN or staff ID format',
    whatUpdates: 'New numbers only',
    whatStaysSame: 'Existing numbers',
    whoIsTold: 'Admin',
  },
  vital_limits: {
    key: 'vital_limits',
    label: 'Vital limits',
    whatUpdates: 'New readings flagged using new limits',
    whatStaysSame: 'Old readings keep their flags',
    whoIsTold: 'Clinical staff',
  },
  lab_critical: {
    key: 'lab_critical',
    label: 'Critical lab values',
    whatUpdates: 'New results use new values; pending ones are rechecked',
    whatStaysSame: 'Released results',
    whoIsTold: 'Lab and doctors',
  },
  template: {
    key: 'template',
    label: 'Template',
    whatUpdates: 'New prints and messages',
    whatStaysSame: 'Issued documents',
    whoIsTold: 'Nobody',
  },
};

export const SETTINGS_COLORS = {
  pageBg: '#F8F9FD',
  cardBg: '#FFFFFF',
  menuSelectedBg: '#EEECFE',
  menuSelectedText: '#4419C6',
  fieldBorder: '#E2E8F0',
  fieldFocus: '#582BE8',
  error: '#DC2626',
  readOnlyBg: '#F1F5F9',
  readOnlyText: '#64748B',
  saveBg: '#582BE8',
  saveHover: '#4419C6',
  saveDisabled: '#CBD5E1',
  cancelText: '#1E293B',
  unsavedText: '#C2410C',
  unsavedBg: '#FFF7ED',
  impactText: '#1D4ED8',
  impactBg: '#EFF6FF',
  dangerText: '#DC2626',
  dangerBg: '#FEF2F2',
  successText: '#15803D',
} as const;

/** WCAG 2.1 relative luminance for #RRGGBB hex string. */
export function hexToLuminance(hex: string): number | null {
  const m = String(hex ?? '').trim().match(/^#([0-9a-fA-F]{6})$/);
  if (!m) return null;
  const raw = m[1];
  const rgb = [0, 2, 4].map((i) => {
    const v = parseInt(raw.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}

export function contrastRatioWithWhite(hex: string): number {
  const l = hexToLuminance(hex);
  if (l === null) return 0;
  return Number(((1.0 + 0.05) / (l + 0.05)).toFixed(2));
}

export function isReadableBrandColor(hex: string): { valid: boolean; ratio: number; error?: string } {
  const ratio = contrastRatioWithWhite(hex);
  if (ratio === 0) {
    return { valid: false, ratio: 0, error: 'Enter a valid 6-digit hex colour such as #582BE8.' };
  }
  if (ratio < 4.5) {
    return {
      valid: false,
      ratio,
      error: `Contrast is ${ratio}:1 with white text. Choose a darker colour (at least 4.5:1) so buttons stay readable.`,
    };
  }
  return { valid: true, ratio };
}

export interface PriceEntry {
  service_code: string;
  amount_etb: number;
  effective_from: string; // YYYY-MM-DD
  created_at?: string;
}

/** Rule #13: Dec 31 invoice stays 300 ETB; Jan 1 new charge is 400 ETB. */
export function evaluatePriceOnDate(
  prices: PriceEntry[],
  serviceCode: string,
  serviceDate: string,
): number | null {
  const target = serviceDate.slice(0, 10);
  const matching = prices
    .filter((p) => p.service_code.toLowerCase() === serviceCode.toLowerCase() && p.effective_from.slice(0, 10) <= target)
    .sort((a, b) => {
      const cmp = b.effective_from.slice(0, 10).localeCompare(a.effective_from.slice(0, 10));
      if (cmp !== 0) return cmp;
      return String(b.created_at ?? '').localeCompare(String(a.created_at ?? ''));
    });
  return matching.length > 0 ? Number(matching[0].amount_etb) : null;
}

/** Rule #13: Already-paid appointment is never charged again. */
export function canChargeAppointment(
  existingInvoices: Array<{ appointment_id: string | null; status: string }>,
  appointmentId: string,
): { allowed: boolean; reason?: string } {
  const paid = existingInvoices.find((i) => i.appointment_id === appointmentId && i.status === 'paid');
  if (paid) return { allowed: false, reason: 'This appointment is already paid and cannot be charged again.' };
  return { allowed: true };
}

export type WorkingHoursMap = Record<string, { open: string; close: string; closed: boolean }>;
const DAY_KEYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

function toMinutes(hhmm: string): number | null {
  const m = String(hhmm ?? '').match(/^(\d{2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

/** Rule #11: Flag existing bookings outside new working hours (never delete them). */
export function isBookingOutsideHours(dateStr: string, timeStr: string, hours: WorkingHoursMap): boolean {
  const d = new Date(`${dateStr.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return false;
  const rule = hours[DAY_KEYS[d.getUTCDay()]];
  if (!rule) return false;
  if (rule.closed) return true;
  const t = toMinutes(timeStr);
  const open = toMinutes(rule.open);
  const close = toMinutes(rule.close);
  if (t === null || open === null || close === null) return false;
  return t < open || t > close;
}

/** Rule #12: Holiday blocks routine bookings while Emergency (urgency='red') stays open! */
export function isHolidayBlocked(
  dateStr: string,
  urgency: string,
  holidays: Array<{ holiday_date: string; name: string; blocks_routine: boolean }>,
): { blocked: boolean; holidayName?: string } {
  if (urgency === 'red') return { blocked: false };
  const hit = holidays.find((h) => h.holiday_date.slice(0, 10) === dateStr.slice(0, 10) && h.blocks_routine);
  return hit ? { blocked: true, holidayName: hit.name } : { blocked: false };
}

/** Rule #5: Deactivating branch requires moving active staff & upcoming bookings first. */
export function canDeactivateBranch(params: {
  isMain: boolean;
  staffCount: number;
  upcomingBookings: number;
  transferToBranchCode?: string;
}): { allowed: boolean; error?: string } {
  if (params.isMain) return { allowed: false, error: 'Main campus cannot be deactivated.' };
  if ((params.staffCount > 0 || params.upcomingBookings > 0) && !params.transferToBranchCode?.trim()) {
    return {
      allowed: false,
      error: `Move ${params.staffCount} staff and ${params.upcomingBookings} upcoming booking(s) to another active branch first.`,
    };
  }
  return { allowed: true };
}

/** Rule #10: Cannot put an occupied bed out of service. */
export function canMarkBedOutOfService(status: string, outOfService: boolean): { allowed: boolean; error?: string } {
  if (outOfService && status === 'occupied') {
    return { allowed: false, error: 'Transfer the patient out of this bed before marking it out of service.' };
  }
  return { allowed: true };
}

/** Rule #15: Format generator affects NEW numbers only! */
export function formatGeneratedId(
  format: string,
  ctx: { seq: number; prefix?: string; role?: string; year?: number },
): string {
  const yr = String(ctx.year ?? new Date().getUTCFullYear());
  return format
    .replace(/\{YYYY\}/g, yr)
    .replace(/\{PREFIX\}/g, ctx.prefix ?? 'HSP')
    .replace(/\{ROLE\}/g, ctx.role ?? 'STF')
    .replace(/\{SEQ:(\d+)\}/g, (_, digits) => String(ctx.seq).padStart(Number(digits), '0'))
    .replace(/\{SEQ\}/g, String(ctx.seq));
}

/** Rule #16: Compute abnormal flags on NEW vitals using current limits (old readings untouched). */
export function evaluateVitalFlags(
  reading: { temp_c?: number; bp_systolic?: number; pulse_bpm?: number; spo2_pct?: number },
  limits: { temp_low: number; temp_high: number; bp_sys_low: number; bp_sys_high: number; pulse_low: number; pulse_high: number; spo2_low: number },
): string[] {
  const flags: string[] = [];
  if (reading.temp_c !== undefined && (reading.temp_c < limits.temp_low || reading.temp_c > limits.temp_high)) flags.push('temp');
  if (reading.bp_systolic !== undefined && (reading.bp_systolic < limits.bp_sys_low || reading.bp_systolic > limits.bp_sys_high)) flags.push('bp_sys');
  if (reading.pulse_bpm !== undefined && (reading.pulse_bpm < limits.pulse_low || reading.pulse_bpm > limits.pulse_high)) flags.push('pulse');
  if (reading.spo2_pct !== undefined && reading.spo2_pct < limits.spo2_low) flags.push('spo2');
  return flags;
}

/** Rule #17: Recheck pending lab orders only — verified/released results NEVER change! */
export function evaluateLabOrderCritical(params: {
  status: string;
  numericValue: number | null;
  lowCritical: number | null;
  highCritical: number | null;
}): { changed: boolean; flag: string | null } {
  if (params.status === 'verified') {
    return { changed: false, flag: null }; // Released results stay untouched!
  }
  if (params.numericValue === null) {
    return { changed: true, flag: 'pending_rechecked' };
  }
  const hitLow = params.lowCritical !== null && params.numericValue <= params.lowCritical;
  const hitHigh = params.highCritical !== null && params.numericValue >= params.highCritical;
  return { changed: true, flag: hitLow || hitHigh ? 'critical_recheck' : 'normal_recheck' };
}

/** Rule #7/#8: Preview pending approval rerouting. */
export function reroutePendingApprovals<T extends { status: string; department_id: string | null; reviewer_staff_id: string | null; reviewer_name: string; reviewer_status: string }>(
  requests: T[],
  departmentId: string,
  newHead: { id: string; name: string } | null,
): T[] {
  return requests.map((req) => {
    if (req.department_id !== departmentId || req.status !== 'pending') return req;
    if (newHead) {
      return { ...req, reviewer_staff_id: newHead.id, reviewer_name: newHead.name, reviewer_status: 'assigned' };
    }
    return { ...req, reviewer_staff_id: null, reviewer_name: 'No reviewer', reviewer_status: 'no_reviewer' };
  });
}

export function buildImpactSummaryLine(counts: { staff?: number; appointments?: number; pendingApprovals?: number; pendingLabs?: number; oldInvoices?: number; beds?: number }): string {
  const parts: string[] = [];
  if (counts.staff !== undefined) parts.push(`${counts.staff} staff`);
  if (counts.appointments !== undefined) parts.push(`${counts.appointments} appointments`);
  if (counts.pendingApprovals !== undefined) parts.push(`${counts.pendingApprovals} pending approvals`);
  if (counts.pendingLabs !== undefined) parts.push(`${counts.pendingLabs} pending lab orders`);
  if (counts.oldInvoices !== undefined) parts.push(`${counts.oldInvoices} existing invoices`);
  if (counts.beds !== undefined) parts.push(`${counts.beds} beds`);
  return parts.length > 0 ? `Affects ${parts.join(' and ')}` : 'Applies immediately across CuraNet';
}

export function renderTemplatePreview(body: string, vars: Record<string, string>): string {
  return body.replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] ?? `{{${k}}}`);
}
