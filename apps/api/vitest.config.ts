import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Local runs read TEST_DATABASE_URL from apps/api/.env; CI sets it as a real environment
// variable, which takes precedence over the file.
const envFile = fileURLToPath(new URL('.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

export default defineConfig({
  test: {
    environment: 'node',
    globalSetup: ['./test/global-setup.ts'],
    // Integration tests share one Postgres database, so files run one at a time.
    fileParallelism: false,
  },
});
