// 《嘎嘎乱炸》核心数值、百战天虫原版标准 19 武/道具规格表与奇葩词条规格表（纯数据，无渲染依赖）

export const CELL = 0.35,
  GW = 160,
  GH = 80,
  HALF_W = (GW * CELL) / 2;

export type WeaponId =
  | 'bazooka'
  | 'grenade'
  | 'cluster'
  | 'banana'
  | 'holy'
  | 'dynamite'
  | 'sheep'
  | 'petrol'
  | 'shotgun'
  | 'bat'
  | 'firepunch'
  | 'blowtorch'
  | 'drill'
  | 'girder'
  | 'rope'
  | 'jetpack'
  | 'parachute'
  | 'teleport'
  | 'airstrike';

export const WEAPON_IDS: WeaponId[] = [
  'bazooka',
  'grenade',
  'cluster',
  'banana',
  'holy',
  'dynamite',
  'sheep',
  'petrol',
  'shotgun',
  'bat',
  'firepunch',
  'blowtorch',
  'drill',
  'girder',
  'rope',
  'jetpack',
  'parachute',
  'teleport',
  'airstrike',
];

/** 军火库四行原版经典分类排布（每行最多 5 格，清晰区分抛射/爆破/近战挖建/位移道具） */
export const WEAPON_ROWS: Array<{ label: string; color: string; items: WeaponId[] }> = [
  {
    label: '抛射与枪械',
    color: '#ffe052',
    items: ['bazooka', 'shotgun', 'grenade', 'cluster', 'petrol'],
  },
  {
    label: '爆破与特武',
    color: '#ff7d66',
    items: ['banana', 'holy', 'dynamite', 'sheep', 'airstrike'],
  },
  {
    label: '近战与改地形',
    color: '#7ef5a8',
    items: ['bat', 'firepunch', 'blowtorch', 'drill', 'girder'],
  },
  {
    label: '位移工具',
    color: '#6ce8ff',
    items: ['rope', 'jetpack', 'parachute', 'teleport'],
  },
];

/** 喷气包 / 忍者钩绳 / 降落伞悬空期间允许直接从半空脚下快捷空投的武器 */
export const JETPACK_DROP_WEAPONS: ReadonlySet<WeaponId> = new Set<WeaponId>([
  'grenade',
  'cluster',
  'banana',
  'holy',
  'dynamite',
  'petrol',
]);

/** 支持 1~5 秒可调引信的弹跳延时手雷系 */
export const FUSE_WEAPONS: ReadonlySet<WeaponId> = new Set<WeaponId>([
  'grenade',
  'cluster',
  'banana',
]);

/** 钢梁 6 档标准倾角（度 -> 弧度）：水平、±30°、±60°、垂直 */
export const GIRDER_ANGLES_DEG = [0, 30, 60, 90, -60, -30] as const;
export const GIRDER_HALF_LEN_SHORT = 1.45;
export const GIRDER_HALF_LEN_LONG = 2.35;
export const GIRDER_HALF_THICK = 0.26;

/** 原版百战天虫单向蓄力总速率（0.06 -> 1.00 约 1.52 秒满格自动发射） */
export const CHARGE_MIN = 0.06;
export const CHARGE_RATE = 0.62;

export type WeaponCategory = 'ballistic' | 'thrown' | 'special' | 'melee' | 'utility';

export interface WeaponSpec {
  id: WeaponId;
  cat: WeaponCategory;
  ammo: number;
  charge: boolean;
  windK: number;
  speedMin: number;
  speedMax: number;
  grav: number;
  radius: number;
  dmg: number;
  knock: number;
  fuse?: number;
  /** 弧面法线弹性系数（仅弹跳抛射物生效） */
  bounce?: number;
  /** 开火后赋予的完整撤离跑位时间（秒，对标 Worms W.M.D. RetreatTime） */
  retreatSec: number;
}

/** 原版细腻蓄力速度映射曲线：低蓄力可轻抛脚边 1~3m，中高蓄力线性发力横跨孤礁 */
export function calcLaunchSpeed(spec: Pick<WeaponSpec, 'speedMin' | 'speedMax'>, power: number): number {
  const p = power < 0.04 ? 0.04 : power > 1 ? 1 : power;
  return spec.speedMin + Math.pow(p, 1.18) * (spec.speedMax - spec.speedMin);
}

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  bazooka: {
    id: 'bazooka',
    cat: 'ballistic',
    ammo: -1,
    charge: true,
    windK: 1.0,
    speedMin: 3.2,
    speedMax: 27.2,
    grav: 17.2,
    radius: 2.45,
    dmg: 50,
    knock: 15.0,
    retreatSec: 2.8,
  },
  grenade: {
    id: 'grenade',
    cat: 'thrown',
    ammo: -1,
    charge: true,
    windK: 0,
    speedMin: 2.4,
    speedMax: 21.8,
    grav: 17.8,
    radius: 2.45,
    dmg: 48,
    knock: 14.2,
    fuse: 3,
    bounce: 0.6,
    retreatSec: 3.0,
  },
  cluster: {
    id: 'cluster',
    cat: 'thrown',
    ammo: 3,
    charge: true,
    windK: 0,
    speedMin: 2.4,
    speedMax: 22.0,
    grav: 17.8,
    radius: 1.8,
    dmg: 30,
    knock: 11.2,
    fuse: 3,
    bounce: 0.55,
    retreatSec: 3.0,
  },
  banana: {
    id: 'banana',
    cat: 'thrown',
    ammo: 2,
    charge: true,
    windK: 0,
    speedMin: 2.5,
    speedMax: 22.4,
    grav: 17.8,
    radius: 1.95,
    dmg: 34,
    knock: 12.2,
    fuse: 3,
    bounce: 0.84,
    retreatSec: 3.2,
  },
  holy: {
    id: 'holy',
    cat: 'special',
    ammo: 1,
    charge: true,
    windK: 0,
    speedMin: 2.2,
    speedMax: 19.6,
    grav: 18.6,
    radius: 4.0,
    dmg: 90,
    knock: 22.5,
    fuse: 3.0,
    bounce: 0.44,
    retreatSec: 3.8,
  },
  dynamite: {
    id: 'dynamite',
    cat: 'special',
    ammo: 2,
    charge: false,
    windK: 0,
    speedMin: 0,
    speedMax: 0,
    grav: 19,
    radius: 3.55,
    dmg: 75,
    knock: 19.5,
    fuse: 4.5,
    retreatSec: 4.8,
  },
  sheep: {
    id: 'sheep',
    cat: 'special',
    ammo: 2,
    charge: false,
    windK: 0,
    speedMin: 0,
    speedMax: 0,
    grav: 20,
    radius: 3.2,
    dmg: 70,
    knock: 18.5,
    fuse: 7.5,
    retreatSec: 3.2,
  },
  petrol: {
    id: 'petrol',
    cat: 'thrown',
    ammo: 3,
    charge: true,
    windK: 0.15,
    speedMin: 2.4,
    speedMax: 21.2,
    grav: 17.8,
    radius: 1.3,
    dmg: 20,
    knock: 6.8,
    retreatSec: 3.0,
  },
  shotgun: {
    id: 'shotgun',
    cat: 'ballistic',
    ammo: -1,
    charge: false,
    windK: 0,
    speedMin: 40,
    speedMax: 40,
    grav: 0,
    radius: 0.6,
    dmg: 25,
    knock: 12.2,
    retreatSec: 2.6,
  },
  bat: {
    id: 'bat',
    cat: 'melee',
    ammo: -1,
    charge: false,
    windK: 0,
    speedMin: 0,
    speedMax: 0,
    grav: 0,
    radius: 1.9,
    dmg: 30,
    knock: 23.0,
    retreatSec: 3.0,
  },
  firepunch: {
    id: 'firepunch',
    cat: 'melee',
    ammo: -1,
    charge: false,
    windK: 0,
    speedMin: 0,
    speedMax: 0,
    grav: 0,
    radius: 1.45,
    dmg: 32,
    knock: 20.5,
    retreatSec: 3.0,
  },
  blowtorch: {
    id: 'blowtorch',
    cat: 'utility',
    ammo: 3,
    charge: false,
    windK: 0,
    speedMin: 0,
    speedMax: 0,
    grav: 0,
    radius: 0.92,
    dmg: 16,
    knock: 7.2,
    retreatSec: 2.8,
  },
  drill: {
    id: 'drill',
    cat: 'utility',
    ammo: 3,
    charge: false,
    windK: 0,
    speedMin: 0,
    speedMax: 0,
    grav: 0,
    radius: 0.86,
    dmg: 14,
    knock: 6.0,
    retreatSec: 2.8,
  },
  girder: {
    id: 'girder',
    cat: 'utility',
    ammo: 3,
    charge: false,
    windK: 0,
    speedMin: 0,
    speedMax: 0,
    grav: 0,
    radius: 0,
    dmg: 0,
    knock: 0,
    retreatSec: 2.5,
  },
  rope: {
    id: 'rope',
    cat: 'utility',
    ammo: 5,
    charge: false,
    windK: 0,
    speedMin: 0,
    speedMax: 0,
    grav: 0,
    radius: 0,
    dmg: 0,
    knock: 0,
    retreatSec: 2.5,
  },
  jetpack: {
    id: 'jetpack',
    cat: 'utility',
    ammo: 2,
    charge: false,
    windK: 0,
    speedMin: 0,
    speedMax: 0,
    grav: 0,
    radius: 0,
    dmg: 0,
    knock: 0,
    retreatSec: 2.5,
  },
  parachute: {
    id: 'parachute',
    cat: 'utility',
    ammo: -1,
    charge: false,
    windK: 0,
    speedMin: 0,
    speedMax: 0,
    grav: 0,
    radius: 0,
    dmg: 0,
    knock: 0,
    retreatSec: 2.5,
  },
  teleport: {
    id: 'teleport',
    cat: 'utility',
    ammo: 2,
    charge: false,
    windK: 0,
    speedMin: 0,
    speedMax: 0,
    grav: 0,
    radius: 0,
    dmg: 0,
    knock: 0,
    retreatSec: 0.4,
  },
  airstrike: {
    id: 'airstrike',
    cat: 'special',
    ammo: 1,
    charge: false,
    windK: 0.15,
    speedMin: 22,
    speedMax: 22,
    grav: 13.5,
    radius: 2.0,
    dmg: 36,
    knock: 12.5,
    retreatSec: 2.5,
  },
};

export type BiomeId = 'meadow' | 'rust' | 'magma' | 'glacier' | 'desert' | 'sakura';
export const BIOME_IDS: BiomeId[] = ['meadow', 'rust', 'magma', 'glacier', 'desert', 'sakura'];

/** 角色禽种：肥鸭 vs 大鹅（兼容旧测试名） */
export type BirdKind = 'duck' | 'goose';
export type SpeciesId = 'duck' | 'goose' | 'veggie' | 'seal' | 'worm';
export const SPECIES_IDS: SpeciesId[] = ['duck', 'goose'];

export type MoveStyle = 'tap' | 'walk' | 'sling';
export const MOVE_STYLES: MoveStyle[] = ['tap', 'walk', 'sling'];

export type PlayRule = 'classic' | 'smash' | 'wego' | 'cards';
export const PLAY_RULES: PlayRule[] = ['classic', 'smash', 'wego', 'cards'];

/** 10 种正交可叠加的玩法词条（单人关卡按关固定配置不随机；娱乐乱斗场由 3D 拉杆老虎机随机摇 3 个组合） */
export type MutatorId =
  | 'roast'
  | 'swap'
  | 'egg'
  | 'wego'
  | 'moon'
  | 'boomerang'
  | 'twin'
  | 'giant'
  | 'roulette'
  | 'sky_drop';

export const MUTATOR_IDS: MutatorId[] = [
  'roast',
  'swap',
  'egg',
  'wego',
  'moon',
  'boomerang',
  'twin',
  'giant',
  'roulette',
  'sky_drop',
];

export const MAX_CARD_MANA = 3;
export const CARD_COSTS: Record<WeaponId, number> = {
  jetpack: 1,
  rope: 1,
  parachute: 1,
  girder: 1,
  drill: 1,
  teleport: 1,
  shotgun: 1,
  grenade: 1,
  bat: 1,
  firepunch: 1,
  blowtorch: 1,
  petrol: 1,
  bazooka: 2,
  cluster: 2,
  banana: 2,
  sheep: 2,
  airstrike: 2,
  dynamite: 2,
  holy: 3,
};

/** 兼容旧单测常量；正式玩法下点击走位不限距离 */
export const TAP_MOVE_RANGE = 999;

export const WIND_ACCEL = 8.6;

export const SIM_CFG = {
  turnSec: 28,
  retreatSec: 3.0,
  damagePhaseSec: 0.62,
  maxWind: 1,
  gravity: 22,
  blastScale: 1,
  suddenRound: 8,
  aiSkill: 0.82,
};
