// 《嘎嘎乱炸》C1 荒野乱斗轻量竞技场风实战 HUD（WormHud · worm-18 经典百战天虫锁角微调与按住蓄力版）
// - 顶部中央：环形动态倒计时圆盘 + 双阵营圆形小队头像豆（阵亡灰化叠红叉）+ 半透明顺逆风流线胶囊
// - 左上战术条：【暂停】 + 【全岛远景】 + 【跳过回合】轻量胶囊
// - 左下 C1 圆形纯走位摇杆：球头沿水平导轨顺滑跟手，纯管左右微调走位与转向（彻底解耦瞄准与镜头，仅喷气包开启纵向推力）
// - 右侧独立 C1 垂直仰角滑杆：-70°..+85° 连续拖柄 + 顶底 ±1° 微调步进钮，松手稳固锁角；配合角色旁常驻全息量角器与「上次 XX%」记忆刻度
// - 右下经典百战天虫三大圆钮：单枚大号【当前武器】球（点击居中弹出 4×2 巨图标全军火库）+ 翠绿【跳跃 · 双击空翻】球 + 超大琥珀金【按住蓄力 / 开火】主球（支持往返蓄力与滑出松手取消发射）
import type { HeroId } from '../../core/worm/campaign';
import {
  DEFAULT_EQUIPPED_EMOTES,
  EMOTE_SPECS,
  type EmoteId,
} from '../../core/worm/cosmetics';
import {
  CARD_COSTS,
  CELL,
  FUSE_WEAPONS,
  GH,
  GIRDER_ANGLES_DEG,
  GW,
  HALF_W,
  JETPACK_DROP_WEAPONS,
  SIM_CFG,
  WEAPON_IDS,
  WEAPON_ROWS,
  WEAPONS,
  type WeaponId,
} from '../../core/worm/data';
import {
  MUTATOR_TEXT,
  WEAPON_TEXT,
} from '../../core/worm/names';
import { getMapSpec } from '../../core/worm/maps';
import {
  GADGET_SPECS,
  getRankInfo,
  type IslandGadgetKind,
} from '../../core/worm/ranked';
import { V3 } from '../engine/world';
import { RENDER_LOOK } from '../look/pbr';
import { cycleQualityTier, getQualityLabel, PERF } from '../look/perf';
import { worldToUi, type UiLayer } from '../ui3d/layer';
import { Spring } from '../ui3d/vox';
import type { Sim, Worm } from '../../core/worm/sim';
import {
  BS_BLUE_BOT,
  BS_BLUE_LIP,
  BS_BLUE_TOP,
  BS_GREEN_BOT,
  BS_GREEN_LIP,
  BS_GREEN_TOP,
  BS_INK,
  BS_NAVY_BOT,
  BS_NAVY_LIP,
  BS_NAVY_TOP,
  BS_ORANGE_BOT,
  BS_ORANGE_LIP,
  BS_ORANGE_TOP,
  BS_PURPLE_BOT,
  BS_PURPLE_TOP,
  BS_RED_BOT,
  BS_RED_LIP,
  BS_RED_TOP,
  BS_SKY_BOT,
  BS_SKY_LIP,
  BS_SKY_TOP,
  BS_YELLOW_BOT,
  BS_YELLOW_TOP,
  BrawlQuad,
  DESIGN_H,
  DESIGN_W,
  WEAPON_ICON_MAP,
  drawBrawlEmoteIcon,
  drawBrawlIcon,
  drawBrawlProgressBar,
  drawBrawlText,
  drawDimmedBrawlIcon,
  drawHeroPortrait,
  drawSkewPanel,
  drawVectorChevron,
  drawVectorPauseBars,
  drawWeaponIcon,
  getBrawlAssetVer,
  makeUiViewport,
  mapDesignRect,
  type UiViewport,
} from './brawlUiKit';

export interface HudActions {
  onSelectWeapon?: (w: WeaponId) => void;
  onCycleOption?: () => void;
  onToggleOverview?: () => void;
  onTogglePause?: () => void;
  onResumeBattle?: () => void;
  onRestartBattle?: () => void;
  onReturnLobby?: () => void;
  onToggleMusic?: () => void;
  onToggleSfx?: () => void;
  isMusicOn?: () => boolean;
  isSfxOn?: () => boolean;
  onOpenSlot?: () => void;
  onJump?: () => void;
  onBackflip?: () => void;
  onCycleSpecies?: () => void;
  onCycleMove?: () => void;
  onCycleRule?: () => void;
  onToggleLeap?: () => void;
  onPickCard?: (slotIdx: number) => void;
  onEndTurn?: () => void;
  onSetAim?: (aimRad: number, facing?: 1 | -1) => void;
  onStepAimDeg?: (deltaDeg: number) => void;
  onChargeCancelHover?: (hoveringCancel: boolean) => void;
  onCycleLook?: () => void;
  onSendEmote?: (emoteId: EmoteId) => void;
  onToggleMuteEmote?: () => void;
  onRequestPveAimAd?: () => void;
  onRequestPveAirdropAd?: () => void;
  onFocusWorldPos?: (wx: number, wy: number) => void;
  onRecenterActive?: () => void;
  onActivateGadget?: () => void;
}

export interface VsIntroData {
  modeTitle: string;
  mapName: string;
  leftNick: string;
  leftCaptain: HeroId;
  leftRp: number;
  leftStreak: number;
  rightNick: string;
  rightCaptain: HeroId;
  rightRp: number;
  rightStreak: number;
  gadgets: IslandGadgetKind[];
}

export interface StickTouchState {
  id: number | null;
  ox: number;
  oy: number;
  x: number;
  y: number;
  fireDown: boolean;
  fireId: number | null;
  fireCancel?: boolean;
  fireCanceledPulse?: boolean;
}

const MAX_WORMS_UI = 12;
const AIM_MIN_RAD = -1.22; // 约 -70°
const AIM_MAX_RAD = 1.48; // 约 +85°
const AIM_ARC_TOP = 64;
const AIM_ARC_BOT = 324;

const DUCK_PORTRAIT_FALLBACK: HeroId[] = [
  'snowball',
  'squeaky',
  'mallard',
  'chonker',
];

const SHORT_WEAPON_NAME: Record<WeaponId, string> = {
  bazooka: '火箭筒',
  grenade: '延时雷',
  cluster: '菠萝弹',
  banana: '香蕉弹',
  holy: '圣光蛋',
  dynamite: '大雷管',
  sheep: '自爆鸡',
  petrol: '燃烧瓶',
  shotgun: '破墙铳',
  bat: '全垒棒',
  firepunch: '升龙翅',
  blowtorch: '喷火钻',
  drill: '气锤钻',
  girder: '工程梁',
  rope: '忍者绳',
  parachute: '降落伞',
  teleport: '传送器',
  airstrike: '空投雨',
  jetpack: '喷气包',
};

const WEAPON_ROLE_TAG: Record<WeaponId, string> = {
  bazooka: '单向蓄力 · 强风偏',
  grenade: '零风弹跳 · 1~5秒',
  cluster: '延时五裂 · 清掩体',
  banana: '超高弹跳 · 疯弹清屏',
  holy: '停稳圣歌 · 巨坑核爆',
  dynamite: '贴身/空投 · 4.6秒撤',
  sheep: '沿地狂奔 · 再按手爆',
  petrol: '碎裂流火 · 烧坡封区',
  shotgun: '微孔二连 · 精准补刀',
  bat: '定角挥击 · 全垒落海',
  firepunch: '穿薄顶棚 · 挑飞上天',
  blowtorch: '按角开凿 · 穿墙挖洞',
  drill: '垂直下钻 · 打井避难',
  girder: '架桥建掩体 · 可旋转',
  rope: '荡绳飞跃 · 空中投弹',
  parachute: '顺风缓降 · 免疫坠伤',
  teleport: '全岛瞬移 · 结束回合',
  airstrike: '点地锁定 · 航弹洗地',
  jetpack: '飞越鸿沟 · 悬空投弹',
};

/** 判断当前武器是否需要仰角微调滑杆与角色全息量角器 */
function weaponUsesElevation(w: WeaponId, jetpackActive: boolean, ropeActive = false): boolean {
  if (jetpackActive || ropeActive) return false;
  return (
    w !== 'dynamite' &&
    w !== 'airstrike' &&
    w !== 'jetpack' &&
    w !== 'sheep' &&
    w !== 'firepunch' &&
    w !== 'girder' &&
    w !== 'teleport' &&
    w !== 'drill' &&
    w !== 'parachute'
  );
}

/** 局内战斗 HUD 专属宽屏视口：在 16:9 / 20:9 手机全面屏上利用横向余量将摇杆与三大圆钮整体放大 ~20% */
function makeCombatViewport(w: number, h: number): UiViewport {
  const base = makeUiViewport(w, h);
  const availW = Math.max(280, base.w - base.safeL - base.safeR);
  const availH = Math.max(220, base.h - base.safeT);
  const aspect = availW / availH;
  const refH = aspect > 1.60 ? 856 : DESIGN_H;
  const u = Math.min(availW / DESIGN_W, availH / refH);
  return {
    w: base.w,
    h: base.h,
    u,
    extraW: availW - DESIGN_W * u,
    extraH: availH - DESIGN_H * u,
    safeL: base.safeL,
    safeR: base.safeR,
    safeT: base.safeT,
  };
}

/** 纯矢量粗黑边叉号 */
function drawVectorCross(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  color = '#ffffff',
  strokeW?: number,
): void {
  const r = radius;
  const lw = strokeW ?? Math.max(3.2, r * 0.42);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.lineCap = 'round';
  for (const [oy, col, w] of [
    [Math.max(1.5, r * 0.14), BS_INK, lw + Math.max(3.6, r * 0.34)],
    [0, BS_INK, lw + Math.max(3.6, r * 0.34)],
    [0, color, lw],
  ] as const) {
    ctx.strokeStyle = col;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(-r, -r + oy);
    ctx.lineTo(r, r + oy);
    ctx.moveTo(r, -r + oy);
    ctx.lineTo(-r, r + oy);
    ctx.stroke();
  }
  ctx.restore();
}

/** C1 竞技场圆形立体金属按钮底座 */
function drawArenaCircleBtn(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  topCol: string,
  botCol: string,
  opts?: {
    rimCol?: string;
    glowCol?: string;
    borderW?: number;
    alpha?: number;
  },
): void {
  ctx.save();
  if (opts?.alpha !== undefined) ctx.globalAlpha *= opts.alpha;

  ctx.beginPath();
  ctx.arc(cx, cy + Math.max(3, r * 0.1), r + 1.5, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(4, 10, 24, 0.44)';
  ctx.fill();

  if (opts?.glowCol) {
    ctx.beginPath();
    ctx.arc(cx, cy, r + 7, 0, Math.PI * 2);
    ctx.strokeStyle = opts.glowCol;
    ctx.lineWidth = 5.2;
    ctx.stroke();
  }

  const bw = opts?.borderW ?? Math.max(4.0, r * 0.095);
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  const g = ctx.createLinearGradient(cx, cy - r, cx, cy + r);
  g.addColorStop(0, topCol);
  g.addColorStop(1, botCol);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = bw;
  ctx.strokeStyle = BS_INK;
  ctx.stroke();

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, Math.max(4, r - bw * 0.65), 0, Math.PI * 2);
  ctx.clip();
  ctx.beginPath();
  ctx.ellipse(cx, cy - r * 0.36, r * 0.78, r * 0.48, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.fill();
  ctx.restore();

  if (opts?.rimCol) {
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(3, r - bw * 0.8), 0, Math.PI * 2);
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = opts.rimCol;
    ctx.stroke();
  }
  ctx.restore();
}

/** 单键【跳跃】上的前跃弧线图标（双击空翻瞬间切换为回旋箭头） */
function drawJumpVaultGlyph(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale = 1,
  isFlipFlash = false,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  if (isFlipFlash) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const [lw, col] of [
      [10, BS_INK],
      [5.2, '#fff799'],
    ] as const) {
      ctx.strokeStyle = col;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.arc(0, 2, 20, Math.PI * 1.15, Math.PI * 2.55);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(11, -20);
      ctx.lineTo(21, -13);
      ctx.lineTo(10, -7);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const [oy, lw, col] of [
    [2.6, 10, BS_INK],
    [0, 10, BS_INK],
    [0, 5.2, '#ffffff'],
  ] as const) {
    ctx.strokeStyle = col;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(-23, 13 + oy);
    ctx.quadraticCurveTo(-4, -21 + oy, 21, -8 + oy);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(11, -18 + oy);
    ctx.lineTo(23, -7 + oy);
    ctx.lineTo(10, 2 + oy);
    ctx.stroke();
  }

  ctx.beginPath();
  ctx.ellipse(-21, 17, 8.5, 3.4, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fill();
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = BS_INK;
  ctx.stroke();

  ctx.restore();
}

/** 【开火 / 按住蓄力】主钮中央准星爆裂徽记（纯矢量准星十字 + 3D 爆裂核） */
function drawFireReticleGlyph(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale = 1,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  ctx.beginPath();
  ctx.arc(0, 0, 24, 0, Math.PI * 2);
  ctx.lineWidth = 7.4;
  ctx.strokeStyle = BS_INK;
  ctx.stroke();
  ctx.lineWidth = 3.6;
  ctx.strokeStyle = '#fff9c4';
  ctx.stroke();

  ctx.lineCap = 'round';
  for (const [dx, dy] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const) {
    for (const [lw, col] of [
      [7.8, BS_INK],
      [3.8, '#ffffff'],
    ] as const) {
      ctx.strokeStyle = col;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(dx * 17, dy * 17);
      ctx.lineTo(dx * 31, dy * 31);
      ctx.stroke();
    }
  }
  ctx.restore();

  drawBrawlIcon(ctx, 'stat_burst', cx, cy, Math.round(44 * scale));
}

/** 【当前武器】圆钮右上角的 2×2 军火库展开提示小角标 */
function drawArmoryGridBadge(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
): void {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, 17, 0, Math.PI * 2);
  ctx.fillStyle = '#122959';
  ctx.fill();
  ctx.lineWidth = 3.2;
  ctx.strokeStyle = BS_INK;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, 14.5, 0, Math.PI * 2);
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = '#8ce8ff';
  ctx.stroke();

  ctx.fillStyle = '#ffe94a';
  for (const ox of [-5.5, 1.5]) {
    for (const oy of [-5.5, 1.5]) {
      ctx.beginPath();
      ctx.roundRect(cx + ox, cy + oy, 4.4, 4.4, 1.2);
      ctx.fill();
    }
  }
  ctx.restore();
}

export class WormHud {
  private _on = true;
  get on(): boolean {
    return this._on;
  }
  set on(v: boolean) {
    this._on = v;
    if (!v) {
      this.hideAll();
    }
  }

  crateOpen = false;
  overviewOn = false;
  paused = false;
  showTutorial = false;
  stickHome = { x: 144, y: 600 };
  stickSize = 176;

  private vp: UiViewport = makeCombatViewport(1536, 1024);
  private actions: HudActions;
  private lastSim: Sim | null = null;

  private qSpyBtn: BrawlQuad;
  private qHomeBtn: BrawlQuad;
  private qSkipBtn: BrawlQuad;
  private qTopBar: BrawlQuad;
  private qMutPill: BrawlQuad;
  private qNetPill: BrawlQuad;
  private qLookBtn: BrawlQuad;

  private lastMyTeam: 0 | 1 = 0;
  private lastOnlineInfo:
    | {
        pingMs: number;
        roomCode?: string;
        oppName: string;
        peerOnline: boolean;
        aiTakeover: boolean;
      }
    | undefined;

  private qAimSlider: BrawlQuad;
  private qDockArc: BrawlQuad;
  private qCards: [BrawlQuad, BrawlQuad, BrawlQuad, BrawlQuad];
  private qCrateBtn: BrawlQuad;
  private qOptBtn: BrawlQuad;
  private qJumpBtn: BrawlQuad;
  private qFireBtn: BrawlQuad;
  private qRackModal: BrawlQuad;

  private qStick: BrawlQuad;
  private qStartRing: BrawlQuad;
  private qCancelZone: BrawlQuad;

  private qSlingTag: BrawlQuad;
  private qImpactEdge: BrawlQuad;
  private qCoachmark: BrawlQuad;
  private qPauseScrim: BrawlQuad;
  private qPauseModal: BrawlQuad;
  private qWormBars: BrawlQuad[] = [];
  // worm-22: 局内表情轮盘 + 嘲讽漫画气泡 + 一键静音表情 + PVE 公平 IAA 按钮
  private qEmoteBtn: BrawlQuad;
  private qEmoteFan: BrawlQuad;
  private qMuteEmoteBtn: BrawlQuad;
  private qPveAimBtn: BrawlQuad;
  private qPveDropBtn: BrawlQuad;
  private qEmoteBubbles: [BrawlQuad, BrawlQuad];
  private qRadar: BrawlQuad;
  private qActiveRecall: BrawlQuad;
  private qGadgetBtn: BrawlQuad;
  private qHazardPill: BrawlQuad;
  private qVsBanner: BrawlQuad;
  private vsIntroData: VsIntroData | null = null;
  private vsIntroRemain = 0;
  private radarPid: number | null = null;
  emoteWheelOpen = false;
  private emoteCooldownEndMs = 0;
  private lastEmoteList: [EmoteId, EmoteId, EmoteId, EmoteId] = [...DEFAULT_EQUIPPED_EMOTES];
  private activeBubbles: Array<{ wormId: number; emoteId: EmoteId; life: number; maxLife: number }> = [];

  private jumpPid: number | null = null;
  private aimPid: number | null = null;
  private aimDragTrack = false;
  private aimDragStartY = 0;
  private aimDragStartRad = 0;
  private aimHoldDir: -1 | 0 | 1 = 0;
  private aimHoldTime = 0;
  private lastAimTickDeg = -999;
  private lastJumpTapMs = -9999;
  private flipFlashUntil = 0;

  private spySp = new Spring(320, 18);
  private homeSp = new Spring(320, 18);
  private skipSp = new Spring(320, 18);
  private lookSp = new Spring(320, 18);
  private aimStepSp = new Spring(340, 19);
  private cardSp = [new Spring(330, 18), new Spring(330, 18), new Spring(330, 18), new Spring(330, 18)];
  private crateSp = new Spring(300, 18);
  private optSp = new Spring(320, 18);
  private rackSp = new Spring(280, 19);
  private jumpSp = new Spring(340, 17);
  private fireSp = new Spring(340, 18);
  private cancelSp = new Spring(320, 18);

  private quitConfirmArmed = false;

  constructor(private L: UiLayer, actions: HudActions = {}) {
    this.actions = actions;
    const host = L.text.scene;

    for (let i = 0; i < MAX_WORMS_UI; i++) {
      this.qWormBars.push(new BrawlQuad(host, 15));
    }
    this.qSlingTag = new BrawlQuad(host, 18);
    this.qStartRing = new BrawlQuad(host, 19);
    this.qImpactEdge = new BrawlQuad(host, 22);
    this.qCoachmark = new BrawlQuad(host, 23);

    this.qSpyBtn = new BrawlQuad(host, 24);
    this.qHomeBtn = new BrawlQuad(host, 24);
    this.qSkipBtn = new BrawlQuad(host, 24);
    this.qTopBar = new BrawlQuad(host, 24);
    this.qMutPill = new BrawlQuad(host, 23);
    this.qNetPill = new BrawlQuad(host, 24);
    this.qLookBtn = new BrawlQuad(host, 24);

    this.qAimSlider = new BrawlQuad(host, 25);
    this.qDockArc = new BrawlQuad(host, 23);
    this.qCards = [
      new BrawlQuad(host, 26),
      new BrawlQuad(host, 25),
      new BrawlQuad(host, 25),
      new BrawlQuad(host, 25),
    ];
    this.qCrateBtn = new BrawlQuad(host, 25);
    this.qOptBtn = new BrawlQuad(host, 27);
    this.qJumpBtn = new BrawlQuad(host, 26);
    this.qFireBtn = new BrawlQuad(host, 27);
    this.qCancelZone = new BrawlQuad(host, 28);

    this.qStick = new BrawlQuad(host, 24);
    this.qEmoteBtn = new BrawlQuad(host, 27);
    this.qEmoteFan = new BrawlQuad(host, 26);
    this.qMuteEmoteBtn = new BrawlQuad(host, 25);
    this.qPveAimBtn = new BrawlQuad(host, 25);
    this.qPveDropBtn = new BrawlQuad(host, 25);
    this.qEmoteBubbles = [new BrawlQuad(host, 29), new BrawlQuad(host, 29)];
    this.qRadar = new BrawlQuad(host, 24);
    this.qActiveRecall = new BrawlQuad(host, 26);
    this.qGadgetBtn = new BrawlQuad(host, 27);
    this.qHazardPill = new BrawlQuad(host, 24);
    this.qVsBanner = new BrawlQuad(host, 34);

    // 遮罩层置于 31，军火库弹窗 32，暂停弹窗 33，彻底杜绝遮罩倒盖内容
    this.qPauseScrim = new BrawlQuad(host, 31);
    this.qRackModal = new BrawlQuad(host, 32);
    this.qPauseModal = new BrawlQuad(host, 33);

    this.layout(1280, 720);
  }

  private allQuads(): BrawlQuad[] {
    return [
      ...this.qWormBars,
      this.qSlingTag,
      this.qStartRing,
      this.qImpactEdge,
      this.qCoachmark,
      this.qSpyBtn,
      this.qHomeBtn,
      this.qSkipBtn,
      this.qTopBar,
      this.qMutPill,
      this.qNetPill,
      this.qLookBtn,
      this.qAimSlider,
      this.qDockArc,
      ...this.qCards,
      this.qCrateBtn,
      this.qOptBtn,
      this.qJumpBtn,
      this.qFireBtn,
      this.qRackModal,
      this.qStick,
      this.qEmoteBtn,
      this.qEmoteFan,
      this.qMuteEmoteBtn,
      this.qPveAimBtn,
      this.qPveDropBtn,
      ...this.qEmoteBubbles,
      this.qRadar,
      this.qActiveRecall,
      this.qGadgetBtn,
      this.qHazardPill,
      this.qVsBanner,
      this.qCancelZone,
      this.qPauseScrim,
      this.qPauseModal,
    ];
  }

  private hideAll(): void {
    for (const q of this.allQuads()) q.hide();
  }

  hideAllText(): void {
    this.hideAll();
  }

  /** 触发开局 3 秒 Supercell 斜切 VS 对决名片（排位/每日轮换/联机对局亮相） */
  triggerVsIntro(data: VsIntroData, durationSec = 2.85): void {
    this.vsIntroData = data;
    this.vsIntroRemain = durationSec;
  }

  /** 在指定角色头顶弹出体素卡通嘲讽漫画气泡（2.1s 自动淡出，支持我方/对手/AI 同时弹出） */
  showEmoteBubble(wormId: number, emoteId: EmoteId): void {
    this.activeBubbles = this.activeBubbles.filter(b => b.wormId !== wormId);
    this.activeBubbles.push({ wormId, emoteId, life: 2.15, maxLife: 2.15 });
    if (this.activeBubbles.length > 2) this.activeBubbles.shift();
  }

  clearEmoteBubbles(): void {
    this.activeBubbles = [];
    this.emoteWheelOpen = false;
  }

  layout(w: number, h: number): void {
    this.vp = makeCombatViewport(w, h);
    const stickRect = mapDesignRect(this.vp, 46, 764, 228, 228, 0, 1);
    this.stickSize = Math.max(88, Math.round(172 * this.vp.u));
    this.stickHome = {
      x: Math.round(stickRect.cx),
      y: Math.round(stickRect.cy),
    };
  }

  /** 起拉点内圈【收手圈】取消半径（保留供实验室弹弓走位模式兼容） */
  innerCancelRadius(): number {
    return Math.max(24, Math.round(34 * this.vp.u));
  }

  /** 实验室弹弓模式下右上角【拖至此处取消】区域命中判定 */
  hitCancelZone(x: number, y: number): boolean {
    const r = mapDesignRect(this.vp, 1024, 78, 284, 112, 1, 0);
    const pad = 18 * this.vp.u;
    return (
      x >= r.x - pad &&
      x <= r.x + r.w + pad &&
      y >= r.y - pad &&
      y <= r.y + r.h + pad
    );
  }

  /** 触发单键跳跃按钮的后空翻高亮动效（兼容键盘双击 J） */
  notifyBackflipVisual(): void {
    this.flipFlashUntil = performance.now() + 480;
    this.jumpSp.kick(16);
  }

  toggleCrate(force?: boolean): void {
    const next = force !== undefined ? force : !this.crateOpen;
    if (next !== this.crateOpen) {
      this.crateOpen = next;
      this.crateSp.kick(next ? 10 : -8);
    }
  }

  /** 相对拖动微调仰角（落指不瞬跳，上下拖像精密光学旋钮一样顺滑跟手） */
  private applyAimDragAtY(screenY: number): void {
    const spanPx = Math.max(84, (AIM_ARC_BOT - AIM_ARC_TOP) * 0.86 * Math.max(0.01, this.vp.u));
    const deltaRad = ((this.aimDragStartY - screenY) / spanPx) * (AIM_MAX_RAD - AIM_MIN_RAD);
    const aimRad = Math.max(AIM_MIN_RAD, Math.min(AIM_MAX_RAD, this.aimDragStartRad + deltaRad));
    const deg5 = Math.round(((aimRad * 180) / Math.PI) / 5);
    if (deg5 !== this.lastAimTickDeg) {
      this.lastAimTickDeg = deg5;
    }
    this.actions.onSetAim?.(aimRad);
  }

  /** 将战术雷达小地图上的屏幕点击/拖拽换算为世界坐标并快速定位镜头（全自适应 5 档地图尺寸） */
  private focusRadarAtScreen(x: number, y: number): void {
    const u = Math.max(0.01, this.vp.u);
    const lx = (x - (this.qRadar.cx - this.qRadar.w * 0.5)) / u;
    const ly = (y - (this.qRadar.cy - this.qRadar.h * 0.5)) / u;
    const padX = 16;
    const padY = 12;
    const mapW = 460 - padX * 2;
    const mapH = 92 - padY * 2;
    const tx = Math.max(0, Math.min(1, (lx - padX) / mapW));
    const ty = Math.max(0, Math.min(1, 1 - (ly - padY) / mapH));
    const t = this.lastSim?.terrain;
    const hw = t ? t.halfW : HALF_W;
    const wh = t ? t.worldH : GH * CELL;
    const wx = -hw + tx * (hw * 2);
    const wy = ty * wh;
    this.actions.onFocusWorldPos?.(wx, wy);
  }

  pointer(type: string, id: number, x: number, y: number, st: StickTouchState): boolean {
    if (type === 'up' || type === 'cancel') {
      let used = false;
      if (st.id === id) {
        st.id = null;
        st.x = st.ox;
        st.y = st.oy;
        used = true;
      }
      if (st.fireId === id) {
        if (type === 'cancel' || st.fireCancel) {
          st.fireCanceledPulse = true;
        }
        st.fireDown = false;
        st.fireId = null;
        st.fireCancel = false;
        used = true;
      }
      if (this.jumpPid === id) {
        this.jumpPid = null;
        used = true;
      }
      if (this.aimPid === id) {
        this.aimPid = null;
        this.aimDragTrack = false;
        this.aimHoldDir = 0;
        this.aimHoldTime = 0;
        this.lastAimTickDeg = -999;
        used = true;
      }
      if (this.radarPid === id) {
        this.radarPid = null;
        used = true;
      }
      return used;
    }

    if (!this.on) return false;

    const baseVp = makeUiViewport(this.vp.w, this.vp.h);

    if (this.paused) {
      if (type !== 'down') return true;
      if (this.qPauseModal.hit(x, y)) {
        const mu = Math.max(0.01, baseVp.u);
        const lx = (x - (this.qPauseModal.cx - this.qPauseModal.w * 0.5)) / mu;
        const ly = (y - (this.qPauseModal.cy - this.qPauseModal.h * 0.5)) / mu;
        if (ly >= 112 && ly <= 200) {
          this.quitConfirmArmed = false;
          this.actions.onResumeBattle?.();
        } else if (ly >= 214 && ly <= 296) {
          this.quitConfirmArmed = false;
          if (lx < 350) this.actions.onToggleMusic?.();
          else this.actions.onToggleSfx?.();
        } else if (ly >= 310 && ly <= 390) {
          this.quitConfirmArmed = false;
          cycleQualityTier();
        } else if (ly >= 404 && ly <= 496) {
          if (lx < 350) {
            this.quitConfirmArmed = false;
            if (this.lastOnlineInfo) {
              this.actions.onResumeBattle?.();
            } else {
              this.actions.onRestartBattle?.();
            }
          } else if (!this.quitConfirmArmed) {
            this.quitConfirmArmed = true;
          } else {
            this.quitConfirmArmed = false;
            this.actions.onReturnLobby?.();
          }
        }
      } else {
        this.quitConfirmArmed = false;
        this.actions.onResumeBattle?.();
      }
      return true;
    }

    const sim = this.lastSim;

    // 军火库弹窗打开时：吃鸡轻装模式为极简 5 格大图标栏（2 随身 + 3 拾取），经典模式为 4×5 全 19 武
    if (this.crateOpen && sim?.playRule !== 'cards') {
      if (type !== 'down') return true;
      if (this.qRackModal.hit(x, y)) {
        const mu = Math.max(0.01, baseVp.u);
        const lx = (x - (this.qRackModal.cx - this.qRackModal.w * 0.5)) / mu;
        const ly = (y - (this.qRackModal.cy - this.qRackModal.h * 0.5)) / mu;
        if (sim?.scavengeMode) {
          if (Math.hypot(lx - 1020, ly - 46) <= 44) {
            this.toggleCrate(false);
            return true;
          }
          if (lx >= 44 && lx <= 1036 && ly >= 96 && ly <= 316) {
            const col = Math.max(0, Math.min(4, Math.floor((lx - 48) / (186 + 14))));
            const hotbar = sim.getTeamHotbar(sim.activeTeam);
            const picked = hotbar[col];
            if (picked) {
              const left = sim.ammoLeft(sim.activeTeam, picked);
              const inf = left < 0;
              if (sim.canUse(sim.activeTeam, picked) && (inf || left > 0)) {
                this.actions.onSelectWeapon?.(picked);
                this.toggleCrate(false);
              }
            }
          }
        } else {
          if (Math.hypot(lx - 1088, ly - 48) <= 44) {
            this.toggleCrate(false);
            return true;
          }
          if (lx >= 122 && lx <= 1110 && ly >= 88 && ly <= 776) {
            const col = Math.max(0, Math.min(4, Math.floor((lx - 126) / (186 + 12))));
            const row = Math.max(0, Math.min(WEAPON_ROWS.length - 1, Math.floor((ly - 92) / (160 + 12))));
            const picked = WEAPON_ROWS[row]?.items[col];
            if (picked) {
              const left = sim ? sim.ammoLeft(sim.activeTeam, picked) : -1;
              const inf = WEAPONS[picked].ammo < 0 || left < 0;
              if (!sim || (sim.canUse(sim.activeTeam, picked) && (inf || left > 0))) {
                this.actions.onSelectWeapon?.(picked);
                this.toggleCrate(false);
              }
            }
          }
        }
      } else {
        this.toggleCrate(false);
      }
      return true;
    }

    if (type === 'move') {
      if (this.radarPid !== null && this.radarPid === id) {
        this.focusRadarAtScreen(x, y);
        return true;
      }
      if (st.id !== null && st.id === id) {
        st.x = x;
        st.y = y;
        return true;
      }
      if (this.aimPid !== null && this.aimPid === id) {
        if (this.aimDragTrack) {
          this.applyAimDragAtY(y);
        }
        return true;
      }
      if (st.fireId !== null && st.fireId === id && st.fireDown) {
        const fDist = Math.hypot(x - this.qFireBtn.cx, y - this.qFireBtn.cy);
        const inCancelPill = this.qCancelZone.mesh.visible && this.qCancelZone.hit(x, y, 12);
        if (!st.fireCancel && (fDist > 108 * this.vp.u || inCancelPill)) {
          st.fireCancel = true;
          this.actions.onChargeCancelHover?.(true);
        } else if (st.fireCancel && fDist <= 90 * this.vp.u && !inCancelPill) {
          st.fireCancel = false;
          this.actions.onChargeCancelHover?.(false);
        }
        return true;
      }
      if (this.jumpPid !== null && this.jumpPid === id) {
        return true;
      }
      return false;
    }

    if (type !== 'down') return false;

    const moveStyle = sim?.moveStyle ?? 'walk';
    const playRule = sim?.playRule ?? 'classic';

    if (this.qHomeBtn.hit(x, y, 8)) {
      this.homeSp.kick(12);
      if (this.actions.onTogglePause) {
        this.actions.onTogglePause();
      } else {
        this.actions.onReturnLobby?.();
      }
      return true;
    }
    if (this.qSpyBtn.hit(x, y, 8)) {
      this.spySp.kick(12);
      const prev = this.overviewOn;
      this.actions.onToggleOverview?.();
      if (this.overviewOn === prev) this.overviewOn = !prev;
      return true;
    }
    if (this.qLookBtn.hit(x, y, 8)) {
      this.lookSp.kick(12);
      this.actions.onCycleLook?.();
      return true;
    }
    if (this.qMuteEmoteBtn.mesh.visible && this.qMuteEmoteBtn.hit(x, y, 8)) {
      this.actions.onToggleMuteEmote?.();
      return true;
    }
    if (this.qPveAimBtn.mesh.visible && this.qPveAimBtn.hit(x, y, 6)) {
      this.actions.onRequestPveAimAd?.();
      return true;
    }
    if (this.qPveDropBtn.mesh.visible && this.qPveDropBtn.hit(x, y, 6)) {
      this.actions.onRequestPveAirdropAd?.();
      return true;
    }
    // 左下表情开关钮 & 4 格扇形表情轮盘（双方回合随时可发，2.5s 防刷屏冷却！）
    if (this.qEmoteBtn.mesh.visible && this.qEmoteBtn.hit(x, y, 10)) {
      this.emoteWheelOpen = !this.emoteWheelOpen;
      return true;
    }
    if (this.emoteWheelOpen && this.qEmoteFan.mesh.visible && this.qEmoteFan.hit(x, y, 8)) {
      const lu = Math.max(0.01, this.vp.u);
      const lx = (x - (this.qEmoteFan.cx - this.qEmoteFan.w * 0.5)) / lu;
      const ly = (y - (this.qEmoteFan.cy - this.qEmoteFan.h * 0.5)) / lu;
      // 4 枚扇形弧槽坐标中心（严格对应 draw 里的 fanCenters，零遮挡摇杆与开关钮！）
      const fanCenters: Array<[number, number]> = [
        [64, 102],
        [152, 62],
        [246, 78],
        [320, 146],
      ];
      let bestIdx = -1;
      let bestD = 58;
      for (let fi = 0; fi < 4; fi++) {
        const d = Math.hypot(lx - fanCenters[fi][0], ly - fanCenters[fi][1]);
        if (d < bestD) {
          bestD = d;
          bestIdx = fi;
        }
      }
      if (bestIdx >= 0) {
        const nowMs = performance.now();
        if (nowMs >= this.emoteCooldownEndMs) {
          this.emoteCooldownEndMs = nowMs + 2500;
          const pickedEm = this.lastEmoteList[bestIdx];
          this.emoteWheelOpen = false;
          if (pickedEm) this.actions.onSendEmote?.(pickedEm);
        } else {
          this.emoteWheelOpen = false;
        }
        return true;
      }
    }
    if (this.qSkipBtn.mesh.visible && this.qSkipBtn.hit(x, y, 6)) {
      this.skipSp.kick(12);
      this.actions.onEndTurn?.();
      return true;
    }
    if (this.qMutPill.hit(x, y) && sim && sim.mutators.size > 0 && !sim.stage) {
      this.actions.onOpenSlot?.();
      return true;
    }

    // 离屏主角一键金标回焦钮
    if (this.qActiveRecall.mesh.visible && this.qActiveRecall.hit(x, y, 8)) {
      this.actions.onRecenterActive?.();
      return true;
    }

    // 底部全岛战术雷达缩略条（点击/拖动即时跳转查看全岛任意区域）
    if (this.qRadar.mesh.visible && this.qRadar.hit(x, y, 4)) {
      this.radarPid = id;
      this.focusRadarAtScreen(x, y);
      return true;
    }

    // 顶部双方小队头像点按速定位 + 中央倒计时盘一键回焦当前行动角色！
    if (this.qTopBar.mesh.visible && this.qTopBar.hit(x, y, 4) && sim) {
      const lu = Math.max(0.01, this.vp.u);
      const lx = (x - (this.qTopBar.cx - this.qTopBar.w * 0.5)) / lu;
      const ly = (y - (this.qTopBar.cy - this.qTopBar.h * 0.5)) / lu;
      const cx = 420;
      const cy = 54;
      if (Math.hypot(lx - cx, ly - cy) <= 44) {
        this.actions.onRecenterActive?.();
        return true;
      }
      const myT = this.lastMyTeam;
      const shownDucks = sim.worms.filter(w => w.team === myT).slice(0, 4);
      for (let i = 0; i < shownDucks.length; i++) {
        const dw = shownDucks[shownDucks.length - 1 - i];
        const tx = cx - 98 - i * 62;
        if (dw.alive && Math.hypot(lx - tx, ly - cy) <= 29) {
          this.actions.onFocusWorldPos?.(dw.x, dw.y + 1.25);
          return true;
        }
      }
      const shownGeese = sim.worms.filter(w => w.team !== myT).slice(0, 4);
      for (let i = 0; i < shownGeese.length; i++) {
        const gw = shownGeese[i];
        const tx = cx + 98 + i * 62;
        if (gw.alive && Math.hypot(lx - tx, ly - cy) <= 29) {
          this.actions.onFocusWorldPos?.(gw.x, gw.y + 1.25);
          return true;
        }
      }
    }

    // 右侧紧凑型「战术弧形仰角仪」（顶 ▲ / 底 ▼ 支持轻点 ±1° 与长按匀速连调；弧轨支持相对滑动精调不瞬跳）
    if (!this.overviewOn && this.qAimSlider.mesh.visible && this.qAimSlider.hit(x, y, 16)) {
      const topY = this.qAimSlider.cy - this.qAimSlider.h * 0.5;
      const ly = (y - topY) / Math.max(0.01, this.vp.u);
      this.aimPid = id;
      if (ly < 64) {
        this.aimDragTrack = false;
        this.aimHoldDir = 1;
        this.aimHoldTime = 0;
        this.aimStepSp.kick(14);
        this.actions.onStepAimDeg?.(1);
      } else if (ly > 324) {
        this.aimDragTrack = false;
        this.aimHoldDir = -1;
        this.aimHoldTime = 0;
        this.aimStepSp.kick(-14);
        this.actions.onStepAimDeg?.(-1);
      } else {
        this.aimDragTrack = true;
        this.aimHoldDir = 0;
        this.aimHoldTime = 0;
        this.aimDragStartY = y;
        this.aimDragStartRad = Math.max(
          AIM_MIN_RAD,
          Math.min(AIM_MAX_RAD, sim?.activeWorm?.aim ?? 0.35),
        );
      }
      return true;
    }

    // 右下第一主拇指位：超大琥珀金【按住蓄力 / 开火】主按钮（无条件接管新手指）
    if (!this.overviewOn && this.qFireBtn.mesh.visible) {
      const fDist = Math.hypot(x - this.qFireBtn.cx, y - this.qFireBtn.cy);
      if (fDist <= 96 * this.vp.u) {
        st.fireId = id;
        st.fireDown = true;
        st.fireCancel = false;
        st.fireCanceledPulse = false;
        this.fireSp.kick(14);
        return true;
      }
    }

    // 右下第二拇指位：单键翠绿大圆钮【跳跃 · 双击空翻】
    if (!this.overviewOn && this.qJumpBtn.mesh.visible) {
      const jDist = Math.hypot(x - this.qJumpBtn.cx, y - this.qJumpBtn.cy);
      if (jDist <= 78 * this.vp.u) {
        this.jumpPid = id;
        if (moveStyle === 'sling') {
          this.jumpSp.kick(12);
          this.actions.onToggleLeap?.();
        } else {
          const now = performance.now();
          const isDouble = now - this.lastJumpTapMs <= 340;
          this.lastJumpTapMs = isDouble ? -9999 : now;
          if (isDouble) {
            this.notifyBackflipVisual();
            this.actions.onBackflip?.();
          } else {
            this.jumpSp.kick(13);
            this.actions.onJump?.();
          }
        }
        return true;
      }
    }

    if (this.qOptBtn.mesh.visible && this.qOptBtn.hit(x, y, 8)) {
      this.optSp.kick(12);
      this.actions.onCycleOption?.();
      return true;
    }

    // 靠近奇观机关浮动大按钮【启动机关（免费不占开火）】
    if (!this.overviewOn && this.qGadgetBtn.mesh.visible && this.qGadgetBtn.hit(x, y, 8)) {
      this.actions.onActivateGadget?.();
      return true;
    }

    // 右下第三拇指位：经典百战天虫单枚大号【当前武器】圆钮（点击打开居中 8 格军火库）
    if (!this.overviewOn && this.qCrateBtn.mesh.visible) {
      const cDist = Math.hypot(x - this.qCrateBtn.cx, y - this.qCrateBtn.cy);
      if (cDist <= 78 * this.vp.u) {
        this.toggleCrate();
        return true;
      }
    }

    // 实验室手牌模式专属 4 张能量卡（常规经典模式隐藏，保持右下 3 大按钮极简清爽）
    if (playRule === 'cards') {
      for (let i = 0; i < 4; i++) {
        const cardQ = this.qCards[i];
        if (!cardQ.mesh.visible) continue;
        if (Math.hypot(x - cardQ.cx, y - cardQ.cy) <= 62 * this.vp.u) {
          this.cardSp[i].kick(12);
          if (sim && i < sim.cardHand.length) {
            this.actions.onPickCard?.(i);
          }
          return true;
        }
      }
    }

    // 左下 C1 圆形走位摇杆：定速零迟滞响应（轻点左/右半区即触发转身/微步，滑过中线瞬时换向）
    if (!this.overviewOn && moveStyle !== 'sling') {
      const cx = this.qStick.mesh.visible ? this.qStick.cx : this.stickHome.x;
      const cy = this.qStick.mesh.visible ? this.qStick.cy : this.stickHome.y;
      const hitR = Math.max(66, 136 * this.vp.u);
      if (Math.hypot(x - cx, y - cy) <= hitR) {
        st.id = id;
        st.ox = cx;
        st.oy = cy;
        const dx0 = x - cx;
        const dy0 = y - cy;
        const minNudge = Math.max(10, this.stickSize * 0.16);
        st.x = Math.abs(dx0) > 4 && Math.abs(dx0) < minNudge ? cx + Math.sign(dx0) * minNudge : x;
        st.y = Math.abs(dy0) > 6 && Math.abs(dy0) < minNudge ? cy + Math.sign(dy0) * minNudge : y;
        return true;
      }
    }

    return false;
  }

  // ================================================================ 每帧绘制（C1 轻量竞技场 HUD · 百战天虫经典操控版）

  draw(
    sim: Sim,
    dt: number,
    time: number,
    ctrl: {
      stickX: number;
      stickY: number;
      fireDown: boolean;
      isHumanTurn?: boolean;
      myTeam?: 0 | 1;
      onlineInfo?: {
        pingMs: number;
        roomCode?: string;
        oppName: string;
        peerOnline: boolean;
        aiTakeover: boolean;
      };
      camView?: { x: number; y: number; halfW: number; halfH: number };
      chargeActive?: boolean;
      chargePct?: number;
      chargeCancel?: boolean;
      lastShotPct?: number;
      /** worm-22: 4 格局内快捷表情 + 静音对手表情态 + PVE 公平 IAA 辅助开关 */
      equippedEmotes?: [EmoteId, EmoteId, EmoteId, EmoteId];
      trialEmoteId?: EmoteId | null;
      emoteMuted?: boolean;
      isPveMode?: boolean;
      pveAimUnlocked?: boolean;
      pveDropUsed?: boolean;
      sling?: {
        active: boolean;
        cancel: boolean;
        cancelByZone?: boolean;
        fine: boolean;
        startX: number;
        startY: number;
        curX: number;
        curY: number;
        angleDeg: number;
        powerPct: number;
      };
    },
  ): void {
    this.lastSim = sim;
    const myTeam: 0 | 1 = ctrl.myTeam ?? 0;
    this.lastMyTeam = myTeam;
    this.lastOnlineInfo = ctrl.onlineInfo;
    if (!this.on || sim.phase === 'over') {
      this.hideAll();
      return;
    }
    this.hideAll();

    const L = this.L;
    const vp = this.vp;
    const u = vp.u;
    const assetVer = getBrawlAssetVer();
    const humanTurn = ctrl.isHumanTurn ?? true;
    const curW = sim.weapon;
    const aw = sim.activeWorm;
    const jetpackOn = !!(aw && aw.alive && aw.jetpack);
    const ropeActive = !!(aw && aw.alive && aw.rope?.active);
    const parachuteOn = !!(aw && aw.alive && aw.parachute);
    const stick4Way =
      jetpackOn ||
      ropeActive ||
      (humanTurn && sim.phase === 'turn' && (curW === 'girder' || curW === 'teleport'));

    // 同步本局可用 4 格快捷表情（若有赛前 IAA 免费试嘲，自动替换第 4 格方便直接体验！）
    const baseEmotes = ctrl.equippedEmotes ?? DEFAULT_EQUIPPED_EMOTES;
    this.lastEmoteList = [
      baseEmotes[0],
      baseEmotes[1],
      baseEmotes[2],
      ctrl.trialEmoteId ?? baseEmotes[3],
    ];
    for (const b of this.activeBubbles) b.life -= Math.min(0.05, Math.max(0, dt));
    this.activeBubbles = this.activeBubbles.filter(b => b.life > 0);

    // 1. 左上：C1 轻量战术钮（【暂停】 + 【全岛远景】 + 【跳过】胶囊）
    if (this.actions.onTogglePause || this.actions.onReturnLobby) {
      const homePress = this.homeSp.step(0, dt);
      this.qHomeBtn.place(
        L,
        vp,
        24,
        16,
        78,
        78,
        0,
        0,
        `c1Pause|${this.paused}`,
        ctx => {
          drawArenaCircleBtn(
            ctx,
            39,
            39,
            32,
            this.paused ? BS_YELLOW_TOP : '#294b85',
            this.paused ? BS_YELLOW_BOT : '#112247',
            { rimCol: 'rgba(130, 198, 255, 0.48)' },
          );
          drawVectorPauseBars(ctx, 39, 39, 22, 24, '#ffffff');
        },
        { scale: 1 - homePress * 0.06, offsetY: homePress * 3 },
      );
    }

    const spyPress = this.spySp.step(0, dt);
    this.qSpyBtn.place(
      L,
      vp,
      108,
      16,
      78,
      78,
      0,
      0,
      `c1Spy|${this.overviewOn}|${assetVer}`,
      ctx => {
        drawArenaCircleBtn(
          ctx,
          39,
          39,
          32,
          this.overviewOn ? BS_YELLOW_TOP : '#294b85',
          this.overviewOn ? BS_YELLOW_BOT : '#112247',
          {
            rimCol: this.overviewOn ? '#fff799' : 'rgba(130, 198, 255, 0.48)',
            glowCol: this.overviewOn ? '#ffe938' : undefined,
          },
        );
        drawBrawlIcon(ctx, 'binoculars', 39, 39, 46);
      },
      { scale: 1 - spyPress * 0.06, offsetY: spyPress * 3 },
    );

    if (humanTurn && sim.phase === 'turn') {
      const skipPress = this.skipSp.step(0, dt);
      this.qSkipBtn.place(
        L,
        vp,
        192,
        24,
        118,
        62,
        0,
        0,
        'c1SkipTopV18',
        ctx => {
          ctx.beginPath();
          ctx.roundRect(6, 7, 106, 48, 24);
          const sg = ctx.createLinearGradient(0, 7, 0, 55);
          sg.addColorStop(0, 'rgba(34, 88, 176, 0.88)');
          sg.addColorStop(1, 'rgba(14, 42, 98, 0.92)');
          ctx.fillStyle = sg;
          ctx.fill();
          ctx.lineWidth = 3.4;
          ctx.strokeStyle = BS_INK;
          ctx.stroke();

          ctx.beginPath();
          ctx.roundRect(8.5, 9.5, 101, 43, 21.5);
          ctx.lineWidth = 1.8;
          ctx.strokeStyle = 'rgba(136, 214, 255, 0.45)';
          ctx.stroke();

          drawBrawlText(ctx, '跳过', 47, 32, {
            size: 19,
            color: '#e8f4ff',
            strokeW: 5.0,
          });
          drawVectorChevron(ctx, 88, 31, 13, 'right', '#ffffff', true);
        },
        { scale: 1 - skipPress * 0.05, offsetY: skipPress * 2 },
      );
    }

    // 联机右上轻量竞技胶囊（显示回合归属、对手昵称与实时 ping 延迟）
    if (ctrl.onlineInfo) {
      const oi = ctrl.onlineInfo;
      const myTurnNow = sim.activeTeam === myTeam;
      const statusTxt = !oi.peerOnline
        ? oi.aiTakeover
          ? '对手掉线·AI接管'
          : '对手重连中…'
        : myTurnNow
          ? '我方行动回合'
          : `${oi.oppName}行动`;
      this.qNetPill.place(
        L,
        vp,
        1208,
        20,
        296,
        56,
        1,
        0,
        `c1NetP|${oi.pingMs}|${statusTxt}|${myTurnNow}|${oi.peerOnline}`,
        ctx => {
          ctx.beginPath();
          ctx.roundRect(6, 6, 284, 44, 22);
          const ng = ctx.createLinearGradient(0, 6, 0, 50);
          ng.addColorStop(0, myTurnNow ? 'rgba(20, 96, 64, 0.86)' : 'rgba(22, 58, 128, 0.86)');
          ng.addColorStop(1, myTurnNow ? 'rgba(9, 44, 30, 0.90)' : 'rgba(10, 26, 68, 0.90)');
          ctx.fillStyle = ng;
          ctx.fill();
          ctx.lineWidth = 3.2;
          ctx.strokeStyle = BS_INK;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(28, 28, 6.5, 0, Math.PI * 2);
          ctx.fillStyle = !oi.peerOnline ? '#ff6459' : oi.pingMs < 95 ? '#4eff74' : '#ffe047';
          ctx.fill();

          drawBrawlText(ctx, `${oi.pingMs}ms`, 68, 29, {
            size: 16,
            color: '#b8f5ff',
            strokeW: 4.5,
          });
          drawBrawlText(ctx, statusTxt, 192, 29, {
            size: 18,
            color: myTurnNow ? '#8effa8' : '#fff099',
            strokeW: 5.0,
            maxWidth: 168,
          });
        },
      );
    }

    // 右上轻巧【画风实时切换】胶囊（局内随时一键切换五套渲染/配色对比，联机态自动避让到联机胶囊下方）
    if (this.actions.onCycleLook) {
      const lookPress = this.lookSp.step(0, dt);
      const lp = RENDER_LOOK.preset;
      const [lTop, lBot] = lp.pillColors;
      const lookY = ctrl.onlineInfo ? 82 : 20;
      this.qLookBtn.place(
        L,
        vp,
        1276,
        lookY,
        228,
        52,
        1,
        0,
        `c1LookPill|${lp.id}`,
        ctx => {
          ctx.beginPath();
          ctx.roundRect(6, 5, 216, 42, 21);
          const lg = ctx.createLinearGradient(0, 5, 0, 47);
          lg.addColorStop(0, lTop);
          lg.addColorStop(1, lBot);
          ctx.fillStyle = lg;
          ctx.fill();
          ctx.lineWidth = 3.2;
          ctx.strokeStyle = BS_INK;
          ctx.stroke();

          ctx.beginPath();
          ctx.roundRect(10, 8, 208, 12, 6);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
          ctx.fill();

          drawBrawlText(ctx, `画风: ${lp.label}`, 104, 27, {
            size: 18,
            color: '#ffffff',
            strokeW: 5.0,
            maxWidth: 168,
          });
          drawVectorChevron(ctx, 202, 26, 13, 'right', '#ffe94a');
        },
        { scale: 1 - lookPress * 0.05, offsetY: lookPress * 2 },
      );
    }

    // 2. 顶部中央：C1 环形动态倒计时盘 + 两侧圆形鹅鸭头像豆（己方恒在左翠绿，敌方恒在右珊瑚红）
    const ducks = sim.worms.filter(w => w.team === myTeam);
    const geese = sim.worms.filter(w => w.team !== myTeam);
    const timerSec = Math.max(0, Math.ceil(sim.turnTimer));
    const maxTurnSec =
      sim.phase === 'retreat'
        ? Math.max(1.5, sim.retreatMax)
        : Math.max(10, sim.turnSecOverride ?? SIM_CFG.turnSec);
    const timerStep =
      sim.phase === 'retreat'
        ? Math.round(Math.max(0, Math.min(1, sim.turnTimer / maxTurnSec)) * 12) * 2
        : Math.round(Math.max(0, Math.min(1, timerSec / maxTurnSec)) * 24);
    const urgent = (sim.phase === 'turn' || sim.phase === 'retreat') && timerSec <= 5;
    const phaseTag = sim.phase === 'retreat' ? '撤离' : sim.phase === 'damage' ? '结账' : '';
    const windVal = Math.round(Math.abs(sim.wind) * 10) / 10;
    const actFacing = aw?.facing ?? 1;
    const relWind = sim.wind * actFacing;
    const windDirWord = Math.abs(sim.wind) < 0.08 ? '无风' : relWind > 0 ? '顺风' : '逆风';
    const windSign = Math.abs(sim.wind) < 0.08 ? 0 : sim.wind > 0 ? 1 : -1;
    const windStrong = Math.abs(sim.wind) > 0.42;

    const teamStateSig = sim.worms
      .map(w => `${w.id}:${w.alive ? 1 : 0}:${w.id === sim.activeId ? 1 : 0}`)
      .join(',');

    this.qTopBar.place(
      L,
      vp,
      348,
      6,
      840,
      148,
      0.5,
      0,
      `c1Top|${assetVer}|${myTeam}|${teamStateSig}|${timerSec}|${timerStep}|${urgent}|${sim.phase}|${windDirWord}|${windSign}|${windStrong}|${windVal.toFixed(1)}`,
      ctx => {
        const cx = 420;
        const cy = 54;

        ctx.strokeStyle = 'rgba(210, 240, 255, 0.75)';
        ctx.lineWidth = 3.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx - 68, cy);
        ctx.lineTo(cx - 56, cy);
        ctx.moveTo(cx + 56, cy);
        ctx.lineTo(cx + 68, cy);
        ctx.stroke();

        const shownDucks = ducks.slice(0, 4);
        for (let i = 0; i < shownDucks.length; i++) {
          const dw = shownDucks[shownDucks.length - 1 - i];
          const tx = cx - 98 - i * 62;
          const isAct = dw.alive && dw.id === sim.activeId && sim.phase !== 'over';
          this.drawTeamHeadToken(ctx, dw, tx, cy, 24, true, isAct);
        }

        const shownGeese = geese.slice(0, 4);
        for (let i = 0; i < shownGeese.length; i++) {
          const gw = shownGeese[i];
          const tx = cx + 98 + i * 62;
          const isAct = gw.alive && gw.id === sim.activeId && sim.phase !== 'over';
          this.drawTeamHeadToken(ctx, gw, tx, cy, 24, false, isAct);
        }

        const outerR = 45;
        ctx.beginPath();
        ctx.arc(cx, cy + 4, outerR + 2, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(4, 12, 28, 0.45)';
        ctx.fill();

        const bezelGrad = ctx.createLinearGradient(cx, cy - outerR, cx, cy + outerR);
        bezelGrad.addColorStop(0, '#7ab8f5');
        bezelGrad.addColorStop(0.5, '#2b5d9e');
        bezelGrad.addColorStop(1, '#132b54');
        ctx.beginPath();
        ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
        ctx.fillStyle = bezelGrad;
        ctx.fill();
        ctx.lineWidth = 4.2;
        ctx.strokeStyle = BS_INK;
        ctx.stroke();

        for (let k = 0; k < 8; k++) {
          const ang = (k * Math.PI) / 4;
          const nx = cx + Math.cos(ang) * (outerR - 4);
          const ny = cy + Math.sin(ang) * (outerR - 4);
          ctx.beginPath();
          ctx.arc(nx, ny, 2.2, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(215, 240, 255, 0.7)';
          ctx.fill();
        }

        ctx.beginPath();
        ctx.arc(cx, cy, 34, 0, Math.PI * 2);
        ctx.fillStyle = '#0a1936';
        ctx.fill();
        ctx.lineWidth = 2.6;
        ctx.strokeStyle = BS_INK;
        ctx.stroke();

        const frac = Math.max(0.03, timerStep / 24);
        const startAng = -Math.PI * 0.5;
        const endAng = startAng + Math.PI * 2 * frac;
        ctx.beginPath();
        ctx.arc(cx, cy, 36.5, startAng, endAng);
        ctx.lineWidth = 7.5;
        ctx.lineCap = 'round';
        ctx.strokeStyle =
          sim.phase === 'damage'
            ? '#ffe047'
            : sim.phase === 'retreat'
              ? '#ff9838'
              : urgent
                ? '#ff4742'
                : frac > 0.45
                  ? '#36f3ff'
                  : '#ffd633';
        ctx.stroke();

        if (phaseTag) {
          drawBrawlText(ctx, `${timerSec}`, cx, cy - 3, {
            size: 31,
            color: sim.phase === 'damage' ? '#ffe94a' : '#ffcf6e',
            strokeW: 6.8,
          });
          drawBrawlText(ctx, phaseTag, cx, cy + 21, {
            size: 13,
            color: sim.phase === 'damage' ? '#fff7a8' : '#ffd8a8',
            strokeW: 3.8,
          });
        } else {
          drawBrawlText(ctx, `${timerSec}`, cx, cy + 2, {
            size: 36,
            color: urgent ? '#ffef7a' : '#ffffff',
            strokeW: 7.5,
          });
        }

        const pw = 204;
        const ph = 34;
        const px = cx - pw * 0.5;
        const py = 107;

        ctx.strokeStyle = 'rgba(175, 236, 255, 0.62)';
        ctx.lineWidth = 2.2;
        for (const side of [-1, 1]) {
          const bx = cx + side * (pw * 0.5 + 10);
          ctx.beginPath();
          ctx.moveTo(bx, py + 12);
          ctx.quadraticCurveTo(bx + side * 16, py + 8, bx + side * 32, py + 13);
          ctx.moveTo(bx + side * 4, py + 21);
          ctx.quadraticCurveTo(bx + side * 18, py + 25, bx + side * 38, py + 20);
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.roundRect(px, py, pw, ph, ph * 0.5);
        const pillGrad = ctx.createLinearGradient(px, py, px, py + ph);
        pillGrad.addColorStop(0, 'rgba(22, 86, 168, 0.84)');
        pillGrad.addColorStop(1, 'rgba(10, 38, 92, 0.88)');
        ctx.fillStyle = pillGrad;
        ctx.fill();
        ctx.lineWidth = 2.8;
        ctx.strokeStyle = 'rgba(130, 224, 255, 0.88)';
        ctx.stroke();

        if (windSign === 0) {
          drawBrawlText(ctx, '无风 0.0', cx, py + ph * 0.52, {
            size: 19,
            color: '#e8f8ff',
            strokeW: 5,
          });
        } else {
          const arrowX = windSign < 0 ? cx - 64 : cx + 64;
          drawVectorChevron(
            ctx,
            arrowX,
            py + ph * 0.5,
            15,
            windSign > 0 ? 'right' : 'left',
            relWind > 0 ? '#7dff8b' : '#80ecff',
            windStrong,
          );
          const txtOffset = windSign < 0 ? 12 : -12;
          drawBrawlText(ctx, `${windDirWord} ${windVal.toFixed(1)}`, cx + txtOffset, py + ph * 0.52, {
            size: 19,
            color: '#ffffff',
            strokeW: 5.2,
          });
        }
      },
    );

    if (sim.mutators.size > 0) {
      const mNames = [...sim.mutators].map(m => MUTATOR_TEXT[m].name).join(' · ');
      this.qMutPill.place(L, vp, 568, 150, 400, 34, 0.5, 0, `c1Mut|${mNames}`, ctx => {
        ctx.beginPath();
        ctx.roundRect(12, 3, 376, 28, 14);
        ctx.fillStyle = 'rgba(72, 20, 148, 0.78)';
        ctx.fill();
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = 'rgba(216, 168, 255, 0.82)';
        ctx.stroke();
        drawBrawlText(ctx, mNames, 200, 17, {
          size: 16,
          color: '#ffe966',
          strokeW: 4.5,
          maxWidth: 352,
        });
      });
    }

    // 3. 右侧紧凑型 C1「战术弧形仰角仪」（顶 ▲ / 底 ▼ 轻点 ±1° & 长按连调 · 弧轨相对滑动零瞬跳）
    const showAimSlider =
      !this.overviewOn &&
      humanTurn &&
      sim.phase === 'turn' &&
      sim.moveStyle !== 'sling' &&
      weaponUsesElevation(curW, jetpackOn, ropeActive);

    if (!showAimSlider || !aw) {
      if (this.aimHoldDir !== 0) {
        this.aimHoldDir = 0;
        this.aimHoldTime = 0;
      }
    }

    if (showAimSlider && aw) {
      if (this.aimPid !== null && this.aimHoldDir !== 0 && !this.aimDragTrack) {
        const stepDt = Math.min(0.05, Math.max(0, dt));
        this.aimHoldTime += stepDt;
        if (this.aimHoldTime > 0.2) {
          const degPerSec = this.aimHoldTime > 0.65 ? 76 : 38;
          const nextRad = Math.max(
            AIM_MIN_RAD,
            Math.min(AIM_MAX_RAD, aw.aim + this.aimHoldDir * ((degPerSec * Math.PI) / 180) * stepDt),
          );
          this.actions.onSetAim?.(nextRad);
        }
      }

      const aimStepVal = this.aimStepSp.step(0, dt);
      const clampedAim = Math.max(AIM_MIN_RAD, Math.min(AIM_MAX_RAD, aw.aim));
      const aimDeg = Math.round((clampedAim * 180) / Math.PI);
      const aimT = (clampedAim - AIM_MIN_RAD) / (AIM_MAX_RAD - AIM_MIN_RAD);
      const draggingAim = this.aimPid !== null && this.aimDragTrack;
      const holdDir = this.aimHoldDir;

      this.qAimSlider.place(
        L,
        vp,
        1376,
        354,
        144,
        388,
        1,
        0.68,
        `c1AimArcV23|${aimDeg}|${draggingAim}|${holdDir}`,
        ctx => {
          // 向左微拱的战术弧形刻度弓（Canvas Y 轴向下：aBot = π - span 在底，aTop = π + span 在顶，顺时针经过 π）
          const arcCx = 274;
          const arcCy = 194;
          const arcR = 196;
          const span = 0.60; // 弧顶到弧底总张角
          const angForT = (t: number) => Math.PI + (t - 0.5) * (span * 2);
          const ptForT = (t: number, rOff = 0): [number, number] => {
            const a = angForT(t);
            return [arcCx + Math.cos(a) * (arcR + rOff), arcCy + Math.sin(a) * (arcR + rOff)];
          };

          const aTop = angForT(1);
          const aBot = angForT(0);

          // 轻盈弧形半透明底托（不再是生硬矩形音量条）
          ctx.save();
          ctx.beginPath();
          ctx.arc(arcCx, arcCy, arcR + 24, aBot, aTop, false);
          ctx.arc(arcCx, arcCy, arcR - 22, aTop, aBot, true);
          ctx.closePath();
          const bg = ctx.createLinearGradient(54, 48, 128, 340);
          bg.addColorStop(0, 'rgba(14, 46, 98, 0.54)');
          bg.addColorStop(0.5, 'rgba(8, 28, 66, 0.72)');
          bg.addColorStop(1, 'rgba(14, 46, 98, 0.54)');
          ctx.fillStyle = bg;
          ctx.fill();
          ctx.lineWidth = 3.2;
          ctx.strokeStyle = BS_INK;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(arcCx, arcCy, arcR + 21, aBot + 0.03, aTop - 0.03, false);
          ctx.lineWidth = 1.8;
          ctx.strokeStyle = draggingAim ? 'rgba(255, 234, 96, 0.85)' : 'rgba(104, 228, 255, 0.45)';
          ctx.stroke();
          ctx.restore();

          // 弧形精密刻度凹槽轨
          ctx.save();
          ctx.beginPath();
          ctx.arc(arcCx, arcCy, arcR, aBot, aTop, false);
          ctx.lineWidth = 10;
          ctx.lineCap = 'round';
          ctx.strokeStyle = 'rgba(4, 12, 28, 0.86)';
          ctx.stroke();

          // 放射状角度刻度线（0° 亮金标尺，每 15° 精密刻度）
          for (let d = -60; d <= 75; d += 15) {
            const rad = (d * Math.PI) / 180;
            const tt = (rad - AIM_MIN_RAD) / (AIM_MAX_RAD - AIM_MIN_RAD);
            const isZero = d === 0;
            const isMajor = d % 30 === 0;
            const [x1, y1] = ptForT(tt, isZero ? 18 : isMajor ? 14 : 10);
            const [x2, y2] = ptForT(tt, isZero ? -16 : isMajor ? -12 : -9);
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.lineWidth = isZero ? 3.0 : 1.7;
            ctx.strokeStyle = isZero ? '#ffe866' : 'rgba(130, 228, 255, 0.56)';
            ctx.stroke();
          }

          // 从 0° 水平基准线扫向当前仰角的高亮光弧
          const zeroT = (0 - AIM_MIN_RAD) / (AIM_MAX_RAD - AIM_MIN_RAD);
          const aZero = angForT(zeroT);
          const aCur = angForT(aimT);
          ctx.beginPath();
          ctx.arc(arcCx, arcCy, arcR, aZero, aCur, aCur < aZero);
          ctx.lineWidth = 6.5;
          ctx.lineCap = 'round';
          ctx.strokeStyle = draggingAim ? '#ffe94a' : '#3ef2ff';
          ctx.stroke();
          ctx.restore();

          // 弧顶【▲ +1°】与弧底【▼ -1°】微调步进圆钮（沿弧线自然延伸，支持轻点步进 + 长按发光连调）
          const [upX, upY] = [110, 36];
          const [dnX, dnY] = [110, 352];
          drawArenaCircleBtn(
            ctx,
            upX,
            upY,
            26,
            holdDir === 1 ? BS_YELLOW_TOP : '#2a6ce8',
            holdDir === 1 ? BS_ORANGE_BOT : '#11347d',
            {
              rimCol: holdDir === 1 ? '#fff799' : 'rgba(156, 232, 255, 0.78)',
              glowCol: holdDir === 1 ? 'rgba(255, 224, 72, 0.6)' : undefined,
              borderW: 3.4,
            },
          );
          drawVectorChevron(ctx, upX, upY - 1, 13, 'up', '#ffffff');

          drawArenaCircleBtn(
            ctx,
            dnX,
            dnY,
            26,
            holdDir === -1 ? BS_YELLOW_TOP : '#2a6ce8',
            holdDir === -1 ? BS_ORANGE_BOT : '#11347d',
            {
              rimCol: holdDir === -1 ? '#fff799' : 'rgba(156, 232, 255, 0.78)',
              glowCol: holdDir === -1 ? 'rgba(255, 224, 72, 0.6)' : undefined,
              borderW: 3.4,
            },
          );
          drawVectorChevron(ctx, dnX, dnY + 1, 13, 'down', '#ffffff');

          // 沿弧线游走的悬浮瞄准读数标（带准星圆点与高对比实时角度值）
          const [tx, ty] = ptForT(aimT, 0);
          const bx = tx - 14;
          const bw = draggingAim ? 86 : 78;
          const bh = draggingAim ? 38 : 34;

          ctx.save();
          // 弧轨定位准星珠
          ctx.beginPath();
          ctx.arc(tx, ty, draggingAim ? 8.5 : 7, 0, Math.PI * 2);
          ctx.fillStyle = draggingAim ? '#fff48f' : '#74faff';
          ctx.fill();
          ctx.lineWidth = 2.6;
          ctx.strokeStyle = BS_INK;
          ctx.stroke();

          // 斜切胶囊角度牌（贴在弧线外侧不压刻度）
          ctx.beginPath();
          ctx.roundRect(bx - bw * 0.5, ty - bh * 0.5 + 2.5, bw, bh, bh * 0.5);
          ctx.fillStyle = 'rgba(4, 10, 24, 0.58)';
          ctx.fill();

          ctx.beginPath();
          ctx.roundRect(bx - bw * 0.5, ty - bh * 0.5, bw, bh, bh * 0.5);
          const tg = ctx.createLinearGradient(0, ty - bh * 0.5, 0, ty + bh * 0.5);
          tg.addColorStop(0, draggingAim ? BS_YELLOW_TOP : '#36dcff');
          tg.addColorStop(1, draggingAim ? BS_ORANGE_BOT : '#0d76e0');
          ctx.fillStyle = tg;
          ctx.fill();
          ctx.lineWidth = 3.4;
          ctx.strokeStyle = BS_INK;
          ctx.stroke();

          ctx.beginPath();
          ctx.roundRect(bx - bw * 0.5 + 3, ty - bh * 0.5 + 2.5, bw - 6, bh * 0.36, bh * 0.25);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.26)';
          ctx.fill();

          drawBrawlText(ctx, `${aimDeg > 0 ? `+${aimDeg}` : aimDeg}°`, bx, ty + 1, {
            size: draggingAim ? 21 : 19,
            color: '#ffffff',
            strokeW: 5.2,
          });
          ctx.restore();
        },
        { offsetY: -aimStepVal * 2.5 },
      );
    }

    // 4. 右下角：经典百战天虫三大圆钮底坞（【当前武器】 + 【跳跃 · 双击空翻】 + 【按住蓄力 / 开火】）
    if (!this.overviewOn) {
      const dockX = sim.playRule === 'cards' ? 470 : 868;
      const dockW = sim.playRule === 'cards' ? 1066 : 668;
      this.qDockArc.place(
        L,
        vp,
        dockX,
        796,
        dockW,
        228,
        1,
        1,
        `c1DockArcV18|${sim.playRule}`,
        (ctx, dw, dh) => {
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(28, dh);
          ctx.quadraticCurveTo(dw * 0.24, 52, dw, 22);
          ctx.lineTo(dw, dh);
          ctx.closePath();
          const dg = ctx.createLinearGradient(0, 28, 0, dh);
          dg.addColorStop(0, 'rgba(18, 86, 178, 0.44)');
          dg.addColorStop(1, 'rgba(8, 28, 68, 0.70)');
          ctx.fillStyle = dg;
          ctx.fill();

          ctx.beginPath();
          ctx.moveTo(28, dh);
          ctx.quadraticCurveTo(dw * 0.24, 52, dw, 22);
          ctx.lineWidth = 3.2;
          ctx.strokeStyle = 'rgba(106, 232, 255, 0.68)';
          ctx.stroke();
          ctx.restore();
        },
      );

      // 实验室手牌模式专属 4 卡槽（常规经典模式完全隐藏，保持右下 3 大圆钮舒展不拥挤）
      if (sim.playRule === 'cards') {
        for (let i = 0; i < 4; i++) {
          if (i >= sim.cardHand.length) continue;
          const wid = sim.cardHand[i];
          const selected = wid === curW;
          const cost = CARD_COSTS[wid] ?? 1;
          const usable = sim.cardMana >= cost;
          const cPress = this.cardSp[i].step(0, dt);

          this.qCards[i].mesh.renderOrder = selected ? 27 : 25;
          this.qCards[i].place(
            L,
            vp,
            516 + i * 142,
            selected ? 842 : 854,
            138,
            152,
            1,
            1,
            `c1CardV18_${i}|${assetVer}|${wid}|${selected}|${usable}|${cost}`,
            ctx => {
              const cx = 69;
              const cy = 69;
              drawArenaCircleBtn(
                ctx,
                cx,
                cy,
                selected ? 58 : 54,
                !usable ? '#455066' : selected ? '#ffca28' : '#235ab0',
                !usable ? '#242b3b' : selected ? '#cc6e06' : '#0f2b5e',
                {
                  rimCol: selected ? '#fff8b3' : 'rgba(136, 214, 255, 0.65)',
                  glowCol: selected ? '#ffe63b' : undefined,
                  borderW: 4.6,
                },
              );
              drawWeaponIcon(ctx, wid, cx, cy - 6, 80, !usable);
              drawBrawlText(ctx, `${cost}费`, cx, cy + 44, {
                size: 18,
                color: '#fff68f',
                strokeW: 5.0,
              });
            },
            { scale: (selected ? 1.04 : 1) * (1 - cPress * 0.06), offsetY: cPress * 3 },
          );
        }
      } else {
        // 4a. 经典百战天虫单枚大号【当前武器】圆钮（巨幅 96px 图标 + 弹药胶囊 + 右上 2×2 军火库角标）
        const crPress = this.crateSp.step(this.crateOpen ? 0.14 : 0, dt);
        const ammo = sim.ammoLeft(sim.activeTeam, curW);
        const infinite = WEAPONS[curW].ammo < 0 || ammo < 0;
        const ammoTxt = infinite ? '∞' : `×${Math.max(0, ammo)}`;

        this.qCrateBtn.place(
          L,
          vp,
          936,
          836,
          178,
          178,
          1,
          1,
          `c1CurWepV20|${assetVer}|${curW}|${ammoTxt}|${this.crateOpen}`,
          ctx => {
            const cx = 89;
            const cy = 88;
            const r = 68;

            drawArenaCircleBtn(
              ctx,
              cx,
              cy,
              r,
              this.crateOpen ? BS_YELLOW_TOP : '#2668c9',
              this.crateOpen ? BS_YELLOW_BOT : '#0f2e6b',
              {
                rimCol: this.crateOpen ? '#fff8b3' : 'rgba(142, 224, 255, 0.72)',
                glowCol: this.crateOpen ? '#ffe63b' : undefined,
                borderW: 5.2,
              },
            );

            drawWeaponIcon(ctx, curW, cx, cy - 10, 98, false);
            drawArmoryGridBadge(ctx, cx + 49, cy - 48);

            drawBrawlText(ctx, SHORT_WEAPON_NAME[curW], cx, cy + 31, {
              size: 22,
              color: '#ffffff',
              strokeW: 6.2,
              maxWidth: 118,
            });

            const badgeW = ammoTxt.length >= 3 ? 68 : 56;
            ctx.beginPath();
            ctx.roundRect(cx - badgeW * 0.5, cy + 48, badgeW, 25, 12.5);
            ctx.fillStyle = 'rgba(7, 18, 44, 0.92)';
            ctx.fill();
            ctx.lineWidth = 2.8;
            ctx.strokeStyle = '#ffe94a';
            ctx.stroke();

            drawBrawlText(ctx, ammoTxt, cx, cy + 61, {
              size: ammoTxt === '∞' ? 23 : 18,
              color: '#fff68f',
              strokeW: 4.8,
            });
          },
          { scale: 1 - crPress * 0.05, offsetY: crPress * 2 },
        );

        // 引信秒数 / 空袭方向 / 钢梁旋转长短 / 空中投弹胶囊（悬浮在【当前武器】球正上方）
        const isAirDropReady = (jetpackOn || ropeActive || parachuteOn) && JETPACK_DROP_WEAPONS.has(curW);
        const showOpt =
          (FUSE_WEAPONS.has(curW) || curW === 'airstrike' || curW === 'girder' || isAirDropReady) &&
          !this.crateOpen &&
          sim.phase === 'turn';
        if (showOpt) {
          const optPress = this.optSp.step(0, dt);
          const girderDeg = GIRDER_ANGLES_DEG[sim.girderAngleIdx % GIRDER_ANGLES_DEG.length] ?? 0;
          const optTxt =
            curW === 'girder'
              ? `${girderDeg}° · ${sim.girderLong ? '长梁' : '短梁'}`
              : FUSE_WEAPONS.has(curW)
                ? isAirDropReady
                  ? `空投 ${Math.round(sim.grenadeFuse)}秒`
                  : `引信 ${Math.round(sim.grenadeFuse)}秒`
                : curW === 'airstrike'
                  ? sim.strikeDir >= 0
                    ? '向右轰炸'
                    : '向左轰炸'
                  : ropeActive
                    ? '绳上投弹!'
                    : parachuteOn
                      ? '伞降投弹!'
                      : '空降投弹!';
          const clickableOpt = FUSE_WEAPONS.has(curW) || curW === 'airstrike' || curW === 'girder';
          this.qOptBtn.place(
            L,
            vp,
            940,
            776,
            174,
            54,
            1,
            1,
            `c1OptV28|${optTxt}|${isAirDropReady}|${clickableOpt}`,
            ctx => {
              ctx.beginPath();
              ctx.roundRect(6, 5, 162, 42, 21);
              const og = ctx.createLinearGradient(0, 5, 0, 47);
              og.addColorStop(0, isAirDropReady ? BS_YELLOW_TOP : BS_ORANGE_TOP);
              og.addColorStop(1, isAirDropReady ? '#d97706' : BS_ORANGE_BOT);
              ctx.fillStyle = og;
              ctx.fill();
              ctx.lineWidth = 3.6;
              ctx.strokeStyle = BS_INK;
              ctx.stroke();
              drawBrawlText(ctx, optTxt, clickableOpt ? 77 : 87, 27, {
                size: 18,
                color: '#ffffff',
                strokeW: 5.0,
              });
              if (clickableOpt) {
                drawVectorChevron(ctx, 146, 26, 13, 'right', '#fff5a8');
              }
            },
            { scale: 1 - optPress * 0.05 },
          );
        }
      }

      // 4b. 大号翠绿【跳跃 · 双击空翻】圆钮
      const jPress = this.jumpSp.step(0, dt);
      const isFlipFlash = performance.now() < this.flipFlashUntil;
      const leapMode = sim.moveStyle === 'sling';
      const leapArmed = leapMode && sim.slingLeapArmed && sim.slingLeapsLeft > 0;

      this.qJumpBtn.place(
        L,
        vp,
        1122,
        832,
        178,
        180,
        1,
        1,
        `c1JumpV18|${leapMode}|${leapArmed}|${sim.slingLeapsLeft}|${isFlipFlash}`,
        ctx => {
          const cx = 89;
          const cy = 94;
          const r = 68;

          drawArenaCircleBtn(
            ctx,
            cx,
            cy,
            r,
            isFlipFlash ? BS_SKY_TOP : leapMode && !leapArmed ? '#3b6db5' : BS_GREEN_TOP,
            isFlipFlash ? BS_SKY_BOT : leapMode && !leapArmed ? '#1a3870' : BS_GREEN_BOT,
            {
              rimCol: isFlipFlash ? '#fff699' : 'rgba(195, 255, 185, 0.72)',
              glowCol: isFlipFlash ? '#ffe938' : undefined,
              borderW: 5.2,
            },
          );

          if (leapMode) {
            drawBrawlText(
              ctx,
              sim.slingLeapsLeft <= 0 ? '已飞跃' : leapArmed ? '飞跃中' : '飞跃',
              cx,
              cy,
              { size: 26, color: '#ffffff', strokeW: 6.5 },
            );
          } else {
            drawJumpVaultGlyph(ctx, cx, cy - 15, 0.98, isFlipFlash);
            drawBrawlText(ctx, isFlipFlash ? '后空翻!' : '跳跃', cx, cy + 24, {
              size: 27,
              color: '#ffffff',
              strokeW: 6.8,
            });

            ctx.beginPath();
            ctx.roundRect(cx - 50, 6, 100, 25, 12.5);
            ctx.fillStyle = 'rgba(10, 28, 56, 0.90)';
            ctx.fill();
            ctx.lineWidth = 2.6;
            ctx.strokeStyle = isFlipFlash ? '#ffe938' : 'rgba(140, 232, 255, 0.82)';
            ctx.stroke();
            drawBrawlText(ctx, '双击空翻', cx, 19, {
              size: 14,
              color: isFlipFlash ? '#ffe94a' : '#d8f6ff',
              strokeW: 4.0,
            });
          }
        },
        { scale: (isFlipFlash ? 1.06 : 1) * (1 - jPress * 0.06), offsetY: jPress * 3 },
      );

      // 4c. 超大琥珀金【按住蓄力 / 开火】主按钮（单向满蓄自动发射 + 上次力度记忆刻度 + 滑出取消态 + 全道具语义标签）
      if (sim.moveStyle !== 'sling') {
        const fPress = this.fireSp.step(ctrl.fireDown ? 0.12 : 0, dt);
        const airDropReady = (jetpackOn || ropeActive || parachuteOn) && JETPACK_DROP_WEAPONS.has(curW);
        const isChargeWep = WEAPONS[curW].charge && !airDropReady;
        const chargingNow = !!ctrl.chargeActive && !airDropReady;
        const cancelHover = !!ctrl.chargeCancel;
        const rawPct = Math.max(0, Math.min(100, Math.round(ctrl.chargePct ?? 0)));
        const pct = PERF.tier === 'ultra' ? rawPct : Math.round(rawPct / 2) * 2;
        const lastPct = Math.max(0, Math.min(100, Math.round(ctrl.lastShotPct ?? 0)));
        const hasOwnedSheep =
          humanTurn &&
          sim.phase === 'retreat' &&
          !!aw &&
          sim.projs.some(p => p.kind === 'sheep' && p.ownerId === aw.id);
        const placeBlocked =
          sim.phase === 'turn' &&
          ((curW === 'girder' && !sim.canPlaceCurrentGirder()) ||
            (curW === 'teleport' && !sim.canTeleportCurrent()));
        const drillingDown = !!(aw && aw.alive && (aw.pneumaticT ?? 0) > 0);
        const disabled = !humanTurn || (sim.phase !== 'turn' && !hasOwnedSheep);

        this.qFireBtn.place(
          L,
          vp,
          1310,
          800,
          210,
          210,
          1,
          1,
          `c1FireBtnV28|${curW}|${isChargeWep}|${chargingNow}|${cancelHover}|${pct}|${lastPct}|${jetpackOn}|${ropeActive}|${parachuteOn}|${drillingDown}|${placeBlocked}|${airDropReady}|${hasOwnedSheep}|${disabled}`,
          ctx => {
            const cx = 105;
            const cy = 105;
            const r = 84;

            // 外圈环形蓄力刻度槽与「上一发力度记忆线」
            if (isChargeWep && !hasOwnedSheep) {
              const ringR = r + 10;
              const startA = Math.PI * 0.72;
              const spanA = Math.PI * 1.56;

              ctx.beginPath();
              ctx.arc(cx, cy, ringR, startA, startA + spanA);
              ctx.lineWidth = 10;
              ctx.lineCap = 'round';
              ctx.strokeStyle = 'rgba(6, 16, 38, 0.72)';
              ctx.stroke();

              if (chargingNow && pct > 0) {
                ctx.beginPath();
                ctx.arc(cx, cy, ringR, startA, startA + spanA * (pct / 100));
                ctx.lineWidth = 7.5;
                ctx.lineCap = 'round';
                ctx.strokeStyle = cancelHover ? '#ff5952' : pct >= 85 ? '#ff5226' : pct >= 45 ? '#ffe938' : '#5ef578';
                ctx.stroke();
              }

              if (lastPct > 0) {
                const memA = startA + spanA * (lastPct / 100);
                ctx.beginPath();
                ctx.moveTo(cx + Math.cos(memA) * (ringR - 8), cy + Math.sin(memA) * (ringR - 8));
                ctx.lineTo(cx + Math.cos(memA) * (ringR + 9), cy + Math.sin(memA) * (ringR + 9));
                ctx.lineWidth = 5.4;
                ctx.strokeStyle = BS_INK;
                ctx.stroke();
                ctx.lineWidth = 3.0;
                ctx.strokeStyle = '#6ef7ff';
                ctx.stroke();
              }
            }

            drawArenaCircleBtn(
              ctx,
              cx,
              cy,
              r,
              disabled || placeBlocked
                ? '#4c5870'
                : hasOwnedSheep || cancelHover
                  ? BS_RED_TOP
                  : chargingNow
                    ? '#ffea42'
                    : BS_YELLOW_TOP,
              disabled || placeBlocked
                ? '#283042'
                : hasOwnedSheep || cancelHover
                  ? BS_RED_BOT
                  : chargingNow
                    ? '#f06400'
                    : BS_ORANGE_BOT,
              {
                rimCol: disabled || placeBlocked
                  ? 'rgba(180,195,220,0.32)'
                  : hasOwnedSheep || cancelHover
                    ? '#ffd2cf'
                    : '#fff9b8',
                glowCol:
                  hasOwnedSheep
                    ? '#ff5a52'
                    : chargingNow && !cancelHover
                      ? '#ffe938'
                      : undefined,
                borderW: 5.8,
                alpha: disabled ? 0.68 : 1,
              },
            );

            if (hasOwnedSheep) {
              drawFireReticleGlyph(ctx, cx, cy - 16, 1.06);
              drawBrawlText(ctx, '点击引爆!', cx, cy + 31, {
                size: 26,
                color: '#fff699',
                strokeW: 7.0,
              });
            } else if (cancelHover) {
              drawVectorCross(ctx, cx, cy - 14, 22, '#ffffff', 6.8);
              drawBrawlText(ctx, '松手取消', cx, cy + 32, {
                size: 24,
                color: '#fff599',
                strokeW: 6.5,
              });
            } else if (chargingNow && isChargeWep) {
              drawBrawlText(ctx, `${pct}%`, cx, cy - 6, {
                size: 42,
                color: '#ffffff',
                strokeW: 8.5,
              });
              drawBrawlText(ctx, '满蓄自发', cx, cy + 36, {
                size: 21,
                color: '#fff699',
                strokeW: 5.6,
              });
            } else {
              drawFireReticleGlyph(ctx, cx, cy - 15, 1.02);
              const label =
                curW === 'jetpack'
                  ? jetpackOn
                    ? '关闭喷气'
                    : '开启喷气'
                  : curW === 'rope'
                    ? ropeActive
                      ? '松开钩绳'
                      : '发射钩绳'
                    : curW === 'girder'
                      ? placeBlocked
                        ? '位置受阻'
                        : '放置钢梁'
                      : curW === 'teleport'
                        ? placeBlocked
                          ? '不可传送'
                          : '确认传送'
                        : curW === 'drill'
                          ? drillingDown
                            ? '停止钻地'
                            : '向下钻地'
                          : curW === 'parachute'
                            ? parachuteOn
                              ? '收起伞篷'
                              : '展开降落'
                            : airDropReady
                              ? '空投炸弹'
                              : isChargeWep
                                ? '按住蓄力'
                                : '点按开火';
              drawBrawlText(ctx, label, cx, cy + 31, {
                size: 24,
                color: placeBlocked ? '#ffb0a8' : '#ffffff',
                strokeW: 6.6,
              });

              if (isChargeWep && lastPct > 0) {
                ctx.beginPath();
                ctx.roundRect(cx - 56, 6, 112, 25, 12.5);
                ctx.fillStyle = 'rgba(8, 24, 54, 0.90)';
                ctx.fill();
                ctx.lineWidth = 2.6;
                ctx.strokeStyle = '#6ef7ff';
                ctx.stroke();
                drawBrawlText(ctx, `上次 ${lastPct}%`, cx, 19, {
                  size: 15,
                  color: '#9ef9ff',
                  strokeW: 4.2,
                });
              }
            }
          },
          {
            scale:
              (hasOwnedSheep ? 1.04 + Math.sin(time * 12) * 0.035 : chargingNow ? 1.04 : 1) *
              (1 - fPress * 0.05),
            offsetY: fPress * 2,
          },
        );

        // 按住蓄力武器期间：左上方浮现醒目红靶胶囊【滑出按钮取消 / 松手取消发射!】
        if (ctrl.fireDown && isChargeWep && humanTurn && sim.phase === 'turn') {
          const cancelScale = this.cancelSp.step(cancelHover ? 1 : 0, dt);
          const pulse = 1 + Math.sin(time * 7.5) * 0.025;
          this.qCancelZone.place(
            L,
            vp,
            1068,
            712,
            268,
            84,
            1,
            1,
            `c1FireCancelPill|${cancelHover}`,
            ctx => {
              const pw = 244;
              const ph = 62;
              const px = 12;
              const py = 11;

              ctx.beginPath();
              ctx.roundRect(px, py, pw, ph, ph * 0.5);
              const rg = ctx.createLinearGradient(0, py, 0, py + ph);
              rg.addColorStop(0, cancelHover ? '#ff6a52' : 'rgba(218, 38, 48, 0.92)');
              rg.addColorStop(1, cancelHover ? '#d91622' : 'rgba(138, 14, 24, 0.94)');
              ctx.fillStyle = rg;
              ctx.fill();
              ctx.lineWidth = 3.8;
              ctx.strokeStyle = BS_INK;
              ctx.stroke();

              ctx.beginPath();
              ctx.roundRect(px + 3, py + 3, pw - 6, ph - 6, (ph - 6) * 0.5);
              ctx.lineWidth = 1.8;
              ctx.strokeStyle = cancelHover ? '#fff799' : 'rgba(255, 205, 205, 0.65)';
              ctx.stroke();

              drawVectorCross(ctx, px + 36, py + ph * 0.5, 11, '#ffffff', 4.6);
              drawBrawlText(
                ctx,
                cancelHover ? '松手取消发射!' : '滑出按钮取消',
                px + 136,
                py + ph * 0.52,
                {
                  size: cancelHover ? 20 : 19,
                  color: cancelHover ? '#fff799' : '#ffffff',
                  strokeW: 5.4,
                },
              );
            },
            { scale: pulse * (1 + cancelScale * 0.08) },
          );
        }
      }
    }

    // 5. 居中军火库弹窗：吃鸡轻装模式为极简 5 格大图标栏（2 随身 + 3 拾取），经典模式为 4×5 全 19 武
    const rackV = this.rackSp.step(this.crateOpen && !this.paused ? 1 : 0, dt);
    if (rackV > 0.04 && sim.playRule !== 'cards' && !this.paused) {
      const baseVp = makeUiViewport(vp.w, vp.h);
      this.qPauseScrim.update(
        L,
        vp.w * 0.5,
        vp.h * 0.5,
        32,
        32,
        'rackScrimFull',
        (ctx, cw, ch) => {
          ctx.fillStyle = 'rgba(5, 12, 28, 0.68)';
          ctx.fillRect(0, 0, cw, ch);
        },
        { scale: Math.ceil(Math.max(vp.w, vp.h) / 30) + 2 },
      );

      if (sim.scavengeMode) {
        const hotbar = sim.getTeamHotbar(sim.activeTeam);
        this.qRackModal.place(
          L,
          baseVp,
          228,
          318,
          1080,
          368,
          0.5,
          0.5,
          `c1ScavRackV32|${assetVer}|${curW}|${hotbar.map(w => `${w}:${sim.ammoLeft(sim.activeTeam, w)}`).join(',')}`,
          ctx => {
            drawSkewPanel(ctx, 14, 18, 1052, 336, {
              skew: -0.025,
              topCol: BS_NAVY_TOP,
              botCol: BS_NAVY_BOT,
              lipCol: BS_NAVY_LIP,
              lipH: 11,
              borderW: 5.2,
              radius: 18,
              bevel: 10,
            });
            drawSkewPanel(ctx, 240, 2, 600, 62, {
              skew: -0.14,
              topCol: BS_BLUE_TOP,
              botCol: BS_BLUE_BOT,
              lipCol: BS_BLUE_LIP,
              lipH: 7,
              borderW: 4.5,
              bevel: 7,
            });
            drawBrawlText(ctx, '吃鸡轻装栏 · 2随身 + 3拾取位', 540, 33, {
              size: 25,
              color: '#ffe94a',
              strokeW: 6.5,
            });
            drawArenaCircleBtn(ctx, 1020, 46, 26, BS_RED_TOP, BS_RED_BOT, {
              rimCol: 'rgba(255, 200, 200, 0.65)',
              borderW: 4.0,
            });
            drawVectorCross(ctx, 1020, 46, 10, '#ffffff', 4.5);

            const cellW = 186;
            const cellH = 216;
            const gapX = 14;
            for (let i = 0; i < 5; i++) {
              const x0 = 48 + i * (cellW + gapX);
              const y0 = 96;
              const wid = hotbar[i];
              const isBase = i < 2;
              const slotTag = i === 0 ? '随身主炮' : i === 1 ? '随身辅具' : `拾取槽 ${i - 1}`;
              if (!wid) {
                drawSkewPanel(ctx, x0, y0, cellW, cellH, {
                  skew: -0.04,
                  topCol: '#243047',
                  botCol: '#151d2e',
                  lipCol: '#090e1a',
                  lipH: 6,
                  borderW: 3.2,
                  radius: 14,
                });
                drawBrawlText(ctx, slotTag, x0 + cellW * 0.5, y0 + 28, {
                  size: 16,
                  color: '#88a4cc',
                  strokeW: 4.0,
                });
                drawBrawlText(ctx, '空位', x0 + cellW * 0.5, y0 + 104, {
                  size: 28,
                  color: '#62789c',
                  strokeW: 5.5,
                });
                drawBrawlText(ctx, '走图捡明牌神装', x0 + cellW * 0.5, y0 + 168, {
                  size: 14,
                  color: '#7da8d6',
                  strokeW: 3.6,
                });
                continue;
              }
              const sel = wid === curW;
              const left = sim.ammoLeft(sim.activeTeam, wid);
              const inf = left < 0;
              const ok = sim.canUse(sim.activeTeam, wid) && (inf || left > 0);
              drawSkewPanel(ctx, x0, y0, cellW, cellH, {
                skew: -0.04,
                topCol: !ok ? '#3d465c' : sel ? '#ffca28' : isBase ? '#2965d4' : '#6c34d4',
                botCol: !ok ? '#232938' : sel ? '#cc6e06' : isBase ? '#133070' : '#3a1680',
                lipCol: '#091430',
                lipH: 7,
                borderW: sel ? 5.0 : 3.6,
                radius: 14,
                glowCol: sel ? '#ffe938' : isBase ? '#6ce8ff' : '#d470ff',
              });
              drawBrawlText(ctx, slotTag, x0 + cellW * 0.5, y0 + 22, {
                size: 14.5,
                color: isBase ? '#ffe97a' : '#e6b8ff',
                strokeW: 3.8,
              });
              drawWeaponIcon(ctx, wid, x0 + cellW * 0.5, y0 + 88, 92, !ok);
              drawBrawlText(ctx, WEAPON_TEXT[wid].name, x0 + cellW * 0.5, y0 + 154, {
                size: 20,
                color: '#ffffff',
                strokeW: 5.4,
                maxWidth: cellW - 14,
              });
              drawBrawlText(ctx, inf ? '弹药 ∞' : `剩余 ×${Math.max(0, left)}`, x0 + cellW * 0.5, y0 + 188, {
                size: 17,
                color: sel ? '#fff8c4' : '#9ef9ff',
                strokeW: 4.5,
              });
            }
          },
          { scale: Math.max(0.1, rackV) },
        );
      } else {
      this.qRackModal.place(
        L,
        baseVp,
        196,
        108,
        1144,
        808,
        0.5,
        0.5,
        `c1RackV28|${assetVer}|${curW}|${jetpackOn}|${ropeActive}|${parachuteOn}|${WEAPON_IDS.map(w => `${sim.canUse(sim.activeTeam, w) ? 1 : 0}:${sim.ammoLeft(sim.activeTeam, w)}`).join(',')}`,
        ctx => {
          drawSkewPanel(ctx, 14, 18, 1116, 778, {
            skew: -0.02,
            topCol: BS_NAVY_TOP,
            botCol: BS_NAVY_BOT,
            lipCol: BS_NAVY_LIP,
            lipH: 11,
            borderW: 5.4,
            radius: 18,
            bevel: 10,
          });

          drawSkewPanel(ctx, 290, 2, 564, 66, {
            skew: -0.14,
            topCol: BS_BLUE_TOP,
            botCol: BS_BLUE_BOT,
            lipCol: BS_BLUE_LIP,
            lipH: 8,
            borderW: 4.8,
            bevel: 7,
          });
          drawBrawlText(ctx, `战术军火库 · 当前：${WEAPON_TEXT[curW].name}`, 572, 35, {
            size: 26,
            color: '#ffe94a',
            strokeW: 7.0,
            maxWidth: 520,
          });

          // 右上红叉关闭钮
          drawArenaCircleBtn(ctx, 1088, 48, 27, BS_RED_TOP, BS_RED_BOT, {
            rimCol: 'rgba(255, 200, 200, 0.65)',
            borderW: 4.0,
          });
          drawVectorCross(ctx, 1088, 48, 10.5, '#ffffff', 4.5);

          const cellW = 186;
          const cellH = 160;
          const gapX = 12;
          const gapY = 12;
          const rowColors = ['#2e82ff', '#ff5938', '#38c868', '#9854ff'];
          const rowShorts = ['抛射\n枪械', '爆破\n特武', '近战\n改地', '位移\n工具'];

          for (let r = 0; r < WEAPON_ROWS.length; r++) {
            const row = WEAPON_ROWS[r];
            const y0 = 92 + r * (cellH + gapY);

            // 左侧分类竖标卡
            drawSkewPanel(ctx, 30, y0 + 4, 84, cellH - 8, {
              skew: -0.03,
              topCol: rowColors[r % rowColors.length],
              botCol: '#13244a',
              lipCol: '#091228',
              lipH: 5,
              borderW: 3.2,
              radius: 11,
            });
            const lines = (rowShorts[r] ?? row.label).split('\n');
            drawBrawlText(ctx, lines[0] ?? '', 72, y0 + cellH * 0.5 - 15, {
              size: 19,
              color: '#ffffff',
              strokeW: 5.0,
            });
            if (lines[1]) {
              drawBrawlText(ctx, lines[1], 72, y0 + cellH * 0.5 + 15, {
                size: 19,
                color: '#fff4a8',
                strokeW: 5.0,
              });
            }

            for (let c = 0; c < row.items.length; c++) {
              const wid = row.items[c];
              const x0 = 126 + c * (cellW + gapX);
              const sel = wid === curW;
              const left = sim.ammoLeft(sim.activeTeam, wid);
              const inf = WEAPONS[wid].ammo < 0 || left < 0;
              const unlocked = sim.canUse(sim.activeTeam, wid);
              const ok = unlocked && (inf || left > 0);
              const canAirDrop = (jetpackOn || ropeActive || parachuteOn) && JETPACK_DROP_WEAPONS.has(wid);

              drawSkewPanel(ctx, x0, y0, cellW, cellH, {
                skew: -0.04,
                topCol: !ok ? '#3d465c' : sel ? '#ffca28' : '#244d9c',
                botCol: !ok ? '#232938' : sel ? '#cc6e06' : '#132a5c',
                lipCol: '#091430',
                lipH: 6,
                borderW: sel ? 4.8 : 3.4,
                radius: 12,
                glowCol: sel ? '#ffe938' : canAirDrop && ok ? '#6ef7ff' : undefined,
              });

              drawWeaponIcon(ctx, wid, x0 + cellW * 0.5, y0 + 54, 78, !ok);

              drawBrawlText(ctx, WEAPON_TEXT[wid].name, x0 + cellW * 0.5, y0 + 112, {
                size: 19,
                color: '#ffffff',
                strokeW: 5.4,
                maxWidth: cellW - 14,
              });

              drawBrawlText(ctx, WEAPON_ROLE_TAG[wid], x0 + cellW * 0.5, y0 + 139, {
                size: 13,
                color: sel ? '#fff8c4' : '#b8dcff',
                strokeW: 3.6,
                maxWidth: cellW - 12,
              });

              if (canAirDrop && ok) {
                ctx.beginPath();
                ctx.roundRect(x0 + 8, y0 + 8, 50, 22, 11);
                ctx.fillStyle = '#0c3c6e';
                ctx.fill();
                ctx.lineWidth = 2.0;
                ctx.strokeStyle = '#6ef7ff';
                ctx.stroke();
                drawBrawlText(ctx, '空投', x0 + 33, y0 + 19.5, {
                  size: 12.5,
                  color: '#9ef9ff',
                  strokeW: 3.4,
                });
              }

              const badgeTxt = !unlocked ? '未解锁' : inf ? '∞' : `×${Math.max(0, left)}`;
              const bw = badgeTxt.length >= 3 ? 60 : 44;
              ctx.beginPath();
              ctx.roundRect(x0 + cellW - bw - 8, y0 + 8, bw, 23, 11.5);
              ctx.fillStyle = sel ? '#542600' : 'rgba(7, 18, 42, 0.88)';
              ctx.fill();
              ctx.lineWidth = 2.2;
              ctx.strokeStyle = sel ? '#ffe94a' : BS_INK;
              ctx.stroke();

              drawBrawlText(ctx, badgeTxt, x0 + cellW - bw * 0.5 - 8, y0 + 20, {
                size: badgeTxt === '∞' ? 19 : 14.5,
                color: !ok ? '#a8b5cc' : '#ffe94a',
                strokeW: 4.0,
              });
            }
          }

          // 第 4 行第 5 格：百战原版操控速览卡
          const tx0 = 126 + 4 * (cellW + gapX);
          const ty0 = 92 + 3 * (cellH + gapY);
          drawSkewPanel(ctx, tx0, ty0, cellW, cellH, {
            skew: -0.04,
            topCol: '#17346b',
            botCol: '#0d1e42',
            lipCol: '#071026',
            lipH: 6,
            borderW: 3.4,
            radius: 12,
          });
          drawBrawlText(ctx, '百战操控秘籍', tx0 + cellW * 0.5, ty0 + 26, {
            size: 17,
            color: '#ffe94a',
            strokeW: 4.6,
          });
          drawBrawlText(ctx, '单向蓄力·满蓄自动发', tx0 + cellW * 0.5, ty0 + 58, {
            size: 13,
            color: '#9ef9ff',
            strokeW: 3.6,
            maxWidth: cellW - 14,
          });
          drawBrawlText(ctx, '钩绳/降落伞可空中投弹', tx0 + cellW * 0.5, ty0 + 88, {
            size: 13,
            color: '#ffd1a8',
            strokeW: 3.6,
            maxWidth: cellW - 14,
          });
          drawBrawlText(ctx, '点顶部头像或雷达找人', tx0 + cellW * 0.5, ty0 + 118, {
            size: 13,
            color: '#b8f5c4',
            strokeW: 3.6,
            maxWidth: cellW - 14,
          });
          drawBrawlText(ctx, 'Q旋转钢梁 · H一键回焦', tx0 + cellW * 0.5, ty0 + 144, {
            size: 12.5,
            color: '#ffe898',
            strokeW: 3.4,
            maxWidth: cellW - 14,
          });
        },
        { scale: Math.max(0.1, rackV) },
      );
      }
    }

    // 6. 左下角：C1 半透明青光圆形走位摇杆（平时水平定速走位；喷气/钩绳/钢梁/传送自动解锁四向）
    if (!this.overviewOn && sim.moveStyle !== 'sling') {
      const sx = Math.max(-1, Math.min(1, ctrl.stickX));
      const sy = stick4Way ? Math.max(-1, Math.min(1, ctrl.stickY)) : 0;
      const mag = Math.hypot(sx, sy);
      const visX = mag > 1 ? sx / mag : sx;
      const visY = mag > 1 ? sy / mag : sy;
      const activeTouch = Math.abs(sx) > 0.06 || Math.abs(sy) > 0.06;

      const stickSteps = PERF.tier === 'ultra' ? 12 : 8;
      this.qStick.place(
        L,
        vp,
        46,
        764,
        228,
        228,
        0,
        1,
        `c1WalkStickV28|${Math.round(visX * stickSteps)}|${Math.round(visY * stickSteps)}|${stick4Way}`,
        ctx => {
          const cx = 114;
          const cy = 112;
          const outerR = 86;

          ctx.beginPath();
          ctx.arc(cx, cy + 4, outerR + 2, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(4, 12, 28, 0.36)';
          ctx.fill();

          ctx.beginPath();
          ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
          const rg = ctx.createRadialGradient(cx, cy - 22, 12, cx, cy, outerR);
          rg.addColorStop(0, 'rgba(24, 78, 138, 0.56)');
          rg.addColorStop(1, 'rgba(8, 26, 56, 0.76)');
          ctx.fillStyle = rg;
          ctx.fill();
          ctx.lineWidth = 4.0;
          ctx.strokeStyle = BS_INK;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(cx, cy, outerR - 3.5, 0, Math.PI * 2);
          ctx.lineWidth = 2.4;
          ctx.strokeStyle = activeTouch ? 'rgba(110, 246, 255, 0.85)' : 'rgba(104, 224, 255, 0.54)';
          ctx.stroke();

          if (!stick4Way) {
            // 左右半区定速感应亮弧（按下哪一侧立即亮起电光青反馈，传达点按即走/定速干脆手感）
            if (Math.abs(sx) > 0.08) {
              ctx.save();
              ctx.beginPath();
              if (sx < 0) {
                ctx.arc(cx, cy, outerR - 5, Math.PI * 0.62, Math.PI * 1.38);
              } else {
                ctx.arc(cx, cy, outerR - 5, -Math.PI * 0.38, Math.PI * 0.38);
              }
              ctx.lineWidth = 8;
              ctx.lineCap = 'round';
              ctx.strokeStyle = 'rgba(104, 248, 255, 0.78)';
              ctx.stroke();
              ctx.restore();
            }

            // 水平微调走位导轨槽（明确传达纯左右走位语义）
            ctx.beginPath();
            ctx.roundRect(cx - 56, cy - 15, 112, 30, 15);
            ctx.fillStyle = 'rgba(5, 16, 38, 0.62)';
            ctx.fill();
            ctx.lineWidth = 2.0;
            ctx.strokeStyle = 'rgba(110, 228, 255, 0.36)';
            ctx.stroke();
          }

          drawVectorChevron(ctx, cx - 68, cy, 20, 'left', sx < -0.08 ? '#6ef7ff' : 'rgba(220,245,255,0.85)');
          drawVectorChevron(ctx, cx + 68, cy, 20, 'right', sx > 0.08 ? '#6ef7ff' : 'rgba(220,245,255,0.85)');
          if (stick4Way) {
            drawVectorChevron(ctx, cx, cy - 64, 15, 'up', sy > 0.08 ? '#ffe966' : 'rgba(180,228,255,0.55)');
            drawVectorChevron(ctx, cx, cy + 62, 15, 'down', sy < -0.08 ? '#ffe966' : 'rgba(180,228,255,0.55)');
          }

          const knobX = cx + visX * 44;
          const knobY = cy - visY * 42;
          drawArenaCircleBtn(
            ctx,
            knobX,
            knobY,
            37,
            activeTouch ? '#6bfaff' : '#35dcff',
            activeTouch ? '#0fa6f2' : '#0b74cc',
            {
              rimCol: '#e0fdff',
              glowCol: activeTouch ? 'rgba(96, 248, 255, 0.62)' : undefined,
              borderW: 4.0,
            },
          );

          drawBrawlText(ctx, jetpackOn ? '喷气飞行' : '左右走位', cx, cy + outerR - 14, {
            size: 17,
            color: '#e4f8ff',
            strokeW: 4.8,
          });
        },
      );

      this.stickHome.x = this.qStick.cx;
      this.stickHome.y = this.qStick.cy;
      this.stickSize = Math.max(88, Math.round(172 * u));
    }

    // 6.4 底部中央紧凑全岛战术雷达缩略条（全自适应 5 档地图尺寸：地形剪影 + 敌我红绿点 + 主角金星 + 相机视口白框，点击/拖动即定位！）
    if (!this.crateOpen && !this.paused && sim.playRule !== 'cards') {
      const t = sim.terrain;
      const halfW = t.halfW;
      const worldW = t.worldW;
      const worldH = t.worldH;
      const gw = t.gw;
      const gh = t.gh;
      const cv = ctrl.camView;
      const wormSig = sim.worms
        .map(w => (w.alive ? `${w.id}:${Math.round(w.x * 2)},${Math.round(w.y * 2)}` : ''))
        .join(';');
      const crateSig = sim.crates
        .map(c => (c.alive ? `${Math.round(c.x)},${Math.round(c.y)}` : ''))
        .join(';');
      const camSig = cv
        ? `${Math.round(cv.x * 2)},${Math.round(cv.y * 2)},${Math.round(cv.halfW)},${Math.round(cv.halfH)}`
        : '0';

      this.qRadar.place(
        L,
        vp,
        396,
        918,
        460,
        92,
        0.5,
        1,
        `c1RadarV28|${t.mapId}|${t.version}|${sim.activeId}|${myTeam}|${Math.round(sim.waterY * 4)}|${wormSig}|${crateSig}|${camSig}`,
        ctx => {
          const rw = 460;
          const rh = 92;
          const padX = 16;
          const padY = 12;
          const mapW = rw - padX * 2;
          const mapH = rh - padY * 2;
          const toMx = (wx: number) => padX + ((wx + halfW) / worldW) * mapW;
          const toMy = (wy: number) => padY + (1 - Math.max(0, Math.min(1, wy / worldH))) * mapH;

          // 外框深蓝半透明毛玻璃底板
          ctx.beginPath();
          ctx.roundRect(4, 4, rw - 8, rh - 8, 16);
          const bg = ctx.createLinearGradient(0, 4, 0, rh - 4);
          bg.addColorStop(0, 'rgba(10, 26, 58, 0.78)');
          bg.addColorStop(1, 'rgba(5, 14, 34, 0.88)');
          ctx.fillStyle = bg;
          ctx.fill();
          ctx.lineWidth = 3.2;
          ctx.strokeStyle = BS_INK;
          ctx.stroke();

          ctx.beginPath();
          ctx.roundRect(7, 7, rw - 14, rh - 14, 13);
          ctx.lineWidth = 1.6;
          ctx.strokeStyle = 'rgba(104, 224, 255, 0.42)';
          ctx.stroke();

          // 裁剪地图内部绘图区
          ctx.save();
          ctx.beginPath();
          ctx.roundRect(padX, padY, mapW, mapH, 8);
          ctx.clip();

          // 水面层
          const waterPxY = toMy(sim.waterY);
          ctx.fillStyle = t.biome === 'magma' ? 'rgba(220, 72, 24, 0.45)' : 'rgba(24, 146, 214, 0.36)';
          ctx.fillRect(padX, waterPxY, mapW, padY + mapH - waterPxY);

          // 采样粗地形格子绘制精确岛屿剪影（自适应 gw×gh，步长 2 格 = 单帧 <0.1ms）
          const cells = t.cells;
          const stepX = 2;
          const stepY = 2;
          const pixW = (stepX / gw) * mapW + 0.8;
          const pixH = (stepY / gh) * mapH + 0.8;
          for (let gy = 0; gy < gh; gy += stepY) {
            const py = padY + (1 - (gy + stepY) / gh) * mapH;
            for (let gx = 0; gx < gw; gx += stepX) {
              const m = cells[gy * gw + gx];
              if (m === 0) continue;
              const px = padX + (gx / gw) * mapW;
              ctx.fillStyle =
                m === 4
                  ? '#8ec8ff'
                  : m === 1
                    ? '#52d65c'
                    : '#7b8fa8';
              ctx.fillRect(px, py, pixW, pixH);
            }
          }

          // 补给箱亮黄小方块
          ctx.fillStyle = '#ffe94a';
          for (const c of sim.crates) {
            if (!c.alive) continue;
            const cx2 = toMx(c.x);
            const cy2 = toMy(c.y + 0.3);
            ctx.fillRect(cx2 - 3, cy2 - 3, 6, 6);
          }

          // 敌我存活角色圆点（我方翠绿、敌方赤红、当前行动者加大金星环）
          for (const w of sim.worms) {
            if (!w.alive) continue;
            const wx2 = toMx(w.x);
            const wy2 = toMy(w.y + 0.5);
            const isAlly = w.team === myTeam;
            const isAct = w.id === sim.activeId;
            if (isAct) {
              ctx.beginPath();
              ctx.arc(wx2, wy2, 8.5, 0, Math.PI * 2);
              ctx.fillStyle = 'rgba(255, 233, 64, 0.36)';
              ctx.fill();
              ctx.beginPath();
              ctx.arc(wx2, wy2, 5.4, 0, Math.PI * 2);
              ctx.fillStyle = '#ffe938';
              ctx.fill();
              ctx.lineWidth = 2.0;
              ctx.strokeStyle = BS_INK;
              ctx.stroke();
            } else {
              ctx.beginPath();
              ctx.arc(wx2, wy2, 4.2, 0, Math.PI * 2);
              ctx.fillStyle = isAlly ? '#56ff74' : '#ff4d45';
              ctx.fill();
              ctx.lineWidth = 1.6;
              ctx.strokeStyle = BS_INK;
              ctx.stroke();
            }
          }

          // 当前相机视口白色框线
          if (cv) {
            const vx0 = toMx(cv.x - cv.halfW);
            const vx1 = toMx(cv.x + cv.halfW);
            const vy0 = toMy(cv.y + cv.halfH);
            const vy1 = toMy(cv.y - cv.halfH);
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
            ctx.lineWidth = 2.0;
            ctx.strokeRect(vx0, vy0, Math.max(10, vx1 - vx0), Math.max(8, vy1 - vy0));
          }
          ctx.restore();
        },
      );
    }

    // 6.5 左下表情按钮 + 4 格扇形弧盘（严格对齐 concept_combat_emote_iaa.jpg，双方回合随时可互呛！）
    if (!this.overviewOn) {
      const cdLeft = Math.max(0, (this.emoteCooldownEndMs - performance.now()) / 2500);
      const cdBucket = Math.round(cdLeft * 12);
      const emMainIcon = EMOTE_SPECS[this.lastEmoteList[0]]?.icon ?? 'em_laugh';
      this.qEmoteBtn.place(
        L,
        vp,
        282,
        868,
        92,
        92,
        0,
        1,
        `c1EmBtnV22b|${this.emoteWheelOpen}|${cdBucket}|${emMainIcon}|${assetVer}`,
        ctx => {
          drawArenaCircleBtn(
            ctx,
            46,
            46,
            38,
            this.emoteWheelOpen ? '#fff052' : '#ffcf24',
            this.emoteWheelOpen ? '#f59200' : '#d67200',
            {
              rimCol: '#fff8b0',
              glowCol: this.emoteWheelOpen ? '#ffe938' : undefined,
              borderW: 4.2,
            },
          );
          drawBrawlEmoteIcon(ctx, emMainIcon, 46, 46, 60);
          if (cdLeft > 0) {
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(46, 46);
            ctx.arc(46, 46, 37, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * cdLeft);
            ctx.closePath();
            ctx.fillStyle = 'rgba(8, 16, 40, 0.58)';
            ctx.fill();
            ctx.restore();
          }
        },
      );

      if (this.emoteWheelOpen) {
        const emKey = this.lastEmoteList.join(',');
        this.qEmoteFan.place(
          L,
          vp,
          26,
          608,
          380,
          270,
          0,
          1,
          `c1EmFanV22b|${emKey}|${assetVer}`,
          ctx => {
            // 贴合圆摇杆外沿的半透明深蓝扇形弧底板（环抱在摇杆正上方，与右下开关钮零遮挡）
            ctx.save();
            ctx.beginPath();
            ctx.arc(146, 286, 266, -Math.PI * 0.72, -Math.PI * 0.14);
            ctx.arc(146, 286, 174, -Math.PI * 0.14, -Math.PI * 0.72, true);
            ctx.closePath();
            ctx.fillStyle = 'rgba(14, 34, 76, 0.88)';
            ctx.fill();
            ctx.lineWidth = 4.2;
            ctx.strokeStyle = BS_INK;
            ctx.stroke();
            ctx.strokeStyle = 'rgba(92, 220, 255, 0.55)';
            ctx.lineWidth = 2.0;
            ctx.stroke();
            ctx.restore();

            const fanCenters: Array<[number, number]> = [
              [64, 102],
              [152, 62],
              [246, 78],
              [320, 146],
            ];
            for (let fi = 0; fi < 4; fi++) {
              const [fx, fy] = fanCenters[fi];
              const eid = this.lastEmoteList[fi];
              const spec = EMOTE_SPECS[eid];
              ctx.beginPath();
              ctx.arc(fx, fy, 40, 0, Math.PI * 2);
              ctx.fillStyle = 'rgba(22, 56, 122, 0.94)';
              ctx.fill();
              ctx.lineWidth = 3.6;
              ctx.strokeStyle = '#38dcff';
              ctx.stroke();
              if (spec) {
                drawBrawlEmoteIcon(ctx, spec.icon, fx, fy, 66);
              }
            }
          },
        );
      }

      // 顶部中央对手头像旁：一键静音对手表情按钮
      const muted = !!ctrl.emoteMuted;
      this.qMuteEmoteBtn.place(
        L,
        vp,
        1014,
        24,
        62,
        62,
        0.5,
        0,
        `c1MuteEm|${muted}|${assetVer}`,
        ctx => {
          drawArenaCircleBtn(
            ctx,
            31,
            31,
            24,
            muted ? '#6b2938' : '#244b85',
            muted ? '#3b121c' : '#10244a',
            { rimCol: muted ? '#ff8a96' : 'rgba(130, 198, 255, 0.45)', borderW: 3.4 },
          );
          drawBrawlIcon(ctx, muted ? 'sound_off' : 'sound_on', 31, 31, 32);
        },
      );

      // PVE 模式专属公平 IAA 战术胶囊（仅单人闯关可见，绝不在排位/吃鸡/联机 PVP 中显示！）
      if (ctrl.isPveMode && !!sim.stage && !sim.isRanked && !sim.scavengeMode) {
        const aimOn = !!ctrl.pveAimUnlocked;
        this.qPveAimBtn.place(
          L,
          vp,
          24,
          104,
          266,
          72,
          0,
          0,
          `c1PveAim|${aimOn}|${assetVer}`,
          ctx => {
            drawSkewPanel(ctx, 8, 8, 250, 56, {
              skew: -0.14,
              topCol: aimOn ? BS_GREEN_TOP : '#3be8ff',
              botCol: aimOn ? BS_GREEN_BOT : '#127be6',
              lipCol: aimOn ? BS_GREEN_LIP : '#084794',
              lipH: 6,
              borderW: 4.2,
              radius: 12,
              glowCol: aimOn ? undefined : '#ffe938',
            });
            drawBrawlEmoteIcon(ctx, 'ad_video', 46, 36, 44);
            drawBrawlText(ctx, aimOn ? '风偏瞄准仪 · 已开' : '风偏瞄准仪 (广告)', 156, 36, {
              size: 20,
              color: '#ffffff',
              strokeW: 5.5,
              maxWidth: 174,
            });
          },
        );

        if (!ctrl.pveDropUsed && humanTurn && sim.phase === 'turn') {
          this.qPveDropBtn.place(
            L,
            vp,
            24,
            180,
            244,
            64,
            0,
            0,
            `c1PveDrop|${assetVer}`,
            ctx => {
              drawSkewPanel(ctx, 8, 6, 228, 50, {
                skew: -0.14,
                topCol: BS_ORANGE_TOP,
                botCol: BS_ORANGE_BOT,
                lipCol: BS_ORANGE_LIP,
                lipH: 5,
                borderW: 3.8,
                radius: 10,
              });
              drawBrawlEmoteIcon(ctx, 'ad_video', 42, 31, 38);
              drawBrawlText(ctx, '紧急空投 (广告)', 142, 31, {
                size: 19,
                color: '#ffffff',
                strokeW: 5.2,
                maxWidth: 158,
              });
            },
          );
        }
      }
    }

    // 6.8 世界坐标投影：角色头顶卡通嘲讽漫画气泡（同步我方 / 联机对手 / AI 表情）
    for (let bi = 0; bi < this.activeBubbles.length && bi < 2; bi++) {
      const b = this.activeBubbles[bi];
      const w = sim.worms.find(x => x.id === b.wormId);
      if (!w || !w.alive) continue;
      const headP = worldToUi(V3(w.x, w.y + 1.55 * (w.bodyScale || 1), 0));
      if (headP.z >= 1) continue;
      const spec = EMOTE_SPECS[b.emoteId];
      if (!spec) continue;
      const age = b.maxLife - b.life;
      const pop = age < 0.18 ? 0.4 + 0.68 * Math.sin((age / 0.18) * Math.PI * 0.5) : 1;
      const fade = b.life < 0.35 ? Math.max(0.05, b.life / 0.35) : 1;
      const bw = Math.round(216 * u);
      const bh = Math.round(114 * u);
      const bx = Math.max(bw * 0.55, Math.min(vp.w - bw * 0.55, headP.x + 28 * u));
      const by = Math.max(120 * u, headP.y - 68 * u);
      this.qEmoteBubbles[bi].update(
        L,
        bx,
        by,
        bw,
        bh,
        `c1Bub|${b.emoteId}|${assetVer}`,
        (ctx, cw, ch) => {
          ctx.save();
          ctx.scale(cw / 216, ch / 114);
          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = BS_INK;
          ctx.lineWidth = 6;
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.roundRect(10, 8, 196, 82, 22);
          ctx.fill();
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(48, 86);
          ctx.lineTo(30, 108);
          ctx.lineTo(78, 86);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.fillRect(42, 80, 40, 10);
          drawBrawlEmoteIcon(ctx, spec.icon, 52, 49, 72);
          drawBrawlText(ctx, spec.bubbleText, 140, 49, {
            size: 25,
            color: '#ff9618',
            botColor: '#ff3e1c',
            strokeW: 4.4,
            shadowY: 1.8,
            maxWidth: 108,
          });
          ctx.restore();
        },
        { scale: pop, alpha: fade },
      );
    }

    // 7. 角色旁 C1 全息锁角量角器 + 弧形蓄力槽 + 「上次 XX%」力度记忆线
    let holoRendered = false;
    if (ctrl.sling?.active) {
      // 保留实验室弹弓走位模式的拉弓全息兼容
      const isCanceled = ctrl.sling.cancel;
      const cancelScale = this.cancelSp.step(isCanceled ? 1 : 0, dt);
      const pulse = 1 + Math.sin(time * 7.5) * 0.03;
      this.qCancelZone.place(
        L,
        vp,
        1024,
        78,
        284,
        112,
        1,
        0,
        `c1CancelZone|${isCanceled}`,
        ctx => {
          const pw = 252;
          const ph = 78;
          const px = 16;
          const py = 17;
          ctx.beginPath();
          ctx.roundRect(px, py, pw, ph, ph * 0.5);
          ctx.fillStyle = isCanceled ? '#ff5542' : BS_RED_TOP;
          ctx.fill();
          ctx.lineWidth = 4.2;
          ctx.strokeStyle = BS_INK;
          ctx.stroke();
          drawVectorCross(ctx, px + 44, py + ph * 0.5, 13, '#ffffff', 5.2);
          drawBrawlText(ctx, isCanceled ? '松手取消发射!' : '拖至此处取消', px + 150, py + ph * 0.52, {
            size: 21,
            color: isCanceled ? '#fff799' : '#ffffff',
            strokeW: 5.8,
          });
        },
        { scale: pulse * (1 + cancelScale * 0.09) },
      );

      const pullPx = Math.hypot(ctrl.sling.curX - ctrl.sling.startX, ctrl.sling.curY - ctrl.sling.startY);
      const nearStart = pullPx < this.innerCancelRadius() * 1.55;
      const ringBox = Math.round(136 * u);
      this.qStartRing.update(
        L,
        ctrl.sling.startX,
        ctrl.sling.startY,
        ringBox,
        ringBox,
        `c1StartRing|${isCanceled && !ctrl.sling.cancelByZone}|${nearStart}`,
        (ctx, cw, ch) => {
          ctx.save();
          ctx.scale(cw / 136, ch / 136);
          ctx.beginPath();
          ctx.arc(68, 68, 34, 0, Math.PI * 2);
          ctx.setLineDash([7, 5]);
          ctx.lineWidth = 3.0;
          ctx.strokeStyle = nearStart ? '#ff9e8a' : 'rgba(116, 228, 255, 0.72)';
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
        },
      );

      if (!isCanceled && aw) {
        holoRendered = this.drawCharacterHoloDial(
          aw,
          ctrl.sling.angleDeg,
          true,
          ctrl.sling.powerPct,
          0,
          false,
          true,
          u,
        );
      }
    } else if (
      !this.overviewOn &&
      !this.paused &&
      !this.crateOpen &&
      humanTurn &&
      sim.phase === 'turn' &&
      sim.moveStyle !== 'sling' &&
      aw &&
      aw.alive &&
      weaponUsesElevation(curW, jetpackOn)
    ) {
      const deg = Math.round((aw.aim * 180) / Math.PI);
      const isChargeWep = WEAPONS[curW].charge;
      const chargingNow = !!ctrl.chargeActive;
      const pct = Math.max(0, Math.min(100, Math.round(ctrl.chargePct ?? 0)));
      const lastPct = isChargeWep ? Math.max(0, Math.min(100, Math.round(ctrl.lastShotPct ?? 0))) : 0;
      holoRendered = this.drawCharacterHoloDial(
        aw,
        deg,
        chargingNow,
        pct,
        lastPct,
        !!ctrl.chargeCancel,
        isChargeWep,
        u,
      );
    }

    if (
      this.showTutorial &&
      sim.phase === 'turn' &&
      sim.activeTeam === 0 &&
      !this.paused &&
      !this.crateOpen &&
      !ctrl.chargeActive
    ) {
      const bob = Math.sin(time * 5.2) * 4;
      this.qCoachmark.place(
        L,
        vp,
        428,
        756,
        680,
        62,
        0.5,
        1,
        'c1CoachV18',
        ctx => {
          ctx.beginPath();
          ctx.roundRect(8, 7, 664, 48, 24);
          ctx.fillStyle = 'rgba(16, 48, 112, 0.86)';
          ctx.fill();
          ctx.lineWidth = 3.2;
          ctx.strokeStyle = '#ffe94a';
          ctx.stroke();
          drawBrawlText(ctx, '左摇杆走位 · 右滑杆调仰角 · 按住右下【蓄力开火】(滑出取消)', 340, 32, {
            size: 19,
            color: '#fff7b8',
            strokeW: 5.2,
            maxWidth: 636,
          });
        },
        { offsetY: bob },
      );
    }

    // 8. 世界角色头顶：C1 无重框轻量四格血条 + 离屏敌情红胶囊
    this.drawWormBrawlBars(sim, u, time, assetVer, holoRendered);

    // 9. 真实战术暂停弹窗
    if (this.paused) {
      this.drawPauseModal(u, assetVer);
    } else {
      this.quitConfirmArmed = false;
    }

    // 10~12. v3.0 机关免费启动钮、环境危机条与开局 3s 斜切 VS 横幅
    this.drawRankedOverlays(sim, dt, time, humanTurn, aw);
  }

  /** 绘制角色身旁的 C1 全息仰角量角器 + 弧形力度槽 + 「上次 XX%」记忆线 */
  private drawCharacterHoloDial(
    aw: Worm,
    deg: number,
    chargingNow: boolean,
    pct: number,
    lastPct: number,
    cancelHover: boolean,
    showPowerTrack: boolean,
    u: number,
  ): boolean {
    const centerUi = worldToUi(V3(aw.x, aw.y + 0.48 * (aw.bodyScale || 1), 0));
    if (centerUi.z >= 1) return false;

    const facing = aw.facing;
    const dw = 356;
    const dh = 324;
    const qPct = PERF.tier === 'ultra' ? pct : Math.round(pct / 2) * 2;
    this.qSlingTag.update(
      this.L,
      centerUi.x,
      centerUi.y,
      Math.round(dw * u),
      Math.round(dh * u),
      `c1HoloV18|${facing}|${deg}|${chargingNow}|${qPct}|${lastPct}|${cancelHover}|${showPowerTrack}`,
      (ctx, cw, ch) => {
        ctx.save();
        ctx.scale(cw / dw, ch / dh);
        const ox = dw * 0.5;
        const oy = dh * 0.5;
        const rDial = 88;
        const rPow = 104;

        const toCanvasAng = (elevRad: number) =>
          facing > 0 ? -elevRad : Math.PI + elevRad;

        const aMin = toCanvasAng(AIM_MIN_RAD);
        const aMax = toCanvasAng(AIM_MAX_RAD);
        const aZero = toCanvasAng(0);
        const aCur = toCanvasAng((deg * Math.PI) / 180);

        ctx.beginPath();
        ctx.arc(ox, oy, rDial, Math.min(aMin, aMax), Math.max(aMin, aMax));
        ctx.strokeStyle = 'rgba(72, 232, 255, 0.42)';
        ctx.lineWidth = 2.2;
        ctx.stroke();

        for (let d = -60; d <= 75; d += 15) {
          const ar = toCanvasAng((d * Math.PI) / 180);
          const r0 = d % 30 === 0 ? rDial - 10 : rDial - 5;
          ctx.beginPath();
          ctx.moveTo(ox + Math.cos(ar) * r0, oy + Math.sin(ar) * r0);
          ctx.lineTo(ox + Math.cos(ar) * rDial, oy + Math.sin(ar) * rDial);
          ctx.strokeStyle = d === 0 ? 'rgba(255,255,255,0.68)' : 'rgba(92, 238, 255, 0.44)';
          ctx.lineWidth = d === 0 ? 2.2 : 1.5;
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.moveTo(ox, oy);
        const anticlock = facing > 0 ? deg >= 0 : deg < 0;
        ctx.arc(ox, oy, rDial, aZero, aCur, anticlock);
        ctx.closePath();
        ctx.fillStyle = chargingNow ? 'rgba(255, 220, 72, 0.22)' : 'rgba(56, 224, 255, 0.16)';
        ctx.fill();

        ctx.save();
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(ox + Math.cos(aZero) * 18, oy + Math.sin(aZero) * 18);
        ctx.lineTo(ox + Math.cos(aZero) * rDial, oy + Math.sin(aZero) * rDial);
        ctx.strokeStyle = 'rgba(160, 244, 255, 0.58)';
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.restore();

        // 锁定仰角主指针
        ctx.beginPath();
        ctx.moveTo(ox + Math.cos(aCur) * 20, oy + Math.sin(aCur) * 20);
        ctx.lineTo(ox + Math.cos(aCur) * (rDial + 4), oy + Math.sin(aCur) * (rDial + 4));
        ctx.strokeStyle = BS_INK;
        ctx.lineWidth = 6.2;
        ctx.stroke();
        ctx.strokeStyle = chargingNow ? '#ffe94a' : '#5ef6ff';
        ctx.lineWidth = 3.2;
        ctx.stroke();

        // 弧形蓄力槽与「上一发力度记忆线」
        if (showPowerTrack && (chargingNow || lastPct > 0)) {
          const powSpan = 1.45;
          const pStart = toCanvasAng(-0.42);
          const pFull = toCanvasAng(-0.42 + powSpan);
          const pCCW = facing > 0;

          ctx.beginPath();
          ctx.arc(ox, oy, rPow, pStart, pFull, pCCW);
          ctx.strokeStyle = 'rgba(8, 20, 44, 0.62)';
          ctx.lineWidth = 10;
          ctx.lineCap = 'round';
          ctx.stroke();

          if (chargingNow && pct > 0) {
            const pEnd = toCanvasAng(-0.42 + powSpan * (pct / 100));
            ctx.beginPath();
            ctx.arc(ox, oy, rPow, pStart, pEnd, pCCW);
            ctx.strokeStyle = cancelHover ? '#ff5952' : pct >= 85 ? '#ff8f24' : '#ffe238';
            ctx.lineWidth = 7.5;
            ctx.lineCap = 'round';
            ctx.stroke();
          }

          if (lastPct > 0) {
            const mAng = toCanvasAng(-0.42 + powSpan * (lastPct / 100));
            ctx.beginPath();
            ctx.moveTo(ox + Math.cos(mAng) * (rPow - 8), oy + Math.sin(mAng) * (rPow - 8));
            ctx.lineTo(ox + Math.cos(mAng) * (rPow + 9), oy + Math.sin(mAng) * (rPow + 9));
            ctx.lineWidth = 5.4;
            ctx.strokeStyle = BS_INK;
            ctx.stroke();
            ctx.lineWidth = 2.8;
            ctx.strokeStyle = '#6ef7ff';
            ctx.stroke();

            if (!chargingNow) {
              const mx = ox + Math.cos(mAng) * (rPow + 34);
              const my = oy + Math.sin(mAng) * (rPow + 24);
              drawBrawlText(ctx, `上次${lastPct}%`, mx, my, {
                size: 16,
                color: '#9ef9ff',
                strokeW: 4.8,
              });
            }
          }
        }

        // 角度读数
        const midAng = toCanvasAng(((deg * 0.55) * Math.PI) / 180);
        const degX = ox + Math.cos(midAng) * 58;
        const degY = oy + Math.sin(midAng) * 58;
        drawBrawlText(ctx, `${deg}°`, degX, degY, {
          size: 20,
          color: '#ffffff',
          strokeW: 5.2,
        });

        if (chargingNow) {
          const powLabelAng = toCanvasAng(0.24);
          const powX = ox + Math.cos(powLabelAng) * (rPow + 36);
          const powY = oy + Math.sin(powLabelAng) * (rPow + 26);
          drawBrawlText(ctx, cancelHover ? '取消' : `${pct}%`, powX, powY, {
            size: 23,
            color: cancelHover ? '#ff968f' : '#ffe94a',
            strokeW: 5.8,
          });
        }

        ctx.restore();
      },
    );
    return true;
  }

  private drawTeamHeadToken(
    ctx: CanvasRenderingContext2D,
    w: Worm,
    cx: number,
    cy: number,
    r: number,
    isAlly: boolean,
    isAct: boolean,
  ): void {
    const alive = w.alive;
    drawArenaCircleBtn(
      ctx,
      cx,
      cy,
      r,
      !alive ? '#3a4358' : isAlly ? '#45ed58' : '#ff564e',
      !alive ? '#1e2433' : isAlly ? '#149929' : '#bf151f',
      {
        rimCol: !alive
          ? 'rgba(160,175,200,0.28)'
          : isAct
            ? '#fff799'
            : isAlly
              ? '#b8ffc2'
              : '#ffc0bd',
        glowCol: isAct ? '#ffe938' : undefined,
        borderW: 3.4,
      },
    );

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r - 3.6, 0, Math.PI * 2);
    ctx.clip();

    ctx.fillStyle = !alive ? '#252c3d' : isAlly ? '#134e2a' : '#591622';
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

    if (!alive) ctx.globalAlpha = 0.45;
    if (w.bird === 'duck') {
      const hid: HeroId = w.heroId ?? DUCK_PORTRAIT_FALLBACK[w.slot % DUCK_PORTRAIT_FALLBACK.length];
      drawHeroPortrait(ctx, hid, cx, cy + 2, r * 1.95);
    } else if (w.heroId) {
      drawHeroPortrait(ctx, w.heroId, cx, cy + 2, r * 1.95);
    } else if (w.isBoss) {
      drawHeroPortrait(ctx, 'lion_king', cx, cy + 2, r * 1.95);
    } else {
      drawBrawlIcon(ctx, 'crest_goose', cx, cy + 1, r * 1.78);
    }
    ctx.restore();

    if (w.isBoss && alive) {
      drawBrawlIcon(ctx, 'crown', cx, cy - r + 2, 22);
    }

    if (!alive) {
      ctx.beginPath();
      ctx.arc(cx + r * 0.56, cy + r * 0.56, 9.5, 0, Math.PI * 2);
      ctx.fillStyle = '#d91824';
      ctx.fill();
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = BS_INK;
      ctx.stroke();
      drawVectorCross(ctx, cx + r * 0.56, cy + r * 0.56, 4.4, '#ffffff', 2.4);
    }
  }

  private drawPauseModal(_u: number, assetVer: number): void {
    const L = this.L;
    const baseVp = makeUiViewport(this.vp.w, this.vp.h);
    const musicOn = this.actions.isMusicOn ? this.actions.isMusicOn() : true;
    const sfxOn = this.actions.isSfxOn ? this.actions.isSfxOn() : true;

    this.qPauseScrim.update(
      L,
      this.vp.w * 0.5,
      this.vp.h * 0.5,
      32,
      32,
      'pauseScrimFull',
      (ctx, cw, ch) => {
        ctx.fillStyle = 'rgba(5, 10, 26, 0.74)';
        ctx.fillRect(0, 0, cw, ch);
      },
      { scale: Math.ceil(Math.max(this.vp.w, this.vp.h) / 30) + 2 },
    );

    const isOnline = !!this.lastOnlineInfo;
    const qTier = PERF.tier;
    const qLabel = getQualityLabel(qTier);
    const qTopCol = qTier === 'smooth' ? BS_SKY_TOP : qTier === 'balanced' ? '#24c48a' : BS_ORANGE_TOP;
    const qBotCol = qTier === 'smooth' ? BS_SKY_BOT : qTier === 'balanced' ? '#13825c' : BS_ORANGE_BOT;
    const qLipCol = qTier === 'smooth' ? BS_SKY_LIP : qTier === 'balanced' ? '#0b4d36' : BS_ORANGE_LIP;
    this.qPauseModal.place(
      L,
      baseVp,
      418,
      238,
      700,
      548,
      0.5,
      0.5,
      `pauseModv8|${assetVer}|${musicOn}|${sfxOn}|${qTier}|${this.quitConfirmArmed}|${isOnline}`,
      ctx => {
        drawSkewPanel(ctx, 18, 36, 664, 488, {
          skew: -0.05,
          topCol: BS_NAVY_TOP,
          botCol: BS_NAVY_BOT,
          lipCol: BS_NAVY_LIP,
          lipH: 12,
          borderW: 5.5,
          radius: 16,
          bevel: 10,
        });

        drawSkewPanel(ctx, 150, 8, 400, 74, {
          skew: -0.16,
          topCol: BS_BLUE_TOP,
          botCol: BS_BLUE_BOT,
          lipCol: BS_BLUE_LIP,
          lipH: 8,
          borderW: 5.0,
          bevel: 7,
        });
        drawBrawlText(ctx, isOnline ? '联机设置' : '战术暂停', 350, 45, {
          size: 40,
          color: '#ffe94a',
          botColor: '#ffffff',
          strokeW: 10,
        });

        drawSkewPanel(ctx, 64, 114, 572, 78, {
          skew: -0.14,
          topCol: BS_GREEN_TOP,
          botCol: BS_GREEN_BOT,
          lipCol: BS_GREEN_LIP,
          lipH: 9,
          borderW: 4.8,
          bevel: 8,
        });
        drawBrawlText(ctx, '继续战斗', 350, 153, {
          size: 34,
          color: '#ffffff',
          strokeW: 8.5,
        });

        drawSkewPanel(ctx, 64, 214, 276, 74, {
          skew: -0.14,
          topCol: musicOn ? BS_PURPLE_TOP : '#495673',
          botCol: musicOn ? BS_PURPLE_BOT : '#2c354a',
          lipCol: '#171d2b',
          lipH: 7,
          borderW: 4.5,
          bevel: 6,
        });
        ctx.save();
        ctx.translate(108, 251);
        ctx.fillStyle = musicOn ? '#ffe94a' : '#a8b5cc';
        ctx.strokeStyle = '#080c18';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(-8, 8, 7, 0, Math.PI * 2);
        ctx.arc(10, 5, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-2, 8);
        ctx.lineTo(-2, -14);
        ctx.lineTo(16, -17);
        ctx.lineTo(16, 5);
        ctx.lineWidth = 5;
        ctx.strokeStyle = musicOn ? '#ffe94a' : '#a8b5cc';
        ctx.stroke();
        ctx.restore();
        drawBrawlText(ctx, `音乐: ${musicOn ? '开' : '关'}`, 222, 251, {
          size: 26,
          color: '#ffffff',
          strokeW: 6.5,
        });

        drawSkewPanel(ctx, 360, 214, 276, 74, {
          skew: -0.14,
          topCol: sfxOn ? BS_PURPLE_TOP : '#495673',
          botCol: sfxOn ? BS_PURPLE_BOT : '#2c354a',
          lipCol: '#171d2b',
          lipH: 7,
          borderW: 4.5,
          bevel: 6,
        });
        drawBrawlIcon(ctx, sfxOn ? 'sound_on' : 'sound_off', 410, 251, 46);
        drawBrawlText(ctx, `音效: ${sfxOn ? '开' : '关'}`, 518, 251, {
          size: 26,
          color: '#ffffff',
          strokeW: 6.5,
        });

        // 手机/PC 一键切画质（极速 / 高清 / 极致）
        drawSkewPanel(ctx, 64, 310, 572, 74, {
          skew: -0.14,
          topCol: qTopCol,
          botCol: qBotCol,
          lipCol: qLipCol,
          lipH: 7,
          borderW: 4.5,
          bevel: 6,
        });
        drawBrawlText(ctx, `画质: ${qLabel}  ·  点此切换`, 350, 347, {
          size: 27,
          color: '#ffffff',
          strokeW: 7,
        });

        drawSkewPanel(ctx, 64, 406, 276, 82, {
          skew: -0.14,
          topCol: BS_SKY_TOP,
          botCol: BS_SKY_BOT,
          lipCol: BS_SKY_LIP,
          lipH: 8,
          borderW: 4.6,
          bevel: 7,
        });
        drawBrawlText(ctx, isOnline ? '返回战局' : '重开本关', 202, 447, {
          size: 29,
          color: '#ffffff',
          strokeW: 7.5,
        });

        drawSkewPanel(ctx, 360, 406, 276, 82, {
          skew: -0.14,
          topCol: this.quitConfirmArmed ? '#ff881c' : BS_RED_TOP,
          botCol: this.quitConfirmArmed ? '#d43608' : BS_RED_BOT,
          lipCol: BS_RED_LIP,
          lipH: 8,
          borderW: 4.6,
          bevel: 7,
          glowCol: this.quitConfirmArmed ? '#ffe938' : undefined,
        });
        const quitLabel = this.quitConfirmArmed
          ? isOnline
            ? '再点确认认输!'
            : '再点确认退局!'
          : isOnline
            ? '认输退房'
            : '退回大厅';
        drawBrawlText(ctx, quitLabel, 498, 447, {
          size: this.quitConfirmArmed ? 25 : 29,
          color: this.quitConfirmArmed ? '#fff480' : '#ffffff',
          strokeW: 7.5,
        });
      },
    );
  }

  private drawRankedOverlays(
    sim: Sim,
    dt: number,
    time: number,
    humanTurn: boolean,
    aw: Worm | null | undefined,
  ): void {
    const L = this.L;
    const vp = this.vp;
    // 10. v3.0 靠近奇观机关时弹出醒目免费【启动机关】浮动按钮
    const nearGadget =
      !this.paused && !this.overviewOn && !this.crateOpen && humanTurn && sim.phase === 'turn' && aw
        ? sim.findNearbyReadyGadget(aw)
        : null;
    if (nearGadget) {
      const gSpec = GADGET_SPECS[nearGadget.kind];
      const gPulse = 1 + Math.sin(time * 7.5) * 0.04;
      this.qGadgetBtn.place(
        L,
        vp,
        528,
        792,
        480,
        84,
        0.5,
        1,
        `c1GadgetBtn|${nearGadget.id}|${nearGadget.kind}|${nearGadget.usesLeft}`,
        ctx => {
          drawSkewPanel(ctx, 10, 8, 460, 68, {
            skew: -0.14,
            topCol: gSpec.colorHex,
            botCol: '#132852',
            lipCol: '#09142b',
            lipH: 7,
            borderW: 4.5,
            glowCol: gSpec.colorHex,
            glowW: 8,
          });
          drawBrawlText(ctx, `启动机关 · ${gSpec.shortLabel} [T]`, 240, 36, {
            size: 24,
            color: '#ffffff',
            strokeW: 6.8,
          });
          drawBrawlText(ctx, '免费触发 · 不占开火权', 240, 60, {
            size: 13.5,
            color: '#fff4a8',
            strokeW: 3.8,
          });
        },
        { scale: gPulse },
      );
    } else {
      this.qGadgetBtn.hide();
    }

    // 11. 顶栏下方紧凑环境危机胶囊（海面冰封 / 高空毒雾 / 狂风失重 / 2轮沉岛提示）
    let hazText = '';
    let hazCol = '#68eeff';
    if (sim.iceRoundsLeft > 0) {
      hazText = `海面冰封中 · 剩 ${sim.iceRoundsLeft} 轮解冻`;
      hazCol = '#68eeff';
    } else if (sim.ceilingHazardY <= sim.terrain.worldH + 0.4) {
      hazText = `高空毒雾压顶 · 高度 ${Math.round(sim.ceilingHazardY)}m（洞顶/钢梁可挡）`;
      hazCol = '#7ef558';
    } else if (sim.stormRoundsLeft > 0) {
      hazText = `狂风失重场 · 剩 ${sim.stormRoundsLeft} 轮`;
      hazCol = '#cc7eff';
    } else if (sim.scavengeMode && sim.round === 1) {
      hazText = '第2轮海岛下沉 · 第3轮高空毒雾 · 低位藏神装机关';
      hazCol = '#ffd83d';
    }
    if (hazText && !this.paused && !(this.vsIntroData && this.vsIntroRemain > 0)) {
      const hazY = sim.mutators.size > 0 ? 186 : 152;
      this.qHazardPill.place(
        L,
        vp,
        468,
        hazY,
        600,
        36,
        0.5,
        0,
        `c1HazPill|${hazText}`,
        ctx => {
          ctx.beginPath();
          ctx.roundRect(8, 3, 584, 30, 15);
          ctx.fillStyle = 'rgba(7, 18, 42, 0.78)';
          ctx.fill();
          ctx.lineWidth = 2.4;
          ctx.strokeStyle = hazCol;
          ctx.stroke();
          drawBrawlText(ctx, hazText, 300, 18.5, {
            size: 16,
            color: hazCol,
            strokeW: 4.5,
            maxWidth: 556,
          });
        },
      );
    } else {
      this.qHazardPill.hide();
    }

    // 12. 开局 3 秒 Supercell 斜切 VS 对决名片横幅（不阻塞操作，丝滑淡出）
    if (this.vsIntroData && this.vsIntroRemain > 0) {
      this.vsIntroRemain = Math.max(0, this.vsIntroRemain - dt);
      const vData = this.vsIntroData;
      const alpha = this.vsIntroRemain < 0.45 ? this.vsIntroRemain / 0.45 : 1;
      const baseVp = makeUiViewport(vp.w, vp.h);
      const lRank = getRankInfo(vData.leftRp);
      const rRank = getRankInfo(vData.rightRp);
      const gNames = vData.gadgets.map(k => GADGET_SPECS[k].shortLabel).join(' · ');
      this.qVsBanner.place(
        L,
        baseVp,
        148,
        248,
        1240,
        360,
        0.5,
        0.5,
        `c1VsV32|${vData.modeTitle}|${vData.leftNick}|${vData.rightNick}|${vData.leftRp}|${vData.rightRp}|${vData.mapName}`,
        ctx => {
          drawSkewPanel(ctx, 20, 44, 530, 224, {
            skew: -0.14,
            topCol: '#1f78e8',
            botCol: '#0d3478',
            lipCol: '#061a42',
            lipH: 10,
            borderW: 5.5,
            glowCol: '#5ce4ff',
            glowW: 10,
          });
          drawHeroPortrait(ctx, vData.leftCaptain, 126, 152, 168);
          drawBrawlText(ctx, vData.leftNick, 358, 108, { size: 30, color: '#ffffff', strokeW: 8, maxWidth: 290 });
          drawBrawlText(ctx, lRank.fullLabel, 358, 156, { size: 22, color: lRank.tier.accentHex, strokeW: 6 });
          drawBrawlText(
            ctx,
            vData.leftStreak >= 2 ? `${vData.leftStreak} 连胜火力全开` : `${vData.leftRp} 排位分`,
            358,
            198,
            { size: 18, color: vData.leftStreak >= 2 ? '#ffe94a' : '#b8e0ff', strokeW: 4.8 },
          );

          drawSkewPanel(ctx, 690, 44, 530, 224, {
            skew: -0.14,
            topCol: '#e03b4b',
            botCol: '#7a1222',
            lipCol: '#420710',
            lipH: 10,
            borderW: 5.5,
            glowCol: '#ff7080',
            glowW: 10,
          });
          drawHeroPortrait(ctx, vData.rightCaptain, 1114, 152, 168);
          drawBrawlText(ctx, vData.rightNick, 882, 108, { size: 30, color: '#ffffff', strokeW: 8, maxWidth: 290 });
          drawBrawlText(ctx, rRank.fullLabel, 882, 156, { size: 22, color: rRank.tier.accentHex, strokeW: 6 });
          drawBrawlText(
            ctx,
            vData.rightStreak >= 2 ? `${vData.rightStreak} 连胜强敌` : `${vData.rightRp} 排位分`,
            882,
            198,
            { size: 18, color: vData.rightStreak >= 2 ? '#ffe94a' : '#ffd0d6', strokeW: 4.8 },
          );

          drawBrawlText(ctx, 'VS', 620, 154, {
            size: 74,
            color: '#ffe938',
            botColor: '#ff7a18',
            strokeW: 15,
          });

          drawSkewPanel(ctx, 280, 282, 680, 56, {
            skew: -0.12,
            topCol: '#1b2b52',
            botCol: '#0d1630',
            lipCol: '#050a18',
            lipH: 5,
            borderW: 3.6,
          });
          drawBrawlText(
            ctx,
            `${vData.modeTitle} · ${vData.mapName}${gNames ? ` · 机关：${gNames}` : ''}`,
            620,
            310,
            { size: 20, color: '#ffe97a', strokeW: 5.4, maxWidth: 640 },
          );
        },
        { alpha, scale: 0.96 + 0.04 * alpha },
      );
      if (this.vsIntroRemain <= 0) {
        this.vsIntroData = null;
        this.qVsBanner.hide();
      }
    } else {
      this.qVsBanner.hide();
    }
  }

  private drawWormBrawlBars(
    sim: Sim,
    u: number,
    time: number,
    assetVer: number,
    aimingHoloActive = false,
  ): void {
    const L = this.L;
    const placed: Array<{ x: number; y: number }> = [];
    const placedOff: Array<{ onRight: boolean; y: number }> = [];
    const isSmash = sim.isRoastMode();
    const actW = sim.activeWorm;
    const myTeam = this.lastMyTeam;

    for (let i = 0; i < MAX_WORMS_UI; i++) {
      const w: Worm | undefined = sim.worms[i];
      if (!w || !w.alive) continue;

      const isAlly = w.team === myTeam;
      const isAct = w.id === sim.activeId && sim.phase !== 'over';
      const bSc = w.bodyScale || 1;
      const footP = worldToUi(V3(w.x, w.y, 0));
      const headTopP = worldToUi(V3(w.x, w.y + (w.bird === 'goose' ? 1.52 : 1.18) * bSc, 0));
      const pxPerMeter = Math.max(
        16,
        Math.abs(footP.y - headTopP.y) / Math.max(1, (w.bird === 'goose' ? 1.52 : 1.18) * bSc),
      );
      const barScale = this.overviewOn
        ? 0.76
        : u < 0.55
          ? Math.max(0.86, Math.min(1.06, pxPerMeter / 44))
          : Math.max(0.80, Math.min(1.0, pxPerMeter / 48));

      const dw = 176;
      const dh = 54;
      const baseW = Math.round(dw * u);
      const baseH = Math.round(dh * u);
      const wBox = Math.round(baseW * barScale);
      const hBox = Math.round(baseH * barScale);

      const occludedByTray =
        !this.overviewOn &&
        headTopP.x > this.vp.w * 0.56 &&
        footP.y > this.vp.h - 210 * u;
      const offScreen =
        headTopP.z >= 1 ||
        headTopP.x < 16 * u ||
        headTopP.x > this.vp.w - 16 * u ||
        headTopP.y < 16 * u ||
        headTopP.y > this.vp.h - 16 * u ||
        occludedByTray;

      if (offScreen) {
        if (isAct && !this.overviewOn) {
          const onRight = headTopP.x > this.vp.w * 0.5;
          const edgeX = onRight
            ? this.vp.w - this.vp.safeR - 232 * u
            : this.vp.safeL + 104 * u;
          const edgeY = Math.max(170 * u, Math.min(this.vp.h - 280 * u, headTopP.y));
          this.qActiveRecall.update(
            L,
            edgeX,
            edgeY,
            Math.round(184 * u),
            Math.round(56 * u),
            `c1ActRecall_${w.id}|${assetVer}|${onRight}`,
            (ctx, cw, ch) => {
              ctx.save();
              ctx.scale(cw / 184, ch / 56);
              ctx.beginPath();
              ctx.roundRect(6, 7, 172, 42, 21);
              const rg = ctx.createLinearGradient(0, 7, 0, 49);
              rg.addColorStop(0, BS_YELLOW_TOP);
              rg.addColorStop(1, BS_ORANGE_BOT);
              ctx.fillStyle = rg;
              ctx.fill();
              ctx.lineWidth = 3.8;
              ctx.strokeStyle = BS_INK;
              ctx.stroke();

              drawBrawlText(ctx, '回焦主角', onRight ? 78 : 106, 29, {
                size: 20,
                color: '#ffffff',
                strokeW: 5.2,
              });
              drawVectorChevron(ctx, onRight ? 148 : 36, 28, 16, onRight ? 'right' : 'left', '#fff9c4');
              ctx.restore();
            },
          );
        } else if (!isAlly) {
          const distM = actW ? Math.max(1, Math.round(Math.hypot(w.x - actW.x, w.y - actW.y))) : 15;
          const onRight = !actW || w.x >= actW.x;
          // 右侧完整退让至独立垂直仰角滑杆左侧，底部退让至【滑出取消】胶囊上方，确保全分辨率零重叠
          const edgeX = onRight
            ? this.vp.w - this.vp.safeR - 224 * u
            : this.vp.safeL + 86 * u;
          const maxEdgeY = onRight ? this.vp.h - 326 * u : this.vp.h - 252 * u;
          let edgeY = Math.max(162 * u, Math.min(maxEdgeY, headTopP.y));
          for (const prev of placedOff) {
            if (prev.onRight === onRight && Math.abs(edgeY - prev.y) < 58 * u) {
              edgeY = Math.max(158 * u, prev.y - 60 * u);
            }
          }
          placedOff.push({ onRight, y: edgeY });
          this.qWormBars[i].update(
            L,
            edgeX,
            edgeY,
            Math.round(156 * u),
            Math.round(52 * u),
            `c1OffFoe_${w.id}|${assetVer}|${distM}|${onRight}|${w.bird}`,
            (ctx, cw, ch) => {
              ctx.save();
              ctx.scale(cw / 156, ch / 52);
              ctx.beginPath();
              ctx.roundRect(6, 7, 144, 38, 19);
              const fg = ctx.createLinearGradient(0, 7, 0, 45);
              fg.addColorStop(0, BS_RED_TOP);
              fg.addColorStop(1, BS_RED_BOT);
              ctx.fillStyle = fg;
              ctx.fill();
              ctx.lineWidth = 3.4;
              ctx.strokeStyle = BS_INK;
              ctx.stroke();

              drawBrawlIcon(
                ctx,
                w.isBoss ? 'crown' : w.bird === 'duck' ? 'crest_duck' : 'crest_goose',
                onRight ? 30 : 126,
                26,
                36,
              );
              drawBrawlText(ctx, `${distM}m`, onRight ? 82 : 74, 27, {
                size: 20,
                color: '#ffe94a',
                strokeW: 5,
              });
              drawVectorChevron(ctx, onRight ? 130 : 26, 26, 15, onRight ? 'right' : 'left', '#ffffff');
              ctx.restore();
            },
          );
        }
        continue;
      }

      const px = Math.max(wBox * 0.52, Math.min(this.vp.w - wBox * 0.52, headTopP.x));
      const maxPy = !this.overviewOn && px > this.vp.w * 0.56 ? this.vp.h - 224 * u : this.vp.h - 140 * u;
      const holoLift = isAct && aimingHoloActive ? 60 * u : 0;
      let py = Math.max(122 * u, Math.min(maxPy, headTopP.y - hBox * 0.48 - 4 * u - holoLift));

      for (const prev of placed) {
        if (Math.abs(px - prev.x) < wBox * 0.78 && Math.abs(py - prev.y) < hBox * 0.82) {
          py = prev.y - hBox * 0.86;
        }
      }
      placed.push({ x: px, y: py });

      const hpInt = isSmash ? Math.round(w.smashPct) : Math.max(0, Math.ceil(w.hp));
      const hpRatio = isSmash
        ? Math.min(1, w.smashPct / 200)
        : Math.max(0, Math.min(1, w.hp / Math.max(1, w.maxHp)));
      const arrowBob = isAct ? Math.round(Math.sin(time * 7.5) * 3.5) : 0;

      this.qWormBars[i].update(
        L,
        px,
        py,
        baseW,
        baseH,
        `c1Wb|${assetVer}|${w.id}|${isAlly}|${w.isBoss}|${isAct}|${isSmash}|${hpInt}`,
        (ctx, cw, ch) => {
          ctx.save();
          ctx.scale(cw / dw, ch / dh);

          if (isAct) {
            ctx.beginPath();
            ctx.moveTo(dw * 0.5 - 9, 4);
            ctx.lineTo(dw * 0.5 + 9, 4);
            ctx.lineTo(dw * 0.5, 16);
            ctx.closePath();
            ctx.fillStyle = '#ffe938';
            ctx.fill();
            ctx.lineWidth = 3.4;
            ctx.strokeStyle = BS_INK;
            ctx.stroke();
          }

          const barX = w.isBoss ? 34 : 18;
          const barW = w.isBoss ? 92 : 104;
          const barY = 23;
          const barH = 16;

          if (w.isBoss) {
            drawBrawlIcon(ctx, 'crown', 19, barY + barH * 0.5 - 1, 28);
          }

          if (isAct) {
            ctx.beginPath();
            ctx.roundRect(barX - 2.5, barY - 2.5, barW + 5, barH + 5, 8);
            ctx.strokeStyle = '#ffe938';
            ctx.lineWidth = 2.6;
            ctx.stroke();
          }

          const fTop = isSmash ? '#ff9d2e' : isAlly ? '#62fa57' : '#ff594d';
          const fBot = isSmash ? '#d9480f' : isAlly ? '#18bf2c' : '#c9161e';
          drawBrawlProgressBar(ctx, barX, barY, barW, barH, hpRatio, fTop, fBot, -0.10);

          ctx.strokeStyle = 'rgba(8, 12, 24, 0.52)';
          ctx.lineWidth = 1.8;
          for (let seg = 1; seg < 4; seg++) {
            const lx = barX + barW * (seg / 4);
            ctx.beginPath();
            ctx.moveTo(lx + 1, barY + 2);
            ctx.lineTo(lx - 1, barY + barH - 2);
            ctx.stroke();
          }

          drawBrawlText(
            ctx,
            isSmash ? `${hpInt}%` : `${hpInt}`,
            barX + barW + 25,
            barY + barH * 0.52,
            {
              size: 18,
              color: '#ffffff',
              strokeW: 5.0,
            },
          );
          ctx.restore();
        },
        { scale: barScale, offsetY: arrowBob * u },
      );
    }
  }

  dispose(): void {
    for (const q of this.allQuads()) q.dispose();
  }
}
