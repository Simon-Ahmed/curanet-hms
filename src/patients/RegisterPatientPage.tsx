import { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Baby,
  CheckCircle2,
  Copy,
  CreditCard,
  KeyRound,
  Mail,
  MessageSquare,
  Printer,
  RefreshCw,
  Search,
  Siren,
  UserPlus,
} from 'lucide-react';
import type { OnboardingConfiguration } from '../lib/onboarding/types';
import { callPatientAdmin, lookupPatientByFaydaFin, sendPatientInvite } from './patientsApi';
import {
  buildAmharicInviteSmsPreview,
  MODULE6_COLORS,
  PAYER_LABELS,
  validateFaydaFin,
  validateOptionalEmail,
  type FinPortalLookupResult,
  type MatchCandidate,
  type PatientInviteResult,
  type PatientRecordM6,
  type PayerType,
  type RegistrationRoute,
} from './types';

function statusBadge(status: 'none' | 'sent' | 'failed' | 'not_configured', emptyLabel: string) {
  if (status === 'sent') return { label: 'Sent', color: MODULE6_COLORS.active, bg: '#F0FDF4', border: '#BBF7D0' };
  if (status === 'not_configured') return { label: 'Not configured', color: MODULE6_COLORS.unverified, bg: '#FFF7ED', border: '#FED7AA' };
  if (status === 'failed') return { label: 'Failed', color: MODULE6_COLORS.rejected, bg: '#FEF2F2', border: '#FECACA' };
  return { label: emptyLabel, color: MODULE6_COLORS.notLinked, bg: '#F1F5F9', border: '#CBD5E1' };
}

export default function RegisterPatientPage({
  hospitalId,
  hospitalName,
  liveLogoUrl,
  brandColor,
  defaultBranchId,
  config,
  mode,
  motherPatient,
  existingPatients,
  onBack,
  onSaved,
  onPrintCard,
}: {
  hospitalId: string;
  hospitalName: string;
  liveLogoUrl?: string;
  brandColor?: string;
  defaultBranchId: string;
  config: OnboardingConfiguration;
  mode: RegistrationRoute;
  motherPatient?: PatientRecordM6 | null;
  existingPatients: PatientRecordM6[];
  onBack: () => void;
  onSaved: (patient: PatientRecordM6) => void;
  onPrintCard: (patient: PatientRecordM6) => void;
}) {
  const isEmergency = mode === 'emergency';
  const isNewborn = mode === 'newborn';
  const accent = /^#[0-9a-fA-F]{6}$/.test(brandColor ?? '') ? String(brandColor) : MODULE6_COLORS.primary;
  const depts = config.organization?.departments ?? [];

  const [step, setStep] = useState<'search' | 'form' | 'done'>(mode === 'reception' ? 'search' : 'form');
  const [finQuery, setFinQuery] = useState('');
  const [finLookupBusy, setFinLookupBusy] = useState(false);
  const [finLookupResult, setFinLookupResult] = useState<FinPortalLookupResult | null>(null);
  const [loadedFromSource, setLoadedFromSource] = useState<'mobile_app' | 'patient_account' | null>(null);
  const [mobileAppUserId, setMobileAppUserId] = useState<string | null>(null);
  const [preSearch, setPreSearch] = useState('');
  const [clientRequestId] = useState(() => `reg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  // Form fields (8 sections + email + app invitation!)
  const [firstName, setFirstName] = useState(isNewborn && motherPatient ? `Baby of ${motherPatient.first_name || motherPatient.full_name}` : '');
  const [fatherName, setFatherName] = useState('');
  const [grandfatherName, setGrandfatherName] = useState('');
  const [fullNameAmharic, setFullNameAmharic] = useState('');
  const [sex, setSex] = useState<'Female' | 'Male'>('Female');
  const [birthDate, setBirthDate] = useState(isNewborn ? new Date().toISOString().slice(0, 10) : '');
  const [birthDateEstimated, setBirthDateEstimated] = useState(isEmergency);
  const [ageEstimate, setAgeEstimate] = useState(isNewborn ? '0' : '');
  const [photoUrl, setPhotoUrl] = useState('');

  const [phone, setPhone] = useState(isNewborn && motherPatient ? motherPatient.phone : '');
  const [email, setEmail] = useState(isNewborn && motherPatient ? motherPatient.email ?? '' : '');
  const [region, setRegion] = useState(isNewborn && motherPatient ? motherPatient.region : '');
  const [subcityZone, setSubcityZone] = useState(isNewborn && motherPatient ? motherPatient.subcity_zone : '');
  const [woreda, setWoreda] = useState(isNewborn && motherPatient ? motherPatient.woreda : '');
  const [kebele, setKebele] = useState('');
  const [houseNumber, setHouseNumber] = useState('');

  const [idType, setIdType] = useState<'none' | 'fayda_fin' | 'passport'>('none');
  const [faydaFin, setFaydaFin] = useState('');
  const [passportNumber, setPassportNumber] = useState('');

  const [emergencyContactName, setEmergencyContactName] = useState(isNewborn && motherPatient ? motherPatient.full_name : '');
  const [emergencyContactRelation, setEmergencyContactRelation] = useState(isNewborn ? 'Mother' : '');
  const [emergencyContactPhone, setEmergencyContactPhone] = useState(isNewborn && motherPatient ? motherPatient.phone : '');

  const [payerType, setPayerType] = useState<PayerType>(isNewborn && motherPatient ? motherPatient.payer_type : 'self');
  const [payerNumber, setPayerNumber] = useState(isNewborn && motherPatient ? motherPatient.payer_number : '');
  const [payerExpiry, setPayerExpiry] = useState('');

  const [preferredLanguage, setPreferredLanguage] = useState('am');
  const [disabilityNotes, setDisabilityNotes] = useState('');
  const [needsInterpreter, setNeedsInterpreter] = useState(false);

  const [consentDataUse, setConsentDataUse] = useState(true);
  const [sendInvite, setSendInvite] = useState(!isEmergency);
  const [department, setDepartment] = useState(isEmergency ? 'Emergency' : isNewborn ? 'Maternity' : depts[0]?.name ?? 'Outpatient');

  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedLabel, setCopiedLabel] = useState<string | null>(null);
  const [dupCandidates, setDupCandidates] = useState<MatchCandidate[] | null>(null);

  const [savedPatient, setSavedPatient] = useState<PatientRecordM6 | null>(null);
  const [inviteResult, setInviteResult] = useState<PatientInviteResult | null>(null);

  const copyText = (text: string, label: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedLabel(label);
    setTimeout(() => setCopiedLabel((cur) => (cur === label ? null : cur)), 2500);
  };

  const preMatches = preSearch.trim().length < 2
    ? []
    : existingPatients.filter((p) => {
        const q = preSearch.trim().toLowerCase();
        return (
          p.full_name.toLowerCase().includes(q) ||
          p.mrn.toLowerCase().includes(q) ||
          (p.phone ?? '').toLowerCase().includes(q) ||
          (p.email ?? '').toLowerCase().includes(q) ||
          (p.fayda_fin ?? '').includes(q)
        );
      }).slice(0, 6);

  const smsPreview = buildAmharicInviteSmsPreview({
    hospitalName,
    mrn: savedPatient?.mrn ?? 'MRN-NEW',
    downloadUrl: inviteResult?.downloadUrl,
  });

  const handleLookupFin = async () => {
    const digits = finQuery.replace(/\D/g, '').slice(0, 12);
    setError(null);
    setFinLookupResult(null);
    if (digits.length !== 12) {
      setError('Enter the 12-digit National ID (Fayda FIN) to look up.');
      return;
    }
    setFinLookupBusy(true);
    try {
      const res = await lookupPatientByFaydaFin(hospitalId, digits);
      setFinLookupResult(res);
      if (!res.found) {
        setIdType('fayda_fin');
        setFaydaFin(digits);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not look up National ID right now.');
    } finally {
      setFinLookupBusy(false);
    }
  };

  const applyFetchedPrefill = (res: FinPortalLookupResult) => {
    const p = res.prefill;
    if (!p) return;
    setFirstName(p.firstName || '');
    setFatherName(p.fatherName || '');
    setGrandfatherName(p.grandfatherName || '');
    setFullNameAmharic(p.fullNameAmharic || '');
    if (p.sex === 'Male' || p.sex === 'Female') setSex(p.sex);
    setBirthDate(p.birthDate || '');
    setBirthDateEstimated(Boolean(p.birthDateEstimated));
    setPhone(p.phone || '');
    setEmail(p.email || '');
    setRegion(p.region || '');
    setSubcityZone(p.subcityZone || '');
    setWoreda(p.woreda || '');
    setKebele(p.kebele || '');
    setHouseNumber(p.houseNumber || '');
    setIdType('fayda_fin');
    setFaydaFin(p.faydaFin || finQuery.replace(/\D/g, '').slice(0, 12));
    setPassportNumber(p.passportNumber || '');
    setEmergencyContactName(p.emergencyContactName || '');
    setEmergencyContactRelation(p.emergencyContactRelation || '');
    setEmergencyContactPhone(p.emergencyContactPhone || '');
    setPayerType(p.payerType || 'self');
    setPayerNumber(p.payerNumber || '');
    setPayerExpiry(p.payerExpiry || '');
    setPreferredLanguage(p.preferredLanguage || 'am');
    setDisabilityNotes(p.disabilityNotes || '');
    setNeedsInterpreter(Boolean(p.needsInterpreter));
    setMobileAppUserId(res.source === 'mobile_app' ? (res.mobileAppUserId ?? null) : null);
    setLoadedFromSource(res.source === 'mobile_app' ? 'mobile_app' : 'patient_account');
    setSendInvite(res.source !== 'mobile_app');
    setStep('form');
  };

  const handleSubmit = async (allowPossibleDuplicate = false) => {
    setError(null);
    if (!isEmergency) {
      if (!firstName.trim() || !fatherName.trim()) {
        setError('First name and father\'s name are required.');
        return;
      }
      if (!birthDate && !ageEstimate.trim()) {
        setError('Enter birth date or an estimated age.');
        return;
      }
    }
    const emailCheck = validateOptionalEmail(email);
    if (!emailCheck.valid) {
      setError(emailCheck.error ?? 'Invalid email address.');
      return;
    }
    if (idType === 'fayda_fin' && faydaFin.trim()) {
      const finCheck = validateFaydaFin(faydaFin);
      if (!finCheck.valid) {
        setError(finCheck.error ?? 'Invalid Fayda FIN.');
        return;
      }
    }

    setBusy(true);
    try {
      const res = await callPatientAdmin<{
        patient?: PatientRecordM6;
        invite?: PatientInviteResult | null;
        duplicateWarning?: boolean;
        candidates?: MatchCandidate[];
      }>({
        action: 'register_patient',
        hospitalId,
        branchId: defaultBranchId,
        clientRequestId,
        route: isEmergency ? 'emergency' : isNewborn ? 'newborn' : 'reception',
        motherPatientId: motherPatient?.id ?? null,
        firstName: firstName.trim(),
        fatherName: fatherName.trim(),
        grandfatherName: grandfatherName.trim(),
        fullNameAmharic: fullNameAmharic.trim(),
        sex,
        birthDate: birthDate || null,
        birthDateEstimated,
        ageYears: ageEstimate.trim() ? Number(ageEstimate) : undefined,
        photoUrl: photoUrl.trim(),
        phone: phone.trim(),
        email: email.trim().toLowerCase(),
        region,
        subcityZone,
        woreda,
        kebele,
        houseNumber,
        faydaFin: idType === 'fayda_fin' ? faydaFin.trim() : '',
        passportNumber: idType === 'passport' ? passportNumber.trim() : '',
        emergencyContactName,
        emergencyContactRelation,
        emergencyContactPhone,
        payerType,
        payerNumber,
        payerExpiry: payerExpiry || null,
        preferredLanguage,
        disabilityNotes,
        needsInterpreter,
        consentDataUse,
        sendInvite,
        includeActivationCode: sendInvite,
        department,
        allowPossibleDuplicate,
        ...(mobileAppUserId ? { mobileAppUserId } : {}),
      });

      if (res.duplicateWarning) {
        setDupCandidates(res.candidates ?? []);
        return;
      }
      if (res.patient) {
        setSavedPatient(res.patient);
        setInviteResult(res.invite ?? null);
        setStep('done');
        onSaved(res.patient);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Registration failed. Retry is safe — it will not create a duplicate MRN.');
    } finally {
      setBusy(false);
    }
  };

  const handleResendInvite = async () => {
    if (!savedPatient) return;
    setResending(true);
    setError(null);
    try {
      const res = await sendPatientInvite(hospitalId, savedPatient.id, {
        email: savedPatient.email || email.trim().toLowerCase(),
        phone: savedPatient.phone || phone.trim(),
        includeActivationCode: true,
      });
      setInviteResult(res.invite);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not resend invitation.');
    } finally {
      setResending(false);
    }
  };

  const resetForAnother = () => {
    setSavedPatient(null);
    setInviteResult(null);
    setDupCandidates(null);
    setError(null);
    setFirstName('');
    setFatherName('');
    setGrandfatherName('');
    setFullNameAmharic('');
    setBirthDate('');
    setAgeEstimate('');
    setPhone('');
    setEmail('');
    setFaydaFin('');
    setFinQuery('');
    setFinLookupResult(null);
    setLoadedFromSource(null);
    setMobileAppUserId(null);
    setPassportNumber('');
    setStep(mode === 'reception' ? 'search' : 'form');
  };

  return (
    <div className="space-y-5" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      {/* Live-branded full-page header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] text-[#1E293B] hover:bg-[#F1F5F9]"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          {liveLogoUrl && (
            <img src={liveLogoUrl} alt={hospitalName} className="h-9 w-9 rounded-lg object-contain" />
          )}
          <div>
            <h1 className="flex items-center gap-2 text-lg font-bold text-[#16132b]">
              {isEmergency ? (
                <><Siren className="h-5 w-5 text-[#DC2626]" /> Emergency Patient Registration</>
              ) : isNewborn ? (
                <><Baby className="h-5 w-5 text-[#1D4ED8]" /> Register Newborn — {motherPatient?.full_name}</>
              ) : (
                <><UserPlus className="h-5 w-5" style={{ color: accent }} /> Register New Patient</>
              )}
            </h1>
            <p className="text-xs text-[#64748B]">
              {hospitalName} · Issues a unique MRN and sends an email app-download invite &amp; Amharic SMS when provided.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 text-[11px] font-semibold">
          {(['search', 'form', 'done'] as const).filter((s) => mode === 'reception' || s !== 'search').map((s, idx) => (
            <span
              key={s}
              className={`rounded-full px-3 py-1 ${step === s ? 'text-white' : 'bg-[#F1F5F9] text-[#64748B]'}`}
              style={step === s ? { backgroundColor: isEmergency ? MODULE6_COLORS.emergency : accent } : undefined}
            >
              {idx + 1}. {s === 'search' ? 'Search first' : s === 'form' ? 'Patient details' : 'Invite & MRN'}
            </span>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs font-medium text-[#DC2626]">
          {error}
        </div>
      )}

      {/* STEP 1 — NATIONAL ID (FAYDA FIN) FIRST */}
      {step === 'search' && (
        <div className="mx-auto max-w-3xl space-y-5 rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-sm">
          {/* Primary: 12-digit National ID (Fayda FIN) Lookup */}
          <div className="space-y-3 rounded-2xl border-2 border-[#DDD6FE] bg-[#F6F5FF] p-5">
            <div className="flex items-start gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white" style={{ backgroundColor: accent }}>
                <CreditCard className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-base font-bold text-[#16132b]">1. Look up National ID (Fayda FIN) first</h2>
                <p className="mt-0.5 text-xs text-[#475569]">
                  If the patient already registered here or in the CuraNet app, enter their 12-digit Fayda FIN to fetch their details automatically.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <input
                value={finQuery}
                onChange={(e) => {
                  setFinQuery(e.target.value.replace(/\D/g, '').slice(0, 12));
                  setFinLookupResult(null);
                  setError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && finQuery.length === 12) void handleLookupFin();
                }}
                placeholder="Enter 12-digit Fayda FIN (e.g. 123456789012)"
                className="min-w-[240px] flex-1 rounded-xl border border-[#CBD5E1] bg-white px-4 py-2.5 font-mono text-sm tracking-wider focus:border-[#582BE8] focus:outline-none"
                maxLength={12}
              />
              <button
                type="button"
                disabled={finLookupBusy || finQuery.length !== 12}
                onClick={() => void handleLookupFin()}
                className="inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-xs font-semibold text-white disabled:opacity-50"
                style={{ backgroundColor: accent }}
              >
                <Search className="h-3.5 w-3.5" />
                {finLookupBusy ? 'Searching…' : 'Look up National ID'}
              </button>
            </div>

            {/* Already registered at THIS hospital */}
            {finLookupResult?.found && finLookupResult.source === 'this_hospital' && finLookupResult.patient && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#FED7AA] bg-[#FFF7ED] px-4 py-3 text-xs">
                <div>
                  <p className="font-bold text-[#16132b]">
                    Already registered at {hospitalName}: {finLookupResult.patient.full_name}{' '}
                    <span className="font-mono text-[#582BE8]">({finLookupResult.patient.mrn})</span>
                  </p>
                  <p className="text-[#9A3412]">
                    {finLookupResult.patient.sex} · {finLookupResult.patient.age_years}y · {finLookupResult.patient.phone || 'No phone'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onBack}
                  className="rounded-lg border border-[#FED7AA] bg-white px-3 py-1.5 font-semibold text-[#C2410C]"
                >
                  Open existing patient
                </button>
              </div>
            )}

            {/* Found in CuraNet Mobile App / Central Portal account */}
            {finLookupResult?.found && finLookupResult.source !== 'this_hospital' && finLookupResult.prefill && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-3 text-xs">
                <div>
                  <p className="font-bold text-[#15803D]">
                    Found CuraNet registration via National ID ({finLookupResult.source === 'mobile_app' ? 'Mobile App' : 'Central Account'})
                  </p>
                  <p className="mt-0.5 font-semibold text-[#16132b]">
                    {finLookupResult.prefill.fullName} · {finLookupResult.prefill.sex || '—'} · {finLookupResult.prefill.birthDate || '—'}
                  </p>
                  <p className="text-[#475569]">
                    {finLookupResult.prefill.phone || 'No phone'}
                    {finLookupResult.prefill.email ? ` · ${finLookupResult.prefill.email}` : ''}
                    {finLookupResult.prefill.region ? ` · ${finLookupResult.prefill.region}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => applyFetchedPrefill(finLookupResult)}
                  className="rounded-lg bg-[#15803D] px-4 py-2 font-semibold text-white"
                >
                  Fetch details &amp; continue
                </button>
              </div>
            )}

            {/* Not found — pre-fills FIN into the new registration form */}
            {finLookupResult && !finLookupResult.found && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2E8F0] bg-white px-4 py-3 text-xs">
                <div className="text-[#475569]">
                  <p className="font-semibold text-[#16132b]">No record found yet for FIN {finQuery}</p>
                  {finLookupResult.mobileLookupUnreachable ? (
                    <p className="text-[#C2410C]">Could not reach the mobile app lookup server. You can still register manually below.</p>
                  ) : !finLookupResult.mobileLookupConfigured ? (
                    <p className="text-[#64748B]">Checked {hospitalName} &amp; central accounts (mobile bridge URL not set yet).</p>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIdType('fayda_fin');
                    setFaydaFin(finQuery);
                    setStep('form');
                  }}
                  className="rounded-lg px-3.5 py-2 font-semibold text-white"
                  style={{ backgroundColor: accent }}
                >
                  Register with this ID
                </button>
              </div>
            )}
          </div>

          {/* Secondary: Search without National ID */}
          <div className="space-y-3 border-t border-[#E2E8F0] pt-4">
            <div>
              <h3 className="text-sm font-bold text-[#16132b]">2. No National ID? Search by name, MRN, phone, or email</h3>
              <p className="mt-0.5 text-xs text-[#64748B]">
                Always check existing hospital records before issuing a new MRN.
              </p>
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
              <input
                value={preSearch}
                onChange={(e) => setPreSearch(e.target.value)}
                placeholder="Type name, MRN, phone, or email…"
                className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] py-2.5 pl-10 pr-4 text-sm focus:border-[#582BE8] focus:outline-none"
              />
            </div>
            {preMatches.length > 0 && (
              <div className="space-y-2">
                {preMatches.map((m) => (
                  <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#FED7AA] bg-[#FFF7ED] px-4 py-3 text-xs">
                    <div>
                      <p className="font-bold text-[#16132b]">{m.full_name} <span className="font-mono text-[#582BE8]">({m.mrn})</span></p>
                      <p className="text-[#9A3412]">{m.sex} · {m.age_years}y · {m.phone || 'No phone'}{m.email ? ` · ${m.email}` : ''}</p>
                    </div>
                    <button type="button" onClick={onBack} className="rounded-lg border border-[#FED7AA] bg-white px-3 py-1.5 font-semibold text-[#C2410C]">
                      Open existing
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={onBack} className="rounded-xl border border-[#E2E8F0] px-4 py-2 text-xs font-semibold text-[#1E293B]">
              Cancel
            </button>
            <button
              type="button"
              onClick={() => setStep('form')}
              className="rounded-xl px-5 py-2.5 text-xs font-semibold text-white"
              style={{ backgroundColor: accent }}
            >
              No match — continue to registration
            </button>
          </div>
        </div>
      )}

      {/* STEP 2 — FULL 8-SECTION FORM + EMAIL + AMHARIC SMS INVITE */}
      {step === 'form' && (
        <div className="grid gap-5 lg:grid-cols-3">
          <div className="space-y-5 lg:col-span-2">
            {loadedFromSource && (
              <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-3 text-xs text-[#15803D]">
                <span className="font-semibold">
                  Loaded patient details via National ID ({loadedFromSource === 'mobile_app' ? 'CuraNet Mobile App' : 'Central Account'}). Verify with the patient&apos;s physical ID before saving.
                </span>
              </div>
            )}
            {dupCandidates && (
              <div className="space-y-2 rounded-2xl border border-[#FED7AA] bg-[#FFF7ED] p-4 text-xs">
                <p className="flex items-center gap-1.5 font-bold text-[#C2410C]">
                  <AlertTriangle className="h-4 w-4" /> Possible duplicate record found
                </p>
                {dupCandidates.map((c) => (
                  <p key={c.id} className="text-[#7C2D12]">
                    {c.full_name} ({c.mrn}) — matched on {c.matchReasons.join(', ')}
                    {c.phoneOnly ? ' (phone only — families often share phones)' : ''}
                  </p>
                ))}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSubmit(true)}
                  className="rounded-lg bg-[#C2410C] px-3 py-1.5 font-semibold text-white"
                >
                  Confirm different person &amp; register anyway
                </button>
              </div>
            )}

            {/* Identity */}
            <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
              <h2 className="mb-3 text-sm font-bold text-[#16132b]">1. Identity</h2>
              <div className="grid gap-3 sm:grid-cols-2 text-xs">
                <input value={firstName} onChange={(e) => setFirstName(e.target.value)} placeholder={isEmergency ? 'First name (optional)' : 'First name *'} className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2" />
                <input value={fatherName} onChange={(e) => setFatherName(e.target.value)} placeholder={isEmergency ? 'Father\'s name (optional)' : 'Father\'s name *'} className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2" />
                <input value={grandfatherName} onChange={(e) => setGrandfatherName(e.target.value)} placeholder="Grandfather's name" className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2" />
                <input value={fullNameAmharic} onChange={(e) => setFullNameAmharic(e.target.value)} placeholder="ሙሉ ስም በአማርኛ (Amharic name)" className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2" />
                <select value={sex} onChange={(e) => setSex(e.target.value as 'Female' | 'Male')} className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2">
                  <option value="Female">Female</option>
                  <option value="Male">Male</option>
                </select>
                <input value={photoUrl} onChange={(e) => setPhotoUrl(e.target.value)} placeholder="Photo URL (optional)" className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2" />
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[#64748B]">Date of birth {isEmergency ? '(optional)' : '*'}</label>
                  <input type="date" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2" />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[#64748B]">Or estimated age (years)</label>
                  <input type="number" min={0} max={130} value={ageEstimate} onChange={(e) => { setAgeEstimate(e.target.value); setBirthDateEstimated(true); }} placeholder="e.g. 28" className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2" />
                </div>
              </div>
            </section>

            {/* Contact (Phone + Email) */}
            <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
              <h2 className="mb-1 text-sm font-bold text-[#16132b]">2. Contact &amp; Address</h2>
              <p className="mb-3 text-[11px] text-[#64748B]">Neither phone nor email blocks registration — fill whichever the patient has.</p>
              <div className="grid gap-3 sm:grid-cols-2 text-xs">
                <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone (09/07... or +251...) — for Amharic SMS" className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2" />
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email (for app download invite link)" className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2" />
                <input value={region} onChange={(e) => setRegion(e.target.value)} placeholder="Region" className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2" />
                <input value={subcityZone} onChange={(e) => setSubcityZone(e.target.value)} placeholder="Sub-city / Zone" className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2" />
                <input value={woreda} onChange={(e) => setWoreda(e.target.value)} placeholder="Woreda" className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2" />
                <div className="grid grid-cols-2 gap-2">
                  <input value={kebele} onChange={(e) => setKebele(e.target.value)} placeholder="Kebele" className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2" />
                  <input value={houseNumber} onChange={(e) => setHouseNumber(e.target.value)} placeholder="House #" className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2" />
                </div>
              </div>
            </section>

            {/* ID, Emergency, Payer, Access */}
            <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
              <h2 className="mb-3 text-sm font-bold text-[#16132b]">3. ID, Emergency Contact &amp; Payer</h2>
              <div className="grid gap-3 sm:grid-cols-2 text-xs">
                <select value={idType} onChange={(e) => setIdType(e.target.value as 'none' | 'fayda_fin' | 'passport')} className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2">
                  <option value="none">No ID provided</option>
                  <option value="fayda_fin">Fayda FIN (12 digits)</option>
                  <option value="passport">Passport number</option>
                </select>
                {idType === 'fayda_fin' ? (
                  <input value={faydaFin} onChange={(e) => setFaydaFin(e.target.value.replace(/\D/g, '').slice(0, 12))} placeholder="12-digit Fayda FIN" className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2" />
                ) : idType === 'passport' ? (
                  <input value={passportNumber} onChange={(e) => setPassportNumber(e.target.value)} placeholder="Passport number" className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2" />
                ) : (
                  <select value={department} onChange={(e) => setDepartment(e.target.value)} className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2">
                    <option value="Outpatient">Outpatient</option>
                    <option value="Emergency">Emergency</option>
                    <option value="Maternity">Maternity</option>
                    {depts.map((d) => <option key={d.id} value={d.name}>{d.name}</option>)}
                  </select>
                )}
                <input value={emergencyContactName} onChange={(e) => setEmergencyContactName(e.target.value)} placeholder="Emergency contact name" className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2" />
                <input value={emergencyContactPhone} onChange={(e) => setEmergencyContactPhone(e.target.value)} placeholder="Emergency phone" className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2" />
                <input value={emergencyContactRelation} onChange={(e) => setEmergencyContactRelation(e.target.value)} placeholder="Relationship (e.g. Spouse, Parent)" className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2" />
                <select value={payerType} onChange={(e) => setPayerType(e.target.value as PayerType)} className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2">
                  {Object.entries(PAYER_LABELS).map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
                </select>
                {payerType !== 'self' && (
                  <>
                    <input value={payerNumber} onChange={(e) => setPayerNumber(e.target.value)} placeholder="Insurance / scheme number" className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2" />
                    <input type="date" value={payerExpiry} onChange={(e) => setPayerExpiry(e.target.value)} className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2" />
                  </>
                )}
                <select value={preferredLanguage} onChange={(e) => setPreferredLanguage(e.target.value)} className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2">
                  <option value="am">Amharic (አማርኛ)</option>
                  <option value="en">English</option>
                  <option value="om">Afaan Oromo</option>
                  <option value="ti">Tigrigna</option>
                </select>
                <input value={disabilityNotes} onChange={(e) => setDisabilityNotes(e.target.value)} placeholder="Access / disability notes" className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] px-3 py-2" />
                <label className="flex items-center gap-2 text-[#334155]">
                  <input type="checkbox" checked={needsInterpreter} onChange={(e) => setNeedsInterpreter(e.target.checked)} /> Needs interpreter
                </label>
                <label className="flex items-center gap-2 text-[#334155]">
                  <input type="checkbox" checked={consentDataUse} onChange={(e) => setConsentDataUse(e.target.checked)} /> Consents to care &amp; data use
                </label>
              </div>
            </section>
          </div>

          {/* RIGHT SIDEBAR: App Download Invitation Preview */}
          <aside className="space-y-4">
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm text-xs space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[#16132b]">CuraNet App Invitation</h3>
                  <p className="mt-0.5 text-[11px] text-[#64748B]">Sent automatically after registration when email or phone is entered.</p>
                </div>
                <input
                  type="checkbox"
                  checked={sendInvite}
                  disabled={isEmergency}
                  onChange={(e) => setSendInvite(e.target.checked)}
                  className="mt-1 h-4 w-4 accent-[#582BE8]"
                />
              </div>

              <div className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] p-3 space-y-1.5">
                <p className="flex items-center gap-1.5 font-semibold text-[#1E293B]">
                  <Mail className="h-3.5 w-3.5" style={{ color: accent }} /> Email invitation
                </p>
                <p className="text-[11px] text-[#64748B]">
                  {email.trim()
                    ? `Sends download link & sign-up instructions to ${email.trim()}.`
                    : 'Add an email address to send the app download invite link.'}
                </p>
              </div>

              <div className="rounded-xl border border-[#E2E8F0] bg-[#F8F9FD] p-3 space-y-1.5">
                <p className="flex items-center gap-1.5 font-semibold text-[#1E293B]">
                  <MessageSquare className="h-3.5 w-3.5 text-[#15803D]" /> Amharic SMS preview
                </p>
                <p className="rounded-lg bg-white p-2.5 text-[11px] leading-relaxed text-[#1E293B] border border-[#E2E8F0]">
                  {smsPreview}
                </p>
                <p className="text-[10px] text-[#64748B]">
                  Sent automatically via AfroMessage/Twilio if configured in Supabase — otherwise copyable right after saving.
                </p>
              </div>

              <div className="flex flex-col gap-2 pt-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSubmit(false)}
                  className="w-full rounded-xl py-2.5 text-sm font-semibold text-white"
                  style={{ backgroundColor: isEmergency ? MODULE6_COLORS.emergency : accent }}
                >
                  {busy ? 'Registering & sending invite…' : isEmergency ? 'Register Emergency (TMP MRN)' : 'Register & Send App Invite'}
                </button>
                <button
                  type="button"
                  onClick={onBack}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-white py-2 text-xs font-semibold text-[#1E293B]"
                >
                  Cancel
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* STEP 3 — CONFIRMATION & INVITATION RECEIPT PAGE */}
      {step === 'done' && savedPatient && (
        <div className="mx-auto max-w-3xl space-y-4">
          <div className="rounded-2xl border border-[#BBF7D0] bg-[#F0FDF4] p-6 text-center">
            <CheckCircle2 className="mx-auto h-10 w-10 text-[#15803D]" />
            <h2 className="mt-2 text-lg font-bold text-[#16132b]">{savedPatient.full_name} registered</h2>
            <p className="mt-1 font-mono text-base font-bold" style={{ color: accent }}>MRN: {savedPatient.mrn}</p>
            <p className="mt-1 text-xs text-[#475569]">
              Saved at {hospitalName} · {savedPatient.phone || 'No phone'}{savedPatient.email ? ` · ${savedPatient.email}` : ''}
            </p>
          </div>

          {inviteResult && (
            <div className="grid gap-4 md:grid-cols-2 text-xs">
              {/* Email Invite Status */}
              {(() => {
                const badge = statusBadge(inviteResult.emailStatus, 'No email');
                return (
                  <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-2.5 shadow-sm">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 font-bold text-[#16132b]"><Mail className="h-4 w-4" /> Email invitation</span>
                      <span className="rounded-full border px-2.5 py-0.5 text-[10px] font-bold" style={{ color: badge.color, backgroundColor: badge.bg, borderColor: badge.border }}>
                        {badge.label}
                      </span>
                    </div>
                    <p className="text-[#475569]">
                      {inviteResult.emailStatus === 'sent'
                        ? `Sent app download & sign-up link to ${savedPatient.email}.`
                        : inviteResult.emailStatus === 'none'
                          ? 'No email was entered. You can add one later and resend.'
                          : inviteResult.emailMessage || 'Email could not be sent.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => copyText(inviteResult.downloadUrl, 'link')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] px-3 py-1.5 font-semibold text-[#1E293B]"
                    >
                      <Copy className="h-3.5 w-3.5" /> {copiedLabel === 'link' ? 'Copied!' : 'Copy download link'}
                    </button>
                  </div>
                );
              })()}

              {/* Amharic SMS Status */}
              {(() => {
                const badge = statusBadge(inviteResult.smsStatus, 'No phone');
                const smsHref = savedPatient.phone
                  ? `sms:${encodeURIComponent(savedPatient.phone)}?body=${encodeURIComponent(inviteResult.amharicSmsText)}`
                  : null;
                return (
                  <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-2.5 shadow-sm">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 font-bold text-[#16132b]"><MessageSquare className="h-4 w-4 text-[#15803D]" /> Amharic SMS</span>
                      <span className="rounded-full border px-2.5 py-0.5 text-[10px] font-bold" style={{ color: badge.color, backgroundColor: badge.bg, borderColor: badge.border }}>
                        {badge.label}
                      </span>
                    </div>
                    {inviteResult.smsMessage && <p className="text-[11px] text-[#C2410C]">{inviteResult.smsMessage}</p>}
                    <div className="rounded-lg border border-[#E2E8F0] bg-[#F8F9FD] p-2.5 text-[11px] leading-relaxed text-[#1E293B]">
                      {inviteResult.amharicSmsText}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => copyText(inviteResult.amharicSmsText, 'sms')}
                        className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold text-white"
                        style={{ backgroundColor: accent }}
                      >
                        <Copy className="h-3.5 w-3.5" /> {copiedLabel === 'sms' ? 'Copied!' : 'Copy Amharic SMS'}
                      </button>
                      {smsHref && (
                        <a href={smsHref} className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] px-3 py-1.5 font-semibold text-[#1E293B]">
                          Open SMS app
                        </a>
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {inviteResult?.activationCode && (
            <div className="rounded-2xl border border-[#BFDBFE] bg-[#EFF6FF] p-5 text-xs">
              <p className="flex items-center gap-1.5 font-bold text-[#1D4ED8]">
                <KeyRound className="h-4 w-4" /> One-time activation code (optional — stored hashed, shown once)
              </p>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white px-4 py-3 font-mono text-xl font-bold tracking-widest text-[#16132b]">
                <span>{inviteResult.activationCode}</span>
                <button
                  type="button"
                  onClick={() => copyText(inviteResult.activationCode!, 'code')}
                  className="rounded-lg bg-[#EEECFE] px-3 py-1.5 font-sans text-xs font-semibold text-[#582BE8]"
                >
                  {copiedLabel === 'code' ? 'Copied!' : 'Copy code'}
                </button>
              </div>
              <p className="mt-2 text-[11px] text-[#475569]">
                After downloading the app, the patient can either sign up directly with their email or enter this code to link MRN {savedPatient.mrn} immediately.
              </p>
            </div>
          )}

          <div className="flex flex-wrap justify-between gap-2 pt-2">
            <button type="button" onClick={onBack} className="rounded-xl border border-[#E2E8F0] bg-white px-4 py-2 text-xs font-semibold text-[#1E293B]">
              Back to patient list
            </button>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={resending}
                onClick={() => void handleResendInvite()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-4 py-2 text-xs font-semibold text-[#1E293B]"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${resending ? 'animate-spin' : ''}`} /> Resend Email &amp; SMS
              </button>
              <button
                type="button"
                onClick={() => onPrintCard(savedPatient)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-4 py-2 text-xs font-semibold text-[#1E293B]"
              >
                <Printer className="h-3.5 w-3.5" /> Print card
              </button>
              <button
                type="button"
                onClick={resetForAnother}
                className="rounded-xl px-5 py-2 text-xs font-semibold text-white"
                style={{ backgroundColor: accent }}
              >
                Register another patient
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
