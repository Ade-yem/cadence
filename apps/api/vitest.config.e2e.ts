import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    setupFiles: ['./test/e2e-database-env.ts', './test/setup-mocks.ts'],
    globalSetup: ['./test/e2e-global-setup.ts'],
    include: ['**/*.e2e-spec.ts', 'test/**/*.spec.ts'],
    testTimeout: 60000,
    hookTimeout: 60000,
    env: {
      NODE_ENV: 'test',
      BETTER_AUTH_SECRET:
        'development-default-secret-min-32-characters-needed-now',
      BETTER_AUTH_URL: 'http://localhost:3000',
    },
  },
});
