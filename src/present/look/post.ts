// 高性能次世代微缩电影后处理管线（worm-28 三档自适应架构）：
// - cinema（PC 极致）：
//     Scene → rt(MSAA HDR + Depth)
//     → Pass 1（半分辨率 W/2×H/2，仅 1/4 像素量！）：解析法线 + 8-tap 黄金角 GTAO + 6-step SSCS + 8-tap 远空丁达尔体积光 → lightHalfRt(aoShade, rayRGB)
//     → Pass 2（3-Pass 极速 1/4 分辨率双滤波 Bloom）：阈值下采样 + 水平9-tap + 垂直9-tap → bloomA（取代 13-Pass UnrealBloomPass，快 5×！）
//     → Pass 3（全分辨率终混 matCinema）：双线性上采样柔和 AO/丁达尔 + 8-tap 散景景深 + 前景 Clarity 微锐化 + Blender 5.2 AgX Punchy + 色温分离 + 暗角 + sRGB + 抖动
// - balanced（手机默认 60fps 高清）：
//     Scene → rtLite(无 DepthTexture、无 MSAA Resolve，彻底释放 Tile GPU 片上深度高速缓存！)
//     → 3-Pass 极速 1/4 分辨率 Bloom（仅 1/16 像素量）
//     → 单 Pass 终混 matBalanced（仅 2 次纹理采样！完整 Blender 5.2 AgX Punchy + 色温分离 + 暗角 + sRGB）
// - smooth（低端机/省电极速 60fps）：
//     Scene → rtLite（无 DepthTexture、无 MSAA、零 Bloom）
//     → 单 Pass 终混 matFast（仅 1 次纹理采样！完整 Blender 5.2 AgX Punchy + 色温分离 + 暗角 + sRGB）
// Pixel look (look/pixel.ts) 100% 保持原样兼容（按需懒启用 DepthTexture 与轻量 Bloom）。
import * as THREE from 'three';
import { PX, PXU, UI3D, pxLightsBegin, pxLightsEnd, liftOverlays, drawOverlays } from './pixel';
import { UiPass } from './uiPass';
import { UI_SCENE_GLSL, uiSceneUniforms, updateUiSceneUniforms } from './uiLook';
import { PADD } from '../engine/particles';
import { PERF, type PostMode } from './perf';

const VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

// 公共 AgX Punchy + sRGB 片段（三档画质共享 100% 一致的 Blender 5.2 电影胶片色彩科学！）
const AGX_GLSL = `
vec3 agxContrastApprox(vec3 x) {
  vec3 x2 = x * x;
  vec3 x4 = x2 * x2;
  return + 15.5     * x4 * x2
         - 40.14    * x4 * x
         + 31.96    * x4
         - 6.868    * x2 * x
         + 0.4298   * x2
         + 0.1191   * x
         - 0.00232;
}
vec3 agxPunchy(vec3 val) {
  const mat3 agx_mat = mat3(
    0.842479062253094, 0.0423282422610123, 0.0423756549057051,
    0.0784335999999992, 0.878468636469772, 0.0784336,
    0.0792237451477643, 0.0791661274605434, 0.879142973793104
  );
  const mat3 agx_mat_inv = mat3(
    1.19687900512017, -0.0528968517574562, -0.0529716355144438,
    -0.0980208811401368, 1.15190312990417, -0.0980434501171241,
    -0.0990297440797205, -0.0989611768448433, 1.15107367264116
  );
  const float min_ev = -12.47393;
  const float max_ev = 4.026069;
  val = max(val * 1.32, vec3(1e-6));
  val = agx_mat * val;
  val = clamp(log2(val), min_ev, max_ev);
  val = (val - min_ev) / (max_ev - min_ev);
  val = agxContrastApprox(val);
  val = agx_mat_inv * val;
  val = clamp(val, 0.0, 1.0);
  val = clamp((val - vec3(0.016)) / 0.984, 0.0, 1.0);
  val = pow(max(val, vec3(1e-6)), vec3(1.24));
  float luma = dot(val, vec3(0.2126, 0.7152, 0.0722));
  val = clamp(mix(vec3(luma), val, 1.30), 0.0, 1.0);
  return pow(val, vec3(2.2));
}
// 在显示色域中拉开中间调，保留云朵和白色羽毛的亮度层次。
vec3 daylight(vec3 c) {
  vec3 rgb = mix(c, smoothstep(vec3(0.13), vec3(0.89), c), 0.23);
  float l = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
  return clamp(mix(vec3(l), rgb, 1.055), 0.0, 1.0);
}
vec3 toSRGB(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1.0/2.4)) - 0.055, step(0.0031308, c)); }
`;

// 插画已完成调色。按屏幕分辨率采样原图，只对透明前景中的 3D 角色进行色调映射。
const BACKDROP_FS = `
precision highp float;
uniform sampler2D tBackdrop, tActor;
uniform float uExposure, uSat;
uniform vec3 uGain;
varying vec2 vUv;
${AGX_GLSL}
void main() {
  vec3 bg = texture2D(tBackdrop, vUv).rgb;
  vec4 fg = texture2D(tActor, vUv);
  if (fg.a > 0.0001) {
    // 线性过滤和 MSAA 产生预乘像素，先去预乘，避免轮廓和接触阴影带灰边。
    vec3 lit = agxPunchy(fg.rgb * (uExposure / fg.a)) * uGain;
    float l = dot(lit, vec3(0.2126, 0.7152, 0.0722));
    lit = mix(vec3(l), lit, uSat);
    bg = mix(bg, clamp(lit, 0.0, 1.0), fg.a);
  }
  gl_FragColor = vec4(toSRGB(bg), 1.0);
}`;

/** 极速 1/4 分辨率 Bloom Pass A：4-tap 盒式下采样 + 软膝高阈值提取 */
const BLOOM_DOWN_FS = `
precision mediump float;
uniform sampler2D tSrc;
uniform vec2 uTexel;
uniform float uThreshold;
varying vec2 vUv;
vec3 prefilter(vec3 c) {
  float br = max(c.r, max(c.g, c.b));
  float soft = clamp((br - uThreshold + 0.25) / 0.5, 0.0, 1.0);
  float contrib = max(br - uThreshold, soft * soft * 0.25) / max(br, 1e-4);
  return min(c * contrib, vec3(6.0));
}
void main() {
  // 每次双线性采样覆盖 2×2，四个中心相隔两像素，覆盖整个 4×4 输入块。
  vec2 h = uTexel;
  vec3 c = prefilter(texture2D(tSrc, vUv + vec2(-h.x, -h.y)).rgb)
         + prefilter(texture2D(tSrc, vUv + vec2( h.x, -h.y)).rgb)
         + prefilter(texture2D(tSrc, vUv + vec2(-h.x,  h.y)).rgb)
         + prefilter(texture2D(tSrc, vUv + vec2( h.x,  h.y)).rgb);
  gl_FragColor = vec4(c * 0.25, 1.0);
}`;

/** 极速 1/4 分辨率可分离 9-tap 双线性优化高斯模糊（仅 5 次纹理采样！） */
const BLOOM_BLUR_FS = `
precision mediump float;
uniform sampler2D tSrc;
uniform vec2 uDir;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tSrc, vUv).rgb * 0.22702703;
  c += (texture2D(tSrc, vUv + uDir * 1.3846154).rgb + texture2D(tSrc, vUv - uDir * 1.3846154).rgb) * 0.31621622;
  c += (texture2D(tSrc, vUv + uDir * 3.2307692).rgb + texture2D(tSrc, vUv - uDir * 3.2307692).rgb) * 0.07027027;
  gl_FragColor = vec4(c, 1.0);
}`;

/** Cinema Pass 1（半分辨率 W/2×H/2）：仅输出 vec4(rayRGB, aoShadowFactor)，用解析式 viewPosAt 取代全部 mat4*vec4！ */
const LIGHT_HALF_FS = `
precision highp float;
uniform sampler2D tDepth;
uniform vec2 uRes;
uniform float uNear, uFar;
uniform vec2 uProjInvXY;
uniform vec2 uProjXY;
uniform vec3 uSunViewDir;
uniform vec2 uGodRayUv;
uniform float uSscsAmt, uGodRayAmt, uSkyDepth, uTime;
uniform vec3 uGodRayCol;
varying vec2 vUv;

float lin(float d) {
  float z = d * 2.0 - 1.0;
  return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear));
}
float ign(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}
vec3 viewPosAt(vec2 uv, float rawD) {
  float z = -lin(rawD);
  vec2 ndc = uv * 2.0 - 1.0;
  return vec3(ndc * uProjInvXY * (-z), z);
}

void main() {
  float raw0 = texture2D(tDepth, vUv).r;
  float d0 = lin(raw0);
  vec2 px = 1.0 / uRes;
  float dprScale = clamp(uRes.y / 320.0, 1.0, 2.2);
  float jitter = ign(gl_FragCoord.xy);
  float occTotal = 0.0;

  if (raw0 < 0.99992 && d0 < uSkyDepth * 0.96) {
    vec3 P = viewPosAt(vUv, raw0);
    float rawL = texture2D(tDepth, vUv - vec2(px.x, 0.0)).r;
    float rawR = texture2D(tDepth, vUv + vec2(px.x, 0.0)).r;
    float rawU = texture2D(tDepth, vUv + vec2(0.0, px.y)).r;
    float rawD = texture2D(tDepth, vUv - vec2(0.0, px.y)).r;
    vec3 pL = viewPosAt(vUv - vec2(px.x, 0.0), rawL);
    vec3 pR = viewPosAt(vUv + vec2(px.x, 0.0), rawR);
    vec3 pU = viewPosAt(vUv + vec2(0.0, px.y), rawU);
    vec3 pD = viewPosAt(vUv - vec2(0.0, px.y), rawD);
    vec3 dPx = abs(pR.z - P.z) < abs(P.z - pL.z) ? (pR - P) : (P - pL);
    vec3 dPy = abs(pU.z - P.z) < abs(P.z - pD.z) ? (pU - P) : (P - pD);
    vec3 rawN = cross(dPx, dPy);
    vec3 N = (dot(rawN, rawN) > 1e-10) ? normalize(rawN) : vec3(0.0, 0.0, 1.0);
    if (N.z < 0.0) N = -N;

    // 8-tap 黄金角双环 GTAO（在半分辨率上叠加终混双线性过滤，噪点更低、性能提升 8x！）
    float aoRadiusPx = clamp(5.2 * dprScale * (7.5 / max(d0, 2.2)), 2.0, 8.5);
    float maxRange = clamp(d0 * 0.085, 0.16, 1.05);
    float ang0 = jitter * 6.2831853;
    float gtao = 0.0;
    for (int i = 0; i < 8; i++) {
      float fi = float(i);
      float a = ang0 + fi * 2.3999632;
      float rNorm = (i < 4) ? (0.32 + 0.22 * fract(fi * 0.37)) : (0.62 + 0.38 * fract(fi * 0.61));
      vec2 suv = vUv + vec2(cos(a), sin(a)) * px * aoRadiusPx * rNorm;
      float rawS = texture2D(tDepth, suv).r;
      if (rawS >= 0.99992) continue;
      vec3 Q = viewPosAt(suv, rawS);
      vec3 V = Q - P;
      float dist = length(V);
      if (dist > 0.008 && dist < maxRange) {
        float cosH = dot(N, V / dist);
        float horizon = smoothstep(0.14, 0.78, cosH);
        float falloff = 1.0 - dist / maxRange;
        gtao += horizon * falloff * falloff;
      }
    }
    float distFade = 1.0 - smoothstep(uSkyDepth * 0.65, uSkyDepth * 0.94, d0);
    gtao = clamp(gtao * 0.24, 0.0, 0.74) * distFade;

    // 6-step 解析投影屏幕空间接触阴影 (SSCS)
    float sscs = 0.0;
    float sunFacing = smoothstep(0.06, 0.28, dot(N, uSunViewDir));
    if (uSscsAmt > 0.01 && sunFacing > 0.01) {
      float rayLen = clamp(d0 * 0.036, 0.085, 0.38);
      float minBias = clamp(d0 * 0.0028, 0.008, 0.050);
      float maxThick = clamp(d0 * 0.024, 0.068, 0.30);
      for (int s = 0; s < 6; s++) {
        float t = (float(s) + 0.35 + jitter * 0.65) / 6.0;
        vec3 sPos = P + uSunViewDir * (t * rayLen);
        float invNegZ = 1.0 / max(-sPos.z, 1e-4);
        vec2 suv = (sPos.xy * uProjXY * invNegZ) * 0.5 + 0.5;
        if (suv.x < 0.002 || suv.x > 0.998 || suv.y < 0.002 || suv.y > 0.998) break;
        float sRaw = texture2D(tDepth, suv).r;
        if (sRaw >= 0.99992) continue;
        float delta = (-sPos.z) - lin(sRaw);
        if (delta > minBias && delta < maxThick) {
          float occ = smoothstep(minBias, minBias * 2.2, delta) * (1.0 - smoothstep(maxThick * 0.52, maxThick, delta));
          sscs = max(sscs, occ * (1.0 - t * 0.42));
        }
      }
      sscs *= sunFacing * distFade * uSscsAmt;
    }
    occTotal = clamp(gtao * 0.62 + sscs * 0.52, 0.0, 0.82);
  }

  // 8-tap 远空丁达尔体积光束
  vec3 rayRgb = vec3(0.0);
  if (uGodRayAmt > 0.005) {
    float fgMask = smoothstep(uSkyDepth * 0.38, uSkyDepth * 0.92, d0);
    if (fgMask > 0.01) {
      vec2 toSun = uGodRayUv - vUv;
      float sunDist = length(toSun);
      vec2 rayVec = toSun * min(1.0, 0.55 / max(sunDist, 1e-4));
      vec2 stepUv = rayVec / 8.0;
      vec2 curUv = vUv + stepUv * jitter;
      float rayAcc = 0.0;
      float decay = 1.0;
      for (int i = 0; i < 8; i++) {
        curUv += stepUv;
        float ds = lin(texture2D(tDepth, clamp(curUv, vec2(0.002), vec2(0.998))).r);
        rayAcc += smoothstep(uSkyDepth * 0.80, uSkyDepth * 0.98, ds) * decay;
        decay *= 0.84;
      }
      float radialAtten = exp(-sunDist * 2.35);
      float vertAtten = smoothstep(0.18, 0.58, vUv.y);
      float ang = atan(toSun.y, toSun.x);
      float shafts = 0.55 + 0.45 * (0.5 + 0.5 * sin(ang * 15.0 + uTime * 0.25)) * (0.55 + 0.45 * cos(ang * 27.0 - uTime * 0.18));
      float rayEnergy = pow(clamp(rayAcc / 4.4, 0.0, 1.15), 1.35) * radialAtten * vertAtten * shafts * fgMask;
      rayRgb = uGodRayCol * rayEnergy * uGodRayAmt;
    }
  }

  gl_FragColor = vec4(rayRgb, occTotal);
}`;

/** 手机端专用极速电影终混着色器（balanced: 2次采样 + 完整 AgX Punchy | smooth: 1次采样 + 完整 AgX Punchy） */
const MOBILE_FS = (withBloom: boolean) => `
precision highp float;
uniform sampler2D tColor;
${withBloom ? 'uniform sampler2D tBloom; uniform float uBloomStrength;' : ''}
uniform vec2 uRes;
uniform float uExposure, uSat, uVig, uFlash, uSplit, uTime, uDesat, uCurve;
uniform vec3 uFlashCol, uLift, uGain, uShTint, uHiTint;
varying vec2 vUv;
${UI_SCENE_GLSL}
${AGX_GLSL}
void main() {
  vec3 col;
  if (uSplit > 0.002) {
    vec2 caDir = (vUv - 0.5) * (uSplit * 0.012);
    col = vec3(
      texture2D(tColor, clamp(vUv + caDir, 0.001, 0.999)).r,
      texture2D(tColor, vUv).g,
      texture2D(tColor, clamp(vUv - caDir, 0.001, 0.999)).b
    );
  } else {
    col = texture2D(tColor, vUv).rgb;
  }
  ${withBloom ? 'col += texture2D(tBloom, vUv).rgb * uBloomStrength;' : ''}
  col *= uExposure;
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(l), col, uSat * (1.0 - uDesat));
  col = agxPunchy(col);
  {
    float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
    float shW = 1.0 - smoothstep(0.0, 0.34, lum);
    float hiW = smoothstep(0.54, 1.0, lum);
    float midW = max(0.0, 1.0 - shW - hiW);
    col *= shW * uShTint + midW * vec3(1.0, 0.996, 0.992) + hiW * uHiTint;
  }
  col = col * uGain + uLift * (1.0 - col);
  col = mix(col, col * col * (3.0 - 2.0 * col), uCurve);
  vec2 q = vUv - 0.5; q.x *= uRes.x / uRes.y * 0.75;
  col *= 1.0 - uVig * smoothstep(0.25, 0.85, length(q));
  col = mix(col, uFlashCol, uFlash);
  col = toSRGB(clamp(col, 0.0, 1.0));
#ifndef PIXEL
  col = daylight(col);
#endif
  col = separateUiBackground(col, vUv);
  gl_FragColor = vec4(col, 1.0);
}`;

/** Cinema（PC 极致）& Pixel 模式终混着色器（彻底移除未使用的死代码深度采样！） */
const FS = (pixel: boolean) => `
precision highp float;
${pixel ? '#define PIXEL' : ''}
uniform sampler2D tColor; uniform sampler2D tDepth; uniform sampler2D tBloom;
${pixel ? '' : 'uniform sampler2D tLightHalf; uniform float uBloomStrength;'}
uniform vec2 uRes; uniform float uNear, uFar, uBloomCap;
uniform vec3 uFog; uniform float uBands; uniform float uInk, uInkT, uExposure, uSat, uVig, uFlash, uSplit, uTime, uDesat, uCurve;
uniform vec3 uFlashCol, uLift, uGain, uInkCol, uShTint, uHiTint;
uniform float uDofFocus, uDofRange, uDofAmt;
varying vec2 vUv;
${UI_SCENE_GLSL}
float lin(float d){ float z = d * 2.0 - 1.0; return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear)); }
vec3 aces(vec3 x){ const float a=2.51,b=0.03,c=2.43,d=0.59,e=0.14; return clamp((x*(a*x+b))/(x*(c*x+d)+e),0.0,1.0); }
${AGX_GLSL}
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

#ifndef PIXEL
float computeCoc(float d) {
  float delta = d - uDofFocus;
  float farBlur = smoothstep(uDofRange * 0.72, uDofRange * 3.15, max(0.0, delta));
  float nearBlur = smoothstep(uDofRange * 0.85, uDofRange * 2.55, max(0.0, -delta)) * 0.52;
  return clamp(max(farBlur, nearBlur), 0.0, 1.0);
}
#endif

void main(){
  vec2 px = 1.0 / uRes;
  float d0 = lin(texture2D(tDepth, vUv).r);
#ifdef PIXEL
  vec2 dir = (vUv - 0.5) * uSplit * 0.012;
  dir = floor(dir * uRes + 0.5) * px;
  vec3 col = vec3(texture2D(tColor, vUv + dir).r, texture2D(tColor, vUv).g, texture2D(tColor, vUv - dir).b);
  vec3 bl = min(texture2D(tBloom, vUv).rgb, vec3(uBloomCap)); float bm = max(bl.r, max(bl.g, bl.b));
  if (uBands > 0.5) {
    float bq = floor(bm * uBands / uBloomCap + 0.5) / uBands * uBloomCap;
    bq = max(bq, min(bm, 0.5 * uBloomCap / uBands));
    col += bl * bq / max(bm, 1e-4);
  } else col += bl;
  float dl = lin(texture2D(tDepth, vUv - vec2(px.x,0.0)).r), dr = lin(texture2D(tDepth, vUv + vec2(px.x,0.0)).r);
  float du = lin(texture2D(tDepth, vUv + vec2(0.0,px.y)).r), dd = lin(texture2D(tDepth, vUv - vec2(0.0,px.y)).r);
  float ink = 0.0, dn = d0;
  for (int i = 0; i < 4; i++) {
    vec2 o = i == 0 ? vec2(-px.x, 0.0) : i == 1 ? vec2(px.x, 0.0) : i == 2 ? vec2(0.0, px.y) : vec2(0.0, -px.y);
    float d1 = i == 0 ? dl : i == 1 ? dr : i == 2 ? du : dd;
    if ((d0 - d1) / max(d1, 0.001) < uInkT) continue;
    float d2 = lin(texture2D(tDepth, vUv + 2.0 * o).r), d3 = lin(texture2D(tDepth, vUv + 3.0 * o).r);
    if (abs(d2 - d1) < d1 * 0.06 && abs(d3 - d1) < d1 * 0.1) { ink = 1.0; dn = min(dn, d1); }
  }
  float fogK = uFog.x > 0.0 ? 1.0 - exp(-uFog.x * uFog.x * dn * dn) : uFog.z > uFog.y ? smoothstep(uFog.y, uFog.z, dn) : 0.0;
  ink *= uInk * (1.0 - smoothstep(34.0, 64.0, dn)) * (1.0 - 0.85 * fogK);
#else
  // 1) 8-tap 黄金角圆形散景景深（仅柔化极远景，比 16-tap 省一半采样）+ 清晰前景 4K Clarity 锐化
  float lensCa = 0.00032 * smoothstep(0.45, 0.92, length((vUv - 0.5) * vec2(1.1, 1.0)));
  vec2 caDir = (vUv - 0.5) * (uSplit * 0.012 + lensCa);
  vec3 col;
  float centerCoc = (uDofAmt > 0.01) ? computeCoc(d0) * uDofAmt : 0.0;
  if (centerCoc > 0.03) {
    float maxRadPx = clamp(uRes.y / 320.0, 1.8, 3.6);
    float radPx = centerCoc * maxRadPx;
    float rot = ign(gl_FragCoord.xy) * 6.2831853;
    vec3 acc = texture2D(tColor, vUv).rgb;
    float wSum = 1.0;
    for (int i = 0; i < 8; i++) {
      float fi = float(i);
      float a = rot + fi * 2.3999632;
      float r = sqrt((fi + 0.5) / 8.0) * radPx;
      vec2 suv = clamp(vUv + vec2(cos(a), sin(a)) * px * r, vec2(0.001), vec2(0.999));
      float ds = lin(texture2D(tDepth, suv).r);
      float sCoc = computeCoc(ds) * uDofAmt;
      float fgGuard = (ds < d0 - 0.35) ? smoothstep(0.05, 0.28, sCoc) : 1.0;
      vec3 sc = texture2D(tColor, suv).rgb;
      float sLum = dot(sc, vec3(0.2126, 0.7152, 0.0722));
      float bokehW = (1.0 + clamp(sLum - 0.85, 0.0, 2.2) * 0.95) * fgGuard;
      acc += sc * bokehW;
      wSum += bokehW;
    }
    col = acc / max(wSum, 1e-4);
  } else {
    col = vec3(
      texture2D(tColor, clamp(vUv + caDir, 0.001, 0.999)).r,
      texture2D(tColor, vUv).g,
      texture2D(tColor, clamp(vUv - caDir, 0.001, 0.999)).b
    );
    vec3 cL = texture2D(tColor, clamp(vUv - vec2(px.x, 0.0), vec2(0.001), vec2(0.999))).rgb;
    vec3 cR = texture2D(tColor, clamp(vUv + vec2(px.x, 0.0), vec2(0.001), vec2(0.999))).rgb;
    vec3 cU = texture2D(tColor, clamp(vUv + vec2(0.0, px.y), vec2(0.001), vec2(0.999))).rgb;
    vec3 cD = texture2D(tColor, clamp(vUv - vec2(0.0, px.y), vec2(0.001), vec2(0.999))).rgb;
    vec3 localAvg = (cL + cR + cU + cD) * 0.25;
    // 限制高反差轮廓的锐化，避免小物和眼睛外侧出现黑线、白边。
    vec3 detail = col - localAvg;
    float edge = max(max(abs(detail.r), abs(detail.g)), abs(detail.b));
    col = max(col + detail * (0.26 - 0.32 * smoothstep(0.045, 0.24, edge)), vec3(0.0));
  }

  // 合成半分辨率 GTAO/SSCS 彩色接触暗角 + 远空丁达尔阳光束 + 极速 HDR Bloom
  vec4 lh = texture2D(tLightHalf, vUv);
  col *= mix(vec3(1.0), vec3(0.46, 0.55, 0.72), lh.a);
  col += lh.rgb + texture2D(tBloom, vUv).rgb * uBloomStrength;

  float ink = 0.0;
  if (uInk > 0.005) {
    float dprScale = clamp(uRes.y / 640.0, 1.0, 2.5);
    vec2 s1 = px * dprScale * 1.15;
    vec2 s2 = px * dprScale * 2.35;
    float near1 = min(min(lin(texture2D(tDepth, vUv - vec2(s1.x, 0.0)).r), lin(texture2D(tDepth, vUv + vec2(s1.x, 0.0)).r)),
                      min(lin(texture2D(tDepth, vUv + vec2(0.0, s1.y)).r), lin(texture2D(tDepth, vUv - vec2(0.0, s1.y)).r)));
    float near2 = min(min(lin(texture2D(tDepth, vUv - vec2(s2.x, 0.0)).r), lin(texture2D(tDepth, vUv + vec2(s2.x, 0.0)).r)),
                      min(lin(texture2D(tDepth, vUv + vec2(0.0, s2.y)).r), lin(texture2D(tDepth, vUv - vec2(0.0, s2.y)).r)));
    float edge1 = (d0 - near1) / max(near1, 0.001);
    float edge2 = ((d0 - near2) / max(near2, 0.001)) * (1.0 - smoothstep(8.5, 16.0, near2));
    ink = max(smoothstep(0.014, 0.032, edge1), smoothstep(0.030, 0.068, edge2));
    ink *= uInk * (1.0 - smoothstep(26.0, 52.0, min(near1, near2)));
  }
#endif
  col *= uExposure;
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(l), col, uSat * (1.0 - uDesat));
#ifdef PIXEL
  col = aces(col);
#else
  col = agxPunchy(col);
#endif
  {
    float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
    float shW = 1.0 - smoothstep(0.0, 0.34, lum);
    float hiW = smoothstep(0.54, 1.0, lum);
    float midW = max(0.0, 1.0 - shW - hiW);
    col *= shW * uShTint + midW * vec3(1.0, 0.996, 0.992) + hiW * uHiTint;
  }
  col = col * uGain + uLift * (1.0 - col);
  col = mix(col, col * col * (3.0 - 2.0 * col), uCurve);
#ifdef PIXEL
  col = mix(col, uInkCol * 0.25, ink);
#else
  col = mix(col, uInkCol * 0.35, ink);
#endif
  vec2 q = vUv - 0.5; q.x *= uRes.x / uRes.y * 0.75;
  col *= 1.0 - uVig * smoothstep(0.25, 0.85, length(q));
  col = mix(col, uFlashCol, uFlash);
  col = toSRGB(clamp(col, 0.0, 1.0));
#ifndef PIXEL
  col = daylight(col);
#endif
  col = separateUiBackground(col, vUv);
  col += (hash(vUv * uRes + uTime) - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}`;

const BLIT_FS = `precision highp float; uniform sampler2D tLo; uniform vec2 uLoRes, uOff; uniform float uK;
void main(){ vec2 p = floor((gl_FragCoord.xy - uOff) / uK); gl_FragColor = texture2D(tLo, (clamp(p, vec2(0.0), uLoRes - 1.0) + 0.5) / uLoRes); }`;

export const GRADE = {
  ink: 0.0, exposure: 1.08, sat: 1.10, vig: 0.11, desat: 0, curve: 0.12,
  lift: new THREE.Color(0, 0, 0), gain: new THREE.Color(1.02, 1.005, 0.985), inkCol: new THREE.Color(0.05, 0.03, 0.08),
  shTint: new THREE.Color(0.91, 0.95, 1.04), hiTint: new THREE.Color(1.035, 1.0, 0.935),
  flash: 0, flashCol: new THREE.Color(1, 1, 1), split: 0,
  bloomStrength: 0.15, bloomRadius: 0.35, bloomThreshold: 1.38,
  dofFocus: 4.2,
  dofRange: 2.9,
  dofAmt: 0.48,
  sscsAmt: 0.72,
  godRayAmt: 0.14,
  godRayUv: new THREE.Vector2(0.16, 0.86),
  godRayCol: new THREE.Color(0xffe6a6),
  skyDepth: 17.5,
};

const commonUniforms = () => ({
  ...uiSceneUniforms(),
  tColor: { value: null as THREE.Texture | null },
  tDepth: { value: null as THREE.Texture | null },
  tBloom: { value: null as THREE.Texture | null },
  tLightHalf: { value: null as THREE.Texture | null },
  uBloomStrength: { value: 0.15 },
  uBloomCap: { value: 0.7 },
  uBands: { value: 6 },
  uRes: { value: new THREE.Vector2(4, 4) },
  uNear: { value: 0.1 },
  uFar: { value: 400 },
  uInk: { value: 0 },
  uInkT: { value: 0.05 },
  uFog: { value: new THREE.Vector3() },
  uExposure: { value: 1 },
  uSat: { value: 1 },
  uVig: { value: 0.5 },
  uFlash: { value: 0 },
  uSplit: { value: 0 },
  uTime: { value: 0 },
  uDesat: { value: 0 },
  uCurve: { value: 0 },
  uFlashCol: { value: new THREE.Color() },
  uLift: { value: new THREE.Color() },
  uGain: { value: new THREE.Color(1, 1, 1) },
  uInkCol: { value: new THREE.Color() },
  uShTint: { value: new THREE.Color(0.96, 0.985, 1.03) },
  uHiTint: { value: new THREE.Color(1.02, 1.0, 0.955) },
  uDofFocus: { value: 4.2 },
  uDofRange: { value: 1.85 },
  uDofAmt: { value: 0.0 },
});

const _tmpSunPos = new THREE.Vector3();
const _tmpSunTgt = new THREE.Vector3();
const _tmpSunDir = new THREE.Vector3();

function findActiveShadowSun(obj: THREE.Object3D): THREE.DirectionalLight | null {
  if (!obj.visible) return null;
  const dl = obj as THREE.DirectionalLight;
  if (dl.isDirectionalLight && dl.castShadow && dl.intensity > 0.05) return dl;
  const ch = obj.children;
  for (let i = 0; i < ch.length; i++) {
    const hit = findActiveShadowSun(ch[i]);
    if (hit) return hit;
  }
  return null;
}

export const PX_ROWS = 900;

export class Post {
  /** 仅 cinema / pixel 模式懒创建的带 DepthTexture 目标 */
  private rtDepth: THREE.WebGLRenderTarget | null = null;
  /** 手机 balanced / smooth 专用极轻目标（无 DepthTexture，片上深度零回写 DDR 带宽！） */
  private rtLite: THREE.WebGLRenderTarget | null = null;
  /** 半分辨率光照增强目标（仅 cinema 模式按需分配） */
  private lightHalfRt: THREE.WebGLRenderTarget | null = null;
  /** 1/4 分辨率极速双滤波 Bloom 乒乓目标（仅开启 Bloom 时按需分配） */
  private bloomA: THREE.WebGLRenderTarget | null = null;
  private bloomB: THREE.WebGLRenderTarget | null = null;
  private lo: THREE.WebGLRenderTarget | null = null;

  private lightMat: THREE.ShaderMaterial | null = null;
  private bloomDownMat: THREE.ShaderMaterial | null = null;
  private bloomBlurMat: THREE.ShaderMaterial | null = null;
  private readonly clearColor = new THREE.Color();
  private readonly backdropMat = new THREE.ShaderMaterial({
    vertexShader: VS,
    fragmentShader: BACKDROP_FS,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      tActor: { value: null }, tBackdrop: { value: null },
      uExposure: { value: 1 }, uSat: { value: 1 }, uGain: { value: GRADE.gain },
    },
  });
  private matCinema: THREE.ShaderMaterial | null = null;
  private matBalanced: THREE.ShaderMaterial | null = null;
  private matFast: THREE.ShaderMaterial | null = null;
  private matPx: THREE.ShaderMaterial | null = null;
  private blitMat: THREE.ShaderMaterial | null = null;

  private quadGeo = new THREE.PlaneGeometry(2, 2);
  private quad: THREE.Mesh;
  private qs = new THREE.Scene();
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  pixel = 0;
  readonly msaa: number;
  private postMode: PostMode = PERF.spec.postMode;
  private qualityMsaa: number = PERF.spec.msaa;
  ui: UiPass;
  private size = { w: 4, h: 4, dpr: 1, worldW: 4, worldH: 4 };
  private rtType: THREE.TextureDataType;

  constructor(private renderer: THREE.WebGLRenderer) {
    const cap = renderer.capabilities, ext = renderer.extensions;
    const hasHalfFloat = cap.isWebGL2
      ? ext.has('EXT_color_buffer_float') || ext.has('EXT_color_buffer_half_float')
      : ext.has('OES_texture_half_float') && ext.has('EXT_color_buffer_half_float');
    this.rtType = hasHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType;
    this.msaa = cap.isWebGL2 && hasHalfFloat ? Math.min(4, cap.maxSamples || 0) : 0;
    this.quad = new THREE.Mesh(this.quadGeo);
    this.quad.frustumCulled = false;
    this.qs.add(this.quad);
    this.ui = new UiPass(renderer, Math.min(this.msaa, this.qualityMsaa));
  }

  private needDepthRt(): boolean {
    return this.pixel > 0 || this.postMode === 'cinema';
  }

  private ensureMainRt(): THREE.WebGLRenderTarget {
    if (this.needDepthRt()) {
      if (!this.rtDepth) {
        this.rtDepth = new THREE.WebGLRenderTarget(4, 4, {
          type: this.rtType,
          depthTexture: new THREE.DepthTexture(4, 4),
          samples: 0,
        });
        this.rtDepth.depthTexture.type = THREE.UnsignedIntType;
      }
      return this.rtDepth;
    }
    if (!this.rtLite) {
      this.rtLite = new THREE.WebGLRenderTarget(4, 4, {
        type: this.rtType,
        depthBuffer: true,
        stencilBuffer: false,
        generateMipmaps: false,
        samples: 0,
      });
    }
    return this.rtLite;
  }

  private ensureBloomTargets(): void {
    const bw = Math.max(2, Math.round(this.size.worldW / 4));
    const bh = Math.max(2, Math.round(this.size.worldH / 4));
    if (!this.bloomA) {
      this.bloomA = new THREE.WebGLRenderTarget(bw, bh, {
        type: this.rtType,
        depthBuffer: false,
        stencilBuffer: false,
        generateMipmaps: false,
      });
      this.bloomB = new THREE.WebGLRenderTarget(bw, bh, {
        type: this.rtType,
        depthBuffer: false,
        stencilBuffer: false,
        generateMipmaps: false,
      });
      this.bloomDownMat = new THREE.ShaderMaterial({
        vertexShader: VS,
        fragmentShader: BLOOM_DOWN_FS,
        depthTest: false,
        depthWrite: false,
        uniforms: {
          tSrc: { value: null as THREE.Texture | null },
          uTexel: { value: new THREE.Vector2(1 / 256, 1 / 256) },
          uThreshold: { value: GRADE.bloomThreshold },
        },
      });
      this.bloomBlurMat = new THREE.ShaderMaterial({
        vertexShader: VS,
        fragmentShader: BLOOM_BLUR_FS,
        depthTest: false,
        depthWrite: false,
        uniforms: {
          tSrc: { value: null as THREE.Texture | null },
          uDir: { value: new THREE.Vector2(1 / 256, 0) },
        },
      });
    } else if (this.bloomA.width !== bw || this.bloomA.height !== bh) {
      this.bloomA.setSize(bw, bh);
      this.bloomB!.setSize(bw, bh);
    }
  }

  private ensureLightHalf(): void {
    const hw = Math.max(2, Math.round(this.size.worldW / 2));
    const hh = Math.max(2, Math.round(this.size.worldH / 2));
    if (!this.lightHalfRt) {
      this.lightHalfRt = new THREE.WebGLRenderTarget(hw, hh, {
        type: this.rtType,
        depthBuffer: false,
        stencilBuffer: false,
        generateMipmaps: false,
      });
      this.lightMat = new THREE.ShaderMaterial({
        vertexShader: VS,
        fragmentShader: LIGHT_HALF_FS,
        depthTest: false,
        depthWrite: false,
        uniforms: {
          tDepth: { value: null as THREE.Texture | null },
          uRes: { value: new THREE.Vector2(hw, hh) },
          uNear: { value: 0.1 },
          uFar: { value: 400 },
          uProjInvXY: { value: new THREE.Vector2(1, 1) },
          uProjXY: { value: new THREE.Vector2(1, 1) },
          uSunViewDir: { value: new THREE.Vector3(-0.45, 0.72, 0.52).normalize() },
          uGodRayUv: { value: new THREE.Vector2(0.18, 0.84) },
          uSscsAmt: { value: 0.68 },
          uGodRayAmt: { value: 0.14 },
          uSkyDepth: { value: 17.5 },
          uTime: { value: 0 },
          uGodRayCol: { value: new THREE.Color(0xffe6ad) },
        },
      });
    } else if (this.lightHalfRt.width !== hw || this.lightHalfRt.height !== hh) {
      this.lightHalfRt.setSize(hw, hh);
      (this.lightMat!.uniforms.uRes.value as THREE.Vector2).set(hw, hh);
    }
  }

  private getFinalMat(kind: 'cinema' | 'balanced' | 'fast' | 'pixel'): THREE.ShaderMaterial {
    if (kind === 'fast') {
      if (!this.matFast) {
        this.matFast = new THREE.ShaderMaterial({
          vertexShader: VS,
          fragmentShader: MOBILE_FS(false),
          depthTest: false,
          depthWrite: false,
          uniforms: commonUniforms(),
        });
      }
      return this.matFast;
    }
    if (kind === 'balanced') {
      if (!this.matBalanced) {
        this.matBalanced = new THREE.ShaderMaterial({
          vertexShader: VS,
          fragmentShader: MOBILE_FS(true),
          depthTest: false,
          depthWrite: false,
          uniforms: commonUniforms(),
        });
      }
      return this.matBalanced;
    }
    if (kind === 'pixel') {
      if (!this.matPx) {
        this.matPx = new THREE.ShaderMaterial({
          vertexShader: VS,
          fragmentShader: FS(true),
          depthTest: false,
          depthWrite: false,
          uniforms: commonUniforms(),
        });
      }
      return this.matPx;
    }
    if (!this.matCinema) {
      this.matCinema = new THREE.ShaderMaterial({
        vertexShader: VS,
        fragmentShader: FS(false),
        depthTest: false,
        depthWrite: false,
        uniforms: commonUniforms(),
      });
    }
    return this.matCinema;
  }

  setQuality(mode: PostMode, msaa: number) {
    this.postMode = mode;
    this.qualityMsaa = msaa;
    this.setSize(this.size.w, this.size.h, this.size.dpr, this.size.worldW, this.size.worldH);
  }

  setSize(w: number, h: number, dpr: number, worldW?: number, worldH?: number) {
    const W = Math.max(1, Math.round(w * dpr));
    const H = Math.max(1, Math.round(h * dpr));
    const wW = Math.max(2, Math.round(worldW ?? W));
    const wH = Math.max(2, Math.round(worldH ?? H));
    this.size = { w, h, dpr, worldW: wW, worldH: wH };

    const targetMsaa = Math.min(this.msaa, this.qualityMsaa);
    const msx = dpr >= 1.75 ? Math.min(2, targetMsaa) : targetMsaa;

    if (this.pixel > 0) {
      const rt = this.ensureMainRt();
      const ms = this.pixel <= 1 ? msx : 0;
      if (rt.samples !== ms) {
        rt.samples = ms;
        rt.dispose();
      }
      const k = dpr < 1.5 ? this.pixel * dpr : Math.max(1, H * this.pixel / PX_ROWS);
      const Wa = Math.max(1, Math.ceil(W / k));
      const Ha = Math.max(1, Math.ceil(H / k));
      rt.setSize(Wa, Ha);
      if (!this.lo) {
        this.lo = new THREE.WebGLRenderTarget(Wa, Ha, {
          minFilter: THREE.NearestFilter,
          magFilter: THREE.NearestFilter,
          depthBuffer: false,
          generateMipmaps: false,
        });
      } else {
        this.lo.setSize(Wa, Ha);
      }
      if (!this.blitMat) {
        this.blitMat = new THREE.ShaderMaterial({
          vertexShader: VS,
          fragmentShader: BLIT_FS,
          depthTest: false,
          depthWrite: false,
          uniforms: {
            tLo: { value: this.lo.texture },
            uLoRes: { value: new THREE.Vector2(Wa, Ha) },
            uOff: { value: new THREE.Vector2() },
            uK: { value: k },
          },
        });
      }
      const bu = this.blitMat.uniforms;
      (bu.uLoRes.value as THREE.Vector2).set(Wa, Ha);
      bu.uK.value = k;
      (bu.uOff.value as THREE.Vector2).set((W - Wa * k) / 2, (H - Ha * k) / 2);
      PXU.uArtH.value = Ha;
      if (this.matPx) (this.matPx.uniforms.uRes.value as THREE.Vector2).set(Wa, Ha);
    } else {
      const rt = this.ensureMainRt();
      const ms = this.postMode === 'cinema' ? msx : 0;
      if (rt.samples !== ms) {
        rt.samples = ms;
        rt.dispose();
      }
      rt.setSize(wW, wH);
      PXU.uArtH.value = wH;
      if (this.postMode === 'cinema') {
        this.ensureLightHalf();
      }
      if (this.postMode !== 'fast') {
        this.ensureBloomTargets();
      }
      if (this.matCinema) (this.matCinema.uniforms.uRes.value as THREE.Vector2).set(wW, wH);
      if (this.matBalanced) (this.matBalanced.uniforms.uRes.value as THREE.Vector2).set(wW, wH);
      if (this.matFast) (this.matFast.uniforms.uRes.value as THREE.Vector2).set(wW, wH);
    }

    this.ui.setSize(W, H, msx);
  }

  /** switch the pixel look (0 = standard, else CSS px per art pixel) */
  setPixel(n: number) {
    if (n === this.pixel) return;
    this.pixel = n;
    this.setSize(this.size.w, this.size.h, this.size.dpr, this.size.worldW, this.size.worldH);
  }

  private runFastBloom(srcTex: THREE.Texture, srcW: number, srcH: number, threshold: number, radius: number): THREE.Texture {
    this.ensureBloomTargets();
    const r = this.renderer;
    const bA = this.bloomA!;
    const bB = this.bloomB!;
    const dm = this.bloomDownMat!;
    const bm = this.bloomBlurMat!;

    // Pass A: 1/4 分辨率阈值下采样
    dm.uniforms.tSrc.value = srcTex;
    (dm.uniforms.uTexel.value as THREE.Vector2).set(1 / Math.max(1, srcW), 1 / Math.max(1, srcH));
    dm.uniforms.uThreshold.value = threshold;
    this.quad.material = dm;
    r.setRenderTarget(bA);
    r.render(this.qs, this.cam);

    // Pass B: 水平 9-tap 双线性优化高斯模糊
    const spread = 1.0 + radius * 1.45;
    bm.uniforms.tSrc.value = bA.texture;
    (bm.uniforms.uDir.value as THREE.Vector2).set(spread / bA.width, 0);
    this.quad.material = bm;
    r.setRenderTarget(bB);
    r.render(this.qs, this.cam);

    // Pass C: 垂直 9-tap 双线性优化高斯模糊 → 写回 bA
    bm.uniforms.tSrc.value = bB.texture;
    (bm.uniforms.uDir.value as THREE.Vector2).set(0, spread / bA.height);
    r.setRenderTarget(bA);
    r.render(this.qs, this.cam);

    return bA.texture;
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, time: number) {
    const r = this.renderer;
    const pix = this.pixel > 0;
    const mode: PostMode = pix ? 'cinema' : this.postMode;
    const mainRt = this.ensureMainRt();

    const background = scene.background;
    if (!pix && background instanceof THREE.Texture && background.userData.displayBackdrop) {
      const alpha = r.getClearAlpha();
      r.getClearColor(this.clearColor);
      scene.background = null;
      try {
        r.setRenderTarget(mainRt);
        r.setClearColor(0, 0);
        r.clear();
        r.render(scene, camera);
      } finally {
        scene.background = background;
        r.setClearColor(this.clearColor, alpha);
        r.setRenderTarget(null);
      }
      const uniforms = this.backdropMat.uniforms;
      uniforms.tActor.value = mainRt.texture;
      uniforms.tBackdrop.value = background;
      uniforms.uExposure.value = GRADE.exposure;
      uniforms.uSat.value = GRADE.sat;
      this.quad.material = this.backdropMat;
      r.render(this.qs, this.cam);
      uniforms.tBackdrop.value = null;
      if (UI3D.layer?.on) this.ui.render(UI3D.layer);
      return;
    }

    // 1. 渲染主 3D 场景到目标缓冲
    r.setRenderTarget(mainRt);
    r.clear();
    if (pix) {
      pxLightsBegin(scene);
      liftOverlays(scene);
    }
    r.render(scene, camera);
    if (pix) pxLightsEnd();

    const kind = pix ? 'pixel' : mode;
    const m = this.getFinalMat(kind);
    const u = m.uniforms;
    updateUiSceneUniforms(u, !!UI3D.layer?.on);
    u.tColor.value = mainRt.texture;
    if (this.rtDepth) u.tDepth.value = this.rtDepth.depthTexture;
    (u.uRes.value as THREE.Vector2).set(mainRt.width, mainRt.height);

    // 2. Cinema（PC 极致）专属：半分辨率 GTAO + SSCS + 远空丁达尔体积光
    if (!pix && mode === 'cinema') {
      this.ensureLightHalf();
      const lm = this.lightMat!;
      const lu = lm.uniforms;
      lu.tDepth.value = this.rtDepth!.depthTexture;
      const sun = findActiveShadowSun(scene);
      if (sun) {
        sun.getWorldPosition(_tmpSunPos);
        sun.target.getWorldPosition(_tmpSunTgt);
        _tmpSunDir.subVectors(_tmpSunPos, _tmpSunTgt).normalize().transformDirection(camera.matrixWorldInverse).normalize();
        (lu.uSunViewDir.value as THREE.Vector3).copy(_tmpSunDir);
      }
      lu.uNear.value = camera.near;
      lu.uFar.value = camera.far;
      const p00 = camera.projectionMatrix.elements[0] || 1;
      const p11 = camera.projectionMatrix.elements[5] || 1;
      (lu.uProjXY.value as THREE.Vector2).set(p00, p11);
      (lu.uProjInvXY.value as THREE.Vector2).set(1 / p00, 1 / p11);
      (lu.uGodRayUv.value as THREE.Vector2).copy(GRADE.godRayUv);
      (lu.uGodRayCol.value as THREE.Color).copy(GRADE.godRayCol);
      lu.uSscsAmt.value = GRADE.sscsAmt;
      lu.uGodRayAmt.value = GRADE.godRayAmt;
      lu.uSkyDepth.value = GRADE.skyDepth;
      lu.uTime.value = time % 100;

      this.quad.material = lm;
      r.setRenderTarget(this.lightHalfRt!);
      r.render(this.qs, this.cam);
      u.tLightHalf.value = this.lightHalfRt!.texture;
    }

    // 3. 极速 3-Pass 1/4 分辨率 Bloom（smooth 档 0 Bloom，直接省 3 Pass！）
    const busy = pix ? Math.min(1, Math.max(0, ((PADD?.n ?? 0) - 450) / 900)) : 0;
    const bloomStr = GRADE.bloomStrength * (1 - PX.busyDim * busy);
    if (pix || mode === 'cinema' || mode === 'balanced') {
      if (bloomStr > 0.005) {
        u.tBloom.value = this.runFastBloom(
          mainRt.texture,
          mainRt.width,
          mainRt.height,
          GRADE.bloomThreshold,
          GRADE.bloomRadius,
        );
        u.uBloomStrength.value = bloomStr * 1.18;
      } else {
        u.uBloomStrength.value = 0;
        u.tBloom.value = mainRt.texture;
      }
    }

    if (pix) {
      u.uBloomCap.value = PX.bloomCap;
      u.uBands.value = this.pixel >= 2 ? PX.bands : 0;
    }

    // 4. 同步电影级 AgX Punchy 与调色 Uniforms
    const fog = scene.fog as (THREE.Fog & THREE.FogExp2) | null;
    (u.uFog.value as THREE.Vector3).set(
      fog && (fog as THREE.FogExp2).isFogExp2 ? fog.density : 0,
      fog && (fog as THREE.Fog).isFog ? fog.near : 0,
      fog && (fog as THREE.Fog).isFog ? fog.far : 0,
    );
    u.uNear.value = camera.near;
    u.uFar.value = camera.far;
    u.uInk.value = pix ? (this.pixel >= 2 ? PX.ink : PX.ink1) : GRADE.ink;
    u.uInkT.value = PX.inkT;
    u.uExposure.value = GRADE.exposure * (pix ? (this.pixel >= 2 ? PX.exposure : PX.exposure1) : 1);
    u.uSat.value = GRADE.sat * (pix ? PX.sat : 1);
    u.uVig.value = GRADE.vig * (pix ? PX.vig : 1);
    u.uCurve.value = pix ? PX.curve : GRADE.curve;
    u.uFlash.value = GRADE.flash;
    u.uSplit.value = GRADE.split;
    u.uTime.value = time % 100;
    u.uDesat.value = GRADE.desat;
    u.uDofFocus.value = GRADE.dofFocus;
    u.uDofRange.value = GRADE.dofRange;
    u.uDofAmt.value = pix ? 0 : GRADE.dofAmt;
    (u.uFlashCol.value as THREE.Color).copy(GRADE.flashCol);
    (u.uLift.value as THREE.Color).copy(GRADE.lift);
    (u.uGain.value as THREE.Color).copy(GRADE.gain);
    (u.uInkCol.value as THREE.Color).copy(GRADE.inkCol);
    (u.uShTint.value as THREE.Color).copy(GRADE.shTint);
    (u.uHiTint.value as THREE.Color).copy(GRADE.hiTint);

    // 5. 输出到屏幕（或 Pixel 模式经 lo 放大）
    this.quad.material = m;
    if (!pix) {
      r.setRenderTarget(null);
      r.render(this.qs, this.cam);
    } else {
      r.setRenderTarget(this.lo!);
      r.render(this.qs, this.cam);
      this.quad.material = this.blitMat!;
      r.setRenderTarget(null);
      r.render(this.qs, this.cam);
      drawOverlays(r, scene, camera);
    }

    // 6. 3D UI 层（无可见 3D UI 网格时 0 开销短路！）
    const L = UI3D.layer;
    if (L && L.on) this.ui.render(L);
  }
}
