/**
 * @file Access restricted notice rendered when an actor lacks client admin route or action permissions.
 */

import React from 'react';
import { ShieldX, ArrowLeft } from 'lucide-react';
import { Button } from '../../../components/shared/Button';

export interface PermissionGateProps {
  permission: string;
}

export function PermissionGate({ permission }: PermissionGateProps): React.ReactElement {
  return (
    <div className="mx-auto my-8 max-w-2xl p-6 md:p-12">
      <div className="space-y-5 rounded-3xl border border-rule bg-white p-8 text-center font-sans shadow-xs">
        <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-[#8C1D18]/10 text-[#8C1D18]">
          <ShieldX size={28} />
        </div>

        <div className="space-y-2">
          <h2 className="text-xl font-extrabold text-oven-black">
            Permission Denied
          </h2>
          <p className="mx-auto max-w-md text-xs leading-relaxed text-oven-black/70 sm:text-sm">
            Your user account does not hold the authorized permission (
            <code className="rounded bg-[#8C1D18]/10 px-1.5 py-0.5 font-mono text-xs font-semibold text-[#8C1D18]">
              {permission}
            </code>
            ) required to view or configure this business module.
          </p>
        </div>

        <div className="pt-2">
          <Button
            variant="secondary"
            size="sm"
            to="/business/dashboard"
            icon={<ArrowLeft size={14} />}
            iconPosition="left"
          >
            Return to Overview
          </Button>
        </div>
      </div>
    </div>
  );
}
