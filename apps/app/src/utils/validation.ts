/**
 * @file Form validation helpers with explicit JSDocs and clean type boundaries.
 */

import type {
  FieldValidationResult,
  FormValidationResult,
  LoginFormValues,
  ForgotPasswordFormValues,
  RegisterFormValues,
} from '../types';

/**
 * Standard RFC-5322 simplified email regex pattern.
 */
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * @description Validates an email address for presence and valid RFC syntax.
 * @param {string} email - The email string to validate.
 * @returns {FieldValidationResult} Object indicating validity and optional error message.
 * @example
 * ```ts
 * const res = validateEmail('user@domain.com');
 * if (!res.isValid) console.error(res.error);
 * ```
 */
export function validateEmail(email: string): FieldValidationResult {
  const trimmed = email.trim();
  if (!trimmed) {
    return { isValid: false, error: 'Email address is required' };
  }
  if (!EMAIL_REGEX.test(trimmed)) {
    return { isValid: false, error: 'Please enter a valid email address' };
  }
  return { isValid: true };
}

/**
 * Mirrors the API's username rules (Better Auth username plugin): 3-30 letters,
 * digits, `_` or `.`. Never contains `@`, so it cannot be mistaken for an email.
 */
const USERNAME_REGEX = /^[a-zA-Z0-9_.]{3,30}$/;

/**
 * @description Whether a sign-in identifier should be treated as an email address
 * (it contains `@`) rather than a username.
 * @param {string} identifier - Raw sign-in identifier.
 * @returns {boolean} `true` when the identifier is email-shaped.
 */
export function isEmailIdentifier(identifier: string): boolean {
  return identifier.includes('@');
}

/**
 * @description Validates an optional username chosen at registration. An empty value is valid.
 * @param {string | undefined} username - The username to validate.
 * @returns {FieldValidationResult} Object indicating validity and optional error message.
 */
export function validateUsername(username: string | undefined): FieldValidationResult {
  const trimmed = (username ?? '').trim();
  if (!trimmed) return { isValid: true };
  if (!USERNAME_REGEX.test(trimmed)) {
    return {
      isValid: false,
      error: 'Use 3-30 letters, numbers, underscores or dots',
    };
  }
  return { isValid: true };
}

/**
 * @description Validates a sign-in identifier, which may be an email address or a username.
 * Username rules are not re-checked here so a rule change never locks out an existing account;
 * the server remains the authority.
 * @param {string} identifier - Email address or username.
 * @returns {FieldValidationResult} Object indicating validity and optional error message.
 */
export function validateLoginIdentifier(identifier: string): FieldValidationResult {
  const trimmed = identifier.trim();
  if (!trimmed) return { isValid: false, error: 'Email or username is required' };
  if (isEmailIdentifier(trimmed)) return validateEmail(trimmed);
  if (/\s/.test(trimmed)) {
    return { isValid: false, error: 'Please enter a valid email address or username' };
  }
  return { isValid: true };
}

/**
 * @description Validates that a string field is not empty or composed solely of whitespace.
 * @param {string} value - The input value to check.
 * @param {string} fieldName - Human-readable name of the field for error reporting.
 * @returns {FieldValidationResult} Object indicating validity and optional error message.
 * @example
 * ```ts
 * const res = validateRequired('Artisan', 'Business name');
 * ```
 */
export function validateRequired(value: string, fieldName: string): FieldValidationResult {
  if (!value || value.trim().length === 0) {
    return { isValid: false, error: `${fieldName} is required` };
  }
  return { isValid: true };
}

/**
 * Represents a single password strength requirement and whether it is satisfied.
 */
export interface PasswordRequirement {
  key: 'minLength' | 'uppercase' | 'lowercase' | 'number' | 'special';
  label: string;
  met: boolean;
}

/**
 * Evaluates all password strength requirements for live helper feedback.
 *
 * @param {string} password - Candidate password string.
 * @returns {PasswordRequirement[]} Ordered list of requirements with `met` status.
 */
export function getPasswordRequirements(password: string): PasswordRequirement[] {
  return [
    {
      key: 'minLength',
      label: 'At least 8 characters',
      met: password.length >= 8,
    },
    {
      key: 'uppercase',
      label: 'At least one capital letter (A-Z)',
      met: /[A-Z]/.test(password),
    },
    {
      key: 'lowercase',
      label: 'At least one lowercase letter (a-z)',
      met: /[a-z]/.test(password),
    },
    {
      key: 'number',
      label: 'At least one number (0-9)',
      met: /\d/.test(password),
    },
    {
      key: 'special',
      label: 'At least one special character (!@#$%^&*...)',
      met: /[^A-Za-z0-9]/.test(password),
    },
  ];
}

/**
 * @description Validates password strength against all required complexity rules.
 * @param {string} password - The password string to validate.
 * @returns {FieldValidationResult} Object indicating validity and optional error message.
 */
export function validatePassword(password: string): FieldValidationResult {
  if (!password) {
    return { isValid: false, error: 'Password is required' };
  }
  const unmet = getPasswordRequirements(password).filter((req) => !req.met);
  if (unmet.length > 0) {
    return {
      isValid: false,
      error: `Password must include: ${unmet.map((req) => req.label.toLowerCase()).join(', ')}`,
    };
  }
  return { isValid: true };
}

/**
 * @description Checks that two passwords match identically.
 * @param {string} password - The primary password.
 * @param {string} confirm - The confirmation password.
 * @returns {FieldValidationResult} Object indicating validity and optional error message.
 */
export function validatePasswordMatch(password: string, confirm: string): FieldValidationResult {
  if (!confirm) {
    return { isValid: false, error: 'Please confirm your password' };
  }
  if (password !== confirm) {
    return { isValid: false, error: 'Passwords do not match' };
  }
  return { isValid: true };
}

/**
 * @description Validates login form inputs.
 * @param {LoginFormValues} values - Login form inputs.
 * @returns {FormValidationResult<LoginFormValues>} Validation status with keyed errors.
 */
export function validateLoginForm(values: LoginFormValues): FormValidationResult<LoginFormValues> {
  const errors: Partial<Record<keyof LoginFormValues, string>> = {};

  const idCheck = validateLoginIdentifier(values.identifier);
  if (!idCheck.isValid && idCheck.error) errors.identifier = idCheck.error;

  const pwCheck = validateRequired(values.password, 'Password');
  if (!pwCheck.isValid && pwCheck.error) errors.password = pwCheck.error;

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
  };
}

/**
 * @description Validates forgot password form inputs.
 * @param {ForgotPasswordFormValues} values - Forgot password inputs.
 * @returns {FormValidationResult<ForgotPasswordFormValues>} Validation status with keyed errors.
 */
export function validateForgotPasswordForm(
  values: ForgotPasswordFormValues
): FormValidationResult<ForgotPasswordFormValues> {
  const errors: Partial<Record<keyof ForgotPasswordFormValues, string>> = {};

  const emailCheck = validateEmail(values.email);
  if (!emailCheck.isValid && emailCheck.error) errors.email = emailCheck.error;

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
  };
}

/**
 * @description Validates registration form inputs.
 * @param {RegisterFormValues} values - Registration form inputs.
 * @returns {FormValidationResult<RegisterFormValues>} Validation status with keyed errors.
 */
export function validateRegisterForm(
  values: RegisterFormValues
): FormValidationResult<RegisterFormValues> {
  const errors: Partial<Record<keyof RegisterFormValues, string>> = {};

  const bizCheck = validateRequired(values.businessName, 'Bakery business name');
  if (!bizCheck.isValid && bizCheck.error) errors.businessName = bizCheck.error;

  const nameCheck = validateRequired(values.fullName, 'Full name');
  if (!nameCheck.isValid && nameCheck.error) errors.fullName = nameCheck.error;

  const emailCheck = validateEmail(values.email);
  if (!emailCheck.isValid && emailCheck.error) errors.email = emailCheck.error;

  const pwCheck = validatePassword(values.password);
  if (!pwCheck.isValid && pwCheck.error) errors.password = pwCheck.error;

  const matchCheck = validatePasswordMatch(values.password, values.confirmPassword);
  if (!matchCheck.isValid && matchCheck.error) errors.confirmPassword = matchCheck.error;

  if (!values.agreeToTerms) {
    errors.agreeToTerms = 'You must accept the Terms of Service and Privacy Policy to continue';
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
  };
}
