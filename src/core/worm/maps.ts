// 《嘎嘎乱炸》12 张多尺寸 × 6 主题 × 多策略手工精品地图规格注册表（零渲染依赖，前后端权威共享）
// 设计原则：
// - 「手工精雕骨架 × 确定性轻量微变体」混合范式：单人闯关 100% 固定精准可复盘，联机与乱斗在 12 张大风格骨架上叠加安全微起伏与 50% 镜像翻转
// - 5 种战区尺寸档位（紧凑 39m / 标准 56m / 高塔 46×34m / 宽幅 73m / 终局巨堡 67×34m），彻底摆脱单一 56×28 方块套路
import { CELL, type BiomeId } from './data';

export type MapSizeClass = 'compact' | 'standard' | 'tall' | 'wide' | 'colossal';

export interface MapDims {
  sizeClass: MapSizeClass;
  sizeLabel: string;
  gw: number;
  gh: number;
  fstep: number;
  fnx: number;
  fny: number;
  worldW: number;
  worldH: number;
  halfW: number;
}

export const MAP_SIZE_DIMS: Record<MapSizeClass, MapDims> = {
  compact: {
    sizeClass: 'compact',
    sizeLabel: '紧凑',
    gw: 112,
    gh: 70,
    fstep: 0.14,
    fnx: 281,
    fny: 176,
    worldW: 112 * CELL, // 39.20m
    worldH: 70 * CELL,  // 24.50m
    halfW: (112 * CELL) / 2, // 19.60m
  },
  standard: {
    sizeClass: 'standard',
    sizeLabel: '标准',
    gw: 160,
    gh: 80,
    fstep: 0.14,
    fnx: 401,
    fny: 201,
    worldW: 160 * CELL, // 56.00m
    worldH: 80 * CELL,  // 28.00m
    halfW: (160 * CELL) / 2, // 28.00m
  },
  tall: {
    sizeClass: 'tall',
    sizeLabel: '高耸',
    gw: 132,
    gh: 96,
    fstep: 0.14,
    fnx: 331,
    fny: 241,
    worldW: 132 * CELL, // 46.20m
    worldH: 96 * CELL,  // 33.60m
    halfW: (132 * CELL) / 2, // 23.10m
  },
  wide: {
    sizeClass: 'wide',
    sizeLabel: '宽幅',
    gw: 208,
    gh: 80,
    fstep: 0.16,
    fnx: 456,
    fny: 176,
    worldW: 208 * CELL, // 72.80m
    worldH: 80 * CELL,  // 28.00m
    halfW: (208 * CELL) / 2, // 36.40m
  },
  colossal: {
    sizeClass: 'colossal',
    sizeLabel: '巨堡',
    gw: 192,
    gh: 96,
    fstep: 0.16,
    fnx: 421,
    fny: 211,
    worldW: 192 * CELL, // 67.20m
    worldH: 96 * CELL,  // 33.60m
    halfW: (192 * CELL) / 2, // 33.60m
  },
};

export type MapId =
  | 'village_arch'
  | 'twin_atolls'
  | 'windmill_hills'
  | 'rust_drydock'
  | 'iron_battleship'
  | 'crane_spire'
  | 'frost_cavern'
  | 'glacier_peaks'
  | 'dune_pyramid'
  | 'canyon_arches'
  | 'sakura_sanctuary'
  | 'obsidian_citadel';

export const MAP_IDS: readonly MapId[] = [
  'village_arch',
  'twin_atolls',
  'windmill_hills',
  'rust_drydock',
  'iron_battleship',
  'crane_spire',
  'frost_cavern',
  'glacier_peaks',
  'dune_pyramid',
  'canyon_arches',
  'sakura_sanctuary',
  'obsidian_citadel',
];

export interface MapSpec {
  id: MapId;
  name: string;
  tagline: string;
  strategyTip: string;
  biome: BiomeId;
  sizeClass: MapSizeClass;
  /** 初始水位高度（米） */
  waterY: number;
  /** 是否内置深邃凹陷洞窟/建筑背墙层 */
  hasBackwall: boolean;
  /** 是否在联机/乱斗时允许安全水平镜像 */
  allowMirror: boolean;
  /** 地表有机微扰动幅度（联机/乱斗微变体） */
  variantAmp: number;
  /** 兼容旧版 0/1/2 原型分类 */
  archetype: 0 | 1 | 2;
  /** 建议单局基础油桶与地雷密度系数 */
  barrelBonus: number;
  mineBonus: number;
}

export const MAP_SPECS: Record<MapId, MapSpec> = {
  village_arch: {
    id: 'village_arch',
    name: '双桥翡翠湾',
    tagline: '弧拱石桥 · 全能对决',
    strategyTip: '炸断中央石拱桥送桥上敌鹅落海，或钻进拱洞躲避高抛火箭',
    biome: 'meadow',
    sizeClass: 'standard',
    waterY: 2.1,
    hasBackwall: true,
    allowMirror: true,
    variantAmp: 0.24,
    archetype: 0,
    barrelBonus: 0,
    mineBonus: 0,
  },
  twin_atolls: {
    id: 'twin_atolls',
    name: '袖珍礁斗场',
    tagline: '紧凑贴脸 · 挥棒送海',
    strategyTip: '袖珍双礁紧贴窄海峡，全垒棒、升龙翅与贴脸手雷一击落水',
    biome: 'meadow',
    sizeClass: 'compact',
    waterY: 2.3,
    hasBackwall: false,
    allowMirror: true,
    variantAmp: 0.18,
    archetype: 1,
    barrelBonus: 1,
    mineBonus: 0,
  },
  windmill_hills: {
    id: 'windmill_hills',
    name: '风车梯田坡',
    tagline: '宽幅丘陵 · 滚雷狙击',
    strategyTip: '四重起伏绿坡连通山腰溶洞，香蕉弹与燃烧瓶顺坡滚落洗地',
    biome: 'meadow',
    sizeClass: 'wide',
    waterY: 2.1,
    hasBackwall: true,
    allowMirror: true,
    variantAmp: 0.30,
    archetype: 2,
    barrelBonus: 1,
    mineBonus: 1,
  },
  rust_drydock: {
    id: 'rust_drydock',
    name: '双坞断桥港',
    tagline: '钢舱掩体 · 钻墙突袭',
    strategyTip: '多层船坞钢壁与防空暗舱，善用钻地枪穿壁与跳跳雷拐弯清舱',
    biome: 'rust',
    sizeClass: 'standard',
    waterY: 2.1,
    hasBackwall: true,
    allowMirror: true,
    variantAmp: 0.18,
    archetype: 2,
    barrelBonus: 1,
    mineBonus: 1,
  },
  iron_battleship: {
    id: 'iron_battleship',
    name: '巨舰接舷战',
    tagline: '双舰对轰 · 跨海空降',
    strategyTip: '双层钢铁战舰隔海对峙！空袭轰舰桥，喷气包跨海偷舱放雷管',
    biome: 'rust',
    sizeClass: 'wide',
    waterY: 2.2,
    hasBackwall: true,
    allowMirror: true,
    variantAmp: 0.14,
    archetype: 0,
    barrelBonus: 2,
    mineBonus: 1,
  },
  crane_spire: {
    id: 'crane_spire',
    name: '钢塔吊机井',
    tagline: '高耸悬台 · 升龙夺顶',
    strategyTip: '高耸钢塔与悬吊集装箱浮台，喷气包抢制高点或火焰升龙穿顶挑飞',
    biome: 'rust',
    sizeClass: 'tall',
    waterY: 2.1,
    hasBackwall: false,
    allowMirror: true,
    variantAmp: 0.16,
    archetype: 1,
    barrelBonus: 1,
    mineBonus: 0,
  },
  frost_cavern: {
    id: 'frost_cavern',
    name: '极光冰窟谷',
    tagline: '冰穹溶洞 · 反弹智斗',
    strategyTip: '厚重冰穹挡住空袭！低角弹跳手雷、暴走自爆鸡与钻地枪破冰致胜',
    biome: 'glacier',
    sizeClass: 'standard',
    waterY: 2.1,
    hasBackwall: true,
    allowMirror: true,
    variantAmp: 0.24,
    archetype: 2,
    barrelBonus: 0,
    mineBonus: 1,
  },
  glacier_peaks: {
    id: 'glacier_peaks',
    name: '碎冰浮岛阵',
    tagline: '紧凑脆冰 · 落海秒杀',
    strategyTip: '错落薄冰浮岛下方全是极地冰海，一炮轰裂冰板整队下水泡澡',
    biome: 'glacier',
    sizeClass: 'compact',
    waterY: 2.3,
    hasBackwall: false,
    allowMirror: true,
    variantAmp: 0.20,
    archetype: 1,
    barrelBonus: 0,
    mineBonus: 0,
  },
  dune_pyramid: {
    id: 'dune_pyramid',
    name: '法老金字塔',
    tagline: '高耸神殿 · 密室攻防',
    strategyTip: '阶梯金字塔藏有弧顶密室：登顶压制全场，或钻进密室躲避空袭',
    biome: 'desert',
    sizeClass: 'tall',
    waterY: 2.1,
    hasBackwall: true,
    allowMirror: true,
    variantAmp: 0.20,
    archetype: 2,
    barrelBonus: 1,
    mineBonus: 1,
  },
  canyon_arches: {
    id: 'canyon_arches',
    name: '赤石双拱峡',
    tagline: '宽幅绝壁 · 绕拱长射',
    strategyTip: '双层风蚀天然红岩大拱横跨绿洲，借风绕柱狙击或直接炸塌拱梁',
    biome: 'desert',
    sizeClass: 'wide',
    waterY: 2.1,
    hasBackwall: false,
    allowMirror: true,
    variantAmp: 0.28,
    archetype: 0,
    barrelBonus: 1,
    mineBonus: 1,
  },
  sakura_sanctuary: {
    id: 'sakura_sanctuary',
    name: '浮樱云中阁',
    tagline: '高耸浮岛 · 立体跳台',
    strategyTip: '层叠浮空樱岛配古石阶桥，后空翻与喷气包立体穿梭打高低差奇袭',
    biome: 'sakura',
    sizeClass: 'tall',
    waterY: 2.1,
    hasBackwall: false,
    allowMirror: true,
    variantAmp: 0.22,
    archetype: 1,
    barrelBonus: 0,
    mineBonus: 0,
  },
  obsidian_citadel: {
    id: 'obsidian_citadel',
    name: '黑曜鹅皇城',
    tagline: '终局巨堡 · 史诗攻城',
    strategyTip: '超大火山熔渊双翼堡垒！王座高台、熔火护城桥与油桶链爆终极对决',
    biome: 'magma',
    sizeClass: 'colossal',
    waterY: 2.2,
    hasBackwall: true,
    allowMirror: true,
    variantAmp: 0.22,
    archetype: 2,
    barrelBonus: 2,
    mineBonus: 2,
  },
};

export function isMapId(v: unknown): v is MapId {
  return typeof v === 'string' && (MAP_IDS as readonly string[]).includes(v);
}

export function getMapSpec(mapId: MapId): MapSpec {
  return MAP_SPECS[mapId] ?? MAP_SPECS.village_arch;
}

export function getMapDims(idOrSize: MapId | MapSizeClass): MapDims {
  if (idOrSize in MAP_SIZE_DIMS) {
    return MAP_SIZE_DIMS[idOrSize as MapSizeClass];
  }
  return MAP_SIZE_DIMS[getMapSpec(idOrSize as MapId).sizeClass];
}

/** 根据种子（与可选限定地貌）确定性挑出 1 张精品地图 */
export function pickMapForSeed(seed: number, forcedBiome?: BiomeId): MapId {
  const s = Math.abs(Math.trunc(seed));
  if (forcedBiome) {
    const pool = MAP_IDS.filter(id => MAP_SPECS[id].biome === forcedBiome);
    if (pool.length > 0) return pool[s % pool.length];
  }
  return MAP_IDS[s % MAP_IDS.length];
}
