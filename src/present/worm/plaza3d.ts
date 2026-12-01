// 《嘎嘎乱炸》A1 荒野乱斗风高精度 3D 海岸阳光广场舞台 + B1 战术机库舞台 + B4 三阶变形爆裂宝箱舞台（PlazaStage）
// - 独立暖阳实时投影灯光组：彻底隔离熔岩/锈坞战斗环境色污染，角色与椰树在金色转盘与阳光草坪投下清晰实时阴影
// - 动态海岛生机：海浪泡沫滚动、8 羽双色椰叶随海风摇曳、圆润多球体云团缓飘、红白条纹露营帐篷、战旗飘动与海面帆船摇摆
// - 三阶变形 3D 宝箱：蓝箱 -> 紫箱 -> 史诗金箱整套装甲切换 + 真实五角立体金星锁扣 + 新英雄向前跃出落地展示（绝不卡箱穿模）
import * as THREE from 'three';
import {
  HERO_IDS,
  HERO_SPECS,
  rollStarrChestPlan,
  type ChestRewardResult,
  type HeroId,
  type SaveData,
} from '../../core/worm/campaign';
import {
  STARR_TIERS,
  STARR_TIER_ORDER,
  type CosmeticRarity,
  type EmoteId,
  type GraveId,
} from '../../core/worm/cosmetics';
import { makeCanvas } from '../../platform/index';
import { scene, V3 } from '../engine/world';
import { fxFlare, fxRing, fxSparks } from '../fx/fx';
import { getContactShadowTex, getRenderLookPreset, type RenderLookPreset } from '../look/pbr';
import { Spring } from '../ui3d/vox';
import { getBrawlBackdropTexture } from './brawlUiKit';
import {
  WALNUT,
  buildBlocks,
  buildLampBlocks,
  disposeUi,
  matLamp,
  type BoxSpec,
  type OctSpec,
} from './uiKit';
import { buildWormRig, type WormRig } from './wormBody';

export const PLAZA_Y = 62.0;

export type PlazaFocusMode = 'home' | 'brawlers' | 'events' | 'quests' | 'chest';

const GRASS_HI = 0x76c954;
const GRASS_MID = 0x56ad3c;
const GRASS_DEEP = 0x3b842b;
const STONE_TOP = 0xe8decb;
const STONE_MID = 0xc9b9a3;
const STONE_DEEP = 0x9c8b76;
const GOLD_BRIGHT = 0xffe44d;
const GOLD_MID = 0xf5a311;
const GOLD_DEEP = 0xb86404;
const CYAN_GLOW = 0x24f5ff;

function makeSkyTexture(): THREE.CanvasTexture {
  const c = makeCanvas(64, 256);
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#095cd6');
  grad.addColorStop(0.42, '#1f91f5');
  grad.addColorStop(0.78, '#66d4ff');
  grad.addColorStop(1.0, '#c8f6ff');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 256);
  const tex = new THREE.CanvasTexture(c as HTMLCanvasElement);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSeaTexture(): THREE.CanvasTexture {
  const c = makeCanvas(256, 256);
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#087cc7');
  grad.addColorStop(0.52, '#11bae0');
  grad.addColorStop(0.86, '#3ee4ee');
  grad.addColorStop(0.95, '#9ef8ff');
  grad.addColorStop(1.0, '#ffffff');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);

  g.fillStyle = 'rgba(255, 255, 255, 0.34)';
  for (let i = 0; i < 34; i++) {
    const rx = ((i * 67) % 224) + 6;
    const ry = ((i * 43) % 218) + 14;
    const rw = 16 + (i % 5) * 10;
    g.fillRect(rx, ry, rw, 3);
  }
  // 浪花白边
  g.fillStyle = 'rgba(255, 255, 255, 0.85)';
  g.fillRect(0, 243, 256, 13);

  const tex = new THREE.CanvasTexture(c as HTMLCanvasElement);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(4, 1);
  return tex;
}

function makeLawnTexture(): THREE.CanvasTexture {
  const c = makeCanvas(512, 512);
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const rg = g.createRadialGradient(256, 276, 28, 256, 276, 310);
  rg.addColorStop(0.0, '#8dd466');
  rg.addColorStop(0.52, '#66b848');
  rg.addColorStop(1.0, '#469135');
  g.fillStyle = rg;
  g.fillRect(0, 0, 512, 512);

  // 荒野阳光修剪草坪条纹 + 暖阳斑驳光晕
  g.fillStyle = 'rgba(255, 252, 214, 0.11)';
  for (let i = 0; i < 8; i++) {
    g.fillRect(0, i * 64, 512, 28);
  }
  g.fillStyle = 'rgba(42, 112, 30, 0.11)';
  for (let k = 0; k < 28; k++) {
    const gx = (k * 97) % 490;
    const gy = (k * 131) % 490;
    g.fillRect(gx, gy, 8, 16);
  }
  const tex = new THREE.CanvasTexture(c as HTMLCanvasElement);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeHangarFloorTexture(): THREE.CanvasTexture {
  const c = makeCanvas(256, 256);
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const rg = g.createRadialGradient(96, 136, 16, 128, 136, 180);
  rg.addColorStop(0, '#1d448f');
  rg.addColorStop(0.6, '#102659');
  rg.addColorStop(1, '#081330');
  g.fillStyle = rg;
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = 'rgba(84, 178, 255, 0.18)';
  g.lineWidth = 2;
  for (let i = 0; i <= 256; i += 32) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i, 256);
    g.moveTo(0, i);
    g.lineTo(256, i);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c as HTMLCanvasElement);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSunburstBackdropTexture(): THREE.CanvasTexture {
  const c = makeCanvas(512, 384);
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const cx = 256;
  const cy = 196;
  const rg = g.createRadialGradient(cx, cy, 12, cx, cy, 320);
  rg.addColorStop(0, '#49c6ff');
  rg.addColorStop(0.45, '#1c63e8');
  rg.addColorStop(1, '#0b2370');
  g.fillStyle = rg;
  g.fillRect(0, 0, 512, 384);

  g.save();
  g.translate(cx, cy);
  const rays = 18;
  for (let i = 0; i < rays; i++) {
    const a0 = (i / rays) * Math.PI * 2;
    const a1 = a0 + Math.PI / rays;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(Math.cos(a0) * 420, Math.sin(a0) * 420);
    g.lineTo(Math.cos(a1) * 420, Math.sin(a1) * 420);
    g.closePath();
    g.fillStyle = 'rgba(120, 224, 255, 0.15)';
    g.fill();
  }
  g.restore();

  const tex = new THREE.CanvasTexture(c as HTMLCanvasElement);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeRadialRayTexture(): THREE.CanvasTexture {
  const c = makeCanvas(64, 256);
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const grad = g.createLinearGradient(0, 256, 0, 0);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.18, 'rgba(255,255,255,0.85)');
  grad.addColorStop(0.65, 'rgba(255,255,255,0.42)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.beginPath();
  g.moveTo(26, 256);
  g.lineTo(38, 256);
  g.lineTo(62, 0);
  g.lineTo(2, 0);
  g.closePath();
  g.fill();
  const tex = new THREE.CanvasTexture(c as HTMLCanvasElement);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createExtrudedStarGeo(outerR: number, innerR: number, depth: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: depth * 0.22,
    bevelSize: outerR * 0.08,
    bevelSegments: 1,
  });
  geo.center();
  return geo;
}

export class PlazaStage {
  readonly root = new THREE.Group();

  private lightGroup = new THREE.Group();
  private hemiLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private skyMat!: THREE.MeshBasicMaterial;
  private seaMat!: THREE.MeshBasicMaterial;
  private lawnMat!: THREE.MeshStandardMaterial;
  private foliageMat!: THREE.MeshLambertMaterial;
  private outdoorGroup = new THREE.Group();
  private hangarPropsGroup = new THREE.Group();
  private pedestalGroup = new THREE.Group();
  private goldPedestalMesh!: THREE.Object3D;
  private steelPedestalMesh!: THREE.Object3D;
  private turntableRing = new THREE.Group();

  private seaTex!: THREE.CanvasTexture;
  private palmFronds: THREE.Object3D[] = [];
  private bannerCloth!: THREE.Group;
  private boatGroup = new THREE.Group();
  private cloudGroups: Array<{ group: THREE.Group; baseX: number; speed: number }> = [];
  private lawnFoliageMesh!: THREE.InstancedMesh;
  private lawnFoliageBase: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; ry: number; sway: number }> = [];
  private _folM4 = new THREE.Matrix4();
  private _folPos = new THREE.Vector3();
  private _folQuat = new THREE.Quaternion();
  private _folEuler = new THREE.Euler();
  private _folScl = new THREE.Vector3();
  private chestRayMats: THREE.MeshBasicMaterial[] = [];
  private preCommittedChestResult: ChestRewardResult | null = null;

  private backdropPlane: THREE.Mesh;
  private backdropMat: THREE.MeshBasicMaterial;
  private proceduralSunburstTex: THREE.CanvasTexture;
  private hangarFloor: THREE.Mesh;

  private captainAnchor = new THREE.Group();
  private captainRig: WormRig | null = null;
  private captainShadow: THREE.Mesh;
  private shownHeroId: HeroId | null = null;

  private squadGroup = new THREE.Group();
  private squadRigs: WormRig[] = [];
  private squadShadows: THREE.Mesh[] = [];
  private squadSig = '';

  // Supercell 标准 5 档 4 击变形 3D 星徽箱舞台组 + B1 个性装扮阵亡墓碑展示台
  private chestStage = new THREE.Group();
  private chestBody = new THREE.Group();
  private chestLidPivot = new THREE.Group();
  private chestTierBodies!: Record<CosmeticRarity, THREE.Object3D>;
  private chestTierLids!: Record<CosmeticRarity, THREE.Object3D>;
  private chestFrontStars: THREE.Mesh[] = [];
  private chestEmblemStar: THREE.Mesh;
  private chestGlowRing: THREE.Mesh;
  private chestSunburst: THREE.Group;
  private rewardHeroAnchor = new THREE.Group();
  private rewardHeroRig: WormRig | null = null;

  private gravePreviewGroup = new THREE.Group();
  private gravePreviewMeshes!: Record<GraveId, THREE.Object3D>;
  private shownGraveId: GraveId = 'classic';
  showGravePreview = false;

  heroYaw = 0.24;
  private jumpY = 0;
  private jumpVy = 0;
  private emoteTimer = 0;
  private activePreviewEmote: EmoteId | null = 'laugh';
  private squashSp = new Spring(320, 16);

  chestActive = false;
  chestTapCount = 0;
  readonly chestMaxTaps = 4;
  chestOpened = false;
  chestVisualTier: CosmeticRarity = 'rare';
  chestSwellLevel = 0;
  chestLastUpgraded = false;
  chestResult: ChestRewardResult | null = null;
  private chestPlan = rollStarrChestPlan();
  private chestDropY = 0;
  private chestDropVy = 0;
  private chestSquashSp = new Spring(340, 15);
  private chestLidAngle = 0;
  private rewardPopT = 0;

  private disposables: Array<{ dispose(): void }> = [];

  constructor() {
    this.root.name = 'supercell_plaza_stage';
    this.root.position.set(0, PLAZA_Y, 0);
    this.root.visible = false;
    scene.add(this.root);

    // 1. 专属广场阳光投影灯光组（支持五套画风实时热切换，彻底隔离战斗场景光色污染）
    const lp = getRenderLookPreset().plaza;
    this.hemiLight = new THREE.HemisphereLight(lp.hemiSky, lp.hemiGround, lp.hemiInt);
    this.sunLight = new THREE.DirectionalLight(lp.sunCol, lp.sunInt);
    this.sunLight.position.set(-3.2, 5.8, 4.4);
    this.sunLight.target.position.set(0, 0.25, 0.35);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 0.5;
    this.sunLight.shadow.camera.far = 16;
    this.sunLight.shadow.camera.left = -3.8;
    this.sunLight.shadow.camera.right = 3.8;
    this.sunLight.shadow.camera.top = 3.8;
    this.sunLight.shadow.camera.bottom = -2.6;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.018;
    this.sunLight.shadow.radius = 3.0;

    this.rimLight = new THREE.DirectionalLight(lp.rimCol, lp.rimInt);
    this.rimLight.position.set(3.4, 2.8, -2.6);
    this.rimLight.target.position.set(0, 0.5, 0.4);
    this.lightGroup.add(this.hemiLight, this.sunLight, this.sunLight.target, this.rimLight, this.rimLight.target);
    this.root.add(this.lightGroup);

    this.chestSunburst = new THREE.Group();
    const starGeo = createExtrudedStarGeo(0.20, 0.09, 0.07);
    const starGoldMat = new THREE.MeshStandardMaterial({
      color: 0xffdf38,
      emissive: 0xff9400,
      emissiveIntensity: 0.35,
      roughness: 0.22,
      metalness: 0.86,
    });
    this.chestEmblemStar = new THREE.Mesh(starGeo, starGoldMat);
    this.chestGlowRing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.76, 0.86, 0.04, 24),
      matLamp(0x28d8ff, 1.6),
    );
    this.disposables.push(starGeo, starGoldMat, this.chestGlowRing.geometry);

    const shadowGeo = new THREE.PlaneGeometry(1.22, 0.90);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: getContactShadowTex(),
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    this.disposables.push(shadowGeo, shadowMat);
    this.captainShadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.captainShadow.position.set(0, 0.248, 0.52);

    this.proceduralSunburstTex = makeSunburstBackdropTexture();
    this.backdropMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      depthWrite: false,
      toneMapped: false,
    });
    const bgGeo = new THREE.PlaneGeometry(13.2, 6.8);
    this.backdropPlane = new THREE.Mesh(bgGeo, this.backdropMat);
    this.backdropPlane.position.set(0.65, 1.15, -2.35);
    this.backdropPlane.visible = false;

    const hangarFloorTex = makeHangarFloorTexture();
    const floorGeo = new THREE.PlaneGeometry(14, 7).rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshBasicMaterial({
      map: hangarFloorTex,
      toneMapped: false,
    });
    this.hangarFloor = new THREE.Mesh(floorGeo, floorMat);
    this.hangarFloor.position.set(0, 0.01, -0.2);
    this.hangarFloor.visible = false;
    this.disposables.push(this.proceduralSunburstTex, bgGeo, this.backdropMat, hangarFloorTex, floorGeo, floorMat);
    this.root.add(this.backdropPlane, this.hangarFloor);

    this.root.add(this.outdoorGroup);
    this.root.add(this.hangarPropsGroup);
    this.root.add(this.pedestalGroup);
    this.root.add(this.captainShadow);

    this.buildSkyAndOcean();
    this.buildPuffyClouds();
    this.buildIslandDeck();
    this.buildPropsWithAngles();
    this.buildHangarProps();
    this.buildTurntable();
    this.buildSupplyChestStage();

    this.captainAnchor.position.set(0, 0.245, 0.52);
    this.root.add(this.captainAnchor);
    this.outdoorGroup.add(this.squadGroup);
    this.applyRenderLook(getRenderLookPreset());
  }

  /** 实时切换广场灯光与地面/海天画风调色 */
  applyRenderLook(preset: RenderLookPreset): void {
    const p = preset.plaza;
    this.hemiLight.color.setHex(p.hemiSky);
    this.hemiLight.groundColor.setHex(p.hemiGround);
    this.hemiLight.intensity = p.hemiInt;
    this.sunLight.color.setHex(p.sunCol);
    this.sunLight.intensity = p.sunInt;
    this.rimLight.color.setHex(p.rimCol);
    this.rimLight.intensity = p.rimInt;
    if (this.lawnMat) this.lawnMat.color.setHex(p.lawnTint);
    if (this.foliageMat) this.foliageMat.color.setHex(p.foliageTint);
    if (this.skyMat) this.skyMat.color.setHex(p.skyTint);
    if (this.seaMat) this.seaMat.color.setHex(p.seaTint);
  }

  private buildSkyAndOcean(): void {
    const skyTex = makeSkyTexture();
    this.skyMat = new THREE.MeshBasicMaterial({
      map: skyTex,
      depthWrite: false,
      toneMapped: false,
    });
    const skyMesh = new THREE.Mesh(new THREE.PlaneGeometry(42, 15), this.skyMat);
    skyMesh.position.set(0, 4.2, -16.8);
    this.disposables.push(skyTex, this.skyMat, skyMesh.geometry);
    this.outdoorGroup.add(skyMesh);

    this.seaTex = makeSeaTexture();
    this.seaMat = new THREE.MeshBasicMaterial({
      map: this.seaTex,
      toneMapped: false,
    });
    const seaMesh = new THREE.Mesh(new THREE.PlaneGeometry(38, 15.4).rotateX(-Math.PI / 2), this.seaMat);
    seaMesh.position.set(0, 0.04, -8.8);
    this.disposables.push(this.seaTex, this.seaMat, seaMesh.geometry);
    this.outdoorGroup.add(seaMesh);

    const lawnTex = makeLawnTexture();
    this.lawnMat = new THREE.MeshStandardMaterial({
      map: lawnTex,
      roughness: 0.74,
      metalness: 0.02,
    });
    const lawnMesh = new THREE.Mesh(new THREE.BoxGeometry(12.6, 0.28, 5.0), this.lawnMat);
    lawnMesh.position.set(0, -0.11, 0.45);
    lawnMesh.receiveShadow = true;
    this.disposables.push(lawnTex, this.lawnMat, lawnMesh.geometry);
    this.outdoorGroup.add(lawnMesh);
  }

  private buildPuffyClouds(): void {
    const puffGeo = new THREE.IcosahedronGeometry(1, 2);
    const whiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    const shadeMat = new THREE.MeshBasicMaterial({ color: 0xd8eeff, toneMapped: false });
    this.disposables.push(puffGeo, whiteMat, shadeMat);

    const specs: Array<{ x: number; y: number; z: number; sc: number; spd: number }> = [
      { x: -3.6, y: 1.98, z: -12.6, sc: 0.48, spd: 0.07 },
      { x: 0.35, y: 1.92, z: -12.4, sc: 0.50, spd: 0.055 },
      { x: 3.85, y: 2.02, z: -12.0, sc: 0.54, spd: 0.065 },
    ];
    for (const sp of specs) {
      const g = new THREE.Group();
      g.position.set(sp.x, sp.y, sp.z);
      const puffs: Array<[number, number, number, number, number, boolean]> = [
        [0, -0.12, -0.05, 1.55, 0.52, true],
        [-0.65, 0.02, 0.02, 0.85, 0.58, false],
        [0, 0.18, 0.05, 1.05, 0.72, false],
        [0.68, 0.04, 0.02, 0.82, 0.56, false],
      ];
      for (const [px, py, pz, sx, sy, isShade] of puffs) {
        const m = new THREE.Mesh(puffGeo, isShade ? shadeMat : whiteMat);
        m.position.set(px * sp.sc, py * sp.sc, pz * sp.sc);
        m.scale.set(sx * sp.sc, sy * sp.sc, 0.45 * sp.sc);
        g.add(m);
      }
      this.outdoorGroup.add(g);
      this.cloudGroups.push({ group: g, baseX: sp.x, speed: sp.spd });
    }
  }

  private buildIslandDeck(): void {
    const boxes: BoxSpec[] = [
      // 1. 左后与右后双层灰白倒角石阶助威台
      [-0.90, 0.08, 1.08, 0.20, -0.72, 0.94, STONE_DEEP],
      [-0.90, 0.22, 0.88, 0.14, -0.74, 0.78, STONE_MID],
      [-0.90, 0.31, 0.80, 0.05, -0.74, 0.72, STONE_TOP],

      [0.88, 0.08, 1.08, 0.20, -0.72, 0.94, STONE_DEEP],
      [0.88, 0.22, 0.88, 0.14, -0.74, 0.78, STONE_MID],
      [0.88, 0.31, 0.80, 0.05, -0.74, 0.72, STONE_TOP],

      // 2. 左下与右下柔和鹅卵石（移除左下突兀绿方柱，改为后续单 Draw Call 300+ 簇摇曳草叶与雏菊花海！）
      [-1.42, 0.06, 0.30, 0.12, 1.95, 0.26, STONE_MID],
      [-1.38, 0.11, 0.20, 0.07, 1.93, 0.18, STONE_TOP],
      [1.46, 0.07, 0.34, 0.14, 1.68, 0.28, STONE_MID],
      [1.50, 0.13, 0.22, 0.08, 1.66, 0.20, STONE_TOP],

      // 3. 左侧精致小号木架战旗立柱（推后并缩小 45%，衬托棕榈树不抢英雄坞视觉）
      [-1.88, 0.56, 0.05, 1.05, -2.25, 0.05, 0x824c26],
      [-1.58, 0.56, 0.05, 1.05, -2.25, 0.05, 0x824c26],
      [-1.73, 1.04, 0.42, 0.06, -2.25, 0.06, 0xa86838],

      // 4. 远景右后方礁石草坪灯塔海岛（内收并推远至 x=3.25, z=-11.6，确保整座灯塔完整入画不被右边缘切断！）
      [3.25, 0.18, 1.56, 0.44, -11.6, 0.96, STONE_MID],
      [3.02, 0.12, 1.10, 0.32, -11.3, 0.76, STONE_DEEP],
      [3.25, 0.43, 1.42, 0.10, -11.6, 0.88, GRASS_MID],
      [2.82, 0.62, 0.06, 0.28, -11.5, 0.06, 0x8a5229],
      [2.82, 0.78, 0.30, 0.09, -11.5, 0.30, GRASS_HI],
      [3.68, 0.60, 0.06, 0.26, -11.6, 0.06, 0x8a5229],
      [3.68, 0.75, 0.28, 0.09, -11.6, 0.28, GRASS_HI],
      // 五层完整红白海岸灯塔
      [3.32, 0.60, 0.26, 0.26, -11.6, 0.26, 0xf7faff],
      [3.32, 0.80, 0.23, 0.18, -11.6, 0.23, 0xe3342b],
      [3.32, 0.97, 0.20, 0.18, -11.6, 0.20, 0xf7faff],
      [3.32, 1.12, 0.24, 0.08, -11.6, 0.24, 0x2c3b59],
      [3.32, 1.22, 0.16, 0.12, -11.6, 0.16, 0xfff59e],
      [3.32, 1.33, 0.20, 0.09, -11.6, 0.20, 0xe3342b],

      // 5. 右侧露营补给木箱与蓝油桶
      [2.26, 0.18, 0.30, 0.30, -0.45, 0.30, 0xa36634],
      [2.26, 0.34, 0.32, 0.05, -0.45, 0.32, 0xc9884e],
      [2.02, 0.14, 0.20, 0.24, -0.32, 0.20, 0x2b62b5],
    ];

    const deckMesh = buildBlocks(boxes);
    deckMesh.castShadow = true;
    deckMesh.receiveShadow = true;
    this.outdoorGroup.add(deckMesh);

    // 单 Draw Call 铺设 240 簇三叶扇形微缩嫩草簇与贴地小雏菊（告别高耸圆锥体，保持草坪精致清爽！）
    const mkBlade = (tx: number, tz: number, rz: number, ry: number, h: number) => {
      const g = new THREE.BoxGeometry(0.018, h, 0.01).translate(0, h * 0.5, 0);
      g.rotateZ(rz);
      g.rotateY(ry);
      g.translate(tx, 0, tz);
      return g.toNonIndexed();
    };
    const parts = [
      mkBlade(0, 0, 0.04, 0, 0.072),
      mkBlade(-0.016, 0.008, 0.34, 0.55, 0.058),
      mkBlade(0.016, -0.008, -0.32, -0.55, 0.062),
    ];
    const totalFloats = parts.reduce((acc, g) => acc + g.attributes.position.array.length, 0);
    const posArr = new Float32Array(totalFloats);
    const nrmArr = new Float32Array(totalFloats);
    let off = 0;
    for (const g of parts) {
      posArr.set(g.attributes.position.array as Float32Array, off);
      nrmArr.set(g.attributes.normal.array as Float32Array, off);
      off += g.attributes.position.array.length;
      g.dispose();
    }
    const bladeGeo = new THREE.BufferGeometry();
    bladeGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    bladeGeo.setAttribute('normal', new THREE.BufferAttribute(nrmArr, 3));
    this.foliageMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const TOTAL_FOLIAGE = 240;
    this.lawnFoliageMesh = new THREE.InstancedMesh(bladeGeo, this.foliageMat, TOTAL_FOLIAGE);
    this.lawnFoliageMesh.receiveShadow = true;
    this.disposables.push(bladeGeo, this.foliageMat);
    const cTmp = new THREE.Color();
    let fIdx = 0;
    let seed = 0x517cc1b7;
    const nextRnd = () => {
      seed = (Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x165667b1) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 420 && fIdx < TOTAL_FOLIAGE; i++) {
      const fx = (nextRnd() - 0.5) * 6.4;
      const fz = -1.55 + nextRnd() * 2.95;
      // 避开中央黄金八角转台与后排石阶区域
      if (Math.hypot(fx, fz - 0.52) < 1.18) continue;
      if (Math.abs(fx) > 0.36 && Math.abs(fx) < 1.48 && fz < -0.15 && fz > -1.28) continue;
      const isDaisy = fIdx % 8 === 0;
      const sx = isDaisy ? 1.68 : 0.88 + nextRnd() * 0.48;
      const sy = isDaisy ? 0.22 : 0.72 + nextRnd() * 0.45;
      const ry = nextRnd() * Math.PI * 2;
      const fy = isDaisy ? 0.016 : 0.012;
      this.lawnFoliageBase.push({ x: fx, y: fy, z: fz, sx, sy, sz: sx, ry, sway: isDaisy ? 0.02 : 0.07 });
      this._folPos.set(fx, fy, fz);
      this._folEuler.set(0, ry, 0);
      this._folQuat.setFromEuler(this._folEuler);
      this._folScl.set(sx, sy, sx);
      this._folM4.compose(this._folPos, this._folQuat, this._folScl);
      this.lawnFoliageMesh.setMatrixAt(fIdx, this._folM4);
      cTmp.setHex(
        isDaisy
          ? fIdx % 18 === 0
            ? 0xffe44d
            : 0xffffff
          : fIdx % 3 === 0
            ? 0x8ef542
            : fIdx % 3 === 1
              ? 0x62db2c
              : 0x46b81e,
      );
      this.lawnFoliageMesh.setColorAt(fIdx, cTmp);
      fIdx++;
    }
    this.lawnFoliageMesh.count = fIdx;
    this.lawnFoliageMesh.instanceMatrix.needsUpdate = true;
    if (this.lawnFoliageMesh.instanceColor) this.lawnFoliageMesh.instanceColor.needsUpdate = true;
    this.outdoorGroup.add(this.lawnFoliageMesh);

    // 可随海风轻轻摆动的小巧红底金鸭战旗
    this.bannerCloth = new THREE.Group();
    this.bannerCloth.position.set(-1.73, 1.01, -2.25);
    const clothMesh = buildBlocks([
      [0, -0.22, 0.28, 0.44, 0, 0.03, 0xe83d30],
      [-0.07, -0.47, 0.10, 0.08, 0, 0.03, 0xe83d30],
      [0.07, -0.47, 0.10, 0.08, 0, 0.03, 0xe83d30],
      [0, -0.21, 0.12, 0.10, 0.02, 0.03, GOLD_BRIGHT],
      [0.03, -0.15, 0.07, 0.07, 0.02, 0.03, GOLD_BRIGHT],
    ]);
    this.bannerCloth.add(clothMesh);
    this.outdoorGroup.add(this.bannerCloth);

    // 海面随波轻晃的白帆船
    this.boatGroup.position.set(2.42, 0.05, -5.2);
    const boatMesh = buildBlocks([
      [0, 0.04, 0.52, 0.13, 0, 0.24, 0xe04f28],
      [0, 0.11, 0.46, 0.04, 0, 0.20, 0xfff5e0],
      [0, 0.40, 0.05, 0.68, 0, 0.05, WALNUT],
      [0.08, 0.42, 0.32, 0.54, 0.02, 0.04, 0xffffff],
      [-0.12, 0.36, 0.20, 0.40, 0.02, 0.04, 0xf0f7ff],
    ]);
    this.boatGroup.add(boatMesh);
    this.outdoorGroup.add(this.boatGroup);
  }

  private buildPropsWithAngles(): void {
    // 左侧丰茂热带弧形椰子树：适度退后让 8 片翠绿羽叶完整舒展在左上画面内！
    const palmGroup = new THREE.Group();
    palmGroup.position.set(-2.38, -0.05, -2.05);
    const trunkSegs: BoxSpec[] = [];
    for (let i = 0; i < 8; i++) {
      trunkSegs.push([
        Math.pow(i / 7, 1.35) * 0.52,
        0.14 + i * 0.22,
        0.26 - i * 0.014,
        0.24,
        0,
        0.26 - i * 0.014,
        i % 2 === 0 ? 0x8f562c : 0xab6c3e,
      ]);
    }
    const crownX = 0.54;
    const crownY = 1.82;
    // 树冠椰果簇
    trunkSegs.push(
      [crownX - 0.06, crownY - 0.06, 0.13, 0.13, 0.08, 0.13, 0x6b3e1d],
      [crownX + 0.08, crownY - 0.05, 0.13, 0.13, 0.06, 0.13, 0x7d4923],
    );
    const trunkMesh = buildBlocks(trunkSegs);
    trunkMesh.castShadow = true;
    palmGroup.add(trunkMesh);

    const frondAngles: Array<[number, number, number]> = [
      [0.12, 0.18, -0.28],
      [-0.10, 0.92, -0.34],
      [0.15, 1.72, -0.30],
      [-0.12, 2.52, -0.36],
      [0.14, -2.95, -0.32],
      [-0.14, -2.15, -0.38],
      [0.10, -1.35, -0.34],
      [-0.08, -0.55, -0.30],
    ];
    for (const [rx, ry, rz] of frondAngles) {
      const f = buildBlocks([
        [0.24, 0.06, 0.48, 0.08, 0, 0.28, GRASS_HI],
        [0.62, -0.02, 0.44, 0.08, 0, 0.32, GRASS_MID],
        [0.96, -0.15, 0.34, 0.07, 0, 0.22, GRASS_DEEP],
      ]);
      f.position.set(crownX, crownY, 0);
      f.rotation.set(rx, ry, rz);
      f.userData.baseRz = rz;
      f.castShadow = true;
      palmGroup.add(f);
      this.palmFronds.push(f);
    }
    this.outdoorGroup.add(palmGroup);

    // 右侧鲜艳红白条纹假日野战帐篷（正侧面均可见饱满红白相间帆布篷顶！）
    const tent = new THREE.Group();
    tent.position.set(1.76, 0.02, -0.95);
    tent.rotation.y = -0.78;

    const tentCore = buildBlocks([
      [0, 0.26, 0.54, 0.48, 0, 0.78, 0xf2e4c9],
      [0, 0.20, 0.22, 0.36, 0.40, 0.04, 0x6e4526],
      [0, 0.72, 0.08, 0.08, 0, 0.96, 0xa86836],
    ]);
    tentCore.castShadow = true;
    tent.add(tentCore);

    const slopeStripes = (side: -1 | 1) => {
      const specs: BoxSpec[] = [];
      for (let s = 0; s < 5; s++) {
        const z = -0.36 + s * 0.18;
        const col = s % 2 === 0 ? 0xe83b2e : 0xfff6e5;
        specs.push([0, 0, 0.64, 0.08, z, 0.18, col]);
      }
      const m = buildBlocks(specs);
      m.position.set(side * 0.21, 0.40, 0);
      m.rotation.z = -side * 0.88;
      m.castShadow = true;
      return m;
    };
    tent.add(slopeStripes(-1), slopeStripes(1));
    this.outdoorGroup.add(tent);
  }

  private buildHangarProps(): void {
    // B1 机库保持纯净深蓝科技背景，不放边缘截断的杂色方块
    this.hangarPropsGroup.visible = false;
  }

  private buildTurntable(): void {
    // 1) A1 海岸阳光黄金八角阶梯展台（升级真实 PBR 高光金属质感！）
    const goldOcts: OctSpec[] = [
      { x: 0, y: 0, z: -0.04, rFront: 0.94, rBack: 1.04, depth: 0.14, color: GOLD_DEEP },
      { x: 0, y: 0, z: 0.055, rFront: 0.82, rBack: 0.92, depth: 0.10, color: GOLD_MID },
      { x: 0, y: 0, z: 0.12, rFront: 0.73, rBack: 0.80, depth: 0.055, color: GOLD_BRIGHT },
      { x: 0, y: 0, z: 0.155, rFront: 0.63, rBack: 0.67, depth: 0.04, color: STONE_DEEP },
    ];
    this.goldPedestalMesh = buildBlocks([], goldOcts);
    const goldPbrMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.28,
      metalness: 0.78,
    });
    this.disposables.push(goldPbrMat);
    this.goldPedestalMesh.traverse(ch => {
      if ((ch as THREE.Mesh).isMesh) (ch as THREE.Mesh).material = goldPbrMat;
    });
    this.goldPedestalMesh.rotation.x = -Math.PI / 2;
    this.goldPedestalMesh.position.set(0, 0.05, 0.52);
    this.goldPedestalMesh.receiveShadow = true;
    this.pedestalGroup.add(this.goldPedestalMesh);

    // 2) B1 机库冷钢蓝钛八角展台
    const steelOcts: OctSpec[] = [
      { x: 0, y: 0, z: -0.04, rFront: 0.84, rBack: 0.92, depth: 0.13, color: 0x162b59 },
      { x: 0, y: 0, z: 0.055, rFront: 0.74, rBack: 0.82, depth: 0.09, color: 0x264c96 },
      { x: 0, y: 0, z: 0.12, rFront: 0.66, rBack: 0.72, depth: 0.05, color: 0x56a8ff },
      { x: 0, y: 0, z: 0.155, rFront: 0.58, rBack: 0.62, depth: 0.04, color: 0x1c3566 },
    ];
    this.steelPedestalMesh = buildBlocks([], steelOcts);
    const steelPbrMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.30,
      metalness: 0.72,
    });
    this.disposables.push(steelPbrMat);
    this.steelPedestalMesh.traverse(ch => {
      if ((ch as THREE.Mesh).isMesh) (ch as THREE.Mesh).material = steelPbrMat;
    });
    this.steelPedestalMesh.rotation.x = -Math.PI / 2;
    this.steelPedestalMesh.position.set(0, 0.05, 0.52);
    this.steelPedestalMesh.visible = false;
    this.pedestalGroup.add(this.steelPedestalMesh);

    // 青色霓虹光环亮度收敛至 1.12，呈现通透宝石青而非过曝惨白
    const cyanDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.57, 0.60, 0.036, 8),
      matLamp(0x1ce6ff, 1.12),
    );
    cyanDisc.rotation.y = Math.PI / 8;
    cyanDisc.position.set(0, 0.228, 0.52);
    this.disposables.push(cyanDisc.geometry);
    this.pedestalGroup.add(cyanDisc);

    const innerRing = new THREE.Mesh(
      new THREE.RingGeometry(0.44, 0.54, 8).rotateX(-Math.PI / 2),
      matLamp(0x98ffff, 1.24),
    );
    innerRing.rotation.y = Math.PI / 8;
    innerRing.position.set(0, 0.249, 0.52);
    this.disposables.push(innerRing.geometry);
    this.pedestalGroup.add(innerRing);

    const lampSpecs: BoxSpec[] = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      lampSpecs.push([
        Math.cos(a) * 0.50,
        Math.sin(a) * 0.50,
        0.13,
        0.05,
        0,
        0.025,
        i % 2 === 0 ? 0xd8ffff : GOLD_BRIGHT,
      ]);
    }
    const ringLamps = buildLampBlocks(lampSpecs, 1.75);
    ringLamps.rotation.x = -Math.PI / 2;
    this.turntableRing.position.set(0, 0.252, 0.52);
    this.turntableRing.add(ringLamps);
    this.pedestalGroup.add(this.turntableRing);
  }

  private buildSupplyChestStage(): void {
    this.chestStage.position.set(0, 0.06, 0.42);
    this.chestStage.scale.setScalar(0.84);
    this.chestStage.visible = false;

    const makeTierBody = (main: number, hi: number, deep: number, trim: number) =>
      buildBlocks([
        [0, 0.28, 1.06, 0.54, 0, 0.80, main],
        [0, 0.28, 0.94, 0.42, 0, 0.83, deep],
        [0, 0.30, 0.86, 0.34, 0, 0.85, hi],
        // 四角厚重金属包角立柱
        [-0.50, 0.28, 0.14, 0.58, 0.38, 0.14, trim],
        [0.50, 0.28, 0.14, 0.58, 0.38, 0.14, trim],
        [-0.50, 0.28, 0.14, 0.58, -0.38, 0.14, trim],
        [0.50, 0.28, 0.14, 0.58, -0.38, 0.14, trim],
        // 底座包边与中腰锁扣横梁
        [0, 0.05, 1.14, 0.11, 0, 0.88, GOLD_DEEP],
        [0, 0.52, 1.10, 0.09, 0, 0.86, trim],
        [0, 0.34, 0.42, 0.34, 0.43, 0.10, trim],
      ]);

    const makeTierLid = (main: number, hi: number, trim: number) =>
      buildBlocks([
        [0, 0.11, 1.10, 0.22, 0.40, 0.84, main],
        [0, 0.24, 0.94, 0.12, 0.40, 0.70, hi],
        [0, 0.31, 0.72, 0.06, 0.40, 0.52, hi],
        [-0.42, 0.14, 0.14, 0.29, 0.40, 0.86, trim],
        [0.42, 0.14, 0.14, 0.29, 0.40, 0.86, trim],
        [0, 0.14, 0.20, 0.29, 0.40, 0.87, trim],
      ]);

    this.chestTierBodies = {
      rare: makeTierBody(0x1db854, 0x4ef582, 0x0e6e30, 0xd8ffe6),
      super_rare: makeTierBody(0x1f7be8, 0x4db5ff, 0x104496, 0xd8e8ff),
      epic: makeTierBody(0x8c2eff, 0xbc6eff, 0x5210a8, GOLD_MID),
      mythic: makeTierBody(0xd91c3c, 0xff5a76, 0x820c22, GOLD_BRIGHT),
      legendary: makeTierBody(0xf5a311, 0xffe44d, 0x9c28e8, GOLD_BRIGHT),
    };
    this.chestTierLids = {
      rare: makeTierLid(0x28cc62, 0x6bff9a, 0xe4ffec),
      super_rare: makeTierLid(0x2685f5, 0x62c4ff, 0xe4f0ff),
      epic: makeTierLid(0x9a3bff, 0xc880ff, GOLD_BRIGHT),
      mythic: makeTierLid(0xe6294b, 0xff708a, 0xffe966),
      legendary: makeTierLid(0xffba1f, 0xfff066, 0xffffff),
    };

    // 微倾 12° 让镜头能同时饱满看到宝箱顶盖斜棱与正脸五角金星！
    this.chestBody.rotation.x = 0.16;
    this.chestBody.add(
      this.chestTierBodies.rare,
      this.chestTierBodies.super_rare,
      this.chestTierBodies.epic,
      this.chestTierBodies.mythic,
      this.chestTierBodies.legendary,
    );

    // 正脸真实五角立体金属金星徽章
    this.chestEmblemStar.position.set(0, 0.34, 0.50);
    this.chestBody.add(this.chestEmblemStar);

    this.chestLidPivot.position.set(0, 0.55, -0.40);
    this.chestLidPivot.add(
      this.chestTierLids.rare,
      this.chestTierLids.super_rare,
      this.chestTierLids.epic,
      this.chestTierLids.mythic,
      this.chestTierLids.legendary,
    );

    // 盖沿正前方的 5 颗品阶升星指示器（稀有1★ ~ 传奇5★）
    const miniStarGeo = createExtrudedStarGeo(0.072, 0.034, 0.032);
    const miniStarMat = new THREE.MeshStandardMaterial({
      color: 0xffe84a,
      emissive: 0xffa600,
      emissiveIntensity: 0.45,
      roughness: 0.2,
      metalness: 0.85,
    });
    this.disposables.push(miniStarGeo, miniStarMat);
    for (let i = 0; i < 5; i++) {
      const ms = new THREE.Mesh(miniStarGeo, miniStarMat);
      ms.position.set((i - 2) * 0.175, 0.18, 0.85);
      this.chestLidPivot.add(ms);
      this.chestFrontStars.push(ms);
    }

    this.chestBody.add(this.chestLidPivot);

    // B1 个性装扮左台身旁的 4 款 3D 阵亡墓碑实时展示台
    const makeGraveModel = (gid: GraveId): THREE.Object3D => {
      const boxes: BoxSpec[] = [
        [0, 0.05, 0.48, 0.10, 0, 0.34, 0x5c687a],
        [0, 0.13, 0.38, 0.08, 0, 0.28, 0x8694a8],
      ];
      if (gid === 'classic') {
        boxes.push(
          [0, 0.36, 0.32, 0.38, 0, 0.16, 0x9aa8bc],
          [0, 0.57, 0.24, 0.08, 0, 0.16, 0xb8c6da],
          [0, 0.38, 0.05, 0.20, 0.09, 0.03, 0x4b5568],
          [0, 0.43, 0.15, 0.05, 0.09, 0.03, 0x4b5568],
        );
      } else if (gid === 'salted_fish') {
        boxes.push(
          [0, 0.30, 0.30, 0.28, 0, 0.22, 0x7a889e],
          [0, 0.47, 0.16, 0.06, 0, 0.14, GOLD_MID],
          // 黄金咸鱼体素雕像
          [-0.02, 0.62, 0.36, 0.18, 0, 0.12, GOLD_BRIGHT],
          [-0.24, 0.62, 0.10, 0.22, 0, 0.06, GOLD_MID],
          [0.18, 0.62, 0.08, 0.10, 0, 0.10, 0xffd233],
          [0.08, 0.65, 0.04, 0.04, 0.065, 0.02, 0x1a1c28],
        );
      } else if (gid === 'gold_toilet') {
        boxes.push(
          // 黄金马桶体素王座 + 丝绒红垫
          [0, 0.24, 0.28, 0.16, 0.04, 0.26, GOLD_MID],
          [0, 0.36, 0.34, 0.10, 0.05, 0.30, GOLD_BRIGHT],
          [0, 0.43, 0.24, 0.05, 0.06, 0.20, 0xd61e34],
          [0, 0.56, 0.30, 0.32, -0.10, 0.12, GOLD_BRIGHT],
          [0, 0.74, 0.34, 0.05, -0.10, 0.14, 0xfff07a],
        );
      } else {
        // crown_duck 鸭皇冠座碑
        boxes.push(
          [0, 0.34, 0.32, 0.34, 0, 0.20, 0x5272b8],
          [0, 0.56, 0.30, 0.12, 0, 0.22, GOLD_BRIGHT],
          [-0.12, 0.68, 0.08, 0.14, 0, 0.14, GOLD_BRIGHT],
          [0, 0.72, 0.09, 0.20, 0, 0.14, 0xfff06b],
          [0.12, 0.68, 0.08, 0.14, 0, 0.14, GOLD_BRIGHT],
          [0, 0.56, 0.08, 0.08, 0.12, 0.04, CYAN_GLOW],
        );
      }
      return buildBlocks(boxes);
    };
    this.gravePreviewMeshes = {
      classic: makeGraveModel('classic'),
      salted_fish: makeGraveModel('salted_fish'),
      gold_toilet: makeGraveModel('gold_toilet'),
      crown_duck: makeGraveModel('crown_duck'),
    };
    for (const gid of Object.keys(this.gravePreviewMeshes) as GraveId[]) {
      this.gravePreviewMeshes[gid].visible = gid === 'classic';
      this.gravePreviewGroup.add(this.gravePreviewMeshes[gid]);
    }
    this.gravePreviewGroup.position.set(0.84, 0.23, 0.62);
    this.gravePreviewGroup.rotation.y = -0.35;
    this.gravePreviewGroup.visible = false;
    this.root.add(this.gravePreviewGroup);

    // 14 道柔和渐变 AdditiveBlending 圣光射线（告别硬边灰风车木桨！）
    const rayTex = makeRadialRayTexture();
    const rayMatA = new THREE.MeshBasicMaterial({
      map: rayTex,
      color: 0xffe46b,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const rayMatB = new THREE.MeshBasicMaterial({
      map: rayTex,
      color: 0x6ce8ff,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.chestRayMats = [rayMatA, rayMatB];
    this.disposables.push(rayTex, rayMatA, rayMatB);
    const rayGeo = new THREE.PlaneGeometry(0.44, 2.35);
    rayGeo.translate(0, 1.15, 0);
    this.disposables.push(rayGeo);
    for (let i = 0; i < 14; i++) {
      const strip = new THREE.Mesh(rayGeo, i % 2 === 0 ? rayMatA : rayMatB);
      strip.rotation.z = (i / 14) * Math.PI * 2;
      this.chestSunburst.add(strip);
    }
    this.chestSunburst.position.set(0, 0.48, -0.75);
    this.chestStage.add(this.chestSunburst);

    this.chestGlowRing.scale.setScalar(0.88);
    this.chestGlowRing.position.set(0, 0.015, 0);
    this.chestStage.add(this.chestGlowRing, this.chestBody);

    // 奖励英雄锚点独立置于宝箱正前方地面，跃出后稳稳落在箱前 C 位，绝不嵌在箱体内部！
    this.rewardHeroAnchor.position.set(0, 0.55, 0.0);
    this.chestStage.add(this.rewardHeroAnchor);
    this.root.add(this.chestStage);
  }

  syncRoster(save: SaveData, previewHeroId?: HeroId): void {
    const targetHero = previewHeroId ?? save.captainId;
    if (this.shownHeroId !== targetHero) {
      this.shownHeroId = targetHero;
      this.captainRig?.dispose();
      const sp = HERO_SPECS[targetHero];
      this.captainRig = buildWormRig(0, sp.hat, {
        ui: false,
        bird: sp.bird,
        slot: sp.slot,
        weapon: sp.favWeapon,
      });
      this.captainRig.turnGroup.add(this.captainRig.aimPivot);
      this.captainRig.aimPivot.position.set(-0.30, 0.21, 0.21);
      this.captainRig.aimPivot.rotation.set(0, -1.02, 0.14);
      this.captainRig.aimPivot.scale.setScalar(0.75);
      this.captainAnchor.add(this.captainRig.root);
      const baseSc = 0.96 * sp.bodyScale;
      this.captainAnchor.scale.setScalar(baseSc);
      this.squashSp.kick(3.5);
    }

    const unlockedOthers = HERO_IDS.filter(id => id !== targetHero && save.heroes[id]?.unlocked).slice(0, 2);
    const sig = unlockedOthers.join(',');
    if (sig !== this.squadSig) {
      this.squadSig = sig;
      for (const r of this.squadRigs) r.dispose();
      this.squadRigs = [];
      for (const sm of this.squadShadows) sm.removeFromParent();
      this.squadShadows = [];

      const spots: Array<[number, number, number, number]> = [
        [-0.88, 0.34, -0.74, 0.38],
        [0.88, 0.34, -0.74, -0.38],
      ];
      for (let i = 0; i < unlockedOthers.length; i++) {
        const hid = unlockedOthers[i];
        const sp = HERO_SPECS[hid];
        const [sx, sy, sz, syaw] = spots[i];
        const rig = buildWormRig(0, sp.hat, {
          ui: false,
          bird: sp.bird,
          slot: sp.slot,
          weapon: sp.favWeapon,
        });
        rig.turnGroup.add(rig.aimPivot);
        rig.aimPivot.position.set(-0.28, 0.23, 0.17);
        rig.aimPivot.rotation.set(0, -1.1, 0.2);
        rig.aimPivot.scale.setScalar(0.72);
        rig.turnGroup.rotation.y = syaw;
        rig.root.position.set(sx, sy, sz);
        rig.root.scale.setScalar(0.72 * sp.bodyScale);
        this.squadGroup.add(rig.root);
        this.squadRigs.push(rig);

        const sh = this.captainShadow.clone();
        sh.position.set(sx, sy + 0.005, sz);
        sh.scale.setScalar(0.68);
        this.squadGroup.add(sh);
        this.squadShadows.push(sh);
      }
    }
  }

  syncGravePreview(graveId: GraveId): void {
    if (this.shownGraveId === graveId) return;
    this.shownGraveId = graveId;
    for (const gid of Object.keys(this.gravePreviewMeshes) as GraveId[]) {
      this.gravePreviewMeshes[gid].visible = gid === graveId;
    }
  }

  clearHeroEmote(): void {
    this.emoteTimer = 0;
  }

  triggerHeroEmote(emoteId: EmoteId = 'laugh'): void {
    this.activePreviewEmote = emoteId;
    if (this.jumpY <= 0.05 && emoteId !== 'sweat' && emoteId !== 'yawn') {
      this.jumpVy = emoteId === 'bye' ? 4.6 : 3.8;
    }
    this.emoteTimer = 1.45;
    this.squashSp.kick(4.2);
    const p = V3(0, PLAZA_Y + 0.26, 0.52);
    fxRing(p, 0x1cf2ff, 1.32, { billboard: false, life: 0.35, width: 0.2, bright: 2.1 });
    fxSparks(V3(0, PLAZA_Y + 1.1, 0.62), 0xffdf6b, 12, 3.8, { life: 0.35, hot: true });
  }

  startChestSession(preCommittedResult?: ChestRewardResult): void {
    this.chestActive = true;
    this.chestTapCount = 0;
    this.chestSwellLevel = 0;
    this.chestLastUpgraded = false;
    this.chestOpened = false;
    this.preCommittedChestResult = preCommittedResult ?? null;
    this.chestPlan = rollStarrChestPlan(preCommittedResult?.tier);
    this.chestVisualTier = 'rare';
    this.chestResult = null;
    this.chestDropY = 2.4;
    this.chestDropVy = -9.5;
    this.chestLidAngle = 0;
    this.rewardPopT = 0;
    this.rewardHeroRig?.dispose();
    this.rewardHeroRig = null;
    this.applyChestTierVisual('rare');
    this.chestSquashSp.kick(-4.5);
  }

  private applyChestTierVisual(tier: CosmeticRarity): void {
    this.chestVisualTier = tier;
    for (const t of STARR_TIER_ORDER) {
      this.chestTierBodies[t].visible = t === tier;
      this.chestTierLids[t].visible = t === tier;
    }

    const stars = STARR_TIER_ORDER.indexOf(tier) + 1;
    for (let i = 0; i < this.chestFrontStars.length; i++) {
      this.chestFrontStars[i].visible = i < stars;
    }

    const col = STARR_TIERS[tier].colorNum;
    this.chestGlowRing.material = matLamp(col, 1.38);
    if (this.chestRayMats.length >= 2) {
      this.chestRayMats[0].color.setHex(col);
      this.chestRayMats[1].color.setHex(tier === 'legendary' ? 0xfff176 : tier === 'mythic' ? 0xff94a8 : 0x7ae2ff);
    }
  }

  /** Supercell 标准 4 击星徽箱交互：前 4 击逐次升阶爆闪或胀大充能，第 5 击掀盖揭晓奖励！ */
  tapChest(onOpenNow?: (finalTier: CosmeticRarity) => ChestRewardResult): 'tapped' | 'upgraded' | 'opened' | 'done' {
    if (!this.chestActive || this.chestOpened) return 'done';

    if (this.chestTapCount < this.chestMaxTaps) {
      const step = this.chestPlan.steps[this.chestTapCount];
      this.chestTapCount++;
      this.chestLastUpgraded = !!step?.upgraded;
      if (!step?.upgraded) this.chestSwellLevel++;
      this.chestSquashSp.kick(step?.upgraded ? 7.2 : 4.8);
      this.chestDropY = Math.max(this.chestDropY, 0.24);
      this.chestDropVy = step?.upgraded ? 3.4 : 2.3;

      const nextVisual = step?.tierAfter ?? this.chestPlan.finalTier;
      this.applyChestTierVisual(nextVisual);

      const burstCol = STARR_TIERS[nextVisual].colorNum;
      const fxPos = V3(0, PLAZA_Y + 0.65, 0.60);
      fxRing(fxPos, burstCol, (step?.upgraded ? 1.85 : 1.32) + this.chestTapCount * 0.2, {
        billboard: true,
        life: 0.38,
        width: step?.upgraded ? 0.28 : 0.2,
        bright: step?.upgraded ? 2.6 : 2.0,
      });
      fxSparks(fxPos, burstCol, step?.upgraded ? 24 : 14, step?.upgraded ? 5.8 : 4.4, {
        life: 0.42,
        hot: true,
      });
      return step?.upgraded ? 'upgraded' : 'tapped';
    }

    // 第 5 击：爆裂掀盖揭晓最终奖励！
    this.chestOpened = true;
    this.chestDropY = 0;
    this.chestDropVy = 0;
    const res = this.preCommittedChestResult ?? onOpenNow!(this.chestPlan.finalTier);
    this.chestResult = res;
    this.applyChestTierVisual(res.tier);
    fxFlare(V3(0, PLAZA_Y + 0.85, 0.65), res.tierColor, 2.5, 0.48);
    fxSparks(V3(0, PLAZA_Y + 0.9, 0.65), 0xffe678, 32, 7.0, { life: 0.62, hot: true });

    const sp = HERO_SPECS[res.heroId];
    this.rewardHeroRig?.dispose();
    this.rewardHeroRig = buildWormRig(0, sp.hat, {
      ui: false,
      bird: sp.bird,
      slot: sp.slot,
      weapon: sp.favWeapon,
    });
    this.rewardHeroRig.turnGroup.add(this.rewardHeroRig.aimPivot);
    this.rewardHeroRig.aimPivot.position.set(-0.30, 0.21, 0.21);
    this.rewardHeroRig.aimPivot.rotation.set(0, -1.02, 0.14);
    this.rewardHeroRig.aimPivot.scale.setScalar(0.75);
    this.rewardHeroAnchor.add(this.rewardHeroRig.root);
    this.rewardPopT = 0.01;
    return 'opened';
  }

  closeChestSession(): void {
    this.chestActive = false;
    this.chestOpened = false;
    this.rewardHeroRig?.dispose();
    this.rewardHeroRig = null;
  }

  update(dt: number, time: number, focus: PlazaFocusMode): void {
    const stepDt = Math.min(0.05, Math.max(0, dt));
    const showChest = focus === 'chest' && this.chestActive;
    const isHangar = focus === 'brawlers';
    const showCaptain = !showChest && (focus === 'home' || focus === 'brawlers');

    this.outdoorGroup.visible = !isHangar && !showChest;
    this.hangarPropsGroup.visible = isHangar;
    this.pedestalGroup.visible = !showChest;
    this.goldPedestalMesh.visible = !isHangar;
    this.steelPedestalMesh.visible = isHangar;
    this.chestStage.visible = showChest;
    this.captainAnchor.visible = showCaptain;
    this.captainShadow.visible = showCaptain;
    this.gravePreviewGroup.visible = isHangar && this.showGravePreview;
    this.squadGroup.visible = focus === 'home';
    if (this.gravePreviewGroup.visible) {
      this.gravePreviewGroup.rotation.y = -0.35 + Math.sin(time * 1.4) * 0.18;
    }

    // 海岛动态环境：浪纹流动、椰叶微摆、战旗飘扬、帆船轻晃、云团慢移、3D 草花摇曳
    if (this.outdoorGroup.visible) {
      this.seaTex.offset.x = (time * 0.035) % 1;
      for (let i = 0; i < this.palmFronds.length; i++) {
        const f = this.palmFronds[i];
        f.rotation.z = (f.userData.baseRz as number) + Math.sin(time * 1.9 + i * 0.7) * 0.055;
      }
      if (this.lawnFoliageMesh) {
        for (let i = 0; i < this.lawnFoliageBase.length; i++) {
          const b = this.lawnFoliageBase[i];
          this._folPos.set(b.x, b.y, b.z);
          this._folEuler.set(0, b.ry, Math.sin(time * 2.4 + b.x * 1.7 + b.z) * b.sway);
          this._folQuat.setFromEuler(this._folEuler);
          this._folScl.set(b.sx, b.sy, b.sz);
          this._folM4.compose(this._folPos, this._folQuat, this._folScl);
          this.lawnFoliageMesh.setMatrixAt(i, this._folM4);
        }
        this.lawnFoliageMesh.instanceMatrix.needsUpdate = true;
      }
      this.bannerCloth.rotation.z = Math.sin(time * 2.6) * 0.06;
      this.bannerCloth.rotation.x = Math.cos(time * 2.1) * 0.05;
      this.boatGroup.position.y = 0.05 + Math.sin(time * 1.8) * 0.025;
      this.boatGroup.rotation.z = Math.sin(time * 1.5) * 0.045;
      for (const cg of this.cloudGroups) {
        const span = 6.2;
        cg.group.position.x = ((((cg.baseX + time * cg.speed) + span) % (span * 2)) + span * 2) % (span * 2) - span;
      }
    }

    if (isHangar || showChest) {
      const bgTex = showChest ? this.proceduralSunburstTex : getBrawlBackdropTexture('hangar');
      if (bgTex) {
        if (this.backdropMat.map !== bgTex) {
          this.backdropMat.map = bgTex;
          this.backdropMat.color.setHex(0xffffff);
          this.backdropMat.needsUpdate = true;
        }
      } else {
        this.backdropMat.map = null;
        this.backdropMat.color.setHex(showChest ? 0x1658e8 : 0x0d214f);
        this.backdropMat.needsUpdate = true;
      }
      this.backdropPlane.position.set(isHangar ? 0.96 : 0, isHangar ? 0.86 : 0.72, -2.45);
      this.backdropPlane.scale.set(isHangar ? 1.26 : 1.48, isHangar ? 1.18 : 1.38, 1);
      this.backdropPlane.visible = true;
      this.hangarFloor.visible = isHangar || showChest;
    } else {
      this.backdropPlane.visible = false;
      this.hangarFloor.visible = false;
    }

    this.turntableRing.rotation.y = time * 0.65;

    if (showChest) {
      this.chestSunburst.visible = true;
      this.chestSunburst.rotation.z = time * (this.chestOpened ? 0.85 : 0.35);
      const raySc = this.chestOpened ? 1.32 + Math.sin(time * 4) * 0.08 : 0.74 + this.chestTapCount * 0.15;
      this.chestSunburst.scale.setScalar(raySc);

      this.chestDropVy -= 26 * stepDt;
      this.chestDropY += this.chestDropVy * stepDt;
      if (this.chestDropY < 0) {
        this.chestDropY = 0;
        if (this.chestDropVy < -1.5) {
          this.chestSquashSp.kick(-3.6);
        }
        this.chestDropVy = 0;
      }

      const sq = this.chestSquashSp.step(0, stepDt) * 0.045;
      const wobble = !this.chestOpened
        ? Math.sin(time * (8 + this.chestTapCount * 6)) * (0.04 + this.chestTapCount * 0.03)
        : 0;
      const openShrink = this.chestOpened ? Math.max(0.36, 1 - this.rewardPopT * 0.64) : 1;
      const swellScale = !this.chestOpened ? 1 + this.chestSwellLevel * 0.065 : 1;
      this.chestBody.visible = !this.chestOpened || this.rewardPopT < 0.85;
      this.chestBody.position.y = this.chestDropY - (this.chestOpened ? this.rewardPopT * 0.45 : 0);
      this.chestBody.position.z = this.chestOpened ? -1.45 : 0;
      this.chestBody.rotation.z = wobble;
      this.chestBody.scale.set(
        (1 - sq * 0.6) * openShrink * swellScale,
        (1 + sq) * openShrink * swellScale,
        (1 - sq * 0.6) * openShrink * swellScale,
      );
      this.chestSunburst.position.z = this.chestOpened ? -1.35 : -0.75;

      const targetLid = this.chestOpened ? -1.92 : 0;
      this.chestLidAngle += (targetLid - this.chestLidAngle) * Math.min(1, stepDt * 14);
      this.chestLidPivot.rotation.x = this.chestLidAngle;

      // 奖励英雄从宝箱口向上抛物线跃出，稳稳落在宝箱正前方 C 位展示台（z = +0.58，绝不穿插箱体！）
      if (this.chestOpened && this.rewardHeroRig) {
        this.rewardPopT = Math.min(1, this.rewardPopT + stepDt * 2.6);
        const k = this.rewardPopT;
        const arcY = Math.sin(k * Math.PI) * 0.72;
        const landY = 0.08 + (1 - k) * 0.48 + arcY + (k >= 1 ? Math.sin(time * 3.8) * 0.03 : 0);
        const landZ = k * 0.62;
        const sc = 0.25 + 0.72 * (1 - Math.pow(1 - k, 3));
        this.rewardHeroAnchor.position.set(0, landY, landZ);
        this.rewardHeroAnchor.scale.setScalar(sc);
        this.rewardHeroRig.turnGroup.rotation.y = 0.28 + Math.sin(time * 2.2) * 0.48;
        if (this.rewardHeroRig.bones.jaw) {
          this.rewardHeroRig.bones.jaw.rotation.x = 0.30 + Math.abs(Math.sin(time * 8)) * 0.18;
        }
      }
      return;
    }

    if (this.captainRig) {
      if (this.jumpY > 0 || this.jumpVy !== 0) {
        this.jumpVy -= 15.5 * stepDt;
        this.jumpY += this.jumpVy * stepDt;
        if (this.jumpY <= 0) {
          this.jumpY = 0;
          this.jumpVy = 0;
          this.squashSp.kick(-3.2);
        }
      }
      this.emoteTimer = Math.max(0, this.emoteTimer - stepDt);

      const sq = this.squashSp.step(0, stepDt) * 0.04;
      const br = Math.sin(time * 2.8) * 0.024;
      const sp = HERO_SPECS[this.shownHeroId ?? 'snowball'];
      const modeMul = isHangar ? 1.04 : 1.0;
      const baseSc = 0.96 * sp.bodyScale * modeMul;
      this.captainAnchor.position.set(0, 0.245 + this.jumpY, 0.52);
      this.captainAnchor.scale.set(
        baseSc * (1 - sq * 0.5 - br * 0.4),
        baseSc * (1 + sq + br),
        baseSc * (1 - sq * 0.5 - br * 0.4),
      );
      this.captainShadow.scale.setScalar(Math.max(0.45, 1 - this.jumpY * 0.38));

      const em = this.emoteTimer > 0 ? this.activePreviewEmote : null;
      const yawExtra =
        em === 'taunt'
          ? Math.PI * 0.72 + Math.sin(time * 22) * 0.35
          : em === 'dizzy'
            ? Math.sin(time * 9) * 0.42
            : 0;
      this.captainRig.turnGroup.rotation.y = this.heroYaw + Math.sin(time * 1.1) * 0.04 + yawExtra;
      this.captainRig.turnGroup.rotation.z =
        em === 'question'
          ? 0.26
          : em === 'sweat'
            ? Math.sin(time * 42) * 0.1
            : em === 'dizzy'
              ? Math.cos(time * 11) * 0.18
              : 0;
      const B = this.captainRig.bones;
      if (B.head) {
        if (em === 'question') {
          B.head.rotation.set(0.04, 0.10, 0.12);
        } else if (em === 'laugh') {
          B.head.rotation.set(-0.14 + Math.sin(time * 20) * 0.09, 0, 0);
        } else if (em === 'sweat') {
          B.head.rotation.set(0.10, Math.sin(time * 36) * 0.10, 0);
        } else {
          B.head.rotation.set(Math.sin(time * 1.8) * 0.04, Math.cos(time * 1.2) * 0.07, 0);
        }
      }
      if (B.neck) {
        B.neck.rotation.set(Math.sin(time * 2.1) * 0.06, 0, 0);
      }
      if (B.wings) {
        if (em === 'laugh' || em === 'bye') {
          B.wings.scale.set(1.34, 1.12, 1);
          B.wings.rotation.x = Math.sin(time * 34) * 0.55;
        } else if (em === 'sweat') {
          B.wings.scale.set(1.18, 1.28, 1);
          B.wings.rotation.x = -0.95 + Math.sin(time * 38) * 0.15;
        } else if (em === 'salute') {
          B.wings.scale.set(1.15, 1.15, 1);
          B.wings.rotation.x = -0.78;
        } else if (em === 'taunt') {
          B.wings.scale.set(1.25, 1.05, 1);
          B.wings.rotation.x = Math.sin(time * 24) * 0.35;
        } else {
          B.wings.scale.set(1, 1, 1);
          B.wings.rotation.x = Math.sin(time * 2.8) * 0.06;
        }
      }
      if (B.jaw) {
        B.jaw.rotation.x =
          em === 'yawn'
            ? 0.72
            : em === 'laugh' || em === 'sweat'
              ? 0.42 + Math.abs(Math.sin(time * 22)) * 0.25
              : em
                ? 0.22
                : 0;
      }
    }

    for (let i = 0; i < this.squadRigs.length; i++) {
      const r = this.squadRigs[i];
      const b = Math.sin(time * 3.1 + i * 1.4) * 0.025;
      r.turnGroup.scale.set(1 - b * 0.4, 1 + b, 1 - b * 0.4);
      if (r.bones.head) {
        r.bones.head.rotation.y = Math.sin(time * 1.6 + i) * 0.14;
      }
    }
  }

  dispose(): void {
    this.captainRig?.dispose();
    this.rewardHeroRig?.dispose();
    for (const r of this.squadRigs) r.dispose();
    disposeUi(this.root);
    for (const d of this.disposables) d.dispose();
    this.root.removeFromParent();
  }
}
