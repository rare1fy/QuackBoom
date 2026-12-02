// The shared 3D world: one scene, the main camera, the renderer, and the per-frame update hooks. Created once at boot (gfx.ts);
// presentation modules import these handles instead of passing them around.
import * as THREE from 'three';
import { makeCanvas } from '../../platform/index';

export const scene = new THREE.Scene();
export const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 400);
export const view = { w: 1, h: 1, dpr: 1 };
export const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const C = (c: THREE.ColorRepresentation) => new THREE.Color(c);
export const WHITE = new THREE.Color(1, 1, 1);
export const TAU = Math.PI * 2;
export const R = (a: number, b: number) => a + Math.random() * (b - a);   // presentation-only randomness (never in rules)
export const RI = (a: number, b: number) => Math.floor(R(a, b + 1));
/** the renderer, once gfx.ts has made it (act-34: transitions precompile the new scene's shaders behind the cover) */
export const GL: { renderer: THREE.WebGLRenderer | null } = { renderer: null };
/** worm-28 性能重构：原先从旧原型遗留的 PAD_N = 18 会把 18 盏 0 亮度假点光源硬编进全游戏每个 PBR 着色器，
 *  且每帧递归 traverseVisible 整棵场景树，导致手机片元着色器暴慢与首次编译卡顿 5s+。
 *  现在全场景动态爆炸闪光仅由 prims.ts 的常驻池持有（手机 1 盏 / 桌面 3 盏），零假灯、零每帧场景树遍历！ */
export function padLights() {
  /* 常驻动态光源由 prims.ts 统一管理，无需填充假点光源 */
}
/** compile every material the scene now holds, so the first frames after a scene swap do not stall on shader compiles */
export function precompile() { padLights(); try { GL.renderer?.compile(scene, camera); } catch (e) { console.warn('[precompile]', e); } }
/** upload a group's meshes to the GPU ahead of its first real frame (act-34): it joins the scene for one render into a tiny
 *  target with culling off, then leaves again (the scene's own picture is untouched; its shadow map is redrawn next frame anyway) */
export function warm(root: THREE.Object3D) {
  const r = GL.renderer; if (!r || root.parent) return;
  const rt = new THREE.WebGLRenderTarget(4, 4), culled: Array<[THREE.Object3D, boolean]> = [];
  root.traverse(o => { culled.push([o, o.frustumCulled]); o.frustumCulled = false; });
  scene.add(root); padLights();
  const prev = r.getRenderTarget();
  try { r.setRenderTarget(rt); r.render(scene, camera); } catch (e) { console.warn('[warm]', e); }
  r.setRenderTarget(prev); scene.remove(root);
  for (const [o, f] of culled) o.frustumCulled = f;
  rt.dispose();
}
/** resolve after n real frames */
export const frames = (n: number) => new Promise<void>(res => { const f = () => (--n <= 0 ? res() : requestAnimationFrame(f)); requestAnimationFrame(f); });

type Hook = (dt: number, rdt: number) => void;
const updaters: Hook[] = [], lateUpdaters: Hook[] = [];
export const onUpdate = (fn: Hook) => { updaters.push(fn); };
export const onLateUpdate = (fn: Hook) => { lateUpdaters.push(fn); };
export function runUpdaters(dt: number, rdt: number) { for (const f of updaters) f(dt, rdt); }
export function runLateUpdaters(dt: number, rdt: number) { for (const f of lateUpdaters) f(dt, rdt); }
/** real-time UI (the pause menu): called every frame with the real step, paused or not */
const realUpdaters: Array<(rdt: number) => void> = [];
export const onRealUpdate = (fn: (rdt: number) => void) => { realUpdaters.push(fn); };
export function runRealUpdaters(rdt: number) { for (const f of realUpdaters) f(rdt); }

/** A texture painted with a 2D canvas (procedural: dice faces, particle tiles, decals). */
export function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D, cv: any) => void, o: { nearest?: boolean } = {}) {
  const cv = makeCanvas(w, h), g = cv.getContext('2d') as CanvasRenderingContext2D;
  draw(g, cv);
  const t = new THREE.CanvasTexture(cv as HTMLCanvasElement);
  if (o.nearest) { t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; }
  t.colorSpace = THREE.SRGBColorSpace;
  t.userData.canvas = cv;
  return t;
}
