// 《嘎嘎乱炸 · QuackBoom!》跨端联机网络层（同时兼容浏览器原生 WebSocket 与微信小游戏 wx.connectSocket）
// - 按需惰性建连：仅在进入 B5 联机大厅或携带 ?room=XXXX 参数时连接，保证纯离线沙盒与单机闯关 0 报错
// - 内置断线会话凭证持久化、自动重连、RTT 延迟探测、网页复制链接与微信好友卡片一键进房
import {
  PROTOCOL_VER,
  type CarveEntry,
  type ClientMsg,
  type LeaderboardEntry,
  type MatchStartPayload,
  type OnlineQueueMode,
  type RankedProfileSync,
  type RoomConfig,
  type RoomStatePayload,
  type ServerMsg,
  type SimSnapshot,
} from '../core/net/protocol';
import {
  buildFairSquadDeployList,
  buildSquadDeployList,
  type SaveData,
} from '../core/worm/campaign';
import type { EmoteId } from '../core/worm/cosmetics';
import { sanitizeLoadout, type RankedSettleResult } from '../core/worm/ranked';
import type { TurnIntent, WormEv } from '../core/worm/sim';
import { G } from './index';

export type NetConnState = 'idle' | 'connecting' | 'online' | 'offline';

const SESSION_STORAGE_KEY = 'gaga_boom_net_session_v1';
const DEFAULT_REMOTE_WSS = 'wss://sanplay.asia/ws';
const DEFAULT_DIRECT_WS = 'ws://148.70.225.143:8787/ws';

interface StoredNetSession {
  playerId: string;
  token: string;
}

function loadStoredSession(): StoredNetSession | null {
  try {
    const wxApi = G.wx;
    const raw =
      wxApi && typeof wxApi.getStorageSync === 'function'
        ? wxApi.getStorageSync(SESSION_STORAGE_KEY)
        : G.localStorage?.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (obj && typeof obj.playerId === 'string' && typeof obj.token === 'string') {
      return { playerId: obj.playerId, token: obj.token };
    }
  } catch {
    /* ignore */
  }
  return null;
}

function saveStoredSession(sess: StoredNetSession): void {
  try {
    const raw = JSON.stringify(sess);
    const wxApi = G.wx;
    if (wxApi && typeof wxApi.setStorageSync === 'function') {
      wxApi.setStorageSync(SESSION_STORAGE_KEY, raw);
    } else {
      G.localStorage?.setItem(SESSION_STORAGE_KEY, raw);
    }
  } catch {
    /* ignore */
  }
}

export function resolveWsUrl(): string {
  try {
    const loc = G.location as Location | undefined;
    if (__DEV__ && loc && typeof loc.search === 'string') {
      const qs = new URLSearchParams(loc.search);
      const customWs = qs.get('ws');
      if (customWs && (customWs.startsWith('ws://') || customWs.startsWith('wss://'))) {
        return customWs;
      }
    }
    const envUrl = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_WS_URL;
    if (envUrl && (envUrl.startsWith('ws://') || envUrl.startsWith('wss://'))) {
      return envUrl;
    }
    if (loc && (loc.protocol === 'http:' || loc.protocol === 'https:')) {
      const wsProto = loc.protocol === 'https:' ? 'wss:' : 'ws:';
      if (loc.hostname === '127.0.0.1' || loc.hostname === 'localhost') {
        const port = loc.port === '5249' ? '8787' : loc.port || '8787';
        return `${wsProto}//${loc.hostname}:${port}/ws`;
      }
      if (loc.hostname.endsWith('github.io')) {
        return DEFAULT_REMOTE_WSS;
      }
      return `${wsProto}//${loc.host}/ws`;
    }
    if (loc && loc.protocol === 'file:') {
      return DEFAULT_DIRECT_WS;
    }
  } catch {
    /* ignore */
  }
  return DEFAULT_REMOTE_WSS;
}

/** 提取启动链接或微信小游戏卡片携带的 4 位房间号 */
export function detectInitialRoomCode(): string | null {
  try {
    const wxApi = G.wx;
    if (wxApi && typeof wxApi.getLaunchOptionsSync === 'function') {
      const opt = wxApi.getLaunchOptionsSync();
      const r = String(opt?.query?.room ?? '').replace(/\D/g, '').slice(0, 4);
      if (r.length === 4) return r;
    }
    const loc = G.location as Location | undefined;
    if (loc && typeof loc.search === 'string') {
      const qs = new URLSearchParams(loc.search);
      const r = String(qs.get('room') ?? '').replace(/\D/g, '').slice(0, 4);
      if (r.length === 4) return r;
    }
  } catch {
    /* ignore */
  }
  return null;
}

interface UnifiedSocket {
  send(data: string): void;
  close(): void;
}

export interface NetCallbacks {
  onStateChange?: () => void;
  onRoomError?: (msg: string) => void;
  onMatchStart?: (match: MatchStartPayload, snap: SimSnapshot) => void;
  onMatchSync?: (
    match: MatchStartPayload,
    carveLog: CarveEntry[],
    snap: SimSnapshot,
  ) => void;
  onStateTick?: (tick: number, snap: SimSnapshot, events: WormEv[]) => void;
  onEmote?: (team: 0 | 1, emoteId: EmoteId, wormId: number) => void;
  onPeerStatus?: (team: 0 | 1, online: boolean, aiTakeover: boolean) => void;
  onRematchState?: (votes: [boolean, boolean]) => void;
  onMatchOver?: (
    winner: -1 | 0 | 1 | 2,
    reason: 'wipe' | 'surrender' | 'disconnect',
    rankedSettle?: RankedSettleResult,
  ) => void;
  onRankedProfile?: (profile: RankedProfileSync) => void;
  onLeaderboard?: (entries: LeaderboardEntry[], myRank?: number) => void;
  onExternalJoinCode?: (code: string) => void;
}

export class NetClient {
  state: NetConnState = 'idle';
  playerId = '';
  onlineCount = 1;
  pingMs = 24;
  queueStatus: 'idle' | 'searching' = 'idle';
  queueMode: OnlineQueueMode = 'ranked';
  queueElapsedSec = 0;
  room: RoomStatePayload | null = null;
  leaderboard: LeaderboardEntry[] = [];
  myLeaderboardRank: number | undefined = undefined;
  lastError = '';

  private wsUrl = '';
  private sock: UnifiedSocket | null = null;
  private getSave: () => SaveData;
  private cb: NetCallbacks;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private wantConnected = false;
  private seq = 0;
  private pendingActionAfterWelcome: (() => void) | null = null;

  constructor(getSave: () => SaveData, cb: NetCallbacks = {}) {
    this.getSave = getSave;
    this.cb = cb;
    const saved = loadStoredSession();
    if (saved) {
      this.playerId = saved.playerId;
    }
    this.installWeChatShareHooks();
  }

  private installWeChatShareHooks(): void {
    try {
      const wxApi = G.wx;
      if (!wxApi) return;
      wxApi.showShareMenu?.({ withShareTicket: true });
      wxApi.onShareAppMessage?.(() => {
        const code = this.room?.code;
        return code
          ? {
              title: `房号 ${code}！来《嘎嘎乱炸》跟我轰一炮！`,
              query: `room=${code}`,
            }
          : {
              title: '《嘎嘎乱炸》海岛弹射乱斗，快来对战！',
              query: '',
            };
      });
      wxApi.onShow?.((res: { query?: Record<string, string> }) => {
        const code = String(res?.query?.room ?? '').replace(/\D/g, '').slice(0, 4);
        if (code.length === 4) {
          this.cb.onExternalJoinCode?.(code);
        }
      });
    } catch {
      /* ignore */
    }
  }

  ensureConnected(customUrl?: string): void {
    this.wantConnected = true;
    const targetUrl = customUrl ?? (this.wsUrl || resolveWsUrl());
    if (
      this.sock &&
      (this.state === 'online' || this.state === 'connecting') &&
      this.wsUrl === targetUrl
    ) {
      return;
    }
    this.wsUrl = targetUrl;
    this.openSocket();
  }

  disconnect(): void {
    this.wantConnected = false;
    this.queueStatus = 'idle';
    this.room = null;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.stopPing();
    if (this.sock) {
      const s = this.sock;
      this.sock = null;
      try {
        s.close();
      } catch {
        /* ignore */
      }
    }
    this.state = 'idle';
    this.cb.onStateChange?.();
  }

  private openSocket(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.stopPing();
    if (this.sock) {
      try {
        this.sock.close();
      } catch {
        /* ignore */
      }
      this.sock = null;
    }

    this.state = 'connecting';
    this.lastError = '';
    this.cb.onStateChange?.();

    const wxApi = G.wx;
    if (wxApi && typeof wxApi.connectSocket === 'function' && G.GameGlobal) {
      try {
        const task = wxApi.connectSocket({ url: this.wsUrl });
        if (!task || typeof task.onOpen !== 'function') {
          this.markOffline('微信网络接口不可用');
          return;
        }
        const wrapped: UnifiedSocket = {
          send: (data: string) => task.send({ data }),
          close: () => task.close({}),
        };
        this.sock = wrapped;
        task.onOpen(() => {
          if (this.sock !== wrapped) return;
          this.onOpen();
        });
        task.onMessage((res: { data: string | ArrayBuffer }) => {
          if (this.sock !== wrapped) return;
          if (typeof res?.data === 'string') {
            this.onRawMessage(res.data);
          }
        });
        task.onClose(() => {
          if (this.sock !== wrapped) return;
          this.onClose();
        });
        task.onError(() => {
          if (this.sock !== wrapped) return;
          this.markOffline('无法连接联机服');
        });
      } catch {
        this.markOffline('连接被拦截');
      }
      return;
    }

    if (typeof WebSocket === 'undefined') {
      this.markOffline('当前环境不支持 WebSocket');
      return;
    }

    try {
      const ws = new WebSocket(this.wsUrl);
      const wrapped: UnifiedSocket = {
        send: (data: string) => {
          if (ws.readyState === WebSocket.OPEN) ws.send(data);
        },
        close: () => ws.close(),
      };
      this.sock = wrapped;
      ws.onopen = () => {
        if (this.sock !== wrapped) return;
        this.onOpen();
      };
      ws.onmessage = (ev) => {
        if (this.sock !== wrapped) return;
        if (typeof ev.data === 'string') {
          this.onRawMessage(ev.data);
        }
      };
      ws.onclose = () => {
        if (this.sock !== wrapped) return;
        this.onClose();
      };
      ws.onerror = () => {
        if (this.sock !== wrapped) return;
        // onclose will follow and trigger scheduleReconnect
      };
    } catch {
      this.markOffline('离线沙盒环境 (未开启联机端口)');
    }
  }

  private markOffline(reason: string): void {
    this.sock = null;
    this.stopPing();
    this.state = 'offline';
    this.lastError = reason;
    this.cb.onStateChange?.();
    this.scheduleReconnect();
  }

  private onOpen(): void {
    const save = this.getSave();
    const stored = loadStoredSession();
    this.send({
      t: 'hello',
      ver: PROTOCOL_VER,
      playerId: stored?.playerId,
      token: stored?.token,
      nick: save.playerName || '暴走肥鸭',
      captainId: save.captainId,
      trophies: save.trophies,
      rp: save.rankedRp ?? 0,
      streak: save.rankedStreak ?? 0,
      loadout: sanitizeLoadout(save.loadoutPrimary, save.loadoutUtility),
      squadFair: buildFairSquadDeployList(save, 4, 5),
      squadRaw: buildSquadDeployList(save, 4),
    });

    this.stopPing();
    this.pingTimer = setInterval(() => {
      if (this.state === 'online') {
        this.send({ t: 'ping', cTime: Date.now() });
      }
    }, 4500);
  }

  private onClose(): void {
    this.sock = null;
    this.stopPing();
    this.state = 'offline';
    this.queueStatus = 'idle';
    if (!this.lastError) this.lastError = '与联机服务器断开，正在重连…';
    this.cb.onStateChange?.();
    this.scheduleReconnect();
  }

  private scheduleReconnect(): void {
    if (!this.wantConnected || this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.wantConnected && this.state === 'offline') {
        this.openSocket();
      }
    }, 2600);
  }

  private stopPing(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private onRawMessage(raw: string): void {
    let msg: ServerMsg;
    try {
      msg = JSON.parse(raw) as ServerMsg;
    } catch {
      return;
    }
    if (!msg || typeof msg.t !== 'string') return;

    switch (msg.t) {
      case 'welcome': {
        this.state = 'online';
        this.playerId = msg.playerId;
        this.onlineCount = msg.onlineCount;
        this.lastError = '';
        saveStoredSession({ playerId: msg.playerId, token: msg.token });
        if (msg.rankedProfile) {
          this.cb.onRankedProfile?.(msg.rankedProfile);
        }
        this.send({ t: 'ping', cTime: Date.now() });
        if (this.pendingActionAfterWelcome) {
          const fn = this.pendingActionAfterWelcome;
          this.pendingActionAfterWelcome = null;
          fn();
        }
        this.cb.onStateChange?.();
        break;
      }

      case 'pong': {
        const rtt = Math.max(4, Date.now() - msg.cTime);
        this.pingMs = Math.round(this.pingMs * 0.5 + rtt * 0.5);
        this.onlineCount = msg.onlineCount;
        this.cb.onStateChange?.();
        break;
      }

      case 'queue_state': {
        this.queueStatus = msg.status;
        if (msg.queueMode) this.queueMode = msg.queueMode;
        this.queueElapsedSec = msg.elapsedSec;
        this.cb.onStateChange?.();
        break;
      }

      case 'leaderboard': {
        this.leaderboard = msg.entries ?? [];
        this.myLeaderboardRank = msg.myRank;
        this.cb.onLeaderboard?.(this.leaderboard, this.myLeaderboardRank);
        this.cb.onStateChange?.();
        break;
      }

      case 'room_state': {
        this.room = msg.room;
        if (msg.room) this.queueStatus = 'idle';
        this.cb.onStateChange?.();
        break;
      }

      case 'room_error': {
        this.lastError = msg.msg;
        this.cb.onRoomError?.(msg.msg);
        this.cb.onStateChange?.();
        break;
      }

      case 'match_start': {
        this.queueStatus = 'idle';
        this.cb.onMatchStart?.(msg.match, msg.snap);
        break;
      }

      case 'match_sync': {
        this.queueStatus = 'idle';
        this.cb.onMatchSync?.(msg.match, msg.carveLog, msg.snap);
        break;
      }

      case 'state_tick': {
        this.cb.onStateTick?.(msg.tick, msg.snap, msg.events);
        break;
      }

      case 'emote': {
        this.cb.onEmote?.(msg.team, msg.emoteId, msg.wormId);
        break;
      }

      case 'peer_status': {
        this.cb.onPeerStatus?.(msg.team, msg.online, msg.aiTakeover);
        break;
      }

      case 'rematch_state': {
        this.cb.onRematchState?.(msg.votes);
        break;
      }

      case 'match_over': {
        this.cb.onMatchOver?.(msg.winner, msg.reason, msg.rankedSettle);
        break;
      }
    }
  }

  send(msg: ClientMsg): void {
    if (!this.sock) return;
    try {
      this.sock.send(JSON.stringify(msg));
    } catch {
      /* ignore */
    }
  }

  private runWhenOnline(fn: () => void): void {
    if (this.state === 'online') {
      fn();
    } else {
      this.pendingActionAfterWelcome = fn;
      this.ensureConnected();
    }
  }

  syncProfile(): void {
    if (this.state !== 'online') return;
    const save = this.getSave();
    this.send({
      t: 'sync_profile',
      nick: save.playerName || '暴走肥鸭',
      captainId: save.captainId,
      trophies: save.trophies,
      rp: save.rankedRp ?? 0,
      streak: save.rankedStreak ?? 0,
      loadout: sanitizeLoadout(save.loadoutPrimary, save.loadoutUtility),
      squadFair: buildFairSquadDeployList(save, 4, 5),
      squadRaw: buildSquadDeployList(save, 4),
    });
  }

  joinQuickQueue(mode: OnlineQueueMode = 'ranked'): void {
    this.queueMode = mode;
    this.runWhenOnline(() => {
      const save = this.getSave();
      this.syncProfile();
      this.send({
        t: 'queue_join',
        queueMode: mode,
        loadout: sanitizeLoadout(save.loadoutPrimary, save.loadoutUtility),
      });
    });
  }

  requestLeaderboard(): void {
    this.runWhenOnline(() => {
      this.send({ t: 'get_leaderboard' });
    });
  }

  leaveQuickQueue(): void {
    this.pendingActionAfterWelcome = null;
    this.queueStatus = 'idle';
    if (this.state === 'online') {
      this.send({ t: 'queue_leave' });
    }
    this.cb.onStateChange?.();
  }

  createRoom(config?: Partial<RoomConfig>): void {
    this.runWhenOnline(() => {
      this.syncProfile();
      this.send({ t: 'room_create', config });
    });
  }

  joinRoom(code: string): void {
    const clean = String(code ?? '').replace(/\D/g, '').slice(0, 4);
    if (clean.length !== 4) {
      this.lastError = '请输入 4 位数字房间号';
      this.cb.onRoomError?.(this.lastError);
      this.cb.onStateChange?.();
      return;
    }
    this.runWhenOnline(() => {
      this.syncProfile();
      this.send({ t: 'room_join', code: clean });
    });
  }

  leaveRoom(): void {
    this.room = null;
    if (this.state === 'online') {
      this.send({ t: 'room_leave' });
    }
    this.cb.onStateChange?.();
  }

  updateRoom(patch: {
    config?: Partial<RoomConfig>;
    ready?: boolean;
    rollMutators?: boolean;
    addBot?: boolean;
    removeBot?: boolean;
  }): void {
    if (this.state !== 'online') return;
    this.send({ t: 'room_update', ...patch });
  }

  startRoomMatch(): void {
    if (this.state !== 'online') return;
    this.send({ t: 'room_start' });
  }

  sendTurnIntent(intent: TurnIntent): void {
    if (this.state !== 'online') return;
    this.seq = (this.seq + 1) & 0x7fffffff;
    this.send({ t: 'turn_intent', seq: this.seq, intent });
  }

  sendEmote(emoteId: EmoteId, wormId?: number): void {
    if (this.state !== 'online') return;
    this.send({ t: 'emote', emoteId, wormId });
  }

  surrenderMatch(): void {
    if (this.state !== 'online') return;
    this.send({ t: 'match_surrender' });
  }

  voteRematch(): void {
    if (this.state !== 'online') return;
    this.send({ t: 'rematch_vote' });
  }

  async inviteFriend(code: string): Promise<'wx' | 'copied' | 'plain'> {
    try {
      const wxApi = G.wx;
      if (wxApi && typeof wxApi.shareAppMessage === 'function') {
        wxApi.shareAppMessage({
          title: `房号 ${code}！来《嘎嘎乱炸》跟我轰一炮！`,
          query: `room=${code}`,
        });
        return 'wx';
      }
      const loc = G.location as Location | undefined;
      const shareUrl =
        loc && (loc.protocol === 'http:' || loc.protocol === 'https:')
          ? `${loc.origin}${loc.pathname}?room=${code}`
          : `房号 ${code}`;
      const nav = G.navigator as Navigator | undefined;
      if (nav?.clipboard && typeof nav.clipboard.writeText === 'function') {
        await nav.clipboard.writeText(shareUrl);
        return 'copied';
      }
    } catch {
      /* ignore */
    }
    return 'plain';
  }
}
