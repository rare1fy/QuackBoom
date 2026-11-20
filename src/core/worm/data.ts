// 核心数值与武器规格表（纯数据，无渲染依赖）

export const CELL = 0.35,
  GW = 160,
  GH = 80,
  HALF_W = (GW * CELL) / 2;

export type WeaponId =
  | 'bazooka'
  | 'grenade'
  | 'banana'
  | 'dynamite'
  | 'shotgun'
  | 'bat'
  | 'airstrike'
  | 'jetpack';

export const WEAPON_IDS: WeaponId[] = [
  'bazooka',
  'grenade',
  'banana',
  'dynamite',
  'shotgun',
  'bat',
  'airstrike',
  'jetpack',
];

export interface WeaponSpec {
  id: WeaponId;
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
}

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  bazooka: {
    id: 'bazooka',
    ammo: -1,
    charge: true,
    windK: 1.0,
    speedMin: 10,
    speedMax: 29,
    grav: 14,
    radius: 2.45,
    dmg: 50,
    knock: 14.5,
  },
  grenade: {
    id: 'grenade',
    ammo: -1,
    charge: true,
    windK: 0.06,
    speedMin: 8,
    speedMax: 25,
    grav: 15,
    radius: 2.6,
    dmg: 55,
    knock: 15,
    fuse: 3,
  },
  banana: {
    id: 'banana',
    ammo: 2,
    charge: true,
    windK: 0.2,
    speedMin: 9,
    speedMax: 26,
    grav: 15,
    radius: 1.9,
    dmg: 34,
    knock: 11.5,
    fuse: 2.2,
  },
  dynamite: {
    id: 'dynamite',
    ammo: 1,
    charge: false,
    windK: 0,
    speedMin: 0,
    speedMax: 0,
    grav: 16,
    radius: 3.5,
    dmg: 75,
    knock: 19,
    fuse: 4.0,
  },
  shotgun: {
    id: 'shotgun',
    ammo: -1,
    charge: false,
    windK: 0,
    speedMin: 40,
    speedMax: 40,
    grav: 0,
    radius: 1.15,
    dmg: 25,
    knock: 11,
  },
  bat: {
    id: 'bat',
    ammo: -1,
    charge: false,
    windK: 0,
    speedMin: 0,
    speedMax: 0,
    grav: 0,
    radius: 1.9,
    dmg: 30,
    knock: 22,
  },
  airstrike: {
    id: 'airstrike',
    ammo: 1,
    charge: false,
    windK: 0.15,
    speedMin: 22,
    speedMax: 22,
    grav: 12,
    radius: 2.0,
    dmg: 36,
    knock: 12,
  },
  jetpack: {
    id: 'jetpack',
    ammo: 2,
    charge: false,
    windK: 0,
    speedMin: 0,
    speedMax: 0,
    grav: 0,
    radius: 0,
    dmg: 0,
    knock: 0,
  },
};

export type BiomeId = 'meadow' | 'rust' | 'magma';

export const BIOME_IDS: BiomeId[] = ['meadow', 'rust', 'magma'];

export const WIND_ACCEL = 9.0;

export const SIM_CFG = {
  turnSec: 25,
  retreatSec: 3.2,
  maxWind: 1,
  gravity: 18,
  blastScale: 1,
  suddenRound: 8,
  aiSkill: 0.84,
};
