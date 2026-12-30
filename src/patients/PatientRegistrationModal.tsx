import { useState } from 'react';
import { AlertTriangle, Baby, Search, Siren, X } from 'lucide-react';
import type { OnboardingConfiguration } from '../lib/onboarding/types';
import { callPatientAdmin } from './patientsApi';
import {
  MODULE6_COLORS,
  PAYER_LABELS,
  validateFaydaFin,
  type MatchCandidate,
  type PatientRecordM6,
  type PayerType,
  type RegistrationRoute,
} from './types';

export default function PatientRegistrationModal({
  hospitalId,
  defaultBranchId,
  config,
  mode,
  motherPatient,
  existingPatients,
  onClose,
  onSaved,
}: {
  hospitalId: string;
  defaultBranchId: string;
  config: OnboardingConfiguration;
  mode: RegistrationRoute; // 'reception' | 'emergency' | 'newborn'
  motherPatient?: PatientRecordM6 | null;
  existingPatients: PatientRecordM6[];
  onClose: () => void;
  onSaved: (patient: PatientRecordM6) => void;
}) {
  const isEmergency = mode === 'emergency';
  const isNewborn = mode === 'newborn';
  const depts = config.organization?.departments ?? [];

  // Search-first step for regular reception registration
  const [step, setStep] = useState<'search' | 'form'>(mode === 'reception' ? 'search' : 'form');
  const [preSearch, setPreSearch] = useState('');

  // Form sections (8 full sections from spec!)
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

  const [preferredLanguage, setPreferredLanguage] = useState('en');
  const [disabilityNotes, setDisabilityNotes] = useState('');
  const [needsInterpreter, setNeedsInterpreter] = useState(false);

  const [consentDataUse, setConsentDataUse] = useState(true);
  const [department, setDepartment] = useState(
    isEmergency ? 'Emergency' : isNewborn ? 'Maternity' : depts[0]?.name ?? 'Outpatient',
  );

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dupCandidates, setDupCandidates] = useState<MatchCandidate[] | null>(null);

  const preMatches = preSearch.trim().length < 2
    ? []
    : existingPatients.filter((p) => {
        const q = preSearch.trim().toLowerCase();
        return (
          p.full_name.toLowerCase().includes(q) ||
          p.mrn.toLowerCase().includes(q) ||
          (p.phone ?? '').toLowerCase().includes(q) ||
          (p.fayda_fin ?? '').includes(q)
        );
      }).slice(0, 5);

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
        duplicateWarning?: boolean;
        candidates?: MatchCandidate[];
      }>({
        action: 'register_patient',
        hospitalId,
        branchId: defaultBranchId,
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
        department,
        consentDataUse,
        allowPossibleDuplicate,
      });

      if (res.duplicateWarning && res.candidates) {
        setDupCandidates(res.candidates);
        return;
      }
      if (res.patient) {
        onSaved(res.patient);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-2xl">
        <div
          className="flex items-center justify-between px-6 py-4 text-white"
          style={{ backgroundColor: isEmergency ? MODULE6_COLORS.emergency : MODULE6_COLORS.primary }}
        >
          <div className="flex items-center gap-2.5">
            {isEmergency && <Siren className="h-5 w-5" />}
            {isNewborn && <Baby className="h-5 w-5" />}
            <div>
              <h2 className="text-base font-bold">
                {isEmergency ? 'Emergency Registration (Temporary MRN)' : isNewborn ? 'Register Newborn (Linked to Mother)' : 'Register Patient'}
              </h2>
              <p className="text-[11px] text-white/85">
                {isEmergency
                  ? 'Minimum details only — completes later. Never wait for phone or smartphone.'
                  : isNewborn && motherPatient
                    ? `Linked to mother: ${motherPatient.full_name} (${motherPatient.mrn})`
                    : 'Search first to prevent duplicate MRNs. No smartphone or phone required.'}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 hover:bg-white/15" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 text-xs">
          {error && (
            <div className="mb-4 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 font-medium text-[#DC2626]">
              {error}
            </div>
          )}

          {dupCandidates && (
            <div className="mb-4 space-y-2 rounded-xl border border-[#FED7AA] bg-[#FFF7ED] p-4">
              <div className="flex items-center gap-2 font-bold text-[#C2410C]">
                <AlertTriangle className="h-4 w-4" /> Possible duplicate patient(s) found
              </div>
              <p className="text-[#9A3412]">Check these records carefully before creating a new MRN:</p>
              {dupCandidates.map((c) => (
                <div key={c.id} className="rounded-lg border border-[#FED7AA] bg-white px-3 py-2">
                  <strong>{c.full_name}</strong> ({c.mrn}) · {c.sex}, {c.age_years}y · Matched on: {c.matchReasons.join(', ')}
                  {c.phoneOnly && <span className="ml-1 font-semibold text-[#C2410C]"> (Phone only — families often share phones!)</span>}
                </div>
              ))}
              <div className="flex gap-2 pt-1">
                <button type="button" onClick={() => setDupCandidates(null)} className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 font-semibold text-[#1E293B]">Go back &amp; review</button>
                <button type="button" disabled={busy} onClick={() => void handleSubmit(true)} className="rounded-lg bg-[#C2410C] px-3 py-1.5 font-semibold text-white">Register as distinct person</button>
              </div>
            </div>
          )}

          {step === 'search' ? (
            <div className="space-y-4">
              <div>
                <label className="mb-1.5 block font-semibold text-[#16132b]">Search existing patients first</label>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
                  <input
                    value={preSearch}
                    onChange={(e) => setPreSearch(e.target.value)}
                    placeholder="Type name, MRN, phone, or 12-digit Fayda FIN…"
                    className="w-full rounded-xl border border-[#E2E8F0] py-2.5 pl-9 pr-3 text-xs focus:border-[#582BE8] focus:outline-none"
                  />
                </div>
              </div>
              {preMatches.length > 0 && (
                <div className="space-y-2 rounded-xl border border-[#FED7AA] bg-[#FFF7ED] p-3">
                  <p className="font-semibold text-[#C2410C]">Existing matches — verify before creating a duplicate MRN:</p>
                  {preMatches.map((m) => (
                    <div key={m.id} className="flex items-center justify-between rounded-lg bg-white px-3 py-2">
                      <span><strong>{m.full_name}</strong> · <span className="font-mono text-[#582BE8]">{m.mrn}</span> · {m.sex}, {m.age_years}y</span>
                      <span className="text-[#64748B]">{m.phone || 'No phone'}</span>
                    </div>
                  ))}
                </div>
              )}
              <button
                type="button"
                onClick={() => setStep('form')}
                className="rounded-xl bg-[#582BE8] px-5 py-2.5 font-semibold text-white hover:bg-[#4419C6]"
              >
                No match — Continue to registration form
              </button>
            </div>
          ) : isEmergency ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <label>
                <span className="font-semibold text-[#16132b]">Name (if known)</span>
                <input value={firstName} onChange={(e) => setFirstName(e.target.value)} placeholder="Leave blank for Unknown Emergency Patient" className="mt-1 w-full rounded-xl border border-[#E2E8F0] px-3 py-2" />
              </label>
              <label>
                <span className="font-semibold text-[#16132b]">Sex *</span>
                <select value={sex} onChange={(e) => setSex(e.target.value as 'Female' | 'Male')} className="mt-1 w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2">
                  <option value="Female">Female</option>
                  <option value="Male">Male</option>
                </select>
              </label>
              <label>
                <span className="font-semibold text-[#16132b]">Estimated age (years)</span>
                <input type="number" min={0} max={130} value={ageEstimate} onChange={(e) => setAgeEstimate(e.target.value)} placeholder="e.g. 35" className="mt-1 w-full rounded-xl border border-[#E2E8F0] px-3 py-2" />
              </label>
              <label>
                <span className="font-semibold text-[#16132b]">Accompanying contact phone (optional)</span>
                <input value={emergencyContactPhone} onChange={(e) => setEmergencyContactPhone(e.target.value)} placeholder="+251..." className="mt-1 w-full rounded-xl border border-[#E2E8F0] px-3 py-2" />
              </label>
            </div>
          ) : (
            <div className="space-y-5">
              {/* 1. Identity */}
              <fieldset className="space-y-2.5 rounded-xl border border-[#E2E8F0] p-4">
                <legend className="px-1.5 font-bold text-[#16132b]">1. Identity</legend>
                <div className="grid gap-3 sm:grid-cols-3">
                  <input required value={firstName} onChange={(e) => setFirstName(e.target.value)} placeholder="First name *" className="rounded-xl border border-[#E2E8F0] px-3 py-2" />
                  <input required value={fatherName} onChange={(e) => setFatherName(e.target.value)} placeholder="Father's name *" className="rounded-xl border border-[#E2E8F0] px-3 py-2" />
                  <input value={grandfatherName} onChange={(e) => setGrandfatherName(e.target.value)} placeholder="Grandfather's name" className="rounded-xl border border-[#E2E8F0] px-3 py-2" />
                  <input value={fullNameAmharic} onChange={(e) => setFullNameAmharic(e.target.value)} placeholder="Amharic name (አማርኛ)" className="rounded-xl border border-[#E2E8F0] px-3 py-2" />
                  <select value={sex} onChange={(e) => setSex(e.target.value as 'Female' | 'Male')} className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-2">
                    <option value="Female">Female *</option>
                    <option value="Male">Male *</option>
                  </select>
                  <select value={department} onChange={(e) => setDepartment(e.target.value)} className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-2">
                    {(depts.length ? depts : [{ id: 'opd', name: 'Outpatient' }]).map((d) => <option key={d.id} value={d.name}>{d.name}</option>)}
                  </select>
                  <input type="date" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} className="rounded-xl border border-[#E2E8F0] px-3 py-2" />
                  <input type="number" min={0} max={130} value={ageEstimate} onChange={(e) => setAgeEstimate(e.target.value)} placeholder="Or estimated age" className="rounded-xl border border-[#E2E8F0] px-3 py-2" />
                  <label className="flex items-center gap-2 text-[#334155]">
                    <input type="checkbox" checked={birthDateEstimated} onChange={(e) => setBirthDateEstimated(e.target.checked)} /> Birth date is estimated
                  </label>
                </div>
              </fieldset>

              {/* 2. Photo */}
              <fieldset className="rounded-xl border border-[#E2E8F0] p-4">
                <legend className="px-1.5 font-bold text-[#16132b]">2. Photo (optional)</legend>
                <input value={photoUrl} onChange={(e) => setPhotoUrl(e.target.value)} placeholder="Photo URL (or upload via camera/gallery on mobile)" className="w-full rounded-xl border border-[#E2E8F0] px-3 py-2" />
              </fieldset>

              {/* 3. Contact */}
              <fieldset className="space-y-2.5 rounded-xl border border-[#E2E8F0] p-4">
                <legend className="px-1.5 font-bold text-[#16132b]">3. Contact (no phone required)</legend>
                <div className="grid gap-3 sm:grid-cols-3">
                  <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone (+251...)" className="rounded-xl border border-[#E2E8F0] px-3 py-2" />
                  <input value={region} onChange={(e) => setRegion(e.target.value)} placeholder="Region" className="rounded-xl border border-[#E2E8F0] px-3 py-2" />
                  <input value={subcityZone} onChange={(e) => setSubcityZone(e.target.value)} placeholder="Sub-city / Zone" className="rounded-xl border border-[#E2E8F0] px-3 py-2" />
                  <input value={woreda} onChange={(e) => setWoreda(e.target.value)} placeholder="Woreda" className="rounded-xl border border-[#E2E8F0] px-3 py-2" />
                  <input value={kebele} onChange={(e) => setKebele(e.target.value)} placeholder="Kebele" className="rounded-xl border border-[#E2E8F0] px-3 py-2" />
                  <input value={houseNumber} onChange={(e) => setHouseNumber(e.target.value)} placeholder="House no." className="rounded-xl border border-[#E2E8F0] px-3 py-2" />
                </div>
              </fieldset>

              {/* 4. ID */}
              <fieldset className="grid gap-3 rounded-xl border border-[#E2E8F0] p-4 sm:grid-cols-2">
                <legend className="px-1.5 font-bold text-[#16132b]">4. Identification (optional)</legend>
                <select value={idType} onChange={(e) => setIdType(e.target.value as typeof idType)} className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-2">
                  <option value="none">No ID provided</option>
                  <option value="fayda_fin">Fayda FIN (12 digits)</option>
                  <option value="passport">Passport number</option>
                </select>
                {idType === 'fayda_fin' && (
                  <input value={faydaFin} onChange={(e) => setFaydaFin(e.target.value.replace(/\D/g, '').slice(0, 12))} placeholder="12-digit Fayda FIN" className="rounded-xl border border-[#E2E8F0] px-3 py-2 font-mono" />
                )}
                {idType === 'passport' && (
                  <input value={passportNumber} onChange={(e) => setPassportNumber(e.target.value)} placeholder="Passport number" className="rounded-xl border border-[#E2E8F0] px-3 py-2 font-mono" />
                )}
              </fieldset>

              {/* 5. Emergency Contact */}
              <fieldset className="grid gap-3 rounded-xl border border-[#E2E8F0] p-4 sm:grid-cols-3">
                <legend className="px-1.5 font-bold text-[#16132b]">5. Emergency contact</legend>
                <input value={emergencyContactName} onChange={(e) => setEmergencyContactName(e.target.value)} placeholder="Full name" className="rounded-xl border border-[#E2E8F0] px-3 py-2" />
                <input value={emergencyContactRelation} onChange={(e) => setEmergencyContactRelation(e.target.value)} placeholder="Relationship" className="rounded-xl border border-[#E2E8F0] px-3 py-2" />
                <input value={emergencyContactPhone} onChange={(e) => setEmergencyContactPhone(e.target.value)} placeholder="Phone" className="rounded-xl border border-[#E2E8F0] px-3 py-2" />
              </fieldset>

              {/* 6. Payer */}
              <fieldset className="grid gap-3 rounded-xl border border-[#E2E8F0] p-4 sm:grid-cols-3">
                <legend className="px-1.5 font-bold text-[#16132b]">6. Payer / Insurance</legend>
                <select value={payerType} onChange={(e) => setPayerType(e.target.value as PayerType)} className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-2">
                  {(Object.keys(PAYER_LABELS) as PayerType[]).map((k) => <option key={k} value={k}>{PAYER_LABELS[k]}</option>)}
                </select>
                <input value={payerNumber} onChange={(e) => setPayerNumber(e.target.value)} placeholder="Policy / CBHI number" className="rounded-xl border border-[#E2E8F0] px-3 py-2" />
                <input type="date" value={payerExpiry} onChange={(e) => setPayerExpiry(e.target.value)} className="rounded-xl border border-[#E2E8F0] px-3 py-2" />
              </fieldset>

              {/* 7. Access & 8. Consent */}
              <fieldset className="grid gap-3 rounded-xl border border-[#E2E8F0] p-4 sm:grid-cols-3">
                <legend className="px-1.5 font-bold text-[#16132b]">7. Accessibility &amp; 8. Consent</legend>
                <select value={preferredLanguage} onChange={(e) => setPreferredLanguage(e.target.value)} className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-2">
                  <option value="en">English</option>
                  <option value="am">Amharic</option>
                  <option value="om">Afaan Oromo</option>
                  <option value="ti">Tigrigna</option>
                </select>
                <input value={disabilityNotes} onChange={(e) => setDisabilityNotes(e.target.value)} placeholder="Disability / mobility needs" className="rounded-xl border border-[#E2E8F0] px-3 py-2" />
                <label className="flex items-center gap-2 text-[#334155]">
                  <input type="checkbox" checked={needsInterpreter} onChange={(e) => setNeedsInterpreter(e.target.checked)} /> Needs interpreter
                </label>
                <label className="flex items-center gap-2 font-medium text-[#16132b] sm:col-span-3">
                  <input type="checkbox" checked={consentDataUse} onChange={(e) => setConsentDataUse(e.target.checked)} /> Patient informed of data use consent
                </label>
              </fieldset>
            </div>
          )}
        </div>

        {step === 'form' && (
          <div className="flex justify-end gap-2 border-t border-[#E2E8F0] bg-[#F8F9FD] px-6 py-4">
            <button type="button" onClick={onClose} className="rounded-xl border border-[#E2E8F0] bg-white px-4 py-2 text-xs font-semibold text-[#1E293B]">
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSubmit(false)}
              className="rounded-xl px-5 py-2 text-xs font-semibold text-white disabled:opacity-50"
              style={{ backgroundColor: isEmergency ? MODULE6_COLORS.emergency : MODULE6_COLORS.primary }}
            >
              {busy ? 'Saving…' : isEmergency ? 'Issue Temporary MRN' : isNewborn ? 'Register Newborn' : 'Save & Issue MRN'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
