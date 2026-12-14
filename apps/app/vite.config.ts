/// <reference types="vitest/config" />
import { offlineShell } from './tooling/offline-shell.ts';
import { defineConfig, loadEnv } from 'vite';
import { fileURLToPath } from 'node:url';
import { API_ORIGIN } from './src/features/api/http.ts';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, fileURLToPath(new URL('.', import.meta.url)), '');
  const target =
    env.CADENCE_API_ORIGIN || (mode === 'production' ? API_ORIGIN : 'http://localhost:3000');
  const proxy = {
    '/api': { target, changeOrigin: true, secure: target.startsWith('https://') },
  };
  return {
    plugins: [react(), tailwindcss(), offlineShell()],
    resolve: {
      dedupe: ['react', 'react-dom'],
    },
    server: { proxy },
    preview: { proxy },
    test: {
      // Process these through Vite so they share the deduped React instance in tests.
      server: { deps: { inline: ['react-router', '@testing-library/react'] } },
    },
  };
});
