// 《嘎嘎乱炸》A1 荒野乱斗（Brawl Stars）像素级对位渲染核心：45° 切角八边形四切面框体、白金双层体素头像框、透视梯形金属铭牌与 9 锚点适配引擎
import * as THREE from 'three';
import iconsAtlasUrl from '../../assets/ui/brawl_icons.webp?inline';
import bannersAtlasUrl from '../../assets/ui/brawl_banners.webp?inline';
import portraitsAtlasUrl from '../../assets/ui/brawl_portraits.webp?inline';
import fxAtlasUrl from '../../assets/ui/brawl_fx.webp?inline';
import backdropsAtlasUrl from '../../assets/ui/brawl_backdrops.webp?inline';
import emotesAtlasUrl from '../../assets/ui/brawl_emotes.webp?inline';
import { HERO_IDS, HERO_SPECS, type HeroId } from '../../core/worm/campaign';
import type { WeaponId } from '../../core/worm/data';
import { makeCanvas, type Platform } from '../../platform/index';
import { GL } from '../engine/world';
import { PERF } from '../look/perf';
import { BODY_FONT } from '../ui3d/bodyFont';
import type { UiLayer } from '../ui3d/layer';
import {
  BRAWL_BACKDROPS,
  BRAWL_BANNERS,
  BRAWL_EMOTES,
  BRAWL_FX,
  BRAWL_ICONS,
  BRAWL_PORTRAITS,
  MUTATOR_ICON_MAP,
  type BrawlBackdropId,
  type BrawlBannerId,
  type BrawlEmoteIconId,
  type BrawlFxId,
  type BrawlIconId,
} from './brawlAtlasData';
import { applyShowcaseWeaponPose, buildWormRig } from './wormBody';

export { MUTATOR_ICON_MAP };
export type { BrawlBackdropId, BrawlBannerId, BrawlEmoteIconId, BrawlFxId, BrawlIconId };

export const DESIGN_W = 1536;
export const DESIGN_H = 1024;

export interface UiViewport {
  w: number;
  h: number;
  u: number;
  extraW: number;
  extraH: number;
  safeL: number;
  safeR: number;
  safeT: number;
}

let _vpCacheW = -1;
let _vpCacheH = -1;
let _vpCache: UiViewport | null = null;
let _wxSafeCache: { safeL: number; safeR: number; safeT: number; winW: number } | null = null;

/** 自动读取微信小游戏刘海安全区与右上胶囊位置，或在超宽全面屏下预留安全内边距（按窗口尺寸缓存，消除每帧阻塞 IPC） */
export function makeUiViewport(w: number, h: number): UiViewport {
  const sw = Math.max(320, Math.round(w));
  const sh = Math.max(240, Math.round(h));
  if (_vpCache && _vpCacheW === sw && _vpCacheH === sh) {
    return _vpCache;
  }
  let safeL = 0;
  let safeR = 0;
  let safeT = 0;
  try {
    const wxApi = (globalThis as any).wx;
    if (wxApi && typeof wxApi.getSystemInfoSync === 'function') {
      if (!_wxSafeCache || _wxSafeCache.winW !== sw) {
        let sL = 0, sR = 0, sT = 0;
        const sys = wxApi.getSystemInfoSync();
        if (sys?.safeArea && sys?.windowWidth) {
          sL = Math.max(0, Math.min(64, sys.safeArea.left || 0));
          sR = Math.max(0, Math.min(96, (sys.windowWidth || sw) - (sys.safeArea.right || sw)));
          sT = Math.max(0, Math.min(36, sys.safeArea.top || 0));
        }
        if (typeof wxApi.getMenuButtonBoundingClientRect === 'function') {
          const menu = wxApi.getMenuButtonBoundingClientRect();
          if (menu && menu.left > 0 && sys?.windowWidth) {
            const capsuleW = Math.max(0, sys.windowWidth - menu.left + 8);
            sR = Math.max(sR, Math.min(116, capsuleW));
          }
        }
        _wxSafeCache = { safeL: sL, safeR: sR, safeT: sT, winW: sw };
      }
      safeL = _wxSafeCache.safeL;
      safeR = _wxSafeCache.safeR;
      safeT = _wxSafeCache.safeT;
    } else if (sw / sh > 1.98) {
      // 20:9 / 21:9 全面屏刘海安全内缩
      safeL = Math.round(sw * 0.022);
      safeR = Math.round(sw * 0.022);
    }
  } catch {
    /* ignore */
  }
  const availW = Math.max(280, sw - safeL - safeR);
  const availH = Math.max(220, sh - safeT);
  const u = Math.min(availW / DESIGN_W, availH / DESIGN_H);
  _vpCacheW = sw;
  _vpCacheH = sh;
  _vpCache = {
    w: sw,
    h: sh,
    u,
    extraW: availW - DESIGN_W * u,
    extraH: availH - DESIGN_H * u,
    safeL,
    safeR,
    safeT,
  };
  return _vpCache;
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
  const x = vp.safeL + dx * vp.u + vp.extraW * ax;
  const y = vp.safeT + dy * vp.u + vp.extraH * ay;
  return { x, y, w, h, cx: x + w * 0.5, cy: y + h * 0.5 };
}

export const WEAPON_ICON_MAP: Record<WeaponId, BrawlIconId> = {
  bazooka: 'w_bazooka',
  grenade: 'w_grenade',
  cluster: 'w_grenade',
  banana: 'w_banana',
  holy: 'w_grenade',
  dynamite: 'w_dynamite',
  sheep: 'w_dynamite',
  petrol: 'w_grenade',
  shotgun: 'w_shotgun',
  bat: 'w_bat',
  firepunch: 'w_bat',
  blowtorch: 'w_jetpack',
  drill: 'w_jetpack',
  girder: 'w_bat',
  rope: 'w_bat',
  parachute: 'w_jetpack',
  teleport: 'w_airstrike',
  airstrike: 'w_airstrike',
  jetpack: 'w_jetpack',
};

const CUSTOM_VECTOR_WEAPONS: ReadonlySet<WeaponId> = new Set<WeaponId>([
  'cluster',
  'holy',
  'sheep',
  'petrol',
  'firepunch',
  'blowtorch',
  'drill',
  'girder',
  'rope',
  'parachute',
  'teleport',
]);

/** 统一绘制 14 把武器图标：原 8 武走高精体素图集，新增 6 武走粗描边 Supercell 定制矢量图标（0 Emoji） */
export function drawWeaponIcon(
  ctx: CanvasRenderingContext2D,
  wid: WeaponId,
  cx: number,
  cy: number,
  size: number,
  dimmed = false,
): void {
  if (!CUSTOM_VECTOR_WEAPONS.has(wid)) {
    if (dimmed) drawDimmedBrawlIcon(ctx, WEAPON_ICON_MAP[wid], cx, cy, size);
    else drawBrawlIcon(ctx, WEAPON_ICON_MAP[wid], cx, cy, size);
    return;
  }

  ctx.save();
  ctx.translate(cx, cy);
  const s = size / 100;
  ctx.scale(s, s);
  if (dimmed) ctx.globalAlpha *= 0.45;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (wid === 'holy') {
    // 圣光金鸭蛋：光晕 + 纯金蛋身 + 绯红腰带 + 顶戴纯金圣十字
    const halo = ctx.createRadialGradient(0, -4, 6, 0, -4, 44);
    halo.addColorStop(0, 'rgba(255, 246, 150, 0.75)');
    halo.addColorStop(1, 'rgba(255, 210, 40, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, -4, 44, 0, Math.PI * 2);
    ctx.fill();

    // 圣十字冠
    ctx.fillStyle = '#fff066';
    ctx.strokeStyle = BS_INK;
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.roundRect(-5, -42, 10, 26, 3);
    ctx.roundRect(-14, -34, 28, 9, 3);
    ctx.fill();
    ctx.stroke();

    // 24K 金蛋躯干
    const eg = ctx.createLinearGradient(-22, -16, 22, 34);
    eg.addColorStop(0, '#fff699');
    eg.addColorStop(0.5, '#ffc824');
    eg.addColorStop(1, '#c97208');
    ctx.fillStyle = eg;
    ctx.beginPath();
    ctx.ellipse(0, 10, 24, 28, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 绯红腰带 + 宝石
    ctx.fillStyle = '#e62e2d';
    ctx.beginPath();
    ctx.roundRect(-24, 5, 48, 10, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fff9c4';
    ctx.beginPath();
    ctx.arc(0, 10, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (wid === 'cluster') {
    // 破片菠萝弹：钢蓝六角罐 + 赤红腰带 + 四颗高光破片子雷
    ctx.strokeStyle = BS_INK;
    ctx.lineWidth = 4.6;
    const bg = ctx.createLinearGradient(-20, -18, 22, 32);
    bg.addColorStop(0, '#6a82a8');
    bg.addColorStop(1, '#26344d');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.roundRect(-24, -14, 48, 48, 14);
    ctx.fill();
    ctx.stroke();

    // 顶部黄铜拉环
    ctx.fillStyle = '#f2c138';
    ctx.beginPath();
    ctx.roundRect(-10, -28, 20, 14, 4);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(16, -22, 9, 0, Math.PI * 2);
    ctx.strokeStyle = '#ffe052';
    ctx.lineWidth = 4.2;
    ctx.stroke();

    // 赤红危险条与子雷凸珠
    ctx.strokeStyle = BS_INK;
    ctx.lineWidth = 4.0;
    ctx.fillStyle = '#ff4030';
    ctx.beginPath();
    ctx.roundRect(-25, 4, 50, 11, 3);
    ctx.fill();
    ctx.stroke();
    for (const [px, py] of [[-12, -4], [12, -4], [-12, 24], [12, 24]]) {
      ctx.fillStyle = '#a8c8f0';
      ctx.beginPath();
      ctx.arc(px, py, 6.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else if (wid === 'sheep') {
    // 暴走自爆鸡/羊：圆白蓬松躯 + 红炸药腰带 + 黄金发条 + 橙喙红冠
    ctx.strokeStyle = BS_INK;
    ctx.lineWidth = 4.4;
    // 顶部发条钥匙
    ctx.fillStyle = '#ffd633';
    ctx.beginPath();
    ctx.roundRect(-4, -36, 8, 14, 2);
    ctx.roundRect(-15, -40, 30, 8, 4);
    ctx.fill();
    ctx.stroke();

    // 胖白身躯
    ctx.fillStyle = '#faf8f2';
    ctx.beginPath();
    ctx.ellipse(-4, 8, 28, 22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 红炸药腰带
    ctx.fillStyle = '#e83428';
    ctx.beginPath();
    ctx.roundRect(-12, -13, 14, 42, 4);
    ctx.fill();
    ctx.stroke();

    // 右侧小头 + 红鸡冠 + 鲜橙尖嘴 + 眼睛
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(21, -2, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ff3b30';
    ctx.beginPath();
    ctx.arc(20, -16, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ff9420';
    ctx.beginPath();
    ctx.moveTo(31, -6);
    ctx.lineTo(42, -1);
    ctx.lineTo(31, 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = BS_INK;
    ctx.beginPath();
    ctx.arc(24, -4, 3, 0, Math.PI * 2);
    ctx.fill();
  } else if (wid === 'petrol') {
    // 汽油燃烧瓶：翠绿斜瓶 + 琥珀油液 + 熊熊橙黄火焰
    ctx.rotate(-0.28);
    ctx.strokeStyle = BS_INK;
    ctx.lineWidth = 4.5;
    // 顶部烈焰
    ctx.fillStyle = '#ff7218';
    ctx.beginPath();
    ctx.moveTo(-12, -24);
    ctx.quadraticCurveTo(0, -48, 12, -24);
    ctx.quadraticCurveTo(0, -14, -12, -24);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fff068';
    ctx.beginPath();
    ctx.arc(0, -28, 6, 0, Math.PI * 2);
    ctx.fill();

    // 瓶身与瓶颈
    ctx.fillStyle = '#2cb86e';
    ctx.beginPath();
    ctx.roundRect(-8, -22, 16, 18, 4);
    ctx.roundRect(-20, -6, 40, 42, 11);
    ctx.fill();
    ctx.stroke();

    // 琥珀汽油液面
    ctx.fillStyle = '#ff9a24';
    ctx.beginPath();
    ctx.roundRect(-16, 10, 32, 22, 7);
    ctx.fill();
    ctx.stroke();
  } else if (wid === 'firepunch') {
    // 火焰升龙翅/拳套：熊熊外焰 + 赤红重拳 + 黄铜护腕
    ctx.strokeStyle = BS_INK;
    ctx.lineWidth = 4.6;
    ctx.fillStyle = '#ff8818';
    ctx.beginPath();
    ctx.moveTo(-34, 18);
    ctx.lineTo(-26, -34);
    ctx.lineTo(-6, -20);
    ctx.lineTo(8, -42);
    ctx.lineTo(24, -18);
    ctx.lineTo(36, -26);
    ctx.lineTo(30, 22);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 赤红拳套主体
    const fg = ctx.createLinearGradient(-16, -16, 18, 22);
    fg.addColorStop(0, '#ff5242');
    fg.addColorStop(1, '#b81a14');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.roundRect(-18, -14, 38, 32, 12);
    ctx.fill();
    ctx.stroke();
    // 拇指块 + 黄铜护腕
    ctx.beginPath();
    ctx.roundRect(-24, -2, 14, 18, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffd238';
    ctx.beginPath();
    ctx.roundRect(-14, 18, 30, 14, 5);
    ctx.fill();
    ctx.stroke();
  } else if (wid === 'blowtorch') {
    // 喷火钻地枪：钴蓝高压焊气罐 + 弯管 + 炽青蓝钻火焰
    ctx.strokeStyle = BS_INK;
    ctx.lineWidth = 4.5;
    // 蓝色高压气罐
    const tg = ctx.createLinearGradient(-34, -10, -8, 32);
    tg.addColorStop(0, '#4caeff');
    tg.addColorStop(1, '#1c58b8');
    ctx.fillStyle = tg;
    ctx.beginPath();
    ctx.roundRect(-34, -6, 24, 42, 8);
    ctx.fill();
    ctx.stroke();

    // 黄铜导管 + 黑铁喷嘴
    ctx.fillStyle = '#f2c138';
    ctx.beginPath();
    ctx.roundRect(-26, -20, 36, 11, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#404a5a';
    ctx.beginPath();
    ctx.roundRect(2, -23, 16, 16, 4);
    ctx.fill();
    ctx.stroke();

    // 炽蓝白等离子钻焰
    ctx.fillStyle = '#42e8ff';
    ctx.beginPath();
    ctx.moveTo(18, -22);
    ctx.lineTo(44, -15);
    ctx.lineTo(18, -8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(18, -19);
    ctx.lineTo(34, -15);
    ctx.lineTo(18, -11);
    ctx.closePath();
    ctx.fill();
  } else if (wid === 'drill') {
    // 气锤钻地机：T 型黑铁握把 + 警示黄高压气缸 + 银钢向下锥钻
    ctx.strokeStyle = BS_INK;
    ctx.lineWidth = 4.6;
    ctx.fillStyle = '#ff4436';
    ctx.beginPath();
    ctx.roundRect(-34, -36, 68, 12, 6);
    ctx.fill();
    ctx.stroke();

    const dg = ctx.createLinearGradient(-16, -24, 16, 10);
    dg.addColorStop(0, '#ffe848');
    dg.addColorStop(1, '#e69808');
    ctx.fillStyle = dg;
    ctx.beginPath();
    ctx.roundRect(-16, -24, 32, 34, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#2d3544';
    ctx.fillRect(-16, -9, 32, 7);

    ctx.fillStyle = '#a8bed8';
    ctx.beginPath();
    ctx.moveTo(-10, 10);
    ctx.lineTo(10, 10);
    ctx.lineTo(0, 42);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (wid === 'girder') {
    // 工程钢梁：斜角蓝钢工字梁 + 黄黑警示铆钉
    ctx.rotate(-0.46);
    ctx.strokeStyle = BS_INK;
    ctx.lineWidth = 4.5;
    const gg = ctx.createLinearGradient(0, -18, 0, 18);
    gg.addColorStop(0, '#96b4d6');
    gg.addColorStop(0.5, '#5a7899');
    gg.addColorStop(1, '#324864');
    ctx.fillStyle = gg;
    ctx.beginPath();
    ctx.roundRect(-42, -16, 84, 32, 5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffe040';
    for (const rx of [-26, 0, 26]) {
      ctx.beginPath();
      ctx.roundRect(rx - 6, -12, 12, 24, 3);
      ctx.fill();
      ctx.stroke();
    }
  } else if (wid === 'rope') {
    // 忍者钩绳：明黄盘绳 + 精钢三爪飞虎抓钩
    ctx.strokeStyle = BS_INK;
    ctx.lineWidth = 7.5;
    ctx.beginPath();
    ctx.moveTo(-34, 34);
    ctx.quadraticCurveTo(-18, 4, 14, -14);
    ctx.stroke();
    ctx.strokeStyle = '#ffdf5c';
    ctx.lineWidth = 3.8;
    ctx.stroke();

    ctx.strokeStyle = BS_INK;
    ctx.lineWidth = 4.4;
    ctx.fillStyle = '#b4c8de';
    ctx.beginPath();
    ctx.moveTo(28, -32);
    ctx.lineTo(36, -6);
    ctx.lineTo(22, -14);
    ctx.lineTo(10, -2);
    ctx.lineTo(14, -18);
    ctx.lineTo(0, -22);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffe052';
    ctx.beginPath();
    ctx.arc(16, -16, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (wid === 'parachute') {
    // 顺风降落伞：红白相间大弧篷 + 收束伞绳 + 吊扣
    ctx.strokeStyle = BS_INK;
    ctx.lineWidth = 3.6;
    for (const cx2 of [-28, -10, 10, 28]) {
      ctx.beginPath();
      ctx.moveTo(cx2, -4);
      ctx.lineTo(0, 32);
      ctx.stroke();
    }
    ctx.lineWidth = 4.6;
    ctx.fillStyle = '#f8f6ee';
    ctx.beginPath();
    ctx.arc(0, -4, 36, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f03a30';
    ctx.beginPath();
    ctx.moveTo(0, -40);
    ctx.arc(0, -4, 36, -Math.PI * 0.68, -Math.PI * 0.32);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffe04a';
    ctx.beginPath();
    ctx.roundRect(-9, 26, 18, 12, 4);
    ctx.fill();
    ctx.stroke();
  } else if (wid === 'teleport') {
    // 空间传送器：青光量子跃迁漩涡 + 传送遥控核
    const halo = ctx.createRadialGradient(0, 0, 5, 0, 0, 42);
    halo.addColorStop(0, 'rgba(110, 252, 255, 0.92)');
    halo.addColorStop(0.6, 'rgba(42, 168, 255, 0.45)');
    halo.addColorStop(1, 'rgba(20, 80, 220, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, 42, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = BS_INK;
    ctx.lineWidth = 5.4;
    ctx.beginPath();
    ctx.arc(0, 0, 24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#62f5ff';
    ctx.lineWidth = 3.4;
    ctx.stroke();

    ctx.strokeStyle = BS_INK;
    ctx.lineWidth = 4.2;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -34);
    ctx.lineTo(10, -8);
    ctx.lineTo(34, 0);
    ctx.lineTo(10, 8);
    ctx.lineTo(0, 34);
    ctx.lineTo(-10, 8);
    ctx.lineTo(-34, 0);
    ctx.lineTo(-10, -8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

// S2 热浪海岛街机（Tropical Heat Arcade）高饱和清爽贴纸色板：深海油青墨线 + 纯白模切外边 + 冲浪松石青 / 火山珊瑚橙 / 热带青柠 / 芒果日落金
export const BS_INK = '#083442';
export const BS_TEAL_INK = '#083442';

export const BS_WHITE_TOP = '#ffffff';
export const BS_WHITE_BOT = '#edf8fa';
export const BS_WHITE_LIP = '#0b4e60';

export const BS_NAVY_TOP = '#11586c';
export const BS_NAVY_BOT = '#083a49';
export const BS_NAVY_LIP = '#042530';

export const BS_BLUE_TOP = '#22dde0';
export const BS_BLUE_BOT = '#04aec0';
export const BS_BLUE_LIP = '#066778';

export const BS_SKY_TOP = '#4ef2f4';
export const BS_SKY_BOT = '#0bc0d2';
export const BS_SKY_LIP = '#077386';

export const BS_CORAL_TOP = '#ff6d3f';
export const BS_CORAL_BOT = '#e63a1e';
export const BS_CORAL_LIP = '#9a1f10';

export const BS_PURPLE_TOP = '#b64af5';
export const BS_PURPLE_BOT = '#7a1ed1';
export const BS_PURPLE_LIP = '#490c82';

export const BS_YELLOW_TOP = '#ffe429';
export const BS_YELLOW_BOT = '#ffa000';
export const BS_YELLOW_LIP = '#c86400';

export const BS_GREEN_TOP = '#8ce826';
export const BS_GREEN_BOT = '#46ba12';
export const BS_GREEN_LIP = '#227208';

export const BS_RED_TOP = '#ff633b';
export const BS_RED_BOT = '#de2c1a';
export const BS_RED_LIP = '#8f160d';

export const BS_ORANGE_TOP = '#ff9e2b';
export const BS_ORANGE_BOT = '#e85810';
export const BS_ORANGE_LIP = '#992e06';

let iconsImg: CanvasImageSource | null = null;
let bannersImg: CanvasImageSource | null = null;
let portraitsImg: CanvasImageSource | null = null;
let fxImg: CanvasImageSource | null = null;
let backdropsImg: CanvasImageSource | null = null;
let emotesImg: CanvasImageSource | null = null;
const backdropTexCache = new Map<BrawlBackdropId, THREE.CanvasTexture>();

let assetsStarted = false;
let assetVer = 1;
const heroPortraitFallbackCache = new Map<HeroId, any>();

export function getBrawlAssetVer(): number {
  return assetVer;
}

function loadImgFallback(url: string): Promise<any> {
  return new Promise((resolve, reject) => {
    const wxApi = (globalThis as any).wx;
    if (wxApi && typeof wxApi.createImage === 'function') {
      const im = wxApi.createImage();
      im.onload = () => resolve(im);
      im.onerror = (e: any) => reject(e);
      im.src = url;
      return;
    }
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
  loader(emotesAtlasUrl)
    .then(im => {
      emotesImg = im as CanvasImageSource;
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
  applyShowcaseWeaponPose(rig, sp.favWeapon, { noShadow: true });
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
  /** 45° 直线切角像素 */
  chamfer?: number;
  /** 顶部向内收窄像素（用于展台透视梯形铭牌） */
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
  /** S2 热浪海岛街机标志性纯白模切贴纸外边（默认 bw >= 3.2 自动开启） */
  stickerRim?: boolean;
  stickerCol?: string;
  stickerW?: number;
}

export interface S2CircleOpts {
  topCol: string;
  botCol: string;
  borderW?: number;
  borderCol?: string;
  stickerRim?: number;
  stickerCol?: string;
  innerRingCol?: string;
  innerRingW?: number;
  gloss?: boolean;
  shadowAlpha?: number;
  glowCol?: string;
  glowW?: number;
}

/** S2 热浪海岛街机标志性纯白双环模切圆形按钮/徽章（干净零噪点、深油青内圈 + 纯白外贴纸边 + 轻盈顶光） */
export function drawS2Circle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  opts: S2CircleOpts,
): void {
  const bw = opts.borderW ?? Math.max(2.6, r * 0.085);
  const sRim = opts.stickerRim ?? Math.max(2.8, r * 0.095);
  const borderCol = opts.borderCol ?? BS_INK;
  const shadowAlpha = opts.shadowAlpha ?? 0.28;
  const outerR = r + sRim;

  ctx.save();
  // 1. 柔和海岛悬空投影
  if (shadowAlpha > 0.01) {
    ctx.beginPath();
    ctx.arc(cx + 1.5, cy + Math.max(3, r * 0.09), outerR, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(4, 34, 46, ${shadowAlpha})`;
    ctx.fill();
  }

  // 2. 可选选中辉光
  if (opts.glowCol) {
    ctx.beginPath();
    ctx.arc(cx, cy, outerR + (opts.glowW ?? 4) * 0.5, 0, Math.PI * 2);
    ctx.strokeStyle = opts.glowCol;
    ctx.lineWidth = opts.glowW ?? 5;
    ctx.stroke();
  }

  // 3. 最外层纯白模切贴纸边
  if (sRim > 0.4) {
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx.fillStyle = opts.stickerCol ?? '#ffffff';
    ctx.fill();
  }

  // 4. 深海油青结构底圈
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = borderCol;
  ctx.fill();

  // 5. 内部明快渐变色盘
  const innerR = Math.max(2, r - bw);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
  const g = ctx.createLinearGradient(cx, cy - innerR, cx, cy + innerR);
  g.addColorStop(0, opts.topCol);
  g.addColorStop(1, opts.botCol);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.clip();

  // 清爽上半圆弧微高光（街机光泽但不脏腻）
  if (opts.gloss !== false) {
    ctx.beginPath();
    ctx.ellipse(cx, cy - innerR * 0.56, innerR * 0.78, innerR * 0.42, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.fill();
  }
  ctx.restore();

  // 6. 可选内色环（如倒计时圆盘的松石青内环、阵营头像的青柠/珊瑚内环）
  if (opts.innerRingCol) {
    const rw = opts.innerRingW ?? Math.max(3, r * 0.11);
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(2, innerR - rw * 0.5), 0, Math.PI * 2);
    ctx.strokeStyle = opts.innerRingCol;
    ctx.lineWidth = rw;
    ctx.stroke();
  }
  ctx.restore();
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
  const useChamfer = opts.chamfer !== undefined ? opts.chamfer > 0 : h >= 28;
  const r = opts.chamfer ?? opts.radius ?? 10;
  const bw = opts.borderW ?? 4.8;
  const lipH = opts.lipH ?? 7;
  const borderCol = opts.borderCol ?? BS_INK;
  const shadowAlpha = opts.shadowAlpha ?? 0.30;
  const topInsetX = opts.topInsetX ?? 0;
  const totalH = h + lipH;
  const useStickerRim = opts.stickerRim ?? bw >= 3.2;
  const stickerPad = opts.stickerW ?? Math.min(4.2, Math.max(2.6, bw * 0.72));

  ctx.save();

  // 1. 清爽海岛投影（深油青冷调投影，绝不脏黑）
  if (shadowAlpha > 0.01) {
    traceShape(ctx, x + 2, y + 5, w, totalH, r, skew, useChamfer, topInsetX);
    ctx.fillStyle = `rgba(4, 34, 46, ${shadowAlpha})`;
    ctx.fill();
    if (bw > 0) {
      ctx.strokeStyle = `rgba(4, 34, 46, ${shadowAlpha * 0.72})`;
      ctx.lineWidth = (useStickerRim ? bw + 0.9 : bw) * 2;
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
  }

  // 2. 可选外部选中辉光
  if (opts.glowCol) {
    traceShape(ctx, x - 2, y - 2, w + 4, totalH + 4, r + 2, skew, useChamfer, topInsetX);
    ctx.strokeStyle = opts.glowCol;
    ctx.lineWidth = (opts.glowW ?? 7) + bw * 1.6;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }

  // 3. S2 标志性纯白模切贴纸外边（仅比原外框多 ~0.9px，零画布裁切风险）
  if (useStickerRim && bw > 0) {
    traceShape(ctx, x, y, w, totalH, r, skew, useChamfer, topInsetX);
    ctx.fillStyle = opts.stickerCol ?? '#ffffff';
    ctx.fill();
    ctx.strokeStyle = opts.stickerCol ?? '#ffffff';
    ctx.lineWidth = (bw + 0.9) * 2;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }

  // 4. 深海油青内层结构描边（介于纯白外边与主色面之间，勾出利落街机轮廓）
  const darkOutW = useStickerRim ? Math.max(1.2, bw + 0.9 - stickerPad) : bw;
  if (bw > 0) {
    traceShape(ctx, x, y, w, totalH, r, skew, useChamfer, topInsetX);
    ctx.fillStyle = borderCol;
    ctx.fill();
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = darkOutW * 2;
    ctx.lineJoin = useChamfer ? 'miter' : 'round';
    ctx.miterLimit = 3;
    ctx.stroke();
  }

  // 5. 内部干净明快街机色盘 + 底部立体厚唇（告别繁琐四棱切面，1:1 对齐 S2 清爽质感！）
  ctx.save();
  traceShape(ctx, x, y, w, totalH, r, skew, useChamfer, topInsetX);
  ctx.clip();

  const botLipCol = opts.lipCol ?? mixHex(opts.botCol, '#04222c', 0.45);
  if (lipH > 0.2) {
    ctx.fillStyle = botLipCol;
    ctx.fillRect(x - Math.abs(skew * totalH) - 24, y - 4, w + Math.abs(skew * totalH) * 2 + 48, totalH + 8);
  }

  // 主色面板（留出底部 lipH 像素展示清晰厚唇）
  const faceH = Math.max(4, totalH - Math.max(0, lipH));
  ctx.save();
  ctx.beginPath();
  ctx.rect(x - Math.abs(skew * totalH) - 32, y - 4, w + Math.abs(skew * totalH) * 2 + 64, faceH + 4);
  ctx.clip();

  const grad = ctx.createLinearGradient(0, y, 0, y + faceH);
  grad.addColorStop(0, opts.topCol);
  grad.addColorStop(1, opts.botCol);
  ctx.fillStyle = grad;
  ctx.fillRect(x - Math.abs(skew * totalH) - 32, y - 4, w + Math.abs(skew * totalH) * 2 + 64, faceH + 8);

  // 克制清爽的街机斜向玻璃反光带（仅大面积彩卡）
  if (opts.sheen !== false && h >= 38) {
    const padX = Math.abs(skew * totalH) * 0.5;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.11)';
    ctx.beginPath();
    ctx.moveTo(x + w * 0.22 - padX, y - 6);
    ctx.lineTo(x + w * 0.44 - padX, y - 6);
    ctx.lineTo(x + w * 0.26 - padX, y + faceH + 6);
    ctx.lineTo(x + w * 0.04 - padX, y + faceH + 6);
    ctx.closePath();
    ctx.fill();
  }

  // 顶部清脆薄高光条
  const glintA = opts.topGlint ?? 0.36;
  if (glintA > 0.01) {
    ctx.fillStyle = `rgba(255, 255, 255, ${glintA})`;
    ctx.fillRect(x - Math.abs(skew * totalH) - 32, y + 1.5, w + Math.abs(skew * totalH) * 2 + 64, Math.max(2, Math.min(5, faceH * 0.065)));
  }
  ctx.restore();

  // 主面与底唇间的微亮分界线（提升精致立体度）
  if (lipH >= 3) {
    ctx.fillStyle = 'rgba(0, 28, 38, 0.18)';
    ctx.fillRect(x - Math.abs(skew * totalH) - 32, y + faceH - 1, w + Math.abs(skew * totalH) * 2 + 64, 1.5);
  }

  if (opts.innerWhiteRim && opts.innerWhiteRim > 0) {
    const inset = opts.innerWhiteRim * 0.5 + 2.2;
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
    ctx.strokeStyle = opts.innerRimCol ?? 'rgba(255,255,255,0.62)';
    ctx.lineWidth = opts.innerWhiteRim;
    ctx.lineJoin = useChamfer ? 'miter' : 'round';
    ctx.stroke();
  }

  ctx.restore();

  // 6. 锐利内缘深油青描边，令外白边 + 深油青线 + 主色面三层严丝合缝！
  if (bw > 0) {
    traceShape(ctx, x, y, w, totalH, r, skew, useChamfer, topInsetX);
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = useStickerRim ? Math.max(2.6, bw * 0.68) : bw;
    ctx.lineJoin = useChamfer ? 'miter' : 'round';
    ctx.miterLimit = 3;
    ctx.stroke();
  }
  ctx.restore();
}

/** S2 热浪海岛街机左上角指挥官头像框（纯白模切外框 + 深油青锐边 + 热带翠绿清爽底 + 3D 英雄肖像） */
export function drawA1CommanderAvatar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  heroId: HeroId,
): void {
  const skew = -0.21;
  // 1. 外层纯白卡片底框
  drawSkewPanel(ctx, x, y, w, h, {
    skew,
    chamfer: 8,
    topCol: '#ffffff',
    botCol: '#e9f6f8',
    lipCol: BS_NAVY_LIP,
    lipH: 4,
    borderW: 4.5,
    sheen: false,
    stickerRim: false,
    shadowAlpha: 0.14,
  });

  // 2. 内层热带翠绿海岛视窗（干净无杂色）
  const pad = 8;
  const ix = x + pad;
  const iy = y + pad - 1;
  const iw = w - pad * 2;
  const ih = h + 4 - pad * 2;

  ctx.save();
  traceChamferSkewRect(ctx, ix, iy, iw, ih, 5, skew);
  const bg = ctx.createLinearGradient(0, iy, 0, iy + ih);
  bg.addColorStop(0, '#5ec984');
  bg.addColorStop(1, '#277a54');
  ctx.fillStyle = bg;
  ctx.fill();

  ctx.save();
  ctx.clip();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.beginPath();
  ctx.moveTo(ix + iw * 0.12, iy);
  ctx.lineTo(ix + iw * 0.56, iy);
  ctx.lineTo(ix + iw * 0.24, iy + ih);
  ctx.lineTo(ix - iw * 0.20, iy + ih);
  ctx.closePath();
  ctx.fill();

  drawHeroPortrait(ctx, heroId, ix + iw * 0.5, iy + ih * 0.56, Math.max(iw, ih) * 1.12);
  ctx.restore();

  traceChamferSkewRect(ctx, ix, iy, iw, ih, 5, skew);
  ctx.strokeStyle = BS_INK;
  ctx.lineWidth = 3.8;
  ctx.lineJoin = 'round';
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
  const rawStrokeW = opts.strokeW ?? Math.max(3.6, px * 0.24);
  const cleanInkMode = opts.strokeW !== undefined && opts.strokeW <= 0.5;
  const strokeW = cleanInkMode ? 0 : rawStrokeW + fatten;
  const shadowY = opts.shadowY ?? (cleanInkMode ? 0 : Math.max(2.0, px * 0.105));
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

  if (!cleanInkMode) {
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
  } else if (shadowY > 0.2) {
    ctx.fillStyle = opts.outline ?? 'rgba(8, 52, 66, 0.16)';
    let cx = startX;
    for (let i = 0; i < chars.length; i++) {
      ctx.fillText(chars[i], cx + shadowX, shadowY);
      cx += advs[i] + tracking;
    }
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
    tg.addColorStop(0.75, '#f7fdfe');
    tg.addColorStop(1, '#dcf5f7');
    faceFill = tg;
  }

  ctx.strokeStyle = faceFill;
  ctx.fillStyle = faceFill;
  ctx.lineWidth = fatten;
  let cx = startX;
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
  fillTop = '#ffe429',
  fillBot = '#ff9f00',
  skew = -0.18,
): void {
  const r = Math.min(7, h * 0.44);
  ctx.save();
  traceSkewRoundedRect(ctx, x, y, w, h, r, skew);
  ctx.fillStyle = '#083645';
  ctx.fill();
  ctx.strokeStyle = BS_INK;
  ctx.lineWidth = 3.2;
  ctx.lineJoin = 'round';
  ctx.stroke();

  ctx.save();
  ctx.clip();
  ctx.fillStyle = 'rgba(18, 86, 104, 0.55)';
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
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.fillRect(x - 24, y + 2.5, fw + 28, Math.max(2.5, (h - 5) * 0.34));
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
    ctx.drawImage(iconsImg, sx + 1, sy + 1, sw - 2, sh - 2, -size * 0.5, -size * 0.5, size, size);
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

/** 绘制 worm-22 12 格高精体素表情 / 墓碑 / IAA 激励视频与星徽箱图标（1px UV 安全内缩零出血） */
export function drawBrawlEmoteIcon(
  ctx: CanvasRenderingContext2D,
  id: BrawlEmoteIconId,
  cx: number,
  cy: number,
  size: number,
  rot = 0,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  if (rot !== 0) ctx.rotate(rot);
  if (emotesImg) {
    const [sx, sy, sw, sh] = BRAWL_EMOTES[id];
    ctx.drawImage(emotesImg, sx + 1, sy + 1, sw - 2, sh - 2, -size * 0.5, -size * 0.5, size, size);
  } else {
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.36, 0, Math.PI * 2);
    ctx.fillStyle = '#ffe135';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = BS_INK;
    ctx.stroke();
  }
  ctx.restore();
}

/** 绘制经典石碑或鸭皇冠座碑矢量预览（配合黄金咸鱼碑/黄金马桶碑图集覆盖全部 4 款墓碑） */
export function drawGraveIcon(
  ctx: CanvasRenderingContext2D,
  graveId: 'classic' | 'salted_fish' | 'gold_toilet' | 'crown_duck',
  cx: number,
  cy: number,
  size: number,
): void {
  if (graveId === 'salted_fish') {
    drawBrawlEmoteIcon(ctx, 'grave_fish', cx, cy, size);
    return;
  }
  if (graveId === 'gold_toilet') {
    drawBrawlEmoteIcon(ctx, 'grave_toilet', cx, cy, size);
    return;
  }
  ctx.save();
  ctx.translate(cx, cy);
  const s = size / 100;
  ctx.scale(s, s);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = BS_INK;
  ctx.lineWidth = 5;

  // 石座
  ctx.fillStyle = graveId === 'crown_duck' ? '#3a4f7a' : '#7b8aa0';
  ctx.beginPath();
  ctx.roundRect(-30, 18, 60, 22, 6);
  ctx.fill();
  ctx.stroke();

  // 碑体
  ctx.fillStyle = graveId === 'crown_duck' ? '#6b86bf' : '#aebcd0';
  ctx.beginPath();
  ctx.roundRect(-22, -22, 44, 42, [18, 18, 4, 4]);
  ctx.fill();
  ctx.stroke();

  if (graveId === 'classic') {
    // 经典十字刻痕
    ctx.fillStyle = '#53627a';
    ctx.fillRect(-4, -12, 8, 24);
    ctx.fillRect(-11, -5, 22, 7);
  } else {
    // 传奇三齿王冠顶饰
    ctx.fillStyle = '#ffd629';
    ctx.beginPath();
    ctx.moveTo(-22, -18);
    ctx.lineTo(-26, -38);
    ctx.lineTo(-10, -28);
    ctx.lineTo(0, -44);
    ctx.lineTo(10, -28);
    ctx.lineTo(26, -38);
    ctx.lineTo(22, -18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#38d9ff';
    ctx.beginPath();
    ctx.arc(0, -24, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

/** 零系统 Emoji 工业级硬朗折角矢量箭头（替代 ‹ › ▴ ▾ ▸▸） */
export function drawVectorChevron(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  dir: 'left' | 'right' | 'up' | 'down',
  color = '#ffffff',
  double = false,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  const rot =
    dir === 'right' ? 0 : dir === 'down' ? Math.PI * 0.5 : dir === 'left' ? Math.PI : -Math.PI * 0.5;
  ctx.rotate(rot);
  const s = size * 0.5;
  const offsets = double ? [-s * 0.42, s * 0.42] : [0];

  const strokeOne = (ox: number, oy: number, col: string, lw: number) => {
    ctx.strokeStyle = col;
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const dx of offsets) {
      ctx.beginPath();
      ctx.moveTo(dx - s * 0.36 + ox, -s * 0.62 + oy);
      ctx.lineTo(dx + s * 0.34 + ox, oy);
      ctx.lineTo(dx - s * 0.36 + ox, s * 0.62 + oy);
      ctx.stroke();
    }
  };

  strokeOne(1.2, Math.max(2, size * 0.12), BS_INK, Math.max(4.5, size * 0.44));
  strokeOne(0, 0, BS_INK, Math.max(4.5, size * 0.44));
  strokeOne(0, 0, color, Math.max(2.4, size * 0.22));
  ctx.restore();
}

/** 零系统 Emoji 工业级粗黑边矢量对勾（替代 ✓） */
export function drawVectorCheck(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  color = '#ffffff',
): void {
  ctx.save();
  ctx.translate(cx, cy);
  const s = size * 0.5;
  for (const [ox, oy, col, lw] of [
    [1, Math.max(2, size * 0.1), BS_INK, Math.max(5, size * 0.44)],
    [0, 0, BS_INK, Math.max(5, size * 0.44)],
    [0, 0, color, Math.max(2.6, size * 0.23)],
  ] as const) {
    ctx.strokeStyle = col;
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-s * 0.58 + ox, s * 0.04 + oy);
    ctx.lineTo(-s * 0.14 + ox, s * 0.48 + oy);
    ctx.lineTo(s * 0.62 + ox, -s * 0.44 + oy);
    ctx.stroke();
  }
  ctx.restore();
}

/** 零 ctx.filter 跨端兼容（微信小游戏 Canvas2D 与旧版 iOS WebKit 100% 生效）：绘制深蓝凹槽空星底座 */
export function drawEmptyBrawlStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
): void {
  const outerR = size * 0.44;
  const innerR = outerR * 0.45;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI * 0.5 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? outerR : innerR;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(4, size * 0.12);
  ctx.strokeStyle = BS_INK;
  ctx.stroke();
  const g = ctx.createLinearGradient(0, -outerR, 0, outerR);
  g.addColorStop(0, '#145566');
  g.addColorStop(1, '#093442');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = Math.max(1.8, size * 0.04);
  ctx.strokeStyle = 'rgba(130, 228, 238, 0.38)';
  ctx.stroke();
  ctx.restore();
}

let dimScratchCanvas: HTMLCanvasElement | OffscreenCanvas | null = null;
let dimScratchCtx: CanvasRenderingContext2D | null = null;

/** 零 ctx.filter 跨端兼容压暗置灰图标（单持久化 256×256 暂存画布 source-atop 混色，0 额外内存泄漏） */
export function drawDimmedBrawlIcon(
  ctx: CanvasRenderingContext2D,
  icon: BrawlIconId,
  cx: number,
  cy: number,
  size: number,
  tintCol = 'rgba(18, 26, 48, 0.58)',
  alpha = 0.72,
): void {
  if (!dimScratchCanvas) {
    const created = makeCanvas(256, 256);
    dimScratchCanvas = created;
    dimScratchCtx = created ? (created.getContext('2d') as CanvasRenderingContext2D) : null;
  }
  const g = dimScratchCtx;
  const sc = dimScratchCanvas;
  if (!g || !sc) {
    ctx.save();
    ctx.globalAlpha *= alpha;
    drawBrawlIcon(ctx, icon, cx, cy, size);
    ctx.restore();
    return;
  }
  const pad = Math.min(256, Math.max(32, Math.ceil(size * 1.25)));
  g.clearRect(0, 0, pad, pad);
  g.save();
  g.globalCompositeOperation = 'source-over';
  drawBrawlIcon(g, icon, pad * 0.5, pad * 0.5, size);
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = tintCol;
  g.fillRect(0, 0, pad, pad);
  g.restore();

  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.drawImage(sc as CanvasImageSource, 0, 0, pad, pad, cx - pad * 0.5, cy - pad * 0.5, pad, pad);
  ctx.restore();
}

/** 零系统 Emoji 工业级双竖杠暂停图标（替代 ❚❚） */
export function drawVectorPauseBars(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  w: number,
  h: number,
  color = '#ffffff',
): void {
  const barW = Math.max(5, w * 0.3);
  const gap = Math.max(4, w * 0.22);
  ctx.save();
  for (const sx of [-1, 1]) {
    const bx = cx + sx * (gap * 0.5 + barW * 0.5) - barW * 0.5;
    const by = cy - h * 0.5;
    ctx.fillStyle = BS_INK;
    ctx.fillRect(bx - 2.5, by - 2.5, barW + 5, h + 7);
    ctx.fillStyle = color;
    ctx.fillRect(bx, by, barW, h);
  }
  ctx.restore();
}

/** 主按钮周期性动态斜切流光扫掠（让【对战出击!】等核心 CTA 具备商业级呼吸诱惑力） */
export function drawSweepSheen(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  phase01: number,
  skew = -0.22,
  alpha = 0.34,
): void {
  if (phase01 <= 0 || phase01 >= 1) return;
  ctx.save();
  traceChamferSkewRect(ctx, x + 6, y + 6, w - 12, h - 8, 8, skew);
  ctx.clip();
  const sweepX = x - h * 0.6 + (w + h * 1.4) * phase01;
  const bandW = Math.max(36, w * 0.16);
  const g = ctx.createLinearGradient(sweepX - bandW, y, sweepX + bandW, y);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.5, `rgba(255,255,255,${alpha})`);
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(sweepX - bandW, y - 8);
  ctx.lineTo(sweepX + bandW, y - 8);
  ctx.lineTo(sweepX + bandW - h * 0.38, y + h + 8);
  ctx.lineTo(sweepX - bandW - h * 0.38, y + h + 8);
  ctx.closePath();
  ctx.fill();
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
    ctx.globalAlpha *= 0.72;
  }
  drawHeroPortrait(ctx, heroId, x + w * 0.5, y + h * 0.47 + (opts.portraitOffsetY ?? 0), pSize);
  if (opts.locked) {
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(14, 22, 44, 0.34)';
    ctx.fillRect(x - 20, y - 10, w + 40, h + 20);
  }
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

/** S2 热浪海岛街机：纯白模切外边 + 珊瑚红斜切数字角标 */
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
    topCol: BS_CORAL_TOP,
    botCol: BS_CORAL_BOT,
    lipCol: BS_CORAL_LIP,
    lipH: 3,
    borderW: 4.2,
    stickerRim: true,
    shadowAlpha: 0.28,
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

let brawlCanvasCreatedCount = 0;
export function getBrawlCanvasCreatedCount(): number {
  return brawlCanvasCreatedCount;
}

export class BrawlQuad {
  readonly mesh: THREE.Mesh;
  private mat: THREE.MeshBasicMaterial;
  private canvas: any = null;
  private ctx2d: CanvasRenderingContext2D | null = null;
  private tex: THREE.CanvasTexture | null = null;
  private canvasW = 0;
  private canvasH = 0;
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

  /** 单实例持久复用同一张离屏 Canvas 与同一张 CanvasTexture（杜绝微信 wx.createCanvas 泄漏！） */
  private renderToReusableCanvas(
    cw: number,
    ch: number,
    logicalW: number,
    logicalH: number,
    drawFn: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  ): void {
    if (!this.canvas) {
      this.canvas = makeCanvas(cw, ch);
      this.ctx2d = this.canvas.getContext('2d') as CanvasRenderingContext2D;
      this.canvasW = cw;
      this.canvasH = ch;
      brawlCanvasCreatedCount++;
      this.tex = new THREE.CanvasTexture(this.canvas as HTMLCanvasElement);
      this.tex.colorSpace = THREE.SRGBColorSpace;
      this.tex.minFilter = THREE.LinearFilter;
      this.tex.magFilter = THREE.LinearFilter;
      this.tex.generateMipmaps = false;
      this.mat.map = this.tex;
      this.mat.needsUpdate = true;
    } else if (this.canvasW !== cw || this.canvasH !== ch) {
      this.canvas.width = cw;
      this.canvas.height = ch;
      this.canvasW = cw;
      this.canvasH = ch;
      // 尺寸变更后通知 WebGL 重新分配纹理存储，但不新建 Canvas 实例
      this.tex?.dispose();
      this.tex = new THREE.CanvasTexture(this.canvas as HTMLCanvasElement);
      this.tex.colorSpace = THREE.SRGBColorSpace;
      this.tex.minFilter = THREE.LinearFilter;
      this.tex.magFilter = THREE.LinearFilter;
      this.tex.generateMipmaps = false;
      this.mat.map = this.tex;
      this.mat.needsUpdate = true;
    }

    const ctx = this.ctx2d!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    ctx.save();
    ctx.scale(cw / logicalW, ch / logicalH);
    drawFn(ctx, logicalW, logicalH);
    ctx.restore();
    if (this.tex) this.tex.needsUpdate = true;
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
    const dpr = Math.max(1, Math.min(PERF.spec.uiMaxDpr, L.dpr || 1));
    let cw = Math.max(8, Math.ceil(rw * dpr));
    let ch = Math.max(8, Math.ceil(rh * dpr));
    const maxSide = PERF.spec.uiMaxCanvasSide;
    if (cw > maxSide || ch > maxSide) {
      const k = maxSide / Math.max(cw, ch);
      cw = Math.max(8, Math.round(cw * k));
      ch = Math.max(8, Math.round(ch * k));
    }
    const fullKey = `D${dw}x${dh}->${cw}x${ch}|a${assetVer}|f${BODY_FONT.version}|${stateKey}`;

    if (fullKey !== this.cacheKey) {
      this.cacheKey = fullKey;
      this.renderToReusableCanvas(cw, ch, dw, dh, drawFn);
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
    const dpr = Math.max(1, Math.min(PERF.spec.uiMaxDpr, L.dpr || 1));
    let cw = Math.max(8, Math.ceil(rw * dpr));
    let ch = Math.max(8, Math.ceil(rh * dpr));
    const maxSide = PERF.spec.uiMaxCanvasSide;
    if (cw > maxSide || ch > maxSide) {
      const k = maxSide / Math.max(cw, ch);
      cw = Math.max(8, Math.round(cw * k));
      ch = Math.max(8, Math.round(ch * k));
    }
    const fullKey = `${cw}x${ch}|a${assetVer}|f${BODY_FONT.version}|${stateKey}`;

    if (fullKey !== this.cacheKey) {
      this.cacheKey = fullKey;
      this.renderToReusableCanvas(cw, ch, rw, rh, drawFn);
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

// ================================================================ 商业级飞币 / 飞钻 / 飞奖章 Bezier 粒子与滚字反馈层

interface FlyParticle {
  icon: BrawlIconId;
  x0: number;
  y0: number;
  cx: number;
  cy: number;
  x1: number;
  y1: number;
  t: number;
  delay: number;
  dur: number;
  size: number;
  rotSpd: number;
  onArrive?: () => void;
}

export class UiFlyOverlay {
  private quad: BrawlQuad;
  private items: FlyParticle[] = [];
  private tickBucket = 0;

  constructor(private L: UiLayer) {
    this.quad = new BrawlQuad(L.text.scene, 39);
  }

  get active(): boolean {
    return this.items.length > 0;
  }

  spawnBurst(
    icon: BrawlIconId,
    fromDx: number,
    fromDy: number,
    toDx: number,
    toDy: number,
    count = 8,
    onArriveEach?: () => void,
  ): void {
    const n = Math.max(1, Math.min(18, count));
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
      const rad = 36 + Math.random() * 68;
      const midX = (fromDx + toDx) * 0.5 + Math.cos(ang) * rad;
      const midY = Math.min(fromDy, toDy) - 65 - Math.random() * 90 + Math.sin(ang) * rad * 0.45;
      this.items.push({
        icon,
        x0: fromDx + (Math.random() - 0.5) * 28,
        y0: fromDy + (Math.random() - 0.5) * 24,
        cx: midX,
        cy: midY,
        x1: toDx,
        y1: toDy,
        t: 0,
        delay: i * 0.042,
        dur: 0.48 + Math.random() * 0.14,
        size: 42 + (i % 3) * 5,
        rotSpd: (Math.random() - 0.5) * 6,
        onArrive: onArriveEach,
      });
    }
  }

  draw(vp: UiViewport, dt: number): void {
    if (this.items.length === 0) {
      this.quad.hide();
      return;
    }

    const step = Math.min(0.05, Math.max(0.001, dt));
    for (let i = this.items.length - 1; i >= 0; i--) {
      const p = this.items[i];
      if (p.delay > 0) {
        p.delay -= step;
        continue;
      }
      p.t += step / p.dur;
      if (p.t >= 1) {
        p.onArrive?.();
        this.items.splice(i, 1);
      }
    }

    if (this.items.length === 0) {
      this.quad.hide();
      return;
    }

    this.tickBucket = (this.tickBucket + 1) % 100000;
    this.quad.place(
      this.L,
      vp,
      0,
      0,
      DESIGN_W,
      DESIGN_H,
      0.5,
      0.5,
      `fly|${this.tickBucket}`,
      ctx => {
        for (const p of this.items) {
          if (p.delay > 0) continue;
          const k = Math.max(0, Math.min(1, p.t));
          const ease = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
          const inv = 1 - ease;
          const x = inv * inv * p.x0 + 2 * inv * ease * p.cx + ease * ease * p.x1;
          const y = inv * inv * p.y0 + 2 * inv * ease * p.cy + ease * ease * p.y1;
          const pop = k < 0.2 ? 0.55 + (k / 0.2) * 0.6 : k > 0.85 ? 1.15 - ((k - 0.85) / 0.15) * 0.35 : 1.15;
          drawBrawlIcon(ctx, p.icon, x, y, p.size * pop, k * p.rotSpd);
        }
      },
    );
  }

  dispose(): void {
    this.quad.dispose();
  }
}
