// 《嘎嘎乱炸》鹅鸭 + 原版经典炮虫 3D 倒角体素模型并排陈列检阅台（Gallery3D）
// 把重塑后的全 4 款 PBR 倒角体素肥鸭 + 初代经典炮虫基准参照 + 全 5 款村霸大鹅（含狮头鹅与皇冠 Boss）同台微距陈列，支持鼠标拖拽 360° 旋转与多视角切换。
import * as THREE from 'three';
import type { BirdKind, SpeciesId, WeaponId } from '../../core/worm/data';
import { scene, V3 } from '../engine/world';
import { getSharedPbrMat } from '../look/pbr';
import { worldToUi, type UiLayer } from '../ui3d/layer';
import { Spring } from '../ui3d/vox';
import {
  BAKELITE,
  BRASS,
  BRASS_BRIGHT,
  BRASS_DARK,
  PINE_MID,
  PINE_WARM,
  TEAM_BLUE,
  TEAM_RED,
  TXT_BLUE,
  TXT_BRASS,
  TXT_CREAM,
  TXT_MUTED,
  TXT_RED,
  WALNUT,
  buildBlocks,
  crateBoxBlocks,
  disposeUi,
  label,
  mount,
  uiGroup,
} from './uiKit';
import { buildWormRig, type WormRig } from './wormBody';

export const GALLERY_ORIGIN = new THREE.Vector3(0, 36.0, 0);

interface LineupEntry {
  key: string;
  title: string;
  sub: string;
  team: 0 | 1;
  species?: SpeciesId;
  bird: BirdKind;
  slot: number;
  hat: number;
  isBoss?: boolean;
  scale?: number;
  weapon: WeaponId | null;
  x: number;
  y: number;
  z: number;
}

const LINEUP_SPECS: LineupEntry[] = [
  // 上排：战术肥鸭帮（全 4 款 PBR 倒角体素肥鸭） + 右侧 ⑤ 原版经典炮虫基准参照
  {
    key: 'd0',
    title: '① 雪球肚滑（肥鸭）',
    sub: '倒角体素白羽 · 军绿盔 · 火箭筒',
    team: 0,
    bird: 'duck',
    slot: 0,
    hat: 0,
    weapon: 'bazooka',
    x: -2.36,
    y: 36.4,
    z: -0.1,
  },
  {
    key: 'd1',
    title: '② 尖叫小黄（肥鸭）',
    sub: '搪胶黄体素 · 黄铜护目镜 · 香蕉弹',
    team: 0,
    bird: 'duck',
    slot: 1,
    hat: 1,
    weapon: 'banana',
    x: -1.18,
    y: 36.4,
    z: -0.1,
  },
  {
    key: 'd2',
    title: '③ 绿头猛男（绿头野鸭）',
    sub: '翠绿金属头白环 · 头带 · 双管猎枪',
    team: 0,
    bird: 'duck',
    slot: 2,
    hat: 2,
    weapon: 'shotgun',
    x: 0.0,
    y: 36.4,
    z: -0.1,
  },
  {
    key: 'd3',
    title: '④ 铁锅墩墩（壮汉鸭）',
    sub: '奶油暖体素 · 军官大檐帽 · 棒球棍',
    team: 0,
    bird: 'duck',
    slot: 3,
    hat: 3,
    weapon: 'bat',
    x: 1.18,
    y: 36.4,
    z: -0.1,
  },
  {
    key: 'w0',
    title: '⑤ 原版炮虫（基准参照）',
    sub: '初代 0.054m 倒角体素 · 方盒眉眼',
    team: 0,
    species: 'worm',
    bird: 'duck',
    slot: 0,
    hat: 0,
    weapon: 'grenade',
    x: 2.36,
    y: 36.4,
    z: -0.1,
  },

  // 下排：村霸大鹅帮（全 5 款大块面 PBR 倒角体素大鹅：一体长鹅颈 + 单颗红额瘤 + 经典方齿金冠 Boss）
  {
    key: 'g0',
    title: '⑥ 村口白霸（大白鹅）',
    sub: '一体修长鹅颈+单颗红瘤 · 钴蓝盔 · 手雷',
    team: 1,
    bird: 'goose',
    slot: 0,
    hat: 0,
    weapon: 'grenade',
    x: -2.36,
    y: 34.54,
    z: 0.14,
  },
  {
    key: 'g1',
    title: '⑦ 铁嘴护院（护院鹅）',
    sub: '一体修长鹅颈+单颗红瘤 · 头带 · 雷管',
    team: 1,
    bird: 'goose',
    slot: 2,
    hat: 2,
    weapon: 'dynamite',
    x: -1.18,
    y: 34.54,
    z: 0.14,
  },
  {
    key: 'g2',
    title: '⑧ 潮汕狮头鹅（灰褐鹅）',
    sub: '灰褐船身+齐平深鬃颈 · 护目镜 · 信标',
    team: 1,
    bird: 'goose',
    slot: 1,
    hat: 1,
    weapon: 'airstrike',
    x: 0.0,
    y: 34.54,
    z: 0.14,
  },
  {
    key: 'g3',
    title: '⑨ BOSS·红包村霸',
    sub: '巨型体素白鹅王 · 整块红瘤 · 方齿金冠',
    team: 1,
    bird: 'goose',
    slot: 0,
    hat: 0,
    isBoss: true,
    scale: 1.15,
    weapon: null,
    x: 1.18,
    y: 34.54,
    z: 0.14,
  },
  {
    key: 'g4',
    title: '⑩ BOSS·吞天鹅皇',
    sub: '巨型狮头鹅皇 · 整块琥珀瘤 · 方齿金冠',
    team: 1,
    bird: 'goose',
    slot: 1,
    hat: 3,
    isBoss: true,
    scale: 1.18,
    weapon: null,
    x: 2.36,
    y: 34.54,
    z: 0.14,
  },
];

const VIEW_PRESETS: Array<{ name: string; yaw: number | null }> = [
  { name: '视角：3/4 斜侧视', yaw: 0.56 },
  { name: '视角：90° 纯正侧视', yaw: 1.48 },
  { name: '视角：正前视', yaw: 0.0 },
  { name: '视角：360° 自动慢转', yaw: null },
];

export class WormGallery {
  on = false;
  yaw = 0.56;
  presetIdx = 0;

  readonly worldRoot = new THREE.Group();
  private items: Array<{ spec: LineupEntry; rig: WormRig; holder: THREE.Group; pad: THREE.Mesh }> = [];
  private stageMeshes: THREE.Mesh[] = [];

  private backRig: THREE.Group;
  private backCap = new THREE.Group();
  private viewRig: THREE.Group;
  private viewCap = new THREE.Group();
  private backSp = new Spring(300, 18);
  private viewSp = new Spring(300, 18);

  private W = 1280;
  private H = 720;
  private k = 1;
  private posBack = { x: 480, y: 650, r: 44 };
  private posView = { x: 800, y: 650, r: 54 };

  private dragging = false;
  private dragPid = -1;
  private dragLastX = 0;

  constructor(
    private L: UiLayer,
    private onClose: () => void,
  ) {
    this.worldRoot.name = 'worm_gallery_stage';
    this.worldRoot.visible = false;
    scene.add(this.worldRoot);

    this.buildWorldStage();

    this.backRig = uiGroup(L);
    this.backRig.add(
      buildBlocks([
        ...crateBoxBlocks(86, 54, 14, { slats: 2, frameW: 4.5, cornerArm: 10 }),
        [0, 0, 66, 36, 2.0, 3, BAKELITE],
      ]),
    );
    this.backCap.position.set(0, 0, 6.2);
    this.backCap.add(
      buildBlocks([
        [0, 0, 56, 28, 0, 5.5, TEAM_RED],
        [-3, 0, 14, 7, 3.2, 3, BRASS_BRIGHT],
        [-11, 0, 6, 15, 3.2, 3, BRASS_BRIGHT],
      ]),
    );
    this.backRig.add(this.backCap);
    this.backRig.visible = false;

    this.viewRig = uiGroup(L);
    this.viewRig.add(
      buildBlocks([
        ...crateBoxBlocks(116, 54, 14, { slats: 2, frameW: 4.5, cornerArm: 10 }),
        [0, 0, 94, 36, 2.0, 3, BAKELITE],
      ]),
    );
    this.viewCap.position.set(0, 0, 6.2);
    this.viewCap.add(
      buildBlocks(
        [[0, 0, 84, 28, 0, 5.5, TEAM_BLUE]],
        [{ x: 0, y: 0, z: 3.4, rFront: 8.5, rBack: 8.5, depth: 3.2, color: BRASS_BRIGHT }],
      ),
    );
    this.viewRig.add(this.viewCap);
    this.viewRig.visible = false;

    this.layout(this.W, this.H);
  }

  private buildWorldStage(): void {
    const woodMat = getSharedPbrMat({
      envMapIntensity: 0.68,
      rimStrength: 0.12,
      defaultRoughness: 0.56,
      defaultMetalness: 0.06,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: BRASS,
      roughness: 0.24,
      metalness: 0.85,
      envMapIntensity: 0.85,
    });
    const darkWalnutMat = new THREE.MeshStandardMaterial({
      color: WALNUT,
      roughness: 0.58,
      metalness: 0.05,
      envMapIntensity: 0.6,
    });
    const warmPineMat = new THREE.MeshStandardMaterial({
      color: PINE_WARM,
      roughness: 0.52,
      metalness: 0.05,
      envMapIntensity: 0.65,
    });
    const backdropMat = new THREE.MeshStandardMaterial({
      color: 0x1b2b3d,
      roughness: 0.78,
      metalness: 0.08,
      envMapIntensity: 0.4,
    });

    // 深色微缩摄影棚背景挡板（衬托倒角体素边角 AO、黄铜高光与体素武器统一质感）
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(6.9, 3.85, 0.18), backdropMat);
    backWall.position.set(0, 35.92, -0.78);
    backWall.receiveShadow = true;
    this.worldRoot.add(backWall);
    this.stageMeshes.push(backWall);

    const frameTop = new THREE.Mesh(new THREE.BoxGeometry(7.02, 0.1, 0.28), brassMat);
    frameTop.position.set(0, 37.84, -0.74);
    const frameBot = new THREE.Mesh(new THREE.BoxGeometry(7.02, 0.12, 0.95), darkWalnutMat);
    frameBot.position.set(0, 34.04, -0.2);
    this.worldRoot.add(frameTop, frameBot);
    this.stageMeshes.push(frameTop, frameBot);

    // 上下双层等宽胡桃木体素陈列长台（上排 5 席 + 下排 5 席）
    for (const [sy, sz, sw] of [
      [36.32, -0.1, 6.08],
      [34.46, 0.14, 6.08],
    ] as const) {
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(sw, 0.11, 0.78), darkWalnutMat);
      shelf.position.set(0, sy, sz);
      shelf.receiveShadow = true;
      const trim = new THREE.Mesh(new THREE.BoxGeometry(sw + 0.04, 0.032, 0.81), brassMat);
      trim.position.set(0, sy + 0.045, sz);
      const topPlank = new THREE.Mesh(new THREE.BoxGeometry(sw - 0.08, 0.025, 0.72), warmPineMat);
      topPlank.position.set(0, sy + 0.062, sz);
      topPlank.receiveShadow = true;
      this.worldRoot.add(shelf, trim, topPlank);
      this.stageMeshes.push(shelf, trim, topPlank);
    }

    // 逐个实例化全部 10 款倒角体素角色标本（方台黄铜底座与体素美学完全统一）
    const padGeo = new THREE.BoxGeometry(0.62, 0.052, 0.62);
    for (const spec of LINEUP_SPECS) {
      const pad = new THREE.Mesh(padGeo, brassMat);
      pad.position.set(spec.x, spec.y - 0.008, spec.z);
      pad.receiveShadow = true;
      this.worldRoot.add(pad);

      const holder = new THREE.Group();
      holder.position.set(spec.x, spec.y + 0.018, spec.z);
      const sc = spec.scale ?? 1;
      holder.scale.setScalar(sc);

      const rig = buildWormRig(spec.team, spec.hat, {
        ui: false,
        species: spec.species ?? 'duck',
        bird: spec.bird,
        slot: spec.slot,
        isBoss: spec.isBoss,
        weapon: spec.weapon,
      });
      // 武器挂架并入旋转组外侧展示位：随角色 360° 旋转且绝不遮挡体素五官与肚腩
      rig.turnGroup.add(rig.aimPivot);
      rig.aimPivot.position.set(-0.27, 0.25, 0.14);
      rig.aimPivot.rotation.set(0, -1.15, 0.22);
      rig.aimPivot.scale.setScalar(0.72);
      rig.turnGroup.rotation.y = this.yaw;
      holder.add(rig.root);
      this.worldRoot.add(holder);

      this.items.push({ spec, rig, holder, pad });
    }
    void woodMat;
    void PINE_MID;
    void BRASS_DARK;
  }

  open(customYaw?: number): void {
    this.on = true;
    this.worldRoot.visible = true;
    this.backRig.visible = true;
    this.viewRig.visible = true;
    if (customYaw !== undefined) {
      this.yaw = customYaw;
      this.presetIdx = 0;
    }
  }

  hide(): void {
    this.on = false;
    this.dragging = false;
    this.dragPid = -1;
    this.worldRoot.visible = false;
    this.backRig.visible = false;
    this.viewRig.visible = false;
    this.hideAllText();
  }

  setYaw(rad: number): void {
    this.yaw = rad;
    let bestIdx = 0;
    let bestDiff = 1e9;
    for (let i = 0; i < VIEW_PRESETS.length; i++) {
      const py = VIEW_PRESETS[i].yaw;
      if (py !== null) {
        const d = Math.abs(py - rad);
        if (d < bestDiff) {
          bestDiff = d;
          bestIdx = i;
        }
      }
    }
    this.presetIdx = bestIdx;
    for (const it of this.items) {
      it.rig.turnGroup.rotation.y = this.yaw;
    }
  }

  hideAllText(): void {
    this.L.text.hide('gal.head');
    this.L.text.hide('gal.tip');
    this.L.text.hide('gal.back');
    this.L.text.hide('gal.view');
    for (const it of this.items) {
      this.L.text.hide(`gal.t.${it.spec.key}`);
      this.L.text.hide(`gal.s.${it.spec.key}`);
    }
  }

  layout(w: number, h: number): void {
    this.W = Math.max(320, w);
    this.H = Math.max(240, h);
    const k = Math.max(0.55, Math.min(1.04, Math.min(this.H / 640, this.W / 1120)));
    this.k = k;
    const botY = Math.min(Math.round(this.H - 54 * k), this.H - 42);
    this.posBack = { x: Math.round(this.W * 0.37), y: botY, r: Math.max(34, 46 * k) };
    this.posView = { x: Math.round(this.W * 0.63), y: botY, r: Math.max(42, 58 * k) };
  }

  pointer(type: string, id: number, x: number, y: number): boolean {
    if (!this.on) return false;

    if (type === 'up' || type === 'cancel') {
      if (id === this.dragPid) {
        this.dragging = false;
        this.dragPid = -1;
      }
      return true;
    }

    if (type === 'down') {
      if (Math.hypot(x - this.posBack.x, y - this.posBack.y) <= this.posBack.r) {
        this.backSp.kick(14);
        this.onClose();
        return true;
      }
      if (Math.hypot(x - this.posView.x, y - this.posView.y) <= this.posView.r) {
        this.viewSp.kick(14);
        this.presetIdx = (this.presetIdx + 1) % VIEW_PRESETS.length;
        const p = VIEW_PRESETS[this.presetIdx];
        if (p.yaw !== null) this.yaw = p.yaw;
        return true;
      }
      this.dragging = true;
      this.dragPid = id;
      this.dragLastX = x;
      return true;
    }

    if (type === 'move' && this.dragging && id === this.dragPid) {
      const dx = x - this.dragLastX;
      this.dragLastX = x;
      this.yaw += dx * 0.012;
      return true;
    }

    return true;
  }

  draw(dt: number, time: number): void {
    if (!this.on) return;
    const L = this.L;
    const k = this.k;
    const smallTxt = k < 0.78 ? 0.55 : 1;

    const preset = VIEW_PRESETS[this.presetIdx];
    if (!this.dragging && preset.yaw === null) {
      this.yaw += dt * 0.85;
    }

    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      it.rig.turnGroup.rotation.y = this.yaw;
      const br = Math.sin(time * 2.4 + i * 0.7) * 0.018;
      it.rig.turnGroup.scale.set(1 - br * 0.5, 1 + br, 1 - br * 0.5);

      const p = worldToUi(V3(it.spec.x, it.spec.y - 0.14, it.spec.z + 0.35));
      if (p.z < 1) {
        const titleCol =
          it.spec.species === 'worm' ? TXT_BRASS : it.spec.team === 0 ? TXT_RED : TXT_BLUE;
        label(L, `gal.t.${it.spec.key}`, {
          text: it.spec.title,
          x: p.x,
          y: p.y,
          pixScale: smallTxt,
          color: titleCol,
          align: 'center',
        });
        label(L, `gal.s.${it.spec.key}`, {
          text: it.spec.sub,
          x: p.x,
          y: p.y + (smallTxt < 1 ? 11 : 17),
          pixScale: smallTxt < 1 ? 0.55 : 0.75,
          color: TXT_CREAM,
          align: 'center',
        });
      }
    }

    label(L, 'gal.head', {
      text: 'PBR 倒角体素全角色陈列（上排：4款战术肥鸭+⑤原版炮虫参照 · 下排：5款村霸大鹅）',
      x: this.W / 2,
      y: Math.max(22, Math.round(28 * k)),
      pixScale: k >= 0.88 ? 1.5 : 1,
      color: TXT_BRASS,
      align: 'center',
    });
    label(L, 'gal.tip', {
      text: '统一采用初代炮虫 0.054m 倒角体素块 + 四级边角 AO + 鸭科夫 PBR 物理材质 · 按住鼠标左右拖拽 360° 检阅',
      x: this.W / 2,
      y: Math.max(44, Math.round(54 * k)),
      pixScale: smallTxt,
      color: TXT_MUTED,
      align: 'center',
    });

    const bDep = Math.max(0, Math.min(1.2, this.backSp.step(0, dt)));
    mount(L, this.backRig, this.posBack.x, this.posBack.y, k * 0.88, 5);
    this.backCap.position.z = 6.2 - bDep * 4.0;
    label(L, 'gal.back', {
      text: '回营地',
      x: this.posBack.x,
      y: this.posBack.y + Math.round(28 * k) + 11,
      pixScale: smallTxt,
      color: TXT_CREAM,
      align: 'center',
    });

    const vDep = Math.max(0, Math.min(1.2, this.viewSp.step(0, dt)));
    mount(L, this.viewRig, this.posView.x, this.posView.y, k * 0.9, 5);
    this.viewCap.position.z = 6.2 - vDep * 4.0;
    label(L, 'gal.view', {
      text: preset.name,
      x: this.posView.x,
      y: this.posView.y + Math.round(28 * k) + 11,
      pixScale: smallTxt,
      color: TXT_BRASS,
      align: 'center',
    });
  }

  dispose(): void {
    this.hideAllText();
    for (const it of this.items) it.rig.dispose();
    disposeUi(this.backRig);
    disposeUi(this.viewRig);
    this.worldRoot.removeFromParent();
  }
}
