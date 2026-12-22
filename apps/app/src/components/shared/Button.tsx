/**
 * @file Accessible button and action link component for Cadence.
 */

import React from 'react';
import { Link } from 'react-router';
import { Loader2 } from 'lucide-react';

export interface ButtonProps {
  children: React.ReactNode;
  variant?: 'primary' | 'secondary' | 'copper' | 'ghost' | 'dark';
  size?: 'sm' | 'md' | 'lg';
  to?: string;
  href?: string;
  type?: 'button' | 'submit' | 'reset';
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  disabled?: boolean;
  loading?: boolean;
  loadingText?: string;
  fullWidth?: boolean;
  className?: string;
  icon?: React.ReactNode;
  iconPosition?: 'left' | 'right';
  'aria-label'?: string;
  /** For toggle buttons such as filter chips. */
  'aria-pressed'?: boolean;
}

/**
 * @description Renders a styled accessible button or navigation link following brand design tokens, with loading state support.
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
  loading = false,
  loadingText,
  fullWidth = false,
  className = '',
  icon,
  iconPosition = 'right',
  'aria-label': ariaLabel,
  'aria-pressed': ariaPressed,
}: ButtonProps): React.ReactElement {
  const isActionDisabled = disabled || loading;

  const baseStyles =
    'inline-flex items-center justify-center font-medium font-sans transition-all duration-150 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 active:scale-[0.99] disabled:opacity-60 disabled:cursor-not-allowed disabled:pointer-events-none cursor-pointer';

  const sizeStyles = {
    sm: 'px-3.5 py-1.5 text-xs gap-1.5',
    md: 'px-5 py-2.5 text-sm gap-2',
    lg: 'px-6 py-3 text-base gap-2.5',
  }[size];

  const variantStyles = {
    primary:
      'bg-verdigris text-flour hover:bg-verdigris-lift shadow-sm focus-visible:ring-verdigris border border-transparent',
    secondary:
      'bg-ledger text-oven-black hover:bg-ledger/70 border border-rule focus-visible:ring-verdigris',
    copper:
      'bg-copper text-flour hover:bg-[#8f4314] shadow-sm focus-visible:ring-copper border border-transparent',
    ghost:
      'bg-transparent text-oven-black hover:bg-ledger/50 border border-transparent focus-visible:ring-verdigris',
    dark: 'bg-[#0C1716] text-[#E9E4D2] hover:bg-oven-black border border-[#52C2C9]/30 focus-visible:ring-[#52C2C9]',
  }[variant];

  const widthStyle = fullWidth ? 'w-full' : '';
  const combinedClasses = `${baseStyles} ${sizeStyles} ${variantStyles} ${widthStyle} ${className}`;

  const content = loading ? (
    <>
      <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
      <span>{loadingText || children}</span>
    </>
  ) : (
    <>
      {icon && iconPosition === 'left' && <span className="shrink-0">{icon}</span>}
      <span>{children}</span>
      {icon && iconPosition === 'right' && <span className="shrink-0">{icon}</span>}
    </>
  );

  if (to && !loading) {
    return (
      <Link to={to} className={combinedClasses} aria-label={ariaLabel}>
        {content}
      </Link>
    );
  }

  if (href && !loading) {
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
      disabled={isActionDisabled}
      aria-busy={loading ? 'true' : undefined}
      aria-label={ariaLabel}
      aria-pressed={ariaPressed}
    >
      {content}
    </button>
  );
}
