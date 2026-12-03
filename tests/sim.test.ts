import { describe, expect, it } from 'vitest';
import {
  BOSS_STAGE_IDS,
  CAMPAIGN_STAGES,
  CHEST_COIN_COST,
  HERO_IDS,
  PASS_TIERS,
  PASS_TOKENS_PER_TIER,
  buildSquadDeployList,
  claimNextPassTier,
  computeHeroStats,
  defaultSave,
  getStageSpec,
  playerAtkMultiplier,
  playerDuckMaxHp,
  rollAndApplySupplyChest,
  rollSupplyChestPlan,
  upgradeCost,
} from '../src/core/worm/campaign';
import {
  EMOTE_IDS,
  GRAVE_IDS,
  STARR_TIERS,
  STARR_TIER_ORDER,
} from '../src/core/worm/cosmetics';
import {
  BIOME_IDS,
  CARD_COSTS,
  HALF_W,
  MAX_CARD_MANA,
  MOVE_STYLES,
  MUTATOR_IDS,
  PLAY_RULES,
  SPECIES_IDS,
  WEAPON_IDS,
  WEAPONS,
} from '../src/core/worm/data';
import {
  CALLOUTS,
  MOVE_TEXT,
  MUTATOR_TEXT,
  RULE_TEXT,
  SPECIES_ROSTER,
  SPECIES_TEXT,
  TEAM_NAMES,
  TITLE,
  TITLES,
  WEAPON_TEXT,
  WORM_NAMES,
} from '../src/core/worm/names';
import { MAP_IDS, getMapDims, getMapSpec } from '../src/core/worm/maps';
import { Sim, emptyIntent } from '../src/core/worm/sim';
import { Terrain } from '../src/core/worm/terrain';

/** 检查连续 SDF 地形：无细小悬空孤岛碎屑（<= 48 采样点，自适应任意尺寸地图） */
function assertNoTinyFloatingCrumbs(t: Terrain) {
  const { fnx, fny } = t;
  const N = fnx * fny;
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
      const iy = Math.floor(cur / fnx);
      const ix = cur - iy * fnx;
      if (iy <= 1) grounded = true;

      if (ix > 0 && t.sdf[cur - 1] > 0 && !visited[cur - 1]) {
        visited[cur - 1] = 1;
        queue[qTail++] = cur - 1;
      }
      if (ix + 1 < fnx && t.sdf[cur + 1] > 0 && !visited[cur + 1]) {
        visited[cur + 1] = 1;
        queue[qTail++] = cur + 1;
      }
      if (iy > 0 && t.sdf[cur - fnx] > 0 && !visited[cur - fnx]) {
        visited[cur - fnx] = 1;
        queue[qTail++] = cur - fnx;
      }
      if (iy + 1 < fny && t.sdf[cur + fnx] > 0 && !visited[cur + fnx]) {
        visited[cur + fnx] = 1;
        queue[qTail++] = cur + fnx;
      }
    }

    if (!grounded) {
      expect(count).toBeGreaterThan(48);
    }
  }
}

describe('嘎嘎乱炸 Core 核心规则与物理单测', () => {
  it('命名文案与常量表完整对齐契约', () => {
    expect(TITLE).toBe('嘎嘎乱炸');
    expect(TITLES.length).toBe(5);
    expect(TEAM_NAMES).toEqual(['战术肥鸭帮', '村霸大鹅帮']);
    expect(WORM_NAMES[0]).toHaveLength(4);
    expect(WORM_NAMES[1]).toHaveLength(4);
    expect(SPECIES_IDS).toEqual(['duck', 'goose']);
    expect(MOVE_STYLES).toEqual(['tap', 'walk', 'sling']);
    expect(PLAY_RULES).toEqual(['classic', 'smash', 'wego', 'cards']);
    expect(MUTATOR_IDS).toHaveLength(10);
    for (const m of MUTATOR_IDS) {
      expect(MUTATOR_TEXT[m].name.length).toBeGreaterThan(0);
      expect(MUTATOR_TEXT[m].desc.length).toBeGreaterThan(0);
    }
    for (const sp of SPECIES_IDS) {
      expect(SPECIES_ROSTER[sp][0]).toHaveLength(4);
      expect(SPECIES_ROSTER[sp][1]).toHaveLength(4);
      expect(SPECIES_TEXT[sp].name.length).toBeGreaterThan(0);
    }
    for (const mv of MOVE_STYLES) {
      expect(MOVE_TEXT[mv].name.length).toBeGreaterThan(0);
    }
    for (const pr of PLAY_RULES) {
      expect(RULE_TEXT[pr].name.length).toBeGreaterThan(0);
    }
    expect(HALF_W).toBe(28);
    for (const id of WEAPON_IDS) {
      expect(WEAPONS[id]).toBeDefined();
      expect(WEAPON_TEXT[id].name.length).toBeGreaterThan(0);
      expect(WEAPON_TEXT[id].desc.length).toBeGreaterThan(0);
    }
    expect(CALLOUTS.homerun).toContain('全垒打');
  });

  it('① 6 大主题 × 5 档尺寸 × 12 张多策略地图生成、确定性微变体、安全出生点与真实圆弧碗状爆炸挖坑', () => {
    expect(BIOME_IDS).toHaveLength(6);
    expect(MAP_IDS.length).toBeGreaterThanOrEqual(12);

    const seenBiomes = new Set<string>();
    const seenSizes = new Set<string>();
    let carvedChecked = 0;

    for (const mapId of MAP_IDS) {
      const spec = getMapSpec(mapId);
      const dims = getMapDims(mapId);
      const t = new Terrain(101, { mapId, microVariant: false });
      expect(t.mapId).toBe(mapId);
      expect(t.biome).toBe(spec.biome);
      expect(t.sizeClass).toBe(spec.sizeClass);
      expect(t.worldW).toBeCloseTo(dims.worldW, 4);
      expect(t.worldH).toBeCloseTo(dims.worldH, 4);
      seenBiomes.add(t.biome);
      seenSizes.add(t.sizeClass);
      assertNoTinyFloatingCrumbs(t);

      // 验证全部 12 张图均能安全出生 4v4 小队且 0 人落水
      const simMap = new Sim(202, 'hotseat', { mapId, microVariant: false });
      expect(simMap.worms.filter(w => w.team === 0 && w.alive && !w.drowned)).toHaveLength(4);
      expect(simMap.worms.filter(w => w.team === 1 && w.alive && !w.drowned)).toHaveLength(4);

      // 挑一处内部实心厚实岛体测试圆形爆炸挖坑：验证真圆弧碗形、法线朝向与烧灼场写入
      const scanMax = Math.floor(t.halfW - 4);
      for (let bx = -scanMax; bx <= scanMax; bx += 2) {
        const sy = t.surfaceY(bx);
        const R = 2.45;
        if (
          sy > 5.2 &&
          t.solidWorld(bx, sy - R - 0.8) &&
          t.solidWorld(bx - R - 0.6, sy - R * 0.6) &&
          t.solidWorld(bx + R + 0.6, sy - R * 0.6) &&
          t.solidWorld(bx + R * 0.86, sy - R * 0.86)
        ) {
          const cut = t.carve(bx, sy, R);
          expect(cut.chips.length).toBeGreaterThan(0);

          expect(t.solidWorld(bx, sy - R * 0.82)).toBe(false);
          expect(t.solidWorld(bx + R * 0.6, sy - R * 0.6)).toBe(false);
          expect(t.solidWorld(bx + R * 0.86, sy - R * 0.86)).toBe(true);

          const nBot = t.normalWorld(bx, sy - R);
          expect(nBot.ny).toBeGreaterThan(0.8);
          const nSide = t.normalWorld(bx + R * 0.707, sy - R * 0.707);
          expect(nSide.nx).toBeLessThan(-0.4);
          expect(nSide.ny).toBeGreaterThan(0.4);

          const ix = Math.round((bx + t.halfW) / t.fstep);
          const iy = Math.max(1, Math.round((sy - R - 0.14) / t.fstep));
          expect(t.scorch[iy * t.fnx + ix]).toBeGreaterThan(0.2);

          t.carve(bx + 1.2, sy - 1.5, 3.2);
          assertNoTinyFloatingCrumbs(t);
          carvedChecked++;
          break;
        }
      }
    }

    expect([...seenBiomes].sort()).toEqual([...BIOME_IDS].sort());
    expect(seenSizes.size).toBe(5);
    expect(carvedChecked).toBeGreaterThanOrEqual(10);

    // 验证联机/乱斗确定性微变体（同种子严格一致、不同种子含镜像/波纹微变体且无浮渣）
    const mvA1 = new Terrain(777, { mapId: 'iron_battleship', microVariant: true });
    const mvA2 = new Terrain(777, { mapId: 'iron_battleship', microVariant: true });
    expect(mvA1.sdf).toEqual(mvA2.sdf);
    assertNoTinyFloatingCrumbs(mvA1);

    // 验证高空（超过当前地图 worldH）均视为空中无阻挡
    const t0 = new Terrain(1, { mapId: 'village_arch', microVariant: false });
    expect(t0.solidWorld(0, t0.worldH + 1.5)).toBe(false);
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

  it('⑤ 鹅鸭双阵营切换、全岛不限距防坠崖点地走位与三种经典规则（外焦里嫩/同频对轰/火药抽牌）完整可用', () => {
    // 1) 战术肥鸭帮 vs 村霸大鹅帮实时切换
    {
      const sim = new Sim(40, 'hotseat', {
        species: 'duck',
        moveStyle: 'tap',
        playRule: 'smash',
      });
      expect(sim.worms[0].bird).toBe('duck');
      expect(sim.worms[4].bird).toBe('goose');
      expect(sim.worms[0].name).toBe(SPECIES_ROSTER.duck[0][0]);
      sim.setSpecies('goose');
      expect(sim.worms[0].bird).toBe('goose');
      expect(sim.worms[4].bird).toBe('duck');
      expect(sim.worms[0].name).toBe(SPECIES_ROSTER.goose[0][0]);
    }

    // 2) 全岛不限距点地走位（tap，含深海断崖自动刹停保护）与愤怒小鸟式全向拉弓直瞄（slingAim）
    {
      const sim = new Sim(41, 'hotseat', { moveStyle: 'tap', playRule: 'classic' });
      const actor = sim.activeWorm!;
      // 点击海界最远端，验证角色全岛长距奔跑且在深水断崖边缘稳稳刹停绝不落海！
      sim.step(1 / 60, { ...emptyIntent(), tapMoveX: HALF_W - 1.2 });
      for (let i = 0; i < 240; i++) {
        sim.step(1 / 60, emptyIntent());
      }
      expect(actor.alive).toBe(true);
      expect(actor.drowned).toBe(false);

      // 小鸟式拉弓反向自动掉头并发射
      const pullFacing: 1 | -1 = actor.facing === 1 ? -1 : 1;
      sim.step(1 / 60, {
        ...emptyIntent(),
        charging: true,
        slingAim: { facing: pullFacing, aim: 0.62, power: 0.75 },
      });
      expect(actor.facing).toBe(pullFacing);
      expect(actor.aim).toBeCloseTo(0.62, 3);
      expect(sim.charge).toBeCloseTo(0.75, 3);
      sim.step(1 / 60, {
        ...emptyIntent(),
        fireRelease: true,
        firePower: 0.75,
        slingAim: { facing: pullFacing, aim: 0.62, power: 0.75 },
      });
      expect(sim.projs.length).toBe(1);
    }

    // 3) 拉弓弹射（sling）：首拉将自身弹飞且落地免摔伤、不结束回合，随后自动切回武器开火
    {
      const sim = new Sim(42, 'hotseat', { moveStyle: 'sling', playRule: 'classic' });
      const actor = sim.activeWorm!;
      expect(sim.slingLeapArmed).toBe(true);
      expect(sim.slingLeapsLeft).toBe(1);
      const hpBefore = actor.hp;
      const evs = sim.step(1 / 60, {
        ...emptyIntent(),
        fireRelease: true,
        firePower: 0.9,
        slingAim: { facing: actor.facing, aim: 1.05, power: 0.9 },
      });
      expect(evs.some((e) => e.type === 'banner' && e.text === CALLOUTS.leap)).toBe(true);
      expect(actor.leapFlight).toBe(true);
      expect(sim.slingLeapArmed).toBe(false);
      expect(sim.slingLeapsLeft).toBe(0);
      expect(sim.phase).toBe('turn');
      expect(actor.hp).toBe(hpBefore);
    }

    // 4) 击飞乱斗（smash）：连续轰炸陆地不死、百分比飙升、击飞冲量成倍放大
    {
      const sim = new Sim(43, 'hotseat', { playRule: 'smash' });
      const actor = sim.activeWorm!;
      const victim = sim.worms.find((w) => w.team === 1)!;
      victim.x = actor.x + actor.facing * 1.1;
      victim.y = actor.y;
      sim.step(1 / 60, { ...emptyIntent(), selectWeapon: 'bat' });
      // 先手动给高百分比验证陆上不死与超高击飞
      victim.smashPct = 220;
      sim.step(1 / 60, { ...emptyIntent(), fireRelease: true, firePower: 1 });
      expect(victim.alive).toBe(true);
      expect(victim.smashPct).toBeGreaterThan(250);
      expect(Math.hypot(victim.vx, victim.vy)).toBeGreaterThan(60);
    }

    // 5) 双盲齐射（wego）：AI 同帧齐射双弹升空 + 迎头对撞触发空中殉爆！
    {
      const sim = new Sim(44, 'ai', { playRule: 'wego' });
      const actor = sim.activeWorm!;
      const evs = sim.step(1 / 60, {
        ...emptyIntent(),
        fireRelease: true,
        firePower: 0.65,
        slingAim: { facing: actor.facing, aim: 0.55, power: 0.65 },
      });
      const fireEvents = evs.filter((e) => e.type === 'fire');
      expect(fireEvents.length).toBeGreaterThanOrEqual(2);
      expect(evs.some((e) => e.type === 'banner' && e.text === CALLOUTS.wego_lock)).toBe(
        true
      );

      // 构造两枚迎头相向的敌对火箭弹，验证空中对撞殉爆
      sim.projs = [
        {
          id: 9001,
          kind: 'rocket',
          x: -0.4,
          y: 18,
          vx: 16,
          vy: 0,
          fuse: 8,
          maxFuse: 8,
          spin: 0,
          ownerId: 0,
          team: 0,
        },
        {
          id: 9002,
          kind: 'rocket',
          x: 0.4,
          y: 18,
          vx: -16,
          vy: 0,
          fuse: 8,
          maxFuse: 8,
          spin: 0,
          ownerId: 4,
          team: 1,
        },
      ];
      const clashEvs = sim.step(1 / 60, emptyIntent());
      expect(
        clashEvs.some((e) => e.type === 'banner' && e.text === CALLOUTS.clash)
      ).toBe(true);
      expect(clashEvs.some((e) => e.type === 'boom')).toBe(true);
      expect(sim.projs.length).toBe(0);
    }

    // 6) 抽牌连招（cards）：起手 4 张牌 + 3 点火药费，单回合连打 1 费手雷 + 2 费重火器组合技
    {
      const sim = new Sim(45, 'hotseat', { playRule: 'cards' });
      expect(sim.cardHand).toHaveLength(4);
      expect(sim.cardMana).toBe(MAX_CARD_MANA);
      // 固定手牌验证 1费手雷 + 2费火箭筒 同回合连招
      sim.cardHand = ['bat', 'grenade', 'bazooka', 'banana'];
      sim.step(1 / 60, { ...emptyIntent(), pickCardIdx: 1 });
      expect(sim.weapon).toBe('grenade');
      sim.step(1 / 60, { ...emptyIntent(), fireRelease: true, firePower: 0.5 });
      expect(sim.cardMana).toBe(MAX_CARD_MANA - CARD_COSTS.grenade);
      expect(sim.phase).toBe('turn'); // 还有 2 费且手牌有 2 费牌，仍留在当前回合继续连招！
      expect(sim.cardHand).toHaveLength(3);

      // 接着选 2 费 bazooka 轰出第二发，耗尽 3 费自动收尾进撤离
      const bzIdx = sim.cardHand.indexOf('bazooka');
      sim.step(1 / 60, { ...emptyIntent(), pickCardIdx: bzIdx });
      expect(sim.weapon).toBe('bazooka');
      sim.step(1 / 60, { ...emptyIntent(), fireRelease: true, firePower: 0.6 });
      expect(sim.cardMana).toBe(0);
      expect(sim.phase).toBe('retreat');
      expect(sim.projs.length).toBe(2);
    }
  });

  it('⑥ 单人 12 关一关一图确定性闯关（规则固定不随机、4 章首领大鹅、武器解锁、营地强化）与 10 种奇葩词条完备可用', () => {
    expect(CAMPAIGN_STAGES).toHaveLength(12);
    expect([...BOSS_STAGE_IDS]).toEqual([3, 6, 9, 12]);
    const stageMaps = new Set<string>();
    // 验证全部 12 关均可确定性初始化，一关一图且规则完全固定不随机
    for (let i = 1; i <= 12; i++) {
      const stage = getStageSpec(i);
      stageMaps.add(stage.mapId);
      const s1 = new Sim(stage.seed, 'ai', {
        stage,
        atkMul: playerAtkMultiplier(2),
        playerMaxHp: playerDuckMaxHp(2),
      });
      const s2 = new Sim(stage.seed, 'ai', {
        stage,
        atkMul: playerAtkMultiplier(2),
        playerMaxHp: playerDuckMaxHp(2),
      });
      expect([...s1.mutators]).toEqual(stage.fixedMutators);
      expect([...s2.mutators]).toEqual(stage.fixedMutators);
      expect(s1.terrain.biome).toBe(stage.biome);
      expect(s1.terrain.mapId).toBe(stage.mapId);
      expect(s1.worms.filter((w) => w.team === 0)).toHaveLength(stage.duckCount);
      expect(s1.worms.filter((w) => w.team === 1)).toHaveLength(stage.geese.length);
      expect(s1.worms[0].bird).toBe('duck');
      expect(s1.worms[0].maxHp).toBe(110);
      expect(s1.worms.map((w) => ({ x: w.x, y: w.y, hp: w.hp }))).toEqual(
        s2.worms.map((w) => ({ x: w.x, y: w.y, hp: w.hp }))
      );
    }
    expect(stageMaps.size).toBe(12);

    // 第 1 关武器池锁定校验（未解锁空投雨与香蕉弹）
    {
      const st1 = getStageSpec(1);
      const sim = new Sim(st1.seed, 'ai', { stage: st1 });
      expect(sim.canUse(0, 'bazooka')).toBe(true);
      expect(sim.canUse(0, 'airstrike')).toBe(false);
      expect(sim.canUse(0, 'banana')).toBe(false);
    }

    // 第 12 关终极 BOSS 吞天鹅皇校验（黑曜鹅皇城巨堡）+ 双黄连珠（twin）词条双发火箭弹
    {
      const st12 = getStageSpec(12);
      const sim = new Sim(st12.seed, 'ai', { stage: st12 });
      expect(sim.terrain.mapId).toBe('obsidian_citadel');
      expect(sim.terrain.sizeClass).toBe('colossal');
      const boss = sim.worms.find((w) => w.isBoss);
      expect(boss).toBeDefined();
      expect(boss?.name).toBe('吞天鹅皇');
      expect(boss?.bodyScale).toBeGreaterThan(1.7);
      sim.step(1 / 60, { ...emptyIntent(), fireRelease: true, firePower: 0.7 });
      expect(sim.projs.filter((p) => p.kind === 'rocket')).toHaveLength(2);
    }

    // 「移形换位」(swap) + 「挨打膨胀」(giant) 叠加验证
    {
      const sim = new Sim(55, 'hotseat', {
        moveStyle: 'tap',
        mutators: ['swap', 'giant'],
      });
      const atk = sim.activeWorm!;
      const foe = sim.worms.find((w) => w.team === 1)!;
      atk.facing = sim.terrain.raycast(atk.x, atk.y + 0.55, 1, 0, 3.6).hit ? -1 : 1;
      const goalX = atk.x + atk.facing * 2.8;
      foe.x = goalX;
      foe.y = atk.y;
      atk.aim = 0;
      sim.step(1 / 60, { ...emptyIntent(), selectWeapon: 'shotgun' });
      const evs = sim.step(1 / 60, { ...emptyIntent(), fireRelease: true, firePower: 1 });
      expect(evs.some((e) => e.type === 'swap')).toBe(true);
      expect(atk.x).toBeCloseTo(goalX, 1);
      expect(foe.bodyScale).toBeGreaterThan(1.1);
    }

    // 「屁滚金蛋」(egg) + 「月球漂浮」(moon) + 「军火轮盘」(roulette) 验证
    {
      const sim = new Sim(56, 'hotseat', {
        moveStyle: 'walk',
        mutators: ['egg', 'moon', 'roulette'],
      });
      expect(sim.effectiveGravity(18)).toBeCloseTo(18 * 0.42, 3);
      expect(sim.canUse(0, sim.rouletteWeapon)).toBe(true);
      const actor = sim.activeWorm!;
      // 模拟地面连续平移产金蛋
      let droppedEgg = false;
      for (let i = 0; i < 120; i++) {
        const dir = sim.terrain.solidWorld(actor.x + 0.6, actor.y + 0.5) ? -1 : 1;
        sim.step(1 / 60, { ...emptyIntent(), moveX: dir });
        if (sim.projs.some((p) => p.kind === 'goldEgg')) {
          droppedEgg = true;
          break;
        }
      }
      expect(droppedEgg).toBe(true);
    }

    // 存档与成长数值校验
    const sv = defaultSave();
    expect(sv.coins).toBeGreaterThanOrEqual(100);
    expect(sv.selectedBossStage).toBe(12);
    expect(upgradeCost(1)).toBe(80);
  });

  it('商业经济闭环与战斗边缘规则回归校验（防刷币 / 真实15阶战令 / 回血不扣上限 / 敌鹅锁武器 / 避免攻击双乘 / 全程落点预测）', () => {
    // 1. Supercell 四连点星徽箱预掷（50/28/15/5/2%）与期望金币返还严格小于售价（杜绝无限刷币永动机）
    expect(CHEST_COIN_COST).toBe(160);
    let sumCoins = 0;
    const TRIALS = 600;
    const dummySave = defaultSave();
    for (let i = 0; i < TRIALS; i++) {
      const plan = rollSupplyChestPlan();
      expect(plan.steps).toHaveLength(4);
      expect(plan.steps[3].tierAfter).toBe(plan.finalTier);
      const res = rollAndApplySupplyChest(dummySave, plan.finalTier);
      sumCoins += res.coinsAdded;
    }
    const avgCoins = sumCoins / TRIALS;
    expect(avgCoins).toBeLessThan(CHEST_COIN_COST * 0.85);

    // 2. 真实 15 阶战令轨道解锁：第 5 阶解锁史诗英雄【叛逆白霸】，第 10 阶解锁传奇统帅【潮汕狮王】
    expect(PASS_TIERS).toHaveLength(15);
    expect(PASS_TIERS[4].heroId).toBe('white_boss');
    expect(PASS_TIERS[9].heroId).toBe('lion_king');
    const passSave = defaultSave();
    passSave.passTokens = PASS_TOKENS_PER_TIER * 10;
    for (let t = 1; t <= 10; t++) {
      const claimed = claimNextPassTier(passSave);
      expect(claimed?.tier).toBe(t);
    }
    expect(passSave.heroes.white_boss.unlocked).toBe(true);
    expect(passSave.heroes.lion_king.unlocked).toBe(true);
    expect(claimNextPassTier(passSave)).toBeNull();

    // 3. 第 1 关 0 风速保证 + 敌方守关鹅严格受 enemyWeapons 限制（绝不越级掏出空袭/香蕉弹）
    const st1 = getStageSpec(1);
    expect(st1.fixedWind).toBe(0);
    const sim1 = new Sim(st1.seed, 'ai', { stage: st1 });
    expect(sim1.wind).toBe(0);
    expect(sim1.canUse(1, 'bazooka')).toBe(true);
    expect(sim1.canUse(1, 'airstrike')).toBe(false);
    expect(sim1.canUse(1, 'banana')).toBe(false);
    expect(sim1.canUse(1, 'jetpack')).toBe(false);

    // 4. 高血量英雄 / Boss 拾取医疗箱绝不把生命截断回 125（修复 Math.min(w.maxHp, w.hp + 35)）
    const st12 = getStageSpec(12);
    const simBoss = new Sim(st12.seed, 'hotseat', { stage: st12 });
    const boss = simBoss.worms.find(w => w.isBoss)!;
    expect(boss.maxHp).toBeGreaterThan(250);
    expect(boss.knockResist).toBeLessThan(0.6);
    boss.hp = boss.maxHp - 20;
    simBoss.crates.push({
      id: 999,
      x: boss.x,
      y: boss.y,
      vy: 0,
      kind: 'heal',
      weapon: 'bazooka',
      chute: false,
      alive: true,
    });
    simBoss.step(1 / 60, emptyIntent());
    expect(boss.hp).toBe(boss.maxHp);

    // 5. 小队英雄上阵时营地攻击加成不发生二次叠乘，且火箭筒基础直伤高于手雷
    expect(WEAPONS.bazooka.dmg).toBeGreaterThan(WEAPONS.grenade.dmg);
    const hiSave = defaultSave();
    hiSave.atkLv = 6; // +40% 营地火炮
    const squad = buildSquadDeployList(hiSave, 2);
    const expectedStat = computeHeroStats(hiSave.captainId, 1, 6, 1);
    const simSquad = new Sim(101, 'hotseat', {
      atkMul: playerAtkMultiplier(hiSave.atkLv),
      squad,
    });
    expect(simSquad.atkMul).toBe(1);
    expect(simSquad.worms[0].dmgMul).toBeCloseTo(expectedStat.dmgMul, 4);
    expect(simSquad.worms[0].heroId).toBe(hiSave.captainId);

    // 6. 全程落点弹道预测 previewFullArc 能准确飞越全岛并抵达地形或海面碰撞点
    const shooter = simSquad.activeWorm!;
    shooter.facing = 1;
    shooter.aim = 0.65;
    const arcRes = simSquad.previewFullArc(0.65);
    expect(arcRes.impacted).toBe(true);
    expect(arcRes.pts.length).toBeGreaterThanOrEqual(8);

    // 7. 弹跳手雷 previewFullArc 预测爆炸落点与真实物理步进爆炸点误差 <= 0.30m
    const simGren = new Sim(st1.seed, 'hotseat', { stage: st1 });
    const gShooter = simGren.activeWorm!;
    gShooter.facing = 1;
    gShooter.aim = 0.52;
    simGren.step(1 / 60, { ...emptyIntent(), selectWeapon: 'grenade' });
    const predArc = simGren.previewFullArc(0.55);
    expect(predArc.impacted).toBe(true);
    const predEnd = predArc.pts[predArc.pts.length - 1];

    let boomPt: { x: number; y: number } | null = null;
    let splashPt: { x: number; y: number } | null = null;
    simGren.step(1 / 60, { ...emptyIntent(), fireRelease: true, firePower: 0.55 });
    for (let stepIdx = 0; stepIdx < 300; stepIdx++) {
      const evs = simGren.step(1 / 60, emptyIntent());
      const bEv = evs.find(e => e.type === 'boom');
      const sEv = evs.find(e => e.type === 'splash');
      if (bEv && bEv.type === 'boom') {
        boomPt = { x: bEv.x, y: bEv.y };
        break;
      }
      if (sEv && sEv.type === 'splash') {
        splashPt = { x: sEv.x, y: sEv.y };
        break;
      }
    }
    const actualEnd = boomPt ?? splashPt;
    expect(actualEnd).not.toBeNull();
    expect(Math.hypot(predEnd.x - actualEnd!.x, predEnd.y - actualEnd!.y)).toBeLessThanOrEqual(0.3);

    // 8. 稀有绿箱稀有度保护：绝不直接爆出史诗/传奇外观
    const rarSave = defaultSave();
    for (let k = 0; k < 120; k++) {
      const cr = rollAndApplySupplyChest(rarSave, 'rare');
      expect(cr.heroId).not.toBe('lion_king');
      expect(cr.heroId).not.toBe('white_boss');
    }

    // 9. 单键跳跃多态校验：无方向单击原地竖直起跳，带方向单击紧凑前跳，起跳初段 0.28s 内双击自动翻转为高抛后空翻（且禁止无限三段跳）
    const simJumpA = new Sim(st1.seed, 'hotseat', { stage: st1, moveStyle: 'walk' });
    const wA = simJumpA.activeWorm!;
    const startXA = wA.x;
    const startYA = wA.y;
    let peakYA = startYA;
    const evJump1 = simJumpA.step(1 / 60, { ...emptyIntent(), jump: true });
    expect(evJump1.some(e => e.type === 'jump' && !e.backflip)).toBe(true);
    expect(Math.abs(wA.vx)).toBeLessThan(0.05);
    for (let i = 0; i < 60 && !wA.grounded; i++) {
      simJumpA.step(1 / 60, emptyIntent());
      peakYA = Math.max(peakYA, wA.y);
    }
    expect(Math.abs(wA.x - startXA)).toBeLessThan(0.2);
    expect(peakYA - startYA).toBeGreaterThan(0.75);

    // 配合方向键跳跃才会朝该方向前跳跨距
    const simJumpFwd = new Sim(st1.seed, 'hotseat', { stage: st1, moveStyle: 'walk' });
    const wF = simJumpFwd.activeWorm!;
    const startXF = wF.x;
    const dirF = wF.facing;
    const evJumpFwd = simJumpFwd.step(1 / 60, { ...emptyIntent(), moveX: dirF, jump: true });
    expect(evJumpFwd.some(e => e.type === 'jump' && !e.backflip)).toBe(true);
    for (let i = 0; i < 60 && !wF.grounded; i++) {
      simJumpFwd.step(1 / 60, emptyIntent());
    }
    expect((wF.x - startXF) * dirF).toBeGreaterThan(1.2);

    const simJumpB = new Sim(st1.seed, 'hotseat', { stage: st1, moveStyle: 'walk' });
    const wB = simJumpB.activeWorm!;
    const startYB = wB.y;
    let peakYB = startYB;
    simJumpB.step(1 / 60, { ...emptyIntent(), jump: true });
    for (let i = 0; i < 6; i++) {
      simJumpB.step(1 / 60, emptyIntent());
    }
    // 起跳 0.1s 后第二次点击同一跳跃键 -> 触发后空翻！
    const evJump2 = simJumpB.step(1 / 60, { ...emptyIntent(), jump: true });
    expect(evJump2.some(e => e.type === 'jump' && e.backflip)).toBe(true);
    // 第三次连点绝不可再次二段/三段升空
    const vyAfterFlip = wB.vy;
    const evJump3 = simJumpB.step(1 / 60, { ...emptyIntent(), jump: true });
    expect(evJump3.some(e => e.type === 'jump')).toBe(false);
    expect(wB.vy).toBeLessThan(vyAfterFlip);
    for (let i = 0; i < 90 && !wB.grounded; i++) {
      simJumpB.step(1 / 60, emptyIntent());
      peakYB = Math.max(peakYB, wB.y);
    }
    expect(peakYB - startYB).toBeGreaterThan(peakYA - startYA + 0.9);

    // 10. 百战天虫独立调角锁角（aimDirect）+ 按住往返蓄力（chargeLevel 满格不强发）+ 滑出按钮松手安全取消（cancelCharge）校验
    const simWorms = new Sim(st1.seed, 'hotseat', { stage: st1, moveStyle: 'walk' });
    const wLock = simWorms.activeWorm!;
    simWorms.step(1 / 60, { ...emptyIntent(), aimDirect: { facing: -1, aim: 0.96 } });
    expect(wLock.facing).toBe(-1);
    expect(wLock.aim).toBeCloseTo(0.96, 4);
    expect(simWorms.charging).toBe(false);

    // 蓄力条递增至 0.92（未满格不强发），回落至 0.68 仍保持蓄力态
    simWorms.step(1 / 60, { ...emptyIntent(), charging: true, chargeLevel: 0.92 });
    expect(simWorms.charging).toBe(true);
    expect(simWorms.charge).toBeCloseTo(0.92, 4);
    expect(simWorms.projs).toHaveLength(0);
    simWorms.step(1 / 60, { ...emptyIntent(), charging: true, chargeLevel: 0.68 });
    expect(simWorms.charge).toBeCloseTo(0.68, 4);

    // 蓄力中途滑出开火键松手触发 cancelCharge -> 0 发炮弹射出，回合继续保留在 turn！
    simWorms.step(1 / 60, { ...emptyIntent(), cancelCharge: true });
    expect(simWorms.charging).toBe(false);
    expect(simWorms.charge).toBe(0);
    expect(simWorms.projs).toHaveLength(0);
    expect(simWorms.phase).toBe('turn');

    // 再次按住蓄力并在 0.74 刻度正常松手发射 -> 精准按锁定的 0.96 仰角与 0.74 力度轰出火箭弹！
    simWorms.step(1 / 60, { ...emptyIntent(), charging: true, chargeLevel: 0.74 });
    const fireEvs = simWorms.step(1 / 60, { ...emptyIntent(), fireRelease: true, firePower: 0.74 });
    expect(fireEvs.some(e => e.type === 'fire' && Math.abs(e.power - 0.74) < 1e-3)).toBe(true);
    expect(simWorms.projs).toHaveLength(1);
  });

  it('⑨ W.M.D. 14 武器全链路 + 燃烧火焰 + 油桶连环爆 + 喷气空投 + 滑行打水漂 + 结账自爆', () => {
    // 1) 圣光金鸭蛋 holy：滚停后合唱 hallelujah -> 大半径巨爆
    {
      const sim = new Sim(21, 'hotseat');
      sim.step(1 / 60, { ...emptyIntent(), selectWeapon: 'holy' });
      expect(sim.weapon).toBe('holy');
      const actor = sim.activeWorm!;
      actor.facing = actor.x > 0 ? -1 : 1;
      actor.aim = 0.45;
      sim.step(1 / 60, { ...emptyIntent(), fireRelease: true, firePower: 0.22 });
      expect(sim.projs[0]?.kind).toBe('holy');

      let sawHallelujah = false;
      let sawBigBoom = false;
      for (let i = 0; i < 420; i++) {
        const evs = sim.step(1 / 60, emptyIntent());
        if (evs.some(e => e.type === 'hallelujah')) sawHallelujah = true;
        if (evs.some(e => e.type === 'boom' && e.style === 'holy' && e.radius >= 3.8)) {
          sawBigBoom = true;
        }
      }
      expect(sawHallelujah).toBe(true);
      expect(sawBigBoom).toBe(true);
    }

    // 2) 破片菠萝弹 cluster：母弹引爆分裂出 5 枚 clusterFrag 破片
    {
      const sim = new Sim(22, 'hotseat');
      sim.step(1 / 60, { ...emptyIntent(), selectWeapon: 'cluster' });
      sim.grenadeFuse = 1;
      sim.activeWorm!.aim = 0.35;
      sim.step(1 / 60, { ...emptyIntent(), fireRelease: true, firePower: 0.4 });
      let maxFrags = 0;
      let fragBooms = 0;
      for (let i = 0; i < 240; i++) {
        const evs = sim.step(1 / 60, emptyIntent());
        maxFrags = Math.max(maxFrags, sim.projs.filter(p => p.kind === 'clusterFrag').length);
        fragBooms += evs.filter(e => e.type === 'boom' && e.style === 'cluster').length;
      }
      expect(maxFrags).toBe(5);
      expect(fragBooms).toBeGreaterThanOrEqual(2);
    }

    // 3) 暴走自爆鸡 sheep：放出后进入 retreat，可奔跑并在 retreat 中再次点击开火即刻手动引爆
    {
      const sim = new Sim(23, 'hotseat');
      const actor = sim.activeWorm!;
      actor.facing = sim.terrain.raycast(actor.x, actor.y + 0.45, 1, 0, 3.0).hit ? -1 : 1;
      sim.step(1 / 60, { ...emptyIntent(), selectWeapon: 'sheep' });
      sim.step(1 / 60, { ...emptyIntent(), fireRelease: true, firePower: 1 });
      expect(sim.phase).toBe('retreat');
      const sheep = sim.projs.find(p => p.kind === 'sheep');
      expect(sheep).toBeDefined();
      let traveled = 0;
      let prevX = sheep!.x;
      for (let i = 0; i < 30; i++) {
        sim.step(1 / 60, emptyIntent());
        traveled += Math.abs(sheep!.x - prevX);
        prevX = sheep!.x;
      }
      expect(traveled).toBeGreaterThan(0.8);
      const detEvs = sim.step(1 / 60, { ...emptyIntent(), fireRelease: true, firePower: 1 });
      expect(detEvs.some(e => e.type === 'boom' && e.style === 'sheep')).toBe(true);
    }

    // 4) 汽油燃烧瓶 petrol：碎裂释放多团持久化 FireBlob，并能灼烧附近目标
    {
      const sim = new Sim(24, 'hotseat');
      sim.step(1 / 60, { ...emptyIntent(), selectWeapon: 'petrol' });
      const actor = sim.activeWorm!;
      actor.aim = -0.35;
      sim.step(1 / 60, { ...emptyIntent(), fireRelease: true, firePower: 0.3 });
      let maxFires = 0;
      for (let i = 0; i < 180; i++) {
        sim.step(1 / 60, emptyIntent());
        maxFires = Math.max(maxFires, sim.fires.length);
      }
      expect(maxFires).toBeGreaterThanOrEqual(6);
    }

    // 5) 火焰升龙翅 firepunch + 喷火钻地枪 blowtorch：分别上挑伤敌开顶与掘地成隧
    {
      const sim = new Sim(25, 'hotseat');
      sim.step(1 / 60, { ...emptyIntent(), selectWeapon: 'firepunch' });
      const actor = sim.activeWorm!;
      const enemy = sim.worms.find(w => w.team === 1)!;
      enemy.x = actor.x + actor.facing * 0.9;
      enemy.y = actor.y + 0.1;
      const evs = sim.step(1 / 60, { ...emptyIntent(), fireRelease: true, firePower: 1 });
      expect(evs.some(e => e.type === 'firepunch')).toBe(true);
      expect(enemy.hp).toBeLessThan(100);
      expect(enemy.vy).toBeGreaterThan(5);
    }
    {
      const sim = new Sim(26, 'hotseat');
      sim.step(1 / 60, { ...emptyIntent(), selectWeapon: 'blowtorch' });
      const actor = sim.activeWorm!;
      const x0 = actor.x;
      sim.step(1 / 60, { ...emptyIntent(), fireRelease: true, firePower: 1 });
      let sawDrill = false;
      for (let i = 0; i < 65; i++) {
        const evs = sim.step(1 / 60, emptyIntent());
        if (evs.some(e => e.type === 'drill')) sawDrill = true;
      }
      expect(sawDrill).toBe(true);
      expect(Math.abs(actor.x - x0)).toBeGreaterThan(0.5);
    }

    // 6) 喷气背包空中投弹（jetpack + grenade 空中垂直投下后不熄火，retreat 仍可喷气逃生）
    {
      const sim = new Sim(27, 'hotseat');
      const actor = sim.activeWorm!;
      sim.step(1 / 60, { ...emptyIntent(), selectWeapon: 'jetpack' });
      sim.step(1 / 60, { ...emptyIntent(), fireRelease: true, firePower: 1 });
      expect(actor.jetpack).toBe(true);
      for (let i = 0; i < 20; i++) {
        sim.step(1 / 60, { ...emptyIntent(), aimY: 1 });
      }
      sim.step(1 / 60, { ...emptyIntent(), selectWeapon: 'grenade' });
      expect(actor.jetpack).toBe(true); // 切到可空投武器不熄火！
      sim.step(1 / 60, { ...emptyIntent(), fireRelease: true, firePower: 0.5 });
      expect(sim.phase).toBe('retreat');
      expect(actor.jetpack).toBe(true); // 投弹后撤离仍可飞走！
      expect(sim.projs.some(p => p.kind === 'grenade')).toBe(true);
    }

    // 7) 统一结账演出（damage 阶段）+ 阵亡自爆立碑
    {
      const sim = new Sim(28, 'hotseat');
      const actor = sim.activeWorm!;
      const enemy = sim.worms.find(w => w.team === 1)!;
      actor.facing = sim.terrain.raycast(actor.x, actor.y + 0.55, 1, 0, 2.8).hit ? -1 : 1;
      enemy.hp = 15;
      enemy.x = actor.x + actor.facing * 2.2;
      enemy.y = actor.y + 0.05;
      sim.step(1 / 60, { ...emptyIntent(), selectWeapon: 'shotgun' });
      actor.aim = 0;
      sim.step(1 / 60, { ...emptyIntent(), fireRelease: true, firePower: 1 });
      // 敌人血量归零并进入 pendingDeath，第二发消耗后进入 damage 结账并触发 knockout 自爆
      sim.step(1 / 60, { ...emptyIntent(), fireRelease: true, firePower: 1 });
      let sawDamagePhase = false;
      let sawSummary = false;
      let sawKnockout = false;
      for (let i = 0; i < 360; i++) {
        const evs = sim.step(1 / 60, emptyIntent());
        if (sim.phase === 'damage') sawDamagePhase = true;
        if (evs.some(e => e.type === 'dmgSummary')) sawSummary = true;
        if (evs.some(e => e.type === 'boom' && e.style === 'knockout')) sawKnockout = true;
      }
      expect(sawDamagePhase || sawSummary).toBe(true);
      expect(sawKnockout).toBe(true);
      expect(enemy.alive).toBe(false);
    }
  });

  it('worm-22 公平去数值外观 / Supercell 四击星徽箱 / PVE 紧急空投与复活回归校验', () => {
    // 1) 全 6 名鸭鹅角色完全零数值差异（无论传入什么等级/营地等级均返回统一 100% 公平白值）
    const baseStats = computeHeroStats('snowball', 1, 1, 1);
    expect(baseStats.maxHp).toBe(110);
    expect(baseStats.dmgMul).toBe(1);
    expect(baseStats.blastMul).toBe(1);
    expect(baseStats.knockMul).toBe(1);
    expect(baseStats.knockResist).toBe(1);
    expect(baseStats.bodyScale).toBe(1);
    for (const hid of HERO_IDS) {
      const stLo = computeHeroStats(hid, 1, 1, 1);
      const stHi = computeHeroStats(hid, 9, 10, 10);
      for (const st of [stLo, stHi]) {
        expect(st.maxHp).toBe(baseStats.maxHp);
        expect(st.dmgMul).toBe(baseStats.dmgMul);
        expect(st.blastMul).toBe(baseStats.blastMul);
        expect(st.knockMul).toBe(baseStats.knockMul);
        expect(st.knockResist).toBe(baseStats.knockResist);
        expect(st.bodyScale).toBe(baseStats.bodyScale);
      }
    }

    // 2) Supercell 5 阶星徽箱概率之和必须严格等于 100%，且 4 击计划终阶与第 4 步一致
    const totalPct = STARR_TIER_ORDER.reduce((acc, k) => acc + STARR_TIERS[k].probPct, 0);
    expect(totalPct).toBe(100);
    expect(EMOTE_IDS).toHaveLength(8);
    expect(GRAVE_IDS).toHaveLength(4);
    const legPlan = rollSupplyChestPlan('legendary', 42);
    expect(legPlan.finalTier).toBe('legendary');
    expect(legPlan.steps).toHaveLength(4);
    expect(legPlan.steps.every((s) => s.upgraded)).toBe(true);
    expect(legPlan.steps[3].tierAfter).toBe('legendary');

    // 3) PVE 紧急空投（加医疗箱 + 重武器弹药箱）与 败局续战复活（满血安全落点 + 保留敌血）
    const st1 = getStageSpec(1);
    const pveSim = new Sim(st1.seed, 'ai', { stage: st1, teamGraves: ['gold_toilet', 'classic'] });
    const cratesBefore = pveSim.crates.length;
    expect(pveSim.spawnEmergencyAirdrop(0)).toBe(true);
    expect(pveSim.crates.length).toBe(cratesBefore + 2);
    expect(pveSim.crates.some((c) => c.kind === 'heal')).toBe(true);

    // 联机模式严格禁用 PVE 空投与复活（零 P2W 铁律）
    const pvpSim = new Sim(99, 'online');
    expect(pvpSim.spawnEmergencyAirdrop(0)).toBe(false);
    expect(pvpSim.reviveOneUnit(0)).toBe(false);

    // PVE 我方全灭后可复活 1 只肥鸭且敌方伤血保持不变
    const enemy = pveSim.worms.find((w) => w.team === 1)!;
    enemy.hp = 37;
    for (const w of pveSim.worms) {
      if (w.team === 0) {
        w.hp = 0;
        w.alive = false;
      }
    }
    pveSim.phase = 'over';
    pveSim.winner = 1;
    expect(pveSim.reviveOneUnit(0)).toBe(true);
    expect(pveSim.phase).toBe('turn');
    expect(pveSim.winner).toBe(-1);
    const revived = pveSim.worms.find((w) => w.team === 0 && w.alive);
    expect(revived).toBeDefined();
    expect(revived!.hp).toBe(revived!.maxHp);
    expect(enemy.hp).toBe(37);
  });

  it('⑩ worm-28 原版百战天虫 3C 物理规则与五大位移改地形道具完备验收', () => {
    // 1) 锁定抛物线紧凑跳跃：无方向原地竖直跳，加方向才前跳（跨距 1.2m ~ 3.0m），起跳后空中反向按键不得改变水平初速度
    {
      const sim = new Sim(101, 'hotseat', { mapId: 'village_arch', moveStyle: 'walk' });
      const w = sim.activeWorm!;
      // 选一片平整桥面测试，排除陡坡干扰
      w.x = -2;
      w.y = sim.terrain.surfaceY(-2);
      w.facing = 1;
      w.grounded = true;
      w.vx = 0;
      w.vy = 0;
      const x0 = w.x;
      // 先测无方向按跳 -> 原地竖直起跳（水平速度为 0、落回原地）
      sim.step(1 / 60, { ...emptyIntent(), jump: true });
      expect(Math.abs(w.vx)).toBeLessThan(0.05);
      expect(w.vy).toBeGreaterThan(5.8);
      for (let i = 0; i < 60 && !w.grounded; i++) {
        sim.step(1 / 60, emptyIntent());
      }
      expect(Math.abs(w.x - x0)).toBeLessThan(0.2);

      // 再测加方向前跳（moveX = 1 + jump）-> 紧凑前跳且空中反推不可变向
      const x1 = w.x;
      sim.step(1 / 60, { ...emptyIntent(), moveX: 1, jump: true });
      const vxJump = w.vx;
      expect(vxJump).toBeGreaterThan(3.2);
      expect(vxJump).toBeLessThan(4.6);
      // 空中持续反推 moveX = -1，不得改变抛物线水平速度！
      for (let i = 0; i < 6 && !w.grounded; i++) {
        sim.step(1 / 60, { ...emptyIntent(), moveX: -1 });
      }
      if (!w.grounded) {
        expect(Math.abs(w.vx - vxJump)).toBeLessThan(0.15);
      }
      for (let i = 0; i < 60 && !w.grounded; i++) {
        sim.step(1 / 60, emptyIntent());
      }
      const dist = w.x - x1;
      expect(dist).toBeGreaterThan(1.2);
      expect(dist).toBeLessThan(3.1);
    }

    // 2) 单向蓄力满格自动发射 + 低蓄力近距轻抛精准可控（不飞出岛外）
    {
      const sim = new Sim(102, 'hotseat', { mapId: 'village_arch', moveStyle: 'walk' });
      const w = sim.activeWorm!;
      w.x = 0;
      w.y = sim.terrain.surfaceY(0);
      w.facing = 1;
      w.aim = 0.72;
      sim.wind = 0;
      sim.step(1 / 60, { ...emptyIntent(), fireRelease: true, firePower: 0.12 });
      expect(sim.projs).toHaveLength(1);
      let impactX = 0;
      for (let i = 0; i < 180; i++) {
        const evs = sim.step(1 / 60, emptyIntent());
        const boom = evs.find(e => e.type === 'boom');
        if (boom && boom.type === 'boom') {
          impactX = boom.x;
          break;
        }
      }
      expect(Math.abs(impactX - 0)).toBeLessThan(6.0);
    }

    // 3) 工程钢梁（girder）：12 态旋转长短切换 + 压虫拒绝且不耗弹 + 合法焊入 SDF(fmat=4) + 可被炸穿
    {
      const sim = new Sim(103, 'hotseat', { mapId: 'village_arch' });
      const w = sim.activeWorm!;
      sim.step(1 / 60, { ...emptyIntent(), selectWeapon: 'girder' });
      expect(sim.weapon).toBe('girder');
      const ammoBefore = sim.ammoLeft(w.team, 'girder');
      const angleBefore = sim.girderAngleIdx;
      sim.step(1 / 60, { ...emptyIntent(), cycleOption: true });
      expect(sim.girderAngleIdx).not.toBe(angleBefore);

      // 试图压在自己身上放置 -> 必须拒绝且不消耗弹药
      sim.step(1 / 60, {
        ...emptyIntent(),
        targetX: w.x,
        targetY: w.y + 0.3,
        fireRelease: true,
        firePower: 1,
      });
      expect(sim.ammoLeft(w.team, 'girder')).toBe(ammoBefore);
      expect(sim.phase).toBe('turn');

      // 放置在头顶清晰空域 -> 焊入 SDF、消耗 1 发、进入撤离期、且钢梁实体可被炸穿
      const gx = 0;
      const gy = 18.5;
      expect(sim.terrain.solidWorld(gx, gy)).toBe(false);
      const evs = sim.step(1 / 60, {
        ...emptyIntent(),
        targetX: gx,
        targetY: gy,
        fireRelease: true,
        firePower: 1,
      });
      expect(evs.some(e => e.type === 'girder')).toBe(true);
      expect(sim.terrain.solidWorld(gx, gy)).toBe(true);
      expect(sim.ammoLeft(w.team, 'girder')).toBe(ammoBefore - 1);
      expect(sim.phase).toBe('retreat');
      // 炸穿钢梁中心
      sim.terrain.carve(gx, gy, 1.5);
      expect(sim.terrain.solidWorld(gx, gy)).toBe(false);
    }

    // 4) 忍者钩绳（rope）：先搭一块头顶钢梁作为锚点 -> 仰角射绳挂钩 -> 荡秋千+收绳+空中投弹进入撤离
    {
      const sim = new Sim(104, 'hotseat', { mapId: 'village_arch' });
      const w = sim.activeWorm!;
      const wx = 0;
      const wy = sim.terrain.surfaceY(0);
      w.x = wx;
      w.y = wy;
      w.grounded = true;
      sim.terrain.addGirder(wx, wy + 5.2, 0, 2.4, 0.35);

      sim.step(1 / 60, { ...emptyIntent(), selectWeapon: 'rope' });
      w.aim = 1.48; // 几乎垂直向上瞄准头顶钢梁
      const hookEvs = sim.step(1 / 60, { ...emptyIntent(), fireRelease: true, firePower: 1 });
      expect(hookEvs.some(e => e.type === 'rope' && e.attached)).toBe(true);
      expect(w.rope?.active).toBe(true);

      const len0 = w.rope!.len;
      for (let i = 0; i < 20; i++) {
        sim.step(1 / 60, { ...emptyIntent(), moveX: 1, aimY: 1 }); // 向右荡绳同时收绳
      }
      expect(w.rope!.len).toBeLessThan(len0 - 0.5);
      // 荡绳中切换手雷直接空中投弹 -> 进入 retreat
      sim.step(1 / 60, { ...emptyIntent(), selectWeapon: 'grenade' });
      expect(w.rope?.active).toBe(true);
      sim.step(1 / 60, { ...emptyIntent(), fireRelease: true, firePower: 0.4 });
      expect(sim.projs.some(p => p.kind === 'grenade')).toBe(true);
      expect(sim.phase).toBe('retreat');
    }

    // 5) 垂直气锤钻地机（drill）：垂直向下钻井产生 pneumatic 事件，中途按跳立即停钻进 retreat
    {
      const sim = new Sim(105, 'hotseat', { mapId: 'village_arch' });
      const w = sim.activeWorm!;
      w.x = -12;
      w.y = sim.terrain.surfaceY(-12);
      w.grounded = true;
      const y0 = w.y;
      sim.step(1 / 60, { ...emptyIntent(), selectWeapon: 'drill' });
      sim.step(1 / 60, { ...emptyIntent(), fireRelease: true, firePower: 1 });
      let sawPneu = false;
      for (let i = 0; i < 24; i++) {
        const evs = sim.step(1 / 60, emptyIntent());
        if (evs.some(e => e.type === 'pneumatic')) sawPneu = true;
      }
      expect(sawPneu).toBe(true);
      expect(w.y).toBeLessThan(y0 - 0.4);
      // 主动按跳取消钻地 -> 立刻进入 retreat
      sim.step(1 / 60, { ...emptyIntent(), jump: true });
      expect(w.pneumaticT).toBe(0);
      expect(sim.phase).toBe('retreat');
    }

    // 6) 空间传送器（teleport）：拒绝水下/实体内传送，合法点瞬移并立即结束回合（settle）
    {
      const sim = new Sim(106, 'hotseat', { mapId: 'village_arch' });
      const w = sim.activeWorm!;
      sim.step(1 / 60, { ...emptyIntent(), selectWeapon: 'teleport' });
      // 试图传送到水下 -> 拒绝且留在 turn
      sim.step(1 / 60, {
        ...emptyIntent(),
        targetX: 0,
        targetY: sim.waterY - 0.5,
        fireRelease: true,
        firePower: 1,
      });
      expect(sim.phase).toBe('turn');

      // 合法空中目标 -> 瞬移成功并立刻 settle
      const tx = 4;
      const ty = sim.terrain.surfaceY(4) + 2.4;
      const tpEvs = sim.step(1 / 60, {
        ...emptyIntent(),
        targetX: tx,
        targetY: ty,
        fireRelease: true,
        firePower: 1,
      });
      expect(tpEvs.some(e => e.type === 'teleport')).toBe(true);
      expect(Math.abs(w.x - tx)).toBeLessThan(0.5);
      expect(sim.phase).toBe('settle');
    }

    // 7) 顺风降落伞（parachute）：高空坠落自动开伞、零摔伤落地、且不结束回合！
    {
      const sim = new Sim(107, 'hotseat', { mapId: 'village_arch' });
      const w = sim.activeWorm!;
      const landX = -10;
      const landY = sim.terrain.surfaceY(landX);
      w.x = landX;
      w.y = landY + 12.5;
      w.grounded = false;
      w.vy = -4.2;
      const hp0 = w.hp;
      sim.wind = 0;
      sim.step(1 / 60, { ...emptyIntent(), selectWeapon: 'parachute' });
      let opened = false;
      for (let i = 0; i < 420 && !w.grounded; i++) {
        sim.step(1 / 60, emptyIntent());
        if (w.parachute) opened = true;
      }
      expect(opened).toBe(true);
      expect(w.grounded).toBe(true);
      expect(w.hp).toBe(hp0); // 100% 免疫高空摔伤！
      expect(sim.phase).toBe('turn'); // 降落伞绝不结束回合！
    }

    // 8) 严格回合中断（Turn Loss）：主动回合内无伞高空重摔受创立即触发 turnLoss 结束本回合
    {
      const sim = new Sim(108, 'hotseat', { mapId: 'village_arch' });
      const w = sim.activeWorm!;
      const landX = -10;
      const landY = sim.terrain.surfaceY(landX);
      w.x = landX;
      w.y = landY + 9.5;
      w.grounded = false;
      w.vy = -13.5;
      const hp0 = w.hp;
      let sawTurnLoss = false;
      for (let i = 0; i < 90; i++) {
        const evs = sim.step(1 / 60, emptyIntent());
        if (evs.some(e => e.type === 'turnLoss')) {
          sawTurnLoss = true;
          break;
        }
      }
      expect(w.hp).toBeLessThan(hp0);
      expect(sawTurnLoss).toBe(true);
      expect(sim.phase).toBe('settle');
    }

    // 9) 物理滚动弹飞油桶：近距爆炸冲击波会把油桶轰飞位移
    {
      const sim = new Sim(109, 'hotseat', { mapId: 'village_arch' });
      const b = sim.barrels.find(item => item.alive);
      if (b) {
        const bx0 = b.x;
        b.hp = 80; // 保证不立即炸毁，测试纯冲击波弹飞
        const w = sim.activeWorm!;
        w.x = b.x - 1.8;
        w.y = sim.terrain.surfaceY(w.x);
        w.facing = 1;
        w.aim = -0.15;
        sim.step(1 / 60, { ...emptyIntent(), selectWeapon: 'shotgun' });
        // 用近距小手雷冲击波撞飞油桶
        sim.step(1 / 60, { ...emptyIntent(), selectWeapon: 'grenade' });
        sim.grenadeFuse = 1;
        sim.step(1 / 60, { ...emptyIntent(), fireRelease: true, firePower: 0.14 });
        let moved = false;
        for (let i = 0; i < 120; i++) {
          sim.step(1 / 60, emptyIntent());
          if (!b.alive || Math.abs(b.x - bx0) > 0.25 || Math.hypot(b.vx, b.vy) > 0.5) {
            moved = true;
            break;
          }
        }
        expect(moved).toBe(true);
      }
    }

    // 10) 爆后结果驻留（postBoomHoldT）：延时手雷在 settle 阶段空地爆炸后不会 0.22s 瞬间切回合，确保镜头看清弹坑与结果
    {
      const sim = new Sim(110, 'hotseat', { mapId: 'village_arch' });
      const w = sim.activeWorm!;
      const turn0 = sim.totalTurns;
      w.facing = 1;
      w.aim = 0.55;
      sim.step(1 / 60, { ...emptyIntent(), selectWeapon: 'grenade' });
      sim.grenadeFuse = 4; // 4s 引信 > 3s retreatSec，必定在 settle 阶段引爆
      sim.step(1 / 60, { ...emptyIntent(), fireRelease: true, firePower: 0.42 });
      expect(sim.phase).toBe('retreat');

      let boomStep = -1;
      let stayAfterBoomSteps = 0;
      for (let i = 0; i < 420; i++) {
        const evs = sim.step(1 / 60, emptyIntent());
        if (boomStep < 0 && evs.some(e => e.type === 'boom')) {
          boomStep = i;
        } else if (boomStep >= 0 && sim.totalTurns === turn0) {
          stayAfterBoomSteps++;
        } else if (boomStep >= 0 && sim.totalTurns > turn0) {
          break;
        }
      }
      expect(boomStep).toBeGreaterThan(0);
      // 爆炸后至少驻留 >= 1.0s（>= 60 帧）让玩家看清爆炸结果后再切换回合
      expect(stayAfterBoomSteps).toBeGreaterThanOrEqual(60);
    }
  });
});
