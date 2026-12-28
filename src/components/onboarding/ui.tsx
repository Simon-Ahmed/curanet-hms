import { clsx } from 'clsx';
import { AlertCircle, Check, Loader2, Plus, X } from 'lucide-react';
import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react';

export function Field({
  label,
  htmlFor,
  hint,
  error,
  required,
  children,
  className,
}: {
  label: string;
  htmlFor?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={clsx('space-y-1.5', className)}>
      <div className="flex items-baseline justify-between gap-3">
        <label
          htmlFor={htmlFor}
          className="text-[12px] font-semibold uppercase tracking-[0.09em] text-charcoal/70"
        >
          {label}
          {required && <span className="ml-1 text-[#b05a4f]">*</span>}
        </label>
        {hint && <span className="text-[11px] text-charcoal/45">{hint}</span>}
      </div>
      {children}
      {error && (
        <p className="flex items-start gap-1.5 text-[12px] leading-snug text-[#a74b42]">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}

export function TextInput({
  invalid,
  className,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return (
    <input
      {...props}
      data-invalid={invalid ? 'true' : undefined}
      className={clsx('onboarding-input', className)}
    />
  );
}

export function TextArea({
  invalid,
  className,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }) {
  return (
    <textarea
      {...props}
      data-invalid={invalid ? 'true' : undefined}
      className={clsx('onboarding-input min-h-24 resize-y', className)}
    />
  );
}

export function SelectField({
  invalid,
  options,
  placeholder,
  className,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & {
  invalid?: boolean;
  placeholder?: string;
  options: { value: string; label: string }[];
}) {
  return (
    <select
      {...props}
      data-invalid={invalid ? 'true' : undefined}
      className={clsx('onboarding-input appearance-none pr-8', className)}
    >
      {placeholder && <option value="">{placeholder}</option>}
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

export function NumberInput({
  value,
  onChange,
  min = 0,
  suffix,
  invalid,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  value: number;
  onChange: (value: number) => void;
  suffix?: string;
  invalid?: boolean;
}) {
  return (
    <div className="relative">
      <input
        {...props}
        type="number"
        min={min}
        value={Number.isFinite(value) ? value : 0}
        onChange={(event) => onChange(Number(event.target.value) || 0)}
        data-invalid={invalid ? 'true' : undefined}
        className={clsx('onboarding-input', suffix && 'pr-16', props.className)}
      />
      {suffix && (
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-medium text-charcoal/45">
          {suffix}
        </span>
      )}
    </div>
  );
}

export function ChoiceCard({
  selected,
  onClick,
  title,
  description,
  icon,
  meta,
  disabled,
  className,
}: {
  selected: boolean;
  onClick: () => void;
  title: string;
  description?: string;
  icon?: ReactNode;
  meta?: ReactNode;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-selected={selected}
      data-disabled={disabled}
      aria-pressed={selected}
      className={clsx('choice-card', className)}
    >
      {icon && (
        <span
          className={clsx(
            'mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
            selected ? 'bg-teal text-white' : 'bg-midnight/[0.055] text-midnight',
          )}
        >
          {icon}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="flex items-center justify-between gap-2">
          <span className="text-sm font-semibold text-charcoal">{title}</span>
          {meta}
          {selected && !meta && (
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-teal text-white">
              <Check className="h-3 w-3" />
            </span>
          )}
        </span>
        {description && (
          <span className="mt-1 block text-xs leading-relaxed text-charcoal/55">
            {description}
          </span>
        )}
      </span>
    </button>
  );
}

export function ToggleRow({
  label,
  description,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-xl border border-charcoal/10 bg-white/60 px-4 py-3">
      <div className="min-w-0">
        <p className="text-sm font-medium text-charcoal">{label}</p>
        {description && (
          <p className="mt-0.5 text-xs leading-relaxed text-charcoal/55">{description}</p>
        )}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={clsx(
          'relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors',
          checked ? 'bg-teal' : 'bg-charcoal/20',
          disabled && 'opacity-50',
        )}
      >
        <span
          className={clsx(
            'absolute top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-all',
            checked ? 'left-[22px]' : 'left-0.5',
          )}
        />
      </button>
    </div>
  );
}

export function CheckRow({
  label,
  description,
  checked,
  onChange,
  disabled,
  error,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  error?: string;
}) {
  return (
    <div>
      <label
        className={clsx(
          'flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors',
          checked
            ? 'border-teal/60 bg-teal/[0.055]'
            : 'border-charcoal/10 bg-white/55 hover:border-charcoal/20',
          disabled && 'cursor-not-allowed opacity-60',
        )}
      >
        <span
          className={clsx(
            'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors',
            checked ? 'border-teal bg-teal text-white' : 'border-charcoal/25 bg-white',
          )}
        >
          {checked && <Check className="h-3.5 w-3.5" />}
        </span>
        <input
          type="checkbox"
          className="sr-only"
          checked={checked}
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
        />
        <span className="min-w-0">
          <span className="block text-sm font-medium leading-snug text-charcoal">{label}</span>
          {description && (
            <span className="mt-0.5 block text-xs leading-relaxed text-charcoal/55">
              {description}
            </span>
          )}
        </span>
      </label>
      {error && <p className="mt-1.5 text-[12px] text-[#a74b42]">{error}</p>}
    </div>
  );
}

export function ChipGroup({
  options,
  selected,
  onChange,
  columns,
}: {
  options: readonly { value: string; label: string }[] | { value: string; label: string }[];
  selected: string[];
  onChange: (next: string[]) => void;
  columns?: boolean;
}) {
  const toggle = (value: string) => {
    onChange(
      selected.includes(value)
        ? selected.filter((item) => item !== value)
        : [...selected, value],
    );
  };

  return (
    <div className={clsx(columns ? 'grid gap-2 sm:grid-cols-2' : 'flex flex-wrap gap-2')}>
      {options.map((option) => {
        const active = selected.includes(option.value);
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => toggle(option.value)}
            className={clsx(
              'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
              active
                ? 'border-teal bg-teal text-white'
                : 'border-charcoal/15 bg-white/70 text-charcoal/70 hover:border-charcoal/30',
              columns && 'justify-start rounded-lg px-3.5 py-2 text-[13px]',
            )}
          >
            {active && <Check className="h-3 w-3" />}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export function SectionCard({
  title,
  description,
  icon,
  children,
  action,
  className,
}: {
  title?: string;
  description?: string;
  icon?: ReactNode;
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <section className={clsx('rounded-2xl border border-charcoal/10 bg-white/55 p-4 sm:p-5', className)}>
      {(title || action) && (
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            {icon && (
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-midnight/[0.06] text-midnight/70">
                {icon}
              </span>
            )}
            <div>
              {title && <h3 className="text-sm font-semibold text-charcoal">{title}</h3>}
              {description && (
                <p className="mt-0.5 text-xs leading-relaxed text-charcoal/50">{description}</p>
              )}
            </div>
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function InlineAlert({
  tone = 'info',
  title,
  children,
  action,
}: {
  tone?: 'info' | 'warning' | 'danger' | 'success';
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  const tones = {
    info: 'border-sky-200 bg-sky-50/80 text-sky-900',
    warning: 'border-amber-200 bg-amber-50/80 text-amber-900',
    danger: 'border-red-200 bg-red-50/80 text-red-900',
    success: 'border-emerald-200 bg-emerald-50/80 text-emerald-900',
  };
  return (
    <div className={clsx('rounded-xl border p-4', tones[tone])}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold">{title}</p>
          {children && <div className="mt-1 text-xs leading-relaxed opacity-80">{children}</div>}
        </div>
        {action}
      </div>
    </div>
  );
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading,
  children,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'dark';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
}) {
  const variants = {
    primary: 'bg-teal text-white hover:bg-[#127774] shadow-sm',
    secondary: 'border border-charcoal/15 bg-white text-charcoal hover:bg-charcoal/[0.04]',
    ghost: 'text-charcoal/65 hover:bg-charcoal/[0.06] hover:text-charcoal',
    danger: 'bg-[#a74b42] text-white hover:bg-[#913f37]',
    dark: 'bg-midnight text-ivory hover:bg-ocean',
  };
  const sizes = {
    sm: 'px-3 py-1.5 text-xs',
    md: 'px-4 py-2.5 text-sm',
    lg: 'px-5 py-3 text-sm',
  };
  return (
    <button
      {...props}
      disabled={props.disabled || loading}
      className={clsx(
        'inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-50',
        variants[variant],
        sizes[size],
        className,
      )}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}

export function AddButton({
  children,
  onClick,
  disabled,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-charcoal/25 px-3 py-2 text-xs font-semibold text-charcoal/65 transition-colors hover:border-teal/50 hover:bg-teal/[0.04] hover:text-teal disabled:opacity-40"
    >
      <Plus className="h-3.5 w-3.5" />
      {children}
    </button>
  );
}

export function RemoveButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="rounded-lg p-1.5 text-charcoal/35 transition-colors hover:bg-red-50 hover:text-red-600"
    >
      <X className="h-4 w-4" />
    </button>
  );
}

export function SaveIndicator({
  state,
  lastSavedAt,
  tone = 'light',
}: {
  state: 'loading' | 'saved' | 'saving' | 'dirty' | 'error';
  lastSavedAt: string | null;
  tone?: 'light' | 'dark';
}) {
  const labels = {
    loading: 'Loading…',
    saved: lastSavedAt ? 'Saved' : 'All changes saved',
    saving: 'Saving…',
    dirty: 'Unsaved changes',
    error: 'Save failed',
  };
  const dotClass =
    state === 'error'
      ? 'bg-red-500'
      : state === 'saving' || state === 'dirty'
        ? 'bg-amber-500'
        : tone === 'dark'
          ? 'bg-emerald-400'
          : 'bg-emerald-500';
  const textClass =
    state === 'error'
      ? tone === 'dark'
        ? 'text-red-300'
        : 'text-red-600'
      : tone === 'dark'
        ? 'text-white/75'
        : 'text-[#4c4666]';

  return (
    <span className={clsx('inline-flex items-center gap-2 text-xs font-medium', textClass)}>
      <span className={clsx('h-2 w-2 rounded-full', dotClass)} />
      {labels[state]}
    </span>
  );
}
