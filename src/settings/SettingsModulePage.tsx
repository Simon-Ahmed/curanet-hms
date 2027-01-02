import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BedDouble,
  Bell,
  Building2,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  FileText,
  FlaskConical,
  Hash,
  History,
  Palette,
  RefreshCw,
  RotateCcw,
  Users,
  X,
} from 'lucide-react';
import type { HmsPageProps } from '../hms/HmsPages';
import {
  buildImpactSummaryLine,
  evaluatePriceOnDate,
  formatGeneratedId,
  isBookingOutsideHours,
  isReadableBrandColor,
  renderTemplatePreview,
  type WorkingHoursMap,
} from './impactEngine';
import {
  callSettingsAdmin,
  loadSettingsWorkspace,
  markNotificationRead,
  type HospitalBranchRow,
  type HospitalDepartmentRow,
  type HospitalTemplateRow,
  type SettingsHistoryRow,
  type SettingsWorkspaceData,
} from './settingsApi';
import {
  CancelActionButton,
  DangerBox,
  FIELD_BASE,
  FIELD_ERROR,
  FIELD_READONLY,
  ImpactBox,
  SaveActionButton,
  UnsavedBadge,
} from './SettingsUi';
import VisitFlowSettingsCard from '../visits/VisitFlowSettingsCard';

type SettingsSection =
  | 'identity'
  | 'branches'
  | 'departments'
  | 'beds'
  | 'schedule'
  | 'pricing'
  | 'formats'
  | 'clinical'
  | 'templates'
  | 'history'
  | 'notifications';

const MENU: Array<{ id: SettingsSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'identity', label: 'Hospital Identity & Colour', icon: Palette },
  { id: 'branches', label: 'Branches', icon: Building2 },
  { id: 'departments', label: 'Departments & Heads', icon: Users },
  { id: 'beds', label: 'Wards & Beds', icon: BedDouble },
  { id: 'schedule', label: 'Working Hours & Holidays', icon: CalendarClock },
  { id: 'pricing', label: 'Pricing & Payments', icon: CreditCard },
  { id: 'formats', label: 'MRN & Staff ID Formats', icon: Hash },
  { id: 'clinical', label: 'Vital Limits & Lab Critical', icon: FlaskConical },
  { id: 'templates', label: 'Templates', icon: FileText },
  { id: 'history', label: 'History & Undo', icon: History },
  { id: 'notifications', label: 'Notifications', icon: Bell },
];

const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as const;

export default function SettingsModulePage({
  hospital,
  onSettingsChanged,
}: HmsPageProps & { onSettingsChanged?: () => void }) {
  const [section, setSection] = useState<SettingsSection>('identity');
  const [data, setData] = useState<SettingsWorkspaceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState<string | null>(null);

  const [banner, setBanner] = useState<{ kind: 'ok' | 'err'; text: string; conflict?: boolean } | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const inFlightRef = useRef(false);

  // Form states
  const [hospName, setHospName] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [brandColor, setBrandColor] = useState('#582BE8');
  const [reason, setReason] = useState('');

  // Branch form & deactivate modal
  const [newBranch, setNewBranch] = useState({ name: '', code: '', address: '', phone: '' });
  const [deactivateModal, setDeactivateModal] = useState<{
    branch: HospitalBranchRow;
    transferTo: string;
    reason: string;
  } | null>(null);

  // Department rename & head modal
  const [renameModal, setRenameModal] = useState<{ dept: HospitalDepartmentRow; newName: string; reason: string } | null>(null);
  const [headModal, setHeadModal] = useState<{ dept: HospitalDepartmentRow; headStaffId: string; reason: string } | null>(null);
  const [feeModal, setFeeModal] = useState<{ dept: HospitalDepartmentRow; description: string; serviceCode: string; amountEtb: string; departmentKind: 'medical' | 'support' | 'admin'; reason: string } | null>(null);
  const [addDeptModal, setAddDeptModal] = useState<{ name: string; description: string; branchCode: string; departmentKind: 'medical' | 'support' | 'admin'; amountEtb: string; headStaffId: string; reason: string } | null>(null);
  const [modalErr, setModalErr] = useState<string | null>(null);

  // Beds
  const [newBeds, setNewBeds] = useState({ wardName: 'Medical Ward A', prefix: 'Bed', count: 2, branchCode: 'main' });
  const [oosModal, setOosModal] = useState<{ bedId: string; label: string; currentStatus: string; oos: boolean; reason: string } | null>(null);

  // Schedule & Holidays
  const [workingHours, setWorkingHours] = useState<WorkingHoursMap>({});
  const [newHoliday, setNewHoliday] = useState({ holidayDate: '', name: '', reason: '' });

  // Pricing & Payments
  const [priceForm, setPriceForm] = useState({
    serviceCode: 'OPD_CONSULT',
    serviceName: 'General Outpatient Consultation',
    category: 'Consultation',
    amountEtb: '400',
    effectiveFrom: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
    reason: '',
  });
  const [paymentMethods, setPaymentMethods] = useState<Array<{ id: string; label: string; enabled: boolean }>>([]);

  // Formats
  const [mrnFormat, setMrnFormat] = useState('MRN-{SEQ:5}');
  const [staffIdFormat, setStaffIdFormat] = useState('{PREFIX}-{ROLE}-{SEQ:4}');

  // Clinical limits & Lab critical
  const [vitalLimits, setVitalLimits] = useState<Record<string, number>>({
    temp_low: 35.5, temp_high: 38.0,
    bp_sys_low: 90, bp_sys_high: 140,
    bp_dia_low: 60, bp_dia_high: 90,
    pulse_low: 55, pulse_high: 105,
    rr_low: 12, rr_high: 22,
    spo2_low: 94, pain_high: 7,
  });
  const [labForm, setLabForm] = useState({ testName: 'Serum Potassium (K+)', unit: 'mmol/L', lowCritical: '2.5', highCritical: '6.0', reason: '' });

  // Templates
  const [selectedTmplKey, setSelectedTmplKey] = useState<HospitalTemplateRow['template_key']>('receipt');
  const [tmplTitle, setTmplTitle] = useState('');
  const [tmplBody, setTmplBody] = useState('');

  // Restore modal (Undo never erases history!)
  const [restoreTarget, setRestoreTarget] = useState<{ entry: SettingsHistoryRow; reason: string } | null>(null);

  const hydrate = useCallback((ws: SettingsWorkspaceData) => {
    setHospName(ws.settings.hospital_name);
    setLogoUrl(ws.settings.logo_url || '');
    setBrandColor(ws.settings.brand_color || '#582BE8');
    setWorkingHours(ws.settings.working_hours || {});
    setPaymentMethods(ws.settings.payment_methods || []);
    setMrnFormat(ws.settings.mrn_format || 'MRN-{SEQ:5}');
    setStaffIdFormat(ws.settings.staff_id_format || '{PREFIX}-{ROLE}-{SEQ:4}');
    if (ws.alertLimits) setVitalLimits(ws.alertLimits);
    const activeTmpl = ws.templates.find((t) => t.template_key === selectedTmplKey) ?? ws.templates[0];
    if (activeTmpl) {
      setSelectedTmplKey(activeTmpl.template_key);
      setTmplTitle(activeTmpl.title);
      setTmplBody(activeTmpl.body);
    }
  }, [selectedTmplKey]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setLoadErr(null);
    try {
      const ws = await loadSettingsWorkspace(hospital.id);
      setData(ws);
      hydrate(ws);
    } catch (e) {
      setLoadErr(e instanceof Error ? e.message : 'Could not load hospital settings.');
    } finally {
      setLoading(false);
    }
  }, [hospital.id, hydrate]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Guaranteed single-flight atomic save (Save spinner + cannot click twice!)
  const runSave = async (key: string, payload: Record<string, unknown>, successMsg: string, onDone?: () => void) => {
    if (inFlightRef.current) return false;
    inFlightRef.current = true;
    setSavingKey(key);
    setBanner(null);
    setModalErr(null);
    try {
      const res = await callSettingsAdmin<{
        settings?: SettingsWorkspaceData['settings'];
        beds?: SettingsWorkspaceData['beds'];
      }>({
        hospitalId: hospital.id,
        expectedVersion: data?.settings.version,
        reason: reason.trim() || undefined,
        ...payload,
      });
      if (Array.isArray(res?.beds)) {
        setData((prev) => (prev ? { ...prev, beds: res.beds!, settings: res.settings ?? prev.settings } : prev));
      }
      setReason('');
      setBanner({
        kind: 'ok',
        text: Array.isArray(res?.beds) && key === 'add_beds'
          ? `${successMsg} (now ${res.beds.length} bed(s) total).`
          : successMsg,
      });
      onDone?.();
      await refresh();
      onSettingsChanged?.();
      return true;
    } catch (e) {
      const err = e as Error & { status?: number };
      const msgText = err.message || 'Save failed. Nothing was changed.';
      setModalErr(msgText);
      setBanner({
        kind: 'err',
        text: msgText,
        conflict: err.status === 409,
      });
      return false;
    } finally {
      inFlightRef.current = false;
      setSavingKey(null);
    }
  };

  const colorCheck = useMemo(() => isReadableBrandColor(brandColor), [brandColor]);
  const identityDirty = Boolean(
    data &&
      (hospName.trim() !== data.settings.hospital_name ||
        logoUrl.trim() !== (data.settings.logo_url || '') ||
        brandColor.trim().toUpperCase() !== (data.settings.brand_color || '#582BE8').toUpperCase()),
  );
  const hoursDirty = Boolean(
    data && JSON.stringify(workingHours) !== JSON.stringify(data.settings.working_hours),
  );
  const payDirty = Boolean(
    data && JSON.stringify(paymentMethods) !== JSON.stringify(data.settings.payment_methods),
  );
  const formatDirty = Boolean(
    data && (mrnFormat !== data.settings.mrn_format || staffIdFormat !== data.settings.staff_id_format),
  );
  const currentTmplObj = data?.templates.find((t) => t.template_key === selectedTmplKey);
  const tmplDirty = Boolean(currentTmplObj && (tmplTitle !== currentTmplObj.title || tmplBody !== currentTmplObj.body));

  const unreadNotifs = useMemo(
    () => (data?.notifications ?? []).filter((n) => !n.is_read).length,
    [data?.notifications],
  );

  // Live preview of bookings flagged outside proposed working hours
  const flaggedBookingsPreview = useMemo(() => {
    if (!data) return 0;
    return data.appointments.filter(
      (a) => ['scheduled', 'checked_in', 'waiting'].includes(a.status) && isBookingOutsideHours(a.appointment_date, a.scheduled_time, workingHours),
    ).length;
  }, [data, workingHours]);

  // Live preview of old vs new effective date price (e.g. Dec 31 = 300, Jan 1 = 400!)
  const priceBeforeDate = useMemo(() => {
    if (!data || !priceForm.effectiveFrom) return null;
    const d = new Date(`${priceForm.effectiveFrom}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 1);
    return d.toISOString().slice(0, 10);
  }, [data, priceForm.effectiveFrom]);

  const currentPriceOnDayBefore = useMemo(
    () => (data && priceBeforeDate ? evaluatePriceOnDate(data.prices, priceForm.serviceCode, priceBeforeDate) : null),
    [data, priceBeforeDate, priceForm.serviceCode],
  );

  if (loadErr && !data) {
    return (
      <div className="min-h-[60vh] bg-[#F8F9FD] p-6">
        <div className="mx-auto max-w-lg rounded-[12px] border border-[#FECACA] bg-white p-8 text-center">
          <DangerBox title="Could not load settings" message={loadErr} />
          <div className="mt-4">
            <SaveActionButton busy={loading} label="Retry" onClick={() => void refresh()} />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="-m-5 min-h-[calc(100vh-61px)] bg-[#F8F9FD] p-5 font-[Inter,sans-serif] sm:-m-8 sm:p-8 lg:-mx-10 lg:px-10">
      <div className="mx-auto max-w-[1440px] space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[#E2E8F0] bg-white px-6 py-4">
          <div>
            <h1 className="text-xl font-bold text-[#1E293B]">Hospital Settings &amp; Impact Rules</h1>
            <p className="text-xs text-[#64748B]">
              Every change previews what updates, what stays the same, and who is told. Version{' '}
              <strong className="text-[#1E293B]">v{data?.settings.version ?? 1}</strong>.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {(identityDirty || hoursDirty || payDirty || formatDirty || tmplDirty) && <UnsavedBadge />}
            <button
              type="button"
              onClick={() => void refresh()}
              className="rounded-[10px] border border-[#E2E8F0] bg-white p-2 text-[#64748B] hover:bg-[#F8F9FD]"
              title="Reload latest settings"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Success / Error Feedback Banner */}
        {banner && (
          <div
            className={`flex flex-wrap items-center justify-between gap-3 rounded-[12px] border px-4 py-3 text-sm font-medium ${
              banner.kind === 'ok'
                ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]'
                : 'border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]'
            }`}
          >
            <div className="flex items-center gap-2">
              {banner.kind === 'ok' ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertTriangle className="h-4 w-4 shrink-0" />}
              <span>{banner.text}</span>
            </div>
            <div className="flex items-center gap-2">
              {banner.conflict && (
                <button
                  type="button"
                  onClick={() => {
                    setBanner(null);
                    void refresh();
                  }}
                  className="rounded-lg bg-[#DC2626] px-3 py-1 text-xs font-semibold text-white"
                >
                  Reload
                </button>
              )}
              <button type="button" onClick={() => setBanner(null)}><X className="h-4 w-4" /></button>
            </div>
          </div>
        )}

        <div className="grid gap-5 lg:grid-cols-[260px_1fr]">
          {/* Left Settings Menu (Selected: bg #EEECFE, text #4419C6) */}
          <aside className="h-fit rounded-[12px] border border-[#E2E8F0] bg-white p-2.5">
            <nav className="space-y-1">
              {MENU.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSection(item.id);
                      setBanner(null);
                    }}
                    className={`flex w-full items-center justify-between rounded-[10px] px-3 py-2.5 text-left text-xs font-semibold transition ${
                      active
                        ? 'bg-[#EEECFE] text-[#4419C6]'
                        : 'text-[#1E293B] hover:bg-[#F8F9FD]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.id === 'notifications' && unreadNotifs > 0 && (
                      <span className="rounded-full bg-[#582BE8] px-1.5 py-0.5 text-[10px] text-white">
                        {unreadNotifs}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </aside>

          {/* Main Content Panel */}
          <section className="space-y-5">
            {/* 1. IDENTITY, LOGO & COLOUR */}
            {section === 'identity' && data && (
              <div className="space-y-4">
                <div className="space-y-4 rounded-[12px] border border-[#E2E8F0] bg-white p-6">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-bold text-[#1E293B]">Hospital name</h2>
                    {hospName.trim() !== data.settings.hospital_name && <UnsavedBadge />}
                  </div>
                  <ImpactBox
                    changeKey="hospital_name"
                    affectedLine={buildImpactSummaryLine({ staff: data.counts.staff, appointments: data.counts.appointments })}
                  />
                  <div className="grid gap-4 md:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#1E293B]">Current hospital name (read-only)</label>
                      <input value={data.settings.hospital_name} readOnly className={FIELD_READONLY} />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#1E293B]">New hospital name</label>
                      <input value={hospName} onChange={(e) => setHospName(e.target.value)} className={hospName.trim().length > 0 && hospName.trim().length < 3 ? FIELD_ERROR : FIELD_BASE} />
                      {hospName.trim().length < 3 && <p className="mt-1 text-xs text-[#DC2626]">Name must be at least 3 characters.</p>}
                    </div>
                  </div>
                  <input placeholder="Reason for rename (logged in audit log)" value={reason} onChange={(e) => setReason(e.target.value)} className={FIELD_BASE} />
                  <div className="flex justify-end gap-2">
                    <CancelActionButton onClick={() => setHospName(data.settings.hospital_name)} />
                    <SaveActionButton
                      busy={savingKey === 'name'}
                      disabled={hospName.trim() === data.settings.hospital_name || hospName.trim().length < 3}
                      label="Save hospital name"
                      onClick={() => void runSave('name', { action: 'update_hospital_name', hospitalName: hospName }, 'Hospital name updated across live screens. Issued documents unchanged.')}
                    />
                  </div>
                </div>

                {/* Logo */}
                <div className="space-y-4 rounded-[12px] border border-[#E2E8F0] bg-white p-6">
                  <h2 className="text-base font-bold text-[#1E293B]">Hospital logo</h2>
                  <ImpactBox changeKey="logo" affectedLine="Updates Login, sidebar, new printouts, and new ID cards." />
                  <div className="flex flex-wrap items-center gap-4">
                    <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-[12px] border border-[#E2E8F0] bg-[#F8F9FD]">
                      {logoUrl ? <img src={logoUrl} alt="Logo preview" className="h-full w-full object-contain p-1" /> : <span className="text-[10px] text-[#64748B]">Default</span>}
                    </div>
                    <div className="min-w-[240px] flex-1">
                      <input value={logoUrl} onChange={(e) => setLogoUrl(e.target.value)} placeholder="https://… or upload an image file below" className={FIELD_BASE} />
                      <label className="mt-2 inline-block cursor-pointer text-xs font-semibold text-[#582BE8] hover:underline">
                        Upload PNG / JPG logo
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            const reader = new FileReader();
                            reader.onload = () => setLogoUrl(String(reader.result ?? ''));
                            reader.readAsDataURL(f);
                          }}
                        />
                      </label>
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <CancelActionButton onClick={() => setLogoUrl(data.settings.logo_url || '')} />
                    <SaveActionButton
                      busy={savingKey === 'logo'}
                      disabled={logoUrl.trim() === (data.settings.logo_url || '')}
                      label="Save logo"
                      onClick={() => void runSave('logo', { action: 'update_logo', logoUrl }, 'Logo updated. Previously printed cards stay unchanged.')}
                    />
                  </div>
                </div>

                {/* Brand Colour with WCAG AA contrast refusal */}
                <div className="space-y-4 rounded-[12px] border border-[#E2E8F0] bg-white p-6">
                  <h2 className="text-base font-bold text-[#1E293B]">Hospital colour</h2>
                  <ImpactBox
                    changeKey="brand_color"
                    affectedLine={`Contrast with white button text: ${colorCheck.ratio}:1 (minimum 4.5:1 required).`}
                  />
                  {!colorCheck.valid && (
                    <DangerBox title="Unreadable colour refused" message={colorCheck.error || 'Choose a darker colour.'} />
                  )}
                  <div className="flex flex-wrap items-center gap-4">
                    <input type="color" value={/^#[0-9a-fA-F]{6}$/.test(brandColor) ? brandColor : '#582BE8'} onChange={(e) => setBrandColor(e.target.value.toUpperCase())} className="h-11 w-14 cursor-pointer rounded-[10px] border border-[#E2E8F0] p-1" />
                    <div className="w-44">
                      <input value={brandColor} onChange={(e) => setBrandColor(e.target.value.toUpperCase())} className={!colorCheck.valid ? FIELD_ERROR : FIELD_BASE} />
                    </div>
                    <button
                      type="button"
                      style={{ backgroundColor: /^#[0-9a-fA-F]{6}$/.test(brandColor) ? brandColor : '#582BE8' }}
                      className="rounded-[10px] px-4 py-2 text-sm font-semibold text-white"
                    >
                      Button preview
                    </button>
                  </div>
                  <div className="flex justify-end gap-2">
                    <CancelActionButton onClick={() => setBrandColor(data.settings.brand_color || '#582BE8')} />
                    <SaveActionButton
                      busy={savingKey === 'color'}
                      disabled={!colorCheck.valid || brandColor.toUpperCase() === (data.settings.brand_color || '#582BE8').toUpperCase()}
                      label="Save colour"
                      onClick={() => void runSave('color', { action: 'update_brand_color', brandColor }, 'Hospital colour updated. Status and danger colours stay unchanged.')}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* 2. BRANCHES */}
            {section === 'branches' && data && (
              <div className="space-y-4">
                <div className="space-y-4 rounded-[12px] border border-[#E2E8F0] bg-white p-6">
                  <h2 className="text-base font-bold text-[#1E293B]">Add branch</h2>
                  <ImpactBox changeKey="add_branch" affectedLine="Adds branch to staff, booking, stock, and report selectors." />
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <input placeholder="Branch name *" value={newBranch.name} onChange={(e) => setNewBranch({ ...newBranch, name: e.target.value })} className={FIELD_BASE} />
                    <input placeholder="Code (e.g. bole)" value={newBranch.code} onChange={(e) => setNewBranch({ ...newBranch, code: e.target.value })} className={FIELD_BASE} />
                    <input placeholder="Address" value={newBranch.address} onChange={(e) => setNewBranch({ ...newBranch, address: e.target.value })} className={FIELD_BASE} />
                    <input placeholder="Phone" value={newBranch.phone} onChange={(e) => setNewBranch({ ...newBranch, phone: e.target.value })} className={FIELD_BASE} />
                  </div>
                  <div className="flex justify-end">
                    <SaveActionButton
                      busy={savingKey === 'add_branch'}
                      disabled={newBranch.name.trim().length < 2}
                      label="Add branch"
                      onClick={() =>
                        void runSave('add_branch', { action: 'add_branch', ...newBranch }, `Branch "${newBranch.name}" added.`, () =>
                          setNewBranch({ name: '', code: '', address: '', phone: '' }),
                        )
                      }
                    />
                  </div>
                </div>

                <div className="overflow-hidden rounded-[12px] border border-[#E2E8F0] bg-white">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-[#E2E8F0] bg-[#F8F9FD] text-[11px] font-bold uppercase text-[#64748B]">
                      <tr><th className="px-5 py-3">Branch</th><th className="px-4 py-3">Code</th><th className="px-4 py-3">Staff</th><th className="px-4 py-3">Bookings</th><th className="px-4 py-3">Status</th><th className="px-5 py-3 text-right">Action</th></tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1F5F9]">
                      {data.branches.map((br) => {
                        const sCnt = data.staff.filter((s) => s.branch_id === br.code && ['active', 'invited', 'draft'].includes(s.status)).length;
                        const aCnt = data.appointments.filter((a) => a.branch_id === br.code && ['scheduled', 'checked_in', 'waiting'].includes(a.status)).length;
                        return (
                          <tr key={br.id} className="h-[56px]">
                            <td className="px-5 font-semibold text-[#1E293B]">{br.name} {br.is_main && <span className="ml-1 rounded bg-[#EEECFE] px-1.5 py-0.5 text-[10px] text-[#4419C6]">Main</span>}</td>
                            <td className="px-4 font-mono text-xs text-[#64748B]">{br.code}</td>
                            <td className="px-4 text-xs">{sCnt}</td>
                            <td className="px-4 text-xs">{aCnt}</td>
                            <td className="px-4">
                              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${br.is_active ? 'bg-[#DCFCE7] text-[#15803D]' : 'bg-[#F1F5F9] text-[#64748B]'}`}>
                                {br.is_active ? 'Active' : 'Inactive'}
                              </span>
                            </td>
                            <td className="px-5 text-right">
                              {!br.is_main && br.is_active && (
                                <button
                                  type="button"
                                  onClick={() => setDeactivateModal({ branch: br, transferTo: data.branches.find((b) => b.is_active && b.id !== br.id)?.code ?? '', reason: '' })}
                                  className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-1.5 text-xs font-semibold text-[#DC2626]"
                                >
                                  Deactivate
                                </button>
                              )}
                              {!br.is_active && (
                                <button
                                  type="button"
                                  onClick={() => void runSave(`re_${br.id}`, { action: 'reactivate_branch', branchId: br.id, reason: 'Reactivated branch' }, `Branch "${br.name}" reactivated.`)}
                                  className="rounded-lg border border-[#E2E8F0] px-3 py-1.5 text-xs font-semibold text-[#4419C6]"
                                >
                                  Reactivate
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* 3. DEPARTMENTS & HEADS */}
            {section === 'departments' && data && (() => {
              const NON_MED_FALLBACK = new Set([
                'billing', 'finance', 'pharmacy', 'laboratory', 'lab', 'nursing', 'outpatient', 'opd',
                'imaging', 'radiology', 'inventory', 'procurement', 'reception', 'records', 'medical records',
                'triage', 'hr', 'admin', 'administration', 'settings', 'audit',
              ]);
              const inferKind = (d: HospitalDepartmentRow): 'medical' | 'support' | 'admin' => {
                if (d.department_kind === 'medical' || d.department_kind === 'support' || d.department_kind === 'admin') return d.department_kind;
                const n = d.name.trim().toLowerCase();
                if (['billing', 'finance', 'accounting', 'hr', 'admin', 'administration', 'settings', 'audit'].includes(n)) return 'admin';
                if (NON_MED_FALLBACK.has(n)) return 'support';
                return 'medical';
              };
              const getCurrentFee = (d: HospitalDepartmentRow): number | null => {
                const slug = d.name.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 32);
                const code = (d.consultation_service_code || `CONSULT_${slug}`).toUpperCase();
                const today = new Date().toISOString().slice(0, 10);
                const match = data.prices
                  .filter((p) => p.service_code.toUpperCase() === code && p.effective_from.slice(0, 10) <= today)
                  .sort((a, b) => b.effective_from.localeCompare(a.effective_from))[0];
                return match ? Number(match.amount_etb) : null;
              };
              const medicalDepts = data.departments.filter((d) => inferKind(d) === 'medical');
              const supportDepts = data.departments.filter((d) => inferKind(d) !== 'medical');

              const renderDeptTable = (title: string, subtitle: string, rows: HospitalDepartmentRow[], showFee: boolean) => (
                <div className="overflow-hidden rounded-[12px] border border-[#E2E8F0] bg-white">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] px-6 py-4">
                    <div>
                      <h2 className="text-base font-bold text-[#1E293B]">{title}</h2>
                      <p className="text-xs text-[#64748B]">{subtitle}</p>
                    </div>
                    {showFee && (
                      <button
                        type="button"
                        onClick={() => {
                          setModalErr(null);
                          setAddDeptModal({
                            name: '',
                            description: '',
                            branchCode: data.branches[0]?.code ?? 'main',
                            departmentKind: 'medical',
                            amountEtb: '',
                            headStaffId: '',
                            reason: '',
                          });
                        }}
                        className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[8px] bg-[#582BE8] px-4 text-xs font-semibold text-white hover:bg-[#4419C6]"
                      >
                        + Add medical department
                      </button>
                    )}
                  </div>
                  {rows.length === 0 ? (
                    <div className="p-6 text-center text-sm text-[#64748B]">
                      {showFee ? 'No medical departments yet. Click "+ Add medical department" to create Neurology, Internal Medicine, Pediatrics, Dental, etc.' : 'No support or operational units.'}
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[700px] text-left text-sm">
                        <thead className="border-b border-[#E2E8F0] bg-[#F8F9FD] text-[11px] font-bold uppercase text-[#64748B]">
                          <tr>
                            <th className="px-5 py-3">Department</th>
                            {showFee && <th className="px-4 py-3">Consult fee</th>}
                            <th className="px-4 py-3">Current head</th>
                            <th className="px-4 py-3">Staff</th>
                            <th className="px-4 py-3">Pending</th>
                            <th className="px-5 py-3 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F1F5F9]">
                          {rows.map((d) => {
                            const sCnt = data.staff.filter((s) => s.department_id === d.name).length;
                            const pCnt = data.approvals.filter((ap) => ap.department_id === d.id && ap.status === 'pending').length;
                            const fee = getCurrentFee(d);
                            const kind = inferKind(d);
                            return (
                              <tr key={d.id} className={`min-h-[60px] ${!d.is_active ? 'bg-[#F8F9FD] opacity-60' : ''}`}>
                                <td className="px-5 py-3">
                                  <div className="flex items-center gap-2 font-semibold text-[#1E293B]">
                                    <span>{d.name}</span>
                                    {!d.is_active && <span className="rounded-full bg-[#F1F5F9] px-2 py-0.5 text-[10px] font-semibold text-[#64748B]">Inactive</span>}
                                  </div>
                                  {d.description && <p className="text-[11px] text-[#64748B]">{d.description}</p>}
                                </td>
                                {showFee && (
                                  <td className="px-4 py-3 text-xs">
                                    {fee !== null ? (
                                      <span className="inline-flex whitespace-nowrap rounded-full border border-[#BBF7D0] bg-[#F0FDF4] px-2.5 py-0.5 font-semibold text-[#15803D]">{fee} ETB</span>
                                    ) : (
                                      <span className="inline-flex whitespace-nowrap rounded-full border border-[#FED7AA] bg-[#FFF7ED] px-2.5 py-0.5 font-semibold text-[#C2410C]">No fee set</span>
                                    )}
                                  </td>
                                )}
                                <td className="px-4 py-3 text-xs">{d.head_name || <span className="font-semibold text-[#C2410C]">No reviewer</span>}</td>
                                <td className="px-4 py-3 text-xs">{sCnt}</td>
                                <td className="px-4 py-3 text-xs">{pCnt}</td>
                                <td className="px-5 py-3 text-right">
                                  <div className="flex flex-wrap items-center justify-end gap-2">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setModalErr(null);
                                        setFeeModal({
                                          dept: d,
                                          description: String(d.description ?? ''),
                                          serviceCode: String(d.consultation_service_code ?? ''),
                                          amountEtb: fee !== null ? String(fee) : '',
                                          departmentKind: kind,
                                          reason: '',
                                        });
                                      }}
                                      className="whitespace-nowrap rounded-lg border border-[#DDD6FE] bg-[#F8F9FD] px-3 py-1.5 text-xs font-semibold text-[#582BE8] hover:bg-[#EEECFE]"
                                    >
                                      {showFee ? 'Fee & details' : 'Edit / move'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => { setModalErr(null); setRenameModal({ dept: d, newName: d.name, reason: '' }); }}
                                      className="whitespace-nowrap rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-[#1E293B] hover:bg-[#F8F9FD]"
                                    >
                                      Rename
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => { setModalErr(null); setHeadModal({ dept: d, headStaffId: d.head_staff_id ?? '', reason: '' }); }}
                                      className="whitespace-nowrap rounded-lg bg-[#EEECFE] px-3 py-1.5 text-xs font-semibold text-[#4419C6] hover:bg-[#E0DBFE]"
                                    >
                                      Change head
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void runSave(`tgl_${d.id}`, { action: 'toggle_department_active', departmentId: d.id, isActive: !d.is_active }, d.is_active ? `Deactivated ${d.name}.` : `Reactivated ${d.name}.`)}
                                      className="whitespace-nowrap rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#64748B] hover:bg-[#F1F5F9]"
                                    >
                                      {d.is_active ? 'Deactivate' : 'Activate'}
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );

              return (
                <div className="space-y-5">
                  {renderDeptTable(
                    'Medical Departments (Clinics)',
                    'Shown in Triage and consultation fee setup (e.g. Neurology, Neurosurgery, Internal Medicine, Pediatrics, Dental).',
                    medicalDepts,
                    true,
                  )}
                  {renderDeptTable(
                    'Support & Operational Units',
                    'Hospital service/module units (Billing, Pharmacy, Laboratory, Nursing, Outpatient). Hidden from the Triage medical clinic picker.',
                    supportDepts,
                    false,
                  )}
                  {data.approvals.length > 0 && (
                    <div className="rounded-[12px] border border-[#E2E8F0] bg-white p-5">
                      <h3 className="mb-3 text-sm font-bold text-[#1E293B]">Approval routing status</h3>
                      <div className="space-y-2 text-xs">
                        {data.approvals.map((a) => (
                          <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#E2E8F0] p-3">
                            <span><strong>{a.title}</strong> · {a.department_name}</span>
                            <span className={`rounded-full px-2.5 py-0.5 font-semibold ${a.reviewer_status === 'no_reviewer' ? 'bg-[#FEF2F2] text-[#DC2626]' : 'bg-[#EFF6FF] text-[#1D4ED8]'}`}>
                              {a.status}: {a.reviewer_name}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* 4. WARDS & BEDS */}
            {section === 'beds' && data && (
              <div className="space-y-4">
                <div className="space-y-4 rounded-[12px] border border-[#E2E8F0] bg-white p-6">
                  <h2 className="text-base font-bold text-[#1E293B]">Add beds</h2>
                  <ImpactBox changeKey="add_beds" affectedLine={`Currently ${data.beds.length} beds total. Past occupancy snapshots stay unchanged.`} />
                  <div className="grid gap-3 sm:grid-cols-4">
                    <input value={newBeds.wardName} onChange={(e) => setNewBeds({ ...newBeds, wardName: e.target.value })} placeholder="Ward name" className={FIELD_BASE} />
                    <input value={newBeds.prefix} onChange={(e) => setNewBeds({ ...newBeds, prefix: e.target.value })} placeholder="Label prefix" className={FIELD_BASE} />
                    <input type="number" min={1} max={50} value={newBeds.count} onChange={(e) => setNewBeds({ ...newBeds, count: Number(e.target.value) })} className={FIELD_BASE} />
                    <SaveActionButton
                      busy={savingKey === 'add_beds'}
                      label={`Add ${newBeds.count} bed(s)`}
                      onClick={() => void runSave('add_beds', { action: 'add_beds', ...newBeds }, `Added ${newBeds.count} bed(s) to ${newBeds.wardName}.`)}
                    />
                  </div>
                </div>

                <div className="rounded-[12px] border border-[#E2E8F0] bg-white p-6">
                  <h3 className="mb-3 text-sm font-bold text-[#1E293B]">
                    Live Bed Map ({data.beds.length} beds · out-of-service beds appear grey)
                  </h3>
                  {data.beds.length === 0 ? (
                    <div className="rounded-[12px] border border-dashed border-[#CBD5E1] bg-[#F8F9FD] p-8 text-center text-xs text-[#64748B]">
                      No beds found yet. Add beds above (if you already added beds and still see 0, make sure the updated <code className="font-mono">settings-admin</code> function is deployed and the RLS patch migration is run).
                    </div>
                  ) : (
                  <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
                    {data.beds.map((b) => {
                      const isOos = b.status === 'out_of_service';
                      return (
                        <div
                          key={b.id}
                          className={`rounded-[12px] border p-4 text-xs ${
                            isOos
                              ? 'border-[#CBD5E1] bg-[#E2E8F0] text-[#475569]'
                              : b.status === 'occupied'
                                ? 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]'
                                : b.status === 'cleaning'
                                  ? 'border-[#FED7AA] bg-[#FFF7ED] text-[#C2410C]'
                                  : 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]'
                          }`}
                        >
                          <p className="font-bold">{b.bed_label}</p>
                          <p className="opacity-80">{b.ward_name}</p>
                          <p className="mt-1 font-semibold uppercase">{b.status.replace(/_/g, ' ')}</p>
                          {b.out_of_service_reason && <p className="mt-1 text-[10px]">Reason: {b.out_of_service_reason}</p>}
                          <button
                            type="button"
                            onClick={() => setOosModal({ bedId: b.id, label: `${b.ward_name} · ${b.bed_label}`, currentStatus: b.status, oos: !isOos, reason: '' })}
                            className="mt-3 w-full rounded-lg border border-current/30 bg-white/80 py-1 font-semibold"
                          >
                            {isOos ? 'Return to service' : 'Mark out of service'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                  )}
                </div>
              </div>
            )}

            {/* 5. WORKING HOURS & HOLIDAYS */}
            {section === 'schedule' && data && (
              <div className="space-y-4">
                <div className="space-y-4 rounded-[12px] border border-[#E2E8F0] bg-white p-6">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-bold text-[#1E293B]">Working hours</h2>
                    {hoursDirty && <UnsavedBadge />}
                  </div>
                  <ImpactBox
                    changeKey="working_hours"
                    affectedLine={`Affects available booking slots. ${flaggedBookingsPreview} existing booking(s) will be flagged outside new hours.`}
                  />
                  <div className="space-y-2">
                    {DAYS.map((day) => {
                      const row = workingHours[day] ?? { open: '08:00', close: '17:00', closed: false };
                      return (
                        <div key={day} className="flex flex-wrap items-center gap-3 rounded-[10px] border border-[#E2E8F0] px-4 py-2.5 text-xs">
                          <span className="w-24 font-bold capitalize text-[#1E293B]">{day}</span>
                          <label className="flex items-center gap-1.5 font-medium text-[#64748B]">
                            <input
                              type="checkbox"
                              checked={row.closed}
                              onChange={(e) => setWorkingHours((wh) => ({ ...wh, [day]: { ...row, closed: e.target.checked } }))}
                              className="accent-[#582BE8]"
                            />
                            Closed
                          </label>
                          <input type="time" disabled={row.closed} value={row.open} onChange={(e) => setWorkingHours((wh) => ({ ...wh, [day]: { ...row, open: e.target.value } }))} className={row.closed ? `${FIELD_READONLY} w-32` : `${FIELD_BASE} w-32`} />
                          <span className="text-[#64748B]">to</span>
                          <input type="time" disabled={row.closed} value={row.close} onChange={(e) => setWorkingHours((wh) => ({ ...wh, [day]: { ...row, close: e.target.value } }))} className={row.closed ? `${FIELD_READONLY} w-32` : `${FIELD_BASE} w-32`} />
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex justify-end gap-2">
                    <CancelActionButton onClick={() => setWorkingHours(data.settings.working_hours)} />
                    <SaveActionButton
                      busy={savingKey === 'hours'}
                      disabled={!hoursDirty}
                      label="Save working hours"
                      onClick={() => void runSave('hours', { action: 'update_working_hours', workingHours }, `Working hours updated. ${flaggedBookingsPreview} booking(s) flagged.`)}
                    />
                  </div>
                </div>

                <div className="space-y-4 rounded-[12px] border border-[#E2E8F0] bg-white p-6">
                  <h2 className="text-base font-bold text-[#1E293B]">Add holiday</h2>
                  <DangerBox title="Routine bookings blocked" message="Patients cannot book routine visits on a holiday. Emergency services always stay open." />
                  <div className="grid gap-3 sm:grid-cols-4">
                    <input type="date" value={newHoliday.holidayDate} onChange={(e) => setNewHoliday({ ...newHoliday, holidayDate: e.target.value })} className={FIELD_BASE} />
                    <input placeholder="Holiday name (e.g. Meskel)" value={newHoliday.name} onChange={(e) => setNewHoliday({ ...newHoliday, name: e.target.value })} className={FIELD_BASE} />
                    <input placeholder="Notice / reason" value={newHoliday.reason} onChange={(e) => setNewHoliday({ ...newHoliday, reason: e.target.value })} className={FIELD_BASE} />
                    <SaveActionButton
                      busy={savingKey === 'holiday'}
                      disabled={!newHoliday.holidayDate || newHoliday.name.trim().length < 2}
                      label="Add holiday"
                      onClick={() =>
                        void runSave('holiday', { action: 'add_holiday', ...newHoliday }, `Holiday "${newHoliday.name}" added. Emergency stays open.`, () =>
                          setNewHoliday({ holidayDate: '', name: '', reason: '' }),
                        )
                      }
                    />
                  </div>
                  <div className="space-y-2 pt-2 text-xs">
                    {data.holidays.map((h) => (
                      <div key={h.id} className="flex items-center justify-between rounded-[10px] border border-[#E2E8F0] px-4 py-2.5">
                        <span><strong>{h.holiday_date}</strong> · {h.name}</span>
                        <span className="rounded-full bg-[#DCFCE7] px-2.5 py-0.5 font-semibold text-[#15803D]">Emergency Open</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* 6. PRICING & PAYMENT METHODS */}
            {section === 'pricing' && data && (
              <div className="space-y-4">
                <div className="space-y-4 rounded-[12px] border border-[#E2E8F0] bg-white p-6">
                  <h2 className="text-base font-bold text-[#1E293B]">Change service price (effective date)</h2>
                  <ImpactBox
                    changeKey="change_price"
                    affectedLine={`Old price (${priceBeforeDate}): ${currentPriceOnDayBefore ?? '—'} ETB → New price (from ${priceForm.effectiveFrom}): ${priceForm.amountEtb || '—'} ETB.`}
                    extraNote="An invoice made the day before stays at the old price. An already paid appointment is never charged again."
                  />
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <input value={priceForm.serviceCode} onChange={(e) => setPriceForm({ ...priceForm, serviceCode: e.target.value.toUpperCase() })} placeholder="Service code" className={FIELD_BASE} />
                    <input value={priceForm.serviceName} onChange={(e) => setPriceForm({ ...priceForm, serviceName: e.target.value })} placeholder="Service name" className={FIELD_BASE} />
                    <input type="number" min={0} value={priceForm.amountEtb} onChange={(e) => setPriceForm({ ...priceForm, amountEtb: e.target.value })} placeholder="New ETB price" className={FIELD_BASE} />
                    <input type="date" value={priceForm.effectiveFrom} onChange={(e) => setPriceForm({ ...priceForm, effectiveFrom: e.target.value })} className={FIELD_BASE} />
                  </div>
                  <input value={priceForm.reason} onChange={(e) => setPriceForm({ ...priceForm, reason: e.target.value })} placeholder="Reason for price change (required)…" className={priceForm.reason.trim() ? FIELD_BASE : FIELD_ERROR} />
                  <div className="flex justify-end">
                    <SaveActionButton
                      busy={savingKey === 'price'}
                      disabled={!priceForm.reason.trim() || !priceForm.serviceCode.trim() || Number(priceForm.amountEtb) < 0}
                      label="Schedule price change"
                      onClick={() =>
                        void runSave('price', { action: 'change_price', ...priceForm, amountEtb: Number(priceForm.amountEtb) }, `Price updated: ${priceForm.serviceName} = ${priceForm.amountEtb} ETB from ${priceForm.effectiveFrom}.`, () =>
                          setPriceForm((p) => ({ ...p, reason: '' })),
                        )
                      }
                    />
                  </div>
                  <div className="overflow-hidden rounded-[10px] border border-[#E2E8F0]">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#F8F9FD] font-bold text-[#64748B]"><tr><th className="p-3">Service</th><th className="p-3">ETB</th><th className="p-3">Effective From</th><th className="p-3">Reason</th></tr></thead>
                      <tbody className="divide-y divide-[#F1F5F9]">
                        {data.prices.slice(0, 12).map((p) => (
                          <tr key={p.id}><td className="p-3 font-semibold">{p.service_name} <span className="font-mono text-[#64748B]">({p.service_code})</span></td><td className="p-3 font-bold">{Number(p.amount_etb).toLocaleString()}</td><td className="p-3">{p.effective_from}</td><td className="p-3 text-[#64748B]">{p.reason}</td></tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Payment methods */}
                <div className="space-y-4 rounded-[12px] border border-[#E2E8F0] bg-white p-6">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-bold text-[#1E293B]">Payment methods</h2>
                    {payDirty && <UnsavedBadge />}
                  </div>
                  <ImpactBox changeKey="payment_methods" affectedLine="Turned-off methods disappear at cashier and in the patient app. Past receipts stay unchanged." />
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {paymentMethods.map((m, idx) => (
                      <label key={m.id} className="flex cursor-pointer items-center justify-between rounded-[10px] border border-[#E2E8F0] px-4 py-3 text-sm">
                        <span className="font-semibold text-[#1E293B]">{m.label}</span>
                        <input
                          type="checkbox"
                          checked={m.enabled}
                          onChange={(e) => setPaymentMethods((prev) => prev.map((x, i) => (i === idx ? { ...x, enabled: e.target.checked } : x)))}
                          className="h-4 w-4 accent-[#582BE8]"
                        />
                      </label>
                    ))}
                  </div>
                  <div className="flex justify-end gap-2">
                    <CancelActionButton onClick={() => setPaymentMethods(data.settings.payment_methods)} />
                    <SaveActionButton
                      busy={savingKey === 'pay'}
                      disabled={!payDirty}
                      label="Save payment methods"
                      onClick={() => void runSave('pay', { action: 'update_payment_methods', paymentMethods }, 'Payment methods updated. Past receipts kept.')}
                    />
                  </div>
                </div>
                <VisitFlowSettingsCard
                  hospitalId={hospital.id}
                  expectedVersion={data.settings.version}
                  onSaved={() => { void refresh(); onSettingsChanged?.(); }}
                />
              </div>
            )}

            {/* 7. MRN & STAFF ID FORMATS */}
            {section === 'formats' && data && (
              <div className="space-y-4 rounded-[12px] border border-[#E2E8F0] bg-white p-6">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-[#1E293B]">MRN &amp; Staff ID formats</h2>
                  {formatDirty && <UnsavedBadge />}
                </div>
                <ImpactBox changeKey="id_formats" affectedLine="Applies to new numbers ONLY. Existing patient MRNs and Staff IDs never change." />
                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#1E293B]">MRN format</label>
                    <input value={mrnFormat} onChange={(e) => setMrnFormat(e.target.value)} className={!mrnFormat.includes('{SEQ') ? FIELD_ERROR : FIELD_BASE} />
                    <p className="mt-1 text-xs text-[#64748B]">Next generated preview: <strong className="font-mono text-[#1E293B]">{formatGeneratedId(mrnFormat, { seq: data.settings.mrn_next_seq })}</strong></p>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#1E293B]">Staff ID format</label>
                    <input value={staffIdFormat} onChange={(e) => setStaffIdFormat(e.target.value)} className={!staffIdFormat.includes('{SEQ') ? FIELD_ERROR : FIELD_BASE} />
                    <p className="mt-1 text-xs text-[#64748B]">Next generated preview: <strong className="font-mono text-[#1E293B]">{formatGeneratedId(staffIdFormat, { seq: data.settings.staff_next_seq, prefix: 'CNH', role: 'NUR' })}</strong></p>
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <CancelActionButton onClick={() => { setMrnFormat(data.settings.mrn_format); setStaffIdFormat(data.settings.staff_id_format); }} />
                  <SaveActionButton
                    busy={savingKey === 'formats'}
                    disabled={!formatDirty || !mrnFormat.includes('{SEQ') || !staffIdFormat.includes('{SEQ')}
                    label="Save formats"
                    onClick={() => void runSave('formats', { action: 'update_id_formats', mrnFormat, staffIdFormat }, 'ID formats updated for new numbers only.')}
                  />
                </div>
              </div>
            )}

            {/* 8. CLINICAL VITAL LIMITS & LAB CRITICAL VALUES */}
            {section === 'clinical' && data && (
              <div className="space-y-4">
                <div className="space-y-4 rounded-[12px] border border-[#E2E8F0] bg-white p-6">
                  <h2 className="text-base font-bold text-[#1E293B]">Vital alert limits</h2>
                  <ImpactBox changeKey="vital_limits" affectedLine={`New readings use updated limits. ${data.counts.vitals} existing reading(s) keep their original flags.`} />
                  <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
                    {Object.entries(vitalLimits).map(([k, v]) => (
                      <div key={k}>
                        <label className="mb-1 block text-[11px] font-semibold uppercase text-[#64748B]">{k.replace(/_/g, ' ')}</label>
                        <input type="number" step="0.1" value={v} onChange={(e) => setVitalLimits((prev) => ({ ...prev, [k]: Number(e.target.value) }))} className={FIELD_BASE} />
                      </div>
                    ))}
                  </div>
                  <div className="flex justify-end">
                    <SaveActionButton
                      busy={savingKey === 'vitals'}
                      label="Save vital limits"
                      onClick={() => void runSave('vitals', { action: 'update_vital_limits', limits: vitalLimits }, 'Vital alert limits saved. Old readings keep their flags.')}
                    />
                  </div>
                </div>

                <div className="space-y-4 rounded-[12px] border border-[#E2E8F0] bg-white p-6">
                  <h2 className="text-base font-bold text-[#1E293B]">Critical lab values</h2>
                  <ImpactBox changeKey="lab_critical" affectedLine={`Rechecks ${data.counts.labPending} pending lab order(s). Released/verified results stay unchanged.`} />
                  <div className="grid gap-3 sm:grid-cols-4">
                    <input value={labForm.testName} onChange={(e) => setLabForm({ ...labForm, testName: e.target.value })} placeholder="Test name" className={FIELD_BASE} />
                    <input value={labForm.unit} onChange={(e) => setLabForm({ ...labForm, unit: e.target.value })} placeholder="Unit" className={FIELD_BASE} />
                    <input type="number" step="0.1" value={labForm.lowCritical} onChange={(e) => setLabForm({ ...labForm, lowCritical: e.target.value })} placeholder="Low critical" className={FIELD_BASE} />
                    <input type="number" step="0.1" value={labForm.highCritical} onChange={(e) => setLabForm({ ...labForm, highCritical: e.target.value })} placeholder="High critical" className={FIELD_BASE} />
                  </div>
                  <div className="flex justify-end">
                    <SaveActionButton
                      busy={savingKey === 'lab'}
                      label="Save critical thresholds"
                      onClick={() =>
                        void runSave('lab', {
                          action: 'update_lab_critical',
                          testName: labForm.testName,
                          unit: labForm.unit,
                          lowCritical: labForm.lowCritical === '' ? null : Number(labForm.lowCritical),
                          highCritical: labForm.highCritical === '' ? null : Number(labForm.highCritical),
                          reason: labForm.reason,
                        }, `Critical values updated for ${labForm.testName}. Pending orders rechecked; released results untouched.`)
                      }
                    />
                  </div>
                  <div className="grid gap-2 text-xs sm:grid-cols-3">
                    {data.labRules.map((lr) => (
                      <button
                        key={lr.id}
                        type="button"
                        onClick={() => setLabForm({ testName: lr.test_name, unit: lr.unit, lowCritical: lr.low_critical !== null ? String(lr.low_critical) : '', highCritical: lr.high_critical !== null ? String(lr.high_critical) : '', reason: '' })}
                        className="rounded-[10px] border border-[#E2E8F0] p-3 text-left hover:border-[#582BE8]"
                      >
                        <p className="font-bold text-[#1E293B]">{lr.test_name}</p>
                        <p className="text-[#64748B]">Low: {lr.low_critical ?? '—'} / High: {lr.high_critical ?? '—'} {lr.unit}</p>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* 9. TEMPLATES */}
            {section === 'templates' && data && (
              <div className="space-y-4 rounded-[12px] border border-[#E2E8F0] bg-white p-6">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-[#1E293B]">Document &amp; message templates</h2>
                  {tmplDirty && <UnsavedBadge />}
                </div>
                <ImpactBox changeKey="template" affectedLine="Applies to new prints and messages only. Issued documents stay unchanged." />
                <div className="flex flex-wrap gap-2">
                  {data.templates.map((t) => (
                    <button
                      key={t.template_key}
                      type="button"
                      onClick={() => {
                        setSelectedTmplKey(t.template_key);
                        setTmplTitle(t.title);
                        setTmplBody(t.body);
                      }}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ${
                        selectedTmplKey === t.template_key ? 'bg-[#EEECFE] text-[#4419C6]' : 'bg-[#F8F9FD] text-[#64748B]'
                      }`}
                    >
                      {t.title} (v{t.version})
                    </button>
                  ))}
                </div>
                <input value={tmplTitle} onChange={(e) => setTmplTitle(e.target.value)} className={FIELD_BASE} placeholder="Template title" />
                <div className="grid gap-4 md:grid-cols-2">
                  <textarea rows={7} value={tmplBody} onChange={(e) => setTmplBody(e.target.value)} className={FIELD_BASE} />
                  <div className="rounded-[10px] border border-[#E2E8F0] bg-[#F1F5F9] p-4 text-xs whitespace-pre-wrap text-[#1E293B]">
                    <p className="mb-2 text-[10px] font-bold uppercase text-[#64748B]">Live preview (new prints only)</p>
                    {renderTemplatePreview(tmplBody, {
                      hospital_name: hospName || data.settings.hospital_name,
                      invoice_number: 'INV-10025',
                      patient_name: 'Abebe Bekele',
                      service_name: 'OPD Consultation',
                      amount_etb: '400',
                      payment_method: 'Telebirr',
                      mrn: 'MRN-10021',
                      instructions: 'Return in 7 days',
                      date: '2026-01-05',
                      time: '09:30',
                      department: 'Outpatient',
                      recipient_name: 'Dr. Solomon',
                      message: 'Schedule update',
                    })}
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <CancelActionButton onClick={() => { if (currentTmplObj) { setTmplTitle(currentTmplObj.title); setTmplBody(currentTmplObj.body); } }} />
                  <SaveActionButton
                    busy={savingKey === 'tmpl'}
                    disabled={!tmplDirty}
                    label="Save template"
                    onClick={() => void runSave('tmpl', { action: 'update_template', templateKey: selectedTmplKey, title: tmplTitle, body: tmplBody }, 'Template updated for new prints and messages.')}
                  />
                </div>
              </div>
            )}

            {/* 10. HISTORY & UNDO (Restore creates a NEW version — never erases history!) */}
            {section === 'history' && data && (
              <div className="overflow-hidden rounded-[12px] border border-[#E2E8F0] bg-white">
                <div className="border-b border-[#E2E8F0] px-6 py-4">
                  <h2 className="text-base font-bold text-[#1E293B]">Version History &amp; Undo</h2>
                  <p className="text-xs text-[#64748B]">Every change is recorded immutably. Restore creates a new change with the old value and runs all the same safety checks.</p>
                </div>
                {data.history.length === 0 ? (
                  <p className="p-8 text-center text-sm text-[#64748B]">No settings changes recorded yet.</p>
                ) : (
                  <div className="divide-y divide-[#F1F5F9]">
                    {data.history.map((h) => (
                      <div key={h.id} className="flex flex-wrap items-start justify-between gap-3 px-6 py-4 text-xs">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded bg-[#EEECFE] px-2 py-0.5 font-mono font-bold text-[#4419C6]">v{h.version}</span>
                            <span className="text-sm font-bold text-[#1E293B]">{h.summary}</span>
                            {h.restored_from_id && <span className="rounded-full bg-[#FFF7ED] px-2 py-0.5 text-[10px] font-semibold text-[#C2410C]">Restored</span>}
                          </div>
                          <p className="text-[#1D4ED8]">{h.impact_summary}</p>
                          <p className="text-[#64748B]">
                            By <strong>{h.actor_name}</strong> · {new Date(h.created_at).toLocaleString()} · Told: <strong>{h.notified_audience}</strong>
                            {h.reason ? ` · Reason: "${h.reason}"` : ''}
                          </p>
                        </div>
                        {h.old_value && (
                          <button
                            type="button"
                            onClick={() => setRestoreTarget({ entry: h, reason: `Restore before v${h.version}: ${h.summary}` })}
                            className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#E2E8F0] bg-white px-3 py-1.5 font-semibold text-[#4419C6] hover:bg-[#EEECFE]"
                          >
                            <RotateCcw className="h-3.5 w-3.5" /> Restore
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* 11. NOTIFICATIONS */}
            {section === 'notifications' && data && (
              <div className="overflow-hidden rounded-[12px] border border-[#E2E8F0] bg-white">
                <div className="border-b border-[#E2E8F0] px-6 py-4">
                  <h2 className="text-base font-bold text-[#1E293B]">System Change Notifications</h2>
                  <p className="text-xs text-[#64748B]">Records who was notified for each hospital setting change.</p>
                </div>
                {data.notifications.length === 0 ? (
                  <p className="p-8 text-center text-sm text-[#64748B]">No notifications sent yet.</p>
                ) : (
                  <div className="divide-y divide-[#F1F5F9]">
                    {data.notifications.map((n) => (
                      <div key={n.id} className={`flex flex-wrap items-start justify-between gap-3 px-6 py-4 text-xs ${n.is_read ? 'bg-white' : 'bg-[#EFF6FF]/60'}`}>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="rounded-full bg-[#EEECFE] px-2 py-0.5 text-[10px] font-bold text-[#4419C6]">To: {n.audience}</span>
                            <span className="text-sm font-bold text-[#1E293B]">{n.title}</span>
                          </div>
                          <p className="mt-1 text-[#475569]">{n.message}</p>
                          <p className="mt-1 text-[11px] text-[#64748B]">{new Date(n.created_at).toLocaleString()}</p>
                        </div>
                        {!n.is_read && (
                          <button
                            type="button"
                            onClick={() => void markNotificationRead(n.id).then(() => refresh())}
                            className="rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1 font-semibold text-[#1E293B]"
                          >
                            Mark read
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Modal: Deactivate branch (moves staff & bookings first!) */}
      {deactivateModal && data && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#16132b]/55 p-4" onClick={() => setDeactivateModal(null)}>
          <div className="w-full max-w-lg space-y-4 rounded-[12px] border border-[#FECACA] bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-base font-bold text-[#1E293B]">Deactivate “{deactivateModal.branch.name}”</h3>
            <DangerBox message="Active staff and upcoming bookings must be moved to another active branch before deactivating. Historical records stay intact." />
            <select value={deactivateModal.transferTo} onChange={(e) => setDeactivateModal({ ...deactivateModal, transferTo: e.target.value })} className={FIELD_BASE}>
              <option value="">Choose destination branch…</option>
              {data.branches.filter((b) => b.is_active && b.id !== deactivateModal.branch.id).map((b) => (
                <option key={b.id} value={b.code}>{b.name} ({b.code})</option>
              ))}
            </select>
            <input value={deactivateModal.reason} onChange={(e) => setDeactivateModal({ ...deactivateModal, reason: e.target.value })} placeholder="Reason (required)" className={FIELD_BASE} />
            <div className="flex justify-end gap-2">
              <CancelActionButton onClick={() => setDeactivateModal(null)} />
              <SaveActionButton
                busy={savingKey === 'deact_br'}
                disabled={!deactivateModal.reason.trim()}
                label="Deactivate & move"
                onClick={() => void runSave('deact_br', { action: 'deactivate_branch', branchId: deactivateModal.branch.id, transferToBranchCode: deactivateModal.transferTo, reason: deactivateModal.reason }, `Branch "${deactivateModal.branch.name}" deactivated.`, () => setDeactivateModal(null))}
              />
            </div>
          </div>
        </div>
      )}

      {/* Modal: Rename department */}
      {renameModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#16132b]/55 p-4" onClick={() => setRenameModal(null)}>
          <div className="w-full max-w-md space-y-4 rounded-[12px] border border-[#E2E8F0] bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-base font-bold text-[#1E293B]">Rename department</h3>
            <ImpactBox changeKey="rename_department" affectedLine={`Renaming "${renameModal.dept.name}" updates staff profiles, bookings, queue, and reports.`} />
            <input value={renameModal.newName} onChange={(e) => setRenameModal({ ...renameModal, newName: e.target.value })} className={FIELD_BASE} />
            <input value={renameModal.reason} onChange={(e) => setRenameModal({ ...renameModal, reason: e.target.value })} placeholder="Reason" className={FIELD_BASE} />
            <div className="flex justify-end gap-2">
              <CancelActionButton onClick={() => setRenameModal(null)} />
              <SaveActionButton
                busy={savingKey === 'ren_dept'}
                disabled={renameModal.newName.trim().length < 2}
                label="Rename department"
                onClick={() => void runSave('ren_dept', { action: 'rename_department', departmentId: renameModal.dept.id, newName: renameModal.newName, reason: renameModal.reason }, 'Department renamed. Signed documents stay unchanged.', () => setRenameModal(null))}
              />
            </div>
          </div>
        </div>
      )}

      {/* Modal: Department Fee, Kind & Description (Phase 1A) */}
      {feeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#16132b]/55 p-4" onClick={() => setFeeModal(null)}>
          <div className="w-full max-w-md space-y-4 rounded-[12px] border border-[#E2E8F0] bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-base font-bold text-[#1E293B]">Edit department &amp; fee · {feeModal.dept.name}</h3>
            {modalErr && <DangerBox message={modalErr} />}
            <p className="text-xs text-[#64748B]">
              Medical clinics appear in Triage and require an effective-dated consultation fee in <code className="font-mono">service_prices</code>.
            </p>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#1E293B]">Department type</label>
              <select
                value={feeModal.departmentKind}
                onChange={(e) => setFeeModal({ ...feeModal, departmentKind: e.target.value as 'medical' | 'support' | 'admin' })}
                className={FIELD_BASE}
              >
                <option value="medical">Medical clinic (shown in Triage &amp; Patient App)</option>
                <option value="support">Support / Service unit (Pharmacy, Lab, Nursing…)</option>
                <option value="admin">Admin / Finance unit (Billing, HR…)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#1E293B]">Description</label>
              <input value={feeModal.description} onChange={(e) => setFeeModal({ ...feeModal, description: e.target.value })} placeholder="e.g. Brain & nervous system clinic" className={FIELD_BASE} />
            </div>
            {feeModal.departmentKind === 'medical' && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#1E293B]">Price code (optional)</label>
                  <input value={feeModal.serviceCode} onChange={(e) => setFeeModal({ ...feeModal, serviceCode: e.target.value.toUpperCase() })} placeholder="CONSULT_NEUROLOGY" className={FIELD_BASE} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#1E293B]">Consultation fee (ETB)</label>
                  <input type="number" min={0} step="any" value={feeModal.amountEtb} onChange={(e) => setFeeModal({ ...feeModal, amountEtb: e.target.value })} placeholder="e.g. 300" className={FIELD_BASE} />
                </div>
              </div>
            )}
            <input value={feeModal.reason} onChange={(e) => setFeeModal({ ...feeModal, reason: e.target.value })} placeholder="Reason for change (optional)" className={FIELD_BASE} />
            <div className="flex justify-end gap-2">
              <CancelActionButton onClick={() => setFeeModal(null)} />
              <SaveActionButton
                busy={savingKey === 'fee_dept'}
                label="Save changes"
                onClick={() => void runSave('fee_dept', {
                  action: 'update_department_fee',
                  departmentId: feeModal.dept.id,
                  description: feeModal.description,
                  consultationServiceCode: feeModal.serviceCode,
                  departmentKind: feeModal.departmentKind,
                  amountEtb: feeModal.departmentKind === 'medical' && feeModal.amountEtb !== '' ? Number(feeModal.amountEtb) : undefined,
                  reason: feeModal.reason,
                }, `Updated ${feeModal.dept.name}.`, () => setFeeModal(null))}
              />
            </div>
          </div>
        </div>
      )}

      {/* Modal: Add Medical Department (§16) */}
      {addDeptModal && data && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#16132b]/55 p-4" onClick={() => setAddDeptModal(null)}>
          <div className="w-full max-w-lg space-y-4 rounded-[12px] border border-[#E2E8F0] bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-base font-bold text-[#1E293B]">Add department</h3>
            {modalErr && <DangerBox message={modalErr} />}
            <div>
              <p className="mb-1.5 text-[11px] font-semibold text-[#64748B]">Quick-fill common medical departments (click to fill):</p>
              <div className="flex flex-wrap gap-1.5">
                {['Internal Medicine', 'Neurology', 'Neurosurgery', 'Pediatrics', 'General Surgery', 'Cardiology', 'Orthopedics', 'OB/GYN', 'Dental', 'Ophthalmology', 'ENT', 'Dermatology'].map((name) => (
                  <button
                    key={name}
                    type="button"
                    onClick={() => setAddDeptModal({ ...addDeptModal, name, departmentKind: 'medical' })}
                    className="rounded-full border border-[#DDD6FE] bg-[#F8F9FD] px-2.5 py-1 text-[11px] font-semibold text-[#582BE8] hover:bg-[#EEECFE]"
                  >
                    {name}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#1E293B]">Department name *</label>
                <input value={addDeptModal.name} onChange={(e) => setAddDeptModal({ ...addDeptModal, name: e.target.value })} placeholder="e.g. Neurology" className={FIELD_BASE} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#1E293B]">Type</label>
                <select value={addDeptModal.departmentKind} onChange={(e) => setAddDeptModal({ ...addDeptModal, departmentKind: e.target.value as 'medical' | 'support' | 'admin' })} className={FIELD_BASE}>
                  <option value="medical">Medical clinic (Triage)</option>
                  <option value="support">Support / Service unit</option>
                  <option value="admin">Admin / Finance unit</option>
                </select>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#1E293B]">Description (optional)</label>
              <input value={addDeptModal.description} onChange={(e) => setAddDeptModal({ ...addDeptModal, description: e.target.value })} placeholder="What this department treats" className={FIELD_BASE} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#1E293B]">Branch</label>
                <select value={addDeptModal.branchCode} onChange={(e) => setAddDeptModal({ ...addDeptModal, branchCode: e.target.value })} className={FIELD_BASE}>
                  {data.branches.length > 0 ? data.branches.map((b) => (
                    <option key={b.code} value={b.code}>{b.name}</option>
                  )) : <option value="main">Main Branch</option>}
                </select>
              </div>
              {addDeptModal.departmentKind === 'medical' && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#1E293B]">Consultation fee (ETB)</label>
                  <input type="number" min={0} step="any" value={addDeptModal.amountEtb} onChange={(e) => setAddDeptModal({ ...addDeptModal, amountEtb: e.target.value })} placeholder="e.g. 400" className={FIELD_BASE} />
                </div>
              )}
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#1E293B]">Department head (optional)</label>
              <select value={addDeptModal.headStaffId} onChange={(e) => setAddDeptModal({ ...addDeptModal, headStaffId: e.target.value })} className={FIELD_BASE}>
                <option value="">No head yet</option>
                {data.staff.map((s) => (
                  <option key={s.id} value={s.id}>{s.full_name} ({s.department_id ?? 'Staff'})</option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <CancelActionButton onClick={() => setAddDeptModal(null)} />
              <SaveActionButton
                busy={savingKey === 'add_dept'}
                disabled={addDeptModal.name.trim().length < 2}
                label="Add department"
                onClick={() => void runSave('add_dept', {
                  action: 'create_department',
                  name: addDeptModal.name,
                  description: addDeptModal.description,
                  branchCode: addDeptModal.branchCode,
                  departmentKind: addDeptModal.departmentKind,
                  amountEtb: addDeptModal.departmentKind === 'medical' && addDeptModal.amountEtb !== '' ? Number(addDeptModal.amountEtb) : undefined,
                  headStaffId: addDeptModal.headStaffId || null,
                  reason: addDeptModal.reason,
                }, `Added "${addDeptModal.name}" department.`, () => setAddDeptModal(null))}
              />
            </div>
          </div>
        </div>
      )}

      {/* Modal: Change / Remove department head */}
      {headModal && data && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#16132b]/55 p-4" onClick={() => setHeadModal(null)}>
          <div className="w-full max-w-md space-y-4 rounded-[12px] border border-[#E2E8F0] bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-base font-bold text-[#1E293B]">Department head · {headModal.dept.name}</h3>
            {headModal.headStaffId ? (
              <ImpactBox changeKey="change_department_head" affectedLine="Pending approvals move to the new head. Past decisions stay unchanged." />
            ) : (
              <DangerBox message='No replacement selected: pending approvals will show "No reviewer" and Admin will be notified.' />
            )}
            <select value={headModal.headStaffId} onChange={(e) => setHeadModal({ ...headModal, headStaffId: e.target.value })} className={FIELD_BASE}>
              <option value="">No head (leave unassigned)</option>
              {data.staff.map((s) => (
                <option key={s.id} value={s.id}>{s.full_name} ({s.department_id ?? 'Staff'})</option>
              ))}
            </select>
            <input value={headModal.reason} onChange={(e) => setHeadModal({ ...headModal, reason: e.target.value })} placeholder="Reason" className={FIELD_BASE} />
            <div className="flex justify-end gap-2">
              <CancelActionButton onClick={() => setHeadModal(null)} />
              <SaveActionButton
                busy={savingKey === 'head_dept'}
                label="Save head"
                onClick={() => void runSave('head_dept', { action: 'update_department_head', departmentId: headModal.dept.id, headStaffId: headModal.headStaffId || null, reason: headModal.reason }, headModal.headStaffId ? 'Department head changed; pending approvals moved.' : 'Head removed; pending approvals marked No reviewer.', () => setHeadModal(null))}
              />
            </div>
          </div>
        </div>
      )}

      {/* Modal: Bed out of service */}
      {oosModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#16132b]/55 p-4" onClick={() => setOosModal(null)}>
          <div className="w-full max-w-md space-y-4 rounded-[12px] border border-[#E2E8F0] bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-base font-bold text-[#1E293B]">{oosModal.oos ? 'Mark bed out of service' : 'Return bed to service'}</h3>
            {oosModal.oos && oosModal.currentStatus === 'occupied' ? (
              <DangerBox message="This bed is currently occupied. Transfer the patient first before taking it out of service." />
            ) : (
              <ImpactBox changeKey="bed_out_of_service" affectedLine={oosModal.label} />
            )}
            <input value={oosModal.reason} onChange={(e) => setOosModal({ ...oosModal, reason: e.target.value })} placeholder="Reason (e.g. Oxygen valve repair)" className={FIELD_BASE} />
            <div className="flex justify-end gap-2">
              <CancelActionButton onClick={() => setOosModal(null)} />
              <SaveActionButton
                busy={savingKey === 'bed_oos'}
                disabled={oosModal.oos && oosModal.currentStatus === 'occupied'}
                label="Confirm"
                onClick={() => void runSave('bed_oos', { action: 'set_bed_out_of_service', bedId: oosModal.bedId, outOfService: oosModal.oos, reason: oosModal.reason }, 'Bed status updated.', () => setOosModal(null))}
              />
            </div>
          </div>
        </div>
      )}

      {/* Modal: Undo / Restore version (creates NEW version, never erases history!) */}
      {restoreTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#16132b]/55 p-4" onClick={() => setRestoreTarget(null)}>
          <div className="w-full max-w-md space-y-4 rounded-[12px] border border-[#E2E8F0] bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-base font-bold text-[#1E293B]">Restore value before v{restoreTarget.entry.version}?</h3>
            <div className="rounded-[10px] bg-[#EFF6FF] p-3 text-xs text-[#1D4ED8]">
              This creates a <strong>new version</strong> with the previous value and runs all the same checks. History is never erased.
            </div>
            <pre className="max-h-32 overflow-auto rounded-[10px] bg-[#F1F5F9] p-3 text-[11px] text-[#64748B]">
              {JSON.stringify(restoreTarget.entry.old_value, null, 2)}
            </pre>
            <input value={restoreTarget.reason} onChange={(e) => setRestoreTarget({ ...restoreTarget, reason: e.target.value })} placeholder="Reason for restore" className={FIELD_BASE} />
            <div className="flex justify-end gap-2">
              <CancelActionButton onClick={() => setRestoreTarget(null)} />
              <SaveActionButton
                busy={savingKey === 'restore'}
                label="Restore as new change"
                onClick={() => void runSave('restore', { action: 'restore_version', historyId: restoreTarget.entry.id, reason: restoreTarget.reason }, 'Previous value restored as a new version.', () => setRestoreTarget(null))}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
