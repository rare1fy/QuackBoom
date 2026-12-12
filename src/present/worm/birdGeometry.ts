import * as THREE from 'three';
import type { DuckovModelParts, DuckovPartGeo } from './duckovModels';

// 在原始网格上沿局部深度轴求截面。即使展示网格细分或画质切换，挂点也不变。
function depthSection(geo: THREE.BufferGeometry, x: number, y: number): [number, number] {
  const vertices = geo.attributes.position;
  const index = geo.index!.array;
  const ray = new THREE.Ray(new THREE.Vector3(x, y, 2), new THREE.Vector3(0, 0, -1));
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), hit = new THREE.Vector3();
  let back = Infinity, front = -Infinity;
  for (let i = 0; i < index.length; i += 3) {
    a.fromBufferAttribute(vertices, index[i]);
    b.fromBufferAttribute(vertices, index[i + 1]);
    c.fromBufferAttribute(vertices, index[i + 2]);
    if (!ray.intersectTriangle(a, b, c, false, hit)) continue;
    back = Math.min(back, hit.z);
    front = Math.max(front, hit.z);
  }
  return [back, front];
}

const wingMounts = new WeakMap<THREE.BufferGeometry, THREE.Vector3>();

/** 翼尖略向内收，在翅长约七成处握持，接触点埋入前缘约三分之一厚度。 */
export function wingMount(wing: DuckovPartGeo): THREE.Vector3 {
  const { geo } = wing;
  const cached = wingMounts.get(geo);
  if (cached) return cached;
  const { min, max } = geo.boundingBox!;
  const side = Math.sign(wing.pivot[0]);
  const x = (side > 0 ? max.x : min.x) - side * 0.039;
  const y = min.y * 0.72;
  const [back, front] = depthSection(geo, x, y);
  const mount = back < front
    ? new THREE.Vector3(x, y, THREE.MathUtils.lerp(back, front, 0.68))
    : geo.boundingBox!.getCenter(new THREE.Vector3());
  wingMounts.set(geo, mount);
  return mount;
}

/** 先消除自然下垂时的后掠角，再让各角色围绕同一个前伸方向表演。 */
export function heldWingPitch(mount: THREE.Vector3, roll: number, drop: number): number {
  const down = -mount.y * Math.cos(roll) - mount.x * Math.sin(roll);
  return Math.atan2(mount.z, down) - Math.PI / 2 + drop;
}

const backMounts = new WeakMap<THREE.BufferGeometry, THREE.Vector3>();

/** 从两侧肩胛取后背截面，避开中线的尾羽，披风和外套厚度也计入。 */
export function backMount(parts: DuckovModelParts): THREE.Vector3 {
  const { belly, wingL } = parts;
  const cached = backMounts.get(belly.geo);
  if (cached) return cached;
  const height = wingL ? wingL.pivot[1] - belly.pivot[1] - 0.048 : 0.14;
  const x = THREE.MathUtils.clamp(Math.abs(wingL?.pivot[0] ?? 0.14) * 0.72, 0.098, 0.13);
  const rear = Math.min(depthSection(belly.geo, x, height)[0], depthSection(belly.geo, -x, height)[0]);
  const mount = new THREE.Vector3(0, height, Number.isFinite(rear) ? rear - 0.065 : -0.22);
  backMounts.set(belly.geo, mount);
  return mount;
}

/** 颅穹在 belly 里，黑豆眼在 head 里。只在解包时沿 -Z 采样脸部，所有坐标以角色原点为基准。 */
export function fitBirdFace({ belly, head }: DuckovModelParts): void {
  const idx = belly.geo.index?.array;
  if (!idx) return;
  const { position, normal } = belly.geo.attributes;
  const origin = new THREE.Vector3(...belly.pivot);
  const ray = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, 0, -1));
  const tri = new THREE.Triangle();
  const hit = new THREE.Vector3();
  const bary = new THREE.Vector3();
  const v = new THREE.Vector3();
  const forehead = (x: number, y: number) => {
    ray.origin.set(x, y, 1).sub(origin);
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i], b = idx[i + 1], c = idx[i + 2];
      const py = ray.origin.y;
      if (position.getY(a) < py && position.getY(b) < py && position.getY(c) < py) continue;
      tri.a.fromBufferAttribute(position, a);
      tri.b.fromBufferAttribute(position, b);
      tri.c.fromBufferAttribute(position, c);
      if (!ray.intersectTriangle(tri.a, tri.b, tri.c, true, hit)) continue;
      tri.getBarycoord(hit, bary);
      const n = new THREE.Vector3().fromBufferAttribute(normal, a).multiplyScalar(bary.x)
        .addScaledVector(v.fromBufferAttribute(normal, b), bary.y)
        .addScaledVector(v.fromBufferAttribute(normal, c), bary.z).normalize();
      return { z: hit.z + origin.z, normal: n };
    }
  };

  const { position: pos, normal: nrm, aRigInfo, aPartPivot } = head.geo.attributes;
  for (const role of [4, 5]) {
    const pivot = new THREE.Vector3();
    const rotation = new THREE.Quaternion();
    let shiftZ = 0;
    let fitted = false;
    for (let i = 0; i < pos.count; i++) {
      if (aRigInfo.getX(i) !== role) continue;
      if (!fitted) {
        pivot.fromBufferAttribute(aPartPivot, i);
        const surface = forehead(pivot.x + head.pivot[0], pivot.y + head.pivot[1]);
        if (!surface) break;
        // 抵消雕塑时的眼球外转角，再按每一侧脸颊的实际切面校准朝向。
        rotation.setFromUnitVectors(new THREE.Vector3(0, 0, 1), surface.normal)
          .multiply(new THREE.Quaternion().setFromAxisAngle(
            new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(-24) * aRigInfo.getW(i),
          ));
        shiftZ = surface.z + 0.003 - head.pivot[2] - pivot.z;
        fitted = true;
      }
      v.fromBufferAttribute(pos, i).sub(pivot).applyQuaternion(rotation).add(pivot);
      pos.setXYZ(i, v.x, v.y, v.z + shiftZ);
      v.fromBufferAttribute(nrm, i).applyQuaternion(rotation);
      nrm.setXYZ(i, v.x, v.y, v.z);
      aPartPivot.setZ(i, pivot.z + shiftZ);
    }
  }
  head.geo.computeBoundingBox();
  head.geo.computeBoundingSphere();
}

// DKV2 的上喙和下喙各自使用一种独立的纯色材质，不能把同一网格里的帽饰、眼球和舌头一起细分。
const billTop = new THREE.Color(0xf48622);
const billBottom = new THREE.Color(0xe27216);
const detailCache = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();

/** 仅对近景展示用的完整连通岛做一级 PN 曲面细分。按原始顶点索引共享边，保留硬边和材质缝。 */
export function showcaseGeometry(part: string, { geo: source, detailMask }: DuckovPartGeo): THREE.BufferGeometry {
  const cached = detailCache.get(source);
  if (cached) return cached;
  const idx = source.index?.array;
  if (!idx) return source;
  const { position, normal, color } = source.attributes;
  const count = position.count;
  let selected: (i: number) => boolean;
  if (part === 'wingL' || part === 'wingR') {
    selected = () => true;
  } else if (part === 'belly') {
    selected = i => detailMask?.[i] === 1;
  } else if (part === 'head' || part === 'jaw') {
    const bill = part === 'head' ? billTop : billBottom;
    selected = i => detailMask?.[i] === 1 ||
      Math.abs(color.getX(i) - bill.r) + Math.abs(color.getY(i) - bill.g) + Math.abs(color.getZ(i) - bill.b) < 0.001;
  } else return source;

  const edgeIds = new Map<number, number>();
  const edges: number[] = [];
  const triangles: number[] = [];
  const p = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3();
  const limits: number[] = [];
  const split = (a: number, b: number, c: number) => {
    const key = Math.min(a, b) * count + Math.max(a, b);
    let mid = edgeIds.get(key);
    if (mid === undefined) {
      mid = count + edgeIds.size;
      edgeIds.set(key, mid);
      edges.push(a, b);
    }
    // 以相邻两面更小的高限制曲率，避免盔顶汇聚的极窄三角形翻面。
    p.fromBufferAttribute(position, a);
    u.fromBufferAttribute(position, b).sub(p);
    v.fromBufferAttribute(position, c).sub(p);
    const len = Math.max(1e-6, u.length());
    const altitude = u.cross(v).length() / len;
    limits[mid] = Math.min(limits[mid] ?? 0.004, len * 0.10, altitude * 0.15);
    return mid;
  };
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i], b = idx[i + 1], c = idx[i + 2];
    if (selected(a) && selected(b) && selected(c)) {
      const ab = split(a, b, c), bc = split(b, c, a), ca = split(c, a, b);
      triangles.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
    } else triangles.push(a, b, c);
  }
  if (!edgeIds.size) return source;
  const result = new THREE.BufferGeometry();
  for (const [name, attr] of Object.entries(source.attributes)) {
    const stride = attr.itemSize;
    const data = new Float32Array((count + edgeIds.size) * stride);
    data.set(attr.array);
    let offset = count * stride;
    for (let j = 0; j < edges.length; j += 2) {
      const a = edges[j] * stride, b = edges[j + 1] * stride;
      for (let k = 0; k < stride; k++) data[offset++] = (data[a + k] + data[b + k]) * 0.5;
    }
    result.setAttribute(name, new THREE.BufferAttribute(data, stride));
  }

  const d = new THREE.Vector3(), na = new THREE.Vector3(), nb = new THREE.Vector3();
  const delta = new THREE.Vector3(), mid = new THREE.Vector3();
  const dst = result.attributes.position;
  for (let j = 0; j < edges.length; j += 2) {
    const a = edges[j], b = edges[j + 1], i = count + j / 2;
    na.fromBufferAttribute(normal, a);
    nb.fromBufferAttribute(normal, b);
    if (na.dot(nb) < 0.5) continue;
    d.fromBufferAttribute(position, b).sub(mid.fromBufferAttribute(position, a));
    // 三次 Bézier 边在 t=1/2 的偏移，限制细长三角形的过冲，脚蹼不能穿过地板。
    delta.copy(nb).multiplyScalar(nb.dot(d)).addScaledVector(na, -na.dot(d))
      .multiplyScalar(0.125).clampLength(0, limits[i]);
    mid.fromBufferAttribute(dst, i).add(delta);
    if (part === 'belly') mid.y = Math.max(mid.y, source.boundingBox!.min.y);
    dst.setXYZ(i, mid.x, mid.y, mid.z);
  }
  result.normalizeNormals();
  result.setIndex(triangles);
  result.computeBoundingBox();
  result.computeBoundingSphere();
  result.userData.shared = true;
  detailCache.set(source, result);
  return result;
}
