import { Building2, HeartPulse, Landmark, MapPin, ShieldCheck, Stethoscope } from 'lucide-react';
import { INSTITUTION_TYPES, OWNERSHIP_TYPES, REGIONS } from '../../../lib/onboarding/options';
import {
  CheckRow,
  ChoiceCard,
  Field,
  SectionCard,
  SelectField,
  TextArea,
  TextInput,
} from '../ui';
import type { StepProps } from './StepProps';

const typeIcons = {
  hospital: <Building2 className="h-4 w-4" />,
  clinic: <Stethoscope className="h-4 w-4" />,
  specialized_center: <HeartPulse className="h-4 w-4" />,
};

export default function IdentityStep({ config, patch, errors }: StepProps) {
  const identity = config.identity;
  const rep = identity.representative;

  return (
    <div className="space-y-5">
      <SectionCard
        title="Legal identity"
        description="Use the name and registration details exactly as they appear on your license."
        icon={<Landmark className="h-4 w-4" />}
      >
        <div className="space-y-4">
          <Field
            label="Official registered name"
            htmlFor="officialName"
            required
            error={errors['identity.officialName']}
          >
            <TextInput
              id="officialName"
              value={identity.officialName}
              onChange={(event) => patch('identity.officialName', event.target.value)}
              invalid={Boolean(errors['identity.officialName'])}
              placeholder="e.g. St. Gabriel General Hospital"
            />
          </Field>

          <Field label="Institution type" required error={errors['identity.type']}>
            <div className="grid gap-2.5 sm:grid-cols-3">
              {INSTITUTION_TYPES.map((type) => (
                <ChoiceCard
                  key={type.value}
                  selected={identity.type === type.value}
                  onClick={() => patch('identity.type', type.value)}
                  title={type.label}
                  description={type.description}
                  icon={typeIcons[type.value]}
                />
              ))}
            </div>
          </Field>

          {identity.type === 'specialized_center' && (
            <Field
              label="Specialized service"
              htmlFor="specializedCategory"
              required
              error={errors['identity.specializedCategory']}
            >
              <TextInput
                id="specializedCategory"
                value={identity.specializedCategory}
                onChange={(event) => patch('identity.specializedCategory', event.target.value)}
                invalid={Boolean(errors['identity.specializedCategory'])}
                placeholder="e.g. Dental, ophthalmology, dialysis"
              />
            </Field>
          )}

          <Field label="Ownership" required error={errors['identity.ownership']}>
            <div className="flex flex-wrap gap-2">
              {OWNERSHIP_TYPES.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => patch('identity.ownership', option.value)}
                  className={`rounded-full border px-3.5 py-2 text-xs font-semibold transition-colors ${
                    identity.ownership === option.value
                      ? 'border-teal bg-teal text-white'
                      : 'border-charcoal/15 bg-white/70 text-charcoal/65 hover:border-charcoal/30'
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="License number"
              htmlFor="licenseNumber"
              required
              error={errors['identity.licenseNumber']}
            >
              <TextInput
                id="licenseNumber"
                value={identity.licenseNumber}
                onChange={(event) => patch('identity.licenseNumber', event.target.value)}
                invalid={Boolean(errors['identity.licenseNumber'])}
                placeholder="MoH / regional license number"
              />
            </Field>
            <Field label="License expiry year" htmlFor="licenseExpiryYear">
              <TextInput
                id="licenseExpiryYear"
                value={identity.licenseExpiryYear}
                onChange={(event) => patch('identity.licenseExpiryYear', event.target.value)}
                placeholder="e.g. 2028"
              />
            </Field>
          </div>
        </div>
      </SectionCard>

      <SectionCard
        title="Primary location"
        description="The address patients and partners will see. Branch-level addresses come next."
        icon={<MapPin className="h-4 w-4" />}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Country">
            <TextInput value={identity.country} readOnly />
          </Field>
          <Field label="Region" required error={errors['identity.region']}>
            <SelectField
              value={identity.region}
              options={REGIONS.map((region) => ({ value: region, label: region }))}
              placeholder="Select region"
              onChange={(event) => patch('identity.region', event.target.value)}
              invalid={Boolean(errors['identity.region'])}
            />
          </Field>
          <Field label="City / locality" required error={errors['identity.city']}>
            <TextInput
              value={identity.city}
              onChange={(event) => patch('identity.city', event.target.value)}
              invalid={Boolean(errors['identity.city'])}
              placeholder="e.g. Addis Ababa"
            />
          </Field>
          <Field label="Website" htmlFor="website">
            <TextInput
              id="website"
              value={identity.website}
              onChange={(event) => patch('identity.website', event.target.value)}
              placeholder="https://"
            />
          </Field>
        </div>
        <div className="mt-4">
          <Field label="Physical address" required error={errors['identity.address']}>
            <TextInput
              value={identity.address}
              onChange={(event) => patch('identity.address', event.target.value)}
              invalid={Boolean(errors['identity.address'])}
              placeholder="Street, building, sub-city"
            />
          </Field>
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Institutional email" required error={errors['identity.mainEmail']}>
            <TextInput
              type="email"
              value={identity.mainEmail}
              onChange={(event) => patch('identity.mainEmail', event.target.value)}
              invalid={Boolean(errors['identity.mainEmail'])}
              placeholder="info@institution.et"
            />
          </Field>
          <Field label="Main phone" required error={errors['identity.mainPhone']}>
            <TextInput
              value={identity.mainPhone}
              onChange={(event) => patch('identity.mainPhone', event.target.value)}
              invalid={Boolean(errors['identity.mainPhone'])}
              placeholder="+251 ..."
            />
          </Field>
        </div>
        <div className="mt-4">
          <Field
            label="A short description"
            hint="Optional · shown on internal summaries"
            htmlFor="about"
          >
            <TextArea
              id="about"
              value={identity.about}
              onChange={(event) => patch('identity.about', event.target.value)}
              placeholder="What should CuraNet know about your institution?"
            />
          </Field>
        </div>
      </SectionCard>

      <SectionCard
        title="Authorized representative"
        description="This person owns the onboarding submission and becomes the first institution administrator."
        icon={<ShieldCheck className="h-4 w-4" />}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name" required error={errors['identity.representative.name']}>
            <TextInput
              value={rep.name}
              onChange={(event) => patch('identity.representative.name', event.target.value)}
              invalid={Boolean(errors['identity.representative.name'])}
              placeholder="Full legal name"
            />
          </Field>
          <Field label="Job title" required error={errors['identity.representative.title']}>
            <TextInput
              value={rep.title}
              onChange={(event) => patch('identity.representative.title', event.target.value)}
              invalid={Boolean(errors['identity.representative.title'])}
              placeholder="e.g. Medical Director"
            />
          </Field>
          <Field
            label="Verified email"
            hint="Must match your signed-in account"
            required
            error={errors['identity.representative.email']}
          >
            <TextInput
              type="email"
              value={rep.email}
              onChange={(event) => patch('identity.representative.email', event.target.value)}
              invalid={Boolean(errors['identity.representative.email'])}
            />
          </Field>
          <Field label="Direct phone" required error={errors['identity.representative.phone']}>
            <TextInput
              value={rep.phone}
              onChange={(event) => patch('identity.representative.phone', event.target.value)}
              invalid={Boolean(errors['identity.representative.phone'])}
              placeholder="+251 ..."
            />
          </Field>
        </div>
        <div className="mt-4">
          <CheckRow
            label="I am authorized to configure this institution"
            description="I confirm that I have the authority to submit operational, financial and access-control decisions on behalf of this institution."
            checked={identity.authorityConfirmed}
            onChange={(checked) => patch('identity.authorityConfirmed', checked)}
            error={errors['identity.authorityConfirmed']}
          />
        </div>
      </SectionCard>
    </div>
  );
}
