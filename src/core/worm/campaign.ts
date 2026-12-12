// 《嘎嘎乱炸》单人闯关、队长与装扮。关卡是唯一解锁条件，旧存档保留既有收藏和历史记录。
// 浏览器与微信小游戏共用同一存档格式，主槽读取失败时尝试备份和旧版本。
import {
  DEFAULT_EQUIPPED_EMOTES,
  EMOTE_IDS,
  EMOTE_SPECS,
  GRAVE_IDS,
  GRAVE_SPECS,
  EMOTE_UNLOCK_STAGE,
  GRAVE_UNLOCK_STAGE,
  stageUnlockHint,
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

export { EMOTE_UNLOCK_STAGE, GRAVE_UNLOCK_STAGE };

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

// 队长与出战外观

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
}

export const HERO_IDS: HeroId[] = [
  'snowball',
  'squeaky',
  'mallard',
  'chonker',
  'white_boss',
  'lion_king',
];

/** 0 表示初始可选。后三名队长分别随前三章的首领关解锁。 */
export const HERO_UNLOCK_STAGE: Readonly<Record<HeroId, number>> = {
  snowball: 0, squeaky: 0, mallard: 0, chonker: 3, white_boss: 6, lion_king: 9,
};

export const HERO_SPECS: Record<HeroId, HeroSpec> = {
  snowball: {
    id: 'snowball',
    name: '雪球队长',
    role: '反戴帽白鸭',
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
    unlockHint: stageUnlockHint(HERO_UNLOCK_STAGE.snowball),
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
    unlockHint: stageUnlockHint(HERO_UNLOCK_STAGE.squeaky),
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
    unlockHint: stageUnlockHint(HERO_UNLOCK_STAGE.mallard),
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
    unlockHint: stageUnlockHint(HERO_UNLOCK_STAGE.chonker),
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
    unlockHint: stageUnlockHint(HERO_UNLOCK_STAGE.white_boss),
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
    unlockHint: stageUnlockHint(HERO_UNLOCK_STAGE.lion_king),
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

// 以下任务标识仅用于读写历史存档。
export type QuestId = 'drown_geese' | 'deal_damage' | 'win_battles' | 'fire_shots';

export type LobbyEventMode = 'campaign' | 'brawl' | 'boss';

export const BOSS_STAGE_IDS = [3, 6, 9, 12] as const;

export interface SaveData {
  playerName?: string;
  /** 旧版资产与成就只做存档兼容，新闯关流程不再发放、兑换或扣费。 */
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
  // 角色装扮与旧版领取记录
  unlockedEmotes: Record<EmoteId, boolean>;
  equippedEmotes: [EmoteId, EmoteId, EmoteId, EmoteId];
  emoteAdProg: Partial<Record<EmoteId, number>>;
  unlockedGraves: Record<GraveId, boolean>;
  equippedGrave: GraveId;
  graveAdProg: Partial<Record<GraveId, number>>;
  heroAdProg: Partial<Record<HeroId, number>>;
  /** 匹配前通过 IAA 免费试用的单局稀有表情 */
  trialEmoteId?: EmoteId | null;
  /** 留存旧版记录，载入时不因跨日清空。 */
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

/** 好友对局的自定义规则默认开放。 */
export function isFriendBrawlUnlocked(_s: SaveData): boolean {
  return true;
}

/** 兼容旧版排位规则查询，不触发领取流程或修改存档。 */
export function canUseAdShield(s: SaveData): boolean {
  return isAdShieldAllowedForRp(s.rankedRp) &&
    (s.dailyDay !== todayDayKey() || (s.dailyAdShieldUsed ?? 0) < 2);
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
    coins: 0,
    gems: 0,
    trophies: 0,
    chests: 0,
    passTokens: 0,
    passTierClaimed: 0,
    unlockedStage: 1,
    selectedStage: 1,
    selectedBossStage: 12,
    eventMode: 'campaign',
    captainId: 'snowball',
    stageStars: {},
    heroes: {
      snowball: { unlocked: HERO_UNLOCK_STAGE.snowball === 0, level: 1, cards: 0 },
      squeaky: { unlocked: HERO_UNLOCK_STAGE.squeaky === 0, level: 1, cards: 0 },
      mallard: { unlocked: HERO_UNLOCK_STAGE.mallard === 0, level: 1, cards: 0 },
      chonker: { unlocked: HERO_UNLOCK_STAGE.chonker === 0, level: 1, cards: 0 },
      white_boss: { unlocked: HERO_UNLOCK_STAGE.white_boss === 0, level: 1, cards: 0 },
      lion_king: { unlocked: HERO_UNLOCK_STAGE.lion_king === 0, level: 1, cards: 0 },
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
    lobbyPrimaryMode: 'campaign',
  };
}

type IslandProgress = Pick<SaveData,
  'unlockedStage' | 'stageStars' | 'heroes' | 'unlockedEmotes' | 'unlockedGraves'
>;

/** 仅补发，旧版已拥有的装扮和正在使用的队长均不回收。 */
function applyStageUnlocks(s: IslandProgress): HeroId[] {
  const cleared = (stage: number) => stage < s.unlockedStage || (s.stageStars[stage] ?? 0) > 0;
  const newHeroes: HeroId[] = [];
  for (const id of HERO_IDS) {
    if (!s.heroes[id].unlocked && cleared(HERO_UNLOCK_STAGE[id])) {
      s.heroes[id].unlocked = true;
      newHeroes.push(id);
    }
  }
  for (const id of EMOTE_IDS) {
    if (cleared(EMOTE_UNLOCK_STAGE[id])) s.unlockedEmotes[id] = true;
  }
  for (const id of GRAVE_IDS) {
    if (cleared(GRAVE_UNLOCK_STAGE[id])) s.unlockedGraves[id] = true;
  }
  return newHeroes;
}

/** 闯关胜利后更新最好成绩，并一次性解锁队长和装扮。由调用方统一写档。 */
export function recordStageClear(s: SaveData, stageId: number, stars: number): HeroId[] {
  if (!Number.isInteger(stageId) || stageId < 1 || stageId > CAMPAIGN_STAGES.length ||
      !Number.isInteger(stars) || stars < 1 || stars > 3) return [];
  s.stageStars[stageId] = Math.max(s.stageStars[stageId] ?? 0, stars);
  const next = Math.min(stageId + 1, CAMPAIGN_STAGES.length);
  if (s.selectedStage === stageId || stageId >= s.unlockedStage) s.selectedStage = next;
  s.unlockedStage = Math.max(s.unlockedStage, next);
  return applyStageUnlocks(s);
}

function parseSaveJson(raw: string, def: SaveData): SaveData {
  const p = JSON.parse(raw) as Partial<SaveData>;
  if (!p || typeof p !== 'object' || Array.isArray(p)) throw new Error('Invalid save data');
  const heroes = { ...def.heroes };
  if (p.heroes && typeof p.heroes === 'object') {
    for (const hid of HERO_IDS) {
      const src = p.heroes[hid];
      if (src && typeof src === 'object') {
        heroes[hid] = {
          unlocked: def.heroes[hid].unlocked || !!src.unlocked,
          level: typeof src.level === 'number' ? Math.max(1, Math.min(10, Math.floor(src.level))) : 1,
          cards: typeof src.cards === 'number' ? Math.max(0, Math.floor(src.cards)) : 0,
        };
      }
    }
  }

  // 旧档可能只保留了星数。还原可进入的最远关卡，但不捏造未记录的星数。
  const stageStars: Record<number, number> = {};
  let unlockedStage = typeof p.unlockedStage === 'number'
    ? Math.max(1, Math.min(CAMPAIGN_STAGES.length, Math.floor(p.unlockedStage)))
    : 1;
  for (const { id } of CAMPAIGN_STAGES) {
    const stars = p.stageStars?.[id];
    if (typeof stars !== 'number' || stars < 1) continue;
    stageStars[id] = Math.min(3, Math.floor(stars));
    unlockedStage = Math.max(unlockedStage, Math.min(id + 1, CAMPAIGN_STAGES.length));
  }
  const selectedStage = typeof p.selectedStage === 'number'
    ? Math.max(1, Math.min(unlockedStage, Math.floor(p.selectedStage)))
    : unlockedStage;
  const eventMode: LobbyEventMode = p.eventMode === 'brawl' ? 'brawl' : 'campaign';

  const unlockedEmotes = defaultUnlockedEmotes();
  if (p.unlockedEmotes && typeof p.unlockedEmotes === 'object') {
    for (const eid of EMOTE_IDS) {
      if (p.unlockedEmotes[eid]) unlockedEmotes[eid] = true;
    }
  }
  const unlockedGraves = defaultUnlockedGraves();
  if (p.unlockedGraves && typeof p.unlockedGraves === 'object') {
    for (const gid of GRAVE_IDS) {
      if (p.unlockedGraves[gid]) unlockedGraves[gid] = true;
    }
  }
  applyStageUnlocks({ stageStars, unlockedStage, heroes, unlockedEmotes, unlockedGraves });
  const captainId: HeroId =
    p.captainId && HERO_IDS.includes(p.captainId) && heroes[p.captainId].unlocked
      ? p.captainId
      : def.captainId;
  const equippedEmotes: [EmoteId, EmoteId, EmoteId, EmoteId] = [...DEFAULT_EQUIPPED_EMOTES];
  if (Array.isArray(p.equippedEmotes) && p.equippedEmotes.length >= 4) {
    for (let i = 0; i < 4; i++) {
      const cand = p.equippedEmotes[i] as EmoteId;
      if (EMOTE_IDS.includes(cand) && unlockedEmotes[cand]) equippedEmotes[i] = cand;
    }
  }

  const equippedGrave: GraveId =
    p.equippedGrave && GRAVE_IDS.includes(p.equippedGrave) && unlockedGraves[p.equippedGrave]
      ? p.equippedGrave
      : 'classic';

  const [loadoutPrimary, loadoutUtility] = sanitizeLoadout(p.loadoutPrimary, p.loadoutUtility);
  const saved: SaveData = {
    playerName:
      typeof p.playerName === 'string' && p.playerName.trim().length > 0
        ? p.playerName.trim().slice(0, 12)
        : def.playerName,
    coins: typeof p.coins === 'number' && p.coins >= 0 ? Math.floor(p.coins) : def.coins,
    gems: typeof p.gems === 'number' && p.gems >= 0 ? Math.floor(p.gems) : def.gems,
    trophies:
      typeof p.trophies === 'number' && p.trophies >= 0
        ? Math.floor(p.trophies)
        : def.trophies,
    chests: typeof p.chests === 'number' && p.chests >= 0 ? Math.floor(p.chests) : def.chests,
    passTokens: typeof p.passTokens === 'number' && p.passTokens >= 0 ? Math.floor(p.passTokens) : def.passTokens,
    passTierClaimed:
      typeof p.passTierClaimed === 'number' && p.passTierClaimed >= 0
        ? Math.floor(p.passTierClaimed)
        : 0,
    unlockedStage,
    selectedStage,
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
    atkLv: typeof p.atkLv === 'number' ? Math.max(1, Math.floor(p.atkLv)) : def.atkLv,
    hpLv: typeof p.hpLv === 'number' ? Math.max(1, Math.floor(p.hpLv)) : def.hpLv,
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
    trialEmoteId: null,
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
    loadoutPrimary,
    loadoutUtility,
    lobbyPrimaryMode:
      p.lobbyPrimaryMode === 'ranked' ||
      p.lobbyPrimaryMode === 'rotate' ||
      p.lobbyPrimaryMode === 'campaign' ||
      p.lobbyPrimaryMode === 'friend'
        ? p.lobbyPrimaryMode
        : def.lobbyPrimaryMode,
  };
  return saved;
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

// 配装与出战

export function totalStarsEarned(s: SaveData): number {
  let n = 0;
  for (const st of CAMPAIGN_STAGES) n += s.stageStars[st.id] ?? 0;
  return n;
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

/** 闯关与联机共用编队顺序和基础属性，不读取旧版等级、卡片或营地加成。 */
export function buildSquadDeployList(s: SaveData, count: number): SquadDeployUnit[] {
  return buildFairSquadDeployList(s, count);
}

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

export function playerAtkMultiplier(_atkLv: number): number {
  return 1;
}

export function playerDuckMaxHp(_hpLv: number): number {
  return 110;
}
