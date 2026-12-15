/**
 * @file Sign In Form component styled in the Cadence Ops design style.
 */

import React, { useState } from 'react';
import { resolvePostLoginPath, safeReturnTo, useAuth } from '../../features/integration/auth';
import { useNavigate } from 'react-router';
import { User, Lock, Eye, EyeOff, AlertCircle } from 'lucide-react';
import { AuthField } from '@repo/ui/component/AuthField';
import { AuthNotice } from '@repo/ui/component/AuthNotice';
import { AuthSubmitButton } from '@repo/ui/component/AuthSubmitButton';
import { validateLoginForm } from '../../utils/validation';
import type { LoginFormValues } from '../../types';

export interface LoginFormProps {
  onSuccess?: () => void;
}

/**
 * @description Accessible form inputs for logging into Cadence in the Cadence Ops style.
 * @param {LoginFormProps} props - Callbacks.
 * @returns {React.ReactElement} Login form element.
 */
export function LoginForm({ onSuccess }: LoginFormProps): React.ReactElement {
  const navigate = useNavigate();
  const auth = useAuth();
  const [pending, setPending] = useState(false);
  const [values, setValues] = useState<LoginFormValues>({
    identifier: '',
    password: '',
    rememberMe: false,
  });

  const [errors, setErrors] = useState<Partial<Record<keyof LoginFormValues, string>>>({});
  const [showPassword, setShowPassword] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value, type, checked } = e.target;
    setValues((prev: LoginFormValues) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }));
    if (errors[name as keyof LoginFormValues]) {
      setErrors((prev) => ({ ...prev, [name]: undefined }));
    }
    setStatusNotice(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const result = validateLoginForm(values);

    if (!result.isValid) {
      setErrors(result.errors);
      setStatusNotice(null);
      return;
    }

    setErrors({});
    if (pending) return;
    setPending(true);
    try {
      const session = await auth.signIn(values.identifier, values.password);
      onSuccess?.();
      navigate(safeReturnTo(window.location.search) ?? resolvePostLoginPath(session), {
        replace: true,
      });
    } catch (error) {
      setStatusNotice(error instanceof Error ? error.message : 'Sign-in failed. Please retry.');
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="flex flex-col gap-gutter-md">
      {!auth.client && (
        <AuthNotice tone="info">
          Sign-in is currently unavailable. Please try again later.
        </AuthNotice>
      )}
      {statusNotice && (
        <AuthNotice tone="error" icon={<AlertCircle />}>
          {statusNotice}
        </AuthNotice>
      )}

      <form aria-busy={pending} onSubmit={handleSubmit} noValidate>
        <fieldset
          disabled={pending}
          className="m-0 min-w-0 border-0 p-0 flex flex-col gap-gutter-md"
        >
          <AuthField
            id="login-identifier"
            name="identifier"
            type="text"
            label="Email or Username"
            icon={<User />}
            autoComplete="username"
            value={values.identifier}
            onChange={handleChange}
            placeholder="name@company.com or username"
            error={errors.identifier}
            errorId="login-id-err"
            aria-describedby={errors.identifier ? 'login-id-err' : undefined}
          />

          <AuthField
            id="login-password"
            name="password"
            type={showPassword ? 'text' : 'password'}
            label="Password"
            icon={<Lock />}
            autoComplete="current-password"
            value={values.password}
            onChange={handleChange}
            placeholder="Enter your password"
            error={errors.password}
            errorId="login-pw-err"
            aria-describedby={errors.password ? 'login-pw-err' : undefined}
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

          <AuthSubmitButton loading={pending} loadingText="Signing in…" disabled={!auth.client}>
            Login
          </AuthSubmitButton>
        </fieldset>
      </form>
    </div>
  );
}
