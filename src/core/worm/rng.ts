// 确定性伪随机数生成器（禁止使用 Math.random，确保同一种子 100% 复现地形与对局）

export function hashSeed(seed: number, salt = 0): number {
  let h = ((seed | 0) ^ Math.imul(salt | 0, 0x9e3779b9)) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0 || 0x6d2b79f5;
}

export class Rng {
  state: number;

  constructor(seed: number) {
    this.state = hashSeed(seed, 0x517cc1b7);
  }

  /** 返回 [0, 1) 之间的确定性浮点数（Mulberry32） */
  next(): number {
    let t = (this.state = (this.state + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** 返回 [min, max) 区间浮点数 */
  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  /** 返回 [min, max] 闭区间整数 */
  int(min: number, max: number): number {
    if (max <= min) return min | 0;
    return Math.floor(this.next() * (max - min + 1)) + min;
  }

  /** 以概率 p 返回 true */
  chance(p: number): boolean {
    return this.next() < p;
  }

  /** 随机返回 1 或 -1 */
  sign(): 1 | -1 {
    return this.next() < 0.5 ? -1 : 1;
  }

  /** 从非空数组中确定性挑选一项 */
  pick<T>(arr: readonly T[]): T {
    return arr[Math.floor(this.next() * arr.length)];
  }

  /** 原地确定性洗牌 */
  shuffle<T>(arr: T[]): T[] {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  /** 派生子随机数流 */
  fork(salt = 1): Rng {
    return new Rng(hashSeed(this.state, salt));
  }
}
