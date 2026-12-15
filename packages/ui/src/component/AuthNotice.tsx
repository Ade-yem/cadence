/**
 * @file Inline status banner for authentication forms.
 */

import React from 'react';

export interface AuthNoticeProps {
  tone: 'error' | 'success' | 'info';
  icon?: React.ReactNode;
  children: React.ReactNode;
}

const TONE_CLASSES: Record<AuthNoticeProps['tone'], string> = {
  error: 'bg-error-container text-on-error-container',
  success: 'bg-sage-tint text-sage-ink',
  info: 'bg-secondary-container text-on-secondary-container',
};

/**
 * @description Banner announcing form feedback; errors use role="alert", others role="status".
 * @param {AuthNoticeProps} props - Tone, optional icon and message.
 * @returns {React.ReactElement} Notice element.
 */
export function AuthNotice({ tone, icon, children }: AuthNoticeProps): React.ReactElement {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`flex items-start gap-gutter-sm px-gutter-md py-gutter-sm rounded-md font-sans text-label-md ${TONE_CLASSES[tone]}`}
    >
      {icon && (
        <span aria-hidden="true" className="shrink-0 mt-px [&>svg]:w-4 [&>svg]:h-4">
          {icon}
        </span>
      )}
      <span>{children}</span>
    </div>
  );
}
