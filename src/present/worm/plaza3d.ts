// 海岛大厅、换队长及赛后近景共用一个真实骨骼角色和同一组光源。
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { HERO_SPECS, type HeroId, type SaveData } from '../../core/worm/campaign';
import type { EmoteId } from '../../core/worm/cosmetics';
import { CAM } from '../engine/gfx';
import { camera, scene, view } from '../engine/world';
import { getContactShadowTex, getRenderLookPreset, type RenderLookPreset } from '../look/pbr';
import { PERF } from '../look/perf';
import { Spring } from '../ui3d/vox';
import { buildWormRig, type WormRig } from './wormBody';
import { CharacterLifeClock, clamp, dampExp, fadeEnvelope, updateShowcaseRig } from './charAnim';
import { islandBackdrop } from './islandArt';

export const PLAZA_Y = 62;
export type PlazaFocusMode = 'home' | 'brawlers' | 'events' | 'online' | 'win' | 'loss';

const FRAME_H = 1.8;
const FOV = 16;
const DISTANCE = FRAME_H / (2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2)));
const CUP_UP = new THREE.Vector3(0, 1, 0);
const GOLD = 0xffbd32;

function lathe(points: [number, number][]) {
  return new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), 36);
}

/** 小金鸭奖杯。杯座、把手和鸭子都用实心网格，合成两个材质批次。 */
function makeCup() {
  const cup = new THREE.Group();
  const join = (parts: THREE.BufferGeometry[], color: number, metalness: number, roughness: number) => {
    const geo = mergeGeometries(parts);
    for (const p of parts) p.dispose();
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
      color, roughness, metalness, envMapIntensity: 1.15,
    }));
    mesh.castShadow = true;
    cup.add(mesh);
  };
  const loop = new THREE.TorusGeometry(0.029, 0.007, 10, 28).scale(0.9, 1.22, 1);
  const ball = (x: number, y: number, z: number, w: number, h: number, d: number) =>
    new THREE.SphereGeometry(1, 24, 14).scale(w, h, d).translate(x, y, z);
  join([
    lathe([
      [0, 0.053], [0.045, 0.053], [0.048, 0.058], [0.045, 0.063], [0.025, 0.067],
      [0.016, 0.074], [0.014, 0.092], [0.017, 0.099], [0.038, 0.106], [0.057, 0.122],
      [0.069, 0.145], [0.071, 0.174], [0.076, 0.177], [0.076, 0.185], [0.070, 0.188],
      [0.066, 0.184], [0.065, 0.177], [0, 0.174],
    ]),
    loop.clone().translate(-0.072, 0.139, 0), loop.translate(0.072, 0.139, 0),
    ball(0, 0.202, 0, 0.042, 0.028, 0.030),
    ball(-0.023, 0.232, 0, 0.024, 0.024, 0.024),
    ball(-0.047, 0.227, 0, 0.013, 0.006, 0.012),
    ball(0.038, 0.214, 0, 0.012, 0.013, 0.008),
    ball(0, 0.03, 0.053, 0.029, 0.011, 0.005),
  ], GOLD, 0.46, 0.30);
  join([lathe([[0, 0], [0.056, 0], [0.061, 0.005], [0.061, 0.012],
    [0.056, 0.016], [0.052, 0.051], [0.048, 0.056], [0, 0.056]])], 0x88452d, 0.06, 0.54);
  return cup;
}

export class PlazaStage {
  readonly root = new THREE.Group();
  private readonly actor = new THREE.Group();
  private readonly sun = new THREE.DirectionalLight();
  private readonly rim = new THREE.DirectionalLight();
  private readonly sky = new THREE.HemisphereLight();
  private readonly receiver = new THREE.Mesh(
    new THREE.PlaneGeometry(4.2, 3.5).rotateX(-Math.PI / 2),
    new THREE.ShadowMaterial({ color: 0x5e3741, opacity: 0.24, depthWrite: false }),
  );
  private readonly contact = new THREE.Mesh(
    new THREE.PlaneGeometry(1.32, 0.98).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      map: getContactShadowTex(), color: 0xffffff, transparent: true, depthWrite: false, fog: false,
    }),
  );
  private readonly marker = new THREE.Mesh(
    new THREE.RingGeometry(0.8,1,64).rotateX(-Math.PI/2),
    new THREE.MeshBasicMaterial({color:0xffce24, fog:false}),
  );
  private readonly cup = makeCup();
  private readonly neutralGrip = new THREE.Vector3();
  private readonly gripDirection = new THREE.Vector3();
  private readonly cupRotation = new THREE.Quaternion();
  private captainRig?: WormRig;
  private captainLife?: CharacterLifeClock;
  private shownHeroId?: HeroId;
  private height = 0.76;
  private focus?: PlazaFocusMode;
  private stageTime = 0;
  private previousBg: THREE.Scene['background'] = null;
  private currentBg: THREE.Scene['background'] = null;
  /** 地图在所选岛上摆放真实队长，中心取脚底而非模型包围盒中心。 */
  mapPin: { x: number; y: number; size: number } | null = null;
  heroYaw = 0.18;
  private lastYaw = this.heroYaw;
  private yawVelocity = 0;
  private jump = 0;
  private rise = 0;
  private emote: EmoteId | null = null;
  private emoteTime = 0;
  private poseAmount = 1;
  private readonly squash = new Spring(310, 18);

  constructor() {
    this.root.name = 'island_cast';
    this.root.position.y = PLAZA_Y;
    this.root.visible = false;
    scene.add(this.root);
    // 和栈桥木桩一致，阳光由画面右上方照入，影子落向甲板内侧。
    this.sun.position.set(3.2, 7.2, 3.9);
    this.sun.target.position.set(0, 0.6, 0);
    this.sun.castShadow = true;
    const { shadow } = this.sun;
    Object.assign(shadow.camera, { near: 4, far: 11, left: -1.45, right: 1.45, top: 1.55, bottom: -1.35 });
    shadow.camera.updateProjectionMatrix();
    shadow.bias = -0.00032;
    shadow.normalBias = 0.002;
    this.rim.position.set(-2.1, 3.7, -3.8);
    this.rim.target.position.y = 0.65;
    this.receiver.receiveShadow = true;
    this.contact.position.y = -0.001;
    this.receiver.position.y = -0.002;
    this.root.add(
      this.actor, this.receiver, this.contact, this.marker, this.sky, this.sun, this.sun.target, this.rim, this.rim.target,
    );
    this.applyQuality();
    this.applyRenderLook(getRenderLookPreset());
  }

  applyRenderLook(preset: RenderLookPreset): void {
    const p = preset.plaza;
    this.sky.color.setHex(p.hemiSky).lerp(new THREE.Color(0xfffaff), 0.44);
    this.sky.groundColor.setHex(p.hemiGround).lerp(new THREE.Color(0xffd4b2), 0.52);
    this.sky.intensity = p.hemiInt * 1.78;
    this.sun.color.setHex(p.sunCol);
    this.sun.intensity = p.sunInt * 0.76;
    this.rim.color.setHex(p.rimCol);
    this.rim.intensity = p.rimInt * 1.12;
  }

  applyQuality(): void {
    const shadow = this.sun.shadow;
    const size = Math.min(PERF.spec.shadowMapSize, 1024);
    if (shadow.mapSize.x !== size) {
      shadow.mapSize.set(size, size);
      shadow.map?.dispose();
      shadow.map = null;
    }
    shadow.radius = PERF.spec.shadowSoft ? 3 : 1.5;
  }

  syncRoster(save: SaveData, heroId: HeroId = save.captainId): void {
    if (this.shownHeroId === heroId) return;
    const switching = !!this.captainRig;
    this.cup.removeFromParent();
    this.captainRig?.dispose();
    this.shownHeroId = heroId;
    const { hat, bird, slot } = HERO_SPECS[heroId];
    const rig = this.captainRig = buildWormRig(0, hat, { showcase: true, bird, slot, heroId });
    this.captainLife = new CharacterLifeClock(rig.charId, 0.37);
    rig.turnGroup.rotation.y = 0;
    rig.aimPivot.visible = false;
    // 只统计身体部件，隐藏的箭头和背包不能影响高冠羽或短脚角色的取景。
    rig.root.updateMatrixWorld(true);
    const box = new THREE.Box3();
    for (const m of rig.meshes) {
      box.expandByObject(m, true);
      m.castShadow = true;
    }
    this.height = Math.max(0.5, box.max.y - box.min.y);
    rig.root.position.y = -box.min.y;
    this.actor.add(rig.root);
    this.clearHeroEmote();
    this.lastYaw = this.heroYaw = 0.18;
    this.yawVelocity = 0;
    if (switching) {
      this.jump = 0.064;
      this.rise = -0.2;
      this.squash.kick(1.8);
    }
  }

  triggerHeroEmote(emoteId: EmoteId = 'laugh'): void {
    this.emote = emoteId;
    this.emoteTime = 1.65;
    this.captainLife?.cancelFidget();
    if (this.jump < 0.02 && ['taunt', 'dizzy', 'question'].includes(emoteId)) this.rise = 1.2;
    this.squash.kick(2.8);
  }

  clearHeroEmote(): void {
    this.emote = null;
    this.emoteTime = 0;
    this.rise = this.jump = 0;
  }

  /** 窄视角让角色保持近似设定图的比例，锚点按屏宽计算，避免超宽屏上压住按钮。 */
  snapCamera(): void {
    const wardrobe = this.focus === 'brawlers';
    const result = this.focus === 'win' || this.focus === 'loss';
    const pin = this.focus === 'events' ? this.mapPin : null;
    const aspect = Math.max(1, view.w) / Math.max(1, view.h);
    const x = pin ? pin.x : result ? 0.305 : wardrobe ? 0.30 : 0.38;
    const y = pin ? pin.y - 0.5 - pin.size * 0.07 : wardrobe ? 0.36 : result ? 0.34 : 0.325;
    // 选关是俯视沙盘。用脚底到相机的实际深度投影，换岛和切宽屏后不滑出定位圈。
    const pitch = pin ? 0.36 : 0.089;
    const sin = Math.sin(pitch), cos = Math.cos(pitch);
    const center = FRAME_H * y / (cos - sin * y * FRAME_H / DISTANCE);
    const depthRatio = 1 + center * sin / DISTANCE;
    const lookX = (0.5 - x) * FRAME_H * aspect * depthRatio;
    const lookY = PLAZA_Y + center;
    CAM.fov = FOV;
    CAM.look.set(lookX, lookY, 0);
    CAM.base.set(lookX, lookY + DISTANCE * sin, DISTANCE * cos);
    CAM.off.set(0, 0, 0);
    CAM.kick.set(0, 0, 0);
    CAM.shift = CAM.zoom = 0;
    camera.fov = CAM.fov;
    camera.aspect = aspect;
    camera.position.copy(CAM.base);
    camera.lookAt(CAM.look);
    camera.clearViewOffset();
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
  }

  update(dt: number, time: number, focus: PlazaFocusMode): void {
    const step = clamp(dt, 0, 0.05);
    const wardrobe = focus === 'brawlers';
    const won = focus === 'win';
    const result = won || focus === 'loss';
    const pin = focus === 'events' ? this.mapPin : null;
    if (!this.focus || scene.background !== this.currentBg) this.previousBg = scene.background;
    if (this.focus !== focus) {
      this.stageTime = 0;
      this.focus = focus;
      this.clearHeroEmote();
      this.captainLife?.cancelFidget();
      this.poseAmount = 1;
      this.lastYaw = this.heroYaw = 0.18;
      this.yawVelocity = 0;
    }
    this.stageTime += step;
    islandBackdrop(scene, wardrobe ? 'wardrobe' : result ? 'win' : focus === 'events' ? 'map' : 'home');
    this.currentBg = scene.background;
    this.snapCamera();
    const rig = this.captainRig;
    const life = this.captainLife;
    this.root.visible = !!pin || wardrobe || result || focus === 'home';
    if (!this.root.visible || !rig || !life) return;
    this.marker.visible = !!pin;
    if (pin) {
      this.marker.scale.setScalar(pin.size * FRAME_H * 0.46);
      this.marker.position.set(0,0.001,0.012);
    }
    this.receiver.material.opacity = pin ? 0.16 : 0.28;

    const turn = step > 0 ? clamp((this.heroYaw - this.lastYaw) / step, -5, 5) : 0;
    this.lastYaw = this.heroYaw;
    this.yawVelocity = dampExp(this.yawVelocity, turn, 10, step);
    if (this.jump > 0 || this.rise > 0) {
      this.rise -= 12 * step;
      this.jump += this.rise * step;
      if (this.jump <= 0) {
        this.jump = this.rise = 0;
        this.squash.kick(-2.6);
        life.triggerBlink();
      }
    }
    this.emoteTime = Math.max(0, this.emoteTime - step);
    if (!this.emoteTime) this.emote = null;

    const portrait = Math.min(1, view.w / Math.max(view.h, 1) / 1.36);
    const fill = pin ? pin.size : (result ? 0.69 : wardrobe ? 0.65 : 0.714) * portrait;
    // 大特写下缩短挥手跳和大笑的起伏，给帽檐和冠羽留出上边距。
    const emoteProgress = 1 - this.emoteTime / 1.65;
    const room = this.emote ? 1 - fadeEnvelope(emoteProgress) * 0.055 : 1;
    const scale = FRAME_H * fill * room / this.height;
    this.actor.scale.setScalar(scale);
    this.actor.position.y = this.jump;
    const glance = Math.pow(Math.max(0, Math.sin(this.stageTime * 1.12 - 1.6)), 9);
    updateShowcaseRig(rig, life, step, time, {
      baseYaw: pin ? 0.36 : result ? 0.20 : this.heroYaw,
      yawVel: this.yawVelocity,
      emote: this.emote,
      emoteProgress,
      jumpY: this.jump,
      squash: this.squash.step(0, step),
      lookAtYaw: glance * 0.27,
      intensity: result ? 0.22 : 0.66,
    });
    if (this.emote) {
      rig.turnGroup.position.y *= 0.38;
      const sy = rig.turnGroup.scale.y;
      if (sy > 1) rig.turnGroup.scale.y = 1 + (sy - 1) * 0.42;
    }
    const lift = this.jump + scale * rig.turnGroup.position.y;
    this.contact.scale.setScalar(scale * (1 - lift * 0.7));
    this.contact.material.opacity = clamp(1 - lift * 3, 0.26, 1);
    this.contact.position.z = 0.055 * scale;
    this.contact.rotation.x = pin ? 0 : 0.12;
    if (won) this.raiseCup(rig, time);
    else this.cup.removeFromParent();
    this.poseAmount = dampExp(this.poseAmount, this.emote || lift > 0.02 ? 0 : 1, 12, step);
    this.pose(rig, time, glance, this.poseAmount);
  }

  private pose(rig: WormRig, time: number, glance: number, amount: number): void {
    const { wingL, wingR, head } = rig.bones;
    const lost = this.focus === 'loss';
    const won = this.focus === 'win';
    const choosing = this.focus === 'brawlers';
    const idle = Math.cos(time * 1.7);
    if (rig.isDuckov) {
      // 颅穹用顶点骨骼，眼睛和喙用实体枢轴，两处同步叠加歪头的角度。
      const u = rig.solidMat.rigUniforms;
      const roll = ((lost ? -0.14 : won ? 0.21 : 0.145) + 0.025 * idle - glance * 0.06) * amount;
      const pitch = (lost ? 0.24 : -0.034) * amount;
      const shift = -roll * (rig.bird === 'goose' ? 0.118 : 0.030);
      u.uSpineRot.value.z += roll;
      u.uSpineRot.value.x += pitch;
      u.uSpineShift.value.x += shift;
      head.position.x += shift;
      head.rotation.z += roll;
      head.rotation.x += pitch;
      if (won || choosing) {
        const step = (won ? 0.92 + 0.06 * idle : Math.pow(Math.max(0, idle), 2)) * amount;
        const foot = u.uFootL.value;
        foot.x -= 0.83 * step;
        foot.y += 0.052 * step;
        foot.z += 0.036 * step;
        foot.w += 0.03 * step;
      }
    }
    if (wingL && wingR) {
      if (choosing) {
        const open = (0.87 + 0.12 * idle) * amount;
        wingL.rotation.z += open;
        wingR.rotation.z -= open;
      } else if (!lost) {
        // 收翅，挺肚，偶尔朝水里的对手瞥一眼。
        if (!won) wingL.rotation.x += 0.34 * amount;
        wingR.rotation.x += 0.34 * amount;
      }
    }
  }

  private raiseCup(rig: WormRig, time: number): void {
    const grip = rig.wingGripL, wing = rig.bones.wingL;
    if (!grip || !wing) return;
    if (this.cup.parent !== grip) grip.add(this.cup);
    const rise = THREE.MathUtils.smoothstep(this.stageTime, 0, 0.46);
    const tilt = rise * (0.74 + 0.05 * Math.sin(time * 3.8));
    // 沿真实翼尖抬杯，抵消翼骨旋转，保持杯口朝上。
    this.gripDirection.set(Math.cos(tilt), Math.sin(tilt), 0.22).normalize();
    wing.quaternion.setFromUnitVectors(this.neutralGrip.copy(grip.position).normalize(), this.gripDirection);
    this.cup.quaternion.copy(wing.quaternion).invert();
    const scale = this.height / 0.82;
    // 抬起前杯座先略低贴着翼尖。队长的翼尖比其余五位更薄。
    const gripHeight = 0.022 + (0.013 + rise * 0.006) * scale - (this.shownHeroId === 'snowball' ? 0.012 : 0);
    this.cup.position.set(0.036, gripHeight, 0.028).applyQuaternion(this.cup.quaternion);
    this.cup.quaternion.multiply(this.cupRotation.setFromAxisAngle(CUP_UP, -0.19));
    this.cup.scale.setScalar(scale);
  }

  hide(): void {
    this.root.visible = false;
    if (this.focus && scene.background === this.currentBg) scene.background = this.previousBg;
    this.previousBg = this.currentBg = null;
    this.focus = undefined;
  }

  dispose(): void {
    this.hide();
    this.cup.removeFromParent();
    this.captainRig?.dispose();
    for (const child of [this.receiver, this.contact, this.marker, ...this.cup.children]) {
      const mesh = child as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.sun.shadow.dispose();
    this.root.removeFromParent();
  }
}
