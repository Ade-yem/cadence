export interface LoginFormValues {
  identifier: string;
  password: string;
  rememberMe: boolean;
}

export interface RegisterFormValues {
  businessName: string;
  fullName: string;
  email: string;
  username?: string;
  password: string;
  confirmPassword: string;
  agreeToTerms: boolean;
}

export interface ForgotPasswordFormValues {
  email: string;
}

export interface FieldValidationResult {
  isValid: boolean;
  error?: string;
}

export interface FormValidationResult<T> {
  isValid: boolean;
  errors: Partial<Record<keyof T, string>>;
}
