// 《嘎嘎乱炸》双层图鉴。上排六名可选英雄，下排四名守卫和四名首领。
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BirdKind, WeaponId } from '../../core/worm/data';
import { scene, V3 } from '../engine/world';
import {
  ACTOR_ROUND,
  cycleActorRoundMode,
  cycleRenderLook,
  getActorRoundLabel,
  getRenderLookPreset,
  getSharedPbrMat,
  RENDER_LOOK,
  type RenderLookPreset,
} from '../look/pbr';
import { PERF } from '../look/perf';
import { getDuckovModel } from './duckovModels';
import { showcaseGeometry } from './birdGeometry';
import { worldToUi, type UiLayer } from '../ui3d/layer';
import { Spring } from '../ui3d/vox';
import {
  BS_GREEN_BOT,
  BS_GREEN_LIP,
  BS_GREEN_TOP,
  BS_PURPLE_BOT,
  BS_PURPLE_LIP,
  BS_PURPLE_TOP,
  BS_SKY_BOT,
  BS_SKY_LIP,
  BS_SKY_TOP,
  BS_YELLOW_BOT,
  BS_YELLOW_LIP,
  BS_YELLOW_TOP,
  BrawlQuad,
  drawBrawlIcon,
  drawBrawlText,
  drawSkewPanel,
  drawVectorChevron,
} from './brawlUiKit';
import {
  BRASS,
  BRASS_BRIGHT,
  BRASS_DARK,
  PINE_MID,
  PINE_WARM,
  WALNUT,
} from './uiKit';
import { applyShowcaseWeaponPose, buildWormRig, type WormRig } from './wormBody';
import { CharacterLifeClock, dampExp, updateShowcaseRig } from './charAnim';

export const GALLERY_ORIGIN = new THREE.Vector3(0, 36.0, 0);

interface LineupEntry {
  key: string;
  title: string;
  sub: string;
  team: 0 | 1;
  bird: BirdKind;
  slot: number;
  hat: number;
  bossStageId?: number;
  scale?: number;
  weapon: WeaponId | null;
}

// 上层的两只高个子分列左右，给标题和中间四只鸭子的帽顶留空。
const HEROES: LineupEntry[] = [
  {
    key: 'd4',
    title: '叛逆白霸 · 史诗统帅',
    sub: '战术肥鸭帮 · 弹跳破片雷',
    team: 0,
    bird: 'goose',
    slot: 0,
    hat: 0,
    weapon: 'grenade',
  },
  {
    key: 'd0',
    title: '雪球队长 · 均衡炮手',
    sub: '战术肥鸭帮 · 迎风火箭筒',
    team: 0,
    bird: 'duck',
    slot: 0,
    hat: 0,
    weapon: 'bazooka',
  },
  {
    key: 'd1',
    title: '尖叫小黄 · 散射奇兵',
    sub: '战术肥鸭帮 · 散花香蕉弹',
    team: 0,
    bird: 'duck',
    slot: 1,
    hat: 1,
    weapon: 'banana',
  },
  {
    key: 'd2',
    title: '绿头猛男 · 重火突击',
    sub: '战术肥鸭帮 · 双响破墙铳',
    team: 0,
    bird: 'duck',
    slot: 2,
    hat: 2,
    weapon: 'shotgun',
  },
  {
    key: 'd3',
    title: '铁锅墩墩 · 重甲前锋',
    sub: '战术肥鸭帮 · 击飞棒球棍',
    team: 0,
    bird: 'duck',
    slot: 3,
    hat: 3,
    weapon: 'bat',
  },
  {
    key: 'g2',
    title: '潮汕狮王 · 传奇统帅',
    sub: '战术肥鸭帮 · 投诚重装鹅王',
    team: 0,
    bird: 'goose',
    slot: 1,
    hat: 1,
    weapon: 'airstrike',
  },
];

const GEESE: LineupEntry[] = [
  {
    key: 'g0',
    title: '村口恶鹅 · 巡逻先锋',
    sub: '村霸大鹅帮 · 弹跳破片雷',
    team: 1,
    bird: 'goose',
    slot: 0,
    hat: 0,
    weapon: 'grenade',
  },
  {
    key: 'g5',
    title: '瞭望灰鹅',
    sub: '村霸大鹅帮',
    team: 1,
    bird: 'goose',
    slot: 1,
    hat: 1,
    weapon: null,
  },
  {
    key: 'g1',
    title: '铁嘴护院 · 爆破恶鹅',
    sub: '村霸大鹅帮 · 高爆红雷管',
    team: 1,
    bird: 'goose',
    slot: 2,
    hat: 2,
    weapon: 'dynamite',
  },
  {
    key: 'g6',
    title: '铁舰船长',
    sub: '村霸大鹅帮',
    team: 1,
    bird: 'goose',
    slot: 3,
    hat: 3,
    weapon: null,
  },
  {
    key: 'g3',
    title: '首领 · 红包村霸',
    sub: '第3关守关王 · 高塔巨鹅',
    team: 1,
    bird: 'goose',
    slot: 1,
    hat: 3,
    bossStageId: 3,
    scale: 1.09,
    weapon: null,
  },
  {
    key: 'g7',
    title: '首领 · 灰面狮爷',
    sub: '第6关守关王 · 钢塔吊机井',
    team: 1,
    bird: 'goose',
    slot: 1,
    hat: 3,
    bossStageId: 6,
    scale: 1.09,
    weapon: null,
  },
  {
    key: 'g8',
    title: '首领 · 法老金鹅',
    sub: '第9关守关王 · 法老金字塔',
    team: 1,
    bird: 'goose',
    slot: 1,
    hat: 3,
    bossStageId: 9,
    scale: 1.09,
    weapon: null,
  },
  {
    key: 'g4',
    title: '终局首领 · 吞天鹅皇',
    sub: '第12关最终王 · 熔岩鹅皇',
    team: 1,
    bird: 'goose',
    slot: 1,
    hat: 3,
    bossStageId: 12,
    scale: 1.10,
    weapon: null,
  },
];

const SHELF_WIDTH = 6.24;
const ROWS = [
  { entries: HEROES, y: 36.25, z: -0.10, scale: 0.92 },
  { entries: GEESE, y: 34.60, z: 0.14, scale: 0.82 },
];
const LINEUP_SPECS = ROWS.flatMap(({ entries, y, z, scale }) =>
  entries.map((spec, i) => ({
    ...spec,
    x: ((i + 0.5) / entries.length - 0.5) * SHELF_WIDTH,
    y, z,
    scale: scale * (spec.scale ?? 1),
  })),
);

const VIEW_PRESETS: Array<{ name: string; yaw: number | null }> = [
  { name: '视角：3/4 斜侧视', yaw: 0.56 },
  { name: '视角：90° 纯正侧视', yaw: 1.48 },
  { name: '视角：正前视', yaw: 0.0 },
  { name: '视角：360° 自动慢转', yaw: null },
];

export class WormGallery {
  on = false;
  yaw = 0.56;
  private lastYaw = 0.56;
  private yawVelSmooth = 0;
  presetIdx = 0;

  readonly worldRoot = new THREE.Group();
  private items: Array<{
    spec: LineupEntry;
    rig: WormRig;
    holder: THREE.Group;
    holdEuler: THREE.Euler;
    life: CharacterLifeClock;
  }> = [];
  private stageMeshes: THREE.Object3D[] = [];
  private studioHemi!: THREE.HemisphereLight;
  private studioKey!: THREE.DirectionalLight;
  private studioRim!: THREE.DirectionalLight;
  private backdropMat!: THREE.MeshStandardMaterial;

  private qHeader: BrawlQuad;
  private qBack: BrawlQuad;
  private qLook: BrawlQuad;
  private qRound: BrawlQuad;
  private qView: BrawlQuad;
  private qNameTags: BrawlQuad[] = [];
  private backSp = new Spring(300, 18);
  private lookSp = new Spring(300, 18);
  private roundSp = new Spring(300, 18);
  private viewSp = new Spring(300, 18);

  private W = 1280;
  private H = 720;
  private k = 1;

  private dragging = false;
  private dragPid = -1;
  private dragLastX = 0;

  constructor(
    private L: UiLayer,
    private onClose: () => void,
  ) {
    this.worldRoot.name = 'worm_gallery_stage';
    this.worldRoot.visible = false;
    scene.add(this.worldRoot);

    this.buildWorldStage();
    this.qHeader = new BrawlQuad(L.text.scene, 24);
    this.qBack = new BrawlQuad(L.text.scene, 25);
    this.qLook = new BrawlQuad(L.text.scene, 25);
    this.qRound = new BrawlQuad(L.text.scene, 25);
    this.qView = new BrawlQuad(L.text.scene, 25);
    this.qNameTags = ROWS.map(() => new BrawlQuad(L.text.scene, 23));

    this.layout(this.W, this.H);
  }

  applyRenderLook(preset: RenderLookPreset): void {
    const g = preset.gallery;
    if (this.studioHemi) {
      this.studioHemi.color.setHex(g.hemiSky);
      this.studioHemi.groundColor.setHex(g.hemiGround);
      this.studioHemi.intensity = g.hemiInt;
    }
    if (this.studioKey) {
      this.studioKey.color.setHex(g.keyCol);
      this.studioKey.intensity = g.keyInt;
    }
    if (this.studioRim) {
      this.studioRim.color.setHex(g.rimCol);
      this.studioRim.intensity = g.rimInt;
    }
    if (this.backdropMat) {
      this.backdropMat.color.setHex(g.backdrop);
    }
  }

  applyQuality(): void {
    if (this.on) this.updateDetail();
    if (!this.studioKey) return;
    const sz = PERF.spec.shadowMapSize;
    if (this.studioKey.shadow.mapSize.x !== sz) {
      this.studioKey.shadow.mapSize.set(sz, sz);
      this.studioKey.shadow.map?.dispose();
      this.studioKey.shadow.map = null;
    }
    this.studioKey.shadow.radius = PERF.spec.shadowSoft ? 3.2 : 1.5;
  }

  private buildWorldStage(): void {
    // 侧顶主光、分档柔影与冷色轮廓光。
    const gp = getRenderLookPreset().gallery;
    this.studioHemi = new THREE.HemisphereLight(gp.hemiSky, gp.hemiGround, gp.hemiInt);
    this.studioKey = new THREE.DirectionalLight(gp.keyCol, gp.keyInt);
    this.studioKey.position.set(-5.4, 41.6, 2.8);
    this.studioKey.target.position.set(0, 35.6, 0);
    this.studioKey.castShadow = true;
    const shadowSz = PERF.spec.shadowMapSize;
    this.studioKey.shadow.mapSize.set(shadowSz, shadowSz);
    this.studioKey.shadow.camera.near = 0.5;
    this.studioKey.shadow.camera.far = 16;
    this.studioKey.shadow.camera.left = -3.8;
    this.studioKey.shadow.camera.right = 3.8;
    this.studioKey.shadow.camera.top = 2.8;
    this.studioKey.shadow.camera.bottom = -2.8;
    this.studioKey.shadow.bias = -0.00025;
    this.studioKey.shadow.normalBias = 0.006;
    this.studioKey.shadow.radius = PERF.spec.shadowSoft ? 3.2 : 1.5;

    this.studioRim = new THREE.DirectionalLight(gp.rimCol, gp.rimInt);
    this.studioRim.position.set(4.4, 38.8, -2.6);
    this.studioRim.target.position.set(0, 35.6, 0);
    this.worldRoot.add(this.studioHemi, this.studioKey, this.studioKey.target, this.studioRim, this.studioRim.target);

    // 真实 PBR 展柜材质：拉丝哑金转台 + 深胡桃木/暖松木层板 + 柔和顶部聚光渐变天鹅绒深蓝背墙
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xe6b53a, roughness: 0.30, metalness: 0.84 });
    const darkWalnutMat = new THREE.MeshStandardMaterial({ color: 0x452818, roughness: 0.72, metalness: 0.04 });
    const warmPineMat = new THREE.MeshStandardMaterial({ color: 0xc89662, roughness: 0.68, metalness: 0.02 });
    this.backdropMat = new THREE.MeshStandardMaterial({ color: gp.backdrop, roughness: 0.92, metalness: 0.0 });
    this.backdropMat.onBeforeCompile = sh => {
      sh.vertexShader = 'varying vec2 vGalUv;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vGalUv = uv;');
      sh.fragmentShader =
        'varying vec2 vGalUv;\n' +
        sh.fragmentShader.replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          // 展柜背景顶部聚光
          vec2 gq = vGalUv - vec2(0.5, 0.58);
          float spot = exp(-dot(gq * vec2(1.4, 1.9), gq * vec2(1.4, 1.9)) * 2.2);
          diffuseColor.rgb *= mix(0.56, 1.38, spot);`,
        );
    };
    this.backdropMat.customProgramCacheKey = () => 'gallery_velvet_wall_v1';

    const backWall = new THREE.Mesh(new THREE.BoxGeometry(12, 6.6, 0.18), this.backdropMat);
    backWall.position.set(0, 35.92, -0.78);
    // 保留转台、层板的投影，避免上排手办的长影压到下排头部。
    backWall.receiveShadow = false;
    this.worldRoot.add(backWall);
    this.stageMeshes.push(backWall);

    // 按材质静态合批胡桃木长台、黄铜饰条与暖松木台面（3 Draw Calls 替代 8 Draw Calls！）
    const walnutGeos: THREE.BufferGeometry[] = [];
    const brassGeos: THREE.BufferGeometry[] = [];
    const pineGeos: THREE.BufferGeometry[] = [];
    const pushBox = (list: THREE.BufferGeometry[], w: number, h: number, d: number, x: number, y: number, z: number) => {
      const g = new THREE.BoxGeometry(w, h, d);
      g.translate(x, y, z);
      list.push(g);
    };
    pushBox(brassGeos, 7.02, 0.1, 0.28, 0, 37.84, -0.74);
    pushBox(walnutGeos, 7.02, 0.12, 0.95, 0, 34.04, -0.2);

    for (const { y, z: sz } of ROWS) {
      const sy = y - 0.08;
      const sw = SHELF_WIDTH;
      pushBox(walnutGeos, sw, 0.11, 0.78, 0, sy, sz);
      pushBox(brassGeos, sw + 0.04, 0.032, 0.81, 0, sy + 0.045, sz);
      pushBox(pineGeos, sw - 0.08, 0.025, 0.72, 0, sy + 0.062, sz);
    }

    const addMerged = (geos: THREE.BufferGeometry[], mat: THREE.Material, recvShadow: boolean) => {
      const m = new THREE.Mesh(mergeGeometries(geos, false)!, mat);
      for (const g of geos) g.dispose();
      m.receiveShadow = recvShadow;
      this.worldRoot.add(m);
      this.stageMeshes.push(m);
    };
    addMerged(walnutGeos, darkWalnutMat, true);
    addMerged(brassGeos, brassMat, false);
    addMerged(pineGeos, warmPineMat, true);

    // 所有转盘底座使用同一份几何。
    const padGeo = new THREE.CylinderGeometry(0.32, 0.35, 0.052, 24);
    const padInst = new THREE.InstancedMesh(padGeo, brassMat, LINEUP_SPECS.length);
    padInst.receiveShadow = true;
    const _pm4 = new THREE.Matrix4();
    for (let i = 0; i < LINEUP_SPECS.length; i++) {
      const spec = LINEUP_SPECS[i];
      _pm4.makeTranslation(spec.x, spec.y - 0.008, spec.z);
      padInst.setMatrixAt(i, _pm4);
    }
    padInst.instanceMatrix.needsUpdate = true;
    this.worldRoot.add(padInst);
    this.stageMeshes.push(padInst);

    for (const spec of LINEUP_SPECS) {
      const holder = new THREE.Group();
      holder.position.set(spec.x, spec.y + 0.018, spec.z);
      holder.scale.setScalar(spec.scale);

      const rig = buildWormRig(spec.team, spec.hat, {
        ui: false,
        species: 'duck',
        bird: spec.bird,
        slot: spec.slot,
        bossStageId: spec.bossStageId,
        weapon: spec.weapon,
      });
      // 全员同框时只保留躯干和头部投影。
      for (const m of rig.meshes) {
        if (m.name === 'wings' || m.name === 'wingL' || m.name === 'wingR' || m.name === 'neck') m.castShadow = false;
      }
      // 将武器直接绑定到右翅握持挂点并朝前外侧展开：0 悬空脱节、0 遮挡胸口/面孔，同时关闭武器投影省 8 Draw Calls
      const holdEuler = applyShowcaseWeaponPose(rig, spec.weapon, { noShadow: true });
      rig.turnGroup.rotation.y = this.yaw;
      holder.add(rig.root);
      this.worldRoot.add(holder);

      this.items.push({
        spec,
        rig,
        holder,
        holdEuler,
        life: new CharacterLifeClock(rig.charId, 1.3 + this.items.length * 1.97),
      });
    }
    void BRASS;
    void BRASS_BRIGHT;
    void WALNUT;
    void PINE_WARM;
    void getSharedPbrMat;
    void PINE_MID;
    void BRASS_DARK;
  }

  // 图鉴在启动时就构造，延迟到真正打开时再取得细分缓存。极速档保留原网格。
  private updateDetail(): void {
    for (const { rig } of this.items) {
      const parts = getDuckovModel(rig.charId);
      if (!parts) continue;
      for (const mesh of rig.meshes) {
        const part = parts[mesh.name];
        // 全员同屏时单片飞羽只有数个像素，沿用雕塑网格，避免重复细分遮挡的肩根与内侧。
        if (part) mesh.geometry = PERF.tier === 'smooth' || mesh.name === 'wingL' || mesh.name === 'wingR'
          ? part.geo : showcaseGeometry(mesh.name, part);
      }
    }
  }

  open(customYaw?: number): void {
    this.updateDetail();
    this.on = true;
    this.worldRoot.visible = true;
    if (customYaw !== undefined) {
      this.yaw = customYaw;
      this.presetIdx = 0;
    }
  }

  hide(): void {
    this.on = false;
    this.dragging = false;
    this.dragPid = -1;
    this.worldRoot.visible = false;
    this.qHeader.hide();
    this.qBack.hide();
    this.qLook.hide();
    this.qRound.hide();
    this.qView.hide();
    this.hideAllText();
  }

  setYaw(rad: number): void {
    this.yaw = rad;
    let bestIdx = 0;
    let bestDiff = 1e9;
    for (let i = 0; i < VIEW_PRESETS.length; i++) {
      const py = VIEW_PRESETS[i].yaw;
      if (py !== null) {
        const d = Math.abs(py - rad);
        if (d < bestDiff) {
          bestDiff = d;
          bestIdx = i;
        }
      }
    }
    this.presetIdx = bestIdx;
    for (const it of this.items) {
      it.rig.turnGroup.rotation.y = this.yaw;
    }
  }

  hideAllText(): void {
    this.qHeader?.hide();
    this.qBack?.hide();
    this.qLook?.hide();
    this.qRound?.hide();
    this.qView?.hide();
    for (const q of this.qNameTags) q.hide();
  }

  /** 首帧预热图鉴 UI 贴图。 */
  prewarmUi(): void {
    const wasOn = this.on;
    this.on = true;
    this.draw(0, 0);
    if (!wasOn) {
      this.on = false;
      this.hideAllText();
    }
  }

  layout(w: number, h: number): void {
    this.W = Math.max(320, w);
    this.H = Math.max(240, h);
    this.k = Math.min(1.04, this.H / 680, this.W / 1220);
  }

  pointer(type: string, id: number, x: number, y: number): boolean {
    if (!this.on) return false;

    if (type === 'up' || type === 'cancel') {
      if (id === this.dragPid) {
        this.dragging = false;
        this.dragPid = -1;
      }
      return true;
    }

    if (type === 'down') {
      if (this.qBack.hit(x, y, 6)) {
        this.backSp.kick(14);
        this.onClose();
        return true;
      }
      if (this.qLook.hit(x, y, 6)) {
        this.lookSp.kick(14);
        cycleRenderLook();
        return true;
      }
      if (this.qRound.hit(x, y, 6)) {
        this.roundSp.kick(14);
        cycleActorRoundMode();
        return true;
      }
      if (this.qView.hit(x, y, 6)) {
        this.viewSp.kick(14);
        this.presetIdx = (this.presetIdx + 1) % VIEW_PRESETS.length;
        const p = VIEW_PRESETS[this.presetIdx];
        if (p.yaw !== null) this.yaw = p.yaw;
        return true;
      }
      this.dragging = true;
      this.dragPid = id;
      this.dragLastX = x;
      return true;
    }

    if (type === 'move' && this.dragging && id === this.dragPid) {
      const dx = x - this.dragLastX;
      this.dragLastX = x;
      this.yaw += dx * 0.012;
      return true;
    }

    return true;
  }

  /** 同一层铭牌共用一张透明贴图，按该层人数等分宽度，保持两层文字等高。 */
  private drawNameTags(): void {
    for (let i = 0; i < ROWS.length; i++) {
      const { entries, y, z } = ROWS[i];
      const edge = worldToUi(V3(SHELF_WIDTH * 0.5, y - 0.185, z + 0.10));
      const width = Math.round(Math.min(this.W * 0.98, edge.x * 2 - this.W));
      if (edge.z >= 1 || width <= 0) {
        this.qNameTags[i].hide();
        continue;
      }
      const rowWidth = 1176;
      const cellWidth = rowWidth / entries.length;
      this.qNameTags[i].update(
        this.L, Math.round(this.W * 0.5), Math.round(edge.y),
        width, Math.round(width * 48 / rowWidth), `galRow_${i}`,
        (ctx, cw, ch) => {
          ctx.scale(cw / rowWidth, ch / 48);
          for (const entry of entries) {
            drawSkewPanel(ctx, 6, 3, cellWidth - 12, 42, {
              skew: -0.08,
              topCol: entry.team === 0 ? '#184b8c' : '#701c28',
              botCol: '#0c1630',
              lipH: 0,
              borderW: 3,
              radius: 8,
              chisel: false,
            });
            drawBrawlText(ctx, entry.title, cellWidth / 2, 15, {
              size: 16,
              color: entry.bossStageId ? '#ffe84d' : '#ffffff',
              strokeW: 4.5,
              maxWidth: cellWidth - 22,
            });
            drawBrawlText(ctx, entry.sub, cellWidth / 2, 33, {
              size: 13,
              color: '#c9e0ff',
              strokeW: 3.8,
              maxWidth: cellWidth - 22,
            });
            ctx.translate(cellWidth, 0);
          }
        },
      );
    }
  }

  draw(dt: number, time: number): void {
    if (!this.on) return;
    const L = this.L;
    const k = this.k;

    const preset = VIEW_PRESETS[this.presetIdx];
    if (!this.dragging && preset.yaw === null) {
      this.yaw += dt * 0.85;
    }
    const stepDt = Math.min(0.05, Math.max(0, dt));
    const rawVel = stepDt > 0.001 ? (this.yaw - this.lastYaw) / stepDt : 0;
    this.lastYaw = this.yaw;
    this.yawVelSmooth = dampExp(this.yawVelSmooth, Math.max(-7, Math.min(7, rawVel)), 10, stepDt);

    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      updateShowcaseRig(it.rig, it.life, stepDt, time, {
        baseYaw: this.yaw,
        holdEuler: it.spec.weapon ? it.holdEuler : null,
        yawVel: this.yawVelSmooth,
        intensity: 0.78,
      });
    }
    this.drawNameTags();

    this.qHeader.update(
      L,
      Math.round(this.W * 0.5),
      Math.round(38 * k),
      Math.round(680 * k),
      Math.round(54 * k),
      'galHead',
      (ctx, w, h) => {
        drawSkewPanel(ctx, 10 * k, 4 * k, w - 20 * k, h - 12 * k, {
          skew: -0.08,
          topCol: '#246ef0',
          botCol: '#123e9e',
          lipCol: '#09225e',
          lipH: 4 * k,
          borderW: 3.4 * k,
          radius: 9 * k,
        });
        drawBrawlIcon(ctx, 'book', 40 * k, h * 0.45, 38 * k);
        drawBrawlText(ctx, '鹅鸭全角色 3D 典藏图鉴 · 按住左右拖拽 360° 检视', w * 0.54, h * 0.46, {
          size: Math.round(19 * k),
          color: '#ffe94a',
          botColor: '#ffffff',
        });
      },
    );

    const botY = Math.round(this.H - 42 * k);
    const bPress = this.backSp.step(0, dt);
    this.qBack.update(
      L,
      Math.round(this.W * 0.14),
      botY,
      Math.round(176 * k),
      Math.round(58 * k),
      'galBackv5',
      (ctx, w, h) => {
        drawSkewPanel(ctx, 6 * k, 4 * k, w - 12 * k, h - 12 * k, {
          topCol: BS_YELLOW_TOP,
          botCol: BS_YELLOW_BOT,
          lipCol: BS_YELLOW_LIP,
          lipH: 5 * k,
          borderW: 3.4 * k,
          radius: 9 * k,
        });
        drawVectorChevron(ctx, 30 * k, h * 0.45, 17 * k, 'left', '#ffffff');
        drawBrawlText(ctx, '返回大厅', w * 0.56, h * 0.45, { size: Math.round(19 * k) });
      },
      { scale: 1 - bPress * 0.05 },
    );

    const lPress = this.lookSp.step(0, dt);
    const lPreset = RENDER_LOOK.preset;
    const [lTop, lBot, lLip] = lPreset.pillColors;
    const lLabel = `画风：${lPreset.label}`;
    this.qLook.update(
      L,
      Math.round(this.W * 0.37),
      botY,
      Math.round(256 * k),
      Math.round(58 * k),
      `galLook|${lPreset.id}`,
      (ctx, w, h) => {
        drawSkewPanel(ctx, 6 * k, 4 * k, w - 12 * k, h - 12 * k, {
          topCol: lTop,
          botCol: lBot,
          lipCol: lLip,
          lipH: 5 * k,
          borderW: 3.4 * k,
          radius: 9 * k,
        });
        drawBrawlText(ctx, lLabel, w * 0.46, h * 0.45, { size: Math.round(18 * k) });
        drawVectorChevron(ctx, w - 24 * k, h * 0.45, 15 * k, 'right', '#ffe94a');
      },
      { scale: 1 - lPress * 0.05 },
    );

    const rPress = this.roundSp.step(0, dt);
    const rMode = ACTOR_ROUND.mode;
    const rLabel = `质感：${getActorRoundLabel(rMode)}`;
    this.qRound.update(
      L,
      Math.round(this.W * 0.62),
      botY,
      Math.round(236 * k),
      Math.round(58 * k),
      `galRoundv5|${rMode}`,
      (ctx, w, h) => {
        drawSkewPanel(ctx, 6 * k, 4 * k, w - 12 * k, h - 12 * k, {
          topCol: rMode === 'bevel' ? BS_GREEN_TOP : rMode === 'plush' ? BS_PURPLE_TOP : BS_SKY_TOP,
          botCol: rMode === 'bevel' ? BS_GREEN_BOT : rMode === 'plush' ? BS_PURPLE_BOT : BS_SKY_BOT,
          lipCol: rMode === 'bevel' ? BS_GREEN_LIP : rMode === 'plush' ? BS_PURPLE_LIP : BS_SKY_LIP,
          lipH: 5 * k,
          borderW: 3.4 * k,
          radius: 9 * k,
        });
        drawBrawlText(ctx, rLabel, w * 0.46, h * 0.45, { size: Math.round(18 * k) });
        drawVectorChevron(ctx, w - 24 * k, h * 0.45, 15 * k, 'right', '#ffe94a');
      },
      { scale: 1 - rPress * 0.05 },
    );

    const vPress = this.viewSp.step(0, dt);
    this.qView.update(
      L,
      Math.round(this.W * 0.85),
      botY,
      Math.round(248 * k),
      Math.round(58 * k),
      `galViewv5|${preset.name}`,
      (ctx, w, h) => {
        drawSkewPanel(ctx, 6 * k, 4 * k, w - 12 * k, h - 12 * k, {
          topCol: BS_SKY_TOP,
          botCol: BS_SKY_BOT,
          lipCol: BS_SKY_LIP,
          lipH: 5 * k,
          borderW: 3.4 * k,
          radius: 9 * k,
        });
        drawBrawlText(ctx, preset.name, w * 0.46, h * 0.45, { size: Math.round(17 * k) });
        drawVectorChevron(ctx, w - 24 * k, h * 0.45, 15 * k, 'right', '#ffffff');
      },
      { scale: 1 - vPress * 0.05 },
    );
  }

  dispose(): void {
    this.hideAllText();
    for (const it of this.items) it.rig.dispose();
    this.qHeader.dispose();
    this.qBack.dispose();
    this.qLook.dispose();
    this.qRound.dispose();
    this.qView.dispose();
    for (const q of this.qNameTags) q.dispose();
    this.studioKey.shadow.dispose();
    const materials = new Set<THREE.Material>();
    for (const mesh of this.stageMeshes) {
      if (!(mesh instanceof THREE.Mesh)) continue;
      if (mesh instanceof THREE.InstancedMesh) mesh.dispose();
      mesh.geometry.dispose();
      for (const mat of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(mat);
    }
    for (const mat of materials) mat.dispose();
    this.worldRoot.removeFromParent();
  }
}
