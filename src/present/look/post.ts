// Next-Gen Cinema Miniature Post Pipeline (worm-26):
// Scene → HDR MSAA target (+ depth)
//   → Pass 1 (HDR Light Pass): 16-tap Multi-Ring Horizon GTAO + 8-step Screen-Space Contact Shadows (SSCS) + 12-tap Volumetric Tyndall Sun God-Rays
//   → Pass 2: UnrealBloomPass (HDR bloom in-place on lightRt so water glints, god-ray cores & explosions bloom silkily)
//   → Pass 3 (Cinema Final Pass): 16-tap Golden-Angle Circular Tilt-Shift Macro Bokeh DoF + Blender 5.2 AgX Punchy Filmic Tone Mapping + Split-Tone + Micro-CA + Vignette + sRGB + Dither
// Pixel look (look/pixel.ts) stays intact on this.rt → this.lo → screen.
import * as THREE from 'three';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { PX, PXU, UI3D, pxLightsBegin, pxLightsEnd, liftOverlays, drawOverlays } from './pixel';
import { UiPass } from './uiPass';
import { UI_SCENE_GLSL, uiSceneUniforms, updateUiSceneUniforms } from './uiLook';
import { PADD } from '../engine/particles';

const VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** Pass 1 (Standard HDR): 16-tap Horizon GTAO + 8-step Screen-Space Contact Shadows (SSCS) + 12-tap Volumetric Sun God-Rays */
const LIGHT_FS = `
precision highp float;
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform vec2 uRes;
uniform float uNear, uFar;
uniform mat4 uProj, uInvProj;
uniform vec3 uSunViewDir;
uniform vec2 uGodRayUv;
uniform float uSscsAmt, uGodRayAmt, uSkyDepth, uTime;
uniform vec3 uGodRayCol;
varying vec2 vUv;

float lin(float d) {
  float z = d * 2.0 - 1.0;
  return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear));
}

// Interleaved Gradient Noise (Jorge Jimenez) — smoother than white noise, zero visible grain!
float ign(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

vec3 viewPosAt(vec2 uv, float rawD) {
  vec4 clip = vec4(uv * 2.0 - 1.0, rawD * 2.0 - 1.0, 1.0);
  vec4 vp = uInvProj * clip;
  return vp.xyz / max(vp.w, 1e-5);
}

void main() {
  vec3 col = texture2D(tColor, vUv).rgb;
  float raw0 = texture2D(tDepth, vUv).r;
  float d0 = lin(raw0);
  vec2 px = 1.0 / uRes;
  float dprScale = clamp(uRes.y / 640.0, 1.0, 2.5);
  float jitter = ign(gl_FragCoord.xy);

  // 1) 16-Tap Multi-Ring Horizon GTAO + 8-Step Screen-Space Contact Shadows (SSCS)
  if (raw0 < 0.99992 && d0 < uSkyDepth * 0.96) {
    vec3 P = viewPosAt(vUv, raw0);
    // 轮廓感知最近邻差分求精确视图空间法线（杜绝 2x2 块状边缘黑丝）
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

    // A) 16-tap 双环视野地平线 GTAO（法线投影 + 双边深度截断，近处缝隙立体丝滑、背景绝无黑晕）
    float aoRadiusPx = clamp(7.2 * dprScale * (7.5 / max(d0, 2.2)), 2.6, 12.0);
    float maxRange = clamp(d0 * 0.085, 0.16, 1.05);
    float ang0 = jitter * 6.2831853;
    float gtao = 0.0;
    for (int i = 0; i < 16; i++) {
      float fi = float(i);
      float a = ang0 + fi * 2.3999632; // 黄金角均匀分布
      float rNorm = (i < 8) ? (0.28 + 0.24 * fract(fi * 0.37)) : (0.58 + 0.42 * fract(fi * 0.61));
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
    gtao = clamp(gtao * 0.125, 0.0, 0.76) * distFade;
    // 电影级冷天青缝隙遮蔽（保持色彩清透，绝不发脏发黑！）
    col *= mix(vec3(1.0), vec3(0.45, 0.53, 0.70), gtao * 0.64);

    // B) 8-Step 真实太阳方向屏幕空间微接触阴影 (SSCS)：给帽檐/鸭嘴/腰带/枪管/草檐/油桶投下像素级锐利接触影！
    float sunFacing = smoothstep(0.06, 0.28, dot(N, uSunViewDir));
    if (uSscsAmt > 0.01 && sunFacing > 0.01) {
      float rayLen = clamp(d0 * 0.036, 0.085, 0.38);
      float minBias = clamp(d0 * 0.0026, 0.008, 0.050);
      float maxThick = clamp(d0 * 0.024, 0.068, 0.30);
      float sscs = 0.0;
      for (int s = 0; s < 8; s++) {
        float t = (float(s) + 0.35 + jitter * 0.65) / 8.0;
        vec3 sPos = P + uSunViewDir * (t * rayLen);
        vec4 sClip = uProj * vec4(sPos, 1.0);
        vec2 suv = sClip.xy / max(sClip.w, 1e-5) * 0.5 + 0.5;
        if (suv.x < 0.002 || suv.x > 0.998 || suv.y < 0.002 || suv.y > 0.998) break;
        float sRaw = texture2D(tDepth, suv).r;
        if (sRaw >= 0.99992) continue;
        float sampleDist = lin(sRaw);
        float rayDist = -sPos.z;
        float delta = rayDist - sampleDist;
        if (delta > minBias && delta < maxThick) {
          float occ = smoothstep(minBias, minBias * 2.2, delta) * (1.0 - smoothstep(maxThick * 0.52, maxThick, delta));
          occ *= (1.0 - t * 0.42);
          sscs = max(sscs, occ);
        }
      }
      sscs *= sunFacing * distFade * uSscsAmt;
      col *= mix(vec3(1.0), vec3(0.50, 0.58, 0.74), sscs * 0.56);
    }
  }

  // 2) 12-Tap 丁达尔阳光体积光束 (Volumetric Tyndall Sun God-Rays)：仅在远空与云隙洒下清澈金光，严禁给近景主角与战场盖上白雾！
  if (uGodRayAmt > 0.005) {
    float fgMask = smoothstep(uSkyDepth * 0.38, uSkyDepth * 0.92, d0);
    if (fgMask > 0.01) {
      vec2 toSun = uGodRayUv - vUv;
      float sunDist = length(toSun);
      vec2 rayVec = toSun * min(1.0, 0.55 / max(sunDist, 1e-4));
      vec2 stepUv = rayVec / 12.0;
      vec2 curUv = vUv + stepUv * jitter;
      float rayAcc = 0.0;
      float decay = 1.0;
      for (int i = 0; i < 12; i++) {
        curUv += stepUv;
        vec2 clampedUv = clamp(curUv, vec2(0.002), vec2(0.998));
        float ds = lin(texture2D(tDepth, clampedUv).r);
        float skyPass = smoothstep(uSkyDepth * 0.80, uSkyDepth * 0.98, ds);
        rayAcc += skyPass * decay;
        decay *= 0.87;
      }
      float radialAtten = exp(-sunDist * 2.35);
      float vertAtten = smoothstep(0.18, 0.58, vUv.y);
      float ang = atan(toSun.y, toSun.x);
      float shafts = 0.55 + 0.45 * (0.5 + 0.5 * sin(ang * 15.0 + uTime * 0.25)) * (0.55 + 0.45 * cos(ang * 27.0 - uTime * 0.18));
      float rayEnergy = pow(clamp(rayAcc / 6.4, 0.0, 1.15), 1.35) * radialAtten * vertAtten * shafts * fgMask;
      col += uGodRayCol * rayEnergy * uGodRayAmt;
    }
  }

  gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
}`;

const FS = (pixel: boolean) => `
precision highp float;
${pixel ? '#define PIXEL' : ''}
uniform sampler2D tColor; uniform sampler2D tDepth; uniform sampler2D tBloom; uniform vec2 uRes; uniform float uNear, uFar, uBloomCap;
uniform vec3 uFog; uniform float uBands; uniform float uInk, uInkT, uExposure, uSat, uVig, uFlash, uSplit, uTime, uDesat, uCurve; uniform vec3 uFlashCol, uLift, uGain, uInkCol, uShTint, uHiTint;
uniform float uDofFocus, uDofRange, uDofAmt;
varying vec2 vUv;
${UI_SCENE_GLSL}
float lin(float d){ float z = d * 2.0 - 1.0; return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear)); }
vec3 aces(vec3 x){ const float a=2.51,b=0.03,c=2.43,d=0.59,e=0.14; return clamp((x*(a*x+b))/(x*(c*x+d)+e),0.0,1.0); }

// Blender 5.2 AgX Punchy 电影胶片色调映射：高光暖金丝滑卷入奶油白，饱和橘/黄/红绝不发塑料荧光！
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
  // 1.32 透亮阳光曝光校准 + 真 AgX Punchy 压实黑阶（彻底消除灰蒙感，暗部沉实清澈、亮部奶油高光！）
  val = max(val * 1.32, vec3(1e-6));
  val = agx_mat * val;
  val = clamp(log2(val), min_ev, max_ev);
  val = (val - min_ev) / (max_ev - min_ev);
  val = agxContrastApprox(val);
  val = agx_mat_inv * val;
  val = clamp(val, 0.0, 1.0);
  // 锚定黑位去雾 + AgX Punchy 强反差胶片感（高通透宝石色泽、0 泛白灰纱）
  val = clamp((val - vec3(0.016)) / 0.984, 0.0, 1.0);
  val = pow(max(val, vec3(1e-6)), vec3(1.24));
  float luma = dot(val, vec3(0.2126, 0.7152, 0.0722));
  val = clamp(mix(vec3(luma), val, 1.30), 0.0, 1.0);
  // 转回线性空间供后续暗/亮部分离调色、暗角与精确 sRGB 编码使用
  return pow(val, vec3(2.2));
}

vec3 toSRGB(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1.0/2.4)) - 0.055, step(0.0031308, c)); }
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
  // chromatic split on big impacts (radial)
  vec2 dir = (vUv - 0.5) * uSplit * 0.012;
  dir = floor(dir * uRes + 0.5) * px;   // whole art pixels
  vec3 col = vec3(texture2D(tColor, vUv + dir).r, texture2D(tColor, vUv).g, texture2D(tColor, vUv - dir).b);
  // the bloom arrives separately: capped (big bursts never white the screen out) and stepped into bands (pixel halos)
  vec4 bt = texture2D(tBloom, vUv);   // UnrealBloom blends rgb × alpha (alpha = strength × mip weights), same here
  vec3 bl = min(bt.rgb * bt.a, vec3(uBloomCap)); float bm = max(bl.r, max(bl.g, bl.b));
  if (uBands > 0.5) {
    float bq = floor(bm * uBands / uBloomCap + 0.5) / uBands * uBloomCap;   // rounded, so the halo keeps its energy
    bq = max(bq, min(bm, 0.5 * uBloomCap / uBands));                         // the faint outer haze stays smooth
    col += bl * bq / max(bm, 1e-4);
  } else col += bl;   // 1× art pixels: a smooth halo (stepped bands read as rings at full resolution)
#else
  // 1) 克制光学微距散景景深（仅柔化极远景地平线，杜绝近视眼糊屏！）+ 4K 前景微反差锐化提透 (Clarity Pop)
  float lensCa = 0.00035 * smoothstep(0.45, 0.92, length((vUv - 0.5) * vec2(1.1, 1.0)));
  vec2 caDir = (vUv - 0.5) * (uSplit * 0.012 + lensCa);
  vec3 col;
  float centerCoc = (uDofAmt > 0.01) ? computeCoc(d0) * uDofAmt : 0.0;
  if (centerCoc > 0.03) {
    float maxRadPx = clamp(uRes.y / 320.0, 1.8, 3.6);
    float radPx = centerCoc * maxRadPx;
    float rot = ign(gl_FragCoord.xy) * 6.2831853;
    vec3 acc = texture2D(tColor, vUv).rgb;
    float wSum = 1.0;
    for (int i = 0; i < 16; i++) {
      float fi = float(i);
      float a = rot + fi * 2.3999632;
      float r = sqrt((fi + 0.5) / 16.0) * radPx;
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
    // 前景清晰区域注入 4K 局部微反差锐化 (HDR Clarity / Contrast-Adaptive Sharpen)，彻底扫除丝毫朦胧感！
    vec3 cL = texture2D(tColor, clamp(vUv - vec2(px.x, 0.0), vec2(0.001), vec2(0.999))).rgb;
    vec3 cR = texture2D(tColor, clamp(vUv + vec2(px.x, 0.0), vec2(0.001), vec2(0.999))).rgb;
    vec3 cU = texture2D(tColor, clamp(vUv + vec2(0.0, px.y), vec2(0.001), vec2(0.999))).rgb;
    vec3 cD = texture2D(tColor, clamp(vUv - vec2(0.0, px.y), vec2(0.001), vec2(0.999))).rgb;
    vec3 localAvg = (cL + cR + cU + cD) * 0.25;
    vec3 detail = clamp(col - localAvg, vec3(-0.22), vec3(0.22));
    col = max(col + detail * 0.32, vec3(0.0));
  }
#endif
  float dl = lin(texture2D(tDepth, vUv - vec2(px.x,0.0)).r), dr = lin(texture2D(tDepth, vUv + vec2(px.x,0.0)).r);
  float du = lin(texture2D(tDepth, vUv + vec2(0.0,px.y)).r), dd = lin(texture2D(tDepth, vUv - vec2(0.0,px.y)).r);
#ifdef PIXEL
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
  // 2) Exposure + Saturation + Blender 5.2 AgX Punchy Filmic Tone Map (Pixel mode keeps ACES)
  col *= uExposure;
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(l), col, uSat * (1.0 - uDesat));
#ifdef PIXEL
  col = aces(col);
#else
  col = agxPunchy(col);
#endif
  // 3) 暗部冷天蓝 / 高光暖金琥珀色温分离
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
  // vignette
  vec2 q = vUv - 0.5; q.x *= uRes.x / uRes.y * 0.75;
  col *= 1.0 - uVig * smoothstep(0.25, 0.85, length(q));
  // flash
  col = mix(col, uFlashCol, uFlash);
  col = toSRGB(clamp(col, 0.0, 1.0));
  col = separateUiBackground(col, vUv);
  col += (hash(vUv * uRes + uTime) - 0.5) / 255.0;   // dither against banding
  gl_FragColor = vec4(col, 1.0);
}`;
// the art buffer → screen: whole device pixels per art pixel, centred (the < 1 art px remainder is cropped evenly)
const BLIT_FS = `precision highp float; uniform sampler2D tLo; uniform vec2 uLoRes, uOff; uniform float uK;
void main(){ vec2 p = floor((gl_FragCoord.xy - uOff) / uK); gl_FragColor = texture2D(tLo, (clamp(p, vec2(0.0), uLoRes - 1.0) + 0.5) / uLoRes); }`;

export const GRADE = {
  ink: 0.0, exposure: 1.08, sat: 1.10, vig: 0.11, desat: 0, curve: 0.12,
  lift: new THREE.Color(0, 0, 0), gain: new THREE.Color(1.02, 1.005, 0.985), inkCol: new THREE.Color(0.05, 0.03, 0.08),
  shTint: new THREE.Color(0.91, 0.95, 1.04), hiTint: new THREE.Color(1.035, 1.0, 0.935),
  flash: 0, flashCol: new THREE.Color(1, 1, 1), split: 0,
  bloomStrength: 0.15, bloomRadius: 0.35, bloomThreshold: 1.38,
  // 次世代微缩电影镜头与体积光实时控制参数（由 show.ts 按场景自动同步！）
  dofFocus: 4.2,
  dofRange: 2.9,
  dofAmt: 0.48,
  sscsAmt: 0.72,
  godRayAmt: 0.14,
  godRayUv: new THREE.Vector2(0.16, 0.86),
  godRayCol: new THREE.Color(0xffe6a6),
  skyDepth: 17.5,
};

const uniforms = () => ({
  ...uiSceneUniforms(),
  tColor: { value: null as THREE.Texture | null }, tDepth: { value: null as THREE.Texture | null }, tBloom: { value: null as THREE.Texture | null }, uBloomCap: { value: 0.7 }, uBands: { value: 6 }, uRes: { value: new THREE.Vector2(4, 4) }, uNear: { value: 0.1 }, uFar: { value: 400 },
  uInk: { value: 0 }, uInkT: { value: 0.05 }, uFog: { value: new THREE.Vector3() }, uExposure: { value: 1 }, uSat: { value: 1 }, uVig: { value: 0.5 }, uFlash: { value: 0 }, uSplit: { value: 0 }, uTime: { value: 0 }, uDesat: { value: 0 }, uCurve: { value: 0 },
  uFlashCol: { value: new THREE.Color() }, uLift: { value: new THREE.Color() }, uGain: { value: new THREE.Color(1, 1, 1) }, uInkCol: { value: new THREE.Color() },
  uShTint: { value: new THREE.Color(0.96, 0.985, 1.03) }, uHiTint: { value: new THREE.Color(1.02, 1.0, 0.955) },
  uDofFocus: { value: 4.2 }, uDofRange: { value: 1.85 }, uDofAmt: { value: 0.0 },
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

/** the art rows at pixel size 1 on a high-density screen (2× ≈ 450 rows, 3× ≈ 300): a 1080p desktop window's look */
export const PX_ROWS = 900;
export class Post {
  rt: THREE.WebGLRenderTarget;
  /** HDR Lighting Pass target (GTAO + SSCS + God-Rays + Bloom before Bokeh DoF & AgX) */
  lightRt: THREE.WebGLRenderTarget;
  lightMat: THREE.ShaderMaterial;
  lightScene = new THREE.Scene();
  bloom: UnrealBloomPass; mat: THREE.ShaderMaterial; quad: THREE.Mesh; cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); qs = new THREE.Scene();
  /** pixel look: the final pass of the standard look and of the pixel look, the low-res LDR target and the upscale */
  matStd: THREE.ShaderMaterial; matPx: THREE.ShaderMaterial; lo: THREE.WebGLRenderTarget; blit: THREE.ShaderMaterial; bs = new THREE.Scene();
  /** art pixel size in CSS px (0 = standard look) */
  pixel = 0;
  /** MSAA samples the GPU allows on the HDR targets (0 = none: no WebGL2 / no float colour buffers) */
  readonly msaa: number;
  /** the UI-layer 3D scene at native resolution (look/uiPass.ts) */
  ui: UiPass;
  private size = { w: 4, h: 4, dpr: 1 };
  constructor(private renderer: THREE.WebGLRenderer) {
    const cap = renderer.capabilities, ext = renderer.extensions;
    this.msaa = cap.isWebGL2 && (ext.has('EXT_color_buffer_float') || ext.has('EXT_color_buffer_half_float')) ? Math.min(4, cap.maxSamples || 0) : 0;
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(4, 4), samples: 0 });
    this.rt.depthTexture.type = THREE.UnsignedIntType;
    this.lightRt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, stencilBuffer: false, generateMipmaps: false });
    this.lightMat = new THREE.ShaderMaterial({
      vertexShader: VS,
      fragmentShader: LIGHT_FS,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tColor: { value: this.rt.texture },
        tDepth: { value: this.rt.depthTexture },
        uRes: { value: new THREE.Vector2(4, 4) },
        uNear: { value: 0.1 },
        uFar: { value: 400 },
        uProj: { value: new THREE.Matrix4() },
        uInvProj: { value: new THREE.Matrix4() },
        uSunViewDir: { value: new THREE.Vector3(-0.45, 0.72, 0.52).normalize() },
        uGodRayUv: { value: new THREE.Vector2(0.18, 0.84) },
        uSscsAmt: { value: 0.68 },
        uGodRayAmt: { value: 0.30 },
        uSkyDepth: { value: 17.5 },
        uTime: { value: 0 },
        uGodRayCol: { value: new THREE.Color(0xffe6ad) },
      },
    });
    const lq = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.lightMat);
    lq.frustumCulled = false;
    this.lightScene.add(lq);

    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), GRADE.bloomStrength, GRADE.bloomRadius, GRADE.bloomThreshold);
    const mk = (pixel: boolean) => {
      const u = uniforms();
      u.tColor.value = pixel ? this.rt.texture : this.lightRt.texture;
      u.tDepth.value = this.rt.depthTexture;
      return new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS(pixel), depthTest: false, depthWrite: false, uniforms: u });
    };
    this.matStd = this.mat = mk(false); this.matPx = mk(true);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); this.quad.frustumCulled = false; this.qs.add(this.quad);
    this.lo = new THREE.WebGLRenderTarget(4, 4, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, generateMipmaps: false });
    this.blit = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: BLIT_FS, depthTest: false, depthWrite: false,
      uniforms: { tLo: { value: this.lo.texture }, uLoRes: { value: new THREE.Vector2(4, 4) }, uOff: { value: new THREE.Vector2() }, uK: { value: 2 } } });
    const bq = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.blit); bq.frustumCulled = false; this.bs.add(bq);
    this.ui = new UiPass(renderer, this.msaa);
  }
  setSize(w: number, h: number, dpr: number) {
    this.size = { w, h, dpr };
    const W = Math.max(1, Math.round(w * dpr)), H = Math.max(1, Math.round(h * dpr));
    const msx = dpr >= 1.75 ? Math.min(2, this.msaa) : this.msaa, ms = this.pixel <= 1 ? msx : 0;
    if (this.rt.samples !== ms) { this.rt.samples = ms; this.rt.dispose(); }
    if (this.pixel > 0) {
      const k = dpr < 1.5 ? this.pixel * dpr : Math.max(1, H * this.pixel / PX_ROWS), Wa = Math.max(1, Math.ceil(W / k)), Ha = Math.max(1, Math.ceil(H / k));
      this.rt.setSize(Wa, Ha); this.lo.setSize(Wa, Ha); this.bloom.setSize(Wa, Ha);
      (this.matPx.uniforms.uRes.value as THREE.Vector2).set(Wa, Ha);
      const bu = this.blit.uniforms; (bu.uLoRes.value as THREE.Vector2).set(Wa, Ha); bu.uK.value = k; (bu.uOff.value as THREE.Vector2).set((W - Wa * k) / 2, (H - Ha * k) / 2);
      PXU.uArtH.value = Ha;
    } else {
      this.rt.setSize(W, H); this.lightRt.setSize(W, H); this.bloom.setSize(Math.round(W / 2), Math.round(H / 2));
      PXU.uArtH.value = H;
    }
    (this.lightMat.uniforms.uRes.value as THREE.Vector2).set(W, H);
    (this.matStd.uniforms.uRes.value as THREE.Vector2).set(W, H);
    this.ui.setSize(W, H, msx);
  }
  /** switch the pixel look (0 = standard, else CSS px per art pixel) */
  setPixel(n: number) { if (n === this.pixel) return; this.pixel = n; this.setSize(this.size.w, this.size.h, this.size.dpr); }
  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, time: number) {
    const r = this.renderer, pix = this.pixel > 0, m = pix ? this.matPx : this.matStd, u = m.uniforms;
    updateUiSceneUniforms(u, !!UI3D.layer?.on);
    const busy = pix ? Math.min(1, Math.max(0, ((PADD?.n ?? 0) - 450) / 900)) : 0;
    r.setRenderTarget(this.rt); r.clear();
    if (pix) { pxLightsBegin(scene); liftOverlays(scene); }
    r.render(scene, camera);
    if (pix) pxLightsEnd();

    this.bloom.strength = GRADE.bloomStrength * (1 - PX.busyDim * busy); this.bloom.radius = GRADE.bloomRadius; this.bloom.threshold = GRADE.bloomThreshold;
    (this.bloom as unknown as { copyUniforms: Record<string, THREE.IUniform> }).copyUniforms.opacity.value = pix ? 0 : 1;

    if (!pix) {
      // 自动同步当前活跃主阴影光方向到视图空间，保证 SSCS 接触阴影与 2048px 阴影贴图 100% 物理对齐
      const lu = this.lightMat.uniforms;
      const sun = findActiveShadowSun(scene);
      if (sun) {
        sun.getWorldPosition(_tmpSunPos);
        sun.target.getWorldPosition(_tmpSunTgt);
        _tmpSunDir.subVectors(_tmpSunPos, _tmpSunTgt).normalize().transformDirection(camera.matrixWorldInverse).normalize();
        (lu.uSunViewDir.value as THREE.Vector3).copy(_tmpSunDir);
      }
      lu.uNear.value = camera.near;
      lu.uFar.value = camera.far;
      (lu.uProj.value as THREE.Matrix4).copy(camera.projectionMatrix);
      (lu.uInvProj.value as THREE.Matrix4).copy(camera.projectionMatrixInverse);
      (lu.uGodRayUv.value as THREE.Vector2).copy(GRADE.godRayUv);
      (lu.uGodRayCol.value as THREE.Color).copy(GRADE.godRayCol);
      lu.uSscsAmt.value = GRADE.sscsAmt;
      lu.uGodRayAmt.value = GRADE.godRayAmt;
      lu.uSkyDepth.value = GRADE.skyDepth;
      lu.uTime.value = time % 100;

      // Pass 1: HDR 屏幕空间光照增强（GTAO + SSCS + 丁达尔光束）→ lightRt
      r.setRenderTarget(this.lightRt);
      r.render(this.lightScene, this.cam);
      // Pass 2: HDR Bloom 原地叠加到 lightRt
      this.bloom.render(r, null as unknown as THREE.WebGLRenderTarget, this.lightRt, 0, false);
    } else {
      this.bloom.render(r, null as unknown as THREE.WebGLRenderTarget, this.rt, 0, false);
      u.tBloom.value = (this.bloom as unknown as { renderTargetsHorizontal: THREE.WebGLRenderTarget[] }).renderTargetsHorizontal[0].texture; u.uBloomCap.value = PX.bloomCap; u.uBands.value = this.pixel >= 2 ? PX.bands : 0;
    }

    const fog = scene.fog as (THREE.Fog & THREE.FogExp2) | null;
    (u.uFog.value as THREE.Vector3).set(fog && (fog as THREE.FogExp2).isFogExp2 ? fog.density : 0, fog && (fog as THREE.Fog).isFog ? fog.near : 0, fog && (fog as THREE.Fog).isFog ? fog.far : 0);
    u.uNear.value = camera.near; u.uFar.value = camera.far; u.uInk.value = pix ? (this.pixel >= 2 ? PX.ink : PX.ink1) : GRADE.ink; u.uInkT.value = PX.inkT;
    u.uExposure.value = GRADE.exposure * (pix ? (this.pixel >= 2 ? PX.exposure : PX.exposure1) : 1); u.uSat.value = GRADE.sat * (pix ? PX.sat : 1); u.uVig.value = GRADE.vig * (pix ? PX.vig : 1); u.uCurve.value = pix ? PX.curve : GRADE.curve;
    u.uFlash.value = GRADE.flash; u.uSplit.value = GRADE.split; u.uTime.value = time % 100; u.uDesat.value = GRADE.desat;
    u.uDofFocus.value = GRADE.dofFocus; u.uDofRange.value = GRADE.dofRange; u.uDofAmt.value = pix ? 0 : GRADE.dofAmt;
    (u.uFlashCol.value as THREE.Color).copy(GRADE.flashCol); (u.uLift.value as THREE.Color).copy(GRADE.lift); (u.uGain.value as THREE.Color).copy(GRADE.gain); (u.uInkCol.value as THREE.Color).copy(GRADE.inkCol);
    (u.uShTint.value as THREE.Color).copy(GRADE.shTint); (u.uHiTint.value as THREE.Color).copy(GRADE.hiTint);
    this.quad.material = m;
    if (!pix) { r.setRenderTarget(null); r.render(this.qs, this.cam); }
    else {
      r.setRenderTarget(this.lo); r.render(this.qs, this.cam);
      r.setRenderTarget(null); r.render(this.bs, this.cam);
      drawOverlays(r, scene, camera);
    }
    const L = UI3D.layer; if (L && L.on) this.ui.render(L);
  }
}
