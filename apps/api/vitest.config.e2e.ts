import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    setupFiles: ['./test/setup-mocks.ts'],
    globalSetup: ['./test/e2e-global-setup.ts'],
    include: ['**/*.e2e-spec.ts', 'test/**/*.spec.ts'],
    testTimeout: 60000,
    hookTimeout: 60000,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL:
        process.env.DATABASE_URL ||
        'postgresql://cadence_app:cadence_app_test_password@localhost:5432/tallybakery',
      DATABASE_MIGRATION_URL:
        process.env.DATABASE_MIGRATION_URL ||
        'postgresql://postgres:postgres@localhost:5432/tallybakery',
      CADENCE_APP_DB_PASSWORD:
        process.env.CADENCE_APP_DB_PASSWORD || 'cadence_app_test_password',
      BETTER_AUTH_SECRET:
        'development-default-secret-min-32-characters-needed-now',
      BETTER_AUTH_URL: 'http://localhost:3000',
    },
  },
});
