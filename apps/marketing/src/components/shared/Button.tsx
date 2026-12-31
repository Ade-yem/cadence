/**
 * @file Accessible button and action link component for Cadence.
 */

import React from 'react';
import { Link } from 'react-router';
import { isExternalHref } from '../../utils/appUrl';

export interface ButtonProps {
  children: React.ReactNode;
  variant?: 'primary' | 'secondary' | 'copper' | 'ghost' | 'dark' | 'outlineLight' | 'light';
  size?: 'sm' | 'md' | 'lg';
  to?: string;
  href?: string;
  type?: 'button' | 'submit' | 'reset';
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  disabled?: boolean;
  fullWidth?: boolean;
  className?: string;
  icon?: React.ReactNode;
  iconPosition?: 'left' | 'right';
  'aria-label'?: string;
}

/**
 * @description Renders a styled accessible button, internal Router link, or external anchor following brand tokens.
 * @param {ButtonProps} props - Button configuration.
 * @returns {React.ReactElement} Action element.
 */
export function Button({
  children,
  variant = 'primary',
  size = 'md',
  to,
  href,
  type = 'button',
  onClick,
  disabled = false,
  fullWidth = false,
  className = '',
  icon,
  iconPosition = 'right',
  'aria-label': ariaLabel,
}: ButtonProps): React.ReactElement {
  const baseStyles =
    'inline-flex items-center justify-center font-semibold font-sans transition-all duration-150 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 active:scale-[0.99] disabled:opacity-60 disabled:cursor-not-allowed disabled:pointer-events-none cursor-pointer whitespace-nowrap';

  const sizeStyles = {
    sm: 'px-4 py-2 text-xs gap-1.5',
    md: 'px-5 py-2.5 text-sm gap-2',
    lg: 'px-7 py-3.5 text-sm sm:text-[15px] gap-2',
  }[size];

  const variantStyles = {
    primary:
      'bg-verdigris text-flour hover:bg-verdigris-lift shadow-sm focus-visible:ring-verdigris border border-transparent',
    secondary:
      'bg-ledger text-oven-black hover:bg-rule/60 border border-rule focus-visible:ring-verdigris',
    copper:
      'bg-copper text-flour hover:bg-[#8f4314] shadow-sm focus-visible:ring-copper border border-transparent',
    ghost:
      'bg-transparent text-oven-black hover:bg-ledger/50 border border-transparent focus-visible:ring-verdigris',
    dark: 'bg-[#0C1716] text-[#E9E4D2] hover:bg-oven-black border border-[#52C2C9]/30 focus-visible:ring-[#52C2C9]',
    outlineLight:
      'bg-white/5 text-flour hover:bg-white/12 border border-white/25 backdrop-blur-sm focus-visible:ring-dark-verdigris',
    light:
      'bg-flour text-verdigris hover:bg-ledger border border-transparent shadow-sm focus-visible:ring-flour',
  }[variant];

  const combinedClasses = `${baseStyles} ${sizeStyles} ${variantStyles} ${fullWidth ? 'w-full' : ''} ${className}`;

  const content = (
    <>
      {icon && iconPosition === 'left' && <span className="shrink-0">{icon}</span>}
      <span>{children}</span>
      {icon && iconPosition === 'right' && <span className="shrink-0">{icon}</span>}
    </>
  );

  const targetHref = href ?? (to && isExternalHref(to) ? to : undefined);

  if (targetHref) {
    const openNewTab = /^https?:\/\//i.test(targetHref);
    return (
      <a
        href={targetHref}
        className={combinedClasses}
        aria-label={ariaLabel}
        {...(openNewTab ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
      >
        {content}
      </a>
    );
  }

  if (to) {
    return (
      <Link to={to} className={combinedClasses} aria-label={ariaLabel}>
        {content}
      </Link>
    );
  }

  if (href) {
    return (
      <a
        href={href}
        className={combinedClasses}
        aria-label={ariaLabel}
        target="_blank"
        rel="noopener noreferrer"
      >
        {content}
      </a>
    );
  }

  return (
    <button
      type={type}
      className={combinedClasses}
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
    >
      {content}
    </button>
  );
}
