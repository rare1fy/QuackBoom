// 横平竖直 2×2 宏块可破坏体素地形（严禁斜线阶梯与单格碎点）
import { BIOME_IDS, CELL, GH, GW, HALF_W, type BiomeId } from './data';
import { Rng } from './rng';

export interface CraterCut {
  cx: number;
  cy: number;
  radius: number;
  chips: Array<{ x: number; y: number; mat: number }>;
}

const MW = GW >> 1; // 80 个宏块宽（每宏块 2×2 格 = 0.70m × 0.70m）
const MH = GH >> 1; // 40 个宏块高
const MCELL = CELL * 2; // 0.70m

export class Terrain {
  seed: number;
  biome: BiomeId;
  archetype: 0 | 1 | 2;
  cells: Uint8Array;
  version: number;
  private macro: Uint8Array;

  constructor(seed: number) {
    this.seed = seed | 0;
    const s = Math.abs(Math.trunc(seed));
    this.biome = BIOME_IDS[s % 3];
    this.archetype = ((Math.floor(s / 3) + s) % 3) as 0 | 1 | 2;
    this.cells = new Uint8Array(GW * GH);
    this.macro = new Uint8Array(MW * MH);
    this.version = 1;

    const rng = new Rng(this.seed);
    this.generateArchipelago(rng);
    this.syncAllCells();
  }

  private mIdx(mx: number, my: number): number {
    return my * MW + mx;
  }

  private getM(mx: number, my: number): number {
    if (mx < 0 || mx >= MW || my < 0 || my >= MH) return 0;
    return this.macro[my * MW + mx];
  }

  private setM(mx: number, my: number, mat: number): void {
    if (mx < 0 || mx >= MW || my < 0 || my >= MH) return;
    this.macro[my * MW + mx] = mat;
  }

  private fillRectM(x0: number, y0: number, x1: number, y1: number, mat: number): void {
    const ax0 = Math.max(0, Math.min(x0, x1));
    const ax1 = Math.min(MW - 1, Math.max(x0, x1));
    const ay0 = Math.max(0, Math.min(y0, y1));
    const ay1 = Math.min(MH - 1, Math.max(y0, y1));
    for (let my = ay0; my <= ay1; my++) {
      const row = my * MW;
      for (let mx = ax0; mx <= ax1; mx++) {
        this.macro[row + mx] = mat;
      }
    }
  }

  /** 按 3 种群岛原型构建纯正交轴对齐大块体地形 */
  private generateArchipelago(rng: Rng): void {
    this.macro.fill(0);

    if (this.archetype === 0) {
      // 原型 0：双岛高空方桥 + 掩体洞室
      const gapHalf = rng.int(4, 6); // 中央海沟半宽（4..6 宏块）
      const leftEnd = 40 - gapHalf - 1;
      const rightStart = 40 + gapHalf;
      const baseH = rng.int(9, 10);
      const midH = baseH + 6;
      const topH = midH + 4;

      // 左岛三层正交阶台
      this.fillRectM(5, 0, leftEnd, baseH, 2);
      this.fillRectM(8, baseH + 1, leftEnd - 4, midH, 2);
      this.fillRectM(11, midH + 1, leftEnd - 9, topH, 2);
      // 左岛内侧掩体洞室（向右开口，顶板厚实）
      this.fillRectM(16, baseH + 1, leftEnd - 4, baseH + 4, 0);

      // 右岛三层正交阶台
      this.fillRectM(rightStart, 0, 74, baseH, 2);
      this.fillRectM(rightStart + 4, baseH + 1, 71, midH, 2);
      this.fillRectM(rightStart + 9, midH + 1, 68, topH, 2);
      // 右岛内侧掩体洞室（向左开口）
      this.fillRectM(rightStart + 4, baseH + 1, 63, baseH + 4, 0);

      // 高空方桥（双立柱 + 厚横梁 + 中央岗亭台）
      const pierL0 = 19,
        pierL1 = 22;
      const pierR0 = 57,
        pierR1 = 60;
      const bridgeY0 = topH + 3;
      const bridgeY1 = bridgeY0 + 2;
      this.fillRectM(pierL0, topH + 1, pierL1, bridgeY1, 2);
      this.fillRectM(pierR0, topH + 1, pierR1, bridgeY1, 2);
      this.fillRectM(pierL0, bridgeY0, pierR1, bridgeY1, 2);
      this.fillRectM(36, bridgeY1 + 1, 43, bridgeY1 + 2, 2);
    } else if (this.archetype === 1) {
      // 原型 1：三屿断水道 + 高塔台
      const baseL = rng.int(8, 9);
      const baseC = rng.int(10, 11);
      const baseR = rng.int(8, 9);

      // 左屿 + 锤头高塔台（水道 mx = 25..29）
      this.fillRectM(5, 0, 24, baseL, 2);
      this.fillRectM(5, baseL + 1, 18, baseL + 4, 2);
      this.fillRectM(8, baseL + 5, 14, baseL + 12, 2);
      this.fillRectM(6, baseL + 11, 17, baseL + 13, 2);

      // 中屿 + 穿心方拱台（水道 mx = 50..54）
      this.fillRectM(30, 0, 49, baseC, 2);
      this.fillRectM(33, baseC + 1, 46, baseC + 7, 2);
      this.fillRectM(31, baseC + 6, 48, baseC + 8, 2);
      // 中屿穿心拱门（左右保留各 4 宏块厚立柱，顶部 4 宏块厚盖梁）
      this.fillRectM(37, baseC + 1, 42, baseC + 4, 0);

      // 右屿 + 锤头高塔台
      this.fillRectM(55, 0, 74, baseR, 2);
      this.fillRectM(61, baseR + 1, 74, baseR + 4, 2);
      this.fillRectM(65, baseR + 5, 71, baseR + 12, 2);
      this.fillRectM(62, baseR + 11, 73, baseR + 13, 2);
    } else {
      // 原型 2：中央多层方堡垒 + 两侧下沉庭院
      const sideH = rng.int(8, 9);
      const wallH = sideH + 5;
      const fortBase = rng.int(10, 11);

      // 左侧庭院岛（外侧厚垛墙 + 内侧宽阔庭院，护城水道 mx = 23..26）
      this.fillRectM(5, 0, 22, sideH, 2);
      this.fillRectM(5, sideH + 1, 10, wallH, 2);

      // 中央多层方堡垒（双厚柱大殿 + 二层宽露台 + 三层冠顶台）
      this.fillRectM(27, 0, 52, fortBase, 2);
      this.fillRectM(27, fortBase + 1, 31, fortBase + 6, 2);
      this.fillRectM(48, fortBase + 1, 52, fortBase + 6, 2);
      this.fillRectM(37, fortBase + 1, 42, fortBase + 2, 2);
      this.fillRectM(27, fortBase + 7, 52, fortBase + 9, 2);
      this.fillRectM(34, fortBase + 10, 45, fortBase + 13, 2);

      // 右侧庭院岛（护城水道 mx = 53..56）
      this.fillRectM(57, 0, 74, sideH, 2);
      this.fillRectM(69, sideH + 1, 74, wallH, 2);
    }

    // 分配材质层：3 = 深层基岩，2 = 中层岩土，1 = 表层厚盖板（>=2格厚，>=6格宽）
    const bedrockTop = 4; // my = 0..4（y = 0..3.5m）为深海基岩底座
    for (let my = 0; my < MH; my++) {
      for (let mx = 0; mx < MW; mx++) {
        if (this.getM(mx, my) === 0) continue;
        if (my <= bedrockTop || (my <= bedrockTop + 2 && this.getM(mx - 2, my) > 0 && this.getM(mx + 2, my) > 0 && this.getM(mx, my + 2) > 0)) {
          this.setM(mx, my, 3);
        } else {
          this.setM(mx, my, 2);
        }
      }
    }

    // 扫描每一行水平裸露顶面，宽度 >= 3 宏块（>= 6 格 = 2.1m）才铺设表层厚盖板（1 宏块高 = 2 格厚）
    for (let my = 2; my < MH; my++) {
      let mx = 0;
      while (mx < MW) {
        const exposed = this.getM(mx, my) > 0 && this.getM(mx, my + 1) === 0;
        if (!exposed) {
          mx++;
          continue;
        }
        let end = mx;
        while (end + 1 < MW && this.getM(end + 1, my) > 0 && this.getM(end + 1, my + 1) === 0) {
          end++;
        }
        const span = end - mx + 1;
        if (span >= 3) {
          for (let k = mx; k <= end; k++) {
            this.setM(k, my, 1);
          }
        }
        mx = end + 1;
      }
    }
  }

  /** 将 80×40 宏块同步写入 160×80 单元格数组（严格保证 2×2 偶数对齐） */
  private syncAllCells(): void {
    for (let my = 0; my < MH; my++) {
      const gy0 = my << 1;
      const gy1 = gy0 + 1;
      const row0 = gy0 * GW;
      const row1 = gy1 * GW;
      const mRow = my * MW;
      for (let mx = 0; mx < MW; mx++) {
        const mat = this.macro[mRow + mx];
        const gx0 = mx << 1;
        this.cells[row0 + gx0] = mat;
        this.cells[row0 + gx0 + 1] = mat;
        this.cells[row1 + gx0] = mat;
        this.cells[row1 + gx0 + 1] = mat;
      }
    }
  }

  private writeMacroCell(mx: number, my: number, mat: number): void {
    this.macro[my * MW + mx] = mat;
    const gx0 = mx << 1;
    const gy0 = my << 1;
    const r0 = gy0 * GW;
    const r1 = (gy0 + 1) * GW;
    this.cells[r0 + gx0] = mat;
    this.cells[r0 + gx0 + 1] = mat;
    this.cells[r1 + gx0] = mat;
    this.cells[r1 + gx0 + 1] = mat;
  }

  /** 读取单格材质（越界及 y >= 28m 高空一律返回 0 空气） */
  at(gx: number, gy: number): number {
    const ix = gx | 0;
    const iy = gy | 0;
    if (ix < 0 || ix >= GW || iy < 0 || iy >= GH) return 0;
    return this.cells[iy * GW + ix];
  }

  /** 世界坐标碰撞判据（y >= 28m 为无阻挡高空） */
  solidWorld(x: number, y: number): boolean {
    if (y < 0 || y >= GH * CELL) return false;
    const gx = Math.floor((x + HALF_W) / CELL);
    if (gx < 0 || gx >= GW) return false;
    const gy = Math.floor(y / CELL);
    return this.cells[gy * GW + gx] > 0;
  }

  /** 查询世界坐标 x 处最高实体顶面高度（无陆地返回 0） */
  surfaceY(x: number): number {
    const gx = Math.floor((x + HALF_W) / CELL);
    if (gx < 0 || gx >= GW) return 0;
    for (let gy = GH - 1; gy >= 0; gy--) {
      if (this.cells[gy * GW + gx] > 0) {
        return (gy + 1) * CELL;
      }
    }
    return 0;
  }

  /** 收集所有可供虫子/油桶/地雷安全站立的水平平台段（要求上方至少 4 格净空） */
  collectStandSpans(minY: number): Array<{ x0: number; x1: number; y: number }> {
    const spans: Array<{ x0: number; x1: number; y: number }> = [];
    const minMy = Math.max(1, Math.ceil(minY / MCELL) - 1);
    for (let my = minMy; my < MH - 2; my++) {
      let mx = 1;
      while (mx < MW - 1) {
        const ok = (k: number) =>
          this.getM(k, my) > 0 &&
          this.getM(k, my + 1) === 0 &&
          this.getM(k, my + 2) === 0;
        if (!ok(mx)) {
          mx++;
          continue;
        }
        let end = mx;
        while (end + 1 < MW - 1 && ok(end + 1)) {
          end++;
        }
        if (end - mx + 1 >= 2) {
          const x0 = -HALF_W + mx * MCELL + 0.45;
          const x1 = -HALF_W + (end + 1) * MCELL - 0.45;
          const y = (my + 1) * MCELL;
          if (x1 > x0 && y > minY) {
            spans.push({ x0, x1, y });
          }
        }
        mx = end + 1;
      }
    }
    return spans;
  }

  /**
   * 爆炸正交矩形十字挖坑（严格 2×2 宏块偶数格对齐，绝不产生 1 格 45° 斜线阶梯）
   * 挖除后自动清理悬空的 <= 3 宏块（<= 12 格）孤立碎渣并记入 chips
   */
  carve(cx: number, cy: number, radius: number): CraterCut {
    const chips: Array<{ x: number; y: number; mat: number }> = [];
    if (radius <= 0.25) return { cx, cy, radius, chips };

    const px = Math.round((cx + HALF_W) / MCELL);
    const py = Math.round(cy / MCELL);

    const cutBox = (mx0: number, my0: number, mx1: number, my1: number) => {
      const ax0 = Math.max(0, mx0);
      const ax1 = Math.min(MW - 1, mx1);
      const ay0 = Math.max(0, my0);
      const ay1 = Math.min(MH - 1, my1);
      for (let my = ay0; my <= ay1; my++) {
        for (let mx = ax0; mx <= ax1; mx++) {
          const mat = this.macro[my * MW + mx];
          if (mat > 0) {
            this.writeMacroCell(mx, my, 0);
            chips.push({
              x: -HALF_W + (mx + 0.5) * MCELL,
              y: (my + 0.5) * MCELL,
              mat,
            });
          }
        }
      }
    };

    // 按爆炸半径选取最多两级大跨度正交矩形十字切口（去掉中间过渡方框，每级台阶落差 >= 2 宏块 = 1.40m，杜绝 45° 斜阶梯）
    if (radius < 0.95) {
      cutBox(px - 1, py - 1, px, py);
    } else if (radius < 1.65) {
      cutBox(px - 2, py - 1, px + 1, py);
    } else if (radius < 2.3) {
      cutBox(px - 3, py - 1, px + 2, py);
      cutBox(px - 1, py - 3, px, py + 2);
    } else if (radius < 3.05) {
      cutBox(px - 4, py - 2, px + 3, py + 1);
      cutBox(px - 2, py - 4, px + 1, py + 3);
    } else {
      const R = Math.max(5, Math.round(radius / MCELL));
      const rCore = Math.max(2, Math.min(R - 2, Math.round(R * 0.42)));
      cutBox(px - R, py - rCore, px + R - 1, py + rCore - 1);
      cutBox(px - rCore, py - R, px + rCore - 1, py + R - 1);
    }

    if (chips.length > 0) {
      this.cleanPinchAndFloating(chips);
      this.version++;
    }

    return { cx, cy, radius, chips };
  }

  /** 判断宏块 (mx, my) 是否为 1×1 宏块宽高的 45° 斜阶梯凸齿 */
  private isMacroStairTooth(mx: number, my: number): boolean {
    if (this.getM(mx, my) === 0) return false;
    for (const sx of [-1, 1] as const) {
      for (const sy of [-1, 1] as const) {
        if (
          this.getM(mx + sx, my) === 0 &&
          this.getM(mx, my + sy) === 0 &&
          this.getM(mx - sx, my) > 0 &&
          this.getM(mx, my - sy) > 0 &&
          this.getM(mx - sx, my + sy) > 0 &&
          this.getM(mx + sx, my - sy) > 0
        ) {
          return true;
        }
      }
    }
    return false;
  }

  /** 消除对角粘连、单宏块薄刺、连续 1×1 宏块 45° 斜阶梯齿，并清理悬空 <= 3 宏块的孤立碎渣 */
  private cleanPinchAndFloating(chips: Array<{ x: number; y: number; mat: number }>): void {
    const toRemove: number[] = [];

    for (let pass = 0; pass < 6; pass++) {
      let changed = false;

      // 1. 消除宏块棋盘格对角尖角粘连
      for (let my = 0; my < MH - 1; my++) {
        for (let mx = 0; mx < MW - 1; mx++) {
          const a = this.macro[my * MW + mx];
          const b = this.macro[my * MW + mx + 1];
          const c = this.macro[(my + 1) * MW + mx];
          const d = this.macro[(my + 1) * MW + mx + 1];
          if (a > 0 && d > 0 && b === 0 && c === 0) {
            this.writeMacroCell(mx + 1, my + 1, 0);
            chips.push({ x: -HALF_W + (mx + 1.5) * MCELL, y: (my + 1.5) * MCELL, mat: d });
            changed = true;
          } else if (b > 0 && c > 0 && a === 0 && d === 0) {
            this.writeMacroCell(mx, my + 1, 0);
            chips.push({ x: -HALF_W + (mx + 0.5) * MCELL, y: (my + 1.5) * MCELL, mat: c });
            changed = true;
          }
        }
      }

      // 2. 消除 1×1 宏块孤立凸刺（三面悬空）与 1×1 宏块 45° 斜线阶梯齿
      toRemove.length = 0;
      for (let my = 1; my < MH; my++) {
        for (let mx = 0; mx < MW; mx++) {
          const mat = this.macro[my * MW + mx];
          if (mat === 0) continue;
          const nSolid =
            (this.getM(mx - 1, my) > 0 ? 1 : 0) +
            (this.getM(mx + 1, my) > 0 ? 1 : 0) +
            (this.getM(mx, my - 1) > 0 ? 1 : 0) +
            (this.getM(mx, my + 1) > 0 ? 1 : 0);
          if (nSolid <= 1 || this.isMacroStairTooth(mx, my)) {
            toRemove.push(my * MW + mx);
          }
        }
      }
      if (toRemove.length > 0) {
        changed = true;
        for (const idx of toRemove) {
          const mat = this.macro[idx];
          if (mat === 0) continue;
          const my = Math.floor(idx / MW);
          const mx = idx - my * MW;
          this.writeMacroCell(mx, my, 0);
          chips.push({
            x: -HALF_W + (mx + 0.5) * MCELL,
            y: (my + 0.5) * MCELL,
            mat,
          });
        }
      }

      // 3. 4-连通扫描，清理不接触海底（my === 0）且体积 <= 3 宏块的悬空碎石
      const visited = new Uint8Array(MW * MH);
      const queue = new Int32Array(MW * MH);
      const comp: number[] = [];

      for (let start = 0; start < MW * MH; start++) {
        if (this.macro[start] === 0 || visited[start]) continue;
        visited[start] = 1;
        let qHead = 0,
          qTail = 0;
        queue[qTail++] = start;
        comp.length = 0;
        let grounded = false;

        while (qHead < qTail) {
          const cur = queue[qHead++];
          comp.push(cur);
          const my = Math.floor(cur / MW);
          const mx = cur - my * MW;
          if (my === 0) grounded = true;

          if (mx > 0) {
            const n = cur - 1;
            if (this.macro[n] > 0 && !visited[n]) {
              visited[n] = 1;
              queue[qTail++] = n;
            }
          }
          if (mx + 1 < MW) {
            const n = cur + 1;
            if (this.macro[n] > 0 && !visited[n]) {
              visited[n] = 1;
              queue[qTail++] = n;
            }
          }
          if (my > 0) {
            const n = cur - MW;
            if (this.macro[n] > 0 && !visited[n]) {
              visited[n] = 1;
              queue[qTail++] = n;
            }
          }
          if (my + 1 < MH) {
            const n = cur + MW;
            if (this.macro[n] > 0 && !visited[n]) {
              visited[n] = 1;
              queue[qTail++] = n;
            }
          }
        }

        if (!grounded && comp.length <= 3) {
          changed = true;
          for (const idx of comp) {
            const mat = this.macro[idx];
            const my = Math.floor(idx / MW);
            const mx = idx - my * MW;
            this.writeMacroCell(mx, my, 0);
            chips.push({
              x: -HALF_W + (mx + 0.5) * MCELL,
              y: (my + 0.5) * MCELL,
              mat,
            });
          }
        }
      }

      if (!changed) break;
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
