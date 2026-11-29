// 《逃离鸭科夫》级微缩战术沙盘 PBR 材质与程序化 HDR 环境光照管线（PMREMGenerator IBL + 逐顶点 Roughness/Metalness + 软接触 AO 投影）
// 零外部 HDR 贴图依赖，100% 离线单文件运行；支持单合并网格同时呈现高反光黄铜、烤漆钢盔、温润胡桃木、半透光泽橘嘴与油亮烤鸭釉面。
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
    zenith: 0x1668d4,
    horizon: 0xffeec8,
    ground: 0x266348,
    sunCol: 0xfff4d4,
    sunDir: [-0.45, 0.72, 0.52],
    rimCol: 0x8ad8ff,
    bounceCol: 0x18c4d8,
  },
  rust: {
    zenith: 0x1c426e,
    horizon: 0xffb06c,
    ground: 0x3b2c24,
    sunCol: 0xffe4be,
    sunDir: [0.48, 0.66, 0.56],
    rimCol: 0x8ccaf5,
    bounceCol: 0xd96e34,
  },
  magma: {
    zenith: 0x240c36,
    horizon: 0xff6a24,
    ground: 0x4d140e,
    sunCol: 0xffcf8c,
    sunDir: [0.15, 0.7, 0.68],
    rimCol: 0xff9448,
    bounceCol: 0xff5218,
  },
  ui: {
    zenith: 0x46628c,
    horizon: 0xffe8c8,
    ground: 0x362216,
    sunCol: 0xfff3d6,
    sunDir: [-0.42, 0.68, 0.6],
    rimCol: 0x8ec8ff,
    bounceCol: 0xe6a85c,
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

  // 1. 渐变大气球顶（适度 HDR 梯度，兼顾饱满漫反射与高光层次且不过曝）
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

  // 2. 摄影棚式 HDR 柔光反射板（让黄铜包角、钢盔弧面、橘色鸭嘴与黑眼珠映出清透灵动的高光条！）
  const softboxGeo = new THREE.PlaneGeometry(26, 16);
  const keyCardMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(cfg.sunCol).multiplyScalar(isUiEnv ? 1.55 : 2.4),
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const keyCard = new THREE.Mesh(softboxGeo, keyCardMat);
  keyCard.position.set(cfg.sunDir[0] * 32, 24, 22);
  keyCard.lookAt(0, 0, 0);
  envScene.add(keyCard);

  const rimCardMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(cfg.rimCol).multiplyScalar(isUiEnv ? 1.15 : 1.75),
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const rimCard = new THREE.Mesh(softboxGeo, rimCardMat);
  rimCard.position.set(-cfg.sunDir[0] * 28, 16, -24);
  rimCard.lookAt(0, 0, 0);
  envScene.add(rimCard);

  const bounceMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(cfg.bounceCol).multiplyScalar(isUiEnv ? 0.85 : 1.15),
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const bounceCard = new THREE.Mesh(softboxGeo, bounceMat);
  bounceCard.position.set(0, -24, 12);
  bounceCard.lookAt(0, 0, 0);
  envScene.add(bounceCard);

  const rt = pmremGen!.fromScene(envScene, 0.03);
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

// ================================================================ 角色与武器双模 GPU 圆润化全局状态（0=原版硬棱 | 1=圆角潮玩积木 | 2=圆胖盲盒公仔）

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
  return mode === 'bevel' ? '圆角潮玩' : mode === 'plush' ? '圆胖盲盒' : '原版体素';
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
          float fres = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 3.0);
          outgoingLight += uRimCol * fres * uRimS * (0.4 + 0.6 * diffuseColor.rgb);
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
 * 为每只大鹅 / 肥鸭创建专属的 PBR 材质：
 * 支持羽毛丝绒感（rough=0.66）、半光泽橘嘴（0.28）、烤漆钢盔（0.35/0.45）、亮黄铜（0.22/0.88），
 * 且当 `roastUniform.value` 升高时自动降低羽毛粗糙度，泛出油亮诱人的「脆皮烤鸭/烧鹅」高光釉面！
 */
export function createActorPbrMat(isUi = false): ActorPbrMaterial {
  const roastUniform = { value: 0 };
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 1.0,
    metalness: 1.0,
    envMapIntensity: isUi ? 0.52 : 0.82,
  }) as ActorPbrMaterial;
  mat.roastUniform = roastUniform;

  const rimCol = new THREE.Color(0xe6f3ff);
  mat.onBeforeCompile = sh => {
    sh.uniforms.uRoast = roastUniform;
    sh.uniforms.uRimCol = { value: rimCol };
    sh.uniforms.uRoundMode = ACTOR_ROUND.uMode;
    sh.vertexShader =
      'attribute vec2 aPbr;\nattribute vec2 aVox;\nattribute vec2 aSize;\nattribute vec4 aOpen;\nattribute vec3 aBevelPos;\nattribute vec3 aSmoothPos;\nattribute vec3 aSmoothNrm;\nuniform float uRoundMode;\nvarying vec2 vPbr;\nvarying vec2 vVox;\nvarying vec2 vSize;\nvarying vec4 vOpen;\nvarying vec3 vViewT1;\nvarying vec3 vViewT2;\n' +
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
          }`,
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
      'varying vec2 vPbr;\nvarying vec2 vVox;\nvarying vec2 vSize;\nvarying vec4 vOpen;\nvarying vec3 vViewT1;\nvarying vec3 vViewT2;\nuniform float uRoast;\nuniform vec3 uRimCol;\nuniform float uRoundMode;\n' +
      sh.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float voxTx = 0.0;
          float voxTy = 0.0;
          float voxBevMask = 0.0;
          if (uRoundMode > 0.5 && vSize.x > 0.01) {
            float bevW = uRoundMode > 1.5 ? 0.24 : 0.45;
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
          if (uRoundMode > 1.5) {
            // 方案二【圆胖盲盒】：柔化体素阶梯暗角 AO，呈现奶油搪胶温润通透感
            diffuseColor.rgb = mix(diffuseColor.rgb, pow(max(diffuseColor.rgb, vec3(0.001)), vec3(0.84)), 0.52);
          } else if (vSize.x > 0.01) {
            float dEdge = 1.0;
            if (vOpen.x > 0.5) dEdge = min(dEdge, vVox.x);
            if (vOpen.y > 0.5) dEdge = min(dEdge, vSize.x - vVox.x);
            if (vOpen.z > 0.5) dEdge = min(dEdge, vVox.y);
            if (vOpen.w > 0.5) dEdge = min(dEdge, vSize.y - vVox.y);
            float bevMul = uRoundMode > 0.5 ? 0.11 : 0.16;
            float bev = 1.0 + bevMul * (1.0 - smoothstep(0.03, 0.22, dEdge));
            diffuseColor.rgb *= bev;
          }`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          if (uRoundMode > 0.5 && (abs(voxTx) + abs(voxTy) > 0.001)) {
            float tiltStrength = uRoundMode > 1.5 ? 0.28 : 1.08;
            normal = normalize(normal + tiltStrength * (voxTx * normalize(vViewT1) + voxTy * normalize(vViewT2)));
          }`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          vec2 pm = (vPbr.x + vPbr.y < 0.001) ? vec2(0.62, 0.03) : vPbr;
          float baseR = uRoundMode > 1.5 ? mix(pm.x, 0.42, 0.36) : (uRoundMode > 0.5 ? mix(pm.x, 0.24, voxBevMask * 0.58) : pm.x);
          float rGlaze = mix(baseR, min(baseR, 0.22), clamp(uRoast, 0.0, 1.0) * 0.85);
          roughnessFactor = clamp(rGlaze, 0.05, 1.0);`,
        )
        .replace(
          '#include <metalnessmap_fragment>',
          `#include <metalnessmap_fragment>
          vec2 pm2 = (vPbr.x + vPbr.y < 0.001) ? vec2(0.62, 0.03) : vPbr;
          metalnessFactor = clamp(pm2.y, 0.0, 1.0);`,
        )
        .replace(
          '#include <opaque_fragment>',
          `{
            vec3 vDir = normalize(vViewPosition);
            float nDotV = clamp(dot(normalize(normal), vDir), 0.0, 1.0);
            float fres = pow(1.0 - nDotV, uRoundMode > 0.5 ? 2.3 : 2.8);
            // 圆润模式下注入柔和次表面搪胶包裹漫射（Subsurface Vinyl Wrap），消除背光面死硬折线
            if (uRoundMode > 0.5) {
              vec3 softLightDir = normalize(vec3(0.35, 0.78, 0.52));
              float wrap = clamp((dot(normalize(normal), softLightDir) + 0.55) / 1.55, 0.0, 1.0);
              float wrapBoost = uRoundMode > 1.5 ? 0.15 : 0.10;
              outgoingLight += diffuseColor.rgb * wrap * wrapBoost;
            }
            outgoingLight += uRimCol * fres * ${isUi ? '0.14' : '0.21'} * (0.45 + 0.55 * diffuseColor.rgb);
          }
          #include <opaque_fragment>`,
        );
  };
  mat.customProgramCacheKey = () => `worm_actor_vox_pbr_${isUi ? 'ui' : 'w'}`;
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

  // 1. 亮黄铜 / 古铜金色系（高金属、低粗糙高光）
  if (r > 0.5 && g > 0.36 && b < 0.48 && r > b * 1.65 && g > b * 1.25) {
    // 区分暖木色与黄铜：黄铜绿通道占比更高（偏金黄），胡桃木偏红褐暗色
    if (g / Math.max(0.01, r) > 0.68 && max > 0.52) {
      return [0.24, 0.86];
    }
    // 胡桃木 / 松木板条（温润半哑光清漆木纹感）
    return [0.56, 0.05];
  }
  // 深胡桃木
  if (max < 0.55 && r > g * 1.2 && g > b * 1.2 && sat > 0.35) {
    return [0.6, 0.04];
  }
  // 2. 黑铁 / 炮钢 / 银灰金属（低饱和度冷灰黑）
  if (sat < 0.24 && max < 0.78) {
    return max < 0.26 ? [0.34, 0.72] : [0.3, 0.8];
  }
  // 3. 军绿战术烤漆钢壳
  if (g >= r && g > b * 1.12 && sat < 0.55 && max < 0.62) {
    return [0.38, 0.42];
  }
  // 4. 玻璃管 / 镜片青蓝
  if (b > r * 1.35 && g > r * 1.15) {
    return [0.16, 0.15];
  }
  // 5. 警示红漆 / 香蕉亮皮 / 胶木握把（细腻半光泽搪胶/烤漆）
  if (sat > 0.55 && max > 0.65) {
    return [0.32, 0.12];
  }
  return [0.54, 0.08];
}

/** 生成贴地软接触阴影（Contact AO Blob Shadow）径向渐变贴图 */
let contactShadowTex: THREE.DataTexture | null = null;
export function getContactShadowTex(): THREE.DataTexture {
  if (contactShadowTex) return contactShadowTex;
  const N = 64;
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const dx = (x + 0.5) / N * 2 - 1;
      const dy = (y + 0.5) / N * 2 - 1;
      const d = Math.min(1, Math.hypot(dx, dy));
      const a = Math.pow(1 - d, 2.2) * 0.56;
      const idx = (y * N + x) * 4;
      data[idx] = 14;
      data[idx + 1] = 12;
      data[idx + 2] = 20;
      data[idx + 3] = Math.round(a * 255);
    }
  }
  contactShadowTex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  contactShadowTex.minFilter = THREE.LinearFilter;
  contactShadowTex.magFilter = THREE.LinearFilter;
  contactShadowTex.needsUpdate = true;
  return contactShadowTex;
}
