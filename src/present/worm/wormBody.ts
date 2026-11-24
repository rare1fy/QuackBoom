// 四套贱萌角色 3D 建模与骨骼绑定（战术肥鸭 / 暴躁果蔬 / 肥海豹崽 / 经典炮虫）
// 极致 Draw Call 优化：双白眼并入 head 几何体、双瞳孔+高光合并单网格、双粗眉合为单 InstancedMesh(2)、仅主躯干 belly 投射阴影（每角色仅 <= 6 个网格）。
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { VoxChar, voxToon } from '../look/voxkit';
import { toon, glow } from '../look/toon';
import type { Bone } from '../actors/rig';
import type { SpeciesId, WeaponId } from '../../core/worm/data';
import { buildWeaponMesh } from './weapons3d';

/** 角色单体素格边长（米）：整角高约 0.88m，宽约 0.46m */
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
  // 0: 赤盔队（炽烈赤红橙护具）
  {
    skin: 0xf4a394,
    skinLight: 0xf9bcb0,
    skinRing: 0xdf8678,
    belly: 0xfde0d2,
    bellyShade: 0xeec2b0,
    blush: 0xf26d6d,
    main: 0xe64533,
    mainBright: 0xff684b,
    mainDark: 0xa8291d,
    lens: 0xff9638,
  },
  // 1: 苍镜队（苍青钴蓝护具）
  {
    skin: 0xefa7b4,
    skinLight: 0xf7c2cc,
    skinRing: 0xd78998,
    belly: 0xfce3e8,
    bellyShade: 0xeac4cd,
    blush: 0xed7690,
    main: 0x3292eb,
    mainBright: 0x5cb8ff,
    mainDark: 0x1e5ea8,
    lens: 0x62e8ff,
  },
];

const BRASS = 0xdba83e;
const BRASS_BRIGHT = 0xf6cf62;
const LEATHER = 0x4d311e;
const IRON_DARK = 0x242932;
const BROW_COL = 0x361f16;

let sharedBrowUiMat: THREE.MeshLambertMaterial | null = null;
let sharedPupilUnlitMat: THREE.MeshBasicMaterial | null = null;
let sharedArrowToonMat: THREE.MeshToonMaterial | null = null;

function getBrowMat(isUi: boolean): THREE.Material {
  if (isUi) {
    if (!sharedBrowUiMat) sharedBrowUiMat = new THREE.MeshLambertMaterial({ color: BROW_COL });
    return sharedBrowUiMat;
  }
  return toon(BROW_COL, { rim: 0.2, self: 0.08 });
}

function getPupilMat(): THREE.Material {
  if (!sharedPupilUnlitMat) {
    sharedPupilUnlitMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  }
  return sharedPupilUnlitMat;
}

function getArrowMat(): THREE.Material {
  if (!sharedArrowToonMat) {
    sharedArrowToonMat = toon(0xffffff, { vertexColors: true, flat: true, rim: 0.45, self: 0.26 });
  }
  return sharedArrowToonMat;
}

/** 将多个带独立颜色的几何体统一转换为非索引顶点色几何体并合并为单个 BufferGeometry */
function mergeColoredParts(parts: Array<{ geo: THREE.BufferGeometry; color: number; mul?: number }>): THREE.BufferGeometry {
  const list: THREE.BufferGeometry[] = [];
  const c = new THREE.Color();
  for (const item of parts) {
    const g = item.geo.index ? item.geo.toNonIndexed() : item.geo.clone();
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

/** 将附加索引 BoxGeometry（如双白眼球）直接并入 VoxChar 生成的部件 BufferGeometry（0 额外 Draw Call） */
function appendBoxesIntoVoxGeo(baseGeo: THREE.BufferGeometry, boxes: THREE.BufferGeometry[], hexColor: number): void {
  const posAttr = baseGeo.getAttribute('position') as THREE.BufferAttribute;
  const normAttr = baseGeo.getAttribute('normal') as THREE.BufferAttribute;
  const colAttr = baseGeo.getAttribute('color') as THREE.BufferAttribute;
  const voxAttr = baseGeo.getAttribute('aVox') as THREE.BufferAttribute | undefined;
  const openAttr = baseGeo.getAttribute('aOpen') as THREE.BufferAttribute | undefined;
  const sizeAttr = baseGeo.getAttribute('aSize') as THREE.BufferAttribute | undefined;
  const baseIdx = baseGeo.getIndex();
  if (!posAttr || !normAttr || !colAttr || !baseIdx) return;

  let extraVerts = 0;
  let extraIndices = 0;
  for (const b of boxes) {
    extraVerts += b.attributes.position.count;
    extraIndices += b.index ? b.index.count : 0;
  }

  const baseVerts = posAttr.count;
  const totalVerts = baseVerts + extraVerts;
  const newPos = new Float32Array(totalVerts * 3);
  const newNorm = new Float32Array(totalVerts * 3);
  const newCol = new Float32Array(totalVerts * 3);
  newPos.set(posAttr.array as Float32Array);
  newNorm.set(normAttr.array as Float32Array);
  newCol.set(colAttr.array as Float32Array);

  const newVox = voxAttr ? new Float32Array(totalVerts * 2) : null;
  const newOpen = openAttr ? new Float32Array(totalVerts * 4) : null;
  const newSize = sizeAttr ? new Float32Array(totalVerts * 2) : null;
  if (newVox && voxAttr) newVox.set(voxAttr.array as Float32Array);
  if (newOpen && openAttr) newOpen.set(openAttr.array as Float32Array);
  if (newSize && sizeAttr) newSize.set(sizeAttr.array as Float32Array);

  const newIdx = new Uint16Array(baseIdx.count + extraIndices);
  newIdx.set(baseIdx.array as ArrayLike<number>);

  const col = new THREE.Color(hexColor);
  let vOff = baseVerts;
  let iOff = baseIdx.count;

  for (const b of boxes) {
    const bp = b.attributes.position.array as Float32Array;
    const bn = b.attributes.normal.array as Float32Array;
    const vc = b.attributes.position.count;
    newPos.set(bp, vOff * 3);
    newNorm.set(bn, vOff * 3);
    for (let i = 0; i < vc; i++) {
      const ny = bn[i * 3 + 1];
      const shade = ny < -0.5 ? 0.88 : ny > 0.5 ? 1.03 : 0.98;
      newCol[(vOff + i) * 3] = col.r * shade;
      newCol[(vOff + i) * 3 + 1] = col.g * shade;
      newCol[(vOff + i) * 3 + 2] = col.b * shade;
      if (newVox) {
        newVox[(vOff + i) * 2] = 0.5;
        newVox[(vOff + i) * 2 + 1] = 0.5;
      }
      if (newSize) {
        newSize[(vOff + i) * 2] = 1;
        newSize[(vOff + i) * 2 + 1] = 1;
      }
    }
    if (b.index) {
      const bi = b.index.array;
      for (let j = 0; j < bi.length; j++) {
        newIdx[iOff + j] = bi[j] + vOff;
      }
      iOff += bi.length;
    }
    vOff += vc;
  }

  baseGeo.setAttribute('position', new THREE.BufferAttribute(newPos, 3));
  baseGeo.setAttribute('normal', new THREE.BufferAttribute(newNorm, 3));
  baseGeo.setAttribute('color', new THREE.BufferAttribute(newCol, 3));
  if (newVox) baseGeo.setAttribute('aVox', new THREE.BufferAttribute(newVox, 2));
  if (newOpen) baseGeo.setAttribute('aOpen', new THREE.BufferAttribute(newOpen, 4));
  if (newSize) baseGeo.setAttribute('aSize', new THREE.BufferAttribute(newSize, 2));
  baseGeo.setIndex(new THREE.BufferAttribute(newIdx, 1));
  baseGeo.computeBoundingSphere();
}

export interface WormRig {
  species: SpeciesId;
  /** 果蔬物种下区分「弯长条尺蠖型（辣椒/豆荚/香蕉）」与「圆滚滚瓜型（番茄/洋葱/大蒜/茄子）」 */
  veggieCurved: boolean;
  root: THREE.Group;
  /** 身体转向节点（负责左右朝向与后空翻/被击飞/滚瓜旋转） */
  turnGroup: THREE.Group;
  bones: Record<string, Bone>;
  meshes: THREE.Mesh[];
  solidMat: THREE.Material;
  /** 眼部初始局部坐标（供各物种精准对齐瞳孔） */
  pupilHomeY: number;
  pupilHomeZ: number;
  /** 灵动表情部件（browL/browR 驱动单 InstancedMesh 双眉，pupilL 控制合并后的双瞳+高光） */
  browL: THREE.Object3D;
  browR: THREE.Object3D;
  pupilL: THREE.Group;
  pupilR: THREE.Group;
  syncFace(): void;
  /** 背部双联喷气背囊与双喷口火焰 */
  jetpackGroup: THREE.Group;
  jetFlameL: THREE.Mesh;
  jetFlameR: THREE.Mesh;
  /** 身侧前景武器俯仰支点 */
  aimPivot: THREE.Group;
  weaponHolder: THREE.Group;
  /** 当前行动角色头顶悬浮队色箭头 */
  arrowMarker: THREE.Group;
  dispose(): void;
}

interface EyeSpec {
  headPivotY: number;
  headPivotZ: number;
  eyeGridY: number;
  eyeGridZ: number;
  spanX: number;
  whiteW: number;
  whiteH: number;
  pupilW: number;
  pupilH: number;
  browYOff: number;
  jetZ: number;
}

/** 为头部叠加统一的 4 款鲜明队色战术头饰（适配鸭、海豹、炮虫） */
function addTacticalHat(v: VoxChar, hat: number, topY: number, pal: TeamPalette, tuftCol: number): void {
  if (hat === 0) {
    // 钢盔 + 亮铜队徽
    v.symBox(0, topY, -3, 3, topY + 1, 3, pal.mainDark);
    v.symBox(0, topY + 1, -3, 3, topY + 3, 2, pal.main);
    v.symBox(0, topY + 3, -2, 2, topY + 4, 1, pal.mainBright);
    v.symBox(0, topY + 1, 3, 0, topY + 2, 3, BRASS_BRIGHT);
    v.sym(3, topY - 2, 0, LEATHER);
    v.sym(3, topY - 1, 0, LEATHER);
  } else if (hat === 1) {
    // 黄铜双筒飞行护目镜 + 呆毛
    v.symBox(0, topY, -3, 3, topY + 1, 2, LEATHER);
    v.box(-3, topY, 2, -1, topY + 2, 3, BRASS);
    v.box(0, topY, 2, 2, topY + 2, 3, BRASS);
    v.box(-2, topY, 4, -2, topY + 1, 4, pal.lens, 1);
    v.box(1, topY, 4, 1, topY + 1, 4, pal.lens, 1);
    v.symBox(0, topY + 2, -1, 0, topY + 3, 0, tuftCol);
    v.set(0, topY + 4, 0, tuftCol);
  } else if (hat === 2) {
    // 队色特攻头带 + 铜额扣
    v.symBox(0, topY, -3, 3, topY + 1, 3, pal.main);
    v.symBox(0, topY + 2, -2, 2, topY + 2, 1, tuftCol);
    v.symBox(0, topY, 3, 1, topY + 1, 3, BRASS_BRIGHT);
    v.box(-2, topY - 1, -4, -1, topY + 1, -4, pal.mainBright);
    v.box(0, topY - 2, -4, 1, topY, -4, pal.mainDark);
  } else {
    // 海军大檐军官帽
    v.symBox(0, topY, 2, 2, topY, 4, IRON_DARK);
    v.symBox(0, topY + 1, -2, 2, topY + 1, 3, BRASS);
    v.symBox(0, topY + 2, -3, 3, topY + 3, 3, pal.main);
    v.symBox(0, topY + 4, -2, 2, topY + 4, 2, pal.mainBright);
    v.symBox(0, topY + 2, 3, 0, topY + 3, 3, BRASS_BRIGHT);
  }
}

/** ① 战术肥鸭帮（雪白肥鸭 / 奶黄小黄鸭 + 橘色大扁嘴可张合露粉舌 + 两侧扑腾短翅 + 翘鸭尾 + 橘色鸭蹼） */
function populateDuckVox(v: VoxChar, hat: number, slot: number, pal: TeamPalette): EyeSpec {
  const isYellow = slot === 1 || slot === 3;
  const feather = isYellow ? 0xffdc4a : 0xfaf8f0;
  const featherHi = isYellow ? 0xffea85 : 0xffffff;
  const featherShade = isYellow ? 0xe6b522 : 0xdfd9cb;
  const billTop = 0xff881c;
  const billDark = 0xd9650b;
  const tongue = 0xff4f72;

  v.bone('belly', 'root', 0, 2.0, 0);
  v.bone('wings', 'belly', 0, 3.8, -0.2);
  v.bone('head', 'belly', 0, 6.4, 0.3);
  v.bone('jaw', 'head', 0, 7.7, 2.2);

  // 圆滚肥鸭肚 + 翘起的鸭屁股尾羽 + 两只橘色大鸭蹼脚掌 + 队色战术胸带
  v.part('belly');
  v.symBox(2, 0, 0, 3, 0, 3, billTop);
  v.symBox(1, 0, 1, 2, 0, 3, billTop);
  v.symBox(2, 1, 0, 2, 1, 1, billDark);
  v.symBox(0, 1, -3, 3, 5, 2, feather);
  v.symBox(0, 2, 2, 2, 5, 3, featherHi);
  v.symBox(0, 1, -4, 2, 3, -3, featherShade);
  // 上翘肥鸭尾
  v.symBox(0, 3, -5, 2, 4, -4, feather);
  v.symBox(0, 4, -6, 1, 6, -5, featherHi);
  // 队色斜挎战术背带与亮铜扣
  v.symBox(0, 5, -2, 3, 5, 2, pal.main);
  v.symBox(0, 5, 3, 1, 5, 3, BRASS_BRIGHT);

  // 两侧圆短肥鸭翅（可拍打张开）
  v.part('wings');
  v.symBox(3, 2, -2, 4, 5, 1, featherShade);
  v.symBox(4, 3, -3, 4, 4, 0, feather);

  // 圆鸭头 + 上半片宽扁橘色鸭嘴 + 鼻孔 + 腮红 + 战术帽
  v.part('head');
  v.symBox(0, 6, -2, 2, 11, 2, feather);
  v.symBox(3, 7, -1, 3, 10, 1, feather);
  v.symBox(0, 7, -3, 1, 10, -3, featherShade);
  v.symBox(2, 8, 2, 3, 8, 2, pal.blush);
  // 上鸭嘴（宽扁前伸）
  v.symBox(0, 8, 2, 2, 8, 5, billTop);
  v.symBox(0, 9, 2, 1, 9, 4, billTop);
  v.sym(1, 9, 4, billDark);
  addTacticalHat(v, hat, 11, pal, featherHi);

  // 下半片橘色鸭嘴 + 亮粉舌头（受惊/蓄力/挨炸时大张嘴「嘎！」）
  v.part('jaw');
  v.symBox(0, 7, 2, 2, 7, 5, billDark);
  v.symBox(0, 7, 3, 1, 7, 4, tongue);

  return {
    headPivotY: 6.4,
    headPivotZ: 0.3,
    eyeGridY: 9.7,
    eyeGridZ: 2.45,
    spanX: 1.15,
    whiteW: 1.7,
    whiteH: 2.35,
    pupilW: 0.92,
    pupilH: 1.25,
    browYOff: 1.45,
    jetZ: -3.8,
  };
}

/** ② 暴躁果蔬帮（槽 0,2 = 弯长条尺蠖拱背蠕动[朝天椒/青豆荚/香蕉]；槽 1,3 = 圆滚Q弹滚瓜[番茄/洋葱/大蒜/茄子]） */
function populateVeggieVox(
  v: VoxChar,
  team: 0 | 1,
  hat: number,
  slot: number,
  pal: TeamPalette
): { eye: EyeSpec; curved: boolean } {
  const leaf = 0x3ea832;
  const leafBright = 0x67d44c;
  const stemDark = 0x286e22;

  // A. 弯长条尺蠖蠕动型（slot 0: 朝天红辣椒；slot 2: 青豆荚[赤队] / 剥皮黄香蕉[苍队]）
  if (slot === 0 || slot === 2) {
    const isChili = slot === 0;
    const isBanana = slot === 2 && team === 1;
    const bodyCol = isChili ? 0xe6291f : isBanana ? 0xf5cb2c : 0x4cc23c;
    const bodyHi = isChili ? 0xff5942 : isBanana ? 0xffe469 : 0x7be362;
    const bodyDark = isChili ? 0xa81611 : isBanana ? 0xc99c14 : 0x318f26;

    v.bone('tail', 'root', 0, 1.4, -2.2);
    v.bone('belly', 'root', 0, 2.0, 0);
    v.bone('head', 'belly', 0, 6.2, 0.2);

    // 弯翘果尾尖端
    v.part('tail');
    v.symBox(0, 0, -4, 1, 2, -2, bodyCol);
    v.symBox(0, 1, -6, 1, 3, -4, bodyDark);
    v.symBox(0, 3, -7, 0, 5, -6, isBanana ? stemDark : bodyHi);

    // 中段弯弧果身（豆荚肚皮鼓出三颗饱满圆青豆；香蕉带奶油果肉）
    v.part('belly');
    v.symBox(0, 0, -2, 2, 1, 2, bodyDark);
    v.symBox(0, 1, -2, 2, 6, 2, bodyCol);
    v.symBox(0, 2, -3, 1, 5, -2, bodyDark);
    if (!isChili && !isBanana) {
      // 弯月青豆荚胸前鼓出圆豆粒
      v.symBox(0, 1, 2, 1, 2, 3, 0x9ef578);
      v.symBox(0, 3, 2, 1, 4, 3, 0x9ef578);
      v.symBox(0, 5, 2, 1, 5, 3, 0x9ef578);
    } else {
      v.symBox(0, 2, 2, 1, 5, 3, bodyHi);
    }
    // 队色战术腰封与铜扣
    v.symBox(0, 5, -2, 2, 5, 2, pal.main);
    v.symBox(0, 5, 3, 0, 5, 3, BRASS_BRIGHT);

    // 上段果肩 + 绿萼片弯梗 / 剥开香蕉皮顶
    v.part('head');
    v.symBox(0, 6, -2, 2, 11, 2, isBanana ? 0xfff3ba : bodyCol);
    v.symBox(2, 7, -1, 2, 10, 1, bodyHi);
    if (isBanana) {
      // 向下翻卷的三瓣黄香蕉皮 + 队色头箍
      v.symBox(2, 6, -1, 3, 8, 1, bodyCol);
      v.symBox(0, 6, -3, 1, 8, -2, bodyDark);
      v.symBox(0, 11, -1, 1, 12, 1, 0xfff7cf);
      v.set(0, 13, 0, stemDark);
      v.symBox(0, 10, -2, 2, 10, 2, pal.main);
    } else {
      // 辣椒 / 豆荚翠绿五爪果蒂萼片 + 弯曲高果梗 + 队色额带
      v.symBox(0, 11, -2, 2, 12, 2, leaf);
      v.symBox(2, 11, -1, 3, 11, 1, leafBright);
      v.symBox(0, 11, 2, 1, 11, 3, leafBright);
      v.symBox(0, 12, -1, 1, 14, 0, stemDark);
      v.box(0, 14, -2, 1, 15, -1, leaf);
      v.symBox(0, 10, -2, 2, 10, 2, pal.main);
      v.set(0, 10, 3, BRASS_BRIGHT);
    }

    return {
      curved: true,
      eye: {
        headPivotY: 6.2,
        headPivotZ: 0.2,
        eyeGridY: 8.8,
        eyeGridZ: 2.35,
        spanX: 0.98,
        whiteW: 1.6,
        whiteH: 2.45,
        pupilW: 0.88,
        pupilH: 1.25,
        browYOff: 1.5,
        jetZ: -3.4,
      },
    };
  }

  // B. 圆滚滚瓜型（slot 1: 大红番茄[赤] / 紫洋葱[苍]；slot 3: 紫皮独头蒜[赤] / 胖紫茄子[苍]）
  const kind = slot === 1 ? (team === 0 ? 'tomato' : 'onion') : team === 0 ? 'garlic' : 'eggplant';
  const bodyCol =
    kind === 'tomato'
      ? 0xf03526
      : kind === 'onion'
        ? 0xb53c8e
        : kind === 'garlic'
          ? 0xf5efe2
          : 0x5d2882;
  const bodyHi =
    kind === 'tomato'
      ? 0xff6247
      : kind === 'onion'
        ? 0xd966b4
        : kind === 'garlic'
          ? 0xffffff
          : 0x8242ad;
  const bodyRib =
    kind === 'tomato'
      ? 0xc41f14
      : kind === 'onion'
        ? 0x872366
        : kind === 'garlic'
          ? 0xcab6de
          : 0x3e1759;

  v.bone('tail', 'root', 0, 1.2, -2.5);
  v.bone('belly', 'root', 0, 2.0, 0);
  v.bone('head', 'belly', 0, 5.8, 0.1);

  v.part('tail');
  v.symBox(0, 0, -4, 1, 2, -3, kind === 'garlic' || kind === 'onion' ? 0xd9ccb2 : bodyRib);

  // 滚圆饱满的胖瓜果下半球 + 队色护腰圈
  v.part('belly');
  v.symBox(0, 0, -2, 2, 1, 2, bodyRib);
  v.symBox(0, 1, -3, 3, 6, 3, bodyCol);
  v.symBox(4, 2, -2, 4, 5, 2, bodyCol);
  v.symBox(2, 2, 3, 2, 5, 3, bodyHi);
  v.symBox(0, 1, 3, 0, 5, 3, bodyRib);
  v.symBox(0, 4, -3, 3, 4, 3, pal.main);
  v.symBox(0, 4, 4, 1, 4, 4, BRASS_BRIGHT);

  // 胖果上半球 + 顶部绿叶星冠 / 葱蒜青苗 + 护目镜/队徽
  v.part('head');
  v.symBox(0, 6, -3, 3, 10, 3, bodyCol);
  v.symBox(3, 6, -2, 4, 9, 2, bodyCol);
  v.symBox(0, 10, -2, 2, 11, 2, bodyHi);
  if (kind === 'tomato' || kind === 'eggplant') {
    // 大番茄 / 胖茄子顶部翠绿星形叶蒂
    v.symBox(0, 11, -3, 3, 11, 3, leaf);
    v.symBox(0, 12, -1, 1, 12, 1, leafBright);
    v.symBox(0, 12, 0, 0, 14, 0, stemDark);
  } else {
    // 紫洋葱 / 独头蒜冲天青蒜苗
    v.symBox(0, 11, -1, 1, 12, 1, bodyRib);
    v.symBox(0, 12, -1, 1, 14, 0, leaf);
    v.symBox(1, 14, -1, 2, 15, 0, leafBright);
  }
  if (hat === 1) {
    v.box(-3, 9, 3, -1, 10, 4, BRASS);
    v.box(1, 9, 3, 3, 10, 4, BRASS);
  }

  return {
    curved: false,
    eye: {
      headPivotY: 5.8,
      headPivotZ: 0.1,
      eyeGridY: 8.1,
      eyeGridZ: 3.35,
      spanX: 1.25,
      whiteW: 1.85,
      whiteH: 2.5,
      pupilW: 0.96,
      pupilH: 1.32,
      browYOff: 1.55,
      jetZ: -4.0,
    },
  };
}

/** ③ 肥海豹幼崽（糯米白海豹 / 斑点银灰海豹 + 花生白吻部胡须 + 两侧拍肚短鳍 + V型尾鳍 + 水手领巾） */
function populateSealVox(v: VoxChar, hat: number, slot: number, pal: TeamPalette): EyeSpec {
  const isGrey = slot === 1 || slot === 3;
  const fur = isGrey ? 0x9ba8b8 : 0xf6f3eb;
  const furHi = isGrey ? 0xe6ecf2 : 0xffffff;
  const furShade = isGrey ? 0x768394 : 0xddd7c8;
  const nose = 0x1e222b;

  v.bone('tail', 'root', 0, 1.2, -2.8);
  v.bone('belly', 'root', 0, 2.0, 0);
  v.bone('flippers', 'belly', 0, 2.6, 0.6);
  v.bone('head', 'belly', 0, 6.0, 0.3);

  // V 型双开叉肉感海豹尾鳍（待机与开心时向上翘成香蕉状）
  v.part('tail');
  v.symBox(0, 0, -5, 2, 2, -2, furShade);
  v.symBox(1, 1, -7, 3, 3, -5, fur);

  // 滚圆一身肥膘的糯米团大肚皮 + 队色水手领巾与铜铃铛
  v.part('belly');
  v.symBox(0, 0, -3, 3, 1, 3, furShade);
  v.symBox(0, 1, -3, 3, 5, 3, fur);
  v.symBox(4, 1, -2, 4, 4, 2, fur);
  v.symBox(0, 1, 3, 2, 5, 4, furHi);
  if (isGrey) {
    v.sym(3, 4, -2, furShade);
    v.sym(2, 3, -3, furShade);
  }
  // 队色水手领巾与胸前小铜铃
  v.symBox(0, 5, -3, 3, 5, 3, pal.main);
  v.symBox(0, 4, 4, 1, 5, 4, pal.mainBright);
  v.set(0, 4, 4, BRASS_BRIGHT);

  // 两侧短胖肉鳍（挨炸/受惊时啪啪狂拍自己大肚皮！）
  v.part('flippers');
  v.symBox(4, 1, 0, 5, 3, 3, furShade);
  v.symBox(4, 1, 2, 5, 2, 4, fur);

  // 圆滚幼崽头 + 白胖花生嘴套（ω）+ 黑鼻头 + 战术帽/头顶小黄鸭
  v.part('head');
  v.symBox(0, 6, -2, 3, 11, 2, fur);
  v.symBox(0, 7, -3, 2, 10, -3, furShade);
  v.symBox(2, 7, 2, 3, 8, 2, pal.blush);
  // 白胖花生吻部 ω 与小黑鼻头
  v.symBox(0, 6, 2, 2, 8, 4, 0xffffff);
  v.set(0, 8, 4, nose);
  v.sym(2, 7, 4, furShade);

  if (hat === 3) {
    // 槽位 3 海豹头顶趴一只超呆萌迷你小黄鸭 + 队色水手圈！
    v.symBox(0, 11, -2, 2, 11, 2, pal.main);
    v.symBox(0, 12, -1, 1, 13, 1, 0xffdc4a);
    v.symBox(0, 14, 0, 1, 15, 1, 0xffea85);
    v.set(0, 14, 2, 0xff881c);
  } else {
    addTacticalHat(v, hat, 11, pal, furHi);
  }

  return {
    headPivotY: 6.0,
    headPivotZ: 0.3,
    eyeGridY: 9.3,
    eyeGridZ: 2.55,
    spanX: 1.3,
    whiteW: 1.85,
    whiteH: 2.45,
    pupilW: 1.15,
    pupilH: 1.55,
    browYOff: 1.45,
    jetZ: -4.0,
  };
}

/** ④ 经典软萌炮虫（保留原版节肢软体小虫兵供横向手感对比） */
function populateWormVox(v: VoxChar, hat: number, pal: TeamPalette): EyeSpec {
  v.bone('tail', 'root', 0, 1.5, -2.0);
  v.bone('belly', 'root', 0, 2.0, 0);
  v.bone('head', 'belly', 0, 6.2, 0.2);
  if (hat === 2) {
    v.bone('bandTail', 'head', 0, 11.5, -3.0);
  }

  v.part('tail');
  v.symBox(0, 0, -4, 1, 1, -1, pal.skin);
  v.symBox(0, 1, -5, 1, 2, -3, pal.skinRing);
  v.symBox(0, 2, -6, 0, 4, -5, pal.skinLight);

  v.part('belly');
  v.symBox(0, 0, -2, 2, 1, 2, pal.skinRing);
  v.symBox(0, 1, -2, 2, 5, 2, pal.skin);
  v.symBox(3, 1, -1, 3, 4, 1, pal.skin);
  v.symBox(0, 1, -3, 1, 4, -3, pal.skinRing);
  v.symBox(0, 1, 2, 1, 4, 3, pal.belly);
  v.symBox(0, 2, 3, 1, 2, 3, pal.bellyShade);
  v.symBox(0, 5, -2, 2, 5, 2, pal.main);
  v.symBox(0, 5, 3, 0, 5, 3, BRASS_BRIGHT);
  v.symBox(3, 3, 0, 4, 4, 2, pal.skinLight);
  v.symBox(3, 4, 0, 3, 5, 1, pal.mainDark);

  v.part('head');
  v.symBox(0, 6, -2, 2, 12, 2, pal.skin);
  v.symBox(3, 7, -1, 3, 10, 1, pal.skin);
  v.symBox(0, 7, -3, 1, 11, -3, pal.skinRing);
  v.symBox(0, 6, 2, 1, 7, 3, pal.skinLight);
  v.symBox(2, 7, 2, 2, 8, 2, pal.blush);

  if (hat === 2) {
    v.symBox(0, 11, -3, 3, 12, 3, pal.main);
    v.symBox(0, 13, -2, 2, 13, 1, pal.skin);
    v.symBox(0, 11, 3, 1, 12, 3, BRASS_BRIGHT);
    v.part('bandTail');
    v.box(-2, 9, -5, -1, 11, -4, pal.main);
    v.box(-3, 7, -6, -2, 9, -5, pal.mainBright);
    v.box(0, 9, -5, 1, 11, -4, pal.mainDark);
    v.box(1, 8, -6, 2, 10, -5, pal.main);
  } else {
    addTacticalHat(v, hat, 11, pal, pal.skinLight);
  }

  return {
    headPivotY: 6.2,
    headPivotZ: 0.2,
    eyeGridY: 9.4,
    eyeGridZ: 2.55,
    spanX: 1.05,
    whiteW: 1.75,
    whiteH: 2.75,
    pupilW: 0.92,
    pupilH: 1.35,
    browYOff: 1.65,
    jetZ: -3.4,
  };
}

/** 构造一只完整可动骨骼的角色（支持 duck / veggie / seal / worm 四套贱萌物种） */
export function buildWormRig(
  team: 0 | 1,
  hatRaw: number,
  opts?: { ui?: boolean; species?: SpeciesId; slot?: number }
): WormRig {
  const isUi = !!opts?.ui;
  const species: SpeciesId = opts?.species ?? 'worm';
  const pal = TEAM_PAL[team] ?? TEAM_PAL[0];
  const hat = (((hatRaw | 0) % 4) + 4) % 4;
  const slot = (((opts?.slot ?? hat) | 0) % 4 + 4) % 4;
  const s = WORM_CELL;

  const v = new VoxChar(s);
  let eyeSpec: EyeSpec;
  let veggieCurved = false;

  if (species === 'duck') {
    eyeSpec = populateDuckVox(v, hat, slot, pal);
  } else if (species === 'veggie') {
    const res = populateVeggieVox(v, team, hat, slot, pal);
    eyeSpec = res.eye;
    veggieCurved = res.curved;
  } else if (species === 'seal') {
    eyeSpec = populateSealVox(v, hat, slot, pal);
  } else {
    eyeSpec = populateWormVox(v, hat, pal);
  }

  const built = v.build({
    jitter: 0,
    glow: 1.8,
    rim: 0.42,
    self: 0.12,
    edge: 0.14,
  });

  const solidMat = isUi
    ? new THREE.MeshLambertMaterial({ vertexColors: true })
    : voxToon({ rim: 0.42, self: 0.12, edge: 0.14 });
  const extraDisposables: Array<{ dispose(): void }> = [solidMat];

  // 仅主躯干 belly 投射阴影（脚下投影饱满，每角色仅耗 1 次阴影 Draw Call）
  for (const m of built.meshes) {
    m.material = solidMat;
    m.castShadow = !isUi && m.name === 'belly';
    m.receiveShadow = false;
  }
  if (isUi) {
    built.root.traverse(o => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = false;
        m.receiveShadow = false;
      }
    });
  }

  // ---------------------------------------------------------------- 双白眼直接并入 head 几何体（0 额外 Draw Call）+ 合并双黑瞳与高光
  const headBone = built.bones.head;
  const ey = (eyeSpec.eyeGridY - eyeSpec.headPivotY) * s;
  const ez = (eyeSpec.eyeGridZ - eyeSpec.headPivotZ) * s;

  const eyeLGeo = new THREE.BoxGeometry(eyeSpec.whiteW * s, eyeSpec.whiteH * s, 1.15 * s).translate(
    -eyeSpec.spanX * s,
    ey,
    ez
  );
  const eyeRGeo = new THREE.BoxGeometry(eyeSpec.whiteW * s, eyeSpec.whiteH * s, 1.15 * s).translate(
    eyeSpec.spanX * s,
    ey,
    ez
  );
  const headMesh = built.meshes.find(m => m.name === 'head');
  if (headMesh) {
    appendBoxesIntoVoxGeo(headMesh.geometry, [eyeLGeo, eyeRGeo], 0xfafcff);
  }
  eyeLGeo.dispose();
  eyeRGeo.dispose();

  // 双黑瞳孔 + 双白高光点合成为 1 个顶点色 Mesh（海豹给双倍水汪汪大高光！）
  const pxSpan = eyeSpec.spanX + 0.08;
  const pL = new THREE.BoxGeometry(eyeSpec.pupilW * s, eyeSpec.pupilH * s, 0.45 * s).translate(-pxSpan * s, 0, 0);
  const pR = new THREE.BoxGeometry(eyeSpec.pupilW * s, eyeSpec.pupilH * s, 0.45 * s).translate(pxSpan * s, 0, 0);
  const glintSz = (species === 'seal' ? 0.5 : 0.38) * s;
  const gL = new THREE.BoxGeometry(glintSz, glintSz, 0.54 * s).translate((-pxSpan + 0.18) * s, 0.32 * s, 0.06 * s);
  const gR = new THREE.BoxGeometry(glintSz, glintSz, 0.54 * s).translate((pxSpan + 0.18) * s, 0.32 * s, 0.06 * s);
  const pupilsMergedGeo = mergeColoredParts([
    { geo: pL, color: 0x141720 },
    { geo: pR, color: 0x141720 },
    { geo: gL, color: 0xffffff },
    { geo: gR, color: 0xffffff },
  ]);
  pL.dispose();
  pR.dispose();
  gL.dispose();
  gR.dispose();
  extraDisposables.push(pupilsMergedGeo);

  const pupilHomeY = ey - 0.1 * s;
  const pupilHomeZ = ez + 0.52 * s;
  const pupilL = new THREE.Group();
  pupilL.position.set(0, pupilHomeY, pupilHomeZ);
  const pupilsMesh = new THREE.Mesh(pupilsMergedGeo, getPupilMat());
  pupilsMesh.castShadow = false;
  pupilsMesh.receiveShadow = false;
  pupilL.add(pupilsMesh);
  headBone.add(pupilL);

  const pupilR = new THREE.Group();
  headBone.add(pupilR);

  // 左右独立可旋转粗眉合为单 InstancedMesh(2)，节省 8 次 Draw Call！
  const browGeo = new THREE.BoxGeometry(2.15 * s, 0.7 * s, 0.88 * s);
  extraDisposables.push(browGeo);
  const browMat = getBrowMat(isUi);
  const browsInstanced = new THREE.InstancedMesh(browGeo, browMat, 2);
  browsInstanced.castShadow = false;
  browsInstanced.receiveShadow = false;
  browsInstanced.frustumCulled = false;
  headBone.add(browsInstanced);

  const browL = new THREE.Object3D();
  browL.position.set((-eyeSpec.spanX - 0.12) * s, ey + eyeSpec.browYOff * s, ez + 0.4 * s);
  const browR = new THREE.Object3D();
  browR.position.set((eyeSpec.spanX + 0.12) * s, ey + eyeSpec.browYOff * s, ez + 0.4 * s);

  const syncFace = () => {
    browL.updateMatrix();
    browR.updateMatrix();
    browsInstanced.setMatrixAt(0, browL.matrix);
    browsInstanced.setMatrixAt(1, browR.matrix);
    browsInstanced.instanceMatrix.needsUpdate = true;
  };
  syncFace();

  // ---------------------------------------------------------------- 背部双联喷气背囊挂点与喷口火焰
  const jetpackGroup = new THREE.Group();
  jetpackGroup.position.set(0, (3.6 - 2.0) * s, eyeSpec.jetZ * s);
  jetpackGroup.rotation.y = Math.PI;
  jetpackGroup.scale.setScalar(0.82);
  const jetMesh = buildWeaponMesh('jetpack', { ui: isUi });
  jetMesh.traverse(o => {
    const m = o as THREE.Mesh;
    if (m.isMesh) m.castShadow = false;
  });
  jetpackGroup.add(jetMesh);

  const flameGeo = new THREE.BoxGeometry(0.11, 0.28, 0.11);
  flameGeo.translate(0, -0.14, 0);
  extraDisposables.push(flameGeo);
  const flameMat = glow(0xff9428, 2.0);
  const jetFlameL = new THREE.Mesh(flameGeo, flameMat);
  const jetFlameR = new THREE.Mesh(flameGeo, flameMat);
  jetFlameL.position.set(-0.11, -0.25, 0);
  jetFlameR.position.set(0.11, -0.25, 0);
  jetpackGroup.add(jetFlameL, jetFlameR);
  jetpackGroup.visible = false;
  built.bones.belly.add(jetpackGroup);

  // ---------------------------------------------------------------- 根层级、转向节点、前景持枪支点与头顶队色箭头
  const root = new THREE.Group();
  root.name = `actor_${species}_${team}`;

  const turnGroup = new THREE.Group();
  turnGroup.add(built.root);
  root.add(turnGroup);

  const aimPivot = new THREE.Group();
  aimPivot.rotation.order = 'ZYX';
  aimPivot.position.set(0.06, 0.34, 0.22);
  const weaponHolder = new THREE.Group();
  aimPivot.add(weaponHolder);
  root.add(aimPivot);

  const arrowMarker = new THREE.Group();
  arrowMarker.position.set(0, 1.28, 0);
  const stemGeo = new THREE.BoxGeometry(0.11, 0.18, 0.11).translate(0, 0.16, 0);
  const collarGeo = new THREE.BoxGeometry(0.17, 0.05, 0.17).translate(0, 0.06, 0);
  const tipGeo = new THREE.ConeGeometry(0.17, 0.22, 4);
  tipGeo.rotateY(Math.PI / 4);
  tipGeo.rotateX(Math.PI);
  tipGeo.translate(0, -0.06, 0);
  const arrowMergedGeo = mergeColoredParts([
    { geo: stemGeo, color: pal.mainBright },
    { geo: collarGeo, color: BRASS_BRIGHT },
    { geo: tipGeo, color: pal.mainBright },
  ]);
  stemGeo.dispose();
  collarGeo.dispose();
  tipGeo.dispose();
  extraDisposables.push(arrowMergedGeo);

  const arrowMesh = new THREE.Mesh(arrowMergedGeo, getArrowMat());
  arrowMesh.castShadow = false;
  arrowMesh.receiveShadow = false;
  arrowMarker.add(arrowMesh);
  arrowMarker.visible = false;
  root.add(arrowMarker);

  return {
    species,
    veggieCurved,
    root,
    turnGroup,
    bones: built.bones,
    meshes: built.meshes,
    solidMat,
    pupilHomeY,
    pupilHomeZ,
    browL,
    browR,
    pupilL,
    pupilR,
    syncFace,
    jetpackGroup,
    jetFlameL,
    jetFlameR,
    aimPivot,
    weaponHolder,
    arrowMarker,
    dispose() {
      root.parent?.remove(root);
      built.root.traverse(o => {
        const m = o as THREE.Mesh;
        if (m.isMesh) m.geometry.dispose();
      });
      weaponHolder.traverse(o => {
        const m = o as THREE.Mesh;
        if (m.isMesh) m.geometry.dispose();
      });
      for (const d of extraDisposables) d.dispose();
    },
  };
}

/**
 * 供结算牌匾展台（result.ts）使用的完整 3D 胜利角色标本：
 * 脚底对齐 y = 0，原点居中，摆出昂首挺胸扛枪胜利 Pose，适配四套物种与 UiLayer 光照。
 */
export function buildWormSpecimen(
  team: 0 | 1,
  hat: number,
  weapon: WeaponId = 'bazooka',
  species: SpeciesId = 'duck'
): THREE.Group {
  const rig = buildWormRig(team, hat, { ui: true, species, slot: hat });
  rig.arrowMarker.removeFromParent();
  if (weapon !== 'jetpack') {
    rig.jetpackGroup.removeFromParent();
  } else {
    rig.jetpackGroup.visible = true;
    rig.jetFlameL.removeFromParent();
    rig.jetFlameR.removeFromParent();
  }

  rig.turnGroup.rotation.y = 0.34;
  rig.bones.belly.rotation.x = -0.08;
  rig.bones.head.rotation.x = -0.12;
  rig.bones.head.rotation.y = -0.18;
  if (rig.bones.tail) rig.bones.tail.rotation.x = 0.22;
  if (rig.bones.jaw) rig.bones.jaw.rotation.x = 0.24;
  if (rig.bones.wings) rig.bones.wings.scale.set(1.16, 1.05, 1);
  if (rig.bones.flippers) rig.bones.flippers.rotation.x = -0.25;
  rig.browL.rotation.z = -0.18;
  rig.browR.rotation.z = 0.18;
  rig.pupilL.position.x = 0.008;
  rig.syncFace();

  if (weapon !== 'jetpack') {
    const wMesh = buildWeaponMesh(weapon, { ui: true });
    wMesh.scale.setScalar(0.58);
    rig.weaponHolder.add(wMesh);
    rig.aimPivot.position.set(0.24, 0.42, 0.16);
    rig.aimPivot.rotation.set(0, -0.22, 0.38);
  } else {
    rig.aimPivot.removeFromParent();
  }

  const specimen = new THREE.Group();
  specimen.name = `specimen_${species}_${team}`;
  specimen.add(rig.root);
  return specimen;
}
