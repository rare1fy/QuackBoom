/// <reference types="vitest" />
// 嘎嘎乱炸 (WormShot): dev server (http://127.0.0.1:5249) + single-file web build (dist/index.html, everything inlined).
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { realpathSync, readFileSync } from 'node:fs';
import type { Plugin } from 'vite';

const ROOT = realpathSync.native(path.dirname(fileURLToPath(import.meta.url)));
const stamp = () => {
  const d = new Date(), z = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}`;
};
const PXUI = path.resolve(ROOT, 'src/vendor/pxui');

const voxBytes = (): Plugin => ({
  name: 'vox-bytes',
  enforce: 'pre',
  load(id) {
    const f = id.split('?')[0];
    if (!f.endsWith('.vox') && !f.endsWith('.bin')) return null;
    this.addWatchFile(f);
    return `export default ${JSON.stringify(readFileSync(f).toString('base64'))};`;
  },
});

export default defineConfig(({ command, mode }) => ({
  base: './',
  root: ROOT,
  cacheDir: path.resolve(ROOT, '.vite'),
  resolve: {
    alias: [{ find: /^pxui\//, replacement: PXUI + '/' }],
    dedupe: ['three'],
  },
  define: {
    __DEV__: JSON.stringify(command === 'serve' || mode === 'gm'),
    __BUILD__: JSON.stringify(stamp()),
  },
  optimizeDeps: { entries: ['index.html'] },
  server: {
    host: '127.0.0.1',
    port: 5249,
    strictPort: false,
    fs: { allow: [ROOT] },
    hmr: { overlay: false },
    watch: { ignored: ['**/docs/**', '**/out/**', '**/dist/**'] },
  },
  plugins: command === 'build' ? [voxBytes(), viteSingleFile()] : [voxBytes()],
  build: {
    outDir: mode === 'gm' ? 'dist-gm' : 'dist',
    emptyOutDir: true,
    target: 'es2020',
    assetsInlineLimit: 100_000_000,
    chunkSizeWarningLimit: 8000,
    reportCompressedSize: false,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    globals: true,
  },
}));
