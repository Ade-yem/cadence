/**
 * @file Per-route document title, meta description, and hash-scroll handler.
 */

import { useEffect } from 'react';
import { useLocation } from 'react-router';

interface RouteMeta {
  title: string;
  description: string;
}

const ROUTE_META: Record<string, RouteMeta> = {
  '/': {
    title: 'Cadence | Shift-Based Operations & Reconciliation Platform',
    description:
      'Connect procurement, inventory, production, sales, dispatch, and cash drawer handovers on one offline-first immutable ledger.',
  },
  '/features': {
    title: 'Features | Cadence Operations Platform',
    description:
      'Explore inventory control, production batching, POS & wholesale orders, dynamic roles, analytics, and dual-signoff reconciliation.',
  },
  '/how-it-works': {
    title: 'How It Works | Cadence Operations Platform',
    description:
      'From workspace setup and department boundaries to daily shift seals and offline-first sync in six clear steps.',
  },
  '/about': {
    title: 'About Cadence | Built for Operational Truth',
    description:
      'Why we built Cadence to end shift blame, unrecorded shrinkage, owner blindness, and network downtime across shift-based businesses.',
  },
  '/pricing': {
    title: 'Pricing | Cadence Operations Platform',
    description:
      'Transparent monthly and annual plans for single-facility teams, multi-department operations, and multi-branch enterprises.',
  },
  '/contact': {
    title: 'Contact & Schedule a Demo | Cadence',
    description:
      'Talk with the Cadence team via WhatsApp, phone, email, or schedule a tailored demo of your shift workflow.',
  },
  '/privacy': {
    title: 'Privacy Policy | Cadence',
    description: 'How Cadence protects multi-tenant operational data and append-only audit records.',
  },
  '/terms': {
    title: 'Terms of Service | Cadence',
    description: 'Terms governing use of the Cadence shift operations and reconciliation platform.',
  },
};

/**
 * @description Synchronizes document title/meta description and scrolls smoothly to hash anchors on route changes.
 * @returns {null} Non-visual route metadata controller.
 */
export function RouteMetaManager(): null {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    const meta = ROUTE_META[pathname] ?? ROUTE_META['/'];
    document.title = meta.title;

    const descTag = document.querySelector('meta[name="description"]');
    if (descTag) {
      descTag.setAttribute('content', meta.description);
    }

    if (hash) {
      const targetId = hash.slice(1);
      const timer = window.setTimeout(() => {
        const el = document.getElementById(targetId);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }, 120);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [pathname, hash]);

  return null;
}
