/** @file Buttons and links that act. */
import React from 'react';
import { Link } from 'react-router';

export type ButtonTone = 'primary' | 'default' | 'plain' | 'danger';

interface CommonProps {
  tone?: ButtonTone;
  /** Fills the width of its container. */
  wide?: boolean;
  icon?: React.ReactNode;
  children: React.ReactNode;
}
export interface ButtonProps
  extends CommonProps, Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  /** While true the button is disabled and reads "Saving…", or `busyLabel`. */
  busy?: boolean;
  busyLabel?: string;
}

const classes = (tone: ButtonTone, wide?: boolean, className = '') =>
  `cd-btn${tone === 'default' ? '' : ` is-${tone}`}${wide ? ' is-wide' : ''} ${className}`.trim();

/** The one button. Use at most one `primary` per page or dialog. */
export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    tone = 'default',
    wide,
    icon,
    busy = false,
    busyLabel = 'Saving…',
    disabled,
    type = 'button',
    className,
    children,
    ...rest
  },
  ref
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={classes(tone, wide, className)}
      {...rest}
    >
      {icon}
      {busy ? busyLabel : children}
    </button>
  );
});

/** A link that looks like a button, for actions that open another page. */
export function ButtonLink({
  to,
  tone = 'default',
  wide,
  icon,
  children,
  'aria-label': name,
}: CommonProps & { to: string; 'aria-label'?: string }): React.ReactElement {
  return (
    <Link to={to} aria-label={name} className={classes(tone, wide)}>
      {icon}
      {children}
    </Link>
  );
}

/** Square button with an icon only. The label is required because the icon has no text. */
export function IconButton({
  label,
  icon,
  ...rest
}: { label: string; icon: React.ReactNode } & Omit<
  React.ButtonHTMLAttributes<HTMLButtonElement>,
  'aria-label' | 'children'
>): React.ReactElement {
  return (
    <button type="button" aria-label={label} className="cd-btn is-plain is-icon" {...rest}>
      {icon}
    </button>
  );
}
