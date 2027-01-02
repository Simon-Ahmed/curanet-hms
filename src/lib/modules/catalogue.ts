import { supabase } from '../supabase';
import type { OnboardingConfiguration, RoleTemplate } from '../onboarding/types';

export type ModuleStatus = 'ready' | 'coming_soon';
export type ModuleAction = 'view' | 'create' | 'edit' | 'approve' | 'export';

export interface ModulePermissionSet {
  view: boolean;
  create: boolean;
  edit: boolean;
  approve: boolean;
  export: boolean;
}

export interface ModuleCatalogItem {
  id: string;
  name: string;
  group_name: string;
  description: string;
  dependencies: string[];
  is_core: boolean;
  status: ModuleStatus;
  sort_order: number;
}

export interface ModulePlanInfo {
  id: string;
  slug: string;
  name: string;
  price: number;
  max_modules: number | null;
  allowed_module_ids: string[];
}

export const MODULE_ACTIONS: ModuleAction[] = ['view', 'create', 'edit', 'approve', 'export'];

export const EMPTY_PERMS: ModulePermissionSet = {
  view: false,
  create: false,
  edit: false,
  approve: false,
  export: false,
};

export const FULL_PERMS: ModulePermissionSet = {
  view: true,
  create: true,
  edit: true,
  approve: true,
  export: true,
};

export const CLINICAL_MODULE_IDS = new Set([
  'medical_records',
  'triage',
  'outpatient',
  'emergency',
  'inpatient',
  'nursing',
  'referrals',
  'icu_nicu',
  'surgery',
  'maternity',
  'pediatrics_vaccination',
  'dental',
  'ophthalmology',
  'dialysis',
  'oncology',
  'psychiatry',
  'physiotherapy',
  'hiv_tb',
  'laboratory',
  'imaging',
  'pathology',
  'blood_bank',
]);

export const FALLBACK_MODULE_CATALOGUE: ModuleCatalogItem[] = [
  // Core (7)
  { id: 'overview', name: 'Dashboard', group_name: 'Core', description: 'Hospital daily overview and role-specific workspace.', dependencies: [], is_core: true, status: 'ready', sort_order: 10 },
  { id: 'patient_registration', name: 'Patient registration', group_name: 'Core', description: 'Registration, identity and medical record numbers (MRN).', dependencies: [], is_core: true, status: 'ready', sort_order: 20 },
  { id: 'medical_records', name: 'Medical records', group_name: 'Core', description: 'Structured EMR, diagnoses, visit notes and history.', dependencies: [], is_core: true, status: 'ready', sort_order: 30 },
  { id: 'staff_roles', name: 'Users', group_name: 'Core', description: 'Create staff accounts, invite by private link or Staff ID, assign roles, deactivate and manage access.', dependencies: [], is_core: true, status: 'ready', sort_order: 40 },
  { id: 'roles_permissions', name: 'Roles and permissions', group_name: 'Core', description: 'Manage hospital roles, action permissions, data reach, temporary assignments, comparisons, and change history.', dependencies: [], is_core: true, status: 'ready', sort_order: 45 },
  { id: 'workflows', name: 'Approvals', group_name: 'Core', description: 'Multi-step approval workflows and separation of duties.', dependencies: [], is_core: true, status: 'ready', sort_order: 50 },
  { id: 'settings', name: 'Hospital settings', group_name: 'Core', description: 'Hospital profile, branches, departments and operational rules.', dependencies: [], is_core: true, status: 'ready', sort_order: 60 },
  { id: 'audit_log', name: 'Audit log', group_name: 'Core', description: 'Immutable activity log of sensitive actions and access.', dependencies: [], is_core: true, status: 'ready', sort_order: 70 },

  // Patient flow (7)
  { id: 'appointments', name: 'Appointments and queue', group_name: 'Patient flow', description: 'Scheduling, check-in, doctor queues and wait tracking.', dependencies: [], is_core: true, status: 'ready', sort_order: 110 },
  { id: 'triage', name: 'Triage', group_name: 'Patient flow', description: 'Vitals intake, acuity scoring and clinical prioritization.', dependencies: [], is_core: false, status: 'ready', sort_order: 120 },
  { id: 'outpatient', name: 'Outpatient', group_name: 'Patient flow', description: 'Consultation rooms, clinics and follow-up visits.', dependencies: [], is_core: true, status: 'ready', sort_order: 130 },
  { id: 'emergency', name: 'Emergency', group_name: 'Patient flow', description: 'Emergency admissions, resuscitation bays and urgent care.', dependencies: [], is_core: false, status: 'ready', sort_order: 140 },
  { id: 'inpatient', name: 'Inpatient and wards', group_name: 'Patient flow', description: 'Admissions, wards, bed tracking, transfers and discharge.', dependencies: [], is_core: false, status: 'ready', sort_order: 150 },
  { id: 'nursing', name: 'Nursing', group_name: 'Patient flow', description: 'Nursing care plans, medication administration and ward handovers.', dependencies: ['inpatient'], is_core: false, status: 'ready', sort_order: 160 },
  { id: 'referrals', name: 'Referrals', group_name: 'Patient flow', description: 'Internal and external hospital referral tracking.', dependencies: [], is_core: false, status: 'coming_soon', sort_order: 170 },

  // Critical care and surgery (3)
  { id: 'icu_nicu', name: 'ICU and NICU', group_name: 'Critical care and surgery', description: 'Intensive and neonatal critical care beds and monitoring.', dependencies: ['inpatient'], is_core: false, status: 'coming_soon', sort_order: 210 },
  { id: 'surgery', name: 'Surgery and theatre', group_name: 'Critical care and surgery', description: 'Operating theatres, procedure schedules and recovery beds.', dependencies: ['inpatient'], is_core: false, status: 'ready', sort_order: 220 },
  { id: 'sterile_supply', name: 'Sterile supply', group_name: 'Critical care and surgery', description: 'CSSD sterilization cycles, instrument trays and tracking.', dependencies: ['surgery'], is_core: false, status: 'coming_soon', sort_order: 230 },

  // Specialty (9)
  { id: 'maternity', name: 'Maternity', group_name: 'Specialty', description: 'Antenatal care, delivery rooms and postnatal wards.', dependencies: ['inpatient'], is_core: false, status: 'ready', sort_order: 310 },
  { id: 'pediatrics_vaccination', name: 'Pediatrics and vaccination', group_name: 'Specialty', description: 'Child growth tracking and immunization schedules.', dependencies: [], is_core: false, status: 'coming_soon', sort_order: 320 },
  { id: 'dental', name: 'Dental', group_name: 'Specialty', description: 'Dental chairs, procedures and oral health records.', dependencies: [], is_core: false, status: 'ready', sort_order: 330 },
  { id: 'ophthalmology', name: 'Eye clinic', group_name: 'Specialty', description: 'Ophthalmology consultations, procedures and optical care.', dependencies: [], is_core: false, status: 'ready', sort_order: 340 },
  { id: 'dialysis', name: 'Dialysis', group_name: 'Specialty', description: 'Renal dialysis chairs and weekly session scheduling.', dependencies: [], is_core: false, status: 'ready', sort_order: 350 },
  { id: 'oncology', name: 'Oncology', group_name: 'Specialty', description: 'Cancer care protocols, staging and chemotherapy cycles.', dependencies: [], is_core: false, status: 'coming_soon', sort_order: 360 },
  { id: 'psychiatry', name: 'Psychiatry', group_name: 'Specialty', description: 'Mental health assessments, therapy and inpatient follow-up.', dependencies: [], is_core: false, status: 'coming_soon', sort_order: 370 },
  { id: 'physiotherapy', name: 'Physiotherapy', group_name: 'Specialty', description: 'Rehabilitation plans, sessions and mobility progress.', dependencies: [], is_core: false, status: 'coming_soon', sort_order: 380 },
  { id: 'hiv_tb', name: 'HIV and TB', group_name: 'Specialty', description: 'ART/DOTS clinic tracking, adherence and program reporting.', dependencies: [], is_core: false, status: 'coming_soon', sort_order: 390 },

  // Diagnostics (4)
  { id: 'laboratory', name: 'Laboratory', group_name: 'Diagnostics', description: 'Lab orders, sample collection, processing and result release.', dependencies: [], is_core: true, status: 'ready', sort_order: 410 },
  { id: 'imaging', name: 'Imaging and radiology', group_name: 'Diagnostics', description: 'Radiology orders, modalities and diagnostic reports.', dependencies: [], is_core: false, status: 'ready', sort_order: 420 },
  { id: 'pathology', name: 'Pathology', group_name: 'Diagnostics', description: 'Histopathology specimens, slides and reporting.', dependencies: ['laboratory'], is_core: false, status: 'coming_soon', sort_order: 430 },
  { id: 'blood_bank', name: 'Blood bank', group_name: 'Diagnostics', description: 'Donor screening, blood inventory, crossmatch and transfusions.', dependencies: ['laboratory'], is_core: false, status: 'coming_soon', sort_order: 440 },

  // Supplies (3)
  { id: 'pharmacy', name: 'Pharmacy', group_name: 'Supplies', description: 'Dispensing, prescriptions and controlled medicines register.', dependencies: [], is_core: true, status: 'ready', sort_order: 510 },
  { id: 'inventory', name: 'Inventory', group_name: 'Supplies', description: 'Stores, batches, expiry tracking and stock control.', dependencies: [], is_core: false, status: 'ready', sort_order: 520 },
  { id: 'procurement', name: 'Procurement', group_name: 'Supplies', description: 'Requisitions, purchase orders, vendors and receiving.', dependencies: ['inventory'], is_core: false, status: 'ready', sort_order: 530 },

  // Finance (3)
  { id: 'billing', name: 'Billing and cashier', group_name: 'Finance', description: 'Invoices, cash points, ETB tax, receipts and payments.', dependencies: [], is_core: true, status: 'ready', sort_order: 610 },
  { id: 'insurance', name: 'Insurance and claims', group_name: 'Finance', description: 'Payers (social health insurance, CBHI, private), eligibility and claims.', dependencies: ['billing'], is_core: false, status: 'ready', sort_order: 620 },
  { id: 'accounting', name: 'Accounting', group_name: 'Finance', description: 'General ledger, journals, chart of accounts and reconciliation.', dependencies: ['billing'], is_core: false, status: 'coming_soon', sort_order: 630 },

  // Operations (6)
  { id: 'hr_payroll', name: 'HR and payroll', group_name: 'Operations', description: 'Employee records, contracts, leave and monthly payroll.', dependencies: [], is_core: false, status: 'coming_soon', sort_order: 710 },
  { id: 'equipment_maintenance', name: 'Equipment maintenance', group_name: 'Operations', description: 'Biomedical assets, preventive maintenance and service logs.', dependencies: [], is_core: false, status: 'coming_soon', sort_order: 720 },
  { id: 'ambulance', name: 'Ambulance', group_name: 'Operations', description: 'Fleet dispatch, trip logs and emergency response.', dependencies: ['emergency'], is_core: false, status: 'coming_soon', sort_order: 730 },
  { id: 'kitchen_diet', name: 'Kitchen and diet', group_name: 'Operations', description: 'Inpatient meal plans, dietary restrictions and kitchen dispatch.', dependencies: ['inpatient'], is_core: false, status: 'coming_soon', sort_order: 740 },
  { id: 'laundry_housekeeping', name: 'Laundry and housekeeping', group_name: 'Operations', description: 'Linen tracking, ward sanitization and room turnover.', dependencies: [], is_core: false, status: 'coming_soon', sort_order: 750 },
  { id: 'mortuary', name: 'Mortuary', group_name: 'Operations', description: 'Deceased intake, storage slots and release documentation.', dependencies: [], is_core: false, status: 'coming_soon', sort_order: 760 },

  // Quality (3)
  { id: 'reports', name: 'Reports', group_name: 'Quality', description: 'Operational, clinical and financial analytics and exports.', dependencies: [], is_core: false, status: 'ready', sort_order: 810 },
  { id: 'quality_incidents', name: 'Quality and incidents', group_name: 'Quality', description: 'Adverse events, incident reporting and corrective actions.', dependencies: [], is_core: false, status: 'coming_soon', sort_order: 820 },
  { id: 'infection_control', name: 'Infection control', group_name: 'Quality', description: 'Surveillance, outbreaks, isolation tracking and hygiene audits.', dependencies: [], is_core: false, status: 'coming_soon', sort_order: 830 },

  // Digital (3)
  { id: 'patient_app', name: 'Patient app', group_name: 'Digital', description: 'Patient discovery, self-booking and queue tracking mobile app.', dependencies: ['appointments'], is_core: false, status: 'ready', sort_order: 910 },
  { id: 'telehealth', name: 'Telehealth', group_name: 'Digital', description: 'Remote consultations and virtual follow-up visits.', dependencies: ['appointments'], is_core: false, status: 'ready', sort_order: 920 },
  { id: 'notifications', name: 'Notifications', group_name: 'Digital', description: 'Multi-channel patient and staff alerts (SMS, email, push).', dependencies: [], is_core: false, status: 'ready', sort_order: 930 },
];

export function normalizePlanSlug(plan: string | null | undefined): string {
  const s = String(plan ?? 'essential').trim().toLowerCase();
  if (s === 'starter' || s === 'basic') return 'essential';
  if (s === 'pro') return 'professional';
  return s || 'essential';
}

export function fallbackPlanEntitlement(planSlug: string | null | undefined): ModulePlanInfo {
  const coreIds = FALLBACK_MODULE_CATALOGUE.filter((m) => m.is_core).map((m) => m.id);
  const slug = normalizePlanSlug(planSlug);
  const starterOptional = ['appointments', 'outpatient', 'billing'];
  const proOptional = [...starterOptional, 'laboratory', 'pharmacy', 'inpatient', 'nursing', 'triage', 'reports'];

  if (slug === 'enterprise') {
    return {
      id: 'fallback-enterprise',
      slug: 'enterprise',
      name: 'CuraNet Enterprise',
      price: 25999,
      max_modules: null,
      allowed_module_ids: FALLBACK_MODULE_CATALOGUE.map((m) => m.id),
    };
  }
  if (slug === 'professional') {
    return {
      id: 'fallback-professional',
      slug: 'professional',
      name: 'CuraNet Professional',
      price: 9999,
      max_modules: 9,
      allowed_module_ids: [...coreIds, ...proOptional],
    };
  }
  return {
    id: 'fallback-essential',
    slug: 'essential',
    name: 'CuraNet Starter (Essential)',
    price: 4999,
    max_modules: 3,
    allowed_module_ids: [...coreIds, ...starterOptional],
  };
}

export async function loadCatalogueAndPlan(planSlug: string | null | undefined): Promise<{
  catalogue: ModuleCatalogItem[];
  plan: ModulePlanInfo;
  fromDatabase: boolean;
}> {
  const normalized = normalizePlanSlug(planSlug);
  const [catRes, plansRes] = await Promise.all([
    supabase.from('module_catalogue').select('*').order('sort_order', { ascending: true }),
    supabase
      .from('pricing_plans')
      .select('id, slug, name, price, max_modules')
      .or(`slug.eq.${normalized},slug.eq.${String(planSlug ?? '').toLowerCase()}`)
      .limit(1)
      .maybeSingle(),
  ]);

  if (catRes.error || !catRes.data || catRes.data.length === 0) {
    return {
      catalogue: FALLBACK_MODULE_CATALOGUE,
      plan: fallbackPlanEntitlement(planSlug),
      fromDatabase: false,
    };
  }

  const catalogue = catRes.data as ModuleCatalogItem[];
  const planRow = plansRes.data;
  if (!planRow) {
    return {
      catalogue,
      plan: fallbackPlanEntitlement(planSlug),
      fromDatabase: false,
    };
  }

  const pmRes = await supabase
    .from('plan_modules')
    .select('module_id')
    .eq('plan_id', planRow.id);

  if (pmRes.error) {
    return {
      catalogue,
      plan: fallbackPlanEntitlement(planSlug),
      fromDatabase: false,
    };
  }

  return {
    catalogue,
    plan: {
      id: planRow.id,
      slug: planRow.slug,
      name: planRow.name,
      price: Number(planRow.price),
      max_modules: planRow.max_modules === null ? null : Number(planRow.max_modules),
      allowed_module_ids: (pmRes.data ?? []).map((r: { module_id: string }) => r.module_id),
    },
    fromDatabase: true,
  };
}

export function getMissingDependencies(
  moduleId: string,
  enabledModuleIds: Iterable<string>,
  catalogue: ModuleCatalogItem[],
): ModuleCatalogItem[] {
  const byId = new Map(catalogue.map((m) => [m.id, m]));
  const enabled = new Set(enabledModuleIds);
  const mod = byId.get(moduleId);
  if (!mod) return [];
  return (mod.dependencies ?? [])
    .filter((dep) => !enabled.has(dep))
    .map((dep) => byId.get(dep))
    .filter((item): item is ModuleCatalogItem => Boolean(item));
}

export function getDependentsEnabled(
  moduleId: string,
  enabledModuleIds: Iterable<string>,
  catalogue: ModuleCatalogItem[],
): ModuleCatalogItem[] {
  const enabled = new Set(enabledModuleIds);
  return catalogue.filter(
    (m) => enabled.has(m.id) && (m.dependencies ?? []).includes(moduleId),
  );
}

/** Sensible default module assignments & permissions per role (strictly filtered to hospital's enabled modules). */
export function buildDefaultRolePermissions(
  roleId: string,
  enabledModuleIds: string[],
): { assignedModules: string[]; modulePermissions: Record<string, ModulePermissionSet> } {
  const enabled = new Set(enabledModuleIds);
  const allow = (modId: string, perms: Partial<ModulePermissionSet>) => {
    if (!enabled.has(modId)) return null;
    return { ...EMPTY_PERMS, ...perms };
  };

  const map: Record<string, ModulePermissionSet> = {};
  const set = (modId: string, perms: Partial<ModulePermissionSet>) => {
    const resolved = allow(modId, perms);
    if (resolved) map[modId] = resolved;
  };

  const rid = roleId.toLowerCase();
  if (rid === 'hospital_admin') {
    for (const id of enabled) {
      map[id] = { ...FULL_PERMS };
    }
  } else if (rid === 'nurse') {
    set('overview', { view: true });
    set('patient_registration', { view: true, create: true });
    set('medical_records', { view: true, create: true, edit: true });
    set('appointments', { view: true, edit: true });
    set('triage', { view: true, create: true, edit: true });
    set('outpatient', { view: true, edit: true });
    set('emergency', { view: true, create: true, edit: true });
    set('inpatient', { view: true, create: true, edit: true });
    set('nursing', { view: true, create: true, edit: true });
    set('maternity', { view: true, create: true, edit: true });
    set('workflows', { view: true, create: true });
  } else if (rid === 'doctor') {
    set('overview', { view: true });
    set('patient_registration', { view: true });
    set('medical_records', { view: true, create: true, edit: true });
    set('appointments', { view: true, edit: true });
    set('triage', { view: true });
    set('outpatient', { view: true, create: true, edit: true });
    set('emergency', { view: true, create: true, edit: true });
    set('inpatient', { view: true, create: true, edit: true });
    set('nursing', { view: true });
    set('surgery', { view: true, create: true, edit: true });
    set('maternity', { view: true, create: true, edit: true });
    set('dental', { view: true, create: true, edit: true });
    set('ophthalmology', { view: true, create: true, edit: true });
    set('dialysis', { view: true, create: true, edit: true });
    set('telehealth', { view: true, create: true, edit: true });
    set('laboratory', { view: true, create: true, approve: true });
    set('imaging', { view: true, create: true, approve: true });
    set('pharmacy', { view: true, create: true });
    set('reports', { view: true });
    set('workflows', { view: true, create: true });
  } else if (rid === 'receptionist') {
    set('overview', { view: true });
    set('patient_registration', { view: true, create: true, edit: true });
    set('appointments', { view: true, create: true, edit: true });
    set('patient_app', { view: true, edit: true });
    set('workflows', { view: true, create: true });
  } else if (rid === 'pharmacist') {
    set('overview', { view: true });
    set('patient_registration', { view: true });
    set('medical_records', { view: true });
    set('pharmacy', { view: true, create: true, edit: true, approve: true, export: true });
    set('inventory', { view: true, create: true, edit: true });
    set('procurement', { view: true, create: true });
    set('workflows', { view: true, create: true });
  } else if (rid === 'lab_technologist' || rid === 'lab_technician') {
    set('overview', { view: true });
    set('patient_registration', { view: true });
    set('medical_records', { view: true });
    set('laboratory', { view: true, create: true, edit: true, approve: true, export: true });
    set('imaging', { view: true });
    set('inventory', { view: true });
    set('workflows', { view: true, create: true });
  } else if (rid === 'finance_officer' || rid === 'cashier') {
    set('overview', { view: true });
    set('patient_registration', { view: true });
    set('billing', { view: true, create: true, edit: true, approve: true, export: true });
    set('insurance', { view: true, create: true, edit: true, export: true });
    set('reports', { view: true, export: true });
    set('workflows', { view: true, create: true, approve: true });
  } else if (rid === 'inventory_officer' || rid === 'store_keeper') {
    set('overview', { view: true });
    set('inventory', { view: true, create: true, edit: true, export: true });
    set('procurement', { view: true, create: true, edit: true });
    set('reports', { view: true, export: true });
    set('workflows', { view: true, create: true });
  } else {
    // Custom roles default to Dashboard + Workflows view only until admin grants modules
    set('overview', { view: true });
    set('workflows', { view: true, create: true });
  }

  return {
    assignedModules: Object.keys(map),
    modulePermissions: map,
  };
}

/**
 * Strict 4-layer access rule:
 *   Plan allows > Hospital enabled > Role assigned > Permission (view/create/edit/approve/export)
 * Never exceeds the layer above. Backwards compatible with legacy flat `capabilities`.
 */
export function resolveEffectivePermissions(params: {
  catalogue: ModuleCatalogItem[];
  plan: ModulePlanInfo;
  config: OnboardingConfiguration;
  role: RoleTemplate | null;
}): Record<string, ModulePermissionSet> {
  const { catalogue, plan, config, role } = params;
  const result: Record<string, ModulePermissionSet> = {};
  if (!role) return result;

  const allowedByPlan = new Set(plan.allowed_module_ids);
  const selectedByHospital = new Set((config.services?.selected ?? []).map((id) => id.toLowerCase()));
  const isHospitalAdmin = role.id === 'hospital_admin';
  const hasExplicitMatrix = Boolean(
    role.modulePermissions && Object.keys(role.modulePermissions).length > 0,
  );
  const legacyDefaults = !hasExplicitMatrix
    ? buildDefaultRolePermissions(
        role.id,
        catalogue.map((m) => m.id),
      ).modulePermissions
    : null;

  for (const mod of catalogue) {
    // Layer 1: Plan & readiness
    const planOk = mod.is_core || (mod.status === 'ready' && allowedByPlan.has(mod.id));
    if (!planOk) continue;

    // Layer 2: Hospital enabled
    const hospitalOk = mod.is_core || selectedByHospital.has(mod.id);
    if (!hospitalOk) continue;

    // Hospital admin receives full access to all enabled, plan-allowed modules
    // EXCEPT audit_log create/edit/approve which are permanently blocked for everyone!
    if (isHospitalAdmin) {
      result[mod.id] =
        mod.id === 'audit_log'
          ? { view: true, create: false, edit: false, approve: false, export: true }
          : { ...FULL_PERMS };
      continue;
    }

    // Layer 3 & 4: Assigned to role + per-module action flags
    if (hasExplicitMatrix) {
      if (role.assignedModules && !role.assignedModules.includes(mod.id) && mod.id !== 'overview') {
        continue;
      }
      const p = role.modulePermissions?.[mod.id];
      if (!p || !p.view) continue;
      result[mod.id] = {
        view: Boolean(p.view),
        create: mod.id === 'audit_log' ? false : Boolean(p.create),
        edit: mod.id === 'audit_log' ? false : Boolean(p.edit),
        approve: mod.id === 'audit_log' ? false : Boolean(p.approve),
        export: Boolean(p.export),
      };
    } else {
      // Backwards-compatibility adapter for hospitals configured before modulePermissions existed
      const fallback = legacyDefaults?.[mod.id];
      const caps = role.capabilities ?? {};
      if (mod.id === 'overview') {
        result[mod.id] = { ...EMPTY_PERMS, view: true };
        continue;
      }
      if (mod.id === 'workflows') {
        result[mod.id] = {
          view: true,
          create: true,
          edit: false,
          approve: Boolean(caps.approvePurchases || caps.applyDiscounts || caps.releaseResults),
          export: false,
        };
        continue;
      }
      if (fallback && fallback.view) {
        result[mod.id] = {
          view: true,
          create: fallback.create && Boolean(caps.editClinical || caps.registerPatients || caps.manageAppointments || caps.dispenseMedication || caps.manageInventory || caps.orderSupplies || caps.processPayments || caps.manageFinancial),
          edit: fallback.edit && Boolean(caps.editClinical || caps.registerPatients || caps.manageAppointments || caps.dispenseMedication || caps.manageInventory || caps.manageFinancial),
          approve: fallback.approve && Boolean(caps.releaseResults || caps.applyDiscounts || caps.approvePurchases),
          export: Boolean(caps.exportData),
        };
      }
    }
  }

  return result;
}
