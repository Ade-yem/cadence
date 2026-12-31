import { describe, expect, it, vi } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { SwaggerModule } from '@nestjs/swagger';

vi.mock('@nestjs/swagger', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@nestjs/swagger')>();
  return {
    ...actual,
    SwaggerModule: {
      createDocument: vi.fn(() => ({})),
      setup: vi.fn(),
    },
  };
});

import { configureApp, renderApiRootHtml } from './app.config.js';

describe('API root / logo endpoint', () => {
  it('renders an HTML page containing the Cadence logo SVG and favicon', () => {
    const html = renderApiRootHtml();

    expect(html).toContain('<!doctype html>');
    expect(html).toContain('M44 24L37 17H28L15 30V34L28 47H31L41 37');
    expect(html).toContain('<svg');
    expect(html).toMatch(/cadence/i);
    expect(html).toContain('rel="icon"');
  });

  it('registers GET / on the HTTP adapter in configureApp', () => {
    const handlers = new Map<
      string,
      (
        req: unknown,
        res: { type: (t: string) => { send: (b: string) => void } },
      ) => void
    >();

    const mockHttpAdapter = {
      get: vi.fn(
        (
          path: string,
          handler: (
            req: unknown,
            res: { type: (t: string) => { send: (b: string) => void } },
          ) => void,
        ) => {
          handlers.set(path, handler);
        },
      ),
    };

    const mockApp = {
      setGlobalPrefix: vi.fn(),
      useGlobalPipes: vi.fn(),
      getHttpAdapter: vi.fn(() => mockHttpAdapter),
    } as unknown as INestApplication;

    configureApp(mockApp);

    expect(SwaggerModule.createDocument).toHaveBeenCalledWith(
      mockApp,
      expect.objectContaining({
        info: expect.objectContaining({ title: 'Cadence API' }),
      }),
    );
    expect(mockHttpAdapter.get).toHaveBeenCalledWith('/', expect.any(Function));

    const send = vi.fn();
    const type = vi.fn(() => ({ send }));
    handlers.get('/')?.({}, { type });

    expect(type).toHaveBeenCalledWith('text/html');
    expect(send).toHaveBeenCalledWith(
      expect.stringContaining('M44 24L37 17H28L15 30V34L28 47H31L41 37'),
    );
  });
});
