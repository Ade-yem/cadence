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
  it('matches the frontend branch Figtree typography', () => {
    expect(tokens).toContain("--font-family-base: 'Figtree'");
    expect(globalStyles).toMatch(/--font-sans:\s*['"]Figtree['"]/);
    expect(tokens + globalStyles).not.toContain('Switzer');
  });
  it('keeps the frontend core palette in the global and component tokens', () => {
    const palette = {
      'oven-black': '#10201F',
      verdigris: '#0B5C63',
      'verdigris-lift': '#0F7480',
      copper: '#A9501A',
      flour: '#F6F3EA',
      ledger: '#EFEBDB',
      rule: '#D9D3C0',
    };
    for (const [name, value] of Object.entries(palette)) {
      for (const css of [tokens, globalStyles]) {
        expect(css.toLowerCase()).toContain(`--color-${name}: ${value.toLowerCase()}`);
      }
    }
  });
});
