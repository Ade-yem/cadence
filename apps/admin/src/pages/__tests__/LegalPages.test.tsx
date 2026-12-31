/**
 * @file Terms of Service and Privacy Policy page tests.
 */

import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { PRIVACY_POLICY, TERMS_OF_SERVICE } from '@repo/ui/content/legal';
import { PrivacyPolicyPage, TermsOfServicePage } from '../LegalPages';

const render = (el: React.ReactElement) => renderToStaticMarkup(<MemoryRouter>{el}</MemoryRouter>);

describe('Legal pages', () => {
  it.each([
    ['Terms of Service', TERMS_OF_SERVICE, <TermsOfServicePage key="t" />],
    ['Privacy Policy', PRIVACY_POLICY, <PrivacyPolicyPage key="p" />],
  ])('renders %s with heading, contents and every section', (title, content, page) => {
    const html = render(page);
    expect(html).toContain(`<h1`);
    expect(html).toContain(title);
    expect(html).toContain(content.updated);
    for (const section of content.sections) {
      expect(html).toContain(`id="${section.id}"`);
      expect(html).toContain(`href="#${section.id}"`);
    }
  });

  it('uses the shared Logo and links back to registration and between legal pages', () => {
    const html = render(<TermsOfServicePage />);
    expect(html).toContain('alt="Cadence"');
    expect(html).toContain('href="/register"');
    expect(html).toContain('href="/privacy"');
    expect(html).toContain('href="/terms"');
  });

  it('has unique section ids in each document', () => {
    for (const doc of [TERMS_OF_SERVICE, PRIVACY_POLICY]) {
      const ids = doc.sections.map((s) => s.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });
});
