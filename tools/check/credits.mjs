import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';

const vite = await createServer({ logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom' });
try {
  const { credits } = await vite.ssrLoadModule('/src/ui/credits.ts');
  const authors = new Set([...readFileSync('CREDITS.md', 'utf8').matchAll(/freesound\.org\/people\/([^/]+)\//g)].map(([, name]) => name));
  const named = new Set(credits().replace(/<[^>]+>/g, '\n').split(/, |\n/));
  assert.ok(authors.size > 0, 'CREDITS.md names the authors of the sounds');
  assert.deepEqual([...authors].filter((name) => !named.has(name)), [], 'every author in CREDITS.md is on the Credits page');
  console.log(`credits ok: ${authors.size} authors of sounds`);
} finally {
  await vite.close();
}
