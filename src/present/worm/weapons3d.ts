// 8 种武器与 6 种飞行炮弹的块状 3D 实物模型：全部采用横平竖直轴对齐块体拼装并合并几何体，单把武器仅 1~2 个 draw call。
// 同时适配虫子手持挂点（原点在握把，+X 为前方朝向，+Y 向上）与 UI 军火箱微缩展示（原点居中，尺寸归一化至约 1.0 单位）。
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { getSharedPbrMat, inferPbrFromColor } from '../look/pbr';
import type { WeaponId } from '../../core/worm/data';
import type { ProjKind } from '../../core/worm/sim';
import { getDuckovModel } from './duckovModels';

/** 单个轴对齐长方体部件：[中心x, 中心y, 中心z, 宽w, 高h, 深d, 颜色hex, 是否自发光glow] */
type Part = [x: number, y: number, z: number, w: number, h: number, d: number, color: number, glow?: boolean];

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
// 六面微色阶（+X, -X, +Y顶亮, -Y底暗, +Z前明, -Z后稳），配合 PBR 法线受光与金属反射更具军工体积感
const FACE_SHADE = [0.95, 0.88, 1.05, 0.74, 1.0, 0.9];

let worldSolidMat: THREE.Material | null = null;
let uiSolidMat: THREE.Material | null = null;
let worldSmoothMat: THREE.Material | null = null;
let uiSmoothMat: THREE.Material | null = null;
let sharedGlowMat: THREE.Material | null = null;

function getSolidMat(ui: boolean): THREE.Material {
  if (ui) {
    if (!uiSolidMat) {
      uiSolidMat = getSharedPbrMat({ envMapIntensity: 1.15, rimStrength: 0.16, boxUvBevel: true });
    }
    return uiSolidMat;
  }
  if (!worldSolidMat) {
    worldSolidMat = getSharedPbrMat({ envMapIntensity: 1.22, rimStrength: 0.24, boxUvBevel: true });
  }
  return worldSolidMat;
}

function getSmoothWeaponMat(ui: boolean): THREE.Material {
  if (ui) {
    if (!uiSmoothMat) {
      uiSmoothMat = getSharedPbrMat({ envMapIntensity: 1.05, rimStrength: 0.20, smoothHero: true });
    }
    return uiSmoothMat;
  }
  if (!worldSmoothMat) {
    worldSmoothMat = getSharedPbrMat({ envMapIntensity: 1.18, rimStrength: 0.28, smoothHero: true });
  }
  return worldSmoothMat;
}

function getGlowMat(): THREE.Material {
  if (!sharedGlowMat) {
    sharedGlowMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  }
  return sharedGlowMat;
}

// ---------------------------------------------------------------- 军工与实物调色板
const P = {
  // 军绿涂装
  oliveDark: 0x354d30,
  olive: 0x486840,
  oliveLight: 0x5e8252,
  // 黄铜五金
  brassDark: 0x9e7122,
  brass: 0xd9a63c,
  brassBright: 0xf4cb5c,
  // 黑铁与炮钢
  ironDark: 0x23272e,
  iron: 0x383f4a,
  steel: 0x788290,
  steelBright: 0xa4b0be,
  // 胡桃木与白蜡木
  walnutDark: 0x4f2f1b,
  walnut: 0x6e4326,
  walnutLight: 0x8c5835,
  ashWood: 0xe6c183,
  ashDark: 0xc89d5c,
  // 警示红 / 炸药红 / 象牙白
  redDark: 0xb82b20,
  red: 0xe43f30,
  redBright: 0xf85c48,
  ivory: 0xf3ecda,
  // 香蕉金黄
  bananaBright: 0xffd82a,
  bananaMid: 0xebb018,
  bananaStem: 0x8fb828,
  bananaTip: 0x52351a,
  // 钴蓝高压罐与镜片
  tankBlueDark: 0x2260ad,
  tankBlue: 0x3685e2,
  tankBlueLight: 0x5cacff,
  lensCyan: 0x6ce2ff,
  // 圣光纯金与翡翠玻璃
  goldPure: 0xffe252,
  goldRich: 0xf0b21a,
  emeraldGlass: 0x2ca868,
  emeraldBright: 0x58d88c,
  woolWhite: 0xf7f5ee,
  woolShadow: 0xd8d2c5,
  // 火花与指示灯
  flameOrange: 0xff8c24,
  flameYellow: 0xfff070,
  flameCyan: 0x5ce8ff,
};

interface BuiltGeo {
  solid: THREE.BufferGeometry | null;
  glow: THREE.BufferGeometry | null;
}

/** 将块体列表合成为实心与发光两份 BufferGeometry；ui 模式下自动居中并归一化尺寸到 ~0.96 单位 */
function compileParts(parts: Part[], norm: { centerAndNormalize: boolean; tiltZ?: number; targetSpan?: number }): BuiltGeo {
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9, minZ = 1e9, maxZ = -1e9;
  for (const [x, y, z, w, h, d] of parts) {
    minX = Math.min(minX, x - w / 2); maxX = Math.max(maxX, x + w / 2);
    minY = Math.min(minY, y - h / 2); maxY = Math.max(maxY, y + h / 2);
    minZ = Math.min(minZ, z - d / 2); maxZ = Math.max(maxZ, z + d / 2);
  }
  const cx = norm.centerAndNormalize ? (minX + maxX) / 2 : 0;
  const cy = norm.centerAndNormalize ? (minY + maxY) / 2 : 0;
  const cz = norm.centerAndNormalize ? (minZ + maxZ) / 2 : 0;
  const span = Math.max(maxX - minX, maxY - minY, maxZ - minZ, 1e-3);
  const scale = norm.centerAndNormalize ? (norm.targetSpan ?? 0.96) / span : 1;
  const rotM = norm.tiltZ ? new THREE.Matrix4().makeRotationZ(norm.tiltZ) : null;

  const solidGeos: THREE.BufferGeometry[] = [];
  const glowGeos: THREE.BufferGeometry[] = [];
  const col = new THREE.Color();

  for (const [x, y, z, w, h, d, hex, isGlow] of parts) {
    const g = UNIT_BOX.index ? UNIT_BOX.toNonIndexed() : UNIT_BOX.clone();
    // 在缩放与平移前提取标准单位盒局部坐标 [-1..1]^3，供 PBR 着色器计算任意朝向方盒的精准圆角倒角法线！
    const rawUnitArr = g.attributes.position.array as Float32Array;
    const unitBox = new Float32Array(rawUnitArr.length);
    for (let k = 0; k < rawUnitArr.length; k++) unitBox[k] = rawUnitArr[k] * 2;
    g.setAttribute('aUnitBox', new THREE.BufferAttribute(unitBox, 3));
    g.scale(w * scale, h * scale, d * scale);
    g.translate((x - cx) * scale, (y - cy) * scale, (z - cz) * scale);
    if (rotM) g.applyMatrix4(rotM);

    const count = g.attributes.position.count;
    const rgb = new Float32Array(count * 3);
    const pbr = new Float32Array(count * 2);
    const [rough, metal] = inferPbrFromColor(hex);
    for (let f = 0; f < 6; f++) {
      const shade = isGlow ? 1.45 : FACE_SHADE[f];
      col.setHex(hex).multiplyScalar(shade);
      for (let v = 0; v < 6; v++) {
        const idx = (f * 6 + v) * 3;
        rgb[idx] = col.r;
        rgb[idx + 1] = col.g;
        rgb[idx + 2] = col.b;
        const pIdx = (f * 6 + v) * 2;
        pbr[pIdx] = rough;
        pbr[pIdx + 1] = metal;
      }
    }
    g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    if (!isGlow) {
      g.setAttribute('aPbr', new THREE.BufferAttribute(pbr, 2));
    }
    if (isGlow) glowGeos.push(g);
    else solidGeos.push(g);
  }

  const solid = solidGeos.length ? mergeGeometries(solidGeos, false) : null;
  const glow = glowGeos.length ? mergeGeometries(glowGeos, false) : null;
  for (const g of solidGeos) g.dispose();
  for (const g of glowGeos) g.dispose();
  solid?.computeBoundingSphere();
  glow?.computeBoundingSphere();
  return { solid, glow };
}

// ================================================================ 8 种武器块体蓝图（手持单位：米）

function bazookaParts(): Part[] {
  return [
    // 下方胡桃木握把与扳机护座（原点在握把）
    [0.0, -0.08, 0, 0.09, 0.20, 0.09, P.walnut],
    [0.02, -0.18, 0, 0.11, 0.04, 0.10, P.brassDark],
    [0.16, -0.07, 0, 0.07, 0.14, 0.08, P.walnutDark],
    // 军绿主炮筒（厚重方筒 + 顶部加固护脊）
    [0.04, 0.09, 0, 0.74, 0.20, 0.20, P.olive],
    [0.04, 0.20, 0, 0.56, 0.04, 0.14, P.oliveLight],
    [0.04, -0.01, 0, 0.60, 0.03, 0.16, P.oliveDark],
    // 前后两道醒目亮黄铜箍环
    [0.32, 0.09, 0, 0.06, 0.24, 0.24, P.brass],
    [-0.18, 0.09, 0, 0.06, 0.24, 0.24, P.brass],
    [0.39, 0.09, 0, 0.04, 0.25, 0.25, P.brassBright],
    // 尾部黄铜阶梯喇叭尾喷口 + 黑铁内膛
    [-0.36, 0.09, 0, 0.08, 0.24, 0.24, P.oliveDark],
    [-0.43, 0.09, 0, 0.08, 0.30, 0.30, P.brass],
    [-0.48, 0.09, 0, 0.04, 0.34, 0.34, P.brassBright],
    [-0.50, 0.09, 0, 0.02, 0.22, 0.22, P.ironDark],
    // 前端探出的赤红圆钝方弹头 + 象牙白警示腰线
    [0.45, 0.09, 0, 0.10, 0.16, 0.16, P.ivory],
    [0.54, 0.09, 0, 0.12, 0.14, 0.14, P.red],
    [0.62, 0.09, 0, 0.07, 0.09, 0.09, P.redBright],
    // 侧上方黄铜光学方瞄准镜
    [0.12, 0.25, 0.09, 0.14, 0.09, 0.09, P.brass],
    [0.18, 0.25, 0.09, 0.03, 0.06, 0.06, P.lensCyan],
  ];
}

function grenadeParts(): Part[] {
  const parts: Part[] = [
    // 墨绿厚实主雷芯
    [0.04, 0.04, 0, 0.24, 0.28, 0.24, P.oliveDark],
    // 上下两层规整铸铁凸块（横平竖直大块菠萝格，无碎点）
    [-0.06, 0.11, 0, 0.11, 0.10, 0.27, P.olive],
    [0.14, 0.11, 0, 0.11, 0.10, 0.27, P.olive],
    [-0.06, -0.03, 0, 0.11, 0.10, 0.27, P.olive],
    [0.14, -0.03, 0, 0.11, 0.10, 0.27, P.olive],
    [0.04, 0.11, 0, 0.27, 0.10, 0.11, P.oliveLight],
    [0.04, -0.03, 0, 0.27, 0.10, 0.11, P.oliveLight],
    // 顶部钢制引信脖座
    [0.04, 0.22, 0, 0.12, 0.09, 0.12, P.steel],
    [0.04, 0.28, 0, 0.15, 0.05, 0.14, P.brassDark],
    // 黄铜侧压长保险握片
    [-0.08, 0.27, 0, 0.16, 0.04, 0.07, P.brass],
    [-0.14, 0.12, 0, 0.04, 0.28, 0.07, P.brass],
    // 侧面大号亮黄铜方形保险拉环（四边镂空方环）
    [0.16, 0.27, 0.06, 0.12, 0.03, 0.03, P.brassBright],
    [0.16, 0.17, 0.06, 0.12, 0.03, 0.03, P.brassBright],
    [0.11, 0.22, 0.06, 0.03, 0.12, 0.03, P.brassBright],
    [0.21, 0.22, 0.06, 0.03, 0.12, 0.03, P.brassBright],
  ];
  return parts;
}

function bananaParts(): Part[] {
  // 三根成串饱满亮黄块状大香蕉 + 顶部赤红炸药捆扎箍
  const singleBanana = (ox: number, oy: number, oz: number, colMain: number): Part[] => [
    [ox - 0.02, oy + 0.14, oz, 0.09, 0.12, 0.09, colMain],
    [ox + 0.04, oy + 0.03, oz, 0.11, 0.15, 0.10, colMain],
    [ox + 0.09, oy - 0.09, oz, 0.11, 0.13, 0.10, P.bananaMid],
    [ox + 0.03, oy - 0.18, oz, 0.12, 0.09, 0.09, colMain],
    [ox - 0.04, oy - 0.22, oz, 0.06, 0.06, 0.06, P.bananaTip],
  ];
  return [
    ...singleBanana(-0.08, 0.02, 0.05, P.bananaBright),
    ...singleBanana(0.03, 0.03, -0.05, P.bananaBright),
    ...singleBanana(0.11, 0.01, 0.04, P.bananaMid),
    // 顶部青黄蕉柄束 + 赤红雷管胶带 + 黄铜引信头
    [0.0, 0.23, 0, 0.16, 0.08, 0.14, P.bananaStem],
    [0.0, 0.22, 0, 0.19, 0.05, 0.17, P.red],
    [0.0, 0.30, 0, 0.07, 0.07, 0.07, P.brassBright],
  ];
}

function dynamiteParts(): Part[] {
  const stick = (ox: number, oz: number, col: number): Part[] => [
    [ox, 0.06, oz, 0.11, 0.44, 0.11, col],
    [ox, 0.285, oz, 0.09, 0.02, 0.09, P.ivory],
    [ox, -0.165, oz, 0.09, 0.02, 0.09, P.ivory],
  ];
  return [
    // 三根粗壮红雷管柱并排捆扎
    ...stick(-0.06, 0.05, P.red),
    ...stick(0.07, 0.05, P.redBright),
    ...stick(0.01, -0.06, P.redDark),
    // 上下两道黑铁皮箍 + 亮黄铜方扣
    [0.01, 0.16, 0, 0.28, 0.06, 0.26, P.ironDark],
    [0.01, -0.05, 0, 0.28, 0.06, 0.26, P.ironDark],
    [0.01, 0.16, 0.13, 0.10, 0.08, 0.04, P.brassBright],
    [0.01, -0.05, 0.13, 0.10, 0.08, 0.04, P.brassBright],
    // 顶部拧合引信绳 + 冒火引信头
    [0.01, 0.33, 0, 0.05, 0.09, 0.05, P.ivory],
    [0.05, 0.39, 0, 0.07, 0.05, 0.05, P.ivory],
    [0.09, 0.43, 0, 0.10, 0.10, 0.10, P.flameOrange, true],
    [0.10, 0.45, 0, 0.06, 0.06, 0.06, P.flameYellow, true],
  ];
}

function shotgunParts(): Part[] {
  return [
    // 胡桃木厚实枪托（向左后方下沉延伸）+ 黄铜底托板
    [-0.22, -0.06, 0, 0.26, 0.13, 0.09, P.walnut],
    [-0.10, -0.02, 0, 0.16, 0.10, 0.09, P.walnutLight],
    [-0.35, -0.07, 0, 0.03, 0.15, 0.10, P.brass],
    // 银灰钢制机匣与扳机护圈
    [0.03, 0.03, 0, 0.18, 0.12, 0.10, P.steel],
    [0.01, -0.05, 0, 0.09, 0.06, 0.05, P.iron],
    [-0.03, 0.10, 0, 0.05, 0.04, 0.06, P.brassBright],
    // 前方胡桃木护木
    [0.24, -0.01, 0, 0.26, 0.08, 0.11, P.walnutDark],
    [0.24, 0.0, 0, 0.24, 0.06, 0.12, P.walnut],
    // 双管黑铁猎枪长管（左右并排双管，辨识度拉满）
    [0.35, 0.06, 0.036, 0.52, 0.065, 0.062, P.ironDark],
    [0.35, 0.06, -0.036, 0.52, 0.065, 0.062, P.ironDark],
    [0.35, 0.095, 0, 0.48, 0.02, 0.05, P.iron],
    // 枪口箍与亮黄铜准星珠
    [0.58, 0.06, 0, 0.05, 0.08, 0.145, P.steel],
    [0.59, 0.115, 0, 0.03, 0.035, 0.03, P.brassBright],
  ];
}

function batParts(): Part[] {
  return [
    // 防滑底托圆盘（黄铜包底）
    [-0.12, 0, 0, 0.05, 0.13, 0.13, P.brass],
    // 缠柄防滑胶带握把（象牙白 + 赤红条纹，原点在握把）
    [0.0, 0, 0, 0.20, 0.075, 0.075, P.ivory],
    [-0.04, 0, 0, 0.04, 0.08, 0.08, P.red],
    [0.05, 0, 0, 0.04, 0.08, 0.08, P.red],
    // 渐粗过渡木颈
    [0.19, 0, 0, 0.18, 0.10, 0.10, P.ashDark],
    // 粗壮浅木色全垒打棒身 + 十字圆润倒角层 + 红金全垒打色环
    [0.44, 0, 0, 0.34, 0.15, 0.15, P.ashWood],
    [0.44, 0, 0, 0.32, 0.18, 0.11, P.ashWood],
    [0.44, 0, 0, 0.32, 0.11, 0.18, P.ashWood],
    [0.53, 0, 0, 0.05, 0.185, 0.185, P.red],
    [0.48, 0, 0, 0.025, 0.182, 0.182, P.brassBright],
    // 饱满棒头端盖
    [0.63, 0, 0, 0.05, 0.13, 0.13, P.ashDark],
  ];
}

function airstrikeParts(): Part[] {
  return [
    // 军绿钢壳无线电呼叫台箱体
    [0.04, 0.04, 0, 0.28, 0.30, 0.18, P.olive],
    [0.04, -0.10, 0, 0.30, 0.04, 0.20, P.brassDark],
    [0.04, 0.18, 0, 0.30, 0.04, 0.20, P.brass],
    // 正背面银灰仪表金属面板 + 扬声器格栅条 + 黄铜调频旋钮
    [0.04, 0.04, 0.095, 0.22, 0.22, 0.02, P.steelBright],
    [0.04, 0.04, -0.095, 0.22, 0.22, 0.02, P.steel],
    [-0.02, 0.08, 0.11, 0.10, 0.03, 0.02, P.ironDark],
    [-0.02, 0.02, 0.11, 0.10, 0.03, 0.02, P.ironDark],
    [-0.02, -0.04, 0.11, 0.10, 0.03, 0.02, P.ironDark],
    [0.10, -0.02, 0.115, 0.06, 0.06, 0.04, P.brassBright],
    // 顶部右侧阶梯缩节黄铜长天线
    [0.12, 0.28, 0, 0.05, 0.16, 0.05, P.brassDark],
    [0.12, 0.44, 0, 0.035, 0.18, 0.035, P.brass],
    [0.12, 0.58, 0, 0.022, 0.14, 0.022, P.brassBright],
    [0.12, 0.67, 0, 0.055, 0.055, 0.055, P.brassBright],
    // 顶部左侧醒目红色发光呼叫指示灯
    [-0.06, 0.22, 0, 0.09, 0.05, 0.09, P.iron],
    [-0.06, 0.28, 0, 0.08, 0.09, 0.08, P.redBright, true],
  ];
}

function jetpackParts(): Part[] {
  const tank = (ox: number): Part[] => [
    // 钴蓝高压圆润方罐
    [ox, 0.05, 0, 0.17, 0.36, 0.17, P.tankBlue],
    [ox, 0.05, 0, 0.13, 0.38, 0.20, P.tankBlueLight],
    [ox, 0.10, 0, 0.18, 0.05, 0.21, P.ivory],
    // 罐顶黄铜封帽
    [ox, 0.26, 0, 0.11, 0.06, 0.11, P.brass],
    // 底部黑铁黄铜阶梯喷口 + 点火橙芯
    [ox, -0.16, 0, 0.12, 0.07, 0.12, P.iron],
    [ox, -0.22, 0, 0.16, 0.06, 0.16, P.brassDark],
    [ox, -0.255, 0, 0.10, 0.02, 0.10, P.flameOrange, true],
  ];
  return [
    ...tank(-0.11),
    ...tank(0.11),
    // 横跨双罐的上下两道亮黄铜联接桥箍 + 中央赤红总阀手轮
    [0, 0.16, 0, 0.42, 0.055, 0.22, P.brass],
    [0, -0.04, 0, 0.42, 0.055, 0.22, P.brass],
    [0, 0.31, 0, 0.16, 0.04, 0.06, P.brassBright],
    [0, 0.35, 0, 0.12, 0.04, 0.12, P.red],
  ];
}

function clusterParts(): Part[] {
  // 破片菠萝弹：精钢蓝灰多面破片罐 + 警示红腰环 + 顶部四颗露头子雷凸点 + 黄铜拉环
  return [
    [0.04, 0.04, 0, 0.25, 0.28, 0.25, P.iron],
    [0.04, 0.04, 0, 0.29, 0.09, 0.29, P.red],
    [-0.06, 0.12, 0.06, 0.09, 0.09, 0.09, P.steelBright],
    [0.14, 0.12, 0.06, 0.09, 0.09, 0.09, P.steelBright],
    [-0.06, -0.05, -0.06, 0.09, 0.09, 0.09, P.steel],
    [0.14, -0.05, -0.06, 0.09, 0.09, 0.09, P.steel],
    [0.04, 0.22, 0, 0.13, 0.08, 0.13, P.brass],
    [0.15, 0.24, 0.05, 0.10, 0.03, 0.03, P.brassBright],
    [0.15, 0.16, 0.05, 0.10, 0.03, 0.03, P.brassBright],
    [0.19, 0.20, 0.05, 0.03, 0.10, 0.03, P.brassBright],
  ];
}

function holyParts(): Part[] {
  // 圣光金鸭蛋：24K 纯金球蛋 + 绯红天鹅绒腰带 + 顶戴发光纯金圣十字冠
  return [
    [0.02, 0.02, 0, 0.25, 0.30, 0.25, P.goldPure],
    [0.02, 0.02, 0, 0.29, 0.22, 0.22, P.goldPure],
    [0.02, 0.02, 0, 0.22, 0.22, 0.29, P.goldRich],
    [0.02, 0.02, 0, 0.30, 0.055, 0.30, P.red],
    [0.02, 0.02, 0.155, 0.07, 0.07, 0.03, P.flameYellow, true],
    [0.02, 0.20, 0, 0.12, 0.06, 0.12, P.brass],
    // 顶部神圣发光十字架
    [0.02, 0.31, 0, 0.055, 0.19, 0.055, P.goldPure, true],
    [0.02, 0.33, 0, 0.17, 0.055, 0.055, P.goldPure, true],
  ];
}

function sheepParts(): Part[] {
  // 暴走发条自爆鸡：圆滚滚白绒躯 + 橙红尖喙与红冠 + 背部黄金发条钥匙 + 冒火引信尾
  return [
    [0.0, 0.05, 0, 0.30, 0.24, 0.24, P.woolWhite],
    [0.0, 0.05, 0, 0.24, 0.27, 0.27, P.woolShadow],
    // 前探黑脸头与鲜橙小嘴、鸡冠
    [0.18, 0.12, 0, 0.14, 0.15, 0.16, P.woolWhite],
    [0.27, 0.11, 0, 0.09, 0.06, 0.08, P.flameOrange],
    [0.18, 0.22, 0, 0.09, 0.07, 0.05, P.redBright],
    [0.22, 0.15, 0.085, 0.04, 0.04, 0.02, P.ironDark],
    [0.22, 0.15, -0.085, 0.04, 0.04, 0.02, P.ironDark],
    // 四个小短脚
    [-0.08, -0.10, 0.07, 0.06, 0.10, 0.06, P.flameOrange],
    [0.08, -0.10, 0.07, 0.06, 0.10, 0.06, P.flameOrange],
    [-0.08, -0.10, -0.07, 0.06, 0.10, 0.06, P.flameOrange],
    [0.08, -0.10, -0.07, 0.06, 0.10, 0.06, P.flameOrange],
    // 背部黄金发条与赤红爆炸腰带
    [0.0, 0.05, 0, 0.10, 0.26, 0.28, P.red],
    [-0.02, 0.24, 0, 0.04, 0.10, 0.04, P.brassBright],
    [-0.02, 0.30, 0, 0.16, 0.05, 0.04, P.brassBright],
    [-0.17, 0.14, 0, 0.07, 0.07, 0.07, P.flameYellow, true],
  ];
}

function petrolParts(): Part[] {
  // 汽油燃烧瓶：翠绿玻璃瓶身 + 内部琥珀汽油 + 瓶颈白布条 + 熊熊烈焰芯
  return [
    [0.02, -0.04, 0, 0.19, 0.24, 0.19, P.emeraldGlass],
    [0.02, -0.08, 0, 0.16, 0.14, 0.21, P.flameOrange],
    [0.02, 0.03, 0, 0.20, 0.07, 0.20, P.emeraldBright],
    [0.02, 0.14, 0, 0.09, 0.14, 0.09, P.emeraldGlass],
    [0.02, 0.22, 0, 0.11, 0.05, 0.11, P.ivory],
    [0.06, 0.28, 0, 0.08, 0.06, 0.06, P.ivory],
    [0.09, 0.34, 0, 0.12, 0.12, 0.12, P.flameOrange, true],
    [0.09, 0.39, 0, 0.08, 0.09, 0.08, P.flameYellow, true],
  ];
}

function firepunchParts(): Part[] {
  // 火焰升龙拳套：大号赤红拳套 + 黄铜护腕 + 四周跃动烈焰尖角
  return [
    [-0.04, 0.0, 0, 0.14, 0.16, 0.16, P.brass],
    [0.12, 0.02, 0, 0.26, 0.24, 0.24, P.red],
    [0.16, 0.12, 0, 0.18, 0.08, 0.20, P.redBright],
    [0.06, -0.08, 0.09, 0.12, 0.10, 0.10, P.redDark],
    [0.24, 0.08, 0, 0.12, 0.14, 0.18, P.flameOrange, true],
    [0.29, 0.14, 0, 0.09, 0.10, 0.10, P.flameYellow, true],
    [0.14, 0.20, 0, 0.12, 0.09, 0.12, P.flameOrange, true],
  ];
}

function blowtorchParts(): Part[] {
  // 喷火钻地枪：钴蓝高压焊气罐 + 弯铜导管 + 长铁钻嘴 + 炽蓝火焰喷束
  return [
    [-0.08, -0.04, 0, 0.16, 0.32, 0.16, P.tankBlue],
    [-0.08, 0.02, 0, 0.18, 0.06, 0.18, P.ivory],
    [-0.08, 0.14, 0, 0.10, 0.07, 0.10, P.brass],
    [0.06, 0.15, 0, 0.24, 0.07, 0.07, P.brassBright],
    [0.24, 0.14, 0, 0.24, 0.10, 0.10, P.ironDark],
    [0.38, 0.14, 0, 0.08, 0.14, 0.14, P.steel],
    [0.50, 0.14, 0, 0.18, 0.11, 0.11, P.flameCyan, true],
    [0.60, 0.14, 0, 0.12, 0.07, 0.07, P.flameYellow, true],
  ];
}

function drillParts(): Part[] {
  // 气锤垂直钻地机：T型工业握把 + 警示黄高压气缸 + 黑铁冲击锥钻头
  return [
    [0.02, 0.24, 0, 0.36, 0.06, 0.08, P.ironDark],
    [-0.14, 0.24, 0, 0.08, 0.08, 0.09, P.red],
    [0.18, 0.24, 0, 0.08, 0.08, 0.09, P.red],
    [0.02, 0.08, 0, 0.16, 0.28, 0.16, P.bananaBright],
    [0.02, 0.06, 0, 0.19, 0.06, 0.19, P.ironDark],
    [0.02, -0.10, 0, 0.12, 0.12, 0.12, P.steel],
    [0.02, -0.24, 0, 0.08, 0.18, 0.08, P.steelBright],
    [0.02, -0.36, 0, 0.045, 0.10, 0.045, P.brassBright],
  ];
}

function girderParts(): Part[] {
  // 便携工程工字钢梁：上下翼缘蓝钢板 + 中腹腹板 + 黄黑警示铆钉块
  return [
    [0.08, 0.11, 0, 0.62, 0.055, 0.16, P.steelBright],
    [0.08, -0.05, 0, 0.62, 0.055, 0.16, P.steelBright],
    [0.08, 0.03, 0, 0.60, 0.11, 0.06, P.steel],
    [-0.12, 0.03, 0, 0.06, 0.14, 0.17, P.bananaBright],
    [0.08, 0.03, 0, 0.06, 0.14, 0.17, P.bananaBright],
    [0.28, 0.03, 0, 0.06, 0.14, 0.17, P.bananaBright],
  ];
}

function ropeParts(): Part[] {
  // 忍者钩绳发射器：胡桃木手枪柄 + 黄铜卷线筒 + 精钢三爪飞虎爪
  return [
    [0.0, -0.06, 0, 0.08, 0.18, 0.08, P.walnut],
    [0.08, 0.05, 0, 0.24, 0.11, 0.11, P.iron],
    [0.08, 0.13, 0, 0.11, 0.11, 0.14, P.brass],
    [0.24, 0.05, 0, 0.14, 0.07, 0.07, P.steel],
    [0.34, 0.05, 0, 0.08, 0.08, 0.08, P.brassBright],
    [0.37, 0.13, 0, 0.08, 0.05, 0.05, P.steelBright],
    [0.37, -0.03, 0, 0.08, 0.05, 0.05, P.steelBright],
    [0.37, 0.05, 0.08, 0.08, 0.05, 0.05, P.steelBright],
  ];
}

function parachuteParts(): Part[] {
  // 折叠降落伞包：军绿/红白双色伞袋 + 黄铜开伞拉环
  return [
    [0.02, 0.03, 0, 0.22, 0.26, 0.16, P.ivory],
    [0.02, 0.09, 0, 0.24, 0.09, 0.18, P.red],
    [0.02, -0.05, 0, 0.24, 0.06, 0.18, P.olive],
    [0.02, 0.03, 0.09, 0.06, 0.22, 0.03, P.brass],
    [0.14, 0.12, 0.04, 0.08, 0.08, 0.04, P.brassBright],
  ];
}

function teleportParts(): Part[] {
  // 空间传送遥控器：银灰科技机身 + 发光青色全息圆屏 + 量子能量天线
  return [
    [0.02, 0.02, 0, 0.20, 0.28, 0.11, P.iron],
    [0.02, 0.06, 0.065, 0.14, 0.13, 0.025, P.flameCyan, true],
    [0.02, -0.06, 0.065, 0.12, 0.05, 0.025, P.brassBright],
    [0.02, 0.22, 0, 0.04, 0.14, 0.04, P.steelBright],
    [0.02, 0.31, 0, 0.09, 0.09, 0.09, P.flameCyan, true],
  ];
}

const WEAPON_PARTS: Record<WeaponId, () => Part[]> = {
  bazooka: bazookaParts,
  grenade: grenadeParts,
  cluster: clusterParts,
  banana: bananaParts,
  holy: holyParts,
  dynamite: dynamiteParts,
  sheep: sheepParts,
  petrol: petrolParts,
  shotgun: shotgunParts,
  bat: batParts,
  firepunch: firepunchParts,
  blowtorch: blowtorchParts,
  drill: drillParts,
  girder: girderParts,
  rope: ropeParts,
  parachute: parachuteParts,
  teleport: teleportParts,
  airstrike: airstrikeParts,
  jetpack: jetpackParts,
};

// 细长水平武器在 UI 木箱格子里略带对角仰角展示，饱满度与透视感更强
const UI_TILT: Partial<Record<WeaponId, number>> = {
  bazooka: 0.34,
  shotgun: 0.38,
  bat: 0.52,
  blowtorch: 0.28,
  girder: 0.34,
  rope: 0.32,
};

const weaponCache = new Map<string, BuiltGeo>();

const duckovWeapCache = new Map<string, BuiltGeo>();

function buildNormalizedDuckovGeo(
  modelId: string,
  norm: { centerAndNormalize: boolean; tiltZ?: number; targetSpan?: number },
): BuiltGeo | null {
  const parts = getDuckovModel(modelId);
  if (!parts) return null;
  const srcSolid = parts.solid?.geo ?? null;
  const srcGlow = parts.glow?.geo ?? null;
  if (!srcSolid && !srcGlow) return null;

  if (!norm.centerAndNormalize && !norm.tiltZ) {
    return { solid: srcSolid, glow: srcGlow };
  }

  const box = new THREE.Box3();
  for (const g of [srcSolid, srcGlow]) {
    if (!g) continue;
    if (!g.boundingBox) g.computeBoundingBox();
    if (g.boundingBox) box.union(g.boundingBox);
  }
  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  box.getCenter(center);
  box.getSize(size);
  const span = Math.max(size.x, size.y, size.z, 1e-3);
  const scale = norm.centerAndNormalize ? (norm.targetSpan ?? 0.96) / span : 1;
  const mat = new THREE.Matrix4();
  if (norm.tiltZ) mat.makeRotationZ(norm.tiltZ);
  mat.multiply(new THREE.Matrix4().makeScale(scale, scale, scale));
  if (norm.centerAndNormalize) {
    mat.multiply(new THREE.Matrix4().makeTranslation(-center.x, -center.y, -center.z));
  }

  const xform = (g: THREE.BufferGeometry | null): THREE.BufferGeometry | null => {
    if (!g) return null;
    const c = g.clone();
    c.applyMatrix4(mat);
    c.computeBoundingBox();
    c.computeBoundingSphere();
    return c;
  };
  return { solid: xform(srcSolid), glow: xform(srcGlow) };
}

/**
 * 构建 14 种武器的 3D 实物模型（优先使用 Blender 5.2《逃离鸭科夫》软陶平滑模型，自动回退经典块体模型）。
 * - 默认（手持模式）：原点位于握把，+X 朝枪口前方，+Y 向上，适配角色右手挂点。
 * - `opts?.ui === true && !opts?.rawScale`：原点严格居中，最大跨度归一化至约 0.96 单位。
 */
export function buildWeaponMesh(id: WeaponId, opts?: { ui?: boolean; rawScale?: boolean }): THREE.Group {
  const isUi = !!opts?.ui;
  const normUi = isUi && !opts?.rawScale;
  const dkvKey = `weap:${id}|${normUi ? 'ui' : 'raw'}`;
  let dkvBuilt = duckovWeapCache.get(dkvKey);
  if (!dkvBuilt) {
    const res = buildNormalizedDuckovGeo(`weap:${id}`, {
      centerAndNormalize: normUi,
      tiltZ: normUi ? (UI_TILT[id] ?? 0) : 0,
      targetSpan: 0.96,
    });
    if (res) {
      dkvBuilt = res;
      duckovWeapCache.set(dkvKey, res);
    }
  }

  const group = new THREE.Group();
  group.name = `weapon_${id}`;

  if (dkvBuilt) {
    const smoothMat = getSmoothWeaponMat(isUi);
    if (dkvBuilt.solid) {
      const mesh = new THREE.Mesh(dkvBuilt.solid, smoothMat);
      mesh.userData.sharedGeo = true;
      mesh.castShadow = !isUi;
      mesh.receiveShadow = false;
      group.add(mesh);
    }
    if (dkvBuilt.glow) {
      const gMesh = new THREE.Mesh(dkvBuilt.glow, getGlowMat());
      gMesh.userData.sharedGeo = true;
      gMesh.castShadow = false;
      gMesh.receiveShadow = false;
      group.add(gMesh);
    }
    return group;
  }

  const key = `${id}|${normUi ? 'ui' : 'world'}`;
  let built = weaponCache.get(key);
  if (!built) {
    const fn = WEAPON_PARTS[id] ?? WEAPON_PARTS.bazooka;
    built = compileParts(fn(), {
      centerAndNormalize: normUi,
      tiltZ: normUi ? (UI_TILT[id] ?? 0) : 0,
      targetSpan: 0.96,
    });
    weaponCache.set(key, built);
  }

  const solidMat = getSolidMat(isUi);
  if (built.solid) {
    // 克隆轻量合并几何体，避免 UI 局部销毁时误释放全局缓存
    const mesh = new THREE.Mesh(built.solid.clone(), solidMat);
    mesh.castShadow = !isUi;
    mesh.receiveShadow = false;
    group.add(mesh);
  }
  if (built.glow) {
    const gMesh = new THREE.Mesh(built.glow.clone(), getGlowMat());
    gMesh.castShadow = false;
    gMesh.receiveShadow = false;
    group.add(gMesh);
  }
  return group;
}

// ================================================================ 12 种飞行炮弹 3D 模型

function projParts(kind: ProjKind): Part[] {
  switch (kind) {
    case 'rocket':
      // 弹头朝 +X：赤红弹头 + 象牙白环 + 军绿弹身 + 黄铜十字尾翼 + 炽热尾焰
      return [
        [0.24, 0, 0, 0.14, 0.15, 0.15, P.red],
        [0.34, 0, 0, 0.09, 0.10, 0.10, P.redBright],
        [0.13, 0, 0, 0.08, 0.17, 0.17, P.ivory],
        [-0.04, 0, 0, 0.26, 0.17, 0.17, P.olive],
        [-0.19, 0, 0, 0.06, 0.19, 0.19, P.brass],
        [-0.18, 0, 0, 0.14, 0.34, 0.04, P.brassBright],
        [-0.18, 0, 0, 0.14, 0.04, 0.34, P.brassBright],
        [-0.28, 0, 0, 0.14, 0.13, 0.13, P.flameOrange, true],
        [-0.36, 0, 0, 0.12, 0.08, 0.08, P.flameYellow, true],
      ];
    case 'grenade':
      return [
        [0, 0, 0, 0.24, 0.28, 0.24, P.oliveDark],
        [-0.07, 0.06, 0, 0.10, 0.10, 0.27, P.olive],
        [0.07, 0.06, 0, 0.10, 0.10, 0.27, P.olive],
        [-0.07, -0.06, 0, 0.10, 0.10, 0.27, P.olive],
        [0.07, -0.06, 0, 0.10, 0.10, 0.27, P.olive],
        [0, 0, 0, 0.27, 0.18, 0.12, P.oliveLight],
        [0, 0.17, 0, 0.12, 0.08, 0.12, P.brass],
        [0, 0.23, 0, 0.07, 0.06, 0.07, P.redBright, true],
      ];
    case 'cluster':
      return clusterParts();
    case 'clusterFrag':
      return [
        [0, 0, 0, 0.16, 0.16, 0.16, P.ironDark],
        [0, 0, 0, 0.19, 0.06, 0.19, P.redBright],
        [0, 0.10, 0, 0.06, 0.06, 0.06, P.flameOrange, true],
      ];
    case 'holy':
      return holyParts();
    case 'sheep':
      return sheepParts();
    case 'petrol':
      return petrolParts();
    case 'banana':
      return bananaParts();
    case 'miniBanana':
      return [
        [-0.04, 0.11, 0, 0.10, 0.11, 0.10, P.bananaBright],
        [0.03, 0.0, 0, 0.12, 0.14, 0.11, P.bananaBright],
        [0.05, -0.10, 0, 0.11, 0.11, 0.10, P.bananaMid],
        [-0.03, -0.16, 0, 0.09, 0.08, 0.09, P.bananaBright],
        [-0.08, 0.17, 0, 0.06, 0.06, 0.06, P.bananaStem],
        [-0.08, -0.19, 0, 0.06, 0.06, 0.06, P.bananaTip],
      ];
    case 'dynamite': {
      // 放在地面嗤火倒数的捆绑雷管：底面严格贴地 y = 0，顶端引信头位于 (0.06, 0.39, 0)
      const dyStick = (ox: number, oz: number, col: number): Part[] => [
        [ox, 0.18, oz, 0.10, 0.36, 0.10, col],
        [ox, 0.365, oz, 0.08, 0.02, 0.08, P.ivory],
      ];
      return [
        ...dyStick(-0.055, 0.045, P.red),
        ...dyStick(0.06, 0.045, P.redBright),
        ...dyStick(0.005, -0.055, P.redDark),
        [0.005, 0.26, 0, 0.25, 0.05, 0.23, P.ironDark],
        [0.005, 0.09, 0, 0.25, 0.05, 0.23, P.ironDark],
        [0.005, 0.26, 0.12, 0.09, 0.07, 0.035, P.brassBright],
        [0.005, 0.09, 0.12, 0.09, 0.07, 0.035, P.brassBright],
        [0.02, 0.38, 0.02, 0.05, 0.06, 0.05, P.ivory],
        [0.06, 0.41, 0.06, 0.09, 0.09, 0.09, P.flameOrange, true],
        [0.06, 0.43, 0.08, 0.055, 0.055, 0.055, P.flameYellow, true],
      ];
    }
    case 'goldEgg':
      // 24K 纯金弹跳炸蛋（高光亮金蛋壳 + 赤红腰带 + 顶部冒火引信）
      return [
        [0, 0.0, 0, 0.22, 0.28, 0.22, P.brassBright],
        [0, 0.02, 0, 0.26, 0.20, 0.20, P.brassBright],
        [0, 0.02, 0, 0.20, 0.20, 0.26, P.brassBright],
        [0, 0.14, 0, 0.15, 0.08, 0.15, P.brass],
        [0, 0.01, 0, 0.27, 0.045, 0.27, P.red],
        [0, 0.20, 0, 0.07, 0.06, 0.07, P.flameYellow, true],
      ];
    case 'meteor':
      // 招灾祭坛燃烧陨石：焦黑玄武岩核 + 赤橙熔岩裂隙 + 烈焰尾核
      return [
        [0, 0, 0, 0.44, 0.42, 0.44, P.ironDark],
        [0.12, 0.10, 0.08, 0.24, 0.22, 0.24, P.flameOrange, true],
        [-0.12, -0.06, -0.08, 0.22, 0.20, 0.22, P.redBright, true],
        [0, 0.18, 0, 0.16, 0.16, 0.16, P.flameYellow, true],
      ];
    case 'missile':
    default:
      // 空袭红白相间航弹：弹头朝 +X，黑铁大十字尾翼 + 亮焰尾喷
      return [
        [0.28, 0, 0, 0.14, 0.18, 0.18, P.red],
        [0.38, 0, 0, 0.09, 0.12, 0.12, P.redBright],
        [0.12, 0, 0, 0.18, 0.20, 0.20, P.ivory],
        [-0.02, 0, 0, 0.10, 0.21, 0.21, P.red],
        [-0.16, 0, 0, 0.18, 0.19, 0.19, P.ivory],
        [-0.26, 0, 0, 0.14, 0.38, 0.05, P.ironDark],
        [-0.26, 0, 0, 0.14, 0.05, 0.38, P.ironDark],
        [-0.33, 0, 0, 0.14, 0.14, 0.14, P.flameOrange, true],
        [-0.42, 0, 0, 0.12, 0.09, 0.09, P.flameYellow, true],
      ];
  }
}

const PROJ_DKV_MAP: Record<ProjKind, { id: string; center?: boolean; targetSpan?: number }> = {
  rocket: { id: 'proj:rocket' },
  grenade: { id: 'weap:grenade', center: true, targetSpan: 0.36 },
  cluster: { id: 'weap:cluster', center: true, targetSpan: 0.36 },
  clusterFrag: { id: 'proj:clusterFrag' },
  banana: { id: 'weap:banana', center: true, targetSpan: 0.56 },
  miniBanana: { id: 'proj:miniBanana' },
  holy: { id: 'weap:holy', center: true, targetSpan: 0.46 },
  sheep: { id: 'proj:sheep' },
  petrol: { id: 'weap:petrol', center: true, targetSpan: 0.44 },
  dynamite: { id: 'proj:dynamite' },
  goldEgg: { id: 'proj:goldEgg' },
  missile: { id: 'proj:missile' },
  meteor: { id: '' },
};

const projCache = new Map<ProjKind, BuiltGeo>();

/** 构建炮弹飞行体 3D 模型（优先使用 Blender 5.2 平滑软陶模型；火箭弹与空袭飞弹默认弹头朝 +X，雷管底面贴地 y=0） */
export function buildProjMesh(kind: ProjKind): THREE.Group {
  const mapSpec = PROJ_DKV_MAP[kind];
  if (mapSpec) {
    const dkvKey = `proj:${kind}`;
    let dkvBuilt = duckovWeapCache.get(dkvKey);
    if (!dkvBuilt) {
      const res = buildNormalizedDuckovGeo(mapSpec.id, {
        centerAndNormalize: !!mapSpec.center,
        targetSpan: mapSpec.targetSpan ?? 0.44,
      });
      if (res) {
        dkvBuilt = res;
        duckovWeapCache.set(dkvKey, res);
      }
    }
    if (dkvBuilt) {
      const group = new THREE.Group();
      group.name = `proj_${kind}`;
      if (dkvBuilt.solid) {
        const mesh = new THREE.Mesh(dkvBuilt.solid, getSmoothWeaponMat(false));
        mesh.userData.sharedGeo = true;
        mesh.castShadow = true;
        mesh.receiveShadow = false;
        group.add(mesh);
      }
      if (dkvBuilt.glow) {
        const gMesh = new THREE.Mesh(dkvBuilt.glow, getGlowMat());
        gMesh.userData.sharedGeo = true;
        gMesh.castShadow = false;
        gMesh.receiveShadow = false;
        group.add(gMesh);
      }
      return group;
    }
  }

  let built = projCache.get(kind);
  if (!built) {
    const center = kind === 'banana';
    built = compileParts(projParts(kind), {
      centerAndNormalize: center,
      targetSpan: 0.56,
    });
    projCache.set(kind, built);
  }
  const group = new THREE.Group();
  group.name = `proj_${kind}`;
  if (built.solid) {
    const mesh = new THREE.Mesh(built.solid.clone(), getSolidMat(false));
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    group.add(mesh);
  }
  if (built.glow) {
    const gMesh = new THREE.Mesh(built.glow.clone(), getGlowMat());
    gMesh.castShadow = false;
    gMesh.receiveShadow = false;
    group.add(gMesh);
  }
  return group;
}

let fireGeoCache: THREE.BufferGeometry | null = null;
/** 地面跳跃残火 3D 发光体素火苗（共享轻量几何体） */
export function buildFireMesh(): THREE.Mesh {
  if (!fireGeoCache) {
    const built = compileParts(
      [
        [0, 0.14, 0, 0.22, 0.26, 0.22, P.flameOrange, true],
        [0, 0.28, 0, 0.14, 0.22, 0.14, P.flameYellow, true],
        [0.06, 0.18, 0.05, 0.10, 0.18, 0.10, P.redBright, true],
      ],
      { centerAndNormalize: false }
    );
    fireGeoCache = built.glow!;
  }
  const mesh = new THREE.Mesh(fireGeoCache, getGlowMat());
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}
