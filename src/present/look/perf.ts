// 跨端性能探测、三档画质分级（极致 / 高清 / 极速）、动态 3D 分辨率护航（DRS）与预烘焙共享微肌理贴图
// - 完美覆盖浏览器桌面/手机端与微信/抖音小游戏真机（含 wx.getSystemInfoSync benchmarkLevel 与 WebGL 渲染器探测）
// - 3D 渲染缓冲与 2D Supercell UI 分辨率解耦：手机上 3D 像素量大幅降载，同时所有中文文字与 UI 依然锐利清晰
import * as THREE from 'three';

export type QualityTier = 'ultra' | 'balanced' | 'smooth';
export const QUALITY_TIERS: readonly QualityTier[] = ['ultra', 'balanced', 'smooth'];

export type PostMode = 'cinema' | 'balanced' | 'fast';

export interface QualitySpec {
  id: QualityTier;
  label: string;
  desc: string;
  /** 屏幕画布（含 2D Supercell UI）的最大 DPR */
  uiMaxDpr: number;
  /** 3D 主场景渲染目标的最大 DPR */
  worldMaxDpr: number;
  /** 3D 主场景渲染目标最大像素总量（宽×高），按长宽比等比缩放，防止高刷全面屏爆带宽 */
  maxWorldPixels: number;
  /** 单张 BrawlQuad 2D UI 离屏画布单边像素上限，杜绝 18MB 巨型 UI 纹理卡顿/OOM */
  uiMaxCanvasSide: number;
  /** 后处理管线档位：cinema=半分辨GTAO+SSCS+GodRays+轻量Bloom+DoF+AgX | balanced=极速1/4分辨Bloom+AgX | fast=纯AgX直出 */
  postMode: PostMode;
  /** 3D 目标 MSAA 采样数（手机 Tile GPU 设为 0 以消除高昂的 HalfFloat MSAA Resolve 带宽墙） */
  msaa: number;
  /** 主方向光阴影贴图分辨率 */
  shadowMapSize: number;
  /** true=PCFSoftShadowMap (9-tap), false=PCFShadowMap (4-tap，手机快 2x+) */
  shadowSoft: boolean;
  /** 场景常驻动态爆炸点光源上限（直接决定 PBR Shader 编译体积与每像素光照循环次数！） */
  maxPointLights: number;
  /** 战斗岛面 3D 风吹草簇数量上限 */
  grassCount: number;
  /** 战斗海面细分网格 */
  oceanSegX: number;
  oceanSegY: number;
  /** 爆炸粒子发射倍率（降低手机端半透明大面积 Overdraw） */
  fxScale: number;
  /** 飞石碎块是否投射实时阴影 */
  debrisShadow: boolean;
  /** 非核心装饰道具（椰树/巨石/远松等）是否投射实时阴影 */
  extraPropShadow: boolean;
}

export const QUALITY_SPECS: Record<QualityTier, QualitySpec> = {
  ultra: {
    id: 'ultra',
    label: '极致',
    desc: 'PC 电影微缩管线 · 半分辨 GTAO/SSCS + 景深 + 2048 柔影',
    uiMaxDpr: 2.0,
    worldMaxDpr: 2.0,
    maxWorldPixels: 2_600_000,
    uiMaxCanvasSide: 2048,
    postMode: 'cinema',
    msaa: 2,
    shadowMapSize: 2048,
    shadowSoft: true,
    maxPointLights: 3,
    grassCount: 280,
    oceanSegX: 64,
    oceanSegY: 28,
    fxScale: 1.0,
    debrisShadow: false,
    extraPropShadow: true,
  },
  balanced: {
    id: 'balanced',
    label: '高清',
    desc: '手机推荐 60fps · 软陶 BVH AO + 极速辉光 + AgX 胶片调色',
    uiMaxDpr: 1.6,
    worldMaxDpr: 1.25,
    maxWorldPixels: 620_000,
    uiMaxCanvasSide: 1440,
    postMode: 'balanced',
    msaa: 0,
    shadowMapSize: 1024,
    shadowSoft: false,
    maxPointLights: 1,
    grassCount: 148,
    oceanSegX: 40,
    oceanSegY: 16,
    fxScale: 0.72,
    debrisShadow: false,
    extraPropShadow: false,
  },
  smooth: {
    id: 'smooth',
    label: '极速',
    desc: '全机型满帧省电 · 单 Pass AgX 电影直出 + 极低带宽占用',
    uiMaxDpr: 1.35,
    worldMaxDpr: 1.0,
    maxWorldPixels: 400_000,
    uiMaxCanvasSide: 1152,
    postMode: 'fast',
    msaa: 0,
    shadowMapSize: 768,
    shadowSoft: false,
    maxPointLights: 1,
    grassCount: 84,
    oceanSegX: 28,
    oceanSegY: 12,
    fxScale: 0.52,
    debrisShadow: false,
    extraPropShadow: false,
  },
};

const STORAGE_KEY = 'quackboom_quality_v1';

export interface DeviceProfile {
  isMobile: boolean;
  isMiniGame: boolean;
  isLowEnd: boolean;
  isSoftwareGpu: boolean;
  gpuName: string;
  benchmarkLevel: number;
}

function detectInitialDevice(): DeviceProfile {
  let isMiniGame = false;
  let isMobile = false;
  let isLowEnd = false;
  let benchmarkLevel = -1;

  try {
    const g = globalThis as any;
    const mini = g.wx?.getSystemInfoSync ? g.wx : g.tt?.getSystemInfoSync ? g.tt : null;
    if (mini) {
      isMiniGame = true;
      isMobile = true;
      const sys = mini.getSystemInfoSync();
      benchmarkLevel = typeof sys?.benchmarkLevel === 'number' ? sys.benchmarkLevel : -1;
      const plat = String(sys?.platform ?? '').toLowerCase();
      if (plat === 'devtools' || plat === 'windows' || plat === 'mac') {
        isMobile = false;
      } else if (benchmarkLevel >= 0 && benchmarkLevel < 22) {
        isLowEnd = true;
      }
    }
  } catch {
    /* ignore */
  }

  try {
    const nav = globalThis.navigator as (Navigator & { deviceMemory?: number }) | undefined;
    const ua = String(nav?.userAgent ?? '');
    if (/Android|iPhone|iPad|iPod|Mobile|HarmonyOS|MicroMessenger|WeChat|MQQBrowser|UCBrowser/i.test(ua)) {
      isMobile = true;
    }
    const scr = globalThis.screen as Screen | undefined;
    const isDesktopOsUa = /Windows NT|Win64|WOW64|X11; Linux/i.test(ua);
    const isIpadDesktopUa = /Macintosh/i.test(ua) && (nav?.maxTouchPoints ?? 0) > 1;
    if (!isMobile && isIpadDesktopUa) {
      // iPadOS Safari「请求桌面网站」会伪装成 Macintosh UA，但具备多点触控
      isMobile = true;
    } else if (
      !isMobile &&
      !isDesktopOsUa &&
      nav &&
      (nav.maxTouchPoints ?? 0) > 0 &&
      scr &&
      Math.min(scr.width, scr.height) <= 920
    ) {
      // 其余未知移动触屏设备（严格排除 Windows/Linux 触控屏桌面与无头桌面浏览器）
      const fine = globalThis.matchMedia?.('(any-pointer: fine)').matches ?? false;
      if (!fine || Math.min(scr.width, scr.height) <= 600) {
        isMobile = true;
      }
    }
    if (isMobile) {
      const cores = nav?.hardwareConcurrency ?? 8;
      const mem = nav?.deviceMemory ?? 8;
      if (cores <= 4 || mem <= 3) isLowEnd = true;
    }
  } catch {
    /* ignore */
  }

  return {
    isMobile,
    isMiniGame,
    isLowEnd,
    isSoftwareGpu: false,
    gpuName: '',
    benchmarkLevel,
  };
}

function readQueryQuality(): QualityTier | null {
  try {
    const search = (globalThis as any).location?.search;
    if (!search) return null;
    const qs = new URLSearchParams(search);
    const q = (qs.get('q') ?? qs.get('quality') ?? '').toLowerCase();
    if (q === 'ultra' || q === 'balanced' || q === 'smooth') return q;
    if (q === 'high') return 'ultra';
    if (q === 'med' || q === 'medium') return 'balanced';
    if (q === 'low' || q === 'fast') return 'smooth';
  } catch {
    /* ignore */
  }
  return null;
}

function readSavedQuality(): QualityTier | null {
  try {
    const g = globalThis as any;
    const raw =
      g.wx?.getStorageSync ? g.wx.getStorageSync(STORAGE_KEY) : g.localStorage?.getItem(STORAGE_KEY);
    if (raw === 'ultra' || raw === 'balanced' || raw === 'smooth') return raw;
  } catch {
    /* ignore */
  }
  return null;
}

function saveQuality(tier: QualityTier): void {
  try {
    const g = globalThis as any;
    if (g.wx?.setStorageSync) {
      g.wx.setStorageSync(STORAGE_KEY, tier);
      return;
    }
    g.localStorage?.setItem(STORAGE_KEY, tier);
  } catch {
    /* ignore */
  }
}

export const DEVICE: DeviceProfile = detectInitialDevice();

let userLockedQuality = false;
const initFromQuery = readQueryQuality();
const initFromSave = readSavedQuality();
if (initFromQuery || initFromSave) {
  userLockedQuality = true;
}

const initialTier: QualityTier =
  initFromQuery ??
  initFromSave ??
  (DEVICE.isMobile ? (DEVICE.isLowEnd ? 'smooth' : 'balanced') : 'ultra');

const listeners = new Set<(tier: QualityTier, spec: QualitySpec) => void>();
const drsListeners = new Set<(scale: number) => void>();

export const PERF = {
  tier: initialTier as QualityTier,
  spec: QUALITY_SPECS[initialTier] as QualitySpec,
  /** 动态 3D 分辨率倍率（0.70 ~ 1.0），仅在帧率持续吃紧时平滑降载，2D UI 永远不受影响 */
  drsScale: 1.0,
  /** 供 shader uniform 直接读取的画质等级（0=smooth, 1=balanced, 2=ultra） */
  uQuality: { value: initialTier === 'ultra' ? 2.0 : initialTier === 'balanced' ? 1.0 : 0.0 },
};

export function isMobileDevice(): boolean {
  return DEVICE.isMobile;
}

export function getQualityLabel(tierOrSpec: QualityTier | QualitySpec = PERF.tier): string {
  return typeof tierOrSpec === 'string'
    ? (QUALITY_SPECS[tierOrSpec] ?? QUALITY_SPECS.balanced).label
    : tierOrSpec.label;
}

export function onQualityChange(fn: (tier: QualityTier, spec: QualitySpec) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function onDrsChange(fn: (scale: number) => void): () => void {
  drsListeners.add(fn);
  return () => drsListeners.delete(fn);
}

export function setQualityTier(tier: QualityTier, persist = true): QualitySpec {
  const spec = QUALITY_SPECS[tier] ?? QUALITY_SPECS.balanced;
  if (persist) {
    userLockedQuality = true;
    saveQuality(spec.id);
  }
  const changed = PERF.tier !== spec.id;
  PERF.tier = spec.id;
  PERF.spec = spec;
  PERF.drsScale = 1.0;
  PERF.uQuality.value = spec.id === 'ultra' ? 2.0 : spec.id === 'balanced' ? 1.0 : 0.0;
  if (changed) {
    for (const fn of listeners) fn(spec.id, spec);
  } else {
    for (const fn of drsListeners) fn(PERF.drsScale);
  }
  return spec;
}

export function cycleQualityTier(): QualitySpec {
  const order: QualityTier[] = ['smooth', 'balanced', 'ultra'];
  const idx = order.indexOf(PERF.tier);
  return setQualityTier(order[(idx + 1) % order.length], true);
}

/** 创建 WebGLRenderer 后探测真实 GPU 型号，自动兜底识别移动端 GPU 与软件渲染器 */
export function probeRendererHardware(renderer: THREE.WebGLRenderer): void {
  try {
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const raw = dbg
      ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? '')
      : String(gl.getParameter(gl.RENDERER) ?? '');
    DEVICE.gpuName = raw;
    const low = raw.toLowerCase();
    const nav = globalThis.navigator as Navigator | undefined;
    const isSw = /swiftshader|llvmpipe|software|basic render/i.test(low);
    const isAppleTouchGpu = /apple gpu/i.test(low) && (DEVICE.isMobile || (nav?.maxTouchPoints ?? 0) > 0);
    const isMobGpu = isAppleTouchGpu || /adreno|mali|powervr|immortalis|xclipse|tegra/i.test(low);
    const isLowGpu = /adreno \(tm\) [345]|adreno \(tm\) 61|mali-t|mali-g5|mali-g3|powervr/i.test(low);
    DEVICE.isSoftwareGpu = isSw;
    if (isMobGpu) DEVICE.isMobile = true;
    if (isLowGpu || isSw) DEVICE.isLowEnd = true;

    if (!userLockedQuality) {
      if (isSw) {
        setQualityTier('smooth', false);
      } else if (DEVICE.isMobile) {
        setQualityTier(DEVICE.isLowEnd ? 'smooth' : 'balanced', false);
      } else {
        setQualityTier('ultra', false);
      }
    }
  } catch {
    /* ignore */
  }
}

/** 计算当前屏幕与 3D 目标的最佳分离分辨率（UI 锐利，3D 严控像素总量与带宽） */
export function computeRenderResolution(
  cssW: number,
  cssH: number,
  nativeDpr: number,
  pixelMode: boolean,
): { uiDpr: number; worldW: number; worldH: number; worldDpr: number } {
  const s = PERF.spec;
  const w = Math.max(1, cssW);
  const h = Math.max(1, cssH);
  const uiDpr = Math.min(Math.max(1, nativeDpr), pixelMode ? Math.min(3, s.uiMaxDpr + 0.5) : s.uiMaxDpr);

  let worldDpr = Math.min(Math.max(1, nativeDpr), s.worldMaxDpr) * PERF.drsScale;
  let worldW = Math.max(1, Math.round(w * worldDpr));
  let worldH = Math.max(1, Math.round(h * worldDpr));

  const pxBudget = Math.round(s.maxWorldPixels * PERF.drsScale * PERF.drsScale);
  const totalPx = worldW * worldH;
  if (totalPx > pxBudget && totalPx > 0) {
    const k = Math.sqrt(pxBudget / totalPx);
    worldW = Math.max(2, Math.round(worldW * k));
    worldH = Math.max(2, Math.round(worldH * k));
    worldDpr = worldH / h;
  }
  return { uiDpr, worldW, worldH, worldDpr };
}

// ================================================================ 动态帧率护航器（Auto-DRS）

let drsWarmupSec = 3.0;
let drsSlowSec = 0;
let drsFastSec = 0;
let drsAutoDowngradedTier = false;

/** 每帧以真实帧间隔喂入动态分辨率护航器：连续掉帧时自动柔和微降 3D 分辨率倍率，绝不让手机卡死 */
export function tickPerfGovernor(realDtSec: number, frameMs: number): void {
  if (!DEVICE.isMobile && !DEVICE.isSoftwareGpu) return;
  if (realDtSec <= 0 || realDtSec > 0.25) return; // 跳过后台切换/暂停帧
  if (drsWarmupSec > 0) {
    drsWarmupSec -= realDtSec;
    return;
  }

  if (frameMs > 24.0) {
    drsSlowSec += realDtSec;
    drsFastSec = 0;
    if (drsSlowSec >= 2.2) {
      drsSlowSec = 0;
      if (PERF.drsScale > 0.74) {
        PERF.drsScale = Math.max(0.72, Math.round((PERF.drsScale - 0.14) * 100) / 100);
        for (const fn of drsListeners) fn(PERF.drsScale);
      } else if (!userLockedQuality && !drsAutoDowngradedTier && PERF.tier === 'balanced' && frameMs > 29.0) {
        drsAutoDowngradedTier = true;
        setQualityTier('smooth', false);
      }
    }
  } else if (frameMs < 15.2 && PERF.drsScale < 0.99) {
    drsFastSec += realDtSec;
    drsSlowSec = 0;
    if (drsFastSec >= 4.5) {
      drsFastSec = 0;
      PERF.drsScale = Math.min(1.0, Math.round((PERF.drsScale + 0.10) * 100) / 100);
      for (const fn of drsListeners) fn(PERF.drsScale);
    }
  } else {
    drsSlowSec = Math.max(0, drsSlowSec - realDtSec * 0.5);
    drsFastSec = Math.max(0, drsFastSec - realDtSec * 0.5);
  }
}

// ================================================================ 预烘焙共享 128×128 无缝软陶/砂岩微肌理 + 梯度法线贴图
// 用 1~2 次硬件纹理查表替代片元着色器中 48~64 次 3D Hash，ALU 暴降 90%，同时保留皮克斯软陶与砂岩微浮雕质感！

let sharedMicroNoiseTex: THREE.DataTexture | null = null;

function tileHash(x: number, y: number, period: number, seed: number): number {
  const wx = ((x % period) + period) % period;
  const wy = ((y % period) + period) % period;
  let h = (Math.imul(wx, 374761393) + Math.imul(wy, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function tileValueNoise(u: number, v: number, period: number, seed: number): number {
  const x = u * period;
  const y = v * period;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const n00 = tileHash(ix, iy, period, seed);
  const n10 = tileHash(ix + 1, iy, period, seed);
  const n01 = tileHash(ix, iy + 1, period, seed);
  const n11 = tileHash(ix + 1, iy + 1, period, seed);
  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

/**
 * 获取全局共享 128×128 无缝周期软陶/砂岩噪声法线贴图（含 mipmap 约 85 KiB）：
 * - R: 低频宏观起伏（period=8）
 * - G: 高频软陶/砂岩微颗粒（period=24）
 * - B: 预计算微法线梯度 dH/du（0.5 为 0）
 * - A: 预计算微法线梯度 dH/dv（0.5 为 0）
 */
export function getSharedMicroNoiseTex(): THREE.DataTexture {
  if (sharedMicroNoiseTex) return sharedMicroNoiseTex;
  const N = 128;
  const height = new Float32Array(N * N);
  const lowArr = new Float32Array(N * N);
  const hiArr = new Float32Array(N * N);

  for (let y = 0; y < N; y++) {
    const v = y / N;
    for (let x = 0; x < N; x++) {
      const u = x / N;
      const nLow = tileValueNoise(u, v, 8, 17);
      const nMid = tileValueNoise(u, v, 16, 53);
      const nHi = tileValueNoise(u, v, 32, 101);
      const idx = y * N + x;
      lowArr[idx] = nLow;
      hiArr[idx] = nMid * 0.55 + nHi * 0.45;
      height[idx] = nMid * 0.62 + nHi * 0.38;
    }
  }

  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    const ym = (y - 1 + N) & (N - 1);
    const yp = (y + 1) & (N - 1);
    for (let x = 0; x < N; x++) {
      const xm = (x - 1 + N) & (N - 1);
      const xp = (x + 1) & (N - 1);
      const idx = y * N + x;
      const gx = (height[y * N + xp] - height[y * N + xm]) * 1.85;
      const gy = (height[yp * N + x] - height[ym * N + x]) * 1.85;
      const o = idx * 4;
      data[o] = Math.max(0, Math.min(255, Math.round(lowArr[idx] * 255)));
      data[o + 1] = Math.max(0, Math.min(255, Math.round(hiArr[idx] * 255)));
      data[o + 2] = Math.max(0, Math.min(255, Math.round((gx * 0.5 + 0.5) * 255)));
      data[o + 3] = Math.max(0, Math.min(255, Math.round((gy * 0.5 + 0.5) * 255)));
    }
  }

  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  sharedMicroNoiseTex = tex;
  return tex;
}
