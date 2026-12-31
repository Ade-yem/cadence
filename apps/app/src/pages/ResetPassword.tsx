/**
 * @file Reset Password page for completing Better Auth password reset links (?token=...).
 */

import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Lock, AlertCircle, CheckCircle2 } from 'lucide-react';
import { Logo } from '@repo/ui/component/Logo';
import { requireAuthClient, useAuth } from '../features/integration/auth';

/**
 * @description Allows a user with a valid reset token to set a new password.
 * @returns {React.ReactElement} Reset password page view.
 */
export function ResetPassword(): React.ReactElement {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') ?? '';
  const auth = useAuth();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token.trim()) {
      setError('This reset link is missing a valid token. Request a new password reset.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setError(null);
    setPending(true);
    try {
      const client = requireAuthClient(auth.client);
      if (!client.resetPassword) {
        throw new Error('Password reset is currently unavailable.');
      }
      await client.resetPassword(token, password);
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reset password. Please retry.');
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center px-4 py-10 font-sans sm:px-6">
      <div className="w-full max-w-120 overflow-hidden rounded-xl border border-white/60 bg-white shadow-2xl">
        <div className="flex flex-col items-center px-8 pt-8 pb-3 text-center">
          <Logo showTagline={true} />
        </div>
        <div className="px-8 pt-2 pb-8">
          <div className="mb-6">
            <h1 className="text-xl font-bold tracking-tight text-oven-black">Set a new password</h1>
            <div className="mt-1.5 h-1 w-10 rounded-full bg-copper" />
          </div>

          {done ? (
            <div role="status" className="space-y-4 text-sm text-oven-black">
              <div className="flex items-start gap-3 rounded-l-md rounded-r-xl border-l-4 border-status-balanced bg-status-balanced/8 p-4 text-[#2C571D]">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
                <span>Your password has been updated. You can now sign in.</span>
              </div>
              <Link
                to="/login"
                className="block w-full rounded-md bg-verdigris px-4 py-2.5 text-center text-sm font-medium text-white transition-all hover:bg-[#08484E]"
              >
                Go to Login
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} aria-busy={pending} className="space-y-4">
              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-3 rounded-l-md rounded-r-xl border-l-4 border-status-unbalanced bg-status-unbalanced/8 p-4 text-sm text-[#8C1D18]"
                >
                  <AlertCircle className="mt-0.5 size-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}
              <div className="flex items-center overflow-hidden rounded-md border border-rule bg-white focus-within:ring-2 focus-within:ring-verdigris">
                <div className="flex items-center justify-center border-r border-[#E5E0D0] bg-[#F9F7F1]/60 px-3.5 py-2.5 text-verdigris">
                  <Lock className="size-4" />
                </div>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="New Password"
                  aria-label="New Password"
                  required
                  className="w-full bg-transparent px-3.5 py-2.5 text-sm text-oven-black focus:outline-none"
                />
              </div>
              <div className="flex items-center overflow-hidden rounded-md border border-rule bg-white focus-within:ring-2 focus-within:ring-verdigris">
                <div className="flex items-center justify-center border-r border-[#E5E0D0] bg-[#F9F7F1]/60 px-3.5 py-2.5 text-verdigris">
                  <Lock className="size-4" />
                </div>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Confirm New Password"
                  aria-label="Confirm New Password"
                  required
                  className="w-full bg-transparent px-3.5 py-2.5 text-sm text-oven-black focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={pending || !auth.client}
                className="w-full cursor-pointer rounded-md bg-verdigris px-4 py-2.5 text-sm font-medium text-white transition-all hover:bg-[#08484E]"
              >
                {pending ? 'Updating password…' : 'Reset Password'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
