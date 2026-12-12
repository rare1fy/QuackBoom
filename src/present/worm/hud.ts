// 《嘎嘎乱炸》战斗 HUD。坐标沿用 1672 × 941 横屏设计稿，边角控件各自锚定安全区。
import type { HeroId } from '../../core/worm/campaign';
import { DEFAULT_EQUIPPED_EMOTES, EMOTE_SPECS, type EmoteId } from '../../core/worm/cosmetics';
import {
  CARD_COSTS, FUSE_WEAPONS, GIRDER_ANGLES_DEG, JETPACK_DROP_WEAPONS, WEAPON_ROWS,
  WEAPONS, type WeaponId,
} from '../../core/worm/data';
import { MUTATOR_TEXT } from '../../core/worm/names';
import { GADGET_SPECS, type IslandGadgetKind } from '../../core/worm/ranked';
import type { Sim, Worm } from '../../core/worm/sim';
import { V3 } from '../engine/world';
import { worldToUi, type UiLayer } from '../ui3d/layer';
import { Spring } from '../ui3d/vox';
import { resolveDuckovCharId } from './wormBody';
import { box, circle as disc, INK, CREAM as MILK, SUN as GOLD, CORAL } from './islandUi';
import {
  BrawlQuad, drawBattlePortrait, drawBrawlEmoteIcon, drawWeaponIcon,
  makeUiViewport, mapDesignRect, type UiViewport,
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
  onWorldTap?: (x: number, y: number) => void;
  onJump?: () => void;
  onBackflip?: () => void;
  onToggleLeap?: () => void;
  onPickCard?: (slotIdx: number) => void;
  onEndTurn?: () => void;
  onSetAim?: (aimRad: number, facing?: 1 | -1) => void;
  onStepAimDeg?: (deltaDeg: number) => void;
  onChargeCancelHover?: (hoveringCancel: boolean) => void;
  onSendEmote?: (emoteId: EmoteId) => void;
  onToggleMuteEmote?: () => void;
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

type BattleInput = {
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
  equippedEmotes?: [EmoteId, EmoteId, EmoteId, EmoteId];
  emoteMuted?: boolean;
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
};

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

type Ctx = CanvasRenderingContext2D;
type Rect = [number, number, number, number];
const W = 1672;
const H = 941;
const TAU = Math.PI * 2;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

function makeCombatViewport(w: number, h: number): UiViewport {
  const base = makeUiViewport(w, h);
  const width = base.w - base.safeL - base.safeR;
  const height = base.h - base.safeT;
  const u = Math.min(width / W, height / H);
  return { ...base, u, extraW: width - W * u, extraH: height - H * u };
}

function capsule(g: Ctx, x: number, y: number, w: number, h: number, r: number, fill: string, edge = '', width = 0) {
  box(g, x, y, w, h, r);
  g.fillStyle = fill;
  g.fill();
  if (edge) {
    g.strokeStyle = edge;
    g.lineWidth = width;
    g.stroke();
  }
}

function label(g: Ctx, text: string, x: number, y: number, size: number, color = INK, maxW = Infinity, weight = 0.043) {
  g.save();
  g.font = 'bold ' + size + 'px "PingFang SC", "Microsoft YaHei", UBSans, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.translate(x, y);
  g.scale(Math.min(1, maxW / Math.max(g.measureText(text).width, 1)), 1);
  g.fillStyle = g.strokeStyle = color;
  g.lineWidth = size * Math.min(weight, .016);
  if (weight > 0) g.strokeText(text, 0, 0);
  g.fillText(text, 0, 0);
  g.restore();
}

function keycap(g: Ctx, x: number, y: number, r: number, color = MILK, lip = 10, edge = 3) {
  g.save();
  disc(g, x, y + lip, r + edge, INK);
  if (edge) disc(g, x, y, r + edge, INK);
  disc(g, x, y, r, color === GOLD ? '#F39D16' : color === MILK ? '#F2E5CB' : color);
  const light = g.createLinearGradient(x - r * 0.8, y - r, x + r, y + r);
  light.addColorStop(0, color === MILK ? '#FFFBF0' : color);
  light.addColorStop(1, color === GOLD ? '#FFC334' : color === MILK ? '#F9F0DC' : color);
  g.beginPath();
  g.arc(x, y - lip * 0.35, r - lip * 0.35, 0, TAU);
  g.fillStyle = light;
  g.fill();
  if (r > 48) {
    g.lineCap = 'round';
    g.strokeStyle = color === GOLD ? '#FFF3CC' : '#FFFFFF';
    g.lineWidth = Math.max(6, r * 0.115);
    g.beginPath();
    g.arc(x, y, r * 0.81, 3.73, 4.50);
    g.stroke();
  }
  g.restore();
}

function button(g: Ctx, box: Rect, text: string, color = MILK, size = 31) {
  const [x, y, w, h] = box;
  capsule(g, x, y + 6, w, h, h * 0.5, INK);
  capsule(g, x, y, w, h, h * 0.5, color, INK, 3);
  label(g, text, x + w / 2, y + h / 2, size, INK, w - 32);
}

function triangle(g: Ctx, x: number, y: number, r: number, angle: number, fill: string, outline: string, edge: number) {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  g.beginPath();
  g.moveTo(-r * 0.83, -r);
  g.lineTo(r * 0.65, 0);
  g.lineTo(-r * 0.83, r);
  g.closePath();
  g.lineJoin = 'round';
  g.lineWidth = edge;
  g.strokeStyle = outline;
  g.stroke();
  g.fillStyle = fill;
  g.fill();
  g.restore();
}

function drawBag(g: Ctx) {
  g.save();
  g.lineWidth = 5;
  g.strokeStyle = INK;
  g.lineCap = g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(-11, -22);
  g.quadraticCurveTo(-11, -34, 0, -34);
  g.quadraticCurveTo(11, -34, 11, -22);
  g.stroke();
  capsule(g, -30, 1, 60, 28, 7, MILK, INK, 5);
  capsule(g, -24, -19, 48, 48, 8, MILK, INK, 5);
  g.beginPath();
  g.moveTo(-18, 3);
  g.quadraticCurveTo(-27, 3, -26, -5);
  g.lineTo(-23, -16);
  g.quadraticCurveTo(-22, -22, -15, -22);
  g.lineTo(15, -22);
  g.quadraticCurveTo(22, -22, 23, -16);
  g.lineTo(26, -5);
  g.quadraticCurveTo(27, 3, 18, 3);
  g.closePath();
  g.fillStyle = MILK;
  g.fill();
  g.stroke();
  disc(g, 0, 3, 8, INK);
  disc(g, 0, 3, 3.4, GOLD);
  g.restore();
}

function drawJump(g: Ctx, flip: boolean) {
  g.save();
  if (flip) g.scale(-1, 1);
  g.lineCap = g.lineJoin = 'round';
  g.lineWidth = 14;
  g.strokeStyle = INK;
  g.beginPath();
  g.moveTo(-31, 27);
  g.quadraticCurveTo(-17, -20, 35, -23);
  g.moveTo(22, -34);
  g.lineTo(38, -24);
  g.lineTo(27, -8);
  g.stroke();
  g.restore();
}

function drawStick(g: Ctx, x: number, y: number, fourWay: boolean) {
  g.save();
  g.translate(128, 128);
  disc(g, 0, 0, 120, 'rgba(4,50,63,.57)');
  g.strokeStyle = 'rgba(255,255,255,.58)';
  g.lineWidth = 3;
  g.stroke();
  g.beginPath();
  g.arc(0, 0, 104, 3.9, 4.47);
  g.lineWidth = 10;
  g.lineCap = 'round';
  g.strokeStyle = 'rgba(255,255,255,.5)';
  g.stroke();
  for (let i = 0; i < (fourWay ? 4 : 2); i++) {
    const angle = [0, Math.PI, Math.PI / 2, -Math.PI / 2][i];
    const dx = 89 * Math.cos(angle);
    const dy = 89 * Math.sin(angle);
    triangle(g, dx, dy + 5, 14, angle, INK, INK, 6);
    triangle(g, dx, dy, 14, angle, MILK, MILK, 5);
  }
  const d = Math.max(1, Math.hypot(x, y));
  keycap(g, 66 * x / d, -66 * y / d, 48, MILK, 10, 3);
  g.restore();
}

// 胶囊中的队长和蓝盔鹅是朝向计时器的侧面小像，其他人使用同一套实机图集。
function portrait(g: Ctx, id: string, x: number, y: number, size: number, left: boolean) {
  g.save();
  g.translate(x, y);
  const s = size / 82;
  g.scale(s, s);
  if (id === 'char:duck_snowball' || id === 'char:goose_enemy_0') {
    const duck = id === 'char:duck_snowball';
    if (!left) g.scale(-1, 1);
    g.lineWidth = 3.5;
    g.lineCap = g.lineJoin = 'round';
    g.strokeStyle = INK;
    const plumage = g.createLinearGradient(0, -17, 0, 34);
    plumage.addColorStop(0, '#FFFFFF');
    plumage.addColorStop(0.7, '#FFF7EB');
    plumage.addColorStop(1, '#E7D9C7');
    g.beginPath();
    g.moveTo(-30, 10);
    g.bezierCurveTo(-32, -26, 19, -37, 32, 4);
    if (duck) {
      g.bezierCurveTo(39, 30, 15, 36, -9, 33);
      g.quadraticCurveTo(-28, 32, -30, 10);
    } else {
      g.quadraticCurveTo(36, 23, 12, 28);
      g.lineTo(12, 35);
      g.lineTo(-16, 35);
      g.quadraticCurveTo(-16, 19, -30, 10);
    }
    g.fillStyle = plumage;
    g.fill();
    g.stroke();
    g.save();
    g.translate(-4, -8);
    g.rotate(-0.27);
    if (duck) {
      capsule(g, -9, -28, 19, 12, 6, '#FF7151', INK, 3);
      capsule(g, -43, 3, 23, 11, 5.5, '#5F8A70', INK, 3);
    }
    g.beginPath();
    g.moveTo(-31, 9);
    g.bezierCurveTo(-31, -29, 16, -33, 28, -2);
    g.quadraticCurveTo(-4, -2, -31, 13);
    g.closePath();
    const hat = g.createLinearGradient(-12, -23, -12, 12);
    hat.addColorStop(0, duck ? '#B6CBA6' : '#598FE6');
    hat.addColorStop(1, duck ? '#587E62' : '#254FA4');
    g.fillStyle = hat;
    g.fill();
    g.stroke();
    if (duck) {
      g.beginPath();
      g.moveTo(8, -4);
      g.quadraticCurveTo(-8, -23, 6, -18);
      g.quadraticCurveTo(16, -25, 16, -4);
      g.fillStyle = MILK;
      g.fill();
      capsule(g, 2, -5, 22, 7, 3, '#FF9861');
      disc(g, 8, -1, 1.4, '#B05F39');
      disc(g, 16, -1, 1.4, '#B05F39');
    } else {
      g.rotate(-0.16);
      capsule(g, -33, -1, 67, 10, 5, '#99C2FF', INK, 3);
      disc(g, 9, -13, 7, GOLD);
    }
    g.restore();
    disc(g, -1, 11, 2.9, '#252123');
    g.beginPath();
    g.moveTo(7, 13);
    g.quadraticCurveTo(10, 6, 31, 6);
    g.bezierCurveTo(46, 6, 47, 18, 33, 19);
    g.bezierCurveTo(21, 21, 2, 22, 7, 13);
    g.fillStyle = '#FFAC37';
    g.fill();
    g.stroke();
    g.strokeStyle = '#DD7525';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(13, 15);
    g.lineTo(37, 13);
    g.stroke();
  } else {
    box(g, -40, -38, 80, 76, 24);
    g.clip();
    const hero = id.startsWith('char:duck') || id.endsWith('king') || id.endsWith('white_boss');
    drawBattlePortrait(g, id, 0, hero ? 24 : 3, hero ? 121 : 84);
  }
  g.restore();
}

function drawWind(g: Ctx, wind: number) {
  g.save();
  g.translate(38, 26);
  if (wind < 0) g.scale(-1, 1);
  g.lineJoin = g.lineCap = 'round';
  for (const halo of [true, false]) {
    g.strokeStyle = halo ? 'rgba(255,255,255,.50)' : INK;
    g.lineWidth = halo ? 10 : 5;
    g.beginPath();
    g.moveTo(-29, 20);
    g.lineTo(-29, -8);
    g.quadraticCurveTo(-29, -14, -22, -14);
    g.moveTo(-21, -17);
    g.lineTo(24, -9);
    g.lineTo(24, 0);
    g.lineTo(-21, 8);
    g.closePath();
    g.moveTo(-9, -14);
    g.lineTo(-9, 5);
    g.moveTo(8, -11);
    g.lineTo(8, 3);
    g.moveTo(28, -5);
    g.lineTo(31, -5);
    g.stroke();
  }
  g.restore();
  label(g, Math.abs(wind).toFixed(1), 110, 25, 34, 'rgba(255,255,255,.50)', 68, 0.18);
  label(g, Math.abs(wind).toFixed(1), 110, 25, 34, INK, 68, 0.064);
}

function localXY(q: BrawlQuad, x: number, y: number, w: number, h: number): [number, number] {
  return [(0.5 + (x - q.cx) / q.w) * w, (0.5 + (y - q.cy) / q.h) * h];
}

function contains([x, y, w, h]: Rect, px: number, py: number) {
  return px >= x && px <= x + w && py >= y && py <= y + h;
}

const PAUSE_KEYS = {
  resume: [48, 115, 564, 94],
  music: [48, 238, 270, 76],
  sound: [342, 238, 270, 76],
  restart: [48, 340, 270, 76],
  quit: [342, 340, 270, 76],
} satisfies Record<string, Rect>;

const RACK_COLS = 5;
const RACK_SLOT_W = 190;
const RACK_SLOT_H = 152;
const RACK_W = 1000;
const rackHeight = (count: number) => Math.ceil(count / RACK_COLS) * RACK_SLOT_H + 132;
function rackSlot(i: number): Rect {
  return [33 + (i % RACK_COLS) * RACK_SLOT_W, 103 + Math.floor(i / RACK_COLS) * RACK_SLOT_H, 174, 134];
}

function rackItems(sim: Sim): WeaponId[] {
  if (sim.mutators.has('roulette')) return [sim.rouletteWeapon];
  if (sim.scavengeMode) return sim.getTeamHotbar(sim.activeTeam);
  const options = sim.stage && (sim.activeTeam === 0
    ? sim.stage.unlockedWeapons
    : sim.stage.enemyWeapons ?? sim.stage.unlockedWeapons);
  return WEAPON_ROWS.flatMap(row => row.items).filter(w => !options || options.includes(w));
}

function charId(w: Worm, sim: Sim) {
  return resolveDuckovCharId(w.team, w.bird, w.hat, w.slot, w.isBoss, w.heroId, sim.stage?.id);
}

function fireLabel(sim: Sim, ctrl: BattleInput, drop: boolean, sheep: boolean, blocked: boolean): string {
  const w = sim.activeWorm;
  if (ctrl.chargeCancel) return '取消';
  if (sheep) return '引爆';
  if (blocked) return '受阻';
  if (drop) return '空投';
  if (ctrl.chargeActive && WEAPONS[sim.weapon].charge) return Math.round(ctrl.chargePct ?? 0) + '%';
  switch (sim.weapon) {
    case 'jetpack': return w?.jetpack ? '关闭' : '喷气';
    case 'rope': return w?.rope?.active ? '松开' : '抓钩';
    case 'girder': return '搭桥';
    case 'teleport': return '传送';
    case 'drill': return w?.pneumaticT ? '停止' : '钻地';
    case 'parachute': return w?.parachute ? '收伞' : '开伞';
    default: return WEAPONS[sim.weapon].charge ? '蓄力' : '出招';
  }
}

export class WormHud {
  private _on = true;
  get on() { return this._on; }
  set on(on: boolean) {
    this._on = on;
    if (!on) this.hideAllText();
  }

  crateOpen = false;
  overviewOn = false;
  paused = false;
  showTutorial = false;
  emoteWheelOpen = false;
  stickHome = { x: 157, y: 788 };
  stickSize = 134;
  private vp = makeCombatViewport(1280, 720);
  private lastSim: Sim | null = null;
  private lastCtrl: BattleInput | null = null;
  private lastActor = -1;
  private teamIndex: [number, number] = [0, 0];
  private faces: Array<{ x: number; w: Worm; size: number }> = [];
  private aimPid: number | null = null;
  private aimStartX = 0;
  private aimStartY = 0;
  private aimMoved = false;
  private aimStep = 0;
  private aimStartRad = 0;
  private aimAt = 0;
  private aimDegree = 0;
  private canAim = false;
  private canMove = false;
  private canAct = false;
  private canFire = false;
  private jumpPid: number | null = null;
  private lastJumpTapMs = -9999;
  private flipFlashUntil = 0;
  private quitConfirmArmed = false;
  private vsIntroData: VsIntroData | null = null;
  private vsIntroRemain = 0;
  private coachElapsed = 0;
  private emoteCooldownEndMs = 0;
  private activeBubbles: Array<{ wormId: number; emoteId: EmoteId; life: number }> = [];
  private lastEmoteList: EmoteId[] = [...DEFAULT_EQUIPPED_EMOTES];
  private radarPid: number | null = null;
  private readonly jumpSp = new Spring(340, 17);
  private readonly fireSp = new Spring(340, 18);
  private readonly crateSp = new Spring(300, 18);
  private readonly quads: BrawlQuad[] = [];
  private addQuad(order: number) {
    const quad = new BrawlQuad(this.L.text.scene, order);
    this.quads.push(quad);
    return quad;
  }
  private readonly qWormBars: BrawlQuad[];
  private readonly qStartRing: BrawlQuad;
  private readonly qAimSlider: BrawlQuad;
  private readonly qActiveRecall: BrawlQuad;
  private readonly qTopBar: BrawlQuad;
  private readonly qWind: BrawlQuad;
  private readonly qNetPill: BrawlQuad;
  private readonly qHazardPill: BrawlQuad;
  private readonly qHomeBtn: BrawlQuad;
  private readonly qSpyBtn: BrawlQuad;
  private readonly qStick: BrawlQuad;
  private readonly qGadgetBtn: BrawlQuad;
  private readonly qCards: BrawlQuad[];
  private readonly qCrateBtn: BrawlQuad;
  private readonly qJumpBtn: BrawlQuad;
  private readonly qFireBtn: BrawlQuad;
  private readonly qOptBtn: BrawlQuad;
  private readonly qCancelZone: BrawlQuad;
  private readonly qCoachmark: BrawlQuad;
  private readonly qSkipBtn: BrawlQuad;
  private readonly qRadar: BrawlQuad;
  private readonly qMutPill: BrawlQuad;
  private readonly qVsBanner: BrawlQuad;
  private readonly qEmoteBtn: BrawlQuad;
  private readonly qMuteEmoteBtn: BrawlQuad;
  private readonly qEmoteFan: BrawlQuad;
  private readonly qEmoteBubbles: BrawlQuad[];
  private readonly qPauseScrim: BrawlQuad;
  private readonly qRackModal: BrawlQuad;
  private readonly qPauseModal: BrawlQuad;

  constructor(private L: UiLayer, private actions: HudActions = {}) {
    this.qWormBars = Array.from({ length: MAX_WORMS_UI }, () => this.addQuad(15));
    this.qStartRing = this.addQuad(17);
    this.qAimSlider = this.addQuad(18);
    this.qActiveRecall = this.addQuad(20);
    this.qTopBar = this.addQuad(24);
    this.qWind = this.addQuad(24);
    this.qNetPill = this.addQuad(24);
    this.qHazardPill = this.addQuad(24);
    this.qHomeBtn = this.addQuad(24);
    this.qSpyBtn = this.addQuad(24);
    this.qStick = this.addQuad(24);
    this.qGadgetBtn = this.addQuad(25);
    this.qCards = Array.from({ length: 4 }, () => this.addQuad(25));
    this.qCrateBtn = this.addQuad(25);
    this.qJumpBtn = this.addQuad(26);
    this.qFireBtn = this.addQuad(27);
    this.qOptBtn = this.addQuad(27);
    this.qCancelZone = this.addQuad(28);
    this.qCoachmark = this.addQuad(24);
    this.qSkipBtn = this.addQuad(24);
    this.qRadar = this.addQuad(24);
    this.qMutPill = this.addQuad(24);
    this.qVsBanner = this.addQuad(25);
    this.qEmoteBtn = this.addQuad(25);
    this.qMuteEmoteBtn = this.addQuad(25);
    this.qEmoteFan = this.addQuad(26);
    this.qEmoteBubbles = [this.addQuad(20), this.addQuad(20)];
    this.qPauseScrim = this.addQuad(31);
    this.qRackModal = this.addQuad(32);
    this.qPauseModal = this.addQuad(33);
    this.layout(1280, 720);
  }

  layout(w: number, h: number) {
    this.vp = makeCombatViewport(w, h);
    const rect = mapDesignRect(this.vp, 29, 660, 256, 256, 0, 1);
    this.stickSize = Math.max(72, Math.round(134 * this.vp.u));
    this.stickHome = { x: rect.cx, y: rect.cy };
  }

  hideAllText() {
    for (const q of this.quads) q.hide();
  }

  dispose() {
    for (const q of this.quads) q.dispose();
  }

  triggerVsIntro(data: VsIntroData, durationSec = 2.85) {
    this.vsIntroData = data;
    this.vsIntroRemain = durationSec;
  }

  showEmoteBubble(wormId: number, emoteId: EmoteId) {
    this.activeBubbles = this.activeBubbles.filter(b => b.wormId !== wormId);
    this.activeBubbles.push({ wormId, emoteId, life: 2.15 });
    if (this.activeBubbles.length > 2) this.activeBubbles.shift();
  }

  clearEmoteBubbles() {
    this.activeBubbles = [];
    this.emoteWheelOpen = false;
    this.vsIntroRemain = 0;
    this.aimPid = this.radarPid = this.jumpPid = null;
  }

  innerCancelRadius() {
    return Math.max(24, Math.round(34 * this.vp.u));
  }

  hitCancelZone(x: number, y: number) {
    const rect = mapDesignRect(this.vp, 1180, 110, 286, 94, 1, 0);
    return Math.abs(x - rect.cx) <= rect.w / 2 && Math.abs(y - rect.cy) <= rect.h / 2;
  }

  notifyBackflipVisual() {
    this.flipFlashUntil = performance.now() + 480;
    this.jumpSp.kick(16);
  }

  toggleCrate(force?: boolean) {
    this.crateOpen = force ?? !this.crateOpen;
    if (this.crateOpen) this.emoteWheelOpen = false;
    this.crateSp.kick(this.crateOpen ? 10 : -8);
  }

  private pauseInput(x: number, y: number) {
    if (!this.qPauseModal.hit(x, y)) {
      this.quitConfirmArmed = false;
      this.actions.onResumeBattle?.();
      return;
    }
    const [px, py] = localXY(this.qPauseModal, x, y, 660, 468);
    if (contains(PAUSE_KEYS.quit, px, py)) {
      if (this.quitConfirmArmed) this.actions.onReturnLobby?.();
      this.quitConfirmArmed = !this.quitConfirmArmed;
      return;
    }
    this.quitConfirmArmed = false;
    if (contains(PAUSE_KEYS.resume, px, py)) this.actions.onResumeBattle?.();
    if (contains(PAUSE_KEYS.music, px, py)) this.actions.onToggleMusic?.();
    if (contains(PAUSE_KEYS.sound, px, py)) this.actions.onToggleSfx?.();
    if (contains(PAUSE_KEYS.restart, px, py)) {
      if (this.lastCtrl?.onlineInfo) this.actions.onToggleMuteEmote?.();
      else this.actions.onRestartBattle?.();
    }
  }

  private rackInput(sim: Sim, x: number, y: number) {
    const items = rackItems(sim);
    const [px, py] = localXY(this.qRackModal, x, y, RACK_W, rackHeight(items.length));
    if (!this.qRackModal.hit(x, y) || (px >= RACK_W - 100 && py <= 98)) {
      this.toggleCrate(false);
      return;
    }
    const picked = items.find((_, i) => contains(rackSlot(i), px, py));
    if (picked && this.canAct && sim.canUse(sim.activeTeam, picked)) {
      this.actions.onSelectWeapon?.(picked);
      if (this.crateOpen) this.toggleCrate(false);
    }
  }

  private focusRadarAtScreen(x: number, y: number) {
    const terrain = this.lastSim?.terrain;
    if (!terrain) return;
    const [px, py] = localXY(this.qRadar, x, y, 460, 92);
    this.actions.onFocusWorldPos?.(
      clamp((px - 16) / 428, 0, 1) * terrain.worldW - terrain.halfW,
      clamp(1 - (py - 12) / 68, 0, 1) * terrain.worldH,
    );
  }

  private focusPortrait(sim: Sim, x: number, y: number) {
    const dx = (x - this.qTopBar.cx) / this.vp.u;
    const dy = (y - this.qTopBar.cy) / this.vp.u;
    if (Math.hypot(dx, dy) <= 60) {
      this.teamIndex[sim.activeTeam] = sim.activeId;
      this.actions.onRecenterActive?.();
      return;
    }
    const face = this.faces.find(p => Math.hypot(dx - p.x, dy) <= p.size * 0.62);
    if (!face || !face.w.alive) return;
    const { team } = face.w;
    let target = face.w;
    // 总览直接点选，普通视图依次查看存活的队员。镜头切换不改变实际行动顺序。
    if (!this.overviewOn) {
      const members = sim.worms.filter(w => w.alive && w.team === team);
      const idx = members.indexOf(face.w);
      const focused = Math.abs((this.lastCtrl?.camView?.x ?? Infinity) - face.w.x) < 1.8;
      if (focused) target = members[(idx + 1) % members.length] ?? target;
      this.teamIndex[team] = target.id;
    }
    this.actions.onFocusWorldPos?.(target.x, target.y + 1.25);
  }

  pointer(type: string, id: number, x: number, y: number, st: StickTouchState): boolean {
    const sim = this.lastSim;
    if (type === 'cancel' || type === 'up') {
      let used = false;
      if (st.id === id) {
        st.id = null;
        st.x = st.ox;
        st.y = st.oy;
        used = true;
      }
      if (st.fireId === id) {
        if (type === 'cancel' || st.fireCancel) st.fireCanceledPulse = true;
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
        if (this.aimMoved) this.aimAt = performance.now();
        else if (type === 'up' && this.canAim && Math.hypot(x - this.aimStartX, y - this.aimStartY) < 7) {
          if (this.aimStep) {
            this.actions.onStepAimDeg?.(this.aimStep);
            this.aimAt = performance.now();
          } else if (sim?.moveStyle === 'tap') this.actions.onWorldTap?.(x, y);
        }
        used = true;
      }
      if (this.radarPid === id) {
        this.radarPid = null;
        used = true;
      }
      return used;
    }

    if (!this.on || !sim) return false;
    if (this.paused) {
      if (type === 'down') this.pauseInput(x, y);
      return true;
    }
    if (this.crateOpen && sim.playRule !== 'cards') {
      if (type === 'down') this.rackInput(sim, x, y);
      return true;
    }
    const { u } = this.vp;
    if (type === 'move') {
      if (this.radarPid === id) {
        this.focusRadarAtScreen(x, y);
        return true;
      }
      if (st.id === id) {
        st.x = x;
        st.y = y;
        return true;
      }
      if (this.aimPid === id) {
        if (!this.canAim) return true;
        if (!this.aimMoved && Math.abs(y - this.aimStartY) < 4) return true;
        this.aimMoved = true;
        const drag = (this.aimStartY - y) / Math.max(138, 398 * u);
        this.actions.onSetAim?.(clamp(this.aimStartRad + drag * (AIM_MAX_RAD - AIM_MIN_RAD), AIM_MIN_RAD, AIM_MAX_RAD));
        return true;
      }
      if (st.fireId === id && st.fireDown) {
        const dist = Math.hypot(x - this.qFireBtn.cx, y - this.qFireBtn.cy);
        const outside = dist > (st.fireCancel ? 108 : 128) * u;
        if (outside !== st.fireCancel) {
          st.fireCancel = outside;
          this.actions.onChargeCancelHover?.(outside);
        }
        return true;
      }
      return this.jumpPid === id;
    }
    if (type !== 'down') return false;

    if (this.qHomeBtn.hit(x, y, 6)) {
      if (this.actions.onTogglePause) this.actions.onTogglePause();
      else this.actions.onReturnLobby?.();
      return true;
    }
    if (this.qSpyBtn.hit(x, y, 6)) {
      this.emoteWheelOpen = false;
      if (this.actions.onToggleOverview) this.actions.onToggleOverview();
      else this.overviewOn = !this.overviewOn;
      return true;
    }
    if (this.qTopBar.hit(x, y, 2)) {
      this.focusPortrait(sim, x, y);
      return true;
    }
    if (this.qActiveRecall.hit(x, y)) {
      this.actions.onRecenterActive?.();
      return true;
    }
    if (this.qEmoteBtn.hit(x, y)) {
      this.emoteWheelOpen = !this.emoteWheelOpen;
      return true;
    }
    if (this.qMuteEmoteBtn.hit(x, y)) {
      this.actions.onToggleMuteEmote?.();
      return true;
    }
    if (this.emoteWheelOpen) {
      if (this.qEmoteFan.hit(x, y) && performance.now() >= this.emoteCooldownEndMs) {
        const [px] = localXY(this.qEmoteFan, x, y, 416, 108);
        const selected = this.lastEmoteList[clamp(Math.floor(px / 104), 0, 3)];
        this.emoteCooldownEndMs = performance.now() + 2500;
        if (selected) this.actions.onSendEmote?.(selected);
      }
      this.emoteWheelOpen = false;
      return true;
    }
    if (this.qSkipBtn.hit(x, y)) {
      this.actions.onEndTurn?.();
      if (this.overviewOn) this.actions.onToggleOverview?.();
      return true;
    }
    if (this.qRadar.hit(x, y)) {
      this.radarPid = id;
      this.focusRadarAtScreen(x, y);
      return true;
    }
    if (this.overviewOn) return false;

    const near = (q: BrawlQuad, r: number) => q.mesh.visible && Math.hypot(x - q.cx, y - q.cy) < r * u;
    if (near(this.qFireBtn, 120)) {
      if (this.canFire && st.fireId === null) {
        st.fireId = id;
        st.fireDown = true;
        st.fireCancel = st.fireCanceledPulse = false;
        this.fireSp.kick(14);
      }
      return true;
    }
    if (near(this.qJumpBtn, 79)) {
      if (!this.canMove) return true;
      this.jumpPid = id;
      if (sim.moveStyle === 'sling') {
        this.jumpSp.kick(12);
        this.actions.onToggleLeap?.();
      } else {
        const now = performance.now();
        const twice = now - this.lastJumpTapMs <= 340;
        this.lastJumpTapMs = twice ? -9999 : now;
        if (twice) {
          this.notifyBackflipVisual();
          this.actions.onBackflip?.();
        } else {
          this.jumpSp.kick(13);
          this.actions.onJump?.();
        }
      }
      return true;
    }
    if (near(this.qCrateBtn, 70)) {
      if (this.canAct && !st.fireDown) this.toggleCrate();
      return true;
    }
    if (this.qOptBtn.hit(x, y)) {
      this.actions.onCycleOption?.();
      return true;
    }
    if (this.qGadgetBtn.hit(x, y)) {
      this.actions.onActivateGadget?.();
      return true;
    }
    if (sim.playRule === 'cards') {
      const card = this.qCards.findIndex(q => q.hit(x, y, 0));
      if (card !== -1) {
        if (this.canAct && card < sim.cardHand.length) this.actions.onPickCard?.(card);
        return true;
      }
    }
    if (near(this.qStick, 138)) {
      if (this.canMove && st.id === null) {
        st.id = id;
        st.ox = this.stickHome.x;
        st.oy = this.stickHome.y;
        const dx = x - st.ox;
        const minNudge = Math.max(10, this.stickSize * 0.16);
        st.x = Math.abs(dx) > 4 && Math.abs(dx) < minNudge ? st.ox + Math.sign(dx) * minNudge : x;
        st.y = y;
      }
      return true;
    }
    // 右手拇指上方留给纵向拖动。普通状态不在战场上常驻角尺。
    const edge = this.vp.w - this.vp.safeR;
    if (this.canAim && this.aimPid === null && x > edge - 386 * u &&
        y > this.vp.safeT + 146 * u && y < this.vp.h - 290 * u) {
      this.aimPid = id;
      this.aimMoved = false;
      this.aimStep = 0;
      if (this.qAimSlider.hit(x, y)) {
        const [px, py] = localXY(this.qAimSlider, x, y, 206, 386);
        if (Math.hypot(px - 168, py - 36) < 40) this.aimStep = 1;
        if (Math.hypot(px - 168, py - 350) < 40) this.aimStep = -1;
      }
      this.aimStartX = x;
      this.aimStartY = y;
      this.aimStartRad = sim.activeWorm?.aim ?? 0;
      return true;
    }
    return false;
  }

  draw(sim: Sim, dt: number, time: number, ctrl: BattleInput) {
    this.hideAllText();
    if (!this.on || sim.phase === 'over') return;
    if (sim !== this.lastSim) {
      this.lastActor = -1;
      this.coachElapsed = 0;
      this.teamIndex = [-1, -1];
      this.quitConfirmArmed = false;
    }
    this.lastSim = sim;
    this.lastCtrl = ctrl;
    const aw = sim.activeWorm;
    const human = ctrl.isHumanTurn ?? true;
    if (this.lastActor !== sim.activeId) {
      this.lastActor = sim.activeId;
      this.teamIndex[sim.activeTeam] = sim.activeId;
      this.aimDegree = Math.round((aw?.aim ?? 0) * 180 / Math.PI);
      this.aimAt = -10000;
      this.aimPid = null;
      this.lastJumpTapMs = -9999;
    }
    this.canAct = human && sim.phase === 'turn' && !!aw?.alive;
    this.canMove = this.canAct || (human && sim.phase === 'retreat' && !!aw?.alive);
    if (!this.canAct || sim.playRule === 'cards') this.crateOpen = false;
    this.canAim = this.canAct && !this.overviewOn && !this.crateOpen && !this.paused &&
      sim.moveStyle !== 'sling' && weaponUsesElevation(sim.weapon, !!aw?.jetpack, !!aw?.rope?.active);
    if (!this.canAim) this.aimPid = null;
    if (this.paused) {
      this.drawPause(!!ctrl.onlineInfo);
      return;
    }
    this.quitConfirmArmed = false;
    this.coachElapsed += dt;
    this.drawHeader(sim, ctrl);
    this.drawHealth(sim, ctrl.myTeam ?? 0, time);
    if (this.overviewOn) {
      this.drawOverview(sim, ctrl);
    } else {
      this.drawControls(sim, dt, ctrl);
      this.drawAim(ctrl, sim);
    }
    this.drawStatus(sim, ctrl, dt);
    this.drawEmotes(sim, ctrl, dt);
    if (this.crateOpen) this.drawRack(sim);
  }

  private drawHeader(sim: Sim, ctrl: BattleInput) {
    const { L, vp, overviewOn } = this;
    this.qHomeBtn.place(L, vp, 28, 19, 96, 100, 0, 0, 'pause', g => {
      keycap(g, 48, 48, 42, MILK, 7, 0);
      capsule(g, 32, 28, 11, 40, 5.5, INK);
      capsule(g, 52, 28, 11, 40, 5.5, INK);
    });
    this.qSpyBtn.place(L, vp, W - 124, 19, 96, 100, 1, 0, 'overview' + overviewOn, g => {
      keycap(g, 48, 48, 42, overviewOn ? GOLD : MILK, 7, 0);
      g.translate(48, 48);
      g.lineCap = g.lineJoin = 'round';
      g.strokeStyle = INK;
      g.lineWidth = 7.5;
      for (let i = 0; i < 4; i++) {
        g.beginPath();
        g.moveTo(-17, -7);
        g.lineTo(overviewOn ? -7 : -17, overviewOn ? -7 : -17);
        g.lineTo(-7, -17);
        g.stroke();
        g.rotate(Math.PI / 2);
      }
    });

    // 常态只显示两侧的当前角色，总览才展开存活 / 阵亡队列。
    const mine = ctrl.myTeam ?? 0;
    this.faces.length = 0;
    for (const team of [0, 1] as const) {
      const members = sim.worms.filter(w => w.team === team);
      const front = members.find(w => w.id === this.teamIndex[team] && w.alive) ??
        members.find(w => w.alive) ?? members[0];
      if (!front) continue;
      const shown = overviewOn ? members : [front];
      shown.forEach((w, i) => this.faces.push({
        x: (team === mine ? -1 : 1) * (overviewOn ? 103 + i * 76 : 113),
        w, size: overviewOn ? 66 : 82,
      }));
    }
    const width = overviewOn ? Math.max(360, ...this.faces.map(p => Math.abs(p.x) * 2 + 106)) : 360;
    const seconds = Math.max(0, Math.ceil(sim.turnTimer));
    const urgent = seconds <= 5 && (sim.phase === 'turn' || sim.phase === 'retreat');
    const signature = this.faces.map(p => [charId(p.w, sim), p.w.alive, p.x].join(':')).join('|');
    this.qTopBar.place(L, vp, (W - width - 8) / 2, 4, width + 8, 130, .5, 0,
      [seconds, urgent, signature, sim.activeId].join('|'), g => {
        g.translate(width / 2 + 4, 65);
        capsule(g, -width / 2, -34, width, 86, 43, INK);
        disc(g, 0, 5, 59, INK);
        capsule(g, -width / 2, -41, width, 86, 43, MILK);
        disc(g, 0, 0, 58, MILK);
        for (const { x, w, size } of this.faces) {
          g.save();
          if (!w.alive) g.globalAlpha = 0.28;
          if (overviewOn && w.id === sim.activeId) disc(g, x, 1, 37, GOLD);
          portrait(g, charId(w, sim), x, 1, size, x < 0);
          g.restore();
        }
        disc(g, 0, 0, 53, urgent ? '#C33E31' : INK);
        label(g, String(seconds), 0, -1, 57, MILK, 82, .075);
      });
    const wind = Math.round(sim.wind * 10) / 10;
    this.qWind.place(L, vp, (W - 148) / 2, 133, 148, 54, .5, 0, 'wind' + wind, g => drawWind(g, wind));
  }

  private drawControls(sim: Sim, dt: number, ctrl: BattleInput) {
    const { L, vp } = this;
    const aw = sim.activeWorm;
    const w = sim.weapon;
    const sling = sim.moveStyle === 'sling';
    const cards = sim.playRule === 'cards';
    const drop = !!(aw?.jetpack || aw?.parachute || aw?.rope?.active) && JETPACK_DROP_WEAPONS.has(w);
    const sheep = this.canMove && sim.phase === 'retreat' && sim.projs.some(p => p.kind === 'sheep' && p.ownerId === aw?.id);
    const blocked = this.canAct && ((w === 'girder' && !sim.canPlaceCurrentGirder()) ||
      (w === 'teleport' && !sim.canTeleportCurrent()));
    this.canFire = this.canAct || sheep;
    if (!sling) {
      const fourWay = !!(aw?.jetpack || aw?.rope?.active || w === 'teleport' || w === 'girder');
      const sx = Math.round(ctrl.stickX * 48) / 48;
      const sy = fourWay ? Math.round(ctrl.stickY * 48) / 48 : 0;
      this.qStick.place(L, vp, 29, 660, 256, 256, 0, 1, [sx, sy, fourWay].join('|'),
        g => drawStick(g, sx, sy, fourWay), { alpha: this.canMove ? 1 : .48 });
    }
    if (cards) {
      sim.cardHand.slice(0, 4).forEach((card, i) => {
        const cost = CARD_COSTS[card] ?? 1;
        const usable = sim.cardMana >= cost;
        this.qCards[i].place(L, vp, 636 + 140 * i, 767, 132, 146, 1, 1,
          [card, w, usable].join('|'), g => {
            keycap(g, 66, 66, 58, w === card ? GOLD : MILK);
            drawWeaponIcon(g, card, 66, 54, 73, !usable);
            label(g, cost + '费', 66, 99, 21);
          }, { alpha: usable ? 1 : .56 });
      });
    } else {
      const press = this.crateSp.step(0, dt);
      this.qCrateBtn.place(L, vp, 1091, 769, 136, 144, 1, 1, 'bag', g => {
        g.translate(68, 68);
        keycap(g, 0, 0, 57, MILK, 10, 3);
        drawBag(g);
      }, { scale: 1 - press * .06, alpha: this.canAct ? 1 : .55 });
      if (this.canAct && (FUSE_WEAPONS.has(w) || w === 'airstrike' || w === 'girder')) {
        const angle = GIRDER_ANGLES_DEG[sim.girderAngleIdx % GIRDER_ANGLES_DEG.length];
        const option = w === 'girder' ? angle + '° ' + (sim.girderLong ? '长梁' : '短梁') :
          w === 'airstrike' ? (sim.strikeDir > 0 ? '向右' : '向左') : Math.round(sim.grenadeFuse) + ' 秒';
        this.qOptBtn.place(L, vp, 1077, 679, 164, 78, 1, 1, option, g => {
          button(g, [4, 4, 156, 62], option, MILK, 26);
        });
      }
    }
    const flip = performance.now() < this.flipFlashUntil;
    const leap = sling && sim.slingLeapArmed && sim.slingLeapsLeft > 0;
    const jumpPress = this.jumpSp.step(0, dt);
    this.qJumpBtn.place(L, vp, 1234, 739, 158, 169, 1, 1, 'jump' + leap + flip, g => {
      g.translate(79, 79);
      keycap(g, 0, 0, 69, (leap || flip) ? GOLD : MILK, 11, 4);
      drawJump(g, flip);
    }, { scale: 1 - jumpPress * .075, offsetY: jumpPress * 3, alpha: this.canMove ? 1 : .55 });

    const near = this.canAct ? sim.findNearbyReadyGadget(aw) : null;
    if (near) {
      const title = GADGET_SPECS[near.kind].shortLabel;
      this.qGadgetBtn.place(L, vp, 354, 802, 246, 90, 0, 1, title, g =>
        button(g, [5, 5, 236, 70], '启动' + title, MILK, 29));
    }
    if (sling) return;

    const charging = this.canAct && ctrl.chargeActive && !drop && WEAPONS[w].charge;
    const pct = charging ? clamp(Math.round(ctrl.chargePct ?? 0), 0, 100) : 0;
    const prev = charging ? clamp(Math.round(ctrl.lastShotPct ?? 0), 0, 100) : 0;
    const text = fireLabel(sim, ctrl, drop, sheep, blocked);
    const color = !this.canFire || blocked ? '#B9CECE' : ctrl.chargeCancel || sheep ? CORAL : GOLD;
    const press = this.fireSp.step(ctrl.fireDown ? .5 : 0, dt);
    this.qFireBtn.place(L, vp, 1394, 656, 256, 270, 1, 1, [text, color, pct, prev].join('|'), g => {
      g.translate(128, 128);
      keycap(g, 0, 0, 115, color, 14, 5);
      if (charging) {
        g.beginPath();
        g.arc(0, 0, 104, -Math.PI / 2, -Math.PI / 2 + (pct / 100) * TAU);
        g.lineWidth = 11;
        g.strokeStyle = INK;
        g.lineCap = 'round';
        g.stroke();
        if (prev) disc(g, Math.sin(TAU * prev / 100) * 104, -Math.cos(TAU * prev / 100) * 104, 7, MILK);
      }
      label(g, text, 0, -1, text.length > 2 ? 55 : 72, INK, 166, .082);
    }, { scale: 1 - press * .065, offsetY: press * 4, alpha: this.canFire ? 1 : .56 });

    if (charging) {
      const hint = ctrl.chargeCancel ? '松手取消' : '滑出取消';
      this.qCancelZone.place(L, vp, 1214, 601, 190, 62, 1, 1, hint, g => {
        capsule(g, 3, 3, 184, 54, 27, ctrl.chargeCancel ? '#C33E31' : INK);
        label(g, hint, 95, 30, 27, MILK);
      });
    } else if (this.showTutorial && this.coachElapsed > 1.5 && this.coachElapsed < 6.5 &&
        this.canAim && this.aimPid === null && this.aimAt < 0) {
      this.qCoachmark.place(L, vp, 1245, 536, 393, 70, 1, 1, 'slide', g => {
        capsule(g, 4, 4, 385, 62, 31, 'rgba(4,62,78,.84)');
        label(g, '在这里上下滑动调角度', 196, 35, 29, MILK);
      });
    }
  }

  private drawAim(ctrl: BattleInput, sim: Sim) {
    const { L, vp } = this;
    const sling = ctrl.sling;
    if (sling?.active) {
      const radius = this.innerCancelRadius();
      this.qStartRing.update(L, sling.startX, sling.startY, radius * 2.4, radius * 2.4,
        'sling' + sling.cancel, (g, w, h) => {
          g.beginPath();
          g.arc(w / 2, h / 2, radius, 0, TAU);
          g.lineWidth = 3;
          g.setLineDash([7, 4]);
          g.strokeStyle = sling.cancel ? CORAL : MILK;
          g.stroke();
        });
      this.qCancelZone.place(L, vp, 1180, 110, 286, 94, 1, 0, 'cancel' + sling.cancel, g =>
        button(g, [10, 7, 266, 74], sling.cancel ? '松手取消' : '拖至此处取消', CORAL));
    }
    if (!this.canAim && !sling?.active) return;
    const now = performance.now();
    const deg = Math.round(sling?.angleDeg ?? ((sim.activeWorm?.aim ?? 0) * 180 / Math.PI));
    if (deg !== this.aimDegree) {
      this.aimDegree = deg;
      this.aimAt = now;
    }
    const alpha = this.aimPid !== null || ctrl.chargeActive || sling?.active ? 1 :
      clamp((this.aimAt + 970 - now) / 260, 0, 1);
    if (!alpha) return;
    const pct = sling?.active ? Math.round(sling.powerPct) : -1;
    this.qAimSlider.place(L, vp, W - 216, 209, 206, 386, 1, .5, [deg, pct].join('|'), g => {
      const y = 289 - (deg + 70) / 155 * 192;
      capsule(g, 159, 77, 18, 232, 9, 'rgba(4,62,78,.54)', MILK, 2);
      for (let i = 0; i < 9; i++) capsule(g, 164, 95 + 24 * i, 8, 3, 1.5, MILK);
      disc(g, 168, y, 18, INK);
      disc(g, 168, y, 14, GOLD);
      if (pct < 0) {
        for (const cy of [36, 350]) {
          keycap(g, 168, cy, 27, MILK, 4, 2);
          capsule(g, 155, cy - 3, 26, 6, 3, INK);
        }
        capsule(g, 165, 23, 6, 26, 3, INK);
      }
      capsule(g, 12, y - 28, 111, 56, 28, INK);
      label(g, deg + '°', 67, y, 34, MILK, 98);
      if (pct >= 0) label(g, pct + '%', 66, y > 150 ? y - 50 : y + 50, 30);
    }, { alpha });
  }

  private drawStatus(sim: Sim, ctrl: BattleInput, dt: number) {
    const { L, vp } = this;
    const online = ctrl.onlineInfo;
    if (online && (!online.peerOnline || this.overviewOn)) {
      const status = online.peerOnline ? online.oppName + '  ' + Math.round(online.pingMs) + ' ms' :
        online.aiTakeover ? '对手离线，电脑接管' : '对手重连中';
      this.qNetPill.place(L, vp, 141, 38, 345, 58, 0, 0, status, g => {
        capsule(g, 2, 2, 341, 54, 27, INK);
        label(g, status, 172, 29, 27, MILK, 305);
      });
    }
    const hazard = sim.iceRoundsLeft > 0 ? '冰封 ' + sim.iceRoundsLeft + ' 轮' :
      sim.ceilingHazardY <= sim.terrain.worldH + .4 ? '毒雾 ' + Math.round(sim.ceilingHazardY) + 'm' :
      sim.stormRoundsLeft > 0 ? '狂风 ' + sim.stormRoundsLeft + ' 轮' : '';
    if (hazard) {
      this.qHazardPill.place(L, vp, 1308, 38, 218, 58, 1, 0, hazard, g => {
        capsule(g, 2, 2, 214, 54, 27, INK);
        label(g, hazard, 109, 29, 27, GOLD, 190);
      });
    }
    if (this.vsIntroData && this.vsIntroRemain > 0) {
      this.vsIntroRemain = Math.max(0, this.vsIntroRemain - dt);
      if (this.overviewOn || this.crateOpen) return;
      const data = this.vsIntroData;
      const title = data.leftNick + '   VS   ' + data.rightNick;
      this.qVsBanner.place(L, vp, W / 2 - 268, 754, 536, 74, .5, 1, title, g => {
        capsule(g, 4, 4, 528, 66, 33, INK);
        label(g, title, 268, 37, 31, MILK, 474);
      }, { alpha: Math.min(this.vsIntroRemain / .32, 1) });
    }
  }

  private drawEmotes(sim: Sim, ctrl: BattleInput, dt: number) {
    const { L, vp } = this;
    const { u } = vp;
    if (this.overviewOn) {
      this.qEmoteBtn.place(L, vp, 34, 816, 184, 87, 0, 1, 'emote', g =>
        button(g, [4, 4, 175, 72], '表情'));
      this.qMuteEmoteBtn.place(L, vp, 240, 816, 226, 87, 0, 1, 'mute' + ctrl.emoteMuted, g =>
        button(g, [4, 4, 217, 72], ctrl.emoteMuted ? '解除屏蔽' : '屏蔽表情'));
    }
    if (this.emoteWheelOpen) {
      this.lastEmoteList = [...(ctrl.equippedEmotes ?? DEFAULT_EQUIPPED_EMOTES)];
      const cool = performance.now() < this.emoteCooldownEndMs;
      this.qEmoteFan.place(L, vp, 42, 676, 416, 108, 0, 1, this.lastEmoteList.join('|'), g => {
        capsule(g, 3, 3, 410, 102, 51, MILK, INK, 4);
        this.lastEmoteList.forEach((em, i) => drawBrawlEmoteIcon(g, EMOTE_SPECS[em].icon, 52 + i * 104, 54, 80));
      }, { alpha: cool ? .45 : 1 });
    }
    if (!this.activeBubbles.length) return;
    this.activeBubbles = this.activeBubbles.filter(b => (b.life -= dt) > 0);
    this.activeBubbles.forEach((b, i) => {
      const w = sim.worms.find(v => v.id === b.wormId);
      if (!w?.alive) return;
      const head = worldToUi(V3(w.x, w.y + 1.6 * (w.bodyScale || 1), 0));
      if (head.z >= 1 || head.x < 0 || head.x > vp.w) return;
      this.qEmoteBubbles[i].update(L, head.x, head.y - 108 * u, 96 * u, 96 * u, b.emoteId, (g, width) => {
        g.scale(width / 96, width / 96);
        disc(g, 48, 48, 46, INK);
        disc(g, 48, 48, 42, MILK);
        drawBrawlEmoteIcon(g, EMOTE_SPECS[b.emoteId].icon, 48, 48, 76);
      }, { scale: clamp((2.15 - b.life) * 7, .3, 1), alpha: clamp(b.life * 3, 0, 1) });
    });
  }

  private drawOverview(sim: Sim, ctrl: BattleInput) {
    const { L, vp } = this;
    const myTeam = ctrl.myTeam ?? 0;
    if (this.canAct) {
      this.qSkipBtn.place(L, vp, W - 290, 816, 255, 87, 1, 1, 'pass', g =>
        button(g, [4, 4, 246, 72], '跳过回合'));
    }
    if (sim.mutators.size > 0) {
      const list = [...sim.mutators].map(m => MUTATOR_TEXT[m].name).join(' · ');
      this.qMutPill.place(L, vp, 482, 771, 708, 52, .5, 1, list, g => {
        capsule(g, 3, 2, 702, 48, 24, INK);
        label(g, list, 354, 26, 23, MILK, 668);
      });
    }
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
      606,
      829,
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

        capsule(ctx, 3, 3, rw - 6, rh - 6, 20, INK, MILK, 3);

        ctx.save();
        box(ctx, padX, padY, mapW, mapH, 8);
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
            ctx.strokeStyle = INK;
            ctx.stroke();
          } else {
            ctx.beginPath();
            ctx.arc(wx2, wy2, 4.2, 0, Math.PI * 2);
            ctx.fillStyle = isAlly ? '#56ff74' : '#ff4d45';
            ctx.fill();
            ctx.lineWidth = 1.6;
            ctx.strokeStyle = INK;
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

  private drawHealth(sim: Sim, myTeam: 0 | 1, time: number) {
    const { L, vp, overviewOn } = this;
    const { u } = vp;
    const placed: Array<{ x: number; y: number; h: number }> = [];
    const roast = sim.isRoastMode();
    const showValue = roast || overviewOn;
    const scale = overviewOn ? .72 : 1;
    for (let i = 0; i < Math.min(MAX_WORMS_UI, sim.worms.length); i++) {
      const w = sim.worms[i];
      if (!w.alive) continue;
      const active = w.id === sim.activeId;
      const top = worldToUi(V3(w.x, w.y + (w.bird === 'goose' ? 1.55 : 1.21) * (w.bodyScale || 1), 0));
      const covered = !overviewOn && top.y > vp.h - 244 * u &&
        (top.x < vp.safeL + 277 * u || top.x > vp.w - vp.safeR - 535 * u);
      if (top.z >= 1 || top.x < 8 * u || top.x > vp.w - 8 * u || top.y < 0 || top.y > vp.h || covered) {
        if (!overviewOn && active) {
          const right = top.x > vp.w / 2;
          const y = clamp(top.y, vp.safeT + 172 * u, vp.h - 336 * u);
          this.qActiveRecall.update(L, right ? vp.w - vp.safeR - 57 * u : vp.safeL + 57 * u,
            y, 88 * u, 88 * u, 'recall' + right, (g, width) => {
              g.scale(width / 88, width / 88);
              keycap(g, 44, 41, 34, GOLD, 6, 3);
              triangle(g, right ? 47 : 41, 41, 14, right ? 0 : Math.PI, INK, INK, 4);
            });
        }
        continue;
      }

      const hp = Math.max(0, Math.round(roast ? w.smashPct : w.hp));
      const ratio = clamp(roast ? w.smashPct / 200 : w.hp / Math.max(1, w.maxHp), 0, 1);
      const friendly = w.team === myTeam;
      const color = roast ? '#FFA431' : friendly ? '#69F82E' : '#FF614C';
      const width = 148 * scale * u;
      const height = 76 * scale * u;
      const x = clamp(top.x, width / 2, vp.w - width / 2);
      const center = Math.abs(x - this.qTopBar.cx) < this.qTopBar.w / 2 + width / 2;
      const inCorner = x < vp.safeL + 180 * u || x > vp.w - vp.safeR - 180 * u;
      const minY = vp.safeT + (center ? 197 : inCorner ? 134 : 10) * u + (active ? 50 : 12) * scale * u;
      const occupied = (active ? 68 : 32) * scale * u;
      let y = top.y - (showValue ? 25 : 18) * scale * u;
      for (const p of placed) {
        if (Math.abs(x - p.x) < width * .88 && y > p.y - p.h && y - occupied < p.y) y = p.y - p.h;
      }
      y = Math.max(y, minY);
      placed.push({ x, y, h: occupied });
      const dy = active ? Math.sin(time * 6) * 1.8 * scale * u : 0;
      this.qWormBars[i].update(L, x, y - 17 * scale * u, width, height,
        [color, active, hp, Math.round(ratio * 120), showValue, roast].join('|'), (g, cw, ch) => {
          g.scale(cw / 148, ch / 76);
          if (active) triangle(g, 74, 19, 15, Math.PI / 2, GOLD, '#062532', 6.3);
          const h = showValue ? 28 : 20;
          const by = 55 - h / 2;
          capsule(g, 13, by, 122, h, h / 2, '#091F29');
          if (ratio > 0) {
            g.save();
            box(g, 16, by + 3, 116, h - 6, (h - 6) / 2);
            g.clip();
            g.fillStyle = color;
            g.fillRect(16, by, 116 * ratio, h);
            g.fillStyle = 'rgba(255,255,255,.35)';
            g.fillRect(16, by + 3, 116 * ratio, 2.5);
            g.fillStyle = 'rgba(0,45,40,.24)';
            g.fillRect(16, by + h - 7, 116 * ratio, 4);
            g.restore();
          }
          if (showValue) {
            const value = String(hp) + (roast ? '%' : '');
            label(g, value, 74, 54, 21, '#091F29', 100, .29);
            label(g, value, 74, 54, 21, MILK, 100);
          }
        }, { offsetY: dy });
    }
  }

  private drawSheet(q: BrawlQuad, w: number, h: number, key: string, draw: (g: Ctx) => void) {
    const { vp, L } = this;
    // 单色半透明底只保留小纹理，在正交 UI 上铺满安全区外侧。
    this.qPauseScrim.update(L, vp.w / 2, vp.h / 2, 16, 16, 'sheet', g => {
      g.fillStyle = 'rgba(3,43,57,.35)';
      g.fillRect(0, 0, 16, 16);
    });
    this.qPauseScrim.mesh.scale.set(vp.w, vp.h, 1);
    q.place(L, vp, (W - w) / 2, (H - h) / 2, w, h, .5, .5, key, g => {
      capsule(g, 5, 14, w - 10, h - 18, 52, INK);
      capsule(g, 5, 4, w - 10, h - 19, 52, MILK, INK, 5);
      draw(g);
    });
  }

  private drawPause(online: boolean) {
    const music = this.actions.isMusicOn?.() ?? true;
    const sound = this.actions.isSfxOn?.() ?? true;
    const muted = this.lastCtrl?.emoteMuted;
    const quit = this.quitConfirmArmed;
    this.drawSheet(this.qPauseModal, 660, 468, [online, music, sound, quit, muted].join('|'), g => {
      label(g, online ? '对局进行中' : '暂停', 330, 64, 46);
      button(g, PAUSE_KEYS.resume, '继续游戏', GOLD, 40);
      button(g, PAUSE_KEYS.music, music ? '音乐 开' : '音乐 关', music ? '#CDECD9' : '#E6E8DE');
      button(g, PAUSE_KEYS.sound, sound ? '音效 开' : '音效 关', sound ? '#CDECD9' : '#E6E8DE');
      button(g, PAUSE_KEYS.restart, online ? (muted ? '解除屏蔽' : '屏蔽表情') : '重新开始');
      button(g, PAUSE_KEYS.quit, quit ? (online ? '确认认输' : '确认退出') :
        (online ? '认输' : '返回大厅'), quit ? CORAL : MILK);
    });
  }

  private drawRack(sim: Sim) {
    const items = rackItems(sim);
    const slots = items.map(w => ({
      w, left: sim.ammoLeft(sim.activeTeam, w), enabled: sim.canUse(sim.activeTeam, w),
    }));
    const signature = slots.map(s => [s.w, s.left, s.enabled].join(':')).join('|');
    this.drawSheet(this.qRackModal, RACK_W, rackHeight(items.length), signature + sim.weapon, g => {
      label(g, '背包', RACK_W / 2, 52, 44);
      g.save();
      g.translate(RACK_W - 61, 52);
      disc(g, 0, 0, 31, INK);
      g.rotate(Math.PI / 4);
      capsule(g, -18, -3, 36, 6, 3, MILK);
      capsule(g, -3, -18, 6, 36, 3, MILK);
      g.restore();
      slots.forEach(({ w, left, enabled }, i) => {
        const [x, y, width, height] = rackSlot(i);
        const picked = w === sim.weapon;
        const cx = x + width / 2;
        capsule(g, x, y, width, height, 25, picked ? GOLD : enabled ? '#E3F1EA' : '#EBE7DC',
          picked ? INK : '#C8D9CF', picked ? 4 : 2);
        drawWeaponIcon(g, w, cx, y + 54, 88, !enabled);
        label(g, SHORT_WEAPON_NAME[w], cx, y + 108, 24, enabled ? INK : '#7A8989', 156);
        if (left >= 0) {
          capsule(g, x + 118, y + 8, 46, 34, 17, enabled ? INK : '#7A8989');
          label(g, String(left), x + 141, y + 25, 23, MILK, 40);
        }
      });
    });
  }
}
