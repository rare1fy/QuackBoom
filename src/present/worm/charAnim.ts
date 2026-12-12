// 《嘎嘎乱炸》全角色高表现力程序化动作引擎（charAnim.ts）
// 统一驱动战斗、大厅广场、个性装扮厅、开箱演出与 3D 典藏图鉴的：
// - 角色差异化性格节奏（HeroAnimPersona）
// - 自然眨眼与双连眨 + 随机拟人待机微动作库（张望/抖毛/踮脚/伸脖挺胸/嘎嘎自语）
// - 真实左右鸭蹼/鹅蹼步态与空中蹬脚运动学（含重心转移与翘尾联动）
// - 8 套表演级 3D 嘲讽动作全骨骼编排（脊柱+双脚+眼神+双翅+双眉+下喙+尾羽）
// - 展示台（大厅/装扮/开箱/图鉴）统一生动待机与转盘角速度惯性跟随
import * as THREE from 'three';
import type { EmoteId } from '../../core/worm/cosmetics';
import type { ElasticRigPose, WormRig } from './wormBody';

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** 帧率无关指数阻尼平滑 */
export function dampExp(cur: number, target: number, speed: number, dt: number): number {
  return cur + (target - cur) * (1 - Math.exp(-speed * dt));
}

export function smoothBell(t: number): number {
  const c = clamp01(t);
  return Math.sin(c * Math.PI);
}

/** 0..1 区间快速起落平滑包络 */
export function fadeEnvelope(t: number, edge = 0.16): number {
  const c = clamp01(t);
  const a = clamp01(c / edge);
  const b = clamp01((1 - c) / edge);
  const s = Math.min(a, b);
  return s * s * (3 - 2 * s);
}

export type FidgetKind = 'lookAround' | 'featherShake' | 'tiptoeBounce' | 'proudStretch' | 'chirpChat' | 'playInnocent';

export interface HeroAnimPersona {
  breathRate: number;
  breathAmp: number;
  waddleBounce: number;
  tailPep: number;
  fidgetInterval: [number, number];
  fidgetPool: FidgetKind[];
  defaultEyeScale: number;
  defaultMood: number;
  strideSpeedMul: number;
  neckPride: number;
}

const DEFAULT_DUCK_PERSONA: HeroAnimPersona = {
  breathRate: 2.75,
  breathAmp: 0.028,
  waddleBounce: 1.0,
  tailPep: 1.0,
  fidgetInterval: [3.2, 6.0],
  fidgetPool: ['lookAround', 'featherShake', 'tiptoeBounce', 'chirpChat'],
  defaultEyeScale: 1.0,
  defaultMood: 0.0,
  strideSpeedMul: 1.0,
  neckPride: 0.0,
};

const DEFAULT_GOOSE_PERSONA: HeroAnimPersona = {
  breathRate: 2.45,
  breathAmp: 0.026,
  waddleBounce: 0.92,
  tailPep: 0.95,
  fidgetInterval: [3.4, 6.2],
  fidgetPool: ['lookAround', 'proudStretch', 'featherShake', 'chirpChat'],
  defaultEyeScale: 1.0,
  defaultMood: -0.14,
  strideSpeedMul: 1.05,
  neckPride: 0.04,
};

export function getHeroPersona(charId: string): HeroAnimPersona {
  switch (charId) {
    case 'char:duck_snowball':
      return {
        ...DEFAULT_DUCK_PERSONA,
        breathRate: 2.7,
        fidgetPool: ['playInnocent', 'lookAround', 'tiptoeBounce', 'featherShake'],
        neckPride: 0.02,
      };
    case 'char:duck_squeaky':
      return {
        ...DEFAULT_DUCK_PERSONA,
        breathRate: 3.35,
        breathAmp: 0.036,
        waddleBounce: 1.24,
        tailPep: 1.45,
        fidgetInterval: [2.3, 4.4],
        fidgetPool: ['tiptoeBounce', 'chirpChat', 'featherShake', 'lookAround'],
        defaultEyeScale: 1.06,
        defaultMood: 0.14,
        strideSpeedMul: 1.14,
      };
    case 'char:duck_mallard':
      return {
        ...DEFAULT_DUCK_PERSONA,
        breathRate: 2.6,
        breathAmp: 0.030,
        tailPep: 0.85,
        fidgetPool: ['proudStretch', 'lookAround', 'featherShake'],
        defaultMood: -0.18,
        neckPride: 0.03,
      };
    case 'char:duck_chonker':
      return {
        ...DEFAULT_DUCK_PERSONA,
        breathRate: 2.25,
        breathAmp: 0.032,
        waddleBounce: 0.82,
        tailPep: 0.72,
        fidgetInterval: [3.8, 6.8],
        fidgetPool: ['proudStretch', 'lookAround', 'tiptoeBounce'],
        defaultMood: -0.06,
        strideSpeedMul: 0.88,
        neckPride: 0.04,
      };
    case 'char:goose_white_boss':
      return {
        ...DEFAULT_GOOSE_PERSONA,
        breathRate: 2.8,
        tailPep: 1.18,
        fidgetInterval: [2.8, 5.0],
        fidgetPool: ['proudStretch', 'lookAround', 'chirpChat', 'tiptoeBounce'],
        defaultMood: 0.04,
        neckPride: 0.06,
      };
    case 'char:goose_lion_king':
      return {
        ...DEFAULT_GOOSE_PERSONA,
        breathRate: 2.1,
        breathAmp: 0.030,
        waddleBounce: 0.84,
        tailPep: 0.82,
        fidgetInterval: [3.8, 6.6],
        fidgetPool: ['proudStretch', 'lookAround', 'featherShake'],
        defaultMood: -0.20,
        strideSpeedMul: 0.90,
        neckPride: 0.08,
      };
    case 'char:goose_boss_red':
    case 'char:goose_boss_slate':
    case 'char:goose_boss_pharaoh':
    case 'char:goose_boss_emperor':
      return {
        ...DEFAULT_GOOSE_PERSONA,
        breathRate: 2.0,
        breathAmp: 0.034,
        waddleBounce: 0.78,
        tailPep: 0.75,
        fidgetInterval: [3.5, 6.0],
        fidgetPool: ['proudStretch', 'chirpChat', 'lookAround'],
        defaultMood: -0.28,
        strideSpeedMul: 0.86,
        neckPride: 0.10,
      };
    default:
      return charId.includes('goose') ? DEFAULT_GOOSE_PERSONA : DEFAULT_DUCK_PERSONA;
  }
}

export interface FidgetOutput {
  active: boolean;
  spineX: number;
  spineY: number;
  spineZ: number;
  neckShiftY: number;
  neckShiftZ: number;
  jaw: number;
  wingLFlap: number;
  wingLSweep: number;
  wingRAdd: number;
  tailYaw: number;
  tailPitch: number;
  browL: number;
  browR: number;
  eyeMood: number;
  eyeLookX: number;
  eyeLookY: number;
  hopY: number;
  bodyRoll: number;
  footL: [number, number, number, number];
  footR: [number, number, number, number];
}

const ZERO_FIDGET: FidgetOutput = {
  active: false,
  spineX: 0,
  spineY: 0,
  spineZ: 0,
  neckShiftY: 0,
  neckShiftZ: 0,
  jaw: 0,
  wingLFlap: 0,
  wingLSweep: 0,
  wingRAdd: 0,
  tailYaw: 0,
  tailPitch: 0,
  browL: 0,
  browR: 0,
  eyeMood: 0,
  eyeLookX: 0,
  eyeLookY: 0,
  hopY: 0,
  bodyRoll: 0,
  footL: [0, 0, 0, 0],
  footR: [0, 0, 0, 0],
};

/** 独立角色生命节拍器：自然眨眼（含双连眨）+ 性格化随机待机微动作 */
export class CharacterLifeClock {
  private rngState: number;
  private blinkWait = 1.2;
  private blinkT = -1;
  private blinkDouble = false;
  private readonly blinkDur = 0.145;

  private fidgetWait = 2.6;
  private fidgetKind: FidgetKind | null = null;
  private fidgetT = 0;
  private fidgetDur = 1.2;
  private fidgetDir = 1;

  readonly persona: HeroAnimPersona;
  readonly seed: number;

  constructor(charId: string, seedOffset = 0) {
    this.persona = getHeroPersona(charId);
    let h = 2166136261;
    for (let i = 0; i < charId.length; i++) {
      h = Math.imul(h ^ charId.charCodeAt(i), 16777619);
    }
    this.rngState = ((h ^ Math.floor(seedOffset * 9973)) >>> 0) || 0x13579bdf;
    this.seed = this.rand() * Math.PI * 2;
    this.blinkWait = 0.6 + this.rand() * 2.8;
    const [fMin, fMax] = this.persona.fidgetInterval;
    this.fidgetWait = 1.0 + this.rand() * (fMax - fMin + 1.2);
  }

  private rand(): number {
    this.rngState = (Math.imul(this.rngState ^ (this.rngState >>> 15), 0x85ebca6b) + 0xc2b2ae35) >>> 0;
    return this.rngState / 4294967296;
  }

  /** 触发一次瞬时眨眼（例如落地、转身或被点中时） */
  triggerBlink(): void {
    if (this.blinkT < 0) {
      this.blinkT = 0;
      this.blinkDouble = false;
    }
  }

  /** 打断当前待机小动作（进入跑动/跳跃/受击/开火/嘲讽时调用） */
  cancelFidget(): void {
    this.fidgetKind = null;
    this.fidgetT = 0;
  }

  /** 推进眨眼状态，返回当前闭合度 0..1 */
  stepBlink(dt: number, suppress = false): number {
    if (suppress) {
      this.blinkT = -1;
      return 0;
    }
    if (this.blinkT >= 0) {
      this.blinkT += dt;
      if (this.blinkT >= this.blinkDur) {
        if (this.blinkDouble) {
          this.blinkDouble = false;
          this.blinkT = -0.055; // 双连眨短暂间隔
        } else {
          this.blinkT = -1;
          this.blinkWait = 2.0 + this.rand() * 2.9;
        }
        return 0;
      }
      const k = this.blinkT / this.blinkDur;
      // 闭眼快、睁眼柔和的真实眨眼曲线
      const s = k < 0.42 ? k / 0.42 : 1 - (k - 0.42) / 0.58;
      return clamp01(s * s * (3 - 2 * s));
    }
    if (this.blinkT < -0.001 && this.blinkT > -0.5) {
      this.blinkT += dt;
      if (this.blinkT >= 0) this.blinkT = 0;
      return 0;
    }
    this.blinkWait -= dt;
    if (this.blinkWait <= 0) {
      this.blinkT = 0;
      this.blinkDouble = this.rand() < 0.24;
    }
    return 0;
  }

  /** 推进并采样待机性格微动作 */
  stepFidget(dt: number, allowIdle: boolean, isGoose: boolean): FidgetOutput {
    if (!allowIdle) {
      this.fidgetKind = null;
      this.fidgetT = 0;
      return ZERO_FIDGET;
    }
    if (!this.fidgetKind) {
      this.fidgetWait -= dt;
      if (this.fidgetWait <= 0) {
        const pool = this.persona.fidgetPool;
        this.fidgetKind = pool[Math.floor(this.rand() * pool.length)] ?? 'lookAround';
        this.fidgetT = 0;
        this.fidgetDir = this.rand() < 0.5 ? 1 : -1;
        this.fidgetDur =
          this.fidgetKind === 'featherShake'
            ? 0.68
            : this.fidgetKind === 'tiptoeBounce'
              ? 0.96
              : this.fidgetKind === 'chirpChat'
                ? 0.88
                : this.fidgetKind === 'proudStretch'
                  ? 1.25
                  : 1.55;
      }
      return ZERO_FIDGET;
    }

    this.fidgetT += dt;
    const k = this.fidgetT / this.fidgetDur;
    if (k >= 1) {
      this.fidgetKind = null;
      const [fMin, fMax] = this.persona.fidgetInterval;
      this.fidgetWait = fMin + this.rand() * (fMax - fMin);
      return ZERO_FIDGET;
    }

    const env = fadeEnvelope(k, 0.18);
    const out: FidgetOutput = {
      ...ZERO_FIDGET,
      active: true,
      footL: [0, 0, 0, 0],
      footR: [0, 0, 0, 0],
    };
    const dir = this.fidgetDir;
    const gMul = isGoose ? 1.35 : 1.0;

    if (this.fidgetKind === 'playInnocent') {
      // 先偷瞄，再收翅挺肚，停半拍装无辜。只有尾巴还在动。
      const peek = fadeEnvelope(k / 0.42, 0.35);
      const hold = fadeEnvelope((k - 0.24) / 0.76, 0.25);
      out.spineY = dir * 0.25 * peek;
      out.eyeLookX = dir * peek;
      out.spineZ = 0.105 * hold;
      out.spineX = -0.085 * hold;
      out.wingLSweep = 0.21 * hold;
      out.wingLFlap = -0.07 * hold;
      out.tailYaw = Math.sin(7 * Math.PI * k) * 0.23 * hold;
      out.bodyRoll = -0.042 * hold;
    } else if (this.fidgetKind === 'lookAround') {
      // 好奇左右巡视：先转头望向一侧顿一下，再转向另一侧，眼神同步扫视！
      const scan = Math.sin(k * Math.PI * 2.0) * dir;
      out.spineY = scan * 0.34 * gMul * env;
      out.spineZ = -scan * 0.14 * env;
      out.spineX = -Math.abs(scan) * 0.08 * env;
      out.eyeLookX = scan * 0.85 * env;
      out.tailYaw = -scan * 0.24 * env;
      out.wingLFlap = 0.08 * Math.abs(scan) * env;
      out.browL = -0.10 * Math.max(0, scan) * env;
      out.browR = 0.10 * Math.max(0, -scan) * env;
    } else if (this.fidgetKind === 'featherShake') {
      // 可爱抖毛整理羽毛：高频扭头甩尾拍翅，最后畅快一抖！
      const w = Math.sin(k * Math.PI * 10) * smoothBell(k);
      out.spineZ = w * 0.24;
      out.spineY = w * 0.28;
      out.bodyRoll = w * 0.09;
      out.tailYaw = -w * 0.55;
      out.tailPitch = Math.abs(w) * 0.22;
      out.wingLFlap = (0.30 + Math.abs(w) * 0.32) * env;
      out.wingRAdd = 0.14 * env;
      out.eyeMood = 0.45 * env;
      out.jaw = 0.10 * Math.abs(w);
    } else if (this.fidgetKind === 'tiptoeBounce') {
      // 轻快原地交替小踏步 + 开心甩尾
      const step = Math.sin(k * Math.PI * 4);
      const tapL = Math.max(0, step) * env;
      const tapR = Math.max(0, -step) * env;
      out.footL = [-0.28 * tapL, 0.032 * tapL, 0.022 * tapL, 0];
      out.footR = [-0.28 * tapR, 0.032 * tapR, 0.022 * tapR, 0];
      out.hopY = Math.abs(step) * 0.028 * env;
      out.bodyRoll = step * 0.075 * env;
      out.spineZ = -step * 0.12 * env;
      out.tailYaw = step * 0.42 * env;
      out.wingLFlap = (0.14 + Math.abs(step) * 0.16) * env;
      out.eyeMood = 0.42 * env;
      out.jaw = Math.abs(step) * 0.12 * env;
    } else if (this.fidgetKind === 'proudStretch') {
      // 挺胸昂首/大鹅傲娇伸脖展翅亮相！
      const bell = smoothBell(k);
      out.spineX = -0.18 * gMul * bell;
      out.neckShiftY = (isGoose ? 0.042 : 0.022) * bell;
      out.neckShiftZ = (isGoose ? 0.035 : 0.012) * bell;
      out.wingLFlap = 0.36 * bell;
      out.wingLSweep = -0.16 * bell;
      out.wingRAdd = 0.12 * bell;
      out.tailPitch = 0.26 * bell;
      out.browL = 0.22 * bell;
      out.browR = -0.22 * bell;
      out.jaw = 0.16 * Math.pow(bell, 2);
      out.eyeMood = -0.22 * bell;
    } else if (this.fidgetKind === 'chirpChat') {
      // 嘎嘎自言自语两三声：节奏性张嘴点头 + 翘尾附和！
      const chirp = Math.pow(Math.max(0, Math.sin(k * Math.PI * 3)), 1.4) * env;
      out.jaw = 0.28 * chirp;
      out.spineX = -0.12 * chirp + 0.05 * env;
      out.spineY = dir * 0.16 * env;
      out.tailPitch = 0.28 * chirp;
      out.tailYaw = dir * Math.sin(k * Math.PI * 6) * 0.22 * env;
      out.wingLFlap = 0.18 * chirp;
      out.eyeMood = 0.38 * chirp;
    }
    return out;
  }
}

// ================================================================ 真实步态 & 空中脚掌运动学

export interface WalkKinematics {
  footL: [number, number, number, number];
  footR: [number, number, number, number];
  bobY: number;
  hipRoll: number;
  hipYaw: number;
  tailYaw: number;
  tailPitch: number;
}

/**
 * 鸭蹼/鹅蹼真实交替迈步运动学：
 * - 支撑相（sin <= 0）：脚掌稳踩地面向后蹬推
 * - 摆动相（sin > 0）：抬腿离地、脚尖自然勾起向前迈出
 * - 同步输出重心起伏 bobY、踩实侧骨盆倾斜 hipRoll 与反向俏皮扭尾 tailYaw
 */
export function evalWalkFeet(
  phase: number,
  intensity = 1.0,
  isGoose = false,
): WalkKinematics {
  const amp = clamp(intensity, 0, 1.35);
  const sL = Math.sin(phase);
  const cL = Math.cos(phase);
  const sR = -sL;
  const cR = -cL;

  const strideScale = isGoose ? 0.064 : 0.052;
  const liftScale = isGoose ? 0.056 : 0.046;
  const swingPitch = isGoose ? 0.62 : 0.54;

  const liftL = Math.max(0, sL);
  const liftR = Math.max(0, sR);

  // 摆动向前时脚尖微勾(-pitchX)，向后蹬离时脚跟抬起(+pitchX)
  const footL: [number, number, number, number] = [
    (-cL * swingPitch - liftL * 0.18) * amp,
    liftL * liftScale * amp,
    -cL * strideScale * amp,
    liftL * 0.12 * amp,
  ];
  const footR: [number, number, number, number] = [
    (-cR * swingPitch - liftR * 0.18) * amp,
    liftR * liftScale * amp,
    -cR * strideScale * amp,
    -liftR * 0.12 * amp,
  ];

  // 双步高点出现在两脚交错时刻
  const bobY = Math.abs(sL) * (isGoose ? 0.055 : 0.062) * amp;
  // 左脚抬起时重心压向右脚（向右轻倾），形成经典摇摆鸭步！
  const hipRoll = -sL * (isGoose ? 0.14 : 0.19) * amp;
  const hipYaw = -cL * (isGoose ? 0.18 : 0.24) * amp;
  const tailYaw = sL * (isGoose ? 0.42 : 0.52) * amp;
  const tailPitch = (0.12 + Math.abs(sL) * 0.20) * amp;

  return { footL, footR, bobY, hipRoll, hipYaw, tailYaw, tailPitch };
}

/** 空中/滑行/喷气/溺水状态下的双脚动画 */
export function evalAirFeet(
  time: number,
  vy: number,
  mode: 'jump' | 'fallPanic' | 'tumble' | 'backflip' | 'jetpack' | 'skid' | 'drown',
): { footL: [number, number, number, number]; footR: [number, number, number, number] } {
  if (mode === 'skid') {
    // 急刹撑地：双脚大幅向前伸出抵住斜坡，脚尖上翘！
    const vib = Math.sin(time * 36) * 0.06;
    return {
      footL: [-0.66 + vib, 0.014, 0.048, 0.10],
      footR: [-0.60 - vib, 0.012, 0.044, -0.10],
    };
  }
  if (mode === 'jetpack') {
    // 喷气飞行：双脚帅气自然垂后微晃
    const f = Math.sin(time * 11) * 0.14;
    return {
      footL: [0.46 + f, 0.008, -0.022, 0.06],
      footR: [0.46 - f, 0.008, -0.022, -0.06],
    };
  }
  if (mode === 'backflip') {
    // 后空翻团身收脚
    const f = Math.sin(time * 24) * 0.16;
    return {
      footL: [-0.55 + f, 0.036, 0.025, 0.08],
      footR: [-0.55 - f, 0.036, 0.025, -0.08],
    };
  }
  if (mode === 'tumble' || mode === 'drown') {
    // 挨炸翻滚 / 溺水挣扎：双脚疯狂交替乱蹬！
    const freq = mode === 'drown' ? 30 : 34;
    const s = Math.sin(time * freq);
    return {
      footL: [s * 0.72, Math.max(0, s) * 0.038, -s * 0.035, 0.14],
      footR: [-s * 0.72, Math.max(0, -s) * 0.038, s * 0.035, -0.14],
    };
  }
  if (mode === 'fallPanic') {
    // 高空急速下坠：惊慌空中踩单车！
    const s = Math.sin(time * 28);
    return {
      footL: [s * 0.62, Math.max(0, s) * 0.042, -s * 0.032, 0.12],
      footR: [-s * 0.62, Math.max(0, -s) * 0.042, s * 0.032, -0.12],
    };
  }
  // 普通前跳：上升时双脚略向后蹬展，过顶点后自然轻摆准备落地
  const kick = Math.sin(time * 20) * 0.26;
  const basePitch = vy > 1.0 ? 0.34 : -0.18;
  return {
    footL: [basePitch + kick, 0.02 + Math.max(0, kick) * 0.03, -basePitch * 0.035, 0.06],
    footR: [basePitch - kick, 0.02 + Math.max(0, -kick) * 0.03, -basePitch * 0.035, -0.06],
  };
}

// ================================================================ 8 套全骨骼表演级 3D 嘲讽动作

export interface EmotePoseOutput {
  bodyPitch: number;
  bodyRoll: number;
  yawAdd: number;
  hopY: number;
  sxMul: number;
  syMul: number;
  spineX: number;
  spineY: number;
  spineZ: number;
  neckShiftY: number;
  neckShiftZ: number;
  wingLFlap: number;
  wingLSweep: number;
  wingRFlap: number;
  wingRSweep: number;
  jaw: number;
  browL: number;
  browR: number;
  eyeBlink: number;
  eyeMood: number;
  eyeScale: number;
  eyeLookX: number;
  tailYaw: number;
  tailPitch: number;
  footL: [number, number, number, number];
  footR: [number, number, number, number];
}

/** 统一编排 8 种局内/装扮厅 3D 嘲讽表演（带平滑起落包络、双脚、长颈、眼神与翘尾） */
export function evalEmoteChoreography(
  em: EmoteId,
  progress01: number,
  time: number,
  facingSign: number,
  isGoose: boolean,
): EmotePoseOutput {
  const env = fadeEnvelope(progress01, 0.12);
  const gMul = isGoose ? 1.32 : 1.0;
  const out: EmotePoseOutput = {
    bodyPitch: 0,
    bodyRoll: 0,
    yawAdd: 0,
    hopY: 0,
    sxMul: 1,
    syMul: 1,
    spineX: 0,
    spineY: 0,
    spineZ: 0,
    neckShiftY: 0,
    neckShiftZ: 0,
    wingLFlap: 0.1,
    wingLSweep: 0,
    wingRFlap: 0.1,
    wingRSweep: 0,
    jaw: 0,
    browL: 0,
    browR: 0,
    eyeBlink: 0,
    eyeMood: 0,
    eyeScale: 1,
    eyeLookX: 0,
    tailYaw: 0,
    tailPitch: 0,
    footL: [0, 0, 0, 0],
    footR: [0, 0, 0, 0],
  };

  if (em === 'laugh') {
    // 仰天大笑：头颈后仰 + 开心弯眼 ^ ^ + 肚子抽笑 + 欢快剁脚拍翅！
    const s = Math.sin(time * 20);
    const bounce = Math.abs(Math.sin(time * 10));
    out.bodyPitch = (-0.16 + s * 0.10) * env;
    out.syMul = 1 + bounce * 0.11 * env;
    out.sxMul = 1 - bounce * 0.06 * env;
    out.hopY = bounce * 0.055 * env;
    out.spineX = (-0.28 + s * 0.12) * gMul * env;
    out.spineZ = Math.cos(time * 10) * 0.10 * env;
    out.neckShiftY = 0.02 * bounce * env;
    out.wingLFlap = (0.68 + s * 0.34) * env;
    out.wingLSweep = -0.28 * env;
    out.wingRFlap = (0.68 - s * 0.30) * env;
    out.wingRSweep = -0.24 * env;
    out.jaw = (0.28 + Math.abs(s) * 0.16) * env;
    out.eyeMood = 0.95 * env;
    out.browL = -0.16 * env;
    out.browR = 0.16 * env;
    out.tailYaw = s * 0.55 * env;
    out.tailPitch = 0.25 * env;
    const f = Math.sin(time * 16);
    out.footL = [-0.36 * Math.max(0, f) * env, Math.max(0, f) * 0.045 * env, 0.02 * env, 0];
    out.footR = [-0.36 * Math.max(0, -f) * env, Math.max(0, -f) * 0.045 * env, 0.02 * env, 0];
  } else if (em === 'taunt') {
    // 经典百战天虫式转身撅臀摇尾挑衅 + 回眸贱笑！
    const w = Math.sin(time * 22);
    out.yawAdd = (Math.PI * 0.86 * facingSign + w * 0.28) * env;
    out.bodyPitch = 0.26 * env;
    out.bodyRoll = w * 0.22 * env;
    out.spineX = -0.12 * env;
    out.spineY = -0.44 * facingSign * env; // 回头斜眼瞄对手！
    out.spineZ = -w * 0.18 * env;
    out.wingLFlap = (0.48 + Math.abs(w) * 0.26) * env;
    out.wingLSweep = 0.22 * env;
    out.wingRFlap = (0.48 + Math.abs(w) * 0.26) * env;
    out.wingRSweep = 0.22 * env;
    out.tailYaw = w * 0.82 * env;
    out.tailPitch = (0.34 + Math.abs(w) * 0.20) * env;
    out.eyeMood = 0.65 * env;
    out.eyeLookX = -0.75 * facingSign * env;
    out.jaw = (0.14 + Math.abs(w) * 0.12) * env;
    out.footL = [-0.15 * env, 0, 0.015 * env, 0.18 * env];
    out.footR = [-0.15 * env, 0, 0.015 * env, -0.18 * env];
  } else if (em === 'question') {
    // 歪头问号：大幅度呆萌歪头 + 一高一低挑眉 + 摊翅耸肩！
    const pulse = Math.sin(time * 5.2) * 0.06;
    out.bodyRoll = (0.12 + pulse) * facingSign * env;
    out.spineZ = (0.34 + pulse) * facingSign * env;
    out.spineY = 0.16 * facingSign * env;
    out.spineX = 0.06 * env;
    out.neckShiftZ = (isGoose ? 0.04 : 0.015) * env;
    out.wingLFlap = 0.56 * env;
    out.wingLSweep = -0.35 * env;
    out.wingRFlap = 0.44 * env;
    out.wingRSweep = -0.22 * env;
    out.browL = -0.38 * env;
    out.browR = 0.18 * env;
    out.eyeScale = 1 + 0.16 * env;
    out.eyeLookX = 0.45 * facingSign * env;
    out.tailYaw = -0.22 * facingSign * env;
    out.footL = [-0.18 * env, 0.012 * env, 0.018 * env, 0];
  } else if (em === 'yawn') {
    // 催促打哈欠：仰头大哈欠 + 眯眼困倦 + 右脚不耐烦有节奏点地！
    const stretch = smoothBell(progress01);
    const tap = Math.max(0, Math.sin(time * 14));
    out.syMul = 1 - 0.07 * env + 0.05 * stretch;
    out.bodyPitch = -0.12 * stretch;
    out.spineX = -0.28 * gMul * stretch;
    out.neckShiftY = 0.025 * stretch;
    out.jaw = 0.44 * Math.pow(stretch, 0.7);
    out.eyeBlink = 0.72 * stretch;
    out.wingLFlap = (0.32 * stretch + 0.08) * env;
    out.wingRFlap = (0.32 * stretch + 0.08) * env;
    out.browL = -0.18 * stretch;
    out.browR = 0.18 * stretch;
    out.footR = [-0.36 * tap * env, 0.018 * tap * env, 0.024 * env, 0];
  } else if (em === 'sweat') {
    // 抱头冒冷汗：缩脖发抖 + 双翅捂头 + 瞳孔惊恐乱瞟！
    const sh = Math.sin(time * 44);
    out.syMul = 1 - 0.14 * env;
    out.sxMul = 1 + 0.10 * env;
    out.bodyRoll = sh * 0.12 * env;
    out.spineX = 0.20 * env;
    out.spineY = Math.sin(time * 12) * 0.22 * env;
    out.neckShiftY = -(isGoose ? 0.055 : 0.028) * env;
    out.wingLFlap = (0.64 + sh * 0.14) * env;
    out.wingLSweep = -0.92 * env;
    out.wingRFlap = (0.64 - sh * 0.14) * env;
    out.wingRSweep = -0.92 * env;
    out.jaw = (0.28 + Math.abs(sh) * 0.12) * env;
    out.browL = -0.38 * env;
    out.browR = 0.38 * env;
    out.eyeScale = 1 + 0.24 * env;
    out.eyeLookX = Math.sin(time * 14) * 0.9 * env;
    out.footL = [-0.14 * env, 0, 0.01 * env, 0.14 * env];
    out.footR = [-0.14 * env, 0, 0.01 * env, -0.14 * env];
  } else if (em === 'bye') {
    // 欢快挥手送别：原地连跳 + 左翅高举左右大挥 + 弯眼笑！
    const hop = Math.abs(Math.sin(time * 11));
    const wave = Math.sin(time * 24);
    out.hopY = hop * 0.11 * env;
    out.syMul = 1 + hop * 0.12 * env;
    out.bodyRoll = wave * 0.10 * env;
    out.spineZ = -wave * 0.16 * env;
    out.spineX = -0.10 * env;
    out.wingLFlap = (0.98 + wave * 0.24) * env;
    out.wingLSweep = (-0.52 + wave * 0.32) * env;
    out.wingRFlap = (0.30 + hop * 0.20) * env;
    out.jaw = (0.22 + hop * 0.12) * env;
    out.eyeMood = 0.88 * env;
    out.tailYaw = wave * 0.56 * env;
    out.footL = [0.24 * hop * env, 0.03 * hop * env, 0, 0];
    out.footR = [0.24 * hop * env, 0.03 * hop * env, 0, 0];
  } else if (em === 'salute') {
    // 军盔敬礼：立正挺胸拔高 + 并脚 + 左翅干脆利落抬至帽檐！
    out.syMul = 1 + 0.08 * env;
    out.sxMul = 1 - 0.04 * env;
    out.spineX = -0.08 * env;
    out.neckShiftY = (isGoose ? 0.038 : 0.022) * env;
    out.wingLFlap = 0.72 * env;
    out.wingLSweep = -1.12 * env;
    out.wingRFlap = 0.04 * env;
    out.browL = 0.22 * env;
    out.browR = -0.22 * env;
    out.eyeMood = -0.22 * env;
    out.tailPitch = 0.18 * env;
    out.footL = [0, 0, 0.01 * env, -0.08 * env];
    out.footR = [0, 0, 0.01 * env, 0.08 * env];
  } else if (em === 'dizzy') {
    // 烤焦晕星：颈部画圆打转 + 脚步踉跄左右摇晃 + 眼神发懵！
    const s = Math.sin(time * 9.5);
    const c = Math.cos(time * 9.5);
    out.bodyRoll = s * 0.22 * env;
    out.bodyPitch = c * 0.14 * env;
    out.spineX = c * 0.24 * gMul * env;
    out.spineY = s * 0.34 * gMul * env;
    out.spineZ = s * 0.26 * env;
    out.wingLFlap = (0.48 + s * 0.24) * env;
    out.wingLSweep = c * 0.30 * env;
    out.wingRFlap = (0.48 - s * 0.24) * env;
    out.wingRSweep = -c * 0.30 * env;
    out.eyeBlink = (0.38 + 0.28 * Math.abs(s)) * env;
    out.eyeScale = 1 - 0.14 * env;
    out.jaw = (0.20 + 0.10 * Math.abs(c)) * env;
    out.footL = [s * 0.22 * env, Math.max(0, s) * 0.026 * env, 0, 0.12 * env];
    out.footR = [-s * 0.22 * env, Math.max(0, -s) * 0.026 * env, 0, -0.12 * env];
  }

  return out;
}

// ================================================================ 展示台统一生动动画驱动（大厅 / 装扮厅 / 开箱 / 3D 图鉴）

export interface ShowcaseAnimOpts {
  baseYaw: number;
  holdEuler?: THREE.Euler | null;
  /** 外部注入的瞬时跳跃高度（如点击大厅英雄或开箱跃出） */
  jumpY?: number;
  /** 外部注入的挤压弹簧值 */
  squash?: number;
  /** 转台拖拽旋转角速度（驱动真实惯性侧倾与头部滞后！） */
  yawVel?: number;
  /** 正在播放的嘲讽表情与进度 0..1 */
  emote?: EmoteId | null;
  emoteProgress?: number;
  /** 开箱庆祝 / 队友起哄欢呼强度 (0..1) */
  cheerAmt?: number;
  /** 视线注视偏移（比如两侧队友好奇瞄向中央队长） */
  lookAtYaw?: number;
  /** 动作幅度缩放，图鉴全员同框时收敛动作以免相互遮挡。 */
  intensity?: number;
}

/**
 * 一站式驱动任何展示态 `WormRig`（大厅队长、队友、开箱英雄和图鉴）：
 * 涵盖呼吸、自然眨眼、性格化待机小动作、双脚重心轻动、长颈灵动环顾、翘尾摇摆、
 * 持枪右翅柔和随动、头巾飘带拂风与转盘角速度惯性跟随。
 */
export function updateShowcaseRig(
  rig: WormRig,
  life: CharacterLifeClock,
  dt: number,
  time: number,
  opts: ShowcaseAnimOpts,
): void {
  const stepDt = Math.min(0.05, Math.max(0, dt));
  const B = rig.bones;
  const isGoose = rig.bird === 'goose';
  const P = life.persona;
  const inten = opts.intensity ?? 1.0;
  const jumpY = opts.jumpY ?? 0;
  const airborne = jumpY > 0.025;
  const em = opts.emote ?? null;
  const cheer = clamp01(opts.cheerAmt ?? 0);

  const allowFidget = !em && !airborne && cheer < 0.05;
  const fidget = life.stepFidget(stepDt, allowFidget, isGoose);
  const blink = life.stepBlink(stepDt, em === 'sweat' || em === 'laugh' || em === 'bye');

  const ph = time * P.breathRate + life.seed;
  const br = Math.sin(ph);
  const br2 = Math.cos(ph * 0.55);

  let bodyPitch = 0;
  let bodyRoll = (opts.yawVel ?? 0) * -0.045;
  let yawAdd = 0;
  let syMul = 1 + br * P.breathAmp * inten;
  let sxMul = 1 - br * P.breathAmp * 0.45 * inten;
  let extraHopY = fidget.hopY * inten;

  let spineX = (Math.sin(time * 1.45 + life.seed) * 0.045 - P.neckPride * 0.5) * inten;
  let spineY = (Math.sin(time * 0.85 + life.seed) * (isGoose ? 0.14 : 0.09) + (opts.lookAtYaw ?? 0) - (opts.yawVel ?? 0) * 0.08) * inten;
  let spineZ = Math.cos(time * 1.15 + life.seed) * 0.045 * inten;
  let neckShiftY = br * (isGoose ? 0.008 : 0.004) * inten;
  let neckShiftZ = P.neckPride * (isGoose ? 0.18 : 0.06) * inten;

  let wingLFlap = (0.08 + br * 0.045) * inten;
  let wingLSweep = Math.sin(time * 1.8 + life.seed) * 0.05 * inten;
  let wingRAddX = Math.sin(time * 2.1 + life.seed) * 0.045 * inten;
  let wingRAddZ = Math.cos(time * 1.9 + life.seed) * 0.032 * inten;

  let jaw = Math.max(0, br2) * 0.025 * inten;
  let browL = 0;
  let browR = 0;
  let eyeBlink = blink;
  let eyeMood = P.defaultMood;
  let eyeScale = P.defaultEyeScale;
  let eyeLookX = Math.sin(time * 0.9 + life.seed) * 0.25 * inten;
  let eyeLookY = 0;
  let tailYaw = Math.sin(time * 3.2 + life.seed) * 0.16 * P.tailPep * inten;
  let tailPitch = (0.04 + br * 0.05) * inten;
  let footL: [number, number, number, number] = [0, 0, 0, 0];
  let footR: [number, number, number, number] = [0, 0, 0, 0];

  // 叠加性格待机微动作
  if (fidget.active) {
    spineX += fidget.spineX * inten;
    spineY += fidget.spineY * inten;
    spineZ += fidget.spineZ * inten;
    neckShiftY += fidget.neckShiftY * inten;
    neckShiftZ += fidget.neckShiftZ * inten;
    jaw = Math.max(jaw, fidget.jaw * inten);
    wingLFlap += fidget.wingLFlap * inten;
    wingLSweep += fidget.wingLSweep * inten;
    wingRAddZ -= fidget.wingRAdd * inten;
    tailYaw += fidget.tailYaw * inten;
    tailPitch += fidget.tailPitch * inten;
    browL += fidget.browL * inten;
    browR += fidget.browR * inten;
    eyeMood = clamp(eyeMood + fidget.eyeMood * inten, -1, 1);
    eyeLookX = clamp(eyeLookX + fidget.eyeLookX * inten, -1, 1);
    eyeLookY = clamp(fidget.eyeLookY * inten, -1, 1);
    bodyRoll += fidget.bodyRoll * inten;
    footL = [fidget.footL[0] * inten, fidget.footL[1] * inten, fidget.footL[2] * inten, fidget.footL[3] * inten];
    footR = [fidget.footR[0] * inten, fidget.footR[1] * inten, fidget.footR[2] * inten, fidget.footR[3] * inten];
  }

  // 叠加队友欢呼 / 开箱庆贺
  if (cheer > 0.01) {
    const hop = Math.abs(Math.sin(time * 11.5 + life.seed));
    const fl = Math.sin(time * 24 + life.seed);
    extraHopY += hop * 0.095 * cheer;
    syMul += hop * 0.09 * cheer;
    spineX -= 0.18 * cheer;
    spineZ += fl * 0.12 * cheer;
    wingLFlap = Math.max(wingLFlap, (0.66 + fl * 0.32) * cheer);
    wingLSweep -= 0.34 * cheer;
    wingRAddZ -= (0.14 + Math.abs(fl) * 0.12) * cheer;
    jaw = Math.max(jaw, (0.24 + hop * 0.16) * cheer);
    eyeMood = Math.max(eyeMood, 0.85 * cheer);
    tailYaw += fl * 0.55 * cheer;
    footL = [0.22 * hop * cheer, 0.03 * hop * cheer, 0, 0.06 * cheer];
    footR = [0.22 * hop * cheer, 0.03 * hop * cheer, 0, -0.06 * cheer];
  }

  // 叠加 8 套完整 3D 嘲讽表演
  if (em) {
    const ep = evalEmoteChoreography(em, opts.emoteProgress ?? 0.5, time, 1, isGoose);
    bodyPitch += ep.bodyPitch;
    bodyRoll += ep.bodyRoll;
    yawAdd += ep.yawAdd;
    extraHopY += ep.hopY;
    syMul *= ep.syMul;
    sxMul *= ep.sxMul;
    spineX = ep.spineX;
    spineY = ep.spineY;
    spineZ = ep.spineZ;
    neckShiftY = ep.neckShiftY;
    neckShiftZ = ep.neckShiftZ;
    wingLFlap = ep.wingLFlap;
    wingLSweep = ep.wingLSweep;
    wingRAddX += (ep.wingRSweep * 0.25);
    wingRAddZ -= ep.wingRFlap * 0.22;
    jaw = ep.jaw;
    browL = ep.browL;
    browR = ep.browR;
    eyeBlink = Math.max(eyeBlink, ep.eyeBlink);
    eyeMood = ep.eyeMood;
    eyeScale = ep.eyeScale;
    eyeLookX = ep.eyeLookX;
    tailYaw = ep.tailYaw;
    tailPitch = ep.tailPitch;
    footL = ep.footL;
    footR = ep.footR;
  }

  // 空中跳跃扑腾叠层
  if (airborne) {
    const fl = Math.sin(time * 30);
    wingLFlap = Math.max(wingLFlap, 0.64 + fl * 0.34);
    wingLSweep = -0.24 + fl * 0.14;
    wingRAddX = -0.10 + fl * 0.08;
    wingRAddZ = -0.18 - fl * 0.12;
    const af = evalAirFeet(time, 3.0, 'jump');
    footL = af.footL;
    footR = af.footR;
  }

  const sq = (opts.squash ?? 0) * 0.045;
  rig.turnGroup.position.y = extraHopY;
  rig.turnGroup.rotation.set(bodyPitch, opts.baseYaw + Math.sin(time * 1.1 + life.seed) * 0.04 * inten + yawAdd, bodyRoll);
  rig.turnGroup.scale.set(
    sxMul * (1 - sq * 0.55),
    syMul * (1 + sq),
    sxMul * (1 - sq * 0.55),
  );

  // 独立双翅（右翅围绕 applyShowcaseWeaponPose 基准角柔顺摆动，0 悬空脱节！）
  if (B.wingL && B.wingR) {
    B.wingL.rotation.set(wingLSweep, 0, clamp(wingLFlap, -0.14, 1.24));
    const h = opts.holdEuler;
    if (h) {
      B.wingR.rotation.set(h.x + wingRAddX, h.y, h.z + wingRAddZ);
    } else {
      B.wingR.rotation.set(wingLSweep, 0, -clamp(wingLFlap, -0.14, 1.24));
    }
  } else if (B.wings) {
    B.wings.scale.set(1, 1, 1);
    B.wings.rotation.x = Math.sin(time * 2.8 + life.seed) * 0.06;
  }

  if (B.jaw) {
    B.jaw.rotation.x = clamp(jaw, 0, 0.44);
  }
  if (B.bandTail) {
    const breeze = (opts.yawVel ?? 0) * 0.12;
    B.bandTail.rotation.set(
      0.14 + Math.sin(time * 4.6 + life.seed) * 0.14 * inten,
      Math.cos(time * 3.4 + life.seed) * 0.12 * inten + breeze,
      0,
    );
  }

  rig.browL.rotation.set(0, 0, browL);
  rig.browR.rotation.set(0, 0, browR);
  rig.syncFace();

  rig.applyElasticPose({
    spineX,
    spineY,
    spineZ,
    neckShiftY,
    neckShiftZ,
    footL,
    footR,
    tailYaw,
    tailPitch,
    blink: eyeBlink,
    eyeMood,
    eyeScale,
    eyeLookX,
    eyeLookY,
    flash: 0,
  });
}
