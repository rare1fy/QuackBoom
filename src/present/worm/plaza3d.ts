// 《嘎嘎乱炸》A1 荒野乱斗风高精度 3D 海岸阳光广场舞台 + B1 暗蓝机库舞台 + B4 金芒爆裂开箱舞台（PlazaStage）
// 严格按 1536×1024 镜头透视几何对位 A1 实机效果图：
// - 海岸广场态（home / events / quests）：晴空蔚蓝渐变、齐腰碧海波纹、海面白帆船、右远景红白灯塔礁岛、
//   左前景弧形椰子树与红底金鸭木架旗、右中景斜坡野战帐篷、左右双层灰岩助威台（尖叫小黄 & 绿头猛男）与中央黄金青光八角展台
// - 英雄养成态（brawlers）：自动切换暗蓝机库天窗光束背景幕布与深蓝金属网格地坪，烘托左侧 360° 实时旋转 3D 英雄
// - 爆裂开箱态（chest）：自动切换皇家蓝金色放射星芒背景幕布，烘托中央三连点紫金 3D 宝箱与新英雄跃出演出
import * as THREE from 'three';
import {
  HERO_IDS,
  HERO_SPECS,
  type ChestRewardResult,
  type HeroId,
  type SaveData,
} from '../../core/worm/campaign';
import { makeCanvas } from '../../platform/index';
import { scene, V3 } from '../engine/world';
import { fxFlare, fxRing, fxSparks } from '../fx/fx';
import { getContactShadowTex } from '../look/pbr';
import { Spring } from '../ui3d/vox';
import { getBrawlBackdropTexture } from './brawlUiKit';
import {
  BRASS_BRIGHT,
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

const GRASS_HI = 0x88ed36;
const GRASS_MID = 0x5fd629;
const STONE_TOP = 0xcad6e8;
const STONE_MID = 0x95a4ba;
const STONE_DEEP = 0x67758a;
const GOLD_BRIGHT = 0xffe24a;
const GOLD_MID = 0xf5a311;
const GOLD_DEEP = 0xb86404;
const CYAN_GLOW = 0x24f5ff;
const CHEST_PURPLE = 0x8c2eff;
const CHEST_PURPLE_HI = 0xb66bff;
const CHEST_PURPLE_DEEP = 0x5312a8;

function makeSkyTexture(): THREE.CanvasTexture {
  const c = makeCanvas(32, 256);
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#0a65e0');
  grad.addColorStop(0.45, '#2696f7');
  grad.addColorStop(0.80, '#6ed6ff');
  grad.addColorStop(1.0, '#bcf2ff');
  g.fillStyle = grad;
  g.fillRect(0, 0, 32, 256);
  const tex = new THREE.CanvasTexture(c as HTMLCanvasElement);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSeaTexture(): THREE.CanvasTexture {
  const c = makeCanvas(256, 256);
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#0984cf');
  grad.addColorStop(0.55, '#12bde3');
  grad.addColorStop(0.88, '#3ce2ed');
  grad.addColorStop(1.0, '#c2fbff');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);

  g.fillStyle = 'rgba(255, 255, 255, 0.30)';
  for (let i = 0; i < 28; i++) {
    const rx = ((i * 73) % 230) + 6;
    const ry = ((i * 41) % 220) + 18;
    const rw = 18 + (i % 4) * 12;
    g.fillRect(rx, ry, rw, 3);
  }
  g.fillStyle = 'rgba(255, 255, 255, 0.75)';
  g.fillRect(0, 244, 256, 12);

  const tex = new THREE.CanvasTexture(c as HTMLCanvasElement);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(4, 1);
  return tex;
}

function makeLawnTexture(): THREE.CanvasTexture {
  const c = makeCanvas(256, 256);
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const rg = g.createRadialGradient(128, 138, 16, 128, 138, 155);
  rg.addColorStop(0.0, '#9af540');
  rg.addColorStop(0.55, '#6fe02c');
  rg.addColorStop(1.0, '#44ba22');
  g.fillStyle = rg;
  g.fillRect(0, 0, 256, 256);

  g.fillStyle = 'rgba(255, 255, 190, 0.12)';
  for (let i = 0; i < 6; i++) {
    g.fillRect(0, i * 44, 256, 18);
  }
  const tex = new THREE.CanvasTexture(c as HTMLCanvasElement);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class PlazaStage {
  readonly root = new THREE.Group();

  private outdoorGroup = new THREE.Group();
  private pedestalGroup = new THREE.Group();
  private turntableRing = new THREE.Group();

  // B1 暗蓝机库与 B4 皇家蓝金芒舞台幕布
  private backdropPlane: THREE.Mesh;
  private backdropMat: THREE.MeshBasicMaterial;
  private hangarFloor: THREE.Mesh;

  private captainAnchor = new THREE.Group();
  private captainRig: WormRig | null = null;
  private captainShadow: THREE.Mesh;
  private shownHeroId: HeroId | null = null;

  private squadGroup = new THREE.Group();
  private squadRigs: WormRig[] = [];
  private squadShadows: THREE.Mesh[] = [];
  private squadSig = '';

  // 爆裂三连点补给箱舞台组
  private chestStage = new THREE.Group();
  private chestBody = new THREE.Group();
  private chestLidPivot = new THREE.Group();
  private chestBadgeMesh: THREE.Mesh;
  private chestGlowRing: THREE.Mesh;
  private chestSunburst: THREE.Group;
  private rewardHeroAnchor = new THREE.Group();
  private rewardHeroRig: WormRig | null = null;

  heroYaw = 0.24;
  private jumpY = 0;
  private jumpVy = 0;
  private emoteTimer = 0;
  private squashSp = new Spring(320, 16);

  chestActive = false;
  chestTapCount = 0;
  chestOpened = false;
  chestVisualTier: 'common' | 'rare' | 'epic' = 'common';
  chestResult: ChestRewardResult | null = null;
  private chestDropY = 0;
  private chestDropVy = 0;
  private chestSquashSp = new Spring(340, 15);
  private chestLidAngle = 0;
  private rewardPopScale = 0;

  private disposables: Array<{ dispose(): void }> = [];

  constructor() {
    this.root.name = 'supercell_plaza_stage';
    this.root.position.set(0, PLAZA_Y, 0);
    this.root.visible = false;
    scene.add(this.root);

    this.chestSunburst = new THREE.Group();
    this.chestBadgeMesh = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.09), matLamp(0xffd426, 1.9));
    this.chestGlowRing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.68, 0.76, 0.035, 16),
      matLamp(0x28d8ff, 1.55),
    );
    this.disposables.push(this.chestBadgeMesh.geometry, this.chestGlowRing.geometry);

    const shadowGeo = new THREE.PlaneGeometry(1.25, 0.92);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: getContactShadowTex(),
      transparent: true,
      depthWrite: false,
    });
    this.disposables.push(shadowGeo, shadowMat);
    this.captainShadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.captainShadow.position.set(0, 0.248, 0.52);

    // 室内/庆典全屏背景板（B1 暗蓝机库 / B4 皇家蓝金芒）
    this.backdropMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      depthWrite: false,
      toneMapped: false,
    });
    const bgGeo = new THREE.PlaneGeometry(11.5, 5.8);
    this.backdropPlane = new THREE.Mesh(bgGeo, this.backdropMat);
    this.backdropPlane.position.set(0.65, 1.15, -2.1);
    this.backdropPlane.visible = false;

    const floorGeo = new THREE.PlaneGeometry(14, 7).rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshBasicMaterial({
      color: 0x0b1838,
      toneMapped: false,
    });
    this.hangarFloor = new THREE.Mesh(floorGeo, floorMat);
    this.hangarFloor.position.set(0, -0.02, -0.2);
    this.hangarFloor.visible = false;
    this.disposables.push(bgGeo, this.backdropMat, floorGeo, floorMat);
    this.root.add(this.backdropPlane, this.hangarFloor);

    this.root.add(this.outdoorGroup);
    this.root.add(this.pedestalGroup);
    this.root.add(this.captainShadow);

    this.buildSkyAndOcean();
    this.buildIslandDeck();
    this.buildPropsWithAngles();
    this.buildTurntable();
    this.buildSupplyChestStage();

    this.captainAnchor.position.set(0, 0.245, 0.52);
    this.root.add(this.captainAnchor);
    this.outdoorGroup.add(this.squadGroup);
  }

  private buildSkyAndOcean(): void {
    const skyTex = makeSkyTexture();
    const skyMat = new THREE.MeshBasicMaterial({
      map: skyTex,
      depthWrite: false,
      toneMapped: false,
    });
    const skyMesh = new THREE.Mesh(new THREE.PlaneGeometry(38, 14), skyMat);
    skyMesh.position.set(0, 4.1, -16.5);
    this.disposables.push(skyTex, skyMat, skyMesh.geometry);
    this.outdoorGroup.add(skyMesh);

    // 齐腰海平线碧海波光层（远端延伸至 z=-16.2，让海天交界线精准落在 A1 的 y≈360px！）
    const seaTex = makeSeaTexture();
    const seaMat = new THREE.MeshBasicMaterial({
      map: seaTex,
      toneMapped: false,
    });
    const seaMesh = new THREE.Mesh(new THREE.PlaneGeometry(36, 15.2).rotateX(-Math.PI / 2), seaMat);
    seaMesh.position.set(0, 0.04, -8.8);
    this.disposables.push(seaTex, seaMat, seaMesh.geometry);
    this.outdoorGroup.add(seaMesh);

    // 阳光草坪主地面
    const lawnTex = makeLawnTexture();
    const lawnMat = new THREE.MeshStandardMaterial({
      map: lawnTex,
      roughness: 0.70,
      metalness: 0.02,
    });
    const lawnMesh = new THREE.Mesh(new THREE.BoxGeometry(12.0, 0.28, 4.8), lawnMat);
    lawnMesh.position.set(0, -0.11, 0.45);
    lawnMesh.receiveShadow = true;
    this.disposables.push(lawnTex, lawnMat, lawnMesh.geometry);
    this.outdoorGroup.add(lawnMesh);
  }

  private buildIslandDeck(): void {
    // 严格按 A1 透视投影反推世界坐标，确保左右石阶、前景草花岩石、红战旗、白帆船、远景灯塔 1:1 落位！
    const boxes: BoxSpec[] = [
      // 1. 左后与右后双层灰白石阶助威台（对应 A1 x=445px 尖叫小黄 & x=1075px 绿头猛男）
      [-0.90, 0.08, 1.05, 0.20, -0.72, 0.92, STONE_DEEP],
      [-0.90, 0.22, 0.86, 0.14, -0.74, 0.76, STONE_MID],
      [-0.90, 0.31, 0.78, 0.05, -0.74, 0.70, STONE_TOP],

      [0.88, 0.08, 1.05, 0.20, -0.72, 0.92, STONE_DEEP],
      [0.88, 0.22, 0.86, 0.14, -0.74, 0.76, STONE_MID],
      [0.88, 0.31, 0.78, 0.05, -0.74, 0.70, STONE_TOP],

      // 2. 左下前景立体体素草簇、灰石与小白雏菊（对应 A1 左下角微距草花！）
      [-1.32, 0.08, 0.34, 0.18, 2.02, 0.28, STONE_MID],
      [-1.28, 0.14, 0.22, 0.10, 2.00, 0.20, STONE_TOP],
      [-1.56, 0.14, 0.09, 0.26, 2.06, 0.09, GRASS_HI],
      [-1.45, 0.18, 0.08, 0.32, 2.08, 0.08, GRASS_MID],
      [-1.62, 0.22, 0.15, 0.15, 1.98, 0.05, 0xffffff],
      [-1.62, 0.22, 0.05, 0.05, 2.01, 0.04, GOLD_BRIGHT],
      [-0.98, 0.10, 0.07, 0.18, 1.82, 0.07, GRASS_HI],
      [-0.91, 0.13, 0.07, 0.22, 1.84, 0.07, GRASS_MID],

      // 右下前景灰岩石块与白雏菊（对应 A1 右下角按键上方微距石块白花！）
      [1.36, 0.10, 0.44, 0.20, 1.72, 0.34, STONE_MID],
      [1.42, 0.18, 0.30, 0.12, 1.70, 0.24, STONE_TOP],
      [1.56, 0.24, 0.14, 0.14, 1.62, 0.05, 0xffffff],
      [1.56, 0.24, 0.05, 0.05, 1.65, 0.04, GOLD_BRIGHT],

      // 3. 左侧 T 型木架红底金鸭营地战旗（精准位于紫色英雄钮与尖叫小黄之间 x≈345px！）
      [-1.56, 0.78, 0.07, 1.48, -1.55, 0.07, 0x824c26],
      [-1.12, 0.78, 0.07, 1.48, -1.55, 0.07, 0x824c26],
      [-1.34, 1.42, 0.62, 0.09, -1.55, 0.09, 0xa36436],
      [-1.34, 1.02, 0.40, 0.66, -1.55, 0.04, 0xe83d30],
      [-1.34, 0.64, 0.26, 0.12, -1.55, 0.04, 0xe83d30],
      [-1.34, 1.04, 0.16, 0.14, -1.52, 0.04, GOLD_BRIGHT],
      [-1.29, 1.12, 0.09, 0.09, -1.52, 0.04, GOLD_BRIGHT],

      // 4. 海面白色三角帆小船（位于绿头猛男右上方碧海 x≈1215px！）
      [2.42, 0.08, 0.48, 0.12, -5.2, 0.22, 0xd94e28],
      [2.42, 0.42, 0.05, 0.64, -5.2, 0.05, WALNUT],
      [2.48, 0.44, 0.30, 0.52, -5.18, 0.04, 0xffffff],
      [2.30, 0.38, 0.18, 0.38, -5.18, 0.04, 0xf2f7ff],

      // 5. 远景右后方礁石草坪灯塔海岛（位于 A1 右上远景海平线 x≈1390px！）
      [4.45, 0.28, 2.35, 0.68, -7.8, 1.45, STONE_MID],
      [4.15, 0.18, 1.65, 0.46, -7.4, 1.15, STONE_DEEP],
      [4.45, 0.66, 2.15, 0.14, -7.8, 1.32, GRASS_MID],
      [3.82, 0.92, 0.09, 0.42, -7.6, 0.09, 0x8a5229],
      [3.82, 1.15, 0.42, 0.11, -7.6, 0.42, GRASS_HI],
      [5.06, 0.88, 0.09, 0.38, -7.7, 0.09, 0x8a5229],
      [5.06, 1.10, 0.38, 0.11, -7.7, 0.38, GRASS_HI],
      // 五层红白海岸灯塔
      [4.58, 0.92, 0.38, 0.38, -7.8, 0.38, 0xf7faff],
      [4.58, 1.22, 0.34, 0.25, -7.8, 0.34, 0xe3342b],
      [4.58, 1.46, 0.30, 0.26, -7.8, 0.30, 0xf7faff],
      [4.58, 1.68, 0.36, 0.12, -7.8, 0.36, 0x2c3b59],
      [4.58, 1.82, 0.24, 0.18, -7.8, 0.24, 0xfff59e],
      [4.58, 1.98, 0.30, 0.12, -7.8, 0.30, 0xe3342b],

      // 6. 远空双色阶立体白云（中上云朵 + 右上云群）
      [0.08, 2.68, 1.45, 0.20, -11.5, 0.42, 0xd6ebff],
      [0.12, 2.86, 1.15, 0.24, -11.4, 0.42, 0xffffff],
      [0.24, 3.04, 0.65, 0.18, -11.35, 0.40, 0xffffff],

      [3.35, 2.58, 2.45, 0.22, -11.2, 0.46, 0xd6ebff],
      [3.42, 2.78, 1.98, 0.30, -11.1, 0.46, 0xffffff],
      [3.18, 3.02, 1.18, 0.22, -11.05, 0.42, 0xffffff],

      // 7. 右侧帐篷旁补给木箱与蓝油桶
      [1.96, 0.18, 0.32, 0.32, -0.35, 0.32, 0x9e6332],
      [1.96, 0.35, 0.34, 0.05, -0.35, 0.34, 0xc48249],
      [1.68, 0.15, 0.22, 0.26, -0.42, 0.22, 0x2c5696],
    ];

    const deckMesh = buildBlocks(boxes);
    deckMesh.receiveShadow = true;
    this.outdoorGroup.add(deckMesh);
  }

  private buildPropsWithAngles(): void {
    // 左侧弧形分节热带椰子树（刚好从左侧紫色按钮后方穿出，树冠衬托左上奖杯条！）
    const palmGroup = new THREE.Group();
    palmGroup.position.set(-1.78, 0.0, -0.55);
    const trunkSegs: BoxSpec[] = [];
    for (let i = 0; i < 7; i++) {
      trunkSegs.push([
        i * 0.075,
        0.18 + i * 0.29,
        0.28 - i * 0.012,
        0.31,
        0,
        0.28 - i * 0.012,
        i % 2 === 0 ? 0x8f562c : 0xa6683a,
      ]);
    }
    palmGroup.add(buildBlocks(trunkSegs));

    const crownX = 0.48;
    const crownY = 2.18;
    const frondAngles = [
      [0.15, 0.28, -0.36],
      [-0.12, 1.22, -0.40],
      [0.18, 2.32, -0.34],
      [-0.15, -0.82, -0.42],
      [0.10, -1.92, -0.38],
    ];
    for (const [rx, ry, rz] of frondAngles) {
      const f = buildBlocks([
        [0.36, 0.04, 0.74, 0.09, 0, 0.28, GRASS_HI],
        [0.80, -0.07, 0.48, 0.08, 0, 0.22, GRASS_MID],
      ]);
      f.position.set(crownX, crownY, 0);
      f.rotation.set(rx, ry, rz);
      palmGroup.add(f);
    }
    this.outdoorGroup.add(palmGroup);

    // 右侧真实斜坡 A 字营地帐篷（披红底金鸭横幅，精准位于绿头猛男右侧 x≈1395px！）
    const tent = new THREE.Group();
    tent.position.set(1.74, 0.02, -0.78);
    tent.rotation.y = -0.36;

    tent.add(
      buildBlocks([
        [0, 0.34, 0.62, 0.60, 0, 0.84, 0x2a1d17],
        [0, 0.74, 0.07, 0.07, 0, 0.98, 0x8c552b],
      ]),
    );
    const leftSlope = buildBlocks([[0, 0, 0.60, 0.07, 0, 0.92, 0xd4aa72]]);
    leftSlope.position.set(-0.21, 0.40, 0);
    leftSlope.rotation.z = 0.92;
    tent.add(leftSlope);

    const rightSlope = buildBlocks([
      [0, 0, 0.60, 0.07, 0, 0.92, 0xc79960],
      [0, 0.045, 0.46, 0.03, 0.03, 0.58, 0xe6392c],
      [0, 0.065, 0.15, 0.02, 0.03, 0.17, 0xfff0b8],
    ]);
    rightSlope.position.set(0.21, 0.40, 0);
    rightSlope.rotation.z = -0.92;
    tent.add(rightSlope);

    this.outdoorGroup.add(tent);
  }

  private buildTurntable(): void {
    // A1 标志性【多切面高光黄金八角阶梯展台 + 电光青霓虹发光盘】
    const octs: OctSpec[] = [
      { x: 0, y: 0, z: -0.04, rFront: 0.94, rBack: 1.04, depth: 0.14, color: GOLD_DEEP },
      { x: 0, y: 0, z: 0.055, rFront: 0.82, rBack: 0.92, depth: 0.10, color: GOLD_MID },
      { x: 0, y: 0, z: 0.12, rFront: 0.73, rBack: 0.80, depth: 0.055, color: GOLD_BRIGHT },
      { x: 0, y: 0, z: 0.155, rFront: 0.63, rBack: 0.67, depth: 0.04, color: STONE_DEEP },
    ];
    const baseDisc = buildBlocks([], octs);
    baseDisc.rotation.x = -Math.PI / 2;
    baseDisc.position.set(0, 0.05, 0.52);
    baseDisc.receiveShadow = true;
    this.pedestalGroup.add(baseDisc);

    const cyanDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.59, 0.62, 0.038, 8),
      matLamp(CYAN_GLOW, 1.68),
    );
    cyanDisc.rotation.y = Math.PI / 8;
    cyanDisc.position.set(0, 0.228, 0.52);
    this.disposables.push(cyanDisc.geometry);
    this.pedestalGroup.add(cyanDisc);

    const innerRing = new THREE.Mesh(
      new THREE.RingGeometry(0.44, 0.55, 8).rotateX(-Math.PI / 2),
      matLamp(0xd4ffff, 1.88),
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
    this.chestStage.position.set(0, 0.04, 0.52);
    this.chestStage.scale.setScalar(0.74);
    this.chestStage.visible = false;

    const bodyMesh = buildBlocks([
      [0, 0.28, 0.98, 0.56, 0, 0.76, CHEST_PURPLE],
      [0, 0.28, 0.88, 0.44, 0, 0.79, CHEST_PURPLE_DEEP],
      [0, 0.30, 0.80, 0.36, 0, 0.81, CHEST_PURPLE_HI],
      [-0.46, 0.28, 0.12, 0.58, 0.36, 0.12, GOLD_MID],
      [0.46, 0.28, 0.12, 0.58, 0.36, 0.12, GOLD_MID],
      [-0.46, 0.28, 0.12, 0.58, -0.36, 0.12, GOLD_MID],
      [0.46, 0.28, 0.12, 0.58, -0.36, 0.12, GOLD_MID],
      [0, 0.06, 1.04, 0.11, 0, 0.82, GOLD_DEEP],
      [0, 0.29, 1.02, 0.10, 0, 0.82, GOLD_BRIGHT],
      [0, 0.34, 0.38, 0.34, 0.41, 0.10, GOLD_BRIGHT],
      [0, 0.34, 0.13, 0.28, 0.45, 0.08, BRASS_BRIGHT],
      [0, 0.34, 0.28, 0.13, 0.45, 0.08, BRASS_BRIGHT],
    ]);
    this.chestBody.add(bodyMesh);

    this.chestBadgeMesh.position.set(0, 0.34, 0.47);
    this.chestBadgeMesh.rotation.z = Math.PI / 4;
    this.chestBody.add(this.chestBadgeMesh);

    this.chestLidPivot.position.set(0, 0.56, -0.38);
    const lidMesh = buildBlocks([
      [0, 0.12, 1.02, 0.25, 0.38, 0.80, CHEST_PURPLE],
      [0, 0.25, 0.88, 0.10, 0.38, 0.68, CHEST_PURPLE_HI],
      [-0.39, 0.13, 0.13, 0.27, 0.38, 0.82, GOLD_BRIGHT],
      [0.39, 0.13, 0.13, 0.27, 0.38, 0.82, GOLD_BRIGHT],
      [0, 0.13, 0.17, 0.27, 0.38, 0.83, GOLD_MID],
      [0, 0.04, 0.28, 0.14, 0.78, 0.10, BRASS_BRIGHT],
    ]);
    this.chestLidPivot.add(lidMesh);
    this.chestBody.add(this.chestLidPivot);

    const rayMatA = new THREE.MeshBasicMaterial({
      color: 0xffe45c,
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
      toneMapped: false,
    });
    const rayMatB = new THREE.MeshBasicMaterial({
      color: 0x4ae0ff,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      toneMapped: false,
    });
    this.disposables.push(rayMatA, rayMatB);
    for (let i = 0; i < 6; i++) {
      const strip = new THREE.Mesh(
        new THREE.PlaneGeometry(0.22, 3.6),
        i % 2 === 0 ? rayMatA : rayMatB,
      );
      strip.rotation.z = (i / 6) * Math.PI;
      this.disposables.push(strip.geometry);
      this.chestSunburst.add(strip);
    }
    this.chestSunburst.position.set(0, 0.68, -0.55);
    this.chestStage.add(this.chestSunburst);

    this.chestGlowRing.scale.setScalar(0.84);
    this.chestGlowRing.position.set(0, 0.015, 0);
    this.chestStage.add(this.chestGlowRing, this.chestBody);

    this.rewardHeroAnchor.position.set(0, 0.68, 0.08);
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
      this.captainRig.aimPivot.position.set(-0.27, 0.26, 0.15);
      this.captainRig.aimPivot.rotation.set(0, -1.12, 0.24);
      this.captainRig.aimPivot.scale.setScalar(0.78);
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
        [-0.86, 0.34, -0.74, 0.38],
        [0.86, 0.34, -0.74, -0.38],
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
        rig.aimPivot.position.set(-0.26, 0.25, 0.14);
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

  triggerHeroEmote(): void {
    if (this.jumpY <= 0.05) {
      this.jumpVy = 4.2;
    }
    this.emoteTimer = 0.65;
    this.squashSp.kick(4.2);
    const p = V3(0, PLAZA_Y + 0.26, 0.52);
    fxRing(p, 0x1cf2ff, 1.32, { billboard: false, life: 0.35, width: 0.2, bright: 2.1 });
    fxSparks(V3(0, PLAZA_Y + 1.1, 0.62), 0xffdf6b, 12, 3.8, { life: 0.35, hot: true });
  }

  startChestSession(): void {
    this.chestActive = true;
    this.chestTapCount = 0;
    this.chestOpened = false;
    this.chestVisualTier = 'common';
    this.chestResult = null;
    this.chestDropY = 2.6;
    this.chestDropVy = -9.5;
    this.chestLidAngle = 0;
    this.rewardPopScale = 0;
    this.rewardHeroRig?.dispose();
    this.rewardHeroRig = null;
    this.applyChestTierVisual('common');
    this.chestSquashSp.kick(-4.5);
  }

  private applyChestTierVisual(tier: 'common' | 'rare' | 'epic'): void {
    this.chestVisualTier = tier;
    const col = tier === 'epic' ? 0xffcc24 : tier === 'rare' ? 0xc25cff : 0x2ad4ff;
    this.chestBadgeMesh.material = matLamp(col, 2.0);
    this.chestGlowRing.material = matLamp(col, 1.6);
  }

  tapChest(onOpenNow: (finalTier: 'common' | 'rare' | 'epic') => ChestRewardResult): 'tapped' | 'opened' | 'done' {
    if (!this.chestActive || this.chestOpened) return 'done';

    this.chestTapCount++;
    this.chestSquashSp.kick(5.2);
    this.chestDropY = this.chestDropY > 0.45 ? 0.24 : Math.max(this.chestDropY, 0.24);
    this.chestDropVy = 2.4;

    if (this.chestVisualTier === 'common' && Math.random() < 0.65) {
      this.applyChestTierVisual('rare');
    } else if (this.chestVisualTier === 'rare' && Math.random() < 0.5) {
      this.applyChestTierVisual('epic');
    }

    const burstCol =
      this.chestVisualTier === 'epic'
        ? 0xffd24c
        : this.chestVisualTier === 'rare'
          ? 0xc875ff
          : 0x56c2ff;
    const fxPos = V3(0, PLAZA_Y + 0.65, 0.60);
    fxRing(fxPos, burstCol, 1.38 + this.chestTapCount * 0.26, {
      billboard: true,
      life: 0.34,
      width: 0.22,
      bright: 2.2,
    });
    fxSparks(fxPos, burstCol, 16, 4.9, { life: 0.38, hot: true });

    if (this.chestTapCount >= 3) {
      this.chestOpened = true;
      this.chestDropY = 0;
      this.chestDropVy = 0;
      const res = onOpenNow(this.chestVisualTier);
      this.chestResult = res;
      this.applyChestTierVisual(res.tier);
      fxFlare(V3(0, PLAZA_Y + 0.85, 0.65), res.tierColor, 2.4, 0.45);
      fxSparks(V3(0, PLAZA_Y + 0.9, 0.65), 0xffe678, 28, 6.8, { life: 0.58, hot: true });

      const sp = HERO_SPECS[res.heroId];
      this.rewardHeroRig?.dispose();
      this.rewardHeroRig = buildWormRig(0, sp.hat, {
        ui: false,
        bird: sp.bird,
        slot: sp.slot,
        weapon: sp.favWeapon,
      });
      this.rewardHeroRig.turnGroup.add(this.rewardHeroRig.aimPivot);
      this.rewardHeroRig.aimPivot.position.set(-0.26, 0.25, 0.14);
      this.rewardHeroRig.aimPivot.rotation.set(0, -1.1, 0.22);
      this.rewardHeroRig.aimPivot.scale.setScalar(0.75);
      this.rewardHeroAnchor.add(this.rewardHeroRig.root);
      this.rewardPopScale = 0.15;
      return 'opened';
    }

    return 'tapped';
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
    this.pedestalGroup.visible = !showChest;
    this.chestStage.visible = showChest;
    this.captainAnchor.visible = showCaptain;
    this.captainShadow.visible = showCaptain;
    this.squadGroup.visible = focus === 'home';

    if (isHangar || showChest) {
      const bgTex = getBrawlBackdropTexture(showChest ? 'sunburst' : 'hangar');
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
      this.backdropPlane.position.set(isHangar ? 0.96 : 0, isHangar ? 0.82 : 0.68, -2.35);
      this.backdropPlane.scale.set(isHangar ? 1.25 : 1.42, isHangar ? 1.15 : 1.32, 1);
      this.backdropPlane.visible = true;
      this.hangarFloor.visible = isHangar;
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
      this.chestBody.position.y = this.chestDropY;
      this.chestBody.rotation.z = wobble;
      this.chestBody.scale.set(1 - sq * 0.6, 1 + sq, 1 - sq * 0.6);

      const targetLid = this.chestOpened ? -2.08 : 0;
      this.chestLidAngle += (targetLid - this.chestLidAngle) * Math.min(1, stepDt * 14);
      this.chestLidPivot.rotation.x = this.chestLidAngle;

      if (this.chestOpened && this.rewardHeroRig) {
        this.rewardPopScale += (0.82 - this.rewardPopScale) * Math.min(1, stepDt * 10);
        this.rewardHeroAnchor.scale.setScalar(this.rewardPopScale);
        this.rewardHeroAnchor.position.y = 0.62 + Math.sin(time * 3.6) * 0.04;
        this.rewardHeroRig.turnGroup.rotation.y = 0.35 + Math.sin(time * 2.2) * 0.65;
        if (this.rewardHeroRig.bones.jaw) {
          this.rewardHeroRig.bones.jaw.rotation.x = 0.32 + Math.abs(Math.sin(time * 8)) * 0.2;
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

      this.captainRig.turnGroup.rotation.y = this.heroYaw + Math.sin(time * 1.1) * 0.04;
      const B = this.captainRig.bones;
      if (B.head) {
        B.head.rotation.set(Math.sin(time * 1.8) * 0.05, Math.cos(time * 1.2) * 0.08, 0);
      }
      if (B.neck) {
        B.neck.rotation.set(Math.sin(time * 2.1) * 0.06, 0, 0);
      }
      if (B.wings) {
        if (this.emoteTimer > 0) {
          B.wings.scale.set(1.32, 1.1, 1);
          B.wings.rotation.x = Math.sin(time * 34) * 0.48;
        } else {
          B.wings.scale.set(1, 1, 1);
          B.wings.rotation.x = Math.sin(time * 2.8) * 0.06;
        }
      }
      if (B.jaw) {
        B.jaw.rotation.x = this.emoteTimer > 0 ? 0.42 + Math.abs(Math.sin(time * 20)) * 0.25 : 0;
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
