// 《嘎嘎乱炸》公平 IAA 激励视频 & 插屏广告统一适配层（微信小游戏真 SDK + Web 模拟演练双端无缝切换）
// 原则：PVP 局内绝不卖数值；仅提供情绪止损、奖励加倍、好友房整活包、PVE 辅助与纯外观直领。

export type AdPlacementId =
  | 'pvp_shield'
  | 'pvp_double'
  | 'friend_brawl'
  | 'pve_aim'
  | 'pve_revive'
  | 'pve_airdrop'
  | 'cosmetic_unlock'
  | 'trial_emote'
  | 'daily_chest';

export interface AdResult {
  completed: boolean;
  simulated?: boolean;
  reason?: string;
}

/** 微信小游戏正式上线前在此填入流量主后台分配的 adUnitId（留空则自动走内置 2.8s 演示广告，方便联调验收） */
export const WX_AD_UNIT_IDS: Partial<Record<AdPlacementId, string>> & {
  interstitial?: string;
} = {
  // 示例：pvp_shield: 'adunit-xxxxxxxxxxxxxxxx',
};

export interface AdOverlayState {
  active: boolean;
  placement: AdPlacementId | null;
  title: string;
  subtitle: string;
  elapsed: number;
  duration: number;
  done: boolean;
}

class AdManager {
  private overlay: AdOverlayState = {
    active: false,
    placement: null,
    title: '',
    subtitle: '',
    elapsed: 0,
    duration: 2.6,
    done: false,
  };
  private pendingResolve: ((res: AdResult) => void) | null = null;
  private lastInterstitialAt = 0;
  private matchesSinceInterstitial = 0;
  private wxRewardCache = new Map<string, any>();

  getOverlay(): AdOverlayState {
    return this.overlay;
  }

  isBusy(): boolean {
    return this.overlay.active || this.pendingResolve !== null;
  }

  /** 每帧推进 Web 模拟广告倒计时（在 show.ts 渲染循环中调用） */
  tick(dt: number): void {
    if (!this.overlay.active) return;
    this.overlay.elapsed = Math.min(this.overlay.duration, this.overlay.elapsed + Math.max(0, Math.min(0.05, dt)));
    if (this.overlay.elapsed >= this.overlay.duration && !this.overlay.done) {
      this.overlay.done = true;
      // 倒计时满 0.35s 后自动派发奖励关闭
      this.finishSimulated(true);
    }
  }

  /** 玩家主动取消模拟广告（未满时长不发奖励） */
  cancelSimulated(): void {
    if (!this.overlay.active) return;
    this.finishSimulated(this.overlay.elapsed >= this.overlay.duration);
  }

  private finishSimulated(completed: boolean): void {
    const resolve = this.pendingResolve;
    this.pendingResolve = null;
    this.overlay.active = false;
    this.overlay.placement = null;
    if (resolve) {
      resolve({ completed, simulated: true, reason: completed ? 'ok' : 'cancelled' });
    }
  }

  /** 拉起激励视频广告：微信端有真实 adUnitId 时调 wx.createRewardedVideoAd，否则走 2.6s 模拟演示 */
  showRewarded(
    placement: AdPlacementId,
    title: string,
    subtitle = '看完本段激励视频即可免费领取',
  ): Promise<AdResult> {
    if (this.isBusy()) {
      return Promise.resolve({ completed: false, reason: 'busy' });
    }

    const wxApi = (globalThis as any).wx;
    const unitId = WX_AD_UNIT_IDS[placement];
    if (wxApi && typeof wxApi.createRewardedVideoAd === 'function' && unitId) {
      return new Promise<AdResult>(resolve => {
        try {
          let ad = this.wxRewardCache.get(unitId);
          if (!ad) {
            ad = wxApi.createRewardedVideoAd({ adUnitId: unitId });
            this.wxRewardCache.set(unitId, ad);
          }
          const onClose = (res: any) => {
            ad.offClose?.(onClose);
            ad.offError?.(onErr);
            const ok = !res || res.isEnded !== false;
            resolve({ completed: ok, simulated: false });
          };
          const onErr = (err: any) => {
            ad.offClose?.(onClose);
            ad.offError?.(onErr);
            resolve({ completed: false, simulated: false, reason: String(err?.errMsg ?? 'ad_err') });
          };
          ad.onClose(onClose);
          ad.onError(onErr);
          ad.show().catch(() => {
            ad.load()
              .then(() => ad.show())
              .catch((e: any) => onErr(e));
          });
        } catch (e) {
          resolve({ completed: false, simulated: false, reason: String(e) });
        }
      });
    }

    // Web 试玩 / 未配流量主 ID 预览模式：内置 2.6s 清晰倒计时演示层
    return new Promise<AdResult>(resolve => {
      this.pendingResolve = resolve;
      this.overlay = {
        active: true,
        placement,
        title,
        subtitle,
        elapsed: 0,
        duration: 2.6,
        done: false,
      };
    });
  }

  /** 对局结束返回大厅时调用：每 2~3 局且距上次 ≥180 秒才尝试展示一次非打断式插屏广告 */
  maybeShowInterstitial(): void {
    this.matchesSinceInterstitial++;
    const now = Date.now();
    if (this.matchesSinceInterstitial < 3) return;
    if (now - this.lastInterstitialAt < 180_000) return;

    const wxApi = (globalThis as any).wx;
    const unitId = WX_AD_UNIT_IDS.interstitial;
    if (!wxApi || typeof wxApi.createInterstitialAd !== 'function' || !unitId) return;

    this.matchesSinceInterstitial = 0;
    this.lastInterstitialAt = now;
    try {
      const ad = wxApi.createInterstitialAd({ adUnitId: unitId });
      ad.show().catch(() => {
        /* ignore interstitial fill miss */
      });
    } catch {
      /* ignore */
    }
  }
}

export const AD = new AdManager();
