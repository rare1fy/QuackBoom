// 《嘎嘎乱炸》A1 荒野乱斗风 3D 冠军广场微距舞台与紫金爆裂三连点开箱演出（PlazaStage）
// 独立架设于世界坐标 y = 62m（对局时隐藏 = 0 Draw Calls；主界面开启时隐藏远端战场演员，总 Draw Calls 稳压 ~75 <= 150）。
// 1:1 还原 A1 实机效果图构图：阳光翠绿草甸、青金发光八角英雄展台、左右灰岩助威石阶、棕榈战旗、帐篷营地、远景红白灯塔海岛与白帆船，以及紫金星徽 3D 爆裂宝箱。
import * as THREE from 'three';
import {
  HERO_IDS,
  HERO_SPECS,
  type ChestRewardResult,
  type HeroId,
  type SaveData,
} from '../../core/worm/campaign';
import { scene, V3 } from '../engine/world';
import { fxFlare, fxRing, fxSparks } from '../fx/fx';
import { getContactShadowTex } from '../look/pbr';
import { Spring } from '../ui3d/vox';
import {
  AMBER_LAMP,
  BRASS,
  BRASS_BRIGHT,
  BRASS_DARK,
  TEAM_RED,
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

// A1 阳光海岸广场专属高饱和配色
const GRASS_MAIN = 0x56dc38;
const GRASS_HI = 0x7af04c;
const CLIFF_WARM = 0xc96e34;
const CLIFF_DEEP = 0x994c20;
const STONE_LIGHT = 0xb8c4d8;
const STONE_MID = 0x8c9ab0;
const STONE_DARK_PLINTH = 0x616e82;
const GOLD_TOP = 0xffcf2e;
const GOLD_BODY = 0xf09d12;
const GOLD_DEEP = 0xb86806;
const CYAN_RING = 0x1cf2ff;
const CHEST_PURPLE = 0x8c2eff;
const CHEST_PURPLE_HI = 0xb66bff;
const CHEST_PURPLE_DEEP = 0x5312a8;

export class PlazaStage {
  readonly root = new THREE.Group();

  private turntableRing: THREE.Group;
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

  // 动画弹簧状态
  heroYaw = 0.28;
  private jumpY = 0;
  private jumpVy = 0;
  private emoteTimer = 0;
  private squashSp = new Spring(320, 16);

  // 开箱三连点状态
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

    this.turntableRing = new THREE.Group();
    this.chestSunburst = new THREE.Group();
    this.chestBadgeMesh = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.09), matLamp(0xffd426, 1.9));
    this.chestGlowRing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.68, 0.76, 0.035, 16),
      matLamp(0x28d8ff, 1.55),
    );
    this.disposables.push(this.chestBadgeMesh.geometry, this.chestGlowRing.geometry);

    const shadowGeo = new THREE.PlaneGeometry(1.18, 0.88);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: getContactShadowTex(),
      transparent: true,
      depthWrite: false,
    });
    this.disposables.push(shadowGeo, shadowMat);
    this.captainShadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.captainShadow.position.set(0, 0.242, 0.44);
    this.root.add(this.captainShadow);

    this.buildIslandDeck();
    this.buildTurntable();
    this.buildSupplyChestStage();

    this.captainAnchor.position.set(0, 0.242, 0.44);
    this.root.add(this.captainAnchor);
    this.root.add(this.squadGroup);
  }

  private buildIslandDeck(): void {
    // 单个合并 PBR 网格：阳光草甸、灰白石阶助威台、热带棕榈树、红金战旗、营地帐篷、远景灯塔岛、白帆船与立体低多边形白云（1 Draw Call！）
    const boxes: BoxSpec[] = [
      // 1. 前景阳光翠绿草甸岛台
      [0, -0.88, 10.6, 1.5, -0.6, 5.6, CLIFF_WARM],
      [0, -1.68, 11.4, 0.9, -0.6, 6.2, CLIFF_DEEP],
      [0, -0.06, 10.8, 0.22, -0.6, 5.8, GRASS_MAIN],
      [0, 0.03, 10.2, 0.08, -0.6, 5.3, GRASS_HI],

      // 前景草丛与小白花点缀（对应 A1 左下与右下立体草叶白花）
      [-2.15, 0.14, 0.16, 0.22, 1.72, 0.16, GRASS_HI],
      [-1.96, 0.18, 0.14, 0.28, 1.66, 0.14, 0x3ec428],
      [-2.32, 0.22, 0.18, 0.18, 1.62, 0.08, 0xffffff],
      [-2.32, 0.22, 0.07, 0.07, 1.67, 0.06, GOLD_TOP],
      [2.18, 0.15, 0.65, 0.22, 1.52, 0.48, STONE_MID],
      [1.92, 0.2, 0.16, 0.16, 1.48, 0.08, 0xffffff],
      [1.92, 0.2, 0.06, 0.06, 1.53, 0.06, GOLD_TOP],

      // 2. 左后与右后双层灰白石阶助威台（还原 A1 尖叫小黄与绿头猛男脚下的石砌阶梯！）
      [-1.58, 0.14, 1.68, 0.22, -0.78, 1.42, STONE_DARK_PLINTH],
      [-1.58, 0.31, 1.38, 0.16, -0.82, 1.16, STONE_MID],
      [-1.58, 0.41, 1.28, 0.06, -0.82, 1.08, STONE_LIGHT],

      [1.58, 0.14, 1.68, 0.22, -0.78, 1.42, STONE_DARK_PLINTH],
      [1.58, 0.31, 1.38, 0.16, -0.82, 1.16, STONE_MID],
      [1.58, 0.41, 1.28, 0.06, -0.82, 1.08, STONE_LIGHT],

      // 3. 左侧热带棕榈椰树 + 红底金鸭营地战旗（对应 A1 左景）
      [-3.18, 0.55, 0.34, 0.95, -1.35, 0.34, 0x8a532b],
      [-3.05, 1.32, 0.3, 0.85, -1.32, 0.3, 0x9e6236],
      [-2.92, 2.02, 0.26, 0.72, -1.28, 0.26, 0xad6e3f],
      [-2.92, 2.42, 1.65, 0.22, -1.28, 0.46, 0x3dc93b],
      [-2.92, 2.45, 0.46, 0.22, -1.28, 1.65, 0x57e34b],
      [-3.42, 2.24, 0.75, 0.18, -1.15, 0.38, 0x35b334],
      [-2.38, 2.24, 0.75, 0.18, -1.15, 0.38, 0x57e34b],

      // 左侧红底小鸭战旗木架
      [-2.28, 0.95, 0.1, 1.75, -1.95, 0.1, 0x7c4925],
      [-1.58, 0.95, 0.1, 1.75, -1.95, 0.1, 0x7c4925],
      [-1.93, 1.72, 0.92, 0.1, -1.95, 0.12, 0x9c5e31],
      [-1.93, 1.26, 0.58, 0.78, -1.95, 0.06, 0xe63b2e],
      [-1.93, 1.28, 0.22, 0.22, -1.91, 0.06, GOLD_TOP],

      // 4. 右侧战术三角营地帐篷与补给木箱（对应 A1 右景）
      [3.05, 0.48, 1.35, 0.82, -1.35, 1.15, 0xc79a63],
      [3.05, 0.96, 1.05, 0.36, -1.35, 1.18, 0xdab07a],
      [2.88, 0.68, 0.78, 0.68, -0.76, 0.08, 0xe63b2e],
      [2.88, 0.68, 0.22, 0.2, -0.71, 0.06, 0xfff3d1],
      [3.05, 0.32, 0.44, 0.52, -0.78, 0.12, 0x3d281c],
      [3.68, 0.26, 0.46, 0.42, -0.82, 0.46, 0x9c6234],
      [3.32, 0.2, 0.34, 0.32, -0.68, 0.34, 0x355c96],

      // 5. 远景右后方红白灯塔海角与海面白帆船（对应 A1 远景地平线！）
      [5.35, -1.05, 3.6, 1.5, -8.4, 2.4, STONE_MID],
      [5.35, -0.22, 3.3, 0.24, -8.4, 2.2, GRASS_MAIN],
      [5.45, 0.35, 0.56, 0.95, -8.4, 0.56, 0xf5f8ff],
      [5.45, 0.95, 0.52, 0.34, -8.4, 0.52, 0xe0352b],
      [5.45, 1.32, 0.48, 0.42, -8.4, 0.48, 0xf5f8ff],
      [5.45, 1.66, 0.56, 0.26, -8.4, 0.56, 0xe0352b],
      [5.45, 1.88, 0.36, 0.24, -8.4, 0.36, GOLD_TOP],

      // 远景白帆小船
      [2.55, -1.72, 0.68, 0.18, -6.2, 0.28, 0xc9522b],
      [2.55, -1.22, 0.08, 0.86, -6.2, 0.08, WALNUT],
      [2.64, -1.18, 0.46, 0.72, -6.18, 0.06, 0xffffff],

      // 6. 远空立体低多边形白云朵（营造通透荒野晴空感）
      [-3.8, 3.35, 2.2, 0.46, -10.8, 0.65, 0xffffff],
      [-3.5, 3.68, 1.35, 0.42, -10.7, 0.6, 0xffffff],
      [0.35, 3.65, 1.85, 0.4, -11.2, 0.6, 0xffffff],
      [0.55, 3.92, 1.05, 0.34, -11.1, 0.55, 0xffffff],
      [3.95, 3.25, 2.5, 0.5, -10.6, 0.65, 0xffffff],
      [4.2, 3.62, 1.55, 0.44, -10.5, 0.6, 0xffffff],
    ];

    // 远景清澈碧蓝大海衬底
    const seaBackdrop = new THREE.Mesh(
      new THREE.PlaneGeometry(64, 32).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({
        color: 0x0fb8eb,
        roughness: 0.2,
        metalness: 0.08,
      }),
    );
    seaBackdrop.position.set(0, -1.85, -8.5);
    this.disposables.push(seaBackdrop.geometry, seaBackdrop.material as THREE.Material);
    this.root.add(seaBackdrop);

    const deckMesh = buildBlocks(boxes);
    deckMesh.receiveShadow = true;
    this.root.add(deckMesh);
  }

  private buildTurntable(): void {
    // A1 标志性【黄金倒角八角座 + 电光青霓虹能量环】冠军转盘
    const octs: OctSpec[] = [
      { x: 0, y: 0, z: -0.03, rFront: 1.18, rBack: 1.28, depth: 0.13, color: GOLD_DEEP },
      { x: 0, y: 0, z: 0.055, rFront: 1.04, rBack: 1.14, depth: 0.09, color: GOLD_BODY },
      { x: 0, y: 0, z: 0.115, rFront: 0.94, rBack: 1.0, depth: 0.05, color: GOLD_TOP },
      { x: 0, y: 0, z: 0.15, rFront: 0.82, rBack: 0.85, depth: 0.04, color: STONE_DARK_PLINTH },
    ];
    const baseDisc = buildBlocks([], octs);
    baseDisc.rotation.x = -Math.PI / 2;
    baseDisc.position.set(0, 0.05, 0.44);
    baseDisc.receiveShadow = true;
    this.root.add(baseDisc);

    // 顶面高亮青色能量内盘（1 Draw Call，高于八角石座顶面杜绝深度闪烁）
    const cyanDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.76, 0.79, 0.036, 8),
      matLamp(CYAN_RING, 1.55),
    );
    cyanDisc.rotation.y = Math.PI / 8;
    cyanDisc.position.set(0, 0.224, 0.44);
    this.disposables.push(cyanDisc.geometry);
    this.root.add(cyanDisc);

    // 绕圆盘旋转的 8 段高亮青白能量刻度灯（1 Draw Call）
    const lampSpecs: BoxSpec[] = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      lampSpecs.push([
        Math.cos(a) * 0.64,
        Math.sin(a) * 0.64,
        0.16,
        0.07,
        0,
        0.03,
        i % 2 === 0 ? 0xc8ffff : GOLD_TOP,
      ]);
    }
    const ringLamps = buildLampBlocks(lampSpecs, 1.75);
    ringLamps.rotation.x = -Math.PI / 2;
    this.turntableRing.position.set(0, 0.246, 0.44);
    this.turntableRing.add(ringLamps);
    this.root.add(this.turntableRing);
  }

  private buildSupplyChestStage(): void {
    // A1 / B4 同款【紫金十字星徽 3D 爆裂宝箱】+ 后景柔和放射星芒
    this.chestStage.position.set(0, 0.245, 0.48);
    this.chestStage.scale.setScalar(0.84);
    this.chestStage.visible = false;

    const bodyMesh = buildBlocks([
      // 饱满电光紫箱体与深紫暗槽
      [0, 0.28, 0.96, 0.54, 0, 0.74, CHEST_PURPLE],
      [0, 0.28, 0.86, 0.42, 0, 0.77, CHEST_PURPLE_DEEP],
      [0, 0.3, 0.78, 0.34, 0, 0.79, CHEST_PURPLE_HI],
      // 四角亮黄金包柱与底箍
      [-0.45, 0.28, 0.11, 0.56, 0.35, 0.11, GOLD_BODY],
      [0.45, 0.28, 0.11, 0.56, 0.35, 0.11, GOLD_BODY],
      [-0.45, 0.28, 0.11, 0.56, -0.35, 0.11, GOLD_BODY],
      [0.45, 0.28, 0.11, 0.56, -0.35, 0.11, GOLD_BODY],
      [0, 0.06, 1.02, 0.1, 0, 0.8, GOLD_DEEP],
      [0, 0.29, 1.0, 0.09, 0, 0.8, GOLD_TOP],
      // 正前黄金十字星徽大锁扣底座
      [0, 0.34, 0.36, 0.32, 0.4, 0.09, GOLD_TOP],
      [0, 0.34, 0.12, 0.26, 0.44, 0.08, BRASS_BRIGHT],
      [0, 0.34, 0.26, 0.12, 0.44, 0.08, BRASS_BRIGHT],
    ]);
    this.chestBody.add(bodyMesh);

    this.chestBadgeMesh.position.set(0, 0.34, 0.46);
    this.chestBadgeMesh.rotation.z = Math.PI / 4;
    this.chestBody.add(this.chestBadgeMesh);

    // 铰链设在箱体后上沿，第 3 次敲击瞬间向后大力掀开！
    this.chestLidPivot.position.set(0, 0.55, -0.37);
    const lidMesh = buildBlocks([
      [0, 0.12, 1.0, 0.24, 0.37, 0.78, CHEST_PURPLE],
      [0, 0.24, 0.86, 0.09, 0.37, 0.66, CHEST_PURPLE_HI],
      [-0.38, 0.13, 0.12, 0.26, 0.37, 0.8, GOLD_TOP],
      [0.38, 0.13, 0.12, 0.26, 0.37, 0.8, GOLD_TOP],
      [0, 0.13, 0.16, 0.26, 0.37, 0.81, GOLD_BODY],
      [0, 0.04, 0.26, 0.13, 0.76, 0.09, BRASS_BRIGHT],
    ]);
    this.chestLidPivot.add(lidMesh);
    this.chestBody.add(this.chestLidPivot);

    // 开箱后景旋转金色柔和光束
    const rayMatA = new THREE.MeshBasicMaterial({
      color: 0xffe055,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      toneMapped: false,
    });
    const rayMatB = new THREE.MeshBasicMaterial({
      color: 0x3ad4ff,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      toneMapped: false,
    });
    this.disposables.push(rayMatA, rayMatB);
    for (let i = 0; i < 6; i++) {
      const strip = new THREE.Mesh(
        new THREE.PlaneGeometry(0.18, 3.2),
        i % 2 === 0 ? rayMatA : rayMatB,
      );
      strip.rotation.z = (i / 6) * Math.PI;
      this.disposables.push(strip.geometry);
      this.chestSunburst.add(strip);
    }
    this.chestSunburst.position.set(0, 0.62, -0.68);
    this.chestStage.add(this.chestSunburst);

    this.chestGlowRing.scale.setScalar(0.72);
    this.chestGlowRing.position.set(0, 0.015, 0);
    this.chestStage.add(this.chestGlowRing, this.chestBody);

    this.rewardHeroAnchor.position.set(0, 0.66, 0.06);
    this.chestStage.add(this.rewardHeroAnchor);
    this.root.add(this.chestStage);
  }

  // ================================================================ 英雄模型热同步与点按互动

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
      // 招牌武器挂在身侧帅气展示角，不遮挡五官
      this.captainRig.turnGroup.add(this.captainRig.aimPivot);
      this.captainRig.aimPivot.position.set(-0.27, 0.26, 0.15);
      this.captainRig.aimPivot.rotation.set(0, -1.12, 0.24);
      this.captainRig.aimPivot.scale.setScalar(0.78);
      this.captainAnchor.add(this.captainRig.root);
      const baseSc = 1.42 * sp.bodyScale;
      this.captainAnchor.scale.setScalar(baseSc);
      this.squashSp.kick(3.5);
    }

    // 同步左右石阶上的小队伙伴（严格对应 A1 构图：左石台尖叫小黄、右石台绿头猛男）
    const unlockedOthers = HERO_IDS.filter(id => id !== targetHero && save.heroes[id]?.unlocked).slice(0, 2);
    const sig = unlockedOthers.join(',');
    if (sig !== this.squadSig) {
      this.squadSig = sig;
      for (const r of this.squadRigs) r.dispose();
      this.squadRigs = [];
      for (const sm of this.squadShadows) sm.removeFromParent();
      this.squadShadows = [];

      const spots: Array<[number, number, number, number]> = [
        [-1.56, 0.44, -0.82, 0.42],
        [1.56, 0.44, -0.82, -0.42],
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
        rig.aimPivot.scale.setScalar(0.7);
        rig.turnGroup.rotation.y = syaw;
        rig.root.position.set(sx, sy, sz);
        rig.root.scale.setScalar(1.06 * sp.bodyScale);
        this.squadGroup.add(rig.root);
        this.squadRigs.push(rig);

        const sh = this.captainShadow.clone();
        sh.position.set(sx, sy + 0.005, sz);
        sh.scale.setScalar(0.72);
        this.squadGroup.add(sh);
        this.squadShadows.push(sh);
      }
    }
  }

  /** 点击广场中央英雄触发欢呼高跳与展翅嘎叫演出！ */
  triggerHeroEmote(): void {
    if (this.jumpY <= 0.05) {
      this.jumpVy = 4.2;
    }
    this.emoteTimer = 0.65;
    this.squashSp.kick(4.2);
    const p = V3(0, PLAZA_Y + 0.25, 0.44);
    fxRing(p, 0x1cf2ff, 1.32, { billboard: false, life: 0.35, width: 0.2, bright: 2.1 });
    fxSparks(V3(0, PLAZA_Y + 1.1, 0.55), 0xffdf6b, 12, 3.8, { life: 0.35, hot: true });
  }

  // ================================================================ 爆裂三连点补给箱状态机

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

  /** 每次点击补给箱：第 1~2 次蓄能升级品阶，第 3 次轰然炸开弹出奖励 3D 英雄！ */
  tapChest(onOpenNow: (finalTier: 'common' | 'rare' | 'epic') => ChestRewardResult): 'tapped' | 'opened' | 'done' {
    if (!this.chestActive) return 'done';
    if (this.chestOpened) return 'done';

    this.chestTapCount++;
    this.chestSquashSp.kick(5.2);
    this.chestDropY = this.chestDropY > 0.45 ? 0.24 : Math.max(this.chestDropY, 0.24);
    this.chestDropVy = 2.4;

    // 每次敲击都有爽快跃迁概率（蓝 -> 紫 -> 金！）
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
    const fxPos = V3(0, PLAZA_Y + 0.65, 0.55);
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
      fxFlare(V3(0, PLAZA_Y + 0.85, 0.6), res.tierColor, 2.4, 0.45);
      fxSparks(V3(0, PLAZA_Y + 0.9, 0.6), 0xffe678, 28, 6.8, { life: 0.58, hot: true });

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

  // ================================================================ 每帧动画驱动

  update(dt: number, time: number, focus: PlazaFocusMode): void {
    const stepDt = Math.min(0.05, Math.max(0, dt));
    const showChest = focus === 'chest' && this.chestActive;
    const showCaptain = !showChest && (focus === 'home' || focus === 'brawlers');

    this.chestStage.visible = showChest;
    this.captainAnchor.visible = showCaptain;
    this.captainShadow.visible = showCaptain;
    this.squadGroup.visible = focus === 'home';

    this.turntableRing.rotation.y = time * 0.65;

    if (showChest) {
      this.chestSunburst.visible = true;
      this.chestSunburst.rotation.z = time * (this.chestOpened ? 0.85 : 0.35);
      const raySc = this.chestOpened ? 1.28 + Math.sin(time * 4) * 0.08 : 0.72 + this.chestTapCount * 0.14;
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
        this.rewardPopScale += (0.96 - this.rewardPopScale) * Math.min(1, stepDt * 10);
        this.rewardHeroAnchor.scale.setScalar(this.rewardPopScale);
        this.rewardHeroAnchor.position.y = 0.58 + Math.sin(time * 3.6) * 0.05;
        this.rewardHeroRig.turnGroup.rotation.y = 0.35 + Math.sin(time * 2.2) * 0.65;
        if (this.rewardHeroRig.bones.jaw) {
          this.rewardHeroRig.bones.jaw.rotation.x = 0.32 + Math.abs(Math.sin(time * 8)) * 0.2;
        }
      }
      return;
    }

    // 中央冠军英雄呼吸、眨眼动眉与点按高跳演出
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
      const baseSc = 1.44 * sp.bodyScale;
      this.captainAnchor.position.set(0, 0.242 + this.jumpY, 0.44);
      this.captainAnchor.scale.set(
        baseSc * (1 - sq * 0.5 - br * 0.4),
        baseSc * (1 + sq + br),
        baseSc * (1 - sq * 0.5 - br * 0.4),
      );
      this.captainShadow.scale.setScalar(Math.max(0.45, 1 - this.jumpY * 0.38));

      this.captainRig.turnGroup.rotation.y = this.heroYaw + Math.sin(time * 1.1) * 0.05;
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

    // 后排小队助威伙伴轻快呼吸摇摆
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
