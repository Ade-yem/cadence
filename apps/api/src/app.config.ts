import { readFileSync } from 'node:fs';
import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

const CADENCE_FAVICON_SVG = readFileSync(
  new URL('../../../packages/ui/src/assets/cadence-favicon.svg', import.meta.url),
  'utf8',
);

const CADENCE_LOGO_SVG = readFileSync(
  new URL('../../../packages/ui/src/assets/cadence-light-mode-logo.svg', import.meta.url),
  'utf8',
);

/**
 * Renders the HTML landing response for the API root `/` endpoint,
 * presenting the Cadence brand logo, favicon, and API documentation link.
 *
 * @returns Complete HTML document string.
 */
export function renderApiRootHtml(): string {
  const faviconHref = `data:image/svg+xml,${encodeURIComponent(CADENCE_FAVICON_SVG)}`;
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <link rel="icon" type="image/svg+xml" href="${faviconHref}" />
    <title>Cadence API</title>
    <style>
      body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #F6F3EA; color: #1A1D1B; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; }
      main { text-align: center; padding: 2.5rem; background: #FFFFFF; border: 1px solid #D9D3C0; border-radius: 16px; box-shadow: 0 12px 32px rgba(16, 32, 31, 0.08); }
      p { margin: 1rem 0 1.25rem; color: #4A5553; font-size: 0.95rem; }
      a { display: inline-block; padding: 0.6rem 1.1rem; border-radius: 8px; background: #0A4A43; color: #FFFFFF; text-decoration: none; font-weight: 600; font-size: 0.9rem; }
      a:hover { background: #0B5C63; }
    </style>
  </head>
  <body>
    <main>
      ${CADENCE_LOGO_SVG}
      <p>Cadence Operations &amp; Reconciliation API is running.</p>
      <a href="/docs">Open API Documentation</a>
    </main>
  </body>
</html>`;
}

/**
 * Configures global API prefix, root logo landing route, and Swagger documentation.
 *
 * @param app - NestJS application instance.
 */
export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix('api/v1', {
    exclude: ['api/auth/{*path}', 'docs/{*path}', 'health/{*path}'],
  });

  app
    .getHttpAdapter()
    .get(
      '/',
      (
        _req: unknown,
        res: { type: (contentType: string) => { send: (body: string) => void } },
      ) => {
        res.type('text/html').send(renderApiRootHtml());
      },
    );

  const swaggerConfig = new DocumentBuilder()
    .setTitle('TallyBakery API')
    .setDescription(
      'Multi-tenant operations and reconciliation API for TallyBakery shift-based bakeries.',
    )
    .setVersion('1.0')
    .addCookieAuth('better-auth.session_token')
    .addTag('Identity', 'Session discovery and caller profile')
    .addTag('Tenants', 'Organization onboarding and tenancy setup')
    .addTag('Branches', 'Physical facility branches and settings')
    .addTag('Departments', 'Department catalog and operational scopes')
    .addTag('Staff', 'Staff invitations, role assignments, and access ceilings')
    .addTag(
      'Access Control',
      'Permission catalog and dynamic tenant role management',
    )
    .addTag(
      'Catalog',
      'Inventory items (raw materials, finished goods, packaging)',
    )
    .addTag('Customers', 'Customer directory and credit ceilings')
    .addTag('Suppliers', 'Vendor directory and procurement contacts')
    .addTag('Audit', 'Immutable operational audit events log')
    .addTag('Health', 'Process liveness and database readiness probes')
    .addTag('Subscriptions', 'Billing plans, checkout, and license tiers')
    .addTag('Webhooks', 'Asynchronous provider event receivers')
    .addTag('General', 'API root service status')
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('docs', app, document, {
    jsonDocumentUrl: 'docs/openapi.json',
  });
}
