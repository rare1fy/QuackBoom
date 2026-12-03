// 《嘎嘎乱炸》回合抛射物理核心模拟：单人固定规则闯关、全岛不限距防坠崖点地走位、鹅鸭双阵营与 10 种奇葩词条
import { WormAi } from './ai';
import type { HeroId, SquadDeployUnit, StageSpec } from './campaign';
import type { GraveId } from './cosmetics';
import {
  CARD_COSTS,
  CHARGE_MIN,
  CHARGE_RATE,
  FUSE_WEAPONS,
  GIRDER_ANGLES_DEG,
  GIRDER_HALF_LEN_LONG,
  GIRDER_HALF_LEN_SHORT,
  GIRDER_HALF_THICK,
  HALF_W,
  JETPACK_DROP_WEAPONS,
  MAX_CARD_MANA,
  SIM_CFG,
  TAP_MOVE_RANGE,
  WEAPON_IDS,
  WEAPONS,
  WIND_ACCEL,
  calcLaunchSpeed,
  type BiomeId,
  type BirdKind,
  type MoveStyle,
  type MutatorId,
  type PlayRule,
  type SpeciesId,
  type WeaponId,
} from './data';
import type { SimSnapshot } from '../net/protocol';
import { CALLOUTS, DUCK_NAMES, GOOSE_NAMES, MUTATOR_TEXT, SPECIES_ROSTER } from './names';
import { getMapSpec, type MapId } from './maps';
import {
  GADGET_SPECS,
  GROUND_LOOT_POOLS,
  LOADOUT_UTILITY_AMMO,
  SCAVENGE_PICKUP_SLOTS,
  pickMapGadgets,
  sanitizeLoadout,
  type IslandGadgetKind,
  type LootTier,
} from './ranked';
import { Rng } from './rng';
import { Terrain } from './terrain';

export type Phase = 'turn' | 'retreat' | 'settle' | 'damage' | 'over';
export type Mode = 'ai' | 'hotseat' | 'bot' | 'online';

export interface SimOpts {
  species?: SpeciesId;
  moveStyle?: MoveStyle;
  playRule?: PlayRule;
  mutators?: MutatorId[];
  stage?: StageSpec;
  mapId?: MapId;
  biome?: BiomeId;
  /** 联机/乱斗开启确定性微起伏与 50% 镜像翻转，单人闯关默认 false 锁定手工精准地形 */
  microVariant?: boolean;
  atkMul?: number;
  playerMaxHp?: number;
  squad?: SquadDeployUnit[];
  squad1?: SquadDeployUnit[];
  turnSecOverride?: number;
  teamGraves?: [GraveId, GraveId];
  /** v3.0 吃鸡轻装搜刮制：开局仅带自定义 1 主炮 + 1 位移，全图刷明牌 3D 武器拾取 */
  scavengeMode?: boolean;
  teamLoadouts?: [[WeaponId, WeaponId], [WeaponId, WeaponId]];
  /** 自定义海岛下沉起始回合（排位与吃鸡默认第 2 回合开始下沉！） */
  suddenRoundOverride?: number;
  /** 第 3 回合起启用高空毒雾压顶制裁山顶老六 */
  enableTopHazard?: boolean;
  /** 地图奇观反转机关数量（标准排位 2 座，疯狂机关夜 4 座，0 为关闭） */
  gadgetCount?: number;
  /** 每队鹅鸭数量（排位默认 2 王牌鸭，经典默认 4） */
  squadSize?: number;
  /** 覆盖 AI 智商（按 6 档段位动态调节） */
  aiSkill?: number;
  isRanked?: boolean;
}

export interface Worm {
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
  /** 破韧击飞累计百分比（smash/roast 模式主导击飞倍率，同时驱动油亮脆皮烤鸭视觉层） */
  smashPct: number;
  /** 全岛不限距点地移动目标横坐标 */
  moveGoalX: number | null;
  /** 拉弓弹射跳（sling）空中免疫坠伤标记 */
  leapFlight: boolean;
  /** 体型缩放（BOSS 鹅 1.48~1.8x，或「挨打膨胀」词条动态变大） */
  bodyScale: number;
  /** 是否为守关巨型 BOSS 鹅王 */
  isBoss: boolean;
  /** 「屁滚金蛋」词条累计奔跑里程 */
  eggDistAcc: number;
  /** 小队英雄个体 ID 与被动乘区（伤害 / 爆炸范围 / 击飞力 / 受击飞抗性） */
  heroId?: HeroId;
  dmgMul?: number;
  blastMul?: number;
  knockMul?: number;
  knockResist?: number;
  /** 单键跳跃升空初段双击触发后空翻的响应时间窗（秒） */
  jumpWindowT?: number;
  /** 挨炸落地后的贴坡滑行翻滚态（驱动 W.M.D. Skid 扬尘与摩擦减速） */
  skid?: boolean;
  /** 跌落翻滚停稳后的爬起顿挫时间（秒） */
  getupT?: number;
  /** 本次击飞是否已触发过高速贴水面打水漂（限一次） */
  skimmed?: boolean;
  /** 喷火钻地枪激活剩余时长（秒）及钻进方向 */
  drillT?: number;
  drillDirX?: number;
  drillDirY?: number;
  drillCarveAcc?: number;
  /** 本回合累计承受总伤害（供 damage 结账阶段统一展示） */
  turnDmg?: number;
  /** 陆地血量归零待 settle 后在 damage 阶段执行经典自爆留墓碑 */
  pendingDeath?: boolean;
  pendingKillerId?: number;
  /** 离地宽限（土狼时间）、跳跃输入缓冲与原地反身轻点保护（秒） */
  coyoteT?: number;
  jumpBufT?: number;
  backflipBufT?: number;
  turnHoldT?: number;
  /** 忍者钩绳单摆悬挂状态 */
  rope?: { ax: number; ay: number; len: number; active: boolean };
  /** 顺风降落伞展开状态（限速缓降 + 顺风飘移 + 免摔伤） */
  parachute?: boolean;
  /** 垂直气锤钻地剩余时长（秒）及钻挖节拍 */
  pneumaticT?: number;
  pneumaticCarveAcc?: number;
  /** 地热升空喷泉热气流滑翔剩余时间 / 单次气柱滞留计时 / 离柱免疫冷却 / 蒸汽粒子限频 */
  geyserGlideT?: number;
  geyserHoldT?: number;
  geyserCdT?: number;
  geyserSteamCdT?: number;
}

export type ProjKind =
  | 'rocket'
  | 'grenade'
  | 'cluster'
  | 'clusterFrag'
  | 'banana'
  | 'miniBanana'
  | 'holy'
  | 'dynamite'
  | 'sheep'
  | 'petrol'
  | 'missile'
  | 'goldEgg'
  | 'meteor';

export interface Proj {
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
  /** 自走弹体（暴走自爆鸡）行进方向 */
  dir?: 1 | -1;
  /** 自走弹体自动跳跃节拍累计 */
  hopAcc?: number;
  /** 圣光金鸭蛋是否已停稳开启圣歌读秒 / 已播放哈利路亚 */
  settled?: boolean;
  chanted?: boolean;
  /** 发射起点（用于远距离精准狙杀高光判定） */
  startX?: number;
  startY?: number;
}

export interface FireBlob {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  ownerId: number;
  burnAcc: number;
}

export type BoomStyle =
  | 'default'
  | 'holy'
  | 'banana'
  | 'dynamite'
  | 'cluster'
  | 'petrol'
  | 'barrel'
  | 'crate'
  | 'shotgun'
  | 'sheep'
  | 'knockout';

interface PendingExplosion {
  delay: number;
  x: number;
  y: number;
  r: number;
  dmg: number;
  knock: number;
  ownerId: number;
  style: BoomStyle;
  spawnOilFire?: boolean;
}

export interface Barrel {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  alive: boolean;
}

export interface Mine {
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

export interface Crate {
  id: number;
  kind: 'heal' | 'ammo';
  weapon?: WeaponId;
  x: number;
  y: number;
  vy: number;
  chute: boolean;
  alive: boolean;
}

export interface Grave {
  x: number;
  y: number;
  team: 0 | 1;
  hat: number;
  graveId?: GraveId;
}

/** 吃鸡模式全图明牌悬浮武器/急救包（受重力与爆炸气浪冲击，炸塌脚下岩台可将其坠海销毁！） */
export interface GroundLoot {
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

/** 低位翻盘海岛奇观机关（支持走近一键免费触发 + 远程炮火/猎枪击爆隔空引爆！） */
export interface IslandGadget {
  id: number;
  kind: IslandGadgetKind;
  x: number;
  y: number;
  cooldown: number;
  activeRounds: number;
  usesLeft: number;
  lastTeam: -1 | 0 | 1;
}

export type WormEv =
  | {
      type: 'boom';
      x: number;
      y: number;
      radius: number;
      power: number;
      style?: BoomStyle;
      travelDist?: number;
      chips: Array<{ x: number; y: number; mat: number }>;
    }
  | {
      type: 'fire';
      wormId: number;
      weapon: WeaponId;
      x: number;
      y: number;
      dx: number;
      dy: number;
      power: number;
    }
  | { type: 'shot'; x0: number; y0: number; x1: number; y1: number }
  | {
      type: 'bat';
      wormId: number;
      x: number;
      y: number;
      dx: number;
      dy: number;
      homerun: boolean;
    }
  | {
      type: 'firepunch';
      wormId: number;
      x: number;
      y: number;
      dx: number;
      dy: number;
      hit: boolean;
    }
  | {
      type: 'drill';
      wormId: number;
      x: number;
      y: number;
      dx: number;
      dy: number;
    }
  | { type: 'hurt'; wormId: number; dmg: number; x: number; y: number; fall?: boolean; fire?: boolean }
  | { type: 'die'; wormId: number; x: number; y: number; drowned: boolean }
  | { type: 'splash'; x: number; y: number }
  | { type: 'skim'; wormId: number; x: number; y: number }
  | { type: 'skid'; wormId: number; x: number; y: number; speed: number }
  | { type: 'steam'; x: number; y: number }
  | { type: 'hallelujah'; x: number; y: number }
  | { type: 'dmgSummary'; wormId: number; totalDmg: number; x: number; y: number; lethal: boolean }
  | {
      type: 'highlight';
      kind: 'sniper' | 'megablast' | 'multikill' | 'homerun';
      x: number;
      y: number;
      value?: number;
    }
  | {
      type: 'bark';
      wormId: number;
      kind: 'fire' | 'retreat' | 'hurt' | 'bigHurt' | 'miss' | 'nearWater' | 'kill' | 'holy' | 'skim';
    }
  | { type: 'bounce'; x: number; y: number; speed: number }
  | { type: 'mineTick'; x: number; y: number; dud?: boolean }
  | {
      type: 'crate';
      kind: 'heal' | 'ammo';
      picked: boolean;
      weapon?: WeaponId;
      x: number;
      y: number;
    }
  | { type: 'turn'; wormId: number; team: 0 | 1; round: number; wind: number }
  | { type: 'waterRise'; waterY: number }
  | { type: 'jump'; wormId: number; backflip: boolean }
  | { type: 'swap'; x0: number; y0: number; x1: number; y1: number }
  | { type: 'girder'; x: number; y: number; angle: number; halfLen: number; halfThick: number }
  | { type: 'teleport'; wormId: number; x0: number; y0: number; x1: number; y1: number }
  | { type: 'rope'; wormId: number; attached: boolean; ax: number; ay: number; x: number; y: number }
  | { type: 'pneumatic'; wormId: number; x: number; y: number }
  | { type: 'parachute'; wormId: number; open: boolean; x: number; y: number }
  | { type: 'turnLoss'; wormId: number; x: number; y: number }
  | { type: 'coin'; x: number; y: number; amount: number }
  | {
      type: 'loot';
      action: 'pick' | 'sunk' | 'drop';
      kind: 'weapon' | 'heal';
      weapon?: WeaponId;
      tier: LootTier;
      x: number;
      y: number;
      wormId?: number;
    }
  | {
      type: 'gadget';
      kind: IslandGadgetKind;
      gadgetId: number;
      team: 0 | 1;
      x: number;
      y: number;
      remote: boolean;
    }
  | { type: 'seaFreeze'; waterY: number; thick: number }
  | { type: 'seaThaw'; chips: Array<{ x: number; y: number; mat: number }> }
  | { type: 'toxic'; ceilingY: number; hurtWormIds?: number[] }
  | { type: 'banner'; text: string; sub?: string; tone?: 'red' | 'blue' | 'gold' };

export interface TurnIntent {
  moveX: number;
  aimY: number;
  jump: boolean;
  backflip: boolean;
  charging: boolean;
  fireRelease: boolean;
  firePower: number;
  selectWeapon?: WeaponId;
  cycleOption?: boolean;
  targetX?: number;
  /** 钢梁建造与定点传送的目标世界 Y 坐标 */
  targetY?: number;
  girderAngleIdx?: number;
  girderLong?: boolean;
  toggleJet?: boolean;
  /** 愤怒的小鸟式全向拉弓直瞄输入（保留兼容实验室模式） */
  slingAim?: { facing: 1 | -1; aim: number; power: number };
  /** 百战天虫独立调角滑杆/量角器直设仰角（不触发蓄力，松手稳稳锁角） */
  aimDirect?: { facing?: 1 | -1; aim: number };
  /** 百战天虫按住开火键往返摆动蓄力的实时归一化刻度（0.08..1，不触发满格强制自发） */
  chargeLevel?: number;
  /** 蓄力中途滑出开火键松手（或右键/Esc）显式安全取消发射 */
  cancelCharge?: boolean;
  /** 点地翻滚模式（tap）点击的目标世界 X 坐标 */
  tapMoveX?: number;
  /** 拉弓弹射模式（sling）切换「弹射飞跃自身 / 发射武器」 */
  toggleLeap?: boolean;
  /** 抽牌模式（cards）按手牌槽索引选牌 */
  pickCardIdx?: number;
  /** 主动结束当前行动（如抽牌模式提前收手） */
  endTurn?: boolean;
  /** 走近奇观机关一键免费激活（不消耗开火权） */
  activateGadget?: boolean;
}

export function emptyIntent(): TurnIntent {
  return {
    moveX: 0,
    aimY: 0,
    jump: false,
    backflip: false,
    charging: false,
    fireRelease: false,
    firePower: 0,
  };
}

const WORM_R = 0.22;
const AIM_MIN = -1.22; // -70°
const AIM_MAX = 1.48; // +85°

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function makeTeamAmmo(): Record<WeaponId, number> {
  const rec = {} as Record<WeaponId, number>;
  for (const id of WEAPON_IDS) {
    rec[id] = WEAPONS[id].ammo;
  }
  return rec;
}

function makeScavengeAmmo(loadout: [WeaponId, WeaponId]): Record<WeaponId, number> {
  const rec = {} as Record<WeaponId, number>;
  for (const id of WEAPON_IDS) rec[id] = 0;
  rec[loadout[0]] = -1; // 随身主炮无限弹药
  rec[loadout[1]] = LOADOUT_UTILITY_AMMO[loadout[1]] ?? 3; // 随身位移/战术辅具
  return rec;
}

export class Sim {
  seed: number;
  mode: Mode;
  terrain: Terrain;
  worms: Worm[];
  projs: Proj[];
  fires: FireBlob[];
  barrels: Barrel[];
  mines: Mine[];
  crates: Crate[];
  graves: Grave[];
  groundLoots: GroundLoot[];
  gadgets: IslandGadget[];
  ammo: [Record<WeaponId, number>, Record<WeaponId, number>];
  /** v3.0 吃鸡轻装模式状态 */
  scavengeMode: boolean;
  teamLoadouts: [[WeaponId, WeaponId], [WeaponId, WeaponId]];
  teamPickupSlots: [WeaponId[], WeaponId[]];
  suddenRoundOverride: number | null;
  enableTopHazard: boolean;
  ceilingHazardY: number;
  iceRoundsLeft: number;
  meteorRoundsLeft: number;
  radarRoundsLeft: number;
  stormRoundsLeft: number;
  meteorOwnerTeam: 0 | 1;
  radarOwnerTeam: 0 | 1;
  squadSize: number;
  isRanked: boolean;
  gadgetsTriggeredByTeam: [number, number];
  phase: Phase;
  activeId: number;
  activeTeam: 0 | 1;
  weapon: WeaponId;
  grenadeFuse: number;
  strikeDir: 1 | -1;
  targetX: number;
  /** 战术钢梁与定点传送的目标世界 Y 坐标 */
  targetY: number;
  /** 战术钢梁当前倾角索引（0..5 对应 GIRDER_ANGLES_DEG）与长短切换 */
  girderAngleIdx: number;
  girderLong: boolean;
  charge: number;
  charging: boolean;
  shotsLeft: number;
  turnTimer: number;
  /** 本回合撤离期总时长（供 HUD 倒计时环准确归一化显示） */
  retreatMax: number;
  round: number;
  totalTurns: number;
  wind: number;
  waterY: number;
  waterTargetY: number;
  winner: -1 | 0 | 1 | 2;
  matchTime: number;
  rng: Rng;

  /** 物种、移动形式、核心对局规则与单人关卡/奇葩词条状态 */
  species: SpeciesId;
  moveStyle: MoveStyle;
  playRule: PlayRule;
  stage: StageSpec | null;
  mutators: Set<MutatorId>;
  rouletteWeapon: WeaponId;
  aiSkill: number;
  atkMul: number;
  playerMaxHp: number;
  squad: SquadDeployUnit[] | null;
  squad1: SquadDeployUnit[] | null;
  teamGraves: [GraveId, GraveId];
  turnSecOverride: number | null;
  coinsEarnedInMatch: number;
  /** 点地走位剩余可用移动距离（正式玩法为无限制 999） */
  moveBudgetLeft: number;
  /** 拉弓弹射（sling）本回合剩余免费自身飞跃次数与预备开关 */
  slingLeapsLeft: number;
  slingLeapArmed: boolean;
  /** 抽牌模式（cards）当前手牌、火药费与已出牌计数 */
  cardHand: WeaponId[];
  cardMana: number;
  cardActionsTaken: number;
  /** 双盲齐射（wego）先手方已上膛待齐射的指令 */
  wegoQueued: {
    wormId: number;
    weapon: WeaponId;
    facing: 1 | -1;
    aim: number;
    power: number;
    grenadeFuse: number;
    strikeDir: 1 | -1;
    targetX: number;
  } | null = null;

  private ai: WormAi;
  private nextEntityId = 1;
  private teamCursor: [number, number] = [0, -1];
  private settleCalmT = 0;
  private settleTotalT = 0;
  private postBoomHoldT = 0;
  private damagePhaseT = 0;
  private knockoutsResolved = false;
  private turnFiredAttack = false;
  private turnDealtEnemyDmg = 0;
  private turnKills = 0;
  private turnHighlightEmitted = false;
  private skidEmitAcc = new Map<number, number>();
  private pendingExplosions: PendingExplosion[] = [];
  private nonChargeConsumed = false;
  private jetActivatedThisTurn = false;
  private ropeActivatedThisTurn = false;
  private turnLossTriggered = false;
  private swappedThisTurn = false;
  private eggBannerShownThisTurn = false;
  private mineBeepAcc = new Map<number, number>();
  private lastPusher = new Map<number, number>();
  private pendingEvents: WormEv[] = [];

  constructor(seed: number, mode: Mode = 'ai', opts?: SimOpts) {
    this.stage = opts?.stage ?? null;
    this.seed = (this.stage ? this.stage.seed : seed) | 0;
    this.mode = mode;
    this.species = opts?.species ?? 'duck';
    this.moveStyle = opts?.moveStyle ?? (this.stage || opts?.mutators ? 'tap' : 'walk');
    this.playRule = opts?.playRule ?? 'classic';
    const mutList = this.stage ? this.stage.fixedMutators : (opts?.mutators ?? []);
    this.mutators = new Set<MutatorId>(mutList);
    this.aiSkill =
      typeof opts?.aiSkill === 'number'
        ? clamp(opts.aiSkill, 0.25, 0.98)
        : this.stage
          ? this.stage.aiSkill
          : SIM_CFG.aiSkill;
    this.squad = opts?.squad && opts.squad.length > 0 ? opts.squad : null;
    this.squad1 = opts?.squad1 && opts.squad1.length > 0 ? opts.squad1 : null;
    this.turnSecOverride =
      typeof opts?.turnSecOverride === 'number' && opts.turnSecOverride >= 8
        ? opts.turnSecOverride
        : null;
    this.atkMul = this.squad ? 1 : (opts?.atkMul ?? 1);
    this.playerMaxHp = opts?.playerMaxHp ?? 100;
    this.teamGraves = opts?.teamGraves ? [opts.teamGraves[0], opts.teamGraves[1]] : ['classic', 'classic'];
    this.coinsEarnedInMatch = 0;
    this.isRanked = !!opts?.isRanked;
    this.scavengeMode = !!opts?.scavengeMode && !this.stage;
    const l0 = sanitizeLoadout(opts?.teamLoadouts?.[0]?.[0], opts?.teamLoadouts?.[0]?.[1]);
    const l1 = sanitizeLoadout(opts?.teamLoadouts?.[1]?.[0], opts?.teamLoadouts?.[1]?.[1]);
    this.teamLoadouts = [l0, l1];
    this.teamPickupSlots = [[], []];
    this.squadSize =
      typeof opts?.squadSize === 'number' && opts.squadSize >= 1 && opts.squadSize <= 4
        ? Math.floor(opts.squadSize)
        : 4;
    this.suddenRoundOverride =
      typeof opts?.suddenRoundOverride === 'number' && opts.suddenRoundOverride >= 1
        ? Math.floor(opts.suddenRoundOverride)
        : this.scavengeMode || this.isRanked
          ? 2
          : null;
    this.enableTopHazard = opts?.enableTopHazard ?? (this.scavengeMode || this.isRanked);

    this.rng = new Rng(this.seed ^ 0x27d4eb2d);
    const resolvedMapId = this.stage?.mapId ?? opts?.mapId;
    const resolvedBiome = this.stage?.biome ?? opts?.biome;
    const useMicroVariant = this.stage ? false : (opts?.microVariant ?? false);
    this.terrain = new Terrain(this.seed, {
      mapId: resolvedMapId,
      biome: resolvedBiome,
      microVariant: useMicroVariant,
    });
    this.ai = new WormAi();

    this.worms = [];
    this.projs = [];
    this.fires = [];
    this.barrels = [];
    this.mines = [];
    this.crates = [];
    this.graves = [];
    this.groundLoots = [];
    this.gadgets = [];
    this.ammo = this.scavengeMode
      ? [makeScavengeAmmo(l0), makeScavengeAmmo(l1)]
      : [makeTeamAmmo(), makeTeamAmmo()];
    this.retreatMax = SIM_CFG.retreatSec;
    this.ceilingHazardY = this.terrain.worldH + 2.8;
    this.iceRoundsLeft = 0;
    this.meteorRoundsLeft = 0;
    this.radarRoundsLeft = 0;
    this.stormRoundsLeft = 0;
    this.meteorOwnerTeam = 0;
    this.radarOwnerTeam = 0;
    this.gadgetsTriggeredByTeam = [0, 0];

    this.waterY = this.terrain.initialWaterY;
    this.waterTargetY = this.terrain.initialWaterY;
    this.round = 1;
    this.totalTurns = 1;
    if (this.stage?.fixedWind !== undefined) {
      this.wind = clamp(this.stage.fixedWind, -1, 1) * SIM_CFG.maxWind;
    } else if (this.mutators.has('boomerang')) {
      const sign = this.rng.chance(0.5) ? 1 : -1;
      this.wind = sign * (0.72 + this.rng.range(0, 0.28)) * SIM_CFG.maxWind;
    } else if (this.isRanked && this.round === 1) {
      // 排位第 1 回合温和风力保护，避免先手开局纯靠运气
      this.wind = clamp(this.rng.range(-0.45, 0.45), -1, 1) * SIM_CFG.maxWind;
    } else {
      this.wind = clamp(this.rng.range(-1, 1), -1, 1) * SIM_CFG.maxWind;
    }
    this.winner = -1;
    this.matchTime = 0;

    this.moveBudgetLeft = TAP_MOVE_RANGE;
    this.slingLeapsLeft = 1;
    this.slingLeapArmed = this.moveStyle === 'sling';
    this.cardHand = [];
    this.cardMana = MAX_CARD_MANA;
    this.cardActionsTaken = 0;
    this.wegoQueued = null;
    this.rouletteWeapon = 'bazooka';

    if (this.stage) {
      this.spawnCampaignStage(this.stage);
    } else {
      this.spawnWorms();
      this.spawnBarrelsAndMines();
      if (this.scavengeMode) {
        this.spawnGroundLoots();
      }
      const gCount =
        typeof opts?.gadgetCount === 'number'
          ? Math.max(0, Math.min(4, Math.floor(opts.gadgetCount)))
          : this.scavengeMode || this.isRanked
            ? 2
            : 0;
      if (gCount > 0) {
        this.spawnIslandGadgets(gCount);
      }
    }

    this.activeTeam = 0;
    this.activeId = this.worms[0]?.id ?? 0;
    this.phase = 'turn';
    this.weapon = 'bazooka';
    if (this.mutators.has('roulette')) {
      this.rollRouletteWeapon(false);
    } else {
      this.weapon = this.fallbackWeaponFor(0);
    }
    this.grenadeFuse = WEAPONS.grenade.fuse ?? 3;
    this.strikeDir = 1;
    this.targetX = this.findInitialTargetX(0);
    this.targetY = Math.max(this.waterY + 3.2, (this.worms[0]?.y ?? 8) + 2.2);
    this.girderAngleIdx = 0;
    this.girderLong = false;
    this.charge = 0;
    this.charging = false;
    this.shotsLeft = 2;
    this.turnTimer = this.turnDuration();
    if (this.playRule === 'cards') {
      this.dealCardHand();
    }
  }

  hasMutator(m: MutatorId): boolean {
    return this.mutators.has(m);
  }

  isRoastMode(): boolean {
    return this.playRule === 'smash' || this.mutators.has('roast');
  }

  isWegoMode(): boolean {
    return this.playRule === 'wego' || this.mutators.has('wego');
  }

  effectiveGravity(base: number = SIM_CFG.gravity): number {
    let mul = this.mutators.has('moon') ? 0.42 : 1;
    if (this.stormRoundsLeft > 0) mul *= 0.56;
    return base * mul;
  }

  effectiveWindAccel(): number {
    return WIND_ACCEL * (this.mutators.has('boomerang') ? 2.25 : 1);
  }

  /** 吃鸡轻装模式下返回当前队伍的极简 5 格大图标快捷武器栏（2 随身 + 最多 3 捡取） */
  getTeamHotbar(team: 0 | 1): WeaponId[] {
    if (!this.scavengeMode) return [...WEAPON_IDS];
    const [p, u] = this.teamLoadouts[team];
    const res: WeaponId[] = [p, u];
    for (const w of this.teamPickupSlots[team]) {
      if (!res.includes(w) && (this.ammo[team][w] ?? 0) > 0) {
        res.push(w);
      }
    }
    return res;
  }

  /** 查找行动角色身旁可直接免费启动的就绪奇观机关 */
  findNearbyReadyGadget(w: Worm | null): IslandGadget | null {
    if (!w || !w.alive || this.gadgets.length === 0) return null;
    let best: IslandGadget | null = null;
    let bestD = 1.95;
    for (const g of this.gadgets) {
      if (g.usesLeft <= 0 || g.cooldown > 0) continue;
      const d = Math.hypot(w.x - g.x, w.y + 0.45 - (g.y + 0.55));
      if (d < bestD) {
        bestD = d;
        best = g;
      }
    }
    return best;
  }

  fallbackWeaponFor(team: 0 | 1): WeaponId {
    if (this.mutators.has('roulette')) return this.rouletteWeapon;
    if (this.playRule === 'cards' && team === this.activeTeam && this.cardHand.length > 0) {
      return this.cardHand.find((c) => this.cardMana >= CARD_COSTS[c]) ?? this.cardHand[0];
    }
    if (this.scavengeMode) {
      return this.teamLoadouts[team][0];
    }
    if (this.stage && team === 0) {
      return this.stage.unlockedWeapons[0] ?? 'bazooka';
    }
    return 'bazooka';
  }

  /** 计算单人闯关三星评级（失败为 0 星，过关保底 1 星，低战损/快回合拿 2~3 星） */
  computeCampaignStars(): 0 | 1 | 2 | 3 {
    if (this.winner !== 0) return 0;
    const ducks = this.worms.filter((w) => w.team === 0);
    const aliveDucks = ducks.filter((w) => w.alive).length;
    const maxR = this.stage?.star3MaxRounds ?? 5;
    if (
      (this.round <= maxR && aliveDucks >= Math.max(1, ducks.length - 1)) ||
      (aliveDucks === ducks.length && this.round <= maxR + 1)
    ) {
      return 3;
    }
    if (aliveDucks >= Math.max(1, ducks.length - 1) || this.round <= maxR + 2) {
      return 2;
    }
    return 1;
  }

  private rollRouletteWeapon(announce: boolean): void {
    const pool: WeaponId[] = [
      'bazooka',
      'grenade',
      'cluster',
      'banana',
      'holy',
      'dynamite',
      'sheep',
      'petrol',
      'shotgun',
      'bat',
      'firepunch',
      'airstrike',
    ];
    this.rouletteWeapon = this.rng.pick(pool);
    this.weapon = this.rouletteWeapon;
    if (announce) {
      this.pendingEvents.push({
        type: 'banner',
        text: `${MUTATOR_TEXT.roulette.name} · 本轮派发`,
        tone: 'gold',
      });
    }
  }

  private turnDuration(): number {
    const base = this.turnSecOverride ?? SIM_CFG.turnSec;
    if (this.isWegoMode()) return Math.min(18, base);
    if (this.turnSecOverride !== null) return base;
    if (this.isRoastMode()) return Math.min(22, base);
    if (this.playRule === 'cards') return Math.min(24, base);
    return base;
  }

  /** 供权威服务端为拟真补位机器人或掉线托管计算单步 AI 指令 */
  computeAiIntent(dt: number): TurnIntent {
    return this.ai.think(this, dt);
  }

  /** 联机主动投降或超时判负 */
  surrender(team: 0 | 1): WormEv[] {
    if (this.phase === 'over') return [];
    this.phase = 'over';
    this.winner = team === 0 ? 1 : 0;
    this.charging = false;
    this.charge = 0;
    return [];
  }

  /** 导出轻量级权威快照（当指定 viewerTeam 且非当前行动方时，自动隐藏实时 charge 蓄力刻度防窥屏） */
  exportSnapshot(viewerTeam?: 0 | 1): SimSnapshot {
    const hideCharge =
      viewerTeam !== undefined &&
      viewerTeam !== this.activeTeam &&
      this.charging;
    return {
      phase: this.phase,
      activeId: this.activeId,
      activeTeam: this.activeTeam,
      weapon: this.weapon,
      grenadeFuse: this.grenadeFuse,
      strikeDir: this.strikeDir,
      targetX: +this.targetX.toFixed(3),
      targetY: +this.targetY.toFixed(3),
      girderAngleIdx: this.girderAngleIdx,
      girderLong: this.girderLong,
      charge: hideCharge ? 0 : +this.charge.toFixed(3),
      charging: this.charging,
      shotsLeft: this.shotsLeft,
      turnTimer: +this.turnTimer.toFixed(2),
      retreatMax: +this.retreatMax.toFixed(2),
      round: this.round,
      totalTurns: this.totalTurns,
      wind: +this.wind.toFixed(4),
      waterY: +this.waterY.toFixed(3),
      waterTargetY: +this.waterTargetY.toFixed(3),
      ceilingHazardY: +this.ceilingHazardY.toFixed(2),
      iceRoundsLeft: this.iceRoundsLeft,
      stormRoundsLeft: this.stormRoundsLeft,
      teamLoadouts: [
        [this.teamLoadouts[0][0], this.teamLoadouts[0][1]],
        [this.teamLoadouts[1][0], this.teamLoadouts[1][1]],
      ],
      teamPickupSlots: [[...this.teamPickupSlots[0]], [...this.teamPickupSlots[1]]],
      gadgetsTriggeredByTeam: [this.gadgetsTriggeredByTeam[0], this.gadgetsTriggeredByTeam[1]],
      winner: this.winner,
      matchTime: +this.matchTime.toFixed(2),
      rouletteWeapon: this.rouletteWeapon,
      wegoArmed: this.wegoQueued !== null,
      ammo: [{ ...this.ammo[0] }, { ...this.ammo[1] }],
      worms: this.worms.map((w) => ({
        id: w.id,
        team: w.team,
        slot: w.slot,
        hat: w.hat,
        bird: w.bird,
        name: w.name,
        x: +w.x.toFixed(3),
        y: +w.y.toFixed(3),
        vx: +w.vx.toFixed(3),
        vy: +w.vy.toFixed(3),
        facing: w.facing,
        aim: +w.aim.toFixed(4),
        hp: w.hp,
        maxHp: w.maxHp,
        alive: w.alive,
        drowned: w.drowned,
        grounded: w.grounded,
        sliding: w.sliding,
        jetpack: w.jetpack,
        fuel: +w.fuel.toFixed(1),
        hurtT: +w.hurtT.toFixed(2),
        kills: w.kills,
        damageDealt: +w.damageDealt.toFixed(1),
        smashPct: +w.smashPct.toFixed(1),
        bodyScale: w.bodyScale,
        isBoss: w.isBoss,
        heroId: w.heroId,
        skid: !!w.skid,
        drilling: (w.drillT ?? 0) > 0,
        pneumatic: (w.pneumaticT ?? 0) > 0,
        parachute: !!w.parachute,
        leapFlight: !!(w.leapFlight || (w.geyserGlideT ?? 0) > 0),
        rope: w.rope?.active
          ? {
              ax: +w.rope.ax.toFixed(3),
              ay: +w.rope.ay.toFixed(3),
              len: +w.rope.len.toFixed(3),
              active: true,
            }
          : undefined,
        pendingDeath: !!w.pendingDeath,
        turnDmg: w.turnDmg ?? 0,
      })),
      projs: this.projs.map((p) => ({
        id: p.id,
        kind: p.kind,
        x: +p.x.toFixed(3),
        y: +p.y.toFixed(3),
        vx: +p.vx.toFixed(3),
        vy: +p.vy.toFixed(3),
        fuse: +p.fuse.toFixed(3),
        maxFuse: +p.maxFuse.toFixed(2),
        spin: +p.spin.toFixed(3),
        ownerId: p.ownerId,
        team: p.team,
        dir: p.dir,
      })),
      fires: this.fires.map((f) => ({
        id: f.id,
        x: +f.x.toFixed(2),
        y: +f.y.toFixed(2),
        vx: +f.vx.toFixed(2),
        vy: +f.vy.toFixed(2),
        life: +f.life.toFixed(2),
        maxLife: +f.maxLife.toFixed(2),
      })),
      barrels: this.barrels.map((b) => ({
        id: b.id,
        x: +b.x.toFixed(3),
        y: +b.y.toFixed(3),
        vx: +b.vx.toFixed(3),
        vy: +b.vy.toFixed(3),
        hp: b.hp,
        alive: b.alive,
      })),
      mines: this.mines.map((m) => ({
        id: m.id,
        x: +m.x.toFixed(3),
        y: +m.y.toFixed(3),
        vx: +m.vx.toFixed(3),
        vy: +m.vy.toFixed(3),
        triggered: m.triggered,
        fuse: +m.fuse.toFixed(2),
        dud: m.dud,
        alive: m.alive,
      })),
      crates: this.crates.map((c) => ({
        id: c.id,
        kind: c.kind,
        weapon: c.weapon,
        x: +c.x.toFixed(3),
        y: +c.y.toFixed(3),
        vy: +c.vy.toFixed(3),
        chute: c.chute,
        alive: c.alive,
      })),
      groundLoots: this.groundLoots.map((l) => ({
        id: l.id,
        kind: l.kind,
        weapon: l.weapon,
        healHp: l.healHp,
        ammoGrant: l.ammoGrant,
        tier: l.tier,
        x: +l.x.toFixed(3),
        y: +l.y.toFixed(3),
        vx: +l.vx.toFixed(2),
        vy: +l.vy.toFixed(2),
        alive: l.alive,
      })),
      gadgets: this.gadgets.map((g) => ({
        id: g.id,
        kind: g.kind,
        x: +g.x.toFixed(3),
        y: +g.y.toFixed(3),
        cooldown: g.cooldown,
        activeRounds: g.activeRounds,
        usesLeft: g.usesLeft,
        lastTeam: g.lastTeam,
      })),
      graves: this.graves.map((g) => ({
        x: +g.x.toFixed(3),
        y: +g.y.toFixed(3),
        team: g.team,
        hat: g.hat,
        graveId: g.graveId,
      })),
    };
  }

  /** 客户端接收权威快照平滑对齐（保护本地正在拖动的锁角滑杆、走位预测与往返蓄力手感） */
  applySnapshot(
    snap: SimSnapshot,
    opts?: {
      localTeam?: 0 | 1;
      preserveLocalAim?: boolean;
      preserveLocalCharge?: boolean;
      preserveLocalMove?: boolean;
      smoothAlpha?: number;
    },
  ): void {
    const turnChanged =
      this.activeId !== snap.activeId ||
      this.activeTeam !== snap.activeTeam ||
      this.round !== snap.round;
    const isMyTurn =
      opts?.localTeam !== undefined &&
      snap.activeTeam === opts.localTeam &&
      snap.phase === 'turn' &&
      !turnChanged;
    const isMyMovePhase =
      opts?.localTeam !== undefined &&
      snap.activeTeam === opts.localTeam &&
      (snap.phase === 'turn' || snap.phase === 'retreat') &&
      !turnChanged;

    this.phase = snap.phase;
    this.activeId = snap.activeId;
    this.activeTeam = snap.activeTeam;
    if (!isMyTurn || !opts?.preserveLocalAim) {
      this.weapon = snap.weapon;
      this.targetX = snap.targetX;
      if (snap.targetY !== undefined) this.targetY = snap.targetY;
      if (snap.girderAngleIdx !== undefined) this.girderAngleIdx = snap.girderAngleIdx;
      if (snap.girderLong !== undefined) this.girderLong = snap.girderLong;
    }
    this.grenadeFuse = snap.grenadeFuse;
    this.strikeDir = snap.strikeDir;
    if (!isMyTurn || !opts?.preserveLocalCharge) {
      this.charging = snap.charging;
      this.charge = snap.charge;
    }
    this.shotsLeft = snap.shotsLeft;
    this.turnTimer = snap.turnTimer;
    this.retreatMax = snap.retreatMax || SIM_CFG.retreatSec;
    this.round = snap.round;
    this.totalTurns = snap.totalTurns;
    this.wind = snap.wind;
    this.waterY = snap.waterY;
    this.waterTargetY = snap.waterTargetY;
    if (snap.ceilingHazardY !== undefined) this.ceilingHazardY = snap.ceilingHazardY;
    if (snap.iceRoundsLeft !== undefined) this.iceRoundsLeft = snap.iceRoundsLeft;
    if (snap.stormRoundsLeft !== undefined) this.stormRoundsLeft = snap.stormRoundsLeft;
    if (snap.teamLoadouts) {
      this.teamLoadouts = [
        [snap.teamLoadouts[0][0], snap.teamLoadouts[0][1]],
        [snap.teamLoadouts[1][0], snap.teamLoadouts[1][1]],
      ];
    }
    if (snap.teamPickupSlots) {
      this.teamPickupSlots = [[...snap.teamPickupSlots[0]], [...snap.teamPickupSlots[1]]];
    }
    if (snap.gadgetsTriggeredByTeam) {
      this.gadgetsTriggeredByTeam = [
        snap.gadgetsTriggeredByTeam[0],
        snap.gadgetsTriggeredByTeam[1],
      ];
    }
    this.winner = snap.winner;
    this.matchTime = snap.matchTime;
    this.rouletteWeapon = snap.rouletteWeapon;
    this.ammo = [{ ...snap.ammo[0] }, { ...snap.ammo[1] }];

    const alpha = clamp(opts?.smoothAlpha ?? 1, 0.1, 1);
    const byWormId = new Map<number, Worm>();
    for (const w of this.worms) byWormId.set(w.id, w);

    for (const sw of snap.worms) {
      const w = byWormId.get(sw.id);
      if (!w) {
        this.worms.push({
          ...sw,
          moveGoalX: null,
          leapFlight: false,
          eggDistAcc: 0,
        });
        continue;
      }
      const isLocalMovingActive =
        isMyMovePhase &&
        !!opts?.preserveLocalMove &&
        w.id === snap.activeId &&
        !sw.sliding &&
        !sw.skid;
      const dist = Math.hypot(sw.x - w.x, sw.y - w.y);
      if (isLocalMovingActive && w.alive && sw.alive && dist < 1.35) {
        // 本地走位预测中：小误差温柔收敛，避免 50ms 快照反复回拽导致粘滞卡顿
        const recAlpha = dist < 0.28 ? 0.18 : 0.34;
        w.x += (sw.x - w.x) * recAlpha;
        w.y += (sw.y - w.y) * recAlpha;
      } else if (alpha < 0.99 && w.alive && sw.alive && dist < 1.85) {
        w.x += (sw.x - w.x) * alpha;
        w.y += (sw.y - w.y) * alpha;
      } else {
        w.x = sw.x;
        w.y = sw.y;
      }
      w.vx = sw.vx;
      w.vy = sw.vy;
      const keepAim = isMyTurn && opts?.preserveLocalAim && w.id === snap.activeId;
      if (!keepAim && !isLocalMovingActive) {
        w.facing = sw.facing;
      }
      if (!keepAim) {
        w.aim = sw.aim;
      }
      w.hp = sw.hp;
      w.maxHp = sw.maxHp;
      w.alive = sw.alive;
      w.drowned = sw.drowned;
      w.grounded = sw.grounded;
      w.sliding = sw.sliding;
      w.jetpack = sw.jetpack;
      w.fuel = sw.fuel;
      w.hurtT = sw.hurtT;
      w.kills = sw.kills;
      w.damageDealt = sw.damageDealt;
      w.smashPct = sw.smashPct;
      w.bodyScale = sw.bodyScale;
      w.isBoss = sw.isBoss;
      w.heroId = sw.heroId;
      w.name = sw.name;
      w.bird = sw.bird;
      w.hat = sw.hat;
      w.slot = sw.slot;
      w.skid = !!sw.skid;
      w.parachute = !!sw.parachute;
      w.leapFlight = !!sw.leapFlight;
      if (sw.leapFlight && !sw.grounded) {
        w.geyserGlideT = Math.max(w.geyserGlideT ?? 0, 0.35);
      } else if (sw.grounded) {
        w.geyserGlideT = 0;
      }
      w.rope = sw.rope?.active ? { ...sw.rope } : undefined;
      w.pendingDeath = !!sw.pendingDeath;
      w.turnDmg = sw.turnDmg ?? 0;
      if (sw.drilling) {
        w.drillT = Math.max(w.drillT ?? 0, 0.25);
      } else {
        w.drillT = 0;
      }
      if (sw.pneumatic) {
        w.pneumaticT = Math.max(w.pneumaticT ?? 0, 0.25);
      } else {
        w.pneumaticT = 0;
      }
    }

    const oldProjs = new Map<number, Proj>();
    for (const p of this.projs) oldProjs.set(p.id, p);
    this.projs = snap.projs.map((sp) => {
      const prev = oldProjs.get(sp.id);
      if (prev && alpha < 0.99 && Math.hypot(sp.x - prev.x, sp.y - prev.y) < 2.4) {
        return {
          ...sp,
          x: prev.x + (sp.x - prev.x) * 0.78,
          y: prev.y + (sp.y - prev.y) * 0.78,
        };
      }
      return { ...sp };
    });

    this.fires = (snap.fires ?? []).map((f) => ({
      ...f,
      ownerId: -1,
      burnAcc: 0,
    }));
    this.barrels = snap.barrels.map((b) => ({
      ...b,
      vx: b.vx ?? 0,
      vy: b.vy ?? 0,
    }));
    this.mines = snap.mines.map((m) => ({ ...m }));
    this.crates = snap.crates.map((c) => ({ ...c }));
    this.groundLoots = (snap.groundLoots ?? []).map((l) => ({ ...l }));
    this.gadgets = (snap.gadgets ?? []).map((g) => ({ ...g }));
    this.graves = snap.graves.map((g) => ({ ...g }));
  }

  /** 客户端在两次 20Hz 权威包之间做 60fps 视觉外推平滑 + 本地走位即时预测（绝不自行触发爆炸或结算） */
  stepClientSmoothing(
    dt: number,
    localIntent?: TurnIntent | null,
    isMyTurn = false
  ): void {
    if (dt <= 0 || this.phase === 'over') return;
    const cdt = Math.min(dt, 0.05);
    if (this.waterY < this.waterTargetY) {
      this.waterY = Math.min(this.waterTargetY, this.waterY + 1.8 * cdt);
    }
    if (this.phase === 'turn' || this.phase === 'retreat') {
      this.turnTimer = Math.max(0, this.turnTimer - cdt);
    }

    // 我方联机回合本地走位与调角即时预测（消除 50ms 权威包步进跳跃感与 RTT 黏滞延迟）
    let predictedId = -1;
    if (
      isMyTurn &&
      localIntent &&
      (this.phase === 'turn' || this.phase === 'retreat') &&
      this.activeWorm &&
      this.activeWorm.alive &&
      !this.activeWorm.sliding &&
      !this.activeWorm.skid &&
      !this.activeWorm.pendingDeath
    ) {
      const aw = this.activeWorm;
      const isCursorTool =
        this.weapon === 'airstrike' || this.weapon === 'girder' || this.weapon === 'teleport';
      if (
        !this.charging &&
        !aw.jetpack &&
        !aw.parachute &&
        !aw.rope?.active &&
        !isCursorTool
      ) {
        if (Math.abs(localIntent.moveX) > 0.01) {
          predictedId = aw.id;
          const dir: 1 | -1 = localIntent.moveX > 0 ? 1 : -1;
          if (aw.grounded && dir !== aw.facing) {
            aw.facing = dir;
            aw.turnHoldT = 0.055;
          } else if ((aw.turnHoldT ?? 0) > 0) {
            aw.turnHoldT = Math.max(0, (aw.turnHoldT ?? 0) - cdt);
          } else if (aw.grounded) {
            this.stepGroundWalk(aw, dir * Math.min(1, Math.abs(localIntent.moveX)), cdt);
          } else {
            aw.facing = dir;
            if (aw.leapFlight || (aw.geyserGlideT ?? 0) > 0) {
              aw.vx = clamp(aw.vx + localIntent.moveX * 22 * cdt, -6.8, 6.8);
              const nx = clamp(aw.x + aw.vx * cdt, -this.terrain.halfW + 0.4, this.terrain.halfW - 0.4);
              if (!this.wormCollides(nx, aw.y, aw.bodyScale || 1)) aw.x = nx;
            }
          }
        } else {
          aw.turnHoldT = 0;
        }
      }
      if (this.phase === 'turn' && !localIntent.slingAim && Math.abs(localIntent.aimY) > 0.005) {
        aw.aim = clamp(aw.aim + localIntent.aimY * 1.75 * cdt, AIM_MIN, AIM_MAX);
      }
    }

    for (const w of this.worms) {
      if (!w.alive || w.id === predictedId) continue;
      if (w.hurtT > 0) w.hurtT = Math.max(0, w.hurtT - cdt);
      if (!w.grounded || Math.abs(w.vx) > 0.06 || Math.abs(w.vy) > 0.06) {
        const nx = clamp(w.x + w.vx * cdt, -this.terrain.halfW - 3, this.terrain.halfW + 3);
        const ny = w.y + w.vy * cdt;
        if (!this.terrain.solidWorld(nx, ny + 0.18)) {
          w.x = nx;
          w.y = ny;
        }
      }
    }
    const windAcc = this.effectiveWindAccel();
    for (const p of this.projs) {
      if (p.kind === 'dynamite') {
        p.fuse = Math.max(0, p.fuse - cdt);
        continue;
      }
      const wSpec = this.specForProjKind(p.kind);
      p.vy -= this.effectiveGravity(wSpec.grav) * cdt;
      p.vx += this.wind * windAcc * wSpec.windK * cdt;
      p.x += p.vx * cdt;
      p.y += p.vy * cdt;
      p.spin += 6.2 * cdt;
      p.fuse = Math.max(0, p.fuse - cdt);
    }
    for (const f of this.fires) {
      f.life = Math.max(0, f.life - cdt);
      f.x += f.vx * cdt;
      f.y += f.vy * cdt;
    }
  }

  /** 实时原地切换主角物种与搞笑花名（无需重开局） */
  setSpecies(sp: SpeciesId): void {
    this.species = sp;
    const roster = SPECIES_ROSTER[sp] ?? SPECIES_ROSTER.duck;
    for (const w of this.worms) {
      w.bird = sp === 'goose' ? (w.team === 0 ? 'goose' : 'duck') : w.team === 0 ? 'duck' : 'goose';
      if (!this.stage) {
        w.name = roster[w.team]?.[w.slot] ?? w.name;
      }
    }
  }

  /** 实时切换移动形式（无需重开局） */
  setMoveStyle(ms: MoveStyle): void {
    this.moveStyle = ms;
    this.moveBudgetLeft = TAP_MOVE_RANGE;
    this.slingLeapsLeft = 1;
    this.slingLeapArmed = ms === 'sling';
    for (const w of this.worms) {
      w.moveGoalX = null;
    }
  }

  /** 实时切换核心对局玩法（无需重开局） */
  setPlayRule(pr: PlayRule): void {
    this.playRule = pr;
    this.wegoQueued = null;
    this.shotsLeft = 2;
    this.turnTimer = Math.min(this.turnTimer, this.turnDuration());
    if (pr === 'cards') {
      this.dealCardHand();
    } else if (!this.canUse(this.activeTeam, this.weapon)) {
      this.weapon = 'bazooka';
    }
    if (pr === 'smash') {
      for (const w of this.worms) {
        if (w.alive && w.smashPct === 0 && w.hp < 100) {
          w.smashPct = Math.round((100 - w.hp) * 1.4);
        }
      }
    }
  }

  private specForProjKind(kind: ProjKind) {
    switch (kind) {
      case 'rocket':
        return WEAPONS.bazooka;
      case 'grenade':
      case 'goldEgg':
        return WEAPONS.grenade;
      case 'cluster':
      case 'clusterFrag':
        return WEAPONS.cluster;
      case 'banana':
      case 'miniBanana':
        return WEAPONS.banana;
      case 'holy':
        return WEAPONS.holy;
      case 'dynamite':
        return WEAPONS.dynamite;
      case 'sheep':
        return WEAPONS.sheep;
      case 'petrol':
        return WEAPONS.petrol;
      default:
        return WEAPONS.airstrike;
    }
  }

  /** 抽牌连招模式发 4 张均衡弹药手牌并回满 3 点火药费 */
  dealCardHand(): void {
    this.cardMana = MAX_CARD_MANA;
    this.cardActionsTaken = 0;
    const p1: WeaponId[] = ['jetpack', 'shotgun', 'bat', 'firepunch'];
    const p2: WeaponId[] = ['grenade', 'petrol', 'shotgun', 'blowtorch'];
    const p3: WeaponId[] = ['bazooka', 'cluster', 'banana', 'sheep'];
    const p4: WeaponId[] = ['dynamite', 'airstrike', 'bazooka', 'holy'];
    this.cardHand = [
      this.rng.pick(p1),
      this.rng.pick(p2),
      this.rng.pick(p3),
      this.rng.pick(p4),
    ];
    this.weapon = this.cardHand[2] ?? 'bazooka';
  }

  get activeWorm(): Worm | null {
    const w = this.worms[this.activeId];
    return w && w.alive ? w : null;
  }

  /** 当前即将引爆的错峰连环爆炸坐标（供镜头锁定链爆现场，不提前切走） */
  get nextPendingExplosion(): { x: number; y: number } | null {
    const first = this.pendingExplosions[0];
    return first ? { x: first.x, y: first.y } : null;
  }

  /** 当前钢梁规格辅助查询（供渲染虚影与放置校验共享） */
  girderHalfLen(): number {
    return this.girderLong ? GIRDER_HALF_LEN_LONG : GIRDER_HALF_LEN_SHORT;
  }

  girderAngleRad(): number {
    const deg = GIRDER_ANGLES_DEG[this.girderAngleIdx % GIRDER_ANGLES_DEG.length] ?? 0;
    return (deg * Math.PI) / 180;
  }

  canPlaceCurrentGirder(): boolean {
    return this.terrain.canPlaceGirder(
      this.targetX,
      this.targetY,
      this.girderAngleRad(),
      this.girderHalfLen(),
      GIRDER_HALF_THICK,
      this.waterY,
      this.worms
    );
  }

  canTeleportCurrent(): boolean {
    const sc = this.activeWorm?.bodyScale || 1;
    return this.terrain.canTeleportTo(this.targetX, this.targetY, this.waterY, sc);
  }

  canUse(team: 0 | 1, w: WeaponId): boolean {
    if (this.mutators.has('roulette')) {
      return w === this.rouletteWeapon;
    }
    if (this.stage) {
      const allowed = team === 0 ? this.stage.unlockedWeapons : (this.stage.enemyWeapons ?? this.stage.unlockedWeapons);
      if (!allowed.includes(w)) return false;
    }
    if (this.playRule === 'cards' && team === this.activeTeam) {
      if (
        w === 'jetpack' &&
        this.jetActivatedThisTurn &&
        (this.activeWorm?.fuel ?? 0) > 0
      ) {
        return true;
      }
      if (w === 'rope' && this.ropeActivatedThisTurn) {
        return true;
      }
      return this.cardHand.includes(w) && this.cardMana >= CARD_COSTS[w];
    }
    if (this.scavengeMode) {
      const [primary, util] = this.teamLoadouts[team];
      if (w === primary) return true;
      if (
        w === 'jetpack' &&
        this.jetActivatedThisTurn &&
        this.activeTeam === team &&
        (this.activeWorm?.fuel ?? 0) > 0
      ) {
        return true;
      }
      if (w === 'rope' && this.ropeActivatedThisTurn && this.activeTeam === team) {
        return true;
      }
      if (w === util || this.teamPickupSlots[team].includes(w)) {
        return (this.ammo[team][w] ?? 0) > 0;
      }
      return false;
    }
    if (WEAPONS[w].ammo < 0) return true;
    if (
      w === 'jetpack' &&
      this.jetActivatedThisTurn &&
      this.activeTeam === team &&
      (this.activeWorm?.fuel ?? 0) > 0
    ) {
      return true;
    }
    if (w === 'rope' && this.ropeActivatedThisTurn && this.activeTeam === team) {
      return true;
    }
    return this.ammo[team][w] > 0;
  }

  ammoLeft(team: 0 | 1, w: WeaponId): number {
    if (this.mutators.has('roulette') && w === this.rouletteWeapon) return -1;
    if (this.scavengeMode) {
      if (w === this.teamLoadouts[team][0]) return -1;
      return Math.max(0, this.ammo[team][w] ?? 0);
    }
    if (WEAPONS[w].ammo < 0) return -1;
    return this.ammo[team][w];
  }

  refillAllAmmo(): void {
    for (const t of [0, 1] as const) {
      for (const id of WEAPON_IDS) {
        const base = WEAPONS[id].ammo;
        this.ammo[t][id] = base < 0 ? -1 : Math.max(this.ammo[t][id], base + 2, 3);
      }
    }
    if (this.activeWorm) {
      this.activeWorm.fuel = 100;
    }
  }

  triggerWaterRise(): void {
    this.waterTargetY = Math.min(23.5, this.waterTargetY + 1.4);
    this.pendingEvents.push({ type: 'waterRise', waterY: this.waterTargetY });
    this.pendingEvents.push({
      type: 'banner',
      text: CALLOUTS.water_rise,
      tone: 'blue',
    });
  }

  spawnSupplyCrate(): Crate | null {
    const spans = this.terrain.collectStandSpans(this.waterTargetY + 0.9);
    if (spans.length === 0) return null;
    const span = this.rng.pick(spans);
    const x = this.rng.range(span.x0, span.x1);
    const kind: 'heal' | 'ammo' = this.rng.chance(0.42) ? 'heal' : 'ammo';
    const allFinite: WeaponId[] = [
      'cluster',
      'banana',
      'holy',
      'dynamite',
      'sheep',
      'petrol',
      'blowtorch',
      'drill',
      'girder',
      'rope',
      'teleport',
      'airstrike',
      'jetpack',
    ];
    const allowedFinite = this.stage
      ? allFinite.filter((id) => this.stage!.unlockedWeapons.includes(id))
      : allFinite;
    const pool = allowedFinite.length > 0 ? allowedFinite : ['banana', 'dynamite', 'airstrike', 'jetpack'] as WeaponId[];
    const weapon = kind === 'ammo' ? this.rng.pick(pool) : undefined;
    const crate: Crate = {
      id: this.nextEntityId++,
      kind,
      weapon,
      x,
      y: this.terrain.worldH - 0.8,
      vy: -3.2,
      chute: true,
      alive: true,
    };
    this.crates.push(crate);
    this.pendingEvents.push({
      type: 'crate',
      kind,
      picked: false,
      weapon,
      x,
      y: crate.y,
    });
    this.pendingEvents.push({
      type: 'banner',
      text: kind === 'heal' ? CALLOUTS.crate_heal : CALLOUTS.crate_ammo,
      tone: 'gold',
    });
    return crate;
  }

  /** 返回当前虫子瞄准方向前 ~8 个采样点（含当前风力与重力，只画起始段弧线） */
  previewArc(power?: number, steps = 8, dt = 0.062): Array<{ x: number; y: number }> {
    const w = this.activeWorm;
    if (!w || this.phase !== 'turn') return [];

    const spec = WEAPONS[this.weapon];
    const dx = w.facing * Math.cos(w.aim);
    const dy = Math.sin(w.aim);
    const ox = w.x + dx * 0.42;
    const oy = w.y + 0.55;
    const pts: Array<{ x: number; y: number }> = [];

    // 拉弓弹射模式预备飞跃时，轨迹珠预览角色自身的弹射落点弧线
    if (this.moveStyle === 'sling' && this.slingLeapArmed && this.slingLeapsLeft > 0) {
      const p = clamp(
        power ?? (this.charging ? Math.max(0.16, this.charge) : 0.58),
        0.1,
        1
      );
      const spd = 7.2 + p * 11.6;
      let x = w.x + dx * 0.25;
      let y = w.y + 0.45;
      let vx = dx * spd;
      let vy = Math.max(3.2, dy * spd);
      const grav = this.effectiveGravity(SIM_CFG.gravity);
      for (let i = 0; i < steps + 3; i++) {
        pts.push({ x, y });
        vy -= grav * dt;
        vx += this.wind * 1.4 * dt;
        const nx = x + vx * dt;
        const ny = y + vy * dt;
        if (this.terrain.solidWorld(nx, ny) || ny <= this.waterY) {
          pts.push({ x: nx, y: ny });
          break;
        }
        x = nx;
        y = ny;
      }
      return pts;
    }

    if (spec.charge) {
      const p = clamp(
        power ?? (this.charging ? Math.max(CHARGE_MIN, this.charge) : 0.45),
        CHARGE_MIN,
        1
      );
      const spd = calcLaunchSpeed(spec, p);
      let x = ox;
      let y = oy;
      let vx = dx * spd;
      let vy = dy * spd;
      const grav = this.effectiveGravity(spec.grav);
      const windAcc = this.effectiveWindAccel();

      for (let i = 0; i < steps; i++) {
        pts.push({ x, y });
        vy -= grav * dt;
        vx += this.wind * windAcc * spec.windK * dt;
        const nx = x + vx * dt;
        const ny = y + vy * dt;
        if (this.terrain.solidWorld(nx, ny) || ny <= this.waterY) {
          pts.push({ x: nx, y: ny });
          break;
        }
        x = nx;
        y = ny;
      }
      return pts;
    }

    if (this.weapon === 'rope') {
      const ray = this.terrain.raycast(w.x, w.y + 0.52, dx, dy, 14.5);
      const maxD = ray.hit ? ray.dist : 14.5;
      const n = Math.max(2, steps);
      for (let i = 0; i < n; i++) {
        const d = (maxD * i) / (n - 1);
        pts.push({ x: w.x + dx * d, y: w.y + 0.52 + dy * d });
      }
      return pts;
    }

    if (this.weapon === 'drill') {
      const n = Math.min(6, Math.max(2, steps));
      for (let i = 0; i < n; i++) {
        const d = (3.8 * i) / (n - 1);
        pts.push({ x: w.x, y: Math.max(this.waterY + 0.2, w.y - d) });
      }
      return pts;
    }

    if (this.weapon === 'shotgun') {
      const ray = this.terrain.raycast(ox, oy, dx, dy, 6.0);
      const maxD = ray.hit ? ray.dist : 6.0;
      const n = Math.max(2, steps);
      for (let i = 0; i < n; i++) {
        const d = (maxD * i) / (n - 1);
        pts.push({ x: ox + dx * d, y: oy + dy * d });
      }
      return pts;
    }

    if (this.weapon === 'bat') {
      const n = Math.min(5, Math.max(2, steps));
      for (let i = 0; i < n; i++) {
        const d = (1.95 * i) / (n - 1);
        pts.push({ x: ox + dx * d, y: oy + dy * d });
      }
      return pts;
    }

    if (this.weapon === 'firepunch') {
      const n = Math.min(5, Math.max(2, steps));
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        pts.push({ x: w.x + w.facing * (0.35 + t * 0.65), y: w.y + 0.5 + t * 2.2 });
      }
      return pts;
    }

    if (this.weapon === 'blowtorch') {
      const da = clamp(w.aim, -0.55, 0.65);
      const tdx = w.facing * Math.cos(da);
      const tdy = Math.sin(da);
      const n = Math.min(6, Math.max(2, steps));
      for (let i = 0; i < n; i++) {
        const d = (4.2 * i) / (n - 1);
        pts.push({ x: w.x + tdx * d, y: w.y + 0.5 + tdy * d });
      }
      return pts;
    }

    return pts;
  }

  /** 全程精确弹道预演：一直模拟到碰撞地形、海面、敌方角色或油桶为止，返回真实落点与锁敌状态 */
  previewFullArc(
    power?: number,
    maxTime = 5.4,
    _dt = 1 / 60,
  ): { pts: Array<{ x: number; y: number }>; impacted: boolean; hitEnemy: boolean } {
    const w = this.activeWorm;
    if (!w || this.phase !== 'turn') return { pts: [], impacted: false, hitEnemy: false };

    const spec = WEAPONS[this.weapon];
    const dx = w.facing * Math.cos(w.aim);
    const dy = Math.sin(w.aim);
    const ox = w.x + dx * 0.44;
    const oy = w.y + 0.55;
    const pts: Array<{ x: number; y: number }> = [];
    const p = clamp(power ?? (this.charging ? Math.max(CHARGE_MIN, this.charge) : 0.45), CHARGE_MIN, 1);
    const spd = calcLaunchSpeed(spec, p);

    // 采用与 stepProjs 完全一致的 1/60s 物理子步长与弹跳手雷真实弧面法线弹跳引信！
    const dt = 1 / 60;
    const isBounceTimed =
      this.weapon === 'grenade' ||
      this.weapon === 'cluster' ||
      this.weapon === 'banana' ||
      this.weapon === 'holy';
    const maxFuse = FUSE_WEAPONS.has(this.weapon)
      ? this.grenadeFuse
      : this.weapon === 'holy'
        ? (spec.fuse ?? 3.0) + 1.4
        : maxTime;
    const bounceRest = spec.bounce ?? 0.58;
    let fuseLeft = maxFuse;

    let x = ox;
    let y = oy;
    let vx = dx * spd;
    let vy = dy * spd;
    const grav = this.effectiveGravity(spec.grav);
    const windAcc = this.effectiveWindAccel();
    const maxSteps = Math.max(12, Math.ceil(Math.min(maxTime, maxFuse + 0.05) / dt));

    const checkSplashHit = (ix: number, iy: number): boolean => {
      const hitR = spec.radius * 0.92;
      for (const other of this.worms) {
        if (!other.alive || other.team === w.team) continue;
        const bSc = other.bodyScale || 1;
        if (Math.hypot(ix - other.x, iy - (other.y + 0.5 * bSc)) <= hitR) return true;
      }
      for (const b of this.barrels) {
        if (b.alive && Math.hypot(ix - b.x, iy - (b.y + 0.45)) <= hitR) return true;
      }
      return false;
    };

    for (let i = 0; i < maxSteps; i++) {
      if (i % 2 === 0) pts.push({ x, y });
      fuseLeft -= dt;
      const age = maxFuse - fuseLeft;

      vy -= grav * dt;
      vx += this.wind * windAcc * spec.windK * dt;
      let nx = x + vx * dt;
      let ny = y + vy * dt;

      if (ny <= this.waterY) {
        pts.push({ x: nx, y: this.waterY });
        return { pts, impacted: true, hitEnemy: false };
      }

      if (Math.abs(nx) > this.terrain.halfW + 6) {
        pts.push({ x: nx, y: ny });
        return { pts, impacted: false, hitEnemy: false };
      }

      if (isBounceTimed) {
        if (this.terrain.solidWorld(nx, ny)) {
          const { nx: gx, ny: gy } = this.terrain.normalWorld((x + nx) * 0.5, (y + ny) * 0.5);
          const vn = vx * gx + vy * gy;
          if (vn < 0) {
            const tx = -gy;
            const ty = gx;
            const vt = vx * tx + vy * ty;
            const bounce = Math.abs(vn) > 1.3 ? bounceRest : 0.15;
            const tang = this.weapon === 'banana' ? 0.9 : this.weapon === 'holy' ? 0.72 : 0.82;
            vx = -vn * bounce * gx + vt * tang * tx;
            vy = -vn * bounce * gy + vt * tang * ty;
          } else {
            vx = -vx * 0.5;
            vy = -vy * 0.5;
          }
          nx = x;
          ny = y;
          for (let k = 0; k < 12 && this.terrain.solidWorld(nx, ny); k++) {
            nx += gx * 0.03;
            ny += gy * 0.03;
          }
        } else if (Math.abs(vy) < 0.7 && this.terrain.solidWorld(nx, ny - 0.07)) {
          const { nx: gx, ny: gy } = this.terrain.normalWorld(nx, ny - 0.04);
          vx += gx * 3.5 * dt;
          vx *= Math.max(0, 1 - (gy > 0.92 ? 6.5 : 2.5) * dt);
        }
        x = nx;
        y = ny;
        if (fuseLeft <= 0) {
          pts.push({ x, y });
          return { pts, impacted: true, hitEnemy: checkSplashHit(x, y) };
        }
        continue;
      }

      const hitSolid = this.terrain.solidWorld(nx, ny);
      let hitEntity = false;
      if (age > 0.11) {
        for (const other of this.worms) {
          if (!other.alive) continue;
          if (other.id === w.id && age < 0.25) continue;
          const bSc = other.bodyScale || 1;
          if (Math.hypot(nx - other.x, ny - (other.y + 0.5 * bSc)) < 0.48 * Math.max(1, bSc * 0.88)) {
            hitEntity = true;
            break;
          }
        }
        if (!hitEntity) {
          for (const b of this.barrels) {
            if (b.alive && Math.hypot(nx - b.x, ny - (b.y + 0.45)) < 0.46) {
              hitEntity = true;
              break;
            }
          }
        }
      }

      if (hitSolid || hitEntity || fuseLeft <= 0) {
        const bx = hitSolid ? x : nx;
        const by = hitSolid ? y : ny;
        pts.push({ x: bx, y: by });
        return { pts, impacted: true, hitEnemy: checkSplashHit(bx, by) || hitEntity };
      }

      x = nx;
      y = ny;
    }

    return { pts, impacted: false, hitEnemy: false };
  }

  /** 推进物理与回合状态机（支持 AI 自动代打与固定最大子步防穿模） */
  step(dt: number, intent?: TurnIntent | null): WormEv[] {
    const events: WormEv[] = [];
    if (this.pendingEvents.length > 0) {
      events.push(...this.pendingEvents);
      this.pendingEvents.length = 0;
    }
    if (dt <= 0 || this.phase === 'over') return events;

    const clampedDt = Math.min(dt, 0.25);
    const maxSub = 1 / 60;
    const subCount = Math.max(1, Math.ceil(clampedDt / maxSub));
    const subDt = clampedDt / subCount;

    for (let s = 0; s < subCount; s++) {
      if ((this.phase as Phase) === 'over') break;
      let stepIntent: TurnIntent;
      const hasManualAction =
        intent != null &&
        (intent.fireRelease ||
          intent.charging ||
          intent.cancelCharge ||
          intent.chargeLevel !== undefined ||
          intent.aimDirect !== undefined ||
          intent.slingAim !== undefined ||
          intent.tapMoveX !== undefined ||
          intent.toggleLeap ||
          intent.pickCardIdx !== undefined ||
          intent.endTurn ||
          intent.jump ||
          intent.backflip ||
          intent.toggleJet ||
          intent.cycleOption ||
          intent.selectWeapon !== undefined ||
          intent.targetX !== undefined ||
          intent.targetY !== undefined ||
          intent.girderAngleIdx !== undefined ||
          intent.girderLong !== undefined ||
          intent.activateGadget ||
          Math.abs(intent.moveX) > 0.01 ||
          Math.abs(intent.aimY) > 0.01);

      const useAi =
        !hasManualAction &&
        (this.mode === 'bot' || (this.mode === 'ai' && this.activeTeam === 1));

      if (useAi) {
        stepIntent = this.ai.think(this, subDt);
      } else if (intent) {
        if (s === 0) {
          stepIntent = intent;
        } else {
          // 边沿触发键仅在首个子步生效，防止大 dt 下重复翻转
          stepIntent = {
            moveX: intent.moveX,
            aimY: intent.aimY,
            jump: false,
            backflip: false,
            charging: intent.charging,
            chargeLevel: intent.chargeLevel,
            cancelCharge: false,
            fireRelease: false,
            firePower: intent.firePower,
            targetX: intent.targetX,
            targetY: intent.targetY,
            aimDirect: intent.aimDirect,
            slingAim: intent.slingAim,
          };
        }
      } else {
        stepIntent = emptyIntent();
      }

      this.stepOnce(subDt, stepIntent, events);
    }

    return events;
  }

  private stepOnce(dt: number, intent: TurnIntent, evs: WormEv[]): void {
    this.matchTime += dt;
    if (this.postBoomHoldT > 0) {
      this.postBoomHoldT = Math.max(0, this.postBoomHoldT - dt);
    }

    // 推入由外部辅助方法产生的缓存事件
    if (this.pendingEvents.length > 0) {
      evs.push(...this.pendingEvents);
      this.pendingEvents.length = 0;
    }

    // 1. 海水平滑上涨
    if (this.waterY < this.waterTargetY) {
      this.waterY = Math.min(this.waterTargetY, this.waterY + 1.8 * dt);
    }

    // 2. 处理行动虫控制输入（turn 或 retreat 阶段）
    if (this.phase === 'turn') {
      const actor = this.activeWorm;
      if (actor && (actor.drillT ?? 0) > 0) {
        this.stepBlowtorch(actor, dt, intent, evs);
      } else if (actor && (actor.pneumaticT ?? 0) > 0) {
        this.stepPneumaticDrill(actor, dt, intent, evs);
      } else {
        this.handleTurnInput(dt, intent, evs);
      }
    } else if (this.phase === 'retreat') {
      this.handleRetreatInput(dt, intent, evs);
    }

    // 3. 更新错峰链爆、抛射物、地面残火、油桶、地雷、补给箱、明牌武器、地热气柱与全部虫体物理
    this.stepPendingExplosions(dt, evs);
    this.stepProjs(dt, evs);
    this.stepFires(dt, evs);
    this.stepBarrels(dt, evs);
    this.stepMines(dt, evs);
    this.stepCrates(dt, evs);
    this.stepGroundLoots(dt, evs);
    this.stepGeyserZones(dt, evs);
    this.stepWorms(dt, evs);

    // 4. 阶段计时与流转
    if (this.phase === 'turn') {
      const actor = this.activeWorm;
      if (!actor || !actor.alive || actor.pendingDeath) {
        this.enterSettle();
        return;
      }
      // 百战天虫原版核心规则：行动角色在本回合中因摔伤/踩雷/灼烧/自爆受创，立即丧失控制权并结束本回合！
      if (this.turnLossTriggered) {
        this.turnLossTriggered = false;
        evs.push({ type: 'turnLoss', wormId: actor.id, x: actor.x, y: actor.y });
        evs.push({ type: 'banner', text: CALLOUTS.turn_loss, tone: 'red' });
        this.enterSettle();
        return;
      }
      // 若场上某一队已经全灭，立即进入结算收尾
      if (this.hasTeamWiped()) {
        this.enterSettle();
        return;
      }
      this.turnTimer -= dt;
      if (this.turnTimer <= 0) {
        if (this.charging && WEAPONS[this.weapon].charge) {
          this.fireActiveWeapon(actor, Math.max(CHARGE_MIN, this.charge), evs);
        } else if (this.wegoQueued) {
          const q = this.wegoQueued;
          this.wegoQueued = null;
          const w0 = this.worms[q.wormId];
          if (w0 && w0.alive) {
            w0.facing = q.facing;
            w0.aim = q.aim;
            this.spawnWeaponAction(
              w0,
              q.weapon,
              q.power,
              q.grenadeFuse,
              q.strikeDir,
              q.targetX,
              evs
            );
          }
          actor.jetpack = false;
          actor.parachute = false;
          if (actor.rope) actor.rope.active = false;
          this.enterRetreat();
        } else {
          actor.jetpack = false;
          actor.parachute = false;
          if (actor.rope) actor.rope.active = false;
          actor.drillT = 0;
          actor.pneumaticT = 0;
          this.enterSettle();
        }
      }
    } else if (this.phase === 'retreat') {
      const actor = this.activeWorm;
      this.turnTimer -= dt;
      if (!actor || !actor.alive || actor.pendingDeath || actor.sliding || this.hasTeamWiped()) {
        this.enterSettle();
        return;
      }
      // 暴走自爆鸡跑动期间保持撤离操控窗口以便手动随时引爆
      const hasOwnedSheep = this.projs.some(
        (p) => p.kind === 'sheep' && p.ownerId === actor.id
      );
      if (hasOwnedSheep && this.turnTimer < 0.35) {
        this.turnTimer = 0.35;
      }
      // 仅纯自动 bot 对轰且无活跃炸药时缩短空等，玩家实战完整保留撤离躲掩体时间！
      if (this.mode === 'bot') {
        const hasLiveExplosive =
          this.projs.length > 0 ||
          this.pendingExplosions.length > 0 ||
          this.mines.some((m) => m.alive && m.triggered);
        if (!hasLiveExplosive && this.turnTimer > 0.45) {
          this.turnTimer = 0.45;
        }
      }
      if (this.turnTimer <= 0) {
        this.enterSettle();
      }
    } else if (this.phase === 'settle') {
      this.settleTotalT += dt;
      const busy =
        this.postBoomHoldT > 0 ||
        this.projs.length > 0 ||
        this.pendingExplosions.length > 0 ||
        this.fires.length > 0 ||
        this.worms.some((w) => w.alive && (!w.grounded || w.sliding || w.skid || (w.getupT ?? 0) > 0)) ||
        this.barrels.some((b) => b.alive && Math.hypot(b.vx, b.vy) > 0.25) ||
        this.mines.some(
          (m) => m.alive && (m.triggered || Math.hypot(m.vx, m.vy) > 0.25)
        ) ||
        Math.abs(this.waterY - this.waterTargetY) > 0.02;

      if (!busy || this.settleTotalT > 11.0) {
        this.settleCalmT += dt;
        if (this.settleCalmT >= 0.22 || this.settleTotalT > 11.0) {
          const hasTurnDamage = this.worms.some(
            (w) => (w.turnDmg ?? 0) > 0 || (w.alive && w.pendingDeath)
          );
          if (hasTurnDamage) {
            this.enterDamagePhase(evs);
          } else {
            if (this.turnFiredAttack && this.turnDealtEnemyDmg === 0) {
              const a = this.activeWorm;
              if (a && a.alive) {
                evs.push({ type: 'bark', wormId: a.id, kind: 'miss' });
              }
            }
            this.finishTurnOrMatch(evs);
          }
        }
      } else {
        this.settleCalmT = 0;
      }
    } else if (this.phase === 'damage') {
      this.damagePhaseT -= dt;
      if (!this.knockoutsResolved && this.damagePhaseT <= SIM_CFG.damagePhaseSec * 0.45) {
        this.knockoutsResolved = true;
        this.resolvePendingDeaths(evs);
      }
      if (this.damagePhaseT <= 0) {
        const extraBusy =
          this.pendingExplosions.length > 0 ||
          this.fires.length > 0 ||
          this.worms.some((w) => w.alive && (!w.grounded || w.sliding || w.pendingDeath));
        if (extraBusy && this.settleTotalT < 13.0) {
          this.phase = 'settle';
          this.settleCalmT = 0;
        } else {
          if (!this.knockoutsResolved) {
            this.knockoutsResolved = true;
            this.resolvePendingDeaths(evs);
          }
          this.finishTurnOrMatch(evs);
        }
      }
    }
  }

  private handleTurnInput(dt: number, intent: TurnIntent, evs: WormEv[]): void {
    const w = this.activeWorm;
    if (!w) return;

    // 主动结束当前回合（如抽牌模式提前收手）
    if (intent.endTurn) {
      w.jetpack = false;
      w.parachute = false;
      if (w.rope) w.rope.active = false;
      w.moveGoalX = null;
      this.enterSettle();
      return;
    }

    // 走近海岛奇观机关一键免费激活（绝不消耗本回合开火权！）
    if (intent.activateGadget) {
      const nearG = this.findNearbyReadyGadget(w);
      if (nearG) {
        this.triggerGadget(nearG, w.team, false, evs);
      }
    }

    // 抽牌连招模式按手牌索引选牌
    if (
      this.playRule === 'cards' &&
      intent.pickCardIdx !== undefined &&
      intent.pickCardIdx >= 0 &&
      intent.pickCardIdx < this.cardHand.length
    ) {
      const card = this.cardHand[intent.pickCardIdx];
      if (this.canUse(w.team, card)) {
        this.weapon = card;
        this.charging = false;
        this.charge = 0;
        this.nonChargeConsumed = false;
      }
    }

    // 切换武器（猎枪已开第一发且剩 1 发时锁定猎枪完成二连射；喷气/钩绳/降落伞悬空中切出可空投武器可保持悬空！）
    if (
      intent.selectWeapon &&
      intent.selectWeapon !== this.weapon &&
      !(this.weapon === 'shotgun' && this.shotsLeft === 1)
    ) {
      if (this.canUse(w.team, intent.selectWeapon)) {
        this.weapon = intent.selectWeapon;
        this.charging = false;
        this.charge = 0;
        this.nonChargeConsumed = false;
        const keepAirborne = JETPACK_DROP_WEAPONS.has(this.weapon);
        if (this.weapon !== 'jetpack' && !keepAirborne && w.jetpack) {
          w.jetpack = false;
        }
        if (this.weapon !== 'rope' && !keepAirborne && w.rope?.active) {
          w.rope.active = false;
        }
        if (this.weapon !== 'parachute' && !keepAirborne && w.parachute) {
          w.parachute = false;
        }
        if (this.weapon === 'airstrike') {
          this.targetX = this.findInitialTargetX(w.team);
        } else if (this.weapon === 'girder') {
          this.targetX = clamp(w.x + w.facing * 2.6, -this.terrain.halfW + 2.5, this.terrain.halfW - 2.5);
          this.targetY = clamp(w.y + 1.6, this.waterY + 1.2, this.terrain.worldH - 2.0);
        } else if (this.weapon === 'teleport') {
          const tx = clamp(w.x + w.facing * 6.5, -this.terrain.halfW + 2, this.terrain.halfW - 2);
          const sy = this.terrain.surfaceY(tx);
          this.targetX = tx;
          this.targetY = clamp(sy > this.waterY + 0.8 ? sy + 0.25 : w.y + 2.2, this.waterY + 1.2, this.terrain.worldH - 2.0);
        }
      }
    }

    // 拉弓弹射模式切换「飞跃自身 / 武器发射」
    if (intent.toggleLeap && this.moveStyle === 'sling' && this.slingLeapsLeft > 0) {
      this.slingLeapArmed = !this.slingLeapArmed;
    }

    // 副按钮调节（手雷/破片/香蕉引信 1..5 秒 / 空袭轰炸方向 / 战术钢梁 6 档倾角×长短切换）
    if (intent.cycleOption) {
      if (FUSE_WEAPONS.has(this.weapon)) {
        this.grenadeFuse = (this.grenadeFuse % 5) + 1;
      } else if (this.weapon === 'airstrike') {
        this.strikeDir = this.strikeDir === 1 ? -1 : 1;
      } else if (this.weapon === 'girder') {
        const nextIdx = (this.girderAngleIdx + 1) % GIRDER_ANGLES_DEG.length;
        if (nextIdx === 0) this.girderLong = !this.girderLong;
        this.girderAngleIdx = nextIdx;
      }
    }

    if (intent.girderAngleIdx !== undefined) {
      this.girderAngleIdx =
        ((intent.girderAngleIdx % GIRDER_ANGLES_DEG.length) + GIRDER_ANGLES_DEG.length) %
        GIRDER_ANGLES_DEG.length;
    }
    if (intent.girderLong !== undefined) {
      this.girderLong = intent.girderLong;
    }

    // 空袭 / 钢梁 / 定点传送目标坐标设定
    if (intent.targetX !== undefined) {
      this.targetX = clamp(intent.targetX, -this.terrain.halfW + 1.2, this.terrain.halfW - 1.2);
    }
    if (intent.targetY !== undefined) {
      this.targetY = clamp(intent.targetY, this.waterY + 0.4, this.terrain.worldH - 1.2);
    }

    const isCursorTool =
      this.weapon === 'airstrike' || this.weapon === 'girder' || this.weapon === 'teleport';

    // 全岛不限距点地走位：点哪跑到哪，无距离上限，断崖自动刹停！
    if (
      intent.tapMoveX !== undefined &&
      this.moveStyle === 'tap' &&
      !w.jetpack &&
      !w.parachute &&
      !w.rope?.active &&
      !isCursorTool
    ) {
      w.moveGoalX = clamp(intent.tapMoveX, -this.terrain.halfW + 1.2, this.terrain.halfW - 1.2);
    }

    // 百战天虫独立调角滑杆 / 量角器锁角输入（纯粹定角，绝不触发蓄力或打断走位节奏）
    if (intent.aimDirect) {
      if (intent.aimDirect.facing !== undefined) {
        w.facing = intent.aimDirect.facing;
      }
      w.aim = clamp(intent.aimDirect.aim, AIM_MIN, AIM_MAX);
    }

    // 愤怒的小鸟式全向拉弓直瞄输入（保留兼容实验室模式）
    if (intent.slingAim) {
      w.moveGoalX = null;
      w.facing = intent.slingAim.facing;
      w.aim = clamp(intent.slingAim.aim, AIM_MIN, AIM_MAX);
      if (intent.charging) {
        this.charging = true;
        this.charge = clamp(intent.slingAim.power, CHARGE_MIN, 1);
      }
    }

    // 喷气背囊快捷开关
    if (intent.toggleJet) {
      this.toggleJetpack(w, evs);
    }

    // 1) 忍者钩绳单摆悬吊操控（支持左右荡力加速、上下收放绳长、跳跃弹射脱钩、悬空投弹）
    if (w.rope?.active) {
      this.stepRopeControl(w, dt, intent, evs);
    }
    // 2) 喷气背囊飞行操控（不结束回合）
    else if (w.jetpack) {
      if (Math.abs(intent.moveX) > 0.01) {
        w.facing = intent.moveX > 0 ? 1 : -1;
        w.vx = clamp(w.vx + intent.moveX * 22 * dt, -8.5, 8.5);
      } else {
        w.vx *= Math.max(0, 1 - 3.5 * dt);
      }

      const thrustUp = intent.aimY > 0.05 || intent.jump;
      if (thrustUp) {
        w.vy = clamp(w.vy + 36 * dt, -6.0, 9.0);
      } else if (intent.aimY < -0.1) {
        w.vy = clamp(w.vy - 10 * dt, -8.0, 8.0);
      } else {
        // 悬停微降
        w.vy = clamp(w.vy - SIM_CFG.gravity * 0.22 * dt, -2.4, 8.0);
      }
      w.grounded = false;

      const burn =
        (Math.abs(intent.moveX) > 0.05 || thrustUp ? 22 : 8) * dt;
      w.fuel = Math.max(0, w.fuel - burn);
      if (w.fuel <= 0) {
        w.jetpack = false;
      }
    }
    // 3) 顺风降落伞缓降操控（风偏飘移 + 左右微控，落地自动收伞零摔伤不丢回合）
    else if (w.parachute) {
      this.stepParachuteControl(w, dt, intent);
    } else if (!w.sliding) {
      // 常规、光标定位类道具或点地翻滚地面操控
      if (isCursorTool) {
        if (Math.abs(intent.moveX) > 0.01 && intent.targetX === undefined) {
          this.targetX = clamp(
            this.targetX + intent.moveX * 12 * dt,
            -this.terrain.halfW + 1.5,
            this.terrain.halfW - 1.5
          );
        }
        if ((this.weapon === 'girder' || this.weapon === 'teleport') && Math.abs(intent.aimY) > 0.01 && intent.targetY === undefined) {
          this.targetY = clamp(
            this.targetY + intent.aimY * 11 * dt,
            this.waterY + 0.5,
            this.terrain.worldH - 1.5
          );
        }
      } else if (!this.charging) {
        if (w.moveGoalX !== null && this.moveStyle === 'tap') {
          this.stepTapAutoMove(w, dt, evs);
          if (Math.abs(intent.moveX) > 0.05) {
            w.moveGoalX = null;
          }
        } else if (this.moveStyle !== 'sling') {
          this.applyWalkAndJump(w, dt, intent, evs);
        }
      }

      if (!isCursorTool && !intent.slingAim && Math.abs(intent.aimY) > 0.005) {
        w.aim = clamp(w.aim + intent.aimY * 1.65 * dt, AIM_MIN, AIM_MAX);
      }
    }

    // 拉弓弹射模式预备飞跃时：松开拉弓直接发射角色自身！
    if (this.moveStyle === 'sling' && this.slingLeapArmed && this.slingLeapsLeft > 0) {
      if (intent.fireRelease) {
        const p = clamp(
          intent.firePower > 0 ? intent.firePower : Math.max(0.2, this.charge),
          0.12,
          1
        );
        this.charging = false;
        this.charge = 0;
        this.launchSelfLeap(w, p, evs);
      } else if (intent.charging && !intent.slingAim) {
        this.charging = true;
        this.charge = Math.min(1, this.charge + 0.85 * dt);
      }
      return;
    }

    // 显式取消蓄力（手指滑出开火按钮外松手 / Esc / 右键）：安全清空蓄力态且绝不误发射！
    if (intent.cancelCharge) {
      this.charging = false;
      this.charge = 0;
      this.nonChargeConsumed = false;
      return;
    }

    // 武器蓄力与开火处理（原版百战天虫单向渐蓄 + 满格自动发射 + 悬空快捷空投）
    const spec = WEAPONS[this.weapon];
    const airborneDrop =
      (w.jetpack || !!w.rope?.active || !!w.parachute) &&
      JETPACK_DROP_WEAPONS.has(this.weapon);
    if (spec.charge && !airborneDrop) {
      if (intent.fireRelease) {
        const p = clamp(
          intent.firePower > 0 ? intent.firePower : Math.max(CHARGE_MIN, this.charge),
          CHARGE_MIN,
          1
        );
        this.charging = false;
        this.charge = 0;
        this.fireActiveWeapon(w, p, evs);
      } else if (intent.charging && this.canUse(w.team, this.weapon)) {
        this.charging = true;
        if (intent.chargeLevel !== undefined) {
          this.charge = clamp(intent.chargeLevel, CHARGE_MIN, 1);
          if (this.charge >= 0.998) {
            this.charging = false;
            this.charge = 0;
            this.fireActiveWeapon(w, 1, evs);
          }
        } else if (!intent.slingAim) {
          this.charge = Math.min(1, this.charge + CHARGE_RATE * dt);
          if (this.charge >= 1) {
            this.charging = false;
            this.charge = 0;
            this.fireActiveWeapon(w, 1, evs);
          }
        }
      } else if (this.charging && !intent.charging) {
        const p = clamp(Math.max(CHARGE_MIN, this.charge), CHARGE_MIN, 1);
        this.charging = false;
        this.charge = 0;
        this.fireActiveWeapon(w, p, evs);
      }
    } else {
      // 非蓄力武器（含悬空空投、钩绳、钢梁、气锤、传送、降落伞）：拉弓模式等松手；经典按键点按即触发
      if (intent.slingAim && !airborneDrop) {
        if (intent.fireRelease) {
          this.charging = false;
          this.charge = 0;
          this.fireActiveWeapon(w, 1, evs);
        }
      } else if (!intent.charging && !intent.fireRelease) {
        this.nonChargeConsumed = false;
      } else if (intent.charging && !this.nonChargeConsumed) {
        this.nonChargeConsumed = true;
        this.fireActiveWeapon(w, 1, evs);
      } else if (intent.fireRelease) {
        if (this.nonChargeConsumed) {
          this.nonChargeConsumed = false;
        } else {
          this.fireActiveWeapon(w, 1, evs);
        }
      }
    }
  }

  private handleRetreatInput(dt: number, intent: TurnIntent, evs: WormEv[]): void {
    const w = this.activeWorm;
    if (!w || w.sliding || w.pendingDeath) return;

    if (intent.endTurn) {
      w.jetpack = false;
      w.parachute = false;
      if (w.rope) w.rope.active = false;
      this.enterSettle();
      return;
    }

    // 暴走自爆鸡手动引爆：撤离期再次按下开火键即刻就地引爆！
    const sheepIdx = this.projs.findIndex(
      (p) => p.kind === 'sheep' && p.ownerId === w.id
    );
    if (sheepIdx >= 0) {
      if (!intent.charging && !intent.fireRelease) {
        this.nonChargeConsumed = false;
      } else if ((intent.fireRelease || intent.charging) && !this.nonChargeConsumed) {
        this.nonChargeConsumed = true;
        const sh = this.projs[sheepIdx];
        this.projs.splice(sheepIdx, 1);
        const sp = WEAPONS.sheep;
        this.explode(sh.x, sh.y + 0.18, sp.radius, sp.dmg, sp.knock, sh.ownerId, evs, 0, 0, 'sheep');
        return;
      }
    }

    // 忍者钩绳空降投弹后，撤离期可继续利用挂绳荡离爆点！
    if (w.rope?.active) {
      this.stepRopeControl(w, dt, intent, evs);
      return;
    }

    // 顺风降落伞空降投弹后，撤离期继续安全缓降飘离！
    if (w.parachute) {
      this.stepParachuteControl(w, dt, intent);
      return;
    }

    // 喷气包空降投弹后，撤离期可继续利用剩余燃料飞离爆点！
    if (w.jetpack && w.fuel > 0) {
      if (Math.abs(intent.moveX) > 0.01) {
        w.facing = intent.moveX > 0 ? 1 : -1;
        w.vx = clamp(w.vx + intent.moveX * 22 * dt, -8.5, 8.5);
      } else {
        w.vx *= Math.max(0, 1 - 3.5 * dt);
      }
      const thrustUp = intent.aimY > 0.05 || intent.jump;
      if (thrustUp) {
        w.vy = clamp(w.vy + 36 * dt, -6.0, 9.0);
      } else if (intent.aimY < -0.1) {
        w.vy = clamp(w.vy - 10 * dt, -8.0, 8.0);
      } else {
        w.vy = clamp(w.vy - SIM_CFG.gravity * 0.22 * dt, -2.4, 8.0);
      }
      w.grounded = false;
      const burn = (Math.abs(intent.moveX) > 0.05 || thrustUp ? 22 : 8) * dt;
      w.fuel = Math.max(0, w.fuel - burn);
      if (w.fuel <= 0) w.jetpack = false;
      return;
    }

    w.jetpack = false;
    this.applyWalkAndJump(w, dt, intent, evs);
  }

  /** 忍者钩绳单摆悬吊操控（左右施加切向荡力、上下收放绳长、按跳跃弹射飞身脱离） */
  private stepRopeControl(
    w: Worm,
    dt: number,
    intent: TurnIntent,
    evs: WormEv[]
  ): void {
    const rp = w.rope;
    if (!rp || !rp.active) return;

    // 跳跃键（或后空翻键）立即松绳并获得百战天虫标志性弹射飞跃！
    if (intent.jump || intent.backflip) {
      rp.active = false;
      w.vx = clamp(w.vx * 1.12 + (Math.abs(intent.moveX) > 0.05 ? Math.sign(intent.moveX) * 1.2 : 0), -12.5, 12.5);
      w.vy = Math.max(w.vy + 2.8, 5.8);
      w.grounded = false;
      w.jumpWindowT = 0;
      evs.push({
        type: 'rope',
        wormId: w.id,
        attached: false,
        ax: rp.ax,
        ay: rp.ay,
        x: w.x,
        y: w.y + 0.45,
      });
      evs.push({ type: 'jump', wormId: w.id, backflip: false });
      return;
    }

    // 上下收放绳长（aimY > 0 收绳上拉，< 0 放绳下降）
    if (Math.abs(intent.aimY) > 0.05) {
      rp.len = clamp(rp.len - intent.aimY * 6.4 * dt, 1.15, 14.5);
    }

    const wy = w.y + 0.45;
    const rx = w.x - rp.ax;
    const ry = wy - rp.ay;
    const dist = Math.hypot(rx, ry) || 0.001;
    // 沿摆弧向右的单位切向量：当人在锚点下方 (ry < 0) 时，(-ry/dist, rx/dist) 的 X 分量 > 0 向右
    const tx = -ry / dist;
    const ty = rx / dist;

    if (Math.abs(intent.moveX) > 0.05) {
      w.facing = intent.moveX > 0 ? 1 : -1;
      const swingForce = intent.moveX * 15.5;
      w.vx = clamp(w.vx + tx * swingForce * dt, -12.5, 12.5);
      w.vy = clamp(w.vy + ty * swingForce * dt, -14.0, 12.5);
    }
    w.grounded = false;
  }

  /** 顺风降落伞缓降操控（随当前风力水平飘移 + 左右微调落点） */
  private stepParachuteControl(w: Worm, dt: number, intent: TurnIntent): void {
    const targetVx = this.wind * 4.4 + intent.moveX * 3.8;
    w.vx += (targetVx - w.vx) * Math.min(1, 5.5 * dt);
    if (Math.abs(intent.moveX) > 0.05) {
      w.facing = intent.moveX > 0 ? 1 : -1;
    }
    w.vy = Math.max(w.vy - this.effectiveGravity(SIM_CFG.gravity) * 0.35 * dt, -2.6);
    w.grounded = false;
  }

  /** 原版百战天虫贴坡分段地面行走：稳重可控（2.55m/s），最大单步攀爬 0.42m 真实体现地形阻隔 */
  private stepGroundWalk(w: Worm, moveInput: number, dt: number): number {
    const sc = w.bodyScale || 1;
    const onIce = this.terrain.isIceAt(w.x, w.y);
    const baseDist = clamp(moveInput, -1, 1) * (onIce ? 3.15 : 2.55) * dt;
    const segs = Math.abs(baseDist) > 0.04 ? 2 : 1;
    const subDx = baseDist / segs;
    let movedTotal = 0;

    for (let s = 0; s < segs; s++) {
      if (!w.grounded) break;
      const prevX = w.x;
      const stepX = clamp(w.x + subDx, -this.terrain.halfW + 0.4, this.terrain.halfW - 0.4);
      if (!this.wormCollides(stepX, w.y, sc)) {
        w.x = stepX;
        // 顺滑贴合圆弧弹坑下坡与矮阶
        let snapped = false;
        for (let drop = 0.025; drop <= 0.52; drop += 0.025) {
          if (this.wormCollides(w.x, w.y - drop, sc)) {
            w.y = w.y - drop + 0.025;
            snapped = true;
            break;
          }
        }
        if (!snapped && !this.wormHasGround(w.x, w.y, sc)) {
          w.grounded = false;
        }
      } else {
        // 原版严格攀爬阈值（<= 0.42m 矮坡可顺滑啃坡，陡阶需前跳/后空翻/钢梁/钩绳登台！）
        let climbed = false;
        for (let climb = 0.025; climb <= 0.42; climb += 0.025) {
          if (
            !this.wormCollides(w.x, w.y + climb, sc) &&
            !this.wormCollides(stepX, w.y + climb, sc)
          ) {
            const slopeRatio = climb / Math.max(0.015, Math.abs(subDx));
            const slopeFactor = slopeRatio > 0.85 ? clamp(1 / Math.hypot(1, slopeRatio * 0.72), 0.58, 0.92) : 1;
            const adjX = w.x + (stepX - w.x) * slopeFactor;
            if (!this.wormCollides(adjX, w.y + climb, sc)) {
              w.x = adjX;
              w.y = w.y + climb;
              for (let settle = 0.025; settle <= climb; settle += 0.025) {
                if (this.wormCollides(w.x, w.y - settle, sc)) {
                  w.y = w.y - settle + 0.025;
                  break;
                }
              }
            } else {
              w.x = stepX;
              w.y = w.y + climb;
            }
            climbed = true;
            break;
          }
        }
        if (!climbed) break;
      }
      movedTotal += Math.abs(w.x - prevX);
    }
    return movedTotal;
  }

  private applyWalkAndJump(
    w: Worm,
    dt: number,
    intent: TurnIntent,
    evs: WormEv[]
  ): void {
    if ((w.getupT ?? 0) > 0 || w.skid || w.pendingDeath) return;

    // 跳跃输入缓冲（落地前 0.10s 内按下跳/后空翻，着地瞬间立即响应不吞键）
    if (intent.backflip) {
      w.backflipBufT = 0.1;
      w.jumpBufT = 0;
    } else if (intent.jump) {
      w.jumpBufT = 0.1;
    } else {
      if ((w.jumpBufT ?? 0) > 0) w.jumpBufT = Math.max(0, (w.jumpBufT ?? 0) - dt);
      if ((w.backflipBufT ?? 0) > 0) w.backflipBufT = Math.max(0, (w.backflipBufT ?? 0) - dt);
    }

    if (Math.abs(intent.moveX) > 0.01) {
      const wantDir: 1 | -1 = intent.moveX > 0 ? 1 : -1;
      if (w.grounded) {
        if (wantDir !== w.facing) {
          // 轻点反方向先原地干脆转身并微顿 0.055s，悬崖边调头不冲海；按住立即迈步！
          w.facing = wantDir;
          w.turnHoldT = 0.055;
        } else if ((w.turnHoldT ?? 0) > 0) {
          w.turnHoldT = Math.max(0, (w.turnHoldT ?? 0) - dt);
        } else {
          const moved = this.stepGroundWalk(w, intent.moveX, dt);
          this.recordFootstepsForEgg(w, moved, evs);
        }
      } else {
        // 喷泉热气流升空滑翔态下开放空中左右微调滑翔，精准控落点飞上高台；常规跳跃维持原版百战抛物线！
        w.facing = wantDir;
        w.turnHoldT = 0;
        if (((w.geyserGlideT ?? 0) > 0 || w.leapFlight) && !w.sliding) {
          w.vx = clamp(w.vx + intent.moveX * 24 * dt, -6.8, 6.8);
        }
      }
    } else {
      w.turnHoldT = 0;
      if (!w.grounded && ((w.geyserGlideT ?? 0) > 0 || w.leapFlight) && !w.sliding) {
        w.vx *= Math.max(0, 1 - 1.4 * dt);
      }
    }

    const moonBoost = this.mutators.has('moon') ? 1.15 : 1;
    const canGroundJump = w.grounded || ((w.coyoteT ?? 0) > 0 && !w.sliding && !w.jetpack);
    if (canGroundJump) {
      if ((w.backflipBufT ?? 0) > 0) {
        // 原版后空翻：微后撤 ~0.95m、高跳 ~2.10m 专供翻上头顶高台
        w.vx = -w.facing * 1.15;
        w.vy = 9.6 * moonBoost;
        w.grounded = false;
        w.coyoteT = 0;
        w.jumpBufT = 0;
        w.backflipBufT = 0;
        w.jumpWindowT = 0;
        evs.push({ type: 'jump', wormId: w.id, backflip: true });
      } else if ((w.jumpBufT ?? 0) > 0) {
        const moveDir = Math.abs(intent.moveX) > 0.01 ? (intent.moveX > 0 ? 1 : -1) : 0;
        if (moveDir !== 0) {
          // 配合左右方向输入前跳：紧凑扎实跨沟 ~2.25m、高 ~0.87m，绝不发飘飞海
          w.facing = moveDir;
          w.vx = moveDir * 4.0;
          w.vy = 6.2 * moonBoost;
        } else {
          // 无方向输入：原地竖直起跳（~0.99m 高），不默认往前冲坠崖
          w.vx = 0;
          w.vy = 6.6 * moonBoost;
        }
        w.grounded = false;
        w.coyoteT = 0;
        w.jumpBufT = 0;
        w.jumpWindowT = 0.28;
        evs.push({ type: 'jump', wormId: w.id, backflip: false });
      }
    } else if (
      !w.sliding &&
      !w.jetpack &&
      (w.jumpWindowT ?? 0) > 0 &&
      (intent.jump || intent.backflip)
    ) {
      // 单键跳跃双击后空翻：起跳升空初段 0.28s 内再次点按跳跃，收住前冲转为原版高抛后空翻！
      w.vx = -w.facing * 1.2;
      w.vy = 9.6 * moonBoost;
      w.jumpWindowT = 0;
      w.jumpBufT = 0;
      w.backflipBufT = 0;
      evs.push({ type: 'jump', wormId: w.id, backflip: true });
    }
  }

  private toggleJetpack(w: Worm, evs: WormEv[]): void {
    if (w.jetpack) {
      w.jetpack = false;
      return;
    }
    if (this.jetActivatedThisTurn) {
      if (w.fuel > 0) {
        w.jetpack = true;
        w.parachute = false;
        if (w.rope) w.rope.active = false;
        w.grounded = false;
        w.vy = Math.max(w.vy, 2.8);
      }
      return;
    }
    if (!this.canUse(w.team, 'jetpack')) return;
    this.consumeAmmo(w.team, 'jetpack');
    this.jetActivatedThisTurn = true;
    w.fuel = 100;
    w.jetpack = true;
    w.parachute = false;
    if (w.rope) w.rope.active = false;
    w.grounded = false;
    w.vy = Math.max(w.vy, 4.2);
    evs.push({
      type: 'fire',
      wormId: w.id,
      weapon: 'jetpack',
      x: w.x,
      y: w.y + 0.5,
      dx: 0,
      dy: 1,
      power: 1,
    });
  }

  /** 忍者钩绳出钩 / 脱钩切换（14.5m 射线钉入岩壁，同回合支持空中连钩飞荡，不结束回合！） */
  private triggerRopeAction(w: Worm, evs: WormEv[]): void {
    if (w.rope?.active) {
      const rp = w.rope;
      rp.active = false;
      w.vx = clamp(w.vx * 1.1, -12.5, 12.5);
      w.vy = Math.max(w.vy + 2.6, 5.5);
      w.grounded = false;
      evs.push({
        type: 'rope',
        wormId: w.id,
        attached: false,
        ax: rp.ax,
        ay: rp.ay,
        x: w.x,
        y: w.y + 0.45,
      });
      return;
    }
    if (!this.canUse(w.team, 'rope')) return;
    const dx = w.facing * Math.cos(w.aim);
    const dy = Math.sin(w.aim);
    const ox = w.x;
    const oy = w.y + 0.52;
    const ray = this.terrain.raycast(ox, oy, dx, dy, 14.5);
    if (!ray.hit || ray.dist < 0.7) {
      evs.push({
        type: 'rope',
        wormId: w.id,
        attached: false,
        ax: ox + dx * 10,
        ay: oy + dy * 10,
        x: ox,
        y: oy,
      });
      return;
    }
    if (!this.ropeActivatedThisTurn) {
      this.consumeAmmo(w.team, 'rope');
      this.ropeActivatedThisTurn = true;
      evs.push({ type: 'banner', text: CALLOUTS.rope_hook, tone: 'gold' });
    }
    w.jetpack = false;
    w.parachute = false;
    w.grounded = false;
    w.sliding = false;
    w.skid = false;
    w.rope = {
      ax: ray.x,
      ay: ray.y,
      len: clamp(ray.dist, 1.25, 14.2),
      active: true,
    };
    if (w.vy < 1.2) w.vy = 1.8;
    evs.push({
      type: 'rope',
      wormId: w.id,
      attached: true,
      ax: ray.x,
      ay: ray.y,
      x: ox,
      y: oy,
    });
    evs.push({
      type: 'fire',
      wormId: w.id,
      weapon: 'rope',
      x: ox,
      y: oy,
      dx,
      dy,
      power: 1,
    });
  }

  /** 顺风降落伞手动开/关（空中开启立即缓降免摔伤；地面则先给一小步助跳起伞或等待坠落自动开伞） */
  private toggleParachuteAction(w: Worm, evs: WormEv[]): void {
    if (w.parachute) {
      w.parachute = false;
      evs.push({ type: 'parachute', wormId: w.id, open: false, x: w.x, y: w.y + 0.6 });
      return;
    }
    if (w.grounded) {
      // 地面点按降落伞时向前轻跃并立即展开伞翼，便于从崖边顺风飘走
      w.vx = w.facing * 3.2;
      w.vy = 5.4;
      w.y += 0.1;
      w.grounded = false;
    }
    w.jetpack = false;
    if (w.rope) w.rope.active = false;
    w.parachute = true;
    w.sliding = false;
    evs.push({ type: 'parachute', wormId: w.id, open: true, x: w.x, y: w.y + 0.6 });
    evs.push({
      type: 'fire',
      wormId: w.id,
      weapon: 'parachute',
      x: w.x,
      y: w.y + 0.6,
      dx: 0,
      dy: 1,
      power: 1,
    });
    evs.push({ type: 'banner', text: CALLOUTS.parachute_open, tone: 'blue' });
  }

  /** 「屁滚金蛋」词条：奔跑累计每 3.3 米在身后滚落一颗弹跳金炸蛋 */
  private recordFootstepsForEgg(w: Worm, movedDist: number, evs: WormEv[]): void {
    if (movedDist <= 0.001 || this.phase !== 'turn' || !this.mutators.has('egg')) return;
    w.eggDistAcc += movedDist;
    if (w.eggDistAcc >= 3.3) {
      w.eggDistAcc -= 3.3;
      this.projs.push({
        id: this.nextEntityId++,
        kind: 'goldEgg',
        x: w.x - w.facing * 0.4,
        y: w.y + 0.28,
        vx: -w.facing * 1.4,
        vy: 2.35,
        fuse: 3.0,
        maxFuse: 3.0,
        spin: -w.facing * 6,
        ownerId: w.id,
        team: w.team,
      });
      if (!this.eggBannerShownThisTurn) {
        this.eggBannerShownThisTurn = true;
        evs.push({ type: 'banner', text: CALLOUTS.egg, tone: 'gold' });
      }
    }
  }

  /** 检查脚前是否有高出深水面的安全立足陆地（用于点地走位断崖急刹） */
  private hasSafeLandAt(x: number, refY: number): boolean {
    if (Math.abs(x) > this.terrain.halfW - 1.05) return false;
    for (let dy = 1.15; dy >= -3.1; dy -= 0.25) {
      const ty = refY + dy;
      if (ty > this.waterY + 0.3 && this.terrain.solidWorld(x, ty)) {
        return true;
      }
    }
    return false;
  }

  /** 检查断崖前方 1.6~3.2m 内是否有可安全一跃跨过的对岸矮礁台 */
  private canHopWaterGap(w: Worm, dir: 1 | -1, goalX: number): boolean {
    if (Math.abs(goalX - w.x) < 2.1) return false;
    if (this.wormCollides(w.x, w.y + 1.5)) return false;
    for (const dist of [1.7, 2.4, 3.1]) {
      if ((goalX - w.x) * dir < dist - 0.3) continue;
      const lx = w.x + dir * dist;
      if (Math.abs(lx) > this.terrain.halfW - 1.3) continue;
      const sy = this.terrain.surfaceY(lx);
      if (
        sy > this.waterY + 0.65 &&
        sy >= w.y - 2.3 &&
        sy <= w.y + 1.45 &&
        !this.wormCollides(lx, sy) &&
        !this.terrain.raycast(w.x, w.y + 0.9, dir, 0.22, dist).hit
      ) {
        return true;
      }
    }
    return false;
  }

  /** 全岛不限距点地自动走位：遇矮坎自动爬跳、窄缝安全跃过、深海断崖前自动急刹防误落水 */
  private stepTapAutoMove(w: Worm, dt: number, evs: WormEv[]): void {
    if (w.moveGoalX === null) return;
    const diff = w.moveGoalX - w.x;
    if (Math.abs(diff) <= 0.14) {
      w.moveGoalX = null;
      return;
    }
    const dir: 1 | -1 = diff > 0 ? 1 : -1;
    w.facing = dir;
    if (w.grounded) {
      const prevX = w.x;
      const moveAmt = Math.min(Math.abs(diff), 5.4 * dt);
      const stepX = w.x + dir * moveAmt;
      const probeX = stepX + dir * 0.38;

      // 断崖保护：前方深水断崖且无可安全跨跳的对岸平台时，在崖边稳稳刹停！
      if (!this.hasSafeLandAt(stepX, w.y) || !this.hasSafeLandAt(probeX, w.y)) {
        if (this.canHopWaterGap(w, dir, w.moveGoalX)) {
          w.vx = dir * 5.3;
          w.vy = 8.6 * (this.mutators.has('moon') ? 1.12 : 1);
          w.grounded = false;
          evs.push({ type: 'jump', wormId: w.id, backflip: false });
        } else {
          w.moveGoalX = null;
          w.vx = 0;
        }
        return;
      }

      if (!this.wormCollides(stepX, w.y)) {
        w.x = stepX;
        for (let drop = 0.03; drop <= 0.72; drop += 0.03) {
          if (this.wormCollides(w.x, w.y - drop)) {
            w.y = w.y - drop + 0.03;
            break;
          }
        }
        if (!this.wormHasGround(w.x, w.y)) w.grounded = false;
        this.recordFootstepsForEgg(w, Math.abs(w.x - prevX), evs);
      } else {
        let climbed = false;
        for (let climb = 0.03; climb <= 0.78; climb += 0.03) {
          if (
            !this.wormCollides(w.x, w.y + climb) &&
            !this.wormCollides(stepX, w.y + climb)
          ) {
            w.x = stepX;
            w.y = w.y + climb;
            climbed = true;
            break;
          }
        }
        if (climbed) {
          this.recordFootstepsForEgg(w, Math.abs(w.x - prevX), evs);
        } else {
          // 遇到较高陆上阶台且上方无顶棚、前方仍是陆地时自动起跳攀台
          if (
            Math.abs(diff) > 0.55 &&
            !this.wormCollides(w.x, w.y + 1.45) &&
            !this.wormCollides(w.x + dir * 0.65, w.y + 1.6) &&
            this.hasSafeLandAt(w.x + dir * 0.85, w.y + 1.2)
          ) {
            w.vx = dir * 4.8;
            w.vy = 8.4 * (this.mutators.has('moon') ? 1.12 : 1);
            w.grounded = false;
            evs.push({ type: 'jump', wormId: w.id, backflip: false });
          } else {
            w.moveGoalX = null;
          }
        }
      }
    } else {
      w.vx = clamp(w.vx + dir * 6.5 * dt, -6.5, 6.5);
    }
  }

  /** 拉弓弹射模式：将角色自身像愤怒的小鸟一样弹射飞往高台/对岸（不结束回合） */
  private launchSelfLeap(w: Worm, power: number, evs: WormEv[]): void {
    const dx = w.facing * Math.cos(w.aim);
    const dy = Math.sin(w.aim);
    const spd = 7.2 + clamp(power, 0.12, 1) * 11.6;
    w.vx = dx * spd;
    w.vy = Math.max(3.6, dy * spd);
    w.y += 0.08;
    w.grounded = false;
    w.leapFlight = true;
    w.moveGoalX = null;
    this.slingLeapsLeft = Math.max(0, this.slingLeapsLeft - 1);
    this.slingLeapArmed = false;
    evs.push({ type: 'jump', wormId: w.id, backflip: power > 0.65 });
    evs.push({ type: 'banner', text: CALLOUTS.leap, tone: 'gold' });
  }

  private consumeAmmo(team: 0 | 1, weapon: WeaponId): void {
    if (this.playRule === 'cards' && team === this.activeTeam) {
      const idx = this.cardHand.indexOf(weapon);
      if (idx >= 0) {
        this.cardHand.splice(idx, 1);
      }
      this.cardMana = Math.max(0, this.cardMana - (CARD_COSTS[weapon] ?? 1));
      this.cardActionsTaken++;
      return;
    }
    if (this.scavengeMode) {
      if (weapon === this.teamLoadouts[team][0]) return;
      if ((this.ammo[team][weapon] ?? 0) > 0) {
        this.ammo[team][weapon]--;
        if (this.ammo[team][weapon] <= 0 && weapon !== this.teamLoadouts[team][1]) {
          const idx = this.teamPickupSlots[team].indexOf(weapon);
          if (idx >= 0) this.teamPickupSlots[team].splice(idx, 1);
        }
      }
      return;
    }
    if (WEAPONS[weapon].ammo > 0 && this.ammo[team][weapon] > 0) {
      this.ammo[team][weapon]--;
    }
  }

  /** 为指定角色发射指定武器（供常规模式、喷气/钩绳/降落伞空降投弹与双盲齐射 wego 共用） */
  private spawnWeaponAction(
    w: Worm,
    weapon: WeaponId,
    power: number,
    fuseOpt: number,
    strikeDirOpt: 1 | -1,
    targetXOpt: number,
    evs: WormEv[]
  ): 'continue_shotgun' | 'continue_drill' | 'invalid' | 'end_turn' | 'done' {
    const airDrop =
      (w.jetpack || !!w.rope?.active || !!w.parachute) &&
      JETPACK_DROP_WEAPONS.has(weapon);
    if (!airDrop) {
      w.jetpack = false;
      w.parachute = false;
      if (w.rope) w.rope.active = false;
    }
    w.moveGoalX = null;
    const spec = WEAPONS[weapon];
    const dx = w.facing * Math.cos(w.aim);
    const dy = Math.sin(w.aim);
    const muzzleX = airDrop ? w.x : w.x + dx * 0.44;
    const muzzleY = airDrop ? w.y - 0.08 : w.y + 0.55;

    if (
      weapon !== 'jetpack' &&
      weapon !== 'blowtorch' &&
      weapon !== 'drill' &&
      weapon !== 'girder' &&
      weapon !== 'teleport' &&
      weapon !== 'rope' &&
      weapon !== 'parachute'
    ) {
      this.turnFiredAttack = true;
    }
    if (
      weapon !== 'jetpack' &&
      weapon !== 'girder' &&
      weapon !== 'teleport' &&
      weapon !== 'rope' &&
      weapon !== 'parachute' &&
      this.rng.chance(0.55)
    ) {
      evs.push({ type: 'bark', wormId: w.id, kind: 'fire' });
    }

    if (
      weapon === 'bazooka' ||
      weapon === 'grenade' ||
      weapon === 'cluster' ||
      weapon === 'banana' ||
      weapon === 'holy' ||
      weapon === 'petrol'
    ) {
      this.consumeAmmo(w.team, weapon);
      const spd = airDrop ? 0 : calcLaunchSpeed(spec, power);
      const kind: ProjKind =
        weapon === 'bazooka'
          ? 'rocket'
          : weapon === 'grenade'
            ? 'grenade'
            : weapon === 'cluster'
              ? 'cluster'
              : weapon === 'banana'
                ? 'banana'
                : weapon === 'holy'
                  ? 'holy'
                  : 'petrol';
      const fuse = FUSE_WEAPONS.has(weapon)
        ? fuseOpt
        : weapon === 'holy'
          ? (spec.fuse ?? 3.0)
          : 14;
      const vx0 = airDrop ? w.vx * 0.35 : dx * spd;
      const vy0 = airDrop ? -1.4 : dy * spd;
      this.projs.push({
        id: this.nextEntityId++,
        kind,
        x: muzzleX,
        y: muzzleY,
        vx: vx0,
        vy: vy0,
        fuse,
        maxFuse: fuse,
        spin: w.facing * (weapon === 'banana' ? 11 : 8),
        ownerId: w.id,
        team: w.team,
        startX: muzzleX,
        startY: muzzleY,
        settled: false,
        chanted: false,
      });
      // 「双黄连珠」词条：枪口分叉多吐一枚双生副弹！
      if (this.mutators.has('twin') && !airDrop && weapon !== 'holy') {
        const aim2 = clamp(w.aim + 0.095, AIM_MIN, AIM_MAX);
        const dx2 = w.facing * Math.cos(aim2);
        const dy2 = Math.sin(aim2);
        const spd2 = spd * 0.93;
        this.projs.push({
          id: this.nextEntityId++,
          kind,
          x: muzzleX - dy2 * 0.12,
          y: muzzleY + 0.12,
          vx: dx2 * spd2,
          vy: dy2 * spd2,
          fuse,
          maxFuse: fuse,
          spin: -w.facing * 9,
          ownerId: w.id,
          team: w.team,
          startX: muzzleX,
          startY: muzzleY,
        });
      }
      evs.push({
        type: 'fire',
        wormId: w.id,
        weapon,
        x: muzzleX,
        y: muzzleY,
        dx: airDrop ? 0 : dx,
        dy: airDrop ? -1 : dy,
        power: airDrop ? 0.35 : power,
      });
      if (airDrop) {
        evs.push({ type: 'banner', text: CALLOUTS.airdrop, tone: 'gold' });
      }
      return 'done';
    }

    if (weapon === 'dynamite') {
      this.consumeAmmo(w.team, 'dynamite');
      const fuse = spec.fuse ?? 4.2;
      this.projs.push({
        id: this.nextEntityId++,
        kind: 'dynamite',
        x: airDrop ? w.x : w.x + w.facing * 0.34,
        y: airDrop ? w.y - 0.06 : w.y + 0.14,
        vx: airDrop ? w.vx * 0.3 : w.facing * 0.45,
        vy: airDrop ? -1.2 : 1.2,
        fuse,
        maxFuse: fuse,
        spin: 0,
        ownerId: w.id,
        team: w.team,
      });
      evs.push({
        type: 'fire',
        wormId: w.id,
        weapon: 'dynamite',
        x: airDrop ? w.x : w.x + w.facing * 0.34,
        y: w.y + 0.3,
        dx: w.facing,
        dy: airDrop ? -1 : 0,
        power: 1,
      });
      evs.push({
        type: 'banner',
        text: airDrop ? CALLOUTS.airdrop : CALLOUTS.retreat,
        tone: 'gold',
      });
      evs.push({ type: 'bark', wormId: w.id, kind: 'retreat' });
      return 'done';
    }

    if (weapon === 'sheep') {
      this.consumeAmmo(w.team, 'sheep');
      const fuse = spec.fuse ?? 7.5;
      this.projs.push({
        id: this.nextEntityId++,
        kind: 'sheep',
        x: w.x + w.facing * 0.48,
        y: w.y + 0.16,
        vx: w.facing * 5.4,
        vy: 2.8,
        fuse,
        maxFuse: fuse,
        spin: 0,
        ownerId: w.id,
        team: w.team,
        dir: w.facing,
        hopAcc: 0,
      });
      evs.push({
        type: 'fire',
        wormId: w.id,
        weapon: 'sheep',
        x: w.x + w.facing * 0.48,
        y: w.y + 0.3,
        dx: w.facing,
        dy: 0.2,
        power: 1,
      });
      evs.push({ type: 'banner', text: CALLOUTS.sheep_go, tone: 'gold' });
      return 'done';
    }

    if (weapon === 'firepunch') {
      this.consumeAmmo(w.team, 'firepunch');
      const bodyK = 1 + (w.bodyScale - 1) * 0.45;
      const twinK = this.mutators.has('twin') ? 1.2 : 1;
      const teamDmgK = w.dmgMul !== undefined ? w.dmgMul : w.team === 0 ? this.atkMul : 1;
      const heroKnockK = w.knockMul ?? 1;

      // 穿薄顶棚升龙挖孔（3 个小圆垂直穿开上方岩皮）
      for (let k = 0; k < 3; k++) {
        const cx = w.x + w.facing * (0.28 + k * 0.18);
        const cy = w.y + 0.75 + k * 0.72;
        this.terrain.carve(cx, cy, 0.78);
      }

      // 自身炽焰腾空升龙跃起
      w.vx = w.facing * 2.1;
      w.vy = 11.8 * (this.mutators.has('moon') ? 1.1 : 1);
      w.y += 0.12;
      w.grounded = false;
      w.leapFlight = true;

      let hitCount = 0;
      for (const other of this.worms) {
        if (!other.alive || other.id === w.id) continue;
        const rx = (other.x - w.x) * w.facing;
        const ry = other.y + 0.45 - (w.y + 0.4);
        if (rx >= -0.45 && rx <= 1.65 && ry >= -0.45 && ry <= 2.45) {
          hitCount++;
          this.damageWorm(other, Math.round(spec.dmg * teamDmgK * bodyK), w.id, evs);
          if (other.alive) {
            const smashMul = this.isRoastMode() ? 1 + other.smashPct / 58 : 1;
            const knockV = spec.knock * smashMul * bodyK * twinK * heroKnockK * (other.knockResist ?? 1);
            other.vx = w.facing * knockV * 0.36;
            other.vy = Math.max(9.5, knockV * 0.88);
            other.y += 0.16;
            other.grounded = false;
            other.sliding = true;
            other.jetpack = false;
            this.lastPusher.set(other.id, w.id);
            this.tryTriggerSwap(w.id, other, evs);
          }
        }
      }
      for (const b of this.barrels) {
        if (!b.alive) continue;
        const rx = (b.x - w.x) * w.facing;
        const ry = b.y + 0.45 - (w.y + 0.4);
        if (rx >= -0.4 && rx <= 1.75 && ry >= -0.4 && ry <= 2.3) {
          b.alive = false;
          this.pendingExplosions.push({
            delay: 0.04,
            x: b.x,
            y: b.y + 0.4,
            r: 2.75 * SIM_CFG.blastScale,
            dmg: 52,
            knock: 16,
            ownerId: w.id,
            style: 'barrel',
            spawnOilFire: true,
          });
        }
      }

      evs.push({
        type: 'fire',
        wormId: w.id,
        weapon: 'firepunch',
        x: w.x + w.facing * 0.4,
        y: w.y + 0.7,
        dx: w.facing * 0.35,
        dy: 0.94,
        power: 1,
      });
      evs.push({
        type: 'firepunch',
        wormId: w.id,
        x: w.x + w.facing * 0.45,
        y: w.y + 0.8,
        dx: w.facing * 0.35,
        dy: 0.94,
        hit: hitCount > 0,
      });
      if (hitCount > 0) {
        evs.push({ type: 'banner', text: CALLOUTS.firepunch, tone: 'gold' });
      }
      return 'done';
    }

    if (weapon === 'blowtorch') {
      this.consumeAmmo(w.team, 'blowtorch');
      const da = clamp(w.aim, -0.55, 0.65);
      w.drillT = 1.65;
      w.drillDirX = w.facing * Math.cos(da);
      w.drillDirY = Math.sin(da);
      w.drillCarveAcc = 0.13; // 首帧立即开钻
      this.nonChargeConsumed = true;
      evs.push({
        type: 'fire',
        wormId: w.id,
        weapon: 'blowtorch',
        x: w.x + w.drillDirX * 0.45,
        y: w.y + 0.5 + w.drillDirY * 0.45,
        dx: w.drillDirX,
        dy: w.drillDirY,
        power: 1,
      });
      return 'continue_drill';
    }

    if (weapon === 'drill') {
      this.consumeAmmo(w.team, 'drill');
      w.pneumaticT = 2.05;
      w.pneumaticCarveAcc = 0.11; // 首帧立即向下开钻
      this.nonChargeConsumed = true;
      evs.push({
        type: 'fire',
        wormId: w.id,
        weapon: 'drill',
        x: w.x,
        y: w.y,
        dx: 0,
        dy: -1,
        power: 1,
      });
      evs.push({ type: 'banner', text: CALLOUTS.drill_go, tone: 'gold' });
      return 'continue_drill';
    }

    if (weapon === 'girder') {
      const gx = targetXOpt;
      const gy = this.targetY;
      const ang = this.girderAngleRad();
      const halfLen = this.girderHalfLen();
      const halfThick = GIRDER_HALF_THICK;
      if (
        !this.terrain.canPlaceGirder(
          gx,
          gy,
          ang,
          halfLen,
          halfThick,
          this.waterY,
          this.worms
        )
      ) {
        return 'invalid';
      }
      this.consumeAmmo(w.team, 'girder');
      this.terrain.addGirder(gx, gy, ang, halfLen, halfThick);
      evs.push({
        type: 'girder',
        x: gx,
        y: gy,
        angle: ang,
        halfLen,
        halfThick,
      });
      evs.push({
        type: 'fire',
        wormId: w.id,
        weapon: 'girder',
        x: gx,
        y: gy,
        dx: Math.cos(ang),
        dy: Math.sin(ang),
        power: 1,
      });
      evs.push({ type: 'banner', text: CALLOUTS.girder_built, tone: 'gold' });
      return 'done';
    }

    if (weapon === 'teleport') {
      const tx = targetXOpt;
      const ty = this.targetY;
      const sc = w.bodyScale || 1;
      if (!this.terrain.canTeleportTo(tx, ty, this.waterY, sc)) {
        return 'invalid';
      }
      this.consumeAmmo(w.team, 'teleport');
      const x0 = w.x;
      const y0 = w.y;
      w.x = tx;
      w.y = ty;
      w.vx = 0;
      w.vy = 0;
      w.grounded = this.wormHasGround(w.x, w.y, sc);
      w.sliding = false;
      w.skid = false;
      w.leapFlight = true; // 传送落位免疫微距落地摔伤
      evs.push({
        type: 'teleport',
        wormId: w.id,
        x0,
        y0: y0 + 0.5,
        x1: tx,
        y1: ty + 0.5,
      });
      evs.push({
        type: 'fire',
        wormId: w.id,
        weapon: 'teleport',
        x: tx,
        y: ty + 0.5,
        dx: 0,
        dy: 1,
        power: 1,
      });
      evs.push({ type: 'banner', text: CALLOUTS.teleport_go, tone: 'blue' });
      return 'end_turn';
    }

    if (weapon === 'shotgun') {
      const maxDist = 26;
      const tHit = this.terrain.raycast(muzzleX, muzzleY, dx, dy, maxDist);
      let bestDist = tHit.hit ? tHit.dist : maxDist;
      let hitAnything = tHit.hit;

      for (const other of this.worms) {
        if (!other.alive || other.id === w.id) continue;
        const hitScale = Math.max(1, other.bodyScale * 0.88);
        const d = rayCircleHit(
          muzzleX,
          muzzleY,
          dx,
          dy,
          other.x,
          other.y + 0.5 * hitScale,
          0.46 * hitScale
        );
        if (d !== null && d < bestDist) {
          bestDist = d;
          hitAnything = true;
        }
      }
      for (const b of this.barrels) {
        if (!b.alive) continue;
        const d = rayCircleHit(
          muzzleX,
          muzzleY,
          dx,
          dy,
          b.x,
          b.y + 0.45,
          0.44
        );
        if (d !== null && d < bestDist) {
          bestDist = d;
          hitAnything = true;
        }
      }
      let hitGadget: IslandGadget | null = null;
      for (const g of this.gadgets) {
        if (g.usesLeft <= 0 || g.cooldown > 0) continue;
        const d = rayCircleHit(muzzleX, muzzleY, dx, dy, g.x, g.y + 0.55, 0.58);
        if (d !== null && d < bestDist) {
          bestDist = d;
          hitAnything = true;
          hitGadget = g;
        }
      }

      const x1 = muzzleX + dx * bestDist;
      const y1 = muzzleY + dy * bestDist;
      evs.push({
        type: 'fire',
        wormId: w.id,
        weapon: 'shotgun',
        x: muzzleX,
        y: muzzleY,
        dx,
        dy,
        power: 1,
      });
      evs.push({ type: 'shot', x0: muzzleX, y0: muzzleY, x1, y1 });

      if (hitGadget) {
        this.triggerGadget(hitGadget, w.team, true, evs);
      }

      if (hitAnything) {
        this.explode(
          x1,
          y1,
          spec.radius,
          spec.dmg,
          spec.knock,
          w.id,
          evs,
          dx,
          dy,
          'shotgun',
          bestDist
        );
      }

      if (this.isWegoMode()) {
        return 'done';
      }
      this.shotsLeft--;
      if (this.shotsLeft <= 0) {
        this.consumeAmmo(w.team, 'shotgun');
        return 'done';
      }
      this.turnTimer = Math.max(this.turnTimer, 6.0);
      return 'continue_shotgun';
    }

    if (weapon === 'bat') {
      this.consumeAmmo(w.team, 'bat');
      let kdx = dx;
      let kdy = Math.max(dy, 0.28);
      const kl = Math.hypot(kdx, kdy) || 1;
      kdx /= kl;
      kdy /= kl;

      const bodyK = 1 + (w.bodyScale - 1) * 0.45;
      const twinK = this.mutators.has('twin') ? 1.2 : 1;
      const teamDmgK = w.dmgMul !== undefined ? w.dmgMul : w.team === 0 ? this.atkMul : 1;
      const heroKnockK = w.knockMul ?? 1;

      let hitWormCount = 0;
      const hitRange = 1.95 * Math.max(1, w.bodyScale * 0.85);
      for (const other of this.worms) {
        if (!other.alive || other.id === w.id) continue;
        const rx = other.x - w.x;
        const ry = other.y + 0.5 - (w.y + 0.5);
        const dist = Math.hypot(rx, ry);
        if (dist <= hitRange && rx * w.facing >= -0.25) {
          hitWormCount++;
          this.damageWorm(other, Math.round(spec.dmg * teamDmgK * bodyK), w.id, evs);
          if (other.alive) {
            const smashMul = this.isRoastMode() ? 1 + other.smashPct / 58 : 1;
            const knockV = spec.knock * smashMul * bodyK * twinK * heroKnockK * (other.knockResist ?? 1);
            other.vx = kdx * knockV;
            other.vy = Math.max(5.5, kdy * knockV);
            other.y += 0.12;
            other.grounded = false;
            other.sliding = true;
            other.jetpack = false;
            this.lastPusher.set(other.id, w.id);
            this.tryTriggerSwap(w.id, other, evs);
          }
        }
      }

      const hitBarrels: Barrel[] = [];
      for (const b of this.barrels) {
        if (!b.alive) continue;
        const rx = b.x - w.x;
        const ry = b.y + 0.45 - (w.y + 0.5);
        if (Math.hypot(rx, ry) <= 1.95 && rx * w.facing >= -0.25) {
          hitBarrels.push(b);
        }
      }
      for (const b of hitBarrels) {
        if (b.alive) {
          b.alive = false;
          this.pendingExplosions.push({
            delay: 0.04,
            x: b.x,
            y: b.y + 0.4,
            r: 2.75 * SIM_CFG.blastScale,
            dmg: 52,
            knock: 16,
            ownerId: w.id,
            style: 'barrel',
            spawnOilFire: true,
          });
        }
      }

      const homerun = hitWormCount > 0;
      evs.push({
        type: 'fire',
        wormId: w.id,
        weapon: 'bat',
        x: w.x,
        y: w.y + 0.55,
        dx: kdx,
        dy: kdy,
        power: 1,
      });
      evs.push({
        type: 'bat',
        wormId: w.id,
        x: w.x + w.facing * 0.85,
        y: w.y + 0.55,
        dx: kdx,
        dy: kdy,
        homerun,
      });
      if (homerun) {
        evs.push({ type: 'banner', text: CALLOUTS.homerun, tone: 'gold' });
        if (!this.turnHighlightEmitted) {
          this.turnHighlightEmitted = true;
          evs.push({ type: 'highlight', kind: 'homerun', x: w.x + w.facing * 0.9, y: w.y + 0.7 });
        }
      }
      return 'done';
    }

    if (weapon === 'airstrike') {
      this.consumeAmmo(w.team, 'airstrike');
      const vx = strikeDirOpt * 7.5;
      const vy = -20.68;
      const ty = Math.max(this.waterY, this.terrain.surfaceY(targetXOpt));
      const mCount = this.mutators.has('twin') ? 6 : 4;
      const grav = this.effectiveGravity(spec.grav);
      const windAcc = this.effectiveWindAccel();

      for (let i = 0; i < mCount; i++) {
        const landX = targetXOpt + (i - (mCount - 1) * 0.5) * 2.0 * strikeDirOpt;
        const y0 = Math.max(30, this.terrain.worldH + 2.0) + i * 2.4;
        const fallH = Math.max(2, y0 - ty);
        const tFall =
          (-20.68 + Math.sqrt(20.68 * 20.68 + 2 * grav * fallH)) / grav;
        const windDrift = 0.5 * (this.wind * windAcc * spec.windK) * tFall * tFall;
        const x0 = landX - (vx * tFall + windDrift);

        this.projs.push({
          id: this.nextEntityId++,
          kind: 'missile',
          x: x0,
          y: y0,
          vx,
          vy,
          fuse: 10,
          maxFuse: 10,
          spin: 0,
          ownerId: w.id,
          team: w.team,
          startX: x0,
          startY: y0,
        });
      }

      evs.push({
        type: 'fire',
        wormId: w.id,
        weapon: 'airstrike',
        x: targetXOpt,
        y: ty,
        dx: strikeDirOpt,
        dy: -1,
        power: 1,
      });
    }
    return 'done';
  }

  private pickNextAliveOnTeam(team: 0 | 1): Worm | null {
    const teamWorms = this.worms.filter((x) => x.team === team);
    const cursor = this.teamCursor[team];
    for (let step = 1; step <= teamWorms.length; step++) {
      const idx = (cursor + step) % teamWorms.length;
      if (teamWorms[idx].alive) {
        this.teamCursor[team] = idx;
        return teamWorms[idx];
      }
    }
    return this.worms.find((x) => x.alive && x.team === team) ?? null;
  }

  /** 执行当前武器开火（整合位移道具不结束回合、双盲同回合齐射 wego 与抽牌连招 cards） */
  private fireActiveWeapon(w: Worm, power: number, evs: WormEv[]): void {
    const weapon = this.weapon;
    if (weapon === 'jetpack') {
      this.toggleJetpack(w, evs);
      if (this.playRule === 'cards') {
        const nextCard = this.cardHand.find((c) => this.cardMana >= CARD_COSTS[c]);
        if (nextCard) this.weapon = nextCard;
      }
      return;
    }
    if (weapon === 'rope') {
      this.triggerRopeAction(w, evs);
      return;
    }
    if (weapon === 'parachute') {
      this.toggleParachuteAction(w, evs);
      return;
    }
    if (!this.canUse(w.team, weapon)) return;

    // 1) 双盲同回合齐射模式（wego）：双方炮弹在同一物理帧齐射升空！
    if (this.isWegoMode()) {
      const shot = {
        wormId: w.id,
        weapon,
        facing: w.facing,
        aim: w.aim,
        power,
        grenadeFuse: this.grenadeFuse,
        strikeDir: this.strikeDir,
        targetX: this.targetX,
      };
      if ((this.mode === 'hotseat' || this.mode === 'online') && !this.wegoQueued) {
        this.wegoQueued = shot;
        const p2 = this.pickNextAliveOnTeam(1);
        if (p2) {
          this.activeTeam = 1;
          this.activeId = p2.id;
          this.turnTimer = this.turnDuration();
          this.moveBudgetLeft = TAP_MOVE_RANGE;
          this.slingLeapsLeft = 1;
          this.slingLeapArmed = this.moveStyle === 'sling';
          evs.push({
            type: 'banner',
            text: this.mode === 'online' ? '先手已上膛 · 等待后手锁定齐射！' : '赤盔已上膛 · 请苍镜队拉弓！',
            tone: 'blue',
          });
          return;
        }
      }

      if (this.wegoQueued) {
        const q = this.wegoQueued;
        this.wegoQueued = null;
        const w0 = this.worms[q.wormId];
        if (w0 && w0.alive) {
          w0.facing = q.facing;
          w0.aim = q.aim;
          this.spawnWeaponAction(
            w0,
            q.weapon,
            q.power,
            q.grenadeFuse,
            q.strikeDir,
            q.targetX,
            evs
          );
        }
        this.spawnWeaponAction(
          w,
          shot.weapon,
          shot.power,
          shot.grenadeFuse,
          shot.strikeDir,
          shot.targetX,
          evs
        );
      } else {
        // 单机 vs AI 或 bot：立即同步解算另一队的齐射指令，同帧双弹齐飞！
        const otherTeam: 0 | 1 = w.team === 0 ? 1 : 0;
        const foe = this.pickNextAliveOnTeam(otherTeam);
        this.spawnWeaponAction(
          w,
          shot.weapon,
          shot.power,
          shot.grenadeFuse,
          shot.strikeDir,
          shot.targetX,
          evs
        );
        if (foe && foe.alive) {
          const aiShot = this.ai.planInstantShot(this, foe);
          foe.facing = aiShot.facing;
          foe.aim = aiShot.aim;
          this.spawnWeaponAction(
            foe,
            aiShot.weapon,
            aiShot.power,
            aiShot.grenadeFuse ?? 3,
            aiShot.strikeDir ?? -1,
            aiShot.targetX ?? w.x,
            evs
          );
        }
      }
      evs.push({ type: 'banner', text: CALLOUTS.wego_lock, tone: 'gold' });
      this.enterRetreat();
      return;
    }

    // 2) 常规 / 击飞乱斗 / 抽牌连招模式
    const res = this.spawnWeaponAction(
      w,
      weapon,
      power,
      this.grenadeFuse,
      this.strikeDir,
      this.targetX,
      evs
    );
    if (res === 'continue_shotgun' || res === 'continue_drill' || res === 'invalid') {
      return;
    }
    if (res === 'end_turn') {
      this.enterSettle();
      return;
    }

    // 抽牌连招模式：若本回合仍有剩余火药费与可打手牌（且未搁置近身雷管/自爆鸡），继续留在当前回合连打下一张牌！
    if (this.playRule === 'cards' && weapon !== 'dynamite' && weapon !== 'sheep') {
      this.shotsLeft = 2;
      const nextPlayable = this.cardHand.find((c) => this.cardMana >= CARD_COSTS[c]);
      if (nextPlayable) {
        this.weapon = nextPlayable;
        this.turnTimer = Math.max(this.turnTimer, 9.0);
        return;
      }
    }

    this.enterRetreat(WEAPONS[weapon].retreatSec);
  }

  private enterRetreat(sec?: number): void {
    this.charging = false;
    this.charge = 0;
    this.phase = 'retreat';
    const rSec = sec ?? WEAPONS[this.weapon]?.retreatSec ?? SIM_CFG.retreatSec;
    this.retreatMax = rSec;
    this.turnTimer = rSec;
  }

  private enterSettle(): void {
    this.charging = false;
    this.charge = 0;
    if (this.activeWorm) {
      this.activeWorm.jetpack = false;
      this.activeWorm.parachute = false;
      if (this.activeWorm.rope) this.activeWorm.rope.active = false;
      this.activeWorm.drillT = 0;
      this.activeWorm.pneumaticT = 0;
    }
    this.phase = 'settle';
    this.settleCalmT = 0;
    this.settleTotalT = 0;
  }

  /** 进入紧凑 0.62s 统一总伤结账阶段（对标 Worms W.M.D. ApplyingDamage + KnockoutCycle） */
  private enterDamagePhase(evs: WormEv[]): void {
    this.phase = 'damage';
    this.damagePhaseT = SIM_CFG.damagePhaseSec;
    this.knockoutsResolved = false;

    let maxSingleDmg = 0;
    let maxDmgPos = { x: 0, y: 10 };
    let pendingDeathsCount = 0;
    for (const w of this.worms) {
      const td = w.turnDmg ?? 0;
      if (td > 0) {
        evs.push({
          type: 'dmgSummary',
          wormId: w.id,
          totalDmg: td,
          x: w.x,
          y: w.y + 1.15 * (w.bodyScale || 1),
          lethal: !!w.pendingDeath || !w.alive,
        });
        if (td > maxSingleDmg) {
          maxSingleDmg = td;
          maxDmgPos = { x: w.x, y: w.y + 0.8 };
        }
        w.turnDmg = 0;
      }
      if (w.alive && w.pendingDeath) pendingDeathsCount++;
    }

    const totalKillsThisTurn = this.turnKills + pendingDeathsCount;
    if (!this.turnHighlightEmitted) {
      if (totalKillsThisTurn >= 2) {
        this.turnHighlightEmitted = true;
        evs.push({ type: 'highlight', kind: 'multikill', x: maxDmgPos.x, y: maxDmgPos.y, value: totalKillsThisTurn });
        evs.push({ type: 'banner', text: CALLOUTS.multikill, tone: 'gold' });
      } else if (maxSingleDmg >= 65) {
        this.turnHighlightEmitted = true;
        evs.push({ type: 'highlight', kind: 'megablast', x: maxDmgPos.x, y: maxDmgPos.y, value: maxSingleDmg });
      }
    }
  }

  /** 结算阶段中段：所有陆地归零角色逐个自爆倒下并留下墓碑（经典 Worms 谢幕演出） */
  private resolvePendingDeaths(evs: WormEv[]): void {
    for (const w of this.worms) {
      if (!w.alive || !w.pendingDeath) continue;
      w.pendingDeath = false;
      w.hp = 0;
      w.alive = false;
      w.drowned = false;
      w.jetpack = false;
      w.sliding = false;
      w.skid = false;
      w.vx = 0;
      w.vy = 0;

      const killerId = w.pendingKillerId ?? -1;
      if (killerId >= 0) {
        const atk = this.worms[killerId];
        if (atk && atk.team !== w.team) {
          atk.kills++;
          evs.push({ type: 'bark', wormId: atk.id, kind: 'kill' });
        }
      }

      const gy = Math.max(this.waterY, this.terrain.surfaceY(w.x) || w.y);
      this.graves.push({
        x: w.x,
        y: Math.min(w.y + 0.7, gy),
        team: w.team,
        hat: w.hat,
        graveId: this.teamGraves[w.team],
      });

      evs.push({
        type: 'die',
        wormId: w.id,
        x: w.x,
        y: w.y,
        drowned: false,
      });
      if (w.team === 1) {
        const coinAmt = w.isBoss ? 50 : 15;
        this.coinsEarnedInMatch += coinAmt;
        evs.push({ type: 'coin', x: w.x, y: w.y + 0.65, amount: coinAmt });
      }

      // 经典临终小自爆（挖出小坑并推开贴脸者）
      this.explode(w.x, w.y + 0.35, 1.35, 18, 9.5, -1, evs, 0, 0, 'knockout');
    }
  }

  /** 喷火钻地枪持续钻进逻辑：沿准星倾角平顺开凿掩体隧道并灼伤挡路目标 */
  private stepBlowtorch(w: Worm, dt: number, intent: TurnIntent, evs: WormEv[]): void {
    w.drillT = Math.max(0, (w.drillT ?? 0) - dt);
    if (!intent.charging && !intent.fireRelease) {
      this.nonChargeConsumed = false;
    }
    const cancelEarly =
      intent.jump ||
      intent.backflip ||
      intent.endTurn ||
      (!this.nonChargeConsumed && (intent.fireRelease || intent.charging));

    // 允许钻地过程中微调倾角
    if (Math.abs(intent.aimY) > 0.01) {
      w.aim = clamp(w.aim + intent.aimY * 1.1 * dt, -0.55, 0.65);
      w.drillDirX = w.facing * Math.cos(w.aim);
      w.drillDirY = Math.sin(w.aim);
    }

    const dx = w.drillDirX ?? w.facing;
    const dy = w.drillDirY ?? 0;
    const spd = 2.85;
    w.drillCarveAcc = (w.drillCarveAcc ?? 0) + dt;
    if (w.drillCarveAcc >= 0.12) {
      w.drillCarveAcc = 0;
      const cx = w.x + dx * 0.56;
      const cy = w.y + 0.48 + dy * 0.56;
      this.terrain.carve(cx, cy, WEAPONS.blowtorch.radius);
      evs.push({ type: 'drill', wormId: w.id, x: cx, y: cy, dx, dy });

      // 灼烧推开钻头正前方敌人与油桶
      for (const other of this.worms) {
        if (!other.alive || other.id === w.id) continue;
        if (Math.hypot(other.x - cx, other.y + 0.45 - cy) <= 1.18) {
          this.damageWorm(other, 6, w.id, evs, false, true);
          if (other.alive) {
            other.vx = dx * 5.2;
            other.vy = Math.max(other.vy, 3.2);
            other.grounded = false;
          }
        }
      }
      for (const b of this.barrels) {
        if (!b.alive) continue;
        if (Math.hypot(b.x - cx, b.y + 0.45 - cy) <= 1.15) {
          b.hp -= 12;
          if (b.hp <= 0) {
            b.alive = false;
            this.pendingExplosions.push({
              delay: 0.08,
              x: b.x,
              y: b.y + 0.4,
              r: 2.75 * SIM_CFG.blastScale,
              dmg: 52,
              knock: 16,
              ownerId: w.id,
              style: 'barrel',
              spawnOilFire: true,
            });
          }
        }
      }
    }

    const nx = clamp(w.x + dx * spd * dt, -this.terrain.halfW + 1.1, this.terrain.halfW - 1.1);
    const ny = Math.max(this.waterY + 0.12, w.y + dy * spd * dt);
    if (!this.wormCollides(nx, ny, w.bodyScale)) {
      w.x = nx;
      w.y = ny;
      w.grounded = this.wormHasGround(w.x, w.y, w.bodyScale);
    }

    if (w.drillT <= 0 || cancelEarly || w.y <= this.waterY + 0.18) {
      w.drillT = 0;
      this.enterRetreat(WEAPONS.blowtorch.retreatSec);
    }
  }

  /** 垂直气锤钻持续掘井逻辑：原地垂直向下高速凿开竖井并可随时提前停钻进撤离 */
  private stepPneumaticDrill(w: Worm, dt: number, intent: TurnIntent, evs: WormEv[]): void {
    w.pneumaticT = Math.max(0, (w.pneumaticT ?? 0) - dt);
    if (!intent.charging && !intent.fireRelease) {
      this.nonChargeConsumed = false;
    }
    const cancelEarly =
      intent.jump ||
      intent.backflip ||
      intent.endTurn ||
      (!this.nonChargeConsumed && (intent.fireRelease || intent.charging));

    w.pneumaticCarveAcc = (w.pneumaticCarveAcc ?? 0) + dt;
    if (w.pneumaticCarveAcc >= 0.11) {
      w.pneumaticCarveAcc = 0;
      const cx = w.x;
      const cy = Math.max(this.waterY + 0.15, w.y - 0.12);
      this.terrain.carve(cx, cy, WEAPONS.drill.radius);
      evs.push({ type: 'pneumatic', wormId: w.id, x: cx, y: cy });

      // 震伤脚下阻挡的敌方角色与油桶
      for (const other of this.worms) {
        if (!other.alive || other.id === w.id) continue;
        if (Math.hypot(other.x - cx, other.y + 0.45 - cy) <= 1.05) {
          this.damageWorm(other, 5, w.id, evs, false, false);
          if (other.alive) {
            other.vy = Math.min(other.vy, -2.5);
            other.grounded = false;
          }
        }
      }
      for (const b of this.barrels) {
        if (!b.alive) continue;
        if (Math.hypot(b.x - cx, b.y + 0.45 - cy) <= 1.05) {
          b.hp -= 10;
          if (b.hp <= 0) {
            b.alive = false;
            this.pendingExplosions.push({
              delay: 0.08,
              x: b.x,
              y: b.y + 0.4,
              r: 2.75 * SIM_CFG.blastScale,
              dmg: 52,
              knock: 16,
              ownerId: w.id,
              style: 'barrel',
              spawnOilFire: true,
            });
          }
        }
      }
    }

    const ny = Math.max(this.waterY + 0.25, w.y - 2.65 * dt);
    if (!this.wormCollides(w.x, ny, w.bodyScale)) {
      w.y = ny;
    }
    w.vx = 0;
    w.vy = 0;
    w.grounded = this.wormHasGround(w.x, w.y, w.bodyScale);

    if (w.pneumaticT <= 0 || cancelEarly || w.y <= this.waterY + 0.42) {
      w.pneumaticT = 0;
      this.enterRetreat(WEAPONS.drill.retreatSec);
    }
  }

  /** 推进阶梯延迟链爆队列（油桶多米诺 0.14s 错峰引爆 + 补给箱殉爆） */
  private stepPendingExplosions(dt: number, evs: WormEv[]): void {
    if (this.pendingExplosions.length === 0) return;
    const ready: PendingExplosion[] = [];
    for (let i = this.pendingExplosions.length - 1; i >= 0; i--) {
      this.pendingExplosions[i].delay -= dt;
      if (this.pendingExplosions[i].delay <= 0) {
        ready.push(this.pendingExplosions[i]);
        this.pendingExplosions.splice(i, 1);
      }
    }
    for (const p of ready) {
      this.explode(p.x, p.y, p.r, p.dmg, p.knock, p.ownerId, evs, 0, 0, p.style);
      if (p.spawnOilFire) {
        this.spawnFireBlobs(p.x, p.y + 0.15, 6, p.ownerId);
      }
    }
  }

  /** 生成可滚坡持续燃烧的跳跃火焰团（油桶残火 / 汽油燃烧瓶） */
  private spawnFireBlobs(x: number, y: number, count: number, ownerId: number): void {
    for (let i = 0; i < count; i++) {
      if (this.fires.length >= 28) break;
      const spread = (i - (count - 1) * 0.5) / Math.max(1, count * 0.5);
      const vx = spread * (4.2 + this.rng.range(0, 2.2)) + this.rng.range(-0.9, 0.9);
      const vy = 3.2 + this.rng.range(0, 3.8);
      const life = 3.6 + this.rng.range(0, 1.35);
      this.fires.push({
        id: this.nextEntityId++,
        x,
        y,
        vx,
        vy,
        life,
        maxLife: life,
        ownerId,
        burnAcc: 0.25,
      });
    }
  }

  /** 更新地形表面滚坡燃烧火海：灼烧角色、点燃油桶、落水蒸发蒸汽 */
  private stepFires(dt: number, evs: WormEv[]): void {
    if (this.fires.length === 0) return;
    const grav = this.effectiveGravity(14.5);
    const windAcc = this.effectiveWindAccel();
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i];
      f.life -= dt;
      if (f.life <= 0) {
        this.fires.splice(i, 1);
        continue;
      }
      f.vy -= grav * dt;
      f.vx += this.wind * windAcc * 0.22 * dt;
      let nx = f.x + f.vx * dt;
      let ny = f.y + f.vy * dt;

      if (ny <= this.waterY) {
        evs.push({ type: 'steam', x: nx, y: this.waterY + 0.08 });
        this.fires.splice(i, 1);
        continue;
      }
      if (Math.abs(nx) > this.terrain.halfW + 4) {
        this.fires.splice(i, 1);
        continue;
      }

      if (this.terrain.solidWorld(nx, ny)) {
        const { nx: gx, ny: gy } = this.terrain.normalWorld((f.x + nx) * 0.5, (f.y + ny) * 0.5);
        const vn = f.vx * gx + f.vy * gy;
        if (vn < 0) {
          const tx = -gy;
          const ty = gx;
          const vt = f.vx * tx + f.vy * ty;
          const b = Math.abs(vn) > 1.8 ? 0.34 : 0.06;
          f.vx = -vn * b * gx + vt * 0.72 * tx;
          f.vy = -vn * b * gy + vt * 0.72 * ty;
        } else {
          f.vx *= 0.5;
          f.vy = 0;
        }
        nx = f.x;
        ny = f.y;
        for (let k = 0; k < 10 && this.terrain.solidWorld(nx, ny); k++) {
          nx += gx * 0.03;
          ny += gy * 0.03;
        }
      } else if (Math.abs(f.vy) < 0.8 && this.terrain.solidWorld(nx, ny - 0.06)) {
        const { nx: gx, ny: gy } = this.terrain.normalWorld(nx, ny - 0.03);
        f.vx += gx * 4.0 * dt;
        f.vx *= Math.max(0, 1 - (gy > 0.9 ? 4.5 : 1.6) * dt);
      }

      f.x = nx;
      f.y = ny;

      f.burnAcc += dt;
      if (f.burnAcc >= 0.42) {
        f.burnAcc = 0;
        for (const w of this.worms) {
          if (!w.alive || w.pendingDeath) continue;
          const bSc = w.bodyScale || 1;
          if (Math.hypot(w.x - f.x, w.y + 0.4 * bSc - f.y) <= 0.75 * Math.max(1, bSc * 0.85)) {
            this.damageWorm(w, 6, f.ownerId, evs, false, true);
            if (w.alive && !w.pendingDeath) {
              w.vy = Math.max(w.vy, 3.8);
              w.vx += (w.x >= f.x ? 1 : -1) * 1.4;
              w.grounded = false;
            }
          }
        }
        for (const b of this.barrels) {
          if (!b.alive) continue;
          if (Math.hypot(b.x - f.x, b.y + 0.4 - f.y) <= 0.85) {
            b.hp -= 10;
            if (b.hp <= 0) {
              b.alive = false;
              this.pendingExplosions.push({
                delay: 0.12,
                x: b.x,
                y: b.y + 0.4,
                r: 2.75 * SIM_CFG.blastScale,
                dmg: 52,
                knock: 16,
                ownerId: f.ownerId,
                style: 'barrel',
                spawnOilFire: true,
              });
            }
          }
        }
      }
    }
  }

  /** 更新全部飞行炮弹与延时炸药 */
  private stepProjs(dt: number, evs: WormEv[]): void {
    // 双盲齐射（wego）空中弹碰弹殉爆检测
    if (this.isWegoMode() && this.projs.length >= 2) {
      outer: for (let i = this.projs.length - 1; i >= 1; i--) {
        const a = this.projs[i];
        if (a.kind === 'dynamite' || a.team === undefined) continue;
        for (let j = i - 1; j >= 0; j--) {
          const b = this.projs[j];
          if (b.kind === 'dynamite' || b.team === undefined || a.team === b.team) {
            continue;
          }
          const d0 = Math.hypot(a.x - b.x, a.y - b.y);
          const dMid = Math.hypot(
            a.x + a.vx * dt * 0.5 - (b.x + b.vx * dt * 0.5),
            a.y + a.vy * dt * 0.5 - (b.y + b.vy * dt * 0.5)
          );
          if (Math.min(d0, dMid) <= 1.12) {
            const cx = (a.x + b.x) * 0.5;
            const cy = (a.y + b.y) * 0.5;
            this.projs.splice(i, 1);
            this.projs.splice(j, 1);
            evs.push({ type: 'banner', text: CALLOUTS.clash, tone: 'gold' });
            this.explode(cx, cy, 2.85, 62, 17.5, -1, evs);
            break outer;
          }
        }
      }
    }

    const spawned: Proj[] = [];

    for (let i = this.projs.length - 1; i >= 0; i--) {
      const p = this.projs[i];
      const spec = this.specForProjKind(p.kind);

      // 圣光金鸭蛋：停稳后全速倒数圣歌引信（滚动超时也会强制启唱，防止斜坡久滚卡节奏）
      if (p.kind === 'holy') {
        const spdNow = Math.hypot(p.vx, p.vy);
        const onFloor = this.terrain.solidWorld(p.x, p.y - 0.16);
        if (!p.settled && ((onFloor && spdNow < 1.85) || p.maxFuse - p.fuse > 1.35)) {
          p.settled = true;
        }
        p.fuse -= p.settled ? dt : dt * 0.45;
        if (p.settled && !p.chanted && p.fuse <= 1.35) {
          p.chanted = true;
          evs.push({ type: 'hallelujah', x: p.x, y: p.y });
          evs.push({ type: 'banner', text: CALLOUTS.hallelujah, tone: 'gold' });
          if (p.ownerId >= 0) {
            evs.push({ type: 'bark', wormId: p.ownerId, kind: 'holy' });
          }
        }
      } else {
        p.fuse -= dt;
      }
      const age = p.maxFuse - p.fuse;

      p.vy -= this.effectiveGravity(spec.grav) * dt;
      // 【狂风失重塔】：海拔越高切变风越猛（山顶极难瞄准，低谷无风稳射！）
      let windAltitudeMul = 1;
      if (this.stormRoundsLeft > 0) {
        const hRatio = clamp(
          (p.y - this.waterY) / Math.max(8, this.terrain.worldH - this.waterY),
          0,
          1
        );
        windAltitudeMul = 0.25 + 2.45 * hRatio;
      }
      p.vx += this.wind * this.effectiveWindAccel() * spec.windK * windAltitudeMul * dt;

      // 【地热升空喷泉防空伞】：途经活跃热气柱的炮弹被强劲垂直气流吹偏托高！
      for (const g of this.gadgets) {
        if (g.kind === 'geyser' && g.activeRounds > 0) {
          if (Math.abs(p.x - g.x) < 1.2 && p.y > g.y && p.y < g.y + 13.0) {
            p.vy += 40 * dt;
          }
        }
      }

      let nx = p.x + p.vx * dt;
      let ny = p.y + p.vy * dt;

      // 落海直接激起水花熄灭
      if (ny <= this.waterY) {
        evs.push({ type: 'splash', x: nx, y: this.waterY });
        this.projs.splice(i, 1);
        if (this.projs.length === 0) {
          this.postBoomHoldT = Math.max(this.postBoomHoldT, this.mode === 'bot' ? 0.15 : 0.65);
        }
        continue;
      }

      // 远超左右海界时落海激起水花移除，允许 y >= 28 高空自由抛射落回
      if (Math.abs(nx) > this.terrain.halfW + 85) {
        evs.push({ type: 'splash', x: clamp(nx, -this.terrain.halfW - 25, this.terrain.halfW + 25), y: this.waterY });
        this.projs.splice(i, 1);
        if (this.projs.length === 0) {
          this.postBoomHoldT = Math.max(this.postBoomHoldT, this.mode === 'bot' ? 0.15 : 0.65);
        }
        continue;
      }

      // 1) 雷管：静置读秒巨爆（附漫天红纸屑）
      if (p.kind === 'dynamite') {
        if (this.terrain.solidWorld(nx, p.y)) {
          p.vx = 0;
          nx = p.x;
        }
        if (this.terrain.solidWorld(nx, ny)) {
          p.vy = 0;
          p.vx = 0;
          for (let k = 0; k < 20 && this.terrain.solidWorld(nx, ny); k++) {
            ny += 0.025;
          }
        }
        p.x = nx;
        p.y = ny;
        if (p.fuse <= 0) {
          this.projs.splice(i, 1);
          this.explode(
            p.x,
            p.y,
            spec.radius,
            spec.dmg,
            spec.knock,
            p.ownerId,
            evs,
            0,
            0,
            'dynamite'
          );
        }
        continue;
      }

      // 2) 暴走自爆鸡（Sheep）：沿地狂奔、遇坎跳跃、撞绝壁折返、可随时手动引爆
      if (p.kind === 'sheep') {
        const dir: 1 | -1 = p.dir ?? (p.vx >= 0 ? 1 : -1);
        p.dir = dir;
        const onFloor = this.terrain.solidWorld(p.x, p.y - 0.14);
        p.vx = dir * 5.4;
        nx = p.x + p.vx * dt;

        // 水平推进与爬坡/遇墙折返
        if (this.terrain.solidWorld(nx, p.y + 0.15)) {
          let climbed = false;
          for (let cl = 0.04; cl <= 0.72; cl += 0.04) {
            if (!this.terrain.solidWorld(nx, p.y + cl + 0.12)) {
              p.y += cl;
              climbed = true;
              break;
            }
          }
          if (!climbed) {
            p.dir = (dir === 1 ? -1 : 1) as 1 | -1;
            p.vx = p.dir * 5.4;
            nx = p.x + p.vx * dt;
            evs.push({ type: 'bounce', x: p.x, y: p.y + 0.2, speed: 5.5 });
          }
        }

        // 垂直落地与节拍跳跃
        ny = p.y + p.vy * dt;
        if (this.terrain.solidWorld(nx, ny)) {
          if (p.vy <= 0) {
            for (let k = 0; k < 20 && this.terrain.solidWorld(nx, ny); k++) {
              ny += 0.025;
            }
            p.vy = 0;
          } else {
            p.vy = -p.vy * 0.25;
            ny = p.y;
          }
        }
        p.x = nx;
        p.y = ny;

        if (onFloor || this.terrain.solidWorld(p.x, p.y - 0.12)) {
          p.hopAcc = (p.hopAcc ?? 0) + dt;
          if (p.hopAcc >= 0.42) {
            p.hopAcc = 0;
            p.vy = 5.4;
            evs.push({ type: 'bounce', x: p.x, y: p.y, speed: 4.0 });
          }
        }
        p.spin = p.dir * 8;

        // 接近敌方角色极近距离自动加速冲刺或到点爆炸
        if (p.fuse <= 0) {
          this.projs.splice(i, 1);
          this.explode(p.x, p.y + 0.18, spec.radius, spec.dmg, spec.knock, p.ownerId, evs, 0, 0, 'sheep');
        }
        continue;
      }

      // 3) 弹跳定时系（手雷 / 金蛋 / 破片菠萝弹 / 正宗高弹跳香蕉母子弹 / 圣光金鸭蛋）
      const isBounceTimed =
        p.kind === 'grenade' ||
        p.kind === 'goldEgg' ||
        p.kind === 'cluster' ||
        p.kind === 'banana' ||
        p.kind === 'miniBanana' ||
        p.kind === 'holy';

      if (isBounceTimed) {
        const preSpeed = Math.hypot(p.vx, p.vy);
        const bounceRest =
          p.kind === 'miniBanana'
            ? 0.8
            : (spec.bounce ?? 0.6);
        const tangKeep =
          p.kind === 'banana' || p.kind === 'miniBanana'
            ? 0.9
            : p.kind === 'holy'
              ? 0.72
              : 0.82;
        if (this.terrain.solidWorld(nx, ny)) {
          const { nx: gx, ny: gy } = this.terrain.normalWorld(
            (p.x + nx) * 0.5,
            (p.y + ny) * 0.5
          );
          const vn = p.vx * gx + p.vy * gy;
          if (vn < 0) {
            const tx = -gy;
            const ty = gx;
            const vt = p.vx * tx + p.vy * ty;
            const bounce = Math.abs(vn) > 1.3 ? bounceRest : 0.15;
            p.vx = -vn * bounce * gx + vt * tangKeep * tx;
            p.vy = -vn * bounce * gy + vt * tangKeep * ty;
            if (preSpeed > 2.0 && Math.abs(vn) > 1.3) {
              evs.push({ type: 'bounce', x: p.x, y: p.y, speed: preSpeed });
            }
          } else {
            p.vx = -p.vx * 0.5;
            p.vy = -p.vy * 0.5;
          }
          nx = p.x;
          ny = p.y;
          for (let k = 0; k < 12 && this.terrain.solidWorld(nx, ny); k++) {
            nx += gx * 0.03;
            ny += gy * 0.03;
          }
        } else if (Math.abs(p.vy) < 0.7 && this.terrain.solidWorld(nx, ny - 0.07)) {
          const { nx: gx, ny: gy } = this.terrain.normalWorld(nx, ny - 0.04);
          p.vx += gx * 3.5 * dt;
          p.vx *= Math.max(0, 1 - (gy > 0.92 ? 6.5 : 2.5) * dt);
        }
        p.x = nx;
        p.y = ny;
        p.spin = p.vx * (p.kind === 'banana' || p.kind === 'miniBanana' ? 2.2 : 1.4);

        if (p.fuse <= 0) {
          this.projs.splice(i, 1);
          if (p.kind === 'banana') {
            this.explode(p.x, p.y, spec.radius, spec.dmg, spec.knock, p.ownerId, evs, 0, 0, 'banana');
            // 正宗高弹跳 5 颗疯蹦子香蕉，乱弹清屏！
            const fanOffsets = [-0.88, -0.44, 0, 0.44, 0.88];
            for (let k = 0; k < 5; k++) {
              const ang = Math.PI * 0.5 + fanOffsets[k] + this.rng.range(-0.08, 0.08);
              const spd = 9.2 + this.rng.range(0, 3.0);
              const subFuse = 0.72 + k * 0.14 + this.rng.range(0, 0.08);
              spawned.push({
                id: this.nextEntityId++,
                kind: 'miniBanana',
                x: p.x,
                y: p.y + 0.36,
                vx: Math.cos(ang) * spd + p.vx * 0.2,
                vy: Math.abs(Math.sin(ang)) * spd + 1.8,
                fuse: subFuse,
                maxFuse: subFuse,
                spin: (k - 2) * 9,
                ownerId: p.ownerId,
                team: p.team,
              });
            }
          } else if (p.kind === 'miniBanana') {
            this.explode(p.x, p.y, 1.7, 26, 10.5, p.ownerId, evs, 0, 0, 'banana');
          } else if (p.kind === 'cluster') {
            this.explode(p.x, p.y, spec.radius, spec.dmg, spec.knock, p.ownerId, evs, 0, 0, 'cluster');
            // 破片菠萝弹：更可控的 5 枚触地即爆破片
            const fanOffsets = [-0.64, -0.32, 0, 0.32, 0.64];
            for (let k = 0; k < 5; k++) {
              const ang = Math.PI * 0.5 + fanOffsets[k] + this.rng.range(-0.04, 0.04);
              const spd = 7.4 + this.rng.range(0, 1.8);
              spawned.push({
                id: this.nextEntityId++,
                kind: 'clusterFrag',
                x: p.x,
                y: p.y + 0.32,
                vx: Math.cos(ang) * spd + p.vx * 0.12,
                vy: Math.abs(Math.sin(ang)) * spd + 1.2,
                fuse: 3.5,
                maxFuse: 3.5,
                spin: (k - 2) * 7,
                ownerId: p.ownerId,
                team: p.team,
              });
            }
          } else if (p.kind === 'holy') {
            this.explode(p.x, p.y, spec.radius, spec.dmg, spec.knock, p.ownerId, evs, 0, 0, 'holy');
          } else {
            const er = p.kind === 'goldEgg' ? 2.15 : spec.radius;
            const edmg = p.kind === 'goldEgg' ? 40 : spec.dmg;
            const eknock = p.kind === 'goldEgg' ? 14 : spec.knock;
            this.explode(p.x, p.y, er, edmg, eknock, p.ownerId, evs);
          }
        }
        continue;
      }

      // 4) 触爆系（火箭弹 / 空袭飞弹 / 破片子雷 / 汽油燃烧瓶）：碰撞地形或角色即爆
      const canHitTerrain = p.kind !== 'clusterFrag' || age > 0.1;
      const hitSolid = canHitTerrain && this.terrain.solidWorld(nx, ny);
      let hitEntity = false;
      if (age > 0.11) {
        for (const w of this.worms) {
          if (!w.alive) continue;
          if (w.id === p.ownerId && age < 0.25) continue;
          const bSc = w.bodyScale || 1;
          if (Math.hypot(nx - w.x, ny - (w.y + 0.5 * bSc)) < 0.48 * Math.max(1, bSc * 0.88)) {
            hitEntity = true;
            break;
          }
        }
        if (!hitEntity) {
          for (const b of this.barrels) {
            if (!b.alive) continue;
            if (Math.hypot(nx - b.x, ny - (b.y + 0.45)) < 0.46) {
              hitEntity = true;
              break;
            }
          }
        }
      }

      if (hitSolid || hitEntity || p.fuse <= 0) {
        const bx = hitSolid ? p.x : nx;
        const by = hitSolid ? p.y : ny;
        const travelDist =
          p.startX !== undefined && p.startY !== undefined
            ? Math.hypot(bx - p.startX, by - p.startY)
            : 0;
        this.projs.splice(i, 1);

        if (p.kind === 'clusterFrag') {
          this.explode(bx, by, 1.55, 24, 9.5, p.ownerId, evs, 0, 0, 'cluster');
        } else if (p.kind === 'meteor') {
          this.explode(bx, by, 2.35, 38, 15.5, p.ownerId, evs, 0, 0, 'barrel');
          this.spawnFireBlobs(bx, by + 0.14, 5, p.ownerId);
        } else if (p.kind === 'petrol') {
          this.explode(bx, by, spec.radius, spec.dmg, spec.knock, p.ownerId, evs, 0, 0, 'petrol');
          this.spawnFireBlobs(bx, by + 0.16, 10, p.ownerId);
        } else {
          this.explode(
            bx,
            by,
            spec.radius,
            spec.dmg,
            spec.knock,
            p.ownerId,
            evs,
            0,
            0,
            'default',
            travelDist
          );
        }
        continue;
      }

      p.x = nx;
      p.y = ny;
    }

    if (spawned.length > 0) {
      this.projs.push(...spawned);
    }
  }

  /** 红油桶真实物理：重力下落、弧面弹跳滚动、爆炸推飞与落海消散 */
  private stepBarrels(dt: number, evs: WormEv[]): void {
    const grav = this.effectiveGravity(SIM_CFG.gravity);
    for (const b of this.barrels) {
      if (!b.alive) continue;
      const onFloor = this.terrain.solidWorld(b.x, b.y - 0.05);
      if (!onFloor || Math.hypot(b.vx, b.vy) > 0.12) {
        b.vy -= grav * dt;
        let nx = clamp(b.x + b.vx * dt, -this.terrain.halfW - 2.5, this.terrain.halfW + 2.5);
        let ny = b.y + b.vy * dt;
        if (this.terrain.solidWorld(nx, ny)) {
          const { nx: gx, ny: gy } = this.terrain.normalWorld(b.x, b.y);
          const vn = b.vx * gx + b.vy * gy;
          if (vn < 0 && Math.abs(vn) > 2.4) {
            const tx = -gy;
            const ty = gx;
            const vt = b.vx * tx + b.vy * ty;
            b.vx = -vn * 0.32 * gx + vt * 0.72 * tx;
            b.vy = -vn * 0.32 * gy + vt * 0.72 * ty;
          } else {
            b.vy = 0;
            b.vx += gx * 3.8 * dt;
            b.vx *= Math.max(0, 1 - (gy > 0.9 ? 6.5 : 2.2) * dt);
          }
          nx = b.x;
          ny = b.y;
          for (let k = 0; k < 18 && this.terrain.solidWorld(nx, ny); k++) {
            nx += gx * 0.025;
            ny += gy * 0.025;
          }
        } else if (Math.abs(b.vy) < 0.7 && this.terrain.solidWorld(nx, ny - 0.06)) {
          const { nx: gx, ny: gy } = this.terrain.normalWorld(nx, ny - 0.03);
          b.vx += gx * 4.2 * dt;
          b.vx *= Math.max(0, 1 - (gy > 0.9 ? 6.2 : 2.2) * dt);
        }
        b.x = nx;
        b.y = ny;
        if (Math.hypot(b.vx, b.vy) < 0.12 && this.terrain.solidWorld(b.x, b.y - 0.05)) {
          b.vx = 0;
          b.vy = 0;
        }
      }
      if (b.y <= this.waterY || Math.abs(b.x) > this.terrain.halfW + 3) {
        b.alive = false;
        evs.push({ type: 'splash', x: b.x, y: this.waterY });
      }
    }
  }

  private stepMines(dt: number, evs: WormEv[]): void {
    for (const m of this.mines) {
      if (!m.alive) continue;

      // 地雷重力与弧面弹跳物理
      if (!this.terrain.solidWorld(m.x, m.y - 0.04) || Math.hypot(m.vx, m.vy) > 0.1) {
        m.vy -= this.effectiveGravity(SIM_CFG.gravity) * dt;
        let nx = m.x + m.vx * dt;
        let ny = m.y + m.vy * dt;
        if (this.terrain.solidWorld(nx, ny)) {
          const { nx: gx, ny: gy } = this.terrain.normalWorld(m.x, m.y);
          const vn = m.vx * gx + m.vy * gy;
          if (vn < 0 && Math.abs(vn) > 2.0) {
            const tx = -gy,
              ty = gx;
            const vt = m.vx * tx + m.vy * ty;
            m.vx = -vn * 0.42 * gx + vt * 0.7 * tx;
            m.vy = -vn * 0.42 * gy + vt * 0.7 * ty;
          } else {
            m.vy = 0;
            m.vx *= Math.max(0, 1 - 8 * dt);
          }
          nx = m.x;
          ny = m.y;
          for (let k = 0; k < 14 && this.terrain.solidWorld(nx, ny); k++) {
            nx += gx * 0.025;
            ny += gy * 0.025;
          }
        }
        m.x = nx;
        m.y = ny;
      }

      if (m.y <= this.waterY) {
        m.alive = false;
        evs.push({ type: 'splash', x: m.x, y: this.waterY });
        continue;
      }

      // 感应靠近虫子触发
      if (!m.triggered) {
        for (const w of this.worms) {
          if (!w.alive) continue;
          if (Math.hypot(w.x - m.x, w.y + 0.4 - m.y) <= 1.55) {
            m.triggered = true;
            m.fuse = 1.35;
            this.mineBeepAcc.set(m.id, 0);
            evs.push({ type: 'mineTick', x: m.x, y: m.y });
            break;
          }
        }
      } else {
        m.fuse -= dt;
        const acc = (this.mineBeepAcc.get(m.id) ?? 0) + dt;
        if (acc >= 0.32 && m.fuse > 0) {
          this.mineBeepAcc.set(m.id, 0);
          evs.push({ type: 'mineTick', x: m.x, y: m.y });
        } else {
          this.mineBeepAcc.set(m.id, acc);
        }

        if (m.fuse <= 0) {
          m.alive = false;
          if (m.dud) {
            evs.push({ type: 'mineTick', x: m.x, y: m.y, dud: true });
            evs.push({ type: 'banner', text: CALLOUTS.dud, tone: 'gold' });
          } else {
            this.explode(m.x, m.y + 0.15, 2.4, 45, 14.5, -1, evs);
          }
        }
      }
    }
  }

  private stepCrates(dt: number, evs: WormEv[]): void {
    for (const c of this.crates) {
      if (!c.alive) continue;

      if (c.chute) {
        c.vy = -3.2;
        const nx = clamp(c.x + this.wind * 0.85 * dt, -this.terrain.halfW + 2, this.terrain.halfW - 2);
        const ny = c.y + c.vy * dt;
        if (this.terrain.solidWorld(nx, ny)) {
          c.x = nx;
          c.y = ny;
          for (let k = 0; k < 20 && this.terrain.solidWorld(c.x, c.y); k++) {
            c.y += 0.025;
          }
          c.vy = 0;
          c.chute = false;
        } else {
          c.x = nx;
          c.y = ny;
        }
      } else if (!this.terrain.solidWorld(c.x, c.y - 0.04)) {
        c.vy = Math.max(c.vy - SIM_CFG.gravity * dt, -14);
        const ny = c.y + c.vy * dt;
        if (this.terrain.solidWorld(c.x, ny)) {
          c.y = ny;
          for (let k = 0; k < 24 && this.terrain.solidWorld(c.x, c.y); k++) {
            c.y += 0.025;
          }
          c.vy = 0;
        } else {
          c.y = ny;
        }
      }

      if (c.y <= this.waterY) {
        c.alive = false;
        evs.push({ type: 'splash', x: c.x, y: this.waterY });
        continue;
      }

      // 虫子触碰拾取
      for (const w of this.worms) {
        if (!w.alive) continue;
        if (Math.hypot(w.x - c.x, w.y + 0.45 - (c.y + 0.35)) <= 1.25) {
          c.alive = false;
          if (c.kind === 'heal') {
            w.hp = Math.min(w.maxHp, w.hp + 35);
          } else if (c.weapon) {
            const add =
              c.weapon === 'dynamite' || c.weapon === 'airstrike' || c.weapon === 'holy'
                ? 1
                : 2;
            if (this.scavengeMode) {
              this.grantScavengeWeapon(w.team, c.weapon, add, c.x, c.y, evs);
            } else {
              this.ammo[w.team][c.weapon] += add;
            }
          }
          evs.push({
            type: 'crate',
            kind: c.kind,
            picked: true,
            weapon: c.weapon,
            x: c.x,
            y: c.y,
          });
          break;
        }
      }
    }
  }

  /** 更新全部虫体运动、斜坡滑行、水面打水漂、落地坠伤与溺水检测 */
  private stepWorms(dt: number, evs: WormEv[]): void {
    for (const w of this.worms) {
      if (!w.alive) continue;
      const sc = w.bodyScale || 1;
      if (w.hurtT > 0) w.hurtT = Math.max(0, w.hurtT - dt);
      if (w.getupT && w.getupT > 0) w.getupT = Math.max(0, w.getupT - dt);
      if (w.jumpWindowT && w.jumpWindowT > 0) {
        w.jumpWindowT = w.grounded ? 0 : Math.max(0, w.jumpWindowT - dt);
      }
      if (w.grounded && !w.sliding && !w.skid) {
        w.coyoteT = 0.11;
      } else if (w.coyoteT && w.coyoteT > 0) {
        w.coyoteT = Math.max(0, w.coyoteT - dt);
      }

      this.depenetrateWorm(w);

      // 0) 顺风降落伞自动展开保护（原版经典：手持降落伞从高台落下 vy < -3.0 自动开伞免摔伤！）
      if (
        w.id === this.activeId &&
        this.phase === 'turn' &&
        this.weapon === 'parachute' &&
        !w.grounded &&
        !w.parachute &&
        !w.jetpack &&
        !w.rope?.active &&
        !w.sliding &&
        w.vy < -3.0
      ) {
        w.parachute = true;
        evs.push({ type: 'parachute', wormId: w.id, open: true, x: w.x, y: w.y + 0.6 });
      }

      // 0.5) 忍者钩绳真实单摆约束物理步进
      if (w.rope?.active) {
        const rp = w.rope;
        w.vy -= this.effectiveGravity(SIM_CFG.gravity) * dt;
        let nx = w.x + w.vx * dt;
        let ny = w.y + w.vy * dt;

        // 先检测基础岩壁碰撞并温和反弹
        if (this.wormCollides(nx, w.y, sc)) {
          w.vx = -w.vx * 0.35;
          nx = w.x;
        }
        if (this.wormCollides(nx, ny, sc)) {
          w.vy = -w.vy * 0.25;
          ny = w.y;
        }

        // 单摆绳长径向投影约束（角色挂点为胸心 y + 0.45）
        const wy = ny + 0.45;
        const rx = nx - rp.ax;
        const ry = wy - rp.ay;
        const dist = Math.hypot(rx, ry);
        if (dist > rp.len && dist > 1e-4) {
          const ux = rx / dist;
          const uy = ry / dist;
          const targetX = rp.ax + ux * rp.len;
          const targetY = rp.ay + uy * rp.len - 0.45;
          if (!this.wormCollides(targetX, targetY, sc)) {
            nx = targetX;
            ny = targetY;
          }
          // 消除向外拉伸的径向速度分量，保留切向摆动动能
          const vRad = w.vx * ux + w.vy * uy;
          if (vRad > 0) {
            w.vx -= vRad * ux;
            w.vy -= vRad * uy;
          }
          w.vx *= 0.996;
          w.vy *= 0.996;
        }
        w.x = clamp(nx, -this.terrain.halfW - 1.5, this.terrain.halfW + 1.5);
        w.y = ny;
        w.grounded = false;
      }
      // 斜坡贴地滑行翻滚（W.M.D. Skid）：顺坡摩擦减速 + 扬尘 + 滑出崖边坠海张力！
      else if (w.grounded && w.skid && !w.jetpack && !w.parachute) {
        if (!this.wormHasGround(w.x, w.y, sc)) {
          w.grounded = false;
          w.skid = false;
          w.sliding = true;
        } else {
          const { nx: gx, ny: gy } = this.terrain.normalWorld(w.x, w.y - 0.05);
          w.vx += gx * 5.8 * dt;
          w.vx *= Math.max(0, 1 - (gy > 0.9 ? 4.4 : 1.75) * dt);
          const stepX = clamp(w.x + w.vx * dt, -this.terrain.halfW - 2.5, this.terrain.halfW + 2.5);
          if (!this.wormCollides(stepX, w.y, sc)) {
            w.x = stepX;
            let snapped = false;
            for (let drop = 0.03; drop <= 0.65; drop += 0.03) {
              if (this.wormCollides(w.x, w.y - drop, sc)) {
                w.y = w.y - drop + 0.03;
                snapped = true;
                break;
              }
            }
            if (!snapped && !this.wormHasGround(w.x, w.y, sc)) {
              w.grounded = false;
              w.skid = false;
              w.sliding = true;
            }
          } else {
            // 滑行撞到岩壁轻微反弹减速
            let climbed = false;
            for (let cl = 0.03; cl <= 0.42; cl += 0.03) {
              if (!this.wormCollides(stepX, w.y + cl, sc)) {
                w.x = stepX;
                w.y += cl;
                climbed = true;
                break;
              }
            }
            if (!climbed) {
              w.vx = -w.vx * 0.35;
            }
          }

          const acc = (this.skidEmitAcc.get(w.id) ?? 0) + dt;
          if (acc >= 0.075 && Math.abs(w.vx) > 1.0) {
            this.skidEmitAcc.set(w.id, 0);
            evs.push({ type: 'skid', wormId: w.id, x: w.x, y: w.y + 0.06, speed: Math.abs(w.vx) });
          } else {
            this.skidEmitAcc.set(w.id, acc);
          }

          if (Math.abs(w.vx) < 0.72 && gy > 0.82) {
            w.vx = 0;
            w.vy = 0;
            w.skid = false;
            w.sliding = false;
            w.getupT = 0.22;
            this.lastPusher.delete(w.id);
            if (!w.pendingDeath && w.y < this.waterY + 1.45 && this.rng.chance(0.75)) {
              evs.push({ type: 'bark', wormId: w.id, kind: 'nearWater' });
            }
          }
        }
      } else if (w.grounded && !w.jetpack && !w.parachute) {
        if (!this.wormHasGround(w.x, w.y, sc)) {
          w.grounded = false;
        } else {
          w.vx = 0;
          w.vy = 0;
        }
      }

      if (!w.rope?.active && (!w.grounded || w.jetpack || w.parachute)) {
        if (!w.jetpack && !w.parachute) {
          w.vy -= this.effectiveGravity(SIM_CFG.gravity) * dt;
          if (w.sliding) {
            w.vx += this.wind * 1.4 * dt;
          }
        }

        // X 方向移动与碰撞
        const nx = w.x + w.vx * dt;
        if (!this.wormCollides(nx, w.y, sc)) {
          w.x = nx;
        } else {
          if (w.sliding && Math.abs(w.vx) > 3.2) {
            w.vx = -w.vx * 0.42;
            evs.push({ type: 'bounce', x: w.x, y: w.y + 0.4, speed: Math.abs(w.vx) });
          } else {
            w.vx = 0;
          }
        }

        // Y 方向移动与落地判定（y >= 28 高空畅通无阻，受重力自然落回）
        const ny = w.y + w.vy * dt;
        if (!this.wormCollides(w.x, ny, sc)) {
          w.y = ny;
        } else if (w.vy <= 0) {
          const impactVy = -w.vy;
          // 向上连续贴合弧形弹坑表面高度
          let snapY = ny;
          for (let k = 0; k < 28 && this.wormCollides(w.x, snapY, sc); k++) {
            snapY += 0.025;
          }
          w.y = snapY;
          const wasLeap = w.leapFlight;
          const wasParachute = !!w.parachute;
          w.leapFlight = false;
          w.geyserGlideT = 0;
          w.geyserHoldT = 0;
          if (w.parachute) {
            w.parachute = false;
            evs.push({ type: 'parachute', wormId: w.id, open: false, x: w.x, y: w.y + 0.6 });
          }

          // 原版百战天虫高处重摔扣血（约 3.5m 落差起算，被炸飞后阈值更敏感；开降落伞 100% 免摔伤！）
          const fallThresh = w.sliding ? 11.4 : 12.4;
          if (
            impactVy > fallThresh &&
            !w.jetpack &&
            !wasParachute &&
            !wasLeap &&
            !this.isRoastMode() &&
            !this.mutators.has('moon')
          ) {
            const fallDmg = Math.min(35, Math.max(1, Math.round((impactVy - fallThresh) * 2.2)));
            const pusher = this.lastPusher.get(w.id) ?? -1;
            this.damageWorm(w, fallDmg, pusher, evs, true, false);
            if (!w.alive) continue;
          }

          if (w.sliding && Math.hypot(w.vx, impactVy) > 9.5) {
            w.vy = impactVy * 0.28;
            w.vx *= 0.68;
            evs.push({ type: 'bounce', x: w.x, y: w.y + 0.1, speed: impactVy });
          } else if (w.sliding && Math.abs(w.vx) > 2.1) {
            // 转入贴坡滑行 Skid 态
            w.vy = 0;
            w.grounded = true;
            w.skid = true;
            evs.push({ type: 'skid', wormId: w.id, x: w.x, y: w.y + 0.06, speed: Math.abs(w.vx) });
          } else {
            const wasSliding = w.sliding;
            w.vy = 0;
            w.vx = 0;
            w.grounded = true;
            w.sliding = false;
            w.skid = false;
            if (wasSliding) w.getupT = 0.18;
            this.lastPusher.delete(w.id);
          }
        } else {
          // 顶撞岩洞天花板
          w.vy = 0;
        }
      }

      // 高速低角贴水面打水漂（W.M.D. WormState_Skimming，每回合限一次）或直接溺亡/出界坠海
      if (w.alive && (w.y <= this.waterY || Math.abs(w.x) > this.terrain.halfW + 3.8)) {
        if (
          !w.skimmed &&
          w.sliding &&
          !w.pendingDeath &&
          Math.abs(w.vx) > 9.0 &&
          w.vy < -1.0 &&
          Math.abs(w.vx) > Math.abs(w.vy) * 1.15
        ) {
          w.skimmed = true;
          w.y = this.waterY + 0.16;
          w.vy = clamp(Math.abs(w.vy) * 0.65, 4.6, 7.6);
          w.vx *= 0.78;
          w.grounded = false;
          evs.push({ type: 'skim', wormId: w.id, x: w.x, y: this.waterY });
          evs.push({ type: 'splash', x: w.x, y: this.waterY });
          evs.push({ type: 'bark', wormId: w.id, kind: 'skim' });
          evs.push({ type: 'banner', text: CALLOUTS.skim, tone: 'blue' });
          continue;
        }

        w.alive = false;
        w.drowned = true;
        w.pendingDeath = false;
        w.hp = 0;
        w.vx = 0;
        w.vy = 0;
        w.jetpack = false;
        w.parachute = false;
        if (w.rope) w.rope.active = false;
        w.pneumaticT = 0;
        w.sliding = false;
        w.skid = false;

        const killerId = this.lastPusher.get(w.id);
        if (killerId !== undefined && killerId >= 0) {
          const killer = this.worms[killerId];
          if (killer && killer.team !== w.team) {
            killer.kills++;
            this.turnKills++;
            evs.push({ type: 'bark', wormId: killer.id, kind: 'kill' });
          }
        }
        evs.push({ type: 'splash', x: w.x, y: this.waterY });
        evs.push({ type: 'die', wormId: w.id, x: w.x, y: this.waterY, drowned: true });
        if (w.team === 1) {
          const coinAmt = w.isBoss ? 50 : 18;
          this.coinsEarnedInMatch += coinAmt;
          evs.push({ type: 'coin', x: w.x, y: this.waterY + 0.6, amount: coinAmt });
        }
      }
    }
  }

  /** 执行爆炸挖坑、虫体伤害击飞、错峰油桶链爆与补给箱殉爆 */
  private explode(
    bx: number,
    by: number,
    baseRadius: number,
    maxDmg: number,
    maxKnock: number,
    ownerId: number,
    evs: WormEv[],
    dirBiasX = 0,
    dirBiasY = 0,
    style: BoomStyle = 'default',
    travelDist = 0
  ): void {
    const owner = ownerId >= 0 ? this.worms[ownerId] : undefined;
    const ownerScaleR = (owner ? 1 + (owner.bodyScale - 1) * 0.32 : 1) * (owner?.blastMul ?? 1);
    const ownerScalePow = owner ? 1 + (owner.bodyScale - 1) * 0.32 : 1;
    // 若角色已绑定 squad 个体 dmgMul（内部已计算 campAtkLv），不再二次叠乘 this.atkMul！
    const teamAtkK =
      owner?.dmgMul !== undefined ? owner.dmgMul : owner && owner.team === 0 ? this.atkMul : 1;
    const ownerKnockK = owner?.knockMul ?? 1;
    const smashRScale = this.isRoastMode() ? 1.16 : 1;
    const suddenDmgMul = (this.scavengeMode || this.isRanked) && this.round >= 5 ? 1.25 : 1;

    const r = baseRadius * SIM_CFG.blastScale * smashRScale * ownerScaleR;
    const dmgBase = maxDmg * teamAtkK * ownerScalePow * suddenDmgMul;
    const knockBase = maxKnock * ownerScalePow * ownerKnockK;

    const cut = this.terrain.carve(bx, by, r);
    // 保证爆炸结束后即使进入 settle 空地无伤阶段，镜头也有充足时间展示弹坑、烟尘与结果，不瞬间切走！
    this.postBoomHoldT = Math.max(this.postBoomHoldT, this.mode === 'bot' ? 0.3 : 1.15);
    evs.push({
      type: 'boom',
      x: bx,
      y: by,
      radius: r,
      power: clamp(dmgBase / 75, 0.2, 1.35),
      style,
      travelDist: travelDist > 0 ? travelDist : undefined,
      chips: cut.chips,
    });

    const hitR = r * 1.18 + 0.35;
    let swapCandidate: Worm | null = null;
    let hitEnemyDirectly = false;

    // 伤害并击飞角色（按角色真实 bodyScale 高度中心测距，采用近心高爆发 t^1.12 曲线）
    for (const w of this.worms) {
      if (!w.alive) continue;
      const wx = w.x;
      const wy = w.y + 0.5 * (w.bodyScale || 1);
      const d = Math.hypot(wx - bx, wy - by);

      if (d < hitR) {
        const rawT = Math.max(0, 1 - d / hitR);
        const t = Math.pow(rawT, 1.12);
        const dmg = Math.max(1, Math.round(dmgBase * t));
        this.damageWorm(w, dmg, ownerId, evs);
        if (owner && owner.team !== w.team) {
          hitEnemyDirectly = true;
        }

        if (w.alive) {
          let nx = wx - bx + dirBiasX * 0.6;
          let ny = wy - (by - 0.36) + dirBiasY * 0.4;
          const nl = Math.hypot(nx, ny) || 1;
          nx /= nl;
          ny = Math.max(0.32, ny / nl);
          const n2 = Math.hypot(nx, ny) || 1;
          nx /= n2;
          ny /= n2;

          const smashMul = this.isRoastMode() ? 1 + w.smashPct / 55 : 1;
          const imp = knockBase * (0.35 + 0.65 * rawT) * smashMul * (w.knockResist ?? 1);
          w.vx += nx * imp;
          w.vy = Math.max(w.vy + ny * imp, 3.2);
          w.y += 0.08;
          w.grounded = false;
          w.sliding = true;
          w.skid = false;
          w.jetpack = false;
          w.parachute = false;
          if (w.rope) w.rope.active = false;
          w.drillT = 0;
          w.pneumaticT = 0;
          if (ownerId >= 0) {
            this.lastPusher.set(w.id, ownerId);
            if (owner && owner.team !== w.team && !swapCandidate) {
              swapCandidate = w;
            }
          }
        }
      } else if (d < hitR + 1.8) {
        // 唤醒弹坑边缘虫体使其自然落入新坑面
        w.grounded = false;
      }
    }

    // 超远距离精准直击高光（对标 W.M.D. Replay_WeaponTravelTheshold）
    if (hitEnemyDirectly && travelDist >= 24 && !this.turnHighlightEmitted) {
      this.turnHighlightEmitted = true;
      evs.push({
        type: 'highlight',
        kind: 'sniper',
        x: bx,
        y: by,
        value: Math.round(travelDist),
      });
      evs.push({ type: 'banner', text: CALLOUTS.sniper, tone: 'gold' });
    }

    // 冲击波推飞并触发地雷
    for (const m of this.mines) {
      if (!m.alive) continue;
      const d = Math.hypot(m.x - bx, m.y + 0.2 - by);
      if (d < hitR) {
        const t = Math.max(0.25, 1 - d / hitR);
        let nx = m.x - bx;
        let ny = m.y + 0.3 - (by - 0.3);
        const nl = Math.hypot(nx, ny) || 1;
        nx /= nl;
        ny = Math.max(0.35, ny / nl);
        m.vx += nx * knockBase * 0.75 * t;
        m.vy = Math.max(m.vy + ny * knockBase * 0.75 * t, 3.0);
        if (!m.triggered) {
          m.triggered = true;
          m.fuse = 0.85;
        }
      }
    }

    // 错峰多米诺引爆油桶（0.14s 阶梯延迟 + 炸后散落跳跃残火！未立即炸毁的油桶受冲击波推飞滚动）
    let barrelChainIdx = 0;
    for (const b of this.barrels) {
      if (!b.alive) continue;
      const d = Math.hypot(b.x - bx, b.y + 0.45 - by);
      if (d < hitR) {
        const t = Math.max(0.15, 1 - d / hitR);
        const dmg = Math.max(10, Math.round(dmgBase * (1 - d / hitR)));
        b.hp -= dmg;
        if (b.hp <= 0) {
          b.alive = false;
          barrelChainIdx++;
          this.pendingExplosions.push({
            delay: 0.14 * barrelChainIdx,
            x: b.x,
            y: b.y + 0.4,
            r: 2.75 * SIM_CFG.blastScale,
            dmg: 52,
            knock: 16,
            ownerId,
            style: 'barrel',
            spawnOilFire: true,
          });
        } else {
          let nx = b.x - bx;
          let ny = b.y + 0.45 - (by - 0.3);
          const nl = Math.hypot(nx, ny) || 1;
          nx /= nl;
          ny = Math.max(0.35, ny / nl);
          b.vx += nx * knockBase * 0.65 * t;
          b.vy = Math.max(b.vy + ny * knockBase * 0.65 * t, 2.8);
        }
      }
    }

    // 补给箱被炸触发中型殉爆（经典 Worms 炸箱陷阱）
    for (const c of this.crates) {
      if (!c.alive) continue;
      if (Math.hypot(c.x - bx, c.y + 0.35 - by) < Math.max(1.15, r * 0.95)) {
        c.alive = false;
        this.pendingExplosions.push({
          delay: 0.08,
          x: c.x,
          y: c.y + 0.35,
          r: 1.9 * SIM_CFG.blastScale,
          dmg: 32,
          knock: 11.5,
          ownerId,
          style: 'crate',
        });
      }
    }

    // 爆炸气浪震飞明牌地面武器（可把神装震向己方，或直接炸塌其脚下岩石送入大海销毁！）
    for (const l of this.groundLoots) {
      if (!l.alive) continue;
      const d = Math.hypot(l.x - bx, l.y + 0.35 - by);
      if (d < hitR + 0.5) {
        const t = Math.max(0.2, 1 - d / (hitR + 0.5));
        let nx = l.x - bx;
        let ny = l.y + 0.35 - (by - 0.3);
        const nl = Math.hypot(nx, ny) || 1;
        nx /= nl;
        ny = Math.max(0.45, ny / nl);
        l.vx += nx * knockBase * 0.55 * t;
        l.vy = Math.max(l.vy + ny * knockBase * 0.52 * t, 3.4);
      }
    }

    // 远程炮火命中海岛奇观机关红钮 → 隔空引爆激活！
    const trigTeam: 0 | 1 = owner ? owner.team : this.activeTeam;
    for (const g of this.gadgets) {
      if (g.usesLeft <= 0 || g.cooldown > 0) continue;
      if (Math.hypot(g.x - bx, g.y + 0.55 - by) < Math.max(1.38, r * 0.92)) {
        this.triggerGadget(g, trigTeam, true, evs);
      }
    }

    if (swapCandidate) {
      this.tryTriggerSwap(ownerId, swapCandidate, evs);
    }
  }

  /** 「移形换位」词条：炸伤对手且双方均存活时，当场互换双方坐标！ */
  private tryTriggerSwap(attackerId: number, victim: Worm, evs: WormEv[]): void {
    if (!this.mutators.has('swap') || this.swappedThisTurn || attackerId < 0) return;
    const atk = this.worms[attackerId];
    if (!atk || !atk.alive || !victim.alive || atk.team === victim.team) return;

    const ax = atk.x;
    const ay = atk.y;
    const vx = victim.x;
    const vy = victim.y;

    atk.x = vx;
    atk.y = vy + 0.08;
    atk.vx = 0;
    atk.vy = 1.6;
    atk.grounded = false;
    atk.moveGoalX = null;

    victim.x = ax;
    victim.y = ay + 0.08;
    victim.vx *= 0.25;
    victim.vy = Math.min(victim.vy, 3.8);
    victim.grounded = false;

    this.swappedThisTurn = true;
    evs.push({ type: 'swap', x0: ax, y0: ay + 0.5, x1: vx, y1: vy + 0.5 });
    evs.push({ type: 'banner', text: CALLOUTS.swap, tone: 'gold' });
  }

  private damageWorm(
    victim: Worm,
    dmg: number,
    attackerId: number,
    evs: WormEv[],
    isFall = false,
    isFire = false,
    noTurnLoss = false
  ): void {
    if (!victim.alive || dmg <= 0) return;
    victim.smashPct = Math.min(
      999,
      victim.smashPct + dmg * (this.isRoastMode() ? 1.55 : 1.1)
    );

    if (this.mutators.has('giant')) {
      victim.bodyScale = Math.min(1.85, victim.bodyScale + 0.18);
    }

    if (this.isRoastMode()) {
      victim.hp = Math.max(
        1,
        Math.round(victim.maxHp * Math.max(0.02, 1 - Math.min(0.98, victim.smashPct * 0.0042)))
      );
      victim.hurtT = 0.45;
      victim.turnDmg = (victim.turnDmg ?? 0) + dmg;
      if (attackerId >= 0) {
        const atk = this.worms[attackerId];
        if (atk && atk.team !== victim.team) {
          atk.damageDealt += dmg;
          this.turnDealtEnemyDmg += dmg;
        }
      }
      evs.push({
        type: 'hurt',
        wormId: victim.id,
        dmg,
        x: victim.x,
        y: victim.y + 0.9 * (victim.bodyScale || 1),
        fall: isFall || undefined,
        fire: isFire || undefined,
      });
      return;
    }

    const actual = Math.min(victim.hp, dmg);
    victim.hp -= actual;
    victim.hurtT = 0.45;
    if (actual > 0) {
      victim.turnDmg = (victim.turnDmg ?? 0) + actual;
    }

    if (attackerId >= 0) {
      const atk = this.worms[attackerId];
      if (atk && atk.team !== victim.team) {
        atk.damageDealt += actual;
        this.turnDealtEnemyDmg += actual;
      }
    }

    if (actual > 0) {
      // 百战天虫原版核心规则：行动角色在 turn 阶段自己吃摔伤/踩雷/火焰/爆炸伤害，立即失控并结束本回合！（毒雾环境扣血不剥夺控制权）
      if (!noTurnLoss && this.phase === 'turn' && victim.id === this.activeId) {
        this.turnLossTriggered = true;
        victim.jetpack = false;
        victim.parachute = false;
        if (victim.rope) victim.rope.active = false;
        victim.drillT = 0;
        victim.pneumaticT = 0;
        this.charging = false;
        this.charge = 0;
      }
      evs.push({
        type: 'hurt',
        wormId: victim.id,
        dmg: actual,
        x: victim.x,
        y: victim.y + 0.9 * (victim.bodyScale || 1),
        fall: isFall || undefined,
        fire: isFire || undefined,
      });
      if (victim.hp > 0) {
        if (actual >= 38) {
          evs.push({ type: 'bark', wormId: victim.id, kind: 'bigHurt' });
        } else if (!isFire && this.rng.chance(0.32)) {
          evs.push({ type: 'bark', wormId: victim.id, kind: 'hurt' });
        }
      }
    }

    // 陆地归零不瞬间原地冻结，而是保留击飞抛物直至 settle -> damage 阶段自爆谢幕留墓碑！
    if (victim.hp <= 0 && !victim.pendingDeath) {
      victim.hp = 0;
      victim.pendingDeath = true;
      victim.pendingKillerId = attackerId;
      victim.jetpack = false;
      victim.drillT = 0;
    }
  }

  private hasTeamWiped(): boolean {
    let a0 = 0,
      a1 = 0;
    for (const w of this.worms) {
      if (!w.alive || w.pendingDeath) continue;
      if (w.team === 0) a0++;
      else a1++;
    }
    return a0 === 0 || a1 === 0;
  }

  private finishTurnOrMatch(evs: WormEv[]): void {
    let alive0 = 0,
      alive1 = 0;
    for (const w of this.worms) {
      if (!w.alive) continue;
      if (w.team === 0) alive0++;
      else alive1++;
    }

    if (alive0 === 0 && alive1 === 0) {
      this.winner = 2;
      this.phase = 'over';
      evs.push({ type: 'banner', text: CALLOUTS.draw, tone: 'gold' });
      return;
    }
    if (alive1 === 0) {
      this.winner = 0;
      this.phase = 'over';
      evs.push({ type: 'banner', text: CALLOUTS.win_red, tone: 'red' });
      return;
    }
    if (alive0 === 0) {
      this.winner = 1;
      this.phase = 'over';
      evs.push({ type: 'banner', text: CALLOUTS.win_blue, tone: 'blue' });
      return;
    }

    // 轮换下一队与队内下一只存活角色（双盲齐射模式下双方同回合已齐射，每轮回到 0 队起手）
    const nextTeam: 0 | 1 =
      this.isWegoMode() ? 0 : this.activeTeam === 0 ? 1 : 0;
    const suddenStart =
      this.suddenRoundOverride ??
      (this.isRoastMode() || this.isWegoMode() ? 5 : SIM_CFG.suddenRound);
    if (nextTeam === 0) {
      this.round++;
      if (this.mutators.has('roulette')) {
        this.rollRouletteWeapon(true);
        if (this.pendingEvents.length > 0) {
          evs.push(...this.pendingEvents);
          this.pendingEvents.length = 0;
        }
      }
      if (this.mutators.has('sky_drop')) {
        this.spawnSkyDropHazards(evs);
      }
      // 推进海面冰封解冻、高空毒雾下压、陨石/雷达/失重与机关冷却
      this.tickRoundHazardsAndGadgets(evs);
      // 决死回合起每轮自动涨水（若当前海面被极寒冰封泵冰封则暂缓涨水）
      if (this.round >= suddenStart) {
        if (this.iceRoundsLeft <= 0) {
          this.triggerWaterRise();
          if (this.pendingEvents.length > 0) {
            evs.push(...this.pendingEvents);
            this.pendingEvents.length = 0;
          }
        }
        // 吃鸡/排位模式下第 2 轮起每 2 轮仍投放高潮空投补给箱
        if (
          this.scavengeMode &&
          this.round % 2 === 0 &&
          this.crates.filter((c) => c.alive).length < 2
        ) {
          this.spawnSupplyCrate();
          if (this.pendingEvents.length > 0) {
            evs.push(...this.pendingEvents);
            this.pendingEvents.length = 0;
          }
        }
      } else if (
        this.round >= 2 &&
        this.crates.filter((c) => c.alive).length < 2 &&
        this.rng.chance(0.38)
      ) {
        this.spawnSupplyCrate();
        if (this.pendingEvents.length > 0) {
          evs.push(...this.pendingEvents);
          this.pendingEvents.length = 0;
        }
      }
    } else if (this.round >= suddenStart + 3 && this.iceRoundsLeft <= 0) {
      // 超长残局加速涨水，杜绝无限僵局
      this.triggerWaterRise();
      if (this.pendingEvents.length > 0) {
        evs.push(...this.pendingEvents);
        this.pendingEvents.length = 0;
      }
    }

    this.activeTeam = nextTeam;
    this.totalTurns++;

    // 在该队槽位里轮询下一只存活角色
    const teamWorms = this.worms.filter((w) => w.team === nextTeam);
    let cursor = this.teamCursor[nextTeam];
    let chosen: Worm | null = null;
    for (let step = 1; step <= teamWorms.length; step++) {
      const idx = (cursor + step) % teamWorms.length;
      if (teamWorms[idx].alive) {
        chosen = teamWorms[idx];
        this.teamCursor[nextTeam] = idx;
        break;
      }
    }
    if (!chosen) {
      chosen = this.worms.find((w) => w.alive && w.team === nextTeam) ?? null;
    }
    if (!chosen) return;

    for (const w of this.worms) {
      w.moveGoalX = null;
      w.skimmed = false;
      w.skid = false;
      w.turnDmg = 0;
      w.getupT = 0;
      w.drillT = 0;
      w.pneumaticT = 0;
      w.parachute = false;
      if (w.rope) w.rope.active = false;
    }
    this.wegoQueued = null;
    this.turnFiredAttack = false;
    this.turnDealtEnemyDmg = 0;
    this.turnKills = 0;
    this.turnHighlightEmitted = false;
    this.moveBudgetLeft = TAP_MOVE_RANGE;
    this.slingLeapsLeft = 1;
    this.slingLeapArmed = this.moveStyle === 'sling';
    this.swappedThisTurn = false;
    this.eggBannerShownThisTurn = false;

    this.activeId = chosen.id;
    this.phase = 'turn';
    this.postBoomHoldT = 0;
    this.shotsLeft = 2;
    this.charge = 0;
    this.charging = false;
    this.nonChargeConsumed = false;
    this.jetActivatedThisTurn = false;
    this.ropeActivatedThisTurn = false;
    this.turnLossTriggered = false;
    this.turnTimer = this.turnDuration();
    if (this.mutators.has('roulette')) {
      this.weapon = this.rouletteWeapon;
    } else if (this.playRule === 'cards') {
      this.dealCardHand();
    } else if (
      !this.canUse(nextTeam, this.weapon) ||
      this.weapon === 'jetpack' ||
      this.weapon === 'rope' ||
      this.weapon === 'parachute' ||
      this.weapon === 'girder' ||
      this.weapon === 'teleport'
    ) {
      this.weapon = this.fallbackWeaponFor(nextTeam);
    }
    this.targetX = this.findInitialTargetX(nextTeam);
    this.targetY = clamp(chosen.y + 1.8, this.waterY + 1.2, this.terrain.worldH - 2.0);

    // 刷新回合风力（「妖风回旋」词条每回合强制反转强风向！）
    if (this.mutators.has('boomerang')) {
      const nextSign = this.wind >= 0 ? -1 : 1;
      this.wind = nextSign * (0.7 + this.rng.range(0, 0.3)) * SIM_CFG.maxWind;
    } else {
      this.wind =
        clamp(this.wind * 0.35 + this.rng.range(-0.95, 0.95), -1, 1) *
        SIM_CFG.maxWind;
    }

    evs.push({
      type: 'turn',
      wormId: chosen.id,
      team: nextTeam,
      round: this.round,
      wind: this.wind,
    });
  }

  /** 「天降横祸」词条：新回合高空随机砸下油桶与跳跳地雷 */
  private spawnSkyDropHazards(evs: WormEv[]): void {
    const spans = this.terrain.collectStandSpans(this.waterTargetY + 1.1);
    if (spans.length === 0) return;
    const s1 = this.rng.pick(spans);
    const x1 = this.rng.range(s1.x0, s1.x1);
    this.barrels.push({
      id: this.nextEntityId++,
      x: x1,
      y: this.terrain.worldH - 2.2,
      vx: 0,
      vy: 0,
      hp: 30,
      alive: true,
    });
    const s2 = this.rng.pick(spans);
    const x2 = this.rng.range(s2.x0, s2.x1);
    this.mines.push({
      id: this.nextEntityId++,
      x: x2,
      y: this.terrain.worldH - 1.2,
      vx: this.rng.range(-1.4, 1.4),
      vy: -2.0,
      triggered: false,
      fuse: 1.35,
      dud: false,
      alive: true,
    });
    evs.push({ type: 'banner', text: CALLOUTS.sky_drop, tone: 'gold' });
  }

  private wormCollides(x: number, y: number, scale = 1): boolean {
    const s = Math.max(1, scale * 0.86);
    const wr = WORM_R * s;
    const ys = [y + 0.06, y + 0.46 * s, y + 0.86 * s];
    const xs = [x - wr, x, x + wr];
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) {
        if (this.terrain.solidWorld(xs[j], ys[i])) return true;
      }
    }
    return false;
  }

  private wormHasGround(x: number, y: number, scale = 1): boolean {
    const wr = WORM_R * Math.max(1, scale * 0.86);
    const gy = y - 0.06;
    return (
      this.terrain.solidWorld(x - wr, gy) ||
      this.terrain.solidWorld(x, gy) ||
      this.terrain.solidWorld(x + wr, gy)
    );
  }

  private depenetrateWorm(w: Worm): void {
    const sc = w.bodyScale || 1;
    if (!this.wormCollides(w.x, w.y, sc)) return;
    for (let dy = 0.04; dy <= 0.92 * sc; dy += 0.04) {
      if (!this.wormCollides(w.x, w.y + dy, sc)) {
        w.y += dy;
        return;
      }
    }
    for (const dx of [-0.25, 0.25, -0.5, 0.5]) {
      if (!this.wormCollides(w.x + dx, w.y, sc)) {
        w.x += dx;
        return;
      }
    }
  }

  /** 在群岛安全平台上交错拉开生成两队共 8 只虫子 */
  private spawnWorms(): void {
    const spans = this.terrain.collectStandSpans(this.waterY + 1.2);
    // 生成均匀候选站立点
    const candidates: Array<{ x: number; y: number }> = [];
    for (const sp of spans) {
      for (let x = sp.x0; x <= sp.x1 + 0.01; x += 0.9) {
        if (!this.wormCollides(x, sp.y)) {
          candidates.push({ x, y: sp.y });
        }
      }
    }
    candidates.sort((a, b) => a.x - b.x);

    // 按每队人数动态划分扇区（支持 2v2 王牌排位 / 3v3 / 4v4 经典），左右穿插交错对峙
    const perTeam = Math.max(1, Math.min(4, this.squadSize));
    const totalZones = perTeam * 2;
    const zoneTeams: Array<0 | 1> = [];
    for (let z = 0; z < totalZones; z++) {
      // 前半交错 [0,1,...], 后半对称反交错，确保左右出生公平
      zoneTeams.push((z < perTeam ? z % 2 : (z + 1) % 2) as 0 | 1);
    }
    if (this.rng.chance(0.5)) {
      for (let i = 0; i < zoneTeams.length; i++) {
        zoneTeams[i] = zoneTeams[i] === 0 ? 1 : 0;
      }
    }

    const pickedByTeam: [Array<{ x: number; y: number }>, Array<{ x: number; y: number }>] = [
      [],
      [],
    ];
    const usedPts: Array<{ x: number; y: number }> = [];

    const hw = this.terrain.halfW;
    const zoneSpan = ((hw - 2.2) * 2) / totalZones;
    const minDist = hw < 22 ? 2.0 : 2.6;
    for (let z = 0; z < totalZones; z++) {
      const z0 = -(hw - 2.2) + z * zoneSpan;
      const z1 = z0 + zoneSpan;
      const inZone = candidates.filter(
        (c) =>
          c.x >= z0 &&
          c.x < z1 &&
          usedPts.every((u) => Math.hypot(u.x - c.x, u.y - c.y) >= minDist)
      );
      let pt: { x: number; y: number };
      if (inZone.length > 0) {
        pt = this.rng.pick(inZone);
      } else {
        const avail = candidates.filter((c) =>
          usedPts.every((u) => Math.hypot(u.x - c.x, u.y - c.y) >= Math.max(1.6, minDist - 0.5))
        );
        const fbX = -(hw * 0.65) + z * ((hw * 1.3) / Math.max(1, totalZones - 1));
        pt =
          avail.length > 0
            ? avail[Math.min(avail.length - 1, Math.floor((z / totalZones) * avail.length))]
            : { x: fbX, y: Math.max(5.6, this.terrain.surfaceY(fbX)) };
      }
      usedPts.push(pt);
      pickedByTeam[zoneTeams[z]].push(pt);
    }

    this.worms = [];
    const roster = SPECIES_ROSTER[this.species] ?? SPECIES_ROSTER.duck;
    let idCounter = 0;
    for (const team of [0, 1] as const) {
      const bird: BirdKind =
        this.species === 'goose'
          ? team === 0
            ? 'goose'
            : 'duck'
          : team === 0
            ? 'duck'
            : 'goose';
      const eliteHp = this.isRanked || (this.scavengeMode && perTeam <= 2);
      const baseHp = eliteHp ? 115 : team === 0 ? this.playerMaxHp : 100;
      for (let slot = 0; slot < perTeam; slot++) {
        const pt = pickedByTeam[team][slot] ?? pickedByTeam[team][0];
        const facing: 1 | -1 = pt.x <= 0 ? 1 : -1;
        const teamSquad = team === 0 ? this.squad : this.squad1;
        const hero = teamSquad ? teamSquad[slot % teamSquad.length] : null;
        const uHp = eliteHp ? 115 : hero ? hero.maxHp : baseHp;
        this.worms.push({
          id: idCounter++,
          team,
          slot: hero ? hero.slot : slot,
          hat: hero ? hero.hat : slot,
          bird: hero ? hero.bird : bird,
          name: hero ? hero.name : (roster[team]?.[slot] ?? (team === 0 ? DUCK_NAMES[slot] : GOOSE_NAMES[slot])),
          x: pt.x,
          y: pt.y,
          vx: 0,
          vy: 0,
          facing,
          aim: 0.35,
          hp: uHp,
          maxHp: uHp,
          alive: true,
          drowned: false,
          grounded: true,
          sliding: false,
          jetpack: false,
          fuel: 0,
          hurtT: 0,
          kills: 0,
          damageDealt: 0,
          smashPct: 0,
          moveGoalX: null,
          leapFlight: false,
          bodyScale: hero ? hero.bodyScale : 1,
          isBoss: false,
          eggDistAcc: 0,
          heroId: hero?.heroId,
          dmgMul: hero?.dmgMul,
          blastMul: hero?.blastMul,
          knockMul: hero?.knockMul,
          knockResist: hero?.knockResist,
        });
      }
    }
  }

  /** 单人闯关确定性布阵：左侧部署肥鸭特攻队，右侧高台堡垒部署守关大鹅帮与战术油桶 */
  private spawnCampaignStage(stage: StageSpec): void {
    const spans = this.terrain.collectStandSpans(this.waterY + 1.2);
    const candidates: Array<{ x: number; y: number }> = [];
    for (const sp of spans) {
      for (let x = sp.x0; x <= sp.x1 + 0.01; x += 0.85) {
        if (!this.wormCollides(x, sp.y)) {
          candidates.push({ x, y: sp.y });
        }
      }
    }
    candidates.sort((a, b) => a.x - b.x);

    const usedPts: Array<{ x: number; y: number }> = [];
    const pickSpaced = (
      pool: Array<{ x: number; y: number }>,
      minSep: number,
      preferHigh = false
    ): { x: number; y: number } => {
      const avail = pool.filter((c) =>
        usedPts.every((u) => Math.hypot(u.x - c.x, u.y - c.y) >= minSep)
      );
      const src = avail.length > 0 ? avail : candidates;
      if (src.length === 0) {
        return { x: 0, y: Math.max(5.6, this.terrain.surfaceY(0)) };
      }
      if (preferHigh) {
        const sortedH = [...src].sort((a, b) => b.y - a.y);
        return sortedH[0];
      }
      return this.rng.pick(src);
    };

    const hw = this.terrain.halfW;
    const leftPool = candidates.filter((c) => c.x <= -1.2 && c.x >= -hw + 2.0);
    const rightPool = candidates.filter((c) => c.x >= 1.2 && c.x <= hw - 2.0);

    this.worms = [];
    let idCounter = 0;

    // 1. 部署玩家鹅鸭特攻小队（左翼阵地，面朝右侧敌阵；随地图宽度自适应分带！）
    const leftSpan = Math.max(8, hw - 4.2);
    for (let slot = 0; slot < stage.duckCount; slot++) {
      const bandX0 = -(hw - 2.4) + slot * (leftSpan / Math.max(1, stage.duckCount));
      const bandX1 = bandX0 + Math.max(5.5, leftSpan * 0.45);
      const band = leftPool.filter((c) => c.x >= bandX0 && c.x <= bandX1);
      const pt = pickSpaced(band.length > 0 ? band : leftPool, hw < 22 ? 1.9 : 2.4, false);
      usedPts.push(pt);
      const hero = this.squad ? this.squad[slot % this.squad.length] : null;
      const uHp = hero ? hero.maxHp : this.playerMaxHp;
      this.worms.push({
        id: idCounter++,
        team: 0,
        slot: hero ? hero.slot : slot,
        hat: hero ? hero.hat : slot % 4,
        bird: hero ? hero.bird : 'duck',
        name: hero ? hero.name : DUCK_NAMES[slot % DUCK_NAMES.length],
        x: pt.x,
        y: pt.y,
        vx: 0,
        vy: 0,
        facing: 1,
        aim: 0.42,
        hp: uHp,
        maxHp: uHp,
        alive: true,
        drowned: false,
        grounded: true,
        sliding: false,
        jetpack: false,
        fuel: 0,
        hurtT: 0,
        kills: 0,
        damageDealt: 0,
        smashPct: 0,
        moveGoalX: null,
        leapFlight: false,
        bodyScale: hero ? hero.bodyScale : 1,
        isBoss: false,
        eggDistAcc: 0,
        heroId: hero?.heroId,
        dmgMul: hero?.dmgMul,
        blastMul: hero?.blastMul,
        knockMul: hero?.knockMul,
        knockResist: hero?.knockResist,
      });
    }

    // 2. 部署守关村霸大鹅帮（BOSS 优先坐镇右侧最高堡垒台）
    const gooseIndices = stage.geese.map((_, idx) => idx);
    gooseIndices.sort((a, b) => (stage.geese[b].isBoss ? 1 : 0) - (stage.geese[a].isBoss ? 1 : 0));
    const goosePts: Array<{ x: number; y: number }> = new Array(stage.geese.length);

    for (const gi of gooseIndices) {
      const gSpec = stage.geese[gi];
      const pt = pickSpaced(
        rightPool.length > 0 ? rightPool : candidates,
        gSpec.isBoss ? 3.0 : 2.5,
        !!gSpec.isBoss
      );
      usedPts.push(pt);
      goosePts[gi] = pt;
    }

    for (let slot = 0; slot < stage.geese.length; slot++) {
      const gSpec = stage.geese[slot];
      const pt = goosePts[slot];
      this.worms.push({
        id: idCounter++,
        team: 1,
        slot,
        hat: gSpec.hat % 4,
        bird: 'goose',
        name: gSpec.name,
        x: pt.x,
        y: pt.y,
        vx: 0,
        vy: 0,
        facing: -1,
        aim: 0.36,
        hp: gSpec.hp,
        maxHp: gSpec.hp,
        alive: true,
        drowned: false,
        grounded: true,
        sliding: false,
        jetpack: false,
        fuel: 0,
        hurtT: 0,
        kills: 0,
        damageDealt: 0,
        smashPct: 0,
        moveGoalX: null,
        leapFlight: false,
        bodyScale: gSpec.scale ?? 1,
        isBoss: !!gSpec.isBoss,
        eggDistAcc: 0,
        knockResist: gSpec.isBoss ? 0.34 : 0.92,
      });
    }

    // 3. 部署关卡战术红油桶（优先在敌鹅附近放置可连锁引爆的诱饵油桶）与适量感应雷
    const barrelCandidates = [...candidates];
    this.rng.shuffle(barrelCandidates);
    const ducks = this.worms.filter((w) => w.team === 0);
    const geese = this.worms.filter((w) => w.team === 1);
    const occupied = [...usedPts];

    // 先放最多 2 个贴近守关鹅（1.7~3.1m）的爽感解谜油桶
    for (const g of geese) {
      if (this.barrels.length >= Math.min(2, stage.extraBarrels)) break;
      const nearPt = barrelCandidates.find(
        (p) =>
          Math.abs(p.x - g.x) >= 1.65 &&
          Math.abs(p.x - g.x) <= 3.1 &&
          Math.abs(p.y - g.y) <= 1.8 &&
          ducks.every((d) => Math.hypot(d.x - p.x, d.y - p.y) >= 3.2) &&
          occupied.every((o) => Math.hypot(o.x - p.x, o.y - p.y) >= 1.55)
      );
      if (nearPt) {
        this.barrels.push({
          id: this.nextEntityId++,
          x: nearPt.x,
          y: nearPt.y,
          vx: 0,
          vy: 0,
          hp: 25,
          alive: true,
        });
        occupied.push(nearPt);
      }
    }

    for (const p of barrelCandidates) {
      if (this.barrels.length >= stage.extraBarrels) break;
      if (occupied.some((o) => Math.hypot(o.x - p.x, o.y - p.y) < 2.2)) continue;
      this.barrels.push({
        id: this.nextEntityId++,
        x: p.x,
        y: p.y,
        vx: 0,
        vy: 0,
        hp: 30,
        alive: true,
      });
      occupied.push(p);
    }

    const mineTarget = stage.chapter === 1 ? 1 : stage.chapter === 2 ? 2 : 3;
    for (const p of barrelCandidates) {
      if (this.mines.length >= mineTarget) break;
      if (occupied.some((o) => Math.hypot(o.x - p.x, o.y - p.y) < 2.8)) continue;
      this.mines.push({
        id: this.nextEntityId++,
        x: p.x,
        y: p.y,
        vx: 0,
        vy: 0,
        triggered: false,
        fuse: 1.35,
        dud: this.rng.chance(0.12),
        alive: true,
      });
      occupied.push(p);
    }
  }

  /** 在干燥平台上刷新 3~5 个红油桶和 3~4 颗地雷（避开虫子安全半径） */
  private spawnBarrelsAndMines(): void {
    const spans = this.terrain.collectStandSpans(this.waterY + 1.2);
    const pts: Array<{ x: number; y: number }> = [];
    for (const sp of spans) {
      for (let x = sp.x0 + 0.2; x <= sp.x1 - 0.2; x += 0.85) {
        pts.push({ x, y: sp.y });
      }
    }
    this.rng.shuffle(pts);

    const occupied: Array<{ x: number; y: number }> = this.worms.map((w) => ({
      x: w.x,
      y: w.y,
    }));

    const mapSpec = getMapSpec(this.terrain.mapId);
    const barrelCount = Math.max(2, this.rng.int(3, 5) + mapSpec.barrelBonus);
    for (const p of pts) {
      if (this.barrels.length >= barrelCount) break;
      if (occupied.some((o) => Math.hypot(o.x - p.x, o.y - p.y) < 2.3)) continue;
      this.barrels.push({
        id: this.nextEntityId++,
        x: p.x,
        y: p.y,
        vx: 0,
        vy: 0,
        hp: 30,
        alive: true,
      });
      occupied.push(p);
    }

    const mineCount = Math.max(2, this.rng.int(3, 4) + mapSpec.mineBonus);
    for (const p of pts) {
      if (this.mines.length >= mineCount) break;
      if (occupied.some((o) => Math.hypot(o.x - p.x, o.y - p.y) < 2.6)) continue;
      this.mines.push({
        id: this.nextEntityId++,
        x: p.x,
        y: p.y,
        vx: 0,
        vy: 0,
        triggered: false,
        fuse: 1.35,
        dud: this.rng.chance(0.15),
        alive: true,
      });
      occupied.push(p);
    }
  }

  /** PVE 专属 IAA 激励支援：向当前存活肥鸭头顶空投 1 个急救箱 + 1 发强力重武器补给（绝不用于联机 PVP） */
  spawnEmergencyAirdrop(team: 0 | 1 = 0): boolean {
    if (this.mode === 'online' || this.phase === 'over') return false;
    const carrier =
      (this.activeWorm && this.activeWorm.team === team && this.activeWorm.alive ? this.activeWorm : null) ??
      this.worms.find((w) => w.team === team && w.alive);
    if (!carrier) return false;
    const hw = this.terrain.halfW;
    const wh = this.terrain.worldH;
    const baseX = clamp(carrier.x, -hw + 3, hw - 3);
    const rarePool: WeaponId[] = ['holy', 'airstrike', 'banana', 'dynamite'];
    const pickW = rarePool[this.rng.int(0, rarePool.length - 1)];
    this.crates.push({
      id: this.nextEntityId++,
      kind: 'heal',
      x: clamp(baseX - 1.1, -hw + 2, hw - 2),
      y: Math.min(wh - 1.5, carrier.y + 8.5),
      vy: 0,
      chute: true,
      alive: true,
    });
    this.crates.push({
      id: this.nextEntityId++,
      kind: 'ammo',
      weapon: pickW,
      x: clamp(baseX + 1.1, -hw + 2, hw - 2),
      y: Math.min(wh - 1.0, carrier.y + 9.5),
      vy: 0,
      chute: true,
      alive: true,
    });
    this.ammo[team][pickW] = (this.ammo[team][pickW] ?? 0) + 1;
    return true;
  }

  /** PVE 败局 IAA 续战：复活 1 只肥鸭（满血落在安全高台），保留所有敌方剩余血量与弹坑继续决战！ */
  reviveOneUnit(team: 0 | 1 = 0): boolean {
    if (this.mode === 'online') return false;
    const dead = this.worms.find((w) => w.team === team && !w.alive);
    if (!dead) return false;
    const spans = this.terrain.collectStandSpans(this.waterY + 1.6);
    const pts: Array<{ x: number; y: number }> = [];
    for (const sp of spans) {
      pts.push({ x: (sp.x0 + sp.x1) * 0.5, y: sp.y });
    }
    this.rng.shuffle(pts);
    const safePt =
      pts.find((p) => p.y > this.waterY + 1.6) ??
      pts[0] ?? { x: team === 0 ? -8 : 8, y: Math.max(this.waterY + 4, 10) };
    dead.alive = true;
    dead.drowned = false;
    dead.pendingDeath = false;
    dead.hp = dead.maxHp;
    dead.x = safePt.x;
    dead.y = safePt.y + 0.25;
    dead.vx = 0;
    dead.vy = 0;
    dead.grounded = false;
    dead.sliding = false;
    dead.skid = false;
    dead.hurtT = 0;
    dead.smashPct = 0;
    this.winner = -1;
    this.phase = 'turn';
    this.activeTeam = team;
    this.activeId = dead.id;
    this.turnTimer = this.turnSecOverride ?? SIM_CFG.turnSec;
    this.charge = 0;
    this.charging = false;
    this.weapon = this.fallbackWeaponFor(team);
    return true;
  }

  // ================================================================ v3.0 吃鸡明牌地面武器 + 6 大奇观机关 + 上下夹击缩圈

  /** 按“高台贫瘠、低洼险滩富集紫金神装”风险倒挂原则生成全图明牌悬浮武器 */
  private spawnGroundLoots(): void {
    const spans = this.terrain.collectStandSpans(this.waterY + 0.9);
    const pts: Array<{ x: number; y: number }> = [];
    for (const sp of spans) {
      for (let x = sp.x0 + 0.25; x <= sp.x1 - 0.25; x += 1.2) {
        pts.push({ x, y: sp.y });
      }
    }
    if (pts.length === 0) return;

    const occupied: Array<{ x: number; y: number }> = [
      ...this.worms.map((w) => ({ x: w.x, y: w.y })),
      ...this.barrels.map((b) => ({ x: b.x, y: b.y })),
    ];

    // 按海拔从低到高排序：低洼近海处优先刷传奇金装与高危紫装，鼓励冲低滩抢神装！
    pts.sort((a, b) => a.y - b.y);
    const totalCount = this.terrain.halfW < 22 ? 8 : 10;
    const tiersOrder: LootTier[] = [
      'gold',
      'gold',
      'purple',
      'purple',
      'purple',
      'blue',
      'blue',
      'blue',
      'blue',
      'blue',
    ];

    // 将点位划分为低 / 中 / 高三层并各层内部洗牌
    const lowCut = Math.max(1, Math.floor(pts.length * 0.36));
    const midCut = Math.max(lowCut + 1, Math.floor(pts.length * 0.72));
    const lowPts = pts.slice(0, lowCut);
    const midPts = pts.slice(lowCut, midCut);
    const highPts = pts.slice(midCut);
    this.rng.shuffle(lowPts);
    this.rng.shuffle(midPts);
    this.rng.shuffle(highPts);

    const pickFromBand = (band: Array<{ x: number; y: number }>, minGap: number) => {
      for (const p of band) {
        if (occupied.every((o) => Math.hypot(o.x - p.x, o.y - p.y) >= minGap)) {
          occupied.push(p);
          return p;
        }
      }
      return null;
    };

    for (let i = 0; i < totalCount; i++) {
      const tier = tiersOrder[i % tiersOrder.length];
      const pt =
        tier === 'gold'
          ? pickFromBand(lowPts, 3.0) ?? pickFromBand(midPts, 2.6)
          : tier === 'purple'
            ? pickFromBand(lowPts, 2.5) ?? pickFromBand(midPts, 2.4)
            : pickFromBand(midPts, 2.3) ?? pickFromBand(highPts, 2.3) ?? pickFromBand(lowPts, 2.0);
      if (!pt) continue;
      const spec = this.rng.pick(GROUND_LOOT_POOLS[tier]);
      this.groundLoots.push({
        id: this.nextEntityId++,
        kind: spec.kind,
        weapon: spec.weapon,
        healHp: spec.healHp,
        ammoGrant: spec.ammoGrant,
        tier,
        x: pt.x,
        y: pt.y,
        vx: 0,
        vy: 0,
        alive: true,
      });
    }
  }

  /** 将捡到的武器加入 3 格吃鸡拾取槽（已满则把弹药最少的旧武器丢回原地） */
  private grantScavengeWeapon(
    team: 0 | 1,
    weapon: WeaponId,
    amount: number,
    dropX: number,
    dropY: number,
    evs: WormEv[]
  ): void {
    const [primary, util] = this.teamLoadouts[team];
    if (weapon === primary) return;
    if (weapon === util) {
      this.ammo[team][weapon] = (this.ammo[team][weapon] ?? 0) + amount;
      return;
    }
    const slots = this.teamPickupSlots[team];
    if (slots.includes(weapon)) {
      this.ammo[team][weapon] = (this.ammo[team][weapon] ?? 0) + amount;
      return;
    }
    if (slots.length >= SCAVENGE_PICKUP_SLOTS) {
      // 淘汰最旧或弹药最少的拾取槽，并作为明牌武器掉落在原地供二次拾取
      let evictIdx = 0;
      for (let i = 1; i < slots.length; i++) {
        if ((this.ammo[team][slots[i]] ?? 0) < (this.ammo[team][slots[evictIdx]] ?? 0)) {
          evictIdx = i;
        }
      }
      const evicted = slots.splice(evictIdx, 1)[0];
      const oldAmmo = Math.max(1, this.ammo[team][evicted] ?? 1);
      this.ammo[team][evicted] = 0;
      this.groundLoots.push({
        id: this.nextEntityId++,
        kind: 'weapon',
        weapon: evicted,
        ammoGrant: oldAmmo,
        tier: 'blue',
        x: clamp(dropX + (team === 0 ? -0.9 : 0.9), -this.terrain.halfW + 1.2, this.terrain.halfW - 1.2),
        y: dropY + 0.45,
        vx: team === 0 ? -1.4 : 1.4,
        vy: 3.0,
        alive: true,
      });
      evs.push({
        type: 'loot',
        action: 'drop',
        kind: 'weapon',
        weapon: evicted,
        tier: 'blue',
        x: dropX,
        y: dropY + 0.45,
      });
    }
    slots.push(weapon);
    this.ammo[team][weapon] = Math.max(amount, (this.ammo[team][weapon] ?? 0) + amount);
  }

  /** 推进明牌地面武器的重力下落、爆炸气浪弹飞、坠海永久销毁与鹅鸭走近自动拾取 */
  private stepGroundLoots(dt: number, evs: WormEv[]): void {
    const grav = this.effectiveGravity(SIM_CFG.gravity);
    for (const l of this.groundLoots) {
      if (!l.alive) continue;
      const onFloor = this.terrain.solidWorld(l.x, l.y - 0.05);
      if (!onFloor || Math.abs(l.vx) > 0.12 || Math.abs(l.vy) > 0.12) {
        l.vy = Math.max(l.vy - grav * dt, -16);
        let nx = clamp(l.x + l.vx * dt, -this.terrain.halfW - 2, this.terrain.halfW + 2);
        let ny = l.y + l.vy * dt;
        if (this.terrain.solidWorld(nx, l.y + 0.2)) {
          l.vx = -l.vx * 0.35;
          nx = l.x;
        }
        if (this.terrain.solidWorld(nx, ny)) {
          l.y = ny;
          for (let k = 0; k < 20 && this.terrain.solidWorld(nx, l.y); k++) {
            l.y += 0.025;
          }
          l.vy = Math.abs(l.vy) > 3.2 ? -l.vy * 0.25 : 0;
          l.vx *= 0.6;
        } else {
          l.y = ny;
        }
        l.x = nx;
        if (Math.abs(l.vx) < 0.1) l.vx = 0;
      }

      // 落海永久销毁：可用来主动炸塌桥面毁掉对手身边的金装！
      if (l.y <= this.waterY) {
        l.alive = false;
        evs.push({ type: 'splash', x: l.x, y: this.waterY });
        evs.push({
          type: 'loot',
          action: 'sunk',
          kind: l.kind,
          weapon: l.weapon,
          tier: l.tier,
          x: l.x,
          y: this.waterY,
        });
        if (l.tier === 'gold' || l.tier === 'purple') {
          evs.push({ type: 'banner', text: CALLOUTS.loot_sunk, tone: 'blue' });
        }
        continue;
      }

      // 任意存活鹅鸭走近自动拾取（刚被抛出的 0.3s 速度较大时跳过防立刻吸回）
      if (Math.hypot(l.vx, l.vy) > 1.8) continue;
      for (const w of this.worms) {
        if (!w.alive || w.pendingDeath) continue;
        if (Math.hypot(w.x - l.x, w.y + 0.45 - (l.y + 0.35)) <= 1.2) {
          l.alive = false;
          if (l.kind === 'heal') {
            w.hp = Math.min(w.maxHp, w.hp + (l.healHp ?? 35));
          } else if (l.weapon) {
            if (this.scavengeMode) {
              this.grantScavengeWeapon(w.team, l.weapon, l.ammoGrant, l.x, l.y, evs);
            } else {
              this.ammo[w.team][l.weapon] = (this.ammo[w.team][l.weapon] ?? 0) + l.ammoGrant;
            }
          }
          evs.push({
            type: 'loot',
            action: 'pick',
            kind: l.kind,
            weapon: l.weapon,
            tier: l.tier,
            x: l.x,
            y: l.y + 0.35,
            wormId: w.id,
          });
          if (l.tier === 'gold') {
            evs.push({ type: 'banner', text: CALLOUTS.loot_pick, tone: 'gold' });
          }
          break;
        }
      }
    }
  }

  /** 在中低层险要位置生成海岛奇观反转机关（天然照顾低位玩家，鼓励低位反制山顶！） */
  private spawnIslandGadgets(count: number): void {
    const kinds = pickMapGadgets(this.terrain.mapId, this.seed, count);
    const spans = this.terrain.collectStandSpans(this.waterY + 1.0);
    const pts: Array<{ x: number; y: number }> = [];
    for (const sp of spans) {
      if (sp.x1 - sp.x0 < 0.7) continue;
      pts.push({ x: (sp.x0 + sp.x1) * 0.5, y: sp.y });
      if (sp.x1 - sp.x0 > 3.2) {
        pts.push({ x: sp.x0 + 0.8, y: sp.y });
        pts.push({ x: sp.x1 - 0.8, y: sp.y });
      }
    }
    if (pts.length === 0) return;
    // 按海拔由低到高排序，专选低中位平台！
    pts.sort((a, b) => a.y - b.y);
    const lowHalf = pts.slice(0, Math.max(count * 3, Math.ceil(pts.length * 0.65)));
    this.rng.shuffle(lowHalf);

    const occupied: Array<{ x: number; y: number }> = this.worms.map((w) => ({ x: w.x, y: w.y }));
    for (const kind of kinds) {
      const spec = GADGET_SPECS[kind];
      let chosen = lowHalf.find(
        (p) =>
          occupied.every((o) => Math.hypot(o.x - p.x, o.y - p.y) >= 3.2) &&
          this.gadgets.every((g) => Math.hypot(g.x - p.x, g.y - p.y) >= 6.5)
      );
      if (!chosen) {
        chosen = pts.find((p) => this.gadgets.every((g) => Math.hypot(g.x - p.x, g.y - p.y) >= 4.0)) ?? pts[0];
      }
      if (!chosen) break;
      occupied.push(chosen);
      this.gadgets.push({
        id: this.nextEntityId++,
        kind,
        x: chosen.x,
        y: chosen.y,
        cooldown: 0,
        activeRounds: 0,
        usesLeft: spec.maxUses,
        lastTeam: -1,
      });
    }
  }

  /** 激活一座海岛奇观反转机关（支持走近免费按 & 远程开炮击爆隔空引爆！） */
  triggerGadget(g: IslandGadget, team: 0 | 1, remote: boolean, evs: WormEv[]): boolean {
    if (g.usesLeft <= 0 || g.cooldown > 0) return false;
    const spec = GADGET_SPECS[g.kind];
    const cdScale = this.gadgets.length >= 4 ? 0.5 : 1; // 疯狂机关夜冷却减半！
    g.usesLeft--;
    g.cooldown = Math.max(1, Math.round(spec.cooldownRounds * cdScale));
    g.activeRounds = spec.durationRounds;
    g.lastTeam = team;
    this.gadgetsTriggeredByTeam[team]++;

    evs.push({
      type: 'gadget',
      kind: g.kind,
      gadgetId: g.id,
      team,
      x: g.x,
      y: g.y + 0.55,
      remote,
    });

    switch (g.kind) {
      case 'freeze_sea': {
        const thick = 1.35;
        this.terrain.freezeSea(this.waterY, thick);
        this.iceRoundsLeft = spec.durationRounds;
        evs.push({ type: 'seaFreeze', waterY: this.waterY, thick });
        evs.push({ type: 'banner', text: CALLOUTS.gadget_freeze, tone: 'blue' });
        break;
      }
      case 'meteor_altar': {
        this.meteorRoundsLeft = spec.durationRounds;
        this.meteorOwnerTeam = team;
        this.spawnMeteorSalvo(team, 3, evs);
        evs.push({ type: 'banner', text: CALLOUTS.gadget_meteor, tone: 'red' });
        break;
      }
      case 'airstrike_radar': {
        this.radarRoundsLeft = spec.durationRounds;
        this.radarOwnerTeam = team;
        this.spawnRadarAirstrike(team, evs);
        evs.push({ type: 'banner', text: CALLOUTS.gadget_radar, tone: 'gold' });
        break;
      }
      case 'toxic_valve': {
        this.enableTopHazard = true;
        const startY =
          this.ceilingHazardY > this.terrain.worldH
            ? this.terrain.worldH - 4.2
            : this.ceilingHazardY;
        this.ceilingHazardY = Math.max(this.waterTargetY + 4.2, startY - 4.0);
        evs.push({ type: 'banner', text: CALLOUTS.gadget_toxic, tone: 'red' });
        this.applyToxicHazardTick(evs);
        break;
      }
      case 'geyser': {
        evs.push({ type: 'banner', text: CALLOUTS.gadget_geyser, tone: 'gold' });
        break;
      }
      case 'storm_tower': {
        this.stormRoundsLeft = spec.durationRounds;
        const sign = this.wind >= 0 ? 1 : -1;
        this.wind = sign * SIM_CFG.maxWind;
        evs.push({ type: 'banner', text: CALLOUTS.gadget_storm, tone: 'blue' });
        break;
      }
    }
    return true;
  }

  /** 【地热升空喷泉】：低位角色走入热气柱平滑升空，支持空中左右滑翔精准登台，并自带顶板避让、自动滑出与冷却防死锁！ */
  private stepGeyserZones(dt: number, evs: WormEv[]): void {
    const activeGeysers = this.gadgets.filter((g) => g.kind === 'geyser' && g.activeRounds > 0);
    for (const w of this.worms) {
      if (!w.alive || w.pendingDeath) continue;
      if ((w.geyserCdT ?? 0) > 0) w.geyserCdT = Math.max(0, (w.geyserCdT ?? 0) - dt);
      if ((w.geyserSteamCdT ?? 0) > 0) w.geyserSteamCdT = Math.max(0, (w.geyserSteamCdT ?? 0) - dt);
      if (w.grounded) {
        w.geyserGlideT = 0;
        w.geyserHoldT = 0;
      } else if ((w.geyserGlideT ?? 0) > 0) {
        w.geyserGlideT = Math.max(0, (w.geyserGlideT ?? 0) - dt);
      }

      if (w.rope?.active || activeGeysers.length === 0) {
        w.geyserHoldT = 0;
        continue;
      }
      if ((this.phase === 'settle' || this.phase === 'damage') && w.grounded) {
        w.geyserHoldT = 0;
        continue;
      }

      let inAny = false;
      for (const g of activeGeysers) {
        if (Math.abs(w.x - g.x) < 1.08 && w.y >= g.y - 0.35 && w.y <= g.y + 8.6) {
          inAny = true;
          if ((w.geyserCdT ?? 0) > 0) break;

          // 被热气流接住后立即清除失控滑行态，确保玩家始终拥有完整操控权
          w.sliding = false;
          w.skid = false;
          w.getupT = 0;
          w.grounded = false;
          w.leapFlight = true;
          w.geyserGlideT = 2.8;
          w.geyserHoldT = (w.geyserHoldT ?? 0) + dt;

          // 选取不撞墙的水平滑出方向（优先玩家当前运动/朝向）
          let escapeDir: 1 | -1 = Math.abs(w.vx) > 0.7 ? (w.vx > 0 ? 1 : -1) : w.facing;
          const fwdBlocked = this.terrain.raycast(w.x, w.y + 0.45, escapeDir, 0, 1.8).hit;
          if (fwdBlocked) {
            const revBlocked = this.terrain.raycast(w.x, w.y + 0.45, -escapeDir, 0, 1.8).hit;
            if (!revBlocked) escapeDir = (escapeDir === 1 ? -1 : 1) as 1 | -1;
          }

          const roofHit = this.terrain.raycast(w.x, w.y + 0.85, 0, 1, 1.4).hit;
          const atTop = w.y >= g.y + 7.1;
          const heldLong = w.geyserHoldT >= 0.82;
          const passiveEject =
            this.phase !== 'turn' && this.phase !== 'retreat'
              ? true
              : w.id !== this.activeId;

          if (roofHit || atTop || heldLong || (passiveEject && w.geyserHoldT >= 0.32)) {
            // 到达柱顶 / 遇天花板 / 停留超时 / 结算期非行动单位：安全水平推出气柱并开启冷却，100% 杜绝半空无限蹦极！
            const pushSpeed = roofHit ? 5.8 : 5.2;
            if (Math.abs(w.vx) < pushSpeed * 0.85) {
              w.vx = escapeDir * pushSpeed;
            }
            w.vy = roofHit ? Math.min(w.vy, 0.4) : clamp(w.vy, 2.0, 6.2);
            w.geyserCdT = 1.65;
            w.geyserHoldT = 0;
            if ((w.geyserSteamCdT ?? 0) <= 0) {
              w.geyserSteamCdT = 0.28;
              evs.push({ type: 'steam', x: g.x, y: g.y + 0.5 });
            }
          } else {
            // 气柱中段平滑托举升空（带微弱安全侧漂，撒手也能飞上高台）
            const targetVy = 11.2;
            if (w.vy < targetVy) {
              w.vy = Math.min(targetVy, Math.max(w.vy + 42 * dt, 7.6));
            }
            if (Math.abs(w.vx) < 1.2 && w.y > g.y + 2.4) {
              w.vx += escapeDir * 5.0 * dt;
            }
            if ((w.geyserSteamCdT ?? 0) <= 0) {
              w.geyserSteamCdT = 0.24;
              evs.push({ type: 'steam', x: g.x, y: g.y + 0.5 });
            }
          }
          break;
        }
      }
      if (!inAny) {
        w.geyserHoldT = 0;
      }
    }
  }

  /** 【陨石招灾祭坛】：智能加权锁定全图海拔最高处与露天高台砸下燃烧陨石！ */
  private spawnMeteorSalvo(team: 0 | 1, count: number, _evs: WormEv[]): void {
    const owner = this.worms.find((w) => w.team === team && w.alive);
    const ownerId = owner ? owner.id : -1;
    const targets = this.worms
      .filter((w) => w.alive)
      .sort((a, b) => b.y - a.y); // 海拔最高者排最前！

    for (let i = 0; i < count; i++) {
      const focus =
        targets.length > 0 && i < Math.ceil(count * 0.75)
          ? targets[i % Math.min(2, targets.length)]
          : null;
      const aimX = focus
        ? clamp(focus.x + this.rng.range(-2.2, 2.2), -this.terrain.halfW + 2.5, this.terrain.halfW - 2.5)
        : this.rng.range(-this.terrain.halfW + 3.5, this.terrain.halfW - 3.5);
      const vx = this.rng.range(-2.8, 2.8);
      const startY = this.terrain.worldH + 4.5 + i * 3.4;
      this.projs.push({
        id: this.nextEntityId++,
        kind: 'meteor',
        x: clamp(aimX - vx * 0.65, -this.terrain.halfW + 1, this.terrain.halfW - 1),
        y: startY,
        vx,
        vy: -13.5 - i * 1.2,
        fuse: 6.5,
        maxFuse: 6.5,
        spin: (i % 2 === 0 ? 1 : -1) * 7.5,
        ownerId,
        team,
      });
    }
  }

  /** 【疯狂空袭雷达】：锁定海拔最高露天敌军发射编队航弹 */
  private spawnRadarAirstrike(team: 0 | 1, _evs: WormEv[]): void {
    const owner = this.worms.find((w) => w.team === team && w.alive);
    const ownerId = owner ? owner.id : -1;
    const enemies = this.worms
      .filter((w) => w.alive && w.team !== team)
      .sort((a, b) => b.y - a.y);
    const tx =
      enemies[0]?.x ??
      this.rng.range(-this.terrain.halfW * 0.5, this.terrain.halfW * 0.5);
    const dir: 1 | -1 = tx >= 0 ? -1 : 1;
    for (let k = 0; k < 4; k++) {
      this.projs.push({
        id: this.nextEntityId++,
        kind: 'missile',
        x: tx + (k - 1.5) * 1.7 - dir * 5.2,
        y: this.terrain.worldH + 3.2 + k * 1.4,
        vx: dir * 6.8,
        vy: -11.0,
        fuse: 7.0,
        maxFuse: 7.0,
        spin: 0,
        ownerId,
        team,
      });
    }
  }

  /** 对暴露在【高空毒雾】以上且头顶无岩层/钢梁遮挡的角色造成持续毒伤！ */
  private applyToxicHazardTick(evs: WormEv[]): void {
    if (this.ceilingHazardY > this.terrain.worldH) return;
    const hurtIds: number[] = [];
    for (const w of this.worms) {
      if (!w.alive || w.pendingDeath) continue;
      if (w.y + 0.75 < this.ceilingHazardY) continue;
      // 向上射线检测 8m 内有无天然洞顶或玩家焊建的战术钢梁遮挡！
      const roof = this.terrain.raycast(w.x, w.y + 0.95, 0, 1, 8.0);
      const dmg = roof.hit ? 0 : 18;
      if (dmg > 0) {
        hurtIds.push(w.id);
        this.damageWorm(w, dmg, -1, evs, false, true, true);
      }
    }
    evs.push({ type: 'toxic', ceilingY: this.ceilingHazardY, hurtWormIds: hurtIds });
    if (hurtIds.length > 0) {
      evs.push({ type: 'banner', text: CALLOUTS.toxic_hurt, tone: 'red' });
    }
  }

  /** 新大轮推进：海冰解冻、高空毒雾下压、持续陨石/空袭/狂风与机关冷却 */
  private tickRoundHazardsAndGadgets(evs: WormEv[]): void {
    // 1. 机关冷却与持续回合数递减
    for (const g of this.gadgets) {
      if (g.cooldown > 0) g.cooldown--;
      if (g.activeRounds > 0) g.activeRounds--;
    }

    // 2. 海面结冰倒计时与解冻下饺子！
    if (this.iceRoundsLeft > 0) {
      this.iceRoundsLeft--;
      if (this.iceRoundsLeft <= 0 && this.terrain.iceFrozen) {
        const chips = this.terrain.thawSea();
        for (const w of this.worms) {
          if (w.alive) w.grounded = false;
        }
        evs.push({ type: 'seaThaw', chips });
        evs.push({ type: 'banner', text: CALLOUTS.gadget_thaw, tone: 'blue' });
      }
    }

    // 3. 持续陨石雨 / 持续雷达空袭 / 狂风失重递减
    if (this.meteorRoundsLeft > 0) {
      this.meteorRoundsLeft--;
      if (this.meteorRoundsLeft > 0) {
        this.spawnMeteorSalvo(this.meteorOwnerTeam, 4, evs);
      }
    }
    if (this.radarRoundsLeft > 0) {
      this.radarRoundsLeft--;
      if (this.radarRoundsLeft > 0) {
        this.spawnRadarAirstrike(this.radarOwnerTeam, evs);
      }
    }
    if (this.stormRoundsLeft > 0) {
      this.stormRoundsLeft--;
    }

    // 4. 第 3 回合起高空毒雾逐轮下压制裁山顶！
    if (this.enableTopHazard && this.round >= 3) {
      if (this.ceilingHazardY > this.terrain.worldH) {
        this.ceilingHazardY = Math.max(this.waterTargetY + 4.5, this.terrain.worldH - 4.4);
        evs.push({ type: 'banner', text: CALLOUTS.toxic_drop, tone: 'red' });
      } else {
        this.ceilingHazardY = Math.max(this.waterTargetY + 4.5, this.ceilingHazardY - 2.3);
      }
      this.applyToxicHazardTick(evs);
    }
  }

  private findInitialTargetX(team: 0 | 1): number {
    const enemy = this.worms.find((w) => w.alive && w.team !== team);
    return enemy ? clamp(enemy.x, -this.terrain.halfW + 2, this.terrain.halfW - 2) : 0;
  }
}

function rayCircleHit(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  cx: number,
  cy: number,
  r: number
): number | null {
  const fx = ox - cx;
  const fy = oy - cy;
  const b = fx * dx + fy * dy;
  const c = fx * fx + fy * fy - r * r;
  const disc = b * b - c;
  if (disc < 0) return null;
  const t = -b - Math.sqrt(disc);
  return t >= 0 ? t : null;
}
