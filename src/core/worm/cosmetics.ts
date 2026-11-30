// 《嘎嘎乱炸》纯外观个性装扮目录（嘲讽表情 / 3D 动作 / 阵亡墓碑）与 Supercell 标准 4 击星徽箱概率规范
// 零 Three.js / 零 DOM 依赖，前后端与微信小游戏共用，100% 无数值加成（公平竞技 + 微信个人主体合规）。
import { Rng } from './rng';

export type CosmeticRarity = 'rare' | 'super_rare' | 'epic' | 'mythic' | 'legendary';

export type EmoteId =
  | 'laugh'
  | 'taunt'
  | 'question'
  | 'sweat'
  | 'yawn'
  | 'bye'
  | 'salute'
  | 'dizzy';

export type EmoteAnimKind =
  | 'laugh'
  | 'butt_wiggle'
  | 'tilt_head'
  | 'panic_shake'
  | 'yawn'
  | 'wave_bye'
  | 'salute'
  | 'dizzy';

export type GraveId = 'classic' | 'salted_fish' | 'gold_toilet' | 'crown_duck';

export type BrawlEmoteIconId =
  | 'em_laugh'
  | 'em_taunt'
  | 'em_question'
  | 'em_yawn'
  | 'em_sweat'
  | 'em_bye'
  | 'em_salute'
  | 'em_dizzy'
  | 'grave_fish'
  | 'grave_toilet'
  | 'ad_video'
  | 'starr_chest';

export interface EmoteSpec {
  id: EmoteId;
  name: string;
  bubbleText: string;
  icon: BrawlEmoteIconId;
  anim: EmoteAnimKind;
  rarity: CosmeticRarity;
  freeDefault: boolean;
  /** 看激励视频直接永久解锁所需次数（0 表示非广告直领） */
  adUnlockNeed: number;
  /** 可用金币直接兑换价格（0 表示仅星徽箱/广告） */
  coinCost: number;
  unlockHint: string;
  voicePitch: number;
}

export interface GraveSpec {
  id: GraveId;
  name: string;
  desc: string;
  rarity: CosmeticRarity;
  freeDefault: boolean;
  adUnlockNeed: number;
  coinCost: number;
  unlockHint: string;
  /** 优先使用图集图标；classic / crown_duck 用矢量或星冠图标 */
  emoteIcon?: BrawlEmoteIconId;
}

export interface StarrTierSpec {
  id: CosmeticRarity;
  label: string;
  shortLabel: string;
  /** Supercell 官方 Brawl Stars Starr Drop 透明掉率（总和 100%） */
  probPct: number;
  colorHex: string;
  topHex: string;
  botHex: string;
  lipHex: string;
  colorNum: number;
  coinMin: number;
  coinMax: number;
  poolDesc: string;
}

export const STARR_TIER_ORDER: CosmeticRarity[] = [
  'rare',
  'super_rare',
  'epic',
  'mythic',
  'legendary',
];

export const STARR_TIERS: Record<CosmeticRarity, StarrTierSpec> = {
  rare: {
    id: 'rare',
    label: '稀有星徽',
    shortLabel: '稀有',
    probPct: 50,
    colorHex: '#3ef07a',
    topHex: '#46f07e',
    botHex: '#18a64a',
    lipHex: '#0d6e2f',
    colorNum: 0x30df6d,
    coinMin: 40,
    coinMax: 65,
    poolDesc: '金币 40~65 或基础装扮',
  },
  super_rare: {
    id: 'super_rare',
    label: '超稀有星徽',
    shortLabel: '超稀有',
    probPct: 28,
    colorHex: '#42b6ff',
    topHex: '#48c3ff',
    botHex: '#1674e8',
    lipHex: '#0c4ca3',
    colorNum: 0x2c9bff,
    coinMin: 75,
    coinMax: 110,
    poolDesc: '金币 75~110 / 超稀有表情或外观',
  },
  epic: {
    id: 'epic',
    label: '史诗星徽',
    shortLabel: '史诗',
    probPct: 15,
    colorHex: '#d470ff',
    topHex: '#db7cff',
    botHex: '#8d2ce6',
    lipHex: '#59169e',
    colorNum: 0xb84dff,
    coinMin: 130,
    coinMax: 180,
    poolDesc: '史诗嘲讽表情 / 黄金咸鱼墓碑 / 鸭鹅外观',
  },
  mythic: {
    id: 'mythic',
    label: '神话星徽',
    shortLabel: '神话',
    probPct: 5,
    colorHex: '#ff526b',
    topHex: '#ff647a',
    botHex: '#d61d3e',
    lipHex: '#8f0f26',
    colorNum: 0xff3b58,
    coinMin: 220,
    coinMax: 300,
    poolDesc: '神话烤鸭晕星表情 / 黄金马桶墓碑 / 史诗外观',
  },
  legendary: {
    id: 'legendary',
    label: '传奇星徽',
    shortLabel: '传奇',
    probPct: 2,
    colorHex: '#ffd83d',
    topHex: '#ffe84d',
    botHex: '#f5920a',
    lipHex: '#a85902',
    colorNum: 0xffb81c,
    coinMin: 360,
    coinMax: 500,
    poolDesc: '传奇狮王外观 / 鸭皇冠座墓碑 / 稀有嘲讽全池',
  },
};

export const EMOTE_IDS: EmoteId[] = [
  'laugh',
  'taunt',
  'question',
  'sweat',
  'yawn',
  'bye',
  'salute',
  'dizzy',
];

export const EMOTE_SPECS: Record<EmoteId, EmoteSpec> = {
  laugh: {
    id: 'laugh',
    name: '墨镜狂笑',
    bubbleText: '嘎嘎!',
    icon: 'em_laugh',
    anim: 'laugh',
    rarity: 'rare',
    freeDefault: true,
    adUnlockNeed: 0,
    coinCost: 0,
    unlockHint: '免费自带',
    voicePitch: 1.18,
  },
  taunt: {
    id: 'taunt',
    name: '欠揍挑衅',
    bubbleText: '来打我呀',
    icon: 'em_taunt',
    anim: 'butt_wiggle',
    rarity: 'rare',
    freeDefault: true,
    adUnlockNeed: 0,
    coinCost: 0,
    unlockHint: '免费自带',
    voicePitch: 1.32,
  },
  question: {
    id: 'question',
    name: '灵魂问号',
    bubbleText: '就这?',
    icon: 'em_question',
    anim: 'tilt_head',
    rarity: 'rare',
    freeDefault: true,
    adUnlockNeed: 0,
    coinCost: 0,
    unlockHint: '免费自带',
    voicePitch: 0.94,
  },
  sweat: {
    id: 'sweat',
    name: '抱头求饶',
    bubbleText: '别炸我!',
    icon: 'em_sweat',
    anim: 'panic_shake',
    rarity: 'rare',
    freeDefault: true,
    adUnlockNeed: 0,
    coinCost: 0,
    unlockHint: '免费自带',
    voicePitch: 1.45,
  },
  yawn: {
    id: 'yawn',
    name: '闹钟催促',
    bubbleText: '算好了没',
    icon: 'em_yawn',
    anim: 'yawn',
    rarity: 'super_rare',
    freeDefault: false,
    adUnlockNeed: 2,
    coinCost: 220,
    unlockHint: '看广告 2 次或星徽箱',
    voicePitch: 0.78,
  },
  bye: {
    id: 'bye',
    name: '落海送别',
    bubbleText: '走你~',
    icon: 'em_bye',
    anim: 'wave_bye',
    rarity: 'epic',
    freeDefault: false,
    adUnlockNeed: 2,
    coinCost: 320,
    unlockHint: '看广告 2 次或星徽箱',
    voicePitch: 1.26,
  },
  salute: {
    id: 'salute',
    name: '军盔敬礼',
    bubbleText: '承让!',
    icon: 'em_salute',
    anim: 'salute',
    rarity: 'epic',
    freeDefault: false,
    adUnlockNeed: 2,
    coinCost: 320,
    unlockHint: '看广告 2 次或星徽箱',
    voicePitch: 1.0,
  },
  dizzy: {
    id: 'dizzy',
    name: '烤鸭晕星',
    bubbleText: '手滑了',
    icon: 'em_dizzy',
    anim: 'dizzy',
    rarity: 'mythic',
    freeDefault: false,
    adUnlockNeed: 3,
    coinCost: 480,
    unlockHint: '看广告 3 次或星徽箱',
    voicePitch: 0.85,
  },
};

export const DEFAULT_EQUIPPED_EMOTES: [EmoteId, EmoteId, EmoteId, EmoteId] = [
  'laugh',
  'taunt',
  'question',
  'sweat',
];

export const GRAVE_IDS: GraveId[] = ['classic', 'salted_fish', 'gold_toilet', 'crown_duck'];

export const GRAVE_SPECS: Record<GraveId, GraveSpec> = {
  classic: {
    id: 'classic',
    name: '经典石碑',
    desc: '经典炮手阵亡石碑，朴素耐炸',
    rarity: 'rare',
    freeDefault: true,
    adUnlockNeed: 0,
    coinCost: 0,
    unlockHint: '免费自带',
  },
  salted_fish: {
    id: 'salted_fish',
    name: '黄金咸鱼碑',
    desc: '阵亡化作一条闪亮咸鱼，躺平也体面',
    rarity: 'epic',
    freeDefault: false,
    adUnlockNeed: 2,
    coinCost: 320,
    unlockHint: '看广告 2 次或星徽箱',
    emoteIcon: 'grave_fish',
  },
  gold_toilet: {
    id: 'gold_toilet',
    name: '黄金马桶碑',
    desc: '丝绒红垫纯金王座，嘲讽值拉满',
    rarity: 'mythic',
    freeDefault: false,
    adUnlockNeed: 3,
    coinCost: 480,
    unlockHint: '看广告 3 次或星徽箱',
    emoteIcon: 'grave_toilet',
  },
  crown_duck: {
    id: 'crown_duck',
    name: '鸭皇冠座碑',
    desc: '传奇金冠纪念碑，倒下也是全场焦点',
    rarity: 'legendary',
    freeDefault: false,
    adUnlockNeed: 0,
    coinCost: 680,
    unlockHint: '星徽箱或 680 金币解锁',
  },
};

export interface StarrTapStep {
  tapIndex: number; // 1..4
  tierAfter: CosmeticRarity;
  upgraded: boolean;
}

export interface StarrChestPlan {
  finalTier: CosmeticRarity;
  /** 4 次蓄能点击中每一次点击后的品阶与是否触发“升阶爆闪” */
  steps: [StarrTapStep, StarrTapStep, StarrTapStep, StarrTapStep];
}

/** 按 Supercell 官方 Starr Drop 掉率（50/28/15/5/2）预掷终阶，并规划 4 次点击的升阶/胀大节奏 */
export function rollStarrChestPlan(
  forcedTier?: CosmeticRarity,
  seedVal?: number,
): StarrChestPlan {
  const rng = new Rng((seedVal ?? Math.floor(Math.random() * 0x7fffffff)) ^ 0x9e3779b9);
  const r = rng.next() * 100;
  const finalTier: CosmeticRarity =
    forcedTier ??
    (r < 2 ? 'legendary' : r < 7 ? 'mythic' : r < 22 ? 'epic' : r < 50 ? 'super_rare' : 'rare');

  const targetIdx = STARR_TIER_ORDER.indexOf(finalTier); // 0..4
  // 从 4 次点击里随机选出 targetIdx 次作为升阶瞬间（传奇刚好 4 击连跳 4 阶！）
  const slots = [0, 1, 2, 3];
  for (let i = slots.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    const tmp = slots[i];
    slots[i] = slots[j];
    slots[j] = tmp;
  }
  const upgradeAt = new Set(slots.slice(0, targetIdx));
  let cur = 0;
  const steps: StarrTapStep[] = [];
  for (let i = 0; i < 4; i++) {
    const upgraded = upgradeAt.has(i);
    if (upgraded && cur < targetIdx) cur++;
    steps.push({
      tapIndex: i + 1,
      tierAfter: STARR_TIER_ORDER[cur],
      upgraded,
    });
  }
  return {
    finalTier,
    steps: steps as [StarrTapStep, StarrTapStep, StarrTapStep, StarrTapStep],
  };
}
