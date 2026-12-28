import type { OnboardingStep } from './onboarding/types';

export const CURANET_BRAND = {
  name: 'CuraNet',
  product: 'CuraNet ERP',
  subtitle: 'Built for Ethiopian Healthcare',
  motto: 'The operating system for modern hospitals',
  promise: "Everything your hospital needs. Nothing it doesn't.",
  securityPromise: "Your patients' data stays yours — always.",
  logoMark: '/brand/curanet-logo.png',
  logoFull: '/brand/curanet-logo-full.png',
  heroBg: '/brand/hospital-bg.jpg',
  pillars: [
    {
      title: 'SaaS, not software',
      detail: 'No installs, no servers, no IT headaches. Log in from any device, anywhere.',
    },
    {
      title: 'One tenant, one world',
      detail: "Your hospital's data is completely isolated — by architecture, not policy.",
    },
    {
      title: 'AI-assisted, human-decided',
      detail: 'AI recommends. Your healthcare professionals always decide.',
    },
  ],
  stats: [
    { value: '16+', label: 'Connected modules' },
    { value: '13', label: 'Role templates' },
    { value: '100%', label: 'Tenant isolation' },
  ],
  highlights: [
    'Patient management, EMR, appointments & AI-prioritized queues',
    'Laboratory, radiology, pharmacy, inpatient, theatre & maternity',
    'Billing, payments, insurance claims, inventory & procurement',
    'Connected directly to the CuraNet Patient Mobile App',
  ],
};

export interface ChapterGuide {
  builds: string;
  tip: string;
}

export const CHAPTER_HMS_GUIDES: Record<OnboardingStep, ChapterGuide> = {
  identity: {
    builds:
      'Sets your official hospital name, license, city, phone, and email across the HMS header, invoices, printed reports, and patient-facing notices.',
    tip: 'Use the exact legal name and contact information patients and regulators recognize.',
  },
  organization: {
    builds:
      'Creates your branch switcher, department dropdowns, centralization badges, and cross-branch visibility rules inside the live HMS.',
    tip: 'Mark your main facility as Primary. You can configure single-branch or multi-branch.',
  },
  capacity: {
    builds:
      'Sets your staff account quota bar, concurrent-user expectations, and scale indicators on the HMS executive dashboard.',
    tip: 'Honest estimates keep your account quota and performance properly sized from day one.',
  },
  services: {
    builds:
      'Controls EVERY module in your HMS sidebar and routes. Enabled services unlock their real workspace with your rooms, wards, beds, lab sections, modalities, and stores. Disabled services appear nowhere.',
    tip: 'Only turn on services you operate today — you can request additions later.',
  },
  workforce: {
    builds:
      'Populates your Staff Positions directory, sets your initial Hospital Admin owner, and feeds role choices when inviting your team.',
    tip: 'Double-check your Hospital Admin email — that person owns staff invites after activation.',
  },
  roles: {
    builds:
      'Builds your live Role-Based Access Control (RBAC) matrix: View, Create, Edit, Approve, Export, and clinical/financial visibility. Removed roles disappear everywhere and blocked URLs show "No access".',
    tip: 'Only grant clinical record access to roles that genuinely deliver or supervise care.',
  },
  workflows: {
    builds:
      'Becomes the live approval engine inside your HMS (requester → optional reviewer → approver, limits, and self-approval blocking).',
    tip: 'Keep "Separation of duties" on so nobody can approve their own discount, refund, or purchase.',
  },
  finance: {
    builds:
      'Configures ETB currency, tax settings, accepted payment methods, discount/refund policies, budget limits, and branch pricing rules in Billing & Cashier.',
    tip: 'Confirm whether VAT/tax applies to non-exempt services and list all payment channels you accept.',
  },
  integrations: {
    builds:
      'Creates your migration tracker, external systems checklist, alert email configuration, and CuraNet Patient Mobile App connection status inside IT & Settings.',
    tip: 'Never type API keys or passwords here — CuraNet collects credentials securely during cutover.',
  },
  review: {
    builds:
      'Locks this exact setup as an approved configuration snapshot. Once CuraNet approves and activates it, your HMS automatically builds itself from this snapshot.',
    tip: 'Review every chapter carefully; you can jump straight back to any chapter from the sidebar.',
  },
};
