// 《嘎嘎乱炸》PBR 鹅鸭双阵营程序化动作演员（WormActor）与愤怒小鸟拉弓 / 全岛点地信标瞄准辅助系统（AimGuide）
// 支持战术肥鸭肚滑扑翅、村霸大鹅伸长脖子哈气冲锋、BOSS 体型弹性缩放与油亮脆皮烤鸭受创釉面。
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { scene, camera } from '../engine/world';
import { resetPose, rot, mov, Spring, curve, type Bone } from '../actors/rig';
import { glow } from '../look/toon';
import { WEAPONS, type BirdKind, type SpeciesId, type WeaponId } from '../../core/worm/data';
import type { EmoteId } from '../../core/worm/cosmetics';
import type { Sim, Worm } from '../../core/worm/sim';
import { buildWormRig, WEAPON_BATTLE_SPEC, WORM_CELL, type WormRig } from './wormBody';
import { buildWeaponMesh } from './weapons3d';

const FLASH_WHITE = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });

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

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * 纯肩关节旋转驱动独立双翅（wingL / wingR）：
 * - flap > 0 向外上方展翅扑腾，sweep < 0 向前探出；
 * - 彻底废弃旧版 B.wings.scale.x 拉伸，肩球深嵌躯干内部，跳跃/翻滚/冲锋全程 0 脱节！
 */
function poseWings(B: Record<string, Bone>, flap: number, sweep: number, asym = 0): void {
  if (B.wingL && B.wingR) {
    const fL = Math.max(-0.16, Math.min(1.26, flap + asym));
    const fR = Math.max(-0.16, Math.min(1.26, flap - asym));
    rot(B.wingL, sweep, 0, fL);
    rot(B.wingR, sweep, 0, -fR);
  } else if (B.wings) {
    rot(B.wings, sweep * 0.65, 0, 0);
  }
}

// ================================================================ 四物种程序化动作演员

export class WormActor {
  root: THREE.Group;
  private rig: WormRig;
  private builtSpecies: SpeciesId;
  private builtBird: BirdKind;
  private builtBoss: boolean;
  private weaponCache = new Map<WeaponId, THREE.Group>();
  private shownWeapon: WeaponId | null = null;

  // 程序化动画弹簧与相位状态
  private yawSpring: Spring;
  private squashSpring = new Spring(0, 260, 16);
  private scaleSpring: Spring;
  private equipSpring = new Spring(1, 280, 18);
  private arrowScale = 0;
  private walkPhase = 0;
  private rollAngle = 0;
  private idleSeed: number;
  private wasGrounded = true;
  private lastVy = 0;
  private lastX: number;
  private lastHp: number;
  private lastSmashPct = 0;
  private slapTimer = 0;

  // 后空翻与被炸飞空中翻滚
  private backflipT = -1;
  private readonly backflipDur = 0.66;
  private tumbleAngle = 0;

  // 受击闪白与死亡消隐
  private flashT = 0;
  private sinkOffset = 0;

  // 攻击后坐力 / 挥棒计时 + 局内 3D 嘲讽表情动作
  private atkWeapon: WeaponId | null = null;
  private atkT = 99;
  private atkDur = 0.32;
  private emoteId: EmoteId | null = null;
  private emoteT = 0;
  private _gripPos = new THREE.Vector3();

  constructor(worm: Worm, species: SpeciesId = 'duck') {
    this.root = new THREE.Group();
    this.root.name = `actor_wrap_${worm.id}`;
    this.builtSpecies = species;
    this.builtBird = worm.bird;
    this.builtBoss = worm.isBoss;
    this.rig = buildWormRig(worm.team, worm.hat, {
      species,
      bird: worm.bird,
      slot: worm.slot,
      isBoss: worm.isBoss,
    });
    this.root.add(this.rig.root);
    this.root.position.set(worm.x, worm.y, 0);
    this.root.scale.setScalar(worm.bodyScale || 1);
    this.yawSpring = new Spring(worm.facing > 0 ? 0.88 : -0.88, 220, 20);
    this.scaleSpring = new Spring(worm.bodyScale || 1, 210, 18);
    this.idleSeed = worm.id * 1.73 + worm.slot * 0.91;
    this.lastX = worm.x;
    this.lastHp = worm.hp;
    this.lastSmashPct = worm.smashPct;
    scene.add(this.root);
  }

  /** 实时原地热切换角色鹅/鸭模型（无需重开对局） */
  private rebuildSpecies(worm: Worm, species: SpeciesId): void {
    this.builtSpecies = species;
    this.builtBird = worm.bird;
    this.builtBoss = worm.isBoss;
    this.shownWeapon = null;
    this.weaponCache.clear();
    this.rig.dispose();
    this.rig = buildWormRig(worm.team, worm.hat, {
      species,
      bird: worm.bird,
      slot: worm.slot,
      isBoss: worm.isBoss,
    });
    this.root.add(this.rig.root);
    this.rollAngle = 0;
    this.squashSpring.kick(2.5);
  }

  /** 触发开火 / 挥棒 / 投掷动作演出 */
  triggerAttack(weapon: WeaponId): void {
    this.atkWeapon = weapon;
    this.atkT = 0;
    this.atkDur = weapon === 'bat' ? 0.38 : weapon === 'dynamite' ? 0.3 : 0.28;
    this.squashSpring.kick(weapon === 'bat' ? 2.4 : -1.8);
  }

  /** 触发 360° 空中后空翻演出（兼容地面起翻与单键跳跃升空初段双击空翻） */
  triggerBackflip(): void {
    this.backflipT = 0;
    this.squashSpring.kick(3.2);
  }

  /** 触发局内 3D 角色嘲讽动作演出（墨镜大笑/撅臀摇尾/歪头问号/抱头抖动等，对手回合亦可随时播放！） */
  triggerEmote(emoteId: EmoteId): void {
    this.emoteId = emoteId;
    this.emoteT = 1.9;
    this.squashSpring.kick(emoteId === 'sweat' ? -2.2 : 3.2);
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
    if (
      sim.species !== this.builtSpecies ||
      worm.bird !== this.builtBird ||
      worm.isBoss !== this.builtBoss
    ) {
      this.rebuildSpecies(worm, sim.species);
    }

    const stepDt = Math.min(Math.max(dt, 0), 0.05);
    const B = this.rig.bones;
    const u = WORM_CELL;
    const bird = worm.bird;

    // ---------------------------------------------------------------- 1. 阵亡与落水消隐处理
    if (!worm.alive) {
      this.rig.arrowMarker.visible = false;
      this.rig.aimPivot.visible = false;
      this.rig.jetpackGroup.visible = false;
      if (worm.drowned) {
        this.sinkOffset = Math.min(1.6, this.sinkOffset + stepDt * 1.8);
        this.root.position.set(worm.x, worm.y - this.sinkOffset, 0);
        const sc = Math.max(0.01, (1 - this.sinkOffset * 0.6) * (worm.bodyScale || 1));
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
    const bodySc = this.scaleSpring.step(worm.bodyScale || 1, stepDt);
    this.root.scale.setScalar(Math.max(0.5, bodySc));

    // 真实地面移速测算（兼容直接位移与物理速度）
    const dxStep = worm.x - this.lastX;
    this.lastX = worm.x;
    const groundSpeed = worm.grounded
      ? Math.min(9.5, Math.abs(dxStep) / Math.max(0.004, stepDt))
      : Math.abs(worm.vx);

    // ---------------------------------------------------------------- 2. 受击闪白 + 油亮脆皮烤鸭 / 烧鹅动态 PBR 釉面着色
    if (worm.hp < this.lastHp || worm.smashPct > this.lastSmashPct + 0.5) {
      this.flashT = 0.11;
      this.slapTimer = 1.15;
      this.squashSpring.kick(-3.2);
    }
    this.lastHp = worm.hp;
    this.lastSmashPct = worm.smashPct;
    this.slapTimer = Math.max(0, this.slapTimer - stepDt);

    if (worm.hurtT > 0.02) {
      this.flashT = Math.max(this.flashT, Math.min(0.09, worm.hurtT * 0.4));
    }
    this.flashT = Math.max(0, this.flashT - stepDt);

    const hpLostRatio = clamp01(1 - worm.hp / Math.max(1, worm.maxHp));
    const roast = clamp01(Math.max(worm.smashPct / 175, hpLostRatio * 0.92));
    const pbrMat = this.rig.solidMat;
    pbrMat.roastUniform.value = roast;
    // 羽毛随受创程度逐渐泛起焦糖金棕脆皮烤鸭/脆皮烧鹅光泽！
    pbrMat.color.setRGB(1 - roast * 0.09, 1 - roast * 0.48, 1 - roast * 0.76);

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

    // 检测身边是否有危险炸药/触发地雷（触发鸭子吓得大张嘴）
    const nearDanger =
      this.slapTimer > 0 ||
      sim.mines.some(m => m.alive && m.triggered && Math.hypot(m.x - worm.x, m.y - worm.y) < 3.4) ||
      sim.projs.some(
        p =>
          (p.kind === 'dynamite' || p.kind === 'grenade' || p.kind === 'holy' || p.kind === 'sheep' || p.kind === 'banana') &&
          Math.hypot(p.x - worm.x, p.y - worm.y) < 3.8
      );

    // ---------------------------------------------------------------- 4. 重置基础骨骼姿态并叠加物种特色动作
    resetPose(B);
    this.rig.browL.rotation.set(0, 0, 0);
    this.rig.browR.rotation.set(0, 0, 0);
    this.rig.pupilL.position.set(0, this.rig.pupilHomeY, this.rig.pupilHomeZ);
    this.rig.pupilL.scale.setScalar(1);

    // 2.5D 英雄 3/4 侧身朝向（±50°）：双眼/头盔/胸甲 100% 展示，且前导翼（朝右用 wingL、朝左用 wingR）自然前伸托枪不挡脸！
    const targetYaw = worm.facing > 0 ? 0.88 : -0.88;
    const yaw = this.yawSpring.step(targetYaw, stepDt);
    const sq = this.squashSpring.step(0, stepDt);
    const tightHead = !B.neck;

    let pitchBody = 0;
    let rollZ = 0;
    let sx = 1 - sq * 0.14;
    let sy = 1 + sq * 0.2;
    let sz = sx;

    const isActive = sim.activeWorm?.id === worm.id;
    const lowState = worm.hp <= 35 || worm.smashPct >= 120;

    // a0) 陆地归零待自爆谢幕（pendingDeath）：发晕颤抖屈膝摇晃
    if (worm.pendingDeath && worm.grounded) {
      pitchBody = 0.24 + Math.sin(time * 26) * 0.14;
      rollZ = Math.cos(time * 22) * 0.22;
      sy *= 0.84;
      sx *= 1.14;
      sz = sx;
      this.rig.browL.rotation.z = 0.45;
      this.rig.browR.rotation.z = -0.45;
      poseWings(B, 0.36 + Math.sin(time * 22) * 0.16, 0.12);
      if (B.jaw) rot(B.jaw, 0.42, 0, 0);
    }
    // a1) 贴坡滑行 Skid：后仰急刹脚底生烟！
    else if (worm.skid && worm.grounded) {
      const skidSign = worm.vx >= 0 ? -1 : 1;
      rollZ = skidSign * (0.48 + Math.sin(time * 28) * 0.1);
      sy *= 0.88;
      sx *= 1.12;
      sz = sx;
      this.rig.browL.rotation.z = 0.36;
      this.rig.browR.rotation.z = -0.36;
      poseWings(B, 0.72 + Math.sin(time * 34) * 0.32, -0.30);
      if (B.jaw) rot(B.jaw, 0.36, 0, 0);
    }
    // a2) 喷火钻地枪激活中：前倾剧烈抖动推进！
    else if ((worm.drillT ?? 0) > 0) {
      pitchBody = 0.3 + Math.sin(time * 48) * 0.06;
      rollZ = Math.cos(time * 44) * 0.08;
      poseWings(B, 0.42, Math.sin(time * 32) * 0.26);
    }
    // a) 被炸飞 sliding 或高速击飞：空中连续翻滚 + 各物种受惊神态
    else if (
      (worm.sliding && !worm.grounded) ||
      (!worm.grounded && !worm.jetpack && !worm.leapFlight && Math.hypot(worm.vx, worm.vy) > 10.5)
    ) {
      const spinDir = worm.vx >= 0 ? -1 : 1;
      this.tumbleAngle += stepDt * 12.8 * spinDir;
      rollZ = this.tumbleAngle;
      this.rig.browL.rotation.z = 0.42;
      this.rig.browR.rotation.z = -0.42;
      this.rig.pupilL.scale.set(0.82, 0.7, 1);
      if (B.tail) rot(B.tail, 0.35, 0, 0);
      if (B.jaw) rot(B.jaw, 0.42, 0, 0);
      poseWings(B, 0.86 + Math.sin(time * 38) * 0.34, -0.24 + Math.cos(time * 38) * 0.24);
      if (B.flippers) {
        rot(B.flippers, Math.sin(time * 38) * 0.5, 0, 0);
      }
    }
    // b) 后空翻或拉弓飞跃 360° 空中帅气回旋
    else if ((this.backflipT >= 0 || worm.leapFlight) && !worm.grounded) {
      if (this.backflipT >= 0) {
        this.backflipT += stepDt;
        const k = Math.min(1, this.backflipT / this.backflipDur);
        const easeK = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        pitchBody = -easeK * Math.PI * 2;
        if (k >= 1) this.backflipT = -1;
      } else {
        pitchBody = clamp01((10 - worm.vy) / 20) * 0.55 - 0.28;
      }
      if (B.tail) rot(B.tail, -0.32, 0, 0);
      poseWings(B, 0.76 + Math.sin(time * 32) * 0.36, -0.20 + Math.cos(time * 32) * 0.24);
      if (B.jaw) rot(B.jaw, 0.34, 0, 0);
    }
    // c) 普通腾空 / 喷气飞行姿态：深嵌肩关节高速扑腾，绝不离开躯干！
    else if (!worm.grounded) {
      const stretch = Math.max(-0.14, Math.min(0.18, worm.vy * 0.025));
      sy *= 1 + stretch;
      sx *= 1 - stretch * 0.55;
      sz = sx;
      if (B.tail) rot(B.tail, worm.vy > 0 ? 0.32 : -0.22, 0, 0);
      poseWings(B, 0.62 + Math.sin(time * 28) * 0.34, -0.18 + Math.sin(time * 28) * 0.16);
      if (B.jaw && worm.vy < -4) rot(B.jaw, 0.36, 0, 0);
    }
    // d) 地面移动：战术肥鸭「肚滑扑翅/扭臀摇步」 vs 村霸大鹅「低头伸长脖子哈气冲锋」！
    else if (groundSpeed > 0.16 && !worm.sliding) {
      this.walkPhase += groundSpeed * stepDt * 5.8;
      const p = this.walkPhase;

      if (bird === 'goose') {
        // 村霸大鹅招牌动作：展开双翅、低伏前倾冲锋 + 张嘴哈气！
        const waddle = Math.sin(p * 1.45);
        const hop = Math.abs(Math.cos(p * 1.45));
        if (B.neck) {
          pitchBody = 0.16;
          mov(B.belly, 0, hop * 1.15 * u, 0.35 * u);
          rot(B.belly, 0.12, waddle * 0.26, waddle * 0.16);
          rot(B.neck, 0.58 + Math.sin(p * 2.9) * 0.08, -waddle * 0.18, 0);
          rot(B.head, -0.42, 0, 0);
        } else {
          // 全无缝一体大鹅躯干+长颈：整身前倾俯冲，头部微抬保持头盔与鸟喙 100% 紧贴颅穹！
          pitchBody = 0.26;
          mov(B.belly, 0, hop * 1.05 * u, 0.32 * u);
          rot(B.belly, 0.16 + Math.sin(p * 2.9) * 0.05, waddle * 0.22, waddle * 0.14);
          rot(B.head, -0.07, -waddle * 0.05, 0);
        }
        poseWings(B, 0.58 + Math.sin(p * 2.8) * 0.28, 0.22 + Math.cos(p * 2.8) * 0.18);
        if (B.jaw) rot(B.jaw, 0.26 + 0.14 * Math.abs(Math.sin(p * 2.2)), 0, 0);
      } else {
        // 战术肥鸭：急行时俯身扑翅贴地肚滑，慢走时呆萌扭屁股颠步 + 扁嘴嘎嘎开合
        const fastSlide = worm.moveGoalX !== null && Math.abs(worm.moveGoalX - worm.x) > 0.9;
        if (fastSlide) {
          pitchBody = 0.32;
          mov(B.belly, 0, Math.abs(Math.sin(p * 1.4)) * 0.60 * u, 0.68 * u);
          rot(B.belly, 0.14, Math.sin(p * 1.6) * 0.24, Math.cos(p * 1.6) * 0.16);
          rot(B.head, tightHead ? -0.08 : -0.30, 0, 0);
          poseWings(B, 0.66 + Math.sin(p * 2.6) * 0.30, -0.24 + Math.cos(p * 2.6) * 0.20);
          if (B.jaw) rot(B.jaw, 0.22 + 0.14 * Math.abs(Math.sin(p * 1.8)), 0, 0);
        } else {
          const waddle = Math.sin(p * 1.35);
          const hop = Math.abs(Math.cos(p * 1.35));
          mov(B.belly, 0, hop * 1.25 * u, 0);
          rot(B.belly, 0.08, waddle * 0.32, waddle * 0.20);
          rot(
            B.head,
            tightHead ? -0.03 - hop * 0.03 : -0.06 - hop * 0.08,
            tightHead ? -waddle * 0.06 : -waddle * 0.22,
            tightHead ? -waddle * 0.04 : -waddle * 0.12,
          );
          poseWings(B, 0.20 + hop * 0.24, waddle * 0.22, waddle * 0.14);
          if (B.jaw) rot(B.jaw, 0.14 * hop, 0, 0);
        }
      }
    }
    // e) 待机呼吸 & 受惊特色小动作（大鹅昂首巡视/受惊伸脖扇翅、肥鸭嘎嘎张嘴抖臀）
    else {
      this.rollAngle *= Math.max(0, 1 - stepDt * 14);
      pitchBody = this.rollAngle;

      const breathRate = lowState ? 6.8 : 2.7;
      const breathAmp = lowState ? 0.056 : 0.024;
      const br = Math.sin(time * breathRate + this.idleSeed);
      sy *= 1 + br * breathAmp;
      sx *= 1 - br * breathAmp * 0.55;
      sz = sx;

      if (bird === 'goose') {
        rot(B.belly, 0, Math.sin(time * 1.8 + this.idleSeed) * 0.06, 0);
        if (B.neck) {
          rot(B.neck, Math.sin(time * 2.1 + this.idleSeed) * 0.09, Math.cos(time * 1.4 + this.idleSeed) * 0.08, 0);
        }
        if (nearDanger || lowState) {
          if (B.neck) rot(B.neck, 0.28, 0, 0);
          else rot(B.belly, 0.12, 0, 0);
          if (B.jaw) rot(B.jaw, 0.28 + 0.14 * Math.abs(Math.sin(time * 18)), 0, 0);
          poseWings(B, 0.44 + Math.sin(time * 26) * 0.26, -0.14);
        } else {
          poseWings(B, 0.05 + br * 0.035, 0.02);
        }
      } else {
        rot(B.belly, 0, Math.sin(time * 2.0 + this.idleSeed) * 0.08, 0);
        if (nearDanger || lowState) {
          if (B.jaw) rot(B.jaw, 0.28 + 0.14 * Math.abs(Math.sin(time * 18)), 0, 0);
          poseWings(B, 0.38 + Math.sin(time * 26) * 0.24, -0.14);
          this.rig.browL.rotation.z = 0.28;
          this.rig.browR.rotation.z = -0.28;
        } else {
          poseWings(B, 0.05 + br * 0.035, 0.02);
        }
      }

      if (lowState) {
        rot(B.head, (tightHead ? 0.06 : 0.14) + br * (tightHead ? 0.03 : 0.08), 0, 0);
      } else {
        rot(
          B.head,
          Math.sin(time * 1.5 + this.idleSeed) * (tightHead ? 0.025 : 0.04),
          Math.sin(time * 0.9 + this.idleSeed) * (tightHead ? 0.045 : 0.08),
          0,
        );
      }
    }

    // 头巾飘带随风力飘动
    if (B.bandTail) {
      const windPush = -sim.wind * worm.facing * 0.28;
      rot(B.bandTail, 0.18 + Math.sin(time * 5.2 + this.idleSeed) * 0.16 + windPush, Math.cos(time * 3.8) * 0.12, 0);
    }

    // ---------------------------------------------------------------- 4.5 局内 3D 嘲讽动作叠层（双方回合均可实时演绎！）
    let emoteYawAdd = 0;
    if (this.emoteT > 0 && this.emoteId && worm.grounded && !worm.skid && !worm.pendingDeath) {
      this.emoteT = Math.max(0, this.emoteT - stepDt);
      const em = this.emoteId;
      if (em === 'laugh') {
        pitchBody -= 0.18 + Math.sin(time * 22) * 0.12;
        sy *= 1 + Math.abs(Math.sin(time * 18)) * 0.12;
        poseWings(B, 0.64 + Math.sin(time * 32) * 0.32, -0.25);
        if (B.jaw) rot(B.jaw, 0.28 + Math.abs(Math.sin(time * 22)) * 0.14, 0, 0);
      } else if (em === 'taunt') {
        // 经典百战天虫式转身撅臀摇尾巴挑衅！
        emoteYawAdd = Math.PI * 0.85 * worm.facing + Math.sin(time * 24) * 0.35;
        pitchBody += 0.28;
        rollZ += Math.sin(time * 24) * 0.24;
        poseWings(B, 0.44 + Math.abs(Math.sin(time * 24)) * 0.22, 0.18);
      } else if (em === 'question') {
        rollZ += 0.24 * worm.facing;
        if (B.head) rot(B.head, 0.03, tightHead ? 0.06 : 0.12, (tightHead ? 0.06 : 0.12) * worm.facing);
        this.rig.browL.rotation.z = -0.35;
        this.rig.browR.rotation.z = 0.12;
      } else if (em === 'yawn') {
        sy *= 0.92;
        pitchBody -= 0.12;
        if (B.jaw) rot(B.jaw, 0.42, 0, 0);
      } else if (em === 'sweat') {
        sy *= 0.86;
        rollZ += Math.sin(time * 46) * 0.14;
        poseWings(B, 0.56 + Math.sin(time * 34) * 0.14, -0.82);
        if (B.jaw) rot(B.jaw, 0.36, 0, 0);
      } else if (em === 'bye') {
        sy *= 1 + Math.abs(Math.sin(time * 14)) * 0.16;
        poseWings(B, 0.72 + Math.sin(time * 28) * 0.32, -0.45);
        if (B.jaw) rot(B.jaw, 0.26, 0, 0);
      } else if (em === 'salute') {
        sy *= 1.08;
        poseWings(B, 0.58, -0.82, 0.28);
      } else if (em === 'dizzy') {
        rollZ += Math.sin(time * 12) * 0.28;
        pitchBody += Math.cos(time * 10) * 0.18;
        if (B.head) rot(B.head, tightHead ? 0.06 : 0.2, Math.sin(time * 14) * (tightHead ? 0.08 : 0.35), 0);
      }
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
        const thrust = worm.vy > -0.8 ? 1.25 : 0.65;
        const f1 = thrust * (0.78 + 0.36 * Math.abs(Math.sin(time * 42)));
        const f2 = thrust * (0.78 + 0.36 * Math.abs(Math.cos(time * 46)));
        this.rig.jetFlameL.scale.set(0.9 + 0.2 * f1, f1, 0.9 + 0.2 * f1);
        this.rig.jetFlameR.scale.set(0.9 + 0.2 * f2, f2, 0.9 + 0.2 * f2);
      }
    }

    // ---------------------------------------------------------------- 6. 瞄准转头、拉弓压眉张嘴与前导翼 1:1 实时跟随手持武器
    this.atkT += stepDt;
    const inAtk = this.atkWeapon !== null && this.atkT < this.atkDur;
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
      this.backflipT >= 0 || worm.leapFlight || worm.sliding || worm.skid || worm.pendingDeath;
    const hasHandWeapon = holdWeapon !== null && holdWeapon !== 'jetpack' && !hideWeaponInMotion;
    this.rig.aimPivot.visible = hasHandWeapon;

    if (isActive && sim.phase === 'turn') {
      const aimClamped = Math.max(-1.35, Math.min(1.35, worm.aim));
      if (Math.abs(pitchBody) < 0.45) {
        if (tightHead) {
          // 无缝一体角色：用轻微躯干后仰/前倾承担仰角，头部仅微转确保头盔与颅穹零错位！
          rot(B.belly, -aimClamped * 0.10, 0, 0);
          rot(B.head, -aimClamped * 0.06, -worm.facing * 0.04, 0);
        } else {
          rot(B.head, -aimClamped * 0.46, -worm.facing * 0.10, 0);
        }
      }
      const lookY = Math.sin(aimClamped) * 0.42 * u;
      const lookX = worm.facing * 0.22 * u;
      this.rig.pupilL.position.x += lookX;
      this.rig.pupilL.position.y += lookY;

      const ch = sim.charging ? Math.max(0, Math.min(1, sim.charge)) : 0;
      if (ch > 0.01) {
        const anger = 0.18 + 0.46 * ch;
        this.rig.browL.rotation.z = -anger;
        this.rig.browR.rotation.z = anger;
        this.rig.pupilL.scale.set(1, 1 + 0.16 * ch, 1);
        if (B.neck) rot(B.neck, 0.34 * ch, 0, 0);
        if (B.jaw) rot(B.jaw, 0.16 + 0.26 * ch, 0, 0);
        if (ch > 0.72) {
          mov(tightHead ? B.belly : B.head, Math.sin(time * 55) * 0.008 * ch, Math.cos(time * 61) * 0.006 * ch, 0);
        }
      }
    }

    // 同步双粗眉单 InstancedMesh 矩阵
    this.rig.syncFace();

    if (hasHandWeapon && holdWeapon) {
      const eq = this.equipSpring.step(1, stepDt);
      const ch = isActive && sim.charging ? sim.charge : 0;
      const wSpec = WEAPON_BATTLE_SPEC[holdWeapon] ?? WEAPON_BATTLE_SPEC.bazooka;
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
            [0.18, -0.14],
            [1, 0],
          ]);
          extraPitch = curve(k, [
            [0, 0],
            [0.2, 0.30],
            [1, 0],
          ]);
        } else {
          extraPitch = curve(k, [
            [0, 0.42],
            [0.35, -0.32],
            [1, 0],
          ]);
          recoilBack = Math.sin(k * Math.PI) * 0.07;
        }
      } else if (
        ch > 0.02 &&
        (holdWeapon === 'grenade' ||
          holdWeapon === 'cluster' ||
          holdWeapon === 'banana' ||
          holdWeapon === 'holy' ||
          holdWeapon === 'petrol')
      ) {
        extraPitch = 0.34 * ch;
        recoilBack = -0.05 * ch;
      }

      const aimTrack =
        holdWeapon === 'dynamite' || holdWeapon === 'airstrike' || holdWeapon === 'sheep'
          ? worm.aim * 0.22
          : holdWeapon === 'grenade' ||
              holdWeapon === 'cluster' ||
              holdWeapon === 'banana' ||
              holdWeapon === 'holy' ||
              holdWeapon === 'petrol'
            ? worm.aim * 0.55
            : holdWeapon === 'blowtorch'
              ? Math.max(-0.55, Math.min(0.65, worm.aim))
              : worm.aim;

      const totalPitch = aimTrack + extraPitch;

      // 让前导翼（朝右用 wingL、朝左用 wingR）真实前伸并随仰角与后坐力摆动托稳武器，近镜头侧翼保留自然平衡与扑腾！
      const leadWing = worm.facing > 0 ? B.wingL : B.wingR;
      const leadGrip = worm.facing > 0 ? this.rig.wingGripL : this.rig.wingGripR;
      const leadSgn = worm.facing > 0 ? 1 : -1;
      if (leadWing) {
        const pitchClamped = Math.max(-0.88, Math.min(1.08, totalPitch));
        const airBob = !worm.grounded ? Math.sin(time * 26) * 0.10 : 0;
        leadWing.rotation.set(
          -1.26 - pitchClamped * wSpec.wingPitchScale + recoilBack * 1.9 + airBob,
          0,
          leadSgn * (0.28 + Math.max(0, pitchClamped) * 0.12),
        );
      }

      this.rig.turnGroup.rotation.set(pitchBody, yaw + emoteYawAdd, rollZ);
      this.rig.turnGroup.scale.set(sx, sy, sz);

      const jitter = ch > 0.78 ? Math.sin(time * 58) * 0.010 : 0;
      if (leadGrip) {
        this.root.updateMatrixWorld(true);
        leadGrip.getWorldPosition(this._gripPos);
        this.rig.root.worldToLocal(this._gripPos);
        this.rig.aimPivot.position.set(
          this._gripPos.x + worm.facing * (wSpec.fwd + recoilBack) + jitter,
          this._gripPos.y + wSpec.up,
          this._gripPos.z + wSpec.outZ,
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
    } else {
      this.rig.turnGroup.rotation.set(pitchBody, yaw + emoteYawAdd, rollZ);
      this.rig.turnGroup.scale.set(sx, sy, sz);
    }

    // ---------------------------------------------------------------- 7. 行动箭头已统一交由 C1 轻量 HUD 头顶金三角渲染，隐藏 3D 重复箭头消除叠压
    this.arrowScale = 0;
    this.rig.arrowMarker.visible = false;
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

    // 1. 42 颗圆润高饱和发光风偏抛射圆球珠 + BackSide 漫画黑墨描边球壳（告别方块且晴空白云下极度醒目！）
    const beadGeo = new THREE.BoxGeometry(1, 1, 1);
    const sphereBeadGeo = new THREE.IcosahedronGeometry(0.56, 2);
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

      // 经典百战天虫常驻准星导引线：前段 9 颗发射方向珠 + 远端十字准星（蓄力时珠链随力度伸展变亮！）
      const chargingNow = sim.charging;
      const previewPow = chargingNow ? Math.max(0.14, sim.charge) : 0.42;
      const sightBeads = chargingNow ? 10 : 7;
      const sightDt = chargingNow ? 0.022 + previewPow * 0.024 : 0.026;
      const shortPts = sim.previewArc(previewPow, sightBeads, sightDt);
      this._quat.identity();
      let outIdx = 0;
      for (let i = 1; i < shortPts.length; i++) {
        const pt = shortPts[i];
        const tFrac = i / Math.max(1, shortPts.length - 1);
        const sz = (chargingNow ? 0.145 - tFrac * 0.045 : 0.115 - tFrac * 0.038) * camScale;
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
      this.beadMat.color.setHex(chargingNow ? 0xffb830 : 0x7ef2ff);

      const tip = shortPts.length > 0 ? shortPts[shortPts.length - 1] : { x: originX + dirX * 2.2, y: originY + dirY * 2.2 };
      this.reticleMesh.visible = true;
      this.reticleMesh.renderOrder = 23;
      this.reticleMesh.position.set(tip.x, tip.y, 0.40);
      this.reticleMesh.rotation.z = chargingNow ? time * 3.2 : 0;
      this.reticleMesh.scale.setScalar((chargingNow ? 0.96 + previewPow * 0.24 : 0.84) * camScale);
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
