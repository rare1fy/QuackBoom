// Shared high-level effects (port of v5 02_world.js fx*): glow, sparks, embers, smoke, rings, flares, chips, the main impact,
// trails, status bursts, heal, shield. Colours come from COL so look packs can retint them.
import * as THREE from 'three';
import { V3, C, R, TAU, WHITE } from '../engine/world';
import { PADD, PALPHA, TILE } from '../engine/particles';
import { ringFx, decalFx, lightPulse, addDebris, type RingOpts } from '../engine/prims';
import { shake, hitstop, after, clamp } from '../engine/clock';
import { cue } from '../../audio/cues';
import { PERF } from '../look/perf';

const fxN = (n: number) => Math.max(1, Math.round(n * PERF.spec.fxScale));

export const COL = {
  fire: C(0xff7a30), ice: C(0x7ad8ff), thunder: C(0xfff07a), poison: C(0x7af06a), holy: C(0xffc850), gold: C(0xffd060),
  red: C(0xff5040), blue: C(0x70b8ff), purple: C(0xc080ff), green: C(0x70f090), white: C(0xffffff), orange: C(0xff9a48),
};
type Col = THREE.ColorRepresentation;
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

export function fxGlow(p: THREE.Vector3, color: Col, size = 1.2, life = 0.3, bright = 3) { PADD.emit({ p, c0: C(color), bright, s0: size * 0.4, s1: size, life, tile: TILE.glow, fadeIn: 0.05, rot: 0 }); }
export function fxSparks(p: THREE.Vector3, color: Col, n = 14, speed = 6, o: { dir?: THREE.Vector3; dirK?: number; spread?: number; size?: number; life?: number; hot?: boolean; bright?: number; stretch?: number; grav?: number; drag?: number } = {}) {
  const c = C(color);
  const cnt = fxN(n);
  for (let i = 0; i < cnt; i++) {
    const d = V3(R(-1, 1), R(-0.2, 1), R(-1, 1)).normalize(); if (o.dir) d.addScaledVector(o.dir, o.dirK ?? 1.2).normalize();
    PADD.emit({ p: p.clone().addScaledVector(d, R(0, o.spread ?? 0.1)), v: d.multiplyScalar(speed * R(0.35, 1)), s0: o.size ?? R(0.05, 0.09), s1: 0.01, life: (o.life ?? 0.45) * R(0.6, 1.2), c0: o.hot ? WHITE : c, c1: c, bright: o.bright ?? 3, tile: TILE.spark, stretch: o.stretch ?? 0.06, grav: o.grav ?? 8, drag: o.drag ?? 1.2, fadeIn: 0.02 });
  }
}
export function fxEmbers(p: THREE.Vector3, color: Col, n = 10, o: { r?: number; up?: number; life?: number } = {}) {
  const c = C(color);
  const cnt = fxN(n);
  for (let i = 0; i < cnt; i++) PADD.emit({ p: p.clone().add(V3(R(-1, 1) * (o.r ?? 0.5), R(0, 0.4), R(-1, 1) * (o.r ?? 0.5))), v: V3(R(-0.5, 0.5), R(0.6, 2.2) * (o.up ?? 1), R(-0.5, 0.5)), s0: R(0.04, 0.08), s1: 0.01, life: R(0.8, 1.8) * (o.life ?? 1), c0: WHITE, c1: c, bright: 2.6, tile: TILE.glow, drag: 0.8, grav: -0.4, fadeIn: 0.1 });
}
export function fxSmoke(p: THREE.Vector3, color: Col = 0x6a7a74, n = 6, o: { r?: number; spd?: number; up?: number; s?: number; life?: number; alpha?: number } = {}) {
  const c = C(color);
  const cnt = fxN(n);
  for (let i = 0; i < cnt; i++) PALPHA.emit({ p: p.clone().add(V3(R(-1, 1) * (o.r ?? 0.3), R(0, 0.3), R(-1, 1) * (o.r ?? 0.3))), v: V3(R(-1, 1) * (o.spd ?? 0.6), R(0.2, 1) * (o.up ?? 1), R(-1, 1) * (o.spd ?? 0.6)), s0: (o.s ?? 0.5) * R(0.6, 1), s1: (o.s ?? 0.5) * R(1.8, 2.8), life: (o.life ?? 1.4) * R(0.7, 1.2), c0: c, c1: c.clone().multiplyScalar(0.6), alpha: o.alpha ?? 0.45, tile: TILE.smoke, drag: 1.4, grav: -0.15, spin: R(-0.6, 0.6), fadeIn: 0.12 });
}
export function fxRing(p: THREE.Vector3, color: Col, radius = 2, o: RingOpts = {}) { ringFx(p, { color, radius, ...o }); }
export function fxFlare(p: THREE.Vector3, color: Col, size = 1.5, life = 0.35) { PADD.emit({ p, c0: WHITE, c1: C(color), bright: 3.5, s0: size, s1: size * 0.3, life, tile: TILE.flare, rot: R(-0.3, 0.3), spin: R(-1, 1), fadeIn: 0.02 }); }
export function fxChips(p: THREE.Vector3, cols: Col[], n = 10, o: { dir?: THREE.Vector3; speed?: number; up?: number; size?: number; glow?: number } = {}) {
  const cnt = fxN(n);
  for (let i = 0; i < cnt; i++) {
    const d = V3(R(-1, 1), R(0.2, 1), R(-1, 1)).normalize(); if (o.dir) d.addScaledVector(o.dir, 0.9).normalize();
    addDebris(p.clone().add(V3(R(-0.2, 0.2), R(-0.2, 0.2), R(-0.2, 0.2))), d.multiplyScalar((o.speed ?? 5) * R(0.4, 1.1)).add(V3(0, (o.up ?? 3) * R(0.4, 1), 0)), (o.size ?? 0.12) * R(0.6, 1.2), pick(cols), R(0.9, 1.6), 1, o.glow ?? 0.6);
  }
}
/** The main hit: core flash + hot sparks + billboard shockwave + ground ring + decal + chips + smoke + speed lines + light + camera. */
export function fxImpact(p: THREE.Vector3, color: Col, power = 1, o: { dir?: THREE.Vector3; ground?: boolean; chips?: Col[]; stop?: boolean; noShake?: boolean } = {}) {
  const c = C(color), pw = clamp(power, 0.4, 3.2);
  fxGlow(p, c, Math.min(0.9, 0.36 * pw), 0.12 + 0.04 * pw, 0.6);
  fxFlare(p, c, Math.min(1.8, 0.7 * pw), 0.18 + 0.04 * pw);
  fxSparks(p, c, Math.round(12 + 10 * pw), 5 + 3 * pw, { hot: true, dir: o.dir, dirK: 0.8, stretch: 0.07, life: 0.4 + 0.15 * pw });
  fxRing(p, c, 1.3 + 0.9 * pw, { billboard: true, life: 0.28 + 0.08 * pw, width: 0.2, fill: 0.03, bright: 1.8 });
  if (o.ground !== false) { fxRing(V3(p.x, 0.04, p.z), c, 1.4 + 1.1 * pw, { life: 0.5 + 0.1 * pw, width: 0.18, bright: 1.6 }); decalFx(V3(p.x, 0, p.z), { radius: 1 + 0.6 * pw, alpha: 0.45, life: 2.2 }); }
  if (o.chips) fxChips(p, o.chips, Math.round(6 + 8 * pw), { dir: o.dir, speed: 4 + pw * 2, glow: 0.5 });
  fxSmoke(V3(p.x, 0.15, p.z - 0.2), 0x4a504c, Math.round(2 + 2 * pw), { s: 0.28 + 0.08 * pw, alpha: 0.28, r: 0.5, up: 0.6 });
  for (let i = 0; i < Math.round(6 + 6 * pw); i++) { const d = V3(R(-1, 1), R(-0.6, 1), R(-0.3, 0.6)).normalize(); PADD.emit({ p: p.clone().addScaledVector(d, 0.2), v: d.multiplyScalar(R(9, 15) * (0.7 + 0.3 * pw)), s0: 0.06, s1: 0.02, life: R(0.1, 0.18), c0: WHITE, c1: c, bright: 2.0, tile: TILE.streak, stretch: 0.045, drag: 4 }); }
  fxEmbers(p, c, Math.round(4 + 5 * pw), { r: 0.35, life: 0.9 });
  if (pw > 1.1) after(0.09, () => fxRing(p, c, 0.9 + 0.7 * pw, { billboard: true, life: 0.3, width: 0.12, fill: 0, bright: 2 }));
  lightPulse(V3(p.x, 0.25, p.z + 1.2), c, Math.min(2.2, 0.9 + 0.5 * pw), 0.22 + 0.06 * pw, 4 + pw);
  if (!o.noShake) shake(0.12 + 0.12 * pw);
  if (o.stop !== false) hitstop(0.035 + 0.035 * pw);
}

/** 对标 Worms W.M.D. PFX_LargeExplosion 8 层爆炸与武器专属彩蛋配方（无重复震屏） */
export function fxWmdExplosion(
  p: THREE.Vector3,
  radius: number,
  power = 1,
  style: string = 'default'
) {
  const pw = clamp(power, 0.45, 2.4);
  const coreCol =
    style === 'holy'
      ? 0xfff2a0
      : style === 'banana'
        ? 0xffe042
        : style === 'petrol' || style === 'barrel'
          ? 0xff5a1e
          : style === 'cluster'
            ? 0xff9e38
            : style === 'sheep'
              ? 0xffb858
              : 0xff8436;

  // 1) 主冲击核心（闪斑 + 火花 + 烟雾 + 光脉冲，关闭内部 shake/stop 交由 show.ts 单源调度）
  fxImpact(p, coreCol, pw, { ground: false, stop: false, noShake: true });

  // 2) W.M.D. 双段变色冲击环（PFX_LargeExplosion_Shockwave: 白→淡青蓝→橙红，0.375s）
  fxRing(p, style === 'holy' ? 0xfff4b0 : 0x9ce2ff, radius * 1.18, {
    billboard: true,
    life: 0.375,
    width: 0.24,
    fill: 0.04,
    bright: 2.2,
  });

  // 3) 膨胀火球云 + 高速冲出黑烟云（ExpandingClouds + BlastClouds）
  const cloudN = Math.round(4 + pw * 3.5);
  for (let i = 0; i < cloudN; i++) {
    const a = (i / cloudN) * TAU + R(-0.25, 0.25);
    const spd = R(1.8, 4.4) * (0.7 + 0.35 * pw);
    PALPHA.emit({
      p: p.clone().add(V3(Math.cos(a) * radius * 0.22, Math.sin(a) * radius * 0.22, R(-0.2, 0.2))),
      v: V3(Math.cos(a) * spd, Math.sin(a) * spd + R(0.6, 1.8), R(-0.5, 0.5)),
      s0: 0.45 + 0.16 * pw,
      s1: 1.25 + 0.48 * pw,
      life: R(0.65, 1.15),
      c0: C(style === 'holy' ? 0xfff0b0 : style === 'barrel' ? 0x2c2826 : 0x5c5852),
      c1: C(0x282628),
      alpha: style === 'barrel' ? 0.58 : 0.42,
      tile: TILE.smoke,
      drag: 2.2,
      grav: -0.35,
      spin: R(-1.2, 1.2),
      fadeIn: 0.05,
    });
  }

  // 4) 武器专属 W.M.D. 彩蛋粒子叠加层
  if (style === 'holy') {
    // 圣光金鸭蛋：通天金色光柱 + 满屏金星闪耀（PFX_HolyHandGrenade_Twinkle）
    fxRing(p, 0xffe46b, radius * 1.48, { billboard: true, life: 0.55, width: 0.32, fill: 0.08, bright: 2.8 });
    for (let i = 0; i < 22; i++) {
      PADD.emit({
        p: p.clone().add(V3(R(-radius * 0.5, radius * 0.5), R(-0.3, radius * 0.8), R(-0.4, 0.4))),
        v: V3(R(-2.2, 2.2), R(3.5, 9.5), R(-0.8, 0.8)),
        s0: R(0.22, 0.44),
        s1: 0.04,
        life: R(0.55, 1.05),
        c0: WHITE,
        c1: C(0xffd84a),
        bright: 3.4,
        tile: TILE.flare,
        spin: R(-5, 5),
        drag: 1.2,
        fadeIn: 0.04,
      });
    }
    for (let i = 0; i < 14; i++) {
      PADD.emit({
        p: p.clone().add(V3(R(-radius * 0.28, radius * 0.28), i * 0.65, 0.1)),
        v: V3(0, R(2.2, 4.8), 0),
        s0: 0.95,
        s1: 0.18,
        life: 0.58,
        c0: WHITE,
        c1: C(0xffe070),
        bright: 2.6,
        tile: TILE.glow,
        fadeIn: 0.03,
      });
    }
  } else if (style === 'banana') {
    // 香蕉弹：漫天金黄香蕉瓣 + 金星闪耀（PFX_BananaBomb_Bananas + Twinkle）
    fxChips(p, [0xffe032, 0xf2b818, 0x90be2c], 14, { speed: 7.5, up: 4.5, size: 0.14, glow: 0.4 });
    fxComicStars(p, 12, 0xffe448);
  } else if (style === 'dynamite') {
    // 嗤火大雷管：漫天红白金碎纸屑（PFX_Dynamite_Confetti）+ 蘑菇烟柱
    fxChips(p, [0xff3b30, 0xfff4e0, 0xffcc33, 0xe84838], 20, { speed: 7.8, up: 5.2, size: 0.12, glow: 0.35 });
    fxSmoke(p.clone().add(V3(0, 0.8, 0)), 0x3e3a38, 8, { s: 0.65, r: 0.6, up: 2.4, life: 1.6, alpha: 0.48 });
  } else if (style === 'sheep') {
    // 暴走自爆鸡：漫天蓬松白羽绒毛 + 漫画金星
    fxChips(p, [0xf8f6f0, 0xffe484, 0xff8c30], 16, { speed: 6.8, up: 4.6, size: 0.14, glow: 0.3 });
    fxComicStars(p, 10, 0xffd95a);
  } else if (style === 'petrol' || style === 'barrel') {
    // 油桶/汽油瓶：炽烈火雨与浓黑油烟
    fxSparks(p, 0xff5a18, 18, 7.5, { hot: true, size: 0.1, life: 0.65, grav: 11 });
    fxSmoke(p.clone().add(V3(0, 0.5, 0)), 0x262428, 7, { s: 0.6, r: 0.7, up: 2.0, life: 1.7, alpha: 0.52 });
  } else if (style === 'cluster') {
    fxSparks(p, 0xffc864, 16, 9.0, { hot: true, stretch: 0.11, life: 0.42 });
  }
}

/** 火箭筒尾迹扩张烟环（对标 PFX_BazookaTrail_Rings） */
export function fxBazookaRing(p: THREE.Vector3, vx: number, vy: number) {
  PALPHA.emit({
    p: p.clone(),
    v: V3(-vx * 0.04, -vy * 0.04 + 0.2, R(-0.08, 0.08)),
    s0: 0.16,
    s1: 0.52,
    life: 0.42,
    c0: C(0xf0ece2),
    c1: C(0x8a9096),
    alpha: 0.46,
    tile: TILE.ring,
    drag: 2.4,
    fadeIn: 0.02,
  });
}

/** 漫画感金星爆裂（对标 PFX_BaseballBatHit_Stars / FirePunchHit） */
export function fxComicStars(p: THREE.Vector3, count = 12, color: Col = 0xffe458) {
  const c = C(color);
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU + R(-0.2, 0.2);
    const spd = R(3.2, 7.8);
    PADD.emit({
      p: p.clone().add(V3(R(-0.15, 0.15), R(-0.15, 0.15), R(-0.1, 0.2))),
      v: V3(Math.cos(a) * spd, Math.sin(a) * spd + R(0.8, 2.2), R(-0.8, 0.8)),
      s0: R(0.18, 0.34),
      s1: 0.03,
      life: R(0.38, 0.72),
      c0: WHITE,
      c1: c,
      bright: 3.1,
      tile: TILE.flare,
      spin: R(-7, 7),
      drag: 2.0,
      grav: 4.5,
      fadeIn: 0.02,
    });
  }
}

/** 挨炸贴坡滑行烟尘与碎石（对标 PFX_Skid） */
export function fxSkidDust(p: THREE.Vector3, vx: number) {
  PALPHA.emit({
    p: p.clone().add(V3(R(-0.14, 0.14), 0.06, R(-0.1, 0.15))),
    v: V3(-vx * 0.25 + R(-0.6, 0.6), R(0.6, 1.5), R(-0.3, 0.3)),
    s0: 0.22,
    s1: 0.62,
    life: R(0.38, 0.68),
    c0: C(0xc2b298),
    c1: C(0x7c7060),
    alpha: 0.42,
    tile: TILE.smoke,
    drag: 2.0,
    fadeIn: 0.04,
  });
  if (Math.random() < 0.6) {
    addDebris(
      p.clone().add(V3(0, 0.08, 0.1)),
      V3(-vx * 0.35 + R(-1.2, 1.2), R(1.4, 3.2), R(-0.5, 0.5)),
      0.075,
      0x8b6e4e,
      0.55,
      1,
      0
    );
  }
}

/** 火焰落水滋滋白色蒸汽（对标 PFX_Steam） */
export function fxSteam(p: THREE.Vector3) {
  for (let i = 0; i < 4; i++) {
    PALPHA.emit({
      p: p.clone().add(V3(R(-0.2, 0.2), 0.08, R(-0.15, 0.15))),
      v: V3(R(-0.4, 0.4), R(1.4, 2.8), R(-0.2, 0.2)),
      s0: 0.24,
      s1: 0.82,
      life: R(0.55, 0.95),
      c0: C(0xf4f8fc),
      c1: C(0xd0dce8),
      alpha: 0.45,
      tile: TILE.smoke,
      drag: 1.5,
      grav: -0.4,
      fadeIn: 0.06,
    });
  }
}

/** 弹坑内持续升腾余烟与火星（对标 PFX_LargeSmoke） */
export function fxCraterSmoke(p: THREE.Vector3, radius: number) {
  PALPHA.emit({
    p: p.clone().add(V3(R(-radius * 0.45, radius * 0.45), R(-radius * 0.2, radius * 0.15), R(-0.2, 0.2))),
    v: V3(R(-0.35, 0.35), R(0.75, 1.65), R(-0.15, 0.15)),
    s0: 0.36,
    s1: 1.15,
    life: R(1.1, 1.9),
    c0: C(0x4c4a4c),
    c1: C(0x2e2d32),
    alpha: 0.32,
    tile: TILE.smoke,
    drag: 0.9,
    grav: -0.25,
    spin: R(-0.6, 0.6),
    fadeIn: 0.15,
  });
  if (Math.random() < 0.45) {
    PADD.emit({
      p: p.clone().add(V3(R(-radius * 0.4, radius * 0.4), 0, 0.1)),
      v: V3(R(-0.5, 0.5), R(1.2, 2.6), 0),
      s0: 0.055,
      s1: 0.01,
      life: R(0.6, 1.1),
      c0: WHITE,
      c1: C(0xff7824),
      bright: 2.5,
      tile: TILE.glow,
      drag: 0.8,
      grav: -0.5,
    });
  }
}

/** 大爆炸震落周边悬崖/岩洞顶棚细沙浮尘（对标 PFX_LargeFallingDust） */
export function fxFallingDust(p: THREE.Vector3, span = 3.2) {
  for (let i = 0; i < 6; i++) {
    PALPHA.emit({
      p: p.clone().add(V3(R(-span, span), R(0.4, 2.4), R(-0.2, 0.3))),
      v: V3(R(-0.25, 0.25), R(-1.8, -0.7), 0),
      s0: 0.18,
      s1: 0.52,
      life: R(0.75, 1.35),
      c0: C(0xbaa88c),
      c1: C(0x8a7a64),
      alpha: 0.3,
      tile: TILE.smoke,
      drag: 0.6,
      grav: 1.6,
      fadeIn: 0.1,
    });
  }
}
/** A continuous ribbon of glow between two points (called every frame by moving objects so trails never look dotted). */
export function trailSeg(a: THREE.Vector3, b: THREE.Vector3, color: Col, size = 0.2, o: { life?: number; core?: THREE.Color; bright?: number; spark?: number } = {}) {
  const L = a.distanceTo(b), n = Math.min(18, Math.max(1, Math.ceil(L / Math.max(0.025, size * 0.4)))), c = C(color);
  for (let i = 1; i <= n; i++) { const p = a.clone().lerp(b, i / n); PADD.emit({ p, v: V3(R(-0.15, 0.15), R(-0.05, 0.2), R(-0.15, 0.15)), s0: size * (0.85 + 0.3 * Math.random()), s1: size * 0.15, life: (o.life ?? 0.3) * R(0.8, 1.15), c0: o.core ?? c.clone().lerp(WHITE, 0.3), c1: c, bright: o.bright ?? 2.2, tile: TILE.glow, fadeIn: 0 }); }
  if (Math.random() < (o.spark ?? 0.5)) { const d = b.clone().sub(a).normalize(); PADD.emit({ p: b.clone(), v: d.multiplyScalar(-R(1, 3)).add(V3(R(-1.5, 1.5), R(-0.5, 1.5), R(-1.5, 1.5))), s0: 0.05, s1: 0.01, life: 0.4, c0: WHITE, c1: c, bright: 3, tile: TILE.spark, grav: 5, stretch: 0.05 }); }
}
export function fxStatus(p: THREE.Vector3, type: string) {
  if (type === 'poison') { for (let i = 0; i < 14; i++) PALPHA.emit({ p: p.clone().add(V3(R(-0.5, 0.5), R(-0.3, 0.5), R(-0.2, 0.4))), v: V3(R(-0.2, 0.2), R(0.6, 1.4), 0), s0: R(0.08, 0.16), s1: R(0.12, 0.2), life: R(0.8, 1.3), c0: C(0x8af070), c1: C(0x3a8a3a), alpha: 0.85, tile: TILE.ring, drag: 0.5 }); fxGlow(p, COL.poison, 1.4, 0.4, 1.6); cue('poison'); }
  else if (type === 'burn') { for (let i = 0; i < 22; i++) PADD.emit({ p: p.clone().add(V3(R(-0.45, 0.45), R(-0.5, 0.2), R(-0.2, 0.3))), v: V3(R(-0.3, 0.3), R(1.2, 2.6), 0), s0: R(0.18, 0.3), s1: 0.03, life: R(0.4, 0.8), c0: C(0xffe080), c1: C(0xff3010), bright: 2.6, tile: TILE.glow, drag: 1, fadeIn: 0.05 }); fxSmoke(p.clone().add(V3(0, 0.6, 0)), 0x302020, 4, { alpha: 0.4 }); cue('burn'); }
  else if (type === 'weak') { for (let i = 0; i < 10; i++) PADD.emit({ p: p.clone().add(V3(R(-0.5, 0.5), R(0.2, 0.8), 0.2)), v: V3(0, R(-1.6, -0.8), 0), s0: 0.12, s1: 0.05, life: 0.7, c0: C(0xc0b0d0), bright: 1.6, tile: TILE.streak, stretch: 0.25 }); fxGlow(p, 0x9a8ab0, 1.2, 0.4, 1.4); }
  else if (type === 'vulnerable') { fxSparks(p, 0xff9a48, 16, 3, { life: 0.5, grav: 2 }); fxRing(p, 0xff9a48, 1.1, { billboard: true, life: 0.4, width: 0.12 }); }
  else if (type === 'freeze') { for (let i = 0; i < 16; i++) PADD.emit({ p: p.clone().add(V3(R(-0.6, 0.6), R(-0.5, 0.6), R(-0.2, 0.4))), v: V3(R(-0.6, 0.6), R(-0.2, 0.6), 0), s0: R(0.1, 0.18), s1: 0.02, life: R(0.6, 1), c0: WHITE, c1: COL.ice, bright: 2.4, tile: TILE.flare, spin: R(-2, 2) }); fxRing(p, COL.ice, 1.4, { billboard: true, life: 0.5 }); }
  else if (type === 'strength') { fxEmbers(p, 0xff7040, 14, { r: 0.4 }); fxGlow(p, 0xff6030, 1.4, 0.4, 2); }
  // fx5: 眩晕 had no burst at all (only the 「晕」 word): gold stars knocked out of the head + a flat ring
  else if (type === 'stun') { const h = p.clone().add(V3(0, 0.7, 0)); for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU; PADD.emit({ p: h.clone(), v: V3(Math.cos(a) * R(1.4, 2.4), R(0.6, 1.6), Math.sin(a) * R(1.4, 2.4)), s0: 0.16, s1: 0.05, life: R(0.45, 0.7), c0: WHITE, c1: C(0xffe07a), bright: 2.6, tile: TILE.flare, spin: R(-4, 4), drag: 2, grav: 2, fadeIn: 0 }); } fxRing(h, 0xffe07a, 1.0, { billboard: true, life: 0.35, width: 0.12 }); cue('block', 0.5); }
}
export function fxHeal(p: THREE.Vector3) { for (let i = 0; i < 14; i++) PADD.emit({ p: p.clone().add(V3(R(-0.5, 0.5), R(-0.4, 0.3), R(-0.3, 0.3))), v: V3(0, R(0.8, 1.8), 0), s0: R(0.08, 0.14), s1: 0.03, life: R(0.7, 1.1), c0: WHITE, c1: COL.green, bright: 2.4, tile: TILE.flare, fadeIn: 0.15 }); fxGlow(p, COL.green, 1.6, 0.5, 1.6); }
export function fxShield(p: THREE.Vector3, r = 0.9) {
  fxRing(V3(p.x, 0.05, p.z), COL.blue, r * 1.4, { life: 0.6, width: 0.2, fill: 0.3 });
  for (let i = 0; i < 18; i++) { const a = (i / 18) * TAU; PADD.emit({ p: V3(p.x + Math.cos(a) * r, 0.1, p.z + Math.sin(a) * r * 0.6), v: V3(0, R(1.2, 2.4), 0), s0: 0.09, s1: 0.02, life: 0.6, c0: WHITE, c1: COL.blue, bright: 2.6, tile: TILE.streak, stretch: 0.2 }); }
  fxGlow(V3(p.x, 0.8, p.z), COL.blue, 1.8, 0.45, 1.8);
}
