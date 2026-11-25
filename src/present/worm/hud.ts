// 轰虫战纪 3D 实物 HUD：顶部发条秒表+3D风向标+双队玻璃血柱、左上黄铜望远镜、左下胶木摇杆+双弹簧踏板、右下起爆活塞压力表+8格立体军火木箱
// 严格遵守：全 3D 立体块体构造、保留两侧与底部真实透视偏转、按钮表面零文字、低 Draw Call 合并网格、双视口文字零重叠零压边。
import * as THREE from 'three';
import {
  CARD_COSTS,
  MAX_CARD_MANA,
  WEAPON_IDS,
  WEAPONS,
  type WeaponId,
} from '../../core/worm/data';
import {
  MOVE_TEXT,
  MUTATOR_TEXT,
  RULE_TEXT,
  SPECIES_TEXT,
  TEAM_NAMES,
  WEAPON_TEXT,
} from '../../core/worm/names';
import type { Sim, Worm } from '../../core/worm/sim';
import { buildWeaponMesh } from './weapons3d';
import { worldToUi, type UiLayer } from '../ui3d/layer';
import { Spring } from '../ui3d/vox';
import { V3 } from '../engine/world';
import {
  AMBER_LAMP,
  BAKELITE,
  BAKELITE_HI,
  BRASS,
  BRASS_BRIGHT,
  BRASS_DARK,
  COPPER_TIP,
  DANGER_LAMP,
  GLASS_RIM,
  GLASS_TUBE,
  IRON_DARK,
  OLIVE_DARK,
  OLIVE_HI,
  OLIVE_STEEL,
  ORANGE_LAMP,
  PINE_MID,
  PINE_WARM,
  SPRING_STEEL,
  TEAM_BLUE,
  TEAM_BLUE_DARK,
  TEAM_RED,
  TEAM_RED_DARK,
  TXT_BLUE,
  TXT_BRASS,
  TXT_CREAM,
  TXT_DANGER,
  TXT_MUTED,
  TXT_RED,
  WALNUT,
  WALNUT_DEEP,
  WOOD_EDGE,
  brassCornerBlocks,
  buildBlocks,
  buildLampBlocks,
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

interface TubeGauge {
  idx: number;
  tx: number;
  shownHp: number;
}

interface CrateSlot {
  id: WeaponId;
  cellGroup: THREE.Group;
  spinHolder: THREE.Group;
  pips: THREE.Mesh[];
  emptyCover: THREE.Mesh | null;
  cx: number;
  cy: number;
}

const MAX_WORMS_UI = 12;
const STATIC_TEXT_KEYS = [
  'hud.timer',
  'hud.round',
  'hud.team0',
  'hud.team1',
  'hud.spy',
  'hud.home',
  'hud.lab.0',
  'hud.lab.1',
  'hud.lab.2',
  'hud.stick',
  'hud.jump',
  'hud.flip',
  'hud.fire',
  'hud.crate',
  'hud.opt',
  'hud.rack.title',
  'hud.rack.desc',
  'hud.cards.info',
  'hud.cards.end',
  'hud.sling.origin',
  'hud.sling.info',
];

/** 将 3D 武器微缩模型归一化居中包进指定尺寸的容器组（对细长枪械/球棒做视觉饱满补偿） */
function fitWeaponForUi(id: WeaponId, targetSpan: number): THREE.Group {
  const wrap = new THREE.Group();
  const raw = buildWeaponMesh(id, { ui: true });
  if (id === 'shotgun' || id === 'bat') {
    raw.rotation.z = 0.34;
  }
  raw.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(raw);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const maxDim = Math.max(0.001, size.x, size.y, size.z);
  const boost = id === 'shotgun' || id === 'bat' ? 1.2 : 1.0;
  const s = (targetSpan * boost) / maxDim;
  raw.scale.multiplyScalar(s);
  raw.position.set(-center.x * s, -center.y * s, -center.z * s);
  raw.traverse(n => {
    const m = n as THREE.Mesh;
    if (m.isMesh) {
      m.castShadow = false;
      m.receiveShadow = false;
    }
  });
  wrap.add(raw);
  return wrap;
}

export class WormHud {
  private _on = true;
  get on(): boolean {
    return this._on;
  }
  set on(v: boolean) {
    this._on = v;
    if (!v && this.topRig) {
      this.setGroupsVisible(false);
      this.hideAllText();
    }
  }
  crateOpen = false;
  overviewOn = false;
  stickHome = { x: 96, y: 620 };
  stickSize = 112;

  private W = 1280;
  private H = 720;
  private k = 1;
  private actions: HudActions;
  private lastSim: Sim | null = null;

  // 各控件屏幕坐标与热区半径
  private posTop = { x: 640, y: 52 };
  private posSpy = { x: 60, y: 52, r: 36 };
  private posHome = { x: 144, y: 52, r: 34 };
  private posLab = { x: 56, y: 186, rowGap: 46 };
  private posJump = { x: 206, y: 640, r: 33 };
  private posFlip = { x: 206, y: 562, r: 33 };
  private posFire = { x: 1186, y: 624, r: 50 };
  private posCrate = { x: 1072, y: 636, r: 40 };
  private posOpt = { x: 1072, y: 552, r: 32 };
  private posRack = { x: 1068, y: 408, w: 348, h: 176 };
  private posCardTray = { x: 940, y: 634, w: 312, h: 78 };

  // 触控按压追踪与弹簧动效
  private jumpPid = -1;
  private flipPid = -1;
  private jumpSp = new Spring(320, 18);
  private flipSp = new Spring(320, 18);
  private fireSp = new Spring(300, 20);
  private crateBtnSp = new Spring(280, 18);
  private optSp = new Spring(300, 18);
  private spySp = new Spring(240, 18);
  private homeSp = new Spring(280, 18);
  private rackSp = new Spring(260, 20);
  private labSps = [new Spring(320, 18), new Spring(320, 18), new Spring(320, 18)];
  private endBellSp = new Spring(300, 18);

  // ① 顶部中央：秒表 + 旋转风向标 + 双队各 4 根玻璃血柱（单 InstancedMesh 合批）
  private topRig: THREE.Group;
  private clockHand: THREE.Group;
  private alarmLamp: THREE.Mesh;
  private activeCapLamp: THREE.Mesh;
  private windRotor: THREE.Group;
  private windVane: THREE.Group;
  private windRotorAngle = 0;
  private windBarsMesh!: THREE.InstancedMesh;
  private tubesMesh!: THREE.InstancedMesh;
  private tubes: [TubeGauge[], TubeGauge[]] = [[], []];
  private _uiM4 = new THREE.Matrix4();
  private _uiPos = new THREE.Vector3();
  private _uiQuat = new THREE.Quaternion();
  private _uiScl = new THREE.Vector3();

  // ② 左上角：3D 黄铜单筒望远镜钮 + 3D 营地木屋返航钮
  private spyRig: THREE.Group;
  private spyExtend: THREE.Group;
  private spyHalo!: THREE.Mesh;
  private homeRig: THREE.Group;
  private homeCap: THREE.Group;

  // ③ 左下角：军工胶木摇杆 + 前跳/后空翻双弹簧踏板钮
  private stickRig: THREE.Group;
  private stickPivot: THREE.Group;
  private jumpRig: THREE.Group;
  private jumpCap: THREE.Group;
  private jumpCoils: THREE.Group;
  private flipRig: THREE.Group;
  private flipCap: THREE.Group;
  private flipCoils: THREE.Group;

  // ④ 右下角：起爆器活塞压力表开火钮 + 3D 军火小木箱钮 + 副调节钮 + 8格军火木架
  private fireRig: THREE.Group;
  private firePlunger: THREE.Group;
  private gaugeSegsMesh!: THREE.InstancedMesh;
  private gaugeCoords: Array<{ x: number; y: number }> = [];

  private crateRig: THREE.Group;
  private crateLid: THREE.Group;
  private cratePreviewWrap = new THREE.Group();
  private crateWeaponMap = new Map<WeaponId, THREE.Group>();

  private optRig: THREE.Group;
  private fuseGroup: THREE.Group;
  private fusePips: THREE.Mesh[] = [];
  private strikeGroup: THREE.Group;
  private strikeRotor: THREE.Group;

  private rackRig: THREE.Group;
  private rackSlots: CrateSlot[] = [];
  private rackSelector!: THREE.Mesh;

  // ⑤ 左上角实验室 3D 黄铜三联拨钮盘（物种 / 走位 / 玩法）
  private labRig: THREE.Group;
  private labCaps: THREE.Group[] = [];

  // ⑥ 抽牌连招模式（cards）右下 3D 四联木牌托架 + 3 颗火药晶石 + 收手铜钮
  private cardTrayRig: THREE.Group;
  private cardPlaques: Array<{
    group: THREE.Group;
    holder: THREE.Group;
    shownWeapon: WeaponId | null;
    weaponMesh: THREE.Group | null;
    costPip2: THREE.Mesh;
  }> = [];
  private cardSelector!: THREE.Mesh;
  private manaGems: THREE.Mesh[] = [];
  private endBellCap: THREE.Group;

  constructor(private L: UiLayer, actions: HudActions = {}) {
    this.actions = actions;

    // ---- ① 构建顶部中央总成（保留真实微倾透视） ----
    this.topRig = uiGroup(L);
    this.clockHand = new THREE.Group();
    this.alarmLamp = lampPart(DANGER_LAMP, 1.9, 8, 4.5, 4.5);
    this.activeCapLamp = lampPart(AMBER_LAMP, 1.75, 7.2, 3.8, 5.0);
    this.windRotor = new THREE.Group();
    this.windVane = new THREE.Group();
    this.buildTopInstrument();

    // ---- ② 构建左上角 3D 黄铜单筒望远镜钮 + 3D 营地返航钮 + 实验室三联切换拨盘 ----
    this.spyRig = uiGroup(L);
    this.spyExtend = new THREE.Group();
    this.buildSpyglassButton();

    this.homeRig = uiGroup(L);
    this.homeCap = new THREE.Group();
    this.buildHomeButton();

    this.labRig = uiGroup(L);
    this.buildLabConsole();

    // ---- ③ 构建左下角胶木摇杆与双弹簧踏板钮 ----
    this.stickRig = uiGroup(L);
    this.stickPivot = new THREE.Group();
    this.buildJoystick();

    this.jumpRig = uiGroup(L);
    this.jumpCap = new THREE.Group();
    this.jumpCoils = new THREE.Group();
    this.buildPedalButton(this.jumpRig, this.jumpCap, this.jumpCoils, 'jump');

    this.flipRig = uiGroup(L);
    this.flipCap = new THREE.Group();
    this.flipCoils = new THREE.Group();
    this.buildPedalButton(this.flipRig, this.flipCap, this.flipCoils, 'backflip');

    // ---- ④ 构建右下角主开火活塞钮、军火箱钮、副调节钮、8格军火木架与抽牌四联木架 ----
    this.fireRig = uiGroup(L);
    this.firePlunger = new THREE.Group();
    this.buildFirePlunger();

    this.crateRig = uiGroup(L);
    this.crateLid = new THREE.Group();
    this.buildCrateButton();

    this.optRig = uiGroup(L);
    this.fuseGroup = new THREE.Group();
    this.strikeGroup = new THREE.Group();
    this.strikeRotor = new THREE.Group();
    this.buildOptionButton();

    // 展开的 8 格军火木架采用受控透视倾角，既露出厚实木箱侧面与木槽内壁，又保证 2x4 格子触控落点精准
    this.rackRig = uiGroup(L, { noTilt: true });
    this.buildArmoryRack();

    this.cardTrayRig = uiGroup(L);
    this.endBellCap = new THREE.Group();
    this.buildCardTray();

    this.layout(this.W, this.H);
  }

  // ================================================================ 3D 实物建模

  private buildTopInstrument(): void {
    const boxes: BoxSpec[] = [];

    // 8 根双队血柱合为 1 个单 InstancedMesh（省 7 次 Draw Call）
    const tubeGeo = new THREE.BoxGeometry(11.5, 1, 3.6);
    const tubeMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    this.tubesMesh = new THREE.InstancedMesh(tubeGeo, tubeMat, 8);
    this.tubesMesh.frustumCulled = false;
    this.topRig.add(this.tubesMesh);

    // 精雕两侧对称胡桃木镶黄铜玻璃血柱架
    for (const side of [-1, 1] as const) {
      const cx = side * 120;
      const w = 126;
      const h = 52;
      const teamIdx = side < 0 ? 0 : 1;
      boxes.push([cx, 6, w, h, -7, 14, WALNUT]);
      boxes.push([cx + side * (w / 2 + 1), 6, 2.4, h - 8, -6, 10, PINE_MID]);
      boxes.push([cx, 6, w - 8, h - 8, -0.5, 2.5, WALNUT_DEEP]);
      boxes.push([cx, 29, w + 2, 5.5, 2.5, 5, BRASS]);
      boxes.push([cx, -17, w + 2, 5.5, 2.5, 5, BRASS_DARK]);
      boxes.push([cx, 31.2, w - 8, 1.5, 4.5, 2, BRASS_BRIGHT]);
      boxes.push([cx + side * (w / 2 - 5), 27, 12, 5, 4, 4, BRASS_BRIGHT]);
      boxes.push([cx + side * (w / 2 - 2), 21, 5, 14, 4, 4, BRASS]);
      boxes.push([cx + side * (w / 2 - 5), -15, 12, 5, 4, 4, BRASS]);
      boxes.push([cx + side * (w / 2 - 2), -9, 5, 14, 4, 4, BRASS_DARK]);

      const mainCol = new THREE.Color(teamIdx === 0 ? TEAM_RED : TEAM_BLUE).multiplyScalar(1.48);

      for (let i = 0; i < 4; i++) {
        const tx = cx - 42 + i * 28;
        const idx = teamIdx * 4 + i;
        boxes.push([tx, 6, 15, 36, 1.5, 4, GLASS_TUBE]);
        boxes.push([tx - 7.2, 6, 1.6, 35, 3.6, 2, GLASS_RIM]);
        boxes.push([tx + 7.2, 6, 1.6, 35, 3.6, 2, IRON_DARK]);
        boxes.push([tx, 25.5, 19, 4.5, 3.5, 6, BRASS]);
        boxes.push([tx, 27.5, 13, 2.2, 4.2, 5, BRASS_BRIGHT]);
        boxes.push([tx, 30.0, 6.2, 2.8, 4.4, 4.2, teamIdx === 0 ? TEAM_RED_DARK : TEAM_BLUE_DARK]);
        boxes.push([tx, -13.5, 19, 4.5, 3.5, 6, BRASS_DARK]);

        this.tubesMesh.setColorAt(idx, mainCol);
        this.tubes[teamIdx].push({ idx, tx, shownHp: 1 });
      }
    }
    if (this.tubesMesh.instanceColor) this.tubesMesh.instanceColor.needsUpdate = true;

    // 中央连接桥板与发条秒表发条冠
    boxes.push([0, 6, 118, 44, -8, 12, OLIVE_DARK]);
    boxes.push([0, 6, 112, 36, -2, 4, WALNUT]);
    // 秒表顶部发条立柱与旋钮柄
    boxes.push([0, 39, 9, 8, 2, 7, BRASS_DARK]);
    boxes.push([0, 44.5, 18, 5, 2.5, 8, BRASS]);
    boxes.push([0, 46.5, 14, 2, 4, 5, BRASS_BRIGHT]);
    // 左右斜向秒表护耳按钮（纯实物装饰）
    boxes.push([-25, 31, 8, 7, 2, 6, BRASS]);
    boxes.push([25, 31, 8, 7, 2, 6, BRASS]);

    // 秒表盘 12 枚黄铜立体刻度钉（环绕中心 (0, 6)）
    for (let i = 0; i < 12; i++) {
      const ang = (i * Math.PI) / 6;
      const r = 23.5;
      const kx = Math.sin(ang) * r;
      const ky = 6 + Math.cos(ang) * r;
      const major = i % 3 === 0;
      boxes.push([
        kx,
        ky,
        major ? 3.4 : 2.2,
        major ? 3.4 : 2.2,
        7.4,
        2.2,
        major ? BRASS_BRIGHT : BRASS,
      ]);
    }

    // 秒表正下方（y = -32）：风向标与左右各 5 格阶梯风力灯匣
    boxes.push([0, -32, 186, 20, -5, 12, WALNUT]);
    boxes.push([0, -32, 180, 15, 0.5, 4, IRON_DARK]);
    boxes.push([0, -22.5, 188, 3, 2.5, 5, BRASS]);
    boxes.push([0, -41.5, 188, 3, 2.5, 5, BRASS_DARK]);
    boxes.push([-93, -32, 4, 22, 2.5, 6, BRASS]);
    boxes.push([93, -32, 4, 22, 2.5, 6, BRASS]);
    // 中央风车轴承圆座托架
    boxes.push([0, -32, 26, 22, 2.5, 6, OLIVE_STEEL]);
    boxes.push([0, -32, 20, 18, 4.5, 4, BRASS_DARK]);

    // 左右各 5 格风力暗铜灯槽框（并入静态网格）+ 点亮态单 InstancedMesh（省 4 次 Draw Call）
    const barGeo = new THREE.BoxGeometry(7.8, 1, 3.8);
    const barMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    this.windBarsMesh = new THREE.InstancedMesh(barGeo, barMat, 5);
    this.windBarsMesh.count = 0;
    this.windBarsMesh.visible = false;
    this.windBarsMesh.frustumCulled = false;
    for (let i = 0; i < 5; i++) {
      const hSlot = 6 + i * 2;
      const dx = 22 + i * 13.5;
      boxes.push([-dx, -32, 9.5, hSlot + 2.4, 2.2, 3, WALNUT_DEEP]);
      boxes.push([dx, -32, 9.5, hSlot + 2.4, 2.2, 3, WALNUT_DEEP]);
      boxes.push([-dx, -32, 7.6, hSlot, 3.6, 2.8, BRASS_DARK]);
      boxes.push([dx, -32, 7.6, hSlot, 3.6, 2.8, BRASS_DARK]);
      const lampCol = new THREE.Color(i >= 3 ? ORANGE_LAMP : AMBER_LAMP).multiplyScalar(1.6);
      this.windBarsMesh.setColorAt(i, lampCol);
    }
    if (this.windBarsMesh.instanceColor) this.windBarsMesh.instanceColor.needsUpdate = true;
    this.topRig.add(this.windBarsMesh);

    // 八角黄铜发条秒表盘壳体（外阶梯标准黄铜 -> 亮黄铜圈 -> 黑胶木表盘底）
    const octs = [
      { x: 0, y: 6, z: -1, rFront: 34, rBack: 36, depth: 10, color: BRASS_DARK },
      { x: 0, y: 6, z: 4.5, rFront: 31, rBack: 33, depth: 4, color: BRASS },
      { x: 0, y: 6, z: 6.2, rFront: 27.5, rBack: 28.5, depth: 2, color: BAKELITE },
    ];

    this.topRig.add(buildBlocks(boxes, octs));

    // 当前行动虫血柱顶部的唯一共享高亮灯珠
    this.activeCapLamp.position.set(-162, 30.2, 5.2);
    this.topRig.add(this.activeCapLamp);

    // 秒表警报红灯（嵌在 12 点上方表冠颈部）
    this.alarmLamp.position.set(0, 35, 6.2);
    this.alarmLamp.visible = false;
    this.topRig.add(this.alarmLamp);

    // 秒表立体机械指针
    const handMesh = buildBlocks([
      [0, 0, 5.5, 5.5, 0, 3.2, BRASS_BRIGHT],
      [0, 9.5, 2.6, 17, 0.5, 2.4, BRASS_BRIGHT],
      [0, -4.5, 3.4, 6, 0.2, 2.0, COPPER_TIP],
    ]);
    this.clockHand.position.set(0, 6, 8.2);
    this.clockHand.add(handMesh);
    this.topRig.add(this.clockHand);

    // 3D 旋转四叶黄铜风车扇叶
    const rotorMesh = buildBlocks([
      [0, 0, 5.5, 5.5, 1.2, 4, BRASS_BRIGHT],
      [0, 7.5, 4.2, 10, 0.4, 2.2, BRASS],
      [0, -7.5, 4.2, 10, 0.4, 2.2, BRASS],
      [7.5, 0, 10, 4.2, 0.4, 2.2, BRASS_BRIGHT],
      [-7.5, 0, 10, 4.2, 0.4, 2.2, BRASS_BRIGHT],
    ]);
    this.windRotor.position.set(0, -32, 7.2);
    this.windRotor.add(rotorMesh);
    this.topRig.add(this.windRotor);

    // 3D 风信鸡正交立体指向箭头（风向向左时绕 Y 轴 180° 翻转）
    const vaneMesh = buildBlocks([
      [-5, 0, 14, 3.0, 0, 3.0, BRASS],
      [-11, 0, 4, 7.0, 0, 2.6, COPPER_TIP],
      [4, 0, 4, 8.6, 0.3, 3.4, BRASS_BRIGHT],
      [7.5, 0, 3.5, 5.6, 0.3, 3.4, BRASS_BRIGHT],
      [10.5, 0, 3.0, 2.8, 0.3, 3.4, BRASS_BRIGHT],
    ]);
    this.windVane.position.set(0, -21, 7.8);
    this.windVane.add(vaneMesh);
    this.topRig.add(this.windVane);
  }

  private buildSpyglassButton(): void {
    const base = crateBoxBlocks(56, 56, 15, { slats: 3, frameW: 5, cornerArm: 12 });
    base.push([0, 0, 38, 38, 2.2, 3.2, OLIVE_DARK]);
    base.push([-8, -4, 4, 14, 6.5, 7, BRASS_DARK]);
    base.push([6, -4, 4, 14, 6.5, 7, BRASS_DARK]);
    base.push([-1, -10, 18, 4, 5.0, 6, BRASS]);
    this.spyRig.add(buildBlocks(base));

    const tubePivot = new THREE.Group();
    tubePivot.position.set(-2, -1, 10.5);
    tubePivot.rotation.set(-0.22, 0.25, 0.52);

    const rearSec = buildBlocks([
      [-12, 0, 10, 9, 0, 9, BAKELITE],
      [-5, 0, 12, 11, 0, 11, BRASS_DARK],
      [0, 0, 3, 12.5, 0, 12.5, BRASS],
    ]);
    tubePivot.add(rearSec);

    const extMesh = buildBlocks([
      [6, 0, 13, 13.5, 0, 13.5, BRASS],
      [15, 0, 11, 16.5, 0, 16.5, BRASS_BRIGHT],
      [20.5, 0, 2.5, 18, 0, 18, BRASS_DARK],
      [21.2, 0, 2.0, 13.5, 0, 13.5, TEAM_BLUE],
      [19.5, 3.2, 2.6, 3.6, 3.2, 3.6, 0xd8f4ff],
    ]);
    this.spyExtend.add(extMesh);
    tubePivot.add(this.spyExtend);
    this.spyRig.add(tubePivot);

    // 激活全岛总览时亮起的外围四角亮黄铜取景卡尺框（合并为单发光 Mesh，仅占 1 Draw Call）
    const haloSpecs: BoxSpec[] = [];
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        haloSpecs.push([sx * 24, sy * 28.5, 11, 3, 6, 3, AMBER_LAMP]);
        haloSpecs.push([sx * 28.5, sy * 24, 3, 11, 6, 3, AMBER_LAMP]);
      }
    }
    this.spyHalo = buildLampBlocks(haloSpecs, 1.55);
    this.spyHalo.visible = false;
    this.spyRig.add(this.spyHalo);
  }

  private buildJoystick(): void {
    const base: BoxSpec[] = [
      ...crateBoxBlocks(82, 82, 16, { slats: 0, frameW: 6, innerCol: OLIVE_DARK, cornerArm: 15 }),
      [0, 0, 64, 64, 1.6, 3.5, OLIVE_STEEL],
      [0, 0, 52, 52, 3.0, 3.0, IRON_DARK],
      [0, 22, 8, 4, 4.8, 2.5, BRASS],
      [0, -22, 8, 4, 4.8, 2.5, BRASS],
      [-22, 0, 4, 8, 4.8, 2.5, BRASS],
      [22, 0, 4, 8, 4.8, 2.5, BRASS],
    ];
    const octs = [
      { x: 0, y: 0, z: 5.0, rFront: 19, rBack: 22, depth: 4.5, color: BAKELITE },
      { x: 0, y: 0, z: 8.2, rFront: 14, rBack: 17, depth: 4.0, color: BAKELITE_HI },
    ];
    this.stickRig.add(buildBlocks(base, octs));

    const knobBoxes: BoxSpec[] = [
      [0, 0, 7.5, 7.5, 10, 16, BRASS],
      [0, 0, 10, 10, 16.5, 4, BRASS_BRIGHT],
      [0, 0, 8, 8, 29.5, 2.5, BRASS_BRIGHT],
    ];
    const knobOcts = [
      { x: 0, y: 0, z: 21, rFront: 17.5, rBack: 13.5, depth: 6, color: BAKELITE },
      { x: 0, y: 0, z: 25.5, rFront: 15.5, rBack: 17.5, depth: 5.5, color: BAKELITE_HI },
    ];
    this.stickPivot.position.set(0, 0, 6);
    this.stickPivot.add(buildBlocks(knobBoxes, knobOcts));
    this.stickRig.add(this.stickPivot);
  }

  private buildPedalButton(
    rig: THREE.Group,
    cap: THREE.Group,
    coils: THREE.Group,
    kind: 'jump' | 'backflip',
  ): void {
    const base: BoxSpec[] = [
      [0, 0, 54, 54, -7, 12, WALNUT],
      [0, 0, 50, 50, -0.5, 4, OLIVE_DARK],
      ...brassCornerBlocks(54, 54, 0.5, 8, 11, 3),
    ];
    rig.add(buildBlocks(base));

    const springBoxes: BoxSpec[] = [];
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        const px = sx * 16;
        const py = sy * 16;
        springBoxes.push([px, py, 7, 7, 2.5, 2.2, SPRING_STEEL]);
        springBoxes.push([px, py, 5, 5, 4.8, 2.2, IRON_DARK]);
        springBoxes.push([px, py, 7, 7, 7.0, 2.2, SPRING_STEEL]);
      }
    }
    coils.add(buildBlocks(springBoxes));
    rig.add(coils);

    const capBoxes: BoxSpec[] = [
      [0, 0, 46, 46, 0, 5.5, PINE_WARM],
      [0, 0, 40, 40, 2.2, 3.0, WALNUT_DEEP],
      [0, 21.5, 46, 3.2, 1.5, 4.5, BRASS],
      [0, -21.5, 46, 3.2, 1.5, 4.5, BRASS_DARK],
      [-21.5, 0, 3.2, 40, 1.5, 4.5, BRASS_DARK],
      [21.5, 0, 3.2, 40, 1.5, 4.5, BRASS],
    ];

    if (kind === 'jump') {
      capBoxes.push(
        [-5, 6, 9, 12, 5.2, 4.2, BRASS],
        [-5, 12.5, 10.5, 3, 5.6, 4.4, BRASS_BRIGHT],
        [1, -1, 18, 8, 5.2, 4.2, BRASS_BRIGHT],
        [9.5, 1, 5, 6, 5.4, 4.2, BRASS_BRIGHT],
        [1, -6, 20, 3.2, 5.0, 4.4, COPPER_TIP],
        [-12, -8, 8, 3, 4.8, 3.2, AMBER_LAMP],
        [-7, -12.5, 12, 3, 4.8, 3.2, AMBER_LAMP],
      );
    } else {
      capBoxes.push(
        [-2, -12, 18, 4, 5.0, 4.0, BRASS_DARK],
        [9, -3, 4.2, 18, 5.2, 4.2, BRASS],
        [1, 8, 19, 4.2, 5.4, 4.4, BRASS_BRIGHT],
        [-9, 3, 4.2, 12, 5.4, 4.4, BRASS_BRIGHT],
        [-9, 12, 11, 3.6, 5.8, 4.6, AMBER_LAMP],
        [-9, 15.5, 6.5, 3.4, 5.8, 4.6, AMBER_LAMP],
        [-1, -2, 6, 6, 5.0, 3.6, COPPER_TIP],
      );
    }

    cap.position.set(0, 0, 9.5);
    cap.add(buildBlocks(capBoxes));
    rig.add(cap);
  }

  private buildFirePlunger(): void {
    const boxes: BoxSpec[] = [...brassCornerBlocks(84, 84, -1, 12, 15, 4)];

    const segGeo = new THREE.BoxGeometry(6.6, 6.6, 4.2);
    const segMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    this.gaugeSegsMesh = new THREE.InstancedMesh(segGeo, segMat, 8);
    this.gaugeSegsMesh.count = 0;
    this.gaugeSegsMesh.visible = false;
    this.gaugeSegsMesh.frustumCulled = false;

    for (let i = 0; i < 8; i++) {
      const deg = 212 - (i * 244) / 7;
      const rad = (deg * Math.PI) / 180;
      const r = 38.5;
      const gx = Math.cos(rad) * r;
      const gy = Math.sin(rad) * r;
      boxes.push([gx, gy, 10.5, 10.5, 2.5, 5.5, BRASS_DARK]);
      boxes.push([gx, gy, 7.8, 7.8, 4.2, 3.5, WALNUT_DEEP]);

      const segCol = i < 3 ? AMBER_LAMP : i < 6 ? ORANGE_LAMP : DANGER_LAMP;
      this.gaugeSegsMesh.setColorAt(i, new THREE.Color(segCol).multiplyScalar(1.75));
      this.gaugeCoords.push({ x: gx, y: gy });
    }
    if (this.gaugeSegsMesh.instanceColor) this.gaugeSegsMesh.instanceColor.needsUpdate = true;
    this.fireRig.add(this.gaugeSegsMesh);

    const baseOcts = [
      { x: 0, y: 0, z: -8, rFront: 43, rBack: 45, depth: 15, color: WALNUT },
      { x: 0, y: 0, z: 0.5, rFront: 34, rBack: 37, depth: 5, color: OLIVE_DARK },
      { x: 0, y: 0, z: 4.0, rFront: 28, rBack: 30, depth: 4, color: BRASS_DARK },
    ];
    this.fireRig.add(buildBlocks(boxes, baseOcts));

    const pBoxes: BoxSpec[] = [
      [0, 0, 16, 16, -4, 10, BRASS],
      [-13, 0, 7, 3.2, 7.5, 3.2, BRASS_BRIGHT],
      [13, 0, 7, 3.2, 7.5, 3.2, BRASS_BRIGHT],
      [0, 13, 3.2, 7, 7.5, 3.2, BRASS_BRIGHT],
      [0, -13, 3.2, 7, 7.5, 3.2, BRASS_BRIGHT],
      [0, -5.5, 9, 3.5, 7.8, 3.8, BRASS_DARK],
      [0, 0, 7.6, 8.5, 8.0, 4.2, BRASS_BRIGHT],
      [0, 6.2, 5.2, 4.5, 8.0, 4.0, AMBER_LAMP],
    ];
    const pOcts = [
      { x: 0, y: 0, z: 2.5, rFront: 25, rBack: 26.5, depth: 6, color: TEAM_RED_DARK },
      { x: 0, y: 0, z: 5.5, rFront: 23, rBack: 24.5, depth: 3.5, color: TEAM_RED },
    ];
    this.firePlunger.position.set(0, 0, 7.5);
    this.firePlunger.add(buildBlocks(pBoxes, pOcts));
    this.fireRig.add(this.firePlunger);
  }

  private buildCrateButton(): void {
    const body: BoxSpec[] = [
      ...crateBoxBlocks(64, 48, 18, { slats: 3, frameW: 5, cornerArm: 12 }),
      [0, 16, 50, 10, -2, 12, WALNUT_DEEP],
      [0, 4, 12, 13, 4.2, 3.6, BRASS],
      [0, 1, 6, 7, 5.8, 2.8, BRASS_BRIGHT],
      [-18, 23, 8, 5, -3, 6, BRASS_DARK],
      [18, 23, 8, 5, -3, 6, BRASS_DARK],
    ];
    this.crateRig.add(buildBlocks(body));

    const lidBoxes: BoxSpec[] = [
      [0, 2, 66, 11, 4, 19, PINE_WARM],
      [0, 5.5, 62, 4, 4, 16, WOOD_EDGE],
      [-18, 3, 6.5, 12.5, 4.2, 20.5, BRASS],
      [18, 3, 6.5, 12.5, 4.2, 20.5, BRASS],
      [-18, 6, 3, 3, 14.5, 2, BRASS_BRIGHT],
      [18, 6, 3, 3, 14.5, 2, BRASS_BRIGHT],
    ];
    this.crateLid.position.set(0, 21, -4);
    this.crateLid.add(buildBlocks(lidBoxes));
    this.crateRig.add(this.crateLid);

    this.cratePreviewWrap.position.set(0, 4, 15);
    for (const id of WEAPON_IDS) {
      const m = fitWeaponForUi(id, 42);
      m.visible = false;
      this.crateWeaponMap.set(id, m);
      this.cratePreviewWrap.add(m);
    }
    this.crateRig.add(this.cratePreviewWrap);
  }

  private buildOptionButton(): void {
    const baseBoxes = brassCornerBlocks(50, 50, 0.5, 8, 10, 2.8);
    const baseOcts = [
      { x: 0, y: 0, z: -6, rFront: 25, rBack: 27, depth: 12, color: WALNUT },
      { x: 0, y: 0, z: 1.5, rFront: 21, rBack: 23, depth: 4, color: OLIVE_STEEL },
    ];
    this.optRig.add(buildBlocks(baseBoxes, baseOcts));

    const dialOcts = [{ x: 0, y: 0, z: 5.0, rFront: 17.5, rBack: 19, depth: 3.5, color: BRASS_DARK }];
    const dialBoxes: BoxSpec[] = [[0, 0, 6, 6, 7.8, 3, BRASS_BRIGHT]];
    for (let i = 0; i < 5; i++) {
      const ang = (i * Math.PI * 2) / 5;
      dialBoxes.push([Math.sin(ang) * 11.2, Math.cos(ang) * 11.2, 5.2, 5.2, 6.8, 2.5, WALNUT_DEEP]);
    }
    this.fuseGroup.add(buildBlocks(dialBoxes, dialOcts));
    for (let i = 0; i < 5; i++) {
      const ang = (i * Math.PI * 2) / 5;
      const pip = lampPart(AMBER_LAMP, 1.65, 5.2, 5.2, 4.5);
      pip.position.set(Math.sin(ang) * 11.2, Math.cos(ang) * 11.2, 8.8);
      this.fusePips.push(pip);
      this.fuseGroup.add(pip);
    }
    this.optRig.add(this.fuseGroup);

    const radarRing = buildBlocks(
      [[-14, 0, 28, 2, 4.6, 1.5, OLIVE_HI], [0, 0, 2, 28, 4.6, 1.5, OLIVE_HI]],
      [{ x: 0, y: 0, z: 4.0, rFront: 17.5, rBack: 18.5, depth: 2.5, color: OLIVE_DARK }],
    );
    this.strikeGroup.add(radarRing);
    const wingMesh = buildBlocks([
      [-3, 0, 18, 5.5, 0, 4.2, BRASS],
      [-10, 0, 4, 11, 0, 3.6, COPPER_TIP],
      [-2, 7.5, 7, 9, 0.3, 3.6, BRASS_BRIGHT],
      [-2, -7.5, 7, 9, 0.3, 3.6, BRASS_BRIGHT],
      [7, 0, 5, 11, 0.5, 4.4, AMBER_LAMP],
      [11, 0, 4, 6.5, 0.5, 4.4, AMBER_LAMP],
    ]);
    this.strikeRotor.position.set(0, 0, 8.5);
    this.strikeRotor.add(wingMesh);
    this.strikeGroup.add(this.strikeRotor);
    this.optRig.add(this.strikeGroup);
  }

  private buildArmoryRack(): void {
    const W = 348;
    const H = 176;
    const boxes: BoxSpec[] = [
      [0, 0, W - 2, H - 2, -10, 20, WALNUT],
      [-W / 2 - 1.2, 0, 3, H - 14, -9, 14, PINE_MID],
      [W / 2 + 1.2, 0, 3, H - 14, -9, 14, PINE_WARM],
      [0, -H / 2 - 1.2, W - 14, 3, -9, 14, PINE_MID],
      [0, H / 2 + 1.2, W - 14, 3, -9, 14, PINE_WARM],
      [0, 0, W - 14, H - 14, -1.5, 3, WALNUT_DEEP],
      [0, H / 2 - 4.5, W, 9, 3.5, 9, PINE_WARM],
      [0, -H / 2 + 4.5, W, 9, 3.5, 9, PINE_MID],
      [-W / 2 + 4.5, 0, 9, H - 18, 3.5, 9, PINE_MID],
      [W / 2 - 4.5, 0, 9, H - 18, 3.5, 9, PINE_WARM],
      [0, H / 2 - 8.5, W - 18, 1.8, 7.6, 2, WOOD_EDGE],
      [0, 0, W - 18, 6.5, 2.8, 7.5, PINE_WARM],
      [-83.5, 0, 6.0, H - 18, 2.8, 7.5, PINE_MID],
      [0, 0, 6.0, H - 18, 2.8, 7.5, PINE_MID],
      [83.5, 0, 6.0, H - 18, 2.8, 7.5, PINE_MID],
      [-83.5, 0, 4.5, 4.5, 6.8, 2.5, BRASS],
      [0, 0, 4.5, 4.5, 6.8, 2.5, BRASS],
      [83.5, 0, 4.5, 4.5, 6.8, 2.5, BRASS],
      [-96, H / 2 + 3.5, 18, 7, 4.5, 6, BRASS],
      [96, H / 2 + 3.5, 18, 7, 4.5, 6, BRASS],
      [-96, H / 2 + 4.5, 10, 3.5, 7.5, 3, BRASS_BRIGHT],
      [96, H / 2 + 4.5, 10, 3.5, 7.5, 3, BRASS_BRIGHT],
      ...brassCornerBlocks(W, H, 6.2, 13, 18, 4.2),
    ];

    // 将无限弹药武器的长黄铜条、以及有限弹药武器的暗底孔直接合并进主木箱网格（0 额外 Draw Call）
    for (let idx = 0; idx < 8; idx++) {
      const id = WEAPON_IDS[idx];
      const col = idx % 4;
      const row = Math.floor(idx / 4);
      const cx = (col - 1.5) * 83.5;
      const cy = row === 0 ? 41.5 : -41.5;
      boxes.push([cx, cy, 73, 72, -0.2, 2.2, 0x331d10]);
      boxes.push([cx, cy - 27, 64, 9, 2.2, 4.2, WALNUT]);
      if (WEAPONS[id].ammo < 0) {
        boxes.push([cx, cy - 27, 46, 4.8, 5.8, 4.2, BRASS]);
        boxes.push([cx, cy - 26.2, 40, 2.0, 7.8, 2.5, BRASS_BRIGHT]);
        boxes.push([cx - 20, cy - 27, 3.2, 6.2, 6.8, 4.6, BRASS_BRIGHT]);
        boxes.push([cx + 20, cy - 27, 3.2, 6.2, 6.8, 4.6, BRASS_BRIGHT]);
      } else {
        for (let p = 0; p < Math.min(5, WEAPONS[id].ammo); p++) {
          boxes.push([cx + (p - 2) * 10.5, cy - 27, 6.0, 4.4, 4.8, 2.4, WALNUT_DEEP]);
        }
      }
    }

    this.rackRig.add(buildBlocks(boxes));

    // 构建 8 个武器格（仅对有限弹药武器按需创建黄铜弹壳豆与空仓横闩）
    for (let idx = 0; idx < 8; idx++) {
      const id = WEAPON_IDS[idx];
      const col = idx % 4;
      const row = Math.floor(idx / 4);
      const cx = (col - 1.5) * 83.5;
      const cy = row === 0 ? 41.5 : -41.5;

      const cellGroup = new THREE.Group();
      cellGroup.position.set(cx, cy, 5);

      const spinHolder = new THREE.Group();
      spinHolder.position.set(0, 5, 4);
      const model = fitWeaponForUi(id, 50);
      spinHolder.add(model);
      cellGroup.add(spinHolder);

      const pips: THREE.Mesh[] = [];
      if (WEAPONS[id].ammo >= 0) {
        for (let p = 0; p < 5; p++) {
          const pip = solidPart(BRASS_BRIGHT, 6.2, 7.8, 4.6);
          pip.material = matSolid(BRASS_BRIGHT, AMBER_LAMP, 0.2);
          pip.position.set((p - 2) * 10.5, -27, 1.8);
          pip.visible = false;
          pips.push(pip);
          cellGroup.add(pip);
        }
      }
      const emptyCover = buildBlocks([
        [0, 4, 62, 6.5, 8.5, 3.5, IRON_DARK],
        [-24, 4, 5, 9, 9.2, 4.0, BRASS_DARK],
        [24, 4, 5, 9, 9.2, 4.0, BRASS_DARK],
      ]);
      emptyCover.visible = false;
      cellGroup.add(emptyCover);

      this.rackRig.add(cellGroup);
      this.rackSlots.push({ id, cellGroup, spinHolder, pips, emptyCover, cx, cy });
    }

    // 选中武器格的立体亮黄铜四角瞄准框（合并为单发光 Mesh，仅占 1 Draw Call）
    const selSpecs: BoxSpec[] = [];
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        selSpecs.push([sx * 30, sy * 36, 17, 3.8, 0, 4.2, AMBER_LAMP]);
        selSpecs.push([sx * 36.8, sy * 29.2, 3.8, 17, 0, 4.2, AMBER_LAMP]);
      }
    }
    this.rackSelector = buildLampBlocks(selSpecs, 1.55);
    this.rackRig.add(this.rackSelector);
    this.rackRig.visible = false;
  }

  /** 左上角 3D 营地木屋返航钮（木屋斜顶浮雕 + 亮黄铜门扣，表面零文字） */
  private buildHomeButton(): void {
    this.homeRig.add(
      buildBlocks([
        ...crateBoxBlocks(52, 48, 12, { slats: 2, frameW: 4.2, cornerArm: 10 }),
        [0, 0, 38, 34, 2.0, 3, WALNUT_DEEP],
      ])
    );
    this.homeCap.position.set(0, 0, 5.8);
    this.homeCap.add(
      buildBlocks([
        [0, -4, 22, 16, 0, 5, PINE_WARM],
        [0, -7, 7, 10, 3.2, 3, BRASS_BRIGHT],
        [0, 6, 30, 5.5, 1.5, 5.5, TEAM_RED],
        [0, 11, 20, 5, 1.5, 5.5, TEAM_RED],
        [0, 15, 10, 4, 1.8, 5.5, BRASS_BRIGHT],
      ])
    );
    this.homeRig.add(this.homeCap);
  }

  /** 左上角实验室 3D 胡桃木镶黄铜三联拨钮盘（物种 / 走位 / 玩法，按钮表面零文字） */
  private buildLabConsole(): void {
    const boxes: BoxSpec[] = [
      [0, 0, 48, 138, -7, 11, WALNUT],
      [0, 0, 42, 132, -1, 3, WALNUT_DEEP],
      ...brassCornerBlocks(48, 138, 1, 8, 11, 3),
    ];

    const ys = [46, 0, -46];
    for (let i = 0; i < 3; i++) {
      const cy = ys[i];
      boxes.push([0, cy, 38, 34, 1, 3.5, OLIVE_DARK]);
      boxes.push([0, cy + 17, 40, 2.5, 2, 4, BRASS]);
      boxes.push([0, cy - 17, 40, 2.5, 2, 4, BRASS_DARK]);

      const cap = new THREE.Group();
      cap.position.set(0, cy, 6.5);
      const capSpecs: BoxSpec[] = [
        [0, 0, 32, 28, 0, 4.5, PINE_WARM],
        [0, 0, 26, 22, 2, 3, BAKELITE],
      ];
      if (i === 0) {
        // 物种钮浮雕：立体橘黄小鸭扁嘴与头冠（零文字）
        capSpecs.push(
          [0, 3, 12, 10, 4.5, 4, 0xfaf8f0],
          [2, -2, 13, 5, 5.2, 4.5, ORANGE_LAMP],
          [-3, 8, 6, 3, 4.8, 3.5, TEAM_RED],
        );
      } else if (i === 1) {
        // 走位钮浮雕：立体黄铜 Y 字弹弓叉（零文字）
        capSpecs.push(
          [0, -5, 4.5, 10, 4.5, 4, BRASS],
          [-5.5, 4, 4.2, 10, 4.8, 4.2, BRASS_BRIGHT],
          [5.5, 4, 4.2, 10, 4.8, 4.2, BRASS_BRIGHT],
          [0, 5, 14, 2.5, 5.2, 3, AMBER_LAMP],
        );
      } else {
        // 玩法钮浮雕：立体双星对撞徽章（零文字）
        capSpecs.push(
          [0, 0, 16, 5, 4.8, 4, AMBER_LAMP],
          [0, 0, 5, 16, 4.8, 4, AMBER_LAMP],
          [0, 0, 9, 9, 5.4, 4.2, COPPER_TIP],
        );
      }
      cap.add(buildBlocks(capSpecs));
      this.labCaps.push(cap);
      this.labRig.add(cap);
    }

    this.labRig.add(buildBlocks(boxes));
  }

  /** 抽牌连招模式（cards）右下 3D 四联木牌槽 + 3 颗火药费琥珀晶石 + 左侧收手铜钟钮 */
  private buildCardTray(): void {
    const W = 312;
    const H = 68;
    const boxes: BoxSpec[] = [
      [8, 0, W, H, -8, 14, WALNUT],
      [8, 0, W - 10, H - 10, -1, 3, WALNUT_DEEP],
      [8, H / 2 - 3.5, W + 2, 6, 2, 6, PINE_WARM],
      [8, -H / 2 + 3.5, W + 2, 6, 2, 6, PINE_MID],
      ...brassCornerBlocks(W, H, 3, 10, 14, 3.5).map(
        b => [b[0] + 8, b[1], b[2], b[3], b[4], b[5], b[6]] as BoxSpec
      ),
      // 左侧收手铜钮底座
      [-124, 0, 38, 50, 1, 4, OLIVE_DARK],
      // 顶部 3 枚火药晶石暗底座
      [-62, 41, 14, 10, 1, 4, WALNUT_DEEP],
      [-42, 41, 14, 10, 1, 4, WALNUT_DEEP],
      [-22, 41, 14, 10, 1, 4, WALNUT_DEEP],
    ];
    this.cardTrayRig.add(buildBlocks(boxes));

    // 3 颗发光火药费晶石
    for (let m = 0; m < MAX_CARD_MANA; m++) {
      const gem = lampPart(AMBER_LAMP, 1.75, 10.5, 7.5, 5.5);
      gem.position.set(-62 + m * 20, 41, 5.5);
      this.manaGems.push(gem);
      this.cardTrayRig.add(gem);
    }

    // 左侧收手立体黄铜铃铛按帽（零文字）
    this.endBellCap.position.set(-124, 0, 7.5);
    this.endBellCap.add(
      buildBlocks([
        [0, 0, 30, 40, 0, 5, PINE_WARM],
        [0, 0, 22, 28, 2.5, 3.5, BRASS_DARK],
        [0, 2, 14, 14, 5.2, 4.5, BRASS_BRIGHT],
        [0, 11, 6, 4, 5.5, 4.5, COPPER_TIP],
      ])
    );
    this.cardTrayRig.add(this.endBellCap);

    // 4 张立体木牌托板
    for (let i = 0; i < 4; i++) {
      const cx = -68 + i * 58;
      const group = new THREE.Group();
      group.position.set(cx, 0, 5);

      const plaqueMesh = buildBlocks([
        [0, 0, 50, 54, 0, 4.5, PINE_WARM],
        [0, 2, 42, 40, 2.2, 2.5, WALNUT_DEEP],
        [0, 24.5, 50, 3, 2, 4.5, BRASS],
        [0, -24.5, 50, 3, 2, 4.5, BRASS_DARK],
        // 默认第 1 颗费用铜钉常驻并入牌底
        [-5, -20, 6.5, 5.5, 4.2, 3.5, AMBER_LAMP],
      ]);
      group.add(plaqueMesh);

      const costPip2 = lampPart(ORANGE_LAMP, 1.65, 6.5, 5.5, 3.8);
      costPip2.position.set(5.5, -20, 6.0);
      group.add(costPip2);

      const holder = new THREE.Group();
      holder.position.set(0, 4, 6);
      group.add(holder);

      this.cardTrayRig.add(group);
      this.cardPlaques.push({
        group,
        holder,
        shownWeapon: null,
        weaponMesh: null,
        costPip2,
      });
    }

    const selSpecs: BoxSpec[] = [];
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        selSpecs.push([sx * 21, sy * 25, 12, 3.4, 0, 4, AMBER_LAMP]);
        selSpecs.push([sx * 25, sy * 21, 3.4, 12, 0, 4, AMBER_LAMP]);
      }
    }
    this.cardSelector = buildLampBlocks(selSpecs, 1.6);
    this.cardTrayRig.add(this.cardSelector);
    this.cardTrayRig.visible = false;
  }

  // ================================================================ 视口自适应与交互

  layout(w: number, h: number): void {
    this.W = Math.max(320, w);
    this.H = Math.max(240, h);
    const k = Math.max(0.54, Math.min(1.04, Math.min(this.H / 660, this.W / 1120)));
    this.k = k;

    // 底部控件中心 y 统一保留下方像素文字安全底边距（在 1280×720 与 844×390 下文字绝不出底界）
    this.stickSize = Math.round(112 * k);
    this.stickHome = {
      x: Math.round(96 * k),
      y: Math.min(Math.round(this.H - 100 * k), this.H - Math.round(42 * k) - 30),
    };

    // 顶部中央仪表、左上望远镜钮、营地返航钮与左侧关卡/词条提示
    this.posTop = { x: Math.round(this.W / 2), y: Math.max(34, Math.round(52 * k)) };
    this.posSpy = { x: Math.max(38, Math.round(54 * k)), y: Math.max(34, Math.round(52 * k)), r: Math.max(24, 34 * k) };
    this.posHome = {
      x: this.posSpy.x + Math.max(62, Math.round(78 * k)),
      y: this.posSpy.y,
      r: Math.max(23, 32 * k),
    };
    const labScale = k * 0.86;
    this.posLab = {
      x: Math.max(38, Math.round(54 * k)),
      y: this.posSpy.y + Math.max(78, Math.round(118 * k)),
      rowGap: Math.round(46 * labScale),
    };

    // 左下双弹簧踏板钮（保底与摇杆水平间距 >= 88px，防手机端标签紧挨）
    const jumpX = Math.max(Math.round(206 * k), this.stickHome.x + 88);
    this.posJump = {
      x: jumpX,
      y: Math.min(Math.round(this.H - 80 * k), this.H - Math.round(27 * k) - 28),
      r: Math.max(22, 31 * k),
    };
    this.posFlip = {
      x: jumpX,
      y: Math.min(this.posJump.y - Math.max(54, Math.round(78 * k)), Math.round(this.H - 158 * k)),
      r: Math.max(22, 31 * k),
    };

    // 右下起爆活塞开火钮 + 军火箱钮 + 引信/空袭副调节钮（保底两钮水平间距 >= 108px，消除手机端两标签紧贴）
    this.posFire = {
      x: Math.round(this.W - 92 * k),
      y: Math.min(Math.round(this.H - 96 * k), this.H - Math.round(44 * k) - 28),
      r: Math.max(30, 48 * k),
    };
    const crateX = Math.min(Math.round(this.W - 212 * k), this.posFire.x - 108);
    this.posCrate = {
      x: crateX,
      y: Math.min(Math.round(this.H - 84 * k), this.H - Math.round(26 * k) - 28),
      r: Math.max(26, 38 * k),
    };
    this.posOpt = {
      x: crateX,
      y: this.posCrate.y - Math.max(58, Math.round(84 * k)),
      r: Math.max(22, 30 * k),
    };

    // 展开式 8 格军火木架（展开时副钮自动收隐，军火箱稳居右下按钮正上方，顶底留足净空）
    const rackW = 348 * k;
    const rackH = 176 * k;
    const rx = Math.round(this.W - rackW / 2 - 26 * k);
    const ry = Math.max(Math.round(rackH / 2 + 52), Math.round(this.posCrate.y - 30 * k - rackH / 2 - 14));
    this.posRack = { x: rx, y: ry, w: rackW, h: rackH };

    // 抽牌连招模式右下四联木牌托架（与右侧起爆钮留足安全水平净距）
    const trayScale = k * 0.92;
    this.posCardTray = {
      x: Math.round(this.posFire.x - Math.max(198, Math.round(236 * k))),
      y: Math.min(Math.round(this.H - 80 * k), this.H - Math.round(32 * k) - 24),
      w: 312 * trayScale,
      h: 68 * trayScale,
    };
  }

  toggleCrate(force?: boolean): void {
    const next = force !== undefined ? force : !this.crateOpen;
    if (next !== this.crateOpen) {
      this.crateOpen = next;
      this.crateBtnSp.kick(next ? 10 : -8);
    }
  }

  private hitCircle(x: number, y: number, c: { x: number; y: number; r: number }): boolean {
    return Math.hypot(x - c.x, y - c.y) <= c.r;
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
    const moveStyle = sim?.moveStyle ?? 'walk';
    const playRule = sim?.playRule ?? 'classic';

    // 0. 左上实验室三联 3D 拨钮盘（单人闯关固定规则模式下自动关闭，乱斗/实验模式开启）
    if (this.labRig.visible && x >= this.posLab.x - 30 * this.k && x <= this.posLab.x + 158 * this.k) {
      const rowYs = [
        this.posLab.y - this.posLab.rowGap,
        this.posLab.y,
        this.posLab.y + this.posLab.rowGap,
      ];
      for (let i = 0; i < 3; i++) {
        if (Math.abs(y - rowYs[i]) <= this.posLab.rowGap * 0.48) {
          this.labSps[i].kick(14);
          if (sim && sim.mutators.size > 0 && this.actions.onOpenSlot) {
            this.actions.onOpenSlot();
          } else if (i === 0) this.actions.onCycleSpecies?.();
          else if (i === 1) this.actions.onCycleMove?.();
          else this.actions.onCycleRule?.();
          return true;
        }
      }
    }

    // 0b. 抽牌连招模式（cards）右下四联木牌与收手铜钮点选
    if (playRule === 'cards' && this.cardTrayRig.visible) {
      const ts = this.k * 0.92;
      const bellX = this.posCardTray.x - 124 * ts;
      if (Math.abs(x - bellX) <= 24 * ts && Math.abs(y - this.posCardTray.y) <= 32 * ts) {
        this.endBellSp.kick(14);
        this.actions.onEndTurn?.();
        return true;
      }
      for (let i = 0; i < 4; i++) {
        const cx = this.posCardTray.x + (-68 + i * 58) * ts;
        if (Math.abs(x - cx) <= 27 * ts && Math.abs(y - this.posCardTray.y) <= 34 * ts) {
          if (sim && i < sim.cardHand.length) {
            this.actions.onPickCard?.(i);
          }
          return true;
        }
      }
    }

    // 1. 若 8 格军火木箱正在展开，优先检测木格点选
    if (playRule !== 'cards' && this.crateOpen) {
      const rx0 = this.posRack.x - this.posRack.w * 0.52;
      const rx1 = this.posRack.x + this.posRack.w * 0.52;
      const ry0 = this.posRack.y - this.posRack.h * 0.54;
      const ry1 = this.posRack.y + this.posRack.h * 0.54;
      if (x >= rx0 && x <= rx1 && y >= ry0 && y <= ry1) {
        const col = Math.max(0, Math.min(3, Math.floor(((x - rx0) / (rx1 - rx0)) * 4)));
        const row = y < this.posRack.y ? 0 : 1;
        const picked = WEAPON_IDS[row * 4 + col];
        const usable = sim ? sim.canUse(sim.activeTeam, picked) : true;
        if (usable) {
          this.actions.onSelectWeapon?.(picked);
          this.toggleCrate(false);
        } else {
          this.crateBtnSp.kick(-9);
        }
        return true;
      }
    }

    // 2. 右下主开火活塞钮
    if (this.hitCircle(x, y, this.posFire)) {
      st.fireDown = true;
      st.fireId = id;
      this.fireSp.kick(8);
      return true;
    }

    // 3. 右下军火木箱开关钮（非抽牌模式）
    if (playRule !== 'cards' && this.hitCircle(x, y, this.posCrate)) {
      this.toggleCrate();
      return true;
    }

    // 4. 右下引信/方向副调节钮（手雷或空袭激活且未展开军火箱时响应）
    const curW = sim?.weapon;
    const optX = playRule === 'cards' ? this.posFire.x : this.posOpt.x;
    const optY =
      playRule === 'cards'
        ? this.posFire.y - Math.max(66, Math.round(96 * this.k))
        : this.posOpt.y;
    if (
      !this.crateOpen &&
      !this.rackRig.visible &&
      (curW === 'grenade' || curW === 'airstrike') &&
      Math.hypot(x - optX, y - optY) <= this.posOpt.r
    ) {
      this.optSp.kick(12);
      this.actions.onCycleOption?.();
      return true;
    }

    // 5. 左下前跳踏板钮 / 拉弓弹射模式的「飞跃切换」弹簧踏板
    if (moveStyle === 'sling') {
      const leapX = Math.max(56, Math.round(78 * this.k));
      const leapY = this.posJump.y;
      if (Math.hypot(x - leapX, y - leapY) <= this.posJump.r * 1.1) {
        this.jumpSp.kick(14);
        this.actions.onToggleLeap?.();
        return true;
      }
    } else if (moveStyle === 'walk' && this.hitCircle(x, y, this.posJump)) {
      this.jumpPid = id;
      this.jumpSp.kick(14);
      this.actions.onJump?.();
      return true;
    }

    // 6. 左下后空翻踏板钮（仅自由滑步模式）
    if (moveStyle === 'walk' && this.hitCircle(x, y, this.posFlip)) {
      this.flipPid = id;
      this.flipSp.kick(14);
      this.actions.onBackflip?.();
      return true;
    }

    // 7. 左上黄铜望远镜总览钮与营地返航钮
    if (this.hitCircle(x, y, this.posSpy)) {
      const prev = this.overviewOn;
      if (this.actions.onToggleOverview) {
        this.actions.onToggleOverview();
        if (this.overviewOn === prev) this.overviewOn = !prev;
      } else {
        this.overviewOn = !prev;
      }
      this.spySp.kick(10);
      return true;
    }

    if (this.homeRig.visible && this.hitCircle(x, y, this.posHome)) {
      this.homeSp.kick(12);
      this.actions.onReturnLobby?.();
      return true;
    }

    // 8. 左下摇杆区：仅自由滑步模式响应摇杆，点地/弹射模式留出整屏供拉弓拖拽！
    if (moveStyle === 'walk' && st.id < 0) {
      const stickR = this.stickSize * 0.66;
      if (Math.hypot(x - this.stickHome.x, y - this.stickHome.y) <= stickR) {
        st.id = id;
        st.ox = this.stickHome.x;
        st.oy = this.stickHome.y;
        st.x = x;
        st.y = y;
        return true;
      }
    }

    return false;
  }

  private setGroupsVisible(vis: boolean): void {
    this.topRig.visible = vis;
    this.spyRig.visible = vis;
    this.homeRig.visible = vis && !!this.actions.onReturnLobby;
    this.labRig.visible = vis;
    this.stickRig.visible = vis;
    this.jumpRig.visible = vis;
    this.flipRig.visible = vis;
    this.fireRig.visible = vis;
    this.crateRig.visible = vis;
    if (!vis) {
      this.optRig.visible = false;
      this.rackRig.visible = false;
      this.cardTrayRig.visible = false;
    }
  }

  // ================================================================ 每帧同步渲染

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
    const L = this.L;
    const showHud = this.on && sim.phase !== 'over';

    this.setGroupsVisible(showHud);

    if (!showHud) {
      this.hideAllText();
      return;
    }

    const k = this.k;
    const smallTxt = k < 0.78 ? 0.55 : 1;

    // ---- ① 同步顶部秒表 + 风向标 + 双队 8 根血柱 ----
    const timerSec = Math.max(0, Math.ceil(sim.turnTimer));
    const urgent = (sim.phase === 'turn' || sim.phase === 'retreat') && sim.turnTimer <= 5.0;
    const jitterX = urgent ? Math.sin(time * 42) * 1.6 * k : 0;
    mount(L, this.topRig, this.posTop.x + jitterX, this.posTop.y, k * 0.88);

    const snapHalfSec = Math.round(sim.turnTimer * 2) / 2;
    this.clockHand.rotation.z = -(snapHalfSec / 25) * Math.PI * 2;
    this.alarmLamp.visible = urgent && Math.sin(time * 18) > -0.2;

    const wind = sim.wind;
    const absWind = Math.abs(wind);
    const spinSpeed = absWind < 0.04 ? Math.sin(time * 1.4) * 0.35 : -wind * 8.5;
    this.windRotorAngle += spinSpeed * dt;
    this.windRotor.rotation.z = this.windRotorAngle;

    this.windVane.visible = absWind >= 0.04;
    const targetVaneY = wind >= 0 ? 0 : Math.PI;
    this.windVane.rotation.y += (targetVaneY - this.windVane.rotation.y) * Math.min(1, dt * 12);

    // 左右各 5 格风力灯（单 InstancedMesh，熄灭时 visible = false 零 Draw Call）
    const litCount = absWind < 0.04 ? 0 : Math.max(1, Math.min(5, Math.round(absWind * 5)));
    if (litCount > 0) {
      const sign = wind > 0 ? 1 : -1;
      this._uiQuat.identity();
      for (let i = 0; i < litCount; i++) {
        const hSlot = 6 + i * 2;
        const dx = 22 + i * 13.5;
        this._uiPos.set(sign * dx, -32, 5.2);
        this._uiScl.set(1, hSlot, 1);
        this._uiM4.compose(this._uiPos, this._uiQuat, this._uiScl);
        this.windBarsMesh.setMatrixAt(i, this._uiM4);
      }
      this.windBarsMesh.count = litCount;
      this.windBarsMesh.visible = true;
      this.windBarsMesh.instanceMatrix.needsUpdate = true;
    } else {
      this.windBarsMesh.count = 0;
      this.windBarsMesh.visible = false;
    }

    // 双队各 4 根黄铜封盖玻璃血柱液位升降（单 InstancedMesh）+ 唯一当前行动角色顶灯
    let activeLampShown = false;
    this._uiQuat.identity();
    for (const team of [0, 1] as const) {
      const teamWorms = sim.worms.filter((w: Worm) => w.team === team);
      for (let slot = 0; slot < 4; slot++) {
        const gauge = this.tubes[team][slot];
        const worm = teamWorms[slot];
        const target =
          worm && worm.alive
            ? sim.isRoastMode()
              ? Math.max(0.18, 1 - Math.min(0.82, worm.smashPct / 240))
              : Math.max(0.05, Math.min(1, worm.hp / Math.max(1, worm.maxHp)))
            : 0;
        gauge.shownHp += (target - gauge.shownHp) * Math.min(1, dt * 10);
        const hRatio = gauge.shownHp;
        const aliveShow = hRatio > 0.015;
        const fullH = 33;
        if (aliveShow) {
          const curH = Math.max(1.2, fullH * hRatio);
          const baseBottom = -10.5;
          this._uiPos.set(gauge.tx, baseBottom + curH / 2, 3.4);
          this._uiScl.set(1, curH, 1);
        } else {
          // 空余或阵亡槽位三轴归零缩放，透视相机下彻底零面积不可见！
          this._uiPos.set(gauge.tx, 0, 0);
          this._uiScl.set(0, 0, 0);
        }
        this._uiM4.compose(this._uiPos, this._uiQuat, this._uiScl);
        this.tubesMesh.setMatrixAt(gauge.idx, this._uiM4);

        if (worm && worm.alive && worm.id === sim.activeId) {
          activeLampShown = true;
          this.activeCapLamp.position.set(gauge.tx, 30.2, 5.2);
          const pulse = 1 + Math.sin(time * 8) * 0.1;
          this.activeCapLamp.scale.set(7.2 * pulse, 3.8 * pulse, 5.0);
        }
      }
    }
    this.tubesMesh.instanceMatrix.needsUpdate = true;
    this.activeCapLamp.visible = activeLampShown;

    // 顶部文字说明（队名外移至两侧血柱架正下方，彻底避开中央风向标框）
    const teamOffsetX = Math.max(106, Math.round(134 * k));
    label(L, 'hud.timer', {
      text: `${timerSec}`,
      x: this.posTop.x + jitterX,
      y: this.posTop.y - 5 * k,
      pixScale: k >= 0.8 ? 1.5 : smallTxt,
      color: urgent ? TXT_DANGER : TXT_CREAM,
      align: 'center',
    });
    label(L, 'hud.round', {
      text: sim.phase === 'retreat' ? '快撤离' : `第${sim.round}轮`,
      x: this.posTop.x,
      y: this.posTop.y + Math.round(42 * k) + 12,
      pixScale: smallTxt,
      color: sim.phase === 'retreat' ? TXT_DANGER : TXT_BRASS,
      align: 'center',
    });
    label(L, 'hud.team0', {
      text: TEAM_NAMES[0],
      x: this.posTop.x - teamOffsetX,
      y: this.posTop.y + Math.round(24 * k) + 13,
      pixScale: smallTxt,
      color: TXT_RED,
      align: 'center',
    });
    label(L, 'hud.team1', {
      text: TEAM_NAMES[1],
      x: this.posTop.x + teamOffsetX,
      y: this.posTop.y + Math.round(24 * k) + 13,
      pixScale: smallTxt,
      color: TXT_BLUE,
      align: 'center',
    });

    // ---- ② 同步左上角 3D 黄铜单筒望远镜钮 + 实验室三联切换拨盘 ----
    const spyExt = this.spySp.step(this.overviewOn ? 1 : 0, dt);
    mount(L, this.spyRig, this.posSpy.x, this.posSpy.y, k * 0.94);
    this.spyExtend.position.x = spyExt * 7.5;
    this.spyHalo.visible = spyExt > 0.35;
    if (this.spyHalo.visible) {
      this.spyHalo.scale.setScalar(1 + Math.sin(time * 5) * 0.05);
    }
    const spyCapY = this.posSpy.y + Math.round(28 * k) + (smallTxt < 1 ? 9 : 12);
    label(L, 'hud.spy', {
      text: this.overviewOn ? '返回近景' : '全岛总览',
      x: this.posSpy.x,
      y: spyCapY,
      pixScale: smallTxt,
      color: this.overviewOn ? TXT_BRASS : TXT_MUTED,
      align: 'center',
    });

    if (this.actions.onReturnLobby) {
      this.homeRig.visible = true;
      const hDep = Math.max(0, Math.min(1.2, this.homeSp.step(0, dt)));
      mount(L, this.homeRig, this.posHome.x, this.posHome.y, k * 0.88);
      this.homeCap.position.z = 5.8 - hDep * 3.8;
      label(L, 'hud.home', {
        text: '回营地',
        x: this.posHome.x,
        y: spyCapY,
        pixScale: smallTxt,
        color: TXT_CREAM,
        align: 'center',
      });
    } else {
      this.homeRig.visible = false;
      L.text.hide('hud.home');
    }

    if (sim.stage) {
      // 单人主线闯关：规则完全按关卡手工固定，收起拨盘，清爽显示当前关号与战术提示！
      this.labRig.visible = false;
      const stX = Math.max(12, this.posSpy.x - Math.round(24 * k));
      const stY = spyCapY + (smallTxt < 1 ? 15 : 22);
      label(L, 'hud.lab.0', {
        text: `第${sim.stage.id}关 · ${sim.stage.name}`,
        x: stX,
        y: stY,
        pixScale: smallTxt,
        color: TXT_BRASS,
        align: 'left',
      });
      if (sim.stage.fixedMutators.length > 0) {
        const mInfo = MUTATOR_TEXT[sim.stage.fixedMutators[0]];
        label(L, 'hud.lab.1', {
          text: `关卡机制：${mInfo.name}`,
          x: stX,
          y: stY + (smallTxt < 1 ? 13 : 20),
          pixScale: smallTxt,
          color: '#8ef7b0',
          align: 'left',
        });
      } else {
        L.text.hide('hud.lab.1');
      }
      L.text.hide('hud.lab.2');
    } else if (sim.mutators.size > 0) {
      // 娱乐老虎机乱斗场：展示本局摇出的 3 个奇葩叠加词条，点击左侧拨钮随时重摇老虎机！
      this.labRig.visible = true;
      const labScale = k * 0.86;
      mount(L, this.labRig, this.posLab.x, this.posLab.y, labScale);
      const mutArr = [...sim.mutators];
      const labCols = ['#ffe268', '#8ef7b0', TXT_BLUE];
      const labTextX = this.posLab.x + Math.round(28 * labScale) + 8;
      for (let i = 0; i < 3; i++) {
        const dep = Math.max(0, Math.min(1.2, this.labSps[i].step(0, dt)));
        this.labCaps[i].position.z = 6.5 - dep * 4.2;
        const ry =
          i === 0
            ? this.posLab.y - this.posLab.rowGap
            : i === 1
              ? this.posLab.y
              : this.posLab.y + this.posLab.rowGap;
        const mid = mutArr[i];
        label(L, `hud.lab.${i}`, {
          text: mid ? `词条·${MUTATOR_TEXT[mid].name}` : '点击重摇词条',
          x: labTextX,
          y: ry,
          pixScale: smallTxt,
          color: labCols[i],
          align: 'left',
        });
      }
    } else {
      this.labRig.visible = true;
      const labScale = k * 0.86;
      mount(L, this.labRig, this.posLab.x, this.posLab.y, labScale);
      const labTexts = [
        `阵营·${SPECIES_TEXT[sim.species]?.name ?? sim.species}`,
        `走位·${MOVE_TEXT[sim.moveStyle]?.name ?? sim.moveStyle}`,
        `规则·${RULE_TEXT[sim.playRule]?.name ?? sim.playRule}`,
      ];
      const labCols = [TXT_CREAM, '#8ef7b0', TXT_BRASS];
      const labTextX = this.posLab.x + Math.round(28 * labScale) + 8;
      for (let i = 0; i < 3; i++) {
        const dep = Math.max(0, Math.min(1.2, this.labSps[i].step(0, dt)));
        this.labCaps[i].position.z = 6.5 - dep * 4.2;
        const ry =
          i === 0
            ? this.posLab.y - this.posLab.rowGap
            : i === 1
              ? this.posLab.y
              : this.posLab.y + this.posLab.rowGap;
        label(L, `hud.lab.${i}`, {
          text: labTexts[i],
          x: labTextX,
          y: ry,
          pixScale: smallTxt,
          color: labCols[i],
          align: 'left',
        });
      }
    }

    // ---- ③ 同步左下角走位控件（随 moveStyle 自适应切换；远景总览时自动收起以完整露出左侧礁岛并省 8 Draw Calls） ----
    if (!this.overviewOn && sim.moveStyle === 'walk') {
      this.stickRig.visible = true;
      this.jumpRig.visible = true;
      this.flipRig.visible = true;
      mount(L, this.stickRig, this.stickHome.x, this.stickHome.y, k * 0.98);
      const sx = Math.max(-1, Math.min(1, ctrl.stickX));
      const sy = Math.max(-1, Math.min(1, ctrl.stickY));
      this.stickPivot.rotation.set(-sy * 0.44, sx * 0.44, 0);
      this.stickPivot.position.set(sx * 4.5, sy * 4.5, 6);
      label(L, 'hud.stick', {
        text: '走位·仰角',
        x: this.stickHome.x,
        y: this.stickHome.y + Math.round(42 * k) + 12,
        pixScale: smallTxt,
        color: TXT_MUTED,
        align: 'center',
      });

      const jDep = Math.max(0, Math.min(1.2, this.jumpSp.step(this.jumpPid >= 0 ? 1 : 0, dt)));
      mount(L, this.jumpRig, this.posJump.x, this.posJump.y, k * 0.92);
      this.jumpCap.position.z = 9.5 - jDep * 5.2;
      this.jumpCoils.scale.z = Math.max(0.35, 1 - jDep * 0.45);
      label(L, 'hud.jump', {
        text: '前跳',
        x: this.posJump.x,
        y: this.posJump.y + Math.round(27 * k) + 11,
        pixScale: smallTxt,
        color: TXT_CREAM,
        align: 'center',
      });

      const fDep = Math.max(0, Math.min(1.2, this.flipSp.step(this.flipPid >= 0 ? 1 : 0, dt)));
      mount(L, this.flipRig, this.posFlip.x, this.posFlip.y, k * 0.92);
      this.flipCap.position.z = 9.5 - fDep * 5.2;
      this.flipCoils.scale.z = Math.max(0.35, 1 - fDep * 0.45);
      label(L, 'hud.flip', {
        text: '后空翻',
        x: this.posFlip.x,
        y: this.posFlip.y - Math.round(27 * k) - 12,
        pixScale: smallTxt,
        color: TXT_CREAM,
        align: 'center',
      });
    } else if (!this.overviewOn && sim.moveStyle === 'sling') {
      // 拉弓弹射模式：隐藏摇杆，展示弹簧飞跃切换踏板
      this.stickRig.visible = false;
      this.flipRig.visible = false;
      L.text.hide('hud.stick');
      L.text.hide('hud.flip');

      this.jumpRig.visible = true;
      const leapX = Math.max(56, Math.round(78 * k));
      const leapArmed = sim.slingLeapArmed && sim.slingLeapsLeft > 0;
      const jDep = Math.max(0, Math.min(1.2, this.jumpSp.step(leapArmed ? 0.35 : 0, dt)));
      mount(L, this.jumpRig, leapX, this.posJump.y, k * 0.96);
      this.jumpCap.position.z = 9.5 - jDep * 4.5 + (leapArmed ? Math.sin(time * 7) * 0.9 : 0);
      this.jumpCoils.scale.z = Math.max(0.4, 1 - jDep * 0.35);
      label(L, 'hud.jump', {
        text:
          sim.slingLeapsLeft <= 0
            ? '飞跃已用'
            : leapArmed
              ? '拉弓飞跃中'
              : '切换飞跃',
        x: leapX,
        y: this.posJump.y + Math.round(27 * k) + 11,
        pixScale: smallTxt,
        color: sim.slingLeapsLeft <= 0 ? TXT_MUTED : leapArmed ? '#72f2ff' : TXT_BRASS,
        align: 'center',
      });
    } else {
      // 点地翻滚模式：清爽收起全部摇杆踏板，点地即走、拉弓即轰！
      this.stickRig.visible = false;
      this.jumpRig.visible = false;
      this.flipRig.visible = false;
      L.text.hide('hud.stick');
      L.text.hide('hud.jump');
      L.text.hide('hud.flip');
    }

    // ---- ④ 同步右下角起爆活塞压力表 + 军火箱 / 抽牌四联木架 ----
    const curWeapon = sim.weapon;
    const spec = WEAPONS[curWeapon];
    const isLeapMode =
      sim.moveStyle === 'sling' && sim.slingLeapArmed && sim.slingLeapsLeft > 0;
    const chargeVal = sim.charging
      ? Math.max(0, Math.min(1, sim.charge))
      : ctrl.fireDown && (spec.charge || isLeapMode)
        ? 0.08
        : 0;
    const fullShakeX = chargeVal > 0.88 ? Math.sin(time * 55) * 2.2 * k : 0;
    const fullShakeY = chargeVal > 0.88 ? Math.cos(time * 49) * 1.8 * k : 0;

    const firePress = this.fireSp.step(
      ctrl.fireDown || sim.charging ? Math.max(0.45, chargeVal) : 0,
      dt
    );
    mount(L, this.fireRig, this.posFire.x + fullShakeX, this.posFire.y + fullShakeY, k * 0.96);
    this.firePlunger.position.z = 7.5 - Math.max(0, Math.min(1.2, firePress)) * 6.2;

    const activeSegs =
      spec.charge || isLeapMode
        ? Math.ceil(chargeVal * 8 - 0.02)
        : ctrl.fireDown
          ? 8
          : 0;
    if (activeSegs > 0) {
      this._uiQuat.identity();
      this._uiScl.set(1, 1, 1);
      for (let i = 0; i < activeSegs; i++) {
        const gc = this.gaugeCoords[i];
        this._uiPos.set(gc.x, gc.y, 6.8);
        this._uiM4.compose(this._uiPos, this._uiQuat, this._uiScl);
        this.gaugeSegsMesh.setMatrixAt(i, this._uiM4);
      }
      this.gaugeSegsMesh.count = activeSegs;
      this.gaugeSegsMesh.visible = true;
      this.gaugeSegsMesh.instanceMatrix.needsUpdate = true;
    } else {
      this.gaugeSegsMesh.count = 0;
      this.gaugeSegsMesh.visible = false;
    }

    const activeWorm = sim.activeWorm;
    let fireText = spec.charge ? '拉弓/蓄力' : '拉弓/发射';
    if (isLeapMode) {
      fireText = sim.charging ? `飞跃 ${Math.round(chargeVal * 100)}%` : '拉弓跳高台';
    } else if (sim.charging && spec.charge) {
      fireText = `蓄力 ${Math.round(chargeVal * 100)}%`;
    } else if (curWeapon === 'jetpack') {
      fireText = activeWorm?.jetpack ? `喷气 ${Math.ceil(activeWorm.fuel)}%` : '点火升空';
    } else if (curWeapon === 'shotgun' && sim.shotsLeft === 1) {
      fireText = '再轰一发';
    } else if (curWeapon === 'dynamite') {
      fireText = '搁置雷管';
    } else if (curWeapon === 'bat') {
      fireText = '拉弓挥棒';
    } else if (curWeapon === 'airstrike') {
      fireText = '呼叫轰炸';
    }
    label(L, 'hud.fire', {
      text: fireText,
      x: this.posFire.x,
      y: this.posFire.y + Math.round(44 * k) + 12,
      pixScale: smallTxt,
      color: isLeapMode
        ? '#72f2ff'
        : chargeVal > 0.75
          ? TXT_DANGER
          : sim.charging
            ? TXT_BRASS
            : TXT_CREAM,
      align: 'center',
    });

    if (sim.playRule === 'cards') {
      // 抽牌连招模式：隐藏传统军火箱，点亮 3D 四联木牌托架与火药晶石！
      this.crateRig.visible = false;
      this.rackRig.visible = false;
      L.text.hide('hud.crate');
      L.text.hide('hud.rack.title');
      L.text.hide('hud.rack.desc');

      this.cardTrayRig.visible = true;
      const ts = k * 0.92;
      mount(L, this.cardTrayRig, this.posCardTray.x, this.posCardTray.y, ts);

      const bellDep = Math.max(0, Math.min(1.2, this.endBellSp.step(0, dt)));
      this.endBellCap.position.z = 7.5 - bellDep * 4.5;

      for (let m = 0; m < MAX_CARD_MANA; m++) {
        this.manaGems[m].visible = m < sim.cardMana;
      }

      let selShown = false;
      for (let i = 0; i < 4; i++) {
        const plaque = this.cardPlaques[i];
        const wid = sim.cardHand[i] ?? null;
        if (!wid) {
          plaque.group.visible = false;
          continue;
        }
        plaque.group.visible = true;
        if (plaque.shownWeapon !== wid) {
          if (plaque.weaponMesh) {
            disposeUi(plaque.weaponMesh);
            plaque.weaponMesh = null;
          }
          plaque.weaponMesh = fitWeaponForUi(wid, 36);
          plaque.holder.add(plaque.weaponMesh);
          plaque.shownWeapon = wid;
        }
        const cost = CARD_COSTS[wid] ?? 1;
        plaque.costPip2.visible = cost >= 2;
        const affordable = sim.cardMana >= cost;
        const selected = wid === curWeapon && !selShown && affordable;
        plaque.group.position.z = selected ? 11 : affordable ? 5 : 1;
        plaque.holder.rotation.y = time * (selected ? 1.7 : 0.7) + i * 0.8;
        plaque.holder.scale.setScalar(selected ? 1.12 : affordable ? 0.95 : 0.76);
        if (selected) {
          selShown = true;
          this.cardSelector.position.set(-68 + i * 58, 0, 14);
          this.cardSelector.scale.setScalar(1 + Math.sin(time * 6.5) * 0.04);
        }
      }
      this.cardSelector.visible = selShown;

      const bellScreenX = this.posCardTray.x - Math.round(124 * ts);
      label(L, 'hud.cards.end', {
        text: '收手',
        x: bellScreenX,
        y: this.posCardTray.y + Math.round(31 * ts) + 11,
        pixScale: smallTxt,
        color: TXT_MUTED,
        align: 'center',
      });
      const wName = WEAPON_TEXT[curWeapon]?.name ?? curWeapon;
      const wCost = CARD_COSTS[curWeapon] ?? 1;
      label(L, 'hud.cards.info', {
        text: `火药费 ${sim.cardMana}/${MAX_CARD_MANA} · ${wName}(${wCost}费)`,
        x: this.posCardTray.x + Math.round(154 * ts),
        y: this.posCardTray.y - Math.round(43 * ts) - 12,
        pixScale: smallTxt,
        color: TXT_BRASS,
        align: 'right',
      });
    } else {
      this.cardTrayRig.visible = false;
      L.text.hide('hud.cards.info');
      L.text.hide('hud.cards.end');

      // 军火箱开关钮 + 箱顶当前武器微缩模型
      this.crateRig.visible = true;
      const lidOpen = this.crateBtnSp.step(this.crateOpen ? 1 : 0, dt);
      mount(L, this.crateRig, this.posCrate.x, this.posCrate.y, k * 0.94);
      this.crateLid.rotation.x = -Math.max(0, lidOpen) * 1.05;
      this.cratePreviewWrap.rotation.y = time * 1.15;
      this.cratePreviewWrap.position.y = 4 + lidOpen * 5;
      for (const [wid, mesh] of this.crateWeaponMap) {
        mesh.visible = wid === curWeapon;
      }
      const curAmmo = sim.ammoLeft(sim.activeTeam, curWeapon);
      const wTitle = WEAPON_TEXT[curWeapon]?.name ?? curWeapon;
      label(L, 'hud.crate', {
        text: curAmmo < 0 ? wTitle : `${wTitle}·${curAmmo}`,
        x: this.posCrate.x,
        y: this.posCrate.y + Math.round(26 * k) + 12,
        pixScale: smallTxt,
        color: TXT_BRASS,
        align: 'center',
      });

      // 先步进 8 格军火木箱展开动画
      const rackV = this.rackSp.step(this.crateOpen ? 1 : 0, dt);
      this.rackRig.visible = rackV > 0.03;

      if (this.rackRig.visible) {
        const popScale = Math.max(0.05, rackV);
        const slideY = (1 - rackV) * 24 * k;
        mount(L, this.rackRig, this.posRack.x, this.posRack.y + slideY, k * popScale, 3.5);
        this.rackRig.rotation.set(-0.11, -0.15, 0);

        for (const slot of this.rackSlots) {
          const selected = slot.id === curWeapon;
          const usable = sim.canUse(sim.activeTeam, slot.id);
          const left = sim.ammoLeft(sim.activeTeam, slot.id);
          const infinite = WEAPONS[slot.id].ammo < 0 || left < 0;
          const unavailable = !usable || (!infinite && left <= 0);

          slot.cellGroup.position.z = selected ? 12 : unavailable ? 1.5 : 5;
          slot.spinHolder.rotation.y = time * (selected ? 1.65 : 0.72) + WEAPON_IDS.indexOf(slot.id) * 0.6;
          slot.spinHolder.rotation.x = selected ? 0.16 : 0.06;
          slot.spinHolder.scale.setScalar(selected ? 1.12 : unavailable ? 0.8 : 0.96);

          if (slot.emptyCover) slot.emptyCover.visible = unavailable;
          for (let p = 0; p < slot.pips.length; p++) {
            slot.pips[p].visible = usable && !infinite && p < left;
          }

          if (selected) {
            this.rackSelector.position.set(slot.cx, slot.cy, 20);
            this.rackSelector.scale.setScalar(1 + Math.sin(time * 6.5) * 0.035);
          }
        }

        const info = WEAPON_TEXT[curWeapon];
        const ammoNote = curAmmo < 0 ? '无限弹药' : curAmmo > 0 ? `剩余 ${curAmmo} 发` : '弹药耗尽';
        const rightEdge = this.posRack.x + this.posRack.w * 0.49;
        const topEdge = this.posRack.y + slideY - this.posRack.h * 0.5;
        label(L, 'hud.rack.title', {
          text: `${info.name} · ${ammoNote}`,
          x: rightEdge,
          y: topEdge - 34,
          pixScale: smallTxt,
          color: TXT_BRASS,
          align: 'right',
          alpha: Math.min(1, rackV * 1.2),
        });
        label(L, 'hud.rack.desc', {
          text: info.desc,
          x: rightEdge,
          y: topEdge - 14,
          pixScale: smallTxt,
          color: TXT_CREAM,
          align: 'right',
          alpha: Math.min(1, rackV * 1.2),
        });
      } else {
        L.text.hide('hud.rack.title');
        L.text.hide('hud.rack.desc');
      }
    }

    const showOpt =
      (curWeapon === 'grenade' || curWeapon === 'airstrike') &&
      !this.crateOpen &&
      !this.rackRig.visible;
    this.optRig.visible = showOpt;
    if (showOpt) {
      const optBounce = this.optSp.step(0, dt);
      const optX = sim.playRule === 'cards' ? this.posFire.x : this.posOpt.x;
      const optY =
        sim.playRule === 'cards'
          ? this.posFire.y - Math.max(66, Math.round(96 * k))
          : this.posOpt.y;
      mount(L, this.optRig, optX, optY, k * (0.92 + optBounce * 0.04));
      this.fuseGroup.visible = curWeapon === 'grenade';
      this.strikeGroup.visible = curWeapon === 'airstrike';

      if (curWeapon === 'grenade') {
        const fuse = Math.max(1, Math.min(5, Math.round(sim.grenadeFuse)));
        const targetRot = -((fuse - 1) * Math.PI * 2) / 5;
        this.fuseGroup.rotation.z += (targetRot - this.fuseGroup.rotation.z) * Math.min(1, dt * 12);
        for (let i = 0; i < 5; i++) {
          this.fusePips[i].visible = i < fuse;
        }
        label(L, 'hud.opt', {
          text: `引信 ${fuse}秒`,
          x: optX,
          y: optY - Math.round(26 * k) - 12,
          pixScale: smallTxt,
          color: TXT_BRASS,
          align: 'center',
        });
      } else {
        const dirRot = sim.strikeDir >= 0 ? 0 : Math.PI;
        this.strikeRotor.rotation.y += (dirRot - this.strikeRotor.rotation.y) * Math.min(1, dt * 12);
        label(L, 'hud.opt', {
          text: sim.strikeDir >= 0 ? '向右轰炸' : '向左轰炸',
          x: optX,
          y: optY - Math.round(26 * k) - 12,
          pixScale: smallTxt,
          color: TXT_BRASS,
          align: 'center',
        });
      }
    } else {
      L.text.hide('hud.opt');
    }

    // ---- ⑤ 同步拉弓起拉锚点标与实时「仰角° · 力度%」精细读数 ----
    if (ctrl.sling?.active) {
      const sx = Math.max(24, Math.min(this.W - 24, ctrl.sling.startX));
      const sy = Math.max(24, Math.min(this.H - 24, ctrl.sling.startY));
      label(L, 'hud.sling.origin', {
        text: '+',
        x: sx,
        y: sy,
        pixScale: smallTxt,
        color: ctrl.sling.cancel ? TXT_DANGER : TXT_BRASS,
        align: 'center',
      });
      // 读数稳置在行动肥鸭头顶正上方（自动接管其头顶名牌位，彻底零遮挡零碰撞！）
      const aw = sim.activeWorm;
      const headPt = aw
        ? worldToUi(V3(aw.x, aw.y + 1.85 * (aw.bodyScale || 1), 0))
        : { x: sx, y: sy - 28, z: 0 };
      const infoX = Math.max(106, Math.min(this.W - 106, headPt.z < 1 ? headPt.x : sx));
      const infoY = Math.max(66, Math.min(this.H - 36, headPt.z < 1 ? headPt.y : sy - 28));
      label(L, 'hud.sling.info', {
        text: ctrl.sling.cancel
          ? '松手取消（右键亦可取消）'
          : `${ctrl.sling.fine ? '微调 · ' : ''}仰角 ${ctrl.sling.angleDeg}° · 力度 ${ctrl.sling.powerPct}%`,
        x: infoX,
        y: infoY,
        pixScale: smallTxt,
        color: ctrl.sling.cancel ? TXT_DANGER : ctrl.sling.fine ? '#72f2ff' : TXT_BRASS,
        align: 'center',
      });
    } else {
      L.text.hide('hud.sling.origin');
      L.text.hide('hud.sling.info');
    }

    // ---- ⑥ 同步世界中存活角色头顶的队色像素名与血量 / 击飞百分比 ----
    this.drawWormTags(sim, k, !!ctrl.sling?.active);
  }

  private drawWormTags(sim: Sim, k: number, slingActive = false): void {
    const L = this.L;
    const placed: Array<{ x: number; y: number }> = [];
    const tagScale = this.overviewOn || k < 0.78 ? 0.55 : 1;
    const cssMul = Math.max(1, Math.round(tagScale * L.dpr)) / Math.max(1, L.dpr);
    const lineGap = Math.max(10, Math.ceil(18 * cssMul));
    const topHudHalfW = Math.max(155, Math.round(205 * k));
    const topHudSafeY = this.posTop.y + Math.round(42 * k) + (this.overviewOn ? 22 : 22 + lineGap);

    for (let i = 0; i < MAX_WORMS_UI; i++) {
      const w = sim.worms[i];
      if (!w || !w.alive || (slingActive && w.id === sim.activeId)) {
        L.text.hide(`worm.name.${i}`);
        L.text.hide(`worm.hp.${i}`);
        continue;
      }
      const isAct = w.id === sim.activeId && sim.phase !== 'over';
      const bSc = w.bodyScale || 1;
      const headWorldY =
        w.y + (this.overviewOn ? (isAct ? 1.55 : 1.18) : isAct ? 2.02 : 1.48) * bSc;
      const p = worldToUi(V3(w.x, headWorldY, 0));
      if (p.z >= 1 || p.x < 10 || p.x > this.W - 10 || p.y < -12 || p.y > this.H - 12) {
        L.text.hide(`worm.name.${i}`);
        L.text.hide(`worm.hp.${i}`);
        continue;
      }

      const px = Math.max(58, Math.min(this.W - 58, p.x));
      const minTopY = this.overviewOn ? 22 : 18 + lineGap;
      let py = Math.max(minTopY, Math.min(this.H - 22, p.y));
      if (Math.abs(px - this.posTop.x) < topHudHalfW && py < topHudSafeY) {
        py = topHudSafeY;
      }
      const leftLabMaxX = this.posLab.x + Math.round(192 * k);
      const stageBottomY = this.posSpy.y + Math.round(28 * k) + (k < 0.78 ? 37 : 54);
      const leftLabSafeY = sim.stage
        ? stageBottomY + (this.overviewOn ? 16 : 16 + lineGap)
        : this.posLab.y + this.posLab.rowGap + (this.overviewOn ? 24 : 24 + lineGap);
      if (px < leftLabMaxX && py < leftLabSafeY) {
        py = leftLabSafeY;
      }

      const minBlockGap = this.overviewOn ? lineGap + 4 : lineGap * 2 + 4;
      const minHorizGap = this.overviewOn ? 78 : 58;
      for (const prev of placed) {
        if (Math.abs(py - prev.y) < minBlockGap && Math.abs(px - prev.x) < minHorizGap) {
          py = prev.y < topHudSafeY + minBlockGap ? prev.y + minBlockGap : prev.y - minBlockGap;
        }
      }
      placed.push({ x: px, y: py });

      const teamColor = w.team === 0 ? TXT_RED : TXT_BLUE;
      const fade = isAct && sim.charging ? 0.55 : isAct ? 1.0 : 0.88;
      const isSmash = sim.isRoastMode();
      const statStr = isSmash ? `${Math.round(w.smashPct)}%` : `${Math.max(0, Math.ceil(w.hp))}`;
      const statCol = isSmash
        ? w.smashPct >= 130
          ? TXT_DANGER
          : w.smashPct >= 65
            ? TXT_BRASS
            : teamColor
        : w.hp <= 25
          ? TXT_DANGER
          : teamColor;

      if (this.overviewOn) {
        label(L, `worm.name.${i}`, {
          text: `${w.name} ${statStr}`,
          x: px,
          y: py,
          pixScale: tagScale,
          color: isAct ? TXT_BRASS : statCol,
          align: 'center',
          alpha: fade,
        });
        L.text.hide(`worm.hp.${i}`);
      } else {
        label(L, `worm.name.${i}`, {
          text: w.name,
          x: px,
          y: py - lineGap,
          pixScale: tagScale,
          color: isAct ? TXT_BRASS : teamColor,
          align: 'center',
          alpha: fade,
        });
        label(L, `worm.hp.${i}`, {
          text: statStr,
          x: px,
          y: py,
          pixScale: tagScale,
          color: statCol,
          align: 'center',
          alpha: fade,
        });
      }
    }
  }

  hideAllText(): void {
    for (const key of STATIC_TEXT_KEYS) {
      this.L.text.hide(key);
    }
    for (let i = 0; i < MAX_WORMS_UI; i++) {
      this.L.text.hide(`worm.name.${i}`);
      this.L.text.hide(`worm.hp.${i}`);
    }
  }

  dispose(): void {
    this.hideAllText();
    for (const g of [
      this.topRig,
      this.spyRig,
      this.homeRig,
      this.labRig,
      this.stickRig,
      this.jumpRig,
      this.flipRig,
      this.fireRig,
      this.crateRig,
      this.optRig,
      this.rackRig,
      this.cardTrayRig,
    ]) {
      disposeUi(g);
    }
  }
}
