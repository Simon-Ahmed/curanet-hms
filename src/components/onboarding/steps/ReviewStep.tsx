import { CheckCircle2, FileCheck2, ScrollText } from 'lucide-react';
import ConfigurationSummary from '../ConfigurationSummary';
import { CheckRow, InlineAlert, SectionCard } from '../ui';
import type { StepProps } from './StepProps';

export default function ReviewStep({ config, patch, errors }: StepProps) {
  const confirmations = config.confirmations;
  const confirmationErrorCount = Object.keys(errors).filter((key) =>
    key.startsWith('confirmations.'),
  ).length;

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-teal/25 bg-teal/[0.045] p-5">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal/10 text-teal">
            <FileCheck2 className="h-5 w-5" />
          </span>
          <div>
            <p className="editorial-title text-xl text-charcoal">
              Your institution, in one view
            </p>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-charcoal/60">
              Review the configuration below before submitting. You can move back to any
              chapter to make changes. Submission sends a versioned snapshot to CuraNet
              for review; it does not activate your institution.
            </p>
          </div>
        </div>
      </div>

      {confirmationErrorCount > 0 && (
        <InlineAlert tone="warning" title="Confirmations need attention">
          {confirmationErrorCount} confirmation
          {confirmationErrorCount === 1 ? ' is' : 's are'} still unchecked. All
          confirmations are required before submission.
        </InlineAlert>
      )}

      <ConfigurationSummary config={config} />

      <SectionCard
        title="Declarations"
        description="These confirmations are recorded with the submitted version and reviewed by CuraNet."
        icon={<ScrollText className="h-4 w-4" />}
      >
        <div className="space-y-2.5">
          <CheckRow
            label="The information in this configuration is accurate"
            description="I confirm that the institution details, capacity, services and contacts are correct to the best of my knowledge."
            checked={confirmations.accuracy}
            onChange={(checked) => patch('confirmations.accuracy', checked)}
            error={errors['confirmations.accuracy']}
          />
          <CheckRow
            label="I am authorized to represent this institution"
            description="I have authority to submit this configuration and to nominate the initial administrator."
            checked={confirmations.authority}
            onChange={(checked) => patch('confirmations.authority', checked)}
            error={errors['confirmations.authority']}
          />
          <CheckRow
            label="The initial administrator is authorized to activate the institution"
            checked={confirmations.initialAdminAuthorized}
            onChange={(checked) =>
              patch('confirmations.initialAdminAuthorized', checked)
            }
            error={errors['confirmations.initialAdminAuthorized']}
          />
          <CheckRow
            label="I understand how access and roles will work"
            description="Role policies, workflow routing and user administration follow the configuration submitted here."
            checked={confirmations.accessUnderstood}
            onChange={(checked) => patch('confirmations.accessUnderstood', checked)}
            error={errors['confirmations.accessUnderstood']}
          />
          <CheckRow
            label="I accept the CuraNet terms of service"
            checked={confirmations.termsAccepted}
            onChange={(checked) => patch('confirmations.termsAccepted', checked)}
            error={errors['confirmations.termsAccepted']}
          />
          <CheckRow
            label="I accept CuraNet's data processing terms"
            description="Patient and institutional data will be processed to deliver the service, in line with applicable Ethiopian law."
            checked={confirmations.dataProcessingAccepted}
            onChange={(checked) => patch('confirmations.dataProcessingAccepted', checked)}
            error={errors['confirmations.dataProcessingAccepted']}
          />
        </div>
      </SectionCard>

      <div className="flex items-start gap-2 rounded-xl border border-charcoal/10 bg-white/45 px-4 py-3">
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal" />
        <p className="text-xs leading-relaxed text-charcoal/55">
          After submission, CuraNet reviews your configuration. If changes are needed, you
          will receive notes and can resubmit. Activation is a separate, deliberate step
          performed by an authorized CuraNet platform administrator with the initial
          administrator.
        </p>
      </div>
    </div>
  );
}
