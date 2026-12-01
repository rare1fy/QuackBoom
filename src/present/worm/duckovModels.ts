// 《嘎嘎乱炸》Blender 5.2 逃离鸭科夫风格 3D 角色与 14 武器量化二进制模型包（DKV1）加载与几何缓存层
// - Web 单文件包：通过 Vite 插件内联 base64，首帧零异步闪烁同步解码
// - 微信小游戏包：externalize 至 `assets/duckov_pack.bin`，不占 4MB 主包 JS 配额，经 `duckovModelsReady` 启动前加载完成
import * as THREE from 'three';
import duckovPackSrc from '../../assets/models/duckov_pack.bin';

export interface DuckovPartGeo {
  pivot: [number, number, number];
  geo: THREE.BufferGeometry;
}

export type DuckovModelParts = Record<string, DuckovPartGeo>;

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

export function hasDuckovModel(id: string): boolean {
  return modelCache.has(id);
}

export function getDuckovModel(id: string): DuckovModelParts | null {
  return modelCache.get(id) ?? null;
}
