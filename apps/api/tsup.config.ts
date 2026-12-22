import { defineConfig } from 'tsup';

// Production bundle: one ESM file. The shared contract package is TypeScript source, so it is
// bundled in; npm dependencies stay external. Migrations and the seed file are read at runtime
// from apps/api/drizzle and apps/api/seed (see package-root.ts).
export default defineConfig({
  entry: ['src/server.ts'],
  format: ['esm'],
  platform: 'node',
  target: 'node22',
  outDir: 'dist',
  clean: true,
  sourcemap: true,
  noExternal: [/^@mc\//],
});
