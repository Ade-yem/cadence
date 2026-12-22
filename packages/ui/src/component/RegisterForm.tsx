/**
 * @file Registration Form component styled in the Cadence Ops design style.
 */

import React, { useState } from 'react';
import { useNavigate } from 'react-router';
import { Building2, User, Mail, Lock, Eye, EyeOff, CheckCircle2, AlertCircle } from 'lucide-react';
import { requireAuthClient, resolvePostLoginPath, useAuth } from '../auth/auth.js';
import { validateRegisterForm } from '../auth/validation.js';
import type { RegisterFormValues } from '../auth/types.js';
import { AuthField } from './AuthField.js';
import { AuthNotice } from './AuthNotice.js';
import { AuthSubmitButton } from './AuthSubmitButton.js';
import { PasswordRequirementsHelper } from './PasswordRequirementsHelper.js';

export function RegisterForm(): React.ReactElement {
  const auth = useAuth();
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);
  const [values, setValues] = useState<RegisterFormValues>({
    businessName: '',
    fullName: '',
    email: '',
    password: '',
    confirmPassword: '',
    agreeToTerms: false,
  });

  const [errors, setErrors] = useState<Partial<Record<keyof RegisterFormValues, string>>>({});
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [statusNotice, setStatusNotice] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value, type, checked } = e.target;
    setValues((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }));
    if (errors[name as keyof RegisterFormValues]) {
      setErrors((prev) => ({ ...prev, [name]: undefined }));
    }
    setStatusNotice(null);
  };

  const handleBusinessNameBlur = async () => {
    const trimmed = values.businessName.trim();
    if (!trimmed || !auth.client?.checkBusinessNameAvailable) return;
    try {
      const available = await auth.client.checkBusinessNameAvailable(trimmed);
      if (!available) {
        setErrors((prev) => ({
          ...prev,
          businessName: 'A business with this name already exists. Please choose another.',
        }));
      }
    } catch {
      /* Submit handler and server will still enforce uniqueness. */
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const result = validateRegisterForm(values);

    if (!result.isValid) {
      setErrors(result.errors);
      setStatusNotice(null);
      return;
    }

    setErrors({});
    if (pending) return;
    setPending(true);
    try {
      const client = requireAuthClient(auth.client);
      if (client.checkBusinessNameAvailable) {
        const available = await client.checkBusinessNameAvailable(values.businessName);
        if (!available) {
          setErrors({
            businessName: 'A business with this name already exists. Please choose another.',
          });
          return;
        }
      }
      await client.register(values);
      const session = await client.getSession();
      await auth.refresh();
      setValues((current) => ({ ...current, password: '', confirmPassword: '' }));
      if (session) {
        navigate(resolvePostLoginPath(session), { state: { businessName: values.businessName } });
        setStatusNotice({
          type: 'success',
          message: 'Your registration request was accepted.',
        });
      } else {
        setStatusNotice({
          type: 'success',
          message: `Account created! Please check ${values.email.trim()} to confirm your email address before signing in.`,
        });
      }
    } catch (error) {
      setStatusNotice({
        type: 'error',
        message: error instanceof Error ? error.message : 'Registration failed. Please retry.',
      });
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="flex flex-col gap-gutter-md">
      {!auth.client && (
        <AuthNotice tone="info">
          Account creation is currently unavailable. Please try again later.
        </AuthNotice>
      )}
      {statusNotice && (
        <AuthNotice
          tone={statusNotice.type}
          icon={statusNotice.type === 'success' ? <CheckCircle2 /> : <AlertCircle />}
        >
          {statusNotice.message}
        </AuthNotice>
      )}

      <form aria-busy={pending} onSubmit={handleSubmit} noValidate>
        <fieldset
          disabled={pending}
          className="m-0 min-w-0 border-0 p-0 flex flex-col gap-gutter-md"
        >
          <AuthField
            id="reg-business"
            name="businessName"
            type="text"
            label="Business Name"
            icon={<Building2 />}
            value={values.businessName}
            onChange={handleChange}
            onBlur={() => void handleBusinessNameBlur()}
            placeholder="Your business name"
            error={errors.businessName}
            errorId="reg-biz-err"
            aria-describedby={errors.businessName ? 'reg-biz-err' : undefined}
          />

          <AuthField
            id="reg-fullname"
            name="fullName"
            type="text"
            label="Full Name"
            icon={<User />}
            autoComplete="name"
            value={values.fullName}
            onChange={handleChange}
            placeholder="Jane Doe"
            error={errors.fullName}
            errorId="reg-name-err"
            aria-describedby={errors.fullName ? 'reg-name-err' : undefined}
          />

          <AuthField
            id="reg-email"
            name="email"
            type="email"
            label="e-Mail Address"
            icon={<Mail />}
            autoComplete="email"
            value={values.email}
            onChange={handleChange}
            placeholder="name@company.com"
            error={errors.email}
            errorId="reg-email-err"
            aria-describedby={errors.email ? 'reg-email-err' : undefined}
          />

          <AuthField
            id="reg-password"
            name="password"
            type={showPassword ? 'text' : 'password'}
            label="Password"
            icon={<Lock />}
            autoComplete="new-password"
            value={values.password}
            onChange={handleChange}
            placeholder="Password (min 8 chars)"
            error={errors.password}
            errorId="reg-pw-err"
            aria-describedby={errors.password ? 'reg-pw-err reg-pw-helpers' : 'reg-pw-helpers'}
            helper={
              <PasswordRequirementsHelper
                password={values.password}
                visible={Boolean(values.password || errors.password)}
              />
            }
            trailing={
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="inline-flex items-center justify-center w-8 h-8 rounded-sm text-on-surface-variant cursor-pointer transition-colors duration-150 ease-state-change hover:bg-surface-container-low hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
              </button>
            }
          />

          <AuthField
            id="reg-confirm"
            name="confirmPassword"
            type={showConfirmPassword ? 'text' : 'password'}
            label="Confirm Password"
            icon={<Lock />}
            autoComplete="new-password"
            value={values.confirmPassword}
            onChange={handleChange}
            placeholder="Repeat password"
            error={errors.confirmPassword}
            errorId="reg-confirm-err"
            aria-describedby={errors.confirmPassword ? 'reg-confirm-err' : undefined}
            trailing={
              <button
                type="button"
                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                className="inline-flex items-center justify-center w-8 h-8 rounded-sm text-on-surface-variant cursor-pointer transition-colors duration-150 ease-state-change hover:bg-surface-container-low hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                {showConfirmPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
              </button>
            }
          />

          <div className="flex flex-col gap-gutter-xs">
            <label className="flex items-start gap-2.5 cursor-pointer font-sans text-body-md text-on-surface-variant">
              <input
                type="checkbox"
                name="agreeToTerms"
                checked={values.agreeToTerms}
                onChange={handleChange}
                aria-invalid={!!errors.agreeToTerms}
                className="mt-0.5 w-4 h-4 rounded-sm border-outline-variant text-primary accent-primary focus-visible:ring-2 focus-visible:ring-primary"
              />
              <span>
                I agree to the{' '}
                <a href="/terms" className="text-primary font-semibold hover:underline">
                  Terms of Service
                </a>{' '}
                and{' '}
                <a href="/privacy" className="text-primary font-semibold hover:underline">
                  Privacy Policy
                </a>
              </span>
            </label>
            {errors.agreeToTerms && (
              <p role="alert" className="m-0 pl-1 font-sans text-label-md text-error">
                {errors.agreeToTerms}
              </p>
            )}
          </div>

          <AuthSubmitButton
            loading={pending}
            loadingText="Creating account…"
            disabled={!auth.client}
          >
            Create Account
          </AuthSubmitButton>
        </fieldset>
      </form>
    </div>
  );
}
