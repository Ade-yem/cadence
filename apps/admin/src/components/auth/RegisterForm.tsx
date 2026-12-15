/**
 * @file Registration Form inputs in the Cadence Ops design style.
 */

import React, { useState } from 'react';
import { useNavigate } from 'react-router';
import { requireAuthClient, useAuth } from '../../features/integration/auth';
import { Building2, User, Mail, Lock, Eye, EyeOff, CheckCircle2, AlertCircle } from 'lucide-react';
import { AuthField } from '@repo/ui/component/AuthField';
import { AuthNotice } from '@repo/ui/component/AuthNotice';
import { AuthSubmitButton } from '@repo/ui/component/AuthSubmitButton';
import { validateRegisterForm } from '../../utils/validation';
import type { RegisterFormValues } from '../../types';

export interface RegisterFormProps {
  selectedPlan?: string;
}

/**
 * @description Form component handling new bakery account inputs and validation.
 * @param {RegisterFormProps} props Component props.
 * @returns {React.ReactElement} Form element.
 */
export function RegisterForm({
  selectedPlan: _selectedPlan,
}: RegisterFormProps): React.ReactElement {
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
  const [statusNotice, setStatusNotice] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value, type, checked } = e.target;
    setValues((prev: RegisterFormValues) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }));
    if (errors[name as keyof RegisterFormValues]) {
      setErrors((prev) => ({ ...prev, [name]: undefined }));
    }
    setStatusNotice(null);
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
      await requireAuthClient(auth.client).register(values);
      await auth.refresh();
      navigate('/workspace', { state: { businessName: values.businessName } });
      setValues((current) => ({ ...current, password: '', confirmPassword: '' }));
      setStatusNotice({
        type: 'success',
        message: 'Your registration request was accepted.',
      });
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
          Registration is currently unavailable. Please try again later.
        </AuthNotice>
      )}
      {statusNotice && (
        <AuthNotice
          tone={statusNotice.type}
          icon={statusNotice.type === 'error' ? <AlertCircle /> : <CheckCircle2 />}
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
            id="reg-biz-name"
            name="businessName"
            type="text"
            label="Business Name"
            icon={<Building2 />}
            value={values.businessName}
            onChange={handleChange}
            placeholder="Your business name"
            error={errors.businessName}
            errorId="reg-biz-err"
            aria-describedby={errors.businessName ? 'reg-biz-err' : undefined}
          />

          <AuthField
            id="reg-full-name"
            name="fullName"
            type="text"
            label="Full Name"
            icon={<User />}
            autoComplete="name"
            value={values.fullName}
            onChange={handleChange}
            placeholder="Your full name"
            error={errors.fullName}
            errorId="reg-fname-err"
            aria-describedby={errors.fullName ? 'reg-fname-err' : undefined}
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
            aria-describedby={errors.password ? 'reg-pw-err' : undefined}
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
            id="reg-confirm-password"
            name="confirmPassword"
            type={showPassword ? 'text' : 'password'}
            label="Confirm Password"
            icon={<Lock />}
            autoComplete="new-password"
            value={values.confirmPassword}
            onChange={handleChange}
            placeholder="Confirm Password"
            error={errors.confirmPassword}
            errorId="reg-cpw-err"
            aria-describedby={errors.confirmPassword ? 'reg-cpw-err' : undefined}
          />

          {/* Agree to Terms Checkbox */}
          <div>
            <label
              htmlFor="reg-agree-terms"
              className="flex items-start gap-gutter-sm cursor-pointer select-none"
            >
              <input
                id="reg-agree-terms"
                name="agreeToTerms"
                type="checkbox"
                checked={values.agreeToTerms || false}
                onChange={handleChange}
                aria-invalid={!!errors.agreeToTerms}
                aria-describedby={errors.agreeToTerms ? 'reg-terms-err' : undefined}
                className={`w-4 h-4 mt-0.5 rounded-sm border accent-primary cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${errors.agreeToTerms ? 'border-error' : 'border-outline-variant'}`}
              />
              <span className="font-sans text-label-md text-on-surface-variant">
                I agree to the{' '}
                <a
                  href="/terms"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="font-semibold text-primary underline underline-offset-4 hover:text-primary-container"
                >
                  Terms of Service
                </a>{' '}
                and{' '}
                <a
                  href="/privacy"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="font-semibold text-primary underline underline-offset-4 hover:text-primary-container"
                >
                  Privacy Policy
                </a>
              </span>
            </label>
            {errors.agreeToTerms && (
              <p
                id="reg-terms-err"
                className="mt-gutter-xs pl-6 font-sans text-label-md text-error"
              >
                {errors.agreeToTerms}
              </p>
            )}
          </div>

          <AuthSubmitButton
            loading={pending}
            loadingText="Creating account…"
            disabled={!auth.client}
          >
            Create Business Account
          </AuthSubmitButton>
        </fieldset>
      </form>
    </div>
  );
}
