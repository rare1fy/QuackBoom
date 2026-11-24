// 《嘎嘎乱炸》3D 战果结算纪念牌匾：三星金章弹出 + 金币战利品播报 + 右侧旋转 PBR 肥鸭/大鹅标本展台 + 「回营地强化 / 挑战下一关」双 3D 实物按钮
// 严格遵守：全 3D 实物构造、按钮表面零文字、像素字清晰不糊不压边。
import * as THREE from 'three';
import { TEAM_NAMES, CALLOUTS } from '../../core/worm/names';
import type { Sim, Worm } from '../../core/worm/sim';
import { buildWormSpecimen } from './wormBody';
import type { UiLayer } from '../ui3d/layer';
import {
  AMBER_LAMP,
  BAKELITE,
  BRASS,
  BRASS_BRIGHT,
  BRASS_DARK,
  COPPER_TIP,
  OLIVE_DARK,
  OLIVE_STEEL,
  PINE_MID,
  PINE_WARM,
  STONE_DARK,
  STONE_HI,
  TEAM_BLUE,
  TEAM_RED,
  TXT_BLUE,
  TXT_BRASS,
  TXT_CREAM,
  TXT_MUTED,
  TXT_RED,
  WALNUT,
  WALNUT_DEEP,
  buildBlocks,
  crateBoxBlocks,
  disposeUi,
  label,
  lampPart,
  matLamp,
  matSolid,
  mount,
  solidPart,
  uiGroup,
  type BoxSpec,
} from './uiKit';

export interface ResultRewardView {
  stars: number;
  coinsAdded: number;
  firstClear: boolean;
  hasNextStage: boolean;
}

const RESULT_KEYS = [
  'res.head',
  'res.title',
  'res.rounds',
  'res.damage',
  'res.alive',
  'res.mvp',
  'res.stage',
  'res.again',
  'res.camp',
  'res.hint',
];

export class WormResult {
  visible = false;

  private plaqueRig: THREE.Group;
  private starGroup: THREE.Group;
  private starMeshes: THREE.Mesh[] = [];

  private campRig: THREE.Group;
  private campCap: THREE.Group;
  private replayRig: THREE.Group;
  private replayCap: THREE.Group;

  private bannerBar: THREE.Mesh;
  private pedestal: THREE.Group;
  private specimenWrap: THREE.Group | null = null;
  private drawStele: THREE.Group;
  private smokePuffs: THREE.Mesh[] = [];
  private specimenSig = '';

  private campPos = { x: 520, y: 500 };
  private btnPos = { x: 760, y: 500 };
  private k = 1;

  constructor(private L: UiLayer) {
    this.plaqueRig = uiGroup(L, { noTilt: true });
    this.starGroup = new THREE.Group();
    this.campRig = uiGroup(L, { noTilt: true });
    this.campCap = new THREE.Group();
    this.replayRig = uiGroup(L, { noTilt: true });
    this.replayCap = new THREE.Group();
    this.pedestal = new THREE.Group();
    this.drawStele = new THREE.Group();
    this.bannerBar = solidPart(BRASS, 7, 168, 5.5);

    this.buildPlaque();
    this.buildCampButton();
    this.buildReplayButton();
    this.hide();
  }

  private buildPlaque(): void {
    const W = 528;
    const H = 240;
    const boxes: BoxSpec[] = [
      ...crateBoxBlocks(W, H, 22, { slats: 5, frameW: 8.5, cornerArm: 22 }),
      [-86, -4, 306, 198, 2.4, 3.6, WALNUT_DEEP],
      [-86, 93, 308, 3.2, 4.2, 3.5, BRASS],
      [-86, -101, 308, 3.2, 4.2, 3.5, BRASS_DARK],
      [-86, 12, 274, 2.0, 4.4, 2.5, BRASS_DARK],
      [158, 2, 162, 198, 2.2, 4.0, OLIVE_DARK],
      [158, 2, 150, 186, 3.8, 2.5, 0x1c261a],
      [158, 99, 164, 4, 5.0, 4.2, BRASS],
      [158, -95, 164, 4, 5.0, 4.2, BRASS_DARK],
      [78, 2, 4.5, 198, 5.0, 4.5, BRASS],
      [238, 2, 4.5, 198, 5.0, 4.5, BRASS_DARK],
      // 顶部三星底座横匾
      [0, H / 2 + 6, 166, 26, 4.5, 12, WALNUT],
      [0, H / 2 + 6, 154, 18, 8.2, 6, OLIVE_DARK],
      [0, H / 2 + 16, 158, 3.2, 10.5, 5, BRASS],
    ];
    this.plaqueRig.add(buildBlocks(boxes));

    // 牌匾顶部 3 枚立体大星章（过关依次嘭嘭点亮！）
    this.starGroup.position.set(0, H / 2 + 6, 13.5);
    for (let i = 0; i < 3; i++) {
      const st = lampPart(AMBER_LAMP, 1.75, 20, 20, 6);
      st.position.set((i - 1) * 44, i === 1 ? 4 : 0, 0);
      st.rotation.z = Math.PI / 4;
      this.starMeshes.push(st);
      this.starGroup.add(st);
    }
    this.plaqueRig.add(this.starGroup);

    this.bannerBar.position.set(-228, -4, 5.8);
    this.plaqueRig.add(this.bannerBar);

    const horizontalPedestal = buildBlocks(
      [],
      [
        { x: 0, y: 0, z: -7, rFront: 48, rBack: 52, depth: 8, color: WALNUT },
        { x: 0, y: 0, z: -1, rFront: 43, rBack: 47, depth: 5, color: BRASS },
        { x: 0, y: 0, z: 2.5, rFront: 38, rBack: 41, depth: 3, color: OLIVE_STEEL },
      ]
    );
    horizontalPedestal.rotation.x = -Math.PI / 2;
    this.pedestal.position.set(158, -56, 26);
    this.pedestal.add(horizontalPedestal);
    this.plaqueRig.add(this.pedestal);

    const steleMesh = buildBlocks([
      [0, 7, 46, 8, 0, 26, PINE_MID],
      [0, 14, 38, 8, 0, 20, STONE_DARK],
      [0, 44, 30, 52, 0, 14, STONE_DARK],
      [-6, 72, 18, 8, 0, 13, STONE_HI],
      [8, 69, 10, 4, 0, 13, STONE_DARK],
      [0, 46, 5, 24, 7.2, 2.5, STONE_HI],
      [0, 51, 15, 5, 7.2, 2.5, STONE_HI],
      [-6, 79, 20, 9, 1, 18, OLIVE_STEEL],
      [-6, 75, 24, 3.5, 2, 21, BRASS_DARK],
    ]);
    this.drawStele.add(steleMesh);
    for (let i = 0; i < 4; i++) {
      const puff = solidPart(0xbcc4c9, 8, 8, 8);
      this.smokePuffs.push(puff);
      this.drawStele.add(puff);
    }
    this.drawStele.visible = false;
    this.pedestal.add(this.drawStele);
  }

  private buildCampButton(): void {
    this.campRig.add(
      buildBlocks([
        ...crateBoxBlocks(112, 54, 15, { slats: 2, frameW: 5, cornerArm: 13 }),
        [0, 0, 92, 36, 2.2, 3.5, BAKELITE],
      ])
    );
    // 顶面纯 3D 营地木屋浮雕（零文字！）
    this.campCap.position.set(0, 0, 6.5);
    this.campCap.add(
      buildBlocks([
        [0, 0, 82, 32, 0, 6.0, OLIVE_STEEL],
        [0, 14.5, 82, 3, 1.5, 5, BRASS],
        [0, -14.5, 82, 3, 1.5, 5, BRASS_DARK],
        [0, -4, 24, 14, 4.5, 4, PINE_WARM],
        [0, 5, 34, 5, 4.8, 4.2, BRASS_BRIGHT],
        [0, 10, 20, 4.5, 4.8, 4.2, BRASS_BRIGHT],
        [0, -6, 7, 9, 5.2, 4.2, COPPER_TIP],
      ])
    );
    this.campRig.add(this.campCap);
  }

  private buildReplayButton(): void {
    const baseBoxes: BoxSpec[] = [
      ...crateBoxBlocks(124, 54, 15, { slats: 2, frameW: 5, cornerArm: 13 }),
      [0, 0, 104, 36, 2.2, 3.5, BAKELITE],
    ];
    this.replayRig.add(buildBlocks(baseBoxes));

    const capBoxes: BoxSpec[] = [
      [0, 0, 94, 32, 0, 6.5, TEAM_RED],
      [0, 14.5, 94, 3, 1.5, 5, BRASS_BRIGHT],
      [0, -14.5, 94, 3, 1.5, 5, BRASS_DARK],
      [-45.5, 0, 3, 28, 1.5, 5, BRASS],
      [45.5, 0, 3, 28, 1.5, 5, BRASS],
      [-6, 0, 24, 7, 4.8, 4.0, BRASS_BRIGHT],
      [6, 6, 9, 6, 4.8, 4.0, BRASS_BRIGHT],
      [6, -6, 9, 6, 4.8, 4.0, BRASS_BRIGHT],
      [13, 0, 8, 7, 5.2, 4.2, AMBER_LAMP],
    ];
    this.replayCap.position.set(0, 0, 6.5);
    this.replayCap.add(buildBlocks(capBoxes));
    this.replayRig.add(this.replayCap);
  }

  private syncSpecimen(sim: Sim): void {
    const sig = `${sim.seed}|${sim.winner}|${sim.totalTurns}|${sim.species}|${sim.stage?.id ?? 0}`;
    if (sig === this.specimenSig) return;
    this.specimenSig = sig;

    if (this.specimenWrap) {
      disposeUi(this.specimenWrap);
      this.specimenWrap = null;
    }

    if (sim.winner === 0 || sim.winner === 1) {
      this.drawStele.visible = false;
      const winTeam = sim.winner;
      const candidates = sim.worms.filter((w: Worm) => w.team === winTeam);
      candidates.sort(
        (a: Worm, b: Worm) =>
          Number(b.alive) - Number(a.alive) ||
          b.damageDealt + b.kills * 50 - (a.damageDealt + a.kills * 50)
      );
      const hero = candidates[0];
      const hat = hero ? hero.hat : 0;

      const wrap = new THREE.Group();
      const raw = buildWormSpecimen(winTeam, hat, 'bazooka', sim.species, {
        bird: hero?.bird,
        slot: hero?.slot,
        isBoss: hero?.isBoss,
      });
      raw.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(raw);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const maxDim = Math.max(0.001, size.x, size.y, size.z);
      const fit = 96 / maxDim;
      raw.scale.multiplyScalar(fit);
      raw.position.set(-center.x * fit, -box.min.y * fit + 4, -center.z * fit);
      raw.traverse(n => {
        const m = n as THREE.Mesh;
        if (m.isMesh) {
          m.castShadow = false;
          m.receiveShadow = false;
        }
      });
      wrap.add(raw);
      this.pedestal.add(wrap);
      this.specimenWrap = wrap;
    } else {
      this.drawStele.visible = true;
    }
  }

  hide(): void {
    this.visible = false;
    this.plaqueRig.visible = false;
    this.campRig.visible = false;
    this.replayRig.visible = false;
    for (const key of RESULT_KEYS) {
      this.L.text.hide(key);
    }
    if (this.specimenWrap) {
      disposeUi(this.specimenWrap);
      this.specimenWrap = null;
    }
    this.specimenSig = '';
  }

  hitAction(x: number, y: number): 'primary' | 'lobby' | null {
    if (!this.visible || !this.replayRig.visible) return null;
    const hw = Math.max(58, 76 * this.k);
    if (
      Math.abs(x - this.btnPos.x) <= hw &&
      y >= this.btnPos.y - 36 * this.k &&
      y <= this.btnPos.y + 44 * this.k + 42
    ) {
      return 'primary';
    }
    if (
      this.campRig.visible &&
      Math.abs(x - this.campPos.x) <= hw &&
      y >= this.campPos.y - 36 * this.k &&
      y <= this.campPos.y + 44 * this.k + 42
    ) {
      return 'lobby';
    }
    return null;
  }

  hit(x: number, y: number): boolean {
    return this.hitAction(x, y) !== null;
  }

  draw(
    sim: Sim,
    age: number,
    device: 'key' | 'pad' | 'touch',
    reward?: ResultRewardView
  ): void {
    this.visible = true;
    const L = this.L;
    const k = Math.max(0.58, Math.min(1.02, Math.min(L.h / 530, L.w / 620)));
    this.k = k;

    this.syncSpecimen(sim);

    const drop = Math.pow(Math.max(0, 1 - Math.min(1, age / 0.42)), 3);
    const cx = Math.round(L.w / 2);
    const cy = Math.round(L.h * 0.38 - drop * 28 * k);

    this.plaqueRig.visible = true;
    mount(L, this.plaqueRig, cx, cy, k, 4);
    this.plaqueRig.rotation.set(
      -0.08 + Math.sin(age * 0.85) * 0.018,
      -0.05 + Math.cos(age * 0.65) * 0.025,
      0
    );

    // 顶部三星勋章依次嘭嘭弹出点亮
    const earnedStars = reward ? reward.stars : sim.winner === 0 ? 3 : 0;
    for (let i = 0; i < 3; i++) {
      const unlockT = 0.22 + i * 0.18;
      const lit = i < earnedStars && age >= unlockT;
      this.starMeshes[i].material = lit ? matLamp(AMBER_LAMP, 1.85) : matSolid(BRASS_DARK);
      const popAge = lit ? Math.min(1, (age - unlockT) / 0.22) : 1;
      const bounce = lit ? 1 + Math.sin(popAge * Math.PI) * 0.32 : 0.78;
      this.starMeshes[i].scale.set(20 * bounce, 20 * bounce, 6);
    }

    this.pedestal.rotation.y = Math.sin(age * 1.5) * 0.42;
    if (this.drawStele.visible) {
      for (let i = 0; i < this.smokePuffs.length; i++) {
        const ph = (age * 0.75 + i * 0.25) % 1;
        const puff = this.smokePuffs[i];
        puff.position.set(
          Math.sin(age * 2 + i * 1.7) * 6,
          86 + ph * 34,
          Math.cos(age * 1.6 + i) * 4
        );
        const s = (1 - ph * 0.55) * (6 + i * 1.2);
        puff.scale.set(s, s, s);
      }
    }

    let redAlive = 0;
    let blueAlive = 0;
    let redDmg = 0;
    let blueDmg = 0;
    let mvp: Worm | null = null;
    let bestScore = -1;
    for (const w of sim.worms) {
      if (w.team === 0) {
        if (w.alive) redAlive++;
        redDmg += Math.round(w.damageDealt);
      } else {
        if (w.alive) blueAlive++;
        blueDmg += Math.round(w.damageDealt);
      }
      const sc = w.damageDealt + w.kills * 60 + (w.alive ? 15 : 0);
      if (sc > bestScore) {
        bestScore = sc;
        mvp = w;
      }
    }

    let winText = CALLOUTS.draw ?? '全员喂鱼 · 两帮泡海澡！';
    let winColor = TXT_CREAM;
    if (sim.winner === 0) {
      winText = sim.stage ? `第 ${sim.stage.id} 关大捷！` : CALLOUTS.win_red;
      winColor = TXT_RED;
      this.bannerBar.material = matLamp(TEAM_RED, 1.25);
    } else if (sim.winner === 1) {
      winText = sim.stage ? `闯关惜败 · 强化再战！` : CALLOUTS.win_blue;
      winColor = TXT_BLUE;
      this.bannerBar.material = matLamp(TEAM_BLUE, 1.25);
    } else {
      this.bannerBar.material = matSolid(BRASS_DARK);
    }

    const leftX = cx - 214 * k;
    const smallScale = k < 0.78 ? 0.55 : 1;
    const bigScale = winText.length > 9 ? smallScale : k >= 0.9 ? 2 : k < 0.78 ? 1 : 1.5;

    const headLabel = sim.stage
      ? `第 ${sim.stage.id} 关 · ${sim.stage.name}`
      : '娱乐乱斗战报';
    label(L, 'res.head', {
      text: headLabel,
      x: leftX,
      y: cy - 76 * k,
      pixScale: smallScale,
      color: TXT_BRASS,
      align: 'left',
    });
    label(L, 'res.title', {
      text: winText,
      x: leftX,
      y: cy - 42 * k,
      pixScale: bigScale,
      color: winColor,
      align: 'left',
    });

    const coinLine =
      reward && reward.coinsAdded > 0
        ? `缴获赏金  +${reward.coinsAdded} 金币${reward.firstClear ? '（首通大奖）' : ''}`
        : `历经回合  第 ${sim.round} 轮（共 ${sim.totalTurns} 手）`;
    label(L, 'res.rounds', {
      text: coinLine,
      x: leftX,
      y: cy + 8 * k,
      pixScale: smallScale,
      color: reward && reward.coinsAdded > 0 ? TXT_BRASS : TXT_CREAM,
      align: 'left',
    });
    label(L, 'res.damage', {
      text: `累计重创  肥鸭帮 ${redDmg} · 大鹅帮 ${blueDmg}`,
      x: leftX,
      y: cy + 33 * k,
      pixScale: smallScale,
      color: TXT_CREAM,
      align: 'left',
    });
    label(L, 'res.alive', {
      text: `存活兵力  肥鸭帮 ${redAlive} · 大鹅帮 ${blueAlive}`,
      x: leftX,
      y: cy + 58 * k,
      pixScale: smallScale,
      color: TXT_MUTED,
      align: 'left',
    });
    if (mvp) {
      label(L, 'res.mvp', {
        text: `头号炮手  ${mvp.name}（${mvp.kills}杀 · ${Math.round(mvp.damageDealt)}伤）`,
        x: leftX,
        y: cy + 83 * k,
        pixScale: smallScale,
        color: TXT_BRASS,
        align: 'left',
      });
    } else {
      L.text.hide('res.mvp');
    }

    const stageCaption =
      sim.winner === 0 || sim.winner === 1
        ? `${TEAM_NAMES[sim.winner]}凯旋`
        : '孤礁残碑';
    label(L, 'res.stage', {
      text: stageCaption,
      x: cx + 158 * k,
      y: cy + 83 * k,
      pixScale: smallScale,
      color: sim.winner === 0 ? TXT_RED : sim.winner === 1 ? TXT_BLUE : TXT_MUTED,
      align: 'center',
    });

    const showBtn = age > 0.42;
    this.campRig.visible = showBtn;
    this.replayRig.visible = showBtn;
    if (showBtn) {
      const btnAge = Math.min(1, (age - 0.42) / 0.26);
      const pop = 1 - Math.pow(1 - btnAge, 3);
      const rowY = Math.round(cy + 156 * k + (1 - pop) * 16 * k);
      const sepX = Math.max(82, Math.round(108 * k));
      this.campPos = { x: cx - sepX, y: rowY };
      this.btnPos = { x: cx + sepX, y: rowY };

      mount(L, this.campRig, this.campPos.x, this.campPos.y, k * pop * 0.96, 5);
      this.campRig.rotation.set(-0.14, -Math.sin(age * 1.4) * 0.04, 0);
      this.campCap.position.z = 6.5;

      mount(L, this.replayRig, this.btnPos.x, this.btnPos.y, k * pop, 5);
      this.replayRig.rotation.set(-0.14, Math.sin(age * 1.4) * 0.04, 0);
      this.replayCap.position.z = 6.5 + Math.sin(age * 4.2) * 0.9;

      const againY = rowY + Math.round(30 * k) + 13;
      label(L, 'res.camp', {
        text: '回营地强化',
        x: this.campPos.x,
        y: againY,
        pixScale: smallScale,
        color: TXT_CREAM,
        align: 'center',
      });

      const primaryText =
        sim.stage && sim.winner === 0 && reward?.hasNextStage
          ? `下一关（第${sim.stage.id + 1}关）`
          : sim.stage
            ? '重战本关'
            : '再来一局';
      label(L, 'res.again', {
        text: primaryText,
        x: this.btnPos.x,
        y: againY,
        pixScale: smallScale,
        color: TXT_BRASS,
        align: 'center',
      });

      if (device === 'key') {
        label(L, 'res.hint', {
          text: '按 Enter / 空格继续',
          x: cx,
          y: againY + 19,
          pixScale: smallScale,
          color: TXT_MUTED,
          align: 'center',
        });
      } else {
        L.text.hide('res.hint');
      }
    } else {
      L.text.hide('res.camp');
      L.text.hide('res.again');
      L.text.hide('res.hint');
    }
  }

  dispose(): void {
    this.hide();
    disposeUi(this.plaqueRig);
    disposeUi(this.campRig);
    disposeUi(this.replayRig);
  }
}
