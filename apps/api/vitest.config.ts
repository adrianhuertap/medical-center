import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // Integration tests share one Postgres database, so files run one at a time.
    fileParallelism: false,
  },
});
