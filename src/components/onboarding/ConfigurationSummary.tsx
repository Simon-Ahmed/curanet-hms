import type { ReactNode } from 'react';
import {
  Banknote,
  Building2,
  DatabaseZap,
  GitBranch,
  Hospital,
  KeyRound,
  Network,
  Stethoscope,
  Users,
} from 'lucide-react';
import { SERVICE_OPTIONS } from '../../lib/onboarding/options';
import type { OnboardingConfiguration } from '../../lib/onboarding/types';

interface ConfigurationSummaryProps {
  config: OnboardingConfiguration;
}

function valueOrDash(value: string | number | null | undefined) {
  if (value === null || value === undefined || value === '') return 'Not provided';
  return String(value);
}

function SummarySection({
  icon,
  title,
  children,
}: {
  icon: ReactNode;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="review-section">
      <div className="mb-3 flex items-center gap-2.5">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-midnight/[0.06] text-midnight/65">
          {icon}
        </span>
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-charcoal/55">
          {title}
        </h3>
      </div>
      {children}
    </section>
  );
}

function SummaryRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 py-1.5 sm:flex-row sm:items-baseline sm:gap-4">
      <dt className="w-44 shrink-0 text-[10px] font-semibold uppercase tracking-[0.1em] text-charcoal/40">
        {label}
      </dt>
      <dd className="text-sm leading-relaxed text-charcoal/75">{value}</dd>
    </div>
  );
}

export default function ConfigurationSummary({ config }: ConfigurationSummaryProps) {
  const roleName = (id: string) =>
    config.roles.templates.find((template) => template.id === id)?.name || 'Unassigned';
  const serviceNames = config.services.selected.map(
    (id) => SERVICE_OPTIONS.find((service) => service.id === id)?.name ?? id,
  );
  const positions = config.workforce.positions;
  const totalPositionUsers = positions.reduce(
    (total, position) => total + (position.expectedUsers || 0),
    0,
  );
  const capacityTotal = Object.values(config.capacity.categories).reduce(
    (total, category) => total + (category.notApplicable ? 0 : category.count || 0),
    0,
  );
  const configuredWorkflows = Object.entries(config.workflows.items);
  const workflowsWithApprover = configuredWorkflows.filter(
    ([, rule]) => rule.initiator && rule.approver,
  );
  const branches = config.organization.branches;

  return (
    <div className="space-y-3">
      <SummarySection icon={<Hospital className="h-4 w-4" />} title="Institution">
        <dl className="divide-y divide-charcoal/[0.06]">
          <SummaryRow label="Official name" value={valueOrDash(config.identity.officialName)} />
          <SummaryRow
            label="Type"
            value={valueOrDash(config.identity.type.replace('_', ' '))}
          />
          <SummaryRow
            label="Ownership"
            value={valueOrDash(config.identity.ownership.replace('_', ' '))}
          />
          <SummaryRow
            label="Location"
            value={[config.identity.city, config.identity.region, config.identity.country]
              .filter(Boolean)
              .join(', ')}
          />
          <SummaryRow
            label="License"
            value={valueOrDash(config.identity.licenseNumber)}
          />
          <SummaryRow
            label="Representative"
            value={`${config.identity.representative.name} · ${config.identity.representative.title}`}
          />
        </dl>
      </SummarySection>

      <SummarySection icon={<Building2 className="h-4 w-4" />} title="Organization">
        <dl className="divide-y divide-charcoal/[0.06]">
          <SummaryRow
            label="Structure"
            value={
              config.organization.model === 'multi'
                ? `Multi-branch · ${branches.length} locations`
                : 'Single location'
            }
          />
          {branches.length > 0 && (
            <SummaryRow
              label="Branches"
              value={branches.map((branch) => branch.name).join(' · ')}
            />
          )}
          <SummaryRow
            label="Departments"
            value={`${config.organization.departments.length} defined`}
          />
          <SummaryRow
            label="Centralization"
            value={Object.entries(config.organization.centralization)
              .filter(([, value]) => value)
              .map(([key, value]) => `${key}: ${value}`)
              .join(' · ')}
          />
        </dl>
      </SummarySection>

      <SummarySection icon={<Users className="h-4 w-4" />} title="Capacity">
        <dl className="divide-y divide-charcoal/[0.06]">
          <SummaryRow
            label="Expected accounts"
            value={`${config.capacity.expectedAccounts} users`}
          />
          <SummaryRow
            label="Concurrent users"
            value={`${config.capacity.concurrentUsers} at peak`}
          />
          <SummaryRow
            label="Category total"
            value={`${capacityTotal} staff across ${Object.keys(config.capacity.categories).length} categories`}
          />
          {config.capacity.reconciliationNote && (
            <SummaryRow label="Reconciliation" value={config.capacity.reconciliationNote} />
          )}
        </dl>
      </SummarySection>

      <SummarySection icon={<Stethoscope className="h-4 w-4" />} title="Services">
        <dl className="divide-y divide-charcoal/[0.06]">
          <SummaryRow
            label="Selected"
            value={
              <span className="flex flex-wrap gap-1">
                {serviceNames.map((name) => (
                  <span
                    key={name}
                    className="rounded-full bg-teal/[0.08] px-2 py-0.5 text-[11px] font-medium text-teal"
                  >
                    {name}
                  </span>
                ))}
              </span>
            }
          />
          {config.services.selected.includes('inpatient') && (
            <SummaryRow
              label="Inpatient"
              value={`${config.services.details.inpatient.wards.length} wards · ${config.services.details.inpatient.wards.reduce((total, ward) => total + ward.beds, 0)} beds`}
            />
          )}
          {config.services.selected.includes('laboratory') && (
            <SummaryRow
              label="Laboratory"
              value={`${config.services.details.laboratory.sections.length} sections · ${config.services.details.laboratory.sampleCollectionPoints} collection points`}
            />
          )}
          {config.services.selected.includes('imaging') && (
            <SummaryRow
              label="Imaging"
              value={`${config.services.details.imaging.modalities.length} modalities · ${config.services.details.imaging.radiologists} radiologists`}
            />
          )}
        </dl>
      </SummarySection>

      <SummarySection icon={<Users className="h-4 w-4" />} title="Workforce">
        <dl className="divide-y divide-charcoal/[0.06]">
          <SummaryRow
            label="Initial administrator"
            value={`${config.workforce.initialAdmin.name} · ${config.workforce.initialAdmin.email}`}
          />
          <SummaryRow
            label="Positions"
            value={`${positions.length} positions · ${totalPositionUsers} expected users`}
          />
          <SummaryRow
            label="Support"
            value={config.workforce.supportNeeded ? 'CuraNet support requested' : 'Self-guided'}
          />
        </dl>
      </SummarySection>

      <SummarySection icon={<KeyRound className="h-4 w-4" />} title="Roles & access">
        <dl className="divide-y divide-charcoal/[0.06]">
          <SummaryRow
            label="Role templates"
            value={config.roles.templates.map((template) => template.name).join(' · ')}
          />
          <SummaryRow
            label="User administration"
            value={roleName(config.roles.policy.inviteAndDeactivate)}
          />
          <SummaryRow
            label="Role assignment"
            value={roleName(config.roles.policy.assignRoles)}
          />
          <SummaryRow
            label="Clinical records"
            value={
              config.roles.policy.viewClinical.map(roleName).join(' · ') || 'No roles'
            }
          />
          <SummaryRow
            label="Multi-person approval"
            value={config.roles.policy.multiPersonApproval ? 'Required' : 'Not required'}
          />
        </dl>
      </SummarySection>

      <SummarySection icon={<GitBranch className="h-4 w-4" />} title="Workflows">
        <dl className="divide-y divide-charcoal/[0.06]">
          <SummaryRow
            label="Configured"
            value={`${workflowsWithApprover.length} of ${configuredWorkflows.length} workflows have an initiator and approver`}
          />
          {configuredWorkflows.slice(0, 4).map(([id, rule]) => (
            <SummaryRow
              key={id}
              label={id.replace(/([A-Z])/g, ' $1')}
              value={`${roleName(rule.initiator)} → ${roleName(rule.approver)} · ${
                rule.approvalLimit ? `${rule.approvalLimit} ETB` : 'no limit'
              }`}
            />
          ))}
        </dl>
      </SummarySection>

      <SummarySection icon={<Banknote className="h-4 w-4" />} title="Finance">
        <dl className="divide-y divide-charcoal/[0.06]">
          <SummaryRow label="Currency" value="ETB · Ethiopian Birr" />
          <SummaryRow
            label="Tax"
            value={config.finance.taxEnabled ? `${config.finance.taxRate}%` : 'Not applied'}
          />
          <SummaryRow
            label="Payment methods"
            value={config.finance.paymentMethods.join(' · ') || 'Not configured'}
          />
          <SummaryRow
            label="Invoice approval"
            value={valueOrDash(config.finance.invoiceApproval.replace('_', ' '))}
          />
          <SummaryRow
            label="Purchase limit"
            value={
              config.finance.budgetLimit
                ? `${config.finance.budgetLimit} ETB`
                : 'No limit set'
            }
          />
        </dl>
      </SummarySection>

      <SummarySection icon={<Network className="h-4 w-4" />} title="Integrations">
        <dl className="divide-y divide-charcoal/[0.06]">
          <SummaryRow
            label="Migration"
            value={
              config.integrations.migrationRequired
                ? `${config.integrations.migration.sourceSystem} · ${config.integrations.migration.dataCategories.length} categories`
                : 'Starting fresh'
            }
          />
          <SummaryRow
            label="Systems in use"
            value={config.integrations.existingSystems.join(' · ') || 'None listed'}
          />
          <SummaryRow
            label="Integration requests"
            value={`${config.integrations.integrationRequests.length} requested`}
          />
          <SummaryRow
            label="Patient app"
            value={config.integrations.patientAppRequired ? 'Required' : 'Not required'}
          />
        </dl>
      </SummarySection>

      <SummarySection icon={<DatabaseZap className="h-4 w-4" />} title="Data & governance">
        <dl className="divide-y divide-charcoal/[0.06]">
          <SummaryRow
            label="Migration authorization"
            value={
              config.integrations.migrationRequired
                ? config.integrations.migration.authorizationConfirmed
                  ? 'Confirmed'
                  : 'Not confirmed'
                : 'Not applicable'
            }
          />
          <SummaryRow
            label="Credential handling"
            value={
              config.integrations.credentialProcessAcknowledged
                ? 'Acknowledged'
                : 'Not acknowledged'
            }
          />
          <SummaryRow
            label="Oversight"
            value={
              config.organization.oversightAcknowledged
                ? 'Acknowledged'
                : 'Not acknowledged'
            }
          />
        </dl>
      </SummarySection>
    </div>
  );
}
