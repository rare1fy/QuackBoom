// 《嘎嘎乱炸》微信小游戏级纯 3D 实物主界面（营地选关台 + 火炮/钢盔强化铁砧 + 3D 拉杆老虎机娱乐乱斗场）
// 严格遵守：100% 3D 立体受光实物构件、保留真实透视侧边厚度、所有按钮表面零文字（全部通过像素标签绘于控件旁/下方）。
import * as THREE from 'three';
import {
  CAMPAIGN_STAGES,
  getStageSpec,
  playerAtkMultiplier,
  playerDuckMaxHp,
  totalSquadPower,
  upgradeCost,
  type SaveData,
} from '../../core/worm/campaign';
import { MUTATOR_IDS, type MutatorId } from '../../core/worm/data';
import { BIOME_NAME, MUTATOR_TEXT, TITLE } from '../../core/worm/names';
import type { UiLayer } from '../ui3d/layer';
import { Spring } from '../ui3d/vox';
import { buildWeaponMesh } from './weapons3d';
import { buildWormSpecimen } from './wormBody';
import {
  AMBER_LAMP,
  BAKELITE,
  BRASS,
  BRASS_BRIGHT,
  BRASS_DARK,
  COPPER_TIP,
  DANGER_LAMP,
  IRON_DARK,
  OLIVE_DARK,
  OLIVE_HI,
  OLIVE_STEEL,
  ORANGE_LAMP,
  PINE_MID,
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
  brassCornerBlocks,
  buildBlocks,
  crateBoxBlocks,
  disposeUi,
  label,
  lampPart,
  matLamp,
  matSolid,
  mount,
  uiGroup,
  type BoxSpec,
} from './uiKit';

export interface LobbyActions {
  onSelectStage?: (stageId: number) => void;
  onStartCampaign?: (stageId: number) => void;
  onUpgrade?: (kind: 'atk' | 'hp') => void;
  onOpenSlot?: () => void;
  onOpenGallery?: () => void;
  onCloseSlot?: () => void;
  onPullSlot?: (rolled: MutatorId[]) => void;
  onStartBrawl?: (mutators: MutatorId[]) => void;
}

const LOBBY_TEXT_KEYS = [
  'lob.coins',
  'lob.power',
  'lob.gallery',
  'lob.title',
  'lob.sub',
  'lob.stage.no',
  'lob.stage.name',
  'lob.stage.tip',
  'lob.prev',
  'lob.next',
  'lob.atk.lv',
  'lob.atk.cost',
  'lob.hp.lv',
  'lob.hp.cost',
  'lob.play',
  'lob.slot',
  'slot.head',
  'slot.m0',
  'slot.m1',
  'slot.m2',
  'slot.desc',
  'slot.lever',
  'slot.back',
  'slot.go',
];

/** 构建一颗饱满立体的八角星章网格（零文字，亮金或暗铜） */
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
  mode: 'hidden' | 'lobby' | 'slot' = 'lobby';
  rolledMutators: MutatorId[] = ['roast', 'swap', 'twin'];

  private W = 1280;
  private H = 720;
  private k = 1;
  private actions: LobbyActions;

  // 营地主界面 3D 实物控件组
  private coinRig: THREE.Group;
  private coinSpin: THREE.Group;
  private powerRig: THREE.Group;
  private powerStarSpin: THREE.Group;
  private crestRig: THREE.Group;

  private stageBoardRig: THREE.Group;
  private stageStars: THREE.Mesh[] = [];
  private prevBtnRig: THREE.Group;
  private prevCap: THREE.Group;
  private nextBtnRig: THREE.Group;
  private nextCap: THREE.Group;

  private atkRig: THREE.Group;
  private atkCap: THREE.Group;
  private atkSpin: THREE.Group;

  private hpRig: THREE.Group;
  private hpCap: THREE.Group;
  private hpSpin: THREE.Group;

  private startRig: THREE.Group;
  private startPlunger: THREE.Group;

  private slotEntryRig: THREE.Group;
  private slotEntryMiniLever: THREE.Group;
  private galleryBtnRig: THREE.Group;
  private galleryMiniDuck: THREE.Group;

  // 3D 拉杆老虎机弹窗控件组
  private banditRig: THREE.Group;
  private reelRigs: THREE.Group[] = [];
  private leverPivot: THREE.Group;
  private slotBackRig: THREE.Group;
  private slotBackCap: THREE.Group;
  private slotGoRig: THREE.Group;
  private slotGoCap: THREE.Group;

  // 弹簧与老虎机旋转状态
  private prevSp = new Spring(320, 18);
  private nextSp = new Spring(320, 18);
  private atkSp = new Spring(320, 18);
  private hpSp = new Spring(320, 18);
  private startSp = new Spring(280, 18);
  private slotEntrySp = new Spring(300, 18);
  private galleryBtnSp = new Spring(300, 18);
  private slotBackSp = new Spring(300, 18);
  private slotGoSp = new Spring(280, 18);
  private leverSp = new Spring(220, 15);

  private spinTimer = 0;
  private spinning = false;
  private reelAngles = [0, 1.2, 2.4];
  private reelStopTimes = [0.55, 0.95, 1.35];

  // 屏幕触控热区坐标缓存
  private posCoin = { x: 120, y: 44 };
  private posGallery = { x: 86, y: 112, r: 36 };
  private posPower = { x: 1160, y: 44 };
  private posCrest = { x: 640, y: 46 };
  private posStage = { x: 640, y: 292 };
  private posPrev = { x: 420, y: 292, r: 38 };
  private posNext = { x: 860, y: 292, r: 38 };
  private posAtk = { x: 210, y: 626, r: 48 };
  private posHp = { x: 440, y: 626, r: 48 };
  private posStart = { x: 750, y: 618, r: 62 };
  private posSlotBtn = { x: 1060, y: 626, r: 48 };

  private posBandit = { x: 640, y: 300 };
  private posLeverHit = { x: 835, y: 280, r: 58 };
  private posSlotBack = { x: 500, y: 620, r: 46 };
  private posSlotGo = { x: 740, y: 618, r: 58 };

  constructor(private L: UiLayer, actions: LobbyActions = {}) {
    this.actions = actions;

    this.coinRig = uiGroup(L);
    this.coinSpin = new THREE.Group();
    this.buildCoinPlaque();

    this.powerRig = uiGroup(L);
    this.powerStarSpin = new THREE.Group();
    this.buildPowerPlaque();

    this.crestRig = uiGroup(L, { noTilt: true });
    this.buildTitleCrest();

    this.stageBoardRig = uiGroup(L, { noTilt: true });
    this.buildStageBoard();

    this.prevBtnRig = uiGroup(L);
    this.prevCap = new THREE.Group();
    this.buildArrowButton(this.prevBtnRig, this.prevCap, -1);

    this.nextBtnRig = uiGroup(L);
    this.nextCap = new THREE.Group();
    this.buildArrowButton(this.nextBtnRig, this.nextCap, 1);

    this.atkRig = uiGroup(L);
    this.atkCap = new THREE.Group();
    this.atkSpin = new THREE.Group();
    this.buildUpgradeStation('atk');

    this.hpRig = uiGroup(L);
    this.hpCap = new THREE.Group();
    this.hpSpin = new THREE.Group();
    this.buildUpgradeStation('hp');

    this.startRig = uiGroup(L);
    this.startPlunger = new THREE.Group();
    this.buildStartPlunger();

    this.slotEntryRig = uiGroup(L);
    this.slotEntryMiniLever = new THREE.Group();
    this.buildSlotEntryButton();

    this.galleryBtnRig = uiGroup(L);
    this.galleryMiniDuck = new THREE.Group();
    this.buildGalleryButton();

    // 3D 拉杆老虎机弹窗
    this.banditRig = uiGroup(L, { noTilt: true });
    this.leverPivot = new THREE.Group();
    this.buildSlotMachine();

    this.slotBackRig = uiGroup(L);
    this.slotBackCap = new THREE.Group();
    this.buildArrowButton(this.slotBackRig, this.slotBackCap, -1);

    this.slotGoRig = uiGroup(L);
    this.slotGoCap = new THREE.Group();
    this.buildSlotGoButton();

    this.layout(this.W, this.H);
  }

  private buildCoinPlaque(): void {
    const boxes: BoxSpec[] = [
      ...crateBoxBlocks(148, 42, 12, { slats: 2, frameW: 4.5, cornerArm: 10 }),
      [14, 0, 102, 28, 2.2, 3, WALNUT_DEEP],
    ];
    this.coinRig.add(buildBlocks(boxes));

    // 左侧旋转 3D 八角大金币（零文字纯几何浮雕）
    const coinMesh = buildBlocks(
      [[0, 0, 5, 12, 0, 5.5, AMBER_LAMP]],
      [
        { x: 0, y: 0, z: 0, rFront: 13, rBack: 13, depth: 4.2, color: BRASS_BRIGHT },
        { x: 0, y: 0, z: 0, rFront: 9.5, rBack: 9.5, depth: 5.0, color: BRASS },
      ]
    );
    this.coinSpin.position.set(-48, 0, 6);
    this.coinSpin.add(coinMesh);
    this.coinRig.add(this.coinSpin);
  }

  private buildPowerPlaque(): void {
    const boxes: BoxSpec[] = [
      ...crateBoxBlocks(176, 42, 12, { slats: 2, frameW: 4.5, cornerArm: 10 }),
      [-12, 0, 132, 28, 2.2, 3, WALNUT_DEEP],
    ];
    this.powerRig.add(buildBlocks(boxes));

    const starMesh = buildBlocks(makeStarBlocks(0, 0.92, BRASS_BRIGHT));
    this.powerStarSpin.position.set(64, 0, 6.5);
    this.powerStarSpin.add(starMesh);
    this.powerRig.add(this.powerStarSpin);
  }

  private buildTitleCrest(): void {
    const boxes: BoxSpec[] = [
      ...crateBoxBlocks(256, 54, 15, { slats: 3, frameW: 5.5, cornerArm: 14 }),
      [0, 0, 228, 38, 2.4, 3.2, WALNUT_DEEP],
      [-118, 0, 6, 32, 4.5, 4, TEAM_RED],
      [118, 0, 6, 32, 4.5, 4, TEAM_BLUE],
    ];
    this.crestRig.add(buildBlocks(boxes));
  }

  private buildStageBoard(): void {
    const W = 328;
    const H = 122;
    const boxes: BoxSpec[] = [
      ...crateBoxBlocks(W, H, 18, { slats: 4, frameW: 6.5, cornerArm: 16 }),
      [0, -6, W - 26, H - 32, 2.4, 3.5, WALNUT_DEEP],
      [0, 38, 156, 26, 3.5, 5, OLIVE_DARK],
      [0, 50, 160, 3, 5.2, 4, BRASS],
    ];
    this.stageBoardRig.add(buildBlocks(boxes));

    // 关卡牌匾顶部 3 枚实体 3D 星章
    for (let i = 0; i < 3; i++) {
      const star = lampPart(AMBER_LAMP, 1.65, 16, 16, 5.5);
      star.position.set((i - 1) * 34, 38, 7.5);
      star.rotation.z = Math.PI / 4;
      this.stageStars.push(star);
      this.stageBoardRig.add(star);
    }
  }

  private buildArrowButton(rig: THREE.Group, cap: THREE.Group, dir: -1 | 1): void {
    rig.add(
      buildBlocks([
        ...crateBoxBlocks(58, 58, 13, { slats: 2, frameW: 4.5, cornerArm: 11 }),
        [0, 0, 42, 42, 2.2, 3, BAKELITE],
      ])
    );
    // 按钮顶面纯立体黄铜三角折角箭头浮雕（零文字！）
    cap.position.set(0, 0, 6.2);
    cap.add(
      buildBlocks([
        [0, 0, 38, 38, 0, 5.5, OLIVE_STEEL],
        [0, 17, 38, 3, 1.5, 4.5, OLIVE_HI],
        [dir * -3, 0, 12, 7, 4.2, 4, BRASS_BRIGHT],
        [dir * 5, 6, 9, 7, 4.2, 4, BRASS],
        [dir * 5, -6, 9, 7, 4.2, 4, BRASS],
        [dir * 10, 0, 7, 7, 4.6, 4.2, AMBER_LAMP],
      ])
    );
    rig.add(cap);
  }

  private buildUpgradeStation(kind: 'atk' | 'hp'): void {
    const rig = kind === 'atk' ? this.atkRig : this.hpRig;
    const cap = kind === 'atk' ? this.atkCap : this.hpCap;
    const spin = kind === 'atk' ? this.atkSpin : this.hpSpin;

    rig.add(
      buildBlocks([
        ...crateBoxBlocks(84, 68, 15, { slats: 2, frameW: 5, cornerArm: 12 }),
        [0, 0, 66, 50, 2.2, 3, WALNUT_DEEP],
      ])
    );

    cap.position.set(0, 0, 6.2);
    cap.add(
      buildBlocks([
        [0, -4, 60, 42, 0, 5.5, kind === 'atk' ? PINE_WARM : OLIVE_STEEL],
        [0, 15, 60, 3.2, 1.5, 4.5, BRASS_BRIGHT],
        [0, -23, 60, 3.2, 1.5, 4.5, BRASS_DARK],
      ])
    );

    spin.position.set(0, 4, 11);
    if (kind === 'atk') {
      // 3D PBR 迎风火箭筒微缩实物在铁砧上旋转！
      const gun = buildWeaponMesh('bazooka', { ui: true });
      gun.scale.setScalar(42);
      spin.add(gun);
    } else {
      // 3D PBR 军绿烤漆钢盔 + 亮黄铜盾徽在护甲架上旋转！
      const helm = buildBlocks(
        [
          [0, -5, 34, 6, 0, 34, OLIVE_DARK],
          [0, 2, 28, 14, 0, 28, OLIVE_STEEL],
          [0, 10, 20, 6, 0, 20, OLIVE_HI],
          [0, 2, 10, 10, 15, 4, BRASS_BRIGHT],
        ]
      );
      spin.add(helm);
    }
    cap.add(spin);
    rig.add(cap);
  }

  private buildStartPlunger(): void {
    this.startRig.add(
      buildBlocks(
        [
          ...crateBoxBlocks(136, 76, 18, { slats: 3, frameW: 5.5, cornerArm: 15 }),
          [0, 0, 114, 56, 2.4, 3.5, BAKELITE],
        ]
      )
    );

    // 超醒目赤红镶金立体主出击按钮盘 + 双交叉炮管准星浮雕（零文字！）
    this.startPlunger.position.set(0, 0, 7.8);
    this.startPlunger.add(
      buildBlocks([
        [0, 0, 104, 48, 0, 7.5, TEAM_RED],
        [0, 21.5, 104, 3.5, 2, 5.5, BRASS_BRIGHT],
        [0, -21.5, 104, 3.5, 2, 5.5, BRASS_DARK],
        [-49.5, 0, 3.5, 44, 2, 5.5, BRASS],
        [49.5, 0, 3.5, 44, 2, 5.5, BRASS],
        // 中央立体亮黄铜剑形进击徽章（零文字！）
        [-6, 0, 26, 8, 5.2, 4.2, BRASS_BRIGHT],
        [8, 7, 10, 6, 5.2, 4.2, BRASS_BRIGHT],
        [8, -7, 10, 6, 5.2, 4.2, BRASS_BRIGHT],
        [15, 0, 9, 8, 5.6, 4.5, AMBER_LAMP],
      ])
    );
    this.startRig.add(this.startPlunger);
  }

  private buildSlotEntryButton(): void {
    this.slotEntryRig.add(
      buildBlocks([
        ...crateBoxBlocks(88, 68, 15, { slats: 2, frameW: 5, cornerArm: 12 }),
        [0, -2, 62, 44, 2.5, 4, IRON_DARK],
        // 迷你三滚轮视窗浮雕（零文字！）
        [-16, 0, 14, 26, 6.2, 4.5, BRASS_BRIGHT],
        [0, 0, 14, 26, 6.2, 4.5, TEAM_RED],
        [16, 0, 14, 26, 6.2, 4.5, TEAM_BLUE],
        [0, 20, 48, 6, 6.5, 5, AMBER_LAMP],
      ])
    );

    // 右侧微缩可摇动红球拉杆
    this.slotEntryMiniLever.position.set(36, -6, 6);
    this.slotEntryMiniLever.add(
      buildBlocks([
        [4, 0, 8, 8, 0, 6, BRASS],
        [6, 14, 4.5, 24, 2, 4.5, BRASS_BRIGHT],
        [6, 28, 12, 12, 3, 12, DANGER_LAMP],
      ])
    );
    this.slotEntryRig.add(this.slotEntryMiniLever);
  }

  private buildSlotMachine(): void {
    const W = 356;
    const H = 228;
    const boxes: BoxSpec[] = [
      ...crateBoxBlocks(W, H, 22, { slats: 5, frameW: 8, cornerArm: 20 }),
      // 上方三联滚轮机械暗舱
      [0, 26, 286, 98, 2.5, 5, IRON_DARK],
      [0, 76, 292, 5, 5.5, 5, BRASS_BRIGHT],
      [0, -24, 292, 5, 5.5, 5, BRASS],
      [-96, 26, 5, 96, 5.5, 5, BRASS_DARK],
      [96, 26, 5, 96, 5.5, 5, BRASS_DARK],
      // 下方深胡桃词条铭牌显示槽
      [0, -68, 304, 68, 2.6, 4, WALNUT_DEEP],
      [0, -34, 308, 3.5, 4.8, 4, BRASS],
      [0, -102, 308, 3.5, 4.8, 4, BRASS_DARK],
      // 机顶跑马灯冠座
      [0, H / 2 + 6, 168, 16, 4, 12, WALNUT],
      [-56, H / 2 + 6, 14, 8, 10, 6, AMBER_LAMP],
      [0, H / 2 + 6, 18, 10, 10, 6, DANGER_LAMP],
      [56, H / 2 + 6, 14, 8, 10, 6, AMBER_LAMP],
      // 右侧拉杆机械轴座
      [W / 2 + 10, -8, 22, 42, 0, 18, BRASS_DARK],
      [W / 2 + 18, -8, 12, 26, 2, 14, BRASS],
    ];
    this.banditRig.add(buildBlocks(boxes));

    // 3 个独立绕 X 轴飞速旋转的八角彩钻滚轮！
    const reelColors = [
      [TEAM_RED, BRASS_BRIGHT, TEAM_BLUE, ORANGE_LAMP],
      [BRASS_BRIGHT, TEAM_BLUE, DANGER_LAMP, PINE_WARM],
      [TEAM_BLUE, ORANGE_LAMP, TEAM_RED, BRASS_BRIGHT],
    ];
    for (let r = 0; r < 3; r++) {
      const rx = (r - 1) * 92;
      const reelGrp = new THREE.Group();
      reelGrp.position.set(rx, 26, 4);

      const drumSpecs: BoxSpec[] = [];
      // 八面滚筒外镶彩块
      for (let f = 0; f < 8; f++) {
        const ang = (f / 8) * Math.PI * 2;
        const py = Math.sin(ang) * 32;
        const pz = Math.cos(ang) * 32;
        const col = reelColors[r][f % 4];
        drumSpecs.push([0, py, 64, 15, pz, 15, col]);
      }
      const drum = buildBlocks(
        drumSpecs,
        [{ x: 0, y: 0, z: 0, rFront: 33, rBack: 33, depth: 72, color: BAKELITE }]
      );
      // Cylinder 默认绕 Z 延伸，转为横向滚筒轴沿 X！
      drum.geometry.rotateY(Math.PI / 2);
      // 重新用横轴几何体组装
      disposeUi(drum);

      const cleanDrum = new THREE.Group();
      const coreCyl = new THREE.Mesh(
        new THREE.CylinderGeometry(33, 33, 68, 8).rotateZ(Math.PI / 2),
        matSolid(PINE_WARM)
      );
      cleanDrum.add(coreCyl);
      const rimL = new THREE.Mesh(
        new THREE.CylinderGeometry(35.5, 35.5, 5, 8).rotateZ(Math.PI / 2),
        matSolid(BRASS)
      );
      rimL.position.x = -33;
      const rimR = rimL.clone();
      rimR.position.x = 33;
      cleanDrum.add(rimL, rimR);

      for (let f = 0; f < 8; f++) {
        const ang = (f / 8) * Math.PI * 2;
        const gem = new THREE.Mesh(
          new THREE.BoxGeometry(36, 13, 6),
          f % 2 === 0 ? matLamp(reelColors[r][f % 4], 1.12) : matSolid(reelColors[r][f % 4])
        );
        gem.position.set(0, Math.sin(ang) * 33.5, Math.cos(ang) * 33.5);
        gem.rotation.x = -ang;
        cleanDrum.add(gem);
      }

      reelGrp.add(cleanDrum);
      this.reelRigs.push(reelGrp);
      this.banditRig.add(reelGrp);
    }

    // 右侧可拉动大号黄铜连杆 + 大红圆球握把！
    this.leverPivot.position.set(W / 2 + 20, -8, 2);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 5.5, 88, 10), matSolid(BRASS_BRIGHT));
    arm.position.set(4, 44, 0);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(17, 16, 12), matSolid(TEAM_RED));
    knob.position.set(4, 92, 0);
    const knobRing = new THREE.Mesh(new THREE.CylinderGeometry(8, 8, 5, 10), matSolid(BRASS_BRIGHT));
    knobRing.position.set(4, 76, 0);
    this.leverPivot.add(arm, knobRing, knob);
    this.banditRig.add(this.leverPivot);
  }

  private buildSlotGoButton(): void {
    this.slotGoRig.add(
      buildBlocks([
        ...crateBoxBlocks(132, 64, 16, { slats: 2, frameW: 5, cornerArm: 14 }),
        [0, 0, 110, 46, 2.2, 3, BAKELITE],
      ])
    );
    this.slotGoCap.position.set(0, 0, 6.8);
    this.slotGoCap.add(
      buildBlocks([
        [0, 0, 100, 40, 0, 6.5, TEAM_RED],
        [0, 18, 100, 3, 1.5, 5, BRASS_BRIGHT],
        [0, -18, 100, 3, 1.5, 5, BRASS_DARK],
        ...makeStarBlocks(4.8, 0.95, BRASS_BRIGHT),
      ])
    );
    this.slotGoRig.add(this.slotGoCap);
  }

  private buildGalleryButton(): void {
    this.galleryBtnRig.add(
      buildBlocks(
        [
          ...crateBoxBlocks(74, 54, 13, { slats: 2, frameW: 4.5, cornerArm: 10 }),
          [0, 0, 56, 36, 2.0, 3, WALNUT_DEEP],
        ],
        [{ x: 0, y: -9, z: 5.5, rFront: 15, rBack: 16, depth: 3.5, color: BRASS }]
      )
    );
    const duckSpec = buildWormSpecimen(0, 2, null, 'duck', { bird: 'duck', slot: 2 });
    duckSpec.scale.setScalar(34);
    duckSpec.position.set(0, -10, 8.5);
    this.galleryMiniDuck.add(duckSpec);
    this.galleryBtnRig.add(this.galleryMiniDuck);
  }

  // ================================================================ 状态切换与摇奖逻辑

  setMode(next: 'hidden' | 'lobby' | 'slot'): void {
    this.mode = next;
    if (next === 'hidden') {
      this.setLobbyGroupsVisible(false);
      this.setSlotGroupsVisible(false);
      this.hideAllText();
    } else if (next === 'slot') {
      this.setLobbyGroupsVisible(false);
      this.hideAllText();
      this.triggerLeverSpin();
    }
  }

  /** 拉下 3D 老虎机拉杆，随机摇出 3 个互不重复的奇葩词条组合！ */
  triggerLeverSpin(): MutatorId[] {
    const pool = [...MUTATOR_IDS];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }
    this.rolledMutators = [pool[0], pool[1], pool[2]];
    this.spinning = true;
    this.spinTimer = 0;
    this.leverSp.x = 1.05;
    this.leverSp.v = 4.5;
    this.actions.onPullSlot?.(this.rolledMutators);
    return this.rolledMutators;
  }

  private setLobbyGroupsVisible(vis: boolean): void {
    this.coinRig.visible = vis;
    this.powerRig.visible = vis;
    this.crestRig.visible = vis;
    this.stageBoardRig.visible = vis;
    this.prevBtnRig.visible = vis;
    this.nextBtnRig.visible = vis;
    this.atkRig.visible = vis;
    this.hpRig.visible = vis;
    this.startRig.visible = vis;
    this.slotEntryRig.visible = vis;
    this.galleryBtnRig.visible = vis;
  }

  private setSlotGroupsVisible(vis: boolean): void {
    this.banditRig.visible = vis;
    this.slotBackRig.visible = vis;
    this.slotGoRig.visible = vis;
  }

  hideAllText(): void {
    for (const key of LOBBY_TEXT_KEYS) {
      this.L.text.hide(key);
    }
  }

  layout(w: number, h: number): void {
    this.W = Math.max(320, w);
    this.H = Math.max(240, h);
    const k = Math.max(0.55, Math.min(1.04, Math.min(this.H / 640, this.W / 1120)));
    this.k = k;

    const topY = Math.max(28, Math.round(40 * k));
    this.posCoin = { x: Math.max(82, Math.round(108 * k)), y: topY };
    this.posGallery = {
      x: Math.max(58, Math.round(76 * k)),
      y: topY + Math.round(68 * k),
      r: Math.max(28, 38 * k),
    };
    this.posPower = { x: Math.min(this.W - 96, Math.round(this.W - 122 * k)), y: topY };
    this.posCrest = { x: Math.round(this.W / 2), y: Math.max(32, Math.round(44 * k)) };

    const stageY = Math.round(this.H * 0.41);
    this.posStage = { x: Math.round(this.W / 2), y: stageY };
    const arrowOff = Math.round(228 * k);
    this.posPrev = { x: Math.round(this.W / 2 - arrowOff), y: stageY, r: Math.max(26, 36 * k) };
    this.posNext = { x: Math.round(this.W / 2 + arrowOff), y: stageY, r: Math.max(26, 36 * k) };

    const botY = Math.min(Math.round(this.H - 76 * k), this.H - Math.round(34 * k) - 34);
    this.posAtk = { x: Math.round(this.W * 0.16), y: botY, r: Math.max(34, 48 * k) };
    this.posHp = { x: Math.round(this.W * 0.35), y: botY, r: Math.max(34, 48 * k) };
    this.posStart = { x: Math.round(this.W * 0.58), y: botY - Math.round(4 * k), r: Math.max(44, 66 * k) };
    this.posSlotBtn = { x: Math.round(this.W * 0.83), y: botY, r: Math.max(34, 48 * k) };

    this.posBandit = { x: Math.round(this.W / 2 - 14 * k), y: Math.round(this.H * 0.4) };
    this.posLeverHit = {
      x: Math.round(this.posBandit.x + 198 * k),
      y: Math.round(this.posBandit.y - 16 * k),
      r: Math.max(44, 62 * k),
    };
    this.posSlotBack = { x: Math.round(this.W * 0.36), y: botY, r: Math.max(30, 42 * k) };
    this.posSlotGo = { x: Math.round(this.W * 0.6), y: botY, r: Math.max(42, 62 * k) };
  }

  pointer(type: string, x: number, y: number, save: SaveData): boolean {
    if (this.mode === 'hidden' || type !== 'down') return false;

    if (this.mode === 'slot') {
      if (Math.hypot(x - this.posLeverHit.x, y - this.posLeverHit.y) <= this.posLeverHit.r) {
        this.triggerLeverSpin();
        return true;
      }
      if (Math.hypot(x - this.posSlotBack.x, y - this.posSlotBack.y) <= this.posSlotBack.r) {
        this.slotBackSp.kick(12);
        this.setMode('lobby');
        this.actions.onCloseSlot?.();
        return true;
      }
      if (
        Math.abs(x - this.posSlotGo.x) <= 72 * this.k &&
        y >= this.posSlotGo.y - 38 * this.k &&
        y <= this.posSlotGo.y + 52 * this.k
      ) {
        this.slotGoSp.kick(12);
        this.spinning = false;
        this.actions.onStartBrawl?.([...this.rolledMutators]);
        return true;
      }
      // 点击老虎机滚轮舱也可直接拉杆重摇
      if (Math.abs(x - this.posBandit.x) <= 165 * this.k && Math.abs(y - this.posBandit.y) <= 98 * this.k) {
        this.triggerLeverSpin();
        return true;
      }
      return true;
    }

    // 营地主界面交互
    if (Math.hypot(x - this.posGallery.x, y - this.posGallery.y) <= this.posGallery.r) {
      this.galleryBtnSp.kick(14);
      this.actions.onOpenGallery?.();
      return true;
    }
    if (Math.hypot(x - this.posPrev.x, y - this.posPrev.y) <= this.posPrev.r) {
      this.prevSp.kick(14);
      const prevId = save.selectedStage <= 1 ? CAMPAIGN_STAGES.length : save.selectedStage - 1;
      this.actions.onSelectStage?.(prevId);
      return true;
    }
    if (Math.hypot(x - this.posNext.x, y - this.posNext.y) <= this.posNext.r) {
      this.nextSp.kick(14);
      const nextId = save.selectedStage >= CAMPAIGN_STAGES.length ? 1 : save.selectedStage + 1;
      this.actions.onSelectStage?.(nextId);
      return true;
    }
    if (
      Math.abs(x - this.posAtk.x) <= 52 * this.k &&
      y >= this.posAtk.y - 38 * this.k &&
      y <= this.posAtk.y + 58 * this.k
    ) {
      this.atkSp.kick(14);
      this.actions.onUpgrade?.('atk');
      return true;
    }
    if (
      Math.abs(x - this.posHp.x) <= 52 * this.k &&
      y >= this.posHp.y - 38 * this.k &&
      y <= this.posHp.y + 58 * this.k
    ) {
      this.hpSp.kick(14);
      this.actions.onUpgrade?.('hp');
      return true;
    }
    if (
      Math.abs(x - this.posStart.x) <= 78 * this.k &&
      y >= this.posStart.y - 44 * this.k &&
      y <= this.posStart.y + 62 * this.k
    ) {
      this.startSp.kick(14);
      const targetStage = Math.min(save.selectedStage, save.unlockedStage);
      this.actions.onStartCampaign?.(targetStage);
      return true;
    }
    if (
      Math.abs(x - this.posSlotBtn.x) <= 54 * this.k &&
      y >= this.posSlotBtn.y - 38 * this.k &&
      y <= this.posSlotBtn.y + 58 * this.k
    ) {
      this.slotEntrySp.kick(14);
      this.setMode('slot');
      this.actions.onOpenSlot?.();
      return true;
    }

    // 点击中央关卡木牌在已解锁时也可直接开战
    if (
      Math.abs(x - this.posStage.x) <= 148 * this.k &&
      Math.abs(y - this.posStage.y) <= 56 * this.k &&
      save.selectedStage <= save.unlockedStage
    ) {
      this.startSp.kick(12);
      this.actions.onStartCampaign?.(save.selectedStage);
      return true;
    }

    return false;
  }

  draw(save: SaveData, dt: number, time: number): void {
    if (this.mode === 'hidden') return;

    const L = this.L;
    const k = this.k;
    const smallTxt = k < 0.78 ? 0.55 : 1;
    const midTxt = k >= 0.88 ? 1.5 : k < 0.78 ? 0.55 : 1;
    const stageHeadTxt = k >= 0.88 ? 1.5 : 1;

    if (this.mode === 'slot') {
      this.setLobbyGroupsVisible(false);
      this.setSlotGroupsVisible(true);

      if (this.spinning) {
        this.spinTimer += dt;
        if (this.spinTimer >= this.reelStopTimes[2]) {
          this.spinning = false;
        }
      }

      const lev = Math.max(-0.2, Math.min(1.25, this.leverSp.step(0, dt)));
      this.leverPivot.rotation.x = lev;

      for (let r = 0; r < 3; r++) {
        const rolling = this.spinning && this.spinTimer < this.reelStopTimes[r];
        if (rolling) {
          this.reelAngles[r] += dt * (18 - r * 2.2);
        } else {
          const snap = Math.round(this.reelAngles[r] / (Math.PI / 4)) * (Math.PI / 4);
          this.reelAngles[r] += (snap - this.reelAngles[r]) * Math.min(1, dt * 14);
        }
        this.reelRigs[r].rotation.x = this.reelAngles[r];
      }

      mount(L, this.banditRig, this.posBandit.x, this.posBandit.y, k * 0.96, 4);
      this.banditRig.rotation.set(-0.07, -0.05 + Math.sin(time * 0.9) * 0.02, 0);

      const backDep = Math.max(0, Math.min(1.2, this.slotBackSp.step(0, dt)));
      mount(L, this.slotBackRig, this.posSlotBack.x, this.posSlotBack.y, k * 0.94, 5);
      this.slotBackCap.position.z = 6.2 - backDep * 4.2;

      const goDep = Math.max(0, Math.min(1.2, this.slotGoSp.step(0, dt)));
      mount(L, this.slotGoRig, this.posSlotGo.x, this.posSlotGo.y, k * 0.98, 5);
      this.slotGoCap.position.z = 6.8 - goDep * 4.5 + Math.sin(time * 5.2) * 0.8;

      label(L, 'slot.head', {
        text: '奇葩乱斗老虎机 · 每次拉杆随机叠 3 个词条',
        x: this.posBandit.x,
        y: this.posBandit.y - Math.round(134 * k),
        pixScale: smallTxt,
        color: TXT_BRASS,
        align: 'center',
      });

      for (let i = 0; i < 3; i++) {
        const mid = this.rolledMutators[i];
        const revealed = !this.spinning || this.spinTimer >= this.reelStopTimes[i];
        const mInfo = MUTATOR_TEXT[mid];
        label(L, `slot.m${i}`, {
          text: revealed ? `【${mInfo.name}】` : '【？？？】',
          x: this.posBandit.x + (i - 1) * Math.round(96 * k),
          y: this.posBandit.y + Math.round(56 * k),
          pixScale: smallTxt,
          color: revealed ? '#ffe268' : TXT_MUTED,
          align: 'center',
        });
      }

      const focusMut = MUTATOR_TEXT[this.rolledMutators[Math.floor(time * 0.7) % 3]];
      label(L, 'slot.desc', {
        text: this.spinning ? '齿轮飞转摇奖中...' : `${focusMut.name}：${focusMut.desc}`,
        x: this.posBandit.x,
        y: this.posBandit.y + Math.round(84 * k),
        pixScale: smallTxt,
        color: TXT_CREAM,
        align: 'center',
      });

      label(L, 'slot.lever', {
        text: '点拉杆重摇',
        x: this.posBandit.x + Math.round(218 * k),
        y: this.posBandit.y + Math.round(24 * k),
        pixScale: smallTxt,
        color: TXT_BRASS,
        align: 'center',
      });

      label(L, 'slot.back', {
        text: '回营地',
        x: this.posSlotBack.x,
        y: this.posSlotBack.y + Math.round(32 * k) + 12,
        pixScale: smallTxt,
        color: TXT_MUTED,
        align: 'center',
      });
      label(L, 'slot.go', {
        text: '带着词条开轰！',
        x: this.posSlotGo.x,
        y: this.posSlotGo.y + Math.round(34 * k) + 12,
        pixScale: smallTxt,
        color: TXT_BRASS,
        align: 'center',
      });
      return;
    }

    // ---------------------------------------------------------------- 营地主界面渲染
    this.setSlotGroupsVisible(false);
    this.setLobbyGroupsVisible(true);

    // 1. 左上金币牌匾与右上总星战力牌匾
    mount(L, this.coinRig, this.posCoin.x, this.posCoin.y, k * 0.9);
    this.coinSpin.rotation.y = time * 2.1;
    label(L, 'lob.coins', {
      text: `${save.coins}`,
      x: this.posCoin.x + Math.round(14 * k),
      y: this.posCoin.y,
      pixScale: midTxt,
      color: TXT_BRASS,
      align: 'center',
    });

    let earnedStars = 0;
    for (const st of CAMPAIGN_STAGES) {
      earnedStars += save.stageStars[st.id] ?? 0;
    }
    const power = totalSquadPower(save);
    mount(L, this.powerRig, this.posPower.x, this.posPower.y, k * 0.9);
    this.powerStarSpin.rotation.y = -time * 1.8;
    label(L, 'lob.power', {
      text: `${earnedStars}/30星 · 战力${power}`,
      x: this.posPower.x - Math.round(12 * k),
      y: this.posPower.y,
      pixScale: smallTxt,
      color: TXT_CREAM,
      align: 'center',
    });

    // 1b. 左上「鹅鸭图鉴」3D 微缩展台钮
    const gDep = Math.max(0, Math.min(1.2, this.galleryBtnSp.step(0, dt)));
    mount(L, this.galleryBtnRig, this.posGallery.x, this.posGallery.y, k * (0.88 - gDep * 0.05), 3);
    this.galleryMiniDuck.rotation.y = Math.sin(time * 1.4) * 0.45;
    label(L, 'lob.gallery', {
      text: '鹅鸭图鉴',
      x: this.posGallery.x,
      y: this.posGallery.y + Math.round(28 * k) + 10,
      pixScale: smallTxt,
      color: TXT_BRASS,
      align: 'center',
    });

    // 2. 顶部正中主标题木匾
    mount(L, this.crestRig, this.posCrest.x, this.posCrest.y, k * 0.94, 2);
    this.crestRig.rotation.set(-0.08, Math.sin(time * 0.8) * 0.025, 0);
    label(L, 'lob.title', {
      text: TITLE,
      x: this.posCrest.x,
      y: this.posCrest.y,
      pixScale: k >= 0.78 ? 2 : 1,
      color: TXT_BRASS,
      align: 'center',
    });

    // 3. 中央单人闯关选关牌匾 + 左右选关铜钮（规则固定不随机！）
    const st = getStageSpec(save.selectedStage);
    const locked = st.id > save.unlockedStage;
    const stars = save.stageStars[st.id] ?? 0;

    mount(L, this.stageBoardRig, this.posStage.x, this.posStage.y, k * 0.95, 3);
    this.stageBoardRig.rotation.set(-0.07, Math.cos(time * 0.7) * 0.025, 0);
    for (let i = 0; i < 3; i++) {
      this.stageStars[i].material = i < stars ? matLamp(AMBER_LAMP, 1.75) : matSolid(BRASS_DARK);
      const sPop = i < stars ? 1 + Math.sin(time * 4 + i) * 0.08 : 0.82;
      this.stageStars[i].scale.set(15 * sPop, 15 * sPop, 5.5);
    }

    const pDep = Math.max(0, Math.min(1.2, this.prevSp.step(0, dt)));
    mount(L, this.prevBtnRig, this.posPrev.x, this.posPrev.y, k * 0.92, 3);
    this.prevCap.position.z = 6.2 - pDep * 4.2;

    const nDep = Math.max(0, Math.min(1.2, this.nextSp.step(0, dt)));
    mount(L, this.nextBtnRig, this.posNext.x, this.posNext.y, k * 0.92, 3);
    this.nextCap.position.z = 6.2 - nDep * 4.2;

    const biomeTag = BIOME_NAME[st.biome];
    const ruleTag =
      st.fixedMutators.length > 0
        ? `固定机制·${MUTATOR_TEXT[st.fixedMutators[0]].name}`
        : '经典物理破阵';
    label(L, 'lob.stage.no', {
      text: `第 ${st.id} / ${CAMPAIGN_STAGES.length} 关 · ${biomeTag}（${ruleTag}）`,
      x: this.posStage.x,
      y: this.posStage.y - Math.round(10 * k),
      pixScale: smallTxt,
      color: locked ? TXT_MUTED : TXT_CREAM,
      align: 'center',
    });
    label(L, 'lob.stage.name', {
      text: locked ? `未解锁 · ${st.name}` : st.name,
      x: this.posStage.x,
      y: this.posStage.y + Math.round(15 * k),
      pixScale: locked ? smallTxt : stageHeadTxt,
      color: locked ? TXT_MUTED : st.geese.some(g => g.isBoss) ? TXT_DANGER : TXT_BRASS,
      align: 'center',
    });
    label(L, 'lob.stage.tip', {
      text: locked ? `通关第 ${st.id - 1} 关后解锁本关！` : st.sub,
      x: this.posStage.x,
      y: this.posStage.y + Math.round(42 * k),
      pixScale: smallTxt,
      color: locked ? TXT_MUTED : '#e8f7d4',
      align: 'center',
    });
    label(L, 'lob.prev', {
      text: '上一关',
      x: this.posPrev.x,
      y: this.posPrev.y + Math.round(32 * k) + 11,
      pixScale: smallTxt,
      color: TXT_MUTED,
      align: 'center',
    });
    label(L, 'lob.next', {
      text: '下一关',
      x: this.posNext.x,
      y: this.posNext.y + Math.round(32 * k) + 11,
      pixScale: smallTxt,
      color: TXT_MUTED,
      align: 'center',
    });

    // 4. 底部四大 3D 实物工作台：火炮强化 / 钢盔强化 / 开始闯关 / 奇葩乱斗场
    const labelY1 = this.posAtk.y + Math.round(35 * k) + 10;
    const labelY2 = labelY1 + Math.round(18 * (smallTxt < 1 ? 0.65 : 1));

    const atkCost = upgradeCost(save.atkLv);
    const canAtk = save.coins >= atkCost && save.atkLv < 12;
    const aDep = Math.max(0, Math.min(1.2, this.atkSp.step(0, dt)));
    mount(L, this.atkRig, this.posAtk.x, this.posAtk.y, k * 0.92, 4);
    this.atkCap.position.z = 6.2 - aDep * 4.2;
    this.atkSpin.rotation.y = time * 1.4;
    label(L, 'lob.atk.lv', {
      text: `火炮 Lv.${save.atkLv} (+${Math.round((playerAtkMultiplier(save.atkLv) - 1) * 100)}%)`,
      x: this.posAtk.x,
      y: labelY1,
      pixScale: smallTxt,
      color: TXT_CREAM,
      align: 'center',
    });
    label(L, 'lob.atk.cost', {
      text: save.atkLv >= 12 ? '已满级' : `${atkCost}币强化`,
      x: this.posAtk.x,
      y: labelY2,
      pixScale: smallTxt,
      color: canAtk ? TXT_BRASS : TXT_MUTED,
      align: 'center',
    });

    const hpCost = upgradeCost(save.hpLv);
    const canHp = save.coins >= hpCost && save.hpLv < 12;
    const hDep = Math.max(0, Math.min(1.2, this.hpSp.step(0, dt)));
    mount(L, this.hpRig, this.posHp.x, this.posHp.y, k * 0.92, 4);
    this.hpCap.position.z = 6.2 - hDep * 4.2;
    this.hpSpin.rotation.y = -time * 1.3;
    label(L, 'lob.hp.lv', {
      text: `钢盔 Lv.${save.hpLv} (${playerDuckMaxHp(save.hpLv)}血)`,
      x: this.posHp.x,
      y: labelY1,
      pixScale: smallTxt,
      color: TXT_CREAM,
      align: 'center',
    });
    label(L, 'lob.hp.cost', {
      text: save.hpLv >= 12 ? '已满级' : `${hpCost}币强化`,
      x: this.posHp.x,
      y: labelY2,
      pixScale: smallTxt,
      color: canHp ? TXT_BRASS : TXT_MUTED,
      align: 'center',
    });

    const sDep = Math.max(0, Math.min(1.2, this.startSp.step(0, dt)));
    mount(L, this.startRig, this.posStart.x, this.posStart.y, k * 1.02, 4.5);
    this.startPlunger.position.z = 7.8 - sDep * 5.0 + Math.sin(time * 4.8) * 0.95;
    const playStageNo = locked ? save.unlockedStage : st.id;
    label(L, 'lob.play', {
      text: `出击 · 第 ${playStageNo} 关`,
      x: this.posStart.x,
      y: labelY1 + 2,
      pixScale: stageHeadTxt,
      color: TXT_BRASS,
      align: 'center',
    });

    const slDep = Math.max(0, Math.min(1.2, this.slotEntrySp.step(0, dt)));
    mount(L, this.slotEntryRig, this.posSlotBtn.x, this.posSlotBtn.y, k * 0.92, 4);
    this.slotEntryMiniLever.rotation.x = Math.sin(time * 3.4) * 0.32 + slDep * 0.5;
    label(L, 'lob.slot', {
      text: '奇葩乱斗场',
      x: this.posSlotBtn.x,
      y: labelY1,
      pixScale: smallTxt,
      color: TXT_BLUE,
      align: 'center',
    });
    label(L, 'lob.sub', {
      text: '3D老虎机摇词条',
      x: this.posSlotBtn.x,
      y: labelY2,
      pixScale: smallTxt,
      color: TXT_MUTED,
      align: 'center',
    });
  }

  dispose(): void {
    this.hideAllText();
    for (const g of [
      this.coinRig,
      this.powerRig,
      this.crestRig,
      this.stageBoardRig,
      this.prevBtnRig,
      this.nextBtnRig,
      this.atkRig,
      this.hpRig,
      this.startRig,
      this.slotEntryRig,
      this.galleryBtnRig,
      this.banditRig,
      this.slotBackRig,
      this.slotGoRig,
    ]) {
      disposeUi(g);
    }
  }
}
