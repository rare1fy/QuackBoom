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
import { getContactShadowTex, getRenderLookPreset, getSharedPbrMat, type RenderLookPreset } from '../look/pbr';
import { PERF } from '../look/perf';
import { Spring } from '../ui3d/vox';
import { getDuckovModel } from './duckovModels';
import {
  buildBlocks,
  disposeUi,
  matLamp,
  type BoxSpec,
} from './uiKit';
import { applyShowcaseWeaponPose, buildWormRig, type WormRig } from './wormBody';
import { CharacterLifeClock, dampExp, updateShowcaseRig } from './charAnim';

/** 从 Blender 5.2 DKV2 资源包实例化软陶微缩舞台道具（自带 48 射线 BVH 烘焙 AO + 软陶 PBR 着色，0 额外贴图） */
function buildDioramaProp(
  propId: string,
  opts?: { castShadow?: boolean; receiveShadow?: boolean; glowCol?: number; glowBright?: number },
): THREE.Group | null {
  const parts = getDuckovModel(propId);
  if (!parts) return null;
  const g = new THREE.Group();
  g.name = propId;
  const solidMat = getSharedPbrMat({ smoothHero: true, envMapIntensity: 0.72, rimStrength: 0.14 });
  if (parts.solid) {
    const m = new THREE.Mesh(parts.solid.geo, solidMat);
    m.userData.sharedGeo = true;
    m.castShadow = !!opts?.castShadow;
    m.receiveShadow = opts?.receiveShadow !== false;
    g.add(m);
  }
  if (parts.glow) {
    const gMat = matLamp(opts?.glowCol ?? 0x56f0ff, opts?.glowBright ?? 1.55);
    const gm = new THREE.Mesh(parts.glow.geo, gMat);
    gm.userData.sharedGeo = true;
    gm.castShadow = false;
    gm.receiveShadow = false;
    g.add(gm);
  }
  return g;
}

export const PLAZA_Y = 62.0;

export type PlazaFocusMode = 'home' | 'brawlers' | 'events' | 'quests' | 'chest';

const GOLD_BRIGHT = 0xffe44d;
const GOLD_MID = 0xf5a311;
const GOLD_DEEP = 0xb86404;
const CYAN_GLOW = 0x24f5ff;

const COASTAL_PLANTS = [
  [-1.03, 0.86, 0.95], [1.02, 0.89, 1.08], [-1.26, 0.04, 1.18], [1.24, 0.12, 1.26],
  [-0.86, 1.39, 0.65], [0.88, 1.40, 0.73], [-0.63, 1.62, 0.48], [0.62, 1.66, 0.55],
  [-1.55, -0.58, 1.64], [1.49, -0.51, 1.30],
];

function makeLawnTexture(): THREE.CanvasTexture {
  const c = makeCanvas(512, 512);
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const rg = g.createRadialGradient(240, 290, 24, 256, 260, 320);
  rg.addColorStop(0.0, '#91c964');
  rg.addColorStop(0.42, '#70af58');
  rg.addColorStop(0.78, '#438653');
  rg.addColorStop(1.0, '#27644b');
  g.fillStyle = rg;
  g.fillRect(0, 0, 512, 512);

  // 柔和自然阳光斑驳与沙岸边缘过渡（告别生硬荧光条纹）
  let s = 0x9e3779b9;
  const rnd = () => {
    s = (Math.imul(s ^ (s >>> 15), 0x85ebca6b) + 0xc2b2ae35) >>> 0;
    return s / 4294967296;
  };
  for (let k = 0; k < 42; k++) {
    const rx = rnd() * 512;
    const ry = rnd() * 512;
    const rad = 18 + rnd() * 46;
    const warm = k % 2 === 0;
    const spot = g.createRadialGradient(rx, ry, 2, rx, ry, rad);
    spot.addColorStop(0, warm ? 'rgba(255, 246, 186, 0.10)' : 'rgba(28, 76, 24, 0.11)');
    spot.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = spot;
    g.beginPath();
    g.arc(rx, ry, rad, 0, Math.PI * 2);
    g.fill();
  }
  // 靠近北岸（v=0..68）的自然金沙滩过渡带
  const sandGrad = g.createLinearGradient(0, 0, 0, 74);
  sandGrad.addColorStop(0.0, '#e8cfa0');
  sandGrad.addColorStop(0.55, '#d6ba88');
  sandGrad.addColorStop(1.0, 'rgba(104, 172, 70, 0)');
  g.fillStyle = sandGrad;
  g.fillRect(0, 0, 512, 74);

  // 草坪平面尺寸 12.8 × 5 m，把底座与草坪接触处的环境遮蔽烘到原贴图。
  const contacts = [[0, 0.52, 1.06], [-0.90, -0.74, 0.60], [0.88, -0.74, 0.60], [1.88, -1.08, 0.76]];
  for (const [x, z, size] of COASTAL_PLANTS) contacts.push([x, z, 0.15 * size]);
  for (const [x, z, r] of contacts) {
    g.save();
    g.translate(256 + x * 512 / 12.8, 256 + (z - 0.45) * 512 / 5);
    g.scale(r * 512 / 12.8, r * 512 / 5);
    const ao = g.createRadialGradient(0, 0, 0.86, 0, 0, 1.38);
    ao.addColorStop(0, 'rgba(13,48,42,0.88)');
    ao.addColorStop(0.36, 'rgba(13,48,42,0.41)');
    ao.addColorStop(1, 'rgba(13,48,42,0)');
    g.fillStyle = ao;
    g.fillRect(-1.4, -1.4, 2.8, 2.8);
    g.restore();
  }

  const tex = new THREE.CanvasTexture(c as HTMLCanvasElement);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeHangarFloorTexture(): THREE.CanvasTexture {
  const c = makeCanvas(512, 512);
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  // 深邃奢华展棚反射地面：主角正下方柔亮冷蓝光池 + 四周沉静深蓝暗角
  const rg = g.createRadialGradient(256, 290, 14, 256, 280, 260);
  rg.addColorStop(0.0, '#2a62b8');
  rg.addColorStop(0.32, '#14336e');
  rg.addColorStop(0.68, '#0b1b42');
  rg.addColorStop(1.0, '#050c20');
  g.fillStyle = rg;
  g.fillRect(0, 0, 512, 512);

  // 精致同心摄影棚光环纹 + 极细工程刻度线
  g.strokeStyle = 'rgba(110, 210, 255, 0.14)';
  g.lineWidth = 2;
  for (const r of [68, 118, 174, 232]) {
    g.beginPath();
    g.arc(256, 290, r, 0, Math.PI * 2);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c as HTMLCanvasElement);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeStudioHangarBackdropTexture(): THREE.CanvasTexture {
  const c = makeCanvas(512, 384);
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  // 锐利奢华英雄摄影棚背景（无低清糊图杂斑！主角偏左位置柔亮星蓝主聚光 + 深靛蓝四周边框）
  const bg = g.createLinearGradient(0, 0, 0, 384);
  bg.addColorStop(0.0, '#071433');
  bg.addColorStop(0.48, '#0c2459');
  bg.addColorStop(1.0, '#050e26');
  g.fillStyle = bg;
  g.fillRect(0, 0, 512, 384);

  const rg = g.createRadialGradient(178, 178, 14, 178, 188, 250);
  rg.addColorStop(0.0, 'rgba(72, 194, 255, 0.42)');
  rg.addColorStop(0.42, 'rgba(34, 114, 232, 0.22)');
  rg.addColorStop(1.0, 'rgba(5, 14, 38, 0.0)');
  g.fillStyle = rg;
  g.fillRect(0, 0, 512, 384);

  // 精致柔和的棚拍竖向漫反射灯带
  for (const [lx, lw, la] of [
    [64, 32, 0.06],
    [152, 54, 0.08],
    [248, 28, 0.05],
    [356, 36, 0.04],
  ]) {
    const lg = g.createLinearGradient(lx, 0, lx, 384);
    lg.addColorStop(0.0, `rgba(140, 224, 255, ${la * 1.4})`);
    lg.addColorStop(0.65, `rgba(92, 184, 255, ${la * 0.6})`);
    lg.addColorStop(1.0, 'rgba(92, 184, 255, 0)');
    g.fillStyle = lg;
    g.fillRect(lx, 0, lw, 384);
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
  private skyShaderMat!: THREE.ShaderMaterial;
  private seaShaderMat!: THREE.ShaderMaterial;
  private lawnMat!: THREE.MeshStandardMaterial;
  private foliageMat!: THREE.MeshStandardMaterial;
  private outdoorGroup = new THREE.Group();
  private hangarPropsGroup = new THREE.Group();
  private pedestalGroup = new THREE.Group();
  private goldPedestalMesh!: THREE.Object3D;
  private steelPedestalMesh!: THREE.Object3D;
  private turntableRing = new THREE.Group();

  private palmGroupRef: THREE.Object3D | null = null;
  private palmFronds: THREE.Object3D[] = [];
  private bannerCloth!: THREE.Group;
  private boatGroup = new THREE.Group();
  private cloudGroups: Array<{ group: THREE.Group; baseX: number; speed: number }> = [];
  private lawnFoliageMesh!: THREE.InstancedMesh;
  private lawnFoliageTotal = 0;
  private foliageTimeUniform = { value: 0 };
  private extraShadowProps: THREE.Object3D[] = [];
  private sunMotesMesh!: THREE.InstancedMesh;
  private sunMotesMat!: THREE.ShaderMaterial;
  private _folM4 = new THREE.Matrix4();
  private _folPos = new THREE.Vector3();
  private _folQuat = new THREE.Quaternion();
  private _folEuler = new THREE.Euler();
  private _folScl = new THREE.Vector3();
  private chestRayMats: THREE.MeshBasicMaterial[] = [];
  private preCommittedChestResult: ChestRewardResult | null = null;

  private backdropPlane: THREE.Mesh;
  private backdropMat: THREE.MeshBasicMaterial;
  private studioHangarTex: THREE.CanvasTexture;
  private proceduralSunburstTex: THREE.CanvasTexture;
  private hangarFloor: THREE.Mesh;

  private captainAnchor = new THREE.Group();
  private captainRig: WormRig | null = null;
  private captainLife: CharacterLifeClock | null = null;
  private captainHoldEuler = new THREE.Euler();
  private captainShadow: THREE.Mesh;
  private shownHeroId: HeroId | null = null;

  private squadGroup = new THREE.Group();
  private squadRigs: WormRig[] = [];
  private squadLives: CharacterLifeClock[] = [];
  private squadBaseYaws: number[] = [];
  private squadHoldEulers: THREE.Euler[] = [];
  private squadShadows: THREE.Mesh[] = [];
  private squadCheerT = 0;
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
  private rewardHeroLife: CharacterLifeClock | null = null;
  private rewardHoldEuler = new THREE.Euler();
  private rewardSquashSp = new Spring(300, 15);
  private rewardLanded = false;

  private gravePreviewGroup = new THREE.Group();
  private gravePreviewMeshes!: Record<GraveId, THREE.Object3D>;
  private shownGraveId: GraveId = 'classic';
  showGravePreview = false;

  // 略偏正面，首屏同时看清歪喙与两枚小眼点。
  heroYaw = 0.14;
  private lastHeroYaw = this.heroYaw;
  private yawVelSmooth = 0;
  private jumpY = 0;
  private jumpVy = 0;
  private emoteTimer = 0;
  private emoteDur = 1.65;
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

    // 1. 电影级 4:1 黄金时分侧顶光 + 2048 柔影 + 冷天光轮廓逆光（告别正面闪光灯洗白！）
    const lp = getRenderLookPreset().plaza;
    this.hemiLight = new THREE.HemisphereLight(lp.hemiSky, lp.hemiGround, lp.hemiInt);
    this.sunLight = new THREE.DirectionalLight(lp.sunCol, lp.sunInt);
    this.sunLight.position.set(-5.1, 5.7, 3.9);
    this.sunLight.target.position.set(0, 0.30, 0.35);
    this.sunLight.castShadow = true;
    const shadowSz = PERF.spec.shadowMapSize;
    this.sunLight.shadow.mapSize.set(shadowSz, shadowSz);
    this.sunLight.shadow.camera.near = 1.0;
    this.sunLight.shadow.camera.far = 18;
    this.sunLight.shadow.camera.left = -3.4;
    this.sunLight.shadow.camera.right = 3.4;
    this.sunLight.shadow.camera.top = 3.2;
    this.sunLight.shadow.camera.bottom = -2.2;
    this.sunLight.shadow.bias = -0.00025;
    this.sunLight.shadow.normalBias = 0.003;
    this.sunLight.shadow.radius = PERF.spec.shadowSoft ? 3.5 : 1.5;

    this.rimLight = new THREE.DirectionalLight(lp.rimCol, lp.rimInt);
    this.rimLight.position.set(4.2, 3.4, -3.4);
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
      color: 0x2d253b,
      opacity: 0.94,
      depthWrite: false,
    });
    this.disposables.push(shadowGeo, shadowMat);
    this.captainShadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.captainShadow.position.set(0, 0.251, 0.54);

    this.studioHangarTex = makeStudioHangarBackdropTexture();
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
    this.disposables.push(this.studioHangarTex, this.proceduralSunburstTex, bgGeo, this.backdropMat, hangarFloorTex, floorGeo, floorMat);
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
    this.buildSunbeamMotes();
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
    if (this.skyShaderMat) {
      (this.skyShaderMat.uniforms.uTint.value as THREE.Color).setHex(p.skyTint);
    }
    if (this.seaShaderMat) {
      (this.seaShaderMat.uniforms.uTint.value as THREE.Color).setHex(p.seaTint);
    }
  }

  /** 按当前画质档位实时更新广场阴影贴图尺寸、装饰投影与草簇密度 */
  applyQuality(): void {
    const sz = PERF.spec.shadowMapSize;
    if (this.sunLight.shadow.mapSize.x !== sz) {
      this.sunLight.shadow.mapSize.set(sz, sz);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
    }
    this.sunLight.shadow.radius = PERF.spec.shadowSoft ? 3.5 : 1.5;
    const extraSh = PERF.spec.extraPropShadow;
    for (const obj of this.extraShadowProps) {
      obj.traverse(o => {
        const m = o as THREE.Mesh;
        if (m.isMesh) m.castShadow = extraSh;
      });
    }
    if (this.lawnFoliageMesh) {
      const cap = PERF.tier === 'ultra' ? 240 : PERF.tier === 'balanced' ? 140 : 80;
      this.lawnFoliageMesh.count = Math.min(this.lawnFoliageTotal, cap);
    }
  }

  private buildSkyAndOcean(): void {
    // 1. 大气渐层天穹 + 黄金太阳米氏散射日晕（告别 2D 纯色渐变纸片！）
    this.skyShaderMat = new THREE.ShaderMaterial({
      depthWrite: false,
      uniforms: {
        uZenith: { value: new THREE.Color(0x165ec2) },
        uMid: { value: new THREE.Color(0x4fb8f2) },
        uHorizon: { value: new THREE.Color(0xfff0d4) },
        uSunCol: { value: new THREE.Color(0xfff4cc) },
        uTint: { value: new THREE.Color(0xffffff) },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uZenith, uMid, uHorizon, uSunCol, uTint;
        varying vec2 vUv;
        void main() {
          // 大厅实际入镜高度只占天空面片的一部分。
          float y = clamp((vUv.y - 0.19) * 2.6, 0.0, 1.0);
          vec3 col = y < 0.38
            ? mix(uHorizon, uMid, smoothstep(0.0, 0.38, y))
            : mix(uMid, uZenith, smoothstep(0.38, 1.0, y));
          // 左上方与主太阳光方向一致的暖金太阳晕与柔和霞光
          vec2 sunP = vec2(0.465, 0.335);
          vec2 d = (vUv - sunP) * vec2(2.706, 1.0);
          float dist = length(d);
          float halo = exp(-dist * 7.0) * 0.52 + exp(-dist * 18.0) * 0.42;
          float disc = (1.0 - smoothstep(0.024, 0.029, dist)) * 1.3;
          col += uSunCol * (halo + disc);
          gl_FragColor = vec4(col * uTint, 1.0);
        }
      `,
    });
    const skyMesh = new THREE.Mesh(new THREE.PlaneGeometry(46, 17), this.skyShaderMat);
    skyMesh.position.set(0, 4.6, -16.8);
    this.disposables.push(this.skyShaderMat, skyMesh.geometry);
    this.outdoorGroup.add(skyMesh);

    // 2. 实时 3D 热带珊瑚礁海面 Shader（浅滩翡翠渐变 + 流动波浪法线 + 跃动碎金阳光反光 + 温柔岸边白浪花！）
    this.seaShaderMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uShallow: { value: new THREE.Color(0x18eed6) },
        uMidSea: { value: new THREE.Color(0x089fc9) },
        uDeepSea: { value: new THREE.Color(0x197dbe) },
        uHorizon: { value: new THREE.Color(0xfff0d4) },
        uSpecCol: { value: new THREE.Color(0xfff5cf) },
        uTint: { value: new THREE.Color(0xffffff) },
      },
      vertexShader: `
        uniform float uTime;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec3 p = position;
          float w = sin(p.x * 1.45 + uTime * 1.65) * 0.032 + cos(p.z * 2.1 - uTime * 1.35) * 0.024;
          p.y += w;
          vec4 wp = modelMatrix * vec4(p, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uShallow, uMidSea, uDeepSea, uHorizon, uSpecCol, uTint;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          // vUv.y = 0 近岛海岸 -> 1 远海天际线
          float shore = 1.0 - clamp(vUv.y, 0.0, 1.0);
          float depthT = smoothstep(0.0, 0.88, vUv.y);
          vec3 waterCol = mix(uShallow, uMidSea, smoothstep(0.0, 0.24, depthT));
          waterCol = mix(waterCol, uDeepSea, smoothstep(0.22, 0.85, depthT));

          // 多重相干波纹法线扰动（驱动真实波光粼粼与水纹明暗）
          vec2 wp = vWorldPos.xz;
          float nx = cos(wp.x * 2.4 + uTime * 1.9 + sin(wp.y * 1.6)) * 0.10
                   + sin(wp.x * 5.2 - wp.y * 3.8 + uTime * 2.7) * 0.055;
          float nz = sin(wp.y * 3.1 - uTime * 2.1) * 0.10
                   + cos(wp.x * 4.4 + wp.y * 4.9 - uTime * 2.3) * 0.055;
          vec3 n = normalize(vec3(nx, 1.0, nz));

          vec3 vDir = normalize(cameraPosition - vWorldPos);
          vec3 sunDir = normalize(vec3(-0.14, 0.24, -0.97));
          float f1 = 1.0 - max(0.0, dot(n, vDir));
          float f2 = f1 * f1;
          float fresnel = f2 * f2;
          waterCol = mix(waterCol, uHorizon, fresnel * 0.10 + smoothstep(0.86, 1.0, vUv.y) * 0.32);

          // 跃动碎金阳光反射高光带（快速连乘替代高次 pow()）
          vec3 hVec = normalize(sunDir + vDir);
          float ndh = max(0.0, dot(n, hVec));
          float h2 = ndh * ndh;
          float h4 = h2 * h2;
          float h8 = h4 * h4;
          float h16 = h8 * h8;
          float h32 = h16 * h16;
          float h64 = h32 * h32;
          float glint = (h64 * h32 * h16) * 1.1 + (h16 * h8) * 0.10;
          waterCol += uSpecCol * glint * (1.0 - smoothstep(0.82, 1.0, vUv.y));

          // 温柔拍岸双层蕾丝白浪花
          float waveShift = sin(wp.x * 1.6 + uTime * 1.8) * 0.014;
          float foamEdge = smoothstep(0.92, 0.985, shore + waveShift);
          float foamBand2 = smoothstep(0.84, 0.875, shore + waveShift * 1.3) * (1.0 - smoothstep(0.88, 0.91, shore + waveShift * 1.3)) * 0.55;
          waterCol = mix(waterCol, vec3(0.98, 0.995, 1.0), clamp(foamEdge * 0.88 + foamBand2, 0.0, 0.92));

          gl_FragColor = vec4(waterCol * uTint, 1.0);
        }
      `,
    });
    const seaGeo = new THREE.PlaneGeometry(42, 16.5, 24, 12).rotateX(-Math.PI / 2);
    const seaMesh = new THREE.Mesh(seaGeo, this.seaShaderMat);
    seaMesh.position.set(0, 0.03, -9.2);
    this.disposables.push(this.seaShaderMat, seaGeo);
    this.outdoorGroup.add(seaMesh);

    // 3. 暖阳质感海岛草坪平台（高粗糙度自然泥草 + 真实接影）
    const lawnTex = makeLawnTexture();
    this.lawnMat = new THREE.MeshStandardMaterial({
      map: lawnTex,
      roughness: 0.88,
      metalness: 0.0,
    });
    const lawnMesh = new THREE.Mesh(new THREE.BoxGeometry(12.8, 0.30, 5.0), this.lawnMat);
    lawnMesh.position.set(0, -0.13, 0.45);
    lawnMesh.receiveShadow = true;
    this.disposables.push(lawnTex, this.lawnMat, lawnMesh.geometry);
    this.outdoorGroup.add(lawnMesh);
  }

  private buildPuffyClouds(): void {
    // 升级为受真实阳光与暖天光次表面散射照亮的宫崎骏级奶油棉云（detail=1 省 75% 顶点且柔和蓬松！）
    const puffGeo = new THREE.SphereGeometry(1, 16, 10);
    const cloudTopMat = new THREE.MeshStandardMaterial({
      color: 0xfffcf5,
      emissive: 0x4b6285,
      emissiveIntensity: 0.22,
      roughness: 0.88,
      metalness: 0.0,
    });
    const cloudBotMat = new THREE.MeshStandardMaterial({
      color: 0xc9e6ff,
      emissive: 0x2f4b72,
      emissiveIntensity: 0.20,
      roughness: 0.92,
      metalness: 0.0,
    });
    this.disposables.push(puffGeo, cloudTopMat, cloudBotMat);

    const specs: Array<{ x: number; y: number; z: number; sc: number; spd: number }> = [
      { x: -5.9, y: 1.44, z: -12.8, sc: 0.60, spd: 0.045 },
      { x: -2.6, y: 2.55, z: -12.4, sc: 0.48, spd: 0.030 },
      { x: 1.9, y: 1.98, z: -12.0, sc: 0.48, spd: 0.028 },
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
        const m = new THREE.Mesh(puffGeo, isShade ? cloudBotMat : cloudTopMat);
        m.position.set(px * sp.sc, py * sp.sc, pz * sp.sc);
        m.scale.set(sx * sp.sc, sy * sp.sc, 0.48 * sp.sc);
        g.add(m);
      }
      this.outdoorGroup.add(g);
      this.cloudGroups.push({ group: g, baseX: sp.x, speed: sp.spd });
    }
  }

  private buildIslandDeck(): void {
    const extraSh = PERF.spec.extraPropShadow;
    // 1. 两侧队友精雕圆润石灰岩+胡桃木圆台（Blender BVH AO 软陶道具！）
    for (const sx of [-0.90, 0.88]) {
      const pad = buildDioramaProp('prop:plaza_stone_pad', { castShadow: extraSh, receiveShadow: true });
      if (pad) {
        pad.position.set(sx, 0.0, -0.74);
        pad.rotation.y = sx < 0 ? 0.35 : -0.45;
        this.outdoorGroup.add(pad);
        this.extraShadowProps.push(pad);
      }
    }

    // 2. 前景海岸圆润鹅卵石礁簇（软陶鹅卵石，告别方块石头）
    const bldL = buildDioramaProp('prop:plaza_boulders', { castShadow: extraSh, receiveShadow: true });
    if (bldL) {
      bldL.position.set(-1.55, 0.0, 1.72);
      bldL.rotation.y = 0.4;
      bldL.scale.setScalar(0.92);
      this.outdoorGroup.add(bldL);
      this.extraShadowProps.push(bldL);
    }
    const bldR = buildDioramaProp('prop:plaza_boulders', { castShadow: extraSh, receiveShadow: true });
    if (bldR) {
      bldR.position.set(1.58, 0.0, 1.54);
      bldR.rotation.y = -1.2;
      bldR.scale.setScalar(1.05);
      this.outdoorGroup.add(bldR);
      this.extraShadowProps.push(bldR);
    }

    // 3. 远景右后方软陶海岛红白圆灯塔（优雅错开绿头猛男与帆船，独立入画！）
    const lh = buildDioramaProp('prop:plaza_lighthouse', {
      castShadow: false,
      receiveShadow: true,
      glowCol: 0xffe89c,
      glowBright: 1.85,
    });
    if (lh) {
      lh.position.set(4.15, -0.04, -11.6);
      lh.scale.setScalar(1.16);
      lh.rotation.y = -0.35;
      this.outdoorGroup.add(lh);
    }

    // 中景草叶上窄下宽，尖端向外弯，根部压入草坪。
    const mkBlade = (tx: number, tz: number, rz: number, ry: number, h: number) => {
      const g = new THREE.SphereGeometry(1, 5, 3);
      const positions = g.getAttribute('position');
      for (let i = 0; i < positions.count; ++i) {
        const t = positions.getY(i) * 0.5 + 0.5;
        positions.setXYZ(i, positions.getX(i) * 0.012 + t * t * 0.021, h * t, positions.getZ(i) * 0.008);
      }
      g.computeVertexNormals();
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
    const TOTAL_FOLIAGE = 240;
    const swayArr = new Float32Array(TOTAL_FOLIAGE);
    bladeGeo.setAttribute('aSway', new THREE.InstancedBufferAttribute(swayArr, 1));
    this.foliageMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, metalness: 0.0 });
    this.foliageMat.onBeforeCompile = sh => {
      sh.uniforms.uTime = this.foliageTimeUniform;
      sh.vertexShader =
        'attribute float aSway;\nuniform float uTime;\n' +
        sh.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vec3 _fOrg = vec3(0.0);
          #ifdef USE_INSTANCING
            _fOrg = instanceMatrix[3].xyz;
          #endif
          float _fBend = sin(uTime * 2.4 + _fOrg.x * 1.7 + _fOrg.z) * aSway;
          transformed.x += _fBend * position.y * 1.45;`,
        );
    };
    this.foliageMat.customProgramCacheKey = () => 'plaza_foliage_gpu_sway_v1';
    this.lawnFoliageMesh = new THREE.InstancedMesh(bladeGeo, this.foliageMat, TOTAL_FOLIAGE);
    this.lawnFoliageMesh.receiveShadow = true;
    this.disposables.push(bladeGeo, this.foliageMat, this.lawnFoliageMesh);
    const cTmp = new THREE.Color();
    let fIdx = 0;
    let seed = 0x517cc1b7;
    const nextRnd = () => {
      seed = (Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x165667b1) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 420 && fIdx < TOTAL_FOLIAGE; i++) {
      const fx = (nextRnd() - 0.5) * 6.4;
      const fz = -1.55 + nextRnd() * 3.94;
      if (Math.hypot(fx, fz - 0.52) < 1.18) continue;
      if (Math.abs(fx) > 0.36 && Math.abs(fx) < 1.48 && fz < -0.15 && fz > -1.28) continue;
      const sx = 0.94 + nextRnd() * 0.52;
      const sy = 0.78 + nextRnd() * 0.44;
      const ry = nextRnd() * Math.PI * 2;
      swayArr[fIdx] = 0.065;
      this._folPos.set(fx, 0.009, fz);
      this._folEuler.set(0, ry, 0);
      this._folQuat.setFromEuler(this._folEuler);
      this._folScl.set(sx, sy, sx);
      this._folM4.compose(this._folPos, this._folQuat, this._folScl);
      this.lawnFoliageMesh.setMatrixAt(fIdx, this._folM4);
      cTmp.setHex(fIdx % 3 === 0 ? 0xa5d358 : fIdx % 3 === 1 ? 0x66b952 : 0x498b44);
      this.lawnFoliageMesh.setColorAt(fIdx, cTmp);
      fIdx++;
    }
    this.lawnFoliageTotal = fIdx;
    const initCap = PERF.tier === 'ultra' ? 240 : PERF.tier === 'balanced' ? 140 : 80;
    this.lawnFoliageMesh.count = Math.min(fIdx, initCap);
    this.lawnFoliageMesh.instanceMatrix.needsUpdate = true;
    if (this.lawnFoliageMesh.instanceColor) this.lawnFoliageMesh.instanceColor.needsUpdate = true;
    this.outdoorGroup.add(this.lawnFoliageMesh);
    this.buildCoastalPlants();

    // 5. 保留轻量飘动小战旗锚点（挂在后方微缩旗杆）
    this.bannerCloth = new THREE.Group();
    this.bannerCloth.position.set(-1.73, 1.01, -2.25);
    this.outdoorGroup.add(this.bannerCloth);

    // 帆船留在左侧的海面空隙，避开队长和右侧队友。
    this.boatGroup.position.set(-2.96, 0.04, -7.2);
    const boatProp = buildDioramaProp('prop:plaza_boat', { castShadow: false, receiveShadow: true });
    if (boatProp) {
      boatProp.scale.setScalar(0.55);
      boatProp.rotation.y = -0.32;
      this.boatGroup.add(boatProp);
    }
    this.outdoorGroup.add(this.boatGroup);
  }

  /** 转台两翼的阔叶和五瓣花共享一个椭球网格，叶片和花瓣都只在建场时排列一次。 */
  private buildCoastalPlants(): void {
    const clumps = COASTAL_PLANTS;
    const geo = new THREE.SphereGeometry(1, 10, 6);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.77 });
    const plants = new THREE.InstancedMesh(geo, mat, clumps.length * 13);
    const part = new THREE.Object3D();
    const col = new THREE.Color();
    const leafColors = [0x227458, 0x389447, 0x68b943, 0x98ce47];
    let cursor = 0;
    const stamp = (color: number) => {
      part.updateMatrix();
      plants.setMatrixAt(cursor, part.matrix);
      plants.setColorAt(cursor++, col.setHex(color));
    };
    for (const [x, z, size] of clumps) {
      for (let i = 0; i < 7; i++) {
        const a = i * 2.4 + x;
        const r = (0.09 - i * 0.009) * size;
        part.position.set(x + Math.sin(a) * r, 0.015 + (0.05 + i * 0.008) * size, z + Math.cos(a) * r);
        part.rotation.set(1.15 - i * 0.14, a, 0, 'YXZ');
        part.scale.set(0.047 * size, 0.13 * size, 0.021 * size);
        stamp(leafColors[i >> 1]);
      }
      const y = 0.015 + 0.15 * size;
      for (let i = 0; i < 5; i++) {
        const a = i * Math.PI * 0.4;
        part.position.set(x + Math.sin(a) * 0.038 * size, y + Math.cos(a) * 0.03 * size, z + (0.135 - Math.cos(a) * 0.02) * size);
        part.rotation.set(-0.6, 0, -a);
        part.scale.set(0.024 * size, 0.043 * size, 0.014 * size);
        stamp(0xfff8de);
      }
      part.position.set(x, y + 0.009 * size, z + 0.147 * size);
      part.scale.setScalar(0.026 * size);
      stamp(0xffaa16);
    }
    plants.receiveShadow = true;
    this.disposables.push(geo, mat, plants);
    this.outdoorGroup.add(plants);
  }

  private buildPropsWithAngles(): void {
    const extraSh = PERF.spec.extraPropShadow;
    // 1. 左侧 Blender 精雕弧形热带软陶椰子树（完整将翠绿弯曲羽叶收进左上天空框景！）
    const palm = buildDioramaProp('prop:plaza_palm', { castShadow: extraSh, receiveShadow: true });
    if (palm) {
      palm.position.set(-2.55, -0.22, -3.55);
      palm.scale.setScalar(0.70);
      palm.rotation.set(0.05, 0.35, -0.14);
      this.outdoorGroup.add(palm);
      this.palmGroupRef = palm;
      this.extraShadowProps.push(palm);
    }

    // 2. 右侧 Blender 精雕红白条纹圆润帆布露营帐篷 + 木箱 + 战术油桶
    const tent = buildDioramaProp('prop:plaza_tent', { castShadow: extraSh, receiveShadow: true });
    if (tent) {
      tent.position.set(1.88, 0.0, -1.08);
      tent.rotation.y = -0.68;
      tent.scale.setScalar(1.02);
      this.outdoorGroup.add(tent);
      this.extraShadowProps.push(tent);
    }
  }

  private buildHangarProps(): void {
    // B1 个性装扮奢华聚光展棚：上方柔和冷青聚光灯锥（Additive 体积光感，0 杂色方块）
    const coneGeo = new THREE.CylinderGeometry(0.45, 1.85, 3.6, 24, 1, true);
    const coneMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uCol: { value: new THREE.Color(0x52c8ff) },
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNrm;
        varying vec3 vView;
        void main() {
          vUv = uv;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vNrm = normalize(normalMatrix * normal);
          vView = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform vec3 uCol;
        varying vec2 vUv;
        varying vec3 vNrm;
        varying vec3 vView;
        void main() {
          float edgeSoft = pow(abs(dot(normalize(vNrm), normalize(vView))), 1.8);
          float vertFade = smoothstep(0.0, 0.35, vUv.y) * (1.0 - smoothstep(0.25, 1.0, vUv.y));
          float a = edgeSoft * vertFade * 0.14;
          gl_FragColor = vec4(uCol, a);
        }
      `,
    });
    const cone = new THREE.Mesh(coneGeo, coneMat);
    cone.position.set(0, 1.95, 0.52);
    this.disposables.push(coneGeo, coneMat);
    this.hangarPropsGroup.add(cone);
    this.hangarPropsGroup.visible = false;
  }

  private buildTurntable(): void {
    // 1) A1 海岸阳光拉丝黄铜+哑光青石板冠军大转盘（真实接收鸭脚与角色柔和投影，告别刺眼纯青盘！）
    const goldProp = buildDioramaProp('prop:plaza_turntable', {
      castShadow: true,
      receiveShadow: true,
      glowCol: 0x4aeaff,
      glowBright: 1.45,
    });
    if (goldProp) {
      goldProp.position.set(0, 0.0, 0.52);
      this.goldPedestalMesh = goldProp;
    } else {
      this.goldPedestalMesh = new THREE.Group();
    }
    this.pedestalGroup.add(this.goldPedestalMesh);

    // 2) B1 机库冷钢蓝钛金属圆盘展台（自带双环冷青导光与真实接收阴影！）
    const steelProp = buildDioramaProp('prop:plaza_hangar_pad', {
      castShadow: true,
      receiveShadow: true,
      glowCol: 0x56ecff,
      glowBright: 1.55,
    });
    if (steelProp) {
      steelProp.position.set(0, 0.0, 0.52);
      this.steelPedestalMesh = steelProp;
    } else {
      this.steelPedestalMesh = new THREE.Group();
    }
    this.steelPedestalMesh.visible = false;
    this.pedestalGroup.add(this.steelPedestalMesh);

    this.turntableRing.position.set(0, 0.252, 0.52);
    this.pedestalGroup.add(this.turntableRing);
  }

  private buildSunbeamMotes(): void {
    // 单 Draw Call 40 粒 GPU 顶点漂浮丁达尔阳光金尘 / 机库冷青浮尘（0 每帧 CPU 循环 + 0 矩阵上传！）
    const COUNT = 40;
    const geo = new THREE.IcosahedronGeometry(0.036, 0);
    const baseArr = new Float32Array(COUNT * 4);
    const animArr = new Float32Array(COUNT * 2);
    let seed = 0x243f6a88;
    const rnd = () => {
      seed = (Math.imul(seed ^ (seed >>> 15), 0x85ebca6b) + 0xc2b2ae35) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < COUNT; i++) {
      baseArr[i * 4] = (rnd() - 0.56) * 5.2;
      baseArr[i * 4 + 1] = 0.32 + rnd() * 2.15;
      baseArr[i * 4 + 2] = -2.4 + rnd() * 3.8;
      baseArr[i * 4 + 3] = 0.52 + rnd() * 1.05;
      animArr[i * 2] = 0.22 + rnd() * 0.42;
      animArr[i * 2 + 1] = rnd() * Math.PI * 2;
    }
    geo.setAttribute('aMoteBase', new THREE.InstancedBufferAttribute(baseArr, 4));
    geo.setAttribute('aMoteAnim', new THREE.InstancedBufferAttribute(animArr, 2));
    this.sunMotesMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uCol: { value: new THREE.Color(0xffe49c) },
        uOpacity: { value: 0.56 },
        uTime: { value: 0 },
        uIsHangar: { value: 0 },
      },
      vertexShader: `
        attribute vec4 aMoteBase;
        attribute vec2 aMoteAnim;
        uniform float uTime;
        uniform float uIsHangar;
        varying vec3 vNrm;
        varying vec3 vView;
        void main() {
          float spd = aMoteAnim.x;
          float ph = aMoteAnim.y;
          float t = uTime * spd + ph;
          float mx = mix(aMoteBase.x + sin(t * 0.7) * 0.26, aMoteBase.x * 0.42 + sin(t * 0.9) * 0.14, uIsHangar);
          float my = 0.28 + mod(aMoteBase.y + uTime * 0.08 * spd, 2.15);
          float mz = mix(aMoteBase.z + cos(t * 0.65) * 0.18, 0.52 + (aMoteBase.z + 0.5) * 0.28, uIsHangar);
          // 把光尘留在人物身后。
          mz = min(mz, 0.0);
          float pulse = aMoteBase.w * (0.42 + 0.32 * sin(uTime * 2.2 + ph * 2.0));
          vec3 p = position * pulse + vec3(mx, my, mz);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vNrm = normalize(normalMatrix * normal);
          vView = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        precision mediump float;
        uniform vec3 uCol;
        uniform float uOpacity;
        varying vec3 vNrm;
        varying vec3 vView;
        void main() {
          float ndv = clamp(dot(normalize(vNrm), normalize(vView)), 0.0, 1.0);
          float n2 = ndv * ndv;
          float softOrb = n2 * ndv;
          float core = (n2 * n2 * softOrb) * 0.65;
          gl_FragColor = vec4(uCol * (1.25 + core), softOrb * uOpacity);
        }
      `,
    });
    this.sunMotesMesh = new THREE.InstancedMesh(geo, this.sunMotesMat, COUNT);
    this.sunMotesMesh.frustumCulled = false;
    this.sunMotesMesh.renderOrder = 8;
    const idMat = new THREE.Matrix4();
    for (let i = 0; i < COUNT; i++) this.sunMotesMesh.setMatrixAt(i, idMat);
    this.sunMotesMesh.instanceMatrix.needsUpdate = true;
    this.disposables.push(geo, this.sunMotesMat, this.sunMotesMesh);
    this.root.add(this.sunMotesMesh);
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
      const hadPrev = this.shownHeroId !== null;
      this.shownHeroId = targetHero;
      this.captainRig?.dispose();
      const sp = HERO_SPECS[targetHero];
      this.captainRig = buildWormRig(0, sp.hat, {
        showcase: true,
        ui: false,
        bird: sp.bird,
        slot: sp.slot,
        weapon: sp.favWeapon,
      });
      this.captainLife = new CharacterLifeClock(this.captainRig.charId, 0.37);
      this.captainHoldEuler = applyShowcaseWeaponPose(this.captainRig, sp.favWeapon);
      this.captainAnchor.add(this.captainRig.root);
      const baseSc = 0.96 * sp.bodyScale;
      this.captainAnchor.scale.setScalar(baseSc);
      if (hadPrev) {
        // 切换英雄时优雅跃降落台缓冲亮相！
        this.jumpY = 0.38;
        this.jumpVy = -1.6;
        this.squashSp.kick(3.4);
      } else {
        this.squashSp.kick(3.2);
      }
    }

    const unlockedOthers = HERO_IDS.filter(id => id !== targetHero && save.heroes[id]?.unlocked).slice(0, 2);
    const sig = unlockedOthers.join(',');
    if (sig !== this.squadSig) {
      this.squadSig = sig;
      for (const r of this.squadRigs) r.dispose();
      this.squadRigs = [];
      this.squadLives = [];
      this.squadBaseYaws = [];
      this.squadHoldEulers = [];
      for (const sm of this.squadShadows) sm.removeFromParent();
      this.squadShadows = [];

      const spots: Array<[number, number, number, number]> = [
        [-0.90, 0.321, -0.74, 0.38],
        [0.88, 0.321, -0.74, -0.38],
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
        this.squadHoldEulers.push(applyShowcaseWeaponPose(rig, sp.favWeapon, { noShadow: true }));
        rig.turnGroup.rotation.y = syaw;
        rig.root.position.set(sx, sy, sz);
        rig.root.scale.setScalar(0.72 * sp.bodyScale);
        this.squadGroup.add(rig.root);
        this.squadRigs.push(rig);
        this.squadLives.push(new CharacterLifeClock(rig.charId, 4.1 + i * 2.7));
        this.squadBaseYaws.push(syaw);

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
    if (this.jumpY <= 0.05 && emoteId !== 'sweat' && emoteId !== 'yawn' && emoteId !== 'salute') {
      this.jumpVy = emoteId === 'bye' ? 4.5 : 3.6;
    }
    this.emoteDur = 1.65;
    this.emoteTimer = this.emoteDur;
    this.squadCheerT = 1.05;
    this.captainLife?.cancelFidget();
    this.squashSp.kick(emoteId === 'sweat' ? -3.0 : 4.2);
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
      showcase: true,
      ui: false,
      bird: sp.bird,
      slot: sp.slot,
      weapon: sp.favWeapon,
    });
    this.rewardHeroLife = new CharacterLifeClock(this.rewardHeroRig.charId, 7.77);
    this.rewardHoldEuler = applyShowcaseWeaponPose(this.rewardHeroRig, sp.favWeapon);
    this.rewardHeroAnchor.add(this.rewardHeroRig.root);
    this.rewardPopT = 0.01;
    this.rewardLanded = false;
    this.rewardSquashSp.kick(3.8);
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

    // 海岛动态环境：3D 实时波浪阳光反光、椰树微摆、帆船轻晃、云团慢移、3D 草花摇曳
    if (this.outdoorGroup.visible) {
      if (this.seaShaderMat) this.seaShaderMat.uniforms.uTime.value = time;
      if (this.palmGroupRef) {
        this.palmGroupRef.rotation.z = Math.sin(time * 1.35) * 0.022;
      }
      for (let i = 0; i < this.palmFronds.length; i++) {
        const f = this.palmFronds[i];
        f.rotation.z = (f.userData.baseRz as number) + Math.sin(time * 1.9 + i * 0.7) * 0.055;
      }
      if (this.lawnFoliageMesh) {
        this.foliageTimeUniform.value = time;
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
      const bgTex = showChest ? this.proceduralSunburstTex : this.studioHangarTex;
      if (this.backdropMat.map !== bgTex) {
        this.backdropMat.map = bgTex;
        this.backdropMat.color.setHex(0xffffff);
        this.backdropMat.needsUpdate = true;
      }
      this.backdropPlane.position.set(isHangar ? 0.65 : 0, isHangar ? 0.92 : 0.72, -2.45);
      this.backdropPlane.scale.set(isHangar ? 1.28 : 1.48, isHangar ? 1.22 : 1.38, 1);
      this.backdropPlane.visible = true;
      this.hangarFloor.visible = isHangar || showChest;
    } else {
      this.backdropPlane.visible = false;
      this.hangarFloor.visible = false;
    }

    // 同步丁达尔阳光金尘（A1 广场）与摄影棚冷青聚光浮尘（B1 机库，100% GPU 顶点动画！）
    if (this.sunMotesMesh) {
      this.sunMotesMesh.visible = !showChest;
      if (this.sunMotesMesh.visible) {
        (this.sunMotesMat.uniforms.uCol.value as THREE.Color).setHex(isHangar ? 0x6ce4ff : 0xffe49c);
        this.sunMotesMat.uniforms.uOpacity.value = isHangar ? 0.22 : 0.26;
        this.sunMotesMat.uniforms.uTime.value = time;
        this.sunMotesMat.uniforms.uIsHangar.value = isHangar ? 1 : 0;
      }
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

      // 奖励英雄从宝箱口向上旋转抛物线跃出，落地重压弹起后持续欢呼挥翅与眯眼大笑！
      if (this.chestOpened && this.rewardHeroRig && this.rewardHeroLife) {
        this.rewardPopT = Math.min(1, this.rewardPopT + stepDt * 2.4);
        const k = this.rewardPopT;
        if (k >= 1 && !this.rewardLanded) {
          this.rewardLanded = true;
          this.rewardSquashSp.kick(-4.6);
        }
        const arcY = Math.sin(k * Math.PI) * 0.78;
        const landY = 0.08 + (1 - k) * 0.48 + arcY;
        const landZ = k * 0.62;
        const sc = 0.25 + 0.72 * (1 - Math.pow(1 - k, 3));
        this.rewardHeroAnchor.position.set(0, landY, landZ);
        this.rewardHeroAnchor.scale.setScalar(sc);

        const spinOut = (1 - Math.pow(1 - k, 3)) * Math.PI * 2;
        const rSq = this.rewardSquashSp.step(0, stepDt);
        updateShowcaseRig(this.rewardHeroRig, this.rewardHeroLife, stepDt, time, {
          baseYaw: 0.24 + (k < 1 ? spinOut : Math.sin(time * 2.2) * 0.36),
          holdEuler: this.rewardHoldEuler,
          jumpY: k < 1 ? arcY : 0,
          squash: rSq,
          cheerAmt: k >= 1 ? 1.0 : 0.4,
          intensity: 1.0,
        });
      }
      return;
    }

    // 追踪转盘拖拽角速度，赋予主角真实惯性侧倾与头部滞后跟随！
    const rawYawVel = stepDt > 0.001 ? (this.heroYaw - this.lastHeroYaw) / stepDt : 0;
    this.lastHeroYaw = this.heroYaw;
    this.yawVelSmooth = dampExp(this.yawVelSmooth, Math.max(-8, Math.min(8, rawYawVel)), 10, stepDt);
    this.squadCheerT = Math.max(0, this.squadCheerT - stepDt);

    if (this.captainRig && this.captainLife) {
      if (this.jumpY > 0 || this.jumpVy !== 0) {
        this.jumpVy -= 15.5 * stepDt;
        this.jumpY += this.jumpVy * stepDt;
        if (this.jumpY <= 0) {
          this.jumpY = 0;
          this.jumpVy = 0;
          this.squashSp.kick(-3.4);
          this.captainLife.triggerBlink();
        }
      }
      this.emoteTimer = Math.max(0, this.emoteTimer - stepDt);

      const sq = this.squashSp.step(0, stepDt);
      const sp = HERO_SPECS[this.shownHeroId ?? 'snowball'];
      // 装扮页给白霸和狮王的冠羽与高举道具留出标题安全区。
      const modeMul = isHangar ? (sp.bird === 'goose' ? 1.04 : 1.16) : 1.08;
      const baseSc = 0.96 * sp.bodyScale * modeMul;
      this.captainAnchor.position.set(0, 0.245 + this.jumpY, 0.52);
      this.captainAnchor.scale.setScalar(baseSc);
      this.captainShadow.scale.setScalar(Math.max(0.45, 1 - this.jumpY * 0.38));

      const em = this.emoteTimer > 0 ? this.activePreviewEmote : null;
      const emProg = em ? 1 - this.emoteTimer / Math.max(0.1, this.emoteDur) : 0;
      updateShowcaseRig(this.captainRig, this.captainLife, stepDt, time, {
        baseYaw: this.heroYaw,
        holdEuler: this.captainHoldEuler,
        jumpY: this.jumpY,
        squash: sq,
        yawVel: this.yawVelSmooth,
        emote: em,
        emoteProgress: emProg,
        intensity: 1.0,
      });
    }

    for (let i = 0; i < this.squadRigs.length; i++) {
      const r = this.squadRigs[i];
      const life = this.squadLives[i];
      if (!life) continue;
      // 左侧队友略向右看队长、右侧队友略向左看队长；队长触发嘲讽时队友一起蹦跶起哄！
      const lookCenter = i === 0 ? -0.14 : 0.14;
      updateShowcaseRig(r, life, stepDt, time, {
        baseYaw: this.squadBaseYaws[i] ?? (i === 0 ? 0.38 : -0.38),
        holdEuler: this.squadHoldEulers[i] ?? null,
        cheerAmt: this.squadCheerT > 0 ? Math.min(1, this.squadCheerT * 1.4) : 0,
        lookAtYaw: this.squadCheerT > 0 ? lookCenter * 2.0 : lookCenter,
        intensity: 0.88,
      });
    }
  }

  dispose(): void {
    this.sunLight.shadow.dispose();
    this.captainRig?.dispose();
    this.rewardHeroRig?.dispose();
    for (const r of this.squadRigs) r.dispose();
    disposeUi(this.root);
    for (const d of this.disposables) d.dispose();
    this.root.removeFromParent();
  }
}
