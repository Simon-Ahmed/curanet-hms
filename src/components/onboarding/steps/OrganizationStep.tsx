import { Building, GitBranch, Network } from 'lucide-react';
import { createId } from '../../../lib/onboarding/defaults';
import { DEPARTMENT_TYPES } from '../../../lib/onboarding/options';
import type { Branch, Department } from '../../../lib/onboarding/types';
import {
  AddButton,
  CheckRow,
  ChoiceCard,
  Field,
  RemoveButton,
  SectionCard,
  SelectField,
  TextInput,
  ToggleRow,
} from '../ui';
import type { StepProps } from './StepProps';

export default function OrganizationStep({ config, patch, errors }: StepProps) {
  const organization = config.organization;
  const isMulti = organization.model === 'multi';
  const branches = organization.branches;
  const departments = organization.departments;

  const updateBranch = (index: number, next: Partial<Branch>) => {
    patch(
      'organization.branches',
      branches.map((branch, itemIndex) =>
        itemIndex === index ? { ...branch, ...next } : branch,
      ),
    );
  };

  const updateDepartment = (index: number, next: Partial<Department>) => {
    patch(
      'organization.departments',
      departments.map((department, itemIndex) =>
        itemIndex === index ? { ...department, ...next } : department,
      ),
    );
  };

  const removeDepartment = (index: number) => {
    const removed = departments[index];
    patch(
      'organization.departments',
      departments
        .filter((_, itemIndex) => itemIndex !== index)
        .map((department) => ({
          ...department,
          parentId: department.parentId === removed.id ? '' : department.parentId,
        })),
    );
  };

  return (
    <div className="space-y-5">
      <SectionCard
        title="Operating model"
        description="This determines how CuraNet structures branches, reporting and permissions."
        icon={<Network className="h-4 w-4" />}
      >
        <div className="grid gap-2.5 sm:grid-cols-2">
          <ChoiceCard
            selected={organization.model === 'single'}
            onClick={() => {
              patch('organization.model', 'single');
              if (branches.length > 1) patch('organization.branches', [branches[0]]);
            }}
            title="One location"
            description="A single campus or facility. Simpler reporting and administration."
            icon={<Building className="h-4 w-4" />}
          />
          <ChoiceCard
            selected={organization.model === 'multi'}
            onClick={() => patch('organization.model', 'multi')}
            title="Multiple branches"
            description="Branches share governance but may operate with local finance or stores."
            icon={<GitBranch className="h-4 w-4" />}
          />
        </div>
        {errors['organization.model'] && (
          <p className="mt-2 text-xs text-[#a74b42]">{errors['organization.model']}</p>
        )}
      </SectionCard>

      <SectionCard
        title="Locations"
        description={
          isMulti
            ? 'Add every branch that will operate on CuraNet. Each branch receives a unique code.'
            : 'Confirm the details of your primary location.'
        }
        icon={<Building className="h-4 w-4" />}
        action={
          isMulti ? (
            <AddButton
              onClick={() =>
                patch('organization.branches', [
                  ...branches,
                  {
                    id: createId('branch'),
                    name: '',
                    code: '',
                    address: '',
                    city: config.identity.city,
                    region: config.identity.region,
                    phone: '',
                    email: '',
                    isPrimary: false,
                  },
                ])
              }
            >
              Add branch
            </AddButton>
          ) : undefined
        }
      >
        <div className="space-y-3">
          {branches.map((branch, index) => (
            <div
              key={branch.id}
              className="rounded-xl border border-charcoal/10 bg-white/50 p-4"
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-midnight/[0.06] text-midnight/60">
                    <Building className="h-3.5 w-3.5" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-charcoal">
                      {branch.name || `Branch ${index + 1}`}
                    </p>
                    <p className="text-[11px] text-charcoal/45">
                      {branch.code || 'No code yet'}
                      {branch.isPrimary ? ' · Primary' : ''}
                    </p>
                  </div>
                </div>
                {branches.length > 1 && (
                  <RemoveButton
                    label="Remove branch"
                    onClick={() =>
                      patch(
                        'organization.branches',
                        branches.filter((_, itemIndex) => itemIndex !== index),
                      )
                    }
                  />
                )}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Branch name" error={errors[`organization.branches.${index}.name`]}>
                  <TextInput
                    value={branch.name}
                    onChange={(event) => updateBranch(index, { name: event.target.value })}
                    invalid={Boolean(errors[`organization.branches.${index}.name`])}
                    placeholder="e.g. Bole Campus"
                  />
                </Field>
                <Field label="Branch code" error={errors[`organization.branches.${index}.code`]}>
                  <TextInput
                    value={branch.code}
                    onChange={(event) =>
                      updateBranch(index, { code: event.target.value.toUpperCase() })
                    }
                    invalid={Boolean(errors[`organization.branches.${index}.code`])}
                    placeholder="e.g. BOL"
                  />
                </Field>
                <div className="sm:col-span-2">
                  <Field label="Address" error={errors[`organization.branches.${index}.address`]}>
                    <TextInput
                      value={branch.address}
                      onChange={(event) => updateBranch(index, { address: event.target.value })}
                      invalid={Boolean(errors[`organization.branches.${index}.address`])}
                    />
                  </Field>
                </div>
                <Field label="City" error={errors[`organization.branches.${index}.city`]}>
                  <TextInput
                    value={branch.city}
                    onChange={(event) => updateBranch(index, { city: event.target.value })}
                    invalid={Boolean(errors[`organization.branches.${index}.city`])}
                  />
                </Field>
                <Field label="Phone">
                  <TextInput
                    value={branch.phone}
                    onChange={(event) => updateBranch(index, { phone: event.target.value })}
                  />
                </Field>
              </div>
              {isMulti && (
                <div className="mt-3 border-t border-charcoal/10 pt-3">
                  <CheckRow
                    label="Primary branch"
                    description="Head office and default reporting location."
                    checked={branch.isPrimary}
                    onChange={(checked) =>
                      patch(
                        'organization.branches',
                        branches.map((item, itemIndex) => ({
                          ...item,
                          isPrimary: itemIndex === index ? checked : false,
                        })),
                      )
                    }
                  />
                </div>
              )}
            </div>
          ))}
        </div>
        {errors['organization.branches'] && (
          <p className="mt-2 text-xs text-[#a74b42]">{errors['organization.branches']}</p>
        )}
      </SectionCard>

      <SectionCard
        title="Departments"
        description="Reuse these departments in positions, roles, workflows and reporting. Leave branch scope empty to apply everywhere."
        icon={<GitBranch className="h-4 w-4" />}
        action={
          <AddButton
            onClick={() =>
              patch('organization.departments', [
                ...departments,
                {
                  id: createId('dept'),
                  name: '',
                  type: 'clinical',
                  parentId: '',
                  branchIds: [],
                },
              ])
            }
          >
            Add department
          </AddButton>
        }
      >
        <div className="space-y-2.5">
          {departments.map((department, index) => (
            <div
              key={department.id}
              className="grid gap-3 rounded-xl border border-charcoal/10 bg-white/50 p-3 sm:grid-cols-[1.3fr_0.8fr_1fr_auto]"
            >
              <Field label="Name" error={errors[`organization.departments.${index}.name`]}>
                <TextInput
                  value={department.name}
                  onChange={(event) => updateDepartment(index, { name: event.target.value })}
                  invalid={Boolean(errors[`organization.departments.${index}.name`])}
                  placeholder="Department name"
                />
              </Field>
              <Field label="Type">
                <SelectField
                  value={department.type}
                  options={DEPARTMENT_TYPES}
                  onChange={(event) => updateDepartment(index, { type: event.target.value })}
                />
              </Field>
              <Field label="Parent" error={errors[`organization.departments.${index}.parentId`]}>
                <SelectField
                  value={department.parentId}
                  placeholder="No parent"
                  options={departments
                    .filter((item) => item.id !== department.id)
                    .map((item) => ({
                      value: item.id,
                      label: item.name || 'Unnamed department',
                    }))}
                  onChange={(event) =>
                    updateDepartment(index, { parentId: event.target.value })
                  }
                  invalid={Boolean(errors[`organization.departments.${index}.parentId`])}
                />
              </Field>
              <div className="flex items-end justify-end pb-1">
                <RemoveButton
                  label="Remove department"
                  onClick={() => removeDepartment(index)}
                />
              </div>
              {isMulti && (
                <div className="sm:col-span-4">
                  <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-charcoal/45">
                    Branch scope {department.branchIds.length === 0 ? '· all branches' : ''}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {branches.map((branch) => {
                      const selected = department.branchIds.includes(branch.id);
                      return (
                        <button
                          key={branch.id}
                          type="button"
                          onClick={() =>
                            updateDepartment(index, {
                              branchIds: selected
                                ? department.branchIds.filter((id) => id !== branch.id)
                                : [...department.branchIds, branch.id],
                            })
                          }
                          className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                            selected
                              ? 'border-teal bg-teal text-white'
                              : 'border-charcoal/15 bg-white text-charcoal/55'
                          }`}
                        >
                          {branch.code || branch.name || 'Branch'}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </SectionCard>

      {isMulti && (
        <SectionCard
          title="Governance model"
          description="Decide what is controlled centrally and what each branch controls."
          icon={<Network className="h-4 w-4" />}
        >
          <div className="space-y-2.5">
            {[
              { key: 'finance', label: 'Finance & billing' },
              { key: 'procurement', label: 'Procurement' },
              { key: 'inventory', label: 'Inventory & stores' },
              { key: 'staffingReporting', label: 'Staffing & reporting' },
            ].map((item) => (
              <div
                key={item.key}
                className="grid gap-2 rounded-xl border border-charcoal/10 bg-white/50 p-3 sm:grid-cols-[1fr_auto]"
              >
                <p className="self-center text-sm font-medium text-charcoal">{item.label}</p>
                <div className="flex gap-1.5">
                  {[
                    { value: 'centralized', label: 'Centralized' },
                    { value: 'branch', label: 'Branch-based' },
                  ].map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() =>
                        patch(`organization.centralization.${item.key}`, option.value)
                      }
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                        organization.centralization[
                          item.key as keyof typeof organization.centralization
                        ] === option.value
                          ? 'border-teal bg-teal text-white'
                          : 'border-charcoal/15 bg-white text-charcoal/60'
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <div className="mt-3 space-y-2">
            <ToggleRow
              label="Allow controlled cross-branch access"
              description="Authorized organization roles may view records across branches. Branch roles remain isolated."
              checked={organization.crossBranchAccess}
              onChange={(checked) => patch('organization.crossBranchAccess', checked)}
            />
            <CheckRow
              label="I confirm this reflects our governance model"
              description="CuraNet will apply these boundaries to reporting, roles and financial controls."
              checked={organization.oversightAcknowledged}
              onChange={(checked) => patch('organization.oversightAcknowledged', checked)}
              error={errors['organization.oversightAcknowledged']}
            />
          </div>
        </SectionCard>
      )}
    </div>
  );
}
