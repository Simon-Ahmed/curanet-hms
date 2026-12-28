import type { OnboardingConfiguration } from '../../../lib/onboarding/types';

export interface StepProps {
  config: OnboardingConfiguration;
  patch: (path: string, value: unknown) => void;
  errors: Record<string, string>;
  email: string;
}

export type StepEditHandler = (step: number) => void;
