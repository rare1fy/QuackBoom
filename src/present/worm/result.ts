// 《嘎嘎乱炸》A1 荒野乱斗风对局结算面板（WormResult — 1536×1024 设计空间居中适配 + 四切面按钮）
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
  drawBrawlFx,
  drawBrawlIcon,
  drawBrawlText,
  drawHeroAvatarCard,
  drawSkewPanel,
  makeUiViewport,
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
    const vp = makeUiViewport(L.w, L.h);

    const pop = 1 - Math.pow(Math.max(0, 1 - Math.min(1, age / 0.34)), 3);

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

    this.qBoard.place(
      L,
      vp,
      248,
      148,
      1040,
      528,
      0.5,
      0.5,
      `resA1|${sim.winner}|${litStars}|${reward?.coinsAdded ?? 0}|${redDmg}|${blueDmg}|${mvp?.name ?? ''}`,
      ctx => {
        if (won) {
          drawBrawlFx(ctx, 'loot_confetti', 110, 110, 210, 170, -0.2);
          drawBrawlFx(ctx, 'loot_confetti', 930, 110, 210, 170, 0.25);
        }

        drawSkewPanel(ctx, 24, 54, 992, 444, {
          skew: -0.05,
          topCol: BS_NAVY_TOP,
          botCol: BS_NAVY_BOT,
          lipCol: BS_NAVY_LIP,
          lipH: 12,
          borderW: 5.5,
          radius: 18,
          bevel: 10,
          glowCol: won ? '#ffe938' : undefined,
          glowW: won ? 10 : 0,
        });

        // 顶部金翼/大绶带
        drawSkewPanel(ctx, 188, 8, 664, 92, {
          skew: -0.14,
          topCol: won ? BS_BLUE_TOP : sim.winner === 1 ? BS_RED_TOP : BS_PURPLE_TOP,
          botCol: won ? BS_BLUE_BOT : sim.winner === 1 ? BS_RED_BOT : BS_PURPLE_BOT,
          lipCol: won ? BS_BLUE_LIP : BS_RED_LIP,
          lipH: 9,
          borderW: 5.2,
          radius: 14,
          bevel: 8,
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
        drawBrawlText(ctx, winTitle, 520, 54, {
          size: 44,
          color: won ? '#ffee42' : '#ffffff',
          botColor: '#ffffff',
          strokeW: 11,
        });

        for (let s = 0; s < 3; s++) {
          ctx.save();
          if (s >= litStars) ctx.filter = 'grayscale(1) brightness(0.6)';
          drawBrawlIcon(ctx, 'star', 350 + (s - 1) * 86, 158, s === 1 ? 86 : 70);
          ctx.restore();
        }

        const lx = 72;
        const coinTxt =
          reward && reward.coinsAdded > 0
            ? `缴获赏金: +${reward.coinsAdded} 金币${reward.firstClear ? ' (首通大奖!)' : ''}`
            : `对局轮次: 第 ${sim.round} 轮 (共 ${sim.totalTurns} 手)`;
        drawBrawlText(ctx, coinTxt, lx, 246, {
          size: 28,
          align: 'left',
          color: '#ffe94a',
          strokeW: 7,
        });
        drawBrawlText(ctx, `累计重创: ${TEAM_NAMES[0]} ${redDmg}  ·  ${TEAM_NAMES[1]} ${blueDmg}`, lx, 304, {
          size: 25,
          align: 'left',
          color: '#ffffff',
          strokeW: 6.5,
        });
        drawBrawlText(ctx, `存活兵力: ${TEAM_NAMES[0]} ${redAlive}只  ·  ${TEAM_NAMES[1]} ${blueAlive}只`, lx, 360, {
          size: 25,
          align: 'left',
          color: '#cfe3ff',
          strokeW: 6.5,
        });
        if (mvp) {
          drawBrawlText(ctx, `全场最佳: ${mvp.name} (${mvp.kills}杀 · ${Math.round(mvp.damageDealt)}伤)`, lx, 418, {
            size: 25,
            align: 'left',
            color: '#75ff8e',
            strokeW: 6.5,
          });
        }

        // 右侧 MVP 高精肖像金卡
        drawHeroAvatarCard(ctx, mvpHero, 686, 128, 286, 326, {
          topCol: won ? BS_YELLOW_TOP : BS_SKY_TOP,
          botCol: won ? BS_YELLOW_BOT : BS_SKY_BOT,
          lipCol: won ? BS_YELLOW_LIP : BS_SKY_LIP,
          lipH: 9,
          selected: won,
          borderW: 5.0,
          radius: 14,
          skew: -0.06,
          portraitScale: 0.96,
        });
        drawBrawlIcon(ctx, 'trophy', 728, 162, 60);
        drawBrawlText(ctx, mvp?.name ?? HERO_SPECS[mvpHero].name, 829, 422, {
          size: 28,
          color: '#ffffff',
          strokeW: 7.5,
        });
      },
      { scale: Math.max(0.2, pop), offsetY: -(1 - pop) * 34 },
    );

    this.buttonsReady = age > 0.36;
    if (this.buttonsReady) {
      const bPop = 1 - Math.pow(Math.max(0, 1 - Math.min(1, (age - 0.36) / 0.22)), 3);

      this.qLobbyBtn.place(
        L,
        vp,
        342,
        712,
        408,
        122,
        0.5,
        0.5,
        'resLobbyA1',
        ctx => {
          drawSkewPanel(ctx, 12, 8, 384, 94, {
            skew: -0.16,
            topCol: BS_SKY_TOP,
            botCol: BS_SKY_BOT,
            lipCol: BS_SKY_LIP,
            lipH: 11,
            borderW: 5.2,
            radius: 12,
            bevel: 9,
          });
          drawBrawlText(ctx, '‹ 回大厅强化', 204, 55, {
            size: 34,
            color: '#ffffff',
            strokeW: 8.5,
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
      this.qPrimaryBtn.place(
        L,
        vp,
        788,
        712,
        424,
        122,
        0.5,
        0.5,
        `resPriA1|${primaryTxt}`,
        ctx => {
          drawSkewPanel(ctx, 12, 8, 400, 94, {
            skew: -0.16,
            topCol: BS_YELLOW_TOP,
            botCol: BS_YELLOW_BOT,
            lipCol: BS_YELLOW_LIP,
            lipH: 11,
            borderW: 5.2,
            radius: 12,
            bevel: 9,
          });
          drawBrawlText(ctx, primaryTxt, 212, 55, {
            size: 34,
            color: '#ffffff',
            strokeW: 8.5,
            maxWidth: 356,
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
