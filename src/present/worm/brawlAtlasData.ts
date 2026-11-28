// Auto-generated from Codex CLI UI sheets (192x192 de-bled high-res icon grid + A1 exact voxel avatars)
import type { HeroId } from '../../core/worm/campaign';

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
  | 'a1_chonker';

export type BrawlBannerId = 'campaign' | 'brawl' | 'boss';

export type BrawlFxId =
  | 'wing_ribbon'
  | 'padlock'
  | 'shard'
  | 'spin_arrows'
  | 'quest_board'
  | 'loot_confetti';

export type BrawlBackdropId = 'hangar' | 'sunburst';

const S = 192;
const cell = (col: number, row: number): [number, number, number, number] => [col * S, row * S, S, S];

export const BRAWL_ICONS: Record<BrawlIconId, [number, number, number, number]> = {
  trophy: cell(0, 0),
  coin: cell(1, 0),
  gem: cell(2, 0),
  book: cell(3, 0),
  hero_tab: cell(4, 0),
  pass_ticket: cell(5, 0),
  star_chest: cell(0, 1),
  energy_cards: cell(1, 1),
  w_bazooka: cell(2, 1),
  w_grenade: cell(3, 1),
  w_banana: cell(4, 1),
  w_shotgun: cell(5, 1),
  w_jetpack: cell(0, 2),
  w_dynamite: cell(1, 2),
  w_bat: cell(2, 2),
  w_airstrike: cell(3, 2),
  crest_duck: cell(4, 2),
  crest_goose: cell(5, 2),
  star: cell(0, 3),
  wing_star: cell(1, 3),
  dice: cell(2, 3),
  swords: cell(3, 3),
  binoculars: cell(4, 3),
  crown: cell(5, 3),
  a1_commander: cell(0, 4),
  a1_chonker: cell(1, 4),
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

export const BRAWL_FX: Record<BrawlFxId, [number, number, number, number]> = {
  wing_ribbon: [0, 0, 240, 180],
  padlock: [240, 0, 240, 180],
  shard: [480, 0, 240, 180],
  spin_arrows: [0, 180, 240, 180],
  quest_board: [240, 180, 240, 180],
  loot_confetti: [480, 180, 240, 180],
};

export const BRAWL_BACKDROPS: Record<BrawlBackdropId, [number, number, number, number]> = {
  hangar: [0, 0, 512, 384],
  sunburst: [512, 0, 512, 384],
};
