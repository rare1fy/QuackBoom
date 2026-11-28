// 《嘎嘎乱炸》A1 荒野乱斗（Brawl Stars）像素级对位渲染核心、四切面斜角倒棱框体、立体紧字距游戏字效与 9 锚点屏幕适配引擎
// 1. 原生以效果图设计分辨率 DESIGN_W=1536 × DESIGN_H=1024 为 1:1 基准坐标系（在 1536×1024 下 0 像素偏差严丝合缝叠图）
// 2. 在 16:9 / 20:9 / 4:3 等任意分辨率下通过 9 锚点（ax, ay）等比贴边映射，四角紧凑不变形
// 3. 完整兼容浏览器与微信/抖音小游戏（makeCanvas + platform.loadImage + WebGL 正交原生 DPR 图层，零 DOM、零 ACES 压暗）
import * as THREE from 'three';
import iconsAtlasUrl from '../../assets/ui/brawl_icons.webp?inline';
import bannersAtlasUrl from '../../assets/ui/brawl_banners.webp?inline';
import portraitsAtlasUrl from '../../assets/ui/brawl_portraits.webp?inline';
import fxAtlasUrl from '../../assets/ui/brawl_fx.webp?inline';
import backdropsAtlasUrl from '../../assets/ui/brawl_backdrops.webp?inline';
import { HERO_IDS, HERO_SPECS, type HeroId } from '../../core/worm/campaign';
import type { WeaponId } from '../../core/worm/data';
import { makeCanvas, type Platform } from '../../platform/index';
import { GL } from '../engine/world';
import { BODY_FONT } from '../ui3d/bodyFont';
import type { UiLayer } from '../ui3d/layer';
import {
  BRAWL_BACKDROPS,
  BRAWL_BANNERS,
  BRAWL_FX,
  BRAWL_ICONS,
  BRAWL_PORTRAITS,
  type BrawlBackdropId,
  type BrawlBannerId,
  type BrawlFxId,
  type BrawlIconId,
} from './brawlAtlasData';
import { buildWormRig } from './wormBody';

export type { BrawlBackdropId, BrawlBannerId, BrawlFxId, BrawlIconId };

export const DESIGN_W = 1536;
export const DESIGN_H = 1024;

export interface UiViewport {
  w: number;
  h: number;
  /** DESIGN_W × DESIGN_H 到当前屏幕的等比缩放系数（1536×1024 时严格等于 1.0） */
  u: number;
  /** 宽屏（如 16:9 / 20:9）多出的水平余量像素 */
  extraW: number;
  /** 高屏（如 4:3）多出的垂直余量像素 */
  extraH: number;
}

export function makeUiViewport(w: number, h: number): UiViewport {
  const sw = Math.max(320, w);
  const sh = Math.max(240, h);
  const u = Math.min(sw / DESIGN_W, sh / DESIGN_H);
  return {
    w: sw,
    h: sh,
    u,
    extraW: sw - DESIGN_W * u,
    extraH: sh - DESIGN_H * u,
  };
}

/** 将 1536×1024 设计稿坐标 (dx, dy, dw, dh) 按锚点 (ax, ay ∈ [0..1]) 映射为当前屏幕像素矩形 */
export function mapDesignRect(
  vp: UiViewport,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  ax = 0.5,
  ay = 0.5,
): { x: number; y: number; w: number; h: number; cx: number; cy: number } {
  const w = dw * vp.u;
  const h = dh * vp.u;
  const x = dx * vp.u + vp.extraW * ax;
  const y = dy * vp.u + vp.extraH * ay;
  return { x, y, w, h, cx: x + w * 0.5, cy: y + h * 0.5 };
}

export const WEAPON_ICON_MAP: Record<WeaponId, BrawlIconId> = {
  bazooka: 'w_bazooka',
  grenade: 'w_grenade',
  banana: 'w_banana',
  shotgun: 'w_shotgun',
  jetpack: 'w_jetpack',
  dynamite: 'w_dynamite',
  bat: 'w_bat',
  airstrike: 'w_airstrike',
};

// Supercell 荒野乱斗标志性高饱和街机色板（直接取样自 A1 / B1-B5 原画色值）
export const BS_INK = '#080c18';
export const BS_NAVY_TOP = '#1f2f5c';
export const BS_NAVY_BOT = '#101836';
export const BS_NAVY_LIP = '#070b1c';

export const BS_BLUE_TOP = '#2b7cff';
export const BS_BLUE_BOT = '#1347cf';
export const BS_BLUE_LIP = '#09267d';

export const BS_SKY_TOP = '#3ad0ff';
export const BS_SKY_BOT = '#0e85eb';
export const BS_SKY_LIP = '#064a96';

export const BS_PURPLE_TOP = '#9847ff';
export const BS_PURPLE_BOT = '#6116db';
export const BS_PURPLE_LIP = '#38088c';

export const BS_YELLOW_TOP = '#ffe938';
export const BS_YELLOW_BOT = '#ffa805';
export const BS_YELLOW_LIP = '#bd6000';

export const BS_GREEN_TOP = '#5bf556';
export const BS_GREEN_BOT = '#19bf2e';
export const BS_GREEN_LIP = '#0b6e18';

export const BS_RED_TOP = '#ff5447';
export const BS_RED_BOT = '#d91e24';
export const BS_RED_LIP = '#820b12';

export const BS_ORANGE_TOP = '#ff9c2b';
export const BS_ORANGE_BOT = '#de5609';
export const BS_ORANGE_LIP = '#872d03';

let iconsImg: CanvasImageSource | null = null;
let bannersImg: CanvasImageSource | null = null;
let portraitsImg: CanvasImageSource | null = null;
let fxImg: CanvasImageSource | null = null;
let backdropsImg: CanvasImageSource | null = null;
const backdropTexCache = new Map<BrawlBackdropId, THREE.CanvasTexture>();

let assetsStarted = false;
let assetVer = 1;
const heroPortraitFallbackCache = new Map<HeroId, any>();

export function getBrawlAssetVer(): number {
  return assetVer;
}

function loadImgFallback(url: string): Promise<any> {
  return new Promise((resolve, reject) => {
    if (typeof Image !== 'undefined') {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = e => reject(e);
      im.src = url;
      return;
    }
    reject(new Error('No Image constructor'));
  });
}

export function initBrawlUiAssets(platform?: Platform): void {
  if (assetsStarted) return;
  assetsStarted = true;
  const loader = platform?.loadImage ? (u: string) => platform.loadImage(u) : loadImgFallback;
  loader(iconsAtlasUrl)
    .then(im => {
      iconsImg = im as CanvasImageSource;
      assetVer++;
    })
    .catch(() => {});
  loader(bannersAtlasUrl)
    .then(im => {
      bannersImg = im as CanvasImageSource;
      assetVer++;
    })
    .catch(() => {});
  loader(portraitsAtlasUrl)
    .then(im => {
      portraitsImg = im as CanvasImageSource;
      assetVer++;
    })
    .catch(() => {});
  loader(fxAtlasUrl)
    .then(im => {
      fxImg = im as CanvasImageSource;
      assetVer++;
    })
    .catch(() => {});
  loader(backdropsAtlasUrl)
    .then(im => {
      backdropsImg = im as CanvasImageSource;
      backdropTexCache.clear();
      assetVer++;
    })
    .catch(() => {});
}

/** 获取 B1 暗蓝机库或 B4 皇家蓝金芒背景的 Three.js 纹理（供 PlazaStage 3D 舞台背景板使用） */
export function getBrawlBackdropTexture(id: BrawlBackdropId): THREE.CanvasTexture | null {
  if (!backdropsImg) return null;
  const hit = backdropTexCache.get(id);
  if (hit) return hit;
  const [sx, sy, sw, sh] = BRAWL_BACKDROPS[id];
  const c = makeCanvas(sw, sh);
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  g.drawImage(backdropsImg, sx, sy, sw, sh, 0, 0, sw, sh);
  const tex = new THREE.CanvasTexture(c as HTMLCanvasElement);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  backdropTexCache.set(id, tex);
  return tex;
}

export function drawBrawlBackdrop(
  ctx: CanvasRenderingContext2D,
  id: BrawlBackdropId,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  if (!backdropsImg) return;
  const [sx, sy, sw, sh] = BRAWL_BACKDROPS[id];
  ctx.drawImage(backdropsImg, sx, sy, sw, sh, x, y, w, h);
}

/** 获取英雄高精半身肖像（优先采用 Codex 240×240 高清描边体素肖像图集；解码前首帧以离屏 3D 烘焙兜底） */
export function getHeroPortrait(heroId: HeroId): CanvasImageSource | null {
  if (portraitsImg) {
    const cached = heroPortraitFallbackCache.get(heroId);
    if (cached && (cached as any).__fromAtlas) return cached;
    const [sx, sy, sw, sh] = BRAWL_PORTRAITS[heroId];
    const c = makeCanvas(sw, sh);
    const g = c.getContext('2d') as CanvasRenderingContext2D;
    g.drawImage(portraitsImg, sx, sy, sw, sh, 0, 0, sw, sh);
    (c as any).__fromAtlas = true;
    heroPortraitFallbackCache.set(heroId, c);
    return c;
  }

  const hit = heroPortraitFallbackCache.get(heroId);
  if (hit) return hit;
  const r = GL.renderer;
  if (!r) return null;

  const S = 176;
  const rt = new THREE.WebGLRenderTarget(S, S, {
    format: THREE.RGBAFormat,
    type: THREE.UnsignedByteType,
    depthBuffer: true,
    samples: 0,
  });
  rt.texture.colorSpace = THREE.SRGBColorSpace;

  const tmpScene = new THREE.Scene();
  const hemi = new THREE.HemisphereLight(0xeef6ff, 0x3b4866, 1.85);
  const key = new THREE.DirectionalLight(0xfff4d8, 2.75);
  key.position.set(2.4, 3.6, 3.8);
  const rim = new THREE.DirectionalLight(0x6ad8ff, 1.35);
  rim.position.set(-2.8, 1.8, -1.6);
  tmpScene.add(hemi, key, rim);

  const sp = HERO_SPECS[heroId];
  const rig = buildWormRig(sp.bird === 'goose' ? 1 : 0, sp.hat, {
    ui: false,
    bird: sp.bird,
    slot: sp.slot,
    weapon: sp.favWeapon,
  });
  rig.turnGroup.add(rig.aimPivot);
  rig.aimPivot.position.set(-0.26, 0.25, 0.15);
  rig.aimPivot.rotation.set(0, -1.08, 0.22);
  rig.aimPivot.scale.setScalar(0.72);
  rig.turnGroup.rotation.y = 0.48;
  tmpScene.add(rig.root);

  const isGoose = sp.bird === 'goose';
  const cam = new THREE.PerspectiveCamera(28, 1, 0.1, 20);
  if (isGoose) {
    cam.position.set(0.04, 0.72, 2.15);
    cam.lookAt(0.02, 0.56, 0.04);
  } else {
    cam.position.set(0.02, 0.54, 1.72);
    cam.lookAt(0.0, 0.41, 0.05);
  }

  const prevRT = r.getRenderTarget();
  const prevAC = r.autoClear;
  const prevCA = r.getClearAlpha();
  const prevCC = r.getClearColor(new THREE.Color());

  const rawBuf = new Uint8Array(S * S * 4);
  try {
    r.autoClear = true;
    r.setRenderTarget(rt);
    r.setClearColor(0x000000, 0);
    r.clear();
    r.render(tmpScene, cam);
    r.readRenderTargetPixels(rt, 0, 0, S, S, rawBuf);
  } finally {
    r.setRenderTarget(prevRT);
    r.setClearColor(prevCC, prevCA);
    r.autoClear = prevAC;
    rig.dispose();
    rt.dispose();
  }

  const rawCanvas = makeCanvas(S, S);
  const rg = rawCanvas.getContext('2d') as CanvasRenderingContext2D;
  const imgData = rg.createImageData(S, S);
  const dst = imgData.data;
  for (let y = 0; y < S; y++) {
    const sy = S - 1 - y;
    for (let x = 0; x < S; x++) {
      const si = (sy * S + x) * 4;
      const di = (y * S + x) * 4;
      const a = rawBuf[si + 3];
      if (a > 8) {
        const inv = 255 / a;
        dst[di] = Math.min(255, Math.round(rawBuf[si] * inv));
        dst[di + 1] = Math.min(255, Math.round(rawBuf[si + 1] * inv));
        dst[di + 2] = Math.min(255, Math.round(rawBuf[si + 2] * inv));
        dst[di + 3] = a;
      }
    }
  }
  rg.putImageData(imgData, 0, 0);

  const outCanvas = makeCanvas(S, S);
  const og = outCanvas.getContext('2d') as CanvasRenderingContext2D;
  const silCanvas = makeCanvas(S, S);
  const sg = silCanvas.getContext('2d') as CanvasRenderingContext2D;
  sg.drawImage(rawCanvas, 0, 0);
  sg.globalCompositeOperation = 'source-in';
  sg.fillStyle = BS_INK;
  sg.fillRect(0, 0, S, S);

  const outlinePx = 4;
  for (let a = 0; a < 12; a++) {
    const ang = (a / 12) * Math.PI * 2;
    og.drawImage(silCanvas, Math.cos(ang) * outlinePx, Math.sin(ang) * outlinePx);
  }
  og.drawImage(silCanvas, 0, outlinePx + 1.5);
  og.drawImage(rawCanvas, 0, 0);

  heroPortraitFallbackCache.set(heroId, outCanvas);
  return outCanvas;
}

export function drawHeroPortrait(
  ctx: CanvasRenderingContext2D,
  heroId: HeroId,
  cx: number,
  cy: number,
  size: number,
): void {
  if (portraitsImg) {
    const [sx, sy, sw, sh] = BRAWL_PORTRAITS[heroId];
    ctx.drawImage(portraitsImg, sx, sy, sw, sh, cx - size * 0.5, cy - size * 0.5, size, size);
    return;
  }
  const fb = getHeroPortrait(heroId);
  if (fb) {
    ctx.drawImage(fb, cx - size * 0.5, cy - size * 0.5, size, size);
  }
}

export function warmAllHeroPortraits(): void {
  if (portraitsImg) return;
  for (const id of HERO_IDS) {
    getHeroPortrait(id);
  }
}

// ================================================================ 颜色混合与四切面斜角倒棱框体（Supercell Mitered Chisel Box）

function parseHexRgb(hex: string): [number, number, number] {
  const h = hex.trim().replace('#', '');
  if (h.length === 3) {
    return [
      parseInt(h[0] + h[0], 16),
      parseInt(h[1] + h[1], 16),
      parseInt(h[2] + h[2], 16),
    ];
  }
  if (h.length >= 6) {
    return [
      parseInt(h.slice(0, 2), 16),
      parseInt(h.slice(2, 4), 16),
      parseInt(h.slice(4, 6), 16),
    ];
  }
  return [128, 128, 128];
}

export function mixHex(a: string, b: string, t: number): string {
  const [r1, g1, b1] = parseHexRgb(a);
  const [r2, g2, b2] = parseHexRgb(b);
  const k = Math.max(0, Math.min(1, t));
  const r = Math.round(r1 + (r2 - r1) * k);
  const g = Math.round(g1 + (g2 - g1) * k);
  const bl = Math.round(b1 + (b2 - b1) * k);
  return `rgb(${r},${g},${bl})`;
}

export function traceSkewRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  skew = -0.17,
): void {
  const rad = Math.max(0, Math.min(r, w * 0.35, h * 0.45));
  const dxTop = -skew * h * 0.5;
  const dxBot = skew * h * 0.5;
  const tlX = x + dxTop;
  const trX = x + w + dxTop;
  const brX = x + w + dxBot;
  const blX = x + dxBot;
  const tY = y;
  const bY = y + h;

  ctx.beginPath();
  ctx.moveTo(tlX + rad, tY);
  ctx.lineTo(trX - rad, tY);
  ctx.quadraticCurveTo(trX, tY, trX + (brX - trX) * (rad / Math.max(1, h)), tY + rad);
  ctx.lineTo(brX - (brX - trX) * (rad / Math.max(1, h)), bY - rad);
  ctx.quadraticCurveTo(brX, bY, brX - rad, bY);
  ctx.lineTo(blX + rad, bY);
  ctx.quadraticCurveTo(blX, bY, blX - (blX - tlX) * (rad / Math.max(1, h)), bY - rad);
  ctx.lineTo(tlX + (blX - tlX) * (rad / Math.max(1, h)), tY + rad);
  ctx.quadraticCurveTo(tlX, tY, tlX + rad, tY);
  ctx.closePath();
}

export interface SkewPanelOpts {
  skew?: number;
  radius?: number;
  topCol: string;
  botCol: string;
  lipCol?: string;
  lipH?: number;
  borderW?: number;
  borderCol?: string;
  glowCol?: string;
  glowW?: number;
  topGlint?: number;
  sheen?: boolean;
  shadowAlpha?: number;
  /** 是否绘制荒野乱斗标志性的上亮/左亮/右暗/底厚唇 4 切面 45° 斜接倒棱（默认 h>=30 自动开启） */
  chisel?: boolean;
  bevel?: number;
  /** 白色内描边环（如 A1 指挥官方形头像框、红色圆章） */
  innerWhiteRim?: number;
}

export function drawSkewPanel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  opts: SkewPanelOpts,
): void {
  const skew = opts.skew ?? -0.17;
  const r = opts.radius ?? 10;
  const bw = opts.borderW ?? 4.8;
  const lipH = opts.lipH ?? 7;
  const borderCol = opts.borderCol ?? BS_INK;
  const shadowAlpha = opts.shadowAlpha ?? 0.36;
  const useChisel = opts.chisel ?? h >= 32;
  const totalH = h + lipH;

  ctx.save();

  // 1. 底部柔和外部投影
  if (shadowAlpha > 0.01) {
    traceSkewRoundedRect(ctx, x + 2, y + 5, w, totalH, r, skew);
    ctx.fillStyle = `rgba(5, 9, 22, ${shadowAlpha})`;
    ctx.fill();
  }

  // 2. 选中态亮黄/翠绿外发光描边
  if (opts.glowCol) {
    traceSkewRoundedRect(ctx, x - 3, y - 3, w + 6, totalH + 6, r + 3, skew);
    ctx.strokeStyle = opts.glowCol;
    ctx.lineWidth = (opts.glowW ?? 7) + bw;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }

  // 3. 墨黑粗外框底壳
  if (bw > 0) {
    traceSkewRoundedRect(ctx, x, y, w, totalH, r, skew);
    ctx.fillStyle = borderCol;
    ctx.fill();
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = bw * 2;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }

  // 4. 裁剪在框体内部，绘制四切面斜接立体倒棱（Top Blazing / Left Sunlit / Right Shaded / Bottom Lip）
  ctx.save();
  traceSkewRoundedRect(ctx, x, y, w, totalH, r, skew);
  ctx.clip();

  const dxTop = -skew * totalH * 0.5;
  const dxBot = skew * totalH * 0.5;
  const tlX = x + dxTop;
  const trX = x + w + dxTop;
  const brX = x + w + dxBot;
  const blX = x + dxBot;
  const tY = y;
  const bY = y + totalH;

  if (useChisel) {
    const bev = opts.bevel ?? Math.max(4, Math.min(13, h * 0.105));
    const topB = Math.max(3.5, bev * 0.78);
    const sideB = bev;
    const botB = Math.max(lipH + 2, bev * 0.9 + lipH * 0.75);

    const tFracTop = topB / Math.max(1, totalH);
    const tFracBot = (totalH - botB) / Math.max(1, totalH);

    const itlX = tlX + (blX - tlX) * tFracTop + sideB;
    const itrX = trX + (brX - trX) * tFracTop - sideB;
    const iblX = tlX + (blX - tlX) * tFracBot + sideB;
    const ibrX = trX + (brX - trX) * tFracBot - sideB;
    const itY = tY + topB;
    const ibY = tY + totalH - botB;

    const topHiCol = mixHex(opts.topCol, '#ffffff', 0.52);
    const leftHiCol = mixHex(opts.topCol, '#ffffff', 0.24);
    const rightShCol = mixHex(opts.botCol, '#050814', 0.30);
    const botLipCol = opts.lipCol ?? mixHex(opts.botCol, '#040610', 0.48);

    // 先铺底色防缝隙
    ctx.fillStyle = botLipCol;
    ctx.fillRect(x - Math.abs(dxTop) - 12, y - 4, w + Math.abs(dxTop) * 2 + 24, totalH + 8);

    // 上切面（强受光高光棱）
    ctx.beginPath();
    ctx.moveTo(tlX - 8, tY - 4);
    ctx.lineTo(trX + 8, tY - 4);
    ctx.lineTo(itrX, itY + 1);
    ctx.lineTo(itlX, itY + 1);
    ctx.closePath();
    ctx.fillStyle = topHiCol;
    ctx.fill();

    // 左切面（侧受光亮面）
    ctx.beginPath();
    ctx.moveTo(tlX - 6, tY - 2);
    ctx.lineTo(itlX + 1, itY);
    ctx.lineTo(iblX + 1, ibY);
    ctx.lineTo(blX - 6, bY + 2);
    ctx.closePath();
    ctx.fillStyle = leftHiCol;
    ctx.fill();

    // 右切面（侧背光暗面）
    ctx.beginPath();
    ctx.moveTo(trX + 6, tY - 2);
    ctx.lineTo(brX + 6, bY + 2);
    ctx.lineTo(ibrX - 1, ibY);
    ctx.lineTo(itrX - 1, itY);
    ctx.closePath();
    ctx.fillStyle = rightShCol;
    ctx.fill();

    // 下切面（3D 立体厚底唇）
    ctx.beginPath();
    ctx.moveTo(iblX, ibY - 1);
    ctx.lineTo(ibrX, ibY - 1);
    ctx.lineTo(brX + 8, bY + 4);
    ctx.lineTo(blX - 8, bY + 4);
    ctx.closePath();
    ctx.fillStyle = botLipCol;
    ctx.fill();

    // 四角 45° 斜接倒棱脊线（让四切面机械/街机立体转折一眼跳出！）
    ctx.lineWidth = Math.max(1.4, bev * 0.16);
    ctx.strokeStyle = 'rgba(255,255,255,0.62)';
    ctx.beginPath();
    ctx.moveTo(tlX, tY);
    ctx.lineTo(itlX, itY);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255,255,255,0.32)';
    ctx.beginPath();
    ctx.moveTo(trX, tY);
    ctx.lineTo(itrX, itY);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(0,0,0,0.38)';
    ctx.beginPath();
    ctx.moveTo(blX, bY);
    ctx.lineTo(iblX, ibY);
    ctx.moveTo(brX, bY);
    ctx.lineTo(ibrX, ibY);
    ctx.stroke();

    // 中心主表面（高饱和垂直渐变）
    const faceR = Math.max(2, r * 0.45);
    const faceW = Math.max(8, itrX - itlX);
    const faceH = Math.max(8, ibY - itY);
    const faceMidX = (itlX + iblX) * 0.5;
    traceSkewRoundedRect(ctx, faceMidX, itY, faceW, faceH, faceR, skew);
    const grad = ctx.createLinearGradient(0, itY, 0, ibY);
    grad.addColorStop(0, opts.topCol);
    grad.addColorStop(1, opts.botCol);
    ctx.fillStyle = grad;
    ctx.fill();

    // 中心主表面内部锐利斜向双光泽带（Brawl Stars 街机玻璃反光）
    if (opts.sheen !== false) {
      ctx.save();
      ctx.clip();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.13)';
      ctx.beginPath();
      ctx.moveTo(faceMidX + faceW * 0.10, itY - 6);
      ctx.lineTo(faceMidX + faceW * 0.30, itY - 6);
      ctx.lineTo(faceMidX + faceW * 0.14, ibY + 6);
      ctx.lineTo(faceMidX - faceW * 0.06, ibY + 6);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.17)';
      ctx.beginPath();
      ctx.moveTo(faceMidX + faceW * 0.34, itY - 6);
      ctx.lineTo(faceMidX + faceW * 0.40, itY - 6);
      ctx.lineTo(faceMidX + faceW * 0.24, ibY + 6);
      ctx.lineTo(faceMidX + faceW * 0.18, ibY + 6);
      ctx.closePath();
      ctx.fill();

      // 内表面上沿细亮边
      ctx.fillStyle = `rgba(255, 255, 255, ${opts.topGlint ?? 0.36})`;
      ctx.fillRect(faceMidX - 40, itY, faceW + 80, Math.max(2, faceH * 0.05));
      ctx.restore();
    }
  } else {
    // 紧凑小胶囊（货币条/小角标）
    if (lipH > 0.2) {
      traceSkewRoundedRect(ctx, x, y + lipH, w, h, r, skew);
      ctx.fillStyle = opts.lipCol ?? BS_NAVY_LIP;
      ctx.fill();
    }
    traceSkewRoundedRect(ctx, x, y, w, h, r, skew);
    const grad = ctx.createLinearGradient(0, y, 0, y + h);
    grad.addColorStop(0, opts.topCol);
    grad.addColorStop(1, opts.botCol);
    ctx.fillStyle = grad;
    ctx.fill();

    const glintA = opts.topGlint ?? 0.38;
    if (glintA > 0.01) {
      ctx.save();
      ctx.clip();
      ctx.fillStyle = `rgba(255, 255, 255, ${glintA})`;
      ctx.fillRect(x - 30, y, w + 60, Math.max(2.2, h * 0.14));
      ctx.restore();
    }
  }

  if (opts.innerWhiteRim && opts.innerWhiteRim > 0) {
    traceSkewRoundedRect(
      ctx,
      x + bw * 0.5 + opts.innerWhiteRim * 0.5,
      y + bw * 0.5 + opts.innerWhiteRim * 0.5,
      w - bw - opts.innerWhiteRim,
      totalH - bw - opts.innerWhiteRim,
      Math.max(2, r - 2),
      skew,
    );
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = opts.innerWhiteRim;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }

  ctx.restore();

  // 5. 最后重勾一次锐利墨黑外轮廓，锁死干净剪影
  if (bw > 0) {
    traceSkewRoundedRect(ctx, x, y, w, totalH, r, skew);
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = bw;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
  ctx.restore();
}

// ================================================================ 饱满加粗 + 紧字距 + 45° 实心立体挤出荒野游戏字效

export interface BrawlTextOpts {
  size: number;
  color?: string;
  botColor?: string;
  outline?: string;
  strokeW?: number;
  shadowY?: number;
  shadowX?: number;
  align?: 'left' | 'center' | 'right';
  slant?: number;
  tracking?: number;
  fatten?: number;
  maxWidth?: number;
}

export function drawBrawlText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  opts: BrawlTextOpts,
): void {
  if (!text) return;
  const px = opts.size;
  const fatten = opts.fatten ?? (px >= 46 ? px * 0.026 : 0);
  const strokeW = (opts.strokeW ?? Math.max(3.6, px * 0.24)) + fatten;
  const shadowY = opts.shadowY ?? Math.max(2.0, px * 0.105);
  const shadowX = opts.shadowX ?? shadowY * 0.32;
  const slant = opts.slant ?? -0.11;
  const outline = opts.outline ?? BS_INK;
  const align = opts.align ?? 'center';
  const tracking = opts.tracking ?? -px * 0.016;

  ctx.save();
  ctx.translate(x, y);
  if (slant !== 0) {
    ctx.transform(1, 0, slant, 1, 0, 0);
  }
  ctx.font = `900 ${px}px UBSans, "Microsoft YaHei UI", "Microsoft YaHei", "PingFang SC", sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.miterLimit = 2;

  const chars = Array.from(text);
  const advs = chars.map(ch => ctx.measureText(ch).width);
  const rawTotalW =
    advs.reduce((acc, v) => acc + v, 0) + Math.max(0, chars.length - 1) * tracking;

  let scaleX = 1;
  if (opts.maxWidth && rawTotalW > opts.maxWidth && rawTotalW > 1) {
    scaleX = opts.maxWidth / rawTotalW;
    ctx.scale(scaleX, 1);
  }

  let startX = 0;
  if (align === 'center') startX = -rawTotalW * 0.5;
  else if (align === 'right') startX = -rawTotalW;

  ctx.textAlign = 'left';

  // 1. 多步连续 45° 墨黑立体块状挤出投影 + 外黑粗描边（相邻字的黑边自然融合成整块街机 Logo！）
  const steps = Math.max(2, Math.ceil(Math.hypot(shadowX, shadowY) / 1.6));
  ctx.strokeStyle = outline;
  ctx.fillStyle = outline;
  ctx.lineWidth = strokeW;

  for (let s = steps; s >= 1; s--) {
    const ox = (shadowX * s) / steps;
    const oy = (shadowY * s) / steps;
    let cx = startX;
    for (let i = 0; i < chars.length; i++) {
      ctx.strokeText(chars[i], cx + ox, oy);
      cx += advs[i] + tracking;
    }
  }

  let cx = startX;
  for (let i = 0; i < chars.length; i++) {
    ctx.strokeText(chars[i], cx, 0);
    ctx.fillText(chars[i], cx, 0);
    cx += advs[i] + tracking;
  }

  // 2. 饱满增肥彩色渐变字面（先用字面渐变自身做圆头内描边增肥笔画，再填充）
  let faceFill: string | CanvasGradient = opts.color ?? '#ffffff';
  if (opts.botColor) {
    const tg = ctx.createLinearGradient(0, -px * 0.46, 0, px * 0.46);
    tg.addColorStop(0, opts.color ?? '#ffffff');
    tg.addColorStop(1, opts.botColor);
    faceFill = tg;
  } else if ((opts.color ?? '#ffffff').toLowerCase() === '#ffffff') {
    const tg = ctx.createLinearGradient(0, -px * 0.46, 0, px * 0.46);
    tg.addColorStop(0, '#ffffff');
    tg.addColorStop(0.65, '#f8fbff');
    tg.addColorStop(1, '#dce9ff');
    faceFill = tg;
  }

  ctx.strokeStyle = faceFill;
  ctx.fillStyle = faceFill;
  ctx.lineWidth = fatten;
  cx = startX;
  for (let i = 0; i < chars.length; i++) {
    if (fatten > 0.4) ctx.strokeText(chars[i], cx, 0);
    ctx.fillText(chars[i], cx, 0);
    cx += advs[i] + tracking;
  }

  ctx.restore();
}

export function drawBrawlProgressBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  ratio: number,
  fillTop = '#47f8ff',
  fillBot = '#0aa8eb',
  skew = -0.17,
): void {
  const r = Math.min(8, h * 0.46);
  ctx.save();
  // 深凹槽黑底
  traceSkewRoundedRect(ctx, x, y, w, h, r, skew);
  ctx.fillStyle = '#070b18';
  ctx.fill();
  ctx.strokeStyle = BS_INK;
  ctx.lineWidth = 3.6;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // 凹槽内部上沿暗影
  ctx.save();
  ctx.clip();
  ctx.fillStyle = 'rgba(20, 32, 68, 0.75)';
  ctx.fillRect(x - 20, y + h * 0.5, w + 40, h * 0.5);
  ctx.restore();

  const clamped = Math.max(0, Math.min(1, ratio));
  if (clamped > 0.01) {
    ctx.save();
    traceSkewRoundedRect(ctx, x + 2.5, y + 2.5, w - 5, h - 5, Math.max(2, r - 2), skew);
    ctx.clip();
    const fw = Math.max(10, (w - 5) * clamped);
    const fg = ctx.createLinearGradient(0, y, 0, y + h);
    fg.addColorStop(0, fillTop);
    fg.addColorStop(1, fillBot);
    ctx.fillStyle = fg;
    ctx.fillRect(x - 24, y, fw + 28, h);
    // 顶部亮白玻璃高光条
    ctx.fillStyle = 'rgba(255,255,255,0.48)';
    ctx.fillRect(x - 24, y + 2.5, fw + 28, Math.max(2.5, (h - 5) * 0.36));
    ctx.restore();
  }
  ctx.restore();
}

/** 绘制图集中的高清透明 3D 图标 */
export function drawBrawlIcon(
  ctx: CanvasRenderingContext2D,
  id: BrawlIconId,
  cx: number,
  cy: number,
  size: number,
  rot = 0,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  if (rot !== 0) ctx.rotate(rot);
  if (iconsImg) {
    const [sx, sy, sw, sh] = BRAWL_ICONS[id];
    ctx.drawImage(iconsImg, sx, sy, sw, sh, -size * 0.5, -size * 0.5, size, size);
  } else {
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.36, 0, Math.PI * 2);
    ctx.fillStyle = '#ffd426';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = BS_INK;
    ctx.stroke();
  }
  ctx.restore();
}

/** 绘制 UI 特效装饰件（金翼觉醒绶带、银挂锁、紫碎片、360° 旋转双弧箭头、绿勾任务夹板、爆箱金币彩带簇） */
export function drawBrawlFx(
  ctx: CanvasRenderingContext2D,
  id: BrawlFxId,
  cx: number,
  cy: number,
  w: number,
  h: number,
  rot = 0,
): void {
  if (!fxImg) return;
  ctx.save();
  ctx.translate(cx, cy);
  if (rot !== 0) ctx.rotate(rot);
  const [sx, sy, sw, sh] = BRAWL_FX[id];
  ctx.drawImage(fxImg, sx, sy, sw, sh, -w * 0.5, -h * 0.5, w, h);
  ctx.restore();
}

/** 在当前裁剪区域内铺满绘制赛事立绘插画（居中 cover 裁切，不变形） */
export function drawBrawlBanner(
  ctx: CanvasRenderingContext2D,
  id: BrawlBannerId,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  if (!bannersImg) {
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    if (id === 'campaign') {
      g.addColorStop(0, '#1ab2ff');
      g.addColorStop(1, '#1256b5');
    } else if (id === 'brawl') {
      g.addColorStop(0, '#8d2eff');
      g.addColorStop(1, '#430d96');
    } else {
      g.addColorStop(0, '#ff592b');
      g.addColorStop(1, '#7a1414');
    }
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
    return;
  }
  const [sx, sy, sw, sh] = BRAWL_BANNERS[id];
  const srcAspect = sw / sh;
  const dstAspect = w / Math.max(1, h);
  let cw = sw;
  let ch = sh;
  let cx = sx;
  let cy = sy;
  if (dstAspect > srcAspect) {
    ch = sw / dstAspect;
    cy = sy + (sh - ch) * 0.25;
  } else {
    cw = sh * dstAspect;
    cx = sx + (sw - cw) * 0.5;
  }
  ctx.drawImage(bannersImg, cx, cy, cw, ch, x, y, w, h);
}

/** 绘制斜切角色头像框 + 高清 Codex 体素鹅鸭半身肖像 */
export function drawHeroAvatarCard(
  ctx: CanvasRenderingContext2D,
  heroId: HeroId,
  x: number,
  y: number,
  w: number,
  h: number,
  opts: {
    topCol: string;
    botCol: string;
    lipCol?: string;
    lipH?: number;
    selected?: boolean;
    locked?: boolean;
    borderW?: number;
    radius?: number;
    skew?: number;
    whiteRim?: number;
    portraitScale?: number;
    portraitOffsetY?: number;
    allowOutTop?: boolean;
  },
): void {
  const skew = opts.skew ?? -0.09;
  const r = opts.radius ?? 10;
  const lipH = opts.lipH ?? 6;
  drawSkewPanel(ctx, x, y, w, h, {
    skew,
    radius: r,
    topCol: opts.topCol,
    botCol: opts.botCol,
    lipCol: opts.lipCol ?? BS_NAVY_LIP,
    lipH,
    borderW: opts.borderW ?? 4.5,
    glowCol: opts.selected ? '#ffe938' : undefined,
    glowW: opts.selected ? 9 : 0,
    innerWhiteRim: opts.whiteRim,
  });

  ctx.save();
  if (opts.allowOutTop) {
    // 仅裁剪左/右/底边，允许头顶冲出上框实现破框立体感！
    ctx.beginPath();
    ctx.rect(x - 40, y - h * 0.35, w + 80, h * 1.32);
    ctx.clip();
  } else {
    traceSkewRoundedRect(ctx, x + 3, y + 3, w - 6, h - 6, Math.max(2, r - 2), skew);
    ctx.clip();
  }

  // 背景中心亮光晕
  const rg = ctx.createRadialGradient(
    x + w * 0.52,
    y + h * 0.48,
    4,
    x + w * 0.52,
    y + h * 0.48,
    Math.max(w, h) * 0.68,
  );
  rg.addColorStop(0, 'rgba(255,255,255,0.38)');
  rg.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = rg;
  ctx.fillRect(x - 30, y - 20, w + 60, h + 30);

  const pScale = opts.portraitScale ?? 0.96;
  const pSize = Math.min(w, h) * pScale;
  if (opts.locked) {
    ctx.filter = 'saturate(0.55) brightness(0.78)';
  }
  drawHeroPortrait(
    ctx,
    heroId,
    x + w * 0.5,
    y + h * 0.47 + (opts.portraitOffsetY ?? 0),
    pSize,
  );
  ctx.restore();
}

/** 绘制斜切平行四边形角标（例如绿色「可升级」、「免费×1」、「Lv.6」） */
export function drawSkewBadge(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  w: number,
  h: number,
  topCol: string,
  botCol: string,
  lipCol: string,
  fontSize: number,
  skew = -0.18,
): void {
  drawSkewPanel(ctx, cx - w * 0.5, cy - h * 0.5, w, h, {
    skew,
    topCol,
    botCol,
    lipCol,
    lipH: Math.max(2.5, h * 0.12),
    borderW: Math.max(3.0, h * 0.11),
    radius: Math.min(8, h * 0.28),
    shadowAlpha: 0.28,
    chisel: false,
  });
  drawBrawlText(ctx, text, cx, cy + 0.5, {
    size: fontSize,
    color: '#ffffff',
    strokeW: Math.max(3.2, fontSize * 0.26),
    shadowY: Math.max(1.8, fontSize * 0.1),
  });
}

/** 绘制 A1 标志性白圈红底圆形数字角标（如乱斗战令右上角的「2」） */
export function drawCircleCountBadge(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  radius: number,
): void {
  ctx.save();
  // 外层墨黑厚边
  ctx.beginPath();
  ctx.arc(cx + 1, cy + 2.5, radius + 3.5, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(5,9,22,0.35)';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx, cy, radius + 3.5, 0, Math.PI * 2);
  ctx.fillStyle = BS_INK;
  ctx.fill();

  // 中层纯白环（A1 原画细节！）
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  // 内层高饱和红渐变圆
  const rIn = radius - Math.max(3, radius * 0.16);
  const g = ctx.createLinearGradient(0, cy - rIn, 0, cy + rIn);
  g.addColorStop(0, '#ff594d');
  g.addColorStop(1, '#d61820');
  ctx.beginPath();
  ctx.arc(cx, cy, rIn, 0, Math.PI * 2);
  ctx.fillStyle = g;
  ctx.fill();

  drawBrawlText(ctx, text, cx, cy + 1, {
    size: Math.round(radius * 1.18),
    color: '#ffffff',
    strokeW: Math.max(3, radius * 0.24),
    shadowY: 1.8,
  });
  ctx.restore();
}

// ================================================================ 正交原生 DPR WebGL 面板组件（支持直接挂载 1536×1024 设计坐标）

const SHARED_QUAD_GEO = new THREE.PlaneGeometry(1, 1);

export class BrawlQuad {
  readonly mesh: THREE.Mesh;
  private mat: THREE.MeshBasicMaterial;
  private tex: THREE.CanvasTexture | null = null;
  private cacheKey = '';
  cx = 0;
  cy = 0;
  w = 1;
  h = 1;
  hitX = 0;
  hitY = 0;
  hitW = 1;
  hitH = 1;

  constructor(private hostScene: THREE.Scene, renderOrder = 22) {
    this.mat = new THREE.MeshBasicMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.mesh = new THREE.Mesh(SHARED_QUAD_GEO, this.mat);
    this.mesh.renderOrder = renderOrder;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.hostScene.add(this.mesh);
  }

  /**
   * 直接按 1536×1024 设计稿矩形 (dx, dy, dw, dh) 与 9 锚点 (ax, ay) 摆放并渲染矢量高清纹理：
   * - 在 1536×1024 分辨率下，屏幕位置与原画 1:1 完全重合；
   * - drawFn(ctx, dw, dh) 内部坐标系恒为设计稿像素 (dw, dh)，字号/线宽/偏移直接照原画填像素值！
   */
  place(
    L: UiLayer,
    vp: UiViewport,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
    ax: number,
    ay: number,
    stateKey: string,
    drawFn: (ctx: CanvasRenderingContext2D, dw: number, dh: number) => void,
    opts: {
      scale?: number;
      offsetY?: number;
      alpha?: number;
      /** 设计坐标系内的精确点击热区 [hx, hy, hw, hh]（默认整个 dw×dh） */
      hitRect?: [number, number, number, number];
    } = {},
  ): void {
    const m = mapDesignRect(vp, dx, dy, dw, dh, ax, ay);
    const rw = Math.max(8, Math.round(m.w));
    const rh = Math.max(8, Math.round(m.h));
    const dpr = Math.max(1, Math.min(2, L.dpr || 1));
    const fullKey = `D${dw}x${dh}->${rw}x${rh}@${dpr.toFixed(2)}|a${assetVer}|f${BODY_FONT.version}|${stateKey}`;

    if (fullKey !== this.cacheKey) {
      this.cacheKey = fullKey;
      const cw = Math.max(8, Math.ceil(rw * dpr));
      const ch = Math.max(8, Math.ceil(rh * dpr));
      const c = makeCanvas(cw, ch);
      const ctx = c.getContext('2d') as CanvasRenderingContext2D;
      ctx.save();
      ctx.scale(cw / dw, ch / dh);
      drawFn(ctx, dw, dh);
      ctx.restore();

      this.tex?.dispose();
      this.tex = new THREE.CanvasTexture(c as HTMLCanvasElement);
      this.tex.colorSpace = THREE.SRGBColorSpace;
      this.tex.minFilter = THREE.LinearFilter;
      this.tex.magFilter = THREE.LinearFilter;
      this.tex.generateMipmaps = false;
      this.mat.map = this.tex;
      this.mat.needsUpdate = true;
    }

    this.cx = m.cx;
    this.cy = m.cy;
    this.w = rw;
    this.h = rh;

    if (opts.hitRect) {
      const [hx, hy, hw, hh] = opts.hitRect;
      this.hitX = m.x + (hx + hw * 0.5) * vp.u;
      this.hitY = m.y + (hy + hh * 0.5) * vp.u;
      this.hitW = hw * vp.u;
      this.hitH = hh * vp.u;
    } else {
      this.hitX = m.cx;
      this.hitY = m.cy;
      this.hitW = rw;
      this.hitH = rh;
    }

    const sc = opts.scale ?? 1;
    const oy = (opts.offsetY ?? 0) * vp.u;
    this.mesh.scale.set(rw * sc, rh * sc, 1);
    this.mesh.position.set(m.cx, -(m.cy + oy), 0);
    this.mat.opacity = opts.alpha ?? 1;
    this.mesh.visible = (opts.alpha ?? 1) > 0.01;
  }

  update(
    L: UiLayer,
    cx: number,
    cy: number,
    w: number,
    h: number,
    stateKey: string,
    drawFn: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
    opts: {
      scale?: number;
      offsetY?: number;
      alpha?: number;
      hitW?: number;
      hitH?: number;
    } = {},
  ): void {
    const rw = Math.max(8, Math.round(w));
    const rh = Math.max(8, Math.round(h));
    const dpr = Math.max(1, Math.min(2, L.dpr || 1));
    const fullKey = `${rw}x${rh}@${dpr.toFixed(2)}|a${assetVer}|f${BODY_FONT.version}|${stateKey}`;

    if (fullKey !== this.cacheKey) {
      this.cacheKey = fullKey;
      const cw = Math.max(8, Math.ceil(rw * dpr));
      const ch = Math.max(8, Math.ceil(rh * dpr));
      const c = makeCanvas(cw, ch);
      const ctx = c.getContext('2d') as CanvasRenderingContext2D;
      ctx.save();
      ctx.scale(cw / rw, ch / rh);
      drawFn(ctx, rw, rh);
      ctx.restore();

      this.tex?.dispose();
      this.tex = new THREE.CanvasTexture(c as HTMLCanvasElement);
      this.tex.colorSpace = THREE.SRGBColorSpace;
      this.tex.minFilter = THREE.LinearFilter;
      this.tex.magFilter = THREE.LinearFilter;
      this.tex.generateMipmaps = false;
      this.mat.map = this.tex;
      this.mat.needsUpdate = true;
    }

    this.cx = cx;
    this.cy = cy;
    this.w = rw;
    this.h = rh;
    this.hitX = cx;
    this.hitY = cy;
    this.hitW = opts.hitW ?? rw;
    this.hitH = opts.hitH ?? rh;

    const sc = opts.scale ?? 1;
    const oy = opts.offsetY ?? 0;
    this.mesh.scale.set(rw * sc, rh * sc, 1);
    this.mesh.position.set(cx, -(cy + oy), 0);
    this.mat.opacity = opts.alpha ?? 1;
    this.mesh.visible = (opts.alpha ?? 1) > 0.01;
  }

  hide(): void {
    this.mesh.visible = false;
  }

  hit(px: number, py: number, pad = 4): boolean {
    if (!this.mesh.visible) return false;
    return (
      Math.abs(px - this.hitX) <= this.hitW * 0.5 + pad &&
      Math.abs(py - this.hitY) <= this.hitH * 0.5 + pad
    );
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.tex?.dispose();
    this.mat.dispose();
  }
}
