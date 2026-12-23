import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

let cached: string | undefined;

/**
 * The API package directory (the one holding package.json, drizzle/ and seed/). Found by
 * walking up from this module, so it resolves the same from src/ (tsx) and dist/ (bundle).
 */
export function packageRoot(): string {
  if (cached) return cached;
  let directory = path.dirname(fileURLToPath(import.meta.url));
  while (!existsSync(path.join(directory, 'package.json'))) {
    const parent = path.dirname(directory);
    if (parent === directory) throw new Error('Could not locate the API package root');
    directory = parent;
  }
  cached = directory;
  return directory;
}
