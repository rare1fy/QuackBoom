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
  canUseAdShield,
  defaultSave,
} from '../src/core/worm/campaign';
import {
  GADGET_SPECS,
  calcRankedDelta,
  getDailyRankedMaps,
  getDailyRotationRule,
  getRankInfo,
  isAdShieldAllowedForRp,
  pickMapGadgets,
  sanitizeLoadout,
  todayDayKey,
} from '../src/core/worm/ranked';
import { Sim, emptyIntent } from '../src/core/worm/sim';

describe('Ranked Ladder, Fairness & Daily Rotation (worm-32)', () => {
  it('maps RP across all 7 major tiers and 3 sub-divisions correctly', () => {
    expect(getRankInfo(0).tier.id).toBe('bronze');
    expect(getRankInfo(0).subDiv).toBe(3);
    expect(getRankInfo(299).tier.id).toBe('bronze');
    expect(getRankInfo(300).tier.id).toBe('silver');
    expect(getRankInfo(700).tier.id).toBe('gold');
    expect(getRankInfo(1200).tier.id).toBe('platinum');
    expect(getRankInfo(1800).tier.id).toBe('diamond');
    expect(getRankInfo(1800).tier.turnSec).toBe(18);
    expect(getRankInfo(2500).tier.id).toBe('master');
    expect(getRankInfo(3300).tier.id).toBe('legend');
    expect(getRankInfo(3520).subDiv).toBe(0);
  });

  it('enforces Bronze 0-loss, Silver floor, Gold free drop shield, streak bonus & brave discount', () => {
    // 青铜败局不扣分
    const bLoss = calcRankedDelta({
      rp: 120,
      oppRp: 120,
      outcome: 'loss',
      streakBefore: 0,
    });
    expect(bLoss.rpDelta).toBe(0);
    expect(bLoss.rpAfter).toBe(120);

    // 白银不掉回青铜底线
    const sFloor = calcRankedDelta({
      rp: 305,
      oppRp: 305,
      outcome: 'loss',
      streakBefore: 0,
    });
    expect(sFloor.rpAfter).toBe(300);
    expect(sFloor.demoted).toBe(false);

    // 黄金濒临掉大段时触发免费段位守护盾（仅限一次）
    const gShield = calcRankedDelta({
      rp: 705,
      oppRp: 705,
      outcome: 'loss',
      streakBefore: 0,
      shieldUsedTiers: {},
    });
    expect(gShield.shieldTriggered).toBe(true);
    expect(gShield.shieldConsumedTier).toBe('gold');
    expect(gShield.rpAfter).toBe(700);
    expect(gShield.demoted).toBe(false);

    // 盾已用过则会正常跌回白银
    const gDrop = calcRankedDelta({
      rp: 705,
      oppRp: 705,
      outcome: 'loss',
      streakBefore: 0,
      shieldUsedTiers: { gold: true },
    });
    expect(gDrop.shieldTriggered).toBe(false);
    expect(gDrop.rpAfter).toBeLessThan(700);
    expect(gDrop.demoted).toBe(true);

    // 连胜加分 + 败方高伤害勇敢减损（最高减 40%）
    const streakWin = calcRankedDelta({
      rp: 750,
      oppRp: 750,
      outcome: 'win',
      streakBefore: 3,
    });
    expect(streakWin.streakAfter).toBe(4);
    expect(streakWin.streakBonus).toBeGreaterThan(0);

    const braveLoss = calcRankedDelta({
      rp: 1500,
      oppRp: 1500,
      outcome: 'loss',
      streakBefore: 0,
      myDamage: 180,
      myKills: 1,
      gadgetsTriggered: 2,
    });
    const plainLoss = calcRankedDelta({
      rp: 1500,
      oppRp: 1500,
      outcome: 'loss',
      streakBefore: 0,
      myDamage: 0,
      myKills: 0,
      gadgetsTriggered: 0,
    });
    expect(braveLoss.braveSaved).toBeGreaterThan(0);
    expect(braveLoss.rpDelta).toBeGreaterThan(plainLoss.rpDelta);
  });

  it('strictly disables ad shield protection at Master and Legend tiers (fairness redline)', () => {
    expect(isAdShieldAllowedForRp(1800)).toBe(true);
    expect(isAdShieldAllowedForRp(2499)).toBe(true);
    expect(isAdShieldAllowedForRp(2500)).toBe(false);
    expect(isAdShieldAllowedForRp(3500)).toBe(false);

    const save = defaultSave();
    save.rankedRp = 1900;
    expect(canUseAdShield(save)).toBe(true);
    save.rankedRp = 2500;
    expect(canUseAdShield(save)).toBe(false);
  });

  it('rotates 3 ranked maps daily and 5 entertainment rules deterministically', () => {
    const d0 = todayDayKey();
    const maps0 = getDailyRankedMaps(d0);
    expect(maps0).toHaveLength(3);
    expect(new Set(maps0).size).toBe(3);

    const rotIds = new Set([0, 1, 2, 3, 4].map(i => getDailyRotationRule(d0 + i).id));
    expect(rotIds.size).toBe(5);
    expect(sanitizeLoadout('holy', 'bazooka')).toEqual(['bazooka', 'rope']);
    expect(sanitizeLoadout('shotgun', 'jetpack')).toEqual(['shotgun', 'jetpack']);
    expect(pickMapGadgets('glacier_peaks', 42, 3)[0]).toBe('freeze_sea');
  });
});

describe('Scavenge Loadout, 3D Ground Loots, Top Toxic Fog & 6 Island Gadgets (worm-32)', () => {
  it('enforces minimalist 2-item loadout, 5-slot hotbar, ground pickup & 3-slot eviction', () => {
    const sim = new Sim(2026, 'hotseat', {
      mapId: 'village_arch',
      scavengeMode: true,
      squadSize: 2,
      teamLoadouts: [
        ['bazooka', 'rope'],
        ['shotgun', 'jetpack'],
      ],
      gadgetCount: 3,
      suddenRoundOverride: 2,
      enableTopHazard: true,
    });

    expect(sim.worms).toHaveLength(4);
    expect(sim.worms[0].maxHp).toBe(115);
    expect(sim.canUse(0, 'bazooka')).toBe(true);
    expect(sim.canUse(0, 'rope')).toBe(true);
    // 非备战携带的初始武器必须禁用
    expect(sim.canUse(0, 'shotgun')).toBe(false);
    expect(sim.canUse(0, 'holy')).toBe(false);
    expect(sim.getTeamHotbar(0)).toEqual(['bazooka', 'rope']);
    expect(sim.groundLoots.length).toBeGreaterThanOrEqual(6);

    // 连续捡起 4 件不同明牌武器，验证前 3 槽填满、第 4 件顶出最旧件落地
    const aw = sim.activeWorm!;
    const testWeps = ['cluster', 'banana', 'holy', 'airstrike'] as const;
    sim.groundLoots = [];
    for (let i = 0; i < testWeps.length; i++) {
      sim.groundLoots.push({
        id: 500 + i,
        kind: 'weapon',
        weapon: testWeps[i],
        ammoGrant: 1,
        tier: i >= 2 ? 'gold' : 'purple',
        x: aw.x,
        y: aw.y + 0.1,
        vx: 0,
        vy: 0,
        alive: true,
      });
      const evs = sim.step(1 / 60, emptyIntent());
      const picked = evs.find(e => e.type === 'loot' && e.action === 'pick');
      expect(picked).toBeTruthy();
      if (i === 3) {
        const dropped = evs.find(e => e.type === 'loot' && e.action === 'drop');
        expect(dropped).toBeTruthy();
      }
    }
    const hb = sim.getTeamHotbar(0);
    expect(hb[0]).toBe('bazooka');
    expect(hb[1]).toBe('rope');
    expect(hb[2]).toBe('banana');
    expect(hb[3]).toBe('holy');
    expect(hb[4]).toBe('airstrike');
    expect(sim.canUse(0, 'cluster')).toBe(false);
    expect(sim.canUse(0, 'airstrike')).toBe(true);
  });

  it('destroys ground loot permanently when knocked into sea', () => {
    const sim = new Sim(77, 'hotseat', {
      mapId: 'twin_atolls',
      scavengeMode: true,
      squadSize: 2,
      gadgetCount: 2,
    });
    sim.groundLoots = [
      {
        id: 901,
        kind: 'weapon',
        weapon: 'holy',
        ammoGrant: 1,
        tier: 'gold',
        x: 0,
        y: sim.waterY - 0.5,
        vx: 0,
        vy: -2,
        alive: true,
      },
    ];
    const evs = sim.step(1 / 60, emptyIntent());
    expect(sim.groundLoots[0].alive).toBe(false);
    expect(evs.some(e => e.type === 'loot' && e.action === 'sunk')).toBe(true);
  });

  it('triggers sea rise on Round 2 and top toxic fog on Round 3 (sheltered units stay safe)', () => {
    const sim = new Sim(108, 'hotseat', {
      mapId: 'village_arch',
      scavengeMode: true,
      squadSize: 2,
      suddenRoundOverride: 2,
      enableTopHazard: true,
    });
    const initWater = sim.waterY;
    // 手动推进到第 2 轮换手
    for (let t = 0; t < 4; t++) {
      const it = emptyIntent();
      it.endTurn = true;
      sim.step(1 / 60, it);
      for (let k = 0; k < 40 && sim.phase !== 'turn'; k++) sim.step(1 / 20, null);
    }
    expect(sim.round).toBeGreaterThanOrEqual(2);
    expect(sim.waterTargetY).toBeGreaterThan(initWater);

    // 验证高空毒雾：给两只鸭脚下焊平钢梁防摔伤，仅给 wCover 头顶架设战术钢梁作为挡毒屋顶
    const wOpen = sim.worms[0];
    const wCover = sim.worms[1];
    const platY = sim.terrain.worldH - 2.6;
    sim.terrain.addGirder(-8, platY - 0.35, 0, 2.2, 0.35);
    sim.terrain.addGirder(8, platY - 0.35, 0, 2.2, 0.35);
    sim.terrain.addGirder(8, platY + 1.85, 0, 2.4, 0.35);
    wOpen.x = -8;
    wOpen.y = platY + 0.05;
    wOpen.vx = 0;
    wOpen.vy = 0;
    wOpen.grounded = true;
    wCover.x = 8;
    wCover.y = platY + 0.05;
    wCover.vx = 0;
    wCover.vy = 0;
    wCover.grounded = true;

    const openHpBefore = wOpen.hp;
    const coverHpBefore = wCover.hp;
    // 推进到第 3 轮触发高空毒雾下压
    while (sim.round < 3 && sim.phase !== 'over') {
      if (sim.phase === 'turn') {
        const it = emptyIntent();
        it.endTurn = true;
        sim.step(1 / 60, it);
      } else {
        sim.step(1 / 20, null);
      }
    }
    // 把毒雾直接压低确保覆盖两只测试鸭所在高度，再过一轮结算毒雾伤害
    sim.ceilingHazardY = sim.terrain.worldH - 4.0;
    const nextRound = sim.round + 1;
    let sawToxic = false;
    while (sim.round < nextRound && sim.phase !== 'over') {
      if (sim.phase === 'turn') {
        const it = emptyIntent();
        it.endTurn = true;
        const evs = sim.step(1 / 60, it);
        if (evs.some(e => e.type === 'toxic')) sawToxic = true;
      } else {
        const evs = sim.step(1 / 20, null);
        if (evs.some(e => e.type === 'toxic')) sawToxic = true;
      }
    }
    expect(sawToxic).toBe(true);
    expect(wOpen.hp).toBeLessThan(openHpBefore);
    expect(wCover.hp).toBe(coverHpBefore);
  });

  it('activates all 6 island gadgets cleanly (including sea freeze SDF & thaw, free activation without consuming fire)', () => {
    const sim = new Sim(303, 'hotseat', {
      mapId: 'glacier_peaks',
      scavengeMode: true,
      squadSize: 2,
      gadgetCount: 3,
      enableTopHazard: true,
    });
    const aw = sim.activeWorm!;

    // 1) 测试极寒冰封泵（靠近免费启动，不占开火权，写 SDF 冰层并可 2 轮后解冻）
    sim.gadgets = [
      {
        id: 1,
        kind: 'freeze_sea',
        x: aw.x,
        y: aw.y,
        cooldown: 0,
        activeRounds: 0,
        usesLeft: 2,
        lastTeam: -1,
      },
    ];
    const itFreeze = emptyIntent();
    itFreeze.activateGadget = true;
    const evFreeze = sim.step(1 / 60, itFreeze);
    expect(evFreeze.some(e => e.type === 'seaFreeze')).toBe(true);
    expect(sim.terrain.iceFrozen).toBe(true);
    expect(sim.iceRoundsLeft).toBe(GADGET_SPECS.freeze_sea.durationRounds);
    expect(sim.phase).toBe('turn'); // 免费启动不消耗开火权！
    expect(sim.terrain.isIceAt(0, sim.waterY + 0.1)).toBe(true);

    // 2) 测试毒雾增压阀立刻下压毒雾 4m
    const beforeCeil = sim.ceilingHazardY;
    sim.gadgets = [
      {
        id: 2,
        kind: 'toxic_valve',
        x: aw.x,
        y: aw.y,
        cooldown: 0,
        activeRounds: 0,
        usesLeft: 2,
        lastTeam: -1,
      },
    ];
    const evToxic = sim.step(1 / 60, { ...emptyIntent(), activateGadget: true });
    expect(evToxic.some(e => e.type === 'gadget' && e.kind === 'toxic_valve')).toBe(true);
    expect(sim.ceilingHazardY).toBeLessThan(beforeCeil);

    // 3) 测试陨石祭坛 + 狂风失重塔 + 地热喷泉 + 疯狂空袭雷达
    const origX = aw.x;
    const origY = aw.y;
    for (const kind of ['meteor_altar', 'airstrike_radar', 'geyser', 'storm_tower'] as const) {
      sim.projs = [];
      aw.x = origX;
      aw.y = origY;
      aw.vx = 0;
      aw.vy = 0;
      sim.gadgets = [
        {
          id: 10,
          kind,
          x: origX,
          y: origY,
          cooldown: 0,
          activeRounds: 0,
          usesLeft: 2,
          lastTeam: -1,
        },
      ];
      const evs = sim.step(1 / 60, { ...emptyIntent(), activateGadget: true });
      expect(evs.some(e => e.type === 'gadget' && e.kind === kind)).toBe(true);
      if (kind === 'storm_tower') expect(sim.stormRoundsLeft).toBeGreaterThan(0);
    }

    // 4) 验证海面冰封 2 轮后自动解冻（清空上一步测试残留弹体加速轮转）
    sim.projs = [];
    sim.meteorRoundsLeft = 0;
    sim.radarRoundsLeft = 0;
    let sawThaw = false;
    for (let safety = 0; safety < 600 && sim.iceRoundsLeft > 0; safety++) {
      if (sim.phase === 'turn') {
        const evs = sim.step(1 / 60, { ...emptyIntent(), endTurn: true });
        if (evs.some(e => e.type === 'seaThaw')) sawThaw = true;
      } else {
        const evs = sim.step(1 / 20, null);
        if (evs.some(e => e.type === 'seaThaw')) sawThaw = true;
      }
    }
    expect(sawThaw).toBe(true);
    expect(sim.terrain.iceFrozen).toBe(false);
  });

  it('never traps a duck in midair on an active geyser (auto-eject, ceiling escape, air-glide & clean settle)', () => {
    const sim = new Sim(404, 'hotseat', {
      mapId: 'village_arch',
      scavengeMode: true,
      squadSize: 2,
      gadgetCount: 1,
    });
    const aw = sim.activeWorm!;
    // 在开阔高空搭一座平坦钢梁高台并放置地热喷泉（确保上方无地形拱桥阻挡），模拟玩家原地触发喷泉后撒手不碰方向键
    const baseX = 0;
    const baseY = 18.0;
    sim.terrain.addGirder(baseX, baseY - 0.35, 0, 5.5, 0.35);
    aw.x = baseX;
    aw.y = baseY + 0.05;
    aw.vx = 0;
    aw.vy = 0;
    aw.grounded = true;
    sim.gadgets = [
      {
        id: 88,
        kind: 'geyser',
        x: baseX,
        y: baseY,
        cooldown: 0,
        activeRounds: 0,
        usesLeft: 2,
        lastTeam: -1,
      },
    ];

    // 1) 激活地热喷泉后完全不按方向键，必须自动升空、自动水平滑出气柱并安稳落地，绝不无限上下蹦极
    sim.step(1 / 60, { ...emptyIntent(), activateGadget: true });
    let maxY = aw.y;
    let landedAfterLaunch = false;
    for (let i = 0; i < 240; i++) {
      sim.step(1 / 60, emptyIntent());
      if (aw.y > maxY) maxY = aw.y;
      if (maxY > baseY + 2.5 && aw.grounded && Math.abs(aw.x - baseX) > 1.05) {
        landedAfterLaunch = true;
        break;
      }
    }
    expect(maxY).toBeGreaterThan(baseY + 2.5);
    expect(landedAfterLaunch).toBe(true);

    // 2) 头顶 3.2m 处有实心天花板挡头时，喷泉必须自动检测头顶障碍并向侧面滑出，绝不顶头抽搐卡死
    sim.terrain.addGirder(baseX, baseY + 3.2, 0, 2.2, 0.35);
    aw.x = baseX;
    aw.y = baseY + 0.05;
    aw.vx = 0;
    aw.vy = 0;
    aw.grounded = true;
    aw.geyserCdT = 0;
    let escapedRoof = false;
    for (let i = 0; i < 180; i++) {
      sim.step(1 / 60, emptyIntent());
      if (Math.abs(aw.x - baseX) > 1.2 && aw.grounded) {
        escapedRoof = true;
        break;
      }
    }
    expect(escapedRoof).toBe(true);

    // 3) 空中滑翔期间玩家按左键能主动向左操控飞行方向，且结束回合后 settle 迅速完成不卡 11s
    aw.x = baseX;
    aw.y = baseY + 0.05;
    aw.vx = 0;
    aw.vy = 0;
    aw.facing = 1;
    aw.grounded = true;
    aw.geyserCdT = 0;
    for (let i = 0; i < 45; i++) {
      sim.step(1 / 60, { ...emptyIntent(), moveX: -1 });
    }
    expect(aw.x).toBeLessThan(baseX - 0.8);
    sim.step(1 / 60, { ...emptyIntent(), endTurn: true });
    let switchedTurn = false;
    for (let i = 0; i < 240; i++) {
      sim.step(1 / 60, null);
      if (sim.phase === 'turn' && sim.activeId !== aw.id) {
        switchedTurn = true;
        break;
      }
    }
    expect(switchedTurn).toBe(true);
  });
});

describe('Authoritative Server Ranked Queue, Settlement & Leaderboard (worm-32)', () => {
  let srv: QuackServerHandle | null = null;
  const openWs: WebSocket[] = [];

  afterEach(async () => {
    for (const ws of openWs.splice(0)) {
      if (ws.readyState === WebSocket.OPEN) ws.close();
    }
    if (srv) {
      await srv.close();
      srv = null;
    }
  });

  async function spawnPlayer(port: number, nick: string, loadout: [any, any] = ['bazooka', 'rope']) {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    openWs.push(ws);
    const inbox: ServerMsg[] = [];
    const waiters: Array<() => void> = [];
    ws.on('message', raw => {
      inbox.push(JSON.parse(raw.toString('utf8')) as ServerMsg);
      for (const w of waiters.splice(0)) w();
    });
    await new Promise<void>((res, rej) => {
      ws.once('open', () => res());
      ws.once('error', rej);
    });
    const send = (m: ClientMsg) => ws.send(JSON.stringify(m));
    const waitFor = async <T extends ServerMsg['t']>(
      t: T,
      timeoutMs = 5000,
    ): Promise<Extract<ServerMsg, { t: T }>> => {
      const deadline = Date.now() + timeoutMs;
      let idx = 0;
      while (Date.now() < deadline) {
        while (idx < inbox.length) {
          const m = inbox[idx++];
          if (m.t === t) return m as Extract<ServerMsg, { t: T }>;
        }
        await new Promise<void>(r => {
          const tm = setTimeout(r, 20);
          waiters.push(() => {
            clearTimeout(tm);
            r();
          });
        });
      }
      throw new Error(`Timeout waiting for ${t} (${nick})`);
    };
    const save = defaultSave();
    send({
      t: 'hello',
      ver: PROTOCOL_VER,
      nick,
      captainId: 'snowball',
      trophies: 100,
      rp: 350,
      loadout,
      squadFair: buildFairSquadDeployList(save, 4, 5),
      squadRaw: buildSquadDeployList(save, 4),
    });
    const welcome = await waitFor('welcome');
    return { ws, send, waitFor, welcome };
  }

  it('matches two players in ranked queue, settles authoritative RP & serves sorted leaderboard', async () => {
    srv = await startQuackServer({ port: 0, botFallbackMs: 60_000, storePath: null });
    const p1 = await spawnPlayer(srv.port, '王牌肥鸭', ['shotgun', 'jetpack']);
    const p2 = await spawnPlayer(srv.port, '霸王呆鹅', ['grenade', 'girder']);

    p1.send({ t: 'queue_join', queueMode: 'ranked' });
    p2.send({ t: 'queue_join', queueMode: 'ranked' });

    const m1 = await p1.waitFor('match_start');
    const m2 = await p2.waitFor('match_start');
    expect(m1.match.queueMode).toBe('ranked');
    expect(m1.match.scavengeMode).toBe(true);
    expect(m1.match.squadSize).toBe(2);
    expect(m1.match.suddenRound).toBe(2);
    expect(m1.match.enableTopHazard).toBe(true);
    expect(m1.match.gadgetCount).toBeGreaterThanOrEqual(2);
    expect(m1.match.myTeam + m2.match.myTeam).toBe(1);

    // 2P 认输触发权威排位结算
    p2.send({ t: 'match_surrender' });
    const over1 = await p1.waitFor('match_over');
    const over2 = await p2.waitFor('match_over');
    expect(over1.rankedSettle).toBeTruthy();
    expect(over2.rankedSettle).toBeTruthy();
    expect(over1.rankedSettle!.rpDelta).toBeGreaterThan(0);

    // 查询排行榜验证胜方排在首位且 HTTP /api/leaderboard 正常返回
    p1.send({ t: 'get_leaderboard' });
    const lb = await p1.waitFor('leaderboard');
    expect(lb.entries.length).toBeGreaterThanOrEqual(2);
    expect(lb.entries[0].nick).toBe('王牌肥鸭');
    expect(lb.entries[0].rp).toBe(over1.rankedSettle!.rpAfter);

    const res = await fetch(`http://127.0.0.1:${srv.port}/api/leaderboard`);
    expect(res.status).toBe(200);
    const json = (await res.json()) as { ok: boolean; entries: unknown[] };
    expect(json.ok).toBe(true);
    expect(json.entries.length).toBeGreaterThanOrEqual(2);
  });

  it('matches players in daily rotate queue without altering ranked RP', async () => {
    srv = await startQuackServer({ port: 0, botFallbackMs: 60_000, storePath: null });
    const p1 = await spawnPlayer(srv.port, '娱乐鸭A');
    const p2 = await spawnPlayer(srv.port, '娱乐鹅B');

    p1.send({ t: 'queue_join', queueMode: 'rotate' });
    p2.send({ t: 'queue_join', queueMode: 'rotate' });

    const m1 = await p1.waitFor('match_start');
    expect(m1.match.queueMode).toBe('rotate');
    expect(m1.match.rotationId).toBe(getDailyRotationRule(todayDayKey()).id);

    p2.send({ t: 'match_surrender' });
    const over1 = await p1.waitFor('match_over');
    expect(over1.rankedSettle).toBeUndefined();
  });
});
