// 《嘎嘎乱炸》A1 荒野乱斗（Brawl Stars）1536×1024 像素级对位主界面与 B1-B4 商业化子系统（WormLobby）
// - 零系统 Emoji：全量采用高精体素/矢量游戏图标（stat_heart / stat_burst / upg_arrow / sound_on / m_* 词条图标 / logo_gaga）
// - 动态商业反馈：Bezier 飞币/飞钻/飞奖章粒子轨迹、顶栏滚字跳动、主按钮斜切扫光、老虎机三转轮逐列锁定与真实 15 阶战令轨道
import {
  BOSS_STAGE_IDS,
  CAMPAIGN_STAGES,
  CHEST_COIN_COST,
  CHEST_GEM_COST,
  HERO_IDS,
  HERO_SPECS,
  PASS_TIERS,
  PASS_TOKENS_PER_TIER,
  QUEST_DEFS,
  canUpgradeHero,
  computeHeroStats,
  currentUnlockedPassTier,
  getStageSpec,
  getTodayBrawlWins,
  hasAnyHeroRecruitable,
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
import { ACTOR_ROUND, cycleActorRoundMode, getActorRoundLabel } from '../look/pbr';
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
  DESIGN_H,
  DESIGN_W,
  MUTATOR_ICON_MAP,
  UiFlyOverlay,
  WEAPON_ICON_MAP,
  drawA1CommanderAvatar,
  drawBrawlBanner,
  drawBrawlFx,
  drawBrawlIcon,
  drawBrawlProgressBar,
  drawBrawlText,
  drawCircleCountBadge,
  drawEmptyBrawlStar,
  drawHeroAvatarCard,
  drawHeroPortrait,
  drawSkewBadge,
  drawSkewPanel,
  drawSweepSheen,
  drawVectorCheck,
  drawVectorChevron,
  drawWeaponIcon,
  makeUiViewport,
  traceSkewRoundedRect,
  type BrawlIconId,
  type UiViewport,
} from './brawlUiKit';
import type { OnlineLobbyView } from './onlineLobby3d';
import type { PlazaFocusMode } from './plaza3d';

export type LobbySubScreen =
  | 'hidden'
  | 'home'
  | 'brawlers'
  | 'events'
  | 'quests'
  | 'chest'
  | 'online';

export interface LobbyActions {
  onSelectStage?: (stageId: number) => void;
  onSelectEventMode?: (mode: LobbyEventMode) => void;
  onSelectBossStage?: (stageId: number) => void;
  onSelectCaptain?: (heroId: HeroId) => void;
  onPreviewHero?: (heroId: HeroId) => void;
  onUpgradeOrUnlockHero?: (heroId: HeroId) => boolean | void;
  onClaimJourney?: () => boolean | void;
  onClaimQuest?: (qid: QuestId) => boolean | void;
  onClaimPassChest?: () => boolean | void;
  onBeginChestSession?: () => boolean;
  onTapChest?: () => void;
  onHeroEmote?: () => void;
  onHeroRotate?: (dx: number) => void;
  onStartBattle?: () => void;
  onStartCampaign?: (stageId: number) => void;
  onStartBrawl?: (mutators: MutatorId[]) => void;
  onOpenGallery?: () => void;
  onOpenOnline?: () => void;
  onLeaveOnline?: () => void;
  onPullSlot?: (rolled: MutatorId[]) => void;
  onToggleAudio?: () => boolean;
  isAudioOn?: () => boolean;
  onSlotReelLock?: (reelIdx: number) => void;
  onFlyCoinTick?: (stepIdx: number) => void;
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
  private flyFx: UiFlyOverlay;

  // 子页面深海柔化暗幕与品牌 Logo
  private qSubScrim: BrawlQuad;
  private qBrandLogo: BrawlQuad;

  // 共享顶栏与导航组件
  private qJourney: BrawlQuad;
  private qAudioBtn: BrawlQuad;
  private qCoins: BrawlQuad;
  private qGems: BrawlQuad;
  private qGallery: BrawlQuad;
  private qRoundBtn: BrawlQuad;
  private qTopBack: BrawlQuad;
  private qPageTitle: BrawlQuad;

  // A1 主界面组件
  private qSides: [BrawlQuad, BrawlQuad, BrawlQuad];
  private qHeroPlate: BrawlQuad;
  private qHeroPrev: BrawlQuad;
  private qHeroNext: BrawlQuad;
  private qEventMini: BrawlQuad;
  private qPlayBig: BrawlQuad;
  private qOnlineHomeBtn: BrawlQuad;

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
  private qOnlineEvBtn: BrawlQuad;
  onlineView: OnlineLobbyView | null = null;

  // B3 战令与悬赏页组件
  private qPassTrack: BrawlQuad;
  private qQuestHead: BrawlQuad;
  private qQuests: BrawlQuad[] = [];
  private passViewOffset = 0;

  // B4 爆裂开箱演出页组件
  private qChestConfettiL: BrawlQuad;
  private qChestConfettiR: BrawlQuad;
  private qChestRibbon: BrawlQuad;
  private qChestHeroCard: BrawlQuad;
  private qChestLootStack: BrawlQuad;
  private qChestClaimBtn: BrawlQuad;
  private qChestAgainBtn: BrawlQuad;
  private chestRevealAge = 0;

  // 老虎机三转轮逐列旋转锁定状态
  private reelSpinLeft: [number, number, number] = [0, 0, 0];
  private reelPhase = 0;

  // 顶栏货币滚字与弹跳弹簧
  private dispCoins = -1;
  private dispGems = -1;
  private coinPillSp = new Spring(380, 16);
  private gemPillSp = new Spring(380, 16);
  private audioSp = new Spring(340, 18);
  private roundSp = new Spring(340, 18);
  private flyTickCount = 0;

  // 弹簧物理反馈
  private playSp = new Spring(320, 17);
  private evMiniSp = new Spring(320, 18);
  private onlineHomeSp = new Spring(320, 18);
  private onlineEvSp = new Spring(320, 18);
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

  // 拖拽旋转英雄状态（严守 null 哨兵兼容 iOS 微信负整数 identifier）
  private draggingHero = false;
  private dragPid: number | null = null;
  private dragStartX = 0;
  private dragStartY = 0;
  private dragLastX = 0;
  private dragMoved = 0;

  constructor(private L: UiLayer, actions: LobbyActions = {}) {
    this.actions = actions;
    const host = L.text.scene;

    this.qSubScrim = new BrawlQuad(host, 21);
    this.qBrandLogo = new BrawlQuad(host, 25);

    this.qJourney = new BrawlQuad(host, 24);
    this.qAudioBtn = new BrawlQuad(host, 25);
    this.qCoins = new BrawlQuad(host, 24);
    this.qGems = new BrawlQuad(host, 24);
    this.qGallery = new BrawlQuad(host, 24);
    this.qRoundBtn = new BrawlQuad(host, 25);
    this.qTopBack = new BrawlQuad(host, 26);
    this.qPageTitle = new BrawlQuad(host, 25);

    this.qSides = [new BrawlQuad(host, 24), new BrawlQuad(host, 24), new BrawlQuad(host, 24)];
    this.qHeroPlate = new BrawlQuad(host, 24);
    this.qHeroPrev = new BrawlQuad(host, 25);
    this.qHeroNext = new BrawlQuad(host, 25);
    this.qEventMini = new BrawlQuad(host, 25);
    this.qPlayBig = new BrawlQuad(host, 26);
    this.qOnlineHomeBtn = new BrawlQuad(host, 25);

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
    this.qOnlineEvBtn = new BrawlQuad(host, 26);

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

    this.flyFx = new UiFlyOverlay(L);
  }

  attachOnlineView(v: OnlineLobbyView): void {
    this.onlineView = v;
  }

  get plazaFocus(): PlazaFocusMode {
    if (this.mode === 'hidden') return 'home';
    if (this.mode === 'online') return 'events';
    return this.mode;
  }

  private hideAllQuads(): void {
    for (const q of this.allQuads()) q.hide();
    this.onlineView?.hide();
  }

  private allQuads(): BrawlQuad[] {
    return [
      this.qSubScrim,
      this.qBrandLogo,
      this.qJourney,
      this.qAudioBtn,
      this.qCoins,
      this.qGems,
      this.qGallery,
      this.qRoundBtn,
      this.qTopBack,
      this.qPageTitle,
      ...this.qSides,
      this.qHeroPlate,
      this.qHeroPrev,
      this.qHeroNext,
      this.qEventMini,
      this.qPlayBig,
      this.qOnlineHomeBtn,
      this.qBrLeftTop,
      this.qBrLeftBot,
      this.qBrDossier,
      ...this.qBrCards,
      this.qBrBack,
      this.qBrEquip,
      this.qBrUpgrade,
      ...this.qEvCols,
      this.qEvStart,
      this.qOnlineEvBtn,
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
    this.dragPid = null;
    this.hideAllQuads();
    if (m === 'chest') {
      this.chestPopSp.v = 0;
      this.chestPopSp.x = 0;
      this.chestRevealAge = 0;
    }
    if (m === 'quests') {
      this.passViewOffset = -1; // auto-anchor on first draw
    }
  }

  spawnRewardFly(icon: BrawlIconId, fromDx: number, fromDy: number, count = 7): void {
    const toDx = icon === 'gem' ? 1170 : icon === 'pass_ticket' ? 490 : 1010;
    const toDy = icon === 'pass_ticket' ? 135 : 52;
    this.flyTickCount = 0;
    this.flyFx.spawnBurst(icon, fromDx, fromDy, toDx, toDy, count, () => {
      if (icon === 'gem') this.gemPillSp.kick(8);
      else this.coinPillSp.kick(8);
      this.actions.onFlyCoinTick?.(this.flyTickCount++);
    });
  }

  triggerLeverSpin(): MutatorId[] {
    const pool = [...MUTATOR_IDS];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    this.rolledMutators = pool.slice(0, 3);
    this.reelSpinLeft = [0.42, 0.74, 1.08];
    this.evColSp[1].kick(12);
    this.actions.onPullSlot?.(this.rolledMutators);
    return this.rolledMutators;
  }

  layout(w: number, h: number): void {
    this.vp = makeUiViewport(w, h);
  }

  // ================================================================ 指针事件处理

  pointer(
    type: string,
    id: number,
    x: number,
    y: number,
    save: SaveData,
    chestOpened = false,
  ): boolean {
    if (this.mode === 'hidden') return false;

    if (type === 'up' || type === 'cancel') {
      if (id === this.dragPid) {
        if (type === 'up' && this.dragMoved < 10 && (this.mode === 'home' || this.mode === 'brawlers')) {
          this.actions.onHeroEmote?.();
        }
        this.draggingHero = false;
        this.dragPid = null;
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

    if (this.mode !== 'online' && this.qAudioBtn.hit(x, y, 6)) {
      this.audioSp.kick(14);
      this.actions.onToggleAudio?.();
      return true;
    }

    if ((this.mode === 'home' || this.mode === 'brawlers') && this.qRoundBtn.hit(x, y, 6)) {
      this.roundSp.kick(14);
      cycleActorRoundMode();
      this.actions.onHeroEmote?.();
      return true;
    }

    if (this.mode === 'home') {
      if (this.qJourney.hit(x, y)) {
        if (nextClaimableJourney(save)) {
          const ok = this.actions.onClaimJourney?.();
          if (ok !== false) {
            this.spawnRewardFly('coin', 480, 96, 8);
          }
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
      if (this.qOnlineHomeBtn.hit(x, y)) {
        this.onlineHomeSp.kick(13);
        this.setMode('online');
        this.actions.onOpenOnline?.();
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
          // 点卡片仅切换左侧 3D 检视与属性面板，绝不静默篡改当前首发队长！
          this.actions.onPreviewHero?.(hid);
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
        const hProg = save.heroes[this.inspectHeroId];
        if (hProg?.unlocked && hProg.level < 10 && !canUpgradeHero(save, this.inspectHeroId)) {
          // 能量卡不足时：有免费箱则直接免费开箱，无免费箱则回主厅（绝不静默扣除玩家金币或宝石！）
          if (hProg.cards < heroCardsNeed(hProg.level)) {
            if (save.chests > 0 && this.actions.onBeginChestSession?.()) {
              this.setMode('chest');
            } else {
              this.setMode('home');
            }
            return true;
          }
        }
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
      if (this.qOnlineEvBtn.hit(x, y)) {
        this.onlineEvSp.kick(13);
        this.setMode('online');
        this.actions.onOpenOnline?.();
        return true;
      }
      const modes: LobbyEventMode[] = ['campaign', 'brawl', 'boss'];
      for (let i = 0; i < 3; i++) {
        const cq = this.qEvCols[i];
        if (cq.hit(x, y)) {
          this.evColSp[i].kick(10);
          const relY = y - (cq.cy - cq.h * 0.5);
          const relX = x - cq.cx;
          const inBottomAction = relY >= cq.h * 0.78;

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
        if (save.eventMode === 'campaign' && save.selectedStage > save.unlockedStage) {
          this.actions.onSelectStage?.(save.unlockedStage);
        }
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
        const maxOff = Math.max(0, PASS_TIERS.length - 5);
        if (nextClaimableJourney(save)) {
          const ok = this.actions.onClaimJourney?.();
          if (ok !== false) this.spawnRewardFly('coin', 560, 260, 8);
        } else if (isPassChestClaimable(save)) {
          const ok = this.actions.onClaimPassChest?.();
          if (ok !== false) {
            this.spawnRewardFly('gem', 560, 260, 6);
            this.passViewOffset = Math.max(0, Math.min(maxOff, save.passTierClaimed - 1));
          }
        } else {
          // 左右点击战令轨道可自由翻页预览第 5 阶史诗白霸与第 10 阶传奇狮王！
          const dir = x < this.qPassTrack.cx ? -2 : 2;
          this.passViewOffset = Math.max(0, Math.min(maxOff, this.passViewOffset + dir));
        }
        return true;
      }
      for (let i = 0; i < QUEST_DEFS.length; i++) {
        if (this.qQuests[i].hit(x, y)) {
          this.questSp[i].kick(10);
          const qid = QUEST_DEFS[i].id;
          if (isQuestClaimable(save, qid)) {
            const ok = this.actions.onClaimQuest?.(qid);
            if (ok !== false) {
              const col = i % 2;
              const row = Math.floor(i / 2);
              const qx = 640 + col * 758;
              const qy = 690 + row * 198;
              this.spawnRewardFly('coin', qx, qy, 7);
              this.spawnRewardFly('pass_ticket', qx, qy, 5);
            }
          }
          return true;
        }
      }
      return true;
    }

    if (this.mode === 'chest') {
      if (!chestOpened) {
        // 未开完三连点前严禁误触返回导致吞箱，全屏任意点击均推进敲箱升阶！
        this.actions.onTapChest?.();
        return true;
      }
      if (this.qTopBack.hit(x, y) || this.qChestClaimBtn.hit(x, y)) {
        this.chestClaimSp.kick(12);
        this.spawnRewardFly('coin', 1240, 540, 8);
        this.spawnRewardFly('gem', 1240, 660, 5);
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
          this.chestRevealAge = 0;
        }
        return true;
      }
      return true;
    }

    if (this.mode === 'online') {
      if (this.qTopBack.hit(x, y)) {
        this.backSp.kick(12);
        this.actions.onLeaveOnline?.();
        this.setMode('home');
        return true;
      }
      this.onlineView?.pointerDown(x, y, save);
      return true;
    }

    return true;
  }

  cycleUnlockedCaptain(save: SaveData, dir: -1 | 1): void {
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

    // 平滑货币数字滚动
    if (this.dispCoins < 0) this.dispCoins = save.coins;
    else {
      const diff = save.coins - this.dispCoins;
      if (Math.abs(diff) <= 1) this.dispCoins = save.coins;
      else this.dispCoins += diff * Math.min(1, dt * 11);
    }
    if (this.dispGems < 0) this.dispGems = save.gems;
    else {
      const diff = save.gems - this.dispGems;
      if (Math.abs(diff) <= 0.6) this.dispGems = save.gems;
      else this.dispGems += diff * Math.min(1, dt * 11);
    }

    // 推进 B2 老虎机三转轮动画与逐列咔哒锁定音
    const stepDt = Math.min(0.05, Math.max(0, dt));
    if (this.reelSpinLeft[0] > 0 || this.reelSpinLeft[1] > 0 || this.reelSpinLeft[2] > 0) {
      this.reelPhase += stepDt * 18;
      for (let r = 0; r < 3; r++) {
        if (this.reelSpinLeft[r] > 0) {
          this.reelSpinLeft[r] = Math.max(0, this.reelSpinLeft[r] - stepDt);
          if (this.reelSpinLeft[r] === 0) {
            this.evColSp[1].kick(6 + r * 3);
            this.actions.onSlotReelLock?.(r);
          }
        }
      }
    }

    if (this.mode === 'home') {
      this.drawHomeA1(save, dt, time);
    } else if (this.mode === 'brawlers') {
      this.drawBrawlersB1(save, dt, time);
    } else if (this.mode === 'events') {
      this.drawEventsB2(save, dt, time);
    } else if (this.mode === 'quests') {
      this.drawQuestsB3(save, dt);
    } else if (this.mode === 'chest') {
      this.drawChestB4(save, dt, time, chestState);
    } else if (this.mode === 'online') {
      this.drawOnlineB5(save, dt, time);
    }

    this.flyFx.draw(this.vp, dt);
  }

  private drawRoundModePill(dx: number, dy: number, ax: number, ay: number, dt: number): void {
    const rPress = this.roundSp.step(0, dt);
    const mode = ACTOR_ROUND.mode;
    const label = `质感: ${getActorRoundLabel(mode)}`;
    const topCol = mode === 'bevel' ? BS_GREEN_TOP : mode === 'plush' ? BS_PURPLE_TOP : BS_SKY_TOP;
    const botCol = mode === 'bevel' ? BS_GREEN_BOT : mode === 'plush' ? BS_PURPLE_BOT : BS_SKY_BOT;
    const lipCol = mode === 'bevel' ? BS_GREEN_LIP : mode === 'plush' ? BS_PURPLE_LIP : BS_SKY_LIP;
    this.qRoundBtn.place(
      this.L,
      this.vp,
      dx,
      dy,
      236,
      56,
      ax,
      ay,
      `rndPill|${mode}`,
      ctx => {
        drawSkewPanel(ctx, 8, 5, 220, 44, {
          skew: -0.16,
          topCol,
          botCol,
          lipCol,
          lipH: 5,
          borderW: 4.0,
          radius: 9,
          chisel: false,
        });
        drawBrawlText(ctx, label, 106, 27, {
          size: 20,
          color: '#ffffff',
          strokeW: 5.5,
          maxWidth: 168,
        });
        drawVectorChevron(ctx, 204, 27, 15, 'right', '#ffe94a');
      },
      { scale: 1 - rPress * 0.05 },
    );
  }

  /** 子页面明亮街机晴空海蓝底板（铺满任意 20:9 全面屏视口，100% 隔绝左右 3D 草地漏边且保持阳光通透！） */
  private drawSubBackdropScrim(topHex = '#2282f5', botHex = '#0e44ab'): void {
    const fullW = Math.max(DESIGN_W + 160, Math.ceil(this.vp.w / Math.max(0.01, this.vp.u)) + 80);
    const fullH = Math.max(DESIGN_H + 80, Math.ceil(this.vp.h / Math.max(0.01, this.vp.u)) + 80);
    this.qSubScrim.place(
      this.L,
      this.vp,
      Math.round((DESIGN_W - fullW) * 0.5),
      Math.round((DESIGN_H - fullH) * 0.5),
      fullW,
      fullH,
      0.5,
      0.5,
      `brightBg|${topHex}|${fullW}x${fullH}`,
      (ctx, dw, dh) => {
        const g = ctx.createLinearGradient(0, 0, 0, dh);
        g.addColorStop(0, topHex);
        g.addColorStop(0.55, '#1962d4');
        g.addColorStop(1, botHex);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, dw, dh);
        // 清爽斜向阳光亮带纹理
        ctx.fillStyle = 'rgba(255, 255, 255, 0.065)';
        for (let sx = -360; sx < dw + 360; sx += 180) {
          ctx.beginPath();
          ctx.moveTo(sx, 0);
          ctx.lineTo(sx + 84, 0);
          ctx.lineTo(sx - 140, dh);
          ctx.lineTo(sx - 224, dh);
          ctx.closePath();
          ctx.fill();
        }
      },
    );
  }

  // ================================================================ A1 主界面（1536×1024 1:1 像素量尺还原 + 动态流光）
  private drawHomeA1(save: SaveData, dt: number, time: number): void {
    const L = this.L;
    const vp = this.vp;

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
      `jA1v4|${save.captainId}|${save.trophies}|${nextJ.id}|${!!claimJ}`,
      ctx => {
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

        drawA1CommanderAvatar(ctx, 32, 13, 134, 118, save.captainId);

        const midX = 192;
        const commanderTitle =
          save.captainId === 'snowball' ? '雪球指挥官' : `${HERO_SPECS[save.captainId].name}`;
        drawBrawlText(ctx, commanderTitle, midX, 46, {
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

    // 2. 右上角：静音快捷钮 + 金币胶囊 + 宝石胶囊 + 图鉴钮 + 模型圆润度秒切胶囊（右侧严格留空 x>1255 微信胶囊安全区）
    this.drawTopCurrenciesA1(save, true, 800, 28, 1, 0, dt);
    this.drawRoundModePill(1184, 96, 1, 0, dt);

    // 3. 左侧三枚电光紫四切面大按钮（严格区分真可升级 vs 仅可金币招募！）
    const unlockedCount = HERO_IDS.filter(id => save.heroes[id]?.unlocked).length;
    const anyHeroUp = hasAnyHeroUpgradeable(save);
    const anyHeroRecruit = !anyHeroUp && hasAnyHeroRecruitable(save);
    const claimableQuests =
      QUEST_DEFS.filter(q => isQuestClaimable(save, q.id)).length +
      (isPassChestClaimable(save) ? 1 : 0) +
      (claimJ ? 1 : 0);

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
        `s0A1v5|${unlockedCount}|${anyHeroUp}|${anyHeroRecruit}`,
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
          } else if (anyHeroRecruit) {
            drawSkewBadge(ctx, '可招募', 214, 28, 124, 40, BS_ORANGE_TOP, BS_ORANGE_BOT, BS_ORANGE_LIP, 24, -0.20);
          }
        },
        { scale: 1 - sp0 * 0.04, offsetY: sp0 * 4, hitRect: [12, 24, 280, 138] },
      );
    }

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

    {
      const sp2 = this.sideSp[2].step(0, dt);
      const badgeTxt =
        save.chests > 0
          ? `免费×${save.chests}`
          : save.coins >= CHEST_COIN_COST
            ? `${CHEST_COIN_COST}币`
            : save.gems >= CHEST_GEM_COST
              ? `${CHEST_GEM_COST}宝石`
              : '';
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

    // 4. 中央展台下方透视梯形银框金属铭牌（进化星级与 B1 严格统一采用 heroEvoStars）
    const capSpec = HERO_SPECS[save.captainId];
    const capProg = save.heroes[save.captainId];
    const evo = heroEvoStars(capProg.level);

    this.qHeroPlate.place(
      L,
      vp,
      548,
      668,
      412,
      118,
      0.5,
      1,
      `plateA1v4|${save.captainId}|${capProg.level}|${evo}`,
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

    // 5. 右下非对称高低阶双联巨钮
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
      `evMiniA1v4|${save.eventMode}|${curStage.id}|${curStars}|${curBoss.id}|${this.rolledMutators.join(',')}`,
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
            const sx = 178 + (s - 1) * 44;
            if (s < curStars) {
              drawBrawlIcon(ctx, 'star', sx, 134, 44);
            } else {
              drawEmptyBrawlStar(ctx, sx, 134, 44);
            }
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
          drawBrawlText(ctx, '点击切换赛事', 170, 134, {
            size: 22,
            color: '#eedbff',
          });
          drawVectorChevron(ctx, 256, 134, 18, 'right', '#eedbff');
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
          drawBrawlText(ctx, '4人全员齐上', 170, 134, {
            size: 22,
            color: '#ffe0db',
          });
          drawVectorChevron(ctx, 256, 134, 18, 'right', '#ffe0db');
        }
      },
      { scale: 1 - evPress * 0.04, offsetY: evPress * 5, hitRect: [18, 10, 330, 172] },
    );

    const pPress = this.playSp.step(0, dt);
    const pulse = 1 + Math.sin(time * 4.2) * 0.012;
    const sweepCycle = (time * 0.42) % 1;
    const sweepPhase = sweepCycle < 0.36 ? sweepCycle / 0.36 : 0;
    const sweepBucket = Math.round(sweepPhase * 18);

    this.qPlayBig.place(
      L,
      vp,
      1052,
      780,
      482,
      222,
      1,
      1,
      `playBigA1v4|${sweepBucket}`,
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
        if (sweepPhase > 0) {
          drawSweepSheen(ctx, 24, 10, 434, 184, sweepPhase, -0.22, 0.36);
        }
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

    const onPress = this.onlineHomeSp.step(0, dt);
    this.qOnlineHomeBtn.place(
      L,
      vp,
      1144,
      632,
      376,
      138,
      1,
      1,
      'onlineHomeBtnV19',
      ctx => {
        drawSkewPanel(ctx, 18, 12, 340, 108, {
          skew: -0.20,
          topCol: '#24e6ff',
          botCol: '#0e7ae6',
          lipCol: '#063d82',
          lipH: 11,
          borderW: 5.2,
          radius: 12,
          bevel: 9,
        });
        drawBrawlIcon(ctx, 'swords', 74, 66, 62);
        drawBrawlText(ctx, '联机对战', 214, 52, {
          size: 36,
          color: '#ffffff',
          botColor: '#e8faff',
          strokeW: 9,
          shadowY: 4,
        });
        drawBrawlText(ctx, '1v1匹配 · 建房开黑', 214, 92, {
          size: 20,
          color: '#ffe94a',
          strokeW: 5.5,
          maxWidth: 218,
        });
      },
      { scale: 1 - onPress * 0.05, offsetY: onPress * 4, hitRect: [14, 10, 348, 118] },
    );
  }

  private drawTopCurrenciesA1(
    save: SaveData,
    showGallery: boolean,
    startX: number,
    startY: number,
    ax: number,
    ay: number,
    dt: number,
  ): void {
    const L = this.L;
    const vp = this.vp;

    const cPop = this.coinPillSp.step(0, dt);
    const gPop = this.gemPillSp.step(0, dt);
    const aPop = this.audioSp.step(0, dt);
    const shownCoins = Math.max(0, Math.round(this.dispCoins >= 0 ? this.dispCoins : save.coins));
    const shownGems = Math.max(0, Math.round(this.dispGems >= 0 ? this.dispGems : save.gems));
    const audioOn = this.actions.isAudioOn ? this.actions.isAudioOn() : true;

    // 音频快捷开关胶囊（位于金币左邻，方便随时一键静音/开启 BGM & 音效）
    this.qAudioBtn.place(
      L,
      vp,
      startX - 72,
      startY,
      72,
      68,
      ax,
      ay,
      `audBtn|${audioOn}`,
      ctx => {
        drawSkewPanel(ctx, 10, 15, 54, 41, {
          skew: -0.22,
          chamfer: 6,
          topCol: audioOn ? '#2458c2' : '#3e4a66',
          botCol: audioOn ? '#143582' : '#252d40',
          lipCol: '#091638',
          lipH: 5,
          borderW: 4.5,
          chisel: false,
        });
        drawBrawlIcon(ctx, audioOn ? 'sound_on' : 'sound_off', 37, 36, 44);
      },
      { scale: 1 - aPop * 0.06 },
    );

    this.qCoins.place(
      L,
      vp,
      startX,
      startY,
      162,
      68,
      ax,
      ay,
      `coinA1v4|${shownCoins}`,
      ctx => {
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
        drawBrawlText(ctx, shownCoins.toLocaleString(), 96, 38, {
          size: 26,
          color: '#ffffff',
          strokeW: 6.5,
          shadowY: 2.8,
          maxWidth: 88,
        });
      },
      { scale: 1 + cPop * 0.025 },
    );

    this.qGems.place(
      L,
      vp,
      startX + 164,
      startY,
      150,
      68,
      ax,
      ay,
      `gemA1v4|${shownGems}`,
      ctx => {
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
        drawBrawlText(ctx, `${shownGems}`, 90, 38, {
          size: 26,
          color: '#ffffff',
          strokeW: 6.5,
          shadowY: 2.8,
        });
      },
      { scale: 1 + gPop * 0.025 },
    );

    if (showGallery) {
      this.qGallery.place(L, vp, startX + 314, startY, 142, 68, ax, ay, 'galA1v4', ctx => {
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
      'topBackBv4',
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
        drawVectorChevron(ctx, 44, 33, 24, 'left', '#ffffff');
        drawBrawlText(ctx, '返回大厅', 130, 33, {
          size: 28,
          color: '#ffffff',
          strokeW: 7.5,
        });
      },
      { scale: 1 - bPress * 0.05, offsetY: bPress * 4 },
    );

    this.qPageTitle.place(L, vp, 356, 10, 580, 84, 0.5, 0, `titleBv4|${title}`, ctx => {
      drawBrawlIcon(ctx, icon, 56, 44, 68);
      drawBrawlText(ctx, title, 326, 44, {
        size: 46,
        color: '#ffffff',
        botColor: '#e3f0ff',
        strokeW: 11,
        shadowY: 5.5,
      });
    });

    this.drawTopCurrenciesA1(save, false, 1050, 16, 1, 0, dt);
  }

  // ================================================================ B1 英雄小队养成与星徽觉醒页（零 Emoji + 品牌 Logo + 严谨按钮态）
  private drawBrawlersB1(save: SaveData, dt: number, _time: number): void {
    const L = this.L;
    const vp = this.vp;

    const hid = this.inspectHeroId;
    const sp = HERO_SPECS[hid];
    const prog = save.heroes[hid];
    const stats = computeHeroStats(hid, prog.level, save.atkLv, save.hpLv);
    const evo = heroEvoStars(prog.level);
    const needCards = heroCardsNeed(prog.level);
    const needCoins = heroCoinsNeed(prog.level);
    const canAct = canUpgradeHero(save, hid);
    const pal = RARITY_PALETTE[sp.rarity] ?? RARITY_PALETTE.starter;

    // 左上角高精 3D 肥鸭头盔《嘎嘎乱炸!》主视觉 Logo 镇场 + 模型圆润秒切对比胶囊！
    this.qBrandLogo.place(L, vp, 24, 4, 286, 126, 0, 0, 'logoB1', ctx => {
      drawBrawlFx(ctx, 'logo_gaga', 143, 63, 276, 124);
    });
    this.drawRoundModePill(318, 36, 0, 0, dt);

    // 左列：不裁切的硬朗金翼觉醒横幅 + 稀有度定位签
    this.qBrLeftTop.place(L, vp, 68, 126, 468, 146, 0, 0, `brLTv4|${hid}|${evo}`, ctx => {
      drawSkewPanel(ctx, 28, 16, 412, 68, {
        skew: -0.18,
        topCol: BS_YELLOW_TOP,
        botCol: BS_YELLOW_BOT,
        lipCol: BS_YELLOW_LIP,
        lipH: 7,
        borderW: 4.8,
        bevel: 7,
      });
      drawBrawlIcon(ctx, 'wing_star', 66, 50, 66);
      for (let s = 0; s < evo; s++) {
        drawBrawlIcon(ctx, 'star', 132 + s * 40, 50, 44);
      }
      const evoLabel = evo >= 3 ? '究极觉醒' : evo === 2 ? '超级觉醒' : '初阶战力';
      drawBrawlText(ctx, evoLabel, 316, 50, {
        size: 34,
        color: '#fffef0',
        botColor: '#ffe052',
        strokeW: 9,
        shadowY: 4,
      });

      drawSkewPanel(ctx, 98, 96, 272, 40, {
        skew: -0.14,
        topCol: pal.top,
        botCol: pal.bot,
        lipCol: pal.lip,
        lipH: 4,
        borderW: 4.0,
        radius: 8,
        chisel: false,
      });
      drawBrawlText(ctx, `${sp.rarityLabel} · ${sp.role}`, 234, 116, {
        size: 22,
        color: '#ffffff',
        strokeW: 6,
      });
    });

    // 底部 360° 无裁切透视发光旋转环
    this.qBrLeftBot.place(L, vp, 152, 816, 316, 172, 0, 1, `brLBv4|${hid}`, ctx => {
      drawBrawlText(ctx, sp.name, 158, 42, {
        size: 46,
        color: '#ffffff',
        strokeW: 11,
        shadowY: 5,
      });
      ctx.save();
      ctx.translate(158, 118);
      for (const [col, lw, oy] of [
        [BS_INK, 13, 3],
        ['#2ae0ff', 7, 0],
      ] as const) {
        ctx.strokeStyle = col;
        ctx.lineWidth = lw;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.ellipse(0, oy, 112, 26, 0, 0.25, Math.PI - 0.25);
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(0, oy, 112, 26, 0, Math.PI + 0.35, Math.PI * 2 - 0.35);
        ctx.stroke();
      }
      ctx.restore();
      drawVectorChevron(ctx, 52, 108, 22, 'left', '#6affff');
      drawVectorChevron(ctx, 264, 108, 22, 'right', '#6affff');
      drawBrawlText(ctx, '360° 拖拽检视', 158, 118, {
        size: 22,
        slant: 0,
        color: '#ffffff',
        strokeW: 6,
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
      'brBackB1v4',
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
        drawVectorChevron(ctx, 50, 55, 28, 'left', '#ffffff');
        drawBrawlText(ctx, '返回', 118, 55, {
          size: 36,
          color: '#ffffff',
          strokeW: 9,
        });
      },
      { scale: 1 - bPress * 0.05, offsetY: bPress * 4 },
    );

    const shownCoins = Math.max(0, Math.round(this.dispCoins >= 0 ? this.dispCoins : save.coins));
    this.qPageTitle.place(L, vp, 598, 8, 916, 82, 1, 0, `brHeadv4|${shownCoins}`, ctx => {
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
      drawBrawlText(ctx, shownCoins.toLocaleString(), 818, 40, {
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
      `dosB1v4|${hid}|${prog.unlocked}|${prog.level}|${prog.cards}|${save.atkLv}|${save.hpLv}`,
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

        // 绿色生命胶囊（专属立体绿心图标，0 系统 Emoji！）
        drawSkewPanel(ctx, 32, 72, 212, 50, {
          skew: -0.10,
          topCol: BS_GREEN_TOP,
          botCol: BS_GREEN_BOT,
          lipCol: BS_GREEN_LIP,
          lipH: 5,
          borderW: 4.2,
          radius: 10,
          chisel: false,
        });
        drawBrawlIcon(ctx, 'stat_heart', 64, 97, 42);
        drawBrawlText(ctx, `生命 ${stats.maxHp}`, 152, 97, {
          size: 25,
          color: '#ffffff',
          strokeW: 6.5,
        });

        // 橙色伤害胶囊（专属立体爆炸星芒图标，0 系统 Emoji！）
        drawSkewPanel(ctx, 256, 72, 236, 50, {
          skew: -0.10,
          topCol: BS_ORANGE_TOP,
          botCol: BS_ORANGE_BOT,
          lipCol: BS_ORANGE_LIP,
          lipH: 5,
          borderW: 4.2,
          radius: 10,
          chisel: false,
        });
        drawBrawlIcon(ctx, 'stat_burst', 288, 97, 44);
        drawBrawlText(ctx, `伤害 +${Math.round((stats.dmgMul - 1) * 100)}%`, 388, 97, {
          size: 25,
          color: '#ffffff',
          strokeW: 6.5,
        });

        ctx.strokeStyle = 'rgba(255,255,255,0.16)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(508, 26);
        ctx.lineTo(500, 128);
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
        drawWeaponIcon(ctx, sp.favWeapon, 567, 77, 74, false);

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

        const barRatio = !prog.unlocked ? 0 : prog.level >= 10 ? 1 : Math.min(1, prog.cards / Math.max(1, needCards));
        drawBrawlProgressBar(ctx, 212, 148, 650, 32, barRatio, '#62f759', '#19bf2e', -0.12);
        const cardNote = !prog.unlocked
          ? `${sp.unlockHint}`
          : prog.level >= 10
            ? 'MAX 满级究极觉醒!'
            : `${prog.cards}/${needCards}${prog.cards >= needCards ? ' (能量卡已满 · 可晋升!)' : ' (开补给箱或打战令获取)'}`;
        drawBrawlText(ctx, cardNote, 537, 164, {
          size: 22,
          color: '#ffffff',
          strokeW: 6.5,
          maxWidth: 610,
        });
      },
    );

    // 2×3 稀有度高精体素肖像卡片阵列（彻底解决右上星级与角标叠压、未解锁英雄绝不误标升级箭头！）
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
      const upReady = hProg.unlocked && canUpgradeHero(save, id);
      const recruitReady = !hProg.unlocked && canUpgradeHero(save, id);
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
        `hcB1v4|${id}|${hProg.unlocked}|${hProg.level}|${hProg.cards}|${selected}|${isCap}|${upReady}|${recruitReady}`,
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
            portraitOffsetY: -8,
          });

          // 全局统一星级语义：星星专指【星徽觉醒阶数】（1~3星），稀有度由卡框色与左上稀有度签表达！
          const cardEvoStars = hProg.unlocked ? heroEvoStars(hProg.level) : 1;
          for (let s = 0; s < cardEvoStars; s++) {
            drawBrawlIcon(ctx, 'star', 34 + s * 24, 182, 24);
          }

          if (!hProg.unlocked) {
            drawBrawlFx(ctx, 'padlock', 248, 166, 58, 58);
          }

          ctx.save();
          traceSkewRoundedRect(ctx, 16, 198, 268, 48, 8, -0.04);
          ctx.fillStyle = 'rgba(8, 13, 28, 0.90)';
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
            drawBrawlIcon(ctx, 'coin', 184, 222, 28);
            drawBrawlText(ctx, `${hSpec.unlockCoins}招募`, 274, 222, {
              size: 20,
              align: 'right',
              color: recruitReady ? '#7dff8b' : '#ffd996',
              strokeW: 5.5,
            });
          }

          // 左上金色皇冠【队长】角标，非队长显示稀有度小签
          if (isCap) {
            drawSkewPanel(ctx, 14, 9, 116, 36, {
              skew: -0.14,
              chamfer: 6,
              topCol: BS_YELLOW_TOP,
              botCol: BS_YELLOW_BOT,
              lipCol: BS_YELLOW_LIP,
              lipH: 3,
              borderW: 3.6,
              chisel: false,
            });
            drawBrawlIcon(ctx, 'crown', 36, 27, 32);
            drawBrawlText(ctx, '队长', 86, 27, { size: 20, color: '#ffffff', strokeW: 5.5 });
          } else {
            drawSkewPanel(ctx, 14, 10, 74, 30, {
              skew: -0.14,
              chamfer: 5,
              topCol: cPal.top,
              botCol: cPal.bot,
              lipCol: cPal.lip,
              lipH: 2,
              borderW: 3.0,
              chisel: false,
            });
            drawBrawlText(ctx, hSpec.rarityLabel, 51, 25, { size: 17, color: '#ffffff', strokeW: 4.8 });
          }

          // 右上选中矢量绿勾或专属立体升级绿箭头
          if (selected) {
            drawSkewPanel(ctx, 240, 8, 48, 38, {
              skew: -0.12,
              chamfer: 6,
              topCol: BS_GREEN_TOP,
              botCol: BS_GREEN_BOT,
              lipCol: BS_GREEN_LIP,
              lipH: 3,
              borderW: 3.6,
              chisel: false,
            });
            drawVectorCheck(ctx, 264, 27, 24, '#ffffff');
          } else if (upReady) {
            drawSkewPanel(ctx, 240, 8, 48, 38, {
              skew: -0.12,
              chamfer: 6,
              topCol: BS_GREEN_TOP,
              botCol: BS_GREEN_BOT,
              lipCol: BS_GREEN_LIP,
              lipH: 3,
              borderW: 3.6,
              chisel: false,
            });
            drawBrawlIcon(ctx, 'upg_arrow', 264, 27, 34);
          }
        },
      );
    }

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
      `eqB1v4|${hid}|${isAlreadyCap}|${prog.unlocked}`,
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
      `upB1v4|${hid}|${prog.unlocked}|${prog.level}|${prog.cards}|${save.coins}|${canAct}`,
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

        if (!prog.unlocked) {
          drawBrawlIcon(ctx, 'coin', 76, 64, 56);
          const recTxt = canAct ? `招募 ${sp.unlockCoins}金币` : `差 ${sp.unlockCoins - save.coins}币招募`;
          drawBrawlText(ctx, recTxt, 266, 65, {
            size: 32,
            color: canAct ? '#ffffff' : '#dce6f7',
            strokeW: 8,
            maxWidth: 320,
          });
        } else if (prog.level >= 10) {
          drawBrawlIcon(ctx, 'star', 76, 64, 56);
          drawBrawlText(ctx, '已达满级 MAX', 266, 65, {
            size: 33,
            color: '#ffe94a',
            strokeW: 8.5,
          });
        } else if (canAct) {
          drawBrawlIcon(ctx, 'upg_arrow', 72, 64, 54);
          drawBrawlText(ctx, `升级 ${needCoins}金币`, 266, 65, {
            size: 34,
            color: '#ffffff',
            strokeW: 8.5,
            maxWidth: 320,
          });
        } else if (prog.cards < needCards) {
          drawBrawlIcon(ctx, 'star_chest', 74, 64, 56);
          drawBrawlText(ctx, `能量卡 ${prog.cards}/${needCards}`, 268, 50, {
            size: 28,
            color: '#ffd996',
            strokeW: 7,
          });
          drawBrawlText(
            ctx,
            save.chests > 0 ? `免费开补给箱集卡 (剩${save.chests}箱) >` : '回主厅赢取或开启补给箱 >',
            268,
            86,
            {
              size: 19,
              color: '#9ee8ff',
              strokeW: 5.5,
              maxWidth: 320,
            },
          );
        } else {
          drawBrawlIcon(ctx, 'coin', 74, 64, 54);
          drawBrawlText(ctx, `金币不足 (${save.coins}/${needCoins})`, 266, 65, {
            size: 28,
            color: '#ffd996',
            strokeW: 7,
            maxWidth: 326,
          });
        }
      },
      { scale: 1 - upPress * 0.05, offsetY: upPress * 4 },
    );
  }

  // ================================================================ B2 三大赛事与三转轮词条老虎机页（明亮晴空蓝底 + 独立视觉识别）
  private drawEventsB2(save: SaveData, dt: number, time: number): void {
    const L = this.L;
    const vp = this.vp;
    this.drawSubBackdropScrim('#2488f5', '#0e44ab');
    this.drawSubHeaderB('选择对战赛事', 'swords', save, dt);

    const modes: LobbyEventMode[] = ['campaign', 'brawl', 'boss'];
    const st = getStageSpec(save.selectedStage);
    const stLocked = st.id > save.unlockedStage;
    const stStars = save.stageStars[st.id] ?? 0;
    const bst = getStageSpec(save.selectedBossStage);
    const spinningBucket =
      this.reelSpinLeft[0] > 0 || this.reelSpinLeft[1] > 0 || this.reelSpinLeft[2] > 0
        ? Math.floor(this.reelPhase * 4)
        : -1;

    for (let i = 0; i < 3; i++) {
      const m = modes[i];
      const active = save.eventMode === m;
      const dx = 18 + i * 498;
      const spVal = this.evColSp[i].step(0, dt);

      const stateKey =
        i === 0
          ? `evB2v4_0|${active}|${st.id}|${stLocked}|${stStars}`
          : i === 1
            ? `evB2v4_1|${active}|${this.rolledMutators.join(',')}|${spinningBucket}`
            : `evB2v4_2|${active}|${bst.id}`;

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

          const artY = 74;
          const artH = 468;
          ctx.save();
          traceSkewRoundedRect(ctx, 28, artY, 448, artH, 10, skew);
          ctx.clip();
          drawBrawlBanner(ctx, m, 8, artY, 488, artH);
          const botShade = ctx.createLinearGradient(0, artY + artH * 0.35, 0, artY + artH);
          botShade.addColorStop(0, 'rgba(8, 12, 26, 0)');
          botShade.addColorStop(1, 'rgba(8, 12, 26, 0.92)');
          ctx.fillStyle = botShade;
          ctx.fillRect(0, artY, 504, artH);
          ctx.restore();

          const headTitle =
            i === 0 ? '主线征程 · 闯关夺星' : i === 1 ? '爆裂乱斗 · 今日怪规' : '首领围猎 · 限时讨伐';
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
            drawSkewPanel(ctx, 44, artY + artH - 92, 416, 78, {
              skew: -0.06,
              topCol: stLocked ? '#4e5b75' : '#263b70',
              botCol: stLocked ? '#2c3547' : '#121d3d',
              lipCol: '#090e1f',
              lipH: 5,
              borderW: 4.0,
              radius: 10,
              chisel: false,
            });
            if (stLocked) {
              drawBrawlFx(ctx, 'padlock', 82, artY + artH - 54, 46, 46);
            }
            drawBrawlText(
              ctx,
              `第${st.id}关 · ${st.name}`,
              stLocked ? 268 : 252,
              artY + artH - 64,
              {
                size: 26,
                color: stLocked ? '#cbd5e8' : '#ffe94a',
                strokeW: 6.5,
                maxWidth: 320,
              },
            );
            drawBrawlText(ctx, stLocked ? `先通关第 ${st.id - 1} 关即可解锁` : st.sub, 252, artY + artH - 30, {
              size: 18,
              color: '#e6f2ff',
              maxWidth: 382,
            });

            drawBrawlIcon(ctx, 'star', 56, footY + 20, 40);
            const firstBonus = (save.stageStars[st.id] ?? 0) === 0 ? st.firstClearBonus : 0;
            drawBrawlText(
              ctx,
              firstBonus > 0
                ? `首通大奖: +${st.rewardCoins + firstBonus}金币  +75奖杯`
                : `复刷赏金: +${Math.round(st.rewardCoins * 0.4)}金币`,
              264,
              footY + 20,
              {
                size: 22,
                color: '#fff6b8',
                strokeW: 6,
                maxWidth: 372,
              },
            );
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
            drawVectorChevron(ctx, 76, footY + 79, 22, 'left', '#ffffff');
            drawBrawlText(ctx, '上一关     |     下一关', 252, footY + 79, {
              size: 25,
              color: '#ffffff',
              strokeW: 7,
            });
            drawVectorChevron(ctx, 428, footY + 79, 22, 'right', '#ffffff');
          } else if (i === 1) {
            // 覆盖老虎机原画上的静态图案，直接在上方黄金滚筒视窗实时滚动真实词条图标！
            for (let mIdx = 0; mIdx < 3; mIdx++) {
              const rw = 82;
              const rh = 112;
              const rx = 114 + mIdx * 96;
              const ry = artY + 124;
              const spinning = this.reelSpinLeft[mIdx] > 0;
              ctx.save();
              traceSkewRoundedRect(ctx, rx, ry, rw, rh, 8, -0.02);
              const reelGrad = ctx.createLinearGradient(0, ry, 0, ry + rh);
              reelGrad.addColorStop(0, '#cfd6eb');
              reelGrad.addColorStop(0.25, '#fffdf5');
              reelGrad.addColorStop(0.75, '#fff9e8');
              reelGrad.addColorStop(1, '#b8c2de');
              ctx.fillStyle = reelGrad;
              ctx.fill();
              ctx.lineWidth = 3;
              ctx.strokeStyle = '#6e4212';
              ctx.stroke();
              ctx.clip();
              if (spinning) {
                const scroll = (this.reelPhase * 1.3 + mIdx * 2.1) % MUTATOR_IDS.length;
                const bIdx = Math.floor(scroll);
                const frac = scroll - bIdx;
                for (const off of [-1, 0, 1]) {
                  const cand = MUTATOR_IDS[(bIdx + off + MUTATOR_IDS.length) % MUTATOR_IDS.length];
                  drawBrawlIcon(ctx, MUTATOR_ICON_MAP[cand], rx + rw * 0.5, ry + rh * 0.5 + (off - frac) * 74, 64);
                }
              } else {
                const mid = this.rolledMutators[mIdx] ?? 'twin';
                drawBrawlIcon(ctx, MUTATOR_ICON_MAP[mid], rx + rw * 0.5, ry + rh * 0.5, 68);
              }
              ctx.restore();
            }

            // 下方三格展示锁定词条标题与简短规则，避免与上方转轮重复画两遍相同图标！
            for (let mIdx = 0; mIdx < 3; mIdx++) {
              const mw = 136;
              const mh = 104;
              const mx = 42 + mIdx * 142;
              const my = artY + artH - 118;
              const spinning = this.reelSpinLeft[mIdx] > 0;

              drawSkewPanel(ctx, mx, my, mw, mh, {
                skew: -0.04,
                topCol: spinning ? '#6e2be0' : '#3a1675',
                botCol: '#1b083b',
                lipCol: '#0d0320',
                lipH: 5,
                borderW: 4.0,
                borderCol: spinning ? '#ffe938' : BS_INK,
                radius: 10,
                chisel: false,
              });

              if (spinning) {
                drawBrawlText(ctx, '摇奖中...', mx + mw * 0.5, my + 52, {
                  size: 21,
                  color: '#ffe94a',
                  strokeW: 5.5,
                });
              } else {
                const mid = this.rolledMutators[mIdx] ?? 'twin';
                drawBrawlText(ctx, MUTATOR_TEXT[mid].name, mx + mw * 0.5, my + 34, {
                  size: 22,
                  color: '#ffe84d',
                  strokeW: 6,
                  maxWidth: mw - 14,
                });
                drawBrawlText(ctx, MUTATOR_TEXT[mid].short, mx + mw * 0.5, my + 72, {
                  size: 16,
                  color: '#dce8ff',
                  strokeW: 4.5,
                  maxWidth: mw - 12,
                });
              }
            }

            const fullBrawl = getTodayBrawlWins(save) < 3;
            drawBrawlIcon(ctx, 'trophy', 54, footY + 20, 34);
            drawBrawlText(
              ctx,
              fullBrawl ? '今日前3胜: +85币 +30杯 +45章' : '复刷奖励: +30币 +10杯 +18章',
              268,
              footY + 20,
              {
                size: 21,
                color: '#f5deff',
                strokeW: 6,
                maxWidth: 386,
              },
            );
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
            drawBrawlText(ctx, spinningBucket >= 0 ? '转轮锁定中...' : '摇词条', 290, footY + 79, {
              size: 29,
              color: '#ffffff',
              strokeW: 7.5,
            });
          } else {
            // 首领卡顶部醒目皇冠讨伐勋章（明确区分终局【吞天鹅皇】王冠身份！）
            drawSkewPanel(ctx, 134, artY + 16, 236, 44, {
              skew: -0.14,
              topCol: BS_YELLOW_TOP,
              botCol: BS_YELLOW_BOT,
              lipCol: BS_YELLOW_LIP,
              lipH: 4,
              borderW: 3.8,
              radius: 9,
              chisel: false,
            });
            drawBrawlIcon(ctx, 'crown', 166, artY + 38, 38);
            drawBrawlText(ctx, `首领王座 · 第${bst.id}关`, 268, artY + 38, {
              size: 20,
              color: '#ffffff',
              strokeW: 5.5,
            });

            drawSkewPanel(ctx, 56, artY + artH - 90, 392, 76, {
              skew: -0.06,
              topCol: '#851717',
              botCol: '#420808',
              lipCol: '#210303',
              lipH: 5,
              borderW: 4.0,
              radius: 10,
              chisel: false,
            });
            drawBrawlText(ctx, bst.name, 252, artY + artH - 62, {
              size: 29,
              color: '#ffe94a',
              strokeW: 7.5,
            });
            drawBrawlText(ctx, `战场：${BIOME_NAME[bst.biome]} · 重装首领坐镇`, 252, artY + artH - 28, {
              size: 18,
              color: '#ffe4dc',
            });
            drawBrawlIcon(ctx, 'star_chest', 64, footY + 20, 40);
            drawBrawlText(ctx, `4人小队齐上 · 首通赠爆裂宝箱!`, 266, footY + 20, {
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
            drawVectorChevron(ctx, 82, footY + 79, 22, 'left', '#ffffff');
            drawBrawlText(ctx, `切换首领 (第${bst.id}关)`, 252, footY + 79, {
              size: 25,
              color: '#ffffff',
              strokeW: 6.5,
            });
            drawVectorChevron(ctx, 422, footY + 79, 22, 'right', '#ffffff');
          }
        },
        { scale: (active ? 1.015 : 0.99) * (1 - spVal * 0.03), offsetY: spVal * 4 },
      );
    }

    const goPress = this.evGoSp.step(0, dt);
    const sweepCycle = (time * 0.4) % 1;
    const sweepPhase = sweepCycle < 0.36 ? sweepCycle / 0.36 : 0;
    const goTxt =
      save.eventMode === 'campaign' && stLocked
        ? `出击当前最高 (第${save.unlockedStage}关)!`
        : '锁定赛事并开战!';
    this.qEvStart.place(
      L,
      vp,
      884,
      842,
      636,
      166,
      1,
      1,
      `evGoB2v4|${goTxt}|${Math.round(sweepPhase * 16)}`,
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
        if (sweepPhase > 0) drawSweepSheen(ctx, 18, 10, 598, 134, sweepPhase, -0.20, 0.32);
        drawBrawlIcon(ctx, 'swords', 96, 77, 72);
        drawBrawlText(ctx, goTxt, 358, 77, {
          size: 44,
          color: '#ffffff',
          botColor: '#fff4c8',
          strokeW: 11,
          shadowY: 6,
          maxWidth: 446,
        });
      },
      { scale: 1 - goPress * 0.05, offsetY: goPress * 5 },
    );

    const onEvPress = this.onlineEvSp.step(0, dt);
    this.qOnlineEvBtn.place(
      L,
      vp,
      20,
      846,
      548,
      158,
      0,
      1,
      'evOnlineB2v19',
      ctx => {
        drawSkewPanel(ctx, 16, 12, 514, 126, {
          skew: -0.18,
          topCol: '#22e3ff',
          botCol: '#0d78e6',
          lipCol: '#063d82',
          lipH: 12,
          borderW: 5.2,
          radius: 14,
          bevel: 10,
        });
        drawBrawlIcon(ctx, 'trophy', 78, 75, 62);
        drawBrawlText(ctx, '真人联机 · 匹配/建房 >', 302, 75, {
          size: 36,
          color: '#ffffff',
          botColor: '#e8fbff',
          strokeW: 9.5,
          shadowY: 5,
          maxWidth: 386,
        });
      },
      { scale: 1 - onEvPress * 0.05, offsetY: onEvPress * 5 },
    );
  }

  // ================================================================ B3 真实 15 阶乱斗战令轨道与悬赏任务页
  private drawQuestsB3(save: SaveData, dt: number): void {
    const L = this.L;
    const vp = this.vp;
    this.drawSubBackdropScrim('#2488f5', '#0e44ab');
    this.drawSubHeaderB('乱斗战令与悬赏任务', 'pass_ticket', save, dt);

    const claimJ = nextClaimableJourney(save);
    const passReady = isPassChestClaimable(save);
    const unlockedTier = currentUnlockedPassTier(save);
    const curLv = Math.min(PASS_TIERS.length, save.passTierClaimed + 1);
    const nextTierGoal = Math.min(PASS_TIERS.length, unlockedTier + 1) * PASS_TOKENS_PER_TIER;
    const pPress = this.passSp.step(0, dt);

    const maxOff = Math.max(0, PASS_TIERS.length - 5);
    if (this.passViewOffset < 0) {
      this.passViewOffset = Math.max(0, Math.min(maxOff, save.passTierClaimed - 1));
    }
    const startIdx = Math.max(0, Math.min(maxOff, this.passViewOffset));
    const shownTiers = PASS_TIERS.slice(startIdx, startIdx + 5);

    this.qPassTrack.place(
      L,
      vp,
      20,
      90,
      1496,
      416,
      0.5,
      0.5,
      `passB3v5|${save.passTierClaimed}|${save.passTokens}|${startIdx}|${!!claimJ}`,
      ctx => {
        drawSkewPanel(ctx, 12, 56, 1472, 342, {
          skew: -0.03,
          topCol: '#243478',
          botCol: '#131b47',
          lipCol: '#090d26',
          lipH: 9,
          borderW: 5.2,
          radius: 16,
          bevel: 8,
        });

        drawSkewPanel(ctx, 28, 8, 940, 74, {
          skew: -0.16,
          topCol: BS_PURPLE_TOP,
          botCol: BS_PURPLE_BOT,
          lipCol: BS_PURPLE_LIP,
          lipH: 7,
          borderW: 5.0,
          radius: 12,
          bevel: 7,
        });
        drawBrawlIcon(ctx, 'pass_ticket', 92, 44, 90, -0.06);
        // 统一按累计奖章口径展示，与下方卡片「累计满 X 奖章」100% 呼应！
        const headTxt = claimJ
          ? `征程大奖就绪：${claimJ.title} (点击领取!)`
          : `乱斗战令 Lv.${unlockedTier}/${PASS_TIERS.length} · 累计 ${save.passTokens}/${nextTierGoal} 奖章`;
        drawBrawlText(ctx, headTxt, 524, 46, {
          size: 31,
          color: '#ffffff',
          strokeW: 8,
          maxWidth: 760,
        });

        // 右上翻页提示独立小胶囊（完整落在面板内部 y=16..52，绝不被顶边裁切！）
        drawSkewPanel(ctx, 1002, 14, 456, 40, {
          skew: -0.14,
          topCol: '#194bb0',
          botCol: '#0d296b',
          lipH: 3,
          borderW: 3.5,
          radius: 9,
          chisel: false,
        });
        drawBrawlText(ctx, `当前阶位 ${startIdx + 1}-${startIdx + shownTiers.length}/15 · 点左右箭头翻页`, 1230, 34, {
          size: 19,
          color: '#ffe94a',
          strokeW: 5,
        });

        // 真实进度横杠
        const exactTierPos = save.passTokens / PASS_TOKENS_PER_TIER;
        const winProgress = Math.max(0, Math.min(1, (exactTierPos - startIdx) / 5));
        drawBrawlProgressBar(ctx, 76, 236, 1340, 26, winProgress, '#ffee42', '#ff9d08', 0);

        let curX = 68;
        for (let idx = 0; idx < shownTiers.length; idx++) {
          const td = shownTiers[idx];
          const claimed = td.tier <= save.passTierClaimed;
          const ready = !claimed && td.tier <= unlockedTier;
          const cw = td.grand ? 302 : 236;
          const ch = 266;
          const cy = 108;

          drawSkewPanel(ctx, curX, cy, cw, ch, {
            skew: -0.04,
            topCol: ready ? BS_YELLOW_TOP : claimed ? '#2c406b' : td.grand ? '#a83dff' : '#582ab8',
            botCol: ready ? BS_YELLOW_BOT : claimed ? '#192542' : td.grand ? '#5d12b5' : '#321478',
            lipCol: ready ? BS_YELLOW_LIP : '#12082e',
            lipH: 8,
            borderW: 4.8,
            radius: 14,
            bevel: 8,
            glowCol: ready ? '#ffe938' : td.grand && !claimed ? '#df8cff' : undefined,
            glowW: ready ? 10 : 5,
          });

          drawSkewBadge(
            ctx,
            `Lv.${td.tier}`,
            curX + cw * 0.5,
            cy,
            78,
            38,
            ready || td.grand ? BS_YELLOW_TOP : '#b88cff',
            ready || td.grand ? BS_YELLOW_BOT : '#6c3fd1',
            '#2a1170',
            23,
            -0.08,
          );

          if (td.heroId) {
            drawHeroAvatarCard(ctx, td.heroId, curX + 24, cy + 26, cw - 48, ch - 88, {
              topCol: td.heroId === 'lion_king' ? BS_YELLOW_TOP : '#cf66ff',
              botCol: td.heroId === 'lion_king' ? BS_YELLOW_BOT : '#6d17c9',
              lipH: 4,
              borderW: 3.8,
              skew: -0.03,
              portraitScale: 0.94,
            });
            drawSkewBadge(
              ctx,
              HERO_SPECS[td.heroId].rarityLabel,
              curX + cw - 56,
              cy + 40,
              76,
              30,
              BS_PURPLE_TOP,
              BS_PURPLE_BOT,
              BS_PURPLE_LIP,
              19,
              -0.12,
            );
          } else {
            const ic: BrawlIconId =
              td.kind === 'chest'
                ? 'star_chest'
                : td.kind === 'gems'
                  ? 'gem'
                  : td.kind === 'cards'
                    ? 'energy_cards'
                    : 'coin';
            drawBrawlIcon(ctx, ic, curX + cw * 0.5, cy + 108, 124);
          }

          const heroAlreadyOwned = !!(td.heroId && save.heroes[td.heroId]?.unlocked && !claimed);
          const itemLabel = heroAlreadyOwned ? '已拥有 → 能量卡 ×24' : td.label;
          drawBrawlText(ctx, itemLabel, curX + cw * 0.5, cy + 198, {
            size: 21,
            color: heroAlreadyOwned ? '#ffe94a' : '#ffffff',
            strokeW: 6,
            maxWidth: cw - 24,
          });

          if (claimed) {
            drawSkewPanel(ctx, curX + cw * 0.5 - 76, cy + 220, 152, 36, {
              skew: -0.14,
              chamfer: 6,
              topCol: '#2d7548',
              botCol: '#1a4a2d',
              lipCol: '#0d2918',
              lipH: 3,
              borderW: 3.4,
              chisel: false,
            });
            drawVectorCheck(ctx, curX + cw * 0.5 - 46, cy + 238, 18, '#8effa4');
            drawBrawlText(ctx, '已领取', curX + cw * 0.5 + 14, cy + 238, { size: 20, color: '#d9ffe2' });
          } else if (ready) {
            drawSkewBadge(
              ctx,
              '点击领取!',
              curX + cw * 0.5,
              cy + 238,
              182,
              40,
              BS_GREEN_TOP,
              BS_GREEN_BOT,
              BS_GREEN_LIP,
              23,
            );
          } else {
            drawBrawlText(ctx, `累计满 ${td.tier * PASS_TOKENS_PER_TIER} 奖章`, curX + cw * 0.5, cy + 238, {
              size: 19,
              color: '#c9dbff',
              strokeW: 5,
            });
          }

          curX += cw + 14;
        }

        // 在卡片循环之后绘制左右翻页按钮，确保右侧翻页键 100% 置于顶层且留足安全间距绝不被遮挡！
        if (startIdx > 0) {
          drawSkewPanel(ctx, 14, 198, 44, 86, {
            skew: -0.08,
            topCol: BS_YELLOW_TOP,
            botCol: BS_YELLOW_BOT,
            lipCol: BS_YELLOW_LIP,
            lipH: 5,
            borderW: 3.8,
            radius: 9,
            chisel: false,
          });
          drawVectorChevron(ctx, 36, 241, 22, 'left', '#ffffff');
        }
        if (startIdx < maxOff) {
          drawSkewPanel(ctx, 1436, 198, 44, 86, {
            skew: -0.08,
            topCol: BS_YELLOW_TOP,
            botCol: BS_YELLOW_BOT,
            lipCol: BS_YELLOW_LIP,
            lipH: 5,
            borderW: 3.8,
            radius: 9,
            chisel: false,
          });
          drawVectorChevron(ctx, 1458, 241, 22, 'right', '#ffffff');
        }
        void curLv;
        void passReady;
      },
      { scale: 1 - pPress * 0.02, offsetY: pPress * 3 },
    );

    this.qQuestHead.place(L, vp, 34, 502, 560, 98, 0, 0.5, 'qHeadB3v4', ctx => {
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

    // 下半屏：2×2 每日与赛季悬赏任务大卡（可领取=亮黄绿发光按钮 vs 未完成=深海凹槽预览，一目了然！）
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
        `qB3v4_${i}|${cur}|${goal}|${ready}`,
        ctx => {
          drawSkewPanel(ctx, 10, 8, 730, 166, {
            skew: -0.05,
            topCol: ready ? '#219bff' : '#4a259e',
            botCol: ready ? '#0e5bc7' : '#2a1163',
            lipCol: ready ? '#073275' : '#150738',
            lipH: 8,
            borderW: 5.0,
            radius: 14,
            bevel: 8,
            glowCol: ready ? '#ffe938' : undefined,
          });

          drawBrawlIcon(ctx, QUEST_ICONS[i % QUEST_ICONS.length], 98, 90, 138);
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

          drawSkewPanel(ctx, 560, 34, 158, 112, {
            skew: -0.08,
            topCol: ready ? BS_YELLOW_TOP : '#202b52',
            botCol: ready ? BS_YELLOW_BOT : '#131a36',
            lipCol: ready ? BS_YELLOW_LIP : '#090d1f',
            lipH: ready ? 7 : 4,
            borderW: 4.5,
            radius: 12,
            bevel: ready ? 7 : 0,
            chisel: ready,
          });
          if (ready) {
            drawBrawlText(ctx, '点击领取!', 639, 68, {
              size: 27,
              color: '#ffffff',
              strokeW: 7.5,
            });
            drawBrawlText(ctx, `+${def.rewardTokens}章 +${def.rewardCoins}币`, 639, 110, {
              size: 20,
              color: '#fff6c2',
              strokeW: 5.5,
              maxWidth: 142,
            });
          } else {
            drawBrawlText(ctx, `+${def.rewardTokens}奖章`, 639, 66, {
              size: 24,
              color: '#cfdcf7',
              strokeW: 6,
            });
            drawBrawlText(ctx, `+${def.rewardCoins}金币`, 639, 108, {
              size: 22,
              color: '#ffe885',
              strokeW: 5.5,
            });
          }
        },
        { scale: 1 - qPress * 0.04, offsetY: qPress * 4 },
      );
    }
  }

  // ================================================================ B4 三连点爆裂开箱演出页（防吞箱 + 逐件弹入战利品仪式感）
  private drawChestB4(
    save: SaveData,
    dt: number,
    time: number,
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

    if (opened) {
      this.chestRevealAge += Math.min(0.05, Math.max(0, dt));
    } else {
      this.chestRevealAge = 0;
    }

    this.qChestConfettiL.place(L, vp, -10, 40, 340, 290, 0, 0, 'cfL', ctx => {
      drawBrawlFx(ctx, 'loot_confetti', 170, 145, 310, 260, -0.22);
    });
    this.qChestConfettiR.place(L, vp, 1210, 520, 340, 290, 1, 1, 'cfR', ctx => {
      drawBrawlFx(ctx, 'loot_confetti', 170, 145, 310, 260, 0.35);
    });

    // 仅在开箱结算完成后才展示左上返回按钮，彻底杜绝扣费后未开箱误触丢失！
    if (opened) {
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
        'chestBackB4v4',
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
          drawVectorChevron(ctx, 40, 32, 22, 'left', '#ffffff');
          drawBrawlText(ctx, '返回大厅', 118, 32, { size: 26, color: '#ffffff', strokeW: 7 });
        },
        { scale: 1 - bPress * 0.05 },
      );
    }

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
      `chRibB4v4|${opened}|${vTier}|${tapsLeft}|${res?.tierLabel ?? ''}`,
      ctx => {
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

        const topC = vTier === 'epic' ? '#ffb82e' : vTier === 'rare' ? '#9c3dff' : '#268dff';
        const botC = vTier === 'epic' ? '#d45a08' : vTier === 'rare' ? '#5412b5' : '#124fb5';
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
              ? '史诗金箱跃迁!'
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
        const subTxt = opened
          ? '战利品已自动入库!'
          : `点击屏幕任意处猛敲宝箱跃迁品阶! (剩余敲击 ${tapsLeft} 次)`;
        drawBrawlText(ctx, subTxt, 520, 128, {
          size: 26,
          color: '#ffffff',
          strokeW: 7,
        });
      },
    );

    if (opened && res) {
      const pop = Math.max(0.1, this.chestPopSp.step(1, dt));
      const hSpec = HERO_SPECS[res.heroId];
      const lootStep = Math.min(3, Math.floor(this.chestRevealAge / 0.14));

      this.qChestHeroCard.place(
        L,
        vp,
        48,
        228,
        420,
        466,
        0,
        0.5,
        `chHeroB4v4|${res.heroId}|${res.unlockedNew}`,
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
          drawBrawlText(ctx, res.unlockedNew ? '解锁全新英雄!' : '英雄碎片突破!', 218, 86, {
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

      // 右侧三联战利品按时间阶梯依次弹入揭示！
      this.qChestLootStack.place(
        L,
        vp,
        1066,
        278,
        444,
        476,
        1,
        0.5,
        `chLootB4v4|${res.cardsAdded}|${res.coinsAdded}|${res.gemsAdded}|${lootStep}`,
        ctx => {
          if (lootStep >= 1) {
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
          }

          if (lootStep >= 2) {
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
          }

          if (lootStep >= 3) {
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
          }
        },
        { scale: pop },
      );

      const clPress = this.chestClaimSp.step(0, dt);
      const agPress = this.chestAgainSp.step(0, dt);
      const sweepCycle = (time * 0.45) % 1;
      const sweepPhase = sweepCycle < 0.36 ? sweepCycle / 0.36 : 0;

      this.qChestClaimBtn.place(
        L,
        vp,
        208,
        862,
        506,
        146,
        0.5,
        1,
        `chClaimB4v4|${Math.round(sweepPhase * 16)}`,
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
          if (sweepPhase > 0) drawSweepSheen(ctx, 14, 10, 478, 112, sweepPhase, -0.16, 0.32);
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
            : save.gems >= CHEST_GEM_COST
              ? `再开一箱 (${CHEST_GEM_COST}宝石)`
              : '返回大厅';
      this.qChestAgainBtn.place(
        L,
        vp,
        754,
        862,
        566,
        146,
        0.5,
        1,
        `chAgainB4v4|${againTxt}`,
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

  // ================================================================ B5 联机对战大厅（1v1 匹配 + 4 位房号建房与数字键盘进房）
  private drawOnlineB5(save: SaveData, dt: number, time: number): void {
    const L = this.L;
    const vp = this.vp;
    this.drawSubBackdropScrim('#2284f2', '#0d3e9e');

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
      'topBackBv4',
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
        drawVectorChevron(ctx, 44, 33, 24, 'left', '#ffffff');
        drawBrawlText(ctx, '返回大厅', 130, 33, {
          size: 28,
          color: '#ffffff',
          strokeW: 7.5,
        });
      },
      { scale: 1 - bPress * 0.05, offsetY: bPress * 4 },
    );

    this.qPageTitle.place(L, vp, 266, 12, 472, 80, 0, 0, 'titleOnlineB5v19', ctx => {
      drawBrawlIcon(ctx, 'swords', 48, 42, 62);
      drawBrawlText(ctx, '联机实时竞技', 262, 42, {
        size: 42,
        color: '#ffffff',
        botColor: '#e3f2ff',
        strokeW: 10.5,
        shadowY: 5,
      });
    });

    this.onlineView?.draw(vp, save, dt, time);
  }

  dispose(): void {
    for (const q of this.allQuads()) q.dispose();
    this.onlineView?.dispose();
    this.flyFx.dispose();
  }
}
