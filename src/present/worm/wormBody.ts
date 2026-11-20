// 软萌节肢虫 3D 角色建模与骨骼绑定（VoxChar 体素身体 + 双白眼并入 head 几何体 + 合并双黑瞳高光 + 可动粗眉 + 4 款队色头饰 + 结算标本）
// 极致 Draw Call 优化：小肉手并入 belly、双白眼并入 head 网格、双瞳孔+高光合并单网格、头顶箭头三合一，仅 belly 主躯干投射阴影。
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { VoxChar, voxToon } from '../look/voxkit';
import { toon, glow } from '../look/toon';
import type { Bone } from '../actors/rig';
import type { WeaponId } from '../../core/worm/data';
import { buildWeaponMesh } from './weapons3d';

/** 虫子单体素格边长（米）：整虫高约 0.88m，宽约 0.44m，站在 0.70m 宏块地形上饱满醒目 */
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
  // 0: 赤盔队（暖珊瑚蜜桃粉肤 + 炽烈赤红橙护具）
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
  // 1: 苍镜队（清透暖粉肤 + 苍青钴蓝护具）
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
const BROW_COL = 0x3b2219;

let uiBodyMat: THREE.MeshLambertMaterial | null = null;
function getUiBodyMat() {
  if (!uiBodyMat) {
    uiBodyMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  }
  return uiBodyMat;
}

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

/** 将附加索引 BoxGeometry（如双白眼球）直接并入 VoxChar 生成的部件 BufferGeometry（补齐 aVox/aOpen/aSize 顶点属性，0 额外 Draw Call） */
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
  root: THREE.Group;
  /** 身体转向节点（负责左右朝向与后空翻/被击飞旋转） */
  turnGroup: THREE.Group;
  bones: Record<string, Bone>;
  meshes: THREE.Mesh[];
  solidMat: THREE.Material;
  /** 灵动表情部件（挂在 head 骨骼上；pupilL 控制合并后的双瞳+高光，pupilR 为兼容空组） */
  browL: THREE.Group;
  browR: THREE.Group;
  pupilL: THREE.Group;
  pupilR: THREE.Group;
  /** 背部双联喷气背囊与双喷口火焰 */
  jetpackGroup: THREE.Group;
  jetFlameL: THREE.Mesh;
  jetFlameR: THREE.Mesh;
  /** 身侧前景武器俯仰支点 */
  aimPivot: THREE.Group;
  weaponHolder: THREE.Group;
  /** 当前行动虫头顶悬浮队色箭头 */
  arrowMarker: THREE.Group;
  dispose(): void;
}

/** 构造一只完整可动骨骼的软萌节肢虫 */
export function buildWormRig(team: 0 | 1, hatRaw: number, opts?: { ui?: boolean }): WormRig {
  const isUi = !!opts?.ui;
  const pal = TEAM_PAL[team] ?? TEAM_PAL[0];
  const hat = ((hatRaw | 0) % 4 + 4) % 4;
  const s = WORM_CELL;

  const v = new VoxChar(s);
  v.bone('tail', 'root', 0, 1.5, -2.0);
  v.bone('belly', 'root', 0, 2.0, 0);
  v.bone('head', 'belly', 0, 6.2, 0.2);
  if (hat === 2) {
    v.bone('bandTail', 'head', 0, 11.5, -3.0);
  }

  // 1. 卷翘小尾巴（tail）
  v.part('tail');
  v.symBox(0, 0, -4, 1, 1, -1, pal.skin);
  v.symBox(0, 1, -5, 1, 2, -3, pal.skinRing);
  v.symBox(0, 2, -6, 0, 4, -5, pal.skinLight);

  // 2. 圆滚肚皮躯干 + 两侧圆润小肉手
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

  // 3. 超有戏大脑袋（head）
  v.part('head');
  v.symBox(0, 6, -2, 2, 12, 2, pal.skin);
  v.symBox(3, 7, -1, 3, 10, 1, pal.skin);
  v.symBox(0, 7, -3, 1, 11, -3, pal.skinRing);
  v.symBox(0, 6, 2, 1, 7, 3, pal.skinLight);
  v.symBox(2, 7, 2, 2, 8, 2, pal.blush);

  // 4. 四款鲜明队色头饰
  if (hat === 0) {
    v.symBox(0, 11, -3, 3, 12, 3, pal.mainDark);
    v.symBox(0, 12, -3, 3, 14, 2, pal.main);
    v.symBox(0, 14, -2, 2, 15, 1, pal.mainBright);
    v.symBox(0, 12, 3, 0, 13, 3, BRASS_BRIGHT);
    v.sym(3, 8, 0, LEATHER);
    v.sym(3, 9, 0, LEATHER);
    v.sym(3, 10, 0, LEATHER);
  } else if (hat === 1) {
    v.symBox(0, 11, -3, 3, 12, 2, LEATHER);
    v.box(-3, 11, 2, -1, 13, 3, BRASS);
    v.box(0, 11, 2, 2, 13, 3, BRASS);
    v.box(-2, 11, 4, -2, 12, 4, pal.lens, 1);
    v.box(1, 11, 4, 1, 12, 4, pal.lens, 1);
    v.symBox(0, 13, -1, 0, 14, 0, pal.skinLight);
    v.set(0, 15, 0, pal.skinLight);
  } else if (hat === 2) {
    v.symBox(0, 11, -3, 3, 12, 3, pal.main);
    v.symBox(0, 13, -2, 2, 13, 1, pal.skin);
    v.symBox(0, 11, 3, 1, 12, 3, BRASS_BRIGHT);
    v.part('bandTail');
    v.box(-2, 9, -5, -1, 11, -4, pal.main);
    v.box(-3, 7, -6, -2, 9, -5, pal.mainBright);
    v.box(0, 9, -5, 1, 11, -4, pal.mainDark);
    v.box(1, 8, -6, 2, 10, -5, pal.main);
  } else {
    v.symBox(0, 11, 2, 2, 11, 4, IRON_DARK);
    v.symBox(0, 12, -2, 2, 12, 3, BRASS);
    v.symBox(0, 13, -3, 3, 14, 3, pal.main);
    v.symBox(0, 15, -2, 2, 15, 2, pal.mainBright);
    v.symBox(0, 13, 3, 0, 14, 3, BRASS_BRIGHT);
  }

  const built = v.build({
    jitter: 0,
    glow: 1.8,
    rim: 0.42,
    self: 0.12,
    edge: 0.14,
  });

  const solidMat = isUi ? getUiBodyMat() : voxToon({ rim: 0.42, self: 0.12, edge: 0.14 });
  const extraDisposables: THREE.BufferGeometry[] = [];

  // 仅主躯干 belly 投射阴影（脚下投影完整且每只虫仅耗 1 次阴影 Draw Call）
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
  const ey = (9.4 - 6.2) * s;
  const ez = (2.55 - 0.2) * s;

  const eyeLGeo = new THREE.BoxGeometry(1.75 * s, 2.75 * s, 1.15 * s).translate(-1.05 * s, ey, ez);
  const eyeRGeo = new THREE.BoxGeometry(1.75 * s, 2.75 * s, 1.15 * s).translate(1.05 * s, ey, ez);
  const headMesh = built.meshes.find(m => m.name === 'head');
  if (headMesh) {
    appendBoxesIntoVoxGeo(headMesh.geometry, [eyeLGeo, eyeRGeo], 0xfafcff);
  }
  eyeLGeo.dispose();
  eyeRGeo.dispose();

  // 左右两颗黑瞳孔 + 左右两颗白高光点合成为 1 个顶点色 Mesh（挂在居中支点 pupilL 上同步看方向）
  const pL = new THREE.BoxGeometry(0.92 * s, 1.35 * s, 0.45 * s).translate((-1.05 - 0.08) * s, 0, 0);
  const pR = new THREE.BoxGeometry(0.92 * s, 1.35 * s, 0.45 * s).translate((1.05 + 0.08) * s, 0, 0);
  const gL = new THREE.BoxGeometry(0.38 * s, 0.38 * s, 0.52 * s).translate((-1.05 - 0.08 + 0.18) * s, 0.32 * s, 0.06 * s);
  const gR = new THREE.BoxGeometry(0.38 * s, 0.38 * s, 0.52 * s).translate((1.05 + 0.08 + 0.18) * s, 0.32 * s, 0.06 * s);
  const pupilsMergedGeo = mergeColoredParts([
    { geo: pL, color: 0x161820 },
    { geo: pR, color: 0x161820 },
    { geo: gL, color: 0xffffff },
    { geo: gR, color: 0xffffff },
  ]);
  pL.dispose(); pR.dispose(); gL.dispose(); gR.dispose();
  extraDisposables.push(pupilsMergedGeo);

  const pupilL = new THREE.Group();
  pupilL.position.set(0, ey - 0.1 * s, ez + 0.52 * s);
  const pupilsMesh = new THREE.Mesh(pupilsMergedGeo, getPupilMat());
  pupilsMesh.castShadow = false;
  pupilsMesh.receiveShadow = false;
  pupilL.add(pupilsMesh);
  headBone.add(pupilL);

  const pupilR = new THREE.Group();
  headBone.add(pupilR);

  // 左右独立可旋转粗眉毛（不投射阴影）
  const browGeo = new THREE.BoxGeometry(2.15 * s, 0.68 * s, 0.85 * s);
  extraDisposables.push(browGeo);
  const browMat = getBrowMat(isUi);

  const browL = new THREE.Group();
  browL.position.set((-1.05 - 0.12) * s, ey + 1.65 * s, ez + 0.38 * s);
  const browMeshL = new THREE.Mesh(browGeo, browMat);
  browMeshL.castShadow = false;
  browL.add(browMeshL);
  headBone.add(browL);

  const browR = new THREE.Group();
  browR.position.set((1.05 + 0.12) * s, ey + 1.65 * s, ez + 0.38 * s);
  const browMeshR = new THREE.Mesh(browGeo, browMat);
  browMeshR.castShadow = false;
  browR.add(browMeshR);
  headBone.add(browR);

  // ---------------------------------------------------------------- 背部双联喷气背囊挂点与喷口火焰
  const jetpackGroup = new THREE.Group();
  jetpackGroup.position.set(0, (3.6 - 2.0) * s, -3.4 * s);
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

  // ---------------------------------------------------------------- 根层级、转向节点、前景持枪支点与头顶队色箭头（3 合 1 单网格）
  const root = new THREE.Group();
  root.name = `worm_${team}`;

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
  stemGeo.dispose(); collarGeo.dispose(); tipGeo.dispose();
  extraDisposables.push(arrowMergedGeo);

  const arrowMesh = new THREE.Mesh(arrowMergedGeo, getArrowMat());
  arrowMesh.castShadow = false;
  arrowMesh.receiveShadow = false;
  arrowMarker.add(arrowMesh);
  arrowMarker.visible = false;
  root.add(arrowMarker);

  return {
    root,
    turnGroup,
    bones: built.bones,
    meshes: built.meshes,
    solidMat,
    browL,
    browR,
    pupilL,
    pupilR,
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
      for (const g of extraDisposables) g.dispose();
    },
  };
}

/**
 * 供结算牌匾展台（result.ts）使用的完整 3D 虫兵胜利标本：
 * 脚底对齐 y = 0，原点居中，摆出昂首挺胸扛枪胜利 Pose，适配 UiLayer 光照。
 */
export function buildWormSpecimen(team: 0 | 1, hat: number, weapon: WeaponId = 'bazooka'): THREE.Group {
  const rig = buildWormRig(team, hat, { ui: true });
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
  rig.bones.tail.rotation.x = 0.22;
  rig.browL.rotation.z = 0.14;
  rig.browR.rotation.z = -0.14;
  rig.pupilL.position.x = 0.008;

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
  specimen.name = `worm_specimen_${team}`;
  specimen.add(rig.root);
  return specimen;
}
