// 高清 3D Low-Poly / 体素微缩景观场景（worm-03）：
// 1. 大气渐变天穹 + 暖阳日冕
// 2. 三层视差动态远景（远山折面群峰 + 主题地标岛屿[旋转灯塔/随风木风车/飞瀑/帆船/海鸥 | 港口龙门吊/船坞/拖船/涡轮雷达 | 喷发熔岩活火山/黑曜石断桥/悬浮余烬] + 多面体体积浮云）
// 3. 3D 折面凿刻岩层 + 悬挑草檐/钢檐 + 真实圆弧烧灼弹坑（连续 SDF + Marching Squares 水密挤压）
// 4. 随爆炸地形实时崩毁的前景岛面 3D 生态地物（低多边形松林、花草簇、木栏杆、巨石、码头桩、钢梁护栏、发光晶簇、溶洞钟乳与提灯）
// 5. Low-Poly 折面波浪高光海面 + 透明水族横截面 + 贴岸浪花 + 高精度低多边形油桶/地雷/降落伞箱/钢盔石碑
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { scene, camera } from '../engine/world';
import { setRim } from '../look/toon';
import {
  applyBiomePbrEnv,
  getContactShadowTex,
  getRenderLookPreset,
  getSharedPbrMat,
  inferPbrFromColor,
  RENDER_LOOK,
  type RenderLookId,
} from '../look/pbr';
import { getDuckovModel } from './duckovModels';
import { CELL, GW, GH, HALF_W, type BiomeId } from '../../core/worm/data';
import { FNX, FNY, FSTEP, type Terrain } from '../../core/worm/terrain';
import type { Sim } from '../../core/worm/sim';

export interface ArenaView {
  root: THREE.Group;
  sun: THREE.DirectionalLight;
  water: THREE.Mesh;
  rebuildTerrain(terrain: Terrain): void;
  refreshLook(sim: Sim): void;
  sync(sim: Sim, time: number, camX: number, camY: number): void;
  dispose(): void;
}

// ================================================================ 三大地貌主题高清调色板

interface BiomeLook {
  skyZenith: number;
  skyMid: number;
  skyHorizon: number;
  sunDisc: number;
  sunPos: [number, number];
  fog: number;
  fogDensity: number;
  hemiSky: number;
  hemiGround: number;
  sunColor: number;
  sunIntensity: number;
  fillColor: number;
  rimColor: number;
  // 前景岛礁分层与檐盖
  capTop: number;
  capRim: number;
  midBands: [number, number, number];
  pillarAccent?: number;
  deepBands: [number, number];
  magmaVein?: number;
  // 海洋调色
  waterShallow: number;
  waterDeep: number;
  waterCut: number;
  waterSpec: number;
  foam: number;
  // 远景与云层
  farMount: number;
  farCap: number;
  midRock: number;
  midCap: number;
  vistaAccent: number;
  cloudTop: number;
  cloudBot: number;
}

const BIOME_LOOKS: Record<BiomeId, BiomeLook> = {
  meadow: {
    skyZenith: 0x1868cf,
    skyMid: 0x4caef5,
    skyHorizon: 0xfff1d2,
    sunDisc: 0xfff8d8,
    sunPos: [-0.28, 0.32],
    fog: 0x7acaf2,
    fogDensity: 0.0014,
    hemiSky: 0xc2e2fc,
    hemiGround: 0x9c6240,
    sunColor: 0xffe8cb,
    sunIntensity: 2.38,
    fillColor: 0x74bcff,
    rimColor: 0xb2e2ff,
    capTop: 0x4ec23b,
    capRim: 0x339926,
    midBands: [0xc78048, 0xab6734, 0x8c4f24],
    deepBands: [0x3f4d66, 0x2d384d],
    waterShallow: 0x16bed6,
    waterDeep: 0x0a568f,
    waterCut: 0x128cb5,
    waterSpec: 0xfff6d2,
    foam: 0xf7feff,
    farMount: 0x5689b5,
    farCap: 0xeaf6ff,
    midRock: 0x8c5e3e,
    midCap: 0x4ab83b,
    vistaAccent: 0xe64032,
    cloudTop: 0xffffff,
    cloudBot: 0xc6e4fa,
  },
  rust: {
    skyZenith: 0x1c4170,
    skyMid: 0x4682b0,
    skyHorizon: 0xffa862,
    sunDisc: 0xffdc9c,
    sunPos: [0.3, 0.24],
    fog: 0x74a9cc,
    fogDensity: 0.0016,
    hemiSky: 0xd0e8fa,
    hemiGround: 0x5c4033,
    sunColor: 0xffe6c4,
    sunIntensity: 2.45,
    fillColor: 0x74addc,
    rimColor: 0xffcc92,
    capTop: 0x527a99,
    capRim: 0x3a5b75,
    midBands: [0xc4643a, 0xa64e29, 0x873b1d],
    pillarAccent: 0x42596e,
    deepBands: [0x303c4a, 0x212a36],
    waterShallow: 0x18a2b0,
    waterDeep: 0x0b4861,
    waterCut: 0x12788c,
    waterSpec: 0xffdca4,
    foam: 0xe8fafc,
    farMount: 0x466b87,
    farCap: 0x7397b0,
    midRock: 0x4b5d6e,
    midCap: 0x5d85a3,
    vistaAccent: 0xf09c24,
    cloudTop: 0xfff6ec,
    cloudBot: 0xb2d2e6,
  },
  magma: {
    skyZenith: 0x1a0b29,
    skyMid: 0x82203b,
    skyHorizon: 0xff6e24,
    sunDisc: 0xffc262,
    sunPos: [0.05, 0.28],
    fog: 0x6e2836,
    fogDensity: 0.0017,
    hemiSky: 0xffbe96,
    hemiGround: 0x4a1a20,
    sunColor: 0xffd8a8,
    sunIntensity: 2.45,
    fillColor: 0xdc6248,
    rimColor: 0xffa25c,
    capTop: 0x45385c,
    capRim: 0x2e2440,
    midBands: [0x70303d, 0x57222d, 0x3e1720],
    deepBands: [0x2c141c, 0x1f0d13],
    magmaVein: 0xff5c18,
    waterShallow: 0xff661a,
    waterDeep: 0x991808,
    waterCut: 0xd93c10,
    waterSpec: 0xffea78,
    foam: 0xffd242,
    farMount: 0x421b2b,
    farCap: 0x732c3d,
    midRock: 0x361723,
    midCap: 0x522637,
    vistaAccent: 0xff6618,
    cloudTop: 0xffc2a6,
    cloudBot: 0x753042,
  },
};

const _hslCol = new THREE.Color();
const _hslTmp = { h: 0, s: 0, l: 0 };

function tuneHexSatLum(hex: number, satMul: number, lumMul: number): number {
  _hslCol.setHex(hex);
  _hslCol.getHSL(_hslTmp);
  _hslCol.setHSL(
    _hslTmp.h,
    Math.max(0, Math.min(1, _hslTmp.s * satMul)),
    Math.max(0.03, Math.min(0.96, _hslTmp.l * lumMul)),
  );
  return _hslCol.getHex();
}

function resolveBiomeLook(biome: BiomeId): BiomeLook {
  const base = BIOME_LOOKS[biome] ?? BIOME_LOOKS.meadow;
  const preset = getRenderLookPreset();
  if (biome === 'meadow') {
    const m = preset.arena.meadow;
    return {
      ...base,
      skyZenith: m.skyZenith,
      skyMid: m.skyMid,
      skyHorizon: m.skyHorizon,
      fog: m.fog,
      sunColor: m.sunColor,
      hemiSky: m.hemiSky,
      hemiGround: m.hemiGround,
      capTop: m.capTop,
      capRim: m.capRim,
      midBands: m.midBands,
      deepBands: m.deepBands,
      waterShallow: m.waterShallow,
      waterDeep: m.waterDeep,
      waterCut: m.waterCut,
      midRock: m.midRock,
      midCap: m.midCap,
    };
  }
  const sm = preset.arena.otherTerrainSat;
  const lm = preset.arena.otherTerrainLum;
  return {
    ...base,
    capTop: tuneHexSatLum(base.capTop, sm, lm),
    capRim: tuneHexSatLum(base.capRim, sm, lm),
    midBands: [
      tuneHexSatLum(base.midBands[0], sm, lm),
      tuneHexSatLum(base.midBands[1], sm, lm),
      tuneHexSatLum(base.midBands[2], sm, lm),
    ],
    deepBands: [
      tuneHexSatLum(base.deepBands[0], sm, lm),
      tuneHexSatLum(base.deepBands[1], sm, lm),
    ],
    midRock: tuneHexSatLum(base.midRock, sm, lm),
    midCap: tuneHexSatLum(base.midCap, sm, lm),
  };
}

// ================================================================ Low-Poly 折面几何构建工具库

interface GeoBucket {
  solid: THREE.BufferGeometry[];
  glow: THREE.BufferGeometry[];
}

const _tmpMat4 = new THREE.Matrix4();
const _tmpQuat = new THREE.Quaternion();
const _tmpEuler = new THREE.Euler();
const _tmpPos = new THREE.Vector3();
const _tmpScl = new THREE.Vector3();
const _tmpCol = new THREE.Color();
const _tmpCol2 = new THREE.Color();

let sharedLowPolyMat: THREE.Material | null = null;
let sharedGlowMat: THREE.Material | null = null;
let sharedCloudMat: THREE.Material | null = null;
let sharedGrassTuftGeo: THREE.BufferGeometry | null = null;
let sharedGrassTuftMat: THREE.MeshStandardMaterial | null = null;
const GRASS_UNIFORMS = {
  uTime: { value: 0 },
  uWind: { value: 0 },
};

function getSoftCloudMat(): THREE.Material {
  if (!sharedCloudMat) {
    sharedCloudMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      emissive: 0x425b7d,
      emissiveIntensity: 0.20,
      roughness: 0.90,
      metalness: 0.0,
      envMapIntensity: 0.32,
    });
  }
  return sharedCloudMat;
}

/** 单 Draw Call 3D 风吹嫩草簇几何体（4 瓣丰茂弧弯嫩草叶 + 底部墨绿到叶尖阳光嫩黄渐变） */
function getGrassTuftGeo(): THREE.BufferGeometry {
  if (sharedGrassTuftGeo) return sharedGrassTuftGeo;
  const blades: THREE.BufferGeometry[] = [];
  const specs: Array<[number, number, number, number, number, number]> = [
    [-0.10, 0.03, 0.30, 0.24, 0.125, 0.46],
    [0.10, -0.03, -0.28, -0.35, 0.125, 0.44],
    [0.0, 0.08, 0.06, 0.85, 0.135, 0.52],
    [-0.03, -0.09, -0.16, -1.15, 0.115, 0.40],
  ];
  const cBot = new THREE.Color(0x367d26);
  const cTop = new THREE.Color(0xa6ec52);
  for (const [ox, oz, rz, ry, r, h] of specs) {
    const g = new THREE.ConeGeometry(r, h, 4, 2).toNonIndexed();
    g.translate(0, h * 0.46, 0);
    // 顶部轻微弧形弯折，更有活体嫩草感
    const pa = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pa.count; i++) {
      const py = pa.getY(i);
      const t = Math.max(0, Math.min(1, py / h));
      pa.setX(i, pa.getX(i) + t * t * 0.075 * (rz >= 0 ? 1 : -1));
    }
    g.rotateZ(rz);
    g.rotateY(ry);
    g.translate(ox, -0.02, oz);
    g.computeVertexNormals();
    for (const k of Object.keys(g.attributes)) {
      if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    }
    const count = pa.count;
    const cols = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const t = Math.max(0, Math.min(1, (pa.getY(i) + 0.02) / h));
      cols[i * 3] = cBot.r + (cTop.r - cBot.r) * t;
      cols[i * 3 + 1] = cBot.g + (cTop.g - cBot.g) * t;
      cols[i * 3 + 2] = cBot.b + (cTop.b - cBot.b) * t;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    blades.push(g);
  }
  const merged = mergeGeometries(blades, false)!;
  for (const g of blades) g.dispose();
  merged.computeBoundingSphere();
  sharedGrassTuftGeo = merged;
  return merged;
}

/** GPU 顶点风吹摆动 3D 嫩草材质（0 CPU 每帧循环开销、接收真实阴影与风力实时联动！） */
function getGrassTuftMat(): THREE.MeshStandardMaterial {
  if (sharedGrassTuftMat) return sharedGrassTuftMat;
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.72,
    metalness: 0.0,
    envMapIntensity: 0.42,
  });
  mat.onBeforeCompile = sh => {
    sh.uniforms.uTime = GRASS_UNIFORMS.uTime;
    sh.uniforms.uWind = GRASS_UNIFORMS.uWind;
    sh.vertexShader =
      'uniform float uTime;\nuniform float uWind;\n' +
      sh.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float gH = clamp(position.y / 0.36, 0.0, 1.0);
        vec3 gOrigin = vec3(0.0);
        #ifdef USE_INSTANCING
          gOrigin = instanceMatrix[3].xyz;
        #endif
        float gSway = sin(uTime * 2.7 + gOrigin.x * 0.92 + gOrigin.z * 1.45) * 0.088
                    + sin(uTime * 5.1 + gOrigin.x * 2.25) * 0.028;
        transformed.x += (gSway + uWind * 0.13) * gH * gH;
        transformed.z += cos(uTime * 2.2 + gOrigin.x * 1.18) * 0.028 * gH * gH;`,
      );
  };
  mat.customProgramCacheKey = () => 'worm_grass_tuft_sway_v1';
  sharedGrassTuftMat = mat;
  return mat;
}

function getLowPolyMat(): THREE.Material {
  if (!sharedLowPolyMat) {
    sharedLowPolyMat = getSharedPbrMat({
      envMapIntensity: 0.72,
      rimStrength: 0.14,
      defaultRoughness: 0.58,
      defaultMetalness: 0.06,
    });
  }
  return sharedLowPolyMat;
}

function getGlowBasicMat(): THREE.Material {
  if (!sharedGlowMat) {
    sharedGlowMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  }
  return sharedGlowMat;
}

/** 将任意 BufferGeometry 转为带平面法线（Flat-Shaded Low-Poly）与顶点色的非索引几何体并压入合批桶 */
function pushLowPolyPart(
  bucket: GeoBucket,
  srcGeo: THREE.BufferGeometry,
  opts: {
    x?: number;
    y?: number;
    z?: number;
    rx?: number;
    ry?: number;
    rz?: number;
    sx?: number;
    sy?: number;
    sz?: number;
    color: number;
    topColor?: number;
    glow?: boolean;
    shadeByNormal?: boolean;
  }
): void {
  const g = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
  for (const k of Object.keys(g.attributes)) {
    if (k !== 'position') g.deleteAttribute(k);
  }
  _tmpPos.set(opts.x ?? 0, opts.y ?? 0, opts.z ?? 0);
  _tmpEuler.set(opts.rx ?? 0, opts.ry ?? 0, opts.rz ?? 0);
  _tmpQuat.setFromEuler(_tmpEuler);
  _tmpScl.set(opts.sx ?? 1, opts.sy ?? 1, opts.sz ?? 1);
  _tmpMat4.compose(_tmpPos, _tmpQuat, _tmpScl);
  g.applyMatrix4(_tmpMat4);
  g.computeVertexNormals();

  const posA = g.attributes.position as THREE.BufferAttribute;
  const nrmA = g.attributes.normal as THREE.BufferAttribute;
  const count = posA.count;
  const rgb = new Float32Array(count * 3);

  _tmpCol.setHex(opts.color);
  _tmpCol2.setHex(opts.topColor ?? opts.color);

  let minY = 1e9,
    maxY = -1e9;
  if (opts.topColor !== undefined) {
    for (let i = 0; i < count; i++) {
      const py = posA.getY(i);
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }
  }
  const spanY = Math.max(0.01, maxY - minY);

  for (let i = 0; i < count; i++) {
    const ny = nrmA.getY(i);
    const nx = nrmA.getX(i);
    let r = _tmpCol.r,
      gg = _tmpCol.g,
      b = _tmpCol.b;
    if (opts.topColor !== undefined) {
      const t = Math.max(0, Math.min(1, (posA.getY(i) - minY) / spanY));
      r += (_tmpCol2.r - r) * t;
      gg += (_tmpCol2.g - gg) * t;
      b += (_tmpCol2.b - b) * t;
    }
    if (opts.glow) {
      const boost = 1.45;
      rgb[i * 3] = r * boost;
      rgb[i * 3 + 1] = gg * boost;
      rgb[i * 3 + 2] = b * boost;
    } else if (opts.shadeByNormal !== false) {
      const sh = 0.88 + 0.14 * ny - 0.04 * nx;
      rgb[i * 3] = r * sh;
      rgb[i * 3 + 1] = gg * sh;
      rgb[i * 3 + 2] = b * sh;
    } else {
      rgb[i * 3] = r;
      rgb[i * 3 + 1] = gg;
      rgb[i * 3 + 2] = b;
    }
  }

  g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  if (!opts.glow) {
    const [pr, pm] = inferPbrFromColor(opts.color);
    const pbrArr = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      pbrArr[i * 2] = pr;
      pbrArr[i * 2 + 1] = pm;
    }
    g.setAttribute('aPbr', new THREE.BufferAttribute(pbrArr, 2));
  }
  srcGeo.dispose();
  if (opts.glow) bucket.glow.push(g);
  else bucket.solid.push(g);
}

function finalizeBucket(
  bucket: GeoBucket,
  parent: THREE.Object3D,
  opts?: { castShadow?: boolean; receiveShadow?: boolean; solidMat?: THREE.Material }
): void {
  if (bucket.solid.length > 0) {
    const merged = mergeGeometries(bucket.solid, false);
    for (const g of bucket.solid) g.dispose();
    bucket.solid.length = 0;
    if (merged) {
      merged.computeBoundingSphere();
      const m = new THREE.Mesh(merged, opts?.solidMat ?? getLowPolyMat());
      m.castShadow = opts?.castShadow ?? false;
      m.receiveShadow = opts?.receiveShadow ?? false;
      parent.add(m);
    }
  }
  if (bucket.glow.length > 0) {
    const merged = mergeGeometries(bucket.glow, false);
    for (const g of bucket.glow) g.dispose();
    bucket.glow.length = 0;
    if (merged) {
      merged.computeBoundingSphere();
      const m = new THREE.Mesh(merged, getGlowBasicMat());
      m.castShadow = false;
      m.receiveShadow = false;
      parent.add(m);
    }
  }
}

// ================================================================ 高精度 Low-Poly 四大玩法道具几何体

function makeBarrelGeo(): THREE.BufferGeometry {
  const b: GeoBucket = { solid: [], glow: [] };
  const red = 0xdc382c,
    yellow = 0xf5c62c,
    iron = 0x2c333d,
    brass = 0xe0ad42;
  // 10 棱柱油桶三段桶身 + 滚箍
  pushLowPolyPart(b, new THREE.CylinderGeometry(0.25, 0.25, 0.28, 10), { y: 0.16, color: red });
  pushLowPolyPart(b, new THREE.CylinderGeometry(0.255, 0.255, 0.30, 10), { y: 0.45, color: yellow });
  pushLowPolyPart(b, new THREE.CylinderGeometry(0.25, 0.25, 0.28, 10), { y: 0.74, color: red });
  for (const ry of [0.04, 0.30, 0.60, 0.86]) {
    pushLowPolyPart(b, new THREE.CylinderGeometry(0.272, 0.272, 0.055, 10), { y: ry, color: iron });
  }
  // 警示菱章与黄铜油塞
  pushLowPolyPart(b, new THREE.BoxGeometry(0.14, 0.14, 0.04), { y: 0.45, z: 0.25, rz: Math.PI / 4, color: red });
  pushLowPolyPart(b, new THREE.CylinderGeometry(0.05, 0.05, 0.05, 8), { x: 0.1, y: 0.9, z: 0.05, color: brass });
  const merged = mergeGeometries(b.solid, false)!;
  for (const g of b.solid) g.dispose();
  merged.computeBoundingSphere();
  return merged;
}

function makeMineBaseGeo(): THREE.BufferGeometry {
  const b: GeoBucket = { solid: [], glow: [] };
  const olive = 0x3e5a38,
    oliveTop = 0x55784c,
    brass = 0xe0ad42,
    iron = 0x282e36;
  pushLowPolyPart(b, new THREE.CylinderGeometry(0.21, 0.26, 0.11, 10), { y: 0.055, color: olive });
  pushLowPolyPart(b, new THREE.CylinderGeometry(0.14, 0.20, 0.06, 10), { y: 0.14, color: oliveTop });
  pushLowPolyPart(b, new THREE.CylinderGeometry(0.075, 0.085, 0.04, 8), { y: 0.18, color: iron });
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    pushLowPolyPart(b, new THREE.CylinderGeometry(0.025, 0.032, 0.06, 6), {
      x: Math.cos(a) * 0.2,
      y: 0.13,
      z: Math.sin(a) * 0.2,
      color: brass,
    });
  }
  const merged = mergeGeometries(b.solid, false)!;
  for (const g of b.solid) g.dispose();
  merged.computeBoundingSphere();
  return merged;
}

function makeCrateBoxGeo(kind: 'heal' | 'ammo'): THREE.BufferGeometry {
  const b: GeoBucket = { solid: [], glow: [] };
  if (kind === 'heal') {
    const white = 0xf4f7fb,
      steel = 0x94a2b2,
      red = 0xe6392e;
    pushLowPolyPart(b, new THREE.BoxGeometry(0.56, 0.56, 0.52), { y: 0.3, color: white });
    pushLowPolyPart(b, new THREE.BoxGeometry(0.62, 0.08, 0.56), { y: 0.04, color: steel });
    pushLowPolyPart(b, new THREE.BoxGeometry(0.62, 0.08, 0.56), { y: 0.56, color: steel });
    for (const sx of [-0.27, 0.27]) {
      pushLowPolyPart(b, new THREE.BoxGeometry(0.08, 0.52, 0.56), { x: sx, y: 0.3, color: steel });
    }
    for (const sz of [0.27, -0.27]) {
      pushLowPolyPart(b, new THREE.BoxGeometry(0.28, 0.1, 0.04), { y: 0.3, z: sz, color: red });
      pushLowPolyPart(b, new THREE.BoxGeometry(0.1, 0.28, 0.04), { y: 0.3, z: sz, color: red });
    }
  } else {
    const wood = 0x9e6a3a,
      woodDark = 0x704722,
      brass = 0xe0ac40,
      brassBright = 0xf6cf62;
    pushLowPolyPart(b, new THREE.BoxGeometry(0.58, 0.56, 0.52), { y: 0.3, color: wood });
    pushLowPolyPart(b, new THREE.BoxGeometry(0.64, 0.09, 0.56), { y: 0.045, color: woodDark });
    pushLowPolyPart(b, new THREE.BoxGeometry(0.64, 0.09, 0.56), { y: 0.555, color: woodDark });
    for (const sx of [-0.27, 0.27]) {
      pushLowPolyPart(b, new THREE.BoxGeometry(0.09, 0.52, 0.56), { x: sx, y: 0.3, color: woodDark });
    }
    for (const [sx, sy] of [
      [-0.28, 0.55],
      [0.28, 0.55],
      [-0.28, 0.05],
      [0.28, 0.05],
    ]) {
      pushLowPolyPart(b, new THREE.BoxGeometry(0.11, 0.11, 0.58), { x: sx, y: sy, color: brass });
    }
    pushLowPolyPart(b, new THREE.CylinderGeometry(0.07, 0.07, 0.2, 8), { y: 0.28, z: 0.27, color: brassBright });
    pushLowPolyPart(b, new THREE.ConeGeometry(0.07, 0.11, 8), { y: 0.43, z: 0.27, color: brassBright });
  }
  const merged = mergeGeometries(b.solid, false)!;
  for (const g of b.solid) g.dispose();
  merged.computeBoundingSphere();
  return merged;
}

function makeChuteGeo(kind: 'heal' | 'ammo'): THREE.BufferGeometry {
  const b: GeoBucket = { solid: [], glow: [] };
  const accent = kind === 'heal' ? 0xe84438 : 0xe88a28;
  const cream = 0xfaf6ec;
  const rope = 0x483c32;
  // 8 瓣立体低多边形圆拱伞盖
  const segs = 8;
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const col = i % 2 === 0 ? cream : accent;
    const dome = new THREE.SphereGeometry(0.76, 3, 4, a0, (Math.PI * 2) / segs, 0, Math.PI * 0.48);
    pushLowPolyPart(b, dome, { y: 1.02, color: col });
  }
  for (const [sx, sz] of [
    [-0.56, 0.22],
    [0.56, 0.22],
    [-0.56, -0.22],
    [0.56, -0.22],
  ]) {
    const dx = sx * 0.5,
      dz = sz * 0.85;
    pushLowPolyPart(b, new THREE.CylinderGeometry(0.014, 0.014, 0.78, 5), {
      x: dx * 1.45,
      y: 0.94,
      z: dz,
      rz: sx > 0 ? -0.38 : 0.38,
      color: rope,
    });
  }
  const merged = mergeGeometries(b.solid, false)!;
  for (const g of b.solid) g.dispose();
  merged.computeBoundingSphere();
  return merged;
}

function makeGraveGeo(team: 0 | 1, graveId: 'classic' | 'salted_fish' | 'gold_toilet' | 'crown_duck' = 'classic'): THREE.BufferGeometry {
  const b: GeoBucket = { solid: [], glow: [] };
  const stone = 0x808896,
    stoneDark = 0x5b6270,
    stoneLight = 0x9ea7b5;
  const goldHi = 0xffe44d,
    goldMid = 0xf5a311;
  const helm = team === 0 ? 0xe64533 : 0x3290e8;
  const helmRim = team === 0 ? 0xa6281c : 0x1d5ca4;
  pushLowPolyPart(b, new THREE.BoxGeometry(0.52, 0.1, 0.34), { y: 0.05, color: stoneDark });
  pushLowPolyPart(b, new THREE.BoxGeometry(0.4, 0.08, 0.28), { y: 0.13, color: stone });
  if (graveId === 'salted_fish') {
    pushLowPolyPart(b, new THREE.BoxGeometry(0.32, 0.28, 0.24), { y: 0.31, color: stone });
    pushLowPolyPart(b, new THREE.BoxGeometry(0.18, 0.06, 0.16), { y: 0.48, color: goldMid });
    pushLowPolyPart(b, new THREE.BoxGeometry(0.40, 0.20, 0.14), { x: -0.02, y: 0.64, color: goldHi });
    pushLowPolyPart(b, new THREE.BoxGeometry(0.12, 0.24, 0.08), { x: -0.25, y: 0.64, color: goldMid });
    pushLowPolyPart(b, new THREE.BoxGeometry(0.10, 0.11, 0.10), { x: 0.20, y: 0.64, color: 0xffd233 });
  } else if (graveId === 'gold_toilet') {
    pushLowPolyPart(b, new THREE.BoxGeometry(0.30, 0.18, 0.28), { y: 0.26, z: 0.04, color: goldMid });
    pushLowPolyPart(b, new THREE.BoxGeometry(0.36, 0.10, 0.32), { y: 0.38, z: 0.05, color: goldHi });
    pushLowPolyPart(b, new THREE.BoxGeometry(0.24, 0.05, 0.20), { y: 0.45, z: 0.06, color: 0xd91e36 });
    pushLowPolyPart(b, new THREE.BoxGeometry(0.32, 0.34, 0.12), { y: 0.59, z: -0.10, color: goldHi });
    pushLowPolyPart(b, new THREE.BoxGeometry(0.36, 0.05, 0.15), { y: 0.77, z: -0.10, color: 0xfff07a });
  } else if (graveId === 'crown_duck') {
    pushLowPolyPart(b, new THREE.BoxGeometry(0.34, 0.36, 0.20), { y: 0.35, color: 0x5272b8 });
    pushLowPolyPart(b, new THREE.BoxGeometry(0.32, 0.12, 0.22), { y: 0.58, color: goldHi });
    pushLowPolyPart(b, new THREE.BoxGeometry(0.08, 0.16, 0.14), { x: -0.12, y: 0.70, color: goldHi });
    pushLowPolyPart(b, new THREE.BoxGeometry(0.09, 0.22, 0.14), { x: 0, y: 0.74, color: 0xfff06b });
    pushLowPolyPart(b, new THREE.BoxGeometry(0.08, 0.16, 0.14), { x: 0.12, y: 0.70, color: goldHi });
    pushLowPolyPart(b, new THREE.BoxGeometry(0.08, 0.08, 0.05), { y: 0.58, z: 0.12, color: 0x24f5ff });
  } else {
    pushLowPolyPart(b, new THREE.BoxGeometry(0.32, 0.4, 0.18), { y: 0.36, color: stone });
    pushLowPolyPart(b, new THREE.CylinderGeometry(0.16, 0.16, 0.18, 8).rotateX(Math.PI / 2), { y: 0.56, color: stoneLight });
    pushLowPolyPart(b, new THREE.BoxGeometry(0.05, 0.22, 0.03), { y: 0.41, z: 0.1, color: stoneDark });
    pushLowPolyPart(b, new THREE.BoxGeometry(0.15, 0.05, 0.03), { y: 0.45, z: 0.1, color: stoneDark });
    // 歪扣在碑顶的低多边形圆弧钢盔
    pushLowPolyPart(b, new THREE.CylinderGeometry(0.17, 0.19, 0.04, 10), { x: 0.04, y: 0.69, rz: -0.18, color: helmRim });
    pushLowPolyPart(b, new THREE.SphereGeometry(0.145, 9, 5, 0, Math.PI * 2, 0, Math.PI * 0.55), {
      x: 0.04,
      y: 0.69,
      rz: -0.18,
      color: helm,
    });
  }
  const merged = mergeGeometries(b.solid, false)!;
  for (const g of b.solid) g.dispose();
  merged.computeBoundingSphere();
  return merged;
}

// ================================================================ 1. 大气渐变天穹 + 太阳日冕着色器

function buildSkyBackdrop(look: BiomeLook): { mesh: THREE.Mesh; setLook(l: BiomeLook): void } {
  const uniforms = {
    uZenith: { value: new THREE.Color(look.skyZenith) },
    uMid: { value: new THREE.Color(look.skyMid) },
    uHorizon: { value: new THREE.Color(look.skyHorizon) },
    uSunCol: { value: new THREE.Color(look.sunDisc) },
    uSunPos: { value: new THREE.Vector2(look.sunPos[0], look.sunPos[1]) },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    depthWrite: false,
    depthTest: true,
    fog: false,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      precision highp float;
      uniform vec3 uZenith, uMid, uHorizon, uSunCol;
      uniform vec2 uSunPos;
      varying vec2 vUv;
      void main() {
        float h = clamp((vUv.y - 0.18) / 0.82, 0.0, 1.0);
        vec3 sky = mix(uHorizon, uMid, smoothstep(0.0, 0.42, h));
        sky = mix(sky, uZenith, smoothstep(0.36, 1.0, h));
        // 太阳圆盘与柔和双层大气日冕
        vec2 p = (vUv - 0.5) * vec2(2.05, 1.0);
        float d = length(p - uSunPos);
        float core = 1.0 - smoothstep(0.048, 0.056, d);
        float halo1 = exp(-d * 8.5) * 0.46;
        float halo2 = exp(-d * 2.8) * 0.22;
        sky += uSunCol * (core * 0.95 + halo1 + halo2);
        // 海平线暖雾柔光带
        float mist = exp(-abs(vUv.y - 0.24) * 14.0) * 0.18;
        sky = mix(sky, uHorizon, mist);
        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(340, 170), mat);
  mesh.position.set(0, 16, -92);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return {
    mesh,
    setLook(l: BiomeLook) {
      uniforms.uZenith.value.setHex(l.skyZenith);
      uniforms.uMid.value.setHex(l.skyMid);
      uniforms.uHorizon.value.setHex(l.skyHorizon);
      uniforms.uSunCol.value.setHex(l.sunDisc);
      uniforms.uSunPos.value.set(l.sunPos[0], l.sunPos[1]);
    },
  };
}

// ================================================================ 2. 多层立体 Low-Poly 远景微缩世界（山脉 + 地标岛屿 + 动画帆船/海鸥/风车/灯塔/火山）

function addPineTree(b: GeoBucket, x: number, y: number, z: number, scale = 1, snowOrAsh?: number): void {
  pushLowPolyPart(b, new THREE.CylinderGeometry(0.09 * scale, 0.15 * scale, 0.65 * scale, 6), {
    x,
    y: y + 0.3 * scale,
    z,
    color: 0x6b472b,
  });
  const greens = [0x2f7d38, 0x3e9642, 0x54b24a];
  for (let tier = 0; tier < 3; tier++) {
    const r = (0.68 - tier * 0.16) * scale;
    const h = (0.78 - tier * 0.1) * scale;
    const cy = y + (0.78 + tier * 0.46) * scale;
    pushLowPolyPart(b, new THREE.ConeGeometry(r, h, 7), {
      x,
      y: cy,
      z,
      ry: tier * 0.45,
      color: greens[tier],
      topColor: tier === 2 && snowOrAsh ? snowOrAsh : greens[Math.min(2, tier + 1)],
    });
  }
}

function addPuffyCloudCluster(
  b: GeoBucket,
  cx: number,
  cy: number,
  cz: number,
  scale: number,
  topCol: number,
  botCol: number
): void {
  const puffs: Array<[number, number, number, number, number]> = [
    [0, 0.25, 0, 1.38, 0.94],
    [-1.15, 0.02, 0.15, 1.02, 0.80],
    [1.2, 0.06, -0.1, 1.10, 0.84],
    [-2.05, -0.16, 0, 0.74, 0.62],
    [2.15, -0.14, 0.1, 0.78, 0.64],
    [0.35, 0.55, 0.2, 0.90, 0.74],
  ];
  _tmpCol.setHex(botCol);
  _tmpCol2.setHex(topCol);
  for (const [ox, oy, oz, rx, ry] of puffs) {
    // 平滑球体保留丝滑法线，呈现宫崎骏/任天堂级蓬松软陶棉云（彻底告别刺眼三角碎面云！）
    const src = new THREE.SphereGeometry(1, 12, 9);
    _tmpPos.set(cx + ox * scale, cy + oy * scale, cz + oz * scale);
    _tmpQuat.identity();
    _tmpScl.set(rx * scale, ry * scale, 0.72 * scale);
    _tmpMat4.compose(_tmpPos, _tmpQuat, _tmpScl);
    src.applyMatrix4(_tmpMat4);
    const g = src.index ? src.toNonIndexed() : src;
    for (const k of Object.keys(g.attributes)) {
      if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    }
    const pa = g.attributes.position as THREE.BufferAttribute;
    const na = g.attributes.normal as THREE.BufferAttribute;
    const rgb = new Float32Array(pa.count * 3);
    for (let i = 0; i < pa.count; i++) {
      const ny = na.getY(i);
      const t = Math.max(0, Math.min(1, ny * 0.55 + 0.52));
      rgb[i * 3] = _tmpCol.r + (_tmpCol2.r - _tmpCol.r) * t;
      rgb[i * 3 + 1] = _tmpCol.g + (_tmpCol2.g - _tmpCol.g) * t;
      rgb[i * 3 + 2] = _tmpCol.b + (_tmpCol2.b - _tmpCol.b) * t;
    }
    g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    if (g !== src) src.dispose();
    b.solid.push(g);
  }
}

interface VistaRig {
  group: THREE.Group;
  clouds: THREE.Group;
  rotors: Array<{ obj: THREE.Object3D; axis: 'z' | 'y'; baseSpd: number; windDriven?: boolean }>;
  boats: Array<{ obj: THREE.Object3D; baseX: number; baseZ: number; amp: number; ph: number }>;
  birds: Array<{ grp: THREE.Group; wingL: THREE.Mesh; wingR: THREE.Mesh; cx: number; cy: number; cz: number; r: number; spd: number; ph: number }>;
  floaters: Array<{ obj: THREE.Object3D; baseY: number; ph: number }>;
  dispose(): void;
}

function buildRichVista(seed: number, biome: BiomeId, waterY: number): VistaRig {
  const look = resolveBiomeLook(biome);
  const group = new THREE.Group();
  group.name = 'rich_vista';

  const staticBucket: GeoBucket = { solid: [], glow: [] };
  const rotors: VistaRig['rotors'] = [];
  const boats: VistaRig['boats'] = [];
  const birds: VistaRig['birds'] = [];
  const floaters: VistaRig['floaters'] = [];

  let s = (seed ^ 0x6d2b79f5) >>> 0;
  const rnd = () => {
    s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x165667b1) >>> 0;
    return (s >>> 0) / 4294967296;
  };

  // 1) 远景天际线（meadow 采用暖白沙滩 + 翠绿植被顶的热带环礁，杜绝雪山或青冰块错觉！）
  if (biome === 'meadow') {
    const atollXs = [-72, -44, -14, 18, 48, 76];
    for (let i = 0; i < atollXs.length; i++) {
      const px = atollXs[i] + (rnd() - 0.5) * 6;
      const pz = -56 - (i % 2) * 6;
      const topR = 8.2 + rnd() * 4.5;
      const h = 3.2 + rnd() * 2.2;
      // 暖沙浅滩基座
      pushLowPolyPart(staticBucket, new THREE.CylinderGeometry(topR * 1.12, topR * 1.38, 1.1, 8), {
        x: px,
        y: waterY + 0.15,
        z: pz,
        ry: rnd() * Math.PI,
        sx: 1.38,
        sz: 0.66,
        color: 0xe6dcb8,
      });
      // 大气雾化暖褐礁石腰线
      pushLowPolyPart(staticBucket, new THREE.CylinderGeometry(topR * 0.92, topR * 1.14, h, 8), {
        x: px,
        y: waterY + h * 0.48,
        z: pz,
        ry: rnd() * Math.PI,
        sx: 1.34,
        sz: 0.64,
        color: 0xb59c7e,
      });
      // 去饱和热带翠绿植被岛盖
      pushLowPolyPart(staticBucket, new THREE.CylinderGeometry(topR * 0.95, topR * 0.90, 0.85, 8), {
        x: px,
        y: waterY + h + 0.15,
        z: pz,
        ry: rnd() * Math.PI,
        sx: 1.35,
        sz: 0.65,
        color: 0x76c77e,
        topColor: 0x8edb8a,
      });
    }
  } else {
    const peakXs = [-82, -64, -46, -28, -10, 10, 28, 46, 64, 82];
    for (let i = 0; i < peakXs.length; i++) {
      const px = peakXs[i] + (rnd() - 0.5) * 6;
      const pz = -50 - (i % 3) * 5;
      const r = 8 + rnd() * 5.5;
      const h = 12 + rnd() * 11;
      const sides = 6 + (i % 2);
      pushLowPolyPart(staticBucket, new THREE.ConeGeometry(r, h, sides), {
        x: px,
        y: waterY + h * 0.42 - 2,
        z: pz,
        ry: rnd() * Math.PI,
        sx: 1.25,
        sz: 0.75,
        color: look.farMount,
        topColor: look.farCap,
      });
    }
  }

  // 2) 远中景主题地标群岛（推远至 z = -28 .. -30 并缩小体量、拉高空气雾感，绝不与前景可破坏礁岛混淆！）
  const addMidIslet = (cx: number, cz: number, topW: number, h: number) => {
    const rockCol = biome === 'meadow' ? 0x7fb8cc : look.midRock;
    const capCol = biome === 'meadow' ? 0x7ad68e : look.midCap;
    pushLowPolyPart(staticBucket, new THREE.CylinderGeometry(topW, topW * 1.32, h, 8), {
      x: cx,
      y: waterY + h * 0.5 - 2.2,
      z: cz,
      ry: 0.35,
      sz: 0.72,
      color: rockCol,
    });
    pushLowPolyPart(staticBucket, new THREE.CylinderGeometry(topW * 1.04, topW * 0.98, 0.75, 8), {
      x: cx,
      y: waterY + h - 2.0,
      z: cz,
      ry: 0.35,
      sz: 0.74,
      color: capCol,
    });
    return waterY + h - 1.62;
  };

  if (biome === 'meadow') {
    // 左远景海岸灯塔小礁（推远至 z=-46 并缩小比例，彻底拉开前后景景深且绝不贴靠前景鸭子！）
    const topL = addMidIslet(-42, -46, 2.5, 4.2);
    for (let t = 0; t < 5; t++) {
      const r0 = 0.52 - t * 0.045;
      const r1 = 0.58 - t * 0.045;
      pushLowPolyPart(staticBucket, new THREE.CylinderGeometry(r0, r1, 0.68, 8), {
        x: -42.2,
        y: topL + 0.34 + t * 0.66,
        z: -45.8,
        color: t % 2 === 0 ? 0xeaf6ff : 0xe05c52,
      });
    }
    const lanY = topL + 3.75;
    pushLowPolyPart(staticBucket, new THREE.CylinderGeometry(0.45, 0.45, 0.16, 8), { x: -42.2, y: lanY - 0.26, z: -45.8, color: 0x3b4d63 });
    pushLowPolyPart(staticBucket, new THREE.CylinderGeometry(0.32, 0.32, 0.48, 8), {
      x: -42.2,
      y: lanY,
      z: -45.8,
      color: 0xfff3ad,
      glow: true,
    });
    pushLowPolyPart(staticBucket, new THREE.ConeGeometry(0.48, 0.58, 8), { x: -42.2, y: lanY + 0.48, z: -45.8, color: 0xd9483b });
    addPineTree(staticBucket, -43.6, topL, -46.2, 0.72);

    const beamPivot = new THREE.Group();
    beamPivot.position.set(-42.2, lanY, -45.8);
    const beamGeo = new THREE.ConeGeometry(1.0, 6.5, 8, 1, true);
    beamGeo.translate(0, -3.25, 0);
    beamGeo.rotateZ(Math.PI / 2);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xfff3b0,
      transparent: true,
      opacity: 0.09,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const beam1 = new THREE.Mesh(beamGeo, beamMat);
    const beam2 = new THREE.Mesh(beamGeo.clone().rotateY(Math.PI), beamMat);
    beamPivot.add(beam1, beam2);
    group.add(beamPivot);
    rotors.push({ obj: beamPivot, axis: 'y', baseSpd: 0.55 });

    // 右远景风车小礁（推远至 z=-46）
    const topR = addMidIslet(42, -46, 2.8, 4.6);
    pushLowPolyPart(staticBucket, new THREE.CylinderGeometry(0.65, 0.90, 2.4, 7), { x: 42.3, y: topR + 1.15, z: -45.6, color: 0xdbe6ed });
    pushLowPolyPart(staticBucket, new THREE.ConeGeometry(0.80, 0.85, 7), { x: 42.3, y: topR + 2.75, z: -45.6, color: 0xb86b4b });
    addPineTree(staticBucket, 43.8, topR, -46.0, 0.78);

    // 随风速实时旋转的四叶木风车翼
    const hub = new THREE.Group();
    hub.position.set(42.3, topR + 2.05, -44.8);
    const bladeBucket: GeoBucket = { solid: [], glow: [] };
    pushLowPolyPart(bladeBucket, new THREE.CylinderGeometry(0.18, 0.18, 0.3, 8).rotateX(Math.PI / 2), { color: 0x5c3a20 });
    for (let k = 0; k < 4; k++) {
      const ang = (k * Math.PI) / 2;
      const dx = Math.cos(ang),
        dy = Math.sin(ang);
      pushLowPolyPart(bladeBucket, new THREE.BoxGeometry(0.10, 1.9, 0.08), {
        x: dx * 0.95,
        y: dy * 0.95,
        rz: ang - Math.PI / 2,
        color: 0x6e4425,
      });
      pushLowPolyPart(bladeBucket, new THREE.BoxGeometry(0.38, 1.4, 0.04), {
        x: dx * 1.10 - dy * 0.15,
        y: dy * 1.10 + dx * 0.15,
        z: 0.03,
        rz: ang - Math.PI / 2,
        color: 0xfbf4e4,
      });
    }
    finalizeBucket(bladeBucket, hub);
    group.add(hub);
    rotors.push({ obj: hub, axis: 'z', baseSpd: -0.9, windDriven: true });

    // 彻底移除中景海面石拱桥（保证中央海沟死亡区视野 100% 清透！）

    // 海面双桅低多边形小帆船 ×2
    for (const [bx, bz, sc, ph] of [
      [-13.5, -12.5, 1.05, 0.4],
      [14.8, -21.0, 0.85, 2.3],
    ]) {
      const boat = new THREE.Group();
      const bb: GeoBucket = { solid: [], glow: [] };
      pushLowPolyPart(bb, new THREE.CylinderGeometry(1.35 * sc, 0.85 * sc, 0.65 * sc, 6), {
        y: 0.22 * sc,
        sx: 1.55,
        sz: 0.58,
        color: 0x8c4e2b,
      });
      pushLowPolyPart(bb, new THREE.BoxGeometry(2.1 * sc, 0.14 * sc, 0.72 * sc), { y: 0.56 * sc, color: 0xdcb888 });
      pushLowPolyPart(bb, new THREE.CylinderGeometry(0.06 * sc, 0.08 * sc, 3.1 * sc, 6), { y: 2.0 * sc, color: 0x5c381e });
      // 三角主帆与前帆
      pushLowPolyPart(bb, new THREE.ConeGeometry(1.15 * sc, 2.4 * sc, 3), {
        x: -0.35 * sc,
        y: 1.95 * sc,
        ry: Math.PI / 6,
        sz: 0.18,
        color: 0xfffaf0,
      });
      pushLowPolyPart(bb, new THREE.ConeGeometry(0.68 * sc, 1.7 * sc, 3), {
        x: 0.65 * sc,
        y: 1.65 * sc,
        ry: -Math.PI / 6,
        sz: 0.16,
        color: 0xe64838,
      });
      finalizeBucket(bb, boat);
      boat.position.set(bx, waterY, bz);
      group.add(boat);
      boats.push({ obj: boat, baseX: bx, baseZ: bz, amp: 1.6, ph });
    }

    // 盘旋扇翅海鸥群 ×3（每只仅左右两片合批翼身网格 = 共 6 次 draw call，稳压总调用 <= 150）
    const wingLGeo = (() => {
      const bb: GeoBucket = { solid: [], glow: [] };
      pushLowPolyPart(bb, new THREE.ConeGeometry(0.07, 0.34, 5).rotateX(Math.PI / 2), { x: -0.02, color: 0xfafcff });
      const wg = new THREE.BoxGeometry(0.44, 0.04, 0.16);
      wg.translate(0.22, 0, 0);
      pushLowPolyPart(bb, wg, { color: 0xf8fcff });
      const m = mergeGeometries(bb.solid, false)!;
      for (const x of bb.solid) x.dispose();
      return m;
    })();
    const wingRGeo = (() => {
      const bb: GeoBucket = { solid: [], glow: [] };
      const wg = new THREE.BoxGeometry(0.44, 0.04, 0.16);
      wg.translate(-0.22, 0, 0);
      pushLowPolyPart(bb, wg, { color: 0xf8fcff });
      const m = mergeGeometries(bb.solid, false)!;
      for (const x of bb.solid) x.dispose();
      return m;
    })();
    const wingMat = getLowPolyMat();
    for (let i = 0; i < 3; i++) {
      const g = new THREE.Group();
      const wL = new THREE.Mesh(wingLGeo, wingMat);
      const wR = new THREE.Mesh(wingRGeo, wingMat);
      g.add(wL, wR);
      group.add(g);
      birds.push({
        grp: g,
        wingL: wL,
        wingR: wR,
        cx: -8 + i * 8.5,
        cy: 20.0 + (i % 2) * 2.1,
        cz: -18 - i * 3,
        r: 6.2 + i * 1.6,
        spd: 0.44 + (i % 2) * 0.1,
        ph: i * 2.1,
      });
    }
  } else if (biome === 'rust') {
    // 左右双座巨型港口钢桁架龙门吊机（z = -16）
    for (const [cx, dir] of [
      [-26, 1],
      [26, -1],
    ] as const) {
      const baseTop = addMidIslet(cx, -16, 4.6, 6.2);
      const steel = 0x455362,
        orange = 0xd66832,
        yellow = 0xebb028;
      // 四根斜撑立柱与横梁
      for (const lx of [-1.4, 1.4]) {
        pushLowPolyPart(staticBucket, new THREE.BoxGeometry(0.45, 11.5, 0.45), {
          x: cx + lx,
          y: baseTop + 5.6,
          z: -16,
          rz: -lx * 0.05,
          color: orange,
        });
      }
      for (let h = 2; h <= 9; h += 2.4) {
        pushLowPolyPart(staticBucket, new THREE.BoxGeometry(2.9, 0.28, 0.35), { x: cx, y: baseTop + h, z: -16, color: steel });
      }
      // 顶部悬臂大梁与黄色驾驶室
      pushLowPolyPart(staticBucket, new THREE.BoxGeometry(11.5, 0.85, 0.95), {
        x: cx + dir * 2.6,
        y: baseTop + 11.4,
        z: -16,
        color: yellow,
      });
      pushLowPolyPart(staticBucket, new THREE.BoxGeometry(1.8, 1.35, 1.3), {
        x: cx + dir * 1.2,
        y: baseTop + 10.3,
        z: -15.6,
        color: yellow,
      });
      pushLowPolyPart(staticBucket, new THREE.BoxGeometry(0.9, 0.55, 0.1), {
        x: cx + dir * 1.35,
        y: baseTop + 10.35,
        z: -14.92,
        color: 0xffe48c,
        glow: true,
      });
      // 悬吊钢索与集装箱
      pushLowPolyPart(staticBucket, new THREE.CylinderGeometry(0.05, 0.05, 4.6, 5), {
        x: cx + dir * 6.4,
        y: baseTop + 8.8,
        z: -16,
        color: 0x262d36,
      });
      pushLowPolyPart(staticBucket, new THREE.BoxGeometry(2.4, 1.35, 1.2), {
        x: cx + dir * 6.4,
        y: baseTop + 6.0,
        z: -16,
        color: dir > 0 ? 0x2f74a8 : 0xb8432e,
      });
    }

    // 中远景船坞拱廊、高耸排烟囱与旋转巨型排风涡轮
    const dockY = addMidIslet(0, -24, 7.2, 6.8);
    pushLowPolyPart(staticBucket, new THREE.BoxGeometry(11.6, 4.8, 4.2), { x: 0, y: dockY + 2.3, z: -24, color: 0x4b5866 });
    pushLowPolyPart(staticBucket, new THREE.CylinderGeometry(2.6, 2.6, 11.8, 8).rotateZ(Math.PI / 2), {
      x: 0,
      y: dockY + 4.7,
      z: -24,
      sz: 0.72,
      color: 0x6d7f90,
    });
    for (const wx of [-3.8, -1.3, 1.3, 3.8]) {
      pushLowPolyPart(staticBucket, new THREE.BoxGeometry(1.1, 1.2, 0.12), {
        x: wx,
        y: dockY + 2.4,
        z: -21.85,
        color: 0xffc668,
        glow: true,
      });
    }
    for (const sx of [-4.2, -2.4]) {
      pushLowPolyPart(staticBucket, new THREE.CylinderGeometry(0.45, 0.62, 6.5, 8), { x: sx, y: dockY + 7.6, z: -24.5, color: 0x3b444f });
      pushLowPolyPart(staticBucket, new THREE.CylinderGeometry(0.48, 0.48, 0.65, 8), { x: sx, y: dockY + 10.2, z: -24.5, color: 0xd44d32 });
    }

    // 旋转工业巨扇涡轮
    const fan = new THREE.Group();
    fan.position.set(3.4, dockY + 5.1, -21.8);
    const fb: GeoBucket = { solid: [], glow: [] };
    pushLowPolyPart(fb, new THREE.CylinderGeometry(0.32, 0.32, 0.3, 8).rotateX(Math.PI / 2), { color: 0xdba638 });
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3;
      pushLowPolyPart(fb, new THREE.BoxGeometry(0.28, 1.45, 0.08), {
        x: Math.cos(a) * 0.75,
        y: Math.sin(a) * 0.75,
        rz: a - Math.PI / 2,
        color: 0x92a4b5,
      });
    }
    finalizeBucket(fb, fan);
    group.add(fan);
    rotors.push({ obj: fan, axis: 'z', baseSpd: -1.6, windDriven: true });

    // 海面蒸汽铁甲拖船 ×2
    for (const [bx, bz, sc, ph] of [
      [-12.5, -12.8, 1.0, 0.8],
      [13.8, -19.5, 0.9, 2.7],
    ]) {
      const tug = new THREE.Group();
      const tb: GeoBucket = { solid: [], glow: [] };
      pushLowPolyPart(tb, new THREE.CylinderGeometry(1.5 * sc, 1.05 * sc, 0.85 * sc, 8), {
        y: 0.32 * sc,
        sx: 1.75,
        sz: 0.65,
        color: 0x9e3428,
      });
      pushLowPolyPart(tb, new THREE.BoxGeometry(1.35 * sc, 0.95 * sc, 0.95 * sc), { x: -0.35 * sc, y: 1.15 * sc, color: 0xe8eef2 });
      pushLowPolyPart(tb, new THREE.CylinderGeometry(0.22 * sc, 0.26 * sc, 1.2 * sc, 8), { x: -1.1 * sc, y: 1.35 * sc, color: 0x2c333c });
      pushLowPolyPart(tb, new THREE.BoxGeometry(1.15 * sc, 0.72 * sc, 0.82 * sc), { x: 1.05 * sc, y: 1.0 * sc, color: 0xd98c2b });
      finalizeBucket(tb, tug);
      tug.position.set(bx, waterY, bz);
      group.add(tug);
      boats.push({ obj: tug, baseX: bx, baseZ: bz, amp: 1.1, ph });
    }
  } else {
    // magma：中央巨型喷发熔岩活火山锥 + 贴合锥面蜿蜒流淌的熔岩脉 + 远景黑曜石尖碑与悬浮余烬
    const volX = 1.5,
      volZ = -30;
    const volH = 23.5,
      rTop = 3.3,
      rBot = 15.8;
    pushLowPolyPart(staticBucket, new THREE.CylinderGeometry(rTop, rBot, volH, 14), {
      x: volX,
      y: waterY + volH * 0.5 - 2.0,
      z: volZ,
      ry: 0.35,
      sz: 0.78,
      color: 0x341d27,
      topColor: 0x592a36,
    });
    // 火山口暗红熔岩冠与纤细贴坡流淌的熔岩流脉（告别粗糙大橙六边形块！）
    pushLowPolyPart(staticBucket, new THREE.CylinderGeometry(3.0, 2.5, 1.1, 14), {
      x: volX,
      y: waterY + volH - 1.9,
      z: volZ,
      sz: 0.78,
      color: 0xe84c18,
      glow: true,
    });
    for (const [baseAng, wig] of [
      [-0.48, 0.08],
      [0.08, -0.07],
      [0.54, 0.09],
    ]) {
      const steps = 16;
      const pts: Array<[number, number, number, number]> = [];
      for (let k = 0; k <= steps; k++) {
        const t = k / steps;
        const ang = baseAng + Math.sin(t * 5.2) * wig;
        const rad = rTop + (rBot - rTop) * t - 0.12;
        const ly = waterY + (volH - 1.9) * (1 - t);
        const lx = volX + Math.sin(ang) * rad;
        const lz = volZ + Math.cos(ang) * rad * 0.78;
        pts.push([lx, ly, lz, t]);
      }
      for (let k = 0; k < steps; k++) {
        const [x0, y0, z0, t0] = pts[k];
        const [x1, y1, z1] = pts[k + 1];
        const dx = x1 - x0;
        const dy = y1 - y0;
        const dz = z1 - z0;
        const segLen = Math.hypot(dx, dy, dz) * 1.18;
        const w = 0.20 + t0 * 0.24;
        const q = new THREE.Quaternion().setFromUnitVectors(
          new THREE.Vector3(0, 1, 0),
          new THREE.Vector3(dx, dy, dz).normalize(),
        );
        const eul = new THREE.Euler().setFromQuaternion(q);
        pushLowPolyPart(staticBucket, new THREE.CylinderGeometry(w * 0.85, w, segLen, 7), {
          x: (x0 + x1) * 0.5,
          y: (y0 + y1) * 0.5,
          z: (z0 + z1) * 0.5,
          rx: eul.x,
          ry: eul.y,
          rz: eul.z,
          color: t0 < 0.32 ? 0xff9a2e : t0 < 0.68 ? 0xf05218 : 0xc92c10,
          glow: true,
        });
      }
    }

    // 左右远景黑曜石高耸方尖群礁（置于 z = -22，与前景战斗层拉开清晰大气层次）
    for (const [cx, sgn] of [
      [-27, 1],
      [27, -1],
    ] as const) {
      const ry = addMidIslet(cx, -22, 4.6, 8.2);
      pushLowPolyPart(staticBucket, new THREE.CylinderGeometry(0.55, 1.25, 7.8, 6), {
        x: cx - sgn * 1.4,
        y: ry + 3.6,
        z: -22,
        rz: sgn * 0.08,
        color: 0x38212d,
      });
      pushLowPolyPart(staticBucket, new THREE.OctahedronGeometry(0.95, 0), {
        x: cx + sgn * 1.4,
        y: ry + 1.3,
        z: -21.4,
        sy: 2.3,
        rz: -sgn * 0.2,
        color: 0xe8481c,
        glow: true,
      });
    }

    // 围绕火山口缓缓浮动的余烬浮石 ×6
    for (let i = 0; i < 6; i++) {
      const shard = new THREE.Group();
      const sb: GeoBucket = { solid: [], glow: [] };
      pushLowPolyPart(sb, new THREE.DodecahedronGeometry(0.75 + (i % 3) * 0.25, 0), { sy: 1.35, color: 0x3b2029 });
      pushLowPolyPart(sb, new THREE.OctahedronGeometry(0.42, 0), { y: -0.35, sy: 1.4, color: 0xff6e24, glow: true });
      finalizeBucket(sb, shard);
      const fx = -16 + i * 6.8;
      const fy = 16.5 + (i % 3) * 3.2;
      shard.position.set(fx, fy, -19 - (i % 2) * 5);
      group.add(shard);
      floaters.push({ obj: shard, baseY: fy, ph: i * 1.1 });
    }
  }

  finalizeBucket(staticBucket, group);

  // 3) 多面体明暗体积浮云组（两份无缝循环宽度 130m）
  const clouds = new THREE.Group();
  const cb: GeoBucket = { solid: [], glow: [] };
  const cloudSpecs: Array<[number, number, number, number]> = [
    [-52, 23.5, -24, 1.45],
    [-31, 26.2, -30, 1.85],
    [-9, 22.8, -22, 1.3],
    [14, 25.6, -28, 1.75],
    [36, 23.2, -25, 1.5],
    [56, 26.0, -32, 1.65],
  ];
  for (const shift of [0, 130]) {
    for (const [cx, cy, cz, sc] of cloudSpecs) {
      addPuffyCloudCluster(cb, cx + shift - 65, cy, cz, sc, look.cloudTop, look.cloudBot);
    }
  }
  finalizeBucket(cb, clouds, { solidMat: getSoftCloudMat() });
  group.add(clouds);

  return {
    group,
    clouds,
    rotors,
    boats,
    birds,
    floaters,
    dispose() {
      group.traverse(o => {
        const m = o as THREE.Mesh;
        if (m.isMesh) m.geometry.dispose();
      });
    },
  };
}

// ================================================================ 3. 前景岛礁可摧毁 3D 地表生态景物生成

interface DecorSpot {
  x: number;
  y: number;
  z: number;
  kind: 'tree' | 'rock' | 'flower' | 'fence' | 'piling' | 'crystal' | 'girder' | 'stalactite';
  scale: number;
  rotY: number;
  variant: number;
  ceiling?: boolean;
}

function generateDecorSpots(terrain: Terrain, waterY: number): DecorSpot[] {
  const spots: DecorSpot[] = [];
  let s = (terrain.seed ^ 0x9e3779b9) >>> 0;
  const rnd = () => {
    s = (Math.imul(s ^ (s >>> 15), 0x85ebca6b) + 0xc2b2ae35) >>> 0;
    return (s >>> 0) / 4294967296;
  };

  // 沿岛礁表面每隔 1.4m 采样，布置在前后景肩部（z = -0.66m 为主），绝不挡住 z = 0 的虫兵弹道视线
  for (let x = -HALF_W + 2.2; x <= HALF_W - 2.2; x += 1.45) {
    const sy = terrain.surfaceY(x);
    if (sy > waterY + 0.65) {
      // 检查左右 0.6m 是否平缓
      const syL = terrain.surfaceY(x - 0.55);
      const syR = terrain.surfaceY(x + 0.55);
      if (Math.abs(syL - sy) < 0.22 && Math.abs(syR - sy) < 0.22) {
        const r = rnd();
        if (terrain.biome === 'meadow') {
          if (r < 0.22) {
            spots.push({ x, y: sy, z: -0.62, kind: 'tree', scale: 0.78 + rnd() * 0.42, rotY: rnd() * 6.28, variant: (rnd() * 3) | 0 });
          } else if (r < 0.42) {
            spots.push({ x, y: sy, z: -0.60, kind: 'fence', scale: 0.95, rotY: 0, variant: 0 });
          } else if (r < 0.64) {
            spots.push({ x, y: sy, z: rnd() < 0.5 ? 0.66 : -0.64, kind: 'flower', scale: 0.85 + rnd() * 0.35, rotY: rnd() * 6.28, variant: (rnd() * 3) | 0 });
          } else if (r < 0.78) {
            spots.push({ x, y: sy, z: -0.58, kind: 'rock', scale: 0.75 + rnd() * 0.45, rotY: rnd() * 6.28, variant: 0 });
          }
        } else if (terrain.biome === 'rust') {
          if (r < 0.34) {
            spots.push({ x, y: sy, z: -0.64, kind: 'fence', scale: 1.0, rotY: 0, variant: 1 });
          } else if (r < 0.56) {
            spots.push({ x, y: sy, z: -0.60, kind: 'girder', scale: 0.85 + rnd() * 0.35, rotY: rnd() * 0.4 - 0.2, variant: (rnd() * 2) | 0 });
          } else if (r < 0.72) {
            spots.push({ x, y: sy, z: -0.58, kind: 'rock', scale: 0.8 + rnd() * 0.3, rotY: rnd() * 6.28, variant: 1 });
          }
        } else {
          if (r < 0.32) {
            spots.push({ x, y: sy, z: -0.60, kind: 'crystal', scale: 0.8 + rnd() * 0.5, rotY: rnd() * 6.28, variant: (rnd() * 2) | 0 });
          } else if (r < 0.56) {
            spots.push({ x, y: sy, z: -0.58, kind: 'rock', scale: 0.85 + rnd() * 0.45, rotY: rnd() * 6.28, variant: 2 });
          }
        }
      }
    }

    // 海岸浅滩木桩 / 系缆桩
    if (sy > 0.2 && Math.abs(sy - waterY) < 1.2 && rnd() < 0.45) {
      spots.push({ x: x + (rnd() - 0.5) * 0.4, y: waterY - 0.4, z: 0.72, kind: 'piling', scale: 0.9 + rnd() * 0.25, rotY: 0, variant: 0 });
    }

    // 岩洞/桥底悬挂钟乳石或矿灯
    for (let cy = waterY + 2.5; cy < 22; cy += 1.4) {
      if (terrain.sampleSdf(x, cy) > 0.12 && terrain.sampleSdf(x, cy - 0.35) < -0.08 && rnd() < 0.26) {
        spots.push({
          x,
          y: cy - 0.12,
          z: -0.35,
          kind: 'stalactite',
          scale: 0.8 + rnd() * 0.45,
          rotY: rnd() * 6.28,
          variant: (rnd() * 3) | 0,
          ceiling: true,
        });
        break;
      }
    }
  }

  return spots;
}

function buildIslandDecorMeshes(terrain: Terrain, spots: DecorSpot[], parent: THREE.Group): void {
  const b: GeoBucket = { solid: [], glow: [] };
  const pineSpots: DecorSpot[] = [];
  const CW = FNX - 1,
    CH = FNY - 1;

  for (const sp of spots) {
    const checkY = sp.ceiling ? sp.y + 0.22 : sp.y - 0.18;
    if (sp.kind !== 'piling' && terrain.sampleSdf(sp.x, checkY) <= 0.01) continue;
    const ix = Math.max(0, Math.min(CW, Math.round((sp.x + HALF_W) / FSTEP)));
    const iy = Math.max(0, Math.min(CH, Math.round(sp.y / FSTEP)));
    if (sp.kind !== 'piling' && terrain.scorch[iy * FNX + ix] > 0.3) continue;

    const sc = sp.scale;
    if (sp.kind === 'tree') {
      if (getDuckovModel('prop:arena_pine')?.solid) {
        pineSpots.push(sp);
      } else {
        addPineTree(b, sp.x, sp.y - 0.04, sp.z, sc * 0.92);
      }
    } else if (sp.kind === 'flower') {
      const grassCol = 0x4ca838;
      for (let k = 0; k < 3; k++) {
        const ox = (k - 1) * 0.14 * sc;
        pushLowPolyPart(b, new THREE.ConeGeometry(0.09 * sc, 0.32 * sc, 5), {
          x: sp.x + ox,
          y: sp.y + 0.14 * sc,
          z: sp.z,
          rz: (k - 1) * 0.22,
          color: grassCol,
        });
      }
      const petalCols = [0xffdf4a, 0xff768b, 0xf8f9ff];
      pushLowPolyPart(b, new THREE.DodecahedronGeometry(0.085 * sc, 0), {
        x: sp.x,
        y: sp.y + 0.32 * sc,
        z: sp.z + 0.03,
        color: petalCols[sp.variant % 3],
      });
    } else if (sp.kind === 'fence') {
      if (sp.variant === 0) {
        // 乡村木栏杆
        const wood = 0x8a5a36,
          woodTop = 0xa46e44;
        for (const ox of [-0.46, 0.46]) {
          pushLowPolyPart(b, new THREE.CylinderGeometry(0.055, 0.065, 0.56, 6), { x: sp.x + ox, y: sp.y + 0.26, z: sp.z, color: wood });
        }
        pushLowPolyPart(b, new THREE.BoxGeometry(1.06, 0.075, 0.06), { x: sp.x, y: sp.y + 0.42, z: sp.z, color: woodTop });
        pushLowPolyPart(b, new THREE.BoxGeometry(1.06, 0.075, 0.06), { x: sp.x, y: sp.y + 0.22, z: sp.z, color: woodTop });
      } else {
        // 工业黄黑警示护栏
        const steel = 0x3b444f,
          yellow = 0xf0b629;
        for (const ox of [-0.48, 0.48]) {
          pushLowPolyPart(b, new THREE.BoxGeometry(0.08, 0.62, 0.08), { x: sp.x + ox, y: sp.y + 0.29, z: sp.z, color: steel });
        }
        pushLowPolyPart(b, new THREE.BoxGeometry(1.08, 0.085, 0.07), { x: sp.x, y: sp.y + 0.52, z: sp.z, color: yellow });
        pushLowPolyPart(b, new THREE.BoxGeometry(1.08, 0.065, 0.06), { x: sp.x, y: sp.y + 0.28, z: sp.z, color: steel });
      }
    } else if (sp.kind === 'rock') {
      const col = sp.variant === 0 ? 0x747e8a : sp.variant === 1 ? 0x525d69 : 0x3a2630;
      const top = sp.variant === 0 ? 0x5da846 : sp.variant === 1 ? 0x7a8a99 : 0x5c3642;
      pushLowPolyPart(b, new THREE.DodecahedronGeometry(0.32 * sc, 0), {
        x: sp.x,
        y: sp.y + 0.16 * sc,
        z: sp.z,
        ry: sp.rotY,
        sx: 1.25,
        sy: 0.78,
        color: col,
        topColor: top,
      });
    } else if (sp.kind === 'girder') {
      // 废坞排气管阀或警示灯桩
      pushLowPolyPart(b, new THREE.CylinderGeometry(0.11 * sc, 0.13 * sc, 0.95 * sc, 8), {
        x: sp.x,
        y: sp.y + 0.45 * sc,
        z: sp.z,
        color: 0x596978,
      });
      pushLowPolyPart(b, new THREE.CylinderGeometry(0.17 * sc, 0.17 * sc, 0.12 * sc, 8), {
        x: sp.x,
        y: sp.y + 0.92 * sc,
        z: sp.z,
        color: 0xb85234,
      });
      if (sp.variant === 1) {
        pushLowPolyPart(b, new THREE.SphereGeometry(0.085 * sc, 7, 5), {
          x: sp.x,
          y: sp.y + 1.04 * sc,
          z: sp.z,
          color: 0xffa828,
          glow: true,
        });
      }
    } else if (sp.kind === 'crystal') {
      for (const [ox, h, rz] of [
        [0, 0.68, 0.08],
        [-0.16, 0.44, 0.34],
        [0.17, 0.48, -0.3],
      ]) {
        pushLowPolyPart(b, new THREE.OctahedronGeometry(0.16 * sc, 0), {
          x: sp.x + ox * sc,
          y: sp.y + h * 0.45 * sc,
          z: sp.z,
          sy: h * 2.8,
          rz,
          color: sp.variant === 0 ? 0xff5a1f : 0xff9828,
          glow: true,
        });
      }
    } else if (sp.kind === 'piling') {
      pushLowPolyPart(b, new THREE.CylinderGeometry(0.1 * sc, 0.11 * sc, 1.35 * sc, 7), {
        x: sp.x,
        y: sp.y + 0.55 * sc,
        z: sp.z,
        color: 0x6a492c,
        topColor: 0x8d6540,
      });
      pushLowPolyPart(b, new THREE.CylinderGeometry(0.125 * sc, 0.125 * sc, 0.08 * sc, 7), {
        x: sp.x,
        y: sp.y + 0.95 * sc,
        z: sp.z,
        color: 0x3b2c20,
      });
    } else if (sp.kind === 'stalactite') {
      if (sp.variant === 0 && terrain.biome !== 'magma') {
        // 洞顶悬挂暖光矿灯
        pushLowPolyPart(b, new THREE.CylinderGeometry(0.02, 0.02, 0.35, 5), { x: sp.x, y: sp.y - 0.12, z: sp.z, color: 0x2f353d });
        pushLowPolyPart(b, new THREE.OctahedronGeometry(0.12, 0), { x: sp.x, y: sp.y - 0.34, z: sp.z, color: 0xffda75, glow: true });
      } else {
        const rockCol = terrain.biome === 'magma' ? 0x452834 : 0x5c6472;
        pushLowPolyPart(b, new THREE.ConeGeometry(0.15 * sc, 0.62 * sc, 6), {
          x: sp.x,
          y: sp.y - 0.24 * sc,
          z: sp.z,
          rx: Math.PI,
          color: rockCol,
        });
      }
    }
  }

  // 单 InstancedMesh 合批全部 Blender 软陶松树（自带 BVH AO 与真实方向投影，仅 1 Draw Call！）
  if (pineSpots.length > 0) {
    const pinePart = getDuckovModel('prop:arena_pine')?.solid;
    if (pinePart) {
      const pineMat = getSharedPbrMat({ smoothHero: true, envMapIntensity: 0.65, rimStrength: 0.12 });
      const inst = new THREE.InstancedMesh(pinePart.geo, pineMat, pineSpots.length);
      inst.userData.sharedGeo = true;
      inst.castShadow = true;
      inst.receiveShadow = true;
      const m4 = new THREE.Matrix4();
      const pos = new THREE.Vector3();
      const quat = new THREE.Quaternion();
      const eul = new THREE.Euler();
      const scl = new THREE.Vector3();
      for (let i = 0; i < pineSpots.length; i++) {
        const sp = pineSpots[i];
        const s = sp.scale * 1.18;
        pos.set(sp.x, sp.y - 0.05, sp.z);
        eul.set(0, sp.rotY, 0);
        quat.setFromEuler(eul);
        scl.set(s, s, s);
        m4.compose(pos, quat, scl);
        inst.setMatrixAt(i, m4);
      }
      inst.instanceMatrix.needsUpdate = true;
      parent.add(inst);
    }
  }

  // 单 InstancedMesh 合批 320 簇 GPU 实时随风摇曳的 3D 嫩草丛（仅 1 Draw Call！爆炸弹坑自动清除焦土上的草簇！）
  if (terrain.biome === 'meadow') {
    const tuftSpots: Array<{ x: number; y: number; z: number; sc: number; ry: number; shade: number }> = [];
    let gs = (terrain.seed ^ 0x517cc1b7) >>> 0;
    const grnd = () => {
      gs = (Math.imul(gs ^ (gs >>> 15), 0x2c1b3c6d) + 0x165667b1) >>> 0;
      return (gs >>> 0) / 4294967296;
    };
    for (let x = -HALF_W + 0.9; x <= HALF_W - 0.9 && tuftSpots.length < 320; x += 0.34) {
      const sy = terrain.surfaceY(x);
      if (sy <= 2.95) continue;
      const syL = terrain.surfaceY(x - 0.35);
      const syR = terrain.surfaceY(x + 0.35);
      if (Math.abs(syL - sy) > 0.32 || Math.abs(syR - sy) > 0.32) continue;
      const gix = Math.max(0, Math.min(CW, Math.round((x + HALF_W) / FSTEP)));
      const giy = Math.max(0, Math.min(CH, Math.round((sy - 0.14) / FSTEP)));
      if ((terrain.fmat[giy * FNX + gix] || 2) !== 1) continue;
      if (terrain.scorch[giy * FNX + gix] > 0.22) continue;

      // 前草檐 + 后肩部双排丰茂嫩草（绝不遮挡 z=0 鸭脚与弹道）
      if (grnd() < 0.82 && tuftSpots.length < 320) {
        tuftSpots.push({
          x: x + (grnd() - 0.5) * 0.22,
          y: sy,
          z: 0.74 + grnd() * 0.22,
          sc: 0.78 + grnd() * 0.56,
          ry: grnd() * Math.PI * 2,
          shade: grnd(),
        });
      }
      if (grnd() < 0.76 && tuftSpots.length < 320) {
        tuftSpots.push({
          x: x + (grnd() - 0.5) * 0.22,
          y: sy,
          z: -(0.68 + grnd() * 0.24),
          sc: 0.84 + grnd() * 0.60,
          ry: grnd() * Math.PI * 2,
          shade: grnd(),
        });
      }
    }
    if (tuftSpots.length > 0) {
      const grassInst = new THREE.InstancedMesh(getGrassTuftGeo(), getGrassTuftMat(), tuftSpots.length);
      grassInst.userData.sharedGeo = true;
      grassInst.castShadow = false;
      grassInst.receiveShadow = true;
      const m4 = new THREE.Matrix4();
      const pos = new THREE.Vector3();
      const quat = new THREE.Quaternion();
      const eul = new THREE.Euler();
      const scl = new THREE.Vector3();
      const col = new THREE.Color();
      for (let i = 0; i < tuftSpots.length; i++) {
        const sp = tuftSpots[i];
        pos.set(sp.x, sp.y - 0.03, sp.z);
        eul.set(0, sp.ry, 0);
        quat.setFromEuler(eul);
        scl.set(sp.sc, sp.sc * (0.88 + sp.shade * 0.32), sp.sc);
        m4.compose(pos, quat, scl);
        grassInst.setMatrixAt(i, m4);
        col.setHex(sp.shade < 0.33 ? 0xdff5c6 : sp.shade < 0.72 ? 0xf6ffea : 0xc5e8b0);
        grassInst.setColorAt(i, col);
      }
      grassInst.instanceMatrix.needsUpdate = true;
      if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
      parent.add(grassInst);
    }
  }

  finalizeBucket(b, parent, { castShadow: true, receiveShadow: true });
}

// ================================================================ 4. 2.5D 折面凿刻岩层 + 悬挑草檐 + 圆弧弹坑挤压网格

function buildExtrudedSdfTerrainMesh(
  terrain: Terrain,
  look: BiomeLook,
  mat: THREE.Material
): THREE.Mesh {
  const CW = FNX - 1;
  const CH = FNY - 1;
  const sdf = terrain.sdf;
  const fmat = terrain.fmat;
  const scorch = terrain.scorch;
  const isMagma = terrain.biome === 'magma';

  const pos: number[] = [];
  const nrm: number[] = [];
  const col: number[] = [];
  const pbr: number[] = [];

  const evalPbr = (wx: number, wy: number): [number, number] => {
    const ix = Math.max(0, Math.min(FNX - 1, Math.round((wx + HALF_W) / FSTEP)));
    const iy = Math.max(0, Math.min(FNY - 1, Math.round(wy / FSTEP)));
    const m = fmat[iy * FNX + ix] || 2;
    const sc = sampleScorch(wx, wy);
    if (sc > 0.35) {
      return isMagma ? [0.26, 0.22] : [0.84, 0.04];
    }
    // 贴近海平面的湿润礁石泛着海水光泽
    if (wy < 3.05) {
      return [0.22, 0.12];
    }
    if (m === 1) {
      if (terrain.biome === 'rust') return [0.34, 0.68];
      if (isMagma) return [0.32, 0.24];
      return [0.74, 0.02];
    }
    if (m === 2 && terrain.biome === 'rust' && ((wx + HALF_W) % 8.4) < 1.4) {
      return [0.38, 0.62];
    }
    return isMagma ? [0.56, 0.1] : [0.64, 0.05];
  };

  const cTmp = new THREE.Color();
  const cScorchMid = new THREE.Color(isMagma ? 0x2b151a : 0x4e3022);
  const cScorchLip = new THREE.Color(isMagma ? 0xd4461a : 0x20191b);

  const sampleScorch = (wx: number, wy: number): number => {
    const fx = Math.max(0, Math.min(CW - 1e-4, (wx + HALF_W) / FSTEP));
    const fy = Math.max(0, Math.min(CH - 1e-4, wy / FSTEP));
    const ix = fx | 0;
    const iy = fy | 0;
    const tx = fx - ix;
    const ty = fy - iy;
    const r0 = iy * FNX + ix;
    const r1 = r0 + FNX;
    const b0 = scorch[r0] + (scorch[r0 + 1] - scorch[r0]) * tx;
    const b1 = scorch[r1] + (scorch[r1 + 1] - scorch[r1]) * tx;
    return b0 + (b1 - b0) * ty;
  };

  // 连续平滑檐盖与烧灼凹坑厚度 + 大尺度低多边形岩块明暗色阶（消除细长横条三角面拉丝伪影，保留立体悬挑草檐与干净折面岩块感）
  const hashLattice = (lx: number, ly: number): number => {
    let h = (Math.imul(lx, 374761393) + Math.imul(ly, 668265263) + Math.imul(terrain.seed, 1442695041)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };

  const zHalfAt = (wx: number, wy: number): number => {
    const sc = sampleScorch(wx, wy);
    // 采样距顶盖边缘的平滑过渡，使草皮/钢板顶盖向外饱满悬挑至 0.99m，岩层主体平整厚实为 0.86m，弹坑烧灼口内凹至 0.74m
    const ix = Math.max(0, Math.min(FNX - 1, Math.round((wx + HALF_W) / FSTEP)));
    const iy = Math.max(0, Math.min(FNY - 1, Math.round(wy / FSTEP)));
    const isCap = (fmat[iy * FNX + ix] || 2) === 1 && sc < 0.25;
    let baseZ = isCap ? 1.03 : 0.84;
    if (sc > 0.04) {
      baseZ *= 1 - sc * 0.14;
    }
    return baseZ;
  };

  const evalColor = (wx: number, wy: number, shade: number, isTopRibbon: boolean): [number, number, number] => {
    const ix = Math.max(0, Math.min(FNX - 1, Math.round((wx + HALF_W) / FSTEP)));
    const iy = Math.max(0, Math.min(FNY - 1, Math.round(wy / FSTEP)));
    const m = fmat[iy * FNX + ix] || 2;
    const sc = sampleScorch(wx, wy);

    let hex: number;
    if (m === 1 && sc < 0.25) {
      if (isTopRibbon || terrain.sampleSdf(wx, wy + 0.24) <= 0) {
        hex = look.capTop;
      } else {
        hex = look.capRim;
      }
    } else if (m === 2) {
      if (look.pillarAccent && ((wx + HALF_W) % 8.4) < 1.4) {
        hex = look.pillarAccent;
      } else {
        hex = look.midBands[Math.max(0, Math.floor(wy / 2.1)) % 3];
      }
    } else {
      if (
        look.magmaVein &&
        wy >= 2.1 &&
        wy <= 2.9 &&
        ((wx + HALF_W) % 5.6) >= 1.4 &&
        ((wx + HALF_W) % 5.6) < 3.5 &&
        terrain.sampleSdf(wx, wy + 1.4) > 0
      ) {
        hex = look.magmaVein;
      } else {
        hex = look.deepBands[Math.max(0, Math.floor(wy / 2.1)) % 2];
      }
    }

    // 大块分层岩壁切面明暗 + 渐进草檐接触阴影带 + 悬空桥底压暗 AO（告别单调直板墙！）
    let blockTone = 1.0;
    if (m >= 2 && sc < 0.25) {
      const rowIdx = Math.floor(wy / 1.05);
      const colIdx = Math.floor((wx + HALF_W + (rowIdx & 1 ? 1.05 : 0)) / 2.1);
      const bandShade = rowIdx % 3 === 0 ? 1.06 : rowIdx % 3 === 1 ? 0.93 : 0.82;
      // 紧贴上层草皮悬挑屋檐下的 3 阶柔和阴影衰减带
      let underGrassAo = 1.0;
      if (fmat[Math.min(FNY - 1, iy + 1) * FNX + ix] === 1) underGrassAo = 0.66;
      else if (fmat[Math.min(FNY - 1, iy + 2) * FNX + ix] === 1) underGrassAo = 0.80;
      else if (fmat[Math.min(FNY - 1, iy + 3) * FNX + ix] === 1) underGrassAo = 0.91;
      // 桥洞底部悬崖阴面自然加深
      const overhangAo = terrain.sampleSdf(wx, wy - 0.48) <= 0 ? 0.76 : 1.0;
      blockTone = bandShade * underGrassAo * overhangAo * (0.94 + hashLattice(colIdx, rowIdx) * 0.13);
    }

    cTmp.setHex(hex);
    cTmp.multiplyScalar(blockTone);
    if (sc > 0.02) {
      if (sc < 0.55) {
        cTmp.lerp(cScorchMid, (sc / 0.55) * 0.78);
      } else {
        cTmp.lerp(cScorchMid, 0.78);
        cTmp.lerp(cScorchLip, ((sc - 0.55) / 0.45) * (isMagma ? 0.92 : 0.88));
      }
    }
    cTmp.multiplyScalar(shade);
    return [cTmp.r, cTmp.g, cTmp.b];
  };

  const pushVert = (
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    rgb: [number, number, number]
  ) => {
    pos.push(x, y, z);
    nrm.push(nx, ny, nz);
    col.push(rgb[0], rgb[1], rgb[2]);
    const rm = evalPbr(x, y);
    pbr.push(rm[0], rm[1]);
  };

  const emitTriFrontBack = (
    p0: [number, number],
    p1: [number, number],
    p2: [number, number],
    c0: [number, number, number],
    c1: [number, number, number],
    c2: [number, number, number]
  ) => {
    const z0 = zHalfAt(p0[0], p0[1]);
    const z1 = zHalfAt(p1[0], p1[1]);
    const z2 = zHalfAt(p2[0], p2[1]);

    // 计算真实三维折面法线，使岩石切面棱角在太阳斜光下呈现立体明暗
    const ux = p1[0] - p0[0],
      uy = p1[1] - p0[1],
      uz = z1 - z0;
    const vx = p2[0] - p0[0],
      vy = p2[1] - p0[1],
      vz = z2 - z0;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl;
    ny /= nl;
    nz /= nl;

    pushVert(p0[0], p0[1], z0, nx, ny, nz, c0);
    pushVert(p1[0], p1[1], z1, nx, ny, nz, c1);
    pushVert(p2[0], p2[1], z2, nx, ny, nz, c2);

    const b0: [number, number, number] = [c0[0] * 0.56, c0[1] * 0.56, c0[2] * 0.62];
    const b1: [number, number, number] = [c1[0] * 0.56, c1[1] * 0.56, c1[2] * 0.62];
    const b2: [number, number, number] = [c2[0] * 0.56, c2[1] * 0.56, c2[2] * 0.62];
    pushVert(p0[0], p0[1], -z0, nx, ny, -nz, b0);
    pushVert(p2[0], p2[1], -z2, nx, ny, -nz, b2);
    pushVert(p1[0], p1[1], -z1, nx, ny, -nz, b1);
  };

  const emitPolyFB = (pts: Array<[number, number]>) => {
    const n = pts.length;
    if (n < 3) return;
    const fCols = pts.map(([px, py]) => evalColor(px, py, 0.98, false));
    for (let k = 1; k < n - 1; k++) {
      emitTriFrontBack(pts[0], pts[k], pts[k + 1], fCols[0], fCols[k], fCols[k + 1]);
    }
  };

  const emitSideQuad = (a: [number, number], b: [number, number]) => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) return;
    const fnx = dy / len;
    const fny = -dx / len;

    const scA = sampleScorch(a[0], a[1]);
    const scB = sampleScorch(b[0], b[1]);
    let nxA = fnx,
      nyA = fny,
      nxB = fnx,
      nyB = fny;
    if (scA > 0.12) {
      const gn = terrain.normalWorld(a[0], a[1]);
      nxA = gn.nx;
      nyA = gn.ny;
    }
    if (scB > 0.12) {
      const gn = terrain.normalWorld(b[0], b[1]);
      nxB = gn.nx;
      nyB = gn.ny;
    }

    const zA = zHalfAt(a[0], a[1]);
    const zB = zHalfAt(b[0], b[1]);

    const isTop = fny > 0.65;
    const shA = nyA < -0.2 ? 0.62 : 0.92 + 0.18 * nyA;
    const shB = nyB < -0.2 ? 0.62 : 0.92 + 0.18 * nyB;
    const cAF = evalColor(a[0], a[1], shA, isTop);
    const cBF = evalColor(b[0], b[1], shB, isTop);
    const cAB: [number, number, number] = [cAF[0] * 0.68, cAF[1] * 0.68, cAF[2] * 0.72];
    const cBB: [number, number, number] = [cBF[0] * 0.68, cBF[1] * 0.68, cBF[2] * 0.72];

    pushVert(a[0], a[1], zA, nxA, nyA, 0, cAF);
    pushVert(a[0], a[1], -zA, nxA, nyA, 0, cAB);
    pushVert(b[0], b[1], -zB, nxB, nyB, 0, cBB);

    pushVert(a[0], a[1], zA, nxA, nyA, 0, cAF);
    pushVert(b[0], b[1], -zB, nxB, nyB, 0, cBB);
    pushVert(b[0], b[1], zB, nxB, nyB, 0, cBF);
  };

  const interp = (va: number, vb: number): number => {
    const denom = va - vb;
    if (Math.abs(denom) < 1e-7) return 0.5;
    const t = va / denom;
    return t < 0.005 ? 0.005 : t > 0.995 ? 0.995 : t;
  };

  // 在同一 0.84m (6格) Low-Poly 折面晶格内部做水平贪心合并，既保留立体折面棱角又大幅减少面数
  const mergeKey = (ix: number, iy: number): number => {
    const r0 = iy * FNX + ix;
    const r1 = r0 + FNX;
    if (
      scorch[r0] > 0.01 ||
      scorch[r0 + 1] > 0.01 ||
      scorch[r1] > 0.01 ||
      scorch[r1 + 1] > 0.01
    ) {
      return -1;
    }
    const m = fmat[r0] || 2;
    if (m !== (fmat[r0 + 1] || 2) || m !== (fmat[r1] || 2) || m !== (fmat[r1 + 1] || 2)) {
      return -1;
    }
    const wx0 = -HALF_W + ix * FSTEP;
    const wx1 = -HALF_W + (ix + 1) * FSTEP;
    const wy = (iy + 0.5) * FSTEP;
    const rowIdx = Math.floor(wy / 1.05);
    const shift = rowIdx & 1 ? 1.05 : 0;
    const col0 = Math.floor((wx0 + HALF_W + shift) / 2.1);
    const col1 = Math.floor((wx1 + HALF_W + shift) / 2.1);
    if (col0 !== col1) {
      return -1;
    }
    const facetBucket = col0 * 1000;
    if (m === 1) {
      const topLip = terrain.sampleSdf(wx0, wy + 0.24) <= 0 ? 1 : 0;
      return 900000 + topLip;
    }
    if (m === 2 && look.pillarAccent) {
      const p0 = ((wx0 + HALF_W) % 8.4) < 1.4 ? 1 : 0;
      const p1 = ((wx1 + HALF_W) % 8.4) < 1.4 ? 1 : 0;
      if (p0 !== p1) return -1;
      return facetBucket + 20 + p0;
    }
    if (m === 3 && look.magmaVein && wy >= 2.1 && wy <= 2.9) {
      return -1;
    }
    return facetBucket + m * 100;
  };

  for (let iy = 0; iy < CH; iy++) {
    const y0 = iy * FSTEP;
    const y1 = (iy + 1) * FSTEP;
    let ix = 0;

    while (ix < CW) {
      const r0 = iy * FNX + ix;
      const r1 = r0 + FNX;
      const v0 = sdf[r0];
      const v1 = sdf[r0 + 1];
      const v2 = sdf[r1 + 1];
      const v3 = sdf[r1];

      const mask =
        (v0 > 0 ? 1 : 0) |
        (v1 > 0 ? 2 : 0) |
        (v2 > 0 ? 4 : 0) |
        (v3 > 0 ? 8 : 0);

      if (mask === 0) {
        ix++;
        continue;
      }

      if (mask === 15) {
        const mk = mergeKey(ix, iy);
        if (mk >= 0) {
          let end = ix;
          while (end + 1 < CW) {
            const nr0 = iy * FNX + (end + 1);
            const nr1 = nr0 + FNX;
            if (
              sdf[nr0] > 0 &&
              sdf[nr0 + 1] > 0 &&
              sdf[nr1 + 1] > 0 &&
              sdf[nr1] > 0 &&
              mergeKey(end + 1, iy) === mk
            ) {
              end++;
            } else {
              break;
            }
          }
          const rx0 = -HALF_W + ix * FSTEP;
          const rx1 = -HALF_W + (end + 1) * FSTEP;
          const midX = (rx0 + rx1) * 0.5;
          const midY = (y0 + y1) * 0.5;
          const fc = evalColor(midX, midY, 0.98, false);
          emitTriFrontBack([rx0, y0], [rx1, y0], [rx1, y1], fc, fc, fc);
          emitTriFrontBack([rx0, y0], [rx1, y1], [rx0, y1], fc, fc, fc);
          ix = end + 1;
          continue;
        }

        const x0 = -HALF_W + ix * FSTEP;
        const x1 = -HALF_W + (ix + 1) * FSTEP;
        emitPolyFB([
          [x0, y0],
          [x1, y0],
          [x1, y1],
          [x0, y1],
        ]);
        ix++;
        continue;
      }

      const x0 = -HALF_W + ix * FSTEP;
      const x1 = -HALF_W + (ix + 1) * FSTEP;
      const c0: [number, number] = [x0, y0];
      const c1: [number, number] = [x1, y0];
      const c2: [number, number] = [x1, y1];
      const c3: [number, number] = [x0, y1];

      const e0: [number, number] = [x0 + FSTEP * interp(v0, v1), y0];
      const e1: [number, number] = [x1, y0 + FSTEP * interp(v1, v2)];
      const e2: [number, number] = [x0 + FSTEP * interp(v3, v2), y1];
      const e3: [number, number] = [x0, y0 + FSTEP * interp(v0, v3)];

      switch (mask) {
        case 1:
          emitPolyFB([c0, e0, e3]);
          emitSideQuad(e0, e3);
          break;
        case 2:
          emitPolyFB([c1, e1, e0]);
          emitSideQuad(e1, e0);
          break;
        case 3:
          emitPolyFB([c0, c1, e1, e3]);
          emitSideQuad(e1, e3);
          break;
        case 4:
          emitPolyFB([c2, e2, e1]);
          emitSideQuad(e2, e1);
          break;
        case 5: {
          const vc = 0.25 * (v0 + v1 + v2 + v3);
          if (vc > 0) {
            emitPolyFB([c0, e0, e1, c2, e2, e3]);
            emitSideQuad(e0, e1);
            emitSideQuad(e2, e3);
          } else {
            emitPolyFB([c0, e0, e3]);
            emitSideQuad(e0, e3);
            emitPolyFB([c2, e2, e1]);
            emitSideQuad(e2, e1);
          }
          break;
        }
        case 6:
          emitPolyFB([c1, c2, e2, e0]);
          emitSideQuad(e2, e0);
          break;
        case 7:
          emitPolyFB([c0, c1, c2, e2, e3]);
          emitSideQuad(e2, e3);
          break;
        case 8:
          emitPolyFB([c3, e3, e2]);
          emitSideQuad(e3, e2);
          break;
        case 9:
          emitPolyFB([c0, e0, e2, c3]);
          emitSideQuad(e0, e2);
          break;
        case 10: {
          const vc = 0.25 * (v0 + v1 + v2 + v3);
          if (vc > 0) {
            emitPolyFB([c1, e1, e2, c3, e3, e0]);
            emitSideQuad(e1, e2);
            emitSideQuad(e3, e0);
          } else {
            emitPolyFB([c1, e1, e0]);
            emitSideQuad(e1, e0);
            emitPolyFB([c3, e3, e2]);
            emitSideQuad(e3, e2);
          }
          break;
        }
        case 11:
          emitPolyFB([c0, c1, e1, e2, c3]);
          emitSideQuad(e1, e2);
          break;
        case 12:
          emitPolyFB([e3, e1, c2, c3]);
          emitSideQuad(e3, e1);
          break;
        case 13:
          emitPolyFB([c0, e0, e1, c2, c3]);
          emitSideQuad(e0, e1);
          break;
        case 14:
          emitPolyFB([e0, c1, c2, c3, e3]);
          emitSideQuad(e3, e0);
          break;
      }

      ix++;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('aPbr', new THREE.Float32BufferAttribute(pbr, 2));
  geo.computeBoundingSphere();

  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = 'sdf_terrain_mesh';
  return mesh;
}

// ================================================================ 5. Low-Poly 折面波浪高光海洋材质

function createLowPolyOceanMesh(look: BiomeLook, waterY: number): {
  mesh: THREE.Mesh;
  uniforms: {
    uTime: { value: number };
    uShallow: { value: THREE.Color };
    uDeep: { value: THREE.Color };
    uSpec: { value: THREE.Color };
    uSkyHorizon: { value: THREE.Color };
    uFogCol: { value: THREE.Color };
    uFogDen: { value: number };
  };
} {
  const geo = new THREE.PlaneGeometry(280, 120, 96, 40);
  geo.rotateX(-Math.PI / 2);
  const uniforms = {
    uTime: { value: 0 },
    uShallow: { value: new THREE.Color(look.waterShallow) },
    uDeep: { value: new THREE.Color(look.waterDeep) },
    uSpec: { value: new THREE.Color(look.waterSpec) },
    uSkyHorizon: { value: new THREE.Color(look.skyHorizon) },
    uFogCol: { value: new THREE.Color(look.fog) },
    uFogDen: { value: look.fogDensity },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform float uTime;
      varying vec3 vWPos;
      varying float vWave;
      void main() {
        vec3 p = position;
        float w1 = sin(p.x * 0.34 + uTime * 1.6 + p.z * 0.18) * 0.13;
        float w2 = cos(p.x * 0.19 - uTime * 1.15 + p.z * 0.40) * 0.10;
        float w3 = sin((p.x + p.z) * 0.58 + uTime * 2.2) * 0.045;
        float mask = smoothstep(0.4, 4.5, abs(p.z));
        p.y += (w1 + w2 + w3) * (0.25 + 0.75 * mask);
        vWave = w1 + w2;
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      precision highp float;
      uniform float uTime;
      uniform vec3 uShallow, uDeep, uSpec, uSkyHorizon, uFogCol;
      uniform float uFogDen;
      varying vec3 vWPos;
      varying float vWave;
      void main() {
        // 连续解析微波法线：呈现《逃离鸭科夫》般清透丝滑的次世代 PBR 水面反射与波光粼粼感
        float nx1 = cos(vWPos.x * 0.42 + uTime * 1.7 + vWPos.z * 0.22) * 0.085;
        float nx2 = sin(vWPos.x * 1.35 - uTime * 2.6 + vWPos.z * 0.95) * 0.038;
        float nz1 = -sin(vWPos.z * 0.48 - uTime * 1.3 + vWPos.x * 0.21) * 0.085;
        float nz2 = cos(vWPos.z * 1.55 + uTime * 2.9 - vWPos.x * 1.1) * 0.036;
        vec3 n = normalize(vec3(-(nx1 + nx2), 1.0, -(nz1 + nz2)));

        float distZ = clamp((-vWPos.z + 2.0) / 52.0, 0.0, 1.0);
        vec3 base = mix(uShallow, uDeep, smoothstep(0.0, 0.86, distZ));

        vec3 lightDir = normalize(vec3(-0.36, 0.78, 0.51));
        vec3 viewDir = normalize(cameraPosition - vWPos);
        float ndv = clamp(dot(n, viewDir), 0.0, 1.0);
        // 菲涅尔天光反射（远海平滑映出暖亮天际线）
        float fresnel = 0.04 + 0.96 * pow(1.0 - ndv, 4.2);

        vec3 halfV = normalize(lightDir + viewDir);
        float ndh = clamp(dot(n, halfV), 0.0, 1.0);
        float specTight = pow(ndh, 140.0) * 1.65;
        float specBroad = pow(ndh, 22.0) * 0.28;
        // 浪尖次表面透光翡翠感
        float sss = clamp(vWave * 2.8 + 0.25, 0.0, 1.0) * (1.0 - distZ * 0.65) * 0.18;

        vec3 col = mix(base + uShallow * sss, uSkyHorizon * 0.94, fresnel * 0.32);
        col += uSpec * (specTight + specBroad);

        float camDist = length(cameraPosition - vWPos);
        float fogF = 1.0 - exp(-uFogDen * uFogDen * camDist * camDist * 0.55);
        col = mix(col, uFogCol, clamp(fogF, 0.0, 0.85));

        gl_FragColor = vec4(col, 0.9);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, waterY, -24);
  mesh.renderOrder = 4;
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}

// ================================================================ 主场景构建与同步

export function buildArenaView(sim: Sim): ArenaView {
  const root = new THREE.Group();
  root.name = 'worm_arena';
  scene.add(root);

  const initLook = resolveBiomeLook(sim.terrain.biome);

  // 1. 灯光组：《逃离鸭科夫》级高反差暖阳主投影光 + 克制天光漫射 + 微侧补光 + 立体逆光轮廓
  const hemi = new THREE.HemisphereLight(initLook.hemiSky, initLook.hemiGround, 0.68);
  root.add(hemi);

  const sun = new THREE.DirectionalLight(initLook.sunColor, initLook.sunIntensity * 1.12);
  sun.castShadow = true;
  let isPhone = false;
  try {
    const n = globalThis.navigator as Navigator | undefined;
    isPhone = !!n && (n.maxTouchPoints ?? 0) > 0 && !(globalThis.matchMedia?.('(any-pointer: fine)').matches ?? true);
  } catch {
    isPhone = false;
  }
  const mapSz = isPhone ? 1024 : 2048;
  sun.shadow.mapSize.set(mapSz, mapSz);
  Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 18, bottom: -16, near: 1, far: 95 });
  sun.shadow.bias = -0.00035;
  sun.shadow.normalBias = 0.012;
  sun.shadow.radius = 3.2;
  sun.position.set(-18, 24, 14);
  root.add(sun);
  root.add(sun.target);

  const fill = new THREE.DirectionalLight(initLook.fillColor, 0.14);
  fill.position.set(14, 9, 16);
  root.add(fill);

  const rimBack = new THREE.DirectionalLight(initLook.rimColor, 0.88);
  rimBack.position.set(12, 18, -18);
  root.add(rimBack);

  // 2. 大气渐变天穹背景
  const skyBg = buildSkyBackdrop(initLook);
  root.add(skyBg.mesh);

  // 3. 地形切面与岛面可摧毁生态景物容器
  const terrainGroup = new THREE.Group();
  terrainGroup.name = 'terrain_slab';
  root.add(terrainGroup);

  const decorGroup = new THREE.Group();
  decorGroup.name = 'island_decor';
  root.add(decorGroup);

  // 4. 多层动态远景容器
  const vistaHolder = new THREE.Group();
  vistaHolder.name = 'vista';
  root.add(vistaHolder);
  let vistaRig: VistaRig | null = null;
  let decorSpots: DecorSpot[] = [];

  // 5. Low-Poly 折面波浪大海 + 前断面透明水体立面 + 深海衬底 + 贴岸浪花
  const ocean = createLowPolyOceanMesh(initLook, sim.waterY);
  const water = ocean.mesh;
  root.add(water);

  const cutGeo = new THREE.PlaneGeometry(240, 24);
  cutGeo.translate(0, -12, 0);
  const cutMat = new THREE.MeshBasicMaterial({
    color: initLook.waterCut,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });
  const waterCut = new THREE.Mesh(cutGeo, cutMat);
  waterCut.position.set(0, sim.waterY, 1.0);
  waterCut.renderOrder = 5;
  root.add(waterCut);

  const deepGeo = new THREE.PlaneGeometry(280, 140);
  deepGeo.rotateX(-Math.PI / 2);
  const deepMat = new THREE.MeshBasicMaterial({ color: initLook.waterDeep });
  const deepFloor = new THREE.Mesh(deepGeo, deepMat);
  deepFloor.position.set(0, -5.5, -24);
  root.add(deepFloor);

  // 贴岸柔滑白浪花泡泡带（宽瓣重叠 + 无暗边，呈现丝滑拍岸浪沫！）
  const MAX_FOAM = 640;
  const foamUnitGeo = new THREE.CylinderGeometry(CELL * 0.76, CELL * 0.82, 0.045, 8);
  const foamMat = new THREE.MeshBasicMaterial({
    color: initLook.foam,
    transparent: true,
    opacity: 0.74,
    depthWrite: false,
    toneMapped: false,
  });
  const foamMesh = new THREE.InstancedMesh(foamUnitGeo, foamMat, MAX_FOAM);
  foamMesh.count = 0;
  foamMesh.renderOrder = 6;
  foamMesh.frustumCulled = false;
  root.add(foamMesh);

  let foamCoords: Array<[number, number, number]> = [];
  let lastFoamWaterRow = -999;

  // 6. 四大玩法实物道具容器
  const propsGroup = new THREE.Group();
  propsGroup.name = 'arena_props';
  root.add(propsGroup);

  const barrelGeo = makeBarrelGeo();
  const mineBaseGeo = makeMineBaseGeo();
  const mineLampGeo = new THREE.SphereGeometry(0.062, 7, 5);
  const healBoxGeo = makeCrateBoxGeo('heal');
  const ammoBoxGeo = makeCrateBoxGeo('ammo');
  const healChuteGeo = makeChuteGeo('heal');
  const ammoChuteGeo = makeChuteGeo('ammo');
  const graveGeo0 = makeGraveGeo(0, 'classic');
  const graveGeo1 = makeGraveGeo(1, 'classic');
  const graveGeoFish = makeGraveGeo(0, 'salted_fish');
  const graveGeoToilet = makeGraveGeo(0, 'gold_toilet');
  const graveGeoCrown = makeGraveGeo(0, 'crown_duck');

  const MAX_PROPS = 16;
  const barrelInst = new THREE.InstancedMesh(barrelGeo, getLowPolyMat(), MAX_PROPS);
  barrelInst.count = 0;
  barrelInst.castShadow = true;
  barrelInst.receiveShadow = true;
  barrelInst.frustumCulled = false;
  propsGroup.add(barrelInst);

  const mineBaseInst = new THREE.InstancedMesh(mineBaseGeo, getLowPolyMat(), MAX_PROPS);
  mineBaseInst.count = 0;
  mineBaseInst.castShadow = false;
  mineBaseInst.receiveShadow = true;
  mineBaseInst.frustumCulled = false;
  propsGroup.add(mineBaseInst);

  const mineLampMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const mineLampInst = new THREE.InstancedMesh(mineLampGeo, mineLampMat, MAX_PROPS);
  mineLampInst.count = 0;
  mineLampInst.frustumCulled = false;
  mineLampInst.setColorAt(0, new THREE.Color(1, 1, 1));
  propsGroup.add(mineLampInst);

  const cratePool = new Map<number, { grp: THREE.Group; chute: THREE.Mesh; kind: 'heal' | 'ammo' }>();
  const graveList: Array<{ grp: THREE.Group; spawnT: number }> = [];

  const MAX_SHADOWS = 28;
  const shadowGeo = new THREE.PlaneGeometry(1, 1);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: getContactShadowTex(),
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const contactShadowInst = new THREE.InstancedMesh(shadowGeo, shadowMat, MAX_SHADOWS);
  contactShadowInst.count = 0;
  contactShadowInst.renderOrder = 5;
  contactShadowInst.frustumCulled = false;
  propsGroup.add(contactShadowInst);

  let curBiome: BiomeId | null = null;
  let curSeed = -999999;
  let curLookId: RenderLookId | null = null;
  let lastTerrainRef: Terrain | null = null;
  let lastTerrainVersion = -1;
  let shownWaterY = sim.waterY;

  // 升级微缩粘土/砂岩程序化地形 PBR 材质（世界空间岩层微肌理 + 水下动态焦散折射 + 浪花湿润光泽岸线 + 桥洞纵深压暗，0 额外 Draw Call！）
  const terrainUniforms = {
    uTime: { value: 0 },
    uWaterY: { value: sim.waterY },
    uIsMagma: { value: sim.terrain.biome === 'magma' ? 1 : 0 },
  };
  const terrainSlabMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.78,
    metalness: 0.02,
    envMapIntensity: 0.45,
  });
  terrainSlabMat.onBeforeCompile = sh => {
    sh.uniforms.uTime = terrainUniforms.uTime;
    sh.uniforms.uWaterY = terrainUniforms.uWaterY;
    sh.uniforms.uIsMagma = terrainUniforms.uIsMagma;
    sh.vertexShader =
      'varying vec3 vTWPos;\nvarying vec3 vTWNrm;\n' +
      sh.vertexShader
        .replace(
          '#include <beginnormal_vertex>',
          '#include <beginnormal_vertex>\n vTWNrm = normalize(mat3(modelMatrix) * objectNormal);',
        )
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\n vTWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;',
        );
    sh.fragmentShader =
      'varying vec3 vTWPos;\nvarying vec3 vTWNrm;\nuniform float uTime;\nuniform float uWaterY;\nuniform float uIsMagma;\n' +
      `
float terrHash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float terrNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(terrHash(i + vec3(0,0,0)), terrHash(i + vec3(1,0,0)), f.x),
        mix(terrHash(i + vec3(0,1,0)), terrHash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(terrHash(i + vec3(0,0,1)), terrHash(i + vec3(1,0,1)), f.x),
        mix(terrHash(i + vec3(0,1,1)), terrHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
// 动态水下阳光焦散网纹（双层反相波形干涉，呈清透海底晃动亮丝！）
float waterCaustic(vec2 p, float t) {
  float a = sin(p.x * 2.1 + t * 1.45 + sin(p.y * 1.8 - t * 1.1)) * cos(p.y * 2.3 - t * 1.25 + cos(p.x * 1.6 + t * 0.9));
  float b = sin(p.x * 3.4 - t * 1.85 + p.y * 2.2) * cos(p.y * 3.1 + t * 1.65 - p.x * 1.7);
  float ridge = 1.0 - abs(a * 0.6 + b * 0.4);
  return pow(clamp(ridge, 0.0, 1.0), 5.5);
}
` +
      sh.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          vec3 wn = normalize(vTWNrm);
          // 1) 世界空间两级砂岩/粘土颗粒与微层理纹理（告别平涂单色方块墙！）
          float strata = sin(vTWPos.y * 5.2 + terrNoise(vTWPos * 0.85) * 2.2) * 0.5 + 0.5;
          float fineGrain = terrNoise(vTWPos * 4.6) * 0.65 + terrNoise(vTWPos * 12.0) * 0.35;
          float topMask = smoothstep(0.55, 0.85, wn.y);
          float sideMask = 1.0 - topMask;
          float cliffVar = mix(0.89, 1.10, strata * 0.52 + fineGrain * 0.48);
          float turfVar = mix(0.92, 1.12, terrNoise(vec3(vTWPos.x * 1.4, 0.0, vTWPos.z * 1.4)) * 0.6 + fineGrain * 0.4);
          diffuseColor.rgb *= mix(cliffVar, turfVar, topMask);

          // 2) 桥洞/断层后壁与底面自然景深暗角（拉出厚实的 2.5D 微缩沙盘切面立体感！）
          float backShadow = smoothstep(0.65, -0.85, vTWPos.z);
          float underFace = smoothstep(0.15, -0.75, wn.y);
          float depthDark = clamp(backShadow * 0.24 * sideMask + underFace * 0.34, 0.0, 0.52);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.46, 0.54, 0.72), depthDark);

          // 3) 湿润拍岸带压暗（水线以上 0.45m 真实浸湿岩石质感）+ 水下礁壁柔蓝吸收
          float hAbove = vTWPos.y - uWaterY;
          float wetBand = (1.0 - smoothstep(0.0, 0.48, hAbove)) * step(-0.25, hAbove);
          diffuseColor.rgb *= mix(1.0, 0.74, wetBand * (1.0 - uIsMagma * 0.65));
          if (hAbove < 0.0) {
            float subDepth = clamp(-hAbove / 3.2, 0.0, 1.0);
            vec3 subTint = uIsMagma > 0.5 ? vec3(0.95, 0.32, 0.10) : vec3(0.12, 0.56, 0.74);
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.55 + subTint * 0.28, subDepth * 0.62);
          }
          `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          float n0 = terrNoise(vTWPos * 3.4);
          float nx = terrNoise(vTWPos * 3.4 + vec3(0.08, 0.0, 0.0)) - n0;
          float ny = terrNoise(vTWPos * 3.4 + vec3(0.0, 0.08, 0.0)) - n0;
          float reliefAmt = (1.0 - smoothstep(0.55, 0.85, normalize(vTWNrm).y)) * 0.52 + 0.14;
          normal = normalize(normal + vec3(nx, ny, 0.0) * reliefAmt);`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          float rNoise = (terrNoise(vTWPos * 6.5) - 0.5) * 0.16;
          float rWet = 1.0 - smoothstep(-0.1, 0.46, vTWPos.y - uWaterY);
          roughnessFactor = mix(clamp(roughnessFactor + rNoise, 0.55, 0.96), 0.18, rWet * (1.0 - uIsMagma * 0.7));`,
        )
        .replace(
          '#include <opaque_fragment>',
          `{
            // 4) 动态水下阳光焦散网纹 + 海面向上折射水波反光（让沿岸湿岩壁与水下礁石波光粼粼！）
            float hAboveC = vTWPos.y - uWaterY;
            if (uIsMagma < 0.5) {
              if (hAboveC < 2.2) {
                float caust = waterCaustic(vTWPos.xy + vec2(vTWPos.z * 0.7, 0.0), uTime);
                // 水下直射焦散
                float subMask = smoothstep(0.15, -0.18, hAboveC) * exp(max(hAboveC, -4.5) * 0.48);
                // 水面上方 0..2.1m 沿岸波浪反射水光（真实阳光经海面折到礁壁上的摇曳青金光纹！）
                float bounceMask = smoothstep(-0.05, 0.16, hAboveC) * exp(-max(0.0, hAboveC) * 1.15);
                outgoingLight += vec3(0.36, 0.96, 1.0) * caust * (subMask * 0.92 + bounceMask * 0.34);
              }
            } else {
              // 火山熔岩海向沿岸低矮玄武岩墙投射温暖摇曳的岩浆底光！
              float lavaGlow = exp(-max(0.0, hAboveC + 0.2) * 0.66) * (0.78 + 0.22 * sin(uTime * 3.1 + vTWPos.x * 1.4));
              float downBoost = clamp(-normalize(vTWNrm).y * 0.5 + 0.65, 0.2, 1.0);
              outgoingLight += vec3(1.22, 0.36, 0.08) * lavaGlow * downBoost * 0.42;
            }
          }
          #include <opaque_fragment>`,
        );
  };
  terrainSlabMat.customProgramCacheKey = () => 'worm_diorama_terrain_v2';

  function applyBiomeTheme(terrain: Terrain, force = false) {
    applyBiomePbrEnv(scene, terrain.biome);
    const activeLookId = RENDER_LOOK.id;
    if (!force && curBiome === terrain.biome && curSeed === terrain.seed && curLookId === activeLookId) return;
    curBiome = terrain.biome;
    curSeed = terrain.seed;
    curLookId = activeLookId;
    const look = resolveBiomeLook(terrain.biome);
    const ap = getRenderLookPreset().arena;

    scene.background = new THREE.Color(look.skyMid);
    scene.fog = new THREE.FogExp2(look.fog, look.fogDensity);
    hemi.color.setHex(look.hemiSky);
    hemi.groundColor.setHex(look.hemiGround);
    hemi.intensity = ap.hemiMul;
    sun.color.setHex(look.sunColor);
    sun.intensity = look.sunIntensity * ap.sunMul;
    fill.color.setHex(look.fillColor);
    fill.intensity = ap.fillMul;
    rimBack.color.setHex(look.rimColor);
    rimBack.intensity = ap.rimMul;
    setRim(look.rimColor, 0.34);

    skyBg.setLook(look);
    ocean.uniforms.uShallow.value.setHex(look.waterShallow);
    ocean.uniforms.uDeep.value.setHex(look.waterDeep);
    ocean.uniforms.uSpec.value.setHex(look.waterSpec);
    ocean.uniforms.uSkyHorizon.value.setHex(look.skyHorizon);
    ocean.uniforms.uFogCol.value.setHex(look.fog);
    ocean.uniforms.uFogDen.value = look.fogDensity;

    cutMat.color.setHex(look.waterCut);
    deepMat.color.setHex(look.waterDeep);
    foamMat.color.setHex(look.foam);

    // 重建多层动态远景
    if (vistaRig) {
      vistaHolder.remove(vistaRig.group);
      vistaRig.dispose();
      vistaRig = null;
    }
    vistaRig = buildRichVista(terrain.seed, terrain.biome, sim.waterY);
    vistaHolder.add(vistaRig.group);

    // 初始化当前岛礁的地表生态锚点
    decorSpots = generateDecorSpots(terrain, sim.waterY);
  }

  function refreshLook(curSim: Sim) {
    applyBiomeTheme(curSim.terrain, true);
    rebuildTerrain(curSim.terrain);
  }

  function rebuildFoamBand(terrain: Terrain, waterY: number) {
    const wy = Math.max(0, Math.min(GH - 1, Math.floor(waterY / CELL)));
    lastFoamWaterRow = wy;
    foamCoords = [];
    const solidAt = (gx: number, gy: number) => gx >= 0 && gx < GW && gy >= 0 && gy < GH && terrain.at(gx, gy) > 0;

    for (let gx = 0; gx < GW; gx++) {
      const hitWater = solidAt(gx, wy) || (wy > 0 && solidAt(gx, wy - 1));
      if (!hitWater) continue;
      const wx = -HALF_W + (gx + 0.5) * CELL;
      if (foamCoords.length < MAX_FOAM) foamCoords.push([wx, 0.96, gx * 0.37]);
      if (foamCoords.length < MAX_FOAM) foamCoords.push([wx, -0.96, gx * 0.37 + 1.5]);

      const leftAir = !solidAt(gx - 1, wy) && !(wy > 0 && solidAt(gx - 1, wy - 1));
      const rightAir = !solidAt(gx + 1, wy) && !(wy > 0 && solidAt(gx + 1, wy - 1));
      if (leftAir && gx > 0) {
        const lx = -HALF_W + (gx - 0.5) * CELL;
        for (let vz = -2; vz <= 2; vz++) {
          if (foamCoords.length < MAX_FOAM) foamCoords.push([lx, vz * CELL, gx * 0.5 + vz]);
        }
      }
      if (rightAir && gx < GW - 1) {
        const rx = -HALF_W + (gx + 1.5) * CELL;
        for (let vz = -2; vz <= 2; vz++) {
          if (foamCoords.length < MAX_FOAM) foamCoords.push([rx, vz * CELL, gx * 0.5 + vz]);
        }
      }
    }
    foamMesh.count = foamCoords.length;
  }

  function rebuildTerrain(terrain: Terrain) {
    applyBiomeTheme(terrain);
    lastTerrainRef = terrain;
    lastTerrainVersion = terrain.version;

    for (const grp of [terrainGroup, decorGroup]) {
      while (grp.children.length > 0) {
        const old = grp.children[0];
        grp.remove(old);
        old.traverse(o => {
          const m = o as THREE.Mesh;
          if (m.isMesh && !m.userData.sharedGeo) m.geometry.dispose();
        });
      }
    }

    const look = resolveBiomeLook(terrain.biome);
    const mesh = buildExtrudedSdfTerrainMesh(terrain, look, terrainSlabMat);
    terrainGroup.add(mesh);

    // 同步重建存活的岛面 3D 植被/栏杆/晶簇（被炸空地基的自动崩毁移除）
    buildIslandDecorMeshes(terrain, decorSpots, decorGroup);

    rebuildFoamBand(terrain, shownWaterY);
  }

  rebuildTerrain(sim.terrain);

  const _m4 = new THREE.Matrix4();
  const _pos = new THREE.Vector3();
  const _quat = new THREE.Quaternion();
  const _euler = new THREE.Euler();
  const _scl = new THREE.Vector3();
  const _col = new THREE.Color();

  function sync(curSim: Sim, time: number, camX: number, camY: number) {
    if (curSim.terrain !== lastTerrainRef || curSim.terrain.version !== lastTerrainVersion) {
      rebuildTerrain(curSim.terrain);
    }

    // 天穹跟随镜头平滑视差，确保无论远近景都满屏包裹
    skyBg.mesh.position.set(camX * 0.88, 15 + (camY - 10) * 0.65, -92);

    // 1. 太阳投影框跟随相机视野
    const sCam = sun.shadow.camera as THREE.OrthographicCamera;
    const isWide = camera.position.z > 34;
    const wantHX = isWide ? 30 : 16;
    const wantHY = isWide ? 18 : 12;
    if (sCam.right !== wantHX || sCam.top !== wantHY) {
      sCam.left = -wantHX;
      sCam.right = wantHX;
      sCam.top = wantHY;
      sCam.bottom = -wantHY;
      sCam.updateProjectionMatrix();
    }
    const step = ((sCam.right - sCam.left) / sun.shadow.mapSize.x) * 2;
    const sx = Math.round(camX / step) * step;
    const sy = Math.round(camY / step) * step;
    sun.position.set(sx - 13, sy + 23, 21);
    sun.target.position.set(sx, sy, 0);
    sun.target.updateMatrixWorld();

    // 2. 动态远景：随风云层、风车/涡轮/探照灯旋转、帆船拖船起伏、海鸥扇翅盘旋、火山余烬浮动
    if (vistaRig) {
      const windSpd = 0.55 + curSim.wind * 0.85;
      const cx = (((time * windSpd) % 130) + 130) % 130;
      vistaRig.clouds.position.x = cx - 65;

      for (const r of vistaRig.rotors) {
        const wMul = r.windDriven ? (Math.abs(curSim.wind) < 0.12 ? 0.35 : curSim.wind * 2.1) : 1;
        const ang = time * r.baseSpd * wMul;
        if (r.axis === 'z') r.obj.rotation.z = ang;
        else r.obj.rotation.y = ang;
      }

      for (const b of vistaRig.boats) {
        b.obj.position.x = b.baseX + Math.sin(time * 0.28 + b.ph) * b.amp;
        b.obj.position.y = shownWaterY + Math.sin(time * 1.65 + b.ph) * 0.12;
        b.obj.rotation.z = Math.sin(time * 1.45 + b.ph) * 0.065;
        b.obj.rotation.x = Math.cos(time * 1.15 + b.ph) * 0.04;
      }

      for (const bd of vistaRig.birds) {
        const a = time * bd.spd + bd.ph;
        bd.grp.position.set(
          bd.cx + Math.cos(a) * bd.r,
          bd.cy + Math.sin(a * 2) * 0.45,
          bd.cz + Math.sin(a) * bd.r * 0.45
        );
        bd.grp.rotation.y = -a + Math.PI / 2;
        bd.grp.rotation.z = 0.16;
        const flap = Math.sin(time * 7.5 + bd.ph * 2.1) * 0.52;
        bd.wingL.rotation.z = flap;
        bd.wingR.rotation.z = -flap;
      }

      for (const fl of vistaRig.floaters) {
        fl.obj.position.y = fl.baseY + Math.sin(time * 1.3 + fl.ph) * 0.65;
        fl.obj.rotation.y = time * 0.45 + fl.ph;
      }
    }

    // 3. Low-Poly 折面海面升降、水下动态焦散/草丛风动 Uniforms 与贴岸白浪花脉动
    shownWaterY += (curSim.waterY - shownWaterY) * 0.18;
    ocean.uniforms.uTime.value = time;
    terrainUniforms.uTime.value = time;
    terrainUniforms.uWaterY.value = shownWaterY;
    terrainUniforms.uIsMagma.value = curSim.terrain.biome === 'magma' ? 1 : 0;
    GRASS_UNIFORMS.uTime.value = time;
    GRASS_UNIFORMS.uWind.value = curSim.wind;
    water.position.y = shownWaterY;
    waterCut.position.y = shownWaterY;

    const curWaterRow = Math.max(0, Math.min(GH - 1, Math.floor(shownWaterY / CELL)));
    if (curWaterRow !== lastFoamWaterRow) {
      rebuildFoamBand(curSim.terrain, shownWaterY);
    }
    for (let i = 0; i < foamCoords.length; i++) {
      const [fx, fz, ph] = foamCoords[i];
      const pulse = 0.86 + 0.18 * Math.sin(time * 2.8 + ph);
      _pos.set(fx, shownWaterY + 0.03, fz);
      _scl.set(pulse, 1, pulse);
      _m4.compose(_pos, _quat, _scl);
      foamMesh.setMatrixAt(i, _m4);
    }
    if (foamCoords.length > 0) {
      foamMesh.instanceMatrix.needsUpdate = true;
    }

    // 4. 同步警示油桶
    let bCount = 0;
    _scl.set(1, 1, 1);
    for (const b of curSim.barrels) {
      if (!b.alive || bCount >= MAX_PROPS) continue;
      _pos.set(b.x, b.y, -0.04);
      const tilt = b.hp < 35 ? Math.sin(time * 18 + b.id) * 0.05 : 0;
      _euler.set(0, 0, tilt);
      _quat.setFromEuler(_euler);
      _m4.compose(_pos, _quat, _scl);
      barrelInst.setMatrixAt(bCount++, _m4);
    }
    barrelInst.count = bCount;
    barrelInst.visible = bCount > 0;
    if (bCount > 0) barrelInst.instanceMatrix.needsUpdate = true;
    _quat.identity();

    // 5. 同步感应地雷
    let mCount = 0;
    _scl.set(1, 1, 1);
    for (const m of curSim.mines) {
      if (!m.alive || mCount >= MAX_PROPS) continue;
      let hop = 0;
      if (m.triggered) {
        if (m.dud) {
          _col.setRGB(0.3, 0.32, 0.36);
        } else {
          const fast = Math.sin(time * 34 + m.id) > 0;
          if (fast) _col.setRGB(2.2, 2.0, 1.5);
          else _col.setRGB(2.2, 0.24, 0.18);
          hop = Math.abs(Math.sin(time * 24)) * 0.04;
        }
      } else {
        const blink = Math.sin(time * 3.4 + m.id * 1.7) > 0.72;
        if (blink) _col.setRGB(1.9, 0.24, 0.18);
        else _col.setRGB(0.56, 0.13, 0.12);
      }

      _pos.set(m.x, m.y + hop, 0.04);
      _m4.compose(_pos, _quat, _scl);
      mineBaseInst.setMatrixAt(mCount, _m4);

      _pos.set(m.x, m.y + hop + 0.22, 0.04);
      _m4.compose(_pos, _quat, _scl);
      mineLampInst.setMatrixAt(mCount, _m4);
      mineLampInst.setColorAt(mCount, _col);
      mCount++;
    }
    mineBaseInst.count = mCount;
    mineBaseInst.visible = mCount > 0;
    mineLampInst.count = mCount;
    mineLampInst.visible = mCount > 0;
    if (mCount > 0) {
      mineBaseInst.instanceMatrix.needsUpdate = true;
      mineLampInst.instanceMatrix.needsUpdate = true;
      if (mineLampInst.instanceColor) mineLampInst.instanceColor.needsUpdate = true;
    }

    // 6. 同步补给箱 + 低多边形拱顶降落伞
    const seenCrates = new Set<number>();
    for (const c of curSim.crates) {
      seenCrates.add(c.id);
      let entry = cratePool.get(c.id);
      if (!entry || entry.kind !== c.kind) {
        if (entry) propsGroup.remove(entry.grp);
        const grp = new THREE.Group();
        const box = new THREE.Mesh(c.kind === 'heal' ? healBoxGeo : ammoBoxGeo, getLowPolyMat());
        box.castShadow = true;
        box.receiveShadow = true;
        const chute = new THREE.Mesh(c.kind === 'heal' ? healChuteGeo : ammoChuteGeo, getLowPolyMat());
        chute.castShadow = false;
        grp.add(box, chute);
        cratePool.set(c.id, (entry = { grp, chute, kind: c.kind }));
        propsGroup.add(grp);
      }
      entry.grp.visible = c.alive;
      if (c.alive) {
        entry.grp.position.set(c.x, c.y, 0.02);
        entry.chute.visible = c.chute;
        entry.grp.rotation.z = c.chute ? Math.sin(time * 3.1 + c.id * 1.3) * 0.16 : 0;
      }
    }
    for (const [id, entry] of cratePool) {
      if (!seenCrates.has(id)) {
        propsGroup.remove(entry.grp);
        cratePool.delete(id);
      }
    }

    // 7. 同步阵亡钢盔石碑
    if (curSim.graves.length < graveList.length) {
      for (const g of graveList) propsGroup.remove(g.grp);
      graveList.length = 0;
    }
    while (graveList.length < curSim.graves.length) {
      const idx = graveList.length;
      const gData = curSim.graves[idx];
      const grp = new THREE.Group();
      const gGeo =
        gData.graveId === 'salted_fish'
          ? graveGeoFish
          : gData.graveId === 'gold_toilet'
            ? graveGeoToilet
            : gData.graveId === 'crown_duck'
              ? graveGeoCrown
              : gData.team === 0
                ? graveGeo0
                : graveGeo1;
      const mesh = new THREE.Mesh(gGeo, getLowPolyMat());
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      grp.add(mesh);
      grp.position.set(gData.x, gData.y, -0.05);
      propsGroup.add(grp);
      graveList.push({ grp, spawnT: time });
    }
    for (let i = 0; i < graveList.length; i++) {
      const gData = curSim.graves[i];
      const item = graveList[i];
      const age = Math.max(0, time - item.spawnT);
      const pop = age < 0.25 ? Math.sin((age / 0.25) * (Math.PI * 0.5)) : 1;
      item.grp.position.set(gData.x, gData.y, -0.05);
      item.grp.scale.set(1, Math.max(0.05, pop), 1);
    }

    // 8. 同步全场角色与油桶的贴地软接触 AO 阴影（单 InstancedMesh = 1 Draw Call，物理落地质感倍增！）
    let shCount = 0;
    _quat.identity();
    for (const w of curSim.worms) {
      if (!w.alive || shCount >= MAX_SHADOWS) continue;
      const gy = curSim.terrain.surfaceY(w.x);
      if (gy <= shownWaterY + 0.05) continue;
      const airH = Math.max(0, w.y - gy);
      if (airH > 4.2) continue;
      const fade = Math.max(0.22, 1 - airH * 0.2);
      const r = 0.72 * (w.bodyScale || 1) * fade;
      _pos.set(w.x, gy + 0.03, 0.02);
      _scl.set(r, 1, r * 0.78);
      _m4.compose(_pos, _quat, _scl);
      contactShadowInst.setMatrixAt(shCount++, _m4);
    }
    for (const b of curSim.barrels) {
      if (!b.alive || shCount >= MAX_SHADOWS) continue;
      const gy = curSim.terrain.surfaceY(b.x);
      if (gy <= shownWaterY + 0.05 || Math.abs(b.y - gy) > 1.8) continue;
      _pos.set(b.x, gy + 0.028, -0.04);
      _scl.set(0.66, 1, 0.56);
      _m4.compose(_pos, _quat, _scl);
      contactShadowInst.setMatrixAt(shCount++, _m4);
    }
    contactShadowInst.count = shCount;
    contactShadowInst.visible = shCount > 0;
    if (shCount > 0) {
      contactShadowInst.instanceMatrix.needsUpdate = true;
    }
  }

  function dispose() {
    scene.remove(root);
    if (vistaRig) {
      vistaRig.dispose();
      vistaRig = null;
    }
    for (const grp of [terrainGroup, decorGroup]) {
      grp.traverse(o => {
        const m = o as THREE.Mesh;
        if (m.isMesh && !m.userData.sharedGeo) m.geometry.dispose();
      });
    }
    terrainSlabMat.dispose();
    skyBg.mesh.geometry.dispose();
    (skyBg.mesh.material as THREE.Material).dispose();
    water.geometry.dispose();
    (water.material as THREE.Material).dispose();
    cutGeo.dispose();
    cutMat.dispose();
    deepGeo.dispose();
    deepMat.dispose();
    foamUnitGeo.dispose();
    foamMat.dispose();
    barrelGeo.dispose();
    mineBaseGeo.dispose();
    mineLampGeo.dispose();
    mineLampMat.dispose();
    healBoxGeo.dispose();
    ammoBoxGeo.dispose();
    healChuteGeo.dispose();
    ammoChuteGeo.dispose();
    graveGeo0.dispose();
    graveGeo1.dispose();
    graveGeoFish.dispose();
    graveGeoToilet.dispose();
    graveGeoCrown.dispose();
    shadowGeo.dispose();
    shadowMat.dispose();
    cratePool.clear();
    graveList.length = 0;
  }

  return {
    root,
    sun,
    water,
    rebuildTerrain,
    refreshLook,
    sync,
    dispose,
  };
}
