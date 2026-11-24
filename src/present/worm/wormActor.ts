// 四物种贱萌角色程序化动作演员（WormActor）与 3D 小鸟拉弓 / 点地行动圈瞄准辅助系统（AimGuide）
// 全 InstancedMesh + 合并顶点色网格极低 Draw Call；支持实时原地物种热切换与脆皮烤鸭/炭烤果蔬受创着色。
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { scene } from '../engine/world';
import { resetPose, rot, mov, Spring, curve } from '../actors/rig';
import { toon, glow } from '../look/toon';
import { TAP_MOVE_RANGE, WEAPONS, type SpeciesId, type WeaponId } from '../../core/worm/data';
import type { Sim, Worm } from '../../core/worm/sim';
import { buildWormRig, WORM_CELL, type WormRig } from './wormBody';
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

// ================================================================ 四物种程序化动作演员

export class WormActor {
  root: THREE.Group;
  private rig: WormRig;
  private builtSpecies: SpeciesId;
  private weaponCache = new Map<WeaponId, THREE.Group>();
  private shownWeapon: WeaponId | null = null;

  // 程序化动画弹簧与相位状态
  private yawSpring: Spring;
  private squashSpring = new Spring(0, 260, 16);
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

  // 攻击后坐力 / 挥棒计时
  private atkWeapon: WeaponId | null = null;
  private atkT = 99;
  private atkDur = 0.32;

  constructor(worm: Worm, species: SpeciesId = 'duck') {
    this.root = new THREE.Group();
    this.root.name = `actor_wrap_${worm.id}`;
    this.builtSpecies = species;
    this.rig = buildWormRig(worm.team, worm.hat, { species, slot: worm.slot });
    this.root.add(this.rig.root);
    this.root.position.set(worm.x, worm.y, 0);
    this.yawSpring = new Spring(worm.facing > 0 ? 1.15 : -1.15, 220, 20);
    this.idleSeed = worm.id * 1.73 + worm.slot * 0.91;
    this.lastX = worm.x;
    this.lastHp = worm.hp;
    this.lastSmashPct = worm.smashPct;
    scene.add(this.root);
  }

  /** 实时原地热切换角色物种模型（无需重开对局） */
  private rebuildSpecies(worm: Worm, species: SpeciesId): void {
    this.builtSpecies = species;
    this.shownWeapon = null;
    this.weaponCache.clear();
    this.rig.dispose();
    this.rig = buildWormRig(worm.team, worm.hat, { species, slot: worm.slot });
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
    if (sim.species !== this.builtSpecies) {
      this.rebuildSpecies(worm, sim.species);
    }

    const stepDt = Math.min(Math.max(dt, 0), 0.05);
    const B = this.rig.bones;
    const u = WORM_CELL;
    const sp = this.builtSpecies;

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

    // 真实地面移速测算（兼容直接位移与物理速度）
    const dxStep = worm.x - this.lastX;
    this.lastX = worm.x;
    const groundSpeed = worm.grounded
      ? Math.min(9.5, Math.abs(dxStep) / Math.max(0.004, stepDt))
      : Math.abs(worm.vx);

    // ---------------------------------------------------------------- 2. 受击闪白 + 脆皮烤鸭 / 炭烤果蔬动态受创着色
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

    const roast = clamp01(Math.max(worm.smashPct / 175, (100 - worm.hp) / 95));
    const toonMat = this.rig.solidMat as THREE.MeshToonMaterial;
    if (toonMat.color) {
      if (sp === 'duck') {
        // 雪白/小黄鸭挨炸逐步变成油亮金棕「脆皮烤鸭」！
        toonMat.color.setRGB(1 - roast * 0.11, 1 - roast * 0.54, 1 - roast * 0.82);
      } else if (sp === 'veggie') {
        // 暴躁果蔬挨炸逐步炭火焦烤！
        toonMat.color.setRGB(1 - roast * 0.46, 1 - roast * 0.62, 1 - roast * 0.72);
      } else {
        toonMat.color.setRGB(1 - roast * 0.06, 1 - roast * 0.24, 1 - roast * 0.28);
      }
    }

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

    // 检测身边是否有危险炸药/触发地雷（触发鸭子吓得大张嘴 / 海豹啪啪拍肚皮）
    const nearDanger =
      this.slapTimer > 0 ||
      sim.mines.some(m => m.alive && m.triggered && Math.hypot(m.x - worm.x, m.y - worm.y) < 3.4) ||
      sim.projs.some(
        p =>
          (p.kind === 'dynamite' || p.kind === 'grenade') &&
          Math.hypot(p.x - worm.x, p.y - worm.y) < 3.5
      );

    // ---------------------------------------------------------------- 4. 重置基础骨骼姿态并叠加物种特色动作
    resetPose(B);
    this.rig.browL.rotation.set(0, 0, 0);
    this.rig.browR.rotation.set(0, 0, 0);
    this.rig.pupilL.position.set(0, this.rig.pupilHomeY, this.rig.pupilHomeZ);
    this.rig.pupilL.scale.setScalar(1);

    const targetYaw = worm.facing > 0 ? 1.15 : -1.15;
    const yaw = this.yawSpring.step(targetYaw, stepDt);
    const sq = this.squashSpring.step(0, stepDt);

    let pitchBody = 0;
    let rollZ = 0;
    let sx = 1 - sq * 0.14;
    let sy = 1 + sq * 0.2;
    let sz = sx;

    const isActive = sim.activeWorm?.id === worm.id;
    const lowState = worm.hp <= 35 || worm.smashPct >= 120;

    // a) 被炸飞 sliding 或高速击飞：空中连续翻滚 + 各物种受惊神态
    if (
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
      if (B.jaw) rot(B.jaw, 0.72, 0, 0);
      if (B.wings) {
        B.wings.scale.set(1.42, 1.15, 1);
        rot(B.wings, Math.sin(time * 42) * 0.55, 0, 0);
      }
      if (B.flippers) {
        B.flippers.scale.set(0.76 + 0.28 * Math.abs(Math.sin(time * 38)), 1, 1);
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
      if (B.wings) {
        B.wings.scale.set(1.38, 1.12, 1);
        rot(B.wings, Math.sin(time * 36) * 0.48, 0, 0);
      }
      if (B.jaw) rot(B.jaw, 0.45, 0, 0);
    }
    // c) 普通腾空 / 喷气飞行姿态
    else if (!worm.grounded) {
      const stretch = Math.max(-0.14, Math.min(0.18, worm.vy * 0.025));
      sy *= 1 + stretch;
      sx *= 1 - stretch * 0.55;
      sz = sx;
      if (B.tail) rot(B.tail, worm.vy > 0 ? 0.32 : -0.22, 0, 0);
      if (B.wings) {
        B.wings.scale.set(1.3, 1.08, 1);
        rot(B.wings, Math.sin(time * 32) * 0.42, 0, 0);
      }
      if (B.jaw && worm.vy < -4) rot(B.jaw, 0.48, 0, 0);
    }
    // d) 地面移动：四大物种专属招牌步态！
    else if (groundSpeed > 0.16 && !worm.sliding) {
      this.walkPhase += groundSpeed * stepDt * 5.8;
      const p = this.walkPhase;

      if (sp === 'duck') {
        // 战术肥鸭：急行时俯身扑翅贴地肚滑，慢走时呆萌扭屁股颠步 + 扁嘴嘎嘎开合
        const fastSlide = worm.moveGoalX !== null && Math.abs(worm.moveGoalX - worm.x) > 0.9;
        if (fastSlide) {
          pitchBody = 0.36;
          mov(B.belly, 0, Math.abs(Math.sin(p * 1.4)) * 0.65 * u, 0.8 * u);
          rot(B.belly, 0.18, Math.sin(p * 1.6) * 0.28, Math.cos(p * 1.6) * 0.18);
          rot(B.head, -0.34, 0, 0);
          if (B.wings) {
            B.wings.scale.set(1.36, 1.12, 1);
            rot(B.wings, Math.sin(p * 2.6) * 0.52, 0, 0);
          }
          if (B.jaw) rot(B.jaw, 0.32 + 0.22 * Math.abs(Math.sin(p * 1.8)), 0, 0);
        } else {
          const waddle = Math.sin(p * 1.35);
          const hop = Math.abs(Math.cos(p * 1.35));
          mov(B.belly, 0, hop * 1.35 * u, 0);
          rot(B.belly, 0.08, waddle * 0.36, waddle * 0.22);
          rot(B.head, -0.06 - hop * 0.08, -waddle * 0.24, -waddle * 0.12);
          if (B.wings) {
            B.wings.scale.set(1.14 + hop * 0.14, 1, 1);
            rot(B.wings, waddle * 0.25, 0, 0);
          }
          if (B.jaw) rot(B.jaw, 0.16 * hop, 0, 0);
        }
      } else if (sp === 'veggie' && !this.rig.veggieCurved) {
        // 圆滚果蔬（番茄/洋葱/大蒜/茄子）：软糖弹跳 + 360° 滚瓜翻滚！
        this.rollAngle += groundSpeed * stepDt * 3.1;
        pitchBody = this.rollAngle;
        const bounce = Math.abs(Math.sin(this.rollAngle * 1.5));
        mov(B.belly, 0, bounce * 1.8 * u, 0);
        sy *= 1 + 0.14 * Math.cos(this.rollAngle * 2);
        sx *= 1 - 0.1 * Math.cos(this.rollAngle * 2);
        sz = sx;
      } else if (sp === 'veggie' && this.rig.veggieCurved) {
        // 弯长果蔬（辣椒/青豆荚/香蕉）：超夸张尺蠖拱背伸缩蠕动！
        const w = Math.sin(p * 1.05);
        const arch = Math.max(0, w);
        const reach = Math.max(0, -w);
        mov(B.belly, 0, arch * 2.55 * u, reach * 1.35 * u);
        sy *= 1 + arch * 0.2 - reach * 0.11;
        sx *= 1 - arch * 0.11 + reach * 0.09;
        sz = 1 - arch * 0.08 + reach * 0.17;
        rot(B.belly, reach * 0.32 - arch * 0.26, 0, 0);
        if (B.tail) rot(B.tail, arch * 0.68 - reach * 0.38, 0, 0);
        rot(B.head, -reach * 0.26 + arch * 0.24, 0, 0);
      } else if (sp === 'seal') {
        // 肥海豹幼崽：Galumphing 一身肥膘波浪起伏蠕动（前胸压扁 -> 肥臀拱起 -> 横向肉浪回弹）
        this.rollAngle = 0;
        const w0 = Math.sin(p * 1.15);
        const w1 = Math.sin(p * 1.15 - 1.25);
        const w2 = Math.sin(p * 1.15 - 2.35);
        const blubber = Math.max(0, -w1);
        mov(B.belly, 0, Math.max(0, w1) * 1.9 * u, Math.max(0, w0) * 1.05 * u);
        sx *= 1 + blubber * 0.22 - Math.max(0, w1) * 0.08;
        sy *= 1 - blubber * 0.15 + Math.max(0, w1) * 0.12;
        sz = 1 + Math.max(0, w0) * 0.12;
        rot(B.belly, w0 * 0.24, 0, 0);
        if (B.tail) rot(B.tail, 0.28 + w2 * 0.46, 0, 0);
        rot(B.head, -w0 * 0.22, 0, 0);
        if (B.flippers) {
          rot(B.flippers, -w0 * 0.38, 0, 0);
        }
      } else {
        // 经典炮虫：节肢波浪拱伸爬行
        const w = Math.sin(p);
        const arch = Math.max(0, w);
        const reach = Math.max(0, -w);
        mov(B.belly, 0, arch * 1.65 * u, reach * 0.78 * u);
        sy *= 1 + arch * 0.12 - reach * 0.07;
        sx *= 1 - arch * 0.07 + reach * 0.09;
        sz = sx;
        rot(B.belly, reach * 0.18 - arch * 0.1, 0, 0);
        if (B.tail) rot(B.tail, arch * 0.45 - reach * 0.24, Math.sin(p * 0.5) * 0.15, 0);
        rot(B.head, -reach * 0.15 + arch * 0.12, 0, 0);
      }
    }
    // e) 待机呼吸 & 受惊特色小动作（海豹香蕉翘尾与啪啪拍肚皮、肥鸭嘎嘎张嘴抖尾）
    else {
      this.rollAngle *= Math.max(0, 1 - stepDt * 14);
      pitchBody = this.rollAngle;

      const breathRate = lowState ? 6.8 : 2.7;
      const breathAmp = lowState ? 0.065 : 0.028;
      const br = Math.sin(time * breathRate + this.idleSeed);
      sy *= 1 + br * breathAmp;
      sx *= 1 - br * breathAmp * 0.55;
      sz = sx;

      if (sp === 'seal') {
        // 海豹待机微仰头翘尾成糯米团香蕉状；遇险或刚挨揍时双鳍啪啪狂拍肚皮！
        if (B.tail) rot(B.tail, 0.32 + Math.sin(time * 2.2 + this.idleSeed) * 0.12, 0, 0);
        if (nearDanger || lowState) {
          const slap = Math.sin(time * 36 + this.idleSeed);
          if (B.flippers) {
            B.flippers.scale.set(0.75 + 0.28 * Math.abs(slap), 1.05, 1);
            rot(B.flippers, slap * 0.46, 0, 0);
          }
          sx *= 1 + 0.05 * Math.abs(slap);
          this.rig.pupilL.scale.setScalar(1.18);
          this.rig.browL.rotation.z = 0.28;
          this.rig.browR.rotation.z = -0.28;
        }
      } else if (sp === 'duck') {
        rot(B.belly, 0, Math.sin(time * 2.0 + this.idleSeed) * 0.08, 0);
        if (nearDanger || lowState) {
          if (B.jaw) rot(B.jaw, 0.52 + 0.2 * Math.abs(Math.sin(time * 18)), 0, 0);
          if (B.wings) {
            B.wings.scale.set(1.24, 1.06, 1);
            rot(B.wings, Math.sin(time * 28) * 0.35, 0, 0);
          }
          this.rig.browL.rotation.z = 0.28;
          this.rig.browR.rotation.z = -0.28;
        }
      } else {
        if (B.tail) {
          rot(B.tail, Math.sin(time * 2.1 + this.idleSeed) * 0.1, Math.cos(time * 1.6 + this.idleSeed) * 0.12, 0);
        }
      }

      if (lowState) {
        rot(B.head, 0.14 + br * 0.08, 0, 0);
      } else {
        rot(B.head, Math.sin(time * 1.5 + this.idleSeed) * 0.04, Math.sin(time * 0.9 + this.idleSeed) * 0.08, 0);
      }
    }

    // 头巾飘带随风力飘动
    if (B.bandTail) {
      const windPush = -sim.wind * worm.facing * 0.28;
      rot(B.bandTail, 0.18 + Math.sin(time * 5.2 + this.idleSeed) * 0.16 + windPush, Math.cos(time * 3.8) * 0.12, 0);
    }

    this.rig.turnGroup.rotation.set(pitchBody, yaw, rollZ);
    this.rig.turnGroup.scale.set(sx, sy, sz);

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

    // ---------------------------------------------------------------- 6. 瞄准转头、拉弓压眉张嘴与手持 3D 武器动作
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
    const hasHandWeapon = holdWeapon !== null && holdWeapon !== 'jetpack';
    this.rig.aimPivot.visible = hasHandWeapon;

    if (isActive && sim.phase === 'turn') {
      const aimClamped = Math.max(-1.35, Math.min(1.35, worm.aim));
      if (Math.abs(pitchBody) < 0.45) {
        rot(B.head, -aimClamped * 0.46, -worm.facing * 0.12, 0);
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
        if (B.jaw) rot(B.jaw, 0.22 + 0.52 * ch, 0, 0);
        if (ch > 0.72) {
          mov(B.head, Math.sin(time * 55) * 0.008 * ch, Math.cos(time * 61) * 0.008 * ch, 0);
        }
      }
    }

    // 同步双粗眉单 InstancedMesh 矩阵
    this.rig.syncFace();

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

    // ---------------------------------------------------------------- 7. 当前行动角色头顶悬浮队色箭头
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
    this.root.parent?.remove(this.root);
  }
}

// ================================================================ 3D 实物瞄准辅助系统（小鸟拉弓皮筋 + 点地行动光圈 + 风偏轨迹珠）

const ARC_BEAD_COUNT = 11;
const BAT_TICK_COUNT = 5;
const STRIKE_RING_COUNT = 4;
const TAP_RING_SEGS = 24;
const SLING_BAND_SEGS = 16;

export class AimGuide {
  root: THREE.Group;

  // 风偏抛射轨迹方块珠（单 InstancedMesh = 1 draw call）与合并立体准星框（1 draw call）
  private beadsMesh: THREE.InstancedMesh;
  private beadMat: THREE.MeshBasicMaterial;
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

    const vertexGlowMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    const brassGlow = glow(0xf8cf58, 1.55);
    this.disposables.push(vertexGlowMat, brassGlow);

    // 1. 11 颗风偏轨迹发光方块珠（单 InstancedMesh）
    const beadGeo = new THREE.BoxGeometry(1, 1, 1);
    this.beadMat = new THREE.MeshBasicMaterial({ color: 0xffe898, toneMapped: false });
    this.beadsMesh = new THREE.InstancedMesh(beadGeo, this.beadMat, ARC_BEAD_COUNT);
    this.beadsMesh.count = 0;
    this.beadsMesh.visible = false;
    this.beadsMesh.frustumCulled = false;
    this.beadsMesh.renderOrder = 14;
    this.disposables.push(beadGeo, this.beadMat);
    this.root.add(this.beadsMesh);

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

    // 4. 前方立体黄铜十字准星方框
    const rDist = 0.2;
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
    gL.dispose();
    gR.dispose();
    gU.dispose();
    gD.dispose();
    gCore.dispose();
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
    this.tapRingMesh.visible = false;
    this.tapRingMesh.count = 0;
    this.slingBandMesh.visible = false;
    this.slingBandMesh.count = 0;
    this.reticleMesh.visible = false;
    this.batGroup.visible = false;
    this.strikeGroup.visible = false;
  }

  private syncTapGroundRing(sim: Sim, w: Worm, time: number): void {
    const range = Math.min(TAP_MOVE_RANGE, sim.moveBudgetLeft);
    if (
      sim.moveStyle !== 'tap' ||
      range <= 0.25 ||
      w.jetpack ||
      sim.weapon === 'airstrike' ||
      sim.charging
    ) {
      return;
    }

    let idx = 0;
    const ringCount = 20;
    this._quat.identity();
    for (let i = 0; i < ringCount; i++) {
      const ang = (i / ringCount) * Math.PI * 2 + time * 0.55;
      const rx = w.x + Math.cos(ang) * range;
      const rz = Math.sin(ang) * 0.62;
      const sy = Math.max(sim.waterY + 0.08, sim.terrain.surfaceY(rx));
      this._pos.set(rx, sy + 0.09, rz);
      this._euler.set(0, -ang, 0);
      this._quat.setFromEuler(this._euler);
      const isEdge = Math.abs(Math.cos(ang)) > 0.88;
      this._scl.set(isEdge ? 0.24 : 0.19, isEdge ? 0.09 : 0.055, 0.09);
      this._m4.compose(this._pos, this._quat, this._scl);
      this.tapRingMesh.setMatrixAt(idx++, this._m4);
    }

    // 若正朝点击落点翻滚，在目标点立起 4 枚脉冲光标
    if (w.moveGoalX !== null) {
      const gy = Math.max(sim.waterY + 0.1, sim.terrain.surfaceY(w.moveGoalX));
      const pulse = 0.18 + 0.06 * Math.sin(time * 12);
      for (let k = 0; k < 4 && idx < TAP_RING_SEGS; k++) {
        const ka = (k * Math.PI) / 2 + time * 3.2;
        this._pos.set(w.moveGoalX + Math.cos(ka) * pulse, gy + 0.14, Math.sin(ka) * pulse);
        this._quat.identity();
        this._scl.set(0.11, 0.08, 0.11);
        this._m4.compose(this._pos, this._quat, this._scl);
        this.tapRingMesh.setMatrixAt(idx++, this._m4);
      }
    }

    this.tapRingMat.color.setRGB(0.55, 1.32, 0.78);
    this.tapRingMesh.count = idx;
    this.tapRingMesh.visible = true;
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

  sync(sim: Sim, time: number, sling?: SlingPullVisual): void {
    this.hideAll();

    const w = sim.activeWorm;
    const humanControllable = sim.mode === 'hotseat' || (sim.mode === 'ai' && sim.activeTeam === 0);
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

    // 3. 双管猎枪：直线准星珠 + 前方准星方框
    if (weapon === 'shotgun') {
      const hit = sim.terrain.raycast(originX, originY, dirX, dirY, 6.2);
      const span = Math.max(1.2, Math.min(5.6, hit.dist));
      this._quat.identity();
      for (let i = 0; i < ARC_BEAD_COUNT; i++) {
        const d = 0.65 + ((span - 0.85) * i) / (ARC_BEAD_COUNT - 1);
        const sz = (0.095 - i * 0.004) * (1 + 0.1 * Math.sin(time * 8 - i * 0.6));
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

    // 4. 抛射蓄力武器（bazooka / grenade / banana）：沿受风偏影响弧线摆放 11 颗发光方块珠
    if (spec.charge) {
      const ch = sim.charging ? Math.max(0.1, sim.charge) : 0.48;
      const pts = sim.previewArc(ch, ARC_BEAD_COUNT + 1, 0.062);
      const n = Math.min(ARC_BEAD_COUNT, pts.length);
      this._quat.identity();
      for (let i = 0; i < n; i++) {
        const pt = pts[Math.min(pts.length - 1, i + (pts.length > ARC_BEAD_COUNT ? 1 : 0))];
        const tFrac = i / Math.max(1, n - 1);
        const sz = 0.12 * (1 - tFrac * 0.42) * (1 + 0.08 * Math.sin(time * 7 - i * 0.7));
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
      const retScale = sim.charging ? 0.85 + 0.3 * sim.charge : 0.92;
      this.reticleMesh.scale.setScalar(retScale);
      return;
    }

    // 5. 雷管：在脚前放置点显示小巧醒目的地面定位准星框
    if (weapon === 'dynamite') {
      this.reticleMesh.visible = true;
      this.reticleMesh.position.set(w.x + w.facing * 0.45, w.y + 0.28, 0.26);
      this.reticleMesh.rotation.z = Math.PI / 4;
      this.reticleMesh.scale.setScalar(0.76 + 0.1 * Math.sin(time * 7));
    }
  }

  dispose(): void {
    this.root.parent?.remove(this.root);
    for (const d of this.disposables) d.dispose();
  }
}
