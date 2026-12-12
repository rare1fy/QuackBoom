// Renderer + frame loop: real dt (capped) → game clock (hitstop / slowmo / speed) → updaters → dice → particles / prims →
// camera rig (base + offset + trauma shake) → 3D render → UI render (pxui shares the WebGL context).
import * as THREE from 'three';
import { scene, camera, view, runUpdaters, runLateUpdaters, runRealUpdaters, V3, GL, padLights } from './world';
import { tick, FX, clock, PAUSE } from './clock';
import { updateParticles } from './particles';
import { updatePrims } from './prims';
import type { Platform } from '../../platform/index';
import { Post } from '../look/post';
import { PX, onPixelChange } from '../look/pixel';
import {
  PERF,
  computeRenderResolution,
  onDrsChange,
  onQualityChange,
  probeRendererHardware,
  tickPerfGovernor,
} from '../look/perf';

/** The camera rig: directors write base / look / fov / roll / shift; the loop adds shake and renders. */
export const CAM = { base: V3(0, 12, 12), look: V3(0, 0, 0), fov: 30, off: V3(), shift: 0, shakeAmt: 0.22,
  /** 11-18 打击感: a push of the whole view (position and aim together, m) and a push-in (share of the distance to the aim) — set every
   *  frame by the game's springs, applied after the director's blend so they are not smoothed away */
  kick: V3(), zoom: 0 };

export interface Gfx {
  renderer: THREE.WebGLRenderer;
  post: Post;
  start(onFrame: (dt: number, rdt: number) => void, afterRender: () => void): void;
  stats: { calls: number; tris: number; ms: number; logic: number; render: number };
}

export function createGfx(platform: Platform, canvas: any, o: { preserve?: boolean; fixedDt?: number | null } = {}): Gfx {
  // 主画面统一走 Post 离屏管线最终 Blit 到屏幕，关闭 default framebuffer 的硬件 MSAA 可在手机端立省一块全屏显存与 Resolve 带宽！
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    alpha: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: !!o.preserve,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  probeRendererHardware(renderer);

  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PERF.spec.shadowSoft ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  renderer.info.autoReset = false;
  GL.renderer = renderer;
  const post = new Post(renderer);

  const fit = () => {
    const s = platform.canvasSize();
    const res = computeRenderResolution(s.w, s.h, platform.dpr(), PX.on);
    const resized = view.w !== s.w || view.h !== s.h;
    view.w = s.w;
    view.h = s.h;
    view.dpr = res.uiDpr;
    if (canvas.style) canvas.style.imageRendering = PX.on ? 'pixelated' : 'auto';
    // 动态分辨率只调整场景缓冲，避免每次波动都重置整个屏幕画布。
    if (resized || renderer.getPixelRatio() !== res.uiDpr ||
        canvas.width !== Math.floor(s.w * res.uiDpr) || canvas.height !== Math.floor(s.h * res.uiDpr)) {
      renderer.setDrawingBufferSize(s.w, s.h, res.uiDpr);
    }
    post.setSize(s.w, s.h, res.uiDpr, res.worldW, res.worldH);
  };
  fit();
  platform.onResize(fit);

  onQualityChange((_tier, spec) => {
    const wantType = spec.shadowSoft ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    if (renderer.shadowMap.type !== wantType) {
      renderer.shadowMap.type = wantType;
      renderer.shadowMap.needsUpdate = true;
    }
    post.setQuality(spec.postMode, spec.msaa);
    fit();
  });
  onDrsChange(() => fit());

  // the pixel look (look/pixel.ts): the post pipeline swaps to the low-res art buffer; the canvas and the HUD keep full resolution
  const px = () => {
    fit();
    post.setPixel(PX.on ? PX.size : 0);
  };
  px();
  onPixelChange(px);

  /** ms: the real frame interval; logic / render: CPU time spent in the game update and in issuing the render (smoothed) */
  const stats = { calls: 0, tris: 0, ms: 16, logic: 0, render: 0 };
  const shk = V3(), lk = V3();
  let last = platform.now();
  return {
    renderer, stats, post,
    start(onFrame, afterRender) {
      const frame = () => {
        platform.raf(frame);
        const now = platform.now();
        const rawDeltaMs = Math.max(0, now - last);
        const real = Math.min(0.05, rawDeltaMs / 1000);
        if (rawDeltaMs > 0 && rawDeltaMs < 250) {
          stats.ms += (rawDeltaMs - stats.ms) * 0.08;
        }
        last = now;
        tickPerfGovernor(rawDeltaMs / 1000, stats.ms);

        const rdt0 = o.fixedDt != null ? o.fixedDt : real, rdt = PAUSE.on ? 0 : rdt0;   // paused: the world gets a zero step
        const t0 = platform.now(), dt = tick(rdt);
        runRealUpdaters(rdt0);
        runUpdaters(dt, rdt);
        onFrame(dt, rdt);
        runLateUpdaters(dt, rdt);
        updateParticles(dt); updatePrims(dt);
        // (11-18: the rumble runs on real time — on game time it stood still through every hit-stop, a frozen offset instead of a shake)
        const s = FX.trauma * FX.trauma * CAM.shakeAmt, T = clock.rtime;
        const wx = FX.shakeFreqX * 2.1, wy = FX.shakeFreqY * 2.4;
        shk.set(Math.sin(T * wx) * s, Math.sin(T * wy + 0.4) * s, Math.sin(T * (wx * 0.82) + 1.1) * s * 0.45);
        camera.fov = CAM.fov; camera.aspect = view.w / Math.max(1, view.h);
        camera.position.copy(CAM.base).sub(CAM.look).multiplyScalar(1 - CAM.zoom).add(CAM.look).add(CAM.off).add(CAM.kick).add(shk);
        camera.lookAt(lk.copy(CAM.look).add(CAM.kick));
        if (CAM.shift) camera.setViewOffset(view.w, view.h, 0, CAM.shift, view.w, view.h); else camera.clearViewOffset();
        camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
        const t1 = platform.now();
        renderer.info.reset(); padLights();
        post.render(scene, camera, clock.rtime);
        // 文字和 HUD 在回调中绘制，统计完整帧需要包含这部分提交。
        afterRender();
        const t2 = platform.now(); stats.logic += ((t1 - t0) - stats.logic) * 0.08; stats.render += ((t2 - t1) - stats.render) * 0.08;
        stats.calls = renderer.info.render.calls; stats.tris = renderer.info.render.triangles;
      };
      platform.raf(frame);
    },
  };
}
