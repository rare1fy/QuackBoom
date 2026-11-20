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
import { Terrain } from '../src/core/worm/terrain';

/** 严格扫描 160×80 地形网格：确保 2×2 宏块对齐、无孤立单格碎点、无 1 格斜线阶梯、无棋盘格尖角 */
function assertBlockyTerrainRules(t: Terrain) {
  let badMacro = 0;
  for (let gy = 0; gy < GH; gy += 2) {
    for (let gx = 0; gx < GW; gx += 2) {
      const m00 = t.at(gx, gy);
      if (
        t.at(gx + 1, gy) !== m00 ||
        t.at(gx, gy + 1) !== m00 ||
        t.at(gx + 1, gy + 1) !== m00
      ) {
        badMacro++;
      }
    }
  }
  expect(badMacro).toBe(0);

  let diagPinches = 0;
  for (let gy = 0; gy < GH - 1; gy++) {
    for (let gx = 0; gx < GW - 1; gx++) {
      const a = t.at(gx, gy) > 0;
      const b = t.at(gx + 1, gy) > 0;
      const c = t.at(gx, gy + 1) > 0;
      const d = t.at(gx + 1, gy + 1) > 0;
      if ((a && d && !b && !c) || (!a && !d && b && c)) {
        diagPinches++;
      }
    }
  }
  expect(diagPinches).toBe(0);

  let singleCellSpikes = 0;
  for (let gy = 0; gy < GH; gy++) {
    for (let gx = 0; gx < GW; gx++) {
      if (t.at(gx, gy) === 0) continue;
      const hasHoriz = t.at(gx - 1, gy) > 0 || t.at(gx + 1, gy) > 0;
      const hasVert = t.at(gx, gy - 1) > 0 || t.at(gx, gy + 1) > 0;
      if (!hasHoriz || !hasVert) singleCellSpikes++;
    }
  }
  expect(singleCellSpikes).toBe(0);

  // 4. 宏块级（80×40）严查：0 处 1×1 宏块 45° 斜线阶梯齿、0 处三面悬空单宏块薄刺
  const MW = GW >> 1;
  const MH = GH >> 1;
  const mSolid = (mx: number, my: number) =>
    mx >= 0 && mx < MW && my >= 0 && my < MH && t.at(mx * 2, my * 2) > 0;

  let macroStairTeeth = 0;
  let macroThinSpikes = 0;
  for (let my = 1; my < MH; my++) {
    for (let mx = 0; mx < MW; mx++) {
      if (!mSolid(mx, my)) continue;
      const deg =
        (mSolid(mx - 1, my) ? 1 : 0) +
        (mSolid(mx + 1, my) ? 1 : 0) +
        (mSolid(mx, my - 1) ? 1 : 0) +
        (mSolid(mx, my + 1) ? 1 : 0);
      if (deg <= 1) macroThinSpikes++;

      for (const sx of [-1, 1] as const) {
        for (const sy of [-1, 1] as const) {
          if (
            !mSolid(mx + sx, my) &&
            !mSolid(mx, my + sy) &&
            mSolid(mx - sx, my) &&
            mSolid(mx, my - sy) &&
            mSolid(mx - sx, my + sy) &&
            mSolid(mx + sx, my - sy)
          ) {
            macroStairTeeth++;
          }
        }
      }
    }
  }
  expect(macroThinSpikes).toBe(0);
  expect(macroStairTeeth).toBe(0);

  // 5. 顶面轮廓线严查：绝不允许连续两步 ±1 宏块的 45° 斜坡阶梯
  const topM = new Int32Array(MW).fill(-1);
  for (let mx = 0; mx < MW; mx++) {
    for (let my = MH - 1; my >= 0; my--) {
      if (mSolid(mx, my)) {
        topM[mx] = my;
        break;
      }
    }
  }
  let skylineStairs = 0;
  for (let mx = 1; mx < MW - 1; mx++) {
    if (topM[mx - 1] < 0 || topM[mx] < 0 || topM[mx + 1] < 0) continue;
    const d1 = topM[mx] - topM[mx - 1];
    const d2 = topM[mx + 1] - topM[mx];
    if ((d1 === 1 && d2 === 1) || (d1 === -1 && d2 === -1)) {
      skylineStairs++;
    }
  }
  expect(skylineStairs).toBe(0);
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

  it('① 三种地貌与三种群岛原型生成及连环爆炸挖坑：严守 2×2 正交大块体，无 1 格斜线阶梯或碎点', () => {
    const seenBiomes = new Set<string>();
    const seenArchetypes = new Set<number>();

    for (let seed = 0; seed < 9; seed++) {
      const t = new Terrain(seed);
      seenBiomes.add(t.biome);
      seenArchetypes.add(t.archetype);

      // 初始地形检查：2×2 对齐、无碎点、无斜线阶梯
      assertBlockyTerrainRules(t);

      // 检查初始表层厚盖板（mat === 1）：至少 2 格厚、6 格以上宽
      for (let gy = 0; gy < GH; gy++) {
        let gx = 0;
        while (gx < GW) {
          if (t.at(gx, gy) !== 1) {
            gx++;
            continue;
          }
          let end = gx;
          while (end + 1 < GW && t.at(end + 1, gy) === 1) end++;
          const width = end - gx + 1;
          expect(width).toBeGreaterThanOrEqual(6);
          const hasThick = t.at(gx, gy - 1) === 1 || t.at(gx, gy + 1) === 1;
          expect(hasThick).toBe(true);
          gx = end + 1;
        }
      }

      // 连续用不同半径在岛体上挖坑，验证弹坑依然严格正交无 1 格阶梯，且清理 <=3 宏块悬空碎渣
      for (const bx of [-16, -6, 0, 8, 17]) {
        const sy = t.surfaceY(bx);
        if (sy > 2.5) {
          t.carve(bx, sy - 0.5, 2.45);
          t.carve(bx + 1.2, sy - 1.8, 3.5);
          assertBlockyTerrainRules(t);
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

  it('④ 连续跑完 3 局不同种子完整 bot 对轰（覆盖三类岛型）：均在合理步数内分出胜负且绝不卡死，每次爆炸后地形均 0 斜阶梯', () => {
    for (const seed of [101, 202, 303]) {
      const sim = new Sim(seed, 'bot');
      let lastVer = sim.terrain.version;
      let steps = 0;
      const maxSteps = 45000; // 最多约 25 分钟模拟时长上限
      while (sim.phase !== 'over' && steps < maxSteps) {
        sim.step(1 / 30);
        if (sim.terrain.version !== lastVer) {
          lastVer = sim.terrain.version;
          assertBlockyTerrainRules(sim.terrain);
        }
        steps++;
      }
      expect(sim.phase).toBe('over');
      expect([0, 1, 2]).toContain(sim.winner);
      expect(steps).toBeLessThan(maxSteps);
      assertBlockyTerrainRules(sim.terrain);
    }
  });
});
