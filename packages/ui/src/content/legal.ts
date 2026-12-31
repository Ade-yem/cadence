/**
 * @file Terms of Service and Privacy Policy copy shared by the Cadence frontend apps.
 * Each body entry is either a paragraph (string) or a bullet list (string[]).
 */

export interface LegalSection {
  id: string;
  title: string;
  body: Array<string | string[]>;
}

export interface LegalContent {
  title: string;
  /** Short plain-language points shown above the full text. */
  summary: string[];
  updated: string;
  intro: string;
  sections: LegalSection[];
}

export const LEGAL_LAST_UPDATED = '15 December 2026';

export const TERMS_OF_SERVICE: LegalContent = {
  title: 'Terms of Service',
  updated: LEGAL_LAST_UPDATED,
  intro:
    'These terms govern your use of Cadence, the shift-based operations and reconciliation platform. By creating a business account or signing in, you agree to them on behalf of yourself and your business.',
  summary: [
    'Use Cadence only for your own authorised business operations.',
    'Account owners control who can see and do what in their business.',
    'Stock and cash records are append-only: mistakes are corrected with linked entries, never silently edited.',
    'Fees follow the plan you choose, and you can stop using the service at any time.',
  ],
  sections: [
    {
      id: 'acceptance',
      title: 'Acceptance and eligibility',
      body: [
        'You must be authorised to bind your business to these terms and to use Cadence for it. If you use Cadence as a staff member, your employer or the account owner is the customer and these terms apply to your use.',
      ],
    },
    {
      id: 'service',
      title: 'The service',
      body: [
        'Cadence connects procurement, raw-material usage, production, finished-stock transfers, customer orders and payments, disbursement and shift handovers so stock and cash movements can be reconciled to the people who made them.',
        'Features available to you depend on your plan and on the roles your account owner assigns.',
      ],
    },
    {
      id: 'accounts',
      title: 'Accounts and access',
      body: [
        'The account owner is responsible for the accuracy of the business, branch, department and staff configuration, and for granting each person only the access their role needs.',
        [
          'Keep your credentials confidential and do not share sign-ins between people.',
          'Tell your account owner immediately if you suspect unauthorised access.',
          'Account owners must remove access for people who leave the business.',
        ],
        'Actions taken with your credentials are recorded against you.',
      ],
    },
    {
      id: 'acceptable-use',
      title: 'Acceptable use',
      body: [
        'Use Cadence only for authorised operational, inventory, production, sales and shift reconciliation workflows. You must not:',
        [
          'attempt to access another business’s data, or data outside your assigned role, branch or department;',
          'probe, scan or test the service for weaknesses without written permission;',
          'interfere with or overload the service, or reverse engineer it except where the law allows;',
          'upload unlawful content or use the service to commit fraud or conceal losses.',
        ],
      ],
    },
    {
      id: 'records',
      title: 'Your records and the ledger',
      body: [
        'You own the business data you enter. You give Cadence the right to process it to provide the service.',
        'Stock and financial movements are kept in append-only ledgers to protect audit integrity. Once a record is finalised it cannot be edited or deleted; it is corrected with a linked compensating entry that keeps the full history visible.',
        'Balances and reconciliation results are derived from recorded movements. You remain responsible for the accuracy of what you record and for your own accounting and tax obligations.',
      ],
    },
    {
      id: 'offline',
      title: 'Offline use and synchronisation',
      body: [
        'Cadence can capture work while a device is offline. Offline entries stay on the device until the server acknowledges them. The server validates each entry against your permissions when it syncs.',
        'If an entry conflicts with existing records or is no longer permitted, it is shown to you as a conflict rather than silently changed or discarded. Resolving conflicts is part of normal use.',
      ],
    },
    {
      id: 'billing',
      title: 'Plans and billing',
      body: [
        'Fees and limits depend on the subscription plan you select at registration or later change. Charges are shown before you confirm a plan.',
        'Plan changes take effect as described when you make them. If a payment fails, we may limit new activity on the account after notice, but we will not delete your records for non-payment without giving you the chance to export them.',
      ],
    },
    {
      id: 'availability',
      title: 'Availability and changes',
      body: [
        'We work to keep Cadence available and reliable, but we do not promise uninterrupted service. We may update, improve or retire features, and will give reasonable notice of changes that materially reduce what your plan provides.',
      ],
    },
    {
      id: 'termination',
      title: 'Suspension and termination',
      body: [
        'You may stop using Cadence at any time. We may suspend or end access that breaks these terms or puts other customers or the service at risk, giving notice where it is safe to do so.',
        'Because ledger records support audit and reconciliation, they are retained as described in our Privacy Policy even after access ends.',
      ],
    },
    {
      id: 'liability',
      title: 'Disclaimers and liability',
      body: [
        'Cadence is provided “as is” to the extent the law allows. We are not responsible for losses that come from inaccurate data entered by your staff, from misuse of credentials, or from events outside our reasonable control.',
        'Nothing in these terms limits liability that cannot be limited by law. Subject to that, our total liability for claims about the service is limited to the fees you paid for it in the twelve months before the claim.',
      ],
    },
    {
      id: 'changes',
      title: 'Changes to these terms',
      body: [
        'We may update these terms. When we make a material change we will update the date above and notify account owners. Continuing to use Cadence after a change means you accept the updated terms.',
      ],
    },
    {
      id: 'contact',
      title: 'Contact',
      body: [
        'Questions about these terms can be sent to Cadence support through the contact details on our website, or raised with your business’s account owner.',
      ],
    },
  ],
};

export const PRIVACY_POLICY: LegalContent = {
  title: 'Privacy Policy',
  updated: LEGAL_LAST_UPDATED,
  intro:
    'This policy explains what information Cadence collects, why we collect it, and the controls that protect it. We collect only what is needed to sign you in, keep each business’s data separate, and maintain a trustworthy reconciliation trail.',
  summary: [
    'We collect account details and the operational records your business creates in Cadence.',
    'Every business’s data is isolated, and staff only see what their role allows.',
    'We do not sell your business or customer data.',
    'Ledger records are kept for audit integrity, so they are corrected rather than erased.',
  ],
  sections: [
    {
      id: 'collect',
      title: 'Information we collect',
      body: [
        [
          'Account information: your name, email address, business name and role, and your sign-in credentials (passwords are stored only in protected, hashed form).',
          'Business configuration: branches, departments, staff, roles and permissions set up by your account owner.',
          'Operational records: procurement, raw-material usage, production, stock transfers, orders, payments, disbursements and shift handovers, with the person and time attached to each entry.',
          'Technical information: device and browser details, sign-in times and security events needed to keep accounts safe, and sync status for offline work.',
        ],
      ],
    },
    {
      id: 'use',
      title: 'How we use it',
      body: [
        [
          'To authenticate you and apply your business’s access rules.',
          'To store, calculate and reconcile stock and cash movements and show them to the right people.',
          'To synchronise work done offline and surface conflicts.',
          'To secure the service, prevent fraud and abuse, and investigate incidents.',
          'To provide support and send service messages such as email confirmation and password reset.',
        ],
        'We do not use your operational data for advertising.',
      ],
    },
    {
      id: 'access',
      title: 'Who can see your data',
      body: [
        'Access is enforced on the server by business, branch, department and role. For example, production staff do not see sales or cash data, cashiers do not see production or raw-material controls, and dispatch staff do not see monetary or procurement data unless the account owner allows it.',
        'Account owners can see and manage the people in their business. Cadence personnel access customer data only when needed to run or support the service, under confidentiality obligations.',
      ],
    },
    {
      id: 'sharing',
      title: 'Sharing',
      body: [
        'We do not sell customer or business operational data. We share information only with:',
        [
          'service providers that help us run Cadence, such as hosting, email delivery and payment processing, who may use it only to provide those services;',
          'authorities, where the law requires it or to protect rights and safety;',
          'a successor, if Cadence is part of a merger or sale, with the same protections.',
        ],
      ],
    },
    {
      id: 'sessions',
      title: 'Sessions and cookies',
      body: [
        'Sign-in sessions use secure, HTTP-only cookies so scripts running in the page cannot read them. We use cookies and similar storage only for sign-in and to make the app work, including keeping offline entries on your device until they sync.',
      ],
    },
    {
      id: 'retention',
      title: 'Retention',
      body: [
        'Stock and financial movements are append-only and are kept so that reconciliation and audits remain possible. We do not delete finalised ledger records on request; where information must be corrected, we add a linked correcting entry.',
        'Other account information is kept while your account is active and for a reasonable period afterwards for legal, security and billing purposes, then deleted or anonymised.',
      ],
    },
    {
      id: 'security',
      title: 'Security',
      body: [
        'We protect data with access controls enforced on the server, encrypted connections, validation of every request and event, and audit trails. No system is perfectly secure, so please use strong, unique passwords and keep devices that hold offline data locked.',
      ],
    },
    {
      id: 'rights',
      title: 'Your choices and rights',
      body: [
        'You can ask to access or correct your personal information, and, subject to the retention rules above, to have it deleted. Staff should make requests through their account owner; account owners and individual users can contact Cadence support.',
        'Depending on where you live, you may have additional rights under local data-protection law. We will respond within the time that law requires.',
      ],
    },
    {
      id: 'children',
      title: 'Children',
      body: ['Cadence is a business tool and is not intended for people under 16.'],
    },
    {
      id: 'changes',
      title: 'Changes to this policy',
      body: [
        'We may update this policy. When we make a material change we will update the date above and notify account owners.',
      ],
    },
    {
      id: 'contact',
      title: 'Contact',
      body: [
        'For privacy questions or requests, contact Cadence support through the details on our website, or your business’s account owner.',
      ],
    },
  ],
};
