// 总导演 WormShow：驱动确定性物理规则层 Sim、装配 2.5D 体素礁岛 ArenaView 与软萌虫兵 WormActor、
// 调度正面微俯智能跟随镜头、合成键鼠/触屏/手柄三端操控、引爆打击感特效与层叠音效、暴露 window.__dh 验收接口。
import * as THREE from 'three';
import { V3, R, onUpdate, scene, camera, view } from '../engine/world';
import { hitstop, shake, clock, damp, clamp } from '../engine/clock';
import { CAM } from '../engine/gfx';
import { addDebris, floor, debrisHooks } from '../engine/prims';
import { GRADE } from '../look/post';
import { PX, setPixel } from '../look/pixel';
import { UiLayer } from '../ui3d/layer';
import { fxImpact, fxFlare, fxSparks, fxRing, fxSmoke, fxGlow, fxHeal, trailSeg } from '../fx/fx';
import { popPix } from '../v2/pix';
import type { Platform } from '../../platform/index';
import { dh } from '../../debug/dh';

import {
  HALF_W,
  WEAPON_IDS,
  WEAPONS,
  type WeaponId,
  type BiomeId,
} from '../../core/worm/data';
import {
  TITLE,
  TITLES,
  TEAM_NAMES,
  WEAPON_TEXT,
  BIOME_NAME,
  CALLOUTS,
} from '../../core/worm/names';
import {
  Sim,
  emptyIntent,
  type Mode,
  type WormEv,
  type TurnIntent,
  type Proj,
  type ProjKind,
} from '../../core/worm/sim';

import { buildProjMesh } from './weapons3d';
import { buildArenaView, type ArenaView } from './arenaView';
import { WormActor, AimGuide } from './wormActor';
import { WormHud } from './hud';
import { WormResult } from './result';
import { TUNE, syncSim } from './tune';
import { installWormTune, refreshWormTune } from './tunePanel';
import { WormInput } from './input';
import { WormSfx } from './sfx';

const BIOME_CHIPS: Record<BiomeId, [number, number, number]> = {
  meadow: [0x58ba48, 0x9c6d43, 0x4b535e],
  rust: [0x8c99a6, 0xa84c32, 0x3b434d],
  magma: [0x3b3342, 0x703942, 0xc84626],
};

interface ProjVisual {
  root: THREE.Group;
  kind: ProjKind;
  prev: THREE.Vector3;
  smokeT: number;
}

function disposeProjGroup(g: THREE.Group): void {
  g.removeFromParent();
  g.traverse(obj => {
    const m = obj as THREE.Mesh;
    if (m.isMesh && m.geometry && !m.geometry.userData?.shared) {
      m.geometry.dispose();
    }
  });
}

export class WormShow {
  L = new UiLayer();
  inp = new WormInput();
  sfx = new WormSfx();
  hud: WormHud;
  result: WormResult;

  sim!: Sim;
  arenaView!: ArenaView;
  aimGuide!: AimGuide;
  actors = new Map<number, WormActor>();
  private projViews = new Map<number, ProjVisual>();

  private seed = 101;
  private humanMode: 'ai' | 'hotseat' = 'ai';
  private botOn = false;
  private overviewOn = false;
  private lastTerrainVer = -1;

  // 智能镜头状态与拖拽巡看状态
  private camX = 0;
  private camY = 9;
  private camZ = TUNE.camZ;
  private kickVel = V3();
  private panActive = false;
  private panX = 0;
  private panY = 9;
  private panPointerId = -1;
  private panStartX = 0;
  private panStartY = 0;
  private panLastX = 0;
  private panLastY = 0;
  private panMoved = 0;
  private beaconFocusT = 0;
  private boomHoldT = 0;
  private boomHoldX = 0;
  private boomHoldY = 8;

  // 操控辅助缓存
  private chargeHoldPower = 0;
  private pendingTargetX: number | null = null;
  private lastCountdownSec = -1;
  private endT = -1;

  // 顶部中央像素横幅
  private banner = {
    text: '',
    sub: '',
    t: 0,
    life: 0,
    col: '#fff5dc',
    small: false,
  };

  constructor(private platform: Platform, getPerfText?: () => string) {
    this.hud = new WormHud(this.L, {
      onSelectWeapon: w => {
        this.inp.triggerSelectWeapon(w);
        this.hud.toggleCrate(false);
        this.sfx.equip(1.2);
      },
      onCycleOption: () => {
        this.inp.triggerCycleOption();
      },
      onToggleOverview: () => {
        this.setOverview(!this.overviewOn);
      },
      onJump: () => {
        this.inp.triggerJump();
      },
      onBackflip: () => {
        this.inp.triggerBackflip();
      },
    });
    this.result = new WormResult(this.L);

    // 碎石落到礁石台面上弹跳并伴随清脆碎砾声
    floor.at = (x: number, z: number) => {
      if (!this.sim) return 0;
      return Math.abs(z) < 1.1 ? Math.max(this.sim.waterY, this.sim.terrain.surfaceY(x)) : this.sim.waterY;
    };
    debrisHooks.bounce = (v: number) => {
      if (v > 0.35 && Math.random() < 0.25) this.sfx.uiTap(1.7 + Math.random() * 0.4, 0.12 * v);
    };

    platform.onPointer(ev => {
      this.sfx.unlock();
      this.onPointer(ev.type, (ev as { id?: number }).id ?? 0, ev.x, ev.y);
    });
    platform.onResize(() => this.layout());

    if (typeof window !== 'undefined') {
      const unlockOnce = () => this.sfx.unlock();
      window.addEventListener('pointerdown', unlockOnce, { passive: true });
      window.addEventListener('keydown', unlockOnce);
      window.addEventListener(
        'wheel',
        e => {
          if (this.endT >= 0) return;
          if (Math.abs(e.deltaY) < 4) return;
          this.setOverview(e.deltaY > 0);
        },
        { passive: true },
      );
    }

    installWormTune(
      [
        {
          label: () =>
            `画面风格：${!PX.on ? '高清 LowPoly (MSAA)' : PX.size === 1 ? '高清 1x 体素' : `复古 ${PX.size}x 像素`}`,
          run: () => {
            if (!PX.on) {
              setPixel(true, 1);
              try { localStorage.setItem('worm.px', '1'); } catch { /* ignore */ }
            } else if (PX.size === 1) {
              setPixel(true, 2);
              try { localStorage.setItem('worm.px', '2'); } catch { /* ignore */ }
            } else {
              setPixel(false);
              try { localStorage.setItem('worm.px', 'off'); } catch { /* ignore */ }
            }
            this.applyLookGrade();
          },
        },
        {
          label: () => `电脑代打观战：${this.botOn ? '开' : '关'}`,
          run: () => {
            this.setBot(!this.botOn);
          },
        },
        {
          label: () => `对战模式：${this.humanMode === 'hotseat' ? '双人同屏热座' : '单机打电脑'}`,
          run: () => {
            this.setHotseat(this.humanMode !== 'hotseat');
          },
        },
        {
          label: () => '新的一局（换一座礁岛）',
          run: () => {
            this.start(Math.floor(1 + Math.random() * 999999));
          },
        },
        {
          label: () => '补满全武器弹药',
          run: () => {
            this.sim.refillAllAmmo();
            this.sfx.equip(1.35);
            this.say('全队弹药补满', '军火木箱已装满各型重火器', 1.8, '#ffd978', true);
          },
        },
        {
          label: () => '立即空投补给箱',
          run: () => {
            this.dropCrateNow();
          },
        },
        {
          label: () => '立即触发海水上涨',
          run: () => {
            this.waterRiseNow();
          },
        },
      ],
      getPerfText,
    );

    this.installDh();
    this.layout();

    const qs = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;
    const seedParam = qs?.get('seed');
    if (qs?.has('hotseat')) this.humanMode = 'hotseat';
    this.botOn = !!qs?.has('bot');
    const initSeed = seedParam && /^\d+$/.test(seedParam) ? Number(seedParam) : Math.floor(1 + Math.random() * 999999);

    this.start(initSeed, this.botOn ? 'bot' : this.humanMode);
    onUpdate((dt, rdt) => this.frame(dt, rdt));
  }

  layout(): void {
    const s = this.platform.canvasSize();
    const dpr = Math.min(this.platform.dpr(), 2);
    this.L.resize(s.w, s.h, dpr);
    this.hud.layout(s.w, s.h);
  }

  // ---------------------------------------------------------------- 对局生命周期
  start(seed: number, mode?: Mode): void {
    this.seed = Math.max(1, Math.floor(seed));
    if (mode) {
      if (mode === 'bot') {
        this.botOn = true;
      } else {
        this.botOn = false;
        this.humanMode = mode;
      }
    }
    const effectiveMode: Mode = this.botOn ? 'bot' : this.humanMode;

    // 清理上一局的 3D 实体
    for (const a of this.actors.values()) {
      a.dispose();
      a.root.removeFromParent();
    }
    this.actors.clear();
    for (const pv of this.projViews.values()) disposeProjGroup(pv.root);
    this.projViews.clear();
    if (this.aimGuide) {
      this.aimGuide.dispose();
      this.aimGuide.root.removeFromParent();
    }
    if (this.arenaView) {
      this.arenaView.dispose();
      this.arenaView.root.removeFromParent();
    }

    syncSim();
    this.sim = new Sim(this.seed, effectiveMode);
    this.lastTerrainVer = this.sim.terrain.version;

    this.arenaView = buildArenaView(this.sim);
    if (!this.arenaView.root.parent) scene.add(this.arenaView.root);

    this.aimGuide = new AimGuide();
    if (!this.aimGuide.root.parent) scene.add(this.aimGuide.root);

    for (const w of this.sim.worms) {
      const actor = new WormActor(w);
      if (!actor.root.parent) scene.add(actor.root);
      actor.sync(w, this.sim, 0, clock.time);
      this.actors.set(w.id, actor);
    }

    // 初始化状态与镜头位置（首帧直接对准行动虫，绝不黑屏或生硬飞入）
    this.result.hide();
    this.hud.on = true;
    this.hud.toggleCrate(false);
    this.setOverview(false, true);
    this.panActive = false;
    this.panPointerId = -1;
    this.chargeHoldPower = 0;
    this.pendingTargetX = null;
    this.beaconFocusT = 0;
    this.boomHoldT = 0;
    this.lastCountdownSec = -1;
    this.endT = -1;
    this.inp.latchFire();
    this.applyLookGrade();
    GRADE.flash = 0;
    GRADE.desat = 0;

    const aw = this.sim.activeWorm ?? this.sim.worms[0];
    if (aw) {
      this.camX = clamp(aw.x + aw.facing * 1.8, -HALF_W, HALF_W);
      this.camY = clamp(aw.y + 1.4, this.sim.waterY + 2, 26);
    } else {
      this.camX = 0;
      this.camY = 9.5;
    }
    this.camZ = TUNE.camZ;
    this.applyCameraImmediate();
    this.syncCameraMatrixNow();
    this.arenaView.sync(this.sim, clock.time, this.camX, this.camY);
    this.aimGuide.sync(this.sim, clock.time);

    const biomeTitle = BIOME_NAME[this.sim.terrain.biome] ?? '';
    this.say(TITLE, `${biomeTitle} · ${TITLES[0][1]}`, 2.8, '#fff5dc');
    refreshWormTune();
  }

  /** 首帧 WebGL 管线与 FBO 稳定后清空 UiText 缓存键并重设开场横幅计时，避免首帧静态 Canvas 纹理丢失 */
  onFirstFrameReady(): void {
    this.L.resize(this.L.w, this.L.h, this.L.dpr);
    if (this.banner.life > 0) this.banner.t = 0.16;
  }

  /** 调校高清 Low-Poly / 体素渲染色调：去除暗角遮罩，保持干净通透光感与适度轮廓线 */
  private applyLookGrade(): void {
    GRADE.vig = 0.06;
    PX.vig = 0.08;
    GRADE.ink = 0.4;
    GRADE.exposure = 1.02;
    GRADE.sat = 1.14;
    GRADE.bloomStrength = 0.58;
    GRADE.bloomRadius = 0.48;
    GRADE.bloomThreshold = 1.08;
  }

  private setOverview(on: boolean, silent = false): void {
    this.overviewOn = on;
    this.hud.overviewOn = on;
    if (on) this.panActive = false;
    if (!silent) this.sfx.uiTap(on ? 0.88 : 1.18, 0.42);
  }

  private setBot(on: boolean): void {
    this.botOn = on;
    this.sim.mode = on ? 'bot' : this.humanMode;
    if (on) {
      this.hud.toggleCrate(false);
      this.panActive = false;
    }
    this.say(on ? '电脑代打观战' : '玩家接管指挥', on ? '双方小队由电脑自动对轰' : '', 1.6, '#ffd978', true);
    refreshWormTune();
  }

  private setHotseat(on: boolean): void {
    this.humanMode = on ? 'hotseat' : 'ai';
    this.botOn = false;
    this.sim.mode = this.humanMode;
    this.say(
      on ? '双人同屏热座' : '单机迎战电脑',
      on ? '赤盔队与苍镜队轮流执掌火炮' : '你指挥赤盔队，迎战电脑苍镜队',
      1.9,
      on ? '#7ccbff' : '#ff8572',
      true,
    );
    refreshWormTune();
  }

  /** 当前行动虫是否由本地人类玩家操控 */
  private isHumanTurn(): boolean {
    if (!this.sim || this.sim.phase === 'over') return false;
    if (this.sim.mode === 'bot') return false;
    if (this.sim.mode === 'ai' && this.sim.activeTeam === 1) return false;
    return true;
  }

  // ---------------------------------------------------------------- 鼠标 / 触屏指针处理
  private onPointer(type: string, id: number, x: number, y: number): void {
    if (type === 'up' || type === 'cancel') {
      this.hud.pointer(type, id, x, y, this.inp.stick);
      this.inp.releasePointer(id);
      if (id === this.panPointerId) {
        if (type === 'up' && this.panMoved < 8) {
          this.onWorldTap(x, y);
        }
        this.panPointerId = -1;
      }
      return;
    }

    if (this.endT >= 0) {
      if (type === 'down' && this.result.hit(x, y)) {
        this.sfx.uiTap(1.2, 0.55);
        this.start(Math.floor(1 + Math.random() * 999999));
      }
      return;
    }

    // 优先交由 3D 实物 HUD 判定（摇杆、跳钮、开火活塞、军火木箱、望远镜、副钮）
    if (this.hud.pointer(type, id, x, y, this.inp.stick)) {
      return;
    }

    // 空白画面区域：点击定空袭信标 / 拖动自由平移镜头巡看全岛
    if (type === 'down') {
      this.panPointerId = id;
      this.panStartX = x;
      this.panStartY = y;
      this.panLastX = x;
      this.panLastY = y;
      this.panMoved = 0;
    } else if (type === 'move' && id === this.panPointerId) {
      const dx = x - this.panLastX;
      const dy = y - this.panLastY;
      this.panLastX = x;
      this.panLastY = y;
      this.panMoved = Math.max(this.panMoved, Math.hypot(x - this.panStartX, y - this.panStartY));
      if (this.panMoved >= 6) {
        if (!this.panActive) {
          this.panActive = true;
          this.panX = this.camX;
          this.panY = this.camY;
        }
        if (this.overviewOn) this.setOverview(false, true);
        const worldPerPx =
          (2 * Math.max(6, this.camZ) * Math.tan((TUNE.camFov * Math.PI) / 360)) / Math.max(1, view.h);
        this.panX = clamp(this.panX - dx * worldPerPx, -HALF_W - 2, HALF_W + 2);
        this.panY = clamp(this.panY + dy * worldPerPx, this.sim.waterY + 1.4, 28.5);
      }
    }
  }

  /** 点击空白岛面：若手持空袭呼叫台，射线投到 z=0 横版平面直接锁定轰炸信标！ */
  private onWorldTap(px: number, py: number): void {
    if (this.hud.crateOpen) {
      this.hud.toggleCrate(false);
      this.sfx.crateToggle(false);
      return;
    }
    if (!this.isHumanTurn() || this.sim.phase !== 'turn') return;
    if (this.sim.weapon !== 'airstrike') return;

    const hit = this.screenRayZ0(px, py);
    if (!hit) return;
    const tx = clamp(hit.x, -HALF_W + 1.2, HALF_W - 1.2);
    this.pendingTargetX = tx;
    this.sim.targetX = tx;
    this.beaconFocusT = 0.9;
    const surfY = Math.max(this.sim.waterY, this.sim.terrain.surfaceY(tx));
    fxRing(V3(tx, surfY + 0.12, 0.35), 0xff5842, 1.45, { billboard: true, life: 0.32, width: 0.22, bright: 2.2 });
    fxSparks(V3(tx, surfY + 0.35, 0.35), 0xffd866, 8, 3.6, { life: 0.32, hot: true });
    this.sfx.beaconLock();
  }

  private screenRayZ0(px: number, py: number): { x: number; y: number } | null {
    const ndc = V3(
      (px / Math.max(1, view.w)) * 2 - 1,
      -(py / Math.max(1, view.h)) * 2 + 1,
      0.5,
    ).unproject(camera);
    const dir = ndc.sub(camera.position).normalize();
    if (Math.abs(dir.z) < 1e-4) return null;
    const t = -camera.position.z / dir.z;
    if (t <= 0) return null;
    return { x: camera.position.x + dir.x * t, y: camera.position.y + dir.y * t };
  }

  // ---------------------------------------------------------------- 构建玩家回合意图 TurnIntent
  private buildPlayerIntent(dt: number): TurnIntent | null {
    if (!this.isHumanTurn()) return null;

    const sim = this.sim;
    const it = emptyIntent();
    const w = sim.activeWorm;
    if (!w || !w.alive) return it;

    // 撤离期只允许左右跑路与跳跃逃生
    if (sim.phase === 'retreat') {
      it.moveX = this.inp.stickX;
      it.jump = this.inp.jumpPressed;
      it.backflip = this.inp.backflipPressed;
      return it;
    }

    if (sim.phase !== 'turn') return it;

    // 1. 武器选择（数字键 1..8、军火箱点击、或手柄 LB/RB 轮切）
    if (this.inp.pickedWeapon && sim.canUse(sim.activeTeam, this.inp.pickedWeapon)) {
      it.selectWeapon = this.inp.pickedWeapon;
      this.chargeHoldPower = 0;
    } else if (this.inp.weaponStep !== 0) {
      const curIdx = Math.max(0, WEAPON_IDS.indexOf(sim.weapon));
      for (let step = 1; step <= WEAPON_IDS.length; step++) {
        const idx = (curIdx + this.inp.weaponStep * step + WEAPON_IDS.length * 2) % WEAPON_IDS.length;
        const cand = WEAPON_IDS[idx];
        if (sim.canUse(sim.activeTeam, cand)) {
          it.selectWeapon = cand;
          this.chargeHoldPower = 0;
          this.sfx.equip(1.2);
          break;
        }
      }
    }

    const activeWeapon = it.selectWeapon ?? sim.weapon;

    // 2. 切换手雷引信秒数 (1~5s) 或空袭轰炸机来袭方向
    if (this.inp.cycleOptionPressed) {
      it.cycleOption = true;
      this.sfx.equip(1.38);
    }

    // 3. 移动、仰角、喷气背囊推进与空袭信标平移
    if (activeWeapon === 'airstrike' && !w.jetpack) {
      if (Math.abs(this.inp.stickX) > 0.08) {
        const nextTx = clamp(sim.targetX + this.inp.stickX * 18 * dt, -HALF_W + 1.2, HALF_W - 1.2);
        sim.targetX = nextTx;
        it.targetX = nextTx;
        this.beaconFocusT = 0.65;
      } else if (this.pendingTargetX !== null) {
        it.targetX = this.pendingTargetX;
      }
      it.moveX = 0;
      it.aimY = 0;
    } else {
      it.moveX = this.inp.stickX;
      it.aimY = this.inp.stickY;
    }
    this.pendingTargetX = null;

    it.jump = this.inp.jumpPressed;
    it.backflip = this.inp.backflipPressed;

    // 4. 蓄力开火 vs 点按瞬发武器
    const spec = WEAPONS[activeWeapon];
    if (spec.charge) {
      if (this.inp.fireDown) {
        it.charging = true;
        this.chargeHoldPower = Math.max(0.16, sim.charge);
        // 满蓄力临界自动发射，锁住按键避免下一回合误触
        if (sim.charge >= 0.995) {
          it.charging = false;
          it.fireRelease = true;
          it.firePower = 1;
          this.chargeHoldPower = 0;
          this.inp.latchFire();
        }
      } else if (this.inp.fireReleased) {
        it.charging = false;
        it.fireRelease = true;
        it.firePower = clamp(Math.max(0.16, sim.charge || this.chargeHoldPower), 0.12, 1);
        this.chargeHoldPower = 0;
      }
    } else if (activeWeapon === 'jetpack') {
      if (this.inp.firePressed) {
        it.toggleJet = true;
      }
    } else {
      // 猎枪 / 雷管 / 棒球棍 / 空袭呼叫：点按即触发
      if (this.inp.firePressed) {
        it.fireRelease = true;
        it.firePower = 1;
      }
    }

    return it;
  }

  // ---------------------------------------------------------------- 主帧循环
  private frame(dt: number, rdt: number): void {
    const sim = this.sim;
    if (!sim) return;

    syncSim();
    this.inp.poll(this.hud.stickSize * 0.5);

    // 全局热键：开关军火箱、远景总览、切换单机/热座、结算重开
    if (this.endT < 0) {
      if (this.inp.crateTogglePressed && this.isHumanTurn()) {
        this.hud.toggleCrate();
        this.sfx.crateToggle(this.hud.crateOpen);
      }
      if (this.inp.overviewTogglePressed) {
        this.setOverview(!this.overviewOn);
      }
      if (this.inp.modeTogglePressed) {
        this.setHotseat(this.humanMode !== 'hotseat');
      }
      if (this.inp.hasActiveControl()) {
        this.panActive = false;
      }
    } else if (this.endT > 0.9 && this.inp.restartPressed) {
      this.sfx.uiTap(1.2, 0.55);
      this.start(Math.floor(1 + Math.random() * 999999));
      return;
    }

    // 推进物理模拟（长帧自动拆成 2 个子步保持弹道精确）
    const subSteps = dt > 1 / 32 ? 2 : 1;
    const subDt = dt / subSteps;
    let firstIntent = this.buildPlayerIntent(dt);
    for (let i = 0; i < subSteps; i++) {
      const evs = sim.step(subDt, firstIntent);
      this.handleEvents(evs);
      if (firstIntent) {
        firstIntent.jump = false;
        firstIntent.backflip = false;
        firstIntent.fireRelease = false;
        firstIntent.cycleOption = false;
        firstIntent.toggleJet = false;
        firstIntent.selectWeapon = undefined;
      }
    }

    // 双保险：若地形版本号变化而尚未重建网格，立即同步重建
    if (sim.terrain.version !== this.lastTerrainVer) {
      this.lastTerrainVer = sim.terrain.version;
      this.arenaView.rebuildTerrain(sim.terrain);
    }

    // 倒计时最后 5 秒秒表警报滴答
    if (sim.phase === 'turn' && sim.turnTimer > 0 && sim.turnTimer <= 5.0) {
      const sec = Math.ceil(sim.turnTimer);
      if (sec !== this.lastCountdownSec) {
        this.lastCountdownSec = sec;
        this.sfx.countdownTick(sec);
      }
    } else {
      this.lastCountdownSec = -1;
    }

    // 连续音效（蓄力爬升、喷气包喷射、雷管引信嗤火）
    const aw = sim.activeWorm;
    const jetOn = !!(aw && aw.alive && aw.jetpack);
    const jetThrust = jetOn && (Math.abs(this.inp.stickX) > 0.1 || this.inp.stickY > 0.1 || !this.isHumanTurn());
    const hasLitDynamite = sim.projs.some(p => p.kind === 'dynamite');
    this.sfx.tickContinuous(rdt, sim.charging, sim.charge, jetOn, jetThrust, hasLitDynamite);

    // 同步虫兵角色、飞行炮弹、地形水面与瞄准辅助
    this.syncActors(dt);
    this.syncProjectiles(dt);
    this.updateCamera(rdt);
    this.sfx.setListener(this.camX, this.camY, this.overviewOn);
    this.arenaView.sync(sim, clock.time, this.camX, this.camY);
    this.aimGuide.sync(sim, clock.time);

    // 受击/爆炸微闪衰减
    GRADE.flash = Math.max(0, GRADE.flash - rdt * 2.4);

    // 胜负结算触发与绘制
    if (this.endT < 0 && sim.phase === 'over') {
      this.endT = 0;
      this.hud.toggleCrate(false);
      this.hud.on = false;
      this.hud.hideAllText();
      const isDraw = sim.winner === 2 || sim.winner < 0;
      const won = sim.mode === 'ai' ? sim.winner === 0 : !isDraw;
      this.sfx.finish(won, isDraw);
    }

    if (this.endT >= 0) {
      this.endT += rdt;
      this.hud.on = false;
      this.result.draw(sim, this.endT, this.inp.device);
    } else {
      this.hud.on = true;
      this.hud.draw(sim, rdt, clock.time, {
        stickX: this.inp.stickX,
        stickY: this.inp.stickY,
        fireDown: this.inp.fireDown || sim.charging,
      });
    }

    this.drawBanner(rdt);
  }

  // ---------------------------------------------------------------- 角色与飞行炮弹同步
  private syncActors(dt: number): void {
    const sim = this.sim;
    for (const w of sim.worms) {
      let actor = this.actors.get(w.id);
      if (!actor) {
        actor = new WormActor(w);
        if (!actor.root.parent) scene.add(actor.root);
        this.actors.set(w.id, actor);
      }
      actor.sync(w, sim, dt, clock.time);

      // 喷气背囊开启时在虫兵背后喷出橙蓝尾焰火花
      if (w.alive && w.jetpack && Math.random() < dt * 28) {
        const p = V3(w.x - w.facing * 0.18, w.y + 0.22, -0.05);
        fxSparks(p, 0xffa838, 2, 3.2, { dir: V3(-w.vx * 0.08, -1, 0), life: 0.18, hot: true });
      }
    }
  }

  private syncProjectiles(dt: number): void {
    const aliveIds = new Set<number>();
    for (const p of this.sim.projs) {
      aliveIds.add(p.id);
      let pv = this.projViews.get(p.id);
      if (!pv) {
        const root = buildProjMesh(p.kind);
        root.position.set(p.x, p.y, 0);
        scene.add(root);
        pv = { root, kind: p.kind, prev: V3(p.x, p.y, 0), smokeT: 0 };
        this.projViews.set(p.id, pv);
      }

      const cur = V3(p.x, p.y, 0);
      pv.root.position.copy(cur);

      if (p.kind === 'rocket' || p.kind === 'missile') {
        pv.root.rotation.set(0, 0, Math.atan2(p.vy, p.vx));
        pv.root.rotateX(p.spin);
        trailSeg(pv.prev, cur, p.kind === 'missile' ? 0xff6240 : 0xffa434, 0.15, {
          life: 0.22,
          bright: 2.6,
          spark: 0.55,
        });
        pv.smokeT -= dt;
        if (pv.smokeT <= 0) {
          pv.smokeT = 0.035;
          fxSmoke(cur.clone().add(V3(0, 0, -0.08)), 0xd8cfc2, 1, {
            s: 0.22,
            r: 0.06,
            spd: 0.35,
            up: 0.45,
            life: 0.55,
            alpha: 0.32,
          });
        }
      } else if (p.kind === 'banana' || p.kind === 'miniBanana') {
        pv.root.rotation.set(p.spin * 0.35, p.spin * 0.25, p.spin);
        trailSeg(pv.prev, cur, 0xffe042, p.kind === 'banana' ? 0.12 : 0.085, {
          life: 0.16,
          bright: 2.1,
          spark: 0.2,
        });
      } else if (p.kind === 'grenade') {
        pv.root.rotation.set(p.spin * 0.25, 0, p.spin);
        if (p.fuse < 1.1 && Math.floor(p.fuse * 14) % 2 === 0) {
          fxGlow(cur.clone().add(V3(0, 0.18, 0.2)), 0xff4230, 0.55, 0.06, 2.2);
        }
      } else if (p.kind === 'dynamite') {
        pv.root.rotation.set(0, Math.sin(clock.time * 14) * 0.08, Math.sin(clock.time * 22) * 0.04);
        pv.smokeT -= dt;
        if (pv.smokeT <= 0) {
          pv.smokeT = 0.055;
          const tip = V3(p.x + 0.06, p.y + 0.38, 0.12);
          fxSparks(tip, 0xffe46b, 3, 2.8, { dir: V3(0.2, 1, 0.2), life: 0.22, hot: true });
        }
      }

      pv.prev.copy(cur);
    }

    for (const [id, pv] of this.projViews) {
      if (!aliveIds.has(id)) {
        disposeProjGroup(pv.root);
        this.projViews.delete(id);
      }
    }
  }

  // ---------------------------------------------------------------- 2.5D 横版智能镜头调度
  private updateCamera(rdt: number): void {
    const sim = this.sim;
    if (this.beaconFocusT > 0) this.beaconFocusT = Math.max(0, this.beaconFocusT - rdt);
    if (this.boomHoldT > 0) this.boomHoldT = Math.max(0, this.boomHoldT - rdt);

    let tx = this.camX;
    let ty = this.camY;
    let wantZ = TUNE.camZ;
    let trackSpeed = 5.6;

    const aspect = view.w / Math.max(1, view.h);

    if (this.overviewOn || this.endT >= 0) {
      // 全岛远景总览：退到 z ≈ +54 看齐整座 56m 孤礁（窄屏自适应微退确保左右完整入镜）
      tx = 0;
      ty = Math.max(sim.waterY + 6.5, 9.8);
      const fitAspect = Math.max(1, (16 / 9) / Math.max(0.8, aspect));
      wantZ = TUNE.camOverviewZ * fitAspect;
      trackSpeed = 5.0;
    } else if (sim.projs.length > 0) {
      // 优先级 1：紧随飞行中的炮弹 sim.projs[0]
      const p: Proj = sim.projs[0];
      tx = clamp(p.x + p.vx * 0.07, -HALF_W - 2, HALF_W + 2);
      ty = clamp(p.y + p.vy * 0.05 + 0.6, sim.waterY + 1.5, 30);
      trackSpeed = 9.5;
      this.panActive = false;
    } else if (this.boomHoldT > 0) {
      // 爆炸瞬间短暂驻留弹坑，看清块体崩裂与飞散虫兵
      tx = this.boomHoldX;
      ty = clamp(this.boomHoldY + 0.6, sim.waterY + 1.6, 28);
      trackSpeed = 7.0;
    } else {
      // 优先级 2：正在被炸飞或滑行的虫兵
      let flyingWorm = null;
      let bestSpd = 2.8;
      for (const w of sim.worms) {
        if (!w.alive) continue;
        const spd = Math.hypot(w.vx, w.vy);
        if ((w.sliding || !w.grounded) && spd > bestSpd) {
          bestSpd = spd;
          flyingWorm = w;
        }
      }

      if (flyingWorm) {
        tx = clamp(flyingWorm.x + flyingWorm.vx * 0.08, -HALF_W - 2, HALF_W + 2);
        ty = clamp(flyingWorm.y + 1.0, sim.waterY + 1.5, 29);
        trackSpeed = 8.2;
        this.panActive = false;
      } else if (this.panActive) {
        // 优先级 4：玩家手动拖拽自由巡看全岛
        tx = this.panX;
        ty = this.panY;
        trackSpeed = 12.0;
      } else if (sim.activeWorm && sim.activeWorm.alive) {
        // 优先级 3：当前回合行动虫（往面朝瞄准方向适度前引 lead；移动空袭信标时跟向信标）
        const w = sim.activeWorm;
        if (sim.phase === 'turn' && sim.weapon === 'airstrike' && !w.jetpack && this.beaconFocusT > 0) {
          tx = clamp(sim.targetX, -HALF_W, HALF_W);
          ty = clamp(Math.max(sim.waterY + 2.5, sim.terrain.surfaceY(sim.targetX) + 1.8), sim.waterY + 2, 26);
          trackSpeed = 7.5;
        } else {
          const leadX = w.facing * Math.cos(w.aim) * TUNE.camLead;
          const leadY = Math.sin(w.aim) * TUNE.camLead * 0.42;
          tx = clamp(w.x + leadX, -HALF_W + 1, HALF_W - 1);
          ty = clamp(w.y + 1.25 + leadY, sim.waterY + 1.8, 27);
          trackSpeed = 5.6;
        }
      }
    }

    this.camX = damp(this.camX, tx, trackSpeed, rdt);
    this.camY = damp(this.camY, ty, trackSpeed * 0.9, rdt);
    this.camZ = damp(this.camZ, wantZ, 6.0, rdt);

    // 弹簧衰减镜头受击后坐
    const decay = Math.exp(-12 * rdt);
    CAM.kick.multiplyScalar(decay);
    this.kickVel.multiplyScalar(decay);
    CAM.kick.addScaledVector(this.kickVel, rdt);

    this.applyCameraImmediate();
  }

  private applyCameraImmediate(): void {
    CAM.fov = TUNE.camFov;
    const lift = this.overviewOn ? TUNE.camLiftY * 1.35 : TUNE.camLiftY;
    CAM.look.set(this.camX, this.camY, 0);
    CAM.base.set(this.camX, this.camY + lift, this.camZ);
  }

  private syncCameraMatrixNow(): void {
    camera.fov = CAM.fov;
    camera.aspect = Math.max(1, view.w) / Math.max(1, view.h);
    camera.position.copy(CAM.base);
    camera.lookAt(CAM.look);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
  }

  // ---------------------------------------------------------------- 处理 WormEv[] 打击感与演出
  private handleEvents(evs: WormEv[]): void {
    const sim = this.sim;
    const chipPalette = BIOME_CHIPS[sim.terrain.biome] ?? BIOME_CHIPS.meadow;

    for (const e of evs) {
      switch (e.type) {
        case 'boom': {
          // 1. 重建被炸开的横平竖直块体断面
          this.arenaView.rebuildTerrain(sim.terrain);
          this.lastTerrainVer = sim.terrain.version;

          // 2. 火光冲击环 + 浓烟 + 立体岩块碎渣飞溅
          const pw = clamp(e.radius / 2.2, 0.5, 2.2);
          const p = V3(e.x, e.y, 0.35);
          fxImpact(p, 0xff8436, pw, { ground: false, stop: false, chips: chipPalette });
          fxSmoke(V3(e.x, e.y + 0.25, 0.42), 0x45403c, Math.round(5 + 5 * pw), {
            r: e.radius * 0.5,
            s: 0.42 + 0.16 * pw,
            spd: 1.1,
            up: 1.35,
            life: 1.55,
            alpha: 0.48,
          });

          if (e.chips.length > 0) {
            const stride = Math.max(1, Math.ceil(e.chips.length / 24));
            for (let i = 0; i < e.chips.length; i += stride) {
              const ch = e.chips[i];
              const col = chipPalette[clamp((ch.mat || 1) - 1, 0, 2)];
              const dir = V3(ch.x - e.x + R(-0.4, 0.4), Math.max(0.35, ch.y - e.y + R(0.2, 1.1)), R(-0.65, 0.75)).normalize();
              const spd = (4.5 + 3.2 * pw) * R(0.55, 1.2);
              addDebris(
                V3(ch.x, ch.y, R(-0.3, 0.4)),
                dir.multiplyScalar(spd).add(V3(0, 2.6, 0)),
                0.18 * R(0.75, 1.25),
                col,
                R(1.0, 1.75),
                1.1,
                0.35,
              );
            }
          }

          // 3. 顿帧 + 震屏 + 镜头微冲 + 震动 + 层叠爆炸音
          hitstop((0.038 + 0.032 * pw) * TUNE.hitstop);
          shake((0.22 + 0.22 * pw) * TUNE.shake);
          this.kickVel.set(R(-1.6, 1.6) * pw, (1.4 + pw) * 0.9, 0);
          GRADE.flashCol.setHex(0xffe2b0);
          GRADE.flash = Math.min(0.14, GRADE.flash + 0.065 * pw);
          this.platform.vibrate(pw >= 1.1 ? 'heavy' : 'medium');

          this.boomHoldX = e.x;
          this.boomHoldY = e.y;
          this.boomHoldT = 0.52;
          this.panActive = false;
          this.sfx.boom(e.x, e.y, pw);
          break;
        }

        case 'fire': {
          this.actors.get(e.wormId)?.triggerAttack(e.weapon);
          const muzzle = V3(e.x + e.dx * 0.55, e.y + e.dy * 0.55, 0.32);
          if (e.weapon === 'airstrike') {
            const surfY = Math.max(sim.waterY, sim.terrain.surfaceY(sim.targetX));
            fxRing(V3(sim.targetX, surfY + 0.15, 0.35), 0xff4c38, 2.1, {
              billboard: true,
              life: 0.45,
              width: 0.22,
              bright: 2.4,
            });
            this.say(WEAPON_TEXT.airstrike.name, '四枚航弹呼啸俯冲！', 1.7, '#ff9d5c', true);
          } else if (e.weapon === 'dynamite') {
            fxSparks(V3(e.x, e.y + 0.4, 0.35), 0xffe066, 10, 3.8, { life: 0.32, hot: true });
            this.say(CALLOUTS.retreat, '四秒引信嗤火倒数！', 1.8, '#ff785a', true);
          } else if (e.weapon !== 'bat' && e.weapon !== 'jetpack') {
            fxFlare(muzzle, 0xffd27a, 0.95, 0.14);
            fxSparks(muzzle, 0xffb84d, 8, 5.2, { dir: V3(e.dx, e.dy, 0.15), life: 0.25, hot: true });
            fxSmoke(muzzle, 0xd8cfc2, 3, { s: 0.26, r: 0.15, up: 0.5, life: 0.65, alpha: 0.34 });
          }
          this.panActive = false;
          this.sfx.fire(e.weapon, e.x, e.y, e.power);
          break;
        }

        case 'shot': {
          const p0 = V3(e.x0, e.y0, 0.34);
          const p1 = V3(e.x1, e.y1, 0.34);
          const dir = p1.clone().sub(p0).normalize();
          fxFlare(p0, 0xffe898, 1.15, 0.14);
          fxSparks(p0, 0xffd468, 10, 6.5, { dir, dirK: 1.4, life: 0.24, hot: true });
          trailSeg(p0, p1, 0xfff0a6, 0.16, { life: 0.24, bright: 3.2, spark: 1 });
          fxFlare(p1, 0xffb85c, 0.85, 0.16);
          fxRing(p1, 0xffe08a, 1.1, { billboard: true, life: 0.22, width: 0.2, bright: 2.0 });
          fxSparks(p1, 0xffc864, 10, 4.8, { life: 0.3, hot: true });
          hitstop(0.025 * TUNE.hitstop);
          shake(0.16 * TUNE.shake);
          this.platform.vibrate('light');
          break;
        }

        case 'bat': {
          this.actors.get(e.wormId)?.triggerAttack('bat');
          const hitPos = V3(e.x + e.dx * 0.45, e.y + e.dy * 0.45 + 0.25, 0.42);
          if (e.homerun) {
            hitstop(0.095 * TUNE.hitstop);
            shake(0.45 * TUNE.shake);
            this.kickVel.set(e.dx * 3.2, e.dy * 2.4 + 1.2, 0);
            fxFlare(hitPos, 0xfff480, 2.25, 0.28);
            fxRing(hitPos, 0xffda58, 2.6, { billboard: true, life: 0.34, width: 0.24, bright: 2.6 });
            fxSparks(hitPos, 0xffe868, 24, 11.5, {
              dir: V3(e.dx, e.dy, 0),
              dirK: 1.3,
              life: 0.48,
              hot: true,
              stretch: 0.09,
            });
            this.platform.vibrate('heavy');
            this.say(CALLOUTS.homerun, '', 2.3, '#ffe05c');
          } else {
            fxSparks(hitPos, 0xfff0c8, 6, 3.5, { dir: V3(e.dx, e.dy, 0), life: 0.18 });
          }
          this.sfx.bat(e.x, e.y, e.homerun);
          break;
        }

        case 'hurt': {
          const big = e.dmg >= 45;
          const sp = popPix(`-${Math.max(1, Math.round(e.dmg))}`, V3(e.x + R(-0.16, 0.16), e.y + 1.05, 0.55), {
            color: big ? '#ffe258' : '#ff6c58',
            outline: '#1a0c0a',
            h: 0.52,
            life: 1.08,
            rise: 1.15,
            big,
          });
          sp.renderOrder = 45;
          fxSparks(V3(e.x, e.y + 0.42, 0.36), 0xffb86c, 6, 3.6, { life: 0.28 });
          this.sfx.hurt(e.x, e.y, e.dmg);
          break;
        }

        case 'splash': {
          const isMagma = sim.terrain.biome === 'magma';
          const cols = isMagma ? [0xff9c38, 0xff5420, 0xffe066] : [0xeaf8ff, 0x78d2ff, 0xffffff];
          const p = V3(e.x, sim.waterY + 0.08, 0.35);
          fxRing(p, cols[1], 1.85, { billboard: true, life: 0.42, width: 0.24, bright: 2.0 });
          fxSparks(p, cols[0], 18, 6.2, { dir: V3(0, 1, 0), dirK: 1.4, life: 0.52, grav: 12 });
          for (let i = 0; i < 10; i++) {
            addDebris(
              p.clone().add(V3(R(-0.25, 0.25), 0.05, R(-0.2, 0.25))),
              V3(R(-2.2, 2.2), R(4.2, 8.0), R(-1.2, 1.5)),
              0.12 * R(0.7, 1.2),
              cols[i % cols.length],
              R(0.55, 0.95),
              1,
              0.45,
            );
          }
          this.sfx.splash(e.x, e.y);
          break;
        }

        case 'die': {
          const w = sim.worms.find(item => item.id === e.wormId);
          const p = V3(e.x, Math.max(sim.waterY + 0.2, e.y + 0.35), 0.4);
          if (!e.drowned) {
            fxSmoke(p, 0xd8d0c5, 6, { s: 0.35, r: 0.35, up: 1.1, life: 1.1, alpha: 0.42 });
            fxSparks(p, w?.team === 0 ? 0xff7058 : 0x64bfff, 12, 4.5, { life: 0.45, hot: true });
          }
          if (w) {
            const tag = popPix(e.drowned ? `${w.name} 落海` : `${w.name} 退场`, p.clone().add(V3(0, 0.75, 0.15)), {
              color: w.team === 0 ? '#ff9684' : '#8fd4ff',
              outline: '#160d09',
              h: 0.44,
              life: 1.35,
              rise: 0.95,
            });
            tag.renderOrder = 45;
          }
          this.sfx.die(e.x, e.y, e.drowned);
          break;
        }

        case 'crate': {
          const p = V3(e.x, e.y + 0.4, 0.38);
          if (e.picked) {
            if (e.kind === 'heal') {
              fxHeal(p);
              const sp = popPix('+35', p.clone().add(V3(0, 0.75, 0.15)), {
                color: '#7ef59a',
                outline: '#0d2212',
                h: 0.52,
                life: 1.1,
                rise: 1.05,
              });
              sp.renderOrder = 45;
            } else {
              fxRing(p, 0xffd564, 1.5, { billboard: true, life: 0.35, width: 0.2, bright: 2.2 });
              fxSparks(p, 0xffe078, 16, 5.2, { life: 0.45, hot: true });
              const wName = e.weapon ? WEAPON_TEXT[e.weapon]?.name ?? '军火' : '军火';
              const sp = popPix(`+${wName}`, p.clone().add(V3(0, 0.75, 0.15)), {
                color: '#ffdf78',
                outline: '#1c1108',
                h: 0.48,
                life: 1.25,
                rise: 1.0,
              });
              sp.renderOrder = 45;
            }
          } else {
            fxGlow(p, e.kind === 'heal' ? 0x7ef59a : 0xffd564, 1.8, 0.45, 2.4);
            this.say(
              e.kind === 'heal' ? CALLOUTS.crate_heal : CALLOUTS.crate_ammo,
              '',
              1.8,
              e.kind === 'heal' ? '#8ef7a8' : '#ffdf78',
              true,
            );
          }
          this.sfx.crate(e.kind, e.picked, e.x, e.y);
          break;
        }

        case 'mineTick': {
          const p = V3(e.x, e.y + 0.25, 0.36);
          if (e.dud) {
            fxSmoke(p, 0x8a857e, 5, { s: 0.28, r: 0.2, up: 0.7, life: 0.9, alpha: 0.4 });
            const sp = popPix(CALLOUTS.dud, p.clone().add(V3(0, 0.65, 0.15)), {
              color: '#e8dec8',
              outline: '#18120c',
              h: 0.46,
              life: 1.25,
              rise: 0.85,
            });
            sp.renderOrder = 45;
          } else {
            fxGlow(p, 0xff2c24, 1.05, 0.16, 3.0);
            fxRing(p, 0xff3b30, 0.95, { billboard: true, life: 0.2, width: 0.18, bright: 2.2 });
          }
          this.sfx.mineTick(e.x, e.y, !!e.dud);
          break;
        }

        case 'bounce': {
          fxSparks(V3(e.x, e.y, 0.3), 0xffe28a, 4, 2.4, { life: 0.18 });
          this.sfx.bounce(e.x, e.y, e.speed);
          break;
        }

        case 'jump': {
          const w = sim.worms.find(item => item.id === e.wormId);
          if (w) {
            const p = V3(w.x, w.y + 0.1, 0.28);
            fxSmoke(p, 0xded4c3, e.backflip ? 5 : 3, { s: 0.22, r: 0.22, up: 0.35, life: 0.42, alpha: 0.34 });
            if (e.backflip) {
              fxRing(p, 0xfff0b8, 0.85, { billboard: true, life: 0.24, width: 0.16, bright: 1.8 });
            }
            this.sfx.jump(w.x, w.y, e.backflip);
          }
          break;
        }

        case 'waterRise': {
          shake(0.32 * TUNE.shake);
          this.say(CALLOUTS.water_rise, `水位升至 ${e.waterY.toFixed(1)}m`, 2.4, '#6ad2ff');
          this.sfx.waterRise();
          break;
        }

        case 'turn': {
          this.panActive = false;
          this.hud.toggleCrate(false);
          this.chargeHoldPower = 0;
          this.inp.latchFire();
          const w = sim.worms.find(item => item.id === e.wormId);
          const tName = TEAM_NAMES[e.team];
          const wName = w ? w.name : '';
          const col = e.team === 0 ? '#ff8874' : '#7ccbff';
          const sub =
            sim.mode === 'hotseat'
              ? `第 ${e.round} 轮 · 请 ${tName} 接手操控`
              : `第 ${e.round} 轮`;
          this.say(`${tName} · ${wName}`, sub, 1.55, col, true);
          this.sfx.turn(e.team);
          break;
        }

        case 'banner': {
          const col =
            e.tone === 'red' ? '#ff826e' : e.tone === 'blue' ? '#78c8ff' : e.tone === 'gold' ? '#ffe066' : '#fff5dc';
          this.say(e.text, e.sub ?? '', 2.2, col);
          break;
        }
      }
    }
  }

  // ---------------------------------------------------------------- 顶部像素大横幅
  private say(text: string, sub = '', life = 2.0, col = '#fff5dc', small = false): void {
    // 重要大横幅正在播放前段时，不让普通小回合横幅瞬间顶掉它
    if (small && !this.banner.small && this.banner.t < this.banner.life - 0.45) return;
    this.banner = { text, sub, t: 0, life, col, small };
  }

  private drawBanner(rdt: number): void {
    const b = this.banner;
    b.t += rdt;
    const L = this.L;
    const alpha =
      b.life <= 0 ? 0 : Math.max(0, Math.min(1, b.t / 0.14, (b.life - b.t) / 0.32));
    const visible = alpha > 0.01 && this.endT < 0 && !!b.text;

    const compact = L.h < 460;
    const mainPix = Math.max(1, Math.round((b.small ? 1.25 : compact ? 1.5 : 2) * L.dpr));
    const subPix = Math.max(1, Math.round(1 * L.dpr));
    const y = compact ? Math.max(108, Math.round(L.h * 0.28)) : Math.max(146, Math.round(L.h * 0.22));

    L.text.set('worm.banner', {
      text: b.text,
      x: L.w / 2,
      y,
      pix: mainPix,
      color: b.col,
      outline: '#190f09',
      align: 'center',
      alpha,
      visible,
    });
    L.text.set('worm.banner.sub', {
      text: b.sub,
      x: L.w / 2,
      y: y + (b.small ? 24 : compact ? 27 : 34),
      pix: subPix,
      color: '#fff2d6',
      outline: '#190f09',
      align: 'center',
      alpha,
      visible: visible && !!b.sub,
    });
  }

  // ---------------------------------------------------------------- 快捷动作与 window.__dh 验收接口
  private dropCrateNow() {
    const c = this.sim.spawnSupplyCrate();
    if (c) {
      this.sfx.crate(c.kind, false, c.x, c.y);
      this.say(
        c.kind === 'heal' ? CALLOUTS.crate_heal : CALLOUTS.crate_ammo,
        '',
        1.8,
        c.kind === 'heal' ? '#8ef7a8' : '#ffdf78',
        true,
      );
    }
    return c;
  }

  private waterRiseNow() {
    this.sim.triggerWaterRise();
    shake(0.3 * TUNE.shake);
    this.sfx.waterRise();
    this.say(CALLOUTS.water_rise, `目标水位 ${this.sim.waterTargetY.toFixed(1)}m`, 2.2, '#6ad2ff');
    return this.sim.waterTargetY;
  }

  private installDh(): void {
    dh.add({
      match: (seed?: number, mode?: Mode) => {
        this.start(seed ?? Math.floor(1 + Math.random() * 999999), mode);
        return this.seed;
      },
      bot: (on = true) => {
        this.setBot(on);
        return this.botOn;
      },
      hotseat: (on = true) => {
        this.setHotseat(on);
        return this.humanMode === 'hotseat';
      },
      sim: () => this.sim,
      state: () => {
        const s = this.sim;
        return {
          seed: s.seed,
          mode: s.mode,
          biome: s.terrain.biome,
          terrainVer: s.terrain.version,
          phase: s.phase,
          round: s.round,
          totalTurns: s.totalTurns,
          activeTeam: s.activeTeam,
          activeId: s.activeId,
          weapon: s.weapon,
          turnTimer: Math.round(s.turnTimer * 10) / 10,
          wind: Math.round(s.wind * 100) / 100,
          waterY: Math.round(s.waterY * 100) / 100,
          winner: s.winner,
          crateOpen: this.hud.crateOpen,
          overview: this.overviewOn,
          projs: s.projs.length,
          crates: s.crates.filter(c => c.alive).length,
          barrels: s.barrels.filter(b => b.alive).length,
          mines: s.mines.filter(m => m.alive).length,
          worms: s.worms.map(w => ({
            id: w.id,
            name: w.name,
            team: w.team,
            hp: Math.round(w.hp),
            alive: w.alive,
            drowned: w.drowned,
            x: Math.round(w.x * 10) / 10,
            y: Math.round(w.y * 10) / 10,
          })),
        };
      },
      crate: (open?: boolean) => {
        this.hud.toggleCrate(open);
        return this.hud.crateOpen;
      },
      pickWeapon: (w: WeaponId) => {
        if (WEAPON_IDS.includes(w)) {
          this.sim.weapon = w;
          if (this.sim.phase === 'turn') {
            const it = emptyIntent();
            it.selectWeapon = w;
            const evs = this.sim.step(1 / 120, it);
            this.handleEvents(evs);
          }
          this.hud.toggleCrate(false);
        }
        return this.sim.weapon;
      },
      overview: (on?: boolean) => {
        this.setOverview(on ?? !this.overviewOn, true);
        this.updateCamera(0.5);
        this.syncCameraMatrixNow();
        return this.overviewOn;
      },
      fireNow: (angleDeg?: number, power = 0.78) => {
        const s = this.sim;
        const w = s.activeWorm;
        if (w && w.alive) {
          if (angleDeg !== undefined) {
            const rad = (angleDeg * Math.PI) / 180;
            if (Math.abs(angleDeg) > 90) {
              w.facing = Math.cos(rad) >= 0 ? 1 : -1;
              w.aim = Math.asin(clamp(Math.sin(rad), -0.98, 0.98));
            } else {
              w.aim = clamp(rad, -1.35, 1.45);
            }
          }
          const prevMode = s.mode;
          // 临时以热座身份注入这发主动开火，防止电脑 AI 覆盖意图
          if (s.mode === 'bot' || (s.mode === 'ai' && s.activeTeam === 1)) {
            s.mode = 'hotseat';
          }
          const it = emptyIntent();
          if (s.weapon === 'jetpack') {
            it.toggleJet = true;
          } else {
            it.fireRelease = true;
            it.firePower = clamp(power, 0.1, 1);
          }
          const evs = s.step(1 / 60, it);
          s.mode = prevMode;
          this.handleEvents(evs);
          this.panActive = false;
        }
        return { weapon: s.weapon, projs: s.projs.length, phase: s.phase, activeId: s.activeId };
      },
      waterRise: () => this.waterRiseNow(),
      dropCrate: () => {
        const c = this.dropCrateNow();
        return c ? { id: c.id, kind: c.kind, weapon: c.weapon, x: c.x, y: c.y } : null;
      },
      skip: (sec = 10) => {
        const s = this.sim;
        const prevMode = s.mode;
        // 快进期间切为全自动 bot 对轰推进战局，结束后恢复原模式并一次性刷新地形与角色视图
        s.mode = 'bot';
        const stepDt = 1 / 30;
        const steps = Math.max(1, Math.min(9000, Math.round(sec / stepDt)));
        for (let i = 0; i < steps; i++) {
          s.step(stepDt, null);
          if (s.phase === 'over') break;
        }
        s.mode = prevMode;
        if (s.terrain.version !== this.lastTerrainVer) {
          this.lastTerrainVer = s.terrain.version;
          this.arenaView.rebuildTerrain(s.terrain);
        }
        this.syncActors(0);
        this.syncProjectiles(0);
        if (s.phase === 'over' && this.endT < 0) {
          this.endT = 1.5;
          this.hud.on = false;
          this.hud.hideAllText();
        }
        return {
          matchTime: Math.round(s.matchTime * 10) / 10,
          round: s.round,
          phase: s.phase,
          winner: s.winner,
          terrainVer: s.terrain.version,
        };
      },
    });
  }
}
