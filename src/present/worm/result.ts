// 《嘎嘎乱炸》A1 荒野乱斗风对局结算面板（WormResult）
// 三星金章弹出 + MVP 体素鹅鸭高清肖像卡 + 赏金战损统计 + 蓝金斜切【回大厅强化 / 下一关!】双按钮。
import { HERO_SPECS, type HeroId } from '../../core/worm/campaign';
import { CALLOUTS, TEAM_NAMES } from '../../core/worm/names';
import type { Sim, Worm } from '../../core/worm/sim';
import type { UiLayer } from '../ui3d/layer';
import {
  BS_BLUE_BOT,
  BS_BLUE_LIP,
  BS_BLUE_TOP,
  BS_NAVY_BOT,
  BS_NAVY_LIP,
  BS_NAVY_TOP,
  BS_PURPLE_BOT,
  BS_PURPLE_LIP,
  BS_PURPLE_TOP,
  BS_RED_BOT,
  BS_RED_LIP,
  BS_RED_TOP,
  BS_SKY_BOT,
  BS_SKY_LIP,
  BS_SKY_TOP,
  BS_YELLOW_BOT,
  BS_YELLOW_LIP,
  BS_YELLOW_TOP,
  BrawlQuad,
  drawBrawlIcon,
  drawBrawlText,
  drawHeroAvatarCard,
  drawSkewPanel,
} from './brawlUiKit';

export interface ResultRewardView {
  stars: number;
  coinsAdded: number;
  firstClear: boolean;
  hasNextStage: boolean;
}

function guessMvpHeroId(mvp: Worm | null): HeroId {
  if (!mvp) return 'snowball';
  if (mvp.bird === 'goose') return mvp.slot === 1 ? 'lion_king' : 'white_boss';
  if (mvp.slot === 1) return 'squeaky';
  if (mvp.slot === 2) return 'mallard';
  if (mvp.slot === 3) return 'chonker';
  return 'snowball';
}

export class WormResult {
  visible = false;
  private qBoard: BrawlQuad;
  private qLobbyBtn: BrawlQuad;
  private qPrimaryBtn: BrawlQuad;
  private buttonsReady = false;

  constructor(private L: UiLayer) {
    const host = L.text.scene;
    this.qBoard = new BrawlQuad(host, 34);
    this.qLobbyBtn = new BrawlQuad(host, 36);
    this.qPrimaryBtn = new BrawlQuad(host, 36);
  }

  hide(): void {
    this.visible = false;
    this.buttonsReady = false;
    this.qBoard.hide();
    this.qLobbyBtn.hide();
    this.qPrimaryBtn.hide();
  }

  hitAction(x: number, y: number): 'primary' | 'lobby' | null {
    if (!this.visible || !this.buttonsReady) return null;
    if (this.qPrimaryBtn.hit(x, y, 6)) return 'primary';
    if (this.qLobbyBtn.hit(x, y, 6)) return 'lobby';
    return null;
  }

  hit(x: number, y: number): boolean {
    return this.hitAction(x, y) !== null;
  }

  draw(
    sim: Sim,
    age: number,
    device: 'key' | 'pad' | 'touch',
    reward?: ResultRewardView,
  ): void {
    this.visible = true;
    const L = this.L;
    const k = Math.max(0.56, Math.min(1.04, Math.min(L.h / 660, L.w / 1180)));

    const pop = 1 - Math.pow(Math.max(0, 1 - Math.min(1, age / 0.34)), 3);
    const cx = Math.round(L.w * 0.5);
    const cy = Math.round(L.h * 0.42 - (1 - pop) * 26 * k);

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

    const won = sim.winner === 0;
    const earnedStars = reward ? reward.stars : won ? 3 : 0;
    const litStars = Math.min(earnedStars, Math.max(0, Math.floor((age - 0.16) / 0.16) + 1));
    const mvpHero = guessMvpHeroId(mvp);

    const bW = Math.round(740 * k);
    const bH = Math.round(360 * k);
    this.qBoard.update(
      L,
      cx,
      cy,
      bW,
      bH,
      `res|${sim.winner}|${litStars}|${reward?.coinsAdded ?? 0}|${redDmg}|${blueDmg}|${mvp?.name ?? ''}`,
      (ctx, w, h) => {
        drawSkewPanel(ctx, 16 * k, 36 * k, w - 32 * k, h - 52 * k, {
          skew: -0.05,
          topCol: BS_NAVY_TOP,
          botCol: BS_NAVY_BOT,
          lipCol: BS_NAVY_LIP,
          lipH: 8 * k,
          borderW: 4.2 * k,
          radius: 14 * k,
          glowCol: won ? '#ffe938' : undefined,
          glowW: won ? 6 * k : 0,
        });

        // 顶部大绶带 + 三星勋章
        const ribW = 460 * k;
        drawSkewPanel(ctx, (w - ribW) * 0.5, 6 * k, ribW, 64 * k, {
          skew: -0.09,
          topCol: won ? BS_BLUE_TOP : sim.winner === 1 ? BS_RED_TOP : BS_PURPLE_TOP,
          botCol: won ? BS_BLUE_BOT : sim.winner === 1 ? BS_RED_BOT : BS_PURPLE_BOT,
          lipCol: won ? BS_BLUE_LIP : BS_RED_LIP,
          lipH: 5 * k,
          borderW: 3.8 * k,
          radius: 10 * k,
        });

        const winTitle = won
          ? sim.stage
            ? `第 ${sim.stage.id} 关大捷!`
            : CALLOUTS.win_red
          : sim.winner === 1
            ? sim.stage
              ? '闯关惜败 · 再战!'
              : CALLOUTS.win_blue
            : '两败俱伤 · 平局!';
        drawBrawlText(ctx, winTitle, w * 0.5, 38 * k, {
          size: Math.round(28 * k),
          color: won ? '#ffe94a' : '#ffffff',
        });

        // 三星展示列
        for (let s = 0; s < 3; s++) {
          ctx.save();
          if (s >= litStars) ctx.filter = 'grayscale(1) brightness(0.6)';
          drawBrawlIcon(ctx, 'star', w * 0.34 + (s - 1) * 58 * k, 108 * k, (s === 1 ? 58 : 48) * k);
          ctx.restore();
        }

        // 左侧战报统计
        const lx = 48 * k;
        const coinTxt =
          reward && reward.coinsAdded > 0
            ? `缴获赏金: +${reward.coinsAdded} 金币${reward.firstClear ? ' (首通大奖!)' : ''}`
            : `对局轮次: 第 ${sim.round} 轮 (共 ${sim.totalTurns} 手)`;
        drawBrawlText(ctx, coinTxt, lx, 166 * k, {
          size: Math.round(19 * k),
          align: 'left',
          color: '#ffe94a',
        });
        drawBrawlText(ctx, `累计重创: ${TEAM_NAMES[0]} ${redDmg}  ·  ${TEAM_NAMES[1]} ${blueDmg}`, lx, 206 * k, {
          size: Math.round(17 * k),
          align: 'left',
          color: '#ffffff',
        });
        drawBrawlText(ctx, `存活兵力: ${TEAM_NAMES[0]} ${redAlive}只  ·  ${TEAM_NAMES[1]} ${blueAlive}只`, lx, 244 * k, {
          size: Math.round(17 * k),
          align: 'left',
          color: '#cfe3ff',
        });
        if (mvp) {
          drawBrawlText(ctx, `全场最佳: ${mvp.name} (${mvp.kills}杀 · ${Math.round(mvp.damageDealt)}伤)`, lx, 282 * k, {
            size: Math.round(17 * k),
            align: 'left',
            color: '#75ff8e',
          });
        }

        // 右侧 MVP 角色金卡
        const cardW = 206 * k;
        const cardH = 216 * k;
        const rx = w - cardW - 44 * k;
        const ry = 88 * k;
        drawHeroAvatarCard(ctx, mvpHero, rx, ry, cardW, cardH, {
          topCol: won ? BS_YELLOW_TOP : BS_SKY_TOP,
          botCol: won ? BS_YELLOW_BOT : BS_SKY_BOT,
          lipCol: won ? BS_YELLOW_LIP : BS_SKY_LIP,
          lipH: 5 * k,
          selected: won,
          borderW: 3.6 * k,
          radius: 10 * k,
          skew: -0.06,
        });
        drawBrawlIcon(ctx, 'trophy', rx + 28 * k, ry + 22 * k, 40 * k);
        drawBrawlText(ctx, mvp?.name ?? HERO_SPECS[mvpHero].name, rx + cardW * 0.5, ry + cardH - 22 * k, {
          size: Math.round(18 * k),
          color: '#ffffff',
        });
      },
      { scale: Math.max(0.2, pop) },
    );

    this.buttonsReady = age > 0.36;
    if (this.buttonsReady) {
      const bPop = 1 - Math.pow(Math.max(0, 1 - Math.min(1, (age - 0.36) / 0.22)), 3);
      const btnY = cy + Math.round(218 * k);
      const btnW = Math.round(268 * k);
      const btnH = Math.round(72 * k);

      this.qLobbyBtn.update(
        L,
        cx - Math.round(152 * k),
        btnY,
        btnW,
        btnH,
        'resLobby',
        (ctx, w, h) => {
          drawSkewPanel(ctx, 8 * k, 5 * k, w - 16 * k, h - 14 * k, {
            topCol: BS_SKY_TOP,
            botCol: BS_SKY_BOT,
            lipCol: BS_SKY_LIP,
            lipH: 6 * k,
            borderW: 3.6 * k,
            radius: 10 * k,
          });
          drawBrawlText(ctx, '‹ 回大厅强化', w * 0.5, h * 0.45, {
            size: Math.round(22 * k),
            color: '#ffffff',
          });
        },
        { scale: Math.max(0.1, bPop) },
      );

      const primaryTxt =
        sim.stage && won && reward?.hasNextStage
          ? `下一关 (第${sim.stage.id + 1}关)!`
          : sim.stage
            ? '重战本关!'
            : `再来一局!${device === 'key' ? ' [Enter]' : ''}`;
      this.qPrimaryBtn.update(
        L,
        cx + Math.round(152 * k),
        btnY,
        btnW,
        btnH,
        `resPri|${primaryTxt}`,
        (ctx, w, h) => {
          drawSkewPanel(ctx, 8 * k, 5 * k, w - 16 * k, h - 14 * k, {
            topCol: BS_YELLOW_TOP,
            botCol: BS_YELLOW_BOT,
            lipCol: BS_YELLOW_LIP,
            lipH: 6 * k,
            borderW: 3.8 * k,
            radius: 10 * k,
          });
          drawBrawlText(ctx, primaryTxt, w * 0.5, h * 0.45, {
            size: Math.round(22 * k),
            color: '#ffffff',
            maxWidth: w - 28 * k,
          });
        },
        { scale: Math.max(0.1, bPop) },
      );
    }
  }

  dispose(): void {
    this.qBoard.dispose();
    this.qLobbyBtn.dispose();
    this.qPrimaryBtn.dispose();
  }
}
