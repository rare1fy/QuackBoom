// 《逃离鸭科夫》级圆润 PBR 微缩玩偶角色建模与骨骼绑定：战术肥鸭帮（Duck） vs 村霸大鹅帮（Goose）
// 极致 Draw Call 与材质分离：每个骨骼合并为单个带逐顶点 aPbr(roughness, metalness) 的圆润网格：
// 丝绒羽毛 (rough=0.66)、高光溏心橘嘴/鹅头肉瘤 (0.24)、绿头野鸭金属光泽羽 (0.28/0.22)、烤漆钢盔 (0.34/0.44)、亮黄铜徽章 (0.20/0.88)。
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { glow } from '../look/toon';
import { createActorPbrMat, getSharedPbrMat, type ActorPbrMaterial } from '../look/pbr';
import type { Bone } from '../actors/rig';
import type { BirdKind, SpeciesId, WeaponId } from '../../core/worm/data';
import { buildWeaponMesh } from './weapons3d';

/** 动作位移基准单位（兼容旧版位移动画标度） */
export const WORM_CELL = 0.054;

export interface TeamPalette {
  skin: number;
  skinLight: number;
  skinRing: number;
  belly: number;
  bellyShade: number;
  blush: number;
  main: number;
  mainBright: number;
  mainDark: number;
  lens: number;
}

export const TEAM_PAL: [TeamPalette, TeamPalette] = [
  // Team 0: 战术肥鸭帮（暖琥珀橙红战术涂装）
  {
    skin: 0xfaf7ef,
    skinLight: 0xffffff,
    skinRing: 0xe6dfd0,
    belly: 0xfffdf6,
    bellyShade: 0xe8e0cf,
    blush: 0xff7a78,
    main: 0xe44b32,
    mainBright: 0xff6e4a,
    mainDark: 0x9e2b1b,
    lens: 0x62e8ff,
  },
  // Team 1: 村霸大鹅帮（冷钢钴蓝恶霸涂装）
  {
    skin: 0xf4f5f7,
    skinLight: 0xffffff,
    skinRing: 0xd6dce4,
    belly: 0xf8f9fb,
    bellyShade: 0xd8dfe8,
    blush: 0xf06b82,
    main: 0x2e7ee0,
    mainBright: 0x58a8ff,
    mainDark: 0x1b4f96,
    lens: 0xff9838,
  },
];

const BRASS = 0xdba638;
const BRASS_BRIGHT = 0xf8d464;
const LEATHER = 0x52331f;
const IRON_DARK = 0x262c36;
const OLIVE_HELM = 0x455f3b;
const OLIVE_DARK = 0x2f4428;
const BROW_COL = 0x2d1a12;

let sharedBrowWorldMat: THREE.Material | null = null;
let sharedBrowUiMat: THREE.Material | null = null;
let sharedPupilMat: THREE.MeshBasicMaterial | null = null;
let sharedArrowMat: THREE.Material | null = null;

function getBrowMat(isUi: boolean): THREE.Material {
  if (isUi) {
    if (!sharedBrowUiMat) {
      sharedBrowUiMat = new THREE.MeshStandardMaterial({
        color: BROW_COL,
        roughness: 0.45,
        metalness: 0.05,
      });
    }
    return sharedBrowUiMat;
  }
  if (!sharedBrowWorldMat) {
    sharedBrowWorldMat = new THREE.MeshStandardMaterial({
      color: BROW_COL,
      roughness: 0.42,
      metalness: 0.06,
    });
  }
  return sharedBrowWorldMat;
}

function getPupilMat(): THREE.Material {
  if (!sharedPupilMat) {
    sharedPupilMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  }
  return sharedPupilMat;
}

function getArrowMat(): THREE.Material {
  if (!sharedArrowMat) {
    sharedArrowMat = getSharedPbrMat({
      flatShading: true,
      envMapIntensity: 1.25,
      rimStrength: 0.35,
      defaultRoughness: 0.28,
      defaultMetalness: 0.65,
    });
  }
  return sharedArrowMat;
}

// ================================================================ 圆润 PBR 骨骼几何体雕塑器（0 方块锯齿，单骨骼 1 Draw Call）

interface SculptOpts {
  p?: [number, number, number];
  r?: [number, number, number];
  s?: [number, number, number] | number;
  color: number;
  topColor?: number;
  roughness?: number;
  metalness?: number;
}

class PbrSculptor {
  readonly bones: Record<string, Bone> = {};
  private buckets = new Map<Bone, THREE.BufferGeometry[]>();
  private _m4 = new THREE.Matrix4();
  private _pos = new THREE.Vector3();
  private _quat = new THREE.Quaternion();
  private _euler = new THREE.Euler();
  private _scl = new THREE.Vector3();
  private _c1 = new THREE.Color();
  private _c2 = new THREE.Color();

  bone(name: string, parent: THREE.Object3D, x = 0, y = 0, z = 0): Bone {
    const b = new THREE.Object3D() as Bone;
    b.name = name;
    b.position.set(x, y, z);
    parent.add(b);
    this.bones[name] = b;
    return b;
  }

  add(bone: Bone, srcGeo: THREE.BufferGeometry, o: SculptOpts): void {
    const g = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
    srcGeo.dispose();

    for (const k of Object.keys(g.attributes)) {
      if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    }

    const p = o.p ?? [0, 0, 0];
    const r = o.r ?? [0, 0, 0];
    const s = typeof o.s === 'number' ? [o.s, o.s, o.s] : (o.s ?? [1, 1, 1]);
    this._pos.set(p[0], p[1], p[2]);
    this._euler.set(r[0], r[1], r[2]);
    this._quat.setFromEuler(this._euler);
    this._scl.set(s[0], s[1], s[2]);
    this._m4.compose(this._pos, this._quat, this._scl);
    g.applyMatrix4(this._m4);

    if (!g.attributes.normal) {
      g.computeVertexNormals();
    } else {
      g.normalizeNormals();
    }

    const posA = g.attributes.position as THREE.BufferAttribute;
    const nrmA = g.attributes.normal as THREE.BufferAttribute;
    const n = posA.count;
    const rgb = new Float32Array(n * 3);
    const pbr = new Float32Array(n * 2);

    const rough = o.roughness ?? 0.64;
    const metal = o.metalness ?? 0.03;
    this._c1.setHex(o.color);
    this._c2.setHex(o.topColor ?? o.color);

    let minY = 1e9;
    let maxY = -1e9;
    if (o.topColor !== undefined) {
      for (let i = 0; i < n; i++) {
        const py = posA.getY(i);
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;
      }
    }
    const spanY = Math.max(0.005, maxY - minY);

    for (let i = 0; i < n; i++) {
      const ny = nrmA.getY(i);
      let cr = this._c1.r;
      let cg = this._c1.g;
      let cb = this._c1.b;
      if (o.topColor !== undefined) {
        const t = Math.max(0, Math.min(1, (posA.getY(i) - minY) / spanY));
        cr += (this._c2.r - cr) * t;
        cg += (this._c2.g - cg) * t;
        cb += (this._c2.b - cb) * t;
      }
      // 轻柔底部自身环境遮蔽（Self-AO），让圆肚子与下颌转折更立体饱满
      const ao = 0.92 + 0.1 * ny;
      rgb[i * 3] = cr * ao;
      rgb[i * 3 + 1] = cg * ao;
      rgb[i * 3 + 2] = cb * ao;

      pbr[i * 2] = rough;
      pbr[i * 2 + 1] = metal;
    }

    g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    g.setAttribute('aPbr', new THREE.BufferAttribute(pbr, 2));

    let list = this.buckets.get(bone);
    if (!list) {
      list = [];
      this.buckets.set(bone, list);
    }
    list.push(g);
  }

  /** 添加对称双侧圆润零件（翅膀、脚蹼、腮红、眼白、护目镜筒） */
  addSym(bone: Bone, makeGeo: () => THREE.BufferGeometry, o: SculptOpts): void {
    const p = o.p ?? [0, 0, 0];
    const r = o.r ?? [0, 0, 0];
    this.add(bone, makeGeo(), o);
    if (Math.abs(p[0]) > 1e-4) {
      this.add(bone, makeGeo(), {
        ...o,
        p: [-p[0], p[1], p[2]],
        r: [r[0], -r[1], -r[2]],
      });
    }
  }

  compile(mat: THREE.Material, castShadowBone?: Bone): THREE.Mesh[] {
    const meshes: THREE.Mesh[] = [];
    for (const [bone, list] of this.buckets) {
      if (list.length === 0) continue;
      const merged = mergeGeometries(list, false)!;
      for (const g of list) g.dispose();
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = castShadowBone ? bone === castShadowBone : true;
      mesh.receiveShadow = true;
      bone.add(mesh);
      meshes.push(mesh);
    }
    for (const b of Object.values(this.bones)) {
      b.rest = {
        p: b.position.clone(),
        r: b.rotation.clone(),
        s: b.scale.clone(),
      };
    }
    this.buckets.clear();
    return meshes;
  }
}

function mergeUnlitColoredParts(parts: Array<{ geo: THREE.BufferGeometry; color: number; mul?: number }>): THREE.BufferGeometry {
  const list: THREE.BufferGeometry[] = [];
  const c = new THREE.Color();
  for (const item of parts) {
    const g = item.geo.index ? item.geo.toNonIndexed() : item.geo.clone();
    item.geo.dispose();
    for (const k of Object.keys(g.attributes)) {
      if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    const n = g.attributes.position.count;
    const rgb = new Float32Array(n * 3);
    c.setHex(item.color).multiplyScalar(item.mul ?? 1);
    for (let i = 0; i < n; i++) {
      rgb[i * 3] = c.r;
      rgb[i * 3 + 1] = c.g;
      rgb[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    list.push(g);
  }
  const merged = mergeGeometries(list, false)!;
  for (const g of list) g.dispose();
  merged.computeBoundingSphere();
  return merged;
}

export interface WormRig {
  species: SpeciesId;
  bird: BirdKind;
  veggieCurved: boolean;
  root: THREE.Group;
  turnGroup: THREE.Group;
  bones: Record<string, Bone>;
  meshes: THREE.Mesh[];
  solidMat: ActorPbrMaterial;
  pupilHomeY: number;
  pupilHomeZ: number;
  browL: THREE.Object3D;
  browR: THREE.Object3D;
  pupilL: THREE.Group;
  pupilR: THREE.Group;
  syncFace(): void;
  jetpackGroup: THREE.Group;
  jetFlameL: THREE.Mesh;
  jetFlameR: THREE.Mesh;
  aimPivot: THREE.Group;
  weaponHolder: THREE.Group;
  arrowMarker: THREE.Group;
  dispose(): void;
}

interface HeadMountSpec {
  headBone: Bone;
  eyeLocalY: number;
  eyeLocalZ: number;
  eyeSpanX: number;
  pupilR: number;
  browY: number;
  browW: number;
  jetZ: number;
  arrowTopY: number;
}

/** 为肥鸭或大鹅头部戴上《逃离鸭科夫》风圆润 PBR 战术装备（军绿烤漆钢盔 / 黄铜护目镜 / 特攻头带 / 皇冠大檐帽） */
function addDuckovHeadgear(
  sc: PbrSculptor,
  head: Bone,
  hat: number,
  topY: number,
  headR: number,
  pal: TeamPalette,
  isBoss: boolean,
  tuftCol: number
): void {
  if (isBoss) {
    // 守关鹅王专属：黑金重装统帅冠盔 + 亮黄铜三叉皇冠尖刺
    sc.add(head, new THREE.SphereGeometry(headR * 1.12, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), {
      p: [0, topY - headR * 0.36, -0.01],
      s: [1.05, 0.92, 1.08],
      color: IRON_DARK,
      roughness: 0.28,
      metalness: 0.78,
    });
    sc.add(head, new THREE.TorusGeometry(headR * 1.08, 0.022, 8, 20), {
      p: [0, topY - headR * 0.24, -0.01],
      r: [Math.PI / 2 + 0.08, 0, 0],
      color: BRASS_BRIGHT,
      roughness: 0.18,
      metalness: 0.92,
    });
    for (const ang of [-0.55, 0, 0.55]) {
      sc.add(head, new THREE.ConeGeometry(0.036, 0.11, 7), {
        p: [Math.sin(ang) * headR * 0.78, topY + headR * 0.52, Math.cos(ang) * headR * 0.68],
        r: [0.16, 0, -ang * 0.4],
        color: BRASS_BRIGHT,
        roughness: 0.16,
        metalness: 0.94,
      });
    }
    // 红色宝石额章
    sc.add(head, new THREE.OctahedronGeometry(0.034, 1), {
      p: [0, topY + headR * 0.15, headR * 1.06],
      color: 0xff2f24,
      roughness: 0.15,
      metalness: 0.25,
    });
    return;
  }

  const hIdx = ((hat % 4) + 4) % 4;
  if (hIdx === 0) {
    // 经典《逃离鸭科夫》军绿/队色圆拱战术钢盔 + 皮革下巴带 + 黄铜五角徽章
    const helmCol = pal === TEAM_PAL[0] ? OLIVE_HELM : pal.mainDark;
    const helmTop = pal === TEAM_PAL[0] ? 0x5c7c4e : pal.main;
    sc.add(head, new THREE.SphereGeometry(headR * 1.12, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), {
      p: [0, topY - headR * 0.36, -0.015],
      r: [-0.1, 0, 0],
      s: [1.06, 0.9, 1.1],
      color: helmCol,
      topColor: helmTop,
      roughness: 0.34,
      metalness: 0.44,
    });
    // 钢盔卷边护沿
    sc.add(head, new THREE.TorusGeometry(headR * 1.12, 0.02, 8, 20), {
      p: [0, topY - headR * 0.32, -0.015],
      r: [Math.PI / 2 - 0.1, 0, 0],
      s: [1.04, 1.08, 1],
      color: pal === TEAM_PAL[0] ? OLIVE_DARK : IRON_DARK,
      roughness: 0.38,
      metalness: 0.55,
    });
    // 队色战术弹力绑带与正前亮黄铜盾章
    sc.add(head, new THREE.TorusGeometry(headR * 1.08, 0.016, 7, 18), {
      p: [0, topY - headR * 0.14, -0.01],
      r: [Math.PI / 2 - 0.1, 0, 0],
      color: pal.main,
      roughness: 0.58,
      metalness: 0.08,
    });
    sc.add(head, new THREE.CylinderGeometry(0.032, 0.032, 0.018, 8), {
      p: [0, topY - headR * 0.08, headR * 1.08],
      r: [Math.PI / 2, 0, 0],
      color: BRASS_BRIGHT,
      roughness: 0.2,
      metalness: 0.9,
    });
    sc.addSym(head, () => new THREE.CapsuleGeometry(0.011, 0.08, 4, 6), {
      p: [headR * 0.95, topY - headR * 0.58, 0.01],
      color: LEATHER,
      roughness: 0.62,
      metalness: 0.05,
    });
  } else if (hIdx === 1) {
    // 蒸汽黄铜双筒飞行护目镜 + 皮革绑带 + 头顶翘呆毛
    sc.add(head, new THREE.TorusGeometry(headR * 0.98, 0.022, 8, 20), {
      p: [0, topY - headR * 0.16, 0],
      r: [Math.PI / 2 - 0.14, 0, 0],
      color: LEATHER,
      roughness: 0.58,
      metalness: 0.06,
    });
    sc.addSym(head, () => new THREE.CylinderGeometry(0.048, 0.048, 0.036, 12), {
      p: [headR * 0.44, topY - headR * 0.08, headR * 0.92],
      r: [Math.PI / 2 - 0.15, 0, 0],
      color: BRASS,
      roughness: 0.22,
      metalness: 0.88,
    });
    sc.addSym(head, () => new THREE.SphereGeometry(0.039, 12, 8), {
      p: [headR * 0.44, topY - headR * 0.07, headR * 1.04],
      s: [1, 1, 0.45],
      color: pal.lens,
      roughness: 0.12,
      metalness: 0.28,
    });
    // 翘呆毛
    sc.add(head, new THREE.ConeGeometry(0.032, 0.1, 7), {
      p: [0, topY + headR * 0.42, -0.01],
      r: [-0.28, 0, 0.12],
      color: tuftCol,
      roughness: 0.65,
      metalness: 0.02,
    });
  } else if (hIdx === 2) {
    // 特攻武道头带 + 亮铜护额片 + 后脑飘带结
    sc.add(head, new THREE.TorusGeometry(headR * 0.99, 0.028, 8, 20), {
      p: [0, topY - headR * 0.2, 0],
      r: [Math.PI / 2 - 0.06, 0, 0],
      color: pal.main,
      roughness: 0.62,
      metalness: 0.04,
    });
    sc.add(head, new THREE.BoxGeometry(0.095, 0.045, 0.02), {
      p: [0, topY - headR * 0.18, headR * 1.01],
      color: BRASS_BRIGHT,
      roughness: 0.22,
      metalness: 0.88,
    });
    sc.add(head, new THREE.SphereGeometry(0.032, 8, 6), {
      p: [0, topY - headR * 0.22, -headR * 1.02],
      color: pal.mainBright,
      roughness: 0.6,
      metalness: 0.04,
    });
  } else {
    // 战术军官大檐帽（黑亮漆皮帽檐 + 队色高帽冠 + 金帽徽）
    sc.add(head, new THREE.CylinderGeometry(headR * 0.94, headR * 0.9, 0.055, 16), {
      p: [0, topY + 0.01, 0],
      color: IRON_DARK,
      roughness: 0.3,
      metalness: 0.45,
    });
    sc.add(head, new THREE.CylinderGeometry(headR * 1.18, headR * 1.05, 0.09, 16), {
      p: [0, topY + 0.075, -0.01],
      r: [-0.08, 0, 0],
      color: pal.main,
      topColor: pal.mainBright,
      roughness: 0.5,
      metalness: 0.1,
    });
    // 前伸漆皮帽舌
    sc.add(head, new THREE.CylinderGeometry(headR * 0.88, headR * 0.88, 0.02, 14, 1, false, -Math.PI * 0.45, Math.PI * 0.9), {
      p: [0, topY - 0.01, headR * 0.46],
      r: [0.16, 0, 0],
      s: [1.0, 1, 0.78],
      color: 0x1a1e26,
      roughness: 0.18,
      metalness: 0.35,
    });
    sc.add(head, new THREE.OctahedronGeometry(0.028, 0), {
      p: [0, topY + 0.065, headR * 1.06],
      color: BRASS_BRIGHT,
      roughness: 0.2,
      metalness: 0.9,
    });
  }
}

/** ① 雕塑《逃离鸭科夫》风圆润战术肥鸭（雪球白鸭 / 奶黄小黄鸭 / 绿头野鸭 Mallard / 暖白特攻鸭） */
function sculptTacticalDuck(
  sc: PbrSculptor,
  turnGroup: THREE.Group,
  slot: number,
  hat: number,
  pal: TeamPalette,
  isBoss: boolean
): HeadMountSpec {
  const variant = ((slot % 4) + 4) % 4;
  // 0: 雪白肥鸭, 1: 尖叫小黄鸭, 2: 绿头猛男野鸭(Mallard), 3: 奶油滑铲鸭
  const isMallard = variant === 2;
  const isYellow = variant === 1;
  const bodyCol = isYellow ? 0xffd638 : isMallard ? 0xd8dde2 : variant === 3 ? 0xf7eed8 : 0xfaf8f2;
  const bodyTop = isYellow ? 0xffe875 : isMallard ? 0xeaf0f5 : 0xffffff;
  const chestCol = isMallard ? 0x8f4728 : isYellow ? 0xffe469 : 0xffffff;
  const headCol = isMallard ? 0x176e46 : bodyCol;
  const headTop = isMallard ? 0x269862 : bodyTop;
  const headRough = isMallard ? 0.28 : isYellow ? 0.46 : 0.64;
  const headMetal = isMallard ? 0.24 : 0.03;
  const bodyRough = isYellow ? 0.46 : 0.66;

  const billTop = isYellow ? 0xff6e18 : 0xff8818;
  const billDark = 0xd9620c;
  const tongue = 0xff5478;

  const belly = sc.bone('belly', turnGroup, 0, 0.12, 0);
  const wings = sc.bone('wings', belly, 0, 0.18, -0.01);
  const head = sc.bone('head', belly, 0, 0.34, 0.03);
  const jaw = sc.bone('jaw', head, 0, 0.055, 0.11);

  // 1) 橘色宽鸭蹼大脚掌 + 短粗鸭腿
  sc.addSym(belly, () => new THREE.SphereGeometry(0.078, 12, 8), {
    p: [0.105, -0.095, 0.045],
    s: [0.95, 0.32, 1.38],
    color: billTop,
    roughness: 0.34,
    metalness: 0.04,
  });
  sc.addSym(belly, () => new THREE.CylinderGeometry(0.028, 0.034, 0.075, 8), {
    p: [0.105, -0.055, 0.01],
    color: billDark,
    roughness: 0.38,
    metalness: 0.04,
  });

  // 2) 圆滚梨形肥鸭肚腩 + 蓬松挺胸 + 上翘俏皮鸭屁股尾羽
  sc.add(belly, new THREE.SphereGeometry(0.215, 20, 15), {
    p: [0, 0.105, -0.01],
    s: [1.05, 0.96, 1.12],
    color: bodyCol,
    topColor: bodyTop,
    roughness: bodyRough,
    metalness: 0.02,
  });
  sc.add(belly, new THREE.SphereGeometry(0.165, 16, 12), {
    p: [0, 0.135, 0.085],
    s: [0.95, 0.92, 0.85],
    color: chestCol,
    roughness: bodyRough,
    metalness: 0.02,
  });
  if (isMallard) {
    // 绿头野鸭标志性的雪白颈环！
    sc.add(belly, new THREE.TorusGeometry(0.128, 0.022, 8, 18), {
      p: [0, 0.295, 0.025],
      r: [Math.PI / 2 - 0.12, 0, 0],
      color: 0xffffff,
      roughness: 0.55,
      metalness: 0.02,
    });
  }
  // 翘鸭尾（两簇上翘圆锥羽）
  sc.add(belly, new THREE.ConeGeometry(0.088, 0.19, 10), {
    p: [0, 0.17, -0.24],
    r: [-0.88, 0, 0],
    s: [1.1, 1, 0.72],
    color: bodyCol,
    topColor: bodyTop,
    roughness: bodyRough,
  });
  // 《逃离鸭科夫》战术斜挎背带 + 胸前亮黄铜快拆扣与小弹挂包
  sc.add(belly, new THREE.TorusGeometry(0.205, 0.022, 8, 20), {
    p: [0, 0.145, 0.0],
    r: [1.15, 0.42, 0],
    s: [1.04, 1.08, 0.92],
    color: LEATHER,
    roughness: 0.56,
    metalness: 0.06,
  });
  sc.add(belly, new THREE.BoxGeometry(0.068, 0.058, 0.032), {
    p: [0, 0.175, 0.225],
    r: [-0.15, 0, 0],
    color: BRASS_BRIGHT,
    roughness: 0.2,
    metalness: 0.88,
  });
  sc.addSym(belly, () => new THREE.BoxGeometry(0.052, 0.075, 0.065), {
    p: [0.195, 0.09, 0.06],
    r: [0, 0.25, -0.12],
    color: pal.mainDark,
    roughness: 0.48,
    metalness: 0.18,
  });

  // 3) 两侧圆润水滴状扑腾短鸭翅
  sc.addSym(wings, () => new THREE.SphereGeometry(0.115, 14, 10), {
    p: [0.225, -0.02, -0.02],
    r: [0.22, 0.12, -0.18],
    s: [0.38, 0.82, 1.28],
    color: bodyCol,
    topColor: bodyTop,
    roughness: bodyRough,
  });

  // 4) 圆润饱满大鸭头 + 溏心半光泽宽扁橘鸭嘴 + 双白眼球 + 粉腮红
  const headR = 0.168;
  sc.add(head, new THREE.SphereGeometry(headR, 20, 15), {
    p: [0, 0.115, 0],
    s: [1.04, 0.98, 1.02],
    color: headCol,
    topColor: headTop,
    roughness: headRough,
    metalness: headMetal,
  });
  // 宽扁圆润上鸭嘴（光泽搪胶橘）
  sc.add(head, new THREE.SphereGeometry(0.105, 16, 12), {
    p: [0, 0.082, 0.175],
    r: [0.06, 0, 0],
    s: [1.08, 0.38, 1.22],
    color: billTop,
    topColor: 0xffa53b,
    roughness: 0.24,
    metalness: 0.05,
  });
  sc.addSym(head, () => new THREE.SphereGeometry(0.013, 6, 5), {
    p: [0.032, 0.108, 0.215],
    color: billDark,
    roughness: 0.4,
  });
  // 腮红与圆润立体眼白
  sc.addSym(head, () => new THREE.SphereGeometry(0.032, 10, 8), {
    p: [0.125, 0.095, 0.115],
    s: [0.85, 0.58, 0.5],
    color: pal.blush,
    roughness: 0.6,
  });
  sc.addSym(head, () => new THREE.SphereGeometry(0.048, 14, 10), {
    p: [0.068, 0.148, 0.138],
    s: [0.92, 1.16, 0.58],
    color: 0xffffff,
    roughness: 0.16,
    metalness: 0.02,
  });

  addDuckovHeadgear(sc, head, hat, 0.255, headR, pal, isBoss, bodyTop);

  // 5) 可大张合的下半片扁鸭嘴 + 粉嫩小舌头
  sc.add(jaw, new THREE.SphereGeometry(0.092, 14, 10), {
    p: [0, 0.0, 0.065],
    s: [0.98, 0.28, 1.12],
    color: billDark,
    roughness: 0.28,
    metalness: 0.04,
  });
  sc.add(jaw, new THREE.SphereGeometry(0.058, 10, 8), {
    p: [0, 0.014, 0.058],
    s: [0.85, 0.22, 0.95],
    color: tongue,
    roughness: 0.32,
  });

  return {
    headBone: head,
    eyeLocalY: 0.148,
    eyeLocalZ: 0.162,
    eyeSpanX: 0.068,
    pupilR: 0.026,
    browY: 0.205,
    browW: 0.075,
    jetZ: -0.22,
    arrowTopY: 1.18,
  };
}

/** ② 雕塑村霸大鹅帮（可伸缩 S 型长弯鹅脖 `neck` + 高光大红鹅头肉瘤 + 潮汕狮头鹅/大白鹅配色） */
function sculptVillageGoose(
  sc: PbrSculptor,
  turnGroup: THREE.Group,
  slot: number,
  hat: number,
  pal: TeamPalette,
  isBoss: boolean
): HeadMountSpec {
  const variant = ((slot % 4) + 4) % 4;
  // 1 或灰面狮爷：潮汕狮头鹅灰褐羽 + 深褐后颈纹；其余：村口雪白恶霸大鹅
  const isLionGoose = variant === 1 || (isBoss && hat === 3 && slot === 1);
  const bodyCol = isLionGoose ? 0x91867b : 0xf9f9f6;
  const bodyTop = isLionGoose ? 0xa89c90 : 0xffffff;
  const neckFront = isLionGoose ? 0xebe3d5 : 0xfcfcfa;
  const neckBack = isLionGoose ? 0x4d3f35 : 0xe4e7ec;
  // 标志性鹅头肉瘤（红包村霸亮赤橙红，狮头鹅深琥珀黑红）
  const knobCol = isLionGoose ? 0xc83e18 : 0xf53d1b;
  const billCol = isLionGoose ? 0xd85c18 : 0xff7618;
  const billDark = 0xb8460b;
  const tongue = 0xff4668;

  const belly = sc.bone('belly', turnGroup, 0, 0.13, 0);
  const wings = sc.bone('wings', belly, 0, 0.21, -0.02);
  // 独立铰接 S 型长鹅脖！可向前低伏伸长哈气啄人！
  const neck = sc.bone('neck', belly, 0, 0.34, 0.055);
  const head = sc.bone('head', neck, 0, 0.245, 0.035);
  const jaw = sc.bone('jaw', head, 0, 0.04, 0.105);

  // 1) 强壮大鹅橘红脚蹼与长胫骨
  sc.addSym(belly, () => new THREE.SphereGeometry(0.086, 12, 8), {
    p: [0.11, -0.105, 0.045],
    s: [0.96, 0.32, 1.45],
    color: billCol,
    roughness: 0.34,
  });
  sc.addSym(belly, () => new THREE.CylinderGeometry(0.03, 0.036, 0.095, 8), {
    p: [0.11, -0.055, 0.01],
    color: billDark,
    roughness: 0.38,
  });

  // 2) 昂首挺胸的大鹅躯干 + 高翘尾羽 + 恶霸铆钉皮带/护肩
  sc.add(belly, new THREE.SphereGeometry(0.228, 20, 15), {
    p: [0, 0.125, -0.015],
    r: [-0.14, 0, 0],
    s: [1.02, 1.04, 1.18],
    color: bodyCol,
    topColor: bodyTop,
    roughness: 0.65,
    metalness: 0.02,
  });
  sc.add(belly, new THREE.SphereGeometry(0.175, 16, 12), {
    p: [0, 0.185, 0.09],
    s: [0.94, 0.98, 0.88],
    color: neckFront,
    roughness: 0.64,
  });
  sc.add(belly, new THREE.ConeGeometry(0.095, 0.22, 10), {
    p: [0, 0.205, -0.265],
    r: [-0.95, 0, 0],
    s: [1.08, 1, 0.75],
    color: bodyTop,
    roughness: 0.65,
  });
  // 村霸大鹅战术胸带与金属柳钉肩章
  sc.add(belly, new THREE.TorusGeometry(0.215, 0.024, 8, 20), {
    p: [0, 0.165, 0.0],
    r: [1.18, -0.38, 0],
    s: [1.02, 1.12, 0.94],
    color: IRON_DARK,
    roughness: 0.38,
    metalness: 0.62,
  });
  sc.add(belly, new THREE.OctahedronGeometry(0.044, 1), {
    p: [0, 0.205, 0.238],
    color: isBoss ? BRASS_BRIGHT : pal.mainBright,
    roughness: 0.22,
    metalness: 0.85,
  });

  // 3) 宽阔有力的大鹅双翼（可威胁性展开扇动）
  sc.addSym(wings, () => new THREE.SphereGeometry(0.135, 14, 10), {
    p: [0.235, -0.01, -0.03],
    r: [0.18, 0.14, -0.2],
    s: [0.36, 0.88, 1.42],
    color: bodyCol,
    topColor: bodyTop,
    roughness: 0.64,
  });

  // 4) 标志性 S 型修长弯鹅脖（3 段平滑渐变圆柱胶囊体贴合）
  sc.add(neck, new THREE.CapsuleGeometry(0.078, 0.11, 6, 14), {
    p: [0, 0.055, 0.005],
    r: [0.18, 0, 0],
    color: neckFront,
    roughness: 0.64,
  });
  sc.add(neck, new THREE.CapsuleGeometry(0.068, 0.12, 6, 14), {
    p: [0, 0.165, 0.022],
    r: [-0.14, 0, 0],
    color: neckFront,
    roughness: 0.64,
  });
  if (isLionGoose) {
    // 狮头鹅后颈深褐鬃纹条
    sc.add(neck, new THREE.CapsuleGeometry(0.045, 0.2, 5, 10), {
      p: [0, 0.12, -0.042],
      r: [0.02, 0, 0],
      color: neckBack,
      roughness: 0.66,
    });
  }

  // 5) 凶悍鹅头 + 标志性高光大红/深橘「鹅头肉瘤」(Forehead Knob) + 锥长鹅喙
  const headR = 0.138;
  sc.add(head, new THREE.SphereGeometry(headR, 18, 14), {
    p: [0, 0.085, 0.0],
    s: [0.98, 0.98, 1.1],
    color: neckFront,
    topColor: isLionGoose ? neckBack : 0xffffff,
    roughness: 0.62,
  });
  // 大鹅灵魂特征：饱满油亮的前额大肉瘤（BOSS 鹅肉瘤更大更威猛！）
  const knobR = isBoss ? 0.072 : 0.056;
  sc.add(head, new THREE.SphereGeometry(knobR, 14, 12), {
    p: [0, 0.142, 0.125],
    s: [1.08, 0.96, 0.95],
    color: knobCol,
    topColor: 0xff6b3d,
    roughness: 0.2,
    metalness: 0.08,
  });
  // 修长锥形上鹅嘴（比鸭嘴更厚更尖更有攻击感）
  sc.add(head, new THREE.ConeGeometry(0.078, 0.21, 14), {
    p: [0, 0.068, 0.195],
    r: [Math.PI / 2 + 0.08, 0, 0],
    s: [1.05, 1.0, 0.56],
    color: billCol,
    topColor: 0xff9c38,
    roughness: 0.24,
    metalness: 0.05,
  });
  // 立体眼白
  sc.addSym(head, () => new THREE.SphereGeometry(0.043, 14, 10), {
    p: [0.064, 0.112, 0.108],
    s: [0.88, 1.12, 0.58],
    color: 0xffffff,
    roughness: 0.16,
  });

  addDuckovHeadgear(sc, head, hat, 0.205, headR, pal, isBoss, neckFront);

  // 6) 下鹅喙 + 哈气红舌（伸脖冲锋时大张嘴哈气！）
  sc.add(jaw, new THREE.ConeGeometry(0.064, 0.18, 12), {
    p: [0, -0.004, 0.082],
    r: [Math.PI / 2 + 0.1, 0, 0],
    s: [0.95, 1.0, 0.42],
    color: billDark,
    roughness: 0.28,
  });
  sc.add(jaw, new THREE.SphereGeometry(0.044, 10, 8), {
    p: [0, 0.01, 0.065],
    s: [0.75, 0.22, 1.1],
    color: tongue,
    roughness: 0.3,
  });

  return {
    headBone: head,
    eyeLocalY: 0.112,
    eyeLocalZ: 0.132,
    eyeSpanX: 0.064,
    pupilR: 0.023,
    browY: 0.162,
    browW: 0.076,
    jetZ: -0.23,
    arrowTopY: 1.36,
  };
}

/** 构建单只肥鸭或大鹅的完整 PBR 骨骼装备演员（同时支持主战场与 3D 营地/结算 UI 展示） */
export function buildWormRig(
  team: 0 | 1,
  hat: number,
  opts?: {
    ui?: boolean;
    weapon?: WeaponId | null;
    species?: SpeciesId;
    bird?: BirdKind;
    slot?: number;
    isBoss?: boolean;
  }
): WormRig {
  const isUi = !!opts?.ui;
  const species: SpeciesId = opts?.species ?? 'duck';
  const bird: BirdKind =
    opts?.bird ??
    (species === 'goose'
      ? team === 0
        ? 'goose'
        : 'duck'
      : team === 0
        ? 'duck'
        : 'goose');
  const slot = opts?.slot ?? (hat % 4);
  const isBoss = !!opts?.isBoss;
  const pal = TEAM_PAL[team];

  const disposables: Array<{ dispose(): void }> = [];
  const solidMat = createActorPbrMat(isUi);
  disposables.push(solidMat);

  const root = new THREE.Group();
  root.name = `bird_rig_${bird}_${team}`;

  const turnGroup = new THREE.Group();
  turnGroup.name = 'turn_group';
  turnGroup.rotation.y = 1.15;
  root.add(turnGroup);

  const sc = new PbrSculptor();
  const mount =
    bird === 'goose'
      ? sculptVillageGoose(sc, turnGroup, slot, hat, pal, isBoss)
      : sculptTacticalDuck(sc, turnGroup, slot, hat, pal, isBoss);

  const bellyBone = sc.bones.belly;
  const meshes = sc.compile(solidMat, isUi ? undefined : bellyBone);
  for (const m of meshes) {
    if (isUi) m.castShadow = false;
    disposables.push(m.geometry);
  }

  // ---------------------------------------------------------------- 双黑亮瞳孔 + 双点灵魂高光（合并为 1 个 Mesh = 1 Draw Call）
  const pupilMat = getPupilMat();
  const pupilGroup = new THREE.Group();
  pupilGroup.position.set(0, mount.eyeLocalY, mount.eyeLocalZ);

  const pr = mount.pupilR;
  const sx = mount.eyeSpanX;
  const pupilParts: Array<{ geo: THREE.BufferGeometry; color: number; mul?: number }> = [];
  for (const side of [-1, 1] as const) {
    const ox = side * sx;
    const pBall = new THREE.SphereGeometry(pr, 10, 8);
    pBall.scale(0.92, 1.14, 0.52);
    pBall.translate(ox, 0, 0);
    pupilParts.push({ geo: pBall, color: 0x10131a });

    const hiBig = new THREE.SphereGeometry(pr * 0.42, 7, 6);
    hiBig.scale(1, 1, 0.45);
    hiBig.translate(ox + pr * 0.34, pr * 0.38, pr * 0.45);
    pupilParts.push({ geo: hiBig, color: 0xffffff, mul: 1.25 });

    const hiSmall = new THREE.SphereGeometry(pr * 0.22, 6, 5);
    hiSmall.scale(1, 1, 0.45);
    hiSmall.translate(ox - pr * 0.28, -pr * 0.28, pr * 0.44);
    pupilParts.push({ geo: hiSmall, color: 0xdff4ff, mul: 1.1 });
  }
  const mergedPupilGeo = mergeUnlitColoredParts(pupilParts);
  disposables.push(mergedPupilGeo);
  const pupilMesh = new THREE.Mesh(mergedPupilGeo, pupilMat);
  pupilGroup.add(pupilMesh);
  mount.headBone.add(pupilGroup);

  const pupilRDummy = new THREE.Group();

  // ---------------------------------------------------------------- 可动立体双粗眉（单 InstancedMesh(2) = 1 Draw Call）
  const browGeo = new THREE.CapsuleGeometry(0.014, mount.browW * 0.72, 4, 8);
  browGeo.rotateZ(Math.PI / 2);
  disposables.push(browGeo);
  const browInst = new THREE.InstancedMesh(browGeo, getBrowMat(isUi), 2);
  browInst.frustumCulled = false;
  mount.headBone.add(browInst);

  const browL = new THREE.Object3D();
  const browR = new THREE.Object3D();
  const browPivotL = new THREE.Object3D();
  const browPivotR = new THREE.Object3D();
  browPivotL.position.set(sx * 1.02, mount.browY, mount.eyeLocalZ + 0.012);
  browPivotR.position.set(-sx * 1.02, mount.browY, mount.eyeLocalZ + 0.012);
  // 大鹅天生自带倒八字村霸凶眉底角，肥鸭带憨萌微扬眉
  if (bird === 'goose') {
    browPivotL.rotation.z = -0.22;
    browPivotR.rotation.z = 0.22;
  }
  browPivotL.add(browL);
  browPivotR.add(browR);
  mount.headBone.add(browPivotL, browPivotR);

  const _bm4 = new THREE.Matrix4();
  const _bq = new THREE.Quaternion();
  const _bs = new THREE.Vector3(1, 1, 1);
  const _bp = new THREE.Vector3();
  const syncFace = () => {
    _bp.copy(browPivotL.position).add(browL.position);
    _bq.setFromEuler(
      new THREE.Euler(
        browL.rotation.x,
        browL.rotation.y,
        browPivotL.rotation.z + browL.rotation.z
      )
    );
    _bm4.compose(_bp, _bq, _bs);
    browInst.setMatrixAt(0, _bm4);

    _bp.copy(browPivotR.position).add(browR.position);
    _bq.setFromEuler(
      new THREE.Euler(
        browR.rotation.x,
        browR.rotation.y,
        browPivotR.rotation.z + browR.rotation.z
      )
    );
    _bm4.compose(_bp, _bq, _bs);
    browInst.setMatrixAt(1, _bm4);
    browInst.instanceMatrix.needsUpdate = true;
  };
  syncFace();

  // ---------------------------------------------------------------- 背部双联 PBR 喷火背囊 + 双喷口烈焰
  const jetpackGroup = new THREE.Group();
  jetpackGroup.name = 'jetpack_back';
  jetpackGroup.position.set(0, 0.16, mount.jetZ);
  jetpackGroup.visible = false;

  const jetMesh = buildWeaponMesh('jetpack', { ui: isUi });
  jetMesh.scale.setScalar(0.86);
  jetpackGroup.add(jetMesh);

  const flameGeo = new THREE.ConeGeometry(0.068, 0.28, 7);
  flameGeo.rotateX(Math.PI);
  flameGeo.translate(0, -0.14, 0);
  const flameMat = glow(0xff9426, 2.2);
  disposables.push(flameGeo, flameMat);

  const jetFlameL = new THREE.Mesh(flameGeo, flameMat);
  jetFlameL.position.set(0.095, -0.18, 0);
  const jetFlameR = new THREE.Mesh(flameGeo, flameMat);
  jetFlameR.position.set(-0.095, -0.18, 0);
  jetpackGroup.add(jetFlameL, jetFlameR);
  bellyBone.add(jetpackGroup);

  // ---------------------------------------------------------------- 身侧前景武器俯仰支点
  const aimPivot = new THREE.Group();
  aimPivot.name = 'aim_pivot';
  aimPivot.position.set(0.11, 0.36, 0.24);
  root.add(aimPivot);

  const weaponHolder = new THREE.Group();
  weaponHolder.name = 'weapon_holder';
  aimPivot.add(weaponHolder);

  if (opts?.weapon && opts.weapon !== 'jetpack') {
    const wm = buildWeaponMesh(opts.weapon, { ui: isUi });
    weaponHolder.add(wm);
  } else if (opts?.weapon === 'jetpack') {
    jetpackGroup.visible = true;
  }

  // ---------------------------------------------------------------- 头顶悬浮 PBR 金属队色指示箭头
  const arrowMarker = new THREE.Group();
  arrowMarker.name = 'active_arrow';
  arrowMarker.position.set(0, mount.arrowTopY, 0);
  arrowMarker.visible = false;

  const coneGeo = new THREE.ConeGeometry(0.14, 0.22, 6);
  coneGeo.rotateX(Math.PI);
  const ringGeo = new THREE.CylinderGeometry(0.155, 0.155, 0.045, 6);
  ringGeo.translate(0, 0.115, 0);
  const arrowGeo = mergeUnlitColoredParts([
    { geo: coneGeo, color: pal.mainBright },
    { geo: ringGeo, color: BRASS_BRIGHT },
  ]);
  disposables.push(arrowGeo);

  const arrowMesh = new THREE.Mesh(arrowGeo, getArrowMat());
  arrowMarker.add(arrowMesh);
  root.add(arrowMarker);

  return {
    species,
    bird,
    veggieCurved: false,
    root,
    turnGroup,
    bones: sc.bones,
    meshes,
    solidMat,
    pupilHomeY: mount.eyeLocalY,
    pupilHomeZ: mount.eyeLocalZ,
    browL,
    browR,
    pupilL: pupilGroup,
    pupilR: pupilRDummy,
    syncFace,
    jetpackGroup,
    jetFlameL,
    jetFlameR,
    aimPivot,
    weaponHolder,
    arrowMarker,
    dispose() {
      root.parent?.remove(root);
      for (const d of disposables) d.dispose();
    },
  };
}

/** 构建用于 3D UI 展台（结算纪念台 / 营地主界面）的圆润 PBR 鹅鸭微缩模型标本 */
export function buildWormSpecimen(
  team: 0 | 1,
  hat: number,
  weapon: WeaponId | null = 'bazooka',
  species: SpeciesId = 'duck',
  opts?: { bird?: BirdKind; slot?: number; isBoss?: boolean }
): THREE.Group {
  const rig = buildWormRig(team, hat, {
    ui: true,
    weapon,
    species,
    bird: opts?.bird,
    slot: opts?.slot,
    isBoss: opts?.isBoss,
  });
  rig.turnGroup.rotation.y = 0.22;
  rig.aimPivot.position.set(0.16, 0.34, 0.22);
  rig.aimPivot.rotation.set(0, 0.1, 0.22);
  return rig.root;
}
