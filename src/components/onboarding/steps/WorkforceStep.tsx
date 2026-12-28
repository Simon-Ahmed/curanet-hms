import { BriefcaseBusiness, ShieldCheck, UserCog, Users } from 'lucide-react';
import { createId } from '../../../lib/onboarding/defaults';
import type { Position } from '../../../lib/onboarding/types';
import {
  AddButton,
  CheckRow,
  Field,
  NumberInput,
  RemoveButton,
  SectionCard,
  SelectField,
  TextArea,
  TextInput,
  ToggleRow,
} from '../ui';
import type { StepProps } from './StepProps';

export default function WorkforceStep({ config, patch, errors, email }: StepProps) {
  const workforce = config.workforce;
  const departments = config.organization.departments;
  const branches = config.organization.branches;

  const updatePosition = (index: number, next: Partial<Position>) => {
    patch(
      'workforce.positions',
      workforce.positions.map((position, itemIndex) =>
        itemIndex === index ? { ...position, ...next } : position,
      ),
    );
  };

  return (
    <div className="space-y-5">
      <SectionCard
        title="Initial administrator"
        description="This verified account becomes the first hospital administrator at activation."
        icon={<ShieldCheck className="h-4 w-4" />}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name" required error={errors['workforce.initialAdmin.name']}>
            <TextInput
              value={workforce.initialAdmin.name}
              onChange={(event) =>
                patch('workforce.initialAdmin.name', event.target.value)
              }
              invalid={Boolean(errors['workforce.initialAdmin.name'])}
            />
          </Field>
          <Field label="Job title" required error={errors['workforce.initialAdmin.title']}>
            <TextInput
              value={workforce.initialAdmin.title}
              onChange={(event) =>
                patch('workforce.initialAdmin.title', event.target.value)
              }
              invalid={Boolean(errors['workforce.initialAdmin.title'])}
              placeholder="e.g. Chief Executive Officer"
            />
          </Field>
          <Field
            label="Verified email"
            hint="Locked to your account"
            required
            error={errors['workforce.initialAdmin.email']}
          >
            <TextInput
              type="email"
              value={workforce.initialAdmin.email || email}
              readOnly
              invalid={Boolean(errors['workforce.initialAdmin.email'])}
            />
          </Field>
          <Field label="Direct phone">
            <TextInput
              value={workforce.initialAdmin.phone}
              onChange={(event) =>
                patch('workforce.initialAdmin.phone', event.target.value)
              }
              placeholder="+251 ..."
            />
          </Field>
        </div>
        <div className="mt-4 rounded-xl border border-gold/30 bg-gold/[0.07] px-4 py-3 text-xs leading-relaxed text-charcoal/65">
          <strong className="font-semibold text-charcoal">Why this matters.</strong>{' '}
          The initial administrator is the only account that can be activated automatically.
          Additional administrators are created after activation through the role
          policy you set in the next chapter.
        </div>
      </SectionCard>

      <SectionCard
        title="Workforce positions"
        description="Describe the positions that will use CuraNet. This helps CuraNet validate your account estimate and role design."
        icon={<Users className="h-4 w-4" />}
        action={
          <AddButton
            onClick={() =>
              patch('workforce.positions', [
                ...workforce.positions,
                {
                  id: createId('position'),
                  name: '',
                  department: departments[0]?.id ?? '',
                  branchScope: 'all',
                  expectedUsers: 1,
                  management: false,
                  approvalAuthority: false,
                  elevatedAccess: false,
                },
              ])
            }
          >
            Add position
          </AddButton>
        }
      >
        <div className="space-y-2.5">
          {workforce.positions.map((position, index) => (
            <div
              key={position.id}
              className="rounded-xl border border-charcoal/10 bg-white/50 p-3.5"
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-midnight/[0.06] text-midnight/60">
                    <BriefcaseBusiness className="h-3.5 w-3.5" />
                  </span>
                  <p className="text-sm font-semibold text-charcoal">
                    {position.name || `Position ${index + 1}`}
                  </p>
                </div>
                {workforce.positions.length > 1 && (
                  <RemoveButton
                    label="Remove position"
                    onClick={() =>
                      patch(
                        'workforce.positions',
                        workforce.positions.filter((_, itemIndex) => itemIndex !== index),
                      )
                    }
                  />
                )}
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Field
                  label="Position name"
                  error={errors[`workforce.positions.${index}.name`]}
                >
                  <TextInput
                    value={position.name}
                    onChange={(event) => updatePosition(index, { name: event.target.value })}
                    invalid={Boolean(errors[`workforce.positions.${index}.name`])}
                    placeholder="e.g. Senior Nurse"
                  />
                </Field>
                <Field
                  label="Department"
                  error={errors[`workforce.positions.${index}.department`]}
                >
                  <SelectField
                    value={position.department}
                    options={departments.map((department) => ({
                      value: department.id,
                      label: department.name,
                    }))}
                    onChange={(event) =>
                      updatePosition(index, { department: event.target.value })
                    }
                    invalid={Boolean(errors[`workforce.positions.${index}.department`])}
                  />
                </Field>
                <Field
                  label="Branch scope"
                  error={errors[`workforce.positions.${index}.branchScope`]}
                >
                  <SelectField
                    value={position.branchScope}
                    options={[
                      { value: 'all', label: 'All branches' },
                      ...branches.map((branch) => ({
                        value: branch.id,
                        label: branch.name,
                      })),
                    ]}
                    onChange={(event) =>
                      updatePosition(index, { branchScope: event.target.value })
                    }
                    invalid={Boolean(errors[`workforce.positions.${index}.branchScope`])}
                  />
                </Field>
                <Field
                  label="Expected users"
                  error={errors[`workforce.positions.${index}.expectedUsers`]}
                >
                  <NumberInput
                    value={position.expectedUsers}
                    onChange={(value) => updatePosition(index, { expectedUsers: value })}
                    suffix="people"
                    invalid={Boolean(errors[`workforce.positions.${index}.expectedUsers`])}
                  />
                </Field>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {[
                  { key: 'management' as const, label: 'Management' },
                  { key: 'approvalAuthority' as const, label: 'Approval authority' },
                  { key: 'elevatedAccess' as const, label: 'Elevated access' },
                ].map((flag) => (
                  <button
                    key={flag.key}
                    type="button"
                    onClick={() => updatePosition(index, { [flag.key]: !position[flag.key] })}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      position[flag.key]
                        ? 'border-teal bg-teal text-white'
                        : 'border-charcoal/15 bg-white text-charcoal/50'
                    }`}
                  >
                    {flag.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
        {errors['workforce.positions'] && (
          <p className="mt-2 text-xs text-[#a74b42]">{errors['workforce.positions']}</p>
        )}
      </SectionCard>

      <SectionCard
        title="Continuity and support"
        description="Optional backup access and CuraNet implementation support."
        icon={<UserCog className="h-4 w-4" />}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Backup administrator name">
            <TextInput
              value={workforce.backupAdmin.name}
              onChange={(event) =>
                patch('workforce.backupAdmin.name', event.target.value)
              }
              placeholder="Optional"
            />
          </Field>
          <Field label="Backup administrator email">
            <TextInput
              type="email"
              value={workforce.backupAdmin.email}
              onChange={(event) =>
                patch('workforce.backupAdmin.email', event.target.value)
              }
              placeholder="Optional"
            />
          </Field>
        </div>
        <div className="mt-4 space-y-2">
          <ToggleRow
            label="Allow temporary external users"
            description="For locums, auditors or implementation partners. Access must still be time-bound and approved."
            checked={workforce.temporaryExternal}
            onChange={(checked) => patch('workforce.temporaryExternal', checked)}
          />
          <ToggleRow
            label="We would like CuraNet implementation support"
            description="CuraNet will contact you to plan guided configuration and training."
            checked={workforce.supportNeeded}
            onChange={(checked) => patch('workforce.supportNeeded', checked)}
          />
        </div>
        {workforce.supportNeeded && (
          <div className="mt-3">
            <Field label="What support do you need?">
              <TextArea
                value={workforce.supportNotes}
                onChange={(event) => patch('workforce.supportNotes', event.target.value)}
                placeholder="e.g. data migration, finance workflow review, train-the-trainer"
              />
            </Field>
          </div>
        )}
        <div className="mt-4">
          <CheckRow
            label="The initial administrator is authorized to activate this institution"
            description="We will verify this account before activation."
            checked={config.confirmations.initialAdminAuthorized}
            onChange={(checked) =>
              patch('confirmations.initialAdminAuthorized', checked)
            }
          />
        </div>
      </SectionCard>
    </div>
  );
}
