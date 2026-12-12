// 《嘎嘎乱炸》PBR 鹅鸭双阵营程序化动作演员（WormActor）与瞄准辅助系统（AimGuide）
// 集成 GPU 弹性多关节骨骼（独立左右脚蹼步态、C1 连续无缝长颈/脊柱弯曲、翘尾摆动、自然眨眼与微表情）、
// 状态惯性平滑混合、地形贴坡与悬崖防坠摇晃、14 武专属蓄力与释放演出、爬起顿挫、溺水扑腾与胜负庆祝。
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { scene, camera } from '../engine/world';
import { resetPose, rot, mov, Spring, curve, type Bone } from '../actors/rig';
import { glow } from '../look/toon';
import {
  GIRDER_HALF_THICK,
  WEAPONS,
  type BirdKind,
  type SpeciesId,
  type WeaponId,
} from '../../core/worm/data';
import type { EmoteId } from '../../core/worm/cosmetics';
import type { Sim, Worm } from '../../core/worm/sim';
import { buildWormRig, WEAPON_BATTLE_SPEC, type WormRig } from './wormBody';
import { heldWingPitch } from './birdGeometry';
import { buildWeaponMesh } from './weapons3d';
import {
  CharacterLifeClock,
  clamp,
  clamp01,
  dampExp,
  evalAirFeet,
  evalEmoteChoreography,
  evalWalkFeet,
  smoothBell,
} from './charAnim';

export interface SlingPullVisual {
  active: boolean;
  cancel: boolean;
  pullRatio: number;
  pullWorldDx: number;
  pullWorldDy: number;
}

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

/**
 * 纯肩关节旋转驱动独立双翅（wingL / wingR）：
 * - flap > 0 向外上方展翅扑腾，sweep < 0 向前探出；
 * - 肩球深嵌躯干内部，跳跃/翻滚/冲锋全程 0 脱节！
 */
function poseWingsLR(
  B: Record<string, Bone>,
  flapL: number,
  sweepL: number,
  flapR: number,
  sweepR: number,
): void {
  if (B.wingL && B.wingR) {
    rot(B.wingL, clamp(sweepL, -1.45, 0.85), 0, clamp(flapL, -0.18, 1.32));
    rot(B.wingR, clamp(sweepR, -1.45, 0.85), 0, -clamp(flapR, -0.18, 1.32));
  } else if (B.wings) {
    rot(B.wings, ((sweepL + sweepR) * 0.5) * 0.65, 0, 0);
  }
}

let sharedParachuteGeo: THREE.BufferGeometry | null = null;
let sharedParachuteMat: THREE.MeshStandardMaterial | null = null;

/** 单 Draw Call 红白条纹 3D 降落伞篷 + 四根伞绳（所有角色共享几何体，仅开伞时显示） */
function getParachuteResources(): { geo: THREE.BufferGeometry; mat: THREE.MeshStandardMaterial } {
  if (!sharedParachuteGeo) {
    const parts: THREE.BufferGeometry[] = [];
    const segs = 8;
    const R = 0.78;
    const domeY = 0.72;
    const cRed = new THREE.Color(0xef3d32);
    const cWhite = new THREE.Color(0xfaf7ef);
    const cCord = new THREE.Color(0xd8ccb2);

    // 8 瓣红白相间拱形伞篷
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const am = (a0 + a1) * 0.5;
      const g = new THREE.BoxGeometry(R * 0.82, 0.08, 0.56).toNonIndexed();
      g.rotateZ(-0.42);
      g.translate(R * 0.42, domeY + 0.12, 0);
      g.rotateY(am);
      g.computeVertexNormals();
      for (const k of Object.keys(g.attributes)) {
        if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
      }
      const c = i % 2 === 0 ? cRed : cWhite;
      const n = g.attributes.position.count;
      const rgb = new Float32Array(n * 3);
      for (let v = 0; v < n; v++) {
        rgb[v * 3] = c.r;
        rgb[v * 3 + 1] = c.g;
        rgb[v * 3 + 2] = c.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
      parts.push(g);
    }
    // 顶冠金帽
    const cap = new THREE.CylinderGeometry(0.14, 0.22, 0.09, 8).toNonIndexed();
    cap.translate(0, domeY + 0.30, 0);
    cap.computeVertexNormals();
    for (const k of Object.keys(cap.attributes)) {
      if (k !== 'position' && k !== 'normal') cap.deleteAttribute(k);
    }
    const cn = cap.attributes.position.count;
    const crgb = new Float32Array(cn * 3);
    for (let v = 0; v < cn; v++) {
      crgb[v * 3] = 0.98;
      crgb[v * 3 + 1] = 0.82;
      crgb[v * 3 + 2] = 0.24;
    }
    cap.setAttribute('color', new THREE.BufferAttribute(crgb, 3));
    parts.push(cap);

    // 四根伞绳从伞缘收束至角色双翅握点
    for (const [cx, cz] of [
      [-0.58, 0.25],
      [0.58, 0.25],
      [-0.58, -0.25],
      [0.58, -0.25],
    ]) {
      const len = Math.hypot(cx, domeY, cz);
      const cord = new THREE.CylinderGeometry(0.014, 0.014, len, 4).toNonIndexed();
      const dir = new THREE.Vector3(cx, domeY, cz).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      cord.applyQuaternion(q);
      cord.translate(cx * 0.5, domeY * 0.5, cz * 0.5);
      cord.computeVertexNormals();
      for (const k of Object.keys(cord.attributes)) {
        if (k !== 'position' && k !== 'normal') cord.deleteAttribute(k);
      }
      const n = cord.attributes.position.count;
      const rgb = new Float32Array(n * 3);
      for (let v = 0; v < n; v++) {
        rgb[v * 3] = cCord.r;
        rgb[v * 3 + 1] = cCord.g;
        rgb[v * 3 + 2] = cCord.b;
      }
      cord.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
      parts.push(cord);
    }
    sharedParachuteGeo = mergeGeometries(parts, false)!;
    for (const g of parts) g.dispose();
    sharedParachuteGeo.computeBoundingSphere();
  }
  if (!sharedParachuteMat) {
    sharedParachuteMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.62,
      metalness: 0.04,
    });
  }
  return { geo: sharedParachuteGeo, mat: sharedParachuteMat };
}

// ================================================================ 全形态高表现力程序化动作演员

export class WormActor {
  root: THREE.Group;
  private rig: WormRig;
  private parachuteMesh: THREE.Mesh;
  private arrowBaseY = 1.24;
  private parachuteOpenScale = 0;
  private life: CharacterLifeClock;
  private builtSpecies: SpeciesId;
  private builtBird: BirdKind;
  private builtBoss: boolean;
  private weaponCache = new Map<WeaponId, THREE.Group>();
  private shownWeapon: WeaponId | null = null;

  // 程序化动画弹簧与相位状态
  private yawSpring: Spring;
  private squashSpring = new Spring(0, 260, 15);
  private scaleSpring: Spring;
  private equipSpring = new Spring(1, 290, 17);
  private arrowScale = 0;
  private walkPhase = 0;
  private lastFacing: 1 | -1;
  private wasGrounded = true;
  private lastVy = 0;
  private lastX: number;
  private lastHp: number;
  private lastSmashPct = 0;
  private slapTimer = 0;

  // 后空翻、受击翻滚、落地惯性、爬起、惊吓与庆祝计时器
  private backflipT = -1;
  private readonly backflipDur = 0.66;
  private tumbleAngle = 0;
  private landT = 0;
  private landImpact = 0;
  private turnHopT = 0;
  private turnStartT = 0;
  private hurtFlinchT = 0;
  private hurtDir = 1;
  private startleT = 0;
  private startleDir = 1;
  private pickupT = 0;
  private skimT = 0;
  private drownT = 0;

  // 受击闪白与死亡消隐
  private flashT = 0;
  private sinkOffset = 0;

  // 攻击后坐力 / 挥棒 / 投掷 / 升龙拳 / 呼叫空袭计时 + 局内 3D 嘲讽动作
  private atkWeapon: WeaponId | null = null;
  private atkT = 99;
  private atkDur = 0.34;
  private emoteId: EmoteId | null = null;
  private emoteT = 0;
  private emoteDur = 1.95;

  // 连续姿态阻尼平滑通道（彻底消除状态切换硬切感，赋予动画重叠跟随 Follow-Through！）
  private smPitch = 0;
  private smRoll = 0;
  private smSpineX = 0;
  private smSpineY = 0;
  private smSpineZ = 0;
  private smNeckY = 0;
  private smNeckZ = 0;
  private smWingLF = 0.06;
  private smWingLS = 0;
  private smWingRF = 0.06;
  private smWingRS = 0;
  private smJaw = 0;
  private smBrowL = 0;
  private smBrowR = 0;
  private smEyeMood = 0;
  private smEyeScale = 1;
  private smEyeLookX = 0;
  private smEyeLookY = 0;
  private smTailYaw = 0;
  private smTailPitch = 0;
  private smSlope = 0;
  private smMoveBlend = 0;
  private smStopPulse = 0;
  private _gripPos = new THREE.Vector3();

  constructor(worm: Worm, species: SpeciesId = 'duck', private readonly stageId?: number) {
    this.root = new THREE.Group();
    this.root.name = `actor_wrap_${worm.id}`;
    this.builtSpecies = species;
    this.builtBird = worm.bird;
    this.builtBoss = worm.isBoss;
    this.rig = this.createRig(worm, species);
    this.life = new CharacterLifeClock(this.rig.charId, worm.id * 1.73 + worm.slot * 0.91);
    this.root.add(this.rig.root);
    this.arrowBaseY = this.rig.arrowMarker.position.y || 1.24;
    const chuteRes = getParachuteResources();
    this.parachuteMesh = new THREE.Mesh(chuteRes.geo, chuteRes.mat);
    this.parachuteMesh.userData.sharedGeo = true;
    this.parachuteMesh.position.set(0, 0.56, 0);
    this.parachuteMesh.visible = false;
    this.parachuteMesh.castShadow = false;
    this.root.add(this.parachuteMesh);
    this.root.position.set(worm.x, worm.y, 0);
    this.root.scale.setScalar(worm.bodyScale || 1);
    this.yawSpring = new Spring(worm.facing > 0 ? 0.88 : -0.88, 220, 19);
    this.scaleSpring = new Spring(worm.bodyScale || 1, 210, 18);
    this.lastFacing = worm.facing;
    this.lastX = worm.x;
    this.lastHp = worm.hp;
    this.lastSmashPct = worm.smashPct;
    scene.add(this.root);
  }

  private createRig(worm: Worm, species: SpeciesId): WormRig {
    return buildWormRig(worm.team, worm.hat, {
      species,
      bird: worm.bird,
      slot: worm.slot,
      isBoss: worm.isBoss,
      bossStageId: worm.isBoss ? this.stageId : undefined,
      heroId: worm.heroId,
    });
  }

  /** 实时原地热切换角色鹅/鸭模型（无需重开对局） */
  private rebuildSpecies(worm: Worm, species: SpeciesId): void {
    this.builtSpecies = species;
    this.builtBird = worm.bird;
    this.builtBoss = worm.isBoss;
    this.shownWeapon = null;
    this.weaponCache.clear();
    this.rig.dispose();
    this.rig = this.createRig(worm, species);
    this.life = new CharacterLifeClock(this.rig.charId, worm.id * 1.73 + worm.slot * 0.91);
    this.root.add(this.rig.root);
    this.arrowBaseY = this.rig.arrowMarker.position.y || 1.24;
    this.squashSpring.kick(2.6);
  }

  /** 触发 14 武器专属开火 / 挥棒 / 升龙翅 / 抛投 / 安置 / 无线电呼叫动作演出 */
  triggerAttack(weapon: WeaponId): void {
    this.atkWeapon = weapon;
    this.atkT = 0;
    this.life.cancelFidget();
    if (weapon === 'bat') {
      this.atkDur = 0.52;
      this.squashSpring.kick(2.6);
    } else if (weapon === 'firepunch') {
      this.atkDur = 0.62;
      this.squashSpring.kick(4.2);
    } else if (weapon === 'bazooka') {
      this.atkDur = 0.42;
      this.squashSpring.kick(-2.6);
    } else if (weapon === 'shotgun') {
      this.atkDur = 0.36;
      this.squashSpring.kick(-2.1);
    } else if (weapon === 'airstrike') {
      this.atkDur = 0.58;
      this.squashSpring.kick(1.4);
    } else if (weapon === 'dynamite' || weapon === 'sheep') {
      this.atkDur = 0.44;
      this.squashSpring.kick(-1.5);
    } else {
      this.atkDur = 0.38;
      this.squashSpring.kick(1.8);
    }
  }

  /** 触发起跳瞬间弹伸与眨眼 */
  triggerJump(backflip: boolean): void {
    this.life.cancelFidget();
    this.life.triggerBlink();
    if (backflip) {
      this.backflipT = 0;
      this.squashSpring.kick(3.4);
    } else {
      this.squashSpring.kick(3.0);
    }
  }

  /** 触发 360° 空中后空翻演出 */
  triggerBackflip(): void {
    this.triggerJump(true);
  }

  /** 触发方向性受击硬直吃痛（仰头闭眼 + 甩头回神） */
  triggerHurt(fromX: number, _fromY: number, dmg: number, wormX?: number): void {
    this.life.cancelFidget();
    const strength = clamp(dmg / 40, 0.45, 1.4);
    this.hurtFlinchT = 0.52;
    this.hurtDir = wormX !== undefined && Math.abs(wormX - fromX) > 0.05 ? (wormX >= fromX ? 1 : -1) : -this.lastFacing;
    this.flashT = 0.14;
    this.slapTimer = 1.25;
    this.squashSpring.kick(-3.4 * strength);
  }

  /** 触发附近爆炸惊吓缩脖反应（未直接受伤的旁观者也会被吓一跳！） */
  triggerStartle(fromX: number, wormX: number): void {
    if (this.hurtFlinchT > 0.1 || this.emoteT > 0.1) return;
    this.life.cancelFidget();
    this.startleT = 0.72;
    this.startleDir = fromX >= wormX ? 1 : -1;
    this.squashSpring.kick(2.1);
  }

  /** 触发轮到行动登场精神小跳亮相 */
  triggerTurnStart(): void {
    this.life.cancelFidget();
    this.life.triggerBlink();
    this.turnStartT = 0.56;
    this.squashSpring.kick(3.1);
  }

  /** 触发拾取医疗箱/军火箱欢呼小跳 */
  triggerPickup(_kind: 'heal' | 'ammo'): void {
    this.life.cancelFidget();
    this.pickupT = 0.88;
    this.squashSpring.kick(3.8);
  }

  /** 触发贴水面打水漂惊魂弹跳反应 */
  triggerSkim(): void {
    this.life.cancelFidget();
    this.skimT = 0.65;
    this.squashSpring.kick(-4.2);
  }

  /** 触发局内 3D 角色嘲讽动作演出（8 套完整骨骼编排，对手回合亦可随时播放！） */
  triggerEmote(emoteId: EmoteId): void {
    this.life.cancelFidget();
    this.emoteId = emoteId;
    this.emoteDur = 1.95;
    this.emoteT = this.emoteDur;
    this.squashSpring.kick(emoteId === 'sweat' ? -2.4 : 3.4);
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
    this.equipSpring.v = 6.8;
    this.squashSpring.kick(1.4);
  }

  sync(worm: Worm, sim: Sim, dt: number, time: number, locatePulse = false): void {
    if (
      sim.species !== this.builtSpecies ||
      worm.bird !== this.builtBird ||
      worm.isBoss !== this.builtBoss
    ) {
      this.rebuildSpecies(worm, sim.species);
    }

    const stepDt = Math.min(Math.max(dt, 0), 0.05);
    const B = this.rig.bones;
    const isGoose = worm.bird === 'goose';
    const P = this.life.persona;

    // ---------------------------------------------------------------- 1. 阵亡与落水扑腾挣扎消隐
    if (!worm.alive) {
      this.rig.arrowMarker.visible = false;
      this.rig.aimPivot.visible = false;
      this.rig.jetpackGroup.visible = false;
      this.parachuteMesh.visible = false;
      this.parachuteOpenScale = 0;
      if (worm.drowned) {
        this.drownT += stepDt;
        this.sinkOffset = Math.min(1.85, this.sinkOffset + stepDt * 1.45);
        const bob = Math.sin(this.drownT * 14) * 0.08 * Math.max(0, 1 - this.sinkOffset * 0.55);
        this.root.position.set(worm.x, worm.y - this.sinkOffset + bob, 0);
        const sc = Math.max(0.01, (1 - Math.max(0, this.sinkOffset - 0.35) * 0.62) * (worm.bodyScale || 1));
        this.root.scale.setScalar(sc);
        this.root.visible = sc > 0.03;

        // 溺水挣扎：绝望仰头张嘴求救 + 双翅疯狂拍水 + 双脚乱蹬 + 身体剧烈左右摇晃！
        resetPose(B);
        this.rig.turnGroup.rotation.order = 'YXZ';
        this.rig.turnGroup.rotation.set(
          -0.24 + Math.sin(this.drownT * 16) * 0.14,
          (worm.facing > 0 ? 0.55 : -0.55) + Math.sin(this.drownT * 11) * 0.35,
          Math.cos(this.drownT * 18) * 0.28,
        );
        this.rig.turnGroup.scale.set(1, 1, 1);
        const fl = Math.sin(this.drownT * 34);
        poseWingsLR(B, 0.92 + fl * 0.36, -0.45 + Math.cos(this.drownT * 34) * 0.25, 0.92 - fl * 0.36, -0.45 - Math.cos(this.drownT * 34) * 0.25);
        if (B.jaw) rot(B.jaw, 0.36 + Math.abs(Math.sin(this.drownT * 18)) * 0.08, 0, 0);
        this.rig.browL.rotation.set(0, 0, -0.44);
        this.rig.browR.rotation.set(0, 0, 0.44);
        this.rig.syncFace();
        const df = evalAirFeet(time, -2, 'drown');
        this.rig.applyElasticPose({
          spineX: -0.34 + Math.sin(this.drownT * 18) * 0.10,
          spineY: Math.sin(this.drownT * 14) * 0.24,
          spineZ: Math.cos(this.drownT * 16) * 0.16,
          neckShiftY: 0.035,
          footL: df.footL,
          footR: df.footR,
          tailYaw: Math.sin(this.drownT * 28) * 0.65,
          tailPitch: 0.25,
          blink: 0,
          eyeMood: 0,
          eyeScale: 1.30,
          flash: 0,
        });
      } else {
        this.root.visible = false;
      }
      return;
    }

    this.root.visible = true;
    this.sinkOffset = 0;
    this.drownT = 0;
    this.root.position.set(worm.x, worm.y, 0);
    const bodySc = this.scaleSpring.step(worm.bodyScale || 1, stepDt);
    this.root.scale.setScalar(Math.max(0.5, bodySc));

    // 真实地面移速与急停/转身检测
    const dxStep = worm.x - this.lastX;
    this.lastX = worm.x;
    const groundSpeed = worm.grounded
      ? Math.min(9.5, Math.abs(dxStep) / Math.max(0.004, stepDt))
      : Math.abs(worm.vx);

    if (worm.facing !== this.lastFacing) {
      this.lastFacing = worm.facing;
      if (worm.grounded && !worm.skid && !worm.pendingDeath) {
        this.turnHopT = 0.22;
        this.squashSpring.kick(1.7);
        this.life.triggerBlink();
      }
    }
    this.turnHopT = Math.max(0, this.turnHopT - stepDt);
    this.turnStartT = Math.max(0, this.turnStartT - stepDt);
    this.hurtFlinchT = Math.max(0, this.hurtFlinchT - stepDt);
    this.startleT = Math.max(0, this.startleT - stepDt);
    this.pickupT = Math.max(0, this.pickupT - stepDt);
    this.skimT = Math.max(0, this.skimT - stepDt);
    this.landT = Math.max(0, this.landT - stepDt);

    // ---------------------------------------------------------------- 2. 受击闪白 + 脆皮烤鸭/烧鹅动态 PBR 釉面
    if (worm.hp < this.lastHp || worm.smashPct > this.lastSmashPct + 0.5) {
      const dmgDelta = Math.max(this.lastHp - worm.hp, (worm.smashPct - this.lastSmashPct) * 0.6);
      if (this.hurtFlinchT <= 0.15) {
        this.hurtFlinchT = 0.48;
        this.hurtDir = Math.abs(worm.vx) > 0.5 ? (worm.vx >= 0 ? 1 : -1) : -worm.facing;
      }
      this.flashT = Math.max(this.flashT, 0.13);
      this.slapTimer = 1.2;
      this.squashSpring.kick(-clamp(2.4 + dmgDelta * 0.04, 2.4, 4.4));
    }
    this.lastHp = worm.hp;
    this.lastSmashPct = worm.smashPct;
    this.slapTimer = Math.max(0, this.slapTimer - stepDt);

    if (worm.hurtT > 0.02) {
      this.flashT = Math.max(this.flashT, Math.min(0.09, worm.hurtT * 0.36));
    }
    this.flashT = Math.max(0, this.flashT - stepDt);

    const hpLostRatio = clamp01(1 - worm.hp / Math.max(1, worm.maxHp));
    const roast = clamp01(Math.max(worm.smashPct / 175, hpLostRatio * 0.92));
    const pbrMat = this.rig.solidMat;
    pbrMat.roastUniform.value = roast;
    pbrMat.color.setRGB(1 - roast * 0.09, 1 - roast * 0.48, 1 - roast * 0.76);
    const flashVal = clamp01(this.flashT / 0.13);

    // ---------------------------------------------------------------- 3. 起跳、后空翻与落地缓冲次级运动监测
    if (this.wasGrounded && !worm.grounded && !worm.sliding && !worm.jetpack) {
      if (worm.vy > 7.2) {
        this.backflipT = 0;
      } else if (worm.vy > 2.2) {
        this.squashSpring.kick(2.9);
      }
      this.life.cancelFidget();
    } else if (!this.wasGrounded && worm.grounded) {
      this.backflipT = -1;
      this.tumbleAngle = 0;
      const impact = clamp(-this.lastVy * 0.36, 1.3, 4.8);
      this.squashSpring.kick(-impact);
      this.landImpact = clamp(impact / 4.0, 0.3, 1.2);
      this.landT = 0.28 + this.landImpact * 0.14;
      this.life.triggerBlink();
    }
    this.wasGrounded = worm.grounded;
    this.lastVy = worm.vy;

    // ---------------------------------------------------------------- 3.5 环境感知：坡度、悬崖边缘防坠、危险炸弹与旁观注视目标
    let targetSlope = 0;
    let cliffEdgeDir = 0;
    if (worm.grounded && !worm.skid && !worm.pendingDeath) {
      const nrm = sim.terrain.normalWorld(worm.x, worm.y - 0.08);
      if (nrm.ny > 0.25) {
        targetSlope = clamp(Math.atan2(-nrm.nx, nrm.ny), -0.32, 0.32);
      }
      if (groundSpeed < 0.15) {
        const dropR =
          !sim.terrain.solidWorld(worm.x + 0.56, worm.y - 0.55) &&
          !sim.terrain.solidWorld(worm.x + 0.56, worm.y - 1.2);
        const dropL =
          !sim.terrain.solidWorld(worm.x - 0.56, worm.y - 0.55) &&
          !sim.terrain.solidWorld(worm.x - 0.56, worm.y - 1.2);
        if (dropR && !dropL) cliffEdgeDir = 1;
        else if (dropL && !dropR) cliffEdgeDir = -1;
      }
    }
    this.smSlope = dampExp(this.smSlope, targetSlope, 11, stepDt);

    // 扫描身边危险炸弹 / 触发地雷（同时记录最近危险坐标用于惊恐盯住炸弹！）
    let dangerDist = 99;
    let dangerX = worm.x;
    let dangerY = worm.y;
    for (const m of sim.mines) {
      if (!m.alive || !m.triggered) continue;
      const d = Math.hypot(m.x - worm.x, m.y - worm.y);
      if (d < 3.6 && d < dangerDist) {
        dangerDist = d;
        dangerX = m.x;
        dangerY = m.y;
      }
    }
    for (const p of sim.projs) {
      if (
        p.kind !== 'dynamite' &&
        p.kind !== 'grenade' &&
        p.kind !== 'holy' &&
        p.kind !== 'sheep' &&
        p.kind !== 'banana' &&
        p.kind !== 'cluster'
      ) {
        continue;
      }
      const d = Math.hypot(p.x - worm.x, p.y - worm.y);
      if (d < 4.0 && d < dangerDist) {
        dangerDist = d;
        dangerX = p.x;
        dangerY = p.y;
      }
    }
    const nearDanger = dangerDist < 4.0 || this.slapTimer > 0.35;

    // ---------------------------------------------------------------- 4. 计算目标姿态并执行平滑融合
    resetPose(B);
    this.rig.browL.rotation.set(0, 0, 0);
    this.rig.browR.rotation.set(0, 0, 0);
    this.rig.pupilL.position.set(0, this.rig.pupilHomeY, this.rig.pupilHomeZ);
    this.rig.pupilL.scale.setScalar(1);

    const isActive = sim.activeWorm?.id === worm.id;
    const isRetreat = isActive && sim.phase === 'retreat';
    const lowState = worm.hp <= Math.max(30, worm.maxHp * 0.30) || worm.smashPct >= 120;
    const matchOver = sim.phase === 'over' && sim.winner >= 0;
    const isWinner = matchOver && worm.team === sim.winner;
    const isLoser = matchOver && sim.winner !== 2 && worm.team !== sim.winner;

    this.atkT += stepDt;
    const inAtk = this.atkWeapon !== null && this.atkT < this.atkDur;
    const atkK = inAtk ? clamp01(this.atkT / this.atkDur) : 0;

    // 英雄 3/4 朝向 (±50°)：双面清晰且持枪 0 遮挡
    const targetYaw = worm.facing > 0 ? 0.88 : -0.88;
    const yaw = this.yawSpring.step(targetYaw, stepDt);
    const sq = this.squashSpring.step(0, stepDt);

    // 公共通道目标值
    let tPitch = 0; // 局部前后俯仰 (+前倾点头, -后仰)
    let tRoll = 0; // 局部左右侧倾
    let worldTumbleZ: number | null = null; // 空中翻滚使用世界 Z 平面旋转
    let extraYaw = 0;
    let bodyHopY = 0;
    let bodyOffZ = 0;
    let sx = 1 - sq * 0.14;
    let sy = 1 + sq * 0.21;

    let tSpineX = 0;
    let tSpineY = 0;
    let tSpineZ = 0;
    let tNeckY = 0;
    let tNeckZ = 0;
    let tWingLF = 0.07;
    let tWingLS = 0.02;
    let tWingRF = 0.07;
    let tWingRS = 0.02;
    let tJaw = 0;
    let tBrowL = 0;
    let tBrowR = 0;
    let tEyeBlink = 0;
    let tEyeMood = P.defaultMood;
    let tEyeScale = P.defaultEyeScale;
    let tEyeLookX = 0;
    let tEyeLookY = 0;
    let tTailYaw = 0;
    let tTailPitch = 0.05;
    let footL: [number, number, number, number] = [0, 0, 0, 0];
    let footR: [number, number, number, number] = [0, 0, 0, 0];

    let isWalkingNow = false;
    let allowIdleFidget = false;
    let suppressBlink = false;
    const isGetup = (worm.getupT ?? 0) > 0.01 && worm.grounded && !worm.skid && !worm.pendingDeath;
    const isDrilling = (worm.drillT ?? 0) > 0;
    const isPneumatic = (worm.pneumaticT ?? 0) > 0;
    const isRopeSwing = !!worm.rope?.active;
    const isParachute = !!worm.parachute && !worm.grounded;
    const isFirepunch = inAtk && this.atkWeapon === 'firepunch';
    const isTumbling =
      (worm.sliding && !worm.grounded && !isRopeSwing && !isParachute) ||
      (!worm.grounded &&
        !worm.jetpack &&
        !worm.leapFlight &&
        !isRopeSwing &&
        !isParachute &&
        !isFirepunch &&
        this.backflipT < 0 &&
        Math.hypot(worm.vx, worm.vy) > 10.5);

    // -------------------------------- 状态分派 --------------------------------
    // a0) 陆地归零待自爆谢幕（pendingDeath）：晕头转向打圈颤抖 + 脚步踉跄！
    if (worm.pendingDeath && worm.grounded) {
      suppressBlink = true;
      const s = Math.sin(time * 18);
      const c = Math.cos(time * 16);
      tPitch = 0.24 + s * 0.14;
      tRoll = c * 0.22;
      sy *= 0.85;
      sx *= 1.13;
      tSpineX = 0.28 + s * 0.14;
      tSpineY = c * 0.34;
      tSpineZ = s * 0.26;
      tNeckY = -0.02;
      tBrowL = -0.44;
      tBrowR = 0.44;
      tWingLF = 0.38 + s * 0.22;
      tWingRF = 0.38 - s * 0.22;
      tWingLS = 0.14;
      tWingRS = 0.14;
      tJaw = 0.36 + Math.abs(s) * 0.08;
      tEyeBlink = 0.45 + Math.abs(c) * 0.35;
      tEyeScale = 0.85;
      footL = [s * 0.22, Math.max(0, s) * 0.025, 0, 0.12];
      footR = [-s * 0.22, Math.max(0, -s) * 0.025, 0, -0.12];
    }
    // a1) 跌落翻滚后爬起顿挫（getupT）：趴地撑翅起立 → 甩头抖灰复位！
    else if (isGetup) {
      const k = 1 - clamp01((worm.getupT ?? 0) / 0.45);
      if (k < 0.5) {
        const p = k / 0.5;
        tPitch = (1 - p) * 0.54 + 0.14;
        sy *= 0.78 + p * 0.18;
        sx *= 1.18 - p * 0.12;
        tSpineX = 0.28 * (1 - p);
        tNeckY = -0.025 * (1 - p);
        tWingLF = 0.55;
        tWingRF = 0.55;
        tWingLS = -0.58 * (1 - p);
        tWingRS = -0.58 * (1 - p);
        tEyeBlink = 0.85 * (1 - p);
        tBrowL = -0.32;
        tBrowR = 0.32;
        footL = [0.35 * (1 - p), 0.01, -0.02 * (1 - p), 0];
        footR = [0.35 * (1 - p), 0.01, -0.02 * (1 - p), 0];
      } else {
        // 站起瞬间活力甩头抖灰！
        const p = (k - 0.5) / 0.5;
        const sh = Math.sin(p * Math.PI * 5) * (1 - p);
        tPitch = 0.14 * (1 - p);
        tRoll = sh * 0.14;
        tSpineZ = sh * 0.36;
        tSpineY = sh * 0.42;
        tTailYaw = -sh * 0.65;
        tWingLF = 0.32 * (1 - p) + 0.10;
        tWingRF = 0.32 * (1 - p) + 0.10;
        tBrowL = 0.18 * p;
        tBrowR = -0.18 * p;
      }
    }
    // a2) 贴坡滑行急刹（skid）：大幅后仰 + 双脚前伸死抵斜坡 + 双翅慌张找平衡！
    else if (worm.skid && worm.grounded) {
      suppressBlink = true;
      const skidDir = worm.vx >= 0 ? 1 : -1;
      const worldLean = -skidDir * (0.48 + Math.sin(time * 28) * 0.09);
      tPitch = Math.sin(yaw) * worldLean;
      tRoll = -Math.cos(yaw) * worldLean;
      sy *= 0.87;
      sx *= 1.13;
      tSpineX = -0.22;
      tSpineZ = Math.sin(time * 24) * 0.14;
      tBrowL = -0.38;
      tBrowR = 0.38;
      const fl = Math.sin(time * 34);
      tWingLF = 0.78 + fl * 0.32;
      tWingRF = 0.78 - fl * 0.32;
      tWingLS = -0.32;
      tWingRS = -0.32;
      tJaw = 0.36;
      tEyeScale = 1.24;
      tTailPitch = 0.35;
      const sf = evalAirFeet(time, 0, 'skid');
      footL = sf.footL;
      footR = sf.footR;
    }
    // a3) 喷火钻地枪（drillT）：低伏压身前顶、双脚蹬地交替发力、高频机械震动！
    else if (isDrilling) {
      const vib = Math.sin(time * 54);
      const vib2 = Math.cos(time * 48);
      tPitch = 0.34 + vib * 0.05;
      tRoll = vib2 * 0.07;
      tSpineX = 0.18 + vib * 0.04;
      tNeckZ = isGoose ? 0.05 : 0.02;
      tWingLF = 0.44;
      tWingRF = 0.44;
      tWingLS = -0.55 + vib * 0.16;
      tWingRS = -0.55 - vib * 0.16;
      tEyeMood = -0.78;
      tBrowL = 0.36;
      tBrowR = -0.36;
      tJaw = 0.14 + Math.abs(vib) * 0.12;
      this.walkPhase += stepDt * 18;
      const wk = evalWalkFeet(this.walkPhase, 0.75, isGoose);
      footL = wk.footL;
      footR = wk.footR;
      tTailYaw = wk.tailYaw * 0.6;
    }
    // a3.5) 垂直气锤钻地（pneumaticT）：高频上下颠簸震动 + 双翅紧握向下压钻 + 双脚弹跳 + 咬牙眯眼！
    else if (isPneumatic) {
      const jack = Math.sin(time * 58);
      const jack2 = Math.cos(time * 52);
      bodyHopY = Math.abs(jack) * 0.055;
      sy *= 0.94 + jack * 0.08;
      sx *= 1.05 - jack * 0.05;
      tPitch = 0.16 + jack * 0.08;
      tRoll = jack2 * 0.10;
      tSpineX = 0.22 + jack * 0.08;
      tSpineZ = jack2 * 0.12;
      tNeckY = -0.02 + jack * 0.01;
      tWingLF = 0.36 + jack * 0.10;
      tWingRF = 0.36 - jack * 0.10;
      tWingLS = -0.68;
      tWingRS = -0.68;
      tEyeMood = -0.82;
      tBrowL = 0.38;
      tBrowR = -0.38;
      tJaw = 0.12 + Math.abs(jack) * 0.14;
      footL = [-0.22 + jack * 0.18, Math.max(0, jack) * 0.03, 0.015, 0.10];
      footR = [-0.22 - jack * 0.18, Math.max(0, -jack) * 0.03, 0.015, -0.10];
    }
    // a4) 火焰升龙翅（firepunch）：蓄劲下蹲 → 360° 旋风冲天上勾翅！
    else if (isFirepunch) {
      suppressBlink = true;
      if (atkK < 0.18) {
        const c = atkK / 0.18;
        tPitch = 0.24 * c;
        sy *= 1 - 0.22 * c;
        sx *= 1 + 0.18 * c;
        tSpineX = 0.16 * c;
        tWingLF = 0.2;
        tWingRF = 0.2;
        tWingLS = 0.42 * c;
        tWingRS = 0.42 * c;
      } else {
        const u = (atkK - 0.18) / 0.82;
        const spin = Math.min(1, u * 1.25);
        const easeSpin = 1 - Math.pow(1 - spin, 3);
        extraYaw = easeSpin * Math.PI * 2 * worm.facing;
        const rise = smoothBell(u);
        bodyHopY = rise * 0.26;
        sy *= 1 + rise * 0.22;
        sx *= 1 - rise * 0.12;
        tPitch = -0.22 * rise;
        tSpineX = -0.34 * rise;
        tNeckY = (isGoose ? 0.05 : 0.025) * rise;
        tWingLF = 1.22 * rise + 0.25;
        tWingRF = 1.15 * rise + 0.25;
        tWingLS = -1.25 * rise;
        tWingRS = -0.65 * rise;
        tJaw = 0.42 * rise;
        tBrowL = 0.42;
        tBrowR = -0.42;
        tEyeMood = -0.65;
        const af = evalAirFeet(time, 5, 'jump');
        footL = af.footL;
        footR = af.footR;
      }
    }
    // a5) 挨炸高速空中翻滚（tumble）：世界 2.5D 平面失控翻滚 + 双脚狂蹬 + 惊恐大叫！
    else if (isTumbling) {
      suppressBlink = true;
      const spinDir = worm.vx >= 0 ? -1 : 1;
      this.tumbleAngle += stepDt * 13.2 * spinDir;
      worldTumbleZ = this.tumbleAngle;
      tBrowL = -0.44;
      tBrowR = 0.44;
      tEyeScale = 1.30;
      tJaw = 0.42;
      const fl = Math.sin(time * 38);
      tWingLF = 0.92 + fl * 0.34;
      tWingRF = 0.92 - fl * 0.34;
      tWingLS = -0.26 + Math.cos(time * 38) * 0.28;
      tWingRS = -0.26 - Math.cos(time * 38) * 0.28;
      tSpineX = -0.18 + Math.sin(time * 22) * 0.12;
      tTailPitch = 0.40;
      tTailYaw = fl * 0.55;
      const tf = evalAirFeet(time, worm.vy, 'tumble');
      footL = tf.footL;
      footR = tf.footR;
    }
    // b) 后空翻 / 弹射飞跃：团身 360° 帅气后空翻，末段展翅舒展准备着陆！
    else if ((this.backflipT >= 0 || worm.leapFlight) && !worm.grounded) {
      if (this.backflipT >= 0) {
        this.backflipT += stepDt;
        const k = clamp01(this.backflipT / this.backflipDur);
        const easeK = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        tPitch = -easeK * Math.PI * 2;
        const tuck = smoothBell(k);
        sy *= 1 - tuck * 0.10;
        sx *= 1 + tuck * 0.08;
        tSpineX = 0.22 * tuck;
        if (k >= 1) this.backflipT = -1;
      } else {
        tPitch = clamp01((10 - worm.vy) / 20) * 0.55 - 0.28;
      }
      const fl = Math.sin(time * 32);
      tWingLF = 0.80 + fl * 0.34;
      tWingRF = 0.80 - fl * 0.34;
      tWingLS = -0.20 + Math.cos(time * 32) * 0.24;
      tWingRS = -0.20 - Math.cos(time * 32) * 0.24;
      tJaw = 0.32;
      tEyeScale = 1.12;
      tTailPitch = -0.28;
      const bf = evalAirFeet(time, worm.vy, 'backflip');
      footL = bf.footL;
      footR = bf.footR;
    }
    // c1) 喷气背包悬空飞行：超人式水平展翅 + 随横速动态压坡倾斜 + 双脚帅气拖曳！
    else if (worm.jetpack && !worm.grounded) {
      const bankWorld = clamp(worm.vx * 0.075, -0.38, 0.38);
      const climbLean = worm.vy > 0.5 ? 0.18 : 0.06;
      tPitch = climbLean + Math.sin(yaw) * bankWorld;
      tRoll = -Math.cos(yaw) * bankWorld;
      tSpineX = -0.16;
      tSpineZ = bankWorld * 0.35;
      tNeckZ = isGoose ? 0.045 : 0.015;
      const fl = Math.sin(time * 20) * 0.14;
      tWingLF = 0.86 + fl;
      tWingRF = 0.86 - fl;
      tWingLS = 0.12;
      tWingRS = 0.12;
      tBrowL = 0.20;
      tBrowR = -0.20;
      tEyeMood = -0.25;
      tTailPitch = -0.18;
      const jf = evalAirFeet(time, worm.vy, 'jetpack');
      footL = jf.footL;
      footR = jf.footR;
    }
    // c1.5) 忍者钩绳单摆荡绳（rope.active）：沿绳索切线酷炫荡秋千 + 高举抓绳 + 双脚随摆动踢腾！
    else if (isRopeSwing && worm.rope) {
      const rdx = worm.rope.ax - worm.x;
      const rdy = Math.max(0.2, worm.rope.ay - worm.y);
      const ropeTilt = clamp(Math.atan2(rdx, rdy) * 0.65 - worm.vx * 0.035, -0.65, 0.65);
      tPitch = Math.sin(yaw) * ropeTilt;
      tRoll = -Math.cos(yaw) * ropeTilt;
      tSpineX = -0.22;
      tSpineZ = -ropeTilt * 0.35;
      // 前导翼高举抓绳，另一侧展翅保持荡绳炫酷平衡！
      if (worm.facing > 0) {
        tWingLF = 0.85;
        tWingLS = -1.25;
        tWingRF = 0.72 + Math.sin(time * 14) * 0.18;
        tWingRS = 0.18;
      } else {
        tWingRF = 0.85;
        tWingRS = -1.25;
        tWingLF = 0.72 + Math.sin(time * 14) * 0.18;
        tWingLS = 0.18;
      }
      tBrowL = 0.24;
      tBrowR = -0.24;
      tEyeMood = -0.15;
      tJaw = Math.abs(worm.vx) > 5 ? 0.24 : 0.08;
      const sw = clamp(-worm.vx * 0.09, -0.65, 0.65);
      footL = [sw + Math.sin(time * 12) * 0.16, 0.02, -sw * 0.03, 0.08];
      footR = [sw - Math.sin(time * 12) * 0.16, 0.02, -sw * 0.03, -0.08];
    }
    // c1.6) 顺风降落伞缓降（parachute）：双翅高举紧握伞绳 + 悠闲随风轻摆 + 双脚晃荡俯瞰战场！
    else if (isParachute) {
      const sway = Math.sin(time * 3.4 + this.life.seed) * 0.18 - clamp(worm.vx * 0.06, -0.25, 0.25);
      tPitch = Math.sin(yaw) * sway;
      tRoll = -Math.cos(yaw) * sway;
      tSpineX = 0.18; // 低头俯瞰脚下落点
      tSpineY = Math.sin(time * 1.9 + this.life.seed) * 0.22;
      tWingLF = 1.08;
      tWingRF = 1.08;
      tWingLS = -0.88;
      tWingRS = -0.88;
      tEyeLookY = -0.75;
      tEyeMood = 0.25;
      const d = Math.sin(time * 6.5 + this.life.seed) * 0.22;
      footL = [0.22 + d, 0.008, -0.015, 0.06];
      footR = [0.22 - d, 0.008, -0.015, -0.06];
    }
    // c2) 普通起跳与高空下坠：上升舒展扑腾 vs 高速下坠慌张狂蹬双脚+风车扇翅！
    else if (!worm.grounded) {
      const panicFall = worm.vy < -4.2;
      const stretch = clamp(worm.vy * 0.026, -0.14, 0.20);
      sy *= 1 + stretch;
      sx *= 1 - stretch * 0.52;
      tPitch = clamp(-worm.vy * 0.032, -0.24, 0.26);
      const freq = panicFall ? 36 : 26;
      const fl = Math.sin(time * freq);
      tWingLF = (panicFall ? 0.90 : 0.62) + fl * 0.36;
      tWingRF = (panicFall ? 0.90 : 0.62) - fl * 0.36;
      tWingLS = (panicFall ? -0.34 : -0.18) + Math.cos(time * freq) * 0.18;
      tWingRS = (panicFall ? -0.34 : -0.18) - Math.cos(time * freq) * 0.18;
      if (panicFall) {
        suppressBlink = true;
        tSpineX = -0.22;
        tSpineZ = Math.sin(time * 24) * 0.16;
        tJaw = 0.38;
        tBrowL = -0.40;
        tBrowR = 0.40;
        tEyeScale = 1.26;
        tTailPitch = 0.38;
        tTailYaw = fl * 0.55;
      } else {
        tSpineX = worm.vy > 0 ? -0.12 : 0.08;
        tTailPitch = worm.vy > 0 ? -0.22 : 0.26;
      }
      const af = evalAirFeet(time, worm.vy, panicFall ? 'fallPanic' : 'jump');
      footL = af.footL;
      footR = af.footR;
    }
    // d) 战局胜负实时演出（over）：胜方全员蹦迪欢呼，败方垂头丧气！
    else if (matchOver && (isWinner || isLoser)) {
      if (isWinner) {
        const ph = time * 9.5 + this.life.seed;
        const hop = Math.abs(Math.sin(ph));
        const sway = Math.sin(ph);
        bodyHopY = hop * 0.18;
        sy *= 1 + hop * 0.14;
        sx *= 1 - hop * 0.07;
        tRoll = sway * 0.14;
        tPitch = -0.10 - hop * 0.08;
        tSpineX = -0.22 - hop * 0.10;
        tSpineZ = -sway * 0.18;
        tNeckY = (isGoose ? 0.035 : 0.018) * hop;
        tWingLF = 0.96 + Math.sin(time * 24 + this.life.seed) * 0.28;
        tWingRF = 0.96 - Math.sin(time * 24 + this.life.seed) * 0.28;
        tWingLS = -0.42;
        tWingRS = -0.42;
        tJaw = 0.26 + hop * 0.14;
        tEyeMood = 0.92;
        tBrowL = -0.16;
        tBrowR = 0.16;
        tTailYaw = sway * 0.68;
        tTailPitch = 0.28;
        footL = [0.28 * hop, 0.04 * hop, 0, 0.10];
        footR = [0.28 * hop, 0.04 * hop, 0, -0.10];
      } else {
        // 败方幸存者垂头丧气叹气
        const sigh = Math.sin(time * 1.9 + this.life.seed);
        tPitch = 0.14 + sigh * 0.04;
        sy *= 0.94 + sigh * 0.02;
        tSpineX = (isGoose ? 0.38 : 0.26) + sigh * 0.06;
        tNeckY = isGoose ? -0.045 : -0.022;
        tWingLF = -0.08;
        tWingRF = -0.08;
        tWingLS = 0.14;
        tWingRS = 0.14;
        tBrowL = -0.34;
        tBrowR = 0.34;
        tEyeBlink = 0.42 + Math.max(0, sigh) * 0.22;
        tTailPitch = -0.24;
      }
    }
    // e) 地面行走 / 村霸大鹅伸脖冲锋 / 肥鸭扭臀摇步与疾行肚滑（带真实双脚交替迈步！）
    else if (groundSpeed > 0.14 && !worm.sliding) {
      isWalkingNow = true;
      const retreatBoost = isRetreat ? 1.24 : 1.0;
      const cadence = groundSpeed * stepDt * 6.4 * P.strideSpeedMul * retreatBoost;
      this.walkPhase += cadence;
      const p = this.walkPhase;
      const speedNorm = clamp(groundSpeed / 3.8, 0.45, 1.25);

      const wk = evalWalkFeet(p, speedNorm, isGoose);
      footL = wk.footL;
      footR = wk.footR;
      bodyHopY = wk.bobY * P.waddleBounce;
      tRoll = wk.hipRoll;
      extraYaw += wk.hipYaw * 0.45;
      tTailYaw = wk.tailYaw * P.tailPep;
      tTailPitch = wk.tailPitch;

      // 贴坡行走：上坡前倾发力，下坡微仰控速！
      const slopeAlong = this.smSlope * worm.facing;
      tPitch += clamp(slopeAlong * 0.65, -0.18, 0.22);

      if (isGoose) {
        // 村霸大鹅招牌冲锋：长脖真弯曲向前水平伸探 + 颅顶与鸟喙 100% 紧贴 + 展翅张嘴哈气！
        const surge = clamp(speedNorm, 0.55, 1.2);
        tPitch += 0.20 * surge + (isRetreat ? 0.10 : 0);
        bodyOffZ = 0.022 * surge;
        tSpineX = 0.34 * surge + Math.sin(p * 2) * 0.06;
        tSpineY = -wk.hipYaw * 0.45;
        tSpineZ = -wk.hipRoll * 0.55;
        tNeckZ = 0.095 * surge;
        tNeckY = -0.015 * surge;
        tWingLF = 0.60 + Math.sin(p * 2) * 0.26;
        tWingRF = 0.60 - Math.sin(p * 2) * 0.26;
        tWingLS = 0.22 + Math.cos(p * 2) * 0.16;
        tWingRS = 0.22 - Math.cos(p * 2) * 0.16;
        tJaw = 0.22 + 0.16 * Math.abs(Math.sin(p * 1.5));
        tBrowL = isRetreat ? -0.32 : 0.28;
        tBrowR = isRetreat ? 0.32 : -0.28;
        tEyeMood = isRetreat ? 0 : -0.45;
      } else {
        const fastSlide = (worm.moveGoalX !== null && Math.abs(worm.moveGoalX - worm.x) > 0.9) || isRetreat;
        if (fastSlide) {
          // 战术肥鸭疾跑/逃命俯冲：身躯低伏 + 双翅疾扑 + 屁股猛摇 + 嘎嘎狂奔！
          tPitch += 0.26;
          bodyOffZ = 0.030;
          tSpineX = -0.12 + Math.sin(p * 2) * 0.06;
          tSpineZ = -wk.hipRoll * 0.65;
          tNeckZ = 0.028;
          tWingLF = 0.68 + Math.sin(p * 2) * 0.30;
          tWingRF = 0.68 - Math.sin(p * 2) * 0.30;
          tWingLS = -0.24 + Math.cos(p * 2) * 0.20;
          tWingRS = -0.24 - Math.cos(p * 2) * 0.20;
          tJaw = 0.18 + 0.15 * Math.abs(Math.sin(p * 1.5));
          if (isRetreat) {
            tBrowL = -0.34;
            tBrowR = 0.34;
            tEyeScale = 1.18;
          }
        } else {
          // 呆萌肥鸭标准摇步：每步点头伴随翘尾，双翅一前一后俏皮摆动！
          tPitch += 0.08 + Math.abs(Math.sin(p)) * 0.05;
          tSpineX = -0.05 - Math.abs(Math.sin(p)) * 0.06;
          tSpineY = -wk.hipYaw * 0.55;
          tSpineZ = -wk.hipRoll * 0.72;
          tWingLF = 0.22 + Math.max(0, Math.sin(p)) * 0.26;
          tWingRF = 0.22 + Math.max(0, -Math.sin(p)) * 0.26;
          tWingLS = Math.cos(p) * 0.34;
          tWingRS = -Math.cos(p) * 0.34;
          tJaw = 0.12 * Math.abs(Math.sin(p));
        }
      }
    }
    // f) 待机呼吸 / 悬崖防坠摇晃 / 炸弹惊恐 / 旁观注视 / 性格随机小动作
    else {
      const brRate = lowState ? 6.4 : isRetreat ? 5.6 : P.breathRate;
      const brAmp = lowState ? 0.052 : P.breathAmp;
      const br = Math.sin(time * brRate + this.life.seed);
      sy *= 1 + br * brAmp;
      sx *= 1 - br * brAmp * 0.5;
      tNeckY = br * (isGoose ? 0.008 : 0.004);
      tTailYaw = Math.sin(time * 2.8 + this.life.seed) * 0.16 * P.tailPep;
      tTailPitch = 0.05 + br * 0.05;

      // 站立贴坡微调
      const slopeRoll = clamp(this.smSlope * 0.45, -0.18, 0.18);
      tPitch += -Math.sin(yaw) * slopeRoll;
      tRoll += Math.cos(yaw) * slopeRoll;

      if (nearDanger) {
        // 身边有定时炸弹/触发地雷：缩脖抱头惊恐盯住炸弹！
        suppressBlink = true;
        const dxD = dangerX - worm.x;
        const dyD = dangerY - (worm.y + 0.5);
        const lookLocalY = clamp((dxD * worm.facing) < 0 ? -0.45 * worm.facing : 0.18 * worm.facing, -0.55, 0.55);
        const lookPitch = clamp(-Math.atan2(dyD, Math.max(0.5, Math.abs(dxD))) * 0.45, -0.35, 0.38);
        const sh = Math.sin(time * 36);
        sy *= 0.90;
        sx *= 1.09;
        tRoll += sh * 0.08;
        tSpineX = lookPitch + 0.12;
        tSpineY = lookLocalY;
        tNeckY = isGoose ? -0.048 : -0.024;
        tWingLF = 0.54 + Math.sin(time * 28) * 0.24;
        tWingRF = 0.54 - Math.sin(time * 28) * 0.24;
        tWingLS = -0.68;
        tWingRS = -0.68;
        tJaw = 0.28 + Math.abs(Math.sin(time * 18)) * 0.14;
        tBrowL = -0.42;
        tBrowR = 0.42;
        tEyeScale = 1.28;
        tEyeLookX = clamp(lookLocalY * 1.4, -1, 1);
        tTailPitch = 0.35;
        tTailYaw = sh * 0.45;
      } else if (cliffEdgeDir !== 0 && !isActive) {
        // 经典百战天虫【悬崖边缘防坠摇晃（Edge Teeter）】：双翅大展平衡 + 小碎步 + 探头往下瞟！
        const wob = Math.sin(time * 6.8 + this.life.seed);
        const fast = Math.sin(time * 22 + this.life.seed);
        const awayLean = -cliffEdgeDir * (0.14 + wob * 0.10);
        tPitch += Math.sin(yaw) * awayLean;
        tRoll += -Math.cos(yaw) * awayLean;
        tSpineX = 0.26 + Math.abs(wob) * 0.08; // 小心翼翼探头往下看深渊
        tSpineY = cliffEdgeDir * worm.facing > 0 ? 0.10 : -0.34 * worm.facing;
        tNeckZ = isGoose ? 0.04 : 0.015;
        tWingLF = 0.88 + fast * 0.28;
        tWingRF = 0.88 - fast * 0.28;
        tWingLS = wob * 0.32;
        tWingRS = -wob * 0.32;
        tBrowL = -0.34;
        tBrowR = 0.34;
        tEyeScale = 1.22;
        tEyeLookY = -0.85;
        tJaw = 0.12 + Math.max(0, wob) * 0.12;
        const tip = Math.sin(time * 18 + this.life.seed);
        footL = [-0.24 * Math.max(0, tip), Math.max(0, tip) * 0.022, 0.01, 0.10];
        footR = [-0.24 * Math.max(0, -tip), Math.max(0, -tip) * 0.022, 0.01, -0.10];
      } else if (lowState) {
        // 残血/焦脆虚弱喘气状态：弯腰低头 + 翅膀发蔫 + 偶尔打颤！
        tPitch += 0.14 + br * 0.05;
        tSpineX = (isGoose ? 0.28 : 0.18) + br * 0.08;
        tNeckY = isGoose ? -0.032 : -0.016;
        tWingLF = -0.06 + br * 0.05;
        tWingRF = -0.06 + br * 0.05;
        tWingLS = 0.12;
        tWingRS = 0.12;
        tJaw = 0.14 + Math.max(0, br) * 0.18;
        tBrowL = -0.30;
        tBrowR = 0.30;
        tEyeBlink = 0.26 + Math.max(0, -br) * 0.20;
      } else {
        // 正常轻松待机：旁观者自动转头注视空中飞弹或当前炮手 + 随机性格微动作！
        tWingLF = 0.07 + br * 0.04;
        tWingRF = 0.07 + br * 0.04;
        tWingLS = 0.02;
        tWingRS = 0.02;

        // 旁观注视（Look-At Attention）：空中炮弹 > 当前开火炮手
        let watchTarget: { x: number; y: number } | null = null;
        if (sim.projs.length > 0) {
          watchTarget = sim.projs[0];
        } else if (!isActive && sim.activeWorm && sim.activeWorm.alive) {
          watchTarget = sim.activeWorm;
        }
        if (watchTarget) {
          const dxW = watchTarget.x - worm.x;
          const dyW = watchTarget.y - (worm.y + 0.65);
          const distW = Math.hypot(dxW, dyW);
          if (distW > 0.6 && distW < 26) {
            const elev = Math.atan2(dyW, Math.max(0.8, Math.abs(dxW)));
            const sameSide = dxW * worm.facing >= 0;
            tSpineX += clamp(-elev * 0.42, -0.36, 0.26);
            tSpineY += sameSide ? clamp(0.10 * worm.facing, -0.2, 0.2) : clamp(-0.42 * worm.facing, -0.45, 0.45);
            tEyeLookY = clamp(elev * 0.9, -0.8, 0.9);
            tEyeLookX = clamp((sameSide ? 0.35 : -0.85) * worm.facing, -1, 1);
          }
        }
        allowIdleFidget = !isActive || (sim.phase === 'turn' && !sim.charging && !inAtk);
      }
    }

    // ---------------------------------------------------------------- 4.2 起步/急停惯性脉冲与次级运动叠加
    const prevMoveBlend = this.smMoveBlend;
    this.smMoveBlend = dampExp(this.smMoveBlend, isWalkingNow ? 1 : 0, 12, stepDt);
    if (prevMoveBlend > 0.45 && !isWalkingNow && worm.grounded && !worm.skid) {
      this.smStopPulse = 0.24;
    }
    if (this.smStopPulse > 0) {
      this.smStopPulse = Math.max(0, this.smStopPulse - stepDt);
      const sk = this.smStopPulse / 0.24;
      const overshoot = Math.sin(sk * Math.PI) * 0.16;
      tPitch += overshoot;
      tSpineX += overshoot * 0.85;
      tTailPitch += overshoot * 1.1;
    }

    // 原地快速转身小蹦
    if (this.turnHopT > 0 && worm.grounded) {
      const k = 1 - this.turnHopT / 0.22;
      const b = smoothBell(k);
      bodyHopY += b * 0.065;
      tWingLF += b * 0.26;
      tWingRF += b * 0.26;
      tTailYaw += b * 0.38 * worm.facing;
    }

    // 落地次级缓冲（头部/翅膀/尾羽延迟一拍下沉回弹！）
    if (this.landT > 0 && worm.grounded && !worm.skid && !isGetup) {
      const k = 1 - clamp01(this.landT / (0.28 + this.landImpact * 0.14));
      const dip = smoothBell(Math.min(1, k * 1.35)) * this.landImpact;
      tPitch += 0.14 * dip;
      tSpineX += 0.22 * dip;
      tNeckY -= (isGoose ? 0.032 : 0.018) * dip;
      tWingLF += 0.44 * dip;
      tWingRF += 0.44 * dip;
      tTailPitch += 0.32 * dip;
      footL = [footL[0] - 0.14 * dip, footL[1], footL[2] + 0.014 * dip, footL[3] + 0.12 * dip];
      footR = [footR[0] - 0.14 * dip, footR[1], footR[2] + 0.014 * dip, footR[3] - 0.12 * dip];
    }

    // 轮到行动登场精神小跳亮相
    if (this.turnStartT > 0 && worm.grounded) {
      const k = 1 - this.turnStartT / 0.56;
      const b = smoothBell(k);
      bodyHopY += b * 0.14;
      tSpineX -= 0.16 * b;
      tNeckY += (isGoose ? 0.032 : 0.018) * b;
      tWingLF += 0.52 * b;
      tWingRF += 0.52 * b;
      tBrowL += 0.22 * b;
      tBrowR -= 0.22 * b;
      tJaw = Math.max(tJaw, 0.20 * b);
      tTailPitch += 0.25 * b;
    }

    // 拾取补给箱欢喜小跳庆祝
    if (this.pickupT > 0 && worm.grounded) {
      const k = 1 - this.pickupT / 0.88;
      const hop = Math.abs(Math.sin(k * Math.PI * 2)) * (1 - k * 0.35);
      bodyHopY += hop * 0.16;
      tSpineX -= 0.18 * hop;
      tWingLF = Math.max(tWingLF, 0.88 * hop);
      tWingRF = Math.max(tWingRF, 0.88 * hop);
      tEyeMood = Math.max(tEyeMood, 0.95 * (1 - k));
      tJaw = Math.max(tJaw, 0.26 * hop);
      tTailYaw += Math.sin(k * Math.PI * 8) * 0.65;
    }

    // 贴水面打水漂惊魂表情
    if (this.skimT > 0) {
      suppressBlink = true;
      const k = this.skimT / 0.65;
      tEyeScale = Math.max(tEyeScale, 1.32);
      tJaw = Math.max(tJaw, 0.42 * k);
      tBrowL = -0.44;
      tBrowR = 0.44;
    }

    // 旁观爆炸惊吓缩脖
    if (this.startleT > 0 && worm.grounded && !worm.skid) {
      const k = this.startleT / 0.72;
      const pop = smoothBell(1 - k);
      sy *= 1 - 0.12 * pop;
      sx *= 1 + 0.10 * pop;
      tNeckY -= (isGoose ? 0.04 : 0.02) * pop;
      tSpineY += clamp((this.startleDir === worm.facing ? 0.18 : -0.35) * worm.facing, -0.4, 0.4) * pop;
      tWingLF += 0.56 * pop;
      tWingRF += 0.56 * pop;
      tEyeScale = Math.max(tEyeScale, 1.24);
      tBrowL = -0.36 * pop;
      tBrowR = 0.36 * pop;
    }

    // 方向性受击硬直吃痛（紧闭眼 + 向爆炸反方向后仰甩头 + 抖头恢复！）
    if (this.hurtFlinchT > 0) {
      suppressBlink = true;
      const k = 1 - this.hurtFlinchT / 0.52;
      if (k < 0.45) {
        const p = smoothBell(k / 0.45);
        const recoilSign = this.hurtDir * worm.facing; // +1 被从背后炸向前扑, -1 被从正面炸向后仰
        tPitch += recoilSign * 0.34 * p;
        tSpineX += recoilSign * 0.32 * p;
        tSpineZ += this.hurtDir * 0.22 * p;
        tWingLF = Math.max(tWingLF, 0.85 * p);
        tWingRF = Math.max(tWingRF, 0.85 * p);
        tEyeBlink = Math.max(tEyeBlink, 0.95 * p);
        tJaw = Math.max(tJaw, 0.38 * p);
        tBrowL = -0.44 * p;
        tBrowR = 0.44 * p;
      } else {
        const p = (k - 0.45) / 0.55;
        const sh = Math.sin(p * Math.PI * 4) * (1 - p);
        tSpineZ += sh * 0.28;
        tSpineY += sh * 0.32;
        tEyeBlink = Math.max(tEyeBlink, 0.45 * (1 - p));
      }
    }

    // 自然眨眼与待机性格微动作
    const fidget = this.life.stepFidget(stepDt, allowIdleFidget && !this.emoteId && this.hurtFlinchT <= 0, isGoose);
    if (fidget.active) {
      tSpineX += fidget.spineX;
      tSpineY += fidget.spineY;
      tSpineZ += fidget.spineZ;
      tNeckY += fidget.neckShiftY;
      tNeckZ += fidget.neckShiftZ;
      tJaw = Math.max(tJaw, fidget.jaw);
      tWingLF += fidget.wingLFlap;
      tWingLS += fidget.wingLSweep;
      tWingRF += fidget.wingLFlap * 0.7;
      tTailYaw += fidget.tailYaw;
      tTailPitch += fidget.tailPitch;
      tBrowL += fidget.browL;
      tBrowR += fidget.browR;
      tEyeMood = clamp(tEyeMood + fidget.eyeMood, -1, 1);
      tEyeLookX = clamp(tEyeLookX + fidget.eyeLookX, -1, 1);
      tEyeLookY = clamp(tEyeLookY + fidget.eyeLookY, -1, 1);
      bodyHopY += fidget.hopY;
      tRoll += fidget.bodyRoll;
      footL = [footL[0] + fidget.footL[0], footL[1] + fidget.footL[1], footL[2] + fidget.footL[2], footL[3] + fidget.footL[3]];
      footR = [footR[0] + fidget.footR[0], footR[1] + fidget.footR[1], footR[2] + fidget.footR[2], footR[3] + fidget.footR[3]];
    }
    const autoBlink = this.life.stepBlink(stepDt, suppressBlink || this.emoteId === 'sweat');
    tEyeBlink = Math.max(tEyeBlink, autoBlink);

    // ---------------------------------------------------------------- 4.5 局内 8 套全骨骼 3D 嘲讽动作叠层
    let emoteYawAdd = 0;
    if (this.emoteT > 0 && this.emoteId && worm.grounded && !worm.skid && !worm.pendingDeath) {
      this.emoteT = Math.max(0, this.emoteT - stepDt);
      const emProg = 1 - this.emoteT / Math.max(0.1, this.emoteDur);
      const ep = evalEmoteChoreography(this.emoteId, emProg, time, worm.facing, isGoose);
      emoteYawAdd = ep.yawAdd;
      tPitch += ep.bodyPitch;
      tRoll += ep.bodyRoll;
      bodyHopY += ep.hopY;
      sx *= ep.sxMul;
      sy *= ep.syMul;
      tSpineX = ep.spineX;
      tSpineY = ep.spineY;
      tSpineZ = ep.spineZ;
      tNeckY = ep.neckShiftY;
      tNeckZ = ep.neckShiftZ;
      tWingLF = ep.wingLFlap;
      tWingLS = ep.wingLSweep;
      tWingRF = ep.wingRFlap;
      tWingRS = ep.wingRSweep;
      tJaw = Math.max(tJaw, ep.jaw);
      tBrowL = ep.browL;
      tBrowR = ep.browR;
      tEyeBlink = Math.max(tEyeBlink, ep.eyeBlink);
      tEyeMood = ep.eyeMood;
      tEyeScale = ep.eyeScale;
      tEyeLookX = ep.eyeLookX;
      tTailYaw = ep.tailYaw;
      tTailPitch = ep.tailPitch;
      footL = ep.footL;
      footR = ep.footR;
      if (this.emoteT <= 0) this.emoteId = null;
    }

    // ---------------------------------------------------------------- 5. 背部双罐喷气背囊与火焰特效
    const showJetpack = worm.jetpack || (isActive && sim.phase === 'turn' && sim.weapon === 'jetpack');
    this.rig.jetpackGroup.visible = showJetpack;
    if (showJetpack) {
      const firing = worm.jetpack;
      this.rig.jetFlameL.visible = firing;
      this.rig.jetFlameR.visible = firing;
      if (firing) {
        const thrust = worm.vy > -0.8 ? 1.28 : 0.68;
        const f1 = thrust * (0.78 + 0.36 * Math.abs(Math.sin(time * 42)));
        const f2 = thrust * (0.78 + 0.36 * Math.abs(Math.cos(time * 46)));
        this.rig.jetFlameL.scale.set(0.9 + 0.2 * f1, f1, 0.9 + 0.2 * f1);
        this.rig.jetFlameR.scale.set(0.9 + 0.2 * f2, f2, 0.9 + 0.2 * f2);
      }
    }

    // ---------------------------------------------------------------- 6. 14 武器专属瞄准、蓄力预备、释放/挥击与前导翼 1:1 实时跟随
    const leapArmedNow =
      isActive &&
      sim.phase === 'turn' &&
      sim.moveStyle === 'sling' &&
      sim.slingLeapArmed &&
      sim.slingLeapsLeft > 0;
    const holdWeapon: WeaponId | null = inAtk
      ? this.atkWeapon
      : isActive && sim.phase === 'turn' && !leapArmedNow
        ? sim.weapon
        : null;

    this.ensureWeaponShown(holdWeapon);
    const hideWeaponInMotion =
      this.backflipT >= 0 ||
      worm.leapFlight ||
      worm.sliding ||
      worm.skid ||
      worm.pendingDeath ||
      isGetup ||
      isFirepunch ||
      isRopeSwing ||
      isParachute ||
      matchOver;
    const hasHandWeapon = holdWeapon !== null && holdWeapon !== 'jetpack' && !hideWeaponInMotion;
    this.rig.aimPivot.visible = hasHandWeapon;

    const ch = isActive && sim.phase === 'turn' && sim.charging ? clamp01(sim.charge) : 0;
    const isThrownWeapon = (w: WeaponId | null) =>
      w === 'grenade' || w === 'cluster' || w === 'banana' || w === 'holy' || w === 'petrol';

    // 瞄准头颈联动 + 14 武蓄力预备 & 发射反冲身体表演！
    let weaponTwistYaw = 0;
    let extraPitch = 0;
    let recoilBack = 0;
    let swingYaw = 0;

    if (isActive && sim.phase === 'turn' && !isTumbling && !isGetup && !worm.skid) {
      const aimClamped = clamp(worm.aim, -1.35, 1.35);
      // 脊柱与长颈随瞄准仰角自然仰头/俯看（再也不用僵死在 ±3°！）
      tSpineX += clamp(-aimClamped * (isGoose ? 0.38 : 0.24), -0.44, 0.32);
      tEyeLookY = clamp(Math.sin(aimClamped) * 0.9, -0.85, 0.9);
      tEyeLookX = worm.facing * 0.35;

      // 蓄力预备动作（Anticipation）：不同武器有完全不同的肢体语言！
      if (ch > 0.01) {
        tBrowL = Math.max(tBrowL, 0.20 + 0.42 * ch);
        tBrowR = Math.min(tBrowR, -(0.20 + 0.42 * ch));
        tEyeMood = Math.min(tEyeMood, -0.35 - 0.55 * ch);
        tJaw = Math.max(tJaw, 0.14 + 0.24 * ch);

        if (isThrownWeapon(holdWeapon)) {
          // 抛投蓄力：大幅侧身扭腰后拉蓄势！
          weaponTwistYaw = -worm.facing * 0.42 * ch;
          tPitch -= 0.16 * ch;
          tSpineY += worm.facing * 0.34 * ch; // 眼睛仍死死盯住前方目标
          tSpineX += holdWeapon === 'holy' ? -0.22 * ch : -0.10 * ch;
          sy *= 1 - 0.09 * ch;
          sx *= 1 + 0.07 * ch;
          // 非投掷辅助翼前指平衡
          if (worm.facing > 0) {
            tWingRF = 0.55 * ch + 0.12;
            tWingRS = -0.65 * ch;
          } else {
            tWingLF = 0.55 * ch + 0.12;
            tWingLS = -0.65 * ch;
          }
          extraPitch = 0.48 * ch;
          recoilBack = -0.075 * ch;
        } else if (holdWeapon === 'bat') {
          // 棒球棍蓄力引棒向后扭腰！
          weaponTwistYaw = -worm.facing * 0.48 * ch;
          tSpineY += worm.facing * 0.38 * ch;
          sy *= 1 - 0.08 * ch;
          swingYaw = -0.75 * ch;
        } else {
          // 火箭筒/猎枪蓄力：沉腰稳扎马步 + 满蓄力微颤！
          tPitch -= 0.11 * ch;
          sy *= 1 - 0.11 * ch;
          sx *= 1 + 0.08 * ch;
          tNeckY -= (isGoose ? 0.026 : 0.014) * ch;
          recoilBack = -0.03 * ch;
          if (ch > 0.72) {
            tRoll += Math.sin(time * 54) * 0.045 * ch;
            tSpineZ += Math.cos(time * 58) * 0.04 * ch;
          }
        }
      } else if (holdWeapon === 'bat' && !inAtk && !isWalkingNow) {
        // 手持棒球棍待机：轻快掂棒挑衅！
        extraPitch = Math.sin(time * 5.2) * 0.10;
      }
    }

    // 攻击瞬间与跟随缓冲演出（Release + Follow-Through）
    if (inAtk && this.atkWeapon) {
      const k = atkK;
      if (this.atkWeapon === 'bat') {
        // 三段式全垒打挥棒：引棒蓄力 → 爆裂扭腰横扫 → 收势跟随！
        swingYaw = curve(k, [
          [0, -1.25],
          [0.18, -1.48],
          [0.42, 1.65],
          [0.72, 1.25],
          [1, 0],
        ]);
        weaponTwistYaw = worm.facing * curve(k, [
          [0, -0.45],
          [0.18, -0.58],
          [0.42, 0.62],
          [0.74, 0.35],
          [1, 0],
        ]);
        tPitch += curve(k, [
          [0, -0.10],
          [0.42, 0.24],
          [1, 0],
        ]);
        tSpineY -= weaponTwistYaw * 0.5;
        tJaw = Math.max(tJaw, 0.38 * smoothBell(k));
        extraPitch = Math.sin(k * Math.PI) * 0.28;
      } else if (this.atkWeapon === 'bazooka' || this.atkWeapon === 'shotgun') {
        const heavy = this.atkWeapon === 'bazooka';
        const kick = curve(k, [
          [0, 0],
          [0.16, 1],
          [0.52, -0.14],
          [1, 0],
        ]);
        recoilBack = -(heavy ? 0.16 : 0.11) * kick;
        extraPitch = (heavy ? 0.38 : 0.28) * kick;
        tPitch -= (heavy ? 0.28 : 0.18) * kick;
        // 头部延迟一拍往后甩再回正！
        const headLag = curve(k, [
          [0, 0],
          [0.24, 1],
          [0.65, -0.12],
          [1, 0],
        ]);
        tSpineX -= (heavy ? 0.28 : 0.18) * headLag;
        tJaw = Math.max(tJaw, (heavy ? 0.30 : 0.20) * Math.max(0, kick));
        tEyeBlink = Math.max(tEyeBlink, 0.65 * Math.max(0, kick));
        footL = [-0.22 * Math.max(0, kick), 0.02 * Math.max(0, kick), 0.02 * Math.max(0, kick), 0];
      } else if (isThrownWeapon(this.atkWeapon)) {
        // 抛投释放：大力向前甩臂 + 身体前倾跟进 + 后脚抬起平衡！
        extraPitch = curve(k, [
          [0, 0.56],
          [0.30, -0.46],
          [0.70, -0.22],
          [1, 0],
        ]);
        recoilBack = curve(k, [
          [0, -0.06],
          [0.30, 0.10],
          [1, 0],
        ]);
        weaponTwistYaw = worm.facing * curve(k, [
          [0, -0.42],
          [0.32, 0.45],
          [1, 0],
        ]);
        const lunge = curve(k, [
          [0, -0.15],
          [0.32, 0.28],
          [1, 0],
        ]);
        tPitch += lunge;
        tSpineX += lunge * 0.55;
        tTailPitch += Math.max(0, lunge) * 1.1;
        footR = [0.42 * Math.max(0, lunge), 0.04 * Math.max(0, lunge), -0.03 * Math.max(0, lunge), 0];
      } else if (this.atkWeapon === 'dynamite' || this.atkWeapon === 'sheep') {
        // 弯腰放雷管/放自爆鸡 → 惊觉跳回准备开溜！
        const stoop = curve(k, [
          [0, 0],
          [0.36, 1],
          [0.68, -0.2],
          [1, 0],
        ]);
        tPitch += 0.36 * stoop;
        tSpineX += 0.28 * stoop;
        extraPitch = -0.42 * Math.max(0, stoop);
        if (k > 0.55) {
          bodyHopY += smoothBell((k - 0.55) / 0.45) * 0.09;
        }
      } else if (this.atkWeapon === 'airstrike') {
        // 举起对讲机贴嘴喊话呼叫空袭！
        const talk = smoothBell(k);
        extraPitch = 0.48 * talk;
        recoilBack = -0.06 * talk;
        tSpineX -= 0.14 * talk;
        tJaw = Math.max(tJaw, (0.16 + Math.abs(Math.sin(k * Math.PI * 5)) * 0.24) * talk);
        tBrowL = 0.24 * talk;
        tBrowR = -0.24 * talk;
      }
    }

    // ---------------------------------------------------------------- 6.2 连续阻尼平滑（让每次姿态转换丝滑生动！）
    const bodyDamp = isTumbling || this.backflipT >= 0 || isFirepunch ? 45 : 18;
    const faceDamp = 22;
    this.smPitch = dampExp(this.smPitch, tPitch, bodyDamp, stepDt);
    this.smRoll = dampExp(this.smRoll, tRoll, bodyDamp, stepDt);
    this.smSpineX = dampExp(this.smSpineX, tSpineX, 16, stepDt);
    this.smSpineY = dampExp(this.smSpineY, tSpineY, 15, stepDt);
    this.smSpineZ = dampExp(this.smSpineZ, tSpineZ, 16, stepDt);
    this.smNeckY = dampExp(this.smNeckY, tNeckY, 16, stepDt);
    this.smNeckZ = dampExp(this.smNeckZ, tNeckZ, 15, stepDt);
    this.smWingLF = dampExp(this.smWingLF, tWingLF, 22, stepDt);
    this.smWingLS = dampExp(this.smWingLS, tWingLS, 22, stepDt);
    this.smWingRF = dampExp(this.smWingRF, tWingRF, 22, stepDt);
    this.smWingRS = dampExp(this.smWingRS, tWingRS, 22, stepDt);
    this.smJaw = dampExp(this.smJaw, tJaw, 26, stepDt);
    this.smBrowL = dampExp(this.smBrowL, tBrowL, faceDamp, stepDt);
    this.smBrowR = dampExp(this.smBrowR, tBrowR, faceDamp, stepDt);
    this.smEyeMood = dampExp(this.smEyeMood, tEyeMood, 18, stepDt);
    this.smEyeScale = dampExp(this.smEyeScale, tEyeScale, 22, stepDt);
    this.smEyeLookX = dampExp(this.smEyeLookX, tEyeLookX, 16, stepDt);
    this.smEyeLookY = dampExp(this.smEyeLookY, tEyeLookY, 16, stepDt);
    this.smTailYaw = dampExp(this.smTailYaw, tTailYaw, 20, stepDt);
    this.smTailPitch = dampExp(this.smTailPitch, tTailPitch, 18, stepDt);

    // 写入骨骼：双翅、下喙、头巾飘带、双眉、弹性脊柱/双脚/尾羽/眨眼
    if (B.belly) {
      mov(B.belly, 0, bodyHopY, bodyOffZ);
    }
    poseWingsLR(B, this.smWingLF, this.smWingLS, this.smWingRF, this.smWingRS);
    if (B.jaw) rot(B.jaw, clamp(this.smJaw, 0, 0.44), 0, 0);

    // 头巾飘带随风力 + 移速 + 动作滞后猎猎飘动
    if (B.bandTail) {
      const windPush = -sim.wind * worm.facing * 0.30;
      const moveDrag = groundSpeed * 0.08;
      rot(
        B.bandTail,
        0.18 + moveDrag + Math.sin(time * 5.8 + this.life.seed) * 0.18 + windPush,
        Math.cos(time * 4.2 + this.life.seed) * 0.14 - this.smSpineY * 0.35,
        0,
      );
    }

    this.rig.browL.rotation.z = this.smBrowL;
    this.rig.browR.rotation.z = this.smBrowR;
    this.rig.syncFace();

    // 施加 GPU 弹性骨骼（脊柱弯曲 + 头部刚性锁步 + 独立双脚迈步 + 翘尾 + 眨眼微表情 + 平滑受击闪白）
    this.rig.applyElasticPose({
      spineX: this.smSpineX,
      spineY: this.smSpineY,
      spineZ: this.smSpineZ,
      neckShiftY: this.smNeckY,
      neckShiftZ: this.smNeckZ,
      footL,
      footR,
      tailYaw: this.smTailYaw,
      tailPitch: this.smTailPitch,
      blink: tEyeBlink,
      eyeMood: this.smEyeMood,
      eyeScale: this.smEyeScale,
      eyeLookX: this.smEyeLookX,
      eyeLookY: this.smEyeLookY,
      flash: flashVal,
    });

    const sz = sx;
    const finalYaw = yaw + emoteYawAdd + extraYaw + weaponTwistYaw;
    if (worldTumbleZ !== null) {
      this.rig.turnGroup.rotation.order = 'ZYX';
      this.rig.turnGroup.rotation.set(0, finalYaw, worldTumbleZ);
    } else {
      this.rig.turnGroup.rotation.order = 'YXZ';
      this.rig.turnGroup.rotation.set(this.smPitch, finalYaw, this.smRoll);
    }
    this.rig.turnGroup.scale.set(sx, sy, sz);

    // ---------------------------------------------------------------- 6.5 前导翼 1:1 实时锁死手持武器（0 悬空 + 朝左/右全精准！）
    if (hasHandWeapon && holdWeapon) {
      const eq = this.equipSpring.step(1, stepDt);
      const wSpec = WEAPON_BATTLE_SPEC[holdWeapon] ?? WEAPON_BATTLE_SPEC.bazooka;
      const aimTrack =
        holdWeapon === 'dynamite' ||
        holdWeapon === 'airstrike' ||
        holdWeapon === 'sheep' ||
        holdWeapon === 'girder' ||
        holdWeapon === 'teleport' ||
        holdWeapon === 'parachute' ||
        holdWeapon === 'drill'
          ? worm.aim * 0.22
          : isThrownWeapon(holdWeapon)
            ? worm.aim * 0.55
            : holdWeapon === 'blowtorch'
              ? clamp(worm.aim, -0.55, 0.65)
              : worm.aim;
      const totalPitch = aimTrack + extraPitch;

      const leadWing = worm.facing > 0 ? B.wingL : B.wingR;
      const leadGrip = worm.facing > 0 ? this.rig.wingGripL : this.rig.wingGripR;
      const leadSgn = worm.facing > 0 ? 1 : -1;
      if (leadWing && leadGrip) {
        const pitchClamped = clamp(totalPitch, -0.92, 1.15);
        const airBob = !worm.grounded ? Math.sin(time * 26) * 0.10 : 0;
        const walkSwing = isWalkingNow ? Math.sin(this.walkPhase) * 0.08 : 0;
        const drillVib = isDrilling || isPneumatic ? Math.sin(time * 54) * 0.16 : 0;
        const roll = leadSgn * (0.17 + Math.max(0, pitchClamped) * 0.10);
        const drop = 0.23 - pitchClamped * wSpec.wingPitchScale + recoilBack * 2 + airBob + walkSwing + drillVib;
        leadWing.rotation.set(heldWingPitch(leadGrip.position, roll, drop), 0, roll);
      }

      const jitter = ch > 0.78 ? Math.sin(time * 58) * 0.010 : 0;
      if (leadGrip) {
        leadGrip.getWorldPosition(this._gripPos);
        this.rig.root.worldToLocal(this._gripPos);
        // 大幅动作由翅膀带动。挂件只保留小幅贴合偏移，避免手和道具分离。
        this.rig.aimPivot.position.set(
          this._gripPos.x + worm.facing * (wSpec.fwd * 0.5 + clamp(recoilBack, -0.018, 0.018)) + jitter,
          this._gripPos.y + wSpec.up * 0.5,
          this._gripPos.z + clamp(wSpec.outZ, -0.016, 0.016),
        );
      } else {
        this.rig.aimPivot.position.set(
          worm.facing * (0.24 + wSpec.fwd + recoilBack) + jitter,
          0.28 + wSpec.up,
          -0.14 + wSpec.outZ,
        );
      }
      this.rig.aimPivot.scale.setScalar(wSpec.scale * Math.max(0.2, eq));

      // 修复朝左瞄准俯仰反向 Bug：XYZ 欧拉顺序下 Ry(π)*Rz(+totalPitch) 将 +X 精准映射到 (-cos, +sin, 0) 且武器 100% 朝上不倒置！
      if (worm.facing > 0) {
        this.rig.aimPivot.rotation.set(0, swingYaw, totalPitch);
      } else {
        this.rig.aimPivot.rotation.set(0, Math.PI - swingYaw, totalPitch);
      }
    }

    // ---------------------------------------------------------------- 7. 3D 降落伞风篷 + 回合防迷路大型跳动定位箭头
    if (isParachute) {
      this.parachuteOpenScale = Math.min(1, this.parachuteOpenScale + stepDt * 7.5);
      this.parachuteMesh.visible = true;
      const sc = 0.25 + 0.75 * this.parachuteOpenScale;
      const swayZ = -(Math.sin(time * 3.4 + this.life.seed) * 0.16 - clamp(worm.vx * 0.055, -0.24, 0.24));
      this.parachuteMesh.position.set(0, isGoose ? 0.68 : 0.56, 0);
      this.parachuteMesh.rotation.set(0, Math.sin(time * 1.6 + this.life.seed) * 0.18, swayZ);
      this.parachuteMesh.scale.set(sc * 1.04, sc, sc * 1.04);
    } else {
      this.parachuteOpenScale = 0;
      this.parachuteMesh.visible = false;
    }

    const wantArrow = locatePulse && !isParachute ? 1 : 0;
    this.arrowScale = dampExp(this.arrowScale, wantArrow, 14, stepDt);
    if (this.arrowScale > 0.02) {
      this.rig.arrowMarker.visible = true;
      const baseY = this.arrowBaseY || (isGoose ? (worm.isBoss ? 1.48 : 1.32) : 1.16);
      const bob = Math.abs(Math.sin(time * 7.5)) * 0.42;
      const pulse = 1.62 + 0.14 * Math.sin(time * 9.5);
      this.rig.arrowMarker.position.set(0, baseY + 0.46 + bob, 0.14);
      this.rig.arrowMarker.rotation.set(0, time * 3.2, 0);
      this.rig.arrowMarker.scale.setScalar(this.arrowScale * pulse);
    } else {
      this.rig.arrowMarker.visible = false;
    }
  }

  dispose(): void {
    this.rig.dispose();
    this.root.parent?.remove(this.root);
  }
}

// ================================================================ 3D 实物瞄准辅助系统（小鸟拉弓皮筋 + 点地行动光圈 + 风偏轨迹珠）

const ARC_BEAD_COUNT = 42;
const PROTRACTOR_TICKS = 14;
const BAT_TICK_COUNT = 5;
const STRIKE_RING_COUNT = 4;
const TAP_RING_SEGS = 24;
const SLING_BAND_SEGS = 16;

export class AimGuide {
  root: THREE.Group;

  // 全程风偏流光圆球轨迹珠（内核高光球 + 外圈 Supercell 黑墨描边球壳 = 2 draw calls，晴空白云绿草下均百倍清晰！）
  private beadsMesh: THREE.InstancedMesh;
  private beadOutlineMesh: THREE.InstancedMesh;
  private beadMat: THREE.MeshBasicMaterial;
  private beadOutlineMat: THREE.MeshBasicMaterial;
  // 炮手脚边实时发光仰角量角器扇弧（单 InstancedMesh = 1 draw call）
  private protractorMesh: THREE.InstancedMesh;
  private protractorMat: THREE.MeshBasicMaterial;
  private reticleMesh: THREE.Mesh;

  // 点地翻滚（tap）3D 贴地行动光圈 + 目标落点标（单 InstancedMesh = 1 draw call）
  private tapRingMesh: THREE.InstancedMesh;
  private tapRingMat: THREE.MeshBasicMaterial;

  // 愤怒小鸟式 3D 双股拉弓皮筋 + 皮兜 + 起点取消环（单 InstancedMesh = 1 draw call）
  private slingBandMesh: THREE.InstancedMesh;
  private slingBandMat: THREE.MeshBasicMaterial;

  // 棒球棍挥击仰角扇标
  private batGroup: THREE.Group;
  private batTicksMesh: THREE.InstancedMesh;
  private batArrowMesh: THREE.Mesh;

  // 空袭地面立体信标光柱 + 轰炸来袭方向立体箭头
  private strikeGroup: THREE.Group;
  private strikeRingsMesh: THREE.InstancedMesh;
  private strikeDirArrowMesh: THREE.Mesh;
  private strikeLamp: THREE.Mesh;

  // 忍者钩绳实时 3D 缆绳 + 岩壁抓钩、工程钢梁半透明绿/红放置虚影、空间传送光柱
  private ropeLineMesh: THREE.Mesh;
  private ropeHookMesh: THREE.Mesh;
  private girderGhostMesh: THREE.Mesh;
  private girderGhostMat: THREE.MeshBasicMaterial;
  private teleportBeamMesh: THREE.Mesh;
  private teleportBeamMat: THREE.MeshBasicMaterial;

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

    const vertexGlowMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      toneMapped: false,
      depthTest: false,
      depthWrite: false,
    });
    const brassGlow = glow(0xf8cf58, 1.55);
    this.disposables.push(vertexGlowMat, brassGlow);

    // 1. 42 颗圆润高饱和发光风偏抛射圆球珠 + BackSide 漫画黑墨描边球壳（detail=1 省 20,160 面且远看完全圆润！）
    const beadGeo = new THREE.BoxGeometry(1, 1, 1);
    const sphereBeadGeo = new THREE.IcosahedronGeometry(0.56, 1);
    this.beadOutlineMat = new THREE.MeshBasicMaterial({
      color: 0x0b1630,
      side: THREE.BackSide,
      transparent: true,
      opacity: 0.56,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.beadOutlineMesh = new THREE.InstancedMesh(sphereBeadGeo, this.beadOutlineMat, ARC_BEAD_COUNT);
    this.beadOutlineMesh.count = 0;
    this.beadOutlineMesh.visible = false;
    this.beadOutlineMesh.frustumCulled = false;
    this.beadOutlineMesh.renderOrder = 21;

    this.beadMat = new THREE.MeshBasicMaterial({
      color: 0xffd428,
      transparent: true,
      opacity: 0.96,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.beadsMesh = new THREE.InstancedMesh(sphereBeadGeo, this.beadMat, ARC_BEAD_COUNT);
    this.beadsMesh.count = 0;
    this.beadsMesh.visible = false;
    this.beadsMesh.frustumCulled = false;
    this.beadsMesh.renderOrder = 22;

    // 1b. 角色旁发光仰角量角器扇弧（还原 B5 仰角扇标细节！）
    this.protractorMat = new THREE.MeshBasicMaterial({
      color: 0xffe44d,
      transparent: true,
      opacity: 0.85,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.protractorMesh = new THREE.InstancedMesh(beadGeo, this.protractorMat, PROTRACTOR_TICKS);
    this.protractorMesh.count = 0;
    this.protractorMesh.visible = false;
    this.protractorMesh.frustumCulled = false;
    this.protractorMesh.renderOrder = 20;

    this.disposables.push(beadGeo, sphereBeadGeo, this.beadMat, this.beadOutlineMat, this.protractorMat);
    this.root.add(this.beadOutlineMesh, this.beadsMesh, this.protractorMesh);

    // 2. 点地翻滚（tap）贴地 3D 行动光圈（单 InstancedMesh）
    this.tapRingMat = new THREE.MeshBasicMaterial({
      color: 0x76f79e,
      transparent: true,
      opacity: 0.86,
      toneMapped: false,
      depthWrite: false,
    });
    this.tapRingMesh = new THREE.InstancedMesh(beadGeo, this.tapRingMat, TAP_RING_SEGS);
    this.tapRingMesh.count = 0;
    this.tapRingMesh.visible = false;
    this.tapRingMesh.frustumCulled = false;
    this.tapRingMesh.renderOrder = 13;
    this.disposables.push(this.tapRingMat);
    this.root.add(this.tapRingMesh);

    // 3. 愤怒小鸟式 3D 双股弹性拉弓皮筋与起点环（单 InstancedMesh）
    this.slingBandMat = new THREE.MeshBasicMaterial({
      color: 0xffc857,
      toneMapped: false,
    });
    this.slingBandMesh = new THREE.InstancedMesh(beadGeo, this.slingBandMat, SLING_BAND_SEGS);
    this.slingBandMesh.count = 0;
    this.slingBandMesh.visible = false;
    this.slingBandMesh.frustumCulled = false;
    this.slingBandMesh.renderOrder = 16;
    this.disposables.push(this.slingBandMat);
    this.root.add(this.slingBandMesh);

    // 4. 前方高对比深边立体黄铜十字准星方框（任何亮背景下皆清晰锁敌）
    const rDist = 0.22;
    const bL = new THREE.BoxGeometry(0.19, 0.085, 0.04).translate(-rDist, 0, -0.02);
    const bR = new THREE.BoxGeometry(0.19, 0.085, 0.04).translate(rDist, 0, -0.02);
    const bU = new THREE.BoxGeometry(0.085, 0.19, 0.04).translate(0, rDist, -0.02);
    const bD = new THREE.BoxGeometry(0.085, 0.19, 0.04).translate(0, -rDist, -0.02);
    const bCore = new THREE.BoxGeometry(0.10, 0.10, 0.04).translate(0, 0, -0.02);
    const gL = new THREE.BoxGeometry(0.15, 0.05, 0.055).translate(-rDist, 0, 0);
    const gR = new THREE.BoxGeometry(0.15, 0.05, 0.055).translate(rDist, 0, 0);
    const gU = new THREE.BoxGeometry(0.05, 0.15, 0.055).translate(0, rDist, 0);
    const gD = new THREE.BoxGeometry(0.05, 0.15, 0.055).translate(0, -rDist, 0);
    const gCore = new THREE.BoxGeometry(0.06, 0.06, 0.055);
    const reticleGeo = mergeGlowParts([
      { geo: bL, color: 0x1c0f08, intensity: 0.3 },
      { geo: bR, color: 0x1c0f08, intensity: 0.3 },
      { geo: bU, color: 0x1c0f08, intensity: 0.3 },
      { geo: bD, color: 0x1c0f08, intensity: 0.3 },
      { geo: bCore, color: 0x1c0f08, intensity: 0.3 },
      { geo: gL, color: 0xffe066, intensity: 1.45 },
      { geo: gR, color: 0xffe066, intensity: 1.45 },
      { geo: gU, color: 0xffe066, intensity: 1.45 },
      { geo: gD, color: 0xffe066, intensity: 1.45 },
      { geo: gCore, color: 0xff4630, intensity: 1.75 },
    ]);
    for (const g of [bL, bR, bU, bD, bCore, gL, gR, gU, gD, gCore]) g.dispose();
    this.disposables.push(reticleGeo);

    this.reticleMesh = new THREE.Mesh(reticleGeo, vertexGlowMat);
    this.reticleMesh.visible = false;
    this.reticleMesh.renderOrder = 15;
    this.root.add(this.reticleMesh);

    // 5. 棒球棍挥击仰角扇标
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
    headGeo.translate(0.2, 0, 0);
    const batArrowGeo = mergeGlowParts([
      { geo: shaftGeo, color: 0xf8cf58, intensity: 1.55 },
      { geo: headGeo, color: 0xff5238, intensity: 1.8 },
    ]);
    shaftGeo.dispose();
    headGeo.dispose();
    this.disposables.push(batArrowGeo);

    this.batArrowMesh = new THREE.Mesh(batArrowGeo, vertexGlowMat);
    this.batGroup.add(this.batArrowMesh);
    this.root.add(this.batGroup);

    // 6. 空袭立体信标底座 + 高空信标光柱
    this.strikeGroup = new THREE.Group();
    this.strikeGroup.visible = false;

    const padGeo = new THREE.BoxGeometry(0.68, 0.09, 0.68);
    const padMat = new THREE.MeshStandardMaterial({
      color: 0xdba83e,
      roughness: 0.25,
      metalness: 0.85,
    });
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
    sBodyGeo.dispose();
    sTipGeo.dispose();
    sFinGeo.dispose();

    this.strikeDirArrowMesh = new THREE.Mesh(strikeArrowGeo, vertexGlowMat);

    this.disposables.push(padGeo, padMat, lampGeo, lampMat, beamGeo, beamMat, ringGeo, ringMat, strikeArrowGeo);
    this.strikeGroup.add(padMesh, this.strikeLamp, beamMesh, this.strikeRingsMesh, this.strikeDirArrowMesh);
    this.root.add(this.strikeGroup);

    // 7. 忍者钩绳实时缆绳 + 岩壁抓钩（任意角色摆荡期间可见）
    const ropeLineGeo = new THREE.BoxGeometry(1, 0.068, 0.068);
    const ropeLineMat = glow(0xffe074, 1.35);
    this.ropeLineMesh = new THREE.Mesh(ropeLineGeo, ropeLineMat);
    this.ropeLineMesh.visible = false;
    this.ropeLineMesh.renderOrder = 22;

    const ropeHookGeo = new THREE.OctahedronGeometry(0.16, 0);
    const ropeHookMat = glow(0xfff099, 1.8);
    this.ropeHookMesh = new THREE.Mesh(ropeHookGeo, ropeHookMat);
    this.ropeHookMesh.visible = false;
    this.ropeHookMesh.renderOrder = 23;

    // 8. 工程钢梁半透明绿/红放置虚影
    const girderGeo = new THREE.BoxGeometry(1, 1, 1);
    this.girderGhostMat = new THREE.MeshBasicMaterial({
      color: 0x46f588,
      transparent: true,
      opacity: 0.56,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.girderGhostMesh = new THREE.Mesh(girderGeo, this.girderGhostMat);
    this.girderGhostMesh.visible = false;
    this.girderGhostMesh.renderOrder = 22;

    // 9. 空间传送量子落点光柱
    const tpGeo = new THREE.CylinderGeometry(0.36, 0.44, 2.2, 12, 1, true);
    this.teleportBeamMat = new THREE.MeshBasicMaterial({
      color: 0x52f5ff,
      transparent: true,
      opacity: 0.44,
      side: THREE.DoubleSide,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.teleportBeamMesh = new THREE.Mesh(tpGeo, this.teleportBeamMat);
    this.teleportBeamMesh.visible = false;
    this.teleportBeamMesh.renderOrder = 22;

    this.disposables.push(
      ropeLineGeo,
      ropeLineMat,
      ropeHookGeo,
      ropeHookMat,
      girderGeo,
      this.girderGhostMat,
      tpGeo,
      this.teleportBeamMat,
    );
    this.root.add(this.ropeLineMesh, this.ropeHookMesh, this.girderGhostMesh, this.teleportBeamMesh);
  }

  private hideAll(): void {
    this.beadsMesh.visible = false;
    this.beadsMesh.count = 0;
    this.beadOutlineMesh.visible = false;
    this.beadOutlineMesh.count = 0;
    this.protractorMesh.visible = false;
    this.protractorMesh.count = 0;
    this.tapRingMesh.visible = false;
    this.tapRingMesh.count = 0;
    this.slingBandMesh.visible = false;
    this.slingBandMesh.count = 0;
    this.reticleMesh.visible = false;
    this.batGroup.visible = false;
    this.strikeGroup.visible = false;
    this.ropeLineMesh.visible = false;
    this.ropeHookMesh.visible = false;
    this.girderGhostMesh.visible = false;
    this.teleportBeamMesh.visible = false;
  }

  private syncTapGroundRing(sim: Sim, w: Worm, time: number): void {
    if (
      sim.moveStyle !== 'tap' ||
      w.jetpack ||
      sim.weapon === 'airstrike' ||
      sim.charging
    ) {
      return;
    }

    let idx = 0;
    // 1) 脚下灵动翠绿行动光环（全岛不限距，不再画死板距离围栏）
    const footSegs = 12;
    const footR = 0.52 * (w.bodyScale || 1);
    for (let i = 0; i < footSegs && idx < TAP_RING_SEGS; i++) {
      const ang = (i / footSegs) * Math.PI * 2 + time * 1.4;
      const rx = w.x + Math.cos(ang) * footR;
      const rz = Math.sin(ang) * 0.44;
      this._pos.set(rx, w.y + 0.06, rz);
      this._euler.set(0, -ang, 0);
      this._quat.setFromEuler(this._euler);
      this._scl.set(0.14, 0.045, 0.065);
      this._m4.compose(this._pos, this._quat, this._scl);
      this.tapRingMesh.setMatrixAt(idx++, this._m4);
    }

    // 2) 若玩家已点击目标点正在狂奔，在目标地面立起醒目的 3D 脉冲导航落点光环！
    if (w.moveGoalX !== null) {
      const gy = Math.max(sim.waterY + 0.08, sim.terrain.surfaceY(w.moveGoalX));
      const pulse = 0.34 + 0.08 * Math.sin(time * 10);
      for (let k = 0; k < 8 && idx < TAP_RING_SEGS; k++) {
        const ka = (k / 8) * Math.PI * 2 - time * 2.8;
        this._pos.set(w.moveGoalX + Math.cos(ka) * pulse, gy + 0.11, Math.sin(ka) * pulse * 0.72);
        this._euler.set(0, -ka, 0);
        this._quat.setFromEuler(this._euler);
        this._scl.set(0.14, 0.065, 0.08);
        this._m4.compose(this._pos, this._quat, this._scl);
        this.tapRingMesh.setMatrixAt(idx++, this._m4);
      }
      // 中央悬浮落点信标棱柱
      if (idx < TAP_RING_SEGS) {
        this._pos.set(w.moveGoalX, gy + 0.34 + Math.sin(time * 9) * 0.06, 0);
        this._euler.set(0, time * 3.2, Math.PI / 4);
        this._quat.setFromEuler(this._euler);
        this._scl.set(0.15, 0.15, 0.15);
        this._m4.compose(this._pos, this._quat, this._scl);
        this.tapRingMesh.setMatrixAt(idx++, this._m4);
      }
    }

    this.tapRingMat.color.setRGB(0.52, 1.36, 0.82);
    this.tapRingMesh.count = idx;
    this.tapRingMesh.visible = idx > 0;
    this.tapRingMesh.instanceMatrix.needsUpdate = true;
  }

  private syncSlingBands(
    w: Worm,
    time: number,
    sling: SlingPullVisual | undefined,
    isLeap: boolean
  ): void {
    if (!sling || !sling.active) return;

    const anchorX = w.x;
    const anchorY = w.y + 0.48;
    const pouchX = anchorX + sling.pullWorldDx;
    const pouchY = anchorY + sling.pullWorldDy;
    let idx = 0;

    // 起点取消判定环（6 段小块围绕角色，拖回环内变灰红提示「松手取消发射」）
    const ringR = 0.56;
    for (let i = 0; i < 6 && idx < SLING_BAND_SEGS; i++) {
      const a = (i / 6) * Math.PI * 2 + time * 1.8;
      this._pos.set(anchorX + Math.cos(a) * ringR, anchorY + Math.sin(a) * ringR, 0.28);
      this._euler.set(0, 0, a + Math.PI / 2);
      this._quat.setFromEuler(this._euler);
      this._scl.set(0.16, 0.045, 0.045);
      this._m4.compose(this._pos, this._quat, this._scl);
      this.slingBandMesh.setMatrixAt(idx++, this._m4);
    }

    if (!sling.cancel) {
      // 前后双股紧绷弹弓皮筋（z = -0.16 与 z = +0.22 形成立体弹弓叉）
      const bandAng = Math.atan2(pouchY - anchorY, pouchX - anchorX);
      const bandLen = Math.max(0.2, Math.hypot(pouchX - anchorX, pouchY - anchorY));
      this._euler.set(0, 0, bandAng);
      this._quat.setFromEuler(this._euler);
      const segsPerFork = 4;
      for (const fz of [-0.15, 0.24]) {
        for (let s = 0; s < segsPerFork && idx < SLING_BAND_SEGS; s++) {
          const t = (s + 0.5) / segsPerFork;
          this._pos.set(
            anchorX + (pouchX - anchorX) * t,
            anchorY + (pouchY - anchorY) * t,
            fz * (1 - t * 0.7)
          );
          const thick = 0.068 - 0.022 * sling.pullRatio;
          this._scl.set((bandLen / segsPerFork) * 0.92, thick, thick);
          this._m4.compose(this._pos, this._quat, this._scl);
          this.slingBandMesh.setMatrixAt(idx++, this._m4);
        }
      }

      // 末端弹弓皮兜块
      if (idx < SLING_BAND_SEGS) {
        this._pos.set(pouchX, pouchY, 0.06);
        this._scl.set(0.18, 0.18, 0.22);
        this._m4.compose(this._pos, this._quat, this._scl);
        this.slingBandMesh.setMatrixAt(idx++, this._m4);
      }
    }

    if (sling.cancel) {
      this.slingBandMat.color.setRGB(1.15, 0.45, 0.42);
    } else if (isLeap) {
      this.slingBandMat.color.setRGB(0.45, 1.35, 1.55);
    } else {
      this.slingBandMat.color.setRGB(1.5, 1.12 - 0.42 * sling.pullRatio, 0.38);
    }

    this.slingBandMesh.count = idx;
    this.slingBandMesh.visible = true;
    this.slingBandMesh.instanceMatrix.needsUpdate = true;
  }

  sync(sim: Sim, time: number, sling?: SlingPullVisual, canShowGuide?: boolean, fullArcAllowed = false): void {
    this.hideAll();

    // 0. 忍者钩绳 3D 缆绳与岩壁抓钩：任意存活角色摆荡期间全程渲染（包括撤离期与对手回合！）
    const ropedWorm = sim.worms.find(item => item.alive && item.rope?.active);
    if (ropedWorm && ropedWorm.rope) {
      const x0 = ropedWorm.x;
      const y0 = ropedWorm.y + 0.48;
      const x1 = ropedWorm.rope.ax;
      const y1 = ropedWorm.rope.ay;
      const dx = x1 - x0;
      const dy = y1 - y0;
      const len = Math.max(0.15, Math.hypot(dx, dy));
      this.ropeLineMesh.visible = true;
      this.ropeLineMesh.position.set((x0 + x1) * 0.5, (y0 + y1) * 0.5, 0.24);
      this.ropeLineMesh.rotation.set(0, 0, Math.atan2(dy, dx));
      this.ropeLineMesh.scale.set(len, 1, 1);

      this.ropeHookMesh.visible = true;
      this.ropeHookMesh.position.set(x1, y1, 0.28);
      this.ropeHookMesh.rotation.set(time * 2.4, time * 3.1, 0);
    }

    const w = sim.activeWorm;
    const humanControllable =
      canShowGuide ?? (sim.mode === 'hotseat' || (sim.mode === 'ai' && sim.activeTeam === 0));
    if (sim.phase !== 'turn' || !w || !w.alive || !humanControllable) {
      return;
    }

    // 点地翻滚贴地行动圈
    this.syncTapGroundRing(sim, w, time);

    const isLeap =
      sim.moveStyle === 'sling' && sim.slingLeapArmed && sim.slingLeapsLeft > 0;
    this.syncSlingBands(w, time, sling, isLeap);

    if (sling?.active && sling.cancel) {
      return;
    }

    const weapon = sim.weapon;
    const spec = WEAPONS[weapon];
    const dirX = w.facing * Math.cos(w.aim);
    const dirY = Math.sin(w.aim);
    const originX = w.x + w.facing * 0.18;
    const originY = w.y + 0.44;

    // 0. 拉弓弹射自身飞跃模式：显示亮青色角色弹射落点弧线珠！
    if (isLeap) {
      const ch = sim.charging ? Math.max(0.16, sim.charge) : 0.58;
      const pts = sim.previewArc(ch, ARC_BEAD_COUNT, 0.062);
      const n = Math.min(ARC_BEAD_COUNT, pts.length);
      this._quat.identity();
      for (let i = 0; i < n; i++) {
        const pt = pts[i];
        const tFrac = i / Math.max(1, n - 1);
        const sz = 0.125 * (1 - tFrac * 0.35) * (1 + 0.1 * Math.sin(time * 8 - i * 0.6));
        this._pos.set(pt.x, pt.y, 0.24);
        this._scl.setScalar(sz);
        this._m4.compose(this._pos, this._quat, this._scl);
        this.beadsMesh.setMatrixAt(i, this._m4);
      }
      if (n > 0) {
        this.beadsMesh.count = n;
        this.beadsMesh.visible = true;
        this.beadsMesh.instanceMatrix.needsUpdate = true;
        this.beadMat.color.setRGB(0.45, 1.38, 1.58);
      }
      return;
    }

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
        const offset = (i - 2) * 0.2;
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

    // 根据当前相机视距自适应放大轨迹珠与准星，确保远景总览（z=54）拉弓时同样清晰锐利！
    const camScale = Math.max(1.0, Math.min(2.15, camera.position.z / 25.0));

    // 3. 双管猎枪：直线准星珠 + 远距落点准星方框
    if (weapon === 'shotgun') {
      const hit = sim.terrain.raycast(originX, originY, dirX, dirY, 14.0);
      const span = Math.max(1.2, Math.min(13.5, hit.hit ? hit.dist : 11.0));
      const activelyAiming = !!(sling?.active || sim.charging);
      const count = activelyAiming ? ARC_BEAD_COUNT : 8;
      this._quat.identity();
      for (let i = 0; i < count; i++) {
        const d = 0.65 + ((span - 0.75) * i) / Math.max(1, count - 1);
        const sz = (activelyAiming ? 0.105 * (1 - (i / count) * 0.28) : 0.075) * camScale;
        this._pos.set(originX + dirX * d, originY + dirY * d, 0.24);
        this._scl.setScalar(sz);
        this._m4.compose(this._pos, this._quat, this._scl);
        this.beadsMesh.setMatrixAt(i, this._m4);
      }
      this.beadsMesh.count = count;
      this.beadsMesh.visible = true;
      this.beadsMesh.instanceMatrix.needsUpdate = true;
      this.beadMat.color.setRGB(1.42, 1.18, 0.58);

      this.reticleMesh.visible = true;
      const retSpan = activelyAiming ? span : Math.min(span, 2.2);
      this.reticleMesh.position.set(originX + dirX * retSpan, originY + dirY * retSpan, 0.28);
      this.reticleMesh.rotation.z = 0;
      this.reticleMesh.scale.setScalar((activelyAiming ? 1.05 : 0.72) * camScale);
      return;
    }

    // 4. 抛射蓄力武器（bazooka / grenade / banana）：百战天虫经典准星与前段方向导引珠（保留风偏与力度条预判乐趣！）
    if (spec.charge) {
      this.protractorMesh.count = 0;
      this.protractorMesh.visible = false;

      // 实验室拉弓模式 或 PVE 开启「风偏瞄准仪 (IAA)」时展开 42 球全程风偏落点预测；经典/联机默认展示前段短虚线！
      if ((sling?.active && !sling.cancel) || fullArcAllowed) {
        const ch = sim.charging ? Math.max(0.1, sim.charge) : 0.62;
        const fullArc = sim.previewFullArc(ch, 5.4, 0.04);
        const rawPts = fullArc.pts;
        if (rawPts.length >= 2) {
          const cumLen = new Float32Array(rawPts.length);
          let totalLen = 0;
          for (let i = 1; i < rawPts.length; i++) {
            totalLen += Math.hypot(rawPts[i].x - rawPts[i - 1].x, rawPts[i].y - rawPts[i - 1].y);
            cumLen[i] = totalLen;
          }
          const spacing = Math.max(0.42, totalLen / ARC_BEAD_COUNT);
          const count = Math.max(4, Math.min(ARC_BEAD_COUNT, Math.floor(totalLen / spacing)));
          const flowPhase = (time * 3.4) % 1;
          this._quat.identity();
          let segIdx = 0;
          let outIdx = 0;
          for (let i = 0; i < count; i++) {
            const targetDist = Math.min(totalLen * 0.985, (i + flowPhase * 0.85) * (totalLen / count));
            while (segIdx + 1 < rawPts.length - 1 && cumLen[segIdx + 1] < targetDist) segIdx++;
            const d0 = cumLen[segIdx];
            const d1 = Math.max(d0 + 1e-4, cumLen[segIdx + 1] ?? d0 + 1);
            const u = Math.max(0, Math.min(1, (targetDist - d0) / (d1 - d0)));
            const p0 = rawPts[segIdx];
            const p1 = rawPts[Math.min(rawPts.length - 1, segIdx + 1)];
            const bx = p0.x + (p1.x - p0.x) * u;
            const by = p0.y + (p1.y - p0.y) * u;
            const sz = (0.18 - (i / Math.max(1, count - 1)) * 0.06) * camScale;
            this._pos.set(bx, by, 0.36);
            this._scl.setScalar(sz);
            this._m4.compose(this._pos, this._quat, this._scl);
            this.beadsMesh.setMatrixAt(outIdx, this._m4);
            this._scl.setScalar(sz * 1.18);
            this._m4.compose(this._pos, this._quat, this._scl);
            this.beadOutlineMesh.setMatrixAt(outIdx, this._m4);
            outIdx++;
          }
          this.beadsMesh.count = outIdx;
          this.beadsMesh.visible = outIdx > 0;
          this.beadsMesh.instanceMatrix.needsUpdate = true;
          this.beadOutlineMesh.count = outIdx;
          this.beadOutlineMesh.visible = outIdx > 0;
          this.beadOutlineMesh.instanceMatrix.needsUpdate = true;
          this.beadMat.color.setHex(0xffdf40);
        }
        return;
      }

      // 经典百战天虫常驻准星导引线：前段发射方向珠 + 蓄力时由绿→黄→红炽热膨胀反馈！
      const chargingNow = sim.charging;
      const previewPow = chargingNow ? Math.max(0.06, sim.charge) : 0.42;
      const sightBeads = chargingNow ? Math.max(6, Math.round(6 + previewPow * 9)) : 7;
      const sightDt = chargingNow ? 0.018 + previewPow * 0.022 : 0.024;
      const shortPts = sim.previewArc(previewPow, sightBeads, sightDt);
      this._quat.identity();
      let outIdx = 0;
      for (let i = 1; i < shortPts.length; i++) {
        const pt = shortPts[i];
        const tFrac = i / Math.max(1, shortPts.length - 1);
        const coneGrow = chargingNow ? (0.09 + tFrac * 0.11 * (0.4 + previewPow * 0.9)) : 0.115 - tFrac * 0.038;
        const sz = coneGrow * camScale;
        this._pos.set(pt.x, pt.y, 0.35);
        this._scl.setScalar(sz);
        this._m4.compose(this._pos, this._quat, this._scl);
        this.beadsMesh.setMatrixAt(outIdx, this._m4);

        this._scl.setScalar(sz * 1.2);
        this._m4.compose(this._pos, this._quat, this._scl);
        this.beadOutlineMesh.setMatrixAt(outIdx, this._m4);
        outIdx++;
      }
      this.beadsMesh.count = outIdx;
      this.beadsMesh.visible = outIdx > 0;
      this.beadsMesh.instanceMatrix.needsUpdate = true;
      this.beadOutlineMesh.count = outIdx;
      this.beadOutlineMesh.visible = outIdx > 0;
      this.beadOutlineMesh.instanceMatrix.needsUpdate = true;
      if (chargingNow) {
        const cCol = previewPow < 0.45 ? 0x62ff7a : previewPow < 0.8 ? 0xffe03b : 0xff4c28;
        this.beadMat.color.setHex(cCol);
      } else {
        this.beadMat.color.setHex(0x7ef2ff);
      }

      const tip = shortPts.length > 0 ? shortPts[shortPts.length - 1] : { x: originX + dirX * 2.2, y: originY + dirY * 2.2 };
      this.reticleMesh.visible = true;
      this.reticleMesh.renderOrder = 23;
      this.reticleMesh.position.set(tip.x, tip.y, 0.40);
      this.reticleMesh.rotation.z = chargingNow ? time * 3.2 : 0;
      this.reticleMesh.scale.setScalar((chargingNow ? 0.94 + previewPow * 0.28 : 0.84) * camScale);
      return;
    }

    // 4.5 工程钢梁：实时绿/红半透明 3D 钢梁放置虚影 + 中心准星
    if (weapon === 'girder') {
      const ok = sim.canPlaceCurrentGirder();
      const halfL = sim.girderHalfLen();
      const ang = sim.girderAngleRad();
      this.girderGhostMesh.visible = true;
      this.girderGhostMesh.position.set(sim.targetX, sim.targetY, 0.28);
      this.girderGhostMesh.rotation.set(0, 0, ang);
      this.girderGhostMesh.scale.set(halfL * 2, GIRDER_HALF_THICK * 2, 1.5);
      this.girderGhostMat.color.setHex(ok ? 0x46f588 : 0xff4438);
      this.girderGhostMat.opacity = ok ? 0.56 + 0.1 * Math.sin(time * 6) : 0.45 + 0.22 * Math.sin(time * 14);

      this.reticleMesh.visible = true;
      this.reticleMesh.renderOrder = 23;
      this.reticleMesh.position.set(sim.targetX, sim.targetY, 0.42);
      this.reticleMesh.rotation.z = ang;
      this.reticleMesh.scale.setScalar(0.85 * camScale);
      return;
    }

    // 4.6 空间传送器：量子落点光柱 + 合法性绿/红准星
    if (weapon === 'teleport') {
      const ok = sim.canTeleportCurrent();
      this.teleportBeamMesh.visible = true;
      this.teleportBeamMesh.position.set(sim.targetX, sim.targetY + 0.85, 0.26);
      this.teleportBeamMesh.rotation.y = time * 2.5;
      this.teleportBeamMat.color.setHex(ok ? 0x52f5ff : 0xff4438);
      this.teleportBeamMat.opacity = ok ? 0.42 + 0.12 * Math.sin(time * 7) : 0.48 + 0.2 * Math.sin(time * 14);

      this.reticleMesh.visible = true;
      this.reticleMesh.renderOrder = 23;
      this.reticleMesh.position.set(sim.targetX, sim.targetY + 0.15, 0.42);
      this.reticleMesh.rotation.z = ok ? time * 2.2 : Math.PI / 4;
      this.reticleMesh.scale.setScalar((0.92 + 0.1 * Math.sin(time * 8)) * camScale);
      return;
    }

    // 4.7 忍者钩绳（未挂绳时）：14.5m 射线探测预览 + 岩壁可勾点高亮准星
    if (weapon === 'rope' && !w.rope?.active) {
      const hit = sim.terrain.raycast(originX, originY, dirX, dirY, 14.5);
      const span = Math.max(1.2, hit.hit ? hit.dist : 14.5);
      const count = Math.min(18, Math.max(5, Math.floor(span / 0.85)));
      this._quat.identity();
      for (let i = 0; i < count; i++) {
        const d = 0.65 + ((span - 0.75) * i) / Math.max(1, count - 1);
        const sz = (hit.hit ? 0.115 : 0.085) * camScale;
        this._pos.set(originX + dirX * d, originY + dirY * d, 0.34);
        this._scl.setScalar(sz);
        this._m4.compose(this._pos, this._quat, this._scl);
        this.beadsMesh.setMatrixAt(i, this._m4);
        this._scl.setScalar(sz * 1.18);
        this._m4.compose(this._pos, this._quat, this._scl);
        this.beadOutlineMesh.setMatrixAt(i, this._m4);
      }
      this.beadsMesh.count = count;
      this.beadsMesh.visible = true;
      this.beadsMesh.instanceMatrix.needsUpdate = true;
      this.beadOutlineMesh.count = count;
      this.beadOutlineMesh.visible = true;
      this.beadOutlineMesh.instanceMatrix.needsUpdate = true;
      this.beadMat.color.setHex(hit.hit ? 0xffe44d : 0x76c2ff);

      this.reticleMesh.visible = true;
      this.reticleMesh.renderOrder = 23;
      this.reticleMesh.position.set(originX + dirX * span, originY + dirY * span, 0.40);
      this.reticleMesh.rotation.z = hit.hit ? time * 2.5 : Math.PI / 4;
      this.reticleMesh.scale.setScalar((hit.hit ? 1.04 : 0.68) * camScale);
      return;
    }

    // 4.8 垂直气锤钻地机：脚下亮黄竖井钻探导引珠
    if (weapon === 'drill') {
      const pts = sim.previewArc(1, 6, 0.05);
      this._quat.identity();
      let idx = 0;
      for (let i = 0; i < pts.length; i++) {
        const pt = pts[i];
        const sz = (0.14 - i * 0.014) * camScale;
        this._pos.set(pt.x, pt.y, 0.34);
        this._scl.setScalar(sz);
        this._m4.compose(this._pos, this._quat, this._scl);
        this.beadsMesh.setMatrixAt(idx, this._m4);
        this._scl.setScalar(sz * 1.18);
        this._m4.compose(this._pos, this._quat, this._scl);
        this.beadOutlineMesh.setMatrixAt(idx, this._m4);
        idx++;
      }
      this.beadsMesh.count = idx;
      this.beadsMesh.visible = idx > 0;
      this.beadsMesh.instanceMatrix.needsUpdate = true;
      this.beadOutlineMesh.count = idx;
      this.beadOutlineMesh.visible = idx > 0;
      this.beadOutlineMesh.instanceMatrix.needsUpdate = true;
      this.beadMat.color.setHex(0xffdf40);
      return;
    }

    // 5. 火焰升龙翅：向前上方弧线导引珠，展示穿顶挑飞轨迹
    if (weapon === 'firepunch') {
      const pts = sim.previewArc(1, 6, 0.05);
      this._quat.identity();
      let idx = 0;
      for (let i = 0; i < pts.length; i++) {
        const pt = pts[i];
        const sz = (0.145 - i * 0.014) * camScale;
        this._pos.set(pt.x, pt.y, 0.32);
        this._scl.setScalar(sz);
        this._m4.compose(this._pos, this._quat, this._scl);
        this.beadsMesh.setMatrixAt(idx, this._m4);
        this._scl.setScalar(sz * 1.18);
        this._m4.compose(this._pos, this._quat, this._scl);
        this.beadOutlineMesh.setMatrixAt(idx, this._m4);
        idx++;
      }
      this.beadsMesh.count = idx;
      this.beadsMesh.visible = idx > 0;
      this.beadsMesh.instanceMatrix.needsUpdate = true;
      this.beadOutlineMesh.count = idx;
      this.beadOutlineMesh.visible = idx > 0;
      this.beadOutlineMesh.instanceMatrix.needsUpdate = true;
      this.beadMat.color.setHex(0xff7c24);
      return;
    }

    // 6. 喷火钻地枪：青蓝色钻探方向珠链
    if (weapon === 'blowtorch') {
      const pts = sim.previewArc(1, 6, 0.05);
      this._quat.identity();
      let idx = 0;
      for (let i = 1; i < pts.length; i++) {
        const pt = pts[i];
        const sz = (0.135 - i * 0.012) * camScale;
        this._pos.set(pt.x, pt.y, 0.32);
        this._scl.setScalar(sz);
        this._m4.compose(this._pos, this._quat, this._scl);
        this.beadsMesh.setMatrixAt(idx, this._m4);
        this._scl.setScalar(sz * 1.18);
        this._m4.compose(this._pos, this._quat, this._scl);
        this.beadOutlineMesh.setMatrixAt(idx, this._m4);
        idx++;
      }
      this.beadsMesh.count = idx;
      this.beadsMesh.visible = idx > 0;
      this.beadsMesh.instanceMatrix.needsUpdate = true;
      this.beadOutlineMesh.count = idx;
      this.beadOutlineMesh.visible = idx > 0;
      this.beadOutlineMesh.instanceMatrix.needsUpdate = true;
      this.beadMat.color.setHex(0x52e4ff);
      return;
    }

    // 7. 雷管 / 暴走自爆鸡：在脚前放置点显示醒目定位准星框
    if (weapon === 'dynamite' || weapon === 'sheep') {
      this.reticleMesh.visible = true;
      this.reticleMesh.position.set(
        w.x + w.facing * (weapon === 'sheep' ? 0.72 : 0.45),
        w.y + 0.28,
        0.26
      );
      this.reticleMesh.rotation.z = weapon === 'sheep' ? 0 : Math.PI / 4;
      this.reticleMesh.scale.setScalar((0.76 + 0.1 * Math.sin(time * 7)) * camScale);
    }
  }

  dispose(): void {
    this.root.parent?.remove(this.root);
    for (const d of this.disposables) d.dispose();
  }
}
