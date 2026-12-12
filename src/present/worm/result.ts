import { HERO_SPECS, type HeroId } from '../../core/worm/campaign';
import type { RankedSettleResult } from '../../core/worm/ranked';
import type { Sim } from '../../core/worm/sim';
import type { UiLayer } from '../ui3d/layer';
import { BrawlQuad } from './brawlUiKit';
import { button, CREAM, icon, INK, islandSize, label, panel, stamp, star } from './islandUi';

export interface ResultRewardView {
  stars: number;
  hasNextStage: boolean;
  myTeam: 0 | 1;
  isOnline: boolean;
  rematchVoted?: boolean;
  rankedSettle?: RankedSettleResult | null;
  queueMode?: 'ranked' | 'rotate' | 'friend' | 'pve';
  newHeroes?: HeroId[];
}

export class WormResult {
  private page: BrawlQuad;
  private ready = false;
  private waiting = false;
  constructor(private L: UiLayer) {
    this.page = new BrawlQuad(L.text.scene, 33);
  }
  hide() {
    this.page.hide();
    this.ready = false;
  }
  dispose() {
    this.page.dispose();
  }

  hitAction(px: number, py: number) {
    if (!this.ready) return;
    const { u, W, H, left, right } = islandSize(this.L.w, this.L.h);
    const x = px / u,
      y = py / u;
    if (x > left - 12 && x < left + 244 && y > H - 151 && y < H - 21) return 'lobby';
    if (!this.waiting && x > W - right - 552 && x < W - right + 16 && y > H - 278 && y < H - 24)
      return 'primary';
  }

  draw(sim: Sim, elapsed: number, reward?: ResultRewardView) {
    if (!reward) return;
    const { w, h } = this.L,
      { u, W, H, left, right } = islandSize(w, h);
    const won = sim.winner === reward.myTeam;
    const draw = sim.winner === 2 || sim.winner < 0;
    const badge = draw ? '平局' : won ? '赢啦！' : '惜败';
    const st = sim.stage;
    const score = reward.rankedSettle;
    const place = st
      ? '第' + st.id + '关   ' + st.name.replace('BOSS·', '')
      : score
        ? '排位分  ' + score.rpAfter + '  (' + (score.rpDelta > 0 ? '+' : '') + score.rpDelta + ')'
        : reward.queueMode === 'ranked'
          ? '排位赛'
          : reward.queueMode === 'rotate'
            ? '轮换赛'
            : reward.isOnline
              ? '好友对战'
              : sim.mutators.size
                ? '乱斗'
                : '对战结束';
    const unlocked = reward.newHeroes?.map((id) => HERO_SPECS[id].name).join('、');
    this.waiting = !!reward.rematchVoted;
    const cta = this.waiting
      ? '等对手回应'
      : reward.hasNextStage
        ? '下一关'
        : st && !won
          ? '再试一次'
          : '再来一局';
    this.ready = elapsed > 0.32;
    this.page.update(
      this.L,
      w / 2,
      h / 2,
      w,
      h,
      [badge, place, unlocked, cta, reward.stars].join('|'),
      (c) => {
        c.scale(u, u);
        const x = W * 0.736;
        if (won && st) {
          for (let i = 0; i < 3; i++)
            star(c, x + (i - 1) * 135, H * 0.126 + (i === 1 ? -14 : 16), i === 1 ? 72 : 56, i < reward.stars);
        }
        stamp(c, badge, x, H * 0.316, 139, 2);
        panel(c, x - 236, H * 0.433, 472, 82, 41);
        label(c, place, x, H * 0.433 + 40, 39, INK, 424);
        if (unlocked) {
          panel(c, x - 196, H * 0.535, 392, 65, 33, INK, 0);
          label(c, '新队长  ' + unlocked, x, H * 0.535 + 31, 32, CREAM, 365);
        }
        panel(c, left, H - 139, 232, 90, 45);
        icon(c, 'home', left + 56, H - 94, 57);
        label(c, '大厅', left + 146, H - 95, 43);
        button(c, W - right - 520, H - 258, 520, 199, cta, true);
      },
      { alpha: Math.min(1, elapsed * 5) },
    );
  }
}
