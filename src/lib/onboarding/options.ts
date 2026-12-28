export const INSTITUTION_TYPES = [
  { value: 'hospital', label: 'Hospital', description: 'Inpatient and outpatient care across specialties.' },
  { value: 'clinic', label: 'Clinic', description: 'Ambulatory consultations, diagnostics and treatment.' },
  { value: 'specialized_center', label: 'Specialized center', description: 'Focused care such as dental, eye, dialysis or maternity.' },
] as const;

export const OWNERSHIP_TYPES = [
  { value: 'private', label: 'Private' },
  { value: 'public', label: 'Public / government' },
  { value: 'nonprofit', label: 'Non-profit / NGO' },
  { value: 'faith_based', label: 'Faith-based' },
  { value: 'other', label: 'Other' },
] as const;

export const REGIONS = [
  'Addis Ababa',
  'Afar',
  'Amhara',
  'Benishangul-Gumuz',
  'Central Ethiopia',
  'Dire Dawa',
  'Gambella',
  'Harari',
  'Oromia',
  'Sidama',
  'Somali',
  'South Ethiopia',
  'South West Ethiopia',
  'Tigray',
];

export const DEPARTMENT_TYPES = [
  { value: 'clinical', label: 'Clinical' },
  { value: 'diagnostic', label: 'Diagnostic' },
  { value: 'support', label: 'Support' },
  { value: 'administrative', label: 'Administrative' },
];

export const SERVICE_OPTIONS = [
  { id: 'patient_registration', name: 'Patient registration', description: 'Registration, identity and medical record numbers.', category: 'Core', followUp: false },
  { id: 'appointments', name: 'Appointments', description: 'Scheduling, queues and reminders.', category: 'Core', followUp: true },
  { id: 'outpatient', name: 'Outpatient care', description: 'Consultations, clinics and follow-up.', category: 'Clinical', followUp: true },
  { id: 'inpatient', name: 'Inpatient care', description: 'Admissions, wards, transfers and discharge.', category: 'Clinical', followUp: true },
  { id: 'emergency', name: 'Emergency', description: 'Triage, resuscitation and emergency admissions.', category: 'Clinical', followUp: true },
  { id: 'surgery', name: 'Surgery', description: 'Theatres, procedures and recovery.', category: 'Clinical', followUp: true },
  { id: 'maternity', name: 'Maternity', description: 'Antenatal, delivery and postnatal care.', category: 'Clinical', followUp: true },
  { id: 'laboratory', name: 'Laboratory', description: 'Orders, samples, results and reference labs.', category: 'Diagnostics', followUp: true },
  { id: 'imaging', name: 'Imaging', description: 'Radiology orders, modalities and reports.', category: 'Diagnostics', followUp: true },
  { id: 'dental', name: 'Dental', description: 'Dental chairs, procedures and records.', category: 'Specialized', followUp: true },
  { id: 'ophthalmology', name: 'Ophthalmology', description: 'Eye clinics, procedures and optical services.', category: 'Specialized', followUp: true },
  { id: 'dialysis', name: 'Dialysis', description: 'Chairs, sessions and renal care.', category: 'Specialized', followUp: true },
  { id: 'telehealth', name: 'Telehealth', description: 'Remote consultations and virtual care.', category: 'Clinical', followUp: true },
  { id: 'pharmacy', name: 'Pharmacy', description: 'Dispensing, stock and medication records.', category: 'Operations', followUp: true },
  { id: 'inventory', name: 'Inventory', description: 'Stores, batches, expiry and stock control.', category: 'Operations', followUp: true },
  { id: 'procurement', name: 'Procurement', description: 'Requisitions, purchase orders and receiving.', category: 'Operations', followUp: true },
  { id: 'billing', name: 'Billing & payments', description: 'Invoices, cash points and payment capture.', category: 'Revenue', followUp: true },
  { id: 'insurance', name: 'Insurance & claims', description: 'Payers, eligibility and claims.', category: 'Revenue', followUp: true },
  { id: 'reports', name: 'Reports & analytics', description: 'Operational, clinical and financial reporting.', category: 'Core', followUp: false },
  { id: 'notifications', name: 'Notifications', description: 'Patient and staff notifications.', category: 'Core', followUp: true },
  { id: 'patient_app', name: 'Patient mobile app', description: 'Patient-facing app access and engagement.', category: 'Digital', followUp: true },
];

export const CAPACITY_CATEGORIES = [
  { id: 'clinical', label: 'Physicians & clinical officers' },
  { id: 'nursing', label: 'Nurses & midwives' },
  { id: 'administrative', label: 'Administration & reception' },
  { id: 'finance', label: 'Finance & billing' },
  { id: 'laboratory', label: 'Laboratory & diagnostics' },
  { id: 'pharmacy', label: 'Pharmacy' },
  { id: 'inventory', label: 'Inventory & procurement' },
  { id: 'management', label: 'Management & leadership' },
];

export const CAPABILITY_GROUPS = [
  {
    title: 'Administration',
    items: [
      { key: 'manageUsers', label: 'Invite & manage users' },
      { key: 'manageSettings', label: 'Change institution settings' },
      { key: 'viewReports', label: 'View reports' },
      { key: 'exportData', label: 'Export data' },
    ],
  },
  {
    title: 'Clinical',
    items: [
      { key: 'viewClinical', label: 'View clinical records' },
      { key: 'editClinical', label: 'Create & edit clinical records' },
      { key: 'releaseResults', label: 'Release diagnostic results' },
      { key: 'manageAppointments', label: 'Manage appointments' },
    ],
  },
  {
    title: 'Revenue & operations',
    items: [
      { key: 'viewFinancial', label: 'View financial data' },
      { key: 'manageFinancial', label: 'Manage billing & payments' },
      { key: 'processPayments', label: 'Process payments' },
      { key: 'applyDiscounts', label: 'Apply discounts & refunds' },
      { key: 'approvePurchases', label: 'Approve purchases' },
      { key: 'manageInventory', label: 'Manage inventory' },
      { key: 'dispenseMedication', label: 'Dispense medication' },
      { key: 'orderSupplies', label: 'Order supplies' },
      { key: 'registerPatients', label: 'Register patients' },
    ],
  },
] as const;

export const ROLE_SCOPE_OPTIONS = [
  { value: 'branch', label: 'Branch' },
  { value: 'department', label: 'Department' },
  { value: 'organization', label: 'Organization' },
] as const;

export const WORKFLOW_DEFINITIONS = [
  { id: 'patientRegistration', label: 'Patient registration', description: 'Registration, duplicate checks and medical record creation.', requiredFor: [] as string[] },
  { id: 'admissions', label: 'Admissions & discharge', description: 'Bed assignment, admission approval and discharge.', requiredFor: ['inpatient'] },
  { id: 'laboratoryOrders', label: 'Laboratory orders', description: 'Ordering, sample collection and result release.', requiredFor: ['laboratory'] },
  { id: 'imagingOrders', label: 'Imaging orders', description: 'Imaging requests, scheduling and reporting.', requiredFor: ['imaging'] },
  { id: 'pharmacyDispensing', label: 'Pharmacy dispensing', description: 'Prescription review, dispensing and stock deduction.', requiredFor: ['pharmacy'] },
  { id: 'billing', label: 'Billing & invoicing', description: 'Charge capture, invoice approval and payment.', requiredFor: [] as string[] },
  { id: 'purchasing', label: 'Purchasing', description: 'Requisition, approval and purchase order.', requiredFor: ['procurement'] },
  { id: 'discountsRefunds', label: 'Discounts & refunds', description: 'Discount approval, refunds and audit trail.', requiredFor: ['billing'] },
];

export const WORKFLOW_TEMPLATES = [
  { value: 'standard', label: 'Standard approval' },
  { value: 'two_step', label: 'Two-step review' },
  { value: 'auto', label: 'Automatic / no approval' },
];

export const ESCALATION_OPTIONS = [
  { value: '4h', label: '4 hours' },
  { value: '24h', label: '24 hours' },
  { value: '48h', label: '48 hours' },
  { value: '72h', label: '72 hours' },
];

export const PAYMENT_METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'card', label: 'Card' },
  { value: 'bank_transfer', label: 'Bank transfer' },
  { value: 'mobile_money', label: 'Mobile money' },
  { value: 'insurance', label: 'Insurance' },
  { value: 'credit', label: 'Corporate credit' },
];

export const INVOICE_APPROVAL_OPTIONS = [
  { value: 'automatic', label: 'Automatic on service completion' },
  { value: 'manager_approval', label: 'Manager approval' },
  { value: 'finance_approval', label: 'Finance approval' },
  { value: 'two_person', label: 'Two-person approval' },
];

export const REPORTING_SCOPES = [
  { value: 'organization', label: 'Whole organization' },
  { value: 'branch', label: 'Per branch' },
  { value: 'department', label: 'Per department' },
];

export const NOTIFICATION_EVENTS = [
  { value: 'appointment_reminder', label: 'Appointment reminders' },
  { value: 'result_ready', label: 'Result ready' },
  { value: 'invoice_issued', label: 'Invoice issued' },
  { value: 'payment_received', label: 'Payment received' },
  { value: 'admission_update', label: 'Admission updates' },
  { value: 'stock_alert', label: 'Stock alerts' },
];

export const NOTIFICATION_CHANNELS = [
  { value: 'in_app', label: 'In-app' },
  { value: 'sms', label: 'SMS' },
  { value: 'email', label: 'Email' },
  { value: 'push', label: 'Push notification' },
];

export const IMAGING_MODALITIES = ['X-ray', 'Ultrasound', 'CT', 'MRI', 'Mammography', 'Fluoroscopy'];
export const LAB_SECTIONS = ['Haematology', 'Chemistry', 'Microbiology', 'Serology', 'Pathology', 'Blood bank'];
export const SPECIALTIES = ['General medicine', 'Paediatrics', 'Obstetrics & gynaecology', 'Surgery', 'Orthopaedics', 'Cardiology', 'Dermatology', 'Psychiatry', 'Ophthalmology', 'Dental', 'ENT', 'Neurology'];
export const DATA_CATEGORIES = ['Patients', 'Appointments', 'Clinical records', 'Laboratory results', 'Radiology reports', 'Billing & invoices', 'Payments', 'Inventory', 'Staff records'];
export const DATA_FORMATS = ['CSV', 'Excel', 'SQL database', 'PDF', 'API', 'Paper records'];
export const SYSTEM_OPTIONS = ['Excel / spreadsheets', 'Legacy HIS', 'Laboratory system', 'Radiology system', 'Accounting software', 'Pharmacy system', 'HR system', 'None'];
export const INTEGRATION_STATUS_OPTIONS = [
  { value: 'needed', label: 'Needed at launch' },
  { value: 'later', label: 'Later phase' },
  { value: 'exploring', label: 'Exploring' },
];
