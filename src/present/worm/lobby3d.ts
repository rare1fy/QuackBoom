import {
  HERO_IDS,
  HERO_SPECS,
  CAMPAIGN_STAGES,
  getStageSpec,
  type HeroId,
  type LobbyEventMode,
  type SaveData,
} from '../../core/worm/campaign';
import {
  EMOTE_IDS,
  EMOTE_SPECS,
  GRAVE_IDS,
  GRAVE_SPECS,
  type EmoteId,
  type GraveId,
} from '../../core/worm/cosmetics';
import { MUTATOR_IDS, type MutatorId, type WeaponId } from '../../core/worm/data';
import { MUTATOR_TEXT, WEAPON_TEXT } from '../../core/worm/names';
import { cycleQualityTier, PERF } from '../look/perf';
import { getRankInfo, LOADOUT_PRIMARY_POOL, LOADOUT_UTILITY_POOL } from '../../core/worm/ranked';
import type { LeaderboardEntry, OnlineQueueMode } from '../../core/net/protocol';
import {
  ACTOR_ROUND,
  cycleActorRoundMode,
  cycleRenderLook,
  getActorRoundLabel,
  RENDER_LOOK,
} from '../look/pbr';
import type { UiLayer } from '../ui3d/layer';
import {
  BrawlQuad,
  drawBrawlEmoteIcon,
  drawBrawlIcon,
  drawGraveIcon,
  drawHeroPortrait,
  drawWeaponIcon,
  makeUiViewport,
  MUTATOR_ICON_MAP,
} from './brawlUiKit';
import type { OnlineLobbyView } from './onlineLobby3d';
import type { PlazaFocusMode } from './plaza3d';
import {
  button,
  circle,
  CREAM,
  icon,
  type Icon,
  INK,
  islandSize,
  label,
  panel,
  stamp,
  star,
  SUN,
} from './islandUi';
import { islandLogo, setIslandChapter } from './islandArt';

export type LobbySubScreen = 'hidden' | 'home' | 'brawlers' | 'events' | 'online';
export interface LobbyActions {
  onSelectStage(stageId: number): void;
  onSelectEventMode(mode: LobbyEventMode): void;
  onSelectCaptain(heroId: HeroId): void;
  onPreviewHero(heroId: HeroId): void;
  onEquipEmote(emoteId: EmoteId, slotIdx: number): void;
  onSelectGrave(graveId: GraveId): void;
  onStartRankedQueue(mode: OnlineQueueMode): void;
  onSetLoadout(primary: WeaponId, utility: WeaponId): void;
  onSetPrimaryMode(mode: OnlineQueueMode): void;
  onOpenLeaderboard(): void;
  getLeaderboard(): LeaderboardEntry[];
  onHeroEmote(emoteId?: EmoteId): void;
  onHeroRotate(dx: number): void;
  onStartCampaign(stageId: number): void;
  onStartBrawl(mutators: MutatorId[]): void;
  onOpenGallery(): void;
  onOpenOnline(): void;
  onLeaveOnline(): void;
  onToggleAudio(): boolean;
  isAudioOn(): boolean;
}

type C = CanvasRenderingContext2D;
type Action = () => void;
type Zone = { x: number; y: number; w: number; h: number; run: Action };
const pins = [
  { x: 0.255, y: 0.647, size: 0.222 },
  { x: 0.445, y: 0.374, size: 0.14 },
  { x: 0.763, y: 0.464, size: 0.148 },
];

export class WormLobby {
  mode: LobbySubScreen = 'hidden';
  inspectHeroId: HeroId = 'snowball';
  wardrobeTab: 'skins' | 'emotes' | 'graves' = 'skins';
  rolledMutators: MutatorId[] = [];
  rankModalOpen = false;
  loadoutModalOpen = false;
  mapPin: (typeof pins)[number] | null = null;
  private settings = false;
  private modeTab: 'campaign' | 'ranked' | 'brawl' = 'campaign';
  private chapter = 0;
  private initPage = true;
  private emoteSlot = 0;
  private online?: OnlineLobbyView;
  private page: BrawlQuad;
  private zones: Zone[] = [];
  private drag?: { id: number; x: number; moved: number };
  private revision = 0;
  private message = '';
  private messageT = 0;
  private sz: ReturnType<typeof islandSize>;

  constructor(
    private L: UiLayer,
    private actions: LobbyActions,
  ) {
    this.page = new BrawlQuad(L.text.scene, 36);
    this.sz = islandSize(L.w, L.h);
  }
  attachOnlineView(view: OnlineLobbyView) {
    this.online = view;
  }
  get plazaFocus(): PlazaFocusMode {
    if (this.mode === 'events' && this.modeTab !== 'campaign') return 'online';
    return this.mode === 'hidden' ? 'home' : this.mode;
  }
  layout(w: number, h: number) {
    this.sz = islandSize(w, h);
    this.revision++;
  }
  setMode(next: LobbySubScreen) {
    this.page.hide();
    this.online?.hide();
    this.mode = next;
    this.settings = this.rankModalOpen = this.loadoutModalOpen = false;
    this.wardrobeTab = 'skins';
    this.drag = undefined;
    this.message = '';
    this.initPage = true;
    this.zones = [];
    this.revision++;
  }
  prepare(save: SaveData) {
    if (this.initPage) {
      this.initPage = false;
      this.chapter = Math.floor((save.selectedStage - 1) / 3);
      if (save.eventMode === 'brawl') this.modeTab = 'brawl';
      else if (this.modeTab === 'brawl') this.modeTab = 'campaign';
      if (this.modeTab === 'brawl' && !this.rolledMutators.length) this.triggerLeverSpin();
    }
    setIslandChapter(this.chapter);
    this.mapPin =
      this.plazaFocus === 'events' ? (pins[save.selectedStage - this.chapter * 3 - 1] ?? null) : null;
  }
  triggerLeverSpin() {
    const ids = [...MUTATOR_IDS];
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    this.rolledMutators = ids.slice(0, 3);
    this.revision++;
    return this.rolledMutators;
  }
  launch(save: SaveData) {
    if (this.settings || this.rankModalOpen || this.loadoutModalOpen) return;
    if (this.modeTab === 'ranked') {
      this.setMode('online');
      this.actions.onStartRankedQueue(save.lobbyPrimaryMode === 'rotate' ? 'rotate' : 'ranked');
    } else if (this.modeTab === 'brawl') this.actions.onStartBrawl(this.rolledMutators);
    else this.actions.onStartCampaign(Math.min(save.selectedStage, save.unlockedStage));
  }
  back() {
    this.revision++;
    if (this.rankModalOpen || this.loadoutModalOpen) {
      this.rankModalOpen = this.loadoutModalOpen = false;
      return;
    }
    if (this.settings) {
      this.settings = false;
      return;
    }
    if (this.mode === 'online') this.actions.onLeaveOnline();
    this.setMode('home');
  }
  private hit(x: number, y: number, w: number, h: number, run: Action) {
    this.zones.push({ x, y, w, h, run });
  }
  private toast(msg: string) {
    this.message = msg;
    this.messageT = 2;
    this.revision++;
  }
  pointer(type: string, id: number, x: number, y: number, save: SaveData) {
    const { u, W, H } = this.sz;
    if (this.drag?.id === id) {
      if (type === 'move') {
        const dx = x - this.drag.x;
        this.drag.x = x;
        this.drag.moved += Math.abs(dx);
        this.actions.onHeroRotate((dx / u) * 0.009);
      } else if (type === 'up' || type === 'cancel') {
        if (type === 'up' && this.drag.moved < 9) this.actions.onHeroEmote();
        this.drag = undefined;
      }
      return;
    }
    if (type !== 'down' || this.mode === 'hidden') return;
    const px = x / u,
      py = y / u;
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i];
      if (px >= z.x && py >= z.y && px <= z.x + z.w && py <= z.y + z.h) {
        this.message = '';
        this.revision++;
        z.run();
        return;
      }
    }
    if (this.mode === 'online') {
      this.online?.pointerDown(x, y, save);
      return;
    }
    if (this.settings || this.rankModalOpen || this.loadoutModalOpen) return;
    if (
      (this.mode === 'home' || this.mode === 'brawlers') &&
      Math.abs(px - W * (this.mode === 'home' ? 0.38 : 0.3)) < H * 0.265 &&
      Math.abs(py - H * 0.49) < H * 0.38
    )
      this.drag = { id, x, moved: 0 };
  }

  draw(save: SaveData, dt: number, time: number) {
    if (this.mode === 'hidden') return;
    const { w, h } = this.L;
    if (this.message && (this.messageT -= dt) <= 0) this.message = '';
    if (this.mode === 'online') this.online?.draw(makeUiViewport(w, h), save, dt, time);
    const leaders = this.rankModalOpen ? this.actions.getLeaderboard().slice(0, 6) : [];
    const key = [
      !!islandLogo,
      this.mode,
      this.revision,
      this.wardrobeTab,
      this.message,
      this.modeTab,
      this.chapter,
      this.settings,
      this.rankModalOpen,
      this.loadoutModalOpen,
      this.inspectHeroId,
      save.captainId,
      save.selectedStage,
      save.unlockedStage,
      save.rankedRp,
      save.lobbyPrimaryMode,
      this.settings ? PERF.tier + RENDER_LOOK.preset.label + ACTOR_ROUND.mode + this.actions.isAudioOn() : '',
      leaders.map((r) => r.nick + r.rp).join('/'),
    ].join('|');
    this.page.update(this.L, w / 2, h / 2, w, h, key, (c) => {
      this.zones = [];
      this.sz = islandSize(w, h);
      const { u, W, H, left, top } = this.sz;
      c.scale(u, u);
      if (this.rankModalOpen || this.loadoutModalOpen || this.settings) {
        this.modal(c, save, leaders);
      } else {
        if (this.mode !== 'home') this.round(c, left + 53, top + 54, 'left', () => this.back());
        switch (this.mode) {
          case 'home':
            this.home(c, save);
            break;
          case 'brawlers':
            this.wardrobe(c, save);
            break;
          case 'events':
            this.events(c, save);
            break;
        }
      }
      if (this.message) {
        panel(c, W * 0.5 - 245, H * 0.685, 490, 76, 38, INK, 0);
        label(c, this.message, W * 0.5, H * 0.685 + 37, 34, CREAM, 446);
      }
    });
  }
  private round(c: C, x: number, y: number, k: Icon, run: Action, r = 51) {
    panel(c, x - r, y - r, 2 * r, 2 * r, r, CREAM, 7);
    icon(c, k, x, y, 1.22 * r);
    this.hit(x - r - 5, y - r - 5, 2 * r + 10, 2 * r + 14, run);
  }
  private small(c: C, x: number, y: number, w: number, str: string, run: Action, k?: Icon) {
    panel(c, x, y, w, 86, 42);
    if (k) icon(c, k, x + 49, y + 43, 54);
    label(c, str, x + w / 2 + (k ? 28 : 0), y + 42, 40, INK, w - (k ? 94 : 32));
    this.hit(x, y - 7, w, 107, run);
  }
  private play(c: C, save: SaveData) {
    const { W, H, right } = this.sz;
    button(c, W - right - 520, H - 258, 520, 199, '开炸！', true);
    this.hit(W - right - 533, H - 268, 544, 231, () => this.launch(save));
  }
  private home(c: C, save: SaveData) {
    const { left, right, top, W, H } = this.sz;
    if (islandLogo) c.drawImage(islandLogo, left - 26, top - 18, 451, 149);
    else stamp(c, '嘎嘎乱炸', left + 200, top + 71, 91, 2);
    this.round(c, W - right - 54, top + 54, 'gear', () => {
      this.settings = true;
    });
    this.small(
      c,
      left,
      H - 134,
      224,
      '换队长',
      () => {
        this.inspectHeroId = save.captainId;
        this.setMode('brawlers');
      },
      'duck',
    );
    this.small(
      c,
      left + 248,
      H - 134,
      200,
      '好友',
      () => {
        this.setMode('online');
        this.actions.onOpenOnline();
      },
      'friends',
    );
    const x = W - right - 492,
      y = H - 364;
    panel(c, x, y, 492, 82, 41);
    icon(c, 'map', x + 60, y + 41, 56);
    const mode =
      this.modeTab === 'campaign'
        ? '闯关 · 第' + save.selectedStage + '关'
        : this.modeTab === 'ranked'
          ? save.lobbyPrimaryMode === 'rotate'
            ? '轮换赛'
            : '排位赛'
          : '乱斗';
    label(c, mode, x + 249, y + 40, 43, INK, 286);
    icon(c, 'swap', x + 434, y + 41, 52);
    this.hit(x, y - 10, 492, 104, () => this.setMode('events'));
    this.play(c, save);
  }
  private tabs(
    c: C,
    x: number,
    y: number,
    w: number,
    items: string[],
    index: number,
    select: (i: number) => void,
  ) {
    panel(c, x, y, w, 88, 44);
    const sw = (w - 12) / items.length;
    items.forEach((str, i) => {
      const tx = x + 6 + i * sw;
      if (index === i) panel(c, tx, y + 6, sw, 76, 38, INK, 0);
      label(c, str, tx + sw / 2, y + 43, 40, i === index ? CREAM : INK, sw - 32);
      this.hit(tx, y - 4, sw, 101, () => select(i));
    });
  }
  private events(c: C, save: SaveData) {
    const { W, H, top, left, right } = this.sz;
    const modes = ['campaign', 'ranked', 'brawl'] as const;
    this.tabs(c, W / 2 - 284, top - 5, 568, ['闯关', '排位', '乱斗'], modes.indexOf(this.modeTab), (i) => {
      this.modeTab = modes[i];
      this.actions.onSelectEventMode(i === 2 ? 'brawl' : 'campaign');
      if (i === 2 && !this.rolledMutators.length) this.triggerLeverSpin();
    });
    if (this.modeTab === 'campaign') {
      this.map(c, save);
    } else {
      const x = W / 2;
      panel(c, x - 540, H * 0.21, 1080, H * 0.47, 65);
      if (this.modeTab === 'ranked') {
        const rot = save.lobbyPrimaryMode === 'rotate';
        this.tabs(c, x - 280, H * 0.26, 560, ['标准排位', '每日轮换'], rot ? 1 : 0, (i) =>
          this.actions.onSetPrimaryMode(i ? 'rotate' : 'ranked'),
        );
        const rank = getRankInfo(save.rankedRp);
        label(c, rot ? '每日轮换' : rank.fullLabel, x, H * 0.445, 72);
        label(
          c,
          rot ? '每天换个玩法，轻松来一局' : save.rankedRp + ' 分    ·    ' + save.rankedWins + ' 胜',
          x,
          H * 0.555,
          40,
          '#24758a',
        );
        this.small(c, left, H - 135, 218, '排行榜', () => {
          this.rankModalOpen = true;
          this.actions.onOpenLeaderboard();
        });
        this.small(c, left + 245, H - 135, 218, '换装备', () => {
          this.loadoutModalOpen = true;
        });
      } else {
        this.rolledMutators.forEach((m, i) => {
          const cx = x + (i - 1) * 339;
          drawBrawlIcon(c, MUTATOR_ICON_MAP[m], cx, H * 0.365, 163);
          label(c, MUTATOR_TEXT[m].name, cx, H * 0.505, 44);
          label(c, MUTATOR_TEXT[m].short, cx, H * 0.582, 29, '#24758a', 299);
        });
        this.small(c, left, H - 135, 252, '换一组', () => this.triggerLeverSpin(), 'swap');
      }
    }
    this.play(c, save);
  }

  private map(c: C, save: SaveData) {
    const { W, H, left, right } = this.sz;
    const coords = [
      [0.245, 0.327],
      [0.54, 0.222],
      [0.835, 0.145],
    ];
    coords.forEach(([a, b], i) => {
      const n = 1 + i + 3 * this.chapter;
      const selected = n === save.selectedStage,
        locked = n > save.unlockedStage;
      const x = W * a,
        y = H * b,
        r = selected ? (i === 1 ? 54 : 64) : 47;
      c.save();
      c.translate(x, y);
      c.rotate(Math.PI / 4);
      panel(c, 0, 0, r * 0.96, r * 0.96, 7, selected ? SUN : CREAM, 0);
      c.restore();
      circle(c, x, y, r, selected ? SUN : CREAM);
      label(c, '' + n, x, y - 1, r * 1.12);
      if (locked) {
        circle(c, x + r * 0.69, y - r * 0.69, 26, CREAM);
        icon(c, 'lock', x + r * 0.69, y - r * 0.69, 47);
      }
      const stars = save.stageStars[n] ?? 0;
      for (let j = 0; j < stars; j++) star(c, x + (j - (stars - 1) / 2) * 34, y + r * 0.9, 15);
      const pick = () => {
        if (locked) this.toast('通过第' + (n - 1) + '关后解锁');
        else this.actions.onSelectStage(n);
      };
      this.hit(x - r - 16, y - r - 12, 2 * r + 32, 2 * r + 45, pick);
      this.hit(
        W * [0.066, 0.398, 0.684][i],
        H * [0.419, 0.284, 0.23][i],
        W * [0.31, 0.24, 0.244][i],
        H * [0.343, 0.177, 0.285][i],
        pick,
      );
    });
    const pages = Math.ceil(CAMPAIGN_STAGES.length / 3);
    const change = (step: number) => {
      const stage = 1 + 3 * (this.chapter + step);
      if (stage > save.unlockedStage) {
        this.toast('通过本区首领关后解锁');
        return;
      }
      this.chapter += step;
      this.actions.onSelectStage(stage);
    };
    if (this.chapter > 0) this.round(c, left + 51, H * 0.54, 'left', () => change(-1), 43);
    if (this.chapter < pages - 1 && save.unlockedStage > 3 * (this.chapter + 1))
      this.round(c, W - right - 46, H * 0.54, 'right', () => change(1), 43);
    const st = getStageSpec(save.selectedStage);
    panel(c, left, H - 135, 520, 87, 24);
    icon(c, 'flag', left + 48, H - 92, 58);
    label(c, '第' + st.id + '关   ' + st.name.replace('BOSS·', ''), left + 295, H - 92, 42, INK, 406);
  }
  private wardrobe(c: C, save: SaveData) {
    const { W, H, top, left, right } = this.sz;
    const tabs = ['skins', 'emotes', 'graves'] as const;
    this.tabs(
      c,
      left + 130,
      top + 5,
      482,
      ['换队长', '表情', '墓碑'],
      tabs.indexOf(this.wardrobeTab),
      (i) => {
        this.wardrobeTab = tabs[i];
        if (i !== 0) this.inspectHeroId = save.captainId;
      },
    );
    const cx = W - right - 378,
      gap = 230;
    const id = this.inspectHeroId;
    panel(c, left, H - 134, 300, 86, 43);
    label(c, HERO_SPECS[id].name, left + 150, H - 92, 43, INK, 264);
    if (this.wardrobeTab === 'skins') {
      HERO_IDS.forEach((hid, i) => {
        const x = cx + ((i % 3) - 1) * gap,
          y = H * 0.323 + Math.floor(i / 3) * gap;
        const sel = hid === id,
          can = save.heroes[hid].unlocked;
        circle(c, x, y + 8, 105, INK);
        circle(c, x, y, sel ? 110 : 105, sel ? SUN : CREAM);
        if (sel) circle(c, x, y, 99, CREAM);
        c.save();
        c.beginPath();
        c.arc(x, y, 96, 0, Math.PI * 2);
        c.clip();
        drawHeroPortrait(c, hid, x, y + 12, 200);
        c.restore();
        if (!can || sel) {
          circle(c, x + 76, y + 69, 35, CREAM);
          circle(c, x + 76, y + 69, 31, sel ? SUN : CREAM);
          icon(c, can ? 'ok' : 'lock', x + 76, y + 69, 49);
        }
        this.hit(x - 106, y - 106, 212, 217, () => {
          this.inspectHeroId = hid;
          this.actions.onPreviewHero(hid);
        });
      });
      if (save.heroes[id].unlocked) {
        button(c, cx - 331, H - 245, 662, 186, save.captainId === id ? '返回大厅' : '设为队长', true);
        this.hit(cx - 347, H - 256, 694, 225, () => {
          if (id !== save.captainId) this.actions.onSelectCaptain(id);
          this.setMode('home');
        });
      } else {
        panel(c, cx - 263, H - 210, 526, 110, 55);
        icon(c, 'lock', cx - 198, H - 155, 54);
        label(c, HERO_SPECS[id].unlockHint, cx + 33, H - 156, 43, INK, 390);
      }
      return;
    }
    panel(c, cx - 380, H * 0.18, 760, H * 0.668, 62);
    if (this.wardrobeTab === 'emotes') {
      label(c, '先选位置，再换表情', cx, H * 0.248, 38);
      save.equippedEmotes.forEach((em, i) => {
        const x = cx + (i - 1.5) * 162,
          y = H * 0.382;
        circle(c, x, y, 71, i === this.emoteSlot ? SUN : '#e6eddf');
        drawBrawlEmoteIcon(c, EMOTE_SPECS[em].icon, x, y, 117);
        this.hit(x - 72, y - 72, 144, 144, () => {
          this.emoteSlot = i;
        });
      });
      EMOTE_IDS.forEach((em, i) => {
        const x = cx + ((i % 4) - 1.5) * 162,
          y = H * 0.574 + Math.floor(i / 4) * 137;
        const emote = EMOTE_SPECS[em];
        drawBrawlEmoteIcon(c, emote.icon, x, y, 116);
        if (!save.unlockedEmotes[em]) {
          circle(c, x + 42, y + 35, 24, CREAM);
          icon(c, 'lock', x + 42, y + 35, 43);
        }
        this.hit(x - 67, y - 66, 134, 132, () => {
          if (!save.unlockedEmotes[em]) return this.toast(emote.unlockHint);
          this.actions.onEquipEmote(em, this.emoteSlot);
          this.actions.onHeroEmote(em);
        });
      });
    } else {
      GRAVE_IDS.forEach((gid, i) => {
        const x = cx + ((i % 2) - 0.5) * 335,
          y = H * 0.329 + Math.floor(i / 2) * 287;
        const spec = GRAVE_SPECS[gid],
          active = save.equippedGrave === gid;
        if (active) circle(c, x, y, 108, SUN);
        drawGraveIcon(c, gid, x, y, 174);
        label(c, spec.name, x, y + 129, 35, INK, 272);
        if (!save.unlockedGraves[gid]) icon(c, 'lock', x + 95, y + 57, 52);
        this.hit(x - 125, y - 111, 250, 269, () => {
          if (!save.unlockedGraves[gid]) return this.toast(spec.unlockHint);
          this.actions.onSelectGrave(gid);
        });
      });
    }
  }

  private modal(c: C, save: SaveData, leaders: LeaderboardEntry[]) {
    const { W, H } = this.sz;
    const cx = W * 0.5,
      y = H * 0.5;
    const wide = this.loadoutModalOpen;
    const width = wide ? 1220 : 855;
    panel(c, cx - width / 2, y - 373, width, 746, 58, CREAM, 13);
    const title = wide ? '出发装备' : this.rankModalOpen ? '排行榜' : '设置';
    label(c, title, cx, y - 289, 58);
    circle(c, cx + width / 2 - 79, y - 295, 44, '#d9efe7');
    icon(c, 'close', cx + width / 2 - 79, y - 295, 54);
    this.hit(cx + width / 2 - 136, y - 351, 115, 115, () => this.back());
    if (this.settings) {
      const opts: [string, string, Action][] = [
        ['声音', this.actions.isAudioOn() ? '开启' : '关闭', () => this.actions.onToggleAudio()],
        ['画质', PERF.spec.label, () => cycleQualityTier()],
        ['画风', RENDER_LOOK.preset.label, () => cycleRenderLook()],
        ['质感', getActorRoundLabel(ACTOR_ROUND.mode), () => cycleActorRoundMode()],
        ['角色图鉴', '查看', () => this.actions.onOpenGallery()],
      ];
      opts.forEach(([name, value, run], i) => {
        const sy = y - 177 + 110 * i;
        panel(c, cx - 341, sy - 47, 682, 94, 42, '#d9efe7', 0);
        label(c, name, cx - 214, sy, 40);
        label(c, value, cx + 114, sy, 40, INK, 310);
        icon(c, 'right', cx + 277, sy, 42);
        this.hit(cx - 341, sy - 52, 682, 104, run);
      });
    } else if (wide) {
      [LOADOUT_PRIMARY_POOL, LOADOUT_UTILITY_POOL].forEach((list, row) => {
        const cy = y - 111 + row * 245;
        list.forEach((wid, i) => {
          const x = cx + (i - (list.length - 1) / 2) * 186;
          const current = row === 0 ? save.loadoutPrimary : save.loadoutUtility;
          circle(c, x, cy, 79, current === wid ? SUN : '#d9efe7');
          drawWeaponIcon(c, wid, x, cy, 130);
          label(c, WEAPON_TEXT[wid].name, x, cy + 116, 32, INK, 172);
          this.hit(x - 88, cy - 84, 176, 222, () => {
            this.actions.onSetLoadout(
              row === 0 ? wid : save.loadoutPrimary,
              row === 1 ? wid : save.loadoutUtility,
            );
          });
        });
      });
    } else {
      if (!leaders.length) label(c, '暂无排名', cx, y, 42);
      leaders.forEach((p, i) => {
        const cy = y - 183 + i * 91;
        if (i % 2 === 0) panel(c, cx - 345, cy - 42, 690, 84, 28, '#d9efe7', 0);
        label(c, String(p.rank), cx - 290, cy, 38);
        drawHeroPortrait(c, p.captainId, cx - 205, cy, 78);
        label(c, p.nick, cx + 6, cy, 34, INK, 306);
        label(c, p.rp + ' 分', cx + 240, cy, 34, INK, 152);
      });
    }
  }

  dispose() {
    this.page.dispose();
    this.online?.dispose();
  }
}
