import type { OnboardingConfiguration } from '../../../lib/onboarding/types';
import type { ModuleCatalogItem, ModulePlanInfo } from '../../../lib/modules/catalogue';

export interface StepProps {
  config: OnboardingConfiguration;
  patch: (path: string, value: unknown) => void;
  errors: Record<string, string>;
  email: string;
  moduleCatalogue?: ModuleCatalogItem[];
  planEntitlement?: ModulePlanInfo;
}

export type StepEditHandler = (step: number) => void;
