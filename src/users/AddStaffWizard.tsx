import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  ChevronDown,
  KeyRound,
  Lock,
  Search,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import type { ModuleCatalogItem } from '../lib/modules/catalogue';
import type { OnboardingConfiguration } from '../lib/onboarding/types';
import {
  DOC_TYPE_LABELS,
  getLicenceHealth,
  isClinicalOrLicensedRole,
  type DocType,
  type EmploymentType,
  type StaffProfile,
} from './types';
import {
  recordStaffDocument,
  saveStaffDraft,
  uploadPrivateStaffFile,
  upsertStaffFull,
} from './usersApi';
import {
  getJobTitlesForRole,
  NATIONALITIES,
  normalizePhone,
  QUALIFICATIONS,
  validateStaffStep,
} from './validation';

const inputCls =
  'w-full rounded-xl border border-[#ddd5fa] bg-white px-3 py-2 text-xs text-[#16132b] outline-none focus:border-[#582BE8] focus:ring-2 focus:ring-[#582BE8]/15';
const errInputCls =
  'w-full rounded-xl border border-red-400 bg-red-50/40 px-3 py-2 text-xs text-[#16132b] outline-none focus:border-red-500 focus:ring-2 focus:ring-red-200';

function genPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

const STEPS = [
  'Personal details',
  'Employment',
  'Professional',
  'Documents',
  'Access',
  'Review',
];

function SearchableNationalitySelect({
  value,
  onChange,
  hasError,
}: {
  value: string;
  onChange: (v: string) => void;
  hasError?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const boxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const options = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? NATIONALITIES.filter((n) => n.toLowerCase().includes(q)) : NATIONALITIES;
  }, [query]);

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`flex w-full items-center justify-between text-left ${hasError ? errInputCls : inputCls}`}
      >
        <span>{value || 'Select nationality…'}</span>
        <ChevronDown className="h-3.5 w-3.5 text-[#8c86a8]" />
      </button>
      {open && (
        <div className="absolute left-0 right-0 z-30 mt-1 overflow-hidden rounded-xl border border-[#ddd5fa] bg-white shadow-xl">
          <div className="flex items-center gap-2 border-b border-[#efecf7] px-2.5 py-2">
            <Search className="h-3.5 w-3.5 text-[#8c86a8]" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search country / nationality…"
              className="w-full text-xs outline-none"
            />
          </div>
          <div className="max-h-44 overflow-y-auto py-1">
            {options.length === 0 ? (
              <p className="px-3 py-2 text-[11px] text-[#8c86a8]">No match found</p>
            ) : (
              options.map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => {
                    onChange(n);
                    setQuery('');
                    setOpen(false);
                  }}
                  className={`block w-full px-3 py-1.5 text-left text-xs hover:bg-[#f4f1fd] ${
                    value === n ? 'bg-[#f4f1fd] font-semibold text-[#582BE8]' : 'text-[#16132b]'
                  }`}
                >
                  {n}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function AddStaffWizard({
  hospitalId,
  config,
  catalogue,
  existingStaff,
  editing,
  onClose,
  onSaved,
}: {
  hospitalId: string;
  hospitalName: string;
  config: OnboardingConfiguration;
  catalogue: ModuleCatalogItem[];
  existingStaff: StaffProfile[];
  editing?: StaffProfile | null;
  onClose: () => void;
  onSaved: (msg: string, extras?: { inviteLink?: string; staffCode?: string; tempPassword?: string; loginUrl?: string }) => void;
}) {
  const roles = config.roles?.templates ?? [];
  const depts = config.organization?.departments ?? [];
  const branches = config.organization?.branches ?? [];

  const [step, setStep] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [draftId, setDraftId] = useState<string | undefined>(editing?.id);
  const [serverStaffCode, setServerStaffCode] = useState<string | null>(editing?.staff_code ?? null);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);

  // Photo state
  const [photoPath, setPhotoPath] = useState(editing?.photo_path ?? '');
  const [photoPreview, setPhotoPreview] = useState<string | null>(editing?.photo_url ?? null);
  const [webcamOn, setWebcamOn] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  // Personal state
  const [firstName, setFirstName] = useState(editing?.first_name ?? editing?.full_name.split(' ')[0] ?? '');
  const [fatherName, setFatherName] = useState(editing?.father_name ?? editing?.full_name.split(' ')[1] ?? '');
  const [grandfatherName, setGrandfatherName] = useState(editing?.grandfather_name ?? editing?.full_name.split(' ')[2] ?? '');
  const [amharicName, setAmharicName] = useState(editing?.full_name_amharic ?? '');
  const [sex, setSex] = useState<'Female' | 'Male' | ''>(editing?.sex ?? '');
  const [dob, setDob] = useState(editing?.date_of_birth ?? '');
  const [nationality, setNationality] = useState(
    editing?.nationality && NATIONALITIES.includes(editing.nationality) ? editing.nationality : 'Ethiopian',
  );
  const [nationalId, setNationalId] = useState(editing?.national_id ?? '');
  const [phone, setPhone] = useState(editing?.phone ?? '');
  const [email, setEmail] = useState(editing?.email ?? '');
  const [homeAddress, setHomeAddress] = useState(editing?.home_address ?? '');
  const [emName, setEmName] = useState(editing?.emergency_contact_name ?? '');
  const [emRel, setEmRel] = useState(editing?.emergency_contact_relation ?? '');
  const [emPhone, setEmPhone] = useState(editing?.emergency_contact_phone ?? '');

  // Employment state
  const defaultRoleId = editing?.hospital_role_id ?? roles.find((r) => r.id === 'nurse')?.id ?? roles[0]?.id ?? 'nurse';
  const [roleId, setRoleId] = useState(defaultRoleId);
  const [jobTitle, setJobTitle] = useState(editing?.job_title ?? '');
  const [departmentId, setDepartmentId] = useState(editing?.department_id ?? depts[0]?.name ?? '');
  const [branchId, setBranchId] = useState(editing?.branch_id ?? branches[0]?.id ?? '');
  const [empType, setEmpType] = useState<EmploymentType>(editing?.employment_type ?? 'permanent');
  const [startDate, setStartDate] = useState(editing?.start_date ?? new Date().toISOString().slice(0, 10));
  const [contractEnd, setContractEnd] = useState(editing?.contract_end_date ?? '');
  const [supervisor, setSupervisor] = useState(editing?.supervisor_name ?? '');
  const [roleChangeReason, setRoleChangeReason] = useState('');

  // Professional state
  const [profession, setProfession] = useState(editing?.profession ?? '');
  const [specialty, setSpecialty] = useState(editing?.specialty ?? '');
  const [licenceNo, setLicenceNo] = useState(editing?.licence_number ?? '');
  const [licenceAuth, setLicenceAuth] = useState(editing?.licence_authority ?? 'Ethiopian Health Professionals Council');
  const [licenceIssue, setLicenceIssue] = useState(editing?.licence_issue_date ?? '');
  const [licenceExpiry, setLicenceExpiry] = useState(editing?.licence_expiry_date ?? '');
  const [qualification, setQualification] = useState(editing?.highest_qualification ?? '');
  const [qualificationOther, setQualificationOther] = useState(editing?.qualification_other ?? '');
  const [institution, setInstitution] = useState(editing?.institution ?? '');
  const [gradYear, setGradYear] = useState(editing?.graduation_year ? String(editing.graduation_year) : '');
  const [yearsExp, setYearsExp] = useState(editing?.years_experience !== null && editing?.years_experience !== undefined ? String(editing.years_experience) : '');

  // Access & Docs state
  const [accessMode, setAccessMode] = useState<'email_invite' | 'staff_id'>(editing?.account_mode ?? 'email_invite');
  const [tempPassword, setTempPassword] = useState(() => genPassword());
  const [pendingDocs, setPendingDocs] = useState<Array<{ docType: DocType; file: File }>>([]);

  useEffect(() => {
    return () => {
      if (videoRef.current?.srcObject) {
        (videoRef.current.srcObject as MediaStream).getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const isEthiopian = nationality === 'Ethiopian';
  const showProfessional = isClinicalOrLicensedRole(roleId);
  const jobTitleOptions = useMemo(() => getJobTitlesForRole(roleId), [roleId]);
  const selectedRole = roles.find((r) => r.id === roleId);
  const inheritedModuleNames = catalogue
    .filter((m) => selectedRole?.assignedModules?.includes(m.id) || selectedRole?.modulePermissions?.[m.id]?.view || (roleId === 'hospital_admin' && m.is_core))
    .map((m) => m.name);

  const licenceHealth = getLicenceHealth(licenceExpiry);

  // Max DOB = 18 years ago today (no today/future, 18+ including interns!)
  const maxDob = useMemo(() => {
    const d = new Date();
    d.setFullYear(d.getFullYear() - 18);
    return d.toISOString().slice(0, 10);
  }, []);
  const currentYear = new Date().getFullYear();

  const clearFieldErr = (k: string) => {
    if (fieldErrors[k]) setFieldErrors((prev) => { const next = { ...prev }; delete next[k]; return next; });
  };

  // Live duplicate warnings (phone normalized, email, Fayda/Passport, licence)
  const normPhoneForDup = normalizePhone(phone, isEthiopian).value;
  const duplicates: string[] = [];
  for (const s of existingStaff) {
    if (s.id === editing?.id || s.id === draftId) continue;
    if (normPhoneForDup && s.phone === normPhoneForDup) duplicates.push(`Phone matches ${s.full_name}`);
    if (email.trim() && s.email?.toLowerCase() === email.trim().toLowerCase()) duplicates.push(`Email matches ${s.full_name}`);
    if (nationalId.trim() && s.national_id?.toLowerCase() === nationalId.trim().toLowerCase()) duplicates.push(`${isEthiopian ? 'Fayda FIN' : 'Passport'} matches ${s.full_name}`);
    if (licenceNo.trim() && s.licence_number?.toLowerCase() === licenceNo.trim().toLowerCase()) duplicates.push(`Licence matches ${s.full_name}`);
  }

  const startWebcam = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      setWebcamOn(true);
      setTimeout(() => { if (videoRef.current) videoRef.current.srcObject = stream; }, 80);
    } catch {
      setError('Camera access denied or unavailable. Please upload a photo file instead.');
    }
  };

  const captureWebcam = async () => {
    if (!videoRef.current) return;
    const canvas = document.createElement('canvas');
    const size = Math.min(videoRef.current.videoWidth, videoRef.current.videoHeight) || 320;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(videoRef.current, (videoRef.current.videoWidth - size) / 2, (videoRef.current.videoHeight - size) / 2, size, size, 0, 0, size, size);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    setPhotoPreview(dataUrl);
    (videoRef.current.srcObject as MediaStream)?.getTracks().forEach((t) => t.stop());
    setWebcamOn(false);
    const blob = await (await fetch(dataUrl)).blob();
    try {
      setPhotoPath(await uploadPrivateStaffFile(hospitalId, 'photos', new File([blob], 'staff-photo.jpg', { type: 'image/jpeg' })));
      setDirty(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Photo upload failed.');
    }
  };

  const handlePhotoFile = async (file: File | null) => {
    if (!file) return;
    setError(null);
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Photo must be JPG, PNG, or WebP.');
      return;
    }
    setPhotoPreview(URL.createObjectURL(file));
    try {
      setPhotoPath(await uploadPrivateStaffFile(hospitalId, 'photos', file));
      setDirty(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Photo upload failed (max 5 MB).');
    }
  };

  const currentInput = () => ({
    firstName, fatherName, grandfatherName, amharicName, sex, dob, nationality, nationalId,
    phone, email, homeAddress, emName, emRel, emPhone, jobTitle, roleId, departmentId, branchId,
    empType, startDate, contractEnd, roleChanged: Boolean(editing && roleId !== editing.hospital_role_id),
    roleChangeReason, showProfessional, profession, licenceNo, licenceIssue, licenceExpiry,
    qualification, qualificationOther, gradYear, yearsExp, accessMode,
  });

  const buildPayload = () => ({
    directoryId: draftId,
    first_name: firstName.trim(),
    father_name: fatherName.trim(),
    grandfather_name: grandfatherName.trim(),
    full_name: [firstName, fatherName, grandfatherName].filter(Boolean).join(' ').trim(),
    full_name_amharic: amharicName.trim() || null,
    photo_path: photoPath || null,
    sex: sex || null,
    date_of_birth: dob || null,
    nationality,
    national_id: nationalId.trim() || null,
    phone: normalizePhone(phone, isEthiopian).value ?? phone.trim(),
    email: email.trim().toLowerCase() || null,
    home_address: homeAddress.trim() || null,
    emergency_contact_name: emName.trim() || null,
    emergency_contact_relation: emRel.trim() || null,
    emergency_contact_phone: normalizePhone(emPhone, isEthiopian).value ?? emPhone.trim(),
    job_title: jobTitle.trim() || null,
    hospital_role_id: roleId,
    department_id: departmentId || null,
    branch_id: branchId || null,
    employment_type: empType,
    start_date: startDate || null,
    contract_end_date: empType === 'contract' ? contractEnd || null : null,
    supervisor_name: supervisor.trim() || null,
    profession: profession.trim() || null,
    specialty: specialty.trim() || null,
    licence_number: licenceNo.trim() || null,
    licence_authority: licenceAuth.trim() || null,
    licence_issue_date: licenceIssue || null,
    licence_expiry_date: licenceExpiry || null,
    highest_qualification: qualification || null,
    qualification_other: qualification === 'Other' ? qualificationOther.trim() || null : null,
    institution: institution.trim() || null,
    graduation_year: gradYear ? Number(gradYear) : null,
    years_experience: yearsExp !== '' ? Number(yearsExp) : null,
    roleChangeReason: roleChangeReason.trim() || undefined,
    mode: accessMode,
    tempPassword: accessMode === 'staff_id' ? tempPassword : undefined,
  });

  const validateAndAdvance = (nextStep: number) => {
    const errs = validateStaffStep(step, currentInput());
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) {
      setError('Fix the highlighted errors below before continuing.');
      return;
    }
    setError(null);
    setStep(nextStep);
  };

  const handleSaveDraft = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await saveStaffDraft(hospitalId, buildPayload());
      setDraftId(res.staff.id);
      if (res.staff.staff_code) setServerStaffCode(res.staff.staff_code);
      setDirty(false);
      onSaved(`Draft saved for ${res.staff.full_name} (ID: ${res.staff.staff_code ?? 'pending'}).`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save draft.');
    } finally {
      setBusy(false);
    }
  };

  const handleFinalSubmit = async (sendInviteNow: boolean) => {
    // Re-validate ALL required steps before calling server
    const allErrs = {
      ...validateStaffStep(0, currentInput()),
      ...validateStaffStep(1, currentInput()),
      ...validateStaffStep(2, currentInput()),
      ...validateStaffStep(4, currentInput()),
    };
    if (Object.keys(allErrs).length > 0) {
      setFieldErrors(allErrs);
      setError(`Fix validation error: ${Object.values(allErrs)[0]}`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await upsertStaffFull(hospitalId, { ...buildPayload(), sendInviteNow });
      for (const item of pendingDocs) {
        const storagePath = await uploadPrivateStaffFile(hospitalId, 'docs', item.file);
        await recordStaffDocument(hospitalId, res.staff.id, {
          docType: item.docType,
          fileName: item.file.name,
          mimeType: item.file.type,
          sizeBytes: item.file.size,
          storagePath,
        });
      }
      setDirty(false);
      onSaved(
        editing
          ? `Updated ${res.staff.full_name}${res.changeRequestCreated ? ' (verified change queued for approval)' : ''}.`
          : sendInviteNow
            ? `Staff created (ID: ${res.staffCode ?? res.staff.staff_code}) & ${accessMode === 'email_invite' ? '7-day invite issued' : 'Staff ID login ready'}.`
            : `Staff profile saved (ID: ${res.staffCode ?? res.staff.staff_code}) — invite later.`,
        {
          inviteLink: res.inviteLink,
          staffCode: res.staffCode ?? res.staff.staff_code ?? undefined,
          tempPassword: res.tempPassword,
          loginUrl: res.loginUrl,
        },
      );
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save staff.');
    } finally {
      setBusy(false);
    }
  };

  const safeClose = () => {
    if (dirty) {
      setShowLeaveConfirm(true);
      return;
    }
    onClose();
  };

  const errTxt = (k: string) =>
    fieldErrors[k] ? <p className="mt-1 text-[10px] font-medium text-red-600">{fieldErrors[k]}</p> : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#16132b]/60 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#e0dbf0] bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between bg-gradient-to-r from-[#582BE8] to-[#341891] px-6 py-4 text-white">
          <div className="flex items-center gap-3">
            <UserPlus className="h-5 w-5" />
            <div>
              <h3 className="text-base font-bold">{editing ? `Edit Staff: ${editing.full_name}` : 'Add Staff Member'}</h3>
              <p className="text-[11px] text-white/80">Step {step + 1} of {STEPS.length}: {STEPS[step]}</p>
            </div>
          </div>
          <button type="button" onClick={safeClose} className="rounded-lg p-1.5 hover:bg-white/15"><X className="h-5 w-5" /></button>
        </div>

        {/* Stepper */}
        <div className="flex gap-1 overflow-x-auto border-b border-[#efecf7] bg-[#faf9fd] px-5 py-2.5">
          {STEPS.map((label, idx) => (
            <button
              key={label}
              type="button"
              onClick={() => idx < step && setStep(idx)}
              className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                idx === step ? 'bg-[#582BE8] text-white' : idx < step ? 'bg-emerald-50 text-emerald-700' : 'text-[#8c86a8]'
              }`}
            >
              {idx < step ? '✓ ' : `${idx + 1}. `}{label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-6 text-xs" onChange={() => setDirty(true)}>
          {error && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 font-medium text-red-700">{error}</div>}
          {duplicates.length > 0 && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-amber-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div><strong>Possible duplicate:</strong> {duplicates.join(' · ')}</div>
            </div>
          )}

          {/* STEP 1: Personal */}
          {step === 0 && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-4 rounded-xl border border-[#e7e3f3] bg-[#faf9fd] p-4">
                <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-[#ddd5fa] bg-white">
                  {photoPreview ? <img src={photoPreview} alt="Preview" className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center text-[10px] text-[#8c86a8]">Photo *</div>}
                </div>
                <div className="space-y-2">
                  <p className="font-semibold text-[#16132b]">Passport-style photo (plain background)</p>
                  <div className="flex flex-wrap gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#582BE8] px-3 py-1.5 font-semibold text-white">
                      <Upload className="h-3.5 w-3.5" /> Upload photo
                      <input type="file" accept="image/*" className="hidden" onChange={(e) => void handlePhotoFile(e.target.files?.[0] ?? null)} />
                    </label>
                    <button type="button" onClick={() => void startWebcam()} className="inline-flex items-center gap-1.5 rounded-xl border border-[#ddd5fa] bg-white px-3 py-1.5 font-semibold text-[#4620c4]">
                      <Camera className="h-3.5 w-3.5" /> Use webcam
                    </button>
                  </div>
                </div>
                {webcamOn && (
                  <div className="flex items-center gap-3">
                    <video ref={videoRef} autoPlay className="h-24 w-24 rounded-xl object-cover" />
                    <button type="button" onClick={() => void captureWebcam()} className="rounded-xl bg-emerald-600 px-3 py-1.5 font-semibold text-white">Capture</button>
                  </div>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div><label className="mb-1 block font-medium text-[#5d5878]">First name *</label><input value={firstName} onChange={(e) => { setFirstName(e.target.value); clearFieldErr('firstName'); }} className={fieldErrors.firstName ? errInputCls : inputCls} />{errTxt('firstName')}</div>
                <div><label className="mb-1 block font-medium text-[#5d5878]">Father&apos;s name *</label><input value={fatherName} onChange={(e) => { setFatherName(e.target.value); clearFieldErr('fatherName'); }} className={fieldErrors.fatherName ? errInputCls : inputCls} />{errTxt('fatherName')}</div>
                <div><label className="mb-1 block font-medium text-[#5d5878]">Grandfather&apos;s name *</label><input value={grandfatherName} onChange={(e) => { setGrandfatherName(e.target.value); clearFieldErr('grandfatherName'); }} className={fieldErrors.grandfatherName ? errInputCls : inputCls} />{errTxt('grandfatherName')}</div>
                <div className="sm:col-span-2"><label className="mb-1 block font-medium text-[#5d5878]">Full name in Amharic (optional)</label><input value={amharicName} onChange={(e) => { setAmharicName(e.target.value); clearFieldErr('amharicName'); }} placeholder="ሙሉ ስም በአማርኛ" className={fieldErrors.amharicName ? errInputCls : inputCls} />{errTxt('amharicName')}</div>
                <div><label className="mb-1 block font-medium text-[#5d5878]">Sex *</label><select value={sex} onChange={(e) => { setSex(e.target.value as 'Female' | 'Male'); clearFieldErr('sex'); }} className={fieldErrors.sex ? errInputCls : inputCls}><option value="">Select…</option><option value="Female">Female</option><option value="Male">Male</option></select>{errTxt('sex')}</div>
                <div><label className="mb-1 block font-medium text-[#5d5878]">Date of birth * (min 18 yrs)</label><input type="date" max={maxDob} value={dob} onChange={(e) => { setDob(e.target.value); clearFieldErr('dob'); }} className={fieldErrors.dob ? errInputCls : inputCls} />{errTxt('dob')}</div>
                <div>
                  <label className="mb-1 block font-medium text-[#5d5878]">Nationality *</label>
                  <SearchableNationalitySelect
                    value={nationality}
                    hasError={Boolean(fieldErrors.nationality)}
                    onChange={(v) => { setNationality(v); setNationalId(''); clearFieldErr('nationality'); clearFieldErr('nationalId'); setDirty(true); }}
                  />
                  {errTxt('nationality')}
                </div>
                <div>
                  <label className="mb-1 block font-medium text-[#5d5878]">
                    {isEthiopian ? 'Fayda FIN * (12 digits)' : 'Passport number * (letters & digits)'}
                  </label>
                  <input
                    value={nationalId}
                    inputMode={isEthiopian ? 'numeric' : 'text'}
                    maxLength={isEthiopian ? 12 : 20}
                    placeholder={isEthiopian ? '123456789012' : 'EP1234567'}
                    onChange={(e) => {
                      const val = isEthiopian ? e.target.value.replace(/\D/g, '').slice(0, 12) : e.target.value.replace(/[^A-Za-z0-9]/g, '').slice(0, 20);
                      setNationalId(val);
                      clearFieldErr('nationalId');
                    }}
                    className={`${fieldErrors.nationalId ? errInputCls : inputCls} font-mono`}
                  />
                  {errTxt('nationalId')}
                </div>
                <div>
                  <label className="mb-1 block font-medium text-[#5d5878]">Phone * ({isEthiopian ? '09/07 or +251' : 'Include +country code'})</label>
                  <input
                    type="tel"
                    value={phone}
                    placeholder={isEthiopian ? '0911223344 or +251911223344' : '+254712345678'}
                    onChange={(e) => { setPhone(e.target.value); clearFieldErr('phone'); }}
                    className={fieldErrors.phone ? errInputCls : inputCls}
                  />
                  {normPhoneForDup && !fieldErrors.phone && (
                    <p className="mt-0.5 text-[10px] text-emerald-700">Saves as: <span className="font-mono font-semibold">{normPhoneForDup}</span></p>
                  )}
                  {errTxt('phone')}
                </div>
                <div><label className="mb-1 block font-medium text-[#5d5878]">Email</label><input type="email" value={email} onChange={(e) => { setEmail(e.target.value); clearFieldErr('email'); }} placeholder="staff@hospital.et" className={fieldErrors.email ? errInputCls : inputCls} />{errTxt('email')}</div>
                <div><label className="mb-1 block font-medium text-[#5d5878]">Home address *</label><input value={homeAddress} onChange={(e) => { setHomeAddress(e.target.value); clearFieldErr('homeAddress'); }} className={fieldErrors.homeAddress ? errInputCls : inputCls} />{errTxt('homeAddress')}</div>
                <div><label className="mb-1 block font-medium text-[#5d5878]">Emergency contact name *</label><input value={emName} onChange={(e) => { setEmName(e.target.value); clearFieldErr('emName'); }} className={fieldErrors.emName ? errInputCls : inputCls} />{errTxt('emName')}</div>
                <div><label className="mb-1 block font-medium text-[#5d5878]">Relationship *</label><input value={emRel} onChange={(e) => { setEmRel(e.target.value); clearFieldErr('emRel'); }} placeholder="Spouse / Parent" className={fieldErrors.emRel ? errInputCls : inputCls} />{errTxt('emRel')}</div>
                <div><label className="mb-1 block font-medium text-[#5d5878]">Emergency phone *</label><input type="tel" value={emPhone} onChange={(e) => { setEmPhone(e.target.value); clearFieldErr('emPhone'); }} placeholder={isEthiopian ? '0911998877' : '+254...'} className={fieldErrors.emPhone ? errInputCls : inputCls} />{errTxt('emPhone')}</div>
              </div>
            </div>
          )}

          {/* STEP 2: Employment */}
          {step === 1 && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 flex items-center gap-1 font-medium text-[#5d5878]"><Lock className="h-3 w-3" /> Staff ID (server-generated, read-only)</label>
                <input
                  readOnly
                  value={serverStaffCode ?? 'Auto-generated uniquely by server on save'}
                  className="w-full cursor-not-allowed rounded-xl border border-[#e0dbf0] bg-slate-100 px-3 py-2 font-mono text-xs text-[#5d5878]"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#5d5878]">Role *</label>
                <select
                  value={roleId}
                  onChange={(e) => {
                    setRoleId(e.target.value);
                    setJobTitle(''); // Changing role ALWAYS clears job title!
                    clearFieldErr('roleId');
                    clearFieldErr('jobTitle');
                    setDirty(true);
                  }}
                  className={fieldErrors.roleId ? errInputCls : inputCls}
                >
                  {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </select>{errTxt('roleId')}
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#5d5878]">Job title * (filtered by role)</label>
                <select value={jobTitle} onChange={(e) => { setJobTitle(e.target.value); clearFieldErr('jobTitle'); }} className={fieldErrors.jobTitle ? errInputCls : inputCls}>
                  <option value="">Select job title…</option>
                  {jobTitleOptions.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>{errTxt('jobTitle')}
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#5d5878]">Department *</label>
                <select value={departmentId} onChange={(e) => { setDepartmentId(e.target.value); clearFieldErr('departmentId'); }} className={fieldErrors.departmentId ? errInputCls : inputCls}>
                  <option value="">Select…</option>
                  {depts.map((d) => <option key={d.id} value={d.name}>{d.name}</option>)}
                </select>{errTxt('departmentId')}
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#5d5878]">Branch *</label>
                <select value={branchId} onChange={(e) => { setBranchId(e.target.value); clearFieldErr('branchId'); }} className={fieldErrors.branchId ? errInputCls : inputCls}>
                  {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>{errTxt('branchId')}
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#5d5878]">Employment type *</label>
                <select value={empType} onChange={(e) => { setEmpType(e.target.value as EmploymentType); clearFieldErr('contractEnd'); }} className={inputCls}>
                  <option value="permanent">Permanent</option><option value="contract">Contract</option><option value="part_time">Part-time</option><option value="visiting">Visiting</option><option value="intern">Intern</option>
                </select>
              </div>
              <div><label className="mb-1 block font-medium text-[#5d5878]">Start date *</label><input type="date" value={startDate} onChange={(e) => { setStartDate(e.target.value); clearFieldErr('startDate'); clearFieldErr('contractEnd'); }} className={fieldErrors.startDate ? errInputCls : inputCls} />{errTxt('startDate')}</div>
              {empType === 'contract' && <div><label className="mb-1 block font-medium text-[#5d5878]">Contract end date * (after start)</label><input type="date" min={startDate || undefined} value={contractEnd} onChange={(e) => { setContractEnd(e.target.value); clearFieldErr('contractEnd'); }} className={fieldErrors.contractEnd ? errInputCls : inputCls} />{errTxt('contractEnd')}</div>}
              <div><label className="mb-1 block font-medium text-[#5d5878]">Supervisor</label><input value={supervisor} onChange={(e) => setSupervisor(e.target.value)} className={inputCls} /></div>
              {editing && roleId !== editing.hospital_role_id && (
                <div className="sm:col-span-2"><label className="mb-1 block font-medium text-red-700">Reason for role change *</label><input value={roleChangeReason} onChange={(e) => { setRoleChangeReason(e.target.value); clearFieldErr('roleChangeReason'); }} placeholder="Logged in audit trail" className={fieldErrors.roleChangeReason ? errInputCls : inputCls} />{errTxt('roleChangeReason')}</div>
              )}
            </div>
          )}

          {/* STEP 3: Professional */}
          {step === 2 && (
            showProfessional ? (
              <div className="space-y-3">
                {licenceExpiry && licenceHealth.state === 'expired' && (
                  <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-amber-900">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <span><strong>Warning — Expired Licence:</strong> This licence expired ({licenceHealth.label}). Please follow up on renewal.</span>
                  </div>
                )}
                <div className="grid gap-3 sm:grid-cols-2">
                  <div><label className="mb-1 block font-medium text-[#5d5878]">Profession *</label><input value={profession} onChange={(e) => { setProfession(e.target.value); clearFieldErr('profession'); }} placeholder="e.g. Registered Nurse" className={fieldErrors.profession ? errInputCls : inputCls} />{errTxt('profession')}</div>
                  <div><label className="mb-1 block font-medium text-[#5d5878]">Specialty</label><input value={specialty} onChange={(e) => setSpecialty(e.target.value)} placeholder="e.g. Pediatrics" className={inputCls} /></div>
                  <div><label className="mb-1 block font-medium text-[#5d5878]">Licence number *</label><input value={licenceNo} onChange={(e) => { setLicenceNo(e.target.value); clearFieldErr('licenceNo'); }} className={fieldErrors.licenceNo ? errInputCls : inputCls} />{errTxt('licenceNo')}</div>
                  <div><label className="mb-1 block font-medium text-[#5d5878]">Issuing authority *</label><input value={licenceAuth} onChange={(e) => setLicenceAuth(e.target.value)} className={inputCls} /></div>
                  <div><label className="mb-1 block font-medium text-[#5d5878]">Issue date</label><input type="date" value={licenceIssue} onChange={(e) => { setLicenceIssue(e.target.value); clearFieldErr('licenceExpiry'); }} className={inputCls} /></div>
                  <div><label className="mb-1 block font-medium text-[#5d5878]">Expiry date * (after issue)</label><input type="date" min={licenceIssue || undefined} value={licenceExpiry} onChange={(e) => { setLicenceExpiry(e.target.value); clearFieldErr('licenceExpiry'); }} className={fieldErrors.licenceExpiry ? errInputCls : inputCls} />{errTxt('licenceExpiry')}</div>
                  <div>
                    <label className="mb-1 block font-medium text-[#5d5878]">Highest qualification *</label>
                    <select value={qualification} onChange={(e) => { setQualification(e.target.value); clearFieldErr('qualification'); }} className={fieldErrors.qualification ? errInputCls : inputCls}>
                      <option value="">Select qualification…</option>
                      {QUALIFICATIONS.map((q) => <option key={q} value={q}>{q}</option>)}
                    </select>{errTxt('qualification')}
                  </div>
                  {qualification === 'Other' && (
                    <div><label className="mb-1 block font-medium text-[#5d5878]">Specify qualification *</label><input value={qualificationOther} onChange={(e) => { setQualificationOther(e.target.value); clearFieldErr('qualificationOther'); }} className={fieldErrors.qualificationOther ? errInputCls : inputCls} />{errTxt('qualificationOther')}</div>
                  )}
                  <div><label className="mb-1 block font-medium text-[#5d5878]">Institution</label><input value={institution} onChange={(e) => setInstitution(e.target.value)} className={inputCls} /></div>
                  <div><label className="mb-1 block font-medium text-[#5d5878]">Graduation year (1950–{currentYear})</label><input type="number" min={1950} max={currentYear} value={gradYear} onChange={(e) => { setGradYear(e.target.value); clearFieldErr('gradYear'); }} className={fieldErrors.gradYear ? errInputCls : inputCls} />{errTxt('gradYear')}</div>
                  <div><label className="mb-1 block font-medium text-[#5d5878]">Years of experience (0–60)</label><input type="number" min={0} max={60} value={yearsExp} onChange={(e) => { setYearsExp(e.target.value); clearFieldErr('yearsExp'); }} className={fieldErrors.yearsExp ? errInputCls : inputCls} />{errTxt('yearsExp')}</div>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-[#e7e3f3] bg-[#faf9fd] p-6 text-center text-[#5d5878]">
                Professional licensing fields apply to clinical/licensed roles. Click <strong>Next</strong> to continue.
              </div>
            )
          )}

          {/* STEP 4: Documents */}
          {step === 3 && (
            <div className="space-y-2.5">
              <p className="text-[#5d5878]">Accepted: PDF, JPG, PNG up to 5 MB. Files are stored privately; replaced versions are always preserved.</p>
              {DOC_TYPE_LABELS.map((d) => {
                const queued = pendingDocs.filter((p) => p.docType === d.type);
                return (
                  <div key={d.type} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#e7e3f3] bg-[#faf9fd] px-4 py-3">
                    <div>
                      <p className="font-semibold text-[#16132b]">{d.label}</p>
                      <p className="text-[11px] text-[#6b6485]">Needed for: {d.neededFor}{queued.length ? ` · Attached: ${queued.map((q) => q.file.name).join(', ')}` : ''}</p>
                    </div>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#ddd5fa] bg-white px-3 py-1.5 font-semibold text-[#4620c4]">
                      <Upload className="h-3.5 w-3.5" /> Attach
                      <input type="file" accept=".pdf,image/jpeg,image/png" className="hidden" onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        if (file.size > 5 * 1024 * 1024) { setError('File must be 5 MB or smaller.'); return; }
                        setPendingDocs((prev) => [...prev.filter((p) => p.docType !== d.type), { docType: d.type, file }]);
                      }} />
                    </label>
                  </div>
                );
              })}
            </div>
          )}

          {/* STEP 5: Access */}
          {step === 4 && (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#ddd5fa] bg-[#f4f1fd] p-4">
                <p className="font-semibold text-[#4620c4]">Role: {selectedRole?.name ?? roleId} (read-only modules)</p>
                <p className="mt-1 text-[11px] text-[#3b3556]">Inherited modules: {inheritedModuleNames.length ? inheritedModuleNames.join(', ') : 'Assigned in Roles & Permissions'}</p>
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => { setAccessMode('email_invite'); clearFieldErr('email'); }} className={`flex-1 rounded-xl border px-4 py-2.5 font-semibold ${accessMode === 'email_invite' ? 'border-[#582BE8] bg-[#f4f1fd] text-[#4620c4]' : 'border-[#e0dbf0]'}`}>Email invite (7-day link)</button>
                <button type="button" onClick={() => { setAccessMode('staff_id'); clearFieldErr('email'); }} className={`flex-1 rounded-xl border px-4 py-2.5 font-semibold ${accessMode === 'staff_id' ? 'border-[#582BE8] bg-[#f4f1fd] text-[#4620c4]' : 'border-[#e0dbf0]'}`}>Temporary password (no email)</button>
              </div>
              {accessMode === 'email_invite' ? (
                <div><label className="mb-1 block font-medium text-[#5d5878]">Login email *</label><input type="email" value={email} onChange={(e) => { setEmail(e.target.value); clearFieldErr('email'); }} className={fieldErrors.email ? errInputCls : inputCls} />{errTxt('email')}</div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block font-medium text-[#5d5878]">Login Staff ID (server-assigned)</label>
                    <input readOnly value={serverStaffCode ?? 'Assigned automatically on save'} className="w-full cursor-not-allowed rounded-xl border border-[#e0dbf0] bg-slate-100 px-3 py-2 font-mono text-xs text-[#5d5878]" />
                  </div>
                  <div>
                    <label className="mb-1 block font-medium text-[#5d5878]">Temporary password (forced change at 1st login)</label>
                    <div className="flex gap-2"><input value={tempPassword} onChange={(e) => setTempPassword(e.target.value)} className={`${inputCls} font-mono`} /><button type="button" onClick={() => setTempPassword(genPassword())} className="rounded-xl border border-[#ddd5fa] px-2.5"><KeyRound className="h-4 w-4 text-[#582BE8]" /></button></div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* STEP 6: Review */}
          {step === 5 && (
            <div className="space-y-3">
              {[
                { idx: 0, title: 'Personal', body: `${firstName} ${fatherName} ${grandfatherName} ${amharicName ? `(${amharicName})` : ''} · ${sex} · ${nationality} · ${isEthiopian ? 'Fayda' : 'Passport'}: ${nationalId} · ${normPhoneForDup ?? phone}` },
                { idx: 1, title: 'Employment', body: `${serverStaffCode ?? '(Generated on save)'} · ${jobTitle} · ${selectedRole?.name ?? roleId} · ${departmentId} · ${empType}` },
                { idx: 2, title: 'Professional', body: showProfessional ? `${profession} · ${qualification === 'Other' ? qualificationOther : qualification} · Licence ${licenceNo} (exp ${licenceExpiry})` : 'Not required for this role' },
                { idx: 3, title: 'Documents', body: `${pendingDocs.length} file(s) attached` },
                { idx: 4, title: 'Access', body: accessMode === 'email_invite' ? `Email invite to ${email}` : 'Server Staff ID + temporary password' },
              ].map((sec) => (
                <div key={sec.title} className="flex items-start justify-between gap-2 rounded-xl border border-[#e7e3f3] bg-[#faf9fd] px-4 py-3">
                  <div><p className="font-semibold text-[#16132b]">{sec.title}</p><p className="text-[#5d5878]">{sec.body}</p></div>
                  <button type="button" onClick={() => setStep(sec.idx)} className="font-semibold text-[#582BE8]">Edit</button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#efecf7] bg-[#faf9fd] px-6 py-3.5 text-xs">
          <div className="flex gap-2">
            <button type="button" onClick={safeClose} className="rounded-xl border border-[#e0dbf0] bg-white px-4 py-2 font-semibold text-[#5d5878]">Cancel</button>
            <button type="button" disabled={busy} onClick={() => void handleSaveDraft()} className="rounded-xl border border-[#ddd5fa] bg-white px-4 py-2 font-semibold text-[#4620c4]">Save Draft</button>
          </div>
          <div className="flex gap-2">
            {step > 0 && <button type="button" onClick={() => { setError(null); setStep(step - 1); }} className="rounded-xl border border-[#e0dbf0] bg-white px-4 py-2 font-semibold text-[#5d5878]">Back</button>}
            {step < STEPS.length - 1 ? (
              <button type="button" onClick={() => validateAndAdvance(step + 1)} className="rounded-xl bg-[#582BE8] px-5 py-2 font-semibold text-white hover:bg-[#4620C4]">Next</button>
            ) : (
              <>
                <button type="button" disabled={busy} onClick={() => void handleFinalSubmit(false)} className="rounded-xl border border-[#582BE8] bg-white px-4 py-2 font-semibold text-[#582BE8]">
                  {editing ? 'Save Changes' : 'Invite Later'}
                </button>
                <button type="button" disabled={busy} onClick={() => void handleFinalSubmit(true)} className="inline-flex items-center gap-1.5 rounded-xl bg-[#582BE8] px-5 py-2 font-semibold text-white hover:bg-[#4620C4]">
                  <Check className="h-3.5 w-3.5" /> {busy ? 'Saving…' : editing ? 'Save & Send Invite' : 'Create & Send Invite'}
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {showLeaveConfirm && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-[#16132b]/65 p-4 backdrop-blur-[2px]"
          onClick={() => !busy && setShowLeaveConfirm(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="unsaved-changes-title"
            className="w-full max-w-md overflow-hidden rounded-2xl border border-[#e0dbf0] bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3 border-b border-[#efecf7] bg-[#faf9fd] px-6 py-4">
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                <AlertTriangle className="h-5 w-5" />
              </span>
              <div>
                <h4 id="unsaved-changes-title" className="text-sm font-bold text-[#16132b]">
                  Unsaved changes
                </h4>
                <p className="mt-0.5 text-xs leading-relaxed text-[#5d5878]">
                  You have unsaved details for this staff member. Save them as a draft or discard before closing.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 px-6 py-4 text-xs">
              <button
                type="button"
                disabled={busy}
                onClick={() => setShowLeaveConfirm(false)}
                className="rounded-xl border border-[#e0dbf0] bg-white px-3.5 py-2 font-semibold text-[#5d5878] hover:bg-[#faf9fd]"
              >
                Keep editing
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  await handleSaveDraft();
                  setShowLeaveConfirm(false);
                  onClose();
                }}
                className="rounded-xl border border-[#582BE8] bg-[#f4f1fd] px-3.5 py-2 font-semibold text-[#4620c4] hover:bg-[#eae3fc]"
              >
                Save draft & close
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setShowLeaveConfirm(false);
                  onClose();
                }}
                className="rounded-xl bg-red-600 px-3.5 py-2 font-semibold text-white hover:bg-red-700"
              >
                Discard & close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
