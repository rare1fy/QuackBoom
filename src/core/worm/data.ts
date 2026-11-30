// 《嘎嘎乱炸》核心数值、精锐 14 武规格表与奇葩词条规格表（对标 Worms W.M.D. 纯数据，无渲染依赖）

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
  | 'airstrike'
  | 'jetpack';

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
  'airstrike',
  'jetpack',
];

/** 喷气包飞行期间允许直接从半空脚下快捷空投的武器 */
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

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  bazooka: {
    id: 'bazooka',
    cat: 'ballistic',
    ammo: -1,
    charge: true,
    windK: 1.0,
    speedMin: 10,
    speedMax: 30,
    grav: 14.5,
    radius: 2.5,
    dmg: 54,
    knock: 15.5,
    retreatSec: 2.6,
  },
  grenade: {
    id: 'grenade',
    cat: 'thrown',
    ammo: -1,
    charge: true,
    windK: 0,
    speedMin: 8,
    speedMax: 25,
    grav: 15.5,
    radius: 2.5,
    dmg: 48,
    knock: 14.5,
    fuse: 3,
    bounce: 0.62,
    retreatSec: 2.8,
  },
  cluster: {
    id: 'cluster',
    cat: 'thrown',
    ammo: 3,
    charge: true,
    windK: 0,
    speedMin: 8.5,
    speedMax: 25.5,
    grav: 15.5,
    radius: 1.85,
    dmg: 30,
    knock: 11.5,
    fuse: 3,
    bounce: 0.56,
    retreatSec: 2.8,
  },
  banana: {
    id: 'banana',
    cat: 'thrown',
    ammo: 2,
    charge: true,
    windK: 0,
    speedMin: 9,
    speedMax: 26,
    grav: 15.5,
    radius: 2.0,
    dmg: 34,
    knock: 12.5,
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
    speedMin: 7.5,
    speedMax: 23,
    grav: 16.5,
    radius: 4.1,
    dmg: 92,
    knock: 23.5,
    fuse: 3.0,
    bounce: 0.44,
    retreatSec: 3.6,
  },
  dynamite: {
    id: 'dynamite',
    cat: 'special',
    ammo: 1,
    charge: false,
    windK: 0,
    speedMin: 0,
    speedMax: 0,
    grav: 16,
    radius: 3.6,
    dmg: 78,
    knock: 20.0,
    fuse: 4.2,
    retreatSec: 4.6,
  },
  sheep: {
    id: 'sheep',
    cat: 'special',
    ammo: 2,
    charge: false,
    windK: 0,
    speedMin: 0,
    speedMax: 0,
    grav: 17,
    radius: 3.25,
    dmg: 70,
    knock: 19.0,
    fuse: 7.5,
    retreatSec: 3.2,
  },
  petrol: {
    id: 'petrol',
    cat: 'thrown',
    ammo: 3,
    charge: true,
    windK: 0.15,
    speedMin: 8.5,
    speedMax: 24.5,
    grav: 15.5,
    radius: 1.35,
    dmg: 20,
    knock: 7.0,
    retreatSec: 2.8,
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
    radius: 0.62,
    dmg: 26,
    knock: 12.5,
    retreatSec: 2.5,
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
    dmg: 34,
    knock: 20.5,
    retreatSec: 3.0,
  },
  blowtorch: {
    id: 'blowtorch',
    cat: 'utility',
    ammo: 2,
    charge: false,
    windK: 0,
    speedMin: 0,
    speedMax: 0,
    grav: 0,
    radius: 0.95,
    dmg: 18,
    knock: 7.5,
    retreatSec: 2.5,
  },
  airstrike: {
    id: 'airstrike',
    cat: 'special',
    ammo: 1,
    charge: false,
    windK: 0.15,
    speedMin: 22,
    speedMax: 22,
    grav: 12,
    radius: 2.0,
    dmg: 36,
    knock: 12.5,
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
};

export type BiomeId = 'meadow' | 'rust' | 'magma';
export const BIOME_IDS: BiomeId[] = ['meadow', 'rust', 'magma'];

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

export const WIND_ACCEL = 9.0;

export const SIM_CFG = {
  turnSec: 25,
  retreatSec: 3.0,
  damagePhaseSec: 0.62,
  maxWind: 1,
  gravity: 18,
  blastScale: 1,
  suddenRound: 8,
  aiSkill: 0.82,
};
