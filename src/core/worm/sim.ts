// 回合抛射物理核心模拟：8 种武器、虫体爬跳物理、风偏重力、油桶地雷空投、涨水决死与胜负判定
import { WormAi } from './ai';
import {
  HALF_W,
  SIM_CFG,
  WEAPON_IDS,
  WEAPONS,
  WIND_ACCEL,
  type WeaponId,
} from './data';
import { CALLOUTS, WORM_NAMES } from './names';
import { Rng } from './rng';
import { Terrain } from './terrain';

export type Phase = 'turn' | 'retreat' | 'settle' | 'over';
export type Mode = 'ai' | 'hotseat' | 'bot';

export interface Worm {
  id: number;
  team: 0 | 1;
  slot: number;
  hat: number;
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
}

export type ProjKind =
  | 'rocket'
  | 'grenade'
  | 'banana'
  | 'miniBanana'
  | 'dynamite'
  | 'missile';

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
}

export interface Barrel {
  id: number;
  x: number;
  y: number;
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
}

export type WormEv =
  | {
      type: 'boom';
      x: number;
      y: number;
      radius: number;
      power: number;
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
  | { type: 'hurt'; wormId: number; dmg: number; x: number; y: number }
  | { type: 'die'; wormId: number; x: number; y: number; drowned: boolean }
  | { type: 'splash'; x: number; y: number }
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
  toggleJet?: boolean;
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

export class Sim {
  seed: number;
  mode: Mode;
  terrain: Terrain;
  worms: Worm[];
  projs: Proj[];
  barrels: Barrel[];
  mines: Mine[];
  crates: Crate[];
  graves: Grave[];
  ammo: [Record<WeaponId, number>, Record<WeaponId, number>];
  phase: Phase;
  activeId: number;
  activeTeam: 0 | 1;
  weapon: WeaponId;
  grenadeFuse: number;
  strikeDir: 1 | -1;
  targetX: number;
  charge: number;
  charging: boolean;
  shotsLeft: number;
  turnTimer: number;
  round: number;
  totalTurns: number;
  wind: number;
  waterY: number;
  waterTargetY: number;
  winner: -1 | 0 | 1 | 2;
  matchTime: number;
  rng: Rng;

  private ai: WormAi;
  private nextEntityId = 1;
  private teamCursor: [number, number] = [0, -1];
  private settleCalmT = 0;
  private settleTotalT = 0;
  private nonChargeConsumed = false;
  private jetActivatedThisTurn = false;
  private mineBeepAcc = new Map<number, number>();
  private lastPusher = new Map<number, number>();
  private pendingEvents: WormEv[] = [];

  constructor(seed: number, mode: Mode = 'ai') {
    this.seed = seed | 0;
    this.mode = mode;
    this.rng = new Rng(this.seed ^ 0x27d4eb2d);
    this.terrain = new Terrain(this.seed);
    this.ai = new WormAi();

    this.worms = [];
    this.projs = [];
    this.barrels = [];
    this.mines = [];
    this.crates = [];
    this.graves = [];
    this.ammo = [makeTeamAmmo(), makeTeamAmmo()];

    this.waterY = 2.1;
    this.waterTargetY = 2.1;
    this.round = 1;
    this.totalTurns = 1;
    this.wind = clamp(this.rng.range(-1, 1), -1, 1) * SIM_CFG.maxWind;
    this.winner = -1;
    this.matchTime = 0;

    this.spawnWorms();
    this.spawnBarrelsAndMines();

    this.activeTeam = 0;
    this.activeId = this.worms[0]?.id ?? 0;
    this.phase = 'turn';
    this.weapon = 'bazooka';
    this.grenadeFuse = WEAPONS.grenade.fuse ?? 3;
    this.strikeDir = 1;
    this.targetX = this.findInitialTargetX(0);
    this.charge = 0;
    this.charging = false;
    this.shotsLeft = 2;
    this.turnTimer = SIM_CFG.turnSec;
  }

  get activeWorm(): Worm | null {
    const w = this.worms[this.activeId];
    return w && w.alive ? w : null;
  }

  canUse(team: 0 | 1, w: WeaponId): boolean {
    if (WEAPONS[w].ammo < 0) return true;
    if (
      w === 'jetpack' &&
      this.jetActivatedThisTurn &&
      this.activeTeam === team &&
      (this.activeWorm?.fuel ?? 0) > 0
    ) {
      return true;
    }
    return this.ammo[team][w] > 0;
  }

  ammoLeft(team: 0 | 1, w: WeaponId): number {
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
    const kind: 'heal' | 'ammo' = this.rng.chance(0.45) ? 'heal' : 'ammo';
    const finiteWeapons: WeaponId[] = ['banana', 'dynamite', 'airstrike', 'jetpack'];
    const weapon = kind === 'ammo' ? this.rng.pick(finiteWeapons) : undefined;
    const crate: Crate = {
      id: this.nextEntityId++,
      kind,
      weapon,
      x,
      y: 27.2,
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

    if (
      this.weapon === 'bazooka' ||
      this.weapon === 'grenade' ||
      this.weapon === 'banana'
    ) {
      const p = clamp(
        power ?? (this.charging ? Math.max(0.16, this.charge) : 0.56),
        0.08,
        1
      );
      const spd = spec.speedMin + p * (spec.speedMax - spec.speedMin);
      let x = ox;
      let y = oy;
      let vx = dx * spd;
      let vy = dy * spd;

      for (let i = 0; i < steps; i++) {
        pts.push({ x, y });
        vy -= spec.grav * dt;
        vx += this.wind * WIND_ACCEL * spec.windK * dt;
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

    return pts;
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
          intent.jump ||
          intent.backflip ||
          intent.toggleJet ||
          intent.cycleOption ||
          intent.selectWeapon !== undefined ||
          intent.targetX !== undefined ||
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
            fireRelease: false,
            firePower: intent.firePower,
            targetX: intent.targetX,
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
      this.handleTurnInput(dt, intent, evs);
    } else if (this.phase === 'retreat') {
      this.handleRetreatInput(dt, intent, evs);
    }

    // 3. 更新抛射物、油桶、地雷、补给箱与全部虫体物理
    this.stepProjs(dt, evs);
    this.stepBarrels(dt, evs);
    this.stepMines(dt, evs);
    this.stepCrates(dt, evs);
    this.stepWorms(dt, evs);

    // 4. 阶段计时与流转
    if (this.phase === 'turn') {
      const actor = this.activeWorm;
      if (!actor || !actor.alive) {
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
          this.fireActiveWeapon(actor, Math.max(0.15, this.charge), evs);
        } else {
          actor.jetpack = false;
          this.enterSettle();
        }
      }
    } else if (this.phase === 'retreat') {
      const actor = this.activeWorm;
      this.turnTimer -= dt;
      if (!actor || !actor.alive || actor.sliding || this.hasTeamWiped()) {
        this.enterSettle();
        return;
      }
      // 若无飞行弹体/倒计时炸药与激活地雷，缩短撤离等待让节奏利落
      const hasLiveExplosive =
        this.projs.length > 0 || this.mines.some((m) => m.alive && m.triggered);
      if (!hasLiveExplosive && this.turnTimer > 0.35) {
        this.turnTimer = 0.35;
      }
      if (this.turnTimer <= 0) {
        this.enterSettle();
      }
    } else if (this.phase === 'settle') {
      this.settleTotalT += dt;
      const busy =
        this.projs.length > 0 ||
        this.worms.some((w) => w.alive && (!w.grounded || w.sliding)) ||
        this.mines.some(
          (m) => m.alive && (m.triggered || Math.hypot(m.vx, m.vy) > 0.25)
        ) ||
        Math.abs(this.waterY - this.waterTargetY) > 0.02;

      if (!busy || this.settleTotalT > 10.0) {
        this.settleCalmT += dt;
        if (this.settleCalmT >= 0.24 || this.settleTotalT > 10.0) {
          this.finishTurnOrMatch(evs);
        }
      } else {
        this.settleCalmT = 0;
      }
    }
  }

  private handleTurnInput(dt: number, intent: TurnIntent, evs: WormEv[]): void {
    const w = this.activeWorm;
    if (!w) return;

    // 切换武器（猎枪已开第一发且剩 1 发时锁定猎枪完成二连射）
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
        if (this.weapon !== 'jetpack' && w.jetpack) {
          w.jetpack = false;
        }
        if (this.weapon === 'airstrike') {
          this.targetX = this.findInitialTargetX(w.team);
        }
      }
    }

    // 副按钮调节（手雷引信 1..5 秒 / 空袭轰炸方向）
    if (intent.cycleOption) {
      if (this.weapon === 'grenade') {
        this.grenadeFuse = (this.grenadeFuse % 5) + 1;
      } else if (this.weapon === 'airstrike') {
        this.strikeDir = this.strikeDir === 1 ? -1 : 1;
      }
    }

    // 空袭目标横坐标设定
    if (intent.targetX !== undefined) {
      this.targetX = clamp(intent.targetX, -HALF_W + 2, HALF_W - 2);
    }

    // 喷气背囊快捷开关
    if (intent.toggleJet) {
      this.toggleJetpack(w, evs);
    }

    // 喷气背囊飞行操控（不结束回合）
    if (w.jetpack) {
      if (Math.abs(intent.moveX) > 0.01) {
        w.facing = intent.moveX > 0 ? 1 : -1;
        w.vx = clamp(w.vx + intent.moveX * 22 * dt, -8.5, 8.5);
      } else {
        w.vx *= Math.max(0, 1 - 3.5 * dt);
      }

      const thrustUp = intent.aimY > 0.05 || intent.jump;
      if (thrustUp) {
        w.vy = clamp(w.vy + 32 * dt, -6.0, 9.0);
      } else if (intent.aimY < -0.1) {
        w.vy = clamp(w.vy - 10 * dt, -8.0, 8.0);
      } else {
        // 悬停微降
        w.vy = clamp(w.vy + (SIM_CFG.gravity * 0.65) * dt, -3.5, 8.0);
      }
      w.grounded = false;

      const burn =
        (Math.abs(intent.moveX) > 0.05 || thrustUp ? 22 : 8) * dt;
      w.fuel = Math.max(0, w.fuel - burn);
      if (w.fuel <= 0) {
        w.jetpack = false;
      }
    } else if (!w.sliding) {
      // 常规地面操控
      if (this.weapon === 'airstrike') {
        if (Math.abs(intent.moveX) > 0.01 && intent.targetX === undefined) {
          this.targetX = clamp(
            this.targetX + intent.moveX * 14 * dt,
            -HALF_W + 2,
            HALF_W - 2
          );
        }
      } else if (!this.charging) {
        this.applyWalkAndJump(w, dt, intent, evs);
      }

      if (Math.abs(intent.aimY) > 0.005) {
        w.aim = clamp(w.aim + intent.aimY * 1.75 * dt, AIM_MIN, AIM_MAX);
      }
    }

    // 武器蓄力与开火处理
    const spec = WEAPONS[this.weapon];
    if (spec.charge) {
      if (intent.fireRelease) {
        const p = clamp(
          intent.firePower > 0 ? intent.firePower : Math.max(0.12, this.charge),
          0.08,
          1
        );
        this.charging = false;
        this.charge = 0;
        this.fireActiveWeapon(w, p, evs);
      } else if (intent.charging && this.canUse(w.team, this.weapon)) {
        this.charging = true;
        this.charge = Math.min(1, this.charge + 0.78 * dt);
        if (this.charge >= 1) {
          this.charging = false;
          this.charge = 0;
          this.fireActiveWeapon(w, 1, evs);
        }
      } else if (this.charging && !intent.charging) {
        const p = clamp(Math.max(0.12, this.charge), 0.08, 1);
        this.charging = false;
        this.charge = 0;
        this.fireActiveWeapon(w, p, evs);
      }
    } else {
      // 非蓄力武器：支持点按立即触发，且同一次按住松开不重复开火
      if (!intent.charging && !intent.fireRelease) {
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
    if (!w || w.sliding) return;
    w.jetpack = false;
    this.applyWalkAndJump(w, dt, intent, evs);
  }

  private applyWalkAndJump(
    w: Worm,
    dt: number,
    intent: TurnIntent,
    evs: WormEv[]
  ): void {
    if (Math.abs(intent.moveX) > 0.01) {
      w.facing = intent.moveX > 0 ? 1 : -1;
      if (w.grounded) {
        const stepX = w.x + clamp(intent.moveX, -1, 1) * 3.6 * dt;
        if (!this.wormCollides(stepX, w.y)) {
          w.x = stepX;
          // 顺滑贴合圆弧弹坑下坡与矮阶
          let snapped = false;
          for (let drop = 0.03; drop <= 0.72; drop += 0.03) {
            if (this.wormCollides(w.x, w.y - drop)) {
              w.y = w.y - drop + 0.03;
              snapped = true;
              break;
            }
          }
          if (!snapped && !this.wormHasGround(w.x, w.y)) {
            w.grounded = false;
          }
        } else {
          // 顺滑攀爬圆弧弹坑斜壁与 <= 0.72m 的矮台阶
          for (let climb = 0.03; climb <= 0.76; climb += 0.03) {
            if (
              !this.wormCollides(w.x, w.y + climb) &&
              !this.wormCollides(stepX, w.y + climb)
            ) {
              w.x = stepX;
              w.y = w.y + climb;
              break;
            }
          }
        }
      } else {
        // 空中微调水平控制
        w.vx = clamp(w.vx + intent.moveX * 6.5 * dt, -9, 9);
      }
    }

    if (w.grounded) {
      if (intent.backflip) {
        w.vx = -w.facing * 2.3;
        w.vy = 11.2;
        w.grounded = false;
        evs.push({ type: 'jump', wormId: w.id, backflip: true });
      } else if (intent.jump) {
        w.vx = w.facing * 5.2;
        w.vy = 8.4;
        w.grounded = false;
        evs.push({ type: 'jump', wormId: w.id, backflip: false });
      }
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
        w.grounded = false;
        w.vy = Math.max(w.vy, 2.5);
      }
      return;
    }
    if (!this.canUse(w.team, 'jetpack')) return;
    this.consumeAmmo(w.team, 'jetpack');
    this.jetActivatedThisTurn = true;
    w.fuel = 100;
    w.jetpack = true;
    w.grounded = false;
    w.vy = Math.max(w.vy, 3.8);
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

  private consumeAmmo(team: 0 | 1, weapon: WeaponId): void {
    if (WEAPONS[weapon].ammo > 0 && this.ammo[team][weapon] > 0) {
      this.ammo[team][weapon]--;
    }
  }

  /** 执行当前武器开火 */
  private fireActiveWeapon(w: Worm, power: number, evs: WormEv[]): void {
    const weapon = this.weapon;
    if (weapon === 'jetpack') {
      this.toggleJetpack(w, evs);
      return;
    }
    if (!this.canUse(w.team, weapon)) return;

    w.jetpack = false;
    const spec = WEAPONS[weapon];
    const dx = w.facing * Math.cos(w.aim);
    const dy = Math.sin(w.aim);
    const muzzleX = w.x + dx * 0.44;
    const muzzleY = w.y + 0.55;

    if (weapon === 'bazooka' || weapon === 'grenade' || weapon === 'banana') {
      this.consumeAmmo(w.team, weapon);
      const spd = spec.speedMin + power * (spec.speedMax - spec.speedMin);
      const kind: ProjKind =
        weapon === 'bazooka'
          ? 'rocket'
          : weapon === 'grenade'
            ? 'grenade'
            : 'banana';
      const fuse =
        weapon === 'grenade'
          ? this.grenadeFuse
          : weapon === 'banana'
            ? (spec.fuse ?? 2.2)
            : 14;
      this.projs.push({
        id: this.nextEntityId++,
        kind,
        x: muzzleX,
        y: muzzleY,
        vx: dx * spd,
        vy: dy * spd,
        fuse,
        maxFuse: fuse,
        spin: w.facing * 8,
        ownerId: w.id,
      });
      evs.push({
        type: 'fire',
        wormId: w.id,
        weapon,
        x: muzzleX,
        y: muzzleY,
        dx,
        dy,
        power,
      });
      this.enterRetreat();
      return;
    }

    if (weapon === 'dynamite') {
      this.consumeAmmo(w.team, 'dynamite');
      const fuse = spec.fuse ?? 4.0;
      this.projs.push({
        id: this.nextEntityId++,
        kind: 'dynamite',
        x: w.x + w.facing * 0.34,
        y: w.y + 0.14,
        vx: w.facing * 0.45,
        vy: 1.2,
        fuse,
        maxFuse: fuse,
        spin: 0,
        ownerId: w.id,
      });
      evs.push({
        type: 'fire',
        wormId: w.id,
        weapon: 'dynamite',
        x: w.x + w.facing * 0.34,
        y: w.y + 0.3,
        dx: w.facing,
        dy: 0,
        power: 1,
      });
      evs.push({ type: 'banner', text: CALLOUTS.retreat, tone: 'gold' });
      this.enterRetreat();
      return;
    }

    if (weapon === 'shotgun') {
      const maxDist = 26;
      const tHit = this.terrain.raycast(muzzleX, muzzleY, dx, dy, maxDist);
      let bestDist = tHit.hit ? tHit.dist : maxDist;
      let hitAnything = tHit.hit;

      // 检测射线上最近的敌我虫子与油桶
      for (const other of this.worms) {
        if (!other.alive || other.id === w.id) continue;
        const d = rayCircleHit(
          muzzleX,
          muzzleY,
          dx,
          dy,
          other.x,
          other.y + 0.5,
          0.46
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
          dy
        );
      }

      this.shotsLeft--;
      if (this.shotsLeft <= 0) {
        this.enterRetreat();
      } else {
        // 第一发后留在 turn，允许继续走位瞄准开第二枪
        this.turnTimer = Math.max(this.turnTimer, 6.0);
      }
      return;
    }

    if (weapon === 'bat') {
      // 确保挥棒带有上扬仰角，将目标痛快抽飞出抛物线
      let kdx = dx;
      let kdy = Math.max(dy, 0.28);
      const kl = Math.hypot(kdx, kdy) || 1;
      kdx /= kl;
      kdy /= kl;

      let hitWormCount = 0;
      for (const other of this.worms) {
        if (!other.alive || other.id === w.id) continue;
        const rx = other.x - w.x;
        const ry = other.y + 0.5 - (w.y + 0.5);
        const dist = Math.hypot(rx, ry);
        if (dist <= 1.95 && rx * w.facing >= -0.25) {
          hitWormCount++;
          this.damageWorm(other, spec.dmg, w.id, evs);
          if (other.alive) {
            other.vx = kdx * spec.knock;
            other.vy = Math.max(5.5, kdy * spec.knock);
            other.y += 0.12;
            other.grounded = false;
            other.sliding = true;
            other.jetpack = false;
            this.lastPusher.set(other.id, w.id);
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
          this.explode(b.x, b.y + 0.4, 2.75, 52, 16, w.id, evs);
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
      }
      this.enterRetreat();
      return;
    }

    if (weapon === 'airstrike') {
      this.consumeAmmo(w.team, 'airstrike');
      const vx = this.strikeDir * 7.5;
      const vy = -20.68; // 合速度 = 22 m/s
      const ty = Math.max(this.waterY, this.terrain.surfaceY(this.targetX));

      for (let i = 0; i < 4; i++) {
        const landX = this.targetX + (i - 1.5) * 2.1 * this.strikeDir;
        const y0 = 30 + i * 2.4;
        const fallH = Math.max(2, y0 - ty);
        const tFall = (-20.68 + Math.sqrt(20.68 * 20.68 + 2 * spec.grav * fallH)) / spec.grav;
        const windDrift = 0.5 * (this.wind * WIND_ACCEL * spec.windK) * tFall * tFall;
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
        });
      }

      evs.push({
        type: 'fire',
        wormId: w.id,
        weapon: 'airstrike',
        x: this.targetX,
        y: ty,
        dx: this.strikeDir,
        dy: -1,
        power: 1,
      });
      this.enterRetreat();
    }
  }

  private enterRetreat(): void {
    this.charging = false;
    this.charge = 0;
    this.phase = 'retreat';
    this.turnTimer = SIM_CFG.retreatSec;
  }

  private enterSettle(): void {
    this.charging = false;
    this.charge = 0;
    if (this.activeWorm) {
      this.activeWorm.jetpack = false;
    }
    this.phase = 'settle';
    this.settleCalmT = 0;
    this.settleTotalT = 0;
  }

  /** 更新全部飞行炮弹与延时炸药 */
  private stepProjs(dt: number, evs: WormEv[]): void {
    const spawned: Proj[] = [];

    for (let i = this.projs.length - 1; i >= 0; i--) {
      const p = this.projs[i];
      p.fuse -= dt;
      const age = p.maxFuse - p.fuse;

      const spec =
        p.kind === 'rocket'
          ? WEAPONS.bazooka
          : p.kind === 'grenade'
            ? WEAPONS.grenade
            : p.kind === 'banana' || p.kind === 'miniBanana'
              ? WEAPONS.banana
              : p.kind === 'dynamite'
                ? WEAPONS.dynamite
                : WEAPONS.airstrike;

      p.vy -= spec.grav * dt;
      p.vx += this.wind * WIND_ACCEL * spec.windK * dt;

      let nx = p.x + p.vx * dt;
      let ny = p.y + p.vy * dt;

      // 落海直接激起水花熄灭
      if (ny <= this.waterY) {
        evs.push({ type: 'splash', x: nx, y: this.waterY });
        this.projs.splice(i, 1);
        continue;
      }

      // 远超左右海界时落海激起水花移除，允许 y >= 28 高空自由抛射落回
      if (Math.abs(nx) > HALF_W + 85) {
        evs.push({ type: 'splash', x: clamp(nx, -HALF_W - 25, HALF_W + 25), y: this.waterY });
        this.projs.splice(i, 1);
        continue;
      }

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
            evs
          );
        }
        continue;
      }

      if (p.kind === 'grenade') {
        const preSpeed = Math.hypot(p.vx, p.vy);
        if (this.terrain.solidWorld(nx, ny)) {
          // 沿圆弧弹坑壁或岩面的连续外法线反射与滚动聚底
          const { nx: gx, ny: gy } = this.terrain.normalWorld(
            (p.x + nx) * 0.5,
            (p.y + ny) * 0.5
          );
          const vn = p.vx * gx + p.vy * gy;
          if (vn < 0) {
            const tx = -gy;
            const ty = gx;
            const vt = p.vx * tx + p.vy * ty;
            const bounce = Math.abs(vn) > 1.3 ? 0.58 : 0.15;
            p.vx = -vn * bounce * gx + vt * 0.82 * tx;
            p.vy = -vn * bounce * gy + vt * 0.82 * ty;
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
          // 在坑底顺坡缓慢停稳
          const { nx: gx, ny: gy } = this.terrain.normalWorld(nx, ny - 0.04);
          p.vx += gx * 3.5 * dt;
          p.vx *= Math.max(0, 1 - (gy > 0.92 ? 6.5 : 2.5) * dt);
        }
        p.x = nx;
        p.y = ny;
        p.spin = p.vx * 1.4;
        if (p.fuse <= 0) {
          this.projs.splice(i, 1);
          this.explode(
            p.x,
            p.y,
            spec.radius,
            spec.dmg,
            spec.knock,
            p.ownerId,
            evs
          );
        }
        continue;
      }

      // 火箭弹、香蕉母弹、小香蕉弹、空袭飞弹：碰撞地形或角色触发
      const canHitTerrain = p.kind !== 'miniBanana' || age > 0.11;
      const hitSolid = canHitTerrain && this.terrain.solidWorld(nx, ny);
      let hitEntity = false;
      if (age > 0.11) {
        for (const w of this.worms) {
          if (!w.alive) continue;
          if (w.id === p.ownerId && age < 0.25) continue;
          if (Math.hypot(nx - w.x, ny - (w.y + 0.5)) < 0.48) {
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
        this.projs.splice(i, 1);

        if (p.kind === 'banana') {
          this.explode(
            bx,
            by,
            spec.radius,
            spec.dmg,
            spec.knock,
            p.ownerId,
            evs
          );
          // 第一次触地或引信到时分裂出 5 颗扇形向上飞散的 miniBanana
          const fanOffsets = [-0.82, -0.41, 0, 0.41, 0.82];
          for (let k = 0; k < 5; k++) {
            const ang =
              Math.PI * 0.5 + fanOffsets[k] + this.rng.range(-0.05, 0.05);
            const spd = 8.4 + this.rng.range(0, 2.2);
            spawned.push({
              id: this.nextEntityId++,
              kind: 'miniBanana',
              x: bx,
              y: by + 0.36,
              vx: Math.cos(ang) * spd + p.vx * 0.16,
              vy: Math.abs(Math.sin(ang)) * spd + 1.5,
              fuse: 2.6,
              maxFuse: 2.6,
              spin: (k - 2) * 5,
              ownerId: p.ownerId,
            });
          }
        } else if (p.kind === 'miniBanana') {
          this.explode(bx, by, 1.75, 28, 10.5, p.ownerId, evs);
        } else {
          this.explode(
            bx,
            by,
            spec.radius,
            spec.dmg,
            spec.knock,
            p.ownerId,
            evs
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

  private stepBarrels(dt: number, evs: WormEv[]): void {
    for (const b of this.barrels) {
      if (!b.alive) continue;
      if (!this.terrain.solidWorld(b.x, b.y - 0.04)) {
        b.y -= 10 * dt;
        for (let k = 0; k < 20 && this.terrain.solidWorld(b.x, b.y); k++) {
          b.y += 0.025;
        }
      }
      if (b.y <= this.waterY) {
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
        m.vy -= SIM_CFG.gravity * dt;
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
        const nx = clamp(c.x + this.wind * 0.85 * dt, -HALF_W + 2, HALF_W - 2);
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
            w.hp = Math.min(125, w.hp + 35);
            w.maxHp = Math.max(w.maxHp, w.hp);
          } else if (c.weapon) {
            const add = c.weapon === 'dynamite' || c.weapon === 'airstrike' ? 1 : 2;
            this.ammo[w.team][c.weapon] += add;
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

  /** 更新全部虫体运动、落地坠伤与溺水检测 */
  private stepWorms(dt: number, evs: WormEv[]): void {
    for (const w of this.worms) {
      if (!w.alive) continue;
      if (w.hurtT > 0) w.hurtT = Math.max(0, w.hurtT - dt);

      this.depenetrateWorm(w);

      if (w.grounded && !w.jetpack) {
        if (!this.wormHasGround(w.x, w.y)) {
          w.grounded = false;
        } else {
          w.vx = 0;
          w.vy = 0;
        }
      }

      if (!w.grounded || w.jetpack) {
        if (!w.jetpack) {
          w.vy -= SIM_CFG.gravity * dt;
          if (w.sliding) {
            w.vx += this.wind * 1.4 * dt;
          }
        }

        // X 方向移动与碰撞
        const nx = w.x + w.vx * dt;
        if (!this.wormCollides(nx, w.y)) {
          w.x = nx;
        } else {
          if (w.sliding && Math.abs(w.vx) > 3.2) {
            w.vx = -w.vx * 0.38;
          } else {
            w.vx = 0;
          }
        }

        // Y 方向移动与落地判定（y >= 28 高空畅通无阻，受重力自然落回）
        const ny = w.y + w.vy * dt;
        if (!this.wormCollides(w.x, ny)) {
          w.y = ny;
        } else if (w.vy <= 0) {
          const impactVy = -w.vy;
          // 向上连续贴合弧形弹坑表面高度
          let snapY = ny;
          for (let k = 0; k < 28 && this.wormCollides(w.x, snapY); k++) {
            snapY += 0.025;
          }
          w.y = snapY;

          // 高处重摔扣血
          if (impactVy > 14.0 && !w.jetpack) {
            const fallDmg = Math.min(35, Math.max(1, Math.round((impactVy - 14.0) * 2.1)));
            const pusher = this.lastPusher.get(w.id) ?? -1;
            this.damageWorm(w, fallDmg, pusher, evs);
            if (!w.alive) continue;
          }

          if (w.sliding && Math.hypot(w.vx, impactVy) > 9.5) {
            w.vy = impactVy * 0.24;
            w.vx *= 0.58;
          } else {
            w.vy = 0;
            w.vx = 0;
            w.grounded = true;
            w.sliding = false;
            this.lastPusher.delete(w.id);
          }
        } else {
          // 顶撞岩洞天花板
          w.vy = 0;
        }
      }

      // 落入海水直接溺亡
      if (w.alive && w.y <= this.waterY) {
        w.alive = false;
        w.drowned = true;
        w.hp = 0;
        w.vx = 0;
        w.vy = 0;
        w.jetpack = false;
        w.sliding = false;

        const killerId = this.lastPusher.get(w.id);
        if (killerId !== undefined && killerId >= 0) {
          const killer = this.worms[killerId];
          if (killer && killer.team !== w.team) {
            killer.kills++;
          }
        }
        evs.push({ type: 'splash', x: w.x, y: this.waterY });
        evs.push({ type: 'die', wormId: w.id, x: w.x, y: this.waterY, drowned: true });
      }
    }
  }

  /** 执行爆炸挖坑、虫体伤害击飞与油桶/地雷链式反应 */
  private explode(
    bx: number,
    by: number,
    baseRadius: number,
    maxDmg: number,
    maxKnock: number,
    ownerId: number,
    evs: WormEv[],
    dirBiasX = 0,
    dirBiasY = 0
  ): void {
    const queue: Array<{
      x: number;
      y: number;
      r: number;
      dmg: number;
      knock: number;
      bx: number;
      by: number;
    }> = [
      {
        x: bx,
        y: by,
        r: baseRadius * SIM_CFG.blastScale,
        dmg: maxDmg,
        knock: maxKnock,
        bx: dirBiasX,
        by: dirBiasY,
      },
    ];

    while (queue.length > 0) {
      const cur = queue.shift()!;
      const cut = this.terrain.carve(cur.x, cur.y, cur.r);
      evs.push({
        type: 'boom',
        x: cur.x,
        y: cur.y,
        radius: cur.r,
        power: clamp(cur.dmg / 75, 0.2, 1.2),
        chips: cut.chips,
      });

      const hitR = cur.r * 1.18 + 0.35;

      // 伤害并击飞虫子
      for (const w of this.worms) {
        if (!w.alive) continue;
        const wx = w.x;
        const wy = w.y + 0.5;
        const d = Math.hypot(wx - cur.x, wy - cur.y);

        if (d < hitR) {
          const t = Math.pow(Math.max(0, 1 - d / hitR), 0.78);
          const dmg = Math.max(1, Math.round(cur.dmg * t));
          this.damageWorm(w, dmg, ownerId, evs);

          if (w.alive) {
            let nx = wx - cur.x + cur.bx * 0.6;
            let ny = wy - (cur.y - 0.36) + cur.by * 0.4;
            const nl = Math.hypot(nx, ny) || 1;
            nx /= nl;
            ny = Math.max(0.32, ny / nl);
            const n2 = Math.hypot(nx, ny) || 1;
            nx /= n2;
            ny /= n2;

            const imp = cur.knock * (0.35 + 0.65 * t);
            w.vx += nx * imp;
            w.vy = Math.max(w.vy + ny * imp, 3.2);
            w.y += 0.08;
            w.grounded = false;
            w.sliding = true;
            w.jetpack = false;
            if (ownerId >= 0) {
              this.lastPusher.set(w.id, ownerId);
            }
          }
        } else if (d < hitR + 1.8) {
          // 唤醒弹坑边缘虫体使其自然落入新坑面
          w.grounded = false;
        }
      }

      // 冲击波推飞并触发地雷
      for (const m of this.mines) {
        if (!m.alive) continue;
        const d = Math.hypot(m.x - cur.x, m.y + 0.2 - cur.y);
        if (d < hitR) {
          const t = Math.max(0.25, 1 - d / hitR);
          let nx = m.x - cur.x;
          let ny = m.y + 0.3 - (cur.y - 0.3);
          const nl = Math.hypot(nx, ny) || 1;
          nx /= nl;
          ny = Math.max(0.35, ny / nl);
          m.vx += nx * cur.knock * 0.75 * t;
          m.vy = Math.max(m.vy + ny * cur.knock * 0.75 * t, 3.0);
          if (!m.triggered) {
            m.triggered = true;
            m.fuse = 0.85;
          }
        }
      }

      // 链式引爆油桶
      for (const b of this.barrels) {
        if (!b.alive) continue;
        const d = Math.hypot(b.x - cur.x, b.y + 0.45 - cur.y);
        if (d < hitR) {
          const dmg = Math.max(10, Math.round(cur.dmg * (1 - d / hitR)));
          b.hp -= dmg;
          if (b.hp <= 0) {
            b.alive = false;
            queue.push({
              x: b.x,
              y: b.y + 0.4,
              r: 2.75 * SIM_CFG.blastScale,
              dmg: 52,
              knock: 16,
              bx: 0,
              by: 0,
            });
          }
        }
      }

      // 炸毁波及的木箱
      for (const c of this.crates) {
        if (!c.alive) continue;
        if (Math.hypot(c.x - cur.x, c.y + 0.35 - cur.y) < cur.r * 0.95) {
          c.alive = false;
        }
      }
    }
  }

  private damageWorm(victim: Worm, dmg: number, attackerId: number, evs: WormEv[]): void {
    if (!victim.alive || dmg <= 0) return;
    const actual = Math.min(victim.hp, dmg);
    victim.hp -= actual;
    victim.hurtT = 0.45;

    if (attackerId >= 0) {
      const atk = this.worms[attackerId];
      if (atk && atk.team !== victim.team) {
        atk.damageDealt += actual;
      }
    }

    evs.push({
      type: 'hurt',
      wormId: victim.id,
      dmg: actual,
      x: victim.x,
      y: victim.y + 0.9,
    });

    if (victim.hp <= 0) {
      victim.hp = 0;
      victim.alive = false;
      victim.drowned = false;
      victim.jetpack = false;
      victim.sliding = false;
      victim.vx = 0;
      victim.vy = 0;

      if (attackerId >= 0) {
        const atk = this.worms[attackerId];
        if (atk && atk.team !== victim.team) {
          atk.kills++;
        }
      }

      const gy = Math.max(this.waterY, this.terrain.surfaceY(victim.x) || victim.y);
      this.graves.push({
        x: victim.x,
        y: Math.min(victim.y + 0.7, gy),
        team: victim.team,
        hat: victim.hat,
      });

      evs.push({
        type: 'die',
        wormId: victim.id,
        x: victim.x,
        y: victim.y,
        drowned: false,
      });
    }
  }

  private hasTeamWiped(): boolean {
    let a0 = 0,
      a1 = 0;
    for (const w of this.worms) {
      if (!w.alive) continue;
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

    // 轮换下一队与队内下一只存活虫子
    const nextTeam: 0 | 1 = this.activeTeam === 0 ? 1 : 0;
    if (nextTeam === 0) {
      this.round++;
      // 决死回合起每轮自动涨水
      if (this.round >= SIM_CFG.suddenRound) {
        this.triggerWaterRise();
        if (this.pendingEvents.length > 0) {
          evs.push(...this.pendingEvents);
          this.pendingEvents.length = 0;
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
    } else if (this.round >= SIM_CFG.suddenRound + 3) {
      // 超长残局加速涨水，杜绝无限僵局
      this.triggerWaterRise();
      if (this.pendingEvents.length > 0) {
        evs.push(...this.pendingEvents);
        this.pendingEvents.length = 0;
      }
    }

    this.activeTeam = nextTeam;
    this.totalTurns++;

    // 在该队 4 个槽位里轮询下一只存活虫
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

    this.activeId = chosen.id;
    this.phase = 'turn';
    this.shotsLeft = 2;
    this.charge = 0;
    this.charging = false;
    this.nonChargeConsumed = false;
    this.jetActivatedThisTurn = false;
    this.turnTimer = SIM_CFG.turnSec;
    if (!this.canUse(nextTeam, this.weapon) || this.weapon === 'jetpack') {
      this.weapon = 'bazooka';
    }
    this.targetX = this.findInitialTargetX(nextTeam);

    // 刷新回合风力
    this.wind =
      clamp(this.wind * 0.35 + this.rng.range(-0.95, 0.95), -1, 1) *
      SIM_CFG.maxWind;

    evs.push({
      type: 'turn',
      wormId: chosen.id,
      team: nextTeam,
      round: this.round,
      wind: this.wind,
    });
  }

  private wormCollides(x: number, y: number): boolean {
    const ys = [y + 0.06, y + 0.46, y + 0.86];
    const xs = [x - WORM_R, x, x + WORM_R];
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) {
        if (this.terrain.solidWorld(xs[j], ys[i])) return true;
      }
    }
    return false;
  }

  private wormHasGround(x: number, y: number): boolean {
    const gy = y - 0.06;
    return (
      this.terrain.solidWorld(x - WORM_R, gy) ||
      this.terrain.solidWorld(x, gy) ||
      this.terrain.solidWorld(x + WORM_R, gy)
    );
  }

  private depenetrateWorm(w: Worm): void {
    if (!this.wormCollides(w.x, w.y)) return;
    for (let dy = 0.04; dy <= 0.84; dy += 0.04) {
      if (!this.wormCollides(w.x, w.y + dy)) {
        w.y += dy;
        return;
      }
    }
    for (const dx of [-0.25, 0.25, -0.5, 0.5]) {
      if (!this.wormCollides(w.x + dx, w.y)) {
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

    // 按从左到右分成 8 个扇区，交错排布 [0,1,0,1,1,0,1,0] 使两队穿插对峙
    const zoneTeams: Array<0 | 1> = [0, 1, 0, 1, 1, 0, 1, 0];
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

    for (let z = 0; z < 8; z++) {
      const z0 = -24 + z * 6.0;
      const z1 = z0 + 6.0;
      const inZone = candidates.filter(
        (c) =>
          c.x >= z0 &&
          c.x < z1 &&
          usedPts.every((u) => Math.hypot(u.x - c.x, u.y - c.y) >= 2.6)
      );
      let pt: { x: number; y: number };
      if (inZone.length > 0) {
        pt = this.rng.pick(inZone);
      } else {
        const avail = candidates.filter((c) =>
          usedPts.every((u) => Math.hypot(u.x - c.x, u.y - c.y) >= 2.2)
        );
        pt =
          avail.length > 0
            ? avail[Math.min(avail.length - 1, Math.floor((z / 8) * avail.length))]
            : { x: -18 + z * 5, y: Math.max(5.6, this.terrain.surfaceY(-18 + z * 5)) };
      }
      usedPts.push(pt);
      pickedByTeam[zoneTeams[z]].push(pt);
    }

    this.worms = [];
    let idCounter = 0;
    for (const team of [0, 1] as const) {
      for (let slot = 0; slot < 4; slot++) {
        const pt = pickedByTeam[team][slot];
        const facing: 1 | -1 = pt.x <= 0 ? 1 : -1;
        this.worms.push({
          id: idCounter++,
          team,
          slot,
          hat: slot,
          name: WORM_NAMES[team][slot] ?? `虫兵${slot + 1}`,
          x: pt.x,
          y: pt.y,
          vx: 0,
          vy: 0,
          facing,
          aim: 0.35,
          hp: 100,
          maxHp: 100,
          alive: true,
          drowned: false,
          grounded: true,
          sliding: false,
          jetpack: false,
          fuel: 0,
          hurtT: 0,
          kills: 0,
          damageDealt: 0,
        });
      }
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

    const barrelCount = this.rng.int(3, 5);
    for (const p of pts) {
      if (this.barrels.length >= barrelCount) break;
      if (occupied.some((o) => Math.hypot(o.x - p.x, o.y - p.y) < 2.3)) continue;
      this.barrels.push({
        id: this.nextEntityId++,
        x: p.x,
        y: p.y,
        hp: 30,
        alive: true,
      });
      occupied.push(p);
    }

    const mineCount = this.rng.int(3, 4);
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

  private findInitialTargetX(team: 0 | 1): number {
    const enemy = this.worms.find((w) => w.alive && w.team !== team);
    return enemy ? clamp(enemy.x, -HALF_W + 2, HALF_W - 2) : 0;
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
