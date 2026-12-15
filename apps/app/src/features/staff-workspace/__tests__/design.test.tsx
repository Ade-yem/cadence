/// <reference types="node" />
import { TestWorkspace } from './fixtures/workspace';
/** @file Brand consistency contract with the existing landing/auth components. */
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { Logo } from '@repo/ui/component/Logo';
import { StaffWorkspace } from '../StaffWorkspace';
import { readFileSync } from 'node:fs';
const tokens = readFileSync(
  new URL('../../../../../../packages/ui/src/styles/variables.css', import.meta.url),
  'utf8'
);
const globalStyles = readFileSync(new URL('../../../styles/global.css', import.meta.url), 'utf8');

/** Collapses whitespace and case so assertions survive Prettier reformatting. */
const normalise = (css: string): string => css.replace(/\s+/g, ' ').toLowerCase();

describe('Shared visual identity', () => {
  it('uses the shared Cadence logo mark in the staff workspace rather than a second brand mark', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <TestWorkspace department="production">
          <StaffWorkspace />
        </TestWorkspace>
      </MemoryRouter>
    );
    expect(html).toContain('alt="Cadence"');
    expect(html).not.toContain('sw-brand-mark');
  });
  it('preserves the default logo destination used by existing auth screens', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <Logo />
      </MemoryRouter>
    );
    expect(html).toContain('href="/"');
  });
  it('keeps the workspace brand link inside the workspace', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <Logo to="/workspace/production" />
      </MemoryRouter>
    );
    expect(html).toContain('href="/workspace/production"');
  });
  it('uses the Cadence Ops typography (Space Grotesk, Geist, Geist Mono)', () => {
    const css = normalise(tokens + globalStyles);
    expect(css).toContain("--font-family-base: 'geist'");
    expect(css).toContain("--font-family-display: 'space grotesk'");
    expect(css).toContain("--font-family-mono: 'geist mono'");
    expect(css).toContain("--font-sans: 'geist'");
    expect(css).toContain("--font-display: 'space grotesk'");
    expect(css).not.toMatch(/figtree|switzer/);
  });
  it('keeps the Cadence Ops core palette in the global and component tokens', () => {
    const palette = {
      'oven-black': '#1A1D1B',
      verdigris: '#0A4A43',
      'verdigris-lift': '#00322D',
      copper: '#8C4A1E',
      flour: '#F4F1EA',
      ledger: '#EDE9DF',
      rule: '#D8D3C6',
    };
    for (const [name, value] of Object.entries(palette)) {
      for (const css of [tokens, globalStyles]) {
        expect(normalise(css)).toContain(`--color-${name}: ${value.toLowerCase()}`);
      }
    }
  });
  it('defines semantic light and dark tokens from the design system', () => {
    const css = normalise(tokens);
    expect(css).toContain('--cd-primary: #0a4a43');
    expect(css).toContain('--cd-surface: #f4f1ea');
    expect(css).toContain('--cd-copper-accent: #b86b35');
    expect(css).toMatch(/\[data-theme='dark'\][\s\S]*--cd-primary: #99d1c8/);
  });
});
