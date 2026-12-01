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
import { Spring } from '../ui3d/vox';
import { getDuckovModel } from './duckovModels';
import {
  buildBlocks,
  disposeUi,
  matLamp,
  type BoxSpec,
} from './uiKit';
import { applyShowcaseWeaponPose, buildWormRig, type WormRig } from './wormBody';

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

function makeLawnTexture(): THREE.CanvasTexture {
  const c = makeCanvas(512, 512);
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const rg = g.createRadialGradient(240, 290, 24, 256, 260, 320);
  rg.addColorStop(0.0, '#8bc864');
  rg.addColorStop(0.42, '#68ac46');
  rg.addColorStop(0.78, '#4c8e36');
  rg.addColorStop(1.0, '#366f28');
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
  private lawnFoliageBase: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; ry: number; sway: number }> = [];
  private sunMotesMesh!: THREE.InstancedMesh;
  private sunMotesMat!: THREE.ShaderMaterial;
  private sunMotesBase: Array<{ x: number; y: number; z: number; spd: number; ph: number; sc: number }> = [];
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
  private captainHoldEuler = new THREE.Euler();
  private captainShadow: THREE.Mesh;
  private shownHeroId: HeroId | null = null;

  private squadGroup = new THREE.Group();
  private squadRigs: WormRig[] = [];
  private squadHoldEulers: THREE.Euler[] = [];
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
  private rewardHoldEuler = new THREE.Euler();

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

    // 1. 电影级 4:1 黄金时分侧顶光 + 2048 柔影 + 冷天光轮廓逆光（告别正面闪光灯洗白！）
    const lp = getRenderLookPreset().plaza;
    this.hemiLight = new THREE.HemisphereLight(lp.hemiSky, lp.hemiGround, lp.hemiInt);
    this.sunLight = new THREE.DirectionalLight(lp.sunCol, lp.sunInt);
    this.sunLight.position.set(-5.6, 6.2, 2.4);
    this.sunLight.target.position.set(0, 0.30, 0.35);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 1.0;
    this.sunLight.shadow.camera.far = 18;
    this.sunLight.shadow.camera.left = -3.4;
    this.sunLight.shadow.camera.right = 3.4;
    this.sunLight.shadow.camera.top = 3.2;
    this.sunLight.shadow.camera.bottom = -2.2;
    this.sunLight.shadow.bias = -0.00025;
    this.sunLight.shadow.normalBias = 0.006;
    this.sunLight.shadow.radius = 3.5;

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
      opacity: 0.72,
      depthWrite: false,
    });
    this.disposables.push(shadowGeo, shadowMat);
    this.captainShadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.captainShadow.position.set(0, 0.248, 0.52);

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
          float y = clamp(vUv.y, 0.0, 1.0);
          vec3 col = y < 0.38
            ? mix(uHorizon, uMid, smoothstep(0.0, 0.38, y))
            : mix(uMid, uZenith, pow(smoothstep(0.35, 1.0, y), 0.85));
          // 左上方与主太阳光方向一致的暖金太阳晕与柔和霞光
          vec2 sunP = vec2(0.28, 0.56);
          vec2 d = (vUv - sunP) * vec2(2.4, 1.0);
          float dist = length(d);
          float halo = exp(-dist * 2.8) * 0.36 + exp(-dist * 9.5) * 0.42;
          float disc = smoothstep(0.085, 0.042, dist) * 0.85;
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
        uShallow: { value: new THREE.Color(0x28d6c8) },
        uMidSea: { value: new THREE.Color(0x1094cc) },
        uDeepSea: { value: new THREE.Color(0x0b579c) },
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
          vec3 sunDir = normalize(vec3(-0.58, 0.42, -0.70));
          float fresnel = pow(1.0 - max(0.0, dot(n, vDir)), 3.8);
          waterCol = mix(waterCol, uHorizon * 0.96, clamp(fresnel * 0.34 + smoothstep(0.80, 1.0, vUv.y) * 0.26, 0.0, 0.68));

          // 跃动碎金阳光反射高光带
          vec3 hVec = normalize(sunDir + vDir);
          float ndh = max(0.0, dot(n, hVec));
          float glint = pow(ndh, 110.0) * 1.85 + pow(ndh, 24.0) * 0.24;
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
    const seaGeo = new THREE.PlaneGeometry(42, 16.5, 48, 24).rotateX(-Math.PI / 2);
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
    // 升级为受真实阳光与暖天光次表面散射照亮的宫崎骏级奶油棉云（通透蓬松绝不发灰！）
    const puffGeo = new THREE.IcosahedronGeometry(1, 2);
    const cloudTopMat = new THREE.MeshStandardMaterial({
      color: 0xfffcf5,
      emissive: 0x4b6285,
      emissiveIntensity: 0.22,
      roughness: 0.88,
      metalness: 0.0,
    });
    const cloudBotMat = new THREE.MeshStandardMaterial({
      color: 0xc2def7,
      emissive: 0x2f4b72,
      emissiveIntensity: 0.20,
      roughness: 0.92,
      metalness: 0.0,
    });
    this.disposables.push(puffGeo, cloudTopMat, cloudBotMat);

    const specs: Array<{ x: number; y: number; z: number; sc: number; spd: number }> = [
      { x: -3.8, y: 2.08, z: -12.8, sc: 0.52, spd: 0.065 },
      { x: 0.45, y: 2.02, z: -12.4, sc: 0.56, spd: 0.050 },
      { x: 4.05, y: 2.12, z: -12.0, sc: 0.58, spd: 0.060 },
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
    // 1. 两侧队友精雕圆润石灰岩+胡桃木圆台（Blender BVH AO 软陶道具！）
    for (const sx of [-0.90, 0.88]) {
      const pad = buildDioramaProp('prop:plaza_stone_pad', { castShadow: true, receiveShadow: true });
      if (pad) {
        pad.position.set(sx, 0.0, -0.74);
        pad.rotation.y = sx < 0 ? 0.35 : -0.45;
        this.outdoorGroup.add(pad);
      }
    }

    // 2. 前景海岸圆润鹅卵石礁簇（软陶鹅卵石，告别方块石头）
    const bldL = buildDioramaProp('prop:plaza_boulders', { castShadow: true, receiveShadow: true });
    if (bldL) {
      bldL.position.set(-1.55, 0.0, 1.72);
      bldL.rotation.y = 0.4;
      bldL.scale.setScalar(0.92);
      this.outdoorGroup.add(bldL);
    }
    const bldR = buildDioramaProp('prop:plaza_boulders', { castShadow: true, receiveShadow: true });
    if (bldR) {
      bldR.position.set(1.58, 0.0, 1.54);
      bldR.rotation.y = -1.2;
      bldR.scale.setScalar(1.05);
      this.outdoorGroup.add(bldR);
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

    // 4. 单 Draw Call 铺设 240 簇微缩嫩草簇与小雏菊（升级 MeshStandardMaterial 接收真实阳光投影！）
    const mkBlade = (tx: number, tz: number, rz: number, ry: number, h: number) => {
      const g = new THREE.BoxGeometry(0.017, h, 0.009).translate(0, h * 0.5, 0);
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
    this.foliageMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, metalness: 0.0 });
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
      if (Math.hypot(fx, fz - 0.52) < 1.18) continue;
      if (Math.abs(fx) > 0.36 && Math.abs(fx) < 1.48 && fz < -0.15 && fz > -1.28) continue;
      const isDaisy = fIdx % 9 === 0;
      const sx = isDaisy ? 1.55 : 0.88 + nextRnd() * 0.48;
      const sy = isDaisy ? 0.22 : 0.72 + nextRnd() * 0.45;
      const ry = nextRnd() * Math.PI * 2;
      const fy = isDaisy ? 0.016 : 0.012;
      this.lawnFoliageBase.push({ x: fx, y: fy, z: fz, sx, sy, sz: sx, ry, sway: isDaisy ? 0.02 : 0.065 });
      this._folPos.set(fx, fy, fz);
      this._folEuler.set(0, ry, 0);
      this._folQuat.setFromEuler(this._folEuler);
      this._folScl.set(sx, sy, sx);
      this._folM4.compose(this._folPos, this._folQuat, this._folScl);
      this.lawnFoliageMesh.setMatrixAt(fIdx, this._folM4);
      cTmp.setHex(
        isDaisy
          ? fIdx % 18 === 0
            ? 0xffdf59
            : 0xfff8e6
          : fIdx % 3 === 0
            ? 0x72be4c
            : fIdx % 3 === 1
              ? 0x529c3a
              : 0x3b7d2b,
      );
      this.lawnFoliageMesh.setColorAt(fIdx, cTmp);
      fIdx++;
    }
    this.lawnFoliageMesh.count = fIdx;
    this.lawnFoliageMesh.instanceMatrix.needsUpdate = true;
    if (this.lawnFoliageMesh.instanceColor) this.lawnFoliageMesh.instanceColor.needsUpdate = true;
    this.outdoorGroup.add(this.lawnFoliageMesh);

    // 5. 保留轻量飘动小战旗锚点（挂在后方微缩旗杆）
    this.bannerCloth = new THREE.Group();
    this.bannerCloth.position.set(-1.73, 1.01, -2.25);
    this.outdoorGroup.add(this.bannerCloth);

    // 6. 海面随波轻晃的 Blender 软陶鼓帆木帆船（优雅落于雪球队长与绿头猛男之间的碧海留白！）
    this.boatGroup.position.set(0.62, 0.04, -7.2);
    const boatProp = buildDioramaProp('prop:plaza_boat', { castShadow: false, receiveShadow: true });
    if (boatProp) {
      boatProp.scale.setScalar(0.86);
      boatProp.rotation.y = -0.32;
      this.boatGroup.add(boatProp);
    }
    this.outdoorGroup.add(this.boatGroup);
  }

  private buildPropsWithAngles(): void {
    // 1. 左侧 Blender 精雕弧形热带软陶椰子树（完整将翠绿弯曲羽叶收进左上天空框景！）
    const palm = buildDioramaProp('prop:plaza_palm', { castShadow: true, receiveShadow: true });
    if (palm) {
      palm.position.set(-2.55, -0.22, -3.55);
      palm.scale.setScalar(0.70);
      palm.rotation.set(0.05, 0.35, -0.14);
      this.outdoorGroup.add(palm);
      this.palmGroupRef = palm;
    }

    // 2. 右侧 Blender 精雕红白条纹圆润帆布露营帐篷 + 木箱 + 战术油桶
    const tent = buildDioramaProp('prop:plaza_tent', { castShadow: true, receiveShadow: true });
    if (tent) {
      tent.position.set(1.88, 0.0, -1.08);
      tent.rotation.y = -0.68;
      tent.scale.setScalar(1.02);
      this.outdoorGroup.add(tent);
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
          float vertFade = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.25, vUv.y);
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
    // 单 Draw Call 40 粒菲涅尔柔焦光晕丁达尔阳光金尘 / 机库冷青浮尘（中心暖亮边缘羽化，绝无生硬白圆点！）
    const COUNT = 40;
    const geo = new THREE.IcosahedronGeometry(0.036, 1);
    this.sunMotesMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uCol: { value: new THREE.Color(0xffe49c) },
        uOpacity: { value: 0.56 },
      },
      vertexShader: `
        varying vec3 vNrm;
        varying vec3 vView;
        void main() {
          vec4 mv = vec4(position, 1.0);
          vec3 objN = normal;
          #ifdef USE_INSTANCING
            mv = instanceMatrix * mv;
            objN = mat3(instanceMatrix) * objN;
          #endif
          mv = modelViewMatrix * mv;
          vNrm = normalize(normalMatrix * objN);
          vView = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        precision highp float;
        uniform vec3 uCol;
        uniform float uOpacity;
        varying vec3 vNrm;
        varying vec3 vView;
        void main() {
          float ndv = clamp(dot(normalize(vNrm), normalize(vView)), 0.0, 1.0);
          float softOrb = pow(ndv, 2.8);
          float core = pow(ndv, 7.0) * 0.65;
          gl_FragColor = vec4(uCol * (1.25 + core), softOrb * uOpacity);
        }
      `,
    });
    this.sunMotesMesh = new THREE.InstancedMesh(geo, this.sunMotesMat, COUNT);
    this.sunMotesMesh.frustumCulled = false;
    this.sunMotesMesh.renderOrder = 8;
    let seed = 0x243f6a88;
    const rnd = () => {
      seed = (Math.imul(seed ^ (seed >>> 15), 0x85ebca6b) + 0xc2b2ae35) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < COUNT; i++) {
      this.sunMotesBase.push({
        x: (rnd() - 0.56) * 5.2,
        y: 0.32 + rnd() * 2.15,
        z: -2.4 + rnd() * 3.8,
        spd: 0.22 + rnd() * 0.42,
        ph: rnd() * Math.PI * 2,
        sc: 0.52 + rnd() * 1.05,
      });
    }
    this.disposables.push(geo, this.sunMotesMat);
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
      this.shownHeroId = targetHero;
      this.captainRig?.dispose();
      const sp = HERO_SPECS[targetHero];
      this.captainRig = buildWormRig(0, sp.hat, {
        ui: false,
        bird: sp.bird,
        slot: sp.slot,
        weapon: sp.favWeapon,
      });
      this.captainHoldEuler = applyShowcaseWeaponPose(this.captainRig, sp.favWeapon);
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
      this.squadHoldEulers = [];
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
        this.squadHoldEulers.push(applyShowcaseWeaponPose(rig, sp.favWeapon, { noShadow: true }));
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
    this.rewardHoldEuler = applyShowcaseWeaponPose(this.rewardHeroRig, sp.favWeapon);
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

    // 同步丁达尔阳光金尘（A1 广场）与摄影棚冷青聚光浮尘（B1 机库）
    if (this.sunMotesMesh) {
      this.sunMotesMesh.visible = !showChest;
      if (this.sunMotesMesh.visible) {
        (this.sunMotesMat.uniforms.uCol.value as THREE.Color).setHex(isHangar ? 0x6ce4ff : 0xffe49c);
        this.sunMotesMat.uniforms.uOpacity.value = isHangar ? 0.22 : 0.26;
        this._folQuat.identity();
        for (let i = 0; i < this.sunMotesBase.length; i++) {
          const m = this.sunMotesBase[i];
          const t = time * m.spd + m.ph;
          const mx = isHangar ? m.x * 0.42 + Math.sin(t * 0.9) * 0.14 : m.x + Math.sin(t * 0.7) * 0.26;
          const my = 0.28 + ((((m.y + time * 0.08 * m.spd) % 2.15) + 2.15) % 2.15);
          const mz = isHangar ? 0.52 + (m.z + 0.5) * 0.28 : m.z + Math.cos(t * 0.65) * 0.18;
          const pulse = m.sc * (0.55 + 0.45 * Math.sin(time * 2.2 + m.ph * 2.0));
          this._folPos.set(mx, my, mz);
          this._folScl.setScalar(pulse);
          this._folM4.compose(this._folPos, this._folQuat, this._folScl);
          this.sunMotesMesh.setMatrixAt(i, this._folM4);
        }
        this.sunMotesMesh.instanceMatrix.needsUpdate = true;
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
        const rB = this.rewardHeroRig.bones;
        if (rB.wingL && rB.wingR) {
          rB.wingL.rotation.set(-0.24 + Math.sin(time * 16) * 0.18, 0, 0.48 + Math.sin(time * 16) * 0.28);
          rB.wingR.rotation.set(
            this.rewardHoldEuler.x + Math.sin(time * 12) * 0.08,
            this.rewardHoldEuler.y,
            this.rewardHoldEuler.z - Math.abs(Math.sin(time * 12)) * 0.12,
          );
        }
        if (rB.jaw) {
          rB.jaw.rotation.x = 0.24 + Math.abs(Math.sin(time * 8)) * 0.14;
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
      const tightHead = !B.neck;
      if (B.head) {
        if (em === 'question') {
          B.head.rotation.set(0.03, tightHead ? 0.06 : 0.10, tightHead ? 0.08 : 0.12);
        } else if (em === 'laugh') {
          B.head.rotation.set((tightHead ? -0.07 : -0.14) + Math.sin(time * 20) * (tightHead ? 0.04 : 0.09), 0, 0);
        } else if (em === 'sweat') {
          B.head.rotation.set(tightHead ? 0.05 : 0.10, Math.sin(time * 36) * (tightHead ? 0.05 : 0.10), 0);
        } else {
          B.head.rotation.set(Math.sin(time * 1.8) * (tightHead ? 0.025 : 0.04), Math.cos(time * 1.2) * (tightHead ? 0.045 : 0.07), 0);
        }
      }
      if (B.neck) {
        B.neck.rotation.set(Math.sin(time * 2.1) * 0.06, 0, 0);
      }
      if (B.wingL && B.wingR) {
        const h = this.captainHoldEuler;
        const airborne = this.jumpY > 0.02;
        if (airborne) {
          const fl = Math.sin(time * 30);
          B.wingL.rotation.set(-0.22 + fl * 0.14, 0, 0.58 + fl * 0.34);
          B.wingR.rotation.set(h.x - 0.10 + fl * 0.08, h.y, h.z - 0.18 - fl * 0.12);
        } else if (em === 'laugh' || em === 'bye') {
          const fl = Math.sin(time * 28);
          B.wingL.rotation.set(-0.42 + fl * 0.25, 0, 0.62 + fl * 0.36);
          B.wingR.rotation.set(h.x - 0.08 + fl * 0.09, h.y, h.z - 0.10 - Math.abs(fl) * 0.10);
        } else if (em === 'sweat') {
          const fl = Math.sin(time * 36);
          B.wingL.rotation.set(-0.78 + fl * 0.14, 0, 0.52 + fl * 0.12);
          B.wingR.rotation.set(h.x - 0.14 + fl * 0.08, h.y, h.z - 0.08);
        } else if (em === 'salute') {
          B.wingL.rotation.set(-0.88, 0, 0.64);
          B.wingR.rotation.set(h.x, h.y, h.z);
        } else if (em === 'taunt') {
          const fl = Math.sin(time * 22);
          B.wingL.rotation.set(0.15 + fl * 0.22, 0, 0.44 + Math.abs(fl) * 0.24);
          B.wingR.rotation.set(h.x + fl * 0.08, h.y, h.z - 0.08);
        } else {
          // 柔和待机呼吸：右翅保持稳固托枪微晃，左翅自然随呼吸轻摆（0 缩放、0 脱节！）
          B.wingL.rotation.set(Math.sin(time * 2.4) * 0.05, 0, 0.06 + Math.sin(time * 2.8) * 0.04);
          B.wingR.rotation.set(h.x + Math.sin(time * 2.4) * 0.04, h.y, h.z + Math.cos(time * 2.2) * 0.03);
        }
      } else if (B.wings) {
        B.wings.scale.set(1, 1, 1);
        B.wings.rotation.x = Math.sin(time * 2.8) * 0.06;
      }
      if (B.jaw) {
        B.jaw.rotation.x =
          em === 'yawn'
            ? 0.44
            : em === 'laugh' || em === 'sweat'
              ? 0.24 + Math.abs(Math.sin(time * 22)) * 0.18
              : em
                ? 0.18
                : 0;
      }
    }

    for (let i = 0; i < this.squadRigs.length; i++) {
      const r = this.squadRigs[i];
      const b = Math.sin(time * 3.1 + i * 1.4) * 0.025;
      r.turnGroup.scale.set(1 - b * 0.4, 1 + b, 1 - b * 0.4);
      if (r.bones.head) {
        r.bones.head.rotation.y = Math.sin(time * 1.6 + i) * (r.bones.neck ? 0.12 : 0.06);
      }
      if (r.bones.wingL && r.bones.wingR) {
        const sh = this.squadHoldEulers[i];
        r.bones.wingL.rotation.set(Math.sin(time * 2.2 + i) * 0.04, 0, 0.06 + Math.sin(time * 2.6 + i) * 0.04);
        if (sh) {
          r.bones.wingR.rotation.set(sh.x + Math.sin(time * 2.2 + i) * 0.035, sh.y, sh.z + Math.cos(time * 2.0 + i) * 0.025);
        }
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
