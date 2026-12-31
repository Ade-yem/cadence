/**
 * @file Registration Form inputs with reference styling (left icon badges, clean borders).
 */

import React, { useState } from 'react';
import { useNavigate } from 'react-router';
import { requireAuthClient, resolvePostLoginPath, useAuth } from '../../features/integration/auth';
import { Building2, User, Mail, Lock, Eye, EyeOff, CheckCircle2, AlertCircle } from 'lucide-react';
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
    <div>
      {!auth.client && (
        <p role="status" className="mb-4 text-sm">
          Registration is currently unavailable. Please try again later.
        </p>
      )}
      {statusNotice && (
        <div
          role={statusNotice.type === 'error' ? 'alert' : 'status'}
          className={`mb-5 flex items-start gap-3 rounded-l-md rounded-r-xl border-l-4 p-4 text-sm shadow-xs ${statusNotice.type === 'error'
              ? 'border-status-unbalanced bg-status-unbalanced/8 text-status-unbalanced'
              : 'border-status-balanced bg-status-balanced/8 text-status-balanced'
            }`}
        >
          {statusNotice.type === 'error' ? (
            <AlertCircle className="mt-0.5 size-4 shrink-0 text-status-unbalanced" />
          ) : (
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-status-balanced" />
          )}
          <span>{statusNotice.message}</span>
        </div>
      )}

      <form aria-busy={pending} onSubmit={handleSubmit} noValidate className="space-y-3.5">
        <fieldset disabled={pending} className="sw-form-fields space-y-3.5">
          {/* Bakery Business Name */}
          <div>
            <div
              className={`flex items-center overflow-hidden rounded-md border bg-white transition-all focus-within:ring-2 focus-within:ring-verdigris ${errors.businessName ? 'border-[#B3261E]' : 'border-rule'
                }`}
            >
              <div className="flex items-center justify-center border-r border-[#E5E0D0] bg-[#F9F7F1]/60 px-3.5 py-2.5 text-verdigris">
                <Building2 className="size-4" />
              </div>
              <input
                id="reg-biz-name"
                name="businessName"
                type="text"
                value={values.businessName}
                onChange={handleChange}
                onBlur={() => void handleBusinessNameBlur()}
                placeholder="Business Name"
                aria-label="Business Name"
                aria-invalid={!!errors.businessName}
                aria-describedby={errors.businessName ? 'reg-biz-err' : undefined}
                className="w-full bg-transparent px-3.5 py-2.5 text-sm text-oven-black placeholder-oven-black/40 focus:outline-none"
              />
            </div>
            {errors.businessName && (
              <p id="reg-biz-err" className="mt-1 pl-1 text-xs text-[#B3261E]">
                {errors.businessName}
              </p>
            )}
          </div>

          {/* Full name */}
          <div className="grid grid-cols-1 gap-3">
            <div>
              <div
                className={`flex items-center overflow-hidden rounded-md border bg-white transition-all focus-within:ring-2 focus-within:ring-verdigris ${errors.fullName ? 'border-[#B3261E]' : 'border-rule'
                  }`}
              >
                <div className="flex items-center justify-center border-r border-[#E5E0D0] bg-[#F9F7F1]/60 px-3 py-2.5 text-verdigris">
                  <User className="size-4" />
                </div>
                <input
                  id="reg-full-name"
                  name="fullName"
                  type="text"
                  value={values.fullName}
                  onChange={handleChange}
                  placeholder="Full Name"
                  aria-label="Full Name"
                  aria-invalid={!!errors.fullName}
                  aria-describedby={errors.fullName ? 'reg-fname-err' : undefined}
                  className="w-full bg-transparent px-3 py-2.5 text-sm text-oven-black placeholder-oven-black/40 focus:outline-none"
                />
              </div>
              {errors.fullName && (
                <p id="reg-fname-err" className="mt-1 pl-1 text-xs text-[#B3261E]">
                  {errors.fullName}
                </p>
              )}
            </div>
          </div>

          {/* Email Address */}
          <div>
            <div
              className={`flex items-center overflow-hidden rounded-md border bg-white transition-all focus-within:ring-2 focus-within:ring-verdigris ${errors.email ? 'border-[#B3261E]' : 'border-rule'
                }`}
            >
              <div className="flex items-center justify-center border-r border-[#E5E0D0] bg-[#F9F7F1]/60 px-3.5 py-2.5 text-verdigris">
                <Mail className="size-4" />
              </div>
              <input
                id="reg-email"
                name="email"
                type="email"
                value={values.email}
                onChange={handleChange}
                placeholder="e-Mail Address"
                aria-label="e-Mail Address"
                aria-invalid={!!errors.email}
                aria-describedby={errors.email ? 'reg-email-err' : undefined}
                className="w-full bg-transparent px-3.5 py-2.5 text-sm text-oven-black placeholder-oven-black/40 focus:outline-none"
              />
            </div>
            {errors.email && (
              <p id="reg-email-err" className="mt-1 pl-1 text-xs text-[#B3261E]">
                {errors.email}
              </p>
            )}
          </div>

          {/* Password */}
          <div>
            <div
              className={`flex items-center overflow-hidden rounded-md border bg-white transition-all focus-within:ring-2 focus-within:ring-verdigris ${errors.password ? 'border-[#B3261E]' : 'border-rule'
                }`}
            >
              <div className="flex items-center justify-center border-r border-[#E5E0D0] bg-[#F9F7F1]/60 px-3.5 py-2.5 text-verdigris">
                <Lock className="size-4" />
              </div>
              <input
                id="reg-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                value={values.password}
                onChange={handleChange}
                placeholder="Password (min 8 chars)"
                aria-label="Password"
                aria-invalid={!!errors.password}
                aria-describedby={
                  errors.password ? 'reg-pw-err reg-pw-helpers' : 'reg-pw-helpers'
                }
                className="w-full bg-transparent px-3.5 py-2.5 text-sm text-oven-black placeholder-oven-black/40 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="cursor-pointer px-3 text-oven-black/50 hover:text-oven-black"
              >
                {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
            {errors.password && (
              <p id="reg-pw-err" className="mt-1 pl-1 text-xs text-[#B3261E]">
                {errors.password}
              </p>
            )}
            <PasswordRequirementsHelper
              password={values.password}
              visible={Boolean(values.password || errors.password)}
            />
          </div>

          {/* Confirm Password */}
          <div>
            <div
              className={`flex items-center overflow-hidden rounded-md border bg-white transition-all focus-within:ring-2 focus-within:ring-verdigris ${errors.confirmPassword ? 'border-[#B3261E]' : 'border-rule'
                }`}
            >
              <div className="flex items-center justify-center border-r border-[#E5E0D0] bg-[#F9F7F1]/60 px-3.5 py-2.5 text-verdigris">
                <Lock className="size-4" />
              </div>
              <input
                id="reg-confirm-password"
                name="confirmPassword"
                type={showPassword ? 'text' : 'password'}
                value={values.confirmPassword}
                onChange={handleChange}
                placeholder="Confirm Password"
                aria-label="Confirm Password"
                aria-invalid={!!errors.confirmPassword}
                aria-describedby={errors.confirmPassword ? 'reg-cpw-err' : undefined}
                className="w-full bg-transparent px-3.5 py-2.5 text-sm text-oven-black placeholder-oven-black/40 focus:outline-none"
              />
            </div>
            {errors.confirmPassword && (
              <p id="reg-cpw-err" className="mt-1 pl-1 text-xs text-[#B3261E]">
                {errors.confirmPassword}
              </p>
            )}
          </div>

          {/* Agree to Terms Checkbox */}
          <div className="pt-1">
            <label
              htmlFor="reg-agree-terms"
              className="flex cursor-pointer items-start gap-2 select-none"
            >
              <input
                id="reg-agree-terms"
                name="agreeToTerms"
                type="checkbox"
                checked={values.agreeToTerms || false}
                onChange={handleChange}
                aria-invalid={!!errors.agreeToTerms}
                aria-describedby={errors.agreeToTerms ? 'reg-terms-err' : undefined}
                className={`mt-0.5 size-4 shrink-0 cursor-pointer rounded border text-verdigris accent-verdigris transition-colors focus:ring-verdigris focus:ring-offset-0 ${errors.agreeToTerms ? 'border-[#B3261E] ring-1 ring-[#B3261E]' : 'border-rule'
                  }`}
              />
              <span className="text-xs leading-snug text-oven-black/80">
                I agree to the{' '}
                <a
                  href="/terms"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="font-semibold text-verdigris underline hover:text-[#08484E]"
                >
                  Terms of Service
                </a>{' '}
                and{' '}
                <a
                  href="/privacy"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="font-semibold text-verdigris underline hover:text-[#08484E]"
                >
                  Privacy Policy
                </a>
              </span>
            </label>
            {errors.agreeToTerms && (
              <p id="reg-terms-err" className="mt-1 pl-6 text-xs font-medium text-[#B3261E]">
                {errors.agreeToTerms}
              </p>
            )}
          </div>

          {/* Primary Submit Button */}
          <button
            type="submit"
            disabled={pending || !auth.client}
            className="mt-2 w-full cursor-pointer rounded-md bg-verdigris px-4 py-2.5 text-sm font-medium text-white shadow-sm transition-all hover:bg-[#08484E] focus:ring-2 focus:ring-verdigris focus:ring-offset-2 focus:outline-none"
          >
            Create Business Account
          </button>
        </fieldset>
      </form>
    </div>
  );
}
