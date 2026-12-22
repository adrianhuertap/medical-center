// Creates each app's .env from its committed .env.example when it does not exist yet.
// Never overwrites an existing .env, so local edits survive re-running `npm run setup`.
import { copyFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

for (const app of ['apps/api', 'apps/web']) {
  const example = path.join(root, app, '.env.example');
  const target = path.join(root, app, '.env');
  if (existsSync(example) && !existsSync(target)) {
    copyFileSync(example, target);
    console.log(`Created ${app}/.env from .env.example`);
  }
}
