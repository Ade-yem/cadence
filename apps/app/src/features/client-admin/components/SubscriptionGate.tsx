/**
 * @file Feature upgrade banner displayed when an operational module or branch feature
 * is not included in the client business's active subscription tier.
 */

import React from 'react';
import { Sparkles, ArrowRight } from 'lucide-react';
import { Button } from '../../../components/shared/Button';

export interface SubscriptionGateProps {
  featureName: string;
  requiredTier?: string;
  description?: string;
}

export function SubscriptionGate({
  featureName,
  requiredTier = 'Growth or Enterprise',
  description = 'This operational capability is not included in your business subscription tier. Upgrade your workspace plan to unlock multi-branch management and automated workflows.',
}: SubscriptionGateProps): React.ReactElement {
  return (
    <div className="mx-auto my-8 max-w-3xl p-6 md:p-12">
      <div className="space-y-6 rounded-3xl border border-rule bg-white p-8 text-center font-sans shadow-xs md:p-10">
        <div className="mx-auto flex size-16 items-center justify-center rounded-3xl bg-verdigris/10 text-verdigris shadow-2xs">
          <Sparkles size={32} />
        </div>

        <div className="mx-auto max-w-xl space-y-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-verdigris/20 bg-verdigris/10 px-3 py-1 text-2xl font-extrabold tracking-wider text-verdigris">
            Subscription Upgrade Required
          </span>
          <h2 className="text-2xl font-black tracking-tight text-oven-black">
            Unlock {featureName}
          </h2>
          <p className="text-sm leading-relaxed text-oven-black/70">
            {description}
          </p>
        </div>

        <div className="mx-auto flex max-w-md items-center justify-between rounded-2xl border border-rule/60 bg-flour p-4 text-xs text-oven-black/80">
          <span>Required Plan Tier:</span>
          <span className="font-bold text-verdigris">{requiredTier}</span>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Button
            variant="primary"
            size="md"
            icon={<ArrowRight size={16} />}
            iconPosition="right"
            to="/business/profile"
          >
            View Subscription & Profile
          </Button>
          <Button
            variant="ghost"
            size="md"
            to="/business/dashboard"
          >
            Back to Dashboard
          </Button>
        </div>
      </div>
    </div>
  );
}
