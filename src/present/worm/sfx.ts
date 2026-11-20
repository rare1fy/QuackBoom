// 层叠音效合成器：组合 audio.ts 内嵌样本（ub_* / heal_s1_* / ui_tap_s1_*）与 WebAudio 程序化振荡/滤波噪声，
// 负责蓄力音调爬升、火箭呼啸、手雷弹跳清脆叮当、地雷急促滴滴、水花咕噜气泡、软萌虫兵吱吱声与喷气背囊喷火声。
import { audio } from '../../audio/audio';
import type { WeaponId } from '../../core/worm/data';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export class WormSfx {
  unlocked = false;
  private camX = 0;
  private camY = 8;
  private overview = false;
  private chargeTickT = 0;
  private jetTickT = 0;
  private fuseSparkT = 0;
  private lastBounceAt = -1;
  private lastMineAt = -1;
  private lastHurtAt = -1;

  unlock(): void {
    if (this.unlocked) return;
    this.unlocked = true;
    audio.unlock().catch(() => {
      this.unlocked = false;
    });
  }

  setListener(x: number, y: number, overview: boolean): void {
    this.camX = x;
    this.camY = y;
    this.overview = overview;
  }

  /** 按镜头注视点距离计算音量衰减（全岛远景总览时放宽衰减半径） */
  private falloff(x: number, y: number): number {
    if (!this.unlocked) return 0;
    const maxD = this.overview ? 68 : 34;
    const d = Math.hypot(x - this.camX, y - this.camY);
    return clamp(1 - d / maxD, 0, 1);
  }

  /** UI 咔哒声 */
  uiTap(rate = 1.1, gain = 0.45): void {
    if (!this.unlocked) return;
    audio.any('ui_tap_s1_', { gain, rate, jitter: 0.03, pri: 2 });
  }

  /** 军火木箱开合声 */
  crateToggle(open: boolean): void {
    if (!this.unlocked) return;
    audio.any('ui_tap_s1_', { gain: 0.5, rate: open ? 0.92 : 0.76, jitter: 0.02, pri: 2 });
    audio.tone(open ? 210 : 280, 0.08, { to: open ? 330 : 170, gain: 0.14, type: 'triangle' });
  }

  /** 切换武器或引信/空袭方向 */
  equip(rate = 1.25): void {
    if (!this.unlocked) return;
    audio.any('ub_parry_', { gain: 0.24, rate: 1.55 * rate, jitter: 0.03, pri: 2 });
    audio.any('ui_tap_s1_', { gain: 0.4, rate, jitter: 0.02, pri: 2 });
  }

  /** 空袭信标锁定声 */
  beaconLock(): void {
    if (!this.unlocked) return;
    audio.tone(880, 0.06, { to: 1320, gain: 0.18, type: 'sine' });
    audio.tone(1320, 0.08, { to: 1760, gain: 0.16, type: 'sine', delay: 0.065 });
  }

  /** 每帧驱动：蓄力音调爬升 + 喷气背囊气流声 + 地面雷管引信嗤火声 */
  tickContinuous(
    dt: number,
    charging: boolean,
    charge: number,
    jetActive: boolean,
    jetThrust: boolean,
    hasLitDynamite: boolean,
  ): void {
    if (!this.unlocked) return;

    if (charging && charge > 0.01) {
      this.chargeTickT -= dt;
      if (this.chargeTickT <= 0) {
        this.chargeTickT = 0.065;
        const c = clamp(charge, 0, 1);
        const f0 = 230 + c * 640;
        audio.tone(f0, 0.055, { to: f0 * 1.12, gain: 0.08 + c * 0.13, type: 'triangle' });
      }
    } else {
      this.chargeTickT = 0;
    }

    if (jetActive) {
      this.jetTickT -= dt;
      if (this.jetTickT <= 0) {
        this.jetTickT = 0.085;
        const g = jetThrust ? 0.17 : 0.06;
        audio.noise(0.12, { from: jetThrust ? 1650 : 950, to: 420, gain: g, type: 'bandpass', q: 1.3 });
        audio.tone(jetThrust ? 145 : 105, 0.09, { to: jetThrust ? 185 : 115, gain: g * 0.42, type: 'sawtooth' });
      }
    } else {
      this.jetTickT = 0;
    }

    if (hasLitDynamite) {
      this.fuseSparkT -= dt;
      if (this.fuseSparkT <= 0) {
        this.fuseSparkT = 0.11;
        audio.noise(0.08, { from: 3600, to: 5400, gain: 0.09, type: 'bandpass', q: 3.8 });
      }
    } else {
      this.fuseSparkT = 0;
    }
  }

  /** 武器发射声 */
  fire(weapon: WeaponId, x: number, y: number, power = 1): void {
    const f = this.falloff(x, y);
    if (f <= 0.02) return;
    const pw = clamp(power, 0.25, 1);
    switch (weapon) {
      case 'bazooka':
        audio.any('ub_dart_throw_', { gain: 0.55 * f, rate: 0.72 + pw * 0.18, pri: 3 });
        audio.any('ub_dash_', { gain: 0.48 * f, rate: 0.85, pri: 2 });
        audio.noise(0.28, { from: 980, to: 210, gain: 0.22 * f, type: 'bandpass', q: 1.1 });
        break;
      case 'grenade':
      case 'banana':
        audio.any('ub_dart_throw_', { gain: 0.5 * f, rate: weapon === 'banana' ? 1.18 : 1.02, pri: 2 });
        audio.tone(1320, 0.045, { to: 1880, gain: 0.13 * f, type: 'triangle' });
        break;
      case 'dynamite':
        audio.any('ub_dash_', { gain: 0.42 * f, rate: 1.32, pri: 2 });
        audio.noise(0.35, { from: 3200, to: 5200, gain: 0.16 * f, type: 'bandpass', q: 3.2 });
        audio.tone(540, 0.12, { to: 320, gain: 0.14 * f, type: 'triangle' });
        break;
      case 'shotgun':
        audio.any('ub_boom_', { gain: 0.68 * f, rate: 1.68, jitter: 0.04, pri: 3 });
        audio.any('ub_parry_', { gain: 0.42 * f, rate: 1.52, jitter: 0.03, pri: 2 });
        audio.noise(0.16, { from: 2600, to: 280, gain: 0.26 * f, type: 'lowpass' });
        break;
      case 'bat':
        audio.any('ub_sw_spin_', { gain: 0.58 * f, rate: 1.15, pri: 2 });
        break;
      case 'airstrike':
        audio.tone(1020, 0.065, { gain: 0.2, type: 'sine' });
        audio.tone(1380, 0.085, { gain: 0.22, type: 'sine', delay: 0.08 });
        audio.any('ub_thunder_', { gain: 0.52, rate: 1.28, pri: 3 });
        audio.tone(720, 0.55, { to: 210, gain: 0.16, type: 'sawtooth', delay: 0.16 });
        break;
      case 'jetpack':
        audio.any('ub_dash_', { gain: 0.48 * f, rate: 1.24, pri: 2 });
        audio.tone(240, 0.14, { to: 520, gain: 0.14 * f, type: 'triangle' });
        break;
    }
  }

  /** 爆炸轰鸣与碎石飞溅声 */
  boom(x: number, y: number, power = 1): void {
    const f = this.falloff(x, y);
    if (f <= 0.02) return;
    const pw = clamp(power, 0.45, 2.2);
    const big = pw >= 1.05;
    audio.any('ub_boom_', {
      gain: clamp((0.62 + 0.28 * pw) * f, 0.1, 1.0),
      rate: big ? clamp(1.02 - (pw - 1) * 0.18, 0.72, 1.0) : 1.22,
      pri: 3,
    });
    if (big) {
      audio.any('ub_hit_heavy_', { gain: 0.55 * f, rate: 0.88, pri: 3 });
      audio.hitDuck(0.75);
    }
    audio.tone(big ? 62 : 84, 0.45 + 0.15 * pw, { to: 26, gain: 0.38 * f * Math.min(1.3, pw), type: 'sine' });
    audio.noise(0.5 + 0.18 * pw, { from: 1500, to: 70, gain: 0.28 * f * Math.min(1.2, pw), type: 'lowpass' });
  }

  /** 球棒击飞（含全垒打欢呼琶音） */
  bat(x: number, y: number, homerun: boolean): void {
    const f = this.falloff(x, y);
    if (f <= 0.02) return;
    if (!homerun) {
      audio.any('ub_sw_light_', { gain: 0.5 * f, rate: 1.1, pri: 2 });
      return;
    }
    audio.any('ub_parry_', { gain: 0.85 * f, rate: 1.18, jitter: 0.02, pri: 3 });
    audio.any('ub_hit_heavy_', { gain: 0.82 * f, rate: 1.05, pri: 3 });
    audio.any('ub_hit_kill_', { gain: 0.65 * f, rate: 1.12, delay: 0.02, pri: 3 });
    audio.hitDuck(0.85);
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((hz, i) => {
      audio.tone(hz, i === 3 ? 0.28 : 0.11, {
        to: hz * 1.02,
        gain: 0.18,
        type: 'triangle',
        delay: 0.05 + i * 0.065,
      });
    });
  }

  /** 手雷/香蕉碰撞岩壁弹跳叮当声 */
  bounce(x: number, y: number, speed: number): void {
    const now = performance.now() / 1000;
    if (now - this.lastBounceAt < 0.045) return;
    this.lastBounceAt = now;
    const f = this.falloff(x, y);
    if (f <= 0.02) return;
    const k = clamp(speed / 16, 0.2, 1);
    audio.any('ub_parry_', { gain: 0.26 * k * f, rate: 1.72 + Math.random() * 0.24, jitter: 0.04, pri: 1 });
    audio.tone(1160 + Math.random() * 260, 0.065, { to: 740, gain: 0.13 * k * f, type: 'triangle' });
  }

  /** 地雷急促滴滴声 / 哑雷泄气声 */
  mineTick(x: number, y: number, dud = false): void {
    const now = performance.now() / 1000;
    if (!dud && now - this.lastMineAt < 0.08) return;
    this.lastMineAt = now;
    const f = this.falloff(x, y);
    if (f <= 0.02) return;
    if (dud) {
      audio.tone(420, 0.28, { to: 112, gain: 0.24 * f, type: 'sawtooth' });
      audio.noise(0.18, { from: 900, to: 220, gain: 0.12 * f, type: 'bandpass', q: 1.8 });
      return;
    }
    audio.tone(1680, 0.042, { gain: 0.2 * f, type: 'square' });
    audio.tone(2020, 0.042, { gain: 0.2 * f, type: 'square', delay: 0.06 });
  }

  /** 落水扑通与咕噜气泡声 */
  splash(x: number, y: number): void {
    const f = this.falloff(x, y);
    if (f <= 0.02) return;
    audio.any('ub_body_fall_', { gain: 0.46 * f, rate: 1.35, pri: 2 });
    audio.noise(0.34, { from: 1650, to: 240, gain: 0.32 * f, type: 'bandpass', q: 1.5 });
    audio.tone(260, 0.08, { to: 580, gain: 0.16 * f, type: 'sine', delay: 0.05 });
    audio.tone(320, 0.08, { to: 690, gain: 0.15 * f, type: 'sine', delay: 0.14 });
    audio.tone(390, 0.09, { to: 810, gain: 0.13 * f, type: 'sine', delay: 0.23 });
  }

  /** 虫兵软萌受击吱吱声 */
  hurt(x: number, y: number, dmg: number): void {
    const now = performance.now() / 1000;
    if (now - this.lastHurtAt < 0.06) return;
    this.lastHurtAt = now;
    const f = this.falloff(x, y);
    if (f <= 0.02) return;
    const k = clamp(dmg / 55, 0.35, 1);
    audio.any('ub_hit_kick_', { gain: 0.32 * k * f, rate: 1.48, pri: 2 });
    const base = 610 + Math.random() * 150;
    audio.tone(base, 0.085, { to: base * 1.55, gain: 0.17 * f, type: 'triangle' });
    audio.tone(base * 1.38, 0.11, { to: base * 0.74, gain: 0.14 * f, type: 'sine', delay: 0.055 });
  }

  /** 虫兵阵亡声 */
  die(x: number, y: number, drowned: boolean): void {
    const f = this.falloff(x, y);
    if (f <= 0.02) return;
    if (!drowned) {
      audio.any('ub_body_fall_', { gain: 0.55 * f, rate: 1.25, pri: 2 });
      audio.any('ub_hit_kill_', { gain: 0.45 * f, rate: 1.18, pri: 2 });
    }
    audio.tone(760, 0.28, { to: 220, gain: 0.2 * f, type: 'triangle' });
  }

  /** 前跳与后空翻声 */
  jump(x: number, y: number, backflip: boolean): void {
    const f = this.falloff(x, y);
    if (f <= 0.02) return;
    audio.any('ub_jump_', { gain: (backflip ? 0.55 : 0.42) * f, rate: backflip ? 1.42 : 1.22, pri: 2 });
    if (backflip) {
      audio.any('ub_sw_spin_', { gain: 0.34 * f, rate: 1.52, pri: 2 });
      audio.tone(330, 0.18, { to: 880, gain: 0.17 * f, type: 'triangle' });
    } else {
      audio.tone(270, 0.09, { to: 510, gain: 0.13 * f, type: 'sine' });
    }
  }

  /** 空投箱降落与拾取声 */
  crate(kind: 'heal' | 'ammo', picked: boolean, x: number, y: number): void {
    if (!this.unlocked) return;
    const f = picked ? this.falloff(x, y) : 0.8;
    if (f <= 0.02) return;
    if (!picked) {
      audio.tone(660, 0.09, { to: 880, gain: 0.14, type: 'triangle' });
      audio.noise(0.25, { from: 900, to: 380, gain: 0.1, type: 'bandpass', q: 1.5 });
      return;
    }
    if (kind === 'heal') {
      audio.any('heal_s1_', { gain: 0.62 * f, rate: 1.08, pri: 3 });
      audio.tone(587.3, 0.14, { to: 880, gain: 0.16 * f, type: 'triangle' });
    } else {
      audio.any('ub_parry_', { gain: 0.52 * f, rate: 1.38, pri: 3 });
      audio.any('ui_tap_s1_', { gain: 0.5 * f, rate: 1.28, pri: 2 });
      audio.tone(440, 0.1, { to: 660, gain: 0.16 * f, type: 'triangle', delay: 0.04 });
    }
  }

  /** 孤礁下沉海水上涨声 */
  waterRise(): void {
    if (!this.unlocked) return;
    audio.any('ub_thunder_', { gain: 0.62, rate: 0.78, pri: 3 });
    audio.noise(0.95, { from: 220, to: 640, gain: 0.22, type: 'lowpass' });
    audio.tone(95, 0.75, { to: 52, gain: 0.28, type: 'sine' });
  }

  /** 回合轮换号角轻响 */
  turn(team: 0 | 1): void {
    if (!this.unlocked) return;
    audio.any('ui_tap_s1_', { gain: 0.42, rate: 1.15, pri: 2 });
    const f0 = team === 0 ? 392 : 440;
    const f1 = team === 0 ? 523.25 : 587.33;
    audio.tone(f0, 0.08, { gain: 0.13, type: 'triangle' });
    audio.tone(f1, 0.12, { gain: 0.15, type: 'triangle', delay: 0.07 });
  }

  /** 最后 5 秒倒计时紧迫滴答声 */
  countdownTick(secLeft: number): void {
    if (!this.unlocked) return;
    const urgent = clamp((6 - secLeft) / 5, 0, 1);
    audio.any('ui_tap_s1_', { gain: 0.35 + urgent * 0.2, rate: 1.45 + urgent * 0.25, jitter: 0.01, pri: 2 });
    audio.tone(860 + urgent * 280, 0.045, { gain: 0.11 + urgent * 0.06, type: 'sine' });
  }

  /** 结算胜负声 */
  finish(won: boolean, draw: boolean): void {
    if (!this.unlocked) return;
    if (draw) {
      audio.play('ub_sting_stele_1', { gain: 0.82, jitter: 0, pri: 3 });
    } else if (won) {
      audio.play('ub_sting_win_1', { gain: 0.88, jitter: 0, pri: 3 });
    } else {
      audio.play('ub_sting_lose_1', { gain: 0.85, jitter: 0, pri: 3 });
    }
  }
}
