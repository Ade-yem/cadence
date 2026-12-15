/**
 * @file Live password requirement checklist helper for registration and password reset forms.
 */

import React from 'react';
import { CheckCircle2, Circle } from 'lucide-react';
import { getPasswordRequirements } from '../../utils/validation';

/**
 * Displays each password requirement and whether the current password satisfies it.
 *
 * @param {object} props - Component props.
 * @param {string} props.password - Current password input value.
 * @param {boolean} [props.visible] - Whether to render the checklist.
 * @returns {React.ReactElement | null} Requirement checklist or null when hidden.
 */
export function PasswordRequirementsHelper({
  password,
  visible = true,
}: {
  password: string;
  visible?: boolean;
}): React.ReactElement | null {
  if (!visible) return null;

  const requirements = getPasswordRequirements(password);

  return (
    <ul
      id="reg-pw-helpers"
      aria-label="Password requirements"
      className="mt-2 space-y-1 pl-1 text-xs"
    >
      {requirements.map((req) => (
        <li
          key={req.key}
          className={`flex items-center gap-1.5 ${
            req.met ? 'text-[#2C571D]' : 'text-[#8C1D18]/90'
          }`}
        >
          {req.met ? (
            <CheckCircle2
              className="w-3.5 h-3.5 shrink-0 text-status-balanced"
              aria-hidden="true"
            />
          ) : (
            <Circle className="w-3.5 h-3.5 shrink-0 text-status-unbalanced/70" aria-hidden="true" />
          )}
          <span>{req.label}</span>
        </li>
      ))}
    </ul>
  );
}
