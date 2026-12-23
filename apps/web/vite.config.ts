import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

// Values come from apps/web/.env locally (see .env.example) and from real environment
// variables in CI; an environment variable always wins over the file.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, import.meta.dirname, 'VITE_');

  if (!env.VITE_API_BASE_URL) {
    throw new Error(
      'VITE_API_BASE_URL is not set. Locally, run `npm run setup` ' +
        '(it creates apps/web/.env from .env.example).',
    );
  }

  return {
    base: env.VITE_BASE ?? '/',
    plugins: [react()],
  };
});
