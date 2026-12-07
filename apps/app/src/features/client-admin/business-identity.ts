/**
 * @file Business identity helpers for owner-facing surfaces: display name, monogram,
 * plain-language role label, greeting, and document title handling.
 */

/** Neutral label used when the business display name is not available. */
export const BUSINESS_NAME_PLACEHOLDER = 'Your business';

/**
 * @description Returns the business display name, or a neutral placeholder; never an identifier.
 * @param {{ name: string }} business - Business profile (only `name` is read).
 * @returns {string} Display name safe for owner-facing UI.
 */
export function getBusinessDisplayName(business: { name: string }): string {
  const name = business.name.trim();
  return name || BUSINESS_NAME_PLACEHOLDER;
}

/**
 * @description Derives up to two upper-case initials from a business name.
 * @param {string} name - Business display name.
 * @returns {string} Monogram text, or `?` for an empty name.
 */
export function getMonogram(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  return words
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join('');
}

/**
 * @description Converts a role key such as `BRANCH_MANAGER` into plain words ("Branch manager").
 * @param {string | undefined} role - Role key from the session.
 * @returns {string} Readable role label, or an empty string.
 */
export function formatRoleLabel(role: string | undefined): string {
  if (!role) return '';
  const words = role
    .toLowerCase()
    .split(/[_\s]+/)
    .filter(Boolean)
    .join(' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * @description Builds a time-of-day greeting with the person's first name.
 * @param {Date} now - Current local time.
 * @param {string | undefined} fullName - Signed-in person's display name.
 * @returns {string} Greeting such as "Good morning, Adeyemi", or "Welcome back".
 */
export function getGreeting(now: Date, fullName: string | undefined): string {
  const firstName = fullName?.trim().split(/\s+/)[0];
  if (!firstName) return 'Welcome back';
  const hour = now.getHours();
  const period =
    hour >= 5 && hour < 12 ? 'morning' : hour >= 12 && hour < 17 ? 'afternoon' : 'evening';
  return `Good ${period}, ${firstName}`;
}

/**
 * @description Sets a document title and returns a function restoring the previous one.
 * @param {{ title: string }} doc - Document-like object.
 * @param {string} title - Title to apply.
 * @returns {() => void} Restore callback.
 */
export function applyDocumentTitle(doc: { title: string }, title: string): () => void {
  const previous = doc.title;
  doc.title = title;
  return () => {
    doc.title = previous;
  };
}
