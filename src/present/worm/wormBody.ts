// 《嘎嘎乱炸》1:1 肖像级潮玩倒角体素角色建模与骨骼绑定（wormBody.ts）
// 严格对照 6 位英雄体素肖像画（raw_hero_portraits.png）+ 村霸大鹅与双 Boss 体系：
// - 采用原版 VoxChar(0.054m) 倒角体素块 + 四级边角 AO + 方盒粗眉像素高光眼工艺
// - 融合《逃离鸭科夫》级哑光软陶 PBR 材质层次（羽衣哑光软陶、缎面橘嘴、亮黄铜徽章、烤漆军帽与烤鸭受创釉面）
// - 100% 兼容既有 WormRig 骨骼动画（belly / wings / neck / head / jaw / bandTail）与圆角潮玩/圆胖盲盒/原版体素三模实时切换
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { VoxChar } from '../look/voxkit';
import { glow } from '../look/toon';
import {
  createActorPbrMat,
  createSmoothActorDepthMat,
  createSmoothActorPbrMat,
  getSharedPbrMat,
  type ActorPbrMaterial,
} from '../look/pbr';
import type { Bone } from '../actors/rig';
import type { BirdKind, SpeciesId, WeaponId } from '../../core/worm/data';
import { buildWeaponMesh } from './weapons3d';
import { getDuckovModel, type DuckovModelParts } from './duckovModels';
import { showcaseGeometry } from './birdGeometry';

/** 角色单体素格边长（米）：与体素武器与初代炮虫完全一致（0.054m） */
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
    blush: 0xff7e7e,
    main: 0xe43b2c,
    mainBright: 0xff5c42,
    mainDark: 0x9e231a,
    lens: 0x38d8ff,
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

const BRASS = 0xe6b432;
const BRASS_BRIGHT = 0xfad452;
const LEATHER = 0x6b4428;
const LEATHER_DARK = 0x4b2e1a;
const IRON_DARK = 0x2c3342;
const OLIVE_HELM = 0x4c6b3a;
const OLIVE_HI = 0x6b9050;
const OLIVE_DARK = 0x344a28;
const CRIMSON = 0xd92b2b;
const CRIMSON_HI = 0xf44842;
const BROW_COL = 0x241d28;

let sharedBrowWorldMat: THREE.Material | null = null;
let sharedBrowUiMat: THREE.Material | null = null;
let sharedPupilMat: THREE.MeshBasicMaterial | null = null;
let sharedArrowMat: THREE.Material | null = null;

function getBrowMat(isUi: boolean): THREE.Material {
  if (isUi) {
    if (!sharedBrowUiMat) {
      sharedBrowUiMat = new THREE.MeshStandardMaterial({
        color: BROW_COL,
        roughness: 0.72,
        metalness: 0.02,
      });
    }
    return sharedBrowUiMat;
  }
  if (!sharedBrowWorldMat) {
    sharedBrowWorldMat = new THREE.MeshStandardMaterial({
      color: BROW_COL,
      roughness: 0.72,
      metalness: 0.02,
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
      envMapIntensity: 1.05,
      rimStrength: 0.26,
      defaultRoughness: 0.34,
      defaultMetalness: 0.62,
    });
  }
  return sharedArrowMat;
}

/** 将多个带独立颜色的方盒几何体统一转换为非索引顶点色 BufferGeometry 并合并 */
function mergeColoredParts(parts: Array<{ geo: THREE.BufferGeometry; color: number; mul?: number }>): THREE.BufferGeometry {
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

/**
 * 将双白方盒眼球直接并入 VoxChar 生成的 head 几何体（0 额外 Draw Call），
 * 完整补齐 aVox / aOpen / aSize / aPbr / aBevelPos / aSmoothPos / aSmoothNrm 属性。
 */
function appendBoxesIntoVoxGeo(
  baseGeo: THREE.BufferGeometry,
  boxes: THREE.BufferGeometry[],
  hexColor: number,
  rm: [number, number] = [0.24, 0.02],
): void {
  const posAttr = baseGeo.getAttribute('position') as THREE.BufferAttribute;
  const normAttr = baseGeo.getAttribute('normal') as THREE.BufferAttribute;
  const colAttr = baseGeo.getAttribute('color') as THREE.BufferAttribute;
  const voxAttr = baseGeo.getAttribute('aVox') as THREE.BufferAttribute | undefined;
  const openAttr = baseGeo.getAttribute('aOpen') as THREE.BufferAttribute | undefined;
  const sizeAttr = baseGeo.getAttribute('aSize') as THREE.BufferAttribute | undefined;
  const pbrAttr = baseGeo.getAttribute('aPbr') as THREE.BufferAttribute | undefined;
  const bevPosAttr = baseGeo.getAttribute('aBevelPos') as THREE.BufferAttribute | undefined;
  const smPosAttr = baseGeo.getAttribute('aSmoothPos') as THREE.BufferAttribute | undefined;
  const smNrmAttr = baseGeo.getAttribute('aSmoothNrm') as THREE.BufferAttribute | undefined;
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
  const newPbr = pbrAttr ? new Float32Array(totalVerts * 2) : null;
  const newBevPos = bevPosAttr ? new Float32Array(totalVerts * 3) : null;
  const newSmPos = smPosAttr ? new Float32Array(totalVerts * 3) : null;
  const newSmNrm = smNrmAttr ? new Float32Array(totalVerts * 3) : null;
  if (newVox && voxAttr) newVox.set(voxAttr.array as Float32Array);
  if (newOpen && openAttr) newOpen.set(openAttr.array as Float32Array);
  if (newSize && sizeAttr) newSize.set(sizeAttr.array as Float32Array);
  if (newPbr && pbrAttr) newPbr.set(pbrAttr.array as Float32Array);
  if (newBevPos && bevPosAttr) newBevPos.set(bevPosAttr.array as Float32Array);
  if (newSmPos && smPosAttr) newSmPos.set(smPosAttr.array as Float32Array);
  if (newSmNrm && smNrmAttr) newSmNrm.set(smNrmAttr.array as Float32Array);

  const IndexArrayCtor = totalVerts > 65535 ? Uint32Array : Uint16Array;
  const newIdx = new IndexArrayCtor(baseIdx.count + extraIndices);
  newIdx.set(baseIdx.array as ArrayLike<number>);

  const col = new THREE.Color(hexColor);
  let vOff = baseVerts;
  let iOff = baseIdx.count;

  for (const b of boxes) {
    const bp = b.attributes.position.array as Float32Array;
    const bn = b.attributes.normal.array as Float32Array;
    const buv = b.attributes.uv ? (b.attributes.uv.array as Float32Array) : null;
    const vc = b.attributes.position.count;
    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (let i = 0; i < vc; i++) {
      cx += bp[i * 3];
      cy += bp[i * 3 + 1];
      cz += bp[i * 3 + 2];
    }
    cx /= Math.max(1, vc);
    cy /= Math.max(1, vc);
    cz /= Math.max(1, vc);
    newPos.set(bp, vOff * 3);
    newNorm.set(bn, vOff * 3);
    for (let i = 0; i < vc; i++) {
      const px = bp[i * 3];
      const py = bp[i * 3 + 1];
      const pz = bp[i * 3 + 2];
      const nx = bn[i * 3];
      const ny = bn[i * 3 + 1];
      const nz = bn[i * 3 + 2];
      const shade = ny < -0.5 ? 0.90 : ny > 0.5 ? 1.02 : 0.98;
      newCol[(vOff + i) * 3] = col.r * shade;
      newCol[(vOff + i) * 3 + 1] = col.g * shade;
      newCol[(vOff + i) * 3 + 2] = col.b * shade;
      if (newVox) {
        newVox[(vOff + i) * 2] = buv ? buv[i * 2] : 0.5;
        newVox[(vOff + i) * 2 + 1] = buv ? buv[i * 2 + 1] : 0.5;
      }
      if (newOpen) {
        // 眼白保持光洁柔润，绝不在眼眶周圈画体素外凸描边线
        newOpen[(vOff + i) * 4] = 0;
        newOpen[(vOff + i) * 4 + 1] = 0;
        newOpen[(vOff + i) * 4 + 2] = 0;
        newOpen[(vOff + i) * 4 + 3] = 0;
      }
      if (newSize) {
        newSize[(vOff + i) * 2] = 1;
        newSize[(vOff + i) * 2 + 1] = 1;
      }
      if (newPbr) {
        newPbr[(vOff + i) * 2] = rm[0];
        newPbr[(vOff + i) * 2 + 1] = rm[1];
      }
      if (newBevPos) {
        newBevPos[(vOff + i) * 3] = cx + (px - cx) * 0.96;
        newBevPos[(vOff + i) * 3 + 1] = cy + (py - cy) * 0.96;
        newBevPos[(vOff + i) * 3 + 2] = pz + 0.003;
      }
      if (newSmPos) {
        newSmPos[(vOff + i) * 3] = cx + (px - cx) * 0.95;
        newSmPos[(vOff + i) * 3 + 1] = cy + (py - cy) * 0.95;
        newSmPos[(vOff + i) * 3 + 2] = pz + 0.0065;
      }
      if (newSmNrm) {
        const dx = px - cx;
        const dy = py - cy;
        const dz = (pz - cz) * 1.4;
        const dLen = Math.max(1e-5, Math.hypot(dx, dy, dz));
        const mx = nx * 0.68 + (dx / dLen) * 0.32;
        const my = ny * 0.68 + (dy / dLen) * 0.32;
        const mz = nz * 0.68 + (dz / dLen) * 0.32;
        const mLen = Math.max(1e-5, Math.hypot(mx, my, mz));
        newSmNrm[(vOff + i) * 3] = mx / mLen;
        newSmNrm[(vOff + i) * 3 + 1] = my / mLen;
        newSmNrm[(vOff + i) * 3 + 2] = mz / mLen;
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
  if (newPbr) baseGeo.setAttribute('aPbr', new THREE.BufferAttribute(newPbr, 2));
  if (newBevPos) baseGeo.setAttribute('aBevelPos', new THREE.BufferAttribute(newBevPos, 3));
  if (newSmPos) baseGeo.setAttribute('aSmoothPos', new THREE.BufferAttribute(newSmPos, 3));
  if (newSmNrm) baseGeo.setAttribute('aSmoothNrm', new THREE.BufferAttribute(newSmNrm, 3));
  baseGeo.setIndex(new THREE.BufferAttribute(newIdx, 1));
  baseGeo.computeBoundingSphere();
}

export interface ElasticRigPose {
  /** 脊柱与头颈联动角（弧度）：x>0 点头前倾, y>0 左转, z>0 向左歪头 */
  spineX?: number;
  spineY?: number;
  spineZ?: number;
  /** 颈部额外伸缩/探出偏移（米）：z>0 大鹅伸脖前探, y>0 挺胸拔高, y<0 缩脖抱头 */
  neckShiftX?: number;
  neckShiftY?: number;
  neckShiftZ?: number;
  /** 左脚蹼 (+X): [pitchX, liftY, strideZ, rollZ] */
  footL?: [number, number, number, number];
  /** 右脚蹼 (-X): [pitchX, liftY, strideZ, rollZ] */
  footR?: [number, number, number, number];
  /** 翘尾摆动: [yawWag, pitchBob] */
  tailYaw?: number;
  tailPitch?: number;
  /** 眼睛微表情: blink(0..1), moodSquint(-1怒..+1开心笑), scale(0.7..1.35), lookX(-1..1), lookY(-1..1) */
  blink?: number;
  eyeMood?: number;
  eyeScale?: number;
  eyeLookX?: number;
  eyeLookY?: number;
  /** 受击平滑闪白强度 (0..1) */
  flash?: number;
}

export interface WormRig {
  charId: string;
  isDuckov: boolean;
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
  applyElasticPose(pose: ElasticRigPose): void;
  jetpackGroup: THREE.Group;
  jetFlameL: THREE.Mesh;
  jetFlameR: THREE.Mesh;
  wingGripL?: THREE.Object3D;
  wingGripR?: THREE.Object3D;
  aimPivot: THREE.Group;
  weaponHolder: THREE.Group;
  arrowMarker: THREE.Group;
  dispose(): void;
}

export interface WeaponBattleSpec {
  scale: number;
  fwd: number;
  up: number;
  outZ: number;
  wingPitchScale: number;
}

/** 战斗 2.5D 侧视模式下各武器在「前导翼尖」挂点的比例与贴合偏置（紧凑手办比例，100% 避开角色头脸与躯干遮挡） */
export const WEAPON_BATTLE_SPEC: Record<WeaponId, WeaponBattleSpec> = {
  bazooka:   { scale: 0.60, fwd: 0.02, up:  0.02, outZ: -0.09, wingPitchScale: 0.66 },
  shotgun:   { scale: 0.64, fwd: 0.03, up: -0.02, outZ: -0.06, wingPitchScale: 0.68 },
  bat:       { scale: 0.70, fwd: 0.02, up: -0.01, outZ:  0.02, wingPitchScale: 0.70 },
  blowtorch: { scale: 0.66, fwd: 0.02, up: -0.02, outZ:  0.02, wingPitchScale: 0.64 },
  firepunch: { scale: 0.76, fwd: 0.00, up:  0.00, outZ:  0.03, wingPitchScale: 0.68 },
  grenade:   { scale: 0.74, fwd: 0.02, up:  0.01, outZ:  0.04, wingPitchScale: 0.52 },
  cluster:   { scale: 0.74, fwd: 0.02, up:  0.01, outZ:  0.04, wingPitchScale: 0.52 },
  banana:    { scale: 0.72, fwd: 0.02, up:  0.02, outZ:  0.04, wingPitchScale: 0.52 },
  holy:      { scale: 0.70, fwd: 0.02, up:  0.01, outZ:  0.04, wingPitchScale: 0.52 },
  dynamite:  { scale: 0.66, fwd: 0.02, up:  0.01, outZ:  0.04, wingPitchScale: 0.28 },
  petrol:    { scale: 0.66, fwd: 0.02, up:  0.01, outZ:  0.04, wingPitchScale: 0.52 },
  airstrike: { scale: 0.72, fwd: 0.02, up:  0.01, outZ:  0.05, wingPitchScale: 0.24 },
  sheep:     { scale: 0.70, fwd: 0.04, up:  0.02, outZ:  0.04, wingPitchScale: 0.24 },
  jetpack:   { scale: 0.84, fwd: 0.00, up:  0.00, outZ:  0.00, wingPitchScale: 0.00 },
  drill:     { scale: 0.68, fwd: 0.02, up: -0.04, outZ:  0.03, wingPitchScale: 0.22 },
  girder:    { scale: 0.66, fwd: 0.02, up:  0.02, outZ:  0.04, wingPitchScale: 0.26 },
  rope:      { scale: 0.68, fwd: 0.02, up:  0.01, outZ:  0.03, wingPitchScale: 0.68 },
  parachute: { scale: 0.72, fwd: 0.01, up:  0.02, outZ:  0.04, wingPitchScale: 0.22 },
  teleport:  { scale: 0.72, fwd: 0.02, up:  0.01, outZ:  0.05, wingPitchScale: 0.24 },
};

interface ShowcaseWeaponPoseSpec {
  wingEuler: [number, number, number];
  weaponBellyEuler: [number, number, number];
  gripOffset: [number, number, number];
  scale: number;
}

const SHOWCASE_WEAPON_POSE: Record<WeaponId, ShowcaseWeaponPoseSpec> = {
  bazooka:   { wingEuler: [-0.74, 0, -0.38], weaponBellyEuler: [0, -2.24, 0.36], gripOffset: [-0.014, -0.006, 0.012], scale: 0.60 },
  shotgun:   { wingEuler: [-0.78, 0, -0.38], weaponBellyEuler: [0, -2.18, 0.44], gripOffset: [-0.012, -0.006, 0.010], scale: 0.63 },
  bat:       { wingEuler: [-0.74, 0, -0.38], weaponBellyEuler: [0, -2.02, 0.88], gripOffset: [-0.008, -0.004, 0.008], scale: 0.66 },
  blowtorch: { wingEuler: [-0.82, 0, -0.36], weaponBellyEuler: [0, -1.88, 0.20], gripOffset: [-0.010, -0.006, 0.012], scale: 0.64 },
  firepunch: { wingEuler: [-0.94, 0, -0.36], weaponBellyEuler: [0, -1.78, 0.24], gripOffset: [ 0.004, -0.012, 0.018], scale: 0.72 },
  grenade:   { wingEuler: [-0.90, 0, -0.38], weaponBellyEuler: [0, -1.68, 0.14], gripOffset: [-0.008, -0.012, 0.020], scale: 0.68 },
  cluster:   { wingEuler: [-0.90, 0, -0.38], weaponBellyEuler: [0, -1.68, 0.14], gripOffset: [-0.008, -0.012, 0.020], scale: 0.68 },
  banana:    { wingEuler: [-0.86, 0, -0.38], weaponBellyEuler: [0, -1.72, 0.16], gripOffset: [-0.012, -0.010, 0.018], scale: 0.68 },
  holy:      { wingEuler: [-0.90, 0, -0.38], weaponBellyEuler: [0, -1.68, 0.12], gripOffset: [-0.008, -0.012, 0.020], scale: 0.66 },
  dynamite:  { wingEuler: [-0.88, 0, -0.38], weaponBellyEuler: [0, -1.74, 0.14], gripOffset: [-0.012, -0.012, 0.020], scale: 0.64 },
  petrol:    { wingEuler: [-0.88, 0, -0.38], weaponBellyEuler: [0, -1.72, 0.12], gripOffset: [-0.010, -0.010, 0.018], scale: 0.62 },
  airstrike: { wingEuler: [-0.92, 0, -0.38], weaponBellyEuler: [0, -0.28, 0.10], gripOffset: [-0.010, -0.012, 0.022], scale: 0.68 },
  sheep:     { wingEuler: [-0.88, 0, -0.36], weaponBellyEuler: [0, -1.76, 0.08], gripOffset: [-0.014, -0.014, 0.026], scale: 0.66 },
  jetpack:   { wingEuler: [ 0.00, 0,  0.00], weaponBellyEuler: [0,  0.00, 0.00], gripOffset: [ 0.000,  0.000, 0.000], scale: 0.84 },
  drill:     { wingEuler: [-0.84, 0, -0.36], weaponBellyEuler: [0, -1.80, -0.30], gripOffset: [-0.010, -0.012, 0.018], scale: 0.66 },
  girder:    { wingEuler: [-0.84, 0, -0.38], weaponBellyEuler: [0, -1.82, 0.24], gripOffset: [-0.010, -0.010, 0.018], scale: 0.64 },
  rope:      { wingEuler: [-0.88, 0, -0.38], weaponBellyEuler: [0, -1.78, 0.36], gripOffset: [-0.010, -0.010, 0.018], scale: 0.66 },
  parachute: { wingEuler: [-0.86, 0, -0.36], weaponBellyEuler: [0, -1.72, 0.14], gripOffset: [-0.010, -0.012, 0.020], scale: 0.68 },
  teleport:  { wingEuler: [-0.92, 0, -0.38], weaponBellyEuler: [0, -0.28, 0.10], gripOffset: [-0.010, -0.012, 0.022], scale: 0.68 },
};

const _showQWing = new THREE.Quaternion();
const _showQWeap = new THREE.Quaternion();
const _showEuler = new THREE.Euler();

/**
 * 将展示场景（大厅 / 装扮 / 开箱 / 图鉴 / 3D 头像）中的武器直接绑定到右翅（wingR）握持挂点：
 * - 右翅抬起前伸稳稳托住握把，0 悬空脱节，呼吸/跳跃/表情动作 1:1 严丝合缝跟随；
 * - 枪口/道具朝向前外侧（-X/+Z）完全避让面部、扁嘴、战术背心与肚腩，360° 检视零遮挡。
 * 返回右翅的基准持握欧拉角，便于大厅 update() 围绕基准角做轻柔呼吸摆动。
 */
export function applyShowcaseWeaponPose(
  rig: WormRig,
  weapon: WeaponId | null,
  opts?: { noShadow?: boolean },
): THREE.Euler {
  if (opts?.noShadow) {
    rig.weaponHolder.traverse(o => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.castShadow = false;
    });
  }
  const wingR = rig.bones.wingR;
  if (!weapon || weapon === 'jetpack') {
    if (wingR) wingR.rotation.set(0, 0, 0);
    rig.aimPivot.visible = false;
    return new THREE.Euler(0, 0, 0);
  }

  const spec = SHOWCASE_WEAPON_POSE[weapon] ?? SHOWCASE_WEAPON_POSE.bazooka;
  if (wingR && rig.wingGripR) {
    wingR.rotation.set(spec.wingEuler[0], spec.wingEuler[1], spec.wingEuler[2]);
    wingR.add(rig.aimPivot);
    rig.aimPivot.position.set(
      rig.wingGripR.position.x + spec.gripOffset[0],
      rig.wingGripR.position.y + spec.gripOffset[1],
      rig.wingGripR.position.z + spec.gripOffset[2],
    );
    _showQWing.setFromEuler(wingR.rotation);
    _showEuler.set(spec.weaponBellyEuler[0], spec.weaponBellyEuler[1], spec.weaponBellyEuler[2], 'XYZ');
    _showQWeap.setFromEuler(_showEuler);
    rig.aimPivot.quaternion.copy(_showQWing).invert().multiply(_showQWeap);
    rig.aimPivot.scale.setScalar(spec.scale);
    rig.aimPivot.visible = true;
    return wingR.rotation.clone();
  }

  // 非 Blender 经典炮虫兼容回退
  rig.turnGroup.add(rig.aimPivot);
  rig.aimPivot.position.set(-0.27, 0.24, 0.09);
  rig.aimPivot.rotation.set(spec.weaponBellyEuler[0], spec.weaponBellyEuler[1], spec.weaponBellyEuler[2]);
  rig.aimPivot.scale.setScalar(spec.scale);
  rig.aimPivot.visible = true;
  return new THREE.Euler(0, 0, 0);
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
  browW: number;
  browYOff: number;
  browCant: number;
  jetZ: number;
  arrowTopY: number;
}

/**
 * 1:1 对照英雄体素肖像画（raw_hero_portraits.png）雕刻高辨识度 PBR 倒角体素头饰：
 * - Boss: 黑铁/黑曜石底座 + 经典方整亮金皇冠 + 镶嵌宝石
 * - hat 0 (雪球队长/村口恶鹅): 阶梯军绿(鸭)/钴蓝(鹅)体素钢盔 + 鲜红饰带 + 正中亮金竖徽
 * - hat 1 (尖叫小黄/潮汕狮王): 深棕皮带 + 粗壮双筒黄铜体素护目镜 + 亮青/蓝灰镜片 + 顶部呆毛/狮王红冠
 * - hat 2 (绿头猛男/铁嘴护院): 鲜红(鸭)/钴蓝(鹅)特攻武道体素头巾 + 侧后双阶梯飘带（bandTail 骨骼）
 * - hat 3 (铁锅墩墩/大鹅军官): 绯红军官大檐帽 + 黑亮漆皮帽舌 + 亮金帽箍与双翼金星帽徽
 */
function addPortraitVoxHat(
  v: VoxChar,
  hat: number,
  topY: number,
  maxX: 2 | 3,
  zBack: -2 | -1,
  pal: TeamPalette,
  isBoss: boolean,
  tuftCol: number,
  tuftRough = 0.72,
  opts?: { isLionGoose?: boolean },
): void {
  const innerX = Math.max(1, maxX - 1);
  if (isBoss) {
    const isEmperor = hat === 3;
    const baseCol = isEmperor ? 0x1e0e14 : IRON_DARK;
    const crownCol = isEmperor ? 0xffb824 : BRASS_BRIGHT;
    const gemCol = isEmperor ? 0xff281e : 0x5ce8ff;
    v.part('head');
    v.mat(0.32, 0.78);
    v.symBox(0, topY, zBack, maxX, topY, 2, baseCol);
    v.mat(0.24, 0.90);
    v.symBox(0, topY + 1, zBack, maxX, topY + 2, 2, crownCol);
    v.symBox(0, topY + 3, 1, 0, topY + (isEmperor ? 5 : 4), 2, crownCol);
    v.symBox(maxX, topY + 3, 1, maxX, topY + (isEmperor ? 4 : 3), 2, crownCol);
    v.sym(0, topY + 3, zBack, crownCol);
    v.sym(maxX, topY + 3, zBack, crownCol);
    if (isEmperor) {
      v.mat(0.18, 0.22);
      v.sym(0, topY + 5, 2, 0xff4626, 1);
    }
    v.mat(0.18, 0.22);
    v.sym(0, topY + 1, 2, gemCol, 1);
    v.mat();
    return;
  }

  const hIdx = ((hat % 4) + 4) % 4;
  v.part('head');
  if (hIdx === 0) {
    // 雪球队长（军绿阶梯战术盔 + 鲜红横带 + 正中亮金竖徽）/ 村口恶鹅（钴蓝战术盔）
    const isDuckTeam = pal === TEAM_PAL[0];
    const hDark = isDuckTeam ? OLIVE_DARK : pal.mainDark;
    const hMain = isDuckTeam ? OLIVE_HELM : pal.main;
    const hHi = isDuckTeam ? OLIVE_HI : pal.mainBright;

    v.mat(0.50, 0.24);
    v.symBox(0, topY, zBack - 1, maxX, topY, 3, hDark);
    v.symBox(0, topY + 1, zBack - 1, maxX, topY + 2, 2, hMain);
    v.symBox(0, topY + 3, zBack, innerX, topY + 3, 1, hHi);
    // 正前标志性红带 + 正中亮金方徽（1:1 还原雪球队长肖像！）
    v.mat(0.62, 0.06);
    v.symBox(1, topY + 1, 2, innerX, topY + 1, 3, isDuckTeam ? CRIMSON : pal.mainBright);
    v.mat(0.24, 0.88);
    v.symBox(0, topY + 1, 3, 0, topY + 2, 3, BRASS_BRIGHT);
  } else if (hIdx === 1) {
    // 尖叫小黄（棕皮带 + 粗框亮金双筒风镜 + 亮青镜片）/ 潮汕狮王（棕毛鬃 + 亮金风镜 + 灰蓝镜片 + 顶红冠！）
    const isLion = !!opts?.isLionGoose;
    const lensCol = isLion ? 0x6f87a3 : pal.lens;
    v.mat(0.64, 0.05);
    v.symBox(0, topY, zBack, maxX, topY + 1, 1, LEATHER);
    v.mat(0.26, 0.86);
    v.symBox(1, topY, 2, maxX, topY + 2, 3, BRASS);
    v.sym(0, topY + 1, 3, BRASS_BRIGHT);
    v.mat(0.22, 0.16);
    v.symBox(1, topY + 1, 4, Math.min(2, maxX), topY + 1, 4, lensCol, isLion ? 0 : 1);
    if (isLion) {
      // 潮汕狮王头顶标志性赤红短冠（1:1 还原右下角肖像！）
      v.mat(0.46, 0.06);
      v.symBox(0, topY + 2, -1, 1, topY + 3, 1, CRIMSON_HI);
    } else {
      v.mat(tuftRough, 0.02);
      v.symBox(0, topY + 2, 0, 1, topY + 2, 1, tuftCol);
      v.sym(0, topY + 3, 0, tuftCol);
    }
  } else if (hIdx === 2) {
    // 绿头猛男（纯正鲜红武道头巾 + 侧后双飘带）/ 铁嘴护院（钴蓝头巾）
    const isDuckTeam = pal === TEAM_PAL[0];
    const bandMain = isDuckTeam ? CRIMSON : pal.main;
    const bandHi = isDuckTeam ? CRIMSON_HI : pal.mainBright;
    v.mat(0.68, 0.03);
    v.symBox(0, topY, zBack, maxX, topY + 1, 2, bandMain);
    v.symBox(0, topY + 1, 3, maxX - 1, topY + 1, 3, bandHi);
    v.mat(tuftRough, 0.04);
    v.symBox(0, topY + 2, zBack, innerX, topY + 2, 1, tuftCol);

    if (v.bonesAbs.has('bandTail')) {
      v.part('bandTail');
      v.mat(0.66, 0.03);
      v.symBox(1, topY - 2, zBack - 2, 2, topY + 1, zBack - 1, bandHi);
      v.symBox(2, topY - 3, zBack - 2, 3, topY - 1, zBack - 1, bandMain);
      v.part('head');
    }
  } else {
    // 铁锅墩墩（1:1 还原左下角肖像：绯红军官大檐帽 + 黑漆皮帽舌 + 金帽箍 + 亮金双翼星徽！）
    const capMain = pal === TEAM_PAL[0] ? 0xd42638 : pal.main;
    const capHi = pal === TEAM_PAL[0] ? 0xee4252 : pal.mainBright;
    v.mat(0.42, 0.14);
    v.symBox(0, topY, zBack, innerX, topY, 1, 0x242a38);
    v.mat(0.22, 0.36);
    v.symBox(0, topY, 2, innerX, topY, 3, 0x1a202c);
    v.mat(0.24, 0.88);
    v.symBox(0, topY + 1, zBack, innerX, topY + 1, 3, BRASS_BRIGHT);
    v.mat(0.58, 0.06);
    v.symBox(0, topY + 2, zBack - 1, maxX, topY + 2, 3, capMain);
    v.symBox(0, topY + 3, zBack, innerX, topY + 3, 2, capHi);
    // 亮金双翼五角星帽徽
    v.mat(0.22, 0.90);
    v.symBox(0, topY + 2, 3, 1, topY + 2, 3, BRASS_BRIGHT);
    v.sym(0, topY + 2, 4, BRASS_BRIGHT);
  }
  v.mat();
}

/** ① 战术肥鸭帮（1:1 还原 4 位鸭子英雄肖像：雪球队长 / 尖叫小黄 / 绿头猛男 / 铁锅墩墩） */
function populateDuckVox(v: VoxChar, hat: number, slot: number, pal: TeamPalette, isBoss: boolean): EyeSpec {
  const variant = ((slot % 4) + 4) % 4;
  const isYellow = variant === 1;
  const isMallard = variant === 2;
  const isOfficer = variant === 3;

  const bodyCol = isYellow ? 0xffd626 : isMallard ? 0xf2f4f7 : isOfficer ? 0xf7ecd4 : 0xfaf8f2;
  const bodyTop = isYellow ? 0xffe966 : isMallard ? 0xffffff : isOfficer ? 0xfff8ea : 0xffffff;
  const bodyShade = isYellow ? 0xe5a812 : isMallard ? 0xd2dae4 : isOfficer ? 0xdac7a4 : 0xe2dcd0;
  const chestCol = isMallard ? 0xfafcff : bodyTop;
  const tailTipCol = isMallard ? 0x1b4f34 : bodyTop;

  const headCol = isMallard ? 0x1b8a44 : bodyCol;
  const headTop = isMallard ? 0x2cb05c : bodyTop;
  const headShade = isMallard ? 0x126632 : bodyShade;
  const headRough = isMallard ? 0.42 : isYellow ? 0.62 : 0.76;
  const headMetal = isMallard ? 0.14 : 0.02;
  const bodyRough = isYellow ? 0.62 : 0.76;

  // 干净利落的暖橘体素扁嘴（严格对齐肖像画，0 杂色暗点！）
  const billTop = isYellow ? 0xff8418 : 0xff941a;
  const billJaw = isYellow ? 0xe66d10 : 0xe87b12;
  const tongue = 0xf2465e;

  const hIdx = ((hat % 4) + 4) % 4;
  v.bone('belly', 'root', 0, 2.0, 0);
  v.bone('wings', 'belly', 0, 3.8, -0.2);
  v.bone('head', 'belly', 0, 6.4, 0.3);
  v.bone('jaw', 'head', 0, 7.2, 2.2);
  if (hIdx === 2 && !isBoss) {
    v.bone('bandTail', 'head', 0, 12.2, -3.0);
  }

  // 1) 宽扁橘色体素鸭蹼脚掌 + 圆滚梨形肥鸭肚腩 + 上翘鸭尾 + 1:1 肖像级专属战术胸挂！
  v.part('belly');
  v.mat(0.46, 0.02);
  v.symBox(1, 0, 0, 3, 0, 3, billTop);
  v.sym(2, 0, 4, billTop);
  v.symBox(2, 1, 0, 2, 1, 1, billJaw);

  v.mat(bodyRough, 0.02);
  v.symBox(0, 1, -3, 3, 5, 2, bodyCol);
  v.symBox(0, 2, 2, 2, 5, 3, chestCol);
  v.symBox(0, 1, -4, 2, 3, -3, bodyShade);
  // 俏皮高翘体素鸭尾羽
  v.symBox(0, 3, -5, 2, 4, -4, bodyCol);
  v.symBox(0, 4, -6, 1, 6, -5, tailTipCol);

  if (isYellow) {
    // 尖叫小黄：棕色战术背包 + 胸前双棕肩带（1:1 还原肖像！）
    v.mat(0.68, 0.04);
    v.symBox(0, 2, -4, 2, 5, -3, LEATHER);
    v.symBox(2, 2, 3, 2, 5, 3, LEATHER);
    v.symBox(0, 3, -3, 3, 3, 2, LEATHER_DARK);
    v.mat(0.26, 0.86);
    v.sym(2, 4, 3, BRASS_BRIGHT);
  } else if (isMallard) {
    // 绿头猛男：棕色皮革胸挂 + 胸前双红黄霰弹子弹槽 + 雪白颈环（1:1 还原肖像！）
    v.mat(0.66, 0.04);
    v.symBox(0, 2, -2, 3, 4, 3, LEATHER);
    v.mat(0.42, 0.06);
    v.symBox(1, 2, 3, 1, 3, 3, CRIMSON);
    v.mat(0.24, 0.88);
    v.sym(1, 4, 3, BRASS_BRIGHT);
    v.mat(0.72, 0.02);
    v.symBox(0, 5, -2, 2, 5, 3, 0xffffff);
  } else if (isOfficer) {
    // 铁锅墩墩：深炭蓝重装战术甲 + 亮金肩甲边与胸扣（1:1 还原左下角肖像！）
    v.mat(0.56, 0.16);
    v.symBox(0, 2, -3, 3, 5, 3, IRON_DARK);
    v.mat(0.24, 0.88);
    v.symBox(2, 5, -1, 3, 5, 2, BRASS_BRIGHT);
    v.symBox(1, 3, 3, 1, 4, 3, BRASS_BRIGHT);
    v.sym(0, 2, 3, BRASS);
  } else {
    // 雪球队长：白色胸膛 + 军绿横向战术带 + 双竖向鲜红背带（1:1 还原左上角肖像！）
    v.mat(0.68, 0.04);
    v.symBox(0, 4, -2, 3, 4, 3, OLIVE_HELM);
    v.mat(0.62, 0.04);
    v.symBox(2, 2, 3, 2, 5, 3, CRIMSON);
    v.symBox(3, 2, 1, 3, 3, 2, OLIVE_DARK);
  }

  // 2) 两侧阶梯体素扑腾短鸭翅
  v.part('wings');
  v.mat(bodyRough, 0.02);
  v.symBox(3, 2, -2, 4, 5, 1, bodyShade);
  v.symBox(4, 3, -3, 4, 4, 0, bodyTop);
  v.sym(4, 4, -4, bodyTop);

  // 3) 饱满利落体素鸭头（y=6..11 留足开阔眉眼窗，与 2D 肖像神态完全同步！）
  v.part('head');
  v.mat(headRough, headMetal);
  v.symBox(0, 6, -2, 2, 11, 2, headCol);
  v.symBox(3, 7, -1, 3, 11, 1, headCol);
  v.symBox(0, 7, -3, 1, 11, -3, headShade);
  v.mat(0.74, 0.02);
  if (!isMallard) {
    v.symBox(2, 8, 2, 3, 8, 2, pal.blush);
  }

  // 1:1 肖像级厚实整块暖橘体素扁嘴（整洁饱满，绝不加多余暗斑）
  v.mat(0.40, 0.03);
  v.symBox(0, 8, 2, 2, 8, 5, billTop);

  addPortraitVoxHat(v, hat, 12, 3, -2, pal, isBoss, headTop, headRough);

  // 4) 可张合下半片橘鸭嘴 + 粉嫩体素舌头
  v.part('jaw');
  v.mat(0.44, 0.02);
  v.symBox(0, 7, 2, 2, 7, 5, billJaw);
  v.mat(0.42, 0.02);
  v.symBox(0, 7, 3, 1, 7, 4, tongue);
  v.mat();

  return {
    headPivotY: 6.4,
    headPivotZ: 0.3,
    eyeGridY: 10.1,
    eyeGridZ: 2.6,
    spanX: 1.15,
    whiteW: 1.72,
    whiteH: 2.38,
    pupilW: 0.92,
    pupilH: 1.32,
    browW: 2.16,
    browYOff: 1.48,
    browCant: isMallard ? -0.22 : isOfficer ? -0.16 : isYellow ? -0.14 : -0.10,
    jetZ: -3.8,
    arrowTopY: 1.22,
  };
}

/**
 * ② 村霸大鹅帮 + 投诚史诗/传奇大鹅（1:1 对齐【叛逆白霸】与【潮汕狮王】肖像画 + 村霸大鹅与双 Boss）：
 * - 整块船型宽鹅身 + 单块翘鹅尾 + 单层平板大鹅翅
 * - 顺直一体修长鹅颈 + 同截面鹅头 + 干净方整橘鹅喙
 * - 叛逆白霸：钴蓝阶梯战甲护颈鬃 + 头顶鲜红莫西干鸡冠 + 钴蓝金边重甲
 * - 潮汕狮王：暖棕阶梯狮王羽鬃 + 头顶鲜红短冠 + 双筒亮金风镜 + 炭棕金边背心
 */
function populateGooseVox(v: VoxChar, hat: number, slot: number, pal: TeamPalette, isBoss: boolean): EyeSpec {
  const variant = ((slot % 4) + 4) % 4;
  const isLionGoose = variant === 1 && !isBoss;
  const isFriendlyWhiteBoss = pal === TEAM_PAL[0] && !isLionGoose && !isBoss;

  const bodyCol = isLionGoose ? 0xa39282 : 0xf8f9fb;
  const bodyTop = isLionGoose ? 0xc0b0a0 : 0xffffff;
  const neckFront = isLionGoose ? 0xefe5d6 : 0xffffff;
  const maneCol = 0x6b4b38;
  const maneHi = 0x85604a;

  const knobCol = isLionGoose ? 0xd93c1e : 0xf0341c;
  const billCol = isLionGoose ? 0xf5841e : 0xff8c18;
  const billJaw = isLionGoose ? 0xd96e14 : 0xe47410;
  const tongue = 0xf24462;

  const hIdx = ((hat % 4) + 4) % 4;
  v.bone('belly', 'root', 0, 2.0, 0);
  v.bone('wings', 'belly', 0, 4.0, -0.2);
  v.bone('neck', 'belly', 0, 6.0, 0.5);
  v.bone('head', 'neck', 0, 10.0, 0.5);
  v.bone('jaw', 'head', 0, 10.5, 2.2);
  if (hIdx === 2 && !isBoss && !isFriendlyWhiteBoss) {
    v.bone('bandTail', 'head', 0, 15.0, -1.5);
  }

  // 1) 整块宽扁鹅脚掌 + 船型饱满鹅躯 + 专属胸甲
  v.part('belly');
  v.mat(0.46, 0.02);
  v.symBox(1, 0, 0, 3, 0, 3, billCol);
  v.symBox(2, 1, 0, 2, 1, 1, billJaw);

  v.mat(0.76, 0.02);
  v.symBox(0, 2, -4, 3, 5, 3, bodyCol);
  v.symBox(0, 2, 2, 2, 5, 3, neckFront);
  v.symBox(0, 4, -6, 2, 6, -5, bodyTop);

  const isEmperorGoose = isBoss && hat === 3;
  if (isFriendlyWhiteBoss) {
    // 叛逆白霸：钴蓝重装护胸 + 亮金领口与胸扣（1:1 还原肖像！）
    v.mat(0.48, 0.28);
    v.symBox(0, 2, -4, 3, 5, 3, 0x2c56b8);
    v.mat(0.24, 0.88);
    v.symBox(1, 5, 1, 2, 5, 3, BRASS_BRIGHT);
    v.symBox(1, 3, 3, 1, 4, 3, BRASS_BRIGHT);
  } else if (isLionGoose) {
    // 潮汕狮王：炭棕战术背心 + 亮金肩沿与前扣（1:1 还原肖像！）
    v.mat(0.60, 0.14);
    v.symBox(0, 2, -4, 3, 5, 3, 0x3b3536);
    v.mat(0.24, 0.88);
    v.symBox(1, 5, 1, 2, 5, 3, BRASS_BRIGHT);
    v.sym(0, 3, 3, BRASS_BRIGHT);
    v.sym(0, 4, 3, BRASS_BRIGHT);
  } else {
    v.mat(0.42, 0.56);
    v.symBox(0, 4, -4, 3, 4, 3, isEmperorGoose ? 0x8f1616 : IRON_DARK);
    if (isEmperorGoose) {
      v.symBox(0, 5, -4, 3, 5, -2, 0xb81d1d);
    }
    v.mat(0.22, 0.90);
    v.symBox(0, 4, 3, 0, 5, 3, isEmperorGoose ? 0xff4228 : isBoss ? BRASS_BRIGHT : pal.mainBright);
  }

  // 2) 单块干净平板鹅翅
  v.part('wings');
  v.mat(0.76, 0.02);
  v.symBox(4, 3, -3, 4, 5, 1, bodyTop);

  // 3) 顺直一体修长鹅颈（6 格宽 × 4 格厚）
  v.part('neck');
  v.mat(0.76, 0.02);
  v.symBox(0, 6, -1, 2, 9, 2, neckFront);
  if (isLionGoose) {
    // 潮汕狮王标志性棕褐阶梯狮王毛鬃（1:1 还原右下角肖像！）
    v.mat(0.72, 0.02);
    v.symBox(0, 6, -3, 2, 9, -1, maneCol);
    v.symBox(2, 7, -2, 3, 9, 0, maneHi);
  } else if (isFriendlyWhiteBoss) {
    // 叛逆白霸钴蓝阶梯护颈战甲（1:1 还原下中肖像！）
    v.mat(0.44, 0.36);
    v.symBox(0, 6, -3, 2, 9, -1, 0x2c56b8);
    v.symBox(2, 7, -2, 3, 9, -1, 0x3b70e0);
  }

  // 4) 同截面一体鹅头（y=10..14）+ 单块整洁橘鹅喙 + 标志性红冠/额瘤
  v.part('head');
  v.mat(0.76, 0.02);
  v.symBox(0, 10, -1, 2, 14, 2, neckFront);
  if (isLionGoose) {
    // 狮王后脑厚实棕褐鬃毛块
    v.mat(0.72, 0.02);
    v.symBox(0, 10, -3, 2, 14, -1, maneCol);
    v.symBox(2, 10, -2, 3, 14, 0, maneHi);
  } else if (isFriendlyWhiteBoss) {
    // 叛逆白霸：后脑钴蓝阶梯战甲 + 头顶鲜红厚实莫西干冠（1:1 还原下中肖像！）
    v.mat(0.42, 0.38);
    v.symBox(0, 10, -3, 2, 14, -1, 0x3164d4);
    v.symBox(0, 15, -2, 2, 15, 0, 0x4c84f5);
    v.mat(0.42, 0.06);
    v.symBox(0, 15, 1, 1, 16, 2, CRIMSON_HI);
  }
  v.mat(0.74, 0.02);
  v.sym(2, 11, 2, pal.blush);

  // 干净利落方整橘鹅喙（与肖像 100% 一致）
  v.mat(0.40, 0.03);
  v.symBox(0, 11, 3, 1, 11, 5, billCol);

  // 村霸敌鹅与 Boss 保留标志性方整红额瘤（投诚叛逆白霸与狮王按肖像用头顶红冠代替额瘤，面部更干净利落！）
  if (!isFriendlyWhiteBoss && !isLionGoose) {
    v.mat(0.32, 0.04);
    v.symBox(0, 12, 3, 0, 13, isBoss ? 4 : 3, knobCol);
  }

  if (!isFriendlyWhiteBoss) {
    addPortraitVoxHat(v, hat, 15, 2, -1, pal, isBoss, neckFront, 0.76, { isLionGoose });
  }

  // 5) 单块利落下鹅喙 + 内藏红舌
  v.part('jaw');
  v.mat(0.44, 0.02);
  v.symBox(0, 10, 3, 1, 10, 5, billJaw);
  v.mat(0.42, 0.02);
  v.symBox(0, 10, 3, 0, 10, 4, tongue);
  v.mat();

  return {
    headPivotY: 10.0,
    headPivotZ: 0.5,
    eyeGridY: 12.95,
    eyeGridZ: 2.6,
    spanX: 1.48,
    whiteW: 1.54,
    whiteH: 2.26,
    pupilW: 0.88,
    pupilH: 1.24,
    browW: 2.02,
    browYOff: 1.38,
    browCant: -0.24,
    jetZ: -3.2,
    arrowTopY: 1.38,
  };
}

/** ③ 原版经典软萌炮虫（保留供图鉴对照与实验室切换） */
function populateWormVox(v: VoxChar, team: 0 | 1, hat: number, pal: TeamPalette, isBoss: boolean): EyeSpec {
  const skin = team === 0 ? 0xf4a394 : 0xefa7b4;
  const skinLight = team === 0 ? 0xf9bcb0 : 0xf7c2cc;
  const skinRing = team === 0 ? 0xdf8678 : 0xd78998;
  const belly = team === 0 ? 0xfde0d2 : 0xfce3e8;
  const bellyShade = team === 0 ? 0xeec2b0 : 0xeac4cd;

  const hIdx = ((hat % 4) + 4) % 4;
  v.bone('tail', 'root', 0, 1.5, -2.0);
  v.bone('belly', 'root', 0, 2.0, 0);
  v.bone('head', 'belly', 0, 6.2, 0.2);
  if (hIdx === 2 && !isBoss) {
    v.bone('bandTail', 'head', 0, 11.5, -3.0);
  }

  v.part('tail');
  v.mat(0.68, 0.02);
  v.symBox(0, 0, -4, 1, 1, -1, skin);
  v.symBox(0, 1, -5, 1, 2, -3, skinRing);
  v.symBox(0, 2, -6, 0, 4, -5, skinLight);

  v.part('belly');
  v.mat(0.68, 0.02);
  v.symBox(0, 0, -2, 2, 1, 2, skinRing);
  v.symBox(0, 1, -2, 2, 5, 2, skin);
  v.symBox(3, 1, -1, 3, 4, 1, skin);
  v.symBox(0, 1, -3, 1, 4, -3, skinRing);
  v.symBox(0, 1, 2, 1, 4, 3, belly);
  v.symBox(0, 2, 3, 1, 2, 3, bellyShade);
  v.symBox(3, 3, 0, 4, 4, 2, skinLight);
  v.mat(0.62, 0.06);
  v.symBox(0, 5, -2, 2, 5, 2, pal.main);
  v.symBox(3, 4, 0, 3, 5, 1, pal.mainDark);
  v.mat(0.24, 0.88);
  v.symBox(0, 5, 3, 0, 5, 3, BRASS_BRIGHT);

  v.part('head');
  v.mat(0.68, 0.02);
  v.symBox(0, 6, -2, 2, 11, 2, skin);
  v.symBox(3, 7, -1, 3, 10, 1, skin);
  v.symBox(0, 7, -3, 1, 10, -3, skinRing);
  v.symBox(0, 6, 2, 1, 7, 3, skinLight);
  v.symBox(2, 7, 2, 2, 8, 2, pal.blush);

  addPortraitVoxHat(v, hat, 11, 3, -2, pal, isBoss, skinLight, 0.68);

  return {
    headPivotY: 6.2,
    headPivotZ: 0.2,
    eyeGridY: 9.4,
    eyeGridZ: 2.55,
    spanX: 1.05,
    whiteW: 1.75,
    whiteH: 2.7,
    pupilW: 0.92,
    pupilH: 1.34,
    browW: 2.15,
    browYOff: 1.62,
    browCant: 0,
    jetZ: -3.4,
    arrowTopY: 1.2,
  };
}

let sharedDuckovEyeMat: THREE.MeshStandardMaterial | null = null;
let sharedDuckovBrowMat: THREE.MeshStandardMaterial | null = null;
let sharedDuckovBrowGeo: THREE.BufferGeometry | null = null;

function getDuckovEyeMat(): THREE.Material {
  if (!sharedDuckovEyeMat) {
    sharedDuckovEyeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.12,
      metalness: 0.0,
    });
  }
  return sharedDuckovEyeMat;
}

function getDuckovBrowMat(): THREE.Material {
  if (!sharedDuckovBrowMat) {
    sharedDuckovBrowMat = new THREE.MeshStandardMaterial({
      color: 0x231a16,
      roughness: 0.52,
      metalness: 0.0,
    });
  }
  return sharedDuckovBrowMat;
}

function getDuckovBrowGeo(): THREE.BufferGeometry {
  if (!sharedDuckovBrowGeo) {
    // Sleek rounded soft-clay pill bar along X, matching Blender's minimalist stick eyebrow (1 shared InstancedMesh = 1 DC!)
    const g = new THREE.CapsuleGeometry(0.0068, 0.050, 4, 8);
    g.rotateZ(Math.PI / 2);
    sharedDuckovBrowGeo = g;
  }
  return sharedDuckovBrowGeo;
}

function getDuckovBrowRestEuler(charId: string): {
  l: [number, number, number];
  r: [number, number, number];
  scaleX: number;
} {
  // Right-handed Three.js (+X = char left, +Y = up, +Z = forward):
  // +Z rot tilts +X end UP (so for left brow at +X: +Z tilts outer UP / inner DOWN = fierce \ / !)
  const yaw = 0.38; // wrap snugly along curved forehead
  switch (charId) {
    case 'char:duck_snowball':
    case 'char:duck_chonker':
      return { l: [0, yaw, 0], r: [0, -yaw, 0], scaleX: 0.94 };
    case 'char:duck_squeaky':
      return { l: [0, yaw, -0.22], r: [0, -yaw, 0.22], scaleX: 0.80 };
    case 'char:duck_mallard':
      return { l: [0, yaw, 0.42], r: [0, -yaw, -0.42], scaleX: 0.96 };
    case 'char:goose_white_boss':
      return { l: [0, yaw, -0.22], r: [0, -yaw, 0.05], scaleX: 0.74 };
    case 'char:goose_lion_king':
      return { l: [0, yaw, 0.24], r: [0, -yaw, -0.24], scaleX: 0.76 };
    default:
      // Enemy geese, red boss, emperor boss: fierce V-scowl (\ /) sized flush to sleek goose forehead
      return { l: [0, yaw, 0.40], r: [0, -yaw, -0.40], scaleX: 0.80 };
  }
}

function resolveDuckovCharId(
  team: 0 | 1,
  bird: BirdKind,
  hat: number,
  slot: number,
  isBoss: boolean,
): string {
  const hIdx = ((hat % 4) + 4) % 4;
  if (bird === 'duck') {
    const map = ['char:duck_snowball', 'char:duck_squeaky', 'char:duck_mallard', 'char:duck_chonker'];
    return map[hIdx] ?? 'char:duck_snowball';
  }
  if (isBoss) {
    return hat === 3 ? 'char:goose_boss_emperor' : 'char:goose_boss_red';
  }
  const variant = ((slot % 4) + 4) % 4;
  const isLionGoose = variant === 1;
  const isFriendlyWhiteBoss = team === 0 && !isLionGoose;
  if (isLionGoose) return 'char:goose_lion_king';
  if (isFriendlyWhiteBoss) return 'char:goose_white_boss';
  return `char:goose_enemy_${hIdx}`;
}

/** 从 Blender 5.2 导出的 DKV1 软陶平滑模型装配完整 WormRig 骨骼演员（零间隙、共享几何体、支持烤鸭釉面与全动作） */
function buildDuckovBlenderRig(
  charId: string,
  parts: DuckovModelParts,
  team: 0 | 1,
  bird: BirdKind,
  species: SpeciesId,
  pal: TeamPalette,
  isUi: boolean,
  isBoss: boolean,
  showcase: boolean,
  weapon?: WeaponId | null,
): WormRig {
  const disposables: Array<{ dispose(): void }> = [];
  const solidMat = createSmoothActorPbrMat(isUi);
  disposables.push(solidMat);

  const modelRoot = new THREE.Group();
  modelRoot.name = 'duckov_model_root';

  const bones: Record<string, Bone> = {};
  const meshes: THREE.Mesh[] = [];

  const makeBone = (name: string, parent: THREE.Object3D, px: number, py: number, pz: number): Bone => {
    const b = new THREE.Object3D() as Bone;
    b.name = name;
    b.position.set(px, py, pz);
    parent.add(b);
    bones[name] = b;
    return b;
  };

  const attachPart = (
    partName: string,
    parent: THREE.Object3D,
    mat: THREE.Material,
    registerActorMesh: boolean,
    castShadow: boolean,
  ): THREE.Mesh | null => {
    const p = parts[partName];
    if (!p) return null;
    const m = new THREE.Mesh(showcase ? showcaseGeometry(partName, p) : p.geo, mat);
    m.name = partName;
    m.userData.sharedGeo = true;
    m.castShadow = !isUi && castShadow;
    m.receiveShadow = !isUi && registerActorMesh;
    parent.add(m);
    if (registerActorMesh) meshes.push(m);
    return m;
  };

  const piv = (name: string): [number, number, number] => parts[name]?.pivot ?? [0, 0, 0];

  const pBelly = piv('belly');
  const bellyBone = makeBone('belly', modelRoot, pBelly[0], pBelly[1], pBelly[2]);
  const bellyMesh = attachPart('belly', bellyBone, solidMat, true, true);
  if (bellyMesh && !isUi) {
    const depthMat = createSmoothActorDepthMat(solidMat.rigUniforms);
    bellyMesh.customDepthMaterial = depthMat;
    disposables.push(depthMat);
  }

  let wingGripL: THREE.Object3D | undefined;
  let wingGripR: THREE.Object3D | undefined;
  if (parts.wingL && parts.wingR) {
    const pWL = piv('wingL');
    const wingLBone = makeBone('wingL', bellyBone, pWL[0] - pBelly[0], pWL[1] - pBelly[1], pWL[2] - pBelly[2]);
    attachPart('wingL', wingLBone, solidMat, true, false);
    wingGripL = new THREE.Object3D();
    wingGripL.name = 'wing_grip_L';
    wingGripL.position.set(0.052, -0.105, 0.032);
    wingLBone.add(wingGripL);

    const pWR = piv('wingR');
    const wingRBone = makeBone('wingR', bellyBone, pWR[0] - pBelly[0], pWR[1] - pBelly[1], pWR[2] - pBelly[2]);
    attachPart('wingR', wingRBone, solidMat, true, false);
    wingGripR = new THREE.Object3D();
    wingGripR.name = 'wing_grip_R';
    wingGripR.position.set(-0.052, -0.105, 0.032);
    wingRBone.add(wingGripR);
  } else if (parts.wings) {
    const pWings = piv('wings');
    const wingsBone = makeBone('wings', bellyBone, pWings[0] - pBelly[0], pWings[1] - pBelly[1], pWings[2] - pBelly[2]);
    attachPart('wings', wingsBone, solidMat, true, false);
  }

  let headParent: THREE.Object3D = bellyBone;
  let headParentPiv = pBelly;
  if (parts.neck) {
    const pNeck = piv('neck');
    const neckBone = makeBone('neck', bellyBone, pNeck[0] - pBelly[0], pNeck[1] - pBelly[1], pNeck[2] - pBelly[2]);
    attachPart('neck', neckBone, solidMat, true, true);
    headParent = neckBone;
    headParentPiv = pNeck;
  }

  const pHead = piv('head');
  const headBone = makeBone(
    'head',
    headParent,
    pHead[0] - headParentPiv[0],
    pHead[1] - headParentPiv[1],
    pHead[2] - headParentPiv[2],
  );
  attachPart('head', headBone, solidMat, true, true);

  const pJaw = piv('jaw');
  const jawBone = makeBone('jaw', headBone, pJaw[0] - pHead[0], pJaw[1] - pHead[1], pJaw[2] - pHead[2]);
  attachPart('jaw', jawBone, solidMat, true, false);

  if (parts.bandTail) {
    const pBand = piv('bandTail');
    const bandBone = makeBone('bandTail', headBone, pBand[0] - pHead[0], pBand[1] - pHead[1], pBand[2] - pHead[2]);
    attachPart('bandTail', bandBone, solidMat, true, false);
  }

  for (const b of Object.values(bones)) {
    b.rest = { p: b.position.clone(), r: b.rotation.clone(), s: b.scale.clone() };
  }

  // Pure-black minimalist dot/half-dot eyes are merged into `head` (0 extra Draw Call!); keep lightweight pupilL/R anchors
  const pEye = piv('eyeDots');
  const pupilHomeY = pEye[1] - pHead[1];
  const pupilHomeZ = pEye[2] - pHead[2];
  const pupilL = new THREE.Group();
  pupilL.position.set(pEye[0] - pHead[0], pupilHomeY, pupilHomeZ);
  if (parts.eyeDots) {
    attachPart('eyeDots', pupilL, getDuckovEyeMat(), false, false);
  }
  headBone.add(pupilL);

  const pupilR = new THREE.Group();
  headBone.add(pupilR);

  // Expressive minimalist stick eyebrows via single InstancedMesh(2) = 1 Draw Call total!
  const pBrowL = piv('browL');
  const pBrowR = piv('browR');
  const browRest = getDuckovBrowRestEuler(charId);
  // XYZ 欧拉角先在额头切平面内做表情旋转，再将眉条贴合该侧额头的实际坡度。
  for (const side of ['l', 'r'] as const) {
    const n = (side === 'l' ? parts.browL : parts.browR)?.faceNormal;
    if (!n) continue;
    browRest[side][0] = Math.atan2(-n.y, n.z);
    browRest[side][1] = Math.atan2(n.x, Math.hypot(n.y, n.z));
  }
  const browInst = new THREE.InstancedMesh(getDuckovBrowGeo(), getDuckovBrowMat(), 2);
  browInst.userData.sharedGeo = true;
  browInst.castShadow = false;
  browInst.receiveShadow = false;
  browInst.frustumCulled = false;
  headBone.add(browInst);

  const browPivotL = new THREE.Object3D();
  browPivotL.position.set(pBrowL[0] - pHead[0], pBrowL[1] - pHead[1], pBrowL[2] - pHead[2]);
  browPivotL.rotation.set(browRest.l[0], browRest.l[1], browRest.l[2]);
  const browL = new THREE.Object3D();
  browPivotL.add(browL);

  const browPivotR = new THREE.Object3D();
  browPivotR.position.set(pBrowR[0] - pHead[0], pBrowR[1] - pHead[1], pBrowR[2] - pHead[2]);
  browPivotR.rotation.set(browRest.r[0], browRest.r[1], browRest.r[2]);
  const browR = new THREE.Object3D();
  browPivotR.add(browR);
  headBone.add(browPivotL, browPivotR);

  const _bm4 = new THREE.Matrix4();
  const _bq = new THREE.Quaternion();
  const _bs = new THREE.Vector3(browRest.scaleX, 1, 1);
  const _bp = new THREE.Vector3();
  const _be = new THREE.Euler();
  const syncFace = () => {
    _bp.copy(browPivotL.position).add(browL.position);
    _be.set(
      browPivotL.rotation.x + browL.rotation.x,
      browPivotL.rotation.y + browL.rotation.y,
      browPivotL.rotation.z + browL.rotation.z,
    );
    _bq.setFromEuler(_be);
    _bm4.compose(_bp, _bq, _bs);
    browInst.setMatrixAt(0, _bm4);

    _bp.copy(browPivotR.position).add(browR.position);
    _be.set(
      browPivotR.rotation.x + browR.rotation.x,
      browPivotR.rotation.y + browR.rotation.y,
      browPivotR.rotation.z + browR.rotation.z,
    );
    _bq.setFromEuler(_be);
    _bm4.compose(_bp, _bq, _bs);
    browInst.setMatrixAt(1, _bm4);
    browInst.instanceMatrix.needsUpdate = true;
  };
  syncFace();

  // Back-mounted twin thruster jetpack (tucked snugly flush against back with zero air gap!)
  const jetpackGroup = new THREE.Group();
  jetpackGroup.name = 'jetpack_back';
  jetpackGroup.position.set(0, 0.14, -0.22);
  jetpackGroup.rotation.y = Math.PI;
  jetpackGroup.scale.setScalar(0.84);
  jetpackGroup.visible = false;

  const jetMesh = buildWeaponMesh('jetpack', { ui: isUi, rawScale: true });
  jetMesh.traverse(o => {
    const m = o as THREE.Mesh;
    if (m.isMesh) m.castShadow = false;
  });
  jetpackGroup.add(jetMesh);

  const flameGeo = new THREE.ConeGeometry(0.068, 0.28, 10);
  flameGeo.rotateX(Math.PI);
  flameGeo.translate(0, -0.14, 0);
  const flameMat = glow(0xff9426, 2.2);
  disposables.push(flameGeo, flameMat);

  const jetFlameL = new THREE.Mesh(flameGeo, flameMat);
  jetFlameL.position.set(-0.125, -0.26, 0);
  const jetFlameR = new THREE.Mesh(flameGeo, flameMat);
  jetFlameR.position.set(0.125, -0.26, 0);
  jetpackGroup.add(jetFlameL, jetFlameR);
  bellyBone.add(jetpackGroup);

  const root = new THREE.Group();
  root.name = `bird_rig_${bird}_${team}`;

  const turnGroup = new THREE.Group();
  turnGroup.name = 'turn_group';
  turnGroup.rotation.y = 0.88;
  turnGroup.add(modelRoot);
  root.add(turnGroup);

  // Battle handheld weapon pivot synced 1:1 to live leading wingGrip socket
  const aimPivot = new THREE.Group();
  aimPivot.name = 'aim_pivot';
  aimPivot.position.set(0.24, 0.28, -0.14);
  root.add(aimPivot);

  const weaponHolder = new THREE.Group();
  weaponHolder.name = 'weapon_holder';
  aimPivot.add(weaponHolder);

  if (weapon && weapon !== 'jetpack') {
    const wm = buildWeaponMesh(weapon, { ui: isUi, rawScale: true });
    weaponHolder.add(wm);
  } else if (weapon === 'jetpack') {
    jetpackGroup.visible = true;
  }

  const arrowTopY = bird === 'goose' ? (isBoss ? 1.48 : 1.32) : 1.16;
  const arrowMarker = new THREE.Group();
  arrowMarker.name = 'active_arrow';
  arrowMarker.position.set(0, arrowTopY, 0);
  arrowMarker.visible = false;

  const stemGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.16, 12);
  stemGeo.translate(0, 0.15, 0);
  const collarGeo = new THREE.CylinderGeometry(0.088, 0.088, 0.045, 14);
  collarGeo.translate(0, 0.055, 0);
  const tipGeo = new THREE.ConeGeometry(0.155, 0.22, 12);
  tipGeo.rotateX(Math.PI);
  tipGeo.translate(0, -0.06, 0);
  const arrowGeo = mergeColoredParts([
    { geo: stemGeo, color: pal.mainBright },
    { geo: collarGeo, color: BRASS_BRIGHT },
    { geo: tipGeo, color: pal.mainBright },
  ]);
  disposables.push(arrowGeo);

  const arrowMesh = new THREE.Mesh(arrowGeo, getArrowMat());
  arrowMesh.castShadow = false;
  arrowMesh.receiveShadow = false;
  arrowMarker.add(arrowMesh);
  root.add(arrowMarker);

  const spineMeta = parts.belly?.spineMeta ?? {
    y0: bird === 'goose' ? 0.21 : 0.155,
    y1: bird === 'goose' ? 0.53 : 0.275,
    yHead: pHead[1] - pBelly[1],
    zHead: pHead[2] - pBelly[2],
    isGoose: bird === 'goose',
  };
  solidMat.rigUniforms.uSpineSpec.value.set(
    spineMeta.y0,
    spineMeta.y1,
    spineMeta.yHead,
    spineMeta.zHead,
  );
  headBone.rotation.order = 'YXZ';
  const headRestP = headBone.rest ? headBone.rest.p.clone() : headBone.position.clone();
  const spineLen = Math.max(0.08, spineMeta.yHead - spineMeta.y0);
  const maxSpX = spineMeta.isGoose ? 0.56 : 0.36;
  const maxSpY = spineMeta.isGoose ? 0.64 : 0.48;
  const maxSpZ = spineMeta.isGoose ? 0.42 : 0.34;
  const maxShZ = spineMeta.isGoose ? 0.13 : 0.042;
  const maxShY = spineMeta.isGoose ? 0.065 : 0.036;
  const clampR = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

  const applyElasticPose = (pose: ElasticRigPose) => {
    const u = solidMat.rigUniforms;
    const spX = clampR(pose.spineX ?? 0, -maxSpX, maxSpX);
    const spY = clampR(pose.spineY ?? 0, -maxSpY, maxSpY);
    const spZ = clampR(pose.spineZ ?? 0, -maxSpZ, maxSpZ);
    const shX = clampR(pose.neckShiftX ?? 0, -0.05, 0.05);
    const shY = clampR(pose.neckShiftY ?? 0, -maxShY, maxShY);
    const shZ = clampR(pose.neckShiftZ ?? 0, -0.055, maxShZ);

    const dx = -Math.sin(spZ * 0.55) * spineLen * 0.58 + shX;
    const dz = Math.sin(spX * 0.55) * spineLen * 0.64 + shZ;
    const dy = -(1 - Math.cos(spX * 0.55) * Math.cos(spZ * 0.55)) * spineLen * 0.36 + shY;

    u.uSpineRot.value.set(spX, spY, spZ);
    u.uSpineShift.value.set(dx, dy, dz);
    if (!bones.neck) {
      headBone.position.set(headRestP.x + dx, headRestP.y + dy, headRestP.z + dz);
      headBone.rotation.set(spX, spY, spZ, 'YXZ');
    }

    const fL = pose.footL;
    if (fL) u.uFootL.value.set(fL[0], fL[1], fL[2], fL[3]);
    else u.uFootL.value.set(0, 0, 0, 0);

    const fR = pose.footR;
    if (fR) u.uFootR.value.set(fR[0], fR[1], fR[2], fR[3]);
    else u.uFootR.value.set(0, 0, 0, 0);

    u.uTailWag.value.set(pose.tailYaw ?? 0, pose.tailPitch ?? 0, 0, 0);
    u.uEyeState.value.set(
      clampR(pose.blink ?? 0, 0, 1),
      clampR(pose.eyeMood ?? 0, -1, 1),
      clampR(pose.eyeScale ?? 1, 0.65, 1.35),
      clampR(pose.eyeLookY ?? 0, -1, 1),
    );
    u.uEyeLookX.value = clampR(pose.eyeLookX ?? 0, -1, 1);
    u.uFlash.value = clampR(pose.flash ?? 0, 0, 1);
  };

  return {
    charId,
    isDuckov: true,
    species,
    bird,
    veggieCurved: false,
    root,
    turnGroup,
    bones,
    meshes,
    solidMat,
    pupilHomeY,
    pupilHomeZ,
    browL,
    browR,
    pupilL,
    pupilR,
    syncFace,
    applyElasticPose,
    jetpackGroup,
    jetFlameL,
    jetFlameR,
    wingGripL,
    wingGripR,
    aimPivot,
    weaponHolder,
    arrowMarker,
    dispose() {
      root.parent?.remove(root);
      modelRoot.traverse(o => {
        const m = o as THREE.Mesh;
        if (m.isMesh && !m.userData.sharedGeo) m.geometry.dispose();
      });
      weaponHolder.traverse(o => {
        const m = o as THREE.Mesh;
        if (m.isMesh && !m.userData.sharedGeo) m.geometry.dispose();
      });
      for (const d of disposables) d.dispose();
    },
  };
}

/** 构建单只《逃离鸭科夫》Blender 软陶肥鸭 / 大鹅 / 经典炮虫完整骨骼演员 */
export function buildWormRig(
  team: 0 | 1,
  hat: number,
  opts?: {
    ui?: boolean;
    showcase?: boolean;
    weapon?: WeaponId | null;
    species?: SpeciesId;
    bird?: BirdKind;
    slot?: number;
    isBoss?: boolean;
  },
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
  const pal = TEAM_PAL[team] ?? TEAM_PAL[0];

  // 优先装配 Blender 5.2《逃离鸭科夫》软陶平滑模型（保留经典炮虫走原版体素对照）
  if (species !== 'worm') {
    const charId = resolveDuckovCharId(team, bird, hat, slot, isBoss);
    const dkvParts = getDuckovModel(charId);
    if (dkvParts) {
      return buildDuckovBlenderRig(charId, dkvParts, team, bird, species, pal, isUi, isBoss, !!opts?.showcase, opts?.weapon);
    }
  }

  const s = WORM_CELL;

  const v = new VoxChar(s);
  const eyeSpec =
    species === 'worm'
      ? populateWormVox(v, team, hat, pal, isBoss)
      : bird === 'goose'
        ? populateGooseVox(v, hat, slot, pal, isBoss)
        : populateDuckVox(v, hat, slot, pal, isBoss);

  const built = v.build({
    jitter: 0.0,
    glow: 2.0,
    rim: 0.36,
    self: 0.08,
    edge: 0.14,
  });

  const disposables: Array<{ dispose(): void }> = [];
  const solidMat = createActorPbrMat(isUi);
  disposables.push(solidMat);

  for (const m of built.meshes) {
    m.material = solidMat;
    m.castShadow = !isUi && (m.name === 'belly' || m.name === 'head');
    m.receiveShadow = !isUi;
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

  // 1. 双白方盒眼球直接并入 head 几何体（0 额外 Draw Call）
  const headBone = built.bones.head;
  const ey = (eyeSpec.eyeGridY - eyeSpec.headPivotY) * s;
  const ez = (eyeSpec.eyeGridZ - eyeSpec.headPivotZ) * s;

  const eyeLGeo = new THREE.BoxGeometry(eyeSpec.whiteW * s, eyeSpec.whiteH * s, 1.12 * s).translate(
    -eyeSpec.spanX * s,
    ey,
    ez,
  );
  const eyeRGeo = new THREE.BoxGeometry(eyeSpec.whiteW * s, eyeSpec.whiteH * s, 1.12 * s).translate(
    eyeSpec.spanX * s,
    ey,
    ez,
  );
  const headMesh = built.meshes.find(m => m.name === 'head');
  if (headMesh) {
    appendBoxesIntoVoxGeo(headMesh.geometry, [eyeLGeo, eyeRGeo], 0xfcfdff, [0.24, 0.02]);
  }
  eyeLGeo.dispose();
  eyeRGeo.dispose();

  // 2. 方盒黑瞳孔 + 双像素白高光（合并 1 Draw Call）
  const pxSpan = eyeSpec.spanX + 0.06;
  const pL = new THREE.BoxGeometry(eyeSpec.pupilW * s, eyeSpec.pupilH * s, 0.44 * s);
  pL.translate(-pxSpan * s, 0, 0);
  const pR = new THREE.BoxGeometry(eyeSpec.pupilW * s, eyeSpec.pupilH * s, 0.44 * s);
  pR.translate(pxSpan * s, 0, 0);

  const glintBig = 0.36 * s;
  const glintSmall = 0.2 * s;
  const gL1 = new THREE.BoxGeometry(glintBig, glintBig, 0.52 * s);
  gL1.translate((-pxSpan + 0.17) * s, 0.3 * s, 0.05 * s);
  const gR1 = new THREE.BoxGeometry(glintBig, glintBig, 0.52 * s);
  gR1.translate((pxSpan + 0.17) * s, 0.3 * s, 0.05 * s);
  const gL2 = new THREE.BoxGeometry(glintSmall, glintSmall, 0.5 * s);
  gL2.translate((-pxSpan - 0.16) * s, -0.26 * s, 0.04 * s);
  const gR2 = new THREE.BoxGeometry(glintSmall, glintSmall, 0.5 * s);
  gR2.translate((pxSpan - 0.16) * s, -0.26 * s, 0.04 * s);

  const pupilsMergedGeo = mergeColoredParts([
    { geo: pL, color: 0x10131c },
    { geo: pR, color: 0x10131c },
    { geo: gL1, color: 0xffffff, mul: 1.2 },
    { geo: gR1, color: 0xffffff, mul: 1.2 },
    { geo: gL2, color: 0xdcf2ff, mul: 1.05 },
    { geo: gR2, color: 0xdcf2ff, mul: 1.05 },
  ]);
  disposables.push(pupilsMergedGeo);

  const pupilHomeY = ey - 0.08 * s;
  const pupilHomeZ = ez + 0.58 * s;
  const pupilL = new THREE.Group();
  pupilL.position.set(0, pupilHomeY, pupilHomeZ);
  const pupilsMesh = new THREE.Mesh(pupilsMergedGeo, getPupilMat());
  pupilsMesh.castShadow = false;
  pupilsMesh.receiveShadow = false;
  pupilL.add(pupilsMesh);
  headBone.add(pupilL);

  const pupilR = new THREE.Group();
  headBone.add(pupilR);

  // 3. 方盒立体双粗眉（单 InstancedMesh(2) = 1 Draw Call）
  const browGeo = new THREE.BoxGeometry(eyeSpec.browW * s, 0.68 * s, 0.86 * s);
  disposables.push(browGeo);
  const browInst = new THREE.InstancedMesh(browGeo, getBrowMat(isUi), 2);
  browInst.castShadow = false;
  browInst.receiveShadow = false;
  browInst.frustumCulled = false;
  headBone.add(browInst);

  const browL = new THREE.Object3D();
  const browR = new THREE.Object3D();
  const browPivotL = new THREE.Object3D();
  const browPivotR = new THREE.Object3D();
  browPivotL.position.set((-eyeSpec.spanX - 0.1) * s, ey + eyeSpec.browYOff * s, ez + 0.46 * s);
  browPivotR.position.set((eyeSpec.spanX + 0.1) * s, ey + eyeSpec.browYOff * s, ez + 0.46 * s);
  browPivotL.rotation.z = eyeSpec.browCant;
  browPivotR.rotation.z = -eyeSpec.browCant;
  browPivotL.add(browL);
  browPivotR.add(browR);
  headBone.add(browPivotL, browPivotR);

  const _bm4 = new THREE.Matrix4();
  const _bq = new THREE.Quaternion();
  const _bs = new THREE.Vector3(1, 1, 1);
  const _bp = new THREE.Vector3();
  const _be = new THREE.Euler();
  const syncFace = () => {
    _bp.copy(browPivotL.position).add(browL.position);
    _be.set(browL.rotation.x, browL.rotation.y, browPivotL.rotation.z + browL.rotation.z);
    _bq.setFromEuler(_be);
    _bm4.compose(_bp, _bq, _bs);
    browInst.setMatrixAt(0, _bm4);

    _bp.copy(browPivotR.position).add(browR.position);
    _be.set(browR.rotation.x, browR.rotation.y, browPivotR.rotation.z + browR.rotation.z);
    _bq.setFromEuler(_be);
    _bm4.compose(_bp, _bq, _bs);
    browInst.setMatrixAt(1, _bm4);
    browInst.instanceMatrix.needsUpdate = true;
  };
  syncFace();

  // 4. 背部双联体素喷火背囊 + 方块喷口烈焰
  const jetpackGroup = new THREE.Group();
  jetpackGroup.name = 'jetpack_back';
  jetpackGroup.position.set(0, 1.6 * s, eyeSpec.jetZ * s);
  jetpackGroup.rotation.y = Math.PI;
  jetpackGroup.scale.setScalar(0.84);
  jetpackGroup.visible = false;

  const jetMesh = buildWeaponMesh('jetpack', { ui: isUi });
  jetMesh.traverse(o => {
    const m = o as THREE.Mesh;
    if (m.isMesh) m.castShadow = false;
  });
  jetpackGroup.add(jetMesh);

  const flameGeo = new THREE.BoxGeometry(0.11, 0.28, 0.11);
  flameGeo.translate(0, -0.14, 0);
  const flameMat = glow(0xff9426, 2.2);
  disposables.push(flameGeo, flameMat);

  const jetFlameL = new THREE.Mesh(flameGeo, flameMat);
  jetFlameL.position.set(-0.105, -0.24, 0);
  const jetFlameR = new THREE.Mesh(flameGeo, flameMat);
  jetFlameR.position.set(0.105, -0.24, 0);
  jetpackGroup.add(jetFlameL, jetFlameR);
  built.bones.belly.add(jetpackGroup);

  // 5. 根层级、转向节点、前景持枪支点与棱角体素队色指示箭头
  const root = new THREE.Group();
  root.name = `bird_rig_${species === 'worm' ? 'worm' : bird}_${team}`;

  const turnGroup = new THREE.Group();
  turnGroup.name = 'turn_group';
  turnGroup.rotation.y = 1.15;
  turnGroup.add(built.root);
  root.add(turnGroup);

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

  const arrowMarker = new THREE.Group();
  arrowMarker.name = 'active_arrow';
  arrowMarker.position.set(0, eyeSpec.arrowTopY, 0);
  arrowMarker.visible = false;

  const stemGeo = new THREE.BoxGeometry(0.11, 0.16, 0.11);
  stemGeo.translate(0, 0.15, 0);
  const collarGeo = new THREE.BoxGeometry(0.17, 0.05, 0.17);
  collarGeo.translate(0, 0.055, 0);
  const tipGeo = new THREE.ConeGeometry(0.17, 0.22, 4);
  tipGeo.rotateY(Math.PI / 4);
  tipGeo.rotateX(Math.PI);
  tipGeo.translate(0, -0.06, 0);
  const arrowGeo = mergeColoredParts([
    { geo: stemGeo, color: pal.mainBright },
    { geo: collarGeo, color: BRASS_BRIGHT },
    { geo: tipGeo, color: pal.mainBright },
  ]);
  disposables.push(arrowGeo);

  const arrowMesh = new THREE.Mesh(arrowGeo, getArrowMat());
  arrowMesh.castShadow = false;
  arrowMesh.receiveShadow = false;
  arrowMarker.add(arrowMesh);
  root.add(arrowMarker);

  const applyElasticPose = (pose: ElasticRigPose) => {
    solidMat.rigUniforms.uFlash.value = Math.max(0, Math.min(1, pose.flash ?? 0));
    if (built.bones.head) {
      built.bones.head.rotation.x += (pose.spineX ?? 0) * 0.65;
      built.bones.head.rotation.y += (pose.spineY ?? 0) * 0.65;
      built.bones.head.rotation.z += (pose.spineZ ?? 0) * 0.65;
    }
    const blink = Math.max(0, Math.min(1, pose.blink ?? 0));
    const esc = Math.max(0.7, Math.min(1.3, pose.eyeScale ?? 1));
    pupilL.scale.set(esc, esc * (1 - blink * 0.85), 1);
  };

  return {
    charId: species === 'worm' ? 'char:worm' : resolveDuckovCharId(team, bird, hat, slot, isBoss),
    isDuckov: false,
    species,
    bird,
    veggieCurved: false,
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
    applyElasticPose,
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
        if (m.isMesh && !m.userData.sharedGeo) m.geometry.dispose();
      });
      weaponHolder.traverse(o => {
        const m = o as THREE.Mesh;
        if (m.isMesh && !m.userData.sharedGeo) m.geometry.dispose();
      });
      for (const d of disposables) d.dispose();
    },
  };
}

/** 构建用于 3D UI 展台（结算纪念台 / 营地主界面）的 1:1 肖像级 PBR 倒角体素微缩模型标本 */
export function buildWormSpecimen(
  team: 0 | 1,
  hat: number,
  weapon: WeaponId | null = 'bazooka',
  species: SpeciesId = 'duck',
  opts?: { bird?: BirdKind; slot?: number; isBoss?: boolean },
): THREE.Group {
  const rig = buildWormRig(team, hat, {
    ui: true,
    weapon,
    species,
    bird: opts?.bird,
    slot: opts?.slot,
    isBoss: opts?.isBoss,
  });
  rig.turnGroup.rotation.y = 0.24;
  applyShowcaseWeaponPose(rig, weapon ?? null, { noShadow: true });
  return rig.root;
}
