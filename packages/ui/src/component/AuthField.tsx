/**
 * @file Labelled text input with leading icon, optional trailing control and inline error, in the Cadence Ops style.
 */

import React from 'react';

export interface AuthFieldProps extends React.InputHTMLAttributes<HTMLInputElement> {
  id: string;
  label: string;
  /** Leading icon; decorative. */
  icon?: React.ReactNode;
  /** Trailing control such as a show/hide password button. */
  trailing?: React.ReactNode;
  /** Validation message. Rendered with `errorId` so callers can reference it from aria-describedby. */
  error?: string;
  errorId?: string;
  /** Extra content rendered under the input (for example a password requirements helper). */
  helper?: React.ReactNode;
}

/**
 * @description Accessible form field: visible label, icon, input, and error text.
 * @param {AuthFieldProps} props - Field configuration; remaining props are forwarded to the input.
 * @returns {React.ReactElement} Field element.
 */
export function AuthField({
  id,
  label,
  icon,
  trailing,
  error,
  errorId,
  helper,
  className = '',
  ...inputProps
}: AuthFieldProps): React.ReactElement {
  const stateClasses = error
    ? 'border-error focus:border-error focus:ring-error/20'
    : 'border-outline-variant focus:border-primary focus:ring-primary/20';

  return (
    <div className="flex flex-col gap-gutter-xs group">
      <label htmlFor={id} className="font-sans text-label-md text-on-surface">
        {label}
      </label>
      <div className="relative flex items-center">
        {icon && (
          <span
            aria-hidden="true"
            className="absolute left-3 flex items-center pointer-events-none text-on-surface-variant transition-colors duration-150 ease-state-change group-focus-within:text-primary [&>svg]:w-5 [&>svg]:h-5"
          >
            {icon}
          </span>
        )}
        <input
          id={id}
          aria-invalid={error ? true : undefined}
          {...inputProps}
          className={`w-full ${icon ? 'pl-10' : 'pl-3.5'} ${trailing ? 'pr-11' : 'pr-gutter-md'} py-gutter-sm rounded-md bg-surface-container-lowest border text-on-surface font-sans text-body-md placeholder:text-on-surface-variant/70 focus:outline-none focus:ring-2 transition-colors duration-150 ease-state-change disabled:opacity-60 ${stateClasses} ${className}`}
        />
        {trailing && <span className="absolute right-1.5 flex items-center">{trailing}</span>}
      </div>
      {error && (
        <p id={errorId} className="font-sans text-label-md text-error">
          {error}
        </p>
      )}
      {helper}
    </div>
  );
}
