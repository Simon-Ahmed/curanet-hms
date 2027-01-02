import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Baby,
  Bell,
  Boxes,
  CalendarDays,
  CreditCard,
  Eye,
  FlaskConical,
  GitBranch,
  HeartPulse,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Pill,
  Scan,
  Scissors,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Smartphone,
  Smile,
  Stethoscope,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import { useAuth } from '../App';
import { supabase } from '../lib/supabase';
import { CURANET_BRAND } from '../lib/brand';
import {
  FALLBACK_MODULE_CATALOGUE,
  fallbackPlanEntitlement,
  loadCatalogueAndPlan,
  resolveEffectivePermissions,
  type ModuleCatalogItem,
  type ModulePermissionSet,
  type ModulePlanInfo,
} from '../lib/modules/catalogue';
import type {
  OnboardingConfiguration,
  OnboardingHospital,
  OnboardingVersion,
} from '../lib/onboarding/types';
import { loadHmsStore, saveHmsStore, type HmsStoreData } from './hmsStore';
import {
  DashboardPage,
  GenericClinicalModulePage,
  ImagingPage,
  InpatientPage,
  InventoryPage,
  MissingConfigBanner,
  NoAccessView,
  PharmacyPage,
  ReportsPage,
} from './HmsPages';
import LaboratoryModulePage from '../laboratory/LaboratoryModulePage';
import {
  LiveAppointmentsPage,
  LiveBillingPage,
} from '../core/CoreLivePages';
import PatientsModulePage from '../patients/PatientsModulePage';
import UsersPage from '../users/UsersModulePage';
import RolesModulePage from '../roles/RolesModulePage';
import SettingsModulePage from '../settings/SettingsModulePage';
import ApprovalsModulePage from '../approvals/ApprovalsModulePage';
import AuditLogModulePage from '../audit/AuditLogModulePage';
import { MyProfileSignInModal } from '../audit/MySignInHistoryCard';
import { callAuditAdmin, queueOfflineAuditEvent } from '../audit/auditApi';
import { loadMyGranularPermissions } from '../roles/rolesApi';
import {
  computeEffectiveGranularPermissions,
  granularIdsToModulePermissionMap,
  type PermissionRecord,
  type RolePermissionRecord,
  type RoleRecord,
  type StaffRoleAssignment,
} from '../roles/types';
import PatientWorkspace from '../nurse/PatientWorkspace';
import { EnterpriseComingSoonPanel } from '../nurse/ClinicalUi';
import {
  NurseDashboard,
  NurseInpatientPage,
  NursePatientsPage,
  NursePharmacyPage,
  NurseQueuePage,
  NurseTriagePage,
  NurseWorkstationPage,
} from '../nurse/NursePages';
import { ENTERPRISE_MODULE_IDS } from '../nurse/types';
import ReceptionFlowPage from '../visits/ReceptionFlowPage';
import CashierFlowPage from '../visits/CashierFlowPage';
import TriageFlowPage from '../visits/TriageFlowPage';
import DoctorFlowPage from '../visits/DoctorFlowPage';
import VisitDetailPage from '../visits/VisitDetailPage';
import { resolveFlowMenus } from '../visits/visitLogic';
import type { FlowMenuKey } from '../visits/types';
import { isAssignmentActive } from '../roles/types';

const MODULE_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  overview: LayoutDashboard,
  patient_registration: UserPlus,
  medical_records: Stethoscope,
  staff_roles: Users,
  roles_permissions: KeyRound,
  workflows: GitBranch,
  settings: Settings,
  audit_log: ShieldCheck,
  appointments: CalendarDays,
  triage: Activity,
  outpatient: Stethoscope,
  emergency: Activity,
  inpatient: HeartPulse,
  nursing: HeartPulse,
  surgery: Scissors,
  maternity: Baby,
  telehealth: Video,
  laboratory: FlaskConical,
  imaging: Scan,
  dental: Smile,
  ophthalmology: Eye,
  dialysis: Activity,
  pharmacy: Pill,
  inventory: Boxes,
  procurement: ShoppingCart,
  billing: CreditCard,
  insurance: ShieldCheck,
  reports: BarChart3,
  notifications: Bell,
  patient_app: Smartphone,
};

export default function HmsApp() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hospital, setHospital] = useState<OnboardingHospital | null>(null);
  const [version, setVersion] = useState<OnboardingVersion | null>(null);
  const [catalogue, setCatalogue] = useState<ModuleCatalogItem[]>(FALLBACK_MODULE_CATALOGUE);
  const [plan, setPlan] = useState<ModulePlanInfo>(() => fallbackPlanEntitlement(undefined));
  const [assignedRoleId, setAssignedRoleId] = useState<string>('');
  const [activeBranchId, setActiveBranchId] = useState('all');
  const [store, setStore] = useState<HmsStoreData | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [liveSettings, setLiveSettings] = useState<{
    hospital_name: string;
    logo_url: string;
    brand_color: string;
    payment_methods?: Array<{ id: string; label: string; enabled: boolean }>;
  } | null>(null);
  const [liveBranches, setLiveBranches] = useState<Array<{ code: string; name: string; is_main: boolean; is_active: boolean; address?: string; phone?: string }>>([]);
  const [liveDepartments, setLiveDepartments] = useState<Array<{ name: string; branch_code: string; head_name?: string | null; is_active: boolean }>>([]);
  const [granularData, setGranularData] = useState<{
    roles: RoleRecord[];
    permissions: PermissionRecord[];
    rolePermissions: RolePermissionRecord[];
    assignments: StaffRoleAssignment[];
  } | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [showMySignIns, setShowMySignIns] = useState(false);
  const [selectedRoleFilterId, setSelectedRoleFilterId] = useState<string>('all');
  const loggedBlockedRef = useRef<Set<string>>(new Set());

  const activeModuleId = useMemo(() => {
    const cleaned = location.pathname.replace(/^\/hms\/?/, '').split('/')[0];
    return cleaned || 'overview';
  }, [location.pathname]);

  const activeFlowKey = useMemo<FlowMenuKey | null>(() => {
    const m = location.pathname.match(/^\/hms\/flow\/(reception|cashier|triage|doctor)/);
    return m ? (m[1] as FlowMenuKey) : null;
  }, [location.pathname]);

  const userId = user?.id ?? null;

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    (async () => {
      const { data: memberships, error: memErr } = await supabase
        .from('institution_memberships')
        .select('hospital_id, role, hospital_role_id, branch_id, department_id, status, created_at')
        .eq('user_id', userId)
        .eq('status', 'active')
        .order('created_at', { ascending: false });

      if (cancelled) return;
      if (memErr) {
        setError(memErr.message);
        setLoading(false);
        return;
      }
      if (!memberships || memberships.length === 0) {
        setError('No active hospital membership was found for this account.');
        setLoading(false);
        return;
      }

      const ids = memberships.map((m) => m.hospital_id);
      const { data: hospRows, error: hospErr } = await supabase
        .from('hospitals')
        .select('*')
        .in('id', ids);

      if (cancelled) return;
      if (hospErr || !hospRows || hospRows.length === 0) {
        setError(hospErr?.message ?? 'Your hospital record could not be loaded.');
        setLoading(false);
        return;
      }

      const list = hospRows as OnboardingHospital[];
      const hosp =
        list.find((h) => h.onboarding_status === 'active' && Boolean(h.configuration_version_id)) ??
        list[0];

      if (hosp.onboarding_status !== 'active' || !hosp.configuration_version_id) {
        navigate(`/onboarding/${hosp.id}`, { replace: true });
        return;
      }

      const matchedMem = memberships.find((m) => m.hospital_id === hosp.id) ?? memberships[0];
      const { data: dirStatusRow } = await supabase
        .from('hospital_staff_directory')
        .select('status')
        .eq('hospital_id', hosp.id)
        .eq('user_id', userId)
        .maybeSingle();
      if (dirStatusRow && ['suspended', 'deactivated', 'cancelled'].includes(String(dirStatusRow.status))) {
        setError('Your hospital account has been suspended or deactivated. Contact your hospital administrator.');
        void logout();
        setLoading(false);
        return;
      }
      const [verRes, entitlement, liveGranular, settingsRes, brRes, depRes] = await Promise.all([
        supabase
          .from('onboarding_configuration_versions')
          .select('*')
          .eq('id', hosp.configuration_version_id)
          .maybeSingle(),
        loadCatalogueAndPlan(hosp.plan),
        loadMyGranularPermissions(hosp.id, userId),
        supabase
          .from('hospital_settings')
          .select('hospital_name, logo_url, brand_color, payment_methods')
          .eq('hospital_id', hosp.id)
          .maybeSingle(),
        supabase
          .from('hospital_branches')
          .select('code, name, is_main, is_active, address, phone')
          .eq('hospital_id', hosp.id)
          .order('is_main', { ascending: false })
          .order('name'),
        supabase
          .from('hospital_departments')
          .select('name, branch_code, head_name, is_active')
          .eq('hospital_id', hosp.id)
          .order('name'),
      ]);

      if (cancelled) return;
      if (verRes.error || !verRes.data) {
        setError(verRes.error?.message ?? 'Your hospital workspace could not be loaded.');
        setLoading(false);
        return;
      }

      const ver = verRes.data as OnboardingVersion;
      const realRoleId =
        matchedMem.role === 'hospital_admin'
          ? 'hospital_admin'
          : matchedMem.hospital_role_id || '';

      setHospital(hosp);
      setVersion(ver);
      setCatalogue(entitlement.catalogue);
      setPlan(entitlement.plan);
      setAssignedRoleId(realRoleId);
      setGranularData(liveGranular);
      if (settingsRes.data) {
        setLiveSettings(settingsRes.data as {
          hospital_name: string;
          logo_url: string;
          brand_color: string;
          payment_methods?: Array<{ id: string; label: string; enabled: boolean }>;
        });
      }
      if (!brRes.error && Array.isArray(brRes.data)) {
        setLiveBranches(brRes.data as typeof liveBranches);
      }
      if (!depRes.error && Array.isArray(depRes.data)) {
        setLiveDepartments(depRes.data as typeof liveDepartments);
      }
      if (matchedMem.branch_id) setActiveBranchId(matchedMem.branch_id);
      setStore(loadHmsStore(hosp.id, ver.configuration));
      // Keep last_login_at authoritative & flip Invited -> Active on server
      void supabase.rpc('sync_my_last_login');
      const loginKey = `curanet_login_audited_${hosp.id}_${userId}`;
      if (!sessionStorage.getItem(loginKey)) {
        sessionStorage.setItem(loginKey, '1');
        const evPayload = {
          eventAction: 'SIGN_IN_SUCCESS',
          moduleId: 'auth',
          recordType: 'session',
          result: 'success',
          severity: 'info',
          clientEventId: `login:${hosp.id}:${userId}:${new Date().toISOString().slice(0, 13)}`,
        };
        void callAuditAdmin({ action: 'log_client_event', hospitalId: hosp.id, ...evPayload }).catch(() => {
          queueOfflineAuditEvent(evPayload);
        });
      }
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [navigate, userId]);

  // Real-time role, permission & ALL hospital settings updates so every open screen updates instantly!
  const hospitalId = hospital?.id ?? null;
  const reloadBranding = () => {
    if (!hospitalId) return;
    void Promise.all([
      supabase
        .from('hospital_settings')
        .select('hospital_name, logo_url, brand_color, payment_methods')
        .eq('hospital_id', hospitalId)
        .maybeSingle(),
      supabase
        .from('hospital_branches')
        .select('code, name, is_main, is_active, address, phone')
        .eq('hospital_id', hospitalId)
        .order('is_main', { ascending: false })
        .order('name'),
      supabase
        .from('hospital_departments')
        .select('name, branch_code, head_name, is_active')
        .eq('hospital_id', hospitalId)
        .order('name'),
    ]).then(([sRes, bRes, dRes]) => {
      if (sRes.data) {
        setLiveSettings(sRes.data as {
          hospital_name: string;
          logo_url: string;
          brand_color: string;
          payment_methods?: Array<{ id: string; label: string; enabled: boolean }>;
        });
      }
      if (!bRes.error && Array.isArray(bRes.data)) setLiveBranches(bRes.data as typeof liveBranches);
      if (!dRes.error && Array.isArray(dRes.data)) setLiveDepartments(dRes.data as typeof liveDepartments);
    });
  };
  useEffect(() => {
    if (!hospitalId || !userId) return;
    const channel = supabase
      .channel(`roles-sync-${hospitalId}-${userId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'roles', filter: `hospital_id=eq.${hospitalId}` },
        () => { void loadMyGranularPermissions(hospitalId, userId).then(setGranularData); },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'role_permissions', filter: `hospital_id=eq.${hospitalId}` },
        () => { void loadMyGranularPermissions(hospitalId, userId).then(setGranularData); },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'staff_roles', filter: `hospital_id=eq.${hospitalId}` },
        () => { void loadMyGranularPermissions(hospitalId, userId).then(setGranularData); },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'hospital_settings', filter: `hospital_id=eq.${hospitalId}` },
        () => { reloadBranding(); },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'hospital_branches', filter: `hospital_id=eq.${hospitalId}` },
        () => { reloadBranding(); },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'hospital_departments', filter: `hospital_id=eq.${hospitalId}` },
        () => { reloadBranding(); },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'institution_memberships', filter: `user_id=eq.${userId}` },
        (payload) => {
          const row = payload.new as { hospital_id?: string; status?: string } | undefined;
          if (!row || (row.hospital_id === hospitalId && row.status && row.status !== 'active')) {
            setError('Your hospital account has been suspended or deactivated. Contact your hospital administrator.');
            void logout().then(() => navigate('/login', { replace: true }));
          }
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'hospital_staff_directory', filter: `hospital_id=eq.${hospitalId}` },
        (payload) => {
          const row = payload.new as { user_id?: string; status?: string } | undefined;
          if (row?.user_id === userId && row.status && ['suspended', 'deactivated', 'cancelled'].includes(row.status)) {
            setError('Your hospital account has been suspended or deactivated. Contact your hospital administrator.');
            void logout().then(() => navigate('/login', { replace: true }));
          }
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [hospitalId, logout, navigate, userId]);

  // Automatic expiry tick so temporary access vanishes without anyone acting
  useEffect(() => {
    const hasTemp = Boolean(granularData?.assignments.some((a) => a.end_at));
    if (!hasTemp) return;
    const timer = setInterval(() => setNowTick(Date.now()), 30000);
    return () => clearInterval(timer);
  }, [granularData]);

  // Propagate live hospital name to browser tab & live hospital colour to primary controls globally
  // (Status #15803D, warning #C2410C, danger #DC2626, and disabled #64748B stay 100% untouched!)
  useEffect(() => {
    const titleName = liveSettings?.hospital_name || version?.configuration?.identity?.officialName || hospital?.hospital_name;
    if (titleName) {
      document.title = `${titleName} — Hospital Portal`;
    }
    const color = (liveSettings?.brand_color || '#582BE8').toUpperCase();
    document.documentElement.style.setProperty('--curanet-brand', color);
    let styleEl = document.getElementById('curanet-brand-override') as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'curanet-brand-override';
      document.head.appendChild(styleEl);
    }
    if (color !== '#582BE8') {
      styleEl.textContent = `
        .bg-\\[\\#582BE8\\] { background-color: ${color} !important; }
        .text-\\[\\#582BE8\\] { color: ${color} !important; }
        .border-\\[\\#582BE8\\] { border-color: ${color} !important; }
        .accent-\\[\\#582BE8\\] { accent-color: ${color} !important; }
        .focus\\:border-\\[\\#582BE8\\]:focus { border-color: ${color} !important; }
      `;
    } else {
      styleEl.textContent = '';
    }
    return () => {
      // keep active while logged in; reset on unmount
    };
  }, [liveSettings?.hospital_name, liveSettings?.brand_color, version?.configuration?.identity?.officialName, hospital?.hospital_name]);

  const config: OnboardingConfiguration | null = version?.configuration ?? null;
  const roles = config?.roles?.templates ?? [];

  // Active DB role assignments for Role Switcher (§1: multi-role users switch between assigned roles only!)
  const activeAssignedRoles = useMemo(() => {
    if (!granularData) return [];
    const activeRoleIds = new Set(
      granularData.assignments.filter((a) => isAssignmentActive(a, nowTick)).map((a) => a.role_id),
    );
    return granularData.roles.filter((r) => r.status === 'active' && activeRoleIds.has(r.id));
  }, [granularData, nowTick]);

  const activeRole = useMemo(() => {
    const matchedTemplate = roles.find((r) => r.id === assignedRoleId);
    if (matchedTemplate) return matchedTemplate;
    // Live DB role fallback (§17: custom roles & roles added after onboarding must work!)
    const dbRole =
      (selectedRoleFilterId !== 'all'
        ? activeAssignedRoles.find((r) => r.id === selectedRoleFilterId)
        : null) ??
      activeAssignedRoles.find((r) => r.slug === assignedRoleId) ??
      activeAssignedRoles[0];
    if (!dbRole) return null;
    return {
      id: dbRole.slug || dbRole.id,
      name: dbRole.name,
      description: dbRole.description || '',
      scope: (dbRole.data_reach === 'whole_hospital'
        ? 'organization'
        : dbRole.data_reach === 'own_branch'
          ? 'branch'
          : 'department') as 'organization' | 'branch' | 'department',
      capabilities: {
        manageUsers: false,
        manageSettings: false,
        manageFinancial: false,
        viewClinical: false,
        editClinical: false,
        viewFinancial: false,
        manageInventory: false,
        dispenseMedication: false,
        orderSupplies: false,
        approvePurchases: false,
        viewReports: false,
        exportData: false,
        releaseResults: false,
        manageAppointments: false,
        registerPatients: false,
        processPayments: false,
        applyDiscounts: false,
      },
      sensitivity: [],
      requiresReview: false,
      clinicalAccessJustified: Boolean(dbRole.licence_required),
    };
  }, [activeAssignedRoles, assignedRoleId, roles, selectedRoleFilterId]);

  // Live granular permission union (multi-role + Role Switcher + temporary expiry + blocked rules)
  const granularComputed = useMemo(() => {
    if (!granularData) return null;
    const scopedAssignments =
      selectedRoleFilterId !== 'all' && activeAssignedRoles.some((r) => r.id === selectedRoleFilterId)
        ? granularData.assignments.filter((a) => a.role_id === selectedRoleFilterId)
        : granularData.assignments;
    return computeEffectiveGranularPermissions({
      assignments: scopedAssignments,
      roles: granularData.roles,
      rolePermissions: granularData.rolePermissions,
      permissionsCatalog: granularData.permissions,
      nowMs: nowTick,
    });
  }, [activeAssignedRoles, granularData, nowTick, selectedRoleFilterId]);

  const enabledHospitalModuleIds = useMemo(() => {
    const allowedByPlan = new Set(plan.allowed_module_ids);
    const selectedByHospital = new Set((config?.services?.selected ?? []).map((id) => id.toLowerCase()));
    const set = new Set<string>();
    for (const mod of catalogue) {
      const planOk = mod.is_core || (mod.status === 'ready' && allowedByPlan.has(mod.id));
      const hospOk = mod.is_core || selectedByHospital.has(mod.id);
      if (planOk && hospOk) set.add(mod.id);
    }
    return set;
  }, [catalogue, config?.services?.selected, plan.allowed_module_ids]);

  // Pure §17 permission-based flow menus — ZERO role-name checks!
  const flowMenus = useMemo(() => {
    if (!granularComputed) return [];
    return resolveFlowMenus({
      allowedPermissionIds: granularComputed.allowedPermissionIds,
      enabledModuleIds: enabledHospitalModuleIds,
      isAdminAccount: activeRole?.id === 'hospital_admin' && selectedRoleFilterId === 'all',
    });
  }, [activeRole?.id, enabledHospitalModuleIds, granularComputed, selectedRoleFilterId]);

  // Strict 4-level access rule: Plan > Hospital Enabled > Assigned Role(s) > Action
  const effectivePermissions: Record<string, ModulePermissionSet> = useMemo(() => {
    if (!config || !activeRole) return {};
    if (granularData && granularComputed) {
      const fromDb = granularIdsToModulePermissionMap(
        granularComputed.allowedPermissionIds,
        granularData.permissions,
      );
      const allowedByPlan = new Set(plan.allowed_module_ids);
      const selectedByHospital = new Set((config.services?.selected ?? []).map((id) => id.toLowerCase()));
      const result: Record<string, ModulePermissionSet> = {};
      for (const mod of catalogue) {
        const planOk = mod.is_core || (mod.status === 'ready' && allowedByPlan.has(mod.id));
        const hospOk = mod.is_core || selectedByHospital.has(mod.id);
        if (!planOk || !hospOk) continue;
        const p = fromDb[mod.id];
        if (!p || !p.view) continue;
        result[mod.id] = {
          view: p.view,
          create: mod.id === 'audit_log' ? false : p.create,
          edit: mod.id === 'audit_log' ? false : p.edit,
          approve: mod.id === 'audit_log' ? false : p.approve,
          export: p.export,
        };
      }
      // Guarantee Hospital Admin can always open Roles & Permissions to prevent lockout
      if (activeRole.id === 'hospital_admin') {
        result.roles_permissions = { view: true, create: true, edit: true, approve: true, export: true };
        if (!result.overview) result.overview = { view: true, create: false, edit: false, approve: false, export: false };
      }
      // Cashiers with laboratory.view_charges can open /hms/laboratory in Charges-only mode (zero results exposed!)
      // Still respects Plan + Hospital module entitlement (no bypass when Laboratory is disabled/outside plan).
      if (!result.laboratory && granularComputed.allowedPermissionIds.has('laboratory.view_charges')) {
        const labMod = catalogue.find((m) => m.id === 'laboratory');
        const labPlanOk = labMod ? (labMod.is_core || (labMod.status === 'ready' && allowedByPlan.has('laboratory'))) : false;
        const labHospOk = labMod ? (labMod.is_core || selectedByHospital.has('laboratory')) : false;
        if (labPlanOk && labHospOk) {
          result.laboratory = { view: true, create: false, edit: false, approve: false, export: false };
        }
      }
      return result;
    }
    return resolveEffectivePermissions({ catalogue, plan, config, role: activeRole });
  }, [activeRole, catalogue, config, granularComputed, granularData, plan]);

  const visibleModules = useMemo(
    () => catalogue.filter((m) => Boolean(effectivePermissions[m.id]?.view)),
    [catalogue, effectivePermissions],
  );

  // Record blocked direct-URL access attempts once per path (e.g. Nurse visiting /hms/diagnose)
  useEffect(() => {
    if (loading || !hospital || !activeRole || activeModuleId === 'overview') return;
    if (location.pathname.startsWith('/hms/patient/')) return;
    const isRestrictedClinical = activeModuleId === 'diagnose' || activeModuleId === 'prescribe';
    let blockedReason: string | null = null;
    if (activeFlowKey) {
      if (!flowMenus.includes(activeFlowKey)) {
        blockedReason = `Direct URL blocked: lacks permission or enabled module for /hms/flow/${activeFlowKey}`;
      }
    } else if (isRestrictedClinical) {
      const neededPerm = activeModuleId === 'diagnose' ? 'medical_records.diagnose' : 'medical_records.prescribe';
      const allowed = granularComputed
        ? granularComputed.allowedPermissionIds.has(neededPerm)
        : activeRole.id.toLowerCase() === 'doctor';
      if (!allowed) blockedReason = `Direct URL blocked: role lacks ${neededPerm}`;
    } else {
      const mod = catalogue.find((m) => m.id === activeModuleId);
      const allowedByPlanCheck = mod
        ? mod.is_core || (mod.status === 'ready' && plan.allowed_module_ids.includes(mod.id))
        : false;
      const enabledByHospCheck = mod
        ? mod.is_core || (allowedByPlanCheck && (config?.services?.selected ?? []).includes(mod.id))
        : false;
      const allowedByRoleCheck = Boolean(effectivePermissions[activeModuleId]?.view);
      if (!mod || !allowedByPlanCheck || !enabledByHospCheck) {
        blockedReason = `Direct URL blocked: module ${activeModuleId} is disabled or outside plan`;
      } else if (!allowedByRoleCheck) {
        blockedReason = `Direct URL blocked: role ${activeRole.id} lacks view access to ${activeModuleId}`;
      }
    }
    if (!blockedReason) return;
    const key = `${hospital.id}:${activeFlowKey ? `flow:${activeFlowKey}` : activeModuleId}`;
    if (loggedBlockedRef.current.has(key)) return;
    loggedBlockedRef.current.add(key);
    const evPayload = {
      eventAction: 'ACCESS_BLOCKED',
      moduleId: activeModuleId,
      recordType: 'route',
      recordId: location.pathname,
      reason: blockedReason,
      result: 'blocked',
      severity: 'critical',
    };
    void callAuditAdmin({ action: 'log_client_event', hospitalId: hospital.id, ...evPayload }).catch(() => {
      queueOfflineAuditEvent(evPayload);
    });
  }, [activeFlowKey, activeModuleId, activeRole, catalogue, config?.services?.selected, effectivePermissions, flowMenus, granularComputed, hospital, loading, location.pathname, plan.allowed_module_ids]);

  const selectModule = (id: string) => {
    setMobileOpen(false);
    navigate(id === 'overview' ? '/hms' : `/hms/${id}`);
  };

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#f7f6fb]">
        <div className="h-9 w-9 animate-spin rounded-full border-2 border-[#582BE8] border-t-transparent" />
        <p className="text-xs font-medium text-[#6b6485]">Loading hospital workspace…</p>
      </div>
    );
  }

  if (error || !hospital || !version || !config || !store) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f7f6fb] p-6">
        <div className="space-y-4">
          <MissingConfigBanner message={error ?? 'Workspace unavailable.'} />
          <div className="text-center">
            <button
              type="button"
              onClick={() => void logout().then(() => navigate('/login'))}
              className="rounded-xl bg-[#582BE8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4620C4]"
            >
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!activeRole) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f7f6fb] p-6">
        <div className="space-y-4 text-center">
          <MissingConfigBanner message="No hospital role has been assigned to your account yet. Contact your hospital administrator." />
          <button
            type="button"
            onClick={() => void logout().then(() => navigate('/login'))}
            className="rounded-xl bg-[#582BE8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4620C4]"
          >
            Sign out
          </button>
        </div>
      </div>
    );
  }

  const updateStore = (updater: (prev: HmsStoreData) => HmsStoreData) => {
    setStore((prev) => {
      if (!prev) return prev;
      const next = updater(prev);
      saveHmsStore(hospital.id, next);
      return next;
    });
  };

  const modDef = catalogue.find((m) => m.id === activeModuleId);
  const allowedByPlan = modDef
    ? modDef.is_core || (modDef.status === 'ready' && plan.allowed_module_ids.includes(modDef.id))
    : false;
  const enabledByHospital = modDef
    ? modDef.is_core || (allowedByPlan && (config.services?.selected ?? []).includes(modDef.id))
    : false;
  const modulePerms = effectivePermissions[activeModuleId];
  const allowedByRole = Boolean(modulePerms?.view);

  const hospitalName = liveSettings?.hospital_name || config.identity?.officialName || hospital.hospital_name;
  const brandLogo = liveSettings?.logo_url || CURANET_BRAND.logoMark;
  const brandColor = liveSettings?.brand_color || '#582BE8';

  const activeLiveBranches = liveBranches
    .filter((b) => b.is_active)
    .map((b) => ({
      id: b.code,
      code: b.code,
      name: b.name,
      city: config.identity?.city || hospital.city || '',
      region: config.identity?.region || hospital.region || '',
      address: b.address || '',
      phone: b.phone || '',
      email: config.identity?.mainEmail || hospital.hospital_email || '',
      isPrimary: b.is_main,
    }));
  const branches = activeLiveBranches.length > 0 ? activeLiveBranches : (config.organization?.branches ?? []);

  const activeLiveDepts = liveDepartments
    .filter((d) => d.is_active)
    .map((d) => ({
      id: d.name,
      name: d.name,
      type: 'clinical',
      parentId: '',
      branchIds: [d.branch_code],
    }));
  const departments = activeLiveDepts.length > 0 ? activeLiveDepts : (config.organization?.departments ?? []);

  const enabledPayIds =
    liveSettings?.payment_methods && Array.isArray(liveSettings.payment_methods)
      ? liveSettings.payment_methods.filter((m) => m.enabled).map((m) => m.id)
      : (config.finance?.paymentMethods ?? ['cash']);

  const effectiveHospital: OnboardingHospital = {
    ...hospital,
    hospital_name: hospitalName,
    public_name: hospitalName,
  };

  const effectiveConfig: OnboardingConfiguration = {
    ...config,
    identity: {
      ...config.identity,
      officialName: hospitalName,
    },
    organization: {
      ...config.organization,
      branches,
      departments,
    },
    finance: {
      ...config.finance,
      paymentMethods: enabledPayIds,
    },
  };

  const grouped = visibleModules.reduce<Record<string, ModuleCatalogItem[]>>((acc, mod) => {
    if (!acc[mod.group_name]) acc[mod.group_name] = [];
    acc[mod.group_name].push(mod);
    return acc;
  }, {});

  const pageProps = {
    hospital: effectiveHospital,
    config: effectiveConfig,
    activeBranchId,
    activeRole,
    store,
    updateStore,
    onSelectModule: selectModule,
    effectivePermissions,
    plan,
    catalogue,
    currentUserId: user?.id ?? '',
    currentUserName:
      (user?.user_metadata as { full_name?: string } | undefined)?.full_name ||
      user?.email ||
      activeRole.name,
    liveLogoUrl: brandLogo,
    liveBrandColor: brandColor,
  };

  const patientRouteMatch = location.pathname.match(/^\/hms\/patient\/([^/]+)/);
  const routePatientId = patientRouteMatch ? patientRouteMatch[1] : null;
  const routePatientTab = new URLSearchParams(location.search).get('tab') ?? undefined;
  const visitRouteMatch = location.pathname.match(/^\/hms\/visit\/([^/]+)/);
  const routeVisitId = visitRouteMatch ? visitRouteMatch[1] : null;

  const isNurseRole = ['nurse', 'registered_nurse', 'staff_nurse', 'ward_nurse', 'triage_nurse', 'midwife'].includes(
    activeRole.id.toLowerCase(),
  );

  const clinicalActor = {
    userId: user?.id ?? '',
    userName: pageProps.currentUserName,
    hospitalId: hospital.id,
    branchId: activeBranchId === 'all' ? (branches[0]?.id ?? 'main') : activeBranchId,
  };

  const nurseLocations: Array<{ type: 'ward' | 'clinic'; name: string }> = [
    ...(effectiveConfig.services?.details?.inpatient?.wards ?? []).map((w) => ({ type: 'ward' as const, name: w.name })),
    ...departments.map((d) => ({ type: 'clinic' as const, name: d.name })),
  ];
  if (nurseLocations.length === 0) {
    nurseLocations.push({ type: 'ward', name: 'Medical Ward A' }, { type: 'clinic', name: 'Outpatient Clinic' });
  }

  const openPatient = (patientId: string, tab?: string) => {
    setMobileOpen(false);
    navigate(`/hms/patient/${patientId}${tab ? `?tab=${encodeURIComponent(tab)}` : ''}`);
  };
  const renderFlowPage = (key: FlowMenuKey) => {
    const perms = granularComputed?.allowedPermissionIds ?? new Set<string>();
    const isAdminAll = activeRole.id === 'hospital_admin' && selectedRoleFilterId === 'all';
    const has = (p: string) => isAdminAll || perms.has(p);
    if (!flowMenus.includes(key)) {
      return <NoAccessView moduleId={`flow/${key}`} reason="role" />;
    }
    switch (key) {
      case 'reception':
        return (
          <ReceptionFlowPage
            hospitalId={hospital.id}
            hospitalName={hospitalName}
            activeBranchId={activeBranchId}
            brandColor={brandColor}
            canCreateVisit={has('patient_registration.create') || has('appointments.check_in') || has('appointments.manage_queue')}
            canPrintCard={has('patient_registration.print_card') || has('patient_registration.edit')}
            onOpenRegistration={() => navigate('/hms/patient_registration')}
          />
        );
      case 'cashier':
        return (
          <CashierFlowPage
            hospitalId={hospital.id}
            hospitalName={hospitalName}
            activeBranchId={activeBranchId}
            brandColor={brandColor}
            canTakePayment={has('billing.take_payment')}
          />
        );
      case 'triage':
        return (
          <TriageFlowPage
            hospitalId={hospital.id}
            activeBranchId={activeBranchId}
            brandColor={brandColor}
            canPerformTriage={has('triage.create') || has('triage.edit')}
            canReassignDoctor={has('triage.reassign_doctor') || has('triage.create')}
          />
        );
      case 'doctor':
        return (
          <DoctorFlowPage
            hospitalId={hospital.id}
            brandColor={brandColor}
          />
        );
    }
  };

  const renderMain = () => {
    if (routeVisitId) {
      return (
        <VisitDetailPage
          hospitalId={hospital.id}
          visitId={routeVisitId}
          brandColor={brandColor}
          onBack={() => navigate(flowMenus[0] ? `/hms/flow/${flowMenus[0]}` : '/hms')}
        />
      );
    }
    if (activeFlowKey) {
      return renderFlowPage(activeFlowKey);
    }
    if (routePatientId) {
      return (
        <PatientWorkspace
          actor={clinicalActor}
          patientId={routePatientId}
          initialTab={routePatientTab}
          effectivePermissions={effectivePermissions}
          onBack={() => navigate(-1)}
        />
      );
    }
    // Direct URL guard proving e.g. a Nurse cannot diagnose or prescribe even by direct address!
    if (activeModuleId === 'diagnose' || activeModuleId === 'prescribe') {
      const neededPerm = activeModuleId === 'diagnose' ? 'medical_records.diagnose' : 'medical_records.prescribe';
      const allowed = granularComputed
        ? granularComputed.allowedPermissionIds.has(neededPerm)
        : activeRole.id.toLowerCase() === 'doctor';
      if (!allowed) {
        return <NoAccessView moduleId={activeModuleId} reason="role" />;
      }
      return <GenericClinicalModulePage {...pageProps} moduleId="medical_records" />;
    }

    if (!modDef || !allowedByPlan || !enabledByHospital) {
      return <NoAccessView moduleId={activeModuleId} reason="disabled" />;
    }
    if (!allowedByRole) {
      return <NoAccessView moduleId={activeModuleId} reason="role" />;
    }

    if (isNurseRole) {
      switch (activeModuleId) {
        case 'overview':
          return <NurseDashboard actor={clinicalActor} locations={nurseLocations} effectivePermissions={effectivePermissions} onOpenPatient={openPatient} />;
        case 'patient_registration':
        case 'medical_records':
          return <NursePatientsPage actor={clinicalActor} onOpenPatient={openPatient} />;
        case 'outpatient':
          return flowMenus.includes('triage')
            ? renderFlowPage('triage')
            : flowMenus.includes('doctor')
              ? renderFlowPage('doctor')
              : <NoAccessView moduleId="outpatient" reason="role" />;
        case 'appointments':
          return <NurseQueuePage actor={clinicalActor} effectivePermissions={effectivePermissions} onOpenPatient={openPatient} />;
        case 'triage':
          return <NurseTriagePage actor={clinicalActor} onOpenPatient={openPatient} />;
        case 'inpatient':
          return <NurseInpatientPage actor={clinicalActor} onOpenPatient={openPatient} />;
        case 'nursing':
          return <NurseWorkstationPage actor={clinicalActor} locations={nurseLocations} onOpenPatient={openPatient} />;
        case 'laboratory':
          return (
            <LaboratoryModulePage
              {...pageProps}
              grantedPermissionIds={granularComputed?.allowedPermissionIds ?? null}
            />
          );
        case 'pharmacy':
          return <NursePharmacyPage actor={clinicalActor} onOpenPatient={openPatient} />;
        default:
          if (ENTERPRISE_MODULE_IDS.has(activeModuleId)) {
            return <EnterpriseComingSoonPanel singleModuleId={activeModuleId} />;
          }
          break;
      }
    }

    switch (activeModuleId) {
      case 'overview':
        return <DashboardPage {...pageProps} />;
      case 'patient_registration':
        return <PatientsModulePage {...pageProps} />;
      case 'outpatient':
        if (flowMenus.includes('doctor')) return renderFlowPage('doctor');
        if (flowMenus.includes('triage')) return renderFlowPage('triage');
        if (flowMenus.includes('cashier')) return renderFlowPage('cashier');
        if (flowMenus.includes('reception')) return renderFlowPage('reception');
        return <NoAccessView moduleId="outpatient" reason="role" />;
      case 'appointments':
        return <LiveAppointmentsPage {...pageProps} />;
      case 'laboratory':
        return (
          <LaboratoryModulePage
            {...pageProps}
            grantedPermissionIds={granularComputed?.allowedPermissionIds ?? null}
          />
        );
      case 'imaging':
        return <ImagingPage {...pageProps} />;
      case 'pharmacy':
        return <PharmacyPage {...pageProps} />;
      case 'inpatient':
        return <InpatientPage {...pageProps} />;
      case 'billing':
        return <LiveBillingPage {...pageProps} />;
      case 'inventory':
        return <InventoryPage {...pageProps} />;
      case 'workflows':
        return <ApprovalsModulePage {...pageProps} />;
      case 'reports':
        return <ReportsPage {...pageProps} />;
      case 'staff_roles':
        return <UsersPage {...pageProps} />;
      case 'roles_permissions':
        return <RolesModulePage {...pageProps} />;
      case 'settings':
        return <SettingsModulePage {...pageProps} onSettingsChanged={reloadBranding} />;
      case 'audit_log':
        return <AuditLogModulePage {...pageProps} />;
      default:
        if (ENTERPRISE_MODULE_IDS.has(activeModuleId)) {
          return <EnterpriseComingSoonPanel singleModuleId={activeModuleId} />;
        }
        return <GenericClinicalModulePage {...pageProps} moduleId={activeModuleId} />;
    }
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-gradient-to-b from-[#19113d] via-[#140e31] to-[#100b26] text-white">
      <div className="flex items-center justify-between gap-2 px-4 pt-5 pb-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <img
            src={brandLogo}
            alt={hospitalName}
            className="h-9 w-9 rounded-xl bg-white object-contain p-1 shadow-sm"
          />
          <div className="min-w-0">
            <p className="truncate text-sm font-bold leading-tight text-white">
              {hospitalName}
            </p>
            <p className="text-[10px] font-medium text-[#c4b5fd]">
              {activeRole.name}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-1 text-white/70 hover:bg-white/10 lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 space-y-4 overflow-y-auto px-3 pb-4">
        {flowMenus.length > 0 && (
          <div>
            <p className="px-2.5 pb-1.5 text-[9px] font-semibold uppercase tracking-[0.16em] text-white/40">
              Patient Flow
            </p>
            <div className="space-y-0.5">
              {flowMenus.map((fk) => {
                const meta: Record<FlowMenuKey, { label: string; icon: React.ComponentType<{ className?: string }> }> = {
                  reception: { label: 'Reception', icon: UserPlus },
                  cashier: { label: 'Cashier', icon: CreditCard },
                  triage: { label: 'Triage', icon: Activity },
                  doctor: { label: 'My Patients', icon: Stethoscope },
                };
                const Icon = meta[fk].icon;
                const active = activeFlowKey === fk;
                return (
                  <button
                    key={fk}
                    type="button"
                    onClick={() => {
                      setMobileOpen(false);
                      navigate(`/hms/flow/${fk}`);
                    }}
                    style={active ? { backgroundColor: brandColor } : undefined}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[13px] font-medium transition ${
                      active
                        ? 'text-white shadow-sm'
                        : 'text-white/72 hover:bg-white/[0.08] hover:text-white'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{meta[fk].label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
        {Object.entries(grouped).map(([group, mods]) => (
          <div key={group}>
            <p className="px-2.5 pb-1.5 text-[9px] font-semibold uppercase tracking-[0.16em] text-white/40">
              {group}
            </p>
            <div className="space-y-0.5">
              {mods.map((mod) => {
                const Icon = MODULE_ICONS[mod.id] ?? LayoutDashboard;
                const active = activeModuleId === mod.id;
                return (
                  <button
                    key={mod.id}
                    type="button"
                    onClick={() => selectModule(mod.id)}
                    style={active ? { backgroundColor: brandColor } : undefined}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[13px] font-medium transition ${
                      active
                        ? 'text-white shadow-sm'
                        : 'text-white/72 hover:bg-white/[0.08] hover:text-white'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{mod.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-white/10 px-4 py-4">
        <p className="truncate text-[11px] font-medium text-white/60">{user?.email}</p>
        <p className="mt-0.5 text-[10px] text-[#c4b5fd]">{activeRole.name} · {plan.name}</p>
        <button
          type="button"
          onClick={() => {
            setMobileOpen(false);
            setShowMySignIns(true);
          }}
          className="mt-2.5 flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-medium text-white/80 transition hover:bg-white/[0.08] hover:text-white"
        >
          <ShieldCheck className="h-3.5 w-3.5" /> My sign-in history
        </button>
        <button
          type="button"
          onClick={() => {
            const outPayload = {
              eventAction: 'SIGN_OUT',
              moduleId: 'auth',
              recordType: 'session',
              result: 'success',
              severity: 'info',
            };
            sessionStorage.removeItem(`curanet_login_audited_${hospital.id}_${userId}`);
            void callAuditAdmin({ action: 'log_client_event', hospitalId: hospital.id, ...outPayload })
              .catch(() => { queueOfflineAuditEvent(outPayload); })
              .finally(() => { void logout().then(() => navigate('/login')); });
          }}
          className="mt-1 flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-medium text-white/75 transition hover:bg-white/[0.08] hover:text-white"
        >
          <LogOut className="h-3.5 w-3.5" /> Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#f7f6fb]">
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-[264px] lg:block">
        {sidebarContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div className="w-[264px] shadow-2xl">{sidebarContent}</div>
          <div className="flex-1 bg-black/50" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      <div className="flex min-h-screen flex-1 flex-col lg:ml-[264px]">
        <header className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b border-[#ebe7f5] bg-white/95 px-5 py-3 backdrop-blur-md lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-[#e5e0f4] p-2 text-[#16132b] lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div>
              <p className="text-[11px] font-medium text-[#7c7696]">{hospitalName}</p>
              <p className="text-sm font-semibold text-[#16132b]">{activeRole.name}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {branches.length > 0 && activeRole.scope === 'organization' && (
              <select
                value={activeBranchId}
                onChange={(e) => setActiveBranchId(e.target.value)}
                aria-label="Active branch"
                className="rounded-xl border border-[#e0dbf0] bg-[#faf9fd] px-3 py-1.5 text-xs font-medium text-[#16132b] outline-none focus:border-[#582BE8]"
              >
                <option value="all">All branches ({branches.length})</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            )}
            {activeAssignedRoles.length > 1 ? (
              <select
                value={selectedRoleFilterId}
                onChange={(e) => setSelectedRoleFilterId(e.target.value)}
                aria-label="Switch active role"
                className="rounded-full border border-[#ddd5fa] bg-[#f4f1fd] px-3 py-1 text-[11px] font-semibold text-[#4620c4] outline-none focus:border-[#582BE8]"
              >
                <option value="all">All my roles ({activeAssignedRoles.length})</option>
                {activeAssignedRoles.map((r) => (
                  <option key={r.id} value={r.id}>{r.name}</option>
                ))}
              </select>
            ) : (
              <span className="rounded-full border border-[#ddd5fa] bg-[#f4f1fd] px-3 py-1 text-[11px] font-semibold text-[#4620c4]">
                {activeAssignedRoles[0]?.name || activeRole.name}
              </span>
            )}
          </div>
        </header>

        <main className="w-full flex-1 p-5 sm:p-8 lg:px-10">
          {renderMain()}
        </main>
      </div>

      {showMySignIns && (
        <MyProfileSignInModal
          hospitalId={hospital.id}
          hospitalName={hospitalName}
          userId={user?.id ?? ''}
          userName={pageProps.currentUserName}
          userEmail={user?.email ?? ''}
          roleName={activeRole.name}
          onClose={() => setShowMySignIns(false)}
        />
      )}
    </div>
  );
}
