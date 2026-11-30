// 《嘎嘎乱炸 · QuackBoom!》联机匹配队列与 4 位房号调度中心（Matchmaker）
// - 1v1 公平竞技快速匹配：真人优先秒配，排队满 10s 自动派拟真玩家代号与编队的 AI 平滑补位
// - 4 位数字房间管理：支持建房、输码/链接进房、断线 75s 会话保留与秒重连
import crypto from 'node:crypto';
import {
  HERO_IDS,
  buildSquadFromHeroOrder,
  computeHeroStats,
  rollCommanderName,
  type HeroId,
  type SquadDeployUnit,
} from '../src/core/worm/campaign';
import type { ClientMsg, RoomConfig, ServerMsg } from '../src/core/net/protocol';
import { GameRoom, createBotParticipant, type PlayerParticipant } from './room';

export interface ClientSession extends PlayerParticipant {
  token: string;
  roomCode: string | null;
  queuedAt: number | null;
  lastQueueBroadcastSec: number;
  disconnectedAt: number | null;
  sendFn: (msg: ServerMsg) => void;
}

function sanitizeNick(raw: unknown): string {
  if (typeof raw !== 'string') return rollCommanderName();
  const clean = raw.replace(/[\r\n\t<>]/g, '').trim().slice(0, 12);
  return clean.length > 0 ? clean : rollCommanderName();
}

function sanitizeHeroId(raw: unknown): HeroId {
  return typeof raw === 'string' && (HERO_IDS as readonly string[]).includes(raw)
    ? (raw as HeroId)
    : 'snowball';
}

/** 服务端权威重建公平竞技编队（防篡改数值，锁定标准 Lv.5 ★★） */
function sanitizeFairSquad(raw: unknown, fallbackCap: HeroId): SquadDeployUnit[] {
  const arr = Array.isArray(raw) ? raw : [];
  const ids: HeroId[] = [];
  for (const item of arr) {
    const hid = sanitizeHeroId((item as Partial<SquadDeployUnit>)?.heroId);
    if (!ids.includes(hid)) ids.push(hid);
    if (ids.length >= 4) break;
  }
  if (ids.length === 0) ids.push(fallbackCap);
  return buildSquadFromHeroOrder(ids, 4, 5);
}

/** 服务端校验养成编队数值合法性（限制在 Lv.1~10 与营地 Lv.1~12 合法区间内） */
function sanitizeRawSquad(raw: unknown, fallbackFair: SquadDeployUnit[]): SquadDeployUnit[] {
  if (!Array.isArray(raw) || raw.length === 0) return fallbackFair;
  const res: SquadDeployUnit[] = [];
  for (let i = 0; i < Math.min(4, raw.length); i++) {
    const item = raw[i] as Partial<SquadDeployUnit>;
    const hid = sanitizeHeroId(item?.heroId);
    const minStats = computeHeroStats(hid, 1, 1, 1);
    const maxStats = computeHeroStats(hid, 10, 12, 12);
    const hp =
      typeof item?.maxHp === 'number'
        ? Math.max(minStats.maxHp, Math.min(maxStats.maxHp, Math.round(item.maxHp)))
        : minStats.maxHp;
    const dmg =
      typeof item?.dmgMul === 'number'
        ? Math.max(minStats.dmgMul, Math.min(maxStats.dmgMul, +item.dmgMul.toFixed(3)))
        : minStats.dmgMul;
    res.push({
      ...minStats,
      maxHp: hp,
      dmgMul: dmg,
      blastMul:
        typeof item?.blastMul === 'number'
          ? Math.max(minStats.blastMul, Math.min(maxStats.blastMul, item.blastMul))
          : minStats.blastMul,
      knockMul:
        typeof item?.knockMul === 'number'
          ? Math.max(minStats.knockMul, Math.min(maxStats.knockMul, item.knockMul))
          : minStats.knockMul,
    });
  }
  while (res.length < 4) {
    res.push(res[res.length % Math.max(1, res.length)]);
  }
  return res;
}

export interface MatchmakerOpts {
  /** 快速匹配无人时触发拟真 AI 补位的等待毫秒数（默认 10000ms = 10s） */
  botFallbackMs?: number;
  /** 断线会话保留毫秒数（默认 75000ms） */
  reconnectGraceMs?: number;
}

export class Matchmaker {
  readonly sessions = new Map<string, ClientSession>();
  readonly rooms = new Map<string, GameRoom>();
  readonly botFallbackMs: number;
  readonly reconnectGraceMs: number;

  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private accumHousekeepMs = 0;

  constructor(opts?: MatchmakerOpts) {
    this.botFallbackMs = opts?.botFallbackMs ?? 10_000;
    this.reconnectGraceMs = opts?.reconnectGraceMs ?? 75_000;
  }

  startLoop(): void {
    if (this.tickTimer) return;
    this.tickTimer = setInterval(() => {
      this.tick(Date.now(), 50);
    }, 50);
  }

  stopLoop(): void {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
  }

  onlineCount(): number {
    let n = 0;
    for (const s of this.sessions.values()) {
      if (s.online) n++;
    }
    return Math.max(1, n);
  }

  handleHello(
    msg: Extract<ClientMsg, { t: 'hello' }>,
    sendFn: (m: ServerMsg) => void,
  ): ClientSession {
    const cap = sanitizeHeroId(msg.captainId);
    const fair = sanitizeFairSquad(msg.squadFair, cap);
    const raw = sanitizeRawSquad(msg.squadRaw, fair);
    const trophies =
      typeof msg.trophies === 'number' && msg.trophies >= 0
        ? Math.min(99999, Math.floor(msg.trophies))
        : 0;

    // 尝试恢复已有断线会话
    if (msg.playerId && msg.token) {
      const existing = this.sessions.get(msg.playerId);
      if (existing && existing.token === msg.token) {
        existing.sendFn = sendFn;
        existing.send = (m) => existing.sendFn(m);
        existing.online = true;
        existing.disconnectedAt = null;
        existing.nick = sanitizeNick(msg.nick);
        existing.captainId = cap;
        existing.trophies = trophies;
        existing.squadFair = fair;
        existing.squadRaw = raw;

        existing.send({
          t: 'welcome',
          playerId: existing.playerId,
          token: existing.token,
          onlineCount: this.onlineCount(),
        });

        if (existing.roomCode) {
          const room = this.rooms.get(existing.roomCode);
          if (room && room.teamOf(existing.playerId) !== null) {
            room.onReconnect(existing);
          } else {
            existing.roomCode = null;
          }
        }
        return existing;
      }
    }

    const playerId = `p_${crypto.randomBytes(6).toString('hex')}`;
    const token = crypto.randomBytes(12).toString('hex');
    const session: ClientSession = {
      playerId,
      token,
      nick: sanitizeNick(msg.nick),
      captainId: cap,
      trophies,
      squadFair: fair,
      squadRaw: raw,
      isBot: false,
      online: true,
      ready: false,
      roomCode: null,
      queuedAt: null,
      lastQueueBroadcastSec: -1,
      disconnectedAt: null,
      sendFn,
      send: (m) => session.sendFn(m),
    };
    this.sessions.set(playerId, session);

    session.send({
      t: 'welcome',
      playerId,
      token,
      onlineCount: this.onlineCount(),
    });
    return session;
  }

  handleDisconnect(session: ClientSession | null): void {
    if (!session) return;
    session.online = false;
    session.disconnectedAt = Date.now();
    session.queuedAt = null;
    session.lastQueueBroadcastSec = -1;

    if (session.roomCode) {
      const room = this.rooms.get(session.roomCode);
      if (room) {
        room.onDisconnect(session.playerId);
        if (!room.hasHumanOnline() && room.status !== 'playing') {
          this.rooms.delete(room.code);
          session.roomCode = null;
        }
      }
    }
  }

  handleMessage(session: ClientSession, msg: ClientMsg, now = Date.now()): void {
    switch (msg.t) {
      case 'ping': {
        session.send({
          t: 'pong',
          cTime: msg.cTime,
          sTime: now,
          onlineCount: this.onlineCount(),
        });
        break;
      }

      case 'sync_profile': {
        const cap = sanitizeHeroId(msg.captainId);
        session.nick = sanitizeNick(msg.nick);
        session.captainId = cap;
        session.trophies =
          typeof msg.trophies === 'number' && msg.trophies >= 0
            ? Math.min(99999, Math.floor(msg.trophies))
            : session.trophies;
        session.squadFair = sanitizeFairSquad(msg.squadFair, cap);
        session.squadRaw = sanitizeRawSquad(msg.squadRaw, session.squadFair);
        if (session.roomCode) {
          const room = this.rooms.get(session.roomCode);
          if (room && room.status === 'waiting') {
            room.broadcastRoomState();
          }
        }
        break;
      }

      case 'queue_join': {
        if (session.roomCode) {
          this.leaveCurrentRoom(session);
        }
        session.queuedAt = now;
        session.lastQueueBroadcastSec = 0;
        session.send({ t: 'queue_state', status: 'searching', elapsedSec: 0 });
        this.tryMatchQueue(now);
        break;
      }

      case 'queue_leave': {
        session.queuedAt = null;
        session.lastQueueBroadcastSec = -1;
        session.send({ t: 'queue_state', status: 'idle', elapsedSec: 0 });
        break;
      }

      case 'room_create': {
        session.queuedAt = null;
        if (session.roomCode) {
          this.leaveCurrentRoom(session);
        }
        const code = this.allocateRoomCode();
        const room = new GameRoom(code, session, false, msg.config);
        this.rooms.set(code, room);
        session.roomCode = code;
        room.broadcastRoomState();
        break;
      }

      case 'room_join': {
        session.queuedAt = null;
        const cleanCode = String(msg.code ?? '').replace(/\D/g, '').slice(0, 4);
        if (cleanCode.length !== 4) {
          session.send({
            t: 'room_error',
            code: 'INVALID',
            msg: '请输入完整的 4 位数字房间号',
          });
          return;
        }
        const room = this.rooms.get(cleanCode);
        if (!room) {
          session.send({
            t: 'room_error',
            code: 'NOT_FOUND',
            msg: `房间 ${cleanCode} 不存在或已解散`,
          });
          return;
        }
        if (room.teamOf(session.playerId) !== null) {
          session.roomCode = cleanCode;
          room.onReconnect(session);
          return;
        }
        if (room.status !== 'waiting') {
          session.send({
            t: 'room_error',
            code: 'IN_MATCH',
            msg: `房间 ${cleanCode} 对战已开始`,
          });
          return;
        }
        if (session.roomCode && session.roomCode !== cleanCode) {
          this.leaveCurrentRoom(session);
        }
        if (!room.joinGuest(session)) {
          session.send({
            t: 'room_error',
            code: 'FULL',
            msg: `房间 ${cleanCode} 人数已满`,
          });
          return;
        }
        session.roomCode = cleanCode;
        break;
      }

      case 'room_leave': {
        this.leaveCurrentRoom(session);
        session.send({ t: 'room_state', room: null });
        break;
      }

      case 'room_update': {
        if (!session.roomCode) return;
        const room = this.rooms.get(session.roomCode);
        if (!room) return;
        room.updateRoom(session.playerId, msg);
        break;
      }

      case 'room_start': {
        if (!session.roomCode) return;
        const room = this.rooms.get(session.roomCode);
        if (!room || room.hostId !== session.playerId || room.status !== 'waiting') return;
        const check = room.canStart();
        if (!check.ok) {
          session.send({
            t: 'room_error',
            code: 'NOT_READY',
            msg: check.reason ?? '尚未准备就绪',
          });
          return;
        }
        room.startMatch();
        break;
      }

      case 'turn_intent': {
        if (!session.roomCode) return;
        const room = this.rooms.get(session.roomCode);
        room?.receiveIntent(session.playerId, msg.intent);
        break;
      }

      case 'emote': {
        if (!session.roomCode) return;
        const room = this.rooms.get(session.roomCode);
        room?.receiveEmote(session.playerId, msg.emoteId, msg.wormId);
        break;
      }

      case 'match_surrender': {
        if (!session.roomCode) return;
        const room = this.rooms.get(session.roomCode);
        room?.receiveSurrender(session.playerId);
        break;
      }

      case 'rematch_vote': {
        if (!session.roomCode) return;
        const room = this.rooms.get(session.roomCode);
        room?.receiveRematchVote(session.playerId);
        break;
      }
    }
  }

  private leaveCurrentRoom(session: ClientSession): void {
    const code = session.roomCode;
    session.roomCode = null;
    session.ready = false;
    if (!code) return;
    const room = this.rooms.get(code);
    if (!room) return;
    const state = room.removePlayer(session.playerId);
    if (state === 'empty') {
      this.rooms.delete(code);
    }
  }

  private allocateRoomCode(): string {
    for (let tries = 0; tries < 200; tries++) {
      const n = 1000 + Math.floor(Math.random() * 9000);
      const code = String(n);
      if (!this.rooms.has(code)) return code;
    }
    return String(1000 + (this.rooms.size % 8999));
  }

  private spawnQuickMatchRoom(pA: PlayerParticipant, pB: PlayerParticipant): GameRoom {
    const code = this.allocateRoomCode();
    const swap = Math.random() < 0.5;
    const first = swap ? pB : pA;
    const second = swap ? pA : pB;
    const quickCfg: Partial<RoomConfig> = {
      biome: 'random',
      rule: 'classic',
      fair: true,
      turnSec: 25,
    };
    const room = new GameRoom(code, first, true, quickCfg);
    room.seats[1] = second;
    second.ready = true;
    this.rooms.set(code, room);

    for (const p of [first, second]) {
      const sess = this.sessions.get(p.playerId);
      if (sess) {
        sess.roomCode = code;
        sess.queuedAt = null;
        sess.lastQueueBroadcastSec = -1;
      }
    }
    room.startMatch();
    return room;
  }

  tryMatchQueue(now = Date.now()): void {
    const waiting: ClientSession[] = [];
    for (const s of this.sessions.values()) {
      if (s.online && s.queuedAt !== null && !s.roomCode) {
        waiting.push(s);
      }
    }
    waiting.sort((a, b) => (a.queuedAt ?? 0) - (b.queuedAt ?? 0));

    while (waiting.length >= 2) {
      const a = waiting.shift()!;
      const b = waiting.shift()!;
      this.spawnQuickMatchRoom(a, b);
    }

    // 剩余单人：更新读秒，若超过 botFallbackMs（默认 10s）自动派拟真 AI 补位秒开
    for (const solo of waiting) {
      const elapsedMs = now - (solo.queuedAt ?? now);
      if (elapsedMs >= this.botFallbackMs) {
        const bot = createBotParticipant((now ^ solo.playerId.charCodeAt(2)) | 0, solo.trophies);
        this.spawnQuickMatchRoom(solo, bot);
      } else {
        const sec = Math.floor(elapsedMs / 1000);
        if (sec !== solo.lastQueueBroadcastSec) {
          solo.lastQueueBroadcastSec = sec;
          solo.send({ t: 'queue_state', status: 'searching', elapsedSec: sec });
        }
      }
    }
  }

  /** 每 50ms 推进所有活跃房间物理与匹配池检测 */
  tick(now = Date.now(), dtMs = 50): void {
    for (const room of this.rooms.values()) {
      if (room.status === 'playing') {
        room.stepTick(now);
      }
    }

    this.accumHousekeepMs += dtMs;
    if (this.accumHousekeepMs >= 500) {
      this.accumHousekeepMs = 0;
      this.tryMatchQueue(now);
      this.cleanupStale(now);
    }
  }

  private cleanupStale(now: number): void {
    for (const [id, s] of this.sessions) {
      if (!s.online && s.disconnectedAt !== null && now - s.disconnectedAt > this.reconnectGraceMs) {
        if (s.roomCode) {
          const room = this.rooms.get(s.roomCode);
          if (room) {
            const res = room.removePlayer(id);
            if (res === 'empty') this.rooms.delete(s.roomCode);
          }
        }
        this.sessions.delete(id);
      }
    }

    for (const [code, room] of this.rooms) {
      if (!room.hasAnyHuman()) {
        this.rooms.delete(code);
        continue;
      }
      // 超过 25 分钟无任何交互的死房间自动回收
      if (now - room.lastActiveAt > 25 * 60_000) {
        this.rooms.delete(code);
      }
    }
  }
}
