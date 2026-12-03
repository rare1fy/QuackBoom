// 《嘎嘎乱炸 · QuackBoom!》B5 荒野乱斗 A1 风联机竞技场面板（OnlineLobbyView）
// - 未进房态：左卡【1v1 巅峰快速匹配】（公平 Lv.5 ★★ + 10s 拟真对手补位） | 右卡【好友房间】（一键建房 + 内置 A1 斜切 0-9 数字小键盘免弹软键盘）
// - 进房候战态：4 位房号展示 + 一键复制链接/微信卡片邀好友 + 1P vs 2P 对峙展台 + 海岛/模式/公平三胶囊切换 + 电脑陪练与准备开战
// - 零系统 Emoji / 零 ctx.filter / 持久单画布复用 BrawlQuad（0 内存泄漏）
import {
  HERO_IDS,
  HERO_SPECS,
  buildFairSquadDeployList,
  buildSquadDeployList,
  isFriendBrawlUnlocked,
  type HeroId,
  type SaveData,
} from '../../core/worm/campaign';
import type {
  OnlineMapChoice,
  OnlineQueueMode,
  OnlineRoomRule,
  RoomConfig,
  RoomSeatInfo,
  RoomStatePayload,
} from '../../core/net/protocol';
import { MAP_IDS, getMapDims, getMapSpec, isMapId } from '../../core/worm/maps';
import { BIOME_NAME, MUTATOR_TEXT, WEAPON_TEXT } from '../../core/worm/names';
import {
  getDailyRankedMaps,
  getDailyRotationRule,
  getRankInfo,
  sanitizeLoadout,
  todayDayKey,
} from '../../core/worm/ranked';
import type { NetClient, NetConnState } from '../../platform/net';
import type { UiLayer } from '../ui3d/layer';
import { Spring } from '../ui3d/vox';
import {
  BS_BLUE_BOT,
  BS_BLUE_LIP,
  BS_BLUE_TOP,
  BS_GREEN_BOT,
  BS_GREEN_LIP,
  BS_GREEN_TOP,
  BS_INK,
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
  MUTATOR_ICON_MAP,
  drawBrawlIcon,
  drawBrawlText,
  drawHeroAvatarCard,
  drawHeroPortrait,
  drawSkewBadge,
  drawSkewPanel,
  drawVectorCheck,
  drawVectorChevron,
  type UiViewport,
} from './brawlUiKit';

export interface OnlineLobbyCallbacks {
  onTapSfx?: (pitch?: number) => void;
  onCycleCaptain?: (dir: -1 | 1) => void;
  onRollNewNick?: () => void;
  onUnlockFriendBrawlAd?: (targetRule: OnlineRoomRule) => void;
}

const KEYPAD_KEYS = [
  '1', '2', '3',
  '4', '5', '6',
  '7', '8', '9',
  'CLR', '0', 'DEL',
] as const;

const MAP_CYCLE: OnlineMapChoice[] = ['random', ...MAP_IDS];
const RULE_CYCLE: OnlineRoomRule[] = ['classic', 'brawl', 'wego'];
const TURN_CYCLE: Array<15 | 18 | 20 | 25 | 35> = [15, 20, 25, 35];

function mapChoiceDisplay(cfg: RoomConfig): { title: string; val: string } {
  if (cfg.mapId && isMapId(cfg.mapId)) {
    const sp = getMapSpec(cfg.mapId);
    const dm = getMapDims(cfg.mapId);
    return {
      title: `战场 · ${BIOME_NAME[sp.biome]}`,
      val: `${sp.name} · ${dm.sizeLabel}`,
    };
  }
  if (cfg.biome !== 'random') {
    return {
      title: '对战战场 (12图)',
      val: `随机 · ${BIOME_NAME[cfg.biome]}`,
    };
  }
  return {
    title: '对战战场 (12图)',
    val: '随机12图 · 全尺寸',
  };
}

function ruleLabel(r: OnlineRoomRule): string {
  if (r === 'brawl') return '三词条乱斗';
  if (r === 'wego') return '双盲齐射';
  return '经典百战';
}

export class OnlineLobbyView {
  codeInput = '';
  toastText = '';
  toastTimer = 0;
  selectedQueueMode: OnlineQueueMode = 'ranked';

  private qStatusBar: BrawlQuad;
  private qLeftMatch: BrawlQuad;
  private qRightRoom: BrawlQuad;
  private qRoomHall: BrawlQuad;
  private qToast: BrawlQuad;

  private matchBtnSp = new Spring(320, 18);
  private createBtnSp = new Spring(320, 18);
  private joinBtnSp = new Spring(320, 18);
  private roomGoSp = new Spring(320, 17);
  private lastKeyFlash = '';
  private lastKeyFlashT = 0;

  constructor(
    private L: UiLayer,
    private net: NetClient,
    private cb: OnlineLobbyCallbacks = {},
  ) {
    const host = L.text.scene;
    this.qStatusBar = new BrawlQuad(host, 25);
    this.qLeftMatch = new BrawlQuad(host, 24);
    this.qRightRoom = new BrawlQuad(host, 24);
    this.qRoomHall = new BrawlQuad(host, 24);
    this.qToast = new BrawlQuad(host, 28);
  }

  allQuads(): BrawlQuad[] {
    return [
      this.qStatusBar,
      this.qLeftMatch,
      this.qRightRoom,
      this.qRoomHall,
      this.qToast,
    ];
  }

  hide(): void {
    for (const q of this.allQuads()) q.hide();
  }

  dispose(): void {
    for (const q of this.allQuads()) q.dispose();
  }

  showToast(msg: string, sec = 2.6): void {
    this.toastText = msg;
    this.toastTimer = sec;
  }

  setQueueMode(mode: OnlineQueueMode): void {
    this.selectedQueueMode = mode;
  }

  handleKeyDown(key: string): boolean {
    if (this.net.room) return false;
    if (/^[0-9]$/.test(key)) {
      if (this.codeInput.length < 4) {
        this.codeInput += key;
        this.flashKey(key);
        this.cb.onTapSfx?.(1.22);
      }
      return true;
    }
    if (key === 'Backspace') {
      if (this.codeInput.length > 0) {
        this.codeInput = this.codeInput.slice(0, -1);
        this.flashKey('DEL');
        this.cb.onTapSfx?.(0.92);
      }
      return true;
    }
    if (key === 'Enter' && this.codeInput.length === 4) {
      this.joinBtnSp.kick(12);
      this.cb.onTapSfx?.(1.32);
      this.net.joinRoom(this.codeInput);
      return true;
    }
    return false;
  }

  private flashKey(k: string): void {
    this.lastKeyFlash = k;
    this.lastKeyFlashT = 0.14;
  }

  /** 将屏幕像素命中转换到某张 BrawlQuad 的内部设计坐标 (0..dw, 0..dh) */
  private localHit(q: BrawlQuad, px: number, py: number, dw: number, dh: number): { lx: number; ly: number } | null {
    if (!q.hit(px, py, 2)) return null;
    const lx = ((px - (q.cx - q.w * 0.5)) / Math.max(1, q.w)) * dw;
    const ly = ((py - (q.cy - q.h * 0.5)) / Math.max(1, q.h)) * dh;
    return { lx, ly };
  }

  pointerDown(px: number, py: number, save: SaveData): boolean {
    // 1. 顶部在线状态与玩家代号胶囊
    const stHit = this.localHit(this.qStatusBar, px, py, 720, 62);
    if (stHit) {
      if (stHit.lx < 350) {
        this.cb.onTapSfx?.(1.18);
        this.net.ensureConnected();
        this.showToast('正在连接联机服务器…', 1.8);
      } else {
        this.cb.onTapSfx?.(1.25);
        this.cb.onRollNewNick?.();
        this.net.syncProfile();
      }
      return true;
    }

    // 2. 已进入房间候战大厅
    if (this.net.room) {
      const rh = this.localHit(this.qRoomHall, px, py, 1440, 820);
      if (!rh) return false;
      const room = this.net.room;
      const isHost = room.hostId === this.net.playerId;

      // 顶部：邀请好友 (lx: 548..884, ly: 18..96)
      if (rh.ly >= 14 && rh.ly <= 104) {
        if (rh.lx >= 536 && rh.lx <= 896) {
          this.cb.onTapSfx?.(1.32);
          void this.net.inviteFriend(room.code).then((mode) => {
            if (mode === 'wx') {
              this.showToast(`已拉起微信好友邀请 (房号 ${room.code})`, 2.6);
            } else if (mode === 'copied') {
              this.showToast(`已复制直连链接! 发给好友点开即进 ${room.code} 房`, 3.0);
            } else {
              this.showToast(`请将房号 ${room.code} 告诉好友输入加入`, 2.8);
            }
          });
          return true;
        }
        // 右上退出房间 (lx: 1170..1416)
        if (rh.lx >= 1164 && rh.lx <= 1424) {
          this.cb.onTapSfx?.(0.92);
          this.net.leaveRoom();
          return true;
        }
      }

      // 中区展台交互 (ly: 126..618)
      if (rh.ly >= 126 && rh.ly <= 622) {
        // 切换我方首发队长按钮
        const myTeam = room.seats[0]?.playerId === this.net.playerId ? 0 : 1;
        const myCardX0 = myTeam === 0 ? 34 : 836;
        if (
          rh.lx >= myCardX0 + 140 &&
          rh.lx <= myCardX0 + 430 &&
          rh.ly >= 532 &&
          rh.ly <= 604
        ) {
          this.cb.onCycleCaptain?.(1);
          this.net.syncProfile();
          return true;
        }

        // 中间词条重摇（房主专属且处于三词条乱斗模式）
        if (
          isHost &&
          room.config.rule === 'brawl' &&
          rh.lx >= 626 &&
          rh.lx <= 814 &&
          rh.ly >= 460 &&
          rh.ly <= 548
        ) {
          this.cb.onTapSfx?.(1.36);
          this.net.updateRoom({ rollMutators: true });
          return true;
        }

        // 2P 空位【+ 添加电脑陪练】或【移除陪练】（房主专属）
        if (isHost && rh.lx >= 930 && rh.lx <= 1324 && rh.ly >= 430 && rh.ly <= 596) {
          if (!room.seats[1]) {
            this.cb.onTapSfx?.(1.26);
            this.net.updateRoom({ addBot: true });
            return true;
          }
          if (room.seats[1].isBot && rh.ly >= 528) {
            this.cb.onTapSfx?.(0.95);
            this.net.updateRoom({ removeBot: true });
            return true;
          }
        }
      }

      // 底部规则条与开战按钮 (ly: 646..804)
      if (rh.ly >= 646 && rh.ly <= 808) {
        if (rh.lx >= 30 && rh.lx < 322) {
          if (isHost) {
            const curMap: OnlineMapChoice =
              room.config.mapId && isMapId(room.config.mapId) ? room.config.mapId : 'random';
            const idx = (MAP_CYCLE.indexOf(curMap) + 1) % MAP_CYCLE.length;
            const nextMap = MAP_CYCLE[idx];
            this.cb.onTapSfx?.(1.18);
            this.net.updateRoom({
              config:
                nextMap === 'random'
                  ? { mapId: 'random', biome: 'random' }
                  : { mapId: nextMap, biome: getMapSpec(nextMap).biome },
            });
          } else {
            this.showToast('仅房主可切换海岛地图', 1.8);
          }
          return true;
        }
        if (rh.lx >= 332 && rh.lx < 638) {
          if (isHost) {
            const idx = (RULE_CYCLE.indexOf(room.config.rule) + 1) % RULE_CYCLE.length;
            const nextRule = RULE_CYCLE[idx];
            this.cb.onTapSfx?.(1.22);
            if (nextRule !== 'classic' && !isFriendBrawlUnlocked(save)) {
              this.cb.onUnlockFriendBrawlAd?.(nextRule);
            } else {
              this.net.updateRoom({ config: { rule: nextRule } });
            }
          } else {
            this.showToast('仅房主可切换对战玩法', 1.8);
          }
          return true;
        }
        if (rh.lx >= 648 && rh.lx < 952) {
          if (isHost) {
            this.cb.onTapSfx?.(1.2);
            const curScav = !!room.config.scavengeMode;
            if (curScav && room.config.turnSec === 20) {
              // 吃鸡轻装20s -> 经典19武25s
              this.net.updateRoom({
                config: {
                  fair: true,
                  scavengeMode: false,
                  enableGadgets: false,
                  squadSize: 4,
                  turnSec: 25,
                },
              });
            } else if (!curScav) {
              // 经典19武25s -> 极速吃鸡15s
              this.net.updateRoom({
                config: {
                  fair: true,
                  scavengeMode: true,
                  enableGadgets: true,
                  squadSize: 2,
                  turnSec: 15,
                },
              });
            } else {
              // 极速吃鸡15s -> 吃鸡轻装20s
              const nextSec = room.config.turnSec === 15 ? 20 : TURN_CYCLE[(TURN_CYCLE.indexOf(room.config.turnSec) + 1) % TURN_CYCLE.length];
              this.net.updateRoom({
                config: {
                  fair: true,
                  scavengeMode: true,
                  enableGadgets: true,
                  squadSize: 2,
                  turnSec: nextSec,
                },
              });
            }
          } else {
            this.showToast('仅房主可切换战局军火模式', 1.8);
          }
          return true;
        }
        // 右下大按钮：开始对战 / 准备
        if (rh.lx >= 968 && rh.lx <= 1416) {
          this.roomGoSp.kick(13);
          if (isHost) {
            const ready = !!room.seats[1] && (room.seats[1].ready || room.seats[1].isBot);
            if (!ready) {
              this.cb.onTapSfx?.(0.75);
              this.showToast(
                room.seats[1] ? '等待 2P 挑战者点击准备!' : '等待好友进房，或点右侧添加电脑陪练!',
                2.4,
              );
            } else {
              this.cb.onTapSfx?.(1.38);
              this.net.startRoomMatch();
            }
          } else {
            const me = room.seats[1];
            this.cb.onTapSfx?.(1.28);
            this.net.updateRoom({ ready: !(me?.ready ?? false) });
          }
          return true;
        }
      }
      return true;
    }

    // 3. 未进房态 — 左卡【1v1 标准排位 | 今日随机轮换】
    const lm = this.localHit(this.qLeftMatch, px, py, 688, 796);
    if (lm) {
      // 顶部双页签切换 (ly: 102..160): 左【1v1 标准排位】 | 右【今日随机轮换】
      if (lm.ly >= 100 && lm.ly <= 162 && lm.lx >= 42 && lm.lx <= 646) {
        const nextMode: OnlineQueueMode = lm.lx < 344 ? 'ranked' : 'rotate';
        if (nextMode !== this.selectedQueueMode) {
          this.selectedQueueMode = nextMode;
          this.cb.onTapSfx?.(1.24);
          if (this.net.queueStatus === 'searching') {
            this.net.leaveQuickQueue();
          }
        }
        return true;
      }
      // 切换队长按钮区 (ly: 468..536)
      if (lm.ly >= 458 && lm.ly <= 542 && lm.lx >= 168 && lm.lx <= 520) {
        this.cb.onCycleCaptain?.(1);
        this.net.syncProfile();
        return true;
      }
      // 底部开始匹配 / 取消匹配主按钮 (ly: 618..768)
      if (lm.ly >= 606 && lm.ly <= 776 && lm.lx >= 42 && lm.lx <= 646) {
        this.matchBtnSp.kick(14);
        if (this.net.queueStatus === 'searching') {
          this.cb.onTapSfx?.(0.88);
          this.net.leaveQuickQueue();
        } else {
          this.cb.onTapSfx?.(1.36);
          this.net.joinQuickQueue(this.selectedQueueMode);
        }
        return true;
      }
      return true;
    }

    // 4. 未进房态 — 右卡【创建房间 + 数字小键盘加入】
    const rr = this.localHit(this.qRightRoom, px, py, 688, 796);
    if (rr) {
      // 顶部【+ 创建好友房间】大按钮 (ly: 88..214)
      if (rr.ly >= 84 && rr.ly <= 218 && rr.lx >= 42 && rr.lx <= 646) {
        this.createBtnSp.kick(13);
        this.cb.onTapSfx?.(1.34);
        const defaultCfg: Partial<RoomConfig> = {
          biome: 'random',
          rule: save.eventMode === 'brawl' ? 'brawl' : 'classic',
          fair: true,
          turnSec: 20,
          scavengeMode: true,
          enableGadgets: true,
          squadSize: 2,
        };
        this.net.createRoom(defaultCfg);
        return true;
      }

      // 中部 4×3 数字小键盘 (lx: 52..636, ly: 356..654)
      if (rr.ly >= 352 && rr.ly <= 656 && rr.lx >= 48 && rr.lx <= 640) {
        const col = Math.floor((rr.lx - 52) / 196);
        const row = Math.floor((rr.ly - 356) / 74);
        if (col >= 0 && col < 3 && row >= 0 && row < 4) {
          const k = KEYPAD_KEYS[row * 3 + col];
          this.flashKey(k);
          if (k === 'CLR') {
            this.codeInput = '';
            this.cb.onTapSfx?.(0.86);
          } else if (k === 'DEL') {
            this.codeInput = this.codeInput.slice(0, -1);
            this.cb.onTapSfx?.(0.94);
          } else if (this.codeInput.length < 4) {
            this.codeInput += k;
            this.cb.onTapSfx?.(1.16 + Number(k) * 0.02);
          }
          return true;
        }
      }

      // 底部【加入房间】按钮 (ly: 668..772)
      if (rr.ly >= 664 && rr.ly <= 778 && rr.lx >= 42 && rr.lx <= 646) {
        this.joinBtnSp.kick(13);
        if (this.codeInput.length === 4) {
          this.cb.onTapSfx?.(1.35);
          this.net.joinRoom(this.codeInput);
        } else {
          this.cb.onTapSfx?.(0.74);
          this.showToast('请先用上方数字键输入 4 位房间号', 2.0);
        }
        return true;
      }
      return true;
    }

    return false;
  }

  draw(vp: UiViewport, save: SaveData, dt: number, time: number): void {
    if (this.toastTimer > 0) {
      this.toastTimer = Math.max(0, this.toastTimer - dt);
    }
    if (this.lastKeyFlashT > 0) {
      this.lastKeyFlashT = Math.max(0, this.lastKeyFlashT - dt);
      if (this.lastKeyFlashT <= 0) this.lastKeyFlash = '';
    }

    // 顶部右侧连接状态 + 指挥官代号条（置于返回钮与标题右侧，x <= 1480 避让边缘）
    this.drawStatusStrip(vp, save);

    if (this.net.room) {
      this.qLeftMatch.hide();
      this.qRightRoom.hide();
      this.drawRoomWaitingHall(vp, save, this.net.room, dt, time);
    } else {
      this.qRoomHall.hide();
      this.drawLeftQuickMatchCard(vp, save, dt, time);
      this.drawRightFriendRoomCard(vp, dt);
    }

    if (this.toastTimer > 0 && this.toastText) {
      this.qToast.place(
        this.L,
        vp,
        368,
        98,
        800,
        62,
        0.5,
        0,
        `onToast|${this.toastText}`,
        (ctx) => {
          drawSkewPanel(ctx, 16, 6, 768, 48, {
            skew: -0.14,
            topCol: BS_NAVY_TOP,
            botCol: BS_NAVY_BOT,
            lipCol: BS_NAVY_LIP,
            lipH: 5,
            borderW: 4.2,
            radius: 10,
            glowCol: '#4ef2f4',
            glowW: 5,
          });
          drawBrawlText(ctx, this.toastText, 400, 30, {
            size: 22,
            color: '#fff699',
            strokeW: 6,
            maxWidth: 724,
          });
        },
      );
    } else {
      this.qToast.hide();
    }
  }

  private drawStatusStrip(vp: UiViewport, save: SaveData): void {
    const st: NetConnState = this.net.state;
    const ping = this.net.pingMs;
    const onlineCnt = this.net.onlineCount;
    const pName = save.playerName || '暴走肥鸭';

    this.qStatusBar.place(
      this.L,
      vp,
      782,
      18,
      720,
      62,
      1,
      0,
      `onStatBar|${st}|${ping}|${onlineCnt}|${pName}`,
      (ctx) => {
        // 左半：服务器状态胶囊
        const isOk = st === 'online';
        const isConn = st === 'connecting';
        drawSkewPanel(ctx, 10, 8, 332, 44, {
          skew: -0.16,
          topCol: isOk ? '#185438' : isConn ? '#544618' : '#5e222e',
          botCol: isOk ? '#0d3321' : isConn ? '#33280b' : '#38111a',
          lipCol: '#07121e',
          lipH: 4,
          borderW: 4.0,
          radius: 9,
          chisel: false,
        });
        ctx.beginPath();
        ctx.arc(38, 30, 8, 0, Math.PI * 2);
        ctx.fillStyle = isOk ? '#4dff70' : isConn ? '#ffe042' : '#ff5952';
        ctx.fill();
        ctx.lineWidth = 2.6;
        ctx.strokeStyle = BS_INK;
        ctx.stroke();

        const stTxt = isOk
          ? `联机在线(${onlineCnt}) · ${ping}ms`
          : isConn
            ? '正在连接联机服…'
            : '未连服 · 点此重连';
        drawBrawlText(ctx, stTxt, 188, 30, {
          size: 20,
          color: isOk ? '#b8ffd0' : isConn ? '#fff099' : '#ffc2bd',
          strokeW: 5.5,
          maxWidth: 268,
        });

        // 右半：玩家代号 + 点击随机换名
        drawSkewPanel(ctx, 356, 8, 350, 44, {
          skew: -0.16,
          topCol: BS_NAVY_TOP,
          botCol: BS_NAVY_BOT,
          lipCol: BS_NAVY_LIP,
          lipH: 4,
          borderW: 4.0,
          radius: 9,
        });
        drawBrawlText(ctx, `代号: ${pName}`, 496, 30, {
          size: 20,
          color: '#ffffff',
          strokeW: 5.5,
          maxWidth: 224,
        });
        drawSkewBadge(
          ctx,
          '换名',
          654,
          30,
          76,
          30,
          BS_SKY_TOP,
          BS_SKY_BOT,
          BS_SKY_LIP,
          18,
          -0.14,
        );
      },
    );
  }

  private drawLeftQuickMatchCard(
    vp: UiViewport,
    save: SaveData,
    dt: number,
    time: number,
  ): void {
    const mPress = this.matchBtnSp.step(0, dt);
    const searching = this.net.queueStatus === 'searching';
    const qSec = this.net.queueElapsedSec;
    const pulseBucket = searching ? Math.floor(time * 4) : 0;
    const fairSquad = buildFairSquadDeployList(save, 2, 5);
    const sqKey = fairSquad.map((u) => u.heroId).join(',');
    const isRanked = this.selectedQueueMode === 'ranked';
    const dayKey = todayDayKey();
    const rank = getRankInfo(save.rankedRp ?? 0);
    const dailyMaps = getDailyRankedMaps(dayKey).map((m) => getMapSpec(m).name).join(' · ');
    const rot = getDailyRotationRule(dayKey);
    const [loadoutP, loadoutU] = sanitizeLoadout(save.loadoutPrimary, save.loadoutUtility);
    const pName = WEAPON_TEXT[loadoutP]?.name ?? '火箭筒';
    const uName = WEAPON_TEXT[loadoutU]?.name ?? '忍者钩索';

    this.qLeftMatch.place(
      this.L,
      vp,
      68,
      166,
      688,
      796,
      0.5,
      0.5,
      `onLeftM2|${this.selectedQueueMode}|${searching}|${qSec}|${pulseBucket}|${sqKey}|${save.rankedRp}|${save.captainId}|${loadoutP}|${loadoutU}|${dayKey}`,
      (ctx) => {
        drawSkewPanel(ctx, 14, 10, 660, 768, {
          skew: -0.04,
          topCol: BS_NAVY_TOP,
          botCol: BS_NAVY_BOT,
          lipCol: BS_NAVY_LIP,
          lipH: 12,
          borderW: 5.5,
          radius: 16,
          bevel: 9,
          glowCol: searching ? '#52f7ff' : isRanked ? rank.tier.colorHex : '#c478ff',
          glowW: searching ? 8 : 4,
        });

        // 顶部标题横幅
        drawSkewPanel(ctx, 28, 22, 632, 68, {
          skew: -0.14,
          topCol: isRanked ? BS_ORANGE_TOP : BS_PURPLE_TOP,
          botCol: isRanked ? BS_ORANGE_BOT : BS_PURPLE_BOT,
          lipCol: isRanked ? BS_ORANGE_LIP : BS_PURPLE_LIP,
          lipH: 6,
          borderW: 4.8,
          radius: 12,
          bevel: 7,
        });
        drawBrawlIcon(ctx, isRanked ? 'trophy' : 'dice', 74, 56, 52);
        drawBrawlText(ctx, isRanked ? '1v1 标准天梯排位赛' : `今日轮换 · ${rot.name}`, 360, 56, {
          size: 33,
          color: '#ffffff',
          botColor: '#fff2bd',
          strokeW: 8.5,
          maxWidth: 510,
        });

        // 双页签切换胶囊：【1v1 标准排位】 | 【今日随机轮换】
        drawSkewPanel(ctx, 48, 104, 286, 48, {
          skew: -0.12,
          topCol: isRanked ? BS_YELLOW_TOP : '#14586a',
          botCol: isRanked ? BS_YELLOW_BOT : '#0a3745',
          lipCol: isRanked ? BS_YELLOW_LIP : '#05212a',
          lipH: 4,
          borderW: 3.8,
          radius: 9,
          stickerRim: isRanked,
        });
        drawBrawlText(ctx, '1v1 标准排位', 191, 128, {
          size: 22,
          color: isRanked ? BS_INK : '#bfeff2',
          strokeW: isRanked ? 0 : 5.5,
        });

        drawSkewPanel(ctx, 354, 104, 286, 48, {
          skew: -0.12,
          topCol: !isRanked ? BS_PURPLE_TOP : '#14586a',
          botCol: !isRanked ? BS_PURPLE_BOT : '#0a3745',
          lipCol: !isRanked ? BS_PURPLE_LIP : '#05212a',
          lipH: 4,
          borderW: 3.8,
          radius: 9,
          stickerRim: !isRanked,
        });
        drawBrawlText(ctx, '今日随机轮换', 497, 128, {
          size: 22,
          color: !isRanked ? '#ffffff' : '#bfeff2',
          strokeW: 6,
        });

        // 模式情报栏（排位段位 + 今日 3 图 | 或轮换规则说明）
        drawSkewPanel(ctx, 48, 166, 592, 64, {
          skew: -0.08,
          topCol: '#0e4c5e',
          botCol: '#07313e',
          lipCol: '#041d26',
          lipH: 4,
          borderW: 3.4,
          radius: 9,
          stickerRim: false,
        });
        if (isRanked) {
          drawBrawlText(ctx, `${rank.fullLabel} · ${rank.rp} RP  |  2v2轻装 · 2回合海沉 · 6大机关`, 344, 186, {
            size: 19,
            color: '#ffe966',
            strokeW: 5.2,
            maxWidth: 556,
          });
          drawBrawlText(ctx, `今日排位池：${dailyMaps}`, 344, 213, {
            size: 17,
            color: '#9ef7ff',
            strokeW: 4.5,
            maxWidth: 556,
          });
        } else {
          drawBrawlText(ctx, `${rot.shortTag} · 不掉排位分`, 344, 186, {
            size: 19,
            color: '#f2b8ff',
            strokeW: 5.2,
            maxWidth: 556,
          });
          drawBrawlText(ctx, rot.desc, 344, 213, {
            size: 17,
            color: '#c9e8ff',
            strokeW: 4.5,
            maxWidth: 556,
          });
        }

        // 出战 2 人精英双鸭 + 当前 2 件起手备战展示
        drawBrawlText(ctx, `出战双鸭阵容 · 备战起手【${pName} + ${uName}】`, 344, 256, {
          size: 20,
          color: '#ffffff',
          strokeW: 5.8,
          maxWidth: 580,
        });

        for (let i = 0; i < 2; i++) {
          const unit = fairSquad[i];
          const cx = 148 + i * 212;
          const cy = 278;
          const isCap = i === 0;
          drawHeroAvatarCard(ctx, unit.heroId, cx, cy, 178, 166, {
            topCol: isCap ? BS_YELLOW_TOP : BS_SKY_TOP,
            botCol: isCap ? BS_YELLOW_BOT : BS_SKY_BOT,
            lipCol: isCap ? BS_YELLOW_LIP : BS_SKY_LIP,
            lipH: 6,
            selected: isCap,
            borderW: 4.2,
            radius: 12,
            skew: -0.05,
            portraitScale: 0.88,
          });
          drawSkewBadge(
            ctx,
            isCap ? '1号首发' : '2号副将',
            cx + 89,
            cy + 16,
            96,
            26,
            isCap ? BS_ORANGE_TOP : BS_BLUE_TOP,
            isCap ? BS_ORANGE_BOT : BS_BLUE_BOT,
            isCap ? BS_ORANGE_LIP : BS_BLUE_LIP,
            16,
            -0.14,
          );
          drawBrawlText(ctx, HERO_SPECS[unit.heroId].name, cx + 89, cy + 150, {
            size: 19,
            color: '#ffffff',
            strokeW: 5.2,
            maxWidth: 158,
          });
        }

        // 切换首发队长胶囊
        drawSkewPanel(ctx, 184, 464, 320, 56, {
          skew: -0.14,
          topCol: BS_SKY_TOP,
          botCol: BS_SKY_BOT,
          lipCol: BS_SKY_LIP,
          lipH: 6,
          borderW: 4.2,
          radius: 10,
          bevel: 5,
        });
        drawBrawlText(ctx, `切换首发队长 (${HERO_SPECS[save.captainId].name})`, 332, 492, {
          size: 21,
          color: '#ffffff',
          strokeW: 5.8,
          maxWidth: 266,
        });
        drawVectorChevron(ctx, 480, 492, 16, 'right', '#ffe94a');

        // 胜场奖励条
        drawSkewPanel(ctx, 56, 542, 576, 54, {
          skew: -0.08,
          topCol: '#0d4657',
          botCol: '#072d39',
          lipCol: '#041c24',
          lipH: 4,
          borderW: 3.4,
          radius: 9,
          stickerRim: false,
        });
        drawBrawlIcon(ctx, 'trophy', 96, 569, 34);
        drawBrawlText(ctx, isRanked ? '胜 +32 RP' : '零扣分娱乐', 176, 569, { size: 20, color: '#8ef5ff', strokeW: 5.5 });
        drawBrawlIcon(ctx, 'coin', 292, 569, 34);
        drawBrawlText(ctx, '+95金币', 362, 569, { size: 20, color: '#ffe94a', strokeW: 5.5 });
        drawBrawlIcon(ctx, 'pass_ticket', 468, 569, 34);
        drawBrawlText(ctx, '+50战令章', 550, 569, { size: 20, color: '#e4b8ff', strokeW: 5.5 });

        // 底部匹配主按钮或雷达搜索态
        if (searching) {
          drawSkewPanel(ctx, 48, 616, 592, 134, {
            skew: -0.12,
            topCol: BS_RED_TOP,
            botCol: BS_RED_BOT,
            lipCol: BS_RED_LIP,
            lipH: 11,
            borderW: 5.2,
            radius: 14,
            bevel: 9,
          });
          const dots = '.'.repeat((pulseBucket % 3) + 1);
          const qModeLabel = this.net.queueMode === 'rotate' ? '轮换对手' : `${rank.tier.name}对手`;
          drawBrawlText(ctx, `正在搜寻${qModeLabel}${dots} (${qSec}s)`, 344, 662, {
            size: 30,
            color: '#fff699',
            strokeW: 8,
            maxWidth: 548,
          });
          drawBrawlText(ctx, '点击取消匹配 · 8~10秒无真人自动接入拟真同段位对手秒开', 344, 712, {
            size: 19,
            color: '#ffe3de',
            strokeW: 5.2,
            maxWidth: 536,
          });
        } else {
          drawSkewPanel(ctx, 48, 618, 592, 132, {
            skew: -0.16,
            topCol: isRanked ? BS_YELLOW_TOP : BS_PURPLE_TOP,
            botCol: isRanked ? BS_YELLOW_BOT : BS_PURPLE_BOT,
            lipCol: isRanked ? BS_YELLOW_LIP : BS_PURPLE_LIP,
            lipH: 13,
            borderW: 5.5,
            radius: 14,
            bevel: 11,
          });
          drawBrawlIcon(ctx, isRanked ? 'swords' : 'dice', 124, 684, 66);
          drawBrawlText(ctx, isRanked ? '开始排位匹配!' : '开玩今日轮换!', 376, 684, {
            size: 42,
            color: '#ffffff',
            botColor: '#fff4c2',
            strokeW: 11,
          });
        }
      },
      { scale: 1 - mPress * 0.03 },
    );
  }

  private drawRightFriendRoomCard(vp: UiViewport, dt: number): void {
    const cPress = this.createBtnSp.step(0, dt);
    const jPress = this.joinBtnSp.step(0, dt);
    const canJoin = this.codeInput.length === 4;
    const errTxt = this.net.lastError;

    this.qRightRoom.place(
      this.L,
      vp,
      780,
      166,
      688,
      796,
      0.5,
      0.5,
      `onRightR|${this.codeInput}|${this.lastKeyFlash}|${errTxt}|${Math.round((cPress + jPress) * 20)}`,
      (ctx) => {
        drawSkewPanel(ctx, 14, 10, 660, 768, {
          skew: -0.04,
          topCol: BS_NAVY_TOP,
          botCol: BS_NAVY_BOT,
          lipCol: BS_NAVY_LIP,
          lipH: 12,
          borderW: 5.5,
          radius: 16,
          bevel: 9,
        });

        // 顶部蓝色标题横幅
        drawSkewPanel(ctx, 28, 22, 632, 62, {
          skew: -0.14,
          topCol: BS_BLUE_TOP,
          botCol: BS_BLUE_BOT,
          lipCol: BS_BLUE_LIP,
          lipH: 6,
          borderW: 4.8,
          radius: 11,
          bevel: 6,
        });
        drawBrawlIcon(ctx, 'crest_duck', 76, 53, 50);
        drawBrawlText(ctx, '好友开黑 · 房间对战', 356, 53, {
          size: 34,
          color: '#ffffff',
          strokeW: 8.5,
        });

        // 上部：【+ 创建好友房间】翠绿大按钮
        drawSkewPanel(ctx, 48, 98, 592, 110, {
          skew: -0.15,
          topCol: BS_GREEN_TOP,
          botCol: BS_GREEN_BOT,
          lipCol: BS_GREEN_LIP,
          lipH: 11,
          borderW: 5.2,
          radius: 13,
          bevel: 9,
        });
        drawBrawlIcon(ctx, 'crown', 112, 146, 56);
        drawBrawlText(ctx, '创建好友房间', 364, 136, {
          size: 38,
          color: '#ffffff',
          strokeW: 9.5,
        });
        drawBrawlText(ctx, '生成 4 位房号 · 自选地图与爆裂词条规则', 364, 178, {
          size: 19,
          color: '#dcffe4',
          strokeW: 5,
        });

        // 4 格房号数码显示框
        drawBrawlText(
          ctx,
          errTxt ? errTxt : '输入 4 位数字房号加入好友战局',
          344,
          240,
          {
            size: 21,
            color: errTxt ? '#ff968f' : '#aee8ff',
            strokeW: 5.5,
            maxWidth: 590,
          },
        );

        for (let i = 0; i < 4; i++) {
          const ch = this.codeInput[i] ?? '';
          const activeSlot = i === this.codeInput.length;
          const bx = 98 + i * 126;
          const by = 262;
          drawSkewPanel(ctx, bx, by, 110, 78, {
            skew: -0.08,
            topCol: ch ? BS_BLUE_TOP : '#0d4352',
            botCol: ch ? BS_BLUE_BOT : '#062a35',
            lipCol: '#041b22',
            lipH: 5,
            borderW: 3.8,
            radius: 10,
            stickerRim: false,
            glowCol: activeSlot ? '#4ef2f4' : undefined,
            glowW: activeSlot ? 4 : 0,
          });
          drawBrawlText(ctx, ch || '_', bx + 55, by + 40, {
            size: ch ? 42 : 32,
            color: ch ? '#ffe94a' : 'rgba(150, 232, 238, 0.48)',
            strokeW: ch ? 9 : 5,
          });
        }

        // 内置 4×3 斜切数字小键盘（免软键盘遮挡画布）
        for (let idx = 0; idx < KEYPAD_KEYS.length; idx++) {
          const k = KEYPAD_KEYS[idx];
          const col = idx % 3;
          const row = Math.floor(idx / 3);
          const kx = 56 + col * 194;
          const ky = 358 + row * 73;
          const pressed = this.lastKeyFlash === k;
          const isFunc = k === 'CLR' || k === 'DEL';
          drawSkewPanel(ctx, kx, ky + (pressed ? 3 : 0), 182, 62, {
            skew: -0.12,
            topCol: pressed
              ? BS_YELLOW_TOP
              : isFunc
                ? BS_RED_TOP
                : '#197b91',
            botCol: pressed
              ? BS_YELLOW_BOT
              : isFunc
                ? BS_RED_BOT
                : '#0e5263',
            lipCol: isFunc ? BS_RED_LIP : '#06323e',
            lipH: pressed ? 3 : 6,
            borderW: 3.8,
            radius: 9,
            stickerRim: false,
          });
          const keyTxt = k === 'CLR' ? '清空' : k === 'DEL' ? '退格' : k;
          drawBrawlText(ctx, keyTxt, kx + 91, ky + 32 + (pressed ? 3 : 0), {
            size: isFunc ? 24 : 31,
            color: '#ffffff',
            strokeW: isFunc ? 6.2 : 7.5,
          });
        }

        // 底部【加入该房间】主按钮
        drawSkewPanel(ctx, 48, 666, 592, 90, {
          skew: -0.15,
          topCol: canJoin ? BS_YELLOW_TOP : '#365864',
          botCol: canJoin ? BS_YELLOW_BOT : '#203841',
          lipCol: canJoin ? BS_YELLOW_LIP : '#102026',
          lipH: 9,
          borderW: 5.0,
          radius: 12,
        });
        drawBrawlText(
          ctx,
          canJoin ? `加入 ${this.codeInput} 号房间!` : '输满 4 位房号即可加入',
          344,
          711,
          {
            size: canJoin ? 34 : 27,
            color: canJoin ? '#ffffff' : '#b8c7e0',
            strokeW: 8,
          },
        );
      },
    );
  }

  private drawRoomWaitingHall(
    vp: UiViewport,
    save: SaveData,
    room: RoomStatePayload,
    dt: number,
    _time: number,
  ): void {
    const goPress = this.roomGoSp.step(0, dt);
    const isHost = room.hostId === this.net.playerId;
    const s0 = room.seats[0];
    const s1 = room.seats[1];
    const canLaunch = !!s0 && !!s1 && (s1.ready || s1.isBot);

    const brawlUnlocked = isFriendBrawlUnlocked(save);
    const stateSig = JSON.stringify({
      c: room.code,
      h: room.hostId,
      me: this.net.playerId,
      cfg: room.config,
      mut: room.rolledMutators,
      s0,
      s1,
      cap: save.captainId,
      bu: brawlUnlocked,
    });

    this.qRoomHall.place(
      this.L,
      vp,
      48,
      154,
      1440,
      820,
      0.5,
      0.5,
      `onHall|${stateSig}`,
      (ctx) => {
        drawSkewPanel(ctx, 12, 8, 1416, 796, {
          skew: -0.03,
          topCol: BS_NAVY_TOP,
          botCol: BS_NAVY_BOT,
          lipCol: BS_NAVY_LIP,
          lipH: 12,
          borderW: 5.5,
          radius: 18,
          bevel: 10,
        });

        // 1. 顶栏：4 位房号牌匾 + 邀请好友 + 退出房间
        drawSkewPanel(ctx, 36, 22, 482, 76, {
          skew: -0.14,
          topCol: '#244b9e',
          botCol: '#132a63',
          lipCol: '#091536',
          lipH: 7,
          borderW: 4.8,
          radius: 12,
          bevel: 6,
        });
        drawBrawlText(ctx, `房间号: ${room.code}`, 276, 60, {
          size: 42,
          color: '#ffe94a',
          botColor: '#ffffff',
          strokeW: 10,
        });

        drawSkewPanel(ctx, 542, 22, 348, 76, {
          skew: -0.14,
          topCol: BS_GREEN_TOP,
          botCol: BS_GREEN_BOT,
          lipCol: BS_GREEN_LIP,
          lipH: 7,
          borderW: 4.8,
          radius: 12,
          bevel: 6,
        });
        drawBrawlText(ctx, '邀请好友进房', 716, 60, {
          size: 30,
          color: '#ffffff',
          strokeW: 7.5,
        });

        drawSkewPanel(ctx, 1172, 22, 232, 76, {
          skew: -0.14,
          topCol: BS_RED_TOP,
          botCol: BS_RED_BOT,
          lipCol: BS_RED_LIP,
          lipH: 7,
          borderW: 4.8,
          radius: 12,
          bevel: 6,
        });
        drawBrawlText(ctx, '退出房间', 1288, 60, {
          size: 28,
          color: '#ffffff',
          strokeW: 7.2,
        });

        // 2. 左右双人候战台 (1P 房主 vs 2P 挑战者)
        this.drawSeatCard(ctx, s0, 0, room.hostId, 38, 122, room.config.fair, save);
        this.drawSeatCard(ctx, s1, 1, room.hostId, 842, 122, room.config.fair, save, isHost);

        // 中央 VS 徽章与词条预览
        drawSkewPanel(ctx, 646, 238, 148, 92, {
          skew: -0.16,
          topCol: BS_ORANGE_TOP,
          botCol: BS_ORANGE_BOT,
          lipCol: BS_ORANGE_LIP,
          lipH: 8,
          borderW: 5.0,
          radius: 14,
          bevel: 7,
        });
        drawBrawlText(ctx, 'VS', 720, 284, {
          size: 52,
          color: '#ffee42',
          botColor: '#ffffff',
          strokeW: 12,
        });

        if (room.config.rule === 'brawl') {
          drawBrawlText(ctx, '本局三词条', 720, 366, {
            size: 21,
            color: '#ffe94a',
            strokeW: 5.5,
          });
          for (let i = 0; i < room.rolledMutators.length; i++) {
            const m = room.rolledMutators[i];
            const mx = 656 + i * 64;
            drawBrawlIcon(ctx, MUTATOR_ICON_MAP[m], mx, 414, 52);
          }
          const mutNames = room.rolledMutators.map((m) => MUTATOR_TEXT[m].name).join('·');
          drawBrawlText(ctx, mutNames, 720, 456, {
            size: 17,
            color: '#e8d4ff',
            strokeW: 4.8,
            maxWidth: 210,
          });
          if (isHost) {
            drawSkewPanel(ctx, 636, 476, 168, 52, {
              skew: -0.14,
              topCol: BS_PURPLE_TOP,
              botCol: BS_PURPLE_BOT,
              lipCol: BS_PURPLE_LIP,
              lipH: 5,
              borderW: 4.0,
              radius: 9,
              chisel: false,
            });
            drawBrawlIcon(ctx, 'dice', 668, 502, 34);
            drawBrawlText(ctx, '重摇词条', 736, 502, {
              size: 20,
              color: '#ffffff',
              strokeW: 5.5,
            });
          }
        } else {
          const modeSub =
            room.config.rule === 'wego'
              ? '同帧齐射·凌空对撞'
              : '正统回合·风偏对决';
          drawBrawlText(ctx, modeSub, 720, 376, {
            size: 20,
            color: '#a8e8ff',
            strokeW: 5.2,
            maxWidth: 204,
          });
        }

        // 3. 底部三联规则切换胶囊 + 右侧开战/准备巨钮
        const mapDisp = mapChoiceDisplay(room.config);
        this.drawRulePill(
          ctx,
          38,
          658,
          282,
          110,
          mapDisp.title,
          mapDisp.val,
          BS_SKY_TOP,
          BS_SKY_BOT,
          BS_SKY_LIP,
          isHost,
        );
        this.drawRulePill(
          ctx,
          334,
          658,
          296,
          110,
          isHost && !brawlUnlocked ? '核心模式 · 广告解锁乱斗' : '核心模式',
          ruleLabel(room.config.rule),
          BS_PURPLE_TOP,
          BS_PURPLE_BOT,
          BS_PURPLE_LIP,
          isHost,
        );
        const isScav = !!room.config.scavengeMode;
        this.drawRulePill(
          ctx,
          644,
          658,
          302,
          110,
          isScav ? '军火规则 · 2件轻装+机关' : '军火规则 · 经典19武',
          isScav ? `吃鸡轻装 · ${room.config.turnSec}秒` : `全军火4v4 · ${room.config.turnSec}秒`,
          isScav ? BS_GREEN_TOP : BS_BLUE_TOP,
          isScav ? BS_GREEN_BOT : BS_BLUE_BOT,
          isScav ? BS_GREEN_LIP : BS_BLUE_LIP,
          isHost,
        );

        // 右下主操作大按钮
        const actTop = isHost
          ? canLaunch
            ? BS_YELLOW_TOP
            : '#4a5875'
          : s1?.ready
            ? BS_SKY_TOP
            : BS_GREEN_TOP;
        const actBot = isHost
          ? canLaunch
            ? BS_YELLOW_BOT
            : '#2c364d'
          : s1?.ready
            ? BS_SKY_BOT
            : BS_GREEN_BOT;
        const actLip = isHost
          ? canLaunch
            ? BS_YELLOW_LIP
            : '#181e2b'
          : s1?.ready
            ? BS_SKY_LIP
            : BS_GREEN_LIP;
        const actLabel = isHost
          ? canLaunch
            ? '开始对战!'
            : '等待准备…'
          : s1?.ready
            ? '已准备 (点此取消)'
            : '点击准备!';

        drawSkewPanel(ctx, 968, 652 + goPress * 3, 434, 120, {
          skew: -0.16,
          topCol: actTop,
          botCol: actBot,
          lipCol: actLip,
          lipH: 12,
          borderW: 5.5,
          radius: 14,
          bevel: 10,
        });
        drawBrawlIcon(ctx, 'swords', 1036, 712 + goPress * 3, 60);
        drawBrawlText(ctx, actLabel, 1218, 712 + goPress * 3, {
          size: actLabel.length > 6 ? 30 : 40,
          color: '#ffffff',
          strokeW: 9.5,
          maxWidth: 296,
        });
      },
    );
  }

  private drawSeatCard(
    ctx: CanvasRenderingContext2D,
    seat: RoomSeatInfo | null,
    slotIdx: 0 | 1,
    hostId: string,
    x: number,
    y: number,
    fair: boolean,
    save: SaveData,
    viewerIsHost = false,
  ): void {
    const w = 560;
    const h = 496;
    const isMe = !!seat && seat.playerId === this.net.playerId;

    drawSkewPanel(ctx, x, y, w, h, {
      skew: -0.04,
      topCol: seat ? (slotIdx === 0 ? '#1c3e7d' : '#3a2366') : '#131f3d',
      botCol: seat ? (slotIdx === 0 ? '#10244d' : '#20123d') : '#0b1226',
      lipCol: '#060b18',
      lipH: 8,
      borderW: 4.8,
      radius: 14,
      bevel: 7,
      glowCol: isMe ? '#54f0ff' : undefined,
      glowW: isMe ? 5 : 0,
    });

    if (!seat) {
      drawBrawlText(ctx, '2P 挑战者席位', x + w * 0.5, y + 66, {
        size: 30,
        color: '#8ab4e8',
        strokeW: 7,
      });
      drawBrawlText(ctx, '等待好友输入 4 位房号或点邀战链接进入…', x + w * 0.5, y + 216, {
        size: 22,
        color: '#bfd9ff',
        strokeW: 5.5,
        maxWidth: 480,
      });
      if (viewerIsHost) {
        drawSkewPanel(ctx, x + 98, y + 322, 364, 96, {
          skew: -0.14,
          topCol: BS_SKY_TOP,
          botCol: BS_SKY_BOT,
          lipCol: BS_SKY_LIP,
          lipH: 8,
          borderW: 4.6,
          radius: 12,
          bevel: 7,
        });
        drawBrawlIcon(ctx, 'crest_goose', x + 154, y + 370, 52);
        drawBrawlText(ctx, '添加电脑陪练', x + 308, y + 370, {
          size: 30,
          color: '#ffffff',
          strokeW: 7.5,
        });
      }
      return;
    }

    const isSeatHost = seat.playerId === hostId;
    drawSkewBadge(
      ctx,
      isSeatHost ? '1P 房主' : seat.isBot ? '电脑陪练' : '2P 挑战者',
      x + 92,
      y + 38,
      144,
      36,
      isSeatHost ? BS_YELLOW_TOP : seat.isBot ? BS_PURPLE_TOP : BS_SKY_TOP,
      isSeatHost ? BS_YELLOW_BOT : seat.isBot ? BS_PURPLE_BOT : BS_SKY_BOT,
      isSeatHost ? BS_YELLOW_LIP : BS_SKY_LIP,
      20,
      -0.14,
    );

    drawBrawlText(ctx, `${seat.nick}${isMe ? ' (我)' : ''}`, x + 312, y + 40, {
      size: 28,
      color: '#ffffff',
      strokeW: 7.2,
      maxWidth: 266,
    });

    // 准备状态徽章
    if (seat.ready || isSeatHost) {
      drawSkewPanel(ctx, x + w - 146, y + 18, 126, 40, {
        skew: -0.14,
        topCol: BS_GREEN_TOP,
        botCol: BS_GREEN_BOT,
        lipCol: BS_GREEN_LIP,
        lipH: 4,
        borderW: 3.6,
        radius: 8,
        chisel: false,
      });
      drawVectorCheck(ctx, x + w - 118, y + 38, 16, '#ffffff');
      drawBrawlText(ctx, '已就绪', x + w - 68, y + 38, {
        size: 19,
        color: '#ffffff',
        strokeW: 5,
      });
    } else {
      drawSkewBadge(
        ctx,
        '未准备',
        x + w - 84,
        y + 38,
        122,
        38,
        '#5a6782',
        '#363f54',
        '#1b202e',
        19,
        -0.14,
      );
    }

    // 中央首发队长高清大卡 + 右侧 3 名编队队员预览
    const capId: HeroId = HERO_IDS.includes(seat.captainId) ? seat.captainId : 'snowball';
    drawHeroAvatarCard(ctx, capId, x + 36, y + 84, 232, 274, {
      topCol: slotIdx === 0 ? BS_YELLOW_TOP : BS_ORANGE_TOP,
      botCol: slotIdx === 0 ? BS_YELLOW_BOT : BS_ORANGE_BOT,
      lipCol: BS_YELLOW_LIP,
      lipH: 8,
      selected: true,
      borderW: 4.8,
      radius: 14,
      skew: -0.05,
      portraitScale: 0.94,
    });
    drawBrawlText(
      ctx,
      `${HERO_SPECS[capId].name} · 公平全一致`,
      x + 152,
      y + 384,
      {
        size: 22,
        color: '#ffe94a',
        strokeW: 6,
        maxWidth: 236,
      },
    );

    drawBrawlIcon(ctx, 'trophy', x + 318, y + 114, 38);
    drawBrawlText(ctx, `${seat.trophies} 奖杯`, x + 412, y + 114, {
      size: 24,
      color: '#fff2a6',
      strokeW: 6,
    });

    drawBrawlText(ctx, '随行编队', x + 408, y + 168, {
      size: 20,
      color: '#b8dcff',
      strokeW: 5.2,
    });

    const subHeroes: HeroId[] =
      seat.squadHeroes.length >= 4
        ? seat.squadHeroes.slice(1, 4)
        : (isMe
            ? (fair ? buildFairSquadDeployList(save, 4, 5) : buildSquadDeployList(save, 4))
                .slice(1, 4)
                .map((u) => u.heroId)
            : ['snowball', 'squeaky', 'mallard']);

    for (let k = 0; k < 3; k++) {
      const sh = subHeroes[k % subHeroes.length] ?? 'snowball';
      const sx = x + 300 + k * 78;
      const sy = y + 200;
      drawSkewPanel(ctx, sx, sy, 70, 78, {
        skew: -0.06,
        topCol: '#24468a',
        botCol: '#132754',
        lipCol: '#09132b',
        lipH: 4,
        borderW: 3.5,
        radius: 9,
        chisel: false,
      });
      drawHeroPortrait(ctx, sh, sx + 35, sy + 40, 62);
    }

    if (isMe) {
      drawSkewPanel(ctx, x + 148, y + 418, 268, 56, {
        skew: -0.14,
        topCol: BS_SKY_TOP,
        botCol: BS_SKY_BOT,
        lipCol: BS_SKY_LIP,
        lipH: 6,
        borderW: 4.0,
        radius: 10,
        chisel: false,
      });
      drawBrawlText(ctx, '切换我方首发队长 >', x + 282, y + 446, {
        size: 21,
        color: '#ffffff',
        strokeW: 5.8,
      });
    } else if (seat.isBot && viewerIsHost) {
      drawSkewPanel(ctx, x + 156, y + 418, 248, 54, {
        skew: -0.14,
        topCol: '#593344',
        botCol: '#381d29',
        lipCol: '#1f0e16',
        lipH: 5,
        borderW: 3.8,
        radius: 10,
        chisel: false,
      });
      drawBrawlText(ctx, '移除电脑陪练', x + 280, y + 445, {
        size: 20,
        color: '#ffc8c4',
        strokeW: 5.4,
      });
    } else if (!seat.online) {
      drawBrawlText(ctx, '网络重连中…', x + 408, y + 332, {
        size: 22,
        color: '#ff9c8f',
        strokeW: 5.5,
      });
    }
  }

  private drawRulePill(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    title: string,
    val: string,
    topCol: string,
    botCol: string,
    lipCol: string,
    editable: boolean,
  ): void {
    drawSkewPanel(ctx, x, y, w, h, {
      skew: -0.12,
      topCol,
      botCol,
      lipCol,
      lipH: 8,
      borderW: 4.6,
      radius: 12,
      bevel: 7,
    });
    drawBrawlText(ctx, title, x + w * 0.5, y + 32, {
      size: 19,
      color: 'rgba(235, 248, 255, 0.92)',
      strokeW: 5.0,
    });
    drawBrawlText(ctx, val, x + w * 0.5 - (editable ? 8 : 0), y + 72, {
      size: 24,
      color: '#ffe94a',
      strokeW: 6.5,
      maxWidth: w - 46,
    });
    if (editable) {
      drawVectorChevron(ctx, x + w - 24, y + 72, 16, 'right', '#ffffff');
    }
  }
}
