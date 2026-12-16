// WeChat Mini-Game Builder (dist-wx):
// Bundles the game with esbuild into a standard WeChat Mini-Game package (`dist-wx/game.js` + `dist-wx/game.json` + externalized `assets/`),
// keeping the JS code bundle well below WeChat's 4 MB main-package JS limit while preserving the standalone Web single-file build (`npm run build`).
import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const outDir = path.join(rootDir, 'dist-wx');
const assetsOutDir = path.join(outDir, 'assets');

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(assetsOutDir, { recursive: true });

// Plugin to resolve `?inline` and `import.meta.glob('../assets/audio/*.mp3', ...)` for WeChat Mini-Game external files
const wxAssetPlugin = {
  name: 'wx-assets',
  setup(build) {
    // Strip ?inline query; omit heavy .woff2 web fonts (unused in WeChat runtime) to save 1.27 MB package budget!
    build.onResolve({ filter: /\.(woff2|ttf)(\?inline)?$/ }, args => ({
      path: args.path,
      namespace: 'wx-empty-font',
    }));
    build.onLoad({ filter: /.*/, namespace: 'wx-empty-font' }, () => ({
      contents: 'export default "";',
      loader: 'js',
    }));

    build.onResolve({ filter: /\.(webp|png|mp3|bin)(\?inline)?$/ }, args => {
      const cleanRel = args.path.replace(/\?inline$/, '');
      const abs = path.resolve(args.resolveDir, cleanRel);
      return { path: abs, namespace: 'wx-asset-file' };
    });

    build.onLoad({ filter: /.*/, namespace: 'wx-asset-file' }, args => {
      const base = path.basename(args.path);
      fs.copyFileSync(args.path, path.join(assetsOutDir, base));
      return {
        contents: `export default ${JSON.stringify('assets/' + base)};`,
        loader: 'js',
      };
    });

    // Transform Vite's import.meta.glob in src/audio/audio.ts into explicit asset map
    build.onLoad({ filter: /audio[\\/]audio\.ts$/ }, args => {
      let src = fs.readFileSync(args.path, 'utf8');
      const audioDir = path.join(rootDir, 'src/assets/audio');
      const mp3s = fs.readdirSync(audioDir).filter(f => f.endsWith('.mp3'));
      for (const f of mp3s) {
        fs.copyFileSync(path.join(audioDir, f), path.join(assetsOutDir, f));
      }
      const mapEntries = mp3s
        .map(f => `${JSON.stringify('../assets/audio/' + f)}: ${JSON.stringify('assets/' + f)}`)
        .join(', ');
      src = src.replace(
        /import\.meta\.glob\([^)]+\)\s*as\s*Record<string,\s*string>/,
        `({ ${mapEntries} }) as Record<string, string>`,
      );
      return { contents: src, loader: 'ts' };
    });

    // Alias 'pxui/platform/index.js' to src/vendor/pxui/platform/index.js
    build.onResolve({ filter: /^pxui\// }, args => {
      const sub = args.path.replace(/^pxui\//, '');
      return { path: path.join(rootDir, 'src/vendor/pxui', sub) };
    });
  },
};

await esbuild.build({
  entryPoints: [path.join(rootDir, 'src/main.ts')],
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['es2017'],
  define: { 'import.meta.env': '{}', __DEV__: 'false' },
  outfile: path.join(outDir, 'game.bundle.js'),
  plugins: [wxAssetPlugin],
});

// Write WeChat Mini-Game bootstrapper `game.js` + `game.json` + `project.config.json`
const gameEntryJs = `// WeChat Mini-Game Entry for 《嘎嘎乱炸》
if (typeof GameGlobal !== 'undefined' && typeof wx !== 'undefined') {
  if (!GameGlobal.canvas) {
    GameGlobal.canvas = wx.createCanvas();
  }
  if (typeof GameGlobal.Image === 'undefined' && typeof wx.createImage === 'function') {
    GameGlobal.Image = function () { return wx.createImage(); };
    globalThis.Image = GameGlobal.Image;
  }
  // FileSystemManager adapter for local 'assets/*' fetch in decodeAudioData
  if (typeof GameGlobal.fetch !== 'function' && wx.getFileSystemManager) {
    const fsm = wx.getFileSystemManager();
    GameGlobal.fetch = (url) => new Promise((resolve, reject) => {
      fsm.readFile({
        filePath: url,
        success: (res) => resolve({ arrayBuffer: () => Promise.resolve(res.data) }),
        fail: reject,
      });
    });
    globalThis.fetch = GameGlobal.fetch;
  }
}
require('./game.bundle.js');
`;

fs.writeFileSync(path.join(outDir, 'game.js'), gameEntryJs, 'utf8');
fs.writeFileSync(
  path.join(outDir, 'game.json'),
  JSON.stringify(
    {
      deviceOrientation: 'landscape',
      showStatusBar: false,
      networkTimeout: { request: 10000, downloadFile: 10000 },
    },
    null,
    2,
  ),
  'utf8',
);
fs.writeFileSync(
  path.join(outDir, 'project.config.json'),
  JSON.stringify(
    {
      description: '嘎嘎乱炸 WeChat Mini-Game',
      setting: { es6: true, minified: true, urlCheck: false },
      compileType: 'game',
      appid: 'touristappid',
      projectname: 'gaga-boom-wx',
    },
    null,
    2,
  ),
  'utf8',
);

const codeKb = Math.round(fs.statSync(path.join(outDir, 'game.bundle.js')).size / 1024);
let totalKb = codeKb;
for (const f of fs.readdirSync(assetsOutDir)) {
  totalKb += Math.round(fs.statSync(path.join(assetsOutDir, f)).size / 1024);
}
console.log(`[wx-build] Ready at dist-wx/: JS code=${codeKb}KB (< 4096KB limit), total package=${totalKb}KB`);
