// 《嘎嘎乱炸》C1 荒野乱斗轻量竞技场风实战 HUD（WormHud · worm-17 手机触控与大尺寸弧形武器坞升级版）
// - 顶部中央：环形动态倒计时圆盘 + 双阵营圆形小队头像豆（阵亡灰化叠红叉）+ 半透明顺逆风流线胶囊
// - 左下 C1 圆形全向跟手摇杆：左右推控走位，上下推给镜头侦察偏向以观察周边战场（绝不误扰火炮仰角）
// - 右下 C1 青蓝发光弧形底坞：4 枚大尺寸高辨识度圆形武器球（86~96px 巨幅图标 + 底部弹药胶囊）+ 单键翠绿大圆钮【跳跃 · 双击空翻】
// - 宽屏手机视口提权（makeCombatViewport）：释放 16:9 / 20:9 横向余量，手机端触控热区整体放大 ~20%
import type { HeroId } from '../../core/worm/campaign';
import {
  CARD_COSTS,
  SIM_CFG,
  WEAPON_IDS,
  WEAPONS,
  type WeaponId,
} from '../../core/worm/data';
import {
  MUTATOR_TEXT,
  WEAPON_TEXT,
} from '../../core/worm/names';
import { V3 } from '../engine/world';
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
  drawBrawlIcon,
  drawBrawlProgressBar,
  drawBrawlText,
  drawDimmedBrawlIcon,
  drawHeroPortrait,
  drawSkewPanel,
  drawVectorChevron,
  drawVectorPauseBars,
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
}

export interface StickTouchState {
  id: number | null;
  ox: number;
  oy: number;
  x: number;
  y: number;
  fireDown: boolean;
  fireId: number | null;
}

const MAX_WORMS_UI = 12;
const DEFAULT_QUICK_WEAPONS: [WeaponId, WeaponId, WeaponId, WeaponId] = [
  'bazooka',
  'grenade',
  'banana',
  'bat',
];

const DUCK_PORTRAIT_FALLBACK: HeroId[] = [
  'snowball',
  'squeaky',
  'mallard',
  'chonker',
];

const SHORT_WEAPON_NAME: Record<WeaponId, string> = {
  bazooka: '火箭筒',
  grenade: '延时雷',
  banana: '香蕉弹',
  shotgun: '破墙铳',
  jetpack: '喷气包',
  dynamite: '大雷管',
  bat: '全垒棒',
  airstrike: '空投雨',
};

/** 局内战斗 HUD 专属宽屏视口：在 16:9 / 20:9 手机全面屏上利用横向余量将摇杆、武器球与跳跃键整体放大 ~20% */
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
  private qTopBar: BrawlQuad;
  private qMutPill: BrawlQuad;

  private qDockArc: BrawlQuad;
  private qCards: [BrawlQuad, BrawlQuad, BrawlQuad, BrawlQuad];
  private qSkipBtn: BrawlQuad;
  private qCrateBtn: BrawlQuad;
  private qOptBtn: BrawlQuad;
  private qRackModal: BrawlQuad;

  private qStick: BrawlQuad;
  private qJumpBtn: BrawlQuad;
  private qStartRing: BrawlQuad;
  private qCancelZone: BrawlQuad;

  private qSlingTag: BrawlQuad;
  private qImpactEdge: BrawlQuad;
  private qCoachmark: BrawlQuad;
  private qPauseScrim: BrawlQuad;
  private qPauseModal: BrawlQuad;
  private qWormBars: BrawlQuad[] = [];

  private jumpPid: number | null = null;
  private lastJumpTapMs = -9999;
  private flipFlashUntil = 0;
  private spySp = new Spring(320, 18);
  private homeSp = new Spring(320, 18);
  private cardSp = [new Spring(330, 18), new Spring(330, 18), new Spring(330, 18), new Spring(330, 18)];
  private skipSp = new Spring(320, 18);
  private crateSp = new Spring(300, 18);
  private optSp = new Spring(320, 18);
  private rackSp = new Spring(280, 19);
  private jumpSp = new Spring(340, 17);
  private cancelSp = new Spring(320, 18);

  private shownQuickSlots: WeaponId[] = [...DEFAULT_QUICK_WEAPONS];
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
    this.qTopBar = new BrawlQuad(host, 24);
    this.qMutPill = new BrawlQuad(host, 23);

    this.qDockArc = new BrawlQuad(host, 23);
    this.qCards = [
      new BrawlQuad(host, 26),
      new BrawlQuad(host, 25),
      new BrawlQuad(host, 25),
      new BrawlQuad(host, 25),
    ];
    this.qSkipBtn = new BrawlQuad(host, 25);
    this.qCrateBtn = new BrawlQuad(host, 25);
    this.qOptBtn = new BrawlQuad(host, 27);
    this.qRackModal = new BrawlQuad(host, 30);

    this.qStick = new BrawlQuad(host, 24);
    this.qJumpBtn = new BrawlQuad(host, 26);
    this.qCancelZone = new BrawlQuad(host, 28);

    this.qPauseScrim = new BrawlQuad(host, 32);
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
      this.qTopBar,
      this.qMutPill,
      this.qDockArc,
      ...this.qCards,
      this.qSkipBtn,
      this.qCrateBtn,
      this.qOptBtn,
      this.qRackModal,
      this.qStick,
      this.qJumpBtn,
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

  layout(w: number, h: number): void {
    this.vp = makeCombatViewport(w, h);
    const stickRect = mapDesignRect(this.vp, 46, 764, 228, 228, 0, 1);
    this.stickSize = Math.max(88, Math.round(172 * this.vp.u));
    this.stickHome = {
      x: Math.round(stickRect.cx),
      y: Math.round(stickRect.cy),
    };
  }

  /** 起拉点内圈【✕ 收手圈】取消半径（屏幕像素） */
  innerCancelRadius(): number {
    return Math.max(24, Math.round(34 * this.vp.u));
  }

  /** 检测拖拽手指是否滑入了右上角醒目红靶【✕ 拖至此处取消】区域 */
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
        st.fireDown = false;
        st.fireId = null;
        used = true;
      }
      if (this.jumpPid === id) {
        this.jumpPid = null;
        used = true;
      }
      return used;
    }

    if (!this.on) return false;

    if (this.paused) {
      if (type !== 'down') return true;
      if (this.qPauseModal.hit(x, y)) {
        const u = this.vp.u;
        const lx = (x - (this.qPauseModal.cx - this.qPauseModal.w * 0.5)) / Math.max(0.01, u);
        const ly = (y - (this.qPauseModal.cy - this.qPauseModal.h * 0.5)) / Math.max(0.01, u);
        if (ly >= 112 && ly <= 204) {
          this.quitConfirmArmed = false;
          this.actions.onResumeBattle?.();
        } else if (ly >= 220 && ly <= 308) {
          this.quitConfirmArmed = false;
          if (lx < 350) this.actions.onToggleMusic?.();
          else this.actions.onToggleSfx?.();
        } else if (ly >= 324 && ly <= 424) {
          if (lx < 350) {
            this.quitConfirmArmed = false;
            this.actions.onRestartBattle?.();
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

    if (type === 'move') {
      if (st.id !== null && st.id === id) {
        st.x = x;
        st.y = y;
        return true;
      }
      if ((st.fireId !== null && st.fireId === id && st.fireDown) || (this.jumpPid !== null && this.jumpPid === id)) {
        return true;
      }
      return false;
    }

    if (type !== 'down') return false;

    const sim = this.lastSim;
    const moveStyle = sim?.moveStyle ?? 'walk';
    const playRule = sim?.playRule ?? 'classic';

    if (this.crateOpen && this.qRackModal.hit(x, y)) {
      const rx0 = this.qRackModal.cx - this.qRackModal.w * 0.46;
      const rx1 = this.qRackModal.cx + this.qRackModal.w * 0.46;
      const ry0 = this.qRackModal.cy - this.qRackModal.h * 0.36;
      const ry1 = this.qRackModal.cy + this.qRackModal.h * 0.44;
      if (x >= rx0 && x <= rx1 && y >= ry0 && y <= ry1) {
        const col = Math.max(0, Math.min(3, Math.floor(((x - rx0) / (rx1 - rx0)) * 4)));
        const row = y < (ry0 + ry1) * 0.5 ? 0 : 1;
        const picked = WEAPON_IDS[row * 4 + col];
        if (!sim || sim.canUse(sim.activeTeam, picked)) {
          this.actions.onSelectWeapon?.(picked);
          this.toggleCrate(false);
        }
      } else {
        this.toggleCrate(false);
      }
      return true;
    }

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
    if (this.qMutPill.hit(x, y) && sim && sim.mutators.size > 0 && !sim.stage) {
      this.actions.onOpenSlot?.();
      return true;
    }

    // 单键【跳跃 · 双击空翻】：圆心半径精确命中判定
    if (!this.overviewOn && this.qJumpBtn.mesh.visible) {
      const jDist = Math.hypot(x - this.qJumpBtn.cx, y - this.qJumpBtn.cy);
      if (jDist <= 86 * this.vp.u) {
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

    if (this.qOptBtn.hit(x, y, 6)) {
      this.optSp.kick(12);
      this.actions.onCycleOption?.();
      return true;
    }

    // 4 枚大号圆形武器选择球（圆形欧氏距离判定，防方框死角误抢且点击超灵敏）
    for (let i = 0; i < 4; i++) {
      const cardQ = this.qCards[i];
      if (!cardQ.mesh.visible) continue;
      if (Math.hypot(x - cardQ.cx, y - cardQ.cy) <= 72 * this.vp.u) {
        this.cardSp[i].kick(12);
        if (playRule === 'cards') {
          if (sim && i < sim.cardHand.length) {
            this.actions.onPickCard?.(i);
          }
        } else {
          const wid = this.shownQuickSlots[i];
          if (wid && (!sim || sim.canUse(sim.activeTeam, wid))) {
            this.actions.onSelectWeapon?.(wid);
          }
        }
        return true;
      }
    }

    if (this.qCrateBtn.hit(x, y, 6)) {
      this.toggleCrate();
      return true;
    }
    if (this.qSkipBtn.hit(x, y, 6)) {
      this.skipSp.kick(12);
      this.actions.onEndTurn?.();
      return true;
    }

    // 左下 C1 圆形全向跟手摇杆：无条件接管新手指（彻底根治旧 ID 死锁与负值 ID 失灵！）
    if (!this.overviewOn && moveStyle !== 'sling') {
      const cx = this.qStick.mesh.visible ? this.qStick.cx : this.stickHome.x;
      const cy = this.qStick.mesh.visible ? this.qStick.cy : this.stickHome.y;
      const hitR = Math.max(64, 132 * this.vp.u);
      if (Math.hypot(x - cx, y - cy) <= hitR) {
        st.id = id;
        st.ox = cx;
        st.oy = cy;
        // 轻点圆盘左/右半区即给温和初速度（防站在悬崖边点不动），拖动时连续映射
        const dx0 = x - cx;
        const dy0 = y - cy;
        const minNudge = Math.max(8, this.stickSize * 0.14);
        st.x = Math.abs(dx0) > 6 && Math.abs(dx0) < minNudge ? cx + Math.sign(dx0) * minNudge : x;
        st.y = Math.abs(dy0) > 8 && Math.abs(dy0) < minNudge ? cy + Math.sign(dy0) * minNudge : y;
        return true;
      }
    }

    return false;
  }

  // ================================================================ 每帧绘制（C1 轻量竞技场 HUD + 圆形摇杆 + 大号弧形武器坞）

  draw(
    sim: Sim,
    dt: number,
    time: number,
    ctrl: {
      stickX: number;
      stickY: number;
      fireDown: boolean;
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
    if (!this.on || sim.phase === 'over') {
      this.hideAll();
      return;
    }
    this.hideAll();

    const L = this.L;
    const vp = this.vp;
    const u = vp.u;
    const assetVer = getBrawlAssetVer();

    // 1. 左上：C1 极简双圆形竞技场战术钮（【暂停】 + 【全岛远景】）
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

    // 2. 顶部中央：C1 环形动态倒计时盘 + 两侧圆形鹅鸭头像豆 + 顺逆风流线轻胶囊
    const ducks = sim.worms.filter(w => w.team === 0);
    const geese = sim.worms.filter(w => w.team === 1);
    const timerSec = Math.max(0, Math.ceil(sim.turnTimer));
    const maxTurnSec = sim.phase === 'retreat' ? 4 : Math.max(10, SIM_CFG.turnSec);
    const timerStep = Math.round(Math.max(0, Math.min(1, sim.turnTimer / maxTurnSec)) * 24);
    const urgent = (sim.phase === 'turn' || sim.phase === 'retreat') && timerSec <= 5;
    const windVal = Math.round(Math.abs(sim.wind) * 10) / 10;
    const actFacing = sim.activeWorm?.facing ?? 1;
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
      `c1Top|${assetVer}|${teamStateSig}|${timerSec}|${timerStep}|${urgent}|${sim.phase}|${windDirWord}|${windSign}|${windStrong}|${windVal.toFixed(1)}`,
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
          sim.phase === 'retreat'
            ? '#ff9838'
            : urgent
              ? '#ff4742'
              : frac > 0.45
                ? '#36f3ff'
                : '#ffd633';
        ctx.stroke();

        drawBrawlText(ctx, `${timerSec}`, cx, cy + 2, {
          size: 36,
          color: urgent ? '#ffef7a' : '#ffffff',
          strokeW: 7.5,
        });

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

    // 3. 右下角：C1 青蓝发光弧形底坞 + 4 枚大尺寸高辨识度武器球 + 右下翠绿【跳跃 · 双击空翻】大圆钮！
    this.qDockArc.place(
      L,
      vp,
      604,
      798,
      1020,
      236,
      1,
      1,
      'c1DockArcV17b',
      (ctx, dw, dh) => {
        ctx.save();
        // 半透明海蓝竞技场流线弧形托盘底座（复刻 C1 原画右下角光弧！）
        ctx.beginPath();
        ctx.moveTo(42, dh);
        ctx.quadraticCurveTo(186, 56, dw, 28);
        ctx.lineTo(dw, dh);
        ctx.closePath();
        const dg = ctx.createLinearGradient(0, 36, 0, dh);
        dg.addColorStop(0, 'rgba(18, 86, 178, 0.44)');
        dg.addColorStop(1, 'rgba(8, 28, 68, 0.68)');
        ctx.fillStyle = dg;
        ctx.fill();

        // 顶部发光青色光带弧边
        ctx.beginPath();
        ctx.moveTo(42, dh);
        ctx.quadraticCurveTo(186, 56, dw, 28);
        ctx.lineWidth = 3.2;
        ctx.strokeStyle = 'rgba(106, 232, 255, 0.68)';
        ctx.stroke();
        ctx.restore();
      },
    );

    const curW = sim.weapon;
    let slots: WeaponId[];
    if (sim.playRule === 'cards') {
      slots = [0, 1, 2, 3].map(i => sim.cardHand[i] ?? 'bazooka');
    } else if (sim.stage) {
      const stagePool = [...sim.stage.unlockedWeapons];
      for (const fallbackW of ['grenade', 'banana', 'shotgun', 'bat'] as WeaponId[]) {
        if (stagePool.length >= 4) break;
        if (!stagePool.includes(fallbackW)) stagePool.push(fallbackW);
      }
      slots = stagePool.slice(0, 4);
    } else {
      slots = [...DEFAULT_QUICK_WEAPONS];
    }
    if (sim.playRule !== 'cards' && !slots.includes(curW)) {
      slots[3] = curW;
    }
    this.shownQuickSlots = slots;

    // 4 枚大号 C1 圆形武器球沿舒展弧线上升排列（r = 60~65，图标 86~94px，面积较上版放大 >2 倍！）
    const slotBaseY = [858, 846, 836, 828];
    for (let i = 0; i < 4; i++) {
      const wid = slots[i];
      const hasCard = sim.playRule !== 'cards' || i < sim.cardHand.length;
      if (!hasCard) continue;

      const selected = wid === curW;
      const ammo = sim.ammoLeft(sim.activeTeam, wid);
      const infinite = WEAPONS[wid].ammo < 0 || ammo < 0;
      const cost = CARD_COSTS[wid] ?? 1;
      const usable =
        sim.playRule === 'cards'
          ? sim.cardMana >= cost
          : sim.canUse(sim.activeTeam, wid) && (infinite || ammo > 0);
      const cPress = this.cardSp[i].step(0, dt);

      this.qCards[i].mesh.renderOrder = selected ? 27 : 25;
      this.qCards[i].place(
        L,
        vp,
        744 + i * 138,
        selected ? slotBaseY[i] - 14 : slotBaseY[i],
        148,
        162,
        1,
        1,
        `c1WcV17_${i}|${assetVer}|${wid}|${selected}|${usable}|${infinite ? 'inf' : ammo}|${sim.playRule}|${cost}`,
        ctx => {
          const cx = 74;
          const cy = 74;
          const r = selected ? 63 : 58;

          drawArenaCircleBtn(
            ctx,
            cx,
            cy,
            r,
            !usable ? '#455066' : selected ? '#ffca28' : '#235ab0',
            !usable ? '#242b3b' : selected ? '#cc6e06' : '#0f2b5e',
            {
              rimCol: !usable
                ? 'rgba(160,175,200,0.28)'
                : selected
                  ? '#fff8b3'
                  : 'rgba(136, 214, 255, 0.65)',
              glowCol: selected ? '#ffe63b' : undefined,
              borderW: selected ? 5.2 : 4.4,
            },
          );

          // 巨幅高辨识度 3D 体素武器图标（一眼认枪！）
          const iconSz = selected ? 92 : 82;
          if (usable) {
            drawBrawlIcon(ctx, WEAPON_ICON_MAP[wid], cx, cy - 8, iconSz);
          } else {
            drawDimmedBrawlIcon(ctx, WEAPON_ICON_MAP[wid], cx, cy - 8, iconSz);
          }

          drawBrawlText(ctx, SHORT_WEAPON_NAME[wid], cx, cy + 28, {
            size: 20,
            color: '#ffffff',
            strokeW: 5.8,
            maxWidth: 108,
          });

          // 底部镶嵌高对比弹药胶囊角标（∞ / ×2 / 锁）
          const ammoTxt =
            !sim.canUse(sim.activeTeam, wid) && sim.playRule !== 'cards'
              ? '未解锁'
              : sim.playRule === 'cards'
                ? `${cost}费`
                : infinite
                  ? '∞'
                  : `×${Math.max(0, ammo)}`;
          const badgeW = ammoTxt.length >= 3 ? 68 : 52;
          ctx.beginPath();
          ctx.roundRect(cx - badgeW * 0.5, cy + 43, badgeW, 24, 12);
          ctx.fillStyle = selected ? '#542600' : 'rgba(7, 18, 42, 0.90)';
          ctx.fill();
          ctx.lineWidth = 2.6;
          ctx.strokeStyle = selected ? '#ffe94a' : BS_INK;
          ctx.stroke();

          drawBrawlText(ctx, ammoTxt, cx, cy + 55.5, {
            size: ammoTxt === '∞' ? 22 : 17,
            color: !usable ? '#a8b5cc' : selected ? '#fff68f' : '#d6f0ff',
            strokeW: 4.8,
          });
        },
        { scale: (selected ? 1.04 : 1) * (1 - cPress * 0.06), offsetY: cPress * 3 },
      );
    }

    // 3b. 武库圆钮（查看全部 8 件武器）+ 跳过胶囊
    if (sim.playRule !== 'cards') {
      const crPress = this.crateSp.step(this.crateOpen ? 0.16 : 0, dt);
      this.qCrateBtn.place(
        L,
        vp,
        636,
        896,
        104,
        112,
        1,
        1,
        `c1CrateV17|${assetVer}|${this.crateOpen}`,
        ctx => {
          drawArenaCircleBtn(
            ctx,
            52,
            50,
            41,
            this.crateOpen ? BS_YELLOW_TOP : '#2e5ca8',
            this.crateOpen ? BS_YELLOW_BOT : '#132d63',
            { rimCol: 'rgba(145, 212, 255, 0.55)' },
          );
          drawBrawlIcon(ctx, 'star_chest', 52, 44, 52);
          drawBrawlText(ctx, '武库', 52, 82, {
            size: 18,
            color: '#ffffff',
            strokeW: 5.2,
          });
        },
        { scale: 1 - crPress * 0.05 },
      );
    }

    const skipPress = this.skipSp.step(0, dt);
    this.qSkipBtn.place(
      L,
      vp,
      508,
      930,
      122,
      66,
      1,
      1,
      'c1SkipV17',
      ctx => {
        ctx.beginPath();
        ctx.roundRect(6, 8, 110, 48, 24);
        const sg = ctx.createLinearGradient(0, 8, 0, 56);
        sg.addColorStop(0, 'rgba(30, 86, 176, 0.88)');
        sg.addColorStop(1, 'rgba(13, 42, 98, 0.92)');
        ctx.fillStyle = sg;
        ctx.fill();
        ctx.lineWidth = 3.4;
        ctx.strokeStyle = BS_INK;
        ctx.stroke();
        drawBrawlText(ctx, '跳过', 48, 33, {
          size: 20,
          color: '#e8f4ff',
          strokeW: 5.2,
        });
        drawVectorChevron(ctx, 91, 32, 15, 'right', '#ffffff', true);
      },
      { scale: 1 - skipPress * 0.05 },
    );

    // 手雷引信秒数 / 空袭方向胶囊（精准悬浮在当前选中武器球正上方）
    if ((curW === 'grenade' || curW === 'airstrike') && !this.crateOpen) {
      const optPress = this.optSp.step(0, dt);
      const slotIdx = Math.max(0, slots.indexOf(curW));
      const optTxt =
        curW === 'grenade'
          ? `引信 ${Math.round(sim.grenadeFuse)}秒`
          : sim.strikeDir >= 0
            ? '向右轰炸'
            : '向左轰炸';
      this.qOptBtn.place(
        L,
        vp,
        734 + slotIdx * 138,
        slotBaseY[slotIdx] - 72,
        168,
        54,
        1,
        1,
        `c1OptV17|${optTxt}|${slotIdx}`,
        ctx => {
          ctx.beginPath();
          ctx.roundRect(6, 5, 156, 42, 21);
          const og = ctx.createLinearGradient(0, 5, 0, 47);
          og.addColorStop(0, BS_ORANGE_TOP);
          og.addColorStop(1, BS_ORANGE_BOT);
          ctx.fillStyle = og;
          ctx.fill();
          ctx.lineWidth = 3.6;
          ctx.strokeStyle = BS_INK;
          ctx.stroke();
          drawBrawlText(ctx, optTxt, 75, 27, {
            size: 19,
            color: '#ffffff',
            strokeW: 5.2,
          });
          drawVectorChevron(ctx, 140, 26, 14, 'right', '#fff5a8');
        },
        { scale: 1 - optPress * 0.05 },
      );
    }

    // 3c. 右下主拇指位：单键翠绿弹性大圆钮【跳跃 · 双击空翻】！
    if (!this.overviewOn) {
      const jPress = this.jumpSp.step(0, dt);
      const isFlipFlash = performance.now() < this.flipFlashUntil;
      const leapMode = sim.moveStyle === 'sling';
      const leapArmed = leapMode && sim.slingLeapArmed && sim.slingLeapsLeft > 0;

      this.qJumpBtn.place(
        L,
        vp,
        1304,
        818,
        204,
        190,
        1,
        1,
        `c1JumpV17|${leapMode}|${leapArmed}|${sim.slingLeapsLeft}|${isFlipFlash}`,
        ctx => {
          const cx = 102;
          const cy = 102;
          const r = 74;

          drawArenaCircleBtn(
            ctx,
            cx,
            cy,
            r,
            isFlipFlash ? BS_SKY_TOP : leapMode && !leapArmed ? '#3b6db5' : BS_GREEN_TOP,
            isFlipFlash ? BS_SKY_BOT : leapMode && !leapArmed ? '#1a3870' : BS_GREEN_BOT,
            {
              rimCol: isFlipFlash ? '#fff699' : 'rgba(195, 255, 185, 0.70)',
              glowCol: isFlipFlash ? '#ffe938' : undefined,
              borderW: 5.4,
            },
          );

          if (leapMode) {
            drawBrawlText(
              ctx,
              sim.slingLeapsLeft <= 0 ? '已飞跃' : leapArmed ? '飞跃中' : '飞跃',
              cx,
              cy,
              { size: 27, color: '#ffffff', strokeW: 6.8 },
            );
          } else {
            drawJumpVaultGlyph(ctx, cx, cy - 17, 1.05, isFlipFlash);
            drawBrawlText(ctx, isFlipFlash ? '后空翻!' : '跳跃', cx, cy + 25, {
              size: 29,
              color: '#ffffff',
              strokeW: 7.2,
            });

            ctx.beginPath();
            ctx.roundRect(cx - 52, 6, 104, 26, 13);
            ctx.fillStyle = 'rgba(10, 28, 56, 0.88)';
            ctx.fill();
            ctx.lineWidth = 2.6;
            ctx.strokeStyle = isFlipFlash ? '#ffe938' : 'rgba(140, 232, 255, 0.82)';
            ctx.stroke();
            drawBrawlText(ctx, '双击空翻', cx, 19.5, {
              size: 15,
              color: isFlipFlash ? '#ffe94a' : '#d8f6ff',
              strokeW: 4.2,
            });
          }
        },
        { scale: (isFlipFlash ? 1.06 : 1) * (1 - jPress * 0.06), offsetY: jPress * 3 },
      );
    }

    // 3d. 全武库展开弹窗
    const rackV = this.rackSp.step(this.crateOpen ? 1 : 0, dt);
    if (rackV > 0.04 && sim.playRule !== 'cards') {
      this.qRackModal.place(
        L,
        vp,
        820,
        432,
        684,
        368,
        1,
        1,
        `c1RackV17|${assetVer}|${curW}|${WEAPON_IDS.map(w => sim.ammoLeft(sim.activeTeam, w)).join(',')}`,
        ctx => {
          drawSkewPanel(ctx, 12, 10, 660, 338, {
            skew: -0.04,
            topCol: BS_NAVY_TOP,
            botCol: BS_NAVY_BOT,
            lipCol: BS_NAVY_LIP,
            lipH: 9,
            borderW: 5.0,
            radius: 14,
            bevel: 8,
          });
          drawBrawlText(ctx, `战术军火库 · 当前：${WEAPON_TEXT[curW].name}`, 342, 40, {
            size: 24,
            color: '#ffe94a',
            strokeW: 6.5,
          });

          const cellW = 148;
          const cellH = 128;
          for (let idx = 0; idx < WEAPON_IDS.length; idx++) {
            const wid = WEAPON_IDS[idx];
            const c = idx % 4;
            const r = Math.floor(idx / 4);
            const x0 = 32 + c * 156;
            const y0 = 68 + r * 136;
            const sel = wid === curW;
            const left = sim.ammoLeft(sim.activeTeam, wid);
            const inf = WEAPONS[wid].ammo < 0 || left < 0;
            const ok = sim.canUse(sim.activeTeam, wid) && (inf || left > 0);

            drawSkewPanel(ctx, x0, y0, cellW, cellH, {
              skew: -0.06,
              topCol: !ok ? '#3d465c' : sel ? BS_SKY_TOP : '#24488f',
              botCol: !ok ? '#252b3b' : sel ? BS_SKY_BOT : '#152c61',
              lipCol: '#0b1636',
              lipH: 5,
              borderW: 3.8,
              radius: 10,
              glowCol: sel ? '#ffe938' : undefined,
            });
            drawBrawlIcon(ctx, WEAPON_ICON_MAP[wid], x0 + cellW * 0.5, y0 + 50, 76);
            drawBrawlText(ctx, WEAPON_TEXT[wid].name, x0 + cellW * 0.5, y0 + 98, {
              size: 18,
              color: '#ffffff',
              maxWidth: cellW - 12,
            });
            drawBrawlText(
              ctx,
              !sim.canUse(sim.activeTeam, wid) ? '锁定' : inf ? '∞' : `×${Math.max(0, left)}`,
              x0 + cellW - 24,
              y0 + 22,
              {
                size: 17,
                color: '#ffe94a',
              },
            );
          }
        },
        { scale: Math.max(0.1, rackV) },
      );
    }

    // 4. 左下角：正统 C1 半透明青光圆形全向摇杆（左右控走位 · 上下推镜头观察周边战场！）
    if (!this.overviewOn && sim.moveStyle !== 'sling') {
      const sx = Math.max(-1, Math.min(1, ctrl.stickX));
      const sy = Math.max(-1, Math.min(1, ctrl.stickY));
      const mag = Math.hypot(sx, sy);
      const visX = mag > 1 ? sx / mag : sx;
      const visY = mag > 1 ? sy / mag : sy;
      const activeTouch = Math.abs(sx) > 0.06 || Math.abs(sy) > 0.06;

      this.qStick.place(
        L,
        vp,
        46,
        764,
        228,
        228,
        0,
        1,
        `c1CircleStick|${Math.round(visX * 12)}|${Math.round(visY * 12)}`,
        ctx => {
          const cx = 114;
          const cy = 112;
          const outerR = 86;

          // 外圈深海磨砂半透明圆盘（复刻 C1_A 左下圆摇杆质感）
          ctx.beginPath();
          ctx.arc(cx, cy + 4, outerR + 2, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(4, 12, 28, 0.36)';
          ctx.fill();

          ctx.beginPath();
          ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
          const rg = ctx.createRadialGradient(cx, cy - 22, 12, cx, cy, outerR);
          rg.addColorStop(0, 'rgba(24, 78, 138, 0.56)');
          rg.addColorStop(1, 'rgba(8, 26, 56, 0.74)');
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

          // 中心十字内环暗槽
          ctx.beginPath();
          ctx.arc(cx, cy, 42, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(120, 224, 255, 0.22)';
          ctx.lineWidth = 1.8;
          ctx.stroke();

          // 左右走位主箭头（高对比提示移动轴）+ 上下侦察视野微折角提示
          drawVectorChevron(ctx, cx - 64, cy, 20, 'left', sx < -0.08 ? '#6ef7ff' : 'rgba(220,245,255,0.82)');
          drawVectorChevron(ctx, cx + 64, cy, 20, 'right', sx > 0.08 ? '#6ef7ff' : 'rgba(220,245,255,0.82)');
          drawVectorChevron(ctx, cx, cy - 64, 14, 'up', sy > 0.08 ? '#ffe966' : 'rgba(180,228,255,0.48)');
          drawVectorChevron(ctx, cx, cy + 62, 14, 'down', sy < -0.08 ? '#ffe966' : 'rgba(180,228,255,0.48)');

          // 发光 3D 青色水晶球头（2D 全向顺滑跟手！）
          const knobX = cx + visX * 42;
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

          drawBrawlText(ctx, Math.abs(sy) > 0.35 && Math.abs(sx) < 0.2 ? '视野' : '移动', cx, cy + outerR - 14, {
            size: 18,
            color: Math.abs(sy) > 0.35 && Math.abs(sx) < 0.2 ? '#ffe966' : '#e4f8ff',
            strokeW: 5.0,
          });
        },
      );

      // 每帧实时锁准渲染圆心与半径，确保任意旋转/全面屏缩放下触控零偏差！
      this.stickHome.x = this.qStick.cx;
      this.stickHome.y = this.qStick.cy;
      this.stickSize = Math.max(88, Math.round(172 * u));
    }

    // 5. 拖拽瞄准态：C1 角色全息仰角量角器 + 内外双通道显性【拖动取消】！
    if (ctrl.sling?.active) {
      const aw = sim.activeWorm;
      const isCanceled = ctrl.sling.cancel;
      const cancelScale = this.cancelSp.step(isCanceled ? 1 : 0, dt);

      // 5a) 右上角醒目红叉取消靶区【✕ 拖至此处取消】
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
          ctx.roundRect(px - 6, py - 6, pw + 12, ph + 12, (ph + 12) * 0.5);
          ctx.strokeStyle = isCanceled ? 'rgba(255, 245, 160, 0.92)' : 'rgba(255, 92, 92, 0.58)';
          ctx.lineWidth = isCanceled ? 4.5 : 3.0;
          ctx.stroke();

          ctx.beginPath();
          ctx.roundRect(px, py, pw, ph, ph * 0.5);
          const rg = ctx.createLinearGradient(0, py, 0, py + ph);
          rg.addColorStop(0, isCanceled ? '#ff6a52' : BS_RED_TOP);
          rg.addColorStop(1, isCanceled ? '#d91622' : BS_RED_BOT);
          ctx.fillStyle = rg;
          ctx.fill();
          ctx.lineWidth = 4.2;
          ctx.strokeStyle = BS_INK;
          ctx.stroke();

          ctx.beginPath();
          ctx.roundRect(px + 3, py + 3, pw - 6, ph - 6, (ph - 6) * 0.5);
          ctx.lineWidth = 2.0;
          ctx.strokeStyle = 'rgba(255, 210, 210, 0.65)';
          ctx.stroke();

          drawVectorCross(ctx, px + 44, py + ph * 0.5, 13, '#ffffff', 5.2);
          drawBrawlText(
            ctx,
            isCanceled ? '松手取消发射!' : '拖至此处取消',
            px + 150,
            py + ph * 0.52,
            {
              size: isCanceled ? 22 : 21,
              color: isCanceled ? '#fff799' : '#ffffff',
              strokeW: 5.8,
            },
          );
        },
        { scale: pulse * (1 + cancelScale * 0.09) },
      );

      // 5b) 起拉点内圈【✕ 收手圈】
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
          const hot = isCanceled && !ctrl.sling?.cancelByZone;
          ctx.beginPath();
          ctx.arc(68, 68, 34, 0, Math.PI * 2);
          ctx.fillStyle = hot ? 'rgba(235, 38, 48, 0.45)' : 'rgba(12, 34, 68, 0.28)';
          ctx.fill();
          ctx.setLineDash([7, 5]);
          ctx.lineWidth = hot ? 3.8 : 2.6;
          ctx.strokeStyle = hot ? '#ff7066' : nearStart ? '#ff9e8a' : 'rgba(116, 228, 255, 0.72)';
          ctx.stroke();
          ctx.setLineDash([]);

          if (hot || nearStart) {
            drawVectorCross(ctx, 68, 68, 9, hot ? '#fff599' : '#ffd0c8', 3.8);
          } else {
            ctx.beginPath();
            ctx.arc(68, 68, 5.5, 0, Math.PI * 2);
            ctx.fillStyle = '#78f0ff';
            ctx.fill();
          }
          ctx.restore();
        },
      );

      // 5c) C1 全息仰角量角器 + 金色弧形力度槽
      if (!isCanceled && aw) {
        const centerUi = worldToUi(V3(aw.x, aw.y + 0.48 * (aw.bodyScale || 1), 0));
        if (centerUi.z < 1) {
          const facing = aw.facing;
          const deg = ctrl.sling.angleDeg;
          const pct = ctrl.sling.powerPct;
          const dw = 344;
          const dh = 320;
          this.qSlingTag.update(
            L,
            centerUi.x,
            centerUi.y,
            Math.round(dw * u),
            Math.round(dh * u),
            `c1HoloV17|${facing}|${deg}|${pct}|${ctrl.sling.fine}`,
            (ctx, cw, ch) => {
              ctx.save();
              ctx.scale(cw / dw, ch / dh);
              const ox = dw * 0.5;
              const oy = dh * 0.5;
              const rDial = 94;
              const rPow = 108;

              const toCanvasAng = (elevRad: number) =>
                facing > 0 ? -elevRad : Math.PI + elevRad;

              const aMin = toCanvasAng(-1.22);
              const aMax = toCanvasAng(1.48);
              const aZero = toCanvasAng(0);
              const aCur = toCanvasAng((deg * Math.PI) / 180);

              ctx.beginPath();
              ctx.arc(ox, oy, rDial, Math.min(aMin, aMax), Math.max(aMin, aMax));
              ctx.strokeStyle = 'rgba(72, 232, 255, 0.42)';
              ctx.lineWidth = 2.2;
              ctx.stroke();

              ctx.beginPath();
              ctx.arc(ox, oy, rDial * 0.62, Math.min(aMin, aMax), Math.max(aMin, aMax));
              ctx.strokeStyle = 'rgba(72, 232, 255, 0.22)';
              ctx.lineWidth = 1.5;
              ctx.stroke();

              for (let d = -60; d <= 75; d += 15) {
                const ar = toCanvasAng((d * Math.PI) / 180);
                const r0 = d % 30 === 0 ? rDial - 11 : rDial - 6;
                ctx.beginPath();
                ctx.moveTo(ox + Math.cos(ar) * r0, oy + Math.sin(ar) * r0);
                ctx.lineTo(ox + Math.cos(ar) * rDial, oy + Math.sin(ar) * rDial);
                ctx.strokeStyle = d === 0 ? 'rgba(255,255,255,0.65)' : 'rgba(92, 238, 255, 0.45)';
                ctx.lineWidth = d === 0 ? 2.2 : 1.5;
                ctx.stroke();
              }

              ctx.beginPath();
              ctx.moveTo(ox, oy);
              const anticlock = facing > 0 ? deg >= 0 : deg < 0;
              ctx.arc(ox, oy, rDial, aZero, aCur, anticlock);
              ctx.closePath();
              ctx.fillStyle = 'rgba(56, 224, 255, 0.20)';
              ctx.fill();

              ctx.save();
              ctx.setLineDash([5, 4]);
              ctx.beginPath();
              ctx.moveTo(ox, oy);
              ctx.lineTo(ox + Math.cos(aZero) * rDial, oy + Math.sin(aZero) * rDial);
              ctx.strokeStyle = 'rgba(160, 244, 255, 0.65)';
              ctx.lineWidth = 2;
              ctx.stroke();
              ctx.restore();

              ctx.beginPath();
              ctx.moveTo(ox + Math.cos(aCur) * 20, oy + Math.sin(aCur) * 20);
              ctx.lineTo(ox + Math.cos(aCur) * rDial, oy + Math.sin(aCur) * rDial);
              ctx.strokeStyle = '#ffd93b';
              ctx.lineWidth = 3.2;
              ctx.stroke();

              const powSpan = 1.45;
              const pStart = toCanvasAng(-0.42);
              const pFull = toCanvasAng(-0.42 + powSpan);
              const pEnd = toCanvasAng(-0.42 + powSpan * (pct / 100));
              const pCCW = facing > 0;

              ctx.beginPath();
              ctx.arc(ox, oy, rPow, pStart, pFull, pCCW);
              ctx.strokeStyle = 'rgba(8, 20, 44, 0.58)';
              ctx.lineWidth = 10;
              ctx.lineCap = 'round';
              ctx.stroke();

              ctx.beginPath();
              ctx.arc(ox, oy, rPow, pStart, pEnd, pCCW);
              ctx.strokeStyle = pct >= 85 ? '#ff9f2e' : '#ffd938';
              ctx.lineWidth = 7.5;
              ctx.lineCap = 'round';
              ctx.stroke();

              const midAng = toCanvasAng(((deg * 0.55) * Math.PI) / 180);
              const degX = ox + Math.cos(midAng) * 60;
              const degY = oy + Math.sin(midAng) * 60;
              drawBrawlText(ctx, `${deg}°`, degX, degY, {
                size: 22,
                color: '#ffffff',
                strokeW: 5.5,
              });

              const powLabelAng = toCanvasAng(0.22);
              const powX = ox + Math.cos(powLabelAng) * (rPow + 32);
              const powY = oy + Math.sin(powLabelAng) * (rPow + 24);
              drawBrawlText(ctx, `${ctrl.sling?.fine ? '微' : ''}${pct}%`, powX, powY, {
                size: 21,
                color: '#ffe94a',
                strokeW: 5.5,
              });

              ctx.restore();
            },
          );
        }
      }

      // 5d) 离屏预测落点胶囊
      if (!isCanceled && aw && WEAPONS[sim.weapon].charge) {
        const arc = sim.previewFullArc(Math.max(0.1, sim.charge), 5.4, 0.04);
        const endPt = arc.pts.length > 0 ? arc.pts[arc.pts.length - 1] : null;
        if (endPt) {
          const endUi = worldToUi(V3(endPt.x, endPt.y, 0));
          const isOut =
            endUi.z >= 1 ||
            endUi.x < 32 * u ||
            endUi.x > vp.w - 32 * u ||
            endUi.y < 32 * u ||
            endUi.y > vp.h - 210 * u;
          if (isOut) {
            const distM = Math.max(1, Math.round(Math.hypot(endPt.x - aw.x, endPt.y - aw.y)));
            const onRight = endPt.x >= aw.x;
            const ex = Math.max(
              104 * u,
              Math.min(vp.w - 104 * u, endUi.z < 1 ? endUi.x : onRight ? vp.w - 104 * u : 104 * u),
            );
            const ey = Math.max(176 * u, Math.min(vp.h - 230 * u, endUi.z < 1 ? endUi.y : 210 * u));
            this.qImpactEdge.update(
              L,
              ex,
              ey,
              Math.round(168 * u),
              Math.round(48 * u),
              `c1ImpEdge|${assetVer}|${distM}|${onRight}`,
              (ctx, cw, ch) => {
                ctx.save();
                ctx.scale(cw / 168, ch / 48);
                ctx.beginPath();
                ctx.roundRect(6, 5, 156, 38, 19);
                ctx.fillStyle = 'rgba(245, 172, 22, 0.92)';
                ctx.fill();
                ctx.lineWidth = 3.4;
                ctx.strokeStyle = BS_INK;
                ctx.stroke();
                drawBrawlIcon(ctx, 'stat_burst', 28, 24, 28);
                drawBrawlText(ctx, `落点 ${distM}m`, 88, 25, {
                  size: 18,
                  color: '#ffffff',
                  strokeW: 5,
                });
                drawVectorChevron(ctx, 144, 24, 14, onRight ? 'right' : 'left', '#ffffff');
                ctx.restore();
              },
            );
          }
        }
      }
    } else if (this.showTutorial && sim.phase === 'turn' && sim.activeTeam === 0 && !this.paused) {
      const bob = Math.sin(time * 5.2) * 4;
      this.qCoachmark.place(
        L,
        vp,
        458,
        756,
        620,
        64,
        0.5,
        1,
        'c1CoachV17',
        ctx => {
          ctx.beginPath();
          ctx.roundRect(8, 8, 604, 48, 24);
          ctx.fillStyle = 'rgba(16, 48, 112, 0.86)';
          ctx.fill();
          ctx.lineWidth = 3.2;
          ctx.strokeStyle = '#ffe94a';
          ctx.stroke();
          drawBrawlText(ctx, '左摇杆移动/观察 · 右下跳跃(双击空翻) · 拖拽屏幕开炮', 310, 33, {
            size: 20,
            color: '#fff7b8',
            strokeW: 5.5,
            maxWidth: 576,
          });
        },
        { offsetY: bob },
      );
    }

    // 6. 世界角色头顶：C1 无重框轻量四格血条 + 离屏敌情红胶囊
    this.drawWormBrawlBars(sim, u, time, assetVer, !!(ctrl.sling?.active && !ctrl.sling.cancel));

    // 7. 真实战术暂停弹窗
    if (this.paused) {
      this.drawPauseModal(u, assetVer);
    } else {
      this.quitConfirmArmed = false;
    }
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
    // 暂停弹窗使用标准视口以确保在大倍率宽屏下上下绝不溢出
    const baseVp = makeUiViewport(this.vp.w, this.vp.h);
    const musicOn = this.actions.isMusicOn ? this.actions.isMusicOn() : true;
    const sfxOn = this.actions.isSfxOn ? this.actions.isSfxOn() : true;

    this.qPauseScrim.place(
      L,
      baseVp,
      -80,
      -40,
      DESIGN_W + 160,
      DESIGN_H + 80,
      0.5,
      0.5,
      'pauseScrim',
      (ctx, dw, dh) => {
        ctx.fillStyle = 'rgba(5, 10, 26, 0.72)';
        ctx.fillRect(0, 0, dw, dh);
      },
    );

    this.qPauseModal.place(
      L,
      baseVp,
      418,
      272,
      700,
      468,
      0.5,
      0.5,
      `pauseModv6|${assetVer}|${musicOn}|${sfxOn}|${this.quitConfirmArmed}`,
      ctx => {
        drawSkewPanel(ctx, 18, 36, 664, 408, {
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
        drawBrawlText(ctx, '战术暂停', 350, 45, {
          size: 40,
          color: '#ffe94a',
          botColor: '#ffffff',
          strokeW: 10,
        });

        drawSkewPanel(ctx, 64, 114, 572, 82, {
          skew: -0.14,
          topCol: BS_GREEN_TOP,
          botCol: BS_GREEN_BOT,
          lipCol: BS_GREEN_LIP,
          lipH: 9,
          borderW: 4.8,
          bevel: 8,
        });
        drawBrawlText(ctx, '继续战斗', 350, 155, {
          size: 34,
          color: '#ffffff',
          strokeW: 8.5,
        });

        drawSkewPanel(ctx, 64, 222, 276, 78, {
          skew: -0.14,
          topCol: musicOn ? BS_PURPLE_TOP : '#495673',
          botCol: musicOn ? BS_PURPLE_BOT : '#2c354a',
          lipCol: '#171d2b',
          lipH: 7,
          borderW: 4.5,
          bevel: 6,
        });
        ctx.save();
        ctx.translate(108, 261);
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
        drawBrawlText(ctx, `音乐: ${musicOn ? '开' : '关'}`, 222, 261, {
          size: 26,
          color: '#ffffff',
          strokeW: 6.5,
        });

        drawSkewPanel(ctx, 360, 222, 276, 78, {
          skew: -0.14,
          topCol: sfxOn ? BS_PURPLE_TOP : '#495673',
          botCol: sfxOn ? BS_PURPLE_BOT : '#2c354a',
          lipCol: '#171d2b',
          lipH: 7,
          borderW: 4.5,
          bevel: 6,
        });
        drawBrawlIcon(ctx, sfxOn ? 'sound_on' : 'sound_off', 410, 261, 48);
        drawBrawlText(ctx, `音效: ${sfxOn ? '开' : '关'}`, 518, 261, {
          size: 26,
          color: '#ffffff',
          strokeW: 6.5,
        });

        drawSkewPanel(ctx, 64, 326, 276, 84, {
          skew: -0.14,
          topCol: BS_SKY_TOP,
          botCol: BS_SKY_BOT,
          lipCol: BS_SKY_LIP,
          lipH: 8,
          borderW: 4.6,
          bevel: 7,
        });
        drawBrawlText(ctx, '重开本关', 202, 368, {
          size: 29,
          color: '#ffffff',
          strokeW: 7.5,
        });

        drawSkewPanel(ctx, 360, 326, 276, 84, {
          skew: -0.14,
          topCol: this.quitConfirmArmed ? '#ff881c' : BS_RED_TOP,
          botCol: this.quitConfirmArmed ? '#d43608' : BS_RED_BOT,
          lipCol: BS_RED_LIP,
          lipH: 8,
          borderW: 4.6,
          bevel: 7,
          glowCol: this.quitConfirmArmed ? '#ffe938' : undefined,
        });
        drawBrawlText(ctx, this.quitConfirmArmed ? '再点确认退局!' : '退回大厅', 498, 368, {
          size: this.quitConfirmArmed ? 25 : 29,
          color: this.quitConfirmArmed ? '#fff480' : '#ffffff',
          strokeW: 7.5,
        });
      },
    );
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

    for (let i = 0; i < MAX_WORMS_UI; i++) {
      const w: Worm | undefined = sim.worms[i];
      if (!w || !w.alive) continue;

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
      const wBox = Math.round(dw * u * barScale);
      const hBox = Math.round(dh * u * barScale);

      const occludedByTray =
        !this.overviewOn &&
        headTopP.x > this.vp.w * 0.44 &&
        footP.y > this.vp.h - 210 * u;
      const offScreen =
        headTopP.z >= 1 ||
        headTopP.x < 16 * u ||
        headTopP.x > this.vp.w - 16 * u ||
        headTopP.y < 16 * u ||
        headTopP.y > this.vp.h - 16 * u ||
        occludedByTray;

      if (offScreen) {
        if (w.team === 1) {
          const distM = actW ? Math.max(1, Math.round(Math.hypot(w.x - actW.x, w.y - actW.y))) : 15;
          const onRight = !actW || w.x >= actW.x;
          const edgeX = onRight ? this.vp.w - 84 * u : 84 * u;
          const maxEdgeY = onRight ? this.vp.h - 252 * u : this.vp.h - 246 * u;
          let edgeY = Math.max(168 * u, Math.min(maxEdgeY, headTopP.y));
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
            `c1OffFoe_${w.id}|${assetVer}|${distM}|${onRight}`,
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

              drawBrawlIcon(ctx, w.isBoss ? 'crown' : 'crest_goose', onRight ? 30 : 126, 26, 36);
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
      const maxPy = !this.overviewOn && px > this.vp.w * 0.44 ? this.vp.h - 224 * u : this.vp.h - 140 * u;
      const holoLift = isAct && aimingHoloActive ? 62 * u : 0;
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
        wBox,
        hBox,
        `c1Wb|${assetVer}|${w.id}|${w.team}|${w.isBoss}|${isAct}|${isSmash}|${hpInt}`,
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

          const fTop = isSmash ? '#ff9d2e' : w.team === 0 ? '#62fa57' : '#ff594d';
          const fBot = isSmash ? '#d9480f' : w.team === 0 ? '#18bf2c' : '#c9161e';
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
        { offsetY: arrowBob * u },
      );
    }
  }

  dispose(): void {
    for (const q of this.allQuads()) q.dispose();
  }
}
