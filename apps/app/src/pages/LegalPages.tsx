/**
 * @file Terms of Service and Privacy Policy pages using the shared Cadence Ops legal document layout.
 */

import React from 'react';
import { Link } from 'react-router';
import { LegalDocument } from '@repo/ui/component/LegalDocument';
import { PRIVACY_POLICY, TERMS_OF_SERVICE } from '@repo/ui/content/legal';

const LINK_CLASS =
  'font-sans text-label-lg text-primary hover:underline underline-offset-4 transition-colors duration-150';

const FOOTER_LINKS = (
  <>
    <Link to="/terms" className={LINK_CLASS}>
      Terms of Service
    </Link>
    <Link to="/privacy" className={LINK_CLASS}>
      Privacy Policy
    </Link>
  </>
);

const BACK_LINK = (
  <Link to="/register" className={LINK_CLASS}>
    &larr; Back to registration
  </Link>
);

/**
 * @description Cadence Terms of Service page.
 * @returns {React.ReactElement} Terms of Service page.
 */
export function TermsOfServicePage(): React.ReactElement {
  return (
    <LegalDocument content={TERMS_OF_SERVICE} backLink={BACK_LINK} footerLinks={FOOTER_LINKS} />
  );
}

/**
 * @description Cadence Privacy Policy page.
 * @returns {React.ReactElement} Privacy Policy page.
 */
export function PrivacyPolicyPage(): React.ReactElement {
  return <LegalDocument content={PRIVACY_POLICY} backLink={BACK_LINK} footerLinks={FOOTER_LINKS} />;
}
