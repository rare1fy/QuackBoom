// 好友房、房号键盘与排队等候。所有触控区域随同一张静态画布更新，避免手写第二份坐标。
import type { HeroId, SaveData } from '../../core/worm/campaign';
import type {
  OnlineMapChoice, OnlineQueueMode, OnlineRoomRule, RoomConfig, RoomStatePayload,
} from '../../core/net/protocol';
import { MAP_IDS, getMapSpec, isMapId } from '../../core/worm/maps';
import { BIOME_NAME, MUTATOR_TEXT } from '../../core/worm/names';
import type { NetClient } from '../../platform/net';
import type { UiLayer } from '../ui3d/layer';
import { BrawlQuad, drawHeroPortrait, type UiViewport } from './brawlUiKit';
import { CREAM, INK, SUN, button, circle, icon, label, panel, stamp } from './islandUi';

export interface OnlineLobbyCallbacks {
  onTapSfx?: (pitch?: number) => void;
  onCycleCaptain?: (dir: -1 | 1) => void;
  onRollNewNick?: () => void;
  onCancelQueue?: () => void;
}

type C = CanvasRenderingContext2D;
type Tap = { x: number; y: number; w: number; h: number; run: () => void };
const MAPS: OnlineMapChoice[] = ['random', ...MAP_IDS];
const RULES: OnlineRoomRule[] = ['classic', 'brawl', 'wego'];
const RULE_NAMES: Record<OnlineRoomRule, string> = {
  classic: '经典对战', brawl: '三词条乱斗', wego: '双盲齐射',
};
const PACES = [
  { turnSec: 20, scavengeMode: true, enableGadgets: true, squadSize: 2 },
  { turnSec: 25, scavengeMode: false, enableGadgets: false, squadSize: 4 },
  { turnSec: 15, scavengeMode: true, enableGadgets: true, squadSize: 2 },
] as const;
const KEYPAD = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '清空', '0', '退格'];

function captain(c: C, id: HeroId, x: number, y: number, r: number): void {
  circle(c, x, y + 7, r, INK);
  circle(c, x, y, r, CREAM);
  circle(c, x, y, r - 9, '#b5f3ed');
  c.save();
  c.beginPath();
  c.arc(x, y, r - 9, 0, Math.PI * 2);
  c.clip();
  drawHeroPortrait(c, id, x, y + r * .06, r * 1.97);
  c.restore();
}

export class OnlineLobbyView {
  codeInput = '';
  toastText = '';
  toastTimer = 0;
  selectedQueueMode: OnlineQueueMode = 'ranked';

  private page: BrawlQuad;
  private taps: Tap[] = [];
  private originX = 0;
  private originY = 0;
  private scale = 1;
  private entering = false;
  private pressed = '';
  private flash = 0;
  private queueDeadline = 0;
  private lastRoom: RoomStatePayload | null = null;
  private roomVersion = 0;

  constructor(
    private L: UiLayer,
    private net: NetClient,
    private cb: OnlineLobbyCallbacks = {},
  ) {
    this.page = new BrawlQuad(L.text.scene, 24);
  }

  allQuads(): BrawlQuad[] { return [this.page]; }
  hide(): void { this.page.hide(); }
  dispose(): void { this.page.dispose(); }

  showToast(msg: string, sec = 2.6): void {
    this.toastText = msg;
    this.toastTimer = sec;
  }

  setQueueMode(mode: OnlineQueueMode): void { this.selectedQueueMode = mode; }

  /** 首次连接时可能尚未收到 queue_state，期间不展示建房入口。 */
  beginSearch(mode: OnlineQueueMode): void {
    this.selectedQueueMode = mode;
    this.queueDeadline = Date.now() + 12_000;
    this.toastTimer = 0;
    this.entering = false;
    this.codeInput = '';
  }

  leave(): void {
    this.queueDeadline = 0;
    this.toastTimer = 0;
    this.entering = false;
    this.codeInput = '';
    // 连接中也要撤回尚未发送的请求。
    this.net.leaveQuickQueue();
    if (this.net.room) this.net.leaveRoom();
  }

  private get searching(): boolean {
    return this.net.queueStatus === 'searching' || this.queueDeadline > 0;
  }

  handleKeyDown(key: string): boolean {
    if (this.net.room || this.searching) return false;
    if (key === 'Enter') {
      if (!this.entering && !this.codeInput) return false;
      this.cb.onTapSfx?.(1.3);
      this.join();
      return true;
    }
    if (key === 'Backspace') key = '退格';
    if (key !== '退格' && key !== '清空' && !/^\d$/.test(key)) return false;
    this.entering = true;
    if (key === '退格') this.codeInput = this.codeInput.slice(0, -1);
    else if (key === '清空') this.codeInput = '';
    else if (this.codeInput.length < 4) this.codeInput += key;
    this.pressed = key;
    this.flash = .12;
    this.cb.onTapSfx?.(key.length > 1 ? .92 : 1.21);
    return true;
  }

  private join(): void {
    if (!/^\d{4}$/.test(this.codeInput)) {
      this.showToast('请输入四位房号', 1.6);
      return;
    }
    this.net.joinRoom(this.codeInput);
  }

  private invite(code: string): void {
    void this.net.inviteFriend(code).then(mode => {
      if (this.net.room?.code !== code) return;
      this.showToast(mode === 'wx' ? '已打开微信邀请' :
        mode === 'copied' ? '已复制邀请信息' : `告诉好友房号 ${code}`);
    });
  }

  private tap(x: number, y: number, w: number, h: number, run: () => void): void {
    this.taps.push({ x, y, w, h, run });
  }

  private action(c: C, x: number, y: number, w: number, h: number, title: string,
    primary: boolean, run: () => void): void {
    button(c, x, y, w, h, title, primary);
    this.tap(x, y, w, h, () => {
      this.cb.onTapSfx?.(primary ? 1.28 : 1.06);
      run();
    });
  }

  pointerDown(px: number, py: number, _save: SaveData): boolean {
    if (!this.page.mesh.visible || this.net.room !== this.lastRoom) return false;
    const x = (px - this.originX) / this.scale;
    const y = (py - this.originY) / this.scale;
    if (this.toastTimer > 0 && x > 282 && x < 998 && y > 25 && y < 117) return true;
    const target = this.taps.find(t => x >= t.x && y >= t.y && x <= t.x + t.w && y <= t.y + t.h);
    if (!target) return false;
    target.run();
    return true;
  }

  draw(vp: UiViewport, save: SaveData, dt: number, _time: number): void {
    this.toastTimer = Math.max(0, this.toastTimer - dt);
    this.flash = Math.max(0, this.flash - dt);
    if (!this.flash) this.pressed = '';
    const room = this.net.room;
    if (room !== this.lastRoom) {
      this.lastRoom = room;
      this.roomVersion++;
      this.entering = false;
      this.codeInput = '';
      this.toastTimer = 0;
    }
    if (this.net.queueStatus === 'searching' || room) this.queueDeadline = 0;
    if (this.queueDeadline && Date.now() >= this.queueDeadline) {
      this.queueDeadline = 0;
      this.net.leaveQuickQueue();
      this.showToast('连接超时，请重试');
    }
    const { w, h } = this.L;
    const width = w - vp.safeL - vp.safeR;
    const height = h - vp.safeT;
    this.scale = Math.min(width / 1280, height / 720);
    this.originX = vp.safeL + (width - 1280 * this.scale) / 2;
    this.originY = vp.safeT + (height - 720 * this.scale) / 2;
    const toast = this.toastTimer > 0 ? this.toastText : '';
    const state = [w, h, this.originX, this.originY, this.net.state, this.net.playerId, this.roomVersion,
      save.captainId, save.playerName, save.eventMode, this.entering, this.codeInput, this.pressed, toast,
      this.selectedQueueMode, this.searching, this.net.queueStatus, this.net.queueMode, this.net.queueElapsedSec,
    ].join('|');
    this.page.update(this.L, w / 2, h / 2, w, h, state, c => {
      this.taps = [];
      c.translate(this.originX, this.originY);
      c.scale(this.scale, this.scale);
      if (room) this.drawRoom(c, room);
      else if (this.searching) this.drawSearch(c, save);
      else if (this.entering || this.codeInput) this.drawKeypad(c);
      else this.drawEntry(c, save);
      if (this.net.state !== 'online') {
        const connecting = this.net.state === 'connecting';
        this.action(c, 1050, 39, 195, 62, connecting ? '连接中…' : '重新连接', false,
          () => this.net.ensureConnected());
      }
      if (toast) {
        panel(c, 282, 25, 716, 92, 46, INK, 0);
        label(c, toast, 640, 71, 32, CREAM, 664);
      }
    });
  }

  private switchCaptain(dir: -1 | 1): void {
    this.cb.onTapSfx?.(1.16);
    this.cb.onCycleCaptain?.(dir);
    this.net.syncProfile();
  }

  private drawEntry(c: C, save: SaveData): void {
    stamp(c, '好友对战', 640, 75, 58, 2);
    captain(c, save.captainId, 350, 330, 166);
    for (const dir of [-1, 1] as const) {
      const x = 350 + dir * 225;
      panel(c, x - 36, 294, 72, 72, 36, CREAM, 5);
      icon(c, dir < 0 ? 'left' : 'right', x, 330, 40);
      this.tap(x - 45, 285, 90, 90, () => this.switchCaptain(dir));
    }
    panel(c, 173, 530, 354, 75, 38);
    label(c, save.playerName ?? '雪球队长', 323, 567, 30, INK, 241);
    icon(c, 'swap', 480, 567, 42);
    this.tap(173, 530, 354, 75, () => {
      this.cb.onTapSfx?.(1.17);
      this.cb.onRollNewNick?.();
      this.net.syncProfile();
    });
    this.action(c, 708, 235, 414, 124, '创建房间', true, () => {
      this.net.createRoom({
        biome: 'random', mapId: 'random', rule: save.eventMode === 'brawl' ? 'brawl' : 'classic',
        fair: true, ...PACES[0],
      });
    });
    this.action(c, 708, 397, 414, 101, '输入房号', false, () => { this.entering = true; });
  }

  private drawKeypad(c: C): void {
    stamp(c, '输入房号', 640, 75, 58, 2);
    for (let i = 0; i < 4; i++) {
      const x = 135 + i * 120;
      const active = i === this.codeInput.length;
      panel(c, x, 207, 99, 127, 20, active ? SUN : CREAM, 6);
      if (this.codeInput[i]) label(c, this.codeInput[i], x + 49, 268, 68);
      else panel(c, x + 30, 289, 39, 7, 4, INK, 0);
    }
    this.action(c, 136, 389, 457, 110, '加入房间', true, () => this.join());
    this.action(c, 261, 539, 207, 69, '取消', false, () => {
      this.entering = false;
      this.codeInput = '';
    });
    KEYPAD.forEach((key, i) => {
      const x = 706 + (i % 3) * 158;
      const y = 162 + Math.floor(i / 3) * 121;
      panel(c, x, y, 142, 101, 26, this.pressed === key ? SUN : CREAM, 6);
      label(c, key, x + 71, y + 50, key.length > 1 ? 32 : 49);
      this.tap(x, y, 142, 106, () => this.handleKeyDown(key));
    });
  }

  private drawSearch(c: C, save: SaveData): void {
    const confirmed = this.net.queueStatus === 'searching';
    const mode = confirmed ? this.net.queueMode : this.selectedQueueMode;
    stamp(c, mode === 'ranked' ? '排位匹配' : '轮换匹配', 640, 75, 58, 2);
    captain(c, save.captainId, 640, 294, 130);
    panel(c, 459, 453, 362, 74, 37);
    const seconds = Math.floor(this.net.queueElapsedSec);
    label(c, confirmed ? `寻找对手 · ${seconds} 秒` : '正在连接…', 640, 489, 32, INK, 320);
    this.action(c, 491, 569, 298, 80, '取消匹配', false, () => {
      this.queueDeadline = 0;
      this.net.leaveQuickQueue();
      this.cb.onCancelQueue?.();
    });
  }

  private drawRoom(c: C, room: RoomStatePayload): void {
    const isHost = room.hostId === this.net.playerId;
    const guest = room.seats[1];
    const ready = guest && (guest.isBot || (guest.online && guest.ready));
    // 空位时邀请是主按钮，有陪练时也可邀请玩家接替该席位。
    const replaceBot = isHost && guest?.isBot;
    const codeWidth = replaceBot ? 428 : 315;
    panel(c, 640 - codeWidth / 2, 34, codeWidth, 83, 43);
    label(c, `房号  ${room.code}`, replaceBot ? 584 : 640, 75, 44);
    if (replaceBot) {
      icon(c, 'friends', 737, 75, 42);
      label(c, '邀请', 796, 75, 28);
    }
    if (isHost && (!guest || guest.isBot)) {
      this.tap(640 - codeWidth / 2, 34, codeWidth, 83, () => this.invite(room.code));
    }

    for (const [index, seat] of room.seats.entries()) {
      const x = index === 0 ? 218 : 1062;
      if (!seat) {
        circle(c, x, 287, 125, INK);
        circle(c, x, 280, 125, CREAM);
        icon(c, 'plus', x, 280, 106);
        this.action(c, x - 141, 442, 282, 74, '添加陪练', false, () => this.net.updateRoom({ addBot: true }));
        this.tap(x - 125, 155, 250, 250, () => this.net.updateRoom({ addBot: true }));
        continue;
      }
      const mine = seat.playerId === this.net.playerId;
      captain(c, seat.captainId, x, 280, 125);
      const status = seat.isBot ? '陪练' : !seat.online ? '离线' : seat.playerId === room.hostId
        ? '房主' : seat.ready ? '已准备' : '未准备';
      panel(c, x - 64, 364, 128, 50, 25, seat.ready ? SUN : CREAM, 4);
      label(c, status, x, 389, 26);
      panel(c, x - 158, 442, 316, 74, 37);
      label(c, seat.nick, x - (mine ? 20 : 0), 479, 29, INK, mine ? 223 : 282);
      if (mine) {
        icon(c, 'swap', x + 120, 479, 39);
        this.tap(x - 158, 155, 316, 361, () => this.switchCaptain(1));
      } else if (seat.isBot && isHost) {
        this.action(c, x - 114, 545, 228, 64, '移除陪练', false, () => this.net.updateRoom({ removeBot: true }));
      }
    }

    this.drawRules(c, room, isHost);
    const title = isHost ? !guest ? '邀请好友' : ready ? '开炸！' : '等待准备'
      : guest?.ready ? '取消准备' : '准备';
    this.action(c, 472, 574, 336, 105, title, isHost ? !guest || !!ready : !guest?.ready, () => {
      if (this.net.state !== 'online') {
        this.net.ensureConnected();
        this.showToast('重新连接中…');
      } else if (!isHost) this.net.updateRoom({ ready: !guest?.ready });
      else if (!guest) this.invite(room.code);
      else if (ready) this.net.startRoomMatch();
      else this.showToast('等好友准备好就能开局');
    });
  }

  private drawRules(c: C, room: RoomStatePayload, host: boolean): void {
    const cfg = room.config;
    const brawl = cfg.rule === 'brawl';
    const map = isMapId(cfg.mapId) ? cfg.mapId : 'random';
    const mapName = map !== 'random' ? getMapSpec(map).name
      : cfg.biome === 'random' ? '随机地图' : BIOME_NAME[cfg.biome];
    const pace = cfg.scavengeMode ? cfg.turnSec === 15 ? 2 : 0 : 1;
    const speed = !cfg.scavengeMode ? '标准' : cfg.turnSec === 15 ? '极速' : '轻装';
    const top = brawl ? 165 : 212;
    panel(c, 425, top, 430, brawl ? 372 : 267, 42);
    const row = (i: number, text: string, step: (direction: number) => Partial<RoomConfig>) => {
      const y = top + 51 + i * 82;
      if (i) panel(c, 455, y - 42, 370, 3, 1, '#c2ded6', 0);
      label(c, text, 640, y, 35, INK, 290);
      if (!host) return;
      for (const dir of [-1, 1] as const) {
        icon(c, dir < 0 ? 'left' : 'right', 640 + dir * 171, y, 37);
        this.tap(dir < 0 ? 425 : 640, y - 40, 215, 80, () => {
          this.cb.onTapSfx?.(1.16);
          this.net.updateRoom({ config: step(dir) });
        });
      }
    };
    row(0, mapName, dir => {
      const id = MAPS[(MAPS.indexOf(map) + dir + MAPS.length) % MAPS.length];
      return { mapId: id, biome: id === 'random' ? 'random' : getMapSpec(id).biome };
    });
    row(1, RULE_NAMES[cfg.rule], dir => ({
      rule: RULES[(RULES.indexOf(cfg.rule) + dir + RULES.length) % RULES.length],
    }));
    row(2, `${speed} · ${cfg.turnSec} 秒`, dir => ({
      fair: true, ...PACES[(pace + dir + PACES.length) % PACES.length],
    }));
    if (brawl) {
      const text = room.rolledMutators.map(id => MUTATOR_TEXT[id].name).join(' · ');
      panel(c, 439, top + 268, 402, 84, 28, '#d2f1e7', 0);
      label(c, text, host ? 617 : 640, top + 310, 23, INK, host ? 326 : 372);
      if (host) {
        icon(c, 'swap', 809, top + 310, 35);
        this.tap(439, top + 268, 402, 84, () => {
          this.cb.onTapSfx?.(1.28);
          this.net.updateRoom({ rollMutators: true });
        });
      }
    }
  }
}
