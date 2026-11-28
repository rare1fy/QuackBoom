// 《嘎嘎乱炸》B5 荒野乱斗（Brawl Stars）1536×1024 像素级对位实战 HUD（WormHud）
// - 零系统 Emoji：采用高精矢量/体素图标（timer_clock / binoculars / 双竖杠暂停 / 折角箭头）
// - 清晰敌我识别：我方肥鸭帮荒野翠绿血条 + 鸭盔小章 vs 敌方恶鹅帮珊瑚红血条 + 鹅冠小章 + 当前回合弹跳金三角指示标
// - 无遮挡读数签：拉弓仰角力度签置于角色脚下安全带，绝不遮挡角色与皮筋
// - 真实暂停弹窗与首回合拉弓引导：支持继续战斗 / 音乐开关 / 音效开关 / 重开本关 / 退回大厅
import {
  CARD_COSTS,
  SIM_CFG,
  WEAPON_IDS,
  WEAPONS,
  type WeaponId,
} from '../../core/worm/data';
import {
  MUTATOR_TEXT,
  TEAM_NAMES,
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
  BS_ORANGE_LIP,
  BS_ORANGE_TOP,
  BS_PURPLE_BOT,
  BS_PURPLE_LIP,
  BS_PURPLE_TOP,
  BS_RED_BOT,
  BS_RED_LIP,
  BS_RED_TOP,
  BS_SKY_BOT,
  BS_SKY_LIP,
  BS_SKY_TOP,
  BS_YELLOW_BOT,
  BS_YELLOW_LIP,
  BS_YELLOW_TOP,
  BrawlQuad,
  DESIGN_H,
  DESIGN_W,
  WEAPON_ICON_MAP,
  drawBrawlIcon,
  drawBrawlProgressBar,
  drawBrawlText,
  drawDimmedBrawlIcon,
  drawSkewBadge,
  drawSkewPanel,
  drawVectorChevron,
  drawVectorPauseBars,
  makeUiViewport,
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
  id: number;
  ox: number;
  oy: number;
  x: number;
  y: number;
  fireDown: boolean;
  fireId: number;
}

const MAX_WORMS_UI = 12;
const DEFAULT_QUICK_WEAPONS: [WeaponId, WeaponId, WeaponId, WeaponId] = [
  'bazooka',
  'banana',
  'shotgun',
  'jetpack',
];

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
  stickHome = { x: 96, y: 610 };
  stickSize = 112;

  private vp: UiViewport = makeUiViewport(1536, 1024);
  private actions: HudActions;
  private lastSim: Sim | null = null;

  private qSpyBtn: BrawlQuad;
  private qHomeBtn: BrawlQuad;
  private qTopBar: BrawlQuad;
  private qMutPill: BrawlQuad;

  private qCards: [BrawlQuad, BrawlQuad, BrawlQuad, BrawlQuad];
  private qSkipBtn: BrawlQuad;
  private qCrateBtn: BrawlQuad;
  private qOptBtn: BrawlQuad;
  private qRackModal: BrawlQuad;

  private qStick: BrawlQuad;
  private qJumpBtn: BrawlQuad;
  private qFlipBtn: BrawlQuad;
  private qFireBtn: BrawlQuad;

  private qSlingTag: BrawlQuad;
  private qImpactEdge: BrawlQuad;
  private qCoachmark: BrawlQuad;
  private qPauseScrim: BrawlQuad;
  private qPauseModal: BrawlQuad;
  private qWormBars: BrawlQuad[] = [];

  private jumpPid = -1;
  private flipPid = -1;
  private spySp = new Spring(320, 18);
  private homeSp = new Spring(320, 18);
  private cardSp = [new Spring(330, 18), new Spring(330, 18), new Spring(330, 18), new Spring(330, 18)];
  private skipSp = new Spring(320, 18);
  private crateSp = new Spring(300, 18);
  private optSp = new Spring(320, 18);
  private rackSp = new Spring(280, 19);
  private jumpSp = new Spring(320, 18);
  private flipSp = new Spring(320, 18);
  private fireSp = new Spring(310, 18);

  private shownQuickSlots: WeaponId[] = [...DEFAULT_QUICK_WEAPONS];
  private quitConfirmArmed = false;

  constructor(private L: UiLayer, actions: HudActions = {}) {
    this.actions = actions;
    const host = L.text.scene;

    for (let i = 0; i < MAX_WORMS_UI; i++) {
      this.qWormBars.push(new BrawlQuad(host, 15));
    }
    this.qSlingTag = new BrawlQuad(host, 20);
    this.qImpactEdge = new BrawlQuad(host, 22);
    this.qCoachmark = new BrawlQuad(host, 23);

    this.qSpyBtn = new BrawlQuad(host, 24);
    this.qHomeBtn = new BrawlQuad(host, 24);
    this.qTopBar = new BrawlQuad(host, 24);
    this.qMutPill = new BrawlQuad(host, 23);

    this.qCards = [
      new BrawlQuad(host, 26),
      new BrawlQuad(host, 25),
      new BrawlQuad(host, 25),
      new BrawlQuad(host, 25),
    ];
    this.qSkipBtn = new BrawlQuad(host, 25);
    this.qCrateBtn = new BrawlQuad(host, 25);
    this.qOptBtn = new BrawlQuad(host, 26);
    this.qRackModal = new BrawlQuad(host, 30);

    this.qStick = new BrawlQuad(host, 24);
    this.qJumpBtn = new BrawlQuad(host, 25);
    this.qFlipBtn = new BrawlQuad(host, 25);
    this.qFireBtn = new BrawlQuad(host, 25);

    this.qPauseScrim = new BrawlQuad(host, 32);
    this.qPauseModal = new BrawlQuad(host, 33);

    this.layout(1280, 720);
  }

  private allQuads(): BrawlQuad[] {
    return [
      ...this.qWormBars,
      this.qSlingTag,
      this.qImpactEdge,
      this.qCoachmark,
      this.qSpyBtn,
      this.qHomeBtn,
      this.qTopBar,
      this.qMutPill,
      ...this.qCards,
      this.qSkipBtn,
      this.qCrateBtn,
      this.qOptBtn,
      this.qRackModal,
      this.qStick,
      this.qJumpBtn,
      this.qFlipBtn,
      this.qFireBtn,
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
    this.vp = makeUiViewport(w, h);
    const u = this.vp.u;
    this.stickSize = Math.round(156 * u);
    this.stickHome = {
      x: Math.round(126 * u),
      y: Math.round(this.vp.h - 120 * u),
    };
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
        st.id = -1;
        st.x = st.ox;
        st.y = st.oy;
        used = true;
      }
      if (st.fireId === id) {
        st.fireDown = false;
        st.fireId = -1;
        used = true;
      }
      if (this.jumpPid === id) {
        this.jumpPid = -1;
        used = true;
      }
      if (this.flipPid === id) {
        this.flipPid = -1;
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
      if (st.id === id && st.id >= 0) {
        st.x = x;
        st.y = y;
        return true;
      }
      if ((st.fireId === id && st.fireDown) || this.jumpPid === id || this.flipPid === id) {
        return true;
      }
      return false;
    }

    if (type !== 'down') return false;

    const sim = this.lastSim;
    const moveStyle = sim?.moveStyle ?? 'tap';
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

    if (this.qSpyBtn.hit(x, y)) {
      this.spySp.kick(12);
      const prev = this.overviewOn;
      this.actions.onToggleOverview?.();
      if (this.overviewOn === prev) this.overviewOn = !prev;
      return true;
    }
    if (this.qHomeBtn.hit(x, y)) {
      this.homeSp.kick(12);
      if (this.actions.onTogglePause) {
        this.actions.onTogglePause();
      } else {
        this.actions.onReturnLobby?.();
      }
      return true;
    }
    if (this.qMutPill.hit(x, y) && sim && sim.mutators.size > 0 && !sim.stage) {
      this.actions.onOpenSlot?.();
      return true;
    }

    for (let i = 0; i < 4; i++) {
      if (this.qCards[i].hit(x, y, 2)) {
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

    if (this.qSkipBtn.hit(x, y)) {
      this.skipSp.kick(12);
      this.actions.onEndTurn?.();
      return true;
    }
    if (this.qCrateBtn.hit(x, y)) {
      this.toggleCrate();
      return true;
    }
    if (this.qOptBtn.hit(x, y)) {
      this.optSp.kick(12);
      this.actions.onCycleOption?.();
      return true;
    }

    if (this.qFireBtn.hit(x, y)) {
      st.fireDown = true;
      st.fireId = id;
      this.fireSp.kick(10);
      return true;
    }
    if (this.qJumpBtn.hit(x, y)) {
      this.jumpSp.kick(12);
      if (moveStyle === 'sling') {
        this.actions.onToggleLeap?.();
      } else {
        this.jumpPid = id;
        this.actions.onJump?.();
      }
      return true;
    }
    if (this.qFlipBtn.hit(x, y)) {
      this.flipPid = id;
      this.flipSp.kick(12);
      this.actions.onBackflip?.();
      return true;
    }
    if (moveStyle === 'walk' && st.id < 0 && this.qStick.hit(x, y, 16)) {
      st.id = id;
      st.ox = this.stickHome.x;
      st.oy = this.stickHome.y;
      st.x = x;
      st.y = y;
      return true;
    }

    return false;
  }

  // ================================================================ 每帧绘制（1536×1024 原画量尺 + 9 锚点自适应）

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
        fine: boolean;
        startX: number;
        startY: number;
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

    // 1. 左上：【全岛远景】 + 【暂停】（矢量双竖杠，零系统 Emoji！）
    const spyPress = this.spySp.step(0, dt);
    this.qSpyBtn.place(
      L,
      vp,
      24,
      10,
      120,
      98,
      0,
      0,
      `spyB5v4|${this.overviewOn}`,
      ctx => {
        drawSkewPanel(ctx, 8, 6, 104, 78, {
          skew: -0.09,
          topCol: this.overviewOn ? BS_YELLOW_TOP : BS_BLUE_TOP,
          botCol: this.overviewOn ? BS_YELLOW_BOT : BS_BLUE_BOT,
          lipCol: this.overviewOn ? BS_YELLOW_LIP : BS_BLUE_LIP,
          lipH: 8,
          borderW: 4.8,
          radius: 12,
          bevel: 7,
        });
        drawBrawlIcon(ctx, 'binoculars', 60, 36, 54);
        drawBrawlText(ctx, this.overviewOn ? '返回近景' : '全岛远景', 60, 70, {
          size: 19,
          color: '#ffffff',
          strokeW: 5.5,
        });
      },
      { scale: 1 - spyPress * 0.05, offsetY: spyPress * 4 },
    );

    if (this.actions.onTogglePause || this.actions.onReturnLobby) {
      const homePress = this.homeSp.step(0, dt);
      this.qHomeBtn.place(
        L,
        vp,
        148,
        10,
        116,
        98,
        0,
        0,
        `pauseB5v4|${this.paused}`,
        ctx => {
          drawSkewPanel(ctx, 8, 6, 100, 78, {
            skew: -0.09,
            topCol: this.paused ? BS_YELLOW_TOP : BS_BLUE_TOP,
            botCol: this.paused ? BS_YELLOW_BOT : BS_BLUE_BOT,
            lipCol: this.paused ? BS_YELLOW_LIP : BS_BLUE_LIP,
            lipH: 8,
            borderW: 4.8,
            radius: 12,
            bevel: 7,
          });
          drawVectorPauseBars(ctx, 58, 33, 28, 28, '#ffffff');
          drawBrawlText(ctx, '暂停', 58, 70, {
            size: 20,
            color: '#ffffff',
            strokeW: 5.5,
          });
        },
        { scale: 1 - homePress * 0.05, offsetY: homePress * 4 },
      );
    }

    // 2. 顶部中央：双阵营破框徽章 + 专属银白计时秒表与相对朝向分段风力条
    const alive0 = sim.worms.filter(w => w.team === 0 && w.alive).length;
    const alive1 = sim.worms.filter(w => w.team === 1 && w.alive).length;
    const timerSec = Math.max(0, Math.ceil(sim.turnTimer));
    const urgent = (sim.phase === 'turn' || sim.phase === 'retreat') && timerSec <= 5;
    const windVal = Math.round(Math.abs(sim.wind) * 10) / 10;
    const actFacing = sim.activeWorm?.facing ?? 1;
    const relWind = sim.wind * actFacing;
    const windDirWord = Math.abs(sim.wind) < 0.08 ? '无风' : relWind > 0 ? '顺风' : '逆风';
    const windStrong = Math.abs(sim.wind) > 0.45;
    const windSign = Math.abs(sim.wind) < 0.08 ? 0 : sim.wind > 0 ? 1 : -1;
    const windPips = Math.min(5, Math.ceil((Math.abs(sim.wind) / Math.max(0.5, SIM_CFG.maxWind)) * 5));

    this.qTopBar.place(
      L,
      vp,
      326,
      4,
      920,
      102,
      0.5,
      0,
      `topB5v5|${alive0}|${alive1}|${timerSec}|${urgent}|${sim.phase}|${windDirWord}|${windStrong}|${windSign}|${windVal.toFixed(1)}|${sim.activeTeam}|${windPips}`,
      ctx => {
        drawSkewPanel(ctx, 294, 20, 346, 60, {
          skew: -0.16,
          topCol: urgent ? BS_RED_TOP : '#1e5ed4',
          botCol: urgent ? BS_RED_BOT : '#0e3282',
          lipCol: '#071947',
          lipH: 6,
          borderW: 4.6,
          radius: 10,
          bevel: 6,
        });
        drawBrawlIcon(ctx, 'timer_clock', 330, 50, 44);
        const phaseTxt = sim.phase === 'retreat' ? `撤离 ${timerSec}秒` : `${timerSec}秒`;
        drawBrawlText(ctx, phaseTxt, 392, 50, {
          size: 24,
          color: urgent ? '#fff280' : '#ffffff',
          strokeW: 6.5,
        });

        ctx.strokeStyle = 'rgba(255,255,255,0.32)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(448, 30);
        ctx.lineTo(440, 70);
        ctx.stroke();

        drawBrawlText(ctx, windDirWord, 486, 40, {
          size: 20,
          color: '#ffffff',
          strokeW: 5.5,
        });
        if (windSign !== 0) {
          drawVectorChevron(
            ctx,
            536,
            40,
            16,
            windSign > 0 ? 'right' : 'left',
            '#72f5ff',
            windStrong,
          );
        }
        drawBrawlText(ctx, windVal.toFixed(1), 584, 40, {
          size: 21,
          color: '#ffe94a',
          strokeW: 5.5,
        });

        // 5 格可视化分段风力能量槽（一眼看清风力强弱与吹向！）
        for (let pIdx = 0; pIdx < 5; pIdx++) {
          const lit = windSign !== 0 && pIdx < windPips;
          const px = windSign < 0 ? 598 - pIdx * 28 : 464 + pIdx * 28;
          ctx.fillStyle = lit ? (relWind > 0 ? '#65fa62' : '#ff7b52') : 'rgba(8,14,32,0.55)';
          ctx.fillRect(px, 58, 22, 8);
          ctx.strokeStyle = '#080c18';
          ctx.lineWidth = 1.6;
          ctx.strokeRect(px, 58, 22, 8);
        }

        // 左侧我方肥鸭帮（活力荒野绿底，与角色翠绿血条完全呼应！）
        drawSkewPanel(ctx, 14, 14, 274, 70, {
          skew: -0.16,
          topCol: BS_GREEN_TOP,
          botCol: BS_GREEN_BOT,
          lipCol: BS_GREEN_LIP,
          lipH: 7,
          borderW: 4.8,
          radius: 11,
          bevel: 7,
          glowCol: sim.activeTeam === 0 ? '#ffe938' : undefined,
        });
        drawBrawlIcon(ctx, 'crest_duck', 58, 48, 86);
        drawBrawlText(ctx, `${TEAM_NAMES[0]} ${alive0}只`, 184, 50, {
          size: 27,
          color: '#ffffff',
          strokeW: 7.5,
        });

        // 右侧敌方恶鹅帮（醒目珊瑚红底，与敌方红血条完全呼应！）
        drawSkewPanel(ctx, 646, 14, 264, 70, {
          skew: -0.16,
          topCol: BS_RED_TOP,
          botCol: BS_RED_BOT,
          lipCol: BS_RED_LIP,
          lipH: 7,
          borderW: 4.8,
          radius: 11,
          bevel: 7,
          glowCol: sim.activeTeam === 1 ? '#ffe938' : undefined,
        });
        drawBrawlIcon(ctx, 'crest_goose', 688, 48, 84);
        drawBrawlText(ctx, `${TEAM_NAMES[1]} ${alive1}只`, 806, 50, {
          size: 27,
          color: '#ffffff',
          strokeW: 7.5,
        });
      },
    );

    if (sim.mutators.size > 0) {
      const mNames = [...sim.mutators].map(m => MUTATOR_TEXT[m].name).join(' + ');
      this.qMutPill.place(L, vp, 548, 104, 440, 42, 0.5, 0, `mutB5v4|${mNames}`, ctx => {
        drawSkewPanel(ctx, 10, 4, 420, 32, {
          skew: -0.14,
          topCol: BS_PURPLE_TOP,
          botCol: BS_PURPLE_BOT,
          lipCol: BS_PURPLE_LIP,
          lipH: 3,
          borderW: 3.5,
          radius: 8,
          chisel: false,
        });
        drawBrawlText(ctx, `战场机制: ${mNames}`, 220, 20, {
          size: 18,
          color: '#ffe94a',
          maxWidth: 392,
        });
      });
    }

    // 3. 右下角：动态优先展示本关已解锁主力武器（杜绝首关出现 3 张灰锁卡，已解锁的手雷/球棒直接上快捷栏！）
    const curW = sim.weapon;
    let slots: WeaponId[];
    if (sim.playRule === 'cards') {
      slots = [0, 1, 2, 3].map(i => sim.cardHand[i] ?? 'bazooka');
    } else if (sim.stage) {
      const stagePool = [...sim.stage.unlockedWeapons];
      for (const fallbackW of ['banana', 'shotgun', 'jetpack', 'airstrike'] as WeaponId[]) {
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
        808 + i * 176,
        selected ? 752 : 762,
        196,
        232,
        1,
        1,
        `wcB5v4_${i}|${wid}|${selected}|${usable}|${infinite ? 'inf' : ammo}|${sim.playRule}|${cost}`,
        ctx => {
          drawSkewPanel(ctx, 14, 12, 168, 198, {
            skew: -0.14,
            topCol: !usable ? '#4a556e' : selected ? '#36b8ff' : '#1e7be8',
            botCol: !usable ? '#2a3142' : selected ? '#0d60de' : '#0f46a1',
            lipCol: !usable ? '#161b26' : '#072766',
            lipH: 10,
            borderW: 5.0,
            radius: 13,
            bevel: 8,
            glowCol: selected ? '#ffe938' : undefined,
            glowW: selected ? 10 : 0,
          });

          drawSkewBadge(
            ctx,
            sim.playRule === 'cards' ? `${cost}费` : `${i + 1}`,
            42,
            30,
            sim.playRule === 'cards' ? 56 : 38,
            32,
            selected ? BS_YELLOW_TOP : '#e0eeff',
            selected ? BS_YELLOW_BOT : '#a8c8f2',
            '#3c5380',
            20,
            -0.14,
          );

          if (usable) {
            drawBrawlIcon(ctx, WEAPON_ICON_MAP[wid], 102, 92, 124);
          } else {
            drawDimmedBrawlIcon(ctx, WEAPON_ICON_MAP[wid], 102, 92, 124);
          }

          drawBrawlText(ctx, WEAPON_TEXT[wid].name, 98, 158, {
            size: 24,
            color: '#ffffff',
            strokeW: 6.5,
            maxWidth: 146,
          });

          const ammoTxt =
            !sim.canUse(sim.activeTeam, wid) && sim.playRule !== 'cards'
              ? '未解锁'
              : sim.playRule === 'cards'
                ? `火药${cost}`
                : infinite
                  ? '无限'
                  : `×${Math.max(0, ammo)}`;
          drawBrawlText(ctx, ammoTxt, 96, 190, {
            size: 22,
            color: selected ? '#ffe94a' : '#ffffff',
            strokeW: 6.5,
          });
        },
        { scale: (selected ? 1.03 : 1) * (1 - cPress * 0.05), offsetY: cPress * 4 },
      );
    }

    const skipPress = this.skipSp.step(0, dt);
    this.qSkipBtn.place(
      L,
      vp,
      1312,
      684,
      210,
      74,
      1,
      1,
      'skipB5v4',
      ctx => {
        drawSkewPanel(ctx, 8, 6, 194, 54, {
          skew: -0.16,
          topCol: BS_BLUE_TOP,
          botCol: BS_BLUE_BOT,
          lipCol: BS_BLUE_LIP,
          lipH: 7,
          borderW: 4.5,
          radius: 10,
          bevel: 6,
        });
        drawBrawlText(ctx, '收手跳过', 92, 33, {
          size: 23,
          color: '#ffffff',
          strokeW: 6.5,
        });
        drawVectorChevron(ctx, 166, 33, 18, 'right', '#ffffff', true);
      },
      { scale: 1 - skipPress * 0.05 },
    );

    if (sim.playRule !== 'cards') {
      const crPress = this.crateSp.step(this.crateOpen ? 0.2 : 0, dt);
      this.qCrateBtn.place(
        L,
        vp,
        1112,
        684,
        196,
        74,
        1,
        1,
        `crB5v4|${this.crateOpen}`,
        ctx => {
          drawSkewPanel(ctx, 8, 6, 180, 54, {
            skew: -0.16,
            topCol: this.crateOpen ? BS_YELLOW_TOP : BS_PURPLE_TOP,
            botCol: this.crateOpen ? BS_YELLOW_BOT : BS_PURPLE_BOT,
            lipCol: this.crateOpen ? BS_YELLOW_LIP : BS_PURPLE_LIP,
            lipH: 7,
            borderW: 4.5,
            radius: 10,
            bevel: 6,
          });
          drawBrawlText(ctx, this.crateOpen ? '收起武库' : '全部武器', 86, 33, {
            size: 23,
            color: '#ffffff',
            strokeW: 6.5,
          });
          drawVectorChevron(ctx, 156, 33, 18, this.crateOpen ? 'down' : 'up', '#ffffff');
        },
        { scale: 1 - crPress * 0.04 },
      );
    }

    if ((curW === 'grenade' || curW === 'airstrike') && !this.crateOpen) {
      const optPress = this.optSp.step(0, dt);
      const optTxt =
        curW === 'grenade'
          ? `引信 ${Math.round(sim.grenadeFuse)}秒`
          : sim.strikeDir >= 0
            ? '向右轰炸'
            : '向左轰炸';
      this.qOptBtn.place(
        L,
        vp,
        896,
        684,
        210,
        74,
        1,
        1,
        `optB5v4|${optTxt}`,
        ctx => {
          drawSkewPanel(ctx, 8, 6, 194, 54, {
            skew: -0.16,
            topCol: BS_ORANGE_TOP,
            botCol: BS_ORANGE_BOT,
            lipCol: BS_ORANGE_LIP,
            lipH: 7,
            borderW: 4.5,
            radius: 10,
            bevel: 6,
          });
          drawBrawlText(ctx, optTxt, 94, 33, {
            size: 22,
            color: '#ffffff',
            strokeW: 6,
          });
          drawVectorChevron(ctx, 168, 33, 18, 'right', '#ffffff');
        },
        { scale: 1 - optPress * 0.05 },
      );
    }

    const rackV = this.rackSp.step(this.crateOpen ? 1 : 0, dt);
    if (rackV > 0.04 && sim.playRule !== 'cards') {
      this.qRackModal.place(
        L,
        vp,
        836,
        308,
        684,
        368,
        1,
        1,
        `rackB5v4|${curW}|${WEAPON_IDS.map(w => sim.ammoLeft(sim.activeTeam, w)).join(',')}`,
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
            size: 25,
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
              !sim.canUse(sim.activeTeam, wid) ? '锁定' : inf ? '无限' : `×${Math.max(0, left)}`,
              x0 + cellW - 26,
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

    // 4. 兼容自由滑步（walk）与弹射飞跃（sling）操控面板
    if (!this.overviewOn && sim.moveStyle === 'walk') {
      const sx = Math.max(-1, Math.min(1, ctrl.stickX));
      const sy = Math.max(-1, Math.min(1, ctrl.stickY));
      this.qStick.update(
        L,
        this.stickHome.x,
        this.stickHome.y,
        Math.round(176 * u),
        Math.round(176 * u),
        `stk|${Math.round(sx * 10)}|${Math.round(sy * 10)}`,
        (ctx, w, h) => {
          ctx.beginPath();
          ctx.arc(w * 0.5, h * 0.5, 64 * u, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(14, 22, 48, 0.72)';
          ctx.fill();
          ctx.lineWidth = 4.5 * u;
          ctx.strokeStyle = BS_INK;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(w * 0.5 + sx * 28 * u, h * 0.5 + sy * 28 * u, 30 * u, 0, Math.PI * 2);
          ctx.fillStyle = BS_YELLOW_TOP;
          ctx.fill();
          ctx.lineWidth = 4.0 * u;
          ctx.strokeStyle = BS_INK;
          ctx.stroke();
        },
      );
      this.qJumpBtn.place(L, vp, 210, 910, 124, 70, 0, 1, 'wJump', ctx => {
        drawSkewPanel(ctx, 6, 5, 112, 54, {
          topCol: BS_GREEN_TOP,
          botCol: BS_GREEN_BOT,
          lipCol: BS_GREEN_LIP,
          lipH: 6,
          borderW: 4,
          radius: 10,
        });
        drawBrawlText(ctx, '前跳', 62, 32, { size: 22 });
      });
      this.qFlipBtn.place(L, vp, 210, 830, 124, 70, 0, 1, 'wFlip', ctx => {
        drawSkewPanel(ctx, 6, 5, 112, 54, {
          topCol: BS_SKY_TOP,
          botCol: BS_SKY_BOT,
          lipCol: BS_SKY_LIP,
          lipH: 6,
          borderW: 4,
          radius: 10,
        });
        drawBrawlText(ctx, '后空翻', 62, 32, { size: 21 });
      });
      this.qFireBtn.place(
        L,
        vp,
        1320,
        596,
        196,
        80,
        1,
        1,
        `wFire|${sim.charging ? Math.round(sim.charge * 20) : 0}`,
        ctx => {
          drawSkewPanel(ctx, 8, 6, 180, 62, {
            topCol: BS_YELLOW_TOP,
            botCol: BS_YELLOW_BOT,
            lipCol: BS_YELLOW_LIP,
            lipH: 7,
            borderW: 4.5,
            radius: 10,
          });
          drawBrawlText(ctx, sim.charging ? `${Math.round(sim.charge * 100)}%` : '蓄力开火', 98, 37, {
            size: 26,
          });
        },
      );
    } else if (!this.overviewOn && sim.moveStyle === 'sling') {
      const leapArmed = sim.slingLeapArmed && sim.slingLeapsLeft > 0;
      this.qJumpBtn.place(L, vp, 24, 928, 188, 76, 0, 1, `sLeap|${leapArmed}|${sim.slingLeapsLeft}`, ctx => {
        drawSkewPanel(ctx, 8, 6, 172, 58, {
          topCol: leapArmed ? BS_GREEN_TOP : BS_SKY_TOP,
          botCol: leapArmed ? BS_GREEN_BOT : BS_SKY_BOT,
          lipCol: leapArmed ? BS_GREEN_LIP : BS_SKY_LIP,
          lipH: 6,
          borderW: 4.2,
          radius: 10,
        });
        drawBrawlText(
          ctx,
          sim.slingLeapsLeft <= 0 ? '飞跃已用' : leapArmed ? '飞跃瞄准中' : '切换飞跃',
          94,
          35,
          { size: 23 },
        );
      });
    }

    // 5. 拉弓实时【仰角 42° · 力度 78%】无遮挡脚下读数签（严格置于角色脚底岩壁或血条上方安全空白，绝不叠压角色或血条！）
    if (ctrl.sling?.active) {
      const aw = sim.activeWorm;
      const footAnchor = aw
        ? worldToUi(V3(aw.x, aw.y - 0.58, 0))
        : { x: ctrl.sling.startX, y: ctrl.sling.startY + 56, z: 0 };
      const sx = Math.max(168 * u, Math.min(vp.w - 168 * u, footAnchor.z < 1 ? footAnchor.x : ctrl.sling.startX));
      const overWeaponDeck = sx > vp.w * 0.48;
      const maxSafeY = overWeaponDeck ? vp.h - 278 * u : vp.h - 44 * u;
      let rawY = footAnchor.z < 1 ? footAnchor.y + 18 * u : ctrl.sling.startY + 56;
      if (aw && rawY > maxSafeY) {
        // 若角色站在右下武器栏正上方导致脚底空间不足，则自动抬到头顶血条正上方 52px，绝不压血条！
        const topAnchor = worldToUi(V3(aw.x, aw.y + 2.35, 0));
        rawY = topAnchor.z < 1 ? topAnchor.y - 26 * u : maxSafeY;
      }
      const sy = Math.max(126 * u, Math.min(maxSafeY, rawY));
      const tagTxt = ctrl.sling.cancel
        ? '拖回内圈 · 松手取消'
        : `${ctrl.sling.fine ? '微调 · ' : ''}仰角 ${ctrl.sling.angleDeg}° · 力度 ${ctrl.sling.powerPct}%`;

      const dw = 312;
      const dh = 56;
      this.qSlingTag.update(
        L,
        sx,
        sy,
        Math.round(dw * u),
        Math.round(dh * u),
        `slgB5v4|${tagTxt}|${ctrl.sling.cancel}`,
        (ctx, w, h) => {
          ctx.save();
          ctx.scale(w / dw, h / dh);
          drawSkewPanel(ctx, 8, 6, dw - 16, dh - 14, {
            skew: -0.16,
            topCol: ctrl.sling?.cancel ? BS_RED_TOP : '#1a2647',
            botCol: ctrl.sling?.cancel ? BS_RED_BOT : '#0b1126',
            lipCol: '#050814',
            lipH: 4,
            borderW: 4.0,
            borderCol: ctrl.sling?.cancel ? BS_INK : '#ffe438',
            radius: 9,
            chisel: false,
          });
          drawBrawlText(ctx, tagTxt, dw * 0.5, dh * 0.46, {
            size: 22,
            color: ctrl.sling?.cancel ? '#ffffff' : '#ffe94a',
            strokeW: 6,
          });
          ctx.restore();
        },
      );

      // 若拉弓预测真实落点超出当前视窗，则在对应屏幕安全边缘展示醒目【落点 Xm】方位签！
      if (!ctrl.sling.cancel && aw && WEAPONS[sim.weapon].charge) {
        const arc = sim.previewFullArc(Math.max(0.1, sim.charge), 5.4, 0.04);
        const endPt = arc.pts.length > 0 ? arc.pts[arc.pts.length - 1] : null;
        if (endPt) {
          const endUi = worldToUi(V3(endPt.x, endPt.y, 0));
          const isOut =
            endUi.z >= 1 ||
            endUi.x < 32 * u ||
            endUi.x > vp.w - 32 * u ||
            endUi.y < 32 * u ||
            endUi.y > vp.h - 260 * u;
          if (isOut) {
            const distM = Math.max(1, Math.round(Math.hypot(endPt.x - aw.x, endPt.y - aw.y)));
            const onRight = endPt.x >= aw.x;
            const ex = Math.max(106 * u, Math.min(vp.w - 106 * u, endUi.z < 1 ? endUi.x : onRight ? vp.w - 106 * u : 106 * u));
            const ey = Math.max(132 * u, Math.min(ex > vp.w * 0.48 ? 162 * u : vp.h - 90 * u, 152 * u));
            this.qImpactEdge.update(
              L,
              ex,
              ey,
              Math.round(188 * u),
              Math.round(54 * u),
              `impEdge|${distM}|${onRight}`,
              (ctx, cw, ch) => {
                ctx.save();
                ctx.scale(cw / 188, ch / 54);
                drawSkewPanel(ctx, 8, 5, 172, 42, {
                  skew: -0.14,
                  topCol: BS_YELLOW_TOP,
                  botCol: BS_YELLOW_BOT,
                  lipCol: BS_YELLOW_LIP,
                  lipH: 4,
                  borderW: 3.6,
                  radius: 9,
                  chisel: false,
                });
                drawBrawlIcon(ctx, 'stat_burst', 34, 26, 32);
                drawBrawlText(ctx, `落点 ${distM}m`, 98, 26, {
                  size: 20,
                  color: '#ffffff',
                  strokeW: 5.5,
                });
                drawVectorChevron(ctx, 158, 26, 16, onRight ? 'right' : 'left', '#ffffff');
                ctx.restore();
              },
            );
          }
        }
      }
    } else if (this.showTutorial && sim.phase === 'turn' && sim.activeTeam === 0 && !this.paused) {
      // 首关首回合动态引导提示牌（开出第一炮后自动消失！）
      const bob = Math.sin(time * 5.2) * 5;
      this.qCoachmark.place(
        L,
        vp,
        46,
        856,
        660,
        96,
        0,
        1,
        'coachB5',
        ctx => {
          drawSkewPanel(ctx, 12, 10, 636, 70, {
            skew: -0.16,
            topCol: '#1f4eb5',
            botCol: '#10296b',
            lipCol: '#071336',
            lipH: 7,
            borderW: 4.5,
            borderCol: '#ffe938',
            bevel: 6,
          });
          drawVectorChevron(ctx, 56, 45, 26, 'left', '#ffe94a', true);
          drawBrawlText(ctx, '按住空白向后拉弓开炮 · 点击岛面自由跑位!', 354, 45, {
            size: 24,
            color: '#fff6b8',
            strokeW: 6.5,
            maxWidth: 536,
          });
        },
        { offsetY: bob },
      );
    }

    // 6. 世界角色头顶双阵营高对比分段血条 + 当前回合跳动金三角
    this.drawWormBrawlBars(sim, u, time);

    // 7. 真实战术暂停弹窗
    if (this.paused) {
      this.drawPauseModal(u);
    } else {
      this.quitConfirmArmed = false;
    }
  }

  private drawPauseModal(_u: number): void {
    const L = this.L;
    const vp = this.vp;
    const musicOn = this.actions.isMusicOn ? this.actions.isMusicOn() : true;
    const sfxOn = this.actions.isSfxOn ? this.actions.isSfxOn() : true;

    this.qPauseScrim.place(
      L,
      vp,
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
      vp,
      418,
      272,
      700,
      468,
      0.5,
      0.5,
      `pauseModv5|${musicOn}|${sfxOn}|${this.quitConfirmArmed}`,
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

        // Row 0: 继续战斗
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

        // Row 1: 音乐开关（专属矢量八分音符图标） + 音效开关（立体喇叭图标）
        drawSkewPanel(ctx, 64, 222, 276, 78, {
          skew: -0.14,
          topCol: musicOn ? BS_PURPLE_TOP : '#495673',
          botCol: musicOn ? BS_PURPLE_BOT : '#2c354a',
          lipCol: '#171d2b',
          lipH: 7,
          borderW: 4.5,
          bevel: 6,
        });
        // 纯矢量音乐双连八分音符（与右侧喇叭清晰区分）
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

        // Row 2: 重开本关 + 二次防误触退回大厅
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

  private drawWormBrawlBars(sim: Sim, u: number, time: number): void {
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
      const pxPerMeter = Math.max(16, Math.abs(footP.y - headTopP.y) / Math.max(1, (w.bird === 'goose' ? 1.52 : 1.18) * bSc));
      const barScale = this.overviewOn
        ? 0.72
        : u < 0.55
          ? Math.max(0.88, Math.min(1.08, pxPerMeter / 42))
          : Math.max(0.75, Math.min(0.96, pxPerMeter / 48));

      const dw = 228;
      const dh = 86;
      const wBox = Math.round(dw * u * barScale);
      const hBox = Math.round(dh * u * barScale);

      // 若敌方恶鹅在屏幕视野外或被右下武器托盘遮挡，则在屏幕安全边缘绘制醒目【敌情方位角标】！
      const occludedByTray =
        !this.overviewOn &&
        headTopP.x > this.vp.w * 0.50 &&
        footP.y > this.vp.h - 242 * u;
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
          const edgeX = onRight ? this.vp.w - 94 * u : 94 * u;
          const maxEdgeY = onRight ? this.vp.h - 388 * u : this.vp.h - 140 * u;
          let edgeY = Math.max(156 * u, Math.min(maxEdgeY, headTopP.y));
          for (const prev of placedOff) {
            if (prev.onRight === onRight && Math.abs(edgeY - prev.y) < 66 * u) {
              edgeY = Math.max(146 * u, prev.y - 68 * u);
            }
          }
          placedOff.push({ onRight, y: edgeY });
          this.qWormBars[i].update(
            L,
            edgeX,
            edgeY,
            Math.round(172 * u),
            Math.round(62 * u),
            `offFoe_${w.id}|${distM}|${onRight}`,
            (ctx, cw, ch) => {
              ctx.save();
              ctx.scale(cw / 172, ch / 62);
              drawSkewPanel(ctx, 8, 6, 156, 48, {
                skew: -0.12,
                topCol: BS_RED_TOP,
                botCol: BS_RED_BOT,
                lipCol: BS_RED_LIP,
                lipH: 5,
                borderW: 3.8,
                radius: 10,
                chisel: false,
              });
              drawBrawlIcon(ctx, w.isBoss ? 'crown' : 'crest_goose', onRight ? 38 : 134, 30, 42);
              drawBrawlText(ctx, `${distM}m`, onRight ? 92 : 80, 30, {
                size: 22,
                color: '#ffe94a',
                strokeW: 5.5,
              });
              drawVectorChevron(ctx, onRight ? 142 : 30, 30, 18, onRight ? 'right' : 'left', '#ffffff');
              ctx.restore();
            },
          );
        }
        continue;
      }

      // 血条底边严格置于角色头盔顶端正上方 8px，且对友军同样执行右下武器托盘防遮挡抬升！
      const px = Math.max(wBox * 0.52, Math.min(this.vp.w - wBox * 0.52, headTopP.x));
      const maxPy = !this.overviewOn && px > this.vp.w * 0.48 ? this.vp.h - 282 * u : this.vp.h - 110 * u;
      let py = Math.max(116 * u, Math.min(maxPy, headTopP.y - hBox * 0.52 - 6 * u));

      for (const prev of placed) {
        if (Math.abs(px - prev.x) < wBox * 0.76 && Math.abs(py - prev.y) < hBox * 0.80) {
          py = prev.y - hBox * 0.84;
        }
      }
      placed.push({ x: px, y: py });

      const hpInt = isSmash ? Math.round(w.smashPct) : Math.max(0, Math.ceil(w.hp));
      const hpRatio = isSmash
        ? Math.min(1, w.smashPct / 200)
        : Math.max(0, Math.min(1, w.hp / Math.max(1, w.maxHp)));
      const arrowBob = isAct ? Math.round(Math.sin(time * 7.5) * 4) : 0;

      this.qWormBars[i].update(
        L,
        px,
        py,
        wBox,
        hBox,
        `wbB5v4|${w.name}|${w.team}|${w.isBoss}|${isAct}|${isSmash}|${hpInt}`,
        (ctx, cw, ch) => {
          ctx.save();
          ctx.scale(cw / dw, ch / dh);

          // 当前行动角色头顶醒目黄金下指三角标
          if (isAct) {
            ctx.beginPath();
            ctx.moveTo(dw * 0.5 - 12, 4);
            ctx.lineTo(dw * 0.5 + 12, 4);
            ctx.lineTo(dw * 0.5, 20);
            ctx.closePath();
            ctx.fillStyle = '#ffe938';
            ctx.fill();
            ctx.lineWidth = 4;
            ctx.strokeStyle = BS_INK;
            ctx.stroke();
          }

          const badgeIcon = w.isBoss ? 'crown' : w.team === 0 ? 'crest_duck' : 'crest_goose';
          drawBrawlIcon(ctx, badgeIcon, 26, 36, 36);

          drawBrawlText(ctx, w.name, 128, 36, {
            size: 21,
            color: isAct ? '#ffe94a' : w.team === 0 ? '#d9ffe0' : '#ffe0dd',
            strokeW: 6,
            maxWidth: 176,
          });

          // 外层镶边荒野血条框（行动角色亮金镶边，普通角色纯白镶边）
          drawSkewPanel(ctx, 14, 54, 208, 26, {
            skew: -0.14,
            topCol: '#0a0f1f',
            botCol: '#070a16',
            lipH: 0,
            borderW: 3.6,
            borderCol: isAct ? '#ffe938' : '#ffffff',
            radius: 7,
            chisel: false,
            shadowAlpha: 0.28,
          });

          // 我方肥鸭翠绿 vs 敌方恶鹅鲜珊瑚红，敌我阵营一眼立判！
          const fTop = isSmash ? '#ff9d2e' : w.team === 0 ? '#62fa57' : '#ff594d';
          const fBot = isSmash ? '#d9480f' : w.team === 0 ? '#18bf2c' : '#c9161e';
          drawBrawlProgressBar(ctx, 18, 57, 146, 20, hpRatio, fTop, fBot, -0.14);

          ctx.strokeStyle = 'rgba(8, 12, 24, 0.55)';
          ctx.lineWidth = 2.2;
          for (let seg = 1; seg < 4; seg++) {
            const lx = 18 + 146 * (seg / 4);
            ctx.beginPath();
            ctx.moveTo(lx + 1, 59);
            ctx.lineTo(lx - 2, 75);
            ctx.stroke();
          }

          drawBrawlText(ctx, isSmash ? `${hpInt}%` : `${hpInt}`, 192, 67, {
            size: 19,
            color: '#ffffff',
            strokeW: 5,
          });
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
