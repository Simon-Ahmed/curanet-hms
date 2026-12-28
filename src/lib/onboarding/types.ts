export type OnboardingStep =
  | 'identity'
  | 'organization'
  | 'capacity'
  | 'services'
  | 'workforce'
  | 'roles'
  | 'workflows'
  | 'finance'
  | 'integrations'
  | 'review';

export type OnboardingStatus =
  | 'not_started'
  | 'invitation_pending'
  | 'invitation_sent'
  | 'onboarding_in_progress'
  | 'configuration_submitted'
  | 'changes_requested'
  | 'ready_for_activation'
  | 'active'
  | 'rejected';

export type InstitutionType = 'hospital' | 'clinic' | 'specialized_center';
export type OwnershipType = 'public' | 'private' | 'nonprofit' | 'faith_based' | 'other';
export type BranchModel = 'single' | 'multi';
export type RoleScope = 'branch' | 'department' | 'organization';

export interface Representative {
  name: string;
  title: string;
  email: string;
  phone: string;
}

export interface IdentitySection {
  officialName: string;
  type: InstitutionType | '';
  specializedCategory: string;
  ownership: OwnershipType | '';
  country: string;
  region: string;
  city: string;
  address: string;
  website: string;
  mainEmail: string;
  mainPhone: string;
  licenseNumber: string;
  licenseExpiryYear: string;
  about: string;
  representative: Representative;
  authorityConfirmed: boolean;
}

export interface Branch {
  id: string;
  name: string;
  code: string;
  address: string;
  city: string;
  region: string;
  phone: string;
  email: string;
  isPrimary: boolean;
}

export interface Department {
  id: string;
  name: string;
  type: string;
  parentId: string;
  branchIds: string[];
}

export interface OrganizationSection {
  model: BranchModel | '';
  branches: Branch[];
  departments: Department[];
  centralization: {
    finance: 'centralized' | 'branch' | '';
    procurement: 'centralized' | 'branch' | '';
    inventory: 'centralized' | 'branch' | '';
    staffingReporting: 'centralized' | 'branch' | '';
  };
  crossBranchAccess: boolean;
  oversightAcknowledged: boolean;
}

export interface CapacityCategory {
  count: number;
  notApplicable: boolean;
}

export interface CapacitySection {
  size: 'small' | 'medium' | 'large' | '';
  totalStaff: number;
  expectedAccounts: number;
  concurrentUsers: number;
  first3Months: number;
  withinYear: number;
  categories: Record<string, CapacityCategory>;
  reconciliationNote: string;
  countsConfirmed: boolean;
}

export interface ServiceDetails {
  outpatient: { consultationRooms: number; specialties: string[] };
  inpatient: { wards: { id: string; name: string; beds: number; department: string }[] };
  emergency: { hours: string; triage: boolean; resuscitationBays: number };
  laboratory: { sections: string[]; sampleCollectionPoints: number; externalReferenceLab: boolean };
  imaging: { modalities: string[]; radiologists: number };
  pharmacy: { locations: string[]; afterHours: boolean; controlledRegister: boolean };
  inventory: { trackBatches: boolean; trackExpiry: boolean; storeCount: number };
  procurement: { storeStructure: string; centralStores: number; branchStores: number };
  billing: { cashPoints: number; corporateBilling: boolean; advancePayments: boolean };
  insurance: { payers: string[]; claimsWorkflow: string };
  appointments: { selfBooking: boolean; bookableDepartments: string[] };
  notifications: { events: string[]; channels: string[] };
  maternity: { deliveryRooms: number; antenatalBeds: number };
  surgery: { theatres: number; recoveryBeds: number };
  dialysis: { chairs: number; sessionsPerWeek: number };
  dental: { chairs: number; specialists: number };
  ophthalmology: { consultationRooms: number; procedureRooms: number };
  telehealth: { enabled: boolean; providers: number };
}

export interface ServicesSection {
  selected: string[];
  details: ServiceDetails;
}

export interface Position {
  id: string;
  name: string;
  department: string;
  branchScope: string;
  expectedUsers: number;
  management: boolean;
  approvalAuthority: boolean;
  elevatedAccess: boolean;
}

export interface WorkforceSection {
  positions: Position[];
  initialAdmin: { name: string; title: string; email: string; phone: string };
  backupAdmin: { name: string; email: string };
  temporaryExternal: boolean;
  supportNeeded: boolean;
  supportNotes: string;
}

export interface RoleCapabilities {
  manageUsers: boolean;
  manageSettings: boolean;
  manageFinancial: boolean;
  viewClinical: boolean;
  editClinical: boolean;
  viewFinancial: boolean;
  manageInventory: boolean;
  dispenseMedication: boolean;
  orderSupplies: boolean;
  approvePurchases: boolean;
  viewReports: boolean;
  exportData: boolean;
  releaseResults: boolean;
  manageAppointments: boolean;
  registerPatients: boolean;
  processPayments: boolean;
  applyDiscounts: boolean;
  [key: string]: boolean;
}

export interface ModulePermissionSet {
  view: boolean;
  create: boolean;
  edit: boolean;
  approve: boolean;
  export: boolean;
}

export interface RoleTemplate {
  id: string;
  name: string;
  description: string;
  scope: RoleScope;
  capabilities: RoleCapabilities;
  assignedModules?: string[];
  modulePermissions?: Record<string, ModulePermissionSet>;
  sensitivity: string[];
  requiresReview: boolean;
  clinicalAccessJustified: boolean;
}

export interface RolePolicy {
  inviteAndDeactivate: string;
  assignRoles: string;
  viewClinical: string[];
  viewFinancial: string[];
  orgReports: string[];
  approvePurchases: string[];
  discountsRefunds: string[];
  releaseResults: string[];
  changeSecurity: string;
  multiPersonApproval: boolean;
  temporaryExternalAllowed: boolean;
}

export interface RolesSection {
  templates: RoleTemplate[];
  policy: RolePolicy;
  customRoleReviewAcknowledged: boolean;
  noSelfGrantAcknowledged: boolean;
}

export interface WorkflowRule {
  template: string;
  initiator: string;
  reviewer: string;
  approver: string;
  approvalLimit: number;
  secondApprover: boolean;
  separationOfDuties: boolean;
  escalation: string;
  auditRequired: boolean;
}

export interface WorkflowsSection {
  items: Record<string, WorkflowRule>;
}

export interface FinanceSection {
  currency: 'ETB';
  taxEnabled: boolean;
  taxRate: number;
  paymentMethods: string[];
  pricingResponsibility: string;
  invoiceApproval: string;
  discountRefundPolicy: string;
  branchPricing: boolean;
  budgetLimit: number;
  reportingScope: string;
  accountingSystem: string;
}

export interface MigrationPlan {
  sourceSystem: string;
  dataCategories: string[];
  formats: string[];
  recordsEstimate: string;
  contact: string;
  timeframe: string;
  validationOwner: string;
  authorizationConfirmed: boolean;
  notes: string;
}

export interface IntegrationRequest {
  id: string;
  system: string;
  function: string;
  status: string;
  owner: string;
}

export interface IntegrationsSection {
  migrationRequired: boolean;
  migration: MigrationPlan;
  existingSystems: string[];
  alertsEmail: string;
  patientAppRequired: boolean;
  integrationRequests: IntegrationRequest[];
  credentialProcessAcknowledged: boolean;
}

export interface ConfirmationsSection {
  accuracy: boolean;
  authority: boolean;
  initialAdminAuthorized: boolean;
  accessUnderstood: boolean;
  termsAccepted: boolean;
  dataProcessingAccepted: boolean;
}

export interface OnboardingConfiguration {
  identity: IdentitySection;
  organization: OrganizationSection;
  capacity: CapacitySection;
  services: ServicesSection;
  workforce: WorkforceSection;
  roles: RolesSection;
  workflows: WorkflowsSection;
  finance: FinanceSection;
  integrations: IntegrationsSection;
  confirmations: ConfirmationsSection;
  meta: {
    locale: 'en';
    lastVisitedStep: number;
    startedAt: string;
    updatedAt: string;
  };
}

export interface OnboardingSession {
  id: string;
  hospital_id: string;
  application_id: string | null;
  invitation_id: string | null;
  status:
    | 'in_progress'
    | 'configuration_submitted'
    | 'changes_requested'
    | 'approved'
    | 'ready_for_activation'
    | 'active'
    | 'rejected';
  current_step: number;
  completed_steps: string[];
  draft: Partial<OnboardingConfiguration>;
  last_saved_at: string | null;
  submitted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface OnboardingHospital {
  id: string;
  application_id: string | null;
  hospital_name: string;
  public_name: string | null;
  hospital_type: string;
  ownership_type: string | null;
  region: string;
  city: string;
  address: string | null;
  hospital_email: string;
  hospital_phone: string;
  contact_person: string;
  contact_email: string | null;
  plan: string;
  status: string;
  onboarding_status: OnboardingStatus;
  onboarding_eligible: boolean;
  configuration_version_id: string | null;
  activated_at: string | null;
  created_at: string;
}

export interface OnboardingVersion {
  id: string;
  hospital_id: string;
  onboarding_id: string;
  version_number: number;
  configuration: OnboardingConfiguration;
  summary: Record<string, unknown>;
  status: 'submitted' | 'changes_requested' | 'approved' | 'rejected' | 'superseded';
  submitted_by: string;
  submitted_at: string;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_notes: string | null;
}

export interface OnboardingInvitation {
  id: string;
  hospital_id: string;
  email: string;
  status: 'active' | 'redeemed' | 'revoked' | 'expired';
  delivery_status: 'pending' | 'sent' | 'failed' | 'not_configured';
  delivery_error: string | null;
  expires_at: string;
  created_at: string;
}

export interface ValidationIssue {
  step: number;
  path: string;
  message: string;
}

export interface StepValidation {
  valid: boolean;
  errors: Record<string, string>;
  issues: ValidationIssue[];
}
