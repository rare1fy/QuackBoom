// 《嘎嘎乱炸》潮玩倒角体素 PBR 材质与程序化 HDR 环境光照管线（PMREMGenerator IBL + 逐顶点 Roughness/Metalness + 软陶暖光 + 软接触 AO 投影）
// 零外部 HDR 贴图依赖，100% 离线单文件运行；完美融合 VoxChar 倒角潮玩/盲盒体素块与《逃离鸭科夫》级哑光软陶/黄铜/烤漆光影质感。
import * as THREE from 'three';
import { GL } from '../engine/world';
import type { BiomeId } from '../../core/worm/data';

const envCache = new Map<string, THREE.WebGLRenderTarget>();
let pmremGen: THREE.PMREMGenerator | null = null;
let lastRenderer: THREE.WebGLRenderer | null = null;

interface StudioDomeCfg {
  zenith: number;
  horizon: number;
  ground: number;
  sunCol: number;
  sunDir: [number, number, number];
  rimCol: number;
  bounceCol: number;
}

const BIOME_ENV_CFG: Record<BiomeId | 'ui', StudioDomeCfg> = {
  meadow: {
    zenith: 0x3a7dd4,
    horizon: 0xfbe8cc,
    ground: 0x8f5538,
    sunCol: 0xffe8c8,
    sunDir: [-0.45, 0.74, 0.50],
    rimCol: 0x9cd8ff,
    bounceCol: 0xc27a4e,
  },
  rust: {
    zenith: 0x2a4e78,
    horizon: 0xf4b67c,
    ground: 0x5c3c28,
    sunCol: 0xffe0b8,
    sunDir: [0.48, 0.68, 0.54],
    rimCol: 0x94caf2,
    bounceCol: 0xc9703c,
  },
  magma: {
    zenith: 0x2c1440,
    horizon: 0xf07234,
    ground: 0x591e14,
    sunCol: 0xffd092,
    sunDir: [0.18, 0.72, 0.66],
    rimCol: 0xff9d56,
    bounceCol: 0xd95224,
  },
  ui: {
    zenith: 0x5882b8,
    horizon: 0xfce9cf,
    ground: 0x8a5438,
    sunCol: 0xffebd0,
    sunDir: [-0.42, 0.72, 0.56],
    rimCol: 0xa4d8ff,
    bounceCol: 0xc88254,
  },
};

/** 程序化构建带 HDR 高光软灯箱与海天反射梯度的离屏球幕，供 PMREMGenerator 烘焙真实物理环境反射贴图 */
function bakeEnvTarget(key: BiomeId | 'ui'): THREE.Texture | null {
  const renderer = GL.renderer;
  if (!renderer) return null;
  if (lastRenderer !== renderer) {
    pmremGen?.dispose();
    pmremGen = new THREE.PMREMGenerator(renderer);
    pmremGen.compileCubemapShader();
    envCache.clear();
    lastRenderer = renderer;
  }
  const hit = envCache.get(key);
  if (hit) return hit.texture;

  const cfg = BIOME_ENV_CFG[key];
  const isUiEnv = key === 'ui';
  const envScene = new THREE.Scene();

  const skyGeo = new THREE.SphereGeometry(60, 24, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    toneMapped: false,
    uniforms: {
      uZenith: { value: new THREE.Color(cfg.zenith).multiplyScalar(isUiEnv ? 0.85 : 1.05) },
      uHorizon: { value: new THREE.Color(cfg.horizon).multiplyScalar(isUiEnv ? 0.95 : 1.18) },
      uGround: { value: new THREE.Color(cfg.ground).multiplyScalar(0.68) },
      uSunCol: { value: new THREE.Color(cfg.sunCol).multiplyScalar(isUiEnv ? 2.4 : 3.8) },
      uSunDir: { value: new THREE.Vector3(...cfg.sunDir).normalize() },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uZenith, uHorizon, uGround, uSunCol, uSunDir;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        vec3 col = d.y >= 0.0
          ? mix(uHorizon, uZenith, pow(clamp(d.y, 0.0, 1.0), 0.58))
          : mix(uHorizon * 0.72, uGround, pow(clamp(-d.y, 0.0, 1.0), 0.45));
        float sunDot = max(0.0, dot(d, uSunDir));
        col += uSunCol * (pow(sunDot, 64.0) * 1.15 + pow(sunDot, 8.0) * 0.14);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  envScene.add(new THREE.Mesh(skyGeo, skyMat));

  // 宽大柔光摄影棚反射板（哑光体素软陶柔润过渡 + 亮黄铜/护目镜清透高光）
  const softboxGeo = new THREE.PlaneGeometry(32, 20);
  const keyCardMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(cfg.sunCol).multiplyScalar(isUiEnv ? 1.45 : 1.95),
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const keyCard = new THREE.Mesh(softboxGeo, keyCardMat);
  keyCard.position.set(cfg.sunDir[0] * 32, 24, 22);
  keyCard.lookAt(0, 0, 0);
  envScene.add(keyCard);

  const rimCardMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(cfg.rimCol).multiplyScalar(isUiEnv ? 1.02 : 1.42),
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const rimCard = new THREE.Mesh(softboxGeo, rimCardMat);
  rimCard.position.set(-cfg.sunDir[0] * 28, 18, -24);
  rimCard.lookAt(0, 0, 0);
  envScene.add(rimCard);

  const bounceMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(cfg.bounceCol).multiplyScalar(isUiEnv ? 0.95 : 1.15),
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const bounceCard = new THREE.Mesh(softboxGeo, bounceMat);
  bounceCard.position.set(0, -24, 12);
  bounceCard.lookAt(0, 0, 0);
  envScene.add(bounceCard);

  const rt = pmremGen!.fromScene(envScene, 0.04);
  envCache.set(key, rt);

  skyGeo.dispose();
  skyMat.dispose();
  softboxGeo.dispose();
  keyCardMat.dispose();
  rimCardMat.dispose();
  bounceMat.dispose();

  return rt.texture;
}

/** 为主战场与 3D UI 场景同步挂载 PBR IBL 环境反射贴图 */
export function applyBiomePbrEnv(worldScene: THREE.Scene, biome: BiomeId, uiScene?: THREE.Scene): void {
  const worldEnv = bakeEnvTarget(biome);
  if (worldEnv) {
    worldScene.environment = worldEnv;
  }
  if (uiScene && !uiScene.environment) {
    const uiEnv = bakeEnvTarget('ui');
    if (uiEnv) uiScene.environment = uiEnv;
  }
}

// ================================================================ 角色与武器三模 GPU 质感实时切换（0=原版体素 | 1=圆角潮玩 | 2=圆胖盲盒）

export type ActorRoundMode = 'bevel' | 'plush' | 'sharp';

export const ACTOR_ROUND = {
  mode: 'bevel' as ActorRoundMode,
  uMode: { value: 1.0 },
};

export function setActorRoundMode(mode: ActorRoundMode): ActorRoundMode {
  ACTOR_ROUND.mode = mode;
  ACTOR_ROUND.uMode.value = mode === 'sharp' ? 0.0 : mode === 'bevel' ? 1.0 : 2.0;
  return mode;
}

export function cycleActorRoundMode(): ActorRoundMode {
  const next: ActorRoundMode =
    ACTOR_ROUND.mode === 'bevel' ? 'plush' : ACTOR_ROUND.mode === 'plush' ? 'sharp' : 'bevel';
  return setActorRoundMode(next);
}

export function getActorRoundLabel(mode: ActorRoundMode = ACTOR_ROUND.mode): string {
  return mode === 'bevel' ? '卡通潮玩' : mode === 'plush' ? '盲盒卡通' : '硬核体素';
}

// ================================================================ 逐顶点 PBR 材质属性（aPbr = [roughness, metalness]）

export interface PbrVertexMatOpts {
  flatShading?: boolean;
  envMapIntensity?: number;
  rimStrength?: number;
  rimColor?: number;
  defaultRoughness?: number;
  defaultMetalness?: number;
  boxUvBevel?: boolean;
}

const sharedPbrCache = new Map<string, THREE.MeshStandardMaterial>();

/**
 * 获取支持顶点色 + 逐顶点 `aPbr(roughness, metalness)` 属性的共享 PBR 材质。
 * 若开启 `boxUvBevel`，自动利用 `aUnitBox` 对武器块体做丝滑圆角法线倒角。
 */
export function getSharedPbrMat(opts: PbrVertexMatOpts = {}): THREE.MeshStandardMaterial {
  const flat = !!opts.flatShading;
  const envI = opts.envMapIntensity ?? 0.72;
  const rimS = opts.rimStrength ?? 0.16;
  const rimHex = opts.rimColor ?? 0xd8eeff;
  const defR = opts.defaultRoughness ?? 0.58;
  const defM = opts.defaultMetalness ?? 0.06;
  const boxBev = !!opts.boxUvBevel;
  const key = `${flat ? 1 : 0}|${envI.toFixed(2)}|${rimS.toFixed(2)}|${rimHex}|${defR.toFixed(2)}|${defM.toFixed(2)}|${boxBev ? 1 : 0}`;
  const hit = sharedPbrCache.get(key);
  if (hit) return hit;

  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 1.0,
    metalness: 1.0,
    envMapIntensity: envI,
    flatShading: flat,
  });

  const rimCol = new THREE.Color(rimHex);
  mat.onBeforeCompile = sh => {
    sh.uniforms.uRimCol = { value: rimCol };
    sh.uniforms.uRimS = { value: rimS };
    sh.uniforms.uRoundMode = ACTOR_ROUND.uMode;
    sh.vertexShader =
      (boxBev ? 'attribute vec3 aUnitBox;\nvarying vec3 vUnitBox;\nvarying mat3 vNrmMat;\n' : '') +
      'attribute vec2 aPbr;\nvarying vec2 vPbr;\n' +
      sh.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n vPbr = aPbr;' +
          (boxBev ? '\n vUnitBox = aUnitBox;\n vNrmMat = normalMatrix;' : ''),
      );
    let frag =
      (boxBev ? 'varying vec3 vUnitBox;\nvarying mat3 vNrmMat;\n' : '') +
      'varying vec2 vPbr;\nuniform vec3 uRimCol;\nuniform float uRimS;\nuniform float uRoundMode;\n' +
      sh.fragmentShader;
    if (boxBev) {
      frag = frag.replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        if (uRoundMode > 0.5 && length(vUnitBox) > 0.1) {
          float bw = uRoundMode > 1.5 ? 0.42 : 0.28;
          vec3 edgeD = max(abs(vUnitBox) - (1.0 - bw), vec3(0.0)) / bw;
          vec3 sgn = sign(vUnitBox) * sin(clamp(edgeD, 0.0, 1.0) * 1.5707963);
          if (length(sgn) > 0.01) {
            vec3 roundViewN = normalize(vNrmMat * normalize(sgn + 1e-5));
            normal = normalize(mix(normal, roundViewN, uRoundMode > 1.5 ? 0.85 : 0.72));
          }
        }`,
      );
    }
    sh.fragmentShader = frag
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        vec2 pbrRM = (vPbr.x + vPbr.y < 0.001) ? vec2(${defR.toFixed(3)}, ${defM.toFixed(3)}) : vPbr;
        roughnessFactor = clamp(pbrRM.x, 0.05, 1.0);`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        vec2 pbrRM2 = (vPbr.x + vPbr.y < 0.001) ? vec2(${defR.toFixed(3)}, ${defM.toFixed(3)}) : vPbr;
        metalnessFactor = clamp(pbrRM2.y, 0.0, 1.0);`,
      )
      .replace(
        '#include <opaque_fragment>',
        `{
          vec3 nV = normalize(normal);
          vec3 vDir = normalize(vViewPosition);
          float nDotV = clamp(dot(nV, vDir), 0.0, 1.0);
          ${
            boxBev
              ? `
          // 武器同步肖像级 3/4 左上英雄光赛璐璐三段色阶 + 干净硬倒角亮边 + 暗棱细描边
          vec3 baseAlb = max(diffuseColor.rgb, vec3(0.02));
          float heroDot = dot(nV, normalize(vec3(-0.56, 0.66, 0.50)));
          float bMid = smoothstep(-0.08, 0.06, heroDot);
          float bHi  = smoothstep(0.42, 0.56, heroDot);
          float warmK = clamp((baseAlb.r - baseAlb.b) * 1.45, 0.0, 1.0);
          vec3 shTint = mix(vec3(0.54, 0.59, 0.80), vec3(0.76, 0.46, 0.36), warmK);
          vec3 celDiff = mix(baseAlb * shTint, mix(baseAlb * 0.94, baseAlb * vec3(1.16, 1.13, 1.06), bHi), bMid);
          vec3 specRaw = reflectedLight.directSpecular + reflectedLight.indirectSpecular * 0.45;
          float spLum = dot(specRaw, vec3(0.3, 0.6, 0.1));
          float spStep = smoothstep(0.14, 0.22, spLum);
          vec3 celSpec = (specRaw / max(spLum, 0.01)) * spStep * (0.20 + 0.32 * metalnessFactor);
          vec3 celOut = celDiff + celSpec;
          if (length(vUnitBox) > 0.1) {
            vec3 ub = abs(vUnitBox);
            float m1 = max(ub.x, max(ub.y, ub.z));
            float m2 = ub.x + ub.y + ub.z - m1 - min(ub.x, min(ub.y, ub.z));
            float edgeBand = smoothstep(0.80, 0.95, m2);
            float topLit = smoothstep(-0.08, 0.42, heroDot);
            celOut += mix(baseAlb * 0.32, vec3(0.36, 0.34, 0.28), 0.35) * edgeBand * topLit;
            celOut = mix(celOut, vec3(0.06, 0.04, 0.11), edgeBand * (1.0 - topLit) * 0.58);
          }
          float rimStep = smoothstep(0.60, 0.72, 1.0 - nDotV) * smoothstep(-0.05, 0.5, nV.y);
          celOut += vec3(1.0, 0.97, 0.90) * rimStep * 0.18;
          outgoingLight = mix(outgoingLight, celOut, 0.92);
          `
              : `
          float fres = pow(1.0 - nDotV, 3.0);
          outgoingLight += uRimCol * fres * uRimS * (0.4 + 0.6 * diffuseColor.rgb);
          `
          }
        }
        #include <opaque_fragment>`,
      );
  };
  mat.customProgramCacheKey = () => `worm_pbr_vc_${key}`;
  mat.userData.shared = true;
  sharedPbrCache.set(key, mat);
  return mat;
}

export interface ActorPbrMaterial extends THREE.MeshStandardMaterial {
  roastUniform: { value: number };
}

/**
 * 为每只倒角体素大鹅 / 肥鸭创建专属的《逃离鸭科夫》暖光软陶 × 潮玩倒角体素 PBR 材质：
 * - 支持 VoxChar 凸棱倒角高光（bevel）/ 保体积圆胖盲盒（plush）/ 原版硬棱体素（sharp）三档秒切；
 * - 注入 Duckov 暖赤陶三色大地反弹光（#ad6444）、非金属柔光 Wrap 与定向侧上轮廓光（EdgeLight），令体素潮玩呈现高级哑光软陶手办质感；
 * - 受创烤焦（uRoast）时自动呈现油亮诱人的脆皮烤鸭/烧鹅釉面高光。
 */
export function createActorPbrMat(isUi = false): ActorPbrMaterial {
  const roastUniform = { value: 0 };
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 1.0,
    metalness: 1.0,
    envMapIntensity: isUi ? 0.58 : 0.76,
  }) as ActorPbrMaterial;
  mat.roastUniform = roastUniform;

  const rimCol = new THREE.Color(0xfff1dc);
  const groundBounce = new THREE.Color(0xae6544);
  mat.onBeforeCompile = sh => {
    sh.uniforms.uRoast = roastUniform;
    sh.uniforms.uRimCol = { value: rimCol };
    sh.uniforms.uGroundBounce = { value: groundBounce };
    sh.uniforms.uRoundMode = ACTOR_ROUND.uMode;
    sh.vertexShader =
      'attribute vec2 aPbr;\nattribute vec2 aVox;\nattribute vec2 aSize;\nattribute vec4 aOpen;\nattribute vec3 aBevelPos;\nattribute vec3 aSmoothPos;\nattribute vec3 aSmoothNrm;\nuniform float uRoundMode;\nvarying vec2 vPbr;\nvarying vec2 vVox;\nvarying vec2 vSize;\nvarying vec4 vOpen;\nvarying vec3 vViewT1;\nvarying vec3 vViewT2;\nvarying vec3 vWorldNrm;\n' +
      sh.vertexShader
        .replace(
          '#include <beginnormal_vertex>',
          `#include <beginnormal_vertex>
          vec3 rawFaceN = objectNormal;
          vec3 objT1 = abs(rawFaceN.x) > 0.5 ? vec3(0.0, 1.0, 0.0) : (abs(rawFaceN.y) > 0.5 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0));
          vec3 objT2 = abs(rawFaceN.x) > 0.5 ? vec3(0.0, 0.0, 1.0) : (abs(rawFaceN.y) > 0.5 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0));
          vViewT1 = normalize(normalMatrix * objT1);
          vViewT2 = normalize(normalMatrix * objT2);
          if (uRoundMode > 1.5 && length(aSmoothNrm) > 0.1) {
            objectNormal = normalize(aSmoothNrm);
          }
          vWorldNrm = normalize(mat3(modelMatrix) * objectNormal);`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          if (uRoundMode > 1.5 && length(aSmoothNrm) > 0.1) {
            transformed = aSmoothPos;
          } else if (uRoundMode > 0.5 && length(aSmoothNrm) > 0.1) {
            transformed = aBevelPos;
          }
          vPbr = aPbr;
          vVox = aVox;
          vSize = aSize;
          vOpen = aOpen;`,
        );
    sh.fragmentShader =
      'varying vec2 vPbr;\nvarying vec2 vVox;\nvarying vec2 vSize;\nvarying vec4 vOpen;\nvarying vec3 vViewT1;\nvarying vec3 vViewT2;\nvarying vec3 vWorldNrm;\nuniform float uRoast;\nuniform vec3 uRimCol;\nuniform vec3 uGroundBounce;\nuniform float uRoundMode;\n' +
      sh.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float voxTx = 0.0;
          float voxTy = 0.0;
          float voxBevMask = 0.0;
          float voxOpenEdge = 0.0;
          if (vSize.x > 0.01) {
            float bevW = uRoundMode > 1.5 ? 0.24 : 0.34;
            if (uRoundMode > 0.5) {
              if (vOpen.x > 0.5 && vVox.x < bevW) {
                voxTx = -sin(((bevW - vVox.x) / bevW) * 1.5707963);
              } else if (vOpen.y > 0.5 && (vSize.x - vVox.x) < bevW) {
                voxTx = sin(((bevW - (vSize.x - vVox.x)) / bevW) * 1.5707963);
              }
              if (vOpen.z > 0.5 && vVox.y < bevW) {
                voxTy = -sin(((bevW - vVox.y) / bevW) * 1.5707963);
              } else if (vOpen.w > 0.5 && (vSize.y - vVox.y) < bevW) {
                voxTy = sin(((bevW - (vSize.y - vVox.y)) / bevW) * 1.5707963);
              }
              voxBevMask = clamp(length(vec2(voxTx, voxTy)), 0.0, 1.0);
            }
            // 严禁在共面内接缝(vOpen==0)画网格！仅在真实 3D 外凸 90° 几何棱边(vOpen==1)画手绘亮倒角/暗勾线！
            float dOpen = 1.0;
            if (vOpen.x > 0.5) dOpen = min(dOpen, vVox.x);
            if (vOpen.y > 0.5) dOpen = min(dOpen, vSize.x - vVox.x);
            if (vOpen.z > 0.5) dOpen = min(dOpen, vVox.y);
            if (vOpen.w > 0.5) dOpen = min(dOpen, vSize.y - vVox.y);
            voxOpenEdge = 1.0 - smoothstep(0.02, 0.14, dOpen);
          }
          if (uRoundMode > 1.5) {
            diffuseColor.rgb = mix(diffuseColor.rgb, pow(max(diffuseColor.rgb, vec3(0.001)), vec3(0.88)), 0.35);
          }`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          if (uRoundMode > 0.5 && (abs(voxTx) + abs(voxTy) > 0.001)) {
            float tiltStrength = uRoundMode > 1.5 ? 0.28 : 0.72;
            normal = normalize(normal + tiltStrength * (voxTx * normalize(vViewT1) + voxTy * normalize(vViewT2)));
          }`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          vec2 pm = (vPbr.x + vPbr.y < 0.001) ? vec2(0.76, 0.02) : vPbr;
          float baseR = uRoundMode > 1.5 ? mix(pm.x, 0.50, 0.25) : pm.x;
          float rGlaze = mix(baseR, min(baseR, 0.20), clamp(uRoast, 0.0, 1.0) * 0.85);
          roughnessFactor = clamp(rGlaze, 0.08, 0.98);`,
        )
        .replace(
          '#include <metalnessmap_fragment>',
          `#include <metalnessmap_fragment>
          vec2 pm2 = (vPbr.x + vPbr.y < 0.001) ? vec2(0.76, 0.02) : vPbr;
          metalnessFactor = clamp(pm2.y, 0.0, 1.0);`,
        )
        .replace(
          '#include <opaque_fragment>',
          `{
            vec3 nView = normalize(normal);
            vec3 vDir = normalize(vViewPosition);
            float nDotV = clamp(dot(nView, vDir), 0.0, 1.0);
            vec2 pm3 = (vPbr.x + vPbr.y < 0.001) ? vec2(0.76, 0.02) : vPbr;
            vec3 baseAlb = max(diffuseColor.rgb, vec3(0.02));
            float albLum = max(dot(baseAlb, vec3(0.299, 0.587, 0.114)), 0.05);

            // 1. 1:1 肖像级 3/4 左上英雄主光三段赛璐璐卡通色阶（顶面最亮 + 正面干净亮色 + 右侧/底面清透色彩偏移阴影，绝不平淡！）
            vec3 heroKeyV = normalize(vec3(-0.56, 0.66, 0.50));
            float heroDot = dot(nView, heroKeyV);
            // 结合真实阴影贴图可见度，令头盔檐/武器投下的阴影同样干净利落
            float directLum = dot(reflectedLight.directDiffuse, vec3(0.299, 0.587, 0.114)) / albLum;
            float castVis = smoothstep(0.03, 0.16, directLum);
            float celVal = heroDot * (0.45 + 0.55 * castVis) - (1.0 - castVis) * 0.35;

            float bMid = smoothstep(-0.08, 0.06, celVal);
            float bHi  = smoothstep(0.42, 0.56, celVal);

            // 2. 肖像级色彩偏移卡通阴影（白羽退入动漫冷紫蓝 #b8c4e4，黄/橘退入饱满琥珀橙，绿/红高饱和加深，彻底清零脏灰！）
            float warmK = clamp((baseAlb.r - baseAlb.b) * 1.45, 0.0, 1.0);
            vec3 coolSh = vec3(0.58, 0.63, 0.84);
            vec3 warmSh = vec3(0.78, 0.46, 0.36);
            vec3 celShadow = baseAlb * mix(coolSh, warmSh, warmK);
            float downMask = clamp(-normalize(vWorldNrm).y * 0.55 + 0.45, 0.0, 1.0);
            celShadow += baseAlb * uGroundBounce * downMask * 0.12;

            vec3 celMid = baseAlb * vec3(0.97, 0.96, 0.98);
            vec3 celLit = baseAlb * vec3(1.15, 1.13, 1.07);
            vec3 celDiff = mix(celShadow, mix(celMid, celLit, bHi), bMid);

            // 3. 卡通硬边高光斑（黄铜徽章、风镜片、金属盔、橘嘴与烤鸭釉面呈现手绘脆亮高光！）
            vec3 specRaw = reflectedLight.directSpecular + reflectedLight.indirectSpecular * 0.45;
            float spLum = dot(specRaw, vec3(0.3, 0.6, 0.1));
            float spThresh = mix(0.20, 0.11, clamp(pm3.y + uRoast * 0.6, 0.0, 1.0));
            float spStep = smoothstep(spThresh, spThresh + 0.06, spLum);
            float glossWeight = clamp((1.0 - pm3.x) * 0.65 + pm3.y * 0.65 + uRoast * 0.6, 0.0, 1.0);
            vec3 celSpec = (specRaw / max(spLum, 0.01)) * spStep * glossWeight * 0.36;

            vec3 celOut = celDiff + celSpec;

            // 4. 仅在真实 3D 外凸棱边(vOpen==1)绘制漫画亮倒角与背光细黑线（平面区域 100% 光洁如手绘平涂，0 瓷砖网格！）
            if (vSize.x > 0.01 && uRoundMode < 1.5) {
              vec3 bevN = normalize(nView + 0.90 * (voxTx * normalize(vViewT1) + voxTy * normalize(vViewT2)));
              float bevLit = dot(bevN, heroKeyV);
              float hiEdge = voxOpenEdge * smoothstep(0.24, 0.64, bevLit);
              float dkEdge = voxOpenEdge * smoothstep(-0.04, -0.42, bevLit);
              celOut += mix(baseAlb * 0.34, vec3(0.38, 0.36, 0.30), 0.42) * hiEdge;
              vec3 comicInk = vec3(0.06, 0.04, 0.11);
              celOut = mix(celOut, comicInk, dkEdge * 0.68);
            }

            // 5. 卡通硬边侧上轮廓亮边（与外侧粗黑漫画描边形成强烈贴纸立体反差！）
            float topLeft = clamp(dot(normalize(nView.xy + vec2(1e-4)), normalize(vec2(-0.68, 0.73))), 0.0, 1.0);
            float rimBand = smoothstep(0.58, 0.70, 1.0 - nDotV) * (0.20 + 0.80 * topLeft);
            celOut += uRimCol * rimBand * ${isUi ? '0.22' : '0.28'} * (0.5 + 0.5 * baseAlb);

            outgoingLight = mix(outgoingLight, celOut, 0.93);
          }
          #include <opaque_fragment>`,
        );
  };
  mat.customProgramCacheKey = () => `worm_actor_vox_pbr_v2_${isUi ? 'ui' : 'w'}`;
  return mat;
}

/** 根据部件语义颜色智能推导物理 (roughness, metalness)，让武器、木箱、黄铜五金自动拥有真实材质分离 */
export function inferPbrFromColor(hex: number): [roughness: number, metalness: number] {
  const r = ((hex >> 16) & 255) / 255;
  const g = ((hex >> 8) & 255) / 255;
  const b = (hex & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const sat = max > 0.01 ? (max - min) / max : 0;

  if (r > 0.5 && g > 0.36 && b < 0.48 && r > b * 1.65 && g > b * 1.25) {
    if (g / Math.max(0.01, r) > 0.68 && max > 0.52) {
      return [0.28, 0.86];
    }
    return [0.60, 0.04];
  }
  if (sat < 0.24 && max < 0.78) {
    return max < 0.26 ? [0.38, 0.68] : [0.34, 0.76];
  }
  if (g >= r && g > b * 1.12 && sat < 0.55 && max < 0.62) {
    return [0.48, 0.28];
  }
  if (b > r * 1.35 && g > r * 1.15) {
    return [0.18, 0.14];
  }
  if (sat > 0.55 && max > 0.65) {
    return [0.40, 0.08];
  }
  return [0.62, 0.04];
}

/** 生成贴地双层软接触阴影（Contact AO Blob Shadow）径向渐变贴图 */
let contactShadowTex: THREE.DataTexture | null = null;
export function getContactShadowTex(): THREE.DataTexture {
  if (contactShadowTex) return contactShadowTex;
  const N = 64;
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const dx = ((x + 0.5) / N) * 2 - 1;
      const dy = ((y + 0.5) / N) * 2 - 1;
      const d = Math.min(1, Math.hypot(dx, dy));
      const core = Math.pow(Math.max(0, 1 - d / 0.58), 1.9) * 0.46;
      const halo = Math.pow(1 - d, 2.3) * 0.26;
      const a = Math.min(0.66, core + halo);
      const idx = (y * N + x) * 4;
      data[idx] = 28;
      data[idx + 1] = 22;
      data[idx + 2] = 30;
      data[idx + 3] = Math.round(a * 255);
    }
  }
  contactShadowTex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  contactShadowTex.minFilter = THREE.LinearFilter;
  contactShadowTex.magFilter = THREE.LinearFilter;
  contactShadowTex.needsUpdate = true;
  return contactShadowTex;
}
