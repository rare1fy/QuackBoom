// 《嘎嘎乱炸 · QuackBoom!》v3.0 天梯排位段位体系、吃鸡 2 件备战、每日轮换池与 6 大海岛奇观机关规格表
// 零 Three.js / 零 DOM 依赖，客户端（Web/微信小游戏）与 Node.js 权威联机服 100% 共享。
import type { BiomeId, MutatorId, PlayRule, WeaponId } from './data';
import { getMapSpec, type MapId } from './maps';
import { Rng } from './rng';

// ================================================================ 1. 7 大天梯排位段位体系（独立 RP，与生涯星级完全解耦）

export type RankTierId =
  | 'bronze'
  | 'silver'
  | 'gold'
  | 'platinum'
  | 'diamond'
  | 'master'
  | 'legend';

export interface RankTierSpec {
  id: RankTierId;
  order: number;
  name: string;
  shortName: string;
  minRp: number;
  /** 下一大段起始分（传说为 null） */
  nextMinRp: number | null;
  winBase: number;
  lossBase: number;
  /** 是否允许掉回上一大段（青铜/白银永不跌出当前大段底线） */
  hasHardFloor: boolean;
  /** 首次濒临掉大段时是否触发免费段位守护盾（黄金/铂金） */
  freeDropShield: boolean;
  /** 是否允许排位败局看广告保分（大师/传说严禁，守住竞技公信力） */
  allowAdShield: boolean;
  /** 是否允许低段连败怜悯护航（钻石及以上禁用） */
  allowPityMatch: boolean;
  /** 排位单回合思考秒数（钻石及以上提速至 18s） */
  turnSec: 18 | 20;
  colorHex: string;
  accentHex: string;
  colorNum: number;
}

export const RANK_TIER_ORDER: readonly RankTierId[] = [
  'bronze',
  'silver',
  'gold',
  'platinum',
  'diamond',
  'master',
  'legend',
];

export const RANK_TIERS: Record<RankTierId, RankTierSpec> = {
  bronze: {
    id: 'bronze',
    order: 0,
    name: '青铜肥鸭',
    shortName: '青铜',
    minRp: 0,
    nextMinRp: 300,
    winBase: 35,
    lossBase: 0,
    hasHardFloor: true,
    freeDropShield: false,
    allowAdShield: true,
    allowPityMatch: true,
    turnSec: 20,
    colorHex: '#d98c4a',
    accentHex: '#ffd1a3',
    colorNum: 0xd98c4a,
  },
  silver: {
    id: 'silver',
    order: 1,
    name: '白银呆鹅',
    shortName: '白银',
    minRp: 300,
    nextMinRp: 700,
    winBase: 32,
    lossBase: 12,
    hasHardFloor: true,
    freeDropShield: false,
    allowAdShield: true,
    allowPityMatch: true,
    turnSec: 20,
    colorHex: '#9fc4dc',
    accentHex: '#e4f4ff',
    colorNum: 0x9fc4dc,
  },
  gold: {
    id: 'gold',
    order: 2,
    name: '黄金炮手',
    shortName: '黄金',
    minRp: 700,
    nextMinRp: 1200,
    winBase: 28,
    lossBase: 18,
    hasHardFloor: false,
    freeDropShield: true,
    allowAdShield: true,
    allowPityMatch: true,
    turnSec: 20,
    colorHex: '#ffbe2e',
    accentHex: '#fff08c',
    colorNum: 0xffbe2e,
  },
  platinum: {
    id: 'platinum',
    order: 3,
    name: '铂金礁主',
    shortName: '铂金',
    minRp: 1200,
    nextMinRp: 1800,
    winBase: 25,
    lossBase: 22,
    hasHardFloor: false,
    freeDropShield: true,
    allowAdShield: true,
    allowPityMatch: false,
    turnSec: 20,
    colorHex: '#3ce3c8',
    accentHex: '#b2fff0',
    colorNum: 0x3ce3c8,
  },
  diamond: {
    id: 'diamond',
    order: 4,
    name: '钻石轰炸王',
    shortName: '钻石',
    minRp: 1800,
    nextMinRp: 2500,
    winBase: 24,
    lossBase: 24,
    hasHardFloor: false,
    freeDropShield: false,
    allowAdShield: true,
    allowPityMatch: false,
    turnSec: 18,
    colorHex: '#5ca9ff',
    accentHex: '#c6e5ff',
    colorNum: 0x5ca9ff,
  },
  master: {
    id: 'master',
    order: 5,
    name: '大师鹅皇',
    shortName: '大师',
    minRp: 2500,
    nextMinRp: 3300,
    winBase: 22,
    lossBase: 25,
    hasHardFloor: false,
    freeDropShield: false,
    allowAdShield: false,
    allowPityMatch: false,
    turnSec: 18,
    colorHex: '#c462ff',
    accentHex: '#f0c4ff',
    colorNum: 0xc462ff,
  },
  legend: {
    id: 'legend',
    order: 6,
    name: '传说嘎神',
    shortName: '传说',
    minRp: 3300,
    nextMinRp: null,
    winBase: 22,
    lossBase: 22,
    hasHardFloor: false,
    freeDropShield: false,
    allowAdShield: false,
    allowPityMatch: false,
    turnSec: 18,
    colorHex: '#ff5268',
    accentHex: '#ffe36e',
    colorNum: 0xff5268,
  },
};

export interface RankInfo {
  rp: number;
  tier: RankTierSpec;
  /** 小阶：3=III, 2=II, 1=I；传说段为 0（巅峰积分） */
  subDiv: 0 | 1 | 2 | 3;
  subLabel: string;
  fullLabel: string;
  /** 当前大段进度 0..1 */
  tierProgress: number;
  rpToNextTier: number;
}

const SUB_ROMAN: Record<number, string> = { 3: 'III', 2: 'II', 1: 'I', 0: '' };

export function getRankInfo(rawRp: number): RankInfo {
  const rp = Math.max(0, Math.floor(Number.isFinite(rawRp) ? rawRp : 0));
  let tier = RANK_TIERS.bronze;
  for (const id of RANK_TIER_ORDER) {
    if (rp >= RANK_TIERS[id].minRp) tier = RANK_TIERS[id];
  }
  if (tier.nextMinRp === null) {
    return {
      rp,
      tier,
      subDiv: 0,
      subLabel: `${rp}分`,
      fullLabel: `${tier.name} · ${rp}`,
      tierProgress: 1,
      rpToNextTier: 0,
    };
  }
  const span = tier.nextMinRp - tier.minRp;
  const offset = rp - tier.minRp;
  const ratio = Math.max(0, Math.min(1, offset / Math.max(1, span)));
  const subDiv: 1 | 2 | 3 = ratio >= 2 / 3 ? 1 : ratio >= 1 / 3 ? 2 : 3;
  const roman = SUB_ROMAN[subDiv];
  return {
    rp,
    tier,
    subDiv,
    subLabel: roman,
    fullLabel: `${tier.name} ${roman}`,
    tierProgress: ratio,
    rpToNextTier: Math.max(0, tier.nextMinRp - rp),
  };
}

export function isAdShieldAllowedForRp(rp: number): boolean {
  return getRankInfo(rp).tier.allowAdShield;
}

export interface RankedSettleInput {
  rp: number;
  oppRp: number;
  outcome: 'win' | 'loss' | 'draw';
  streakBefore: number;
  shieldUsedTiers?: Record<string, boolean>;
  /** 败方表现分参数（用于勇敢减损，最高减免 40%） */
  myDamage?: number;
  oppDamage?: number;
  myKills?: number;
  gadgetsTriggered?: number;
  roundsPlayed?: number;
}

export interface RankedSettleResult {
  rpBefore: number;
  rpAfter: number;
  rpDelta: number;
  tierBefore: RankTierId;
  tierAfter: RankTierId;
  promoted: boolean;
  demoted: boolean;
  streakAfter: number;
  streakBonus: number;
  braveSaved: number;
  braveReasons: string[];
  shieldTriggered: boolean;
  shieldConsumedTier?: RankTierId;
}

/** 排位分权威结算：胜负基础分 + 连胜火焰 + 跨段修正 + 败方勇敢减损 + 大段保底/首降守护盾 */
export function calcRankedDelta(inp: RankedSettleInput): RankedSettleResult {
  const rpBefore = Math.max(0, Math.floor(inp.rp));
  const oppRp = Math.max(0, Math.floor(inp.oppRp));
  const beforeInfo = getRankInfo(rpBefore);
  const tier = beforeInfo.tier;
  const shieldMap = inp.shieldUsedTiers ?? {};

  if (inp.outcome === 'draw') {
    const drawBonus = tier.order <= 1 ? 6 : 2;
    const rpAfter = rpBefore + drawBonus;
    const afterInfo = getRankInfo(rpAfter);
    return {
      rpBefore,
      rpAfter,
      rpDelta: drawBonus,
      tierBefore: tier.id,
      tierAfter: afterInfo.tier.id,
      promoted: afterInfo.tier.order > tier.order,
      demoted: false,
      streakAfter: inp.streakBefore,
      streakBonus: 0,
      braveSaved: 0,
      braveReasons: ['激战平局 · 双方保分'],
      shieldTriggered: false,
    };
  }

  // 跨段位分差修正（以下克上多加、遇强少扣）
  const diff = oppRp - rpBefore;
  const diffAdjust = Math.max(-6, Math.min(8, Math.round(diff / 120)));

  if (inp.outcome === 'win') {
    const streakAfter = Math.max(0, Math.floor(inp.streakBefore)) + 1;
    let streakBonus = 0;
    if (streakAfter >= 3) {
      const rawBonus = Math.min(18, (streakAfter - 1) * 5);
      streakBonus = tier.order >= RANK_TIERS.diamond.order ? Math.min(6, rawBonus) : rawBonus;
    }
    const base =
      tier.id === 'legend'
        ? Math.max(15, Math.min(30, Math.round(22 + diff / 90)))
        : Math.max(15, tier.winBase + Math.max(-4, diffAdjust));
    const rpDelta = base + streakBonus;
    const rpAfter = rpBefore + rpDelta;
    const afterInfo = getRankInfo(rpAfter);
    return {
      rpBefore,
      rpAfter,
      rpDelta,
      tierBefore: tier.id,
      tierAfter: afterInfo.tier.id,
      promoted: afterInfo.tier.order > tier.order,
      demoted: false,
      streakAfter,
      streakBonus,
      braveSaved: 0,
      braveReasons: [],
      shieldTriggered: false,
    };
  }

  // ---- 败局结算 ----
  const rawLossBase =
    tier.id === 'legend'
      ? Math.max(15, Math.min(30, Math.round(22 - diff / 90)))
      : tier.lossBase;

  if (rawLossBase <= 0) {
    return {
      rpBefore,
      rpAfter: rpBefore,
      rpDelta: 0,
      tierBefore: tier.id,
      tierAfter: tier.id,
      promoted: false,
      demoted: false,
      streakAfter: 0,
      streakBonus: 0,
      braveSaved: 0,
      braveReasons: ['青铜新手保护 · 0 扣分'],
      shieldTriggered: false,
    };
  }

  // 跨段遇强减扣
  let loss = Math.max(6, rawLossBase - Math.max(0, Math.round(diff / 150)));

  // 败方表现勇敢减损（最高减免 40%）
  let discount = 0;
  const braveReasons: string[] = [];
  if ((inp.myDamage ?? 0) >= Math.max(85, (inp.oppDamage ?? 0) * 0.85)) {
    discount += 0.15;
    braveReasons.push('高伤压制 -15%');
  }
  if ((inp.myKills ?? 0) >= 1 || (inp.gadgetsTriggered ?? 0) >= 1) {
    discount += 0.15;
    braveReasons.push((inp.gadgetsTriggered ?? 0) >= 1 ? '奇观反击 -15%' : '英勇击杀 -15%');
  }
  if ((inp.roundsPlayed ?? 0) >= 5) {
    discount += 0.1;
    braveReasons.push('鏖战狂暴 -10%');
  }
  discount = Math.min(0.4, discount);
  const braveSaved = Math.round(loss * discount);
  loss = Math.max(4, loss - braveSaved);

  let rpAfter = Math.max(0, rpBefore - loss);
  let shieldTriggered = false;
  let shieldConsumedTier: RankTierId | undefined;

  // 白银等硬底线大段不跌出本大段
  if (tier.hasHardFloor && rpAfter < tier.minRp) {
    rpAfter = tier.minRp;
  } else if (tier.freeDropShield && rpAfter < tier.minRp && !shieldMap[tier.id]) {
    // 黄金 / 铂金首次濒临掉大段触发免费守护盾！
    rpAfter = tier.minRp;
    shieldTriggered = true;
    shieldConsumedTier = tier.id;
    braveReasons.unshift('段位免费守护盾触发');
  }

  const afterInfo = getRankInfo(rpAfter);
  return {
    rpBefore,
    rpAfter,
    rpDelta: rpAfter - rpBefore,
    tierBefore: tier.id,
    tierAfter: afterInfo.tier.id,
    promoted: false,
    demoted: afterInfo.tier.order < tier.order,
    streakAfter: 0,
    streakBonus: 0,
    braveSaved,
    braveReasons,
    shieldTriggered,
    shieldConsumedTier,
  };
}

// ================================================================ 2. 吃鸡极简 2 件套备战（1 主炮 + 1 位移辅具）与明牌拾取规格

export const LOADOUT_PRIMARY_POOL: readonly WeaponId[] = [
  'bazooka',
  'grenade',
  'shotgun',
  'bat',
];

export const LOADOUT_UTILITY_POOL: readonly WeaponId[] = [
  'rope',
  'jetpack',
  'girder',
  'parachute',
  'blowtorch',
  'drill',
];

/** 吃鸡轻装模式下，随身位移辅具的初始自带次数（走图捡蓝/紫装备还可继续补充） */
export const LOADOUT_UTILITY_AMMO: Partial<Record<WeaponId, number>> = {
  rope: 3,
  jetpack: 2,
  girder: 3,
  parachute: 3,
  blowtorch: 2,
  drill: 2,
};

/** 吃鸡轻装模式下：2 格随身装备 + 3 格明牌捡取槽 = 5 格大图标快捷栏 */
export const SCAVENGE_PICKUP_SLOTS = 3;

export function sanitizeLoadout(
  primary?: unknown,
  utility?: unknown,
): [WeaponId, WeaponId] {
  const p: WeaponId =
    typeof primary === 'string' && (LOADOUT_PRIMARY_POOL as readonly string[]).includes(primary)
      ? (primary as WeaponId)
      : 'bazooka';
  const u: WeaponId =
    typeof utility === 'string' && (LOADOUT_UTILITY_POOL as readonly string[]).includes(utility)
      ? (utility as WeaponId)
      : 'rope';
  return [p, u];
}

export type LootTier = 'blue' | 'purple' | 'gold';

export interface GroundLootSpec {
  kind: 'weapon' | 'heal';
  weapon?: WeaponId;
  healHp?: number;
  ammoGrant: number;
  tier: LootTier;
  label: string;
}

export const GROUND_LOOT_POOLS: Record<LootTier, GroundLootSpec[]> = {
  blue: [
    { kind: 'weapon', weapon: 'cluster', ammoGrant: 2, tier: 'blue', label: '破片菠萝弹' },
    { kind: 'weapon', weapon: 'petrol', ammoGrant: 2, tier: 'blue', label: '汽油燃烧瓶' },
    { kind: 'weapon', weapon: 'firepunch', ammoGrant: 2, tier: 'blue', label: '火焰升龙翅' },
    { kind: 'weapon', weapon: 'girder', ammoGrant: 2, tier: 'blue', label: '战术钢梁' },
    { kind: 'weapon', weapon: 'rope', ammoGrant: 2, tier: 'blue', label: '忍者钩绳' },
    { kind: 'weapon', weapon: 'drill', ammoGrant: 2, tier: 'blue', label: '垂直气锤钻' },
    { kind: 'heal', healHp: 35, ammoGrant: 1, tier: 'blue', label: '战地急救包' },
  ],
  purple: [
    { kind: 'weapon', weapon: 'banana', ammoGrant: 1, tier: 'purple', label: '散花香蕉弹' },
    { kind: 'weapon', weapon: 'dynamite', ammoGrant: 1, tier: 'purple', label: '嗤火大雷管' },
    { kind: 'weapon', weapon: 'sheep', ammoGrant: 1, tier: 'purple', label: '暴走自爆鸡' },
    { kind: 'weapon', weapon: 'teleport', ammoGrant: 1, tier: 'purple', label: '定点传送' },
    { kind: 'weapon', weapon: 'jetpack', ammoGrant: 1, tier: 'purple', label: '喷火小背囊' },
    { kind: 'heal', healHp: 55, ammoGrant: 1, tier: 'purple', label: '豪华急救箱' },
  ],
  gold: [
    { kind: 'weapon', weapon: 'holy', ammoGrant: 1, tier: 'gold', label: '圣光金鸭蛋' },
    { kind: 'weapon', weapon: 'airstrike', ammoGrant: 1, tier: 'gold', label: '呼啸空投雨' },
    { kind: 'weapon', weapon: 'banana', ammoGrant: 2, tier: 'gold', label: '双发香蕉弹' },
    { kind: 'weapon', weapon: 'dynamite', ammoGrant: 2, tier: 'gold', label: '双倍大雷管' },
  ],
};

export const LOOT_TIER_COLORS: Record<LootTier, { hex: string; num: number; label: string }> = {
  blue: { hex: '#4bc6ff', num: 0x3ec2ff, label: '战术蓝' },
  purple: { hex: '#d470ff', num: 0xc45cff, label: '高危紫' },
  gold: { hex: '#ffd83d', num: 0xffc624, label: '传奇金' },
};

// ================================================================ 3. 6 大低位翻盘海岛奇观机关（对接 6 大地貌！）

export type IslandGadgetKind =
  | 'freeze_sea'
  | 'meteor_altar'
  | 'airstrike_radar'
  | 'toxic_valve'
  | 'geyser'
  | 'storm_tower';

export const ISLAND_GADGET_KINDS: readonly IslandGadgetKind[] = [
  'freeze_sea',
  'meteor_altar',
  'airstrike_radar',
  'toxic_valve',
  'geyser',
  'storm_tower',
];

export interface IslandGadgetSpec {
  kind: IslandGadgetKind;
  name: string;
  shortLabel: string;
  desc: string;
  colorHex: string;
  colorNum: number;
  cooldownRounds: number;
  durationRounds: number;
  maxUses: number;
  favBiomes: BiomeId[];
}

export const GADGET_SPECS: Record<IslandGadgetKind, IslandGadgetSpec> = {
  freeze_sea: {
    kind: 'freeze_sea',
    name: '极寒冰封泵',
    shortLabel: '海面结冰',
    desc: '将全海面冻结为可站立可炸穿的厚冰层持续 2 轮，解冻后全员落水！',
    colorHex: '#68eeff',
    colorNum: 0x58e4ff,
    cooldownRounds: 3,
    durationRounds: 2,
    maxUses: 2,
    favBiomes: ['glacier'],
  },
  meteor_altar: {
    kind: 'meteor_altar',
    name: '陨石招灾祭坛',
    shortLabel: '高台陨石',
    desc: '连续 2 轮结束降下 4 颗燃烧陨石，专砸全图高处露天霸王！',
    colorHex: '#ff7040',
    colorNum: 0xff5a28,
    cooldownRounds: 3,
    durationRounds: 2,
    maxUses: 2,
    favBiomes: ['magma'],
  },
  airstrike_radar: {
    kind: 'airstrike_radar',
    name: '疯狂空袭雷达',
    shortLabel: '持续空袭',
    desc: '连续 2 轮换手自动召唤轰炸机群扫射高空露天目标！',
    colorHex: '#ffcf48',
    colorNum: 0xffb824,
    cooldownRounds: 3,
    durationRounds: 2,
    maxUses: 2,
    favBiomes: ['rust'],
  },
  toxic_valve: {
    kind: 'toxic_valve',
    name: '毒雾增压阀',
    shortLabel: '毒雾急压',
    desc: '立刻激活并将高空毒雾强制下压 4 米，把山顶老六呛下悬崖！',
    colorHex: '#7ef558',
    colorNum: 0x62e638,
    cooldownRounds: 3,
    durationRounds: 1,
    maxUses: 2,
    favBiomes: ['desert'],
  },
  geyser: {
    kind: 'geyser',
    name: '地热升空喷泉',
    shortLabel: '喷泉升空',
    desc: '开启 3 轮强热气柱：低位踩上 0 耗直飞高台，并吹偏头顶敌弹防空！',
    colorHex: '#ff9442',
    colorNum: 0xff8224,
    cooldownRounds: 3,
    durationRounds: 3,
    maxUses: 2,
    favBiomes: ['meadow', 'sakura'],
  },
  storm_tower: {
    kind: 'storm_tower',
    name: '狂风失重塔',
    shortLabel: '切变失重',
    desc: '持续 2 轮高空切变狂风 + 低重力，山顶极难瞄准、低位轻跳反杀！',
    colorHex: '#cc7eff',
    colorNum: 0xb85cff,
    cooldownRounds: 3,
    durationRounds: 2,
    maxUses: 2,
    favBiomes: ['sakura', 'meadow'],
  },
};

/** 按地图所属地貌挑选奇观机关（首座必匹配该地貌招牌机关，其余从差异化池中确定性挑选） */
export function pickMapGadgets(mapId: MapId, seed: number, count = 2): IslandGadgetKind[] {
  const biome = getMapSpec(mapId).biome;
  const rng = new Rng((seed ^ 0x4b72e19d) | 0);
  const fav = ISLAND_GADGET_KINDS.filter((k) => GADGET_SPECS[k].favBiomes.includes(biome));
  const others = ISLAND_GADGET_KINDS.filter((k) => !fav.includes(k));
  const favCopy = [...fav];
  const othCopy = [...others];
  rng.shuffle(favCopy);
  rng.shuffle(othCopy);

  const res: IslandGadgetKind[] = [];
  if (favCopy.length > 0 && count > 0) res.push(favCopy[0]);
  const pool = [...othCopy, ...favCopy.slice(1)];
  for (const k of pool) {
    if (res.length >= count) break;
    if (!res.includes(k)) res.push(k);
  }
  return res;
}

// ================================================================ 4. 每日排位 3 图轮换池 + 24h 随机娱乐轮换模式

export const RANKED_COMPACT_MAPS: readonly MapId[] = ['twin_atolls', 'glacier_peaks'];
export const RANKED_STANDARD_MAPS: readonly MapId[] = ['village_arch', 'rust_drydock', 'frost_cavern'];
export const RANKED_TALL_MAPS: readonly MapId[] = ['crane_spire', 'dune_pyramid', 'sakura_sanctuary'];
export const RANKED_MAP_POOL: readonly MapId[] = [
  ...RANKED_COMPACT_MAPS,
  ...RANKED_STANDARD_MAPS,
  ...RANKED_TALL_MAPS,
];

/** 返回 UTC+8 当前日序数（每日 0 点切换排位 3 图与每日轮换） */
export function todayDayKey(nowMs = Date.now()): number {
  return Math.floor((nowMs + 8 * 3600_000) / 86400_000);
}

/** 每日 0 点（UTC+8）确定性轮换 3 张排位图：1 紧凑 + 1 标准 + 1 高耸 */
export function getDailyRankedMaps(dayKey: number): [MapId, MapId, MapId] {
  const d = Math.abs(Math.floor(dayKey));
  const c = RANKED_COMPACT_MAPS[d % RANKED_COMPACT_MAPS.length];
  const s = RANKED_STANDARD_MAPS[d % RANKED_STANDARD_MAPS.length];
  const t = RANKED_TALL_MAPS[(d + 1) % RANKED_TALL_MAPS.length];
  return [c, s, t];
}

export type DailyRotationId =
  | 'gadget_frenzy'
  | 'roast_smash'
  | 'tri_mutator'
  | 'wego_clash'
  | 'classic_19';

export interface DailyRotationSpec {
  id: DailyRotationId;
  name: string;
  shortTag: string;
  desc: string;
  playRule: PlayRule;
  scavengeMode: boolean;
  gadgetCount: number;
  suddenRound: number;
  mutators: MutatorId[];
  /** 是否在开局额外随机抽取 3 个词条 */
  rollRandomMutators?: boolean;
  squadSize: 2 | 3;
  colorHex: string;
}

export const DAILY_ROTATIONS: readonly DailyRotationSpec[] = [
  {
    id: 'gadget_frenzy',
    name: '疯狂机关狂欢夜',
    shortTag: '4座机关·满屏反转',
    desc: '同图刷 4 座奇观机关且冷却减半！冰封海面、陨石雨与空袭齐发！',
    playRule: 'classic',
    scavengeMode: true,
    gadgetCount: 4,
    suddenRound: 2,
    mutators: [],
    squadSize: 2,
    colorHex: '#68eeff',
  },
  {
    id: 'roast_smash',
    name: '外焦里嫩大乱斗',
    shortTag: '越炸越飞·全员送海',
    desc: '不拼血条只攒焦香度%，一棒子把对手抽飞跨海！',
    playRule: 'smash',
    scavengeMode: true,
    gadgetCount: 2,
    suddenRound: 2,
    mutators: ['roast'],
    squadSize: 2,
    colorHex: '#ff8c28',
  },
  {
    id: 'tri_mutator',
    name: '三词条战术翻牌',
    shortTag: '3奇葩词条·爆笑整活',
    desc: '开局随机叠加 3 个奇葩词条，每局都是意想不到的神仙戏码！',
    playRule: 'classic',
    scavengeMode: true,
    gadgetCount: 2,
    suddenRound: 3,
    mutators: [],
    rollRandomMutators: true,
    squadSize: 2,
    colorHex: '#d470ff',
  },
  {
    id: 'wego_clash',
    name: '同频齐射对决',
    shortTag: '双盲蓄力·半空殉爆',
    desc: '双方同时走位瞄准、同帧开火，炮弹半空相撞引爆心理猜拳！',
    playRule: 'wego',
    scavengeMode: true,
    gadgetCount: 2,
    suddenRound: 2,
    mutators: ['wego'],
    squadSize: 2,
    colorHex: '#ff5268',
  },
  {
    id: 'classic_19',
    name: '经典19武全军火',
    shortTag: '全武器全开·怀旧百战',
    desc: '致敬经典百战天虫：19 件精锐军火开局全开，3v3 火力全开！',
    playRule: 'classic',
    scavengeMode: false,
    gadgetCount: 2,
    suddenRound: 4,
    mutators: [],
    squadSize: 3,
    colorHex: '#ffd83d',
  },
];

export function getDailyRotationRule(dayKey: number): DailyRotationSpec {
  const d = Math.abs(Math.floor(dayKey));
  return DAILY_ROTATIONS[d % DAILY_ROTATIONS.length];
}

// ================================================================ 5. 6 档段位拟真 AI 参数配置

export interface RankedBotProfile {
  aiSkill: number;
  loadout: [WeaponId, WeaponId];
}

export function getRankedBotProfile(refRp: number, seed: number): RankedBotProfile {
  const info = getRankInfo(refRp);
  const rng = new Rng((seed ^ 0x51a9c3d7) | 0);
  const skillByOrder = [0.46, 0.56, 0.68, 0.78, 0.86, 0.92, 0.96];
  const aiSkill = skillByOrder[info.tier.order] ?? 0.72;
  const primary = LOADOUT_PRIMARY_POOL[rng.int(0, LOADOUT_PRIMARY_POOL.length - 1)];
  const utility = LOADOUT_UTILITY_POOL[rng.int(0, LOADOUT_UTILITY_POOL.length - 1)];
  return { aiSkill, loadout: [primary, utility] };
}
