/**
 * @file Icons for plain-language activity categories.
 */

import React from 'react';
import { Activity, CreditCard, Package, ShieldCheck, Store, Users } from 'lucide-react';
import type { ActivityCategory } from './activity-copy';

const CATEGORY_ICONS: Record<ActivityCategory, React.ReactNode> = {
  business: <Store className="size-4 text-verdigris" />,
  roles: <ShieldCheck className="size-4 text-verdigris" />,
  catalog: <Package className="size-4 text-copper" />,
  people: <Users className="size-4 text-status-balanced" />,
  billing: <CreditCard className="size-4 text-copper" />,
  general: <Activity className="size-4 text-oven-black/60" />,
};

/**
 * @description Returns the icon for an activity category.
 * @param {ActivityCategory} category - Activity category.
 * @returns {React.ReactNode} Icon element.
 */
export function getActivityIcon(category: ActivityCategory): React.ReactNode {
  return CATEGORY_ICONS[category];
}
