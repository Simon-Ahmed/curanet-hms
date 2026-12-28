import { ChevronDown, GitBranch, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import {
  ESCALATION_OPTIONS,
  WORKFLOW_DEFINITIONS,
  WORKFLOW_TEMPLATES,
} from '../../../lib/onboarding/options';
import type { WorkflowRule } from '../../../lib/onboarding/types';
import {
  Field,
  NumberInput,
  SectionCard,
  SelectField,
  ToggleRow,
} from '../ui';
import type { StepProps } from './StepProps';

export default function WorkflowsStep({ config, patch, errors }: StepProps) {
  const roles = config.roles.templates.map((template) => ({
    value: template.id,
    label: template.name || 'Unnamed role',
  }));
  const selectedServices = config.services.selected;
  const requiredWorkflows = new Set(['patientRegistration', 'billing']);
  if (selectedServices.includes('inpatient')) requiredWorkflows.add('admissions');
  if (selectedServices.includes('laboratory')) requiredWorkflows.add('laboratoryOrders');
  if (selectedServices.includes('imaging')) requiredWorkflows.add('imagingOrders');
  if (selectedServices.includes('pharmacy')) requiredWorkflows.add('pharmacyDispensing');
  if (selectedServices.includes('procurement')) requiredWorkflows.add('purchasing');
  if (selectedServices.includes('billing')) requiredWorkflows.add('discountsRefunds');

  const [expanded, setExpanded] = useState<string>(
    WORKFLOW_DEFINITIONS.find((definition) => requiredWorkflows.has(definition.id))?.id ??
      'patientRegistration',
  );

  const updateRule = (id: string, rule: WorkflowRule, next: Partial<WorkflowRule>) => {
    patch('workflows.items', {
      ...config.workflows.items,
      [id]: { ...rule, ...next },
    });
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-gold/30 bg-gold/[0.065] p-4">
        <div className="flex items-start gap-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gold/15 text-[#8a6a2f]">
            <ShieldCheck className="h-4 w-4" />
          </span>
          <div>
            <p className="text-sm font-semibold text-charcoal">
              Workflows become your operating rules
            </p>
            <p className="mt-1 text-xs leading-relaxed text-charcoal/60">
              Every request is routed from an initiator through an optional reviewer to a
              final approver. CuraNet records the decision, limit and escalation path for
              audit. Required workflows follow the services you selected.
            </p>
          </div>
        </div>
      </div>

      <SectionCard
        title="Approval workflows"
        description="Open a workflow to review its routing. Required workflows are marked."
        icon={<GitBranch className="h-4 w-4" />}
      >
        <div className="space-y-2.5">
          {WORKFLOW_DEFINITIONS.map((definition) => {
            const rule = config.workflows.items[definition.id];
            if (!rule) return null;
            const required =
              requiredWorkflows.has(definition.id) ||
              definition.requiredFor.some((service) => selectedServices.includes(service));
            const isOpen = expanded === definition.id;
            return (
              <div
                key={definition.id}
                className={`rounded-xl border transition-colors ${
                  isOpen
                    ? 'border-teal/35 bg-teal/[0.03]'
                    : 'border-charcoal/10 bg-white/50'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setExpanded(isOpen ? '' : definition.id)}
                  className="flex w-full items-start justify-between gap-3 p-3.5 text-left"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-charcoal">
                        {definition.label}
                      </p>
                      {required ? (
                        <span className="rounded-full bg-teal/10 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.08em] text-teal">
                          Required
                        </span>
                      ) : (
                        <span className="rounded-full bg-midnight/[0.05] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.08em] text-charcoal/40">
                          Optional
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-charcoal/50">
                      {definition.description}
                    </p>
                  </div>
                  <ChevronDown
                    className={`mt-1 h-4 w-4 shrink-0 text-charcoal/40 transition-transform ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {isOpen && (
                  <div className="border-t border-charcoal/10 p-3.5">
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                      <Field
                        label="Template"
                        error={errors[`workflows.items.${definition.id}.template`]}
                      >
                        <SelectField
                          value={rule.template}
                          options={WORKFLOW_TEMPLATES}
                          onChange={(event) =>
                            updateRule(definition.id, rule, {
                              template: event.target.value,
                            })
                          }
                          invalid={Boolean(
                            errors[`workflows.items.${definition.id}.template`],
                          )}
                        />
                      </Field>
                      <Field
                        label="Initiator"
                        error={errors[`workflows.items.${definition.id}.initiator`]}
                      >
                        <SelectField
                          value={rule.initiator}
                          options={roles}
                          placeholder="Select role"
                          onChange={(event) =>
                            updateRule(definition.id, rule, {
                              initiator: event.target.value,
                            })
                          }
                          invalid={Boolean(
                            errors[`workflows.items.${definition.id}.initiator`],
                          )}
                        />
                      </Field>
                      <Field label="Reviewer (optional)">
                        <SelectField
                          value={rule.reviewer}
                          options={[
                            { value: 'department_head', label: 'Department head' },
                            ...roles,
                          ]}
                          placeholder="No reviewer"
                          onChange={(event) =>
                            updateRule(definition.id, rule, {
                              reviewer: event.target.value,
                            })
                          }
                        />
                      </Field>
                      <Field
                        label="Final approver"
                        error={errors[`workflows.items.${definition.id}.approver`]}
                      >
                        <SelectField
                          value={rule.approver}
                          options={roles}
                          placeholder="Select role"
                          onChange={(event) =>
                            updateRule(definition.id, rule, {
                              approver: event.target.value,
                            })
                          }
                          invalid={Boolean(
                            errors[`workflows.items.${definition.id}.approver`],
                          )}
                        />
                      </Field>
                    </div>

                    <div className="mt-4 grid gap-4 sm:grid-cols-2">
                      <Field
                        label="Approval limit"
                        hint="0 = no financial limit"
                        error={errors[`workflows.items.${definition.id}.approvalLimit`]}
                      >
                        <NumberInput
                          value={rule.approvalLimit}
                          onChange={(value) =>
                            updateRule(definition.id, rule, { approvalLimit: value })
                          }
                          suffix="ETB"
                          invalid={Boolean(
                            errors[`workflows.items.${definition.id}.approvalLimit`],
                          )}
                        />
                      </Field>
                      <Field label="Escalation">
                        <SelectField
                          value={rule.escalation}
                          options={ESCALATION_OPTIONS}
                          onChange={(event) =>
                            updateRule(definition.id, rule, {
                              escalation: event.target.value,
                            })
                          }
                        />
                      </Field>
                    </div>

                    <div className="mt-4 grid gap-2 sm:grid-cols-2">
                      <ToggleRow
                        label="Require a second approver"
                        checked={rule.secondApprover}
                        onChange={(checked) =>
                          updateRule(definition.id, rule, { secondApprover: checked })
                        }
                      />
                      <ToggleRow
                        label="Separation of duties"
                        description="Initiator and final approver must differ."
                        checked={rule.separationOfDuties}
                        onChange={(checked) =>
                          updateRule(definition.id, rule, {
                            separationOfDuties: checked,
                          })
                        }
                      />
                      <ToggleRow
                        label="Audit every decision"
                        description="Recommended for all financial and clinical workflows."
                        checked={rule.auditRequired}
                        onChange={(checked) =>
                          updateRule(definition.id, rule, { auditRequired: checked })
                        }
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </SectionCard>
    </div>
  );
}
