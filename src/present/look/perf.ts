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
  /** 屏幕与离屏 UI 画布共享的分辨率预算 */
  uiMaxDpr: number;
  maxUiPixels: number;
  uiMaxCanvasSide: number;
  /** 3D 主场景渲染目标的最大 DPR */
  worldMaxDpr: number;
  /** 3D 主场景渲染目标最大像素总量（宽×高），按长宽比等比缩放，防止高刷全面屏爆带宽 */
  maxWorldPixels: number;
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
    uiMaxDpr: 3,
    maxUiPixels: 3_300_000,
    uiMaxCanvasSide: 3072,
    worldMaxDpr: 3,
    maxWorldPixels: 2_600_000,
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
    uiMaxDpr: 3,
    maxUiPixels: 3_300_000,
    uiMaxCanvasSide: 3072,
    worldMaxDpr: 2,
    maxWorldPixels: 1_500_000,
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
    uiMaxDpr: 2,
    maxUiPixels: 2_100_000,
    uiMaxCanvasSide: 2304,
    worldMaxDpr: 1.35,
    maxWorldPixels: 700_000,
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
const initFromQuery = __DEV__ ? readQueryQuality() : null;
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
  /** 动态 3D 分辨率倍率（0.8 ~ 1.0），2D UI 保持原有分辨率 */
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
  drsWarmupSec = 3;
  drsSlowSec = drsFastSec = 0;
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
  // 桌面极致档为 1440p 屏保留原生分辨率。大屏最低 1 倍，避免浏览器再次拉伸画布。
  const desktop = !DEVICE.isMobile && !DEVICE.isSoftwareGpu;
  const uiBudget = desktop && s.id === 'ultra' ? 4_194_304 : s.maxUiPixels;
  const uiDpr = Math.max(desktop ? 1 : 0, Math.min(
    Math.max(1, nativeDpr),
    pixelMode ? Math.min(3, s.uiMaxDpr + 0.5) : s.uiMaxDpr,
    s.uiMaxCanvasSide / Math.max(w, h),
    Math.sqrt(uiBudget / (w * h)),
  ));

  // 先限制总像素，再动态调节 3D 目标，避免改变界面或超出显示画布尺寸。
  const worldDpr = Math.min(uiDpr, s.worldMaxDpr, Math.sqrt(s.maxWorldPixels / (w * h))) * PERF.drsScale;
  const worldW = Math.max(1, Math.floor(w * worldDpr));
  const worldH = Math.max(1, Math.floor(h * worldDpr));
  return { uiDpr, worldW, worldH, worldDpr };
}

// ================================================================ 动态帧率护航器（Auto-DRS）

let drsWarmupSec = 3.0;
let drsSlowSec = 0;
let drsFastSec = 0;

/** 只调整自动档的 3D 目标。锁 30Hz 时约 33.3ms 一帧，不能据此判定设备过载。 */
export function tickPerfGovernor(realDtSec: number, frameMs: number): void {
  if (userLockedQuality || (!DEVICE.isMobile && !DEVICE.isSoftwareGpu)) return;
  if (realDtSec <= 0 || realDtSec > 0.25) {
    drsSlowSec = drsFastSec = 0;
    return;
  }
  if (drsWarmupSec > 0) {
    drsWarmupSec -= realDtSec;
    return;
  }

  // frameMs 已经过帧循环平滑。连续掉帧才降，持续稳定后逐级恢复，无需切换画质档。
  drsSlowSec = frameMs > 38 && PERF.drsScale > 0.8 ? drsSlowSec + realDtSec : 0;
  drsFastSec = frameMs < 35 && PERF.drsScale < 1 ? drsFastSec + realDtSec : 0;
  if (drsSlowSec < 3 && drsFastSec < 5) return;
  PERF.drsScale = (Math.round(PERF.drsScale * 10) + (drsSlowSec >= 3 ? -1 : 1)) / 10;
  drsSlowSec = drsFastSec = 0;
  for (const fn of drsListeners) fn(PERF.drsScale);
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
