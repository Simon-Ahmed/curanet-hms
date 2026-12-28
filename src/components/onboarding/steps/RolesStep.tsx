import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, KeyRound, ShieldAlert, UserCog, Users } from 'lucide-react';
import { capabilitySet, createId } from '../../../lib/onboarding/defaults';
import {
  CAPABILITY_GROUPS,
  ROLE_SCOPE_OPTIONS,
} from '../../../lib/onboarding/options';
import {
  buildDefaultRolePermissions,
  CLINICAL_MODULE_IDS,
  EMPTY_PERMS,
  FALLBACK_MODULE_CATALOGUE,
  fallbackPlanEntitlement,
  MODULE_ACTIONS,
  type ModuleAction,
} from '../../../lib/modules/catalogue';
import type { RoleTemplate } from '../../../lib/onboarding/types';
import {
  AddButton,
  CheckRow,
  Field,
  RemoveButton,
  SectionCard,
  SelectField,
  TextInput,
  ToggleRow,
} from '../ui';
import type { StepProps } from './StepProps';

const policySingles = [
  { key: 'inviteAndDeactivate', label: 'Invite & deactivate users' },
  { key: 'assignRoles', label: 'Assign roles' },
  { key: 'changeSecurity', label: 'Change security settings' },
] as const;

const policyMultiples = [
  { key: 'viewClinical', label: 'View clinical records' },
  { key: 'viewFinancial', label: 'View financial data' },
  { key: 'orgReports', label: 'View organization reports' },
  { key: 'approvePurchases', label: 'Approve purchases' },
  { key: 'discountsRefunds', label: 'Approve discounts & refunds' },
  { key: 'releaseResults', label: 'Release diagnostic results' },
] as const;

export default function RolesStep({
  config,
  patch,
  errors,
  moduleCatalogue,
  planEntitlement,
}: StepProps) {
  const roles = config.roles;
  const templates = roles.templates;
  const [editingId, setEditingId] = useState<string | null>(templates[0]?.id ?? null);

  const catalogue = moduleCatalogue ?? FALLBACK_MODULE_CATALOGUE;
  const plan = planEntitlement ?? fallbackPlanEntitlement(undefined);
  const availableModules = useMemo(() => {
    const allowed = new Set(plan.allowed_module_ids);
    const enabled = new Set(config.services.selected);
    return catalogue.filter(
      (m) => m.is_core || (m.status === 'ready' && allowed.has(m.id) && enabled.has(m.id)),
    );
  }, [catalogue, config.services.selected, plan.allowed_module_ids]);

  useEffect(() => {
    if (editingId && !templates.some((template) => template.id === editingId)) {
      setEditingId(templates[0]?.id ?? null);
    }
  }, [editingId, templates]);

  const updateTemplate = (id: string, next: Partial<RoleTemplate>) => {
    patch(
      'roles.templates',
      templates.map((template) =>
        template.id === id ? { ...template, ...next } : template,
      ),
    );
  };

  const applyDefaultsToRole = (roleId: string) => {
    const { assignedModules, modulePermissions } = buildDefaultRolePermissions(
      roleId,
      availableModules.map((m) => m.id),
    );
    updateTemplate(roleId, { assignedModules, modulePermissions });
  };

  const toggleRoleModule = (roleId: string, moduleId: string, enabled: boolean) => {
    const tpl = templates.find((item) => item.id === roleId);
    if (!tpl) return;
    const prevAssigned = new Set(tpl.assignedModules ?? Object.keys(tpl.modulePermissions ?? {}));
    const prevMap = { ...(tpl.modulePermissions ?? {}) };
    if (enabled) {
      prevAssigned.add(moduleId);
      prevMap[moduleId] = { ...(prevMap[moduleId] ?? EMPTY_PERMS), view: true };
    } else {
      prevAssigned.delete(moduleId);
      delete prevMap[moduleId];
    }
    updateTemplate(roleId, {
      assignedModules: Array.from(prevAssigned),
      modulePermissions: prevMap,
    });
  };

  const toggleRoleModuleAction = (
    roleId: string,
    moduleId: string,
    action: ModuleAction,
    checked: boolean,
  ) => {
    const tpl = templates.find((item) => item.id === roleId);
    if (!tpl) return;
    const prevMap = { ...(tpl.modulePermissions ?? {}) };
    const current = { ...(prevMap[moduleId] ?? EMPTY_PERMS) };
    current[action] = checked;
    if (action !== 'view' && checked) current.view = true;
    if (action === 'view' && !checked) {
      current.create = false;
      current.edit = false;
      current.approve = false;
      current.export = false;
    }
    prevMap[moduleId] = current;
    const prevAssigned = new Set(tpl.assignedModules ?? Object.keys(prevMap));
    if (current.view) prevAssigned.add(moduleId);
    updateTemplate(roleId, {
      assignedModules: Array.from(prevAssigned),
      modulePermissions: prevMap,
    });
  };

  const updateCapability = (id: string, capability: string, value: boolean) => {
    const template = templates.find((item) => item.id === id);
    if (!template) return;
    updateTemplate(id, {
      capabilities: { ...template.capabilities, [capability]: value },
    });
  };

  const removeTemplate = (id: string) => {
    patch(
      'roles.templates',
      templates.filter((template) => template.id !== id),
    );
    const policy = roles.policy;
    patch(
      'roles.policy',
      Object.fromEntries(
        Object.entries(policy).map(([key, value]) => {
          if (Array.isArray(value)) return [key, value.filter((item) => item !== id)];
          if (typeof value === 'string' && value === id) return [key, ''];
          return [key, value];
        }),
      ),
    );
  };

  const roleOptions = templates.map((template) => ({
    value: template.id,
    label: template.name || 'Unnamed role',
  }));

  return (
    <div className="space-y-5">
      <SectionCard
        title="Role templates"
        description="CuraNet starts with clinical and administrative best practice. Adjust scope and capabilities for your institution."
        icon={<KeyRound className="h-4 w-4" />}
        action={
          <AddButton
            onClick={() => {
              const id = createId('role');
              patch('roles.templates', [
                ...templates,
                {
                  id,
                  name: '',
                  description: '',
                  scope: 'department',
                  capabilities: capabilitySet(),
                  sensitivity: ['custom'],
                  requiresReview: true,
                  clinicalAccessJustified: false,
                },
              ]);
              setEditingId(id);
            }}
          >
            Add custom role
          </AddButton>
        }
      >
        <div className="space-y-2.5">
          {templates.map((template, index) => {
            const expanded = editingId === template.id;
            const enabledCapabilities = Object.values(template.capabilities).filter(Boolean)
              .length;
            return (
              <div
                key={template.id}
                className={`rounded-xl border transition-colors ${
                  expanded
                    ? 'border-teal/35 bg-teal/[0.03]'
                    : 'border-charcoal/10 bg-white/50'
                }`}
              >
                <div className="flex items-start gap-3 p-3.5">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-midnight/[0.06] text-midnight/65">
                    <Users className="h-4 w-4" />
                  </span>
                  <button
                    type="button"
                    className="min-w-0 flex-1 text-left"
                    onClick={() => setEditingId(expanded ? null : template.id)}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-charcoal">
                        {template.name || 'Unnamed role'}
                      </p>
                      <span className="rounded-full bg-midnight/[0.055] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.08em] text-charcoal/45">
                        {template.scope || 'scope'}
                      </span>
                      {template.requiresReview && (
                        <span className="rounded-full bg-gold/20 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.08em] text-[#8a6a2f]">
                          Review
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-charcoal/50">
                      {template.description || 'No description yet.'} ·{' '}
                      {enabledCapabilities} capabilities
                    </p>
                  </button>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setEditingId(expanded ? null : template.id)}
                      className="rounded-lg p-1.5 text-charcoal/40 hover:bg-charcoal/[0.06] hover:text-charcoal"
                      aria-label="Edit role"
                    >
                      <ChevronDown
                        className={`h-4 w-4 transition-transform ${expanded ? 'rotate-180' : ''}`}
                      />
                    </button>
                    {templates.length > 1 && (
                      <RemoveButton
                        label="Remove role"
                        onClick={() => removeTemplate(template.id)}
                      />
                    )}
                  </div>
                </div>

                {expanded && (
                  <div className="border-t border-charcoal/10 p-3.5">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field
                        label="Role name"
                        error={errors[`roles.templates.${index}.name`]}
                      >
                        <TextInput
                          value={template.name}
                          onChange={(event) =>
                            updateTemplate(template.id, { name: event.target.value })
                          }
                          invalid={Boolean(errors[`roles.templates.${index}.name`])}
                        />
                      </Field>
                      <Field
                        label="Scope"
                        error={errors[`roles.templates.${index}.scope`]}
                      >
                        <SelectField
                          value={template.scope}
                          options={[...ROLE_SCOPE_OPTIONS]}
                          onChange={(event) =>
                            updateTemplate(template.id, {
                              scope: event.target.value as RoleTemplate['scope'],
                            })
                          }
                          invalid={Boolean(errors[`roles.templates.${index}.scope`])}
                        />
                      </Field>
                    </div>
                    <div className="mt-3">
                      <Field label="Description">
                        <TextInput
                          value={template.description}
                          onChange={(event) =>
                            updateTemplate(template.id, {
                              description: event.target.value,
                            })
                          }
                          placeholder="What this role is responsible for"
                        />
                      </Field>
                    </div>

                    <div className="mt-4 rounded-xl border border-[#e5e0f4] bg-white p-3.5">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-semibold text-[#16132b]">
                            Assigned Modules & Permissions
                          </p>
                          <p className="text-[11px] text-[#6b6485]">
                            Only modules allowed by your plan and turned on for this hospital appear here.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => applyDefaultsToRole(template.id)}
                          className="rounded-lg border border-[#ddd5fa] bg-[#f4f1fd] px-2.5 py-1 text-[11px] font-semibold text-[#4620c4] hover:bg-[#ebe5fc]"
                        >
                          Apply sensible defaults
                        </button>
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[540px] border-collapse text-left text-xs">
                          <thead>
                            <tr className="border-b border-[#efecf7] text-[10px] uppercase tracking-[0.08em] text-[#7c7696]">
                              <th className="py-2 pr-3">Module</th>
                              <th className="py-2 px-2 text-center">Assigned</th>
                              {MODULE_ACTIONS.map((act) => (
                                <th key={act} className="py-2 px-2 text-center capitalize">{act}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {availableModules.map((mod) => {
                              const assigned = Boolean(
                                (template.assignedModules ?? []).includes(mod.id) ||
                                  template.modulePermissions?.[mod.id]?.view,
                              );
                              const perms = template.modulePermissions?.[mod.id] ?? EMPTY_PERMS;
                              return (
                                <tr key={mod.id} className="border-b border-[#f5f2fb]">
                                  <td className="py-2 pr-3 font-medium text-[#16132b]">
                                    {mod.name}
                                    {mod.is_core && (
                                      <span className="ml-1.5 text-[9px] uppercase text-emerald-700">Core</span>
                                    )}
                                  </td>
                                  <td className="py-2 px-2 text-center">
                                    <input
                                      type="checkbox"
                                      checked={assigned}
                                      onChange={(e) => toggleRoleModule(template.id, mod.id, e.target.checked)}
                                      className="h-3.5 w-3.5 rounded text-[#582BE8]"
                                    />
                                  </td>
                                  {MODULE_ACTIONS.map((act) => (
                                    <td key={act} className="py-2 px-2 text-center">
                                      <input
                                        type="checkbox"
                                        disabled={!assigned}
                                        checked={assigned && Boolean(perms[act])}
                                        onChange={(e) => toggleRoleModuleAction(template.id, mod.id, act, e.target.checked)}
                                        className="h-3.5 w-3.5 rounded text-[#582BE8] disabled:opacity-30"
                                      />
                                    </td>
                                  ))}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      {!['hospital_admin', 'doctor', 'nurse', 'pharmacist', 'lab_technologist'].includes(template.id) &&
                        availableModules.some(
                          (m) =>
                            CLINICAL_MODULE_IDS.has(m.id) &&
                            Boolean(template.modulePermissions?.[m.id]?.view),
                        ) && (
                          <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
                            <strong>Clinical access notice:</strong> This non-clinical role has access to clinical records. Confirm this is operationally justified.
                          </div>
                        )}
                    </div>

                    <div className="mt-4 space-y-3">
                      {CAPABILITY_GROUPS.map((group) => (
                        <div key={group.title}>
                          <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-charcoal/40">
                            {group.title}
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {group.items.map((capability) => {
                              const active = Boolean(
                                template.capabilities[capability.key],
                              );
                              return (
                                <button
                                  key={capability.key}
                                  type="button"
                                  onClick={() =>
                                    updateCapability(
                                      template.id,
                                      capability.key,
                                      !active,
                                    )
                                  }
                                  className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                                    active
                                      ? 'border-teal bg-teal text-white'
                                      : 'border-charcoal/15 bg-white text-charcoal/50'
                                  }`}
                                >
                                  {capability.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>

                    {template.capabilities.manageUsers &&
                      template.capabilities.viewClinical && (
                        <div className="mt-4">
                          <CheckRow
                            label="Justify clinical access for this user administrator"
                            description="This role can both manage users and view clinical records. CuraNet requires a documented operational reason."
                            checked={template.clinicalAccessJustified}
                            onChange={(checked) =>
                              updateTemplate(template.id, {
                                clinicalAccessJustified: checked,
                              })
                            }
                          />
                        </div>
                      )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        {errors['roles.templates'] && (
          <div className="mt-2 flex items-start gap-1.5 text-xs text-[#a74b42]">
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            {errors['roles.templates']}
          </div>
        )}
      </SectionCard>

      <SectionCard
        title="Sensitive controls"
        description="Assign who is accountable for privileged actions. Multiple roles can share reporting visibility."
        icon={<UserCog className="h-4 w-4" />}
      >
        <div className="grid gap-4 sm:grid-cols-3">
          {policySingles.map((policy) => (
            <Field
              key={policy.key}
              label={policy.label}
              error={errors[`roles.policy.${policy.key}`]}
            >
              <SelectField
                value={roles.policy[policy.key]}
                options={roleOptions}
                placeholder="Select role"
                onChange={(event) =>
                  patch(`roles.policy.${policy.key}`, event.target.value)
                }
                invalid={Boolean(errors[`roles.policy.${policy.key}`])}
              />
            </Field>
          ))}
        </div>

        <div className="mt-4 space-y-4">
          {policyMultiples.map((policy) => (
            <Field
              key={policy.key}
              label={policy.label}
              error={errors[`roles.policy.${policy.key}`]}
            >
              <div className="flex flex-wrap gap-1.5">
                {templates.map((template) => {
                  const active = roles.policy[policy.key].includes(template.id);
                  return (
                    <button
                      key={template.id}
                      type="button"
                      onClick={() =>
                        patch(
                          `roles.policy.${policy.key}`,
                          active
                            ? roles.policy[policy.key].filter(
                                (id) => id !== template.id,
                              )
                            : [...roles.policy[policy.key], template.id],
                        )
                      }
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        active
                          ? 'border-teal bg-teal text-white'
                          : 'border-charcoal/15 bg-white text-charcoal/50'
                      }`}
                    >
                      {template.name || 'Unnamed role'}
                    </button>
                  );
                })}
              </div>
            </Field>
          ))}
        </div>

        <div className="mt-4 space-y-2">
          <ToggleRow
            label="Require multiple approvals for sensitive actions"
            description="Purchases, refunds and security changes require at least two authorized people."
            checked={roles.policy.multiPersonApproval}
            onChange={(checked) => patch('roles.policy.multiPersonApproval', checked)}
          />
          <ToggleRow
            label="Allow temporary external roles"
            description="Locums, auditors and partners receive time-limited access."
            checked={roles.policy.temporaryExternalAllowed}
            onChange={(checked) =>
              patch('roles.policy.temporaryExternalAllowed', checked)
            }
          />
        </div>

        <div className="mt-4 space-y-2">
          {templates.some((template) => template.requiresReview) && (
            <CheckRow
              label="I acknowledge that custom or elevated roles require CuraNet security review"
              checked={roles.customRoleReviewAcknowledged}
              onChange={(checked) =>
                patch('roles.customRoleReviewAcknowledged', checked)
              }
              error={errors['roles.customRoleReviewAcknowledged']}
            />
          )}
          <CheckRow
            label="Users cannot grant themselves additional privileges"
            description="Only the roles above can assign roles. CuraNet enforces this at the platform level."
            checked={roles.noSelfGrantAcknowledged}
            onChange={(checked) => patch('roles.noSelfGrantAcknowledged', checked)}
            error={errors['roles.noSelfGrantAcknowledged']}
          />
        </div>
      </SectionCard>
    </div>
  );
}
