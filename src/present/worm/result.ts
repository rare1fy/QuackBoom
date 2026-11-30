// 《嘎嘎乱炸》A1 荒野乱斗风对局结算面板（WormResult — 三徽章战果卡片 + 胜方 MVP / 敌方首恶分离 + 贝塞尔飞币粒子 + 战败一键强化）
import { HERO_SPECS, type HeroId } from '../../core/worm/campaign';
import { CALLOUTS } from '../../core/worm/names';
import type { Sim, Worm } from '../../core/worm/sim';
import type { UiLayer } from '../ui3d/layer';
import {
  BS_BLUE_BOT,
  BS_BLUE_LIP,
  BS_BLUE_TOP,
  BS_GREEN_BOT,
  BS_GREEN_LIP,
  BS_GREEN_TOP,
  BS_NAVY_BOT,
  BS_NAVY_LIP,
  BS_NAVY_TOP,
  BS_ORANGE_BOT,
  BS_ORANGE_LIP,
  BS_ORANGE_TOP,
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
  UiFlyOverlay,
  drawBrawlFx,
  drawBrawlIcon,
  drawBrawlText,
  drawEmptyBrawlStar,
  drawHeroAvatarCard,
  drawSkewPanel,
  drawVectorChevron,
  makeUiViewport,
  type BrawlIconId,
} from './brawlUiKit';

export interface ResultRewardView {
  stars: number;
  coinsAdded: number;
  trophiesAdded?: number;
  tokensAdded?: number;
  firstClear: boolean;
  hasNextStage: boolean;
  myTeam?: 0 | 1;
  isOnline?: boolean;
  rematchVoted?: boolean;
}

function resolveFriendlyHeroId(mvp: Worm | null): HeroId {
  if (!mvp) return 'snowball';
  if (mvp.heroId && mvp.heroId in HERO_SPECS) return mvp.heroId;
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
  private flyFx: UiFlyOverlay;
  private flyTriggered = false;
  private lastAge = 0;
  private buttonsReady = false;

  constructor(private L: UiLayer) {
    const host = L.text.scene;
    this.qBoard = new BrawlQuad(host, 34);
    this.qLobbyBtn = new BrawlQuad(host, 36);
    this.qPrimaryBtn = new BrawlQuad(host, 36);
    this.flyFx = new UiFlyOverlay(L);
  }

  hide(): void {
    this.visible = false;
    this.buttonsReady = false;
    this.flyTriggered = false;
    this.lastAge = 0;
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
    const dt = Math.max(0.008, Math.min(0.05, age - this.lastAge || 1 / 60));
    if (age < this.lastAge) this.flyTriggered = false;
    this.lastAge = age;

    const pop = 1 - Math.pow(Math.max(0, 1 - Math.min(1, age / 0.34)), 3);

    const myTeam: 0 | 1 = reward?.myTeam ?? 0;
    const foeTeam: 0 | 1 = myTeam === 0 ? 1 : 0;
    const isOnline = !!reward?.isOnline;

    let duckAlive = 0;
    let duckTotal = 0;
    let duckDmg = 0;
    let geeseDrowned = 0;
    for (const w of sim.worms) {
      if (w.team === myTeam) {
        duckTotal++;
        if (w.alive) duckAlive++;
        duckDmg += Math.round(w.damageDealt);
      } else if (!w.alive) {
        geeseDrowned++;
      }
    }

    const won = sim.winner === myTeam;
    const lost = sim.winner === foeTeam;
    // MVP 严格从胜方阵营选出（胜利选我方最佳英雄，惜败选敌方最佳角色）
    const targetTeam: 0 | 1 = won ? myTeam : foeTeam;
    let mvp: Worm | null = null;
    let bestScore = -1;
    for (const w of sim.worms) {
      if (w.team !== targetTeam) continue;
      const sc = w.damageDealt + w.kills * 60 + (w.alive ? 15 : 0);
      if (sc > bestScore) {
        bestScore = sc;
        mvp = w;
      }
    }

    const earnedStars = reward ? reward.stars : won ? 3 : 0;
    const litStars = Math.min(earnedStars, Math.max(0, Math.floor((age - 0.16) / 0.16) + 1));
    const mvpHero = resolveFriendlyHeroId(mvp);
    const coinsAdded = reward?.coinsAdded ?? 0;
    const trophiesAdded = reward?.trophiesAdded ?? 0;
    const tokensAdded = reward?.tokensAdded ?? 0;

    if (won && !this.flyTriggered && age > 0.32 && (coinsAdded > 0 || trophiesAdded > 0)) {
      this.flyTriggered = true;
      if (coinsAdded > 0) this.flyFx.spawnBurst('coin', 390, 380, 1080, 48, 8);
      if (trophiesAdded > 0) this.flyFx.spawnBurst('trophy', 590, 380, 340, 68, 6);
      if (tokensAdded > 0) this.flyFx.spawnBurst('pass_ticket', 790, 380, 180, 500, 5);
    }

    this.qBoard.place(
      L,
      vp,
      232,
      138,
      1072,
      546,
      0.5,
      0.5,
      `resA1v6|${sim.winner}|${myTeam}|${isOnline}|${litStars}|${coinsAdded}|${trophiesAdded}|${tokensAdded}|${duckDmg}|${geeseDrowned}|${duckAlive}|${mvp?.name ?? ''}`,
      ctx => {
        if (won) {
          drawBrawlFx(ctx, 'loot_confetti', 110, 110, 210, 170, -0.2);
          drawBrawlFx(ctx, 'loot_confetti', 962, 110, 210, 170, 0.25);
        }

        drawSkewPanel(ctx, 24, 54, 1024, 462, {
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

        drawSkewPanel(ctx, 204, 8, 664, 92, {
          skew: -0.14,
          topCol: won ? BS_BLUE_TOP : lost ? BS_RED_TOP : BS_PURPLE_TOP,
          botCol: won ? BS_BLUE_BOT : lost ? BS_RED_BOT : BS_PURPLE_BOT,
          lipCol: won ? BS_BLUE_LIP : BS_RED_LIP,
          lipH: 9,
          borderW: 5.2,
          radius: 14,
          bevel: 8,
        });

        const winTitle = won
          ? isOnline
            ? '巅峰对决 · 大捷!'
            : sim.stage
              ? `第 ${sim.stage.id} 关大捷!`
              : CALLOUTS.win_red
          : lost
            ? isOnline
              ? '联机惜败 · 再战!'
              : sim.stage
                ? '闯关惜败 · 再战!'
                : CALLOUTS.win_blue
            : '两败俱伤 · 平局!';
        drawBrawlText(ctx, winTitle, 536, 54, {
          size: 44,
          color: won ? '#ffee42' : '#ffffff',
          botColor: '#ffffff',
          strokeW: 11,
        });

        for (let s = 0; s < 3; s++) {
          const sx = 356 + (s - 1) * 88;
          const sz = s === 1 ? 86 : 70;
          if (s < litStars) {
            drawBrawlIcon(ctx, 'star', sx, 154, sz);
          } else {
            drawEmptyBrawlStar(ctx, sx, 154, sz);
          }
        }

        // 上排：三联局外成长收益胶囊（金币 / 奖杯 / 战令章）
        const pills: Array<{ icon: BrawlIconId; txt: string; top: string; bot: string }> = [
          { icon: 'coin', txt: `+${coinsAdded}币`, top: BS_YELLOW_TOP, bot: BS_YELLOW_BOT },
          { icon: 'trophy', txt: `+${trophiesAdded}杯`, top: BS_SKY_TOP, bot: BS_SKY_BOT },
          { icon: 'pass_ticket', txt: `+${tokensAdded}章`, top: BS_PURPLE_TOP, bot: BS_PURPLE_BOT },
        ];
        for (let i = 0; i < pills.length; i++) {
          const p = pills[i];
          const px = 64 + i * 204;
          drawSkewPanel(ctx, px, 210, 192, 50, {
            skew: -0.14,
            chamfer: 8,
            topCol: p.top,
            botCol: p.bot,
            lipH: 5,
            borderW: 4,
            chisel: false,
          });
          drawBrawlIcon(ctx, p.icon, px + 34, 235, 44);
          drawBrawlText(ctx, p.txt, px + 118, 235, {
            size: 24,
            color: '#ffffff',
            strokeW: 6.5,
          });
        }

        // 下排：三枚大号立体战果徽章（告别 Excel 文字表：爆炸总伤 / 击退恶鹅 / 存活小队！）
        const statBadges: Array<{
          icon: BrawlIconId;
          val: string;
          label: string;
          top: string;
          bot: string;
          lip: string;
        }> = [
          {
            icon: 'stat_burst',
            val: `${duckDmg}`,
            label: '爆炸总伤',
            top: BS_ORANGE_TOP,
            bot: BS_ORANGE_BOT,
            lip: BS_ORANGE_LIP,
          },
          {
            icon: isOnline ? 'swords' : 'crest_goose',
            val: `${geeseDrowned}`,
            label: isOnline ? '击溃敌军' : '击退恶鹅',
            top: BS_SKY_TOP,
            bot: BS_SKY_BOT,
            lip: BS_SKY_LIP,
          },
          {
            icon: 'stat_heart',
            val: `${duckAlive}/${Math.max(1, duckTotal)}`,
            label: '存活小队',
            top: BS_GREEN_TOP,
            bot: BS_GREEN_BOT,
            lip: BS_GREEN_LIP,
          },
        ];
        for (let i = 0; i < 3; i++) {
          const sb = statBadges[i];
          const bx = 64 + i * 204;
          drawSkewPanel(ctx, bx, 280, 192, 132, {
            skew: -0.06,
            topCol: '#1b2c59',
            botCol: '#101a38',
            lipCol: '#080e21',
            lipH: 6,
            borderW: 4.2,
            radius: 12,
            chisel: false,
          });
          drawSkewPanel(ctx, bx + 12, 372, 168, 30, {
            skew: -0.1,
            topCol: sb.top,
            botCol: sb.bot,
            lipCol: sb.lip,
            lipH: 3,
            borderW: 3.2,
            radius: 7,
            chisel: false,
          });
          drawBrawlIcon(ctx, sb.icon, bx + 52, 326, 62);
          drawBrawlText(ctx, sb.val, bx + 132, 328, {
            size: 36,
            color: '#ffe94a',
            botColor: '#ffffff',
            strokeW: 8.5,
          });
          drawBrawlText(ctx, sb.label, bx + 96, 387, {
            size: 18,
            color: '#ffffff',
            strokeW: 5,
          });
        }

        drawBrawlText(
          ctx,
          won
            ? reward?.firstClear
              ? '首次通关大奖已入库 · 解锁下一关!'
              : `全场最佳: ${mvp?.name ?? '雪球队长'} · 第 ${sim.round} 轮制胜!`
            : isOnline
              ? '战术复盘：善用顺逆风修正与上次力度刻度，一炮轰穿掩体送敌落海!'
              : '变强指引：点左下【去升级英雄】提升火力血量，或瞄准油桶一炮送海!',
          366,
          446,
          {
            size: 21,
            color: won ? '#7dff96' : '#ffe47a',
            strokeW: 5.8,
            maxWidth: 604,
          },
        );

        // 右侧：我方胜场黄金英雄卡 vs 战败红框敌方首恶卡
        if (won) {
          drawHeroAvatarCard(ctx, mvpHero, 708, 128, 290, 336, {
            topCol: BS_YELLOW_TOP,
            botCol: BS_YELLOW_BOT,
            lipCol: BS_YELLOW_LIP,
            lipH: 9,
            selected: true,
            borderW: 5.0,
            radius: 14,
            skew: -0.06,
            portraitScale: 0.96,
          });
          drawBrawlIcon(ctx, 'crown', 750, 158, 58, -0.16);
          drawBrawlText(ctx, `MVP · ${mvp?.name ?? HERO_SPECS[mvpHero].name}`, 853, 430, {
            size: 26,
            color: '#ffffff',
            strokeW: 7,
            maxWidth: 260,
          });
        } else if (mvp?.heroId) {
          drawHeroAvatarCard(ctx, mvpHero, 708, 128, 290, 336, {
            topCol: BS_RED_TOP,
            botCol: BS_RED_BOT,
            lipCol: BS_RED_LIP,
            lipH: 9,
            selected: false,
            borderW: 5.0,
            radius: 14,
            skew: -0.06,
            portraitScale: 0.94,
          });
          drawBrawlText(ctx, `敌方最佳 · ${mvp.name}`, 853, 430, {
            size: 25,
            color: '#ffdf85',
            strokeW: 6.8,
            maxWidth: 256,
          });
        } else {
          drawSkewPanel(ctx, 708, 128, 290, 336, {
            skew: -0.06,
            topCol: BS_RED_TOP,
            botCol: BS_RED_BOT,
            lipCol: BS_RED_LIP,
            lipH: 9,
            borderW: 5.0,
            radius: 14,
            bevel: 8,
          });
          drawBrawlIcon(ctx, mvp?.isBoss ? 'crown' : 'crest_goose', 853, 258, 186);
          drawSkewPanel(ctx, 722, 398, 262, 52, {
            skew: -0.06,
            topCol: '#140812',
            botCol: '#090308',
            lipH: 0,
            borderW: 3.5,
            radius: 9,
            chisel: false,
          });
          drawBrawlText(ctx, `敌方首恶 · ${mvp?.name ?? '村霸大鹅'}`, 853, 424, {
            size: 24,
            color: '#ffdf85',
            strokeW: 6.5,
            maxWidth: 246,
          });
        }
      },
      { scale: Math.max(0.2, pop), offsetY: -(1 - pop) * 34 },
    );

    this.buttonsReady = age > 0.36;
    if (this.buttonsReady) {
      const bPop = 1 - Math.pow(Math.max(0, 1 - Math.min(1, (age - 0.36) / 0.22)), 3);
      const lobbyTxt = isOnline ? '返回联机厅' : won ? '返回大厅' : '去升级英雄';

      this.qLobbyBtn.place(
        L,
        vp,
        342,
        712,
        408,
        122,
        0.5,
        0.5,
        `resLobbyA1v6|${won}|${lobbyTxt}`,
        ctx => {
          drawSkewPanel(ctx, 12, 8, 384, 94, {
            skew: -0.16,
            topCol: isOnline || won ? BS_SKY_TOP : BS_GREEN_TOP,
            botCol: isOnline || won ? BS_SKY_BOT : BS_GREEN_BOT,
            lipCol: isOnline || won ? BS_SKY_LIP : BS_GREEN_LIP,
            lipH: 11,
            borderW: 5.2,
            radius: 12,
            bevel: 9,
          });
          drawVectorChevron(ctx, 64, 55, 26, 'left', '#ffffff');
          drawBrawlText(ctx, lobbyTxt, 216, 55, {
            size: 34,
            color: '#ffffff',
            strokeW: 8.5,
          });
        },
        { scale: Math.max(0.1, bPop) },
      );

      const rematchVoted = !!reward?.rematchVoted;
      const primaryTxt = isOnline
        ? rematchVoted
          ? '等待对手重战…'
          : '再来一局!'
        : sim.stage && won && reward?.hasNextStage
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
        `resPriA1v6|${primaryTxt}|${rematchVoted}`,
        ctx => {
          drawSkewPanel(ctx, 12, 8, 400, 94, {
            skew: -0.16,
            topCol: rematchVoted ? BS_SKY_TOP : BS_YELLOW_TOP,
            botCol: rematchVoted ? BS_SKY_BOT : BS_YELLOW_BOT,
            lipCol: rematchVoted ? BS_SKY_LIP : BS_YELLOW_LIP,
            lipH: 11,
            borderW: 5.2,
            radius: 12,
            bevel: 9,
          });
          drawBrawlText(ctx, primaryTxt, 212, 55, {
            size: rematchVoted ? 30 : 34,
            color: '#ffffff',
            strokeW: 8.5,
            maxWidth: 356,
          });
        },
        { scale: Math.max(0.1, bPop) },
      );
    }

    this.flyFx.draw(vp, dt);
  }

  dispose(): void {
    this.qBoard.dispose();
    this.qLobbyBtn.dispose();
    this.qPrimaryBtn.dispose();
  }
}
