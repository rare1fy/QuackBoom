// 《嘎嘎乱炸》Blender 5.2 逃离鸭科夫风格 3D 角色与 14 武器量化二进制模型包（DKV1）加载与几何缓存层
// - Web 单文件包：通过 Vite 插件内联 base64，首帧零异步闪烁同步解码
// - 微信小游戏包：externalize 至 `assets/duckov_pack.bin`，不占 4MB 主包 JS 配额，经 `duckovModelsReady` 启动前加载完成
import * as THREE from 'three';
import duckovPackSrc from '../../assets/models/duckov_pack.bin';
import { fitBirdFace } from './birdGeometry';

export interface DuckovSpineMeta {
  y0: number;
  y1: number;
  yHead: number;
  zHead: number;
  isGoose: boolean;
}

export interface DuckovPartGeo {
  pivot: [number, number, number];
  geo: THREE.BufferGeometry;
  spineMeta?: DuckovSpineMeta;
  /** 仅 CPU 使用，按完整连通岛选出近景需要细分的大曲面。 */
  detailMask?: Uint8Array;
}

export type DuckovModelParts = Record<string, DuckovPartGeo>;

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * 为每个 char:* 角色的共享几何体一次性标注 GPU 弹性骨骼语义属性（0 额外字节、0 额外 Draw Call）：
 * - aRigInfo = [partCode, tSpine 或眼睛半高, wTail, sideSign]
 *     partCode: 0 = 躯干/长颈/颅穹/尾羽, 1 = 左脚蹼(+X), 2 = 右脚蹼(-X), 3 = 刚性挂件, 4 = 左眼, 5 = 右眼
 * - aPartPivot = 脚踝枢轴 / 眼球中心（供 Vertex Shader 精准旋转迈步、眨眼与眯眼！）
 */
function annotateCharacterRigAttrs(parts: DuckovModelParts): void {
  const belly = parts.belly;
  const head = parts.head;
  if (!belly || !head) return;

  const yHead = head.pivot[1] - belly.pivot[1];
  const zHead = head.pivot[2] - belly.pivot[2];
  const isGoose = yHead > 0.48;
  const y0 = isGoose ? 0.21 : 0.155;
  // 下巴已收至胸颈上方，整张脸在颈部动作中与眼睛、喙保持相同变形。
  const y1 = isGoose ? yHead - 0.10 : 0.253;
  belly.spineMeta = { y0, y1, yHead, zHead, isGoose };

  const buildComps = (geo: THREE.BufferGeometry) => {
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const col = geo.getAttribute('color') as THREE.BufferAttribute;
    const idx = geo.getIndex();
    const vc = pos.count;
    const parent = new Int32Array(vc);
    for (let i = 0; i < vc; i++) parent[i] = i;
    const find = (x: number) => {
      while (parent[x] !== x) {
        parent[x] = parent[parent[x]];
        x = parent[x];
      }
      return x;
    };
    const union = (a: number, b: number) => {
      const ra = find(a);
      const rb = find(b);
      if (ra !== rb) parent[ra] = rb;
    };
    if (idx) {
      const arr = idx.array;
      for (let i = 0; i < arr.length; i += 3) {
        union(arr[i], arr[i + 1]);
        union(arr[i + 1], arr[i + 2]);
      }
    }
    const stats = new Map<
      number,
      {
        n: number;
        sumX: number;
        sumY: number;
        sumZ: number;
        minY: number;
        maxY: number;
        sumR: number;
        sumG: number;
        sumB: number;
      }
    >();
    const roots = new Int32Array(vc);
    for (let i = 0; i < vc; i++) {
      const r = find(i);
      roots[i] = r;
      let st = stats.get(r);
      if (!st) {
        st = { n: 0, sumX: 0, sumY: 0, sumZ: 0, minY: 9, maxY: -9, sumR: 0, sumG: 0, sumB: 0 };
        stats.set(r, st);
      }
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      st.n++;
      st.sumX += x;
      st.sumY += y;
      st.sumZ += z;
      if (y < st.minY) st.minY = y;
      if (y > st.maxY) st.maxY = y;
      st.sumR += col.getX(i);
      st.sumG += col.getY(i);
      st.sumB += col.getZ(i);
    }
    return { pos, vc, roots, stats };
  };

  // 1) belly: 检测左右独立脚蹼岛 + 计算连续脊柱权重 tSpine 与尾羽摆动权重 wTail
  {
    const { pos, vc, roots, stats } = buildComps(belly.geo);
    const footRole = new Map<number, { code: number; px: number; py: number; pz: number }>();
    let bodyRoot = -1;
    let bodyHeight = 0.28;
    for (const [r, st] of stats) {
      // 主体从腹底连至头顶。双层披风可能比羽毛网格更密，不能按顶点数选。
      if (st.maxY - st.minY > bodyHeight) {
        bodyHeight = st.maxY - st.minY;
        bodyRoot = r;
      }
      const cx = st.sumX / st.n;
      const avgR = st.sumR / st.n;
      const avgB = st.sumB / st.n;
      // 独立橙色鸭/鹅蹼岛：底部着地、左右对称偏移、高度低于肚腩下沿
      if (st.minY < -0.095 && st.maxY < 0 && Math.abs(cx) > 0.045 && st.n < 320 && avgR > avgB * 2.0) {
        footRole.set(r, {
          code: cx > 0 ? 1 : 2,
          px: cx,
          py: st.maxY - 0.012,
          pz: 0.004,
        });
      }
    }
    const rigInfo = new Float32Array(vc * 4);
    const partPiv = new Float32Array(vc * 3);
    const spanY = Math.max(0.05, y1 - y0);
    const detailMask = belly.detailMask = new Uint8Array(vc);
    for (let i = 0; i < vc; i++) {
      const f = footRole.get(roots[i]);
      // 保留主体和大面积衣料的细分。腰带和小挂饰不动。
      const island = stats.get(roots[i])!;
      if (f || roots[i] === bodyRoot || island.maxY - island.minY > 0.28) detailMask[i] = 1;
      if (f) {
        rigInfo[i * 4] = f.code;
        rigInfo[i * 4 + 1] = 0;
        rigInfo[i * 4 + 2] = 0;
        rigInfo[i * 4 + 3] = f.code === 1 ? 1 : -1;
        partPiv[i * 3] = f.px;
        partPiv[i * 3 + 1] = f.py;
        partPiv[i * 3 + 2] = f.pz;
      } else {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        // 仅对主躯干连通分量后翘尾羽施加 wTail，腰带/带扣/披风等独立装饰环绝不拉扯变形！
        const isMainBody = roots[i] === bodyRoot;
        const wTail =
          isMainBody && y > -0.02 && y < (isGoose ? 0.28 : 0.22) && Math.abs(x) < 0.16
            ? smoothstep01(-0.228, -0.345, z) * smoothstep01(0.16, 0.08, Math.abs(x))
            : 0;
        const tSpine = wTail > 0.05 ? 0 : Math.max(0, Math.min(1, (y - y0) / spanY));
        rigInfo[i * 4] = 0;
        rigInfo[i * 4 + 1] = tSpine;
        rigInfo[i * 4 + 2] = wTail;
        rigInfo[i * 4 + 3] = isGoose ? 1 : 0;
        partPiv[i * 3] = 0;
        partPiv[i * 3 + 1] = yHead;
        partPiv[i * 3 + 2] = zHead;
      }
    }
    belly.geo.setAttribute('aRigInfo', new THREE.BufferAttribute(rigInfo, 4));
    belly.geo.setAttribute('aPartPivot', new THREE.BufferAttribute(partPiv, 3));
  }

  // 2) head: 检测左右独立极简黑豆眼岛（实现真实眨眼、开心眯眼与怒目瞪眼！）
  {
    const { vc, roots, stats } = buildComps(head.geo);
    const eyeRole = new Map<number, { code: number; px: number; py: number; pz: number }>();
    for (const [r, st] of stats) {
      const cx = st.sumX / st.n;
      const cy = st.sumY / st.n;
      const cz = st.sumZ / st.n;
      const avgR = st.sumR / st.n;
      const avgG = st.sumG / st.n;
      const avgB = st.sumB / st.n;
      if (avgR < 0.025 && avgG < 0.025 && avgB < 0.025 && cz > 0.06 && Math.abs(cx) > 0.03 && st.n >= 60 && st.n < 220) {
        eyeRole.set(r, { code: cx > 0 ? 4 : 5, px: cx, py: cy, pz: cz });
      }
    }
    const rigInfo = new Float32Array(vc * 4);
    const partPiv = new Float32Array(vc * 3);
    const detailMask = head.detailMask = new Uint8Array(vc);
    for (let i = 0; i < vc; i++) {
      const e = eyeRole.get(roots[i]);
      // 军盔和大檐帽的壳体都高于头心且跨越 0.16 m，排除帽带、徽章、眼镜等配件。
      const island = stats.get(roots[i])!;
      if (island.maxY - island.minY > 0.16 && island.sumY / island.n > 0.10) detailMask[i] = 1;
      if (e) {
        rigInfo[i * 4] = e.code;
        // 每侧独立量取小黑眼半高，扫视和笑眼弧度按模型尺寸同步缩放。
        rigInfo[i * 4 + 1] = (island.maxY - island.minY) * 0.5;
        rigInfo[i * 4 + 2] = 0;
        rigInfo[i * 4 + 3] = e.code === 4 ? 1 : -1;
        partPiv[i * 3] = e.px;
        partPiv[i * 3 + 1] = e.py;
        partPiv[i * 3 + 2] = e.pz;
      } else {
        rigInfo[i * 4] = 3;
      }
    }
    head.geo.setAttribute('aRigInfo', new THREE.BufferAttribute(rigInfo, 4));
    head.geo.setAttribute('aPartPivot', new THREE.BufferAttribute(partPiv, 3));
    fitBirdFace(parts);
  }

  // 3) 其余刚性骨骼部位（wingL / wingR / jaw / bandTail / neck）补齐默认属性（partCode = 3）
  for (const [pName, part] of Object.entries(parts)) {
    if (pName === 'belly' || pName === 'head') continue;
    const vc = part.geo.getAttribute('position').count;
    const rigInfo = new Float32Array(vc * 4);
    for (let i = 0; i < vc; i++) rigInfo[i * 4] = 3;
    part.geo.setAttribute('aRigInfo', new THREE.BufferAttribute(rigInfo, 4));
    part.geo.setAttribute('aPartPivot', new THREE.BufferAttribute(new Float32Array(vc * 3), 3));
  }
}

const SRGB_LUT = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const v = i / 255;
  SRGB_LUT[i] = v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

const modelCache = new Map<string, DuckovModelParts>();
let decoded = false;

function decodeBase64(b64: string): Uint8Array {
  if (typeof atob === 'function') {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  // Node.js fallback (Vitest)
  const buf = (globalThis as any).Buffer?.from(b64, 'base64');
  if (buf) return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  return new Uint8Array(0);
}

export function parseDkv1Bytes(bytes: Uint8Array): void {
  if (decoded || bytes.byteLength < 6) return;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  const hasAo = magic === 'DKV2';
  if (magic !== 'DKV1' && magic !== 'DKV2') {
    throw new Error(`[duckovModels] Invalid DKV magic: ${magic}`);
  }
  const textDec = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8') : null;
  const readStr = (off: number, len: number): string => {
    const sub = bytes.subarray(off, off + len);
    if (textDec) return textDec.decode(sub);
    let s = '';
    for (let i = 0; i < len; i++) s += String.fromCharCode(sub[i]);
    return s;
  };

  let ptr = 4;
  const modelCount = view.getUint16(ptr, true);
  ptr += 2;

  for (let m = 0; m < modelCount; m++) {
    const nameLen = view.getUint8(ptr++);
    const modelName = readStr(ptr, nameLen);
    ptr += nameLen;
    const partCount = view.getUint8(ptr++);
    const parts: DuckovModelParts = {};

    for (let p = 0; p < partCount; p++) {
      const pNameLen = view.getUint8(ptr++);
      const partName = readStr(ptr, pNameLen);
      ptr += pNameLen;

      const pivX = view.getFloat32(ptr, true);
      const pivY = view.getFloat32(ptr + 4, true);
      const pivZ = view.getFloat32(ptr + 8, true);
      ptr += 12;

      const minX = view.getFloat32(ptr, true);
      const minY = view.getFloat32(ptr + 4, true);
      const minZ = view.getFloat32(ptr + 8, true);
      ptr += 12;

      const maxX = view.getFloat32(ptr, true);
      const maxY = view.getFloat32(ptr + 4, true);
      const maxZ = view.getFloat32(ptr + 8, true);
      ptr += 12;

      const vertCount = view.getUint32(ptr, true);
      const triCount = view.getUint32(ptr + 4, true);
      ptr += 8;

      const posArr = new Float32Array(vertCount * 3);
      const sx = (maxX - minX) * 0.5;
      const sy = (maxY - minY) * 0.5;
      const sz = (maxZ - minZ) * 0.5;
      const cx = (maxX + minX) * 0.5;
      const cy = (maxY + minY) * 0.5;
      const cz = (maxZ + minZ) * 0.5;
      const inv16 = 1 / 32767;
      for (let i = 0; i < vertCount; i++) {
        posArr[i * 3] = cx + view.getInt16(ptr, true) * inv16 * sx;
        posArr[i * 3 + 1] = cy + view.getInt16(ptr + 2, true) * inv16 * sy;
        posArr[i * 3 + 2] = cz + view.getInt16(ptr + 4, true) * inv16 * sz;
        ptr += 6;
      }

      const nrmArr = new Float32Array(vertCount * 3);
      for (let i = 0; i < vertCount; i++) {
        const nx = view.getInt8(ptr) / 127;
        const ny = view.getInt8(ptr + 1) / 127;
        const nz = view.getInt8(ptr + 2) / 127;
        const len = Math.hypot(nx, ny, nz) || 1;
        nrmArr[i * 3] = nx / len;
        nrmArr[i * 3 + 1] = ny / len;
        nrmArr[i * 3 + 2] = nz / len;
        ptr += 3;
      }

      const colArr = new Float32Array(vertCount * 3);
      for (let i = 0; i < vertCount; i++) {
        colArr[i * 3] = SRGB_LUT[bytes[ptr]];
        colArr[i * 3 + 1] = SRGB_LUT[bytes[ptr + 1]];
        colArr[i * 3 + 2] = SRGB_LUT[bytes[ptr + 2]];
        ptr += 3;
      }

      const pbrArr = new Float32Array(vertCount * 2);
      for (let i = 0; i < vertCount; i++) {
        pbrArr[i * 2] = bytes[ptr] / 255;
        pbrArr[i * 2 + 1] = bytes[ptr + 1] / 255;
        ptr += 2;
      }

      const aoArr = new Float32Array(vertCount);
      if (hasAo) {
        for (let i = 0; i < vertCount; i++) {
          aoArr[i] = bytes[ptr++] / 255;
        }
      } else {
        aoArr.fill(1.0);
      }

      const idxArr = new Uint16Array(triCount * 3);
      for (let i = 0; i < triCount * 3; i++) {
        idxArr[i] = view.getUint16(ptr, true);
        ptr += 2;
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nrmArr, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
      geo.setAttribute('aPbr', new THREE.BufferAttribute(pbrArr, 2));
      geo.setAttribute('aAo', new THREE.BufferAttribute(aoArr, 1));
      geo.setIndex(new THREE.BufferAttribute(idxArr, 1));
      geo.userData.shared = true;
      geo.computeBoundingBox();
      geo.computeBoundingSphere();

      parts[partName] = { pivot: [pivX, pivY, pivZ], geo };
    }
    if (modelName.startsWith('char:')) {
      annotateCharacterRigAttrs(parts);
    }
    modelCache.set(modelName, parts);
  }
  decoded = true;
}

function initDuckovModels(): Promise<void> {
  if (!duckovPackSrc) return Promise.resolve();
  // WeChat Mini-Game externalized asset path (`assets/duckov_pack.bin`)
  if (duckovPackSrc.startsWith('assets/') || duckovPackSrc.endsWith('.bin')) {
    if (typeof fetch !== 'function') return Promise.resolve();
    return fetch(duckovPackSrc)
      .then(r => r.arrayBuffer())
      .then(ab => parseDkv1Bytes(new Uint8Array(ab)))
      .catch(err => {
        console.warn('[duckovModels] Failed to fetch pack:', err);
      });
  }
  // Web single-file inline base64: decode synchronously!
  try {
    parseDkv1Bytes(decodeBase64(duckovPackSrc));
  } catch (err) {
    console.warn('[duckovModels] Failed to decode inline pack:', err);
  }
  return Promise.resolve();
}

export const duckovModelsReady: Promise<void> = initDuckovModels();

const MODEL_ALIASES: Record<string, string> = {
  'proj:dynamite': 'weap:dynamite',
  'proj:sheep': 'weap:sheep',
};

export function hasDuckovModel(id: string): boolean {
  const realId = MODEL_ALIASES[id] ?? id;
  return modelCache.has(realId);
}

export function getDuckovModel(id: string): DuckovModelParts | null {
  const realId = MODEL_ALIASES[id] ?? id;
  return modelCache.get(realId) ?? null;
}
