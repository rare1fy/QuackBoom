// 《嘎嘎乱炸》A1 荒野乱斗（Brawl Stars）斜切街机风主界面与四大核心元系统面板（WormLobby）
// 严格对齐选定的 A1 实机效果图与 B1-B4 系统界面稿：
// - A1 主界面：左上钴蓝斜切荣誉征程条（含队长头像与下一档预览）、右上深海蓝货币胶囊与图鉴入口（留出小游戏右上胶囊安全区）、
//   左侧三枚电光紫斜切功能钮（英雄/乱斗战令/爆裂宝箱 + 绿/红角标）、底部展台英雄铭牌与左右切换箭头、右下湖蓝选关贴 + 巨型亮黄【对战出击！】
// - B1 英雄小队养成与星徽觉醒页（左 38% 360° 实时 3D 体素展台 + 右 62% 属性星徽档案与 2×3 稀有度体素肖像卡）
// - B2 三大赛事与章节选关页（三列并排荒野斜切赛事大卡，内嵌 Codex 定制立绘插画、子关卡切换与摇词条）
// - B3 乱斗战令轨道与 2×2 每日悬赏任务页
// - B4 三连点品阶跃迁开箱演出页（配合 PlazaStage 中央紫金 3D 宝箱爆开与新英雄跃出）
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
  drawBrawlBanner,
  drawBrawlIcon,
  drawBrawlProgressBar,
  drawBrawlText,
  drawHeroAvatarCard,
  drawSkewBadge,
  drawSkewPanel,
  traceSkewRoundedRect,
  type BrawlIconId,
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

const RARITY_PALETTE: Record<string, { top: string; bot: string; lip: string }> = {
  starter: { top: '#3398ff', bot: '#155fd6', lip: '#0a3685' },
  rare: { top: '#43e856', bot: '#18a82e', lip: '#0b6119' },
  super_rare: { top: '#2cd9ff', bot: '#0c88d9', lip: '#074d82' },
  epic: { top: '#b84dff', bot: '#7519d6', lip: '#440a85' },
  legendary: { top: '#ffd836', bot: '#e08d0b', lip: '#8a4f00' },
};

const QUEST_ICONS: BrawlIconId[] = ['crest_goose', 'w_bazooka', 'trophy', 'w_banana'];

export class WormLobby {
  mode: LobbySubScreen = 'home';
  inspectHeroId: HeroId = 'snowball';
  rolledMutators: MutatorId[] = ['twin', 'roast', 'swap'];

  private W = 1280;
  private H = 720;
  private k = 1;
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
  private qQuests: BrawlQuad[] = [];

  // B4 爆裂开箱演出页组件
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
    for (let i = 0; i < QUEST_DEFS.length; i++) {
      this.qQuests.push(new BrawlQuad(host, 25));
    }

    this.qChestRibbon = new BrawlQuad(host, 26);
    this.qChestHeroCard = new BrawlQuad(host, 26);
    this.qChestLootStack = new BrawlQuad(host, 26);
    this.qChestClaimBtn = new BrawlQuad(host, 27);
    this.qChestAgainBtn = new BrawlQuad(host, 27);

    this.layout(this.W, this.H);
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
      ...this.qQuests,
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
    this.W = Math.max(320, w);
    this.H = Math.max(240, h);
    this.k = Math.max(0.54, Math.min(1.06, Math.min(this.H / 700, this.W / 1260)));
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

    // ---------------- 1. A1 主界面（home）交互 ----------------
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

      // 中央广场拖拽 360° 旋转队长 / 轻点欢呼跳跃
      this.draggingHero = true;
      this.dragPid = id;
      this.dragStartX = x;
      this.dragStartY = y;
      this.dragLastX = x;
      this.dragMoved = 0;
      return true;
    }

    // ---------------- 2. B1 英雄小队与觉醒页（brawlers）交互 ----------------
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
      if (x < this.W * 0.42) {
        this.draggingHero = true;
        this.dragPid = id;
        this.dragStartX = x;
        this.dragStartY = y;
        this.dragLastX = x;
        this.dragMoved = 0;
      }
      return true;
    }

    // ---------------- 3. B2 三大赛事与选关页（events）交互 ----------------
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

    // ---------------- 4. B3 乱斗战令与悬赏任务页（quests）交互 ----------------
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

    // ---------------- 5. B4 三连点爆裂开箱页（chest）交互 ----------------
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

  // ================================================================ 逐帧绘制（纹理脏缓存，稳帧 0 重绘开销）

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

    const k = this.k;
    const topY = Math.round(44 * k);
    // 右上角预留微信小游戏胶囊安全区
    const rightSafe = Math.round(92 * k);

    if (this.mode === 'home') {
      this.drawHomeA1(save, dt, time, k, topY, rightSafe);
    } else if (this.mode === 'brawlers') {
      this.drawBrawlersB1(save, dt, k, topY, rightSafe);
    } else if (this.mode === 'events') {
      this.drawEventsB2(save, dt, k, topY, rightSafe);
    } else if (this.mode === 'quests') {
      this.drawQuestsB3(save, dt, k, topY, rightSafe);
    } else if (this.mode === 'chest') {
      this.drawChestB4(save, dt, chestState, k, topY);
    }
  }

  // ---------------------------------------------------------------- A1 主界面（1:1 复刻 A1_主界面_荒野乱斗斜切街机风）
  private drawHomeA1(
    save: SaveData,
    dt: number,
    time: number,
    k: number,
    topY: number,
    rightSafe: number,
  ): void {
    const L = this.L;

    // 1. 左上角：荒野乱斗钴蓝斜切【荣誉征程 + 指挥官头像 + 下一档预览】
    const jW = Math.round(432 * k);
    const jH = Math.round(86 * k);
    const jX = Math.round(18 * k + jW * 0.5);
    const jY = Math.round(12 * k + jH * 0.5);
    const claimJ = nextClaimableJourney(save);
    const nextJ = claimJ ?? nextUpcomingJourney(save);
    const jRatio = Math.max(0.08, Math.min(1, save.trophies / Math.max(1, nextJ.trophies)));

    this.qJourney.update(
      L,
      jX,
      jY,
      jW,
      jH,
      `j|${save.captainId}|${save.trophies}|${nextJ.id}|${!!claimJ}`,
      (ctx, w, h) => {
        const pad = 6 * k;
        drawSkewPanel(ctx, pad + 8 * k, pad, w - pad * 2 - 14 * k, h - pad * 2 - 6 * k, {
          topCol: BS_BLUE_TOP,
          botCol: BS_BLUE_BOT,
          lipCol: BS_BLUE_LIP,
          lipH: 6 * k,
          borderW: 3.8 * k,
          radius: 10 * k,
          glowCol: claimJ ? '#ffe938' : undefined,
        });

        // 左侧指挥官体素鸭方形头像框
        const avS = Math.round(64 * k);
        drawHeroAvatarCard(ctx, save.captainId, pad + 18 * k, (h - avS) * 0.5 - 3 * k, avS, avS, {
          topCol: '#59d4ff',
          botCol: '#1b75e0',
          lipCol: '#0c3b82',
          lipH: 4 * k,
          borderW: 3.2 * k,
          radius: 7 * k,
          skew: -0.08,
        });

        // 中段：雪球指挥官 + 金奖杯 + 奖杯数 + 青色高亮进度条
        const midX = pad + 94 * k;
        drawBrawlText(ctx, '雪球指挥官', midX, 24 * k, {
          size: Math.round(19 * k),
          align: 'left',
          color: '#ffffff',
        });
        drawBrawlIcon(ctx, 'trophy', midX + 16 * k, 50 * k, 32 * k);
        drawBrawlText(ctx, save.trophies.toLocaleString(), midX + 36 * k, 51 * k, {
          size: Math.round(24 * k),
          align: 'left',
          color: '#ffe94a',
          botColor: '#ffaa12',
        });
        drawBrawlProgressBar(ctx, midX, 66 * k, 148 * k, 11 * k, jRatio, '#47f6ff', '#0da8f0');

        // 分隔斜线
        ctx.save();
        ctx.strokeStyle = 'rgba(9, 14, 30, 0.55)';
        ctx.lineWidth = 2.5 * k;
        ctx.beginPath();
        ctx.moveTo(w - 156 * k, 14 * k);
        ctx.lineTo(w - 166 * k, h - 18 * k);
        ctx.stroke();
        ctx.restore();

        // 右段：下一档奖励预览
        const rx = w - 152 * k;
        drawBrawlText(ctx, claimJ ? '可领取！' : '下一档:', rx, 28 * k, {
          size: Math.round(14 * k),
          align: 'left',
          color: claimJ ? '#65ff7a' : '#d6e8ff',
        });
        const shortTitle = nextJ.heroId ? HERO_SPECS[nextJ.heroId].name : nextJ.title.replace(/\s+/g, '');
        drawBrawlText(ctx, shortTitle, rx, 52 * k, {
          size: Math.round(17 * k),
          align: 'left',
          color: '#ffe548',
          maxWidth: 82 * k,
        });
        if (nextJ.heroId) {
          drawHeroAvatarCard(ctx, nextJ.heroId, w - 66 * k, 15 * k, 46 * k, 50 * k, {
            topCol: '#3ca8ff',
            botCol: '#1754b8',
            lipH: 3 * k,
            borderW: 2.6 * k,
            radius: 6 * k,
          });
        } else {
          const rIcon: BrawlIconId = nextJ.chests ? 'star_chest' : nextJ.gems ? 'gem' : 'coin';
          drawBrawlIcon(ctx, rIcon, w - 42 * k, 42 * k, 44 * k);
        }
      },
    );

    // 2. 右上角：金币胶囊 + 宝石胶囊 + 蓝底【图鉴】按钮
    this.drawTopCurrencies(save, k, topY, rightSafe, true);

    // 3. 左侧竖排 3 枚电光紫斜切大按钮（英雄 / 乱斗战令 / 爆裂宝箱）
    const unlockedCount = HERO_IDS.filter(id => save.heroes[id]?.unlocked).length;
    const anyHeroUp = hasAnyHeroUpgradeable(save);
    const claimableQuests =
      QUEST_DEFS.filter(q => isQuestClaimable(save, q.id)).length +
      (isPassChestClaimable(save) ? 1 : 0) +
      (claimJ ? 1 : 0);

    const sideSpecs: Array<{
      icon: BrawlIconId;
      title: string;
      sub?: string;
      badge?: { txt: string; kind: 'green' | 'red' | 'gold' };
    }> = [
      {
        icon: 'hero_tab',
        title: '英雄',
        sub: `(${unlockedCount}/${HERO_IDS.length})`,
        badge: anyHeroUp ? { txt: '可升级', kind: 'green' } : undefined,
      },
      {
        icon: 'pass_ticket',
        title: '乱斗战令',
        badge: claimableQuests > 0 ? { txt: `${claimableQuests}`, kind: 'red' } : undefined,
      },
      {
        icon: 'star_chest',
        title: '爆裂宝箱',
        badge:
          save.chests > 0
            ? { txt: `免费×${save.chests}`, kind: 'green' }
            : save.coins >= CHEST_COIN_COST
              ? { txt: `${CHEST_COIN_COST}币`, kind: 'gold' }
              : undefined,
      },
    ];

    const sW = Math.round(196 * k);
    const sH = Math.round(108 * k);
    const sX = Math.round(16 * k + sW * 0.5);
    const sBaseY = Math.round(this.H * 0.34);
    const sGap = Math.round(126 * k);

    for (let i = 0; i < 3; i++) {
      const spVal = this.sideSp[i].step(0, dt);
      const item = sideSpecs[i];
      const cy = sBaseY + i * sGap;
      this.qSides[i].update(
        L,
        sX,
        cy,
        sW,
        sH,
        `side${i}|${item.title}|${item.sub ?? ''}|${item.badge?.txt ?? ''}`,
        (ctx, w, h) => {
          const bx = 10 * k;
          const by = 16 * k;
          const bw = w - 22 * k;
          const bh = h - 24 * k;
          drawSkewPanel(ctx, bx, by, bw, bh, {
            topCol: BS_PURPLE_TOP,
            botCol: BS_PURPLE_BOT,
            lipCol: BS_PURPLE_LIP,
            lipH: 7 * k,
            borderW: 3.8 * k,
            radius: 10 * k,
          });
          drawBrawlIcon(ctx, item.icon, bx + 44 * k, by + bh * 0.48, 72 * k);
          if (item.sub) {
            drawBrawlText(ctx, item.title, bx + bw * 0.66, by + bh * 0.38, {
              size: Math.round(25 * k),
              color: '#ffffff',
            });
            drawBrawlText(ctx, item.sub, bx + bw * 0.66, by + bh * 0.72, {
              size: Math.round(18 * k),
              color: '#e6dcff',
            });
          } else {
            drawBrawlText(ctx, item.title, bx + bw * 0.65, by + bh * 0.52, {
              size: Math.round(22 * k),
              color: '#ffffff',
            });
          }

          if (item.badge) {
            const isRed = item.badge.kind === 'red';
            const isGreen = item.badge.kind === 'green';
            const bTop = isRed ? BS_RED_TOP : isGreen ? BS_GREEN_TOP : BS_YELLOW_TOP;
            const bBot = isRed ? BS_RED_BOT : isGreen ? BS_GREEN_BOT : BS_YELLOW_BOT;
            const bLip = isRed ? BS_RED_LIP : isGreen ? BS_GREEN_LIP : BS_YELLOW_LIP;
            const badgeW = isRed ? 42 * k : 78 * k;
            drawSkewBadge(
              ctx,
              item.badge.txt,
              bx + bw - badgeW * 0.36,
              by + 2 * k,
              badgeW,
              26 * k,
              bTop,
              bBot,
              bLip,
              Math.round((isRed ? 18 : 15) * k),
            );
          }
        },
        {
          scale: 1 - spVal * 0.04,
          offsetY: spVal * 3 * k,
        },
      );
    }

    // 4. 中央展台下方英雄铭牌与左右蓝底切换箭头（严格贴合 A1 八角金盘底座！）
    const capSpec = HERO_SPECS[save.captainId];
    const capProg = save.heroes[save.captainId];
    const evo = heroEvoStars(capProg.level);
    const plateW = Math.round(310 * k);
    const plateH = Math.round(66 * k);
    const plateX = Math.round(this.W * 0.495);
    const plateY = Math.round(this.H * 0.805);

    this.qHeroPlate.update(
      L,
      plateX,
      plateY,
      plateW,
      plateH,
      `plate|${save.captainId}|${capProg.level}|${evo}`,
      (ctx, w, h) => {
        drawSkewPanel(ctx, 10 * k, 8 * k, w - 20 * k, h - 16 * k, {
          topCol: '#243252',
          botCol: '#10172b',
          lipCol: '#070b16',
          lipH: 5 * k,
          borderW: 3.4 * k,
          radius: 8 * k,
        });
        // 顶部星徽数 + Lv 胶囊
        const starStart = w * 0.36 - (evo - 1) * 12 * k;
        for (let s = 0; s < evo; s++) {
          drawBrawlIcon(ctx, 'star', starStart + s * 24 * k, 18 * k, 24 * k);
        }
        drawSkewBadge(
          ctx,
          `Lv.${capProg.level}`,
          w * 0.57,
          18 * k,
          56 * k,
          21 * k,
          BS_SKY_TOP,
          BS_SKY_BOT,
          BS_SKY_LIP,
          Math.round(13.5 * k),
        );
        drawBrawlText(ctx, `${capSpec.name} · ${capSpec.perkName}`, w * 0.5, 44 * k, {
          size: Math.round(18.5 * k),
          color: '#ffffff',
          maxWidth: w - 42 * k,
        });
      },
    );

    const arrW = Math.round(54 * k);
    const arrH = Math.round(56 * k);
    const lDep = this.arrowLSp.step(0, dt);
    const rDep = this.arrowRSp.step(0, dt);
    const drawArrowBtn = (dir: -1 | 1) => (ctx: CanvasRenderingContext2D, w: number, h: number) => {
      drawSkewPanel(ctx, 6 * k, 5 * k, w - 12 * k, h - 13 * k, {
        topCol: BS_SKY_TOP,
        botCol: BS_SKY_BOT,
        lipCol: BS_SKY_LIP,
        lipH: 5 * k,
        borderW: 3.4 * k,
        radius: 8 * k,
      });
      drawBrawlText(ctx, dir < 0 ? '‹' : '›', w * 0.5, h * 0.43, {
        size: Math.round(34 * k),
        slant: 0,
        color: '#ffffff',
      });
    };
    this.qHeroPrev.update(L, plateX - Math.round(172 * k), plateY + Math.round(4 * k), arrW, arrH, 'arrL', drawArrowBtn(-1), {
      scale: 1 - lDep * 0.06,
      offsetY: lDep * 3 * k,
    });
    this.qHeroNext.update(L, plateX + Math.round(172 * k), plateY + Math.round(4 * k), arrW, arrH, 'arrR', drawArrowBtn(1), {
      scale: 1 - rDep * 0.06,
      offsetY: rDep * 3 * k,
    });

    // 5. 右下黄金双联锚点：左【湖蓝斜切选关贴】 + 右【巨型亮黄斜切 对战出击！】
    const playW = Math.round(288 * k);
    const playH = Math.round(114 * k);
    const playX = Math.round(this.W - 16 * k - playW * 0.5);
    const playY = Math.round(this.H - 12 * k - playH * 0.5);
    const pPress = this.playSp.step(0, dt);
    const pulse = 1 + Math.sin(time * 4.2) * 0.012;

    this.qPlayBig.update(
      L,
      playX,
      playY,
      playW,
      playH,
      'playA1',
      (ctx, w, h) => {
        drawSkewPanel(ctx, 12 * k, 6 * k, w - 24 * k, h - 20 * k, {
          topCol: BS_YELLOW_TOP,
          botCol: BS_YELLOW_BOT,
          lipCol: BS_YELLOW_LIP,
          lipH: 10 * k,
          borderW: 4.4 * k,
          radius: 12 * k,
          topGlint: 0.52,
        });
        drawBrawlText(ctx, '对战出击!', w * 0.5, h * 0.46, {
          size: Math.round(42 * k),
          color: '#ffffff',
          botColor: '#fff5cc',
          strokeW: Math.max(5, 9.5 * k),
          shadowY: 4.5 * k,
        });
      },
      {
        scale: pulse * (1 - pPress * 0.05),
        offsetY: pPress * 5 * k,
      },
    );

    const evW = Math.round(244 * k);
    const evH = Math.round(108 * k);
    const evX = Math.round(playX - playW * 0.5 - evW * 0.5 + 14 * k);
    const evY = playY + Math.round(3 * k);
    const evPress = this.evMiniSp.step(0, dt);
    const curStage = getStageSpec(Math.min(save.selectedStage, save.unlockedStage));
    const curStars = save.stageStars[curStage.id] ?? 0;
    const curBoss = getStageSpec(save.selectedBossStage);

    this.qEventMini.update(
      L,
      evX,
      evY,
      evW,
      evH,
      `evMini|${save.eventMode}|${curStage.id}|${curStars}|${curBoss.id}|${this.rolledMutators.join(',')}`,
      (ctx, w, h) => {
        const isBrawl = save.eventMode === 'brawl';
        const isBoss = save.eventMode === 'boss';
        drawSkewPanel(ctx, 10 * k, 6 * k, w - 20 * k, h - 18 * k, {
          topCol: isBoss ? BS_RED_TOP : isBrawl ? BS_PURPLE_TOP : BS_SKY_TOP,
          botCol: isBoss ? BS_RED_BOT : isBrawl ? BS_PURPLE_BOT : BS_SKY_BOT,
          lipCol: isBoss ? BS_RED_LIP : isBrawl ? BS_PURPLE_LIP : BS_SKY_LIP,
          lipH: 8 * k,
          borderW: 4.0 * k,
          radius: 11 * k,
        });

        if (save.eventMode === 'campaign') {
          drawBrawlText(ctx, `主线第${curStage.id}关`, w * 0.5, 27 * k, {
            size: Math.round(18 * k),
            color: '#ffffff',
          });
          drawBrawlText(ctx, curStage.name.replace(/\s+/g, ''), w * 0.5, 52 * k, {
            size: Math.round(20 * k),
            color: '#fff6d6',
            maxWidth: w - 38 * k,
          });
          for (let s = 0; s < 3; s++) {
            ctx.save();
            if (s >= curStars) ctx.filter = 'grayscale(1) brightness(0.75)';
            drawBrawlIcon(ctx, 'star', w * 0.5 + (s - 1) * 28 * k, 77 * k, 26 * k);
            ctx.restore();
          }
        } else if (isBrawl) {
          drawBrawlText(ctx, '爆裂词条乱斗', w * 0.5, 28 * k, {
            size: Math.round(19 * k),
            color: '#ffe84d',
          });
          const mTxt = this.rolledMutators.slice(0, 2).map(m => MUTATOR_TEXT[m].name).join('+');
          drawBrawlText(ctx, mTxt, w * 0.5, 56 * k, {
            size: Math.round(17 * k),
            color: '#ffffff',
            maxWidth: w - 36 * k,
          });
          drawBrawlText(ctx, '点击切换赛事 ›', w * 0.5, 79 * k, {
            size: Math.round(13 * k),
            color: '#ebd9ff',
          });
        } else {
          drawBrawlText(ctx, '首领高难围猎', w * 0.5, 28 * k, {
            size: Math.round(19 * k),
            color: '#ffe84d',
          });
          drawBrawlText(ctx, curBoss.name, w * 0.5, 56 * k, {
            size: Math.round(19 * k),
            color: '#ffffff',
            maxWidth: w - 36 * k,
          });
          drawBrawlText(ctx, '4人全员齐上 ›', w * 0.5, 79 * k, {
            size: Math.round(13 * k),
            color: '#ffd9d4',
          });
        }
      },
      {
        scale: 1 - evPress * 0.04,
        offsetY: evPress * 4 * k,
      },
    );
  }

  private drawTopCurrencies(
    save: SaveData,
    k: number,
    topY: number,
    rightSafe: number,
    showGallery: boolean,
  ): void {
    const L = this.L;
    let curRight = this.W - rightSafe;

    if (showGallery) {
      const gW = Math.round(104 * k);
      const gH = Math.round(50 * k);
      const gX = Math.round(curRight - gW * 0.5);
      this.qGallery.update(L, gX, topY, gW, gH, 'galBtn', (ctx, w, h) => {
        drawSkewPanel(ctx, 6 * k, 4 * k, w - 12 * k, h - 11 * k, {
          topCol: BS_BLUE_TOP,
          botCol: BS_BLUE_BOT,
          lipCol: BS_BLUE_LIP,
          lipH: 4 * k,
          borderW: 3.2 * k,
          radius: 8 * k,
        });
        drawBrawlIcon(ctx, 'book', 28 * k, h * 0.45, 36 * k);
        drawBrawlText(ctx, '图鉴', w * 0.66, h * 0.46, {
          size: Math.round(17 * k),
          color: '#ffffff',
        });
      });
      curRight -= gW + Math.round(8 * k);
    }

    const pW = Math.round(132 * k);
    const pH = Math.round(48 * k);
    const gemX = Math.round(curRight - pW * 0.5);
    this.qGems.update(L, gemX, topY, pW, pH, `gem|${save.gems}`, (ctx, w, h) => {
      drawSkewPanel(ctx, 14 * k, 5 * k, w - 20 * k, h - 12 * k, {
        topCol: BS_NAVY_TOP,
        botCol: BS_NAVY_BOT,
        lipCol: BS_NAVY_LIP,
        lipH: 4 * k,
        borderW: 3.2 * k,
        radius: 8 * k,
      });
      drawBrawlIcon(ctx, 'gem', 24 * k, h * 0.46, 38 * k);
      drawBrawlText(ctx, '宝石', w * 0.63, 15 * k, { size: Math.round(11.5 * k), color: '#9ee8ff' });
      drawBrawlText(ctx, `${save.gems}`, w * 0.63, 31 * k, { size: Math.round(18 * k), color: '#ffffff' });
    });
    curRight -= pW + Math.round(6 * k);

    const coinX = Math.round(curRight - pW * 0.5);
    this.qCoins.update(L, coinX, topY, pW, pH, `coin|${save.coins}`, (ctx, w, h) => {
      drawSkewPanel(ctx, 14 * k, 5 * k, w - 20 * k, h - 12 * k, {
        topCol: BS_NAVY_TOP,
        botCol: BS_NAVY_BOT,
        lipCol: BS_NAVY_LIP,
        lipH: 4 * k,
        borderW: 3.2 * k,
        radius: 8 * k,
      });
      drawBrawlIcon(ctx, 'coin', 24 * k, h * 0.46, 38 * k);
      drawBrawlText(ctx, '金币', w * 0.63, 15 * k, { size: Math.round(11.5 * k), color: '#ffe588' });
      drawBrawlText(ctx, save.coins.toLocaleString(), w * 0.63, 31 * k, {
        size: Math.round(18 * k),
        color: '#ffffff',
      });
    });
  }

  private drawSubHeader(
    title: string,
    icon: BrawlIconId,
    save: SaveData,
    dt: number,
    k: number,
    topY: number,
    rightSafe: number,
  ): void {
    const L = this.L;
    const bPress = this.backSp.step(0, dt);
    const bW = Math.round(148 * k);
    const bH = Math.round(52 * k);
    this.qTopBack.update(
      L,
      Math.round(18 * k + bW * 0.5),
      topY,
      bW,
      bH,
      'topBack',
      (ctx, w, h) => {
        drawSkewPanel(ctx, 6 * k, 4 * k, w - 12 * k, h - 12 * k, {
          topCol: BS_YELLOW_TOP,
          botCol: BS_YELLOW_BOT,
          lipCol: BS_YELLOW_LIP,
          lipH: 5 * k,
          borderW: 3.4 * k,
          radius: 8 * k,
        });
        drawBrawlText(ctx, '‹ 返回大厅', w * 0.5, h * 0.44, {
          size: Math.round(19 * k),
          color: '#ffffff',
        });
      },
      { scale: 1 - bPress * 0.05, offsetY: bPress * 3 * k },
    );

    const tW = Math.round(370 * k);
    const tH = Math.round(58 * k);
    this.qPageTitle.update(L, Math.round(this.W * 0.46), topY, tW, tH, `title|${title}`, (ctx, w, h) => {
      drawSkewPanel(ctx, 10 * k, 6 * k, w - 20 * k, h - 14 * k, {
        topCol: BS_PURPLE_TOP,
        botCol: BS_PURPLE_BOT,
        lipCol: BS_PURPLE_LIP,
        lipH: 5 * k,
        borderW: 3.4 * k,
        radius: 9 * k,
      });
      drawBrawlIcon(ctx, icon, 38 * k, h * 0.46, 44 * k);
      drawBrawlText(ctx, title, w * 0.55, h * 0.47, {
        size: Math.round(24 * k),
        color: '#ffffff',
      });
    });

    this.drawTopCurrencies(save, k, topY, rightSafe, false);
  }

  // ---------------------------------------------------------------- B1 英雄小队养成与觉醒页
  private drawBrawlersB1(
    save: SaveData,
    dt: number,
    k: number,
    topY: number,
    rightSafe: number,
  ): void {
    const L = this.L;
    this.drawTopCurrencies(save, k, topY, rightSafe, false);

    const hid = this.inspectHeroId;
    const sp = HERO_SPECS[hid];
    const prog = save.heroes[hid];
    const stats = computeHeroStats(hid, prog.level);
    const evo = heroEvoStars(prog.level);
    const needCards = heroCardsNeed(prog.level);
    const needCoins = heroCoinsNeed(prog.level);
    const canAct = canUpgradeHero(save, hid);

    // 左 38%：检视英雄头顶星徽觉醒横幅 + 脚下旋转名牌 + 左下红色【< 返回】
    const leftCX = Math.round(this.W * 0.22);
    this.qBrLeftTop.update(
      L,
      leftCX,
      Math.round(this.H * 0.16),
      Math.round(286 * k),
      Math.round(92 * k),
      `brLT|${hid}|${evo}`,
      (ctx, w, h) => {
        drawSkewPanel(ctx, 18 * k, 6 * k, w - 36 * k, 40 * k, {
          topCol: BS_YELLOW_TOP,
          botCol: BS_YELLOW_BOT,
          lipCol: BS_YELLOW_LIP,
          lipH: 4 * k,
          borderW: 3.2 * k,
          radius: 8 * k,
        });
        drawBrawlIcon(ctx, 'wing_star', 42 * k, 26 * k, 38 * k);
        const evoLabel = evo >= 3 ? '★★★ 究极觉醒' : evo === 2 ? '★★ 超级觉醒' : '★ 初阶战力';
        drawBrawlText(ctx, evoLabel, w * 0.56, 26 * k, {
          size: Math.round(20 * k),
          color: '#fffef0',
        });

        const pal = RARITY_PALETTE[sp.rarity] ?? RARITY_PALETTE.starter;
        drawSkewPanel(ctx, 36 * k, 52 * k, w - 72 * k, 28 * k, {
          topCol: pal.top,
          botCol: pal.bot,
          lipCol: pal.lip,
          lipH: 3 * k,
          borderW: 2.8 * k,
          radius: 6 * k,
        });
        drawBrawlText(ctx, `${sp.rarityLabel} · ${sp.role}`, w * 0.5, 66 * k, {
          size: Math.round(14.5 * k),
          color: '#ffffff',
        });
      },
    );

    this.qBrLeftBot.update(
      L,
      leftCX,
      Math.round(this.H * 0.80),
      Math.round(220 * k),
      Math.round(64 * k),
      `brLB|${hid}`,
      (ctx, w, h) => {
        drawBrawlText(ctx, sp.name, w * 0.5, 22 * k, {
          size: Math.round(26 * k),
          color: '#ffffff',
        });
        drawBrawlText(ctx, '‹ 拖拽 360° 旋转检视 ›', w * 0.5, 48 * k, {
          size: Math.round(13.5 * k),
          color: '#9ee8ff',
        });
      },
    );

    const bPress = this.backSp.step(0, dt);
    const backW = Math.round(136 * k);
    const backH = Math.round(62 * k);
    this.qBrBack.update(
      L,
      Math.round(16 * k + backW * 0.5),
      Math.round(this.H - 14 * k - backH * 0.5),
      backW,
      backH,
      'brBack',
      (ctx, w, h) => {
        drawSkewPanel(ctx, 6 * k, 5 * k, w - 12 * k, h - 14 * k, {
          topCol: BS_RED_TOP,
          botCol: BS_RED_BOT,
          lipCol: BS_RED_LIP,
          lipH: 6 * k,
          borderW: 3.6 * k,
          radius: 9 * k,
        });
        drawBrawlText(ctx, '‹ 返回', w * 0.5, h * 0.45, {
          size: Math.round(22 * k),
          color: '#ffffff',
        });
      },
      { scale: 1 - bPress * 0.05, offsetY: bPress * 3 * k },
    );

    // 右 60%：顶部标题 + 属性星徽档案板 + 2×3 稀有度角色卡池 + 底部双按钮
    const rightCX = Math.round(this.W * 0.69);
    const panelW = Math.round(706 * k);

    this.qPageTitle.update(
      L,
      Math.round(rightCX - 166 * k),
      topY,
      Math.round(376 * k),
      Math.round(52 * k),
      'brHead',
      (ctx, w, h) => {
        drawSkewPanel(ctx, 8 * k, 5 * k, w - 16 * k, h - 12 * k, {
          topCol: BS_BLUE_TOP,
          botCol: BS_BLUE_BOT,
          lipCol: BS_BLUE_LIP,
          lipH: 4 * k,
          borderW: 3.4 * k,
          radius: 8 * k,
        });
        drawBrawlIcon(ctx, 'wing_star', 34 * k, h * 0.46, 40 * k);
        drawBrawlText(ctx, '英雄小队与星徽觉醒', w * 0.55, h * 0.46, {
          size: Math.round(23 * k),
          color: '#ffe94a',
          botColor: '#ffffff',
        });
      },
    );

    // 属性与星徽被动大面板
    const dosH = Math.round(166 * k);
    const dosY = Math.round(this.H * 0.235);
    this.qBrDossier.update(
      L,
      rightCX,
      dosY,
      panelW,
      dosH,
      `dos|${hid}|${prog.unlocked}|${prog.level}|${prog.cards}`,
      (ctx, w, h) => {
        drawSkewPanel(ctx, 10 * k, 6 * k, w - 20 * k, h - 16 * k, {
          topCol: BS_NAVY_TOP,
          botCol: BS_NAVY_BOT,
          lipCol: BS_NAVY_LIP,
          lipH: 6 * k,
          borderW: 3.8 * k,
          radius: 10 * k,
          skew: -0.06,
        });

        drawBrawlText(
          ctx,
          prog.unlocked ? `${sp.name} · Lv.${prog.level}/10` : `${sp.name} · 尚未招募`,
          28 * k,
          30 * k,
          { size: Math.round(24 * k), align: 'left', color: '#ffffff' },
        );

        // 绿生命胶囊 + 橙伤害胶囊
        drawSkewPanel(ctx, 26 * k, 50 * k, 152 * k, 36 * k, {
          topCol: BS_GREEN_TOP,
          botCol: BS_GREEN_BOT,
          lipCol: BS_GREEN_LIP,
          lipH: 3 * k,
          borderW: 2.8 * k,
          radius: 7 * k,
        });
        drawBrawlText(ctx, `♥ 生命 ${stats.maxHp}`, 102 * k, 68 * k, {
          size: Math.round(17 * k),
          color: '#ffffff',
        });

        drawSkewPanel(ctx, 190 * k, 50 * k, 168 * k, 36 * k, {
          topCol: BS_ORANGE_TOP,
          botCol: BS_ORANGE_BOT,
          lipCol: BS_ORANGE_LIP,
          lipH: 3 * k,
          borderW: 2.8 * k,
          radius: 7 * k,
        });
        drawBrawlText(ctx, `✹ 伤害 +${Math.round((stats.dmgMul - 1) * 100)}%`, 274 * k, 68 * k, {
          size: Math.round(17 * k),
          color: '#ffffff',
        });

        // 右侧星徽被动栏
        ctx.save();
        ctx.strokeStyle = 'rgba(255,255,255,0.14)';
        ctx.lineWidth = 2 * k;
        ctx.beginPath();
        ctx.moveTo(382 * k, 18 * k);
        ctx.lineTo(374 * k, 92 * k);
        ctx.stroke();
        ctx.restore();

        drawBrawlIcon(ctx, 'wing_star', 420 * k, 52 * k, 58 * k);
        drawBrawlText(ctx, `【${sp.perkName}】`, 456 * k, 38 * k, {
          size: Math.round(19 * k),
          align: 'left',
          color: '#ffe44a',
        });
        drawBrawlText(ctx, sp.perkDesc, 456 * k, 68 * k, {
          size: Math.round(14.5 * k),
          align: 'left',
          color: '#dceaff',
          maxWidth: w - 476 * k,
        });

        // 底部能量卡进度条
        drawSkewPanel(ctx, 26 * k, 102 * k, w - 52 * k, 38 * k, {
          topCol: '#38206b',
          botCol: '#221147',
          lipCol: '#120829',
          lipH: 3 * k,
          borderW: 2.8 * k,
          radius: 7 * k,
          skew: -0.05,
        });
        drawBrawlIcon(ctx, 'energy_cards', 52 * k, 121 * k, 38 * k);
        drawBrawlText(ctx, '能量卡', 108 * k, 121 * k, { size: Math.round(16 * k), color: '#f0d9ff' });

        const barRatio = prog.level >= 10 ? 1 : Math.min(1, prog.cards / Math.max(1, needCards));
        drawBrawlProgressBar(ctx, 156 * k, 110 * k, w - 196 * k, 22 * k, barRatio, '#57f55e', '#1ebc31', -0.08);
        const cardNote =
          !prog.unlocked
            ? `可使用 ${sp.unlockCoins} 金币直接招募，或开补给箱解锁`
            : prog.level >= 10
              ? 'MAX 满级究极觉醒！'
              : `${prog.cards} / ${needCards}${prog.cards >= needCards ? ' (可晋升!)' : ''}`;
        drawBrawlText(ctx, cardNote, 156 * k + (w - 196 * k) * 0.5, 121 * k, {
          size: Math.round(14.5 * k),
          color: '#ffffff',
        });
      },
    );

    // 2×3 稀有度体素英雄肖像卡片阵列
    const cardW = Math.round(224 * k);
    const cardH = Math.round(154 * k);
    const colGap = Math.round(234 * k);
    const rowGap = Math.round(160 * k);
    const row0Y = Math.round(this.H * 0.505);

    for (let i = 0; i < HERO_IDS.length; i++) {
      const id = HERO_IDS[i];
      const hSpec = HERO_SPECS[id];
      const hProg = save.heroes[id];
      const col = i % 3;
      const row = Math.floor(i / 3);
      const cx = rightCX + (col - 1) * colGap;
      const cy = row0Y + row * rowGap;
      const selected = id === hid;
      const isCap = id === save.captainId;
      const upReady = canUpgradeHero(save, id);
      const pal = RARITY_PALETTE[hSpec.rarity] ?? RARITY_PALETTE.starter;

      this.qBrCards[i].update(
        L,
        cx,
        cy,
        cardW,
        cardH,
        `hc|${id}|${hProg.unlocked}|${hProg.level}|${hProg.cards}|${selected}|${isCap}|${upReady}`,
        (ctx, w, h) => {
          drawHeroAvatarCard(ctx, id, 10 * k, 8 * k, w - 20 * k, h - 20 * k, {
            topCol: pal.top,
            botCol: pal.bot,
            lipCol: pal.lip,
            lipH: 5 * k,
            selected,
            locked: !hProg.unlocked,
            borderW: 3.6 * k,
            radius: 9 * k,
            skew: -0.06,
          });

          // 底部深色姓名等级横幅
          ctx.save();
          traceSkewRoundedRect(ctx, 12 * k, h - 44 * k, w - 24 * k, 32 * k, 6 * k, -0.06);
          ctx.fillStyle = 'rgba(10, 15, 30, 0.86)';
          ctx.fill();
          ctx.restore();

          drawBrawlText(ctx, hSpec.name, 22 * k, h - 28 * k, {
            size: Math.round(16.5 * k),
            align: 'left',
            color: '#ffffff',
          });
          drawBrawlText(
            ctx,
            hProg.unlocked ? `Lv.${hProg.level}` : `${hSpec.unlockCoins}币`,
            w - 22 * k,
            h - 28 * k,
            {
              size: Math.round(15.5 * k),
              align: 'right',
              color: hProg.unlocked ? '#ffe84a' : '#ffd0a6',
            },
          );

          // 左上【队长】黄签
          if (isCap) {
            drawSkewBadge(
              ctx,
              '★ 队长',
              54 * k,
              18 * k,
              76 * k,
              24 * k,
              BS_YELLOW_TOP,
              BS_YELLOW_BOT,
              BS_YELLOW_LIP,
              Math.round(13.5 * k),
            );
          }
          // 右上选中绿勾或可升级绿标
          if (selected) {
            drawSkewBadge(
              ctx,
              '✓',
              w - 26 * k,
              18 * k,
              34 * k,
              26 * k,
              BS_GREEN_TOP,
              BS_GREEN_BOT,
              BS_GREEN_LIP,
              Math.round(17 * k),
            );
          } else if (upReady) {
            drawSkewBadge(
              ctx,
              '↑',
              w - 26 * k,
              18 * k,
              32 * k,
              24 * k,
              BS_GREEN_TOP,
              BS_GREEN_BOT,
              BS_GREEN_LIP,
              Math.round(15 * k),
            );
          }
        },
      );
    }

    // 右下【设为首发队长】 + 【升级 XXX金币】
    const btnY = Math.round(this.H - 12 * k - 34 * k);
    const eqW = Math.round(284 * k);
    const eqH = Math.round(66 * k);
    const eqPress = this.equipSp.step(0, dt);
    const isAlreadyCap = save.captainId === hid;

    this.qBrEquip.update(
      L,
      Math.round(rightCX - 178 * k),
      btnY,
      eqW,
      eqH,
      `eq|${hid}|${isAlreadyCap}|${prog.unlocked}`,
      (ctx, w, h) => {
        const active = prog.unlocked && !isAlreadyCap;
        drawSkewPanel(ctx, 8 * k, 5 * k, w - 16 * k, h - 14 * k, {
          topCol: active ? BS_SKY_TOP : '#49587a',
          botCol: active ? BS_SKY_BOT : '#2e3954',
          lipCol: active ? BS_SKY_LIP : '#192033',
          lipH: 6 * k,
          borderW: 3.6 * k,
          radius: 9 * k,
        });
        drawBrawlIcon(ctx, 'crown', 42 * k, h * 0.45, 36 * k);
        drawBrawlText(
          ctx,
          isAlreadyCap ? '当前首发队长' : prog.unlocked ? '设为首发队长' : '招募后可上阵',
          w * 0.57,
          h * 0.46,
          { size: Math.round(20 * k), color: '#ffffff' },
        );
      },
      { scale: 1 - eqPress * 0.05, offsetY: eqPress * 3 * k },
    );

    const upW = Math.round(316 * k);
    const upH = Math.round(66 * k);
    const upPress = this.upgSp.step(0, dt);
    this.qBrUpgrade.update(
      L,
      Math.round(rightCX + 162 * k),
      btnY,
      upW,
      upH,
      `up|${hid}|${prog.unlocked}|${prog.level}|${canAct}|${needCoins}`,
      (ctx, w, h) => {
        drawSkewPanel(ctx, 8 * k, 5 * k, w - 16 * k, h - 14 * k, {
          topCol: canAct ? BS_GREEN_TOP : '#4c5b78',
          botCol: canAct ? BS_GREEN_BOT : '#313c54',
          lipCol: canAct ? BS_GREEN_LIP : '#1b2233',
          lipH: 6 * k,
          borderW: 3.6 * k,
          radius: 9 * k,
        });
        drawBrawlIcon(ctx, 'coin', 46 * k, h * 0.45, 38 * k);
        const upTxt = !prog.unlocked
          ? `招募 ${sp.unlockCoins}金币`
          : prog.level >= 10
            ? '已达满级 MAX'
            : `↑ 升级 ${needCoins}金币`;
        drawBrawlText(ctx, upTxt, w * 0.57, h * 0.46, {
          size: Math.round(21 * k),
          color: '#ffffff',
        });
      },
      { scale: 1 - upPress * 0.05, offsetY: upPress * 3 * k },
    );
  }

  // ---------------------------------------------------------------- B2 三大赛事与章节选关页
  private drawEventsB2(
    save: SaveData,
    dt: number,
    k: number,
    topY: number,
    rightSafe: number,
  ): void {
    const L = this.L;
    this.drawSubHeader('选择对战赛事', 'swords', save, dt, k, topY, rightSafe);

    const cardW = Math.round(392 * k);
    const cardH = Math.round(486 * k);
    const cardY = Math.round(this.H * 0.475);
    const gapX = Math.round(402 * k);
    const modes: LobbyEventMode[] = ['campaign', 'brawl', 'boss'];

    const st = getStageSpec(save.selectedStage);
    const stLocked = st.id > save.unlockedStage;
    const stStars = save.stageStars[st.id] ?? 0;
    const bst = getStageSpec(save.selectedBossStage);

    for (let i = 0; i < 3; i++) {
      const m = modes[i];
      const active = save.eventMode === m;
      const cx = Math.round(this.W * 0.5 + (i - 1) * gapX);
      const spVal = this.evColSp[i].step(0, dt);

      const stateKey =
        i === 0
          ? `ev0|${active}|${st.id}|${stLocked}|${stStars}`
          : i === 1
            ? `ev1|${active}|${this.rolledMutators.join(',')}`
            : `ev2|${active}|${bst.id}`;

      this.qEvCols[i].update(
        L,
        cx,
        cardY,
        cardW,
        cardH,
        stateKey,
        (ctx, w, h) => {
          const padX = 14 * k;
          const padY = 10 * k;
          const cw = w - padX * 2;
          const ch = h - padY * 2 - 8 * k;
          const skew = -0.05;

          const hTop = i === 0 ? '#1de6b5' : i === 1 ? '#b247ff' : '#ff5538';
          const hBot = i === 0 ? '#0d9bd6' : i === 1 ? '#6e19d9' : '#c91c22';
          const hLip = i === 0 ? '#084e78' : i === 1 ? '#3b0a82' : '#730c12';

          drawSkewPanel(ctx, padX, padY, cw, ch, {
            skew,
            radius: 12 * k,
            topCol: hTop,
            botCol: hBot,
            lipCol: hLip,
            lipH: 8 * k,
            borderW: 4.2 * k,
            glowCol: active ? '#ffe938' : undefined,
            glowW: active ? 7 * k : 0,
          });

          // 内部插画裁剪窗口
          const artY = padY + 50 * k;
          const artH = ch - 138 * k;
          ctx.save();
          traceSkewRoundedRect(ctx, padX + 5 * k, artY, cw - 10 * k, artH, 8 * k, skew);
          ctx.clip();
          drawBrawlBanner(ctx, m, padX - 18 * k, artY, cw + 36 * k, artH);
          const botShade = ctx.createLinearGradient(0, artY + artH * 0.42, 0, artY + artH);
          botShade.addColorStop(0, 'rgba(8, 12, 26, 0)');
          botShade.addColorStop(1, 'rgba(8, 12, 26, 0.88)');
          ctx.fillStyle = botShade;
          ctx.fillRect(padX - 20 * k, artY, cw + 40 * k, artH);
          ctx.restore();

          // 顶部横幅标题
          const headTitle =
            i === 0 ? '主线征程 · 固定规则闯关' : i === 1 ? '爆裂词条乱斗 · 随机事件' : '首领围猎 · 限时高难悬赏';
          const headIcon: BrawlIconId = i === 0 ? 'crown' : i === 1 ? 'energy_cards' : 'crest_goose';
          drawBrawlIcon(ctx, headIcon, padX + 32 * k, padY + 26 * k, 34 * k);
          drawBrawlText(ctx, headTitle, w * 0.54, padY + 26 * k, {
            size: Math.round(18.5 * k),
            color: '#ffffff',
            maxWidth: cw - 68 * k,
          });

          // 插画底部核心信息与底栏操作控件
          const footY = artY + artH + 8 * k;
          if (i === 0) {
            drawSkewPanel(ctx, padX + 26 * k, artY + artH - 64 * k, cw - 52 * k, 52 * k, {
              skew: -0.05,
              topCol: stLocked ? '#4e5b75' : '#233666',
              botCol: stLocked ? '#2c3547' : '#121c3b',
              lipCol: '#090e1f',
              lipH: 3 * k,
              borderW: 2.8 * k,
              radius: 7 * k,
            });
            drawBrawlText(
              ctx,
              `${stLocked ? '🔒 ' : ''}第${st.id}关 · ${st.name}`,
              w * 0.5,
              artY + artH - 45 * k,
              { size: Math.round(18 * k), color: stLocked ? '#cbd5e8' : '#ffe94a' },
            );
            drawBrawlText(ctx, stLocked ? `先通关第 ${st.id - 1} 关解锁` : st.sub, w * 0.5, artY + artH - 23 * k, {
              size: Math.round(12.5 * k),
              color: '#e3efff',
              maxWidth: cw - 68 * k,
            });

            drawBrawlText(ctx, `三星通关奖: +${st.rewardCoins}金币  +75奖杯`, w * 0.5, footY + 14 * k, {
              size: Math.round(14.5 * k),
              color: '#fff6b8',
            });
            drawSkewPanel(ctx, padX + 18 * k, footY + 30 * k, cw - 36 * k, 42 * k, {
              skew: -0.05,
              topCol: BS_YELLOW_TOP,
              botCol: BS_YELLOW_BOT,
              lipCol: BS_YELLOW_LIP,
              lipH: 4 * k,
              borderW: 3.0 * k,
              radius: 8 * k,
            });
            drawBrawlText(ctx, '‹ 上一关     |     下一关 ›', w * 0.5, footY + 51 * k, {
              size: Math.round(17 * k),
              color: '#ffffff',
            });
          } else if (i === 1) {
            // 三枚词条徽章
            for (let mIdx = 0; mIdx < 3; mIdx++) {
              const mid = this.rolledMutators[mIdx] ?? 'twin';
              const mw = (cw - 32 * k) / 3;
              const mx = padX + 12 * k + mIdx * (mw + 4 * k);
              drawSkewPanel(ctx, mx, artY + artH - 54 * k, mw, 42 * k, {
                skew: -0.04,
                topCol: '#3d1975',
                botCol: '#1f0b45',
                lipCol: '#0f0524',
                lipH: 3 * k,
                borderW: 2.5 * k,
                radius: 6 * k,
              });
              drawBrawlText(ctx, `[${MUTATOR_TEXT[mid].name}]`, mx + mw * 0.5, artY + artH - 33 * k, {
                size: Math.round(14 * k),
                color: '#ffe84d',
                maxWidth: mw - 8 * k,
              });
            }
            drawBrawlText(ctx, '胜利奖励: +30奖杯  +100战令章', w * 0.5, footY + 14 * k, {
              size: Math.round(14.5 * k),
              color: '#f2dcff',
            });
            drawSkewPanel(ctx, padX + 42 * k, footY + 30 * k, cw - 84 * k, 42 * k, {
              skew: -0.05,
              topCol: BS_YELLOW_TOP,
              botCol: BS_YELLOW_BOT,
              lipCol: BS_YELLOW_LIP,
              lipH: 4 * k,
              borderW: 3.0 * k,
              radius: 8 * k,
            });
            drawBrawlIcon(ctx, 'dice', w * 0.34, footY + 51 * k, 32 * k);
            drawBrawlText(ctx, '摇词条', w * 0.56, footY + 51 * k, {
              size: Math.round(19 * k),
              color: '#ffffff',
            });
          } else {
            drawSkewPanel(ctx, padX + 42 * k, artY + artH - 58 * k, cw - 84 * k, 46 * k, {
              skew: -0.05,
              topCol: '#7a1515',
              botCol: '#3d0808',
              lipCol: '#1f0303',
              lipH: 3 * k,
              borderW: 2.8 * k,
              radius: 7 * k,
            });
            drawBrawlText(ctx, bst.name, w * 0.5, artY + artH - 35 * k, {
              size: Math.round(20 * k),
              color: '#ffe84a',
            });
            drawBrawlText(ctx, `4人小队全员齐上 · 赢 +${bst.rewardCoins + 60}币`, w * 0.5, footY + 14 * k, {
              size: Math.round(14.5 * k),
              color: '#ffe2d9',
            });
            drawSkewPanel(ctx, padX + 26 * k, footY + 30 * k, cw - 52 * k, 42 * k, {
              skew: -0.05,
              topCol: BS_ORANGE_TOP,
              botCol: BS_ORANGE_BOT,
              lipCol: BS_ORANGE_LIP,
              lipH: 4 * k,
              borderW: 3.0 * k,
              radius: 8 * k,
            });
            drawBrawlText(ctx, `‹ 切换首领 (${BIOME_NAME[bst.biome]}) ›`, w * 0.5, footY + 51 * k, {
              size: Math.round(16 * k),
              color: '#ffffff',
            });
          }
        },
        {
          scale: (active ? 1.02 : 0.985) * (1 - spVal * 0.03),
          offsetY: spVal * 3 * k,
        },
      );
    }

    // 右下巨型黄金【锁定赛事并开战！】
    const goW = Math.round(372 * k);
    const goH = Math.round(78 * k);
    const goPress = this.evGoSp.step(0, dt);
    this.qEvStart.update(
      L,
      Math.round(this.W - 22 * k - goW * 0.5),
      Math.round(this.H - 8 * k - goH * 0.5),
      goW,
      goH,
      'evGoBtn',
      (ctx, w, h) => {
        drawSkewPanel(ctx, 10 * k, 5 * k, w - 20 * k, h - 16 * k, {
          topCol: BS_YELLOW_TOP,
          botCol: BS_YELLOW_BOT,
          lipCol: BS_YELLOW_LIP,
          lipH: 8 * k,
          borderW: 4.0 * k,
          radius: 10 * k,
        });
        drawBrawlIcon(ctx, 'swords', 54 * k, h * 0.45, 44 * k);
        drawBrawlText(ctx, '锁定赛事并开战!', w * 0.56, h * 0.46, {
          size: Math.round(27 * k),
          color: '#ffffff',
          strokeW: Math.max(4, 6.5 * k),
        });
      },
      { scale: 1 - goPress * 0.05, offsetY: goPress * 4 * k },
    );
  }

  // ---------------------------------------------------------------- B3 乱斗战令与荣誉征程悬赏页
  private drawQuestsB3(
    save: SaveData,
    dt: number,
    k: number,
    topY: number,
    rightSafe: number,
  ): void {
    const L = this.L;
    this.drawSubHeader('乱斗战令与悬赏任务', 'pass_ticket', save, dt, k, topY, rightSafe);

    const claimJ = nextClaimableJourney(save);
    const passReady = isPassChestClaimable(save);
    const curLv = save.passTierClaimed + 1;
    const curTok = save.passTokens % PASS_TOKENS_PER_TIER;
    const pPress = this.passSp.step(0, dt);

    // 上半屏：横向 5 节点荣誉战令奖励轨道（1:1 对应 B3）
    const trackW = Math.round(1220 * k);
    const trackH = Math.round(256 * k);
    const trackY = Math.round(this.H * 0.305);

    this.qPassTrack.update(
      L,
      Math.round(this.W * 0.5),
      trackY,
      trackW,
      trackH,
      `pass|${curLv}|${save.passTokens}|${passReady}|${!!claimJ}`,
      (ctx, w, h) => {
        drawSkewPanel(ctx, 12 * k, 18 * k, w - 24 * k, h - 28 * k, {
          skew: -0.03,
          topCol: '#242e66',
          botCol: '#131940',
          lipCol: '#090d24',
          lipH: 6 * k,
          borderW: 3.8 * k,
          radius: 12 * k,
        });

        // 左上战令等级横幅
        drawSkewPanel(ctx, 26 * k, 4 * k, 490 * k, 42 * k, {
          skew: -0.08,
          topCol: BS_PURPLE_TOP,
          botCol: BS_PURPLE_BOT,
          lipCol: BS_PURPLE_LIP,
          lipH: 4 * k,
          borderW: 3.2 * k,
          radius: 8 * k,
        });
        drawBrawlIcon(ctx, 'pass_ticket', 58 * k, 25 * k, 42 * k);
        drawBrawlText(
          ctx,
          `荣誉战令轨道 Lv.${curLv} · ${passReady ? PASS_TOKENS_PER_TIER : curTok}/${PASS_TOKENS_PER_TIER} 奖章`,
          286 * k,
          25 * k,
          { size: Math.round(19 * k), color: '#ffffff' },
        );

        // 贯穿节点背后的金色能量横杠
        drawBrawlProgressBar(
          ctx,
          64 * k,
          h * 0.53,
          w - 140 * k,
          16 * k,
          passReady ? 0.45 : 0.25 + (curTok / PASS_TOKENS_PER_TIER) * 0.2,
          '#ffe63b',
          '#ff9d0a',
          0,
        );

        // 5 张战令里程碑节点卡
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

        let curX = 32 * k;
        for (let idx = 0; idx < nodes.length; idx++) {
          const nd = nodes[idx];
          const cw = nd.grand ? 268 * k : 182 * k;
          const ch = 166 * k;
          const cy = 62 * k;
          drawSkewPanel(ctx, curX, cy, cw, ch, {
            skew: -0.04,
            topCol: nd.ready ? BS_YELLOW_TOP : nd.grand ? '#a43bff' : '#5528b5',
            botCol: nd.ready ? BS_YELLOW_BOT : nd.grand ? '#5c12b5' : '#321478',
            lipCol: nd.ready ? BS_YELLOW_LIP : '#1b0847',
            lipH: 5 * k,
            borderW: 3.4 * k,
            radius: 10 * k,
            glowCol: nd.ready || nd.grand ? '#ffe838' : undefined,
            glowW: nd.ready ? 6 * k : 3 * k,
          });

          // 顶部等级六角牌
          drawSkewBadge(
            ctx,
            `${nd.lv}`,
            curX + cw * 0.5,
            cy,
            46 * k,
            26 * k,
            nd.ready || nd.grand ? BS_YELLOW_TOP : '#8a5cff',
            nd.ready || nd.grand ? BS_YELLOW_BOT : '#572ec4',
            '#2a1170',
            Math.round(15 * k),
          );

          if (nd.hero) {
            drawHeroAvatarCard(ctx, nd.hero, curX + 18 * k, cy + 16 * k, cw - 36 * k, ch - 52 * k, {
              topCol: '#c65eff',
              botCol: '#6d19c9',
              lipH: 2 * k,
              borderW: 2.4 * k,
              skew: -0.03,
            });
            drawSkewBadge(
              ctx,
              '史诗',
              curX + cw - 42 * k,
              cy + 26 * k,
              54 * k,
              22 * k,
              BS_PURPLE_TOP,
              BS_PURPLE_BOT,
              BS_PURPLE_LIP,
              Math.round(12.5 * k),
            );
          } else if (nd.icon) {
            drawBrawlIcon(ctx, nd.icon, curX + cw * 0.5, cy + 68 * k, 84 * k);
          }

          drawBrawlText(ctx, nd.label, curX + cw * 0.5, cy + 124 * k, {
            size: Math.round(15.5 * k),
            color: '#ffffff',
            maxWidth: cw - 18 * k,
          });

          if (nd.claimed) {
            drawSkewBadge(
              ctx,
              '✓ 已领取',
              curX + cw * 0.5,
              cy + 149 * k,
              106 * k,
              24 * k,
              '#2f6e49',
              '#1c472e',
              '#0e2919',
              Math.round(13 * k),
            );
          } else if (nd.ready) {
            drawSkewBadge(
              ctx,
              '点击领取!',
              curX + cw * 0.5,
              cy + 149 * k,
              128 * k,
              26 * k,
              BS_GREEN_TOP,
              BS_GREEN_BOT,
              BS_GREEN_LIP,
              Math.round(14.5 * k),
            );
          }

          curX += cw + 22 * k;
        }
      },
      { scale: 1 - pPress * 0.02, offsetY: pPress * 2 * k },
    );

    // 下半屏：2×2 每日与赛季悬赏任务卡
    const qW = Math.round(594 * k);
    const qH = Math.round(132 * k);
    const qRow0Y = Math.round(this.H * 0.65);
    const qRowGap = Math.round(140 * k);
    const qColGap = Math.round(608 * k);

    for (let i = 0; i < QUEST_DEFS.length; i++) {
      const def = QUEST_DEFS[i];
      const tier = save.questTier[def.id] ?? 0;
      const goal = questTarget(def, tier);
      const cur = Math.min(goal, save.questProg[def.id] ?? 0);
      const ready = cur >= goal;
      const col = i % 2;
      const row = Math.floor(i / 2);
      const qx = Math.round(this.W * 0.5 + (col === 0 ? -0.5 : 0.5) * qColGap);
      const qy = qRow0Y + row * qRowGap;
      const qPress = this.questSp[i].step(0, dt);

      this.qQuests[i].update(
        L,
        qx,
        qy,
        qW,
        qH,
        `q${i}|${cur}|${goal}|${ready}`,
        (ctx, w, h) => {
          drawSkewPanel(ctx, 10 * k, 6 * k, w - 20 * k, h - 16 * k, {
            skew: -0.05,
            topCol: ready ? '#1e94ff' : '#5e2ed6',
            botCol: ready ? '#0e5bc4' : '#381594',
            lipCol: ready ? '#073275' : '#1d0954',
            lipH: 6 * k,
            borderW: 3.6 * k,
            radius: 10 * k,
            glowCol: ready ? '#ffe838' : undefined,
          });

          drawBrawlIcon(ctx, QUEST_ICONS[i % QUEST_ICONS.length], 68 * k, h * 0.48, 86 * k);
          drawBrawlText(ctx, def.title, 128 * k, 42 * k, {
            size: Math.round(20 * k),
            align: 'left',
            color: '#ffffff',
            maxWidth: w - 290 * k,
          });

          drawBrawlProgressBar(
            ctx,
            128 * k,
            72 * k,
            w - 296 * k,
            24 * k,
            cur / Math.max(1, goal),
            '#55f55d',
            '#1cc231',
            -0.06,
          );
          drawBrawlText(ctx, `${cur}/${goal}`, 128 * k + (w - 296 * k) * 0.5, 84 * k, {
            size: Math.round(15 * k),
            color: '#ffffff',
          });

          // 右侧领奖金按钮
          const bw = 136 * k;
          const bh = 74 * k;
          const bx = w - bw - 22 * k;
          const by = (h - bh - 8 * k) * 0.5;
          drawSkewPanel(ctx, bx, by, bw, bh, {
            skew: -0.06,
            topCol: BS_YELLOW_TOP,
            botCol: BS_YELLOW_BOT,
            lipCol: BS_YELLOW_LIP,
            lipH: 4 * k,
            borderW: 3.0 * k,
            radius: 8 * k,
          });
          if (ready) {
            drawBrawlText(ctx, '领取', bx + bw * 0.5, by + 25 * k, {
              size: Math.round(19 * k),
              color: '#ffffff',
            });
            drawBrawlText(ctx, `+${def.rewardTokens}章`, bx + bw * 0.5, by + 51 * k, {
              size: Math.round(16 * k),
              color: '#fff6c2',
            });
          } else {
            drawBrawlText(ctx, `+${def.rewardTokens}章`, bx + bw * 0.5, by + 25 * k, {
              size: Math.round(17 * k),
              color: '#ffffff',
            });
            drawBrawlText(ctx, `+${def.rewardCoins}币`, bx + bw * 0.5, by + 51 * k, {
              size: Math.round(16 * k),
              color: '#fff6c2',
            });
          }
        },
        { scale: 1 - qPress * 0.04, offsetY: qPress * 3 * k },
      );
    }
  }

  // ---------------------------------------------------------------- B4 三连点爆裂开箱演出页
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
    k: number,
    topY: number,
  ): void {
    const L = this.L;
    const opened = !!chestState?.opened;
    const res = chestState?.result ?? null;
    const vTier = chestState?.visualTier ?? 'common';
    const tapsLeft = Math.max(1, 3 - (chestState?.tapCount ?? 0));

    // 左上返回按钮
    const bPress = this.backSp.step(0, dt);
    this.qTopBack.update(
      L,
      Math.round(88 * k),
      topY,
      Math.round(140 * k),
      Math.round(50 * k),
      'chestBack',
      (ctx, w, h) => {
        drawSkewPanel(ctx, 6 * k, 4 * k, w - 12 * k, h - 11 * k, {
          topCol: BS_YELLOW_TOP,
          botCol: BS_YELLOW_BOT,
          lipCol: BS_YELLOW_LIP,
          lipH: 4 * k,
          borderW: 3.2 * k,
          radius: 8 * k,
        });
        drawBrawlText(ctx, '‹ 返回大厅', w * 0.5, h * 0.44, { size: Math.round(18 * k), color: '#ffffff' });
      },
      { scale: 1 - bPress * 0.05 },
    );

    // 顶部紫金大横幅（1:1 对应 B4 顶部★★★大爆绶带）
    const ribW = Math.round(760 * k);
    const ribH = Math.round(108 * k);
    const starCount = vTier === 'epic' ? 3 : vTier === 'rare' ? 2 : 1;

    this.qChestRibbon.update(
      L,
      Math.round(this.W * 0.5),
      Math.round(74 * k),
      ribW,
      ribH,
      `chRib|${opened}|${vTier}|${tapsLeft}|${res?.tierLabel ?? ''}`,
      (ctx, w, h) => {
        const topC = vTier === 'epic' ? '#b03bff' : vTier === 'rare' ? '#8c33ff' : '#268dff';
        const botC = vTier === 'epic' ? '#6712cc' : vTier === 'rare' ? '#4f12ad' : '#124fb5';
        drawSkewPanel(ctx, 24 * k, 8 * k, w - 48 * k, h - 22 * k, {
          skew: -0.1,
          topCol: topC,
          botCol: botC,
          lipCol: '#290766',
          lipH: 7 * k,
          borderW: 4.0 * k,
          radius: 11 * k,
          glowCol: vTier === 'epic' ? '#ffe938' : undefined,
        });

        for (let s = 0; s < starCount; s++) {
          drawBrawlIcon(ctx, 'star', 86 * k + s * 44 * k, 44 * k, 46 * k);
        }
        const mainTxt = opened && res ? `${res.tierLabel}大爆!` : vTier === 'epic' ? '史诗金箱就绪!' : vTier === 'rare' ? '稀有紫箱蓄能!' : '爆裂补给箱!';
        drawBrawlText(ctx, mainTxt, w * 0.58, 39 * k, {
          size: Math.round(36 * k),
          color: '#ffe94a',
          botColor: '#ffffff',
          strokeW: Math.max(4, 8 * k),
        });
        const subTxt = opened
          ? '(3连点满阶跃迁完成)'
          : `猛点中央宝箱跃迁品阶! (剩余敲击 ${tapsLeft} 次)`;
        drawBrawlText(ctx, subTxt, w * 0.54, 73 * k, {
          size: Math.round(17 * k),
          color: '#ffffff',
        });
      },
    );

    if (opened && res) {
      const pop = Math.max(0.1, this.chestPopSp.step(1, dt));
      const hSpec = HERO_SPECS[res.heroId];

      // 左侧英雄解锁/突破金卡（对应 B4 左侧金卡）
      const hcW = Math.round(326 * k);
      const hcH = Math.round(350 * k);
      this.qChestHeroCard.update(
        L,
        Math.round(this.W * 0.19),
        Math.round(this.H * 0.49),
        hcW,
        hcH,
        `chHero|${res.heroId}|${res.unlockedNew}`,
        (ctx, w, h) => {
          drawHeroAvatarCard(ctx, res.heroId, 18 * k, 32 * k, w - 36 * k, h - 52 * k, {
            topCol: BS_YELLOW_TOP,
            botCol: BS_YELLOW_BOT,
            lipCol: BS_YELLOW_LIP,
            lipH: 8 * k,
            selected: true,
            borderW: 4.2 * k,
            radius: 12 * k,
            skew: -0.07,
          });
          drawBrawlIcon(ctx, 'crown', 58 * k, 32 * k, 52 * k, -0.18);
          drawBrawlText(ctx, res.unlockedNew ? '解锁全新英雄!' : '英雄战力突破!', w * 0.54, 58 * k, {
            size: Math.round(23 * k),
            color: '#ffffff',
          });
          drawSkewPanel(ctx, 32 * k, h - 78 * k, w - 64 * k, 46 * k, {
            skew: -0.07,
            topCol: BS_YELLOW_TOP,
            botCol: BS_YELLOW_BOT,
            lipCol: BS_YELLOW_LIP,
            lipH: 4 * k,
            borderW: 3.2 * k,
            radius: 8 * k,
          });
          drawBrawlText(ctx, `【${hSpec.name}】`, w * 0.5, h - 55 * k, {
            size: Math.round(23 * k),
            color: '#ffffff',
          });
        },
        { scale: pop },
      );

      // 右侧三联战利品飞卡（能量卡 + 金币 + 宝石，对应 B4 右侧）
      const lsW = Math.round(344 * k);
      const lsH = Math.round(330 * k);
      this.qChestLootStack.update(
        L,
        Math.round(this.W * 0.81),
        Math.round(this.H * 0.49),
        lsW,
        lsH,
        `chLoot|${res.cardsAdded}|${res.coinsAdded}|${res.gemsAdded}`,
        (ctx, w) => {
          // 能量卡大胶囊
          drawSkewPanel(ctx, 14 * k, 12 * k, w - 28 * k, 124 * k, {
            skew: -0.08,
            topCol: BS_SKY_TOP,
            botCol: BS_SKY_BOT,
            lipCol: BS_SKY_LIP,
            lipH: 6 * k,
            borderW: 3.8 * k,
            radius: 11 * k,
          });
          drawBrawlIcon(ctx, 'energy_cards', 80 * k, 74 * k, 96 * k);
          drawBrawlText(ctx, '英雄能量卡', w * 0.64, 48 * k, {
            size: Math.round(20 * k),
            color: '#ffffff',
          });
          drawBrawlText(ctx, `+${res.cardsAdded}`, w * 0.64, 92 * k, {
            size: Math.round(40 * k),
            color: '#ffe94a',
          });

          // 金币条
          drawSkewPanel(ctx, 20 * k, 154 * k, w - 40 * k, 68 * k, {
            skew: -0.08,
            topCol: BS_YELLOW_TOP,
            botCol: BS_YELLOW_BOT,
            lipCol: BS_YELLOW_LIP,
            lipH: 5 * k,
            borderW: 3.4 * k,
            radius: 9 * k,
          });
          drawBrawlIcon(ctx, 'coin', 68 * k, 188 * k, 58 * k);
          drawBrawlText(ctx, `金币 +${res.coinsAdded}`, w * 0.61, 188 * k, {
            size: Math.round(25 * k),
            color: '#ffffff',
          });

          // 宝石条
          drawSkewPanel(ctx, 20 * k, 238 * k, w - 40 * k, 68 * k, {
            skew: -0.08,
            topCol: '#2ee6d6',
            botCol: '#0fa3b8',
            lipCol: '#075c6e',
            lipH: 5 * k,
            borderW: 3.4 * k,
            radius: 9 * k,
          });
          drawBrawlIcon(ctx, 'gem', 68 * k, 272 * k, 58 * k);
          drawBrawlText(ctx, `宝石 +${res.gemsAdded}`, w * 0.61, 272 * k, {
            size: Math.round(25 * k),
            color: '#ffffff',
          });
        },
        { scale: pop },
      );

      // 底部双按钮：【收下奖励！】 + 【再开一箱】
      const btnW = Math.round(320 * k);
      const btnH = Math.round(78 * k);
      const btnY = Math.round(this.H - 14 * k - btnH * 0.5);
      const clPress = this.chestClaimSp.step(0, dt);
      const agPress = this.chestAgainSp.step(0, dt);

      this.qChestClaimBtn.update(
        L,
        Math.round(this.W * 0.5 - 176 * k),
        btnY,
        btnW,
        btnH,
        'chClaim',
        (ctx, w, h) => {
          drawSkewPanel(ctx, 10 * k, 5 * k, w - 20 * k, h - 16 * k, {
            topCol: BS_GREEN_TOP,
            botCol: BS_GREEN_BOT,
            lipCol: BS_GREEN_LIP,
            lipH: 7 * k,
            borderW: 4.0 * k,
            radius: 10 * k,
          });
          drawBrawlText(ctx, '收下奖励!', w * 0.5, h * 0.45, {
            size: Math.round(28 * k),
            color: '#ffffff',
          });
        },
        { scale: 1 - clPress * 0.05, offsetY: clPress * 4 * k },
      );

      const againTxt =
        save.chests > 0
          ? `再开一箱 (免费×${save.chests})`
          : save.coins >= CHEST_COIN_COST
            ? `再开一箱 (${CHEST_COIN_COST}币)`
            : '金币不足 · 返回';
      this.qChestAgainBtn.update(
        L,
        Math.round(this.W * 0.5 + 176 * k),
        btnY,
        btnW,
        btnH,
        `chAgain|${againTxt}`,
        (ctx, w, h) => {
          drawSkewPanel(ctx, 10 * k, 5 * k, w - 20 * k, h - 16 * k, {
            topCol: BS_YELLOW_TOP,
            botCol: BS_YELLOW_BOT,
            lipCol: BS_YELLOW_LIP,
            lipH: 7 * k,
            borderW: 4.0 * k,
            radius: 10 * k,
          });
          drawBrawlText(ctx, againTxt, w * 0.5, h * 0.45, {
            size: Math.round(24 * k),
            color: '#ffffff',
            maxWidth: w - 38 * k,
          });
        },
        { scale: 1 - agPress * 0.05, offsetY: agPress * 4 * k },
      );
    }
  }

  dispose(): void {
    for (const q of this.allQuads()) q.dispose();
  }
}
