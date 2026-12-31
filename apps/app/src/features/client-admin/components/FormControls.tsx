/**
 * @file Labelled form controls shared by the Client Admin forms.
 */

import React, { useId } from 'react';

export const FIELD =
  'w-full px-3.5 py-2 rounded-xl border border-rule bg-flour/30 text-xs sm:text-sm focus:outline-none focus:border-verdigris focus:bg-white read-only:opacity-70';
export const LABEL = 'block text-2xs font-bold tracking-wider text-oven-black/70 mb-1';

export function TextField({
  label,
  value,
  onChange,
  readOnly,
  type = 'text',
  inputMode,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  readOnly?: boolean;
  type?: string;
  inputMode?: 'decimal' | 'email' | 'tel' | 'url';
  placeholder?: string;
}): React.ReactElement {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={LABEL}>
        {label}
      </label>
      <input
        id={id}
        type={type}
        inputMode={inputMode}
        placeholder={placeholder}
        value={value}
        readOnly={readOnly}
        onChange={(e) => onChange(e.target.value)}
        className={FIELD}
      />
    </div>
  );
}

export function CheckField({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}): React.ReactElement {
  return (
    <label className="flex items-center gap-2 text-xs">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>{label}</span>
    </label>
  );
}

export function FormMessage({
  message,
}: {
  message: { type: 'success' | 'error'; text: string } | null;
}): React.ReactElement | null {
  if (!message) return null;
  return (
    <p
      role={message.type === 'error' ? 'alert' : 'status'}
      className={`px-4 py-3 rounded-2xl text-xs font-semibold border ${
        message.type === 'success'
          ? 'bg-[#EBF3E8] border-[#CBE2C4] text-status-balanced'
          : 'bg-[#8C1D18]/10 border-[#8C1D18]/20 text-[#8C1D18]'
      }`}
    >
      {message.text}
    </p>
  );
}
