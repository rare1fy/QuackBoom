// 《嘎嘎乱炸》A1 荒野乱斗（Brawl Stars）1536×1024 像素级对位主界面与 B1-B4 商业化子系统（WormLobby）
// - 零系统 Emoji：全量采用高精体素/矢量游戏图标（stat_heart / stat_burst / upg_arrow / sound_on / m_* 词条图标 / logo_gaga）
// - 动态商业反馈：Bezier 飞币/飞钻/飞奖章粒子轨迹、顶栏滚字跳动、主按钮斜切扫光、老虎机三转轮逐列锁定与真实 15 阶战令轨道
import {
  BOSS_STAGE_IDS,
  CAMPAIGN_STAGES,
  CHEST_COIN_COST,
  DAILY_WIN_CHEST_GOAL,
  HERO_IDS,
  HERO_SPECS,
  PASS_TIERS,
  PASS_TOKENS_PER_TIER,
  QUEST_DEFS,
  canUpgradeHero,
  currentUnlockedPassTier,
  getStageSpec,
  getTodayBrawlWins,
  getTodayDailyWins,
  hasAnyHeroRecruitable,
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
import {
  EMOTE_IDS,
  EMOTE_SPECS,
  GRAVE_IDS,
  GRAVE_SPECS,
  STARR_TIERS,
  STARR_TIER_ORDER,
  type CosmeticRarity,
  type EmoteId,
  type GraveId,
} from '../../core/worm/cosmetics';
import { MUTATOR_IDS, type MutatorId, type WeaponId } from '../../core/worm/data';
import { getMapDims, getMapSpec } from '../../core/worm/maps';
import { BIOME_NAME, MUTATOR_TEXT, WEAPON_TEXT } from '../../core/worm/names';
import {
  LOADOUT_PRIMARY_POOL,
  LOADOUT_UTILITY_POOL,
  RANK_TIER_ORDER,
  RANK_TIERS,
  getDailyRankedMaps,
  getDailyRotationRule,
  getRankInfo,
  sanitizeLoadout,
  todayDayKey,
} from '../../core/worm/ranked';
import type { LeaderboardEntry, OnlineQueueMode } from '../../core/net/protocol';
import { ACTOR_ROUND, cycleActorRoundMode, cycleRenderLook, getActorRoundLabel, RENDER_LOOK } from '../look/pbr';
import { PERF } from '../look/perf';
import type { UiLayer } from '../ui3d/layer';
import { Spring } from '../ui3d/vox';
import {
  BS_BLUE_BOT,
  BS_BLUE_LIP,
  BS_BLUE_TOP,
  BS_CORAL_BOT,
  BS_CORAL_LIP,
  BS_CORAL_TOP,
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
  BS_TEAL_INK,
  BS_WHITE_BOT,
  BS_WHITE_LIP,
  BS_WHITE_TOP,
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
  drawBrawlEmoteIcon,
  drawBrawlFx,
  drawBrawlIcon,
  drawBrawlProgressBar,
  drawBrawlText,
  drawCircleCountBadge,
  drawEmptyBrawlStar,
  drawGraveIcon,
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
  onUnlockCosmeticAd?: (kind: 'hero' | 'emote' | 'grave', id: string) => void;
  onEquipEmote?: (emoteId: EmoteId, slotIdx: number) => void;
  onSelectGrave?: (graveId: GraveId) => void;
  onPreviewGrave?: (graveId: GraveId) => void;
  onUnlockGraveCoin?: (graveId: GraveId) => void;
  onUnlockEmoteCoin?: (emoteId: EmoteId) => void;
  onTrialEmoteAd?: () => void;
  onDailyAdChest?: () => void;
  onQuickMatch?: () => void;
  onStartRankedQueue?: (mode: OnlineQueueMode) => void;
  onSetLoadout?: (primary: WeaponId, utility: WeaponId) => void;
  onSetPrimaryMode?: (mode: OnlineQueueMode) => void;
  onOpenLeaderboard?: () => void;
  getLeaderboard?: () => LeaderboardEntry[];
  onOpenFriendRoom?: () => void;
  onClaimJourney?: () => boolean | void;
  onClaimQuest?: (qid: QuestId) => boolean | void;
  onClaimPassChest?: () => boolean | void;
  onBeginChestSession?: () => boolean;
  onTapChest?: () => void;
  onHeroEmote?: (emoteId?: EmoteId) => void;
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

export type WardrobeTab = 'skins' | 'emotes' | 'graves';

export class WormLobby {
  mode: LobbySubScreen = 'home';
  inspectHeroId: HeroId = 'snowball';
  wardrobeTab: WardrobeTab = 'emotes';
  selectedWheelSlot = 0;
  inspectEmoteId: EmoteId = 'laugh';
  inspectGraveId: GraveId = 'classic';
  wardrobeBubbleEmote: EmoteId | null = null;
  wardrobeBubbleTimer = 0;
  chestOddsOpen = false;
  loadoutModalOpen = false;
  rankModalOpen = false;
  rolledMutators: MutatorId[] = ['twin', 'roast', 'swap'];

  private vp: UiViewport = makeUiViewport(1536, 1024);
  private actions: LobbyActions;
  private flyFx: UiFlyOverlay;

  // 子页面深海柔化暗幕与品牌 Logo
  private qSubScrim: BrawlQuad;
  private qBrandLogo: BrawlQuad;

  // 共享顶栏与导航组件
  private qJourney: BrawlQuad;
  private qDailyWins: BrawlQuad;
  private qAudioBtn: BrawlQuad;
  private qCoins: BrawlQuad;
  private qGems: BrawlQuad;
  private qGallery: BrawlQuad;
  private qRoundBtn: BrawlQuad;
  private qLookBtn: BrawlQuad;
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
  private qTrialEmoteBtn: BrawlQuad;
  private qQuickFriendBtn: BrawlQuad;
  private qQuickPveBtn: BrawlQuad;
  private qRankBadge: BrawlQuad;
  private qLoadoutBar: BrawlQuad;
  private qModeSwitchBtn: BrawlQuad;
  private qLoadoutModal: BrawlQuad;
  private qRankModal: BrawlQuad;

  // B1 个性装扮厅组件（三页签：鸭鹅外观 | 嘲讽表情 | 阵亡墓碑 · 0 数值养成）
  private qBrLeftTop: BrawlQuad;
  private qBrLeftBot: BrawlQuad;
  private qBrDossier: BrawlQuad;
  private qBrCards: BrawlQuad[] = [];
  private qBrBack: BrawlQuad;
  private qBrEquip: BrawlQuad;
  private qBrUpgrade: BrawlQuad;
  private qWardrobeTabs: [BrawlQuad, BrawlQuad, BrawlQuad];
  private qWheelBar: BrawlQuad;
  private qEmoteCards: BrawlQuad[] = [];
  private qGraveCards: BrawlQuad[] = [];
  private qWardrobeBubble: BrawlQuad;
  private qPreviewTauntBtn: BrawlQuad;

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

  // B4 Supercell 4 击星徽箱演出页组件（含 i 概率公示弹窗与每日广告加赠）
  private qChestConfettiL: BrawlQuad;
  private qChestConfettiR: BrawlQuad;
  private qChestRibbon: BrawlQuad;
  private qChestHeroCard: BrawlQuad;
  private qChestLootStack: BrawlQuad;
  private qChestClaimBtn: BrawlQuad;
  private qChestAgainBtn: BrawlQuad;
  private qChestOddsBtn: BrawlQuad;
  private qChestOddsModal: BrawlQuad;
  private qChestAdBtn: BrawlQuad;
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
  private lookSp = new Spring(340, 18);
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
    this.qDailyWins = new BrawlQuad(host, 24);
    this.qAudioBtn = new BrawlQuad(host, 25);
    this.qCoins = new BrawlQuad(host, 24);
    this.qGems = new BrawlQuad(host, 24);
    this.qGallery = new BrawlQuad(host, 24);
    this.qRoundBtn = new BrawlQuad(host, 25);
    this.qLookBtn = new BrawlQuad(host, 25);
    this.qTopBack = new BrawlQuad(host, 26);
    this.qPageTitle = new BrawlQuad(host, 25);

    this.qSides = [new BrawlQuad(host, 24), new BrawlQuad(host, 24), new BrawlQuad(host, 24)];
    this.qHeroPlate = new BrawlQuad(host, 24);
    this.qHeroPrev = new BrawlQuad(host, 25);
    this.qHeroNext = new BrawlQuad(host, 25);
    this.qEventMini = new BrawlQuad(host, 25);
    this.qPlayBig = new BrawlQuad(host, 26);
    this.qOnlineHomeBtn = new BrawlQuad(host, 25);
    this.qTrialEmoteBtn = new BrawlQuad(host, 26);
    this.qQuickFriendBtn = new BrawlQuad(host, 25);
    this.qQuickPveBtn = new BrawlQuad(host, 25);
    this.qRankBadge = new BrawlQuad(host, 25);
    this.qLoadoutBar = new BrawlQuad(host, 25);
    this.qModeSwitchBtn = new BrawlQuad(host, 26);
    this.qLoadoutModal = new BrawlQuad(host, 34);
    this.qRankModal = new BrawlQuad(host, 34);

    this.qBrLeftTop = new BrawlQuad(host, 24);
    this.qBrLeftBot = new BrawlQuad(host, 24);
    this.qBrDossier = new BrawlQuad(host, 24);
    for (let i = 0; i < HERO_IDS.length; i++) {
      this.qBrCards.push(new BrawlQuad(host, 25));
    }
    this.qBrBack = new BrawlQuad(host, 26);
    this.qBrEquip = new BrawlQuad(host, 26);
    this.qBrUpgrade = new BrawlQuad(host, 26);
    this.qWardrobeTabs = [new BrawlQuad(host, 26), new BrawlQuad(host, 26), new BrawlQuad(host, 26)];
    this.qWheelBar = new BrawlQuad(host, 25);
    for (let i = 0; i < EMOTE_IDS.length; i++) {
      this.qEmoteCards.push(new BrawlQuad(host, 25));
    }
    for (let i = 0; i < GRAVE_IDS.length; i++) {
      this.qGraveCards.push(new BrawlQuad(host, 25));
    }
    this.qWardrobeBubble = new BrawlQuad(host, 27);
    this.qPreviewTauntBtn = new BrawlQuad(host, 26);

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
    this.qChestOddsBtn = new BrawlQuad(host, 28);
    this.qChestOddsModal = new BrawlQuad(host, 30);
    this.qChestAdBtn = new BrawlQuad(host, 27);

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
      this.qDailyWins,
      this.qAudioBtn,
      this.qCoins,
      this.qGems,
      this.qGallery,
      this.qRoundBtn,
      this.qLookBtn,
      this.qTopBack,
      this.qPageTitle,
      ...this.qSides,
      this.qHeroPlate,
      this.qHeroPrev,
      this.qHeroNext,
      this.qEventMini,
      this.qPlayBig,
      this.qOnlineHomeBtn,
      this.qTrialEmoteBtn,
      this.qQuickFriendBtn,
      this.qQuickPveBtn,
      this.qRankBadge,
      this.qLoadoutBar,
      this.qModeSwitchBtn,
      this.qLoadoutModal,
      this.qRankModal,
      this.qBrLeftTop,
      this.qBrLeftBot,
      this.qBrDossier,
      ...this.qBrCards,
      this.qBrBack,
      this.qBrEquip,
      this.qBrUpgrade,
      ...this.qWardrobeTabs,
      this.qWheelBar,
      ...this.qEmoteCards,
      ...this.qGraveCards,
      this.qWardrobeBubble,
      this.qPreviewTauntBtn,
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
      this.qChestOddsBtn,
      this.qChestOddsModal,
      this.qChestAdBtn,
    ];
  }

  setMode(m: LobbySubScreen): void {
    this.mode = m;
    this.draggingHero = false;
    this.dragPid = null;
    this.loadoutModalOpen = false;
    this.rankModalOpen = false;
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

    if ((this.mode === 'home' || this.mode === 'brawlers') && this.qLookBtn.hit(x, y, 6)) {
      this.lookSp.kick(14);
      cycleRenderLook();
      this.actions.onHeroEmote?.();
      return true;
    }

    if ((this.mode === 'home' || this.mode === 'brawlers') && this.qRoundBtn.hit(x, y, 6)) {
      this.roundSp.kick(14);
      cycleActorRoundMode();
      this.actions.onHeroEmote?.();
      return true;
    }

    if (this.mode === 'home') {
      // 顶层弹窗优先拦截点击：备战自定义抽屉 & 天梯榜弹窗
      if (this.loadoutModalOpen) {
        if (this.qLoadoutModal.hit(x, y, 2)) {
          const lx = ((x - (this.qLoadoutModal.cx - this.qLoadoutModal.w * 0.5)) / Math.max(1, this.qLoadoutModal.w)) * 1000;
          const ly = ((y - (this.qLoadoutModal.cy - this.qLoadoutModal.h * 0.5)) / Math.max(1, this.qLoadoutModal.h)) * 720;
          const [curP, curU] = sanitizeLoadout(save.loadoutPrimary, save.loadoutUtility);
          // 右上关闭钮或底部完成按钮
          if ((lx >= 904 && ly <= 88) || (lx >= 728 && ly >= 624)) {
            this.loadoutModalOpen = false;
            return true;
          }
          // 第 1 行主武器（4 选 1，x: 42..958, y: 128..338）
          if (ly >= 122 && ly <= 342 && lx >= 38 && lx <= 962) {
            const idx = Math.floor((lx - 42) / 232);
            if (idx >= 0 && idx < LOADOUT_PRIMARY_POOL.length) {
              this.actions.onSetLoadout?.(LOADOUT_PRIMARY_POOL[idx], curU);
              return true;
            }
          }
          // 第 2 行位移/工事辅具（6 选 1，x: 42..958, y: 400..596）
          if (ly >= 396 && ly <= 602 && lx >= 38 && lx <= 962) {
            const idx = Math.floor((lx - 42) / 154);
            if (idx >= 0 && idx < LOADOUT_UTILITY_POOL.length) {
              this.actions.onSetLoadout?.(curP, LOADOUT_UTILITY_POOL[idx]);
              return true;
            }
          }
          return true;
        }
        this.loadoutModalOpen = false;
        return true;
      }

      if (this.rankModalOpen) {
        if (this.qRankModal.hit(x, y, 2)) {
          const lx = ((x - (this.qRankModal.cx - this.qRankModal.w * 0.5)) / Math.max(1, this.qRankModal.w)) * 1020;
          const ly = ((y - (this.qRankModal.cy - this.qRankModal.h * 0.5)) / Math.max(1, this.qRankModal.h)) * 756;
          if ((lx >= 924 && ly <= 88) || (lx >= 746 && ly >= 664)) {
            this.rankModalOpen = false;
          }
          return true;
        }
        this.rankModalOpen = false;
        return true;
      }

      if (this.qRankBadge.hit(x, y, 4)) {
        this.rankModalOpen = true;
        this.actions.onOpenLeaderboard?.();
        return true;
      }
      if (this.qLoadoutBar.hit(x, y, 4)) {
        this.loadoutModalOpen = true;
        return true;
      }
      if (this.qModeSwitchBtn.hit(x, y, 4)) {
        const nextMode: OnlineQueueMode = save.lobbyPrimaryMode === 'rotate' ? 'ranked' : 'rotate';
        this.actions.onSetPrimaryMode?.(nextMode);
        return true;
      }
      if (this.qDailyWins.hit(x, y, 4)) {
        if (save.chests > 0 && this.actions.onBeginChestSession?.()) {
          this.setMode('chest');
        } else {
          this.setMode('quests');
        }
        return true;
      }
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
        this.inspectGraveId = save.equippedGrave;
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
        } else {
          this.actions.onDailyAdChest?.();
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
        this.inspectGraveId = save.equippedGrave;
        this.setMode('brawlers');
        return true;
      }
      if (this.qTrialEmoteBtn.hit(x, y, 6)) {
        this.actions.onTrialEmoteAd?.();
        return true;
      }
      if (this.qQuickFriendBtn.hit(x, y, 4)) {
        this.onlineHomeSp.kick(12);
        this.setMode('online');
        this.actions.onOpenFriendRoom?.();
        return true;
      }
      if (this.qQuickPveBtn.hit(x, y, 4)) {
        this.evMiniSp.kick(12);
        this.setMode('events');
        return true;
      }
      if (this.qEventMini.hit(x, y)) {
        this.evMiniSp.kick(12);
        const targetMode: OnlineQueueMode = save.lobbyPrimaryMode === 'rotate' ? 'rotate' : 'ranked';
        this.onlineView?.setQueueMode(targetMode);
        this.setMode('online');
        this.actions.onOpenOnline?.();
        return true;
      }
      if (this.qPlayBig.hit(x, y)) {
        this.playSp.kick(14);
        const targetMode: OnlineQueueMode = save.lobbyPrimaryMode === 'rotate' ? 'rotate' : 'ranked';
        if (this.actions.onStartRankedQueue) {
          this.onlineView?.setQueueMode(targetMode);
          this.setMode('online');
          this.actions.onStartRankedQueue(targetMode);
        } else if (this.actions.onQuickMatch) {
          this.setMode('online');
          this.actions.onQuickMatch();
        } else {
          this.actions.onStartBattle?.();
        }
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
      if (this.qPreviewTauntBtn.hit(x, y, 6)) {
        const em = this.wardrobeTab === 'emotes' ? this.inspectEmoteId : save.equippedEmotes[0] ?? 'laugh';
        this.wardrobeBubbleEmote = em;
        this.wardrobeBubbleTimer = 2.0;
        this.actions.onHeroEmote?.(em);
        return true;
      }
      const tabs: WardrobeTab[] = ['skins', 'emotes', 'graves'];
      for (let ti = 0; ti < 3; ti++) {
        if (this.qWardrobeTabs[ti].hit(x, y, 4)) {
          this.wardrobeTab = tabs[ti];
          return true;
        }
      }

      if (this.wardrobeTab === 'emotes') {
        if (this.qWheelBar.hit(x, y, 2)) {
          const relX = (x - (this.qWheelBar.cx - this.qWheelBar.w * 0.5)) / Math.max(1, this.qWheelBar.w);
          const slot = Math.max(0, Math.min(3, Math.floor(relX * 4)));
          this.selectedWheelSlot = slot;
          const em = save.equippedEmotes[slot];
          if (em) {
            this.inspectEmoteId = em;
            this.wardrobeBubbleEmote = em;
            this.wardrobeBubbleTimer = 2.0;
            this.actions.onHeroEmote?.(em);
          }
          return true;
        }
        for (let i = 0; i < EMOTE_IDS.length; i++) {
          if (this.qEmoteCards[i].hit(x, y, 2)) {
            const eid = EMOTE_IDS[i];
            this.inspectEmoteId = eid;
            this.wardrobeBubbleEmote = eid;
            this.wardrobeBubbleTimer = 2.0;
            this.actions.onHeroEmote?.(eid);
            if (save.unlockedEmotes[eid]) {
              this.actions.onEquipEmote?.(eid, this.selectedWheelSlot);
            } else if (EMOTE_SPECS[eid].adUnlockNeed > 0) {
              this.actions.onUnlockCosmeticAd?.('emote', eid);
            } else if (EMOTE_SPECS[eid].coinCost > 0 && save.coins >= EMOTE_SPECS[eid].coinCost) {
              this.actions.onUnlockEmoteCoin?.(eid);
            }
            return true;
          }
        }
      } else if (this.wardrobeTab === 'graves') {
        for (let i = 0; i < GRAVE_IDS.length; i++) {
          if (this.qGraveCards[i].hit(x, y, 2)) {
            const gid = GRAVE_IDS[i];
            this.inspectGraveId = gid;
            this.actions.onPreviewGrave?.(gid);
            if (save.unlockedGraves[gid]) {
              this.actions.onSelectGrave?.(gid);
            } else if (GRAVE_SPECS[gid].adUnlockNeed > 0) {
              this.actions.onUnlockCosmeticAd?.('grave', gid);
            } else if (GRAVE_SPECS[gid].coinCost > 0 && save.coins >= GRAVE_SPECS[gid].coinCost) {
              this.actions.onUnlockGraveCoin?.(gid);
            }
            return true;
          }
        }
      } else {
        // 鸭鹅外观页签（纯公平外观，0 数值养成！）
        for (let i = 0; i < HERO_IDS.length; i++) {
          if (this.qBrCards[i].hit(x, y, 2)) {
            const hid = HERO_IDS[i];
            this.inspectHeroId = hid;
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
          const sp = HERO_SPECS[this.inspectHeroId];
          if (!hProg?.unlocked) {
            if (canUpgradeHero(save, this.inspectHeroId)) {
              this.actions.onUpgradeOrUnlockHero?.(this.inspectHeroId);
            } else if ((sp.adUnlockNeed ?? 0) > 0) {
              this.actions.onUnlockCosmeticAd?.('hero', this.inspectHeroId);
            }
          }
          return true;
        }
      }

      if (x < this.vp.w * 0.42) {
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
            this.spawnRewardFly('coin', 560, 260, 6);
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
      if (this.chestOddsOpen) {
        this.chestOddsOpen = false;
        return true;
      }
      if (this.qChestOddsBtn.hit(x, y, 8)) {
        this.chestOddsOpen = true;
        return true;
      }
      if (!chestOpened) {
        // Supercell 4 击星徽箱：未开完前全屏点击敲箱升阶/胀大，绝不吞箱！
        this.actions.onTapChest?.();
        return true;
      }
      if (this.qTopBack.hit(x, y) || this.qChestClaimBtn.hit(x, y)) {
        this.chestClaimSp.kick(12);
        this.spawnRewardFly('coin', 1240, 540, 8);
        this.setMode('home');
        return true;
      }
      if (this.qChestAdBtn.hit(x, y, 4)) {
        this.actions.onDailyAdChest?.();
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
    const idx = Math.max(
      0,
      BOSS_STAGE_IDS.indexOf(save.selectedBossStage as (typeof BOSS_STAGE_IDS)[number]),
    );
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
      maxTaps?: number;
      lastUpgraded?: boolean;
      visualTier: CosmeticRarity;
      result: ChestRewardResult | null;
    },
  ): void {
    if (this.mode === 'hidden') return;
    this.hideAllQuads();
    if (this.wardrobeBubbleTimer > 0) {
      this.wardrobeBubbleTimer = Math.max(0, this.wardrobeBubbleTimer - Math.min(0.05, Math.max(0, dt)));
      if (this.wardrobeBubbleTimer <= 0) this.wardrobeBubbleEmote = null;
    }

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

  private drawLookPresetPill(dx: number, dy: number, ax: number, ay: number, dt: number): void {
    const lPress = this.lookSp.step(0, dt);
    const preset = RENDER_LOOK.preset;
    const [topCol, botCol, lipCol] = preset.pillColors;
    const label = `画风: ${preset.label}`;
    this.qLookBtn.place(
      this.L,
      this.vp,
      dx,
      dy,
      248,
      56,
      ax,
      ay,
      `lookPill|${preset.id}`,
      ctx => {
        drawSkewPanel(ctx, 8, 5, 232, 44, {
          skew: -0.16,
          topCol,
          botCol,
          lipCol,
          lipH: 5,
          borderW: 4.0,
          radius: 9,
          chisel: false,
        });
        drawBrawlText(ctx, label, 110, 27, {
          size: 20,
          color: '#ffffff',
          strokeW: 5.5,
          maxWidth: 180,
        });
        drawVectorChevron(ctx, 216, 27, 15, 'right', '#ffe94a');
      },
      { scale: 1 - lPress * 0.05 },
    );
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

  /** 子页面热带碧海晴空渐变底板（S2 热浪海岛街机清爽青蓝渐变 + 斜向阳光亮带） */
  private drawSubBackdropScrim(topHex = '#19bfd2', botHex = '#09495e'): void {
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
      `s2Bg|${topHex}|${fullW}x${fullH}`,
      (ctx, dw, dh) => {
        const g = ctx.createLinearGradient(0, 0, 0, dh);
        g.addColorStop(0, topHex);
        g.addColorStop(0.55, '#0f829c');
        g.addColorStop(1, botHex);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, dw, dh);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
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

  // ================================================================ A1 主界面（S2 热浪海岛街机清爽模切贴纸风）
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
      `jS2v1|${save.captainId}|${save.trophies}|${nextJ.id}|${!!claimJ}`,
      ctx => {
        drawSkewPanel(ctx, 20, 18, 636, 118, {
          skew: -0.22,
          chamfer: 12,
          topCol: BS_WHITE_TOP,
          botCol: BS_WHITE_BOT,
          lipCol: BS_WHITE_LIP,
          lipH: 11,
          borderW: 5.0,
          sheen: false,
          glowCol: claimJ ? '#ffe429' : undefined,
        });

        drawA1CommanderAvatar(ctx, 32, 14, 132, 116, save.captainId);

        const midX = 190;
        const commanderTitle =
          save.captainId === 'snowball' ? '雪球指挥官' : `${HERO_SPECS[save.captainId].name}`;
        drawBrawlText(ctx, commanderTitle, midX, 46, {
          size: 32,
          align: 'left',
          color: BS_TEAL_INK,
          strokeW: 0,
          shadowY: 0,
        });
        drawBrawlIcon(ctx, 'trophy', midX + 24, 90, 52);
        drawBrawlText(ctx, save.trophies.toLocaleString(), midX + 56, 91, {
          size: 40,
          align: 'left',
          color: BS_TEAL_INK,
          strokeW: 0,
          shadowY: 0,
        });
        drawBrawlProgressBar(ctx, midX - 4, 116, 220, 15, jRatio, BS_YELLOW_TOP, BS_YELLOW_BOT, -0.22);

        ctx.save();
        ctx.strokeStyle = 'rgba(8, 52, 66, 0.28)';
        ctx.lineWidth = 3.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(443, 34);
        ctx.lineTo(421, 126);
        ctx.stroke();
        ctx.restore();

        const rx = 442;
        drawBrawlText(ctx, claimJ ? '可领取!' : '下一档:', rx, 56, {
          size: 22,
          align: 'left',
          color: claimJ ? '#e83b1e' : '#2d6272',
          strokeW: 0,
          shadowY: 0,
        });
        const showChonkerBust = !save.heroes.chonker.unlocked || !!nextJ.heroId || save.trophies <= 1300;
        const shortTitle = nextJ.heroId
          ? HERO_SPECS[nextJ.heroId].name
          : showChonkerBust
            ? '铁锅墩墩'
            : nextJ.title.replace(/\s+/g, '');
        drawBrawlText(ctx, shortTitle, rx - 2, 98, {
          size: 27,
          align: 'left',
          color: BS_TEAL_INK,
          maxWidth: 98,
          strokeW: 0,
          shadowY: 0,
        });

        ctx.save();
        ctx.beginPath();
        ctx.rect(536, 0, 132, 128);
        ctx.clip();
        if (showChonkerBust && (!nextJ.heroId || nextJ.heroId === 'chonker')) {
          drawHeroPortrait(ctx, 'chonker', 598, 76, 112);
        } else if (nextJ.heroId) {
          drawHeroPortrait(ctx, nextJ.heroId, 598, 76, 112);
        } else if (nextJ.emoteId) {
          drawBrawlEmoteIcon(ctx, EMOTE_SPECS[nextJ.emoteId].icon, 598, 80, 88);
        } else if (nextJ.graveId) {
          drawGraveIcon(ctx, nextJ.graveId, 598, 80, 88);
        } else {
          if (nextJ.chests) drawBrawlEmoteIcon(ctx, 'starr_chest', 598, 80, 84);
          else drawBrawlIcon(ctx, 'coin', 598, 80, 80);
        }
        ctx.restore();
      },
      { hitRect: [16, 14, 644, 144] },
    );

    // 1.5 今日 3 胜领星徽箱进度胶囊（S2 纯白卡片 + 珊瑚橙立体厚底 + 深油青利落字效）
    const dailyWins = getTodayDailyWins(save);
    this.qDailyWins.place(
      L,
      vp,
      676,
      20,
      214,
      104,
      0,
      0,
      `dailyWinS2|${dailyWins}|${save.chests}`,
      ctx => {
        drawSkewPanel(ctx, 8, 12, 198, 76, {
          skew: -0.18,
          topCol: BS_WHITE_TOP,
          botCol: BS_WHITE_BOT,
          lipCol: dailyWins >= DAILY_WIN_CHEST_GOAL ? BS_GREEN_BOT : '#ff5a26',
          lipH: 9,
          borderW: 4.5,
          radius: 11,
          sheen: false,
          glowCol: dailyWins >= DAILY_WIN_CHEST_GOAL ? '#ffe429' : undefined,
        });
        drawBrawlEmoteIcon(ctx, 'starr_chest', 46, 50, 68);
        drawBrawlText(ctx, '今日胜场', 132, 33, {
          size: 20,
          color: BS_TEAL_INK,
          strokeW: 0,
          shadowY: 0,
        });
        drawBrawlText(ctx, `${dailyWins}/${DAILY_WIN_CHEST_GOAL}`, 132, 65, {
          size: 31,
          color: dailyWins >= DAILY_WIN_CHEST_GOAL ? '#28990c' : BS_TEAL_INK,
          strokeW: 0,
          shadowY: 0,
        });
      },
      { hitRect: [6, 10, 202, 84] },
    );

    // 1.6 左上排位段位盾牌 + 天梯榜入口（深海油青底板 + 纯白贴纸边）
    const rank = getRankInfo(save.rankedRp ?? 0);
    const dayKey = todayDayKey();
    const dailyRot = getDailyRotationRule(dayKey);
    const [loadoutP, loadoutU] = sanitizeLoadout(save.loadoutPrimary, save.loadoutUtility);
    this.qRankBadge.place(
      L,
      vp,
      16,
      166,
      322,
      92,
      0,
      0,
      `rankBadgeS2|${rank.rp}|${save.rankedStreak ?? 0}`,
      ctx => {
        drawSkewPanel(ctx, 8, 8, 306, 74, {
          skew: -0.18,
          topCol: BS_NAVY_TOP,
          botCol: BS_NAVY_BOT,
          lipCol: BS_NAVY_LIP,
          lipH: 7,
          borderW: 4.5,
          radius: 10,
          glowCol: rank.tier.colorHex,
          glowW: 3.5,
        });
        // 段位色徽章盾
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(48, 20);
        ctx.lineTo(74, 28);
        ctx.lineTo(70, 56);
        ctx.lineTo(48, 70);
        ctx.lineTo(26, 56);
        ctx.lineTo(22, 28);
        ctx.closePath();
        ctx.fillStyle = rank.tier.colorHex;
        ctx.fill();
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = BS_INK;
        ctx.stroke();
        ctx.restore();
        drawBrawlIcon(ctx, 'trophy', 48, 44, 34);
        drawBrawlText(ctx, rank.fullLabel, 168, 32, {
          size: 22,
          color: '#ffffff',
          strokeW: 6,
          maxWidth: 162,
        });
        drawBrawlText(ctx, `${rank.rp} RP`, 132, 62, {
          size: 22,
          color: '#ffe94a',
          strokeW: 5.8,
        });
        drawSkewBadge(
          ctx,
          '天梯榜',
          248,
          60,
          92,
          28,
          BS_BLUE_TOP,
          BS_BLUE_BOT,
          BS_BLUE_LIP,
          16,
          -0.14,
        );
      },
      { hitRect: [6, 6, 310, 78] },
    );

    // 2. 右上角：静音快捷钮 + 单一金币胶囊 + 图鉴钮 + 模型质感秒切
    this.drawTopCurrenciesA1(save, true, 948, 26, 1, 0, dt);
    this.drawLookPresetPill(928, 96, 1, 0, dt);
    this.drawRoundModePill(1184, 96, 1, 0, dt);

    // 3. 左侧三枚 S2 热浪海岛撞色大钮（珊瑚橙装扮 / 松石青战令 / 热带青柠星徽箱）
    const unlockedCosmetics =
      HERO_IDS.filter(id => save.heroes[id]?.unlocked).length +
      EMOTE_IDS.filter(id => save.unlockedEmotes[id]).length +
      GRAVE_IDS.filter(id => save.unlockedGraves[id]).length;
    const totalCosmetics = HERO_IDS.length + EMOTE_IDS.length + GRAVE_IDS.length;
    const anyHeroRecruit = hasAnyHeroRecruitable(save);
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
        `s0S2v1|${unlockedCosmetics}|${anyHeroRecruit}`,
        ctx => {
          drawSkewPanel(ctx, 20, 32, 264, 116, {
            skew: -0.22,
            topCol: BS_CORAL_TOP,
            botCol: BS_CORAL_BOT,
            lipCol: BS_CORAL_LIP,
            lipH: 11,
            borderW: 5.2,
            radius: 12,
          });
          drawHeroPortrait(ctx, 'squeaky', 84, 86, 114);
          drawBrawlText(ctx, '装扮', 202, 72, {
            size: 40,
            color: '#ffffff',
            strokeW: 8.5,
            shadowY: 4,
          });
          // 1:1 复刻 S2 纯白斜切进度小胶囊 (8/18)
          drawSkewPanel(ctx, 144, 102, 116, 32, {
            skew: -0.22,
            chamfer: 6,
            topCol: '#ffffff',
            botCol: '#edf8fa',
            lipH: 0,
            borderW: 2.8,
            stickerRim: false,
            sheen: false,
            shadowAlpha: 0.14,
          });
          drawBrawlText(ctx, `${unlockedCosmetics}/${totalCosmetics}`, 202, 119, {
            size: 22,
            color: BS_TEAL_INK,
            strokeW: 0,
            shadowY: 0,
          });
          if (anyHeroRecruit) {
            drawSkewBadge(ctx, '可解锁', 214, 28, 124, 40, BS_GREEN_TOP, BS_GREEN_BOT, BS_GREEN_LIP, 24, -0.20);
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
        `s1S2v1|${claimableQuests}`,
        ctx => {
          drawSkewPanel(ctx, 20, 30, 270, 116, {
            skew: -0.22,
            topCol: BS_BLUE_TOP,
            botCol: BS_BLUE_BOT,
            lipCol: BS_BLUE_LIP,
            lipH: 11,
            borderW: 5.2,
            radius: 12,
          });
          drawBrawlIcon(ctx, 'pass_ticket', 82, 88, 114, -0.07);
          drawBrawlText(ctx, '战令', 204, 88, {
            size: 40,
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
      const canDailyAd = !save.dailyAdChestUsed;
      const badgeTxt =
        save.chests > 0
          ? `免费×${save.chests}`
          : canDailyAd
            ? '广告免费领'
            : save.coins >= CHEST_COIN_COST
              ? `${CHEST_COIN_COST}币`
              : '';
      const isFree = save.chests > 0 || canDailyAd;
      this.qSides[2].place(
        L,
        vp,
        0,
        596,
        326,
        180,
        0,
        0.5,
        `s2S2v1|${badgeTxt}|${isFree}`,
        ctx => {
          drawSkewPanel(ctx, 18, 34, 284, 118, {
            skew: -0.22,
            topCol: BS_GREEN_TOP,
            botCol: BS_GREEN_BOT,
            lipCol: BS_GREEN_LIP,
            lipH: 11,
            borderW: 5.2,
            radius: 12,
          });
          drawBrawlEmoteIcon(ctx, 'starr_chest', 86, 94, 120, 0);
          drawBrawlText(ctx, '星徽箱', 214, 94, {
            size: 37,
            color: '#ffffff',
            strokeW: 8.5,
            shadowY: 4,
            maxWidth: 148,
          });
          if (badgeTxt) {
            drawSkewBadge(
              ctx,
              badgeTxt,
              222,
              30,
              152,
              40,
              isFree ? BS_CORAL_TOP : BS_YELLOW_TOP,
              isFree ? BS_CORAL_BOT : BS_YELLOW_BOT,
              isFree ? BS_CORAL_LIP : BS_YELLOW_LIP,
              22,
              -0.20,
            );
          }
        },
        { scale: 1 - sp2 * 0.04, offsetY: sp2 * 4, hitRect: [10, 26, 300, 142] },
      );
    }

    // 4. 中央展台下方 S2 纯白海岛铭牌 + 冲浪松石青左右切人箭
    const capSpec = HERO_SPECS[save.captainId];
    this.qHeroPlate.place(
      L,
      vp,
      548,
      676,
      412,
      110,
      0.5,
      1,
      `plateS2v1|${save.captainId}|${save.equippedGrave}`,
      ctx => {
        drawSkewPanel(ctx, 20, 22, 372, 72, {
          skew: 0,
          chamfer: 10,
          topInsetX: 16,
          topCol: BS_WHITE_TOP,
          botCol: BS_WHITE_BOT,
          lipCol: BS_WHITE_LIP,
          lipH: 8,
          borderW: 4.8,
          sheen: false,
        });
        drawBrawlText(ctx, `${capSpec.name} · 公平全属性一致`, 206, 58, {
          size: 25,
          slant: -0.04,
          color: BS_TEAL_INK,
          strokeW: 0,
          shadowY: 0,
          maxWidth: 334,
        });
      },
      { hitRect: [24, 20, 364, 82] },
    );

    const lDep = this.arrowLSp.step(0, dt);
    const rDep = this.arrowRSp.step(0, dt);
    const drawArrow = (dir: -1 | 1) => (ctx: CanvasRenderingContext2D) => {
      drawSkewPanel(ctx, 8, 8, 70, 62, {
        skew: 0,
        chamfer: 12,
        topCol: BS_BLUE_TOP,
        botCol: BS_BLUE_BOT,
        lipCol: BS_BLUE_LIP,
        lipH: 8,
        borderW: 4.8,
      });
      ctx.save();
      ctx.translate(43, 39);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const [col, oy] of [
        ['#065260', 3.0],
        ['#ffffff', 0],
      ] as const) {
        ctx.strokeStyle = col;
        ctx.lineWidth = 9.5;
        ctx.beginPath();
        ctx.moveTo(dir * -7, -13 + oy);
        ctx.lineTo(dir * 7, oy);
        ctx.lineTo(dir * -7, 13 + oy);
        ctx.stroke();
      }
      ctx.restore();
    };
    this.qHeroPrev.place(L, vp, 498, 696, 86, 84, 0.5, 1, 'arrLS2', drawArrow(-1), {
      scale: 1 - lDep * 0.06,
      offsetY: lDep * 4,
    });
    this.qHeroNext.place(L, vp, 922, 696, 86, 84, 0.5, 1, 'arrRS2', drawArrow(1), {
      scale: 1 - rDep * 0.06,
      offsetY: rDep * 4,
    });

    // 4.5 备战极简 2 件起手自定义胶囊（深海油青底板 + 纯白模切边）
    const pWepName = WEAPON_TEXT[loadoutP]?.name ?? '火箭筒';
    const uWepName = WEAPON_TEXT[loadoutU]?.name ?? '忍者钩索';
    this.qLoadoutBar.place(
      L,
      vp,
      484,
      792,
      540,
      102,
      0.5,
      1,
      `loadoutBarS2|${loadoutP}|${loadoutU}`,
      ctx => {
        drawSkewPanel(ctx, 14, 10, 512, 78, {
          skew: -0.14,
          topCol: BS_NAVY_TOP,
          botCol: BS_NAVY_BOT,
          lipCol: BS_NAVY_LIP,
          lipH: 8,
          borderW: 4.8,
          radius: 12,
        });
        // 主武器小槽
        drawSkewPanel(ctx, 28, 18, 66, 60, {
          skew: -0.06,
          topCol: BS_BLUE_TOP,
          botCol: BS_BLUE_BOT,
          lipCol: BS_BLUE_LIP,
          lipH: 3,
          borderW: 3,
          radius: 8,
          stickerRim: false,
        });
        drawWeaponIcon(ctx, loadoutP, 61, 48, 52);
        // 辅具小槽
        drawSkewPanel(ctx, 102, 18, 66, 60, {
          skew: -0.06,
          topCol: BS_GREEN_TOP,
          botCol: BS_GREEN_BOT,
          lipCol: BS_GREEN_LIP,
          lipH: 3,
          borderW: 3,
          radius: 8,
          stickerRim: false,
        });
        drawWeaponIcon(ctx, loadoutU, 135, 48, 52);
        drawBrawlText(ctx, '吃鸡起手备战 (2件)', 296, 33, {
          size: 18,
          color: '#7df6f8',
          strokeW: 5,
          maxWidth: 236,
        });
        drawBrawlText(ctx, `${pWepName} + ${uWepName}`, 296, 63, {
          size: 24,
          color: '#ffe94a',
          strokeW: 6,
          maxWidth: 236,
        });
        drawSkewBadge(
          ctx,
          '定制',
          466,
          50,
          82,
          44,
          BS_YELLOW_TOP,
          BS_YELLOW_BOT,
          BS_YELLOW_LIP,
          21,
          -0.14,
        );
      },
      { hitRect: [12, 8, 516, 86] },
    );

    // 5. 右下联机 C 位核心区（切模式 + 纯白珊瑚底免费试嘲 + 松石青1v1排位主卡 + 青柠好友开黑/珊瑚单人闯关 + 芒果金开战巨钮）
    const isRotateMode = save.lobbyPrimaryMode === 'rotate';
    this.qModeSwitchBtn.place(
      L,
      vp,
      1066,
      548,
      162,
      74,
      1,
      1,
      `modeSwS2|${isRotateMode}`,
      ctx => {
        drawSkewPanel(ctx, 10, 8, 144, 54, {
          skew: -0.18,
          topCol: isRotateMode ? BS_ORANGE_TOP : BS_NAVY_TOP,
          botCol: isRotateMode ? BS_ORANGE_BOT : BS_NAVY_BOT,
          lipCol: isRotateMode ? BS_ORANGE_LIP : BS_NAVY_LIP,
          lipH: 6,
          borderW: 4.5,
          radius: 10,
        });
        drawBrawlText(ctx, isRotateMode ? '切标准排位' : '切今日轮换', 82, 35, {
          size: 21,
          color: '#ffffff',
          strokeW: 6,
          maxWidth: 126,
        });
      },
      { hitRect: [8, 6, 148, 62] },
    );

    const hasTrial = !!save.trialEmoteId;
    this.qTrialEmoteBtn.place(
      L,
      vp,
      1230,
      548,
      284,
      74,
      1,
      1,
      `trialBtnS2v1|${hasTrial}|${save.trialEmoteId ?? ''}`,
      ctx => {
        drawSkewPanel(ctx, 14, 8, 256, 52, {
          skew: -0.18,
          topCol: hasTrial ? BS_GREEN_TOP : BS_WHITE_TOP,
          botCol: hasTrial ? BS_GREEN_BOT : BS_WHITE_BOT,
          lipCol: hasTrial ? BS_GREEN_LIP : '#ff5a26',
          lipH: 7,
          borderW: 4.5,
          radius: 10,
          sheen: false,
        });
        drawBrawlEmoteIcon(ctx, hasTrial && save.trialEmoteId ? EMOTE_SPECS[save.trialEmoteId].icon : 'ad_video', 54, 34, 48);
        drawBrawlText(ctx, hasTrial ? '试嘲已激活!' : '免费试嘲', 166, 34, {
          size: 26,
          color: hasTrial ? '#ffffff' : BS_TEAL_INK,
          strokeW: hasTrial ? 6.5 : 0,
          shadowY: hasTrial ? 2.8 : 0,
          maxWidth: 164,
        });
      },
      { hitRect: [10, 6, 264, 62] },
    );

    const evPress = this.evMiniSp.step(0, dt);
    const dailyMaps = getDailyRankedMaps(dayKey);
    const firstMap = getMapSpec(dailyMaps[0]).name;
    this.qEventMini.place(
      L,
      vp,
      1066,
      622,
      454,
      140,
      1,
      1,
      `pvpCardS2v1|${isRotateMode}|${rank.rp}|${save.rankedStreak ?? 0}|${dayKey}`,
      ctx => {
        drawSkewPanel(ctx, 18, 8, 418, 114, {
          skew: -0.20,
          topCol: isRotateMode ? BS_PURPLE_TOP : BS_BLUE_TOP,
          botCol: isRotateMode ? BS_PURPLE_BOT : BS_BLUE_BOT,
          lipCol: isRotateMode ? BS_PURPLE_LIP : BS_BLUE_LIP,
          lipH: 11,
          borderW: 5.0,
          radius: 12,
        });
        drawBrawlText(ctx, isRotateMode ? `轮换 · ${dailyRot.name}` : '1v1 标准排位赛', 232, 42, {
          size: isRotateMode ? 32 : 36,
          color: '#ffffff',
          strokeW: 8.5,
          shadowY: 3.8,
          maxWidth: 382,
        });
        // S2 标志性纯白底子胶囊条，放清晰深油青副标题
        drawSkewPanel(ctx, 50, 74, 356, 34, {
          skew: -0.20,
          chamfer: 6,
          topCol: '#ffffff',
          botCol: '#edf8fa',
          lipH: 0,
          borderW: 2.4,
          stickerRim: false,
          sheen: false,
          shadowAlpha: 0.14,
        });
        const streakTxt = (save.rankedStreak ?? 0) >= 2 ? ` · ${save.rankedStreak}连胜` : '';
        const subLine = isRotateMode
          ? `零扣分娱乐 · ${dailyRot.shortTag}`
          : `${rank.fullLabel}${streakTxt} · ${firstMap}等${dailyMaps.length}图`;
        drawBrawlText(ctx, subLine, 228, 92, {
          size: 19,
          color: BS_TEAL_INK,
          strokeW: 0,
          shadowY: 0,
          maxWidth: 332,
        });
      },
      { scale: 1 - evPress * 0.04, offsetY: evPress * 4, hitRect: [14, 6, 426, 126] },
    );

    const onPress = this.onlineHomeSp.step(0, dt);
    this.qQuickFriendBtn.place(
      L,
      vp,
      1064,
      756,
      224,
      82,
      1,
      1,
      'qFriendS2v1',
      ctx => {
        drawSkewPanel(ctx, 12, 8, 200, 58, {
          skew: -0.18,
          topCol: BS_GREEN_TOP,
          botCol: BS_GREEN_BOT,
          lipCol: BS_GREEN_LIP,
          lipH: 8,
          borderW: 4.5,
          radius: 10,
        });
        drawBrawlText(ctx, '好友开黑', 112, 37, {
          size: 29,
          color: BS_TEAL_INK,
          strokeW: 0,
          shadowY: 0,
        });
      },
      { scale: 1 - onPress * 0.05, offsetY: onPress * 3, hitRect: [8, 6, 208, 68] },
    );

    const curStage = getStageSpec(Math.min(save.selectedStage, save.unlockedStage));
    this.qQuickPveBtn.place(
      L,
      vp,
      1294,
      756,
      224,
      82,
      1,
      1,
      `qPveS2v1|${curStage.id}`,
      ctx => {
        drawSkewPanel(ctx, 12, 8, 200, 58, {
          skew: -0.18,
          topCol: BS_CORAL_TOP,
          botCol: BS_CORAL_BOT,
          lipCol: BS_CORAL_LIP,
          lipH: 8,
          borderW: 4.5,
          radius: 10,
        });
        drawBrawlText(ctx, '单人闯关', 112, 37, {
          size: 28,
          color: '#ffffff',
          strokeW: 7,
        });
      },
      { hitRect: [8, 6, 208, 68] },
    );

    const pPress = this.playSp.step(0, dt);
    const pulse = 1 + Math.sin(time * 4.2) * 0.012;
    const sweepCycle = PERF.tier === 'ultra' ? (time * 0.42) % 1 : 1;
    const sweepPhase = sweepCycle < 0.36 ? sweepCycle / 0.36 : 0;
    const sweepBucket = PERF.tier === 'ultra' ? Math.round(sweepPhase * 8) : 0;

    this.qPlayBig.place(
      L,
      vp,
      1048,
      834,
      478,
      178,
      1,
      1,
      `playBigS2v1|${isRotateMode}|${sweepBucket}`,
      ctx => {
        drawSkewPanel(ctx, 22, 10, 434, 144, {
          skew: -0.22,
          topCol: isRotateMode ? BS_PURPLE_TOP : BS_YELLOW_TOP,
          botCol: isRotateMode ? BS_PURPLE_BOT : BS_YELLOW_BOT,
          lipCol: isRotateMode ? BS_PURPLE_LIP : BS_YELLOW_LIP,
          lipH: 15,
          borderW: 5.5,
          radius: 14,
          topGlint: 0.50,
        });
        if (sweepPhase > 0) {
          drawSweepSheen(ctx, 22, 10, 434, 144, sweepPhase, -0.22, 0.34);
        }
        drawBrawlText(ctx, isRotateMode ? '开玩轮换!' : '排位开战!', 242, 82, {
          size: 66,
          slant: -0.14,
          tracking: -1.5,
          fatten: 2.2,
          color: isRotateMode ? '#ffffff' : BS_TEAL_INK,
          strokeW: isRotateMode ? 12 : 0,
          shadowY: isRotateMode ? 6.5 : 3.2,
          shadowX: isRotateMode ? 2.5 : 1.5,
          outline: isRotateMode ? BS_INK : 'rgba(255, 248, 178, 0.55)',
          maxWidth: 392,
        });
      },
      { scale: pulse * (1 - pPress * 0.05), offsetY: pPress * 6, hitRect: [18, 8, 442, 162] },
    );

    // 6. 顶层弹出抽屉：备战 2 件自定义 | 天梯排位排行榜
    if (this.loadoutModalOpen) {
      this.drawLoadoutModal(save);
    } else if (this.rankModalOpen) {
      this.drawRankModal(save);
    }
  }

  private drawLoadoutModal(save: SaveData): void {
    const [loadoutP, loadoutU] = sanitizeLoadout(save.loadoutPrimary, save.loadoutUtility);
    const primDesc: Record<string, string> = {
      bazooka: '吃风抛物线 · 稳健压制',
      grenade: '弹跳绕掩体 · 洞穴克星',
      shotgun: '两连直射 · 远程点机关',
      bat: '贴脸击飞 · 一棒送下海',
    };
    const utilDesc: Record<string, string> = {
      rope: '荡绳跨岛夺空投',
      jetpack: '喷气低位抢高台',
      girder: '架钢梁防毒雾',
      parachute: '抗摔安全控落点',
      blowtorch: '平地横钻造掩体',
      drill: '竖钻躲毒避空袭',
    };
    this.qLoadoutModal.place(
      this.L,
      this.vp,
      268,
      152,
      1000,
      720,
      0.5,
      0.5,
      `loadoutModal|${loadoutP}|${loadoutU}`,
      ctx => {
        drawSkewPanel(ctx, 10, 10, 980, 696, {
          skew: -0.02,
          topCol: BS_NAVY_TOP,
          botCol: BS_NAVY_BOT,
          lipCol: BS_NAVY_LIP,
          lipH: 12,
          borderW: 5.5,
          radius: 18,
          glowCol: '#4ef2f4',
          glowW: 5,
        });
        drawBrawlText(ctx, '极简吃鸡备战 · 自定义 2 件起手', 460, 56, {
          size: 36,
          color: '#ffe94a',
          strokeW: 9,
        });
        // 右上关闭 X
        drawSkewBadge(ctx, '关闭', 936, 52, 88, 42, BS_CORAL_TOP, BS_CORAL_BOT, BS_CORAL_LIP, 20, -0.12);

        // 第一行：无限主武器 4 选 1
        drawBrawlText(ctx, '1. 基础主武器（无限弹药 · 4选1）', 50, 104, {
          size: 23,
          align: 'left',
          color: '#7ef6f8',
          strokeW: 6,
        });
        for (let i = 0; i < LOADOUT_PRIMARY_POOL.length; i++) {
          const wid = LOADOUT_PRIMARY_POOL[i];
          const sel = loadoutP === wid;
          const x = 42 + i * 232;
          const y = 128;
          drawSkewPanel(ctx, x, y, 218, 206, {
            skew: -0.04,
            topCol: sel ? BS_YELLOW_TOP : '#146276',
            botCol: sel ? BS_YELLOW_BOT : '#0b4151',
            lipCol: sel ? BS_YELLOW_LIP : '#052732',
            lipH: 8,
            borderW: sel ? 5.0 : 3.8,
            radius: 14,
            stickerRim: sel,
            glowCol: sel ? '#fff280' : undefined,
          });
          drawWeaponIcon(ctx, wid, x + 109, y + 72, 92);
          drawBrawlText(ctx, WEAPON_TEXT[wid]?.name ?? wid, x + 109, y + 140, {
            size: 24,
            color: sel ? BS_TEAL_INK : '#ffffff',
            strokeW: sel ? 0 : 6.2,
          });
          drawBrawlText(ctx, primDesc[wid] ?? '', x + 109, y + 174, {
            size: 16,
            color: sel ? '#1a4956' : '#bfeef2',
            strokeW: sel ? 0 : 4.2,
            maxWidth: 196,
          });
          if (sel) {
            drawVectorCheck(ctx, x + 188, y + 26, 22, '#ffffff');
          }
        }

        // 第二行：辅助位移/工事 6 选 1
        drawBrawlText(ctx, '2. 辅助位移 / 工事道具（每局限次 · 6选1）', 50, 374, {
          size: 23,
          align: 'left',
          color: '#a2ff8c',
          strokeW: 6,
        });
        for (let i = 0; i < LOADOUT_UTILITY_POOL.length; i++) {
          const wid = LOADOUT_UTILITY_POOL[i];
          const sel = loadoutU === wid;
          const x = 42 + i * 154;
          const y = 398;
          drawSkewPanel(ctx, x, y, 144, 194, {
            skew: -0.04,
            topCol: sel ? BS_GREEN_TOP : '#146276',
            botCol: sel ? BS_GREEN_BOT : '#0b4151',
            lipCol: sel ? BS_GREEN_LIP : '#052732',
            lipH: 7,
            borderW: sel ? 4.8 : 3.6,
            radius: 12,
            stickerRim: sel,
            glowCol: sel ? '#a8ff80' : undefined,
          });
          drawWeaponIcon(ctx, wid, x + 72, y + 66, 76);
          drawBrawlText(ctx, WEAPON_TEXT[wid]?.name ?? wid, x + 72, y + 128, {
            size: 20,
            color: sel ? BS_TEAL_INK : '#ffffff',
            strokeW: sel ? 0 : 5.5,
            maxWidth: 132,
          });
          drawBrawlText(ctx, utilDesc[wid] ?? '', x + 72, y + 162, {
            size: 14,
            color: sel ? '#144424' : '#bfeef2',
            strokeW: sel ? 0 : 4,
            maxWidth: 130,
          });
          if (sel) {
            drawVectorCheck(ctx, x + 118, y + 22, 18, '#ffffff');
          }
        }

        // 底部说明 + 完成按钮
        drawBrawlText(
          ctx,
          '吃鸡轻装哲学：其余17件重武与回血全靠地图明牌捡取与空投争夺 · 100% 公平竞技',
          380,
          658,
          {
            size: 18,
            color: '#cde8ff',
            strokeW: 5,
            maxWidth: 660,
          },
        );
        drawSkewPanel(ctx, 738, 622, 224, 62, {
          skew: -0.14,
          topCol: BS_GREEN_TOP,
          botCol: BS_GREEN_BOT,
          lipCol: BS_GREEN_LIP,
          lipH: 7,
          borderW: 4.6,
          radius: 12,
          bevel: 7,
        });
        drawBrawlText(ctx, '完成备战', 850, 653, {
          size: 28,
          color: '#ffffff',
          strokeW: 7.5,
        });
      },
    );
  }

  private drawRankModal(save: SaveData): void {
    const rank = getRankInfo(save.rankedRp ?? 0);
    const entries = this.actions.getLeaderboard?.() ?? [];
    const sig = entries.map(e => `${e.playerId}:${e.rp}`).join(',');
    this.qRankModal.place(
      this.L,
      this.vp,
      258,
      134,
      1020,
      756,
      0.5,
      0.5,
      `rankModal|${rank.rp}|${save.rankedWins ?? 0}|${save.rankedGames ?? 0}|${sig}`,
      ctx => {
        drawSkewPanel(ctx, 10, 10, 1000, 732, {
          skew: -0.02,
          topCol: BS_NAVY_TOP,
          botCol: BS_NAVY_BOT,
          lipCol: BS_NAVY_LIP,
          lipH: 12,
          borderW: 5.5,
          radius: 18,
          glowCol: rank.tier.colorHex,
          glowW: 5,
        });
        drawBrawlIcon(ctx, 'trophy', 74, 58, 54);
        drawBrawlText(ctx, 'S1 赛季 · 1v1 天梯排位榜', 460, 58, {
          size: 38,
          color: '#ffe94a',
          strokeW: 9.5,
        });
        drawSkewBadge(ctx, '关闭', 952, 54, 88, 42, BS_CORAL_TOP, BS_CORAL_BOT, BS_CORAL_LIP, 20, -0.12);

        // 左栏：我的段位卡片 + 7 大段位阶梯
        drawSkewPanel(ctx, 36, 106, 356, 608, {
          skew: -0.02,
          topCol: '#0c4352',
          botCol: '#072d38',
          lipH: 5,
          borderW: 3.5,
          radius: 14,
          stickerRim: false,
        });
        drawBrawlText(ctx, '我的当前段位', 214, 140, { size: 21, color: '#7df6f8', strokeW: 5.5 });
        drawBrawlText(ctx, rank.fullLabel, 214, 184, {
          size: 34,
          color: rank.tier.colorHex,
          strokeW: 8.5,
          maxWidth: 320,
        });
        drawBrawlText(ctx, `${rank.rp} RP  ·  最高 ${Math.max(rank.rp, save.rankedPeakRp ?? 0)} RP`, 214, 224, {
          size: 20,
          color: '#ffe966',
          strokeW: 5.5,
        });
        const games = save.rankedGames ?? 0;
        const wins = save.rankedWins ?? 0;
        const wr = games > 0 ? Math.round((wins / games) * 100) : 0;
        drawBrawlText(ctx, `胜场 ${wins}/${games} (${wr}%)  ·  最高连胜 ${save.rankedMaxStreak ?? 0}`, 214, 256, {
          size: 18,
          color: '#d8f6f8',
          strokeW: 4.8,
        });
        // 7 大段位进度表
        for (let i = 0; i < RANK_TIER_ORDER.length; i++) {
          const tid = RANK_TIER_ORDER[i];
          const t = RANK_TIERS[tid];
          const cur = t.id === rank.tier.id;
          const ry = 290 + i * 54;
          drawSkewPanel(ctx, 56, ry, 316, 44, {
            skew: -0.08,
            topCol: cur ? BS_BLUE_TOP : '#104c5c',
            botCol: cur ? BS_BLUE_BOT : '#08323e',
            lipH: 3,
            borderW: cur ? 3.5 : 2.5,
            radius: 8,
            stickerRim: false,
          });
          ctx.fillStyle = t.colorHex;
          ctx.fillRect(68, ry + 11, 14, 22);
          drawBrawlText(ctx, t.name, 152, ry + 22, {
            size: 20,
            color: cur ? '#ffe94a' : '#e4f8fa',
            strokeW: 5,
          });
          drawBrawlText(ctx, `${t.minRp}+ RP`, 308, ry + 22, {
            size: 17,
            color: '#9cf0f4',
            strokeW: 4.5,
          });
        }
        drawBrawlText(ctx, '大师起禁用广告保分 · 100% 实力登顶', 214, 686, {
          size: 16,
          color: '#ffb8a8',
          strokeW: 4.5,
        });

        // 右栏：全服 TOP 8 排位天梯榜
        drawSkewPanel(ctx, 412, 106, 576, 540, {
          skew: -0.02,
          topCol: '#0c4352',
          botCol: '#072d38',
          lipH: 5,
          borderW: 3.5,
          radius: 14,
          stickerRim: false,
        });
        drawBrawlText(ctx, '全服实时排位 TOP 8', 700, 140, {
          size: 24,
          color: '#ffffff',
          strokeW: 6.5,
        });
        if (entries.length === 0) {
          drawBrawlText(ctx, '等待联机服返回榜单数据，或先开一局排位上榜!', 700, 360, {
            size: 22,
            color: '#9cf0f4',
            strokeW: 5.5,
            maxWidth: 510,
          });
        } else {
          const maxShow = Math.min(8, entries.length);
          for (let i = 0; i < maxShow; i++) {
            const e = entries[i];
            const ey = 168 + i * 58;
            const eRank = getRankInfo(e.rp);
            const medalCol = i === 0 ? '#ffd838' : i === 1 ? '#dce6f2' : i === 2 ? '#e0914c' : '#90dce0';
            drawSkewPanel(ctx, 430, ey, 540, 48, {
              skew: -0.06,
              topCol: i < 3 ? '#166376' : '#0f4958',
              botCol: '#09313d',
              lipH: 3,
              borderW: 2.8,
              radius: 9,
              stickerRim: false,
            });
            drawBrawlText(ctx, `#${e.rank}`, 468, ey + 24, { size: 22, color: medalCol, strokeW: 5.5 });
            drawBrawlText(ctx, e.nick, 608, ey + 24, { size: 21, color: '#ffffff', strokeW: 5.5, maxWidth: 200 });
            drawBrawlText(ctx, eRank.fullLabel, 790, ey + 24, { size: 18, color: eRank.tier.colorHex, strokeW: 5, maxWidth: 136 });
            drawBrawlText(ctx, `${e.rp} RP`, 916, ey + 24, { size: 20, color: '#ffe94a', strokeW: 5.5 });
          }
        }
        drawSkewPanel(ctx, 756, 660, 224, 58, {
          skew: -0.14,
          topCol: BS_GREEN_TOP,
          botCol: BS_GREEN_BOT,
          lipCol: BS_GREEN_LIP,
          lipH: 6,
          borderW: 4.5,
          radius: 12,
        });
        drawBrawlText(ctx, '返回大厅', 868, 689, { size: 26, color: BS_TEAL_INK, strokeW: 0 });
      },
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
    const aPop = this.audioSp.step(0, dt);
    const shownCoins = Math.max(0, Math.round(this.dispCoins >= 0 ? this.dispCoins : save.coins));
    const audioOn = this.actions.isAudioOn ? this.actions.isAudioOn() : true;

    // 音频快捷开关胶囊（S2 统一深海油青底 + 纯白模切边）
    this.qAudioBtn.place(
      L,
      vp,
      startX - 72,
      startY,
      72,
      68,
      ax,
      ay,
      `audBtnS2|${audioOn}`,
      ctx => {
        drawSkewPanel(ctx, 10, 15, 54, 41, {
          skew: -0.22,
          chamfer: 7,
          topCol: audioOn ? BS_NAVY_TOP : '#3a5762',
          botCol: audioOn ? BS_NAVY_BOT : '#21353d',
          lipCol: BS_NAVY_LIP,
          lipH: 5,
          borderW: 4.2,
          sheen: false,
        });
        drawBrawlIcon(ctx, audioOn ? 'sound_on' : 'sound_off', 37, 36, 44);
      },
      { scale: 1 - aPop * 0.06 },
    );

    // 单一金币胶囊（S2 统一深海油青底 + 纯白模切边）
    this.qCoins.place(
      L,
      vp,
      startX,
      startY,
      174,
      68,
      ax,
      ay,
      `coinS2v1|${shownCoins}`,
      ctx => {
        drawSkewPanel(ctx, 22, 15, 144, 41, {
          skew: -0.22,
          chamfer: 7,
          topCol: BS_NAVY_TOP,
          botCol: BS_NAVY_BOT,
          lipCol: BS_NAVY_LIP,
          lipH: 5,
          borderW: 4.2,
          sheen: false,
        });
        drawBrawlIcon(ctx, 'coin', 32, 37, 56);
        drawBrawlText(ctx, shownCoins.toLocaleString(), 106, 37, {
          size: 27,
          color: '#ffffff',
          strokeW: 5.5,
          shadowY: 2.2,
          maxWidth: 98,
        });
      },
      { scale: 1 + cPop * 0.025 },
    );

    if (showGallery) {
      this.qGallery.place(L, vp, startX + 174, startY, 142, 68, ax, ay, 'galS2v1', ctx => {
        drawSkewPanel(ctx, 18, 15, 114, 41, {
          skew: -0.22,
          chamfer: 7,
          topCol: BS_NAVY_TOP,
          botCol: BS_NAVY_BOT,
          lipCol: BS_NAVY_LIP,
          lipH: 5,
          borderW: 4.2,
          sheen: false,
        });
        drawBrawlIcon(ctx, 'book', 40, 36, 58);
        drawBrawlText(ctx, '图鉴', 96, 36, {
          size: 24,
          color: '#ffffff',
          strokeW: 5.5,
          shadowY: 2.2,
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

  // ================================================================ B1 个性装扮厅（鸭鹅外观 | 嘲讽表情 | 阵亡墓碑 · 100% 纯外观 0 数值养成）
  private drawBrawlersB1(save: SaveData, dt: number, _time: number): void {
    const L = this.L;
    const vp = this.vp;

    const hid = this.inspectHeroId;
    const sp = HERO_SPECS[hid];
    const prog = save.heroes[hid];

    // 左上返回 + 页面标题「个性装扮」 + 右上单一金币（严格对齐 concept_b1_wardrobe_emotes.jpg）
    const bPress = this.backSp.step(0, dt);
    this.qTopBack.place(
      L,
      vp,
      18,
      20,
      206,
      78,
      0,
      0,
      'wardBackB1v22',
      ctx => {
        drawSkewPanel(ctx, 8, 6, 190, 58, {
          skew: -0.14,
          topCol: BS_SKY_TOP,
          botCol: BS_SKY_BOT,
          lipCol: BS_SKY_LIP,
          lipH: 7,
          borderW: 4.8,
          radius: 12,
          bevel: 7,
        });
        drawVectorChevron(ctx, 44, 35, 22, 'left', '#ffffff');
        drawBrawlText(ctx, '返回', 116, 35, { size: 32, color: '#ffffff', strokeW: 8 });
      },
      { scale: 1 - bPress * 0.05, offsetY: bPress * 4 },
    );

    this.qPageTitle.place(L, vp, 232, 16, 360, 84, 0, 0, 'wardTitleB1v22', ctx => {
      drawBrawlText(ctx, '个性装扮', 148, 44, {
        size: 52,
        color: '#ffffff',
        botColor: '#e8f4ff',
        strokeW: 12,
        shadowY: 5.5,
      });
    });

    this.drawTopCurrenciesA1(save, false, 1086, 22, 1, 0, dt);
    this.drawRoundModePill(20, 106, 0, 0, dt);

    // 左侧 3D 舞台头顶：试播嘲讽漫画气泡（点击试播或表情卡后实时弹出！）
    const activeBubble = this.wardrobeBubbleEmote;
    if (activeBubble) {
      const emSp = EMOTE_SPECS[activeBubble];
      this.qWardrobeBubble.place(L, vp, 448, 128, 250, 206, 0, 0.5, `wbBub|${activeBubble}`, ctx => {
        ctx.save();
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = BS_INK;
        ctx.lineWidth = 7;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.roundRect(14, 12, 222, 148, 34);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(64, 156);
        ctx.lineTo(36, 194);
        ctx.lineTo(106, 156);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillRect(58, 148, 52, 12);
        ctx.restore();
        drawBrawlEmoteIcon(ctx, emSp.icon, 74, 86, 98);
        drawBrawlText(ctx, emSp.bubbleText, 168, 86, {
          size: 30,
          color: '#ff9618',
          botColor: '#ff3e1c',
          strokeW: 4.8,
          shadowY: 2.0,
          maxWidth: 112,
        });
      });
    }

    // 左侧底部：公平属性铭牌（S2 纯白海岛卡片）+ 「试播嘲讽」芒果金钮
    this.qBrLeftBot.place(L, vp, 58, 818, 540, 82, 0, 1, `brFairTagS2|${hid}|${save.equippedGrave}`, ctx => {
      drawSkewPanel(ctx, 16, 10, 508, 56, {
        skew: -0.06,
        topCol: BS_WHITE_TOP,
        botCol: BS_WHITE_BOT,
        lipCol: BS_WHITE_LIP,
        lipH: 6,
        borderW: 4.5,
        radius: 14,
        sheen: false,
      });
      drawBrawlText(ctx, `${sp.name} · 公平全属性一致`, 270, 38, {
        size: 27,
        color: BS_TEAL_INK,
        strokeW: 0,
        maxWidth: 472,
      });
    });

    this.qPreviewTauntBtn.place(L, vp, 194, 904, 268, 92, 0, 1, 'previewTauntS2', ctx => {
      drawSkewPanel(ctx, 12, 10, 244, 66, {
        skew: -0.14,
        topCol: BS_YELLOW_TOP,
        botCol: BS_YELLOW_BOT,
        lipCol: BS_YELLOW_LIP,
        lipH: 8,
        borderW: 4.8,
        radius: 12,
      });
      drawBrawlEmoteIcon(ctx, 'em_laugh', 58, 43, 52);
      drawBrawlText(ctx, '试播嘲讽', 162, 43, {
        size: 29,
        color: BS_TEAL_INK,
        strokeW: 0,
      });
    });

    // 右侧顶部三页签：鸭鹅外观 | 嘲讽表情 | 阵亡墓碑
    const tabDefs: Array<{ id: WardrobeTab; label: string }> = [
      { id: 'skins', label: '鸭鹅外观' },
      { id: 'emotes', label: '嘲讽表情' },
      { id: 'graves', label: '阵亡墓碑' },
    ];
    for (let ti = 0; ti < 3; ti++) {
      const td = tabDefs[ti];
      const active = this.wardrobeTab === td.id;
      this.qWardrobeTabs[ti].place(
        L,
        vp,
        740 + ti * 252,
        118,
        244,
        82,
        1,
        0,
        `wTabS2|${td.id}|${active}`,
        ctx => {
          drawSkewPanel(ctx, 8, active ? 4 : 12, 228, active ? 68 : 60, {
            skew: -0.12,
            topCol: active ? BS_YELLOW_TOP : BS_NAVY_TOP,
            botCol: active ? BS_YELLOW_BOT : BS_NAVY_BOT,
            lipCol: active ? BS_YELLOW_LIP : BS_NAVY_LIP,
            lipH: active ? 7 : 4,
            borderW: 4.5,
            radius: 10,
          });
          drawBrawlText(ctx, td.label, 122, active ? 38 : 42, {
            size: 28,
            color: active ? BS_TEAL_INK : '#ffffff',
            strokeW: active ? 0 : 6.5,
          });
        },
      );
    }

    // 右侧主体大面板背板（S2 深海油青）
    this.qBrDossier.place(
      L,
      vp,
      726,
      196,
      790,
      798,
      1,
      0.5,
      `wPanelS2|${this.wardrobeTab}`,
      ctx => {
        drawSkewPanel(ctx, 8, 4, 774, 782, {
          skew: -0.02,
          topCol: BS_NAVY_TOP,
          botCol: BS_NAVY_BOT,
          lipCol: BS_NAVY_LIP,
          lipH: 10,
          borderW: 5.2,
          radius: 18,
        });
      },
    );

    if (this.wardrobeTab === 'emotes') {
      this.qWheelBar.place(
        L,
        vp,
        754,
        214,
        734,
        196,
        1,
        0.5,
        `wWheelS2|${save.equippedEmotes.join(',')}|${this.selectedWheelSlot}`,
        ctx => {
          drawSkewPanel(ctx, 6, 4, 722, 184, {
            skew: 0,
            topCol: '#0b4454',
            botCol: '#072f3b',
            lipCol: '#041f27',
            lipH: 5,
            borderW: 3.6,
            radius: 14,
            stickerRim: false,
          });
          drawBrawlText(ctx, `局内快捷轮盘 (4/4) · 当前选槽 #${this.selectedWheelSlot + 1}`, 367, 30, {
            size: 23,
            color: '#c8f6f8',
            strokeW: 5.5,
          });
          for (let s = 0; s < 4; s++) {
            const cx = 114 + s * 168;
            const cy = 116;
            const sel = s === this.selectedWheelSlot;
            ctx.save();
            ctx.beginPath();
            ctx.arc(cx, cy, 56, 0, Math.PI * 2);
            ctx.fillStyle = sel ? '#169eb0' : '#0f5163';
            ctx.fill();
            ctx.lineWidth = sel ? 6 : 4;
            ctx.strokeStyle = sel ? '#ffe429' : '#4ef2f4';
            ctx.stroke();
            ctx.restore();
            const eid = save.equippedEmotes[s];
            if (eid) {
              drawBrawlEmoteIcon(ctx, EMOTE_SPECS[eid].icon, cx, cy, 92);
            }
          }
        },
      );

      for (let i = 0; i < EMOTE_IDS.length; i++) {
        const eid = EMOTE_IDS[i];
        const em = EMOTE_SPECS[eid];
        const unlocked = !!save.unlockedEmotes[eid];
        const equipped = save.equippedEmotes.includes(eid);
        const adProg = save.emoteAdProg[eid] ?? 0;
        const rar = STARR_TIERS[em.rarity];
        const col = i % 4;
        const row = Math.floor(i / 4);
        const dx = 754 + col * 186;
        const dy = 426 + row * 268;

        this.qEmoteCards[i].place(
          L,
          vp,
          dx,
          dy,
          178,
          254,
          1,
          0.5,
          `emCard|${eid}|${unlocked}|${equipped}|${adProg}|${this.inspectEmoteId === eid}`,
          ctx => {
            drawSkewPanel(ctx, 6, 6, 166, 236, {
              skew: -0.02,
              topCol: rar.topHex,
              botCol: rar.botHex,
              lipCol: rar.lipHex,
              lipH: 8,
              borderW: 4.5,
              radius: 14,
              bevel: 6,
              glowCol: this.inspectEmoteId === eid ? '#ffe938' : undefined,
            });
            drawBrawlEmoteIcon(ctx, em.icon, 89, 98, 128);
            if (!unlocked && em.adUnlockNeed > 0) {
              drawBrawlEmoteIcon(ctx, 'ad_video', 142, 32, 36);
            }
            drawBrawlText(ctx, em.name, 89, 174, {
              size: 20,
              color: '#ffffff',
              strokeW: 5.5,
              maxWidth: 148,
            });
            const tagTxt = equipped
              ? '已装配'
              : unlocked
                ? '点击装配'
                : em.adUnlockNeed > 0
                  ? `看广告 ${adProg}/${em.adUnlockNeed}`
                  : '星徽箱';
            drawSkewPanel(ctx, 14, 194, 150, 38, {
              skew: 0,
              topCol: equipped ? '#14331d' : unlocked ? '#153a6e' : '#2a114d',
              botCol: '#0c1328',
              lipH: 3,
              borderW: 3,
              radius: 8,
              chisel: false,
            });
            drawBrawlText(ctx, tagTxt, 89, 213, {
              size: 19,
              color: equipped ? '#7dff96' : unlocked ? '#8ce8ff' : '#ffe95c',
              strokeW: 5,
              maxWidth: 140,
            });
          },
        );
      }
    } else if (this.wardrobeTab === 'graves') {
      for (let i = 0; i < GRAVE_IDS.length; i++) {
        const gid = GRAVE_IDS[i];
        const gs = GRAVE_SPECS[gid];
        const unlocked = !!save.unlockedGraves[gid];
        const equipped = save.equippedGrave === gid;
        const adProg = save.graveAdProg[gid] ?? 0;
        const rar = STARR_TIERS[gs.rarity];
        const col = i % 2;
        const row = Math.floor(i / 2);
        const dx = 760 + col * 372;
        const dy = 228 + row * 364;

        this.qGraveCards[i].place(
          L,
          vp,
          dx,
          dy,
          356,
          346,
          1,
          0.5,
          `grCard|${gid}|${unlocked}|${equipped}|${adProg}|${save.coins}`,
          ctx => {
            drawSkewPanel(ctx, 8, 8, 340, 322, {
              skew: -0.02,
              topCol: rar.topHex,
              botCol: rar.botHex,
              lipCol: rar.lipHex,
              lipH: 9,
              borderW: 4.8,
              radius: 16,
              bevel: 7,
              glowCol: equipped ? '#ffe938' : undefined,
            });
            drawGraveIcon(ctx, gid, 178, 126, 168);
            drawBrawlText(ctx, gs.name, 178, 224, {
              size: 28,
              color: '#ffffff',
              strokeW: 7,
            });
            drawBrawlText(ctx, gs.desc, 178, 258, {
              size: 17,
              color: '#eef6ff',
              strokeW: 4.5,
              maxWidth: 310,
            });
            const tagTxt = equipped
              ? '当前已装配'
              : unlocked
                ? '点击装配墓碑'
                : gs.adUnlockNeed > 0
                  ? `看广告解锁 (${adProg}/${gs.adUnlockNeed})`
                  : `${gs.coinCost} 金币 / 星徽箱`;
            drawSkewPanel(ctx, 34, 276, 288, 44, {
              skew: -0.08,
              topCol: equipped ? BS_GREEN_TOP : unlocked ? BS_SKY_TOP : BS_YELLOW_TOP,
              botCol: equipped ? BS_GREEN_BOT : unlocked ? BS_SKY_BOT : BS_YELLOW_BOT,
              lipH: 4,
              borderW: 3.5,
              radius: 9,
              chisel: false,
            });
            drawBrawlText(ctx, tagTxt, 178, 298, {
              size: 21,
              color: '#ffffff',
              strokeW: 5.8,
              maxWidth: 266,
            });
          },
        );
      }
    } else {
      for (let i = 0; i < HERO_IDS.length; i++) {
        const id = HERO_IDS[i];
        const hSpec = HERO_SPECS[id];
        const hProg = save.heroes[id];
        const col = i % 3;
        const row = Math.floor(i / 3);
        const dx = 752 + col * 248;
        const dy = 216 + row * 298;
        const selected = id === hid;
        const isCap = id === save.captainId;
        const adProg = save.heroAdProg[id] ?? 0;
        const cPal = RARITY_PALETTE[hSpec.rarity] ?? RARITY_PALETTE.starter;

        this.qBrCards[i].place(
          L,
          vp,
          dx,
          dy,
          240,
          286,
          1,
          0.5,
          `skinCardV22|${id}|${hProg.unlocked}|${selected}|${isCap}|${adProg}|${save.coins}`,
          ctx => {
            drawHeroAvatarCard(ctx, id, 8, 8, 224, 264, {
              topCol: cPal.top,
              botCol: cPal.bot,
              lipCol: cPal.lip,
              lipH: 8,
              selected,
              locked: !hProg.unlocked,
              borderW: 4.6,
              radius: 12,
              skew: -0.03,
              portraitScale: 0.9,
              portraitOffsetY: -10,
            });
            if (!hProg.unlocked) {
              drawBrawlFx(ctx, 'padlock', 194, 176, 48, 48);
            }
            ctx.save();
            traceSkewRoundedRect(ctx, 12, 212, 216, 54, 8, -0.03);
            ctx.fillStyle = 'rgba(8, 13, 28, 0.90)';
            ctx.fill();
            ctx.restore();

            drawBrawlText(ctx, hSpec.name, 120, 232, {
              size: 23,
              color: '#ffffff',
              strokeW: 6,
            });
            const subTxt = isCap
              ? '当前首发外观'
              : hProg.unlocked
                ? '已拥有 · 公平一致'
                : (hSpec.adUnlockNeed ?? 0) > 0
                  ? `看广告 ${adProg}/${hSpec.adUnlockNeed}`
                  : `${hSpec.unlockCoins}币 / 星徽箱`;
            drawBrawlText(ctx, subTxt, 120, 255, {
              size: 16,
              color: isCap ? '#7dff96' : hProg.unlocked ? '#8ce8ff' : '#ffe95c',
              strokeW: 4.5,
              maxWidth: 204,
            });

            if (isCap) {
              drawSkewPanel(ctx, 10, 8, 92, 32, {
                skew: -0.12,
                chamfer: 5,
                topCol: BS_YELLOW_TOP,
                botCol: BS_YELLOW_BOT,
                lipH: 3,
                borderW: 3,
                chisel: false,
              });
              drawBrawlText(ctx, '队长', 56, 24, { size: 18, color: '#ffffff', strokeW: 5 });
            }
            if (selected) {
              drawSkewPanel(ctx, 190, 8, 40, 34, {
                skew: -0.1,
                chamfer: 5,
                topCol: BS_GREEN_TOP,
                botCol: BS_GREEN_BOT,
                lipH: 3,
                borderW: 3,
                chisel: false,
              });
              drawVectorCheck(ctx, 210, 25, 20, '#ffffff');
            }
          },
        );
      }

      const eqPress = this.equipSp.step(0, dt);
      const isAlreadyCap = save.captainId === hid;
      this.qBrEquip.place(
        L,
        vp,
        754,
        828,
        356,
        134,
        1,
        1,
        `eqB1v22|${hid}|${isAlreadyCap}|${prog.unlocked}`,
        ctx => {
          const active = prog.unlocked && !isAlreadyCap;
          drawSkewPanel(ctx, 8, 10, 340, 104, {
            skew: -0.14,
            topCol: active ? BS_SKY_TOP : '#3a5d69',
            botCol: active ? BS_SKY_BOT : '#213a43',
            lipCol: active ? BS_SKY_LIP : '#102129',
            lipH: 10,
            borderW: 5,
            radius: 12,
          });
          drawBrawlText(
            ctx,
            isAlreadyCap ? '当前首发外观' : prog.unlocked ? '设为首发外观' : '解锁后可穿戴',
            178,
            62,
            { size: 30, color: '#ffffff', strokeW: 8 },
          );
        },
        { scale: 1 - eqPress * 0.05, offsetY: eqPress * 4 },
      );

      const upPress = this.upgSp.step(0, dt);
      const canBuy = canUpgradeHero(save, hid);
      const adNeed = sp.adUnlockNeed ?? 0;
      const adProg = save.heroAdProg[hid] ?? 0;
      this.qBrUpgrade.place(
        L,
        vp,
        1126,
        828,
        366,
        134,
        1,
        1,
        `upB1v22|${hid}|${prog.unlocked}|${save.coins}|${adProg}`,
        ctx => {
          const canAd = !prog.unlocked && adNeed > 0;
          drawSkewPanel(ctx, 8, 10, 350, 104, {
            skew: -0.14,
            topCol: prog.unlocked ? '#2c685e' : canBuy || canAd ? BS_GREEN_TOP : '#3a5d69',
            botCol: prog.unlocked ? '#18423c' : canBuy || canAd ? BS_GREEN_BOT : '#213a43',
            lipCol: prog.unlocked ? '#0c2622' : canBuy || canAd ? BS_GREEN_LIP : '#102129',
            lipH: 10,
            borderW: 5,
            radius: 12,
          });
          if (prog.unlocked) {
            drawBrawlText(ctx, '已拥有 · 公平竞技', 183, 62, {
              size: 27,
              color: '#9cffb4',
              strokeW: 7,
            });
          } else if (canBuy) {
            drawBrawlIcon(ctx, 'coin', 64, 62, 52);
            drawBrawlText(ctx, `${sp.unlockCoins}金币解锁`, 214, 62, {
              size: 30,
              color: '#ffffff',
              strokeW: 8,
            });
          } else if (canAd) {
            drawBrawlEmoteIcon(ctx, 'ad_video', 64, 62, 52);
            drawBrawlText(ctx, `看广告解锁 (${adProg}/${adNeed})`, 214, 62, {
              size: 26,
              color: '#ffffff',
              strokeW: 7.5,
              maxWidth: 244,
            });
          } else {
            drawBrawlEmoteIcon(ctx, 'starr_chest', 64, 62, 52);
            drawBrawlText(ctx, `星徽箱 / ${sp.unlockCoins}币`, 214, 62, {
              size: 25,
              color: '#ffe980',
              strokeW: 7,
              maxWidth: 244,
            });
          }
        },
        { scale: 1 - upPress * 0.05, offsetY: upPress * 4 },
      );
    }
  }

  // ================================================================ B2 三大赛事与三转轮词条老虎机页（S2 热带碧海渐变底）
  private drawEventsB2(save: SaveData, dt: number, time: number): void {
    const L = this.L;
    const vp = this.vp;
    this.drawSubBackdropScrim('#19bfd2', '#09495e');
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
          const headIcon: BrawlIconId = i === 0 ? 'crown' : i === 1 ? 'dice' : 'crest_goose';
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
            const stMap = getMapSpec(st.mapId);
            const stDim = getMapDims(st.mapId);
            drawBrawlText(
              ctx,
              stLocked
                ? `先通关第 ${st.id - 1} 关即可解锁`
                : `${stMap.name}(${stDim.sizeLabel}) · ${st.sub}`,
              252,
              artY + artH - 30,
              {
                size: 18,
                color: '#e6f2ff',
                maxWidth: 382,
              },
            );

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
            // 微信合规改造：彻底去除三滚轮老虎机视觉，换为 3 张明快战术卡翻牌展示！
            drawSkewPanel(ctx, 34, artY + 18, 436, 360, {
              skew: -0.02,
              topCol: '#301b6e',
              botCol: '#170c3d',
              lipCol: '#0c0521',
              lipH: 6,
              borderW: 4,
              radius: 14,
              chisel: false,
            });
            drawBrawlText(ctx, '本局三张随机战术卡', 252, artY + 46, {
              size: 23,
              color: '#ffe95c',
              strokeW: 6,
            });
            for (let mIdx = 0; mIdx < 3; mIdx++) {
              const mw = 132;
              const mh = 266;
              const mx = 46 + mIdx * 139;
              const my = artY + 74;
              const spinning = this.reelSpinLeft[mIdx] > 0;
              const mid = this.rolledMutators[mIdx] ?? 'twin';

              drawSkewPanel(ctx, mx, my, mw, mh, {
                skew: -0.03,
                topCol: spinning ? '#5a2be0' : '#26449e',
                botCol: spinning ? '#2c1075' : '#122259',
                lipCol: '#091233',
                lipH: 6,
                borderW: 4,
                borderCol: spinning ? '#ffe938' : BS_INK,
                radius: 12,
                chisel: false,
              });

              if (spinning) {
                drawBrawlIcon(ctx, 'dice', mx + mw * 0.5, my + 112, 74, this.reelPhase * 0.4);
                drawBrawlText(ctx, '翻牌中...', mx + mw * 0.5, my + 196, {
                  size: 20,
                  color: '#ffe94a',
                  strokeW: 5.5,
                });
              } else {
                drawBrawlIcon(ctx, MUTATOR_ICON_MAP[mid], mx + mw * 0.5, my + 84, 92);
                drawBrawlText(ctx, MUTATOR_TEXT[mid].name, mx + mw * 0.5, my + 168, {
                  size: 21,
                  color: '#ffe84d',
                  strokeW: 6,
                  maxWidth: mw - 12,
                });
                drawBrawlText(ctx, MUTATOR_TEXT[mid].short, mx + mw * 0.5, my + 216, {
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
            drawBrawlIcon(ctx, 'dice', 164, footY + 79, 46);
            drawBrawlText(ctx, spinningBucket >= 0 ? '翻牌切换中...' : '重抽战术卡', 286, footY + 79, {
              size: 27,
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
            const bMap = getMapSpec(bst.mapId);
            const bDim = getMapDims(bst.mapId);
            drawBrawlText(
              ctx,
              `战场：${bMap.name} (${bDim.sizeLabel} · ${BIOME_NAME[bst.biome]})`,
              252,
              artY + artH - 28,
              {
                size: 18,
                color: '#ffe4dc',
                maxWidth: 376,
              },
            );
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
    const sweepCycle = PERF.tier === 'ultra' ? (time * 0.4) % 1 : 1;
    const sweepPhase = sweepCycle < 0.36 ? sweepCycle / 0.36 : 0;
    const sweepBucketEv = PERF.tier === 'ultra' ? Math.round(sweepPhase * 8) : 0;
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
      `evGoB2v4|${goTxt}|${sweepBucketEv}`,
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
    this.drawSubBackdropScrim('#19bfd2', '#09495e');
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
          topCol: BS_NAVY_TOP,
          botCol: BS_NAVY_BOT,
          lipCol: BS_NAVY_LIP,
          lipH: 9,
          borderW: 5.0,
          radius: 16,
        });

        drawSkewPanel(ctx, 28, 8, 940, 74, {
          skew: -0.16,
          topCol: BS_BLUE_TOP,
          botCol: BS_BLUE_BOT,
          lipCol: BS_BLUE_LIP,
          lipH: 7,
          borderW: 4.8,
          radius: 12,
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

        // 右上翻页提示独立小胶囊
        drawSkewPanel(ctx, 1002, 14, 456, 40, {
          skew: -0.14,
          topCol: BS_NAVY_TOP,
          botCol: BS_NAVY_BOT,
          lipH: 3,
          borderW: 3.5,
          radius: 9,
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
          } else if (td.emoteId) {
            drawBrawlEmoteIcon(ctx, EMOTE_SPECS[td.emoteId].icon, curX + cw * 0.5, cy + 108, 124);
          } else if (td.graveId) {
            drawGraveIcon(ctx, td.graveId, curX + cw * 0.5, cy + 108, 124);
          } else if (td.kind === 'chest') {
            drawBrawlEmoteIcon(ctx, 'starr_chest', curX + cw * 0.5, cy + 108, 124);
          } else {
            drawBrawlIcon(ctx, 'coin', curX + cw * 0.5, cy + 108, 124);
          }

          const heroAlreadyOwned = !!(td.heroId && save.heroes[td.heroId]?.unlocked && !claimed);
          const itemLabel = heroAlreadyOwned ? '已拥有 → 金币 ×260' : td.label;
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

  // ================================================================ B4 Supercell 标准 5 档 4 击星徽箱演出页（含 i 概率公示弹窗 + 每日广告加赠）
  private drawChestB4(
    save: SaveData,
    dt: number,
    time: number,
    chestState:
      | {
          opened: boolean;
          tapCount: number;
          maxTaps?: number;
          lastUpgraded?: boolean;
          visualTier: CosmeticRarity;
          result: ChestRewardResult | null;
        }
      | undefined,
  ): void {
    const L = this.L;
    const vp = this.vp;
    const opened = !!chestState?.opened;
    const res = chestState?.result ?? null;
    const vTier: CosmeticRarity = chestState?.visualTier ?? 'rare';
    const tierSpec = STARR_TIERS[vTier];
    const maxTaps = chestState?.maxTaps ?? 4;
    const tapCount = chestState?.tapCount ?? 0;
    const tapsLeft = Math.max(0, maxTaps - tapCount);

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

    // 右上角：微信合规强制透明「i 概率公示」按钮（随时可查 50/28/15/5/2 掉率）
    this.qChestOddsBtn.place(L, vp, 1140, 18, 170, 66, 1, 0, 'chestOddsBtnS2', ctx => {
      drawSkewPanel(ctx, 8, 6, 154, 52, {
        skew: -0.14,
        topCol: BS_NAVY_TOP,
        botCol: BS_NAVY_BOT,
        lipCol: BS_NAVY_LIP,
        lipH: 5,
        borderW: 4,
        radius: 10,
      });
      drawBrawlText(ctx, 'i 概率公示', 85, 32, { size: 22, color: '#ffffff', strokeW: 6 });
    });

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
        'chestBackB4v22',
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

    const starCount = STARR_TIER_ORDER.indexOf(vTier) + 1;
    this.qChestRibbon.place(
      L,
      vp,
      250,
      8,
      880,
      204,
      0.5,
      0,
      `chRibB4v22|${opened}|${vTier}|${tapCount}|${!!chestState?.lastUpgraded}|${res?.tierLabel ?? ''}`,
      ctx => {
        drawSkewPanel(ctx, 48, 14, 784, 134, {
          skew: -0.14,
          topCol: tierSpec.topHex,
          botCol: tierSpec.botHex,
          lipCol: tierSpec.lipHex,
          lipH: 11,
          borderW: 5.5,
          radius: 14,
          bevel: 10,
          glowCol: vTier === 'legendary' || vTier === 'mythic' ? '#ffe938' : undefined,
        });

        for (let s = 0; s < starCount; s++) {
          drawBrawlIcon(ctx, 'star', 116 + s * 46, 76, 52);
        }
        const mainTxt =
          opened && res
            ? `${res.tierLabel}大爆!`
            : tapCount === 0
              ? '星徽宝箱 · 准备!'
              : chestState?.lastUpgraded
                ? `升阶! ${tierSpec.label}!`
                : `${tierSpec.label} 蓄能!`;
        drawBrawlText(ctx, mainTxt, 520, 66, {
          size: 48,
          color: '#ffee42',
          botColor: '#ffffff',
          strokeW: 12,
          shadowY: 6,
          maxWidth: 460,
        });
        const subTxt = opened
          ? '纯外观奖励已入库 · 公平零数值加成'
          : tapsLeft > 0
            ? `点击屏幕猛敲充能，有机会跃迁稀有度! (剩 ${tapsLeft} 击)`
            : '充能完毕! 再点一下立即掀盖开奖!';
        drawBrawlText(ctx, subTxt, 440, 124, {
          size: 24,
          color: '#ffffff',
          strokeW: 6.5,
        });

        // 4 颗 Supercell 能量击点指示器
        if (!opened) {
          for (let k = 0; k < maxTaps; k++) {
            const cx = 350 + k * 60;
            const cy = 176;
            const lit = k < tapCount;
            ctx.beginPath();
            ctx.arc(cx, cy, 16, 0, Math.PI * 2);
            ctx.fillStyle = lit ? '#ffe842' : 'rgba(12, 20, 48, 0.72)';
            ctx.fill();
            ctx.lineWidth = 4;
            ctx.strokeStyle = BS_INK;
            ctx.stroke();
          }
        }
      },
    );

    if (opened && res) {
      const pop = Math.max(0.1, this.chestPopSp.step(1, dt));
      const lootStep = Math.min(2, Math.floor(this.chestRevealAge / 0.14));

      // 左侧战利品主卡（按掉落类型展示：鸭鹅外观 / 嘲讽表情 / 阵亡墓碑 / 大额金币）
      this.qChestHeroCard.place(
        L,
        vp,
        48,
        228,
        420,
        466,
        0,
        0.5,
        `chDropB4v22|${res.rewardKind}|${res.heroId}|${res.emoteId ?? ''}|${res.graveId ?? ''}|${res.coinsAdded}`,
        ctx => {
          drawSkewPanel(ctx, 20, 32, 380, 412, {
            skew: -0.06,
            topCol: tierSpec.topHex,
            botCol: tierSpec.botHex,
            lipCol: tierSpec.lipHex,
            lipH: 12,
            borderW: 5.5,
            radius: 18,
            bevel: 10,
            glowCol: '#ffe938',
          });
          drawBrawlIcon(ctx, 'crown', 84, 34, 78, -0.2);
          drawBrawlText(ctx, res.unlockedNew ? '解锁全新装扮!' : '星徽金币大礼!', 218, 82, {
            size: 32,
            color: '#ffffff',
            strokeW: 8.5,
          });
          if (res.rewardKind === 'emote' && res.emoteId) {
            drawBrawlEmoteIcon(ctx, EMOTE_SPECS[res.emoteId].icon, 210, 224, 196);
          } else if (res.rewardKind === 'grave' && res.graveId) {
            drawGraveIcon(ctx, res.graveId, 210, 224, 196);
          } else if (res.rewardKind === 'hero') {
            drawHeroPortrait(ctx, res.heroId, 210, 224, 210);
          } else {
            drawBrawlIcon(ctx, 'coin', 210, 224, 186);
          }
          drawSkewPanel(ctx, 38, 356, 344, 68, {
            skew: -0.08,
            topCol: BS_NAVY_TOP,
            botCol: BS_NAVY_BOT,
            lipCol: BS_NAVY_LIP,
            lipH: 6,
            borderW: 4.5,
            radius: 12,
          });
          drawBrawlText(ctx, res.rewardTitle, 210, 390, {
            size: 27,
            color: '#ffe94a',
            strokeW: 7.5,
            maxWidth: 312,
          });
        },
        { scale: pop },
      );

      // 右侧战利品卡（纯金币 + 装扮入库提示，零宝石、零能量卡！）
      this.qChestLootStack.place(
        L,
        vp,
        1066,
        304,
        444,
        320,
        1,
        0.5,
        `chLootB4v22|${res.coinsAdded}|${res.rewardTitle}|${lootStep}`,
        ctx => {
          if (lootStep >= 1) {
            drawSkewPanel(ctx, 24, 24, 396, 118, {
              skew: -0.10,
              topCol: BS_YELLOW_TOP,
              botCol: BS_YELLOW_BOT,
              lipCol: BS_YELLOW_LIP,
              lipH: 9,
              borderW: 5,
              radius: 14,
              bevel: 8,
            });
            drawBrawlIcon(ctx, 'coin', 96, 83, 94);
            drawBrawlText(ctx, `金币 +${res.coinsAdded}`, 268, 83, {
              size: 40,
              color: '#ffffff',
              strokeW: 9.5,
            });
          }
          if (lootStep >= 2) {
            drawSkewPanel(ctx, 24, 168, 396, 116, {
              skew: -0.10,
              topCol: BS_SKY_TOP,
              botCol: BS_SKY_BOT,
              lipCol: BS_SKY_LIP,
              lipH: 9,
              borderW: 5,
              radius: 14,
              bevel: 8,
            });
            drawBrawlEmoteIcon(ctx, 'starr_chest', 96, 226, 88);
            drawBrawlText(ctx, res.unlockedNew ? '已入库个性装扮厅' : '可兑换心仪装扮', 268, 226, {
              size: 26,
              color: '#ffffff',
              strokeW: 7,
              maxWidth: 256,
            });
          }
        },
        { scale: pop },
      );

      const clPress = this.chestClaimSp.step(0, dt);
      const agPress = this.chestAgainSp.step(0, dt);
      const sweepCycle = PERF.tier === 'ultra' ? (time * 0.45) % 1 : 1;
      const sweepPhase = sweepCycle < 0.36 ? sweepCycle / 0.36 : 0;
      const sweepBucketCh = PERF.tier === 'ultra' ? Math.round(sweepPhase * 8) : 0;

      this.qChestClaimBtn.place(
        L,
        vp,
        156,
        864,
        420,
        142,
        0.5,
        1,
        `chClaimB4v22|${sweepBucketCh}`,
        ctx => {
          drawSkewPanel(ctx, 12, 10, 396, 108, {
            skew: -0.16,
            topCol: BS_GREEN_TOP,
            botCol: BS_GREEN_BOT,
            lipCol: BS_GREEN_LIP,
            lipH: 12,
            borderW: 5.2,
            radius: 14,
            bevel: 10,
          });
          if (sweepPhase > 0) drawSweepSheen(ctx, 12, 10, 396, 108, sweepPhase, -0.16, 0.32);
          drawBrawlText(ctx, '收下奖励!', 210, 64, {
            size: 42,
            color: '#ffffff',
            strokeW: 10,
            shadowY: 5,
          });
        },
        { scale: 1 - clPress * 0.05, offsetY: clPress * 5 },
      );

      if (!save.dailyAdChestUsed) {
        this.qChestAdBtn.place(L, vp, 594, 864, 386, 142, 0.5, 1, 'chAdBtnV22', ctx => {
          drawSkewPanel(ctx, 10, 10, 366, 108, {
            skew: -0.16,
            topCol: BS_SKY_TOP,
            botCol: BS_SKY_BOT,
            lipCol: BS_SKY_LIP,
            lipH: 12,
            borderW: 5.2,
            radius: 14,
            bevel: 10,
          });
          drawBrawlEmoteIcon(ctx, 'ad_video', 72, 64, 62);
          drawBrawlText(ctx, '广告再领1箱', 228, 64, {
            size: 32,
            color: '#ffffff',
            strokeW: 8.5,
          });
        });
      }

      const againTxt =
        save.chests > 0
          ? `再开一箱 (免费×${save.chests})`
          : save.coins >= CHEST_COIN_COST
            ? `再开一箱 (${CHEST_COIN_COST}币)`
            : '返回大厅';
      this.qChestAgainBtn.place(
        L,
        vp,
        save.dailyAdChestUsed ? 640 : 996,
        864,
        420,
        142,
        0.5,
        1,
        `chAgainB4v22|${againTxt}|${save.dailyAdChestUsed}`,
        ctx => {
          drawSkewPanel(ctx, 12, 10, 396, 108, {
            skew: -0.16,
            topCol: BS_YELLOW_TOP,
            botCol: BS_YELLOW_BOT,
            lipCol: BS_YELLOW_LIP,
            lipH: 12,
            borderW: 5.2,
            radius: 14,
            bevel: 10,
          });
          drawBrawlText(ctx, againTxt, 210, 64, {
            size: 33,
            color: '#ffffff',
            strokeW: 8.5,
            maxWidth: 360,
          });
        },
        { scale: 1 - agPress * 0.05, offsetY: agPress * 5 },
      );
    }

    // 合规概率公示弹窗（点击右上 i 按钮展开，点任意处关闭）
    if (this.chestOddsOpen) {
      this.qChestOddsModal.place(L, vp, 298, 180, 940, 660, 0.5, 0.5, 'chestOddsModalS2', ctx => {
        drawSkewPanel(ctx, 12, 12, 916, 632, {
          skew: -0.02,
          topCol: BS_NAVY_TOP,
          botCol: BS_NAVY_BOT,
          lipCol: BS_NAVY_LIP,
          lipH: 10,
          borderW: 5.5,
          radius: 18,
          glowCol: '#4ef2f4',
        });
        drawBrawlText(ctx, '星徽宝箱概率公示 (全免费 · 零数值加成)', 470, 64, {
          size: 32,
          color: '#ffe94a',
          strokeW: 8,
        });
        drawBrawlText(ctx, '通过每日 3 胜、荣誉进度、战令或观看激励视频免费获取，无付费入口', 470, 108, {
          size: 20,
          color: '#c8f6f8',
          strokeW: 5,
        });
        for (let i = 0; i < STARR_TIER_ORDER.length; i++) {
          const tid = STARR_TIER_ORDER[i];
          const ts = STARR_TIERS[tid];
          const ry = 148 + i * 86;
          drawSkewPanel(ctx, 42, ry, 856, 72, {
            skew: -0.04,
            topCol: '#0d4454',
            botCol: '#072c38',
            lipH: 4,
            borderW: 3.5,
            borderCol: ts.colorHex,
            radius: 10,
            stickerRim: false,
          });
          drawBrawlText(ctx, `${ts.label}`, 152, ry + 36, {
            size: 26,
            color: ts.colorHex,
            strokeW: 6.5,
          });
          drawBrawlText(ctx, `${ts.probPct}%`, 316, ry + 36, {
            size: 30,
            color: '#ffffff',
            strokeW: 7.5,
          });
          drawBrawlText(ctx, ts.poolDesc, 620, ry + 36, {
            size: 21,
            color: '#e6fafc',
            strokeW: 5.5,
            maxWidth: 480,
          });
        }
        drawBrawlText(ctx, '点击任意处关闭', 470, 602, {
          size: 22,
          color: '#7ef6f8',
          strokeW: 5.5,
        });
      });
    }
  }

  // ================================================================ B5 联机对战大厅（1v1 匹配 + 4 位房号建房与数字键盘进房）
  private drawOnlineB5(save: SaveData, dt: number, time: number): void {
    const L = this.L;
    const vp = this.vp;
    this.drawSubBackdropScrim('#19bfd2', '#09495e');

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
