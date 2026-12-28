import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  Gauge,
  GitBranch,
  KeyRound,
  LogOut,
  Network,
  Plug,
  Send,
  ShieldCheck,
  Stethoscope,
  Users,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../App';
import { supabase } from '../lib/supabase';
import { useOnboarding } from '../hooks/useOnboarding';
import {
  ONBOARDING_STEPS,
  stepByIndex,
} from '../lib/onboarding/steps';
import {
  validateEntireConfiguration,
  validateOnboardingStep,
} from '../lib/onboarding/validation';
import { OnboardingApiError, submitOnboarding } from '../lib/onboarding/api';
import { formatDateTime } from '../lib/onboarding/utils';
import { CHAPTER_HMS_GUIDES, CURANET_BRAND } from '../lib/brand';
import {
  FALLBACK_MODULE_CATALOGUE,
  fallbackPlanEntitlement,
  loadCatalogueAndPlan,
  type ModuleCatalogItem,
  type ModulePlanInfo,
} from '../lib/modules/catalogue';
import { Button, InlineAlert, SaveIndicator } from '../components/onboarding/ui';
import IdentityStep from '../components/onboarding/steps/IdentityStep';
import OrganizationStep from '../components/onboarding/steps/OrganizationStep';
import CapacityStep from '../components/onboarding/steps/CapacityStep';
import ServicesStep from '../components/onboarding/steps/ServicesStep';
import WorkforceStep from '../components/onboarding/steps/WorkforceStep';
import RolesStep from '../components/onboarding/steps/RolesStep';
import WorkflowsStep from '../components/onboarding/steps/WorkflowsStep';
import FinanceStep from '../components/onboarding/steps/FinanceStep';
import IntegrationsStep from '../components/onboarding/steps/IntegrationsStep';
import ReviewStep from '../components/onboarding/steps/ReviewStep';
import '../components/onboarding/onboarding.css';
import './OnboardingWorkspace.css';

const STEP_COMPONENTS = [
  IdentityStep,
  OrganizationStep,
  CapacityStep,
  ServicesStep,
  WorkforceStep,
  RolesStep,
  WorkflowsStep,
  FinanceStep,
  IntegrationsStep,
  ReviewStep,
];

const STEP_ICONS = {
  compass: Compass,
  network: Network,
  gauge: Gauge,
  stethoscope: Stethoscope,
  users: Users,
  key: KeyRound,
  workflow: GitBranch,
  wallet: Wallet,
  plug: Plug,
  clipboard: ClipboardCheck,
};

const statusLabels: Record<string, string> = {
  in_progress: 'In progress',
  configuration_submitted: 'Submitted for review',
  changes_requested: 'Changes requested',
  approved: 'Approved',
  ready_for_activation: 'Ready for activation',
  active: 'Active',
  rejected: 'Rejected',
};

export default function OnboardingWorkspace() {
  const { hospitalId } = useParams<{ hospitalId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const email = user?.email ?? '';

  const {
    hospital,
    session,
    latestVersion,
    config,
    loading,
    loadError,
    saveState,
    lastSavedAt,
    currentStep,
    completedSteps,
    readOnly,
    canEdit,
    patch,
    markCompleted,
    goToStep,
    saveNow,
    refresh,
  } = useOnboarding(hospitalId, email || null);

  const [attempted, setAttempted] = useState<Record<number, boolean>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [moduleCatalogue, setModuleCatalogue] = useState<ModuleCatalogItem[]>(FALLBACK_MODULE_CATALOGUE);
  const [planEntitlement, setPlanEntitlement] = useState<ModulePlanInfo>(() => fallbackPlanEntitlement(hospital?.plan));
  const [submission, setSubmission] = useState<{
    version_number: number;
    status: string;
  } | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const step = stepByIndex(currentStep);
  const StepComponent = STEP_COMPONENTS[currentStep - 1];

  useEffect(() => {
    if (!hospital?.plan) return;
    let cancelled = false;
    loadCatalogueAndPlan(hospital.plan).then((res) => {
      if (cancelled) return;
      setModuleCatalogue(res.catalogue);
      setPlanEntitlement(res.plan);
    });
    return () => {
      cancelled = true;
    };
  }, [hospital?.plan]);

  const validation = useMemo(
    () =>
      config
        ? validateOnboardingStep(currentStep, config, email)
        : { valid: false, errors: {}, issues: [] },
    [config, currentStep, email],
  );
  const errors = attempted[currentStep] ? validation.errors : {};

  useEffect(() => {
    setAttempted({});
  }, [currentStep]);

  useEffect(() => {
    contentRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, [currentStep]);

  const handleNext = () => {
    if (!validation.valid) {
      setAttempted((previous) => ({ ...previous, [currentStep]: true }));
      contentRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    markCompleted(currentStep);
    if (currentStep < 10) goToStep(currentStep + 1);
  };

  const handlePrevious = () => {
    if (currentStep > 1) goToStep(currentStep - 1);
  };

  const handleSubmit = async () => {
    if (!config || !canEdit) return;
    setSubmitError(null);
    const issues = validateEntireConfiguration(config, email);
    if (issues.length > 0) {
      setAttempted(
        Object.fromEntries(issues.map((issue) => [issue.step, true])),
      );
      const firstStep = Math.min(...issues.map((issue) => issue.step));
      goToStep(firstStep);
      setSubmitError(
        `There ${issues.length === 1 ? 'is 1 issue' : `are ${issues.length} issues`} to resolve before submission. We moved you to the first chapter that needs attention.`,
      );
      return;
    }

    setSubmitting(true);
    try {
      await saveNow();
      const result = await submitOnboarding(hospitalId!, config);
      setSubmission({
        version_number: result.submission.version_number,
        status: result.submission.status,
      });
      await refresh();
    } catch (error) {
      if (error instanceof OnboardingApiError) {
        setSubmitError(error.message);
        if (error.issues.length > 0) {
          setAttempted(
            Object.fromEntries(error.issues.map((issue) => [issue.step, true])),
          );
          const firstStep = Math.min(...error.issues.map((issue) => issue.step));
          goToStep(firstStep);
        }
      } else {
        setSubmitError('The configuration could not be submitted. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    navigate('/login');
  };

  if (loading) {
    return (
      <div className="onboarding-root flex min-h-screen items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="h-9 w-9 animate-spin rounded-full border-2 border-teal border-t-transparent" />
          <p className="text-xs font-medium uppercase tracking-[0.14em] text-charcoal/45">
            Opening your workspace
          </p>
        </div>
      </div>
    );
  }

  if (loadError || !config || !session || !hospital) {
    return (
      <div className="onboarding-root flex min-h-screen items-center justify-center p-6">
        <div className="glass-panel max-w-md rounded-2xl p-8 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
            <AlertTriangle className="h-6 w-6" />
          </span>
          <h1 className="editorial-title mt-4 text-2xl text-charcoal">
            We could not open this workspace
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-charcoal/60">
            {loadError ??
              'The onboarding session is unavailable. Redeem your invitation or contact CuraNet.'}
          </p>
          <div className="mt-5 flex flex-col gap-2">
            <Button variant="dark" onClick={() => navigate('/onboarding/activate')}>
              Redeem an invitation
            </Button>
            <Button variant="ghost" onClick={handleSignOut}>
              Sign out
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (submission) {
    return (
      <div className="onboarding-root flex min-h-screen items-center justify-center p-6">
        <div className="activation-hero w-full max-w-xl overflow-hidden rounded-3xl p-8 text-center text-ivory">
          <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-teal-bright/15 text-teal-bright">
            <CheckCircle2 className="h-8 w-8" />
          </span>
          <p className="mt-5 text-[10px] font-semibold uppercase tracking-[0.22em] text-sage/70">
            Version {submission.version_number}
          </p>
          <h1 className="editorial-title mt-2 text-3xl text-ivory">
            Your configuration is with CuraNet.
          </h1>
          <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-sage/75">
            CuraNet will review your institution, roles, workflows and integrations. If
            anything needs adjustment, you will receive reviewer notes and can resubmit.
            Activation is a separate step and requires CuraNet approval.
          </p>
          <div className="mt-6 grid gap-2 text-left sm:grid-cols-3">
            {[
              'Security & operations review',
              'Reviewer notes if needed',
              'Activation with your administrator',
            ].map((item, index) => (
              <div
                key={item}
                className="rounded-xl border border-white/10 bg-white/[0.04] p-3"
              >
                <span className="text-[10px] font-semibold text-teal-bright">
                  0{index + 1}
                </span>
                <p className="mt-1 text-xs leading-relaxed text-sage/75">{item}</p>
              </div>
            ))}
          </div>
          <Button
            variant="secondary"
            className="mt-6"
            onClick={() => {
              setSubmission(null);
              void refresh();
            }}
          >
            Review my submission
          </Button>
        </div>
      </div>
    );
  }

  const stepComplete = (number: number) =>
    completedSteps.includes(ONBOARDING_STEPS[number - 1].id);
  const completedCount = ONBOARDING_STEPS.filter((item) => stepComplete(item.number)).length;
  const progressPercent = Math.round((completedCount / ONBOARDING_STEPS.length) * 100);

  return (
    <div className="onboarding-root onboarding-shell">
      <aside className="onboarding-aside">
        <div className="flex items-center gap-3 px-5 pt-6 pb-5">
          <img
            src={CURANET_BRAND.logoMark}
            alt="CuraNet logo"
            className="h-9 w-9 rounded-xl bg-white object-contain p-1 shadow-sm"
          />
          <div className="min-w-0">
            <p className="text-[15px] font-bold tracking-tight text-white">
              Cura<span className="text-[#c4b5fd]">Net</span>
            </p>
            <p className="text-[10px] font-medium uppercase tracking-[0.18em] text-white/55">
              Hospital Setup
            </p>
          </div>
        </div>

        <div className="mx-4 mb-5 rounded-xl border border-white/10 bg-white/[0.05] px-3.5 py-3">
          <div className="flex items-center justify-between gap-2">
            <p className="truncate text-xs font-semibold text-white">
              {hospital.hospital_name}
            </p>
            <span className="shrink-0 text-[10px] font-semibold text-[#c4b5fd]">
              {progressPercent}%
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#7c56f6] to-[#a78bfa] transition-all duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
          <p className="mt-1.5 text-[10px] text-white/55">
            {completedCount} of {ONBOARDING_STEPS.length} chapters complete
          </p>
          {session.status === 'active' && (
            <button
              type="button"
              onClick={() => navigate('/hms')}
              className="mt-3 w-full rounded-lg bg-[#582BE8] px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-[#4620C4]"
            >
              Open my HMS →
            </button>
          )}
        </div>

        <nav className="step-rail flex-1 space-y-0.5 overflow-y-auto px-3 pb-4">
          {ONBOARDING_STEPS.map((item) => {
            const Icon = STEP_ICONS[item.icon];
            const active = currentStep === item.number;
            const done = stepComplete(item.number);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => goToStep(item.number)}
                className="step-rail-item"
                data-active={active}
                data-complete={done}
              >
                <span className="step-rail-icon">
                  {done && !active ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Icon className="h-3.5 w-3.5" />
                  )}
                </span>
                <span className="min-w-0 flex-1 text-left">
                  <span className="block truncate text-[13px] font-medium leading-tight">
                    {item.name}
                  </span>
                  <span className="mt-0.5 block text-[10px] text-white/40">
                    Step {String(item.number).padStart(2, '0')}
                  </span>
                </span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-white/10 px-5 py-4">
          <p className="truncate text-[11px] font-medium text-white/60" title={email}>
            {email}
          </p>
          <button
            type="button"
            onClick={handleSignOut}
            className="mt-2.5 flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-medium text-white/75 transition hover:bg-white/[0.07] hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>
      </aside>

      <div className="onboarding-main" ref={contentRef}>
        <header className="onboarding-topbar">
          <div className="flex items-center gap-3">
            <img
              src={CURANET_BRAND.logoMark}
              alt=""
              className="h-7 w-7 rounded-lg bg-white object-contain p-0.5 shadow-sm lg:hidden"
            />
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#7c7696]">
                {step.eyebrow}
              </p>
              <p className="text-[13px] font-semibold text-[#16132b]">
                Chapter {String(step.number).padStart(2, '0')} of 10 · {step.name}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <div className="hidden sm:block">
              <SaveIndicator state={saveState} lastSavedAt={lastSavedAt} tone="light" />
            </div>
            <span className="rounded-full border border-[#e3dff0] bg-[#f5f3fb] px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-[#4c3b8e]">
              {statusLabels[session.status] ?? session.status}
            </span>
          </div>
        </header>

        <div className="w-full px-5 pb-24 pt-6 sm:px-8 lg:px-10">
          <div className="chapter-frame mb-6 rounded-2xl bg-white">
            <div className="relative h-36 sm:h-40">
              <img
                src={step.image}
                alt=""
                className="absolute inset-0 h-full w-full object-cover"
              />
              <div className="chapter-scrim absolute inset-0" />
              <div className="relative flex h-full flex-col justify-end p-5 sm:p-7">
                <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#ddd6fe]">
                  {step.eyebrow}
                </p>
                <h1 className="editorial-title mt-1 text-2xl leading-tight text-white sm:text-[2rem]">
                  {step.title}
                </h1>
              </div>
            </div>
            <div className="flex flex-col gap-2 bg-white px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-7">
              <p className="text-sm leading-relaxed text-[#4b4663]">
                {step.description}
              </p>
              <p className="shrink-0 rounded-lg bg-[#f5f2ff] px-3 py-2 text-[11px] leading-snug text-[#381b9e] sm:max-w-sm">
                <span className="font-semibold">Shapes your HMS:</span>{' '}
                {CHAPTER_HMS_GUIDES[step.id].builds}
              </p>
            </div>
          </div>

          {readOnly && (
            <div className="mb-4">
              <InlineAlert
                tone={session.status === 'rejected' ? 'danger' : 'info'}
                title={
                  session.status === 'configuration_submitted'
                    ? 'Your configuration is under review'
                    : session.status === 'changes_requested'
                      ? 'Editable again after review'
                      : session.status === 'active'
                        ? 'This institution is active'
                        : 'This configuration is read-only'
                }
              >
                {session.status === 'configuration_submitted'
                  ? 'You can review every chapter, but edits are locked while CuraNet reviews your submission.'
                  : session.status === 'active'
                    ? (
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <span>Onboarding is complete. Your customized HMS is live and ready to use.</span>
                          <button
                            type="button"
                            onClick={() => navigate('/hms')}
                            className="rounded-lg bg-[#582BE8] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#4620C4]"
                          >
                            Open my CuraNet HMS →
                          </button>
                        </div>
                      )
                    : 'CuraNet has completed this stage. Contact CuraNet if you need to make further changes.'}
              </InlineAlert>
            </div>
          )}

          {session.status === 'changes_requested' && latestVersion?.review_notes && (
            <div className="mb-4">
              <InlineAlert tone="warning" title="Reviewer notes">
                {latestVersion.review_notes}
              </InlineAlert>
            </div>
          )}

          {submitError && (
            <div className="mb-4">
              <InlineAlert tone="danger" title="Before you submit">
                {submitError}
              </InlineAlert>
            </div>
          )}

          <AnimatePresence mode="wait">
            <motion.div
              key={currentStep}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: 'easeOut' }}
              className={readOnly ? 'pointer-events-none opacity-80' : ''}
            >
              {StepComponent && (
                <StepComponent
                  config={config}
                  patch={patch}
                  errors={errors}
                  email={email}
                  moduleCatalogue={moduleCatalogue}
                  planEntitlement={planEntitlement}
                />
              )}
            </motion.div>
          </AnimatePresence>

          <div className="mt-8 flex flex-col-reverse gap-3 border-t border-charcoal/10 pt-5 sm:flex-row sm:items-center sm:justify-between">
            <Button
              variant="ghost"
              onClick={handlePrevious}
              disabled={currentStep === 1}
            >
              <ArrowLeft className="h-4 w-4" />
              Previous chapter
            </Button>

            <div className="flex items-center gap-3">
              {!readOnly && saveState === 'error' && (
                <span className="text-[11px] text-[#a74b42]">
                  Autosave failed — retry before leaving.
                </span>
              )}
              {canEdit && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void saveNow()}
                  loading={saveState === 'saving'}
                >
                  Save draft
                </Button>
              )}
              {currentStep < 10 ? (
                <Button variant="dark" onClick={handleNext}>
                  Continue
                  <ArrowRight className="h-4 w-4" />
                </Button>
              ) : canEdit ? (
                <Button
                  variant="primary"
                  onClick={() => void handleSubmit()}
                  loading={submitting}
                >
                  <Send className="h-4 w-4" />
                  Submit configuration
                </Button>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-charcoal/45">
                  <ShieldCheck className="h-4 w-4" />
                  Submission locked
                </span>
              )}
            </div>
          </div>

          {latestVersion && (
            <p className="mt-5 text-center text-[10px] uppercase tracking-[0.12em] text-charcoal/35">
              Latest submitted version {latestVersion.version_number} ·{' '}
              {formatDateTime(latestVersion.submitted_at)}
            </p>
          )}
        </div>

        <div className="onboarding-mobile-progress lg:hidden">
          <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.12em] text-charcoal/45">
            <span>{step.name}</span>
            <span>{currentStep} / 10</span>
          </div>
          <div className="mt-2 h-1 overflow-hidden rounded-full bg-charcoal/10">
            <div
              className="h-full rounded-full bg-teal transition-all duration-300"
              style={{ width: `${(currentStep / 10) * 100}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
