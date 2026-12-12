// 《嘎嘎乱炸》潮玩倒角体素 PBR 材质与程序化 HDR 环境光照管线（PMREMGenerator IBL + 逐顶点 Roughness/Metalness + 软陶暖光 + 软接触 AO 投影）
// 零外部 HDR 贴图依赖，100% 离线单文件运行；完美融合 VoxChar 倒角潮玩/盲盒体素块与《逃离鸭科夫》级哑光软陶/黄铜/烤漆光影质感。
import * as THREE from 'three';
import { GL } from '../engine/world';
import type { BiomeId } from '../../core/worm/data';
import { getSharedMicroNoiseTex } from './perf';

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
  glacier: {
    zenith: 0x1e5c9e,
    horizon: 0xdff6ff,
    ground: 0x4b7ea8,
    sunCol: 0xf5fbff,
    sunDir: [-0.38, 0.72, 0.58],
    rimCol: 0x80f2ff,
    bounceCol: 0x7cbce6,
  },
  desert: {
    zenith: 0x2574c4,
    horizon: 0xffe4b8,
    ground: 0xb06b3c,
    sunCol: 0xfff0c6,
    sunDir: [-0.52, 0.74, 0.42],
    rimCol: 0xffd28c,
    bounceCol: 0xd48448,
  },
  sakura: {
    zenith: 0x4b87d6,
    horizon: 0xffdfe9,
    ground: 0x7a6a7d,
    sunCol: 0xfff2e8,
    sunDir: [-0.36, 0.76, 0.54],
    rimCol: 0xffbed8,
    bounceCol: 0xd496ad,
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
      uZenith: { value: new THREE.Color(cfg.zenith).multiplyScalar(isUiEnv ? 0.68 : 0.82) },
      uHorizon: { value: new THREE.Color(cfg.horizon).multiplyScalar(isUiEnv ? 0.88 : 1.02) },
      uGround: { value: new THREE.Color(cfg.ground).multiplyScalar(0.52) },
      uSunCol: { value: new THREE.Color(cfg.sunCol).multiplyScalar(isUiEnv ? 4.2 : 5.6) },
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
          ? mix(uHorizon, uZenith, pow(clamp(d.y, 0.0, 1.0), 0.52))
          : mix(uHorizon * 0.56, uGround, pow(clamp(-d.y, 0.0, 1.0), 0.42));
        float sunDot = max(0.0, dot(d, uSunDir));
        col += uSunCol * (pow(sunDot, 96.0) * 1.45 + pow(sunDot, 12.0) * 0.16);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  envScene.add(new THREE.Mesh(skyGeo, skyMat));

  // 高对比摄影棚主柔光窗 + 侧后天光勾边窗（让嘴/风镜/黄铜/头盔映出清脆手办高光，同时不洗白漫反射暗部！）
  const softboxGeo = new THREE.PlaneGeometry(24, 16);
  const keyCardMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(cfg.sunCol).multiplyScalar(isUiEnv ? 2.6 : 3.2),
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const keyCard = new THREE.Mesh(softboxGeo, keyCardMat);
  keyCard.position.set(-34, 28, 16);
  keyCard.lookAt(0, 0, 0);
  envScene.add(keyCard);

  const rimCardMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(cfg.rimCol).multiplyScalar(isUiEnv ? 1.85 : 2.25),
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const rimCard = new THREE.Mesh(softboxGeo, rimCardMat);
  rimCard.position.set(32, 20, -24);
  rimCard.lookAt(0, 0, 0);
  envScene.add(rimCard);

  const bounceMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(cfg.bounceCol).multiplyScalar(isUiEnv ? 0.58 : 0.72),
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const bounceCard = new THREE.Mesh(softboxGeo, bounceMat);
  bounceCard.position.set(0, -26, 8);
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
  return mode === 'bevel' ? '圆角潮玩' : mode === 'plush' ? '圆胖盲盒' : '原版体素';
}

// ================================================================ 五套实时可切换渲染画风预设（全场景/角色/灯光/后处理联动，0 额外 Draw Call）

export type RenderLookId = 'toy' | 'duckov' | 'pastel' | 'vivid' | 'ink';

export const RENDER_LOOK_IDS: readonly RenderLookId[] = ['toy', 'duckov', 'pastel', 'vivid', 'ink'];

export interface RenderLookPreset {
  id: RenderLookId;
  label: string;
  desc: string;
  /** UI 切换钮主题色 [顶色, 底色, 立体底边] */
  pillColors: [string, string, string];
  /** 角色与武器着色器实时参数（基于真实世界光与阴影贴图，绝不伪造相机死光） */
  shader: {
    wrap: number;
    bandSoft: number;
    shCool: [number, number, number];
    shWarm: [number, number, number];
    shTintAmt: number;
    groundBounce: number;
    bounceAmt: number;
    rimCol: number;
    rimAmt: number;
    bevelHi: number;
    specBoost: number;
    heroSat: number;
    charInk: number;
    envSatMul: number;
    envWrap: number;
  };
  /** 后处理调色参数（默认全线 0 屏幕黑描边，杜绝脏线污染地形与草地） */
  grade: {
    ink: number;
    exposure: number;
    sat: number;
    curve: number;
    vig: number;
    bloomStrength: number;
    bloomRadius: number;
    bloomThreshold: number;
    gain: [number, number, number];
    shTint: [number, number, number];
    hiTint: [number, number, number];
  };
  /** 广场主界面灯光与地面/海天调色 */
  plaza: {
    sunCol: number;
    sunInt: number;
    hemiSky: number;
    hemiGround: number;
    hemiInt: number;
    rimCol: number;
    rimInt: number;
    lawnTint: number;
    foliageTint: number;
    skyTint: number;
    seaTint: number;
  };
  /** 3D 典藏图鉴灯光与背板 */
  gallery: {
    backdrop: number;
    keyCol: number;
    keyInt: number;
    hemiSky: number;
    hemiGround: number;
    hemiInt: number;
    rimCol: number;
    rimInt: number;
  };
  /** 战场三种地貌的舒适度调色覆盖（降荧光、拉主体背景对比） */
  arena: {
    sunMul: number;
    hemiMul: number;
    fillMul: number;
    rimMul: number;
    meadow: {
      skyZenith: number;
      skyMid: number;
      skyHorizon: number;
      fog: number;
      sunColor: number;
      hemiSky: number;
      hemiGround: number;
      capTop: number;
      capRim: number;
      midBands: [number, number, number];
      deepBands: [number, number];
      waterShallow: number;
      waterDeep: number;
      waterCut: number;
      midRock: number;
      midCap: number;
    };
    /** 锈坞与熔岩地貌的整体环境明度/饱和度微调 */
    otherTerrainSat: number;
    otherTerrainLum: number;
  };
}

export const RENDER_LOOK_PRESETS: Record<RenderLookId, RenderLookPreset> = {
  toy: {
    id: 'toy',
    label: '阳光潮玩',
    desc: '任天堂微缩软陶大片 · 4:1 侧阳雕刻光 · 真光追 AO 立体质感',
    pillColors: ['#22c968', '#0d8840', '#065426'],
    shader: {
      wrap: 0.05,
      bandSoft: 0.08,
      shCool: [0.66, 0.78, 0.98],
      shWarm: [0.97, 0.67, 0.46],
      shTintAmt: 0.64,
      groundBounce: 0xc27e52,
      bounceAmt: 0.14,
      rimCol: 0xfff3d6,
      rimAmt: 0.32,
      bevelHi: 0.24,
      specBoost: 1.22,
      heroSat: 1.05,
      charInk: 0.0,
      envSatMul: 0.96,
      envWrap: 0.01,
    },
    grade: {
      ink: 0.0,
      exposure: 1.08,
      sat: 1.11,
      curve: 0.12,
      vig: 0.11,
      bloomStrength: 0.15,
      bloomRadius: 0.35,
      bloomThreshold: 1.38,
      gain: [1.02, 1.005, 0.985],
      shTint: [0.91, 0.95, 1.04],
      hiTint: [1.035, 1.00, 0.935],
    },
    plaza: {
      sunCol: 0xffefd6,
      sunInt: 2.85,
      hemiSky: 0xb8ddff,
      hemiGround: 0xbe9177,
      hemiInt: 0.73,
      rimCol: 0xc2e8ff,
      rimInt: 1.16,
      lawnTint: 0xc7ebdc,
      foliageTint: 0xc4eade,
      skyTint: 0xf7fbff,
      seaTint: 0xf2fcff,
    },
    gallery: {
      backdrop: 0x1e385c,
      keyCol: 0xffefda,
      keyInt: 2.70,
      hemiSky: 0xb4d9ff,
      hemiGround: 0xb68968,
      hemiInt: 0.72,
      rimCol: 0xcceaff,
      rimInt: 1.12,
    },
    arena: {
      sunMul: 1.24,
      hemiMul: 0.59,
      fillMul: 0.19,
      rimMul: 0.88,
      meadow: {
        skyZenith: 0x1d68c4,
        skyMid: 0x52b0ec,
        skyHorizon: 0xffefd0,
        fog: 0x89caec,
        sunColor: 0xffe6c2,
        hemiSky: 0xa6d4fa,
        hemiGround: 0x825136,
        capTop: 0x80ce59,
        capRim: 0x388e50,
        midBands: [0xc4875d, 0xaa6949, 0x8b503e],
        deepBands: [0x3c4d68, 0x28354a],
        waterShallow: 0x19b2cc,
        waterDeep: 0x0b4c7a,
        waterCut: 0x1380a6,
        midRock: 0x856854,
        midCap: 0x5a9e52,
      },
      otherTerrainSat: 0.92,
      otherTerrainLum: 0.98,
    },
  },
  duckov: {
    id: 'duckov',
    label: '鸭科夫沙盘',
    desc: '微缩军事软陶 · 暖陶反弹光 · 厚重电影立体感',
    pillColors: ['#f08c2b', '#b85a12', '#6e3206'],
    shader: {
      wrap: 0.08,
      bandSoft: 0.0,
      shCool: [0.58, 0.66, 0.84],
      shWarm: [0.85, 0.54, 0.37],
      shTintAmt: 0.44,
      groundBounce: 0xb8663e,
      bounceAmt: 0.25,
      rimCol: 0xffe4c2,
      rimAmt: 0.25,
      bevelHi: 0.20,
      specBoost: 1.28,
      heroSat: 1.01,
      charInk: 0.0,
      envSatMul: 0.86,
      envWrap: 0.04,
    },
    grade: {
      ink: 0.0,
      exposure: 1.01,
      sat: 1.01,
      curve: 0.14,
      vig: 0.11,
      bloomStrength: 0.16,
      bloomRadius: 0.40,
      bloomThreshold: 1.26,
      gain: [1.015, 1.00, 0.98],
      shTint: [0.93, 0.96, 1.02],
      hiTint: [1.03, 0.985, 0.92],
    },
    plaza: {
      sunCol: 0xffd9a3,
      sunInt: 2.34,
      hemiSky: 0x9ec4e8,
      hemiGround: 0xa85832,
      hemiInt: 0.66,
      rimCol: 0xb6dcf8,
      rimInt: 0.72,
      lawnTint: 0xcfd9b8,
      foliageTint: 0xcad6b2,
      skyTint: 0xdde6ee,
      seaTint: 0xcfe2ea,
    },
    gallery: {
      backdrop: 0x263c5c,
      keyCol: 0xffe3bc,
      keyInt: 2.22,
      hemiSky: 0xaad0ee,
      hemiGround: 0xa65e3a,
      hemiInt: 0.74,
      rimCol: 0xc2e2ff,
      rimInt: 0.70,
    },
    arena: {
      sunMul: 1.22,
      hemiMul: 0.58,
      fillMul: 0.20,
      rimMul: 0.82,
      meadow: {
        skyZenith: 0x2665ad,
        skyMid: 0x5ea3d6,
        skyHorizon: 0xf7e1bf,
        fog: 0x84b8d6,
        sunColor: 0xffe4be,
        hemiSky: 0xb8daf5,
        hemiGround: 0x945a3a,
        capTop: 0x5aa345,
        capRim: 0x3d7a30,
        midBands: [0xa87049, 0x8c5938, 0x6e4329],
        deepBands: [0x3d4b61, 0x2b3648],
        waterShallow: 0x229eb5,
        waterDeep: 0x0f4d78,
        waterCut: 0x197b9c,
        midRock: 0x7e5a42,
        midCap: 0x4f8d40,
      },
      otherTerrainSat: 0.86,
      otherTerrainLum: 0.95,
    },
  },
  pastel: {
    id: 'pastel',
    label: '奶油绘本',
    desc: '马卡龙治愈系 · 柔和阴影 · 久看极度护眼',
    pillColors: ['#3eb8f0', '#1d82cc', '#0d4e85'],
    shader: {
      wrap: 0.26,
      bandSoft: 0.12,
      shCool: [0.76, 0.81, 0.98],
      shWarm: [0.97, 0.74, 0.59],
      shTintAmt: 0.62,
      groundBounce: 0xdca886,
      bounceAmt: 0.16,
      rimCol: 0xfff8ec,
      rimAmt: 0.34,
      bevelHi: 0.22,
      specBoost: 0.92,
      heroSat: 0.98,
      charInk: 0.0,
      envSatMul: 0.82,
      envWrap: 0.14,
    },
    grade: {
      ink: 0.0,
      exposure: 1.07,
      sat: 0.96,
      curve: 0.02,
      vig: 0.04,
      bloomStrength: 0.24,
      bloomRadius: 0.48,
      bloomThreshold: 1.24,
      gain: [1.01, 1.005, 1.00],
      shTint: [0.98, 0.985, 1.04],
      hiTint: [1.02, 1.00, 0.975],
    },
    plaza: {
      sunCol: 0xfff4e2,
      sunInt: 1.92,
      hemiSky: 0xd6eeff,
      hemiGround: 0xca9876,
      hemiInt: 0.98,
      rimCol: 0xe0f4ff,
      rimInt: 0.66,
      lawnTint: 0xf4faee,
      foliageTint: 0xf2faec,
      skyTint: 0xfcfdff,
      seaTint: 0xf4fdff,
    },
    gallery: {
      backdrop: 0x4b70a3,
      keyCol: 0xfff4e2,
      keyInt: 1.94,
      hemiSky: 0xd6eeff,
      hemiGround: 0xc89674,
      hemiInt: 0.98,
      rimCol: 0xe2f5ff,
      rimInt: 0.66,
    },
    arena: {
      sunMul: 1.02,
      hemiMul: 0.84,
      fillMul: 0.30,
      rimMul: 0.68,
      meadow: {
        skyZenith: 0x4d94de,
        skyMid: 0x87cef7,
        skyHorizon: 0xfff6e5,
        fog: 0xaadcf5,
        sunColor: 0xfff4df,
        hemiSky: 0xdbf0ff,
        hemiGround: 0xb88c6c,
        capTop: 0x7bc96b,
        capRim: 0x5ca856,
        midBands: [0xca9d76, 0xb58662, 0x996d4e],
        deepBands: [0x617391, 0x4c5c78],
        waterShallow: 0x4cd0de,
        waterDeep: 0x267cb0,
        waterCut: 0x35a7c4,
        midRock: 0xa48369,
        midCap: 0x74ba68,
      },
      otherTerrainSat: 0.80,
      otherTerrainLum: 1.08,
    },
  },
  vivid: {
    id: 'vivid',
    label: '乱斗手办',
    desc: 'Supercell 柔阶高对比 · 压背景提主角 · 战场一眼辨识',
    pillColors: ['#b548ff', '#7b1fd6', '#4a0d8c'],
    shader: {
      wrap: 0.12,
      bandSoft: 0.80,
      shCool: [0.54, 0.66, 0.96],
      shWarm: [0.94, 0.50, 0.32],
      shTintAmt: 0.76,
      groundBounce: 0xb8764c,
      bounceAmt: 0.14,
      rimCol: 0xd4f2ff,
      rimAmt: 0.42,
      bevelHi: 0.34,
      specBoost: 1.38,
      heroSat: 1.15,
      charInk: 0.0,
      envSatMul: 0.78,
      envWrap: 0.05,
    },
    grade: {
      ink: 0.0,
      exposure: 1.04,
      sat: 1.05,
      curve: 0.08,
      vig: 0.06,
      bloomStrength: 0.21,
      bloomRadius: 0.42,
      bloomThreshold: 1.28,
      gain: [1.01, 1.005, 0.995],
      shTint: [0.95, 0.98, 1.035],
      hiTint: [1.02, 0.995, 0.95],
    },
    plaza: {
      sunCol: 0xfff0d4,
      sunInt: 2.16,
      hemiSky: 0xbee4ff,
      hemiGround: 0xa6704e,
      hemiInt: 0.84,
      rimCol: 0xd2f0ff,
      rimInt: 0.74,
      lawnTint: 0xe2f0dc,
      foliageTint: 0xe0eed8,
      skyTint: 0xf4f9ff,
      seaTint: 0xeefbff,
    },
    gallery: {
      backdrop: 0x2d538f,
      keyCol: 0xfff0d4,
      keyInt: 2.15,
      hemiSky: 0xbce2ff,
      hemiGround: 0xa46e4c,
      hemiInt: 0.84,
      rimCol: 0xd6f2ff,
      rimInt: 0.76,
    },
    arena: {
      sunMul: 1.16,
      hemiMul: 0.68,
      fillMul: 0.22,
      rimMul: 0.82,
      meadow: {
        skyZenith: 0x2074d6,
        skyMid: 0x57b6f5,
        skyHorizon: 0xfff1d4,
        fog: 0x86ccf2,
        sunColor: 0xffedd0,
        hemiSky: 0xc4e4ff,
        hemiGround: 0x9c6c4e,
        capTop: 0x5eb848,
        capRim: 0x409432,
        midBands: [0xb0825d, 0x966b49, 0x785237],
        deepBands: [0x455673, 0x324059],
        waterShallow: 0x20bcd6,
        waterDeep: 0x105b96,
        waterCut: 0x198db5,
        midRock: 0x84644c,
        midCap: 0x54a046,
      },
      otherTerrainSat: 0.82,
      otherTerrainLum: 0.98,
    },
  },
  ink: {
    id: 'ink',
    label: '微勾线手办',
    desc: '仅角色极细染色轮廓 · 场景0描边干净对照',
    pillColors: ['#ff6a4d', '#cf3522', '#7d180d'],
    shader: {
      wrap: 0.16,
      bandSoft: 0.48,
      shCool: [0.64, 0.73, 0.95],
      shWarm: [0.93, 0.58, 0.40],
      shTintAmt: 0.62,
      groundBounce: 0xc08660,
      bounceAmt: 0.14,
      rimCol: 0xfff4dc,
      rimAmt: 0.28,
      bevelHi: 0.26,
      specBoost: 1.18,
      heroSat: 1.08,
      charInk: 0.72,
      envSatMul: 0.86,
      envWrap: 0.08,
    },
    grade: {
      ink: 0.0,
      exposure: 1.04,
      sat: 1.03,
      curve: 0.06,
      vig: 0.06,
      bloomStrength: 0.18,
      bloomRadius: 0.40,
      bloomThreshold: 1.32,
      gain: [1.01, 1.005, 0.995],
      shTint: [0.96, 0.985, 1.03],
      hiTint: [1.015, 0.995, 0.96],
    },
    plaza: {
      sunCol: 0xfff0d8,
      sunInt: 2.08,
      hemiSky: 0xc4e6ff,
      hemiGround: 0xb07c58,
      hemiInt: 0.86,
      rimCol: 0xcceeff,
      rimInt: 0.64,
      lawnTint: 0xeaf4e2,
      foliageTint: 0xe8f2df,
      skyTint: 0xf7fbff,
      seaTint: 0xf2fcff,
    },
    gallery: {
      backdrop: 0x35588a,
      keyCol: 0xffefd6,
      keyInt: 2.08,
      hemiSky: 0xc2e4fc,
      hemiGround: 0xae7a56,
      hemiInt: 0.88,
      rimCol: 0xd0ecff,
      rimInt: 0.66,
    },
    arena: {
      sunMul: 1.12,
      hemiMul: 0.72,
      fillMul: 0.24,
      rimMul: 0.76,
      meadow: {
        skyZenith: 0x2a7cd4,
        skyMid: 0x62bcf5,
        skyHorizon: 0xfff3da,
        fog: 0x8fd2f4,
        sunColor: 0xffeed2,
        hemiSky: 0xcce8ff,
        hemiGround: 0xa47452,
        capTop: 0x67be4e,
        capRim: 0x489a38,
        midBands: [0xb9875d, 0x9f6f49, 0x825638],
        deepBands: [0x4c5d78, 0x38465e],
        waterShallow: 0x26bfd4,
        waterDeep: 0x136399,
        waterCut: 0x1d93b8,
        midRock: 0x8e6b50,
        midCap: 0x5ca84c,
      },
      otherTerrainSat: 0.88,
      otherTerrainLum: 1.00,
    },
  },
};

const LOOK_STORAGE_KEY = 'quackboom_render_look_v1';

function loadSavedLookId(): RenderLookId {
  try {
    const raw = globalThis.localStorage?.getItem(LOOK_STORAGE_KEY);
    if (raw && (RENDER_LOOK_IDS as readonly string[]).includes(raw)) {
      return raw as RenderLookId;
    }
  } catch {
    // 微信小游戏或无 localStorage 环境忽略
  }
  return 'toy';
}

const initLookId = loadSavedLookId();
const initPreset = RENDER_LOOK_PRESETS[initLookId];

export const LOOK_UNIFORMS = {
  uWrap: { value: initPreset.shader.wrap },
  uBandSoft: { value: initPreset.shader.bandSoft },
  uShCool: { value: new THREE.Vector3(...initPreset.shader.shCool) },
  uShWarm: { value: new THREE.Vector3(...initPreset.shader.shWarm) },
  uShTintAmt: { value: initPreset.shader.shTintAmt },
  uGroundBounce: { value: new THREE.Color(initPreset.shader.groundBounce) },
  uBounceAmt: { value: initPreset.shader.bounceAmt },
  uRimCol: { value: new THREE.Color(initPreset.shader.rimCol) },
  uRimAmt: { value: initPreset.shader.rimAmt },
  uBevelHi: { value: initPreset.shader.bevelHi },
  uSpecBoost: { value: initPreset.shader.specBoost },
  uHeroSat: { value: initPreset.shader.heroSat },
  uCharInk: { value: initPreset.shader.charInk },
  uEnvSatMul: { value: initPreset.shader.envSatMul },
  uEnvWrap: { value: initPreset.shader.envWrap },
};

const lookListeners = new Set<(id: RenderLookId, preset: RenderLookPreset) => void>();

export const RENDER_LOOK = {
  id: initLookId as RenderLookId,
  preset: initPreset as RenderLookPreset,
};

export function onRenderLookChange(fn: (id: RenderLookId, preset: RenderLookPreset) => void): () => void {
  lookListeners.add(fn);
  return () => lookListeners.delete(fn);
}

export function setRenderLook(id: RenderLookId): RenderLookPreset {
  const preset = RENDER_LOOK_PRESETS[id] ?? RENDER_LOOK_PRESETS.toy;
  RENDER_LOOK.id = preset.id;
  RENDER_LOOK.preset = preset;
  const s = preset.shader;
  LOOK_UNIFORMS.uWrap.value = s.wrap;
  LOOK_UNIFORMS.uBandSoft.value = s.bandSoft;
  LOOK_UNIFORMS.uShCool.value.set(...s.shCool);
  LOOK_UNIFORMS.uShWarm.value.set(...s.shWarm);
  LOOK_UNIFORMS.uShTintAmt.value = s.shTintAmt;
  LOOK_UNIFORMS.uGroundBounce.value.setHex(s.groundBounce);
  LOOK_UNIFORMS.uBounceAmt.value = s.bounceAmt;
  LOOK_UNIFORMS.uRimCol.value.setHex(s.rimCol);
  LOOK_UNIFORMS.uRimAmt.value = s.rimAmt;
  LOOK_UNIFORMS.uBevelHi.value = s.bevelHi;
  LOOK_UNIFORMS.uSpecBoost.value = s.specBoost;
  LOOK_UNIFORMS.uHeroSat.value = s.heroSat;
  LOOK_UNIFORMS.uCharInk.value = s.charInk;
  LOOK_UNIFORMS.uEnvSatMul.value = s.envSatMul;
  LOOK_UNIFORMS.uEnvWrap.value = s.envWrap;
  try {
    globalThis.localStorage?.setItem(LOOK_STORAGE_KEY, preset.id);
  } catch {
    // ignore
  }
  for (const fn of lookListeners) fn(preset.id, preset);
  return preset;
}

export function cycleRenderLook(step = 1): RenderLookPreset {
  const idx = RENDER_LOOK_IDS.indexOf(RENDER_LOOK.id);
  const nextIdx = (idx + step + RENDER_LOOK_IDS.length) % RENDER_LOOK_IDS.length;
  return setRenderLook(RENDER_LOOK_IDS[nextIdx]);
}

export function getRenderLookLabel(id: RenderLookId = RENDER_LOOK.id): string {
  return (RENDER_LOOK_PRESETS[id] ?? RENDER_LOOK_PRESETS.toy).label;
}

export function getRenderLookPreset(id: RenderLookId = RENDER_LOOK.id): RenderLookPreset {
  return RENDER_LOOK_PRESETS[id] ?? RENDER_LOOK_PRESETS.toy;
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
  /** Blender 平滑网格潮玩软陶英雄着色（无需 aUnitBox 属性） */
  smoothHero?: boolean;
}

const sharedPbrCache = new Map<string, THREE.MeshStandardMaterial>();

/**
 * 获取支持顶点色 + 逐顶点 `aPbr(roughness, metalness)` 属性的共享 PBR 材质。
 * 若开启 `boxUvBevel`，自动利用 `aUnitBox` 对武器块体做丝滑圆角法线倒角；
 * 若开启 `smoothHero`，为 Blender 平滑软陶武器提供同套英雄级色阶与阴影偏移着色。
 */
export function getSharedPbrMat(opts: PbrVertexMatOpts = {}): THREE.MeshStandardMaterial {
  const flat = !!opts.flatShading;
  const envI = opts.envMapIntensity ?? 0.72;
  const rimS = opts.rimStrength ?? 0.16;
  const rimHex = opts.rimColor ?? 0xd8eeff;
  const defR = opts.defaultRoughness ?? 0.58;
  const defM = opts.defaultMetalness ?? 0.06;
  const boxBev = !!opts.boxUvBevel;
  const smoothHero = !!opts.smoothHero;
  const heroStyled = boxBev || smoothHero;
  const key = `${flat ? 1 : 0}|${envI.toFixed(2)}|${rimS.toFixed(2)}|${rimHex}|${defR.toFixed(2)}|${defM.toFixed(2)}|${boxBev ? 1 : 0}|${smoothHero ? 1 : 0}`;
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
    sh.uniforms.uWrap = LOOK_UNIFORMS.uWrap;
    sh.uniforms.uBandSoft = LOOK_UNIFORMS.uBandSoft;
    sh.uniforms.uShCool = LOOK_UNIFORMS.uShCool;
    sh.uniforms.uShWarm = LOOK_UNIFORMS.uShWarm;
    sh.uniforms.uShTintAmt = LOOK_UNIFORMS.uShTintAmt;
    sh.uniforms.uLookRimCol = LOOK_UNIFORMS.uRimCol;
    sh.uniforms.uRimAmt = LOOK_UNIFORMS.uRimAmt;
    sh.uniforms.uBevelHi = LOOK_UNIFORMS.uBevelHi;
    sh.uniforms.uSpecBoost = LOOK_UNIFORMS.uSpecBoost;
    sh.uniforms.uHeroSat = LOOK_UNIFORMS.uHeroSat;
    sh.uniforms.uCharInk = LOOK_UNIFORMS.uCharInk;
    sh.uniforms.uEnvSatMul = LOOK_UNIFORMS.uEnvSatMul;
    sh.uniforms.uEnvWrap = LOOK_UNIFORMS.uEnvWrap;
    if (smoothHero) sh.uniforms.uMicroTex = { value: getSharedMicroNoiseTex() };
    sh.vertexShader =
      (boxBev ? 'attribute vec3 aUnitBox;\nvarying vec3 vUnitBox;\nvarying mat3 vNrmMat;\n' : '') +
      (smoothHero ? 'attribute float aAo;\nvarying float vAo;\nvarying vec3 vObjPos;\nvarying vec3 vWorldNrm;\nvarying mat3 vObjToView;\n' : '') +
      'attribute vec2 aPbr;\nvarying vec2 vPbr;\n' +
      sh.vertexShader
        .replace(
          '#include <beginnormal_vertex>',
          '#include <beginnormal_vertex>' +
            (smoothHero ? '\n vWorldNrm = normalize(mat3(modelMatrix) * objectNormal);\n vObjToView = normalMatrix;' : ''),
        )
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\n vPbr = aPbr;' +
            (smoothHero ? '\n vAo = aAo;\n vObjPos = position;' : '') +
            (boxBev ? '\n vUnitBox = aUnitBox;\n vNrmMat = normalMatrix;' : ''),
        );
    let frag =
      (boxBev ? 'varying vec3 vUnitBox;\nvarying mat3 vNrmMat;\n' : '') +
      (smoothHero ? 'varying float vAo;\nvarying vec3 vObjPos;\nvarying vec3 vWorldNrm;\nvarying mat3 vObjToView;\nuniform sampler2D uMicroTex;\n' : '') +
      'varying vec2 vPbr;\nuniform vec3 uRimCol;\nuniform float uRimS;\nuniform float uRoundMode;\n' +
      'uniform float uWrap;\nuniform float uBandSoft;\nuniform vec3 uShCool;\nuniform vec3 uShWarm;\nuniform float uShTintAmt;\n' +
      'uniform vec3 uLookRimCol;\nuniform float uRimAmt;\nuniform float uBevelHi;\nuniform float uSpecBoost;\nuniform float uHeroSat;\n' +
      'uniform float uCharInk;\nuniform float uEnvSatMul;\nuniform float uEnvWrap;\n' +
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
    } else if (smoothHero) {
      frag = frag.replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        vec4 claySample = vec4(0.5);
        {
          vec2 pbrPre = (vPbr.x + vPbr.y < 0.001) ? vec2(${defR.toFixed(3)}, ${defM.toFixed(3)}) : vPbr;
          claySample = texture2D(uMicroTex, vObjPos.xy * 1.9 + vec2(vObjPos.z * 0.77, -vObjPos.z * 0.61));
          if (pbrPre.y < 0.48) {
            vec2 g2 = (claySample.ba - 0.5) * 0.52;
            vec3 bumpV = vObjToView * vec3(g2.x, g2.y, (claySample.g - 0.5) * 0.22);
            bumpV -= normal * dot(bumpV, normal);
            float bScale = mix(0.06, 0.26, smoothstep(0.24, 0.68, pbrPre.x)) * (1.0 - pbrPre.y);
            normal = normalize(normal + bumpV * bScale);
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
          float f1 = 1.0 - nDotV;
          float f2 = f1 * f1;
          float f3 = f2 * f1;
          ${
            heroStyled
              ? `
          // 真光追 BVH AO + 4:1 雕刻明暗素描 + 预烘焙软陶微肌理 + 色彩偏移阴影（零 3D Hash 开销！）
          vec3 baseAlb = max(diffuseColor.rgb, vec3(0.015));
          float albLum = max(dot(baseAlb, vec3(0.299, 0.587, 0.114)), 0.04);
          float nonMetal = max(0.12, 1.0 - metalnessFactor);
          float rawAo = ${smoothHero ? '(vAo > 0.01 ? clamp(vAo, 0.22, 1.0) : 1.0)' : '1.0'};
          float aoInd = mix(0.32, 1.0, rawAo);
          float aoDir = mix(0.56, 1.0, rawAo * 0.85 + 0.15);
          float aoSpec = mix(0.20, 1.0, rawAo * rawAo);
          ${
            smoothHero
              ? `
          float clayMicro = (claySample.g - 0.5) * 0.045 * nonMetal;
          baseAlb = clamp(baseAlb * (1.0 + clayMicro), vec3(0.0), vec3(1.0));
          `
              : ''
          }
          float dirIrr = dot(reflectedLight.directDiffuse, vec3(0.299, 0.587, 0.114)) / max(albLum * nonMetal, 0.03);
          float lit = clamp(dirIrr * 1.12, 0.0, 1.0);
          float softLit = mix(lit, smoothstep(0.04, 0.76, lit), 0.28);
          float bandLit = smoothstep(0.12, 0.30, lit) * 0.62 + smoothstep(0.56, 0.74, lit) * 0.38;
          float finalLit = mix(softLit, bandLit, uBandSoft);
          float shMask = 1.0 - smoothstep(0.06, 0.58, finalLit);

          float warmK = clamp((baseAlb.r - baseAlb.b) * 1.35 + (baseAlb.r + baseAlb.g * 0.45 - baseAlb.b * 1.45) * 0.35, 0.0, 1.0);
          vec3 shTint = mix(uShCool, uShWarm, warmK);
          float creviceK = clamp(shMask * uShTintAmt + (1.0 - rawAo) * 0.75, 0.0, 1.0);
          vec3 dirPart = reflectedLight.directDiffuse * aoDir * mix(1.0, 0.84 + 0.28 * finalLit, 0.35 + 0.45 * uBandSoft);
          vec3 indPart = reflectedLight.indirectDiffuse * aoInd * mix(vec3(0.95), shTint * 0.94, creviceK);
          float termBand = smoothstep(0.02, 0.34, finalLit) * (1.0 - smoothstep(0.32, 0.78, finalLit));
          vec3 sssTerm = baseAlb * nonMetal * mix(vec3(1.0, 0.86, 0.74), vec3(1.0, 0.72, 0.48), warmK) * termBand * (0.10 + uWrap * 0.8) * rawAo;

          vec3 styledDiff = dirPart + indPart + sssTerm;
          float dLum = dot(styledDiff, vec3(0.2126, 0.7152, 0.0722));
          styledDiff = mix(vec3(dLum), styledDiff, uHeroSat);

          vec3 specOut = (reflectedLight.directSpecular * aoDir + reflectedLight.indirectSpecular * aoSpec) * uSpecBoost;
          float sheenMask = smoothstep(0.46, 0.76, roughnessFactor) * (1.0 - metalnessFactor);
          float sheenVal = f3 * sheenMask * (0.22 + 0.78 * finalLit) * aoDir;
          vec3 sheenCol = mix(baseAlb * 1.12, vec3(1.0, 0.98, 0.93), 0.20);
          float coatGloss = (1.0 - smoothstep(0.18, 0.56, roughnessFactor)) * (1.0 - metalnessFactor * 0.5);
          float coatFres = (f2 * f2) * coatGloss * aoSpec;
          vec3 reflV = reflect(-vDir, nV);
          float cg = clamp(dot(reflV, vec3(-0.422, 0.744, 0.522)), 0.0, 1.0);
          float cg2 = cg * cg; float cg4 = cg2 * cg2; float cg8 = cg4 * cg4; float cg16 = cg8 * cg8; float cg32 = cg16 * cg16;
          float coatGlint = (cg32 * cg32) * coatGloss * aoDir * (0.35 + 0.65 * finalLit);
          vec3 outCol = styledDiff + specOut + sheenCol * sheenVal * 0.06 + vec3(0.96, 0.99, 1.05) * (coatFres * 0.24 + coatGlint * 0.38) + totalEmissiveRadiance;
          ${
            boxBev
              ? `
          if (length(vUnitBox) > 0.1) {
            vec3 ub = abs(vUnitBox);
            float m1 = max(ub.x, max(ub.y, ub.z));
            float m2 = ub.x + ub.y + ub.z - m1 - min(ub.x, min(ub.y, ub.z));
            float edgeBand = smoothstep(0.78, 0.95, m2);
            outCol += mix(baseAlb * 0.24, vec3(0.30, 0.28, 0.25), 0.38) * edgeBand * (0.25 + 0.75 * finalLit) * uBevelHi;
            if (uCharInk > 0.01) {
              vec3 tintedInk = baseAlb * vec3(0.22, 0.19, 0.28) + vec3(0.02, 0.015, 0.035);
              outCol = mix(outCol, tintedInk, edgeBand * (1.0 - finalLit) * 0.38 * uCharInk);
            }
          }`
              : ''
          }
          float rimRaw = mix(f3, f2, uBandSoft * 0.6) * smoothstep(-0.12, 0.72, nV.y) * aoDir;
          outCol += uLookRimCol * rimRaw * uRimAmt * 0.68 * (0.45 + 0.55 * baseAlb);
          if (uCharInk > 0.01) {
            float sil = smoothstep(0.66, 0.86, f1);
            vec3 tintedInk = baseAlb * vec3(0.22, 0.19, 0.28) + vec3(0.02, 0.015, 0.035);
            outCol = mix(outCol, tintedInk, sil * 0.78 * uCharInk);
          }
          outgoingLight = outCol;
          `
              : `
          outgoingLight += diffuseColor.rgb * (1.0 - metalnessFactor) * uEnvWrap;
          outgoingLight += uRimCol * f3 * uRimS * (0.4 + 0.6 * diffuseColor.rgb);
          float eLum = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722));
          outgoingLight = mix(vec3(eLum), outgoingLight, uEnvSatMul);
          `
          }
        }
        #include <opaque_fragment>`,
      );
  };
  mat.customProgramCacheKey = () => `worm_pbr_vc_v6_${key}`;
  mat.userData.shared = true;
  sharedPbrCache.set(key, mat);
  return mat;
}

export interface ActorRigUniforms {
  uFlash: { value: number };
  uSpineRot: { value: THREE.Vector3 };
  uSpineShift: { value: THREE.Vector3 };
  uSpineSpec: { value: THREE.Vector4 };
  uFootL: { value: THREE.Vector4 };
  uFootR: { value: THREE.Vector4 };
  uTailWag: { value: THREE.Vector4 };
  uEyeState: { value: THREE.Vector4 };
  uEyeLookX: { value: number };
}

export function createDefaultActorRigUniforms(): ActorRigUniforms {
  return {
    uFlash: { value: 0 },
    uSpineRot: { value: new THREE.Vector3(0, 0, 0) },
    uSpineShift: { value: new THREE.Vector3(0, 0, 0) },
    uSpineSpec: { value: new THREE.Vector4(0.155, 0.275, 0.325, 0.01) },
    uFootL: { value: new THREE.Vector4(0, 0, 0, 0) },
    uFootR: { value: new THREE.Vector4(0, 0, 0, 0) },
    uTailWag: { value: new THREE.Vector4(0, 0, 0, 0) },
    uEyeState: { value: new THREE.Vector4(0, 0, 1, 0) },
    uEyeLookX: { value: 0 },
  };
}

export interface ActorPbrMaterial extends THREE.MeshStandardMaterial {
  roastUniform: { value: number };
  rigUniforms: ActorRigUniforms;
}

const SMOOTH_RIG_GLSL_HEADER = `
attribute vec4 aRigInfo;
attribute vec3 aPartPivot;
uniform vec3 uSpineRot;
uniform vec3 uSpineShift;
uniform vec4 uSpineSpec;
uniform vec4 uFootL;
uniform vec4 uFootR;
uniform vec4 uTailWag;
uniform vec4 uEyeState;
uniform float uEyeLookX;

mat3 rigRotX(float a) {
  float c = cos(a); float s = sin(a);
  return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c);
}
mat3 rigRotY(float a) {
  float c = cos(a); float s = sin(a);
  return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
}
mat3 rigRotZ(float a) {
  float c = cos(a); float s = sin(a);
  return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0);
}
mat3 rigRotYXZ(vec3 e) {
  return rigRotY(e.y) * rigRotX(e.x) * rigRotZ(e.z);
}

void evalActorRig(vec3 inPos, vec3 inNrm, out vec3 outPos, out vec3 outNrm) {
  outPos = inPos;
  outNrm = inNrm;
  float code = aRigInfo.x;
  if (code < 0.5) {
    // 0: 躯干 / 翘尾 / 无缝连续长颈与刚性颅穹（C1 Cubic Hermite Spine，与 headBone 100% 严丝合缝锁步！）
    float wTail = aRigInfo.z;
    if (wTail > 0.001 && (abs(uTailWag.x) + abs(uTailWag.y) > 0.0005)) {
      vec3 tPiv = vec3(0.0, aRigInfo.w > 0.5 ? 0.11 : 0.07, -0.210);
      mat3 rT = rigRotY(uTailWag.x * wTail) * rigRotX(uTailWag.y * wTail);
      outPos = tPiv + rT * (outPos - tPiv);
      outNrm = normalize(rT * outNrm);
    }
    float tSp = aRigInfo.y;
    if (tSp > 0.001 && (dot(uSpineRot, uSpineRot) + dot(uSpineShift, uSpineShift) > 1e-7)) {
      float y0 = uSpineSpec.x;
      float y1 = uSpineSpec.y;
      float yHead = uSpineSpec.z;
      float zHead = uSpineSpec.w;
      vec3 pHead = vec3(0.0, yHead, zHead);
      mat3 rFull = rigRotYXZ(uSpineRot);
      if (tSp >= 0.999) {
        outPos = pHead + uSpineShift + rFull * (outPos - pHead);
        outNrm = normalize(rFull * outNrm);
      } else {
        float w = tSp * tSp * (3.0 - 2.0 * tSp);
        mat3 rW = rigRotYXZ(uSpineRot * w);
        vec3 p0 = vec3(0.0, y0, zHead);
        vec3 p1 = pHead + uSpineShift + rFull * vec3(0.0, y1 - yHead, 0.0);
        float segL = max(0.05, y1 - y0);
        vec3 m0 = vec3(0.0, segL, 0.0);
        vec3 m1 = rFull * vec3(0.0, segL, 0.0);
        float t2 = tSp * tSp;
        float t3 = t2 * tSp;
        vec3 cPos = (2.0 * t3 - 3.0 * t2 + 1.0) * p0
                  + (t3 - 2.0 * t2 + tSp) * m0
                  + (-2.0 * t3 + 3.0 * t2) * p1
                  + (t3 - t2) * m1;
        vec3 radial = vec3(outPos.x, 0.0, outPos.z - zHead);
        outPos = cPos + rW * radial;
        outNrm = normalize(rW * outNrm);
      }
    }
  } else if (code < 2.5) {
    // 1 = 左脚蹼(+X), 2 = 右脚蹼(-X)：围绕埋入腹底的踝关节做迈步、抬脚、蹬踢与防滑撑地！
    vec4 f = code < 1.5 ? uFootL : uFootR;
    if (dot(f, f) > 1e-7) {
      mat3 rF = rigRotX(f.x) * rigRotZ(f.w);
      outPos = aPartPivot + rF * (outPos - aPartPivot) + vec3(0.0, f.y, f.z);
      outNrm = normalize(rF * outNrm);
    }
  } else if (code > 3.5) {
    // 4 = 左眼, 5 = 右眼：围绕各自眼心做自然眨眼、开心眯眼、怒目斜压与眼神微扫！
    float blink = clamp(uEyeState.x, 0.0, 1.0);
    float mood = clamp(uEyeState.y, -1.0, 1.0);
    float esc = mix(1.0, uEyeState.z, 0.38);
    float sgn = aRigInfo.w;
    vec3 rel = outPos - aPartPivot;
    float squash = 1.0;
    float slope = 0.0;
    if (mood > 0.01) {
      // 大眼半宽约 36 mm。用连续弧线弯起眼角，避免原先压平下半球造成叠面。
      float q = rel.x / 0.036;
      squash = 1.0 - 0.70 * mood;
      slope = -0.60 * q * mood;
      rel.y = rel.y * squash + (0.007 - 0.0108 * q * q) * mood;
    } else if (mood < -0.01) {
      // 压低上半球，保留下眼缘轮廓。
      squash = 1.0 + 0.50 * mood * step(0.0, rel.y);
      slope = sgn * mood * 0.21;
      rel.y = rel.y * squash + slope * rel.x;
    }
    outNrm.y /= squash;
    outNrm.x -= slope * outNrm.y;
    vec3 eyeScale = vec3(esc * (1.0 + blink * 0.08), esc * mix(1.0, 0.085, blink), mix(1.0, 0.86, blink));
    rel *= eyeScale;
    outNrm = normalize(outNrm / eyeScale);
    outPos = aPartPivot + rel + vec3(uEyeLookX * 0.006, uEyeState.w * 0.005, 0.0);
  }
}
`;

function bindRigUniforms(sh: THREE.WebGLProgramParametersWithUniforms, rig: ActorRigUniforms): void {
  sh.uniforms.uFlash = rig.uFlash;
  sh.uniforms.uSpineRot = rig.uSpineRot;
  sh.uniforms.uSpineShift = rig.uSpineShift;
  sh.uniforms.uSpineSpec = rig.uSpineSpec;
  sh.uniforms.uFootL = rig.uFootL;
  sh.uniforms.uFootR = rig.uFootR;
  sh.uniforms.uTailWag = rig.uTailWag;
  sh.uniforms.uEyeState = rig.uEyeState;
  sh.uniforms.uEyeLookX = rig.uEyeLookX;
}

/** 为开启实时阴影的角色躯干创建共享程序的弹性深度材质（0 额外 Draw Call，影子随迈步/弯颈实时联动！） */
export function createSmoothActorDepthMat(rig: ActorRigUniforms): THREE.MeshDepthMaterial {
  const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  dm.onBeforeCompile = sh => {
    bindRigUniforms(sh, rig);
    sh.vertexShader =
      SMOOTH_RIG_GLSL_HEADER +
      sh.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec3 _dRigPos, _dRigNrm;
        evalActorRig(position, vec3(0.0, 1.0, 0.0), _dRigPos, _dRigNrm);
        transformed = _dRigPos;`,
      );
  };
  dm.customProgramCacheKey = () => 'worm_actor_smooth_depth_v1';
  return dm;
}

/**
 * 为每只倒角体素大鹅 / 肥鸭创建专属的潮玩软陶 PBR 材质（五套画风实时零卡顿联动）：
 * - 100% 基于真实世界太阳光、实时投影与 PMREM 环境反射，绝不伪造相机死光；
 * - 支持软陶柔光 Wrap、真实光照驱动的软色阶、色彩偏移清透阴影（零脏灰）、暖陶大地反弹、
 *   仅向光凸棱倒角高光、定向天光轮廓边，以及可选的仅角色细染色微勾线；
 * - 兼容 VoxChar 凸棱倒角（bevel）/ 保体积圆胖盲盒（plush）/ 原版体素（sharp）与烤鸭受创釉面。
 */
export function createActorPbrMat(isUi = false): ActorPbrMaterial {
  const roastUniform = { value: 0 };
  const rigUniforms = createDefaultActorRigUniforms();
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 1.0,
    metalness: 1.0,
    envMapIntensity: isUi ? 0.60 : 0.78,
  }) as ActorPbrMaterial;
  mat.roastUniform = roastUniform;
  mat.rigUniforms = rigUniforms;

  mat.onBeforeCompile = sh => {
    sh.uniforms.uRoast = roastUniform;
    sh.uniforms.uFlash = rigUniforms.uFlash;
    sh.uniforms.uRoundMode = ACTOR_ROUND.uMode;
    sh.uniforms.uWrap = LOOK_UNIFORMS.uWrap;
    sh.uniforms.uBandSoft = LOOK_UNIFORMS.uBandSoft;
    sh.uniforms.uShCool = LOOK_UNIFORMS.uShCool;
    sh.uniforms.uShWarm = LOOK_UNIFORMS.uShWarm;
    sh.uniforms.uShTintAmt = LOOK_UNIFORMS.uShTintAmt;
    sh.uniforms.uGroundBounce = LOOK_UNIFORMS.uGroundBounce;
    sh.uniforms.uBounceAmt = LOOK_UNIFORMS.uBounceAmt;
    sh.uniforms.uRimCol = LOOK_UNIFORMS.uRimCol;
    sh.uniforms.uRimAmt = LOOK_UNIFORMS.uRimAmt;
    sh.uniforms.uBevelHi = LOOK_UNIFORMS.uBevelHi;
    sh.uniforms.uSpecBoost = LOOK_UNIFORMS.uSpecBoost;
    sh.uniforms.uHeroSat = LOOK_UNIFORMS.uHeroSat;
    sh.uniforms.uCharInk = LOOK_UNIFORMS.uCharInk;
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
      'varying vec2 vPbr;\nvarying vec2 vVox;\nvarying vec2 vSize;\nvarying vec4 vOpen;\nvarying vec3 vViewT1;\nvarying vec3 vViewT2;\nvarying vec3 vWorldNrm;\n' +
      'uniform float uRoast;\nuniform float uFlash;\nuniform float uRoundMode;\nuniform float uWrap;\nuniform float uBandSoft;\n' +
      'uniform vec3 uShCool;\nuniform vec3 uShWarm;\nuniform float uShTintAmt;\nuniform vec3 uGroundBounce;\nuniform float uBounceAmt;\n' +
      'uniform vec3 uRimCol;\nuniform float uRimAmt;\nuniform float uBevelHi;\nuniform float uSpecBoost;\nuniform float uHeroSat;\nuniform float uCharInk;\n' +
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
            float dOpen = 1.0;
            if (vOpen.x > 0.5) dOpen = min(dOpen, vVox.x);
            if (vOpen.y > 0.5) dOpen = min(dOpen, vSize.x - vVox.x);
            if (vOpen.z > 0.5) dOpen = min(dOpen, vVox.y);
            if (vOpen.w > 0.5) dOpen = min(dOpen, vSize.y - vVox.y);
            voxOpenEdge = 1.0 - smoothstep(0.02, 0.16, dOpen);
          }
          if (uRoundMode > 1.5) {
            diffuseColor.rgb = mix(diffuseColor.rgb, pow(max(diffuseColor.rgb, vec3(0.001)), vec3(0.88)), 0.36);
          }`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          if (uRoundMode > 0.5 && (abs(voxTx) + abs(voxTy) > 0.001)) {
            float tiltStrength = uRoundMode > 1.5 ? 0.28 : 0.78;
            normal = normalize(normal + tiltStrength * (voxTx * normalize(vViewT1) + voxTy * normalize(vViewT2)));
          }`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          vec2 pm = (vPbr.x + vPbr.y < 0.001) ? vec2(0.78, 0.02) : vPbr;
          float baseR = uRoundMode > 1.5 ? mix(pm.x, 0.48, 0.28) : (uRoundMode > 0.5 ? mix(pm.x, 0.32, voxBevMask * 0.42) : pm.x);
          float rGlaze = mix(baseR, min(baseR, 0.20), clamp(uRoast, 0.0, 1.0) * 0.85);
          roughnessFactor = clamp(rGlaze, 0.08, 0.98);`,
        )
        .replace(
          '#include <metalnessmap_fragment>',
          `#include <metalnessmap_fragment>
          vec2 pm2 = (vPbr.x + vPbr.y < 0.001) ? vec2(0.78, 0.02) : vPbr;
          metalnessFactor = clamp(pm2.y, 0.0, 1.0);`,
        )
        .replace(
          '#include <opaque_fragment>',
          `{
            vec3 nView = normalize(normal);
            vec3 vDir = normalize(vViewPosition);
            float nDotV = clamp(dot(nView, vDir), 0.0, 1.0);
            vec3 baseAlb = max(diffuseColor.rgb, vec3(0.015));
            float albLum = max(dot(baseAlb, vec3(0.299, 0.587, 0.114)), 0.04);
            float nonMetal = max(0.15, 1.0 - metalnessFactor);

            // 1. 100% 基于真实太阳光与阴影贴图的明暗系数（随旋转、地貌、投射影实时准确变化）
            float dirIrr = dot(reflectedLight.directDiffuse, vec3(0.299, 0.587, 0.114)) / max(albLum * nonMetal, 0.03);
            float lit = clamp(dirIrr * 1.48, 0.0, 1.0);
            float softLit = mix(lit, smoothstep(0.05, 0.72, lit), 0.34);
            float bandLit = smoothstep(0.13, 0.29, lit) * 0.62 + smoothstep(0.56, 0.74, lit) * 0.38;
            float finalLit = mix(softLit, bandLit, uBandSoft);
            float shMask = 1.0 - smoothstep(0.05, 0.62, finalLit);

            // 2. 色彩偏移清透暗部（白羽入浅天蓝、黄橘入蜜琥珀，绝不脏灰！）+ 暖陶大地反弹
            float warmK = clamp((baseAlb.r - baseAlb.b) * 1.35 + (baseAlb.r + baseAlb.g * 0.45 - baseAlb.b * 1.45) * 0.35, 0.0, 1.0);
            vec3 shTint = mix(uShCool, uShWarm, warmK);
            vec3 styledDiff = reflectedLight.directDiffuse * mix(1.0, 0.76 + 0.46 * finalLit, 0.42 + 0.46 * uBandSoft)
                            + reflectedLight.indirectDiffuse * mix(vec3(1.0), shTint * 1.26, shMask * uShTintAmt)
                            + baseAlb * (1.0 - metalnessFactor) * uWrap * (0.34 + 0.66 * finalLit);

            vec3 wNrm = normalize(vWorldNrm);
            float downMask = pow(clamp(-wNrm.y * 0.65 + 0.35, 0.0, 1.0), 1.35);
            styledDiff += baseAlb * (1.0 - metalnessFactor) * uGroundBounce * downMask * uBounceAmt;

            // 主角局部通透提纯（与克制降饱和地形拉开视觉主次）
            float dLum = dot(styledDiff, vec3(0.2126, 0.7152, 0.0722));
            styledDiff = mix(vec3(dLum), styledDiff, uHeroSat);

            // 3. 物理高光分层（羽毛哑光、橘嘴/风镜缎面、黄铜/枪管金属亮泽）
            vec3 specOut = (reflectedLight.directSpecular + reflectedLight.indirectSpecular) * uSpecBoost;
            vec3 outCol = styledDiff + specOut + totalEmissiveRadiance;

            // 4. 仅向光真实外凸 90° 棱边柔和倒角受光高光（0 网格、0 脏黑边）
            if (vSize.x > 0.01 && uRoundMode < 1.5) {
              float litEdge = voxOpenEdge * (0.26 + 0.74 * finalLit) * smoothstep(-0.35, 0.55, wNrm.y + 0.35);
              outCol += mix(baseAlb * 0.24, vec3(0.28, 0.27, 0.24), 0.38) * litEdge * uBevelHi;
            }

            // 5. 干净侧上天光轮廓亮边（无需黑描边也能一眼从背景中跳出）
            float topSide = smoothstep(-0.32, 0.65, nView.y) * 0.75 + 0.25;
            float rimPow = mix(2.7, 2.15, uBandSoft);
            float rimRaw = pow(1.0 - nDotV, rimPow) * topSide;
            float rimVal = mix(rimRaw, smoothstep(0.24, 0.44, rimRaw) * 0.85, uBandSoft * 0.72);
            outCol += uRimCol * rimVal * uRimAmt * ${isUi ? '0.82' : '1.0'} * (0.45 + 0.55 * baseAlb) * (0.55 + 0.45 * (1.0 - shMask * 0.45));

            // 6. 可选【微勾线手办】模式：仅角色自身极细同色系染色软轮廓（绝不污染地形与草地）
            if (uCharInk > 0.01) {
              float sil = smoothstep(0.54, 0.78, 1.0 - nDotV);
              float crease = (vSize.x > 0.01 && uRoundMode < 1.5) ? voxOpenEdge * (1.0 - finalLit) * 0.56 : 0.0;
              float inkK = clamp(max(sil * 0.90, crease), 0.0, 1.0) * uCharInk;
              vec3 tintedInk = baseAlb * vec3(0.20, 0.17, 0.27) + vec3(0.022, 0.016, 0.040);
              outCol = mix(outCol, tintedInk, inkK);
            }

            outgoingLight = mix(outCol, vec3(2.15), clamp(uFlash, 0.0, 1.0));
          }
          #include <opaque_fragment>`,
        );
  };
  mat.customProgramCacheKey = () => `worm_actor_vox_pbr_v4_${isUi ? 'ui' : 'w'}`;
  return mat;
}

/**
 * 为 Blender 5.2 平滑《逃离鸭科夫》软陶角色创建电影级 PBR 材质：
 * - 真 BVH 48 射线烘焙顶点 AO (`aAo`) 驱动帽檐/嘴下/腰带/腋下/脚底柔和彩色接触暗影；
 * - 4:1 雕刻明暗素描（彻底清除洗白补光）、明暗交界暖色软陶次表面透光、冷天蓝暗面色偏与微磨砂软陶颗粒肌理；
 * - 物理清漆高光分层（哑光绒羽 / 缎面橘嘴与钢盔 / 亮泽金属金扣）与受创脆皮烤鸭釉面！
 */
export function createSmoothActorPbrMat(isUi = false): ActorPbrMaterial {
  const roastUniform = { value: 0 };
  const rigUniforms = createDefaultActorRigUniforms();
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 1.0,
    metalness: 1.0,
    envMapIntensity: isUi ? 0.56 : 0.68,
  }) as ActorPbrMaterial;
  mat.roastUniform = roastUniform;
  mat.rigUniforms = rigUniforms;

  mat.onBeforeCompile = sh => {
    sh.uniforms.uRoast = roastUniform;
    bindRigUniforms(sh, rigUniforms);
    sh.uniforms.uWrap = LOOK_UNIFORMS.uWrap;
    sh.uniforms.uBandSoft = LOOK_UNIFORMS.uBandSoft;
    sh.uniforms.uShCool = LOOK_UNIFORMS.uShCool;
    sh.uniforms.uShWarm = LOOK_UNIFORMS.uShWarm;
    sh.uniforms.uShTintAmt = LOOK_UNIFORMS.uShTintAmt;
    sh.uniforms.uGroundBounce = LOOK_UNIFORMS.uGroundBounce;
    sh.uniforms.uBounceAmt = LOOK_UNIFORMS.uBounceAmt;
    sh.uniforms.uRimCol = LOOK_UNIFORMS.uRimCol;
    sh.uniforms.uRimAmt = LOOK_UNIFORMS.uRimAmt;
    sh.uniforms.uSpecBoost = LOOK_UNIFORMS.uSpecBoost;
    sh.uniforms.uHeroSat = LOOK_UNIFORMS.uHeroSat;
    sh.uniforms.uCharInk = LOOK_UNIFORMS.uCharInk;
    sh.uniforms.uMicroTex = { value: getSharedMicroNoiseTex() };

    sh.vertexShader =
      SMOOTH_RIG_GLSL_HEADER +
      'attribute vec2 aPbr;\nattribute float aAo;\nvarying vec2 vPbr;\nvarying float vAo;\nvarying vec4 vEye;\nvarying vec3 vObjPos;\nvarying mat3 vObjToView;\n' +
      sh.vertexShader
        .replace(
          '#include <beginnormal_vertex>',
          `#include <beginnormal_vertex>
          vec3 _rigPos, _rigNrm;
          evalActorRig(position, objectNormal, _rigPos, _rigNrm);
          objectNormal = _rigNrm;
          vEye = vec4(0.0);
          if (aRigInfo.x > 3.5) {
            // 在视平面内量取未眨眼时相对眼心的距离，单位为眼半高，转身时左右眼共享光向。
            vec3 toEye = mat3(modelViewMatrix) * (position - aPartPivot);
            float halfHeight = max(length(modelViewMatrix[1].xyz) * 0.0435, 1e-6);
            vEye = vec4(toEye.xy / halfHeight, 1.0, 1.0 - smoothstep(0.28, 0.82, uEyeState.x));
          }
          vObjToView = normalMatrix;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          transformed = _rigPos;
          vPbr = aPbr;
          vAo = aAo;
          vObjPos = position;`,
        );

    sh.fragmentShader =
      'varying vec2 vPbr;\nvarying float vAo;\nvarying vec4 vEye;\nvarying vec3 vObjPos;\nvarying mat3 vObjToView;\n' +
      'uniform float uRoast;\nuniform float uFlash;\nuniform float uWrap;\nuniform float uBandSoft;\n' +
      'uniform vec3 uShCool;\nuniform vec3 uShWarm;\nuniform float uShTintAmt;\nuniform vec3 uGroundBounce;\nuniform float uBounceAmt;\n' +
      'uniform vec3 uRimCol;\nuniform float uRimAmt;\nuniform float uSpecBoost;\nuniform float uHeroSat;\nuniform float uCharInk;\nuniform sampler2D uMicroTex;\n' +
      sh.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          // 单次 128² 无缝预烘焙微噪声贴图采样，替代 48 次每像素 3D Hash（法线/粗糙度/软陶微颗粒全复用！）
          vec4 actClaySample = texture2D(uMicroTex, vObjPos.xy * 1.65 + vec2(vObjPos.z * 0.89, -vObjPos.z * 0.63));`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          // 预烘焙软陶手工微法线扰动（羽毛哑光细腻、橘嘴风镜瓷滑，零 3D Hash 开销！）
          {
            vec2 pmPre = (vPbr.x + vPbr.y < 0.001) ? vec2(0.56, 0.02) : vPbr;
            if (pmPre.y < 0.45) {
              vec2 g2 = (actClaySample.ba - 0.5) * 0.56;
              vec3 bumpV = vObjToView * vec3(g2.x, g2.y, (actClaySample.g - 0.5) * 0.24);
              bumpV -= normal * dot(bumpV, normal);
              float bScale = mix(0.05, 0.28, smoothstep(0.24, 0.68, pmPre.x)) * (1.0 - pmPre.y);
              normal = normalize(normal + bumpV * bScale);
            }
          }`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          vec2 pm = (vPbr.x + vPbr.y < 0.001) ? vec2(0.56, 0.02) : vPbr;
          float clayR = (actClaySample.r - 0.5) * 0.065 * (1.0 - pm.y);
          float rGlaze = mix(pm.x + clayR, min(pm.x, 0.18), clamp(uRoast, 0.0, 1.0) * 0.85);
          roughnessFactor = clamp(rGlaze, 0.08, 0.96);`,
        )
        .replace(
          '#include <metalnessmap_fragment>',
          `#include <metalnessmap_fragment>
          vec2 pm2 = (vPbr.x + vPbr.y < 0.001) ? vec2(0.56, 0.02) : vPbr;
          metalnessFactor = clamp(pm2.y, 0.0, 1.0);`,
        )
        .replace(
          '#include <opaque_fragment>',
          `{
            vec3 nView = normalize(normal);
            vec3 vDir = normalize(vViewPosition);
            float nDotV = clamp(dot(nView, vDir), 0.0, 1.0);
            float f1 = 1.0 - nDotV;
            float f2 = f1 * f1;
            float f3 = f2 * f1;
            vec3 baseAlb = max(diffuseColor.rgb, vec3(0.015));
            float albLum = max(dot(baseAlb, vec3(0.299, 0.587, 0.114)), 0.04);
            float nonMetal = max(0.12, 1.0 - metalnessFactor);

            // 1. Blender 48 射线 BVH 真实接触与缝隙遮蔽（帽檐下/鸭嘴下/腰带/腋下立体压暗，同时保持鲜亮通透绝不发脏！）
            float rawAo = (vAo > 0.01) ? clamp(vAo, 0.22, 1.0) : 1.0;
            float aoInd = mix(0.30, 1.0, rawAo);
            float aoDir = mix(0.56, 1.0, rawAo * 0.85 + 0.15);
            float aoSpec = mix(0.18, 1.0, rawAo * rawAo);

            // 极细软陶微颗粒起伏（复用 actClaySample，零额外采样）
            float microGrain = (actClaySample.g - 0.5) * 0.040 * nonMetal;
            baseAlb = clamp(baseAlb * (1.0 + microGrain), vec3(0.0), vec3(1.0));

            // 2. 4:1 电影级真实太阳光素描关系（不再人为洗白背光面！）
            float dirIrr = dot(reflectedLight.directDiffuse, vec3(0.299, 0.587, 0.114)) / max(albLum * nonMetal, 0.03);
            float lit = clamp(dirIrr * 1.08, 0.0, 1.0);
            float softLit = mix(lit, smoothstep(0.04, 0.78, lit), 0.25);
            float bandLit = smoothstep(0.13, 0.29, lit) * 0.62 + smoothstep(0.56, 0.74, lit) * 0.38;
            float finalLit = mix(softLit, bandLit, uBandSoft);
            float shMask = 1.0 - smoothstep(0.06, 0.56, finalLit);

            // 3. 色彩偏移清透阴影与彩色缝隙 AO（白羽暗部入干净天青紫，橘黄入焦糖蜜琥珀！）
            float warmK = clamp((baseAlb.r - baseAlb.b) * 1.35 + (baseAlb.r + baseAlb.g * 0.45 - baseAlb.b * 1.45) * 0.35, 0.0, 1.0);
            vec3 shTint = mix(uShCool, uShWarm, warmK);
            float creviceK = clamp(shMask * uShTintAmt + (1.0 - rawAo) * 0.85, 0.0, 1.0);

            vec3 dirPart = reflectedLight.directDiffuse * aoDir * mix(1.0, 0.88 + 0.24 * finalLit, 0.35 + 0.45 * uBandSoft);
            vec3 indPart = reflectedLight.indirectDiffuse * aoInd * mix(vec3(0.96), shTint * 0.96, creviceK);

            // 明暗交界线 + 薄边缘逆光暖色软胶次表面透光 (Subsurface Translucency SSS：鸭嘴/脚蹼/红帽带透出温润果冻光！)
            float termBand = smoothstep(0.02, 0.36, finalLit) * (1.0 - smoothstep(0.34, 0.80, finalLit));
            float thinEdgeSss = (f2 * sqrt(f1 + 1e-4)) * (0.18 + 0.82 * finalLit) * (0.35 + 0.65 * warmK);
            vec3 sssCol = mix(vec3(1.0, 0.86, 0.74), vec3(1.0, 0.64, 0.36), warmK);
            vec3 sssTerm = baseAlb * nonMetal * sssCol * (termBand * (0.13 + uWrap * 0.75) + thinEdgeSss * 0.14) * rawAo;

            // 克制的底部暖地面反弹光（同样受真实 AO 约束，绝不洗亮脚底缝隙）
            vec3 wNrm = inverseTransformDirection(nView, viewMatrix);
            float dm0 = clamp(-wNrm.y * 0.70 + 0.25, 0.0, 1.0);
            float downMask = dm0 * sqrt(dm0 + 1e-4);
            vec3 bouncePart = baseAlb * nonMetal * uGroundBounce * downMask * uBounceAmt * 0.62 * aoInd;

            vec3 styledDiff = dirPart + indPart + sssTerm + bouncePart;
            float dLum = dot(styledDiff, vec3(0.2126, 0.7152, 0.0722));
            styledDiff = mix(vec3(dLum), styledDiff, uHeroSat);

            // 4. 多瓣物理高光分层（全连乘替代 pow()，零视觉损失、移动端 GPU 提速明显！）
            vec3 specOut = (reflectedLight.directSpecular * aoDir + reflectedLight.indirectSpecular * aoSpec) * uSpecBoost;
            float sheenMask = smoothstep(0.46, 0.76, roughnessFactor) * (1.0 - metalnessFactor);
            float sheenVal = f3 * sheenMask * (0.22 + 0.78 * finalLit) * aoDir;
            vec3 sheenCol = mix(baseAlb * 1.14, vec3(1.0, 0.98, 0.94), 0.22);

            float coatGloss = (1.0 - smoothstep(0.18, 0.58, roughnessFactor)) * (1.0 - metalnessFactor * 0.52);
            float coatFres = (f2 * f2) * coatGloss * aoSpec;
            vec3 reflV = reflect(-vDir, nView);
            float ck = clamp(dot(reflV, vec3(-0.419, 0.758, 0.499)), 0.0, 1.0);
            float ck2 = ck * ck; float ck4 = ck2 * ck2; float ck8 = ck4 * ck4; float ck16 = ck8 * ck8; float ck32 = ck16 * ck16;
            float coatKey = (ck32 * ck32) * coatGloss * aoDir * (0.35 + 0.65 * finalLit);
            vec3 outCol = styledDiff + specOut + sheenCol * sheenVal * 0.07 + vec3(0.98, 0.99, 1.06) * (coatFres * 0.26 + coatKey * 0.48) + totalEmissiveRadiance;

            // 5. 仅顶侧背光边缘干净勾出阳光轮廓丝光（受 AO 与受光面调制，绝不整体泛白）
            float topSide = smoothstep(-0.10, 0.74, nView.y);
            float rimRaw = mix(f3, f2, uBandSoft * 0.65) * topSide * aoDir;
            float rimVal = mix(rimRaw, smoothstep(0.22, 0.44, rimRaw) * 0.85, uBandSoft * 0.65);
            outCol += uRimCol * rimVal * uRimAmt * ${isUi ? '0.68' : '0.88'} * (0.45 + 0.55 * baseAlb);

            // 主窗光和小反光随眼球形变一起收窄，眨眼时只留下深色眼线。
            if (vEye.z > 0.0) {
              vec2 key = vec2(-0.46, 0.53);
              #if NUM_DIR_LIGHTS > 0
                key += 0.58 * directionalLights[0].direction.xy;
              #endif
              key = normalize(key);
              vec2 spot = vEye.xy - key * 0.36;
              vec2 second = spot - vec2(key.y, -key.x) * 0.39;
              float aa = clamp(0.48 * fwidth(vEye.x), 0.025, 0.22);
              float mainLight = 1.0 - smoothstep(0.235 - aa, 0.235 + aa, length(spot));
              float fillLight = 1.0 - smoothstep(0.095 - aa, 0.095 + aa, length(second));
              float sky = smoothstep(0.10, 0.90, reflV.y);
              vec3 glass = min(outCol, vec3(0.028)) + vec3(0.043, 0.082, 0.13) * sky;
              outCol = glass + vec3(1.45, 1.54, 1.60) * (mainLight + fillLight * 0.38) * vEye.w;
            }

            if (uCharInk > 0.01) {
              float sil = smoothstep(0.56, 0.80, f1);
              vec3 tintedInk = baseAlb * vec3(0.20, 0.17, 0.27) + vec3(0.022, 0.016, 0.040);
              outCol = mix(outCol, tintedInk, sil * 0.88 * uCharInk);
            }

            outgoingLight = mix(outCol, vec3(2.25), clamp(uFlash, 0.0, 1.0));
          }
          #include <opaque_fragment>`,
        );
  };
  mat.customProgramCacheKey = () => `worm_actor_smooth_pbr_v6_${isUi ? 'ui' : 'w'}`;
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
