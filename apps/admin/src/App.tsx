/**
 * @file Application router root for Cadence Platform Admin.
 */

import React from 'react';
import { BrowserRouter } from 'react-router';
import type { AuthClient } from '@repo/ui/auth/auth';
import { AuthProvider } from '@repo/ui/auth/AuthProvider';
import { AppRoutes } from './AppRoutes';

/**
 * @description Main admin app router hosting authentication and platform administration portal.
 * @param {object} [props] - Component props.
 * @param {AuthClient} [props.authClient] - Optional injected authentication client.
 * @returns {React.ReactElement} The rendered React tree.
 */
export function App({
  authClient,
}: {
  authClient?: AuthClient;
} = {}): React.ReactElement {
  return (
    <AuthProvider client={authClient}>
      <BrowserRouter>
        <div className="min-h-screen flex flex-col bg-white text-oven-black selection:bg-verdigris selection:text-flour font-sans antialiased">
          <main className="flex-1">
            <AppRoutes />
          </main>
        </div>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
