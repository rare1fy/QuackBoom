// Auto-generated from Codex CLI UI sheets (40 de-bled 180x180 icons + 640x300 3D Gaga Logo + A1 exact voxel avatars + 12 worm-22 voxel emotes/tombstones/IAA icons)
import type { HeroId } from '../../core/worm/campaign';
import type { BrawlEmoteIconId } from '../../core/worm/cosmetics';
import type { MutatorId } from '../../core/worm/data';

export type { BrawlEmoteIconId };

export type BrawlIconId =
  | 'trophy'
  | 'coin'
  | 'gem'
  | 'book'
  | 'hero_tab'
  | 'pass_ticket'
  | 'star_chest'
  | 'energy_cards'
  | 'w_bazooka'
  | 'w_grenade'
  | 'w_banana'
  | 'w_shotgun'
  | 'w_jetpack'
  | 'w_dynamite'
  | 'w_bat'
  | 'w_airstrike'
  | 'crest_duck'
  | 'crest_goose'
  | 'star'
  | 'wing_star'
  | 'dice'
  | 'swords'
  | 'binoculars'
  | 'crown'
  | 'a1_commander'
  | 'a1_chonker'
  | 'stat_heart'
  | 'stat_burst'
  | 'upg_arrow'
  | 'sound_on'
  | 'sound_off'
  | 'timer_clock'
  | 'm_twin'
  | 'm_roast'
  | 'm_swap'
  | 'm_moon'
  | 'm_boomerang'
  | 'm_egg'
  | 'm_giant'
  | 'm_skydrop';

export type BrawlBannerId = 'campaign' | 'brawl' | 'boss';

export type BrawlFxId =
  | 'wing_ribbon'
  | 'padlock'
  | 'shard'
  | 'spin_arrows'
  | 'quest_board'
  | 'loot_confetti'
  | 'logo_gaga';

export type BrawlBackdropId = 'hangar' | 'sunburst';

const S = 180;
const cell = (idx: number): [number, number, number, number] => [(idx % 8) * S, Math.floor(idx / 8) * S, S, S];

export const BRAWL_ICONS: Record<BrawlIconId, [number, number, number, number]> = {
  trophy: cell(0),
  coin: cell(1),
  gem: cell(2),
  book: cell(3),
  hero_tab: cell(4),
  pass_ticket: cell(5),
  star_chest: cell(6),
  energy_cards: cell(7),
  w_bazooka: cell(8),
  w_grenade: cell(9),
  w_banana: cell(10),
  w_shotgun: cell(11),
  w_jetpack: cell(12),
  w_dynamite: cell(13),
  w_bat: cell(14),
  w_airstrike: cell(15),
  crest_duck: cell(16),
  crest_goose: cell(17),
  star: cell(18),
  wing_star: cell(19),
  dice: cell(20),
  swords: cell(21),
  binoculars: cell(22),
  crown: cell(23),
  a1_commander: cell(24),
  a1_chonker: cell(25),
  stat_heart: cell(26),
  stat_burst: cell(27),
  upg_arrow: cell(28),
  sound_on: cell(29),
  sound_off: cell(30),
  timer_clock: cell(31),
  m_twin: cell(32),
  m_roast: cell(33),
  m_swap: cell(34),
  m_moon: cell(35),
  m_boomerang: cell(36),
  m_egg: cell(37),
  m_giant: cell(38),
  m_skydrop: cell(39),
};

export const MUTATOR_ICON_MAP: Record<MutatorId, BrawlIconId> = {
  twin: 'm_twin',
  roast: 'm_roast',
  swap: 'm_swap',
  moon: 'm_moon',
  boomerang: 'm_boomerang',
  egg: 'm_egg',
  giant: 'm_giant',
  sky_drop: 'm_skydrop',
  wego: 'swords',
  roulette: 'dice',
};

export const BRAWL_BANNERS: Record<BrawlBannerId, [number, number, number, number]> = {
  campaign: [0, 0, 280, 560],
  brawl: [280, 0, 280, 560],
  boss: [560, 0, 280, 560],
};

export const BRAWL_PORTRAITS: Record<HeroId, [number, number, number, number]> = {
  snowball: [0, 0, 240, 240],
  squeaky: [240, 0, 240, 240],
  mallard: [480, 0, 240, 240],
  chonker: [0, 240, 240, 240],
  white_boss: [240, 240, 240, 240],
  lion_king: [480, 240, 240, 240],
};

// 回合头像按实际模型取图。英雄复用原头像，普通守卫和首领使用图集下方的 180px 方格。
export const BATTLE_PORTRAITS: Partial<Record<string, HeroId | [number, number]>> = {
  'char:duck_snowball': 'snowball',
  'char:duck_squeaky': 'squeaky',
  'char:duck_mallard': 'mallard',
  'char:duck_chonker': 'chonker',
  'char:goose_white_boss': 'white_boss',
  'char:goose_lion_king': 'lion_king',
  'char:goose_enemy_0': [0, 480],
  'char:goose_enemy_1': [180, 480],
  'char:goose_enemy_2': [360, 480],
  'char:goose_enemy_3': [540, 480],
  'char:goose_boss_red': [0, 660],
  'char:goose_boss_slate': [180, 660],
  'char:goose_boss_pharaoh': [360, 660],
  'char:goose_boss_emperor': [540, 660],
};

export const BRAWL_FX: Record<BrawlFxId, [number, number, number, number]> = {
  wing_ribbon: [0, 0, 240, 180],
  padlock: [240, 0, 240, 180],
  shard: [480, 0, 240, 180],
  spin_arrows: [0, 180, 240, 180],
  quest_board: [240, 180, 240, 180],
  loot_confetti: [480, 180, 240, 180],
  logo_gaga: [0, 360, 640, 300],
};

export const BRAWL_BACKDROPS: Record<BrawlBackdropId, [number, number, number, number]> = {
  hangar: [0, 0, 512, 384],
  sunburst: [512, 0, 512, 384],
};

const emCell = (idx: number): [number, number, number, number] => [
  (idx % 4) * S,
  Math.floor(idx / 4) * S,
  S,
  S,
];

export const BRAWL_EMOTES: Record<BrawlEmoteIconId, [number, number, number, number]> = {
  em_laugh: emCell(0),
  em_taunt: emCell(1),
  em_question: emCell(2),
  em_yawn: emCell(3),
  em_sweat: emCell(4),
  em_bye: emCell(5),
  em_salute: emCell(6),
  em_dizzy: emCell(7),
  grave_fish: emCell(8),
  grave_toilet: emCell(9),
  ad_video: emCell(10),
  starr_chest: emCell(11),
};
