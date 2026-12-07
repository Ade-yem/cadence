import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import babel from '@rolldown/plugin-babel';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv, type PluginOption } from 'vite';

const DEFAULT_API_ORIGIN = 'https://cadence-api-4gni.onrender.com';

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, fileURLToPath(new URL('.', import.meta.url)), '');
  const proxy = {
    '/api': {
      target: env.CADENCE_API_ORIGIN || DEFAULT_API_ORIGIN,
      changeOrigin: true,
      secure: true,
    },
  };
  return {
    devtools: {
      // Remove this `apply` property to enable devtools for build as well
      apply: 'serve',
    },
    plugins: [
      react() as unknown as PluginOption,
      tailwindcss() as unknown as PluginOption,
      babel({ presets: [reactCompilerPreset()] }) as unknown as PluginOption,
    ],
    server: { proxy },
    preview: { proxy },
  };
});
