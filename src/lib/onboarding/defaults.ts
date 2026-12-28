import type {
  CapacityCategory,
  OnboardingConfiguration,
  RoleCapabilities,
  RoleTemplate,
  WorkflowRule,
} from './types';

export function createId(prefix = 'id'): string {
  return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
}

const category = (count = 0): CapacityCategory => ({
  count,
  notApplicable: false,
});

export function capabilitySet(
  values: Partial<RoleCapabilities> = {},
): RoleCapabilities {
  return {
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
    ...values,
  };
}

function role(
  id: string,
  name: string,
  description: string,
  scope: RoleTemplate['scope'],
  capabilities: Partial<RoleCapabilities>,
  sensitivity: string[] = [],
): RoleTemplate {
  return {
    id,
    name,
    description,
    scope,
    capabilities: capabilitySet(capabilities),
    sensitivity,
    requiresReview: false,
    clinicalAccessJustified: false,
  };
}

const defaultRoles: RoleTemplate[] = [
  role(
    'hospital_admin',
    'Hospital Administrator',
    'Institution-wide oversight, configuration and user administration.',
    'organization',
    {
      manageUsers: true,
      manageSettings: true,
      manageFinancial: true,
      viewFinancial: true,
      viewReports: true,
      exportData: true,
      approvePurchases: true,
      manageAppointments: true,
      registerPatients: true,
      processPayments: true,
      applyDiscounts: true,
    },
    ['high'],
  ),
  role(
    'doctor',
    'Physician',
    'Clinical documentation, orders and results within assigned scope.',
    'department',
    {
      viewClinical: true,
      editClinical: true,
      viewReports: true,
      releaseResults: true,
      manageAppointments: true,
    },
    ['clinical'],
  ),
  role(
    'nurse',
    'Nurse',
    'Patient care documentation, observations and ward workflows.',
    'department',
    {
      viewClinical: true,
      editClinical: true,
      manageAppointments: true,
    },
    ['clinical'],
  ),
  role(
    'receptionist',
    'Receptionist',
    'Registration, scheduling and front-desk patient flow.',
    'branch',
    {
      registerPatients: true,
      manageAppointments: true,
      viewClinical: false,
    },
  ),
  role(
    'finance_officer',
    'Finance Officer',
    'Billing, payments, refunds and financial reporting.',
    'branch',
    {
      viewFinancial: true,
      manageFinancial: true,
      processPayments: true,
      applyDiscounts: true,
      viewReports: true,
      exportData: true,
    },
    ['financial'],
  ),
  role(
    'pharmacist',
    'Pharmacist',
    'Dispensing, stock oversight and medication records.',
    'department',
    {
      viewClinical: true,
      dispenseMedication: true,
      manageInventory: true,
      orderSupplies: true,
      exportData: true,
    },
    ['clinical', 'inventory'],
  ),
  role(
    'lab_technologist',
    'Laboratory Technologist',
    'Sample processing, result entry and release.',
    'department',
    {
      viewClinical: true,
      editClinical: true,
      releaseResults: true,
      manageInventory: true,
      exportData: true,
    },
    ['clinical'],
  ),
  role(
    'inventory_officer',
    'Inventory Officer',
    'Stores, stock control, requisitions and supply orders.',
    'branch',
    {
      manageInventory: true,
      orderSupplies: true,
      viewReports: true,
      exportData: true,
    },
    ['inventory'],
  ),
];

function workflow(
  initiator: string,
  approver: string,
  options: Partial<WorkflowRule> = {},
): WorkflowRule {
  return {
    template: 'standard',
    initiator,
    reviewer: 'department_head',
    approver,
    approvalLimit: 0,
    secondApprover: false,
    separationOfDuties: true,
    escalation: '24h',
    auditRequired: true,
    ...options,
  };
}

export function createDefaultConfiguration(params?: {
  repName?: string;
  repEmail?: string;
  hospitalName?: string;
  city?: string;
  region?: string;
  address?: string;
  phone?: string;
  email?: string;
  licenseNumber?: string;
}): OnboardingConfiguration {
  return {
    identity: {
      officialName: params?.hospitalName ?? '',
      type: '',
      specializedCategory: '',
      ownership: '',
      country: 'Ethiopia',
      region: params?.region ?? '',
      city: params?.city ?? '',
      address: params?.address ?? '',
      website: '',
      mainEmail: params?.email ?? '',
      mainPhone: params?.phone ?? '',
      licenseNumber: params?.licenseNumber ?? '',
      licenseExpiryYear: '',
      about: '',
      representative: {
        name: params?.repName ?? '',
        title: '',
        email: params?.repEmail ?? '',
        phone: '',
      },
      authorityConfirmed: false,
    },
    organization: {
      model: 'single',
      branches: [
        {
          id: 'main',
          name: 'Main Campus',
          code: 'MAIN',
          address: params?.address ?? '',
          city: params?.city ?? '',
          region: params?.region ?? '',
          phone: params?.phone ?? '',
          email: params?.email ?? '',
          isPrimary: true,
        },
      ],
      departments: [
        { id: 'admin', name: 'Administration', type: 'support', parentId: '', branchIds: [] },
        { id: 'clinical', name: 'Clinical Services', type: 'clinical', parentId: '', branchIds: [] },
        { id: 'nursing', name: 'Nursing', type: 'clinical', parentId: 'clinical', branchIds: [] },
        { id: 'finance', name: 'Finance', type: 'support', parentId: 'admin', branchIds: [] },
        { id: 'pharmacy', name: 'Pharmacy', type: 'clinical', parentId: 'clinical', branchIds: [] },
        { id: 'laboratory', name: 'Laboratory', type: 'clinical', parentId: 'clinical', branchIds: [] },
      ],
      centralization: {
        finance: 'centralized',
        procurement: 'centralized',
        inventory: 'centralized',
        staffingReporting: 'centralized',
      },
      crossBranchAccess: true,
      oversightAcknowledged: false,
    },
    capacity: {
      size: '',
      totalStaff: 0,
      expectedAccounts: 0,
      concurrentUsers: 0,
      first3Months: 0,
      withinYear: 0,
      categories: {
        clinical: category(),
        nursing: category(),
        administrative: category(),
        finance: category(),
        laboratory: category(),
        pharmacy: category(),
        inventory: category(),
        management: category(),
      },
      reconciliationNote: '',
      countsConfirmed: false,
    },
    services: {
      selected: ['patient_registration', 'outpatient', 'billing'],
      details: {
        outpatient: { consultationRooms: 0, specialties: [] },
        inpatient: {
          wards: [{ id: 'general', name: 'General Ward', beds: 0, department: 'nursing' }],
        },
        emergency: { hours: '24/7', triage: true, resuscitationBays: 0 },
        laboratory: { sections: [], sampleCollectionPoints: 0, externalReferenceLab: false },
        imaging: { modalities: [], radiologists: 0 },
        pharmacy: { locations: ['main'], afterHours: false, controlledRegister: true },
        inventory: { trackBatches: true, trackExpiry: true, storeCount: 1 },
        procurement: { storeStructure: '', centralStores: 1, branchStores: 0 },
        billing: { cashPoints: 1, corporateBilling: false, advancePayments: false },
        insurance: { payers: [], claimsWorkflow: '' },
        appointments: { selfBooking: false, bookableDepartments: [] },
        notifications: { events: [], channels: ['in_app'] },
        maternity: { deliveryRooms: 0, antenatalBeds: 0 },
        surgery: { theatres: 0, recoveryBeds: 0 },
        dialysis: { chairs: 0, sessionsPerWeek: 0 },
        dental: { chairs: 0, specialists: 0 },
        ophthalmology: { consultationRooms: 0, procedureRooms: 0 },
        telehealth: { enabled: false, providers: 0 },
      },
    },
    workforce: {
      positions: [
        {
          id: 'hospital_administrator',
          name: 'Hospital Administrator',
          department: 'admin',
          branchScope: 'all',
          expectedUsers: 1,
          management: true,
          approvalAuthority: true,
          elevatedAccess: true,
        },
        {
          id: 'physician',
          name: 'Physician',
          department: 'clinical',
          branchScope: 'all',
          expectedUsers: 5,
          management: false,
          approvalAuthority: false,
          elevatedAccess: true,
        },
        {
          id: 'nurse',
          name: 'Nurse',
          department: 'nursing',
          branchScope: 'all',
          expectedUsers: 10,
          management: false,
          approvalAuthority: false,
          elevatedAccess: false,
        },
        {
          id: 'finance_officer',
          name: 'Finance Officer',
          department: 'finance',
          branchScope: 'all',
          expectedUsers: 2,
          management: false,
          approvalAuthority: true,
          elevatedAccess: true,
        },
      ],
      initialAdmin: {
        name: params?.repName ?? '',
        title: '',
        email: params?.repEmail ?? '',
        phone: '',
      },
      backupAdmin: { name: '', email: '' },
      temporaryExternal: false,
      supportNeeded: true,
      supportNotes: '',
    },
    roles: {
      templates: defaultRoles,
      policy: {
        inviteAndDeactivate: 'hospital_admin',
        assignRoles: 'hospital_admin',
        viewClinical: ['doctor', 'nurse', 'pharmacist', 'lab_technologist'],
        viewFinancial: ['finance_officer', 'hospital_admin'],
        orgReports: ['hospital_admin', 'finance_officer'],
        approvePurchases: ['hospital_admin'],
        discountsRefunds: ['finance_officer', 'hospital_admin'],
        releaseResults: ['doctor', 'lab_technologist'],
        changeSecurity: 'hospital_admin',
        multiPersonApproval: true,
        temporaryExternalAllowed: false,
      },
      customRoleReviewAcknowledged: false,
      noSelfGrantAcknowledged: false,
    },
    workflows: {
      items: {
        patientRegistration: workflow('receptionist', 'hospital_admin', {
          approvalLimit: 0,
          separationOfDuties: false,
        }),
        admissions: workflow('nurse', 'doctor', { separationOfDuties: false }),
        laboratoryOrders: workflow('doctor', 'lab_technologist', { separationOfDuties: false }),
        imagingOrders: workflow('doctor', 'hospital_admin', { separationOfDuties: false }),
        pharmacyDispensing: workflow('doctor', 'pharmacist', { separationOfDuties: false }),
        billing: workflow('receptionist', 'finance_officer', { separationOfDuties: false }),
        purchasing: workflow('inventory_officer', 'hospital_admin', { approvalLimit: 50000 }),
        discountsRefunds: workflow('finance_officer', 'hospital_admin', { approvalLimit: 5000 }),
      },
    },
    finance: {
      currency: 'ETB',
      taxEnabled: true,
      taxRate: 15,
      paymentMethods: ['cash'],
      pricingResponsibility: '',
      invoiceApproval: 'manager_approval',
      discountRefundPolicy: '',
      branchPricing: false,
      budgetLimit: 0,
      reportingScope: 'organization',
      accountingSystem: 'none',
    },
    integrations: {
      migrationRequired: false,
      migration: {
        sourceSystem: '',
        dataCategories: [],
        formats: [],
        recordsEstimate: '',
        contact: '',
        timeframe: '',
        validationOwner: '',
        authorizationConfirmed: false,
        notes: '',
      },
      existingSystems: [],
      alertsEmail: params?.email ?? '',
      patientAppRequired: false,
      integrationRequests: [],
      credentialProcessAcknowledged: false,
    },
    confirmations: {
      accuracy: false,
      authority: false,
      initialAdminAuthorized: false,
      accessUnderstood: false,
      termsAccepted: false,
      dataProcessingAccepted: false,
    },
    meta: {
      locale: 'en',
      lastVisitedStep: 1,
      startedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  };
}

export function mergeConfiguration(
  draft: Partial<OnboardingConfiguration> | null | undefined,
  fallback: OnboardingConfiguration,
): OnboardingConfiguration {
  if (!draft || typeof draft !== 'object') return fallback;

  const merge = <T>(base: T, patch: unknown): T => {
    if (Array.isArray(base)) {
      return (Array.isArray(patch) ? patch : base) as T;
    }
    if (base && typeof base === 'object' && patch && typeof patch === 'object' && !Array.isArray(patch)) {
      const result: Record<string, unknown> = { ...(base as Record<string, unknown>) };
      for (const [key, value] of Object.entries(patch as Record<string, unknown>)) {
        result[key] = merge(result[key], value);
      }
      return result as T;
    }
    return (patch === undefined ? base : patch) as T;
  };

  return merge(fallback, draft);
}
