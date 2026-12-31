/**
 * @file Forgot Password form component with left icon badges, clean borders, and feedback states.
 */

import React, { useState, useEffect } from 'react';
import { requireAuthClient, useAuth } from '../../features/integration/auth';
import { Mail, CheckCircle2, ArrowLeft, RotateCw } from 'lucide-react';
import { Link } from 'react-router';
import { validateForgotPasswordForm } from '../../utils/validation';
import { maskEmail } from '../../utils/format';
import type { ForgotPasswordFormValues } from '../../types';

export interface ForgotPasswordFormProps {
  onSuccess?: () => void;
}

/**
 * @description Accessible form inputs for requesting a password reset email with 30s rate-limit cooldown.
 * @param {ForgotPasswordFormProps} props - Callbacks.
 * @returns {React.ReactElement} Forgot password form element.
 */
export function ForgotPasswordForm({ onSuccess }: ForgotPasswordFormProps): React.ReactElement {
  const auth = useAuth();
  const [pending, setPending] = useState(false);
  const [requestError, setRequestError] = useState('');
  const [values, setValues] = useState<ForgotPasswordFormValues>({
    email: '',
  });

  const [errors, setErrors] = useState<Partial<Record<keyof ForgotPasswordFormValues, string>>>({});
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [countdown, setCountdown] = useState(30);
  const [resendNotice, setResendNotice] = useState<string | null>(null);

  // 30-second cooldown timer for the Resend action
  useEffect(() => {
    if (!isSubmitted || countdown <= 0) return;

    const timer = setInterval(() => {
      setCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);

    return () => clearInterval(timer);
  }, [isSubmitted, countdown]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setValues((prev) => ({
      ...prev,
      [name]: value,
    }));
    if (errors[name as keyof ForgotPasswordFormValues]) {
      setErrors((prev) => ({ ...prev, [name]: undefined }));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const result = validateForgotPasswordForm(values);

    if (!result.isValid) {
      setErrors(result.errors);
      return;
    }

    setErrors({});
    if (pending) return;
    setPending(true);
    setRequestError('');
    try {
      await requireAuthClient(auth.client).requestPasswordReset(values.email);
      setIsSubmitted(true);
      setResendNotice(null);
      setCountdown(30);
      onSuccess?.();
    } catch (error) {
      setRequestError(
        error instanceof Error ? error.message : 'Unable to request a reset link. Please retry.'
      );
    } finally {
      setPending(false);
    }
  };
  const handleResend = async () => {
    if (countdown > 0 || isResending) return;
    setIsResending(true);
    setRequestError('');
    try {
      await requireAuthClient(auth.client).requestPasswordReset(values.email);
      setResendNotice('If your account is eligible, a new reset link will be sent.');
      setCountdown(30);
    } catch (error) {
      setRequestError(error instanceof Error ? error.message : 'Unable to resend. Please retry.');
    } finally {
      setIsResending(false);
    }
  };

  return (
    <div>
      {(!auth.client || auth.client.passwordResetAvailable === false) && (
        <p role="status" className="mb-4 text-sm">
          Password reset is currently unavailable. Please try again later.
        </p>
      )}
      {requestError && (
        <p role="alert" className="mb-4 text-sm">
          {requestError}
        </p>
      )}
      {!isSubmitted ? (
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <fieldset disabled={pending} className="sw-form-fields space-y-4">
            <p className="font-sans text-xs leading-relaxed text-oven-black/70">
              Enter your business email address and we&apos;ll send you a link to reset your
              password.
            </p>

            {/* Email Address Field */}
            <div>
              <div
                className={`flex items-center overflow-hidden rounded-md border bg-white transition-all focus-within:ring-2 focus-within:ring-verdigris ${errors.email ? 'border-[#B3261E]' : 'border-rule'
                  }`}
              >
                <div className="flex items-center justify-center border-r border-[#E5E0D0] bg-[#F9F7F1]/60 px-3.5 py-2.5 text-verdigris">
                  <Mail className="size-4" />
                </div>
                <input
                  id="forgot-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  value={values.email}
                  onChange={handleChange}
                  placeholder="Business Email Address"
                  aria-label="Business Email Address"
                  aria-invalid={!!errors.email}
                  aria-describedby={errors.email ? 'forgot-email-err' : undefined}
                  className="w-full bg-transparent px-3.5 py-2.5 font-sans text-sm text-oven-black placeholder-oven-black/40 focus:outline-none"
                />
              </div>
              {errors.email && (
                <p id="forgot-email-err" className="mt-1 pl-1 text-xs text-[#B3261E]">
                  {errors.email}
                </p>
              )}
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={pending || !auth.client || auth.client.passwordResetAvailable === false}
              className="mt-2 w-full cursor-pointer rounded-md bg-verdigris px-4 py-2.5 text-sm font-medium text-white shadow-sm transition-all hover:bg-[#08484E] focus:ring-2 focus:ring-verdigris focus:ring-offset-2 focus:outline-none"
            >
              Send Reset Link
            </button>
          </fieldset>
        </form>
      ) : (
        <div className="animate-fade-in space-y-5 font-sans">
          {/* Clean Message Box */}
          <div className="space-y-2 rounded-xl border border-rule bg-flour p-4 text-center">
            <div className="mx-auto flex size-9 items-center justify-center rounded-full bg-verdigris/10 text-verdigris">
              <CheckCircle2 className="size-5 text-verdigris" />
            </div>
            <h2 className="text-sm font-bold text-oven-black">Check your email</h2>
            <p className="mx-auto max-w-xs text-xs leading-relaxed text-oven-black/70">
              If an eligible account exists, a password reset link will be sent to{' '}
              <span className="font-semibold text-oven-black">{maskEmail(values.email)}</span>.
            </p>
          </div>

          {resendNotice && (
            <p className="animate-fade-in text-center text-xs font-medium text-status-balanced">
              {resendNotice}
            </p>
          )}

          {/* Resend Action Button with 30s Cooldown */}
          <button
            type="button"
            onClick={handleResend}
            disabled={isResending || countdown > 0}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-md border border-rule bg-white px-4 py-2.5 text-sm font-medium text-oven-black shadow-xs transition-all hover:bg-[#F9F7F1] disabled:cursor-not-allowed disabled:bg-flour/50 disabled:opacity-60"
          >
            <RotateCw
              className={`size-3.5 text-verdigris ${isResending ? 'animate-spin' : ''}`}
            />
            <span>
              {isResending
                ? 'Sending...'
                : countdown > 0
                  ? `Resend available in ${countdown}s`
                  : 'Resend Email'}
            </span>
          </button>

          <div className="text-center">
            <button
              type="button"
              onClick={() => {
                setIsSubmitted(false);
                setResendNotice(null);
                setCountdown(30);
              }}
              className="cursor-pointer text-xs text-verdigris hover:underline"
            >
              Use a different email address
            </button>
          </div>
        </div>
      )}

      {/* Return to Login Link */}
      <div className="mt-5 border-t border-[#E5E0D0] pt-4 text-center">
        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-verdigris hover:underline"
        >
          <ArrowLeft className="size-3.5" />
          <span>Return to Sign In</span>
        </Link>
      </div>
    </div>
  );
}
