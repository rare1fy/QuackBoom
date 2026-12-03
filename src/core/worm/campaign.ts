// 《嘎嘎乱炸》worm-22 联机公平竞技 × 纯外观装扮 × Supercell 4 击星徽箱 × 公平 IAA 存档核心：
// 1. 6 名全属性一致的纯外观鹅鸭炮手（彻底去数值养成，100% 公平竞技 + 微信个人主体合规）
// 2. 8 款局内嘲讽气泡表情（4 格快捷轮盘）+ 4 款阵亡墓碑（黄金咸鱼/黄金马桶/鸭皇冠座）
// 3. Supercell 标准 4 击星徽箱（50/28/15/5/2 透明掉率 + 每日 3 胜免费领 + 每日广告加赠）
// 4. 跨端持久化：同时兼容浏览器 localStorage 与微信小游戏 wx.getStorageSync / wx.setStorageSync + 双槽备份防丢档
import {
  DEFAULT_EQUIPPED_EMOTES,
  EMOTE_IDS,
  EMOTE_SPECS,
  GRAVE_IDS,
  GRAVE_SPECS,
  STARR_TIERS,
  rollStarrChestPlan,
  type CosmeticRarity,
  type EmoteId,
  type GraveId,
} from './cosmetics';
import { WEAPON_IDS, type BiomeId, type BirdKind, type MutatorId, type WeaponId } from './data';
import type { MapId } from './maps';
import {
  isAdShieldAllowedForRp,
  sanitizeLoadout,
  type RankTierId,
} from './ranked';
import { Rng } from './rng';

export interface EnemyGooseSpec {
  name: string;
  hp: number;
  hat: number;
  scale?: number;
  isBoss?: boolean;
}

export interface StageSpec {
  id: number;
  chapter: 1 | 2 | 3 | 4;
  name: string;
  sub: string;
  /** 关卡固定规则（普通战术关为空数组，特色机制关固定指定 1 个主题机制） */
  fixedMutators: MutatorId[];
  /** 可选固定初始风速（如第 1 关新手教学零风速保证第一炮指哪打哪） */
  fixedWind?: number;
  seed: number;
  /** 本关绑定的专属手工精品地图（12 关 12 图不重样，固定骨架不随机） */
  mapId: MapId;
  biome: BiomeId;
  duckCount: number;
  geese: EnemyGooseSpec[];
  unlockedWeapons: WeaponId[];
  /** 敌方守关鹅允许使用的武器池（缺省等同 unlockedWeapons，绝不在前期越级掏出空袭/喷气包） */
  enemyWeapons?: WeaponId[];
  extraBarrels: number;
  star3MaxRounds: number;
  rewardCoins: number;
  firstClearBonus: number;
  aiSkill: number;
}

export const CAMPAIGN_STAGES: StageSpec[] = [
  {
    id: 1,
    chapter: 1,
    name: '双桥巡逻鹅',
    sub: '双桥翡翠湾 · 晴空无风：轰断拱桥或引爆红油桶送白鹅下水！',
    fixedMutators: [],
    fixedWind: 0,
    seed: 3,
    mapId: 'village_arch',
    biome: 'meadow',
    duckCount: 2,
    geese: [
      { name: '看门呆鹅', hp: 55, hat: 0 },
      { name: '伸脖小弟', hp: 60, hat: 2 },
    ],
    unlockedWeapons: ['bazooka', 'grenade', 'bat', 'girder', 'rope', 'parachute', 'drill'],
    enemyWeapons: ['bazooka', 'grenade'],
    extraBarrels: 5,
    star3MaxRounds: 3,
    rewardCoins: 90,
    firstClearBonus: 100,
    aiSkill: 0.45,
  },
  {
    id: 2,
    chapter: 1,
    name: '礁斗全垒打',
    sub: '袖珍礁斗场 · 紧凑贴脸：全垒棒、散花香蕉与钢梁速战速决！',
    fixedMutators: [],
    seed: 6,
    mapId: 'twin_atolls',
    biome: 'meadow',
    duckCount: 2,
    geese: [
      { name: '守桥白鹅', hp: 75, hat: 0 },
      { name: '探头恶鹅', hp: 75, hat: 1 },
      { name: '歪嘴灰鹅', hp: 85, hat: 2 },
    ],
    unlockedWeapons: ['bazooka', 'grenade', 'cluster', 'banana', 'bat', 'girder', 'rope', 'parachute', 'drill'],
    enemyWeapons: ['bazooka', 'grenade', 'cluster', 'banana'],
    extraBarrels: 4,
    star3MaxRounds: 4,
    rewardCoins: 110,
    firstClearBonus: 120,
    aiSkill: 0.54,
  },
  {
    id: 3,
    chapter: 1,
    name: 'BOSS·红包村霸',
    sub: '风车梯田坡 · 宽幅丘陵：顺坡滚雷配燃烧瓶端掉红包村霸！',
    fixedMutators: [],
    seed: 9,
    mapId: 'windmill_hills',
    biome: 'meadow',
    duckCount: 3,
    geese: [
      { name: '护院铁鹅', hp: 85, hat: 0 },
      { name: '红包村霸', hp: 185, hat: 3, scale: 1.48, isBoss: true },
      { name: '哈气副官', hp: 85, hat: 2 },
    ],
    unlockedWeapons: ['bazooka', 'grenade', 'cluster', 'banana', 'petrol', 'shotgun', 'bat', 'firepunch', 'girder', 'rope', 'parachute', 'drill', 'teleport'],
    enemyWeapons: ['bazooka', 'grenade', 'cluster', 'banana', 'petrol', 'shotgun', 'firepunch'],
    extraBarrels: 5,
    star3MaxRounds: 5,
    rewardCoins: 160,
    firstClearBonus: 200,
    aiSkill: 0.60,
  },
  {
    id: 4,
    chapter: 2,
    name: '妖风回旋坞',
    sub: '双坞断桥港 · 【妖风回旋】：喷火钻地枪穿钢墙躲狂风！',
    fixedMutators: ['boomerang'],
    seed: 202,
    mapId: 'rust_drydock',
    biome: 'rust',
    duckCount: 3,
    geese: [
      { name: '焊工灰鹅', hp: 95, hat: 1 },
      { name: '扳手恶鹅', hp: 95, hat: 0 },
      { name: '躲墙老鹅', hp: 100, hat: 2 },
    ],
    unlockedWeapons: ['bazooka', 'grenade', 'cluster', 'banana', 'petrol', 'shotgun', 'bat', 'firepunch', 'blowtorch', 'drill', 'girder', 'rope', 'parachute', 'teleport'],
    enemyWeapons: ['bazooka', 'grenade', 'cluster', 'banana', 'petrol', 'shotgun', 'bat', 'firepunch'],
    extraBarrels: 4,
    star3MaxRounds: 5,
    rewardCoins: 150,
    firstClearBonus: 160,
    aiSkill: 0.64,
  },
  {
    id: 5,
    chapter: 2,
    name: '铁舰接舷战',
    sub: '巨舰接舷战 · 【屁滚金蛋】：双舰隔海对轰，喷气包跨海偷舱！',
    fixedMutators: ['egg'],
    seed: 5,
    mapId: 'iron_battleship',
    biome: 'rust',
    duckCount: 3,
    geese: [
      { name: '水手白鹅', hp: 95, hat: 2 },
      { name: '炮台铁鹅', hp: 105, hat: 0 },
      { name: '瞭望灰鹅', hp: 100, hat: 1 },
      { name: '铁舰船长', hp: 110, hat: 3 },
    ],
    unlockedWeapons: ['bazooka', 'grenade', 'cluster', 'banana', 'petrol', 'sheep', 'shotgun', 'bat', 'firepunch', 'blowtorch', 'drill', 'girder', 'rope', 'jetpack', 'parachute', 'teleport'],
    enemyWeapons: ['bazooka', 'grenade', 'cluster', 'banana', 'petrol', 'sheep', 'shotgun', 'bat', 'firepunch'],
    extraBarrels: 5,
    star3MaxRounds: 5,
    rewardCoins: 175,
    firstClearBonus: 180,
    aiSkill: 0.68,
  },
  {
    id: 6,
    chapter: 2,
    name: 'BOSS·灰面狮爷',
    sub: '钢塔吊机井 · 高耸竖井：圣光金鸭蛋与钩绳登顶轰翻狮爷！',
    fixedMutators: [],
    seed: 14,
    mapId: 'crane_spire',
    biome: 'rust',
    duckCount: 4,
    geese: [
      { name: '钢盔保镖', hp: 110, hat: 0 },
      { name: '灰面狮爷', hp: 250, hat: 3, scale: 1.62, isBoss: true },
      { name: '狙击长脖', hp: 105, hat: 1 },
      { name: '拧肉打手', hp: 110, hat: 2 },
    ],
    unlockedWeapons: [...WEAPON_IDS],
    extraBarrels: 5,
    star3MaxRounds: 6,
    rewardCoins: 220,
    firstClearBonus: 260,
    aiSkill: 0.72,
  },
  {
    id: 7,
    chapter: 3,
    name: '极光冰窟战',
    sub: '极光冰窟谷 · 厚重冰穹挡空袭，反弹手雷与暴走鸡清洞！',
    fixedMutators: [],
    seed: 71,
    mapId: 'frost_cavern',
    biome: 'glacier',
    duckCount: 4,
    geese: [
      { name: '寒霜白鹅', hp: 110, hat: 0 },
      { name: '冰凿灰鹅', hp: 115, hat: 1 },
      { name: '蹲洞老六', hp: 115, hat: 2 },
      { name: '极地哨长', hp: 125, hat: 3 },
    ],
    unlockedWeapons: [...WEAPON_IDS],
    extraBarrels: 4,
    star3MaxRounds: 5,
    rewardCoins: 205,
    firstClearBonus: 215,
    aiSkill: 0.74,
  },
  {
    id: 8,
    chapter: 3,
    name: '碎冰落海宴',
    sub: '碎冰浮岛阵 · 【外焦里嫩】：轰碎薄冰浮岛把群鹅全抽进冰海！',
    fixedMutators: ['roast'],
    seed: 82,
    mapId: 'glacier_peaks',
    biome: 'glacier',
    duckCount: 4,
    geese: [
      { name: '溜冰呆鹅', hp: 115, hat: 1 },
      { name: '雪球恶鹅', hp: 120, hat: 0 },
      { name: '冰棱弯脖', hp: 115, hat: 2 },
      { name: '浮冰霸鹅', hp: 135, hat: 3, scale: 1.22 },
    ],
    unlockedWeapons: [...WEAPON_IDS],
    extraBarrels: 4,
    star3MaxRounds: 5,
    rewardCoins: 220,
    firstClearBonus: 230,
    aiSkill: 0.76,
  },
  {
    id: 9,
    chapter: 3,
    name: 'BOSS·法老金鹅',
    sub: '法老金字塔 · 高耸神殿：破开弧顶密室讨伐金字塔霸主！',
    fixedMutators: [],
    seed: 93,
    mapId: 'dune_pyramid',
    biome: 'desert',
    duckCount: 4,
    geese: [
      { name: '沙丘卫鹅', hp: 120, hat: 0 },
      { name: '法老金鹅', hp: 280, hat: 3, scale: 1.66, isBoss: true },
      { name: '圣甲弯脖', hp: 120, hat: 1 },
      { name: '墓室守鹅', hp: 120, hat: 2 },
    ],
    unlockedWeapons: [...WEAPON_IDS],
    extraBarrels: 5,
    star3MaxRounds: 6,
    rewardCoins: 260,
    firstClearBonus: 310,
    aiSkill: 0.78,
  },
  {
    id: 10,
    chapter: 4,
    name: '乾坤赤石峡',
    sub: '赤石双拱峡 · 【移形换位】：宽幅红岩双拱绕柱长射换位送海！',
    fixedMutators: ['swap'],
    seed: 104,
    mapId: 'canyon_arches',
    biome: 'desert',
    duckCount: 4,
    geese: [
      { name: '峡谷游鹅', hp: 125, hat: 0 },
      { name: '赤崖狙鹅', hp: 125, hat: 1 },
      { name: '风沙弯脖', hp: 125, hat: 2 },
      { name: '双拱督军', hp: 145, hat: 3, scale: 1.24 },
    ],
    unlockedWeapons: [...WEAPON_IDS],
    extraBarrels: 5,
    star3MaxRounds: 5,
    rewardCoins: 250,
    firstClearBonus: 270,
    aiSkill: 0.80,
  },
  {
    id: 11,
    chapter: 4,
    name: '浮樱失重阁',
    sub: '浮樱云中阁 · 【月球漂浮】：失重飞跃浮空樱岛上演空中大乱斗！',
    fixedMutators: ['moon'],
    seed: 115,
    mapId: 'sakura_sanctuary',
    biome: 'sakura',
    duckCount: 4,
    geese: [
      { name: '踏樱白鹅', hp: 130, hat: 1 },
      { name: '浪人灰鹅', hp: 130, hat: 0 },
      { name: '浮云弯脖', hp: 130, hat: 2 },
      { name: '剑豪巨鹅', hp: 155, hat: 3, scale: 1.30 },
    ],
    unlockedWeapons: [...WEAPON_IDS],
    extraBarrels: 4,
    star3MaxRounds: 5,
    rewardCoins: 280,
    firstClearBonus: 300,
    aiSkill: 0.82,
  },
  {
    id: 12,
    chapter: 4,
    name: '决战·吞天鹅皇',
    sub: '黑曜鹅皇城 · 【双黄连珠】：史诗熔岩巨堡双发全开轰沉鹅皇！',
    fixedMutators: ['twin'],
    seed: 303,
    mapId: 'obsidian_citadel',
    biome: 'magma',
    duckCount: 4,
    geese: [
      { name: '金甲左卫', hp: 140, hat: 0, scale: 1.18 },
      { name: '吞天鹅皇', hp: 320, hat: 3, scale: 1.8, isBoss: true },
      { name: '烈焰右卫', hp: 140, hat: 1, scale: 1.18 },
      { name: '禁军督鹅', hp: 135, hat: 2 },
    ],
    unlockedWeapons: [...WEAPON_IDS],
    extraBarrels: 6,
    star3MaxRounds: 6,
    rewardCoins: 380,
    firstClearBonus: 540,
    aiSkill: 0.84,
  },
];

export const CHAPTER_NAMES: Record<1 | 2 | 3 | 4, string> = {
  1: '第一章 · 阳光翠湾',
  2: '第二章 · 锈铁巨港',
  3: '第三章 · 冰沙秘境',
  4: '第四章 · 樱火终章',
};

export function getStageSpec(stageId: number): StageSpec {
  const idx = Math.max(0, Math.min(CAMPAIGN_STAGES.length - 1, Math.floor(stageId) - 1));
  return CAMPAIGN_STAGES[idx];
}

// ================================================================ Supercell 式小队英雄系统（荒野乱斗英雄 × 爆裂小队进化星级）

export type HeroId =
  | 'snowball'
  | 'squeaky'
  | 'mallard'
  | 'chonker'
  | 'white_boss'
  | 'lion_king';

export type HeroRarity = 'starter' | 'rare' | 'super_rare' | 'epic' | 'legendary';

export interface HeroSpec {
  id: HeroId;
  name: string;
  role: string;
  rarity: HeroRarity;
  rarityLabel: string;
  rarityColor: number;
  rarityHex: string;
  bird: BirdKind;
  slot: number;
  hat: number;
  favWeapon: WeaponId;
  baseHp: number;
  baseAtkMul: number;
  blastMul: number;
  knockMul: number;
  knockResist: number;
  bodyScale: number;
  perkName: string;
  perkDesc: string;
  unlockHint: string;
  unlockCoins: number;
  /** 看激励视频直接解锁外观所需次数（0 表示仅星徽箱/荣誉/金币） */
  adUnlockNeed?: number;
}

export const HERO_IDS: HeroId[] = [
  'snowball',
  'squeaky',
  'mallard',
  'chonker',
  'white_boss',
  'lion_king',
];

export const HERO_SPECS: Record<HeroId, HeroSpec> = {
  snowball: {
    id: 'snowball',
    name: '雪球队长',
    role: '经典军盔鸭',
    rarity: 'starter',
    rarityLabel: '默认外观',
    rarityColor: 0x56b4ff,
    rarityHex: '#84d0ff',
    bird: 'duck',
    slot: 0,
    hat: 0,
    favWeapon: 'bazooka',
    baseHp: 110,
    baseAtkMul: 1.0,
    blastMul: 1.0,
    knockMul: 1.0,
    knockResist: 1.0,
    bodyScale: 1.0,
    perkName: '公平竞技',
    perkDesc: '全员属性完全一致，纯拼风偏算角与走位操作！',
    unlockHint: '初始自带',
    unlockCoins: 0,
    adUnlockNeed: 0,
  },
  squeaky: {
    id: 'squeaky',
    name: '尖叫小黄',
    role: '风镜香蕉鸭',
    rarity: 'starter',
    rarityLabel: '默认外观',
    rarityColor: 0x56b4ff,
    rarityHex: '#84d0ff',
    bird: 'duck',
    slot: 1,
    hat: 1,
    favWeapon: 'banana',
    baseHp: 110,
    baseAtkMul: 1.0,
    blastMul: 1.0,
    knockMul: 1.0,
    knockResist: 1.0,
    bodyScale: 1.0,
    perkName: '公平竞技',
    perkDesc: '全员属性完全一致，高饱和亮黄风镜潮玩造型！',
    unlockHint: '初始自带',
    unlockCoins: 0,
    adUnlockNeed: 0,
  },
  mallard: {
    id: 'mallard',
    name: '绿头猛男',
    role: '武道头带鸭',
    rarity: 'rare',
    rarityLabel: '稀有',
    rarityColor: 0x45d46b,
    rarityHex: '#7ef59a',
    bird: 'duck',
    slot: 2,
    hat: 2,
    favWeapon: 'shotgun',
    baseHp: 110,
    baseAtkMul: 1.0,
    blastMul: 1.0,
    knockMul: 1.0,
    knockResist: 1.0,
    bodyScale: 1.0,
    perkName: '公平竞技',
    perkDesc: '全员属性完全一致，红头带双飘带个性外观！',
    unlockHint: '初始三人小队',
    unlockCoins: 220,
    adUnlockNeed: 0,
  },
  chonker: {
    id: 'chonker',
    name: '铁锅墩墩',
    role: '大檐舰长鸭',
    rarity: 'super_rare',
    rarityLabel: '超稀有',
    rarityColor: 0x3b8eff,
    rarityHex: '#78b8ff',
    bird: 'duck',
    slot: 3,
    hat: 3,
    favWeapon: 'bat',
    baseHp: 110,
    baseAtkMul: 1.0,
    blastMul: 1.0,
    knockMul: 1.0,
    knockResist: 1.0,
    bodyScale: 1.0,
    perkName: '公平竞技',
    perkDesc: '全员属性完全一致，绯红大檐帽与金肩装扮！',
    unlockHint: '看广告 2 次 / 征程 120 杯 / 星徽箱',
    unlockCoins: 340,
    adUnlockNeed: 2,
  },
  white_boss: {
    id: 'white_boss',
    name: '叛逆白霸',
    role: '蓝甲莫西干鹅',
    rarity: 'epic',
    rarityLabel: '史诗',
    rarityColor: 0xb85cff,
    rarityHex: '#dfa2ff',
    bird: 'goose',
    slot: 0,
    hat: 0,
    favWeapon: 'grenade',
    baseHp: 110,
    baseAtkMul: 1.0,
    blastMul: 1.0,
    knockMul: 1.0,
    knockResist: 1.0,
    bodyScale: 1.0,
    perkName: '公平竞技',
    perkDesc: '全员属性完全一致，长脖钴蓝装甲个性外观！',
    unlockHint: '看广告 3 次 / 战令 Lv.5 / 星徽箱',
    unlockCoins: 520,
    adUnlockNeed: 3,
  },
  lion_king: {
    id: 'lion_king',
    name: '潮汕狮王',
    role: '传奇狮鬃鹅',
    rarity: 'legendary',
    rarityLabel: '传奇',
    rarityColor: 0xffb82e,
    rarityHex: '#ffe066',
    bird: 'goose',
    slot: 1,
    hat: 1,
    favWeapon: 'airstrike',
    baseHp: 110,
    baseAtkMul: 1.0,
    blastMul: 1.0,
    knockMul: 1.0,
    knockResist: 1.0,
    bodyScale: 1.0,
    perkName: '公平竞技',
    perkDesc: '全员属性完全一致，棕鬃赤冠传奇限定装扮！',
    unlockHint: '战令 Lv.10 / 征程 650 杯 / 星徽箱',
    unlockCoins: 780,
    adUnlockNeed: 0,
  },
};

export interface HeroProgress {
  unlocked: boolean;
  level: number;
  cards: number;
}

export interface SquadDeployUnit {
  heroId: HeroId;
  name: string;
  bird: BirdKind;
  slot: number;
  hat: number;
  maxHp: number;
  dmgMul: number;
  blastMul: number;
  knockMul: number;
  knockResist: number;
  bodyScale: number;
}

/** 英雄升级所需能量卡数量（Lv.1 -> Lv.10） */
export function heroCardsNeed(level: number): number {
  return 10 + Math.max(0, level - 1) * 8;
}

/** 英雄升级所需金币（Lv.1 -> Lv.10） */
export function heroCoinsNeed(level: number): number {
  return 60 + Math.max(0, level - 1) * 55;
}

/** 爆裂小队式英雄进化阶位：Lv.1 经典 ★ / Lv.3 超级 ★★ / Lv.6 究极 ★★★ */
export function heroEvoStars(level: number): 1 | 2 | 3 {
  if (level >= 6) return 3;
  if (level >= 3) return 2;
  return 1;
}

/** 彻底去数值化：全员严格 100% 公平一致属性（仅区分外观与名称，无任何局外数值加成！） */
export function computeHeroStats(heroId: HeroId, _level = 1, _campAtkLv = 1, _campHpLv = 1): SquadDeployUnit {
  const sp = HERO_SPECS[heroId];
  return {
    heroId,
    name: sp.name,
    bird: sp.bird,
    slot: sp.slot,
    hat: sp.hat,
    maxHp: 110,
    dmgMul: 1.0,
    blastMul: 1.0,
    knockMul: 1.0,
    knockResist: 1.0,
    bodyScale: 1.0,
  };
}

// ================================================================ 荣誉征程之路、15 阶真实战令轨道与悬赏任务（零宝石 · 零数值卡）

export interface JourneyNode {
  id: number;
  trophies: number;
  title: string;
  kind: 'hero' | 'chest' | 'coins' | 'emote' | 'grave';
  heroId?: HeroId;
  emoteId?: EmoteId;
  graveId?: GraveId;
  chests?: number;
  coins?: number;
  gems?: number;
}

export const JOURNEY_ROAD: JourneyNode[] = [
  { id: 1, trophies: 50, title: '星徽宝箱 ×1 + 120 金币', kind: 'chest', chests: 1, coins: 120 },
  { id: 2, trophies: 120, title: '解锁外观【铁锅墩墩】', kind: 'hero', heroId: 'chonker', coins: 150 },
  { id: 3, trophies: 220, title: '嘲讽表情【闹钟催促】+ 200 金币', kind: 'emote', emoteId: 'yawn', coins: 200 },
  { id: 4, trophies: 340, title: '解锁外观【叛逆白霸】', kind: 'hero', heroId: 'white_boss', coins: 220 },
  { id: 5, trophies: 480, title: '星徽宝箱 ×2 + 黄金咸鱼墓碑', kind: 'grave', graveId: 'salted_fish', chests: 2, coins: 260 },
  { id: 6, trophies: 650, title: '解锁传奇外观【潮汕狮王】', kind: 'hero', heroId: 'lion_king', coins: 320 },
  { id: 7, trophies: 850, title: '星徽宝箱 ×3 + 鸭皇冠座墓碑', kind: 'grave', graveId: 'crown_duck', chests: 3, coins: 500 },
];

export interface PassTierDef {
  tier: number;
  label: string;
  kind: 'coins' | 'chest' | 'emote' | 'grave' | 'hero';
  coins?: number;
  gems?: number;
  chests?: number;
  cards?: number;
  heroId?: HeroId;
  emoteId?: EmoteId;
  graveId?: GraveId;
  grand?: boolean;
}

/** 15 阶纯外观/星徽箱公平战令轨道（零宝石、零数值养成卡） */
export const PASS_TIERS: PassTierDef[] = [
  { tier: 1, label: '星徽宝箱 ×1', kind: 'chest', chests: 1 },
  { tier: 2, label: '金币 ×160', kind: 'coins', coins: 160 },
  { tier: 3, label: '嘲讽表情【落海送别】', kind: 'emote', emoteId: 'bye' },
  { tier: 4, label: '星徽宝箱 ×1', kind: 'chest', chests: 1 },
  { tier: 5, label: '史诗外观【叛逆白霸】', kind: 'hero', heroId: 'white_boss', grand: true },
  { tier: 6, label: '金币 ×220', kind: 'coins', coins: 220 },
  { tier: 7, label: '星徽宝箱 ×1', kind: 'chest', chests: 1 },
  { tier: 8, label: '嘲讽表情【军盔敬礼】', kind: 'emote', emoteId: 'salute' },
  { tier: 9, label: '黄金咸鱼墓碑', kind: 'grave', graveId: 'salted_fish' },
  { tier: 10, label: '传奇外观【潮汕狮王】', kind: 'hero', heroId: 'lion_king', grand: true },
  { tier: 11, label: '金币 ×300', kind: 'coins', coins: 300 },
  { tier: 12, label: '星徽宝箱 ×2', kind: 'chest', chests: 2 },
  { tier: 13, label: '神话表情【烤鸭晕星】', kind: 'emote', emoteId: 'dizzy' },
  { tier: 14, label: '黄金马桶墓碑', kind: 'grave', graveId: 'gold_toilet' },
  { tier: 15, label: '星徽宝箱 ×3 + 500币', kind: 'chest', chests: 3, coins: 500, grand: true },
];

export type QuestId = 'drown_geese' | 'deal_damage' | 'win_battles' | 'fire_shots';

export interface QuestDef {
  id: QuestId;
  title: string;
  baseGoal: number;
  stepGoal: number;
  rewardTokens: number;
  rewardCoins: number;
}

export const QUEST_DEFS: QuestDef[] = [
  { id: 'drown_geese', title: '水花四溅：轰落敌鹅入海', baseGoal: 2, stepGoal: 2, rewardTokens: 80, rewardCoins: 90 },
  { id: 'deal_damage', title: '火力倾泻：累计造成爆炸伤害', baseGoal: 260, stepGoal: 220, rewardTokens: 80, rewardCoins: 100 },
  { id: 'win_battles', title: '连战告捷：赢得对局胜利', baseGoal: 1, stepGoal: 2, rewardTokens: 100, rewardCoins: 120 },
  { id: 'fire_shots', title: '弹如雨下：累计发射火炮武器', baseGoal: 4, stepGoal: 4, rewardTokens: 70, rewardCoins: 80 },
];

export const PASS_TOKENS_PER_TIER = 150;

export type LobbyEventMode = 'campaign' | 'brawl' | 'boss';

export const BOSS_STAGE_IDS = [3, 6, 9, 12] as const;

export const DAILY_AD_SHIELD_MAX = 2;
export const DAILY_AD_DOUBLE_MAX = 3;
export const DAILY_WIN_CHEST_GOAL = 3;

export interface SaveData {
  playerName?: string;
  coins: number;
  /** 保留旧字段防读档报错，UI 与商业化全面去宝石 */
  gems: number;
  trophies: number;
  chests: number;
  passTokens: number;
  passTierClaimed: number;
  unlockedStage: number;
  selectedStage: number;
  selectedBossStage: number;
  eventMode: LobbyEventMode;
  captainId: HeroId;
  stageStars: Record<number, number>;
  heroes: Record<HeroId, HeroProgress>;
  journeyClaimed: Record<number, boolean>;
  questProg: Record<QuestId, number>;
  questTier: Record<QuestId, number>;
  atkLv: number;
  hpLv: number;
  tutorialDone?: boolean;
  chestNonce?: number;
  brawlWinsCount?: number;
  brawlWinsDay?: number;
  // ---- worm-22 纯外观装扮（嘲讽表情 + 阵亡墓碑）与公平 IAA 状态 ----
  unlockedEmotes: Record<EmoteId, boolean>;
  equippedEmotes: [EmoteId, EmoteId, EmoteId, EmoteId];
  emoteAdProg: Partial<Record<EmoteId, number>>;
  unlockedGraves: Record<GraveId, boolean>;
  equippedGrave: GraveId;
  graveAdProg: Partial<Record<GraveId, number>>;
  heroAdProg: Partial<Record<HeroId, number>>;
  /** 匹配前通过 IAA 免费试用的单局稀有表情 */
  trialEmoteId?: EmoteId | null;
  /** Supercell 每日 3 胜领星徽箱与每日 IAA 次数重置日 */
  dailyDay?: number;
  dailyWins?: number;
  dailyAdChestUsed?: boolean;
  dailyAdShieldUsed?: number;
  dailyAdDoubleUsed?: number;
  winStreak?: number;
  /** 好友开黑房高级整活规则包（三词条/双盲）解锁截止时间戳 ms */
  friendBrawlUnlockUntil?: number;
  // ---- worm-32 v3.0 正式系统：独立排位分 RP（与生涯 trophies 彻底解耦）+ 极简 2 件备战 ----
  rankedRp: number;
  rankedPeakRp: number;
  rankedWins: number;
  rankedGames: number;
  rankedStreak: number;
  rankedMaxStreak: number;
  rankedShieldUsed: Partial<Record<RankTierId, boolean>>;
  loadoutPrimary: WeaponId;
  loadoutUtility: WeaponId;
  lobbyPrimaryMode: 'ranked' | 'rotate' | 'campaign' | 'friend';
}

export const COMMANDER_PREFIXES = [
  '暴走',
  '神射',
  '铁头',
  '脆皮',
  '狂飙',
  '摸鱼',
  '绝杀',
  '破浪',
] as const;

export const COMMANDER_NOUNS = [
  '肥鸭',
  '嘎王',
  '炮手',
  '船长',
  '猛鸭',
  '鹅霸',
  '统帅',
  '猎手',
] as const;

export function rollCommanderName(seed?: number): string {
  const rng = new Rng((seed ?? Math.floor(Math.random() * 0x7fffffff)) ^ 0x517cc1b7);
  const pre = COMMANDER_PREFIXES[rng.int(0, COMMANDER_PREFIXES.length - 1)];
  const noun = COMMANDER_NOUNS[rng.int(0, COMMANDER_NOUNS.length - 1)];
  const num = rng.int(10, 99);
  return `${pre}${noun}${num}`;
}

const SAVE_KEY = 'gaga_boom_save_v2';
const SAVE_BAK_KEY = 'gaga_boom_save_v2_bak';
const LEGACY_SAVE_KEY = 'gaga_boom_save_v1';

function storageGetRaw(key: string): string | null {
  try {
    const wxApi = (globalThis as any).wx;
    if (wxApi && typeof wxApi.getStorageSync === 'function') {
      const v = wxApi.getStorageSync(key);
      if (typeof v === 'string' && v.length > 2) return v;
      if (v && typeof v === 'object') return JSON.stringify(v);
      return null;
    }
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function storageSetRaw(key: string, val: string): void {
  try {
    const wxApi = (globalThis as any).wx;
    if (wxApi && typeof wxApi.setStorageSync === 'function') {
      wxApi.setStorageSync(key, val);
      return;
    }
    globalThis.localStorage?.setItem(key, val);
  } catch {
    /* ignore */
  }
}

export function todayDayKey(): number {
  return Math.floor((Date.now() + 8 * 3600 * 1000) / 86400000);
}

export function syncDailyCounters(s: SaveData): void {
  const day = todayDayKey();
  if (s.dailyDay !== day) {
    s.dailyDay = day;
    s.dailyWins = 0;
    s.dailyAdChestUsed = false;
    s.dailyAdShieldUsed = 0;
    s.dailyAdDoubleUsed = 0;
  }
}

export function getTodayDailyWins(s: SaveData): number {
  syncDailyCounters(s);
  return Math.min(DAILY_WIN_CHEST_GOAL, s.dailyWins ?? 0);
}

/** 记录一次胜场：Supercell 每日 3 胜内每次胜利免费赠 1 个星徽箱！返回本次是否获赠星徽箱 */
export function recordDailyWin(s: SaveData): boolean {
  syncDailyCounters(s);
  const cur = s.dailyWins ?? 0;
  if (cur < DAILY_WIN_CHEST_GOAL) {
    s.dailyWins = cur + 1;
    s.chests += 1;
    return true;
  }
  return false;
}

export function isFriendBrawlUnlocked(s: SaveData): boolean {
  return (s.friendBrawlUnlockUntil ?? 0) > Date.now();
}

export function unlockFriendBrawlFor30Min(s: SaveData): void {
  s.friendBrawlUnlockUntil = Date.now() + 30 * 60 * 1000;
}

export function canUseAdShield(s: SaveData): boolean {
  syncDailyCounters(s);
  if (!isAdShieldAllowedForRp(s.rankedRp ?? 0)) return false;
  return (s.dailyAdShieldUsed ?? 0) < DAILY_AD_SHIELD_MAX;
}

export function canUseAdDouble(s: SaveData): boolean {
  syncDailyCounters(s);
  return (s.dailyAdDoubleUsed ?? 0) < DAILY_AD_DOUBLE_MAX;
}

export function defaultUnlockedEmotes(): Record<EmoteId, boolean> {
  const rec = {} as Record<EmoteId, boolean>;
  for (const id of EMOTE_IDS) rec[id] = EMOTE_SPECS[id].freeDefault;
  return rec;
}

export function defaultUnlockedGraves(): Record<GraveId, boolean> {
  const rec = {} as Record<GraveId, boolean>;
  for (const id of GRAVE_IDS) rec[id] = GRAVE_SPECS[id].freeDefault;
  return rec;
}

export function defaultSave(): SaveData {
  return {
    playerName: rollCommanderName(),
    coins: 200,
    gems: 0,
    trophies: 0,
    chests: 1,
    passTokens: 40,
    passTierClaimed: 0,
    unlockedStage: 1,
    selectedStage: 1,
    selectedBossStage: 12,
    eventMode: 'campaign',
    captainId: 'snowball',
    stageStars: {},
    heroes: {
      snowball: { unlocked: true, level: 1, cards: 0 },
      squeaky: { unlocked: true, level: 1, cards: 0 },
      mallard: { unlocked: true, level: 1, cards: 0 },
      chonker: { unlocked: false, level: 1, cards: 0 },
      white_boss: { unlocked: false, level: 1, cards: 0 },
      lion_king: { unlocked: false, level: 1, cards: 0 },
    },
    journeyClaimed: {},
    questProg: {
      drown_geese: 0,
      deal_damage: 0,
      win_battles: 0,
      fire_shots: 0,
    },
    questTier: {
      drown_geese: 0,
      deal_damage: 0,
      win_battles: 0,
      fire_shots: 0,
    },
    atkLv: 1,
    hpLv: 1,
    tutorialDone: false,
    unlockedEmotes: defaultUnlockedEmotes(),
    equippedEmotes: [...DEFAULT_EQUIPPED_EMOTES] as [EmoteId, EmoteId, EmoteId, EmoteId],
    emoteAdProg: {},
    unlockedGraves: defaultUnlockedGraves(),
    equippedGrave: 'classic',
    graveAdProg: {},
    heroAdProg: {},
    trialEmoteId: null,
    dailyDay: todayDayKey(),
    dailyWins: 0,
    dailyAdChestUsed: false,
    dailyAdShieldUsed: 0,
    dailyAdDoubleUsed: 0,
    winStreak: 0,
    friendBrawlUnlockUntil: 0,
    rankedRp: 0,
    rankedPeakRp: 0,
    rankedWins: 0,
    rankedGames: 0,
    rankedStreak: 0,
    rankedMaxStreak: 0,
    rankedShieldUsed: {},
    loadoutPrimary: 'bazooka',
    loadoutUtility: 'rope',
    lobbyPrimaryMode: 'ranked',
  };
}

function parseSaveJson(raw: string, def: SaveData): SaveData {
  const p = JSON.parse(raw) as Partial<SaveData>;
  const heroes = { ...def.heroes };
  if (p.heroes && typeof p.heroes === 'object') {
    for (const hid of HERO_IDS) {
      const src = p.heroes[hid];
      if (src && typeof src === 'object') {
        heroes[hid] = {
          unlocked: hid === 'snowball' || hid === 'squeaky' ? true : !!src.unlocked,
          level: typeof src.level === 'number' ? Math.max(1, Math.min(10, Math.floor(src.level))) : 1,
          cards: typeof src.cards === 'number' ? Math.max(0, Math.floor(src.cards)) : 0,
        };
      }
    }
  }

  const captainId: HeroId =
    p.captainId && HERO_IDS.includes(p.captainId) && heroes[p.captainId].unlocked
      ? p.captainId
      : 'snowball';

  const eventMode: LobbyEventMode =
    p.eventMode === 'brawl' || p.eventMode === 'boss' ? p.eventMode : 'campaign';

  const stageStars = p.stageStars && typeof p.stageStars === 'object' ? p.stageStars : {};
  let starSum = 0;
  for (const st of CAMPAIGN_STAGES) starSum += stageStars[st.id] ?? 0;

  const unlockedEmotes = defaultUnlockedEmotes();
  if (p.unlockedEmotes && typeof p.unlockedEmotes === 'object') {
    for (const eid of EMOTE_IDS) {
      if (p.unlockedEmotes[eid]) unlockedEmotes[eid] = true;
    }
  }
  const equippedEmotes: [EmoteId, EmoteId, EmoteId, EmoteId] = [...DEFAULT_EQUIPPED_EMOTES];
  if (Array.isArray(p.equippedEmotes) && p.equippedEmotes.length >= 4) {
    for (let i = 0; i < 4; i++) {
      const cand = p.equippedEmotes[i] as EmoteId;
      if (EMOTE_IDS.includes(cand) && unlockedEmotes[cand]) equippedEmotes[i] = cand;
    }
  }

  const unlockedGraves = defaultUnlockedGraves();
  if (p.unlockedGraves && typeof p.unlockedGraves === 'object') {
    for (const gid of GRAVE_IDS) {
      if (p.unlockedGraves[gid]) unlockedGraves[gid] = true;
    }
  }
  const equippedGrave: GraveId =
    p.equippedGrave && GRAVE_IDS.includes(p.equippedGrave) && unlockedGraves[p.equippedGrave]
      ? p.equippedGrave
      : 'classic';

  const saved: SaveData = {
    playerName:
      typeof p.playerName === 'string' && p.playerName.trim().length > 0
        ? p.playerName.trim().slice(0, 12)
        : def.playerName,
    coins: typeof p.coins === 'number' && p.coins >= 0 ? Math.floor(p.coins) : def.coins,
    gems: 0,
    trophies:
      typeof p.trophies === 'number' && p.trophies >= 0
        ? Math.floor(p.trophies)
        : starSum * 25,
    chests: typeof p.chests === 'number' && p.chests >= 0 ? Math.floor(p.chests) : def.chests,
    passTokens: typeof p.passTokens === 'number' && p.passTokens >= 0 ? Math.floor(p.passTokens) : def.passTokens,
    passTierClaimed:
      typeof p.passTierClaimed === 'number' && p.passTierClaimed >= 0
        ? Math.min(PASS_TIERS.length, Math.floor(p.passTierClaimed))
        : 0,
    unlockedStage:
      typeof p.unlockedStage === 'number'
        ? Math.max(1, Math.min(CAMPAIGN_STAGES.length, Math.floor(p.unlockedStage)))
        : 1,
    selectedStage:
      typeof p.selectedStage === 'number'
        ? Math.max(1, Math.min(CAMPAIGN_STAGES.length, Math.floor(p.selectedStage)))
        : 1,
    selectedBossStage:
      typeof p.selectedBossStage === 'number' && (BOSS_STAGE_IDS as readonly number[]).includes(p.selectedBossStage)
        ? p.selectedBossStage
        : 12,
    eventMode,
    captainId,
    stageStars,
    heroes,
    journeyClaimed: p.journeyClaimed && typeof p.journeyClaimed === 'object' ? p.journeyClaimed : {},
    questProg: p.questProg && typeof p.questProg === 'object' ? { ...def.questProg, ...p.questProg } : def.questProg,
    questTier: p.questTier && typeof p.questTier === 'object' ? { ...def.questTier, ...p.questTier } : def.questTier,
    atkLv: 1,
    hpLv: 1,
    tutorialDone: !!p.tutorialDone,
    chestNonce: typeof p.chestNonce === 'number' ? Math.max(0, Math.floor(p.chestNonce)) : 0,
    brawlWinsCount: typeof p.brawlWinsCount === 'number' ? Math.max(0, Math.floor(p.brawlWinsCount)) : 0,
    brawlWinsDay: typeof p.brawlWinsDay === 'number' ? Math.max(0, Math.floor(p.brawlWinsDay)) : 0,
    unlockedEmotes,
    equippedEmotes,
    emoteAdProg: p.emoteAdProg && typeof p.emoteAdProg === 'object' ? { ...p.emoteAdProg } : {},
    unlockedGraves,
    equippedGrave,
    graveAdProg: p.graveAdProg && typeof p.graveAdProg === 'object' ? { ...p.graveAdProg } : {},
    heroAdProg: p.heroAdProg && typeof p.heroAdProg === 'object' ? { ...p.heroAdProg } : {},
    trialEmoteId:
      p.trialEmoteId && EMOTE_IDS.includes(p.trialEmoteId) ? p.trialEmoteId : null,
    dailyDay: typeof p.dailyDay === 'number' ? Math.floor(p.dailyDay) : todayDayKey(),
    dailyWins: typeof p.dailyWins === 'number' ? Math.max(0, Math.floor(p.dailyWins)) : 0,
    dailyAdChestUsed: !!p.dailyAdChestUsed,
    dailyAdShieldUsed: typeof p.dailyAdShieldUsed === 'number' ? Math.max(0, Math.floor(p.dailyAdShieldUsed)) : 0,
    dailyAdDoubleUsed: typeof p.dailyAdDoubleUsed === 'number' ? Math.max(0, Math.floor(p.dailyAdDoubleUsed)) : 0,
    winStreak: typeof p.winStreak === 'number' ? Math.max(0, Math.floor(p.winStreak)) : 0,
    friendBrawlUnlockUntil:
      typeof p.friendBrawlUnlockUntil === 'number' ? Math.max(0, Math.floor(p.friendBrawlUnlockUntil)) : 0,
    rankedRp:
      typeof p.rankedRp === 'number' && p.rankedRp >= 0
        ? Math.floor(p.rankedRp)
        : 0,
    rankedPeakRp:
      typeof p.rankedPeakRp === 'number' && p.rankedPeakRp >= 0
        ? Math.floor(p.rankedPeakRp)
        : typeof p.rankedRp === 'number' && p.rankedRp >= 0
          ? Math.floor(p.rankedRp)
          : 0,
    rankedWins: typeof p.rankedWins === 'number' ? Math.max(0, Math.floor(p.rankedWins)) : 0,
    rankedGames: typeof p.rankedGames === 'number' ? Math.max(0, Math.floor(p.rankedGames)) : 0,
    rankedStreak: typeof p.rankedStreak === 'number' ? Math.max(0, Math.floor(p.rankedStreak)) : 0,
    rankedMaxStreak: typeof p.rankedMaxStreak === 'number' ? Math.max(0, Math.floor(p.rankedMaxStreak)) : 0,
    rankedShieldUsed:
      p.rankedShieldUsed && typeof p.rankedShieldUsed === 'object' ? { ...p.rankedShieldUsed } : {},
    loadoutPrimary: sanitizeLoadout(p.loadoutPrimary, p.loadoutUtility)[0],
    loadoutUtility: sanitizeLoadout(p.loadoutPrimary, p.loadoutUtility)[1],
    lobbyPrimaryMode:
      p.lobbyPrimaryMode === 'rotate' ||
      p.lobbyPrimaryMode === 'campaign' ||
      p.lobbyPrimaryMode === 'friend'
        ? p.lobbyPrimaryMode
        : 'ranked',
  };
  syncDailyCounters(saved);
  return saved;
}

/** 获取今日乱斗已拿全额首胜场次（跨自然日自动清零重置，保障每日活跃全额收益！） */
export function getTodayBrawlWins(s: SaveData): number {
  const today = Math.floor(Date.now() / 86400000);
  if (s.brawlWinsDay !== today) return 0;
  return s.brawlWinsCount ?? 0;
}

export function loadSave(): SaveData {
  const def = defaultSave();
  for (const key of [SAVE_KEY, SAVE_BAK_KEY, LEGACY_SAVE_KEY]) {
    const raw = storageGetRaw(key);
    if (!raw) continue;
    try {
      return parseSaveJson(raw, def);
    } catch {
      /* try backup slot */
    }
  }
  return def;
}

export function writeSave(s: SaveData): void {
  const json = JSON.stringify(s);
  storageSetRaw(SAVE_KEY, json);
  storageSetRaw(SAVE_BAK_KEY, json);
}

// ================================================================ 编队装配、红点提示、真实战令领取与防刷币三连点开箱

export function totalStarsEarned(s: SaveData): number {
  let n = 0;
  for (const st of CAMPAIGN_STAGES) n += s.stageStars[st.id] ?? 0;
  return n;
}

export function canUpgradeHero(s: SaveData, hid: HeroId): boolean {
  // 去数值养成：仅判断未解锁外观能否用金币直接兑换
  const hp = s.heroes[hid];
  if (!hp || hp.unlocked) return false;
  return s.coins >= HERO_SPECS[hid].unlockCoins && HERO_SPECS[hid].unlockCoins > 0;
}

export function hasAnyHeroUpgradeable(_s: SaveData): boolean {
  return false;
}

export function hasAnyHeroRecruitable(s: SaveData): boolean {
  return HERO_IDS.some(id => !s.heroes[id]?.unlocked && canUpgradeHero(s, id));
}

export function equipEmoteToSlot(s: SaveData, emoteId: EmoteId, slotIdx: number): boolean {
  if (!s.unlockedEmotes[emoteId]) return false;
  const idx = Math.max(0, Math.min(3, Math.floor(slotIdx)));
  const existing = s.equippedEmotes.indexOf(emoteId);
  if (existing >= 0 && existing !== idx) {
    const prev = s.equippedEmotes[idx];
    s.equippedEmotes[idx] = emoteId;
    s.equippedEmotes[existing] = prev;
  } else {
    s.equippedEmotes[idx] = emoteId;
  }
  return true;
}

/** 推进外观/表情/墓碑的广告直领进度；达到目标自动解锁并返回 true */
export function advanceCosmeticAd(
  s: SaveData,
  kind: 'hero' | 'emote' | 'grave',
  id: string,
): { unlockedNow: boolean; prog: number; need: number } {
  if (kind === 'emote') {
    const eid = id as EmoteId;
    const need = Math.max(1, EMOTE_SPECS[eid].adUnlockNeed || 2);
    const prog = Math.min(need, (s.emoteAdProg[eid] ?? 0) + 1);
    s.emoteAdProg[eid] = prog;
    if (prog >= need) {
      s.unlockedEmotes[eid] = true;
      return { unlockedNow: true, prog, need };
    }
    return { unlockedNow: false, prog, need };
  }
  if (kind === 'grave') {
    const gid = id as GraveId;
    const need = Math.max(1, GRAVE_SPECS[gid].adUnlockNeed || 2);
    const prog = Math.min(need, (s.graveAdProg[gid] ?? 0) + 1);
    s.graveAdProg[gid] = prog;
    if (prog >= need) {
      s.unlockedGraves[gid] = true;
      s.equippedGrave = gid;
      return { unlockedNow: true, prog, need };
    }
    return { unlockedNow: false, prog, need };
  }
  const hid = id as HeroId;
  const need = Math.max(1, HERO_SPECS[hid].adUnlockNeed || 2);
  const prog = Math.min(need, (s.heroAdProg[hid] ?? 0) + 1);
  s.heroAdProg[hid] = prog;
  if (prog >= need) {
    s.heroes[hid].unlocked = true;
    return { unlockedNow: true, prog, need };
  }
  return { unlockedNow: false, prog, need };
}

export function nextClaimableJourney(s: SaveData): JourneyNode | null {
  for (const node of JOURNEY_ROAD) {
    if (!s.journeyClaimed[node.id] && s.trophies >= node.trophies) return node;
  }
  return null;
}

export function nextUpcomingJourney(s: SaveData): JourneyNode {
  for (const node of JOURNEY_ROAD) {
    if (!s.journeyClaimed[node.id]) return node;
  }
  return JOURNEY_ROAD[JOURNEY_ROAD.length - 1];
}

export function questTarget(q: QuestDef, tier: number): number {
  return q.baseGoal + Math.max(0, tier) * q.stepGoal;
}

export function isQuestClaimable(s: SaveData, qid: QuestId): boolean {
  const def = QUEST_DEFS.find(q => q.id === qid);
  if (!def) return false;
  return (s.questProg[qid] ?? 0) >= questTarget(def, s.questTier[qid] ?? 0);
}

export function currentUnlockedPassTier(s: SaveData): number {
  return Math.min(PASS_TIERS.length, Math.floor(s.passTokens / PASS_TOKENS_PER_TIER));
}

export function isPassChestClaimable(s: SaveData): boolean {
  return currentUnlockedPassTier(s) > s.passTierClaimed && s.passTierClaimed < PASS_TIERS.length;
}

/** 领取下一阶已达标的真实战令轨道节点奖励（纯外观/表情/墓碑/星徽箱/金币，零宝石） */
export function claimNextPassTier(s: SaveData): PassTierDef | null {
  if (!isPassChestClaimable(s)) return null;
  const def = PASS_TIERS[s.passTierClaimed];
  if (!def) return null;
  s.passTierClaimed++;
  if (def.coins) s.coins += def.coins;
  if (def.chests) s.chests += def.chests;
  if (def.emoteId) {
    if (!s.unlockedEmotes[def.emoteId]) s.unlockedEmotes[def.emoteId] = true;
    else s.coins += 180;
  }
  if (def.graveId) {
    if (!s.unlockedGraves[def.graveId]) s.unlockedGraves[def.graveId] = true;
    else s.coins += 220;
  }
  if (def.heroId) {
    const hp = s.heroes[def.heroId];
    if (!hp.unlocked) hp.unlocked = true;
    else s.coins += 260;
  }
  return def;
}

export function hasAnyQuestOrPassClaimable(s: SaveData): boolean {
  return (
    isPassChestClaimable(s) ||
    nextClaimableJourney(s) !== null ||
    QUEST_DEFS.some(q => isQuestClaimable(s, q.id))
  );
}

export function buildSquadDeployList(s: SaveData, count: number): SquadDeployUnit[] {
  const unlocked = HERO_IDS.filter(id => s.heroes[id]?.unlocked);
  const cap = s.heroes[s.captainId]?.unlocked ? s.captainId : (unlocked[0] ?? 'snowball');
  const others = unlocked
    .filter(id => id !== cap)
    .sort((a, b) => {
      const pa = computeHeroStats(a, s.heroes[a].level, s.atkLv, s.hpLv);
      const pb = computeHeroStats(b, s.heroes[b].level, s.atkLv, s.hpLv);
      return pb.maxHp * pb.dmgMul - pa.maxHp * pa.dmgMul;
    });

  const order: HeroId[] = [cap, ...others];
  const res: SquadDeployUnit[] = [];
  for (let i = 0; i < Math.max(1, count); i++) {
    const hid = order[i % order.length];
    res.push(computeHeroStats(hid, s.heroes[hid].level, s.atkLv, s.hpLv));
  }
  return res;
}

/** 联机公平竞技标准编队（默认全员拉平至 Lv.5 ★★ 标准数值、营地加成归 1，仅保留英雄专属机制差异） */
export function buildFairSquadDeployList(
  s: SaveData,
  count = 4,
  fairLevel = 5,
): SquadDeployUnit[] {
  const unlocked = HERO_IDS.filter(id => s.heroes[id]?.unlocked);
  const cap = s.heroes[s.captainId]?.unlocked ? s.captainId : (unlocked[0] ?? 'snowball');
  const others = unlocked.filter(id => id !== cap);
  const order: HeroId[] = [cap, ...others];
  return buildSquadFromHeroOrder(order, count, fairLevel);
}

/** 按指定英雄序列直接构建标准等级编队（供服务端校验与拟真 AI 补位编队使用） */
export function buildSquadFromHeroOrder(
  order: HeroId[],
  count = 4,
  fairLevel = 5,
): SquadDeployUnit[] {
  const safeOrder: HeroId[] =
    order.length > 0 ? order.filter(id => HERO_IDS.includes(id)) : ['snowball', 'squeaky', 'mallard'];
  const useOrder: HeroId[] = safeOrder.length > 0 ? safeOrder : ['snowball', 'squeaky', 'mallard'];
  const res: SquadDeployUnit[] = [];
  for (let i = 0; i < Math.max(1, count); i++) {
    const hid = useOrder[i % useOrder.length];
    res.push(computeHeroStats(hid, fairLevel, 1, 1));
  }
  return res;
}

export type RewardDropKind = 'coins' | 'hero' | 'emote' | 'grave';

export interface ChestRewardResult {
  tier: CosmeticRarity;
  tierLabel: string;
  tierColor: number;
  rewardKind: RewardDropKind;
  rewardTitle: string;
  heroId: HeroId;
  emoteId?: EmoteId;
  graveId?: GraveId;
  unlockedNew: boolean;
  cardsAdded: number;
  coinsAdded: number;
  gemsAdded: number;
}

export const CHEST_COIN_COST = 160;
export const CHEST_GEM_COST = 0;

/** 兼容旧调用的 3 阶接口 + 新的 Supercell 5 档 4 击计划导出 */
export { rollStarrChestPlan };

export function rollSupplyChestPlan(
  forcedTier?: CosmeticRarity,
  seedVal?: number,
) {
  return rollStarrChestPlan(forcedTier, seedVal);
}

/** Supercell 标准 5 档 4 击星徽箱原子开奖（50%稀有/28%超稀有/15%史诗/5%神话/2%传奇；仅掉落纯外观/嘲讽表情/墓碑/金币，零数值） */
export function rollAndApplySupplyChest(
  s: SaveData,
  forcedTier?: CosmeticRarity,
): ChestRewardResult {
  const nonce = (s.chestNonce ?? 0) + 1;
  s.chestNonce = nonce;
  const rng = new Rng(((s.coins * 31 + s.trophies * 17 + nonce * 104729) | 0) ^ 0x6c8e9cf5);
  const tier: CosmeticRarity = forcedTier ?? rollStarrChestPlan(undefined, nonce * 2654435761).finalTier;
  const spec = STARR_TIERS[tier];

  // 根据星徽档位筛出尚未拥有的纯外观奖池（表情 / 墓碑 / 鸭鹅皮肤）
  type PoolItem =
    | { kind: 'emote'; id: EmoteId; label: string }
    | { kind: 'grave'; id: GraveId; label: string }
    | { kind: 'hero'; id: HeroId; label: string };
  const pool: PoolItem[] = [];
  const allowRarities: CosmeticRarity[] =
    tier === 'rare'
      ? ['rare']
      : tier === 'super_rare'
        ? ['rare', 'super_rare']
        : tier === 'epic'
          ? ['super_rare', 'epic']
          : tier === 'mythic'
            ? ['epic', 'mythic']
            : ['epic', 'mythic', 'legendary'];

  for (const eid of EMOTE_IDS) {
    if (!s.unlockedEmotes[eid] && allowRarities.includes(EMOTE_SPECS[eid].rarity)) {
      pool.push({ kind: 'emote', id: eid, label: `嘲讽表情【${EMOTE_SPECS[eid].name}】` });
    }
  }
  for (const gid of GRAVE_IDS) {
    if (!s.unlockedGraves[gid] && allowRarities.includes(GRAVE_SPECS[gid].rarity)) {
      pool.push({ kind: 'grave', id: gid, label: `阵亡墓碑【${GRAVE_SPECS[gid].name}】` });
    }
  }
  for (const hid of HERO_IDS) {
    if (!s.heroes[hid].unlocked) {
      const hr = HERO_SPECS[hid].rarity;
      const mapped: CosmeticRarity = hr === 'starter' ? 'rare' : hr;
      if (allowRarities.includes(mapped)) {
        pool.push({ kind: 'hero', id: hid, label: `鸭鹅外观【${HERO_SPECS[hid].name}】` });
      }
    }
  }

  const cosmeticChance =
    tier === 'legendary' ? 0.92 : tier === 'mythic' ? 0.72 : tier === 'epic' ? 0.52 : tier === 'super_rare' ? 0.30 : 0.08;

  if (pool.length > 0 && rng.next() < cosmeticChance) {
    const pick = pool[rng.int(0, pool.length - 1)];
    const bonusCoins = Math.round(spec.coinMin * 0.45);
    s.coins += bonusCoins;
    if (pick.kind === 'emote') {
      s.unlockedEmotes[pick.id] = true;
      return {
        tier,
        tierLabel: spec.label,
        tierColor: spec.colorNum,
        rewardKind: 'emote',
        rewardTitle: pick.label,
        heroId: s.captainId,
        emoteId: pick.id,
        unlockedNew: true,
        cardsAdded: 0,
        coinsAdded: bonusCoins,
        gemsAdded: 0,
      };
    }
    if (pick.kind === 'grave') {
      s.unlockedGraves[pick.id] = true;
      return {
        tier,
        tierLabel: spec.label,
        tierColor: spec.colorNum,
        rewardKind: 'grave',
        rewardTitle: pick.label,
        heroId: s.captainId,
        graveId: pick.id,
        unlockedNew: true,
        cardsAdded: 0,
        coinsAdded: bonusCoins,
        gemsAdded: 0,
      };
    }
    s.heroes[pick.id].unlocked = true;
    return {
      tier,
      tierLabel: spec.label,
      tierColor: spec.colorNum,
      rewardKind: 'hero',
      rewardTitle: pick.label,
      heroId: pick.id,
      unlockedNew: true,
      cardsAdded: 0,
      coinsAdded: bonusCoins,
      gemsAdded: 0,
    };
  }

  const coinsAdded = rng.int(spec.coinMin, spec.coinMax);
  s.coins += coinsAdded;
  return {
    tier,
    tierLabel: spec.label,
    tierColor: spec.colorNum,
    rewardKind: 'coins',
    rewardTitle: `金币 ×${coinsAdded}`,
    heroId: s.captainId,
    unlockedNew: false,
    cardsAdded: 0,
    coinsAdded,
    gemsAdded: 0,
  };
}

export function upgradeCost(curLv: number): number {
  return 80 + Math.max(0, curLv - 1) * 65;
}

export function playerAtkMultiplier(_atkLv: number): number {
  return 1;
}

export function playerDuckMaxHp(_hpLv: number): number {
  return 110;
}

export function totalSquadPower(s: SaveData): number {
  let sum = 0;
  for (const hid of HERO_IDS) {
    const hp = s.heroes[hid];
    if (!hp?.unlocked) continue;
    const st = computeHeroStats(hid, hp.level, s.atkLv, s.hpLv);
    sum += Math.round((st.maxHp + 100 * st.dmgMul) * 1.15);
  }
  return Math.max(250, sum);
}
