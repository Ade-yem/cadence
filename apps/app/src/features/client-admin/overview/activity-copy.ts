/**
 * @file Plain-language copy for tenant activity (audit) events.
 *
 * Every sentence is built deterministically from the safe audit DTO. Raw action keys,
 * subject types, and identifiers are never included in the output. Add a new entry to
 * `ACTION_COPY` whenever the API starts emitting a new audit action.
 */

import type { BusinessActivityRecord } from '../types';

export type ActivityCategory = 'business' | 'roles' | 'catalog' | 'people' | 'billing' | 'general';

export interface ActivityDescription {
  sentence: string;
  category: ActivityCategory;
}

export interface ActivityCopyContext {
  businessName: string;
}

const UUID_LIKE = /^[0-9a-f]{8}-[0-9a-f]{4}-/i;

/** Returns a summary value that is safe to quote, or undefined. */
function quoted(summary: Record<string, string | number>, key: string): string | undefined {
  const value = summary[key];
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed || UUID_LIKE.test(trimmed)) return undefined;
  return trimmed;
}

function count(summary: Record<string, string | number>, key: string): number | undefined {
  const value = summary[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

type CopyBuilder = (
  actor: string | null,
  summary: Record<string, string | number>,
  ctx: ActivityCopyContext
) => string;

interface ActionCopy {
  category: ActivityCategory;
  build: CopyBuilder;
}

const ACTION_COPY: Record<string, ActionCopy> = {
  'tenant:onboard': {
    category: 'business',
    build: (actor, summary, ctx) => {
      const name = quoted(summary, 'tenantName') ?? (ctx.businessName.trim() || 'Your business');
      return actor ? `${actor} set up ${name} on Cadence` : `${name} was set up on Cadence`;
    },
  },
  'role:create': {
    category: 'roles',
    build: (actor, summary) => {
      const name = quoted(summary, 'name');
      if (actor)
        return name ? `${actor} created the role “${name}”` : `${actor} created a new role`;
      return name ? `The role “${name}” was created` : 'A new role was created';
    },
  },
  'role:update': {
    category: 'roles',
    build: (actor, summary) => {
      const name = quoted(summary, 'roleCode');
      if (actor) return name ? `${actor} updated the role “${name}”` : `${actor} updated a role`;
      return name ? `The role “${name}” was updated` : 'A role was updated';
    },
  },
  'role:deactivate': {
    category: 'roles',
    build: (actor, summary) => {
      const name = quoted(summary, 'roleCode');
      if (actor)
        return name ? `${actor} deactivated the role “${name}”` : `${actor} deactivated a role`;
      return name ? `The role “${name}” was deactivated` : 'A role was deactivated';
    },
  },
  'role:permissions:update': {
    category: 'roles',
    build: (actor, summary) => {
      const name = quoted(summary, 'roleKey');
      const n = count(summary, 'permissionCount');
      if (actor) {
        if (!name) return `${actor} changed what a role can access`;
        const suffix = n === undefined ? '' : ` (${n} permission${n === 1 ? '' : 's'})`;
        return `${actor} changed what the “${name}” role can access${suffix}`;
      }
      return name ? `Access for the “${name}” role was changed` : 'Access for a role was changed';
    },
  },
  'role:clone': {
    category: 'roles',
    build: (actor, summary) => {
      const name = quoted(summary, 'newRoleName');
      if (actor) {
        return name
          ? `${actor} created the role “${name}” from an existing role`
          : `${actor} copied an existing role`;
      }
      return name ? `The role “${name}” was created from an existing role` : 'A role was copied';
    },
  },
  'catalog:create': {
    category: 'catalog',
    build: (actor, summary) => {
      const name = quoted(summary, 'name');
      if (actor) {
        return name
          ? `${actor} added “${name}” to the product catalogue`
          : `${actor} added a new product to the catalogue`;
      }
      return name
        ? `“${name}” was added to the product catalogue`
        : 'A new product was added to the catalogue';
    },
  },
  'customers:create': {
    category: 'people',
    build: (actor, summary) => {
      const name = quoted(summary, 'displayName');
      if (actor)
        return name ? `${actor} added the customer “${name}”` : `${actor} added a new customer`;
      return name ? `The customer “${name}” was added` : 'A new customer was added';
    },
  },
  'suppliers:create': {
    category: 'people',
    build: (actor, summary) => {
      const name = quoted(summary, 'name');
      if (actor)
        return name ? `${actor} added the supplier “${name}”` : `${actor} added a new supplier`;
      return name ? `The supplier “${name}” was added` : 'A new supplier was added';
    },
  },
  TENANT_SUBSCRIPTION_ACTIVATED: {
    category: 'billing',
    build: (actor) =>
      actor ? `${actor} activated your subscription` : 'Your subscription was activated',
  },
  TENANT_SUBSCRIPTION_CANCELLED_PENDING: {
    category: 'billing',
    build: (actor) =>
      actor
        ? `${actor} cancelled your subscription. It ends at the close of the current period`
        : 'Your subscription was set to end at the close of the current period',
  },
};

/** Readable phrases for known subject types, used for unrecognised actions. */
const SUBJECT_PHRASES: Record<string, { phrase: string; category: ActivityCategory }> = {
  tenant: { phrase: 'your business', category: 'business' },
  tenant_subscriptions: { phrase: 'your subscription', category: 'billing' },
  role: { phrase: 'a role', category: 'roles' },
  catalog_item: { phrase: 'a product', category: 'catalog' },
  customer: { phrase: 'a customer', category: 'people' },
  supplier: { phrase: 'a supplier', category: 'people' },
  branch: { phrase: 'a branch', category: 'business' },
  department: { phrase: 'a department', category: 'business' },
  staff: { phrase: 'a staff member', category: 'people' },
};

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * @description Describes an activity record as a plain-language sentence with an icon category.
 * @param {BusinessActivityRecord} record - Parsed audit record.
 * @param {ActivityCopyContext} ctx - Business context used for fallbacks.
 * @returns {ActivityDescription} Sentence and category; never contains raw keys or identifiers.
 */
export function describeActivity(
  record: BusinessActivityRecord,
  ctx: ActivityCopyContext
): ActivityDescription {
  const actor = record.actorName?.trim() || null;
  const copy = ACTION_COPY[record.action];
  if (copy) {
    return { sentence: copy.build(actor, record.summary, ctx), category: copy.category };
  }

  const subject = SUBJECT_PHRASES[record.subjectType];
  if (subject) {
    return {
      sentence: actor
        ? `${actor} made a change to ${subject.phrase}`
        : `${capitalise(subject.phrase)} was changed`,
      category: 'general',
    };
  }

  return {
    sentence: actor
      ? `${actor} made a change to your business`
      : 'A change was made to your business settings',
    category: 'general',
  };
}

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/**
 * @description Formats a timestamp as a short relative label plus a full local date/time.
 * @param {string} iso - ISO-8601 timestamp.
 * @param {Date} now - Reference "current" time.
 * @returns {{ label: string; full: string }} Relative label ("5 minutes ago") and full date.
 */
export function formatRelativeTime(iso: string, now: Date): { label: string; full: string } {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return { label: 'Recently', full: '' };

  const full = date.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  const diffMs = now.getTime() - date.getTime();
  const minutes = Math.floor(diffMs / 60_000);

  if (diffMs < 60_000) return { label: 'Just now', full };
  if (minutes < 60) return { label: `${minutes} minute${minutes === 1 ? '' : 's'} ago`, full };
  if (isSameDay(date, now)) {
    const hours = Math.floor(minutes / 60);
    return { label: `${hours} hour${hours === 1 ? '' : 's'} ago`, full };
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (isSameDay(date, yesterday)) return { label: 'Yesterday', full };

  const label = date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  });
  return { label, full };
}
