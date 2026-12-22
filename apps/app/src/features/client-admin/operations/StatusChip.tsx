import type { ReactNode } from 'react';

const TONES = {
  neutral: 'bg-secondary-container text-on-secondary-container',
  good: 'bg-sage-tint text-sage-ink',
  warn: 'bg-tertiary-container text-on-tertiary-container',
  bad: 'bg-error-container text-on-error-container',
} as const;

/** @description Small pill for a status or payment label. */
export function StatusChip({
  tone = 'neutral',
  children,
}: {
  tone?: keyof typeof TONES;
  children: ReactNode;
}) {
  return (
    <span
      className={`inline-block whitespace-nowrap rounded-full px-gutter-sm py-gutter-xs text-label-md ${TONES[tone]}`}
    >
      {children}
    </span>
  );
}
