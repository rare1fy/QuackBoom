// 2.5D 横版体素切面地形场景、远景剪影礁塔、动态海面与方格白浪花带、四大场地机关道具（油桶/地雷/补给箱降落伞/阵亡墓碑）
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { scene, camera } from '../engine/world';
import { VoxWorld } from '../look/voxkit';
import { toon, setRim } from '../look/toon';
import { CELL, GW, GH, HALF_W, type BiomeId } from '../../core/worm/data';
import { FNX, FNY, FSTEP, type Terrain } from '../../core/worm/terrain';
import type { Sim } from '../../core/worm/sim';

export interface ArenaView {
  root: THREE.Group;
  sun: THREE.DirectionalLight;
  water: THREE.Mesh;
  rebuildTerrain(terrain: Terrain): void;
  sync(sim: Sim, time: number, camX: number, camY: number): void;
  dispose(): void;
}

// ================================================================ 三大地貌主题高颜值调色板

interface BiomeLook {
  sky: number;
  fog: number;
  fogDensity: number;
  hemiSky: number;
  hemiGround: number;
  sunColor: number;
  sunIntensity: number;
  fillColor: number;
  rimColor: number;
  // 地形四级水平色带（横平竖直大块体，绝无逐格噪点）
  capTop: number;
  capRim: number;
  midBands: [number, number, number];
  pillarAccent?: number;
  deepBands: [number, number];
  magmaVein?: number;
  // 海水与浪花
  waterTop: number;
  waterCut: number;
  waterDeep: number;
  foam: number;
  // 远景剪影与积云
  vistaMain: number;
  vistaCap: number;
  vistaAccent: number;
  cloud: number;
}

const BIOME_LOOKS: Record<BiomeId, BiomeLook> = {
  meadow: {
    sky: 0x8ccbe9,
    fog: 0x9cd4ee,
    fogDensity: 0.0048,
    hemiSky: 0xd6efff,
    hemiGround: 0x6b5b43,
    sunColor: 0xfff2da,
    sunIntensity: 2.35,
    fillColor: 0x8ec2ff,
    rimColor: 0xa8d4ff,
    capTop: 0x68bf48,
    capRim: 0x4ca036,
    midBands: [0xa9764a, 0x926139, 0x7c4f2d],
    deepBands: [0x545b6a, 0x434957],
    waterTop: 0x22a2c8,
    waterCut: 0x1a82a8,
    waterDeep: 0x124e6c,
    foam: 0xf4fcff,
    vistaMain: 0x678399,
    vistaCap: 0x5da35c,
    vistaAccent: 0x7a96ab,
    cloud: 0xf8fcff,
  },
  rust: {
    sky: 0x90b8cc,
    fog: 0x9ec2d4,
    fogDensity: 0.0052,
    hemiSky: 0xd4e6f2,
    hemiGround: 0x594a42,
    sunColor: 0xffeed2,
    sunIntensity: 2.3,
    fillColor: 0x8cb4d8,
    rimColor: 0xaad0ee,
    capTop: 0x8fa1b2,
    capRim: 0x6d7f90,
    midBands: [0xba5d38, 0x9e492a, 0x823b23],
    pillarAccent: 0x566574,
    deepBands: [0x414a56, 0x333b46],
    waterTop: 0x247c8e,
    waterCut: 0x1b6272,
    waterDeep: 0x113f4c,
    foam: 0xe2f5f7,
    vistaMain: 0x5c7282,
    vistaCap: 0x758b9b,
    vistaAccent: 0x9c5a42,
    cloud: 0xf0f6fa,
  },
  magma: {
    sky: 0x694252,
    fog: 0x7a4b58,
    fogDensity: 0.005,
    hemiSky: 0xffd2b8,
    hemiGround: 0x4a262c,
    sunColor: 0xffe0b8,
    sunIntensity: 2.25,
    fillColor: 0xd87a68,
    rimColor: 0xffab78,
    capTop: 0x50465e,
    capRim: 0x3d3449,
    midBands: [0x70464e, 0x5d3840, 0x4c2d35],
    deepBands: [0x3b262d, 0x2e1d23],
    magmaVein: 0xf06224,
    waterTop: 0xe8581e,
    waterCut: 0xc83e14,
    waterDeep: 0x7a1c0a,
    foam: 0xffca4b,
    vistaMain: 0x4a313c,
    vistaCap: 0x5b3d49,
    vistaAccent: 0xe25822,
    cloud: 0xe8b4a6,
  },
};

// ================================================================ 实物道具合并几何体构建辅助

type BoxPart = [x: number, y: number, z: number, w: number, h: number, d: number, col: number];
const UNIT_CUBE = new THREE.BoxGeometry(1, 1, 1);
const SHADES = [0.92, 0.84, 1.08, 0.66, 1.0, 0.86];

let propSolidMat: THREE.Material | null = null;
function getPropMat() {
  if (!propSolidMat) {
    propSolidMat = toon(0xffffff, { vertexColors: true, rim: 0.3, self: 0.08 });
  }
  return propSolidMat;
}

function buildMergedBoxGeo(parts: BoxPart[]): THREE.BufferGeometry {
  const gs: THREE.BufferGeometry[] = [];
  const c = new THREE.Color();
  for (const [x, y, z, w, h, d, hex] of parts) {
    const g = UNIT_CUBE.index ? UNIT_CUBE.toNonIndexed() : UNIT_CUBE.clone();
    g.scale(w, h, d);
    g.translate(x, y, z);
    const n = g.attributes.position.count;
    const rgb = new Float32Array(n * 3);
    for (let f = 0; f < 6; f++) {
      c.setHex(hex).multiplyScalar(SHADES[f]);
      for (let v = 0; v < 6; v++) {
        const idx = (f * 6 + v) * 3;
        rgb[idx] = c.r;
        rgb[idx + 1] = c.g;
        rgb[idx + 2] = c.b;
      }
    }
    g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    gs.push(g);
  }
  const merged = mergeGeometries(gs, false)!;
  for (const g of gs) g.dispose();
  merged.computeBoundingSphere();
  return merged;
}

// 1. 红黄警示油桶（底面对齐 y = 0，高 0.90m，宽 0.56m）
function makeBarrelGeo(): THREE.BufferGeometry {
  const red = 0xdc382c, yellow = 0xf4c428, iron = 0x2c323b, brass = 0xdba83e;
  return buildMergedBoxGeo([
    // 主十字八角厚桶身（底红 + 中黄警示宽带 + 顶红）
    [0, 0.16, 0, 0.50, 0.28, 0.38, red],
    [0, 0.16, 0, 0.38, 0.28, 0.50, red],
    [0, 0.45, 0, 0.50, 0.30, 0.38, yellow],
    [0, 0.45, 0, 0.38, 0.30, 0.50, yellow],
    [0, 0.74, 0, 0.50, 0.28, 0.38, red],
    [0, 0.74, 0, 0.38, 0.28, 0.50, red],
    // 上中下三道黑铁防撞滚箍
    [0, 0.04, 0, 0.54, 0.07, 0.42, iron],
    [0, 0.04, 0, 0.42, 0.07, 0.54, iron],
    [0, 0.30, 0, 0.54, 0.05, 0.42, iron],
    [0, 0.60, 0, 0.54, 0.05, 0.42, iron],
    [0, 0.86, 0, 0.54, 0.07, 0.42, iron],
    [0, 0.86, 0, 0.42, 0.07, 0.54, iron],
    // 正面危险菱块符号与桶顶黄铜油塞
    [0, 0.45, 0.26, 0.14, 0.14, 0.03, red],
    [0.10, 0.91, 0.06, 0.10, 0.05, 0.10, brass],
  ]);
}

// 2. 军绿感应地雷底座（底面对齐 y = 0，直径 0.50m，中央单独挂闪烁红灯）
function makeMineBaseGeo(): THREE.BufferGeometry {
  const olive = 0x3e5938, oliveTop = 0x52734a, brass = 0xdba83e, iron = 0x2b3038;
  return buildMergedBoxGeo([
    [0, 0.06, 0, 0.48, 0.12, 0.34, olive],
    [0, 0.06, 0, 0.34, 0.12, 0.48, olive],
    [0, 0.14, 0, 0.32, 0.06, 0.32, oliveTop],
    [0, 0.18, 0, 0.16, 0.04, 0.16, iron],
    // 四角黄铜压敏触针
    [-0.19, 0.13, 0.14, 0.06, 0.05, 0.06, brass],
    [0.19, 0.13, 0.14, 0.06, 0.05, 0.06, brass],
    [-0.19, 0.13, -0.14, 0.06, 0.05, 0.06, brass],
    [0.19, 0.13, -0.14, 0.06, 0.05, 0.06, brass],
  ]);
}

// 3. 医疗补给箱与军火补给箱（底面对齐 y = 0，边长约 0.62m）+ 方块布降落伞
function makeCrateBoxGeo(kind: 'heal' | 'ammo'): THREE.BufferGeometry {
  if (kind === 'heal') {
    const white = 0xf2f5f9, steel = 0x9aa6b4, red = 0xe6392e;
    return buildMergedBoxGeo([
      [0, 0.30, 0, 0.58, 0.58, 0.52, white],
      // 四周钢制护角框
      [0, 0.04, 0, 0.62, 0.08, 0.56, steel],
      [0, 0.56, 0, 0.62, 0.08, 0.56, steel],
      [-0.27, 0.30, 0, 0.08, 0.52, 0.56, steel],
      [0.27, 0.30, 0, 0.08, 0.52, 0.56, steel],
      // 正背面立体赤红十字浮雕（纯图形，非文字）
      [0, 0.30, 0.27, 0.28, 0.10, 0.04, red],
      [0, 0.30, 0.27, 0.10, 0.28, 0.04, red],
      [0, 0.30, -0.27, 0.28, 0.10, 0.04, red],
      [0, 0.30, -0.27, 0.10, 0.28, 0.04, red],
    ]);
  }
  const wood = 0x9c6838, woodDark = 0x734923, brass = 0xdca83e, brassBright = 0xf4cb5c;
  return buildMergedBoxGeo([
    [0, 0.30, 0, 0.60, 0.58, 0.52, wood],
    // 木箱横档板条与黄铜包角
    [0, 0.05, 0, 0.64, 0.09, 0.56, woodDark],
    [0, 0.55, 0, 0.64, 0.09, 0.56, woodDark],
    [-0.27, 0.30, 0, 0.09, 0.52, 0.56, woodDark],
    [0.27, 0.30, 0, 0.09, 0.52, 0.56, woodDark],
    [-0.28, 0.55, 0.25, 0.11, 0.11, 0.09, brass],
    [0.28, 0.55, 0.25, 0.11, 0.11, 0.09, brass],
    [-0.28, 0.05, 0.25, 0.11, 0.11, 0.09, brass],
    [0.28, 0.05, 0.25, 0.11, 0.11, 0.09, brass],
    // 正面黄铜炮弹浮雕徽记
    [0, 0.30, 0.27, 0.14, 0.24, 0.04, brassBright],
    [0, 0.44, 0.27, 0.09, 0.08, 0.04, brassBright],
  ]);
}

function makeChuteGeo(kind: 'heal' | 'ammo'): THREE.BufferGeometry {
  const accent = kind === 'heal' ? 0xe84438 : 0xe88a28;
  const cream = 0xf8f4ea;
  const rope = 0x483c32;
  return buildMergedBoxGeo([
    // 阶梯拱顶方块布伞盖（横平竖直三阶宽幅伞面）
    [0, 1.56, 0, 0.54, 0.16, 0.72, cream],
    [-0.40, 1.48, 0, 0.32, 0.16, 0.70, accent],
    [0.40, 1.48, 0, 0.32, 0.16, 0.70, accent],
    [-0.64, 1.36, 0, 0.20, 0.18, 0.66, cream],
    [0.64, 1.36, 0, 0.20, 0.18, 0.66, cream],
    // 四根规整竖斜方绳连向箱顶（分两段直立挂索，无碎锯齿）
    [-0.42, 1.08, 0.20, 0.03, 0.44, 0.03, rope],
    [0.42, 1.08, 0.20, 0.03, 0.44, 0.03, rope],
    [-0.42, 1.08, -0.20, 0.03, 0.44, 0.03, rope],
    [0.42, 1.08, -0.20, 0.03, 0.44, 0.03, rope],
    [-0.28, 0.74, 0.20, 0.30, 0.03, 0.03, rope],
    [0.28, 0.74, 0.20, 0.30, 0.03, 0.03, rope],
    [-0.28, 0.74, -0.20, 0.30, 0.03, 0.03, rope],
    [0.28, 0.74, -0.20, 0.30, 0.03, 0.03, rope],
    [-0.22, 0.65, 0.20, 0.03, 0.18, 0.03, rope],
    [0.22, 0.65, 0.20, 0.03, 0.18, 0.03, rope],
    [-0.22, 0.65, -0.20, 0.03, 0.18, 0.03, rope],
    [0.22, 0.65, -0.20, 0.03, 0.18, 0.03, rope],
  ]);
}

// 4. 阵亡虫的小石碑 + 顶扣队色钢盔（底面对齐 y = 0）
function makeGraveGeo(team: 0 | 1): THREE.BufferGeometry {
  const stone = 0x7c8490, stoneDark = 0x585f6b, stoneLight = 0x9aa2ae;
  const helm = team === 0 ? 0xe44533 : 0x3290e8;
  const helmRim = team === 0 ? 0xa6281c : 0x1d5ca4;
  const brass = 0xf2c858;
  return buildMergedBoxGeo([
    // 阶梯花岗岩基座与方顶石碑
    [0, 0.05, 0, 0.50, 0.10, 0.34, stoneDark],
    [0, 0.13, 0, 0.40, 0.08, 0.28, stone],
    [0, 0.38, 0, 0.32, 0.44, 0.18, stone],
    [0, 0.62, 0, 0.24, 0.08, 0.16, stoneLight],
    // 碑面十字刻饰
    [0, 0.42, 0.10, 0.05, 0.22, 0.03, stoneDark],
    [0, 0.46, 0.10, 0.15, 0.05, 0.03, stoneDark],
    // 碑顶歪扣的队色纪念钢盔
    [0.03, 0.70, 0.01, 0.28, 0.08, 0.26, helmRim],
    [0.03, 0.78, 0.01, 0.24, 0.11, 0.22, helm],
    [0.03, 0.73, 0.14, 0.06, 0.06, 0.03, brass],
  ]);
}

// ================================================================ 远景剪影与积云生成

function buildVistaMeshes(seed: number, biome: BiomeId): { towers: THREE.Mesh; clouds: THREE.Mesh } {
  const look = BIOME_LOOKS[biome] ?? BIOME_LOOKS.meadow;
  const V = new VoxWorld(0.85);

  // 确定性伪随机
  let s = (seed ^ 0x5f3759df) >>> 0;
  const next = () => {
    s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x165667b1) >>> 0;
    return (s >>> 0) / 4294967296;
  };

  // 在 x ∈ [-52, 52]（单位 0.85m 格，即约 ±44m）、z ∈ [-14, -20] 构建 8 座轴对齐矩形远景高塔/礁柱
  const towerXs = [-48, -35, -22, -9, 6, 20, 34, 47];
  for (let i = 0; i < towerXs.length; i++) {
    const cx = towerXs[i] + Math.floor(next() * 4) - 2;
    const cz = -15 - (i % 3) * 2;
    const hw = 2 + Math.floor(next() * 3);
    const h = 10 + Math.floor(next() * 14);

    if (biome === 'rust') {
      // 废坞双立柱龙门架或重钢方塔（全横平竖直！）
      if (i % 2 === 0) {
        V.box(cx - hw - 1, -4, cz, cx - hw, h, cz + 1, look.vistaMain);
        V.box(cx + hw, -4, cz, cx + hw + 1, h, cz + 1, look.vistaMain);
        V.box(cx - hw - 2, h, cz, cx + hw + 2, h + 2, cz + 1, look.vistaCap);
        V.box(cx - 1, h - 2, cz, cx + 1, h - 1, cz + 1, look.vistaAccent);
      } else {
        V.box(cx - hw, -4, cz, cx + hw, h - 3, cz + 1, look.vistaMain);
        V.box(cx - hw - 1, h - 3, cz, cx + hw + 1, h - 1, cz + 1, look.vistaCap);
      }
    } else if (biome === 'magma') {
      // 阶梯平顶黑曜火山方柱 + 水平熔岩腰带
      V.box(cx - hw - 1, -4, cz, cx + hw + 1, Math.floor(h * 0.55), cz + 1, look.vistaMain);
      V.box(cx - hw, Math.floor(h * 0.55), cz, cx + hw, h, cz + 1, look.vistaCap);
      const ly = Math.max(4, Math.floor(h * 0.45));
      V.box(cx - hw, ly, cz + 1, cx + hw, ly, cz + 1, look.vistaAccent, 1);
    } else {
      // 翠顶海蚀方石柱 + 偶发跨海平梁
      V.box(cx - hw, -4, cz, cx + hw, h - 1, cz + 1, look.vistaMain);
      V.box(cx - hw - 1, h - 1, cz, cx + hw + 1, h + 1, cz + 1, look.vistaCap);
      if (i % 3 === 1) {
        V.box(cx + hw + 1, Math.floor(h * 0.65), cz, cx + hw + 8, Math.floor(h * 0.65) + 1, cz + 1, look.vistaAccent);
      }
    }
  }
  const towerMeshes = V.build({ rim: 0.15, self: 0.08, edge: 0.08, glow: 1.5 });
  const towers = towerMeshes[0] ?? new THREE.Mesh();
  for (const m of towerMeshes) {
    m.castShadow = false;
    m.receiveShadow = false;
  }
  if (towerMeshes.length > 1) {
    const grp = new THREE.Mesh();
    grp.geometry = towerMeshes[0].geometry;
    grp.material = towerMeshes[0].material;
    grp.add(towerMeshes[1]);
    return { towers: grp, clouds: buildCloudMesh(look.cloud) };
  }

  return { towers, clouds: buildCloudMesh(look.cloud) };
}

function buildCloudMesh(cloudCol: number): THREE.Mesh {
  const parts: BoxPart[] = [
    [-38, 22, -24, 9.0, 1.6, 2.2, cloudCol],
    [-37, 23.3, -24, 5.2, 1.2, 2.0, cloudCol],
    [-18, 25, -25, 11.5, 1.8, 2.4, cloudCol],
    [-19, 26.5, -25, 6.4, 1.3, 2.0, cloudCol],
    [4, 21.5, -23, 8.2, 1.5, 2.0, cloudCol],
    [5, 22.8, -23, 4.6, 1.1, 1.8, cloudCol],
    [25, 24.5, -25, 10.4, 1.7, 2.2, cloudCol],
    [24, 26.0, -25, 6.0, 1.3, 2.0, cloudCol],
    [44, 22.5, -24, 8.6, 1.5, 2.0, cloudCol],
  ];
  const geo = buildMergedBoxGeo(parts);
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, transparent: true, opacity: 0.78 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

// ================================================================ 2.5D 连续 SDF 立体挤压地形网格（Marching Squares + 圆弧弹坑烧灼层）

function buildExtrudedSdfTerrainMesh(
  terrain: Terrain,
  look: BiomeLook,
  mat: THREE.Material
): THREE.Mesh {
  const Z_HALF = 0.88;
  const CW = FNX - 1;
  const CH = FNY - 1;
  const sdf = terrain.sdf;
  const fmat = terrain.fmat;
  const scorch = terrain.scorch;
  const isMagma = terrain.biome === 'magma';

  const pos: number[] = [];
  const nrm: number[] = [];
  const col: number[] = [];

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

    cTmp.setHex(hex);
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
  };

  const emitPolyFB = (pts: Array<[number, number]>) => {
    const n = pts.length;
    if (n < 3) return;
    const fCols = pts.map(([px, py]) => evalColor(px, py, 0.96, false));
    const bCols = fCols.map(([r, g, b]) => [r * 0.82, g * 0.82, b * 0.82] as [number, number, number]);
    for (let k = 1; k < n - 1; k++) {
      // 正切面 (z = +Z_HALF, 法线 +Z)
      pushVert(pts[0][0], pts[0][1], Z_HALF, 0, 0, 1, fCols[0]);
      pushVert(pts[k][0], pts[k][1], Z_HALF, 0, 0, 1, fCols[k]);
      pushVert(pts[k + 1][0], pts[k + 1][1], Z_HALF, 0, 0, 1, fCols[k + 1]);
      // 背切面 (z = -Z_HALF, 法线 -Z)
      pushVert(pts[0][0], pts[0][1], -Z_HALF, 0, 0, -1, bCols[0]);
      pushVert(pts[k + 1][0], pts[k + 1][1], -Z_HALF, 0, 0, -1, bCols[k + 1]);
      pushVert(pts[k][0], pts[k][1], -Z_HALF, 0, 0, -1, bCols[k]);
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
    // 弹坑弧壁采用平滑连续 SDF 外法线，使圆形碗坑光影圆润顺滑；未炸平直台面保持锐利平面法线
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

    const isTop = fny > 0.65;
    const shA = 0.88 + 0.16 * nyA;
    const shB = 0.88 + 0.16 * nyB;
    const cAF = evalColor(a[0], a[1], shA, isTop);
    const cBF = evalColor(b[0], b[1], shB, isTop);
    const cAB: [number, number, number] = [cAF[0] * 0.9, cAF[1] * 0.9, cAF[2] * 0.9];
    const cBB: [number, number, number] = [cBF[0] * 0.9, cBF[1] * 0.9, cBF[2] * 0.9];

    // 逆时针外向侧壁（F0 -> B0 -> B1 与 F0 -> B1 -> F1，外法线指向 (+dy, -dx, 0)）
    pushVert(a[0], a[1], Z_HALF, nxA, nyA, 0, cAF);
    pushVert(a[0], a[1], -Z_HALF, nxA, nyA, 0, cAB);
    pushVert(b[0], b[1], -Z_HALF, nxB, nyB, 0, cBB);

    pushVert(a[0], a[1], Z_HALF, nxA, nyA, 0, cAF);
    pushVert(b[0], b[1], -Z_HALF, nxB, nyB, 0, cBB);
    pushVert(b[0], b[1], Z_HALF, nxB, nyB, 0, cBF);
  };

  const interp = (va: number, vb: number): number => {
    const denom = va - vb;
    if (Math.abs(denom) < 1e-7) return 0.5;
    const t = va / denom;
    return t < 0.005 ? 0.005 : t > 0.995 ? 0.995 : t;
  };

  // 判断内部满格 (mask === 15) 是否可水平贪心合并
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
    const wx = -HALF_W + (ix + 0.5) * FSTEP;
    const wy = (iy + 0.5) * FSTEP;
    if (m === 1) {
      const topLip = terrain.sampleSdf(wx, wy + 0.24) <= 0 ? 1 : 0;
      return 10 + topLip;
    }
    if (m === 2 && look.pillarAccent) {
      return 20 + (((wx + HALF_W) % 8.4) < 1.4 ? 1 : 0);
    }
    if (m === 3 && look.magmaVein && wy >= 2.1 && wy <= 2.9) {
      return -1;
    }
    return m * 100;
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
          const fc = evalColor(midX, midY, 0.96, false);
          const bc: [number, number, number] = [fc[0] * 0.82, fc[1] * 0.82, fc[2] * 0.82];

          pushVert(rx0, y0, Z_HALF, 0, 0, 1, fc);
          pushVert(rx1, y0, Z_HALF, 0, 0, 1, fc);
          pushVert(rx1, y1, Z_HALF, 0, 0, 1, fc);
          pushVert(rx0, y0, Z_HALF, 0, 0, 1, fc);
          pushVert(rx1, y1, Z_HALF, 0, 0, 1, fc);
          pushVert(rx0, y1, Z_HALF, 0, 0, 1, fc);

          pushVert(rx0, y0, -Z_HALF, 0, 0, -1, bc);
          pushVert(rx1, y1, -Z_HALF, 0, 0, -1, bc);
          pushVert(rx1, y0, -Z_HALF, 0, 0, -1, bc);
          pushVert(rx0, y0, -Z_HALF, 0, 0, -1, bc);
          pushVert(rx0, y1, -Z_HALF, 0, 0, -1, bc);
          pushVert(rx1, y1, -Z_HALF, 0, 0, -1, bc);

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

      // 左右与上下统一固定插值顺序，确保相邻网格共享顶点坐标比特级一致、零裂缝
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
  geo.computeBoundingSphere();

  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = 'sdf_terrain_mesh';
  return mesh;
}

// ================================================================ 主场景构建与同步

export function buildArenaView(sim: Sim): ArenaView {
  const root = new THREE.Group();
  root.name = 'worm_arena';
  scene.add(root);

  // 1. 灯光组：温暖太阳投影光 + 清透半球天光 + 柔和冷补光
  const hemi = new THREE.HemisphereLight(0xd6efff, 0x6b5b43, 1.15);
  root.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff2da, 2.35);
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
  Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 18, bottom: -16, near: 1, far: 85 });
  sun.shadow.bias = -0.0007;
  sun.shadow.normalBias = 0.028;
  sun.position.set(-12, 26, 18);
  root.add(sun);
  root.add(sun.target);

  const fill = new THREE.DirectionalLight(0x8ec2ff, 0.55);
  fill.position.set(14, 8, 16);
  root.add(fill);

  // 2. 地形切面容器（z ∈ [-0.88, +0.88] 对称居中，总厚 1.76m）
  const terrainGroup = new THREE.Group();
  terrainGroup.name = 'terrain_slab';
  terrainGroup.position.set(0, 0, 0);
  root.add(terrainGroup);

  // 3. 远景容器
  const vistaGroup = new THREE.Group();
  vistaGroup.name = 'vista';
  root.add(vistaGroup);
  let cloudMesh: THREE.Mesh | null = null;

  // 4. 动态海面 + 前断面透明水体立面 + 深海衬底 + 贴岸白色方格浪花带
  const waterGeo = new THREE.PlaneGeometry(240, 100);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.MeshBasicMaterial({
    color: 0x22a2c8,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.position.set(0, sim.waterY, -8);
  water.renderOrder = 4;
  root.add(water);

  // 2.5D 横版前景水体切面层（让孤礁入水处有清透的水族箱横截面厚度感）
  const cutGeo = new THREE.PlaneGeometry(240, 24);
  cutGeo.translate(0, -12, 0);
  const cutMat = new THREE.MeshBasicMaterial({
    color: 0x1a82a8,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  const waterCut = new THREE.Mesh(cutGeo, cutMat);
  waterCut.position.set(0, sim.waterY, 0.92);
  waterCut.renderOrder = 5;
  root.add(waterCut);

  const deepGeo = new THREE.PlaneGeometry(260, 120);
  deepGeo.rotateX(-Math.PI / 2);
  const deepMat = new THREE.MeshBasicMaterial({ color: 0x124e6c });
  const deepFloor = new THREE.Mesh(deepGeo, deepMat);
  deepFloor.position.set(0, -5.5, -10);
  root.add(deepFloor);

  // 规整白色方格浪花带（InstancedMesh，仅 1 draw call）
  const MAX_FOAM = 640;
  const foamUnitGeo = new THREE.BoxGeometry(CELL * 0.96, 0.055, CELL * 0.96);
  const foamMat = new THREE.MeshBasicMaterial({
    color: 0xf4fcff,
    transparent: true,
    opacity: 0.84,
    depthWrite: false,
  });
  const foamMesh = new THREE.InstancedMesh(foamUnitGeo, foamMat, MAX_FOAM);
  foamMesh.count = 0;
  foamMesh.renderOrder = 6;
  foamMesh.frustumCulled = false;
  root.add(foamMesh);

  let foamCoords: Array<[number, number, number]> = [];
  let lastFoamWaterRow = -999;

  // 5. 四大实物道具容器与复用几何体缓存
  const propsGroup = new THREE.Group();
  propsGroup.name = 'arena_props';
  root.add(propsGroup);

  const barrelGeo = makeBarrelGeo();
  const mineBaseGeo = makeMineBaseGeo();
  const mineLampGeo = new THREE.BoxGeometry(0.11, 0.09, 0.11);
  const healBoxGeo = makeCrateBoxGeo('heal');
  const ammoBoxGeo = makeCrateBoxGeo('ammo');
  const healChuteGeo = makeChuteGeo('heal');
  const ammoChuteGeo = makeChuteGeo('ammo');
  const graveGeo0 = makeGraveGeo(0);
  const graveGeo1 = makeGraveGeo(1);

  const MAX_PROPS = 16;
  const barrelInst = new THREE.InstancedMesh(barrelGeo, getPropMat(), MAX_PROPS);
  barrelInst.count = 0;
  barrelInst.castShadow = false;
  barrelInst.receiveShadow = true;
  barrelInst.frustumCulled = false;
  propsGroup.add(barrelInst);

  const mineBaseInst = new THREE.InstancedMesh(mineBaseGeo, getPropMat(), MAX_PROPS);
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

  // ---------------------------------------------------------------- 状态跟踪与辅助更新
  let curBiome: BiomeId | null = null;
  let curSeed = -999999;
  let lastTerrainRef: Terrain | null = null;
  let lastTerrainVersion = -1;
  let shownWaterY = sim.waterY;

  function applyBiomeTheme(terrain: Terrain) {
    if (curBiome === terrain.biome && curSeed === terrain.seed) return;
    curBiome = terrain.biome;
    curSeed = terrain.seed;
    const look = BIOME_LOOKS[terrain.biome] ?? BIOME_LOOKS.meadow;

    scene.background = new THREE.Color(look.sky);
    scene.fog = new THREE.FogExp2(look.fog, look.fogDensity);
    hemi.color.setHex(look.hemiSky);
    hemi.groundColor.setHex(look.hemiGround);
    sun.color.setHex(look.sunColor);
    sun.intensity = look.sunIntensity;
    fill.color.setHex(look.fillColor);
    setRim(look.rimColor, 0.42);

    waterMat.color.setHex(look.waterTop);
    cutMat.color.setHex(look.waterCut);
    deepMat.color.setHex(look.waterDeep);
    foamMat.color.setHex(look.foam);

    // 重建远景剪影与方块云
    while (vistaGroup.children.length > 0) {
      const ch = vistaGroup.children[0];
      vistaGroup.remove(ch);
      ch.traverse(o => {
        const m = o as THREE.Mesh;
        if (m.isMesh) m.geometry.dispose();
      });
    }
    const v = buildVistaMeshes(terrain.seed, terrain.biome);
    vistaGroup.add(v.towers, v.clouds);
    cloudMesh = v.clouds;
  }

  function rebuildFoamBand(terrain: Terrain, waterY: number) {
    const wy = Math.max(0, Math.min(GH - 1, Math.floor(waterY / CELL)));
    lastFoamWaterRow = wy;
    foamCoords = [];
    const solidAt = (gx: number, gy: number) => gx >= 0 && gx < GW && gy >= 0 && gy < GH && terrain.at(gx, gy) > 0;

    for (let gx = 0; gx < GW; gx++) {
      const hitWater = solidAt(gx, wy) || (wy > 0 && solidAt(gx, wy - 1));
      if (!hitWater) continue;
      // 跳过完全水下深埋且顶面远高于水面的内部段？不，横版切面前后缘 z = ±0.96 紧贴礁石入水线都有白浪花！
      const wx = -HALF_W + (gx + 0.5) * CELL;
      if (foamCoords.length < MAX_FOAM) foamCoords.push([wx, 0.96, gx * 0.37]);
      if (foamCoords.length < MAX_FOAM) foamCoords.push([wx, -0.96, gx * 0.37 + 1.5]);

      // 左右海岸断口处铺设贴岸横跨切面的方格白浪花带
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

  const terrainSlabMat = toon(0xffffff, { vertexColors: true, rim: 0.26, self: 0.06 });

  function rebuildTerrain(terrain: Terrain) {
    applyBiomeTheme(terrain);
    lastTerrainRef = terrain;
    lastTerrainVersion = terrain.version;

    // 干净释放旧地形几何体
    while (terrainGroup.children.length > 0) {
      const old = terrainGroup.children[0];
      terrainGroup.remove(old);
      old.traverse(o => {
        const m = o as THREE.Mesh;
        if (m.isMesh) m.geometry.dispose();
      });
    }

    const look = BIOME_LOOKS[terrain.biome] ?? BIOME_LOOKS.meadow;
    const mesh = buildExtrudedSdfTerrainMesh(terrain, look, terrainSlabMat);
    terrainGroup.add(mesh);

    rebuildFoamBand(terrain, shownWaterY);
  }

  // 初次构建地形
  rebuildTerrain(sim.terrain);

  const _m4 = new THREE.Matrix4();
  const _pos = new THREE.Vector3();
  const _quat = new THREE.Quaternion();
  const _euler = new THREE.Euler();
  const _scl = new THREE.Vector3();
  const _col = new THREE.Color();

  function sync(curSim: Sim, time: number, camX: number, camY: number) {
    // 若换局或爆炸挖坑版本更新而尚未重建，自动同步重建
    if (curSim.terrain !== lastTerrainRef || curSim.terrain.version !== lastTerrainVersion) {
      rebuildTerrain(curSim.terrain);
    }

    // 1. 太阳投影框跟随相机视野（近景收紧至 ±15m 剔除屏外阴影，远景总览放宽覆盖全岛）
    const sCam = sun.shadow.camera as THREE.OrthographicCamera;
    const isWide = camera.position.z > 34;
    const wantHX = isWide ? 30 : 15;
    const wantHY = isWide ? 18 : 11;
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
    sun.position.set(sx - 12, sy + 24, 18);
    sun.target.position.set(sx, sy, 0);
    sun.target.updateMatrixWorld();

    // 2. 远空方块云缓慢飘移
    if (cloudMesh) {
      cloudMesh.position.x = ((time * 0.35 + 48) % 96) - 48;
    }

    // 3. 海面平滑升降与贴岸白浪花呼吸脉动
    shownWaterY += (curSim.waterY - shownWaterY) * 0.18;
    const bob = Math.sin(time * 1.9) * 0.03;
    const wyWorld = shownWaterY + bob;
    water.position.y = wyWorld;
    waterCut.position.y = wyWorld;

    const curWaterRow = Math.max(0, Math.min(GH - 1, Math.floor(shownWaterY / CELL)));
    if (curWaterRow !== lastFoamWaterRow) {
      rebuildFoamBand(curSim.terrain, shownWaterY);
    }
    for (let i = 0; i < foamCoords.length; i++) {
      const [fx, fz, ph] = foamCoords[i];
      const pulse = 0.88 + 0.14 * Math.sin(time * 2.8 + ph);
      _pos.set(fx, wyWorld + 0.02, fz);
      _scl.set(pulse, 1, pulse);
      _m4.compose(_pos, _quat, _scl);
      foamMesh.setMatrixAt(i, _m4);
    }
    if (foamCoords.length > 0) {
      foamMesh.instanceMatrix.needsUpdate = true;
    }

    // 4. 同步红黄警示油桶（单 InstancedMesh，castShadow = false）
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

    // 5. 同步感应地雷（底座 + 灯珠各 1 个 InstancedMesh，触发时高频红白急闪微跳）
    let mCount = 0;
    _scl.set(1, 1, 1);
    for (const m of curSim.mines) {
      if (!m.alive || mCount >= MAX_PROPS) continue;
      let hop = 0;
      if (m.triggered) {
        if (m.dud) {
          _col.setRGB(0.30, 0.32, 0.36);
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

      _pos.set(m.x, m.y + hop + 0.23, 0.04);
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

    // 6. 同步医疗箱 / 军火补给箱 + 方块布降落伞飘落摆动
    const seenCrates = new Set<number>();
    for (const c of curSim.crates) {
      seenCrates.add(c.id);
      let entry = cratePool.get(c.id);
      if (!entry || entry.kind !== c.kind) {
        if (entry) propsGroup.remove(entry.grp);
        const grp = new THREE.Group();
        const box = new THREE.Mesh(c.kind === 'heal' ? healBoxGeo : ammoBoxGeo, getPropMat());
        box.castShadow = true;
        box.receiveShadow = true;
        const chute = new THREE.Mesh(c.kind === 'heal' ? healChuteGeo : ammoChuteGeo, getPropMat());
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
        entry.grp.rotation.y = c.chute ? Math.sin(time * 1.9 + c.id) * 0.22 : 0;
      }
    }
    for (const [id, entry] of cratePool) {
      if (!seenCrates.has(id)) entry.grp.visible = false;
    }

    // 7. 同步阵亡虫的队色钢盔石碑（换局时若数量减少自动裁剪）
    while (graveList.length > curSim.graves.length) {
      const old = graveList.pop()!;
      propsGroup.remove(old.grp);
    }
    for (let i = 0; i < curSim.graves.length; i++) {
      const g = curSim.graves[i];
      if (i >= graveList.length) {
        const grp = new THREE.Group();
        const mesh = new THREE.Mesh(g.team === 0 ? graveGeo0 : graveGeo1, getPropMat());
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        grp.add(mesh);
        propsGroup.add(grp);
        graveList.push({ grp, spawnT: time });
      }
      const item = graveList[i];
      const age = Math.max(0, time - item.spawnT);
      const pop = age < 0.3 ? Math.min(1.12, (age / 0.22) * 1.12) : 1 + Math.max(0, 0.12 - (age - 0.3) * 0.8);
      item.grp.position.set(g.x, g.y, -0.14);
      item.grp.scale.setScalar(pop);
    }
  }

  function dispose() {
    root.parent?.remove(root);
    terrainGroup.traverse(o => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.geometry.dispose();
    });
    vistaGroup.traverse(o => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.geometry.dispose();
    });
    waterGeo.dispose();
    waterMat.dispose();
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
  }

  return {
    root,
    sun,
    water,
    rebuildTerrain,
    sync,
    dispose,
  };
}
