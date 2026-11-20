// 轰虫战纪（暂名）启动入口：平台适配 → 3D 像素渲染管线 → WormShow 总导演装配 → 首帧稳态就绪标记。
import { initPlatform, G, VIBE } from './platform/index';
import { readFlags } from './debug/flags';
import { dh } from './debug/dh';
import { createGfx } from './present/engine/gfx';
import { initParticles } from './present/engine/particles';
import { initPrims } from './present/engine/prims';
import { FX } from './present/engine/clock';
import { PX, PXU, readPixelFlag, installPixelKeys, setPixel } from './present/look/pixel';
import { fontsReady } from './present/ui3d/bodyFont';
import { WormShow } from './present/worm/show';
import './audio/audio';

const TEST: { fixedTime?: number; preserve?: boolean } = G.__PXUI_TEST || {};
try {
  if (localStorage.getItem('worm.vibe') === '0') VIBE.on = false;
} catch {
  /* 隐私模式下忽略存储读取异常 */
}

const platform = initPlatform();
const flags = readFlags(k => platform.query(k));
const canvas = platform.createCanvas();
readPixelFlag(typeof location !== 'undefined' ? location.hash.slice(1) : '', k => platform.query(k));
const gfx = createGfx(platform, canvas, { preserve: !!TEST.preserve });
gfx.renderer.debug.checkShaderErrors = false;
installPixelKeys();
initParticles('soft');
initPrims();

let frames = 0;

dh.add({
  info: () => ({ build: __BUILD__, dev: __DEV__, platform: platform.name, flags }),
  stats: () => ({
    calls: gfx.stats.calls,
    tris: gfx.stats.tris,
    ms: Math.round(gfx.stats.ms * 10) / 10,
    logic: Math.round(gfx.stats.logic * 100) / 100,
    render: Math.round(gfx.stats.render * 100) / 100,
    px: PX.on ? PX.size : 0,
  }),
  gfx: () => gfx,
  px: (on = true, size?: number) => setPixel(on, size),
  pxLook: PX,
  pxU: PXU,
  frames: () => frames,
  speed: (s: number) => {
    FX.speed = s;
    return FX.speed;
  },
});
dh.install();

fontsReady.then(() => {
  // 默认启用 2x 艺术像素缓冲（3D UI 层与 16 号长坂点宋像素字仍以屏幕原生满分辨率绘制；可通过 #px1 / #px3 或 P / [ ] 切换）
  {
    const href = typeof location !== 'undefined' ? location.href : '';
    let saved: string | null = null;
    try {
      saved = localStorage.getItem('worm.px');
    } catch {
      /* 忽略隐私模式 */
    }
    if (!/[#&?]px/.test(href)) {
      if (saved === 'off') setPixel(false);
      else setPixel(true, saved && /^[123]$/.test(saved) ? +saved : 2);
    }
  }

  try {
    const show = new WormShow(platform, () => `DrawCalls：${gfx.stats.calls}`);
    G.__worm = show;
    let textResetDone = false;
    let readyCalled = false;
    gfx.start(
      () => {},
      () => {
        show.L.renderText(gfx.renderer);
        frames++;
        if (!textResetDone && frames >= 2 && gfx.stats.calls > 0) {
          textResetDone = true;
          show.onFirstFrameReady();
        } else if (textResetDone && !readyCalled && frames >= 3 && gfx.stats.calls > 0) {
          readyCalled = true;
          dh.ready();
        }
      },
    );
  } catch (e) {
    platform.log('[worm] ' + (((e as Error) && (e as Error).stack) || e));
    dh.fail(e);
  }
});
