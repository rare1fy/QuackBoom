// The UI-layer 3D scene (look/pixel.ts UI3D) at the screen's native resolution, in every render mode (UX_V3 §6: "UI 不走像素低清").
// 性能优化（worm-28）：
// 1. 快速空场景短路：当 L.scene 内没有任何可见非灯光物体时，0 开销直接跳过（杜绝原先每帧空转 15 个 FBO/Bloom Pass！）
// 2. 懒分配 RT 与 BloomPass：在首次真正需要渲染 3D UI 模型前零显存占用、零 Shader 编译开销。
import * as THREE from 'three';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { Ui3DLayer } from './pixel';
import { UI_LOOK } from './uiLook';
export { UI_LOOK } from './uiLook';

const VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const FS = `precision highp float;
uniform sampler2D tColor; uniform sampler2D tDepth; uniform sampler2D tBloom; uniform vec2 uRes; uniform float uExposure, uInk, uInkW, uBloom; uniform vec3 uInkCol; varying vec2 vUv;
uniform vec2 uShadowOffset; uniform float uShadowBlur, uShadowStrength, uSeparate;
float coverage(vec2 uv) {
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return 0.0;
  return clamp(texture2D(tColor, uv).a, 0.0, 1.0);
}
float shadowMask() {
  vec2 p = vUv - uShadowOffset / uRes, d = uShadowBlur / uRes;
  float a = coverage(p) * 4.0;
  a += (coverage(p + vec2(d.x, 0.0)) + coverage(p - vec2(d.x, 0.0))
      + coverage(p + vec2(0.0, d.y)) + coverage(p - vec2(0.0, d.y))) * 2.0;
  a += coverage(p + d) + coverage(p - d)
     + coverage(p + vec2(d.x, -d.y)) + coverage(p + vec2(-d.x, d.y));
  return a / 16.0;
}
vec3 aces(vec3 x){ const float a=2.51,b=0.03,c=2.43,d=0.59,e=0.14; return clamp((x*(a*x+b))/(x*(c*x+d)+e),0.0,1.0); }
vec3 toSRGB(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1.0/2.4)) - 0.055, step(0.0031308, c)); }
void main(){
  vec4 c = texture2D(tColor, vUv); float a = c.a;
  vec3 col = a > 0.02 ? toSRGB(aces(c.rgb / a * uExposure)) * a : toSRGB(aces(c.rgb * uExposure));
  float ink = 0.0;
  if (uInk > 0.0 && uInkW > 0.0 && texture2D(tDepth, vUv).r >= 0.99999) {
    vec2 px = uInkW / uRes; float cov = 0.0;
    cov = max(cov, step(texture2D(tDepth, vUv + vec2(px.x, 0.0)).r, 0.99999)); cov = max(cov, step(texture2D(tDepth, vUv - vec2(px.x, 0.0)).r, 0.99999));
    cov = max(cov, step(texture2D(tDepth, vUv + vec2(0.0, px.y)).r, 0.99999)); cov = max(cov, step(texture2D(tDepth, vUv - vec2(0.0, px.y)).r, 0.99999));
    if (uSeparate > 0.5) {
      vec2 dg = px * 0.70710678;
      cov = max(cov, step(texture2D(tDepth, vUv + dg).r, 0.99999)); cov = max(cov, step(texture2D(tDepth, vUv - dg).r, 0.99999));
      cov = max(cov, step(texture2D(tDepth, vUv + vec2(dg.x, -dg.y)).r, 0.99999)); cov = max(cov, step(texture2D(tDepth, vUv + vec2(-dg.x, dg.y)).r, 0.99999));
    }
    ink = cov * uInk;
  }
  if (uSeparate > 0.5) {
    col += uInkCol * ink * (1.0 - a); a += ink * (1.0 - a);
  } else { col = col * (1.0 - ink) + uInkCol * ink; a = max(a, ink); }
  vec4 bt = texture2D(tBloom, vUv); vec3 bl = toSRGB(clamp(bt.rgb * bt.a * uBloom, 0.0, 1.0));
  float shade = uShadowStrength > 0.0 ? shadowMask() * uShadowStrength : 0.0;
  gl_FragColor = vec4(col + bl, a + (1.0 - a) * shade);
}`;

function hasVisibleUiContent(scene: THREE.Scene): boolean {
  const ch = scene.children;
  for (let i = 0; i < ch.length; i++) {
    const o = ch[i];
    if (!o.visible) continue;
    if ((o as THREE.Light).isLight) continue;
    return true;
  }
  return false;
}

export class UiPass {
  rt: THREE.WebGLRenderTarget | null = null;
  bloom: UnrealBloomPass | null = null;
  mat: THREE.ShaderMaterial | null = null;
  qs = new THREE.Scene();
  cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private cc = new THREE.Color();
  private W = 4;
  private H = 4;
  private samples = 0;

  constructor(private renderer: THREE.WebGLRenderer, msaa: number) {
    this.samples = msaa;
  }

  private ensureInit(): void {
    if (this.rt && this.bloom && this.mat) return;
    this.rt = new THREE.WebGLRenderTarget(this.W, this.H, {
      type: THREE.HalfFloatType,
      depthTexture: new THREE.DepthTexture(this.W, this.H),
      samples: this.samples,
    });
    this.rt.depthTexture.type = THREE.UnsignedIntType;
    this.bloom = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, Math.round(this.W / 2)), Math.max(1, Math.round(this.H / 2))),
      1,
      UI_LOOK.bloomRadius,
      UI_LOOK.bloomThreshold,
    );
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VS,
      fragmentShader: FS,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      uniforms: {
        tColor: { value: this.rt.texture },
        tDepth: { value: this.rt.depthTexture },
        tBloom: { value: null as THREE.Texture | null },
        uRes: { value: new THREE.Vector2(this.W, this.H) },
        uExposure: { value: 1 },
        uInk: { value: 0 },
        uInkW: { value: 1 },
        uBloom: { value: 1 },
        uInkCol: { value: new THREE.Color(0.03, 0.02, 0.05) },
        uShadowOffset: { value: new THREE.Vector2() },
        uShadowBlur: { value: 0 },
        uShadowStrength: { value: 0 },
        uSeparate: { value: 1 },
      },
    });
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    q.frustumCulled = false;
    this.qs.add(q);
  }

  setSize(W: number, H: number, samples = this.samples) {
    this.W = Math.max(1, W);
    this.H = Math.max(1, H);
    this.samples = samples;
    if (!this.rt || !this.bloom || !this.mat) return;
    if (this.rt.samples !== samples) {
      this.rt.samples = samples;
      this.rt.dispose();
    }
    this.rt.setSize(this.W, this.H);
    this.bloom.setSize(Math.max(1, Math.round(this.W / 2)), Math.max(1, Math.round(this.H / 2)));
    (this.mat.uniforms.uRes.value as THREE.Vector2).set(this.W, this.H);
  }

  /** draw the UI layer over whatever is on screen now (0-cost no-op when no visible 3D UI meshes exist) */
  render(L: Ui3DLayer) {
    if (!hasVisibleUiContent(L.scene)) return;
    this.ensureInit();
    const rt = this.rt!, bloom = this.bloom!, mat = this.mat!;
    const r = this.renderer, u = mat.uniforms, ca = r.getClearAlpha();
    r.getClearColor(this.cc);
    r.setRenderTarget(rt);
    r.setClearColor(0x000000, 0);
    r.clear();
    r.render(L.scene, L.camera);
    r.setClearColor(this.cc, ca);

    const bOn = UI_LOOK.bloom > 0;
    if (bOn) {
      bloom.strength = 1;
      bloom.radius = UI_LOOK.bloomRadius;
      bloom.threshold = UI_LOOK.bloomThreshold;
      const cu = (bloom as unknown as { copyUniforms: Record<string, THREE.IUniform> }).copyUniforms;
      cu.opacity.value = 0;
      bloom.render(r, null as unknown as THREE.WebGLRenderTarget, rt, 0, false);
      u.tBloom.value = (bloom as unknown as { renderTargetsHorizontal: THREE.WebGLRenderTarget[] }).renderTargetsHorizontal[0].texture;
    }
    u.uBloom.value = bOn ? UI_LOOK.bloom : 0;
    if (!bOn) u.tBloom.value = rt.texture;
    const p = UI_LOOK, scale = this.H / 720, on = p.enabled;
    u.uExposure.value = p.exposure * (L.exposure ?? 1);
    u.uInk.value = on ? THREE.MathUtils.clamp(p.ink, 0, 1) : 0.55;
    u.uInkW.value = on ? Math.max(0, p.inkW) * scale : (this.W > 2200 ? 2 : 1);
    if (on) (u.uInkCol.value as THREE.Color).copy(p.inkColor);
    else (u.uInkCol.value as THREE.Color).setRGB(0.03, 0.02, 0.05);
    (u.uShadowOffset.value as THREE.Vector2).set(p.shadowX * scale, -p.shadowY * scale);
    u.uShadowBlur.value = Math.max(0, p.shadowBlur) * scale;
    u.uShadowStrength.value = on ? THREE.MathUtils.clamp(p.shadowStrength, 0, 1) : 0;
    u.uSeparate.value = on ? 1 : 0;
    const ac = r.autoClear;
    r.autoClear = false;
    r.setRenderTarget(null);
    r.render(this.qs, this.cam);
    r.autoClear = ac;
  }
}
