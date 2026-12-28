import type { OnboardingStep } from './types';

export interface StepMeta {
  id: OnboardingStep;
  number: number;
  name: string;
  eyebrow: string;
  title: string;
  description: string;
  image: string;
  minutes: number;
  icon:
    | 'compass'
    | 'network'
    | 'gauge'
    | 'stethoscope'
    | 'users'
    | 'key'
    | 'workflow'
    | 'wallet'
    | 'plug'
    | 'clipboard';
}

export const ONBOARDING_STEPS: StepMeta[] = [
  {
    id: 'identity',
    number: 1,
    name: 'Identity',
    eyebrow: 'The institution',
    title: 'Tell us who you are.',
    description:
      'This is the legal and public identity CuraNet will use across your organization, invoices and patient communications.',
    image: '/onboarding/hero-campus.webp',
    minutes: 6,
    icon: 'compass',
  },
  {
    id: 'organization',
    number: 2,
    name: 'Locations',
    eyebrow: 'The footprint',
    title: 'Map your locations and departments.',
    description:
      'Build the branch and department structure that every workflow, role and report will inherit.',
    image: '/onboarding/architecture.webp',
    minutes: 10,
    icon: 'network',
  },
  {
    id: 'capacity',
    number: 3,
    name: 'Capacity',
    eyebrow: 'The scale',
    title: 'Right-size the platform.',
    description:
      'Estimate your people, branches and account volume so CuraNet provisions the right infrastructure from day one.',
    image: '/onboarding/corridor.webp',
    minutes: 5,
    icon: 'gauge',
  },
  {
    id: 'services',
    number: 4,
    name: 'Services',
    eyebrow: 'The care',
    title: 'Choose the services you deliver.',
    description:
      'Each service opens a focused set of modules, forms and operational questions. Select only what you operate today.',
    image: '/onboarding/lab.webp',
    minutes: 8,
    icon: 'stethoscope',
  },
  {
    id: 'workforce',
    number: 5,
    name: 'Workforce',
    eyebrow: 'The people',
    title: 'Shape your workforce.',
    description:
      'Describe the positions you employ and confirm the administrator who will own CuraNet access after activation.',
    image: '/onboarding/team.webp',
    minutes: 7,
    icon: 'users',
  },
  {
    id: 'roles',
    number: 6,
    name: 'Roles',
    eyebrow: 'The permissions',
    title: 'Design access with precision.',
    description:
      'Start from clinical best practice, then adjust scope and privileges. Every sensitive capability is reviewed.',
    image: '/onboarding/admin.webp',
    minutes: 9,
    icon: 'key',
  },
  {
    id: 'workflows',
    number: 7,
    name: 'Workflows',
    eyebrow: 'The operations',
    title: 'Decide how work moves.',
    description:
      'Set initiators, approvers, limits and escalation paths. These rules become the operating system of your institution.',
    image: '/onboarding/meeting.webp',
    minutes: 10,
    icon: 'workflow',
  },
  {
    id: 'finance',
    number: 8,
    name: 'Finance',
    eyebrow: 'The money',
    title: 'Set your financial controls.',
    description:
      'CuraNet billing stays standard. You define how your institution prices, collects, approves and reports.',
    image: '/onboarding/reception.webp',
    minutes: 6,
    icon: 'wallet',
  },
  {
    id: 'integrations',
    number: 9,
    name: 'Integrations',
    eyebrow: 'The connections',
    title: 'Plan integrations and migration.',
    description:
      'Tell us what you use today and what must come with you. Credentials are never collected in this form.',
    image: '/onboarding/network.webp',
    minutes: 6,
    icon: 'plug',
  },
  {
    id: 'review',
    number: 10,
    name: 'Review',
    eyebrow: 'The commitment',
    title: 'Review, confirm and submit.',
    description:
      'A final read-through before your configuration goes to CuraNet for security and operational review.',
    image: '/onboarding/pharmacy.webp',
    minutes: 4,
    icon: 'clipboard',
  },
];

export function stepByIndex(index: number): StepMeta {
  return ONBOARDING_STEPS[Math.min(Math.max(index - 1, 0), ONBOARDING_STEPS.length - 1)];
}

export function stepNumberById(id: OnboardingStep): number {
  return ONBOARDING_STEPS.find((step) => step.id === id)?.number ?? 1;
}

export const ONBOARDING_DRAFT_KEY = (hospitalId: string) =>
  `curanet:onboarding:draft:${hospitalId}`;
export const PENDING_INVITE_KEY = 'curanet:onboarding:pending-invite';
export const PENDING_INVITE_EMAIL_KEY = 'curanet:onboarding:pending-invite-email';
