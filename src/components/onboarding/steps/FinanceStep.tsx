import { Banknote, LockKeyhole, ReceiptText, Wallet } from 'lucide-react';
import {
  INVOICE_APPROVAL_OPTIONS,
  PAYMENT_METHODS,
  REPORTING_SCOPES,
} from '../../../lib/onboarding/options';
import {
  ChipGroup,
  Field,
  InlineAlert,
  NumberInput,
  SectionCard,
  SelectField,
  TextArea,
  TextInput,
  ToggleRow,
} from '../ui';
import type { StepProps } from './StepProps';

export default function FinanceStep({ config, patch, errors }: StepProps) {
  const finance = config.finance;

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border border-charcoal/10 bg-white/55 p-4">
          <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-charcoal/45">
            <Banknote className="h-3.5 w-3.5" />
            Operating currency
          </div>
          <p className="mt-2 text-2xl font-semibold text-charcoal">ETB</p>
          <p className="mt-1 text-xs text-charcoal/50">
            Ethiopian Birr is fixed for the Ethiopian launch. Currency configuration is
            managed by CuraNet.
          </p>
        </div>
        <div className="rounded-2xl border border-midnight/15 bg-midnight/[0.045] p-4">
          <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-midnight/55">
            <LockKeyhole className="h-3.5 w-3.5" />
            CuraNet subscription
          </div>
          <p className="mt-2 text-2xl font-semibold text-charcoal">
            {config.identity.officialName ? 'Managed by CuraNet' : 'Commercial terms'}
          </p>
          <p className="mt-1 text-xs text-charcoal/50">
            Your CuraNet plan, renewal and platform fees are not editable during
            onboarding. Contact CuraNet commercial support for contract changes.
          </p>
        </div>
      </div>

      <SectionCard
        title="Tax"
        description="Applied to invoices unless a service is explicitly exempt."
        icon={<ReceiptText className="h-4 w-4" />}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <ToggleRow
            label="Apply tax to invoices"
            checked={finance.taxEnabled}
            onChange={(checked) => patch('finance.taxEnabled', checked)}
          />
          <Field label="Tax rate" error={errors['finance.taxRate']}>
            <NumberInput
              value={finance.taxRate}
              onChange={(value) => patch('finance.taxRate', value)}
              suffix="%"
              disabled={!finance.taxEnabled}
              invalid={Boolean(errors['finance.taxRate'])}
            />
          </Field>
        </div>
      </SectionCard>

      <SectionCard
        title="Collections"
        description="How your institution receives payment."
        icon={<Wallet className="h-4 w-4" />}
      >
        <Field
          label="Accepted payment methods"
          error={errors['finance.paymentMethods']}
        >
          <ChipGroup
            options={PAYMENT_METHODS}
            selected={finance.paymentMethods}
            onChange={(next) => patch('finance.paymentMethods', next)}
          />
        </Field>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field
            label="Who owns service pricing?"
            error={errors['finance.pricingResponsibility']}
          >
            <TextInput
              value={finance.pricingResponsibility}
              onChange={(event) =>
                patch('finance.pricingResponsibility', event.target.value)
              }
              invalid={Boolean(errors['finance.pricingResponsibility'])}
              placeholder="e.g. Finance director with CEO approval"
            />
          </Field>
          <Field
            label="Invoice approval"
            error={errors['finance.invoiceApproval']}
          >
            <SelectField
              value={finance.invoiceApproval}
              options={INVOICE_APPROVAL_OPTIONS}
              placeholder="Select approval policy"
              onChange={(event) => patch('finance.invoiceApproval', event.target.value)}
              invalid={Boolean(errors['finance.invoiceApproval'])}
            />
          </Field>
        </div>
      </SectionCard>

      <SectionCard
        title="Financial controls"
        description="Discounts, refunds, budgets and reporting boundaries."
        icon={<LockKeyhole className="h-4 w-4" />}
      >
        <Field
          label="Discount and refund policy"
          error={errors['finance.discountRefundPolicy']}
        >
          <TextArea
            value={finance.discountRefundPolicy}
            onChange={(event) =>
              patch('finance.discountRefundPolicy', event.target.value)
            }
            placeholder="Describe who may approve discounts and refunds, and any limits."
            invalid={Boolean(errors['finance.discountRefundPolicy'])}
          />
        </Field>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field
            label="Purchase budget limit"
            hint="Per request · 0 = no limit"
            error={errors['finance.budgetLimit']}
          >
            <NumberInput
              value={finance.budgetLimit}
              onChange={(value) => patch('finance.budgetLimit', value)}
              suffix="ETB"
              invalid={Boolean(errors['finance.budgetLimit'])}
            />
          </Field>
          <Field
            label="Financial reporting scope"
            error={errors['finance.reportingScope']}
          >
            <SelectField
              value={finance.reportingScope}
              options={REPORTING_SCOPES}
              placeholder="Select reporting scope"
              onChange={(event) => patch('finance.reportingScope', event.target.value)}
              invalid={Boolean(errors['finance.reportingScope'])}
            />
          </Field>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <ToggleRow
            label="Branch-specific pricing"
            description="Allow each branch to maintain its own price list."
            checked={finance.branchPricing}
            onChange={(checked) => patch('finance.branchPricing', checked)}
          />
          <Field label="Accounting system">
            <SelectField
              value={finance.accountingSystem}
              options={[
                { value: 'none', label: 'None / spreadsheets' },
                { value: 'quickbooks', label: 'QuickBooks' },
                { value: 'sage', label: 'Sage' },
                { value: 'peachtree', label: 'Peachtree' },
                { value: 'erp', label: 'Other ERP' },
              ]}
              onChange={(event) =>
                patch('finance.accountingSystem', event.target.value)
              }
            />
          </Field>
        </div>
      </SectionCard>

      <InlineAlert
        tone="info"
        title="CuraNet billing remains standard"
      >
        You control your own patient and service billing. CuraNet subscription invoices,
        renewal dates and platform fees are generated by CuraNet and cannot be modified
        from this configuration.
      </InlineAlert>
    </div>
  );
}
