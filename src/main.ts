// 嘎嘎乱炸（WormShot）启动入口：平台适配 → 3D 渲染管线 → WormShow 总导演装配 → 首帧稳态就绪标记。
import { initPlatform, G, VIBE } from './platform/index';
import { readFlags } from './debug/flags';
import { dh } from './debug/dh';
import { createGfx } from './present/engine/gfx';
import { initParticles } from './present/engine/particles';
import { initPrims } from './present/engine/prims';
import { FX } from './present/engine/clock';
import { PX, PXU, readPixelFlag, installPixelKeys, setPixel } from './present/look/pixel';
import { DEVICE, PERF, setQualityTier, type QualityTier } from './present/look/perf';
import { fontsReady } from './present/ui3d/bodyFont';
import { duckovModelsReady } from './present/worm/duckovModels';
import { WormShow } from './present/worm/show';
import './audio/audio';

try {
  if (localStorage.getItem('worm.vibe') === '0') VIBE.on = false;
} catch {
  /* 隐私模式下忽略存储读取异常 */
}

const platform = initPlatform();
const canvas = platform.createCanvas();
if (__DEV__) readPixelFlag(typeof location !== 'undefined' ? location.hash.slice(1) : '', k => platform.query(k));
const gfx = createGfx(platform, canvas, { preserve: __DEV__ && !!G.__PXUI_TEST?.preserve });
gfx.renderer.debug.checkShaderErrors = false;
if (__DEV__) installPixelKeys();
initParticles('soft');
initPrims();

let frames = 0;

if (__DEV__) {
  const flags = readFlags(k => platform.query(k));
  dh.add({
    info: () => ({ build: __BUILD__, dev: __DEV__, platform: platform.name, flags }),
    stats: () => ({
      calls: gfx.stats.calls,
      tris: gfx.stats.tris,
      ms: Math.round(gfx.stats.ms * 10) / 10,
      logic: Math.round(gfx.stats.logic * 100) / 100,
      render: Math.round(gfx.stats.render * 100) / 100,
      px: PX.on ? PX.size : 0,
      tier: PERF.tier,
      drs: Math.round(PERF.drsScale * 100) / 100,
    }),
    quality: (tier?: QualityTier) => (tier ? setQualityTier(tier) : PERF.tier),
    perfInfo: () => ({
      tier: PERF.tier,
      label: PERF.spec.label,
      drs: Math.round(PERF.drsScale * 100) / 100,
      device: DEVICE,
      spec: PERF.spec,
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
}

Promise.all([fontsReady, duckovModelsReady]).then(() => {
  // 正式包固定高清渲染，忽略历史测试开关。
  if (__DEV__) {
    const href = typeof location !== 'undefined' ? location.href : '';
    let saved: string | null = null;
    try {
      saved = localStorage.getItem('worm.px');
    } catch {
      /* 忽略隐私模式 */
    }
    if (!/[#&?](px|std)/.test(href)) {
      if (saved === '1' || saved === '2' || saved === '3') setPixel(true, +saved);
      else setPixel(false);
    }
  } else setPixel(false);

  try {
    const show = new WormShow(platform, __DEV__ ? () => `DrawCalls：${gfx.stats.calls}` : undefined);
    if (__DEV__) G.__worm = show;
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
        } else if (__DEV__ && textResetDone && !readyCalled && frames >= 3 && gfx.stats.calls > 0) {
          readyCalled = true;
          dh.ready();
        }
      },
    );
  } catch (e) {
    platform.log('[worm] ' + (((e as Error) && (e as Error).stack) || e));
    if (__DEV__) dh.fail(e);
  }
});
