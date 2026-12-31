import { offlineShell } from './tooling/offline-shell.ts';
import { defineConfig, loadEnv, type PluginOption, type UserConfig } from 'vite';
import type { ViteUserConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';
import { API_ORIGIN } from '@repo/ui/api/http';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Keep Vite's plugin types local and use Vitest's type for the test options.
type AppConfig = UserConfig & { test: NonNullable<ViteUserConfig['test']> };

export default defineConfig(({ mode }): AppConfig => {
  const env = loadEnv(mode, fileURLToPath(new URL('.', import.meta.url)), '');
  const target =
    env.CADENCE_API_ORIGIN || (mode === 'production' ? API_ORIGIN : 'http://localhost:3000');
  const proxy = {
    '/api': { target, changeOrigin: true, secure: target.startsWith('https://') },
  };
  return {
    plugins: [
      react() as unknown as PluginOption,
      tailwindcss() as unknown as PluginOption,
      offlineShell(),
    ],
    resolve: {
      dedupe: ['react', 'react-dom'],
    },
    server: { proxy },
    preview: { proxy },
    test: {
      // Playwright specs under e2e/ run with `pnpm test:e2e`, not Vitest.
      exclude: ['**/node_modules/**', '**/dist/**', 'e2e/**'],
      // Process these through Vite so they share the deduped React instance in tests.
      server: { deps: { inline: ['react-router', '@testing-library/react'] } },
    },
  };
});
