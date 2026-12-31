/**
 * @file Form validation helpers and password strength checks shared by auth pages.
 */
import type {
  FieldValidationResult,
  ForgotPasswordFormValues,
  FormValidationResult,
  LoginFormValues,
  RegisterFormValues,
} from './types.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_REGEX = /^[a-zA-Z0-9_.]{3,30}$/;

/** @description Validates a standard email format. */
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

/** @description Whether a sign-in identifier should be treated as an email address. */
export function isEmailIdentifier(identifier: string): boolean {
  return identifier.includes('@');
}

/** @description Validates an optional username chosen at registration. */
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

/** @description Validates a sign-in identifier (email address or username). */
export function validateLoginIdentifier(identifier: string): FieldValidationResult {
  const trimmed = identifier.trim();
  if (!trimmed) return { isValid: false, error: 'Email or username is required' };
  if (isEmailIdentifier(trimmed)) return validateEmail(trimmed);
  if (/\s/.test(trimmed)) {
    return { isValid: false, error: 'Please enter a valid email address or username' };
  }
  return { isValid: true };
}

/** @description Validates that a string field is not empty or whitespace-only. */
export function validateRequired(value: string, fieldName: string): FieldValidationResult {
  if (!value || !value.trim()) {
    return { isValid: false, error: `${fieldName} is required` };
  }
  return { isValid: true };
}

export interface PasswordRequirement {
  key: 'minLength' | 'uppercase' | 'lowercase' | 'number' | 'special';
  label: string;
  met: boolean;
}

/** @description Evaluates all password strength requirements for live helper feedback. */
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

/** @description Validates password strength against all required complexity rules. */
export function validatePasswordStrength(password: string): FieldValidationResult {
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

/** @description Validates the Login form values. */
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

/** @description Validates the Registration form values. */
export function validateRegisterForm(
  values: RegisterFormValues
): FormValidationResult<RegisterFormValues> {
  const errors: Partial<Record<keyof RegisterFormValues, string>> = {};

  const businessCheck = validateRequired(values.businessName, 'Business name');
  if (!businessCheck.isValid && businessCheck.error) errors.businessName = businessCheck.error;

  const nameCheck = validateRequired(values.fullName, 'Full name');
  if (!nameCheck.isValid && nameCheck.error) errors.fullName = nameCheck.error;

  const emailCheck = validateEmail(values.email);
  if (!emailCheck.isValid && emailCheck.error) errors.email = emailCheck.error;

  const pwCheck = validatePasswordStrength(values.password);
  if (!pwCheck.isValid && pwCheck.error) errors.password = pwCheck.error;

  if (!values.confirmPassword) {
    errors.confirmPassword = 'Please confirm your password';
  } else if (values.confirmPassword !== values.password) {
    errors.confirmPassword = 'Passwords do not match';
  }

  if (!values.agreeToTerms) {
    errors.agreeToTerms = 'You must agree to the terms of service';
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
  };
}

/** @description Validates the Forgot Password form values. */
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
