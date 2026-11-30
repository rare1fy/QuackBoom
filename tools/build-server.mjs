// QuackBoom Authoritative Server Builder (`dist-server/index.mjs`)
import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const outDir = path.join(rootDir, 'dist-server');

fs.mkdirSync(outDir, { recursive: true });

await esbuild.build({
  entryPoints: [path.join(rootDir, 'server/index.ts')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: ['node20'],
  external: ['ws'],
  outfile: path.join(outDir, 'index.mjs'),
});

const stat = fs.statSync(path.join(outDir, 'index.mjs'));
console.log(`[build-server] Built dist-server/index.mjs (${(stat.size / 1024).toFixed(1)} KB)`);
