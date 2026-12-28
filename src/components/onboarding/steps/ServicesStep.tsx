import { useMemo } from 'react';
import {
  AlertTriangle,
  Baby,
  BarChart3,
  BedDouble,
  Bell,
  Boxes,
  CalendarDays,
  ClipboardList,
  Droplets,
  Eye,
  FlaskConical,
  HeartPulse,
  Lock,
  Pill,
  Receipt,
  ScanLine,
  Scissors,
  ShieldCheck,
  ShoppingCart,
  Siren,
  Smartphone,
  Smile,
  Stethoscope,
  Store,
  Video,
} from 'lucide-react';
import { createId } from '../../../lib/onboarding/defaults';
import {
  IMAGING_MODALITIES,
  LAB_SECTIONS,
  NOTIFICATION_CHANNELS,
  NOTIFICATION_EVENTS,
  SPECIALTIES,
} from '../../../lib/onboarding/options';
import {
  FALLBACK_MODULE_CATALOGUE,
  fallbackPlanEntitlement,
  getDependentsEnabled,
  getMissingDependencies,
  type ModuleCatalogItem,
} from '../../../lib/modules/catalogue';
import {
  AddButton,
  ChipGroup,
  ChoiceCard,
  Field,
  NumberInput,
  SectionCard,
  SelectField,
  TextInput,
  ToggleRow,
} from '../ui';
import type { StepProps } from './StepProps';

const serviceIcons: Record<string, React.ReactNode> = {
  patient_registration: <ClipboardList className="h-4 w-4" />,
  appointments: <CalendarDays className="h-4 w-4" />,
  outpatient: <Stethoscope className="h-4 w-4" />,
  inpatient: <BedDouble className="h-4 w-4" />,
  emergency: <Siren className="h-4 w-4" />,
  surgery: <Scissors className="h-4 w-4" />,
  maternity: <Baby className="h-4 w-4" />,
  laboratory: <FlaskConical className="h-4 w-4" />,
  imaging: <ScanLine className="h-4 w-4" />,
  dental: <Smile className="h-4 w-4" />,
  ophthalmology: <Eye className="h-4 w-4" />,
  dialysis: <Droplets className="h-4 w-4" />,
  telehealth: <Video className="h-4 w-4" />,
  pharmacy: <Pill className="h-4 w-4" />,
  inventory: <Boxes className="h-4 w-4" />,
  procurement: <ShoppingCart className="h-4 w-4" />,
  billing: <Receipt className="h-4 w-4" />,
  insurance: <ShieldCheck className="h-4 w-4" />,
  reports: <BarChart3 className="h-4 w-4" />,
  notifications: <Bell className="h-4 w-4" />,
  patient_app: <Smartphone className="h-4 w-4" />,
};

const pharmacyLocations = [
  { value: 'main', label: 'Main pharmacy' },
  { value: 'branch', label: 'Branch pharmacies' },
  { value: 'after_hours', label: 'After-hours pharmacy' },
  { value: 'external', label: 'External pharmacy' },
];

const payerOptions = [
  { value: 'NHIF', label: 'NHIF' },
  { value: 'CBHI', label: 'CBHI' },
  { value: 'private', label: 'Private insurer' },
  { value: 'corporate', label: 'Corporate scheme' },
  { value: 'self_pay', label: 'Self-pay' },
  { value: 'other', label: 'Other payer' },
];

export default function ServicesStep({
  config,
  patch,
  errors,
  moduleCatalogue,
  planEntitlement,
}: StepProps) {
  const services = config.services;
  const details = services.details;
  const selected = services.selected;
  const catalogue = moduleCatalogue ?? FALLBACK_MODULE_CATALOGUE;
  const plan = planEntitlement ?? fallbackPlanEntitlement(undefined);
  const allowedSet = useMemo(() => new Set(plan.allowed_module_ids), [plan.allowed_module_ids]);
  const coreIds = useMemo(() => catalogue.filter((m) => m.is_core).map((m) => m.id), [catalogue]);
  const coreSet = useMemo(() => new Set(coreIds), [coreIds]);

  const isSelected = (id: string) => coreSet.has(id) || selected.includes(id);

  const nonCoreSelectedCount = useMemo(
    () => selected.filter((id) => !coreSet.has(id)).length,
    [coreSet, selected],
  );

  const atLimit = plan.max_modules !== null && nonCoreSelectedCount >= plan.max_modules;

  const groupedCatalogue = useMemo(() => {
    const groups = new Map<string, ModuleCatalogItem[]>();
    for (const mod of catalogue) {
      const list = groups.get(mod.group_name) ?? [];
      list.push(mod);
      groups.set(mod.group_name, list);
    }
    return Array.from(groups.entries());
  }, [catalogue]);

  const activeDependencyWarnings = useMemo(() => {
    const effective = new Set([...coreIds, ...selected]);
    const list: string[] = [];
    for (const id of selected) {
      const missing = getMissingDependencies(id, effective, catalogue);
      if (missing.length > 0) {
        const modName = catalogue.find((m) => m.id === id)?.name ?? id;
        list.push(`${modName} needs ${missing.map((m) => m.name).join(', ')}`);
      }
    }
    return list;
  }, [catalogue, coreIds, selected]);

  const toggleService = (mod: ModuleCatalogItem) => {
    if (mod.is_core) return;
    if (mod.status === 'coming_soon') return;
    if (!allowedSet.has(mod.id)) return;

    if (selected.includes(mod.id)) {
      const dependents = getDependentsEnabled(mod.id, selected, catalogue);
      if (dependents.length > 0) {
        // Still allow turning off with warning, or remove dependent notice right away
        patch(
          'services.selected',
          selected.filter((service) => service !== mod.id),
        );
        return;
      }
      patch(
        'services.selected',
        selected.filter((service) => service !== mod.id),
      );
      return;
    }

    if (atLimit) return;
    patch('services.selected', [...selected, mod.id]);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#ddd5fa] bg-[#f4f1fd] px-5 py-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#582BE8]">
            Current Subscription Plan
          </p>
          <p className="mt-0.5 text-base font-bold text-[#16132b]">
            {plan.name}{' '}
            <span className="text-xs font-medium text-[#5d5878]">
              · {plan.price.toLocaleString()} ETB / month
            </span>
          </p>
        </div>
        <div className="rounded-xl bg-white px-4 py-2 text-right shadow-sm">
          <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[#7c7696]">
            Optional modules used
          </p>
          <p className="text-sm font-bold text-[#16132b]">
            {nonCoreSelectedCount} / {plan.max_modules === null ? 'Unlimited' : plan.max_modules}
            <span className="ml-1.5 text-[11px] font-normal text-[#6b6485]">
              (+ {coreIds.length} core included)
            </span>
          </p>
        </div>
      </div>

      {activeDependencyWarnings.length > 0 && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-semibold">Module dependencies needed</p>
            <p className="mt-0.5">{activeDependencyWarnings.join(' · ')}</p>
          </div>
        </div>
      )}

      {atLimit && (
        <div className="rounded-xl border border-[#ddd5fa] bg-white px-4 py-2.5 text-xs text-[#4620c4]">
          You have reached your {plan.name} limit of <strong>{plan.max_modules}</strong> optional module(s). Turn one off to pick another, or contact CuraNet to upgrade.
        </div>
      )}

      <SectionCard
        title="Module Catalogue"
        description="Core modules are always included. Modules outside your plan show Upgrade required; Coming soon modules cannot be turned on yet."
      >
        <div className="space-y-6">
          {groupedCatalogue.map(([groupName, groupMods]) => (
            <div key={groupName}>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#7c7696]">
                {groupName}
              </p>
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {groupMods.map((mod) => {
                  const checked = isSelected(mod.id);
                  const comingSoon = mod.status === 'coming_soon';
                  const planLocked = !mod.is_core && !comingSoon && !allowedSet.has(mod.id);
                  const limitLocked = !mod.is_core && !comingSoon && !planLocked && !checked && atLimit;
                  const disabled = mod.is_core || comingSoon || planLocked || limitLocked;
                  const missingDeps =
                    checked && !mod.is_core
                      ? getMissingDependencies(mod.id, [...coreIds, ...selected], catalogue)
                      : [];

                  return (
                    <ChoiceCard
                      key={mod.id}
                      selected={checked}
                      disabled={comingSoon || planLocked || limitLocked}
                      onClick={() => toggleService(mod)}
                      title={mod.name}
                      description={
                        missingDeps.length > 0
                          ? `Requires: ${missingDeps.map((d) => d.name).join(', ')}`
                          : mod.dependencies.length > 0
                            ? `${mod.description} (Needs ${mod.dependencies.join(', ')})`
                            : mod.description
                      }
                      icon={
                        planLocked || comingSoon ? (
                          <Lock className="h-4 w-4" />
                        ) : (
                          serviceIcons[mod.id] ?? <ClipboardList className="h-4 w-4" />
                        )
                      }
                      meta={
                        mod.is_core ? (
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.08em] text-emerald-700">
                            Core · Always on
                          </span>
                        ) : comingSoon ? (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.08em] text-slate-600">
                            Coming soon
                          </span>
                        ) : planLocked ? (
                          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.08em] text-amber-700">
                            Upgrade required
                          </span>
                        ) : disabled ? (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.08em] text-slate-600">
                            Limit reached
                          </span>
                        ) : (
                          <span className="rounded-full bg-[#f4f1fd] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.08em] text-[#4620c4]">
                            Included
                          </span>
                        )
                      }
                    />
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        {errors['services.selected'] && (
          <p className="mt-3 text-xs text-red-600">{errors['services.selected']}</p>
        )}
      </SectionCard>

      {isSelected('appointments') && (
        <SectionCard
          title="Appointments & scheduling"
          description="How patients reach your clinicians."
          icon={<CalendarDays className="h-4 w-4" />}
        >
          <ToggleRow
            label="Allow patient self-booking"
            description="Patients can request or confirm appointments from the CuraNet patient app."
            checked={details.appointments.selfBooking}
            onChange={(checked) => patch('services.details.appointments.selfBooking', checked)}
          />
          {details.appointments.selfBooking && (
            <div className="mt-3">
              <Field
                label="Bookable departments"
                error={errors['services.details.appointments.bookableDepartments']}
              >
                <div className="flex flex-wrap gap-1.5">
                  {config.organization.departments.map((department) => {
                    const active = details.appointments.bookableDepartments.includes(
                      department.id,
                    );
                    return (
                      <button
                        key={department.id}
                        type="button"
                        onClick={() =>
                          patch(
                            'services.details.appointments.bookableDepartments',
                            active
                              ? details.appointments.bookableDepartments.filter(
                                  (id) => id !== department.id,
                                )
                              : [...details.appointments.bookableDepartments, department.id],
                          )
                        }
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                          active
                            ? 'border-teal bg-teal text-white'
                            : 'border-charcoal/15 bg-white text-charcoal/55'
                        }`}
                      >
                        {department.name}
                      </button>
                    );
                  })}
                </div>
              </Field>
            </div>
          )}
        </SectionCard>
      )}

      {isSelected('outpatient') && (
        <SectionCard
          title="Outpatient care"
          description="Consultation capacity and specialties offered."
          icon={<Stethoscope className="h-4 w-4" />}
        >
          <div className="grid gap-4 sm:grid-cols-[180px_1fr]">
            <Field label="Consultation rooms">
              <NumberInput
                value={details.outpatient.consultationRooms}
                onChange={(value) => patch('services.details.outpatient.consultationRooms', value)}
                suffix="rooms"
              />
            </Field>
            <Field label="Specialties">
              <ChipGroup
                options={SPECIALTIES.map((specialty) => ({ value: specialty, label: specialty }))}
                selected={details.outpatient.specialties}
                onChange={(next) => patch('services.details.outpatient.specialties', next)}
              />
            </Field>
          </div>
        </SectionCard>
      )}

      {isSelected('inpatient') && (
        <SectionCard
          title="Inpatient wards"
          description="Add each ward and its bed count."
          icon={<BedDouble className="h-4 w-4" />}
          action={
            <AddButton
              onClick={() =>
                patch('services.details.inpatient.wards', [
                  ...details.inpatient.wards,
                  {
                    id: createId('ward'),
                    name: '',
                    beds: 0,
                    department: 'nursing',
                  },
                ])
              }
            >
              Add ward
            </AddButton>
          }
        >
          <div className="space-y-2">
            {details.inpatient.wards.map((ward, index) => (
              <div
                key={ward.id}
                className="grid gap-2 rounded-xl border border-charcoal/10 bg-white/50 p-3 sm:grid-cols-[1fr_130px_1fr_auto]"
              >
                <Field
                  label="Ward name"
                  error={errors[`services.details.inpatient.wards.${index}.name`]}
                >
                  <TextInput
                    value={ward.name}
                    onChange={(event) =>
                      patch(
                        'services.details.inpatient.wards',
                        details.inpatient.wards.map((item, itemIndex) =>
                          itemIndex === index ? { ...item, name: event.target.value } : item,
                        ),
                      )
                    }
                    invalid={Boolean(errors[`services.details.inpatient.wards.${index}.name`])}
                    placeholder="e.g. Medical Ward A"
                  />
                </Field>
                <Field
                  label="Beds"
                  error={errors[`services.details.inpatient.wards.${index}.beds`]}
                >
                  <NumberInput
                    value={ward.beds}
                    onChange={(value) =>
                      patch(
                        'services.details.inpatient.wards',
                        details.inpatient.wards.map((item, itemIndex) =>
                          itemIndex === index ? { ...item, beds: value } : item,
                        ),
                      )
                    }
                    invalid={Boolean(errors[`services.details.inpatient.wards.${index}.beds`])}
                  />
                </Field>
                <Field label="Department">
                  <SelectField
                    value={ward.department}
                    options={config.organization.departments.map((department) => ({
                      value: department.id,
                      label: department.name,
                    }))}
                    onChange={(event) =>
                      patch(
                        'services.details.inpatient.wards',
                        details.inpatient.wards.map((item, itemIndex) =>
                          itemIndex === index
                            ? { ...item, department: event.target.value }
                            : item,
                        ),
                      )
                    }
                  />
                </Field>
                <div className="flex items-end pb-1">
                  <button
                    type="button"
                    onClick={() =>
                      patch(
                        'services.details.inpatient.wards',
                        details.inpatient.wards.filter((_, itemIndex) => itemIndex !== index),
                      )
                    }
                    className="rounded-lg px-2 py-1 text-[11px] font-medium text-charcoal/35 hover:bg-red-50 hover:text-red-600"
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
          {errors['services.details.inpatient.wards'] && (
            <p className="mt-2 text-xs text-[#a74b42]">
              {errors['services.details.inpatient.wards']}
            </p>
          )}
        </SectionCard>
      )}

      {isSelected('emergency') && (
        <SectionCard
          title="Emergency"
          description="Coverage and resuscitation capacity."
          icon={<Siren className="h-4 w-4" />}
        >
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Operating hours">
              <SelectField
                value={details.emergency.hours}
                options={[
                  { value: '24/7', label: '24/7' },
                  { value: 'day', label: 'Daytime only' },
                  { value: 'on_call', label: 'On-call' },
                ]}
                onChange={(event) => patch('services.details.emergency.hours', event.target.value)}
              />
            </Field>
            <Field label="Resuscitation bays">
              <NumberInput
                value={details.emergency.resuscitationBays}
                onChange={(value) =>
                  patch('services.details.emergency.resuscitationBays', value)
                }
              />
            </Field>
            <div className="flex items-end pb-1">
              <ToggleRow
                label="Structured triage"
                checked={details.emergency.triage}
                onChange={(checked) => patch('services.details.emergency.triage', checked)}
              />
            </div>
          </div>
        </SectionCard>
      )}

      {isSelected('laboratory') && (
        <SectionCard
          title="Laboratory"
          description="Sections, collection points and reference testing."
          icon={<FlaskConical className="h-4 w-4" />}
        >
          <Field
            label="Laboratory sections"
            error={errors['services.details.laboratory.sections']}
          >
            <ChipGroup
              options={LAB_SECTIONS.map((section) => ({ value: section, label: section }))}
              selected={details.laboratory.sections}
              onChange={(next) => patch('services.details.laboratory.sections', next)}
            />
          </Field>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field label="Sample collection points">
              <NumberInput
                value={details.laboratory.sampleCollectionPoints}
                onChange={(value) =>
                  patch('services.details.laboratory.sampleCollectionPoints', value)
                }
                suffix="points"
              />
            </Field>
            <div className="flex items-end pb-1">
              <ToggleRow
                label="Use an external reference laboratory"
                checked={details.laboratory.externalReferenceLab}
                onChange={(checked) =>
                  patch('services.details.laboratory.externalReferenceLab', checked)
                }
              />
            </div>
          </div>
        </SectionCard>
      )}

      {isSelected('imaging') && (
        <SectionCard
          title="Imaging"
          description="Modalities and radiologist coverage."
          icon={<ScanLine className="h-4 w-4" />}
        >
          <Field
            label="Available modalities"
            error={errors['services.details.imaging.modalities']}
          >
            <ChipGroup
              options={IMAGING_MODALITIES.map((modality) => ({
                value: modality,
                label: modality,
              }))}
              selected={details.imaging.modalities}
              onChange={(next) => patch('services.details.imaging.modalities', next)}
            />
          </Field>
          <div className="mt-4 max-w-xs">
            <Field label="Radiologists / reporting clinicians">
              <NumberInput
                value={details.imaging.radiologists}
                onChange={(value) => patch('services.details.imaging.radiologists', value)}
                suffix="people"
              />
            </Field>
          </div>
        </SectionCard>
      )}

      {isSelected('pharmacy') && (
        <SectionCard
          title="Pharmacy"
          description="Where medicines are stored and dispensed."
          icon={<Pill className="h-4 w-4" />}
        >
          <Field
            label="Pharmacy locations"
            error={errors['services.details.pharmacy.locations']}
          >
            <ChipGroup
              options={pharmacyLocations}
              selected={details.pharmacy.locations}
              onChange={(next) => patch('services.details.pharmacy.locations', next)}
            />
          </Field>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            <ToggleRow
              label="After-hours dispensing"
              checked={details.pharmacy.afterHours}
              onChange={(checked) => patch('services.details.pharmacy.afterHours', checked)}
            />
            <ToggleRow
              label="Controlled medicines register"
              description="Track controlled drugs with an auditable register."
              checked={details.pharmacy.controlledRegister}
              onChange={(checked) =>
                patch('services.details.pharmacy.controlledRegister', checked)
              }
            />
          </div>
        </SectionCard>
      )}

      {isSelected('inventory') && (
        <SectionCard
          title="Inventory"
          description="How stock is tracked across stores."
          icon={<Boxes className="h-4 w-4" />}
        >
          <div className="grid gap-2 sm:grid-cols-2">
            <ToggleRow
              label="Track batches"
              checked={details.inventory.trackBatches}
              onChange={(checked) => patch('services.details.inventory.trackBatches', checked)}
            />
            <ToggleRow
              label="Track expiry dates"
              checked={details.inventory.trackExpiry}
              onChange={(checked) => patch('services.details.inventory.trackExpiry', checked)}
            />
          </div>
          <div className="mt-3 max-w-xs">
            <Field label="Number of stores">
              <NumberInput
                value={details.inventory.storeCount}
                onChange={(value) => patch('services.details.inventory.storeCount', value)}
                suffix="stores"
              />
            </Field>
          </div>
        </SectionCard>
      )}

      {isSelected('procurement') && (
        <SectionCard
          title="Procurement"
          description="Requisition and store structure."
          icon={<ShoppingCart className="h-4 w-4" />}
        >
          <Field
            label="Store structure"
            error={errors['services.details.procurement.storeStructure']}
          >
            <TextInput
              value={details.procurement.storeStructure}
              onChange={(event) =>
                patch('services.details.procurement.storeStructure', event.target.value)
              }
              invalid={Boolean(errors['services.details.procurement.storeStructure'])}
              placeholder="e.g. Central store plus one store per branch"
            />
          </Field>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field label="Central stores">
              <NumberInput
                value={details.procurement.centralStores}
                onChange={(value) => patch('services.details.procurement.centralStores', value)}
              />
            </Field>
            <Field label="Branch stores">
              <NumberInput
                value={details.procurement.branchStores}
                onChange={(value) => patch('services.details.procurement.branchStores', value)}
              />
            </Field>
          </div>
        </SectionCard>
      )}

      {isSelected('billing') && (
        <SectionCard
          title="Billing"
          description="Cash points and revenue handling."
          icon={<Receipt className="h-4 w-4" />}
        >
          <div className="grid gap-2 sm:grid-cols-2">
            <ToggleRow
              label="Corporate billing"
              checked={details.billing.corporateBilling}
              onChange={(checked) =>
                patch('services.details.billing.corporateBilling', checked)
              }
            />
            <ToggleRow
              label="Advance payments"
              checked={details.billing.advancePayments}
              onChange={(checked) => patch('services.details.billing.advancePayments', checked)}
            />
          </div>
          <div className="mt-3 max-w-xs">
            <Field label="Cash / payment points">
              <NumberInput
                value={details.billing.cashPoints}
                onChange={(value) => patch('services.details.billing.cashPoints', value)}
                suffix="points"
              />
            </Field>
          </div>
        </SectionCard>
      )}

      {isSelected('insurance') && (
        <SectionCard
          title="Insurance & claims"
          description="Payer arrangements and claims workflow."
          icon={<ShieldCheck className="h-4 w-4" />}
        >
          <Field
            label="Payers"
            error={errors['services.details.insurance.payers']}
          >
            <ChipGroup
              options={payerOptions}
              selected={details.insurance.payers}
              onChange={(next) => patch('services.details.insurance.payers', next)}
            />
          </Field>
          <div className="mt-4 max-w-sm">
            <Field label="Claims workflow">
              <SelectField
                value={details.insurance.claimsWorkflow}
                options={[
                  { value: 'manual', label: 'Manual claim preparation' },
                  { value: 'electronic', label: 'Electronic submission' },
                  { value: 'mixed', label: 'Mixed' },
                ]}
                placeholder="Select claims workflow"
                onChange={(event) =>
                  patch('services.details.insurance.claimsWorkflow', event.target.value)
                }
              />
            </Field>
          </div>
        </SectionCard>
      )}

      {isSelected('notifications') && (
        <SectionCard
          title="Notifications"
          description="What patients and staff are told, and through which channels."
          icon={<Bell className="h-4 w-4" />}
        >
          <Field
            label="Events"
            error={errors['services.details.notifications.events']}
          >
            <ChipGroup
              options={NOTIFICATION_EVENTS}
              selected={details.notifications.events}
              onChange={(next) => patch('services.details.notifications.events', next)}
            />
          </Field>
          <div className="mt-4">
            <Field label="Channels">
              <ChipGroup
                options={NOTIFICATION_CHANNELS}
                selected={details.notifications.channels}
                onChange={(next) => patch('services.details.notifications.channels', next)}
              />
            </Field>
          </div>
        </SectionCard>
      )}

      {(isSelected('maternity') ||
        isSelected('surgery') ||
        isSelected('dialysis') ||
        isSelected('dental') ||
        isSelected('ophthalmology') ||
        isSelected('telehealth')) && (
        <SectionCard
          title="Specialized capacity"
          description="A few numbers to size these services correctly."
          icon={<HeartPulse className="h-4 w-4" />}
        >
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {isSelected('maternity') && (
              <>
                <Field label="Delivery rooms">
                  <NumberInput
                    value={details.maternity.deliveryRooms}
                    onChange={(value) =>
                      patch('services.details.maternity.deliveryRooms', value)
                    }
                  />
                </Field>
                <Field label="Antenatal beds">
                  <NumberInput
                    value={details.maternity.antenatalBeds}
                    onChange={(value) =>
                      patch('services.details.maternity.antenatalBeds', value)
                    }
                  />
                </Field>
              </>
            )}
            {isSelected('surgery') && (
              <>
                <Field label="Operating theatres">
                  <NumberInput
                    value={details.surgery.theatres}
                    onChange={(value) => patch('services.details.surgery.theatres', value)}
                  />
                </Field>
                <Field label="Recovery beds">
                  <NumberInput
                    value={details.surgery.recoveryBeds}
                    onChange={(value) => patch('services.details.surgery.recoveryBeds', value)}
                  />
                </Field>
              </>
            )}
            {isSelected('dialysis') && (
              <>
                <Field label="Dialysis chairs">
                  <NumberInput
                    value={details.dialysis.chairs}
                    onChange={(value) => patch('services.details.dialysis.chairs', value)}
                  />
                </Field>
                <Field label="Sessions per week">
                  <NumberInput
                    value={details.dialysis.sessionsPerWeek}
                    onChange={(value) =>
                      patch('services.details.dialysis.sessionsPerWeek', value)
                    }
                  />
                </Field>
              </>
            )}
            {isSelected('dental') && (
              <>
                <Field label="Dental chairs">
                  <NumberInput
                    value={details.dental.chairs}
                    onChange={(value) => patch('services.details.dental.chairs', value)}
                  />
                </Field>
                <Field label="Dental specialists">
                  <NumberInput
                    value={details.dental.specialists}
                    onChange={(value) => patch('services.details.dental.specialists', value)}
                  />
                </Field>
              </>
            )}
            {isSelected('ophthalmology') && (
              <>
                <Field label="Consultation rooms">
                  <NumberInput
                    value={details.ophthalmology.consultationRooms}
                    onChange={(value) =>
                      patch('services.details.ophthalmology.consultationRooms', value)
                    }
                  />
                </Field>
                <Field label="Procedure rooms">
                  <NumberInput
                    value={details.ophthalmology.procedureRooms}
                    onChange={(value) =>
                      patch('services.details.ophthalmology.procedureRooms', value)
                    }
                  />
                </Field>
              </>
            )}
            {isSelected('telehealth') && (
              <>
                <div className="sm:col-span-2">
                  <ToggleRow
                    label="Telehealth enabled at launch"
                    checked={details.telehealth.enabled}
                    onChange={(checked) =>
                      patch('services.details.telehealth.enabled', checked)
                    }
                  />
                </div>
                <Field label="Telehealth providers">
                  <NumberInput
                    value={details.telehealth.providers}
                    onChange={(value) =>
                      patch('services.details.telehealth.providers', value)
                    }
                  />
                </Field>
              </>
            )}
          </div>
        </SectionCard>
      )}

      {isSelected('patient_app') && (
        <div className="rounded-2xl border border-teal/25 bg-teal/[0.045] p-4">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal/10 text-teal">
              <Smartphone className="h-4 w-4" />
            </span>
            <div>
              <p className="text-sm font-semibold text-charcoal">Patient app enabled</p>
              <p className="mt-1 text-xs leading-relaxed text-charcoal/55">
                You will confirm whether app integration is required at launch in the
                Integrations chapter. Patient branding and content are configured after
                activation.
              </p>
            </div>
          </div>
        </div>
      )}

      <div className="flex items-center gap-2 rounded-xl border border-charcoal/10 bg-white/40 px-4 py-3 text-xs text-charcoal/50">
        <Store className="h-3.5 w-3.5" />
        CuraNet subscription pricing and commercial plan terms are managed by CuraNet and
        are not editable in onboarding.
      </div>
    </div>
  );
}
