// 《嘎嘎乱炸 · QuackBoom!》权威对战房间状态机（GameRoom）
// 服务端以 60Hz 固定子步（1/60s）驱动纯逻辑 Sim，每 50ms（20Hz）下发脱敏快照与爆炸挖坑事件。
import {
  HERO_IDS,
  buildSquadFromHeroOrder,
  rollCommanderName,
  type HeroId,
  type SquadDeployUnit,
} from '../src/core/worm/campaign';
import { EMOTE_IDS, type EmoteId } from '../src/core/worm/cosmetics';
import {
  BIOME_IDS,
  MUTATOR_IDS,
  WEAPONS,
  type BiomeId,
  type MutatorId,
  type PlayRule,
  type WeaponId,
} from '../src/core/worm/data';
import {
  MAP_IDS,
  getMapSpec,
  isMapId,
  pickMapForSeed,
  type MapId,
} from '../src/core/worm/maps';
import {
  getRankedBotProfile,
  sanitizeLoadout,
  type DailyRotationId,
  type RankedSettleResult,
} from '../src/core/worm/ranked';
import { Rng } from '../src/core/worm/rng';
import { Sim, emptyIntent, type TurnIntent, type WormEv } from '../src/core/worm/sim';
import {
  defaultRoomConfig,
  type CarveEntry,
  type MatchPlayerInfo,
  type MatchStartPayload,
  type RoomConfig,
  type RoomSeatInfo,
  type RoomStatePayload,
  type ServerMsg,
} from '../src/core/net/protocol';

export interface PlayerParticipant {
  playerId: string;
  nick: string;
  captainId: HeroId;
  trophies: number;
  rp?: number;
  mmr?: number;
  streak?: number;
  lossStreak?: number;
  loadout?: [WeaponId, WeaponId];
  squadFair: SquadDeployUnit[];
  squadRaw: SquadDeployUnit[];
  isBot: boolean;
  online: boolean;
  ready: boolean;
  send: (msg: ServerMsg) => void;
}

const BOT_POOL_HEROES: HeroId[][] = [
  ['mallard', 'snowball', 'squeaky', 'chonker'],
  ['white_boss', 'mallard', 'snowball', 'squeaky'],
  ['chonker', 'snowball', 'mallard', 'squeaky'],
  ['lion_king', 'white_boss', 'mallard', 'chonker'],
  ['squeaky', 'snowball', 'mallard', 'white_boss'],
];

export function createBotParticipant(
  seed: number,
  refTrophies = 80,
  refRp = 120,
): PlayerParticipant {
  const rng = new Rng(seed ^ 0x9e3779b9);
  const lineup = BOT_POOL_HEROES[rng.int(0, BOT_POOL_HEROES.length - 1)];
  const captainId = lineup[0];
  const squadFair = buildSquadFromHeroOrder(lineup, 4, 5);
  const botRp = Math.max(0, Math.floor(refRp + rng.int(-55, 65)));
  const prof = getRankedBotProfile(botRp, seed);
  return {
    playerId: `bot_${Math.abs(seed % 1000000)}`,
    nick: rollCommanderName(seed),
    captainId,
    trophies: Math.max(0, refTrophies + rng.int(-35, 55)),
    rp: botRp,
    mmr: Math.max(120, botRp + 180),
    streak: rng.chance(0.28) ? rng.int(2, 4) : 0,
    lossStreak: 0,
    loadout: prof.loadout,
    squadFair,
    squadRaw: squadFair,
    isBot: true,
    online: true,
    ready: true,
    send: () => {
      /* bot has no socket */
    },
  };
}

/** 合并 50ms 窗口内的多条客户端输入，防止边沿触发动作（跳跃/开火/切枪）被后续移动包覆盖丢失 */
export function mergeTurnIntent(
  prev: TurnIntent | null,
  inc: TurnIntent,
): TurnIntent {
  if (!prev) return { ...inc };
  const canceled = inc.cancelCharge
    ? true
    : inc.fireRelease || inc.charging
      ? false
      : !!prev.cancelCharge;
  const released = !canceled && (!!inc.fireRelease || !!prev.fireRelease);
  return {
    moveX:
      prev.jump && !inc.jump && Math.abs(inc.moveX) < 0.01 && Math.abs(prev.moveX) > 0.01
        ? prev.moveX
        : inc.moveX,
    aimY: inc.aimY,
    jump: prev.jump || inc.jump,
    backflip: prev.backflip || inc.backflip,
    charging: canceled || released ? false : inc.charging,
    chargeLevel: inc.chargeLevel ?? prev.chargeLevel,
    cancelCharge: canceled,
    fireRelease: released,
    firePower: inc.fireRelease ? inc.firePower : prev.firePower,
    selectWeapon: inc.selectWeapon ?? prev.selectWeapon,
    cycleOption: !!(prev.cycleOption || inc.cycleOption),
    targetX: inc.targetX ?? prev.targetX,
    targetY: inc.targetY ?? prev.targetY,
    girderAngleIdx: inc.girderAngleIdx ?? prev.girderAngleIdx,
    girderLong: inc.girderLong ?? prev.girderLong,
    toggleJet: !!(prev.toggleJet || inc.toggleJet),
    aimDirect: inc.aimDirect ?? prev.aimDirect,
    slingAim: inc.slingAim ?? prev.slingAim,
    tapMoveX: inc.tapMoveX ?? prev.tapMoveX,
    toggleLeap: !!(prev.toggleLeap || inc.toggleLeap),
    pickCardIdx: inc.pickCardIdx ?? prev.pickCardIdx,
    endTurn: !!(prev.endTurn || inc.endTurn),
    activateGadget: !!(prev.activateGadget || inc.activateGadget),
  };
}

export interface RoomMatchMeta {
  queueMode?: 'ranked' | 'rotate' | 'friend';
  rotationId?: DailyRotationId;
  forcedPlayRule?: PlayRule;
  forcedMutators?: MutatorId[];
  suddenRound?: number;
  enableTopHazard?: boolean;
  gadgetCount?: number;
  aiSkill?: number;
  onSettled?: (
    room: GameRoom,
    sim: Sim,
    reason: 'wipe' | 'surrender' | 'disconnect',
  ) => [RankedSettleResult | undefined, RankedSettleResult | undefined];
}

function rollThreeMutators(seed: number): MutatorId[] {
  const rng = new Rng(seed ^ 0x6c8e9cf5);
  const pool = MUTATOR_IDS.filter((m) => m !== 'wego');
  const copy = [...pool];
  rng.shuffle(copy);
  return copy.slice(0, 3);
}

export class GameRoom {
  readonly code: string;
  readonly isQuickMatch: boolean;
  readonly matchMeta: RoomMatchMeta;
  hostId: string;
  config: RoomConfig;
  rolledMutators: MutatorId[];
  seats: [PlayerParticipant | null, PlayerParticipant | null] = [null, null];
  status: 'waiting' | 'playing' | 'settled' = 'waiting';

  sim: Sim | null = null;
  carveLog: CarveEntry[] = [];
  tickCount = 0;
  lastActiveAt = Date.now();

  private matchBase: Omit<MatchStartPayload, 'myTeam'> | null = null;
  private pendingIntents: [TurnIntent | null, TurnIntent | null] = [null, null];
  private lastIntentAt: [number, number] = [0, 0];
  private lastEmoteAt: [number, number] = [0, 0];
  private rematchVotes: [boolean, boolean] = [false, false];
  private botThinkDelay = 0;
  private lastTrackedTurn = -1;
  private aiTakeoverAnnounced: [boolean, boolean] = [false, false];

  constructor(
    code: string,
    host: PlayerParticipant,
    isQuickMatch = false,
    initCfg?: Partial<RoomConfig>,
    matchMeta?: RoomMatchMeta,
  ) {
    this.code = code;
    this.isQuickMatch = isQuickMatch;
    this.matchMeta = matchMeta ?? { queueMode: isQuickMatch ? 'ranked' : 'friend' };
    this.hostId = host.playerId;
    this.config = { ...defaultRoomConfig(), ...initCfg };
    this.rolledMutators = rollThreeMutators(Date.now() ^ code.charCodeAt(0));
    host.ready = true;
    this.seats[0] = host;
  }

  hasHumanOnline(): boolean {
    return (
      (!!this.seats[0] && !this.seats[0].isBot && this.seats[0].online) ||
      (!!this.seats[1] && !this.seats[1].isBot && this.seats[1].online)
    );
  }

  hasAnyHuman(): boolean {
    return (
      (!!this.seats[0] && !this.seats[0].isBot) ||
      (!!this.seats[1] && !this.seats[1].isBot)
    );
  }

  teamOf(playerId: string): 0 | 1 | null {
    if (this.seats[0]?.playerId === playerId) return 0;
    if (this.seats[1]?.playerId === playerId) return 1;
    return null;
  }

  toSeatInfo(p: PlayerParticipant | null): RoomSeatInfo | null {
    if (!p) return null;
    const srcSquad = this.config.fair ? p.squadFair : p.squadRaw;
    const heroes = srcSquad.slice(0, 4).map((u) => u.heroId);
    return {
      playerId: p.playerId,
      nick: p.nick,
      captainId: p.captainId,
      trophies: p.trophies,
      rp: p.rp ?? 0,
      streak: p.streak ?? 0,
      loadout: p.loadout,
      ready: p.ready || p.playerId === this.hostId || p.isBot,
      isBot: p.isBot,
      online: p.online,
      squadHeroes: heroes.length > 0 ? heroes : [p.captainId],
    };
  }

  getRoomState(): RoomStatePayload {
    return {
      code: this.code,
      hostId: this.hostId,
      config: { ...this.config },
      rolledMutators: [...this.rolledMutators],
      seats: [this.toSeatInfo(this.seats[0]), this.toSeatInfo(this.seats[1])],
    };
  }

  broadcastRoomState(): void {
    const payload = this.getRoomState();
    for (const s of this.seats) {
      if (s && !s.isBot && s.online) {
        s.send({ t: 'room_state', room: payload });
      }
    }
  }

  broadcast(msg: ServerMsg): void {
    for (const s of this.seats) {
      if (s && !s.isBot && s.online) {
        s.send(msg);
      }
    }
  }

  joinGuest(guest: PlayerParticipant): boolean {
    if (this.status !== 'waiting') return false;
    if (this.seats[0] === null) {
      this.seats[0] = guest;
      this.hostId = guest.playerId;
      guest.ready = true;
    } else if (this.seats[1] === null || this.seats[1].isBot) {
      guest.ready = guest.isBot;
      this.seats[1] = guest;
    } else {
      return false;
    }
    this.lastActiveAt = Date.now();
    this.broadcastRoomState();
    return true;
  }

  removePlayer(playerId: string): 'empty' | 'stay' {
    const team = this.teamOf(playerId);
    if (team === null) return this.hasAnyHuman() ? 'stay' : 'empty';
    this.lastActiveAt = Date.now();

    if (this.status === 'playing' && this.sim && this.sim.phase !== 'over') {
      // 主动离开房间视同认输结算
      this.sim.surrender(team);
      this.seats[team] = null;
      this.finishMatch('surrender');
      return this.hasAnyHuman() ? 'stay' : 'empty';
    }

    this.seats[team] = null;
    if (!this.hasAnyHuman()) {
      return 'empty';
    }

    // 若房主离开但 2P 真人仍在，自动移交房主权限至 0 号位
    if (this.seats[0] === null && this.seats[1] && !this.seats[1].isBot) {
      this.seats[0] = this.seats[1];
      this.seats[1] = null;
      this.hostId = this.seats[0].playerId;
      this.seats[0].ready = true;
    }
    this.status = 'waiting';
    this.sim = null;
    this.broadcastRoomState();
    return 'stay';
  }

  onDisconnect(playerId: string): void {
    const team = this.teamOf(playerId);
    if (team === null) return;
    const seat = this.seats[team];
    if (!seat || seat.isBot) return;
    seat.online = false;
    this.lastActiveAt = Date.now();

    if (this.status === 'waiting') {
      // 候战态断线若超过宽限由 Matchmaker 清理，先同步离线灯
      this.broadcastRoomState();
      return;
    }

    if (this.status === 'playing') {
      const other = this.seats[team === 0 ? 1 : 0];
      if (other && !other.isBot && other.online) {
        other.send({
          t: 'peer_status',
          team,
          online: false,
          aiTakeover: false,
        });
      }
    }
  }

  onReconnect(session: PlayerParticipant): void {
    const team = this.teamOf(session.playerId);
    if (team === null) return;
    session.online = true;
    this.seats[team] = session;
    this.aiTakeoverAnnounced[team] = false;
    this.lastActiveAt = Date.now();

    if (this.status === 'playing' && this.sim && this.matchBase) {
      const matchForViewer: MatchStartPayload = {
        ...this.matchBase,
        myTeam: team,
      };
      session.send({
        t: 'match_sync',
        match: matchForViewer,
        carveLog: [...this.carveLog],
        snap: this.sim.exportSnapshot(team),
      });
      const other = this.seats[team === 0 ? 1 : 0];
      if (other && !other.isBot && other.online) {
        other.send({
          t: 'peer_status',
          team,
          online: true,
          aiTakeover: false,
        });
      }
    } else {
      this.broadcastRoomState();
    }
  }

  updateRoom(
    playerId: string,
    msg: {
      config?: Partial<RoomConfig>;
      ready?: boolean;
      rollMutators?: boolean;
      addBot?: boolean;
      removeBot?: boolean;
    },
  ): void {
    if (this.status !== 'waiting') return;
    const team = this.teamOf(playerId);
    if (team === null) return;
    this.lastActiveAt = Date.now();

    const isHost = playerId === this.hostId;
    if (isHost && msg.config) {
      if (msg.config.mapId === 'random') {
        this.config.mapId = 'random';
        this.config.biome = 'random';
      } else if (isMapId(msg.config.mapId)) {
        this.config.mapId = msg.config.mapId;
        this.config.biome = getMapSpec(msg.config.mapId).biome;
      } else if (
        msg.config.biome === 'random' ||
        (msg.config.biome && BIOME_IDS.includes(msg.config.biome))
      ) {
        this.config.biome = msg.config.biome;
        if (msg.config.biome === 'random') this.config.mapId = 'random';
      }
      if (
        msg.config.rule === 'classic' ||
        msg.config.rule === 'brawl' ||
        msg.config.rule === 'wego'
      ) {
        this.config.rule = msg.config.rule;
      }
      if (typeof msg.config.fair === 'boolean') {
        this.config.fair = msg.config.fair;
      }
      if (
        msg.config.turnSec === 15 ||
        msg.config.turnSec === 18 ||
        msg.config.turnSec === 20 ||
        msg.config.turnSec === 25 ||
        msg.config.turnSec === 35
      ) {
        this.config.turnSec = msg.config.turnSec;
      }
      if (typeof msg.config.scavengeMode === 'boolean') {
        this.config.scavengeMode = msg.config.scavengeMode;
      }
      if (typeof msg.config.enableGadgets === 'boolean') {
        this.config.enableGadgets = msg.config.enableGadgets;
      }
      if (
        msg.config.squadSize === 2 ||
        msg.config.squadSize === 3 ||
        msg.config.squadSize === 4
      ) {
        this.config.squadSize = msg.config.squadSize;
      }
    }

    if (isHost && msg.rollMutators) {
      this.rolledMutators = rollThreeMutators((Date.now() ^ (Math.random() * 0x7fffffff)) | 0);
    }

    if (isHost && msg.addBot && this.seats[1] === null) {
      const hostTrophies = this.seats[0]?.trophies ?? 80;
      this.seats[1] = createBotParticipant((Date.now() & 0x7fffffff) ^ 0x13579bdf, hostTrophies);
    }

    if (isHost && msg.removeBot && this.seats[1]?.isBot) {
      this.seats[1] = null;
    }

    if (typeof msg.ready === 'boolean' && !isHost && this.seats[team]) {
      this.seats[team]!.ready = msg.ready;
    }

    this.broadcastRoomState();
  }

  canStart(): { ok: boolean; reason?: string } {
    if (!this.seats[0] || !this.seats[1]) {
      return { ok: false, reason: '等待好友加入房间（或点击添加电脑陪练）' };
    }
    if (!this.seats[1].isBot && !this.seats[1].ready) {
      return { ok: false, reason: '等待 2P 挑战者点击准备' };
    }
    return { ok: true };
  }

  startMatch(forcedSeed?: number): boolean {
    const s0 = this.seats[0];
    const s1 = this.seats[1];
    if (!s0 || !s1) return false;

    const seed = forcedSeed ?? (100 + Math.floor(Math.random() * 900000));
    const rng = new Rng(seed ^ 0x3c6ef372);
    let mapId: MapId;
    let biome: BiomeId;
    if (isMapId(this.config.mapId)) {
      mapId = this.config.mapId;
      biome = getMapSpec(mapId).biome;
    } else if (this.config.biome !== 'random' && BIOME_IDS.includes(this.config.biome)) {
      biome = this.config.biome;
      mapId = pickMapForSeed(seed, biome);
    } else {
      mapId = MAP_IDS[rng.int(0, MAP_IDS.length - 1)];
      biome = getMapSpec(mapId).biome;
    }
    const microVariant = true;
    const queueMode = this.matchMeta.queueMode ?? (this.isQuickMatch ? 'ranked' : 'friend');
    const playRule: PlayRule =
      this.matchMeta.forcedPlayRule ?? (this.config.rule === 'wego' ? 'wego' : 'classic');
    const mutators: MutatorId[] =
      this.matchMeta.forcedMutators
        ? [...this.matchMeta.forcedMutators]
        : this.config.rule === 'brawl'
          ? [...this.rolledMutators]
          : this.config.rule === 'wego'
            ? ['wego']
            : [];

    const scavengeMode = this.config.scavengeMode ?? true;
    const gadgetCount =
      this.matchMeta.gadgetCount ?? (this.config.enableGadgets === false ? 0 : 2);
    const squadSize = this.config.squadSize ?? (queueMode === 'ranked' ? 2 : 2);
    const suddenRound = this.matchMeta.suddenRound ?? (scavengeMode ? 2 : 4);
    const enableTopHazard = this.matchMeta.enableTopHazard ?? scavengeMode;
    const load0 = sanitizeLoadout(s0.loadout?.[0], s0.loadout?.[1]);
    const load1 = sanitizeLoadout(s1.loadout?.[0], s1.loadout?.[1]);

    const squad0 = (this.config.fair ? s0.squadFair : s0.squadRaw).slice(0, 4);
    const squad1 = (this.config.fair ? s1.squadFair : s1.squadRaw).slice(0, 4);
    const safeSq0 =
      squad0.length > 0 ? squad0 : buildSquadFromHeroOrder([s0.captainId || HERO_IDS[0]], 4, 5);
    const safeSq1 =
      squad1.length > 0 ? squad1 : buildSquadFromHeroOrder([s1.captainId || HERO_IDS[1]], 4, 5);

    this.sim = new Sim(seed, 'online', {
      species: 'duck',
      moveStyle: 'walk',
      playRule,
      mutators,
      mapId,
      biome,
      microVariant,
      squad: safeSq0,
      squad1: safeSq1,
      turnSecOverride: this.config.turnSec,
      scavengeMode,
      teamLoadouts: [load0, load1],
      suddenRoundOverride: suddenRound,
      enableTopHazard,
      gadgetCount,
      squadSize,
      aiSkill: this.matchMeta.aiSkill,
      isRanked: queueMode === 'ranked',
    });

    this.status = 'playing';
    this.carveLog = [];
    this.tickCount = 0;
    this.pendingIntents = [null, null];
    this.lastIntentAt = [0, 0];
    this.rematchVotes = [false, false];
    this.aiTakeoverAnnounced = [false, false];
    this.lastTrackedTurn = this.sim.totalTurns;
    this.botThinkDelay = 0.72;
    this.lastActiveAt = Date.now();

    const pInfo = (p: PlayerParticipant): MatchPlayerInfo => ({
      playerId: p.playerId,
      nick: p.nick,
      captainId: p.captainId,
      trophies: p.trophies,
      rp: p.rp ?? 0,
      streak: p.streak ?? 0,
      loadout: sanitizeLoadout(p.loadout?.[0], p.loadout?.[1]),
      isBot: p.isBot,
    });

    this.matchBase = {
      roomCode: this.code,
      isQuickMatch: this.isQuickMatch,
      queueMode,
      rotationId: this.matchMeta.rotationId,
      seed,
      biome,
      mapId,
      microVariant,
      playRule,
      mutators,
      fair: this.config.fair,
      turnSec: this.config.turnSec,
      scavengeMode,
      teamLoadouts: [load0, load1],
      suddenRound,
      enableTopHazard,
      gadgetCount,
      squadSize,
      aiSkill: this.matchMeta.aiSkill,
      players: [pInfo(s0), pInfo(s1)],
      squad0: safeSq0,
      squad1: safeSq1,
    };

    for (const team of [0, 1] as const) {
      const seat = this.seats[team];
      if (seat && !seat.isBot && seat.online) {
        seat.send({
          t: 'match_start',
          match: { ...this.matchBase, myTeam: team },
          snap: this.sim.exportSnapshot(team),
        });
      }
    }
    return true;
  }

  receiveIntent(playerId: string, intent: TurnIntent): void {
    if (this.status !== 'playing' || !this.sim || this.sim.phase === 'over') return;
    const team = this.teamOf(playerId);
    if (team === null) return;
    // 严格校验当前行动队归属，防止非行动方注入移动或开火指令
    if (this.sim.activeTeam !== team) return;

    this.pendingIntents[team] = mergeTurnIntent(this.pendingIntents[team], intent);
    this.lastIntentAt[team] = Date.now();
    this.lastActiveAt = Date.now();
  }

  /** 双方回合随时可发的局内表情与 3D 嘲讽动作同步（内置 2.2s 防刷屏冷却） */
  receiveEmote(playerId: string, emoteId: EmoteId, wormId?: number): void {
    if (this.status !== 'playing' || !this.sim || this.sim.phase === 'over') return;
    if (!EMOTE_IDS.includes(emoteId)) return;
    const team = this.teamOf(playerId);
    if (team === null) return;
    const now = Date.now();
    if (now - this.lastEmoteAt[team] < 2200) return;
    this.lastEmoteAt[team] = now;
    this.lastActiveAt = now;

    // 优先使用指定存活我方角色，否则默认选中当前回合行动者或首位存活队友
    let targetWorm =
      typeof wormId === 'number'
        ? this.sim.worms.find(w => w.id === wormId && w.team === team && w.alive)
        : undefined;
    if (!targetWorm) {
      const act = this.sim.activeWorm;
      if (act && act.team === team && act.alive) targetWorm = act;
      else targetWorm = this.sim.worms.find(w => w.team === team && w.alive);
    }
    if (!targetWorm) return;

    this.broadcast({
      t: 'emote',
      team,
      emoteId,
      wormId: targetWorm.id,
    });
  }

  receiveSurrender(playerId: string): void {
    if (this.status !== 'playing' || !this.sim || this.sim.phase === 'over') return;
    const team = this.teamOf(playerId);
    if (team === null) return;
    this.sim.surrender(team);
    this.finishMatch('surrender');
  }

  receiveRematchVote(playerId: string): void {
    if (this.status !== 'settled') return;
    const team = this.teamOf(playerId);
    if (team === null) return;
    this.rematchVotes[team] = true;
    this.lastActiveAt = Date.now();

    const otherTeam: 0 | 1 = team === 0 ? 1 : 0;
    if (this.seats[otherTeam]?.isBot) {
      this.rematchVotes[otherTeam] = true;
    }

    this.broadcast({
      t: 'rematch_state',
      votes: [...this.rematchVotes] as [boolean, boolean],
    });

    if (this.rematchVotes[0] && this.rematchVotes[1] && this.seats[0] && this.seats[1]) {
      if (this.config.rule === 'brawl') {
        this.rolledMutators = rollThreeMutators(Date.now());
      }
      this.startMatch();
    }
  }

  /** 每 50ms (20Hz) 由服务端主循环驱动一次，内部精确步进 3 × (1/60s) 物理帧 */
  stepTick(now = Date.now()): void {
    if (this.status !== 'playing' || !this.sim) return;

    const sim = this.sim;
    if (sim.totalTurns !== this.lastTrackedTurn) {
      this.lastTrackedTurn = sim.totalTurns;
      this.botThinkDelay = 0.68;
      this.pendingIntents = [null, null];
      this.aiTakeoverAnnounced = [false, false];
    }

    const SUB_DT = 1 / 60;
    const allEvs: WormEv[] = [];

    for (let s = 0; s < 3; s++) {
      if (sim.phase === 'over') break;

      const actTeam = sim.activeTeam;
      const actSeat = this.seats[actTeam];
      let stepIntent: TurnIntent = emptyIntent();

      if (actSeat?.isBot) {
        if (sim.phase === 'turn' && this.botThinkDelay > 0) {
          this.botThinkDelay = Math.max(0, this.botThinkDelay - SUB_DT);
        } else {
          stepIntent = sim.computeAiIntent(SUB_DT);
        }
      } else if (actSeat && !actSeat.online) {
        // 断线玩家：前段等待重连，若本回合只剩 <= 6s 仍离线则平滑启用 AI 托管防卡死
        if (sim.phase === 'turn' && sim.turnTimer <= 6.0) {
          if (!this.aiTakeoverAnnounced[actTeam]) {
            this.aiTakeoverAnnounced[actTeam] = true;
            this.broadcast({
              t: 'peer_status',
              team: actTeam,
              online: false,
              aiTakeover: true,
            });
          }
          stepIntent = sim.computeAiIntent(SUB_DT);
        }
      } else {
        const queued = this.pendingIntents[actTeam];
        if (queued) {
          // 若连续超过 650ms 未收到新输入包，自动清零持续推杆防丢包滑坠深海
          const stale = now - this.lastIntentAt[actTeam] > 650;
          if (s === 0) {
            stepIntent = stale ? emptyIntent() : queued;
            // 消费边沿触发位，保留持续控制量给后续子步
            this.pendingIntents[actTeam] = stale
              ? null
              : {
                  moveX: queued.moveX,
                  aimY: queued.aimY,
                  jump: false,
                  backflip: false,
                  charging: queued.charging,
                  chargeLevel: queued.chargeLevel,
                  cancelCharge: false,
                  fireRelease: false,
                  firePower: queued.firePower,
                };
          } else if (!stale) {
            stepIntent = {
              moveX: queued.moveX,
              aimY: queued.aimY,
              jump: false,
              backflip: false,
              charging: queued.charging,
              chargeLevel: queued.chargeLevel,
              cancelCharge: false,
              fireRelease: false,
              firePower: queued.firePower,
            };
          }
        }
      }

      const evs = sim.step(SUB_DT, stepIntent);
      for (const ev of evs) {
        // 10s 拟真补位 AI 在战况触发时自动回发表情互动（增强联机对手真实感）
        if (ev.type === 'bark') {
          const bw = sim.worms[ev.wormId];
          if (bw && bw.alive && this.seats[bw.team]?.isBot && now - this.lastEmoteAt[bw.team] >= 4800) {
            let botEmote: EmoteId | null = null;
            if (ev.kind === 'kill') botEmote = Math.random() < 0.55 ? 'laugh' : 'bye';
            else if (ev.kind === 'bigHurt' || ev.kind === 'nearWater') botEmote = 'sweat';
            else if (ev.kind === 'miss') botEmote = Math.random() < 0.5 ? 'dizzy' : 'question';
            if (botEmote) {
              this.lastEmoteAt[bw.team] = now;
              this.broadcast({ t: 'emote', team: bw.team, emoteId: botEmote, wormId: bw.id });
            }
          }
        }
        if (ev.type === 'boom') {
          this.carveLog.push({ op: 'carve', x: ev.x, y: ev.y, r: ev.radius });
          // 网络包剥离冗余碎块数组（客户端通过本地确定性 carve 重建完全一致的碎石粒子）
          allEvs.push({ ...ev, chips: [] });
        } else if (ev.type === 'drill') {
          this.carveLog.push({ op: 'carve', x: ev.x, y: ev.y, r: WEAPONS.blowtorch.radius });
          allEvs.push(ev);
        } else if (ev.type === 'pneumatic') {
          this.carveLog.push({ op: 'carve', x: ev.x, y: ev.y, r: WEAPONS.drill.radius });
          allEvs.push(ev);
        } else if (ev.type === 'girder') {
          this.carveLog.push({
            op: 'girder',
            x: ev.x,
            y: ev.y,
            r: 0,
            angle: ev.angle,
            halfLen: ev.halfLen,
            halfThick: ev.halfThick,
          });
          allEvs.push(ev);
        } else if (ev.type === 'firepunch') {
          const facing = ev.dx >= 0 ? 1 : -1;
          const bx = ev.x - facing * 0.45;
          const by = ev.y - 0.8;
          for (let k = 0; k < 3; k++) {
            this.carveLog.push({
              op: 'carve',
              x: bx + facing * (0.28 + k * 0.18),
              y: by + 0.75 + k * 0.72,
              r: 0.78,
            });
          }
          allEvs.push(ev);
        } else if (ev.type === 'seaFreeze') {
          this.carveLog.push({
            op: 'freeze',
            x: 0,
            y: 0,
            r: 0,
            waterY: ev.waterY,
            thick: ev.thick,
          });
          allEvs.push(ev);
        } else if (ev.type === 'seaThaw') {
          this.carveLog.push({ op: 'thaw', x: 0, y: 0, r: 0 });
          allEvs.push({ ...ev, chips: [] });
        } else {
          allEvs.push(ev);
        }
      }
    }

    this.tickCount++;
    for (const team of [0, 1] as const) {
      const seat = this.seats[team];
      if (seat && !seat.isBot && seat.online) {
        seat.send({
          t: 'state_tick',
          tick: this.tickCount,
          snap: sim.exportSnapshot(team),
          events: allEvs,
        });
      }
    }

    if (sim.phase === 'over') {
      this.finishMatch('wipe');
    }
  }

  private finishMatch(reason: 'wipe' | 'surrender' | 'disconnect'): void {
    if (this.status === 'settled' || !this.sim) return;
    this.status = 'settled';
    this.lastActiveAt = Date.now();
    const settles = this.matchMeta.onSettled
      ? this.matchMeta.onSettled(this, this.sim, reason)
      : ([undefined, undefined] as [RankedSettleResult | undefined, RankedSettleResult | undefined]);
    for (const team of [0, 1] as const) {
      const seat = this.seats[team];
      if (seat && !seat.isBot && seat.online) {
        seat.send({
          t: 'state_tick',
          tick: ++this.tickCount,
          snap: this.sim.exportSnapshot(team),
          events: [],
        });
        seat.send({
          t: 'match_over',
          winner: this.sim.winner,
          reason,
          rankedSettle: settles[team],
        });
      }
    }
  }
}
