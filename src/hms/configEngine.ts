import type {
  OnboardingConfiguration,
  RoleCapabilities,
  RoleTemplate,
  WorkflowRule,
} from '../lib/onboarding/types';
import { SERVICE_OPTIONS, WORKFLOW_DEFINITIONS } from '../lib/onboarding/options';

export interface HmsModuleDef {
  id: string;
  label: string;
  group: 'Overview' | 'Clinical' | 'Diagnostics' | 'Specialized' | 'Operations' | 'Finance' | 'Digital' | 'Administration';
  description: string;
  alwaysOn?: boolean;
  requiredCapability?: keyof RoleCapabilities;
  anyCapability?: Array<keyof RoleCapabilities>;
}

export const HMS_MODULES: HmsModuleDef[] = [
  { id: 'overview', label: 'Dashboard', group: 'Overview', description: 'Live daily overview of hospital activity.', alwaysOn: true },
  { id: 'patient_registration', label: 'Patients', group: 'Clinical', description: 'Patient registration, directory, and MRN records.', alwaysOn: true, anyCapability: ['registerPatients', 'viewClinical', 'editClinical', 'manageAppointments'] },
  { id: 'appointments', label: 'Appointments & Queue', group: 'Clinical', description: 'Scheduling, check-in, and live queue management.', anyCapability: ['manageAppointments', 'viewClinical', 'editClinical'] },
  { id: 'outpatient', label: 'Outpatient', group: 'Clinical', description: 'Consultation rooms, clinics, and follow-up care.', anyCapability: ['viewClinical', 'editClinical'] },
  { id: 'inpatient', label: 'Inpatient & Wards', group: 'Clinical', description: 'Wards, bed occupancy, admissions, and nursing care.', anyCapability: ['viewClinical', 'editClinical'] },
  { id: 'emergency', label: 'Emergency', group: 'Clinical', description: 'Triage queue, resuscitation bays, and urgent care.', anyCapability: ['viewClinical', 'editClinical'] },
  { id: 'surgery', label: 'Surgery & Theatre', group: 'Clinical', description: 'Operating theatres, schedule, and recovery beds.', anyCapability: ['viewClinical', 'editClinical'] },
  { id: 'maternity', label: 'Maternity', group: 'Clinical', description: 'Antenatal, delivery rooms, and postnatal beds.', anyCapability: ['viewClinical', 'editClinical'] },
  { id: 'telehealth', label: 'Telehealth', group: 'Clinical', description: 'Virtual consultations and remote follow-ups.', anyCapability: ['viewClinical', 'editClinical'] },
  { id: 'laboratory', label: 'Laboratory', group: 'Diagnostics', description: 'Test orders, sample tracking, and result release.', anyCapability: ['viewClinical', 'releaseResults'] },
  { id: 'imaging', label: 'Imaging & Radiology', group: 'Diagnostics', description: 'Radiology orders, modalities, and diagnostic reports.', anyCapability: ['viewClinical', 'releaseResults'] },
  { id: 'dental', label: 'Dental', group: 'Specialized', description: 'Dental chairs, procedures, and oral care.', anyCapability: ['viewClinical', 'editClinical'] },
  { id: 'ophthalmology', label: 'Ophthalmology', group: 'Specialized', description: 'Eye clinic rooms and procedure scheduling.', anyCapability: ['viewClinical', 'editClinical'] },
  { id: 'dialysis', label: 'Dialysis', group: 'Specialized', description: 'Chair scheduling and renal care sessions.', anyCapability: ['viewClinical', 'editClinical'] },
  { id: 'pharmacy', label: 'Pharmacy', group: 'Operations', description: 'Prescription dispensing and controlled register.', anyCapability: ['dispenseMedication', 'viewClinical'] },
  { id: 'inventory', label: 'Inventory & Stores', group: 'Operations', description: 'Stock levels, batches, expiry, and reorder alerts.', requiredCapability: 'manageInventory' },
  { id: 'procurement', label: 'Procurement', group: 'Operations', description: 'Supply requisitions, purchase orders, and receiving.', anyCapability: ['orderSupplies', 'approvePurchases'] },
  { id: 'billing', label: 'Billing & Cashier', group: 'Finance', description: 'Patient invoices, payments, and discount requests.', anyCapability: ['viewFinancial', 'manageFinancial', 'processPayments', 'applyDiscounts'] },
  { id: 'insurance', label: 'Insurance & Claims', group: 'Finance', description: 'Payers, eligibility checks, and claims tracking.', anyCapability: ['viewFinancial', 'manageFinancial'] },
  { id: 'reports', label: 'Reports & Analytics', group: 'Administration', description: 'Operational, clinical, and financial summaries.', requiredCapability: 'viewReports' },
  { id: 'notifications', label: 'Notifications', group: 'Administration', description: 'Hospital alerts and patient messaging channels.', anyCapability: ['manageSettings', 'manageUsers', 'viewReports'] },
  { id: 'patient_app', label: 'Patient App', group: 'Digital', description: 'Patient booking and live queue connection.', anyCapability: ['manageSettings', 'manageAppointments'] },
  { id: 'workflows', label: 'Approvals', group: 'Administration', description: 'Pending discounts, refunds, purchases, and releases.', alwaysOn: true },
  { id: 'staff_roles', label: 'Staff & Roles', group: 'Administration', description: 'Hospital staff directory, invitations, and role access.', alwaysOn: true, anyCapability: ['manageUsers', 'manageSettings'] },
  { id: 'settings', label: 'Hospital Settings', group: 'Administration', description: 'Hospital profile, branches, finance policies, and systems.', alwaysOn: true, requiredCapability: 'manageSettings' },
];

export function getEnabledServiceSet(config: OnboardingConfiguration): Set<string> {
  return new Set((config.services?.selected ?? []).map((s) => s.toLowerCase()));
}

export function isModuleEnabledByHospital(moduleId: string, config: OnboardingConfiguration): boolean {
  const def = HMS_MODULES.find((m) => m.id === moduleId);
  if (!def) return false;
  if (def.alwaysOn) return true;
  return getEnabledServiceSet(config).has(moduleId);
}

export function roleCanAccessModule(
  moduleId: string,
  role: RoleTemplate | null,
  config: OnboardingConfiguration,
): boolean {
  if (!isModuleEnabledByHospital(moduleId, config)) return false;
  if (moduleId === 'overview' || moduleId === 'workflows') return true;
  const def = HMS_MODULES.find((m) => m.id === moduleId);
  if (!def || !role) return false;
  if (role.id === 'hospital_admin') return true;
  const caps = role.capabilities ?? {};
  if (def.requiredCapability) return Boolean(caps[def.requiredCapability]);
  if (def.anyCapability && def.anyCapability.length > 0) {
    return def.anyCapability.some((key) => Boolean(caps[key]));
  }
  return true;
}

export function getVisibleModules(
  config: OnboardingConfiguration,
  role: RoleTemplate | null,
): HmsModuleDef[] {
  return HMS_MODULES.filter((m) => roleCanAccessModule(m.id, role, config));
}

export function hasCap(role: RoleTemplate | null, cap: keyof RoleCapabilities): boolean {
  if (!role) return false;
  if (role.id === 'hospital_admin') return true;
  return Boolean(role.capabilities?.[cap]);
}

export function getActiveWorkflows(
  config: OnboardingConfiguration,
): Array<{ id: string; label: string; description: string; rule: WorkflowRule }> {
  const enabled = getEnabledServiceSet(config);
  const items = config.workflows?.items ?? {};
  return WORKFLOW_DEFINITIONS.filter(
    (def) =>
      def.requiredFor.length === 0 ||
      def.requiredFor.some((req) => enabled.has(req)),
  )
    .map((def) => ({
      id: def.id,
      label: def.label,
      description: def.description,
      rule: items[def.id],
    }))
    .filter((entry): entry is { id: string; label: string; description: string; rule: WorkflowRule } =>
      Boolean(entry.rule),
    );
}

export function resolveRoleLabel(roleId: string, config: OnboardingConfiguration): string {
  if (!roleId || roleId === 'none') return 'No reviewer';
  if (roleId === 'department_head') return 'Department Head';
  if (roleId === 'auto') return 'Automatic';
  const found = (config.roles?.templates ?? []).find((r) => r.id === roleId);
  return found ? found.name : roleId.replace(/_/g, ' ');
}

export function getModuleName(moduleId: string): string {
  return (
    HMS_MODULES.find((m) => m.id === moduleId)?.label ??
    SERVICE_OPTIONS.find((s) => s.id === moduleId)?.name ??
    moduleId
  );
}

export function getTotalBeds(config: OnboardingConfiguration): number {
  const wards = config.services?.details?.inpatient?.wards ?? [];
  return wards.reduce((sum, w) => sum + (Number(w.beds) || 0), 0);
}
