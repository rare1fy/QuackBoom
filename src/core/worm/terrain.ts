// 连续符号距离场（SDF）可破坏地形：干净层叠岛礁结构 + 真实圆弧碗状爆炸弹坑与烧灼坑沿
import { BIOME_IDS, CELL, GH, GW, HALF_W, type BiomeId } from './data';
import { Rng } from './rng';

export interface CraterCut {
  cx: number;
  cy: number;
  radius: number;
  chips: Array<{ x: number; y: number; mat: number }>;
}

/** 高精度距离场网格：0.14m 步长，401×201 采样点精确覆盖 [-28, +28] × [0, 28] */
export const FSTEP = 0.14;
export const FNX = 401;
export const FNY = 201;

const MCELL = 0.7; // 初始岛礁构造模数（5 * 0.14m）

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** 轴对齐矩形的有符号内部距离（矩形内 > 0，矩形外 < 0） */
function boxInsideSdf(
  px: number,
  py: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): number {
  const inX = Math.min(px - x0, x1 - px);
  const inY = Math.min(py - y0, y1 - py);
  if (inX > 0 && inY > 0) {
    return Math.min(inX, inY);
  }
  const ox = Math.max(x0 - px, 0, px - x1);
  const oy = Math.max(y0 - py, 0, py - y1);
  return -Math.hypot(ox, oy);
}

export class Terrain {
  seed: number;
  biome: BiomeId;
  archetype: 0 | 1 | 2;
  /** 兼容粗网格读取（160×80，0=空气，1=表层盖板，2=中层岩土，3=深层基岩） */
  cells: Uint8Array;
  /** 401×201 连续有符号距离场：> 0 为实体内部，<= 0 为空气 */
  sdf: Float32Array;
  /** 401×201 材质场：1=表层草盖/钢板/黑曜壳，2=中层岩土，3=深层基岩 */
  fmat: Uint8Array;
  /** 401×201 爆炸烧灼度场（0..1，用于渲染弹坑边缘焦黑炭化与余烬层） */
  scorch: Float32Array;
  version: number;

  constructor(seed: number, forcedBiome?: BiomeId) {
    this.seed = seed | 0;
    const s = Math.abs(Math.trunc(seed));
    this.biome = forcedBiome ?? BIOME_IDS[s % 3];
    this.archetype = ((Math.floor(s / 3) + s) % 3) as 0 | 1 | 2;
    this.cells = new Uint8Array(GW * GH);
    this.sdf = new Float32Array(FNX * FNY);
    this.fmat = new Uint8Array(FNX * FNY);
    this.scorch = new Float32Array(FNX * FNY);
    this.version = 1;

    const rng = new Rng(this.seed);
    this.generateArchipelago(rng);
    this.syncCoarseCells();
  }

  /** 将宏块索引矩形对齐到半步长偏移坐标，避免网格顶点恰好落在 sdf === 0 上 */
  private addSolidRectM(mx0: number, my0: number, mx1: number, my1: number): void {
    const x0 = -HALF_W + mx0 * MCELL - 0.07;
    const x1 = -HALF_W + (mx1 + 1) * MCELL - 0.07;
    const y0 = my0 === 0 ? -0.5 : my0 * MCELL - 0.07;
    const y1 = (my1 + 1) * MCELL - 0.07;

    const ix0 = Math.max(1, Math.floor((x0 + HALF_W - 1.6) / FSTEP));
    const ix1 = Math.min(FNX - 2, Math.ceil((x1 + HALF_W + 1.6) / FSTEP));
    const iy0 = Math.max(0, Math.floor((y0 - 1.6) / FSTEP));
    const iy1 = Math.min(FNY - 2, Math.ceil((y1 + 1.6) / FSTEP));

    for (let iy = iy0; iy <= iy1; iy++) {
      const wy = iy * FSTEP;
      const row = iy * FNX;
      for (let ix = ix0; ix <= ix1; ix++) {
        const wx = -HALF_W + ix * FSTEP;
        const d = boxInsideSdf(wx, wy, x0, y0, x1, y1);
        if (d > this.sdf[row + ix]) {
          this.sdf[row + ix] = Math.min(1.6, d);
        }
      }
    }
  }

  private cutHoleRectM(mx0: number, my0: number, mx1: number, my1: number): void {
    const x0 = -HALF_W + mx0 * MCELL - 0.07;
    const x1 = -HALF_W + (mx1 + 1) * MCELL - 0.07;
    const y0 = my0 * MCELL - 0.07;
    const y1 = (my1 + 1) * MCELL - 0.07;

    const ix0 = Math.max(1, Math.floor((x0 + HALF_W - 1.6) / FSTEP));
    const ix1 = Math.min(FNX - 2, Math.ceil((x1 + HALF_W + 1.6) / FSTEP));
    const iy0 = Math.max(0, Math.floor((y0 - 1.6) / FSTEP));
    const iy1 = Math.min(FNY - 2, Math.ceil((y1 + 1.6) / FSTEP));

    for (let iy = iy0; iy <= iy1; iy++) {
      const wy = iy * FSTEP;
      const row = iy * FNX;
      for (let ix = ix0; ix <= ix1; ix++) {
        const wx = -HALF_W + ix * FSTEP;
        const dHole = -boxInsideSdf(wx, wy, x0, y0, x1, y1);
        if (dHole < this.sdf[row + ix]) {
          this.sdf[row + ix] = Math.max(-1.6, dHole);
        }
      }
    }
  }

  /** 按 3 种群岛原型生成干净利落的初始岛礁结构 */
  private generateArchipelago(rng: Rng): void {
    this.sdf.fill(-1.6);
    this.scorch.fill(0);

    if (this.archetype === 0) {
      // 原型 0：双岛高空长桥 + 掩体洞室
      const gapHalf = rng.int(4, 6);
      const leftEnd = 40 - gapHalf - 1;
      const rightStart = 40 + gapHalf;
      const baseH = rng.int(9, 10);
      const midH = baseH + 6;
      const topH = midH + 4;

      this.addSolidRectM(5, 0, leftEnd, baseH);
      this.addSolidRectM(8, baseH + 1, leftEnd - 4, midH);
      this.addSolidRectM(11, midH + 1, leftEnd - 9, topH);
      this.cutHoleRectM(16, baseH + 1, leftEnd - 4, baseH + 4);

      this.addSolidRectM(rightStart, 0, 74, baseH);
      this.addSolidRectM(rightStart + 4, baseH + 1, 71, midH);
      this.addSolidRectM(rightStart + 9, midH + 1, 68, topH);
      this.cutHoleRectM(rightStart + 4, baseH + 1, 63, baseH + 4);

      const pierL0 = 19,
        pierL1 = 22;
      const pierR0 = 57,
        pierR1 = 60;
      const bridgeY0 = topH + 3;
      const bridgeY1 = bridgeY0 + 2;
      this.addSolidRectM(pierL0, topH + 1, pierL1, bridgeY1);
      this.addSolidRectM(pierR0, topH + 1, pierR1, bridgeY1);
      this.addSolidRectM(pierL0, bridgeY0, pierR1, bridgeY1);
      this.addSolidRectM(36, bridgeY1 + 1, 43, bridgeY1 + 2);
    } else if (this.archetype === 1) {
      // 原型 1：三屿断水道 + 高塔台
      const baseL = rng.int(8, 9);
      const baseC = rng.int(10, 11);
      const baseR = rng.int(8, 9);

      this.addSolidRectM(5, 0, 24, baseL);
      this.addSolidRectM(5, baseL + 1, 18, baseL + 4);
      this.addSolidRectM(8, baseL + 5, 14, baseL + 12);
      this.addSolidRectM(6, baseL + 11, 17, baseL + 13);

      this.addSolidRectM(30, 0, 49, baseC);
      this.addSolidRectM(33, baseC + 1, 46, baseC + 7);
      this.addSolidRectM(31, baseC + 6, 48, baseC + 8);
      this.cutHoleRectM(37, baseC + 1, 42, baseC + 4);

      this.addSolidRectM(55, 0, 74, baseR);
      this.addSolidRectM(61, baseR + 1, 74, baseR + 4);
      this.addSolidRectM(65, baseR + 5, 71, baseR + 12);
      this.addSolidRectM(62, baseR + 11, 73, baseR + 13);
    } else {
      // 原型 2：中央多层堡垒 + 两侧庭院
      const sideH = rng.int(8, 9);
      const wallH = sideH + 5;
      const fortBase = rng.int(10, 11);

      this.addSolidRectM(5, 0, 22, sideH);
      this.addSolidRectM(5, sideH + 1, 10, wallH);

      this.addSolidRectM(27, 0, 52, fortBase);
      this.addSolidRectM(27, fortBase + 1, 31, fortBase + 6);
      this.addSolidRectM(48, fortBase + 1, 52, fortBase + 6);
      this.addSolidRectM(37, fortBase + 1, 42, fortBase + 2);
      this.addSolidRectM(27, fortBase + 7, 52, fortBase + 9);
      this.addSolidRectM(34, fortBase + 10, 45, fortBase + 13);

      this.addSolidRectM(57, 0, 74, sideH);
      this.addSolidRectM(69, sideH + 1, 74, wallH);
    }

    // 外圈左右与顶边封为空气，保证等值面闭合干净
    for (let iy = 0; iy < FNY; iy++) {
      this.sdf[iy * FNX] = -1.0;
      this.sdf[iy * FNX + (FNX - 1)] = -1.0;
    }
    for (let ix = 0; ix < FNX; ix++) {
      this.sdf[(FNY - 1) * FNX + ix] = -1.0;
    }

    // 防止极个别采样恰好为 0
    for (let i = 0; i < this.sdf.length; i++) {
      if (Math.abs(this.sdf[i]) < 1e-4) this.sdf[i] = -1e-4;
    }

    // 分配材质层：3 = 深层基岩（y <= 3.5m），2 = 中层岩土，1 = 裸露水平顶面厚草盖/钢板（约 0.72m 厚）
    this.fmat.fill(2);
    for (let iy = 0; iy < FNY; iy++) {
      const wy = iy * FSTEP;
      const row = iy * FNX;
      for (let ix = 0; ix < FNX; ix++) {
        if (wy <= 3.5) {
          this.fmat[row + ix] = 3;
        } else {
          this.fmat[row + ix] = 2;
        }
      }
    }

    // 在每列实体朝向天空的顶面以下 5 个步长（0.70m）铺设表层厚盖板（宽 >= 2.0m 才铺设）
    const capThickness = 5;
    for (let iy = 12; iy < FNY - 2; iy++) {
      let ix = 1;
      while (ix < FNX - 1) {
        const isTop =
          this.sdf[iy * FNX + ix] > 0 && this.sdf[(iy + 1) * FNX + ix] <= 0;
        if (!isTop) {
          ix++;
          continue;
        }
        let end = ix;
        while (
          end + 1 < FNX - 1 &&
          this.sdf[iy * FNX + (end + 1)] > 0 &&
          this.sdf[(iy + 1) * FNX + (end + 1)] <= 0
        ) {
          end++;
        }
        if ((end - ix + 1) * FSTEP >= 1.9) {
          for (let k = ix; k <= end; k++) {
            for (let dy = -capThickness + 1; dy <= 1; dy++) {
              const ty = iy + dy;
              if (ty >= 0 && ty < FNY) {
                this.fmat[ty * FNX + k] = 1;
              }
            }
          }
        }
        ix = end + 1;
      }
    }
  }

  /** 同步更新 160×80 兼容粗网格 */
  private syncCoarseCells(): void {
    for (let gy = 0; gy < GH; gy++) {
      const wy = (gy + 0.5) * CELL;
      const iy = clamp(Math.round(wy / FSTEP), 0, FNY - 1);
      const row = gy * GW;
      const fRow = iy * FNX;
      for (let gx = 0; gx < GW; gx++) {
        const wx = -HALF_W + (gx + 0.5) * CELL;
        const ix = clamp(Math.round((wx + HALF_W) / FSTEP), 0, FNX - 1);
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
    if (y < 0 || y >= GH * CELL) return -1;
    const fx = (x + HALF_W) / FSTEP;
    if (fx <= 0 || fx >= FNX - 1) return -1;
    const fy = y / FSTEP;
    if (fy < 0 || fy >= FNY - 1) return -1;

    const ix = Math.floor(fx);
    const iy = Math.floor(fy);
    const tx = fx - ix;
    const ty = fy - iy;

    const r0 = iy * FNX + ix;
    const r1 = r0 + FNX;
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
    if (ix < 0 || ix >= GW || iy < 0 || iy >= GH) return 0;
    return this.cells[iy * GW + ix];
  }

  /** 世界坐标碰撞判据（与 Marching Squares 渲染等值面 100% 重合；y >= 28m 为无阻挡高空） */
  solidWorld(x: number, y: number): boolean {
    return this.sampleSdf(x, y) > 0;
  }

  /** 计算 (x, y) 处指向空气外侧的平滑单位法线（供手雷、地雷与虫体沿圆弧弹坑壁反弹滚动） */
  normalWorld(x: number, y: number): { nx: number; ny: number } {
    const e = 0.14;
    const dx = this.sampleSdf(x + e, y) - this.sampleSdf(x - e, y);
    const dy = this.sampleSdf(x, y + e) - this.sampleSdf(x, y - e);
    // sdf 在固体内 > 0、空气中 < 0，外法线为负梯度方向 (-dx, -dy)
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) return { nx: 0, ny: 1 };
    return { nx: -dx / len, ny: -dy / len };
  }

  /** 查询世界坐标 x 处最高实体顶面精确高度（无陆地返回 0） */
  surfaceY(x: number): number {
    const fx = (x + HALF_W) / FSTEP;
    if (fx <= 0 || fx >= FNX - 1) return 0;
    const ix = Math.floor(fx);
    const tx = fx - ix;

    const valAt = (iy: number) => {
      const idx = iy * FNX + ix;
      return this.sdf[idx] + (this.sdf[idx + 1] - this.sdf[idx]) * tx;
    };

    let prev = valAt(FNY - 1);
    for (let iy = FNY - 2; iy >= 0; iy--) {
      const cur = valAt(iy);
      if (cur > 0) {
        if (prev <= 0) {
          const t = cur / (cur - prev);
          return (iy + t) * FSTEP;
        }
        return (iy + 1) * FSTEP;
      }
      prev = cur;
    }
    return 0;
  }

  /** 收集所有可供虫子/油桶/地雷安全站立的平缓台段 */
  collectStandSpans(minY: number): Array<{ x0: number; x1: number; y: number }> {
    const spans: Array<{ x0: number; x1: number; y: number }> = [];
    const stepX = 0.35;
    let runStart = -999;
    let runY = 0;
    let lastX = -999;

    // 扫描整幅横截面上所有局部顶面（含拱洞内下层与桥面顶层）
    const minIy = Math.max(4, Math.ceil(minY / FSTEP));
    for (let iy = minIy; iy < FNY - 10; iy++) {
      let ix = 4;
      while (ix < FNX - 4) {
        const isSurface =
          this.sdf[iy * FNX + ix] > 0 &&
          this.sdf[(iy + 1) * FNX + ix] <= 0 &&
          this.sdf[(iy + 5) * FNX + ix] <= 0 &&
          this.sdf[(iy + 8) * FNX + ix] <= 0;
        if (!isSurface) {
          ix++;
          continue;
        }
        let end = ix;
        while (
          end + 1 < FNX - 4 &&
          this.sdf[iy * FNX + (end + 1)] > 0 &&
          this.sdf[(iy + 1) * FNX + (end + 1)] <= 0 &&
          this.sdf[(iy + 5) * FNX + (end + 1)] <= 0 &&
          this.sdf[(iy + 8) * FNX + (end + 1)] <= 0
        ) {
          end++;
        }
        const width = (end - ix) * FSTEP;
        if (width >= 1.35) {
          const x0 = -HALF_W + ix * FSTEP + 0.42;
          const x1 = -HALF_W + end * FSTEP - 0.42;
          const midIx = (ix + end) >> 1;
          const v0 = this.sdf[iy * FNX + midIx];
          const v1 = this.sdf[(iy + 1) * FNX + midIx];
          const t = v1 <= 0 ? v0 / (v0 - v1) : 0.5;
          const y = (iy + t) * FSTEP;
          if (x1 > x0 && y > minY) {
            spans.push({ x0, x1, y });
          }
        }
        ix = end + 1;
      }
    }

    // 若爆炸后多为弧形坑底，补充表层平滑坡段候选
    if (spans.length === 0) {
      for (let x = -HALF_W + 2; x <= HALF_W - 2; x += stepX) {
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

    const scorchBand = Math.min(0.56, Math.max(0.34, radius * 0.2));
    const margin = radius + scorchBand + 1.2;

    const ix0 = Math.max(1, Math.floor((cx + HALF_W - margin) / FSTEP));
    const ix1 = Math.min(FNX - 2, Math.ceil((cx + HALF_W + margin) / FSTEP));
    const iy0 = Math.max(0, Math.floor((cy - margin) / FSTEP));
    const iy1 = Math.min(FNY - 2, Math.ceil((cy + margin) / FSTEP));

    let carvedAny = false;
    const chipStride = radius > 2.6 ? 4 : 3;

    for (let iy = iy0; iy <= iy1; iy++) {
      const wy = iy * FSTEP;
      const dy = wy - cy;
      const row = iy * FNX;
      for (let ix = ix0; ix <= ix1; ix++) {
        const wx = -HALF_W + ix * FSTEP;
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
          this.sdf[idx] = Math.max(-1.6, dCircle);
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
      this.cleanFloatingFragments(chips);
      this.syncCoarseCells();
      this.version++;
    }

    return { cx, cy, radius, chips };
  }

  /** 清理连环圆坑切出的细碎悬空残片（<= 48 个采样点 ≈ 0.9m²），转化为飞石粒子 */
  private cleanFloatingFragments(chips: Array<{ x: number; y: number; mat: number }>): void {
    const N = FNX * FNY;
    const visited = new Uint8Array(N);
    const queue = new Int32Array(N);
    const comp: number[] = [];

    for (let start = 0; start < N; start++) {
      if (this.sdf[start] <= 0 || visited[start]) continue;
      visited[start] = 1;
      let qHead = 0,
        qTail = 0;
      queue[qTail++] = start;
      comp.length = 0;
      let grounded = false;

      while (qHead < qTail) {
        const cur = queue[qHead++];
        comp.push(cur);
        const iy = Math.floor(cur / FNX);
        const ix = cur - iy * FNX;
        if (iy <= 1) grounded = true;

        if (ix > 0) {
          const n = cur - 1;
          if (this.sdf[n] > 0 && !visited[n]) {
            visited[n] = 1;
            queue[qTail++] = n;
          }
        }
        if (ix + 1 < FNX) {
          const n = cur + 1;
          if (this.sdf[n] > 0 && !visited[n]) {
            visited[n] = 1;
            queue[qTail++] = n;
          }
        }
        if (iy > 0) {
          const n = cur - FNX;
          if (this.sdf[n] > 0 && !visited[n]) {
            visited[n] = 1;
            queue[qTail++] = n;
          }
        }
        if (iy + 1 < FNY) {
          const n = cur + FNX;
          if (this.sdf[n] > 0 && !visited[n]) {
            visited[n] = 1;
            queue[qTail++] = n;
          }
        }
      }

      if (!grounded && comp.length <= 48) {
        for (let k = 0; k < comp.length; k++) {
          const idx = comp[k];
          const iy = Math.floor(idx / FNX);
          const ix = idx - iy * FNX;
          if (k % 4 === 0 && chips.length < 64) {
            chips.push({
              x: -HALF_W + ix * FSTEP,
              y: iy * FSTEP,
              mat: this.fmat[idx] || 2,
            });
          }
          this.sdf[idx] = -0.22;
        }
      }
    }
  }

  /** 地形直线射线检测（支持从高空 y >= 28m 斜向下穿入网格，带二分精化命中点） */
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
