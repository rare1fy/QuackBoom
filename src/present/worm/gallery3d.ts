// 《嘎嘎乱炸》鹅鸭 + 原版经典炮虫 3D 倒角体素模型并排陈列检阅台（Gallery3D）
// 把重塑后的全 4 款 PBR 倒角体素肥鸭 + 初代经典炮虫基准参照 + 全 5 款村霸大鹅（含狮头鹅与皇冠 Boss）同台微距陈列，支持鼠标拖拽 360° 旋转与多视角切换。
import * as THREE from 'three';
import type { BirdKind, SpeciesId, WeaponId } from '../../core/worm/data';
import { scene, V3 } from '../engine/world';
import {
  ACTOR_ROUND,
  cycleActorRoundMode,
  getActorRoundLabel,
  getSharedPbrMat,
} from '../look/pbr';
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
import { buildWormRig, type WormRig } from './wormBody';

export const GALLERY_ORIGIN = new THREE.Vector3(0, 36.0, 0);

interface LineupEntry {
  key: string;
  title: string;
  sub: string;
  team: 0 | 1;
  species?: SpeciesId;
  bird: BirdKind;
  slot: number;
  hat: number;
  isBoss?: boolean;
  scale?: number;
  weapon: WeaponId | null;
  x: number;
  y: number;
  z: number;
}

const LINEUP_SPECS: LineupEntry[] = [
  // 上排：战术肥鸭帮五大英雄（含投诚史诗统帅【叛逆白霸】，5+5 双层对称典藏陈列！）
  {
    key: 'd0',
    title: '雪球队长 · 均衡炮手',
    sub: '战术肥鸭帮 · 迎风火箭筒',
    team: 0,
    bird: 'duck',
    slot: 0,
    hat: 0,
    weapon: 'bazooka',
    x: -2.36,
    y: 36.4,
    z: -0.1,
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
    x: -1.18,
    y: 36.4,
    z: -0.1,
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
    x: 0.0,
    y: 36.4,
    z: -0.1,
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
    x: 1.18,
    y: 36.4,
    z: -0.1,
  },
  {
    key: 'd4',
    title: '叛逆白霸 · 史诗统帅',
    sub: '战术肥鸭帮 · 弹跳破片雷',
    team: 0,
    bird: 'goose',
    slot: 3,
    hat: 0,
    weapon: 'grenade',
    x: 2.36,
    y: 36.4,
    z: -0.1,
  },

  // 下排：投诚传奇统帅【潮汕狮王】+ 村霸大鹅帮四大守关与首领恶鹅（阵营归属清晰统一、零重名！）
  {
    key: 'g0',
    title: '村口恶鹅 · 巡逻先锋',
    sub: '村霸大鹅帮 · 弹跳破片雷',
    team: 1,
    bird: 'goose',
    slot: 0,
    hat: 0,
    weapon: 'grenade',
    x: -2.36,
    y: 34.54,
    z: 0.14,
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
    x: -1.18,
    y: 34.54,
    z: 0.14,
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
    x: 0.0,
    y: 34.54,
    z: 0.14,
  },
  {
    key: 'g3',
    title: '首领 · 红包村霸',
    sub: '第3关守关王 · 高塔巨鹅',
    team: 1,
    bird: 'goose',
    slot: 0,
    hat: 0,
    isBoss: true,
    scale: 1.15,
    weapon: null,
    x: 1.18,
    y: 34.54,
    z: 0.14,
  },
  {
    key: 'g4',
    title: '终局首领 · 吞天鹅皇',
    sub: '第10关最终王 · 熔岩鹅皇',
    team: 1,
    bird: 'goose',
    slot: 1,
    hat: 3,
    isBoss: true,
    scale: 1.18,
    weapon: null,
    x: 2.36,
    y: 34.54,
    z: 0.14,
  },
];

const VIEW_PRESETS: Array<{ name: string; yaw: number | null }> = [
  { name: '视角：3/4 斜侧视', yaw: 0.56 },
  { name: '视角：90° 纯正侧视', yaw: 1.48 },
  { name: '视角：正前视', yaw: 0.0 },
  { name: '视角：360° 自动慢转', yaw: null },
];

export class WormGallery {
  on = false;
  yaw = 0.56;
  presetIdx = 0;

  readonly worldRoot = new THREE.Group();
  private items: Array<{ spec: LineupEntry; rig: WormRig; holder: THREE.Group; pad: THREE.Mesh }> = [];
  private stageMeshes: THREE.Mesh[] = [];

  private qHeader: BrawlQuad;
  private qBack: BrawlQuad;
  private qRound: BrawlQuad;
  private qView: BrawlQuad;
  private qNameTags: BrawlQuad[] = [];
  private backSp = new Spring(300, 18);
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
    this.qRound = new BrawlQuad(L.text.scene, 25);
    this.qView = new BrawlQuad(L.text.scene, 25);
    this.qNameTags = LINEUP_SPECS.map(() => new BrawlQuad(L.text.scene, 23));

    this.layout(this.W, this.H);
  }

  private buildWorldStage(): void {
    // 采用零编译开销自发光明快皇家蓝展柜 + 暖松木亮金陈列架（不受 y=36 光源缺失影响，首次打开 0 卡顿且色彩明快饱满！）
    const brassMat = new THREE.MeshBasicMaterial({ color: 0xf2bf38 });
    const darkWalnutMat = new THREE.MeshBasicMaterial({ color: 0x6e3f24 });
    const warmPineMat = new THREE.MeshBasicMaterial({ color: 0xdba15e });
    const backdropMat = new THREE.MeshBasicMaterial({ color: 0x1d4fa6 });

    // 明亮皇家蓝微缩陈列背景板（契合 Supercell 明快基调并衬托白色/黄色羽衣对比度）
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(6.9, 3.85, 0.18), backdropMat);
    backWall.position.set(0, 35.92, -0.78);
    backWall.receiveShadow = true;
    this.worldRoot.add(backWall);
    this.stageMeshes.push(backWall);

    const frameTop = new THREE.Mesh(new THREE.BoxGeometry(7.02, 0.1, 0.28), brassMat);
    frameTop.position.set(0, 37.84, -0.74);
    const frameBot = new THREE.Mesh(new THREE.BoxGeometry(7.02, 0.12, 0.95), darkWalnutMat);
    frameBot.position.set(0, 34.04, -0.2);
    this.worldRoot.add(frameTop, frameBot);
    this.stageMeshes.push(frameTop, frameBot);

    // 上下双层等宽胡桃木体素陈列长台（上排 5 席 + 下排 5 席）
    for (const [sy, sz, sw] of [
      [36.32, -0.1, 6.08],
      [34.46, 0.14, 6.08],
    ] as const) {
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(sw, 0.11, 0.78), darkWalnutMat);
      shelf.position.set(0, sy, sz);
      shelf.receiveShadow = true;
      const trim = new THREE.Mesh(new THREE.BoxGeometry(sw + 0.04, 0.032, 0.81), brassMat);
      trim.position.set(0, sy + 0.045, sz);
      const topPlank = new THREE.Mesh(new THREE.BoxGeometry(sw - 0.08, 0.025, 0.72), warmPineMat);
      topPlank.position.set(0, sy + 0.062, sz);
      topPlank.receiveShadow = true;
      this.worldRoot.add(shelf, trim, topPlank);
      this.stageMeshes.push(shelf, trim, topPlank);
    }

    // 逐个实例化全部 10 款倒角体素角色标本（方台黄铜底座与体素美学完全统一）
    const padGeo = new THREE.BoxGeometry(0.62, 0.052, 0.62);
    for (const spec of LINEUP_SPECS) {
      const pad = new THREE.Mesh(padGeo, brassMat);
      pad.position.set(spec.x, spec.y - 0.008, spec.z);
      pad.receiveShadow = true;
      this.worldRoot.add(pad);

      const holder = new THREE.Group();
      holder.position.set(spec.x, spec.y + 0.018, spec.z);
      const sc = spec.scale ?? 1;
      holder.scale.setScalar(sc);

      const rig = buildWormRig(spec.team, spec.hat, {
        ui: false,
        species: spec.species ?? 'duck',
        bird: spec.bird,
        slot: spec.slot,
        isBoss: spec.isBoss,
        weapon: spec.weapon,
      });
      // 武器挂架并入旋转组外侧展示位：随角色 360° 旋转且绝不遮挡体素五官与肚腩
      rig.turnGroup.add(rig.aimPivot);
      rig.aimPivot.position.set(-0.27, 0.25, 0.14);
      rig.aimPivot.rotation.set(0, -1.15, 0.22);
      rig.aimPivot.scale.setScalar(0.72);
      rig.turnGroup.rotation.y = this.yaw;
      holder.add(rig.root);
      this.worldRoot.add(holder);

      this.items.push({ spec, rig, holder, pad });
    }
    void BRASS;
    void BRASS_BRIGHT;
    void WALNUT;
    void PINE_WARM;
    void getSharedPbrMat;
    void PINE_MID;
    void BRASS_DARK;
  }

  open(customYaw?: number): void {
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
    this.qRound?.hide();
    this.qView?.hide();
    for (const q of this.qNameTags) q.hide();
  }

  /** 首帧静默预热全部 13 张图鉴 UI 贴图，彻底消除首次点开图鉴时的 Canvas2D 集中光栅化尖峰 */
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
    this.k = Math.max(0.55, Math.min(1.04, Math.min(this.H / 680, this.W / 1220)));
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

  draw(dt: number, time: number): void {
    if (!this.on) return;
    const L = this.L;
    const k = this.k;

    const preset = VIEW_PRESETS[this.presetIdx];
    if (!this.dragging && preset.yaw === null) {
      this.yaw += dt * 0.85;
    }

    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      it.rig.turnGroup.rotation.y = this.yaw;
      const br = Math.sin(time * 2.4 + i * 0.7) * 0.018;
      it.rig.turnGroup.scale.set(1 - br * 0.5, 1 + br, 1 - br * 0.5);

      const p = worldToUi(V3(it.spec.x, it.spec.y - 0.16, it.spec.z + 0.35));
      if (p.z < 1 && this.qNameTags[i]) {
        const tagW = Math.round(234 * k);
        const tagH = Math.round(52 * k);
        this.qNameTags[i].update(
          L,
          Math.round(p.x),
          Math.round(p.y + 10 * k),
          tagW,
          tagH,
          `galTag_${it.spec.key}`,
          (ctx, cw, ch) => {
            ctx.save();
            ctx.scale(cw / 234, ch / 52);
            drawSkewPanel(ctx, 8, 4, 218, 44, {
              skew: -0.08,
              topCol: it.spec.team === 0 ? '#184b8c' : '#701c28',
              botCol: '#0c1630',
              lipH: 0,
              borderW: 3,
              radius: 8,
              chisel: false,
            });
            drawBrawlText(ctx, it.spec.title, 117, 17, {
              size: 16,
              color: it.spec.isBoss ? '#ffe84d' : '#ffffff',
              strokeW: 4.5,
              maxWidth: 202,
            });
            drawBrawlText(ctx, it.spec.sub, 117, 36, {
              size: 13,
              color: '#c9e0ff',
              strokeW: 3.8,
              maxWidth: 202,
            });
            ctx.restore();
          },
        );
      } else {
        this.qNameTags[i]?.hide();
      }
    }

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
      Math.round(this.W * 0.24),
      botY,
      Math.round(188 * k),
      Math.round(58 * k),
      'galBackv4',
      (ctx, w, h) => {
        drawSkewPanel(ctx, 6 * k, 4 * k, w - 12 * k, h - 12 * k, {
          topCol: BS_YELLOW_TOP,
          botCol: BS_YELLOW_BOT,
          lipCol: BS_YELLOW_LIP,
          lipH: 5 * k,
          borderW: 3.4 * k,
          radius: 9 * k,
        });
        drawVectorChevron(ctx, 32 * k, h * 0.45, 18 * k, 'left', '#ffffff');
        drawBrawlText(ctx, '返回大厅', w * 0.56, h * 0.45, { size: Math.round(20 * k) });
      },
      { scale: 1 - bPress * 0.05 },
    );

    const rPress = this.roundSp.step(0, dt);
    const rMode = ACTOR_ROUND.mode;
    const rLabel = `模型质感：${getActorRoundLabel(rMode)}`;
    this.qRound.update(
      L,
      Math.round(this.W * 0.50),
      botY,
      Math.round(268 * k),
      Math.round(58 * k),
      `galRound|${rMode}`,
      (ctx, w, h) => {
        drawSkewPanel(ctx, 6 * k, 4 * k, w - 12 * k, h - 12 * k, {
          topCol: rMode === 'bevel' ? BS_GREEN_TOP : rMode === 'plush' ? BS_PURPLE_TOP : BS_SKY_TOP,
          botCol: rMode === 'bevel' ? BS_GREEN_BOT : rMode === 'plush' ? BS_PURPLE_BOT : BS_SKY_BOT,
          lipCol: rMode === 'bevel' ? BS_GREEN_LIP : rMode === 'plush' ? BS_PURPLE_LIP : BS_SKY_LIP,
          lipH: 5 * k,
          borderW: 3.4 * k,
          radius: 9 * k,
        });
        drawBrawlText(ctx, rLabel, w * 0.47, h * 0.45, { size: Math.round(18 * k) });
        drawVectorChevron(ctx, w - 24 * k, h * 0.45, 16 * k, 'right', '#ffe94a');
      },
      { scale: 1 - rPress * 0.05 },
    );

    const vPress = this.viewSp.step(0, dt);
    this.qView.update(
      L,
      Math.round(this.W * 0.76),
      botY,
      Math.round(272 * k),
      Math.round(58 * k),
      `galViewv4|${preset.name}`,
      (ctx, w, h) => {
        drawSkewPanel(ctx, 6 * k, 4 * k, w - 12 * k, h - 12 * k, {
          topCol: BS_SKY_TOP,
          botCol: BS_SKY_BOT,
          lipCol: BS_SKY_LIP,
          lipH: 5 * k,
          borderW: 3.4 * k,
          radius: 9 * k,
        });
        drawBrawlText(ctx, preset.name, w * 0.47, h * 0.45, { size: Math.round(18 * k) });
        drawVectorChevron(ctx, w - 26 * k, h * 0.45, 16 * k, 'right', '#ffffff');
      },
      { scale: 1 - vPress * 0.05 },
    );
  }

  dispose(): void {
    this.hideAllText();
    for (const it of this.items) it.rig.dispose();
    this.qHeader.dispose();
    this.qBack.dispose();
    this.qRound.dispose();
    this.qView.dispose();
    for (const q of this.qNameTags) q.dispose();
    this.worldRoot.removeFromParent();
  }
}
