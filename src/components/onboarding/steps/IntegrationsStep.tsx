import { DatabaseZap, Image as ImageIcon, Plug, Smartphone } from 'lucide-react';
import { createId } from '../../../lib/onboarding/defaults';
import {
  DATA_CATEGORIES,
  DATA_FORMATS,
  INTEGRATION_STATUS_OPTIONS,
  SYSTEM_OPTIONS,
} from '../../../lib/onboarding/options';
import {
  AddButton,
  CheckRow,
  ChipGroup,
  Field,
  InlineAlert,
  RemoveButton,
  SectionCard,
  SelectField,
  TextArea,
  TextInput,
  ToggleRow,
} from '../ui';
import type { StepProps } from './StepProps';

export default function IntegrationsStep({ config, patch, errors }: StepProps) {
  const integrations = config.integrations;
  const migration = integrations.migration;
  const requiresPatientApp = config.services.selected.includes('patient_app');

  return (
    <div className="space-y-5">
      <SectionCard
        title="Data migration"
        description="Bring existing records into CuraNet safely, with clear ownership and validation."
        icon={<DatabaseZap className="h-4 w-4" />}
      >
        <ToggleRow
          label="We need to migrate existing data"
          description="If you are starting fresh, you can skip this chapter."
          checked={integrations.migrationRequired}
          onChange={(checked) => patch('integrations.migrationRequired', checked)}
        />

        {integrations.migrationRequired && (
          <div className="mt-4 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Source system"
                required
                error={errors['integrations.migration.sourceSystem']}
              >
                <TextInput
                  value={migration.sourceSystem}
                  onChange={(event) =>
                    patch('integrations.migration.sourceSystem', event.target.value)
                  }
                  placeholder="e.g. Legacy HIS, Excel, paper registry"
                  invalid={Boolean(errors['integrations.migration.sourceSystem'])}
                />
              </Field>
              <Field
                label="Estimated records"
                error={errors['integrations.migration.recordsEstimate']}
              >
                <TextInput
                  value={migration.recordsEstimate}
                  onChange={(event) =>
                    patch('integrations.migration.recordsEstimate', event.target.value)
                  }
                  placeholder="e.g. 42,000 patient records"
                />
              </Field>
            </div>

            <Field
              label="Data categories"
              required
              error={errors['integrations.migration.dataCategories']}
            >
              <ChipGroup
                options={DATA_CATEGORIES.map((category) => ({
                  value: category,
                  label: category,
                }))}
                selected={migration.dataCategories}
                onChange={(next) => patch('integrations.migration.dataCategories', next)}
              />
            </Field>

            <Field
              label="Available formats"
              error={errors['integrations.migration.formats']}
            >
              <ChipGroup
                options={DATA_FORMATS.map((format) => ({
                  value: format,
                  label: format,
                }))}
                selected={migration.formats}
                onChange={(next) => patch('integrations.migration.formats', next)}
              />
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Migration contact">
                <TextInput
                  value={migration.contact}
                  onChange={(event) =>
                    patch('integrations.migration.contact', event.target.value)
                  }
                  placeholder="Name, email or phone"
                />
              </Field>
              <Field label="Target timeframe">
                <SelectField
                  value={migration.timeframe}
                  options={[
                    { value: 'launch', label: 'Before launch' },
                    { value: '30_days', label: 'Within 30 days' },
                    { value: '60_days', label: 'Within 60 days' },
                    { value: '90_days', label: 'Within 90 days' },
                  ]}
                  placeholder="Select timeframe"
                  onChange={(event) =>
                    patch('integrations.migration.timeframe', event.target.value)
                  }
                />
              </Field>
              <Field label="Validation owner">
                <TextInput
                  value={migration.validationOwner}
                  onChange={(event) =>
                    patch('integrations.migration.validationOwner', event.target.value)
                  }
                  placeholder="Who signs off migrated data?"
                />
              </Field>
              <Field label="Notes">
                <TextArea
                  value={migration.notes}
                  onChange={(event) =>
                    patch('integrations.migration.notes', event.target.value)
                  }
                  placeholder="Known data quality issues, duplicate risks, cut-over constraints"
                />
              </Field>
            </div>

            <CheckRow
              label="We are authorized to migrate this data"
              description="The institution holds the legal right to transfer these records to CuraNet."
              checked={migration.authorizationConfirmed}
              onChange={(checked) =>
                patch('integrations.migration.authorizationConfirmed', checked)
              }
              error={errors['integrations.migration.authorizationConfirmed']}
            />
          </div>
        )}
      </SectionCard>

      <SectionCard
        title="Existing systems"
        description="Tell us what you use today so we can plan integration priorities."
        icon={<Plug className="h-4 w-4" />}
      >
        <Field label="Systems in use">
          <ChipGroup
            options={SYSTEM_OPTIONS.map((system) => ({
              value: system,
              label: system,
            }))}
            selected={integrations.existingSystems}
            onChange={(next) => patch('integrations.existingSystems', next)}
          />
        </Field>

        <div className="mt-4 flex items-center justify-between">
          <p className="text-xs font-semibold uppercase tracking-[0.1em] text-charcoal/45">
            Integration requests
          </p>
          <AddButton
            onClick={() =>
              patch('integrations.integrationRequests', [
                ...integrations.integrationRequests,
                {
                  id: createId('integration'),
                  system: '',
                  function: '',
                  status: 'needed',
                  owner: '',
                },
              ])
            }
          >
            Add request
          </AddButton>
        </div>

        <div className="mt-2.5 space-y-2.5">
          {integrations.integrationRequests.length === 0 && (
            <p className="rounded-xl border border-dashed border-charcoal/15 px-4 py-5 text-center text-xs text-charcoal/45">
              No integration requests yet. Add one if a system must connect at launch.
            </p>
          )}
          {integrations.integrationRequests.map((request, index) => (
            <div
              key={request.id}
              className="rounded-xl border border-charcoal/10 bg-white/50 p-3.5"
            >
              <div className="mb-3 flex items-center justify-between">
                <p className="text-xs font-semibold text-charcoal/55">
                  Integration {index + 1}
                </p>
                <RemoveButton
                  label="Remove integration"
                  onClick={() =>
                    patch(
                      'integrations.integrationRequests',
                      integrations.integrationRequests.filter(
                        (_, itemIndex) => itemIndex !== index,
                      ),
                    )
                  }
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Field
                  label="System"
                  error={errors[`integrations.integrationRequests.${index}.system`]}
                >
                  <TextInput
                    value={request.system}
                    onChange={(event) =>
                      patch(
                        'integrations.integrationRequests',
                        integrations.integrationRequests.map((item, itemIndex) =>
                          itemIndex === index
                            ? { ...item, system: event.target.value }
                            : item,
                        ),
                      )
                    }
                    placeholder="e.g. insurance portal"
                  />
                </Field>
                <Field label="Function">
                  <TextInput
                    value={request.function}
                    onChange={(event) =>
                      patch(
                        'integrations.integrationRequests',
                        integrations.integrationRequests.map((item, itemIndex) =>
                          itemIndex === index
                            ? { ...item, function: event.target.value }
                            : item,
                        ),
                      )
                    }
                    placeholder="Eligibility, results, claims..."
                  />
                </Field>
                <Field label="Priority">
                  <SelectField
                    value={request.status}
                    options={INTEGRATION_STATUS_OPTIONS}
                    onChange={(event) =>
                      patch(
                        'integrations.integrationRequests',
                        integrations.integrationRequests.map((item, itemIndex) =>
                          itemIndex === index
                            ? { ...item, status: event.target.value }
                            : item,
                        ),
                      )
                    }
                  />
                </Field>
                <Field label="Owner">
                  <TextInput
                    value={request.owner}
                    onChange={(event) =>
                      patch(
                        'integrations.integrationRequests',
                        integrations.integrationRequests.map((item, itemIndex) =>
                          itemIndex === index
                            ? { ...item, owner: event.target.value }
                            : item,
                        ),
                      )
                    }
                    placeholder="Internal owner"
                  />
                </Field>
              </div>
            </div>
          ))}
        </div>
      </SectionCard>

      <SectionCard
        title="Patient access & credentials"
        description="How patients reach CuraNet and how external systems authenticate."
        icon={<Smartphone className="h-4 w-4" />}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Alerts email">
            <TextInput
              type="email"
              value={integrations.alertsEmail}
              onChange={(event) =>
                patch('integrations.alertsEmail', event.target.value)
              }
              placeholder="operations@institution.et"
            />
          </Field>
          <div className="flex items-end pb-1">
            <ToggleRow
              label="Patient mobile app required"
              description={
                requiresPatientApp
                  ? 'You selected the patient app service. CuraNet will enable it.'
                  : 'Enable if patients should book and view results on mobile.'
              }
              checked={integrations.patientAppRequired}
              onChange={(checked) => patch('integrations.patientAppRequired', checked)}
            />
          </div>
        </div>

        <div className="mt-4">
          <CheckRow
            label="I understand credentials must be shared through a secure channel"
            description="Never send API keys, passwords or patient data by email. CuraNet will provide a secure exchange process."
            checked={integrations.credentialProcessAcknowledged}
            onChange={(checked) =>
              patch('integrations.credentialProcessAcknowledged', checked)
            }
            error={errors['integrations.credentialProcessAcknowledged']}
          />
        </div>
      </SectionCard>

      <InlineAlert tone="warning" title="No credentials are collected here">
        This onboarding form never asks for live system passwords or API secrets. Any
        integration credentials are exchanged after review through CuraNet's secure
        provisioning process.
      </InlineAlert>

      <div className="flex items-center gap-2 rounded-xl border border-charcoal/10 bg-white/45 px-4 py-3 text-xs text-charcoal/50">
        <ImageIcon className="h-4 w-4 shrink-0 text-charcoal/35" />
        Supporting documents can be added after activation through the CuraNet document
        workspace.
      </div>
    </div>
  );
}
