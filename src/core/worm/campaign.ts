// 《嘎嘎乱炸》Supercell（荒野乱斗 × 爆裂小队）级元系统与单人闯关配置：
// 1. 6 名可收集养成与星徽觉醒的鹅鸭小队英雄（4 战术肥鸭 + 2 投诚恶霸鹅），每位自带专属定位、招牌武器与星徽被动
// 2. 荣誉征程之路（Trophy Road）与 15 阶真实乱斗战令轨道（Brawl Pass Track，定点解锁史诗白霸与传奇狮王）
// 3. 严谨经济闭环：三连点升级宝箱预掷点数防刷币（金币转换英雄能量卡/新英雄，支持宝石开箱消耗出口）
// 4. 跨端持久化：同时兼容浏览器 localStorage 与微信小游戏 wx.getStorageSync / wx.setStorageSync + 双槽备份防丢档
import { WEAPON_IDS, type BiomeId, type BirdKind, type MutatorId, type WeaponId } from './data';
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
  chapter: 1 | 2 | 3;
  name: string;
  sub: string;
  /** 关卡固定规则（普通战术关为空数组，特色机制关固定指定 1 个主题机制） */
  fixedMutators: MutatorId[];
  /** 可选固定初始风速（如第 1 关新手教学零风速保证第一炮指哪打哪） */
  fixedWind?: number;
  seed: number;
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
    name: '村口巡逻鹅',
    sub: '晴空风平浪静：引爆红油桶，一炮把巡逻白鹅轰进海里！',
    fixedMutators: [],
    fixedWind: 0,
    seed: 3,
    biome: 'meadow',
    duckCount: 2,
    geese: [
      { name: '看门呆鹅', hp: 55, hat: 0 },
      { name: '伸脖小弟', hp: 60, hat: 2 },
    ],
    unlockedWeapons: ['bazooka', 'grenade', 'bat'],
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
    name: '断桥守桥鹅',
    sub: '解锁散花香蕉弹！削平桥台掩体送大鹅下水',
    fixedMutators: [],
    seed: 6,
    biome: 'meadow',
    duckCount: 2,
    geese: [
      { name: '守桥白鹅', hp: 75, hat: 0 },
      { name: '探头恶鹅', hp: 75, hat: 1 },
      { name: '歪嘴灰鹅', hp: 85, hat: 2 },
    ],
    unlockedWeapons: ['bazooka', 'grenade', 'cluster', 'banana', 'bat'],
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
    sub: '解锁破墙铳、汽油燃烧瓶与火焰升龙翅，轰塌塔基端了村霸！',
    fixedMutators: [],
    seed: 9,
    biome: 'meadow',
    duckCount: 3,
    geese: [
      { name: '护院铁鹅', hp: 85, hat: 0 },
      { name: '红包村霸', hp: 185, hat: 3, scale: 1.48, isBoss: true },
      { name: '哈气副官', hp: 85, hat: 2 },
    ],
    unlockedWeapons: ['bazooka', 'grenade', 'cluster', 'banana', 'petrol', 'shotgun', 'bat', 'firepunch'],
    enemyWeapons: ['bazooka', 'grenade', 'cluster', 'banana', 'petrol', 'shotgun', 'firepunch'],
    extraBarrels: 5,
    star3MaxRounds: 5,
    rewardCoins: 160,
    firstClearBonus: 200,
    aiSkill: 0.62,
  },
  {
    id: 4,
    chapter: 2,
    name: '妖风回旋坞',
    sub: '固定机制【妖风回旋】+ 解锁喷火钻地枪穿墙躲妖风！',
    fixedMutators: ['boomerang'],
    seed: 202,
    biome: 'rust',
    duckCount: 3,
    geese: [
      { name: '焊工灰鹅', hp: 95, hat: 1 },
      { name: '扳手恶鹅', hp: 95, hat: 0 },
      { name: '躲墙老鹅', hp: 100, hat: 2 },
    ],
    unlockedWeapons: ['bazooka', 'grenade', 'cluster', 'banana', 'petrol', 'shotgun', 'bat', 'firepunch', 'blowtorch'],
    enemyWeapons: ['bazooka', 'grenade', 'cluster', 'banana', 'petrol', 'shotgun', 'bat', 'firepunch'],
    extraBarrels: 4,
    star3MaxRounds: 5,
    rewardCoins: 150,
    firstClearBonus: 160,
    aiSkill: 0.66,
  },
  {
    id: 5,
    chapter: 2,
    name: '遍地黄金蛋',
    sub: '固定机制【屁滚金蛋】+ 解锁喷火背囊与暴走自爆鸡！',
    fixedMutators: ['egg'],
    seed: 5,
    biome: 'rust',
    duckCount: 3,
    geese: [
      { name: '下蛋慌鹅', hp: 95, hat: 2 },
      { name: '铁桶肥鹅', hp: 105, hat: 0 },
      { name: '巡坞灰鹅', hp: 100, hat: 1 },
      { name: '船长白鹅', hp: 110, hat: 3 },
    ],
    unlockedWeapons: ['bazooka', 'grenade', 'cluster', 'banana', 'petrol', 'sheep', 'shotgun', 'bat', 'firepunch', 'blowtorch', 'jetpack'],
    enemyWeapons: ['bazooka', 'grenade', 'cluster', 'banana', 'petrol', 'sheep', 'shotgun', 'bat', 'firepunch'],
    extraBarrels: 4,
    star3MaxRounds: 5,
    rewardCoins: 175,
    firstClearBonus: 180,
    aiSkill: 0.7,
  },
  {
    id: 6,
    chapter: 2,
    name: 'BOSS·灰面狮爷',
    sub: '解锁圣光金鸭蛋、空投雨与大雷管！正面轰翻狮头鹅教父',
    fixedMutators: [],
    seed: 14,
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
    aiSkill: 0.74,
  },
  {
    id: 7,
    chapter: 3,
    name: '乾坤换位崖',
    sub: '固定机制【移形换位】：一炮把高崖恶鹅换到海边抽飞！',
    fixedMutators: ['swap'],
    seed: 12,
    biome: 'meadow',
    duckCount: 4,
    geese: [
      { name: '占山白鹅', hp: 115, hat: 0 },
      { name: '绝壁长脖', hp: 120, hat: 1 },
      { name: '蹲坑老六', hp: 115, hat: 2 },
      { name: '霸台督军', hp: 135, hat: 3 },
    ],
    unlockedWeapons: [...WEAPON_IDS],
    extraBarrels: 4,
    star3MaxRounds: 5,
    rewardCoins: 210,
    firstClearBonus: 220,
    aiSkill: 0.76,
  },
  {
    id: 8,
    chapter: 3,
    name: '太空失重礁',
    sub: '固定机制【月球漂浮】：失重飞天配合全垒棒抽上太空！',
    fixedMutators: ['moon'],
    seed: 20,
    biome: 'rust',
    duckCount: 4,
    geese: [
      { name: '宇航白鹅', hp: 120, hat: 1 },
      { name: '飘浮狮鹅', hp: 125, hat: 0 },
      { name: '弹跳弯脖', hp: 120, hat: 2 },
      { name: '舰长巨鹅', hp: 145, hat: 3, scale: 1.25 },
    ],
    unlockedWeapons: [...WEAPON_IDS],
    extraBarrels: 4,
    star3MaxRounds: 5,
    rewardCoins: 230,
    firstClearBonus: 240,
    aiSkill: 0.78,
  },
  {
    id: 9,
    chapter: 3,
    name: '脆皮烧鹅宴',
    sub: '固定机制【外焦里嫩】：不拼血条拼击飞%，把群鹅轰进熔岩！',
    fixedMutators: ['roast'],
    seed: 101,
    biome: 'magma',
    duckCount: 4,
    geese: [
      { name: '赤焰恶鹅', hp: 130, hat: 0 },
      { name: '铁皮烤鹅', hp: 130, hat: 1 },
      { name: '耐火弯脖', hp: 130, hat: 2 },
      { name: '火山鹅校', hp: 150, hat: 3, scale: 1.3 },
    ],
    unlockedWeapons: [...WEAPON_IDS],
    extraBarrels: 5,
    star3MaxRounds: 5,
    rewardCoins: 260,
    firstClearBonus: 280,
    aiSkill: 0.8,
  },
  {
    id: 10,
    chapter: 3,
    name: '决战·吞天鹅皇',
    sub: '终局决战【双黄连珠】：双发火力全开，轰沉熔火鹅皇堡垒！',
    fixedMutators: ['twin'],
    seed: 303,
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
    rewardCoins: 360,
    firstClearBonus: 500,
    aiSkill: 0.84,
  },
];

export const CHAPTER_NAMES: Record<1 | 2 | 3, string> = {
  1: '第一章 · 青苔村口',
  2: '第二章 · 锈铁废坞',
  3: '第三章 · 赤火鹅皇堡',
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
    role: '均衡爆破手',
    rarity: 'starter',
    rarityLabel: '初始英雄',
    rarityColor: 0x56b4ff,
    rarityHex: '#84d0ff',
    bird: 'duck',
    slot: 0,
    hat: 0,
    favWeapon: 'bazooka',
    baseHp: 105,
    baseAtkMul: 1.06,
    blastMul: 1.12,
    knockMul: 1.04,
    knockResist: 1.0,
    bodyScale: 1.0,
    perkName: '高爆气浪',
    perkDesc: '爆炸半径 +12%，Lv.3 觉醒后爆炸伤害再 +8%',
    unlockHint: '初始参战',
    unlockCoins: 0,
  },
  squeaky: {
    id: 'squeaky',
    name: '尖叫小黄',
    role: '散射奇袭手',
    rarity: 'starter',
    rarityLabel: '初始英雄',
    rarityColor: 0x56b4ff,
    rarityHex: '#84d0ff',
    bird: 'duck',
    slot: 1,
    hat: 1,
    favWeapon: 'banana',
    baseHp: 98,
    baseAtkMul: 1.12,
    blastMul: 1.04,
    knockMul: 1.18,
    knockResist: 1.0,
    bodyScale: 1.0,
    perkName: '香蕉狂热',
    perkDesc: '爆炸击飞力 +18%，擅长一发轰敌落海',
    unlockHint: '初始参战',
    unlockCoins: 0,
  },
  mallard: {
    id: 'mallard',
    name: '绿头猛男',
    role: '重火突击手',
    rarity: 'rare',
    rarityLabel: '稀有',
    rarityColor: 0x45d46b,
    rarityHex: '#7ef59a',
    bird: 'duck',
    slot: 2,
    hat: 2,
    favWeapon: 'shotgun',
    baseHp: 112,
    baseAtkMul: 1.18,
    blastMul: 1.05,
    knockMul: 1.14,
    knockResist: 0.94,
    bodyScale: 1.02,
    perkName: '双管猛轰',
    perkDesc: '全武器直击伤害 +18%，近身火力凶猛',
    unlockHint: '初始三人小队 / 补给箱强化',
    unlockCoins: 220,
  },
  chonker: {
    id: 'chonker',
    name: '铁锅墩墩',
    role: '重装铁桶卫',
    rarity: 'super_rare',
    rarityLabel: '超稀有',
    rarityColor: 0x3b8eff,
    rarityHex: '#78b8ff',
    bird: 'duck',
    slot: 3,
    hat: 3,
    favWeapon: 'bat',
    baseHp: 136,
    baseAtkMul: 1.08,
    blastMul: 1.04,
    knockMul: 1.16,
    knockResist: 0.75,
    bodyScale: 1.06,
    perkName: '铁桶肥膘',
    perkDesc: '高额生命且受爆炸击飞大幅减轻 25%',
    unlockHint: '征程 120 杯免费领 / 340币招募',
    unlockCoins: 340,
  },
  white_boss: {
    id: 'white_boss',
    name: '叛逆白霸',
    role: '投诚村口鹅',
    rarity: 'epic',
    rarityLabel: '史诗',
    rarityColor: 0xb85cff,
    rarityHex: '#dfa2ff',
    bird: 'goose',
    slot: 0,
    hat: 0,
    favWeapon: 'grenade',
    baseHp: 128,
    baseAtkMul: 1.18,
    blastMul: 1.15,
    knockMul: 1.15,
    knockResist: 0.88,
    bodyScale: 1.04,
    perkName: '恶霸哈气',
    perkDesc: '村霸大白鹅加入我方！爆炸范围与击飞 +15%',
    unlockHint: '战令 Lv.5 或征程 340 杯免费领',
    unlockCoins: 520,
  },
  lion_king: {
    id: 'lion_king',
    name: '潮汕狮王',
    role: '传奇鹅鸭统帅',
    rarity: 'legendary',
    rarityLabel: '传奇',
    rarityColor: 0xffb82e,
    rarityHex: '#ffe066',
    bird: 'goose',
    slot: 1,
    hat: 1,
    favWeapon: 'airstrike',
    baseHp: 146,
    baseAtkMul: 1.24,
    blastMul: 1.16,
    knockMul: 1.18,
    knockResist: 0.82,
    bodyScale: 1.1,
    perkName: '狮吼震地',
    perkDesc: '传奇狮头鹅友军！高血高伤高抗性全能王牌',
    unlockHint: '战令 Lv.10 或征程 650 杯免费领',
    unlockCoins: 780,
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

export function computeHeroStats(heroId: HeroId, level: number, campAtkLv = 1, campHpLv = 1): SquadDeployUnit {
  const sp = HERO_SPECS[heroId];
  const lv = Math.max(1, Math.min(10, level));
  const evo = heroEvoStars(lv);
  const lvHpBonus = (lv - 1) * 14 + Math.max(0, campHpLv - 1) * 8;
  const lvAtkBonus = 1 + (lv - 1) * 0.06 + Math.max(0, campAtkLv - 1) * 0.04 + (evo >= 2 ? 0.06 : 0);
  return {
    heroId,
    name: sp.name,
    bird: sp.bird,
    slot: sp.slot,
    hat: sp.hat,
    maxHp: Math.round(sp.baseHp + lvHpBonus),
    dmgMul: +(sp.baseAtkMul * lvAtkBonus).toFixed(3),
    blastMul: +(sp.blastMul * (evo >= 3 ? 1.06 : 1)).toFixed(3),
    knockMul: +(sp.knockMul * (evo >= 2 ? 1.05 : 1)).toFixed(3),
    knockResist: sp.knockResist,
    bodyScale: sp.bodyScale,
  };
}

// ================================================================ 荣誉征程之路、15 阶真实战令轨道与悬赏任务

export interface JourneyNode {
  id: number;
  trophies: number;
  title: string;
  kind: 'hero' | 'chest' | 'coins' | 'gems';
  heroId?: HeroId;
  chests?: number;
  coins?: number;
  gems?: number;
}

export const JOURNEY_ROAD: JourneyNode[] = [
  { id: 1, trophies: 50, title: '爆裂补给箱 ×1 + 120 金币', kind: 'chest', chests: 1, coins: 120 },
  { id: 2, trophies: 120, title: '解锁超稀有【铁锅墩墩】', kind: 'hero', heroId: 'chonker', coins: 150 },
  { id: 3, trophies: 220, title: '25 宝石 + 200 金币', kind: 'gems', gems: 25, coins: 200 },
  { id: 4, trophies: 340, title: '解锁史诗大鹅【叛逆白霸】', kind: 'hero', heroId: 'white_boss', coins: 220 },
  { id: 5, trophies: 480, title: '爆裂补给箱 ×2 + 300 金币', kind: 'chest', chests: 2, coins: 300 },
  { id: 6, trophies: 650, title: '解锁传奇鹅王【潮汕狮王】', kind: 'hero', heroId: 'lion_king', coins: 320 },
  { id: 7, trophies: 850, title: '50 宝石 + 600 金币', kind: 'gems', gems: 50, coins: 600 },
];

export interface PassTierDef {
  tier: number;
  label: string;
  kind: 'coins' | 'chest' | 'gems' | 'cards' | 'hero';
  coins?: number;
  gems?: number;
  chests?: number;
  cards?: number;
  heroId?: HeroId;
  grand?: boolean;
}

/** 15 阶真实固定战令奖励轨道（绝不虚假平移终点！） */
export const PASS_TIERS: PassTierDef[] = [
  { tier: 1, label: '爆裂补给箱 ×1', kind: 'chest', chests: 1 },
  { tier: 2, label: '金币 ×160', kind: 'coins', coins: 160 },
  { tier: 3, label: '英雄能量卡 ×20', kind: 'cards', cards: 20 },
  { tier: 4, label: '宝石 ×20', kind: 'gems', gems: 20 },
  { tier: 5, label: '史诗英雄【叛逆白霸】', kind: 'hero', heroId: 'white_boss', grand: true },
  { tier: 6, label: '金币 ×220', kind: 'coins', coins: 220 },
  { tier: 7, label: '爆裂补给箱 ×1', kind: 'chest', chests: 1 },
  { tier: 8, label: '英雄能量卡 ×30', kind: 'cards', cards: 30 },
  { tier: 9, label: '宝石 ×30', kind: 'gems', gems: 30 },
  { tier: 10, label: '传奇统帅【潮汕狮王】', kind: 'hero', heroId: 'lion_king', grand: true },
  { tier: 11, label: '金币 ×300', kind: 'coins', coins: 300 },
  { tier: 12, label: '爆裂补给箱 ×2', kind: 'chest', chests: 2 },
  { tier: 13, label: '英雄能量卡 ×45', kind: 'cards', cards: 45 },
  { tier: 14, label: '宝石 ×45', kind: 'gems', gems: 45 },
  { tier: 15, label: '终极王冠礼盒 +500币', kind: 'chest', chests: 2, coins: 500, grand: true },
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

export const BOSS_STAGE_IDS = [3, 6, 10] as const;

export interface SaveData {
  playerName?: string;
  coins: number;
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

export function defaultSave(): SaveData {
  return {
    playerName: rollCommanderName(),
    coins: 180,
    gems: 30,
    trophies: 0,
    chests: 1,
    passTokens: 40,
    passTierClaimed: 0,
    unlockedStage: 1,
    selectedStage: 1,
    selectedBossStage: 10, // 默认高难悬赏指向终局【吞天鹅皇】，避免与左卡前期关卡雷同
    eventMode: 'campaign',
    captainId: 'snowball',
    stageStars: {},
    heroes: {
      snowball: { unlocked: true, level: 1, cards: 12 },
      squeaky: { unlocked: true, level: 1, cards: 6 },
      mallard: { unlocked: true, level: 1, cards: 4 },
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

  return {
    playerName:
      typeof p.playerName === 'string' && p.playerName.trim().length > 0
        ? p.playerName.trim().slice(0, 12)
        : def.playerName,
    coins: typeof p.coins === 'number' && p.coins >= 0 ? Math.floor(p.coins) : def.coins,
    gems: typeof p.gems === 'number' && p.gems >= 0 ? Math.floor(p.gems) : def.gems,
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
        : 10,
    eventMode,
    captainId,
    stageStars,
    heroes,
    journeyClaimed: p.journeyClaimed && typeof p.journeyClaimed === 'object' ? p.journeyClaimed : {},
    questProg: p.questProg && typeof p.questProg === 'object' ? { ...def.questProg, ...p.questProg } : def.questProg,
    questTier: p.questTier && typeof p.questTier === 'object' ? { ...def.questTier, ...p.questTier } : def.questTier,
    atkLv: typeof p.atkLv === 'number' ? Math.max(1, Math.min(12, Math.floor(p.atkLv))) : 1,
    hpLv: typeof p.hpLv === 'number' ? Math.max(1, Math.min(12, Math.floor(p.hpLv))) : 1,
    tutorialDone: !!p.tutorialDone,
    chestNonce: typeof p.chestNonce === 'number' ? Math.max(0, Math.floor(p.chestNonce)) : 0,
    brawlWinsCount: typeof p.brawlWinsCount === 'number' ? Math.max(0, Math.floor(p.brawlWinsCount)) : 0,
    brawlWinsDay: typeof p.brawlWinsDay === 'number' ? Math.max(0, Math.floor(p.brawlWinsDay)) : 0,
  };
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
  const hp = s.heroes[hid];
  if (!hp) return false;
  if (!hp.unlocked) {
    return s.coins >= HERO_SPECS[hid].unlockCoins && HERO_SPECS[hid].unlockCoins > 0;
  }
  if (hp.level >= 10) return false;
  return hp.cards >= heroCardsNeed(hp.level) && s.coins >= heroCoinsNeed(hp.level);
}

export function hasAnyHeroUpgradeable(s: SaveData): boolean {
  return HERO_IDS.some(id => s.heroes[id]?.unlocked && canUpgradeHero(s, id));
}

export function hasAnyHeroRecruitable(s: SaveData): boolean {
  return HERO_IDS.some(id => !s.heroes[id]?.unlocked && canUpgradeHero(s, id));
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

/** 领取下一阶已达标的真实战令轨道节点奖励 */
export function claimNextPassTier(s: SaveData): PassTierDef | null {
  if (!isPassChestClaimable(s)) return null;
  const def = PASS_TIERS[s.passTierClaimed];
  if (!def) return null;
  s.passTierClaimed++;
  if (def.coins) s.coins += def.coins;
  if (def.gems) s.gems += def.gems;
  if (def.chests) s.chests += def.chests;
  if (def.cards) {
    const rng = new Rng(0x51a700 + s.passTierClaimed * 7919);
    const unlocked = HERO_IDS.filter(id => s.heroes[id]?.unlocked);
    const pick = unlocked[rng.int(0, Math.max(0, unlocked.length - 1))] ?? 'snowball';
    s.heroes[pick].cards += def.cards;
  }
  if (def.heroId) {
    const hp = s.heroes[def.heroId];
    if (!hp.unlocked) {
      hp.unlocked = true;
      hp.cards += 8;
    } else {
      hp.cards += 24;
    }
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

export interface ChestRewardResult {
  tier: 'common' | 'rare' | 'epic';
  tierLabel: string;
  tierColor: number;
  heroId: HeroId;
  unlockedNew: boolean;
  cardsAdded: number;
  coinsAdded: number;
  gemsAdded: number;
}

export const CHEST_COIN_COST = 120;
export const CHEST_GEM_COST = 15;

/** 决定三连点宝箱的目标终阶与每一击的品阶演出序列（确定性 Mulberry32：55% 普通蓝箱 / 32% 稀有紫箱 / 13% 史诗金箱） */
export function rollSupplyChestPlan(
  forcedTier?: 'common' | 'rare' | 'epic',
  seedVal?: number,
): {
  finalTier: 'common' | 'rare' | 'epic';
  tapTiers: ['common' | 'rare' | 'epic', 'common' | 'rare' | 'epic', 'common' | 'rare' | 'epic'];
} {
  const rng = new Rng((seedVal ?? Math.floor(Math.random() * 0x7fffffff)) ^ 0x9e3779b9);
  const r = rng.next();
  const finalTier: 'common' | 'rare' | 'epic' =
    forcedTier ?? (r < 0.13 ? 'epic' : r < 0.45 ? 'rare' : 'common');
  if (finalTier === 'epic') {
    return { finalTier, tapTiers: ['rare', 'epic', 'epic'] };
  }
  if (finalTier === 'rare') {
    return { finalTier, tapTiers: ['common', 'rare', 'rare'] };
  }
  return { finalTier, tapTiers: ['common', 'common', 'common'] };
}

/** 原子化执行三连点宝箱开奖写入（Mulberry32 确定性防篡改，普通箱限制不直接爆传奇，且金币返还期望 ~41 < 120 售价） */
export function rollAndApplySupplyChest(
  s: SaveData,
  forcedTier?: 'common' | 'rare' | 'epic',
): ChestRewardResult {
  const nonce = (s.chestNonce ?? 0) + 1;
  s.chestNonce = nonce;
  const rng = new Rng(((s.coins * 31 + s.trophies * 17 + nonce * 104729) | 0) ^ 0x6c8e9cf5);
  const tier = forcedTier ?? rollSupplyChestPlan(undefined, nonce * 2654435761).finalTier;
  const tierLabel = tier === 'epic' ? '史诗金箱' : tier === 'rare' ? '稀有紫箱' : '普通蓝箱';
  const tierColor = tier === 'epic' ? 0xffb82e : tier === 'rare' ? 0xb85cff : 0x3b9eff;

  // 按宝箱档位约束可解锁英雄稀有度（普通箱不爆史诗/传奇，稀有箱不爆传奇，史诗箱可爆全池！）
  const lockedPool = HERO_IDS.filter(id => {
    if (s.heroes[id].unlocked) return false;
    const rar = HERO_SPECS[id].rarity;
    if (tier === 'common') return rar === 'starter' || rar === 'rare';
    if (tier === 'rare') return rar !== 'legendary';
    return true;
  });
  const unlockedPool = HERO_IDS.filter(id => s.heroes[id].unlocked);

  const unlockChance = tier === 'epic' ? 0.55 : tier === 'rare' ? 0.22 : 0.08;
  if (lockedPool.length > 0 && rng.next() < unlockChance) {
    const pickLocked = lockedPool[0];
    s.heroes[pickLocked].unlocked = true;
    s.heroes[pickLocked].cards += 8;
    const coinsAdded = tier === 'epic' ? 65 : 40;
    const gemsAdded = tier === 'epic' ? 8 : 4;
    s.coins += coinsAdded;
    s.gems += gemsAdded;
    return {
      tier,
      tierLabel,
      tierColor,
      heroId: pickLocked,
      unlockedNew: true,
      cardsAdded: 8,
      coinsAdded,
      gemsAdded,
    };
  }

  const targetHero = unlockedPool[rng.int(0, Math.max(0, unlockedPool.length - 1))] ?? 'snowball';
  const cardsAdded = tier === 'epic' ? 24 : tier === 'rare' ? 14 : 9;
  const coinsAdded = tier === 'epic' ? 75 : tier === 'rare' ? 48 : 30;
  const gemsAdded = tier === 'epic' ? 8 : tier === 'rare' ? 4 : 2;

  s.heroes[targetHero].cards += cardsAdded;
  s.coins += coinsAdded;
  s.gems += gemsAdded;
  return {
    tier,
    tierLabel,
    tierColor,
    heroId: targetHero,
    unlockedNew: false,
    cardsAdded,
    coinsAdded,
    gemsAdded,
  };
}

export function upgradeCost(curLv: number): number {
  return 80 + Math.max(0, curLv - 1) * 65;
}

export function playerAtkMultiplier(atkLv: number): number {
  return 1 + Math.max(0, atkLv - 1) * 0.1;
}

export function playerDuckMaxHp(hpLv: number): number {
  return 100 + Math.max(0, hpLv - 1) * 16;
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
