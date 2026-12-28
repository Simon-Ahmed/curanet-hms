import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import {
  createDefaultConfiguration,
  mergeConfiguration,
} from '../lib/onboarding/defaults';
import { ONBOARDING_DRAFT_KEY, ONBOARDING_STEPS } from '../lib/onboarding/steps';
import type {
  OnboardingConfiguration,
  OnboardingHospital,
  OnboardingSession,
  OnboardingVersion,
} from '../lib/onboarding/types';
import { setAtPath } from '../lib/onboarding/utils';

type SaveState = 'loading' | 'saved' | 'saving' | 'dirty' | 'error';

interface LocalDraft {
  config: OnboardingConfiguration;
  currentStep: number;
  completedSteps: string[];
  savedAt: string;
}

const READ_ONLY_STATUSES = new Set([
  'configuration_submitted',
  'approved',
  'ready_for_activation',
  'active',
  'rejected',
]);

export function useOnboarding(hospitalId: string | undefined, userEmail: string | null) {
  const [hospital, setHospital] = useState<OnboardingHospital | null>(null);
  const [session, setSession] = useState<OnboardingSession | null>(null);
  const [latestVersion, setLatestVersion] = useState<OnboardingVersion | null>(null);
  const [config, setConfig] = useState<OnboardingConfiguration | null>(null);
  const [currentStep, setCurrentStep] = useState(1);
  const [completedSteps, setCompletedSteps] = useState<string[]>([]);
  const [saveState, setSaveState] = useState<SaveState>('loading');
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const hydratedRef = useRef(false);
  const skipAutosaveRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);
  const latestRef = useRef({
    config: null as OnboardingConfiguration | null,
    currentStep: 1,
    completedSteps: [] as string[],
  });

  const readOnly = session ? READ_ONLY_STATUSES.has(session.status) : false;
  const canEdit =
    session?.status === 'in_progress' || session?.status === 'changes_requested';

  useEffect(() => {
    latestRef.current = { config, currentStep, completedSteps };
  }, [config, currentStep, completedSteps]);

  const load = useCallback(async () => {
    if (!hospitalId) return;
    setLoading(true);
    setLoadError(null);

    const { data: hospitalRow, error: hospitalError } = await supabase
      .from('hospitals')
      .select('*')
      .eq('id', hospitalId)
      .maybeSingle();

    if (hospitalError) {
      setLoadError(`Could not load institution details: ${hospitalError.message}`);
      setLoading(false);
      return;
    }

    if (!hospitalRow) {
      setLoadError('Institution not found or you no longer have access.');
      setLoading(false);
      return;
    }

    const { data: sessionRow, error: sessionError } = await supabase
      .from('onboarding_sessions')
      .select('*')
      .eq('hospital_id', hospitalId)
      .maybeSingle();

    if (sessionError) {
      setLoadError(`Could not load onboarding session: ${sessionError.message}`);
      setLoading(false);
      return;
    }

    if (!sessionRow) {
      setLoadError(
        'This onboarding session has not been unlocked. Redeem your invitation or ask CuraNet to issue a new one.',
      );
      setLoading(false);
      return;
    }

    const { data: versionRow } = await supabase
      .from('onboarding_configuration_versions')
      .select('*')
      .eq('hospital_id', hospitalId)
      .order('version_number', { ascending: false })
      .limit(1)
      .maybeSingle();

    let application: Record<string, unknown> | null = null;
    if (hospitalRow.application_id) {
      const { data } = await supabase
        .from('hospital_applications')
        .select('*')
        .eq('id', hospitalRow.application_id)
        .maybeSingle();
      application = data ?? null;
    }

    const fallback = createDefaultConfiguration({
      repName: String(application?.representative_name ?? hospitalRow.contact_person ?? ''),
      repEmail: String(
        application?.representative_email ??
          hospitalRow.contact_email ??
          userEmail ??
          '',
      ),
      hospitalName: hospitalRow.hospital_name,
      city: hospitalRow.city,
      region: hospitalRow.region,
      address: hospitalRow.address ?? '',
      phone: hospitalRow.hospital_phone,
      email: hospitalRow.hospital_email,
      licenseNumber: hospitalRow.license_number ?? '',
    });

    if (!fallback.identity.representative.email) {
      fallback.identity.representative.email = userEmail ?? '';
    }
    fallback.identity.representative.name ||= hospitalRow.contact_person ?? '';
    fallback.workforce.initialAdmin.name ||= fallback.identity.representative.name;
    fallback.workforce.initialAdmin.email ||= userEmail ?? '';
    fallback.integrations.alertsEmail ||= userEmail ?? '';

    let nextConfig = mergeConfiguration(sessionRow.draft, fallback);
    let nextStep = Number(sessionRow.current_step) || 1;
    let nextCompleted: string[] = Array.isArray(sessionRow.completed_steps)
      ? sessionRow.completed_steps
      : [];

    try {
      const local = window.localStorage.getItem(ONBOARDING_DRAFT_KEY(hospitalId));
      if (local) {
        const parsed = JSON.parse(local) as LocalDraft;
        const localTime = new Date(parsed.savedAt).getTime();
        const serverTime = sessionRow.last_saved_at
          ? new Date(sessionRow.last_saved_at).getTime()
          : 0;
        if (Number.isFinite(localTime) && localTime >= serverTime) {
          nextConfig = mergeConfiguration(parsed.config, fallback);
          nextStep = parsed.currentStep || nextStep;
          nextCompleted = parsed.completedSteps ?? nextCompleted;
        }
      }
    } catch {
      window.localStorage.removeItem(ONBOARDING_DRAFT_KEY(hospitalId));
    }

    setHospital(hospitalRow as OnboardingHospital);
    setSession(sessionRow as OnboardingSession);
    setLatestVersion((versionRow as OnboardingVersion | null) ?? null);
    setConfig(nextConfig);
    setCurrentStep(Math.min(Math.max(nextStep, 1), 10));
    setCompletedSteps(nextCompleted);
    setLastSavedAt(sessionRow.last_saved_at);
    setSaveState('saved');
    setLoading(false);
    skipAutosaveRef.current = true;
    hydratedRef.current = true;
  }, [hospitalId, userEmail]);

  useEffect(() => {
    hydratedRef.current = false;
    void load();
  }, [load]);

  const persist = useCallback(
    async (snapshot: {
      config: OnboardingConfiguration;
      currentStep: number;
      completedSteps: string[];
    }) => {
      if (!hospitalId) return;
      setSaveState('saving');
      const { data, error } = await supabase.rpc('onboarding_save_draft', {
        p_hospital_id: hospitalId,
        p_draft: snapshot.config,
        p_current_step: snapshot.currentStep,
        p_completed_steps: snapshot.completedSteps,
      });

      if (error) {
        setSaveState('error');
        return;
      }

      const savedAt =
        typeof data === 'object' && data && 'saved_at' in data
          ? String((data as { saved_at: string }).saved_at)
          : new Date().toISOString();
      setLastSavedAt(savedAt);
      setSaveState('saved');
      try {
        const local: LocalDraft = { ...snapshot, savedAt };
        window.localStorage.setItem(ONBOARDING_DRAFT_KEY(hospitalId), JSON.stringify(local));
      } catch {
        // Local storage is a resilience layer only.
      }
    },
    [hospitalId],
  );

  const queueSave = useCallback(
    (snapshot: {
      config: OnboardingConfiguration;
      currentStep: number;
      completedSteps: string[];
    }) => {
      if (!canEdit) return;
      setSaveState('dirty');
      if (hospitalId) {
        try {
          const local: LocalDraft = {
            ...snapshot,
            savedAt: new Date().toISOString(),
          };
          window.localStorage.setItem(
            ONBOARDING_DRAFT_KEY(hospitalId),
            JSON.stringify(local),
          );
        } catch {
          // Ignore storage quota failures.
        }
      }

      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(() => {
        void persist(snapshot);
      }, 900);
    },
    [canEdit, hospitalId, persist],
  );

  useEffect(() => {
    if (!hydratedRef.current || !config) return;
    if (skipAutosaveRef.current) {
      skipAutosaveRef.current = false;
      return;
    }
    queueSave({ config, currentStep, completedSteps });
  }, [config, currentStep, completedSteps, queueSave]);

  useEffect(() => {
    const handleBeforeUnload = () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, []);

  const patch = useCallback((path: string, value: unknown) => {
    setConfig((previous) => (previous ? setAtPath(previous, path, value) : previous));
  }, []);

  const append = useCallback((path: string, value: unknown) => {
    setConfig((previous) => {
      if (!previous) return previous;
      const current = path.split('.').reduce<unknown>((node, key) => {
        if (node && typeof node === 'object') {
          return (node as Record<string, unknown>)[key];
        }
        return undefined;
      }, previous);
      return setAtPath(previous, path, [...(Array.isArray(current) ? current : []), value]);
    });
  }, []);

  const removeAt = useCallback((path: string, index: number) => {
    setConfig((previous) => {
      if (!previous) return previous;
      const current = path.split('.').reduce<unknown>((node, key) => {
        if (node && typeof node === 'object') {
          return (node as Record<string, unknown>)[key];
        }
        return undefined;
      }, previous);
      const next = Array.isArray(current)
        ? current.filter((_, itemIndex) => itemIndex !== index)
        : [];
      return setAtPath(previous, path, next);
    });
  }, []);

  const markCompleted = useCallback((stepNumber: number) => {
    const step = ONBOARDING_STEPS[stepNumber - 1];
    if (!step) return;
    setCompletedSteps((previous) =>
      previous.includes(step.id) ? previous : [...previous, step.id],
    );
  }, []);

  const goToStep = useCallback((stepNumber: number) => {
    const bounded = Math.min(Math.max(stepNumber, 1), 10);
    setCurrentStep(bounded);
    setConfig((previous) =>
      previous
        ? setAtPath(previous, 'meta.lastVisitedStep', bounded)
        : previous,
    );
  }, []);

  const saveNow = useCallback(async () => {
    if (!config || !canEdit) return;
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    await persist({ config, currentStep, completedSteps });
  }, [config, currentStep, completedSteps, canEdit, persist]);

  const refresh = useCallback(async () => {
    hydratedRef.current = false;
    await load();
  }, [load]);

  return {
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
    append,
    removeAt,
    markCompleted,
    goToStep,
    saveNow,
    refresh,
    reload: load,
  };
}
