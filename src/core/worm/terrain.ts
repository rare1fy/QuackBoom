// 连续符号距离场（SDF）可破坏地形（worm-28）：
// - 支持 5 种战区尺寸（39m 紧凑 ~ 73m 宽幅 ~ 34m 高耸巨堡）× 6 大主题 × 12 张有机雕塑手工精品地图
// - 丰富 SDF 有机雕塑原语（圆角石台、圆弧拱桥、弧顶溶洞、自然丘陵坡、锥底浮岛、梯级神殿、双舰船体）
// - 立体洞窟/建筑凹陷背墙层（backwall，不参与碰撞，纯增强 2.5D 纵深层次）
// - 混合随机策略：单人闯关 100% 固定精准可复盘；联机与乱斗开启安全微变体（有机微起伏 + 50% 镜像翻转），同种子前后端零分叉
import { CELL, type BiomeId } from './data';
import {
  MAP_SIZE_DIMS,
  getMapSpec,
  pickMapForSeed,
  type MapId,
  type MapSizeClass,
} from './maps';
import { Rng } from './rng';

export interface CraterCut {
  cx: number;
  cy: number;
  radius: number;
  chips: Array<{ x: number; y: number; mat: number }>;
}

export interface TerrainOpts {
  mapId?: MapId;
  biome?: BiomeId;
  /** 联机/乱斗开启：叠加确定性安全微起伏与 50% 水平镜像翻转 */
  microVariant?: boolean;
}

/** 兼容旧版默认标准尺寸导出（实际每张地图优先读取 terrain.fstep / terrain.fnx / terrain.fny） */
export const FSTEP = 0.14;
export const FNX = 401;
export const FNY = 201;

const SDF_CAP = 1.8;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** 圆角轴对齐矩形有符号内部距离（内部 > 0，外部 < 0） */
function roundBoxInsideSdf(
  px: number,
  py: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  rad: number
): number {
  const cx = (x0 + x1) * 0.5;
  const cy = (y0 + y1) * 0.5;
  const hx = Math.max(0.05, (x1 - x0) * 0.5 - rad);
  const hy = Math.max(0.05, (y1 - y0) * 0.5 - rad);
  const qx = Math.abs(px - cx) - hx;
  const qy = Math.abs(py - cy) - hy;
  const out = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inside = Math.min(Math.max(qx, qy), 0);
  return rad - (out + inside);
}

/** 线段胶囊有符号内部距离（内部 > 0） */
function capsuleInsideSdf(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  r: number
): number {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const denom = bax * bax + bay * bay;
  const h = denom > 1e-6 ? clamp((pax * bax + pay * bay) / denom, 0, 1) : 0;
  return r - Math.hypot(pax - bax * h, pay - bay * h);
}

/** 对称梯形有符号内部距离（底边 [xBot0, xBot1]@yBot，顶边 [xTop0, xTop1]@yTop，带柔和倒角 rad） */
function trapInsideSdf(
  px: number,
  py: number,
  xBot0: number,
  xBot1: number,
  yBot: number,
  xTop0: number,
  xTop1: number,
  yTop: number,
  rad = 0.28
): number {
  const spanY = Math.max(0.1, yTop - yBot);
  const t = clamp((py - yBot) / spanY, 0, 1);
  const lx = xBot0 + (xTop0 - xBot0) * t;
  const rx = xBot1 + (xTop1 - xBot1) * t;
  const halfW = Math.max(0.08, (rx - lx) * 0.5);
  const midX = (lx + rx) * 0.5;
  // 近似斜边距离修正，避免陡斜边梯度过陡
  const slopeL = (xTop0 - xBot0) / spanY;
  const slopeR = (xTop1 - xBot1) / spanY;
  const normX = Math.max(Math.hypot(1, slopeL), Math.hypot(1, slopeR));
  const dx = (Math.abs(px - midX) - Math.max(0.04, halfW - rad)) / normX;
  const dy = Math.abs(py - (yBot + yTop) * 0.5) - Math.max(0.04, spanY * 0.5 - rad);
  const out = Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
  const inside = Math.min(Math.max(dx, dy), 0);
  return rad - (out + inside);
}

/** 拱形洞口（下半矩形 + 上半椭圆穹顶）内部距离 */
function archInsideSdf(
  px: number,
  py: number,
  cx: number,
  baseY: number,
  halfW: number,
  totalH: number
): number {
  const springH = Math.max(0.2, totalH - halfW * 0.78);
  const domeCy = baseY + springH;
  const domeRy = Math.max(0.35, totalH - springH);
  const dBox = roundBoxInsideSdf(px, py, cx - halfW, baseY, cx + halfW, domeCy, 0.08);
  const nx = (px - cx) / Math.max(0.1, halfW);
  const ny = (py - domeCy) / Math.max(0.1, domeRy);
  const k = Math.hypot(nx, ny);
  const dEll = (1 - k) * Math.min(halfW, domeRy);
  return Math.max(dBox, dEll);
}

/** 辅助 SDF 雕塑笔刷：仅遍历图元包围盒区间，生成任意 12 张地图均在 3ms 内完成 */
class SdfSculptor {
  constructor(private t: Terrain) {}

  private loopBounds(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    pad: number,
    fn: (ix: number, iy: number, idx: number, wx: number, wy: number) => void
  ): void {
    const { fnx, fny, fstep, halfW } = this.t;
    const ix0 = Math.max(1, Math.floor((x0 + halfW - pad) / fstep));
    const ix1 = Math.min(fnx - 2, Math.ceil((x1 + halfW + pad) / fstep));
    const iy0 = Math.max(0, Math.floor((y0 - pad) / fstep));
    const iy1 = Math.min(fny - 2, Math.ceil((y1 + pad) / fstep));
    for (let iy = iy0; iy <= iy1; iy++) {
      const wy = iy * fstep;
      const row = iy * fnx;
      for (let ix = ix0; ix <= ix1; ix++) {
        fn(ix, iy, row + ix, -halfW + ix * fstep, wy);
      }
    }
  }

  private unionAt(idx: number, d: number): void {
    if (d > this.t.sdf[idx]) {
      this.t.sdf[idx] = d > SDF_CAP ? SDF_CAP : d;
    }
  }

  private cutAt(idx: number, dInside: number): void {
    const dAir = -dInside;
    if (dAir < this.t.sdf[idx]) {
      this.t.sdf[idx] = dAir < -SDF_CAP ? -SDF_CAP : dAir;
    }
  }

  addRoundBox(x0: number, y0: number, x1: number, y1: number, rad = 0.42): void {
    const yb = y0 <= 0.05 ? -0.8 : y0;
    this.loopBounds(x0, Math.max(0, yb), x1, y1, SDF_CAP + 0.4, (_ix, _iy, idx, wx, wy) => {
      this.unionAt(idx, roundBoxInsideSdf(wx, wy, x0, yb, x1, y1, rad));
    });
  }

  cutRoundBox(x0: number, y0: number, x1: number, y1: number, rad = 0.36): void {
    this.loopBounds(x0, y0, x1, y1, SDF_CAP + 0.4, (_ix, _iy, idx, wx, wy) => {
      this.cutAt(idx, roundBoxInsideSdf(wx, wy, x0, y0, x1, y1, rad));
    });
  }

  addTrap(
    xBot0: number,
    xBot1: number,
    yBot: number,
    xTop0: number,
    xTop1: number,
    yTop: number,
    rad = 0.38
  ): void {
    const yb = yBot <= 0.05 ? -0.8 : yBot;
    const minX = Math.min(xBot0, xTop0);
    const maxX = Math.max(xBot1, xTop1);
    this.loopBounds(minX, Math.max(0, yb), maxX, yTop, SDF_CAP + 0.4, (_ix, _iy, idx, wx, wy) => {
      this.unionAt(idx, trapInsideSdf(wx, wy, xBot0, xBot1, yb, xTop0, xTop1, yTop, rad));
    });
  }

  addCircle(cx: number, cy: number, r: number): void {
    this.loopBounds(cx - r, cy - r, cx + r, cy + r, SDF_CAP + 0.3, (_ix, _iy, idx, wx, wy) => {
      this.unionAt(idx, r - Math.hypot(wx - cx, wy - cy));
    });
  }

  cutCircle(cx: number, cy: number, r: number): void {
    this.loopBounds(cx - r, cy - r, cx + r, cy + r, SDF_CAP + 0.3, (_ix, _iy, idx, wx, wy) => {
      this.cutAt(idx, r - Math.hypot(wx - cx, wy - cy));
    });
  }

  addEllipse(cx: number, cy: number, rx: number, ry: number): void {
    const scale = Math.min(rx, ry);
    this.loopBounds(cx - rx, cy - ry, cx + rx, cy + ry, SDF_CAP + 0.3, (_ix, _iy, idx, wx, wy) => {
      const k = Math.hypot((wx - cx) / rx, (wy - cy) / ry);
      this.unionAt(idx, (1 - k) * scale);
    });
  }

  addCapsule(ax: number, ay: number, bx: number, by: number, r: number): void {
    const x0 = Math.min(ax, bx) - r;
    const x1 = Math.max(ax, bx) + r;
    const y0 = Math.min(ay, by) - r;
    const y1 = Math.max(ay, by) + r;
    this.loopBounds(x0, y0, x1, y1, SDF_CAP + 0.3, (_ix, _iy, idx, wx, wy) => {
      this.unionAt(idx, capsuleInsideSdf(wx, wy, ax, ay, bx, by, r));
    });
  }

  /** 自然圆弧石拱桥（上方略呈优雅微拱可步行，下方为流畅圆拱桥洞） */
  addArchBridge(
    x0: number,
    x1: number,
    deckY: number,
    archHump = 1.15,
    deckThick = 1.65,
    undersideDrop = 2.6
  ): void {
    const cx = (x0 + x1) * 0.5;
    const halfSpan = Math.max(1.2, (x1 - x0) * 0.5);
    const minY = deckY - deckThick - undersideDrop - 1.2;
    const maxY = deckY + archHump + 0.8;
    this.loopBounds(x0, minY, x1, maxY, SDF_CAP + 0.4, (_ix, _iy, idx, wx, wy) => {
      const nx = (wx - cx) / halfSpan;
      const clampedNx = clamp(nx, -1, 1);
      const archCurve = 1 - clampedNx * clampedNx; // 中心 = 1，两端 = 0
      const topY = deckY + archHump * archCurve;
      const botY = topY - deckThick - undersideDrop * (1 - archCurve) * (1 - archCurve);
      const midY = (topY + botY) * 0.5;
      const halfH = Math.max(0.35, (topY - botY) * 0.5);
      const dx = Math.abs(wx - cx) - halfSpan;
      const dy = Math.abs(wy - midY) - halfH;
      const out = Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
      const inside = Math.min(Math.max(dx, dy), 0);
      this.unionAt(idx, -(out + inside));
    });
  }

  /** 自然连续起伏山坡/丘陵/海岸礁台（带平滑左右陡岸过渡） */
  addHill(
    x0: number,
    x1: number,
    baseY: number,
    topFn: (wx: number, t: number) => number,
    bevelEdge = 1.1
  ): void {
    const yb = baseY <= 0.05 ? -0.8 : baseY;
    let maxY = baseY + 1;
    for (let k = 0; k <= 24; k++) {
      const t = k / 24;
      const y = topFn(x0 + (x1 - x0) * t, t);
      if (y > maxY) maxY = y;
    }
    this.loopBounds(x0, Math.max(0, yb), x1, maxY, SDF_CAP + 0.5, (_ix, _iy, idx, wx, wy) => {
      const t = clamp((wx - x0) / Math.max(0.1, x1 - x0), 0, 1);
      const edgeL = clamp((wx - x0) / bevelEdge, 0, 1);
      const edgeR = clamp((x1 - wx) / bevelEdge, 0, 1);
      const edgeFade = Math.min(edgeL, edgeR);
      const smoothEdge = edgeFade * edgeFade * (3 - 2 * edgeFade);
      const rawTop = topFn(wx, t);
      const topY = yb + (rawTop - yb) * (0.35 + 0.65 * smoothEdge);
      const dSide = Math.min(wx - x0, x1 - wx);
      const dTop = topY - wy;
      const dBot = wy - yb;
      const d = Math.min(dSide, dTop, dBot);
      this.unionAt(idx, d);
    });
  }

  /** 浮空悬岛：顶部宽平微圆润可安全站立，底部呈自然锥形悬岩倒垂 */
  addFloatingIsle(cx: number, topY: number, halfW: number, depth: number): void {
    const x0 = cx - halfW;
    const x1 = cx + halfW;
    const y0 = topY - depth;
    this.loopBounds(x0, y0, x1, topY, SDF_CAP + 0.4, (_ix, _iy, idx, wx, wy) => {
      const nx = clamp((wx - cx) / Math.max(0.2, halfW), -1.4, 1.4);
      const absX = Math.abs(nx);
      // 顶缘柔和圆角微收
      const topDrop = absX > 0.82 ? Math.pow((absX - 0.82) / 0.18, 2) * 0.35 : 0;
      const localTop = topY - topDrop;
      // 底部呈优雅多瓣锥形垂岩（带细微悬石波折）
      const keel = Math.max(0, 1 - absX * absX);
      const crag = 1 + 0.12 * Math.sin(nx * 5.2 + cx * 0.4);
      const localBot = topY - Math.max(0.55, depth * Math.pow(keel, 0.72) * crag);
      const dSide = (1 - absX) * halfW;
      const dVert = Math.min(localTop - wy, wy - localBot);
      this.unionAt(idx, Math.min(dSide, dVert));
    });
  }

  /** 弧形拱门洞窟切割（同时可选自动绘制深邃洞窟背墙！） */
  cutArch(
    cx: number,
    baseY: number,
    halfW: number,
    totalH: number,
    paintBackwall = false
  ): void {
    this.loopBounds(cx - halfW, baseY, cx + halfW, baseY + totalH, SDF_CAP + 0.4, (_ix, _iy, idx, wx, wy) => {
      const d = archInsideSdf(wx, wy, cx, baseY, halfW, totalH);
      if (paintBackwall && d > -0.24) {
        this.t.backwall[idx] = 1;
      }
      this.cutAt(idx, d);
    });
  }

  /** 显式绘制建筑/船舱/神殿凹陷背墙（不阻挡任何物理碰撞） */
  paintBackwallRect(x0: number, y0: number, x1: number, y1: number): void {
    this.loopBounds(x0, y0, x1, y1, 0.15, (_ix, _iy, idx, wx, wy) => {
      if (wx >= x0 && wx <= x1 && wy >= y0 && wy <= y1) {
        this.t.backwall[idx] = 1;
      }
    });
  }

  paintBackwallArch(cx: number, baseY: number, halfW: number, totalH: number): void {
    this.loopBounds(cx - halfW, baseY, cx + halfW, baseY + totalH, 0.2, (_ix, _iy, idx, wx, wy) => {
      if (archInsideSdf(wx, wy, cx, baseY, halfW, totalH) > -0.15) {
        this.t.backwall[idx] = 1;
      }
    });
  }

  /** 沿实体岩壁施加柔和有机波动起伏（保留水平可站平台平整，避免陡锯齿） */
  applyOrganicSculpt(rng: Rng, cliffAmp: number, topWaveAmp = 0): void {
    const { fnx, fny, fstep, halfW, sdf } = this.t;
    const p1 = rng.range(0, Math.PI * 2);
    const p2 = rng.range(0, Math.PI * 2);
    const p3 = rng.range(0, Math.PI * 2);
    const copy = new Float32Array(sdf);
    for (let iy = 1; iy < fny - 2; iy++) {
      const wy = iy * fstep;
      const row = iy * fnx;
      for (let ix = 1; ix < fnx - 2; ix++) {
        const idx = row + ix;
        const v = copy[idx];
        if (Math.abs(v) > 1.15) continue;
        // 估算垂直梯度：顶面附近 (dy < -0.5) 控制更克制，让角色行走平滑
        const dy = (copy[idx + fnx] - copy[idx - fnx]) / (2 * fstep);
        const isTopFace = dy < -0.45;
        const wx = -halfW + ix * fstep;
        const n =
          Math.sin(wx * 0.42 + wy * 0.58 + p1) * 0.52 +
          Math.cos(wx * 0.88 - wy * 0.72 + p2) * 0.30 +
          Math.sin((wx + wy) * 1.45 + p3) * 0.18;
        const amp = isTopFace ? topWaveAmp : cliffAmp;
        if (amp > 0.001) {
          sdf[idx] = clamp(v + n * amp, -SDF_CAP, SDF_CAP);
        }
      }
    }
  }
}

export class Terrain {
  seed: number;
  mapId: MapId;
  sizeClass: MapSizeClass;
  biome: BiomeId;
  archetype: 0 | 1 | 2;
  mirrored: boolean;
  microVariant: boolean;
  initialWaterY: number;

  /** 动态地图几何与网格尺度（支持紧凑 39m ~ 宽幅 73m ~ 高耸 34m 五档尺寸） */
  gw: number;
  gh: number;
  fstep: number;
  fnx: number;
  fny: number;
  worldW: number;
  worldH: number;
  halfW: number;

  /** 兼容粗网格读取（gw×gh，0=空气，1=表层盖板，2=中层岩土，3=深层基岩） */
  cells: Uint8Array;
  /** fnx×fny 连续有符号距离场：> 0 为实体内部，<= 0 为空气 */
  sdf: Float32Array;
  /** fnx×fny 材质场：1=表层草盖/积雪/钢板/沙顶/黑曜壳，2=中层岩土，3=深层基岩，4=战术钢梁，5=极寒海面冰层 */
  fmat: Uint8Array;
  /** fnx×fny 爆炸烧灼度场（0..1，用于渲染弹坑边缘焦黑炭化与余烬层） */
  scorch: Float32Array;
  /** fnx×fny 凹陷洞窟/建筑背墙掩码（0=透空，1=深邃凹陷背墙，纯视觉不参与碰撞） */
  backwall: Uint8Array;
  /** 当前海面是否被【极寒冰封泵】冻结为实体可站立冰层 */
  iceFrozen: boolean;
  iceY: number;
  version: number;

  // 可复用 BFS 临时缓冲（消除每次爆炸挖坑分配 400KB+ 临时数组导致的移动端 GC 抖动）
  private bfsVisited: Uint8Array;
  private bfsQueue: Int32Array;
  private bfsComp: Int32Array;

  constructor(
    seed: number,
    forcedBiomeOrOpts?: BiomeId | TerrainOpts,
    forcedMapId?: MapId,
    forcedMicroVariant?: boolean,
  ) {
    this.seed = seed | 0;
    const baseOpts: TerrainOpts =
      typeof forcedBiomeOrOpts === 'string'
        ? { biome: forcedBiomeOrOpts }
        : (forcedBiomeOrOpts ?? {});
    const opts: TerrainOpts = {
      ...baseOpts,
      mapId: forcedMapId ?? baseOpts.mapId,
      microVariant: forcedMicroVariant ?? baseOpts.microVariant,
    };

    this.mapId = opts.mapId ?? pickMapForSeed(this.seed, opts.biome);
    const spec = getMapSpec(this.mapId);
    const dims = MAP_SIZE_DIMS[spec.sizeClass];

    this.sizeClass = spec.sizeClass;
    this.biome = opts.biome ?? spec.biome;
    this.archetype = spec.archetype;
    this.microVariant = !!opts.microVariant;
    this.initialWaterY = spec.waterY;

    this.gw = dims.gw;
    this.gh = dims.gh;
    this.fstep = dims.fstep;
    this.fnx = dims.fnx;
    this.fny = dims.fny;
    this.worldW = dims.worldW;
    this.worldH = dims.worldH;
    this.halfW = dims.halfW;

    this.cells = new Uint8Array(this.gw * this.gh);
    this.sdf = new Float32Array(this.fnx * this.fny);
    this.fmat = new Uint8Array(this.fnx * this.fny);
    this.scorch = new Float32Array(this.fnx * this.fny);
    this.backwall = new Uint8Array(this.fnx * this.fny);
    this.bfsVisited = new Uint8Array(this.fnx * this.fny);
    this.bfsQueue = new Int32Array(this.fnx * this.fny);
    this.bfsComp = new Int32Array(this.fnx * this.fny);
    this.iceFrozen = false;
    this.iceY = 0;
    this.version = 1;

    const rng = new Rng(this.seed ^ 0x4f1bbcdc);
    this.mirrored = this.microVariant && spec.allowMirror && rng.chance(0.5);

    this.generateMap(rng);
    if (this.mirrored) {
      this.mirrorHorizontally();
    }
    this.cleanFloatingFragments([]);
    this.assignMaterialLayers();
    this.syncCoarseCells();
  }

  private mirrorHorizontally(): void {
    const { fnx, fny, sdf, backwall } = this;
    const halfCols = fnx >> 1;
    for (let iy = 0; iy < fny; iy++) {
      const row = iy * fnx;
      for (let ix = 0; ix < halfCols; ix++) {
        const opp = fnx - 1 - ix;
        const tmpS = sdf[row + ix];
        sdf[row + ix] = sdf[row + opp];
        sdf[row + opp] = tmpS;

        const tmpB = backwall[row + ix];
        backwall[row + ix] = backwall[row + opp];
        backwall[row + opp] = tmpB;
      }
    }
  }

  /** 构建 12 张各具形态、尺寸、主题与策略的手工精品地图 */
  private generateMap(rng: Rng): void {
    this.sdf.fill(-SDF_CAP);
    this.scorch.fill(0);
    this.backwall.fill(0);

    const sc = new SdfSculptor(this);
    const spec = getMapSpec(this.mapId);
    const mv = this.microVariant ? 1 : 0;
    const shiftA = mv ? rng.range(-0.55, 0.55) : 0;
    const shiftB = mv ? rng.range(-0.45, 0.45) : 0;

    switch (this.mapId) {
      case 'village_arch': {
        // 1) 双桥翡翠湾（56×28 标准 · 阳光翠礁）：自然双丘草坡 + 弧形罗马石拱高桥 + 桥洞浅礁 + 双翼溶洞
        sc.addHill(-25.4, -8.4, 0, (x, t) => {
          const ridge = 7.4 + 4.4 * Math.sin(t * Math.PI * 0.92) + (x < -14 ? 3.4 * Math.min(1, (-14 - x) / 6.5) : 0);
          return ridge + Math.sin(x * 0.45) * 0.32;
        }, 1.4);
        sc.addRoundBox(-24.8, 0, -17.4, 15.2 + shiftA * 0.5, 0.65);

        sc.addHill(8.4, 25.4, 0, (x, t) => {
          const ridge = 7.6 + 4.5 * Math.sin(t * Math.PI * 0.92) + (x > 14 ? 3.5 * Math.min(1, (x - 14) / 6.5) : 0);
          return ridge + Math.cos(x * 0.42) * 0.32;
        }, 1.4);
        sc.addRoundBox(17.4, 0, 24.8, 15.6 + shiftB * 0.5, 0.65);

        // 双翼山腰弧顶溶洞（带深邃洞壁背墙）
        sc.cutArch(-15.6, 6.2, 3.2, 3.3, true);
        sc.cutArch(15.6, 6.4, 3.2, 3.3, true);

        // 中央圆弧高架石拱桥（横跨两岛！炸断桥面送敌鹅直接入海）
        sc.addTrap(-13.4, -10.0, 0, -12.6, -10.4, 15.0, 0.35);
        sc.addTrap(10.0, 13.4, 0, 10.4, 12.6, 15.0, 0.35);
        sc.addArchBridge(-12.2, 12.2, 14.8 + shiftA * 0.35, 1.45, 1.55, 2.8);

        // 桥下海湾浅礁孤岛（低位伏击/油桶阵地）
        sc.addTrap(-5.2, 5.2, 0, -4.3, 4.3, 6.9 + shiftB * 0.4, 0.55);
        sc.applyOrganicSculpt(rng, 0.20, mv ? spec.variantAmp * 0.55 : 0.08);
        break;
      }

      case 'twin_atolls': {
        // 2) 袖珍礁斗场（39.2×24.5 紧凑 · 阳光翠礁）：紧凑双圆礁 + 脆弱木石低桥 + 高空浮礁狙击台
        sc.addTrap(-17.4, -4.2, 0, -16.6, -4.8, 7.6 + shiftA * 0.3, 0.62);
        sc.addRoundBox(-17.0, 6.8, -10.4, 11.4 + shiftA * 0.4, 0.58);
        sc.addTrap(4.2, 17.4, 0, 4.8, 16.6, 7.8 + shiftB * 0.3, 0.62);
        sc.addRoundBox(10.4, 6.8, 17.0, 11.8 + shiftB * 0.4, 0.58);

        // 纤细海面连桥（1.35m 厚，一发手雷直接炸断）
        sc.addArchBridge(-5.4, 5.4, 7.6, 0.65, 1.35, 1.1);
        // 高空苔藓悬岩孤台（跳台抢点王座）
        sc.addFloatingIsle(0 + shiftA * 0.6, 15.8 + shiftB * 0.4, 3.8, 2.7);
        sc.applyOrganicSculpt(rng, 0.18, mv ? spec.variantAmp * 0.5 : 0.07);
        break;
      }

      case 'windmill_hills': {
        // 3) 风车梯田坡（72.8×28 宽幅 · 阳光翠礁）：73米史诗绵延四重绿坡 + 山腰通透拱洞 + 海湾浅礁
        // 西岸高坡风车丘
        sc.addHill(-34.2, -14.8, 0, (x) => {
          const u = (x + 34.2) / 19.4;
          return 7.8 + 8.0 * Math.pow(Math.sin(Math.min(1, u * 1.12) * Math.PI * 0.85), 1.15) + Math.sin(x * 0.35) * 0.42;
        }, 1.6);
        // 中央双峰宽广丘陵岛
        sc.addHill(-11.2, 11.2, 0, (x) => {
          const t = (x + 11.2) / 22.4;
          const twin = 11.2 + 3.4 * Math.sin(t * Math.PI) + 1.8 * Math.cos((t - 0.25) * Math.PI * 2);
          return twin + shiftA * 0.4;
        }, 1.5);
        // 中央山腹拱顶穿山洞（带背墙与洞内平地）
        sc.cutArch(0, 5.8, 4.8, 3.6, true);
        // 东岸灯塔梯田丘
        sc.addHill(14.8, 34.2, 0, (x) => {
          const u = (34.2 - x) / 19.4;
          return 8.0 + 8.2 * Math.pow(Math.sin(Math.min(1, u * 1.12) * Math.PI * 0.85), 1.15) + Math.cos(x * 0.32) * 0.42;
        }, 1.6);
        // 两道海峡中的低矮踏脚礁石
        sc.addTrap(-14.6, -11.2, 0, -14.0, -11.7, 5.8, 0.42);
        sc.addTrap(11.2, 14.6, 0, 11.7, 14.0, 6.0, 0.42);
        sc.applyOrganicSculpt(rng, 0.22, mv ? spec.variantAmp * 0.55 : 0.10);
        break;
      }

      case 'rust_drydock': {
        // 4) 双坞断桥港（56×28 标准 · 锈铁废坞）：对称钢坞码头 + 中央装甲龙门防空舱（深邃工业背墙）
        // 西侧码头泊位
        sc.addTrap(-25.4, -12.2, 0, -25.0, -12.4, 7.6, 0.34);
        sc.addRoundBox(-25.2, 6.8, -17.6, 13.4 + shiftA * 0.4, 0.32);
        // 中央装甲干船坞要塞
        sc.addTrap(-9.2, 9.2, 0, -8.8, 8.8, 7.0, 0.32);
        sc.addRoundBox(-8.8, 6.4, -5.8, 16.4, 0.28);
        sc.addRoundBox(5.8, 6.4, 8.8, 16.4, 0.28);
        // 顶层钢桁大桥 + 上层指挥台
        sc.addArchBridge(-9.4, 9.4, 15.8 + shiftB * 0.3, 0.75, 1.95, 1.4);
        sc.addRoundBox(-4.4, 16.8, 4.4, 19.4, 0.30);
        // 内部工业防空暗舱背墙 + 中央维修高台
        sc.paintBackwallRect(-6.4, 6.6, 6.4, 15.8);
        sc.addRoundBox(-2.8, 6.4, 2.8, 9.4, 0.28);
        // 东侧码头泊位
        sc.addTrap(12.2, 25.4, 0, 12.4, 25.0, 7.8, 0.34);
        sc.addRoundBox(17.6, 6.8, 25.2, 13.8 + shiftB * 0.4, 0.32);
        sc.applyOrganicSculpt(rng, 0.08, mv ? 0.06 : 0.0);
        break;
      }

      case 'iron_battleship': {
        // 5) 巨舰接舷战（72.8×28 宽幅 · 锈铁废坞）：两艘巍峨钢铁战列舰隔海对轰！
        const buildShip = (dir: 1 | -1, yOff: number) => {
          // dir = +1 为左侧战舰（舰艏朝右 -5.2），dir = -1 为右侧战舰（舰艏朝左 +5.2）
          const x = (localX: number) => (dir > 0 ? -19.6 + localX : 19.6 - localX);
          const xMin = (a: number, b: number) => Math.min(x(a), x(b));
          const xMax = (a: number, b: number) => Math.max(x(a), x(b));
          // 船底吃水钢壳（梯形外飘舰艏 + 厚实舰尾）
          sc.addTrap(xMin(-13.8, 11.2), xMax(-13.8, 11.2), 0, xMin(-14.6, 14.2), xMax(-14.6, 14.2), 8.2 + yOff, 0.38);
          // 翘起装甲舰艏尖角
          sc.addCapsule(x(10.6), 7.6 + yOff, x(14.0), 9.2 + yOff, 0.95);
          // 舰尾高炮台
          sc.addRoundBox(xMin(-14.2, -8.8), 7.6 + yOff, xMax(-14.2, -8.8), 10.6 + yOff, 0.30);
          // 中央阶梯舰桥与雷达指挥塔
          sc.addRoundBox(xMin(-5.6, 3.8), 7.8 + yOff, xMax(-5.6, 3.8), 13.2 + yOff, 0.32);
          sc.addRoundBox(xMin(-3.4, 1.8), 12.8 + yOff, xMax(-3.4, 1.8), 17.2 + yOff, 0.28);
          // 舰腹装甲舱室（可供躲避空袭，配深钢舱背墙！）
          const c0 = xMin(-6.2, 5.2);
          const c1 = xMax(-6.2, 5.2);
          sc.paintBackwallRect(c0 - 0.3, 4.4, c1 + 0.3, 7.6 + yOff);
          sc.cutRoundBox(c0, 4.7, c1, 7.0 + yOff, 0.45);
          // 舰桥内部指挥舱窗洞
          const b0 = xMin(-3.6, 1.6);
          const b1 = xMax(-3.6, 1.6);
          sc.paintBackwallRect(b0 - 0.2, 9.0 + yOff, b1 + 0.2, 12.2 + yOff);
          sc.cutRoundBox(b0, 9.2 + yOff, b1, 11.8 + yOff, 0.40);
        };
        buildShip(1, shiftA * 0.3);
        buildShip(-1, shiftB * 0.3);
        // 海峡正中漂浮的补给浮船驳台（跳板/空投争夺点）
        sc.addTrap(-3.0, 3.0, 2.2, -3.4, 3.4, 5.8, 0.36);
        sc.applyOrganicSculpt(rng, 0.06, 0);
        break;
      }

      case 'crane_spire': {
        // 6) 钢塔吊机井（46.2×33.6 高耸 · 锈铁废坞）：三座高耸钢铁装卸塔 + 悬吊集装箱空中浮台
        // 左塔
        sc.addTrap(-21.2, -10.8, 0, -20.6, -11.4, 7.6, 0.34);
        sc.addRoundBox(-20.4, 7.0, -14.8, 15.2, 0.30);
        sc.addRoundBox(-20.8, 14.4, -12.6, 16.4, 0.28);
        sc.addRoundBox(-19.8, 15.8, -15.4, 22.6 + shiftA * 0.4, 0.28);
        sc.addRoundBox(-20.6, 21.6 + shiftA * 0.4, -13.6, 23.4 + shiftA * 0.4, 0.26);
        // 右塔
        sc.addTrap(10.8, 21.2, 0, 11.4, 20.6, 7.8, 0.34);
        sc.addRoundBox(14.8, 7.0, 20.4, 15.6, 0.30);
        sc.addRoundBox(12.6, 14.8, 20.8, 16.8, 0.28);
        sc.addRoundBox(15.4, 16.2, 19.8, 23.0 + shiftB * 0.4, 0.28);
        sc.addRoundBox(13.6, 22.0 + shiftB * 0.4, 20.6, 23.8 + shiftB * 0.4, 0.26);
        // 中央擎天主钢塔（顶高 25.6m！）
        sc.addTrap(-7.4, 7.4, 0, -6.6, 6.6, 6.8, 0.34);
        sc.addRoundBox(-5.6, 6.2, -2.8, 15.4, 0.28);
        sc.addRoundBox(2.8, 6.2, 5.6, 15.4, 0.28);
        sc.addRoundBox(-6.6, 14.2, 6.6, 16.4, 0.30);
        sc.addRoundBox(-4.4, 15.8, 4.4, 24.4, 0.30);
        sc.addRoundBox(-6.0, 23.6, 6.0, 25.8, 0.30);
        sc.cutRoundBox(-2.0, 17.6, 2.0, 21.6, 0.35);
        // 两座高空悬吊集装箱浮台
        sc.addRoundBox(-12.2, 18.6 + shiftA * 0.5, -7.4, 20.6 + shiftA * 0.5, 0.30);
        sc.addRoundBox(7.4, 19.2 + shiftB * 0.5, 12.2, 21.2 + shiftB * 0.5, 0.30);
        sc.applyOrganicSculpt(rng, 0.06, 0);
        break;
      }

      case 'frost_cavern': {
        // 7) 极光冰窟谷（56×28 标准 · 极光冰峡）：双侧冰崖 + 宏伟弧顶冰穹（防空袭）+ 深蓝冰洞秘境
        // 底层连绵冰底床
        sc.addTrap(-25.8, 25.8, 0, -24.8, 24.8, 6.6, 0.55);
        // 左右巍峨冰川侧崖与高位雪台
        sc.addHill(-25.6, -11.6, 4.0, (_x, t) => 15.6 - t * t * 3.8 + shiftA * 0.35, 1.2);
        sc.addHill(11.6, 25.6, 4.0, (_x, t) => 11.8 + (1 - (1 - t) * (1 - t)) * 4.0 + shiftB * 0.35, 1.2);

        // 横跨中央的巨型圆弧冰川穹顶（阻挡空袭，上层可跑位，下层是宽大冰洞！）
        sc.addArchBridge(-15.8, 15.8, 17.6, 2.8, 2.35, 4.2);

        // 冰窟深蓝背墙 + 宽大双层弧形冰洞 + 两侧进洞入口
        sc.paintBackwallArch(0, 5.4, 13.8, 12.6);
        sc.cutArch(0, 6.2, 12.6, 10.6, true);
        sc.cutRoundBox(-16.2, 6.6, -9.8, 10.6, 0.9);
        sc.cutRoundBox(9.8, 6.6, 16.2, 10.6, 0.9);

        // 冰洞内部中央水晶冰台 + 两侧护栏雪阶
        sc.addTrap(-4.4, 4.4, 5.4, -3.6, 3.6, 9.6 + shiftA * 0.3, 0.48);
        sc.addTrap(-11.4, -6.2, 5.4, -10.8, -6.8, 7.8, 0.40);
        sc.addTrap(6.2, 11.4, 5.4, 6.8, 10.8, 7.8, 0.40);

        // 冰窟外海沟截断（让冰洞两侧保留惊险冰海落水风险！）
        sc.cutRoundBox(-19.2, -1.0, -15.6, 6.8, 0.4);
        sc.cutRoundBox(15.6, -1.0, 19.2, 6.8, 0.4);
        sc.applyOrganicSculpt(rng, 0.24, mv ? spec.variantAmp * 0.5 : 0.09);
        break;
      }

      case 'glacier_peaks': {
        // 8) 碎冰浮岛阵（39.2×24.5 紧凑 · 极光冰峡）：6 块晶莹浮冰岛，薄脆高危秒杀乱斗！
        sc.addTrap(-17.4, -8.2, 0, -16.8, -8.6, 7.6 + shiftA * 0.3, 0.52);
        sc.addTrap(8.2, 17.4, 0, 8.6, 16.8, 7.8 + shiftB * 0.3, 0.52);
        // 中下薄冰浮排
        sc.addFloatingIsle(0, 6.6, 4.4, 2.7);
        // 中层左右浮冰悬台
        sc.addFloatingIsle(-10.8 + shiftA * 0.4, 13.4, 4.4, 2.8);
        sc.addFloatingIsle(10.8 + shiftB * 0.4, 13.8, 4.4, 2.8);
        // 顶层冰冠浮峰
        sc.addFloatingIsle(0 + shiftB * 0.4, 17.8, 4.8, 3.1);
        sc.applyOrganicSculpt(rng, 0.22, mv ? spec.variantAmp * 0.5 : 0.08);
        break;
      }

      case 'dune_pyramid': {
        // 9) 法老金字塔（46.2×33.6 高耸 · 金沙遗迹）：五阶巍峨金字塔神殿 + 弧顶法老密室 + 两侧绿洲沙丘
        // 五级阶梯金字塔主体（巍峨耸立至 24.4m！）
        const steps: Array<[number, number, number]> = [
          [13.4, 0, 7.6],
          [11.2, 7.0, 11.6],
          [8.8, 11.0, 15.8],
          [6.2, 15.2, 20.0],
          [3.6, 19.4, 24.2 + shiftA * 0.35],
        ];
        for (const [hw, y0, y1] of steps) {
          sc.addTrap(-hw - 0.35, hw + 0.35, y0, -hw, hw, y1, 0.32);
        }
        // 金字塔内藏弧顶法老密室与左右暗道
        sc.paintBackwallArch(0, 6.8, 6.4, 7.4);
        sc.paintBackwallRect(-12.2, 7.2, 12.2, 10.6);
        sc.cutArch(0, 7.4, 5.6, 6.4, true);
        sc.cutRoundBox(-12.6, 7.6, -4.6, 10.5, 0.72);
        sc.cutRoundBox(4.6, 7.6, 12.6, 10.5, 0.72);
        // 密室中央石棺台
        sc.addRoundBox(-2.2, 6.8, 2.2, 8.9, 0.28);

        // 左右两座柔和蜿蜒的沙漠绿洲沙丘岛
        sc.addHill(-21.6, -15.2, 0, (_x, t) => 7.4 + 2.6 * Math.sin(t * Math.PI) + (1 - t) * 2.2, 1.1);
        sc.addHill(15.2, 21.6, 0, (_x, t) => 7.4 + 2.6 * Math.sin(t * Math.PI) + t * 2.4, 1.1);
        sc.applyOrganicSculpt(rng, 0.16, mv ? 0.08 : 0.04);
        break;
      }

      case 'canyon_arches': {
        // 10) 赤石双拱峡（72.8×28 宽幅 · 金沙遗迹）：科罗拉多式巨型风蚀双层天然红岩大拱门！
        // 西侧巨岩平顶方山（Mesa）
        sc.addTrap(-34.2, -20.0, 0, -32.6, -21.2, 9.2, 0.65);
        sc.addTrap(-33.4, -22.8, 8.4, -31.8, -24.2, 16.6 + shiftA * 0.4, 0.65);
        // 中央风蚀蘑菇柱岩岛（下窄上宽奇观！）
        sc.addTrap(-8.8, 8.8, 0, -6.2, 6.2, 8.0, 0.60);
        sc.addTrap(-5.8, 5.8, 7.2, -7.8, 7.8, 15.8 + shiftB * 0.4, 0.65);
        // 东侧巨岩平顶方山
        sc.addTrap(20.0, 34.2, 0, 21.2, 32.6, 9.4, 0.65);
        sc.addTrap(22.8, 33.4, 8.6, 24.2, 31.8, 17.0 + shiftB * 0.4, 0.65);

        // 两座横跨大峡谷的巨型风蚀天然红岩弧拱（下方空旷透海！）
        sc.addArchBridge(-24.8, -6.2, 14.4, 2.2, 1.75, 3.6);
        sc.addArchBridge(6.2, 24.8, 14.6, 2.2, 1.75, 3.6);

        // 峡谷谷底两块绿洲砂岩低礁
        sc.addTrap(-17.8, -12.4, 0, -17.0, -13.2, 6.0, 0.48);
        sc.addTrap(12.4, 17.8, 0, 13.2, 17.0, 6.2, 0.48);
        sc.applyOrganicSculpt(rng, 0.28, mv ? spec.variantAmp * 0.55 : 0.12);
        break;
      }

      case 'sakura_sanctuary': {
        // 11) 浮樱云中阁（46.2×33.6 高耸 · 樱谷浮岛）：三层立体浮空樱岛 + 古石拱桥 + 云顶神社主岛
        // 底层左右庭院基岛
        sc.addTrap(-21.2, -10.0, 0, -20.2, -10.8, 7.8, 0.58);
        sc.addTrap(10.0, 21.2, 0, 10.8, 20.2, 8.0, 0.58);
        // 优雅纤细的园林月牙拱桥
        sc.addArchBridge(-11.4, 11.4, 8.2, 2.4, 1.45, 1.8);

        // 中层左右浮空樱花悬岛（自然锥形垂岩底）
        sc.addFloatingIsle(-13.4 + shiftA * 0.5, 15.8, 5.4, 4.0);
        sc.addFloatingIsle(13.4 + shiftB * 0.5, 16.2, 5.4, 4.0);

        // 高空中央云中神社浮岛（高 23.6m，居高临下俯瞰全谷！）
        sc.addFloatingIsle(0 + shiftA * 0.4, 23.6 + shiftB * 0.3, 7.6, 5.8);
        // 云中岛下侧小踏石浮礁（方便喷气包/后空翻立体逐级登顶！）
        sc.addFloatingIsle(-6.2, 18.8, 2.6, 2.0);
        sc.addFloatingIsle(6.2, 19.0, 2.6, 2.0);
        sc.applyOrganicSculpt(rng, 0.22, mv ? spec.variantAmp * 0.5 : 0.09);
        break;
      }

      case 'obsidian_citadel':
      default: {
        // 12) 黑曜鹅皇城（67.2×33.6 终局巨堡 · 赤火熔渊）：双翼前哨 + 熔火护城桥 + 中央三层鹅皇火山堡垒！
        // 西侧熔岩登陆前哨
        sc.addTrap(-31.6, -19.4, 0, -30.6, -20.2, 7.8, 0.48);
        sc.addRoundBox(-31.0, 7.0, -24.4, 13.6 + shiftA * 0.4, 0.40);
        // 东侧熔岩登陆前哨
        sc.addTrap(19.4, 31.6, 0, 20.2, 30.6, 8.0, 0.48);
        sc.addRoundBox(24.4, 7.0, 31.0, 14.2 + shiftB * 0.4, 0.40);

        // 两道跨越熔岩护城河的弧形黑曜石吊桥
        sc.addArchBridge(-21.2, -12.6, 11.4, 1.15, 1.55, 2.1);
        sc.addArchBridge(12.6, 21.2, 11.6, 1.15, 1.55, 2.1);

        // 中央巍峨黑曜鹅皇主堡
        sc.addTrap(-14.6, 14.6, 0, -13.6, 13.6, 8.2, 0.46);
        // 左右厚实城墙塔墩
        sc.addTrap(-13.8, -8.4, 7.4, -13.0, -8.8, 18.4, 0.38);
        sc.addTrap(8.4, 13.8, 7.4, 8.8, 13.0, 18.4, 0.38);
        // 中层宽阔堡垒主平台
        sc.addRoundBox(-13.2, 14.8, 13.2, 17.2, 0.36);
        // 下层熔炉大殿拱厅（深邃暗红城堡背墙 + 铁砧高台）
        sc.paintBackwallArch(0, 7.6, 9.2, 8.4);
        sc.cutArch(0, 8.0, 8.2, 6.8, true);
        sc.addRoundBox(-3.2, 7.2, 3.2, 10.2, 0.32);

        // 顶层巍峨吞天鹅皇王座高台（高 23.4m！）
        sc.addTrap(-7.4, 7.4, 16.6, -6.2, 6.2, 23.2 + shiftA * 0.3, 0.42);
        // 侧翼城垛护墙
        sc.addRoundBox(-13.4, 17.0, -10.8, 19.6, 0.30);
        sc.addRoundBox(10.8, 17.0, 13.4, 19.6, 0.30);
        sc.applyOrganicSculpt(rng, 0.16, mv ? 0.08 : 0.05);
        break;
      }
    }

    // 外圈左右与顶边封为空气，保证等值面水密闭合
    const { fnx, fny } = this;
    for (let iy = 0; iy < fny; iy++) {
      this.sdf[iy * fnx] = -1.0;
      this.sdf[iy * fnx + (fnx - 1)] = -1.0;
      this.backwall[iy * fnx] = 0;
      this.backwall[iy * fnx + (fnx - 1)] = 0;
    }
    for (let ix = 0; ix < fnx; ix++) {
      this.sdf[(fny - 1) * fnx + ix] = -1.0;
      this.backwall[(fny - 1) * fnx + ix] = 0;
    }

    // 防止采样恰好等于 0
    for (let i = 0; i < this.sdf.length; i++) {
      if (Math.abs(this.sdf[i]) < 1e-4) this.sdf[i] = -1e-4;
    }
  }

  /** 分配材质层：3 = 深层基岩（y <= 3.5m），2 = 中层岩土，1 = 朝天顶面厚草盖/雪顶/钢甲/沙顶（~0.72m 厚） */
  private assignMaterialLayers(): void {
    const { fnx, fny, fstep } = this;
    this.fmat.fill(2);
    for (let iy = 0; iy < fny; iy++) {
      const wy = iy * fstep;
      const row = iy * fnx;
      for (let ix = 0; ix < fnx; ix++) {
        this.fmat[row + ix] = wy <= 3.5 ? 3 : 2;
      }
    }

    const capSteps = Math.max(4, Math.round(0.72 / fstep));
    const minCapIy = Math.max(8, Math.round((this.initialWaterY + 0.55) / fstep));
    // 对每一列检测所有朝向天空的暴露顶面（包括坡面、拱桥面与洞内底面）
    for (let ix = 1; ix < fnx - 1; ix++) {
      for (let iy = minCapIy; iy < fny - 2; iy++) {
        const idx = iy * fnx + ix;
        if (this.sdf[idx] > 0 && this.sdf[(iy + 1) * fnx + ix] <= 0) {
          // 检查是否为局部顶面（上方至少有 0.6m 空间，避免贴洞顶误刷草皮）
          const headIy = Math.min(fny - 1, iy + Math.round(0.75 / fstep));
          if (this.sdf[headIy * fnx + ix] > 0) continue;
          for (let dy = -capSteps + 1; dy <= 1; dy++) {
            const ty = iy + dy;
            if (ty >= 0 && ty < fny) {
              const tidx = ty * fnx + ix;
              if (this.sdf[tidx] > -fstep * 1.2) {
                this.fmat[tidx] = 1;
              }
            }
          }
        }
      }
    }
  }

  /** 同步更新 gw×gh 兼容粗网格（支持传入局部脏区域包围盒，消除每次爆炸全表扫描） */
  private syncCoarseCells(gx0 = 0, gx1 = this.gw - 1, gy0 = 0, gy1 = this.gh - 1): void {
    const { gw, gh, fnx, fny, fstep, halfW } = this;
    const minGx = Math.max(0, gx0 | 0);
    const maxGx = Math.min(gw - 1, gx1 | 0);
    const minGy = Math.max(0, gy0 | 0);
    const maxGy = Math.min(gh - 1, gy1 | 0);
    for (let gy = minGy; gy <= maxGy; gy++) {
      const wy = (gy + 0.5) * CELL;
      const iy = clamp(Math.round(wy / fstep), 0, fny - 1);
      const row = gy * gw;
      const fRow = iy * fnx;
      for (let gx = minGx; gx <= maxGx; gx++) {
        const wx = -halfW + (gx + 0.5) * CELL;
        const ix = clamp(Math.round((wx + halfW) / fstep), 0, fnx - 1);
        if (this.sampleSdf(wx, wy) > 0) {
          this.cells[row + gx] = this.fmat[fRow + ix] || 2;
        } else {
          this.cells[row + gx] = 0;
        }
      }
    }
  }

  /** 双线性插值采样世界坐标 (x, y) 处的连续有符号距离（> 0 为实体，<= 0 为空气） */
  sampleSdf(x: number, y: number): number {
    if (y < 0 || y >= this.worldH) return -1;
    const fx = (x + this.halfW) / this.fstep;
    if (fx <= 0 || fx >= this.fnx - 1) return -1;
    const fy = y / this.fstep;
    if (fy < 0 || fy >= this.fny - 1) return -1;

    const ix = Math.floor(fx);
    const iy = Math.floor(fy);
    const tx = fx - ix;
    const ty = fy - iy;

    const r0 = iy * this.fnx + ix;
    const r1 = r0 + this.fnx;
    const v00 = this.sdf[r0];
    const v10 = this.sdf[r0 + 1];
    const v01 = this.sdf[r1];
    const v11 = this.sdf[r1 + 1];

    const b0 = v00 + (v10 - v00) * tx;
    const b1 = v01 + (v11 - v01) * tx;
    return b0 + (b1 - b0) * ty;
  }

  /** 读取粗网格材质（越界及高空返回 0） */
  at(gx: number, gy: number): number {
    const ix = gx | 0;
    const iy = gy | 0;
    if (ix < 0 || ix >= this.gw || iy < 0 || iy >= this.gh) return 0;
    return this.cells[iy * this.gw + ix];
  }

  /** 世界坐标碰撞判据（与 Marching Squares 渲染等值面 100% 重合；y >= worldH 为无阻挡高空） */
  solidWorld(x: number, y: number): boolean {
    return this.sampleSdf(x, y) > 0;
  }

  /** 计算 (x, y) 处指向空气外侧的平滑单位法线（供手雷、地雷与虫体沿圆弧弹坑壁反弹滚动） */
  normalWorld(x: number, y: number): { nx: number; ny: number } {
    const e = this.fstep;
    const dx = this.sampleSdf(x + e, y) - this.sampleSdf(x - e, y);
    const dy = this.sampleSdf(x, y + e) - this.sampleSdf(x, y - e);
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) return { nx: 0, ny: 1 };
    return { nx: -dx / len, ny: -dy / len };
  }

  /** 查询世界坐标 x 处最高实体顶面精确高度（无陆地返回 0） */
  surfaceY(x: number): number {
    const fx = (x + this.halfW) / this.fstep;
    if (fx <= 0 || fx >= this.fnx - 1) return 0;
    const ix = Math.floor(fx);
    const tx = fx - ix;
    const { fnx, fny, fstep } = this;

    const valAt = (iy: number) => {
      const idx = iy * fnx + ix;
      return this.sdf[idx] + (this.sdf[idx + 1] - this.sdf[idx]) * tx;
    };

    let prev = valAt(fny - 1);
    for (let iy = fny - 2; iy >= 0; iy--) {
      const cur = valAt(iy);
      if (cur > 0) {
        if (prev <= 0) {
          const t = cur / (cur - prev);
          return (iy + t) * fstep;
        }
        return (iy + 1) * fstep;
      }
      prev = cur;
    }
    return 0;
  }

  /** 收集所有可供角色/油桶/地雷安全站立的平缓台段（兼容平地、缓坡、拱桥与洞内下层平台！） */
  collectStandSpans(minY: number): Array<{ x0: number; x1: number; y: number }> {
    const spans: Array<{ x0: number; x1: number; y: number }> = [];
    const { fnx, fny, fstep, halfW } = this;
    const headClearSteps = Math.max(6, Math.round(1.18 / fstep));
    const minIy = Math.max(4, Math.ceil(minY / fstep));
    const maxIy = fny - headClearSteps - 2;

    // 1. 按列扫描每一层实体顶面，归并相邻坡度缓和的台段（兼容自然起伏丘陵与拱桥！）
    const colPoints: Array<Array<{ x: number; y: number }>> = [];
    const colStep = Math.max(1, Math.round(0.28 / fstep));

    for (let ix = 4; ix < fnx - 4; ix += colStep) {
      const wx = -halfW + ix * fstep;
      const pts: Array<{ x: number; y: number }> = [];
      for (let iy = minIy; iy < maxIy; iy++) {
        const v0 = this.sdf[iy * fnx + ix];
        const v1 = this.sdf[(iy + 1) * fnx + ix];
        if (v0 > 0 && v1 <= 0) {
          // 确认上方有足够净空容纳角色身高，且不是悬崖峭壁
          let clear = true;
          for (let h = 2; h <= headClearSteps; h += 2) {
            if (this.sdf[(iy + h) * fnx + ix] > 0) {
              clear = false;
              break;
            }
          }
          if (!clear) continue;
          const t = v0 / (v0 - v1);
          const wy = (iy + t) * fstep;
          if (wy <= minY) continue;
          const n = this.normalWorld(wx, wy + 0.04);
          if (n.ny >= 0.72) {
            pts.push({ x: wx, y: wy });
          }
        }
      }
      if (pts.length > 0) colPoints.push(pts);
    }

    // 2. 将水平相邻、高度差平滑（<= 0.42m）的落脚点串连为可用站立台段
    const activeRuns: Array<{ x0: number; lastX: number; lastY: number; sumY: number; count: number }> = [];
    const maxGapX = colStep * fstep * 1.65;

    for (const pts of colPoints) {
      const matched = new Set<number>();
      for (const p of pts) {
        let bestIdx = -1;
        let bestDy = 0.42;
        for (let i = 0; i < activeRuns.length; i++) {
          if (matched.has(i)) continue;
          const r = activeRuns[i];
          if (p.x - r.lastX > maxGapX) continue;
          const dy = Math.abs(p.y - r.lastY);
          if (dy <= bestDy) {
            bestDy = dy;
            bestIdx = i;
          }
        }
        if (bestIdx >= 0) {
          const r = activeRuns[bestIdx];
          r.lastX = p.x;
          r.lastY = p.y;
          r.sumY += p.y;
          r.count++;
          matched.add(bestIdx);
        } else {
          activeRuns.push({ x0: p.x, lastX: p.x, lastY: p.y, sumY: p.y, count: 1 });
          matched.add(activeRuns.length - 1);
        }
      }

      // 结算已中断的台段
      for (let i = activeRuns.length - 1; i >= 0; i--) {
        if (!matched.has(i)) {
          const r = activeRuns[i];
          if (r.lastX - r.x0 >= 1.25) {
            const x0 = r.x0 + 0.38;
            const x1 = r.lastX - 0.38;
            if (x1 > x0) {
              spans.push({ x0, x1, y: r.sumY / r.count });
            }
          }
          activeRuns.splice(i, 1);
        }
      }
    }

    for (const r of activeRuns) {
      if (r.lastX - r.x0 >= 1.25) {
        const x0 = r.x0 + 0.38;
        const x1 = r.lastX - 0.38;
        if (x1 > x0) {
          spans.push({ x0, x1, y: r.sumY / r.count });
        }
      }
    }

    // 兜底：若弹坑密集导致连续段过少，扫描表层单点平缓区
    if (spans.length === 0) {
      let runStart = -999;
      let runY = 0;
      let lastX = -999;
      for (let x = -halfW + 2; x <= halfW - 2; x += 0.35) {
        const sy = this.surfaceY(x);
        if (sy > minY) {
          if (runStart < -900 || Math.abs(sy - runY) > 0.45) {
            if (lastX - runStart >= 0.8) {
              spans.push({ x0: runStart, x1: lastX, y: runY });
            }
            runStart = x;
            runY = sy;
          }
          lastX = x;
        } else {
          if (runStart > -900 && lastX - runStart >= 0.8) {
            spans.push({ x0: runStart, x1: lastX, y: runY });
          }
          runStart = -999;
        }
      }
    }

    return spans;
  }

  /**
   * 圆形爆炸挖坑（CSG 连续圆弧减法 + 坑口焦黑烧灼带 + 悬空碎渣剥离飞石）
   */
  carve(cx: number, cy: number, radius: number): CraterCut {
    const chips: Array<{ x: number; y: number; mat: number }> = [];
    if (radius <= 0.2) return { cx, cy, radius, chips };

    const { fnx, fny, fstep, halfW } = this;
    const scorchBand = Math.min(0.56, Math.max(0.34, radius * 0.2));
    const margin = radius + scorchBand + 1.2;

    const ix0 = Math.max(1, Math.floor((cx + halfW - margin) / fstep));
    const ix1 = Math.min(fnx - 2, Math.ceil((cx + halfW + margin) / fstep));
    const iy0 = Math.max(0, Math.floor((cy - margin) / fstep));
    const iy1 = Math.min(fny - 2, Math.ceil((cy + margin) / fstep));

    let carvedAny = false;
    const chipStride = radius > 2.6 ? 4 : 3;

    for (let iy = iy0; iy <= iy1; iy++) {
      const wy = iy * fstep;
      const dy = wy - cy;
      const row = iy * fnx;
      for (let ix = ix0; ix <= ix1; ix++) {
        const wx = -halfW + ix * fstep;
        const dx = wx - cx;
        const dist = Math.hypot(dx, dy);
        const idx = row + ix;
        const old = this.sdf[idx];

        let dCircle = dist - radius;
        if (Math.abs(dCircle) < 1e-4) dCircle = -1e-4;

        if (dCircle < old) {
          if (old > 0 && dCircle < 0) {
            carvedAny = true;
            if (ix % chipStride === 0 && iy % chipStride === 0 && chips.length < 48) {
              chips.push({ x: wx, y: wy, mat: this.fmat[idx] || 2 });
            }
          }
          this.sdf[idx] = Math.max(-SDF_CAP, dCircle);
        }

        // 在新弹坑壁周围写入烧灼层，并剥去被炸开的草皮表层使坑内露出焦土岩石
        if (dist <= radius + scorchBand) {
          const s = clamp(1 - Math.max(0, dist - (radius - 0.08)) / (scorchBand + 0.08), 0, 1);
          if (s > this.scorch[idx]) {
            this.scorch[idx] = s;
          }
          if (dist <= radius + 0.24 && this.fmat[idx] === 1) {
            this.fmat[idx] = 2;
          }
        }
      }
    }

    if (carvedAny) {
      const cleanBox = this.cleanFloatingFragments(chips);
      let dIx0 = ix0;
      let dIx1 = ix1;
      let dIy0 = iy0;
      let dIy1 = iy1;
      if (cleanBox) {
        if (cleanBox.minIx < dIx0) dIx0 = cleanBox.minIx;
        if (cleanBox.maxIx > dIx1) dIx1 = cleanBox.maxIx;
        if (cleanBox.minIy < dIy0) dIy0 = cleanBox.minIy;
        if (cleanBox.maxIy > dIy1) dIy1 = cleanBox.maxIy;
      }
      const gx0 = Math.floor((dIx0 * fstep) / CELL) - 1;
      const gx1 = Math.ceil((dIx1 * fstep) / CELL) + 1;
      const gy0 = Math.floor((dIy0 * fstep) / CELL) - 1;
      const gy1 = Math.ceil((dIy1 * fstep) / CELL) + 1;
      this.syncCoarseCells(gx0, gx1, gy0, gy1);
      this.version++;
    }

    return { cx, cy, radius, chips };
  }

  /** 校验能否在 (cx, cy) 以倾角 angle 放置半长 halfLen、半厚 halfThick 的实体战术钢梁 */
  canPlaceGirder(
    cx: number,
    cy: number,
    angle: number,
    halfLen: number,
    halfThick: number,
    waterY: number,
    worms: ReadonlyArray<{ x: number; y: number; alive: boolean; bodyScale?: number }>
  ): boolean {
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    const marginX = this.halfW - 0.65;
    const minY = waterY + 0.12;
    const maxY = this.worldH - 0.9;

    // 1. 端点边界与水面检查
    for (const s of [-1, 0, 1]) {
      const px = cx + ca * halfLen * s;
      const py = cy + sa * halfLen * s;
      if (Math.abs(px) > marginX || py < minY || py > maxY) return false;
    }

    // 2. 禁止压中任何存活角色躯干（防止卡进钢梁）
    for (const w of worms) {
      if (!w.alive) continue;
      const sc = w.bodyScale || 1;
      const wx = w.x - cx;
      const wy = w.y + 0.44 * sc - cy;
      const lx = wx * ca + wy * sa;
      const ly = -wx * sa + wy * ca;
      const dx = Math.max(0, Math.abs(lx) - halfLen);
      const dy = Math.max(0, Math.abs(ly) - halfThick);
      if (Math.hypot(dx, dy) < 0.42 * sc) return false;
    }

    // 3. 至少部分暴露在空气中（不允许完全埋进实心山体内白费道具）
    let anyAir = false;
    for (let k = -2; k <= 2; k++) {
      const px = cx + ca * halfLen * (k * 0.45);
      const py = cy + sa * halfLen * (k * 0.45);
      if (!this.solidWorld(px, py)) {
        anyAir = true;
        break;
      }
    }
    return anyAir;
  }

  /** 将一段旋转战术钢梁实时焊接进连续 SDF 地形（可行走、挡弹、可被爆炸炸断，材质标记为 4=钢梁） */
  addGirder(
    cx: number,
    cy: number,
    angle: number,
    halfLen: number,
    halfThick: number
  ): void {
    const { fnx, fny, fstep, halfW } = this;
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    const boundR = Math.hypot(halfLen, halfThick) + SDF_CAP + 0.35;

    const ix0 = Math.max(1, Math.floor((cx + halfW - boundR) / fstep));
    const ix1 = Math.min(fnx - 2, Math.ceil((cx + halfW + boundR) / fstep));
    const iy0 = Math.max(0, Math.floor((cy - boundR) / fstep));
    const iy1 = Math.min(fny - 2, Math.ceil((cy + boundR) / fstep));

    const rad = Math.min(0.11, halfThick * 0.42);
    const bx = Math.max(0.05, halfLen - rad);
    const by = Math.max(0.04, halfThick - rad);

    for (let iy = iy0; iy <= iy1; iy++) {
      const wy = iy * fstep;
      const row = iy * fnx;
      for (let ix = ix0; ix <= ix1; ix++) {
        const wx = -halfW + ix * fstep;
        const dx = wx - cx;
        const dy = wy - cy;
        const lx = dx * ca + dy * sa;
        const ly = -dx * sa + dy * ca;
        const qx = Math.abs(lx) - bx;
        const qy = Math.abs(ly) - by;
        const out = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
        const inside = Math.min(Math.max(qx, qy), 0);
        let d = rad - (out + inside);
        if (Math.abs(d) < 1e-4) d = 1e-4;

        const idx = row + ix;
        if (d > this.sdf[idx]) {
          this.sdf[idx] = Math.min(SDF_CAP, d);
          if (d > -fstep * 1.4) {
            this.fmat[idx] = 4; // 战术钢梁专属金属材质
            this.scorch[idx] = 0;
          }
        }
      }
    }

    const gx0 = Math.floor((ix0 * fstep) / CELL) - 1;
    const gx1 = Math.ceil((ix1 * fstep) / CELL) + 1;
    const gy0 = Math.floor((iy0 * fstep) / CELL) - 1;
    const gy1 = Math.ceil((iy1 * fstep) / CELL) + 1;
    this.syncCoarseCells(gx0, gx1, gy0, gy1);
    this.version++;
  }

  /** 【极寒冰封泵】：沿当前水位冻结全海面为实体厚冰层（写入 SDF，fmat=5，可行走微溜冰且可被炮火炸穿冰窟窿！） */
  freezeSea(waterY: number, thick = 1.35): void {
    const { fnx, fny, fstep, halfW } = this;
    const yBot = Math.max(0.15, waterY - thick * 0.42);
    const yTop = Math.min(this.worldH - 2.0, waterY + thick * 0.58);
    const midY = (yBot + yTop) * 0.5;
    const halfH = Math.max(0.28, (yTop - yBot) * 0.5);
    const spanHalfX = halfW - 0.55;

    const iy0 = Math.max(1, Math.floor((yBot - SDF_CAP) / fstep));
    const iy1 = Math.min(fny - 2, Math.ceil((yTop + SDF_CAP) / fstep));

    for (let iy = iy0; iy <= iy1; iy++) {
      const wy = iy * fstep;
      const dy = Math.abs(wy - midY) - halfH;
      const row = iy * fnx;
      for (let ix = 1; ix < fnx - 1; ix++) {
        const wx = -halfW + ix * fstep;
        const dx = Math.abs(wx) - spanHalfX;
        const out = Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
        const inside = Math.min(Math.max(dx, dy), 0);
        let d = -(out + inside);
        if (Math.abs(d) < 1e-4) d = 1e-4;
        const idx = row + ix;
        // 仅填充原本的海面空气区，绝不覆盖已有岛礁岩石
        if (d > this.sdf[idx] && this.sdf[idx] <= 0.12) {
          this.sdf[idx] = Math.min(SDF_CAP, d);
          if (d > -fstep * 1.2) {
            this.fmat[idx] = 5;
            this.scorch[idx] = 0;
          }
        }
      }
    }

    this.iceFrozen = true;
    this.iceY = yTop;
    const gy0 = Math.floor((iy0 * fstep) / CELL) - 1;
    const gy1 = Math.ceil((iy1 * fstep) / CELL) + 1;
    this.syncCoarseCells(0, this.gw - 1, gy0, gy1);
    this.version++;
  }

  /** 海面冰层解冻：清除全部 fmat===5 冰体并返回冰渣粒子坐标 */
  thawSea(): Array<{ x: number; y: number; mat: number }> {
    const chips: Array<{ x: number; y: number; mat: number }> = [];
    if (!this.iceFrozen) return chips;
    const { fnx, fny, fstep, halfW } = this;
    let minIy = fny;
    let maxIy = 0;
    let count = 0;
    for (let iy = 1; iy < fny - 1; iy++) {
      const row = iy * fnx;
      for (let ix = 1; ix < fnx - 1; ix++) {
        const idx = row + ix;
        if (this.fmat[idx] === 5) {
          if (iy < minIy) minIy = iy;
          if (iy > maxIy) maxIy = iy;
          if (this.sdf[idx] > 0 && count % 18 === 0 && chips.length < 64) {
            chips.push({ x: -halfW + ix * fstep, y: iy * fstep, mat: 5 });
          }
          count++;
          this.sdf[idx] = -SDF_CAP;
          this.fmat[idx] = 0;
          this.scorch[idx] = 0;
        }
      }
    }
    this.iceFrozen = false;
    this.iceY = 0;
    if (minIy <= maxIy) {
      const gy0 = Math.floor((minIy * fstep) / CELL) - 1;
      const gy1 = Math.ceil((maxIy * fstep) / CELL) + 1;
      this.syncCoarseCells(0, this.gw - 1, gy0, gy1);
      this.version++;
    }
    return chips;
  }

  /** 检测 (wx, wy) 脚下是否为极寒海面冰层（驱动低摩擦滑冰物理） */
  isIceAt(wx: number, wy: number): boolean {
    if (!this.iceFrozen) return false;
    const ix = clamp(Math.round((wx + this.halfW) / this.fstep), 0, this.fnx - 1);
    const iy = clamp(Math.round((wy - 0.14) / this.fstep), 0, this.fny - 1);
    return this.fmat[iy * this.fnx + ix] === 5;
  }

  /** 校验定点传送目标点 (tx, ty) 是否在安全空域内（不入海、不越界、不嵌入实体岩壁） */
  canTeleportTo(tx: number, ty: number, waterY: number, bodyScale = 1): boolean {
    if (Math.abs(tx) > this.halfW - 0.85) return false;
    if (ty <= waterY + 0.35 || ty >= this.worldH - 1.1) return false;
    const r = 0.28 * bodyScale;
    const h = 0.86 * bodyScale;
    const checks: Array<[number, number]> = [
      [0, 0.08 * bodyScale],
      [-r, 0.16 * bodyScale],
      [r, 0.16 * bodyScale],
      [-r, h * 0.55],
      [r, h * 0.55],
      [0, h],
    ];
    for (const [ox, oy] of checks) {
      if (this.solidWorld(tx + ox, ty + oy)) return false;
    }
    return true;
  }

  /** 清理连环圆坑切出的细碎悬空残片（<= 48 个采样点 ≈ 0.9m²），复用 BFS 缓冲零 GC 分配 */
  private cleanFloatingFragments(
    chips: Array<{ x: number; y: number; mat: number }>
  ): { minIx: number; maxIx: number; minIy: number; maxIy: number } | null {
    const { fnx, fny, fstep, halfW } = this;
    const N = fnx * fny;
    const visited = this.bfsVisited;
    const queue = this.bfsQueue;
    const comp = this.bfsComp;
    visited.fill(0);

    let cleaned = false;
    let minIx = fnx;
    let maxIx = 0;
    let minIy = fny;
    let maxIy = 0;

    for (let start = 0; start < N; start++) {
      if (this.sdf[start] <= 0 || visited[start]) continue;
      visited[start] = 1;
      let qHead = 0,
        qTail = 0,
        compLen = 0;
      queue[qTail++] = start;
      let grounded = false;

      while (qHead < qTail) {
        const cur = queue[qHead++];
        comp[compLen++] = cur;
        const iy = (cur / fnx) | 0;
        const ix = cur - iy * fnx;
        if (iy <= 1) grounded = true;

        if (ix > 0) {
          const n = cur - 1;
          if (this.sdf[n] > 0 && !visited[n]) {
            visited[n] = 1;
            queue[qTail++] = n;
          }
        }
        if (ix + 1 < fnx) {
          const n = cur + 1;
          if (this.sdf[n] > 0 && !visited[n]) {
            visited[n] = 1;
            queue[qTail++] = n;
          }
        }
        if (iy > 0) {
          const n = cur - fnx;
          if (this.sdf[n] > 0 && !visited[n]) {
            visited[n] = 1;
            queue[qTail++] = n;
          }
        }
        if (iy + 1 < fny) {
          const n = cur + fnx;
          if (this.sdf[n] > 0 && !visited[n]) {
            visited[n] = 1;
            queue[qTail++] = n;
          }
        }
      }

      if (!grounded && compLen <= 48) {
        cleaned = true;
        for (let k = 0; k < compLen; k++) {
          const idx = comp[k];
          const iy = (idx / fnx) | 0;
          const ix = idx - iy * fnx;
          if (ix < minIx) minIx = ix;
          if (ix > maxIx) maxIx = ix;
          if (iy < minIy) minIy = iy;
          if (iy > maxIy) maxIy = iy;
          if (k % 4 === 0 && chips.length < 64) {
            chips.push({
              x: -halfW + ix * fstep,
              y: iy * fstep,
              mat: this.fmat[idx] || 2,
            });
          }
          this.sdf[idx] = -0.22;
        }
      }
    }
    return cleaned ? { minIx, maxIx, minIy, maxIy } : null;
  }

  /** 地形直线射线检测（支持从高空 y >= worldH 斜向下穿入网格，带二分精化命中点） */
  raycast(
    x0: number,
    y0: number,
    dx: number,
    dy: number,
    maxDist: number
  ): { hit: boolean; x: number; y: number; dist: number } {
    const len = Math.hypot(dx, dy);
    if (len < 1e-8 || maxDist <= 0) {
      return { hit: false, x: x0, y: y0, dist: 0 };
    }
    const ux = dx / len;
    const uy = dy / len;

    if (this.solidWorld(x0, y0)) {
      return { hit: true, x: x0, y: y0, dist: 0 };
    }

    const step = 0.06;
    let prevD = 0;
    for (let d = step; ; d += step) {
      const curD = d > maxDist ? maxDist : d;
      const cx = x0 + ux * curD;
      const cy = y0 + uy * curD;
      if (this.solidWorld(cx, cy)) {
        let lo = prevD;
        let hi = curD;
        for (let i = 0; i < 7; i++) {
          const mid = (lo + hi) * 0.5;
          if (this.solidWorld(x0 + ux * mid, y0 + uy * mid)) {
            hi = mid;
          } else {
            lo = mid;
          }
        }
        return {
          hit: true,
          x: x0 + ux * hi,
          y: y0 + uy * hi,
          dist: hi,
        };
      }
      if (curD >= maxDist) break;
      prevD = curD;
    }

    return {
      hit: false,
      x: x0 + ux * maxDist,
      y: y0 + uy * maxDist,
      dist: maxDist,
    };
  }
}
