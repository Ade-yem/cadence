/**
 * @file Business logo with a deterministic monogram fallback (ODX-02).
 */

import React, { useState } from 'react';
import { getMonogram } from '../../business-identity';

const SIZES = {
  sm: { px: 32, text: 'text-xs', radius: 'rounded-lg' },
  md: { px: 40, text: 'text-sm', radius: 'rounded-xl' },
  lg: { px: 96, text: 'text-3xl', radius: 'rounded-3xl' },
} as const;

export interface BusinessMarkProps {
  name: string;
  logoUrl?: string;
  size: keyof typeof SIZES;
  /** When true the monogram is announced as an image (used where no visible name sits beside it). */
  announce?: boolean;
}

/**
 * @description Renders the business logo, or its monogram when no logo is available or it fails to load.
 * Both variants keep identical dimensions so swapping never shifts layout.
 * @param {BusinessMarkProps} props - Component props.
 * @returns {React.ReactElement} Logo or monogram tile.
 */
export function BusinessMark({
  name,
  logoUrl,
  size,
  announce = false,
}: BusinessMarkProps): React.ReactElement {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const { px, text, radius } = SIZES[size];
  const style = { width: px, height: px };

  if (logoUrl && failedUrl !== logoUrl) {
    return (
      <img
        src={logoUrl}
        alt={`${name} logo`}
        width={px}
        height={px}
        style={style}
        onError={() => setFailedUrl(logoUrl)}
        className={`${radius} shrink-0 object-contain bg-white border border-rule shadow-2xs`}
      />
    );
  }

  return (
    <span
      style={style}
      className={`${radius} ${text} shrink-0 grid place-items-center bg-verdigris text-white font-bold tracking-tight select-none shadow-2xs`}
      {...(announce ? { role: 'img', 'aria-label': name } : { 'aria-hidden': true })}
    >
      {getMonogram(name)}
    </span>
  );
}
