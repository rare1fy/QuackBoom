// 智能虫兵 AI：网格真弹道试射评估（计入风偏/重力/弹跳/击飞落水/友伤规避）+ 节奏化演出与撤离逃生
import {
  CHARGE_RATE,
  FUSE_WEAPONS,
  HALF_W,
  SIM_CFG,
  WEAPONS,
  calcLaunchSpeed,
  type WeaponId,
  type WeaponSpec,
} from './data';
import type { Sim, TurnIntent, Worm } from './sim';

export interface AiPlan {
  weapon: WeaponId;
  facing: 1 | -1;
  aim: number;
  power: number;
  standX: number;
  grenadeFuse?: number;
  strikeDir?: 1 | -1;
  targetX?: number;
  useJetFirst?: boolean;
  jetTargetX?: number;
  jetTargetY?: number;
  score: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function blankIntent(): TurnIntent {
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

export class WormAi {
  private plannedTurnKey = -1;
  private plannedShotsLeft = -1;
  private plan: AiPlan | null = null;
  private thinkTimer = 0;
  private walkTimer = 0;
  private jetTimer = 0;
  private usedJetThisTurn = false;
  private stuckX = 0;
  private stuckT = 0;

  reset(): void {
    this.plannedTurnKey = -1;
    this.plannedShotsLeft = -1;
    this.plan = null;
    this.thinkTimer = 0;
    this.walkTimer = 0;
    this.jetTimer = 0;
    this.usedJetThisTurn = false;
  }

  /** 每帧产出电脑行动意图（含思考停顿、走位、平滑转角、蓄力推进与撤离跑路） */
  think(sim: Sim, dt: number): TurnIntent {
    const out = blankIntent();
    const actor = sim.activeWorm;
    if (!actor || !actor.alive) return out;

    if (sim.phase === 'retreat') {
      return this.thinkRetreat(sim, actor, dt);
    }
    if (sim.phase !== 'turn') return out;

    const turnKey = (sim.totalTurns * 16 + actor.id) * 8 + sim.cardActionsTaken;
    if (turnKey !== this.plannedTurnKey) {
      this.plannedTurnKey = turnKey;
      this.plannedShotsLeft = sim.shotsLeft;
      this.usedJetThisTurn = false;
      this.plan = this.buildPlan(sim, actor, false);
      this.thinkTimer = sim.cardActionsTaken > 0 ? 0.3 : 0.46;
      this.walkTimer = sim.moveStyle === 'sling' ? 0 : 1.25;
      this.jetTimer = this.plan.useJetFirst ? 1.75 : 0;
      this.stuckX = actor.x;
      this.stuckT = 0;
    } else if (
      sim.weapon === 'shotgun' &&
      sim.shotsLeft === 1 &&
      this.plannedShotsLeft !== 1
    ) {
      // 猎枪打完第一发后立即规划第二发
      this.plannedShotsLeft = 1;
      this.plan = this.buildPlan(sim, actor, true);
      this.thinkTimer = 0.25;
      this.walkTimer = 0.65;
      this.stuckX = actor.x;
      this.stuckT = 0;
    }

    const plan = this.plan;
    if (!plan) return out;

    // 1. 思考停顿期（演出来要有节奏）
    if (this.thinkTimer > 0) {
      this.thinkTimer -= dt;
      return out;
    }

    // 1.5 若脚边刚好有就绪海岛奇观机关，顺手免费触发（绝不浪费开火权！）
    if (sim.findNearbyReadyGadget(actor)) {
      out.activateGadget = true;
    }

    // 2. 如需先开喷气包飞跃断崖重定位
    if (plan.useJetFirst && !this.usedJetThisTurn) {
      if (sim.weapon !== 'jetpack') {
        out.selectWeapon = 'jetpack';
        return out;
      }
      if (!actor.jetpack) {
        out.toggleJet = true;
        return out;
      }
      this.jetTimer -= dt;
      const jx = plan.jetTargetX ?? 0;
      const jy = plan.jetTargetY ?? actor.y + 5;
      out.moveX = jx > actor.x + 0.5 ? 1 : jx < actor.x - 0.5 ? -1 : 0;
      out.aimY = actor.y < jy ? 1 : -0.2;
      const nearGoal = Math.abs(actor.x - jx) < 1.6 && sim.terrain.surfaceY(actor.x) > sim.waterY + 0.8;
      if (this.jetTimer <= 0 || actor.fuel < 15 || nearGoal) {
        this.usedJetThisTurn = true;
        out.toggleJet = true;
        // 落地后重新规划主武器攻击
        this.plan = this.buildPlan(sim, actor, false, true);
        this.walkTimer = 0.6;
      }
      return out;
    }

    if (actor.jetpack) {
      out.toggleJet = true;
      return out;
    }

    // 等待喷气后平稳落地
    if (!actor.grounded) {
      return out;
    }

    // 3. 适度走位到理想射击点（避开水面与地雷）
    if (this.walkTimer > 0 && Math.abs(actor.x - plan.standX) > 0.38 && sim.weapon !== 'airstrike') {
      this.walkTimer -= dt;
      const dir: 1 | -1 = plan.standX > actor.x ? 1 : -1;
      if (this.isSafeStep(sim, actor, dir)) {
        out.moveX = dir;
        if (Math.abs(actor.x - this.stuckX) < 0.04) {
          this.stuckT += dt;
          if (this.stuckT > 0.22 && this.isSafeJump(sim, actor, dir)) {
            out.jump = true;
            this.stuckT = 0;
          }
        } else {
          this.stuckX = actor.x;
          this.stuckT = 0;
        }
        return out;
      } else {
        this.walkTimer = 0;
      }
    }

    // 4. 切换目标武器
    if (sim.weapon !== plan.weapon && !(sim.weapon === 'shotgun' && sim.shotsLeft === 1)) {
      if (sim.canUse(actor.team, plan.weapon)) {
        out.selectWeapon = plan.weapon;
        return out;
      } else {
        plan.weapon = sim.fallbackWeaponFor(actor.team);
      }
    }

    // 5. 调整朝向（非空袭武器通过微步转向）
    if (plan.weapon !== 'airstrike' && actor.facing !== plan.facing && !sim.charging) {
      out.moveX = plan.facing * 0.05;
      return out;
    }

    // 6. 调整副选项（手雷/破片/香蕉引信秒数 / 空袭方向与信标）
    if (FUSE_WEAPONS.has(plan.weapon) && plan.grenadeFuse && sim.grenadeFuse !== plan.grenadeFuse) {
      out.cycleOption = true;
      return out;
    }
    if (plan.weapon === 'airstrike') {
      if (plan.strikeDir && sim.strikeDir !== plan.strikeDir) {
        out.cycleOption = true;
        return out;
      }
      if (plan.targetX !== undefined) {
        out.targetX = plan.targetX;
      }
    }

    // 7. 平滑旋转仰角
    if (
      plan.weapon !== 'dynamite' &&
      plan.weapon !== 'airstrike' &&
      plan.weapon !== 'sheep' &&
      plan.weapon !== 'firepunch' &&
      plan.weapon !== 'girder' &&
      plan.weapon !== 'teleport' &&
      plan.weapon !== 'drill' &&
      plan.weapon !== 'parachute'
    ) {
      const diff = plan.aim - actor.aim;
      if (Math.abs(diff) > 0.032 && !sim.charging) {
        out.aimY = clamp(diff * 4.5, -1, 1);
        return out;
      }
    }

    // 8. 蓄力推进或瞬发开火
    const spec = WEAPONS[plan.weapon];
    if (spec.charge) {
      const targetPower = clamp(plan.power, 0.08, 1);
      if (!sim.charging) {
        out.charging = true;
        return out;
      }
      if (sim.charge + dt * CHARGE_RATE < targetPower) {
        out.charging = true;
        return out;
      }
      out.charging = false;
      out.fireRelease = true;
      out.firePower = targetPower;
      return out;
    } else {
      out.fireRelease = true;
      out.firePower = 1;
      return out;
    }
  }

  /** 撤离阶段：主动远离身边的雷管/延时雷/地雷；若放出暴走自爆鸡，抵近敌人时智能手动引爆！ */
  private thinkRetreat(sim: Sim, actor: Worm, dt: number): TurnIntent {
    const out = blankIntent();

    // 若己方有正在奔跑的暴走自爆鸡，评估此刻手动引爆得分是否足够高且不误伤自己
    const mySheep = sim.projs.find((p) => p.kind === 'sheep' && p.ownerId === actor.id);
    if (mySheep && mySheep.maxFuse - mySheep.fuse > 0.35) {
      const sp = WEAPONS.sheep;
      const blastScore = this.scoreBlastAt(
        sim,
        actor,
        mySheep.x,
        mySheep.y + 0.18,
        sp.radius * SIM_CFG.blastScale,
        sp.dmg,
        sp.knock,
        actor.x,
        actor.y
      );
      if (blastScore >= 38) {
        out.fireRelease = true;
        out.firePower = 1;
        return out;
      }
    }

    let threatX: number | null = null;
    let minD = 7.5;

    for (const p of sim.projs) {
      const d = Math.hypot(p.x - actor.x, p.y - actor.y);
      if (d < minD) {
        minD = d;
        threatX = p.x;
      }
    }
    for (const m of sim.mines) {
      if (!m.alive || !m.triggered) continue;
      const d = Math.hypot(m.x - actor.x, m.y - actor.y);
      if (d < minD) {
        minD = d;
        threatX = m.x;
      }
    }

    if (threatX === null) return out;

    let dir: 1 | -1 = actor.x >= threatX ? 1 : -1;
    if (!this.isSafeStep(sim, actor, dir)) {
      const alt: 1 | -1 = dir === 1 ? -1 : 1;
      if (minD < 3.2 && this.isSafeStep(sim, actor, alt)) {
        dir = alt;
      } else if (minD < 2.5 && this.isSafeJump(sim, actor, dir)) {
        out.moveX = dir;
        out.jump = true;
        return out;
      } else {
        return out;
      }
    }

    out.moveX = dir;
    if (actor.grounded) {
      if (Math.abs(actor.x - this.stuckX) < 0.04) {
        this.stuckT += dt;
        if (this.stuckT > 0.18 && this.isSafeJump(sim, actor, dir)) {
          out.jump = true;
          this.stuckT = 0;
        }
      } else {
        this.stuckX = actor.x;
        this.stuckT = 0;
      }
    }
    return out;
  }

  private isSafeStep(sim: Sim, actor: Worm, dir: 1 | -1): boolean {
    const nx = actor.x + dir * 0.9;
    if (Math.abs(nx) > sim.terrain.halfW - 1.2) return false;
    // 检查前方脚下是否有高出水面陆地（允许向下落 <= 2.8m 的安全矮阶台）
    let hasGround = false;
    for (let dy = 0.7; dy >= -2.6; dy -= 0.35) {
      if (sim.terrain.solidWorld(nx, actor.y + dy) && actor.y + dy > sim.waterY + 0.35) {
        hasGround = true;
        break;
      }
    }
    if (!hasGround) return false;
    for (const m of sim.mines) {
      if (m.alive && !m.triggered && Math.hypot(m.x - nx, m.y - actor.y) < 1.75) {
        return false;
      }
    }
    return true;
  }

  private isSafeJump(sim: Sim, actor: Worm, dir: 1 | -1): boolean {
    for (const dist of [1.8, 2.8, 3.6]) {
      const lx = actor.x + dir * dist;
      if (Math.abs(lx) > sim.terrain.halfW - 1.2) continue;
      const sy = sim.terrain.surfaceY(lx);
      if (sy > sim.waterY + 0.5 && Math.abs(sy - actor.y) < 3.5) {
        return true;
      }
    }
    return false;
  }

  /** 供双盲齐射（wego）模式同步解算电脑方当前角色的即时开火方案 */
  planInstantShot(sim: Sim, actor: Worm): AiPlan {
    return this.buildPlan(sim, actor, false, true);
  }

  /** 综合评估全部可用武器与试射弹道，挑出最高收益方案 */
  private buildPlan(
    sim: Sim,
    actor: Worm,
    forceShotgun = false,
    forbidJet = false
  ): AiPlan {
    const enemies = sim.worms.filter((w) => w.alive && w.team !== actor.team);
    const defaultWep: WeaponId = sim.fallbackWeaponFor(actor.team);
    if (enemies.length === 0) {
      return {
        weapon: defaultWep,
        facing: actor.facing,
        aim: 0.4,
        power: 0.5,
        standX: actor.x,
        score: 0,
      };
    }

    const candidates: AiPlan[] = [];

    // 0. 若身旁 3.2m 内有可安全到达的明牌神装或就绪奇观机关，优先微移站位顺手拾取/激活
    let bonusStandX = actor.x;
    let bestPoiVal = 0;
    for (const l of sim.groundLoots) {
      if (!l.alive) continue;
      const dx = l.x - actor.x;
      const dy = Math.abs(l.y - actor.y);
      if (Math.abs(dx) <= 3.2 && dy <= 1.4) {
        const v = (l.tier === 'gold' ? 3 : l.tier === 'purple' ? 2 : 1) / (0.6 + Math.abs(dx));
        if (v > bestPoiVal) {
          bestPoiVal = v;
          bonusStandX = l.x;
        }
      }
    }
    for (const g of sim.gadgets) {
      if (g.usesLeft <= 0 || g.cooldown > 0) continue;
      const dx = g.x - actor.x;
      const dy = Math.abs(g.y - actor.y);
      if (Math.abs(dx) <= 3.2 && dy <= 1.4) {
        const v = 2.6 / (0.6 + Math.abs(dx));
        if (v > bestPoiVal) {
          bestPoiVal = v;
          bonusStandX = g.x;
        }
      }
    }
    // 若对手身处明显高台，优先考虑用猎枪远程打爆地图上的就绪反转机关！
    if (sim.canUse(actor.team, 'shotgun') && enemies.some((e) => e.y > actor.y + 1.8)) {
      for (const g of sim.gadgets) {
        if (g.usesLeft <= 0 || g.cooldown > 0) continue;
        const dx = g.x - actor.x;
        const dy = g.y + 0.55 - (actor.y + 0.55);
        const dist = Math.hypot(dx, dy);
        if (dist > 2.0 && dist < 24) {
          const ux = dx / dist;
          const uy = dy / dist;
          const ray = sim.terrain.raycast(actor.x + ux * 0.55, actor.y + 0.55 + uy * 0.55, ux, uy, dist - 0.55);
          if (!ray.hit) {
            candidates.push({
              weapon: 'shotgun',
              facing: dx >= 0 ? 1 : -1,
              aim: clamp(Math.atan2(dy, Math.abs(dx)), -1.1, 1.35),
              power: 0.5,
              standX: bonusStandX,
              score: 68 + (sim.aiSkill > 0.7 ? 24 : 0),
            });
          }
        }
      }
    }
    void bonusStandX;
    const standOffsets =
      forceShotgun || forbidJet || sim.moveStyle === 'sling' ? [0] : [0, -1.5, 1.5];
    const standPositions: number[] = [];
    for (const off of standOffsets) {
      const sx = actor.x + off;
      if (off === 0) {
        standPositions.push(actor.x);
      } else {
        const dir: 1 | -1 = off > 0 ? 1 : -1;
        if (this.isSafeStep(sim, actor, dir)) {
          standPositions.push(sx);
        }
      }
    }

    if (forceShotgun) {
      this.evalShotgun(sim, actor, enemies, standPositions, candidates, true);
      if (candidates.length > 0) {
        candidates.sort((a, b) => b.score - a.score);
        return this.applySkillNoise(sim, candidates[0]);
      }
      // 无直射角时朝最近敌人方向轰开掩体墙
      const nearest = this.nearestEnemy(actor, enemies);
      const dx = nearest.x - actor.x;
      const dy = nearest.y - actor.y;
      const facing: 1 | -1 = dx >= 0 ? 1 : -1;
      const aim = clamp(Math.atan2(dy, Math.max(0.5, Math.abs(dx))), -1.0, 1.2);
      return {
        weapon: 'shotgun',
        facing,
        aim,
        power: 1,
        standX: actor.x,
        score: 5,
      };
    }

    // 1. 贴脸近战与自走宠物评估：全垒棒、火焰升龙翅、嗤火大雷管、暴走自爆鸡
    if (
      sim.canUse(actor.team, 'bat') ||
      sim.canUse(actor.team, 'firepunch') ||
      sim.canUse(actor.team, 'dynamite') ||
      sim.canUse(actor.team, 'sheep')
    ) {
      this.evalBatAndDynamite(sim, actor, enemies, candidates);
    }

    // 2. 露天残血或扎堆评估：呼啸空投雨
    if (sim.canUse(actor.team, 'airstrike')) {
      this.evalAirstrike(sim, actor, enemies, candidates);
    }

    // 3. 无遮挡精准双响：双响破墙铳
    if (sim.canUse(actor.team, 'shotgun')) {
      this.evalShotgun(sim, actor, enemies, standPositions, candidates, false);
    }

    // 4. 网格真弹道试射：火箭筒、破片菠萝弹、散花香蕉弹、跳跳延时雷、圣光金鸭蛋、汽油燃烧瓶
    let fallbackBreakWall: AiPlan | null = null;
    if (
      sim.canUse(actor.team, 'bazooka') ||
      sim.canUse(actor.team, 'cluster') ||
      sim.canUse(actor.team, 'banana') ||
      sim.canUse(actor.team, 'grenade') ||
      sim.canUse(actor.team, 'holy') ||
      sim.canUse(actor.team, 'petrol')
    ) {
      for (const sx of standPositions) {
        const sy = offSurfaceY(sim, actor, sx);
        fallbackBreakWall = this.evalBallisticWeapons(
          sim,
          actor,
          sx,
          sy,
          enemies,
          candidates,
          fallbackBreakWall
        );
      }
    }

    candidates.sort((a, b) => b.score - a.score);
    const best = candidates[0];

    // 5. 若被深坑高墙完全封死且有喷气包，先喷气飞向高台再进攻
    if (
      (!best || best.score < 12) &&
      !forbidJet &&
      sim.canUse(actor.team, 'jetpack')
    ) {
      const nearest = this.nearestEnemy(actor, enemies);
      const hw = sim.terrain.halfW;
      const midX = clamp((actor.x + nearest.x) * 0.5, -hw + 4.5, hw - 4.5);
      const surfMid = sim.terrain.surfaceY(midX);
      const jetX = surfMid > sim.waterY + 1 ? midX : clamp(nearest.x - Math.sign(nearest.x - actor.x || 1) * 4.5, -hw + 4.5, hw - 4.5);
      return {
        weapon: 'bazooka',
        facing: nearest.x >= actor.x ? 1 : -1,
        aim: 0.4,
        power: 0.65,
        standX: actor.x,
        useJetFirst: true,
        jetTargetX: jetX,
        jetTargetY: Math.max(actor.y + 5.5, nearest.y + 3.5),
        score: 30,
      };
    }

    if (best && best.score > 4) {
      return this.applySkillNoise(sim, best);
    }

    if (fallbackBreakWall) {
      return this.applySkillNoise(sim, fallbackBreakWall);
    }

    const target = this.nearestEnemy(actor, enemies);
    const facing: 1 | -1 = target.x >= actor.x ? 1 : -1;
    return {
      weapon: defaultWep,
      facing,
      aim: 0.65,
      power: 0.72,
      standX: actor.x,
      targetX: target.x,
      score: 1,
    };
  }

  private evalBatAndDynamite(
    sim: Sim,
    actor: Worm,
    enemies: Worm[],
    out: AiPlan[]
  ): void {
    for (const e of enemies) {
      const dist = Math.hypot(e.x - actor.x, e.y - actor.y);
      if (dist <= 3.1 && Math.abs(e.y - actor.y) < 1.5) {
        const dirToEnemy: 1 | -1 = e.x >= actor.x ? 1 : -1;
        const canWalkClose =
          dist <= 1.85 || this.isSafeStep(sim, actor, dirToEnemy);
        if (!canWalkClose) continue;
        const standX =
          dist <= 1.85 ? actor.x : e.x - dirToEnemy * 1.25;

        // 评估棒球棍击飞落水
        if (sim.canUse(actor.team, 'bat')) {
          for (const aim of [0.38, 0.58, 0.78]) {
            const kdx = dirToEnemy * Math.cos(aim) * 22;
            const kdy = Math.sin(aim) * 22;
            const drowns = this.willKnockIntoWater(sim, e.x, e.y + 0.15, kdx, kdy);
            const score = 36 + (e.hp <= 30 ? 42 : 0) + (drowns ? 115 : 18);
            out.push({
              weapon: 'bat',
              facing: dirToEnemy,
              aim,
              power: 1,
              standX,
              score,
            });
          }
        }

        // 评估火焰升龙翅（近身或头顶薄顶棚挑飞！）
        if (sim.canUse(actor.team, 'firepunch') && dist <= 2.35) {
          const drowns = this.willKnockIntoWater(sim, e.x, e.y + 0.2, dirToEnemy * 7.4, 16.5);
          const score = 38 + (e.hp <= 34 ? 44 : 0) + (drowns ? 98 : 20);
          out.push({
            weapon: 'firepunch',
            facing: dirToEnemy,
            aim: 0.9,
            power: 1,
            standX,
            score,
          });
        }

        // 评估脚底放雷管并反向撤离
        const escapeDir: 1 | -1 = dirToEnemy === 1 ? -1 : 1;
        if (
          sim.canUse(actor.team, 'dynamite') &&
          this.hasEscapeRunway(sim, standX, actor.y, escapeDir)
        ) {
          const score =
            this.scoreBlastAt(
              sim,
              actor,
              standX + dirToEnemy * 0.3,
              actor.y + 0.2,
              WEAPONS.dynamite.radius * SIM_CFG.blastScale,
              WEAPONS.dynamite.dmg,
              WEAPONS.dynamite.knock,
              standX + escapeDir * 5.2,
              actor.y
            ) + 18;
          if (score > 45) {
            out.push({
              weapon: 'dynamite',
              facing: dirToEnemy,
              aim: 0,
              power: 1,
              standX,
              score,
            });
          }
        }
      }
    }

    // 评估暴走自爆鸡：中近距离同一水平带存在连续地形时放出自走冲锋！
    if (sim.canUse(actor.team, 'sheep')) {
      for (const e of enemies) {
        const dx = e.x - actor.x;
        const absDx = Math.abs(dx);
        if (absDx >= 3.0 && absDx <= 11.5 && Math.abs(e.y - actor.y) <= 2.4) {
          const dir: 1 | -1 = dx >= 0 ? 1 : -1;
          if (this.hasEscapeRunway(sim, actor.x, actor.y, dir)) {
            const sp = WEAPONS.sheep;
            const sc = this.scoreBlastAt(
              sim,
              actor,
              e.x,
              e.y + 0.3,
              sp.radius * SIM_CFG.blastScale,
              sp.dmg,
              sp.knock,
              actor.x,
              actor.y
            );
            if (sc > 40) {
              out.push({
                weapon: 'sheep',
                facing: dir,
                aim: 0,
                power: 1,
                standX: actor.x,
                score: sc - 4,
              });
            }
          }
        }
      }
    }
  }

  private hasEscapeRunway(sim: Sim, x0: number, y0: number, dir: 1 | -1): boolean {
    for (const d of [1.5, 3.0, 4.4]) {
      const tx = x0 + dir * d;
      if (Math.abs(tx) > sim.terrain.halfW - 1.5) return false;
      const sy = sim.terrain.surfaceY(tx);
      if (sy <= sim.waterY + 0.4 || sy > y0 + 1.5) return false;
    }
    return true;
  }

  private evalAirstrike(
    sim: Sim,
    actor: Worm,
    enemies: Worm[],
    out: AiPlan[]
  ): void {
    const spec = WEAPONS.airstrike;
    for (const e of enemies) {
      for (const strikeDir of [1, -1] as const) {
        const vx = strikeDir * 7.5;
        const vy = -20.68;
        // 逆向从敌人头顶朝高空射线检查是否被顶棚遮挡
        const skyCheck = sim.terrain.raycast(
          e.x,
          e.y + 0.9,
          -vx,
          -vy,
          24
        );
        if (skyCheck.hit) continue;

        let totalScore = this.scoreBlastAt(
          sim,
          actor,
          e.x,
          e.y + 0.4,
          spec.radius * SIM_CFG.blastScale * 1.35,
          spec.dmg * 1.45,
          spec.knock,
          actor.x,
          actor.y
        );
        if (e.hp <= 42) totalScore += 32;
        out.push({
          weapon: 'airstrike',
          facing: strikeDir,
          aim: 0,
          power: 1,
          standX: actor.x,
          strikeDir,
          targetX: e.x,
          score: totalScore,
        });
      }
    }
  }

  private evalShotgun(
    sim: Sim,
    actor: Worm,
    enemies: Worm[],
    standPositions: number[],
    out: AiPlan[],
    singleShot: boolean
  ): void {
    const spec = WEAPONS.shotgun;
    for (const sx of standPositions) {
      const sy = offSurfaceY(sim, actor, sx);
      for (const e of enemies) {
        const dx = e.x - sx;
        const dy = e.y + 0.5 - (sy + 0.55);
        const dist = Math.hypot(dx, dy);
        if (dist > 25 || dist < 0.6) continue;
        const facing: 1 | -1 = dx >= 0 ? 1 : -1;
        const aim = Math.atan2(dy, Math.abs(dx));
        if (aim < -1.18 || aim > 1.45) continue;

        const ux = facing * Math.cos(aim);
        const uy = Math.sin(aim);
        const ox = sx + ux * 0.42;
        const oy = sy + 0.55;
        const ray = sim.terrain.raycast(ox, oy, ux, uy, dist);
        if (ray.hit && ray.dist < dist - 0.75) continue;

        // 检查射线上是否误中友军
        let hitsAlly = false;
        for (const w of sim.worms) {
          if (!w.alive || w.team !== actor.team || w.id === actor.id) continue;
          const proj = (w.x - ox) * ux + (w.y + 0.5 - oy) * uy;
          if (proj > 0.2 && proj < dist - 0.3) {
            const perp = Math.hypot(
              w.x - (ox + ux * proj),
              w.y + 0.5 - (oy + uy * proj)
            );
            if (perp < 0.55) {
              hitsAlly = true;
              break;
            }
          }
        }
        if (hitsAlly) continue;

        const mult = singleShot ? 1.0 : 1.75; // 第一枪成功往往能连补第二枪
        const drowns = this.willKnockIntoWater(
          sim,
          e.x,
          e.y + 0.15,
          ux * spec.knock,
          Math.max(3.2, uy * spec.knock + 3.0)
        );
        const dmgVal = Math.min(e.hp, spec.dmg * mult);
        const killBonus = e.hp <= spec.dmg * (singleShot ? 1 : 2) ? 38 : 0;
        const score = dmgVal + killBonus + (drowns ? 75 : 8);
        out.push({
          weapon: 'shotgun',
          facing,
          aim,
          power: 1,
          standX: sx,
          score,
        });
      }
    }
  }

  private evalBallisticWeapons(
    sim: Sim,
    actor: Worm,
    sx: number,
    sy: number,
    enemies: Worm[],
    out: AiPlan[],
    bestFallback: AiPlan | null
  ): AiPlan | null {
    const angles = [-0.45, -0.15, 0.12, 0.34, 0.55, 0.76, 0.98, 1.18, 1.35];
    const powers = [0.22, 0.38, 0.54, 0.72, 0.9];
    const canBazooka = sim.canUse(actor.team, 'bazooka');
    const canCluster = sim.canUse(actor.team, 'cluster');
    const canBanana = sim.canUse(actor.team, 'banana');
    const canGrenade = sim.canUse(actor.team, 'grenade');
    const canHoly = sim.canUse(actor.team, 'holy');
    const canPetrol = sim.canUse(actor.team, 'petrol');

    // 朝向剪枝：风力非强逆风时，若全部敌人都在一侧 > 4.5m 外，跳过完全朝反向大海盲射的数百条弹道
    let hasLeft = Math.abs(sim.wind) > 0.35;
    let hasRight = hasLeft;
    if (!hasLeft) {
      for (const e of enemies) {
        if (e.x <= sx + 4.5) hasLeft = true;
        if (e.x >= sx - 4.5) hasRight = true;
      }
    }
    const facings: Array<-1 | 1> = hasLeft && hasRight ? [-1, 1] : hasLeft ? [-1] : [1];

    for (const facing of facings) {
      for (const aim of angles) {
        const ux = facing * Math.cos(aim);
        const uy = Math.sin(aim);
        const ox = sx + ux * 0.45;
        const oy = sy + 0.55;

        for (const power of powers) {
          // 1) 火箭筒试射
          const hitR = canBazooka
            ? this.traceProj(
                sim,
                actor.id,
                ox,
                oy,
                ux,
                uy,
                power,
                WEAPONS.bazooka,
                0
              )
            : null;
          if (hitR) {
            const sc = this.scoreBlastAt(
              sim,
              actor,
              hitR.x,
              hitR.y,
              WEAPONS.bazooka.radius * SIM_CFG.blastScale,
              WEAPONS.bazooka.dmg,
              WEAPONS.bazooka.knock,
              sx,
              sy
            );
            if (sc > 5) {
              out.push({
                weapon: 'bazooka',
                facing,
                aim,
                power,
                standX: sx,
                score: sc,
              });
            } else if (
              Math.hypot(hitR.x - sx, hitR.y - sy) > 3.8
            ) {
              // 破墙兜底评分：落点越贴近敌虫且不炸自己分越高
              let minEnemyD = 999;
              for (const e of enemies) {
                const d = Math.hypot(hitR.x - e.x, hitR.y - (e.y + 0.5));
                if (d < minEnemyD) minEnemyD = d;
              }
              const wallScore = 4 - minEnemyD * 0.08;
              if (!bestFallback || wallScore > bestFallback.score) {
                bestFallback = {
                  weapon: 'bazooka',
                  facing,
                  aim,
                  power,
                  standX: sx,
                  score: wallScore,
                };
              }
            }
          }

          // 2) 汽油燃烧瓶试射（直击封区灼烧+引燃油桶）
          if (canPetrol && aim > -0.1) {
            const hitP = this.traceProj(sim, actor.id, ox, oy, ux, uy, power, WEAPONS.petrol, 0);
            if (hitP && Math.hypot(hitP.x - sx, hitP.y - sy) > 4.2) {
              const sc = this.scoreBlastAt(
                sim,
                actor,
                hitP.x,
                hitP.y,
                WEAPONS.petrol.radius * SIM_CFG.blastScale * 1.65,
                WEAPONS.petrol.dmg + 26,
                WEAPONS.petrol.knock,
                sx,
                sy
              );
              if (sc > 18) {
                out.push({
                  weapon: 'petrol',
                  facing,
                  aim,
                  power,
                  standX: sx,
                  score: sc - 2,
                });
              }
            }
          }
        }

        // 3) 延时弹跳手雷 / 破片菠萝弹 / 正宗高弹跳香蕉弹 / 圣光金鸭蛋试射（采用真实弧面法线反射）
        if (canGrenade || canCluster || canBanana || canHoly) {
          for (const power of [0.34, 0.6, 0.86]) {
            if (canGrenade) {
              for (const fuse of [2, 3, 4]) {
                const hitG = this.traceProj(sim, actor.id, ox, oy, ux, uy, power, WEAPONS.grenade, fuse);
                if (hitG) {
                  const sc = this.scoreBlastAt(
                    sim,
                    actor,
                    hitG.x,
                    hitG.y,
                    WEAPONS.grenade.radius * SIM_CFG.blastScale,
                    WEAPONS.grenade.dmg,
                    WEAPONS.grenade.knock,
                    sx,
                    sy
                  );
                  if (sc > 12) {
                    out.push({
                      weapon: 'grenade',
                      facing,
                      aim,
                      power,
                      standX: sx,
                      grenadeFuse: fuse,
                      score: sc - 2,
                    });
                  }
                }
              }
            }
            if (canCluster && aim > 0.1) {
              for (const fuse of [2, 3]) {
                const hitC = this.traceProj(sim, actor.id, ox, oy, ux, uy, power, WEAPONS.cluster, fuse);
                if (hitC && Math.hypot(hitC.x - sx, hitC.y - sy) > 4.8) {
                  const sc = this.scoreBlastAt(
                    sim,
                    actor,
                    hitC.x,
                    hitC.y,
                    WEAPONS.cluster.radius * SIM_CFG.blastScale * 1.55,
                    WEAPONS.cluster.dmg * 1.65,
                    WEAPONS.cluster.knock,
                    sx,
                    sy
                  );
                  if (sc > 24) {
                    out.push({
                      weapon: 'cluster',
                      facing,
                      aim,
                      power,
                      standX: sx,
                      grenadeFuse: fuse,
                      score: sc,
                    });
                  }
                }
              }
            }
            if (canBanana && aim > 0.25) {
              const hitB = this.traceProj(sim, actor.id, ox, oy, ux, uy, power, WEAPONS.banana, 3);
              if (hitB && Math.hypot(hitB.x - sx, hitB.y - sy) > 5.8) {
                const sc = this.scoreBlastAt(
                  sim,
                  actor,
                  hitB.x,
                  hitB.y,
                  WEAPONS.banana.radius * SIM_CFG.blastScale * 1.7,
                  WEAPONS.banana.dmg * 1.7,
                  WEAPONS.banana.knock,
                  sx,
                  sy
                );
                if (sc > 32) {
                  out.push({
                    weapon: 'banana',
                    facing,
                    aim,
                    power,
                    standX: sx,
                    grenadeFuse: 3,
                    score: sc,
                  });
                }
              }
            }
            if (canHoly && aim > 0.25) {
              const hitH = this.traceProj(sim, actor.id, ox, oy, ux, uy, power, WEAPONS.holy, 3.8);
              if (hitH && Math.hypot(hitH.x - sx, hitH.y - sy) > 6.8) {
                const sc = this.scoreBlastAt(
                  sim,
                  actor,
                  hitH.x,
                  hitH.y,
                  WEAPONS.holy.radius * SIM_CFG.blastScale,
                  WEAPONS.holy.dmg,
                  WEAPONS.holy.knock,
                  sx,
                  sy
                );
                if (sc > 48) {
                  out.push({
                    weapon: 'holy',
                    facing,
                    aim,
                    power,
                    standX: sx,
                    score: sc + 6,
                  });
                }
              }
            }
          }
        }
      }
    }

    return bestFallback;
  }

  /** 快速在地形网格上步进模拟抛射弹道（含风力、重力与真实 normalWorld 弧面法线弹跳） */
  private traceProj(
    sim: Sim,
    ownerId: number,
    ox: number,
    oy: number,
    ux: number,
    uy: number,
    power: number,
    spec: WeaponSpec,
    bounceFuse: number
  ): { x: number; y: number } | null {
    const spd = calcLaunchSpeed(spec, power);
    let x = ox;
    let y = oy;
    let vx = ux * spd;
    let vy = uy * spd;
    const stepDt = bounceFuse > 0 ? 1 / 30 : 0.05;
    const maxT = bounceFuse > 0 ? bounceFuse : 4.2;

    const grav = sim.effectiveGravity(spec.grav);
    const windAcc = sim.effectiveWindAccel();
    const bounceRest = spec.bounce ?? 0.6;
    const tangKeep = spec.id === 'banana' ? 0.9 : spec.id === 'holy' ? 0.72 : 0.82;
    for (let t = 0; t < maxT; t += stepDt) {
      vy -= grav * stepDt;
      vx += sim.wind * windAcc * spec.windK * stepDt;
      let nx = x + vx * stepDt;
      let ny = y + vy * stepDt;

      if (ny <= sim.waterY || Math.abs(nx) > sim.terrain.halfW + 10) {
        return null;
      }

      if (bounceFuse > 0) {
        if (sim.terrain.solidWorld(nx, ny)) {
          const { nx: gx, ny: gy } = sim.terrain.normalWorld((x + nx) * 0.5, (y + ny) * 0.5);
          const vn = vx * gx + vy * gy;
          if (vn < 0) {
            const tx = -gy;
            const ty = gx;
            const vt = vx * tx + vy * ty;
            const b = Math.abs(vn) > 1.3 ? bounceRest : 0.15;
            vx = -vn * b * gx + vt * tangKeep * tx;
            vy = -vn * b * gy + vt * tangKeep * ty;
          } else {
            vx = -vx * 0.5;
            vy = -vy * 0.5;
          }
          nx = x;
          ny = y;
          for (let k = 0; k < 8 && sim.terrain.solidWorld(nx, ny); k++) {
            nx += gx * 0.04;
            ny += gy * 0.04;
          }
        } else if (Math.abs(vy) < 0.7 && sim.terrain.solidWorld(nx, ny - 0.07)) {
          const { nx: gx, ny: gy } = sim.terrain.normalWorld(nx, ny - 0.04);
          vx += gx * 3.5 * stepDt;
          vx *= Math.max(0, 1 - (gy > 0.92 ? 6.5 : 2.5) * stepDt);
        }
        x = nx;
        y = ny;
      } else {
        if (sim.terrain.solidWorld(nx, ny)) {
          return { x, y };
        }
        if (t > 0.12) {
          for (const w of sim.worms) {
            if (!w.alive || w.id === ownerId) continue;
            const ddx = nx - w.x;
            const ddy = ny - (w.y + 0.5);
            if (ddx * ddx + ddy * ddy < 0.2304) {
              return { x: nx, y: ny };
            }
          }
          for (const b of sim.barrels) {
            if (!b.alive) continue;
            const ddx = nx - b.x;
            const ddy = ny - (b.y + 0.45);
            if (ddx * ddx + ddy * ddy < 0.2116) {
              return { x: nx, y: ny };
            }
          }
        }
        x = nx;
        y = ny;
      }
    }

    return bounceFuse > 0 ? { x, y } : null;
  }

  /** 评估在 (bx, by) 爆炸的综合战术得分 */
  private scoreBlastAt(
    sim: Sim,
    actor: Worm,
    bx: number,
    by: number,
    radius: number,
    maxDmg: number,
    maxKnock: number,
    selfX: number,
    selfY: number
  ): number {
    const hitR = radius * 1.18 + 0.35;
    const hitR2 = hitR * hitR;
    let score = 0;

    for (const w of sim.worms) {
      if (!w.alive) continue;
      const wx = w.id === actor.id ? selfX : w.x;
      const wy = (w.id === actor.id ? selfY : w.y) + 0.5;
      const ddx = wx - bx;
      const ddy = wy - by;
      const d2 = ddx * ddx + ddy * ddy;
      if (d2 >= hitR2) continue;
      const d = Math.sqrt(d2);

      const rawT = Math.max(0, 1 - d / hitR);
      const t = Math.pow(rawT, 1.12);
      const dmg = Math.max(1, Math.round(maxDmg * t));

      if (w.team !== actor.team) {
        score += Math.min(w.hp, dmg) * 1.15;
        if (dmg >= w.hp) {
          score += 42;
        } else {
          let nx = wx - bx;
          let ny = wy - (by - 0.35);
          const nl = Math.hypot(nx, ny) || 1;
          nx /= nl;
          ny = Math.max(0.32, ny / nl);
          const imp = maxKnock * (0.35 + 0.65 * t);
          if (this.willKnockIntoWater(sim, wx, wy, nx * imp, ny * imp)) {
            score += 92;
          }
        }
      } else {
        const mult = w.id === actor.id ? 2.6 : 2.1;
        score -= dmg * mult;
        if (dmg >= w.hp) score -= 180;
      }
    }

    // 引爆敌虫旁边的红油桶加分
    for (const b of sim.barrels) {
      if (!b.alive) continue;
      const d = Math.hypot(b.x - bx, b.y + 0.45 - by);
      if (d < hitR * 0.9) {
        for (const w of sim.worms) {
          if (!w.alive) continue;
          const wd = Math.hypot(w.x - b.x, w.y - b.y);
          if (wd < 3.6) {
            score += w.team !== actor.team ? 34 : -45;
          }
        }
      }
    }

    return score;
  }

  /** 预估击飞初速度是否会把目标送进海里 */
  private willKnockIntoWater(
    sim: Sim,
    x0: number,
    y0: number,
    vx0: number,
    vy0: number
  ): boolean {
    let x = x0;
    let y = y0;
    let vx = vx0;
    let vy = vy0;
    const dt = 0.06;
    const grav = sim.effectiveGravity(SIM_CFG.gravity);
    for (let t = 0; t < 2.8; t += dt) {
      vy -= grav * dt;
      const nx = x + vx * dt;
      const ny = y + vy * dt;
      if (ny <= sim.waterY) return true;
      if (sim.terrain.solidWorld(nx, ny)) return false;
      x = nx;
      y = ny;
    }
    return false;
  }

  private nearestEnemy(actor: Worm, enemies: Worm[]): Worm {
    let best = enemies[0];
    let bestD = Infinity;
    for (const e of enemies) {
      const d = Math.hypot(e.x - actor.x, e.y - actor.y);
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    return best;
  }

  /** 按关卡或全局 aiSkill 添加确定性微误差，既聪明自然又不死板 */
  private applySkillNoise(sim: Sim, plan: AiPlan): AiPlan {
    const err = Math.max(0, 1 - clamp(sim.aiSkill, 0, 1));
    if (err <= 0.001) return plan;
    if (
      plan.weapon === 'bazooka' ||
      plan.weapon === 'grenade' ||
      plan.weapon === 'cluster' ||
      plan.weapon === 'banana' ||
      plan.weapon === 'holy' ||
      plan.weapon === 'petrol'
    ) {
      plan.aim = clamp(plan.aim + sim.rng.range(-0.14, 0.14) * err, -1.18, 1.45);
      plan.power = clamp(plan.power + sim.rng.range(-0.16, 0.16) * err, 0.15, 1.0);
    } else if (plan.weapon === 'airstrike' && plan.targetX !== undefined) {
      plan.targetX = clamp(
        plan.targetX + sim.rng.range(-3.2, 3.2) * err,
        -sim.terrain.halfW + 2,
        sim.terrain.halfW - 2
      );
    }
    return plan;
  }
}

function offSurfaceY(sim: Sim, actor: Worm, sx: number): number {
  if (Math.abs(sx - actor.x) < 0.05) return actor.y;
  for (let dy = 0.75; dy >= -2.5; dy -= 0.25) {
    if (sim.terrain.solidWorld(sx, actor.y + dy)) {
      return Math.ceil((actor.y + dy) / 0.35) * 0.35;
    }
  }
  return actor.y;
}
