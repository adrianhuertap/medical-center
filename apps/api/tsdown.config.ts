import { defineConfig } from 'tsdown';

// Production bundle: one ESM file, dist/server.js. The shared contract package is TypeScript
// source, so it is bundled in; npm dependencies stay external and load from node_modules.
// Migrations and the seed file are read at runtime from apps/api/drizzle and apps/api/seed
// (see package-root.ts).
export default defineConfig({
  entry: ['src/server.ts'],
  format: 'esm',
  platform: 'node',
  target: 'node22',
  outDir: 'dist',
  clean: true,
  sourcemap: true,
  // Keep the `.js` name (the package is "type": "module"); tsdown defaults to `.mjs` on Node.
  fixedExtension: false,
  deps: {
    alwaysBundle: [/^@mc\//],
    // @mc/shared resolves to a workspace folder, not node_modules. Fail the build if any npm
    // package ends up inside the bundle.
    onlyBundle: [],
  },
});
