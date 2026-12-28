import { Activity, Calculator, Gauge, Users } from 'lucide-react';
import { CAPACITY_CATEGORIES } from '../../../lib/onboarding/options';
import {
  CheckRow,
  ChoiceCard,
  Field,
  InlineAlert,
  NumberInput,
  SectionCard,
  TextArea,
} from '../ui';
import type { StepProps } from './StepProps';

export default function CapacityStep({ config, patch, errors }: StepProps) {
  const capacity = config.capacity;
  const categories = capacity.categories;

  const categoryTotal = CAPACITY_CATEGORIES.reduce((sum, category) => {
    const entry = categories[category.id];
    if (!entry || entry.notApplicable) return sum;
    return sum + (Number(entry.count) || 0);
  }, 0);

  const mismatch =
    capacity.expectedAccounts > 0 && categoryTotal !== capacity.expectedAccounts;

  return (
    <div className="space-y-5">
      <SectionCard
        title="Institution size"
        description="A rough band is enough. Exact numbers come from the categories below."
        icon={<Gauge className="h-4 w-4" />}
      >
        <div className="grid gap-2.5 sm:grid-cols-3">
          <ChoiceCard
            selected={capacity.size === 'small'}
            onClick={() => patch('capacity.size', 'small')}
            title="Small"
            description="Up to 50 staff · one facility"
          />
          <ChoiceCard
            selected={capacity.size === 'medium'}
            onClick={() => patch('capacity.size', 'medium')}
            title="Medium"
            description="50–250 staff · one or more branches"
          />
          <ChoiceCard
            selected={capacity.size === 'large'}
            onClick={() => patch('capacity.size', 'large')}
            title="Large"
            description="250+ staff · multi-site organization"
          />
        </div>
        {errors['capacity.size'] && (
          <p className="mt-2 text-xs text-[#a74b42]">{errors['capacity.size']}</p>
        )}
      </SectionCard>

      <SectionCard
        title="Accounts and concurrency"
        description="These numbers drive provisioning, storage and support readiness."
        icon={<Users className="h-4 w-4" />}
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Total staff" error={errors['capacity.totalStaff']}>
            <NumberInput
              value={capacity.totalStaff}
              onChange={(value) => patch('capacity.totalStaff', value)}
              suffix="people"
              invalid={Boolean(errors['capacity.totalStaff'])}
            />
          </Field>
          <Field
            label="Expected ERP accounts"
            error={errors['capacity.expectedAccounts']}
          >
            <NumberInput
              value={capacity.expectedAccounts}
              onChange={(value) => patch('capacity.expectedAccounts', value)}
              suffix="accounts"
              invalid={Boolean(errors['capacity.expectedAccounts'])}
            />
          </Field>
          <Field label="Concurrent users" error={errors['capacity.concurrentUsers']}>
            <NumberInput
              value={capacity.concurrentUsers}
              onChange={(value) => patch('capacity.concurrentUsers', value)}
              suffix="peak"
              invalid={Boolean(errors['capacity.concurrentUsers'])}
            />
          </Field>
          <Field
            label="Accounts in first 3 months"
            error={errors['capacity.first3Months']}
          >
            <NumberInput
              value={capacity.first3Months}
              onChange={(value) => patch('capacity.first3Months', value)}
              suffix="accounts"
              invalid={Boolean(errors['capacity.first3Months'])}
            />
          </Field>
          <Field label="Accounts within one year" error={errors['capacity.withinYear']}>
            <NumberInput
              value={capacity.withinYear}
              onChange={(value) => patch('capacity.withinYear', value)}
              suffix="accounts"
              invalid={Boolean(errors['capacity.withinYear'])}
            />
          </Field>
        </div>
      </SectionCard>

      <SectionCard
        title="Account composition"
        description="Estimate how the ERP accounts break down across staff groups."
        icon={<Calculator className="h-4 w-4" />}
      >
        <div className="space-y-2">
          {CAPACITY_CATEGORIES.map((category) => {
            const entry = categories[category.id] ?? {
              count: 0,
              notApplicable: false,
            };
            return (
              <div
                key={category.id}
                className={`flex flex-col gap-3 rounded-xl border p-3 sm:flex-row sm:items-center ${
                  entry.notApplicable
                    ? 'border-charcoal/10 bg-charcoal/[0.025] opacity-70'
                    : 'border-charcoal/10 bg-white/55'
                }`}
              >
                <p className="flex-1 text-sm font-medium text-charcoal">
                  {category.label}
                </p>
                <div className="flex items-center gap-2">
                  <div className="w-32">
                    <NumberInput
                      value={entry.count}
                      onChange={(value) =>
                        patch(`capacity.categories.${category.id}.count`, value)
                      }
                      disabled={entry.notApplicable}
                      suffix="people"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      patch(
                        `capacity.categories.${category.id}.notApplicable`,
                        !entry.notApplicable,
                      )
                    }
                    className={`rounded-lg border px-2.5 py-2 text-[11px] font-semibold transition-colors ${
                      entry.notApplicable
                        ? 'border-charcoal/20 bg-charcoal/10 text-charcoal/60'
                        : 'border-charcoal/15 bg-white text-charcoal/50 hover:border-charcoal/30'
                    }`}
                  >
                    N/A
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-midnight/[0.04] px-4 py-3">
          <div className="flex items-center gap-2 text-xs text-charcoal/55">
            <Activity className="h-3.5 w-3.5" />
            Category total
          </div>
          <div className="text-right">
            <p className="text-lg font-semibold text-charcoal">{categoryTotal}</p>
            <p className="text-[11px] text-charcoal/45">
              Expected: {capacity.expectedAccounts}
            </p>
          </div>
        </div>

        {mismatch && (
          <div className="mt-3 space-y-3">
            <InlineAlert
              tone={capacity.reconciliationNote ? 'info' : 'warning'}
              title={`The category total differs by ${Math.abs(
                categoryTotal - capacity.expectedAccounts,
              )}`}
            >
              Reconcile the counts, or explain the difference below so CuraNet can
              provision correctly.
            </InlineAlert>
            <Field
              label="Reconciliation note"
              error={errors['capacity.reconciliationNote']}
              hint={mismatch ? 'Required while totals differ' : 'Optional'}
            >
              <TextArea
                value={capacity.reconciliationNote}
                onChange={(event) =>
                  patch('capacity.reconciliationNote', event.target.value)
                }
                invalid={Boolean(errors['capacity.reconciliationNote'])}
                placeholder="e.g. 12 accounts are shared kiosk accounts used across shifts."
              />
            </Field>
          </div>
        )}

        <div className="mt-4">
          <CheckRow
            label={`Confirm ${config.organization.branches.length} branch(es) and ${config.organization.departments.length} department(s)`}
            description="These structures came from the previous chapter. They are used to validate account composition."
            checked={capacity.countsConfirmed}
            onChange={(checked) => patch('capacity.countsConfirmed', checked)}
            error={errors['capacity.countsConfirmed']}
          />
        </div>
      </SectionCard>
    </div>
  );
}
