// 《嘎嘎乱炸》B5 荒野乱斗（Brawl Stars）1536×1024 像素级对位实战 HUD（WormHud）
// 1:1 复刻 B5_局内战斗HUD_弹弓蓄力 原画量尺 + 9 锚点自适应：
// - 左上：【全岛远景】(x=26..141) + 【暂停】(x=151..262) 四切面钴蓝方钮
// - 顶中：【肥鸭帮 3只】(x=334..632) — 【⏱ 19秒 | 顺风 ▸▸ 2.6】(x=625..965) — 【恶鹅帮 3只】(x=958..1233) 破框徽章顶栏
// - 角色头顶：高对比荒野分段血条 + 右端黑底血量胶囊 + 首领皇冠角标
// - 拉弓瞄准时：角色旁侧亮黄描边【仰角 42° · 力度 78%】精准读数签
// - 右下：4 张斜切武器卡 (x=820..1525, y=762..978) + 【收手跳过 ▸▸】(x=1312..1520, y=685..760) + 【全部武器 ▴】
import {
  CARD_COSTS,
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
  WEAPON_ICON_MAP,
  drawBrawlIcon,
  drawBrawlProgressBar,
  drawBrawlText,
  drawSkewBadge,
  drawSkewPanel,
  makeUiViewport,
  type UiViewport,
} from './brawlUiKit';

export interface HudActions {
  onSelectWeapon?: (w: WeaponId) => void;
  onCycleOption?: () => void;
  onToggleOverview?: () => void;
  onReturnLobby?: () => void;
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

  constructor(private L: UiLayer, actions: HudActions = {}) {
    this.actions = actions;
    const host = L.text.scene;

    for (let i = 0; i < MAX_WORMS_UI; i++) {
      this.qWormBars.push(new BrawlQuad(host, 15));
    }
    this.qSlingTag = new BrawlQuad(host, 20);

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

    this.layout(1280, 720);
  }

  private allQuads(): BrawlQuad[] {
    return [
      ...this.qWormBars,
      this.qSlingTag,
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
      this.actions.onReturnLobby?.();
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
    _time: number,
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

    // 1. 左上：【全岛远景】(x=24..144, y=10..108) + 【暂停】(x=148..266, y=10..108)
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
      `spyB5|${this.overviewOn}`,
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

    if (this.actions.onReturnLobby) {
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
        'pauseB5',
        ctx => {
          drawSkewPanel(ctx, 8, 6, 100, 78, {
            skew: -0.09,
            topCol: BS_BLUE_TOP,
            botCol: BS_BLUE_BOT,
            lipCol: BS_BLUE_LIP,
            lipH: 8,
            borderW: 4.8,
            radius: 12,
            bevel: 7,
          });
          drawBrawlText(ctx, '❚❚', 58, 35, {
            size: 30,
            slant: 0,
            color: '#ffffff',
            strokeW: 7.5,
          });
          drawBrawlText(ctx, '暂停', 58, 70, {
            size: 20,
            color: '#ffffff',
            strokeW: 5.5,
          });
        },
        { scale: 1 - homePress * 0.05, offsetY: homePress * 4 },
      );
    }

    // 2. 顶部中央：红蓝双阵营破框徽章 + 倒计时与风向斜切横条 (B5 原画实测 x=330..1240, y=6..102)
    const alive0 = sim.worms.filter(w => w.team === 0 && w.alive).length;
    const alive1 = sim.worms.filter(w => w.team === 1 && w.alive).length;
    const timerSec = Math.max(0, Math.ceil(sim.turnTimer));
    const urgent = (sim.phase === 'turn' || sim.phase === 'retreat') && timerSec <= 5;
    const windVal = Math.round(Math.abs(sim.wind) * 10) / 10;
    const windArrows =
      Math.abs(sim.wind) < 0.08 ? '·' : sim.wind > 0 ? (Math.abs(sim.wind) > 0.45 ? '▸▸' : '▸') : Math.abs(sim.wind) > 0.45 ? '◂◂' : '◂';
    const windDirWord = Math.abs(sim.wind) < 0.08 ? '无风' : sim.wind > 0 ? '顺风' : '逆风';

    this.qTopBar.place(
      L,
      vp,
      326,
      4,
      920,
      102,
      0.5,
      0,
      `topB5|${alive0}|${alive1}|${timerSec}|${urgent}|${sim.phase}|${windDirWord}|${windArrows}|${windVal.toFixed(1)}`,
      ctx => {
        // 中央深蓝计时与风向长条 (x=298..636)
        drawSkewPanel(ctx, 298, 20, 338, 60, {
          skew: -0.16,
          topCol: urgent ? BS_RED_TOP : '#1e5ed4',
          botCol: urgent ? BS_RED_BOT : '#0e3282',
          lipCol: '#071947',
          lipH: 6,
          borderW: 4.6,
          radius: 10,
          bevel: 6,
        });
        const phaseTxt = sim.phase === 'retreat' ? `撤离 ${timerSec}秒` : `⏱ ${timerSec}秒`;
        drawBrawlText(ctx, `${phaseTxt} | ${windDirWord} ${windArrows} ${windVal.toFixed(1)}`, 467, 50, {
          size: 25,
          color: urgent ? '#fff280' : '#ffffff',
          strokeW: 6.5,
          maxWidth: 312,
        });

        // 左侧红底【肥鸭帮 X只】 + 左破框鸭头盔徽章
        drawSkewPanel(ctx, 14, 14, 276, 70, {
          skew: -0.16,
          topCol: BS_RED_TOP,
          botCol: BS_RED_BOT,
          lipCol: BS_RED_LIP,
          lipH: 7,
          borderW: 4.8,
          radius: 11,
          bevel: 7,
          glowCol: sim.activeTeam === 0 ? '#ffe938' : undefined,
        });
        drawBrawlIcon(ctx, 'crest_duck', 58, 48, 86);
        drawBrawlText(ctx, `${TEAM_NAMES[0]} ${alive0}只`, 184, 50, {
          size: 28,
          color: '#ffffff',
          strokeW: 7.5,
        });

        // 右侧天蓝【恶鹅帮 X只】 + 左破框白鹅徽章
        drawSkewPanel(ctx, 644, 14, 266, 70, {
          skew: -0.16,
          topCol: BS_SKY_TOP,
          botCol: BS_SKY_BOT,
          lipCol: BS_SKY_LIP,
          lipH: 7,
          borderW: 4.8,
          radius: 11,
          bevel: 7,
          glowCol: sim.activeTeam === 1 ? '#ffe938' : undefined,
        });
        drawBrawlIcon(ctx, 'crest_goose', 686, 48, 84);
        drawBrawlText(ctx, `${TEAM_NAMES[1]} ${alive1}只`, 806, 50, {
          size: 28,
          color: '#ffffff',
          strokeW: 7.5,
        });
      },
    );

    if (sim.mutators.size > 0) {
      const mNames = [...sim.mutators].map(m => MUTATOR_TEXT[m].name).join(' + ');
      this.qMutPill.place(L, vp, 548, 104, 440, 42, 0.5, 0, `mutB5|${mNames}`, ctx => {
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
        drawBrawlText(ctx, `乱斗词条: ${mNames}`, 220, 20, {
          size: 18,
          color: '#ffe94a',
          maxWidth: 392,
        });
      });
    }

    // 3. 右下角：4 张荒野斜切四切面武器卡 (B5 原画实测 x=816..1528, y=758..988)
    const curW = sim.weapon;
    const slots: WeaponId[] =
      sim.playRule === 'cards'
        ? [0, 1, 2, 3].map(i => sim.cardHand[i] ?? 'bazooka')
        : [...DEFAULT_QUICK_WEAPONS];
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
        `wcB5_${i}|${wid}|${selected}|${usable}|${infinite ? 'inf' : ammo}|${sim.playRule}|${cost}`,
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

          // 左上序号小方签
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

          ctx.save();
          if (!usable) ctx.filter = 'grayscale(0.85) brightness(0.75)';
          drawBrawlIcon(ctx, WEAPON_ICON_MAP[wid], 102, 92, 124);
          ctx.restore();

          drawBrawlText(ctx, WEAPON_TEXT[wid].name, 98, 158, {
            size: 24,
            color: '#ffffff',
            strokeW: 6.5,
            maxWidth: 146,
          });

          const ammoTxt = sim.playRule === 'cards' ? `火药${cost}` : infinite ? '∞' : `×${Math.max(0, ammo)}`;
          drawBrawlText(ctx, ammoTxt, 96, 190, {
            size: infinite && sim.playRule !== 'cards' ? 32 : 25,
            color: selected ? '#ffe94a' : '#ffffff',
            strokeW: 7,
          });
        },
        { scale: (selected ? 1.03 : 1) * (1 - cPress * 0.05), offsetY: cPress * 4 },
      );
    }

    // 武器卡上方右侧：【收手跳过 ▸▸】(x=1312..1520, y=684..758) + 【全部武器 ▴】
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
      'skipB5',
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
        drawBrawlText(ctx, '收手跳过 ▸▸', 105, 33, {
          size: 23,
          color: '#ffffff',
          strokeW: 6.5,
        });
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
        `crB5|${this.crateOpen}`,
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
          drawBrawlText(ctx, this.crateOpen ? '收起武库 ▾' : '全部武器 ▴', 98, 33, {
            size: 23,
            color: '#ffffff',
            strokeW: 6.5,
          });
        },
        { scale: 1 - crPress * 0.04 },
      );
    }

    if ((curW === 'grenade' || curW === 'airstrike') && !this.crateOpen) {
      const optPress = this.optSp.step(0, dt);
      const optTxt =
        curW === 'grenade'
          ? `引信 ${Math.round(sim.grenadeFuse)}秒 ↻`
          : sim.strikeDir >= 0
            ? '向右轰炸 ↻'
            : '向左轰炸 ↻';
      this.qOptBtn.place(
        L,
        vp,
        896,
        684,
        210,
        74,
        1,
        1,
        `optB5|${optTxt}`,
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
          drawBrawlText(ctx, optTxt, 105, 33, {
            size: 22,
            color: '#ffffff',
            strokeW: 6,
          });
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
        `rackB5|${curW}|${WEAPON_IDS.map(w => sim.ammoLeft(sim.activeTeam, w)).join(',')}`,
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
            drawBrawlText(ctx, inf ? '∞' : `×${Math.max(0, left)}`, x0 + cellW - 18, y0 + 22, {
              size: 19,
              color: '#ffe94a',
            });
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

    // 5. 拉弓实时【仰角 42° · 力度 78%】金黄外边读数签 (B5 原画实测 w=286, h=48)
    if (ctrl.sling?.active) {
      const aw = sim.activeWorm;
      const anchor = aw
        ? worldToUi(V3(aw.x + aw.facing * 1.35, aw.y + 0.55, 0))
        : { x: ctrl.sling.startX, y: ctrl.sling.startY - 36, z: 0 };
      const sx = Math.max(160 * u, Math.min(vp.w - 160 * u, anchor.z < 1 ? anchor.x : ctrl.sling.startX));
      const sy = Math.max(116 * u, Math.min(vp.h - 220 * u, anchor.z < 1 ? anchor.y : ctrl.sling.startY - 36));
      const tagTxt = ctrl.sling.cancel
        ? '松手取消发射'
        : `${ctrl.sling.fine ? '微调 · ' : ''}仰角 ${ctrl.sling.angleDeg}° · 力度 ${ctrl.sling.powerPct}%`;

      const dw = 304;
      const dh = 56;
      this.qSlingTag.update(
        L,
        sx,
        sy,
        Math.round(dw * u),
        Math.round(dh * u),
        `slgB5|${tagTxt}|${ctrl.sling.cancel}`,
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
            size: 23,
            color: ctrl.sling?.cancel ? '#ffffff' : '#ffe94a',
            strokeW: 6,
          });
          ctx.restore();
        },
      );
    }

    // 6. 世界角色头顶高对比荒野分段血条 + 黑底白边数字胶囊（1:1 复刻 B5！）
    this.drawWormBrawlBars(sim, u);
  }

  private drawWormBrawlBars(sim: Sim, u: number): void {
    const L = this.L;
    const placed: Array<{ x: number; y: number }> = [];
    const barScale = this.overviewOn ? 0.78 : 1.0;
    const dw = 224;
    const dh = 74;
    const wBox = Math.round(dw * u * barScale);
    const hBox = Math.round(dh * u * barScale);
    const isSmash = sim.isRoastMode();

    for (let i = 0; i < MAX_WORMS_UI; i++) {
      const w: Worm | undefined = sim.worms[i];
      if (!w || !w.alive) continue;

      const isAct = w.id === sim.activeId && sim.phase !== 'over';
      const bSc = w.bodyScale || 1;
      const headY = w.y + (w.bird === 'goose' ? 1.72 : 1.38) * bSc;
      const p = worldToUi(V3(w.x, headY, 0));
      if (p.z >= 1 || p.x < -20 || p.x > this.vp.w + 20 || p.y < -20 || p.y > this.vp.h + 20) continue;

      const px = Math.max(wBox * 0.52, Math.min(this.vp.w - wBox * 0.52, p.x));
      let py = Math.max(110 * u, Math.min(this.vp.h - 90 * u, p.y));

      for (const prev of placed) {
        if (Math.abs(px - prev.x) < wBox * 0.76 && Math.abs(py - prev.y) < hBox * 0.82) {
          py = prev.y - hBox * 0.86;
        }
      }
      placed.push({ x: px, y: py });

      const hpInt = isSmash ? Math.round(w.smashPct) : Math.max(0, Math.ceil(w.hp));
      const hpRatio = isSmash
        ? Math.min(1, w.smashPct / 200)
        : Math.max(0, Math.min(1, w.hp / Math.max(1, w.maxHp)));

      this.qWormBars[i].update(
        L,
        px,
        py,
        wBox,
        hBox,
        `wbB5|${w.name}|${w.team}|${w.isBoss}|${isAct}|${isSmash}|${hpInt}`,
        (ctx, cw, ch) => {
          ctx.save();
          ctx.scale(cw / dw, ch / dh);
          if (w.isBoss) {
            drawBrawlIcon(ctx, 'crown', 26, 22, 38);
          }
          drawBrawlText(ctx, w.name, w.isBoss ? 126 : 112, 22, {
            size: 22,
            color: isAct ? '#ffe94a' : '#ffffff',
            strokeW: 6,
            maxWidth: 184,
          });

          // 外层纯白镶边荒野血条框 (B5 原画细节!)
          drawSkewPanel(ctx, 12, 40, 200, 26, {
            skew: -0.14,
            topCol: '#0a0f1f',
            botCol: '#070a16',
            lipH: 0,
            borderW: 3.5,
            borderCol: '#ffffff',
            radius: 7,
            chisel: false,
            shadowAlpha: 0.25,
          });

          const fTop = isSmash ? '#ff9d2e' : w.team === 0 ? '#65fa5c' : '#65fa5c';
          const fBot = isSmash ? '#d9480f' : w.team === 0 ? '#1dc432' : '#1dc432';
          drawBrawlProgressBar(ctx, 16, 43, 142, 20, hpRatio, fTop, fBot, -0.14);

          // 血条格线
          ctx.strokeStyle = 'rgba(8, 12, 24, 0.55)';
          ctx.lineWidth = 2.2;
          for (let seg = 1; seg < 4; seg++) {
            const lx = 16 + 142 * (seg / 4);
            ctx.beginPath();
            ctx.moveTo(lx + 1, 45);
            ctx.lineTo(lx - 2, 61);
            ctx.stroke();
          }

          drawBrawlText(ctx, isSmash ? `${hpInt}%` : `${hpInt}`, 184, 53, {
            size: 19,
            color: '#ffffff',
            strokeW: 5,
          });
          ctx.restore();
        },
      );
    }
  }

  dispose(): void {
    for (const q of this.allQuads()) q.dispose();
  }
}
