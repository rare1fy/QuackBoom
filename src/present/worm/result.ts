// 轰虫战纪 3D 战果结算纪念牌匾：厚重胡桃木镶黄铜包角战果牌匾 + 右侧旋转虫兵标本展台（平局立冒烟石碑）+ 立体黄铜回旋重开起爆钮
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
  WOOD_EDGE,
  brassCornerBlocks,
  buildBlocks,
  crateBoxBlocks,
  disposeUi,
  label,
  matLamp,
  matSolid,
  mount,
  solidPart,
  uiGroup,
  type BoxSpec,
} from './uiKit';

const RESULT_KEYS = [
  'res.head',
  'res.title',
  'res.rounds',
  'res.damage',
  'res.alive',
  'res.mvp',
  'res.stage',
  'res.again',
  'res.hint',
];

export class WormResult {
  visible = false;

  private plaqueRig: THREE.Group;
  private replayRig: THREE.Group;
  private replayCap: THREE.Group;
  private bannerBar: THREE.Mesh;
  private pedestal: THREE.Group;
  private specimenWrap: THREE.Group | null = null;
  private drawStele: THREE.Group;
  private smokePuffs: THREE.Mesh[] = [];
  private specimenSig = '';

  private btnPos = { x: 640, y: 500 };
  private k = 1;

  constructor(private L: UiLayer) {
    // 居中弹出的大结算牌匾适度自控三维倾角，展现厚实木纹侧面与黄铜包角
    this.plaqueRig = uiGroup(L, { noTilt: true });
    this.replayRig = uiGroup(L, { noTilt: true });
    this.replayCap = new THREE.Group();
    this.pedestal = new THREE.Group();
    this.drawStele = new THREE.Group();
    this.bannerBar = solidPart(BRASS, 7, 168, 5.5);

    this.buildPlaque();
    this.buildReplayButton();
    this.hide();
  }

  private buildPlaque(): void {
    const W = 524;
    const H = 236;
    const boxes: BoxSpec[] = [
      // 厚重军工胡桃木镶松木板条主牌匾（深达 22 单位）
      ...crateBoxBlocks(W, H, 22, { slats: 5, frameW: 8.5, cornerArm: 22 }),
      // 左侧深胡桃黑漆铭文内衬板
      [-86, -4, 304, 194, 2.4, 3.6, WALNUT_DEEP],
      [-86, 91, 306, 3.2, 4.2, 3.5, BRASS],
      [-86, -99, 306, 3.2, 4.2, 3.5, BRASS_DARK],
      [-86, 12, 272, 2.0, 4.4, 2.5, BRASS_DARK],
      // 右侧标本神龛凹槽与军绿钢衬底
      [158, 2, 162, 198, 2.2, 4.0, OLIVE_DARK],
      [158, 2, 150, 186, 3.8, 2.5, 0x1c261a],
      // 神龛四周黄铜细镶框
      [158, 99, 164, 4, 5.0, 4.2, BRASS],
      [158, -95, 164, 4, 5.0, 4.2, BRASS_DARK],
      [78, 2, 4.5, 198, 5.0, 4.5, BRASS],
      [238, 2, 4.5, 198, 5.0, 4.5, BRASS_DARK],
      // 牌匾顶部中央立体黄铜双炮军功徽章座（纯实物造型，0文字）
      [0, H / 2 + 3, 86, 16, 4.5, 10, WALNUT],
      [0, H / 2 + 3, 78, 12, 7.5, 6, BRASS],
      [-18, H / 2 + 3, 22, 4.5, 10.8, 4, BRASS_BRIGHT],
      [18, H / 2 + 3, 22, 4.5, 10.8, 4, BRASS_BRIGHT],
      [0, H / 2 + 4, 14, 14, 11.5, 5, COPPER_TIP],
      [0, H / 2 + 4, 7, 7, 13.8, 3, BRASS_BRIGHT],
    ];
    this.plaqueRig.add(buildBlocks(boxes));

    // 左侧立体队色旗帜立条
    this.bannerBar.position.set(-228, -4, 5.8);
    this.plaqueRig.add(this.bannerBar);

    // 右侧立体旋转八角黄铜镶胡桃木展台转盘（合并为单网格）
    const horizontalPedestal = buildBlocks(
      [],
      [
        { x: 0, y: 0, z: -7, rFront: 48, rBack: 52, depth: 8, color: WALNUT },
        { x: 0, y: 0, z: -1, rFront: 43, rBack: 47, depth: 5, color: BRASS },
        { x: 0, y: 0, z: 2.5, rFront: 38, rBack: 41, depth: 3, color: OLIVE_STEEL },
      ],
    );
    horizontalPedestal.rotation.x = -Math.PI / 2;

    this.pedestal.position.set(158, -56, 26);
    this.pedestal.add(horizontalPedestal);
    this.plaqueRig.add(this.pedestal);

    // 平局时展示的 3D 冒烟断石碑（青灰方石碑 + 十字刻槽 + 歪扣残破黄铜军盔 + 袅袅方块轻烟）
    const steleMesh = buildBlocks([
      [0, 7, 46, 8, 0, 26, PINE_MID],            // 泥土碎岩基座
      [0, 14, 38, 8, 0, 20, STONE_DARK],         // 碑座
      [0, 44, 30, 52, 0, 14, STONE_DARK],        // 石碑主干
      [-6, 72, 18, 8, 0, 13, STONE_HI],          // 断碑平顶左阶（横平竖直断口）
      [8, 69, 10, 4, 0, 13, STONE_DARK],         // 断碑平顶右阶
      [0, 46, 5, 24, 7.2, 2.5, STONE_HI],        // 正面纪念刻纹竖槽
      [0, 51, 15, 5, 7.2, 2.5, STONE_HI],        // 正面纪念刻纹横槽
      // 碑顶歪扣的一顶战损黄铜钢盔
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

  private buildReplayButton(): void {
    // 立体黄铜起爆重开钮底座（表面零文字，嵌立体回旋重开箭头浮雕）
    const baseBoxes: BoxSpec[] = [
      ...crateBoxBlocks(116, 54, 15, { slats: 2, frameW: 5, cornerArm: 13 }),
      [0, 0, 96, 36, 2.2, 3.5, BAKELITE],
    ];
    this.replayRig.add(buildBlocks(baseBoxes));

    // 可微跳凸起的赤红镶亮黄铜按钮盘 + 立体回旋双箭头浮雕
    const capBoxes: BoxSpec[] = [
      [0, 0, 86, 32, 0, 6.5, TEAM_RED],
      [0, 14.5, 86, 3, 1.5, 5, BRASS_BRIGHT],
      [0, -14.5, 86, 3, 1.5, 5, BRASS_DARK],
      [-41.5, 0, 3, 28, 1.5, 5, BRASS],
      [41.5, 0, 3, 28, 1.5, 5, BRASS],
      // 顶面立体亮黄铜回旋重开浮雕（正交方环回旋箭头，0文字！）
      [-1, 8.5, 26, 4, 4.8, 3.8, BRASS_BRIGHT],  // 上回旋臂
      [11, 1.5, 4.2, 14, 4.8, 3.8, BRASS_BRIGHT],// 右侧下降臂
      [1, -8.5, 26, 4, 4.8, 3.8, BRASS],         // 下回旋臂
      [-11, -1.5, 4.2, 14, 4.8, 3.8, BRASS],     // 左侧上升臂
      // 上方顺时针双阶箭头尖
      [11, 8.5, 6, 9.5, 5.2, 4.2, AMBER_LAMP],
      [15.5, 8.5, 4.5, 5.5, 5.2, 4.2, AMBER_LAMP],
      // 下方对称回旋箭头尖
      [-11, -8.5, 6, 9.5, 5.2, 4.2, AMBER_LAMP],
      [-15.5, -8.5, 4.5, 5.5, 5.2, 4.2, AMBER_LAMP],
    ];
    this.replayCap.position.set(0, 0, 6.5);
    this.replayCap.add(buildBlocks(capBoxes));
    this.replayRig.add(this.replayCap);
  }

  private syncSpecimen(sim: Sim): void {
    const sig = `${sim.seed}|${sim.winner}|${sim.totalTurns}|${sim.species}`;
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
          Number(b.alive) - Number(a.alive) || b.damageDealt + b.kills * 50 - (a.damageDealt + a.kills * 50),
      );
      const hero = candidates[0];
      const hat = hero ? hero.hat : 0;

      const wrap = new THREE.Group();
      const raw = buildWormSpecimen(winTeam, hat, 'bazooka', sim.species);
      raw.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(raw);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const maxDim = Math.max(0.001, size.x, size.y, size.z);
      const fit = 98 / maxDim;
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

  hit(x: number, y: number): boolean {
    if (!this.visible || !this.replayRig.visible) return false;
    const hw = Math.max(64, 96 * this.k);
    return Math.abs(x - this.btnPos.x) <= hw && y >= this.btnPos.y - 36 * this.k && y <= this.btnPos.y + 44 * this.k + 42;
  }

  draw(sim: Sim, age: number, device: 'key' | 'pad' | 'touch'): void {
    this.visible = true;
    const L = this.L;
    // 同时适配 1280×720 桌面与 844×390 手机横屏，上下左右留足安全边距
    const k = Math.max(0.58, Math.min(1.02, Math.min(L.h / 520, L.w / 620)));
    this.k = k;

    this.syncSpecimen(sim);

    const drop = Math.pow(Math.max(0, 1 - Math.min(1, age / 0.42)), 3);
    const cx = Math.round(L.w / 2);
    const cy = Math.round(L.h * 0.38 - drop * 28 * k);

    this.plaqueRig.visible = true;
    mount(L, this.plaqueRig, cx, cy, k, 4);
    // 赋予沉稳微倾透视，露出厚实的胡桃木上下侧边与立体黄铜包角
    this.plaqueRig.rotation.set(
      -0.08 + Math.sin(age * 0.85) * 0.018,
      -0.05 + Math.cos(age * 0.65) * 0.025,
      0,
    );

    // 右侧展台围绕正面左右摆动展示，确保虫兵大眼、挑眉表情与武器始终朝向玩家镜头
    this.pedestal.rotation.y = Math.sin(age * 1.5) * 0.42;
    if (this.drawStele.visible) {
      for (let i = 0; i < this.smokePuffs.length; i++) {
        const ph = (age * 0.75 + i * 0.25) % 1;
        const puff = this.smokePuffs[i];
        puff.position.set(Math.sin(age * 2 + i * 1.7) * 6, 86 + ph * 34, Math.cos(age * 1.6 + i) * 4);
        const s = (1 - ph * 0.55) * (6 + i * 1.2);
        puff.scale.set(s, s, s);
      }
    }

    // 统计两队战果数据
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

    // 胜负标题与配色
    let winText = CALLOUTS.draw ?? '同归于尽 · 孤礁空无一虫';
    let winColor = TXT_CREAM;
    if (sim.winner === 0) {
      winText = CALLOUTS.win_red ?? '赤盔队独霸孤礁';
      winColor = TXT_RED;
      this.bannerBar.material = matLamp(TEAM_RED, 1.45);
    } else if (sim.winner === 1) {
      winText = CALLOUTS.win_blue ?? '苍镜队笑到最后';
      winColor = TXT_BLUE;
      this.bannerBar.material = matLamp(TEAM_BLUE, 1.45);
    } else {
      this.bannerBar.material = matSolid(BRASS_DARK);
    }

    const leftX = cx - 214 * k;
    const smallScale = k < 0.78 ? 0.75 : 1;
    const bigScale = winText.length > 9 ? smallScale : k >= 0.9 ? 2 : 1;

    label(L, 'res.head', {
      text: '战果铭牌',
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
    label(L, 'res.rounds', {
      text: `历经回合  第 ${sim.round} 轮（共 ${sim.totalTurns} 手）`,
      x: leftX,
      y: cy + 8 * k,
      pixScale: smallScale,
      color: TXT_CREAM,
      align: 'left',
    });
    label(L, 'res.damage', {
      text: `累计重创  ${TEAM_NAMES[0]} ${redDmg} · ${TEAM_NAMES[1]} ${blueDmg}`,
      x: leftX,
      y: cy + 33 * k,
      pixScale: smallScale,
      color: TXT_CREAM,
      align: 'left',
    });
    label(L, 'res.alive', {
      text: `存活兵力  ${TEAM_NAMES[0]} ${redAlive} · ${TEAM_NAMES[1]} ${blueAlive}`,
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

    // 展台下方铭文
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

    // 下方立体黄铜回旋起爆重开钮（0.45 秒弹出，按钮表面零文字，下方附「再来一局」像素字）
    const showBtn = age > 0.45;
    this.replayRig.visible = showBtn;
    if (showBtn) {
      const btnAge = Math.min(1, (age - 0.45) / 0.28);
      const pop = 1 - Math.pow(1 - btnAge, 3);
      this.btnPos = { x: cx, y: Math.round(cy + 154 * k + (1 - pop) * 16 * k) };
      mount(L, this.replayRig, this.btnPos.x, this.btnPos.y, k * pop, 5);
      this.replayRig.rotation.set(-0.14, Math.sin(age * 1.4) * 0.04, 0);
      this.replayCap.position.z = 6.5 + Math.sin(age * 4.2) * 0.9;

      const againY = this.btnPos.y + Math.round(30 * k) + 14;
      label(L, 'res.again', {
        text: '再来一局',
        x: this.btnPos.x,
        y: againY,
        pixScale: smallScale,
        color: TXT_BRASS,
        align: 'center',
      });
      if (device === 'key') {
        label(L, 'res.hint', {
          text: '按 Enter / 空格',
          x: this.btnPos.x,
          y: againY + 20,
          pixScale: smallScale,
          color: TXT_MUTED,
          align: 'center',
        });
      } else if (device === 'pad') {
        label(L, 'res.hint', {
          text: '按 A 键重开',
          x: this.btnPos.x,
          y: againY + 20,
          pixScale: smallScale,
          color: TXT_MUTED,
          align: 'center',
        });
      } else {
        L.text.hide('res.hint');
      }
    } else {
      L.text.hide('res.again');
      L.text.hide('res.hint');
    }
  }

  dispose(): void {
    this.hide();
    disposeUi(this.plaqueRig);
    disposeUi(this.replayRig);
  }
}
