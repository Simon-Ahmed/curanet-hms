import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Lock,
  Search,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import type { ModuleCatalogItem } from '../lib/modules/catalogue';
import {
  DATA_REACH_LABELS,
  DATA_REACH_OPTIONS,
  ROLE_GROUPS,
  buildDuplicateRoleName,
  getRecommendedPermissionsForModule,
  isAssignmentActive,
  isLicenceExpired,
  sensitiveWarningQuestion,
  togglePermissionWithViewRule,
  validateRoleWizardStep,
  type DataReach,
  type PermissionRecord,
  type RolePermissionRecord,
  type RoleRecord,
  type RoleStaffSummary,
  type RoleWizardDraft,
  type SelectedPermission,
  type StaffRoleAssignment,
} from './types';
import { createRole, updateRole } from './rolesApi';

interface RoleWizardModalProps {
  mode: 'create' | 'edit' | 'duplicate';
  hospitalId: string;
  sourceRole?: RoleRecord | null;
  existingRoles: RoleRecord[];
  permissionsCatalog: PermissionRecord[];
  allRolePermissions: RolePermissionRecord[];
  staffRoles: StaffRoleAssignment[];
  staff: RoleStaffSummary[];
  catalogue: ModuleCatalogItem[];
  enabledModuleIds: Set<string>;
  onClose: () => void;
  onSaved: (message: string, savedRole: RoleRecord) => void;
  onReloadRequired: () => void;
}

const STEP_TITLES: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: 'Details & reach',
  2: 'Modules',
  3: 'Permissions',
  4: 'Affected staff',
  5: 'Review & save',
};

function buildInitialDraft(
  mode: 'create' | 'edit' | 'duplicate',
  sourceRole: RoleRecord | null | undefined,
  existingRoles: RoleRecord[],
  allRolePermissions: RolePermissionRecord[],
  permissionsCatalog: PermissionRecord[],
): RoleWizardDraft {
  if ((mode === 'edit' || mode === 'duplicate') && sourceRole) {
    const srcPerms = allRolePermissions.filter((rp) => rp.role_id === sourceRole.id);
    const permById = new Map(permissionsCatalog.map((p) => [p.id, p]));
    const modSet = new Set<string>();
    const perms: SelectedPermission[] = [];
    for (const rp of srcPerms) {
      const meta = permById.get(rp.permission_id);
      if (!meta || meta.is_blocked) continue;
      modSet.add(meta.module_id);
      perms.push({ permissionId: rp.permission_id, reason: rp.reason ?? '' });
    }
    return {
      name:
        mode === 'duplicate'
          ? buildDuplicateRoleName(sourceRole.name, existingRoles.map((r) => r.name))
          : sourceRole.name,
      description: sourceRole.description,
      roleGroup: mode === 'duplicate' ? 'Custom' : sourceRole.role_group,
      licenceRequired: sourceRole.licence_required,
      dataReach: sourceRole.data_reach,
      selectedModules: Array.from(modSet),
      permissions: perms,
      changeReason: mode === 'duplicate' ? `Copied permissions from ${sourceRole.name}` : '',
    };
  }
  return {
    name: '',
    description: '',
    roleGroup: 'Custom',
    licenceRequired: false,
    dataReach: 'own_department',
    selectedModules: ['overview'],
    permissions: [{ permissionId: 'overview.view', reason: '' }],
    changeReason: '',
  };
}

export default function RoleWizardModal({
  mode,
  hospitalId,
  sourceRole,
  existingRoles,
  permissionsCatalog,
  allRolePermissions,
  staffRoles,
  staff,
  catalogue,
  enabledModuleIds,
  onClose,
  onSaved,
  onReloadRequired,
}: RoleWizardModalProps) {
  const initialDraft = useMemo(
    () => buildInitialDraft(mode, sourceRole, existingRoles, allRolePermissions, permissionsCatalog),
    [mode, sourceRole, existingRoles, allRolePermissions, permissionsCatalog],
  );
  const initialJson = useMemo(() => JSON.stringify(initialDraft), [initialDraft]);

  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [draft, setDraft] = useState<RoleWizardDraft>(initialDraft);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [conflictDetected, setConflictDetected] = useState(false);
  const [saving, setSaving] = useState(false);

  const [activePermModule, setActivePermModule] = useState<string>(
    initialDraft.selectedModules[0] ?? 'overview',
  );
  const [permSearch, setPermSearch] = useState('');
  const [autoNote, setAutoNote] = useState<string | null>(null);
  const [moduleSearch, setModuleSearch] = useState('');

  // In-app sensitive permission justification modal
  const [sensitivePrompt, setSensitivePrompt] = useState<{
    permission: PermissionRecord;
    reason: string;
    error: string | null;
  } | null>(null);

  // In-app unsaved changes dialog (Keep editing / Discard — NO browser popup!)
  const [showUnsaved, setShowUnsaved] = useState(false);

  const isDirty = JSON.stringify(draft) !== initialJson;
  const isEditingCore = mode === 'edit' && Boolean(sourceRole?.is_core);

  const permById = useMemo(
    () => new Map(permissionsCatalog.map((p) => [p.id, p])),
    [permissionsCatalog],
  );

  // Modules that have permissions in DB
  const availableModules = useMemo(() => {
    const modIdsWithPerms = new Set(permissionsCatalog.map((p) => p.module_id));
    const catById = new Map(catalogue.map((m) => [m.id, m]));
    return Array.from(modIdsWithPerms).map((id) => {
      const cat = catById.get(id);
      const perms = permissionsCatalog.filter((p) => p.module_id === id);
      const isSwitchedOff = !cat?.is_core && enabledModuleIds.size > 0 && !enabledModuleIds.has(id);
      return {
        id,
        name: cat?.name ?? id.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
        group: cat?.group_name ?? 'Other',
        description: cat?.description ?? '',
        isCore: Boolean(cat?.is_core),
        isSwitchedOff,
        permissions: perms,
      };
    });
  }, [permissionsCatalog, catalogue, enabledModuleIds]);

  // Affected staff (only for edit mode — duplicate copies permissions, NOT staff!)
  const affectedStaff = useMemo(() => {
    if (mode !== 'edit' || !sourceRole) return [];
    const activeIds = new Set(
      staffRoles
        .filter((a) => a.role_id === sourceRole.id && isAssignmentActive(a))
        .map((a) => a.staff_directory_id),
    );
    return staff.filter((s) => activeIds.has(s.id));
  }, [mode, sourceRole, staffRoles, staff]);

  const requestClose = () => {
    if (saving) return;
    if (isDirty) {
      setShowUnsaved(true);
      return;
    }
    onClose();
  };

  const handleToggleModule = (modId: string) => {
    setErrors((e) => ({ ...e, modules: '' }));
    setDraft((prev) => {
      const exists = prev.selectedModules.includes(modId);
      if (exists) {
        const nextMods = prev.selectedModules.filter((m) => m !== modId);
        const modPermIds = new Set(
          permissionsCatalog.filter((p) => p.module_id === modId).map((p) => p.id),
        );
        const nextPerms = prev.permissions.filter((p) => !modPermIds.has(p.permissionId));
        if (activePermModule === modId && nextMods.length > 0) {
          setActivePermModule(nextMods[0]);
        }
        return { ...prev, selectedModules: nextMods, permissions: nextPerms };
      }
      const nextMods = [...prev.selectedModules, modId];
      // Automatically tick "View" when adding a module so every chosen module starts valid
      const viewPerm = permissionsCatalog.find(
        (p) => p.module_id === modId && p.action === 'view' && !p.is_blocked,
      );
      const nextPerms =
        viewPerm && !prev.permissions.some((p) => p.permissionId === viewPerm.id)
          ? [...prev.permissions, { permissionId: viewPerm.id, reason: '' }]
          : prev.permissions;
      setActivePermModule(modId);
      return { ...prev, selectedModules: nextMods, permissions: nextPerms };
    });
  };

  const handleTogglePermission = (perm: PermissionRecord, nextChecked: boolean) => {
    setAutoNote(null);
    setErrors((e) => ({ ...e, permissions: '' }));
    if (perm.is_blocked) {
      setAutoNote('This action is permanently blocked and cannot be granted to any role.');
      return;
    }
    if (
      nextChecked &&
      !draft.licenceRequired &&
      (perm.id === 'medical_records.diagnose' || perm.id === 'medical_records.prescribe')
    ) {
      setAutoNote('Diagnose and Prescribe require a role with a clinical licence. Turn on "Licence required" in Step 1 first.');
      return;
    }
    if (nextChecked && perm.is_sensitive) {
      const existing = draft.permissions.find((p) => p.permissionId === perm.id);
      setSensitivePrompt({
        permission: perm,
        reason: existing?.reason ?? '',
        error: null,
      });
      return;
    }
    setDraft((prev) => {
      const res = togglePermissionWithViewRule({
        current: prev.permissions,
        permission: perm,
        allPermissions: permissionsCatalog,
        checked: nextChecked,
      });
      if (res.note) setAutoNote(res.note);
      return { ...prev, permissions: res.next };
    });
  };

  const confirmSensitiveAllow = () => {
    if (!sensitivePrompt) return;
    if (sensitivePrompt.reason.trim().length < 5) {
      setSensitivePrompt({
        ...sensitivePrompt,
        error: 'Please write a short reason (at least 5 characters) explaining why this is needed.',
      });
      return;
    }
    const { permission, reason } = sensitivePrompt;
    setDraft((prev) => {
      const res = togglePermissionWithViewRule({
        current: prev.permissions,
        permission,
        allPermissions: permissionsCatalog,
        checked: true,
        reason: reason.trim(),
      });
      if (res.note) setAutoNote(res.note);
      return { ...prev, permissions: res.next };
    });
    setSensitivePrompt(null);
  };

  const handleSelectRecommended = (modId: string) => {
    const recIds = getRecommendedPermissionsForModule(
      modId,
      permissionsCatalog,
      sourceRole?.slug,
    );
    const modPermSet = new Set(
      permissionsCatalog.filter((p) => p.module_id === modId).map((p) => p.id),
    );
    setDraft((prev) => {
      const kept = prev.permissions.filter((p) => !modPermSet.has(p.permissionId));
      const added = recIds.map((id) => {
        const prevEntry = prev.permissions.find((p) => p.permissionId === id);
        return { permissionId: id, reason: prevEntry?.reason ?? '' };
      });
      return { ...prev, permissions: [...kept, ...added] };
    });
    setAutoNote('Recommended actions applied for this module.');
  };

  const handleClearModule = (modId: string) => {
    const modPermSet = new Set(
      permissionsCatalog.filter((p) => p.module_id === modId).map((p) => p.id),
    );
    setDraft((prev) => ({
      ...prev,
      permissions: prev.permissions.filter((p) => !modPermSet.has(p.permissionId)),
    }));
    setAutoNote('Module cleared. Remember each chosen module needs at least View before continuing.');
  };

  const goNext = () => {
    setSubmitError(null);
    const stepErrs = validateRoleWizardStep({
      step,
      draft,
      existingRoles,
      editingRoleId: mode === 'edit' ? sourceRole?.id : null,
      allPermissions: permissionsCatalog,
    });
    if (Object.keys(stepErrs).length > 0) {
      setErrors(stepErrs);
      return;
    }
    setErrors({});
    if (step === 2 && !draft.selectedModules.includes(activePermModule)) {
      setActivePermModule(draft.selectedModules[0] ?? 'overview');
    }
    if (step < 5) setStep((s) => (s + 1) as 1 | 2 | 3 | 4 | 5);
  };

  const handleSave = async () => {
    setSubmitError(null);
    setConflictDetected(false);
    const allErrs = validateRoleWizardStep({
      step: 5,
      draft,
      existingRoles,
      editingRoleId: mode === 'edit' ? sourceRole?.id : null,
      allPermissions: permissionsCatalog,
    });
    if (Object.keys(allErrs).length > 0) {
      setErrors(allErrs);
      return;
    }

    setSaving(true);
    try {
      const payloadPerms = draft.permissions.map((p) => ({
        permissionId: p.permissionId,
        reason: p.reason.trim() || null,
      }));
      if (mode === 'edit' && sourceRole) {
        const res = await updateRole({
          hospitalId,
          roleId: sourceRole.id,
          expectedVersion: sourceRole.version,
          name: draft.name.trim(),
          description: draft.description.trim(),
          roleGroup: draft.roleGroup,
          licenceRequired: draft.licenceRequired,
          dataReach: draft.dataReach,
          permissions: payloadPerms,
          reason: draft.changeReason.trim() || 'Updated role permissions',
        });
        onSaved(`Role "${res.role.name}" updated. Changes apply immediately to logged-in staff.`, res.role);
      } else {
        const res = await createRole({
          hospitalId,
          name: draft.name.trim(),
          description: draft.description.trim(),
          roleGroup: draft.roleGroup,
          licenceRequired: draft.licenceRequired,
          dataReach: draft.dataReach,
          permissions: payloadPerms,
          reason:
            draft.changeReason.trim() ||
            (mode === 'duplicate' && sourceRole
              ? `Duplicated permissions from ${sourceRole.name}`
              : 'Created custom role'),
        });
        onSaved(`Role "${res.role.name}" created and added at the top of the list.`, res.role);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Could not save role.';
      const status = (e as Error & { status?: number })?.status;
      setSubmitError(msg);
      if (status === 409 || msg.toLowerCase().includes('another administrator')) {
        setConflictDetected(true);
      }
    } finally {
      setSaving(false);
    }
  };

  const selectedModObjects = availableModules.filter((m) => draft.selectedModules.includes(m.id));
  const currentModObj = selectedModObjects.find((m) => m.id === activePermModule) ?? selectedModObjects[0];
  const filteredPerms = (currentModObj?.permissions ?? []).filter((p) => {
    const q = permSearch.trim().toLowerCase();
    if (!q) return true;
    return p.label.toLowerCase().includes(q) || p.description.toLowerCase().includes(q) || p.action.toLowerCase().includes(q);
  });

  const filteredAllModules = availableModules.filter((m) => {
    const q = moduleSearch.trim().toLowerCase();
    if (!q) return true;
    return m.name.toLowerCase().includes(q) || m.group.toLowerCase().includes(q);
  });

  const selectedPermMap = new Map(draft.permissions.map((p) => [p.permissionId, p]));
  const sensitiveGranted = draft.permissions
    .map((sp) => ({ sp, meta: permById.get(sp.permissionId) }))
    .filter((x): x is { sp: SelectedPermission; meta: PermissionRecord } => Boolean(x.meta?.is_sensitive));

  const title =
    mode === 'edit'
      ? `Edit role · ${sourceRole?.name ?? ''}`
      : mode === 'duplicate'
        ? `Duplicate role · ${sourceRole?.name ?? ''}`
        : 'Create role';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#16132b]/55 p-3 backdrop-blur-[2px] sm:p-5"
      onClick={requestClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-[12px] border border-[#e2dff0] bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#ece9f6] bg-white px-6 py-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#582BE8]">
              Step {step} of 5 · {STEP_TITLES[step]}
            </p>
            <h2 className="text-lg font-bold text-[#16132b]">{title}</h2>
          </div>
          <button
            type="button"
            onClick={requestClose}
            aria-label="Close role editor"
            className="rounded-lg p-2 text-[#64748B] transition hover:bg-[#F8F9FD] hover:text-[#16132b]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Progress Bar */}
        <div className="grid grid-cols-5 border-b border-[#ece9f6] bg-[#F8F9FD] px-4 py-2.5">
          {([1, 2, 3, 4, 5] as const).map((n) => {
            const done = n < step;
            const active = n === step;
            return (
              <button
                key={n}
                type="button"
                onClick={() => {
                  if (n < step) setStep(n);
                }}
                className={`flex items-center gap-2 rounded-lg px-2 py-1 text-left text-xs transition ${
                  active
                    ? 'bg-[#EEECFE] font-semibold text-[#582BE8]'
                    : done
                      ? 'cursor-pointer font-medium text-[#15803D] hover:bg-white'
                      : 'cursor-default text-[#64748B]'
                }`}
              >
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                    active
                      ? 'bg-[#582BE8] text-white'
                      : done
                        ? 'bg-[#15803D] text-white'
                        : 'bg-[#e2e8f0] text-[#64748B]'
                  }`}
                >
                  {done ? <Check className="h-3 w-3" /> : n}
                </span>
                <span className="hidden truncate sm:inline">{STEP_TITLES[n]}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto bg-[#F8F9FD] p-5 sm:p-6">
          {submitError && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[#fecaca] bg-[#fef2f2] px-4 py-3 text-xs text-[#DC2626]">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span className="font-medium">{submitError}</span>
              </div>
              {conflictDetected && (
                <button
                  type="button"
                  onClick={onReloadRequired}
                  className="rounded-lg bg-[#DC2626] px-3 py-1.5 font-semibold text-white hover:bg-[#b91c1c]"
                >
                  Reload latest roles
                </button>
              )}
            </div>
          )}

          {/* STEP 1: DETAILS */}
          {step === 1 && (
            <div className="grid gap-5 rounded-[12px] border border-[#e5e0f4] bg-white p-6 md:grid-cols-2">
              <div className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#16132b]">
                    Role name <span className="text-[#DC2626]">*</span>
                  </label>
                  <input
                    type="text"
                    value={draft.name}
                    disabled={isEditingCore}
                    maxLength={40}
                    placeholder="e.g. Triage Lead, Ward Clerk"
                    onChange={(e) => {
                      setDraft((d) => ({ ...d, name: e.target.value }));
                      setErrors((er) => ({ ...er, name: '' }));
                    }}
                    className={`w-full rounded-[10px] border px-3.5 py-2.5 text-sm outline-none transition ${
                      errors.name
                        ? 'border-[#DC2626] focus:ring-2 focus:ring-[#DC2626]/20'
                        : 'border-[#d7d2ea] focus:border-[#582BE8] focus:ring-2 focus:ring-[#582BE8]/15'
                    } ${isEditingCore ? 'bg-[#f1f5f9] text-[#64748B]' : 'bg-white'}`}
                  />
                  <div className="mt-1 flex justify-between text-[11px]">
                    <span className="text-[#DC2626]">{errors.name || (isEditingCore ? 'Core role names cannot be changed.' : '')}</span>
                    <span className="text-[#64748B]">{draft.name.trim().length}/40</span>
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#16132b]">
                    Description <span className="text-[#DC2626]">*</span>
                  </label>
                  <textarea
                    rows={3}
                    maxLength={200}
                    value={draft.description}
                    placeholder="Explain what staff with this role do in daily hospital work (10–200 characters)."
                    onChange={(e) => {
                      setDraft((d) => ({ ...d, description: e.target.value }));
                      setErrors((er) => ({ ...er, description: '' }));
                    }}
                    className={`w-full rounded-[10px] border px-3.5 py-2.5 text-sm outline-none transition ${
                      errors.description
                        ? 'border-[#DC2626] focus:ring-2 focus:ring-[#DC2626]/20'
                        : 'border-[#d7d2ea] focus:border-[#582BE8] focus:ring-2 focus:ring-[#582BE8]/15'
                    }`}
                  />
                  <div className="mt-1 flex justify-between text-[11px]">
                    <span className="text-[#DC2626]">{errors.description || ''}</span>
                    <span className="text-[#64748B]">{draft.description.trim().length}/200</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-[#16132b]">Group</label>
                    <select
                      value={draft.roleGroup}
                      onChange={(e) => setDraft((d) => ({ ...d, roleGroup: e.target.value }))}
                      className="w-full rounded-[10px] border border-[#d7d2ea] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#582BE8]"
                    >
                      {ROLE_GROUPS.map((g) => (
                        <option key={g} value={g}>{g}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-[#16132b]">Licence required</label>
                    <div className="grid grid-cols-2 gap-2">
                      {([true, false] as const).map((val) => {
                        const active = draft.licenceRequired === val;
                        return (
                          <button
                            key={String(val)}
                            type="button"
                            onClick={() =>
                              setDraft((d) => ({
                                ...d,
                                licenceRequired: val,
                                permissions: val
                                  ? d.permissions
                                  : d.permissions.filter(
                                      (p) =>
                                        p.permissionId !== 'medical_records.diagnose' &&
                                        p.permissionId !== 'medical_records.prescribe',
                                    ),
                              }))
                            }
                            className={`rounded-[10px] border py-2.5 text-xs font-semibold transition ${
                              active
                                ? 'border-[#582BE8] bg-[#EEECFE] text-[#582BE8]'
                                : 'border-[#d7d2ea] bg-white text-[#64748B] hover:bg-[#F8F9FD]'
                            }`}
                          >
                            {val ? 'Yes' : 'No'}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <label className="mb-2 block text-xs font-semibold text-[#16132b]">
                  Data reach <span className="text-[#DC2626]">*</span>
                </label>
                <p className="mb-3 text-xs text-[#64748B]">
                  Choose how wide a slice of hospital records staff with this role can view.
                </p>
                <div className="space-y-2.5">
                  {DATA_REACH_OPTIONS.map((opt) => {
                    const active = draft.dataReach === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setDraft((d) => ({ ...d, dataReach: opt.value as DataReach }))}
                        className={`flex w-full items-start gap-3 rounded-[12px] border p-3.5 text-left transition ${
                          active
                            ? 'border-[#582BE8] bg-[#EEECFE]'
                            : 'border-[#e5e0f4] bg-white hover:bg-[#F8F9FD]'
                        }`}
                      >
                        <span
                          className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 ${
                            active ? 'border-[#582BE8]' : 'border-[#cbd5e1]'
                          }`}
                        >
                          {active && <span className="h-2 w-2 rounded-full bg-[#582BE8]" />}
                        </span>
                        <div>
                          <p className="text-sm font-semibold text-[#16132b]">{opt.label}</p>
                          <p className="text-xs text-[#64748B]">{opt.example}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
                {errors.dataReach && <p className="mt-1 text-xs text-[#DC2626]">{errors.dataReach}</p>}
              </div>
            </div>
          )}

          {/* STEP 2: MODULES */}
          {step === 2 && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[#e5e0f4] bg-white p-4">
                <div>
                  <h3 className="text-sm font-bold text-[#16132b]">Choose modules this role can use</h3>
                  <p className="text-xs text-[#64748B]">
                    At least one module is required. Modules switched off by the hospital keep saved permissions inactive.
                  </p>
                </div>
                <div className="relative">
                  <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[#64748B]" />
                  <input
                    value={moduleSearch}
                    onChange={(e) => setModuleSearch(e.target.value)}
                    placeholder="Filter modules…"
                    className="rounded-[10px] border border-[#d7d2ea] bg-[#F8F9FD] py-2 pr-3 pl-9 text-xs outline-none focus:border-[#582BE8]"
                  />
                </div>
              </div>

              {errors.modules && (
                <div className="rounded-[12px] border border-[#fecaca] bg-[#fef2f2] px-4 py-2.5 text-xs font-medium text-[#DC2626]">
                  {errors.modules}
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {filteredAllModules.map((mod) => {
                  const selected = draft.selectedModules.includes(mod.id);
                  const count = mod.permissions.filter((p) => selectedPermMap.has(p.id)).length;
                  return (
                    <button
                      key={mod.id}
                      type="button"
                      onClick={() => handleToggleModule(mod.id)}
                      className={`flex flex-col items-start rounded-[12px] border p-4 text-left transition ${
                        selected
                          ? 'border-[#582BE8] bg-[#EEECFE] shadow-sm'
                          : 'border-[#e5e0f4] bg-white hover:border-[#c9bff2]'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="text-sm font-bold text-[#16132b]">{mod.name}</span>
                        <span
                          className={`flex h-5 w-5 items-center justify-center rounded-md border ${
                            selected ? 'border-[#582BE8] bg-[#582BE8] text-white' : 'border-[#cbd5e1] bg-white'
                          }`}
                        >
                          {selected && <Check className="h-3.5 w-3.5" />}
                        </span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs text-[#64748B]">{mod.description || mod.group}</p>
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-white px-2.5 py-0.5 text-[10px] font-semibold text-[#64748B] ring-1 ring-[#e2dff0]">
                          {count}/{mod.permissions.length} actions
                        </span>
                        {mod.isSwitchedOff && (
                          <span className="rounded-full bg-[#fff7ed] px-2 py-0.5 text-[10px] font-semibold text-[#C2410C] ring-1 ring-[#fed7aa]">
                            Switched off (kept)
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* STEP 3: PERMISSION SCREEN */}
          {step === 3 && (
            <div className="space-y-3">
              {errors.permissions && (
                <div className="rounded-[12px] border border-[#fecaca] bg-[#fef2f2] px-4 py-2.5 text-xs font-medium text-[#DC2626]">
                  {errors.permissions}
                </div>
              )}
              {autoNote && (
                <div className="flex items-center gap-2 rounded-[12px] border border-[#ddd5fa] bg-[#EEECFE] px-4 py-2.5 text-xs font-medium text-[#4419C6]">
                  <Sparkles className="h-4 w-4 shrink-0" />
                  <span>{autoNote}</span>
                </div>
              )}

              <div className="grid min-h-[420px] gap-4 lg:grid-cols-[260px_1fr]">
                {/* Left: module list with counts like "Outpatient 4/8" */}
                <div className="overflow-hidden rounded-[12px] border border-[#e5e0f4] bg-white">
                  <div className="border-b border-[#ece9f6] px-4 py-3 text-xs font-bold uppercase tracking-wider text-[#64748B]">
                    Modules ({selectedModObjects.length})
                  </div>
                  <div className="max-h-[400px] divide-y divide-[#f2effa] overflow-y-auto">
                    {selectedModObjects.map((mod) => {
                      const tickedCount = mod.permissions.filter((p) => selectedPermMap.has(p.id)).length;
                      const totalCount = mod.permissions.length;
                      const isActive = currentModObj?.id === mod.id;
                      const hasView = mod.permissions.some(
                        (p) => p.action === 'view' && selectedPermMap.has(p.id),
                      );
                      return (
                        <button
                          key={mod.id}
                          type="button"
                          onClick={() => {
                            setActivePermModule(mod.id);
                            setPermSearch('');
                          }}
                          className={`flex w-full items-center justify-between px-4 py-3 text-left text-sm transition ${
                            isActive
                              ? 'bg-[#EEECFE] font-semibold text-[#582BE8]'
                              : 'text-[#16132b] hover:bg-[#F8F9FD]'
                          }`}
                        >
                          <div className="min-w-0 pr-2">
                            <p className="truncate">{mod.name}</p>
                            {mod.isSwitchedOff && (
                              <span className="text-[10px] font-semibold text-[#C2410C]">Module off (kept)</span>
                            )}
                            {!hasView && (
                              <span className="block text-[10px] font-semibold text-[#DC2626]">Needs View</span>
                            )}
                          </div>
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${
                              isActive
                                ? 'bg-[#582BE8] text-white'
                                : 'bg-[#F8F9FD] text-[#64748B]'
                            }`}
                          >
                            {tickedCount}/{totalCount}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Right: actions for selected module */}
                <div className="flex flex-col overflow-hidden rounded-[12px] border border-[#e5e0f4] bg-white">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ece9f6] px-5 py-3.5">
                    <div>
                      <h3 className="text-sm font-bold text-[#16132b]">{currentModObj?.name}</h3>
                      <p className="text-[11px] text-[#64748B]">
                        Ticking Edit or any action auto-ticks View. Red shield actions require a written reason.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative">
                        <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-[#64748B]" />
                        <input
                          value={permSearch}
                          onChange={(e) => setPermSearch(e.target.value)}
                          placeholder="Search actions"
                          className="w-40 rounded-lg border border-[#d7d2ea] bg-[#F8F9FD] py-1.5 pr-2.5 pl-8 text-xs outline-none focus:border-[#582BE8]"
                        />
                      </div>
                      {currentModObj && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleSelectRecommended(currentModObj.id)}
                            className="rounded-lg border border-[#d8d0fc] bg-[#EEECFE] px-2.5 py-1.5 text-xs font-semibold text-[#582BE8] hover:bg-[#e1dcfe]"
                          >
                            Select recommended
                          </button>
                          <button
                            type="button"
                            onClick={() => handleClearModule(currentModObj.id)}
                            className="rounded-lg border border-[#e2dff0] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#64748B] hover:bg-[#F8F9FD]"
                          >
                            Clear module
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex-1 divide-y divide-[#f2effa] overflow-y-auto p-2">
                    {filteredPerms.length === 0 ? (
                      <p className="p-6 text-center text-xs text-[#64748B]">No actions match your search.</p>
                    ) : (
                      filteredPerms.map((perm) => {
                        const selected = selectedPermMap.get(perm.id);
                        const checked = Boolean(selected);
                        const isAdminLockout =
                          sourceRole?.slug === 'hospital_admin' &&
                          (perm.id === 'roles_permissions.view' || perm.id === 'roles_permissions.manage');
                        const needsLicenceBlocked =
                          !draft.licenceRequired &&
                          (perm.id === 'medical_records.diagnose' || perm.id === 'medical_records.prescribe');

                        return (
                          <label
                            key={perm.id}
                            className={`flex cursor-pointer items-start gap-3.5 rounded-[10px] p-3.5 transition ${
                              perm.is_blocked || needsLicenceBlocked
                                ? 'cursor-not-allowed bg-[#f8fafc] opacity-70'
                                : checked
                                  ? 'bg-[#EEECFE]/55'
                                  : 'hover:bg-[#F8F9FD]'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={perm.is_blocked || needsLicenceBlocked || (mode === 'edit' && isAdminLockout)}
                              onChange={(e) => handleTogglePermission(perm, e.target.checked)}
                              className="mt-1 h-4 w-4 rounded accent-[#582BE8]"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-semibold text-[#16132b]">{perm.label}</span>
                                <span className="rounded bg-[#f1f5f9] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[#64748B]">
                                  {perm.action}
                                </span>
                                {needsLicenceBlocked && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-[#fef2f2] px-2 py-0.5 text-[10px] font-semibold text-[#DC2626] ring-1 ring-[#fecaca]">
                                    <Lock className="h-3 w-3" /> Requires clinical licence
                                  </span>
                                )}
                                {perm.is_sensitive && !perm.is_blocked && (
                                  <span
                                    title="Sensitive permission — requires reason"
                                    className="inline-flex items-center gap-1 rounded-full bg-[#fef2f2] px-2 py-0.5 text-[10px] font-semibold text-[#DC2626] ring-1 ring-[#fecaca]"
                                  >
                                    <ShieldAlert className="h-3 w-3 text-[#DC2626]" />
                                    Sensitive
                                  </span>
                                )}
                                {perm.is_blocked && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-[#f1f5f9] px-2 py-0.5 text-[10px] font-semibold text-[#64748B]">
                                    <Lock className="h-3 w-3" /> Permanently blocked
                                  </span>
                                )}
                                {mode === 'edit' && isAdminLockout && (
                                  <span className="text-[10px] font-semibold text-[#582BE8]">Required for Admin</span>
                                )}
                              </div>
                              <p className="mt-0.5 text-xs text-[#64748B]">{perm.description}</p>
                              {checked && perm.is_sensitive && selected?.reason && (
                                <p className="mt-1.5 rounded-lg border border-[#fecaca] bg-white px-2.5 py-1.5 text-[11px] text-[#7f1d1d]">
                                  <strong>Reason:</strong> {selected.reason}
                                </p>
                              )}
                            </div>
                          </label>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 4: AFFECTED STAFF */}
          {step === 4 && (
            <div className="space-y-4">
              <div className="rounded-[12px] border border-[#e5e0f4] bg-white p-6">
                {mode === 'edit' ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="text-base font-bold text-[#16132b]">
                          {affectedStaff.length} staff member{affectedStaff.length === 1 ? '' : 's'} will be affected
                        </h3>
                        <p className="mt-0.5 text-xs text-[#64748B]">
                          Saving updates their access immediately, including users who are logged in right now.
                        </p>
                      </div>
                      <span className="rounded-full bg-[#EEECFE] px-3 py-1 text-xs font-bold text-[#582BE8]">
                        Version {sourceRole?.version ?? 1} → {(sourceRole?.version ?? 1) + 1}
                      </span>
                    </div>

                    {affectedStaff.length === 0 ? (
                      <div className="mt-4 rounded-[12px] bg-[#F8F9FD] p-5 text-xs text-[#64748B]">
                        No active staff currently hold this role.
                      </div>
                    ) : (
                      <div className="mt-4 divide-y divide-[#f2effa] overflow-hidden rounded-[12px] border border-[#ece9f6]">
                        {affectedStaff.map((s) => {
                          const expired = draft.licenceRequired && isLicenceExpired(s.licence_expiry_date);
                          return (
                            <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                              <div>
                                <p className="font-semibold text-[#16132b]">{s.full_name}</p>
                                <p className="text-xs text-[#64748B]">
                                  {s.staff_code ?? '—'} · {s.department_id ?? 'No department'}
                                </p>
                              </div>
                              {expired && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-[#fff7ed] px-2.5 py-1 text-xs font-semibold text-[#C2410C] ring-1 ring-[#fed7aa]">
                                  <AlertTriangle className="h-3.5 w-3.5" />
                                  Licence expired ({s.licence_expiry_date?.slice(0, 10)})
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                ) : (
                  <div className="rounded-[12px] bg-[#F8F9FD] p-5">
                    <h3 className="text-sm font-bold text-[#16132b]">0 staff assigned yet</h3>
                    <p className="mt-1 text-xs text-[#64748B]">
                      {mode === 'duplicate'
                        ? `Duplicating copies permissions from "${sourceRole?.name ?? 'source role'}", not staff members.`
                        : 'After saving, assign staff to this role from View staff or the Users module.'}
                    </p>
                  </div>
                )}

                <div className="mt-5">
                  <label className="mb-1.5 block text-xs font-semibold text-[#16132b]">
                    Audit note / reason for this {mode === 'edit' ? 'change' : 'role'} (optional)
                  </label>
                  <input
                    type="text"
                    value={draft.changeReason}
                    onChange={(e) => setDraft((d) => ({ ...d, changeReason: e.target.value }))}
                    placeholder="e.g. Adjusted triage permissions for weekend shift coverage"
                    className="w-full rounded-[10px] border border-[#d7d2ea] px-3.5 py-2.5 text-sm outline-none focus:border-[#582BE8]"
                  />
                </div>
              </div>
            </div>
          )}

          {/* STEP 5: REVIEW & SAVE */}
          {step === 5 && (
            <div className="space-y-4 rounded-[12px] border border-[#e5e0f4] bg-white p-6">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-[12px] bg-[#F8F9FD] p-3.5">
                  <p className="text-[11px] font-semibold uppercase text-[#64748B]">Role name</p>
                  <p className="mt-1 text-sm font-bold text-[#16132b]">{draft.name}</p>
                </div>
                <div className="rounded-[12px] bg-[#F8F9FD] p-3.5">
                  <p className="text-[11px] font-semibold uppercase text-[#64748B]">Group</p>
                  <p className="mt-1 text-sm font-bold text-[#16132b]">{draft.roleGroup}</p>
                </div>
                <div className="rounded-[12px] bg-[#F8F9FD] p-3.5">
                  <p className="text-[11px] font-semibold uppercase text-[#64748B]">Data reach</p>
                  <p className="mt-1 text-sm font-bold text-[#16132b]">{DATA_REACH_LABELS[draft.dataReach]}</p>
                </div>
                <div className="rounded-[12px] bg-[#F8F9FD] p-3.5">
                  <p className="text-[11px] font-semibold uppercase text-[#64748B]">Licence required</p>
                  <p className="mt-1 text-sm font-bold text-[#16132b]">{draft.licenceRequired ? 'Yes' : 'No'}</p>
                </div>
              </div>

              <div className="rounded-[12px] border border-[#ece9f6] p-4">
                <p className="text-xs font-semibold text-[#64748B]">Description</p>
                <p className="mt-1 text-sm text-[#16132b]">{draft.description}</p>
              </div>

              <div>
                <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#64748B]">
                  Granted permissions ({draft.permissions.length} across {selectedModObjects.length} modules)
                </h4>
                <div className="flex flex-wrap gap-2">
                  {selectedModObjects.map((m) => {
                    const count = m.permissions.filter((p) => selectedPermMap.has(p.id)).length;
                    return (
                      <span
                        key={m.id}
                        className="rounded-full bg-[#EEECFE] px-3 py-1 text-xs font-semibold text-[#582BE8]"
                      >
                        {m.name}: {count}/{m.permissions.length}
                      </span>
                    );
                  })}
                </div>
              </div>

              {sensitiveGranted.length > 0 && (
                <div className="rounded-[12px] border border-[#fecaca] bg-[#fef2f2] p-4">
                  <h4 className="flex items-center gap-1.5 text-xs font-bold text-[#DC2626]">
                    <ShieldAlert className="h-4 w-4" />
                    Sensitive actions granted ({sensitiveGranted.length})
                  </h4>
                  <ul className="mt-2 space-y-1.5 text-xs text-[#7f1d1d]">
                    {sensitiveGranted.map(({ sp, meta }) => (
                      <li key={meta.id}>
                        <strong>{meta.label}:</strong> {sp.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {Object.keys(errors).length > 0 && (
                <div className="rounded-[12px] border border-[#fecaca] bg-[#fef2f2] p-3 text-xs text-[#DC2626]">
                  {Object.values(errors).filter(Boolean).join(' ')}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-[#ece9f6] bg-white px-6 py-4">
          <button
            type="button"
            disabled={saving}
            onClick={() => (step === 1 ? requestClose() : setStep((s) => (s - 1) as 1 | 2 | 3 | 4 | 5))}
            className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#d7d2ea] bg-white px-4 py-2 text-sm font-semibold text-[#16132b] transition hover:bg-[#F8F9FD]"
          >
            <ChevronLeft className="h-4 w-4" />
            {step === 1 ? 'Cancel' : 'Back'}
          </button>

          {step < 5 ? (
            <button
              type="button"
              onClick={goNext}
              className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#582BE8] px-5 py-2 text-sm font-semibold text-white transition hover:bg-[#4419C6]"
            >
              Next
              <ChevronRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="inline-flex items-center gap-2 rounded-[10px] bg-[#582BE8] px-6 py-2 text-sm font-semibold text-white transition hover:bg-[#4419C6] disabled:opacity-60"
            >
              <Check className="h-4 w-4" />
              {saving ? 'Saving…' : mode === 'edit' ? 'Save changes' : 'Save role'}
            </button>
          )}
        </div>
      </div>

      {/* Sensitive Permission Justification Box (Cancel / Allow) */}
      {sensitivePrompt && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-[#16132b]/60 p-4"
          onClick={() => setSensitivePrompt(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md rounded-[12px] border border-[#fecaca] bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#fef2f2] text-[#DC2626]">
                <ShieldAlert className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#16132b]">Sensitive permission</h3>
                <p className="mt-1 text-sm text-[#334155]">
                  {sensitiveWarningQuestion(sensitivePrompt.permission)}
                </p>
              </div>
            </div>
            <textarea
              rows={3}
              autoFocus
              value={sensitivePrompt.reason}
              onChange={(e) =>
                setSensitivePrompt((sp) => (sp ? { ...sp, reason: e.target.value, error: null } : null))
              }
              placeholder="Write why this role needs this access (logged permanently)…"
              className="mt-4 w-full rounded-[10px] border border-[#d7d2ea] px-3.5 py-2.5 text-sm outline-none focus:border-[#DC2626]"
            />
            {sensitivePrompt.error && (
              <p className="mt-1 text-xs font-medium text-[#DC2626]">{sensitivePrompt.error}</p>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSensitivePrompt(null)}
                className="rounded-[10px] border border-[#d7d2ea] px-4 py-2 text-sm font-semibold text-[#64748B] hover:bg-[#F8F9FD]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmSensitiveAllow}
                className="rounded-[10px] bg-[#DC2626] px-5 py-2 text-sm font-semibold text-white hover:bg-[#b91c1c]"
              >
                Allow
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unsaved Changes In-App System Dialog (Keep editing / Discard) */}
      {showUnsaved && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-[#16132b]/60 p-4"
          onClick={() => setShowUnsaved(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md rounded-[12px] border border-[#e5e0f4] bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-[#16132b]">Unsaved changes</h3>
            <p className="mt-2 text-sm text-[#64748B]">
              You have unsaved changes to this role. Do you want to keep editing or discard them?
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowUnsaved(false)}
                className="rounded-[10px] bg-[#582BE8] px-4 py-2 text-sm font-semibold text-white hover:bg-[#4419C6]"
              >
                Keep editing
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowUnsaved(false);
                  onClose();
                }}
                className="rounded-[10px] border border-[#fecaca] bg-[#fef2f2] px-4 py-2 text-sm font-semibold text-[#DC2626] hover:bg-[#fee2e2]"
              >
                Discard
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
