// 层叠音效与鸭嘎鹅叫合成器：组合 audio.ts 内嵌样本与 WebAudio 程序化共振峰合成，
// 涵盖无衰减大厅领奖/升阶开箱/老虎机转轮、肥鸭嘎嘎（Quack）与大鹅哈气高亢鹅叫（Honk）、蓄力爬升、爆炸冲击与 BGM 联动。
import { audio, type ArcadeBgmTheme } from '../../audio/audio';
import type { EmoteId } from '../../core/worm/cosmetics';
import type { BirdKind, WeaponId } from '../../core/worm/data';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export class WormSfx {
  unlocked = false;
  private camX = 0;
  private camY = 8;
  private overview = false;
  private chargeTickT = 0;
  private jetTickT = 0;
  private fuseSparkT = 0;
  private missileWhooshT = 0;
  private fuseBeepT = 0;
  private lastBounceAt = -1;
  private lastMineAt = -1;
  private lastHurtAt = -1;
  private lastSkidAt = -1;
  private lastSteamAt = -1;

  unlock(): void {
    if (this.unlocked) {
      audio.unlock().catch(() => {});
      return;
    }
    this.unlocked = true;
    audio.unlock().catch(() => {
      this.unlocked = false;
    });
  }

  get sfxEnabled(): boolean {
    return audio.sfxEnabled;
  }

  get musicEnabled(): boolean {
    return audio.musicEnabled;
  }

  setSfxEnabled(on: boolean): void {
    audio.setSfxEnabled(on);
  }

  setMusicEnabled(on: boolean): void {
    audio.setMusicEnabled(on);
  }

  toggleAllAudio(): boolean {
    return audio.toggleAllAudio();
  }

  setBgm(theme: ArcadeBgmTheme): void {
    audio.setArcadeBgm(theme);
  }

  setListener(x: number, y: number, overview: boolean): void {
    this.camX = x;
    this.camY = y;
    this.overview = overview;
  }

  private falloff(x: number, y: number): number {
    if (!this.unlocked) return 0;
    const maxD = this.overview ? 68 : 34;
    const d = Math.hypot(x - this.camX, y - this.camY);
    return clamp(1 - d / maxD, 0, 1);
  }

  /** UI 咔哒声（无距离衰减） */
  uiTap(rate = 1.1, gain = 0.45): void {
    if (!this.unlocked) return;
    audio.any('ui_tap_s1_', { gain, rate, jitter: 0.03, pri: 2 });
  }

  /** 大厅通用爽脆领奖 / 升级 / 飞币音效（无世界坐标衰减！） */
  uiReward(big = false): void {
    if (!this.unlocked) return;
    audio.any('heal_s1_', { gain: big ? 0.68 : 0.52, rate: big ? 1.16 : 1.08, pri: 3 });
    audio.any('ui_tap_s1_', { gain: 0.52, rate: 1.35, pri: 2 });
    const arp = big ? [523.25, 659.25, 783.99, 1046.5] : [587.33, 783.99, 987.77];
    arp.forEach((hz, i) => {
      audio.tone(hz, i === arp.length - 1 ? 0.22 : 0.09, {
        to: hz * 1.02,
        gain: 0.16,
        type: 'triangle',
        delay: i * 0.055,
      });
    });
  }

  /** 飞币抵达顶部货币栏时的清脆叮当声 */
  coinTick(stepIdx = 0): void {
    if (!this.unlocked) return;
    const rate = 1.25 + Math.min(8, stepIdx) * 0.055;
    audio.any('ui_tap_s1_', { gain: 0.34, rate, jitter: 0.015, pri: 2 });
    audio.tone(980 + Math.min(8, stepIdx) * 65, 0.055, { gain: 0.09, type: 'sine' });
  }

  /** 三连点爆裂宝箱敲击与升阶音效（无衰减！） */
  chestTap(tapIndex: number, tier: 'common' | 'rare' | 'epic'): void {
    if (!this.unlocked) return;
    const baseHz = tier === 'epic' ? 587.33 : tier === 'rare' ? 493.88 : 392.0;
    audio.any('ub_parry_', { gain: 0.55, rate: 1.2 + tapIndex * 0.18, pri: 3 });
    audio.any('ui_tap_s1_', { gain: 0.58, rate: 1.15 + tapIndex * 0.14, pri: 2 });
    audio.tone(baseHz, 0.14, { to: baseHz * 1.5, gain: 0.22, type: 'triangle' });
  }

  /** 三连点爆裂宝箱最终大爆开奖圣歌（无衰减！） */
  chestBurst(tier: 'common' | 'rare' | 'epic'): void {
    if (!this.unlocked) return;
    audio.duckMusic(0.35, 0.9, 0.6);
    audio.any('ub_boom_', { gain: 0.52, rate: 1.35, pri: 3 });
    audio.any('heal_s1_', { gain: 0.72, rate: tier === 'epic' ? 1.22 : 1.1, pri: 3 });
    const notes =
      tier === 'epic'
        ? [523.25, 659.25, 783.99, 1046.5, 1318.5]
        : tier === 'rare'
          ? [440, 554.37, 659.25, 880]
          : [392, 493.88, 587.33, 783.99];
    notes.forEach((hz, i) => {
      audio.tone(hz, i === notes.length - 1 ? 0.36 : 0.11, {
        to: hz * 1.015,
        gain: 0.2,
        type: 'triangle',
        delay: 0.04 + i * 0.06,
      });
    });
  }

  /** 老虎机摇词条转轮滴答与锁定声 */
  slotTick(lockedIdx = -1): void {
    if (!this.unlocked) return;
    if (lockedIdx >= 0) {
      audio.any('ub_parry_', { gain: 0.45, rate: 1.35 + lockedIdx * 0.15, pri: 2 });
      audio.tone(520 + lockedIdx * 140, 0.1, { to: 680 + lockedIdx * 160, gain: 0.16, type: 'triangle' });
    } else {
      audio.any('ui_tap_s1_', { gain: 0.26, rate: 1.55, jitter: 0.04, pri: 1 });
    }
  }

  /** 招牌肥鸭「嘎嘎！」（Quack）与村霸大鹅「昂——！」（Honk）程序化声带合成 */
  birdVoice(bird: BirdKind, mood: 'emote' | 'attack' | 'hurt' = 'emote', gainMul = 1): void {
    if (!this.unlocked) return;
    const g = clamp(0.22 * gainMul, 0.04, 0.35);
    if (bird === 'duck') {
      // 扁嘴肥鸭标志性双连「嘎-嘎！」鼻腔滑音
      const f0 = mood === 'hurt' ? 540 : 410;
      audio.tone(f0, 0.085, { to: f0 * 0.68, gain: g, type: 'sawtooth' });
      audio.noise(0.075, { from: 1500, to: 850, gain: g * 0.45, type: 'bandpass', q: 3.2 });
      if (mood !== 'hurt') {
        audio.tone(f0 * 1.08, 0.1, { to: f0 * 0.72, gain: g * 0.95, type: 'sawtooth', delay: 0.095 });
      }
    } else {
      // 村霸大鹅标志性高亢破音「昂——！」喇叭鹅鸣
      const f0 = mood === 'hurt' ? 480 : 330;
      const f1 = mood === 'hurt' ? 760 : 620;
      audio.tone(f0, 0.16, { to: f1, gain: g * 1.05, type: 'sawtooth' });
      audio.tone(f0 * 1.5, 0.15, { to: f1 * 1.48, gain: g * 0.55, type: 'triangle', delay: 0.01 });
    }
  }

  /** 大厅展示台英雄互动跳跃与嘎嘎欢呼（无世界坐标衰减！） */
  lobbyHeroEmote(bird: BirdKind = 'duck'): void {
    if (!this.unlocked) return;
    audio.any('ub_jump_', { gain: 0.46, rate: 1.24, pri: 2 });
    this.birdVoice(bird, 'emote', 1.05);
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

  tickContinuous(
    dt: number,
    charging: boolean,
    charge: number,
    jetActive: boolean,
    jetThrust: boolean,
    hasLitDynamite: boolean,
    opts?: {
      hasFlyingRocket?: boolean;
      minTimedFuse?: number;
      drilling?: boolean;
    }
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

    if (jetActive || opts?.drilling) {
      this.jetTickT -= dt;
      if (this.jetTickT <= 0) {
        this.jetTickT = opts?.drilling ? 0.075 : 0.085;
        const g = opts?.drilling ? 0.16 : jetThrust ? 0.17 : 0.06;
        audio.noise(0.12, {
          from: opts?.drilling ? 2200 : jetThrust ? 1650 : 950,
          to: opts?.drilling ? 680 : 420,
          gain: g,
          type: 'bandpass',
          q: 1.3,
        });
        audio.tone(opts?.drilling ? 190 : jetThrust ? 145 : 105, 0.09, {
          to: opts?.drilling ? 240 : jetThrust ? 185 : 115,
          gain: g * 0.42,
          type: 'sawtooth',
        });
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

    // 火箭/航弹持续飞行呼啸尾焰音（对标 W.M.D. AirstrikeBombWhistle / Bazooka）
    if (opts?.hasFlyingRocket) {
      this.missileWhooshT -= dt;
      if (this.missileWhooshT <= 0) {
        this.missileWhooshT = 0.09;
        audio.noise(0.11, { from: 1150, to: 480, gain: 0.075, type: 'bandpass', q: 2.1 });
      }
    } else {
      this.missileWhooshT = 0;
    }

    // 手雷/破片/香蕉/雷管引信渐快滴答提示（剩余 < 2.2s 时节奏越跳越急）
    const mf = opts?.minTimedFuse ?? 99;
    if (mf > 0.05 && mf < 2.4) {
      this.fuseBeepT -= dt;
      if (this.fuseBeepT <= 0) {
        this.fuseBeepT = mf < 0.85 ? 0.14 : mf < 1.5 ? 0.24 : 0.36;
        const pitch = mf < 0.85 ? 1620 : 1240;
        audio.tone(pitch, 0.032, { gain: 0.085, type: 'triangle' });
      }
    } else {
      this.fuseBeepT = 0;
    }
  }

  fire(weapon: WeaponId, x: number, y: number, power = 1, bird: BirdKind = 'duck'): void {
    const f = this.falloff(x, y);
    if (f <= 0.02) return;
    if (Math.random() < 0.55) {
      this.birdVoice(bird, 'attack', f * 0.75);
    }
    const pw = clamp(power, 0.25, 1);
    switch (weapon) {
      case 'bazooka':
        audio.any('ub_dart_throw_', { gain: 0.55 * f, rate: 0.72 + pw * 0.18, pri: 3 });
        audio.any('ub_dash_', { gain: 0.48 * f, rate: 0.85, pri: 2 });
        audio.noise(0.28, { from: 980, to: 210, gain: 0.22 * f, type: 'bandpass', q: 1.1 });
        break;
      case 'grenade':
      case 'cluster':
      case 'banana':
      case 'holy':
        audio.any('ub_dart_throw_', {
          gain: 0.5 * f,
          rate: weapon === 'banana' ? 1.22 : weapon === 'holy' ? 0.86 : 1.04,
          pri: 2,
        });
        audio.tone(weapon === 'holy' ? 1560 : 1320, 0.055, {
          to: weapon === 'holy' ? 2080 : 1880,
          gain: 0.14 * f,
          type: 'triangle',
        });
        break;
      case 'petrol':
        audio.any('ub_dart_throw_', { gain: 0.48 * f, rate: 1.12, pri: 2 });
        audio.noise(0.18, { from: 1800, to: 900, gain: 0.13 * f, type: 'bandpass', q: 2.2 });
        break;
      case 'dynamite':
        audio.any('ub_dash_', { gain: 0.42 * f, rate: 1.32, pri: 2 });
        audio.noise(0.35, { from: 3200, to: 5200, gain: 0.16 * f, type: 'bandpass', q: 3.2 });
        audio.tone(540, 0.12, { to: 320, gain: 0.14 * f, type: 'triangle' });
        break;
      case 'sheep':
        audio.any('ub_jump_', { gain: 0.45 * f, rate: 1.45, pri: 2 });
        audio.tone(520, 0.12, { to: 680, gain: 0.18 * f, type: 'sawtooth' });
        audio.tone(660, 0.14, { to: 460, gain: 0.16 * f, type: 'sawtooth', delay: 0.11 });
        break;
      case 'shotgun':
        audio.any('ub_boom_', { gain: 0.68 * f, rate: 1.68, jitter: 0.04, pri: 3 });
        audio.any('ub_parry_', { gain: 0.42 * f, rate: 1.52, jitter: 0.03, pri: 2 });
        audio.noise(0.16, { from: 2600, to: 280, gain: 0.26 * f, type: 'lowpass' });
        break;
      case 'bat':
        audio.any('ub_sw_spin_', { gain: 0.58 * f, rate: 1.15, pri: 2 });
        break;
      case 'firepunch':
        audio.any('ub_dash_', { gain: 0.62 * f, rate: 1.25, pri: 3 });
        audio.noise(0.28, { from: 2200, to: 420, gain: 0.22 * f, type: 'bandpass', q: 1.2 });
        audio.tone(240, 0.24, { to: 820, gain: 0.2 * f, type: 'sawtooth' });
        break;
      case 'blowtorch':
        audio.noise(0.3, { from: 2800, to: 900, gain: 0.2 * f, type: 'bandpass', q: 1.5 });
        audio.tone(180, 0.2, { to: 260, gain: 0.14 * f, type: 'sawtooth' });
        break;
      case 'drill':
        audio.noise(0.18, { from: 2200, to: 620, gain: 0.2 * f, type: 'bandpass', q: 1.4 });
        audio.tone(160, 0.14, { to: 110, gain: 0.16 * f, type: 'square' });
        break;
      case 'girder':
        this.girderPlace(x, y);
        break;
      case 'rope':
        audio.any('ub_dart_throw_', { gain: 0.46 * f, rate: 1.38, pri: 2 });
        audio.tone(920, 0.08, { to: 1480, gain: 0.14 * f, type: 'triangle' });
        break;
      case 'parachute':
        this.parachute(true, x, y);
        break;
      case 'teleport':
        this.teleport(x, y);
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

  /** 圣光金鸭蛋经典「哈利路亚！」四声部程序化合唱圣歌 */
  hallelujah(x: number, y: number): void {
    const f = Math.max(0.55, this.falloff(x, y));
    if (!this.unlocked) return;
    audio.duckMusic(0.25, 1.35, 0.5);
    // "Ha - lle - lu - jah!" 经典 G 大调上行至 C 大调神圣合唱和弦
    const chord = (freqs: number[], dur: number, delay: number, gain: number) => {
      for (const hz of freqs) {
        audio.tone(hz, dur, { to: hz * 1.006, gain: gain * f, type: 'triangle', delay });
        audio.tone(hz * 2, dur * 0.85, { gain: gain * 0.28 * f, type: 'sine', delay });
      }
    };
    chord([392.0, 493.88, 587.33], 0.22, 0.0, 0.15);   // Ha-
    chord([440.0, 523.25, 659.25], 0.16, 0.23, 0.15);  // lle-
    chord([493.88, 587.33, 783.99], 0.24, 0.40, 0.17); // lu-
    chord([523.25, 659.25, 783.99, 1046.5], 0.62, 0.66, 0.18); // jah!!
  }

  /** 火焰升龙翅命中重击 */
  firepunchHit(x: number, y: number, hit: boolean): void {
    const f = this.falloff(x, y);
    if (f <= 0.02 || !hit) return;
    audio.any('ub_hit_heavy_', { gain: 0.85 * f, rate: 1.15, pri: 3 });
    audio.any('ub_boom_', { gain: 0.55 * f, rate: 1.4, pri: 2 });
    audio.hitDuck(0.82);
  }

  /** 贴坡滑行摩擦碎石声（PFX_Skid） */
  skid(x: number, y: number, speed: number): void {
    const now = performance.now() / 1000;
    if (now - this.lastSkidAt < 0.12) return;
    this.lastSkidAt = now;
    const f = this.falloff(x, y);
    if (f <= 0.02) return;
    const k = clamp(speed / 12, 0.25, 1);
    audio.noise(0.09, { from: 1400, to: 520, gain: 0.12 * k * f, type: 'bandpass', q: 2.0 });
  }

  /** 水面高速打水漂弹性水声（Skimming） */
  skim(x: number, y: number): void {
    const f = this.falloff(x, y);
    if (f <= 0.02) return;
    audio.tone(360, 0.14, { to: 880, gain: 0.22 * f, type: 'sine' });
    audio.noise(0.18, { from: 2200, to: 650, gain: 0.22 * f, type: 'bandpass', q: 1.6 });
  }

  /** 火焰落水滋滋蒸汽声 */
  steam(x: number, y: number): void {
    const now = performance.now() / 1000;
    if (now - this.lastSteamAt < 0.11) return;
    this.lastSteamAt = now;
    const f = this.falloff(x, y);
    if (f <= 0.02) return;
    audio.noise(0.22, { from: 4600, to: 1800, gain: 0.14 * f, type: 'bandpass', q: 2.4 });
  }

  /** 忍者钩绳勾住岩壁金属清脆抓钩音 / 松绳嗖声 */
  ropeHook(attached: boolean, x: number, y: number): void {
    const f = this.falloff(x, y);
    if (f <= 0.02) return;
    if (attached) {
      audio.any('ub_parry_', { gain: 0.56 * f, rate: 1.48, pri: 2 });
      audio.tone(1180, 0.06, { to: 1760, gain: 0.16 * f, type: 'triangle' });
    } else {
      audio.noise(0.09, { from: 1600, to: 550, gain: 0.12 * f, type: 'bandpass', q: 1.8 });
    }
  }

  /** 工程钢梁铆接重击金属回响 */
  girderPlace(x: number, y: number): void {
    const f = this.falloff(x, y);
    if (f <= 0.02) return;
    audio.any('ub_parry_', { gain: 0.65 * f, rate: 0.84, pri: 3 });
    audio.tone(240, 0.18, { to: 135, gain: 0.22 * f, type: 'triangle' });
    audio.tone(680, 0.14, { to: 520, gain: 0.14 * f, type: 'sine', delay: 0.04 });
  }

  /** 空间传送器量子跃迁滑音 */
  teleport(x: number, y: number): void {
    const f = Math.max(0.5, this.falloff(x, y));
    audio.tone(420, 0.22, { to: 1680, gain: 0.18 * f, type: 'sine' });
    audio.tone(840, 0.24, { to: 2140, gain: 0.12 * f, type: 'triangle', delay: 0.06 });
    audio.noise(0.22, { from: 3200, to: 900, gain: 0.11 * f, type: 'bandpass', q: 2.2 });
  }

  /** 气锤钻地脉冲哒哒撞击音 */
  pneumaticTick(x: number, y: number): void {
    const f = this.falloff(x, y);
    if (f <= 0.02) return;
    audio.tone(145, 0.06, { to: 92, gain: 0.16 * f, type: 'square' });
    audio.noise(0.08, { from: 1900, to: 560, gain: 0.14 * f, type: 'bandpass', q: 1.5 });
  }

  /** 降落伞砰然撑开风篷音 */
  parachute(open: boolean, x: number, y: number): void {
    const f = this.falloff(x, y);
    if (f <= 0.02) return;
    if (open) {
      audio.noise(0.26, { from: 760, to: 240, gain: 0.22 * f, type: 'lowpass' });
      audio.tone(210, 0.14, { to: 380, gain: 0.14 * f, type: 'sine' });
    } else {
      audio.noise(0.11, { from: 1200, to: 420, gain: 0.1 * f, type: 'bandpass', q: 1.6 });
    }
  }

  /** 自伤/摔伤导致回合中断的百战天虫经典滑稽失误号角 */
  turnLoss(): void {
    if (!this.unlocked) return;
    audio.tone(440, 0.12, { to: 392, gain: 0.18, type: 'sawtooth' });
    audio.tone(330, 0.24, { to: 220, gain: 0.2, type: 'sawtooth', delay: 0.13 });
  }

  /** 高光时刻（狙杀 / 巨伤 / 连杀）短号角提示 */
  highlightFanfare(): void {
    if (!this.unlocked) return;
    const notes = [587.33, 739.99, 880, 1174.66];
    notes.forEach((hz, i) => {
      audio.tone(hz, i === 3 ? 0.3 : 0.08, {
        gain: 0.14,
        type: 'triangle',
        delay: i * 0.055,
      });
    });
  }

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

  splash(x: number, y: number): void {
    const f = this.falloff(x, y);
    if (f <= 0.02) return;
    audio.any('ub_body_fall_', { gain: 0.46 * f, rate: 1.35, pri: 2 });
    audio.noise(0.34, { from: 1650, to: 240, gain: 0.32 * f, type: 'bandpass', q: 1.5 });
    audio.tone(260, 0.08, { to: 580, gain: 0.16 * f, type: 'sine', delay: 0.05 });
    audio.tone(320, 0.08, { to: 690, gain: 0.15 * f, type: 'sine', delay: 0.14 });
    audio.tone(390, 0.09, { to: 810, gain: 0.13 * f, type: 'sine', delay: 0.23 });
  }

  hurt(x: number, y: number, dmg: number, bird: BirdKind = 'duck'): void {
    const now = performance.now() / 1000;
    if (now - this.lastHurtAt < 0.06) return;
    this.lastHurtAt = now;
    const f = this.falloff(x, y);
    if (f <= 0.02) return;
    const k = clamp(dmg / 55, 0.35, 1);
    audio.any('ub_hit_kick_', { gain: 0.32 * k * f, rate: 1.48, pri: 2 });
    this.birdVoice(bird, 'hurt', f * 0.9);
  }

  die(x: number, y: number, drowned: boolean): void {
    const f = this.falloff(x, y);
    if (f <= 0.02) return;
    if (!drowned) {
      audio.any('ub_body_fall_', { gain: 0.55 * f, rate: 1.25, pri: 2 });
      audio.any('ub_hit_kill_', { gain: 0.45 * f, rate: 1.18, pri: 2 });
    }
    audio.tone(760, 0.28, { to: 220, gain: 0.2 * f, type: 'triangle' });
  }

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

  waterRise(): void {
    if (!this.unlocked) return;
    audio.any('ub_thunder_', { gain: 0.62, rate: 0.78, pri: 3 });
    audio.noise(0.95, { from: 220, to: 640, gain: 0.22, type: 'lowpass' });
    audio.tone(95, 0.75, { to: 52, gain: 0.28, type: 'sine' });
  }

  turn(team: 0 | 1): void {
    if (!this.unlocked) return;
    audio.any('ui_tap_s1_', { gain: 0.42, rate: 1.15, pri: 2 });
    const f0 = team === 0 ? 392 : 440;
    const f1 = team === 0 ? 523.25 : 587.33;
    audio.tone(f0, 0.08, { gain: 0.13, type: 'triangle' });
    audio.tone(f1, 0.12, { gain: 0.15, type: 'triangle', delay: 0.07 });
  }

  countdownTick(secLeft: number): void {
    if (!this.unlocked) return;
    const urgent = clamp((6 - secLeft) / 5, 0, 1);
    audio.any('ui_tap_s1_', { gain: 0.35 + urgent * 0.2, rate: 1.45 + urgent * 0.25, jitter: 0.01, pri: 2 });
    audio.tone(860 + urgent * 280, 0.045, { gain: 0.11 + urgent * 0.06, type: 'sine' });
  }

  /** 表情气泡魔性鸭鹅配音（零外部文件，按表情性格调谐） */
  emote(emoteId: EmoteId): void {
    if (!this.unlocked) return;
    if (emoteId === 'laugh') {
      audio.tone(540, 0.08, { to: 720, gain: 0.16, type: 'sawtooth' });
      audio.tone(620, 0.08, { to: 810, gain: 0.15, type: 'sawtooth', delay: 0.09 });
      audio.tone(580, 0.11, { to: 880, gain: 0.16, type: 'sawtooth', delay: 0.18 });
    } else if (emoteId === 'taunt') {
      audio.tone(480, 0.09, { to: 680, gain: 0.15, type: 'triangle' });
      audio.tone(660, 0.09, { to: 420, gain: 0.15, type: 'triangle', delay: 0.1 });
      audio.tone(520, 0.12, { to: 740, gain: 0.16, type: 'triangle', delay: 0.2 });
    } else if (emoteId === 'question') {
      audio.tone(320, 0.2, { to: 620, gain: 0.16, type: 'sine' });
    } else if (emoteId === 'yawn') {
      audio.tone(460, 0.32, { to: 210, gain: 0.14, type: 'triangle' });
    } else if (emoteId === 'sweat') {
      audio.tone(720, 0.07, { to: 960, gain: 0.15, type: 'sawtooth' });
      audio.tone(680, 0.09, { to: 920, gain: 0.14, type: 'sawtooth', delay: 0.08 });
    } else if (emoteId === 'bye') {
      audio.tone(523, 0.1, { to: 659, gain: 0.15, type: 'triangle' });
      audio.tone(659, 0.14, { to: 880, gain: 0.16, type: 'triangle', delay: 0.1 });
    } else if (emoteId === 'salute') {
      audio.tone(440, 0.08, { gain: 0.14, type: 'triangle' });
      audio.tone(660, 0.14, { gain: 0.16, type: 'triangle', delay: 0.08 });
    } else {
      audio.tone(520, 0.18, { to: 260, gain: 0.14, type: 'sine' });
      audio.tone(360, 0.18, { to: 180, gain: 0.13, type: 'sine', delay: 0.14 });
    }
  }

  /** Supercell 4 击星徽箱升调充能 & 升阶爆闪和弦 */
  starrTap(tapNum: number, upgraded: boolean): void {
    if (!this.unlocked) return;
    const scale = [392, 440, 523.25, 659.25, 783.99];
    const base = scale[Math.max(0, Math.min(scale.length - 1, tapNum))];
    audio.any('ui_tap_s1_', { gain: 0.58, rate: 1.0 + tapNum * 0.12, pri: 3 });
    audio.tone(base, 0.14, { to: base * (upgraded ? 1.5 : 1.15), gain: 0.2, type: 'triangle' });
    if (upgraded) {
      audio.tone(base * 1.25, 0.18, { gain: 0.18, type: 'triangle', delay: 0.06 });
      audio.tone(base * 1.5, 0.24, { gain: 0.22, type: 'sine', delay: 0.12 });
    }
  }

  finish(won: boolean, draw: boolean): void {
    if (!this.unlocked) return;
    audio.duckMusic(0.22, 1.4, 0.9);
    if (draw) {
      // Crisp arcade brass draw chord (replaces 137KB unused dark-wuxia stele sample)
      audio.tone(392, 0.35, { to: 370, gain: 0.22, type: 'triangle' });
      audio.tone(466.16, 0.45, { to: 440, gain: 0.2, type: 'triangle', delay: 0.12 });
    } else if (won) {
      audio.play('ub_sting_win_1', { gain: 0.88, jitter: 0, pri: 3 });
    } else {
      audio.play('ub_sting_lose_1', { gain: 0.85, jitter: 0, pri: 3 });
    }
  }
}
