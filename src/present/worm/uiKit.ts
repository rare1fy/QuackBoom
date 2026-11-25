// 军工木箱 + 黄铜弹壳 + 发条压力表 3D 实物界面构件库
// 严格遵循纯 3D 立体块体构造、吃 UiLayer 真实三点光照、保留侧面收敛透视、按钮表面零文字。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { UiLayer } from '../ui3d/layer';
import type { TextSpec } from '../ui3d/pixfont';
import { getSharedPbrMat, inferPbrFromColor } from '../look/pbr';

// ---- 军火木箱木色系 ----
export const WALNUT_DEEP = 0x26160c;   // 深胡桃暗槽底
export const WALNUT = 0x432817;        // 胡桃木厚箱体
export const PINE_MID = 0x684224;      // 暖松木次板条
export const PINE_WARM = 0x825530;     // 暖松木主板条
export const WOOD_EDGE = 0xad7847;     // 亮木棱高光边

// ---- 黄铜与弹壳金属色系 ----
export const BRASS_BRIGHT = 0xf7d574;  // 亮黄铜（指针、铆钉帽、瞄准亮框）
export const BRASS = 0xd4a23e;         // 标准黄铜（包角、合页、弹壳筒）
export const BRASS_DARK = 0x856021;    // 暗古铜（底座箍、凹槽阴影边）
export const COPPER_TIP = 0xd96a3b;    // 黄铜弹头赤铜色

// ---- 军工钢壳、胶木与玻璃色系 ----
export const OLIVE_DARK = 0x283323;    // 深军绿铸钢底壳
export const OLIVE_STEEL = 0x45563c;   // 军绿钢面板
export const OLIVE_HI = 0x617654;      // 军绿亮棱
export const BAKELITE = 0x231c1a;      // 军工黑褐胶木（摇杆球、起爆握把）
export const BAKELITE_HI = 0x3f3330;   // 胶木高光棱
export const IRON_DARK = 0x1a1e22;     // 黑铁机械内衬与弹簧暗部
export const SPRING_STEEL = 0x6d7680;  // 弹簧钢圈色
export const GLASS_TUBE = 0x16222b;    // 玻璃血柱暗管底衬
export const GLASS_RIM = 0x5c7a8c;     // 玻璃管侧高光棱
export const STONE_DARK = 0x4b5257;    // 平局纪念石碑青灰岩
export const STONE_HI = 0x737c82;      // 石碑亮棱

// ---- 双队旗色与仪表信号灯色 ----
export const TEAM_RED = 0xf05642;      // 赤盔红
export const TEAM_RED_HI = 0xff8a75;   // 赤盔液柱亮芯
export const TEAM_RED_DARK = 0x6e2017; // 赤盔暗底
export const TEAM_BLUE = 0x44a8f2;     // 苍镜蓝
export const TEAM_BLUE_HI = 0x8cd2ff;  // 苍镜液柱亮芯
export const TEAM_BLUE_DARK = 0x194466;// 苍镜暗底
export const AMBER_LAMP = 0xffbd38;    // 金黄压力/风力灯
export const ORANGE_LAMP = 0xff7b29;   // 橙红高压灯
export const DANGER_LAMP = 0xff382b;   // 赤红满压警报灯

// ---- 像素文字配色（全部通过 L.text 在控件旁/上方绘制，绝不印在按钮表面） ----
export const TXT_CREAM = '#fff5dc';
export const TXT_BRASS = '#ffd978';
export const TXT_MUTED = '#d2c1a0';
export const TXT_RED = '#ff8572';
export const TXT_BLUE = '#7ccbff';
export const TXT_DANGER = '#ff5947';
export const TXT_OUTLINE = '#190f09';

/** 正交长方体描述：[中心x, 中心y, 宽w, 高h, 中心z, 深d, 十六进制色] */
export type BoxSpec = [x: number, y: number, w: number, h: number, z: number, d: number, color: number];

/** 正八角棱台描述：用于黄铜发条秒表盘、爆破起爆器圆盘与引信转盘（顶底边严格水平垂直） */
export interface OctSpec {
  x?: number;
  y?: number;
  z: number;
  rFront: number;
  rBack?: number;
  depth: number;
  color: number;
}

// 共享基础几何体与材质（标记 shared 防止 disposeUi 误删公共资源）
const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
UNIT_BOX.deleteAttribute('uv');
UNIT_BOX.userData.shared = true;

/** 受 UiLayer 三点灯光与 PMREM 环境贴图真实照亮的 PBR 顶点色材质（自动区分黄铜高光、胡桃木与黑铁胶木质感） */
export const UI_LAMBERT = getSharedPbrMat({ envMapIntensity: 0.48, rimStrength: 0.1 });

/** 自发光顶点色共享材质（将多个发光灯条/液柱高光合并为 1 次 Draw Call） */
export const UI_LAMP_VC = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
UI_LAMP_VC.userData.shared = true;

const solidMatCache = new Map<string, THREE.MeshStandardMaterial>();
const lampMatCache = new Map<string, THREE.MeshBasicMaterial>();

/** 获取共享单色 PBR 材质（适合需要动态开关或独立运动的金属/木制件） */
export function matSolid(color: number, emissive = 0x000000, emissiveIntensity = 0): THREE.MeshStandardMaterial {
  const key = `${color}|${emissive}|${emissiveIntensity.toFixed(2)}`;
  let m = solidMatCache.get(key);
  if (!m) {
    const [roughness, metalness] = inferPbrFromColor(color);
    m = new THREE.MeshStandardMaterial({
      color,
      emissive,
      emissiveIntensity,
      roughness,
      metalness,
      envMapIntensity: 0.52,
    });
    m.userData.shared = true;
    solidMatCache.set(key, m);
  }
  return m;
}

/** 获取共享高亮自发光灯材质（值 > 1.4 触发 UiPass 柔和辉光，用于风力格、压力表灯、血柱亮液） */
export function matLamp(color: number, gain = 1.65): THREE.MeshBasicMaterial {
  const key = `${color}|${gain.toFixed(2)}`;
  let m = lampMatCache.get(key);
  if (!m) {
    m = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(gain),
      toneMapped: false,
    });
    m.userData.shared = true;
    lampMatCache.set(key, m);
  }
  return m;
}

// 六个正交面的微阶差（+x, -x, +y, -y, +z, -z），配合真实灯光让同色木板与黄铜接缝清晰分明
const FACE_SHADE = [0.92, 0.95, 1.10, 0.72, 1.02, 0.78];

function makeBoxGeo([x, y, w, h, z, d, color]: BoxSpec): THREE.BufferGeometry {
  const g = UNIT_BOX.clone();
  g.scale(Math.max(0.01, w), Math.max(0.01, h), Math.max(0.01, d));
  g.translate(x, y, z);
  const col = new THREE.Color();
  const rgb = new Float32Array(36 * 3);
  const pbr = new Float32Array(36 * 2);
  const [rough, metal] = inferPbrFromColor(color);
  let ptr = 0;
  let mPtr = 0;
  for (let f = 0; f < 6; f++) {
    col.setHex(color).multiplyScalar(FACE_SHADE[f]);
    for (let v = 0; v < 6; v++) {
      rgb[ptr++] = col.r;
      rgb[ptr++] = col.g;
      rgb[ptr++] = col.b;
      pbr[mPtr++] = rough;
      pbr[mPtr++] = metal;
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  g.setAttribute('aPbr', new THREE.BufferAttribute(pbr, 2));
  return g;
}

function makeOctGeo(s: OctSpec): THREE.BufferGeometry {
  const r0 = (s.rBack ?? s.rFront) / Math.cos(Math.PI / 8);
  const r1 = s.rFront / Math.cos(Math.PI / 8);
  const raw = new THREE.CylinderGeometry(r1, r0, Math.max(0.01, s.depth), 8, 1, false, Math.PI / 8);
  raw.rotateX(Math.PI / 2);
  raw.translate(s.x ?? 0, s.y ?? 0, s.z);
  const g = raw.toNonIndexed();
  raw.dispose();
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  const nAttr = g.getAttribute('normal');
  const count = nAttr.count;
  const rgb = new Float32Array(count * 3);
  const pbr = new Float32Array(count * 2);
  const [rough, metal] = inferPbrFromColor(s.color);
  const col = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const ny = nAttr.getY(i);
    const nz = nAttr.getZ(i);
    const shade = 0.92 + 0.14 * Math.max(0, ny) + 0.06 * Math.max(0, nz) - 0.16 * Math.max(0, -ny);
    col.setHex(s.color).multiplyScalar(shade);
    rgb[i * 3] = col.r;
    rgb[i * 3 + 1] = col.g;
    rgb[i * 3 + 2] = col.b;
    pbr[i * 2] = rough;
    pbr[i * 2 + 1] = metal;
  }
  g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  g.setAttribute('aPbr', new THREE.BufferAttribute(pbr, 2));
  return g;
}

/** 将正交块体与可选八角棱台合并为单个带真实法线吃光的 3D 网格（1 次 Draw Call） */
export function buildBlocks(boxes: BoxSpec[], octs: OctSpec[] = []): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [];
  for (const b of boxes) parts.push(makeBoxGeo(b));
  for (const o of octs) parts.push(makeOctGeo(o));
  if (parts.length === 0) {
    const empty = new THREE.Mesh(UNIT_BOX, UI_LAMBERT);
    empty.visible = false;
    return empty;
  }
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  const mesh = new THREE.Mesh(merged, UI_LAMBERT);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

/** 将多个高亮灯块合并为单个发光网格（仅占 1 次 Draw Call，适合发光取景框、双色液柱等） */
export function buildLampBlocks(boxes: BoxSpec[], gain = 1.55): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [];
  const col = new THREE.Color();
  for (const [x, y, w, h, z, d, color] of boxes) {
    const g = UNIT_BOX.clone();
    g.scale(Math.max(0.01, w), Math.max(0.01, h), Math.max(0.01, d));
    g.translate(x, y, z);
    const rgb = new Float32Array(36 * 3);
    col.setHex(color).multiplyScalar(gain);
    for (let i = 0; i < 36; i++) {
      rgb[i * 3] = col.r;
      rgb[i * 3 + 1] = col.g;
      rgb[i * 3 + 2] = col.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    parts.push(g);
  }
  if (parts.length === 0) {
    const empty = new THREE.Mesh(UNIT_BOX, UI_LAMP_VC);
    empty.visible = false;
    return empty;
  }
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  const mesh = new THREE.Mesh(merged, UI_LAMP_VC);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

/** 创建单个动态可缩放/变色的正交块构件（共享几何体） */
export function solidPart(color: number, w = 1, h = 1, d = 1): THREE.Mesh {
  const m = new THREE.Mesh(UNIT_BOX, matSolid(color));
  m.scale.set(w, h, d);
  m.castShadow = false;
  m.receiveShadow = false;
  return m;
}

/** 创建单个高亮发光灯块（共享几何体，用于液柱、蓄力段、风力灯） */
export function lampPart(color: number, gain = 1.65, w = 1, h = 1, d = 1): THREE.Mesh {
  const m = new THREE.Mesh(UNIT_BOX, matLamp(color, gain));
  m.scale.set(w, h, d);
  m.castShadow = false;
  m.receiveShadow = false;
  return m;
}

/** 四角立体 L 形黄铜包角 + 侧折护片 + 亮黄铜方头铆钉 */
export function brassCornerBlocks(
  w: number,
  h: number,
  zFront: number,
  sideDepth = 8,
  arm = 11,
  thick = 3,
): BoxSpec[] {
  const out: BoxSpec[] = [];
  const hw = w / 2;
  const hh = h / 2;
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      // 正面 L 形水平臂与垂直臂
      out.push([sx * (hw - arm / 2 + 0.8), sy * (hh - thick / 2 + 0.8), arm, thick, zFront + 1.2, 2.6, BRASS]);
      out.push([sx * (hw - thick / 2 + 0.8), sy * (hh - arm / 2 + 0.8), thick, arm, zFront + 1.2, 2.6, BRASS]);
      // 往箱体侧面折入的包角侧翼（控件侧倾时清晰露出黄铜包边厚度！）
      out.push([sx * (hw + 0.7), sy * (hh - arm * 0.45), 1.8, arm * 0.9, zFront - sideDepth * 0.42, sideDepth, BRASS_DARK]);
      out.push([sx * (hw - arm * 0.45), sy * (hh + 0.7), arm * 0.9, 1.8, zFront - sideDepth * 0.42, sideDepth, BRASS_DARK]);
      // 亮黄铜凸起方铆钉帽
      out.push([sx * (hw - thick * 0.9), sy * (hh - thick * 0.9), 2.8, 2.8, zFront + 2.8, 2.0, BRASS_BRIGHT]);
    }
  }
  return out;
}

/** 立体军火木箱框体（深胡桃厚底箱 + 侧壁加强木筋 + 暖松木板条 + 亮木棱 + 黄铜包角铆钉） */
export function crateBoxBlocks(
  w: number,
  h: number,
  depth = 16,
  opts: {
    slats?: number;
    frameW?: number;
    innerCol?: number;
    brassCorners?: boolean;
    cornerArm?: number;
    sideCleats?: boolean;
  } = {},
): BoxSpec[] {
  const slats = opts.slats ?? 4;
  const fw = opts.frameW ?? 5.5;
  const corners = opts.brassCorners ?? true;
  const cleats = opts.sideCleats ?? true;
  const out: BoxSpec[] = [];

  // 1. 厚实深胡桃背箱主体（z 从 -depth 延伸到 0，侧倾时展现饱满厚度）
  out.push([0, 0, w - 2, h - 2, -depth * 0.5, depth, WALNUT]);
  // 背板暗衬底，垫在板条缝隙后方
  out.push([0, 0, w - fw * 1.6, h - fw * 1.6, -0.6, 2.2, opts.innerCol ?? WALNUT_DEEP]);

  // 2. 侧壁横向/纵向木加强筋（在屏幕左右与底部透视偏转时，侧面具有真实木箱凹凸结构）
  if (cleats && depth >= 10) {
    const ribD = Math.max(4, depth * 0.68);
    out.push([-w / 2 - 0.8, 0, 2.2, h - 6, -depth * 0.48, ribD, PINE_MID]);
    out.push([w / 2 + 0.8, 0, 2.2, h - 6, -depth * 0.48, ribD, PINE_MID]);
    out.push([0, -h / 2 - 0.8, w - 6, 2.2, -depth * 0.48, ribD, PINE_MID]);
    out.push([0, h / 2 + 0.8, w - 6, 2.2, -depth * 0.48, ribD, PINE_WARM]);
  }

  // 3. 箱面水平暖松木宽板条（横平竖直整块木板，交替微色阶，无噪点）
  if (slats > 0) {
    const innerW = w - fw * 2;
    const innerH = h - fw * 2;
    const gap = 1.4;
    const slatH = Math.max(2, (innerH - gap * (slats - 1)) / slats);
    for (let i = 0; i < slats; i++) {
      const sy = -innerH / 2 + slatH / 2 + i * (slatH + gap);
      out.push([0, sy, innerW, slatH, 0.8, 2.2, i % 2 === 0 ? PINE_WARM : PINE_MID]);
    }
  }

  // 4. 四周凸起暖松木厚外框与内沿亮木棱
  out.push([0, h / 2 - fw / 2, w, fw, 1.5, 4.2, PINE_WARM]);
  out.push([0, -h / 2 + fw / 2, w, fw, 1.5, 4.2, PINE_MID]);
  out.push([-w / 2 + fw / 2, 0, fw, h - fw * 2, 1.5, 4.2, PINE_MID]);
  out.push([w / 2 - fw / 2, 0, fw, h - fw * 2, 1.5, 4.2, PINE_WARM]);
  // 顶部亮木倒角棱
  out.push([0, h / 2 - fw + 0.8, w - fw * 2, 1.4, 3.2, 1.6, WOOD_EDGE]);

  // 5. 四角立体黄铜包角与铆钉
  if (corners) {
    out.push(...brassCornerBlocks(w, h, 2.6, Math.min(depth * 0.65, 10), opts.cornerArm ?? Math.min(13, Math.min(w, h) * 0.24), 3.2));
  }
  return out;
}

/** 单发立体黄铜弹壳构件（底缘凸环 + 黄铜筒身 + 收口肩 + 赤铜弹头），用于装饰或弹药指示 */
export function brassShellBlocks(x: number, y: number, z: number, h = 12, w = 4.4): BoxSpec[] {
  const rimH = h * 0.16;
  const bodyH = h * 0.54;
  const tipH = h * 0.30;
  const y0 = y - h / 2;
  return [
    [x, y0 + rimH / 2, w * 1.18, rimH, z, w * 1.18, BRASS_DARK],
    [x, y0 + rimH + bodyH / 2, w, bodyH, z, w, BRASS],
    [x - w * 0.18, y0 + rimH + bodyH / 2, w * 0.28, bodyH * 0.9, z + w * 0.42, w * 0.25, BRASS_BRIGHT],
    [x, y0 + rimH + bodyH + tipH / 2, w * 0.72, tipH, z, w * 0.72, COPPER_TIP],
  ];
}

/** 创建挂载到 UiLayer 的 3D 控件根组（默认保留真实屏幕透视偏转，绝不滥设 noTilt！） */
export function uiGroup(L: UiLayer, opts: { noTilt?: boolean } = {}): THREE.Group {
  const g = new THREE.Group();
  if (opts.noTilt) g.userData.noTilt = true;
  L.scene.add(g);
  return g;
}

/** 将 3D 控件挂载到屏幕 CSS 像素坐标 (x, y) 与深度 z，并按像素比例缩放 */
export function mount(L: UiLayer, root: THREE.Group, x: number, y: number, scale: number, z = 0): void {
  L.at(x, y, z, root.position);
  root.scale.setScalar(L.px(scale, z));
}

/** 绘制清晰像素文字标签（默认使用 16 号长坂点宋像素字，整数物理像素倍 + 深胡桃描边，零模糊） */
export function label(
  L: UiLayer,
  key: string,
  spec: TextSpec & { pixScale?: number },
): void {
  const { pixScale, ...rest } = spec;
  const out: TextSpec = {
    color: TXT_CREAM,
    outline: TXT_OUTLINE,
    ...rest,
  };
  if (out.cell == null && out.bodyPx == null && out.pix == null) {
    const mul = pixScale ?? 1;
    out.pix = Math.max(1, Math.floor(mul * L.dpr + 0.25));
  } else if (pixScale != null) {
    out.pix = Math.max(1, Math.floor(pixScale * L.dpr + 0.25));
  }
  L.text.set(key, out);
}

/** 安全释放 UI 3D 对象及其非共享几何体与材质 */
export function disposeUi(obj: THREE.Object3D | null | undefined): void {
  if (!obj) return;
  obj.removeFromParent();
  obj.traverse(node => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.geometry && !mesh.geometry.userData?.shared) {
      mesh.geometry.dispose();
    }
    const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const mat of mats) {
      if (!mat || mat.userData?.shared) continue;
      const anyMat = mat as unknown as Record<string, unknown>;
      if (anyMat.map && (anyMat.map as THREE.Texture).isTexture) {
        (anyMat.map as THREE.Texture).dispose();
      }
      mat.dispose();
    }
  });
}
