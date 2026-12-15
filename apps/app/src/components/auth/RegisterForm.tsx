/**
 * @file Registration Form inputs in the Cadence Ops design style.
 */

import React, { useState } from 'react';
import { useNavigate } from 'react-router';
import { requireAuthClient, resolvePostLoginPath, useAuth } from '../../features/integration/auth';
import { Building2, User, Mail, Lock, Eye, EyeOff, CheckCircle2, AlertCircle } from 'lucide-react';
import { AuthField } from '@repo/ui/component/AuthField';
import { AuthNotice } from '@repo/ui/component/AuthNotice';
import { AuthSubmitButton } from '@repo/ui/component/AuthSubmitButton';
import { validateRegisterForm } from '../../utils/validation';
import type { RegisterFormValues } from '../../types';
import { PasswordRequirementsHelper } from './PasswordRequirementsHelper';

/**
 * @description Form component handling new bakery account inputs and validation.
 * @returns {React.ReactElement} Form element.
 */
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
            onBlur={() => void handleBusinessNameBlur()}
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
