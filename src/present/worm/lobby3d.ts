// 《嘎嘎乱炸》Supercell（荒野乱斗 × 爆裂小队）级纯 3D 实物主界面与四大元系统面板（WormLobby）
// 核心构图范式：
// 1. 中央微距 3D 冠军广场展台（支持拖拽 360° 旋转队长、点按欢呼高跳、左右秒切出战队长）
// 2. 左上【荣誉征程之路】（奖杯进度液柱条 + 节点一键领奖） | 右上【金币 + 宝石双货币栏 + 3D 图鉴入口】
// 3. 左侧竖排系统功能坞（带实时红点提示）：【英雄小队】 / 【战令悬赏】 / 【爆裂宝箱】
// 4. 右下黄金双联锚点：【三大赛事与选关牌匾】 + 巨型明黄琥珀 3D 【对战出击！】主按钮
// 严格遵守：100% 3D 立体受光实物构件、无暗色全屏遮罩、按钮顶面零文字（文字统一以 16 号像素字绘于旁侧/牌匾槽内）。
import * as THREE from 'three';
import {
  BOSS_STAGE_IDS,
  CAMPAIGN_STAGES,
  CHAPTER_NAMES,
  CHEST_COIN_COST,
  HERO_IDS,
  HERO_SPECS,
  PASS_TOKENS_PER_TIER,
  QUEST_DEFS,
  canUpgradeHero,
  computeHeroStats,
  getStageSpec,
  hasAnyHeroUpgradeable,
  hasAnyQuestOrPassClaimable,
  heroCardsNeed,
  heroCoinsNeed,
  heroEvoStars,
  isPassChestClaimable,
  isQuestClaimable,
  nextClaimableJourney,
  nextUpcomingJourney,
  questTarget,
  totalSquadPower,
  totalStarsEarned,
  type ChestRewardResult,
  type HeroId,
  type LobbyEventMode,
  type QuestId,
  type SaveData,
} from '../../core/worm/campaign';
import { MUTATOR_IDS, type MutatorId } from '../../core/worm/data';
import { BIOME_NAME, MUTATOR_TEXT, TITLE } from '../../core/worm/names';
import type { UiLayer } from '../ui3d/layer';
import { Spring } from '../ui3d/vox';
import type { PlazaFocusMode } from './plaza3d';
import {
  AMBER_LAMP,
  BAKELITE,
  BRASS,
  BRASS_BRIGHT,
  BRASS_DARK,
  DANGER_LAMP,
  IRON_DARK,
  OLIVE_DARK,
  OLIVE_HI,
  OLIVE_STEEL,
  ORANGE_LAMP,
  PINE_WARM,
  TEAM_BLUE,
  TEAM_RED,
  TXT_BLUE,
  TXT_BRASS,
  TXT_CREAM,
  TXT_DANGER,
  TXT_MUTED,
  WALNUT,
  WALNUT_DEEP,
  buildBlocks,
  crateBoxBlocks,
  disposeUi,
  label,
  lampPart,
  matLamp,
  matSolid,
  mount,
  solidPart,
  uiGroup,
  type BoxSpec,
} from './uiKit';
import { buildWormSpecimen } from './wormBody';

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

function makeStarBlocks(z: number, scale = 1, color = BRASS_BRIGHT): BoxSpec[] {
  const s = scale;
  return [
    [0, 0, 14 * s, 14 * s, z, 4.5 * s, color],
    [0, 0, 19 * s, 6.5 * s, z + 0.8 * s, 4.2 * s, color],
    [0, 0, 6.5 * s, 19 * s, z + 0.8 * s, 4.2 * s, color],
    [0, 0, 8 * s, 8 * s, z + 2.4 * s, 3.5 * s, AMBER_LAMP],
  ];
}

export class WormLobby {
  mode: LobbySubScreen = 'home';
  inspectHeroId: HeroId = 'snowball';
  rolledMutators: MutatorId[] = ['twin', 'roast', 'swap'];

  private W = 1280;
  private H = 720;
  private k = 1;
  private actions: LobbyActions;
  private activeTextKeys = new Set<string>();

  // ---------------- 顶栏共享 3D 构件（左上荣誉征程 + 右上金币/宝石/图鉴） ----------------
  private journeyBarRig: THREE.Group;
  private journeyFillMesh: THREE.Mesh;
  private journeyBadgeSpin: THREE.Group;
  private journeyPulseDot: THREE.Mesh;

  private coinRig: THREE.Group;
  private coinSpin: THREE.Group;
  private gemRig: THREE.Group;
  private gemSpin: THREE.Group;
  private galleryBtnRig: THREE.Group;
  private galleryMiniDuck: THREE.Group;

  // ---------------- 主大厅（home）专属 3D 构件 ----------------
  private sideBrawlerRig: THREE.Group;
  private sideBrawlerCap: THREE.Group;
  private sideBrawlerDot: THREE.Mesh;

  private sideQuestRig: THREE.Group;
  private sideQuestCap: THREE.Group;
  private sideQuestDot: THREE.Mesh;

  private sideChestRig: THREE.Group;
  private sideChestCap: THREE.Group;
  private sideChestDot: THREE.Mesh;

  private heroPrevRig: THREE.Group;
  private heroPrevCap: THREE.Group;
  private heroNextRig: THREE.Group;
  private heroNextCap: THREE.Group;
  private heroPlateRig: THREE.Group;

  private eventCardRig: THREE.Group;
  private eventCardCap: THREE.Group;
  private playBtnRig: THREE.Group;
  private playPlunger: THREE.Group;

  // ---------------- 子面板通用返回钮 ----------------
  private subBackRig: THREE.Group;
  private subBackCap: THREE.Group;

  // ---------------- 英雄小队面板（brawlers）3D 构件 ----------------
  private brawlerBoardRig: THREE.Group;
  private brawlerCardFill: THREE.Mesh;
  private heroSlotRigs: THREE.Group[] = [];
  private heroSlotBorders: THREE.Mesh[] = [];
  private heroSlotDots: THREE.Mesh[] = [];
  private btnEquipRig: THREE.Group;
  private btnEquipCap: THREE.Group;
  private btnUpgradeRig: THREE.Group;
  private btnUpgradeCap: THREE.Group;

  // ---------------- 赛事选关面板（events）3D 构件 ----------------
  private eventTabRigs: THREE.Group[] = [];
  private eventTabCaps: THREE.Group[] = [];
  private eventDetailRig: THREE.Group;
  private eventStars: THREE.Mesh[] = [];
  private evPrevRig: THREE.Group;
  private evPrevCap: THREE.Group;
  private evNextRig: THREE.Group;
  private evNextCap: THREE.Group;
  private evStartRig: THREE.Group;
  private evStartCap: THREE.Group;

  // ---------------- 战令与征程面板（quests）3D 构件 ----------------
  private passHeaderRig: THREE.Group;
  private passFillMesh: THREE.Mesh;
  private passClaimBtnRig: THREE.Group;
  private passClaimCap: THREE.Group;
  private questRowRigs: THREE.Group[] = [];
  private questRowFills: THREE.Mesh[] = [];
  private questRowDots: THREE.Mesh[] = [];

  // ---------------- 爆裂三连点开箱页（chest）3D 构件 ----------------
  private chestHintPlaqueRig: THREE.Group;
  private chestAgainRig: THREE.Group;
  private chestAgainCap: THREE.Group;

  // 弹簧与手势状态
  private playSp = new Spring(290, 17);
  private evCardSp = new Spring(310, 18);
  private sideSp = [new Spring(310, 18), new Spring(310, 18), new Spring(310, 18)];
  private arrowLSp = new Spring(320, 18);
  private arrowRSp = new Spring(320, 18);
  private subBackSp = new Spring(310, 18);
  private equipSp = new Spring(300, 18);
  private upgSp = new Spring(300, 18);
  private evStartSp = new Spring(290, 18);
  private passClaimSp = new Spring(300, 18);
  private chestAgainSp = new Spring(300, 18);

  private draggingHero = false;
  private dragPid = -1;
  private dragStartX = 0;
  private dragStartY = 0;
  private dragLastX = 0;
  private dragMoved = 0;

  // 布局坐标缓存
  private posJourney = { x: 185, y: 44, w: 296, h: 48 };
  private posCoin = { x: 910, y: 42 };
  private posGem = { x: 1085, y: 42 };
  private posGallery = { x: 1218, y: 42, r: 34 };

  private posSide = [
    { x: 78, y: 210, r: 44 },
    { x: 78, y: 345, r: 44 },
    { x: 78, y: 480, r: 44 },
  ];
  private posHeroPrev = { x: 430, y: 390, r: 32 };
  private posHeroNext = { x: 850, y: 390, r: 32 };
  private posHeroPlate = { x: 640, y: 585 };
  private posEventCard = { x: 855, y: 632, w: 256, h: 72 };
  private posPlayBtn = { x: 1126, y: 628, w: 196, h: 82 };

  private posSubBack = { x: 82, y: 646, r: 42 };

  // Brawlers 右侧面板坐标
  private posBrawlerBoard = { x: 845, y: 255 };
  private posHeroSlots: Array<{ x: number; y: number }> = [];
  private posBtnEquip = { x: 725, y: 636, w: 150, h: 58 };
  private posBtnUpg = { x: 955, y: 636, w: 170, h: 58 };

  // Events 赛事页坐标
  private posEventTabs: Array<{ x: number; y: number }> = [];
  private posEvDetail = { x: 640, y: 455 };
  private posEvPrev = { x: 350, y: 455, r: 36 };
  private posEvNext = { x: 930, y: 455, r: 36 };
  private posEvStart = { x: 640, y: 636, w: 196, h: 66 };

  // Quests 战令征程页坐标
  private posPassHeader = { x: 640, y: 175 };
  private posPassClaim = { x: 925, y: 175, r: 46 };
  private posQuestRows: Array<{ x: number; y: number }> = [];

  // Chest 开箱页坐标
  private posChestPlaque = { x: 640, y: 148 };
  private posChestAgain = { x: 640, y: 638, w: 196, h: 64 };

  constructor(private L: UiLayer, actions: LobbyActions = {}) {
    this.actions = actions;

    // 1. 顶栏构件
    this.journeyBarRig = uiGroup(L, { noTilt: true });
    this.journeyFillMesh = lampPart(0x47d6ff, 1.55, 1, 12, 4);
    this.journeyBadgeSpin = new THREE.Group();
    this.journeyPulseDot = lampPart(DANGER_LAMP, 2.0, 12, 12, 6);
    this.buildJourneyBar();

    this.coinRig = uiGroup(L, { noTilt: true });
    this.coinSpin = new THREE.Group();
    this.buildCurrencyPlaque(this.coinRig, this.coinSpin, 'coin');

    this.gemRig = uiGroup(L, { noTilt: true });
    this.gemSpin = new THREE.Group();
    this.buildCurrencyPlaque(this.gemRig, this.gemSpin, 'gem');

    this.galleryBtnRig = uiGroup(L);
    this.galleryMiniDuck = new THREE.Group();
    this.buildGalleryButton();

    // 2. 左侧三大系统功能坞
    this.sideBrawlerRig = uiGroup(L);
    this.sideBrawlerCap = new THREE.Group();
    this.sideBrawlerDot = lampPart(DANGER_LAMP, 2.1, 13, 13, 6);
    this.buildSideDockBtn(this.sideBrawlerRig, this.sideBrawlerCap, this.sideBrawlerDot, 'brawlers');

    this.sideQuestRig = uiGroup(L);
    this.sideQuestCap = new THREE.Group();
    this.sideQuestDot = lampPart(DANGER_LAMP, 2.1, 13, 13, 6);
    this.buildSideDockBtn(this.sideQuestRig, this.sideQuestCap, this.sideQuestDot, 'quests');

    this.sideChestRig = uiGroup(L);
    this.sideChestCap = new THREE.Group();
    this.sideChestDot = lampPart(AMBER_LAMP, 2.0, 13, 13, 6);
    this.buildSideDockBtn(this.sideChestRig, this.sideChestCap, this.sideChestDot, 'chest');

    // 3. 中央英雄切换与铭牌座
    this.heroPrevRig = uiGroup(L);
    this.heroPrevCap = new THREE.Group();
    this.buildArrowButton(this.heroPrevRig, this.heroPrevCap, -1, 48);

    this.heroNextRig = uiGroup(L);
    this.heroNextCap = new THREE.Group();
    this.buildArrowButton(this.heroNextRig, this.heroNextCap, 1, 48);

    this.heroPlateRig = uiGroup(L, { noTilt: true });
    this.buildHeroNameplate();

    // 4. 右下荒野乱斗式【赛事卡 + 琥珀金巨型出击钮】
    this.eventCardRig = uiGroup(L);
    this.eventCardCap = new THREE.Group();
    this.buildEventSelectorCard();

    this.playBtnRig = uiGroup(L);
    this.playPlunger = new THREE.Group();
    this.buildSupercellPlayButton();

    // 5. 子面板通用返回按钮
    this.subBackRig = uiGroup(L);
    this.subBackCap = new THREE.Group();
    this.buildBackButton();

    // 6. 英雄小队详情与花名册面板
    this.brawlerBoardRig = uiGroup(L, { noTilt: true });
    this.brawlerCardFill = lampPart(0x52e878, 1.55, 1, 11, 4);
    this.btnEquipRig = uiGroup(L);
    this.btnEquipCap = new THREE.Group();
    this.btnUpgradeRig = uiGroup(L);
    this.btnUpgradeCap = new THREE.Group();
    this.buildBrawlerPanel();

    // 7. 三大赛事与选关面板
    this.eventDetailRig = uiGroup(L, { noTilt: true });
    this.evPrevRig = uiGroup(L);
    this.evPrevCap = new THREE.Group();
    this.evNextRig = uiGroup(L);
    this.evNextCap = new THREE.Group();
    this.evStartRig = uiGroup(L);
    this.evStartCap = new THREE.Group();
    this.buildEventsPanel();

    // 8. 战令悬赏与征程领奖面板
    this.passHeaderRig = uiGroup(L, { noTilt: true });
    this.passFillMesh = lampPart(AMBER_LAMP, 1.65, 1, 12, 4);
    this.passClaimBtnRig = uiGroup(L);
    this.passClaimCap = new THREE.Group();
    this.buildQuestsPanel();

    // 9. 爆裂开箱顶匾与续开按钮
    this.chestHintPlaqueRig = uiGroup(L, { noTilt: true });
    this.chestAgainRig = uiGroup(L);
    this.chestAgainCap = new THREE.Group();
    this.buildChestPanel();

    this.layout(this.W, this.H);
  }

  // ================================================================ 3D 实物构件装配（零按钮表面文字！）

  private buildJourneyBar(): void {
    const W = 286;
    const H = 48;
    this.journeyBarRig.add(
      buildBlocks([
        ...crateBoxBlocks(W, H, 13, { slats: 2, frameW: 4.5, cornerArm: 10 }),
        [18, 0, 212, 32, 2.2, 3, WALNUT_DEEP],
        // 奖杯进度液柱暗槽
        [24, -8, 184, 12, 3.8, 3, IRON_DARK],
      ]),
    );
    this.journeyFillMesh.position.set(-68, -8, 5.2);
    this.journeyBarRig.add(this.journeyFillMesh);

    // 左侧立体旋转金奖杯徽章
    const cup = buildBlocks([
      [0, -10, 14, 4, 0, 8, BRASS_DARK],
      [0, -5, 6, 7, 0, 6, BRASS],
      [0, 4, 18, 13, 0, 12, BRASS_BRIGHT],
      [-11, 5, 4, 9, 0, 4, BRASS],
      [11, 5, 4, 9, 0, 4, BRASS],
    ]);
    this.journeyBadgeSpin.position.set(-112, 0, 7.5);
    this.journeyBadgeSpin.add(cup);
    this.journeyBarRig.add(this.journeyBadgeSpin);

    this.journeyPulseDot.position.set(W / 2 - 8, H / 2 - 4, 9);
    this.journeyPulseDot.rotation.z = Math.PI / 4;
    this.journeyBarRig.add(this.journeyPulseDot);
  }

  private buildCurrencyPlaque(rig: THREE.Group, spin: THREE.Group, kind: 'coin' | 'gem'): void {
    rig.add(
      buildBlocks([
        ...crateBoxBlocks(138, 42, 12, { slats: 2, frameW: 4, cornerArm: 9 }),
        [14, 0, 94, 26, 2.2, 3, WALNUT_DEEP],
      ]),
    );
    if (kind === 'coin') {
      const coinMesh = buildBlocks(
        [[0, 0, 5, 11, 0, 5.5, AMBER_LAMP]],
        [
          { x: 0, y: 0, z: 0, rFront: 12, rBack: 12, depth: 4.2, color: BRASS_BRIGHT },
          { x: 0, y: 0, z: 0, rFront: 8.5, rBack: 8.5, depth: 5.0, color: BRASS },
        ],
      );
      spin.add(coinMesh);
    } else {
      // 荒野乱斗风亮青翠绿切面宝石晶体！
      const gemMesh = buildBlocks([
        [0, 0, 15, 15, 0, 8, 0x2ee88a],
        [0, 0, 10, 20, 0.8, 6, 0x67ffba],
        [0, 0, 20, 10, 0.8, 6, 0x1cb86a],
      ]);
      gemMesh.rotation.z = Math.PI / 4;
      spin.add(gemMesh);
    }
    spin.position.set(-44, 0, 6.5);
    rig.add(spin);
  }

  private buildGalleryButton(): void {
    this.galleryBtnRig.add(
      buildBlocks(
        [
          ...crateBoxBlocks(64, 46, 12, { slats: 2, frameW: 4, cornerArm: 9 }),
          [0, 0, 46, 30, 2.0, 3, WALNUT_DEEP],
        ],
        [{ x: 0, y: -7, z: 5.2, rFront: 12, rBack: 13, depth: 3.2, color: BRASS }],
      ),
    );
    const duckSpec = buildWormSpecimen(0, 2, null, 'duck', { bird: 'duck', slot: 2 });
    duckSpec.scale.setScalar(28);
    duckSpec.position.set(0, -8, 8);
    this.galleryMiniDuck.add(duckSpec);
    this.galleryBtnRig.add(this.galleryMiniDuck);
  }

  private buildSideDockBtn(
    rig: THREE.Group,
    cap: THREE.Group,
    dot: THREE.Mesh,
    kind: 'brawlers' | 'quests' | 'chest',
  ): void {
    rig.add(
      buildBlocks([
        ...crateBoxBlocks(78, 66, 14, { slats: 2, frameW: 4.5, cornerArm: 11 }),
        [0, 0, 60, 48, 2.2, 3, BAKELITE],
      ]),
    );
    cap.position.set(0, 0, 6.2);
    const bgCol = kind === 'brawlers' ? TEAM_BLUE : kind === 'quests' ? OLIVE_STEEL : PINE_WARM;
    const iconBlocks: BoxSpec[] = [[0, 0, 54, 42, 0, 5.5, bgCol]];

    if (kind === 'brawlers') {
      // 英雄小队徽章：军绿钢盔 + 觉醒金星浮雕
      iconBlocks.push(
        [0, -4, 30, 6, 4.2, 4, OLIVE_DARK],
        [0, 3, 26, 12, 4.2, 4, OLIVE_HI],
        ...makeStarBlocks(5.8, 0.65, BRASS_BRIGHT),
      );
    } else if (kind === 'quests') {
      // 战令任务板：黄铜夹板 + 三道任务亮条
      iconBlocks.push(
        [0, 0, 28, 30, 4.0, 3.5, WALNUT],
        [0, 13, 16, 5, 5.2, 4, BRASS_BRIGHT],
        [0, 4, 20, 4, 5.2, 3.5, AMBER_LAMP],
        [0, -3, 20, 4, 5.2, 3.5, AMBER_LAMP],
        [0, -10, 14, 4, 5.2, 3.5, 0x56f08a],
      );
    } else {
      // 爆裂补给箱微缩立体图标
      iconBlocks.push(
        [0, -4, 32, 18, 4.2, 5, WALNUT],
        [0, 7, 34, 9, 4.4, 5.5, BRASS_BRIGHT],
        [0, 1, 10, 9, 6.2, 4, AMBER_LAMP],
      );
    }
    cap.add(buildBlocks(iconBlocks));
    rig.add(cap);

    dot.position.set(34, 28, 10);
    dot.rotation.z = Math.PI / 4;
    rig.add(dot);
  }

  private buildArrowButton(rig: THREE.Group, cap: THREE.Group, dir: -1 | 1, sz = 54): void {
    rig.add(
      buildBlocks([
        ...crateBoxBlocks(sz, sz, 12, { slats: 2, frameW: 4, cornerArm: 9 }),
        [0, 0, sz - 14, sz - 14, 2.0, 3, BAKELITE],
      ]),
    );
    cap.position.set(0, 0, 5.8);
    const inner = sz - 18;
    cap.add(
      buildBlocks([
        [0, 0, inner, inner, 0, 5, OLIVE_STEEL],
        [dir * -2, 0, 10, 6, 3.8, 3.5, BRASS_BRIGHT],
        [dir * 4, 5, 8, 6, 3.8, 3.5, BRASS],
        [dir * 4, -5, 8, 6, 3.8, 3.5, BRASS],
        [dir * 8, 0, 6, 6, 4.2, 3.8, AMBER_LAMP],
      ]),
    );
    rig.add(cap);
  }

  private buildHeroNameplate(): void {
    this.heroPlateRig.add(
      buildBlocks([
        ...crateBoxBlocks(288, 52, 12, { slats: 2, frameW: 4, cornerArm: 10 }),
        [0, 0, 262, 36, 2.2, 3, WALNUT_DEEP],
      ]),
    );
  }

  private buildEventSelectorCard(): void {
    const W = 246;
    const H = 74;
    this.eventCardRig.add(
      buildBlocks([
        ...crateBoxBlocks(W, H, 15, { slats: 3, frameW: 5, cornerArm: 13 }),
        [0, 0, W - 20, H - 18, 2.2, 3, BAKELITE],
      ]),
    );
    this.eventCardCap.position.set(0, 0, 6.2);
    this.eventCardCap.add(
      buildBlocks([
        [0, 0, W - 26, H - 24, 0, 5.5, 0x234c78],
        [0, (H - 26) / 2, W - 26, 3.2, 1.5, 4.5, 0x5cb8ff],
        // 左侧赛事立体勋章浮雕（零文字！）
        [-84, 0, 32, 32, 3.8, 4, WALNUT_DEEP],
        ...makeStarBlocks(5.2, 0.85, BRASS_BRIGHT).map(
          b => [b[0] - 84, b[1], b[2], b[3], b[4], b[5], b[6]] as BoxSpec,
        ),
      ]),
    );
    this.eventCardRig.add(this.eventCardCap);
  }

  private buildSupercellPlayButton(): void {
    const W = 188;
    const H = 82;
    this.playBtnRig.add(
      buildBlocks([
        ...crateBoxBlocks(W, H, 18, { slats: 3, frameW: 5.5, cornerArm: 15 }),
        [0, 0, W - 20, H - 18, 2.4, 3.5, BAKELITE],
      ]),
    );
    // Supercell 招牌高饱和琥珀亮金巨型开战按压块（零文字，中央镶嵌立体交叉火炮准星勋章！）
    this.playPlunger.position.set(0, 0, 8.2);
    this.playPlunger.add(
      buildBlocks([
        [0, 0, W - 28, H - 26, 0, 8.0, 0xf5a618],
        [0, 4, W - 36, H - 36, 1.5, 6.5, 0xffca3a],
        [0, (H - 28) / 2, W - 28, 4, 2.2, 6, 0xffe985],
        [0, -(H - 28) / 2, W - 28, 4, 2.2, 6, BRASS_DARK],
        // 中央立体火炮剑盾徽记（纯几何浮雕，文字放按钮正下方）
        [0, 0, 38, 10, 5.8, 4.5, TEAM_RED],
        [0, 0, 10, 32, 5.8, 4.5, TEAM_RED],
        [0, 0, 16, 16, 6.8, 5, BRASS_BRIGHT],
      ]),
    );
    this.playBtnRig.add(this.playPlunger);
  }

  private buildBackButton(): void {
    this.subBackRig.add(
      buildBlocks([
        ...crateBoxBlocks(76, 52, 13, { slats: 2, frameW: 4.5, cornerArm: 10 }),
        [0, 0, 58, 36, 2.0, 3, BAKELITE],
      ]),
    );
    this.subBackCap.position.set(0, 0, 6.0);
    this.subBackCap.add(
      buildBlocks([
        [0, 0, 50, 28, 0, 5.2, TEAM_RED],
        [-3, 0, 14, 6, 3.6, 3.2, BRASS_BRIGHT],
        [-10, 0, 6, 14, 3.6, 3.2, BRASS_BRIGHT],
      ]),
    );
    this.subBackRig.add(this.subBackCap);
  }

  private buildBrawlerPanel(): void {
    // 右侧英雄档案大木匾（左半屏留给 3D 广场上的可旋转英雄本尊！）
    const W = 540;
    const H = 196;
    this.brawlerBoardRig.add(
      buildBlocks([
        ...crateBoxBlocks(W, H, 18, { slats: 4, frameW: 6, cornerArm: 16 }),
        [0, 0, W - 26, H - 26, 2.4, 3.5, WALNUT_DEEP],
        // 英雄能量卡进度暗槽
        [0, -64, 320, 13, 4.2, 3.2, IRON_DARK],
      ]),
    );
    this.brawlerCardFill.position.set(-160, -64, 5.6);
    this.brawlerBoardRig.add(this.brawlerCardFill);

    // 6 张英雄收集卡槽（2 行 × 3 列，稀有度发光边框 + 升级红点）
    for (let i = 0; i < HERO_IDS.length; i++) {
      const slotRig = uiGroup(this.L, { noTilt: true });
      const sp = HERO_SPECS[HERO_IDS[i]];
      slotRig.add(
        buildBlocks([
          ...crateBoxBlocks(166, 74, 13, { slats: 2, frameW: 4.5, cornerArm: 10 }),
          [0, 0, 146, 56, 2.2, 3, WALNUT_DEEP],
        ]),
      );
      const border = solidPart(sp.rarityColor, 148, 5, 4.5);
      border.position.set(0, 26, 5.2);
      slotRig.add(border);

      const dot = lampPart(DANGER_LAMP, 2.1, 11, 11, 5.5);
      dot.position.set(74, 29, 8.5);
      dot.rotation.z = Math.PI / 4;
      slotRig.add(dot);

      this.heroSlotRigs.push(slotRig);
      this.heroSlotBorders.push(border);
      this.heroSlotDots.push(dot);
    }

    // 底部【设为首发队长】与【升级/解锁英雄】双按钮
    this.btnEquipRig.add(
      buildBlocks([
        ...crateBoxBlocks(148, 56, 14, { slats: 2, frameW: 4.5, cornerArm: 11 }),
        [0, 0, 128, 38, 2.2, 3, BAKELITE],
      ]),
    );
    this.btnEquipCap.position.set(0, 0, 6.2);
    this.btnEquipCap.add(
      buildBlocks([
        [0, 0, 118, 32, 0, 5.5, TEAM_BLUE],
        ...makeStarBlocks(4.2, 0.72, BRASS_BRIGHT),
      ]),
    );
    this.btnEquipRig.add(this.btnEquipCap);

    this.btnUpgradeRig.add(
      buildBlocks([
        ...crateBoxBlocks(168, 56, 14, { slats: 2, frameW: 4.5, cornerArm: 11 }),
        [0, 0, 148, 38, 2.2, 3, BAKELITE],
      ]),
    );
    this.btnUpgradeCap.position.set(0, 0, 6.2);
    this.btnUpgradeCap.add(
      buildBlocks([
        [0, 0, 138, 32, 0, 5.5, 0x2fb854],
        [0, 3, 12, 14, 4.2, 3.8, BRASS_BRIGHT],
        [0, 9, 22, 7, 4.2, 3.8, BRASS_BRIGHT],
      ]),
    );
    this.btnUpgradeRig.add(this.btnUpgradeCap);
  }

  private buildEventsPanel(): void {
    const tabCols = [0x2b6cb0, 0x8a3ab8, 0xb8332a];
    for (let i = 0; i < 3; i++) {
      const rig = uiGroup(this.L, { noTilt: true });
      const cap = new THREE.Group();
      rig.add(
        buildBlocks([
          ...crateBoxBlocks(252, 92, 15, { slats: 3, frameW: 5, cornerArm: 12 }),
          [0, 0, 230, 72, 2.2, 3, BAKELITE],
        ]),
      );
      cap.position.set(0, 0, 6.0);
      cap.add(
        buildBlocks([
          [0, 0, 222, 64, 0, 5.2, tabCols[i]],
          [0, 29, 222, 4, 1.5, 4.5, BRASS_BRIGHT],
        ]),
      );
      rig.add(cap);
      this.eventTabRigs.push(rig);
      this.eventTabCaps.push(cap);
    }

    const W = 470;
    const H = 148;
    this.eventDetailRig.add(
      buildBlocks([
        ...crateBoxBlocks(W, H, 18, { slats: 4, frameW: 6, cornerArm: 16 }),
        [0, -6, W - 26, H - 30, 2.4, 3.5, WALNUT_DEEP],
        [0, 48, 176, 26, 3.5, 5, OLIVE_DARK],
      ]),
    );
    for (let i = 0; i < 3; i++) {
      const st = lampPart(AMBER_LAMP, 1.65, 16, 16, 5.5);
      st.position.set((i - 1) * 36, 48, 7.5);
      st.rotation.z = Math.PI / 4;
      this.eventStars.push(st);
      this.eventDetailRig.add(st);
    }

    this.buildArrowButton(this.evPrevRig, this.evPrevCap, -1, 58);
    this.buildArrowButton(this.evNextRig, this.evNextCap, 1, 58);

    this.evStartRig.add(
      buildBlocks([
        ...crateBoxBlocks(196, 64, 16, { slats: 3, frameW: 5, cornerArm: 14 }),
        [0, 0, 174, 46, 2.2, 3, BAKELITE],
      ]),
    );
    this.evStartCap.position.set(0, 0, 6.8);
    this.evStartCap.add(
      buildBlocks([
        [0, 0, 164, 40, 0, 6.5, 0xf5a618],
        [0, 17, 164, 3.5, 1.5, 5, 0xffe985],
        ...makeStarBlocks(4.8, 0.88, TEAM_RED),
      ]),
    );
    this.evStartRig.add(this.evStartCap);
  }

  private buildQuestsPanel(): void {
    const W = 740;
    const H = 104;
    this.passHeaderRig.add(
      buildBlocks([
        ...crateBoxBlocks(W, H, 16, { slats: 3, frameW: 5.5, cornerArm: 14 }),
        [-70, 0, W - 180, H - 24, 2.4, 3.5, WALNUT_DEEP],
        [-70, -24, 420, 14, 4.0, 3.2, IRON_DARK],
      ]),
    );
    this.passFillMesh.position.set(-280, -24, 5.4);
    this.passHeaderRig.add(this.passFillMesh);

    this.passClaimBtnRig.add(
      buildBlocks([
        ...crateBoxBlocks(126, 66, 14, { slats: 2, frameW: 4.5, cornerArm: 11 }),
        [0, 0, 106, 48, 2.2, 3, BAKELITE],
      ]),
    );
    this.passClaimCap.position.set(0, 0, 6.2);
    this.passClaimCap.add(
      buildBlocks([
        [0, 0, 96, 40, 0, 5.5, 0xf5a618],
        ...makeStarBlocks(4.5, 0.8, BRASS_BRIGHT),
      ]),
    );
    this.passClaimBtnRig.add(this.passClaimCap);

    for (let i = 0; i < QUEST_DEFS.length; i++) {
      const row = uiGroup(this.L, { noTilt: true });
      row.add(
        buildBlocks([
          ...crateBoxBlocks(356, 86, 14, { slats: 2, frameW: 4.5, cornerArm: 11 }),
          [0, 0, 332, 66, 2.2, 3, WALNUT_DEEP],
          [-26, -18, 236, 11, 3.8, 3, IRON_DARK],
        ]),
      );
      const fill = lampPart(0x4ee878, 1.55, 1, 10, 4);
      fill.position.set(-144, -18, 5.2);
      row.add(fill);

      const dot = lampPart(AMBER_LAMP, 2.0, 14, 14, 6);
      dot.position.set(142, 0, 7.5);
      dot.rotation.z = Math.PI / 4;
      row.add(dot);

      this.questRowRigs.push(row);
      this.questRowFills.push(fill);
      this.questRowDots.push(dot);
    }
  }

  private buildChestPanel(): void {
    this.chestHintPlaqueRig.add(
      buildBlocks([
        ...crateBoxBlocks(460, 78, 15, { slats: 3, frameW: 5, cornerArm: 13 }),
        [0, 0, 434, 58, 2.2, 3, WALNUT_DEEP],
      ]),
    );

    this.chestAgainRig.add(
      buildBlocks([
        ...crateBoxBlocks(196, 62, 15, { slats: 2, frameW: 5, cornerArm: 13 }),
        [0, 0, 174, 44, 2.2, 3, BAKELITE],
      ]),
    );
    this.chestAgainCap.position.set(0, 0, 6.5);
    this.chestAgainCap.add(
      buildBlocks([
        [0, 0, 164, 38, 0, 6.0, 0xf5a618],
        ...makeStarBlocks(4.5, 0.85, BRASS_BRIGHT),
      ]),
    );
    this.chestAgainRig.add(this.chestAgainCap);
  }

  // ================================================================ 面板状态与可见性管理（非当前页 = 0 Draw Calls！）

  get plazaFocus(): PlazaFocusMode {
    if (this.mode === 'brawlers') return 'brawlers';
    if (this.mode === 'events') return 'events';
    if (this.mode === 'quests') return 'quests';
    if (this.mode === 'chest') return 'chest';
    return 'home';
  }

  setMode(next: LobbySubScreen): void {
    this.mode = next;
    this.draggingHero = false;
    this.dragPid = -1;
    this.hideAllText();
    this.syncVisibility();
  }

  /** 随机重摇 3 个奇葩乱斗词条 */
  triggerLeverSpin(): MutatorId[] {
    const pool = [...MUTATOR_IDS];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }
    this.rolledMutators = [pool[0], pool[1], pool[2]];
    this.actions.onPullSlot?.(this.rolledMutators);
    return this.rolledMutators;
  }

  private putText(key: string, spec: Parameters<typeof label>[2]): void {
    this.activeTextKeys.add(key);
    label(this.L, key, spec);
  }

  hideAllText(): void {
    for (const k of this.activeTextKeys) {
      this.L.text.hide(k);
    }
    this.activeTextKeys.clear();
  }

  private syncVisibility(): void {
    const on = this.mode !== 'hidden';
    const isHome = this.mode === 'home';
    const isBrawlers = this.mode === 'brawlers';
    const isEvents = this.mode === 'events';
    const isQuests = this.mode === 'quests';
    const isChest = this.mode === 'chest';

    // 顶栏全大厅子页常驻
    this.journeyBarRig.visible = on;
    this.coinRig.visible = on;
    this.gemRig.visible = on;
    this.galleryBtnRig.visible = on && isHome;

    // 主厅专属
    this.sideBrawlerRig.visible = isHome;
    this.sideQuestRig.visible = isHome;
    this.sideChestRig.visible = isHome;
    this.heroPrevRig.visible = isHome;
    this.heroNextRig.visible = isHome;
    this.heroPlateRig.visible = isHome;
    this.eventCardRig.visible = isHome;
    this.playBtnRig.visible = isHome;

    // 子页返回钮
    this.subBackRig.visible = on && !isHome;

    // 英雄页
    this.brawlerBoardRig.visible = isBrawlers;
    this.btnEquipRig.visible = isBrawlers;
    this.btnUpgradeRig.visible = isBrawlers;
    for (const r of this.heroSlotRigs) r.visible = isBrawlers;

    // 赛事页
    for (const r of this.eventTabRigs) r.visible = isEvents;
    this.eventDetailRig.visible = isEvents;
    this.evPrevRig.visible = isEvents;
    this.evNextRig.visible = isEvents;
    this.evStartRig.visible = isEvents;

    // 战令任务页
    this.passHeaderRig.visible = isQuests;
    this.passClaimBtnRig.visible = isQuests;
    for (const r of this.questRowRigs) r.visible = isQuests;

    // 补给箱页
    this.chestHintPlaqueRig.visible = isChest;
    this.chestAgainRig.visible = isChest;
  }

  // ================================================================ 响应式屏幕布局

  layout(w: number, h: number): void {
    this.W = Math.max(320, w);
    this.H = Math.max(240, h);
    const k = Math.max(0.55, Math.min(1.04, Math.min(this.H / 640, this.W / 1140)));
    this.k = k;

    const topY = Math.max(30, Math.round(40 * k));
    this.posJourney = { x: Math.round(166 * k), y: topY, w: Math.round(286 * k), h: Math.round(48 * k) };
    this.posGallery = { x: Math.round(this.W - 56 * k), y: topY, r: Math.max(26, 36 * k) };
    this.posGem = { x: Math.round(this.posGallery.x - 118 * k), y: topY };
    this.posCoin = { x: Math.round(this.posGem.x - 152 * k), y: topY };

    const sideX = Math.max(54, Math.round(74 * k));
    this.posSide = [
      { x: sideX, y: Math.round(this.H * 0.29), r: Math.max(34, 46 * k) },
      { x: sideX, y: Math.round(this.H * 0.49), r: Math.max(34, 46 * k) },
      { x: sideX, y: Math.round(this.H * 0.69), r: Math.max(34, 46 * k) },
    ];

    const centerX = Math.round(this.W * 0.49);
    this.posHeroPrev = { x: Math.round(centerX - 246 * k), y: Math.round(this.H * 0.52), r: Math.max(26, 34 * k) };
    this.posHeroNext = { x: Math.round(centerX + 246 * k), y: Math.round(this.H * 0.52), r: Math.max(26, 34 * k) };
    this.posHeroPlate = { x: centerX, y: Math.round(this.H - 96 * k) };

    const botY = Math.min(Math.round(this.H - 72 * k), this.H - 52);
    this.posPlayBtn = { x: Math.round(this.W - 142 * k), y: botY, w: Math.round(188 * k), h: Math.round(82 * k) };
    this.posEventCard = {
      x: Math.round(this.posPlayBtn.x - 238 * k),
      y: botY + Math.round(3 * k),
      w: Math.round(246 * k),
      h: Math.round(74 * k),
    };

    this.posSubBack = { x: Math.max(58, Math.round(78 * k)), y: botY, r: Math.max(34, 44 * k) };

    // Brawlers 面板（左 36% 留给 3D 英雄旋转台，右 62% 排英雄档案与 6 宫格）
    const rightCenterX = Math.round(this.W * 0.66);
    this.posBrawlerBoard = { x: rightCenterX, y: Math.round(this.H * 0.29) };
    this.posHeroSlots = [];
    for (let i = 0; i < HERO_IDS.length; i++) {
      const col = i % 3;
      const row = Math.floor(i / 3);
      this.posHeroSlots.push({
        x: Math.round(rightCenterX + (col - 1) * 182 * k),
        y: Math.round(this.H * 0.56 + row * 94 * k),
      });
    }
    this.posBtnEquip = { x: Math.round(rightCenterX - 108 * k), y: botY, w: Math.round(148 * k), h: Math.round(56 * k) };
    this.posBtnUpg = { x: Math.round(rightCenterX + 108 * k), y: botY, w: Math.round(168 * k), h: Math.round(56 * k) };

    // Events 赛事页
    this.posEventTabs = [0, 1, 2].map(i => ({
      x: Math.round(this.W / 2 + (i - 1) * 276 * k),
      y: Math.round(this.H * 0.25),
    }));
    this.posEvDetail = { x: Math.round(this.W / 2), y: Math.round(this.H * 0.57) };
    this.posEvPrev = { x: Math.round(this.W / 2 - 285 * k), y: Math.round(this.H * 0.57), r: Math.max(30, 40 * k) };
    this.posEvNext = { x: Math.round(this.W / 2 + 285 * k), y: Math.round(this.H * 0.57), r: Math.max(30, 40 * k) };
    this.posEvStart = { x: Math.round(this.W / 2), y: botY, w: Math.round(196 * k), h: Math.round(64 * k) };

    // Quests 战令征程页
    this.posPassHeader = { x: Math.round(this.W / 2), y: Math.round(this.H * 0.23) };
    this.posPassClaim = { x: Math.round(this.W / 2 + 278 * k), y: Math.round(this.H * 0.23), r: Math.max(38, 52 * k) };
    this.posQuestRows = QUEST_DEFS.map((_, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      return {
        x: Math.round(this.W / 2 + (col === 0 ? -194 : 194) * k),
        y: Math.round(this.H * 0.49 + row * 112 * k),
      };
    });

    // Chest 补给箱页
    this.posChestPlaque = { x: Math.round(this.W / 2), y: Math.round(this.H * 0.14) };
    this.posChestAgain = { x: Math.round(this.W / 2), y: botY, w: Math.round(196 * k), h: Math.round(62 * k) };
  }

  // ================================================================ 指针交互（点击、拖拽英雄旋转、三连点开箱）

  pointer(type: string, id: number, x: number, y: number, save: SaveData): boolean {
    if (this.mode === 'hidden') return false;

    if (type === 'up' || type === 'cancel') {
      if (id === this.dragPid) {
        if (type === 'up' && this.dragMoved < 10 && this.mode === 'home') {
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
    const k = this.k;

    // 1. 顶栏左上【荣誉征程之路】：有可领节点直接领奖，否则打开征程战令面板
    if (
      Math.abs(x - this.posJourney.x) <= this.posJourney.w * 0.52 &&
      Math.abs(y - this.posJourney.y) <= this.posJourney.h * 0.65
    ) {
      if (nextClaimableJourney(save)) {
        this.actions.onClaimJourney?.();
      } else {
        this.setMode('quests');
      }
      return true;
    }

    // 2. 子页通用返回大厅钮
    if (this.mode !== 'home' && Math.hypot(x - this.posSubBack.x, y - this.posSubBack.y) <= this.posSubBack.r) {
      this.subBackSp.kick(14);
      this.setMode('home');
      return true;
    }

    // ---------------- 主大厅（home）交互 ----------------
    if (this.mode === 'home') {
      if (Math.hypot(x - this.posGallery.x, y - this.posGallery.y) <= this.posGallery.r) {
        this.actions.onOpenGallery?.();
        return true;
      }
      if (Math.hypot(x - this.posSide[0].x, y - this.posSide[0].y) <= this.posSide[0].r) {
        this.sideSp[0].kick(14);
        this.inspectHeroId = save.captainId;
        this.setMode('brawlers');
        return true;
      }
      if (Math.hypot(x - this.posSide[1].x, y - this.posSide[1].y) <= this.posSide[1].r) {
        this.sideSp[1].kick(14);
        this.setMode('quests');
        return true;
      }
      if (Math.hypot(x - this.posSide[2].x, y - this.posSide[2].y) <= this.posSide[2].r) {
        this.sideSp[2].kick(14);
        if (this.actions.onBeginChestSession?.()) {
          this.setMode('chest');
        }
        return true;
      }

      // 左右快速切换已解锁队长
      if (Math.hypot(x - this.posHeroPrev.x, y - this.posHeroPrev.y) <= this.posHeroPrev.r) {
        this.arrowLSp.kick(14);
        this.cycleUnlockedCaptain(save, -1);
        return true;
      }
      if (Math.hypot(x - this.posHeroNext.x, y - this.posHeroNext.y) <= this.posHeroNext.r) {
        this.arrowRSp.kick(14);
        this.cycleUnlockedCaptain(save, 1);
        return true;
      }

      // 右下【赛事模式卡】与巨型【对战出击！】按钮
      if (
        Math.abs(x - this.posEventCard.x) <= this.posEventCard.w * 0.52 &&
        Math.abs(y - this.posEventCard.y) <= this.posEventCard.h * 0.62
      ) {
        this.evCardSp.kick(14);
        this.setMode('events');
        return true;
      }
      if (
        Math.abs(x - this.posPlayBtn.x) <= this.posPlayBtn.w * 0.54 &&
        Math.abs(y - this.posPlayBtn.y) <= this.posPlayBtn.h * 0.62
      ) {
        this.playSp.kick(15);
        this.actions.onStartBattle?.();
        return true;
      }

      // 点击英雄铭牌直接进该英雄养成详情
      if (Math.abs(x - this.posHeroPlate.x) <= 145 * k && Math.abs(y - this.posHeroPlate.y) <= 32 * k) {
        this.inspectHeroId = save.captainId;
        this.setMode('brawlers');
        return true;
      }

      // 中央广场区域：按下拖拽 360° 旋转队长，轻点触发欢呼高跳嘎叫！
      this.draggingHero = true;
      this.dragPid = id;
      this.dragStartX = x;
      this.dragStartY = y;
      this.dragLastX = x;
      this.dragMoved = 0;
      return true;
    }

    // ---------------- 英雄小队面板（brawlers）交互 ----------------
    if (this.mode === 'brawlers') {
      for (let i = 0; i < HERO_IDS.length; i++) {
        const p = this.posHeroSlots[i];
        if (Math.abs(x - p.x) <= 84 * k && Math.abs(y - p.y) <= 39 * k) {
          this.inspectHeroId = HERO_IDS[i];
          if (save.heroes[this.inspectHeroId]?.unlocked) {
            this.actions.onSelectCaptain?.(this.inspectHeroId);
          }
          return true;
        }
      }
      if (
        Math.abs(x - this.posBtnEquip.x) <= this.posBtnEquip.w * 0.54 &&
        Math.abs(y - this.posBtnEquip.y) <= this.posBtnEquip.h * 0.65
      ) {
        this.equipSp.kick(14);
        if (save.heroes[this.inspectHeroId]?.unlocked) {
          this.actions.onSelectCaptain?.(this.inspectHeroId);
        }
        return true;
      }
      if (
        Math.abs(x - this.posBtnUpg.x) <= this.posBtnUpg.w * 0.54 &&
        Math.abs(y - this.posBtnUpg.y) <= this.posBtnUpg.h * 0.65
      ) {
        this.upgSp.kick(14);
        this.actions.onUpgradeOrUnlockHero?.(this.inspectHeroId);
        return true;
      }
      // 左侧英雄舞台区同样支持拖拽旋转检视！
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

    // ---------------- 赛事选关面板（events）交互 ----------------
    if (this.mode === 'events') {
      const modes: LobbyEventMode[] = ['campaign', 'brawl', 'boss'];
      for (let i = 0; i < 3; i++) {
        const p = this.posEventTabs[i];
        if (Math.abs(x - p.x) <= 128 * k && Math.abs(y - p.y) <= 48 * k) {
          this.actions.onSelectEventMode?.(modes[i]);
          if (modes[i] === 'brawl') this.triggerLeverSpin();
          return true;
        }
      }
      if (Math.hypot(x - this.posEvPrev.x, y - this.posEvPrev.y) <= this.posEvPrev.r) {
        this.arrowLSp.kick(14);
        this.stepEventOption(save, -1);
        return true;
      }
      if (Math.hypot(x - this.posEvNext.x, y - this.posEvNext.y) <= this.posEvNext.r) {
        this.arrowRSp.kick(14);
        this.stepEventOption(save, 1);
        return true;
      }
      if (
        save.eventMode === 'brawl' &&
        Math.abs(x - this.posEvDetail.x) <= 220 * k &&
        Math.abs(y - this.posEvDetail.y) <= 72 * k
      ) {
        this.triggerLeverSpin();
        return true;
      }
      if (
        Math.abs(x - this.posEvStart.x) <= this.posEvStart.w * 0.54 &&
        Math.abs(y - this.posEvStart.y) <= this.posEvStart.h * 0.65
      ) {
        this.evStartSp.kick(14);
        this.actions.onStartBattle?.();
        return true;
      }
      return true;
    }

    // ---------------- 战令与征程面板（quests）交互 ----------------
    if (this.mode === 'quests') {
      if (Math.hypot(x - this.posPassClaim.x, y - this.posPassClaim.y) <= this.posPassClaim.r) {
        this.passClaimSp.kick(14);
        if (nextClaimableJourney(save)) {
          this.actions.onClaimJourney?.();
        } else if (isPassChestClaimable(save)) {
          this.actions.onClaimPassChest?.();
        }
        return true;
      }
      for (let i = 0; i < QUEST_DEFS.length; i++) {
        const p = this.posQuestRows[i];
        if (Math.abs(x - p.x) <= 178 * k && Math.abs(y - p.y) <= 44 * k) {
          const qid = QUEST_DEFS[i].id;
          if (isQuestClaimable(save, qid)) {
            this.actions.onClaimQuest?.(qid);
          }
          return true;
        }
      }
      return true;
    }

    // ---------------- 爆裂开箱页（chest）交互 ----------------
    if (this.mode === 'chest') {
      if (
        Math.abs(x - this.posChestAgain.x) <= this.posChestAgain.w * 0.56 &&
        Math.abs(y - this.posChestAgain.y) <= this.posChestAgain.h * 0.68
      ) {
        this.chestAgainSp.kick(14);
        if (!this.actions.onBeginChestSession?.()) {
          this.setMode('home');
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

  private stepEventOption(save: SaveData, dir: -1 | 1): void {
    if (save.eventMode === 'campaign') {
      const n = CAMPAIGN_STAGES.length;
      const next = ((save.selectedStage - 1 + dir + n) % n) + 1;
      this.actions.onSelectStage?.(next);
    } else if (save.eventMode === 'brawl') {
      this.triggerLeverSpin();
    } else {
      const idx = Math.max(0, BOSS_STAGE_IDS.indexOf(save.selectedBossStage as 3 | 6 | 10));
      const next = BOSS_STAGE_IDS[(idx + dir + BOSS_STAGE_IDS.length) % BOSS_STAGE_IDS.length];
      this.actions.onSelectBossStage?.(next);
    }
  }

  // ================================================================ 每帧 3D 控件姿态与清晰像素文字渲染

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
    this.syncVisibility();
    this.hideAllText();

    const L = this.L;
    const k = this.k;
    const smallTxt = k < 0.78 ? 0.55 : 1;
    const midTxt = k >= 0.88 ? 1.5 : 1;

    // ---------------------------------------------------------------- 1. 顶栏：荣誉征程之路 + 金币 + 宝石
    mount(L, this.journeyBarRig, this.posJourney.x, this.posJourney.y, k * 0.92, 2);
    this.journeyBadgeSpin.rotation.y = time * 1.9;
    const claimJ = nextClaimableJourney(save);
    const nextJ = claimJ ?? nextUpcomingJourney(save);
    const jRatio = Math.max(0.05, Math.min(1, save.trophies / Math.max(1, nextJ.trophies)));
    const jBarW = 182 * jRatio;
    this.journeyFillMesh.scale.set(jBarW, 10, 4);
    this.journeyFillMesh.position.set(-68 + jBarW * 0.5, -8, 5.2);
    this.journeyFillMesh.material = matLamp(claimJ ? AMBER_LAMP : 0x47d6ff, claimJ ? 1.85 : 1.5);
    this.journeyPulseDot.visible = !!claimJ;
    if (claimJ) {
      const p = 1 + Math.sin(time * 7) * 0.22;
      this.journeyPulseDot.scale.set(13 * p, 13 * p, 6);
    }

    this.putText('top.j1', {
      text: `奖杯 ${save.trophies} · 战力 ${totalSquadPower(save)}`,
      x: this.posJourney.x + Math.round(18 * k),
      y: this.posJourney.y - Math.round(8 * k),
      pixScale: smallTxt,
      color: TXT_BRASS,
      align: 'center',
    });
    this.putText('top.j2', {
      text: claimJ ? `可领：${claimJ.title}` : `下一档 ${nextJ.trophies}杯：${nextJ.title}`,
      x: this.posJourney.x + Math.round(18 * k),
      y: this.posJourney.y + Math.round(28 * k),
      pixScale: smallTxt < 1 ? 0.55 : 0.75,
      color: claimJ ? '#ffe46b' : TXT_CREAM,
      align: 'center',
    });

    mount(L, this.coinRig, this.posCoin.x, this.posCoin.y, k * 0.9, 2);
    this.coinSpin.rotation.y = time * 2.2;
    this.putText('top.coin', {
      text: `${save.coins}`,
      x: this.posCoin.x + Math.round(14 * k),
      y: this.posCoin.y,
      pixScale: midTxt,
      color: TXT_BRASS,
      align: 'center',
    });

    mount(L, this.gemRig, this.posGem.x, this.posGem.y, k * 0.9, 2);
    this.gemSpin.rotation.y = -time * 2.0;
    this.putText('top.gem', {
      text: `${save.gems}`,
      x: this.posGem.x + Math.round(14 * k),
      y: this.posGem.y,
      pixScale: midTxt,
      color: '#7ef5b5',
      align: 'center',
    });

    if (this.mode !== 'home') {
      const bDep = Math.max(0, Math.min(1.2, this.subBackSp.step(0, dt)));
      mount(L, this.subBackRig, this.posSubBack.x, this.posSubBack.y, k * 0.9, 5);
      this.subBackCap.position.z = 6.0 - bDep * 4.0;
      this.putText('sub.back', {
        text: '返回大厅',
        x: this.posSubBack.x,
        y: this.posSubBack.y + Math.round(28 * k) + 10,
        pixScale: smallTxt,
        color: TXT_CREAM,
        align: 'center',
      });
    }

    // ---------------------------------------------------------------- 2. 主大厅（home）绘制
    if (this.mode === 'home') {
      mount(L, this.galleryBtnRig, this.posGallery.x, this.posGallery.y, k * 0.88, 3);
      this.galleryMiniDuck.rotation.y = Math.sin(time * 1.5) * 0.45;
      this.putText('top.gal', {
        text: '图鉴',
        x: this.posGallery.x,
        y: this.posGallery.y + Math.round(25 * k) + 9,
        pixScale: smallTxt < 1 ? 0.55 : 0.75,
        color: TXT_BRASS,
        align: 'center',
      });

      this.putText('home.brand', {
        text: TITLE,
        x: Math.round(this.W * 0.49),
        y: Math.max(28, Math.round(38 * k)),
        pixScale: k >= 0.85 ? 2 : 1.5,
        color: TXT_BRASS,
        align: 'center',
      });

      // 左侧竖排三大系统入口（带实时红点脉动！）
      const heroDot = hasAnyHeroUpgradeable(save);
      const questDot = hasAnyQuestOrPassClaimable(save);
      const chestDot = save.chests > 0;
      const unlockedCount = HERO_IDS.filter(id => save.heroes[id]?.unlocked).length;

      const sideConfigs: Array<{
        rig: THREE.Group;
        cap: THREE.Group;
        dot: THREE.Mesh;
        hasDot: boolean;
        title: string;
        sub: string;
        col: string;
      }> = [
        {
          rig: this.sideBrawlerRig,
          cap: this.sideBrawlerCap,
          dot: this.sideBrawlerDot,
          hasDot: heroDot,
          title: `英雄 (${unlockedCount}/6)`,
          sub: heroDot ? '可升级！' : '编队养成',
          col: heroDot ? '#ffe46b' : TXT_CREAM,
        },
        {
          rig: this.sideQuestRig,
          cap: this.sideQuestCap,
          dot: this.sideQuestDot,
          hasDot: questDot,
          title: '战令悬赏',
          sub: questDot ? '可领奖！' : `${save.passTokens}/${PASS_TOKENS_PER_TIER}章`,
          col: questDot ? '#ffe46b' : TXT_CREAM,
        },
        {
          rig: this.sideChestRig,
          cap: this.sideChestCap,
          dot: this.sideChestDot,
          hasDot: chestDot,
          title: '爆裂宝箱',
          sub: save.chests > 0 ? `免费 ×${save.chests}` : `${CHEST_COIN_COST}币开箱`,
          col: save.chests > 0 ? '#ffe46b' : TXT_MUTED,
        },
      ];

      for (let i = 0; i < 3; i++) {
        const cfg = sideConfigs[i];
        const pos = this.posSide[i];
        const dep = Math.max(0, Math.min(1.2, this.sideSp[i].step(0, dt)));
        mount(L, cfg.rig, pos.x, pos.y, k * 0.92, 4);
        cfg.cap.position.z = 6.2 - dep * 4.2;
        cfg.dot.visible = cfg.hasDot;
        if (cfg.hasDot) {
          const s = 1 + Math.sin(time * 7.5 + i) * 0.22;
          cfg.dot.scale.set(13 * s, 13 * s, 6);
        }
        this.putText(`side.t.${i}`, {
          text: cfg.title,
          x: pos.x,
          y: pos.y + Math.round(35 * k) + 9,
          pixScale: smallTxt,
          color: TXT_BRASS,
          align: 'center',
        });
        this.putText(`side.s.${i}`, {
          text: cfg.sub,
          x: pos.x,
          y: pos.y + Math.round(35 * k) + 25,
          pixScale: smallTxt < 1 ? 0.55 : 0.75,
          color: cfg.col,
          align: 'center',
        });
      }

      // 中央队长切换箭头与底座铭牌
      const lDep = Math.max(0, Math.min(1.2, this.arrowLSp.step(0, dt)));
      mount(L, this.heroPrevRig, this.posHeroPrev.x, this.posHeroPrev.y, k * 0.9, 3);
      this.heroPrevCap.position.z = 5.8 - lDep * 4.0;

      const rDep = Math.max(0, Math.min(1.2, this.arrowRSp.step(0, dt)));
      mount(L, this.heroNextRig, this.posHeroNext.x, this.posHeroNext.y, k * 0.9, 3);
      this.heroNextCap.position.z = 5.8 - rDep * 4.0;

      const capSpec = HERO_SPECS[save.captainId];
      const capProg = save.heroes[save.captainId];
      const evo = '★'.repeat(heroEvoStars(capProg.level));
      mount(L, this.heroPlateRig, this.posHeroPlate.x, this.posHeroPlate.y, k * 0.9, 3);
      this.putText('home.hero.name', {
        text: `${evo} Lv.${capProg.level} ${capSpec.name} · 【${capSpec.perkName}】`,
        x: this.posHeroPlate.x,
        y: this.posHeroPlate.y - Math.round(5 * k),
        pixScale: smallTxt,
        color: capSpec.rarityHex,
        align: 'center',
      });
      this.putText('home.hero.tip', {
        text: '左右拖拽旋转英雄 · 点按高跳嘎叫 · 点击铭牌升级',
        x: this.posHeroPlate.x,
        y: this.posHeroPlate.y + Math.round(13 * k),
        pixScale: smallTxt < 1 ? 0.55 : 0.75,
        color: TXT_MUTED,
        align: 'center',
      });

      // 右下【赛事选择牌匾】 + 【巨型琥珀金开战按钮】
      const evDep = Math.max(0, Math.min(1.2, this.evCardSp.step(0, dt)));
      mount(L, this.eventCardRig, this.posEventCard.x, this.posEventCard.y, k * 0.94, 4);
      this.eventCardCap.position.z = 6.2 - evDep * 4.2;

      let evLine1 = '';
      let evLine2 = '';
      if (save.eventMode === 'campaign') {
        const st = getStageSpec(Math.min(save.selectedStage, save.unlockedStage));
        const stStars = '★'.repeat(save.stageStars[st.id] ?? 0) || '未通关';
        evLine1 = `主线第 ${st.id} 关 · ${st.name}`;
        evLine2 = `${BIOME_NAME[st.biome]} (${stStars}) · 点此换模式`;
      } else if (save.eventMode === 'brawl') {
        const mNames = this.rolledMutators.slice(0, 2).map(m => MUTATOR_TEXT[m].name).join('+');
        evLine1 = '爆裂词条乱斗 (+30杯)';
        evLine2 = `${mNames}等3词条 · 点此切换`;
      } else {
        const bst = getStageSpec(save.selectedBossStage);
        evLine1 = `首领围猎 · ${bst.name}`;
        evLine2 = '高额金币奖杯悬赏 · 点此切换';
      }

      this.putText('home.ev.1', {
        text: evLine1,
        x: this.posEventCard.x + Math.round(18 * k),
        y: this.posEventCard.y - Math.round(8 * k),
        pixScale: smallTxt,
        color: TXT_CREAM,
        align: 'center',
      });
      this.putText('home.ev.2', {
        text: evLine2,
        x: this.posEventCard.x + Math.round(18 * k),
        y: this.posEventCard.y + Math.round(12 * k),
        pixScale: smallTxt < 1 ? 0.55 : 0.75,
        color: TXT_BLUE,
        align: 'center',
      });

      const pDep = Math.max(0, Math.min(1.2, this.playSp.step(0, dt)));
      mount(L, this.playBtnRig, this.posPlayBtn.x, this.posPlayBtn.y, k * 1.0, 4.5);
      this.playPlunger.position.z = 8.2 - pDep * 5.2 + Math.sin(time * 5.0) * 0.9;
      this.putText('home.play', {
        text: '对战出击！',
        x: this.posPlayBtn.x,
        y: this.posPlayBtn.y + Math.round(44 * k) + 11,
        pixScale: midTxt,
        color: TXT_BRASS,
        align: 'center',
      });
      return;
    }

    // ---------------------------------------------------------------- 3. 英雄小队面板（brawlers）
    if (this.mode === 'brawlers') {
      const hid = this.inspectHeroId;
      const sp = HERO_SPECS[hid];
      const prog = save.heroes[hid];
      const stats = computeHeroStats(hid, prog.level, save.atkLv, save.hpLv);
      const evo = '★'.repeat(heroEvoStars(prog.level));
      const needCards = heroCardsNeed(prog.level);
      const needCoins = heroCoinsNeed(prog.level);

      mount(L, this.brawlerBoardRig, this.posBrawlerBoard.x, this.posBrawlerBoard.y, k * 0.94, 3);
      const cRatio = prog.level >= 10 ? 1 : Math.max(0.05, Math.min(1, prog.cards / needCards));
      const cBarW = 316 * cRatio;
      this.brawlerCardFill.scale.set(cBarW, 10, 4);
      this.brawlerCardFill.position.set(-158 + cBarW * 0.5, -64, 5.6);

      this.putText('br.name', {
        text: `${evo} ${sp.name} · 【${sp.rarityLabel} · ${sp.role}】`,
        x: this.posBrawlerBoard.x,
        y: this.posBrawlerBoard.y - Math.round(58 * k),
        pixScale: midTxt,
        color: sp.rarityHex,
        align: 'center',
      });
      this.putText('br.stat', {
        text: `等级 Lv.${prog.level}/10   生命 ${stats.maxHp}   伤害加成 +${Math.round((stats.dmgMul - 1) * 100)}%   招牌武器：${sp.favWeapon === 'bazooka' ? '火箭筒' : sp.favWeapon === 'banana' ? '香蕉弹' : sp.favWeapon === 'shotgun' ? '双管猎枪' : sp.favWeapon === 'bat' ? '棒球棍' : sp.favWeapon === 'dynamite' ? '大雷管' : '空投雨'}`,
        x: this.posBrawlerBoard.x,
        y: this.posBrawlerBoard.y - Math.round(24 * k),
        pixScale: smallTxt,
        color: TXT_CREAM,
        align: 'center',
      });
      this.putText('br.perk', {
        text: `星徽天赋【${sp.perkName}】：${sp.perkDesc}`,
        x: this.posBrawlerBoard.x,
        y: this.posBrawlerBoard.y + Math.round(6 * k),
        pixScale: smallTxt,
        color: '#ffe478',
        align: 'center',
      });
      this.putText('br.cards', {
        text: !prog.unlocked
          ? `未解锁（${sp.unlockHint}，或花费 ${sp.unlockCoins} 金币直接招募）`
          : prog.level >= 10
            ? '英雄已达满级究极觉醒！'
            : `英雄能量卡：${prog.cards} / ${needCards} 张（Lv.3 晋升★★，Lv.6 晋升★★★）`,
        x: this.posBrawlerBoard.x,
        y: this.posBrawlerBoard.y + Math.round(36 * k),
        pixScale: smallTxt < 1 ? 0.55 : 0.75,
        color: prog.unlocked ? TXT_CREAM : TXT_MUTED,
        align: 'center',
      });

      for (let i = 0; i < HERO_IDS.length; i++) {
        const id = HERO_IDS[i];
        const hSpec = HERO_SPECS[id];
        const hProg = save.heroes[id];
        const pos = this.posHeroSlots[i];
        const selected = id === hid;
        const isCap = id === save.captainId;
        const canUp = canUpgradeHero(save, id);

        mount(L, this.heroSlotRigs[i], pos.x, pos.y, k * (selected ? 0.98 : 0.9), selected ? 4 : 3);
        this.heroSlotBorders[i].material = selected
          ? matLamp(AMBER_LAMP, 1.8)
          : matSolid(hProg.unlocked ? hSpec.rarityColor : IRON_DARK);
        this.heroSlotDots[i].visible = canUp;

        this.putText(`br.slot.n.${i}`, {
          text: `${isCap ? '【队长】' : ''}${hSpec.name}`,
          x: pos.x,
          y: pos.y - Math.round(9 * k),
          pixScale: smallTxt,
          color: hProg.unlocked ? hSpec.rarityHex : TXT_MUTED,
          align: 'center',
        });
        this.putText(`br.slot.s.${i}`, {
          text: hProg.unlocked ? `Lv.${hProg.level} · 卡 ${hProg.cards}/${heroCardsNeed(hProg.level)}` : `未解锁 · ${hSpec.unlockCoins}币`,
          x: pos.x,
          y: pos.y + Math.round(13 * k),
          pixScale: smallTxt < 1 ? 0.55 : 0.75,
          color: canUp ? '#ffe46b' : TXT_CREAM,
          align: 'center',
        });
      }

      const eqDep = Math.max(0, Math.min(1.2, this.equipSp.step(0, dt)));
      mount(L, this.btnEquipRig, this.posBtnEquip.x, this.posBtnEquip.y, k * 0.92, 4);
      this.btnEquipCap.position.z = 6.2 - eqDep * 4.0;
      this.putText('br.btn.eq', {
        text: save.captainId === hid ? '当前首发队长' : prog.unlocked ? '设为首发队长' : '尚未解锁',
        x: this.posBtnEquip.x,
        y: this.posBtnEquip.y + Math.round(30 * k) + 10,
        pixScale: smallTxt,
        color: prog.unlocked ? TXT_BLUE : TXT_MUTED,
        align: 'center',
      });

      const upDep = Math.max(0, Math.min(1.2, this.upgSp.step(0, dt)));
      mount(L, this.btnUpgradeRig, this.posBtnUpg.x, this.posBtnUpg.y, k * 0.92, 4);
      this.btnUpgradeCap.position.z = 6.2 - upDep * 4.0;
      const canAct = canUpgradeHero(save, hid);
      const upLabel = !prog.unlocked
        ? `${sp.unlockCoins}币立即招募`
        : prog.level >= 10
          ? '已满级'
          : `${needCoins}币 + ${needCards}卡升级`;
      this.putText('br.btn.up', {
        text: upLabel,
        x: this.posBtnUpg.x,
        y: this.posBtnUpg.y + Math.round(30 * k) + 10,
        pixScale: smallTxt,
        color: canAct ? '#7ef59a' : TXT_MUTED,
        align: 'center',
      });
      return;
    }

    // ---------------------------------------------------------------- 4. 三大赛事与选关面板（events）
    if (this.mode === 'events') {
      const modes: LobbyEventMode[] = ['campaign', 'brawl', 'boss'];
      const tabTitles = ['① 主线征程（固定规则闯关）', '② 爆裂词条乱斗（随机事件）', '③ 首领围猎（巨鹅王悬赏）'];
      const tabSubs = [
        `已获 ${totalStarsEarned(save)}/30 星 · 推进解锁章节`,
        '每局 3 个奇葩词条叠加 · 赢 +30 奖杯',
        '直面三大皇冠鹅王 · 赢海量金币奖杯',
      ];
      for (let i = 0; i < 3; i++) {
        const active = save.eventMode === modes[i];
        const p = this.posEventTabs[i];
        mount(L, this.eventTabRigs[i], p.x, p.y, k * (active ? 1.0 : 0.9), active ? 4 : 3);
        this.eventTabCaps[i].position.z = active ? 7.6 : 5.2;
        this.putText(`ev.t.${i}`, {
          text: tabTitles[i],
          x: p.x,
          y: p.y - Math.round(10 * k),
          pixScale: smallTxt,
          color: active ? '#ffe46b' : TXT_CREAM,
          align: 'center',
        });
        this.putText(`ev.s.${i}`, {
          text: tabSubs[i],
          x: p.x,
          y: p.y + Math.round(14 * k),
          pixScale: smallTxt < 1 ? 0.55 : 0.75,
          color: active ? TXT_CREAM : TXT_MUTED,
          align: 'center',
        });
      }

      mount(L, this.eventDetailRig, this.posEvDetail.x, this.posEvDetail.y, k * 0.96, 3);
      const lDep = Math.max(0, Math.min(1.2, this.arrowLSp.step(0, dt)));
      mount(L, this.evPrevRig, this.posEvPrev.x, this.posEvPrev.y, k * 0.92, 4);
      this.evPrevCap.position.z = 5.8 - lDep * 4.0;

      const rDep = Math.max(0, Math.min(1.2, this.arrowRSp.step(0, dt)));
      mount(L, this.evNextRig, this.posEvNext.x, this.posEvNext.y, k * 0.92, 4);
      this.evNextCap.position.z = 5.8 - rDep * 4.0;

      if (save.eventMode === 'campaign') {
        const st = getStageSpec(save.selectedStage);
        const locked = st.id > save.unlockedStage;
        const stars = save.stageStars[st.id] ?? 0;
        for (let i = 0; i < 3; i++) {
          this.eventStars[i].visible = true;
          this.eventStars[i].material = i < stars ? matLamp(AMBER_LAMP, 1.75) : matSolid(BRASS_DARK);
        }
        this.putText('ev.d1', {
          text: `${CHAPTER_NAMES[st.chapter]} · 第 ${st.id}/10 关（${BIOME_NAME[st.biome]}）`,
          x: this.posEvDetail.x,
          y: this.posEvDetail.y - Math.round(16 * k),
          pixScale: smallTxt,
          color: locked ? TXT_MUTED : TXT_CREAM,
          align: 'center',
        });
        this.putText('ev.d2', {
          text: locked ? `未解锁 · ${st.name}` : st.name,
          x: this.posEvDetail.x,
          y: this.posEvDetail.y + Math.round(12 * k),
          pixScale: midTxt,
          color: locked ? TXT_MUTED : st.geese.some(g => g.isBoss) ? TXT_DANGER : TXT_BRASS,
          align: 'center',
        });
        this.putText('ev.d3', {
          text: locked ? `先通关第 ${st.id - 1} 关解锁` : `${st.sub}（过关 +${st.rewardCoins}币 +25杯/星）`,
          x: this.posEvDetail.x,
          y: this.posEvDetail.y + Math.round(42 * k),
          pixScale: smallTxt < 1 ? 0.55 : 0.75,
          color: '#e8f7d4',
          align: 'center',
        });
      } else if (save.eventMode === 'brawl') {
        for (const s of this.eventStars) s.visible = false;
        const mList = this.rolledMutators.map(m => `【${MUTATOR_TEXT[m].name}】`).join(' + ');
        const tipM = MUTATOR_TEXT[this.rolledMutators[Math.floor(time * 0.7) % 3]];
        this.putText('ev.d1', {
          text: '爆裂随机事件词条组合（点击左右箭头或牌匾重摇！）',
          x: this.posEvDetail.x,
          y: this.posEvDetail.y - Math.round(22 * k),
          pixScale: smallTxt,
          color: TXT_BLUE,
          align: 'center',
        });
        this.putText('ev.d2', {
          text: mList,
          x: this.posEvDetail.x,
          y: this.posEvDetail.y + Math.round(8 * k),
          pixScale: midTxt,
          color: '#ffe46b',
          align: 'center',
        });
        this.putText('ev.d3', {
          text: `${tipM.name}：${tipM.desc}`,
          x: this.posEvDetail.x,
          y: this.posEvDetail.y + Math.round(40 * k),
          pixScale: smallTxt < 1 ? 0.55 : 0.75,
          color: TXT_CREAM,
          align: 'center',
        });
      } else {
        for (const s of this.eventStars) s.visible = false;
        const bst = getStageSpec(save.selectedBossStage);
        this.putText('ev.d1', {
          text: `首领高难悬赏 · ${BIOME_NAME[bst.biome]}`,
          x: this.posEvDetail.x,
          y: this.posEvDetail.y - Math.round(22 * k),
          pixScale: smallTxt,
          color: TXT_DANGER,
          align: 'center',
        });
        this.putText('ev.d2', {
          text: bst.name,
          x: this.posEvDetail.x,
          y: this.posEvDetail.y + Math.round(8 * k),
          pixScale: midTxt,
          color: TXT_BRASS,
          align: 'center',
        });
        this.putText('ev.d3', {
          text: `全员 4 名小队英雄齐上阵！击败鹅王赢 +${bst.rewardCoins + 60} 金币与 +35 奖杯`,
          x: this.posEvDetail.x,
          y: this.posEvDetail.y + Math.round(40 * k),
          pixScale: smallTxt < 1 ? 0.55 : 0.75,
          color: TXT_CREAM,
          align: 'center',
        });
      }

      const goDep = Math.max(0, Math.min(1.2, this.evStartSp.step(0, dt)));
      mount(L, this.evStartRig, this.posEvStart.x, this.posEvStart.y, k * 0.96, 5);
      this.evStartCap.position.z = 6.8 - goDep * 4.5;
      this.putText('ev.go', {
        text: '锁定模式并开战！',
        x: this.posEvStart.x,
        y: this.posEvStart.y + Math.round(34 * k) + 11,
        pixScale: midTxt,
        color: TXT_BRASS,
        align: 'center',
      });
      return;
    }

    // ---------------------------------------------------------------- 5. 战令悬赏与荣誉征程面板（quests）
    if (this.mode === 'quests') {
      mount(L, this.passHeaderRig, this.posPassHeader.x, this.posPassHeader.y, k * 0.94, 3);
      const curTokensInTier = save.passTokens % PASS_TOKENS_PER_TIER;
      const passClaimReady = isPassChestClaimable(save);
      const pRatio = passClaimReady ? 1 : Math.max(0.05, curTokensInTier / PASS_TOKENS_PER_TIER);
      const pBarW = 416 * pRatio;
      this.passFillMesh.scale.set(pBarW, 11, 4);
      this.passFillMesh.position.set(-278 + pBarW * 0.5, -24, 5.4);

      const cDep = Math.max(0, Math.min(1.2, this.passClaimSp.step(0, dt)));
      mount(L, this.passClaimBtnRig, this.posPassClaim.x, this.posPassClaim.y, k * 0.92, 4);
      this.passClaimCap.position.z = 6.2 - cDep * 4.0;

      const hasReward = !!claimJ || passClaimReady;
      this.putText('qp.h1', {
        text: `乱斗战令 Lv.${save.passTierClaimed + 1}（奖章 ${save.passTokens}，每 ${PASS_TOKENS_PER_TIER} 章领补给箱）`,
        x: this.posPassHeader.x - Math.round(70 * k),
        y: this.posPassHeader.y - Math.round(18 * k),
        pixScale: smallTxt,
        color: TXT_BRASS,
        align: 'center',
      });
      this.putText('qp.h2', {
        text: claimJ
          ? `征程大奖就绪：${claimJ.title}`
          : `征程进度：${save.trophies} / ${nextJ.trophies} 杯 -> ${nextJ.title}`,
        x: this.posPassHeader.x - Math.round(70 * k),
        y: this.posPassHeader.y + Math.round(4 * k),
        pixScale: smallTxt < 1 ? 0.55 : 0.75,
        color: claimJ ? '#ffe46b' : TXT_CREAM,
        align: 'center',
      });
      this.putText('qp.claim', {
        text: claimJ ? '领征程奖！' : passClaimReady ? '领战令箱！' : '积攒中',
        x: this.posPassClaim.x,
        y: this.posPassClaim.y + Math.round(36 * k) + 9,
        pixScale: smallTxt,
        color: hasReward ? '#ffe46b' : TXT_MUTED,
        align: 'center',
      });

      for (let i = 0; i < QUEST_DEFS.length; i++) {
        const def = QUEST_DEFS[i];
        const tier = save.questTier[def.id] ?? 0;
        const goal = questTarget(def, tier);
        const cur = Math.min(goal, save.questProg[def.id] ?? 0);
        const ready = cur >= goal;
        const pos = this.posQuestRows[i];

        mount(L, this.questRowRigs[i], pos.x, pos.y, k * 0.92, 3);
        const qRatio = Math.max(0.05, cur / Math.max(1, goal));
        const qW = 232 * qRatio;
        this.questRowFills[i].scale.set(qW, 9, 4);
        this.questRowFills[i].position.set(-142 + qW * 0.5, -18, 5.2);
        this.questRowFills[i].material = matLamp(ready ? AMBER_LAMP : 0x4ee878, ready ? 1.85 : 1.5);
        this.questRowDots[i].visible = ready;

        this.putText(`qp.q1.${i}`, {
          text: `${def.title} (${cur}/${goal})`,
          x: pos.x - Math.round(16 * k),
          y: pos.y - Math.round(14 * k),
          pixScale: smallTxt,
          color: ready ? '#ffe46b' : TXT_CREAM,
          align: 'center',
        });
        this.putText(`qp.q2.${i}`, {
          text: ready
            ? `点击领取：+${def.rewardTokens}章 +${def.rewardCoins}币！`
            : `奖励：+${def.rewardTokens}战令章 +${def.rewardCoins}金币`,
          x: pos.x - Math.round(16 * k),
          y: pos.y + Math.round(6 * k),
          pixScale: smallTxt < 1 ? 0.55 : 0.75,
          color: ready ? '#7ef59a' : TXT_MUTED,
          align: 'center',
        });
      }
      return;
    }

    // ---------------------------------------------------------------- 6. 爆裂小队式三连点开箱页（chest）
    if (this.mode === 'chest') {
      mount(L, this.chestHintPlaqueRig, this.posChestPlaque.x, this.posChestPlaque.y, k * 0.94, 3);
      const opened = !!chestState?.opened;
      const res = chestState?.result ?? null;
      const vTier = chestState?.visualTier ?? 'common';
      const tierTxt = vTier === 'epic' ? '史诗金箱' : vTier === 'rare' ? '稀有紫箱' : '普通蓝箱';
      const tierCol = vTier === 'epic' ? '#ffe066' : vTier === 'rare' ? '#dfa2ff' : '#7ccbff';

      if (!opened) {
        this.chestAgainRig.visible = false;
        this.putText('ch.t1', {
          text: `爆裂补给箱 · 当前品阶：【${tierTxt}】`,
          x: this.posChestPlaque.x,
          y: this.posChestPlaque.y - Math.round(10 * k),
          pixScale: midTxt,
          color: tierCol,
          align: 'center',
        });
        this.putText('ch.t2', {
          text: `猛点中央宝箱跃迁升级！剩余敲击：${Math.max(1, 3 - (chestState?.tapCount ?? 0))} 次`,
          x: this.posChestPlaque.x,
          y: this.posChestPlaque.y + Math.round(16 * k),
          pixScale: smallTxt,
          color: TXT_CREAM,
          align: 'center',
        });
      } else if (res) {
        this.chestAgainRig.visible = true;
        const hSpec = HERO_SPECS[res.heroId];
        this.putText('ch.t1', {
          text: res.unlockedNew
            ? `【${res.tierLabel}】大爆！解锁新英雄：${hSpec.name}！`
            : `【${res.tierLabel}】开启！${hSpec.name} 能量卡 +${res.cardsAdded} 张`,
          x: this.posChestPlaque.x,
          y: this.posChestPlaque.y - Math.round(10 * k),
          pixScale: midTxt,
          color: '#ffe46b',
          align: 'center',
        });
        this.putText('ch.t2', {
          text: `额外获得：金币 +${res.coinsAdded} · 宝石 +${res.gemsAdded}`,
          x: this.posChestPlaque.x,
          y: this.posChestPlaque.y + Math.round(16 * k),
          pixScale: smallTxt,
          color: '#7ef5b5',
          align: 'center',
        });

        const agDep = Math.max(0, Math.min(1.2, this.chestAgainSp.step(0, dt)));
        mount(L, this.chestAgainRig, this.posChestAgain.x, this.posChestAgain.y, k * 0.94, 5);
        this.chestAgainCap.position.z = 6.5 - agDep * 4.2;
        const nextCostTxt =
          save.chests > 0
            ? `再开一箱 (免费×${save.chests})`
            : save.coins >= CHEST_COIN_COST
              ? `再开一箱 (${CHEST_COIN_COST}币)`
              : '返回大厅';
        this.putText('ch.again', {
          text: nextCostTxt,
          x: this.posChestAgain.x,
          y: this.posChestAgain.y + Math.round(34 * k) + 10,
          pixScale: smallTxt,
          color: TXT_BRASS,
          align: 'center',
        });
      }
    }
  }

  dispose(): void {
    this.hideAllText();
    const allRigs = [
      this.journeyBarRig,
      this.coinRig,
      this.gemRig,
      this.galleryBtnRig,
      this.sideBrawlerRig,
      this.sideQuestRig,
      this.sideChestRig,
      this.heroPrevRig,
      this.heroNextRig,
      this.heroPlateRig,
      this.eventCardRig,
      this.playBtnRig,
      this.subBackRig,
      this.brawlerBoardRig,
      this.btnEquipRig,
      this.btnUpgradeRig,
      ...this.heroSlotRigs,
      ...this.eventTabRigs,
      this.eventDetailRig,
      this.evPrevRig,
      this.evNextRig,
      this.evStartRig,
      this.passHeaderRig,
      this.passClaimBtnRig,
      ...this.questRowRigs,
      this.chestHintPlaqueRig,
      this.chestAgainRig,
    ];
    for (const g of allRigs) disposeUi(g);
  }
}
