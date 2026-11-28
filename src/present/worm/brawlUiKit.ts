// 《嘎嘎乱炸》A1 荒野乱斗（Brawl Stars）斜切街机风高清 UI 渲染核心与图集加载器（brawlUiKit）
// 兼容浏览器与微信/抖音小游戏（makeCanvas + platform.loadImage + WebGL 正交原生 DPR 图层，零 DOM 依赖、零 ACES 发灰压暗）。
import * as THREE from 'three';
import iconsAtlasUrl from '../../assets/ui/brawl_icons.webp?inline';
import bannersAtlasUrl from '../../assets/ui/brawl_banners.webp?inline';
import { HERO_IDS, HERO_SPECS, type HeroId } from '../../core/worm/campaign';
import type { WeaponId } from '../../core/worm/data';
import { makeCanvas, type Platform } from '../../platform/index';
import { GL } from '../engine/world';
import { BODY_FONT } from '../ui3d/bodyFont';
import type { UiLayer } from '../ui3d/layer';
import {
  BRAWL_BANNERS,
  BRAWL_ICONS,
  type BrawlBannerId,
  type BrawlIconId,
} from './brawlAtlasData';
import { buildWormRig } from './wormBody';

export type { BrawlBannerId, BrawlIconId };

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

// Supercell 荒野乱斗标志性高饱和色板
export const BS_INK = '#0b0f1c';
export const BS_NAVY_TOP = '#1e2c54';
export const BS_NAVY_BOT = '#111936';
export const BS_NAVY_LIP = '#090d1f';

export const BS_BLUE_TOP = '#2b78ff';
export const BS_BLUE_BOT = '#154bd6';
export const BS_BLUE_LIP = '#0b2c8a';

export const BS_SKY_TOP = '#38c4ff';
export const BS_SKY_BOT = '#1288eb';
export const BS_SKY_LIP = '#09529c';

export const BS_PURPLE_TOP = '#9142ff';
export const BS_PURPLE_BOT = '#651ae0';
export const BS_PURPLE_LIP = '#3d0b94';

export const BS_YELLOW_TOP = '#ffe23b';
export const BS_YELLOW_BOT = '#ffad0a';
export const BS_YELLOW_LIP = '#bd6300';

export const BS_GREEN_TOP = '#52f25c';
export const BS_GREEN_BOT = '#1ec435';
export const BS_GREEN_LIP = '#0e781e';

export const BS_RED_TOP = '#ff574a';
export const BS_RED_BOT = '#db2525';
export const BS_RED_LIP = '#871015';

export const BS_ORANGE_TOP = '#ff982e';
export const BS_ORANGE_BOT = '#e05a0d';
export const BS_ORANGE_LIP = '#8c3104';

let iconsImg: CanvasImageSource | null = null;
let bannersImg: CanvasImageSource | null = null;
let assetsStarted = false;
let assetVer = 1;
const heroPortraitCache = new Map<HeroId, any>();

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
}

/** 离线烘焙 6 名体素鹅鸭英雄的高清半身斜侧头像（带荒野乱斗粗黑外描边，0 额外包体开销，100% 还原实机模型！） */
export function getHeroPortrait(heroId: HeroId): CanvasImageSource | null {
  const hit = heroPortraitCache.get(heroId);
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
        // 还原非预乘直通色
        const inv = 255 / a;
        dst[di] = Math.min(255, Math.round(rawBuf[si] * inv));
        dst[di + 1] = Math.min(255, Math.round(rawBuf[si + 1] * inv));
        dst[di + 2] = Math.min(255, Math.round(rawBuf[si + 2] * inv));
        dst[di + 3] = a;
      }
    }
  }
  rg.putImageData(imgData, 0, 0);

  // 合成带 4px 墨黑描边的荒野风角色肖像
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

  heroPortraitCache.set(heroId, outCanvas);
  return outCanvas;
}

export function warmAllHeroPortraits(): void {
  for (const id of HERO_IDS) {
    getHeroPortrait(id);
  }
}

// ================================================================ 斜切平行四边形与荒野字效绘制原语

export function traceSkewRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  skew = -0.135,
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
}

export function drawSkewPanel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  opts: SkewPanelOpts,
): void {
  const skew = opts.skew ?? -0.135;
  const r = opts.radius ?? 9;
  const bw = opts.borderW ?? 3.6;
  const lipH = opts.lipH ?? 6;
  const borderCol = opts.borderCol ?? BS_INK;
  const shadowAlpha = opts.shadowAlpha ?? 0.36;

  ctx.save();
  // 1. 外部投影
  if (shadowAlpha > 0.01) {
    traceSkewRoundedRect(ctx, x + 2, y + lipH + 4, w, h, r, skew);
    ctx.fillStyle = `rgba(5, 9, 22, ${shadowAlpha})`;
    ctx.fill();
  }

  // 2. 选中态金色/翠绿外发光描边
  if (opts.glowCol) {
    traceSkewRoundedRect(ctx, x - 2, y - 2, w + 4, h + lipH + 4, r + 2, skew);
    ctx.strokeStyle = opts.glowCol;
    ctx.lineWidth = (opts.glowW ?? 5) + bw;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }

  // 3. 墨黑粗外框（包裹面板与底部立体厚唇）
  if (bw > 0) {
    traceSkewRoundedRect(ctx, x, y, w, h + lipH, r, skew);
    ctx.fillStyle = borderCol;
    ctx.fill();
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = bw * 2;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }

  // 4. 底部 3D 厚度暗唇（点击按压时可缩小 lipH 形成真实物理下压感！）
  if (lipH > 0.2) {
    traceSkewRoundedRect(ctx, x, y + lipH, w, h, r, skew);
    ctx.fillStyle = opts.lipCol ?? BS_NAVY_LIP;
    ctx.fill();
  }

  // 5. 正面高饱和渐变主体
  traceSkewRoundedRect(ctx, x, y, w, h, r, skew);
  const grad = ctx.createLinearGradient(0, y, 0, y + h);
  grad.addColorStop(0, opts.topCol);
  grad.addColorStop(1, opts.botCol);
  ctx.fillStyle = grad;
  ctx.fill();

  // 6. 内部斜向街机光泽带与上沿亮白高光棱
  ctx.save();
  ctx.clip();
  if (opts.sheen !== false) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.09)';
    ctx.beginPath();
    ctx.moveTo(x + w * 0.14, y - 4);
    ctx.lineTo(x + w * 0.36, y - 4);
    ctx.lineTo(x + w * 0.20, y + h + 4);
    ctx.lineTo(x - w * 0.02, y + h + 4);
    ctx.closePath();
    ctx.fill();
  }
  const glintA = opts.topGlint ?? 0.42;
  if (glintA > 0.01) {
    ctx.fillStyle = `rgba(255, 255, 255, ${glintA})`;
    ctx.fillRect(x - Math.abs(skew * h) - 4, y, w + Math.abs(skew * h) * 2 + 8, Math.max(2.5, Math.min(5, h * 0.11)));
  }
  ctx.restore();

  // 7. 再勾一次干净锐利的墨黑外轮廓，防止内部高光溢出边缘
  if (bw > 0) {
    traceSkewRoundedRect(ctx, x, y, w, h + lipH, r, skew);
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = bw;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
  ctx.restore();
}

export interface BrawlTextOpts {
  size: number;
  color?: string;
  botColor?: string;
  outline?: string;
  strokeW?: number;
  shadowY?: number;
  align?: 'left' | 'center' | 'right';
  slant?: number;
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
  const strokeW = opts.strokeW ?? Math.max(3, px * 0.22);
  const shadowY = opts.shadowY ?? Math.max(1.8, strokeW * 0.56);
  const slant = opts.slant ?? -0.11;
  const outline = opts.outline ?? BS_INK;
  const align = opts.align ?? 'center';

  ctx.save();
  ctx.translate(x, y);
  if (slant !== 0) {
    ctx.transform(1, 0, slant, 1, 0, 0);
  }
  ctx.font = `900 ${px}px UBSans, "Microsoft YaHei UI", "Microsoft YaHei", "PingFang SC", sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;

  // 厚实下沉黑影
  ctx.fillStyle = outline;
  ctx.strokeStyle = outline;
  ctx.lineWidth = strokeW;
  if (opts.maxWidth) {
    ctx.strokeText(text, 0, shadowY, opts.maxWidth);
    ctx.fillText(text, 0, shadowY, opts.maxWidth);
    ctx.strokeText(text, 0, 0, opts.maxWidth);
  } else {
    ctx.strokeText(text, 0, shadowY);
    ctx.fillText(text, 0, shadowY);
    ctx.strokeText(text, 0, 0);
  }

  if (opts.botColor) {
    const tg = ctx.createLinearGradient(0, -px * 0.48, 0, px * 0.48);
    tg.addColorStop(0, opts.color ?? '#ffffff');
    tg.addColorStop(1, opts.botColor);
    ctx.fillStyle = tg;
  } else {
    ctx.fillStyle = opts.color ?? '#ffffff';
  }
  if (opts.maxWidth) {
    ctx.fillText(text, 0, 0, opts.maxWidth);
  } else {
    ctx.fillText(text, 0, 0);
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
  fillTop = '#3cf5ff',
  fillBot = '#0aa8eb',
  skew = -0.135,
): void {
  const r = Math.min(6, h * 0.45);
  ctx.save();
  traceSkewRoundedRect(ctx, x, y, w, h, r, skew);
  ctx.fillStyle = '#090e1f';
  ctx.fill();
  ctx.strokeStyle = BS_INK;
  ctx.lineWidth = 2.6;
  ctx.stroke();

  const clamped = Math.max(0, Math.min(1, ratio));
  if (clamped > 0.01) {
    ctx.save();
    traceSkewRoundedRect(ctx, x + 2, y + 2, w - 4, h - 4, Math.max(2, r - 1.5), skew);
    ctx.clip();
    const fw = Math.max(8, (w - 4) * clamped);
    const fg = ctx.createLinearGradient(0, y, 0, y + h);
    fg.addColorStop(0, fillTop);
    fg.addColorStop(1, fillBot);
    ctx.fillStyle = fg;
    ctx.fillRect(x - 16, y, fw + 20, h);
    ctx.fillStyle = 'rgba(255,255,255,0.36)';
    ctx.fillRect(x - 16, y + 2, fw + 20, Math.max(2, (h - 4) * 0.36));
    ctx.restore();
  }
  ctx.restore();
}

/** 绘制图集中的高清透明 3D 图标（图集尚未解码完成前绘制简洁几何兜底，解码后自动触发重绘） */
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

/** 绘制斜切角色头像框 + 真实 3D 体素鹅鸭肖像 */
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
  },
): void {
  const skew = opts.skew ?? -0.11;
  const r = opts.radius ?? 9;
  drawSkewPanel(ctx, x, y, w, h, {
    skew,
    radius: r,
    topCol: opts.topCol,
    botCol: opts.botCol,
    lipCol: opts.lipCol ?? BS_NAVY_LIP,
    lipH: opts.lipH ?? 5,
    borderW: opts.borderW ?? 3.5,
    glowCol: opts.selected ? '#ffe938' : undefined,
    glowW: opts.selected ? 6 : 0,
  });

  const portrait = getHeroPortrait(heroId);
  if (portrait) {
    ctx.save();
    traceSkewRoundedRect(ctx, x + 2, y + 2, w - 4, h - 4, Math.max(2, r - 2), skew);
    ctx.clip();
    // 背景放射微光
    const rg = ctx.createRadialGradient(x + w * 0.52, y + h * 0.5, 4, x + w * 0.52, y + h * 0.5, Math.max(w, h) * 0.65);
    rg.addColorStop(0, 'rgba(255,255,255,0.34)');
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(x - 16, y, w + 32, h);

    const pSize = Math.min(w * 1.05, h * 1.06);
    if (opts.locked) ctx.globalAlpha = 0.62;
    ctx.drawImage(portrait, x + (w - pSize) * 0.5, y + (h - pSize) * 0.34, pSize, pSize);
    ctx.restore();
  }
}

/** 绘制右上/左上斜切气泡角标（例如绿色「可升级」、红色数字角标、金色「免费×1」） */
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
): void {
  drawSkewPanel(ctx, cx - w * 0.5, cy - h * 0.5, w, h, {
    topCol,
    botCol,
    lipCol,
    lipH: 3,
    borderW: 2.8,
    radius: 6,
    shadowAlpha: 0.25,
  });
  drawBrawlText(ctx, text, cx, cy + 0.5, {
    size: fontSize,
    color: '#ffffff',
    strokeW: Math.max(2.6, fontSize * 0.24),
    shadowY: 1.5,
  });
}

// ================================================================ 正交原生 DPR WebGL 面板组件（挂载于 L.text.scene）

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
      Math.abs(px - this.cx) <= this.hitW * 0.5 + pad &&
      Math.abs(py - this.cy) <= this.hitH * 0.5 + pad
    );
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.tex?.dispose();
    this.mat.dispose();
  }
}
