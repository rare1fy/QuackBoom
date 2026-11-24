// 《嘎嘎乱炸》微信小游戏级单人主线闯关配置（10 关手工设计、规则固定不随机）与营地轻养成存档系统
import { WEAPON_IDS, type BiomeId, type MutatorId, type WeaponId } from './data';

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
  /** 关卡固定规则（绝不随机！普通战术关为空数组，特色机制关固定指定 1 个主题机制） */
  fixedMutators: MutatorId[];
  seed: number;
  biome: BiomeId;
  duckCount: number;
  geese: EnemyGooseSpec[];
  unlockedWeapons: WeaponId[];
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
    sub: '引爆红油桶，一炮把巡逻白鹅轰进海里！',
    fixedMutators: [],
    seed: 3,
    biome: 'meadow',
    duckCount: 2,
    geese: [
      { name: '看门呆鹅', hp: 55, hat: 0 },
      { name: '伸脖小弟', hp: 60, hat: 2 },
    ],
    unlockedWeapons: ['bazooka', 'grenade', 'bat'],
    extraBarrels: 5,
    star3MaxRounds: 3,
    rewardCoins: 90,
    firstClearBonus: 100,
    aiSkill: 0.48,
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
    unlockedWeapons: ['bazooka', 'grenade', 'banana', 'bat'],
    extraBarrels: 4,
    star3MaxRounds: 4,
    rewardCoins: 110,
    firstClearBonus: 120,
    aiSkill: 0.56,
  },
  {
    id: 3,
    chapter: 1,
    name: 'BOSS·红包村霸',
    sub: '村口巨型鹅霸坐镇高塔，轰塌塔基端了它！',
    fixedMutators: [],
    seed: 9,
    biome: 'meadow',
    duckCount: 3,
    geese: [
      { name: '护院铁鹅', hp: 85, hat: 0 },
      { name: '红包村霸', hp: 180, hat: 3, scale: 1.48, isBoss: true },
      { name: '哈气副官', hp: 85, hat: 2 },
    ],
    unlockedWeapons: ['bazooka', 'grenade', 'banana', 'shotgun', 'bat'],
    extraBarrels: 5,
    star3MaxRounds: 5,
    rewardCoins: 160,
    firstClearBonus: 200,
    aiSkill: 0.64,
  },
  {
    id: 4,
    chapter: 2,
    name: '妖风回旋坞',
    sub: '固定机制【妖风回旋】：借狂风拐弯绕过钢梁爆头！',
    fixedMutators: ['boomerang'],
    seed: 202,
    biome: 'rust',
    duckCount: 3,
    geese: [
      { name: '焊工灰鹅', hp: 95, hat: 1 },
      { name: '扳手恶鹅', hp: 95, hat: 0 },
      { name: '躲墙老鹅', hp: 100, hat: 2 },
    ],
    unlockedWeapons: ['bazooka', 'grenade', 'banana', 'shotgun', 'bat'],
    extraBarrels: 4,
    star3MaxRounds: 5,
    rewardCoins: 150,
    firstClearBonus: 160,
    aiSkill: 0.68,
  },
  {
    id: 5,
    chapter: 2,
    name: '遍地黄金蛋',
    sub: '固定机制【屁滚金蛋】+ 解锁喷火背囊飞越船坞！',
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
    unlockedWeapons: ['bazooka', 'grenade', 'banana', 'shotgun', 'bat', 'jetpack'],
    extraBarrels: 4,
    star3MaxRounds: 5,
    rewardCoins: 175,
    firstClearBonus: 180,
    aiSkill: 0.72,
  },
  {
    id: 6,
    chapter: 2,
    name: 'BOSS·灰面狮爷',
    sub: '解锁空投雨与大雷管！正面轰翻重装狮头鹅教父',
    fixedMutators: [],
    seed: 14,
    biome: 'rust',
    duckCount: 4,
    geese: [
      { name: '钢盔保镖', hp: 110, hat: 0 },
      { name: '灰面狮爷', hp: 240, hat: 3, scale: 1.62, isBoss: true },
      { name: '狙击长脖', hp: 105, hat: 1 },
      { name: '拧肉打手', hp: 110, hat: 2 },
    ],
    unlockedWeapons: [...WEAPON_IDS],
    extraBarrels: 5,
    star3MaxRounds: 6,
    rewardCoins: 220,
    firstClearBonus: 260,
    aiSkill: 0.76,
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
    aiSkill: 0.78,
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
    aiSkill: 0.8,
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
    aiSkill: 0.82,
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
    aiSkill: 0.86,
  },
];

export function getStageSpec(stageId: number): StageSpec {
  const idx = Math.max(0, Math.min(CAMPAIGN_STAGES.length - 1, Math.floor(stageId) - 1));
  return CAMPAIGN_STAGES[idx];
}

// ================================================================ 营地轻养成与关卡进度存档

export interface SaveData {
  coins: number;
  unlockedStage: number;
  selectedStage: number;
  stageStars: Record<number, number>;
  atkLv: number;
  hpLv: number;
}

const SAVE_KEY = 'gaga_boom_save_v1';

export function defaultSave(): SaveData {
  return {
    coins: 120,
    unlockedStage: 1,
    selectedStage: 1,
    stageStars: {},
    atkLv: 1,
    hpLv: 1,
  };
}

export function loadSave(): SaveData {
  const def = defaultSave();
  try {
    const raw = globalThis.localStorage?.getItem(SAVE_KEY);
    if (!raw) return def;
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    return {
      coins: typeof parsed.coins === 'number' && parsed.coins >= 0 ? Math.floor(parsed.coins) : def.coins,
      unlockedStage:
        typeof parsed.unlockedStage === 'number'
          ? Math.max(1, Math.min(CAMPAIGN_STAGES.length, Math.floor(parsed.unlockedStage)))
          : 1,
      selectedStage:
        typeof parsed.selectedStage === 'number'
          ? Math.max(1, Math.min(CAMPAIGN_STAGES.length, Math.floor(parsed.selectedStage)))
          : 1,
      stageStars: parsed.stageStars && typeof parsed.stageStars === 'object' ? parsed.stageStars : {},
      atkLv: typeof parsed.atkLv === 'number' ? Math.max(1, Math.min(12, Math.floor(parsed.atkLv))) : 1,
      hpLv: typeof parsed.hpLv === 'number' ? Math.max(1, Math.min(12, Math.floor(parsed.hpLv))) : 1,
    };
  } catch {
    return def;
  }
}

export function writeSave(s: SaveData): void {
  try {
    globalThis.localStorage?.setItem(SAVE_KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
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
  const unlockedCount = Math.min(4, getStageSpec(s.unlockedStage).duckCount);
  return Math.round((100 * playerAtkMultiplier(s.atkLv) + playerDuckMaxHp(s.hpLv)) * unlockedCount * 1.25);
}
