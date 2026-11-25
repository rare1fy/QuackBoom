// 《嘎嘎乱炸》Supercell（荒野乱斗 × 爆裂小队）级 3D 冠军广场微距舞台与爆裂三连点开箱演出（PlazaStage）
// 独立架设于世界坐标 y = 62m（对局时隐藏 = 0 Draw Calls；主界面开启时隐藏远端战场演员，总 Draw Calls 稳压 ~105 <= 150）。
// 包含：阳光草甸营地看台、中央黄铜冠军旋转圆盘（360° 拖拽转身 + 点按跳跃嘎叫）、后排已解锁小队伙伴助威、以及三连点跃迁爆裂补给箱。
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
  BAKELITE,
  BRASS,
  BRASS_BRIGHT,
  BRASS_DARK,
  OLIVE_DARK,
  OLIVE_HI,
  OLIVE_STEEL,
  PINE_MID,
  PINE_WARM,
  TEAM_BLUE,
  TEAM_RED,
  WALNUT,
  WALNUT_DEEP,
  buildBlocks,
  buildLampBlocks,
  crateBoxBlocks,
  disposeUi,
  matLamp,
  matSolid,
  type BoxSpec,
  type OctSpec,
} from './uiKit';
import { buildWormRig, type WormRig } from './wormBody';

export const PLAZA_Y = 62.0;

export type PlazaFocusMode = 'home' | 'brawlers' | 'events' | 'quests' | 'chest';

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
  private rewardHeroAnchor = new THREE.Group();
  private rewardHeroRig: WormRig | null = null;

  // 动画弹簧状态
  heroYaw = 0.36;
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
    this.chestBadgeMesh = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.08), matLamp(0x3b9eff, 1.8));
    this.chestGlowRing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.58, 0.64, 0.03, 16),
      matLamp(0x3b9eff, 1.45),
    );
    this.disposables.push(this.chestBadgeMesh.geometry, this.chestGlowRing.geometry);

    const shadowGeo = new THREE.PlaneGeometry(1.15, 0.85);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: getContactShadowTex(),
      transparent: true,
      depthWrite: false,
    });
    this.disposables.push(shadowGeo, shadowMat);
    this.captainShadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.captainShadow.position.set(0, 0.19, 0.42);
    this.root.add(this.captainShadow);

    this.buildIslandDeck();
    this.buildTurntable();
    this.buildSupplyChestStage();

    this.captainAnchor.position.set(0, 0.19, 0.42);
    this.root.add(this.captainAnchor);
    this.root.add(this.squadGroup);
  }

  private buildIslandDeck(): void {
    // 用 1 个合并 PBR 网格搭建阳光微缩海岛营地看台、木栈桥、松树、红油桶与战旗（仅 1 次 Draw Call！）
    const boxes: BoxSpec[] = [
      // 前景主草甸石阶岛台（赤陶岩层 + 翠绿厚草皮）
      [0, -0.85, 9.6, 1.5, -0.6, 5.2, 0xc86b32],
      [0, -1.65, 10.4, 0.9, -0.6, 5.8, 0x994a20],
      [0, -0.05, 9.85, 0.22, -0.6, 5.4, 0x4cd43b],
      [0, 0.04, 9.5, 0.08, -0.6, 5.1, 0x67e64c],

      // 左后与右后二级欢呼木看台（供小队已解锁伙伴站立助威！）
      [-2.05, 0.18, 2.5, 0.32, -1.05, 1.75, PINE_WARM],
      [-2.05, 0.35, 2.58, 0.06, -1.05, 1.82, BRASS],
      [2.05, 0.18, 2.5, 0.32, -1.05, 1.75, PINE_WARM],
      [2.05, 0.35, 2.58, 0.06, -1.05, 1.82, BRASS],

      // 营地木护栏
      [-3.8, 0.38, 0.12, 0.55, -2.4, 0.12, WALNUT],
      [-2.8, 0.38, 0.12, 0.55, -2.4, 0.12, WALNUT],
      [-3.3, 0.52, 1.12, 0.09, -2.4, 0.08, PINE_WARM],
      [3.8, 0.38, 0.12, 0.55, -2.4, 0.12, WALNUT],
      [2.8, 0.38, 0.12, 0.55, -2.4, 0.12, WALNUT],
      [3.3, 0.52, 1.12, 0.09, -2.4, 0.08, PINE_WARM],

      // 左侧体素松树与军火箱堆
      [-3.65, 0.45, 0.24, 0.72, -1.55, 0.24, WALNUT],
      [-3.65, 1.02, 1.18, 0.52, -1.55, 1.18, 0x2ea83b],
      [-3.65, 1.48, 0.88, 0.48, -1.55, 0.88, 0x42c948],
      [-3.65, 1.88, 0.52, 0.42, -1.55, 0.52, 0x67e64c],
      [-3.15, 0.28, 0.48, 0.44, -0.55, 0.48, PINE_MID],
      [-3.15, 0.51, 0.5, 0.05, -0.55, 0.5, BRASS],

      // 右侧体素松树、红色炸药桶与营地荣耀战旗杆
      [3.72, 0.45, 0.24, 0.72, -1.6, 0.24, WALNUT],
      [3.72, 1.05, 1.15, 0.52, -1.6, 1.15, 0x2ea83b],
      [3.72, 1.52, 0.84, 0.48, -1.6, 0.84, 0x42c948],
      [3.72, 1.92, 0.48, 0.42, -1.6, 0.48, 0x67e64c],

      // 红色高爆油桶装饰
      [3.12, 0.36, 0.42, 0.58, -0.45, 0.42, TEAM_RED],
      [3.12, 0.36, 0.45, 0.12, -0.45, 0.45, BRASS_BRIGHT],

      // 后方小队大旗杆
      [-1.08, 1.25, 0.09, 2.2, -2.15, 0.09, BRASS],
      [-0.68, 1.98, 0.76, 0.44, -2.15, 0.07, TEAM_RED],
      [-0.68, 1.98, 0.22, 0.22, -2.1, 0.09, BRASS_BRIGHT],
    ];

    // 远景蔚蓝海湾浅滩衬底（让广场地平线清透舒展）
    const seaBackdrop = new THREE.Mesh(
      new THREE.PlaneGeometry(54, 28).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({
        color: 0x16b8df,
        roughness: 0.24,
        metalness: 0.12,
      }),
    );
    seaBackdrop.position.set(0, -1.9, -8);
    this.disposables.push(seaBackdrop.geometry, seaBackdrop.material as THREE.Material);
    this.root.add(seaBackdrop);

    const deckMesh = buildBlocks(boxes);
    deckMesh.receiveShadow = true;
    this.root.add(deckMesh);
  }

  private buildTurntable(): void {
    // 中央冠军旋转圆盘（荒野乱斗标志性英雄脚下能量转盘！）
    const octs: OctSpec[] = [
      { x: 0, y: 0, z: -0.02, rFront: 1.06, rBack: 1.14, depth: 0.12, color: WALNUT },
      { x: 0, y: 0, z: 0.06, rFront: 0.94, rBack: 1.0, depth: 0.07, color: BRASS },
      { x: 0, y: 0, z: 0.11, rFront: 0.82, rBack: 0.86, depth: 0.05, color: OLIVE_STEEL },
      { x: 0, y: 0, z: 0.145, rFront: 0.68, rBack: 0.7, depth: 0.03, color: OLIVE_DARK },
    ];
    const baseDisc = buildBlocks([], octs);
    baseDisc.rotation.x = -Math.PI / 2;
    baseDisc.position.set(0, 0.05, 0.42);
    baseDisc.receiveShadow = true;
    this.root.add(baseDisc);

    // 绕圆盘缓慢旋转的 8 颗发光金珀能量刻度灯（1 次 Draw Call）
    const lampSpecs: BoxSpec[] = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      lampSpecs.push([Math.cos(a) * 0.78, Math.sin(a) * 0.78, 0.14, 0.08, 0, 0.04, AMBER_LAMP]);
    }
    const ringLamps = buildLampBlocks(lampSpecs, 1.65);
    ringLamps.rotation.x = -Math.PI / 2;
    this.turntableRing.position.set(0, 0.185, 0.42);
    this.turntableRing.add(ringLamps);
    this.root.add(this.turntableRing);
  }

  private buildSupplyChestStage(): void {
    // 爆裂小队式 3D 升级补给宝箱（全米制体素木箱 + 亮黄铜包边 + 可掀开铰链箱盖 + 稀有度发光星徽）
    this.chestStage.position.set(0, 0.2, 0.44);
    this.chestStage.scale.setScalar(0.74);
    this.chestStage.visible = false;

    const bodyMesh = buildBlocks([
      // 深胡桃木与暖松木箱体
      [0, 0.28, 0.94, 0.54, 0, 0.72, WALNUT],
      [0, 0.28, 0.86, 0.44, 0, 0.75, PINE_WARM],
      // 四角黄铜立柱与腰箍
      [-0.45, 0.28, 0.09, 0.56, 0.34, 0.09, BRASS],
      [0.45, 0.28, 0.09, 0.56, 0.34, 0.09, BRASS],
      [-0.45, 0.28, 0.09, 0.56, -0.34, 0.09, BRASS],
      [0.45, 0.28, 0.09, 0.56, -0.34, 0.09, BRASS],
      [0, 0.06, 0.98, 0.09, 0, 0.78, BRASS_DARK],
      [0, 0.28, 0.98, 0.08, 0, 0.78, BRASS],
      // 正前亮黄铜大锁扣底座
      [0, 0.34, 0.32, 0.28, 0.38, 0.08, BRASS_BRIGHT],
    ]);
    this.chestBody.add(bodyMesh);

    this.chestBadgeMesh.position.set(0, 0.34, 0.43);
    this.chestBadgeMesh.rotation.z = Math.PI / 4;
    this.chestBody.add(this.chestBadgeMesh);

    // 铰链设在箱体后上沿，第 3 次敲击瞬间向后大力掀开！
    this.chestLidPivot.position.set(0, 0.55, -0.36);
    const lidMesh = buildBlocks([
      [0, 0.11, 0.98, 0.22, 0.36, 0.76, PINE_WARM],
      [0, 0.23, 0.84, 0.08, 0.36, 0.64, BRASS_BRIGHT],
      [-0.38, 0.12, 0.1, 0.25, 0.36, 0.78, BRASS],
      [0.38, 0.12, 0.1, 0.25, 0.36, 0.78, BRASS],
      [0, 0.04, 0.22, 0.12, 0.75, 0.08, BRASS_BRIGHT],
    ]);
    this.chestLidPivot.add(lidMesh);
    this.chestBody.add(this.chestLidPivot);

    this.chestGlowRing.position.set(0, 0.02, 0);
    this.chestStage.add(this.chestGlowRing, this.chestBody);

    this.rewardHeroAnchor.position.set(0, 0.62, 0.06);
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
      // 将招牌武器挂在身侧帅气展示角，不遮挡五官
      this.captainRig.turnGroup.add(this.captainRig.aimPivot);
      this.captainRig.aimPivot.position.set(-0.27, 0.26, 0.15);
      this.captainRig.aimPivot.rotation.set(0, -1.12, 0.24);
      this.captainRig.aimPivot.scale.setScalar(0.78);
      this.captainAnchor.add(this.captainRig.root);
      const baseSc = 1.42 * sp.bodyScale;
      this.captainAnchor.scale.setScalar(baseSc);
      this.squashSp.kick(3.5);
    }

    // 同步后排看台上的其他已解锁小队伙伴（最多展示 3 名）
    const unlockedOthers = HERO_IDS.filter(id => id !== targetHero && save.heroes[id]?.unlocked).slice(0, 3);
    const sig = unlockedOthers.join(',');
    if (sig !== this.squadSig) {
      this.squadSig = sig;
      for (const r of this.squadRigs) r.dispose();
      this.squadRigs = [];
      for (const sm of this.squadShadows) sm.removeFromParent();
      this.squadShadows = [];

      const spots: Array<[number, number, number, number]> = [
        [-1.82, 0.38, -0.95, 0.52],
        [1.82, 0.38, -0.95, -0.52],
        [-2.52, 0.38, -1.18, 0.65],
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
        rig.aimPivot.scale.setScalar(0.68);
        rig.turnGroup.rotation.y = syaw;
        rig.root.position.set(sx, sy, sz);
        rig.root.scale.setScalar(0.98 * sp.bodyScale);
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

  /** 点击广场中央英雄触发欢呼高跳与展翅嘎叫演出！ */
  triggerHeroEmote(): void {
    if (this.jumpY <= 0.05) {
      this.jumpVy = 4.2;
    }
    this.emoteTimer = 0.65;
    this.squashSp.kick(4.2);
    const p = V3(0, PLAZA_Y + 0.24, 0.42);
    fxRing(p, 0xffe066, 1.25, { billboard: false, life: 0.35, width: 0.18, bright: 2.0 });
    fxSparks(V3(0, PLAZA_Y + 1.1, 0.55), 0xffdf6b, 10, 3.8, { life: 0.35, hot: true });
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
    const col = tier === 'epic' ? 0xffb82e : tier === 'rare' ? 0xb85cff : 0x3b9eff;
    this.chestBadgeMesh.material = matLamp(col, 2.0);
    this.chestGlowRing.material = matLamp(col, 1.55);
  }

  /** 每次点击补给箱：第 1~2 次蓄能升级品阶，第 3 次轰然炸开弹出奖励 3D 英雄！ */
  tapChest(onOpenNow: (finalTier: 'common' | 'rare' | 'epic') => ChestRewardResult): 'tapped' | 'opened' | 'done' {
    if (!this.chestActive) return 'done';
    if (this.chestOpened) return 'done';

    this.chestTapCount++;
    this.chestSquashSp.kick(5.2);
    this.chestDropY = Math.max(this.chestDropY, 0.28);
    this.chestDropVy = 2.8;

    // 每次敲击都有爽快跃迁概率（蓝 -> 紫 -> 金！）
    if (this.chestVisualTier === 'common' && Math.random() < 0.62) {
      this.applyChestTierVisual('rare');
    } else if (this.chestVisualTier === 'rare' && Math.random() < 0.44) {
      this.applyChestTierVisual('epic');
    }

    const burstCol =
      this.chestVisualTier === 'epic'
        ? 0xffd24c
        : this.chestVisualTier === 'rare'
          ? 0xc875ff
          : 0x56c2ff;
    const fxPos = V3(0, PLAZA_Y + 0.65, 0.55);
    fxRing(fxPos, burstCol, 1.35 + this.chestTapCount * 0.25, {
      billboard: true,
      life: 0.34,
      width: 0.2,
      bright: 2.2,
    });
    fxSparks(fxPos, burstCol, 14, 4.8, { life: 0.38, hot: true });

    if (this.chestTapCount >= 3) {
      this.chestOpened = true;
      const res = onOpenNow(this.chestVisualTier);
      this.chestResult = res;
      this.applyChestTierVisual(res.tier);
      fxFlare(V3(0, PLAZA_Y + 0.85, 0.6), res.tierColor, 2.2, 0.42);
      fxSparks(V3(0, PLAZA_Y + 0.9, 0.6), 0xffe678, 26, 6.5, { life: 0.55, hot: true });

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

    this.turntableRing.rotation.y = time * 0.55;

    if (showChest) {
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
      const wobble = !this.chestOpened ? Math.sin(time * (8 + this.chestTapCount * 6)) * (0.04 + this.chestTapCount * 0.03) : 0;
      this.chestBody.position.y = this.chestDropY;
      this.chestBody.rotation.z = wobble;
      this.chestBody.scale.set(1 - sq * 0.6, 1 + sq, 1 - sq * 0.6);

      const targetLid = this.chestOpened ? -2.08 : 0;
      this.chestLidAngle += (targetLid - this.chestLidAngle) * Math.min(1, stepDt * 14);
      this.chestLidPivot.rotation.x = this.chestLidAngle;

      if (this.chestOpened && this.rewardHeroRig) {
        this.rewardPopScale += (0.95 - this.rewardPopScale) * Math.min(1, stepDt * 10);
        this.rewardHeroAnchor.scale.setScalar(this.rewardPopScale);
        this.rewardHeroAnchor.position.y = 0.56 + Math.sin(time * 3.6) * 0.05;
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
      const baseSc = 1.42 * sp.bodyScale;
      this.captainAnchor.position.set(0, 0.19 + this.jumpY, 0.42);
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
