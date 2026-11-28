// 《嘎嘎乱炸》A1 荒野乱斗（Brawl Stars）像素级对位渲染核心：45° 切角八边形四切面框体、白金双层体素头像框、透视梯形金属铭牌与 9 锚点适配引擎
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
  u: number;
  extraW: number;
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

// 直接取样自 A1_主界面_荒野乱斗斜切街机风.png 原画的高饱和街机色值
export const BS_INK = '#080c18';
export const BS_NAVY_TOP = '#1f2f58';
export const BS_NAVY_BOT = '#111933';
export const BS_NAVY_LIP = '#070b1a';

export const BS_BLUE_TOP = '#266df5';
export const BS_BLUE_BOT = '#1444bf';
export const BS_BLUE_LIP = '#0a2575';

export const BS_SKY_TOP = '#2bc4ff';
export const BS_SKY_BOT = '#0e7ee6';
export const BS_SKY_LIP = '#074891';

export const BS_PURPLE_TOP = '#8833ff';
export const BS_PURPLE_BOT = '#5a12d4';
export const BS_PURPLE_LIP = '#350785';

export const BS_YELLOW_TOP = '#ffd91f';
export const BS_YELLOW_BOT = '#ff9d00';
export const BS_YELLOW_LIP = '#cc6600';

export const BS_GREEN_TOP = '#5cf24e';
export const BS_GREEN_BOT = '#1cb829';
export const BS_GREEN_LIP = '#0c6b17';

export const BS_RED_TOP = '#ff4d42';
export const BS_RED_BOT = '#d61a21';
export const BS_RED_LIP = '#800a11';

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
  heroPortraitFallbackCache.set(heroId, rawCanvas);
  return rawCanvas;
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

// ================================================================ 45° 切角八边形与斜切四切面立体框体（1:1 还原 A1 硬朗街机倒角！）

function parseHexRgb(hex: string): [number, number, number] {
  const h = hex.trim().replace('#', '');
  if (h.length === 3) {
    return [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16)];
  }
  if (h.length >= 6) {
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  return [128, 128, 128];
}

export function mixHex(a: string, b: string, t: number): string {
  const [r1, g1, b1] = parseHexRgb(a);
  const [r2, g2, b2] = parseHexRgb(b);
  const k = Math.max(0, Math.min(1, t));
  return `rgb(${Math.round(r1 + (r2 - r1) * k)},${Math.round(g1 + (g2 - g1) * k)},${Math.round(b1 + (b2 - b1) * k)})`;
}

/** 绘制荒野乱斗标志性的 45° 直线切角斜切八边形（告别软塌塌的圆弧角！） */
export function traceChamferSkewRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  chamfer: number,
  skew = -0.20,
  topInsetX = 0,
): void {
  const c = Math.max(0, Math.min(chamfer, w * 0.32, h * 0.42));
  const dxTop = -skew * h * 0.5;
  const dxBot = skew * h * 0.5;
  const tlX = x + dxTop + topInsetX;
  const trX = x + w + dxTop - topInsetX;
  const brX = x + w + dxBot;
  const blX = x + dxBot;
  const tY = y;
  const bY = y + h;
  const f = c / Math.max(1, h);

  ctx.beginPath();
  ctx.moveTo(tlX + c, tY);
  ctx.lineTo(trX - c, tY);
  ctx.lineTo(trX + (brX - trX) * f, tY + c);
  ctx.lineTo(brX - (brX - trX) * f, bY - c);
  ctx.lineTo(brX - c, bY);
  ctx.lineTo(blX + c, bY);
  ctx.lineTo(blX - (blX - tlX) * f, bY - c);
  ctx.lineTo(tlX + (blX - tlX) * f, tY + c);
  ctx.closePath();
}

export function traceSkewRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  skew = -0.18,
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
  /** 45° 直线切角像素（默认大按钮自动使用直线切角，1:1 对齐 A1 硬朗折角！） */
  chamfer?: number;
  /** 顶部向内收窄像素（用于展台透视梯形金属铭牌） */
  topInsetX?: number;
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
  chisel?: boolean;
  bevel?: number;
  innerWhiteRim?: number;
  innerRimCol?: string;
}

function traceShape(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  skew: number,
  useChamfer: boolean,
  topInsetX = 0,
): void {
  if (useChamfer || topInsetX !== 0) {
    traceChamferSkewRect(ctx, x, y, w, h, r, skew, topInsetX);
  } else {
    traceSkewRoundedRect(ctx, x, y, w, h, r, skew);
  }
}

export function drawSkewPanel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  opts: SkewPanelOpts,
): void {
  const skew = opts.skew ?? -0.18;
  const useChisel = opts.chisel ?? h >= 34;
  const useChamfer = opts.chamfer !== undefined ? opts.chamfer > 0 : useChisel;
  const r = opts.chamfer ?? opts.radius ?? 10;
  const bw = opts.borderW ?? 4.8;
  const lipH = opts.lipH ?? 7;
  const borderCol = opts.borderCol ?? BS_INK;
  const shadowAlpha = opts.shadowAlpha ?? 0.36;
  const topInsetX = opts.topInsetX ?? 0;
  const totalH = h + lipH;

  ctx.save();

  if (shadowAlpha > 0.01) {
    traceShape(ctx, x + 2, y + 5, w, totalH, r, skew, useChamfer, topInsetX);
    ctx.fillStyle = `rgba(5, 9, 22, ${shadowAlpha})`;
    ctx.fill();
  }

  if (opts.glowCol) {
    traceShape(ctx, x - 3, y - 3, w + 6, totalH + 6, r + 2, skew, useChamfer, topInsetX);
    ctx.strokeStyle = opts.glowCol;
    ctx.lineWidth = (opts.glowW ?? 7) + bw;
    ctx.lineJoin = useChamfer ? 'miter' : 'round';
    ctx.miterLimit = 3;
    ctx.stroke();
  }

  if (bw > 0) {
    traceShape(ctx, x, y, w, totalH, r, skew, useChamfer, topInsetX);
    ctx.fillStyle = borderCol;
    ctx.fill();
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = bw * 2;
    ctx.lineJoin = useChamfer ? 'miter' : 'round';
    ctx.miterLimit = 3;
    ctx.stroke();
  }

  ctx.save();
  traceShape(ctx, x, y, w, totalH, r, skew, useChamfer, topInsetX);
  ctx.clip();

  const dxTop = -skew * totalH * 0.5;
  const dxBot = skew * totalH * 0.5;
  const tlX = x + dxTop + topInsetX;
  const trX = x + w + dxTop - topInsetX;
  const brX = x + w + dxBot;
  const blX = x + dxBot;
  const tY = y;
  const bY = y + totalH;

  if (useChisel) {
    const bev = opts.bevel ?? Math.max(4.5, Math.min(14, h * 0.11));
    const topB = Math.max(4, bev * 0.82);
    const sideB = bev;
    const botB = Math.max(lipH + 2, bev * 0.85 + lipH * 0.8);

    const tFracTop = topB / Math.max(1, totalH);
    const tFracBot = (totalH - botB) / Math.max(1, totalH);

    const itlX = tlX + (blX - tlX) * tFracTop + sideB;
    const itrX = trX + (brX - trX) * tFracTop - sideB;
    const iblX = tlX + (blX - tlX) * tFracBot + sideB;
    const ibrX = trX + (brX - trX) * tFracBot - sideB;
    const itY = tY + topB;
    const ibY = tY + totalH - botB;

    const topHiCol = mixHex(opts.topCol, '#ffffff', 0.58);
    const leftHiCol = mixHex(opts.topCol, '#ffffff', 0.26);
    const rightShCol = mixHex(opts.botCol, '#050814', 0.34);
    const botLipCol = opts.lipCol ?? mixHex(opts.botCol, '#040610', 0.50);

    ctx.fillStyle = botLipCol;
    ctx.fillRect(x - Math.abs(dxTop) - 24, y - 4, w + Math.abs(dxTop) * 2 + 48, totalH + 8);

    // 上切面（高亮柠檬白/冰蓝切棱）
    ctx.beginPath();
    ctx.moveTo(tlX - 10, tY - 4);
    ctx.lineTo(trX + 10, tY - 4);
    ctx.lineTo(itrX, itY + 1);
    ctx.lineTo(itlX, itY + 1);
    ctx.closePath();
    ctx.fillStyle = topHiCol;
    ctx.fill();

    // 左切面
    ctx.beginPath();
    ctx.moveTo(tlX - 6, tY - 2);
    ctx.lineTo(itlX + 1, itY);
    ctx.lineTo(iblX + 1, ibY);
    ctx.lineTo(blX - 6, bY + 2);
    ctx.closePath();
    ctx.fillStyle = leftHiCol;
    ctx.fill();

    // 右切面
    ctx.beginPath();
    ctx.moveTo(trX + 6, tY - 2);
    ctx.lineTo(brX + 6, bY + 2);
    ctx.lineTo(ibrX - 1, ibY);
    ctx.lineTo(itrX - 1, itY);
    ctx.closePath();
    ctx.fillStyle = rightShCol;
    ctx.fill();

    // 下切面（立体厚唇）
    ctx.beginPath();
    ctx.moveTo(iblX, ibY - 1);
    ctx.lineTo(ibrX, ibY - 1);
    ctx.lineTo(brX + 10, bY + 4);
    ctx.lineTo(blX - 10, bY + 4);
    ctx.closePath();
    ctx.fillStyle = botLipCol;
    ctx.fill();

    // 四角 45° 斜接脊线
    ctx.lineWidth = Math.max(1.5, bev * 0.16);
    ctx.strokeStyle = 'rgba(255,255,255,0.68)';
    ctx.beginPath();
    ctx.moveTo(tlX, tY);
    ctx.lineTo(itlX, itY);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255,255,255,0.34)';
    ctx.beginPath();
    ctx.moveTo(trX, tY);
    ctx.lineTo(itrX, itY);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(0,0,0,0.42)';
    ctx.beginPath();
    ctx.moveTo(blX, bY);
    ctx.lineTo(iblX, ibY);
    ctx.moveTo(brX, bY);
    ctx.lineTo(ibrX, ibY);
    ctx.stroke();

    // 中心内表面多边形（严格贴合四条倒棱内缘，支持梯形！）
    const innerC = Math.max(2, r * 0.45);
    const inF = innerC / Math.max(1, ibY - itY);
    ctx.beginPath();
    ctx.moveTo(itlX + innerC, itY);
    ctx.lineTo(itrX - innerC, itY);
    ctx.lineTo(itrX + (ibrX - itrX) * inF, itY + innerC);
    ctx.lineTo(ibrX - (ibrX - itrX) * inF, ibY - innerC);
    ctx.lineTo(ibrX - innerC, ibY);
    ctx.lineTo(iblX + innerC, ibY);
    ctx.lineTo(iblX - (iblX - itlX) * inF, ibY - innerC);
    ctx.lineTo(itlX + (iblX - itlX) * inF, itY + innerC);
    ctx.closePath();

    const grad = ctx.createLinearGradient(0, itY, 0, ibY);
    grad.addColorStop(0, opts.topCol);
    grad.addColorStop(1, opts.botCol);
    ctx.fillStyle = grad;
    ctx.fill();

    if (opts.sheen !== false) {
      ctx.save();
      ctx.clip();
      const fw = Math.max(12, itrX - itlX);
      const fx0 = (itlX + iblX) * 0.5;
      // 宽亮玻璃斜反光带（对齐 A1 对战出击 / 蓝条内部宽亮斜带！）
      ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.beginPath();
      ctx.moveTo(fx0 + fw * 0.22, itY - 8);
      ctx.lineTo(fx0 + fw * 0.48, itY - 8);
      ctx.lineTo(fx0 + fw * 0.28, ibY + 8);
      ctx.lineTo(fx0 + fw * 0.02, ibY + 8);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.19)';
      ctx.beginPath();
      ctx.moveTo(fx0 + fw * 0.53, itY - 8);
      ctx.lineTo(fx0 + fw * 0.59, itY - 8);
      ctx.lineTo(fx0 + fw * 0.39, ibY + 8);
      ctx.lineTo(fx0 + fw * 0.33, ibY + 8);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = `rgba(255, 255, 255, ${opts.topGlint ?? 0.34})`;
      ctx.fillRect(fx0 - 50, itY, fw + 100, Math.max(2, (ibY - itY) * 0.045));
      ctx.restore();
    }
  } else {
    if (lipH > 0.2) {
      traceShape(ctx, x, y + lipH, w, h, r, skew, useChamfer, topInsetX);
      ctx.fillStyle = opts.lipCol ?? BS_NAVY_LIP;
      ctx.fill();
    }
    traceShape(ctx, x, y, w, h, r, skew, useChamfer, topInsetX);
    const grad = ctx.createLinearGradient(0, y, 0, y + h);
    grad.addColorStop(0, opts.topCol);
    grad.addColorStop(1, opts.botCol);
    ctx.fillStyle = grad;
    ctx.fill();

    const glintA = opts.topGlint ?? 0.32;
    if (glintA > 0.01) {
      ctx.save();
      ctx.clip();
      ctx.fillStyle = `rgba(255, 255, 255, ${glintA})`;
      ctx.fillRect(x - 30, y, w + 60, Math.max(2, h * 0.12));
      ctx.restore();
    }
  }

  if (opts.innerWhiteRim && opts.innerWhiteRim > 0) {
    const inset = bw * 0.5 + opts.innerWhiteRim * 0.5 + 0.5;
    traceShape(
      ctx,
      x + inset,
      y + inset,
      w - inset * 2,
      totalH - inset * 2,
      Math.max(2, r - 2),
      skew,
      useChamfer,
      topInsetX,
    );
    ctx.strokeStyle = opts.innerRimCol ?? '#ffffff';
    ctx.lineWidth = opts.innerWhiteRim;
    ctx.lineJoin = useChamfer ? 'miter' : 'round';
    ctx.stroke();
  }

  ctx.restore();

  if (bw > 0) {
    traceShape(ctx, x, y, w, totalH, r, skew, useChamfer, topInsetX);
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = bw;
    ctx.lineJoin = useChamfer ? 'miter' : 'round';
    ctx.miterLimit = 3;
    ctx.stroke();
  }
  ctx.restore();
}

/** 1:1 复刻 A1 左上角【银白四切面双黑框 + 深林绿底 + 3D 体素方鸭头像框】 */
export function drawA1CommanderAvatar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  heroId: HeroId,
): void {
  const skew = -0.21;
  // 1. 外层银白金属四切面斜切相框（白高光顶/左棱 + 冰蓝灰右/底棱 + 粗黑外框）
  drawSkewPanel(ctx, x, y, w, h, {
    skew,
    chamfer: 4,
    topCol: '#ffffff',
    botCol: '#dce9fa',
    lipCol: '#9eb6d6',
    lipH: 5,
    borderW: 5.0,
    bevel: 9,
    sheen: false,
  });

  // 2. 内层黑边深橄榄森绿视窗（对齐 A1 原画头像框内深绿背景）
  const pad = 12;
  const ix = x + pad;
  const iy = y + pad - 1;
  const iw = w - pad * 2;
  const ih = h + 5 - pad * 2;

  ctx.save();
  traceChamferSkewRect(ctx, ix, iy, iw, ih, 2, skew);
  const bg = ctx.createLinearGradient(0, iy, 0, iy + ih);
  bg.addColorStop(0, '#36694a');
  bg.addColorStop(1, '#1d3b2b');
  ctx.fillStyle = bg;
  ctx.fill();

  ctx.save();
  ctx.clip();
  // 背景斜向树影亮斑
  ctx.fillStyle = 'rgba(145, 235, 120, 0.18)';
  ctx.beginPath();
  ctx.moveTo(ix + iw * 0.1, iy);
  ctx.lineTo(ix + iw * 0.55, iy);
  ctx.lineTo(ix + iw * 0.25, iy + ih);
  ctx.lineTo(ix - iw * 0.2, iy + ih);
  ctx.closePath();
  ctx.fill();

  // 若为默认雪球指挥官，直接绘制 1:1 专属无遮挡体素鸭头；切换其他队长则绘制对应高精肖像
  if (heroId === 'snowball' && iconsImg) {
    drawBrawlIcon(ctx, 'a1_commander', ix + iw * 0.52, iy + ih * 0.56, Math.max(iw, ih) * 1.18);
  } else {
    drawHeroPortrait(ctx, heroId, ix + iw * 0.5, iy + ih * 0.56, Math.max(iw, ih) * 1.12);
  }
  ctx.restore();

  // 内窗锐利墨黑描边
  traceChamferSkewRect(ctx, ix, iy, iw, ih, 2, skew);
  ctx.strokeStyle = BS_INK;
  ctx.lineWidth = 4.2;
  ctx.lineJoin = 'miter';
  ctx.stroke();
  ctx.restore();
}

// ================================================================ 实心 45° 块状挤出粗黑游戏字效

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
  const rawTotalW = advs.reduce((acc, v) => acc + v, 0) + Math.max(0, chars.length - 1) * tracking;

  if (opts.maxWidth && rawTotalW > opts.maxWidth && rawTotalW > 1) {
    ctx.scale(opts.maxWidth / rawTotalW, 1);
  }

  let startX = 0;
  if (align === 'center') startX = -rawTotalW * 0.5;
  else if (align === 'right') startX = -rawTotalW;

  ctx.textAlign = 'left';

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

  let faceFill: string | CanvasGradient = opts.color ?? '#ffffff';
  if (opts.botColor) {
    const tg = ctx.createLinearGradient(0, -px * 0.46, 0, px * 0.46);
    tg.addColorStop(0, opts.color ?? '#ffffff');
    tg.addColorStop(1, opts.botColor);
    faceFill = tg;
  } else if ((opts.color ?? '#ffffff').toLowerCase() === '#ffffff') {
    const tg = ctx.createLinearGradient(0, -px * 0.46, 0, px * 0.46);
    tg.addColorStop(0, '#ffffff');
    tg.addColorStop(0.7, '#f8fbff');
    tg.addColorStop(1, '#ddeaff');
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
  skew = -0.18,
): void {
  const r = Math.min(7, h * 0.44);
  ctx.save();
  traceSkewRoundedRect(ctx, x, y, w, h, r, skew);
  ctx.fillStyle = '#070b18';
  ctx.fill();
  ctx.strokeStyle = BS_INK;
  ctx.lineWidth = 3.6;
  ctx.lineJoin = 'round';
  ctx.stroke();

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
    ctx.fillStyle = 'rgba(255,255,255,0.48)';
    ctx.fillRect(x - 24, y + 2.5, fw + 28, Math.max(2.5, (h - 5) * 0.36));
    ctx.restore();
  }
  ctx.restore();
}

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
    g.addColorStop(0, id === 'campaign' ? '#1ab2ff' : id === 'brawl' ? '#8d2eff' : '#ff592b');
    g.addColorStop(1, id === 'campaign' ? '#1256b5' : id === 'brawl' ? '#430d96' : '#7a1414');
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
    chamfer: r,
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
    ctx.beginPath();
    ctx.rect(x - 40, y - h * 0.35, w + 80, h * 1.32);
    ctx.clip();
  } else {
    traceChamferSkewRect(ctx, x + 3, y + 3, w - 6, h - 6, Math.max(2, r - 2), skew);
    ctx.clip();
  }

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
  drawHeroPortrait(ctx, heroId, x + w * 0.5, y + h * 0.47 + (opts.portraitOffsetY ?? 0), pSize);
  ctx.restore();
}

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
  skew = -0.20,
): void {
  drawSkewPanel(ctx, cx - w * 0.5, cy - h * 0.5, w, h, {
    skew,
    chamfer: Math.min(6, h * 0.22),
    topCol,
    botCol,
    lipCol,
    lipH: Math.max(2.5, h * 0.12),
    borderW: Math.max(3.2, h * 0.11),
    shadowAlpha: 0.28,
    chisel: false,
  });
  drawBrawlText(ctx, text, cx, cy + 0.5, {
    size: fontSize,
    color: '#ffffff',
    strokeW: Math.max(3.2, fontSize * 0.25),
    shadowY: Math.max(1.8, fontSize * 0.1),
  });
}

/** 1:1 复刻 A1 乱斗战令右上角的【白内框斜切切角红底数字角标】（而非平庸圆圈！） */
export function drawCircleCountBadge(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  radius: number,
): void {
  const w = radius * 2.15;
  const h = radius * 1.72;
  drawSkewPanel(ctx, cx - w * 0.5, cy - h * 0.5, w, h, {
    skew: -0.20,
    chamfer: 8,
    topCol: '#ff4248',
    botCol: '#d9111b',
    lipCol: '#85060d',
    lipH: 3,
    borderW: 4.5,
    innerWhiteRim: 3.4,
    chisel: false,
    shadowAlpha: 0.32,
  });
  drawBrawlText(ctx, text, cx, cy + 1, {
    size: Math.round(radius * 1.15),
    color: '#ffffff',
    strokeW: Math.max(3.2, radius * 0.24),
    shadowY: 2.0,
  });
}

// ================================================================ 正交原生 DPR WebGL 面板组件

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
