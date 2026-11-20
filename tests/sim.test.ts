import { describe, expect, it } from 'vitest';
import {
  BIOME_IDS,
  CELL,
  GH,
  GW,
  HALF_W,
  WEAPON_IDS,
  WEAPONS,
} from '../src/core/worm/data';
import { CALLOUTS, TEAM_NAMES, TITLE, TITLES, WEAPON_TEXT, WORM_NAMES } from '../src/core/worm/names';
import { Sim, emptyIntent } from '../src/core/worm/sim';
import { FNX, FNY, FSTEP, Terrain } from '../src/core/worm/terrain';

/** 检查连续 SDF 地形：无细小悬空孤岛碎屑（<= 48 采样点） */
function assertNoTinyFloatingCrumbs(t: Terrain) {
  const N = FNX * FNY;
  const visited = new Uint8Array(N);
  const queue = new Int32Array(N);

  for (let start = 0; start < N; start++) {
    if (t.sdf[start] <= 0 || visited[start]) continue;
    visited[start] = 1;
    let qHead = 0,
      qTail = 0;
    queue[qTail++] = start;
    let count = 0;
    let grounded = false;

    while (qHead < qTail) {
      const cur = queue[qHead++];
      count++;
      const iy = Math.floor(cur / FNX);
      const ix = cur - iy * FNX;
      if (iy <= 1) grounded = true;

      if (ix > 0 && t.sdf[cur - 1] > 0 && !visited[cur - 1]) {
        visited[cur - 1] = 1;
        queue[qTail++] = cur - 1;
      }
      if (ix + 1 < FNX && t.sdf[cur + 1] > 0 && !visited[cur + 1]) {
        visited[cur + 1] = 1;
        queue[qTail++] = cur + 1;
      }
      if (iy > 0 && t.sdf[cur - FNX] > 0 && !visited[cur - FNX]) {
        visited[cur - FNX] = 1;
        queue[qTail++] = cur - FNX;
      }
      if (iy + 1 < FNY && t.sdf[cur + FNX] > 0 && !visited[cur + FNX]) {
        visited[cur + FNX] = 1;
        queue[qTail++] = cur + FNX;
      }
    }

    if (!grounded) {
      expect(count).toBeGreaterThan(48);
    }
  }
}

describe('轰虫战纪 Core 核心规则与物理单测', () => {
  it('命名文案与常量表完整对齐契约', () => {
    expect(TITLE).toBe('轰虫战纪');
    expect(TITLES.length).toBe(5);
    expect(TEAM_NAMES).toEqual(['赤盔队', '苍镜队']);
    expect(WORM_NAMES[0]).toHaveLength(4);
    expect(WORM_NAMES[1]).toHaveLength(4);
    expect(HALF_W).toBe(28);
    for (const id of WEAPON_IDS) {
      expect(WEAPONS[id]).toBeDefined();
      expect(WEAPON_TEXT[id].name.length).toBeGreaterThan(0);
      expect(WEAPON_TEXT[id].desc.length).toBeGreaterThan(0);
    }
    expect(CALLOUTS.homerun).toContain('全垒打');
  });

  it('① 三种地貌与三种群岛原型生成及真实圆弧碗状爆炸挖坑（含烧灼边沿、弧壁法线与碎渣清理）', () => {
    const seenBiomes = new Set<string>();
    const seenArchetypes = new Set<number>();

    for (let seed = 0; seed < 9; seed++) {
      const t = new Terrain(seed);
      seenBiomes.add(t.biome);
      seenArchetypes.add(t.archetype);
      assertNoTinyFloatingCrumbs(t);

      // 挑一处内部实心无空洞的厚实岛体测试圆形爆炸挖坑：验证弹坑呈真圆弧碗形（而非矩形块切口）
      for (let bx = -22; bx <= 22; bx += 2) {
        const sy = t.surfaceY(bx);
        const R = 2.45;
        if (
          sy > 5.0 &&
          t.solidWorld(bx, sy - R - 0.8) &&
          t.solidWorld(bx - R - 0.6, sy - R * 0.6) &&
          t.solidWorld(bx + R + 0.6, sy - R * 0.6)
        ) {
          const cut = t.carve(bx, sy, R);
          expect(cut.chips.length).toBeGreaterThan(0);

          // 圆心正下方 R * 0.82 与 45° 斜向 R * 0.85 处均被炸空，而外接正方形角点 (bx + R*0.86, sy - R*0.86) 保持实心（证明是真圆坑而非方框！）
          expect(t.solidWorld(bx, sy - R * 0.82)).toBe(false);
          expect(t.solidWorld(bx + R * 0.6, sy - R * 0.6)).toBe(false);
          expect(t.solidWorld(bx + R * 0.86, sy - R * 0.86)).toBe(true);

          // 坑底与侧弧壁外法线均指向圆心侧空气
          const nBot = t.normalWorld(bx, sy - R);
          expect(nBot.ny).toBeGreaterThan(0.8);
          const nSide = t.normalWorld(bx + R * 0.707, sy - R * 0.707);
          expect(nSide.nx).toBeLessThan(-0.4);
          expect(nSide.ny).toBeGreaterThan(0.4);

          // 烧灼场已写入坑口周边
          const ix = Math.round((bx + HALF_W) / FSTEP);
          const iy = Math.max(1, Math.round((sy - R - 0.14) / FSTEP));
          expect(t.scorch[iy * FNX + ix]).toBeGreaterThan(0.2);

          t.carve(bx + 1.2, sy - 1.5, 3.2);
          assertNoTinyFloatingCrumbs(t);
          break;
        }
      }
    }

    expect([...seenBiomes].sort()).toEqual([...BIOME_IDS].sort());
    expect(seenArchetypes.size).toBe(3);

    // 验证 y >= 28 视为空中无阻挡
    const t0 = new Terrain(1);
    expect(t0.solidWorld(0, 29.5)).toBe(false);
    expect(t0.solidWorld(0, 42.0)).toBe(false);
  });

  it('② 8 种武器全流程可用（含猎枪二连发、香蕉分裂5颗、棒球棍全垒打、雷管撤离、喷气包不结束回合、空袭）', () => {
    // 1) 迎风火箭筒 bazooka（含高抛 y >= 28 飞出网格顶再受风力重力落回岛面爆炸）
    {
      const sim = new Sim(10, 'hotseat');
      const actor = sim.activeWorm!;
      actor.x = -15;
      actor.y = Math.max(10, sim.terrain.surfaceY(-15));
      actor.facing = 1;
      actor.aim = 1.38; // 高仰角直冲 y > 28 高空
      sim.wind = 0.25;
      expect(sim.previewArc(0.92).length).toBeGreaterThanOrEqual(4);

      const evs = sim.step(1 / 60, {
        ...emptyIntent(),
        fireRelease: true,
        firePower: 0.92,
      });
      expect(evs.some((e) => e.type === 'fire' && e.weapon === 'bazooka')).toBe(true);
      expect(sim.projs.length).toBe(1);
      expect(sim.projs[0].kind).toBe('rocket');

      let maxRocketY = sim.projs[0].y;
      let resolved = false;
      for (let i = 0; i < 600 && sim.projs.length > 0; i++) {
        if (sim.projs[0]) maxRocketY = Math.max(maxRocketY, sim.projs[0].y);
        const stepEvs = sim.step(1 / 60, emptyIntent());
        if (stepEvs.some((e) => e.type === 'boom' || e.type === 'splash')) resolved = true;
      }
      expect(maxRocketY).toBeGreaterThan(28); // 飞越网格顶 y=28 后受重力落回！
      expect(resolved).toBe(true);
    }

    // 2) 跳跳延时雷 grenade（切换 1..5 秒引信 + 弹跳 bounce + 到点爆炸）
    {
      const sim = new Sim(11, 'hotseat');
      sim.step(1 / 60, { ...emptyIntent(), selectWeapon: 'grenade' });
      expect(sim.weapon).toBe('grenade');
      expect(sim.grenadeFuse).toBe(3);
      sim.step(1 / 60, { ...emptyIntent(), cycleOption: true });
      expect(sim.grenadeFuse).toBe(4);
      sim.step(1 / 60, { ...emptyIntent(), cycleOption: true });
      expect(sim.grenadeFuse).toBe(5);
      sim.step(1 / 60, { ...emptyIntent(), cycleOption: true });
      expect(sim.grenadeFuse).toBe(1);

      const actor = sim.activeWorm!;
      actor.aim = 0.25;
      sim.step(1 / 60, { ...emptyIntent(), fireRelease: true, firePower: 0.45 });
      expect(sim.projs[0]?.kind).toBe('grenade');

      let bounced = false;
      let boomed = false;
      for (let i = 0; i < 160; i++) {
        const evs = sim.step(1 / 60, emptyIntent());
        if (evs.some((e) => e.type === 'bounce')) bounced = true;
        if (evs.some((e) => e.type === 'boom')) boomed = true;
      }
      expect(bounced).toBe(true);
      expect(boomed).toBe(true);
    }

    // 3) 散花香蕉弹 banana（触地分裂出 5 颗 miniBanana 连环爆）
    {
      const sim = new Sim(12, 'hotseat');
      sim.step(1 / 60, { ...emptyIntent(), selectWeapon: 'banana' });
      const beforeAmmo = sim.ammoLeft(0, 'banana');
      const actor = sim.activeWorm!;
      actor.aim = -0.5;
      sim.step(1 / 60, { ...emptyIntent(), fireRelease: true, firePower: 0.35 });
      expect(sim.ammoLeft(0, 'banana')).toBe(beforeAmmo - 1);

      let sawMiniBananas = 0;
      let boomCount = 0;
      for (let i = 0; i < 300; i++) {
        const evs = sim.step(1 / 60, emptyIntent());
        const minis = sim.projs.filter((p) => p.kind === 'miniBanana').length;
        if (minis > sawMiniBananas) sawMiniBananas = minis;
        boomCount += evs.filter((e) => e.type === 'boom').length;
      }
      expect(sawMiniBananas).toBe(5);
      expect(boomCount).toBeGreaterThanOrEqual(2);
    }

    // 4) 嗤火大雷管 dynamite（放脚下进 retreat 撤离阶段逃跑，4秒后巨爆）
    {
      const sim = new Sim(13, 'hotseat');
      sim.step(1 / 60, { ...emptyIntent(), selectWeapon: 'dynamite' });
      const actor = sim.activeWorm!;
      const dropX = actor.x;
      const fireEvs = sim.step(1 / 60, { ...emptyIntent(), fireRelease: true, firePower: 1 });
      expect(sim.phase).toBe('retreat');
      expect(sim.projs[0]?.kind).toBe('dynamite');
      expect(fireEvs.some((e) => e.type === 'banner' && e.text === CALLOUTS.retreat)).toBe(true);

      // 撤离期主动移动逃开（固定逃跑方向，遇高阶配合起跳）
      const escapeDir = sim.terrain.solidWorld(dropX - 1.2, actor.y + 0.5) ? 1 : -1;
      for (let i = 0; i < 90; i++) {
        sim.step(1 / 60, {
          ...emptyIntent(),
          moveX: escapeDir,
          jump: i === 5,
        });
      }
      expect(Math.abs(actor.x - dropX)).toBeGreaterThan(0.5);

      let boomed = false;
      for (let i = 0; i < 240; i++) {
        const evs = sim.step(1 / 60, emptyIntent());
        if (evs.some((e) => e.type === 'boom' && e.radius >= 3.4)) boomed = true;
      }
      expect(boomed).toBe(true);
    }

    // 5) 双响破墙铳 shotgun（第一枪打完 shotsLeft=1 仍留在 turn，可移动后再开第二枪）
    {
      const sim = new Sim(14, 'hotseat');
      sim.step(1 / 60, { ...emptyIntent(), selectWeapon: 'shotgun' });
      const actor = sim.activeWorm!;
      if (sim.terrain.raycast(actor.x, actor.y + 0.55, actor.facing, 0, 4.2).hit) {
        actor.facing = (actor.facing === 1 ? -1 : 1) as 1 | -1;
      }
      const target = sim.worms.find((w) => w.team === 1)!;
      target.x = actor.x + actor.facing * 3.6;
      target.y = actor.y;
      actor.aim = 0;

      const ev1 = sim.step(1 / 60, { ...emptyIntent(), fireRelease: true, firePower: 1 });
      expect(ev1.some((e) => e.type === 'shot')).toBe(true);
      expect(sim.shotsLeft).toBe(1);
      expect(sim.phase).toBe('turn'); // 仍留在当前回合！
      expect(target.hp).toBeLessThan(100);

      // 走两步再开第二枪
      const xBefore = actor.x;
      for (let i = 0; i < 15; i++) {
        sim.step(1 / 60, { ...emptyIntent(), moveX: actor.facing });
      }
      expect(actor.x).not.toBe(xBefore);

      const ev2 = sim.step(1 / 60, { ...emptyIntent(), fireRelease: true, firePower: 1 });
      expect(ev2.some((e) => e.type === 'shot')).toBe(true);
      expect(sim.shotsLeft).toBe(0);
      expect(sim.phase).toBe('retreat');
    }

    // 6) 送海全垒棒 bat（贴脸 1.95m 内挥棒，22 m/s 抽飞并触发 homerun: true）
    {
      const sim = new Sim(15, 'hotseat');
      sim.step(1 / 60, { ...emptyIntent(), selectWeapon: 'bat' });
      const actor = sim.activeWorm!;
      const victim = sim.worms.find((w) => w.team === 1)!;
      victim.x = actor.x + actor.facing * 1.2;
      victim.y = actor.y;
      actor.aim = 0.5;

      const evs = sim.step(1 / 60, { ...emptyIntent(), fireRelease: true, firePower: 1 });
      const batEv = evs.find((e) => e.type === 'bat');
      expect(batEv).toBeDefined();
      if (batEv && batEv.type === 'bat') {
        expect(batEv.homerun).toBe(true);
      }
      expect(victim.hp).toBe(70);
      expect(Math.hypot(victim.vx, victim.vy)).toBeGreaterThan(18);
    }

    // 7) 呼啸空投雨 airstrike（从高空 y >= 30 斜投 4 枚 missile）
    {
      const sim = new Sim(16, 'hotseat');
      const target = sim.worms.find((w) => w.team === 1)!;
      sim.step(1 / 60, { ...emptyIntent(), selectWeapon: 'airstrike' });
      sim.step(1 / 60, { ...emptyIntent(), cycleOption: true, targetX: target.x });
      expect(sim.strikeDir).toBe(-1);
      expect(sim.targetX).toBeCloseTo(target.x, 3);

      sim.step(1 / 60, { ...emptyIntent(), fireRelease: true, firePower: 1 });
      const missiles = sim.projs.filter((p) => p.kind === 'missile');
      expect(missiles).toHaveLength(4);
      for (const m of missiles) {
        expect(m.y).toBeGreaterThanOrEqual(29.5);
      }

      let booms = 0;
      for (let i = 0; i < 240; i++) {
        const evs = sim.step(1 / 60, emptyIntent());
        booms += evs.filter((e) => e.type === 'boom' || e.type === 'splash').length;
      }
      expect(booms).toBeGreaterThanOrEqual(4);
    }

    // 8) 喷火小背囊 jetpack（开启后 fuel=100 喷气升空平移，不结束回合，可换球棒继续攻击！）
    {
      const sim = new Sim(17, 'hotseat');
      const actor = sim.activeWorm!;
      const startY = actor.y;
      const startX = actor.x;

      sim.step(1 / 60, { ...emptyIntent(), selectWeapon: 'jetpack' });
      sim.step(1 / 60, { ...emptyIntent(), toggleJet: true });
      expect(actor.jetpack).toBe(true);
      expect(actor.fuel).toBeGreaterThan(95);
      expect(sim.phase).toBe('turn');

      for (let i = 0; i < 45; i++) {
        sim.step(1 / 60, { ...emptyIntent(), moveX: 1, aimY: 1 });
      }
      expect(actor.y).toBeGreaterThan(startY + 1.5);
      expect(actor.x).toBeGreaterThan(startX + 1.0);
      expect(actor.fuel).toBeLessThan(100);
      expect(sim.phase).toBe('turn'); // 飞行绝不结束回合！

      // 切换成棒球棍自动关掉喷气包并完成攻击
      sim.step(1 / 60, { ...emptyIntent(), selectWeapon: 'bat' });
      expect(actor.jetpack).toBe(false);
      expect(sim.weapon).toBe('bat');
      expect(sim.phase).toBe('turn');
      sim.step(1 / 60, { ...emptyIntent(), fireRelease: true, firePower: 1 });
      expect(sim.phase).toBe('retreat');
    }

    // 额外验证补给箱、涨水与补满弹药接口
    {
      const sim = new Sim(18, 'hotseat');
      sim.ammo[0].dynamite = 0;
      sim.refillAllAmmo();
      expect(sim.ammoLeft(0, 'dynamite')).toBeGreaterThanOrEqual(3);
      expect(sim.ammoLeft(0, 'bazooka')).toBe(-1);

      const crate = sim.spawnSupplyCrate();
      expect(crate).not.toBeNull();
      sim.triggerWaterRise();
      expect(sim.waterTargetY).toBeGreaterThan(2.1);
    }
  });

  it('③ 同种子两局 bot 自动对轰：地形、弹坑与全员结算数据 100% 确定性一致', () => {
    const runMatch = (seed: number) => {
      const sim = new Sim(seed, 'bot');
      let steps = 0;
      while (sim.phase !== 'over' && steps < 36000) {
        sim.step(1 / 30);
        steps++;
      }
      return { sim, steps };
    };

    const a = runMatch(2026);
    const b = runMatch(2026);

    expect(a.sim.phase).toBe('over');
    expect(b.sim.phase).toBe('over');
    expect(a.steps).toBe(b.steps);
    expect(a.sim.winner).toBe(b.sim.winner);
    expect(a.sim.totalTurns).toBe(b.sim.totalTurns);
    expect(a.sim.round).toBe(b.sim.round);
    expect(a.sim.waterY).toBe(b.sim.waterY);
    expect(Array.from(a.sim.terrain.cells)).toEqual(Array.from(b.sim.terrain.cells));
    expect(
      a.sim.worms.map((w) => ({
        id: w.id,
        x: w.x,
        y: w.y,
        hp: w.hp,
        alive: w.alive,
        drowned: w.drowned,
        kills: w.kills,
        damageDealt: w.damageDealt,
      }))
    ).toEqual(
      b.sim.worms.map((w) => ({
        id: w.id,
        x: w.x,
        y: w.y,
        hp: w.hp,
        alive: w.alive,
        drowned: w.drowned,
        kills: w.kills,
        damageDealt: w.damageDealt,
      }))
    );
  });

  it('④ 连续跑完 3 局不同种子完整 bot 对轰（覆盖三类岛型）：均在合理步数内分出胜负且绝不卡死，每次爆炸后无细碎悬空残渣', () => {
    for (const seed of [101, 202, 303]) {
      const sim = new Sim(seed, 'bot');
      let lastVer = sim.terrain.version;
      let steps = 0;
      const maxSteps = 45000;
      while (sim.phase !== 'over' && steps < maxSteps) {
        sim.step(1 / 30);
        if (sim.terrain.version !== lastVer) {
          lastVer = sim.terrain.version;
          assertNoTinyFloatingCrumbs(sim.terrain);
        }
        steps++;
      }
      expect(sim.phase).toBe('over');
      expect([0, 1, 2]).toContain(sim.winner);
      expect(steps).toBeLessThan(maxSteps);
      assertNoTinyFloatingCrumbs(sim.terrain);
    }
  });
});
