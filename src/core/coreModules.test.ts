import assert from 'node:assert/strict';
import {
  computeBillingSummary,
  computeInvoiceBalance,
  findBlockingHoliday,
  INVOICE_STATUS_META,
  listDistinctServiceTariffs,
  resolveEffectiveTariff,
  validateDiscountRequest,
  type HolidayRow,
  type LiveInvoiceRow,
  type ServicePriceRow,
} from './coreLogic.ts';

const holidays: HolidayRow[] = [
  { id: 'h1', hospital_id: 'hosp-a', holiday_date: '2027-01-07', name: 'Ethiopian Christmas', blocks_routine: true, emergency_open: true },
];

// 1. Holiday blocks routine/yellow/orange bookings, keeps emergency ('red') OPEN!
assert.equal(findBlockingHoliday(holidays, '2027-01-07', 'routine')?.name, 'Ethiopian Christmas');
assert.equal(findBlockingHoliday(holidays, '2027-01-07', 'yellow')?.name, 'Ethiopian Christmas');
assert.equal(findBlockingHoliday(holidays, '2027-01-07', 'orange')?.name, 'Ethiopian Christmas');
assert.equal(findBlockingHoliday(holidays, '2027-01-07', 'red'), null);
assert.equal(findBlockingHoliday(holidays, '2027-01-08', 'routine'), null);

// 2. Effective-dated service price (Dec 31 = 300 ETB, Jan 1 = 400 ETB!)
const prices: ServicePriceRow[] = [
  { id: 'p1', hospital_id: 'hosp-a', service_code: 'OPD_CONSULT', service_name: 'OPD Consultation', category: 'Consultation', amount_etb: 300, effective_from: '2026-01-01' },
  { id: 'p2', hospital_id: 'hosp-a', service_code: 'OPD_CONSULT', service_name: 'OPD Consultation', category: 'Consultation', amount_etb: 400, effective_from: '2027-01-01' },
  { id: 'p3', hospital_id: 'hosp-a', service_code: 'LAB_CBC', service_name: 'CBC', category: 'Laboratory', amount_etb: 250, effective_from: '2026-01-01' },
];

assert.equal(resolveEffectiveTariff(prices, 'OPD_CONSULT', '2026-12-31')?.amount_etb, 300);
assert.equal(resolveEffectiveTariff(prices, 'OPD_CONSULT', '2027-01-01')?.amount_etb, 400);
assert.equal(resolveEffectiveTariff(prices, 'OPD_CONSULT', '2025-12-31'), null);

const distinct = listDistinctServiceTariffs(prices, '2027-01-01');
assert.equal(distinct.length, 2);
assert.equal(distinct.find((d) => d.service_code === 'OPD_CONSULT')?.effective_amount_etb, 400);

// 3. Discount request validation
assert.equal(validateDiscountRequest(0, 300, 'Hardship').valid, false);
assert.equal(validateDiscountRequest(350, 300, 'Hardship').valid, false);
assert.equal(validateDiscountRequest(50, 300, 'ok').valid, false);
assert.equal(validateDiscountRequest(50, 300, 'Financial hardship waiver').valid, true);

// 4. Billing balance & summary calculations
const invoices: LiveInvoiceRow[] = [
  {
    id: 'i1', hospital_id: 'hosp-a', branch_code: 'main', invoice_number: 'INV-2026-0001',
    patient_id: 'pt1', patient_name: 'Patient One', patient_mrn: 'MRN-00001', appointment_id: null,
    service_code: 'OPD_CONSULT', service_name: 'OPD Consultation', subtotal_etb: 300, tax_etb: 0,
    amount_etb: 300, discount_etb: 50, waived_etb: 0, balance_etb: 250, service_date: '2026-12-31',
    payment_method: 'cash', status: 'unpaid', hospital_name_snapshot: 'Test Hosp', logo_url_snapshot: '',
    receipt_number: null, void_reason: null, paid_at: null, created_by_name: 'Cashier', created_at: '2026-12-31T08:00:00Z',
  },
  {
    id: 'i2', hospital_id: 'hosp-a', branch_code: 'main', invoice_number: 'INV-2027-0002',
    patient_id: 'pt2', patient_name: 'Patient Two', patient_mrn: 'MRN-00002', appointment_id: null,
    service_code: 'OPD_CONSULT', service_name: 'OPD Consultation', subtotal_etb: 400, tax_etb: 0,
    amount_etb: 400, discount_etb: 0, waived_etb: 0, balance_etb: 400, service_date: '2027-01-01',
    payment_method: 'cash', status: 'paid', hospital_name_snapshot: 'Test Hosp', logo_url_snapshot: '',
    receipt_number: 'RCP-INV-2027-0002', void_reason: null, paid_at: '2027-01-01T09:00:00Z', created_by_name: 'Cashier', created_at: '2027-01-01T08:00:00Z',
  },
];

assert.equal(computeInvoiceBalance(invoices[0]), 250);
assert.deepEqual(computeBillingSummary(invoices), {
  unpaidCount: 1,
  unpaidTotal: 250,
  paidCount: 1,
  paidRevenue: 400,
});

// 5. Semantic status colours untouched by custom brand colour
assert.equal(INVOICE_STATUS_META.paid.color, '#15803D');
assert.equal(INVOICE_STATUS_META.unpaid.color, '#C2410C');
assert.equal(INVOICE_STATUS_META.void.color, '#64748B');

console.log('ALL_CORE_LIVE_MODULE_TESTS_PASSED');
