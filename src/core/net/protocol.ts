// 《嘎嘎乱炸 · QuackBoom!》前后端共享 WebSocket 协议与轻量级权威状态快照定义
// 零 Three.js / 零 DOM 依赖，同时供客户端 (Web / 微信小游戏) 与 Node.js 权威服直接引用。
import type { HeroId, SquadDeployUnit } from '../worm/campaign';
import type { EmoteId, GraveId } from '../worm/cosmetics';
import type {
  BiomeId,
  BirdKind,
  MutatorId,
  PlayRule,
  WeaponId,
} from '../worm/data';
import type { MapId } from '../worm/maps';
import type {
  DailyRotationId,
  IslandGadgetKind,
  LootTier,
  RankTierId,
  RankedSettleResult,
} from '../worm/ranked';
import type { Phase, ProjKind, TurnIntent, WormEv } from '../worm/sim';

export const PROTOCOL_VER = 1;

export type OnlineQueueMode = 'ranked' | 'rotate';
export type OnlineRoomRule = 'classic' | 'brawl' | 'wego';
export type OnlineBiomeChoice = 'random' | BiomeId;
export type OnlineMapChoice = 'random' | MapId;

export interface RoomConfig {
  biome: OnlineBiomeChoice;
  /** 可选指定 12 张手工精品地图之一（'random' 表示在 12 图轮换池中随机抽选） */
  mapId?: OnlineMapChoice;
  rule: OnlineRoomRule;
  fair: boolean;
  turnSec: 15 | 18 | 20 | 25 | 35;
  /** 是否开启吃鸡轻装模式（2 件自定义 + 明牌捡枪 + 2 轮下沉/3 轮毒雾）；关闭即传统 19 武经典百战 */
  scavengeMode?: boolean;
  /** 是否在地图中生成低位奇观反转机关 */
  enableGadgets?: boolean;
  /** 每队出战鹅鸭数（排位默认 2 王牌鸭，好友房可选 2/3/4） */
  squadSize?: 2 | 3 | 4;
}

export function defaultRoomConfig(): RoomConfig {
  return {
    biome: 'random',
    mapId: 'random',
    rule: 'classic',
    fair: true,
    turnSec: 25,
    scavengeMode: false,
    enableGadgets: false,
    squadSize: 4,
  };
}

export interface RoomSeatInfo {
  playerId: string;
  nick: string;
  captainId: HeroId;
  trophies: number;
  rp?: number;
  streak?: number;
  loadout?: [WeaponId, WeaponId];
  ready: boolean;
  isBot: boolean;
  online: boolean;
  squadHeroes: HeroId[];
}

export interface RoomStatePayload {
  code: string;
  hostId: string;
  config: RoomConfig;
  rolledMutators: MutatorId[];
  seats: [RoomSeatInfo | null, RoomSeatInfo | null];
}

export interface MatchPlayerInfo {
  playerId: string;
  nick: string;
  captainId: HeroId;
  trophies: number;
  rp?: number;
  streak?: number;
  loadout?: [WeaponId, WeaponId];
  isBot: boolean;
}

export interface MatchStartPayload {
  roomCode: string;
  isQuickMatch: boolean;
  queueMode?: 'ranked' | 'rotate' | 'friend';
  rotationId?: DailyRotationId;
  myTeam: 0 | 1;
  seed: number;
  biome: BiomeId;
  mapId?: MapId;
  microVariant?: boolean;
  playRule: PlayRule;
  mutators: MutatorId[];
  fair: boolean;
  turnSec: number;
  scavengeMode?: boolean;
  teamLoadouts?: [[WeaponId, WeaponId], [WeaponId, WeaponId]];
  suddenRound?: number;
  enableTopHazard?: boolean;
  gadgetCount?: number;
  squadSize?: number;
  aiSkill?: number;
  players: [MatchPlayerInfo, MatchPlayerInfo];
  squad0: SquadDeployUnit[];
  squad1: SquadDeployUnit[];
}

export interface CarveEntry {
  op?: 'carve' | 'girder' | 'freeze' | 'thaw';
  x: number;
  y: number;
  r: number;
  angle?: number;
  halfLen?: number;
  halfThick?: number;
  waterY?: number;
  thick?: number;
}

export interface WormSnap {
  id: number;
  team: 0 | 1;
  slot: number;
  hat: number;
  bird: BirdKind;
  name: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  aim: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  drowned: boolean;
  grounded: boolean;
  sliding: boolean;
  jetpack: boolean;
  fuel: number;
  hurtT: number;
  kills: number;
  damageDealt: number;
  smashPct: number;
  bodyScale: number;
  isBoss: boolean;
  heroId?: HeroId;
  skid?: boolean;
  drilling?: boolean;
  pneumatic?: boolean;
  parachute?: boolean;
  leapFlight?: boolean;
  rope?: { ax: number; ay: number; len: number; active: boolean };
  pendingDeath?: boolean;
  turnDmg?: number;
}

export interface ProjSnap {
  id: number;
  kind: ProjKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  fuse: number;
  maxFuse: number;
  spin: number;
  ownerId: number;
  team?: 0 | 1;
  dir?: 1 | -1;
}

export interface BarrelSnap {
  id: number;
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  hp: number;
  alive: boolean;
}

export interface MineSnap {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  triggered: boolean;
  fuse: number;
  dud: boolean;
  alive: boolean;
}

export interface CrateSnap {
  id: number;
  kind: 'heal' | 'ammo';
  weapon?: WeaponId;
  x: number;
  y: number;
  vy: number;
  chute: boolean;
  alive: boolean;
}

export interface GraveSnap {
  x: number;
  y: number;
  team: 0 | 1;
  hat: number;
  graveId?: GraveId;
}

export interface FireSnap {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
}

export interface GroundLootSnap {
  id: number;
  kind: 'weapon' | 'heal';
  weapon?: WeaponId;
  healHp?: number;
  ammoGrant: number;
  tier: LootTier;
  x: number;
  y: number;
  vx: number;
  vy: number;
  alive: boolean;
}

export interface IslandGadgetSnap {
  id: number;
  kind: IslandGadgetKind;
  x: number;
  y: number;
  cooldown: number;
  activeRounds: number;
  usesLeft: number;
  lastTeam: -1 | 0 | 1;
}

export interface SimSnapshot {
  phase: Phase;
  activeId: number;
  activeTeam: 0 | 1;
  weapon: WeaponId;
  grenadeFuse: number;
  strikeDir: 1 | -1;
  targetX: number;
  targetY?: number;
  girderAngleIdx?: number;
  girderLong?: boolean;
  /** 蓄力进度（对非当前行动方自动置 0 防窥屏） */
  charge: number;
  charging: boolean;
  shotsLeft: number;
  turnTimer: number;
  retreatMax: number;
  round: number;
  totalTurns: number;
  wind: number;
  waterY: number;
  waterTargetY: number;
  ceilingHazardY?: number;
  iceRoundsLeft?: number;
  stormRoundsLeft?: number;
  teamLoadouts?: [[WeaponId, WeaponId], [WeaponId, WeaponId]];
  teamPickupSlots?: [WeaponId[], WeaponId[]];
  gadgetsTriggeredByTeam?: [number, number];
  winner: -1 | 0 | 1 | 2;
  matchTime: number;
  rouletteWeapon: WeaponId;
  wegoArmed: boolean;
  ammo: [Record<WeaponId, number>, Record<WeaponId, number>];
  worms: WormSnap[];
  projs: ProjSnap[];
  fires?: FireSnap[];
  barrels: BarrelSnap[];
  mines: MineSnap[];
  crates: CrateSnap[];
  groundLoots?: GroundLootSnap[];
  gadgets?: IslandGadgetSnap[];
  graves: GraveSnap[];
}

export interface LeaderboardEntry {
  rank: number;
  playerId: string;
  nick: string;
  captainId: HeroId;
  rp: number;
  peakRp: number;
  wins: number;
  games: number;
  streak: number;
}

export interface RankedProfileSync {
  rp: number;
  peakRp: number;
  wins: number;
  games: number;
  streak: number;
  maxStreak: number;
  shieldUsedTiers: Partial<Record<RankTierId, boolean>>;
}

// ================================================================ 客户端 -> 服务端消息

export type ClientMsg =
  | {
      t: 'hello';
      ver: number;
      playerId?: string;
      token?: string;
      nick: string;
      captainId: HeroId;
      trophies: number;
      rp?: number;
      streak?: number;
      loadout?: [WeaponId, WeaponId];
      squadFair: SquadDeployUnit[];
      squadRaw: SquadDeployUnit[];
    }
  | { t: 'ping'; cTime: number }
  | {
      t: 'sync_profile';
      nick: string;
      captainId: HeroId;
      trophies: number;
      rp?: number;
      streak?: number;
      loadout?: [WeaponId, WeaponId];
      squadFair: SquadDeployUnit[];
      squadRaw: SquadDeployUnit[];
    }
  | { t: 'queue_join'; queueMode?: OnlineQueueMode; loadout?: [WeaponId, WeaponId] }
  | { t: 'queue_leave' }
  | { t: 'get_leaderboard' }
  | { t: 'room_create'; config?: Partial<RoomConfig> }
  | { t: 'room_join'; code: string }
  | { t: 'room_leave' }
  | {
      t: 'room_update';
      config?: Partial<RoomConfig>;
      ready?: boolean;
      rollMutators?: boolean;
      addBot?: boolean;
      removeBot?: boolean;
    }
  | { t: 'room_start' }
  | { t: 'turn_intent'; seq: number; intent: TurnIntent }
  | { t: 'emote'; emoteId: EmoteId; wormId?: number }
  | { t: 'match_surrender' }
  | { t: 'rematch_vote' };

// ================================================================ 服务端 -> 客户端消息

export type ServerMsg =
  | {
      t: 'welcome';
      playerId: string;
      token: string;
      onlineCount: number;
      rankedProfile?: RankedProfileSync;
    }
  | { t: 'pong'; cTime: number; sTime: number; onlineCount: number }
  | { t: 'queue_state'; status: 'searching' | 'idle'; elapsedSec: number; queueMode?: OnlineQueueMode }
  | { t: 'leaderboard'; entries: LeaderboardEntry[]; myRank?: number }
  | { t: 'room_state'; room: RoomStatePayload | null }
  | {
      t: 'room_error';
      code: 'NOT_FOUND' | 'FULL' | 'NOT_READY' | 'IN_MATCH' | 'INVALID';
      msg: string;
    }
  | { t: 'match_start'; match: MatchStartPayload; snap: SimSnapshot }
  | {
      t: 'match_sync';
      match: MatchStartPayload;
      carveLog: CarveEntry[];
      snap: SimSnapshot;
    }
  | { t: 'state_tick'; tick: number; snap: SimSnapshot; events: WormEv[] }
  | { t: 'emote'; team: 0 | 1; emoteId: EmoteId; wormId: number }
  | { t: 'peer_status'; team: 0 | 1; online: boolean; aiTakeover: boolean }
  | {
      t: 'rematch_state';
      votes: [boolean, boolean];
    }
  | {
      t: 'match_over';
      winner: -1 | 0 | 1 | 2;
      reason: 'wipe' | 'surrender' | 'disconnect';
      rankedSettle?: RankedSettleResult;
    };
