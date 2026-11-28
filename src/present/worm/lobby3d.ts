// 《嘎嘎乱炸》A1 荒野乱斗（Brawl Stars）1536×1024 像素级对位主界面与 B1-B4 子系统（WormLobby）
// 第一阶段：全部控件尺寸、斜率、破框叠压、四切面斜接高光、紧字距立体挤出字严格对齐 1536×1024 原画量尺；
// 第二阶段：通过 UiViewport 9 锚点（ax, ay）自适应 16:9 / 20:9 等多比例屏幕并保留右上角微信胶囊安全区。
import {
  BOSS_STAGE_IDS,
  CAMPAIGN_STAGES,
  CHEST_COIN_COST,
  HERO_IDS,
  HERO_SPECS,
  PASS_TOKENS_PER_TIER,
  QUEST_DEFS,
  canUpgradeHero,
  computeHeroStats,
  getStageSpec,
  hasAnyHeroUpgradeable,
  heroCardsNeed,
  heroCoinsNeed,
  heroEvoStars,
  isPassChestClaimable,
  isQuestClaimable,
  nextClaimableJourney,
  nextUpcomingJourney,
  questTarget,
  type ChestRewardResult,
  type HeroId,
  type LobbyEventMode,
  type QuestId,
  type SaveData,
} from '../../core/worm/campaign';
import { MUTATOR_IDS, type MutatorId } from '../../core/worm/data';
import { BIOME_NAME, MUTATOR_TEXT } from '../../core/worm/names';
import type { UiLayer } from '../ui3d/layer';
import { Spring } from '../ui3d/vox';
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
  drawA1CommanderAvatar,
  drawBrawlBanner,
  drawBrawlFx,
  drawBrawlIcon,
  drawBrawlProgressBar,
  drawBrawlText,
  drawCircleCountBadge,
  drawHeroAvatarCard,
  drawHeroPortrait,
  drawSkewBadge,
  drawSkewPanel,
  makeUiViewport,
  traceSkewRoundedRect,
  type BrawlIconId,
  type UiViewport,
} from './brawlUiKit';
import type { PlazaFocusMode } from './plaza3d';

export type LobbySubScreen = 'hidden' | 'home' | 'brawlers' | 'events' | 'quests' | 'chest';

export interface LobbyActions {
  onSelectStage?: (stageId: number) => void;
  onSelectEventMode?: (mode: LobbyEventMode) => void;
  onSelectBossStage?: (stageId: number) => void;
  onSelectCaptain?: (heroId: HeroId) => void;
  onUpgradeOrUnlockHero?: (heroId: HeroId) => void;
  onClaimJourney?: () => void;
  onClaimQuest?: (qid: QuestId) => void;
  onClaimPassChest?: () => void;
  onBeginChestSession?: () => boolean;
  onTapChest?: () => void;
  onHeroEmote?: () => void;
  onHeroRotate?: (dx: number) => void;
  onStartBattle?: () => void;
  onStartCampaign?: (stageId: number) => void;
  onStartBrawl?: (mutators: MutatorId[]) => void;
  onOpenGallery?: () => void;
  onPullSlot?: (rolled: MutatorId[]) => void;
}

const RARITY_PALETTE: Record<string, { top: string; bot: string; lip: string; stars: number }> = {
  starter: { top: '#3aa0ff', bot: '#155cd6', lip: '#093482', stars: 1 },
  rare: { top: '#47ed58', bot: '#16a62c', lip: '#0a5e18', stars: 2 },
  super_rare: { top: '#33dcff', bot: '#0c84d9', lip: '#064a80', stars: 2 },
  epic: { top: '#be4dff', bot: '#7517db', lip: '#410982', stars: 3 },
  legendary: { top: '#ffe038', bot: '#df8a08', lip: '#854b00', stars: 5 },
};

const QUEST_ICONS: BrawlIconId[] = ['crest_goose', 'w_bazooka', 'trophy', 'w_banana'];

export class WormLobby {
  mode: LobbySubScreen = 'home';
  inspectHeroId: HeroId = 'snowball';
  rolledMutators: MutatorId[] = ['twin', 'roast', 'swap'];

  private vp: UiViewport = makeUiViewport(1536, 1024);
  private actions: LobbyActions;

  // 共享顶栏与导航组件
  private qJourney: BrawlQuad;
  private qCoins: BrawlQuad;
  private qGems: BrawlQuad;
  private qGallery: BrawlQuad;
  private qTopBack: BrawlQuad;
  private qPageTitle: BrawlQuad;

  // A1 主界面组件
  private qSides: [BrawlQuad, BrawlQuad, BrawlQuad];
  private qHeroPlate: BrawlQuad;
  private qHeroPrev: BrawlQuad;
  private qHeroNext: BrawlQuad;
  private qEventMini: BrawlQuad;
  private qPlayBig: BrawlQuad;

  // B1 英雄养成觉醒页组件
  private qBrLeftTop: BrawlQuad;
  private qBrLeftBot: BrawlQuad;
  private qBrDossier: BrawlQuad;
  private qBrCards: BrawlQuad[] = [];
  private qBrBack: BrawlQuad;
  private qBrEquip: BrawlQuad;
  private qBrUpgrade: BrawlQuad;

  // B2 三大赛事页组件
  private qEvCols: [BrawlQuad, BrawlQuad, BrawlQuad];
  private qEvStart: BrawlQuad;

  // B3 战令与悬赏页组件
  private qPassTrack: BrawlQuad;
  private qQuestHead: BrawlQuad;
  private qQuests: BrawlQuad[] = [];

  // B4 爆裂开箱演出页组件
  private qChestConfettiL: BrawlQuad;
  private qChestConfettiR: BrawlQuad;
  private qChestRibbon: BrawlQuad;
  private qChestHeroCard: BrawlQuad;
  private qChestLootStack: BrawlQuad;
  private qChestClaimBtn: BrawlQuad;
  private qChestAgainBtn: BrawlQuad;

  // 弹簧物理反馈
  private playSp = new Spring(320, 17);
  private evMiniSp = new Spring(320, 18);
  private sideSp = [new Spring(320, 18), new Spring(320, 18), new Spring(320, 18)];
  private arrowLSp = new Spring(340, 18);
  private arrowRSp = new Spring(340, 18);
  private backSp = new Spring(320, 18);
  private equipSp = new Spring(320, 18);
  private upgSp = new Spring(320, 18);
  private evColSp = [new Spring(310, 18), new Spring(310, 18), new Spring(310, 18)];
  private evGoSp = new Spring(310, 17);
  private passSp = new Spring(310, 18);
  private questSp = [new Spring(310, 18), new Spring(310, 18), new Spring(310, 18), new Spring(310, 18)];
  private chestPopSp = new Spring(260, 15);
  private chestClaimSp = new Spring(320, 18);
  private chestAgainSp = new Spring(320, 18);

  // 拖拽旋转英雄状态
  private draggingHero = false;
  private dragPid = -1;
  private dragStartX = 0;
  private dragStartY = 0;
  private dragLastX = 0;
  private dragMoved = 0;

  constructor(private L: UiLayer, actions: LobbyActions = {}) {
    this.actions = actions;
    const host = L.text.scene;

    this.qJourney = new BrawlQuad(host, 24);
    this.qCoins = new BrawlQuad(host, 24);
    this.qGems = new BrawlQuad(host, 24);
    this.qGallery = new BrawlQuad(host, 24);
    this.qTopBack = new BrawlQuad(host, 26);
    this.qPageTitle = new BrawlQuad(host, 25);

    this.qSides = [new BrawlQuad(host, 24), new BrawlQuad(host, 24), new BrawlQuad(host, 24)];
    this.qHeroPlate = new BrawlQuad(host, 24);
    this.qHeroPrev = new BrawlQuad(host, 25);
    this.qHeroNext = new BrawlQuad(host, 25);
    this.qEventMini = new BrawlQuad(host, 25);
    this.qPlayBig = new BrawlQuad(host, 26);

    this.qBrLeftTop = new BrawlQuad(host, 24);
    this.qBrLeftBot = new BrawlQuad(host, 24);
    this.qBrDossier = new BrawlQuad(host, 24);
    for (let i = 0; i < HERO_IDS.length; i++) {
      this.qBrCards.push(new BrawlQuad(host, 25));
    }
    this.qBrBack = new BrawlQuad(host, 26);
    this.qBrEquip = new BrawlQuad(host, 26);
    this.qBrUpgrade = new BrawlQuad(host, 26);

    this.qEvCols = [new BrawlQuad(host, 24), new BrawlQuad(host, 24), new BrawlQuad(host, 24)];
    this.qEvStart = new BrawlQuad(host, 26);

    this.qPassTrack = new BrawlQuad(host, 24);
    this.qQuestHead = new BrawlQuad(host, 25);
    for (let i = 0; i < QUEST_DEFS.length; i++) {
      this.qQuests.push(new BrawlQuad(host, 25));
    }

    this.qChestConfettiL = new BrawlQuad(host, 23);
    this.qChestConfettiR = new BrawlQuad(host, 23);
    this.qChestRibbon = new BrawlQuad(host, 26);
    this.qChestHeroCard = new BrawlQuad(host, 26);
    this.qChestLootStack = new BrawlQuad(host, 26);
    this.qChestClaimBtn = new BrawlQuad(host, 27);
    this.qChestAgainBtn = new BrawlQuad(host, 27);
  }

  get plazaFocus(): PlazaFocusMode {
    return this.mode === 'hidden' ? 'home' : this.mode;
  }

  private hideAllQuads(): void {
    for (const q of this.allQuads()) q.hide();
  }

  private allQuads(): BrawlQuad[] {
    return [
      this.qJourney,
      this.qCoins,
      this.qGems,
      this.qGallery,
      this.qTopBack,
      this.qPageTitle,
      ...this.qSides,
      this.qHeroPlate,
      this.qHeroPrev,
      this.qHeroNext,
      this.qEventMini,
      this.qPlayBig,
      this.qBrLeftTop,
      this.qBrLeftBot,
      this.qBrDossier,
      ...this.qBrCards,
      this.qBrBack,
      this.qBrEquip,
      this.qBrUpgrade,
      ...this.qEvCols,
      this.qEvStart,
      this.qPassTrack,
      this.qQuestHead,
      ...this.qQuests,
      this.qChestConfettiL,
      this.qChestConfettiR,
      this.qChestRibbon,
      this.qChestHeroCard,
      this.qChestLootStack,
      this.qChestClaimBtn,
      this.qChestAgainBtn,
    ];
  }

  setMode(m: LobbySubScreen): void {
    this.mode = m;
    this.draggingHero = false;
    this.dragPid = -1;
    this.hideAllQuads();
    if (m === 'chest') {
      this.chestPopSp.v = 0;
      this.chestPopSp.x = 0;
    }
  }

  triggerLeverSpin(): MutatorId[] {
    const pool = [...MUTATOR_IDS];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    this.rolledMutators = pool.slice(0, 3);
    this.evColSp[1].kick(12);
    this.actions.onPullSlot?.(this.rolledMutators);
    return this.rolledMutators;
  }

  layout(w: number, h: number): void {
    this.vp = makeUiViewport(w, h);
  }

  // ================================================================ 指针事件处理

  pointer(type: string, id: number, x: number, y: number, save: SaveData): boolean {
    if (this.mode === 'hidden') return false;

    if (type === 'up' || type === 'cancel') {
      if (id === this.dragPid) {
        if (type === 'up' && this.dragMoved < 10 && (this.mode === 'home' || this.mode === 'brawlers')) {
          this.actions.onHeroEmote?.();
        }
        this.draggingHero = false;
        this.dragPid = -1;
      }
      return true;
    }

    if (type === 'move') {
      if (this.draggingHero && id === this.dragPid) {
        const dx = x - this.dragLastX;
        this.dragLastX = x;
        this.dragMoved = Math.max(this.dragMoved, Math.hypot(x - this.dragStartX, y - this.dragStartY));
        this.actions.onHeroRotate?.(dx * 0.013);
      }
      return true;
    }

    if (type !== 'down') return false;

    if (this.mode === 'home') {
      if (this.qJourney.hit(x, y)) {
        if (nextClaimableJourney(save)) {
          this.actions.onClaimJourney?.();
        } else {
          this.setMode('quests');
        }
        return true;
      }
      if (this.qGallery.hit(x, y)) {
        this.actions.onOpenGallery?.();
        return true;
      }
      if (this.qSides[0].hit(x, y)) {
        this.sideSp[0].kick(12);
        this.inspectHeroId = save.captainId;
        this.setMode('brawlers');
        return true;
      }
      if (this.qSides[1].hit(x, y)) {
        this.sideSp[1].kick(12);
        this.setMode('quests');
        return true;
      }
      if (this.qSides[2].hit(x, y)) {
        this.sideSp[2].kick(12);
        if (this.actions.onBeginChestSession?.()) {
          this.setMode('chest');
        }
        return true;
      }
      if (this.qHeroPrev.hit(x, y, 8)) {
        this.arrowLSp.kick(13);
        this.cycleUnlockedCaptain(save, -1);
        return true;
      }
      if (this.qHeroNext.hit(x, y, 8)) {
        this.arrowRSp.kick(13);
        this.cycleUnlockedCaptain(save, 1);
        return true;
      }
      if (this.qHeroPlate.hit(x, y)) {
        this.inspectHeroId = save.captainId;
        this.setMode('brawlers');
        return true;
      }
      if (this.qEventMini.hit(x, y)) {
        this.evMiniSp.kick(12);
        this.setMode('events');
        return true;
      }
      if (this.qPlayBig.hit(x, y)) {
        this.playSp.kick(14);
        this.actions.onStartBattle?.();
        return true;
      }

      this.draggingHero = true;
      this.dragPid = id;
      this.dragStartX = x;
      this.dragStartY = y;
      this.dragLastX = x;
      this.dragMoved = 0;
      return true;
    }

    if (this.mode === 'brawlers') {
      if (this.qBrBack.hit(x, y) || this.qTopBack.hit(x, y)) {
        this.backSp.kick(12);
        this.setMode('home');
        return true;
      }
      for (let i = 0; i < HERO_IDS.length; i++) {
        if (this.qBrCards[i].hit(x, y, 2)) {
          const hid = HERO_IDS[i];
          this.inspectHeroId = hid;
          if (save.heroes[hid]?.unlocked) {
            this.actions.onSelectCaptain?.(hid);
          }
          return true;
        }
      }
      if (this.qBrEquip.hit(x, y)) {
        this.equipSp.kick(12);
        if (save.heroes[this.inspectHeroId]?.unlocked) {
          this.actions.onSelectCaptain?.(this.inspectHeroId);
        }
        return true;
      }
      if (this.qBrUpgrade.hit(x, y)) {
        this.upgSp.kick(12);
        this.actions.onUpgradeOrUnlockHero?.(this.inspectHeroId);
        return true;
      }
      if (x < this.vp.w * 0.40) {
        this.draggingHero = true;
        this.dragPid = id;
        this.dragStartX = x;
        this.dragStartY = y;
        this.dragLastX = x;
        this.dragMoved = 0;
      }
      return true;
    }

    if (this.mode === 'events') {
      if (this.qTopBack.hit(x, y)) {
        this.backSp.kick(12);
        this.setMode('home');
        return true;
      }
      const modes: LobbyEventMode[] = ['campaign', 'brawl', 'boss'];
      for (let i = 0; i < 3; i++) {
        const cq = this.qEvCols[i];
        if (cq.hit(x, y)) {
          this.evColSp[i].kick(10);
          const relY = y - (cq.cy - cq.h * 0.5);
          const relX = x - cq.cx;
          const inBottomAction = relY >= cq.h * 0.80;

          if (save.eventMode !== modes[i]) {
            this.actions.onSelectEventMode?.(modes[i]);
          }
          if (i === 0 && inBottomAction) {
            this.stepCampaignStage(save, relX < 0 ? -1 : 1);
          } else if (i === 1 && (inBottomAction || save.eventMode === 'brawl')) {
            this.triggerLeverSpin();
          } else if (i === 2 && inBottomAction) {
            this.stepBossStage(save, relX < 0 ? -1 : 1);
          }
          return true;
        }
      }
      if (this.qEvStart.hit(x, y)) {
        this.evGoSp.kick(14);
        this.actions.onStartBattle?.();
        return true;
      }
      return true;
    }

    if (this.mode === 'quests') {
      if (this.qTopBack.hit(x, y)) {
        this.backSp.kick(12);
        this.setMode('home');
        return true;
      }
      if (this.qPassTrack.hit(x, y)) {
        this.passSp.kick(10);
        if (nextClaimableJourney(save)) {
          this.actions.onClaimJourney?.();
        } else if (isPassChestClaimable(save)) {
          this.actions.onClaimPassChest?.();
        }
        return true;
      }
      for (let i = 0; i < QUEST_DEFS.length; i++) {
        if (this.qQuests[i].hit(x, y)) {
          this.questSp[i].kick(10);
          const qid = QUEST_DEFS[i].id;
          if (isQuestClaimable(save, qid)) {
            this.actions.onClaimQuest?.(qid);
          }
          return true;
        }
      }
      return true;
    }

    if (this.mode === 'chest') {
      if (this.qTopBack.hit(x, y) || this.qChestClaimBtn.hit(x, y)) {
        this.chestClaimSp.kick(12);
        this.setMode('home');
        return true;
      }
      if (this.qChestAgainBtn.hit(x, y)) {
        this.chestAgainSp.kick(12);
        if (!this.actions.onBeginChestSession?.()) {
          this.setMode('home');
        } else {
          this.chestPopSp.x = 0;
          this.chestPopSp.v = 0;
        }
        return true;
      }
      this.actions.onTapChest?.();
      return true;
    }

    return true;
  }

  private cycleUnlockedCaptain(save: SaveData, dir: -1 | 1): void {
    const unlocked = HERO_IDS.filter(id => save.heroes[id]?.unlocked);
    if (unlocked.length <= 1) return;
    const idx = Math.max(0, unlocked.indexOf(save.captainId));
    const next = unlocked[(idx + dir + unlocked.length) % unlocked.length];
    this.inspectHeroId = next;
    this.actions.onSelectCaptain?.(next);
  }

  private stepCampaignStage(save: SaveData, dir: -1 | 1): void {
    const n = CAMPAIGN_STAGES.length;
    const next = ((save.selectedStage - 1 + dir + n) % n) + 1;
    this.actions.onSelectStage?.(next);
  }

  private stepBossStage(save: SaveData, dir: -1 | 1): void {
    const idx = Math.max(0, BOSS_STAGE_IDS.indexOf(save.selectedBossStage as 3 | 6 | 10));
    const next = BOSS_STAGE_IDS[(idx + dir + BOSS_STAGE_IDS.length) % BOSS_STAGE_IDS.length];
    this.actions.onSelectBossStage?.(next);
  }

  // ================================================================ 逐帧绘制（全部基于 1536×1024 原画量尺 + 9 锚点自适应）

  draw(
    save: SaveData,
    dt: number,
    time: number,
    chestState?: {
      opened: boolean;
      tapCount: number;
      visualTier: 'common' | 'rare' | 'epic';
      result: ChestRewardResult | null;
    },
  ): void {
    if (this.mode === 'hidden') return;
    this.hideAllQuads();

    if (this.mode === 'home') {
      this.drawHomeA1(save, dt, time);
    } else if (this.mode === 'brawlers') {
      this.drawBrawlersB1(save, dt);
    } else if (this.mode === 'events') {
      this.drawEventsB2(save, dt);
    } else if (this.mode === 'quests') {
      this.drawQuestsB3(save, dt);
    } else if (this.mode === 'chest') {
      this.drawChestB4(save, dt, chestState);
    }
  }

  // ================================================================ A1 主界面（1536×1024 1:1 像素量尺还原）
  private drawHomeA1(save: SaveData, dt: number, time: number): void {
    const L = this.L;
    const vp = this.vp;

    // 1. 左上角：钴蓝四切面斜切【荣誉征程条】
    // A1 原画实测包围盒: x=13..664 (w=651), y=18..158 (h=140)，留少许内边距容纳破框头像与阴影
    const claimJ = nextClaimableJourney(save);
    const nextJ = claimJ ?? nextUpcomingJourney(save);
    const jRatio = Math.max(0.12, Math.min(1, save.trophies / Math.max(1, nextJ.trophies)));

    this.qJourney.place(
      L,
      vp,
      4,
      8,
      674,
      166,
      0,
      0,
      `jA1|${save.captainId}|${save.trophies}|${nextJ.id}|${!!claimJ}`,
      ctx => {
        // 钴蓝四切面主体长条 (45° 直线切角，对齐 A1 原画硬朗折角！)
        drawSkewPanel(ctx, 20, 18, 636, 118, {
          skew: -0.22,
          chamfer: 10,
          topCol: BS_BLUE_TOP,
          botCol: BS_BLUE_BOT,
          lipCol: BS_BLUE_LIP,
          lipH: 12,
          borderW: 5.5,
          bevel: 9,
          glowCol: claimJ ? '#ffe938' : undefined,
        });

        // 左侧 1:1 银白金属双黑框 + 深林绿底 + 专属无遮挡 3D 体素方鸭头像框！
        drawA1CommanderAvatar(ctx, 32, 13, 134, 118, save.captainId);

        // 中段：雪球指挥官 + 金奖杯 + 1,280 + 青色凹槽亮光进度条
        const midX = 192;
        drawBrawlText(ctx, '雪球指挥官', midX, 46, {
          size: 31,
          align: 'left',
          color: '#ffffff',
          strokeW: 8,
          shadowY: 3.5,
        });
        drawBrawlIcon(ctx, 'trophy', midX + 24, 92, 54);
        drawBrawlText(ctx, save.trophies.toLocaleString(), midX + 56, 92, {
          size: 40,
          align: 'left',
          color: '#fff15c',
          botColor: '#ffa208',
          strokeW: 9.5,
          shadowY: 4,
        });
        drawBrawlProgressBar(ctx, midX - 6, 118, 224, 19, jRatio, '#63fbff', '#0ba8eb', -0.22);

        // 斜向亮白斜杠分隔线 (对齐 A1 原画白色亮斜线!)
        ctx.save();
        ctx.strokeStyle = 'rgba(6, 11, 28, 0.55)';
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.moveTo(445, 30);
        ctx.lineTo(421, 134);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(235, 246, 255, 0.85)';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(443, 30);
        ctx.lineTo(419, 134);
        ctx.stroke();
        ctx.restore();

        // 右段：下一档奖励文字 + 破出上边框的 A1 专属体素军官鸭半身像！
        const rx = 442;
        drawBrawlText(ctx, claimJ ? '可领取!' : '下一档:', rx, 58, {
          size: 23,
          align: 'left',
          color: claimJ ? '#7dff8b' : '#ffffff',
          strokeW: 6.2,
        });
        const showChonkerBust = !save.heroes.chonker.unlocked || !!nextJ.heroId || save.trophies <= 1300;
        const shortTitle = nextJ.heroId
          ? HERO_SPECS[nextJ.heroId].name
          : showChonkerBust
            ? '铁锅墩墩'
            : nextJ.title.replace(/\s+/g, '');
        drawBrawlText(ctx, shortTitle, rx - 2, 100, {
          size: 26,
          align: 'left',
          color: '#ffe83d',
          botColor: '#ffa00a',
          maxWidth: 98,
          strokeW: 6.8,
        });

        // 破框体素半身像（红白军官帽冲出 y=18 蓝条上沿，底边严丝合缝贴齐蓝条内棱 y=126！）
        ctx.save();
        ctx.beginPath();
        ctx.rect(536, 0, 132, 128);
        ctx.clip();
        if (showChonkerBust && (!nextJ.heroId || nextJ.heroId === 'chonker')) {
          drawBrawlIcon(ctx, 'a1_chonker', 598, 73, 114);
        } else if (nextJ.heroId) {
          drawHeroPortrait(ctx, nextJ.heroId, 598, 76, 112);
        } else {
          const rIcon: BrawlIconId = nextJ.chests ? 'star_chest' : nextJ.gems ? 'gem' : 'coin';
          drawBrawlIcon(ctx, rIcon, 598, 80, 80);
        }
        ctx.restore();
      },
      { hitRect: [16, 14, 644, 144] },
    );

    // 2. 右上角：紧凑深蓝货币胶囊（大金币/绿宝石左破框 + 「金币/宝石」骑跨上黑边）+ 钴蓝【图鉴】钮
    // A1 原画实测: coin_pill x=804..954 y=39..92; gem_pill x=968..1104 y=38..92; gallery x=1117..1245 y=37..95
    this.drawTopCurrenciesA1(save, true, 800, 28, 1, 0);

    // 3. 左侧三枚电光紫四切面大按钮（英雄 / 乱斗战令 / 爆裂宝箱 + 破框角标）
    // A1 原画实测:
    // side_0_hero:  x=3..294, y=287..442
    // side_1_pass:  x=4..302, y=443..600
    // side_2_chest: x=0..316, y=601..775
    const unlockedCount = HERO_IDS.filter(id => save.heroes[id]?.unlocked).length;
    const anyHeroUp = hasAnyHeroUpgradeable(save);
    const claimableQuests =
      QUEST_DEFS.filter(q => isQuestClaimable(save, q.id)).length +
      (isPassChestClaimable(save) ? 1 : 0) +
      (claimJ ? 1 : 0);

    // [0] 英雄 (4/6) + 绿色斜切「可升级」骑跨右上边框
    {
      const sp0 = this.sideSp[0].step(0, dt);
      this.qSides[0].place(
        L,
        vp,
        0,
        276,
        308,
        172,
        0,
        0.5,
        `s0A1|${unlockedCount}|${anyHeroUp}`,
        ctx => {
          drawSkewPanel(ctx, 20, 32, 264, 118, {
            skew: -0.22,
            topCol: BS_PURPLE_TOP,
            botCol: BS_PURPLE_BOT,
            lipCol: BS_PURPLE_LIP,
            lipH: 11,
            borderW: 5.5,
            radius: 12,
            bevel: 10,
          });
          drawBrawlIcon(ctx, 'hero_tab', 84, 90, 118, 0);
          drawBrawlText(ctx, '英雄', 202, 76, {
            size: 40,
            color: '#ffffff',
            strokeW: 9.5,
            shadowY: 4.5,
          });
          drawBrawlText(ctx, `(${unlockedCount}/${HERO_IDS.length})`, 196, 120, {
            size: 28,
            color: '#ffffff',
            strokeW: 7.5,
            shadowY: 3.5,
          });
          if (anyHeroUp) {
            drawSkewBadge(ctx, '可升级', 214, 28, 124, 40, BS_GREEN_TOP, BS_GREEN_BOT, BS_GREEN_LIP, 24, -0.20);
          }
        },
        { scale: 1 - sp0 * 0.04, offsetY: sp0 * 4, hitRect: [12, 24, 280, 138] },
      );
    }

    // [1] 乱斗战令 + 白环红底圆形数字角标骑跨右上角
    {
      const sp1 = this.sideSp[1].step(0, dt);
      this.qSides[1].place(
        L,
        vp,
        0,
        438,
        312,
        168,
        0,
        0.5,
        `s1A1|${claimableQuests}`,
        ctx => {
          drawSkewPanel(ctx, 20, 30, 270, 116, {
            skew: -0.22,
            topCol: BS_PURPLE_TOP,
            botCol: BS_PURPLE_BOT,
            lipCol: BS_PURPLE_LIP,
            lipH: 11,
            borderW: 5.5,
            radius: 12,
            bevel: 10,
          });
          drawBrawlIcon(ctx, 'pass_ticket', 82, 88, 114, -0.07);
          drawBrawlText(ctx, '乱斗战令', 204, 90, {
            size: 33,
            color: '#ffffff',
            strokeW: 8.5,
            shadowY: 4,
            maxWidth: 142,
          });
          if (claimableQuests > 0) {
            drawCircleCountBadge(ctx, `${claimableQuests}`, 266, 28, 25);
          }
        },
        { scale: 1 - sp1 * 0.04, offsetY: sp1 * 4, hitRect: [12, 24, 286, 136] },
      );
    }

    // [2] 爆裂宝箱 + 绿色斜切「免费×1」骑跨右上边框
    {
      const sp2 = this.sideSp[2].step(0, dt);
      const badgeTxt =
        save.chests > 0 ? `免费×${save.chests}` : save.coins >= CHEST_COIN_COST ? `${CHEST_COIN_COST}币` : '';
      const isFree = save.chests > 0;
      this.qSides[2].place(
        L,
        vp,
        0,
        596,
        326,
        180,
        0,
        0.5,
        `s2A1|${badgeTxt}|${isFree}`,
        ctx => {
          drawSkewPanel(ctx, 18, 34, 284, 120, {
            skew: -0.22,
            topCol: BS_PURPLE_TOP,
            botCol: BS_PURPLE_BOT,
            lipCol: BS_PURPLE_LIP,
            lipH: 12,
            borderW: 5.5,
            radius: 12,
            bevel: 10,
          });
          drawBrawlIcon(ctx, 'star_chest', 86, 94, 124, 0);
          drawBrawlText(ctx, '爆裂宝箱', 214, 96, {
            size: 34,
            color: '#ffffff',
            strokeW: 8.5,
            shadowY: 4,
            maxWidth: 148,
          });
          if (badgeTxt) {
            drawSkewBadge(
              ctx,
              badgeTxt,
              224,
              30,
              140,
              40,
              isFree ? BS_GREEN_TOP : BS_YELLOW_TOP,
              isFree ? BS_GREEN_BOT : BS_YELLOW_BOT,
              isFree ? BS_GREEN_LIP : BS_YELLOW_LIP,
              24,
              -0.20,
            );
          }
        },
        { scale: 1 - sp2 * 0.04, offsetY: sp2 * 4, hitRect: [10, 26, 300, 142] },
      );
    }

    // 4. 中央展台下方透视梯形银框金属铭牌（1:1 复刻 A1 上窄下宽梯形 + 银白内框 + 切角八边形纯白折角箭头！）
    const capSpec = HERO_SPECS[save.captainId];
    const capProg = save.heroes[save.captainId];
    const evo = capProg.level >= 9 ? 3 : capProg.level >= 4 ? 2 : 1;

    this.qHeroPlate.place(
      L,
      vp,
      548,
      668,
      412,
      118,
      0.5,
      1,
      `plateA1v3|${save.captainId}|${capProg.level}|${evo}`,
      ctx => {
        drawSkewPanel(ctx, 20, 28, 372, 74, {
          skew: 0,
          chamfer: 8,
          topInsetX: 18,
          topCol: '#3a4354',
          botCol: '#1b202b',
          lipCol: '#0b0e15',
          lipH: 8,
          borderW: 5.0,
          bevel: 5,
          innerWhiteRim: 2.0,
          innerRimCol: 'rgba(218, 234, 255, 0.56)',
        });

        // 骑跨在铭牌上边框 (y=28) 的金色觉醒星 + 天蓝 Lv.X 胶囊
        const starSpan = evo * 42;
        const groupStartX = 206 - (starSpan + 86) * 0.5;
        for (let s = 0; s < evo; s++) {
          drawBrawlIcon(ctx, 'star', groupStartX + 20 + s * 42, 26, 46);
        }
        drawSkewBadge(
          ctx,
          `Lv.${capProg.level}`,
          groupStartX + starSpan + 48,
          27,
          82,
          34,
          BS_SKY_TOP,
          BS_SKY_BOT,
          BS_SKY_LIP,
          22,
          -0.14,
        );

        drawBrawlText(ctx, `${capSpec.name} · ${capSpec.perkName}`, 206, 72, {
          size: 29,
          slant: -0.05,
          color: '#ffffff',
          strokeW: 7.5,
          shadowY: 3.5,
          maxWidth: 320,
        });
      },
      { hitRect: [24, 24, 364, 84] },
    );

    const lDep = this.arrowLSp.step(0, dt);
    const rDep = this.arrowRSp.step(0, dt);
    const drawArrow = (dir: -1 | 1) => (ctx: CanvasRenderingContext2D) => {
      drawSkewPanel(ctx, 8, 8, 70, 62, {
        skew: 0,
        chamfer: 12,
        topCol: '#36c9ff',
        botCol: '#127be6',
        lipCol: '#084794',
        lipH: 8,
        borderW: 5.0,
        bevel: 7,
      });
      // A1 原画细节：切角蓝钮内为干净利落的纯白几何折角箭头（底层仅投深海蓝暗影，不套黑边！）
      ctx.save();
      ctx.translate(43, 39);
      ctx.lineCap = 'butt';
      ctx.lineJoin = 'miter';
      ctx.miterLimit = 4;
      for (const [col, oy] of [
        ['#083b82', 3.5],
        ['#ffffff', 0],
      ] as const) {
        ctx.strokeStyle = col;
        ctx.lineWidth = 10.5;
        ctx.beginPath();
        ctx.moveTo(dir * -7, -14 + oy);
        ctx.lineTo(dir * 7, oy);
        ctx.lineTo(dir * -7, 14 + oy);
        ctx.stroke();
      }
      ctx.restore();
    };
    this.qHeroPrev.place(L, vp, 498, 696, 86, 84, 0.5, 1, 'arrLA1', drawArrow(-1), {
      scale: 1 - lDep * 0.06,
      offsetY: lDep * 4,
    });
    this.qHeroNext.place(L, vp, 922, 696, 86, 84, 0.5, 1, 'arrRA1', drawArrow(1), {
      scale: 1 - rDep * 0.06,
      offsetY: rDep * 4,
    });

    // 5. 右下非对称高低阶双联巨钮：左【天蓝选关贴 y=821..995】 + 右【高耸亮金 对战出击! y=791..995】
    const evPress = this.evMiniSp.step(0, dt);
    const curStage = getStageSpec(Math.min(save.selectedStage, save.unlockedStage));
    const curStars = save.stageStars[curStage.id] ?? 0;
    const curBoss = getStageSpec(save.selectedBossStage);

    this.qEventMini.place(
      L,
      vp,
      748,
      812,
      368,
      192,
      1,
      1,
      `evMiniA1|${save.eventMode}|${curStage.id}|${curStars}|${curBoss.id}|${this.rolledMutators.join(',')}`,
      ctx => {
        const isBrawl = save.eventMode === 'brawl';
        const isBoss = save.eventMode === 'boss';
        drawSkewPanel(ctx, 22, 10, 324, 156, {
          skew: -0.22,
          topCol: isBoss ? BS_RED_TOP : isBrawl ? BS_PURPLE_TOP : BS_SKY_TOP,
          botCol: isBoss ? BS_RED_BOT : isBrawl ? BS_PURPLE_BOT : BS_SKY_BOT,
          lipCol: isBoss ? BS_RED_LIP : isBrawl ? BS_PURPLE_LIP : BS_SKY_LIP,
          lipH: 14,
          borderW: 5.5,
          radius: 12,
          bevel: 11,
        });

        if (save.eventMode === 'campaign') {
          drawBrawlText(ctx, `主线第${curStage.id}关`, 190, 42, {
            size: 28,
            color: '#ffffff',
            strokeW: 7.5,
            shadowY: 3.5,
          });
          const cleanStageName = curStage.name.replace(/[·\s]+/g, '');
          drawBrawlText(ctx, cleanStageName, 184, 86, {
            size: 34,
            color: '#ffffff',
            botColor: '#fff5d6',
            strokeW: 8.5,
            shadowY: 4,
            maxWidth: 276,
          });
          for (let s = 0; s < 3; s++) {
            ctx.save();
            if (s >= curStars) ctx.filter = 'hue-rotate(175deg) saturate(0.38) brightness(0.92)';
            drawBrawlIcon(ctx, 'star', 178 + (s - 1) * 44, 134, 44);
            ctx.restore();
          }
        } else if (isBrawl) {
          drawBrawlText(ctx, '爆裂词条乱斗', 190, 44, {
            size: 29,
            color: '#ffe94a',
            strokeW: 7.5,
          });
          const mTxt = this.rolledMutators.slice(0, 2).map(m => MUTATOR_TEXT[m].name).join('+');
          drawBrawlText(ctx, mTxt, 184, 88, {
            size: 30,
            color: '#ffffff',
            maxWidth: 272,
          });
          drawBrawlText(ctx, '点击切换赛事 ›', 180, 134, {
            size: 22,
            color: '#eedbff',
          });
        } else {
          drawBrawlText(ctx, '首领高难围猎', 190, 44, {
            size: 29,
            color: '#ffe94a',
            strokeW: 7.5,
          });
          drawBrawlText(ctx, curBoss.name, 184, 88, {
            size: 32,
            color: '#ffffff',
            maxWidth: 272,
          });
          drawBrawlText(ctx, '4人全员齐上 ›', 180, 134, {
            size: 22,
            color: '#ffe0db',
          });
        }
      },
      { scale: 1 - evPress * 0.04, offsetY: evPress * 5, hitRect: [18, 10, 330, 172] },
    );

    const pPress = this.playSp.step(0, dt);
    const pulse = 1 + Math.sin(time * 4.2) * 0.01;
    this.qPlayBig.place(
      L,
      vp,
      1052,
      780,
      482,
      222,
      1,
      1,
      'playBigA1',
      ctx => {
        drawSkewPanel(ctx, 24, 10, 434, 184, {
          skew: -0.22,
          topCol: '#ffee3b',
          botCol: '#ffa600',
          lipCol: '#c46000',
          lipH: 18,
          borderW: 6.0,
          radius: 14,
          bevel: 14,
          topGlint: 0.56,
        });
        drawBrawlText(ctx, '对战出击!', 244, 100, {
          size: 74,
          slant: -0.14,
          tracking: -2.2,
          fatten: 2.2,
          color: '#ffffff',
          botColor: '#fff2bf',
          strokeW: 15,
          shadowY: 8.5,
          shadowX: 3,
          maxWidth: 392,
        });
      },
      { scale: pulse * (1 - pPress * 0.05), offsetY: pPress * 6, hitRect: [20, 10, 442, 202] },
    );
  }

  private drawTopCurrenciesA1(
    save: SaveData,
    showGallery: boolean,
    startX: number,
    startY: number,
    ax: number,
    ay: number,
  ): void {
    const L = this.L;
    const vp = this.vp;

    // 金币胶囊 (162×68)：深海蓝钢内框 + 左侧大号立体星币破框 + 「金币」骑跨上边
    this.qCoins.place(L, vp, startX, startY, 162, 68, ax, ay, `coinA1v3|${save.coins}`, ctx => {
      drawSkewPanel(ctx, 22, 16, 132, 39, {
        skew: -0.22,
        chamfer: 6,
        topCol: '#1f2e54',
        botCol: '#121b36',
        lipCol: '#070b1a',
        lipH: 5,
        borderW: 4.5,
        innerWhiteRim: 1.8,
        innerRimCol: 'rgba(130, 168, 230, 0.45)',
        chisel: false,
      });
      drawBrawlIcon(ctx, 'coin', 30, 38, 58);
      drawBrawlText(ctx, '金币', 92, 15, {
        size: 16,
        color: '#ffffff',
        strokeW: 4.8,
        shadowY: 2,
      });
      drawBrawlText(ctx, save.coins.toLocaleString(), 96, 38, {
        size: 26,
        color: '#ffffff',
        strokeW: 6.5,
        shadowY: 2.8,
        maxWidth: 88,
      });
    });

    // 宝石胶囊 (150×68)：左侧大号八角祖母绿宝石破框
    this.qGems.place(L, vp, startX + 164, startY, 150, 68, ax, ay, `gemA1v3|${save.gems}`, ctx => {
      drawSkewPanel(ctx, 22, 16, 120, 39, {
        skew: -0.22,
        chamfer: 6,
        topCol: '#1f2e54',
        botCol: '#121b36',
        lipCol: '#070b1a',
        lipH: 5,
        borderW: 4.5,
        innerWhiteRim: 1.8,
        innerRimCol: 'rgba(130, 168, 230, 0.45)',
        chisel: false,
      });
      drawBrawlIcon(ctx, 'gem', 30, 38, 58);
      drawBrawlText(ctx, '宝石', 88, 15, {
        size: 16,
        color: '#ffffff',
        strokeW: 4.8,
        shadowY: 2,
      });
      drawBrawlText(ctx, `${save.gems}`, 90, 38, {
        size: 26,
        color: '#ffffff',
        strokeW: 6.5,
        shadowY: 2.8,
      });
    });

    // 图鉴按钮 (138×68)：左半侧大号斜切金鸭蓝皮图鉴手册破框叠压深蓝右标签！
    if (showGallery) {
      this.qGallery.place(L, vp, startX + 314, startY, 142, 68, ax, ay, 'galA1v3', ctx => {
        drawSkewPanel(ctx, 18, 15, 114, 41, {
          skew: -0.22,
          chamfer: 7,
          topCol: '#2458c2',
          botCol: '#143582',
          lipCol: '#091b4a',
          lipH: 5,
          borderW: 4.5,
          innerWhiteRim: 1.8,
          innerRimCol: 'rgba(140, 185, 255, 0.5)',
          chisel: false,
        });
        drawBrawlIcon(ctx, 'book', 40, 36, 62);
        drawBrawlText(ctx, '图鉴', 96, 36, {
          size: 24,
          color: '#ffffff',
          strokeW: 6.5,
          shadowY: 2.8,
        });
      });
    }
  }

  private drawSubHeaderB(title: string, icon: BrawlIconId, save: SaveData, dt: number): void {
    const L = this.L;
    const vp = this.vp;
    const bPress = this.backSp.step(0, dt);

    this.qTopBack.place(
      L,
      vp,
      14,
      16,
      236,
      74,
      0,
      0,
      'topBackB',
      ctx => {
        drawSkewPanel(ctx, 8, 6, 220, 54, {
          skew: -0.18,
          topCol: BS_YELLOW_TOP,
          botCol: BS_YELLOW_BOT,
          lipCol: BS_YELLOW_LIP,
          lipH: 7,
          borderW: 4.8,
          radius: 10,
          bevel: 6,
        });
        drawBrawlText(ctx, '‹ 返回大厅', 118, 33, {
          size: 28,
          color: '#ffffff',
          strokeW: 7.5,
        });
      },
      { scale: 1 - bPress * 0.05, offsetY: bPress * 4 },
    );

    this.qPageTitle.place(L, vp, 412, 10, 580, 84, 0.5, 0, `titleB|${title}`, ctx => {
      drawBrawlIcon(ctx, icon, 56, 44, 68);
      drawBrawlText(ctx, title, 326, 44, {
        size: 46,
        color: '#ffffff',
        botColor: '#e3f0ff',
        strokeW: 11,
        shadowY: 5.5,
      });
    });

    this.drawTopCurrenciesA1(save, false, 1050, 16, 1, 0);
  }

  // ================================================================ B1 英雄小队养成与星徽觉醒页（1536×1024 对位）
  private drawBrawlersB1(save: SaveData, dt: number): void {
    const L = this.L;
    const vp = this.vp;

    const hid = this.inspectHeroId;
    const sp = HERO_SPECS[hid];
    const prog = save.heroes[hid];
    const stats = computeHeroStats(hid, prog.level);
    const evo = heroEvoStars(prog.level);
    const needCards = heroCardsNeed(prog.level);
    const needCoins = heroCoinsNeed(prog.level);
    const canAct = canUpgradeHero(save, hid);
    const pal = RARITY_PALETTE[sp.rarity] ?? RARITY_PALETTE.starter;

    // 左 38%：金翼觉醒横幅 + 稀有度定位签 + 底部 360° 发光旋转弧 + 左下红底【< 返回】
    this.qBrLeftTop.place(L, vp, 72, 102, 460, 152, 0, 0, `brLT|${hid}|${evo}`, ctx => {
      // 金色双翼绶带特效底图
      drawBrawlFx(ctx, 'wing_ribbon', 230, 56, 430, 118);
      for (let s = 0; s < evo; s++) {
        drawBrawlIcon(ctx, 'star', 124 + s * 46, 56, 52);
      }
      const evoLabel = evo >= 3 ? '究极觉醒' : evo === 2 ? '超级觉醒' : '初阶战力';
      drawBrawlText(ctx, evoLabel, 292, 56, {
        size: 38,
        color: '#fffef0',
        botColor: '#ffe052',
        strokeW: 9.5,
        shadowY: 4.5,
      });

      drawSkewPanel(ctx, 96, 100, 268, 40, {
        skew: -0.14,
        topCol: pal.top,
        botCol: pal.bot,
        lipCol: pal.lip,
        lipH: 4,
        borderW: 4.0,
        radius: 8,
        chisel: false,
      });
      drawBrawlText(ctx, `${sp.rarityLabel} · ${sp.role}`, 230, 120, {
        size: 22,
        color: '#ffffff',
        strokeW: 6,
      });
    });

    this.qBrLeftBot.place(L, vp, 156, 816, 308, 172, 0, 1, `brLB|${hid}`, ctx => {
      drawBrawlText(ctx, sp.name, 154, 42, {
        size: 46,
        color: '#ffffff',
        strokeW: 11,
        shadowY: 5,
      });
      drawBrawlFx(ctx, 'spin_arrows', 154, 118, 256, 92);
      drawBrawlText(ctx, '360°', 154, 116, {
        size: 28,
        slant: 0,
        color: '#ffffff',
        strokeW: 7,
      });
    });

    const bPress = this.backSp.step(0, dt);
    this.qBrBack.place(
      L,
      vp,
      6,
      892,
      208,
      122,
      0,
      1,
      'brBackB1',
      ctx => {
        drawSkewPanel(ctx, 8, 8, 190, 94, {
          skew: -0.16,
          topCol: BS_RED_TOP,
          botCol: BS_RED_BOT,
          lipCol: BS_RED_LIP,
          lipH: 10,
          borderW: 5.2,
          radius: 12,
          bevel: 9,
        });
        drawBrawlText(ctx, '‹ 返回', 102, 55, {
          size: 36,
          color: '#ffffff',
          strokeW: 9,
        });
      },
      { scale: 1 - bPress * 0.05, offsetY: bPress * 4 },
    );

    // 右 62%：B1 原画实测 top_title x=595..1501 y=5..95; dossier x=605..1511 y=88..320; 2×3 卡片 x=612..1518 y=320..862
    this.qPageTitle.place(L, vp, 598, 8, 916, 82, 1, 0, `brHead|${save.coins}`, ctx => {
      drawSkewPanel(ctx, 14, 12, 888, 56, {
        skew: -0.18,
        topCol: '#1b6be0',
        botCol: '#0d3b94',
        lipCol: '#071f54',
        lipH: 6,
        borderW: 4.8,
        radius: 10,
        bevel: 6,
      });
      drawBrawlIcon(ctx, 'wing_star', 72, 40, 62);
      drawBrawlText(ctx, '英雄小队与星徽觉醒', 404, 40, {
        size: 38,
        color: '#ffffff',
        botColor: '#e8f4ff',
        strokeW: 9.5,
      });
      drawBrawlIcon(ctx, 'coin', 744, 40, 44);
      drawBrawlText(ctx, save.coins.toLocaleString(), 818, 40, {
        size: 26,
        color: '#ffe94a',
        strokeW: 6.5,
      });
    });

    this.qBrDossier.place(
      L,
      vp,
      604,
      90,
      914,
      226,
      1,
      0.5,
      `dosB1|${hid}|${prog.unlocked}|${prog.level}|${prog.cards}`,
      ctx => {
        drawSkewPanel(ctx, 8, 6, 898, 204, {
          skew: -0.05,
          topCol: BS_NAVY_TOP,
          botCol: BS_NAVY_BOT,
          lipCol: BS_NAVY_LIP,
          lipH: 8,
          borderW: 5.2,
          radius: 14,
          bevel: 8,
        });

        drawBrawlText(
          ctx,
          prog.unlocked ? `${sp.name} · Lv.${prog.level}/10` : `${sp.name} · 尚未招募`,
          38,
          42,
          {
            size: 36,
            align: 'left',
            color: '#ffffff',
            strokeW: 9,
          },
        );

        // 绿色生命胶囊 + 橙色伤害胶囊
        drawSkewPanel(ctx, 32, 72, 206, 50, {
          skew: -0.10,
          topCol: BS_GREEN_TOP,
          botCol: BS_GREEN_BOT,
          lipCol: BS_GREEN_LIP,
          lipH: 5,
          borderW: 4.2,
          radius: 10,
          chisel: false,
        });
        drawBrawlText(ctx, `♥ 生命 ${stats.maxHp}`, 135, 97, {
          size: 25,
          color: '#ffffff',
          strokeW: 6.5,
        });

        drawSkewPanel(ctx, 252, 72, 232, 50, {
          skew: -0.10,
          topCol: BS_ORANGE_TOP,
          botCol: BS_ORANGE_BOT,
          lipCol: BS_ORANGE_LIP,
          lipH: 5,
          borderW: 4.2,
          radius: 10,
          chisel: false,
        });
        drawBrawlText(ctx, `✹ 伤害 +${Math.round((stats.dmgMul - 1) * 100)}%`, 368, 97, {
          size: 25,
          color: '#ffffff',
          strokeW: 6.5,
        });

        // 竖向分隔线 + 右侧专属武器与星徽被动
        ctx.strokeStyle = 'rgba(255,255,255,0.16)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(506, 26);
        ctx.lineTo(498, 128);
        ctx.stroke();

        drawSkewPanel(ctx, 524, 34, 86, 86, {
          skew: -0.08,
          topCol: BS_YELLOW_TOP,
          botCol: BS_YELLOW_BOT,
          lipCol: BS_YELLOW_LIP,
          lipH: 5,
          borderW: 4.2,
          radius: 12,
        });
        drawBrawlIcon(ctx, WEAPON_ICON_MAP[sp.favWeapon], 567, 77, 74);

        drawBrawlText(ctx, `【${sp.perkName}】`, 626, 56, {
          size: 29,
          align: 'left',
          color: '#ffe842',
          botColor: '#ffaa12',
          strokeW: 7.5,
        });
        drawBrawlText(ctx, sp.perkDesc, 626, 98, {
          size: 21,
          align: 'left',
          color: '#e6f2ff',
          strokeW: 5.5,
          maxWidth: 256,
        });

        // 底部紫晶能量卡槽 + 翠绿凹槽进度条
        drawSkewPanel(ctx, 32, 138, 850, 52, {
          skew: -0.08,
          topCol: '#3f2278',
          botCol: '#24114a',
          lipCol: '#120829',
          lipH: 4,
          borderW: 4.0,
          radius: 10,
          chisel: false,
        });
        drawBrawlIcon(ctx, 'energy_cards', 68, 164, 54);
        drawBrawlText(ctx, '能量卡', 148, 164, {
          size: 24,
          color: '#ffffff',
          strokeW: 6.5,
        });

        const barRatio = prog.level >= 10 ? 1 : Math.min(1, prog.cards / Math.max(1, needCards));
        drawBrawlProgressBar(ctx, 212, 148, 650, 32, barRatio, '#62f759', '#19bf2e', -0.12);
        const cardNote = !prog.unlocked
          ? `未解锁 · 可用 ${sp.unlockCoins} 金币直接招募或开补给箱获取`
          : prog.level >= 10
            ? 'MAX 满级究极觉醒!'
            : `${prog.cards}/${needCards}${prog.cards >= needCards ? ' (可晋升!)' : ''}`;
        drawBrawlText(ctx, cardNote, 537, 164, {
          size: 23,
          color: '#ffffff',
          strokeW: 6.5,
          maxWidth: 610,
        });
      },
    );

    // 2×3 稀有度高精体素肖像卡片阵列
    for (let i = 0; i < HERO_IDS.length; i++) {
      const id = HERO_IDS[i];
      const hSpec = HERO_SPECS[id];
      const hProg = save.heroes[id];
      const col = i % 3;
      const row = Math.floor(i / 3);
      const dx = 610 + col * 304;
      const dy = 320 + row * 270;
      const selected = id === hid;
      const isCap = id === save.captainId;
      const upReady = canUpgradeHero(save, id);
      const cPal = RARITY_PALETTE[hSpec.rarity] ?? RARITY_PALETTE.starter;

      this.qBrCards[i].place(
        L,
        vp,
        dx,
        dy,
        300,
        266,
        1,
        0.5,
        `hcB1|${id}|${hProg.unlocked}|${hProg.level}|${hProg.cards}|${selected}|${isCap}|${upReady}`,
        ctx => {
          drawHeroAvatarCard(ctx, id, 12, 10, 276, 242, {
            topCol: cPal.top,
            botCol: cPal.bot,
            lipCol: cPal.lip,
            lipH: 8,
            selected,
            locked: !hProg.unlocked,
            borderW: 5.0,
            radius: 12,
            skew: -0.04,
            portraitScale: 0.94,
            portraitOffsetY: -6,
          });

          // 右上稀有度星级列
          for (let s = 0; s < cPal.stars; s++) {
            drawBrawlIcon(ctx, 'star', 266 - s * 22, 32, 26);
          }

          // 未解锁银挂锁角标
          if (!hProg.unlocked) {
            drawBrawlFx(ctx, 'padlock', 248, 172, 62, 62);
          }

          // 底部深海墨色姓名等级横条
          ctx.save();
          traceSkewRoundedRect(ctx, 16, 198, 268, 48, 8, -0.04);
          ctx.fillStyle = 'rgba(8, 13, 28, 0.88)';
          ctx.fill();
          ctx.restore();

          drawBrawlText(ctx, hSpec.name, 28, 222, {
            size: 25,
            align: 'left',
            color: '#ffffff',
            strokeW: 6.5,
          });

          if (hProg.unlocked) {
            drawBrawlText(ctx, `Lv.${hProg.level}`, 272, 222, {
              size: 25,
              align: 'right',
              color: '#ffe942',
              strokeW: 6.5,
            });
          } else {
            drawBrawlFx(ctx, 'shard', 180, 222, 32, 32);
            drawBrawlText(ctx, `${hSpec.unlockCoins}币`, 274, 222, {
              size: 21,
              align: 'right',
              color: '#ffd996',
              strokeW: 5.5,
            });
          }

          // 左上金色【👑 队长】角标
          if (isCap) {
            drawSkewBadge(ctx, '👑 队长', 70, 26, 114, 34, BS_YELLOW_TOP, BS_YELLOW_BOT, BS_YELLOW_LIP, 21, -0.14);
          }
          // 右上选中绿勾或升级提示
          if (selected) {
            drawSkewBadge(ctx, '✓', 266, 26, 48, 38, BS_GREEN_TOP, BS_GREEN_BOT, BS_GREEN_LIP, 26, -0.12);
          } else if (upReady) {
            drawSkewBadge(ctx, '⬆', 266, 26, 44, 36, BS_GREEN_TOP, BS_GREEN_BOT, BS_GREEN_LIP, 22, -0.12);
          }
        },
      );
    }

    // 右下四切面双大钮：【设为首发队长】 + 【升级 XXX金币】
    const eqPress = this.equipSp.step(0, dt);
    const isAlreadyCap = save.captainId === hid;
    this.qBrEquip.place(
      L,
      vp,
      620,
      866,
      430,
      142,
      1,
      1,
      `eqB1|${hid}|${isAlreadyCap}|${prog.unlocked}`,
      ctx => {
        const active = prog.unlocked && !isAlreadyCap;
        drawSkewPanel(ctx, 10, 10, 408, 110, {
          skew: -0.16,
          topCol: active ? BS_SKY_TOP : '#49587a',
          botCol: active ? BS_SKY_BOT : '#2d3852',
          lipCol: active ? BS_SKY_LIP : '#181f30',
          lipH: 12,
          borderW: 5.5,
          radius: 12,
          bevel: 10,
        });
        drawBrawlIcon(ctx, 'crown', 74, 64, 58);
        drawBrawlText(
          ctx,
          isAlreadyCap ? '当前首发队长' : prog.unlocked ? '设为首发队长' : '招募后可上阵',
          244,
          65,
          {
            size: 33,
            color: '#ffffff',
            strokeW: 8.5,
          },
        );
      },
      { scale: 1 - eqPress * 0.05, offsetY: eqPress * 4 },
    );

    const upPress = this.upgSp.step(0, dt);
    this.qBrUpgrade.place(
      L,
      vp,
      1056,
      866,
      468,
      142,
      1,
      1,
      `upB1|${hid}|${prog.unlocked}|${prog.level}|${canAct}|${needCoins}`,
      ctx => {
        drawSkewPanel(ctx, 10, 10, 446, 110, {
          skew: -0.16,
          topCol: canAct ? BS_GREEN_TOP : '#4c5b78',
          botCol: canAct ? BS_GREEN_BOT : '#303b52',
          lipCol: canAct ? BS_GREEN_LIP : '#1a2130',
          lipH: 12,
          borderW: 5.5,
          radius: 12,
          bevel: 10,
        });
        drawBrawlIcon(ctx, 'coin', 82, 64, 58);
        const upTxt = !prog.unlocked
          ? `招募 ${sp.unlockCoins}金币`
          : prog.level >= 10
            ? '已达满级 MAX'
            : `⬆ 升级 ${needCoins}金币`;
        drawBrawlText(ctx, upTxt, 266, 65, {
          size: 34,
          color: '#ffffff',
          strokeW: 8.5,
          maxWidth: 320,
        });
      },
      { scale: 1 - upPress * 0.05, offsetY: upPress * 4 },
    );
  }

  // ================================================================ B2 三大赛事与章节选关页（1536×1024 对位）
  private drawEventsB2(save: SaveData, dt: number): void {
    const L = this.L;
    const vp = this.vp;
    this.drawSubHeaderB('选择对战赛事', 'swords', save, dt);

    const modes: LobbyEventMode[] = ['campaign', 'brawl', 'boss'];
    const st = getStageSpec(save.selectedStage);
    const stLocked = st.id > save.unlockedStage;
    const stStars = save.stageStars[st.id] ?? 0;
    const bst = getStageSpec(save.selectedBossStage);

    // B2 原画实测三张高耸斜切赛事大卡: x=20 / 518 / 1016, y=132, w=500, h=704
    for (let i = 0; i < 3; i++) {
      const m = modes[i];
      const active = save.eventMode === m;
      const dx = 18 + i * 498;
      const spVal = this.evColSp[i].step(0, dt);

      const stateKey =
        i === 0
          ? `evB2_0|${active}|${st.id}|${stLocked}|${stStars}`
          : i === 1
            ? `evB2_1|${active}|${this.rolledMutators.join(',')}`
            : `evB2_2|${active}|${bst.id}`;

      this.qEvCols[i].place(
        L,
        vp,
        dx,
        130,
        504,
        708,
        0.5,
        0.5,
        stateKey,
        ctx => {
          const skew = -0.06;
          const hTop = i === 0 ? '#1eedb8' : i === 1 ? '#b54aff' : '#ff573b';
          const hBot = i === 0 ? '#0d9ad6' : i === 1 ? '#6b17d6' : '#c71a20';
          const hLip = i === 0 ? '#074d78' : i === 1 ? '#390980' : '#700a10';

          drawSkewPanel(ctx, 18, 12, 468, 672, {
            skew,
            radius: 16,
            topCol: hTop,
            botCol: hBot,
            lipCol: hLip,
            lipH: 12,
            borderW: 5.5,
            bevel: 9,
            glowCol: active ? '#ffe938' : undefined,
            glowW: active ? 10 : 0,
          });

          // 立绘大图视窗
          const artY = 74;
          const artH = 468;
          ctx.save();
          traceSkewRoundedRect(ctx, 28, artY, 448, artH, 10, skew);
          ctx.clip();
          drawBrawlBanner(ctx, m, 8, artY, 488, artH);
          const botShade = ctx.createLinearGradient(0, artY + artH * 0.45, 0, artY + artH);
          botShade.addColorStop(0, 'rgba(8, 12, 26, 0)');
          botShade.addColorStop(1, 'rgba(8, 12, 26, 0.88)');
          ctx.fillStyle = botShade;
          ctx.fillRect(0, artY, 504, artH);
          ctx.restore();

          // 顶部赛事标题横幅
          const headTitle =
            i === 0 ? '主线征程 · 固定规则闯关' : i === 1 ? '爆裂词条乱斗 · 随机事件' : '首领围猎 · 限时高难悬赏';
          const headIcon: BrawlIconId = i === 0 ? 'crown' : i === 1 ? 'energy_cards' : 'crest_goose';
          drawBrawlIcon(ctx, headIcon, 60, 44, 52);
          drawBrawlText(ctx, headTitle, 274, 44, {
            size: 27,
            color: '#ffffff',
            strokeW: 7,
            maxWidth: 376,
          });

          const footY = artY + artH + 14;
          if (i === 0) {
            drawSkewPanel(ctx, 48, artY + artH - 86, 408, 72, {
              skew: -0.06,
              topCol: stLocked ? '#4e5b75' : '#263b70',
              botCol: stLocked ? '#2c3547' : '#121d3d',
              lipCol: '#090e1f',
              lipH: 5,
              borderW: 4.0,
              radius: 10,
              chisel: false,
            });
            drawBrawlText(
              ctx,
              `${stLocked ? '🔒 ' : ''}第${st.id}关 · ${st.name}`,
              252,
              artY + artH - 60,
              {
                size: 26,
                color: stLocked ? '#cbd5e8' : '#ffe94a',
                strokeW: 6.5,
              },
            );
            drawBrawlText(ctx, stLocked ? `先通关第 ${st.id - 1} 关解锁` : st.sub, 252, artY + artH - 28, {
              size: 18,
              color: '#e6f2ff',
              maxWidth: 380,
            });

            drawBrawlIcon(ctx, 'star', 56, footY + 20, 40);
            drawBrawlText(ctx, `三星通关奖: +${st.rewardCoins}金币  +75奖杯`, 264, footY + 20, {
              size: 22,
              color: '#fff6b8',
              strokeW: 6,
            });
            drawSkewPanel(ctx, 42, footY + 48, 420, 62, {
              skew: -0.10,
              topCol: BS_YELLOW_TOP,
              botCol: BS_YELLOW_BOT,
              lipCol: BS_YELLOW_LIP,
              lipH: 7,
              borderW: 4.5,
              radius: 10,
              bevel: 6,
            });
            drawBrawlText(ctx, '‹ 上一关     |     下一关 ›', 252, footY + 79, {
              size: 26,
              color: '#ffffff',
              strokeW: 7,
            });
          } else if (i === 1) {
            for (let mIdx = 0; mIdx < 3; mIdx++) {
              const mid = this.rolledMutators[mIdx] ?? 'twin';
              const mw = 136;
              const mx = 42 + mIdx * 142;
              drawSkewPanel(ctx, mx, artY + artH - 76, mw, 60, {
                skew: -0.05,
                topCol: '#451c85',
                botCol: '#210b47',
                lipCol: '#0f0424',
                lipH: 4,
                borderW: 3.6,
                radius: 8,
                chisel: false,
              });
              drawBrawlText(ctx, `[${MUTATOR_TEXT[mid].name}]`, mx + mw * 0.5, artY + artH - 46, {
                size: 21,
                color: '#ffe84d',
                strokeW: 5.5,
                maxWidth: mw - 12,
              });
            }
            drawBrawlIcon(ctx, 'trophy', 62, footY + 20, 36);
            drawBrawlText(ctx, '胜利奖励: +30奖杯  +100战令章', 264, footY + 20, {
              size: 22,
              color: '#f5deff',
              strokeW: 6,
            });
            drawSkewPanel(ctx, 74, footY + 48, 356, 62, {
              skew: -0.10,
              topCol: BS_YELLOW_TOP,
              botCol: BS_YELLOW_BOT,
              lipCol: BS_YELLOW_LIP,
              lipH: 7,
              borderW: 4.5,
              radius: 10,
              bevel: 6,
            });
            drawBrawlIcon(ctx, 'dice', 176, footY + 79, 48);
            drawBrawlText(ctx, '摇词条', 284, footY + 79, {
              size: 30,
              color: '#ffffff',
              strokeW: 7.5,
            });
          } else {
            drawSkewPanel(ctx, 76, artY + artH - 80, 352, 64, {
              skew: -0.06,
              topCol: '#851717',
              botCol: '#420808',
              lipCol: '#210303',
              lipH: 4,
              borderW: 4.0,
              radius: 10,
              chisel: false,
            });
            drawBrawlText(ctx, bst.name, 252, artY + artH - 48, {
              size: 30,
              color: '#ffe94a',
              strokeW: 7.5,
            });
            drawBrawlIcon(ctx, 'star_chest', 64, footY + 20, 40);
            drawBrawlText(ctx, `4人小队齐上 · 赢 +${bst.rewardCoins + 60}币`, 266, footY + 20, {
              size: 22,
              color: '#ffe4dc',
              strokeW: 6,
            });
            drawSkewPanel(ctx, 52, footY + 48, 400, 62, {
              skew: -0.10,
              topCol: BS_ORANGE_TOP,
              botCol: BS_ORANGE_BOT,
              lipCol: BS_ORANGE_LIP,
              lipH: 7,
              borderW: 4.5,
              radius: 10,
              bevel: 6,
            });
            drawBrawlText(ctx, `‹ 切换首领 (${BIOME_NAME[bst.biome]}) ›`, 252, footY + 79, {
              size: 25,
              color: '#ffffff',
              strokeW: 6.5,
            });
          }
        },
        { scale: (active ? 1.015 : 0.99) * (1 - spVal * 0.03), offsetY: spVal * 4 },
      );
    }

    // 右下四切面黄金巨钮：【锁定赛事并开战!】 (B2 原画实测 x=880..1525, y=835..1005)
    const goPress = this.evGoSp.step(0, dt);
    this.qEvStart.place(
      L,
      vp,
      884,
      842,
      636,
      166,
      1,
      1,
      'evGoB2',
      ctx => {
        drawSkewPanel(ctx, 18, 10, 598, 134, {
          skew: -0.20,
          topCol: '#ffee3b',
          botCol: '#ffa600',
          lipCol: '#c46000',
          lipH: 14,
          borderW: 5.5,
          radius: 14,
          bevel: 12,
        });
        drawBrawlIcon(ctx, 'swords', 98, 77, 74);
        drawBrawlText(ctx, '锁定赛事并开战!', 360, 77, {
          size: 46,
          color: '#ffffff',
          botColor: '#fff4c8',
          strokeW: 11.5,
          shadowY: 6,
        });
      },
      { scale: 1 - goPress * 0.05, offsetY: goPress * 5 },
    );
  }

  // ================================================================ B3 乱斗战令与每日悬赏任务页（1536×1024 对位）
  private drawQuestsB3(save: SaveData, dt: number): void {
    const L = this.L;
    const vp = this.vp;
    this.drawSubHeaderB('乱斗战令与悬赏任务', 'pass_ticket', save, dt);

    const claimJ = nextClaimableJourney(save);
    const passReady = isPassChestClaimable(save);
    const curLv = save.passTierClaimed + 1;
    const curTok = save.passTokens % PASS_TOKENS_PER_TIER;
    const pPress = this.passSp.step(0, dt);

    // 上半屏：5 节点荣誉战令奖励轨道 (B3 原画实测 y=90..505)
    this.qPassTrack.place(
      L,
      vp,
      20,
      90,
      1496,
      416,
      0.5,
      0.5,
      `passB3|${curLv}|${save.passTokens}|${passReady}|${!!claimJ}`,
      ctx => {
        drawSkewPanel(ctx, 12, 56, 1472, 342, {
          skew: -0.03,
          topCol: '#242e69',
          botCol: '#12183d',
          lipCol: '#080c22',
          lipH: 9,
          borderW: 5.2,
          radius: 16,
          bevel: 8,
        });

        // 左上紫金战令等级横幅（骑跨轨道上沿）
        drawSkewPanel(ctx, 28, 8, 860, 74, {
          skew: -0.16,
          topCol: BS_PURPLE_TOP,
          botCol: BS_PURPLE_BOT,
          lipCol: BS_PURPLE_LIP,
          lipH: 7,
          borderW: 5.0,
          radius: 12,
          bevel: 7,
        });
        drawBrawlIcon(ctx, 'pass_ticket', 92, 44, 92, -0.06);
        drawBrawlText(
          ctx,
          `荣誉战令轨道 Lv.${curLv} · ${passReady ? PASS_TOKENS_PER_TIER : curTok}/${PASS_TOKENS_PER_TIER} 奖章`,
          488,
          46,
          {
            size: 34,
            color: '#ffffff',
            strokeW: 8.5,
          },
        );

        // 贯穿节点背后的黄金进度能量横杠
        drawBrawlProgressBar(
          ctx,
          84,
          236,
          1320,
          26,
          passReady ? 0.45 : 0.25 + (curTok / PASS_TOKENS_PER_TIER) * 0.2,
          '#ffee42',
          '#ff9d08',
          0,
        );

        const baseTier = Math.max(1, curLv - 1);
        const nodes: Array<{
          lv: number;
          icon?: BrawlIconId;
          hero?: HeroId;
          label: string;
          claimed?: boolean;
          ready?: boolean;
          grand?: boolean;
        }> = [
          { lv: baseTier, icon: 'coin', label: '金币 ×200', claimed: true },
          {
            lv: baseTier + 1,
            icon: 'star_chest',
            label: claimJ ? claimJ.title : '爆裂补给箱 ×1',
            ready: passReady || !!claimJ,
          },
          { lv: baseTier + 2, icon: 'gem', label: '宝石 ×25' },
          { lv: baseTier + 3, icon: 'energy_cards', label: '英雄能量卡 ×30' },
          { lv: baseTier + 4, hero: 'white_boss', label: '史诗英雄【叛逆白霸】', grand: true },
        ];

        let curX = 46;
        for (let idx = 0; idx < nodes.length; idx++) {
          const nd = nodes[idx];
          const cw = nd.grand ? 356 : 236;
          const ch = 266;
          const cy = 108;
          drawSkewPanel(ctx, curX, cy, cw, ch, {
            skew: -0.04,
            topCol: nd.ready ? BS_YELLOW_TOP : nd.grand ? '#a83dff' : '#582ab8',
            botCol: nd.ready ? BS_YELLOW_BOT : nd.grand ? '#5d12b5' : '#321478',
            lipCol: nd.ready ? BS_YELLOW_LIP : '#1b0847',
            lipH: 8,
            borderW: 4.8,
            radius: 14,
            bevel: 8,
            glowCol: nd.ready || nd.grand ? '#ffe938' : undefined,
            glowW: nd.ready ? 10 : 5,
          });

          // 顶部六角风等级铭牌
          drawSkewBadge(
            ctx,
            `${nd.lv}`,
            curX + cw * 0.5,
            cy,
            66,
            40,
            nd.ready || nd.grand ? BS_YELLOW_TOP : '#b88cff',
            nd.ready || nd.grand ? BS_YELLOW_BOT : '#6c3fd1',
            '#2a1170',
            26,
            -0.08,
          );

          if (nd.hero) {
            drawHeroAvatarCard(ctx, nd.hero, curX + 24, cy + 26, cw - 48, ch - 84, {
              topCol: '#cf66ff',
              botCol: '#6d17c9',
              lipH: 4,
              borderW: 3.8,
              skew: -0.03,
              portraitScale: 0.96,
            });
            drawSkewBadge(
              ctx,
              '史诗',
              curX + cw - 56,
              cy + 40,
              76,
              32,
              BS_PURPLE_TOP,
              BS_PURPLE_BOT,
              BS_PURPLE_LIP,
              20,
              -0.12,
            );
          } else if (nd.icon) {
            drawBrawlIcon(ctx, nd.icon, curX + cw * 0.5, cy + 108, 132);
          }

          drawBrawlText(ctx, nd.label, curX + cw * 0.5, cy + 198, {
            size: 24,
            color: '#ffffff',
            strokeW: 6.5,
            maxWidth: cw - 28,
          });

          if (nd.claimed) {
            drawSkewBadge(ctx, '✓ 已领取', curX + cw * 0.5, cy + 238, 152, 36, '#2d7548', '#1a4a2d', '#0d2918', 21);
          } else if (nd.ready) {
            drawSkewBadge(
              ctx,
              '点击领取!',
              curX + cw * 0.5,
              cy + 238,
              186,
              42,
              BS_YELLOW_TOP,
              BS_YELLOW_BOT,
              BS_YELLOW_LIP,
              24,
            );
          }

          curX += cw + 26;
        }
      },
      { scale: 1 - pPress * 0.02, offsetY: pPress * 3 },
    );

    // 中部【每日与赛季悬赏】绿勾夹板横幅 (B3 原画实测 x=46..580, y=505..598)
    this.qQuestHead.place(L, vp, 34, 502, 560, 98, 0, 0.5, 'qHeadB3', ctx => {
      drawSkewPanel(ctx, 22, 18, 518, 64, {
        skew: -0.18,
        topCol: BS_PURPLE_TOP,
        botCol: BS_PURPLE_BOT,
        lipCol: BS_PURPLE_LIP,
        lipH: 7,
        borderW: 4.8,
        radius: 12,
        bevel: 6,
      });
      drawBrawlFx(ctx, 'quest_board', 82, 48, 96, 92, -0.08);
      drawBrawlText(ctx, '每日与赛季悬赏', 312, 50, {
        size: 36,
        color: '#ffffff',
        strokeW: 9,
      });
    });

    // 下半屏：2×2 每日与赛季悬赏任务大卡 (B3 原画实测 x=14 / 774, y=602 / 802, w=748, h=192)
    for (let i = 0; i < QUEST_DEFS.length; i++) {
      const def = QUEST_DEFS[i];
      const tier = save.questTier[def.id] ?? 0;
      const goal = questTarget(def, tier);
      const cur = Math.min(goal, save.questProg[def.id] ?? 0);
      const ready = cur >= goal;
      const col = i % 2;
      const row = Math.floor(i / 2);
      const qPress = this.questSp[i].step(0, dt);

      this.qQuests[i].place(
        L,
        vp,
        14 + col * 758,
        600 + row * 198,
        750,
        192,
        col === 0 ? 0 : 1,
        1,
        `qB3_${i}|${cur}|${goal}|${ready}`,
        ctx => {
          drawSkewPanel(ctx, 10, 8, 730, 166, {
            skew: -0.05,
            topCol: ready ? '#219bff' : '#6c33e0',
            botCol: ready ? '#0e5bc7' : '#3d1596',
            lipCol: ready ? '#073275' : '#1f0854',
            lipH: 8,
            borderW: 5.0,
            radius: 14,
            bevel: 8,
            glowCol: ready ? '#ffe938' : undefined,
          });

          drawBrawlIcon(ctx, QUEST_ICONS[i % QUEST_ICONS.length], 98, 90, 142);
          drawBrawlText(ctx, def.title, 184, 58, {
            size: 29,
            align: 'left',
            color: '#ffffff',
            strokeW: 7.5,
            maxWidth: 360,
          });

          drawBrawlProgressBar(ctx, 184, 106, 356, 36, cur / Math.max(1, goal), '#62f759', '#19bf2e', -0.10);
          drawBrawlText(ctx, `${cur}/${goal}`, 362, 124, {
            size: 24,
            color: '#ffffff',
            strokeW: 6.5,
          });

          // 右侧黄金领奖方钮
          drawSkewPanel(ctx, 560, 34, 158, 112, {
            skew: -0.08,
            topCol: BS_YELLOW_TOP,
            botCol: BS_YELLOW_BOT,
            lipCol: BS_YELLOW_LIP,
            lipH: 7,
            borderW: 4.5,
            radius: 12,
            bevel: 7,
          });
          if (ready) {
            drawBrawlText(ctx, '领取', 639, 68, {
              size: 30,
              color: '#ffffff',
              strokeW: 7.5,
            });
            drawBrawlText(ctx, `+${def.rewardTokens}章`, 639, 110, {
              size: 25,
              color: '#fff6c2',
              strokeW: 6.5,
            });
          } else {
            drawBrawlText(ctx, `+${def.rewardTokens}章`, 639, 68, {
              size: 27,
              color: '#ffffff',
              strokeW: 7,
            });
            drawBrawlText(ctx, `+${def.rewardCoins}币`, 639, 110, {
              size: 25,
              color: '#fff6c2',
              strokeW: 6.5,
            });
          }
        },
        { scale: 1 - qPress * 0.04, offsetY: qPress * 4 },
      );
    }
  }

  // ================================================================ B4 三连点爆裂开箱演出页（1536×1024 对位）
  private drawChestB4(
    save: SaveData,
    dt: number,
    chestState:
      | {
          opened: boolean;
          tapCount: number;
          visualTier: 'common' | 'rare' | 'epic';
          result: ChestRewardResult | null;
        }
      | undefined,
  ): void {
    const L = this.L;
    const vp = this.vp;
    const opened = !!chestState?.opened;
    const res = chestState?.result ?? null;
    const vTier = chestState?.visualTier ?? 'common';
    const tapsLeft = Math.max(1, 3 - (chestState?.tapCount ?? 0));

    // 四周飞散金币宝石彩带簇（还原 B4 爆箱狂欢氛围！）
    this.qChestConfettiL.place(L, vp, -10, 40, 340, 290, 0, 0, 'cfL', ctx => {
      drawBrawlFx(ctx, 'loot_confetti', 170, 145, 310, 260, -0.22);
    });
    this.qChestConfettiR.place(L, vp, 1210, 520, 340, 290, 1, 1, 'cfR', ctx => {
      drawBrawlFx(ctx, 'loot_confetti', 170, 145, 310, 260, 0.35);
    });

    // 左上返回按钮
    const bPress = this.backSp.step(0, dt);
    this.qTopBack.place(
      L,
      vp,
      16,
      16,
      216,
      70,
      0,
      0,
      'chestBackB4',
      ctx => {
        drawSkewPanel(ctx, 8, 6, 200, 52, {
          skew: -0.18,
          topCol: BS_YELLOW_TOP,
          botCol: BS_YELLOW_BOT,
          lipCol: BS_YELLOW_LIP,
          lipH: 6,
          borderW: 4.5,
          radius: 10,
          bevel: 6,
        });
        drawBrawlText(ctx, '‹ 返回大厅', 108, 32, { size: 26, color: '#ffffff', strokeW: 7 });
      },
      { scale: 1 - bPress * 0.05 },
    );

    // 顶部紫金大绶带 (B4 原画实测 x=306..1213, y=5..200)
    const starCount = vTier === 'epic' ? 3 : vTier === 'rare' ? 2 : 1;
    this.qChestRibbon.place(
      L,
      vp,
      286,
      8,
      964,
      188,
      0.5,
      0,
      `chRibB4|${opened}|${vTier}|${tapsLeft}|${res?.tierLabel ?? ''}`,
      ctx => {
        // 左右金色燕尾飘带底座
        drawSkewPanel(ctx, 26, 48, 140, 96, {
          skew: -0.22,
          topCol: BS_YELLOW_TOP,
          botCol: BS_YELLOW_BOT,
          lipCol: BS_YELLOW_LIP,
          lipH: 8,
          borderW: 4.8,
          radius: 10,
        });
        drawSkewPanel(ctx, 798, 48, 140, 96, {
          skew: -0.22,
          topCol: BS_YELLOW_TOP,
          botCol: BS_YELLOW_BOT,
          lipCol: BS_YELLOW_LIP,
          lipH: 8,
          borderW: 4.8,
          radius: 10,
        });

        const topC = vTier === 'epic' ? '#b842ff' : vTier === 'rare' ? '#8c33ff' : '#268dff';
        const botC = vTier === 'epic' ? '#6712cc' : vTier === 'rare' ? '#4f12ad' : '#124fb5';
        drawSkewPanel(ctx, 92, 16, 780, 132, {
          skew: -0.14,
          topCol: topC,
          botCol: botC,
          lipCol: '#290766',
          lipH: 11,
          borderW: 5.5,
          radius: 14,
          bevel: 10,
          glowCol: vTier === 'epic' ? '#ffe938' : undefined,
        });

        for (let s = 0; s < starCount; s++) {
          drawBrawlIcon(ctx, 'star', 168 + s * 66, 78, 78);
        }
        const mainTxt =
          opened && res
            ? `${res.tierLabel}大爆!`
            : vTier === 'epic'
              ? '史诗金箱就绪!'
              : vTier === 'rare'
                ? '稀有紫箱蓄能!'
                : '爆裂补给箱!';
        drawBrawlText(ctx, mainTxt, 574, 68, {
          size: 56,
          color: '#ffee42',
          botColor: '#ffffff',
          strokeW: 13,
          shadowY: 6.5,
          maxWidth: 500,
        });
        const subTxt = opened ? '(3连点满阶跃迁)' : `猛点中央宝箱跃迁品阶! (剩余敲击 ${tapsLeft} 次)`;
        drawBrawlText(ctx, subTxt, 520, 128, {
          size: 27,
          color: '#ffffff',
          strokeW: 7.5,
        });
      },
    );

    if (opened && res) {
      const pop = Math.max(0.1, this.chestPopSp.step(1, dt));
      const hSpec = HERO_SPECS[res.heroId];

      // 左侧英雄解锁/突破金卡 (B4 原画实测 x=64..452, y=265..679)
      this.qChestHeroCard.place(
        L,
        vp,
        48,
        228,
        420,
        466,
        0,
        0.5,
        `chHeroB4|${res.heroId}|${res.unlockedNew}`,
        ctx => {
          drawHeroAvatarCard(ctx, res.heroId, 24, 42, 372, 396, {
            topCol: BS_YELLOW_TOP,
            botCol: BS_YELLOW_BOT,
            lipCol: BS_YELLOW_LIP,
            lipH: 12,
            selected: true,
            borderW: 5.5,
            radius: 16,
            skew: -0.09,
            portraitScale: 0.96,
            portraitOffsetY: 8,
          });
          drawBrawlIcon(ctx, 'crown', 92, 40, 84, -0.22);
          drawBrawlText(ctx, res.unlockedNew ? '解锁全新英雄!' : '英雄战力突破!', 218, 86, {
            size: 34,
            color: '#ffffff',
            strokeW: 9,
          });
          drawSkewPanel(ctx, 44, 358, 332, 66, {
            skew: -0.09,
            topCol: BS_YELLOW_TOP,
            botCol: BS_YELLOW_BOT,
            lipCol: BS_YELLOW_LIP,
            lipH: 7,
            borderW: 4.8,
            radius: 10,
            bevel: 6,
          });
          drawBrawlText(ctx, `【${hSpec.name}】`, 210, 391, {
            size: 34,
            color: '#ffffff',
            strokeW: 8.5,
          });
        },
        { scale: pop },
      );

      // 右侧三联战利品飞卡 (B4 原画实测 x=1084..1487, y=298..738)
      this.qChestLootStack.place(
        L,
        vp,
        1066,
        278,
        444,
        476,
        1,
        0.5,
        `chLootB4|${res.cardsAdded}|${res.coinsAdded}|${res.gemsAdded}`,
        ctx => {
          // 1) 天蓝能量卡大框
          drawSkewPanel(ctx, 18, 16, 408, 178, {
            skew: -0.12,
            topCol: BS_SKY_TOP,
            botCol: BS_SKY_BOT,
            lipCol: BS_SKY_LIP,
            lipH: 10,
            borderW: 5.2,
            radius: 14,
            bevel: 9,
          });
          drawBrawlIcon(ctx, 'energy_cards', 112, 105, 142);
          drawBrawlText(ctx, '英雄能量卡', 292, 64, {
            size: 30,
            color: '#ffffff',
            strokeW: 8,
          });
          drawBrawlText(ctx, `+${res.cardsAdded}`, 288, 134, {
            size: 62,
            color: '#ffee42',
            botColor: '#ffa80a',
            strokeW: 13,
          });

          // 2) 亮金金币条
          drawSkewPanel(ctx, 32, 220, 384, 102, {
            skew: -0.12,
            topCol: BS_YELLOW_TOP,
            botCol: BS_YELLOW_BOT,
            lipCol: BS_YELLOW_LIP,
            lipH: 8,
            borderW: 4.8,
            radius: 12,
            bevel: 8,
          });
          drawBrawlIcon(ctx, 'coin', 98, 271, 92);
          drawBrawlText(ctx, `金币 +${res.coinsAdded}`, 266, 271, {
            size: 38,
            color: '#ffffff',
            strokeW: 9.5,
          });

          // 3) 碧青宝石条
          drawSkewPanel(ctx, 32, 342, 384, 102, {
            skew: -0.12,
            topCol: '#36f0db',
            botCol: '#0ea3ba',
            lipCol: '#065a6e',
            lipH: 8,
            borderW: 4.8,
            radius: 12,
            bevel: 8,
          });
          drawBrawlIcon(ctx, 'gem', 98, 393, 92);
          drawBrawlText(ctx, `宝石 +${res.gemsAdded}`, 266, 393, {
            size: 38,
            color: '#ffffff',
            strokeW: 9.5,
          });
        },
        { scale: pop },
      );

      // 底部双按钮 (B4 原画实测 claim_btn x=212..710 y=865..1008; again_btn x=755..1317 y=865..1008)
      const clPress = this.chestClaimSp.step(0, dt);
      const agPress = this.chestAgainSp.step(0, dt);

      this.qChestClaimBtn.place(
        L,
        vp,
        208,
        862,
        506,
        146,
        0.5,
        1,
        'chClaimB4',
        ctx => {
          drawSkewPanel(ctx, 14, 10, 478, 112, {
            skew: -0.16,
            topCol: BS_GREEN_TOP,
            botCol: BS_GREEN_BOT,
            lipCol: BS_GREEN_LIP,
            lipH: 13,
            borderW: 5.5,
            radius: 14,
            bevel: 11,
          });
          drawBrawlText(ctx, '收下奖励!', 253, 66, {
            size: 46,
            color: '#ffffff',
            strokeW: 11,
            shadowY: 5.5,
          });
        },
        { scale: 1 - clPress * 0.05, offsetY: clPress * 5 },
      );

      const againTxt =
        save.chests > 0
          ? `再开一箱 (免费×${save.chests})`
          : save.coins >= CHEST_COIN_COST
            ? `再开一箱 (${CHEST_COIN_COST}币)`
            : '金币不足 · 返回';
      this.qChestAgainBtn.place(
        L,
        vp,
        754,
        862,
        566,
        146,
        0.5,
        1,
        `chAgainB4|${againTxt}`,
        ctx => {
          drawSkewPanel(ctx, 14, 10, 538, 112, {
            skew: -0.16,
            topCol: BS_YELLOW_TOP,
            botCol: BS_YELLOW_BOT,
            lipCol: BS_YELLOW_LIP,
            lipH: 13,
            borderW: 5.5,
            radius: 14,
            bevel: 11,
          });
          drawBrawlText(ctx, againTxt, 283, 66, {
            size: 40,
            color: '#ffffff',
            strokeW: 10,
            shadowY: 5,
            maxWidth: 486,
          });
        },
        { scale: 1 - agPress * 0.05, offsetY: agPress * 5 },
      );
    }
  }

  dispose(): void {
    for (const q of this.allQuads()) q.dispose();
  }
}
