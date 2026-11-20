// 软萌节肢虫程序化动作演员（WormActor）与 3D 实物瞄准辅助系统（AimGuide，全 InstancedMesh + 合并顶点色网格极低 Draw Call）
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { scene } from '../engine/world';
import { resetPose, rot, mov, Spring, curve } from '../actors/rig';
import { toon, glow } from '../look/toon';
import { WEAPONS, type WeaponId } from '../../core/worm/data';
import type { Sim, Worm } from '../../core/worm/sim';
import { buildWormRig, WORM_CELL, type WormRig } from './wormBody';
import { buildWeaponMesh } from './weapons3d';

const FLASH_WHITE = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });

/** 将多个带发光色阶的几何体合成为单个非索引顶点色 BufferGeometry */
function mergeGlowParts(parts: Array<{ geo: THREE.BufferGeometry; color: number; intensity: number }>): THREE.BufferGeometry {
  const list: THREE.BufferGeometry[] = [];
  const c = new THREE.Color();
  for (const item of parts) {
    const g = item.geo.index ? item.geo.toNonIndexed() : item.geo.clone();
    for (const k of Object.keys(g.attributes)) {
      if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    const n = g.attributes.position.count;
    const rgb = new Float32Array(n * 3);
    c.setHex(item.color).multiplyScalar(item.intensity);
    for (let i = 0; i < n; i++) {
      rgb[i * 3] = c.r;
      rgb[i * 3 + 1] = c.g;
      rgb[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    list.push(g);
  }
  const merged = mergeGeometries(list, false)!;
  for (const g of list) g.dispose();
  merged.computeBoundingSphere();
  return merged;
}

// ================================================================ 软萌节肢虫角色演员

export class WormActor {
  root: THREE.Group;
  private rig: WormRig;
  private weaponCache = new Map<WeaponId, THREE.Group>();
  private shownWeapon: WeaponId | null = null;

  // 程序化动画弹簧与相位状态
  private yawSpring: Spring;
  private squashSpring = new Spring(0, 260, 16);
  private equipSpring = new Spring(1, 280, 18);
  private arrowScale = 0;
  private walkPhase = 0;
  private idleSeed: number;
  private wasGrounded = true;
  private lastVy = 0;
  private lastHp: number;

  // 后空翻与被炸飞空中翻滚
  private backflipT = -1;
  private readonly backflipDur = 0.66;
  private tumbleAngle = 0;

  // 受击闪白与死亡消隐
  private flashT = 0;
  private sinkOffset = 0;

  // 攻击后坐力 / 挥棒计时
  private atkWeapon: WeaponId | null = null;
  private atkT = 99;
  private atkDur = 0.32;

  constructor(worm: Worm) {
    this.rig = buildWormRig(worm.team, worm.hat);
    this.root = this.rig.root;
    this.root.position.set(worm.x, worm.y, 0);
    this.yawSpring = new Spring(worm.facing > 0 ? 1.15 : -1.15, 220, 20);
    this.idleSeed = worm.id * 1.73 + worm.slot * 0.91;
    this.lastHp = worm.hp;
    scene.add(this.root);
  }

  /** 触发开火 / 挥棒 / 投掷动作演出 */
  triggerAttack(weapon: WeaponId): void {
    this.atkWeapon = weapon;
    this.atkT = 0;
    this.atkDur = weapon === 'bat' ? 0.38 : weapon === 'dynamite' ? 0.30 : 0.28;
    this.squashSpring.kick(weapon === 'bat' ? 2.4 : -1.8);
  }

  private ensureWeaponShown(w: WeaponId | null): void {
    if (w === this.shownWeapon) return;
    if (this.shownWeapon) {
      const prev = this.weaponCache.get(this.shownWeapon);
      if (prev) prev.visible = false;
    }
    this.shownWeapon = w;
    if (!w || w === 'jetpack') return;

    let mesh = this.weaponCache.get(w);
    if (!mesh) {
      mesh = buildWeaponMesh(w);
      this.weaponCache.set(w, mesh);
      this.rig.weaponHolder.add(mesh);
    }
    mesh.visible = true;
    this.equipSpring.x = 0.35;
    this.equipSpring.v = 6.5;
  }

  sync(worm: Worm, sim: Sim, dt: number, time: number): void {
    const stepDt = Math.min(Math.max(dt, 0), 0.05);
    const B = this.rig.bones;
    const u = WORM_CELL;

    // ---------------------------------------------------------------- 1. 阵亡与落水消隐处理
    if (!worm.alive) {
      this.rig.arrowMarker.visible = false;
      this.rig.aimPivot.visible = false;
      this.rig.jetpackGroup.visible = false;
      if (worm.drowned) {
        this.sinkOffset = Math.min(1.6, this.sinkOffset + stepDt * 1.8);
        this.root.position.set(worm.x, worm.y - this.sinkOffset, 0);
        const sc = Math.max(0.01, 1 - this.sinkOffset * 0.6);
        this.rig.turnGroup.scale.setScalar(sc);
        this.root.visible = sc > 0.03;
      } else {
        this.root.visible = false;
      }
      return;
    }

    this.root.visible = true;
    this.sinkOffset = 0;
    this.root.position.set(worm.x, worm.y, 0);

    // ---------------------------------------------------------------- 2. 受击监测与闪白反馈
    if (worm.hp < this.lastHp) {
      this.flashT = 0.10;
      this.squashSpring.kick(-3.2);
    }
    this.lastHp = worm.hp;
    if (worm.hurtT > 0.02) {
      this.flashT = Math.max(this.flashT, Math.min(0.09, worm.hurtT * 0.4));
    }
    this.flashT = Math.max(0, this.flashT - stepDt);
    const bodyMat = this.flashT > 0 ? FLASH_WHITE : this.rig.solidMat;
    for (const m of this.rig.meshes) {
      m.material = bodyMat;
    }

    // ---------------------------------------------------------------- 3. 起跳、后空翻与落地弹性监测
    if (this.wasGrounded && !worm.grounded && !worm.sliding && !worm.jetpack) {
      if (worm.vy > 7.2) {
        this.backflipT = 0;
      } else if (worm.vy > 2.2) {
        this.squashSpring.kick(2.8);
      }
    } else if (!this.wasGrounded && worm.grounded) {
      this.backflipT = -1;
      this.tumbleAngle = 0;
      const impact = Math.min(4.8, Math.max(1.2, -this.lastVy * 0.35));
      this.squashSpring.kick(-impact);
    }
    this.wasGrounded = worm.grounded;
    this.lastVy = worm.vy;

    // ---------------------------------------------------------------- 4. 重置基础骨骼姿态并叠加程序化动作
    resetPose(B);
    this.rig.browL.rotation.set(0, 0, 0);
    this.rig.browR.rotation.set(0, 0, 0);
    this.rig.pupilL.position.set(0, (9.4 - 6.2 - 0.1) * u, (2.55 - 0.2 + 0.52) * u);
    this.rig.pupilL.scale.setScalar(1);

    const targetYaw = worm.facing > 0 ? 1.15 : -1.15;
    const yaw = this.yawSpring.step(targetYaw, stepDt);
    const sq = this.squashSpring.step(0, stepDt);

    let pitchBody = 0;
    let rollZ = 0;
    let sx = 1 - sq * 0.14;
    let sy = 1 + sq * 0.20;

    const isActive = sim.activeWorm?.id === worm.id;
    const lowHp = worm.hp <= 30;
    const speedX = Math.abs(worm.vx);

    // a) 被炸飞 sliding 或高速击飞：空中连续翻滚 + 惊恐八字眉小瞳孔
    if ((worm.sliding && !worm.grounded) || (!worm.grounded && !worm.jetpack && Math.hypot(worm.vx, worm.vy) > 10.5)) {
      const spinDir = worm.vx >= 0 ? -1 : 1;
      this.tumbleAngle += stepDt * 12.5 * spinDir;
      rollZ = this.tumbleAngle;
      this.rig.browL.rotation.z = 0.38;
      this.rig.browR.rotation.z = -0.38;
      this.rig.pupilL.scale.set(0.85, 0.72, 1);
      rot(B.tail, 0.35, 0, 0);
    }
    // b) 后空翻 360° 空中回旋
    else if (this.backflipT >= 0 && !worm.grounded) {
      this.backflipT += stepDt;
      const k = Math.min(1, this.backflipT / this.backflipDur);
      const easeK = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      pitchBody = -easeK * Math.PI * 2;
      rot(B.tail, -0.35 * Math.sin(k * Math.PI), 0, 0);
      rot(B.head, -0.22 * Math.sin(k * Math.PI), 0, 0);
      if (k >= 1) this.backflipT = -1;
    }
    // c) 普通腾空 / 喷气飞行拉伸姿态
    else if (!worm.grounded) {
      const stretch = Math.max(-0.14, Math.min(0.18, worm.vy * 0.025));
      sy *= 1 + stretch;
      sx *= 1 - stretch * 0.55;
      rot(B.tail, worm.vy > 0 ? 0.32 : -0.22, 0, 0);
    }
    // d) 地面爬行：虫身一拱一伸弹性波浪起伏
    else if (speedX > 0.16 && !worm.sliding) {
      this.walkPhase += speedX * stepDt * 5.4;
      const w = Math.sin(this.walkPhase);
      const arch = Math.max(0, w);
      const reach = Math.max(0, -w);
      mov(B.belly, 0, arch * 1.45 * u, reach * 0.65 * u);
      sy *= 1 + arch * 0.10 - reach * 0.06;
      sx *= 1 - arch * 0.06 + reach * 0.08;
      rot(B.belly, reach * 0.16 - arch * 0.08, 0, 0);
      rot(B.tail, arch * 0.42 - reach * 0.22, Math.sin(this.walkPhase * 0.5) * 0.15, 0);
      rot(B.head, -reach * 0.14 + arch * 0.10, 0, 0);
    }
    // e) 待机呼吸 / 残血急促喘气
    else {
      const breathRate = lowHp ? 6.8 : 2.7;
      const breathAmp = lowHp ? 0.065 : 0.026;
      const br = Math.sin(time * breathRate + this.idleSeed);
      sy *= 1 + br * breathAmp;
      sx *= 1 - br * breathAmp * 0.55;
      rot(B.tail, Math.sin(time * 2.1 + this.idleSeed) * 0.10, Math.cos(time * 1.6 + this.idleSeed) * 0.12, 0);
      if (lowHp) {
        rot(B.head, 0.18 + br * 0.08, 0, 0);
        this.rig.browL.rotation.z = 0.26;
        this.rig.browR.rotation.z = -0.26;
      } else {
        rot(B.head, Math.sin(time * 1.5 + this.idleSeed) * 0.04, Math.sin(time * 0.9 + this.idleSeed) * 0.08, 0);
      }
    }

    // 头巾飘带（hat=2）随风力与运动飘动
    if (B.bandTail) {
      const windPush = -sim.wind * worm.facing * 0.28;
      rot(B.bandTail, 0.18 + Math.sin(time * 5.2 + this.idleSeed) * 0.16 + windPush, Math.cos(time * 3.8) * 0.12, 0);
    }

    this.rig.turnGroup.rotation.set(pitchBody, yaw, rollZ);
    this.rig.turnGroup.scale.set(sx, sy, sx);

    // ---------------------------------------------------------------- 5. 背部双罐喷气背囊与火焰特效
    const showJetpack = worm.jetpack || (isActive && sim.phase === 'turn' && sim.weapon === 'jetpack');
    this.rig.jetpackGroup.visible = showJetpack;
    if (showJetpack) {
      const firing = worm.jetpack;
      this.rig.jetFlameL.visible = firing;
      this.rig.jetFlameR.visible = firing;
      if (firing) {
        const thrust = worm.vy > -0.8 ? 1.25 : 0.65;
        const f1 = thrust * (0.78 + 0.36 * Math.abs(Math.sin(time * 42)));
        const f2 = thrust * (0.78 + 0.36 * Math.abs(Math.cos(time * 46)));
        this.rig.jetFlameL.scale.set(0.9 + 0.2 * f1, f1, 0.9 + 0.2 * f1);
        this.rig.jetFlameR.scale.set(0.9 + 0.2 * f2, f2, 0.9 + 0.2 * f2);
      }
    }

    // ---------------------------------------------------------------- 6. 瞄准转头、蓄力压眉瞪眼与手持 3D 武器动作
    this.atkT += stepDt;
    const inAtk = this.atkWeapon !== null && this.atkT < this.atkDur;
    const holdWeapon: WeaponId | null = inAtk
      ? this.atkWeapon
      : isActive && sim.phase === 'turn'
        ? sim.weapon
        : null;

    this.ensureWeaponShown(holdWeapon);
    const hasHandWeapon = holdWeapon !== null && holdWeapon !== 'jetpack';
    this.rig.aimPivot.visible = hasHandWeapon;

    if (isActive && sim.phase === 'turn') {
      const aimClamped = Math.max(-1.35, Math.min(1.35, worm.aim));
      rot(B.head, -aimClamped * 0.46, -worm.facing * 0.12, 0);
      const lookY = Math.sin(aimClamped) * 0.42 * u;
      const lookX = worm.facing * 0.22 * u;
      this.rig.pupilL.position.x += lookX;
      this.rig.pupilL.position.y += lookY;

      const ch = sim.charging ? Math.max(0, Math.min(1, sim.charge)) : 0;
      if (ch > 0.01) {
        const anger = 0.16 + 0.44 * ch;
        this.rig.browL.rotation.z = -anger;
        this.rig.browR.rotation.z = anger;
        this.rig.pupilL.scale.set(1, 1 + 0.16 * ch, 1);
        if (ch > 0.72) {
          mov(B.head, Math.sin(time * 55) * 0.008 * ch, Math.cos(time * 61) * 0.008 * ch, 0);
        }
      }
    }

    if (hasHandWeapon) {
      const eq = this.equipSpring.step(1, stepDt);
      const ch = isActive && sim.charging ? sim.charge : 0;
      let extraPitch = 0;
      let recoilBack = 0;
      let swingYaw = 0;

      if (inAtk) {
        const k = Math.min(1, this.atkT / this.atkDur);
        if (this.atkWeapon === 'bat') {
          swingYaw = curve(k, [
            [0, -1.1],
            [0.28, 1.45],
            [0.65, 1.15],
            [1, 0],
          ]);
          extraPitch = Math.sin(k * Math.PI) * 0.25;
        } else if (this.atkWeapon === 'bazooka' || this.atkWeapon === 'shotgun') {
          recoilBack = curve(k, [
            [0, 0],
            [0.18, -0.16],
            [1, 0],
          ]);
          extraPitch = curve(k, [
            [0, 0],
            [0.2, 0.34],
            [1, 0],
          ]);
        } else {
          extraPitch = curve(k, [
            [0, 0.45],
            [0.35, -0.35],
            [1, 0],
          ]);
          recoilBack = Math.sin(k * Math.PI) * 0.08;
        }
      } else if (ch > 0.02 && (holdWeapon === 'grenade' || holdWeapon === 'banana')) {
        extraPitch = 0.38 * ch;
        recoilBack = -0.06 * ch;
      }

      const aimTrack =
        holdWeapon === 'dynamite' || holdWeapon === 'airstrike'
          ? worm.aim * 0.22
          : holdWeapon === 'grenade' || holdWeapon === 'banana'
            ? worm.aim * 0.55
            : worm.aim;

      const totalPitch = aimTrack + extraPitch;
      const jitter = ch > 0.78 ? Math.sin(time * 58) * 0.012 : 0;
      const px = worm.facing * (0.11 + recoilBack) + jitter;
      this.rig.aimPivot.position.set(px, 0.36, 0.23);
      this.rig.aimPivot.scale.setScalar(Math.max(0.2, eq));

      if (worm.facing > 0) {
        this.rig.aimPivot.rotation.set(0, swingYaw, totalPitch);
      } else {
        this.rig.aimPivot.rotation.set(0, Math.PI - swingYaw, -totalPitch);
      }
    }

    // ---------------------------------------------------------------- 7. 当前行动虫头顶悬浮队色箭头（蓄力时收淡不挡视线）
    const wantArrow =
      isActive &&
      (sim.phase === 'turn' || sim.phase === 'retreat') &&
      !(sim.charging && sim.charge > 0.06);
    const targetArrow = wantArrow ? 1 : 0;
    this.arrowScale += (targetArrow - this.arrowScale) * Math.min(1, stepDt * 14);
    if (this.arrowScale > 0.03) {
      this.rig.arrowMarker.visible = true;
      this.rig.arrowMarker.position.set(0, 1.24 + Math.sin(time * 5.4) * 0.08, 0);
      this.rig.arrowMarker.rotation.y = time * 2.2;
      this.rig.arrowMarker.scale.setScalar(this.arrowScale);
    } else {
      this.rig.arrowMarker.visible = false;
    }
  }

  dispose(): void {
    this.rig.dispose();
  }
}

// ================================================================ 3D 实物瞄准辅助系统（AimGuide）

const ARC_BEAD_COUNT = 7;
const BAT_TICK_COUNT = 5;
const STRIKE_RING_COUNT = 4;

export class AimGuide {
  root: THREE.Group;

  // 抛射 / 猎枪发光方块珠（单 InstancedMesh = 1 draw call）与合并立体准星框（1 draw call）
  private beadsMesh: THREE.InstancedMesh;
  private beadMat: THREE.MeshBasicMaterial;
  private reticleMesh: THREE.Mesh;

  // 棒球棍挥击仰角扇标（单 InstancedMesh 刻度 + 单合并箭头）
  private batGroup: THREE.Group;
  private batTicksMesh: THREE.InstancedMesh;
  private batArrowMesh: THREE.Mesh;

  // 空袭地面立体信标光柱 + 轰炸来袭方向立体箭头
  private strikeGroup: THREE.Group;
  private strikeRingsMesh: THREE.InstancedMesh;
  private strikeDirArrowMesh: THREE.Mesh;
  private strikeLamp: THREE.Mesh;

  private disposables: Array<{ dispose(): void }> = [];
  private _m4 = new THREE.Matrix4();
  private _pos = new THREE.Vector3();
  private _quat = new THREE.Quaternion();
  private _euler = new THREE.Euler();
  private _scl = new THREE.Vector3();

  constructor() {
    this.root = new THREE.Group();
    this.root.name = 'aim_guide';
    scene.add(this.root);

    const vertexGlowMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    const brassGlow = glow(0xf8cf58, 1.55);
    this.disposables.push(vertexGlowMat, brassGlow);

    // 1. 7 颗黄铜/象牙发光方块珠（合并为 1 个 InstancedMesh）
    const beadGeo = new THREE.BoxGeometry(1, 1, 1);
    this.beadMat = new THREE.MeshBasicMaterial({ color: 0xffe898, toneMapped: false });
    this.beadsMesh = new THREE.InstancedMesh(beadGeo, this.beadMat, ARC_BEAD_COUNT);
    this.beadsMesh.count = 0;
    this.beadsMesh.visible = false;
    this.beadsMesh.frustumCulled = false;
    this.beadsMesh.renderOrder = 14;
    this.disposables.push(beadGeo, this.beadMat);
    this.root.add(this.beadsMesh);

    // 2. 前方立体黄铜十字准星方框（5 块合成为 1 个顶点色发光 Mesh）
    const rDist = 0.20;
    const gL = new THREE.BoxGeometry(0.14, 0.045, 0.055).translate(-rDist, 0, 0);
    const gR = new THREE.BoxGeometry(0.14, 0.045, 0.055).translate(rDist, 0, 0);
    const gU = new THREE.BoxGeometry(0.045, 0.14, 0.055).translate(0, rDist, 0);
    const gD = new THREE.BoxGeometry(0.045, 0.14, 0.055).translate(0, -rDist, 0);
    const gCore = new THREE.BoxGeometry(0.05, 0.05, 0.05);
    const reticleGeo = mergeGlowParts([
      { geo: gL, color: 0xf8cf58, intensity: 1.55 },
      { geo: gR, color: 0xf8cf58, intensity: 1.55 },
      { geo: gU, color: 0xf8cf58, intensity: 1.55 },
      { geo: gD, color: 0xf8cf58, intensity: 1.55 },
      { geo: gCore, color: 0xff5238, intensity: 1.8 },
    ]);
    gL.dispose(); gR.dispose(); gU.dispose(); gD.dispose(); gCore.dispose();
    this.disposables.push(reticleGeo);

    this.reticleMesh = new THREE.Mesh(reticleGeo, vertexGlowMat);
    this.reticleMesh.visible = false;
    this.reticleMesh.renderOrder = 15;
    this.root.add(this.reticleMesh);

    // 3. 棒球棍挥击仰角扇标（InstancedMesh 扇弧刻度 + 单合并箭头）
    this.batGroup = new THREE.Group();
    this.batGroup.visible = false;
    const arcTickGeo = new THREE.BoxGeometry(0.08, 0.16, 0.06);
    this.batTicksMesh = new THREE.InstancedMesh(arcTickGeo, brassGlow, BAT_TICK_COUNT);
    this.batTicksMesh.frustumCulled = false;
    this.disposables.push(arcTickGeo);
    this.batGroup.add(this.batTicksMesh);

    const shaftGeo = new THREE.BoxGeometry(0.36, 0.07, 0.07).translate(-0.06, 0, 0);
    const headGeo = new THREE.ConeGeometry(0.13, 0.22, 4);
    headGeo.rotateX(Math.PI / 4);
    headGeo.rotateZ(-Math.PI / 2);
    headGeo.translate(0.20, 0, 0);
    const batArrowGeo = mergeGlowParts([
      { geo: shaftGeo, color: 0xf8cf58, intensity: 1.55 },
      { geo: headGeo, color: 0xff5238, intensity: 1.8 },
    ]);
    shaftGeo.dispose(); headGeo.dispose();
    this.disposables.push(batArrowGeo);

    this.batArrowMesh = new THREE.Mesh(batArrowGeo, vertexGlowMat);
    this.batGroup.add(this.batArrowMesh);
    this.root.add(this.batGroup);

    // 4. 空袭立体信标底座 + 高空信标光柱 + InstancedMesh 环 + 单合并轰炸方向箭头
    this.strikeGroup = new THREE.Group();
    this.strikeGroup.visible = false;

    const padGeo = new THREE.BoxGeometry(0.68, 0.09, 0.68);
    const padMat = toon(0xdba83e, { rim: 0.35, self: 0.15 });
    const padMesh = new THREE.Mesh(padGeo, padMat);
    padMesh.position.y = 0.045;

    const lampGeo = new THREE.BoxGeometry(0.22, 0.16, 0.22);
    const lampMat = glow(0xff3b2f, 2.2);
    this.strikeLamp = new THREE.Mesh(lampGeo, lampMat);
    this.strikeLamp.position.y = 0.15;

    const beamGeo = new THREE.BoxGeometry(0.18, 16, 0.18);
    beamGeo.translate(0, 8, 0);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xff5a3c,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const beamMesh = new THREE.Mesh(beamGeo, beamMat);
    beamMesh.renderOrder = 12;

    const ringGeo = new THREE.BoxGeometry(0.56, 0.06, 0.56);
    const ringMat = glow(0xff9642, 1.7);
    this.strikeRingsMesh = new THREE.InstancedMesh(ringGeo, ringMat, STRIKE_RING_COUNT);
    this.strikeRingsMesh.frustumCulled = false;

    const sBodyGeo = new THREE.BoxGeometry(0.62, 0.13, 0.14);
    const sTipGeo = new THREE.ConeGeometry(0.22, 0.34, 4);
    sTipGeo.rotateX(Math.PI / 4);
    sTipGeo.rotateZ(-Math.PI / 2);
    sTipGeo.translate(0.44, 0, 0);
    const sFinGeo = new THREE.BoxGeometry(0.18, 0.32, 0.08).translate(-0.26, 0, 0);
    const strikeArrowGeo = mergeGlowParts([
      { geo: sBodyGeo, color: 0xf8cf58, intensity: 1.55 },
      { geo: sTipGeo, color: 0xff3b2f, intensity: 2.2 },
      { geo: sFinGeo, color: 0xf8cf58, intensity: 1.55 },
    ]);
    sBodyGeo.dispose(); sTipGeo.dispose(); sFinGeo.dispose();

    this.strikeDirArrowMesh = new THREE.Mesh(strikeArrowGeo, vertexGlowMat);

    this.disposables.push(padGeo, padMat, lampGeo, lampMat, beamGeo, beamMat, ringGeo, ringMat, strikeArrowGeo);
    this.strikeGroup.add(padMesh, this.strikeLamp, beamMesh, this.strikeRingsMesh, this.strikeDirArrowMesh);
    this.root.add(this.strikeGroup);
  }

  private hideAll(): void {
    this.beadsMesh.visible = false;
    this.beadsMesh.count = 0;
    this.reticleMesh.visible = false;
    this.batGroup.visible = false;
    this.strikeGroup.visible = false;
  }

  sync(sim: Sim, time: number): void {
    this.hideAll();

    const w = sim.activeWorm;
    const humanControllable = sim.mode === 'hotseat' || (sim.mode === 'ai' && sim.activeTeam === 0);
    if (sim.phase !== 'turn' || !w || !w.alive || !humanControllable) {
      return;
    }

    const weapon = sim.weapon;
    const spec = WEAPONS[weapon];
    const dirX = w.facing * Math.cos(w.aim);
    const dirY = Math.sin(w.aim);
    const originX = w.x + w.facing * 0.18;
    const originY = w.y + 0.44;

    // 1. 空袭模式：在 targetX 地面立起立体信标光柱 + 来袭方向立体大箭头
    if (weapon === 'airstrike') {
      this.strikeGroup.visible = true;
      const groundY = sim.terrain.surfaceY(sim.targetX);
      this.strikeGroup.position.set(sim.targetX, groundY, 0.12);
      const pulse = 0.85 + 0.25 * Math.sin(time * 9);
      this.strikeLamp.scale.set(pulse, 1, pulse);

      this._quat.identity();
      for (let i = 0; i < STRIKE_RING_COUNT; i++) {
        const k = (time * 1.4 + i / STRIKE_RING_COUNT) % 1;
        const ry = (1 - k) * 9.5 + 0.35;
        const rs = 0.65 + 0.55 * k;
        this._pos.set(0, ry, 0);
        this._scl.set(rs, 1, rs);
        this._m4.compose(this._pos, this._quat, this._scl);
        this.strikeRingsMesh.setMatrixAt(i, this._m4);
      }
      this.strikeRingsMesh.instanceMatrix.needsUpdate = true;

      const incomingAngle = sim.strikeDir > 0 ? -0.82 : -Math.PI + 0.82;
      const slide = Math.sin(time * 6.5) * 0.22;
      this.strikeDirArrowMesh.position.set(
        -sim.strikeDir * (1.1 - slide * 0.6),
        3.2 - slide * 0.65,
        0.15
      );
      this.strikeDirArrowMesh.rotation.set(0, 0, incomingAngle);
      return;
    }

    // 2. 棒球棍：近战挥击仰角扇标 + 击飞方向箭头
    if (weapon === 'bat') {
      this.batGroup.visible = true;
      this.batGroup.position.set(w.x, originY, 0.24);
      const arcR = 1.45;
      for (let i = 0; i < BAT_TICK_COUNT; i++) {
        const offset = (i - 2) * 0.20;
        const a = w.aim + offset;
        this._pos.set(w.facing * Math.cos(a) * arcR, Math.sin(a) * arcR, 0);
        this._euler.set(0, 0, w.facing > 0 ? a : Math.PI - a);
        this._quat.setFromEuler(this._euler);
        this._scl.setScalar(i === 2 ? 1.2 : 0.85);
        this._m4.compose(this._pos, this._quat, this._scl);
        this.batTicksMesh.setMatrixAt(i, this._m4);
      }
      this.batTicksMesh.instanceMatrix.needsUpdate = true;

      const arrowR = 1.05 + Math.sin(time * 6) * 0.08;
      this.batArrowMesh.position.set(dirX * arrowR, dirY * arrowR, 0.02);
      this.batArrowMesh.rotation.z = w.facing > 0 ? w.aim : Math.PI - w.aim;
      return;
    }

    // 3. 双管猎枪：短直线准星珠（单 InstancedMesh）+ 前方准星方框
    if (weapon === 'shotgun') {
      const hit = sim.terrain.raycast(originX, originY, dirX, dirY, 6.2);
      const span = Math.max(1.2, Math.min(5.6, hit.dist));
      this._quat.identity();
      for (let i = 0; i < ARC_BEAD_COUNT; i++) {
        const d = 0.65 + ((span - 0.85) * i) / (ARC_BEAD_COUNT - 1);
        const sz = (0.095 - i * 0.006) * (1 + 0.1 * Math.sin(time * 8 - i * 0.6));
        this._pos.set(originX + dirX * d, originY + dirY * d, 0.22);
        this._scl.setScalar(sz);
        this._m4.compose(this._pos, this._quat, this._scl);
        this.beadsMesh.setMatrixAt(i, this._m4);
      }
      this.beadsMesh.count = ARC_BEAD_COUNT;
      this.beadsMesh.visible = true;
      this.beadsMesh.instanceMatrix.needsUpdate = true;
      this.beadMat.color.setRGB(1.35, 1.15, 0.62);

      this.reticleMesh.visible = true;
      this.reticleMesh.position.set(originX + dirX * span, originY + dirY * span, 0.25);
      this.reticleMesh.rotation.z = Math.sin(time * 2.4) * 0.15;
      this.reticleMesh.scale.setScalar(0.92 + 0.08 * Math.sin(time * 6));
      return;
    }

    // 4. 抛射蓄力武器（bazooka / grenade / banana）：沿 sim.previewArc 摆放 7 颗发光方块珠 + 前方准星框
    if (spec.charge) {
      const ch = sim.charging ? Math.max(0.10, sim.charge) : 0.48;
      const pts = sim.previewArc(ch, ARC_BEAD_COUNT + 1, 0.065);
      const n = Math.min(ARC_BEAD_COUNT, pts.length);
      this._quat.identity();
      for (let i = 0; i < n; i++) {
        const pt = pts[Math.min(pts.length - 1, i + (pts.length > ARC_BEAD_COUNT ? 1 : 0))];
        const tFrac = i / Math.max(1, n - 1);
        const sz = (0.115 * (1 - tFrac * 0.42)) * (1 + 0.08 * Math.sin(time * 7 - i * 0.7));
        this._pos.set(pt.x, pt.y, 0.22);
        this._scl.setScalar(sz);
        this._m4.compose(this._pos, this._quat, this._scl);
        this.beadsMesh.setMatrixAt(i, this._m4);
      }
      if (n > 0) {
        this.beadsMesh.count = n;
        this.beadsMesh.visible = true;
        this.beadsMesh.instanceMatrix.needsUpdate = true;
      }

      if (sim.charging) {
        this.beadMat.color.setRGB(1.55, 1.25 - 0.65 * sim.charge, 0.55 - 0.35 * sim.charge);
      } else {
        this.beadMat.color.setRGB(1.32, 1.16, 0.72);
      }

      const retDist = 2.05;
      this.reticleMesh.visible = true;
      this.reticleMesh.position.set(originX + dirX * retDist, originY + dirY * retDist, 0.26);
      this.reticleMesh.rotation.z = sim.charging ? time * 3.5 : Math.sin(time * 2.0) * 0.12;
      const retScale = sim.charging ? 0.85 + 0.30 * sim.charge : 0.92;
      this.reticleMesh.scale.setScalar(retScale);
      return;
    }

    // 5. 雷管：在脚前放置点显示小巧醒目的地面定位准星框
    if (weapon === 'dynamite') {
      this.reticleMesh.visible = true;
      this.reticleMesh.position.set(w.x + w.facing * 0.45, w.y + 0.28, 0.26);
      this.reticleMesh.rotation.z = Math.PI / 4;
      this.reticleMesh.scale.setScalar(0.76 + 0.10 * Math.sin(time * 7));
    }
  }

  dispose(): void {
    this.root.parent?.remove(this.root);
    for (const d of this.disposables) d.dispose();
  }
}
