import assert from 'node:assert/strict';
import {
  computeDiffRows,
  DIFF_COLORS,
  formatLocalAuditTime,
  maskSensitiveForViewer,
  scrubAuditSecrets,
  SEVERITY_STYLE,
  shouldTriggerLargeExportAlert,
  validateAuditExportReason,
} from './types.ts';

// 1. Recursive secret scrubbing (passwords, reset links, tokens, API keys, JWTs)
const scrubbed = scrubAuditSecrets({
  username: 'nurse.abel',
  password: 'SuperSecretPassword123!',
  temp_password: 'abc',
  reset_link: 'https://example.com/reset?token=abcdef1234567890abcdef1234567890',
  nested: {
    api_key: 'my-key',
    sbpVal: 'sbp_1234567890abcdef',
    resendVal: 're_1234567890abcdef',
    jwtVal: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.abc.def',
    safeNote: 'Updated shift schedule',
  },
  arr: [{ secret: 'hide-me', ok: 'keep-me' }],
}) as Record<string, unknown>;

assert.equal(scrubbed.username, 'nurse.abel');
assert.equal(scrubbed.password, '[REDACTED]');
assert.equal(scrubbed.temp_password, '[REDACTED]');
assert.equal(scrubbed.reset_link, '[REDACTED]');
const nested = scrubbed.nested as Record<string, unknown>;
assert.equal(nested.api_key, '[REDACTED]');
assert.equal(nested.sbpVal, '[REDACTED]');
assert.equal(nested.resendVal, '[REDACTED]');
assert.equal(nested.jwtVal, '[REDACTED]');
assert.equal(nested.safeNote, 'Updated shift schedule');
const arr = scrubbed.arr as Array<Record<string, unknown>>;
assert.equal(arr[0].secret, '[REDACTED]');
assert.equal(arr[0].ok, 'keep-me');

// 2. Sensitive value masking for non-privileged viewers shows "changed"
const masked = maskSensitiveForViewer(
  {
    full_name: 'Abel Kebede',
    phone: '+251911223344',
    national_id: '123456789012',
    fayda_fin: '123456789012',
    salary: '25000',
    diagnosis: 'Confidential',
    password_hash: 'secret',
  },
  false,
);
assert.equal(masked?.full_name, 'Abel Kebede');
assert.equal(masked?.phone, 'changed');
assert.equal(masked?.national_id, 'changed');
assert.equal(masked?.fayda_fin, 'changed');
assert.equal(masked?.salary, 'changed');
assert.equal(masked?.diagnosis, 'changed');
assert.equal(masked?.password_hash, '[REDACTED]');

const unmasked = maskSensitiveForViewer(
  { phone: '+251911223344', password_hash: 'secret' },
  true,
);
assert.equal(unmasked?.phone, '+251911223344');
assert.equal(unmasked?.password_hash, '[REDACTED]');

// 3. Old vs New value diff computation
const diffs = computeDiffRows(
  { department: 'OPD', consultation_fee: 300, phone: '0911000000' },
  { department: 'Emergency', consultation_fee: 400, phone: '0911999999' },
  false,
);
const deptDiff = diffs.find((d) => d.field === 'department');
assert.deepEqual(deptDiff, { field: 'department', oldText: 'OPD', newText: 'Emergency', changed: true });
const phoneDiff = diffs.find((d) => d.field === 'phone');
assert.equal(phoneDiff?.oldText, 'changed');
assert.equal(phoneDiff?.newText, 'changed');

const sameDiff = computeDiffRows({ a: 1 }, { a: 1 }, true);
assert.equal(sameDiff[0].changed, false);

// 4. Exact Section 5 severity & diff colours
assert.equal(SEVERITY_STYLE.info.color, '#1D4ED8');
assert.equal(SEVERITY_STYLE.change.color, '#582BE8');
assert.equal(SEVERITY_STYLE.sensitive.color, '#C2410C');
assert.equal(SEVERITY_STYLE.critical.color, '#DC2626');
assert.equal(DIFF_COLORS.oldBg, '#FEF2F2');
assert.equal(DIFF_COLORS.newBg, '#F0FDF4');

// 5. Export reason required (>= 5 chars)
assert.equal(validateAuditExportReason('').valid, false);
assert.equal(validateAuditExportReason('abc').valid, false);
assert.equal(validateAuditExportReason('    ').valid, false);
assert.equal(validateAuditExportReason('Quarterly quality audit').valid, true);

// 6. Large export alert threshold
assert.equal(shouldTriggerLargeExportAlert(249, 250), false);
assert.equal(shouldTriggerLargeExportAlert(250, 250), true);
assert.equal(shouldTriggerLargeExportAlert(500, 250), true);

// 7. Local timestamp formatting
const formatted = formatLocalAuditTime('2026-12-30T01:30:00.000Z');
assert.ok(formatted.includes('2026') && formatted.length > 8);
assert.equal(formatLocalAuditTime('not-a-date'), 'not-a-date');

console.log('ALL_MODULE5_AUDIT_TESTS_PASSED');
