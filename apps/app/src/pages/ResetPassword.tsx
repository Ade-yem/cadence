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
    <div className="relative min-h-screen flex flex-col justify-center items-center py-10 px-4 sm:px-6 font-sans">
      <div className="w-full max-w-120 bg-white rounded-xl shadow-2xl border border-white/60 overflow-hidden">
        <div className="pt-8 pb-3 px-8 text-center flex flex-col items-center">
          <Logo showTagline={true} />
        </div>
        <div className="px-8 pb-8 pt-2">
          <div className="mb-6">
            <h1 className="text-xl font-bold text-oven-black tracking-tight">Set a new password</h1>
            <div className="w-10 h-1 bg-copper mt-1.5 rounded-full" />
          </div>

          {done ? (
            <div role="status" className="space-y-4 text-sm text-oven-black">
              <div className="p-4 rounded-r-xl rounded-l-md border-l-4 bg-status-balanced/[0.08] border-status-balanced text-[#2C571D] flex items-start gap-3">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>Your password has been updated. You can now sign in.</span>
              </div>
              <Link
                to="/login"
                className="block w-full text-center py-2.5 px-4 rounded-md bg-verdigris hover:bg-[#08484E] text-white font-medium text-sm transition-all"
              >
                Go to Login
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} aria-busy={pending} className="space-y-4">
              {error && (
                <div
                  role="alert"
                  className="p-4 rounded-r-xl rounded-l-md border-l-4 text-sm flex items-start gap-3 bg-status-unbalanced/8 border-status-unbalanced text-[#8C1D18]"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}
              <div className="flex items-center rounded-md border border-rule bg-white overflow-hidden focus-within:ring-2 focus-within:ring-verdigris">
                <div className="flex items-center justify-center px-3.5 py-2.5 text-verdigris border-r border-[#E5E0D0] bg-[#F9F7F1]/60">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="New Password"
                  aria-label="New Password"
                  required
                  className="w-full px-3.5 py-2.5 text-sm text-oven-black focus:outline-none bg-transparent"
                />
              </div>
              <div className="flex items-center rounded-md border border-rule bg-white overflow-hidden focus-within:ring-2 focus-within:ring-verdigris">
                <div className="flex items-center justify-center px-3.5 py-2.5 text-verdigris border-r border-[#E5E0D0] bg-[#F9F7F1]/60">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Confirm New Password"
                  aria-label="Confirm New Password"
                  required
                  className="w-full px-3.5 py-2.5 text-sm text-oven-black focus:outline-none bg-transparent"
                />
              </div>
              <button
                type="submit"
                disabled={pending || !auth.client}
                className="w-full py-2.5 px-4 rounded-md bg-verdigris hover:bg-[#08484E] text-white font-medium text-sm transition-all cursor-pointer"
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
