import type {
  OnboardingConfiguration,
  StepValidation,
  ValidationIssue,
} from './types';
import { isEmail } from './utils';

type JsonRecord = Record<string, unknown>;

const asRecord = (value: unknown): JsonRecord =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as JsonRecord)
    : {};
const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const asText = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : '';
const asNumber = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;
const isTrue = (value: unknown): boolean => value === true;

class Collector {
  errors: Record<string, string> = {};

  add(path: string, message: string) {
    if (!this.errors[path]) this.errors[path] = message;
  }

  required(path: string, value: unknown, message: string) {
    if (!asText(value)) this.add(path, message);
  }

  email(path: string, value: unknown, message = 'Enter a valid email address.') {
    if (!isEmail(asText(value))) this.add(path, message);
  }

  nonNegative(path: string, value: unknown, message: string) {
    const number = asNumber(value);
    if (number === null || number < 0) this.add(path, message);
  }

  positive(path: string, value: unknown, message: string) {
    const number = asNumber(value);
    if (number === null || number <= 0) this.add(path, message);
  }
}

export function validateOnboardingStep(
  step: number,
  config: OnboardingConfiguration,
  userEmail: string,
): StepValidation {
  const collector = new Collector();
  const record = config as unknown as JsonRecord;

  if (step === 1) {
    const identity = asRecord(record.identity);
    const representative = asRecord(identity.representative);
    collector.required('identity.officialName', identity.officialName, 'Official registered name is required.');
    if (!['hospital', 'clinic', 'specialized_center'].includes(asText(identity.type))) {
      collector.add('identity.type', 'Select the type of institution.');
    }
    if (asText(identity.type) === 'specialized_center') {
      collector.required('identity.specializedCategory', identity.specializedCategory, 'Describe the specialized service.');
    }
    if (!['private', 'public', 'nonprofit', 'faith_based', 'other'].includes(asText(identity.ownership))) {
      collector.add('identity.ownership', 'Select the ownership type.');
    }
    collector.required('identity.region', identity.region, 'Select a region.');
    collector.required('identity.city', identity.city, 'Enter the city or locality.');
    collector.required('identity.address', identity.address, 'Enter the physical address.');
    collector.email('identity.mainEmail', identity.mainEmail, 'Enter a valid institutional email.');
    collector.required('identity.mainPhone', identity.mainPhone, 'Enter the main phone number.');
    collector.required('identity.licenseNumber', identity.licenseNumber, 'Enter the registration or license number.');
    collector.required('identity.representative.name', representative.name, 'Enter the representative name.');
    collector.required('identity.representative.title', representative.title, 'Enter the representative job title.');
    collector.email('identity.representative.email', representative.email, 'Enter a valid representative email.');
    if (
      isEmail(asText(representative.email)) &&
      asText(representative.email).toLowerCase() !== userEmail.toLowerCase()
    ) {
      collector.add(
        'identity.representative.email',
        'The representative email must match your verified account email.',
      );
    }
    collector.required('identity.representative.phone', representative.phone, 'Enter the representative phone number.');
    if (!isTrue(identity.authorityConfirmed)) {
      collector.add('identity.authorityConfirmed', 'Confirm your authority to configure this institution.');
    }
  }

  if (step === 2) {
    const organization = asRecord(record.organization);
    const model = asText(organization.model);
    if (!['single', 'multi'].includes(model)) {
      collector.add('organization.model', 'Choose a single location or multi-branch model.');
    }
    const branches = asArray(organization.branches).map(asRecord);
    if (branches.length === 0) collector.add('organization.branches', 'Add at least one location.');
    if (model === 'single' && branches.length > 1) {
      collector.add('organization.branches', 'A single-location institution cannot have multiple branches.');
    }
    if (model === 'multi' && branches.length < 2) {
      collector.add('organization.branches', 'Add at least two branches for a multi-branch institution.');
    }
    const codes = new Set<string>();
    branches.forEach((branch, index) => {
      collector.required(`organization.branches.${index}.name`, branch.name, 'Branch name is required.');
      collector.required(`organization.branches.${index}.code`, branch.code, 'Branch code is required.');
      const code = asText(branch.code).toLowerCase();
      if (code && codes.has(code)) collector.add(`organization.branches.${index}.code`, 'Branch codes must be unique.');
      if (code) codes.add(code);
      collector.required(`organization.branches.${index}.address`, branch.address, 'Branch address is required.');
      collector.required(`organization.branches.${index}.city`, branch.city, 'Branch city is required.');
    });
    const departments = asArray(organization.departments).map(asRecord);
    const departmentIds = new Set(departments.map((department) => asText(department.id)));
    departments.forEach((department, index) => {
      collector.required(`organization.departments.${index}.name`, department.name, 'Department name is required.');
      const parentId = asText(department.parentId);
      if (parentId && !departmentIds.has(parentId)) {
        collector.add(`organization.departments.${index}.parentId`, 'Parent department does not exist.');
      }
    });
    if (model === 'multi') {
      const centralization = asRecord(organization.centralization);
      for (const key of ['finance', 'procurement', 'inventory', 'staffingReporting']) {
        if (!['centralized', 'branch'].includes(asText(centralization[key]))) {
          collector.add(`organization.centralization.${key}`, 'Choose an oversight model.');
        }
      }
      if (!isTrue(organization.oversightAcknowledged)) {
        collector.add('organization.oversightAcknowledged', 'Confirm the organization-level oversight model.');
      }
    }
  }

  if (step === 3) {
    const capacity = asRecord(record.capacity);
    if (!['small', 'medium', 'large'].includes(asText(capacity.size))) {
      collector.add('capacity.size', 'Select the institution size.');
    }
    for (const field of ['totalStaff', 'expectedAccounts', 'concurrentUsers', 'first3Months', 'withinYear']) {
      collector.nonNegative(`capacity.${field}`, capacity[field], 'Enter a non-negative number.');
    }
    collector.positive('capacity.expectedAccounts', capacity.expectedAccounts, 'Expected ERP accounts must be greater than zero.');
    const categories = asRecord(capacity.categories);
    let total = 0;
    Object.entries(categories).forEach(([key, raw]) => {
      const category = asRecord(raw);
      collector.nonNegative(`capacity.categories.${key}`, category.count, 'Enter a non-negative number.');
      if (!isTrue(category.notApplicable)) {
        total += Math.floor(asNumber(category.count) ?? 0);
      }
    });
    const expected = Math.floor(asNumber(capacity.expectedAccounts) ?? 0);
    if (total !== expected && !asText(capacity.reconciliationNote)) {
      collector.add(
        'capacity.reconciliationNote',
        `Category totals (${total}) must equal expected accounts (${expected}) or include an explanation.`,
      );
    }
    if (!isTrue(capacity.countsConfirmed)) {
      collector.add('capacity.countsConfirmed', 'Confirm the branch and department counts.');
    }
  }

  if (step === 4) {
    const services = asRecord(record.services);
    const selected = asArray(services.selected).map(asText);
    if (selected.length === 0) collector.add('services.selected', 'Select at least one service.');
    const details = asRecord(services.details);
    if (selected.includes('inpatient')) {
      const wards = asArray(asRecord(details.inpatient).wards).map(asRecord);
      if (wards.length === 0) collector.add('services.details.inpatient.wards', 'Add at least one ward.');
      wards.forEach((ward, index) => {
        collector.required(`services.details.inpatient.wards.${index}.name`, ward.name, 'Ward name is required.');
        collector.positive(`services.details.inpatient.wards.${index}.beds`, ward.beds, 'Bed count must be greater than zero.');
      });
    }
    if (selected.includes('laboratory') && asArray(asRecord(details.laboratory).sections).length === 0) {
      collector.add('services.details.laboratory.sections', 'Select at least one laboratory section.');
    }
    if (selected.includes('imaging') && asArray(asRecord(details.imaging).modalities).length === 0) {
      collector.add('services.details.imaging.modalities', 'Select at least one imaging modality.');
    }
    if (selected.includes('pharmacy') && asArray(asRecord(details.pharmacy).locations).length === 0) {
      collector.add('services.details.pharmacy.locations', 'Add at least one pharmacy location.');
    }
    if (selected.includes('insurance') && asArray(asRecord(details.insurance).payers).length === 0) {
      collector.add('services.details.insurance.payers', 'Add at least one payer arrangement.');
    }
    if (selected.includes('procurement') && !asText(asRecord(details.procurement).storeStructure)) {
      collector.add('services.details.procurement.storeStructure', 'Describe the store structure.');
    }
    if (
      selected.includes('appointments') &&
      isTrue(asRecord(details.appointments).selfBooking) &&
      asArray(asRecord(details.appointments).bookableDepartments).length === 0
    ) {
      collector.add('services.details.appointments.bookableDepartments', 'Select at least one bookable department.');
    }
    if (selected.includes('notifications') && asArray(asRecord(details.notifications).events).length === 0) {
      collector.add('services.details.notifications.events', 'Select at least one notification event.');
    }
  }

  if (step === 5) {
    const workforce = asRecord(record.workforce);
    const positions = asArray(workforce.positions).map(asRecord);
    if (positions.length === 0) collector.add('workforce.positions', 'Add at least one position.');
    positions.forEach((position, index) => {
      collector.required(`workforce.positions.${index}.name`, position.name, 'Position name is required.');
      collector.required(`workforce.positions.${index}.department`, position.department, 'Department is required.');
      collector.required(`workforce.positions.${index}.branchScope`, position.branchScope, 'Branch scope is required.');
      collector.positive(`workforce.positions.${index}.expectedUsers`, position.expectedUsers, 'Expected users must be greater than zero.');
    });
    const admin = asRecord(workforce.initialAdmin);
    collector.required('workforce.initialAdmin.name', admin.name, 'Initial administrator name is required.');
    collector.required('workforce.initialAdmin.title', admin.title, 'Initial administrator title is required.');
    collector.email('workforce.initialAdmin.email', admin.email, 'Enter a valid email address.');
    if (isEmail(asText(admin.email)) && asText(admin.email).toLowerCase() !== userEmail.toLowerCase()) {
      collector.add(
        'workforce.initialAdmin.email',
        'The initial administrator must be your verified account.',
      );
    }
  }

  if (step === 6) {
    const roles = asRecord(record.roles);
    const templates = asArray(roles.templates).map(asRecord);
    if (templates.length === 0) collector.add('roles.templates', 'Select at least one role.');
    let hasUserManager = false;
    let needsJustification = false;
    templates.forEach((template, index) => {
      collector.required(`roles.templates.${index}.name`, template.name, 'Role name is required.');
      if (!['branch', 'department', 'organization'].includes(asText(template.scope))) {
        collector.add(`roles.templates.${index}.scope`, 'Select a role scope.');
      }
      const capabilities = asRecord(template.capabilities);
      if (isTrue(capabilities.manageUsers)) hasUserManager = true;
      if (isTrue(capabilities.manageUsers) && isTrue(capabilities.viewClinical) && !isTrue(template.clinicalAccessJustified)) {
        needsJustification = true;
      }
    });
    if (!hasUserManager) collector.add('roles.templates', 'At least one role must manage users.');
    if (needsJustification) {
      collector.add('roles.templates', 'Justify clinical access for any role that manages users.');
    }
    const policy = asRecord(roles.policy);
    for (const field of ['inviteAndDeactivate', 'assignRoles', 'changeSecurity']) {
      collector.required(`roles.policy.${field}`, policy[field], 'Choose the responsible role.');
    }
    for (const field of ['viewClinical', 'viewFinancial', 'orgReports', 'approvePurchases', 'discountsRefunds', 'releaseResults']) {
      if (asArray(policy[field]).length === 0) {
        collector.add(`roles.policy.${field}`, 'Assign at least one responsible role.');
      }
    }
    if (templates.some((template) => isTrue(template.requiresReview)) && !isTrue(roles.customRoleReviewAcknowledged)) {
      collector.add('roles.customRoleReviewAcknowledged', 'Acknowledge the security review for custom roles.');
    }
    if (!isTrue(roles.noSelfGrantAcknowledged)) {
      collector.add('roles.noSelfGrantAcknowledged', 'Confirm users cannot grant themselves privileges.');
    }
  }

  if (step === 7) {
    const services = asRecord(record.services);
    const selected = asArray(services.selected).map(asText);
    const workflows = asRecord(asRecord(record.workflows).items);
    const required = new Set(['patientRegistration', 'billing']);
    if (selected.includes('inpatient')) required.add('admissions');
    if (selected.includes('laboratory')) required.add('laboratoryOrders');
    if (selected.includes('imaging')) required.add('imagingOrders');
    if (selected.includes('pharmacy')) required.add('pharmacyDispensing');
    if (selected.includes('procurement')) required.add('purchasing');
    if (selected.includes('billing')) required.add('discountsRefunds');
    required.forEach((id) => {
      const rule = asRecord(workflows[id]);
      collector.required(`workflows.items.${id}.template`, rule.template, 'Select a workflow template.');
      collector.required(`workflows.items.${id}.initiator`, rule.initiator, 'Choose an initiating role.');
      collector.required(`workflows.items.${id}.approver`, rule.approver, 'Choose a final approver.');
      collector.nonNegative(`workflows.items.${id}.approvalLimit`, rule.approvalLimit, 'Approval limit must be non-negative.');
      if (isTrue(rule.separationOfDuties) && asText(rule.initiator) === asText(rule.approver)) {
        collector.add(`workflows.items.${id}.approver`, 'Initiator and approver must be different.');
      }
    });
  }

  if (step === 8) {
    const finance = asRecord(record.finance);
    if (asText(finance.currency) !== 'ETB') collector.add('finance.currency', 'ETB is the operating currency.');
    if (isTrue(finance.taxEnabled)) {
      const rate = asNumber(finance.taxRate);
      if (rate === null || rate < 0 || rate > 100) collector.add('finance.taxRate', 'Tax rate must be between 0 and 100.');
    }
    if (asArray(finance.paymentMethods).length === 0) collector.add('finance.paymentMethods', 'Select at least one payment method.');
    collector.required('finance.pricingResponsibility', finance.pricingResponsibility, 'Describe who owns pricing.');
    collector.required('finance.invoiceApproval', finance.invoiceApproval, 'Select an invoice approval policy.');
    collector.required('finance.discountRefundPolicy', finance.discountRefundPolicy, 'Describe your discount and refund policy.');
    collector.nonNegative('finance.budgetLimit', finance.budgetLimit, 'Budget limit must be non-negative.');
    collector.required('finance.reportingScope', finance.reportingScope, 'Select a reporting scope.');
  }

  if (step === 9) {
    const integrations = asRecord(record.integrations);
    const migration = asRecord(integrations.migration);
    if (isTrue(integrations.migrationRequired)) {
      collector.required('integrations.migration.sourceSystem', migration.sourceSystem, 'Source system is required.');
      if (asArray(migration.dataCategories).length === 0) collector.add('integrations.migration.dataCategories', 'Select at least one data category.');
      if (asArray(migration.formats).length === 0) collector.add('integrations.migration.formats', 'Select at least one format.');
      collector.required('integrations.migration.contact', migration.contact, 'Migration contact is required.');
      collector.required('integrations.migration.validationOwner', migration.validationOwner, 'Validation owner is required.');
      if (!isTrue(migration.authorizationConfirmed)) collector.add('integrations.migration.authorizationConfirmed', 'Confirm migration authorization.');
    }
    collector.email('integrations.alertsEmail', integrations.alertsEmail, 'Enter a valid technical alerts email.');
  }

  if (step === 10) {
    const confirmations = asRecord(record.confirmations);
    for (const field of ['accuracy', 'authority', 'initialAdminAuthorized', 'accessUnderstood', 'termsAccepted', 'dataProcessingAccepted']) {
      if (!isTrue(confirmations[field])) {
        collector.add(`confirmations.${field}`, 'This confirmation is required before submission.');
      }
    }
  }

  const issues: ValidationIssue[] = Object.entries(collector.errors).map(([path, message]) => ({
    step,
    path,
    message,
  }));

  return {
    valid: issues.length === 0,
    errors: collector.errors,
    issues,
  };
}

export function validateEntireConfiguration(
  config: OnboardingConfiguration,
  userEmail: string,
): ValidationIssue[] {
  return Array.from({ length: 10 }, (_, index) =>
    validateOnboardingStep(index + 1, config, userEmail).issues,
  ).flat();
}

export function issuesByStep(issues: ValidationIssue[]): Record<number, ValidationIssue[]> {
  return issues.reduce<Record<number, ValidationIssue[]>>((grouped, issue) => {
    grouped[issue.step] = [...(grouped[issue.step] ?? []), issue];
    return grouped;
  }, {});
}
