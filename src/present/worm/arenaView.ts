// 《嘎嘎乱炸》次世代电影级微缩软陶战斗场景引擎（worm-28）：
// 1. 6 大全主题电影级光影与天穹着色器（阳光翠礁 / 锈铁废坞 / 赤火熔渊 / 极光冰峡[动态极光帷幕] / 金沙遗迹 / 樱谷浮岛）
// 2. 3 种专属动态液面 Shader（清透波光海/绿洲泉、翻涌龟裂玄武岩熔岩海、极地浮冰冰海）
// 3. 全自适应 5 档尺寸（39m 紧凑 ~ 73m 宽幅 ~ 34m 高耸巨堡）连续 SDF 挤压地形 + 立体洞窟/建筑凹陷背墙层 + 6 主题世界空间微纹理 + 战术钢梁专属金属材质
// 4. 全 Blender 5.2 软陶场景模型与远景地标（彻底淘汰 2010 尖刺三角锥与火柴棍，全量 InstancedMesh 合批严守 <= 150 Draw Calls！）
// 5. 随爆炸弹坑实时崩毁的前景软陶生态林/仙人掌/樱树/冰晶/风吹草簇 + 软陶玩法道具（油桶/地雷/补给箱）+ 热气球/风车/帆船/海鸥活体动效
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
import { getSharedMicroNoiseTex, PERF } from '../look/perf';
import { GRADE } from '../look/post';
import { getDuckovModel } from './duckovModels';
import { buildWeaponMesh } from './weapons3d';
import { CELL, type BiomeId, type WeaponId } from '../../core/worm/data';
import { GADGET_SPECS, LOOT_TIER_COLORS } from '../../core/worm/ranked';
import type { Terrain } from '../../core/worm/terrain';
import type { Sim } from '../../core/worm/sim';

export interface ArenaView {
  root: THREE.Group;
  sun: THREE.DirectionalLight;
  water: THREE.Mesh;
  rebuildTerrain(terrain: Terrain): void;
  refreshLook(sim: Sim): void;
  applyQuality(): void;
  sync(sim: Sim, time: number, camX: number, camY: number): void;
  dispose(): void;
}

// ================================================================ 6 大地貌主题电影级调色板

interface BiomeLook {
  biomeIndex: number; // 0=meadow, 1=rust, 2=magma, 3=glacier, 4=desert, 5=sakura
  liquidMode: number; // 0=ocean/oasis, 1=magma lava, 2=polar ice sea
  auroraAmt: number;
  skyZenith: number;
  skyMid: number;
  skyHorizon: number;
  sunDisc: number;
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
  backwallCol: number;
  magmaVein?: number;
  // 液面调色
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
  // 3D 风吹地表植被簇双色（叶根 / 叶尖）
  tuftBot?: number;
  tuftTop?: number;
}

const BIOME_LOOKS: Record<BiomeId, BiomeLook> = {
  meadow: {
    biomeIndex: 0,
    liquidMode: 0,
    auroraAmt: 0,
    skyZenith: 0x509fff,
    skyMid: 0x70bcff,
    skyHorizon: 0xa6dfff,
    sunDisc: 0xfff8d8,
    fog: 0x9ccff5,
    fogDensity: 0.004,
    hemiSky: 0xc9e9ff,
    hemiGround: 0xedbe97,
    sunColor: 0xfff2df,
    sunIntensity: 2.38,
    fillColor: 0xa1dbff,
    rimColor: 0xb2e2ff,
    capTop: 0xb9e85c,
    capRim: 0x83ba3e,
    midBands: [0xffd4b1, 0xf5bd95, 0xfbc9a7],
    deepBands: [0xb58474, 0xa5786c],
    backwallCol: 0x6a4c46,
    waterShallow: 0x2edde0,
    waterDeep: 0x158fd1,
    waterCut: 0x22b9c4,
    waterSpec: 0xf4ffff,
    foam: 0xf7feff,
    farMount: 0x8ab8c9,
    farCap: 0x79cf83,
    midRock: 0x9a7558,
    midCap: 0x58bf4b,
    vistaAccent: 0xe64032,
    cloudTop: 0xffffff,
    cloudBot: 0xc6e4fa,
    tuftBot: 0x558a2c,
    tuftTop: 0xc9ee61,
  },
  rust: {
    biomeIndex: 1,
    liquidMode: 0,
    auroraAmt: 0,
    skyZenith: 0x1c4170,
    skyMid: 0x4b85b3,
    skyHorizon: 0xffb16e,
    sunDisc: 0xffe0a4,
    fog: 0x79acc9,
    fogDensity: 0.0014,
    hemiSky: 0xd0e8fa,
    hemiGround: 0x5c4033,
    sunColor: 0xffe6c4,
    sunIntensity: 2.45,
    fillColor: 0x74addc,
    rimColor: 0xffcc92,
    capTop: 0x5882a3,
    capRim: 0x3a5c78,
    midBands: [0xc4643a, 0xa64e29, 0x873b1d],
    pillarAccent: 0x435b70,
    deepBands: [0x303c4a, 0x212a36],
    backwallCol: 0x2b3645,
    waterShallow: 0x19a6b5,
    waterDeep: 0x0b4861,
    waterCut: 0x12788c,
    waterSpec: 0xffdca4,
    foam: 0xe8fafc,
    farMount: 0x52748f,
    farCap: 0x7d9eb5,
    midRock: 0x516475,
    midCap: 0x678da8,
    vistaAccent: 0xf09c24,
    cloudTop: 0xfff5e8,
    cloudBot: 0xb5cfe0,
  },
  magma: {
    biomeIndex: 2,
    liquidMode: 1,
    auroraAmt: 0,
    skyZenith: 0x1c0c2b,
    skyMid: 0x7d203a,
    skyHorizon: 0xff7028,
    sunDisc: 0xffc668,
    fog: 0x6b2836,
    fogDensity: 0.0015,
    hemiSky: 0xffc29a,
    hemiGround: 0x521d20,
    sunColor: 0xffd8a8,
    sunIntensity: 2.46,
    fillColor: 0xdc6248,
    rimColor: 0xffa25c,
    capTop: 0x483b61,
    capRim: 0x2f2542,
    midBands: [0x6e2e3b, 0x54202b, 0x3b151e],
    deepBands: [0x2b131b, 0x1e0c12],
    backwallCol: 0x26121a,
    magmaVein: 0xff621a,
    waterShallow: 0xff7820,
    waterDeep: 0x2a1014,
    waterCut: 0xd93c10,
    waterSpec: 0xffef88,
    foam: 0xffd648,
    farMount: 0x441c2c,
    farCap: 0x7a3040,
    midRock: 0x391926,
    midCap: 0x57283a,
    vistaAccent: 0xff6618,
    cloudTop: 0xffc6a8,
    cloudBot: 0x753244,
  },
  glacier: {
    biomeIndex: 3,
    liquidMode: 2,
    auroraAmt: 1.0,
    skyZenith: 0x0f2d5e,
    skyMid: 0x2c6eb5,
    skyHorizon: 0xd6f4ff,
    sunDisc: 0xf4fbff,
    fog: 0x8cc9e8,
    fogDensity: 0.0012,
    hemiSky: 0xd8f3ff,
    hemiGround: 0x5c84ad,
    sunColor: 0xf2f8ff,
    sunIntensity: 2.42,
    fillColor: 0x86d9ff,
    rimColor: 0x7df5ff,
    capTop: 0xf2f9ff,
    capRim: 0xcbe6f8,
    midBands: [0x6cc8ea, 0x4caad4, 0x348ab8],
    deepBands: [0x1f5682, 0x163d61],
    backwallCol: 0x1d4b73,
    waterShallow: 0x1889b8,
    waterDeep: 0x0a345c,
    waterCut: 0x126694,
    waterSpec: 0xe6fbff,
    foam: 0xf2fbff,
    farMount: 0x7cb0d4,
    farCap: 0xeaf7ff,
    midRock: 0x5e9ec7,
    midCap: 0xe6f6ff,
    vistaAccent: 0x52f2d8,
    cloudTop: 0xffffff,
    cloudBot: 0xbce0f7,
    tuftBot: 0x8ad8f5,
    tuftTop: 0xf2fbff,
  },
  desert: {
    biomeIndex: 4,
    liquidMode: 0,
    auroraAmt: 0,
    skyZenith: 0x1a68bd,
    skyMid: 0x5ba8e8,
    skyHorizon: 0xffe4b0,
    sunDisc: 0xfff5c4,
    fog: 0xe3c291,
    fogDensity: 0.0011,
    hemiSky: 0xffeacc,
    hemiGround: 0xb06c38,
    sunColor: 0xffebc2,
    sunIntensity: 2.52,
    fillColor: 0xffc685,
    rimColor: 0xffe09e,
    capTop: 0xf2cb77,
    capRim: 0xdca752,
    midBands: [0xd97d42, 0xbf6330, 0x9e4b22],
    deepBands: [0x6e3a24, 0x4f2819],
    backwallCol: 0x5e3422,
    waterShallow: 0x20bfa8,
    waterDeep: 0x0e6b6b,
    waterCut: 0x18968a,
    waterSpec: 0xfff3ba,
    foam: 0xfff6dc,
    farMount: 0xcf9b6c,
    farCap: 0xf0cc92,
    midRock: 0xb87648,
    midCap: 0xe6bc7a,
    vistaAccent: 0xf2ba2e,
    cloudTop: 0xfffaf0,
    cloudBot: 0xe8cfb0,
    tuftBot: 0x99792b,
    tuftTop: 0xebcb60,
  },
  sakura: {
    biomeIndex: 5,
    liquidMode: 0,
    auroraAmt: 0,
    skyZenith: 0x3b76cc,
    skyMid: 0x87bdf5,
    skyHorizon: 0xffdce8,
    sunDisc: 0xfff5eb,
    fog: 0xd9c2d8,
    fogDensity: 0.0011,
    hemiSky: 0xffe8f2,
    hemiGround: 0x7c6a7d,
    sunColor: 0xfff0e6,
    sunIntensity: 2.38,
    fillColor: 0xffb8d4,
    rimColor: 0xffcce2,
    capTop: 0x6bc758,
    capRim: 0x499c3e,
    midBands: [0x8b8e9e, 0x707485, 0x575b6b],
    deepBands: [0x3d4252, 0x2c303d],
    backwallCol: 0x3e3b4a,
    waterShallow: 0x32bfa8,
    waterDeep: 0x195e6e,
    waterCut: 0x25948a,
    waterSpec: 0xffeef6,
    foam: 0xfff5fa,
    farMount: 0x8c8fae,
    farCap: 0xffc7dc,
    midRock: 0x797b8f,
    midCap: 0xf7b2cc,
    vistaAccent: 0xe03d34,
    cloudTop: 0xfff8fc,
    cloudBot: 0xe3cde0,
    tuftBot: 0x4b9444,
    tuftTop: 0xffb8d4,
  },
};

const _hslCol = new THREE.Color();
const _hslTmp = { h: 0, s: 0, l: 0 };

function clearIslandSky(look: BiomeLook): boolean {
  return look.biomeIndex === 0 && RENDER_LOOK.id === 'toy';
}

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
    // 默认海岛采用与栈桥和沙盘一致的日光色，其他可选画风仍读取各自调色板。
    if (preset.id === 'toy') return base;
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

// ================================================================ 共享几何与材质工具库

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
let sharedSoftPropMat: THREE.Material | null = null;
let sharedGlowMat: THREE.Material | null = null;
let sharedCloudMat: THREE.MeshStandardMaterial | null = null;
let sharedGrassTuftGeo: THREE.BufferGeometry | null = null;
let sharedGrassTuftMat: THREE.MeshStandardMaterial | null = null;
const GRASS_UNIFORMS = {
  uTime: { value: 0 },
  uWind: { value: 0 },
  uBotCol: { value: new THREE.Color(0x357d26) },
  uTopCol: { value: new THREE.Color(0xa6ec52) },
};

function getSoftCloudMat(daylight: boolean): THREE.Material {
  if (!sharedCloudMat) {
    sharedCloudMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      emissive: 0x719bc9,
      emissiveIntensity: 0.38,
      roughness: 0.90,
      metalness: 0.0,
      envMapIntensity: 0.30,
    });
  }
  sharedCloudMat.emissive.setHex(daylight ? 0xc0deff : 0x719bc9);
  sharedCloudMat.emissiveIntensity = daylight ? 0.75 : 0.38;
  return sharedCloudMat;
}

function getSoftPropMat(): THREE.Material {
  if (!sharedSoftPropMat) {
    sharedSoftPropMat = getSharedPbrMat({
      smoothHero: true,
      envMapIntensity: 0.68,
      rimStrength: 0.14,
    });
  }
  return sharedSoftPropMat;
}

function getLowPolyMat(): THREE.Material {
  if (!sharedLowPolyMat) {
    sharedLowPolyMat = getSharedPbrMat({
      envMapIntensity: 0.68,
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

/** 单 Draw Call 3D 风吹嫩草/冰晶/金草/樱草簇几何体（顶点色存储垂直梯度 t 供 6 主题实时换色！） */
function getGrassTuftGeo(): THREE.BufferGeometry {
  if (sharedGrassTuftGeo) return sharedGrassTuftGeo;
  const blades: THREE.BufferGeometry[] = [];
  const specs: Array<[number, number, number, number, number, number]> = [
    [-0.10, 0.03, 0.30, 0.24, 0.125, 0.46],
    [0.10, -0.03, -0.28, -0.35, 0.125, 0.44],
    [0.0, 0.08, 0.06, 0.85, 0.135, 0.52],
    [-0.03, -0.09, -0.16, -1.15, 0.115, 0.40],
  ];
  for (const [ox, oz, rz, ry, r, h] of specs) {
    // 敞口三棱草叶（每簇仅 12 面，比原 80 面省 85% 面数，中远景同样丰茂！）
    const g = new THREE.ConeGeometry(r, h, 3, 1, true).toNonIndexed();
    g.translate(0, h * 0.46, 0);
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
      cols[i * 3] = t;
      cols[i * 3 + 1] = t;
      cols[i * 3 + 2] = t;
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

/** GPU 顶点风吹摆动 3D 植被簇材质（单 Draw Call，按主题动态换色：绿草/樱花草/金草/冰晶簇！） */
function getGrassTuftMat(): THREE.MeshStandardMaterial {
  if (sharedGrassTuftMat) return sharedGrassTuftMat;
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.70,
    metalness: 0.0,
    envMapIntensity: 0.42,
  });
  mat.onBeforeCompile = sh => {
    sh.uniforms.uTime = GRASS_UNIFORMS.uTime;
    sh.uniforms.uWind = GRASS_UNIFORMS.uWind;
    sh.uniforms.uBotCol = GRASS_UNIFORMS.uBotCol;
    sh.uniforms.uTopCol = GRASS_UNIFORMS.uTopCol;
    sh.vertexShader =
      'uniform float uTime;\nuniform float uWind;\nvarying float vTuftH;\n' +
      sh.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float gH = clamp(position.y / 0.44, 0.0, 1.0);
        vTuftH = gH;
        vec3 gOrigin = vec3(0.0);
        #ifdef USE_INSTANCING
          gOrigin = instanceMatrix[3].xyz;
        #endif
        float gSway = sin(uTime * 2.7 + gOrigin.x * 0.92 + gOrigin.z * 1.45) * 0.088
                    + sin(uTime * 5.1 + gOrigin.x * 2.25) * 0.028;
        transformed.x += (gSway + uWind * 0.14) * gH * gH;
        transformed.z += cos(uTime * 2.2 + gOrigin.x * 1.18) * 0.028 * gH * gH;`,
      );
    sh.fragmentShader =
      'uniform vec3 uBotCol;\nuniform vec3 uTopCol;\nvarying float vTuftH;\n' +
      sh.fragmentShader.replace(
        '#include <color_fragment>',
        `vec3 tuftGrad = mix(uBotCol, uTopCol, smoothstep(0.05, 0.95, vTuftH));
        #ifdef USE_INSTANCING_COLOR
          diffuseColor.rgb *= tuftGrad * vColor.rgb;
        #else
          diffuseColor.rgb *= tuftGrad;
        #endif`,
      );
  };
  mat.customProgramCacheKey = () => 'worm_grass_tuft_sway_v2';
  sharedGrassTuftMat = mat;
  return mat;
}

/** 压入平滑或折面几何到合批桶（smooth=true 保留平滑法线，彻底告别丑陋尖刺折面！） */
function pushPart(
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
    smooth?: boolean;
    shadeByNormal?: boolean;
    roughness?: number;
    metalness?: number;
  }
): void {
  const g = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
  const keepNrm = !!opts.smooth && !!g.attributes.normal;
  for (const k of Object.keys(g.attributes)) {
    if (k !== 'position' && !(keepNrm && k === 'normal')) g.deleteAttribute(k);
  }
  _tmpPos.set(opts.x ?? 0, opts.y ?? 0, opts.z ?? 0);
  _tmpEuler.set(opts.rx ?? 0, opts.ry ?? 0, opts.rz ?? 0);
  _tmpQuat.setFromEuler(_tmpEuler);
  _tmpScl.set(opts.sx ?? 1, opts.sy ?? 1, opts.sz ?? 1);
  _tmpMat4.compose(_tmpPos, _tmpQuat, _tmpScl);
  g.applyMatrix4(_tmpMat4);
  if (!keepNrm) g.computeVertexNormals();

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
    const [inferredR, inferredM] = inferPbrFromColor(opts.color);
    const pr = opts.roughness ?? inferredR;
    const pm = opts.metalness ?? inferredM;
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

function disposeInstanceBuffers(obj: THREE.Object3D): void {
  // InstancedMesh 独占矩阵和颜色缓冲，即使模型几何共享，也要单独释放。
  if (obj instanceof THREE.InstancedMesh) obj.dispose();
}

/** 清空地形、装饰或远景。保留跨场景共享的模型、草簇几何和材质。 */
function clearArenaGroup(group: THREE.Group): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  group.traverse(obj => {
    if (!(obj instanceof THREE.Mesh)) return;
    disposeInstanceBuffers(obj);
    if (!obj.userData.sharedGeo) geometries.add(obj.geometry);
    if (obj.userData.ownMat) {
      if (Array.isArray(obj.material)) {
        for (const mat of obj.material) materials.add(mat);
      } else {
        materials.add(obj.material);
      }
    }
  });
  group.clear();
  for (const geo of geometries) geo.dispose();
  for (const mat of materials) mat.dispose();
}

/** 实例化一组同款 Blender 5.2 软陶场景道具（单 InstancedMesh = 1 DC，可选附加发光层！） */
function addInstancedSoftProps(
  propId: string,
  transforms: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; ry: number }>,
  parent: THREE.Object3D,
  opts?: { castShadow?: boolean; receiveShadow?: boolean; glowCol?: number }
): void {
  if (transforms.length === 0) return;
  const parts = getDuckovModel(propId);
  if (!parts) return;
  const m4 = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const eul = new THREE.Euler();
  const scl = new THREE.Vector3();

  if (parts.solid) {
    const inst = new THREE.InstancedMesh(parts.solid.geo, getSoftPropMat(), transforms.length);
    inst.userData.sharedGeo = true;
    inst.castShadow = !!opts?.castShadow;
    inst.receiveShadow = opts?.receiveShadow !== false;
    for (let i = 0; i < transforms.length; i++) {
      const t = transforms[i];
      pos.set(t.x, t.y, t.z);
      eul.set(0, t.ry, 0);
      quat.setFromEuler(eul);
      scl.set(t.sx, t.sy, t.sz);
      m4.compose(pos, quat, scl);
      inst.setMatrixAt(i, m4);
    }
    inst.instanceMatrix.needsUpdate = true;
    parent.add(inst);
  }
  if (parts.glow) {
    const gMat = new THREE.MeshBasicMaterial({
      color: opts?.glowCol ?? 0xffffff,
      vertexColors: !opts?.glowCol,
      toneMapped: false,
    });
    const instG = new THREE.InstancedMesh(parts.glow.geo, gMat, transforms.length);
    instG.userData.sharedGeo = true;
    instG.userData.ownMat = true;
    for (let i = 0; i < transforms.length; i++) {
      const t = transforms[i];
      pos.set(t.x, t.y, t.z);
      eul.set(0, t.ry, 0);
      quat.setFromEuler(eul);
      scl.set(t.sx, t.sy, t.sz);
      m4.compose(pos, quat, scl);
      instG.setMatrixAt(i, m4);
    }
    instG.instanceMatrix.needsUpdate = true;
    parent.add(instG);
  }
}

/** 构造单个 Blender 5.2 软陶模型组（供动态飘浮热气球/起伏帆船使用） */
function makeSingleSoftPropGroup(propId: string, scale = 1): THREE.Group | null {
  const parts = getDuckovModel(propId);
  if (!parts) return null;
  const g = new THREE.Group();
  if (parts.solid) {
    const m = new THREE.Mesh(parts.solid.geo, getSoftPropMat());
    m.userData.sharedGeo = true;
    m.castShadow = false;
    m.receiveShadow = true;
    g.add(m);
  }
  if (parts.glow) {
    const gm = new THREE.Mesh(parts.glow.geo, getGlowBasicMat());
    gm.userData.sharedGeo = true;
    g.add(gm);
  }
  g.scale.setScalar(scale);
  return g;
}

// ================================================================ 玩法实体道具几何体（优先使用 Blender 5.2 软陶模型！）

function makeFallbackBarrelGeo(): THREE.BufferGeometry {
  const b: GeoBucket = { solid: [], glow: [] };
  pushPart(b, new THREE.CylinderGeometry(0.25, 0.25, 0.86, 12), { y: 0.45, color: 0xdc382c, smooth: true });
  pushPart(b, new THREE.CylinderGeometry(0.256, 0.256, 0.28, 12), { y: 0.45, color: 0xf5c62c, smooth: true });
  const merged = mergeGeometries(b.solid, false)!;
  for (const g of b.solid) g.dispose();
  return merged;
}

function makeFallbackMineGeo(): THREE.BufferGeometry {
  const b: GeoBucket = { solid: [], glow: [] };
  pushPart(b, new THREE.CylinderGeometry(0.18, 0.25, 0.14, 12), { y: 0.07, color: 0x3e5a38, smooth: true });
  const merged = mergeGeometries(b.solid, false)!;
  for (const g of b.solid) g.dispose();
  return merged;
}

function makeFallbackCrateGeo(kind: 'heal' | 'ammo'): THREE.BufferGeometry {
  const b: GeoBucket = { solid: [], glow: [] };
  pushPart(b, new THREE.BoxGeometry(0.56, 0.56, 0.52), { y: 0.3, color: kind === 'heal' ? 0xf4f7fb : 0x9e6a3a });
  const merged = mergeGeometries(b.solid, false)!;
  for (const g of b.solid) g.dispose();
  return merged;
}

function makeChuteGeo(kind: 'heal' | 'ammo'): THREE.BufferGeometry {
  const b: GeoBucket = { solid: [], glow: [] };
  const accent = kind === 'heal' ? 0xe84438 : 0xe88a28;
  const cream = 0xfaf6ec;
  const rope = 0x483c32;
  const segs = 8;
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const col = i % 2 === 0 ? cream : accent;
    const dome = new THREE.SphereGeometry(0.76, 4, 5, a0, (Math.PI * 2) / segs, 0, Math.PI * 0.48);
    pushPart(b, dome, { y: 1.02, color: col, smooth: true });
  }
  for (const [sx, sz] of [
    [-0.56, 0.22],
    [0.56, 0.22],
    [-0.56, -0.22],
    [0.56, -0.22],
  ]) {
    pushPart(b, new THREE.CylinderGeometry(0.014, 0.014, 0.78, 5), {
      x: sx * 0.72,
      y: 0.94,
      z: sz * 0.85,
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
  pushPart(b, new THREE.BoxGeometry(0.52, 0.1, 0.34), { y: 0.05, color: stoneDark });
  pushPart(b, new THREE.BoxGeometry(0.4, 0.08, 0.28), { y: 0.13, color: stone });
  if (graveId === 'salted_fish') {
    pushPart(b, new THREE.BoxGeometry(0.32, 0.28, 0.24), { y: 0.31, color: stone });
    pushPart(b, new THREE.BoxGeometry(0.18, 0.06, 0.16), { y: 0.48, color: goldMid });
    pushPart(b, new THREE.BoxGeometry(0.40, 0.20, 0.14), { x: -0.02, y: 0.64, color: goldHi });
    pushPart(b, new THREE.BoxGeometry(0.12, 0.24, 0.08), { x: -0.25, y: 0.64, color: goldMid });
    pushPart(b, new THREE.BoxGeometry(0.10, 0.11, 0.10), { x: 0.20, y: 0.64, color: 0xffd233 });
  } else if (graveId === 'gold_toilet') {
    pushPart(b, new THREE.BoxGeometry(0.30, 0.18, 0.28), { y: 0.26, z: 0.04, color: goldMid });
    pushPart(b, new THREE.BoxGeometry(0.36, 0.10, 0.32), { y: 0.38, z: 0.05, color: goldHi });
    pushPart(b, new THREE.BoxGeometry(0.24, 0.05, 0.20), { y: 0.45, z: 0.06, color: 0xd91e36 });
    pushPart(b, new THREE.BoxGeometry(0.32, 0.34, 0.12), { y: 0.59, z: -0.10, color: goldHi });
    pushPart(b, new THREE.BoxGeometry(0.36, 0.05, 0.15), { y: 0.77, z: -0.10, color: 0xfff07a });
  } else if (graveId === 'crown_duck') {
    pushPart(b, new THREE.BoxGeometry(0.34, 0.36, 0.20), { y: 0.35, color: 0x5272b8 });
    pushPart(b, new THREE.BoxGeometry(0.32, 0.12, 0.22), { y: 0.58, color: goldHi });
    pushPart(b, new THREE.BoxGeometry(0.08, 0.16, 0.14), { x: -0.12, y: 0.70, color: goldHi });
    pushPart(b, new THREE.BoxGeometry(0.09, 0.22, 0.14), { x: 0, y: 0.74, color: 0xfff06b });
    pushPart(b, new THREE.BoxGeometry(0.08, 0.16, 0.14), { x: 0.12, y: 0.70, color: goldHi });
    pushPart(b, new THREE.BoxGeometry(0.08, 0.08, 0.05), { y: 0.58, z: 0.12, color: 0x24f5ff });
  } else {
    pushPart(b, new THREE.BoxGeometry(0.32, 0.4, 0.18), { y: 0.36, color: stone });
    pushPart(b, new THREE.CylinderGeometry(0.16, 0.16, 0.18, 10).rotateX(Math.PI / 2), { y: 0.56, color: stoneLight, smooth: true });
    pushPart(b, new THREE.BoxGeometry(0.05, 0.22, 0.03), { y: 0.41, z: 0.1, color: stoneDark });
    pushPart(b, new THREE.BoxGeometry(0.15, 0.05, 0.03), { y: 0.45, z: 0.1, color: stoneDark });
    pushPart(b, new THREE.CylinderGeometry(0.17, 0.19, 0.04, 12), { x: 0.04, y: 0.69, rz: -0.18, color: helmRim, smooth: true });
    pushPart(b, new THREE.SphereGeometry(0.145, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), {
      x: 0.04,
      y: 0.69,
      rz: -0.18,
      color: helm,
      smooth: true,
    });
  }
  const merged = mergeGeometries(b.solid, false)!;
  for (const g of b.solid) g.dispose();
  merged.computeBoundingSphere();
  return merged;
}

// ================================================================ 1. 大气渐变天穹 + 太阳日冕 + 动态极光帷幕着色器

function buildSkyBackdrop(look: BiomeLook): {
  mesh: THREE.Mesh;
  uniforms: {
    uZenith: { value: THREE.Color };
    uMid: { value: THREE.Color };
    uHorizon: { value: THREE.Color };
    uSunCol: { value: THREE.Color };
    uSunPos: { value: THREE.Vector2 };
    uAurora: { value: number };
    uTime: { value: number };
  };
  setLook(l: BiomeLook): void;
} {
  const uniforms = {
    uZenith: { value: new THREE.Color(look.skyZenith) },
    uMid: { value: new THREE.Color(look.skyMid) },
    uHorizon: { value: new THREE.Color(look.skyHorizon) },
    uSunCol: { value: new THREE.Color(look.sunDisc) },
    uSunPos: { value: GRADE.godRayUv },
    uDaylight: { value: clearIslandSky(look) ? 1 : 0 },
    uAurora: { value: look.auroraAmt },
    uTime: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    depthWrite: false,
    depthTest: true,
    fog: false,
    vertexShader: `
      varying vec3 vClip;
      varying float vAspect;
      void main() {
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        vClip = gl_Position.xyw;
        vAspect = projectionMatrix[1][1] / projectionMatrix[0][0];
      }
    `,
    fragmentShader: `
      precision highp float;
      uniform vec3 uZenith, uMid, uHorizon, uSunCol;
      uniform vec2 uSunPos;
      uniform float uAurora, uTime, uDaylight;
      varying vec3 vClip;
      varying float vAspect;
      void main() {
        // 日轮、光束共用屏幕坐标，变焦时保持圆形。只有天穹使用地平线散射。
        vec2 vUv = vClip.xy / vClip.z * 0.5 + 0.5;
        float h = smoothstep(0.30, 1.10, vUv.y);
        vec3 sky = mix(uHorizon, uMid, smoothstep(0.0, 0.42, h));
        sky = mix(sky, uZenith, smoothstep(0.32, 1.0, h));
        float d = length((vUv - uSunPos) * vec2(vAspect, 1.0));
        float core = 1.0 - smoothstep(0.042, 0.046, d);
        float halo = 0.46 * exp(-d * 12.0) + 0.26 * exp(-d * 4.6);
        // 海岛保留蓝色散射亮度，让准星和血条附近没有第二个高亮圆形。
        sky *= mix(vec3(1.0), vec3(1.28, 1.32, 1.67), uDaylight);
        sky += uSunCol * (core * 1.4 + halo) * (1.0 - uAurora * 0.6) * (1.0 - uDaylight);

        // 极光冰峡专属：天穹可见视口区（vUv.y 0.48..0.64）翠青/紫罗兰动态极光帷幕！
        if (uAurora > 0.05) {
          float w1 = sin(vUv.x * 13.0 + uTime * 0.28 + sin(vUv.x * 5.2 - uTime * 0.16) * 1.5);
          float bandY1 = 0.70 + 0.077 * w1;
          float d1 = vUv.y - bandY1;
          float curt1 = (d1 >= 0.0 ? exp(-d1 * 26.0) : exp(d1 * 72.0)) * (0.58 + 0.42 * sin(vUv.x * 34.0 + uTime * 0.65));
          float bandY2 = 0.78 + 0.075 * cos(vUv.x * 9.5 - uTime * 0.22);
          float d2 = vUv.y - bandY2;
          float curt2 = (d2 >= 0.0 ? exp(-d2 * 22.0) : exp(d2 * 65.0)) * (0.52 + 0.48 * cos(vUv.x * 27.0 - uTime * 0.48));
          float skyMask = smoothstep(0.47, 0.62, vUv.y) * (1.0 - smoothstep(0.86, 1.0, vUv.y));
          vec3 aurCol = vec3(0.18, 0.96, 0.72) * curt1 * 0.52 + vec3(0.48, 0.54, 1.0) * curt2 * 0.40;
          sky += aurCol * skyMask * uAurora;
        }

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(460, 210), mat);
  mesh.position.set(0, 18, -96);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return {
    mesh,
    uniforms,
    setLook(l: BiomeLook) {
      uniforms.uZenith.value.setHex(l.skyZenith);
      uniforms.uMid.value.setHex(l.skyMid);
      uniforms.uHorizon.value.setHex(l.skyHorizon);
      uniforms.uSunCol.value.setHex(l.sunDisc);
      uniforms.uDaylight.value = clearIslandSky(l) ? 1 : 0;
      uniforms.uAurora.value = l.auroraAmt;
    },
  };
}

// ================================================================ 2. 多层软陶微缩远景世界（0 尖刺三角锥！全 6 主题精雕地标 + 热气球/风车/帆船/海鸥）

type VistaHillStyle = 'ridge' | 'alpine' | 'dune' | 'mesa' | 'volcano';

/** 哑光手绘级远景山脊/雪峰/沙丘/台地（彻底杜绝塑料球反光，按地貌定制自然轮廓！） */
function addSculptedVistaHill(
  b: GeoBucket,
  cx: number,
  baseY: number,
  cz: number,
  rx: number,
  h: number,
  rz: number,
  botCol: number,
  topCol: number,
  style: VistaHillStyle,
  phase = 0
): void {
  const segW = style === 'alpine' ? 10 : (PERF.tier === 'ultra' ? 18 : 11);
  const segH = style === 'alpine' ? 6 : (PERF.tier === 'ultra' ? 10 : 6);
  const geo = new THREE.SphereGeometry(1, segW, segH, 0, Math.PI * 2, 0, Math.PI * 0.54);
  const pa = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pa.count; i++) {
    const px = pa.getX(i);
    const py = Math.max(0, pa.getY(i));
    const pz = pa.getZ(i);
    const ang = Math.atan2(pz, px);
    let sx = px;
    let sy = py;
    let sz = pz;

    if (style === 'alpine') {
      // 阿尔卑斯折脊雪峰：宽展凹坡山脚 + 不对称刀锋山脊，零圆球感！
      const ridge = 1.0 + 0.16 * Math.cos(ang * 3 + phase);
      const slope = 1.0 + Math.pow(1.0 - py, 1.55) * 0.68;
      sx = (px * ridge + py * 0.18 * Math.sin(phase)) * rx * slope;
      sy = Math.pow(py, 0.86) * h * (0.94 + 0.12 * Math.sin(px * 2.2 + phase));
      sz = pz * rz * slope;
    } else if (style === 'dune') {
      // 风蚀弯月大沙丘：一面缓坡迎风、一面陡坡背光，呈波浪沙脊！
      const skew = py * 0.38 * (phase > 0 ? 1 : -1);
      const wave = 1.0 + 0.14 * Math.sin(px * 2.8 + phase);
      sx = (px * 1.18 + skew) * rx * (1.0 + (1.0 - py) * 0.35);
      sy = Math.pow(py, 0.92) * h * wave;
      sz = pz * rz * (1.0 + (1.0 - py) * 0.25);
    } else if (style === 'mesa') {
      // 工业港湾平顶海岸台地：顶部平整收肩，绝不圆滚滚！
      const plateau = py > 0.68 ? 0.68 + (py - 0.68) * 0.22 : py;
      const shoulder = 1.0 + Math.pow(1.0 - py, 1.3) * 0.35;
      sx = px * rx * shoulder;
      sy = plateau * h * 1.15;
      sz = pz * rz * shoulder;
    } else if (style === 'volcano') {
      // 火山凹坡远峰：优雅的火山锥曲面
      const flank = 1.0 + Math.pow(1.0 - py, 1.75) * 0.72;
      sx = px * rx * flank;
      sy = Math.min(0.88, py) * h * 1.08;
      sz = pz * rz * flank;
    } else {
      // 柔美双肩层叠春山（宽平缓坡 + 轻微不对称双峰起伏）
      const doubleHump = 0.88 + 0.16 * Math.cos(px * 2.4 + phase);
      const wideBase = 1.0 + Math.pow(1.0 - py, 1.35) * 0.45;
      sx = px * rx * wideBase;
      sy = Math.pow(py, 0.88) * h * doubleHump;
      sz = pz * rz * wideBase;
    }
    pa.setXYZ(i, sx, sy, sz);
  }
  geo.computeVertexNormals();
  pushPart(b, geo, {
    x: cx,
    y: baseY - 0.6,
    z: cz,
    color: botCol,
    topColor: topCol,
    smooth: style !== 'alpine',
    roughness: 0.95,
    metalness: 0.0,
  });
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
    const src = new THREE.SphereGeometry(1, 12, 8);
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
      const t = Math.max(0, Math.min(1, ny * 0.42 + 0.65));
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
  cloudWrapW: number;
  rotors: Array<{ obj: THREE.Object3D; axis: 'z' | 'y'; baseSpd: number; windDriven?: boolean }>;
  boats: Array<{ obj: THREE.Object3D; baseX: number; baseZ: number; amp: number; ph: number }>;
  birds: Array<{ grp: THREE.Group; wingL: THREE.Mesh; wingR: THREE.Mesh; cx: number; cy: number; cz: number; r: number; spd: number; ph: number }>;
  floaters: Array<{ obj: THREE.Object3D; baseX: number; baseY: number; ampX: number; ampY: number; ph: number; spinY?: number }>;
  dispose(): void;
}

function buildRichVista(terrain: Terrain, waterY: number): VistaRig {
  const biome = terrain.biome;
  const look = resolveBiomeLook(biome);
  const group = new THREE.Group();
  group.name = 'rich_vista';

  const staticBucket: GeoBucket = { solid: [], glow: [] };
  const rotors: VistaRig['rotors'] = [];
  const boats: VistaRig['boats'] = [];
  const birds: VistaRig['birds'] = [];
  const floaters: VistaRig['floaters'] = [];

  // 随地图尺寸自适应放大远景视野跨度（宽幅 73m 巨图边缘绝不露白空！）
  const spanScale = Math.max(1.0, terrain.halfW / 28);
  const skyLift = Math.max(0, terrain.worldH - 28) * 0.55;

  let s = (terrain.seed ^ 0x6d2b79f5) >>> 0;
  const rnd = () => {
    s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x165667b1) >>> 0;
    return (s >>> 0) / 4294967296;
  };

  /** 按相同的海岸线轮廓放样浅滩、崖肩和植被层，地标脚下保留平顶。 */
  const addSoftIslet = (cx: number, cz: number, topR: number, h: number, rockCol: number, capCol: number, sandCol?: number) => {
    const top = h - 1.28;
    const phase = cx * 0.53 + cz * 0.16;
    const layer = (profile: number[][], color: number, shade: number) => {
      const geo = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r * topR, y)), 24);
      const pos = geo.getAttribute('position');
      for (let i = 0; i < pos.count; ++i) {
        const a = Math.atan2(pos.getX(i), pos.getZ(i));
        const radius = 1.0 + 0.10 * Math.cos(3 * a + phase) + 0.065 * Math.sin(5 * a - phase);
        pos.setXYZ(i, pos.getX(i) * radius, pos.getY(i), pos.getZ(i) * radius);
      }
      geo.computeVertexNormals();
      const tint = new THREE.Color(color).lerp(new THREE.Color(look.fog), Math.max(0, (-cz - 24) * 0.004));
      const topColor = tint.getHex();
      pushPart(staticBucket, geo, {
        x: cx, y: waterY, z: cz, sz: 0.68, color: tint.multiplyScalar(shade).getHex(),
        topColor, smooth: true, roughness: 0.96, metalness: 0,
      });
    };
    if (sandCol !== undefined) layer([[1.44, -0.42], [1.36, 0.21], [1.18, 0.57], [0.8, 0.62]], sandCol, 0.63);
    layer([[1.20, -0.4], [1.13, 0.57], [1.00, top * 0.54], [0.96, top - 0.62], [0.87, top - 0.24]], rockCol, 0.54);
    layer([[0.83, top - 0.78], [1.00, top - 0.60], [1.01, top - 0.44], [0.92, top - 0.16], [0.64, top], [0, top]], capCol, 0.42);
    return waterY + top;
  };

  /** 远景软陶热气球添加助手（全清朗主题共享的童话感活体点睛！） */
  const addBalloons = (specs: Array<[number, number, number, number]>) => {
    for (let i = 0; i < specs.length; i++) {
      const [bx, by, bz, sc] = specs[i];
      const bal = makeSingleSoftPropGroup('prop:scene_balloon', sc);
      if (bal) {
        bal.position.set(bx * spanScale, by + skyLift, bz);
        group.add(bal);
        floaters.push({ obj: bal, baseX: bx * spanScale, baseY: by + skyLift, ampX: 2.2, ampY: 0.85, ph: i * 2.1 + 0.6, spinY: 0.18 });
      }
    }
  };

  // ---------------- 1) 远景平滑山脉 / 群岛天际线（0 尖刺三角锥！）
  if (biome === 'meadow') {
    const atollXs = [-80, -50, -18, 18, 52, 82];
    for (let i = 0; i < atollXs.length; i++) {
      const px = atollXs[i] * spanScale + (rnd() - 0.5) * 5;
      const pz = -58 - (i % 2) * 7;
      const r = 8.5 + rnd() * 4.2;
      const h = 4.2 + rnd() * 3.0;
      const shelf = addSoftIslet(px, pz, r, h, 0xb69b83, 0x60ad78, 0xffdfaa);
      // 远岸成组的林冠打破平台轮廓，复用同一合批。
      for (let j = 0; j < 4; j++) {
        const size = r * (0.16 + 0.06 * Math.cos(i + j * 1.7));
        pushPart(staticBucket, new THREE.SphereGeometry(size, 10, 6), {
          x: px + r * (j - 1.5) * 0.29, y: shelf, z: pz + Math.sin(i + j),
          sy: 1.05 + Math.cos(i + j) * 0.40, color: 0x448e80, topColor: 0x8ad58e, smooth: true,
        });
      }
      if (i % 2 === 0) {
        addSculptedVistaHill(staticBucket, px - 1.2, waterY + h - 1.4, pz - 1.2, r * 0.72, 3.6 + rnd() * 2.4, r * 0.45, 0x6ebc74, 0x8edb8a, 'ridge', i * 1.3);
      }
    }

    // 双桥远处的矮草岛和灯塔避开两端的出生平台，白天关闭扫光。
    const lhX = -31 * spanScale;
    const lhZ = -44;
    const topL = addSoftIslet(lhX, lhZ, 6.4, 4.2, 0xbd9b8c, 0x91cd73, 0xffdfb8);
    addInstancedSoftProps('prop:plaza_lighthouse', [{ x: lhX - 0.3, y: topL - 0.12, z: lhZ, sx: 2.15, sy: 2.15, sz: 2.15, ry: 0.28 }], group);
    addInstancedSoftProps('prop:plaza_palm', [
      { x: lhX + 2.0, y: topL - 0.1, z: lhZ - 0.3, sx: 1.45, sy: 1.45, sz: 1.45, ry: 0.9 },
      { x: -16 * spanScale, y: waterY + 3.4, z: -56, sx: 1.5, sy: 1.5, sz: 1.5, ry: 2.1 },
    ], group);

    // 右远景 Blender 软陶风车磨坊 + 小屋岛 + 随风速旋转风车翼
    const wmX = 40 * spanScale;
    const wmZ = -44;
    const topR = addSoftIslet(wmX, wmZ, 4.4, 4.8, 0x998874, 0x74cb7c, 0xe8deb8);
    addInstancedSoftProps('prop:scene_windmill', [{ x: wmX - 0.6, y: topR - 0.1, z: wmZ, sx: 2.15, sy: 2.15, sz: 2.15, ry: -0.22 }], group);
    addInstancedSoftProps('prop:scene_cottage', [{ x: wmX + 2.3, y: topR - 0.1, z: wmZ - 0.5, sx: 1.65, sy: 1.65, sz: 1.65, ry: -0.45 }], group);

    const hub = new THREE.Group();
    hub.position.set(wmX - 0.85, topR + 3.10, wmZ + 1.12);
    hub.rotation.y = -0.22;
    const bladeBucket: GeoBucket = { solid: [], glow: [] };
    pushPart(bladeBucket, new THREE.CylinderGeometry(0.18, 0.18, 0.28, 10).rotateX(Math.PI / 2), { color: 0x5c3a20, smooth: true });
    for (let k = 0; k < 4; k++) {
      const ang = (k * Math.PI) / 2;
      const dx = Math.cos(ang), dy = Math.sin(ang);
      pushPart(bladeBucket, new THREE.BoxGeometry(0.11, 2.05, 0.08), { x: dx * 1.0, y: dy * 1.0, rz: ang - Math.PI / 2, color: 0x6e4425 });
      pushPart(bladeBucket, new THREE.BoxGeometry(0.42, 1.52, 0.04), { x: dx * 1.18 - dy * 0.16, y: dy * 1.18 + dx * 0.16, z: 0.03, rz: ang - Math.PI / 2, color: 0xfbf4e4 });
    }
    finalizeBucket(bladeBucket, hub);
    group.add(hub);
    rotors.push({ obj: hub, axis: 'z', baseSpd: -0.95, windDriven: true });

    // 远景 Blender 软陶帆船 ×2（替换旧版粗糙折面船！）
    for (const [bx, bz, sc, ph] of [[-15 * spanScale, -16.5, 2.4, 0.4], [17 * spanScale, -24.0, 2.1, 2.3]]) {
      const boat = makeSingleSoftPropGroup('prop:plaza_boat', sc);
      if (boat) {
        boat.position.set(bx, waterY, bz);
        group.add(boat);
        boats.push({ obj: boat, baseX: bx, baseZ: bz, amp: 1.8, ph });
      }
    }

    // 在地平线上方留出完整的天空，只留两只小海鸥。
    const wingLGeo = (() => {
      const bb: GeoBucket = { solid: [], glow: [] };
      pushPart(bb, new THREE.ConeGeometry(0.07, 0.34, 6).rotateX(Math.PI / 2), { x: -0.02, color: 0xfafcff, smooth: true });
      const wg = new THREE.BoxGeometry(0.44, 0.04, 0.16);
      wg.translate(0.22, 0, 0);
      pushPart(bb, wg, { color: 0xf8fcff });
      const m = mergeGeometries(bb.solid, false)!;
      for (const x of bb.solid) x.dispose();
      return m;
    })();
    const wingRGeo = (() => {
      const bb: GeoBucket = { solid: [], glow: [] };
      const wg = new THREE.BoxGeometry(0.44, 0.04, 0.16);
      wg.translate(-0.22, 0, 0);
      pushPart(bb, wg, { color: 0xf8fcff });
      const m = mergeGeometries(bb.solid, false)!;
      for (const x of bb.solid) x.dispose();
      return m;
    })();
    const wingMat = getLowPolyMat();
    for (let i = 0; i < 2; i++) {
      const g = new THREE.Group();
      const wL = new THREE.Mesh(wingLGeo, wingMat);
      const wR = new THREE.Mesh(wingRGeo, wingMat);
      g.add(wL, wR);
      group.add(g);
      birds.push({
        grp: g, wingL: wL, wingR: wR,
        cx: (-10 + i * 10) * spanScale, cy: 20.5 + skyLift + (i % 2) * 2.2, cz: -19 - i * 3.5,
        r: 6.5 + i * 1.6, spd: 0.44 + (i % 2) * 0.1, ph: i * 2.1,
      });
    }
  } else if (biome === 'rust') {
    // 远景哑光海岸台地群丘（告别塑料圆球！）
    for (let i = 0; i < 7; i++) {
      const px = (-82 + i * 27) * spanScale + (rnd() - 0.5) * 6;
      const pz = -58 - (i % 3) * 6;
      addSculptedVistaHill(staticBucket, px, waterY - 0.5, pz, 13 + rnd() * 5, 7.5 + rnd() * 4.8, 8, look.farMount, look.farCap, 'mesa', i * 1.1);
    }

    // 左右双座 Blender 5.2 精雕软陶港湾龙门吊（z = -24，彻底告别火柴棍 Box！）
    const topL = addSoftIslet(-30 * spanScale, -24, 5.2, 5.2, look.midRock, look.midCap);
    const topR = addSoftIslet(30 * spanScale, -24, 5.2, 5.2, look.midRock, look.midCap);
    addInstancedSoftProps('prop:scene_crane', [
      { x: -30 * spanScale, y: topL - 0.1, z: -24, sx: 3.1, sy: 3.1, sz: 3.1, ry: 0.12 },
      { x: 30 * spanScale, y: topR - 0.1, z: -24, sx: 3.1, sy: 3.1, sz: 3.1, ry: Math.PI - 0.12 },
    ], group);

    // 中远景 Blender 软陶储油罐双烟囱群 + 软陶集装箱码头（z = -34，不干扰前景洞口！）
    const dockY = addSoftIslet(0, -34, 8.2, 5.6, look.midRock, look.midCap);
    addInstancedSoftProps('prop:scene_industrial_silo', [
      { x: -2.2, y: dockY - 0.1, z: -34.2, sx: 3.2, sy: 3.2, sz: 3.2, ry: 0.15 },
      { x: 3.8, y: dockY - 0.1, z: -35.0, sx: 2.5, sy: 2.5, sz: 2.5, ry: -0.35 },
    ], group);
    addInstancedSoftProps('prop:scene_container', [
      { x: -32 * spanScale, y: topL - 0.1, z: -22.2, sx: 1.5, sy: 1.5, sz: 1.5, ry: 0.2 },
      { x: 32 * spanScale, y: topR - 0.1, z: -22.2, sx: 1.5, sy: 1.5, sz: 1.5, ry: -0.25 },
      { x: 0.8, y: dockY - 0.1, z: -31.8, sx: 1.9, sy: 1.9, sz: 1.9, ry: 0.08 },
    ], group);

    // 旋转工业巨扇涡轮
    const fan = new THREE.Group();
    fan.position.set(2.4, dockY + 4.4, -31.6);
    const fb: GeoBucket = { solid: [], glow: [] };
    pushPart(fb, new THREE.CylinderGeometry(0.32, 0.32, 0.3, 10).rotateX(Math.PI / 2), { color: 0xdba638, smooth: true });
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3;
      pushPart(fb, new THREE.BoxGeometry(0.28, 1.45, 0.08), { x: Math.cos(a) * 0.75, y: Math.sin(a) * 0.75, rz: a - Math.PI / 2, color: 0x92a4b5 });
    }
    finalizeBucket(fb, fan);
    group.add(fan);
    rotors.push({ obj: fan, axis: 'z', baseSpd: -1.6, windDriven: true });

    // 海面蒸汽拖船 ×2（圆润船身）
    for (const [bx, bz, sc, ph] of [[-14 * spanScale, -16.5, 1.05, 0.8], [15 * spanScale, -22.5, 0.92, 2.7]]) {
      const tug = new THREE.Group();
      const tb: GeoBucket = { solid: [], glow: [] };
      pushPart(tb, new THREE.CylinderGeometry(1.5 * sc, 1.05 * sc, 0.85 * sc, 12), { y: 0.32 * sc, sx: 1.75, sz: 0.65, color: 0x9e3428, smooth: true });
      pushPart(tb, new THREE.BoxGeometry(1.35 * sc, 0.95 * sc, 0.95 * sc), { x: -0.35 * sc, y: 1.15 * sc, color: 0xe8eef2 });
      pushPart(tb, new THREE.CylinderGeometry(0.22 * sc, 0.26 * sc, 1.2 * sc, 10), { x: -1.1 * sc, y: 1.35 * sc, color: 0x2c333c, smooth: true });
      pushPart(tb, new THREE.BoxGeometry(1.15 * sc, 0.72 * sc, 0.82 * sc), { x: 1.05 * sc, y: 1.0 * sc, color: 0xd98c2b });
      finalizeBucket(tb, tug);
      tug.position.set(bx, waterY, bz);
      group.add(tug);
      boats.push({ obj: tug, baseX: bx, baseZ: bz, amp: 1.2, ph });
    }
  } else if (biome === 'glacier') {
    // 远景哑光阿尔卑斯折脊雪峰群山（多棱雪脊，彻底告别反光白球！）
    for (let i = 0; i < 8; i++) {
      const px = (-84 + i * 24) * spanScale + (rnd() - 0.5) * 5;
      const pz = -56 - (i % 3) * 6;
      addSculptedVistaHill(staticBucket, px, waterY - 0.6, pz, 11 + rnd() * 4.5, 11.5 + rnd() * 8.5, 8.5, look.farMount, look.farCap, 'alpine', i * 1.7 + 0.5);
    }

    // 左右中远景极地冰川岛：Blender 软陶暖光雪屋 + 覆雪冷杉 + 巨型透亮冰川水晶！
    const topL = addSoftIslet(-32 * spanScale, -30, 5.2, 4.8, look.midRock, look.midCap);
    const topR = addSoftIslet(32 * spanScale, -30, 5.4, 5.0, look.midRock, look.midCap);
    addInstancedSoftProps('prop:scene_igloo', [
      { x: -31.5 * spanScale, y: topL - 0.1, z: -29.2, sx: 2.35, sy: 2.35, sz: 2.35, ry: 0.42 },
      { x: 31.5 * spanScale, y: topR - 0.1, z: -29.2, sx: 2.25, sy: 2.25, sz: 2.25, ry: -0.38 },
    ], group);
    addInstancedSoftProps('prop:scene_snow_pine', [
      { x: -34.2 * spanScale, y: topL - 0.1, z: -30.5, sx: 2.1, sy: 2.1, sz: 2.1, ry: 0.4 },
      { x: -29.0 * spanScale, y: topL - 0.1, z: -31.2, sx: 1.75, sy: 1.75, sz: 1.75, ry: 1.6 },
      { x: 34.4 * spanScale, y: topR - 0.1, z: -30.6, sx: 2.2, sy: 2.2, sz: 2.2, ry: 2.2 },
    ], group);
    addInstancedSoftProps('prop:scene_ice_crystal', [
      { x: -16 * spanScale, y: waterY + 2.2, z: -42, sx: 3.6, sy: 4.2, sz: 3.6, ry: 0.5 },
      { x: 16 * spanScale, y: waterY + 2.4, z: -44, sx: 3.9, sy: 4.4, sz: 3.9, ry: -0.6 },
    ], group);

    // 海面缓慢飘荡的柔和冰排浮块 ×3
    for (const [fx, fz, sc, ph] of [[-14 * spanScale, -16, 2.2, 0.3], [3, -24, 2.6, 1.9], [18 * spanScale, -18, 2.0, 3.8]]) {
      const floe = new THREE.Group();
      const fb: GeoBucket = { solid: [], glow: [] };
      pushPart(fb, new THREE.CylinderGeometry(1.15 * sc, 1.32 * sc, 0.48, 12), { y: 0.08, sz: 0.72, color: 0x86d6f5, topColor: 0xf4fbff, smooth: true });
      finalizeBucket(fb, floe);
      floe.position.set(fx, waterY, fz);
      group.add(floe);
      boats.push({ obj: floe, baseX: fx, baseZ: fz, amp: 1.4, ph });
    }
    addBalloons([[0, 23.5, -36, 1.75]]);
  } else if (biome === 'desert') {
    // 远景哑光绵延风蚀弯月大沙丘 + 雄伟古埃及金字塔剪影
    for (let i = 0; i < 8; i++) {
      const px = (-86 + i * 24.5) * spanScale + (rnd() - 0.5) * 5;
      const pz = -58 - (i % 2) * 8;
      addSculptedVistaHill(staticBucket, px, waterY - 0.8, pz, 16 + rnd() * 6, 6.2 + rnd() * 4.2, 10, look.farMount, look.farCap, 'dune', (i % 2 === 0 ? 1 : -1) * (1.2 + i * 0.4));
    }
    // 远景双座巍峨大金字塔地标（哑光砂岩四棱锥）
    pushPart(staticBucket, new THREE.ConeGeometry(13.5, 16.5, 4), {
      x: -24 * spanScale, y: waterY + 7.2, z: -64, ry: Math.PI / 4 + 0.14, color: 0xc28a52, topColor: 0xf2c985, roughness: 0.94, metalness: 0.0,
    });
    pushPart(staticBucket, new THREE.ConeGeometry(9.8, 12.2, 4), {
      x: 26 * spanScale, y: waterY + 5.2, z: -60, ry: Math.PI / 4 - 0.18, color: 0xb87e48, topColor: 0xeac07a, roughness: 0.94, metalness: 0.0,
    });

    // 左右中远景绿洲沙岛：Blender 软陶金顶方尖碑 + 绿洲椰树 + 商队条纹帐篷！
    const topL = addSoftIslet(-32 * spanScale, -32, 5.2, 4.4, look.midRock, look.midCap, 0xf0d090);
    const topR = addSoftIslet(32 * spanScale, -32, 5.2, 4.4, look.midRock, look.midCap, 0xf0d090);
    addInstancedSoftProps('prop:scene_obelisk', [
      { x: -33.2 * spanScale, y: topL - 0.1, z: -32.2, sx: 2.5, sy: 2.5, sz: 2.5, ry: 0.25 },
      { x: 33.2 * spanScale, y: topR - 0.1, z: -32.2, sx: 2.5, sy: 2.5, sz: 2.5, ry: -0.25 },
    ], group);
    addInstancedSoftProps('prop:plaza_palm', [
      { x: -30.2 * spanScale, y: topL - 0.1, z: -31.5, sx: 1.85, sy: 1.85, sz: 1.85, ry: 0.7 },
      { x: 30.2 * spanScale, y: topR - 0.1, z: -31.5, sx: 1.85, sy: 1.85, sz: 1.85, ry: 2.3 },
    ], group);
    addInstancedSoftProps('prop:plaza_tent', [
      { x: -31.4 * spanScale, y: topL - 0.1, z: -30.6, sx: 1.8, sy: 1.8, sz: 1.8, ry: 0.32 },
    ], group);
    addBalloons([[-18, 22.0, -34, 1.75], [20, 23.8, -42, 1.55]]);
  } else if (biome === 'sakura') {
    // 远景哑光柔美层叠春山（宽平缓坡，彻底告别高光粉球！）
    for (let i = 0; i < 7; i++) {
      const px = (-84 + i * 28) * spanScale + (rnd() - 0.5) * 5;
      const pz = -60 - (i % 2) * 7;
      addSculptedVistaHill(staticBucket, px, waterY - 0.6, pz, 17 + rnd() * 5, 7.5 + rnd() * 4.5, 9, look.farMount, look.farCap, 'ridge', i * 1.4);
    }

    // 远景宫崎骏风浮空樱岛 ×2（多块错落悬崖岩簇 + 迷你飞瀑 + 软陶樱树与朱红鸟居！）
    const floatSpecs: Array<[number, number, number, number]> = [
      [-31 * spanScale, 12.5 + skyLift * 0.5, -34, 4.6],
      [31 * spanScale, 14.0 + skyLift * 0.5, -36, 4.8],
    ];
    const sakTreePts: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; ry: number }> = [];
    const toriiPts: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; ry: number }> = [];
    for (let i = 0; i < floatSpecs.length; i++) {
      const [fx, fy, fz, rad] = floatSpecs[i];
      // 中央主岩柱 + 四周错落副岩块，雕出立体浮空岛底（不再是单调尖锥！）
      pushPart(staticBucket, new THREE.CylinderGeometry(rad * 0.88, rad * 0.24, rad * 0.92, 9), {
        x: fx, y: fy - rad * 0.48, z: fz, sz: 0.72, color: 0x6c6f82, topColor: 0x8b8ea3, roughness: 0.92, metalness: 0.0,
      });
      pushPart(staticBucket, new THREE.CylinderGeometry(rad * 0.52, rad * 0.14, rad * 0.78, 7), {
        x: fx - rad * 0.44, y: fy - rad * 0.36, z: fz + 0.35, rz: -0.14, sz: 0.75, color: 0x5d6073, topColor: 0x7d8094, roughness: 0.92, metalness: 0.0,
      });
      pushPart(staticBucket, new THREE.CylinderGeometry(rad * 0.48, rad * 0.12, rad * 0.84, 7), {
        x: fx + rad * 0.42, y: fy - rad * 0.40, z: fz - 0.25, rz: 0.12, sz: 0.75, color: 0x626578, topColor: 0x84879c, roughness: 0.92, metalness: 0.0,
      });
      pushPart(staticBucket, new THREE.DodecahedronGeometry(rad * 0.34, 0), {
        x: fx + (i === 0 ? 0.35 : -0.35), y: fy - rad * 0.92, z: fz + 0.1, sy: 1.35, color: 0x55586b, roughness: 0.92, metalness: 0.0,
      });
      // 柔和圆顶草坪帽
      pushPart(staticBucket, new THREE.SphereGeometry(rad * 1.05, 14, 7, 0, Math.PI * 2, 0, Math.PI * 0.45), {
        x: fx, y: fy - 0.15, z: fz, sy: 0.28, sz: 0.74, color: 0x73c965, topColor: 0x9ce386, smooth: true, roughness: 0.88, metalness: 0.0,
      });
      // 浮岛细长灵泉飞瀑垂帘
      const fallH = fy - waterY - 0.2;
      if (fallH > 2.5) {
        pushPart(staticBucket, new THREE.CylinderGeometry(0.18, 0.34, fallH, 8), {
          x: fx + (i === 0 ? 1.15 : -1.15), y: fy - fallH * 0.5 - 0.1, z: fz + rad * 0.52,
          color: 0x9cf0f8, topColor: 0xe6ffff, glow: true, smooth: true,
        });
      }
      sakTreePts.push(
        { x: fx - 1.9, y: fy + 0.35, z: fz - 0.4, sx: 2.1, sy: 2.1, sz: 2.1, ry: 0.6 + i },
        { x: fx + 2.1, y: fy + 0.35, z: fz + 0.2, sx: 1.85, sy: 1.85, sz: 1.85, ry: 2.1 + i },
      );
      toriiPts.push({ x: fx, y: fy + 0.35, z: fz + 0.5, sx: 1.65, sy: 1.65, sz: 1.65, ry: i === 0 ? 0.18 : -0.18 });
    }
    addInstancedSoftProps('prop:scene_sakura_tree', sakTreePts, group);
    addInstancedSoftProps('prop:scene_torii', toriiPts, group);
    addBalloons([[0, 24.5, -38, 1.65]]);
  } else {
    // magma：哑光凹坡活火山群峰 + 中央巨型喷发火山 + 蜿蜒贴坡流淌熔岩脉 + Blender 软陶玄武岩熔核尖碑！
    for (let i = 0; i < 6; i++) {
      const px = (-78 + i * 31) * spanScale;
      if (Math.abs(px) < 16) continue;
      addSculptedVistaHill(staticBucket, px, waterY - 0.8, -58 - (i % 2) * 6, 13 + rnd() * 4, 11 + rnd() * 6, 9, look.farMount, look.farCap, 'volcano', i * 1.5);
    }

    const volX = 1.5, volZ = -38;
    const volH = 26.5 + skyLift * 0.5, rTop = 3.8, rBot = 18.2;
    pushPart(staticBucket, new THREE.CylinderGeometry(rTop, rBot, volH, 18), {
      x: volX, y: waterY + volH * 0.5 - 2.0, z: volZ, sz: 0.78, color: 0x341d27, topColor: 0x5c2b38, smooth: true, roughness: 0.94, metalness: 0.0,
    });
    pushPart(staticBucket, new THREE.CylinderGeometry(3.4, 2.8, 1.1, 16), {
      x: volX, y: waterY + volH - 1.9, z: volZ, sz: 0.78, color: 0xe84c18, glow: true, smooth: true,
    });
    for (const [baseAng, wig] of [[-0.48, 0.08], [0.06, -0.07], [0.54, 0.09]]) {
      const steps = 16;
      const pts: Array<[number, number, number, number]> = [];
      for (let k = 0; k <= steps; k++) {
        const t = k / steps;
        const ang = baseAng + Math.sin(t * 5.2) * wig;
        const rad = rTop + (rBot - rTop) * t - 0.14;
        const ly = waterY + (volH - 1.9) * (1 - t);
        const lx = volX + Math.sin(ang) * rad;
        const lz = volZ + Math.cos(ang) * rad * 0.78;
        pts.push([lx, ly, lz, t]);
      }
      for (let k = 0; k < steps; k++) {
        const [x0, y0, z0, t0] = pts[k];
        const [x1, y1, z1] = pts[k + 1];
        const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
        const segLen = Math.hypot(dx, dy, dz) * 1.18;
        const w = 0.22 + t0 * 0.24;
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx, dy, dz).normalize());
        const eul = new THREE.Euler().setFromQuaternion(q);
        pushPart(staticBucket, new THREE.CylinderGeometry(w * 0.85, w, segLen, 8), {
          x: (x0 + x1) * 0.5, y: (y0 + y1) * 0.5, z: (z0 + z1) * 0.5,
          rx: eul.x, ry: eul.y, rz: eul.z,
          color: t0 < 0.32 ? 0xff9a2e : t0 < 0.68 ? 0xf05218 : 0xc92c10, glow: true, smooth: true,
        });
      }
    }

    // 左右中远景软陶玄武岩熔核尖碑群
    const topL = addSoftIslet(-32 * spanScale, -28, 5.2, 6.2, look.midRock, look.midCap);
    const topR = addSoftIslet(32 * spanScale, -28, 5.2, 6.2, look.midRock, look.midCap);
    addInstancedSoftProps('prop:scene_magma_spire', [
      { x: -32 * spanScale, y: topL - 0.2, z: -28, sx: 4.2, sy: 4.8, sz: 4.2, ry: 0.4 },
      { x: 32 * spanScale, y: topR - 0.2, z: -28, sx: 4.2, sy: 4.8, sz: 4.2, ry: -0.5 },
    ], group);

    // 围绕火山口缓慢浮动的圆润软陶玄武岩余烬浮石 ×4（告别粗糙锯齿十二面体！）
    for (let i = 0; i < 4; i++) {
      const shard = makeSingleSoftPropGroup('prop:scene_magma_spire', 1.45 + (i % 2) * 0.35);
      if (shard) {
        const fx = (-16 + i * 11) * spanScale;
        const fy = 17.5 + skyLift * 0.5 + (i % 2) * 3.2;
        shard.position.set(fx, fy, -24 - (i % 2) * 5);
        group.add(shard);
        floaters.push({ obj: shard, baseX: fx, baseY: fy, ampX: 0.4, ampY: 0.72, ph: i * 1.4, spinY: 0.38 });
      }
    }
  }

  finalizeBucket(staticBucket, group);

  // ---------------- 2) 平滑蓬松奶油体积浮云组（自适应宽度无缝循环！）
  const clouds = new THREE.Group();
  const cloudWrapW = Math.round(140 * spanScale);
  const cb: GeoBucket = { solid: [], glow: [] };
  const cloudSpecs: Array<[number, number, number, number]> = [
    [-56, 24.0 + skyLift, -26, 1.50],
    [-32, 26.8 + skyLift, -32, 1.88],
    [-8,  23.4 + skyLift, -24, 1.35],
    [16,  26.2 + skyLift, -30, 1.78],
    [38,  23.8 + skyLift, -27, 1.52],
    [60,  26.4 + skyLift, -34, 1.68],
  ];
  for (const shift of [0, cloudWrapW]) {
    for (const [cx, cy, cz, sc] of cloudSpecs) {
      addPuffyCloudCluster(cb, cx * spanScale + shift - cloudWrapW * 0.5, cy, cz, sc, look.cloudTop, look.cloudBot);
    }
  }
  finalizeBucket(cb, clouds, { solidMat: getSoftCloudMat(clearIslandSky(look)) });
  group.add(clouds);

  return {
    group,
    clouds,
    cloudWrapW,
    rotors,
    boats,
    birds,
    floaters,
    dispose() {
      clearArenaGroup(group);
    },
  };
}

// ================================================================ 3. 前景岛礁可摧毁 Blender 5.2 软陶生态景物

interface DecorSpot {
  x: number;
  y: number;
  z: number;
  kind:
    | 'palm'
    | 'boulder'
    | 'fence'
    | 'piling'
    | 'container'
    | 'snow_pine'
    | 'ice_crystal'
    | 'cactus'
    | 'obelisk'
    | 'sakura_tree'
    | 'torii'
    | 'magma_spire'
    | 'stalactite';
  scale: number;
  rotY: number;
  variant: number;
  ceiling?: boolean;
}

function generateDecorSpots(terrain: Terrain, waterY: number): DecorSpot[] {
  const spots: DecorSpot[] = [];
  const halfW = terrain.halfW;
  let s = (terrain.seed ^ 0x9e3779b9) >>> 0;
  const rnd = () => {
    s = (Math.imul(s ^ (s >>> 15), 0x85ebca6b) + 0xc2b2ae35) >>> 0;
    return (s >>> 0) / 4294967296;
  };

  let toriiPlaced = 0;
  let obeliskPlaced = 0;
  // 双桥岛的第一轮镜头里，椰树只框住两侧台地的外沿。
  const pairedPalms = terrain.biome === 'meadow' && terrain.mapId === 'village_arch';
  if (pairedPalms) {
    for (const x of [-23.7, 23.7]) {
      spots.push({ x, y: terrain.surfaceY(x), z: -0.84, kind: 'palm', scale: 1, rotY: x < 0 ? 0.2 : 2.94, variant: 0 });
    }
  }

  // 沿岛礁表面布置在前后景肩部（z = -0.66m 为主），绝不挡住 z = 0 角色与弹道！
  const stepX = terrain.sizeClass === 'wide' || terrain.sizeClass === 'colossal' ? 1.85 : 1.55;
  for (let x = -halfW + 2.0; x <= halfW - 2.0; x += stepX) {
    const sy = terrain.surfaceY(x);
    if (sy > waterY + 0.75) {
      const syL = terrain.surfaceY(x - 0.55);
      const syR = terrain.surfaceY(x + 0.55);
      if (Math.abs(syL - sy) < 0.28 && Math.abs(syR - sy) < 0.28) {
        const r = rnd();
        if (terrain.biome === 'meadow') {
          // 高树退至两翼，避免在桥面和运动路径后方叠加树干。
          if (!pairedPalms && r < 0.28 && Math.abs(x) > halfW * 0.55) {
            spots.push({ x, y: sy, z: -0.84, kind: 'palm', scale: 0.85 + rnd() * 0.22, rotY: x < 0 ? 0.2 : 2.94, variant: 0 });
          } else if (r >= 0.28 && r < 0.39 && Math.abs(x) > halfW * 0.4) {
            spots.push({ x, y: sy, z: -0.62, kind: 'fence', scale: 0.95, rotY: 0, variant: 0 });
          } else if (r >= 0.39 && r < 0.51 && Math.abs(x) > halfW * 0.4) {
            spots.push({ x, y: sy, z: -0.74, kind: 'boulder', scale: 0.66 + rnd() * 0.30, rotY: rnd() * 6.28, variant: 0 });
          }
        } else if (terrain.biome === 'rust') {
          if (r < 0.30) {
            spots.push({ x, y: sy, z: -0.65, kind: 'fence', scale: 1.0, rotY: 0, variant: 1 });
          } else if (r < 0.52) {
            spots.push({ x, y: sy, z: -0.68, kind: 'container', scale: 0.62 + rnd() * 0.22, rotY: rnd() * 0.28 - 0.14, variant: 0 });
          } else if (r < 0.66) {
            spots.push({ x, y: sy, z: -0.60, kind: 'boulder', scale: 0.8 + rnd() * 0.35, rotY: rnd() * 6.28, variant: 1 });
          }
        } else if (terrain.biome === 'glacier') {
          if (r < 0.30) {
            spots.push({ x, y: sy, z: -0.66, kind: 'snow_pine', scale: 0.95 + rnd() * 0.42, rotY: rnd() * 6.28, variant: 0 });
          } else if (r < 0.58) {
            spots.push({ x, y: sy, z: -0.64, kind: 'ice_crystal', scale: 0.72 + rnd() * 0.45, rotY: rnd() * 6.28, variant: 0 });
          }
        } else if (terrain.biome === 'desert') {
          if (r < 0.32) {
            spots.push({ x, y: sy, z: -0.64, kind: 'cactus', scale: 0.82 + rnd() * 0.42, rotY: rnd() * 6.28, variant: 0 });
          } else if (r < 0.46 && obeliskPlaced < 3 && Math.abs(syL - sy) < 0.14 && Math.abs(syR - sy) < 0.14) {
            obeliskPlaced++;
            spots.push({ x, y: sy, z: -0.70, kind: 'obelisk', scale: 0.78 + rnd() * 0.25, rotY: rnd() * 0.4 - 0.2, variant: 0 });
          } else if (r < 0.58 && sy < 11.0) {
            spots.push({ x, y: sy, z: -0.68, kind: 'palm', scale: 0.66 + rnd() * 0.22, rotY: rnd() * 6.28, variant: 0 });
          } else if (r < 0.72) {
            spots.push({ x, y: sy, z: -0.60, kind: 'boulder', scale: 0.85 + rnd() * 0.4, rotY: rnd() * 6.28, variant: 2 });
          }
        } else if (terrain.biome === 'sakura') {
          if (r < 0.16 && toriiPlaced < 2 && Math.abs(syL - sy) < 0.12 && Math.abs(syR - sy) < 0.12) {
            toriiPlaced++;
            spots.push({ x, y: sy, z: -0.70, kind: 'torii', scale: 0.88 + rnd() * 0.16, rotY: rnd() * 0.2 - 0.1, variant: 0 });
          } else if (r < 0.44) {
            spots.push({ x, y: sy, z: -0.68, kind: 'sakura_tree', scale: 0.96 + rnd() * 0.42, rotY: rnd() * 6.28, variant: 0 });
          } else if (r < 0.60) {
            spots.push({ x, y: sy, z: -0.62, kind: 'boulder', scale: 0.85 + rnd() * 0.35, rotY: rnd() * 6.28, variant: 0 });
          }
        } else {
          // magma
          if (r < 0.36) {
            spots.push({ x, y: sy, z: -0.64, kind: 'magma_spire', scale: 0.78 + rnd() * 0.48, rotY: rnd() * 6.28, variant: 0 });
          }
        }
      }
    }

    // 海岸浅滩木桩 / 系缆桩（非熔岩海）
    if (terrain.biome !== 'magma' && sy > 0.2 && Math.abs(sy - waterY) < 1.3 && rnd() < 0.42) {
      spots.push({ x: x + (rnd() - 0.5) * 0.4, y: waterY - 0.4, z: 0.74, kind: 'piling', scale: 0.9 + rnd() * 0.25, rotY: 0, variant: 0 });
    }

    // 岩洞/桥底悬挂钟乳石或暖光矿灯
    for (let cy = waterY + 2.5; cy < terrain.worldH - 4.5; cy += 1.6) {
      if (terrain.sampleSdf(x, cy) > 0.12 && terrain.sampleSdf(x, cy - 0.35) < -0.08 && rnd() < 0.24) {
        spots.push({
          x, y: cy - 0.12, z: -0.35, kind: 'stalactite',
          scale: 0.8 + rnd() * 0.42, rotY: rnd() * 6.28, variant: (rnd() * 3) | 0, ceiling: true,
        });
        break;
      }
    }
  }

  return spots;
}

const DECOR_MODEL_MAP: Partial<Record<DecorSpot['kind'], string>> = {
  palm: 'prop:plaza_palm',
  boulder: 'prop:plaza_boulders',
  container: 'prop:scene_container',
  snow_pine: 'prop:scene_snow_pine',
  ice_crystal: 'prop:scene_ice_crystal',
  cactus: 'prop:scene_cactus',
  obelisk: 'prop:scene_obelisk',
  sakura_tree: 'prop:scene_sakura_tree',
  torii: 'prop:scene_torii',
  magma_spire: 'prop:scene_magma_spire',
};

function buildIslandDecorMeshes(terrain: Terrain, spots: DecorSpot[], parent: THREE.Group): void {
  const b: GeoBucket = { solid: [], glow: [] };
  const softBatches = new Map<string, Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; ry: number }>>();
  const { fnx, fny, fstep, halfW } = terrain;
  const CW = fnx - 1, CH = fny - 1;

  for (const sp of spots) {
    const checkY = sp.ceiling ? sp.y + 0.22 : sp.y - 0.18;
    if (sp.kind !== 'piling' && terrain.sampleSdf(sp.x, checkY) <= 0.01) continue;
    const ix = Math.max(0, Math.min(CW, Math.round((sp.x + halfW) / fstep)));
    const iy = Math.max(0, Math.min(CH, Math.round(sp.y / fstep)));
    if (sp.kind !== 'piling' && terrain.scorch[iy * fnx + ix] > 0.28) continue;

    const modelId = DECOR_MODEL_MAP[sp.kind];
    if (modelId && getDuckovModel(modelId)?.solid) {
      let arr = softBatches.get(modelId);
      if (!arr) {
        arr = [];
        softBatches.set(modelId, arr);
      }
      const sMul = sp.kind === 'snow_pine' ? 1.16 : 1.0;
      const sc = sp.scale * sMul;
      arr.push({ x: sp.x, y: sp.y - 0.04, z: sp.z, sx: sc, sy: sc, sz: sc, ry: sp.rotY });
      continue;
    }

    const sc = sp.scale;
    if (sp.kind === 'fence') {
      if (sp.variant === 0) {
        const wood = 0xaf7346, woodTop = 0xd5995f;
        for (const ox of [-0.46, 0.46]) {
          pushPart(b, new THREE.CylinderGeometry(0.055, 0.065, 0.56, 8), { x: sp.x + ox, y: sp.y + 0.26, z: sp.z, color: wood, smooth: true });
        }
        pushPart(b, new THREE.BoxGeometry(1.06, 0.075, 0.06), { x: sp.x, y: sp.y + 0.42, z: sp.z, color: woodTop });
        pushPart(b, new THREE.BoxGeometry(1.06, 0.075, 0.06), { x: sp.x, y: sp.y + 0.22, z: sp.z, color: woodTop });
      } else {
        const steel = 0x3b444f, yellow = 0xf0b629;
        for (const ox of [-0.48, 0.48]) {
          pushPart(b, new THREE.BoxGeometry(0.08, 0.62, 0.08), { x: sp.x + ox, y: sp.y + 0.29, z: sp.z, color: steel });
        }
        pushPart(b, new THREE.BoxGeometry(1.08, 0.085, 0.07), { x: sp.x, y: sp.y + 0.52, z: sp.z, color: yellow });
        pushPart(b, new THREE.BoxGeometry(1.08, 0.065, 0.06), { x: sp.x, y: sp.y + 0.28, z: sp.z, color: steel });
      }
    } else if (sp.kind === 'piling') {
      pushPart(b, new THREE.CylinderGeometry(0.1 * sc, 0.11 * sc, 1.35 * sc, 8), {
        x: sp.x, y: sp.y + 0.55 * sc, z: sp.z, color: 0x6a492c, topColor: 0x8d6540, smooth: true,
      });
      pushPart(b, new THREE.CylinderGeometry(0.125 * sc, 0.125 * sc, 0.08 * sc, 8), {
        x: sp.x, y: sp.y + 0.95 * sc, z: sp.z, color: 0x3b2c20, smooth: true,
      });
    } else if (sp.kind === 'stalactite') {
      if (sp.variant === 0 && terrain.biome !== 'magma') {
        pushPart(b, new THREE.CylinderGeometry(0.02, 0.02, 0.35, 6), { x: sp.x, y: sp.y - 0.12, z: sp.z, color: 0x2f353d });
        pushPart(b, new THREE.SphereGeometry(0.11, 8, 6), { x: sp.x, y: sp.y - 0.34, z: sp.z, color: 0xffda75, glow: true, smooth: true });
      } else {
        const rockCol = terrain.biome === 'glacier' ? 0x8be4ff : terrain.biome === 'magma' ? 0x452834 : 0x5c6472;
        pushPart(b, new THREE.ConeGeometry(0.14 * sc, 0.62 * sc, 7), {
          x: sp.x, y: sp.y - 0.24 * sc, z: sp.z, rx: Math.PI, color: rockCol, smooth: true,
        });
      }
    }
  }

  // 每种 Blender 软陶生态模型仅用 1 个 InstancedMesh（1 Draw Call！自带 BVH AO 与真实方向投影！）
  const propShadow = PERF.spec.extraPropShadow;
  for (const [modelId, list] of softBatches) {
    addInstancedSoftProps(modelId, list, parent, { castShadow: propShadow, receiveShadow: true });
  }

  // 单 InstancedMesh 合批 GPU 随风摇曳 3D 地被簇（meadow 嫩草 / sakura 樱草 / desert 金草 / glacier 冰霜簇！）
  const look = resolveBiomeLook(terrain.biome);
  if (look.tuftBot !== undefined && look.tuftTop !== undefined) {
    const maxTufts = PERF.spec.grassCount;
    const tuftSpots: Array<{ x: number; y: number; z: number; sc: number; ry: number; shade: number }> = [];
    let gs = 0;
    const grnd = () => {
      gs = (Math.imul(gs ^ (gs >>> 15), 0x2c1b3c6d) + 0x165667b1) >>> 0;
      return (gs >>> 0) / 4294967296;
    };
    const gStep = Math.max(0.32, (halfW * 2) / Math.max(80, maxTufts * 0.68));
    for (let i = 0; tuftSpots.length < maxTufts; i++) {
      const x = -halfW + 0.9 + i * gStep;
      if (x > halfW - 0.9) break;
      const sy = terrain.surfaceY(x);
      if (sy <= terrain.initialWaterY + 0.85) continue;
      const syL = terrain.surfaceY(x - 0.35);
      const syR = terrain.surfaceY(x + 0.35);
      if (Math.abs(syL - sy) > 0.36 || Math.abs(syR - sy) > 0.36) continue;
      const gix = Math.max(0, Math.min(CW, Math.round((x + halfW) / fstep)));
      const giy = Math.max(0, Math.min(CH, Math.round((sy - 0.14) / fstep)));
      if ((terrain.fmat[giy * fnx + gix] || 2) !== 1) continue;
      if (terrain.scorch[giy * fnx + gix] > 0.22) continue;

      // 每个采样位置独立取种，挖坑跳过某段时，其余地面的草簇不会重新排列。
      gs = (terrain.seed ^ 0x517cc1b7 ^ Math.imul(i, 0x9e3779b9)) >>> 0;
      const dens = terrain.biome === 'meadow' ? 0.42 : terrain.biome === 'desert' || terrain.biome === 'glacier' ? 0.54 : 0.82;
      if (grnd() < dens * 0.60 && tuftSpots.length < maxTufts) {
        tuftSpots.push({
          x: x + (grnd() - 0.5) * 0.22, y: sy, z: 0.74 + grnd() * 0.22,
          sc: 0.30 + grnd() * 0.28, ry: grnd() * Math.PI * 2, shade: grnd(),
        });
      }
      if (grnd() < dens * 0.9 && tuftSpots.length < maxTufts) {
        tuftSpots.push({
          x: x + (grnd() - 0.5) * 0.22, y: sy, z: -(0.68 + grnd() * 0.24),
          sc: 0.48 + grnd() * 0.44, ry: grnd() * Math.PI * 2, shade: grnd(),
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
        scl.set(sp.sc, sp.sc * (0.86 + sp.shade * 0.30), sp.sc);
        m4.compose(pos, quat, scl);
        grassInst.setMatrixAt(i, m4);
        col.setHex(sp.shade < 0.33 ? 0xe6f2dc : sp.shade < 0.72 ? 0xffffff : 0xd0e6c8);
        grassInst.setColorAt(i, col);
      }
      grassInst.instanceMatrix.needsUpdate = true;
      if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
      parent.add(grassInst);
    }
  }

  finalizeBucket(b, parent, { castShadow: propShadow, receiveShadow: true });
}

// ================================================================ 4. 2.5D 连续 SDF 立体地形 + 凹陷洞窟背墙网格

function buildBackwallMesh(terrain: Terrain, look: BiomeLook, mat: THREE.Material): THREE.Mesh | null {
  const { fnx, fny, fstep, halfW, backwall } = terrain;
  // 退到最厚的表层背面 (-1.04) 之后，避免与冰层、钢梁及草檐交叠。
  const zFace = -1.08;
  const pos: number[] = [];
  const nrm: number[] = [];
  const col: number[] = [];
  const pbr: number[] = [];

  const baseC = new THREE.Color(look.backwallCol);
  const cTmp = new THREE.Color();

  // 相邻行在半格高处共用交点。沿外侧或内侧寻找同向轮廓，只有两行
  // 之间一直是一实一空时才插值，遇分叉、孔洞或大台阶就按本格边界封口。
  const midEdge = (x: number, row: number, next: number, side: number): number => {
    if (next < 0 || next >= backwall.length) return x + side * 0.5;
    const inside = !!backwall[next + x];
    const outside = !!backwall[next + x + side];
    if (inside !== outside) return inside ? x + side * 0.5 : x;
    const dir = inside ? side : -side;
    for (let d = 1; d <= 5; d++) {
      const p = x + dir * d;
      if (p <= 0 || p >= fnx - 1 || !!backwall[row + p] === inside) break;
      if (inside ? !backwall[next + p + side] : backwall[next + p]) {
        return x + (dir * d + side) * 0.5;
      }
    }
    return inside ? x + side : x;
  };

  const strip = (l0: number, r0: number, y0: number, l1: number, r1: number, y1: number): void => {
    const a = l0 * fstep - halfW, b = r0 * fstep - halfW;
    const c = l1 * fstep - halfW, d = r1 * fstep - halfW;
    const n = pos.length;
    if (r0 > l0) pos.push(a, y0, zFace, b, y0, zFace, d, y1, zFace);
    if (r1 > l1) pos.push(a, y0, zFace, d, y1, zFace, c, y1, zFace);
    for (let i = n; i < pos.length; i += 3) {
      nrm.push(0, 0, 1);
      col.push(cTmp.r, cTmp.g, cTmp.b);
      pbr.push(0.84, 0.06);
    }
  };

  for (let iy = 0; iy < fny; iy++) {
    const row = iy * fnx;
    const y = iy * fstep;
    const y0 = Math.max(0, (iy - 0.5) * fstep);
    const y1 = Math.min(terrain.worldH, (iy + 0.5) * fstep);
    const band = Math.floor(y / 1.1) % 3;
    cTmp.copy(baseC).multiplyScalar(band === 0 ? 1.06 : band === 1 ? 0.94 : 0.84);
    // 地图左右边界在地形生成时已清空。每段实心区间仅生成 1~2 个梯形。
    for (let x = 1; x < fnx - 1; x++) {
      if (!backwall[row + x]) continue;
      const start = x;
      while (x + 1 < fnx - 1 && backwall[row + x + 1]) x++;
      const l0 = midEdge(start, row, row - fnx, -1);
      const r0 = midEdge(x, row, row - fnx, 1);
      const l1 = midEdge(start, row, row + fnx, -1);
      const r1 = midEdge(x, row, row + fnx, 1);
      const left = start - 0.5, right = x + 0.5;
      if (l0 + l1 === 2 * left && r0 + r1 === 2 * right) {
        strip(l0, r0, y0, l1, r1, y1);
      } else {
        // 轻度平滑轮廓，位移不超过四分之一格，保留单格缺口和细桥。
        const lm = left + THREE.MathUtils.clamp((l0 + l1 - 2 * left) * 0.25, -0.25, 0.25);
        const rm = right + THREE.MathUtils.clamp((r0 + r1 - 2 * right) * 0.25, -0.25, 0.25);
        if (y > y0) strip(l0, r0, y0, lm, rm, y);
        if (y < y1) strip(lm, rm, y, l1, r1, y1);
      }
    }
  }

  if (pos.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('aPbr', new THREE.Float32BufferAttribute(pbr, 2));
  geo.computeBoundingSphere();

  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.name = 'terrain_backwall';
  return mesh;
}

// 模块级可复用扩容顶点缓冲（消除爆炸重建地形时数十万个临时 JS 数组引起的移动端 GC 掉帧！）
let _tCap = 32768;
let _tPos = new Float32Array(_tCap * 3);
let _tNrm = new Float32Array(_tCap * 3);
let _depthGrid = new Float32Array(0);
let _tCol = new Float32Array(_tCap * 3);
let _tPbr = new Float32Array(_tCap * 2);
const _polyX = new Float64Array(6);
const _polyY = new Float64Array(6);
const _polyR = new Float32Array(6);
const _polyG = new Float32Array(6);
const _polyB = new Float32Array(6);

function ensureTerrainBufCap(neededVerts: number): void {
  if (neededVerts <= _tCap) return;
  while (_tCap < neededVerts) _tCap <<= 1;
  const nPos = new Float32Array(_tCap * 3);
  nPos.set(_tPos);
  _tPos = nPos;
  const nNrm = new Float32Array(_tCap * 3);
  nNrm.set(_tNrm);
  _tNrm = nNrm;
  const nCol = new Float32Array(_tCap * 3);
  nCol.set(_tCol);
  _tCol = nCol;
  const nPbr = new Float32Array(_tCap * 2);
  nPbr.set(_tPbr);
  _tPbr = nPbr;
}

function buildExtrudedSdfTerrainMesh(
  terrain: Terrain,
  look: BiomeLook,
  mat: THREE.Material
): THREE.Mesh {
  const { fnx, fny, fstep, halfW, sdf, fmat, scorch } = terrain;
  const CW = fnx - 1;
  const CH = fny - 1;
  const isMagma = terrain.biome === 'magma';
  const isRust = terrain.biome === 'rust';
  const isGlacier = terrain.biome === 'glacier';
  const isMeadow = terrain.biome === 'meadow';
  // 草檐沿 X 轴自然起伏。仅在重建时算一次，颜色与挤出深度共用同一条边。
  const lip = isMeadow ? new Float32Array(fnx) : null;
  if (lip) {
    for (let x = 0; x < fnx; x++) {
      const t = x * fstep;
      lip[x] = 0.726 + 0.074 * Math.sin(t * 3.9) + 0.038 * Math.sin(t * 8.7);
    }
  }

  let vCount = 0;
  let _pR = 0.64;
  let _pM = 0.05;
  let _cR = 1;
  let _cG = 1;
  let _cB = 1;

  const sampleScorch = (wx: number, wy: number): number => {
    const fx = Math.max(0, Math.min(CW - 1e-4, (wx + halfW) / fstep));
    const fy = Math.max(0, Math.min(CH - 1e-4, wy / fstep));
    const ix = fx | 0;
    const iy = fy | 0;
    const tx = fx - ix;
    const ty = fy - iy;
    const r0 = iy * fnx + ix;
    const r1 = r0 + fnx;
    const b0 = scorch[r0] + (scorch[r0 + 1] - scorch[r0]) * tx;
    const b1 = scorch[r1] + (scorch[r1 + 1] - scorch[r1]) * tx;
    return b0 + (b1 - b0) * ty;
  };

  const evalPbr = (wx: number, wy: number): void => {
    const ix = Math.max(0, Math.min(fnx - 1, Math.round((wx + halfW) / fstep)));
    const iy = Math.max(0, Math.min(fny - 1, Math.round(wy / fstep)));
    const m = fmat[iy * fnx + ix] || 2;
    const sc = sampleScorch(wx, wy);
    if (m === 4) { _pR = 0.30; _pM = 0.72; return; }
    if (m === 5) { _pR = 0.14; _pM = 0.12; return; }
    if (sc > 0.35) { _pR = isMagma ? 0.26 : 0.84; _pM = isMagma ? 0.22 : 0.04; return; }
    if (wy < terrain.initialWaterY + 0.95) { _pR = 0.22; _pM = 0.12; return; }
    if (m === 1) {
      if (isRust) { _pR = 0.34; _pM = 0.68; return; }
      if (isGlacier) { _pR = 0.56; _pM = 0.04; return; }
      if (isMagma) { _pR = 0.32; _pM = 0.24; return; }
      _pR = 0.74; _pM = 0.02; return;
    }
    if (isGlacier) { _pR = 0.24; _pM = 0.08; return; }
    if (m === 2 && isRust && ((wx + halfW) % 8.4) < 1.4) { _pR = 0.38; _pM = 0.62; return; }
    _pR = isMagma ? 0.56 : 0.64;
    _pM = isMagma ? 0.1 : 0.05;
  };

  const cTmp = new THREE.Color();
  const cScorchMid = new THREE.Color(isMagma ? 0x2b151a : 0x4e3022);
  const cScorchLip = new THREE.Color(isMagma ? 0xd4461a : 0x20191b);

  const hashLattice = (lx: number, ly: number): number => {
    let h = (Math.imul(lx, 374761393) + Math.imul(ly, 668265263) + Math.imul(terrain.seed, 1442695041)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };

  /** 连续平滑表层盖帽权重（0=中层岩土, 1=雪帽/草皮/金沙表层）：彻底消除斜坡底缘的格点锯齿阶梯！ */
  const capBlendAt = (wx: number, wy: number, ix: number, iy: number, sc: number): number => {
    const m = fmat[iy * fnx + ix] || 2;
    if (m === 4 || m === 5 || sc >= 0.25) return 0;
    // 仅在 3×3 邻域确实存在原生表层(m=1)时才沿连续 SDF 平滑外推，绝不误把弹坑壁/洞顶染回草皮！
    let nearCap = m === 1;
    if (!nearCap) {
      const ix0 = Math.max(0, ix - 1), ix1 = Math.min(fnx - 1, ix + 1);
      const iy0 = Math.max(0, iy - 1), iy1 = Math.min(fny - 1, iy + 2);
      outer: for (let y = iy0; y <= iy1; y++) {
        const r = y * fnx;
        for (let x = ix0; x <= ix1; x++) {
          if (fmat[r + x] === 1) { nearCap = true; break outer; }
        }
      }
    }
    if (!nearCap) return 0;
    // 跨约三个采样格平滑收起草皮，保证坡面和水平面过渡宽度一致。
    const dAbove = terrain.sampleSdf(wx, wy + (lip ? lip[ix] : 0.64));
    const t = Math.max(0, Math.min(1, 0.5 - dAbove / (isMeadow ? 0.30 : 0.40)));
    return t * t * (3 - 2 * t);
  };

  // 前片、背片和侧裙共用厚度场。只沿深度方向倒圆外沿，保持碰撞轮廓。
  if (_depthGrid.length < sdf.length) _depthGrid = new Float32Array(sdf.length);
  const depth = _depthGrid;
  for (let j = 0; j < fny; j++) {
    for (let i = 0; i < fnx; i++) {
      const k = j * fnx + i;
      const m = fmat[k];
      if (m === 4 || m === 5) {
        depth[k] = m === 4 ? 0.96 : 1.02;
      } else if (sdf[k] < -fstep * 2) {
        depth[k] = 0.85;
      } else {
        const cap = capBlendAt(i * fstep - halfW, j * fstep, i, j, scorch[k]);
        const bevel = Math.max(0, 1 - Math.max(0, sdf[k]) / (fstep * 1.5));
        depth[k] = (0.85 + (isMeadow ? 0.22 : 0.19) * cap - 0.075 * bevel * bevel) * (1 - scorch[k] * 0.14);
      }
    }
  }
  const zHalfAt = (wx: number, wy: number): number => {
    const fx = Math.min(CW - 1e-5, Math.max(0, (wx + halfW) / fstep));
    const fy = Math.min(CH - 1e-5, Math.max(0, wy / fstep));
    const i = fx | 0, j = fy | 0;
    const a = j * fnx + i, b = a + fnx;
    const u = fx - i, v = fy - j;
    return (depth[a] * (1 - u) + depth[a + 1] * u) * (1 - v) +
           (depth[b] * (1 - u) + depth[b + 1] * u) * v;
  };

  const cCapTmp = new THREE.Color();
  const capRim = new THREE.Color(look.capRim);

  const evalColor = (wx: number, wy: number, shade: number, isTopRibbon: boolean): void => {
    const ix = Math.max(0, Math.min(fnx - 1, Math.round((wx + halfW) / fstep)));
    const iy = Math.max(0, Math.min(fny - 1, Math.round(wy / fstep)));
    const m = fmat[iy * fnx + ix] || 2;
    const sc = sampleScorch(wx, wy);
    const capT = capBlendAt(wx, wy, ix, iy, sc);

    let subHex: number;
    if (m === 4) {
      const stripe = Math.floor((wx + wy) * 1.9) & 1;
      subHex = isTopRibbon ? 0x8ea9c4 : stripe ? 0x5c7996 : 0x4b647d;
    } else if (m === 5) {
      // 【极寒海面冰层】：晶莹剔透冰蓝斜纹，在任何海域上一眼辨认！
      const facet = Math.floor((wx * 1.35 + wy * 0.8)) & 1;
      subHex = isTopRibbon ? 0xdcfbff : facet ? 0x8ae6ff : 0x61c8f5;
    } else if (m === 3) {
      if (
        look.magmaVein &&
        wy >= 2.1 &&
        wy <= 2.95 &&
        ((wx + halfW) % 5.6) >= 1.4 &&
        ((wx + halfW) % 5.6) < 3.5 &&
        terrain.sampleSdf(wx, wy + 1.4) > 0
      ) {
        subHex = look.magmaVein;
      } else {
        subHex = look.deepBands[Math.max(0, Math.floor(wy / 2.1)) % 2];
      }
    } else {
      if (look.pillarAccent && ((wx + halfW) % 8.4) < 1.4) {
        subHex = look.pillarAccent;
      } else {
        subHex = look.midBands[Math.max(0, Math.floor(wy / 2.1)) % 3];
      }
    }

    let blockTone = 1.0;
    if (m !== 4 && m !== 5 && sc < 0.25) {
      const rowIdx = Math.floor(wy / 1.05);
      const colIdx = Math.floor((wx + halfW + (rowIdx & 1 ? 1.05 : 0)) / 2.1);
      const bandShade = rowIdx % 3 === 0 ? 1.03 : rowIdx % 3 === 1 ? 0.97 : 0.92;
      // 柔和连续的帽檐下 AO 阴影带（紧贴连续 capT 边缘而非阶梯格点！）
      const dRim = terrain.sampleSdf(wx, wy + 0.96);
      const underCapAo = 0.66 + 0.34 * Math.max(0, Math.min(1, dRim / 0.58));
      const overhangAo = terrain.sampleSdf(wx, wy - 0.50) <= 0 ? 0.74 : 1.0;
      // 海岛砂岩连续成层，其余场景沿用块状材质。
      blockTone = underCapAo * overhangAo;
      if (!isMeadow) blockTone *= bandShade * (0.94 + hashLattice(colIdx, rowIdx) * 0.12);
    }

    cTmp.setHex(subHex);
    cTmp.multiplyScalar(blockTone);

    if (capT > 0.01) {
      cCapTmp.setHex(look.capTop);
      if (!isTopRibbon) cCapTmp.lerp(capRim, THREE.MathUtils.smoothstep(terrain.sampleSdf(wx, wy + 0.26), -0.18, 0.18));
      cTmp.lerp(cCapTmp, capT);
    }

    if (sc > 0.02) {
      if (sc < 0.55) {
        cTmp.lerp(cScorchMid, (sc / 0.55) * 0.78);
      } else {
        cTmp.lerp(cScorchMid, 0.78);
        cTmp.lerp(cScorchLip, ((sc - 0.55) / 0.45) * (isMagma ? 0.92 : 0.88));
      }
    }
    cTmp.multiplyScalar(shade);
    _cR = cTmp.r;
    _cG = cTmp.g;
    _cB = cTmp.b;
  };

  const pushVert = (
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    r: number,
    g: number,
    b: number
  ) => {
    ensureTerrainBufCap(vCount + 1);
    const i3 = vCount * 3;
    const i2 = vCount * 2;
    _tPos[i3] = x;
    _tPos[i3 + 1] = y;
    _tPos[i3 + 2] = z;
    _tNrm[i3] = nx;
    _tNrm[i3 + 1] = ny;
    _tNrm[i3 + 2] = nz;
    _tCol[i3] = r;
    _tCol[i3 + 1] = g;
    _tCol[i3 + 2] = b;
    evalPbr(x, y);
    _tPbr[i2] = _pR;
    _tPbr[i2 + 1] = _pM;
    vCount++;
  };

  // 中心差分使斜坡上相邻三角形共用法线。轮廓外的空白不参与采样。
  const faceVertex = (x: number, y: number, z: number, r: number, g: number, b: number) => {
    const i = Math.round((x + halfW) / fstep), j = Math.round(y / fstep);
    const k = j * fnx + i;
    const dz = Math.abs(z);
    const nx = (i > 0 && sdf[k - 1] > 0 ? depth[k - 1] : dz)
             - (i < CW && sdf[k + 1] > 0 ? depth[k + 1] : dz);
    const ny = (j > 0 && sdf[k - fnx] > 0 ? depth[k - fnx] : dz)
             - (j < CH && sdf[k + fnx] > 0 ? depth[k + fnx] : dz);
    const nz = z > 0 ? 2 * fstep : -2 * fstep;
    const s = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
    pushVert(x, y, z, nx * s, ny * s, nz * s, r, g, b);
  };

  const emitTriFrontBack = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    r0: number,
    g0: number,
    b0: number,
    r1: number,
    g1: number,
    b1: number,
    r2: number,
    g2: number,
    b2: number
  ) => {
    const z0 = zHalfAt(x0, y0);
    const z1 = zHalfAt(x1, y1);
    const z2 = zHalfAt(x2, y2);

    faceVertex(x0, y0, z0, r0, g0, b0);
    faceVertex(x1, y1, z1, r1, g1, b1);
    faceVertex(x2, y2, z2, r2, g2, b2);
    faceVertex(x0, y0, -z0, r0 * 0.56, g0 * 0.56, b0 * 0.62);
    faceVertex(x2, y2, -z2, r2 * 0.56, g2 * 0.56, b2 * 0.62);
    faceVertex(x1, y1, -z1, r1 * 0.56, g1 * 0.56, b1 * 0.62);
  };

  let _polyN = 0;
  const resetPoly = () => { _polyN = 0; };
  const addPolyPt = (px: number, py: number) => {
    _polyX[_polyN] = px;
    _polyY[_polyN] = py;
    _polyN++;
  };
  const flushPolyFB = () => {
    const n = _polyN;
    if (n < 3) return;
    for (let i = 0; i < n; i++) {
      evalColor(_polyX[i], _polyY[i], 0.98, false);
      _polyR[i] = _cR;
      _polyG[i] = _cG;
      _polyB[i] = _cB;
    }
    const x0 = _polyX[0], y0 = _polyY[0], r0 = _polyR[0], g0 = _polyG[0], b0 = _polyB[0];
    for (let k = 1; k < n - 1; k++) {
      emitTriFrontBack(
        x0, y0, _polyX[k], _polyY[k], _polyX[k + 1], _polyY[k + 1],
        r0, g0, b0, _polyR[k], _polyG[k], _polyB[k], _polyR[k + 1], _polyG[k + 1], _polyB[k + 1],
      );
    }
  };

  const emitSideQuad = (ax: number, ay: number, bx: number, by: number) => {
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) return;
    const fnxN = dy / len;
    const fnyN = -dx / len;

    // 所有有机曲面边缘均使用平滑 SDF 梯度法线，使圆拱、丘陵、浮岛与圆坑丝滑如软陶微缩模型！
    const gnA = terrain.normalWorld(ax, ay);
    const gnB = terrain.normalWorld(bx, by);
    const nxA = gnA.nx * 0.85 + fnxN * 0.15;
    const nyA = gnA.ny * 0.85 + fnyN * 0.15;
    const nxB = gnB.nx * 0.85 + fnxN * 0.15;
    const nyB = gnB.ny * 0.85 + fnyN * 0.15;

    const zA = zHalfAt(ax, ay);
    const zB = zHalfAt(bx, by);

    const isTop = fnyN > 0.55;
    const shA = nyA < -0.2 ? 0.62 : 0.92 + 0.18 * nyA;
    const shB = nyB < -0.2 ? 0.62 : 0.92 + 0.18 * nyB;
    evalColor(ax, ay, shA, isTop);
    const aFR = _cR, aFG = _cG, aFB = _cB;
    evalColor(bx, by, shB, isTop);
    const bFR = _cR, bFG = _cG, bFB = _cB;
    const aBR = aFR * 0.68, aBG = aFG * 0.68, aBB = aFB * 0.72;
    const bBR = bFR * 0.68, bBG = bFG * 0.68, bBB = bFB * 0.72;

    // 前缘轻微斜向法线收边（+0.24 nz 柔化 90° 硬角，让草檐和悬崖顶缘反射出电影高光带！）
    const nlA = Math.hypot(nxA, nyA, 0.24) || 1;
    const nlB = Math.hypot(nxB, nyB, 0.24) || 1;
    const fnxA = nxA / nlA, fnyA = nyA / nlA, fnzA = 0.24 / nlA;
    const fnxB = nxB / nlB, fnyB = nyB / nlB, fnzB = 0.24 / nlB;

    pushVert(ax, ay, zA, fnxA, fnyA, fnzA, aFR, aFG, aFB);
    pushVert(ax, ay, -zA, nxA, nyA, -0.18, aBR, aBG, aBB);
    pushVert(bx, by, -zB, nxB, nyB, -0.18, bBR, bBG, bBB);

    pushVert(ax, ay, zA, fnxA, fnyA, fnzA, aFR, aFG, aFB);
    pushVert(bx, by, -zB, nxB, nyB, -0.18, bBR, bBG, bBB);
    pushVert(bx, by, zB, fnxB, fnyB, fnzB, bFR, bFG, bFB);
  };

  const interp = (va: number, vb: number): number => {
    const denom = va - vb;
    if (Math.abs(denom) < 1e-7) return 0.5;
    const t = va / denom;
    return t < 0.005 ? 0.005 : t > 0.995 ? 0.995 : t;
  };

  const mergeKey = (ix: number, iy: number): number => {
    const r0 = iy * fnx + ix;
    const r1 = r0 + fnx;
    // 只合并共面的长条，避免跨越外挑檐口时产生 T 形裂缝。
    const z = depth[r0];
    if (depth[r0 + 1] !== z || depth[r1] !== z || depth[r1 + 1] !== z) return -1;
    if (scorch[r0] > 0.01 || scorch[r0 + 1] > 0.01 || scorch[r1] > 0.01 || scorch[r1 + 1] > 0.01) {
      return -1;
    }
    const m = fmat[r0] || 2;
    if (m === 1 || m === 4 || m !== (fmat[r0 + 1] || 2) || m !== (fmat[r1] || 2) || m !== (fmat[r1 + 1] || 2)) {
      return -1;
    }
    const r2 = Math.min(fny - 1, iy + 2) * fnx + ix;
    if (fmat[r2] === 1 || fmat[r2 + 1] === 1) {
      return -1;
    }
    const wx0 = -halfW + ix * fstep;
    const wx1 = -halfW + (ix + 1) * fstep;
    const wy = (iy + 0.5) * fstep;
    const rowIdx = Math.floor(wy / 1.05);
    const shift = rowIdx & 1 ? 1.05 : 0;
    const col0 = Math.floor((wx0 + halfW + shift) / 2.1);
    const col1 = Math.floor((wx1 + halfW + shift) / 2.1);
    if (col0 !== col1) return -1;
    const facetBucket = col0 * 1000;
    if (m === 2 && look.pillarAccent) {
      const p0 = ((wx0 + halfW) % 8.4) < 1.4 ? 1 : 0;
      const p1 = ((wx1 + halfW) % 8.4) < 1.4 ? 1 : 0;
      if (p0 !== p1) return -1;
      return facetBucket + 20 + p0;
    }
    if (m === 3 && look.magmaVein && wy >= 2.1 && wy <= 2.95) {
      return -1;
    }
    return facetBucket + m * 100;
  };

  for (let iy = 0; iy < CH; iy++) {
    const y0 = iy * fstep;
    const y1 = (iy + 1) * fstep;
    let ix = 0;

    while (ix < CW) {
      const r0 = iy * fnx + ix;
      const r1 = r0 + fnx;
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
            const nr0 = iy * fnx + (end + 1);
            const nr1 = nr0 + fnx;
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
          const rx0 = -halfW + ix * fstep;
          const rx1 = -halfW + (end + 1) * fstep;
          resetPoly();
          addPolyPt(rx0, y0); addPolyPt(rx1, y0); addPolyPt(rx1, y1); addPolyPt(rx0, y1);
          flushPolyFB();
          ix = end + 1;
          continue;
        }

        const x0 = -halfW + ix * fstep;
        const x1 = -halfW + (ix + 1) * fstep;
        resetPoly();
        addPolyPt(x0, y0); addPolyPt(x1, y0); addPolyPt(x1, y1); addPolyPt(x0, y1);
        flushPolyFB();
        ix++;
        continue;
      }

      const x0 = -halfW + ix * fstep;
      const x1 = -halfW + (ix + 1) * fstep;
      const e0x = x0 + fstep * interp(v0, v1);
      const e1y = y0 + fstep * interp(v1, v2);
      const e2x = x0 + fstep * interp(v3, v2);
      const e3y = y0 + fstep * interp(v0, v3);

      resetPoly();
      switch (mask) {
        case 1: addPolyPt(x0, y0); addPolyPt(e0x, y0); addPolyPt(x0, e3y); flushPolyFB(); emitSideQuad(e0x, y0, x0, e3y); break;
        case 2: addPolyPt(x1, y0); addPolyPt(x1, e1y); addPolyPt(e0x, y0); flushPolyFB(); emitSideQuad(x1, e1y, e0x, y0); break;
        case 3: addPolyPt(x0, y0); addPolyPt(x1, y0); addPolyPt(x1, e1y); addPolyPt(x0, e3y); flushPolyFB(); emitSideQuad(x1, e1y, x0, e3y); break;
        case 4: addPolyPt(x1, y1); addPolyPt(e2x, y1); addPolyPt(x1, e1y); flushPolyFB(); emitSideQuad(e2x, y1, x1, e1y); break;
        case 5: {
          const vc = 0.25 * (v0 + v1 + v2 + v3);
          if (vc > 0) {
            addPolyPt(x0, y0); addPolyPt(e0x, y0); addPolyPt(x1, e1y); addPolyPt(x1, y1); addPolyPt(e2x, y1); addPolyPt(x0, e3y);
            flushPolyFB();
            emitSideQuad(e0x, y0, x1, e1y);
            emitSideQuad(e2x, y1, x0, e3y);
          } else {
            addPolyPt(x0, y0); addPolyPt(e0x, y0); addPolyPt(x0, e3y); flushPolyFB();
            emitSideQuad(e0x, y0, x0, e3y);
            resetPoly();
            addPolyPt(x1, y1); addPolyPt(e2x, y1); addPolyPt(x1, e1y); flushPolyFB();
            emitSideQuad(e2x, y1, x1, e1y);
          }
          break;
        }
        case 6: addPolyPt(x1, y0); addPolyPt(x1, y1); addPolyPt(e2x, y1); addPolyPt(e0x, y0); flushPolyFB(); emitSideQuad(e2x, y1, e0x, y0); break;
        case 7: addPolyPt(x0, y0); addPolyPt(x1, y0); addPolyPt(x1, y1); addPolyPt(e2x, y1); addPolyPt(x0, e3y); flushPolyFB(); emitSideQuad(e2x, y1, x0, e3y); break;
        case 8: addPolyPt(x0, y1); addPolyPt(x0, e3y); addPolyPt(e2x, y1); flushPolyFB(); emitSideQuad(x0, e3y, e2x, y1); break;
        case 9: addPolyPt(x0, y0); addPolyPt(e0x, y0); addPolyPt(e2x, y1); addPolyPt(x0, y1); flushPolyFB(); emitSideQuad(e0x, y0, e2x, y1); break;
        case 10: {
          const vc = 0.25 * (v0 + v1 + v2 + v3);
          if (vc > 0) {
            addPolyPt(x1, y0); addPolyPt(x1, e1y); addPolyPt(e2x, y1); addPolyPt(x0, y1); addPolyPt(x0, e3y); addPolyPt(e0x, y0);
            flushPolyFB();
            emitSideQuad(x1, e1y, e2x, y1);
            emitSideQuad(x0, e3y, e0x, y0);
          } else {
            addPolyPt(x1, y0); addPolyPt(x1, e1y); addPolyPt(e0x, y0); flushPolyFB();
            emitSideQuad(x1, e1y, e0x, y0);
            resetPoly();
            addPolyPt(x0, y1); addPolyPt(x0, e3y); addPolyPt(e2x, y1); flushPolyFB();
            emitSideQuad(x0, e3y, e2x, y1);
          }
          break;
        }
        case 11: addPolyPt(x0, y0); addPolyPt(x1, y0); addPolyPt(x1, e1y); addPolyPt(e2x, y1); addPolyPt(x0, y1); flushPolyFB(); emitSideQuad(x1, e1y, e2x, y1); break;
        case 12: addPolyPt(x0, e3y); addPolyPt(x1, e1y); addPolyPt(x1, y1); addPolyPt(x0, y1); flushPolyFB(); emitSideQuad(x0, e3y, x1, e1y); break;
        case 13: addPolyPt(x0, y0); addPolyPt(e0x, y0); addPolyPt(x1, e1y); addPolyPt(x1, y1); addPolyPt(x0, y1); flushPolyFB(); emitSideQuad(e0x, y0, x1, e1y); break;
        case 14: addPolyPt(e0x, y0); addPolyPt(x1, y0); addPolyPt(x1, y1); addPolyPt(x0, y1); addPolyPt(x0, e3y); flushPolyFB(); emitSideQuad(x0, e3y, e0x, y0); break;
      }

      ix++;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(_tPos.slice(0, vCount * 3), 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(_tNrm.slice(0, vCount * 3), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(_tCol.slice(0, vCount * 3), 3));
  geo.setAttribute('aPbr', new THREE.BufferAttribute(_tPbr.slice(0, vCount * 2), 2));
  geo.computeBoundingSphere();

  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = 'sdf_terrain_mesh';
  return mesh;
}

// ================================================================ 5. 三态电影级液面着色器（清透碧海 / 翻涌玄武岩熔岩海 / 极地碎冰海）

function createOceanMesh(look: BiomeLook, waterY: number): {
  mesh: THREE.Mesh;
  uniforms: {
    uTime: { value: number };
    uLiquidMode: { value: number };
    uCoast: { value: number };
    uShallow: { value: THREE.Color };
    uDeep: { value: THREE.Color };
    uSpec: { value: THREE.Color };
    uSkyHorizon: { value: THREE.Color };
    uFogCol: { value: THREE.Color };
    uFogDen: { value: number };
    tNoise: { value: THREE.Texture };
  };
} {
  const geo = new THREE.PlaneGeometry(360, 140, PERF.spec.oceanSegX, PERF.spec.oceanSegY);
  geo.rotateX(-Math.PI / 2);
  const uniforms = {
    uTime: { value: 0 },
    uLiquidMode: { value: look.liquidMode },
    uCoast: { value: clearIslandSky(look) ? 1 : 0 },
    uShallow: { value: new THREE.Color(look.waterShallow) },
    uDeep: { value: new THREE.Color(look.waterDeep) },
    uSpec: { value: new THREE.Color(look.waterSpec) },
    uSkyHorizon: { value: new THREE.Color(look.skyHorizon) },
    uFogCol: { value: new THREE.Color(look.fog) },
    uFogDen: { value: look.fogDensity },
    tNoise: { value: getSharedMicroNoiseTex() },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform float uTime;
      uniform float uLiquidMode;
      varying vec3 vWPos;
      varying float vWave;
      void main() {
        vec3 p = position;
        float speed = uLiquidMode > 0.5 && uLiquidMode < 1.5 ? 0.55 : 1.0;
        vec2 xz = p.xz + modelMatrix[3].xz;
        float w1 = sin(dot(xz, vec2(0.34, 0.18)) + uTime * 1.5 * speed) * 0.12;
        float w2 = cos(dot(xz, vec2(0.19, 0.40)) - uTime * 1.1 * speed) * 0.09;
        float w3 = sin((xz.x + xz.y) * 0.58 + uTime * 2.1 * speed) * 0.04;
        float mask = smoothstep(0.4, 8.0, abs(xz.y));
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
      uniform float uLiquidMode;
      uniform vec3 uShallow, uDeep, uSpec, uSkyHorizon, uFogCol;
      uniform float uFogDen, uCoast;
      uniform sampler2D tNoise;
      varying vec3 vWPos;
      varying float vWave;
      void main() {
        float distZ = clamp((-vWPos.z + 2.0) / 80.0, 0.0, 1.0);
        vec3 col;
        float alpha = 0.90;

        if (uLiquidMode > 0.5 && uLiquidMode < 1.5) {
          // 赤火熔渊专属：流动龟裂冷却玄武岩壳 + 炽金翻涌熔岩流脉（彻底告别单调纯平橙色！）
          vec2 uv1 = vWPos.xz * 0.045 + vec2(uTime * 0.018, -uTime * 0.012);
          vec2 uv2 = vWPos.xz * 0.085 + vec2(-uTime * 0.014, uTime * 0.020);
          float n1 = texture2D(tNoise, uv1).r;
          float n2 = texture2D(tNoise, uv2).g;
          float crust = smoothstep(0.46, 0.68, n1 * 0.62 + n2 * 0.38);
          float v0 = clamp(1.0 - abs((n1 * 0.55 + n2 * 0.45) * 2.0 - 1.0), 0.0, 1.0);
          float v2 = v0 * v0;
          float vein = v2 * v2;
          float pulse = 0.86 + 0.14 * sin(uTime * 2.4 + vWPos.x * 0.4 + n1 * 6.0);
          vec3 crustCol = mix(vec3(0.16, 0.05, 0.08), vec3(0.32, 0.09, 0.10), n2);
          vec3 lavaCol = mix(vec3(0.88, 0.22, 0.05), vec3(1.18, 0.58, 0.14), vein) * pulse;
          col = mix(lavaCol, crustCol, crust * (0.64 + 0.20 * distZ));
          col += uSpec * (vein * vein) * 0.42 * (1.0 - distZ * 0.5);
          alpha = 0.97;
        } else {
          // 清透碧海 / 绿洲泉 / 极地冰海
          // 与位移同相位的水面斜率，叠加低幅短波，避免远海出现整片条纹。
          vec2 xz = vWPos.xz;
          vec2 k1 = vec2(0.34, 0.18), k2 = vec2(0.19, 0.40);
          vec2 slope = k1 * (0.12 * cos(dot(xz, k1) + uTime * 1.5))
                     - k2 * (0.09 * sin(dot(xz, k2) - uTime * 1.1))
                     + vec2(0.0232 * cos((xz.x + xz.y) * 0.58 + uTime * 2.1));
          slope *= 0.25 + 0.75 * smoothstep(0.4, 8.0, abs(xz.y));
          vec4 rippleMap = texture2D(tNoise, xz * vec2(0.025, 0.073) + uTime * vec2(0.009, -0.026));
          vec2 ripple = rippleMap.ba - 0.5;
          slope += ripple * 0.20;
          vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));

          vec3 base = mix(uShallow, uDeep, smoothstep(0.0, 0.86, distZ));

          // 极地冰海专属：海面缓慢飘浮的晶莹碎冰流光斑
          if (uLiquidMode > 1.5) {
            vec2 iUv = vWPos.xz * 0.055 + vec2(uTime * 0.008, 0.0);
            float iceN = texture2D(tNoise, iUv).r * 0.65 + texture2D(tNoise, iUv * 2.1).g * 0.35;
            float slush = smoothstep(0.66, 0.78, iceN) * (1.0 - distZ * 0.35);
            base = mix(base, vec3(0.80, 0.95, 1.0), slush * 0.52);
          }

          vec3 lightDir = normalize(vec3(-0.16, 0.35, -0.94));
          vec3 viewDir = normalize(cameraPosition - vWPos);
          float ndv = clamp(dot(n, viewDir), 0.0, 1.0);
          float f1 = 1.0 - ndv;
          float f2 = f1 * f1;
          float fresnel = 0.04 + 0.96 * (f2 * f2);

          vec3 halfV = normalize(lightDir + viewDir);
          float ndh = clamp(dot(n, halfV), 0.0, 1.0);
          float h2 = ndh * ndh; float h4 = h2 * h2; float h8 = h4 * h4;
          float h16 = h8 * h8; float h32 = h16 * h16; float h64 = h32 * h32;
          float specTight = smoothstep(0.65, 0.98, h64 * h64) * 0.46;
          float specBroad = (h16 * h4) * 0.065;
          float sss = clamp(vWave * 2.8 + 0.25, 0.0, 1.0) * (1.0 - distZ * 0.65) * 0.18;

          col = mix(base + uShallow * sss, uSkyHorizon, fresnel * 0.16);
          col += uSpec * (specTight + specBroad) * (1.0 - 0.75 * distZ);
          col = mix(col, uFogCol, smoothstep(0.58, 1.0, distZ) * 0.45);
          // 已有水纹的低频通道作浅滩透光，沿小波峰带出断续反光，不增加采样。
          float bank = 1.0 - smoothstep(0.2, 0.95, distZ);
          float crest = smoothstep(0.745, 0.88, rippleMap.g + ripple.y * 0.28);
          col *= 1.0 + uCoast * (0.14 + bank * (rippleMap.r - 0.5) * 0.30);
          col += uCoast * uSpec * bank * crest * 0.82;
        }

        float camDist = length(cameraPosition - vWPos);
        float fogF = 1.0 - exp(-uFogDen * uFogDen * camDist * camDist * 0.55);
        col = mix(col, uFogCol, clamp(fogF, 0.0, 0.85));

        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, waterY, -28);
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

  // 1. 灯光组：4:1 侧顶雕刻暖阳投影 + 克制天光半球光 + 立体逆光勾边
  const hemi = new THREE.HemisphereLight(initLook.hemiSky, initLook.hemiGround, 0.68);
  root.add(hemi);

  const sun = new THREE.DirectionalLight(initLook.sunColor, initLook.sunIntensity * 1.12);
  sun.castShadow = true;
  const mapSz = PERF.spec.shadowMapSize;
  sun.shadow.mapSize.set(mapSz, mapSz);
  Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 18, bottom: -16, near: 1, far: 105 });
  sun.shadow.bias = -0.00035;
  sun.shadow.normalBias = 0.012;
  sun.shadow.radius = PERF.spec.shadowSoft ? 3.2 : 1.5;
  sun.position.set(-18, 26, 14);
  root.add(sun);
  root.add(sun.target);

  const fill = new THREE.DirectionalLight(initLook.fillColor, 0.14);
  fill.position.set(14, 9, 16);
  root.add(fill);

  const rimBack = new THREE.DirectionalLight(initLook.rimColor, 0.88);
  rimBack.position.set(12, 18, -18);
  root.add(rimBack);

  // 2. 大气渐变 + 动态极光天穹背景
  const skyBg = buildSkyBackdrop(initLook);
  root.add(skyBg.mesh);

  // 3. 地形切面、凹陷洞窟背墙与岛面可摧毁软陶生态容器
  const terrainGroup = new THREE.Group();
  terrainGroup.name = 'terrain_slab';
  root.add(terrainGroup);

  const decorGroup = new THREE.Group();
  decorGroup.name = 'island_decor';
  root.add(decorGroup);

  // 4. 多层动态软陶远景容器
  const vistaHolder = new THREE.Group();
  vistaHolder.name = 'vista';
  root.add(vistaHolder);
  let vistaRig: VistaRig | null = null;
  let decorSpots: DecorSpot[] = [];

  // 5. 三态电影级大海 / 熔岩海 / 冰海 + 前断面透明水幕 + 深海衬底 + 贴岸柔滑白浪花
  const ocean = createOceanMesh(initLook, sim.waterY);
  const water = ocean.mesh;
  root.add(water);

  const cutGeo = new THREE.PlaneGeometry(340, 26);
  cutGeo.translate(0, -13, 0);
  const cutMat = new THREE.MeshBasicMaterial({
    color: initLook.waterCut,
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
  });
  const waterCut = new THREE.Mesh(cutGeo, cutMat);
  waterCut.position.set(0, sim.waterY, 1.0);
  waterCut.renderOrder = 5;
  root.add(waterCut);

  const deepGeo = new THREE.PlaneGeometry(360, 150);
  deepGeo.rotateX(-Math.PI / 2);
  const deepMat = new THREE.MeshBasicMaterial({ color: initLook.waterDeep });
  const deepFloor = new THREE.Mesh(deepGeo, deepMat);
  deepFloor.position.set(0, -5.8, -28);
  root.add(deepFloor);

  // 贴岸柔滑白浪花泡泡带（6 边平片 CircleGeometry + GPU 顶点脉动：比 8 边圆柱省 81% 面数 + 0 每帧 CPU 循环与 49KB 矩阵上传！）
  const MAX_FOAM = 768;
  const foamUnitGeo = new THREE.CircleGeometry(CELL * 0.80, 6);
  foamUnitGeo.rotateX(-Math.PI / 2);
  const foamPhases = new Float32Array(MAX_FOAM);
  const foamPhaseAttr = new THREE.InstancedBufferAttribute(foamPhases, 1);
  foamUnitGeo.setAttribute('aPhase', foamPhaseAttr);
  const foamUniforms = {
    uTime: { value: 0 },
    uColor: { value: new THREE.Color(initLook.foam) },
  };
  const foamMat = new THREE.ShaderMaterial({
    uniforms: foamUniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute float aPhase;
      uniform float uTime;
      void main() {
        float pulse = 0.86 + 0.18 * sin(uTime * 2.8 + aPhase);
        vec3 p = vec3(position.x * pulse, position.y, position.z * pulse);
        vec4 mv = vec4(p, 1.0);
        #ifdef USE_INSTANCING
          mv = instanceMatrix * mv;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * mv;
      }
    `,
    fragmentShader: `
      precision mediump float;
      uniform vec3 uColor;
      void main() {
        gl_FragColor = vec4(uColor, 0.72);
      }
    `,
  });
  const foamMesh = new THREE.InstancedMesh(foamUnitGeo, foamMat, MAX_FOAM);
  foamMesh.count = 0;
  foamMesh.position.y = sim.waterY + 0.03;
  foamMesh.renderOrder = 6;
  foamMesh.frustumCulled = false;
  root.add(foamMesh);

  let lastFoamWaterRow = -999;

  // 6. 四大玩法实物道具容器（优先使用 Blender 5.2 精雕软陶道具 + 48 射线 BVH AO！）
  const propsGroup = new THREE.Group();
  propsGroup.name = 'arena_props';
  root.add(propsGroup);

  const ownGeos: THREE.BufferGeometry[] = [];
  const barrelPart = getDuckovModel('prop:arena_barrel')?.solid;
  const minePart = getDuckovModel('prop:arena_mine')?.solid;
  const healPart = getDuckovModel('prop:arena_crate_heal')?.solid;
  const ammoPart = getDuckovModel('prop:arena_crate_ammo')?.solid;

  const barrelGeo = barrelPart ? barrelPart.geo : (() => { const g = makeFallbackBarrelGeo(); ownGeos.push(g); return g; })();
  const mineBaseGeo = minePart ? minePart.geo : (() => { const g = makeFallbackMineGeo(); ownGeos.push(g); return g; })();
  const healBoxGeo = healPart ? healPart.geo : (() => { const g = makeFallbackCrateGeo('heal'); ownGeos.push(g); return g; })();
  const ammoBoxGeo = ammoPart ? ammoPart.geo : (() => { const g = makeFallbackCrateGeo('ammo'); ownGeos.push(g); return g; })();
  const mineLampGeo = new THREE.SphereGeometry(0.058, 8, 6);
  const healChuteGeo = makeChuteGeo('heal');
  const ammoChuteGeo = makeChuteGeo('ammo');
  const graveGeo0 = makeGraveGeo(0, 'classic');
  const graveGeo1 = makeGraveGeo(1, 'classic');
  const graveGeoFish = makeGraveGeo(0, 'salted_fish');
  const graveGeoToilet = makeGraveGeo(0, 'gold_toilet');
  const graveGeoCrown = makeGraveGeo(0, 'crown_duck');
  ownGeos.push(mineLampGeo, healChuteGeo, ammoChuteGeo, graveGeo0, graveGeo1, graveGeoFish, graveGeoToilet, graveGeoCrown);

  const MAX_PROPS = 24;
  const barrelMat = barrelPart ? getSoftPropMat() : getLowPolyMat();
  const barrelInst = new THREE.InstancedMesh(barrelGeo, barrelMat, MAX_PROPS);
  barrelInst.count = 0;
  barrelInst.castShadow = true;
  barrelInst.receiveShadow = true;
  barrelInst.frustumCulled = false;
  propsGroup.add(barrelInst);

  const mineMat = minePart ? getSoftPropMat() : getLowPolyMat();
  const mineBaseInst = new THREE.InstancedMesh(mineBaseGeo, mineMat, MAX_PROPS);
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

  // 6.5 v3.0 明牌地面 3D 武器（品质光柱 + 光环 + 悬浮旋转真武器）与 6 大海岛奇观机关 + 高空毒雾带
  const MAX_LOOTS = 20;
  const lootBeamGeo = new THREE.CylinderGeometry(0.24, 0.34, 2.35, 10, 1, true);
  lootBeamGeo.translate(0, 1.18, 0);
  const lootBeamMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.28,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false,
  });
  const lootBeamInst = new THREE.InstancedMesh(lootBeamGeo, lootBeamMat, MAX_LOOTS);
  lootBeamInst.count = 0;
  lootBeamInst.renderOrder = 8;
  lootBeamInst.frustumCulled = false;
  lootBeamInst.setColorAt(0, new THREE.Color(1, 1, 1));
  propsGroup.add(lootBeamInst);

  const lootRingGeo = new THREE.RingGeometry(0.28, 0.48, 16);
  lootRingGeo.rotateX(-Math.PI / 2);
  const lootRingMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false,
  });
  const lootRingInst = new THREE.InstancedMesh(lootRingGeo, lootRingMat, MAX_LOOTS);
  lootRingInst.count = 0;
  lootRingInst.renderOrder = 7;
  lootRingInst.frustumCulled = false;
  lootRingInst.setColorAt(0, new THREE.Color(1, 1, 1));
  propsGroup.add(lootRingInst);

  const lootWeaponPool = new Map<
    number,
    { grp: THREE.Group; key: string }
  >();

  const MAX_GADGETS = 6;
  const gadgetBaseGeo = new THREE.CylinderGeometry(0.42, 0.56, 0.42, 8);
  gadgetBaseGeo.translate(0, 0.21, 0);
  const gadgetBaseMat = new THREE.MeshStandardMaterial({
    color: 0x39485c,
    roughness: 0.38,
    metalness: 0.65,
  });
  const gadgetBaseInst = new THREE.InstancedMesh(gadgetBaseGeo, gadgetBaseMat, MAX_GADGETS);
  gadgetBaseInst.count = 0;
  gadgetBaseInst.castShadow = true;
  gadgetBaseInst.receiveShadow = true;
  gadgetBaseInst.frustumCulled = false;
  propsGroup.add(gadgetBaseInst);

  const gadgetCoreGeo = new THREE.OctahedronGeometry(0.32, 0);
  const gadgetCoreMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    toneMapped: false,
  });
  const gadgetCoreInst = new THREE.InstancedMesh(gadgetCoreGeo, gadgetCoreMat, MAX_GADGETS);
  gadgetCoreInst.count = 0;
  gadgetCoreInst.renderOrder = 9;
  gadgetCoreInst.frustumCulled = false;
  gadgetCoreInst.setColorAt(0, new THREE.Color(1, 1, 1));
  propsGroup.add(gadgetCoreInst);

  const geyserColGeo = new THREE.CylinderGeometry(0.75, 0.42, 11.5, 10, 1, true);
  geyserColGeo.translate(0, 5.75, 0);
  const geyserColMat = new THREE.MeshBasicMaterial({
    color: 0xffb866,
    transparent: true,
    opacity: 0.24,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false,
  });
  const geyserColInst = new THREE.InstancedMesh(geyserColGeo, geyserColMat, MAX_GADGETS);
  geyserColInst.count = 0;
  geyserColInst.renderOrder = 8;
  geyserColInst.frustumCulled = false;
  propsGroup.add(geyserColInst);

  // 高空毒雾压顶幕布（第 3 回合起下压制裁山顶老六，2 极简 Draw Call）
  const toxicCurtainGeo = new THREE.PlaneGeometry(180, 22);
  toxicCurtainGeo.translate(0, 11, 0);
  const toxicCurtainMat = new THREE.MeshBasicMaterial({
    color: 0x4ae052,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const toxicCurtainMesh = new THREE.Mesh(toxicCurtainGeo, toxicCurtainMat);
  toxicCurtainMesh.position.set(0, 40, 1.35);
  toxicCurtainMesh.visible = false;
  toxicCurtainMesh.renderOrder = 10;
  root.add(toxicCurtainMesh);

  const toxicLineGeo = new THREE.PlaneGeometry(180, 0.22);
  const toxicLineMat = new THREE.MeshBasicMaterial({
    color: 0xa8ff54,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    toneMapped: false,
  });
  const toxicLineMesh = new THREE.Mesh(toxicLineGeo, toxicLineMat);
  toxicLineMesh.position.set(0, 40, 1.42);
  toxicLineMesh.visible = false;
  toxicLineMesh.renderOrder = 11;
  root.add(toxicLineMesh);
  ownGeos.push(
    lootBeamGeo,
    lootRingGeo,
    gadgetBaseGeo,
    gadgetCoreGeo,
    geyserColGeo,
    toxicCurtainGeo,
    toxicLineGeo,
  );

  const MAX_SHADOWS = 32;
  const shadowGeo = new THREE.PlaneGeometry(1, 1);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: getContactShadowTex(),
    transparent: true,
    opacity: 0.80,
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
  let curMapId: string | null = null;
  let curSeed = -999999;
  let curLookId: RenderLookId | null = null;
  let lastTerrainRef: Terrain | null = null;
  let lastTerrainVersion = -1;
  let shownWaterY = sim.waterY;

  // 6 主题世界空间微材质地形着色器（复用 perf.ts 128×128 无缝预烘焙微肌理贴图，零额外 DC，ALU 降 80%！）
  const terrainUniforms = {
    uTime: { value: 0 },
    uWaterY: { value: sim.waterY },
    uBiomeIdx: { value: initLook.biomeIndex },
    tMicro: { value: getSharedMicroNoiseTex() },
  };
  const terrainSlabMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.78,
    metalness: 0.02,
    envMapIntensity: 0.46,
  });
  terrainSlabMat.onBeforeCompile = sh => {
    sh.uniforms.uTime = terrainUniforms.uTime;
    sh.uniforms.uWaterY = terrainUniforms.uWaterY;
    sh.uniforms.uBiomeIdx = terrainUniforms.uBiomeIdx;
    sh.uniforms.tMicro = terrainUniforms.tMicro;
    sh.vertexShader =
      'attribute vec2 aPbr;\nvarying vec2 vTerrainPbr;\nvarying vec3 vTWPos;\nvarying vec3 vTWNrm;\n' +
      sh.vertexShader
        .replace(
          '#include <beginnormal_vertex>',
          '#include <beginnormal_vertex>\n vTWNrm = normalize(mat3(modelMatrix) * objectNormal);',
        )
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\n vTerrainPbr = aPbr;\n vTWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;',
        );
    sh.fragmentShader =
      'varying vec2 vTerrainPbr;\nvarying vec3 vTWPos;\nvarying vec3 vTWNrm;\nuniform float uTime;\nuniform float uWaterY;\nuniform float uBiomeIdx;\nuniform sampler2D tMicro;\n' +
      `
// 细腻纤细的水下双频阳光焦散网纹（快速连乘替代 pow()，告别粗糙斑马条！）
float waterCausticFine(vec2 p, float t) {
  float a = sin(p.x * 2.9 + t * 1.45 + sin(p.y * 2.5 - t * 1.15)) * cos(p.y * 3.1 - t * 1.25 + cos(p.x * 2.2 + t * 0.95));
  float b = sin(p.x * 4.7 - t * 1.9 + p.y * 3.0) * cos(p.y * 4.3 + t * 1.65 - p.x * 2.4);
  float ridge = clamp(1.0 - abs(a * 0.58 + b * 0.42), 0.0, 1.0);
  float r2 = ridge * ridge;
  return r2 * r2 * r2 * ridge;
}
` +
      sh.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          vec3 wn = normalize(vTWNrm);
          // 按世界法线的主轴选择投影平面，顶面 XZ、侧壁 YZ、正面 XY。
          // 一次采样取得低频、高频和高度梯度，斜面换轴处衰减以免形成接缝。
          vec3 axis = abs(wn);
          bool useXZ = axis.y >= max(axis.x, axis.z);
          bool useYZ = !useXZ && axis.x > axis.z;
          vec2 terrainUV = useXZ ? vTWPos.xz : (useYZ ? vTWPos.yz : vTWPos.xy);
          float projectionWeight = smoothstep(0.70, 0.86, max(axis.x, max(axis.y, axis.z)));
          vec4 micro = mix(vec4(0.5), texture2D(tMicro, terrainUV * 0.43), projectionWeight);
          float topMask = smoothstep(0.55, 0.85, wn.y);
          float sideMask = 1.0 - topMask;
          float isMagma = step(1.5, uBiomeIdx) * step(uBiomeIdx, 2.5);
          float isRust = step(0.5, uBiomeIdx) * step(uBiomeIdx, 1.5);
          float isGlacier = step(2.5, uBiomeIdx) * step(uBiomeIdx, 3.5);
          float isDesert = step(3.5, uBiomeIdx) * step(uBiomeIdx, 4.5);
          float isSakura = step(4.5, uBiomeIdx);

          // 1) 6 主题专属世界空间岩层/砖砌/铆钉/冰层/风蚀纹
          float strata = sin(vTWPos.y * (isDesert > 0.5 ? 6.8 : 4.8) + micro.r * (isDesert > 0.5 ? 3.2 : 2.1)) * 0.5 + 0.5;
          float cliffVar = mix(0.94, 1.06, strata * 0.48 + micro.g * 0.52);
          float turfVar = mix(0.93, 1.11, micro.r * 0.55 + micro.g * 0.45);
          if (uBiomeIdx < 0.5) {
            float ledge = fract(vTWPos.y * 0.98 + 0.075 * sin(vTWPos.x * 0.86 + vTWPos.y * 0.3));
            float seam = smoothstep(0.75, 0.93, ledge) * (1.0 - smoothstep(0.93, 1.0, ledge));
            float stone = smoothstep(0.02, 0.22, diffuseColor.r - diffuseColor.g);
            cliffVar *= 1.0 + stone * axis.z * (0.05 - 0.115 * seam);
          }

          // 钢板双层压边与铆钉只出现在正面，避免沿台面拉伸。
          if (isRust > 0.5) {
            vec2 pitch = vec2(2.8, 2.1);
            vec2 uv = pitch * (0.5 - abs(fract(vTWPos.xy / pitch) - 0.5));
            float seam = min(uv.x, uv.y);
            float rivet = length(uv - 0.14);
            float plate = smoothstep(0.0, 0.055, seam) * 0.44 - smoothstep(0.055, 0.10, seam) * 0.12;
            cliffVar *= mix(1.0, 0.68 + plate, axis.z);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.28, 0.31, 0.34), (1.0 - smoothstep(0.034, 0.072, rivet)) * axis.z);
          }
          // 樱谷浮岛 / 金沙遗迹：古石砌砖交错缝
          if (isSakura > 0.5 || isDesert > 0.5) {
            float rowB = floor(vTWPos.y * 0.92);
            float bx = fract(vTWPos.x * 0.44 + mod(rowB, 2.0) * 0.5);
            float by = fract(vTWPos.y * 0.92);
            float mortar = max(smoothstep(0.92, 0.98, abs(bx * 2.0 - 1.0)), smoothstep(0.90, 0.98, abs(by * 2.0 - 1.0)));
            cliffVar *= 1.0 - mortar * axis.z * (isSakura > 0.5 ? 0.26 : 0.16);
          }
          // 极光冰峡：透亮蓝冰斜切折射纹理
          if (isGlacier > 0.5) {
            float iceBand = fract(vTWPos.x * 0.27 + vTWPos.y * 0.45 + 0.07 * sin(vTWPos.y * 1.7));
            float vein = smoothstep(0.65, 0.73, iceBand) * (1.0 - smoothstep(0.73, 0.76, iceBand));
            cliffVar = 0.94 + 0.14 * micro.g + vein * axis.z * 0.19;
            diffuseColor.rgb += vec3(0.022, 0.075, 0.10) * vein * axis.z;
          }

          diffuseColor.rgb *= mix(cliffVar, turfVar, topMask);

          // 樱谷顶草散落柔和落樱点缀
          if (isSakura > 0.5 && topMask > 0.45) {
            float petal = smoothstep(0.76, 0.86, micro.r) * topMask;
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.78, 0.88), petal * 0.46);
          }

          // 2) 2.5D 厚度与悬崖底面柔和景深暗角
          float backShadow = 1.0 - smoothstep(-0.88, 0.65, vTWPos.z);
          float underFace = 1.0 - smoothstep(-0.75, 0.15, wn.y);
          float depthDark = clamp(backShadow * 0.25 * sideMask + underFace * 0.32, 0.0, 0.52);
          vec3 shCool = isMagma > 0.5 ? vec3(0.42, 0.24, 0.30) : vec3(0.46, 0.55, 0.74);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * shCool, depthDark);

          // 3) 湿润拍岸带 + 水下清透色吸收
          float hAbove = vTWPos.y - uWaterY;
          float wetBand = (1.0 - smoothstep(0.0, 0.45, hAbove)) * step(-0.25, hAbove);
          diffuseColor.rgb *= mix(1.0, 0.76, wetBand * (1.0 - isMagma * 0.65));
          if (hAbove < 0.0) {
            float subDepth = clamp(-hAbove / 3.4, 0.0, 1.0);
            vec3 subTint = isMagma > 0.5 ? vec3(0.95, 0.32, 0.10) : vec3(0.12, 0.58, 0.76);
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.56 + subTint * 0.28, subDepth * 0.62);
          }
          `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          vec2 gradN = (micro.ba - 0.5) * 2.0;
          vec3 slope = useXZ ? vec3(gradN.x, 0.0, gradN.y)
                             : (useYZ ? vec3(0.0, gradN) : vec3(gradN, 0.0));
          // 世界空间的高度梯度先投到切平面，再转至 Three.js 的观察空间。
          vec3 viewSlope = mat3(viewMatrix) * (slope - wn * dot(wn, slope));
          normal = normalize(normal - viewSlope * (sideMask * 0.11 + 0.045) * (1.0 - 0.58 * isGlacier));`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          float rNoise = (micro.g - 0.5) * 0.14;
          float rWet = 1.0 - smoothstep(-0.1, 0.44, hAbove);
          float baseR = clamp(vTerrainPbr.x + rNoise, 0.12, 0.96);
          roughnessFactor = mix(baseR, min(baseR, 0.18), rWet * (1.0 - isMagma * 0.7));`,
        )
        .replace(
          '#include <metalnessmap_fragment>',
          `#include <metalnessmap_fragment>
          metalnessFactor = vTerrainPbr.y;`,
        )
        .replace(
          '#include <opaque_fragment>',
          `{
            float hAboveC = vTWPos.y - uWaterY;
            float isMC = step(1.5, uBiomeIdx) * step(uBiomeIdx, 2.5);
            if (isMC < 0.5) {
              if (hAboveC < 1.8) {
                float caust = waterCausticFine(vTWPos.xy + vec2(vTWPos.z * 0.65, 0.0), uTime);
                float subMask = (1.0 - smoothstep(-0.22, 0.10, hAboveC)) * exp(max(hAboveC, -4.0) * 0.52);
                float bounceMask = smoothstep(-0.04, 0.16, hAboveC) * exp(-max(0.0, hAboveC) * 1.45);
                outgoingLight += vec3(0.42, 0.95, 1.0) * caust * (subMask * 0.62 + bounceMask * 0.24);
              }
            } else {
              float lavaGlow = exp(-max(0.0, hAboveC + 0.2) * 0.64) * (0.78 + 0.22 * sin(uTime * 3.1 + vTWPos.x * 1.4));
              float downBoost = clamp(-normalize(vTWNrm).y * 0.5 + 0.65, 0.2, 1.0);
              outgoingLight += vec3(1.25, 0.38, 0.08) * lavaGlow * downBoost * 0.46;
            }
          }
          #include <opaque_fragment>`,
        );
  };
  terrainSlabMat.customProgramCacheKey = () => 'worm_diorama_terrain_v5';

  function applyBiomeTheme(terrain: Terrain, force = false) {
    applyBiomePbrEnv(scene, terrain.biome);
    const activeLookId = RENDER_LOOK.id;
    if (
      !force &&
      curBiome === terrain.biome &&
      curMapId === terrain.mapId &&
      curSeed === terrain.seed &&
      curLookId === activeLookId
    ) {
      return;
    }
    curBiome = terrain.biome;
    curMapId = terrain.mapId;
    curSeed = terrain.seed;
    curLookId = activeLookId;
    const look = resolveBiomeLook(terrain.biome);
    const ap = getRenderLookPreset().arena;

    scene.background = new THREE.Color(look.skyMid);
    scene.fog = new THREE.FogExp2(look.fog, look.fogDensity);
    hemi.color.setHex(look.hemiSky);
    hemi.groundColor.setHex(look.hemiGround);
    hemi.intensity = ap.hemiMul * (clearIslandSky(look) ? 1.45 : 1);
    sun.color.setHex(look.sunColor);
    sun.intensity = look.sunIntensity * ap.sunMul;
    fill.color.setHex(look.fillColor);
    fill.intensity = ap.fillMul * (clearIslandSky(look) ? 1.6 : 1);
    rimBack.color.setHex(look.rimColor);
    rimBack.intensity = ap.rimMul;
    setRim(look.rimColor, 0.34);

    skyBg.setLook(look);
    ocean.uniforms.uLiquidMode.value = look.liquidMode;
    ocean.uniforms.uCoast.value = clearIslandSky(look) ? 1 : 0;
    ocean.uniforms.uShallow.value.setHex(look.waterShallow);
    ocean.uniforms.uDeep.value.setHex(look.waterDeep);
    ocean.uniforms.uSpec.value.setHex(look.waterSpec);
    ocean.uniforms.uSkyHorizon.value.setHex(look.skyHorizon);
    ocean.uniforms.uFogCol.value.setHex(look.fog);
    ocean.uniforms.uFogDen.value = look.fogDensity;

    terrainUniforms.uBiomeIdx.value = look.biomeIndex;
    if (look.tuftBot !== undefined && look.tuftTop !== undefined) {
      GRASS_UNIFORMS.uBotCol.value.setHex(look.tuftBot);
      GRASS_UNIFORMS.uTopCol.value.setHex(look.tuftTop);
    }

    cutMat.color.setHex(look.waterCut);
    cutMat.opacity = look.liquidMode === 1 ? 0.52 : 0.26;
    deepMat.color.setHex(look.waterDeep);
    foamUniforms.uColor.value.setHex(look.foam);

    // 重建多层动态软陶远景
    if (vistaRig) {
      vistaHolder.remove(vistaRig.group);
      vistaRig.dispose();
      vistaRig = null;
    }
    vistaRig = buildRichVista(terrain, sim.waterY);
    vistaHolder.add(vistaRig.group);

    // 初始化当前岛礁的地表生态锚点
    decorSpots = generateDecorSpots(terrain, sim.waterY);
    if (terrain.biome === 'meadow') {
      // 开局为每名角色留出干净的轮廓，之后挖坑重建时不跟着角色移动。
      decorSpots = decorSpots.filter(sp => !sim.worms.some(w => Math.abs(w.x - sp.x) < 1.6 && Math.abs(w.y - sp.y) < 2));
    }
  }

  function refreshLook(curSim: Sim) {
    applyBiomeTheme(curSim.terrain, true);
    rebuildTerrain(curSim.terrain);
  }

  function applyQuality() {
    const sz = PERF.spec.shadowMapSize;
    if (sun.shadow.mapSize.x !== sz) {
      sun.shadow.mapSize.set(sz, sz);
      sun.shadow.dispose();
      sun.shadow.map = null;
      sun.shadow.mapPass = null;
    }
    sun.shadow.radius = PERF.spec.shadowSoft ? 3.2 : 1.5;
    const curParams = (water.geometry as THREE.PlaneGeometry).parameters;
    if (curParams && (curParams.widthSegments !== PERF.spec.oceanSegX || curParams.heightSegments !== PERF.spec.oceanSegY)) {
      const nextGeo = new THREE.PlaneGeometry(360, 140, PERF.spec.oceanSegX, PERF.spec.oceanSegY);
      nextGeo.rotateX(-Math.PI / 2);
      water.geometry.dispose();
      water.geometry = nextGeo;
    }
    if (lastTerrainRef) {
      clearArenaGroup(decorGroup);
      buildIslandDecorMeshes(lastTerrainRef, decorSpots, decorGroup);
    }
  }

  const _foamM4 = new THREE.Matrix4();
  function rebuildFoamBand(terrain: Terrain, waterY: number) {
    const { gw, gh, halfW } = terrain;
    const wy = Math.max(0, Math.min(gh - 1, Math.floor(waterY / CELL)));
    lastFoamWaterRow = wy;
    let count = 0;
    const solidAt = (gx: number, gy: number) => gx >= 0 && gx < gw && gy >= 0 && gy < gh && terrain.at(gx, gy) > 0;
    const pushFoam = (fx: number, fz: number, ph: number) => {
      if (count >= MAX_FOAM) return;
      _foamM4.makeTranslation(fx, 0, fz);
      foamMesh.setMatrixAt(count, _foamM4);
      foamPhases[count] = ph;
      count++;
    };

    for (let gx = 0; gx < gw; gx++) {
      const hitWater = solidAt(gx, wy) || (wy > 0 && solidAt(gx, wy - 1));
      if (!hitWater) continue;
      const wx = -halfW + (gx + 0.5) * CELL;
      pushFoam(wx, 0.96, gx * 0.37);
      pushFoam(wx, -0.96, gx * 0.37 + 1.5);

      const leftAir = !solidAt(gx - 1, wy) && !(wy > 0 && solidAt(gx - 1, wy - 1));
      const rightAir = !solidAt(gx + 1, wy) && !(wy > 0 && solidAt(gx + 1, wy - 1));
      if (leftAir && gx > 0) {
        const lx = -halfW + (gx - 0.5) * CELL;
        for (let vz = -2; vz <= 2; vz++) {
          pushFoam(lx, vz * CELL, gx * 0.5 + vz);
        }
      }
      if (rightAir && gx < gw - 1) {
        const rx = -halfW + (gx + 1.5) * CELL;
        for (let vz = -2; vz <= 2; vz++) {
          pushFoam(rx, vz * CELL, gx * 0.5 + vz);
        }
      }
    }
    foamMesh.count = count;
    foamMesh.visible = count > 0;
    if (count > 0) {
      foamMesh.instanceMatrix.needsUpdate = true;
      foamPhaseAttr.needsUpdate = true;
    }
  }

  function rebuildTerrain(terrain: Terrain) {
    applyBiomeTheme(terrain);
    lastTerrainRef = terrain;
    lastTerrainVersion = terrain.version;

    clearArenaGroup(terrainGroup);
    clearArenaGroup(decorGroup);

    const look = resolveBiomeLook(terrain.biome);
    const mesh = buildExtrudedSdfTerrainMesh(terrain, look, terrainSlabMat);
    terrainGroup.add(mesh);

    const bwMesh = buildBackwallMesh(terrain, look, terrainSlabMat);
    if (bwMesh) terrainGroup.add(bwMesh);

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

    skyBg.uniforms.uTime.value = time;
    skyBg.mesh.position.set(camX * 0.88, 16 + (camY - 10) * 0.65, -96);

    // 1. 太阳投影框跟随相机视野（适配大小与宽幅/高耸地图）
    const sCam = sun.shadow.camera as THREE.OrthographicCamera;
    const isWide = camera.position.z > 34;
    const wantHX = isWide ? Math.min(38, curSim.terrain.halfW + 4) : 16;
    const wantHY = isWide ? Math.min(24, curSim.terrain.worldH * 0.65) : 12;
    if (Math.abs(sCam.right - wantHX) > 0.5 || Math.abs(sCam.top - wantHY) > 0.5) {
      sCam.left = -wantHX;
      sCam.right = wantHX;
      sCam.top = wantHY;
      sCam.bottom = -wantHY;
      sCam.updateProjectionMatrix();
    }
    const step = ((sCam.right - sCam.left) / sun.shadow.mapSize.x) * 2;
    const sx = Math.round(camX / step) * step;
    const sy = Math.round(camY / step) * step;
    sun.position.set(sx - 13, sy + 24, 21);
    sun.target.position.set(sx, sy, 0);
    sun.target.updateMatrixWorld();

    // 2. 动态远景：随风奶油云、风车/涡轮/探照灯旋转、帆船拖船起伏、海鸥扇翅盘旋、热气球/浮石缓飘
    if (vistaRig) {
      const windSpd = 0.55 + curSim.wind * 0.85;
      const wrapW = vistaRig.cloudWrapW;
      const cx = (((time * windSpd) % wrapW) + wrapW) % wrapW;
      vistaRig.clouds.position.x = cx - wrapW * 0.5;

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
        fl.obj.position.x = fl.baseX + Math.sin(time * 0.22 + fl.ph) * fl.ampX;
        fl.obj.position.y = fl.baseY + Math.sin(time * 1.05 + fl.ph) * fl.ampY;
        if (fl.spinY) fl.obj.rotation.y = time * fl.spinY + fl.ph;
      }
    }

    // 3. 液面升降、6 主题微材质/草丛风动 Uniforms 与贴岸浪花脉动
    shownWaterY += (curSim.waterY - shownWaterY) * 0.18;
    ocean.uniforms.uTime.value = time;
    terrainUniforms.uTime.value = time;
    terrainUniforms.uWaterY.value = shownWaterY;
    GRASS_UNIFORMS.uTime.value = time;
    GRASS_UNIFORMS.uWind.value = curSim.wind;
    water.position.y = shownWaterY;
    waterCut.position.y = shownWaterY;

    const curWaterRow = Math.max(0, Math.min(curSim.terrain.gh - 1, Math.floor(shownWaterY / CELL)));
    if (curWaterRow !== lastFoamWaterRow) {
      rebuildFoamBand(curSim.terrain, shownWaterY);
    }
    foamMesh.position.y = shownWaterY + 0.03;
    foamUniforms.uTime.value = time;

    // 4. 同步软陶警示油桶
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

    // 5. 同步软陶感应地雷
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

      _pos.set(m.x, m.y + hop + 0.21, 0.04);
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

    // 6. 同步软陶补给箱 + 拱顶降落伞
    const seenCrates = new Set<number>();
    for (const c of curSim.crates) {
      seenCrates.add(c.id);
      let entry = cratePool.get(c.id);
      if (!entry || entry.kind !== c.kind) {
        if (entry) propsGroup.remove(entry.grp);
        const grp = new THREE.Group();
        const isSoft = c.kind === 'heal' ? !!healPart : !!ammoPart;
        const box = new THREE.Mesh(
          c.kind === 'heal' ? healBoxGeo : ammoBoxGeo,
          isSoft ? getSoftPropMat() : getLowPolyMat(),
        );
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

    // 7. 同步阵亡石碑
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

    // 7.5 同步 v3.0 明牌地面 3D 武器（品质光柱 + 光环 + 悬浮旋转模型）
    let lCount = 0;
    const seenLoots = new Set<number>();
    for (const l of curSim.groundLoots) {
      if (!l.alive || lCount >= MAX_LOOTS) continue;
      seenLoots.add(l.id);
      const tc = LOOT_TIER_COLORS[l.tier];
      _col.setHex(tc.num);
      const pulse = 0.88 + Math.sin(time * 4.2 + l.id * 1.3) * 0.14;
      _quat.identity();
      _pos.set(l.x, l.y + 0.04, 0.06);
      _scl.set(pulse, 0.92 + Math.sin(time * 3.1 + l.id) * 0.12, pulse);
      _m4.compose(_pos, _quat, _scl);
      lootBeamInst.setMatrixAt(lCount, _m4);
      lootBeamInst.setColorAt(lCount, _col);

      _scl.set(pulse * 1.05, 1, pulse * 1.05);
      _m4.compose(_pos, _quat, _scl);
      lootRingInst.setMatrixAt(lCount, _m4);
      lootRingInst.setColorAt(lCount, _col);
      lCount++;

      const key = l.kind === 'heal' ? 'heal' : (l.weapon ?? 'bazooka');
      let wEntry = lootWeaponPool.get(l.id);
      if (!wEntry || wEntry.key !== key) {
        if (wEntry) propsGroup.remove(wEntry.grp);
        const grp = new THREE.Group();
        if (l.kind === 'heal') {
          const box = new THREE.Mesh(healBoxGeo, healPart ? getSoftPropMat() : getLowPolyMat());
          box.scale.setScalar(0.75);
          grp.add(box);
        } else {
          const wm = buildWeaponMesh((l.weapon ?? 'bazooka') as WeaponId);
          wm.traverse((o) => {
            if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = false;
          });
          wm.scale.setScalar(0.82);
          grp.add(wm);
        }
        lootWeaponPool.set(l.id, (wEntry = { grp, key }));
        propsGroup.add(grp);
      }
      wEntry.grp.visible = true;
      wEntry.grp.position.set(l.x, l.y + 0.72 + Math.sin(time * 3.4 + l.id * 0.9) * 0.14, 0.12);
      wEntry.grp.rotation.set(0.14, time * 2.1 + l.id, Math.sin(time * 2.2 + l.id) * 0.08);
    }
    lootBeamInst.count = lCount;
    lootBeamInst.visible = lCount > 0;
    lootRingInst.count = lCount;
    lootRingInst.visible = lCount > 0;
    if (lCount > 0) {
      lootBeamInst.instanceMatrix.needsUpdate = true;
      lootRingInst.instanceMatrix.needsUpdate = true;
      if (lootBeamInst.instanceColor) lootBeamInst.instanceColor.needsUpdate = true;
      if (lootRingInst.instanceColor) lootRingInst.instanceColor.needsUpdate = true;
    }
    for (const [id, entry] of lootWeaponPool) {
      if (!seenLoots.has(id)) {
        propsGroup.remove(entry.grp);
        lootWeaponPool.delete(id);
      }
    }

    // 7.6 同步 6 大海岛奇观机关（底座 + 发光水晶核心 + 活跃地热升空气柱）
    let gCount = 0;
    let gyCount = 0;
    for (const g of curSim.gadgets) {
      if (gCount >= MAX_GADGETS) break;
      const spec = GADGET_SPECS[g.kind];
      const ready = g.usesLeft > 0 && g.cooldown <= 0;
      _quat.identity();
      _pos.set(g.x, g.y, -0.06);
      _scl.set(1, 1, 1);
      _m4.compose(_pos, _quat, _scl);
      gadgetBaseInst.setMatrixAt(gCount, _m4);

      const spin = ready ? time * 2.8 + g.id : 0.4;
      const bob = ready ? Math.sin(time * 4.5 + g.id) * 0.12 : 0;
      _euler.set(0.25, spin, 0);
      _quat.setFromEuler(_euler);
      _pos.set(g.x, g.y + 0.78 + bob, -0.06);
      const coreScale = ready ? 1.08 + Math.sin(time * 6.0 + g.id) * 0.1 : 0.62;
      _scl.setScalar(coreScale);
      _m4.compose(_pos, _quat, _scl);
      gadgetCoreInst.setMatrixAt(gCount, _m4);
      if (ready) {
        _col.setHex(spec.colorNum);
      } else if (g.activeRounds > 0) {
        _col.setHex(spec.colorNum).multiplyScalar(1.35);
      } else {
        _col.setHex(0x4a5568);
      }
      gadgetCoreInst.setColorAt(gCount, _col);
      gCount++;

      if (g.kind === 'geyser' && g.activeRounds > 0 && gyCount < MAX_GADGETS) {
        _quat.identity();
        _pos.set(g.x, g.y + 0.1, -0.04);
        const wPulse = 0.9 + Math.sin(time * 12 + g.id) * 0.16;
        _scl.set(wPulse, 1, wPulse);
        _m4.compose(_pos, _quat, _scl);
        geyserColInst.setMatrixAt(gyCount++, _m4);
      }
    }
    gadgetBaseInst.count = gCount;
    gadgetBaseInst.visible = gCount > 0;
    gadgetCoreInst.count = gCount;
    gadgetCoreInst.visible = gCount > 0;
    geyserColInst.count = gyCount;
    geyserColInst.visible = gyCount > 0;
    if (gCount > 0) {
      gadgetBaseInst.instanceMatrix.needsUpdate = true;
      gadgetCoreInst.instanceMatrix.needsUpdate = true;
      if (gadgetCoreInst.instanceColor) gadgetCoreInst.instanceColor.needsUpdate = true;
    }
    if (gyCount > 0) {
      geyserColInst.instanceMatrix.needsUpdate = true;
    }

    // 7.7 同步第 3 回合起【高空毒雾】压顶云带与预警激光线
    const toxicOn = curSim.ceilingHazardY <= curSim.terrain.worldH + 0.4;
    toxicCurtainMesh.visible = toxicOn;
    toxicLineMesh.visible = toxicOn;
    if (toxicOn) {
      const waveY = curSim.ceilingHazardY + Math.sin(time * 2.4) * 0.12;
      toxicCurtainMesh.position.set(camX * 0.5, waveY, 1.35);
      toxicCurtainMat.opacity = 0.18 + Math.sin(time * 3.1) * 0.04;
      toxicLineMesh.position.set(camX * 0.5, waveY, 1.42);
      toxicLineMat.opacity = 0.65 + Math.sin(time * 6.5) * 0.25;
    }

    // 8. 同步贴地软接触 AO 阴影（单 InstancedMesh = 1 DC）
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
    if (shCount > 0) contactShadowInst.instanceMatrix.needsUpdate = true;
  }

  function dispose() {
    scene.remove(root);
    if (vistaRig) {
      vistaRig.dispose();
      vistaRig = null;
    }
    clearArenaGroup(terrainGroup);
    clearArenaGroup(decorGroup);
    propsGroup.traverse(disposeInstanceBuffers);
    foamMesh.dispose();
    sun.dispose();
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
    mineLampMat.dispose();
    lootBeamMat.dispose();
    lootRingMat.dispose();
    gadgetBaseMat.dispose();
    gadgetCoreMat.dispose();
    geyserColMat.dispose();
    toxicCurtainMat.dispose();
    toxicLineMat.dispose();
    lootWeaponPool.clear();
    for (const g of ownGeos) g.dispose();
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
    applyQuality,
    sync,
    dispose,
  };
}
