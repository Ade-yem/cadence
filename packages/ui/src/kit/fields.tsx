/** @file Form fields. A mistake is shown under the field it belongs to until it is fixed. */
import React, { useId, useState } from 'react';
import { Minus, Plus, Search } from 'lucide-react';

export interface FieldProps {
  label: string;
  hint?: React.ReactNode;
  error?: string | null;
  optional?: boolean;
  /** Keeps the label for screen readers only, for example inside a table row. */
  hideLabel?: boolean;
}
interface ControlProps {
  id: string;
  'aria-invalid'?: true;
  'aria-describedby'?: string;
}

/** Label, control, then either the hint or the error. The control receives matching ids. */
export function Field({
  label,
  hint,
  error,
  optional,
  hideLabel,
  children,
}: FieldProps & { children: (control: ControlProps) => React.ReactNode }): React.ReactElement {
  const id = useId();
  const note = error || hint;
  return (
    <div className={`cd-field${error ? ' has-error' : ''}`}>
      <label htmlFor={id} className={hideLabel ? 'sr-only' : undefined}>
        {label}
        {optional && <span className="cd-optional"> (optional)</span>}
      </label>
      {children({
        id,
        ...(error ? { 'aria-invalid': true as const } : {}),
        ...(note ? { 'aria-describedby': `${id}-note` } : {}),
      })}
      {note && (
        <p id={`${id}-note`} className={error ? 'cd-error' : 'cd-hint'}>
          {note}
        </p>
      )}
    </div>
  );
}

type InputProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'id' | 'onChange' | 'value'>;
type Text = FieldProps & { value: string; onChange: (value: string) => void };

/** Text input. `prefix` suits a currency symbol and `unit` a measure such as kg. */
export function TextField({
  label,
  hint,
  error,
  optional,
  hideLabel,
  prefix,
  unit,
  value,
  onChange,
  ...input
}: Text & Omit<InputProps, 'prefix'> & { prefix?: string; unit?: string }): React.ReactElement {
  return (
    <Field {...{ label, hint, error, optional, hideLabel }}>
      {(control) => (
        <span className={`cd-affix${prefix ? ' has-prefix' : ''}${unit ? ' has-unit' : ''}`}>
          {prefix && <span aria-hidden="true">{prefix}</span>}
          <input {...input} {...control} value={value} onChange={(e) => onChange(e.target.value)} />
          {unit && <span aria-hidden="true">{unit}</span>}
        </span>
      )}
    </Field>
  );
}

/** Money as a decimal string. It never converts to a number, so no kobo is lost. */
export function MoneyField({
  symbol,
  ...props
}: Text & Omit<InputProps, 'prefix' | 'inputMode'> & { symbol: string }): React.ReactElement {
  return <TextField {...props} prefix={symbol} inputMode="decimal" autoComplete="off" />;
}

export function TextAreaField({
  label,
  hint,
  error,
  optional,
  hideLabel,
  value,
  onChange,
  ...area
}: Text &
  Omit<
    React.TextareaHTMLAttributes<HTMLTextAreaElement>,
    'id' | 'onChange' | 'value'
  >): React.ReactElement {
  return (
    <Field {...{ label, hint, error, optional, hideLabel }}>
      {(control) => (
        <textarea {...area} {...control} value={value} onChange={(e) => onChange(e.target.value)} />
      )}
    </Field>
  );
}

export interface Option {
  value: string;
  label: string;
  disabled?: boolean;
}
export function SelectField({
  label,
  hint,
  error,
  optional,
  hideLabel,
  value,
  onChange,
  options,
  placeholder,
  ...select
}: Text & {
  options: readonly Option[];
  /** Shown first with an empty value. Leave out when something is always chosen. */
  placeholder?: string;
} & Omit<
    React.SelectHTMLAttributes<HTMLSelectElement>,
    'id' | 'onChange' | 'value'
  >): React.ReactElement {
  return (
    <Field {...{ label, hint, error, optional, hideLabel }}>
      {(control) => (
        <select {...select} {...control} value={value} onChange={(e) => onChange(e.target.value)}>
          {placeholder !== undefined && <option value="">{placeholder}</option>}
          {options.map((option) => (
            <option key={option.value} value={option.value} disabled={option.disabled}>
              {option.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

export function CheckField({
  label,
  hint,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  hint?: React.ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}): React.ReactElement {
  const id = useId();
  return (
    <div className="cd-check">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        aria-describedby={hint ? `${id}-note` : undefined}
        onChange={(e) => onChange(e.target.checked)}
      />
      <div>
        <label htmlFor={id}>{label}</label>
        {hint && (
          <p id={`${id}-note`} className="cd-hint">
            {hint}
          </p>
        )}
      </div>
    </div>
  );
}

/** Two or three short choices, all visible. Use `SelectField` for more. */
export function ChoiceField({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly Option[];
}): React.ReactElement {
  const name = useId();
  return (
    <fieldset className="cd-field cd-choice">
      <legend>{label}</legend>
      <div>
        {options.map((option) => (
          <label key={option.value}>
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={option.value === value}
              disabled={option.disabled}
              onChange={() => onChange(option.value)}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export interface ComboOption {
  value: string;
  label: string;
  detail?: string;
}
/** Text that finds one record in a long list, such as a customer. The caller filters `options`. */
export function ComboField({
  label,
  hint,
  error,
  optional,
  hideLabel,
  value,
  onChange,
  options,
  onSelect,
  placeholder,
}: Text & {
  /** Matches for what is typed so far, best first. */
  options: readonly ComboOption[];
  onSelect: (option: ComboOption) => void;
  placeholder?: string;
}): React.ReactElement {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const shown = open && options.length > 0;
  const choose = (option: ComboOption) => {
    setOpen(false);
    setActive(-1);
    onSelect(option);
  };
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!options.length) return;
      event.preventDefault();
      setOpen(true);
      const by = event.key === 'ArrowDown' ? 1 : -1;
      setActive((now) =>
        now < 0 ? (by > 0 ? 0 : options.length - 1) : (now + by + options.length) % options.length
      );
    } else if (event.key === 'Enter' && shown && options[active]) {
      event.preventDefault();
      choose(options[active]);
    } else if (event.key === 'Escape' && shown) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      setActive(-1);
    }
  };
  return (
    <Field {...{ label, hint, error, optional, hideLabel }}>
      {(control) => (
        <span className="cd-combo">
          <input
            {...control}
            role="combobox"
            aria-expanded={shown}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={shown && active >= 0 ? `${listId}-${active}` : undefined}
            autoComplete="off"
            placeholder={placeholder}
            value={value}
            onFocus={() => setOpen(true)}
            onBlur={() => setOpen(false)}
            onKeyDown={onKeyDown}
            onChange={(event) => {
              setOpen(true);
              setActive(-1);
              onChange(event.target.value);
            }}
          />
          {shown && (
            <ul id={listId} role="listbox" aria-label={label}>
              {options.map((option, index) => (
                <li
                  key={option.value}
                  id={`${listId}-${index}`}
                  role="option"
                  aria-selected={index === active}
                  // Keeps focus in the input, so blur does not close the list first.
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose(option)}
                >
                  {option.label}
                  {option.detail && <small>{option.detail}</small>}
                </li>
              ))}
            </ul>
          )}
        </span>
      )}
    </Field>
  );
}

/** Whole-number quantity that can be typed or stepped. Empty means zero. */
export function QuantityField({
  label,
  value,
  onChange,
  error,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string | null;
  disabled?: boolean;
}): React.ReactElement {
  const now = /^\d+(\.\d+)?$/.test(value) ? Math.floor(Number(value)) : 0;
  const step = (by: number) => onChange(now + by > 0 ? String(now + by) : '');
  return (
    <Field label={`Quantity of ${label}`} hideLabel error={error}>
      {(control) => (
        <span className="cd-quantity">
          <button
            type="button"
            aria-label={`One less ${label}`}
            disabled={disabled || now === 0}
            onClick={() => step(-1)}
          >
            <Minus size={16} aria-hidden="true" />
          </button>
          <input
            {...control}
            inputMode="numeric"
            autoComplete="off"
            placeholder="0"
            value={value}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value)}
          />
          <button
            type="button"
            aria-label={`One more ${label}`}
            disabled={disabled}
            onClick={() => step(1)}
          >
            <Plus size={16} aria-hidden="true" />
          </button>
        </span>
      )}
    </Field>
  );
}

export function SearchField({
  label,
  value,
  onChange,
}: {
  /** Also the placeholder, so name what can be searched: "Order number or customer". */
  label: string;
  value: string;
  onChange: (value: string) => void;
}): React.ReactElement {
  return (
    <span className="cd-search">
      <Search size={18} aria-hidden="true" />
      <input
        type="search"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </span>
  );
}

export type AccessLevel = 'none' | 'see' | 'act';

const LEVEL_OPTIONS: readonly { value: AccessLevel; label: string }[] = [
  { value: 'none', label: 'No access' },
  { value: 'see', label: 'See' },
  { value: 'act', label: 'See and do' },
];

/** Role area access selector: No access, See, or See and do. */
export function LevelChoice({
  label,
  value,
  onChange,
  disabled,
  allowed = ['none', 'see', 'act'],
}: {
  label: string;
  value: AccessLevel;
  onChange: (next: AccessLevel) => void;
  disabled?: boolean;
  allowed?: readonly AccessLevel[];
}): React.ReactElement {
  const name = useId();
  return (
    <fieldset className="cd-level-choice flex flex-wrap items-center justify-between gap-2 py-2 border-b border-outline-variant/60">
      <legend className="text-sm font-medium text-on-surface">{label}</legend>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={label}>
        {LEVEL_OPTIONS.filter((opt) => allowed.includes(opt.value)).map((opt) => {
          const checked = value === opt.value;
          return (
            <label
              key={opt.value}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-md border px-3 text-xs font-medium cursor-pointer ${
                checked
                  ? 'border-primary bg-primary text-on-primary'
                  : 'border-outline-variant bg-surface-container-lowest text-on-surface'
              } ${disabled ? 'opacity-60 cursor-not-allowed' : ''}`}
            >
              <input
                type="radio"
                name={name}
                value={opt.value}
                checked={checked}
                disabled={disabled}
                onChange={() => onChange(opt.value)}
                className="sr-only"
              />
              {opt.label}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
