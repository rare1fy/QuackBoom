// 《嘎嘎乱炸》双层图鉴。上排六名可选英雄，下排四名守卫和四名首领。
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BirdKind, WeaponId } from '../../core/worm/data';
import { scene, V3 } from '../engine/world';
import { getRenderLookPreset, type RenderLookPreset } from '../look/pbr';
import { PERF } from '../look/perf';
import { getDuckovModel } from './duckovModels';
import { showcaseGeometry } from './birdGeometry';
import { worldToUi, type UiLayer } from '../ui3d/layer';
import { Spring } from '../ui3d/vox';
import { BrawlQuad } from './brawlUiKit';
import { CREAM, INK, SUN, icon, islandSize, label, panel, stamp } from './islandUi';
import { applyShowcaseWeaponPose, buildWormRig, type WormRig } from './wormBody';
import { CharacterLifeClock, dampExp, updateShowcaseRig } from './charAnim';

export const GALLERY_ORIGIN = new THREE.Vector3(0, 36.0, 0);

interface LineupEntry {
  title: string;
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
    title: '叛逆白霸',
    team: 0,
    bird: 'goose',
    slot: 0,
    hat: 0,
    weapon: 'grenade',
  },
  {
    title: '雪球队长',
    team: 0,
    bird: 'duck',
    slot: 0,
    hat: 0,
    weapon: 'bazooka',
  },
  {
    title: '尖叫小黄',
    team: 0,
    bird: 'duck',
    slot: 1,
    hat: 1,
    weapon: 'banana',
  },
  {
    title: '绿头猛男',
    team: 0,
    bird: 'duck',
    slot: 2,
    hat: 2,
    weapon: 'shotgun',
  },
  {
    title: '铁锅墩墩',
    team: 0,
    bird: 'duck',
    slot: 3,
    hat: 3,
    weapon: 'bat',
  },
  {
    title: '潮汕狮王',
    team: 0,
    bird: 'goose',
    slot: 1,
    hat: 1,
    weapon: 'airstrike',
  },
];

const GEESE: LineupEntry[] = [
  {
    title: '村口恶鹅',
    team: 1,
    bird: 'goose',
    slot: 0,
    hat: 0,
    weapon: 'grenade',
  },
  {
    title: '瞭望灰鹅',
    team: 1,
    bird: 'goose',
    slot: 1,
    hat: 1,
    weapon: null,
  },
  {
    title: '铁嘴护院',
    team: 1,
    bird: 'goose',
    slot: 2,
    hat: 2,
    weapon: 'dynamite',
  },
  {
    title: '铁舰船长',
    team: 1,
    bird: 'goose',
    slot: 3,
    hat: 3,
    weapon: null,
  },
  {
    title: '红包村霸',
    team: 1,
    bird: 'goose',
    slot: 1,
    hat: 3,
    bossStageId: 3,
    scale: 1.09,
    weapon: null,
  },
  {
    title: '灰面狮爷',
    team: 1,
    bird: 'goose',
    slot: 1,
    hat: 3,
    bossStageId: 6,
    scale: 1.09,
    weapon: null,
  },
  {
    title: '法老金鹅',
    team: 1,
    bird: 'goose',
    slot: 1,
    hat: 3,
    bossStageId: 9,
    scale: 1.09,
    weapon: null,
  },
  {
    title: '吞天鹅皇',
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

const VIEW_PRESETS = [
  { name: '斜侧', yaw: 0.56 },
  { name: '正面', yaw: 0 },
  { name: '侧面', yaw: Math.PI / 2 },
  { name: '背面', yaw: Math.PI },
  { name: '旋转', yaw: null },
];
const VIEW_CELL = 114;
const VIEW_WIDTH = VIEW_CELL * VIEW_PRESETS.length;
const WALL_TINT = new THREE.Color(0x388e9f);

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
  private qView: BrawlQuad;
  private qNameTags: BrawlQuad[] = [];
  private qDragHint: BrawlQuad;
  private hasDragged = false;
  private viewSp = new Spring(300, 18);

  private W = 1280;
  private H = 720;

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
    this.qDragHint = new BrawlQuad(L.text.scene, 24);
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
      this.backdropMat.color.setHex(g.backdrop).lerp(WALL_TINT, .7);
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

    // 海蓝墙面保留设置中的光照差异，降低台座反光，避免抢过角色轮廓。
    const padMat = new THREE.MeshStandardMaterial({ color: 0xffedb3, roughness: 0.62 });
    const shelfMat = new THREE.MeshStandardMaterial({ color: 0x114d5e, roughness: 0.78 });
    const topMat = new THREE.MeshStandardMaterial({ color: 0xfff4d4, roughness: 0.75 });
    const wallColor = new THREE.Color(gp.backdrop).lerp(WALL_TINT, .7);
    this.backdropMat = new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.92 });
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
          diffuseColor.rgb *= mix(0.6, 1.16, spot);`,
        );
    };
    this.backdropMat.customProgramCacheKey = () => 'gallery_island_wall_v1';

    const backWall = new THREE.Mesh(new THREE.BoxGeometry(12, 6.6, 0.18), this.backdropMat);
    backWall.position.set(0, 35.92, -0.78);
    // 保留转台、层板的投影，避免上排手办的长影压到下排头部。
    backWall.receiveShadow = false;
    this.worldRoot.add(backWall);
    this.stageMeshes.push(backWall);

    // 每种材质仅绘制一次。保留原来的两层站位，移除金属边条和顶底横梁。
    for (const [mat, height, offset] of [[shelfMat, 0.095, -0.078], [topMat, 0.025, -0.018]] as const) {
      const slabs = ROWS.map(({ y, z }) =>
        new THREE.BoxGeometry(SHELF_WIDTH, height, 0.78).translate(0, y + offset, z));
      const shelf = new THREE.Mesh(mergeGeometries(slabs, false)!, mat);
      for (const slab of slabs) slab.dispose();
      shelf.receiveShadow = true;
      this.worldRoot.add(shelf);
      this.stageMeshes.push(shelf);
    }

    // 所有转盘底座使用同一份几何。
    const padGeo = new THREE.CylinderGeometry(0.32, 0.35, 0.052, 24);
    const padInst = new THREE.InstancedMesh(padGeo, padMat, LINEUP_SPECS.length);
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
    if (customYaw !== undefined) this.setYaw(customYaw);
  }

  hide(): void {
    this.on = false;
    this.dragging = false;
    this.dragPid = -1;
    this.worldRoot.visible = false;
    this.hideAllText();
  }

  setYaw(rad: number): void {
    this.yaw = rad;
    this.presetIdx = VIEW_PRESETS.findIndex(({ yaw }) =>
      yaw !== null && Math.cos(rad - yaw) > .99995);
    for (const it of this.items) {
      it.rig.turnGroup.rotation.y = this.yaw;
    }
  }

  hideAllText(): void {
    this.qHeader?.hide();
    this.qBack?.hide();
    this.qDragHint.hide();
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
        this.onClose();
        return true;
      }
      if (this.qView.hit(x, y, 3)) {
        const t = (x - this.qView.cx) / this.qView.w + .5;
        const index = THREE.MathUtils.clamp(Math.floor(t * VIEW_PRESETS.length), 0, VIEW_PRESETS.length - 1);
        this.presetIdx = index;
        this.viewSp.kick(10);
        const angle = VIEW_PRESETS[index].yaw;
        if (angle !== null) this.setYaw(angle);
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
      if (dx === 0) return true;
      this.hasDragged = true;
      this.presetIdx = -1;
      this.yaw += dx * Math.PI * 4 / this.W;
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
        width, Math.round(width * 46 / rowWidth), 'names_' + i,
        (ctx, cw, ch) => {
          ctx.scale(cw / rowWidth, ch / 46);
          panel(ctx, 3, 1, rowWidth - 6, 39, 19.5, CREAM, 4);
          entries.forEach((entry, col) => {
            const x = col * cellWidth;
            if (col > 0) panel(ctx, x - 1, 11, 2, 19, 1, '#C4D3C8', 0);
            label(ctx, entry.title, x + cellWidth / 2, 20, 23, INK, cellWidth - 24);
          });
        },
      );
    }
  }

  draw(dt: number, time: number): void {
    if (!this.on) return;
    const L = this.L;
    const { u, left, right, top } = islandSize(this.W, this.H);

    const preset = VIEW_PRESETS[this.presetIdx];
    if (!this.dragging && preset?.yaw === null) {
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
      L, this.W / 2, Math.max(56, top + 12) * u, 372 * u, 108 * u,
      'cast', (ctx, w, h) => {
        ctx.scale(w / 372, h / 108);
        stamp(ctx, '角色图鉴', 180, 52, 53, 2);
      },
    );

    const bottom = this.H - 58 * u;
    this.qBack.update(
      L, (left + 92) * u, bottom, 184 * u, 86 * u,
      'back', (ctx, w, h) => {
        ctx.scale(w / 184, h / 86);
        panel(ctx, 2, 1, 180, 75, 37, CREAM, 7);
        icon(ctx, 'left', 45, 39, 43);
        label(ctx, '返回', 118, 38, 33);
      },
    );

    this.qView.update(
      L, this.W / 2, bottom, VIEW_WIDTH * u, 86 * u,
      'view_' + this.presetIdx, (ctx, w, h) => {
        ctx.scale(w / VIEW_WIDTH, h / 86);
        panel(ctx, 1, 1, VIEW_WIDTH - 2, 75, 37, CREAM, 7);
        VIEW_PRESETS.forEach(({ name }, index) => {
          const x = index * VIEW_CELL;
          if (index === this.presetIdx) panel(ctx, x + 6, 7, VIEW_CELL - 12, 63, 31, SUN, 0);
          label(ctx, name, x + VIEW_CELL * .5, 38, 31);
        });
      },
      { scale: 1 - this.viewSp.step(0, dt) * .025 },
    );

    if (this.hasDragged) {
      this.qDragHint.hide();
    } else {
      this.qDragHint.update(
        L, this.W - (right + 116) * u, bottom, 232 * u, 66 * u,
        'drag', (ctx, w, h) => {
          ctx.scale(w / 232, h / 66);
          icon(ctx, 'swap', 39, 28, 43, CREAM);
          label(ctx, '左右拖动', 143, 28, 30, CREAM);
        },
      );
    }
  }

  dispose(): void {
    this.hideAllText();
    for (const it of this.items) it.rig.dispose();
    this.qHeader.dispose();
    this.qBack.dispose();
    this.qDragHint.dispose();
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
