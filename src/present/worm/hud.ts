// 《嘎嘎乱炸》B5 荒野乱斗（Brawl Stars）斜切街机风实战战斗 HUD（WormHud）
// 1:1 还原 B5_实战拉弓瞄准与战斗HUD页：
// - 左上：【全岛远景】（望远镜图标） + 【大厅】（暂停/返航）斜切方钮
// - 顶中：【肥鸭帮 X只】（红底鸭盔徽章） — 【⏱ XX秒 | 顺风 ►► X.X】（钴蓝斜切风向计时条） — 【恶鹅帮 X只】（蓝底白鹅徽章）
// - 角色头顶：高对比荒野风分段生命条 + 血量胶囊 + 首领皇冠图标
// - 拉弓瞄准时：角色旁侧亮黄描边【仰角 42° · 力度 78%】精准读数签
// - 右下：4 张高对比斜切武器卡（迎风火箭筒/散花香蕉弹/双管猎枪/喷气背囊） + 【军火库】8格全武库弹层 + 【收手跳过 ►►】
import {
  CARD_COSTS,
  MAX_CARD_MANA,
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

  private W = 1280;
  private H = 720;
  private k = 1;
  private actions: HudActions;
  private lastSim: Sim | null = null;

  // 左上与顶部组件
  private qSpyBtn: BrawlQuad;
  private qHomeBtn: BrawlQuad;
  private qTopBar: BrawlQuad;
  private qMutPill: BrawlQuad;

  // 右下 4 张武器卡 + 收手跳过 + 全武库钮 + 引信副钮 + 8格武库弹层
  private qCards: [BrawlQuad, BrawlQuad, BrawlQuad, BrawlQuad];
  private qSkipBtn: BrawlQuad;
  private qCrateBtn: BrawlQuad;
  private qOptBtn: BrawlQuad;
  private qRackModal: BrawlQuad;

  // 走位扩展控件（兼容 walk / sling 实验室模式）
  private qStick: BrawlQuad;
  private qJumpBtn: BrawlQuad;
  private qFlipBtn: BrawlQuad;
  private qFireBtn: BrawlQuad;

  // 实时拉弓读数签 + 12 个角色头顶荒野分段血条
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

  // 当前显示的 4 槽快捷武器缓存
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
      new BrawlQuad(host, 25),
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

    this.layout(this.W, this.H);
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
    this.W = Math.max(320, w);
    this.H = Math.max(240, h);
    this.k = Math.max(0.54, Math.min(1.05, Math.min(this.H / 700, this.W / 1260)));
    this.stickSize = Math.round(112 * this.k);
    this.stickHome = {
      x: Math.round(88 * this.k),
      y: Math.round(this.H - 86 * this.k),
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

    // 1. 展开的 8 格全武库面板点选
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

    // 2. 左上全岛远景 & 暂停回大厅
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

    // 3. 右下 4 张荒野武器卡点选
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

    // 4. 收手跳过 / 8格武库 / 手雷引信与空袭方向副钮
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

    // 5. 兼容自由滑步（walk）与弹射飞跃（sling）控制按钮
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

  // ================================================================ 每帧绘制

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
    const k = this.k;
    const topY = Math.round(40 * k);

    // 1. 左上：【全岛远景】 + 【暂停/大厅】荒野方钮（对应 B5 左上）
    const sqW = Math.round(78 * k);
    const sqH = Math.round(68 * k);
    const spyPress = this.spySp.step(0, dt);
    this.qSpyBtn.update(
      L,
      Math.round(16 * k + sqW * 0.5),
      topY,
      sqW,
      sqH,
      `spy|${this.overviewOn}`,
      (ctx, w, h) => {
        drawSkewPanel(ctx, 6 * k, 4 * k, w - 12 * k, h - 12 * k, {
          skew: -0.07,
          topCol: this.overviewOn ? BS_YELLOW_TOP : BS_BLUE_TOP,
          botCol: this.overviewOn ? BS_YELLOW_BOT : BS_BLUE_BOT,
          lipCol: this.overviewOn ? BS_YELLOW_LIP : BS_BLUE_LIP,
          lipH: 5 * k,
          borderW: 3.2 * k,
          radius: 9 * k,
        });
        drawBrawlIcon(ctx, 'binoculars', w * 0.5, 25 * k, 36 * k);
        drawBrawlText(ctx, this.overviewOn ? '返回近景' : '全岛远景', w * 0.5, 49 * k, {
          size: Math.round(12.5 * k),
          color: '#ffffff',
        });
      },
      { scale: 1 - spyPress * 0.05, offsetY: spyPress * 3 * k },
    );

    if (this.actions.onReturnLobby) {
      const homePress = this.homeSp.step(0, dt);
      this.qHomeBtn.update(
        L,
        Math.round(22 * k + sqW * 1.5),
        topY,
        sqW,
        sqH,
        'homeBtn',
        (ctx, w, h) => {
          drawSkewPanel(ctx, 6 * k, 4 * k, w - 12 * k, h - 12 * k, {
            skew: -0.07,
            topCol: BS_BLUE_TOP,
            botCol: BS_BLUE_BOT,
            lipCol: BS_BLUE_LIP,
            lipH: 5 * k,
            borderW: 3.2 * k,
            radius: 9 * k,
          });
          drawBrawlText(ctx, '❚❚', w * 0.5, 24 * k, {
            size: Math.round(21 * k),
            slant: 0,
            color: '#ffffff',
          });
          drawBrawlText(ctx, '暂停', w * 0.5, 49 * k, {
            size: Math.round(13 * k),
            color: '#ffffff',
          });
        },
        { scale: 1 - homePress * 0.05, offsetY: homePress * 3 * k },
      );
    }

    // 2. 顶部中央：红蓝双阵营徽章 + 倒计时与风向斜切横条（1:1 复刻 B5 顶栏！）
    const alive0 = sim.worms.filter(w => w.team === 0 && w.alive).length;
    const alive1 = sim.worms.filter(w => w.team === 1 && w.alive).length;
    const timerSec = Math.max(0, Math.ceil(sim.turnTimer));
    const urgent = (sim.phase === 'turn' || sim.phase === 'retreat') && timerSec <= 5;
    const windVal = Math.round(Math.abs(sim.wind) * 10) / 10;
    const windArrows =
      Math.abs(sim.wind) < 0.08 ? '·' : sim.wind > 0 ? (Math.abs(sim.wind) > 0.45 ? '▸▸' : '▸') : Math.abs(sim.wind) > 0.45 ? '◂◂' : '◂';
    const windDirWord = Math.abs(sim.wind) < 0.08 ? '无风' : sim.wind > 0 ? '顺风' : '逆风';

    const topW = Math.round(670 * k);
    const topH = Math.round(64 * k);
    this.qTopBar.update(
      L,
      Math.round(this.W * 0.50),
      topY,
      topW,
      topH,
      `top|${alive0}|${alive1}|${timerSec}|${urgent}|${sim.phase}|${windDirWord}|${windArrows}|${windVal.toFixed(1)}`,
      (ctx, w, h) => {
        // 中央深蓝计时风向胶囊
        const midW = 246 * k;
        const midX = (w - midW) * 0.5;
        drawSkewPanel(ctx, midX, 8 * k, midW, h - 18 * k, {
          skew: -0.12,
          topCol: urgent ? BS_RED_TOP : '#1e58c9',
          botCol: urgent ? BS_RED_BOT : '#0f3282',
          lipCol: '#081a47',
          lipH: 4 * k,
          borderW: 3.2 * k,
          radius: 8 * k,
        });
        const phaseTxt = sim.phase === 'retreat' ? `撤离 ${timerSec}秒` : `⏱ ${timerSec}秒`;
        drawBrawlText(ctx, `${phaseTxt} | ${windDirWord} ${windArrows} ${windVal.toFixed(1)}`, w * 0.5, h * 0.45, {
          size: Math.round(16.5 * k),
          color: urgent ? '#fff280' : '#ffffff',
          maxWidth: midW - 18 * k,
        });

        // 左侧红底【肥鸭帮 X只】
        const sideW = 192 * k;
        drawSkewPanel(ctx, midX - sideW - 8 * k, 6 * k, sideW, h - 16 * k, {
          skew: -0.12,
          topCol: BS_RED_TOP,
          botCol: BS_RED_BOT,
          lipCol: BS_RED_LIP,
          lipH: 5 * k,
          borderW: 3.4 * k,
          radius: 8 * k,
          glowCol: sim.activeTeam === 0 ? '#ffe938' : undefined,
          glowW: 4 * k,
        });
        drawBrawlIcon(ctx, 'crest_duck', midX - sideW + 24 * k, h * 0.44, 52 * k);
        drawBrawlText(ctx, `${TEAM_NAMES[0]} ${alive0}只`, midX - sideW * 0.40, h * 0.46, {
          size: Math.round(18 * k),
          color: '#ffffff',
        });

        // 右侧蓝底【恶鹅帮 X只】
        const rx = midX + midW + 8 * k;
        drawSkewPanel(ctx, rx, 6 * k, sideW, h - 16 * k, {
          skew: -0.12,
          topCol: BS_SKY_TOP,
          botCol: BS_SKY_BOT,
          lipCol: BS_SKY_LIP,
          lipH: 5 * k,
          borderW: 3.4 * k,
          radius: 8 * k,
          glowCol: sim.activeTeam === 1 ? '#ffe938' : undefined,
          glowW: 4 * k,
        });
        drawBrawlIcon(ctx, 'crest_goose', rx + 30 * k, h * 0.44, 50 * k);
        drawBrawlText(ctx, `${TEAM_NAMES[1]} ${alive1}只`, rx + sideW * 0.58, h * 0.46, {
          size: Math.round(18 * k),
          color: '#ffffff',
        });
      },
    );

    // 关卡/词条提示小条（不挡视野）
    if (sim.mutators.size > 0) {
      const mNames = [...sim.mutators].map(m => MUTATOR_TEXT[m].name).join(' + ');
      this.qMutPill.update(
        L,
        Math.round(this.W * 0.50),
        topY + Math.round(46 * k),
        Math.round(320 * k),
        Math.round(30 * k),
        `mut|${mNames}`,
        (ctx, w, h) => {
          drawSkewPanel(ctx, 8 * k, 2 * k, w - 16 * k, h - 6 * k, {
            skew: -0.1,
            topCol: BS_PURPLE_TOP,
            botCol: BS_PURPLE_BOT,
            lipCol: BS_PURPLE_LIP,
            lipH: 2 * k,
            borderW: 2.4 * k,
            radius: 6 * k,
          });
          drawBrawlText(ctx, `乱斗词条: ${mNames}`, w * 0.5, h * 0.45, {
            size: Math.round(12.5 * k),
            color: '#ffe94a',
            maxWidth: w - 28 * k,
          });
        },
      );
    }

    // 3. 右下角：4 张荒野斜切武器卡 + 【军火库】 + 【收手跳过 ►►】（1:1 复刻 B5 右下！）
    const curW = sim.weapon;
    const slots: WeaponId[] =
      sim.playRule === 'cards'
        ? [0, 1, 2, 3].map(i => sim.cardHand[i] ?? 'bazooka')
        : [...DEFAULT_QUICK_WEAPONS];
    if (sim.playRule !== 'cards' && !slots.includes(curW)) {
      slots[3] = curW;
    }
    this.shownQuickSlots = slots;

    const cardW = Math.round(118 * k);
    const cardH = Math.round(142 * k);
    const cardGap = Math.round(116 * k);
    const trayRightX = Math.round(this.W - 14 * k - cardW * 0.5);
    const cardY = Math.round(this.H - 8 * k - cardH * 0.5);

    for (let i = 0; i < 4; i++) {
      const cx = trayRightX - (3 - i) * cardGap;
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

      this.qCards[i].update(
        L,
        cx,
        cardY - (selected ? Math.round(5 * k) : 0),
        cardW,
        cardH,
        `wc${i}|${wid}|${selected}|${usable}|${infinite ? 'inf' : ammo}|${sim.playRule}|${cost}`,
        (ctx, w, h) => {
          drawSkewPanel(ctx, 8 * k, 8 * k, w - 16 * k, h - 18 * k, {
            skew: -0.09,
            topCol: !usable ? '#4a556e' : selected ? '#29a8ff' : '#1e78e6',
            botCol: !usable ? '#2a3142' : selected ? '#0d5bd6' : '#0f459e',
            lipCol: !usable ? '#161b26' : '#072766',
            lipH: 6 * k,
            borderW: 3.6 * k,
            radius: 10 * k,
            glowCol: selected ? '#ffe938' : undefined,
            glowW: selected ? 6 * k : 0,
          });

          // 左上序号小方牌
          drawSkewBadge(
            ctx,
            sim.playRule === 'cards' ? `${cost}费` : `${i + 1}`,
            25 * k,
            21 * k,
            sim.playRule === 'cards' ? 38 * k : 26 * k,
            22 * k,
            selected ? BS_YELLOW_TOP : '#dcebff',
            selected ? BS_YELLOW_BOT : '#a8c6f0',
            '#3c5380',
            Math.round(13 * k),
          );

          ctx.save();
          if (!usable) ctx.filter = 'grayscale(0.85) brightness(0.75)';
          drawBrawlIcon(ctx, WEAPON_ICON_MAP[wid], w * 0.52, 58 * k, 78 * k);
          ctx.restore();

          drawBrawlText(ctx, WEAPON_TEXT[wid].name, w * 0.5, 101 * k, {
            size: Math.round(14.5 * k),
            color: '#ffffff',
            maxWidth: w - 22 * k,
          });

          const ammoTxt = sim.playRule === 'cards' ? `火药${cost}` : infinite ? '∞' : `×${Math.max(0, ammo)}`;
          drawBrawlText(ctx, ammoTxt, w * 0.5, 121 * k, {
            size: Math.round((infinite && sim.playRule !== 'cards' ? 20 : 16) * k),
            color: selected ? '#ffe94a' : '#e6f2ff',
          });
        },
        { scale: (selected ? 1.03 : 1) * (1 - cPress * 0.05), offsetY: cPress * 3 * k },
      );
    }

    // 武器卡上方右侧：【收手跳过 ►►】与【全武库 8 格】胶囊
    const pillY = cardY - Math.round(cardH * 0.5 + 24 * k);
    const skipW = Math.round(132 * k);
    const skipH = Math.round(42 * k);
    const skipPress = this.skipSp.step(0, dt);
    this.qSkipBtn.update(
      L,
      Math.round(this.W - 16 * k - skipW * 0.5),
      pillY,
      skipW,
      skipH,
      'skipBtn',
      (ctx, w, h) => {
        drawSkewPanel(ctx, 6 * k, 3 * k, w - 12 * k, h - 9 * k, {
          skew: -0.1,
          topCol: BS_BLUE_TOP,
          botCol: BS_BLUE_BOT,
          lipCol: BS_BLUE_LIP,
          lipH: 4 * k,
          borderW: 3.0 * k,
          radius: 8 * k,
        });
        drawBrawlText(ctx, '收手跳过 ▸▸', w * 0.5, h * 0.44, {
          size: Math.round(14.5 * k),
          color: '#ffffff',
        });
      },
      { scale: 1 - skipPress * 0.05 },
    );

    if (sim.playRule !== 'cards') {
      const crW = Math.round(122 * k);
      const crH = Math.round(42 * k);
      const crPress = this.crateSp.step(this.crateOpen ? 0.2 : 0, dt);
      this.qCrateBtn.update(
        L,
        Math.round(this.W - 22 * k - skipW - crW * 0.5),
        pillY,
        crW,
        crH,
        `crBtn|${this.crateOpen}`,
        (ctx, w, h) => {
          drawSkewPanel(ctx, 6 * k, 3 * k, w - 12 * k, h - 9 * k, {
            skew: -0.1,
            topCol: this.crateOpen ? BS_YELLOW_TOP : BS_PURPLE_TOP,
            botCol: this.crateOpen ? BS_YELLOW_BOT : BS_PURPLE_BOT,
            lipCol: this.crateOpen ? BS_YELLOW_LIP : BS_PURPLE_LIP,
            lipH: 4 * k,
            borderW: 3.0 * k,
            radius: 8 * k,
          });
          drawBrawlText(ctx, this.crateOpen ? '收起武库 ▾' : '全部武器 ▴', w * 0.5, h * 0.44, {
            size: Math.round(14.5 * k),
            color: '#ffffff',
          });
        },
        { scale: 1 - crPress * 0.04 },
      );
    }

    // 手雷引信秒数 / 空袭方向调节胶囊
    if ((curW === 'grenade' || curW === 'airstrike') && !this.crateOpen) {
      const optW = Math.round(136 * k);
      const optH = Math.round(42 * k);
      const optPress = this.optSp.step(0, dt);
      const optTxt =
        curW === 'grenade'
          ? `引信 ${Math.round(sim.grenadeFuse)}秒 ↻`
          : sim.strikeDir >= 0
            ? '向右轰炸 ↻'
            : '向左轰炸 ↻';
      this.qOptBtn.update(
        L,
        trayRightX - 3 * cardGap,
        pillY,
        optW,
        optH,
        `opt|${optTxt}`,
        (ctx, w, h) => {
          drawSkewPanel(ctx, 6 * k, 3 * k, w - 12 * k, h - 9 * k, {
            skew: -0.1,
            topCol: BS_ORANGE_TOP,
            botCol: BS_ORANGE_BOT,
            lipCol: BS_ORANGE_LIP,
            lipH: 4 * k,
            borderW: 3.0 * k,
            radius: 8 * k,
          });
          drawBrawlText(ctx, optTxt, w * 0.5, h * 0.44, {
            size: Math.round(14.5 * k),
            color: '#ffffff',
          });
        },
        { scale: 1 - optPress * 0.05 },
      );
    }

    // 8 格全武器库弹出抽屉
    const rackV = this.rackSp.step(this.crateOpen ? 1 : 0, dt);
    if (rackV > 0.04 && sim.playRule !== 'cards') {
      const rW = Math.round(468 * k);
      const rH = Math.round(256 * k);
      this.qRackModal.update(
        L,
        Math.round(this.W - 18 * k - rW * 0.5),
        Math.round(pillY - 26 * k - rH * 0.5),
        rW,
        rH,
        `rack|${curW}|${WEAPON_IDS.map(w => sim.ammoLeft(sim.activeTeam, w)).join(',')}`,
        (ctx, w, h) => {
          drawSkewPanel(ctx, 10 * k, 8 * k, w - 20 * k, h - 18 * k, {
            skew: -0.04,
            topCol: BS_NAVY_TOP,
            botCol: BS_NAVY_BOT,
            lipCol: BS_NAVY_LIP,
            lipH: 6 * k,
            borderW: 3.8 * k,
            radius: 11 * k,
          });
          drawBrawlText(ctx, `战术军火库 · 当前：${WEAPON_TEXT[curW].name}`, w * 0.5, 28 * k, {
            size: Math.round(16.5 * k),
            color: '#ffe94a',
          });

          const cellW = (w - 52 * k) / 4;
          const cellH = 92 * k;
          for (let idx = 0; idx < WEAPON_IDS.length; idx++) {
            const wid = WEAPON_IDS[idx];
            const c = idx % 4;
            const r = Math.floor(idx / 4);
            const x0 = 20 * k + c * (cellW + 4 * k);
            const y0 = 46 * k + r * (cellH + 6 * k);
            const sel = wid === curW;
            const left = sim.ammoLeft(sim.activeTeam, wid);
            const inf = WEAPONS[wid].ammo < 0 || left < 0;
            const ok = sim.canUse(sim.activeTeam, wid) && (inf || left > 0);

            drawSkewPanel(ctx, x0, y0, cellW, cellH, {
              skew: -0.05,
              topCol: !ok ? '#3d465c' : sel ? BS_SKY_TOP : '#24488f',
              botCol: !ok ? '#252b3b' : sel ? BS_SKY_BOT : '#152c61',
              lipCol: '#0b1636',
              lipH: 3 * k,
              borderW: 2.6 * k,
              radius: 7 * k,
              glowCol: sel ? '#ffe938' : undefined,
              glowW: 4 * k,
            });
            drawBrawlIcon(ctx, WEAPON_ICON_MAP[wid], x0 + cellW * 0.5, y0 + 36 * k, 52 * k);
            drawBrawlText(ctx, WEAPON_TEXT[wid].name, x0 + cellW * 0.5, y0 + 68 * k, {
              size: Math.round(12 * k),
              color: '#ffffff',
              maxWidth: cellW - 8 * k,
            });
            drawBrawlText(ctx, inf ? '∞' : `×${Math.max(0, left)}`, x0 + cellW - 14 * k, y0 + 16 * k, {
              size: Math.round(12.5 * k),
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
        Math.round(124 * k),
        Math.round(124 * k),
        `stk|${Math.round(sx * 10)}|${Math.round(sy * 10)}`,
        (ctx, w, h) => {
          ctx.beginPath();
          ctx.arc(w * 0.5, h * 0.5, 46 * k, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(14, 22, 48, 0.72)';
          ctx.fill();
          ctx.lineWidth = 3.5 * k;
          ctx.strokeStyle = BS_INK;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(w * 0.5 + sx * 20 * k, h * 0.5 + sy * 20 * k, 22 * k, 0, Math.PI * 2);
          ctx.fillStyle = BS_YELLOW_TOP;
          ctx.fill();
          ctx.lineWidth = 3.2 * k;
          ctx.strokeStyle = BS_INK;
          ctx.stroke();
        },
      );
      this.qJumpBtn.update(
        L,
        this.stickHome.x + Math.round(108 * k),
        this.stickHome.y + Math.round(18 * k),
        Math.round(86 * k),
        Math.round(50 * k),
        'wJump',
        (ctx, w, h) => {
          drawSkewPanel(ctx, 5 * k, 4 * k, w - 10 * k, h - 11 * k, {
            topCol: BS_GREEN_TOP,
            botCol: BS_GREEN_BOT,
            lipCol: BS_GREEN_LIP,
            lipH: 4 * k,
            borderW: 3 * k,
            radius: 8 * k,
          });
          drawBrawlText(ctx, '前跳', w * 0.5, h * 0.44, { size: Math.round(16 * k) });
        },
      );
      this.qFlipBtn.update(
        L,
        this.stickHome.x + Math.round(108 * k),
        this.stickHome.y - Math.round(38 * k),
        Math.round(86 * k),
        Math.round(50 * k),
        'wFlip',
        (ctx, w, h) => {
          drawSkewPanel(ctx, 5 * k, 4 * k, w - 10 * k, h - 11 * k, {
            topCol: BS_SKY_TOP,
            botCol: BS_SKY_BOT,
            lipCol: BS_SKY_LIP,
            lipH: 4 * k,
            borderW: 3 * k,
            radius: 8 * k,
          });
          drawBrawlText(ctx, '后空翻', w * 0.5, h * 0.44, { size: Math.round(15 * k) });
        },
      );
      this.qFireBtn.update(
        L,
        Math.round(this.W - 82 * k),
        Math.round(pillY - 56 * k),
        Math.round(128 * k),
        Math.round(58 * k),
        `wFire|${sim.charging ? Math.round(sim.charge * 20) : 0}`,
        (ctx, w, h) => {
          drawSkewPanel(ctx, 6 * k, 4 * k, w - 12 * k, h - 12 * k, {
            topCol: BS_YELLOW_TOP,
            botCol: BS_YELLOW_BOT,
            lipCol: BS_YELLOW_LIP,
            lipH: 5 * k,
            borderW: 3.4 * k,
            radius: 9 * k,
          });
          drawBrawlText(ctx, sim.charging ? `${Math.round(sim.charge * 100)}%` : '蓄力开火', w * 0.5, h * 0.45, {
            size: Math.round(18 * k),
          });
        },
      );
    } else if (!this.overviewOn && sim.moveStyle === 'sling') {
      const leapArmed = sim.slingLeapArmed && sim.slingLeapsLeft > 0;
      this.qJumpBtn.update(
        L,
        Math.round(82 * k),
        Math.round(this.H - 46 * k),
        Math.round(132 * k),
        Math.round(54 * k),
        `sLeap|${leapArmed}|${sim.slingLeapsLeft}`,
        (ctx, w, h) => {
          drawSkewPanel(ctx, 6 * k, 4 * k, w - 12 * k, h - 12 * k, {
            topCol: leapArmed ? BS_GREEN_TOP : BS_SKY_TOP,
            botCol: leapArmed ? BS_GREEN_BOT : BS_SKY_BOT,
            lipCol: leapArmed ? BS_GREEN_LIP : BS_SKY_LIP,
            lipH: 5 * k,
            borderW: 3.2 * k,
            radius: 8 * k,
          });
          drawBrawlText(
            ctx,
            sim.slingLeapsLeft <= 0 ? '飞跃已用' : leapArmed ? '飞跃瞄准中' : '切换飞跃',
            w * 0.5,
            h * 0.45,
            { size: Math.round(16 * k) },
          );
        },
      );
    }

    // 5. 拉弓实时【仰角 42° · 力度 78%】亮黄描边读数牌（对应 B5 发射台旁读数签！）
    if (ctrl.sling?.active) {
      const aw = sim.activeWorm;
      const anchor = aw
        ? worldToUi(V3(aw.x + aw.facing * 1.35, aw.y + 0.55, 0))
        : { x: ctrl.sling.startX, y: ctrl.sling.startY - 36, z: 0 };
      const sx = Math.max(118 * k, Math.min(this.W - 118 * k, anchor.z < 1 ? anchor.x : ctrl.sling.startX));
      const sy = Math.max(84 * k, Math.min(this.H - 165 * k, anchor.z < 1 ? anchor.y : ctrl.sling.startY - 36));
      const tagTxt = ctrl.sling.cancel
        ? '松手取消发射'
        : `${ctrl.sling.fine ? '微调 · ' : ''}仰角 ${ctrl.sling.angleDeg}° · 力度 ${ctrl.sling.powerPct}%`;

      this.qSlingTag.update(
        L,
        sx,
        sy,
        Math.round(218 * k),
        Math.round(42 * k),
        `slg|${tagTxt}|${ctrl.sling.cancel}`,
        (ctx, w, h) => {
          drawSkewPanel(ctx, 6 * k, 4 * k, w - 12 * k, h - 10 * k, {
            skew: -0.12,
            topCol: ctrl.sling?.cancel ? BS_RED_TOP : '#1f2b4d',
            botCol: ctrl.sling?.cancel ? BS_RED_BOT : '#0e152b',
            lipCol: '#060a17',
            lipH: 3 * k,
            borderW: 2.8 * k,
            borderCol: ctrl.sling?.cancel ? BS_INK : '#ffe438',
            radius: 7 * k,
          });
          drawBrawlText(ctx, tagTxt, w * 0.5, h * 0.46, {
            size: Math.round(15.5 * k),
            color: ctrl.sling?.cancel ? '#ffffff' : '#ffe94a',
          });
        },
      );
    }

    // 6. 世界角色头顶高对比荒野分段血条（1:1 对应 B5 角色头顶！）
    this.drawWormBrawlBars(sim, k);
  }

  private drawWormBrawlBars(sim: Sim, k: number): void {
    const L = this.L;
    const placed: Array<{ x: number; y: number }> = [];
    const barScale = this.overviewOn ? 0.78 : 1.0;
    const wBox = Math.round(148 * k * barScale);
    const hBox = Math.round(52 * k * barScale);
    const isSmash = sim.isRoastMode();

    for (let i = 0; i < MAX_WORMS_UI; i++) {
      const w: Worm | undefined = sim.worms[i];
      if (!w || !w.alive) continue;

      const isAct = w.id === sim.activeId && sim.phase !== 'over';
      const bSc = w.bodyScale || 1;
      const headY = w.y + (w.bird === 'goose' ? 1.72 : 1.38) * bSc;
      const p = worldToUi(V3(w.x, headY, 0));
      if (p.z >= 1 || p.x < -20 || p.x > this.W + 20 || p.y < -20 || p.y > this.H + 20) continue;

      const px = Math.max(wBox * 0.52, Math.min(this.W - wBox * 0.52, p.x));
      let py = Math.max(82 * k, Math.min(this.H - 64 * k, p.y));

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
        `wb|${w.name}|${w.team}|${w.isBoss}|${isAct}|${isSmash}|${hpInt}`,
        (ctx, cw, ch) => {
          const s = barScale;
          if (w.isBoss) {
            drawBrawlIcon(ctx, 'crown', cw * 0.16, 15 * k * s, 24 * k * s);
          }
          drawBrawlText(ctx, w.name, cw * (w.isBoss ? 0.56 : 0.50), 15 * k * s, {
            size: Math.round(14.5 * k * s),
            color: isAct ? '#ffe94a' : '#ffffff',
            maxWidth: cw - 20 * k * s,
          });

          const bx = 10 * k * s;
          const by = 27 * k * s;
          const bw = cw - 20 * k * s;
          const bh = 18 * k * s;
          const fTop = isSmash ? '#ff9d2e' : w.team === 0 ? '#57f55e' : '#ff5e4d';
          const fBot = isSmash ? '#d9480f' : w.team === 0 ? '#1cc432' : '#c92020';
          drawBrawlProgressBar(ctx, bx, by, bw, bh, hpRatio, fTop, fBot, -0.1);

          // 血条格线
          ctx.save();
          ctx.strokeStyle = 'rgba(9, 14, 28, 0.45)';
          ctx.lineWidth = 1.4 * k * s;
          for (let seg = 1; seg < 4; seg++) {
            const lx = bx + (bw - 34 * k * s) * (seg / 4);
            ctx.beginPath();
            ctx.moveTo(lx, by + 2);
            ctx.lineTo(lx - 2, by + bh - 2);
            ctx.stroke();
          }
          ctx.restore();

          drawBrawlText(ctx, isSmash ? `${hpInt}%` : `${hpInt}`, bx + bw - 6 * k * s, by + bh * 0.52, {
            size: Math.round(13 * k * s),
            align: 'right',
            color: '#ffffff',
          });
        },
      );
    }
  }

  dispose(): void {
    for (const q of this.allQuads()) q.dispose();
  }
}
