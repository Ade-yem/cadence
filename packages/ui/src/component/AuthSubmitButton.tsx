/**
 * @file Primary submit button with an in-button loading spinner, in the Cadence Ops style.
 */

import React from 'react';

export interface AuthSubmitButtonProps {
  children: React.ReactNode;
  loading?: boolean;
  loadingText?: string;
  disabled?: boolean;
}

/**
 * @description Full-width primary action. Shows a spinner and `loadingText` while `loading`.
 * @param {AuthSubmitButtonProps} props - Button configuration.
 * @returns {React.ReactElement} Submit button.
 */
export function AuthSubmitButton({
  children,
  loading = false,
  loadingText,
  disabled = false,
}: AuthSubmitButtonProps): React.ReactElement {
  return (
    <button
      type="submit"
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className="mt-1 w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-md rounded-md bg-primary text-on-primary font-sans text-label-lg cursor-pointer transition-[transform,background-color] duration-150 ease-state-change hover:bg-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 active:scale-[0.99] disabled:opacity-60 disabled:pointer-events-none"
    >
      {loading && (
        <svg className="w-5 h-5 anim-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.3" strokeWidth="3" />
          <path
            d="M21 12a9 9 0 0 0-9-9"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </svg>
      )}
      <span>{loading && loadingText ? loadingText : children}</span>
    </button>
  );
}
