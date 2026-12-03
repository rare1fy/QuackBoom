import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { startQuackServer, type QuackServerHandle } from '../server/index';
import {
  PROTOCOL_VER,
  type ClientMsg,
  type ServerMsg,
} from '../src/core/net/protocol';
import {
  buildFairSquadDeployList,
  buildSquadDeployList,
  defaultSave,
} from '../src/core/worm/campaign';
import { Sim, emptyIntent } from '../src/core/worm/sim';

interface WsHarness {
  ws: WebSocket;
  inbox: ServerMsg[];
  send: (msg: ClientMsg) => void;
  waitFor: <T extends ServerMsg['t']>(
    type: T,
    pred?: (m: Extract<ServerMsg, { t: T }>) => boolean,
    timeoutMs?: number,
  ) => Promise<Extract<ServerMsg, { t: T }>>;
  close: () => Promise<void>;
}

async function connectTestClient(
  port: number,
  nick: string,
  opts?: { playerId?: string; token?: string; cheatHp?: number },
): Promise<{ client: WsHarness; welcome: Extract<ServerMsg, { t: 'welcome' }> }> {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  const inbox: ServerMsg[] = [];
  const waiters: Array<() => void> = [];

  ws.on('message', raw => {
    const msg = JSON.parse(raw.toString('utf8')) as ServerMsg;
    inbox.push(msg);
    for (const w of waiters.splice(0)) w();
  });

  await new Promise<void>((resolve, reject) => {
    ws.once('open', () => resolve());
    ws.once('error', err => reject(err));
  });

  const send = (msg: ClientMsg) => {
    ws.send(JSON.stringify(msg));
  };

  const waitFor = async <T extends ServerMsg['t']>(
    type: T,
    pred?: (m: Extract<ServerMsg, { t: T }>) => boolean,
    timeoutMs = 5000,
  ): Promise<Extract<ServerMsg, { t: T }>> => {
    const deadline = Date.now() + timeoutMs;
    let cursor = 0;
    while (Date.now() < deadline) {
      while (cursor < inbox.length) {
        const item = inbox[cursor++];
        if (item.t === type) {
          const typed = item as Extract<ServerMsg, { t: T }>;
          if (!pred || pred(typed)) return typed;
        }
      }
      await new Promise<void>(r => {
        const timer = setTimeout(r, 25);
        waiters.push(() => {
          clearTimeout(timer);
          r();
        });
      });
    }
    throw new Error(`Timed out waiting for ServerMsg "${type}" (${nick})`);
  };

  const save = defaultSave();
  const squadFair = buildFairSquadDeployList(save, 4, 5);
  if (opts?.cheatHp) {
    for (const u of squadFair) u.maxHp = opts.cheatHp;
  }

  send({
    t: 'hello',
    ver: PROTOCOL_VER,
    playerId: opts?.playerId,
    token: opts?.token,
    nick,
    captainId: 'snowball',
    trophies: 120,
    squadFair,
    squadRaw: buildSquadDeployList(save, 4),
  });

  const welcome = await waitFor('welcome');
  const close = () =>
    new Promise<void>(resolve => {
      if (ws.readyState === WebSocket.CLOSED) {
        resolve();
        return;
      }
      ws.once('close', () => resolve());
      ws.close();
    });

  return {
    client: { ws, inbox, send, waitFor, close },
    welcome,
  };
}

describe('QuackBoom Authoritative Multiplayer Server (worm-19)', () => {
  let srv: QuackServerHandle | null = null;
  const openClients: WsHarness[] = [];

  afterEach(async () => {
    for (const c of openClients.splice(0)) {
      await c.close();
    }
    if (srv) {
      await srv.close();
      srv = null;
    }
  });

  it('serves /healthz and completes 4-digit room creation, anti-peek charge, crater sync, and reconnect', async () => {
    srv = await startQuackServer({ host: '127.0.0.1', port: 0, botFallbackMs: 5000, storePath: null });

    const healthRes = await fetch(`http://127.0.0.1:${srv.port}/healthz`);
    expect(healthRes.status).toBe(200);
    const health = (await healthRes.json()) as { ok: boolean; game: string };
    expect(health.ok).toBe(true);
    expect(health.game).toBe('QuackBoom');

    const a = await connectTestClient(srv.port, '成都暴走鸭');
    const b = await connectTestClient(srv.port, '重庆铁锅鹅');
    openClients.push(a.client, b.client);

    // Host creates 4-digit room and toggles config (testing explicit non-standard wide map selection!)
    a.client.send({
      t: 'room_create',
      config: { biome: 'rust', mapId: 'iron_battleship', rule: 'brawl', fair: true, turnSec: 25 },
    });
    const roomCreated = await a.client.waitFor('room_state', m => !!m.room);
    const code = roomCreated.room!.code;
    expect(code).toMatch(/^\d{4}$/);
    expect(roomCreated.room!.rolledMutators.length).toBe(3);
    expect(roomCreated.room!.config.mapId).toBe('iron_battleship');

    // Switch rule to classic so dynamite weapon selection is never overridden by roulette mutator
    a.client.send({ t: 'room_update', config: { rule: 'classic' } });
    await a.client.waitFor('room_state', m => m.room?.config.rule === 'classic');

    // Guest joins by 4-digit code & marks ready
    b.client.send({ t: 'room_join', code });
    await b.client.waitFor('room_state', m => m.room?.code === code && !!m.room.seats[1]);
    b.client.send({ t: 'room_update', ready: true });
    await a.client.waitFor('room_state', m => !!m.room?.seats[1]?.ready);

    // Host starts match
    a.client.send({ t: 'room_start' });
    const startA = await a.client.waitFor('match_start');
    const startB = await b.client.waitFor('match_start');
    expect(startA.match.myTeam).toBe(0);
    expect(startB.match.myTeam).toBe(1);
    expect(startA.match.biome).toBe('rust');
    expect(startA.match.mapId).toBe('iron_battleship');
    expect(startA.match.microVariant).toBe(true);
    expect(startA.match.playRule).toBe('classic');

    // Anti-peek charge check: Team 0 holds bazooka charge at 76% -> Team 0 sees 0.76, Team 1 sees 0!
    a.client.inbox.length = 0;
    b.client.inbox.length = 0;
    const chgIntent = emptyIntent();
    chgIntent.charging = true;
    chgIntent.chargeLevel = 0.76;
    a.client.send({ t: 'turn_intent', seq: 1, intent: chgIntent });

    const tickA = await a.client.waitFor('state_tick', m => m.snap.charging);
    const tickB = await b.client.waitFor('state_tick', m => m.snap.charging);
    expect(tickA.snap.charge).toBeCloseTo(0.76, 2);
    expect(tickB.snap.charge).toBe(0);

    // Cancel charge & drop dynamite to carve an authoritative crater
    const cancelIt = emptyIntent();
    cancelIt.cancelCharge = true;
    a.client.send({ t: 'turn_intent', seq: 2, intent: cancelIt });

    const dynIt = emptyIntent();
    dynIt.selectWeapon = 'dynamite';
    dynIt.fireRelease = true;
    dynIt.firePower = 1;
    a.client.send({ t: 'turn_intent', seq: 3, intent: dynIt });

    // Build client B's local Sim and verify explosion carve parity (on wide map + microVariant!)
    const clientSimB = new Sim(startB.match.seed, 'online', {
      biome: startB.match.biome,
      mapId: startB.match.mapId,
      microVariant: startB.match.microVariant,
      playRule: startB.match.playRule,
      mutators: startB.match.mutators,
      squad: startB.match.squad0,
      squad1: startB.match.squad1,
      turnSecOverride: startB.match.turnSec,
    });
    expect(clientSimB.terrain.sizeClass).toBe('wide');

    const boomTickB = await b.client.waitFor(
      'state_tick',
      m => m.events.some(e => e.type === 'boom'),
      8000,
    );
    for (const ev of boomTickB.events) {
      if (ev.type === 'boom') {
        clientSimB.terrain.carve(ev.x, ev.y, ev.radius);
      }
    }
    expect(clientSimB.terrain.version).toBeGreaterThan(1);

    // Disconnect Player A and reconnect with session token -> receives match_sync with non-empty carveLog!
    await a.client.close();
    const aReconn = await connectTestClient(srv.port, '成都暴走鸭', {
      playerId: a.welcome.playerId,
      token: a.welcome.token,
    });
    openClients.push(aReconn.client);

    const syncMsg = await aReconn.client.waitFor('match_sync');
    expect(syncMsg.match.roomCode).toBe(code);
    expect(syncMsg.match.mapId).toBe('iron_battleship');
    expect(syncMsg.carveLog.length).toBeGreaterThanOrEqual(1);

    // Reconstruct reconnected client Sim terrain from carveLog and verify exact SDF sample match!
    const reconnSimA = new Sim(syncMsg.match.seed, 'online', {
      biome: syncMsg.match.biome,
      mapId: syncMsg.match.mapId,
      microVariant: syncMsg.match.microVariant,
      playRule: syncMsg.match.playRule,
      mutators: syncMsg.match.mutators,
      squad: syncMsg.match.squad0,
      squad1: syncMsg.match.squad1,
      turnSecOverride: syncMsg.match.turnSec,
    });
    for (const c of syncMsg.carveLog) {
      if (c.op === 'girder' && c.angle !== undefined && c.halfLen !== undefined && c.halfThick !== undefined) {
        reconnSimA.terrain.addGirder(c.x, c.y, c.angle, c.halfLen, c.halfThick);
      } else {
        reconnSimA.terrain.carve(c.x, c.y, c.r);
      }
    }
    expect(reconnSimA.terrain.sdf.length).toBe(clientSimB.terrain.sdf.length);
    let maxDiff = 0;
    for (let i = 0; i < reconnSimA.terrain.sdf.length; i += 17) {
      maxDiff = Math.max(maxDiff, Math.abs(reconnSimA.terrain.sdf[i] - clientSimB.terrain.sdf[i]));
    }
    expect(maxDiff).toBeLessThan(1e-5);
  }, 15000);

  it('enforces server-side Lv.5 fair play stats in 1v1 Quick Match and supports surrender + rematch', async () => {
    srv = await startQuackServer({ host: '127.0.0.1', port: 0, botFallbackMs: 8000 });

    // Player 1 tries to spoof 9999 HP in squadFair — server must sanitize it back to real Lv.5 stats!
    const p1 = await connectTestClient(srv.port, '外挂测试员', { cheatHp: 9999 });
    const p2 = await connectTestClient(srv.port, '正义守门鹅');
    openClients.push(p1.client, p2.client);

    p1.client.send({ t: 'queue_join' });
    p2.client.send({ t: 'queue_join' });

    const m1 = await p1.client.waitFor('match_start');
    const m2 = await p2.client.waitFor('match_start');
    expect(m1.match.isQuickMatch).toBe(true);
    expect(m1.match.fair).toBe(true);
    for (const w of m1.snap.worms) {
      expect(w.maxHp).toBeLessThan(300);
    }
    expect(m2.match.roomCode).toBe(m1.match.roomCode);

    // In-battle bubble emote sync + server 2.2s rate limit check
    p1.client.inbox.length = 0;
    p2.client.inbox.length = 0;
    p1.client.send({ t: 'emote', emoteId: 'laugh' });
    const emOnP2 = await p2.client.waitFor('emote');
    expect(emOnP2.emoteId).toBe('laugh');
    expect(emOnP2.team).toBe(m1.match.myTeam);
    // Rapid spam within 2.2s must be silently ignored by server
    p2.client.inbox.length = 0;
    p1.client.send({ t: 'emote', emoteId: 'taunt' });
    await new Promise((r) => setTimeout(r, 120));
    expect(p2.client.inbox.some((m) => m.t === 'emote')).toBe(false);

    // Surrender ends match immediately, then mutual rematch_vote launches a brand-new round!
    p1.client.inbox.length = 0;
    p2.client.inbox.length = 0;
    p1.client.send({ t: 'match_surrender' });

    const over2 = await p2.client.waitFor('match_over');
    expect(over2.reason).toBe('surrender');
    expect(over2.winner).toBe(m2.match.myTeam);

    p1.client.send({ t: 'rematch_vote' });
    await p2.client.waitFor('rematch_state', m => m.votes.some(Boolean));
    p2.client.send({ t: 'rematch_vote' });

    const rematchStart = await p1.client.waitFor('match_start');
    expect(rematchStart.match.seed).not.toBe(m1.match.seed);
  });

  it('falls back to a commander-named AI opponent when solo in Quick Match past botFallbackMs', async () => {
    srv = await startQuackServer({ host: '127.0.0.1', port: 0, botFallbackMs: 120 });

    const solo = await connectTestClient(srv.port, '深夜孤狼鸭');
    openClients.push(solo.client);

    solo.client.send({ t: 'queue_join' });
    const matched = await solo.client.waitFor('match_start', undefined, 3000);
    expect(matched.match.isQuickMatch).toBe(true);
    const oppTeam = matched.match.myTeam === 0 ? 1 : 0;
    expect(matched.match.players[oppTeam].isBot).toBe(true);
    expect(matched.match.players[oppTeam].nick.length).toBeGreaterThan(1);

    // If player went first (myTeam === 0), end player's turn so AI bot takes over; if bot went first, wait for bot action
    solo.client.inbox.length = 0;
    if (matched.match.myTeam === 0) {
      const skip = emptyIntent();
      skip.endTurn = true;
      solo.client.send({ t: 'turn_intent', seq: 1, intent: skip });
    }

    const botTurnTick = await solo.client.waitFor(
      'state_tick',
      m => m.snap.activeTeam === oppTeam || m.events.some(e => e.type === 'fire'),
      4000,
    );
    expect(botTurnTick.snap).toBeDefined();
  });

  it('syncs authoritative steel girders via carveLog and preserves exact SDF parity on reconnect', async () => {
    srv = await startQuackServer({ host: '127.0.0.1', port: 0, botFallbackMs: 5000, storePath: null });
    const a = await connectTestClient(srv.port, '钢梁建筑师');
    const b = await connectTestClient(srv.port, '拆迁爆破鹅');
    openClients.push(a.client, b.client);

    a.client.send({
      t: 'room_create',
      config: { biome: 'meadow', mapId: 'village_arch', rule: 'classic', fair: true, turnSec: 25 },
    });
    const roomCreated = await a.client.waitFor('room_state', m => !!m.room);
    const code = roomCreated.room!.code;
    b.client.send({ t: 'room_join', code });
    await b.client.waitFor('room_state', m => m.room?.code === code && !!m.room.seats[1]);
    b.client.send({ t: 'room_update', ready: true });
    await a.client.waitFor('room_state', m => !!m.room?.seats[1]?.ready);
    a.client.send({ t: 'room_start' });
    const startA = await a.client.waitFor('match_start');
    const startB = await b.client.waitFor('match_start');

    const clientSimB = new Sim(startB.match.seed, 'online', {
      biome: startB.match.biome,
      mapId: startB.match.mapId,
      microVariant: startB.match.microVariant,
      playRule: startB.match.playRule,
      mutators: startB.match.mutators,
      squad: startB.match.squad0,
      squad1: startB.match.squad1,
      turnSecOverride: startB.match.turnSec,
    });

    // Team 0 places an authoritative steel girder high in clear air above center
    const girderIt = emptyIntent();
    girderIt.selectWeapon = 'girder';
    girderIt.targetX = 0;
    girderIt.targetY = 19.5;
    girderIt.fireRelease = true;
    girderIt.firePower = 1;
    a.client.send({ t: 'turn_intent', seq: 1, intent: girderIt });

    const girderTickB = await b.client.waitFor(
      'state_tick',
      m => m.events.some(e => e.type === 'girder'),
      5000,
    );
    const gEv = girderTickB.events.find(e => e.type === 'girder');
    expect(gEv).toBeDefined();
    if (gEv && gEv.type === 'girder') {
      clientSimB.terrain.addGirder(gEv.x, gEv.y, gEv.angle, gEv.halfLen, gEv.halfThick);
    }
    expect(clientSimB.terrain.solidWorld(0, 19.5)).toBe(true);

    // Reconnect Team 0 -> match_sync carveLog contains girder op & replays identically
    await a.client.close();
    const aReconn = await connectTestClient(srv.port, '钢梁建筑师', {
      playerId: a.welcome.playerId,
      token: a.welcome.token,
    });
    openClients.push(aReconn.client);
    const syncMsg = await aReconn.client.waitFor('match_sync');
    expect(syncMsg.carveLog.some(c => c.op === 'girder')).toBe(true);

    const reconnSimA = new Sim(syncMsg.match.seed, 'online', {
      biome: syncMsg.match.biome,
      mapId: syncMsg.match.mapId,
      microVariant: syncMsg.match.microVariant,
      playRule: syncMsg.match.playRule,
      mutators: syncMsg.match.mutators,
      squad: syncMsg.match.squad0,
      squad1: syncMsg.match.squad1,
      turnSecOverride: syncMsg.match.turnSec,
    });
    for (const c of syncMsg.carveLog) {
      if (c.op === 'girder' && c.angle !== undefined && c.halfLen !== undefined && c.halfThick !== undefined) {
        reconnSimA.terrain.addGirder(c.x, c.y, c.angle, c.halfLen, c.halfThick);
      } else {
        reconnSimA.terrain.carve(c.x, c.y, c.r);
      }
    }
    expect(reconnSimA.terrain.solidWorld(0, 19.5)).toBe(true);
    let maxDiff = 0;
    for (let i = 0; i < reconnSimA.terrain.sdf.length; i += 19) {
      maxDiff = Math.max(maxDiff, Math.abs(reconnSimA.terrain.sdf[i] - clientSimB.terrain.sdf[i]));
    }
    expect(maxDiff).toBeLessThan(1e-5);
  }, 15000);
});
