// 表情与墓碑只改变外观。解锁进度跟随关卡，0 表示初始可用。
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
  unlockHint: string;
  voicePitch: number;
}

export interface GraveSpec {
  id: GraveId;
  name: string;
  desc: string;
  rarity: CosmeticRarity;
  freeDefault: boolean;
  unlockHint: string;
  /** 优先使用图集图标；classic / crown_duck 用矢量或星冠图标 */
  emoteIcon?: BrawlEmoteIconId;
}

export const EMOTE_UNLOCK_STAGE: Readonly<Record<EmoteId, number>> = {
  laugh: 0, taunt: 0, question: 0, sweat: 0,
  yawn: 1, bye: 4, salute: 7, dizzy: 10,
};

export const GRAVE_UNLOCK_STAGE: Readonly<Record<GraveId, number>> = {
  classic: 0, salted_fish: 2, gold_toilet: 5, crown_duck: 12,
};

export function stageUnlockHint(stage: number): string {
  return stage === 0 ? '初始自带' : `通关第${stage}关解锁`;
}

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
    freeDefault: EMOTE_UNLOCK_STAGE.laugh === 0,
    unlockHint: stageUnlockHint(EMOTE_UNLOCK_STAGE.laugh),
    voicePitch: 1.18,
  },
  taunt: {
    id: 'taunt',
    name: '欠揍挑衅',
    bubbleText: '来打我呀',
    icon: 'em_taunt',
    anim: 'butt_wiggle',
    rarity: 'rare',
    freeDefault: EMOTE_UNLOCK_STAGE.taunt === 0,
    unlockHint: stageUnlockHint(EMOTE_UNLOCK_STAGE.taunt),
    voicePitch: 1.32,
  },
  question: {
    id: 'question',
    name: '灵魂问号',
    bubbleText: '就这?',
    icon: 'em_question',
    anim: 'tilt_head',
    rarity: 'rare',
    freeDefault: EMOTE_UNLOCK_STAGE.question === 0,
    unlockHint: stageUnlockHint(EMOTE_UNLOCK_STAGE.question),
    voicePitch: 0.94,
  },
  sweat: {
    id: 'sweat',
    name: '抱头求饶',
    bubbleText: '别炸我!',
    icon: 'em_sweat',
    anim: 'panic_shake',
    rarity: 'rare',
    freeDefault: EMOTE_UNLOCK_STAGE.sweat === 0,
    unlockHint: stageUnlockHint(EMOTE_UNLOCK_STAGE.sweat),
    voicePitch: 1.45,
  },
  yawn: {
    id: 'yawn',
    name: '闹钟催促',
    bubbleText: '算好了没',
    icon: 'em_yawn',
    anim: 'yawn',
    rarity: 'super_rare',
    freeDefault: EMOTE_UNLOCK_STAGE.yawn === 0,
    unlockHint: stageUnlockHint(EMOTE_UNLOCK_STAGE.yawn),
    voicePitch: 0.78,
  },
  bye: {
    id: 'bye',
    name: '落海送别',
    bubbleText: '走你~',
    icon: 'em_bye',
    anim: 'wave_bye',
    rarity: 'epic',
    freeDefault: EMOTE_UNLOCK_STAGE.bye === 0,
    unlockHint: stageUnlockHint(EMOTE_UNLOCK_STAGE.bye),
    voicePitch: 1.26,
  },
  salute: {
    id: 'salute',
    name: '军盔敬礼',
    bubbleText: '承让!',
    icon: 'em_salute',
    anim: 'salute',
    rarity: 'epic',
    freeDefault: EMOTE_UNLOCK_STAGE.salute === 0,
    unlockHint: stageUnlockHint(EMOTE_UNLOCK_STAGE.salute),
    voicePitch: 1.0,
  },
  dizzy: {
    id: 'dizzy',
    name: '烤鸭晕星',
    bubbleText: '手滑了',
    icon: 'em_dizzy',
    anim: 'dizzy',
    rarity: 'mythic',
    freeDefault: EMOTE_UNLOCK_STAGE.dizzy === 0,
    unlockHint: stageUnlockHint(EMOTE_UNLOCK_STAGE.dizzy),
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
    freeDefault: GRAVE_UNLOCK_STAGE.classic === 0,
    unlockHint: stageUnlockHint(GRAVE_UNLOCK_STAGE.classic),
  },
  salted_fish: {
    id: 'salted_fish',
    name: '黄金咸鱼碑',
    desc: '阵亡化作一条闪亮咸鱼，躺平也体面',
    rarity: 'epic',
    freeDefault: GRAVE_UNLOCK_STAGE.salted_fish === 0,
    unlockHint: stageUnlockHint(GRAVE_UNLOCK_STAGE.salted_fish),
    emoteIcon: 'grave_fish',
  },
  gold_toilet: {
    id: 'gold_toilet',
    name: '黄金马桶碑',
    desc: '丝绒红垫纯金王座，嘲讽值拉满',
    rarity: 'mythic',
    freeDefault: GRAVE_UNLOCK_STAGE.gold_toilet === 0,
    unlockHint: stageUnlockHint(GRAVE_UNLOCK_STAGE.gold_toilet),
    emoteIcon: 'grave_toilet',
  },
  crown_duck: {
    id: 'crown_duck',
    name: '鸭皇冠座碑',
    desc: '传奇金冠纪念碑，倒下也是全场焦点',
    rarity: 'legendary',
    freeDefault: GRAVE_UNLOCK_STAGE.crown_duck === 0,
    unlockHint: stageUnlockHint(GRAVE_UNLOCK_STAGE.crown_duck),
  },
};
