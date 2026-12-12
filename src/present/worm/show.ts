// 总导演 WormShow：驱动确定性物理规则层 Sim、装配 2.5D 体素礁岛 ArenaView 与倒角体素角色 WormActor、
// 调度敌我双框智能跟随镜头、大厅/战斗独立光影切换、程序化街机 BGM 与嘎叫合成、防刷币结算闭环与 window.__dh 验收总线。
import * as THREE from 'three';
import { V3, R, onUpdate, scene, camera, view, GL, precompile } from '../engine/world';
import { hitstop, shake, slowmo, PAUSE, clock, damp, clamp } from '../engine/clock';
import { CAM } from '../engine/gfx';
import { addDebris, floor, debrisHooks } from '../engine/prims';
import { GRADE } from '../look/post';
import { PX, setPixel } from '../look/pixel';
import { cycleQualityTier, getQualityLabel, onQualityChange, PERF } from '../look/perf';
import { UI_LOOK } from '../look/uiLook';
import {
  ACTOR_ROUND,
  applyBiomePbrEnv,
  cycleActorRoundMode,
  cycleRenderLook,
  getActorRoundLabel,
  getRenderLookLabel,
  onRenderLookChange,
  RENDER_LOOK,
  RENDER_LOOK_IDS,
  setActorRoundMode,
  setRenderLook,
  type ActorRoundMode,
  type RenderLookId,
} from '../look/pbr';
import { UiLayer } from '../ui3d/layer';
import {
  fxImpact,
  fxWmdExplosion,
  fxBazookaRing,
  fxComicStars,
  fxSkidDust,
  fxSteam,
  fxCraterSmoke,
  fxFallingDust,
  fxFlare,
  fxSparks,
  fxRing,
  fxSmoke,
  fxGlow,
  fxHeal,
  trailSeg,
} from '../fx/fx';
import { popPix } from '../v2/pix';
import type { Platform } from '../../platform/index';
import { dh } from '../../debug/dh';

import {
  CAMPAIGN_STAGES,
  CHEST_COIN_COST,
  DAILY_AD_DOUBLE_MAX,
  DAILY_AD_SHIELD_MAX,
  HERO_IDS,
  HERO_SPECS,
  QUEST_DEFS,
  advanceCosmeticAd,
  buildSquadDeployList,
  canUpgradeHero,
  canUseAdDouble,
  canUseAdShield,
  claimNextPassTier,
  equipEmoteToSlot,
  getStageSpec,
  isPassChestClaimable,
  isQuestClaimable,
  loadSave,
  nextClaimableJourney,
  playerAtkMultiplier,
  playerDuckMaxHp,
  questTarget,
  recordDailyWin,
  rollAndApplySupplyChest,
  rollCommanderName,
  syncDailyCounters,
  unlockFriendBrawlFor30Min,
  upgradeCost,
  writeSave,
  type HeroId,
  type LobbyEventMode,
  type QuestId,
  type SaveData,
  type StageSpec,
} from '../../core/worm/campaign';
import {
  EMOTE_IDS,
  EMOTE_SPECS,
  GRAVE_SPECS,
  type EmoteId,
  type GraveId,
} from '../../core/worm/cosmetics';
import { AD } from '../../platform/ad';
import type {
  CarveEntry,
  MatchStartPayload,
  OnlineQueueMode,
  SimSnapshot,
} from '../../core/net/protocol';
import {
  DAILY_ROTATIONS,
  calcRankedDelta,
  getDailyRankedMaps,
  getDailyRotationRule,
  getRankedBotProfile,
  sanitizeLoadout,
  todayDayKey,
  type RankedSettleResult,
} from '../../core/worm/ranked';
import {
  CHARGE_MIN,
  CHARGE_RATE,
  JETPACK_DROP_WEAPONS,
  MOVE_STYLES,
  MUTATOR_IDS,
  PLAY_RULES,
  SPECIES_IDS,
  WEAPON_IDS,
  WEAPONS,
  type BiomeId,
  type MoveStyle,
  type MutatorId,
  type PlayRule,
  type SpeciesId,
  type WeaponId,
} from '../../core/worm/data';
import {
  MAP_IDS,
  getMapDims,
  getMapSpec,
  isMapId,
  type MapId,
} from '../../core/worm/maps';
import {
  BARK_QUOTES,
  BIOME_NAME,
  CALLOUTS,
  MOVE_TEXT,
  MUTATOR_TEXT,
  RULE_TEXT,
  SPECIES_TEXT,
  TEAM_NAMES,
  TITLE,
  WEAPON_TEXT,
} from '../../core/worm/names';
import {
  Sim,
  emptyIntent,
  type Mode,
  type SimOpts,
  type WormEv,
  type TurnIntent,
  type Proj,
  type ProjKind,
} from '../../core/worm/sim';
import { NetClient, detectInitialRoomCode } from '../../platform/net';

import { buildFireMesh, buildProjMesh } from './weapons3d';
import { buildArenaView, type ArenaView } from './arenaView';
import { WormActor, AimGuide, type SlingPullVisual } from './wormActor';
import { WormHud } from './hud';
import {
  BS_GREEN_BOT,
  BS_GREEN_LIP,
  BS_GREEN_TOP,
  BS_NAVY_BOT,
  BS_NAVY_LIP,
  BS_NAVY_TOP,
  BrawlQuad,
  drawBrawlEmoteIcon,
  drawBrawlProgressBar,
  drawBrawlText,
  drawSkewPanel,
  getBrawlCanvasCreatedCount,
  initBrawlUiAssets,
  makeUiViewport,
  warmAllHeroPortraits,
} from './brawlUiKit';
import { WormLobby, type LobbySubScreen } from './lobby3d';
import { OnlineLobbyView } from './onlineLobby3d';
import { PLAZA_Y, PlazaStage } from './plaza3d';
import { WormGallery } from './gallery3d';
import { WormResult, type ResultRewardView } from './result';
import { TUNE, syncSim } from './tune';
import { installWormTune, refreshWormTune } from './tunePanel';
import { WormInput } from './input';
import { WormSfx } from './sfx';

const BIOME_CHIPS: Record<BiomeId, [number, number, number]> = {
  meadow: [0x58ba48, 0x9c6d43, 0x4b535e],
  rust: [0x8c99a6, 0xa84c32, 0x3b434d],
  magma: [0x3b3342, 0x703942, 0xc84626],
  glacier: [0xdcf4ff, 0x70b8e6, 0x355c82],
  desert: [0xeec078, 0xc97b42, 0x6e4328],
  sakura: [0xf7adc4, 0x80ba64, 0x5d576e],
};

interface ProjVisual {
  root: THREE.Group;
  kind: ProjKind;
  prev: THREE.Vector3;
  smokeT: number;
}

function disposeProjGroup(g: THREE.Group): void {
  g.removeFromParent();
  g.traverse(obj => {
    const m = obj as THREE.Mesh;
    if (m.isMesh && m.geometry && !m.geometry.userData?.shared) {
      m.geometry.dispose();
    }
  });
}

const WIND_MOTE_COUNT = 36;

class WindMotes {
  mesh: THREE.InstancedMesh;
  private mat: THREE.MeshBasicMaterial;
  private geo: THREE.BufferGeometry;
  private px = new Float32Array(WIND_MOTE_COUNT);
  private py = new Float32Array(WIND_MOTE_COUNT);
  private pz = new Float32Array(WIND_MOTE_COUNT);
  private phase = new Float32Array(WIND_MOTE_COUNT);
  private _m4 = new THREE.Matrix4();
  private _pos = new THREE.Vector3();
  private _quat = new THREE.Quaternion();
  private _euler = new THREE.Euler();
  private _scl = new THREE.Vector3();

  constructor(s = 0.06) {
    this.geo = new THREE.BoxGeometry(s, s * 0.6, s * 0.6);
    this.mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.42,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, WIND_MOTE_COUNT);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 11;
    for (let i = 0; i < WIND_MOTE_COUNT; i++) {
      this.px[i] = (Math.random() - 0.5) * 44;
      this.py[i] = Math.random() * 24 + 2;
      this.pz[i] = (Math.random() - 0.35) * 5.2;
      this.phase[i] = Math.random() * Math.PI * 2;
    }
    scene.add(this.mesh);
  }

  sync(wind: number, biome: BiomeId, camX: number, camY: number, dt: number, time: number): void {
    const stepDt = Math.min(0.05, Math.max(0, dt));
    let vyBias = -0.42;
    let swayAmp = 0.55;
    let stretchMul = 2.3;
    if (biome === 'magma') {
      this.mat.color.setHex(0xff8a42);
      this.mat.opacity = 0.78;
      vyBias = 0.62; // 火山火星缓缓升腾
    } else if (biome === 'rust') {
      this.mat.color.setHex(0xf5dec2);
      this.mat.opacity = 0.58;
    } else if (biome === 'glacier') {
      this.mat.color.setHex(0xf2fbff);
      this.mat.opacity = 0.84;
      vyBias = -0.92; // 极光飞雪轻盈飘落
      swayAmp = 0.72;
      stretchMul = 0.75;
    } else if (biome === 'desert') {
      this.mat.color.setHex(0xffd996);
      this.mat.opacity = 0.62;
      vyBias = -0.22;
      stretchMul = 3.1; // 沙尘迎风拉丝
    } else if (biome === 'sakura') {
      this.mat.color.setHex(0xffb6d2);
      this.mat.opacity = 0.86;
      vyBias = -0.68; // 落樱花瓣摇曳飘零
      swayAmp = 0.95;
      stretchMul = 1.15;
    } else {
      this.mat.color.setHex(0xfffbe6);
      this.mat.opacity = 0.68;
    }

    const spanX = 26;
    const spanY = 15;
    const vx = wind * 13.5 + (Math.abs(wind) < 0.04 ? Math.sin(time * 0.7) * 0.45 : 0);
    const stretch = 1 + Math.abs(wind) * stretchMul;

    for (let i = 0; i < WIND_MOTE_COUNT; i++) {
      const ph = this.phase[i];
      this.px[i] += vx * (0.75 + (i % 4) * 0.14) * stepDt;
      this.py[i] += (vyBias + Math.sin(time * 1.9 + ph) * swayAmp) * stepDt;

      while (this.px[i] - camX > spanX) this.px[i] -= spanX * 2;
      while (this.px[i] - camX < -spanX) this.px[i] += spanX * 2;
      while (this.py[i] - camY > spanY) this.py[i] -= spanY * 2;
      while (this.py[i] - camY < -spanY) this.py[i] += spanY * 2;

      this._pos.set(this.px[i], this.py[i], this.pz[i]);
      this._euler.set(time * 1.4 + ph, time * 1.1, Math.atan2(vyBias * 0.3, vx || 1) * 0.25);
      this._quat.setFromEuler(this._euler);
      const s = (biome === 'sakura' || biome === 'glacier' ? 0.92 : 0.75) + (i % 3) * 0.24;
      this._scl.set(s * stretch, s * (biome === 'sakura' ? 0.55 : 1), s);
      this._m4.compose(this._pos, this._quat, this._scl);
      this.mesh.setMatrixAt(i, this._m4);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.geo.dispose();
    this.mat.dispose();
  }
}

export class WormShow {
  L = new UiLayer();
  inp = new WormInput();
  sfx = new WormSfx();
  lobby: WormLobby;
  net: NetClient;
  onlineView: OnlineLobbyView;
  plaza: PlazaStage;
  gallery: WormGallery;
  hud: WormHud;
  result: WormResult;
  save: SaveData = loadSave();
  appScreen: 'lobby' | 'slot' | 'gallery' | 'play' = 'lobby';

  sim!: Sim;
  arenaView!: ArenaView;
  aimGuide!: AimGuide;
  windMotes!: WindMotes;
  actors = new Map<number, WormActor>();
  private projViews = new Map<number, ProjVisual>();
  private fireViews = new Map<number, THREE.Mesh>();
  private craterSmokes: Array<{ x: number; y: number; r: number; life: number; acc: number }> = [];
  private introCamT = 0;
  private camZoomPunch = 0;
  private highlightZoomT = 0;
  private highlightX = 0;
  private highlightY = 9;

  private seed = 101;
  private humanMode: 'ai' | 'hotseat' = 'ai';
  private botOn = false;
  private overviewOn = false;
  private lastTerrainVer = -1;
  private activeBrawlMutators: MutatorId[] = [];
  private lastReward: ResultRewardView | undefined;
  private onlineMatch: {
    info: MatchStartPayload;
    peerOnline: boolean;
    aiTakeover: boolean;
    rematchVotes: [boolean, boolean];
    lastIntentSendMs: number;
    lastAimTouchMs: number;
    lastContinuousSent: {
      moveX: number;
      aimY: number;
      charging: boolean;
      chargeLevel: number;
    };
  } | null = null;

  // 局内暂存任务统计（仅在对局真正结算完成时写入存档，防止中途退出无限刷币/刷任务！）
  private matchShotsFired = 0;
  private matchDamageDealt = 0;
  private matchGeeseDrowned = 0;

  private labSpecies: SpeciesId = 'duck';
  private labMove: MoveStyle = 'walk';
  private labRule: PlayRule = 'classic';

  // 智能镜头状态与拖拽巡看状态
  private camX = 0;
  private camY = 9;
  private camZ = TUNE.camZ;
  private kickVel = V3();
  private panActive = false;
  private panX = 0;
  private panY = 9;
  private panPointerId: number | null = null;
  private panStartX = 0;
  private panStartY = 0;
  private panLastX = 0;
  private panLastY = 0;
  private panMoved = 0;
  private rightMouseDown = false;
  private customCamZ = 0;
  private beaconFocusT = 0;
  private boomHoldT = 0;
  private boomHoldX = 0;
  private boomHoldY = 8;
  /** 本回合爆炸/落海/击飞等关键动作发生后的镜头锚点：撤离/结算期内未切回合前持续停驻看结果，绝不瞬间切回发射者！ */
  private actionFocusX: number | null = null;
  private actionFocusY = 8;

  // 愤怒的小鸟式全屏拉弓手势与点地移动缓存
  private slingPointerId: number | null = null;
  private slingStartX = 0;
  private slingStartY = 0;
  private slingLastX = 0;
  private slingLastY = 0;
  private slingPullX = 0;
  private slingPullY = 0;
  private slingFine = false;
  private slingCamLockX = 0;
  private slingCamLockY = 8;
  private slingCamLocked = false;
  private slingDragging = false;
  private slingCancel = false;
  private slingAimCur: { facing: 1 | -1; aim: number; power: number } = {
    facing: 1,
    aim: 0.4,
    power: 0.5,
  };
  private pendingSlingFire: { facing: 1 | -1; aim: number; power: number } | null = null;
  private pendingTapMoveX: number | null = null;
  private pendingToggleLeap = false;
  private pendingCardSlot: number | null = null;
  private pendingEndTurn = false;
  private pendingActivateGadget = false;
  private retreatGoalX: number | null = null;

  private chargeHoldPower = 0;
  private oscChargeActive = false;
  private oscChargeVal = CHARGE_MIN;
  private pendingCancelCharge = false;
  private pendingDirectAim: { facing?: 1 | -1; aim: number } | null = null;
  private lastWormPower = new Map<number, number>();
  private lastTeamPower: [number, number] = [0, 0];
  private pendingTargetX: number | null = null;
  private pendingTargetY: number | null = null;
  private turnLocateT = 0;
  private lastCountdownSec = -1;
  private endT = -1;
  private shadersWarmed = false;

  private qBanner!: BrawlQuad;
  private qAdOverlay!: BrawlQuad;
  private emoteMuted = false;
  private pveAimUnlocked = false;
  private pveDropUsed = false;
  private pveReviveUsed = false;
  private lastPvpLostTrophies = 0;
  private lastPvpLostStreak = 0;
  private lastPvpLostRp = 0;
  private lastRankedSettle: RankedSettleResult | null = null;
  private localMatchQueueMode: OnlineQueueMode | null = null;
  private banner = {
    text: '',
    sub: '',
    t: 0,
    life: 0,
    col: '#fff5dc',
    small: false,
  };

  constructor(private platform: Platform, getPerfText?: () => string) {
    initBrawlUiAssets(this.platform);
    this.qBanner = new BrawlQuad(this.L.text.scene, 29);
    this.qAdOverlay = new BrawlQuad(this.L.text.scene, 42);
    this.plaza = new PlazaStage();
    this.net = new NetClient(() => this.save, {
      onRoomError: msg => {
        this.onlineView?.showToast(msg, 2.8);
        this.sfx.uiTap(0.72, 0.38);
      },
      onMatchStart: (match, snap) => {
        this.startOnlineMatch(match, [], snap, false);
      },
      onMatchSync: (match, carveLog, snap) => {
        this.startOnlineMatch(match, carveLog, snap, true);
      },
      onStateTick: (_tick, snap, events) => {
        this.onOnlineStateTick(snap, events);
      },
      onEmote: (team, emoteId, wormId) => {
        if (team !== this.myTeam() && this.emoteMuted) return;
        this.playBattleEmote(wormId, emoteId);
      },
      onPeerStatus: (team, online, aiTakeover) => {
        if (!this.onlineMatch || team === this.onlineMatch.info.myTeam) return;
        this.onlineMatch.peerOnline = online;
        this.onlineMatch.aiTakeover = aiTakeover;
        if (online) {
          this.say('对手已重返战场', '', 1.6, '#7ef59a', true);
        } else if (aiTakeover) {
          this.say('对手暂离 · 智能代打接管', '重连后立即归还指挥权', 2.0, '#ffd86b', true);
        } else {
          this.say('对手网络波动重连中…', '', 1.6, '#ffb86b', true);
        }
      },
      onRematchState: votes => {
        if (!this.onlineMatch) return;
        this.onlineMatch.rematchVotes = votes;
        if (this.lastReward) {
          this.lastReward.rematchVoted = votes[this.onlineMatch.info.myTeam];
        }
      },
      onMatchOver: (winner, reason, rankedSettle) => {
        if (rankedSettle) {
          this.lastRankedSettle = rankedSettle;
          this.save.rankedRp = rankedSettle.rpAfter;
          this.save.rankedPeakRp = Math.max(this.save.rankedPeakRp ?? 0, rankedSettle.rpAfter);
          this.save.rankedStreak = rankedSettle.streakAfter;
          this.save.rankedMaxStreak = Math.max(this.save.rankedMaxStreak ?? 0, rankedSettle.streakAfter);
          this.save.rankedGames = (this.save.rankedGames ?? 0) + 1;
          if (rankedSettle.rpDelta > 0) this.save.rankedWins = (this.save.rankedWins ?? 0) + 1;
          if (rankedSettle.shieldConsumedTier) {
            this.save.rankedShieldUsed = {
              ...(this.save.rankedShieldUsed ?? {}),
              [rankedSettle.shieldConsumedTier]: true,
            };
          }
          writeSave(this.save);
        }
        if (!this.onlineMatch || !this.sim) return;
        if (this.sim.phase !== 'over') {
          this.sim.winner = winner;
          this.sim.phase = 'over';
        }
        if (reason === 'surrender' && winner === this.onlineMatch.info.myTeam) {
          this.say('对手认输退场 · 大获全胜!', '', 2.2, '#7ef59a');
        }
      },
      onRankedProfile: (rp) => {
        this.save.rankedRp = rp.rp;
        this.save.rankedPeakRp = Math.max(this.save.rankedPeakRp ?? 0, rp.peakRp);
        this.save.rankedWins = Math.max(this.save.rankedWins ?? 0, rp.wins);
        this.save.rankedGames = Math.max(this.save.rankedGames ?? 0, rp.games);
        this.save.rankedStreak = rp.streak;
        this.save.rankedMaxStreak = Math.max(this.save.rankedMaxStreak ?? 0, rp.maxStreak);
        this.save.rankedShieldUsed = { ...(this.save.rankedShieldUsed ?? {}), ...rp.shieldUsedTiers };
        writeSave(this.save);
      },
      onExternalJoinCode: code => {
        this.onlineMatch = null;
        this.openLobby(false, 'online');
        this.onlineView.codeInput = code;
        this.net.ensureConnected();
        this.net.joinRoom(code);
      },
    });
    this.onlineView = new OnlineLobbyView(this.L, this.net, {
      onTapSfx: (pitch = 1.16) => this.sfx.uiTap(pitch, 0.38),
      onCycleCaptain: dir => {
        const unlocked = HERO_IDS.filter(h => this.save.heroes[h]?.unlocked);
        if (unlocked.length <= 1) return;
        const cur = Math.max(0, unlocked.indexOf(this.save.captainId));
        const next = unlocked[(cur + dir + unlocked.length) % unlocked.length];
        this.save.captainId = next;
        writeSave(this.save);
        this.plaza.syncRoster(this.save, next);
        this.plaza.triggerHeroEmote();
        this.sfx.lobbyHeroEmote(HERO_SPECS[next].bird);
      },
      onRollNewNick: () => {
        this.save.playerName = rollCommanderName();
        writeSave(this.save);
      },
      onUnlockFriendBrawlAd: targetRule => {
        AD.showRewarded(
          'friend_brawl',
          '解锁 30 分钟好友房整活规则包',
          '包含三词条乱斗与双盲齐射，整间房好友共享畅玩',
        ).then(res => {
          if (!res.completed) return;
          unlockFriendBrawlFor30Min(this.save);
          writeSave(this.save);
          this.sfx.uiReward(true);
          this.net.updateRoom({ config: { rule: targetRule } });
          this.onlineView?.showToast('已解锁 30 分钟整活规则包!', 2.6);
        });
      },
    });
    this.lobby = new WormLobby(this.L, {
      onSelectStage: stageId => {
        this.save.selectedStage = stageId;
        writeSave(this.save);
        this.sfx.uiTap(1.18, 0.35);
      },
      onSelectEventMode: (evMode: LobbyEventMode) => {
        this.save.eventMode = evMode;
        writeSave(this.save);
        this.sfx.uiTap(1.22, 0.38);
      },
      onSelectBossStage: stageId => {
        this.save.selectedBossStage = stageId;
        writeSave(this.save);
        this.sfx.uiTap(1.16, 0.36);
      },
      onSelectCaptain: (heroId: HeroId) => {
        if (this.save.heroes[heroId]?.unlocked) {
          this.save.captainId = heroId;
          writeSave(this.save);
          this.plaza.syncRoster(this.save, heroId);
          this.plaza.triggerHeroEmote();
          this.sfx.lobbyHeroEmote(HERO_SPECS[heroId].bird);
          this.net.syncProfile();
        } else {
          this.sfx.uiTap(0.75, 0.3);
        }
      },
      onPreviewHero: (heroId: HeroId) => {
        this.plaza.syncRoster(this.save, heroId);
        this.plaza.triggerHeroEmote();
        this.sfx.lobbyHeroEmote(HERO_SPECS[heroId].bird);
      },
      onUpgradeOrUnlockHero: (heroId: HeroId) => {
        return this.tryUpgradeOrUnlockHero(heroId);
      },
      onUnlockCosmeticAd: (kind, id) => {
        const label =
          kind === 'emote'
            ? `嘲讽表情【${EMOTE_SPECS[id as EmoteId].name}】`
            : kind === 'grave'
              ? `阵亡墓碑【${GRAVE_SPECS[id as GraveId].name}】`
              : `鸭鹅外观【${HERO_SPECS[id as HeroId].name}】`;
        AD.showRewarded('cosmetic_unlock', `广告直领进度：${label}`, '累计看够次数永久免费解锁').then(res => {
          if (!res.completed) return;
          const step = advanceCosmeticAd(this.save, kind, id);
          writeSave(this.save);
          this.plaza.syncRoster(this.save);
          this.plaza.syncGravePreview(this.save.equippedGrave);
          this.sfx.uiReward(step.unlockedNow);
          if (step.unlockedNow) {
            this.say(`永久解锁 ${label}!`, '纯外观已入库个性装扮厅', 2.2, '#7ef59a');
          } else {
            this.say(`解锁进度 ${step.prog}/${step.need}`, `再看 ${step.need - step.prog} 次即永久领取`, 1.8, '#ffe978', true);
          }
        });
      },
      onEquipEmote: (emoteId, slotIdx) => {
        if (equipEmoteToSlot(this.save, emoteId, slotIdx)) {
          writeSave(this.save);
          this.sfx.uiTap(1.24, 0.42);
        }
      },
      onSelectGrave: graveId => {
        if (this.save.unlockedGraves[graveId]) {
          this.save.equippedGrave = graveId;
          writeSave(this.save);
          this.plaza.syncGravePreview(graveId);
          this.sfx.uiTap(1.22, 0.42);
        }
      },
      onPreviewGrave: graveId => {
        this.plaza.syncGravePreview(graveId);
        this.sfx.uiTap(1.12, 0.35);
      },
      onUnlockGraveCoin: graveId => {
        const cost = GRAVE_SPECS[graveId].coinCost;
        if (cost > 0 && this.save.coins >= cost && !this.save.unlockedGraves[graveId]) {
          this.save.coins -= cost;
          this.save.unlockedGraves[graveId] = true;
          this.save.equippedGrave = graveId;
          writeSave(this.save);
          this.plaza.syncGravePreview(graveId);
          this.sfx.uiReward(true);
        }
      },
      onUnlockEmoteCoin: emoteId => {
        const cost = EMOTE_SPECS[emoteId].coinCost;
        if (cost > 0 && this.save.coins >= cost && !this.save.unlockedEmotes[emoteId]) {
          this.save.coins -= cost;
          this.save.unlockedEmotes[emoteId] = true;
          writeSave(this.save);
          this.sfx.uiReward(true);
        }
      },
      onTrialEmoteAd: () => {
        const locked = EMOTE_IDS.filter(e => !this.save.unlockedEmotes[e]);
        const pick: EmoteId = locked.length > 0 ? locked[Math.floor(Math.random() * locked.length)] : 'dizzy';
        const spec = EMOTE_SPECS[pick];
        AD.showRewarded('trial_emote', `免费试嘲：【${spec.name}】`, '本局快捷轮盘第 4 格立即生效，尽情嘲讽对手！').then(
          res => {
            if (!res.completed) return;
            this.save.trialEmoteId = pick;
            writeSave(this.save);
            this.plaza.triggerHeroEmote(pick);
            this.sfx.emote(pick);
            this.say(`本局已激活免费试嘲【${spec.name}】!`, '快开一局 1v1 秀给对手看!', 2.2, '#7ef59a');
          },
        );
      },
      onDailyAdChest: () => {
        syncDailyCounters(this.save);
        if (this.save.dailyAdChestUsed) {
          this.say('今日广告加赠星徽箱已领取', '明天再来或赢取每日 3 胜免费领!', 1.8, '#ffe978', true);
          return;
        }
        AD.showRewarded('daily_chest', '免费领取每日星徽箱 ×1', 'Supercell 4 击升阶，最高传奇外观/嘲讽！').then(res => {
          if (!res.completed) return;
          this.save.dailyAdChestUsed = true;
          this.save.chests += 1;
          writeSave(this.save);
          this.sfx.uiReward(true);
          if (this.tryBeginSupplyChest()) {
            this.lobby.setMode('chest');
          }
        });
      },
      onQuickMatch: () => {
        this.sfx.equip(1.36);
        this.net.ensureConnected();
        this.net.joinQuickQueue(this.save.lobbyPrimaryMode === 'rotate' ? 'rotate' : 'ranked');
      },
      onStartRankedQueue: (mode: OnlineQueueMode) => {
        this.save.lobbyPrimaryMode = mode;
        writeSave(this.save);
        this.sfx.equip(1.36);
        this.onlineView.setQueueMode(mode);
        this.net.ensureConnected();
        this.net.joinQuickQueue(mode);
      },
      onSetLoadout: (primary, utility) => {
        const [cleanP, cleanU] = sanitizeLoadout(primary, utility);
        this.save.loadoutPrimary = cleanP;
        this.save.loadoutUtility = cleanU;
        writeSave(this.save);
        this.sfx.equip(1.26);
        this.net.syncProfile();
      },
      onSetPrimaryMode: (mode: OnlineQueueMode) => {
        this.save.lobbyPrimaryMode = mode;
        writeSave(this.save);
        this.onlineView.setQueueMode(mode);
        this.sfx.uiTap(1.22, 0.38);
      },
      onOpenLeaderboard: () => {
        this.sfx.uiTap(1.18, 0.38);
        this.net.ensureConnected();
        this.net.requestLeaderboard();
      },
      getLeaderboard: () => this.net.leaderboard,
      onOpenFriendRoom: () => {
        this.sfx.equip(1.28);
        this.net.ensureConnected();
      },
      onClaimJourney: () => {
        return this.tryClaimJourneyNode();
      },
      onClaimQuest: (qid: QuestId) => {
        return this.tryClaimQuest(qid);
      },
      onClaimPassChest: () => {
        return this.tryClaimPassChest();
      },
      onBeginChestSession: () => {
        return this.tryBeginSupplyChest();
      },
      onTapChest: () => {
        const state = this.plaza.tapChest();
        if (state === 'opened') {
          this.sfx.starrTap(4, true);
          this.plaza.syncRoster(this.save);
          this.plaza.syncGravePreview(this.save.equippedGrave);
        } else if (state === 'upgraded' || state === 'tapped') {
          this.sfx.starrTap(Math.max(0, this.plaza.chestTapCount - 1), state === 'upgraded');
        }
      },
      onHeroEmote: emoteId => {
        const em = emoteId ?? 'laugh';
        this.plaza.triggerHeroEmote(em);
        if (emoteId) {
          this.sfx.emote(emoteId);
        } else {
          const hid = this.lobby.mode === 'brawlers' ? this.lobby.inspectHeroId : this.save.captainId;
          this.sfx.lobbyHeroEmote(HERO_SPECS[hid].bird);
        }
      },
      onHeroRotate: (dYaw: number) => {
        this.plaza.heroYaw += dYaw;
      },
      onStartBattle: () => {
        this.sfx.equip(1.34);
        this.launchSelectedLobbyBattle();
      },
      onStartCampaign: stageId => {
        this.sfx.equip(1.32);
        this.startCampaignStage(stageId);
      },
      onOpenGallery: () => {
        this.sfx.equip(1.24);
        this.openGallery();
      },
      onOpenOnline: () => {
        this.sfx.equip(1.3);
        this.net.ensureConnected();
      },
      onLeaveOnline: () => {
        if (this.net.queueStatus === 'searching') {
          this.net.leaveQuickQueue();
        }
      },
      onPullSlot: () => {
        this.sfx.equip(1.42);
      },
      onSlotReelLock: reelIdx => {
        this.sfx.slotTick(reelIdx);
      },
      onFlyCoinTick: idx => {
        this.sfx.coinTick(idx);
      },
      onToggleAudio: () => {
        const on = this.sfx.toggleAllAudio();
        if (on) this.sfx.uiTap(1.2, 0.42);
        return on;
      },
      isAudioOn: () => this.sfx.sfxEnabled || this.sfx.musicEnabled,
      onStartBrawl: muts => {
        this.sfx.equip(1.35);
        this.startChaosBrawl(muts);
      },
    });
    this.lobby.attachOnlineView(this.onlineView);

    this.hud = new WormHud(this.L, {
      onSelectWeapon: w => {
        this.inp.triggerSelectWeapon(w);
        this.hud.toggleCrate(false);
        this.sfx.equip(1.2);
      },
      onActivateGadget: () => {
        this.pendingActivateGadget = true;
        this.sfx.equip(1.45);
      },
      onCycleOption: () => {
        this.inp.triggerCycleOption();
      },
      onToggleOverview: () => {
        this.setOverview(!this.overviewOn);
      },
      onCycleLook: () => {
        const p = cycleRenderLook();
        this.sfx.uiTap(1.08, 0.4);
        this.say(`画风：${p.label}`, p.desc, 1.8, '#ffe978', true);
      },
      onSendEmote: emoteId => {
        if (!this.sim || this.sim.phase === 'over') return;
        const myT = this.myTeam();
        const act = this.sim.activeWorm;
        const speaker =
          act && act.team === myT && act.alive
            ? act
            : this.sim.worms.find(w => w.team === myT && w.alive);
        if (!speaker) return;
        if (this.onlineMatch) {
          this.net.sendEmote(emoteId, speaker.id);
        } else {
          this.playBattleEmote(speaker.id, emoteId);
        }
      },
      onToggleMuteEmote: () => {
        this.emoteMuted = !this.emoteMuted;
        this.sfx.uiTap(this.emoteMuted ? 0.8 : 1.2, 0.38);
        this.say(this.emoteMuted ? '已屏蔽对手表情' : '已开启对手表情', '', 1.4, '#b8e8ff', true);
      },
      onRequestPveAimAd: () => {
        if (this.onlineMatch || this.pveAimUnlocked) return;
        AD.showRewarded(
          'pve_aim',
          '本局开启【风偏全弹道精准瞄准仪】',
          '实时显示风偏与弧面反弹 42 球精准落点，仅限单人闯关',
        ).then(res => {
          if (!res.completed) return;
          this.pveAimUnlocked = true;
          this.sfx.uiReward(true);
          this.say('风偏精准瞄准仪已激活!', '本局全程显示真实风偏弹道落点', 2.0, '#7ef59a');
        });
      },
      onRequestPveAirdropAd: () => {
        if (this.onlineMatch || this.pveDropUsed || !this.sim) return;
        AD.showRewarded(
          'pve_airdrop',
          '呼叫 PVE 紧急空投支援',
          '立即空投 1 个急救箱 + 1 发强力重武器（圣光蛋/空袭/香蕉弹）',
        ).then(res => {
          if (!res.completed || !this.sim) return;
          if (this.sim.spawnEmergencyAirdrop(0)) {
            this.pveDropUsed = true;
            this.sfx.uiReward(true);
            this.say('紧急空投已送达!', '急救箱与重武器正从高空飘落!', 2.0, '#ffe978');
          }
        });
      },
      onTogglePause: () => {
        this.setPaused(!this.hud.paused);
      },
      onResumeBattle: () => {
        this.setPaused(false);
      },
      onRestartBattle: () => {
        if (this.onlineMatch) return;
        this.setPaused(false);
        this.sfx.equip(1.25);
        if (this.sim?.stage) {
          this.startCampaignStage(this.sim.stage.id);
        } else if (this.activeBrawlMutators.length > 0) {
          this.startChaosBrawl(this.activeBrawlMutators);
        } else {
          this.start(this.seed);
        }
      },
      onReturnLobby: () => {
        this.setPaused(false);
        this.sfx.uiTap(0.96, 0.42);
        if (this.onlineMatch) {
          this.net.surrenderMatch();
          this.net.leaveRoom();
          this.onlineMatch = null;
          this.openLobby(false, 'online');
          return;
        }
        this.openLobby();
      },
      onToggleMusic: () => {
        this.sfx.setMusicEnabled(!this.sfx.musicEnabled);
        this.sfx.uiTap(1.15, 0.4);
      },
      onToggleSfx: () => {
        const next = !this.sfx.sfxEnabled;
        this.sfx.setSfxEnabled(next);
        if (next) this.sfx.uiTap(1.15, 0.4);
      },
      isMusicOn: () => this.sfx.musicEnabled,
      isSfxOn: () => this.sfx.sfxEnabled,
      onOpenSlot: () => {
        if (this.onlineMatch) return;
        this.sfx.crateToggle(true);
        this.openSlotMachine();
      },
      onJump: () => {
        this.inp.triggerJump();
      },
      onBackflip: () => {
        this.inp.triggerBackflip();
      },
      onCycleSpecies: () => {
        this.cycleSpecies();
      },
      onCycleMove: () => {
        this.cycleMoveStyle();
      },
      onCycleRule: () => {
        this.cyclePlayRule();
      },
      onToggleLeap: () => {
        this.pendingToggleLeap = true;
        this.sfx.equip(1.3);
      },
      onPickCard: idx => {
        this.pendingCardSlot = idx;
        this.sfx.equip(1.25);
      },
      onEndTurn: () => {
        this.pendingEndTurn = true;
        this.sfx.uiTap(0.95, 0.4);
      },
      onSetAim: (aimRad, facing) => {
        const clamped = clamp(aimRad, -1.22, 1.48);
        this.pendingDirectAim = { aim: clamped, facing };
        if (this.onlineMatch) this.onlineMatch.lastAimTouchMs = performance.now();
        const w = this.sim?.activeWorm;
        if (w && w.alive && this.isHumanTurn() && this.sim.phase === 'turn') {
          w.aim = clamped;
          if (facing !== undefined) w.facing = facing;
        }
        this.panActive = false;
      },
      onStepAimDeg: deltaDeg => {
        const w = this.sim?.activeWorm;
        if (w && w.alive && this.isHumanTurn() && this.sim.phase === 'turn') {
          const next = clamp(w.aim + (deltaDeg * Math.PI) / 180, -1.22, 1.48);
          w.aim = next;
          this.pendingDirectAim = { aim: next };
          if (this.onlineMatch) this.onlineMatch.lastAimTouchMs = performance.now();
          this.panActive = false;
          this.sfx.uiTap(deltaDeg > 0 ? 1.28 : 1.12, 0.22);
        }
      },
      onChargeCancelHover: hoveringCancel => {
        this.sfx.uiTap(hoveringCancel ? 0.78 : 1.16, 0.24);
        if (hoveringCancel) this.platform.vibrate('light');
      },
      onFocusWorldPos: (wx, wy) => {
        if (!this.sim) return;
        const hw = this.sim.terrain.halfW;
        const wh = this.sim.terrain.worldH;
        this.overviewOn = false;
        this.hud.overviewOn = false;
        this.boomHoldT = 0;
        this.panActive = true;
        this.panX = clamp(wx, -hw - 1.5, hw + 1.5);
        this.panY = clamp(wy, this.sim.waterY + 1.4, wh);
        this.sfx.uiTap(1.18, 0.2);
      },
      onRecenterActive: () => {
        this.panActive = false;
        this.overviewOn = false;
        this.hud.overviewOn = false;
        this.boomHoldT = 0;
        this.actionFocusX = null;
        this.customCamZ = 0;
        this.turnLocateT = Math.max(this.turnLocateT, 2.4);
        this.sfx.uiTap(1.26, 0.26);
      },
    });
    this.result = new WormResult(this.L);
    this.gallery = new WormGallery(this.L, () => {
      this.sfx.uiTap(0.96, 0.35);
      this.openLobby();
    });
    onRenderLookChange((_id, preset) => {
      this.applyLookGrade();
      this.plaza?.applyRenderLook(preset);
      this.gallery?.applyRenderLook(preset);
      if (this.arenaView && this.sim) {
        this.arenaView.refreshLook(this.sim);
      }
      refreshWormTune();
    });
    this.windMotes = new WindMotes();

    floor.at = (x: number, z: number) => {
      if (!this.sim) return 0;
      return Math.abs(z) < 1.1 ? Math.max(this.sim.waterY, this.sim.terrain.surfaceY(x)) : this.sim.waterY;
    };
    debrisHooks.bounce = (v: number) => {
      if (v > 0.35 && Math.random() < 0.25) this.sfx.uiTap(1.7 + Math.random() * 0.4, 0.12 * v);
    };

    platform.onPointer(ev => {
      this.sfx.unlock();
      this.onPointer(
        ev.type,
        (ev as { id?: number }).id ?? 0,
        ev.x,
        ev.y,
        (ev as { raw?: PointerEvent }).raw,
      );
      return true;
    });
    platform.onResize(() => this.layout());

    if (typeof window !== 'undefined') {
      const unlockOnce = () => this.sfx.unlock();
      window.addEventListener(
        'pointerdown',
        e => {
          unlockOnce();
          this.rightMouseDown = e.button === 2 || e.button === 1;
        },
        { capture: true, passive: true },
      );
      window.addEventListener(
        'pointerup',
        () => {
          this.rightMouseDown = false;
        },
        { capture: true, passive: true },
      );
      window.addEventListener('contextmenu', e => e.preventDefault());
      const domCanvas = this.platform.canvas as HTMLElement | null;
      if (domCanvas && typeof domCanvas.addEventListener === 'function') {
        domCanvas.addEventListener(
          'touchmove',
          e => {
            if (e.cancelable) e.preventDefault();
          },
          { passive: false },
        );
      }
      window.addEventListener('keydown', e => {
        unlockOnce();
        if (this.appScreen === 'lobby' && this.lobby.mode === 'online') {
          if (this.onlineView.handleKeyDown(e.key)) {
            e.preventDefault();
          }
        }
      });
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', () => {
          if (!this.onlineMatch && document.hidden && this.appScreen === 'play' && this.endT < 0) {
            this.setPaused(true);
          }
        });
      }
      window.addEventListener(
        'wheel',
        e => {
          if (this.appScreen !== 'play' || this.endT >= 0 || this.hud.paused) return;
          if (Math.abs(e.deltaY) < 2) return;
          const overZ = this.mapOverviewZ();
          const curZ =
            this.customCamZ > 0
              ? this.customCamZ
              : this.overviewOn
                ? overZ
                : this.camZ;
          const nextZ = clamp(curZ + Math.sign(e.deltaY) * 4.5, 18.5, overZ);
          this.customCamZ = nextZ;
          const wide = nextZ >= overZ - 3.5;
          this.overviewOn = wide;
          this.hud.overviewOn = wide;
        },
        { passive: true },
      );
    }

    // 置于 typeof window 块之外：确保无 window 对象的微信小游戏真机环境也能注册切后台自动暂停！
    const wxRootApi = (globalThis as any).wx;
    if (wxRootApi && typeof wxRootApi.onHide === 'function') {
      wxRootApi.onHide(() => {
        if (!this.onlineMatch && this.appScreen === 'play' && this.endT < 0) {
          this.setPaused(true);
        }
      });
    }

    installWormTune(
      [
        {
          label: () => `主角物种：${SPECIES_TEXT[this.labSpecies].name}`,
          run: () => this.cycleSpecies(),
        },
        {
          label: () => `走位形式：${MOVE_TEXT[this.labMove].name}`,
          run: () => this.cycleMoveStyle(),
        },
        {
          label: () => `核心玩法：${RULE_TEXT[this.labRule].name}`,
          run: () => this.cyclePlayRule(),
        },
        {
          label: () => `画质性能档：${getQualityLabel(PERF.tier)}`,
          run: () => {
            const next = cycleQualityTier();
            this.say(`画质：${next.label}`, `当前已切换至 ${next.label} 性能档`, 1.6, '#8ee8ff', true);
          },
        },
        {
          label: () => `渲染画风：${getRenderLookLabel(RENDER_LOOK.id)}`,
          run: () => {
            const p = cycleRenderLook();
            this.say(`画风：${p.label}`, p.desc, 1.8, '#ffe978', true);
          },
        },
        {
          label: () => `模型圆润：${getActorRoundLabel(ACTOR_ROUND.mode)}`,
          run: () => {
            cycleActorRoundMode();
          },
        },
        {
          label: () =>
            `画面风格：${!PX.on ? '高清 LowPoly (MSAA)' : PX.size === 1 ? '高清 1x 体素' : `复古 ${PX.size}x 像素`}`,
          run: () => {
            if (!PX.on) {
              setPixel(true, 1);
            } else if (PX.size === 1) {
              setPixel(true, 2);
            } else {
              setPixel(false);
            }
            this.applyLookGrade();
          },
        },
        {
          label: () => `电脑代打观战：${this.botOn ? '开' : '关'}`,
          run: () => {
            this.setBot(!this.botOn);
          },
        },
        {
          label: () => `对战模式：${this.humanMode === 'hotseat' ? '双人同屏热座' : '单机打电脑'}`,
          run: () => {
            this.setHotseat(this.humanMode !== 'hotseat');
          },
        },
        {
          label: () => '新的一局（换一座礁岛）',
          run: () => {
            this.start(Math.floor(1 + Math.random() * 999999));
          },
        },
        {
          label: () => '补满全武器弹药',
          run: () => {
            this.sim.refillAllAmmo();
            this.sfx.equip(1.35);
            this.say('全队弹药补满', '军火库已装满各型重火器', 1.8, '#ffd978', true);
          },
        },
        {
          label: () => '立即空投补给箱',
          run: () => {
            this.dropCrateNow();
          },
        },
        {
          label: () => '立即触发海水上涨',
          run: () => {
            this.waterRiseNow();
          },
        },
      ],
      getPerfText,
    );

    this.installDh();
    onQualityChange(() => {
      this.plaza.applyQuality();
      this.gallery.applyQuality();
      this.arenaView?.applyQuality();
      refreshWormTune();
    });
    this.layout();

    const qs = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;
    const initRoomCode = detectInitialRoomCode();
    const wantOnlineTab = !!qs?.has('online');
    const seedParam = qs?.get('seed');
    const stageParam = qs?.get('stage');
    const spParam = qs?.get('species') as SpeciesId | null;
    const mvParam = qs?.get('move') as MoveStyle | null;
    const rlParam = qs?.get('rule') as PlayRule | null;
    if (spParam && SPECIES_IDS.includes(spParam)) this.labSpecies = spParam;
    if (mvParam && MOVE_STYLES.includes(mvParam)) this.labMove = mvParam;
    if (rlParam && PLAY_RULES.includes(rlParam)) this.labRule = rlParam;
    if (qs?.has('hotseat')) this.humanMode = 'hotseat';
    this.botOn = !!qs?.has('bot');

    if (initRoomCode) {
      this.openLobby(true, 'online');
      this.onlineView.codeInput = initRoomCode;
      this.net.ensureConnected();
      this.net.joinRoom(initRoomCode);
    } else if (wantOnlineTab) {
      this.openLobby(true, 'online');
      this.net.ensureConnected();
    } else if (qs?.has('gallery')) {
      this.openLobby(true);
      this.openGallery();
    } else if (stageParam && /^\d+$/.test(stageParam)) {
      this.startCampaignStage(Number(stageParam));
    } else if (this.botOn || seedParam || qs?.has('play') || qs?.has('hotseat')) {
      const initSeed =
        seedParam && /^\d+$/.test(seedParam)
          ? Number(seedParam)
          : Math.floor(1 + Math.random() * 999999);
      this.start(initSeed, this.botOn ? 'bot' : this.humanMode);
    } else {
      this.openLobby(true);
    }
    onUpdate((dt, rdt) => this.frame(dt, rdt));
  }

  layout(): void {
    const s = this.platform.canvasSize();
    const dpr = Math.min(this.platform.dpr(), 2);
    this.L.resize(s.w, s.h, dpr);
    this.lobby.layout(s.w, s.h);
    this.gallery.layout(s.w, s.h);
    this.hud.layout(s.w, s.h);
  }

  private setPaused(on: boolean): void {
    // 联机对战时绝不冻结全局时钟，仅弹出设置/认输面板
    if (!this.onlineMatch) {
      PAUSE.on = on;
    } else {
      PAUSE.on = false;
    }
    PAUSE.menu = on;
    this.hud.paused = on;
    if (on) {
      this.cancelSlingDrag(false);
      this.cancelActiveCharge(false);
      this.inp.resetStick();
    }
    this.sfx.uiTap(on ? 0.92 : 1.18, 0.45);
  }

  private setWorldArenaVisible(vis: boolean): void {
    if (this.arenaView) this.arenaView.root.visible = vis;
    if (this.windMotes) this.windMotes.mesh.visible = vis;
    for (const a of this.actors.values()) a.root.visible = vis;
    for (const pv of this.projViews.values()) pv.root.visible = vis;
    for (const fm of this.fireViews.values()) fm.visible = vis;
  }

  // ---------------------------------------------------------------- Supercell 广场大厅 / 图鉴陈列台 / 三大赛事生命周期
  openLobby(initialBoot = false, sub: LobbySubScreen = 'home'): void {
    PAUSE.on = false;
    PAUSE.menu = false;
    this.hud.paused = false;
    this.botOn = false;
    this.onlineMatch = null;
    this.endT = -1;
    this.gallery.hide();
    this.result.hide();
    this.hud.toggleCrate(false);
    this.hud.on = false;
    this.hud.hideAllText();
    this.banner.life = 0;
    this.L.text.hide('worm.banner');
    this.L.text.hide('worm.banner.sub');
    if (!this.sim) {
      this.previewStageInCamp(this.save.selectedStage);
    }
    applyBiomePbrEnv(scene, 'meadow', this.L.scene);
    this.setWorldArenaVisible(false);
    this.aimGuide.root.visible = false;
    this.plaza.root.visible = true;
    if (sub !== 'chest') {
      this.plaza.closeChestSession();
    }
    this.plaza.syncRoster(this.save);
    this.plaza.syncGravePreview(this.save.equippedGrave);
    this.hud.clearEmoteBubbles();
    this.appScreen = 'lobby';
    this.lobby.inspectHeroId = this.save.captainId;
    this.lobby.inspectGraveId = this.save.equippedGrave;
    this.lobby.setMode(sub);
    this.sfx.setBgm('lobby');
    this.snapPlazaCameraNow();
    if (!initialBoot) {
      AD.maybeShowInterstitial();
    }
    if (initialBoot) {
      this.prewarmAllShaders();
    }
  }

  private computePlazaCameraTarget(focus: string): {
    lookX: number;
    lookY: number;
    baseY: number;
    distZ: number;
  } {
    const aspect = view.w / Math.max(1, view.h);
    const fitAspect = Math.max(1, 1.5 / Math.max(0.8, aspect));
    const lookX = focus === 'brawlers' ? 0.96 : 0;
    const lookY =
      focus === 'events' || focus === 'quests'
        ? PLAZA_Y + 0.88
        : focus === 'brawlers'
          ? PLAZA_Y + 0.54
          : focus === 'chest'
            ? PLAZA_Y + 0.52
            : PLAZA_Y + 0.44;
    const liftY = focus === 'brawlers' ? 0.22 : focus === 'chest' ? 0.42 : 0.38;
    const distZ =
      (focus === 'chest' ? 4.85 : focus === 'brawlers' ? 4.65 : focus === 'home' ? 4.32 : 5.15) *
      fitAspect;
    return { lookX, lookY, baseY: lookY + liftY, distZ };
  }

  private snapPlazaCameraNow(): void {
    const t = this.computePlazaCameraTarget(this.lobby.plazaFocus);
    this.camX = t.lookX;
    this.camY = t.lookY;
    this.camZ = t.distZ;
    CAM.fov = 30;
    CAM.look.set(t.lookX, t.lookY, 0.25);
    CAM.base.set(t.lookX, t.baseY, t.distZ);
    this.syncCameraMatrixNow();
  }

  openGallery(customYaw?: number): void {
    PAUSE.on = false;
    PAUSE.menu = false;
    this.hud.paused = false;
    this.onlineMatch = null;
    this.endT = -1;
    this.result.hide();
    this.hud.toggleCrate(false);
    this.hud.on = false;
    this.hud.hideAllText();
    this.banner.life = 0;
    this.L.text.hide('worm.banner');
    this.L.text.hide('worm.banner.sub');
    if (!this.sim) {
      this.previewStageInCamp(this.save.selectedStage);
    }
    applyBiomePbrEnv(scene, 'meadow', this.L.scene);
    this.plaza.root.visible = false;
    this.lobby.setMode('hidden');
    this.appScreen = 'gallery';
    this.setWorldArenaVisible(false);
    this.gallery.open(customYaw);
    this.sfx.setBgm('lobby');
    this.camX = 0;
    this.camY = 35.62;
    this.camZ = 6.28;
    CAM.fov = 34;
    CAM.look.set(0, 35.62, 0);
    CAM.base.set(0, 35.84, 6.28);
    this.syncCameraMatrixNow();
  }

  openSlotMachine(): void {
    this.save.eventMode = 'brawl';
    writeSave(this.save);
    this.lobby.triggerLeverSpin();
    this.openLobby(false, 'events');
  }

  private launchSelectedLobbyBattle(): void {
    if (this.save.eventMode === 'brawl') {
      this.startChaosBrawl(this.lobby.rolledMutators);
    } else if (this.save.eventMode === 'boss') {
      this.startCampaignStage(this.save.selectedBossStage);
    } else {
      const targetStage = Math.min(this.save.selectedStage, this.save.unlockedStage);
      this.startCampaignStage(targetStage);
    }
  }

  private previewStageInCamp(stageId: number): void {
    const st = getStageSpec(stageId);
    this.rebuildWorldForSim(st.seed, 'ai', {
      stage: st,
      moveStyle: this.labMove,
      atkMul: playerAtkMultiplier(this.save.atkLv),
      playerMaxHp: playerDuckMaxHp(this.save.hpLv),
      squad: buildSquadDeployList(this.save, st.duckCount),
    });
    this.aimGuide.root.visible = false;
  }

  startCampaignStage(stageId: number): StageSpec {
    PAUSE.on = false;
    PAUSE.menu = false;
    this.onlineMatch = null;
    const st = getStageSpec(stageId);
    this.save.selectedStage = st.id;
    writeSave(this.save);
    this.activeBrawlMutators = [];
    this.appScreen = 'play';
    this.plaza.root.visible = false;
    this.gallery.hide();
    this.lobby.setMode('hidden');
    this.rebuildWorldForSim(st.seed, this.botOn ? 'bot' : 'ai', {
      stage: st,
      moveStyle: this.labMove,
      atkMul: playerAtkMultiplier(this.save.atkLv),
      playerMaxHp: playerDuckMaxHp(this.save.hpLv),
      squad: buildSquadDeployList(this.save, st.duckCount),
    });
    this.setWorldArenaVisible(true);
    this.aimGuide.root.visible = true;
    this.sfx.setBgm(st.geese.some(g => g.isBoss) ? 'boss' : 'battle');
    const mSpec = getMapSpec(this.sim.terrain.mapId);
    const mDim = getMapDims(this.sim.terrain.mapId);
    this.say(`第 ${st.id} 关 · ${st.name}`, `${mSpec.name} (${mDim.sizeLabel}) · ${st.sub}`, 3.0, '#ffe484');
    return st;
  }

  startMap(mapId: MapId, seed = 101, microVariant = false): { mapId: MapId; name: string; biome: BiomeId; size: string; worldW: number; worldH: number } {
    PAUSE.on = false;
    PAUSE.menu = false;
    this.onlineMatch = null;
    this.activeBrawlMutators = [];
    const safeId: MapId = isMapId(mapId) ? mapId : MAP_IDS[0];
    this.appScreen = 'play';
    this.plaza.root.visible = false;
    this.gallery.hide();
    this.lobby.setMode('hidden');
    this.rebuildWorldForSim(seed, this.botOn ? 'bot' : this.humanMode, {
      mapId: safeId,
      microVariant,
      species: this.labSpecies,
      moveStyle: this.labMove,
      playRule: this.labRule,
      atkMul: playerAtkMultiplier(this.save.atkLv),
      playerMaxHp: playerDuckMaxHp(this.save.hpLv),
      squad: buildSquadDeployList(this.save, 4),
    });
    this.setWorldArenaVisible(true);
    this.aimGuide.root.visible = true;
    this.sfx.setBgm('battle');
    const spec = getMapSpec(this.sim.terrain.mapId);
    const dims = getMapDims(this.sim.terrain.mapId);
    const biomeTitle = BIOME_NAME[this.sim.terrain.biome] ?? '';
    this.say(`${spec.name} · ${dims.sizeLabel}`, `${biomeTitle} · ${spec.strategyTip}`, 2.8, '#fff5dc');
    refreshWormTune();
    return {
      mapId: spec.id,
      name: spec.name,
      biome: spec.biome,
      size: spec.sizeClass,
      worldW: this.sim.terrain.worldW,
      worldH: this.sim.terrain.worldH,
    };
  }

  startChaosBrawl(mutators?: MutatorId[]): MutatorId[] {
    PAUSE.on = false;
    PAUSE.menu = false;
    this.onlineMatch = null;
    const picked: MutatorId[] =
      mutators && mutators.length > 0
        ? mutators
        : this.lobby.rolledMutators.length > 0
          ? [...this.lobby.rolledMutators]
          : ['roast', 'swap', 'twin'];
    this.activeBrawlMutators = [...picked];
    this.appScreen = 'play';
    this.plaza.root.visible = false;
    this.gallery.hide();
    this.lobby.setMode('hidden');
    const rSeed = Math.floor(1 + Math.random() * 999999);
    this.rebuildWorldForSim(rSeed, this.botOn ? 'bot' : this.humanMode, {
      microVariant: true,
      species: 'duck',
      moveStyle: this.labMove,
      mutators: picked,
      atkMul: playerAtkMultiplier(this.save.atkLv),
      playerMaxHp: playerDuckMaxHp(this.save.hpLv),
      squad: buildSquadDeployList(this.save, 4),
    });
    this.setWorldArenaVisible(true);
    this.aimGuide.root.visible = true;
    this.sfx.setBgm('battle');
    const mSpec = getMapSpec(this.sim.terrain.mapId);
    const mDim = getMapDims(this.sim.terrain.mapId);
    const tag = `${mSpec.name}(${mDim.sizeLabel}) · ` + picked.map(m => `【${MUTATOR_TEXT[m].name}】`).join(' + ');
    this.say('爆裂词条乱斗开轰！', tag, 3.1, '#ffe268');
    return picked;
  }

  tryUpgradeOrUnlockHero(heroId: HeroId): boolean {
    const sp = HERO_SPECS[heroId];
    const prog = this.save.heroes[heroId];
    if (!prog || prog.unlocked || !canUpgradeHero(this.save, heroId)) {
      this.sfx.uiTap(0.68, 0.35);
      return false;
    }
    this.save.coins -= sp.unlockCoins;
    prog.unlocked = true;
    writeSave(this.save);
    this.plaza.syncRoster(this.save, heroId);
    this.plaza.triggerHeroEmote('laugh');
    this.sfx.uiReward(true);
    this.sfx.lobbyHeroEmote(sp.bird);
    return true;
  }

  tryClaimJourneyNode(): boolean {
    const node = nextClaimableJourney(this.save);
    if (!node) return false;
    this.save.journeyClaimed[node.id] = true;
    if (node.coins) this.save.coins += node.coins;
    if (node.chests) this.save.chests += node.chests;
    if (node.emoteId) {
      if (!this.save.unlockedEmotes[node.emoteId]) this.save.unlockedEmotes[node.emoteId] = true;
      else this.save.coins += 180;
    }
    if (node.graveId) {
      if (!this.save.unlockedGraves[node.graveId]) this.save.unlockedGraves[node.graveId] = true;
      else this.save.coins += 220;
    }
    if (node.heroId) {
      const hp = this.save.heroes[node.heroId];
      if (!hp.unlocked) hp.unlocked = true;
      else this.save.coins += 240;
    }
    writeSave(this.save);
    this.plaza.syncRoster(this.save);
    this.plaza.syncGravePreview(this.save.equippedGrave);
    this.plaza.triggerHeroEmote('salute');
    this.sfx.uiReward(true);
    return true;
  }

  tryClaimQuest(qid: QuestId): boolean {
    if (!isQuestClaimable(this.save, qid)) return false;
    const def = QUEST_DEFS.find(q => q.id === qid)!;
    const curTier = this.save.questTier[qid] ?? 0;
    const goal = questTarget(def, curTier);
    this.save.questProg[qid] = Math.max(0, (this.save.questProg[qid] ?? 0) - goal);
    this.save.questTier[qid] = curTier + 1;
    this.save.passTokens += def.rewardTokens;
    this.save.coins += def.rewardCoins;
    writeSave(this.save);
    this.sfx.uiReward(false);
    return true;
  }

  tryClaimPassChest(): boolean {
    const claimedDef = claimNextPassTier(this.save);
    if (!claimedDef) return false;
    writeSave(this.save);
    this.plaza.syncRoster(this.save);
    this.sfx.uiReward(!!claimedDef.grand);
    return true;
  }

  tryBeginSupplyChest(): boolean {
    if (this.save.chests > 0) {
      this.save.chests--;
    } else if (this.save.coins >= CHEST_COIN_COST) {
      this.save.coins -= CHEST_COIN_COST;
    } else {
      this.sfx.uiTap(0.68, 0.35);
      return false;
    }
    // Supercell 标准原子开奖：先锁 50/28/15/5/2 终阶并落盘，前端 4 击阶梯升阶绝不吞箱！
    const committed = rollAndApplySupplyChest(this.save);
    writeSave(this.save);
    this.plaza.startChestSession(committed);
    this.sfx.crateToggle(true);
    return true;
  }

  tryUpgradeCamp(kind: 'atk' | 'hp'): boolean {
    const curLv = kind === 'atk' ? this.save.atkLv : this.save.hpLv;
    if (curLv >= 12) return false;
    const cost = upgradeCost(curLv);
    if (this.save.coins < cost) {
      this.sfx.uiTap(0.68, 0.35);
      return false;
    }
    this.save.coins -= cost;
    if (kind === 'atk') this.save.atkLv++;
    else this.save.hpLv++;
    writeSave(this.save);
    this.sfx.uiReward(false);
    return true;
  }

  // ---------------------------------------------------------------- 对局生命周期
  start(seed: number, mode?: Mode): void {
    PAUSE.on = false;
    PAUSE.menu = false;
    this.onlineMatch = null;
    this.seed = Math.max(1, Math.floor(seed));
    if (mode) {
      if (mode === 'bot') {
        this.botOn = true;
      } else if (mode === 'ai' || mode === 'hotseat') {
        this.botOn = false;
        this.humanMode = mode;
      }
    }
    const effectiveMode: Mode = this.botOn ? 'bot' : this.humanMode;
    this.appScreen = 'play';
    this.plaza.root.visible = false;
    this.gallery.hide();
    this.lobby.setMode('hidden');

    this.rebuildWorldForSim(this.seed, effectiveMode, {
      microVariant: true,
      species: this.labSpecies,
      moveStyle: this.labMove,
      playRule: this.labRule,
      mutators: this.activeBrawlMutators.length > 0 ? this.activeBrawlMutators : undefined,
      atkMul: playerAtkMultiplier(this.save.atkLv),
      playerMaxHp: playerDuckMaxHp(this.save.hpLv),
      squad: buildSquadDeployList(this.save, 4),
    });
    this.setWorldArenaVisible(true);
    this.aimGuide.root.visible = true;
    this.sfx.setBgm('battle');

    const mSpec = getMapSpec(this.sim.terrain.mapId);
    const mDim = getMapDims(this.sim.terrain.mapId);
    const biomeTitle = BIOME_NAME[this.sim.terrain.biome] ?? '';
    const subTag = `${mSpec.name} (${mDim.sizeLabel} · ${biomeTitle}) · ${TEAM_NAMES[0]} vs ${TEAM_NAMES[1]}`;
    this.say(TITLE, subTag, 2.6, '#fff5dc');
    refreshWormTune();
  }

  /** 启动一场本地可玩的「1v1 标准排位 / 今日轮换」吃鸡轻装实战（离线试玩 & 实机验收直通） */
  startLocalScavengeMatch(
    queueMode: OnlineQueueMode = 'ranked',
    seed = Math.floor(1 + Math.random() * 999999),
    mapId?: MapId,
  ): { mapId: MapId; mode: OnlineQueueMode; gadgets: number; loots: number } {
    PAUSE.on = false;
    PAUSE.menu = false;
    this.hud.paused = false;
    this.onlineMatch = null;
    this.lastRankedSettle = null;
    this.localMatchQueueMode = queueMode;
    this.appScreen = 'play';
    this.plaza.root.visible = false;
    this.gallery.hide();
    this.lobby.setMode('hidden');

    const dayKey = todayDayKey();
    const myLoadout = sanitizeLoadout(this.save.loadoutPrimary, this.save.loadoutUtility);
    const botProf = getRankedBotProfile(this.save.rankedRp ?? 0, seed);
    const rot = getDailyRotationRule(dayKey);
    const dailyMaps = getDailyRankedMaps(dayKey);
    const pickedMap: MapId =
      mapId && isMapId(mapId) ? mapId : dailyMaps[Math.abs(seed) % dailyMaps.length];
    const isRotate = queueMode === 'rotate';
    const scavenge = isRotate ? rot.scavengeMode : true;
    const squadCount = isRotate ? rot.squadSize : 2;
    const mySquad = buildSquadDeployList(this.save, squadCount);

    this.activeBrawlMutators = isRotate ? [...rot.mutators] : [];
    this.rebuildWorldForSim(seed, this.botOn ? 'bot' : 'ai', {
      mapId: pickedMap,
      biome: getMapSpec(pickedMap).biome,
      microVariant: true,
      species: 'duck',
      moveStyle: 'walk',
      playRule: isRotate ? rot.playRule : 'classic',
      mutators: isRotate && rot.mutators.length > 0 ? rot.mutators : undefined,
      squad: mySquad,
      squadSize: squadCount,
      turnSecOverride: (this.save.rankedRp ?? 0) >= 1800 ? 18 : 20,
      scavengeMode: scavenge,
      teamLoadouts: [myLoadout, botProf.loadout],
      gadgetCount: isRotate ? rot.gadgetCount : 3,
      suddenRoundOverride: isRotate ? rot.suddenRound : 2,
      enableTopHazard: true,
      aiSkill: botProf.aiSkill,
    });
    this.setWorldArenaVisible(true);
    this.aimGuide.root.visible = true;
    this.sfx.setBgm('battle');
    this.sfx.equip(1.36);

    const mSpec = getMapSpec(this.sim.terrain.mapId);
    const botCap: HeroId = HERO_IDS[Math.abs(seed) % HERO_IDS.length];
    const oppRp = Math.max(0, (this.save.rankedRp ?? 0) + ((seed % 7) - 3) * 28);
    this.hud.triggerVsIntro({
      modeTitle: isRotate ? `今日轮换 · ${rot.name}` : '1v1 标准天梯排位赛',
      mapName: mSpec.name,
      leftNick: this.save.playerName || '暴走肥鸭',
      leftCaptain: this.save.captainId,
      leftRp: this.save.rankedRp ?? 0,
      leftStreak: this.save.rankedStreak ?? 0,
      rightNick: '嘎嘎天梯猛鹅',
      rightCaptain: botCap,
      rightRp: oppRp,
      rightStreak: seed % 3,
      gadgets: this.sim.gadgets.map(g => g.kind),
    });
    return {
      mapId: this.sim.terrain.mapId,
      mode: queueMode,
      gadgets: this.sim.gadgets.length,
      loots: this.sim.groundLoots.length,
    };
  }

  /** 启动或断线重连恢复一场服务器权威联机对战 */
  private startOnlineMatch(
    match: MatchStartPayload,
    carveLog: CarveEntry[],
    snap: SimSnapshot,
    isSync: boolean,
  ): void {
    PAUSE.on = false;
    PAUSE.menu = false;
    this.hud.paused = false;
    this.botOn = false;
    this.lastRankedSettle = null;
    this.localMatchQueueMode = match.queueMode === 'ranked' || match.queueMode === 'rotate' ? match.queueMode : null;
    this.onlineMatch = {
      info: match,
      peerOnline: true,
      aiTakeover: false,
      rematchVotes: [false, false],
      lastIntentSendMs: 0,
      lastAimTouchMs: 0,
      lastContinuousSent: {
        moveX: 0,
        aimY: 0,
        charging: false,
        chargeLevel: 0,
      },
    };
    this.activeBrawlMutators = [...match.mutators];
    this.appScreen = 'play';
    this.plaza.root.visible = false;
    this.gallery.hide();
    this.lobby.setMode('hidden');

    this.rebuildWorldForSim(match.seed, 'online', {
      biome: match.biome,
      mapId: match.mapId,
      microVariant: match.microVariant ?? true,
      moveStyle: 'walk',
      playRule: match.playRule === 'wego' ? 'wego' : 'classic',
      mutators: match.mutators.length > 0 ? match.mutators : undefined,
      squad: match.squad0,
      squad1: match.squad1,
      squadSize: match.squadSize,
      turnSecOverride: match.turnSec,
      scavengeMode: match.scavengeMode,
      teamLoadouts: match.teamLoadouts,
      gadgetCount: match.gadgetCount,
      suddenRoundOverride: match.suddenRound,
      enableTopHazard: match.enableTopHazard,
      aiSkill: match.aiSkill,
    });

    if (carveLog.length > 0) {
      for (const c of carveLog) {
        if (c.op === 'freeze') {
          this.sim.terrain.freezeSea(c.y);
        } else if (c.op === 'thaw') {
          this.sim.terrain.thawSea();
        } else if (
          c.op === 'girder' &&
          c.angle !== undefined &&
          c.halfLen !== undefined &&
          c.halfThick !== undefined
        ) {
          this.sim.terrain.addGirder(c.x, c.y, c.angle, c.halfLen, c.halfThick);
        } else {
          this.sim.terrain.carve(c.x, c.y, c.r);
        }
      }
      this.arenaView.rebuildTerrain(this.sim.terrain);
      this.lastTerrainVer = this.sim.terrain.version;
    }

    this.sim.applySnapshot(snap, {
      localTeam: match.myTeam,
      smoothAlpha: 1,
    });
    this.syncActors(0);
    this.syncProjectiles(0);

    const focus = this.computeActiveFocusTarget();
    this.camX = focus.x;
    this.camY = focus.y;
    this.camZ = focus.z;
    this.turnLocateT = 3.6;
    this.applyCameraImmediate();
    this.syncCameraMatrixNow();
    this.arenaView.sync(this.sim, clock.time, this.camX, this.camY);
    this.windMotes.sync(this.sim.wind, this.sim.terrain.biome, this.camX, this.camY, 0, clock.time);
    this.aimGuide.sync(this.sim, clock.time, undefined, this.isHumanTurn());

    this.setWorldArenaVisible(true);
    this.aimGuide.root.visible = true;
    this.sfx.setBgm('battle');
    this.sfx.equip(1.36);

    const myInfo = match.players[match.myTeam];
    const oppInfo = match.players[match.myTeam === 0 ? 1 : 0];
    const mSpec = getMapSpec(this.sim.terrain.mapId);
    const mDim = getMapDims(this.sim.terrain.mapId);
    const biomeTitle = BIOME_NAME[this.sim.terrain.biome] ?? '';
    const subTag = `${mSpec.name} (${mDim.sizeLabel} · ${biomeTitle}) · ${match.myTeam === 0 ? '我方先手' : '对手先手'}`;
    this.pveAimUnlocked = false;
    this.pveDropUsed = false;
    this.pveReviveUsed = false;
    this.hud.clearEmoteBubbles();
    if (!isSync) {
      const p0 = match.players[0];
      const p1 = match.players[1];
      const rotSpec = match.rotationId ? DAILY_ROTATIONS.find(r => r.id === match.rotationId) : null;
      const modeTitle =
        match.queueMode === 'ranked'
          ? '1v1 标准天梯排位赛'
          : rotSpec
            ? `今日轮换 · ${rotSpec.name}`
            : '好友房间对战';
      this.hud.triggerVsIntro({
        modeTitle,
        mapName: `${mSpec.name} (${mDim.sizeLabel})`,
        leftNick: p0.nick,
        leftCaptain: p0.captainId,
        leftRp: p0.rp ?? 0,
        leftStreak: p0.streak ?? 0,
        rightNick: p1.nick,
        rightCaptain: p1.captainId,
        rightRp: p1.rp ?? 0,
        rightStreak: p1.streak ?? 0,
        gadgets: this.sim.gadgets.map(g => g.kind),
      });
    } else {
      this.say('断线重连 · 重返战场!', subTag, 2.8, '#7ef59a');
    }
  }

  /** 接收服务端 20Hz 状态快照与地形爆炸事件 */
  private onOnlineStateTick(snap: SimSnapshot, events: WormEv[]): void {
    if (!this.onlineMatch || !this.sim || this.appScreen !== 'play') return;
    if (this.endT >= 0 && snap.phase !== 'over') return;

    // 先在本地精确开凿/焊入本帧所有爆炸弹坑、钻地隧道与钢梁，保证双端 0 浮点漂移
    for (const ev of events) {
      if (ev.type === 'boom') {
        const cut = this.sim.terrain.carve(ev.x, ev.y, ev.radius);
        ev.chips = cut.chips;
      } else if (ev.type === 'drill') {
        this.sim.terrain.carve(ev.x, ev.y, WEAPONS.blowtorch.radius);
      } else if (ev.type === 'pneumatic') {
        this.sim.terrain.carve(ev.x, ev.y, WEAPONS.drill.radius);
      } else if (ev.type === 'girder') {
        this.sim.terrain.addGirder(ev.x, ev.y, ev.angle, ev.halfLen, ev.halfThick);
      } else if (ev.type === 'seaFreeze') {
        this.sim.terrain.freezeSea(ev.waterY);
      } else if (ev.type === 'seaThaw') {
        this.sim.terrain.thawSea();
      } else if (ev.type === 'firepunch') {
        const facing = ev.dx >= 0 ? 1 : -1;
        const bx = ev.x - facing * 0.45;
        const by = ev.y - 0.8;
        for (let k = 0; k < 3; k++) {
          this.sim.terrain.carve(bx + facing * (0.28 + k * 0.18), by + 0.75 + k * 0.72, 0.78);
        }
      }
    }

    const nowMs = performance.now();
    const preserveAim = nowMs - this.onlineMatch.lastAimTouchMs < 420 || !!this.pendingDirectAim;
    const preserveCharge = this.oscChargeActive || this.inp.fireDown;
    const preserveMove = Math.abs(this.inp.stickX) > 0.02;
    this.sim.applySnapshot(snap, {
      localTeam: this.onlineMatch.info.myTeam,
      preserveLocalAim: preserveAim,
      preserveLocalCharge: preserveCharge,
      preserveLocalMove: preserveMove,
      smoothAlpha: 0.68,
    });

    if (events.length > 0) {
      this.handleEvents(events);
    }
  }

  /** 将本地操控意图以 20Hz 节流 + 瞬时边沿触发立即发送至权威服务器 */
  private sendOnlineIntentIfNeeded(intent: TurnIntent | null): void {
    const om = this.onlineMatch;
    if (!om || !intent) return;

    const hasEdge =
      !!intent.jump ||
      !!intent.backflip ||
      !!intent.fireRelease ||
      !!intent.cancelCharge ||
      !!intent.selectWeapon ||
      !!intent.cycleOption ||
      !!intent.toggleJet ||
      !!intent.toggleLeap ||
      !!intent.endTurn ||
      !!intent.activateGadget ||
      intent.aimDirect !== undefined ||
      intent.targetX !== undefined ||
      intent.targetY !== undefined ||
      intent.girderAngleIdx !== undefined ||
      intent.girderLong !== undefined ||
      intent.tapMoveX !== undefined ||
      intent.pickCardIdx !== undefined ||
      intent.slingAim !== undefined;

    const mx = Math.round((intent.moveX ?? 0) * 100) / 100;
    const ay = Math.round((intent.aimY ?? 0) * 100) / 100;
    const chg = !!intent.charging;
    const chgLv = Math.round((intent.chargeLevel ?? 0) * 100) / 100;
    const prev = om.lastContinuousSent;
    const contActive = Math.abs(mx) > 0.01 || Math.abs(ay) > 0.01 || chg;
    const contChanged =
      Math.abs(mx - prev.moveX) > 0.02 ||
      Math.abs(ay - prev.aimY) > 0.02 ||
      chg !== prev.charging ||
      (chg && Math.abs(chgLv - prev.chargeLevel) > 0.03);

    const now = performance.now();
    if (!hasEdge) {
      if (!contActive && !contChanged) return;
      if (!contChanged && now - om.lastIntentSendMs < 48) return;
      // 连续移动中节流至 ~20Hz，但松开摇杆归零瞬间立即发包停步！
      const justStopped =
        !contActive && (Math.abs(prev.moveX) > 0.01 || Math.abs(prev.aimY) > 0.01 || prev.charging);
      if (!justStopped && now - om.lastIntentSendMs < 45) return;
    }

    om.lastIntentSendMs = now;
    om.lastContinuousSent = {
      moveX: mx,
      aimY: ay,
      charging: chg,
      chargeLevel: chgLv,
    };
    this.net.sendTurnIntent(intent);
  }

  private myTeam(): 0 | 1 {
    return this.onlineMatch ? this.onlineMatch.info.myTeam : 0;
  }

  private rebuildWorldForSim(seed: number, effectiveMode: Mode, simOpts: SimOpts): void {
    this.seed = Math.max(1, Math.floor(seed));
    for (const a of this.actors.values()) {
      a.dispose();
      a.root.removeFromParent();
    }
    this.actors.clear();
    for (const pv of this.projViews.values()) disposeProjGroup(pv.root);
    this.projViews.clear();
    for (const fm of this.fireViews.values()) fm.removeFromParent();
    this.fireViews.clear();
    this.craterSmokes.length = 0;
    this.camZoomPunch = 0;
    this.highlightZoomT = 0;
    if (this.aimGuide) {
      this.aimGuide.dispose();
      this.aimGuide.root.removeFromParent();
    }
    if (this.arenaView) {
      this.arenaView.dispose();
      this.arenaView.root.removeFromParent();
    }

    syncSim();
    const mergedOpts: SimOpts = {
      ...simOpts,
      teamGraves: simOpts?.teamGraves ?? [this.save.equippedGrave, 'classic'],
    };
    this.sim = new Sim(this.seed, effectiveMode, mergedOpts);
    this.pveAimUnlocked = false;
    this.pveDropUsed = false;
    this.pveReviveUsed = false;
    this.hud.clearEmoteBubbles();
    this.lastTerrainVer = this.sim.terrain.version;
    this.lastReward = undefined;
    this.matchShotsFired = 0;
    this.matchDamageDealt = 0;
    this.matchGeeseDrowned = 0;

    this.arenaView = buildArenaView(this.sim);
    if (!this.arenaView.root.parent) scene.add(this.arenaView.root);
    applyBiomePbrEnv(scene, this.sim.terrain.biome, this.L.scene);

    this.aimGuide = new AimGuide();
    if (!this.aimGuide.root.parent) scene.add(this.aimGuide.root);

    for (const w of this.sim.worms) {
      const actor = new WormActor(w, this.sim.species, this.sim.stage?.id);
      if (!actor.root.parent) scene.add(actor.root);
      actor.sync(w, this.sim, 0, clock.time);
      this.actors.set(w.id, actor);
    }

    this.result.hide();
    this.hud.paused = false;
    this.hud.showTutorial = !this.save.tutorialDone && this.sim.stage?.id === 1;
    this.hud.on = this.appScreen === 'play';
    this.hud.toggleCrate(false);
    this.setOverview(false, true);
    this.customCamZ = 0;
    this.panActive = false;
    this.panPointerId = null;
    this.slingPointerId = null;
    this.slingDragging = false;
    this.slingCancel = false;
    this.slingCamLocked = false;
    this.pendingSlingFire = null;
    this.pendingTapMoveX = null;
    this.pendingToggleLeap = false;
    this.pendingCardSlot = null;
    this.pendingEndTurn = false;
    this.pendingActivateGadget = false;
    this.retreatGoalX = null;
    this.chargeHoldPower = 0;
    this.oscChargeActive = false;
    this.oscChargeVal = CHARGE_MIN;
    this.pendingCancelCharge = false;
    this.pendingDirectAim = null;
    this.lastWormPower.clear();
    this.lastTeamPower = [0, 0];
    this.pendingTargetX = null;
    this.pendingTargetY = null;
    this.turnLocateT = 3.8;
    this.beaconFocusT = 0;
    this.boomHoldT = 0;
    this.actionFocusX = null;
    this.lastCountdownSec = -1;
    this.endT = -1;
    this.inp.resetStick();
    this.inp.latchFire();
    this.applyLookGrade();
    GRADE.flash = 0;
    GRADE.desat = 0;

    // 初始对局镜头：开场 0.9s 全岛俯瞰平滑推焦至首发主角（经典百战天虫单主角稳定构图，不再双框乱拽！）
    const focus = this.computeActiveFocusTarget();
    if (this.appScreen === 'play') {
      this.introCamT = 0.9;
      this.camX = 0;
      this.camY = this.mapOverviewY();
      this.camZ = Math.min(62, this.mapOverviewZ() * 0.88);
    } else {
      this.introCamT = 0;
      this.camX = focus.x;
      this.camY = focus.y;
      this.camZ = focus.z;
    }
    this.applyCameraImmediate();
    this.syncCameraMatrixNow();
    this.arenaView.sync(this.sim, clock.time, this.camX, this.camY);
    this.windMotes.sync(this.sim.wind, this.sim.terrain.biome, this.camX, this.camY, 0, clock.time);
    this.aimGuide.sync(this.sim, clock.time, undefined, this.isHumanTurn());
    this.prewarmAllShaders();
  }

  /** 按当前地图尺寸动态计算总览机位距离与居中高度，自适应 5 档尺寸（预留顶部头像与底部小地图呼吸区） */
  private mapOverviewZ(): number {
    if (!this.sim) return TUNE.camOverviewZ;
    const t = this.sim.terrain;
    const aspect = Math.max(0.85, view.w / Math.max(1, view.h));
    const tanHalfV = Math.tan((TUNE.camFov * Math.PI) / 360);
    const tanHalfH = tanHalfV * aspect;
    const needZForW = (t.halfW * 0.94) / Math.max(0.22, tanHalfH);
    const needZForH = (t.worldH * 0.52) / Math.max(0.22, tanHalfV);
    const dynamicZ = Math.max(needZForW, needZForH);
    return clamp(dynamicZ * (TUNE.camOverviewZ / 52), 41, 86);
  }

  private mapOverviewY(): number {
    if (!this.sim) return 11.2;
    const t = this.sim.terrain;
    return Math.max(this.sim.waterY + 7.4, t.worldH * 0.415);
  }

  /** 百战天虫单焦点稳定机位：恒定居中当前行动角色，零双框拉扯、零自动缩放 */
  private computeActiveFocusTarget(): { x: number; y: number; z: number } {
    const sim = this.sim;
    const aw = sim?.activeWorm ?? sim?.worms[0];
    if (!aw) return { x: 0, y: 9.5, z: TUNE.camZ };
    const hw = sim.terrain.halfW;
    const maxY = sim.terrain.worldH - 0.5;
    return {
      x: clamp(aw.x, -hw + 1.5, hw - 1.5),
      y: clamp(aw.y + 1.25, sim.waterY + 1.8, maxY),
      z: TUNE.camZ,
    };
  }

  private prewarmAllShaders(): void {
    // 全局共享 PBR/地形/角色着色器只需首帧预编译一次，切关/开局零卡顿（告别 5s+ 重复 compile 冻结！）
    if (this.shadersWarmed) return;
    this.shadersWarmed = true;
    precompile();
  }

  onFirstFrameReady(): void {
    warmAllHeroPortraits();
    this.L.resize(this.L.w, this.L.h, this.L.dpr);
    this.gallery.prewarmUi();
    if (this.banner.life > 0) this.banner.t = 0.16;
  }

  private applyLookGrade(): void {
    // 实时同步五套渲染画风预设的后处理调色参数（默认全线 0 全局黑描边，杜绝脏线污染）
    const g = RENDER_LOOK.preset.grade;
    GRADE.vig = g.vig;
    PX.vig = Math.min(0.05, g.vig);
    GRADE.ink = g.ink;
    GRADE.inkCol.setRGB(0.06, 0.04, 0.11);
    GRADE.exposure = g.exposure;
    GRADE.sat = g.sat;
    GRADE.curve = g.curve;
    GRADE.lift.setRGB(0, 0, 0);
    GRADE.gain.setRGB(g.gain[0], g.gain[1], g.gain[2]);
    GRADE.shTint.setRGB(g.shTint[0], g.shTint[1], g.shTint[2]);
    GRADE.hiTint.setRGB(g.hiTint[0], g.hiTint[1], g.hiTint[2]);
    GRADE.bloomStrength = g.bloomStrength;
    GRADE.bloomRadius = g.bloomRadius;
    GRADE.bloomThreshold = g.bloomThreshold;

    UI_LOOK.bandStrength = 0;
    UI_LOOK.bandDesaturation = 0;
    UI_LOOK.cornerStrength = 0;
    UI_LOOK.vignette = 0;
    UI_LOOK.shadowStrength = 0.55;
  }

  private setOverview(on: boolean, silent = false): void {
    this.overviewOn = on;
    this.hud.overviewOn = on;
    this.customCamZ = on ? this.mapOverviewZ() : 0;
    if (on) this.panActive = false;
    if (!silent) this.sfx.uiTap(on ? 0.88 : 1.18, 0.42);
  }

  private setBot(on: boolean): void {
    if (this.onlineMatch) return;
    this.botOn = on;
    this.sim.mode = on ? 'bot' : this.humanMode;
    if (on) {
      this.hud.toggleCrate(false);
      this.panActive = false;
    }
    this.say(on ? '电脑代打观战' : '玩家接管指挥', on ? '双方小队由电脑自动对轰' : '', 1.6, '#ffd978', true);
    refreshWormTune();
  }

  private setHotseat(on: boolean): void {
    if (this.onlineMatch) return;
    this.humanMode = on ? 'hotseat' : 'ai';
    this.botOn = false;
    this.sim.mode = this.humanMode;
    this.say(
      on ? '双人同屏热座' : '单机迎战电脑',
      on ? '肥鸭帮与恶鹅帮轮流执掌火炮' : '你指挥肥鸭帮，迎战守关恶鹅帮',
      1.9,
      on ? '#7ccbff' : '#ff8572',
      true,
    );
    refreshWormTune();
  }

  private refreshLabTitleSub(): void {
    if (this.sim && this.banner.text === TITLE) {
      const biomeTitle = BIOME_NAME[this.sim.terrain.biome] ?? '';
      this.banner.sub = `${biomeTitle} · ${SPECIES_TEXT[this.sim.species].name} × ${MOVE_TEXT[this.sim.moveStyle].name} × ${RULE_TEXT[this.sim.playRule].name}`;
    }
  }

  setSpecies(sp: SpeciesId, silent = false): void {
    if (this.onlineMatch || !SPECIES_IDS.includes(sp)) return;
    this.labSpecies = sp;
    if (this.sim) {
      this.sim.setSpecies(sp);
    }
    this.refreshLabTitleSub();
    if (!silent) {
      this.sfx.equip(1.28);
      const info = SPECIES_TEXT[sp];
      this.say(`主角切换 · ${info.name}`, info.desc, 2.0, '#ffe484', true);
    }
    refreshWormTune();
  }

  private cycleSpecies(): void {
    const idx = (SPECIES_IDS.indexOf(this.labSpecies) + 1) % SPECIES_IDS.length;
    this.setSpecies(SPECIES_IDS[idx]);
  }

  setMoveStyle(ms: MoveStyle, silent = false): void {
    if (this.onlineMatch || !MOVE_STYLES.includes(ms)) return;
    this.labMove = ms;
    if (this.sim) {
      this.sim.setMoveStyle(ms);
    }
    this.slingDragging = false;
    this.slingCancel = false;
    this.refreshLabTitleSub();
    if (!silent) {
      this.sfx.equip(1.36);
      const info = MOVE_TEXT[ms];
      this.say(`走位形式 · ${info.name}`, info.desc, 2.0, '#8ef7b0', true);
    }
    refreshWormTune();
  }

  private cycleMoveStyle(): void {
    const idx = (MOVE_STYLES.indexOf(this.labMove) + 1) % MOVE_STYLES.length;
    this.setMoveStyle(MOVE_STYLES[idx]);
  }

  setPlayRule(pr: PlayRule, silent = false): void {
    if (this.onlineMatch || !PLAY_RULES.includes(pr)) return;
    this.labRule = pr;
    if (this.sim) {
      this.sim.setPlayRule(pr);
    }
    this.hud.toggleCrate(false);
    this.refreshLabTitleSub();
    if (!silent) {
      this.sfx.equip(1.16);
      const info = RULE_TEXT[pr];
      this.say(`核心玩法 · ${info.name}`, info.desc, 2.1, '#ffd56b', true);
    }
    refreshWormTune();
  }

  private cyclePlayRule(): void {
    const idx = (PLAY_RULES.indexOf(this.labRule) + 1) % PLAY_RULES.length;
    this.setPlayRule(PLAY_RULES[idx]);
  }

  private isHumanTurn(): boolean {
    if (!this.sim || this.sim.phase === 'over') return false;
    if (this.onlineMatch) {
      return this.sim.activeTeam === this.onlineMatch.info.myTeam;
    }
    if (this.sim.mode === 'bot') return false;
    if (this.sim.mode === 'ai' && this.sim.activeTeam === 1) return false;
    return true;
  }

  private cancelActiveCharge(playSfx = true): void {
    const wasCharging = this.oscChargeActive || !!this.sim?.charging;
    this.oscChargeActive = false;
    this.pendingCancelCharge = true;
    this.inp.latchFire();
    if (this.sim) {
      this.sim.charging = false;
      this.sim.charge = 0;
    }
    if (playSfx && wasCharging) {
      this.sfx.uiTap(0.76, 0.28);
    }
  }

  private cancelSlingDrag(playSfx = true): void {
    const wasDragging = this.slingDragging;
    this.slingPointerId = null;
    this.slingDragging = false;
    this.slingCancel = false;
    this.slingFine = false;
    this.slingCamLocked = false;
    if (this.sim) {
      this.sim.charging = false;
      this.sim.charge = 0;
    }
    if (playSfx && wasDragging) {
      this.sfx.uiTap(0.76, 0.25);
    }
  }

  private onPointer(
    type: string,
    id: number,
    x: number,
    y: number,
    raw?: PointerEvent,
  ): void {
    // 模拟激励视频演示播放期间拦截底层点击（点右上「跳过演示」提前取消不发奖）
    if (AD.isBusy()) {
      const ov = AD.getOverlay();
      if (ov.active && type === 'down' && x > this.L.w * 0.72 && y < this.L.h * 0.24) {
        AD.cancelSimulated();
      }
      return;
    }
    if (this.appScreen === 'gallery') {
      this.gallery.pointer(type, id, x, y);
      return;
    }
    if (this.appScreen !== 'play') {
      this.lobby.pointer(type, id, x, y, this.save, this.plaza.chestOpened);
      return;
    }

    if (type === 'up' || type === 'cancel') {
      try {
        (raw?.target as Element | null)?.releasePointerCapture?.(id);
      } catch {
        /* ignore */
      }
      this.hud.pointer(type, id, x, y, this.inp.stick);
      this.inp.releasePointer(id);

      if (id === this.slingPointerId) {
        if (this.slingDragging) {
          if (type === 'up' && !this.slingCancel) {
            this.pendingSlingFire = { ...this.slingAimCur };
          } else {
            this.sfx.uiTap(0.76, 0.25);
          }
          this.slingDragging = false;
          this.slingCancel = false;
        } else if (type === 'up') {
          this.onWorldTap(x, y);
        }
        this.slingPointerId = null;
        this.slingFine = false;
        this.slingCamLocked = false;
      }

      if (id === this.panPointerId) {
        if (type === 'up' && this.panMoved < 8) {
          this.onWorldTap(x, y);
        }
        this.panPointerId = null;
      }
      return;
    }

    if (this.endT >= 0) {
      if (type === 'down') {
        const act = this.result.hitAction(x, y);
        if (act === 'iaa') {
          this.handleResultIaaAction();
        } else if (act === 'lobby') {
          this.sfx.uiTap(1.05, 0.5);
          if (this.onlineMatch) {
            this.net.leaveRoom();
            this.onlineMatch = null;
            this.openLobby(false, 'online');
          } else {
            this.openLobby(false, 'home');
          }
        } else if (act === 'primary') {
          this.sfx.uiTap(1.22, 0.55);
          this.triggerResultPrimaryAction();
        }
      }
      return;
    }

    if (type === 'down') {
      try {
        (raw?.target as Element | null)?.setPointerCapture?.(id);
      } catch {
        /* ignore */
      }
    }

    // 优先交由 HUD（含左下 C1 圆形摇杆拖拽与暂停弹窗）判定
    if (this.hud.pointer(type, id, x, y, this.inp.stick)) {
      return;
    }

    const isRightOrMid = !!raw && (raw.button === 2 || raw.button === 1);
    if (type === 'down' && isRightOrMid) {
      if (this.oscChargeActive || this.inp.fireDown) {
        this.cancelActiveCharge(true);
        return;
      }
      if (this.slingPointerId !== null) {
        this.cancelSlingDrag(true);
        return;
      }
      this.panPointerId = id;
      this.panStartX = x;
      this.panStartY = y;
      this.panLastX = x;
      this.panLastY = y;
      this.panMoved = 99;
      this.panActive = true;
      this.panX = this.camX;
      this.panY = this.camY;
      return;
    }

    // 仅在实验室「弹弓走位」模式下启用全屏拉弓；默认经典百战天虫走位模式下，屏幕空白处统一单指拖拽自由巡看全场战场！
    const canSlingHere =
      this.isHumanTurn() &&
      this.sim.phase === 'turn' &&
      this.sim.moveStyle === 'sling' &&
      !this.rightMouseDown &&
      !this.hud.crateOpen;

    if (type === 'down') {
      if (canSlingHere) {
        this.slingPointerId = id;
        this.slingStartX = x;
        this.slingStartY = y;
        this.slingLastX = x;
        this.slingLastY = y;
        this.slingPullX = 0;
        this.slingPullY = 0;
        this.slingFine = !!(raw?.shiftKey || this.inp.shiftDown);
        this.slingDragging = false;
        this.slingCancel = false;
        this.slingCamLockX = this.camX;
        this.slingCamLockY = this.camY;
        this.slingCamLocked = true;
      } else {
        this.panPointerId = id;
        this.panStartX = x;
        this.panStartY = y;
        this.panLastX = x;
        this.panLastY = y;
        this.panMoved = 0;
      }
      return;
    }

    if (type === 'move') {
      if (id === this.slingPointerId) {
        if (raw && raw.pointerType === 'mouse' && (raw.buttons & 1) === 0) {
          this.cancelSlingDrag(false);
          return;
        }

        let dx = x - this.slingLastX;
        let dy = y - this.slingLastY;
        if (dx === 0 && raw && typeof raw.movementX === 'number' && (x <= 1 || x >= view.w - 1)) {
          dx = raw.movementX;
        }
        if (dy === 0 && raw && typeof raw.movementY === 'number' && (y <= 1 || y >= view.h - 1)) {
          dy = raw.movementY;
        }
        this.slingLastX = x;
        this.slingLastY = y;

        const fine = !!(raw?.shiftKey || this.inp.shiftDown);
        this.slingFine = fine;
        const sens = this.slingDragging && fine ? 0.25 : 1.0;
        this.slingPullX += dx * sens;
        this.slingPullY += dy * sens;

        const pullDist = Math.hypot(this.slingPullX, this.slingPullY);
        const isAirstrikeBeacon =
          this.sim.weapon === 'airstrike' &&
          !(this.sim.moveStyle === 'sling' && this.sim.slingLeapArmed && this.sim.slingLeapsLeft > 0);

        if (isAirstrikeBeacon) {
          if (pullDist >= 10) {
            const hit = this.screenRayZ0(x, y);
            if (hit) {
              const hw = this.sim.terrain.halfW;
              const tx = clamp(hit.x, -hw + 1.2, hw - 1.2);
              this.sim.targetX = tx;
              this.pendingTargetX = tx;
            }
          }
          return;
        }

        if (!this.slingDragging && pullDist >= 14) {
          this.slingDragging = true;
          this.sfx.uiTap(1.05, 0.22);
        }

        if (this.slingDragging) {
          const inCancelZone = this.hud.hitCancelZone(x, y);
          const inStartRing = pullDist < this.hud.innerCancelRadius();
          const nextCancel = inCancelZone || inStartRing;
          if (nextCancel !== this.slingCancel) {
            this.slingCancel = nextCancel;
            this.sfx.uiTap(nextCancel ? 0.78 : 1.14, 0.24);
            if (nextCancel) this.platform.vibrate('light');
          }
          if (!this.slingCancel) {
            const isMouse = !raw || raw.pointerType === 'mouse';
            const minPull = 14;
            const maxPull = isMouse
              ? clamp(Math.min(view.w, view.h) * 0.36, 235, 320)
              : clamp(Math.min(view.w, view.h) * 0.38, 155, 220);
            const launchX = -this.slingPullX;
            const launchY = this.slingPullY;
            const prevFacing = this.sim.activeWorm?.facing ?? this.slingAimCur.facing;
            const facing: 1 | -1 =
              Math.abs(launchX) < 6 ? prevFacing : launchX >= 0 ? 1 : -1;
            const rawAim = Math.atan2(launchY, Math.max(0.001, Math.abs(launchX)));
            const aim = clamp(rawAim, -1.22, 1.48);
            const t = clamp((pullDist - minPull) / (maxPull - minPull), 0, 1);
            const power = clamp(0.1 + 0.9 * Math.pow(t, 1.16), 0.1, 1.0);
            this.slingAimCur = { facing, aim, power };
          }
        }
        return;
      }

      if (id === this.panPointerId) {
        if (raw && raw.pointerType === 'mouse' && raw.buttons === 0) {
          this.panPointerId = null;
          return;
        }
        const dx = x - this.panLastX;
        const dy = y - this.panLastY;
        this.panLastX = x;
        this.panLastY = y;
        this.panMoved = Math.max(this.panMoved, Math.hypot(x - this.panStartX, y - this.panStartY));
        if (this.panMoved >= 6) {
          if (!this.panActive) {
            this.panActive = true;
            this.boomHoldT = 0;
            this.panX = this.camX;
            this.panY = this.camY;
          }
          const worldPerPx =
            (2 * Math.max(6, this.camZ) * Math.tan((TUNE.camFov * Math.PI) / 360)) / Math.max(1, view.h);
          const hw = this.sim.terrain.halfW;
          const wh = this.sim.terrain.worldH;
          this.panX = clamp(this.panX - dx * worldPerPx, -hw - 2, hw + 2);
          this.panY = clamp(this.panY + dy * worldPerPx, this.sim.waterY + 1.4, wh + 0.5);
        }
      }
    }
  }

  private onWorldTap(px: number, py: number): void {
    if (this.hud.crateOpen) {
      this.hud.toggleCrate(false);
      this.sfx.crateToggle(false);
      return;
    }
    if (!this.isHumanTurn()) return;

    const hit = this.screenRayZ0(px, py);
    if (!hit) return;

    const hw = this.sim.terrain.halfW;
    const wh = this.sim.terrain.worldH;

    if (this.sim.phase === 'retreat') {
      this.retreatGoalX = clamp(hit.x, -hw + 1.2, hw - 1.2);
      return;
    }

    if (this.sim.phase !== 'turn') return;

    const isLeapArmed =
      this.sim.moveStyle === 'sling' &&
      this.sim.slingLeapArmed &&
      this.sim.slingLeapsLeft > 0;

    if (this.sim.weapon === 'airstrike' && !isLeapArmed) {
      const tx = clamp(hit.x, -hw + 1.2, hw - 1.2);
      this.pendingTargetX = tx;
      this.sim.targetX = tx;
      this.beaconFocusT = 0.9;
      const surfY = Math.max(this.sim.waterY, this.sim.terrain.surfaceY(tx));
      fxRing(V3(tx, surfY + 0.12, 0.35), 0xff5842, 1.45, { billboard: true, life: 0.32, width: 0.22, bright: 2.2 });
      fxSparks(V3(tx, surfY + 0.35, 0.35), 0xffd866, 8, 3.6, { life: 0.32, hot: true });
      this.sfx.beaconLock();
      return;
    }

    if ((this.sim.weapon === 'girder' || this.sim.weapon === 'teleport') && !isLeapArmed) {
      const tx = clamp(hit.x, -hw + 1.2, hw - 1.2);
      const ty = clamp(hit.y, this.sim.waterY + 0.65, wh + 1.5);
      this.pendingTargetX = tx;
      this.pendingTargetY = ty;
      this.sim.targetX = tx;
      this.sim.targetY = ty;
      const valid =
        this.sim.weapon === 'girder'
          ? this.sim.canPlaceCurrentGirder()
          : this.sim.canTeleportCurrent();
      fxRing(V3(tx, ty, 0.36), valid ? 0x62f58a : 0xff5242, 1.15, {
        billboard: true,
        life: 0.3,
        width: 0.18,
        bright: 2.2,
      });
      this.sfx.uiTap(valid ? 1.32 : 0.72, 0.28);
      return;
    }

    if (this.sim.moveStyle === 'tap') {
      const aw = this.sim.activeWorm;
      if (aw && aw.alive && !aw.jetpack) {
        const goalX = clamp(hit.x, -hw + 1.2, hw - 1.2);
        this.pendingTapMoveX = goalX;
        const surfY = Math.max(this.sim.waterY, this.sim.terrain.surfaceY(goalX));
        fxRing(V3(goalX, surfY + 0.12, 0.3), 0x72f59d, 0.85, {
          billboard: true,
          life: 0.28,
          width: 0.16,
          bright: 1.9,
        });
        this.sfx.uiTap(1.38, 0.28);
      }
      return;
    }

    // 经典百战天虫模式：拖拽平移看完整场后，轻点空白屏幕即可将镜头顺滑拉回当前行动角色
    if (this.panActive) {
      this.panActive = false;
      this.sfx.uiTap(1.12, 0.18);
    }
  }

  private screenRayZ0(px: number, py: number): { x: number; y: number } | null {
    const ndc = V3(
      (px / Math.max(1, view.w)) * 2 - 1,
      -(py / Math.max(1, view.h)) * 2 + 1,
      0.5,
    ).unproject(camera);
    const dir = ndc.sub(camera.position).normalize();
    if (Math.abs(dir.z) < 1e-4) return null;
    const t = -camera.position.z / dir.z;
    if (t <= 0) return null;
    return { x: camera.position.x + dir.x * t, y: camera.position.y + dir.y * t };
  }

  private buildSlingVisual(): SlingPullVisual | undefined {
    if (!this.slingDragging) return undefined;
    const { facing, aim, power } = this.slingAimCur;
    const distM = 0.45 + power * 1.65;
    return {
      active: true,
      cancel: this.slingCancel,
      pullRatio: power,
      pullWorldDx: -facing * Math.cos(aim) * distM,
      pullWorldDy: -Math.sin(aim) * distM,
    };
  }

  private buildPlayerIntent(dt: number): TurnIntent | null {
    if (!this.isHumanTurn()) return null;

    const sim = this.sim;
    const it = emptyIntent();
    const w = sim.activeWorm;
    if (!w || !w.alive) return it;

    if (sim.phase === 'retreat') {
      let mx = this.inp.stickX;
      if (Math.abs(mx) > 0.08) {
        this.retreatGoalX = null;
      } else if (this.retreatGoalX !== null) {
        const diff = this.retreatGoalX - w.x;
        if (Math.abs(diff) > 0.22) mx = diff > 0 ? 1 : -1;
        else this.retreatGoalX = null;
      }
      it.moveX = mx;
      it.aimY = w.jetpack ? (this.inp.stickY || this.inp.aimKeyY) : 0;
      it.jump = this.inp.jumpPressed;
      it.backflip = this.inp.backflipPressed;
      if (this.pendingEndTurn || this.inp.endTurnPressed) {
        this.pendingEndTurn = false;
        it.endTurn = true;
      }
      // 暴走自爆鸡跑动期间：按开火键立即手动引爆！
      if (sim.projs.some(p => p.kind === 'sheep' && p.ownerId === w.id)) {
        if (this.inp.firePressed || this.inp.fireReleased) {
          it.fireRelease = true;
          it.firePower = 1;
        }
      }
      return it;
    }

    if (sim.phase !== 'turn') {
      this.oscChargeActive = false;
      return it;
    }

    if (this.pendingDirectAim) {
      it.aimDirect = this.pendingDirectAim;
      this.pendingDirectAim = null;
    }

    if (this.pendingCancelCharge || this.inp.fireCanceled) {
      this.pendingCancelCharge = false;
      this.oscChargeActive = false;
      it.cancelCharge = true;
      it.charging = false;
      return it;
    }

    if (this.pendingEndTurn || this.inp.endTurnPressed) {
      this.pendingEndTurn = false;
      this.oscChargeActive = false;
      it.endTurn = true;
      return it;
    }
    if (this.pendingToggleLeap) {
      this.pendingToggleLeap = false;
      it.toggleLeap = true;
    }
    if (this.pendingActivateGadget || this.inp.gadgetPressed) {
      this.pendingActivateGadget = false;
      it.activateGadget = true;
    }
    if (sim.playRule === 'cards') {
      const slot = this.pendingCardSlot ?? this.inp.pickedCardSlot;
      this.pendingCardSlot = null;
      if (slot !== null && slot >= 0 && slot < sim.cardHand.length) {
        it.pickCardIdx = slot;
        this.chargeHoldPower = 0;
        if (this.oscChargeActive) {
          this.oscChargeActive = false;
          it.cancelCharge = true;
        }
      }
    }

    if (sim.playRule !== 'cards') {
      if (sim.scavengeMode && this.inp.pickedHotbarIdx !== null) {
        const hb = sim.getTeamHotbar(sim.activeTeam);
        const slotWep = hb[this.inp.pickedHotbarIdx];
        if (slotWep && sim.canUse(sim.activeTeam, slotWep)) {
          it.selectWeapon = slotWep;
          this.chargeHoldPower = 0;
          if (this.oscChargeActive) {
            this.oscChargeActive = false;
            it.cancelCharge = true;
          }
          this.sfx.equip(1.22);
        }
      } else if (this.inp.pickedWeapon && sim.canUse(sim.activeTeam, this.inp.pickedWeapon)) {
        it.selectWeapon = this.inp.pickedWeapon;
        this.chargeHoldPower = 0;
        if (this.oscChargeActive) {
          this.oscChargeActive = false;
          it.cancelCharge = true;
        }
      } else if (this.inp.weaponStep !== 0) {
        const list: WeaponId[] = sim.scavengeMode
          ? sim.getTeamHotbar(sim.activeTeam).filter((w): w is WeaponId => !!w && sim.canUse(sim.activeTeam, w))
          : [...WEAPON_IDS];
        if (list.length > 0) {
          const curIdx = Math.max(0, list.indexOf(sim.weapon));
          for (let step = 1; step <= list.length; step++) {
            const idx = (curIdx + this.inp.weaponStep * step + list.length * 2) % list.length;
            const cand = list[idx];
            if (sim.canUse(sim.activeTeam, cand)) {
              it.selectWeapon = cand;
              this.chargeHoldPower = 0;
              if (this.oscChargeActive) {
                this.oscChargeActive = false;
                it.cancelCharge = true;
              }
              this.sfx.equip(1.2);
              break;
            }
          }
        }
      }
    }

    const activeWeapon = it.selectWeapon ?? sim.weapon;

    if (this.inp.cycleOptionPressed) {
      it.cycleOption = true;
      this.sfx.equip(1.38);
    }

    if (this.pendingTapMoveX !== null) {
      it.tapMoveX = this.pendingTapMoveX;
      this.pendingTapMoveX = null;
    }

    if (this.pendingSlingFire) {
      const shot = this.pendingSlingFire;
      this.pendingSlingFire = null;
      it.slingAim = shot;
      it.charging = false;
      if (
        activeWeapon === 'jetpack' &&
        !(sim.moveStyle === 'sling' && sim.slingLeapArmed && sim.slingLeapsLeft > 0)
      ) {
        it.toggleJet = true;
      } else {
        it.fireRelease = true;
        it.firePower = shot.power;
      }
      return it;
    }

    if (this.slingDragging) {
      if (!this.slingCancel) {
        it.slingAim = { ...this.slingAimCur };
        it.charging = true;
        it.firePower = this.slingAimCur.power;
      } else {
        it.charging = false;
      }
      return it;
    }

    if (activeWeapon === 'airstrike' && !w.jetpack && !w.rope?.active) {
      if (this.pendingTargetX !== null) {
        it.targetX = this.pendingTargetX;
      }
      // 空投雨也保留左右走位微调（点空白地面即可锁定位标）
      it.moveX = this.inp.stickX;
      it.aimY = 0;
    } else if ((activeWeapon === 'girder' || activeWeapon === 'teleport') && !w.jetpack && !w.rope?.active) {
      if (this.pendingTargetX !== null) it.targetX = this.pendingTargetX;
      if (this.pendingTargetY !== null) it.targetY = this.pendingTargetY;
      // 钢梁/瞬移：点击屏幕精确定位，也支持摇杆/方向键微调光标
      it.moveX = this.inp.stickX;
      it.aimY = this.inp.stickY || this.inp.aimKeyY;
    } else if (w.jetpack || w.rope?.active) {
      it.moveX = this.inp.stickX;
      it.aimY = this.inp.stickY || this.inp.aimKeyY;
    } else {
      it.moveX = this.inp.stickX;
      it.aimY = this.inp.aimKeyY;
    }
    this.pendingTargetX = null;
    this.pendingTargetY = null;

    it.jump = this.inp.jumpPressed;
    it.backflip = this.inp.backflipPressed;

    const isLeapMode =
      sim.moveStyle === 'sling' && sim.slingLeapArmed && sim.slingLeapsLeft > 0;
    const spec = WEAPONS[activeWeapon];
    const cancelHover = !!this.inp.stick.fireCancel;
    const airDropReady =
      (w.jetpack || !!w.rope?.active || !!w.parachute) && JETPACK_DROP_WEAPONS.has(activeWeapon);

    if ((spec.charge && !airDropReady) || isLeapMode) {
      if (this.inp.fireDown) {
        if (!this.oscChargeActive) {
          this.oscChargeActive = true;
          this.oscChargeVal = CHARGE_MIN;
          this.panActive = false;
          this.turnLocateT = 0;
        } else if (!cancelHover) {
          this.oscChargeVal = Math.min(1.0, this.oscChargeVal + CHARGE_RATE * dt);
        }
        this.chargeHoldPower = this.oscChargeVal;
        if (cancelHover) {
          it.cancelCharge = true;
          it.charging = false;
        } else if (this.oscChargeVal >= 1.0) {
          // 百战天虫经典原版规则：单向蓄满 100% 立即自动发射并锁止开火键防连发
          this.lastWormPower.set(w.id, 1.0);
          this.lastTeamPower[sim.activeTeam] = 1.0;
          this.oscChargeActive = false;
          this.chargeHoldPower = 0;
          it.charging = false;
          it.fireRelease = true;
          it.firePower = 1.0;
          this.inp.latchFire();
        } else {
          it.charging = true;
          it.chargeLevel = this.oscChargeVal;
        }
      } else if (this.inp.fireReleased && this.oscChargeActive) {
        const shotPow = clamp(this.oscChargeVal, CHARGE_MIN, 1.0);
        this.lastWormPower.set(w.id, shotPow);
        this.lastTeamPower[sim.activeTeam] = shotPow;
        this.oscChargeActive = false;
        this.chargeHoldPower = 0;
        it.charging = false;
        it.fireRelease = true;
        it.firePower = shotPow;
      }
    } else if (activeWeapon === 'jetpack') {
      if (this.inp.firePressed) {
        it.toggleJet = true;
      }
    } else {
      // 非蓄力道具（钩绳/钢梁/钻地机/传送/降落伞/猎枪/雷管/近战/空袭/空中投弹）按下即零延迟触发！
      if (this.inp.firePressed) {
        it.fireRelease = true;
        it.firePower = 1;
      }
    }

    return it;
  }

  private triggerResultPrimaryAction(): void {
    if (this.onlineMatch) {
      const myTeam = this.onlineMatch.info.myTeam;
      this.onlineMatch.rematchVotes[myTeam] = true;
      if (this.lastReward) {
        this.lastReward.rematchVoted = true;
      }
      this.net.voteRematch();
      return;
    }
    const sim = this.sim;
    if (sim?.stage) {
      if (sim.winner === 0 && sim.stage.id < CAMPAIGN_STAGES.length) {
        this.startCampaignStage(sim.stage.id + 1);
      } else {
        this.startCampaignStage(sim.stage.id);
      }
    } else if (this.activeBrawlMutators.length > 0) {
      this.openSlotMachine();
    } else {
      this.start(Math.floor(1 + Math.random() * 999999));
    }
  }

  /** 对局真正完赛后统一入账悬赏进度、落水赏金、复刷衰减赏金与奖杯（彻底封堵中途退出与乱斗无限刷币漏洞！） */
  private settleMatchRewards(sim: Sim): ResultRewardView {
    const myTeam = this.myTeam();
    const isOnline = !!this.onlineMatch;
    const won = sim.winner === myTeam;
    // 仅在获胜或至少对敌方造成实质伤害后才累计悬赏进度，杜绝「开 4 炮空枪送死」刷战令！
    if (won || this.matchDamageDealt >= 35) {
      this.save.questProg.fire_shots = (this.save.questProg.fire_shots ?? 0) + this.matchShotsFired;
      this.save.questProg.deal_damage = (this.save.questProg.deal_damage ?? 0) + this.matchDamageDealt;
      this.save.questProg.drown_geese = (this.save.questProg.drown_geese ?? 0) + this.matchGeeseDrowned;
    }

    const matchLoot = won ? sim.coinsEarnedInMatch : Math.round(sim.coinsEarnedInMatch * 0.35);
    this.save.coins += matchLoot;

    const todayIdx = Math.floor(Date.now() / 86400000);
    if (this.save.brawlWinsDay !== todayIdx) {
      this.save.brawlWinsDay = todayIdx;
      this.save.brawlWinsCount = 0;
    }
    const brawlWins = this.save.brawlWinsCount ?? 0;
    const brawlFull = brawlWins < 3;
    const tokensAdded = won
      ? isOnline
        ? brawlFull
          ? 50
          : 22
        : this.save.eventMode === 'brawl'
          ? brawlFull
            ? 45
            : 18
          : 35
      : this.matchDamageDealt >= 35
        ? 8
        : 0;
    this.save.passTokens += tokensAdded;

    if (won) {
      this.save.questProg.win_battles = (this.save.questProg.win_battles ?? 0) + 1;
    }
    const dailyChestAwarded = won ? recordDailyWin(this.save) : false;
    // 本局免费试嘲用完自动清零
    if (this.save.trialEmoteId) {
      this.save.trialEmoteId = null;
    }

    if (sim.stage) {
      if (sim.winner === 0) {
        const stars = sim.computeCampaignStars();
        const prevStars = this.save.stageStars[sim.stage.id] ?? 0;
        const firstClear = prevStars === 0;
        const deltaStars = Math.max(0, stars - prevStars);
        const clearCoins = firstClear
          ? sim.stage.rewardCoins + sim.stage.firstClearBonus
          : Math.round(sim.stage.rewardCoins * 0.4);
        const trophiesAdded = firstClear
          ? stars * 25 + (this.save.eventMode === 'boss' ? 15 : 0)
          : Math.max(8, deltaStars * 25 + 8);

        this.save.coins += clearCoins;
        this.save.trophies += trophiesAdded;
        this.save.stageStars[sim.stage.id] = Math.max(prevStars, stars);
        if (firstClear && sim.stage.geese.some(g => g.isBoss)) {
          this.save.chests += 1;
        }
        if (sim.stage.id >= this.save.unlockedStage && sim.stage.id < CAMPAIGN_STAGES.length) {
          this.save.unlockedStage = sim.stage.id + 1;
          this.save.selectedStage = sim.stage.id + 1;
        }
        writeSave(this.save);
        return {
          stars,
          coinsAdded: clearCoins + matchLoot,
          trophiesAdded,
          tokensAdded,
          firstClear,
          hasNextStage: sim.stage.id < CAMPAIGN_STAGES.length,
          dailyChestAwarded,
        };
      }
      writeSave(this.save);
      const canRevive = !this.pveReviveUsed && sim.worms.some(w => w.team === 0 && !w.alive);
      return {
        stars: 0,
        coinsAdded: matchLoot,
        trophiesAdded: 0,
        tokensAdded,
        firstClear: false,
        hasNextStage: false,
        iaaAction: canRevive
          ? {
              kind: 'pve_revive',
              label: '看广告 · 复活 1 只肥鸭续战',
              subLabel: '保留敌方剩余血量与弹坑，一炮翻盘!',
            }
          : null,
      };
    }

    // 联机对战 / 排位赛 / 每日轮换 / 乱斗模式结算（严格 100% 公平竞技红线）
    const qMode: ResultRewardView['queueMode'] =
      this.onlineMatch?.info.queueMode ?? this.localMatchQueueMode ?? undefined;
    const isRankedMatch = qMode === 'ranked';
    const bonus = won ? (brawlFull ? (isOnline ? 95 : 85) : 32) : 0;
    // 职业生涯荣誉之路奖杯仅作正向里程碑成长（与排位段位 RP 彻底解耦）
    const trophiesAdded = won ? (brawlFull ? (isOnline ? 32 : 30) : 12) : 0;
    this.lastPvpLostTrophies = 0;
    this.lastPvpLostStreak = 0;
    this.lastPvpLostRp = 0;

    // 获取权威排位结算结果（联机用服务端下发，离线排位演示本地试算）
    let rankedSettle: RankedSettleResult | null = this.lastRankedSettle;
    if (!rankedSettle && isRankedMatch && !isOnline) {
      const myWorms = sim.worms.filter(w => w.team === myTeam);
      const myDmg = myWorms.reduce((sum, w) => sum + w.damageDealt, 0);
      const oppDead = sim.worms.filter(w => w.team !== myTeam && !w.alive).length;
      const beforeRp = this.save.rankedRp ?? 0;
      const calc = calcRankedDelta({
        rp: beforeRp,
        oppRp: beforeRp,
        outcome: sim.winner === 2 ? 'draw' : won ? 'win' : 'loss',
        streakBefore: this.save.rankedStreak ?? 0,
        shieldUsedTiers: this.save.rankedShieldUsed ?? {},
        myDamage: myDmg,
        myKills: oppDead,
        gadgetsTriggered: sim.gadgetsTriggeredByTeam[myTeam],
        roundsPlayed: sim.round,
      });
      this.save.rankedRp = calc.rpAfter;
      this.save.rankedPeakRp = Math.max(this.save.rankedPeakRp ?? 0, calc.rpAfter);
      this.save.rankedStreak = calc.streakAfter;
      this.save.rankedMaxStreak = Math.max(this.save.rankedMaxStreak ?? 0, calc.streakAfter);
      this.save.rankedGames = (this.save.rankedGames ?? 0) + 1;
      if (won) this.save.rankedWins = (this.save.rankedWins ?? 0) + 1;
      if (calc.shieldConsumedTier) {
        this.save.rankedShieldUsed = {
          ...(this.save.rankedShieldUsed ?? {}),
          [calc.shieldConsumedTier]: true,
        };
      }
      rankedSettle = calc;
    }

    if (won) {
      this.save.brawlWinsCount = brawlWins + 1;
      if (isOnline) this.save.winStreak = (this.save.winStreak ?? 0) + 1;
    } else if ((isOnline || isRankedMatch) && sim.winner !== 2) {
      this.lastPvpLostStreak = this.save.winStreak ?? 0;
      this.save.winStreak = 0;
      if (rankedSettle && rankedSettle.rpDelta < 0) {
        this.lastPvpLostRp = -rankedSettle.rpDelta;
      }
    }
    this.save.coins += bonus;
    this.save.trophies += trophiesAdded;
    writeSave(this.save);
    if (isOnline) {
      this.net.syncProfile();
    }
    let iaaAction: ResultRewardView['iaaAction'] = null;
    if ((isOnline || isRankedMatch) && won && canUseAdDouble(this.save)) {
      const rem = DAILY_AD_DOUBLE_MAX - (this.save.dailyAdDoubleUsed ?? 0);
      // 公平竞技红线：广告双倍仅翻倍金币与战令章，绝不翻倍排位 RP 或段位杯！
      iaaAction = {
        kind: 'pvp_double',
        label: '看广告 · 金币 & 战令章双倍!',
        subLabel: `额外 +${bonus + matchLoot}币 +${tokensAdded}章 (绝不翻倍排位分 · 剩 ${rem}/${DAILY_AD_DOUBLE_MAX})`,
      };
    } else if (
      (isOnline || isRankedMatch) &&
      !won &&
      sim.winner !== 2 &&
      this.lastPvpLostRp > 0 &&
      canUseAdShield(this.save)
    ) {
      const rem = DAILY_AD_SHIELD_MAX - (this.save.dailyAdShieldUsed ?? 0);
      iaaAction = {
        kind: 'pvp_shield',
        label: '看广告 · 本局排位保星护航!',
        subLabel: `返还本局 -${this.lastPvpLostRp} RP (大师以上禁用 · 今日剩 ${rem}/${DAILY_AD_SHIELD_MAX} 次)`,
      };
    }
    return {
      stars: won ? 3 : 0,
      coinsAdded: bonus + matchLoot,
      trophiesAdded,
      tokensAdded,
      firstClear: false,
      hasNextStage: false,
      myTeam,
      isOnline,
      rematchVoted: this.onlineMatch ? this.onlineMatch.rematchVotes[myTeam] : false,
      iaaAction,
      dailyChestAwarded,
      rankedSettle,
      queueMode: qMode,
    };
  }

  /** 执行结算页公平 IAA 激励操作：大师以下败局保星、胜局金币战令双倍（绝不加 RP）、PVE 复活 1 只肥鸭 */
  private handleResultIaaAction(): void {
    const rw = this.lastReward;
    const iaa = rw?.iaaAction;
    if (!rw || !iaa || iaa.used) return;
    if (iaa.kind === 'pvp_shield') {
      if (!canUseAdShield(this.save)) return;
      AD.showRewarded('pvp_shield', '排位保星护航', '返还本局扣除的排位分（大师及以上禁用）').then(res => {
        if (!res.completed || !this.lastReward?.iaaAction) return;
        syncDailyCounters(this.save);
        this.save.dailyAdShieldUsed = (this.save.dailyAdShieldUsed ?? 0) + 1;
        this.save.rankedRp = (this.save.rankedRp ?? 0) + this.lastPvpLostRp;
        if (this.lastReward.rankedSettle) {
          this.lastReward.rankedSettle.rpAfter += this.lastPvpLostRp;
          this.lastReward.rankedSettle.rpDelta = 0;
          this.lastReward.rankedSettle.braveReasons = [
            ...this.lastReward.rankedSettle.braveReasons,
            '广告保星返还',
          ];
        }
        this.lastReward.iaaAction.used = true;
        this.lastReward.iaaAction.subLabel = '本局排位分已全额返还!';
        writeSave(this.save);
        this.net.syncProfile();
        this.sfx.uiReward(true);
        this.say('排位保星成功!', '本局未扣排位分，继续冲击更高段位!', 2.0, '#7ef59a');
      });
    } else if (iaa.kind === 'pvp_double') {
      AD.showRewarded('pvp_double', '金币 & 战令章双倍领取', '本局金币与战令章立即翻倍（公平竞技绝不翻倍排位分）').then(res => {
        if (!res.completed || !this.lastReward?.iaaAction) return;
        syncDailyCounters(this.save);
        this.save.dailyAdDoubleUsed = (this.save.dailyAdDoubleUsed ?? 0) + 1;
        this.save.coins += this.lastReward.coinsAdded;
        this.save.passTokens += this.lastReward.tokensAdded ?? 0;
        this.lastReward.coinsAdded *= 2;
        this.lastReward.tokensAdded = (this.lastReward.tokensAdded ?? 0) * 2;
        this.lastReward.iaaAction.used = true;
        this.lastReward.iaaAction.subLabel = '双倍金币与战令章已入账!';
        writeSave(this.save);
        this.net.syncProfile();
        this.sfx.uiReward(true);
      });
    } else if (iaa.kind === 'pve_revive' && this.sim) {
      AD.showRewarded('pve_revive', '复活 1 只肥鸭重返战场', '保留敌方剩余血量与全部弹坑，立刻反击').then(res => {
        if (!res.completed || !this.sim) return;
        if (this.sim.reviveOneUnit(0)) {
          this.pveReviveUsed = true;
          this.endT = -1;
          this.lastReward = undefined;
          this.result.hide();
          this.hud.on = true;
          this.sfx.uiReward(true);
          this.say('肥鸭复活归队!', '趁敌方残血一炮翻盘!', 2.0, '#7ef59a');
        }
      });
    }
  }

  /** 在战场上同步播放指定角色的 3D 嘲讽动作 + 卡通漫画气泡 + 魔性鸭鹅配音 */
  private playBattleEmote(wormId: number, emoteId: EmoteId): void {
    const actor = this.actors.get(wormId);
    actor?.triggerEmote(emoteId);
    this.hud.showEmoteBubble(wormId, emoteId);
    this.sfx.emote(emoteId);
  }

  /** 渲染 Web 端模拟激励视频演示覆盖层（微信正式配置流量主 adUnitId 后自动切原生视频） */
  private drawAdOverlay(): void {
    const ov = AD.getOverlay();
    if (!ov.active) {
      this.qAdOverlay.hide();
      return;
    }
    const vp = makeUiViewport(this.L.w, this.L.h);
    const remSec = Math.max(0, Math.ceil(ov.duration - ov.elapsed));
    const prog = Math.min(1, ov.elapsed / Math.max(0.1, ov.duration));
    this.qAdOverlay.place(
      this.L,
      vp,
      318,
      244,
      900,
      536,
      0.5,
      0.5,
      `adOv|${ov.title}|${Math.round(prog * 30)}`,
      ctx => {
        drawSkewPanel(ctx, 14, 14, 872, 504, {
          skew: -0.02,
          topCol: '#182b5c',
          botCol: '#0b1433',
          lipCol: '#05091a',
          lipH: 10,
          borderW: 5.5,
          radius: 20,
          bevel: 8,
          glowCol: '#38e8ff',
        });
        drawBrawlEmoteIcon(ctx, 'ad_video', 450, 128, 128);
        drawBrawlText(ctx, ov.title, 450, 232, {
          size: 34,
          color: '#ffe94a',
          strokeW: 8.5,
          maxWidth: 800,
        });
        drawBrawlText(ctx, ov.subtitle, 450, 286, {
          size: 23,
          color: '#dceeff',
          strokeW: 6,
          maxWidth: 780,
        });
        drawBrawlProgressBar(ctx, 110, 344, 680, 38, prog, BS_GREEN_TOP, BS_GREEN_BOT, -0.10);
        drawBrawlText(
          ctx,
          remSec > 0 ? `激励视频模拟演示中… ${remSec} 秒后自动发奖` : '奖励已发放!',
          450,
          363,
          { size: 22, color: '#ffffff', strokeW: 6 },
        );
        drawBrawlText(ctx, '微信正式版将自动拉起 wx.createRewardedVideoAd 原生广告', 450, 444, {
          size: 19,
          color: '#88c4ff',
          strokeW: 4.8,
        });
      },
    );
  }

  private buildHudOnlineInfo() {
    if (!this.onlineMatch) return undefined;
    const myTeam = this.onlineMatch.info.myTeam;
    const opp = this.onlineMatch.info.players[myTeam === 0 ? 1 : 0];
    return {
      pingMs: this.net.pingMs,
      roomCode: this.onlineMatch.info.roomCode,
      oppName: opp.nick,
      peerOnline: this.onlineMatch.peerOnline,
      aiTakeover: this.onlineMatch.aiTakeover,
    };
  }

  // ---------------------------------------------------------------- 主帧循环
  private frame(dt: number, rdt: number): void {
    const sim = this.sim;
    if (!sim) return;
    AD.tick(rdt);
    this.drawAdOverlay();

    syncSim();
    const stickVertOk = !!(
      sim.activeWorm &&
      sim.activeWorm.alive &&
      (sim.activeWorm.jetpack ||
        sim.activeWorm.rope?.active ||
        (sim.phase === 'turn' && (sim.weapon === 'girder' || sim.weapon === 'teleport')))
    );
    this.inp.poll(this.hud.stickSize * 0.5, stickVertOk);

    if (this.inp.lookPressed && !this.hud.paused) {
      const p = cycleRenderLook();
      this.sfx.uiTap(1.08, 0.4);
      if (this.appScreen === 'play') {
        this.say(`画风：${p.label}`, p.desc, 1.8, '#ffe978', true);
      }
    }

    if (this.inp.galleryPressed && !this.hud.paused && !this.onlineMatch) {
      if (this.appScreen === 'gallery') {
        this.openLobby();
      } else {
        this.openGallery();
      }
      return;
    }

    if (this.appScreen === 'gallery') {
      this.hud.on = false;
      this.result.hide();
      this.aimGuide.root.visible = false;
      this.setWorldArenaVisible(false);
      const aspect = view.w / Math.max(1, view.h);
      const fitAspect = Math.max(1, (16 / 9) / Math.max(0.8, aspect));
      this.camX = 0;
      this.camY = 35.62;
      this.camZ = 6.28 * fitAspect;
      CAM.fov = 34;
      CAM.look.set(0, 35.62, 0);
      CAM.base.set(0, 35.84, this.camZ);
      this.syncCameraMatrixNow();
      this.gallery.draw(rdt, clock.rtime);
      GRADE.dofAmt = 0.0;
      GRADE.sscsAmt = 0.66;
      GRADE.godRayAmt = 0.0;
      GRADE.skyDepth = 18.0;
      GRADE.flash = Math.max(0, GRADE.flash - rdt * 2.4);
      if (this.inp.escapePressed) {
        this.openLobby();
      }
      return;
    }

    if (this.appScreen !== 'play') {
      this.hud.on = false;
      this.result.hide();
      this.aimGuide.root.visible = false;
      this.setWorldArenaVisible(false);
      this.plaza.root.visible = true;

      const focus = this.lobby.plazaFocus;
      const previewHero = focus === 'brawlers' ? this.lobby.inspectHeroId : this.save.captainId;
      this.plaza.showGravePreview = focus === 'brawlers' && this.lobby.wardrobeTab === 'graves';
      this.plaza.syncRoster(this.save, previewHero);
      this.plaza.update(rdt, clock.rtime, focus);

      const camTgt = this.computePlazaCameraTarget(focus);
      this.camX = damp(this.camX, camTgt.lookX, 8.5, rdt);
      this.camY = damp(this.camY, camTgt.lookY, 8.5, rdt);
      this.camZ = damp(this.camZ, camTgt.distZ, 8.5, rdt);
      CAM.fov = 30;
      CAM.look.set(this.camX, this.camY, 0.25);
      CAM.base.set(this.camX, this.camY + (camTgt.baseY - camTgt.lookY), this.camZ);
      this.syncCameraMatrixNow();

      this.lobby.draw(this.save, rdt, clock.rtime, {
        opened: this.plaza.chestOpened,
        tapCount: this.plaza.chestTapCount,
        maxTaps: this.plaza.chestMaxTaps,
        lastUpgraded: this.plaza.chestLastUpgraded,
        visualTier: this.plaza.chestVisualTier,
        result: this.plaza.chestResult,
      });
      if (focus === 'brawlers' || focus === 'chest') {
        GRADE.dofFocus = this.camZ - 0.52;
        GRADE.dofRange = 2.60;
        GRADE.dofAmt = 0.0;
        GRADE.sscsAmt = 0.68;
        GRADE.godRayAmt = 0.0;
        GRADE.skyDepth = 10.0;
      } else {
        GRADE.dofFocus = this.camZ - 0.35;
        GRADE.dofRange = 3.10;
        GRADE.dofAmt = focus === 'home' ? 0.52 : 0.42;
        GRADE.sscsAmt = 0.74;
        GRADE.godRayAmt = focus === 'home' ? 0.14 : 0.10;
        GRADE.godRayUv.set(0.16, 0.86);
        GRADE.godRayCol.setHex(0xffe6a6);
        GRADE.skyDepth = this.camZ + 14.5;
      }
      GRADE.flash = Math.max(0, GRADE.flash - rdt * 2.4);
      if (this.inp.escapePressed && this.lobby.mode !== 'home') {
        if (this.lobby.mode !== 'chest' || this.plaza.chestOpened) {
          this.lobby.setMode('home');
        }
      } else if (this.inp.restartPressed && this.lobby.mode === 'home') {
        this.launchSelectedLobbyBattle();
      }
      return;
    }

    // 暂停状态：单机冻结物理模拟，联机则保持后台世界外推平滑同步
    if (this.hud.paused) {
      if (this.inp.escapePressed) {
        this.setPaused(false);
        return;
      }
      if (this.onlineMatch) {
        sim.stepClientSmoothing(dt);
        if (sim.terrain.version !== this.lastTerrainVer) {
          this.lastTerrainVer = sim.terrain.version;
          this.arenaView.rebuildTerrain(sim.terrain);
        }
        this.syncActors(dt);
        this.syncProjectiles(dt);
        this.arenaView.sync(sim, clock.time, this.camX, this.camY);
      }
      this.hud.on = true;
      this.hud.draw(sim, rdt, clock.rtime, {
        stickX: 0,
        stickY: 0,
        fireDown: false,
        isHumanTurn: this.isHumanTurn(),
        myTeam: this.myTeam(),
        onlineInfo: this.buildHudOnlineInfo(),
      });
      return;
    }

    if (this.endT < 0) {
      if (this.inp.escapePressed) {
        if (this.oscChargeActive || this.inp.fireDown) {
          this.cancelActiveCharge(true);
        } else if (this.hud.crateOpen) {
          this.hud.toggleCrate(false);
          this.sfx.crateToggle(false);
        } else if (this.slingPointerId !== null) {
          this.cancelSlingDrag(true);
        } else {
          this.setPaused(true);
          return;
        }
      }
      if (this.inp.crateTogglePressed && this.isHumanTurn()) {
        this.hud.toggleCrate();
        this.sfx.crateToggle(this.hud.crateOpen);
      }
      if (this.inp.overviewTogglePressed) {
        this.setOverview(!this.overviewOn);
      }
      if (this.inp.recenterPressed) {
        this.panActive = false;
        this.overviewOn = false;
        this.hud.overviewOn = false;
        this.customCamZ = 0;
        this.turnLocateT = Math.max(this.turnLocateT, 2.4);
        this.sfx.uiTap(1.26, 0.24);
      }
      if (!this.onlineMatch) {
        if (this.inp.modeTogglePressed && !sim.stage) {
          this.setHotseat(this.humanMode !== 'hotseat');
        }
        if (!sim.stage && sim.mutators.size === 0) {
          if (this.inp.cycleSpeciesPressed) this.cycleSpecies();
          if (this.inp.cycleMovePressed) this.cycleMoveStyle();
          if (this.inp.cycleRulePressed) this.cyclePlayRule();
        }
      }
      if (this.inp.hasActiveControl()) {
        this.panActive = false;
        this.turnLocateT = 0;
      }
      if (this.turnLocateT > 0) {
        this.turnLocateT = Math.max(0, this.turnLocateT - rdt);
      }
    } else if (this.endT > 0.9 && this.inp.restartPressed) {
      this.sfx.uiTap(1.2, 0.55);
      this.triggerResultPrimaryAction();
      return;
    }

    if (this.onlineMatch) {
      const onlineIntent = this.buildPlayerIntent(dt);
      if (onlineIntent && this.isHumanTurn() && sim.phase === 'turn') {
        if (onlineIntent.selectWeapon && sim.canUse(sim.activeTeam, onlineIntent.selectWeapon)) {
          sim.weapon = onlineIntent.selectWeapon;
        }
        if (onlineIntent.charging !== undefined) {
          sim.charging = onlineIntent.charging;
          if (onlineIntent.chargeLevel !== undefined) {
            sim.charge = onlineIntent.chargeLevel;
          }
        }
      }
      this.sendOnlineIntentIfNeeded(onlineIntent);
      sim.stepClientSmoothing(dt, onlineIntent, this.isHumanTurn());
    } else {
      const subSteps = dt > 1 / 32 ? 2 : 1;
      const subDt = dt / subSteps;
      const firstIntent = this.buildPlayerIntent(dt);
      for (let i = 0; i < subSteps; i++) {
        const evs = sim.step(subDt, firstIntent);
        this.handleEvents(evs);
        if (firstIntent) {
          firstIntent.jump = false;
          firstIntent.backflip = false;
          firstIntent.fireRelease = false;
          firstIntent.cancelCharge = false;
          firstIntent.cycleOption = false;
          firstIntent.toggleJet = false;
          firstIntent.toggleLeap = false;
          firstIntent.endTurn = false;
          firstIntent.activateGadget = false;
          firstIntent.tapMoveX = undefined;
          firstIntent.pickCardIdx = undefined;
          firstIntent.selectWeapon = undefined;
        }
      }
    }

    if (sim.terrain.version !== this.lastTerrainVer) {
      this.lastTerrainVer = sim.terrain.version;
      this.arenaView.rebuildTerrain(sim.terrain);
    }

    if (sim.phase === 'turn' && sim.turnTimer > 0 && sim.turnTimer <= 5.0) {
      const sec = Math.ceil(sim.turnTimer);
      if (sec !== this.lastCountdownSec) {
        this.lastCountdownSec = sec;
        this.sfx.countdownTick(sec);
      }
    } else {
      this.lastCountdownSec = -1;
    }

    const aw = sim.activeWorm;
    const jetOn = !!(aw && aw.alive && aw.jetpack);
    const jetThrust = jetOn && (Math.abs(this.inp.stickX) > 0.1 || this.inp.stickY > 0.1 || !this.isHumanTurn());
    const hasLitDynamite = sim.projs.some(p => p.kind === 'dynamite' || p.kind === 'sheep');
    const hasFlyingRocket = sim.projs.some(p => p.kind === 'rocket' || p.kind === 'missile');
    let minTimedFuse = 99;
    for (const p of sim.projs) {
      if (
        p.kind === 'grenade' ||
        p.kind === 'cluster' ||
        p.kind === 'banana' ||
        p.kind === 'dynamite' ||
        p.kind === 'goldEgg'
      ) {
        if (p.fuse < minTimedFuse) minTimedFuse = p.fuse;
      }
    }
    const drillingNow = !!(aw && aw.alive && ((aw.drillT ?? 0) > 0 || (aw.pneumaticT ?? 0) > 0));
    this.sfx.tickContinuous(rdt, sim.charging, sim.charge, jetOn, jetThrust, hasLitDynamite, {
      hasFlyingRocket,
      minTimedFuse,
      drilling: drillingNow,
    });

    this.syncActors(dt);
    this.syncProjectiles(dt);
    this.syncFires(dt);
    this.stepCraterSmokes(dt);
    this.updateCamera(rdt);
    this.sfx.setListener(this.camX, this.camY, this.overviewOn);
    this.arenaView.sync(sim, clock.time, this.camX, this.camY);
    this.windMotes.sync(sim.wind, sim.terrain.biome, this.camX, this.camY, rdt, clock.time);
    this.aimGuide.sync(
      sim,
      clock.time,
      this.buildSlingVisual(),
      this.isHumanTurn(),
      !this.onlineMatch && this.pveAimUnlocked,
    );

    const bId = sim.terrain.biome;
    GRADE.dofFocus = this.camZ;
    GRADE.dofRange = Math.max(6.8, this.camZ * 0.28);
    GRADE.dofAmt = this.overviewOn ? 0.18 : 0.45;
    GRADE.sscsAmt = 0.66;
    GRADE.skyDepth = this.camZ + 72.0;
    if (bId === 'magma') {
      GRADE.godRayAmt = 0.12;
      GRADE.godRayUv.set(0.52, 0.82);
      GRADE.godRayCol.setHex(0xff924c);
    } else if (bId === 'rust') {
      GRADE.godRayAmt = 0.13;
      GRADE.godRayUv.set(0.72, 0.80);
      GRADE.godRayCol.setHex(0xffc07a);
    } else if (bId === 'glacier') {
      GRADE.godRayAmt = 0.11;
      GRADE.godRayUv.set(0.32, 0.85);
      GRADE.godRayCol.setHex(0xb8f2ff);
    } else if (bId === 'desert') {
      GRADE.godRayAmt = 0.15;
      GRADE.godRayUv.set(0.68, 0.84);
      GRADE.godRayCol.setHex(0xffd47a);
    } else if (bId === 'sakura') {
      GRADE.godRayAmt = 0.13;
      GRADE.godRayUv.set(0.30, 0.86);
      GRADE.godRayCol.setHex(0xffd6e6);
    } else {
      GRADE.godRayAmt = 0.14;
      GRADE.godRayUv.set(0.28, 0.86);
      GRADE.godRayCol.setHex(0xffe8b2);
    }
    GRADE.flash = Math.max(0, GRADE.flash - rdt * 2.4);

    if (this.endT < 0 && sim.phase === 'over') {
      this.endT = 0;
      this.hud.toggleCrate(false);
      this.hud.on = false;
      this.hud.hideAllText();
      this.lastReward = this.settleMatchRewards(sim);
      const isDraw = sim.winner === 2 || sim.winner < 0;
      const won = this.onlineMatch
        ? sim.winner === this.myTeam()
        : sim.mode === 'ai'
          ? sim.winner === 0
          : !isDraw;
      this.sfx.finish(won, isDraw);
    }

    if (this.endT >= 0) {
      this.endT += rdt;
      this.hud.on = false;
      this.result.draw(sim, this.endT, this.inp.device, this.lastReward);
    } else {
      this.hud.on = true;
      const humanTurnNow = this.isHumanTurn();
      const curCharge = this.oscChargeActive ? this.oscChargeVal : sim.charge;
      const lastMem = aw ? (this.lastWormPower.get(aw.id) ?? this.lastTeamPower[sim.activeTeam] ?? 0) : 0;
      const camHalfH = Math.max(3.5, this.camZ * Math.tan((TUNE.camFov * Math.PI) / 360));
      const camHalfW = camHalfH * (view.w / Math.max(1, view.h));
      this.hud.draw(sim, rdt, clock.time, {
        stickX: this.inp.stickX,
        stickY: this.inp.stickY,
        fireDown: this.inp.fireDown || sim.charging,
        isHumanTurn: humanTurnNow,
        myTeam: this.myTeam(),
        onlineInfo: this.buildHudOnlineInfo(),
        camView: { x: this.camX, y: this.camY, halfW: camHalfW, halfH: camHalfH },
        chargeActive: this.oscChargeActive || (sim.charging && humanTurnNow),
        chargePct: Math.round(curCharge * 100),
        chargeCancel: !!this.inp.stick.fireCancel,
        lastShotPct: Math.round(lastMem * 100),
        equippedEmotes: this.save.equippedEmotes,
        trialEmoteId: this.save.trialEmoteId ?? null,
        emoteMuted: this.emoteMuted,
        isPveMode: !this.onlineMatch && sim.mode === 'ai',
        pveAimUnlocked: this.pveAimUnlocked,
        pveDropUsed: this.pveDropUsed,
        sling: this.slingDragging
          ? {
              active: true,
              cancel: this.slingCancel,
              cancelByZone: this.hud.hitCancelZone(this.slingLastX, this.slingLastY),
              fine: this.slingFine || this.inp.shiftDown,
              startX: this.slingStartX,
              startY: this.slingStartY,
              curX: this.slingLastX,
              curY: this.slingLastY,
              angleDeg: Math.round((this.slingAimCur.aim * 180) / Math.PI),
              powerPct: Math.round(this.slingAimCur.power * 100),
            }
          : undefined,
      });
    }

    this.drawBanner(rdt);
  }

  private syncActors(dt: number): void {
    const sim = this.sim;
    const locateOn = this.turnLocateT > 0 && sim.phase === 'turn';
    for (const w of sim.worms) {
      let actor = this.actors.get(w.id);
      if (!actor) {
        actor = new WormActor(w, sim.species, sim.stage?.id);
        if (!actor.root.parent) scene.add(actor.root);
        this.actors.set(w.id, actor);
      }
      actor.sync(w, sim, dt, clock.time, locateOn && w.id === sim.activeId);

      if (w.alive && w.jetpack && Math.random() < dt * 28) {
        const p = V3(w.x - w.facing * 0.18, w.y + 0.22, -0.05);
        fxSparks(p, 0xffa838, 2, 3.2, { dir: V3(-w.vx * 0.08, -1, 0), life: 0.18, hot: true });
      }
    }
  }

  private syncProjectiles(dt: number): void {
    const aliveIds = new Set<number>();
    for (const p of this.sim.projs) {
      aliveIds.add(p.id);
      let pv = this.projViews.get(p.id);
      if (!pv) {
        const root = buildProjMesh(p.kind);
        root.position.set(p.x, p.y, 0);
        scene.add(root);
        pv = { root, kind: p.kind, prev: V3(p.x, p.y, 0), smokeT: 0 };
        this.projViews.set(p.id, pv);
      }

      const cur = V3(p.x, p.y, 0);
      pv.root.position.copy(cur);

      if (p.kind === 'rocket' || p.kind === 'missile') {
        pv.root.rotation.set(0, 0, Math.atan2(p.vy, p.vx));
        pv.root.rotateX(p.spin);
        trailSeg(pv.prev, cur, p.kind === 'missile' ? 0xff6240 : 0xffa434, 0.15, {
          life: 0.22,
          bright: 2.6,
          spark: 0.55,
        });
        pv.smokeT -= dt;
        if (pv.smokeT <= 0) {
          pv.smokeT = 0.042;
          // W.M.D. BazookaTrail_Rings 扩张烟环 + 尾烟！
          fxBazookaRing(cur.clone().add(V3(0, 0, -0.05)), p.vx, p.vy);
          fxSmoke(cur.clone().add(V3(0, 0, -0.08)), 0xd8cfc2, 1, {
            s: 0.22,
            r: 0.06,
            spd: 0.35,
            up: 0.45,
            life: 0.55,
            alpha: 0.32,
          });
        }
      } else if (p.kind === 'banana' || p.kind === 'miniBanana') {
        pv.root.rotation.set(p.spin * 0.35, p.spin * 0.25, p.spin);
        trailSeg(pv.prev, cur, 0xffe042, p.kind === 'banana' ? 0.12 : 0.085, {
          life: 0.16,
          bright: 2.1,
          spark: 0.2,
        });
      } else if (p.kind === 'cluster' || p.kind === 'clusterFrag') {
        pv.root.rotation.set(p.spin * 0.3, p.spin * 0.2, p.spin);
        trailSeg(pv.prev, cur, p.kind === 'clusterFrag' ? 0xff7838 : 0x9cd8ff, p.kind === 'clusterFrag' ? 0.09 : 0.08, {
          life: 0.14,
          bright: 2.0,
          spark: 0.35,
        });
      } else if (p.kind === 'holy') {
        pv.root.rotation.set(p.spin * 0.2, clock.time * 3.8, p.spin * 0.5);
        trailSeg(pv.prev, cur, 0xfff088, 0.12, { life: 0.2, bright: 2.8, spark: 0.45 });
        pv.smokeT -= dt;
        if (pv.smokeT <= 0) {
          pv.smokeT = p.chanted ? 0.07 : 0.14;
          fxGlow(cur.clone().add(V3(0, 0.16, 0.18)), 0xffe46b, p.chanted ? 1.45 : 0.72, 0.14, p.chanted ? 3.2 : 2.0);
        }
      } else if (p.kind === 'sheep') {
        const dir = p.dir ?? 1;
        pv.root.rotation.set(0, dir > 0 ? 0 : Math.PI, Math.sin(clock.time * 22) * 0.14);
        pv.smokeT -= dt;
        if (pv.smokeT <= 0) {
          pv.smokeT = 0.06;
          fxSparks(cur.clone().add(V3(-dir * 0.2, 0.18, 0.08)), 0xffe066, 2, 2.2, { life: 0.18, hot: true });
        }
      } else if (p.kind === 'petrol') {
        pv.root.rotation.set(p.spin * 0.2, 0, p.spin);
        trailSeg(pv.prev, cur, 0xff6e24, 0.12, { life: 0.2, bright: 2.6, spark: 0.7 });
      } else if (p.kind === 'grenade' || p.kind === 'goldEgg') {
        pv.root.rotation.set(p.spin * 0.25, p.kind === 'goldEgg' ? clock.time * 4.5 : 0, p.spin);
        if (p.kind === 'goldEgg') {
          trailSeg(pv.prev, cur, 0xffe052, 0.085, { life: 0.14, bright: 2.2 });
        }
        if (p.fuse < 1.1 && Math.floor(p.fuse * 14) % 2 === 0) {
          fxGlow(cur.clone().add(V3(0, 0.18, 0.2)), 0xff4230, 0.55, 0.06, 2.2);
        }
      } else if (p.kind === 'dynamite') {
        pv.root.rotation.set(0, Math.sin(clock.time * 14) * 0.08, Math.sin(clock.time * 22) * 0.04);
        pv.smokeT -= dt;
        if (pv.smokeT <= 0) {
          pv.smokeT = 0.055;
          const tip = V3(p.x + 0.06, p.y + 0.38, 0.12);
          fxSparks(tip, 0xffe46b, 3, 2.8, { dir: V3(0.2, 1, 0.2), life: 0.22, hot: true });
        }
      }

      pv.prev.copy(cur);
    }

    for (const [id, pv] of this.projViews) {
      if (!aliveIds.has(id)) {
        disposeProjGroup(pv.root);
        this.projViews.delete(id);
      }
    }
  }

  /** 同步地面跳跃残火 3D 体素火苗与上升烟缕 */
  private syncFires(dt: number): void {
    const aliveIds = new Set<number>();
    const t = clock.time;
    for (const f of this.sim.fires) {
      aliveIds.add(f.id);
      let mesh = this.fireViews.get(f.id);
      if (!mesh) {
        mesh = buildFireMesh();
        scene.add(mesh);
        this.fireViews.set(f.id, mesh);
      }
      const lifeK = clamp(f.life / Math.max(0.2, f.maxLife), 0.15, 1);
      const pulse = 0.8 + 0.34 * Math.sin(t * 24 + f.id * 1.7);
      mesh.position.set(f.x, f.y, 0.14);
      mesh.scale.set(lifeK * pulse, lifeK * (0.9 + 0.4 * Math.cos(t * 28 + f.id)), lifeK * pulse);
      mesh.rotation.y = t * 5 + f.id;
      if (Math.random() < dt * 7.5) {
        fxSmoke(V3(f.x, f.y + 0.28, 0.1), 0x363030, 1, { s: 0.2, r: 0.1, up: 0.9, life: 0.55, alpha: 0.28 });
      }
    }
    for (const [id, mesh] of this.fireViews) {
      if (!aliveIds.has(id)) {
        mesh.removeFromParent();
        this.fireViews.delete(id);
      }
    }
  }

  /** 弹坑内持续升腾余烟与火星（对标 W.M.D. PFX_LargeSmoke） */
  private stepCraterSmokes(dt: number): void {
    for (let i = this.craterSmokes.length - 1; i >= 0; i--) {
      const cs = this.craterSmokes[i];
      cs.life -= dt;
      if (cs.life <= 0) {
        this.craterSmokes.splice(i, 1);
        continue;
      }
      cs.acc += dt;
      if (cs.acc >= 0.24) {
        cs.acc = 0;
        fxCraterSmoke(V3(cs.x, cs.y, 0.18), cs.r);
      }
    }
  }

  // ---------------------------------------------------------------- 百战天虫单焦点稳定机位状态机（零双框拉扯、零自动缩放、撤离跟人！）
  private updateCamera(rdt: number): void {
    const sim = this.sim;
    if (this.beaconFocusT > 0) this.beaconFocusT = Math.max(0, this.beaconFocusT - rdt);
    if (this.boomHoldT > 0) this.boomHoldT = Math.max(0, this.boomHoldT - rdt);
    if (this.highlightZoomT > 0) this.highlightZoomT = Math.max(0, this.highlightZoomT - rdt);
    if (this.introCamT > 0) {
      this.introCamT = Math.max(0, this.introCamT - rdt);
      if (this.inp.hasActiveControl() || this.panActive || this.slingDragging || sim.projs.length > 0) {
        this.introCamT = 0;
      }
    }
    this.camZoomPunch = damp(this.camZoomPunch, 0, 8.5, rdt);

    let tx = this.camX;
    let ty = this.camY;
    const hw = sim.terrain.halfW;
    const wh = sim.terrain.worldH;
    const maxCamY = wh - 0.5;
    const aspect = view.w / Math.max(1, view.h);
    const overZ = this.mapOverviewZ();
    const overY = this.mapOverviewY();
    const baseZ = TUNE.camZ * Math.max(1, 1.35 / Math.max(0.85, aspect));
    let wantZ = baseZ;
    let trackSpeed = 5.8;

    if (this.endT >= 0) {
      wantZ = overZ;
    } else if (this.customCamZ > 0) {
      wantZ = this.overviewOn ? overZ : this.customCamZ;
    } else if (this.overviewOn) {
      wantZ = overZ;
    }

    // 优先识别被击飞/打滑/坠落的受创角色（排除当前回合主动正常跳动/荡绳/滑翔的行动者）
    const aw = sim.activeWorm;
    let flyingWorm = null;
    let bestSpd = 2.6;
    for (const w of sim.worms) {
      if (!w.alive) continue;
      if (
        w === aw &&
        !w.sliding &&
        (sim.phase === 'turn' || sim.phase === 'retreat')
      ) {
        continue;
      }
      const spd = Math.hypot(w.vx, w.vy);
      if ((w.sliding || !w.grounded) && spd > bestSpd) {
        bestSpd = spd;
        flyingWorm = w;
      }
    }

    const pendingBoom = sim.nextPendingExplosion;

    // 撤离期仅在「贴身延时引信尚足（雷管/脚边轻放手雷/绳伞空投撤离，且 fuse > 0.65s）」时先跟逃跑主角；
    // 一旦引信将尽（<= 0.65s）或发生任何爆炸/击飞/链爆，镜头严守爆点与受创结果，绝不瞬间切回发射者！
    const hasFleeingTimedBomb =
      sim.phase === 'retreat' &&
      !!aw &&
      aw.alive &&
      sim.projs.length > 0 &&
      this.boomHoldT <= 0 &&
      !flyingWorm &&
      !pendingBoom &&
      sim.projs.every(
        p =>
          p.fuse > 0.65 &&
          (p.kind === 'dynamite' ||
            !!aw.rope?.active ||
            !!aw.parachute ||
            !!aw.jetpack ||
            ((p.kind === 'grenade' ||
              p.kind === 'cluster' ||
              p.kind === 'banana' ||
              p.kind === 'holy') &&
              Math.hypot(p.x - aw.x, p.y - aw.y) < 8.5 &&
              Math.hypot(p.vx, p.vy) < 5.5)),
      );

    // 非爆炸类工具撤离（喷火钻/气锤/钢梁/近战挥空等）：全场未发生爆炸与击飞，自然保持跟主角
    const isUtilityRetreat =
      sim.phase === 'retreat' &&
      !!aw &&
      aw.alive &&
      this.actionFocusX === null &&
      sim.projs.length === 0 &&
      !pendingBoom &&
      !flyingWorm &&
      this.boomHoldT <= 0;

    // 爆炸已看清（boomHoldT 结束且无飞行弹体/受创者）后，仅当本机玩家在撤离期主动操纵走位/跳跃才切回跟人
    const isActiveHumanRetreatMove =
      sim.phase === 'retreat' &&
      !!aw &&
      aw.alive &&
      this.isHumanTurn() &&
      this.boomHoldT <= 0 &&
      sim.projs.length === 0 &&
      !pendingBoom &&
      !flyingWorm &&
      (Math.abs(this.inp.stickX) > 0.1 ||
        this.inp.jumpPressed ||
        this.inp.backflipPressed ||
        this.retreatGoalX !== null ||
        !!aw.rope?.active ||
        !!aw.parachute ||
        !!aw.jetpack);

    const triggeredMine =
      sim.phase === 'retreat' || sim.phase === 'settle'
        ? (sim.mines.find(m => m.alive && m.triggered) ?? null)
        : null;
    const fastBarrel =
      sim.phase === 'retreat' || sim.phase === 'settle'
        ? (sim.barrels.find(b => b.alive && Math.hypot(b.vx, b.vy) > 1.8) ?? null)
        : null;

    if (this.endT >= 0) {
      tx = 0;
      ty = overY;
      trackSpeed = 5.0;
    } else if (this.highlightZoomT > 0) {
      tx = clamp(this.highlightX, -hw + 2, hw - 2);
      ty = clamp(this.highlightY + 0.6, sim.waterY + 1.8, maxCamY);
      trackSpeed = 8.0;
    } else if (hasFleeingTimedBomb && aw) {
      tx = clamp(aw.x, -hw + 1.2, hw - 1.2);
      ty = clamp(aw.y + 1.25, sim.waterY + 1.8, maxCamY);
      trackSpeed = 6.8;
    } else if (sim.projs.length > 0) {
      // 抛射物跟随：单弹零抖动平滑追踪，多弹分裂时仅在跨度极大时微拉焦距
      let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
      let sumX = 0, sumY = 0;
      for (const p of sim.projs) {
        const px = clamp(p.x, -hw - 4, hw + 4);
        const py = clamp(p.y, sim.waterY + 0.8, wh + 4);
        minX = Math.min(minX, px); maxX = Math.max(maxX, px);
        minY = Math.min(minY, py); maxY = Math.max(maxY, py);
        sumX += px; sumY += py;
      }
      const n = sim.projs.length;
      tx = clamp(sumX / n, -hw - 2, hw + 2);
      ty = clamp(sumY / n + 0.65, sim.waterY + 1.6, wh + 2);
      this.actionFocusX = tx;
      this.actionFocusY = ty;
      if (n > 1 && this.customCamZ <= 0 && !this.overviewOn) {
        const spanX = maxX - minX;
        const spanY = maxY - minY;
        if (spanX > 12 || spanY > 8) {
          const needZ = 15.0 + Math.max(spanX * 0.95, spanY * 1.5);
          wantZ = clamp(needZ, baseZ, 38) * Math.max(1, 1.35 / Math.max(0.85, aspect));
        }
      }
      trackSpeed = n > 1 ? 6.5 : 8.8;
      this.panActive = false;
      this.slingCamLocked = false;
    } else if (pendingBoom) {
      tx = clamp(pendingBoom.x, -hw - 2, hw + 2);
      ty = clamp(pendingBoom.y + 0.6, sim.waterY + 1.6, maxCamY);
      this.actionFocusX = tx;
      this.actionFocusY = ty;
      trackSpeed = 7.4;
      this.panActive = false;
    } else if (flyingWorm) {
      // 被炸飞/棒球棍轰飞/打滑坠海的受害角色：无缝跟随直至落地或入水！
      tx = clamp(flyingWorm.x, -hw - 2, hw + 2);
      ty = clamp(flyingWorm.y + 1.0, sim.waterY + 1.5, wh + 1);
      this.actionFocusX = tx;
      this.actionFocusY = ty;
      trackSpeed = 7.8;
      this.panActive = false;
    } else if (this.boomHoldT > 0) {
      // 爆点结果驻留：清晰展示弹坑、烟尘、伤害跳字与地形崩毁
      tx = clamp(this.boomHoldX, -hw - 2, hw + 2);
      ty = clamp(this.boomHoldY + 0.6, sim.waterY + 1.6, maxCamY);
      trackSpeed = 6.8;
    } else if (triggeredMine) {
      tx = clamp(triggeredMine.x, -hw - 2, hw + 2);
      ty = clamp(triggeredMine.y + 0.8, sim.waterY + 1.6, maxCamY);
      this.actionFocusX = tx;
      this.actionFocusY = ty;
      trackSpeed = 7.0;
    } else if (fastBarrel) {
      tx = clamp(fastBarrel.x, -hw - 2, hw + 2);
      ty = clamp(fastBarrel.y + 0.8, sim.waterY + 1.6, maxCamY);
      this.actionFocusX = tx;
      this.actionFocusY = ty;
      trackSpeed = 7.2;
    } else if (sim.phase === 'damage') {
      const dying =
        sim.worms.find(w => w.alive && w.pendingDeath) ??
        sim.worms.find(w => w.alive && (w.turnDmg ?? 0) > 0);
      if (dying) {
        tx = clamp(dying.x, -hw + 2, hw - 2);
        ty = clamp(dying.y + 1.0, sim.waterY + 1.8, maxCamY);
        this.actionFocusX = tx;
        this.actionFocusY = ty;
        trackSpeed = 6.2;
      } else if (this.actionFocusX !== null) {
        tx = clamp(this.actionFocusX, -hw - 2, hw + 2);
        ty = clamp(this.actionFocusY, sim.waterY + 1.6, maxCamY);
        trackSpeed = 5.5;
      }
    } else if ((isUtilityRetreat || isActiveHumanRetreatMove) && aw) {
      tx = clamp(aw.x, -hw + 1.2, hw - 1.2);
      ty = clamp(aw.y + 1.25, sim.waterY + 1.8, maxCamY);
      trackSpeed = 6.8;
    } else if (
      (sim.phase === 'retreat' || sim.phase === 'settle') &&
      this.actionFocusX !== null &&
      !this.panActive
    ) {
      // 撤离剩余时间 / 残火燃烧 / 结算收尾期：持续稳驻在最后爆点或落点，绝不中途跳回发射者！
      tx = clamp(this.actionFocusX, -hw - 2, hw + 2);
      ty = clamp(this.actionFocusY, sim.waterY + 1.6, maxCamY);
      trackSpeed = 5.6;
    } else if (this.introCamT > 0 && !this.overviewOn) {
      const focus = this.computeActiveFocusTarget();
      const k = 1 - Math.pow(this.introCamT / 0.9, 2);
      tx = focus.x * k;
      ty = overY * (1 - k) + focus.y * k;
      wantZ = Math.min(62, overZ * 0.88) * (1 - k) + baseZ * k;
      trackSpeed = 7.2;
    } else if (this.slingCamLocked && (this.slingDragging || this.slingPointerId !== null)) {
      tx = this.slingCamLockX;
      ty = this.slingCamLockY;
      this.camX = tx;
      this.camY = ty;
      if (this.customCamZ <= 0 && !this.overviewOn) {
        wantZ = this.camZ;
      }
    } else if (this.overviewOn && !this.panActive) {
      tx = 0;
      ty = overY;
      trackSpeed = 5.0;
    } else if (this.panActive) {
      // 用户自由拖拽巡看、点击顶部头像或点击小地图雷达：相机停稳在指定位置不乱拉回！
      tx = this.panX;
      ty = this.panY;
      trackSpeed = 12.0;
    } else if (aw && aw.alive) {
      if (
        sim.phase === 'turn' &&
        sim.weapon === 'airstrike' &&
        !aw.jetpack &&
        this.beaconFocusT > 0
      ) {
        tx = clamp(sim.targetX, -hw, hw);
        ty = clamp(
          Math.max(sim.waterY + 2.5, sim.terrain.surfaceY(sim.targetX) + 1.8),
          sim.waterY + 2,
          maxCamY,
        );
        trackSpeed = 7.2;
      } else {
        // 无论走位、瞄准、蓄力、钩绳摆荡还是钻地，始终平稳居中当前行动主角！
        tx = clamp(aw.x, -hw + 1.2, hw - 1.2);
        ty = clamp(aw.y + 1.25, sim.waterY + 1.8, maxCamY);
        trackSpeed = aw.rope?.active ? 7.6 : 5.8;
      }
    }

    this.camX = damp(this.camX, tx, trackSpeed, rdt);
    this.camY = damp(this.camY, ty, trackSpeed * 0.9, rdt);
    this.camZ = damp(this.camZ, wantZ, 5.5, rdt);

    const decay = Math.exp(-12 * rdt);
    CAM.kick.multiplyScalar(decay);
    this.kickVel.multiplyScalar(decay);
    CAM.kick.addScaledVector(this.kickVel, rdt);

    this.applyCameraImmediate();
  }

  private applyCameraImmediate(): void {
    CAM.fov = TUNE.camFov;
    CAM.zoom = this.camZoomPunch;
    const lift = this.overviewOn ? TUNE.camLiftY * 1.35 : TUNE.camLiftY;
    CAM.look.set(this.camX, this.camY, 0);
    CAM.base.set(this.camX, this.camY + lift, this.camZ);
  }

  private syncCameraMatrixNow(): void {
    camera.fov = CAM.fov;
    camera.aspect = Math.max(1, view.w) / Math.max(1, view.h);
    camera.position.copy(CAM.base);
    camera.lookAt(CAM.look);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
  }

  private handleEvents(evs: WormEv[]): void {
    const sim = this.sim;
    const chipPalette = BIOME_CHIPS[sim.terrain.biome] ?? BIOME_CHIPS.meadow;

    for (const e of evs) {
      switch (e.type) {
        case 'boom': {
          // 地形重建统一由 frame() 末端的 terrain.version 脏检查合并，同一帧连环爆炸只重建 1 次！
          const pw = clamp(e.radius / 2.2, 0.45, 2.35);
          const p = V3(e.x, e.y, 0.35);
          // W.M.D. 8 层爆炸配方 + 武器专属彩蛋层（单源震屏不叠加）
          fxWmdExplosion(p, e.radius, pw, e.style ?? 'default');

          // 弹坑余烟发射器（大/中型弹坑持续冒烟与火星 3.5s）
          if (e.radius >= 1.75) {
            this.craterSmokes.push({ x: e.x, y: e.y, r: e.radius, life: 3.5, acc: 0.1 });
            if (this.craterSmokes.length > 8) this.craterSmokes.shift();
          }
          // 大爆炸震落周边岩洞/悬崖细沙浮尘
          if (e.radius >= 2.25) {
            fxFallingDust(V3(e.x, e.y + e.radius * 0.9, 0.2), e.radius * 1.35);
          }

          if (e.chips.length > 0) {
            const stride = Math.max(1, Math.ceil(e.chips.length / 24));
            for (let i = 0; i < e.chips.length; i += stride) {
              const ch = e.chips[i];
              const col = chipPalette[clamp((ch.mat || 1) - 1, 0, 2)];
              const dir = V3(ch.x - e.x + R(-0.4, 0.4), Math.max(0.35, ch.y - e.y + R(0.2, 1.1)), R(-0.65, 0.75)).normalize();
              const spd = (4.5 + 3.2 * pw) * R(0.55, 1.2);
              addDebris(
                V3(ch.x, ch.y, R(-0.3, 0.4)),
                dir.multiplyScalar(spd).add(V3(0, 2.6, 0)),
                0.18 * R(0.75, 1.25),
                col,
                R(1.0, 1.75),
                1.1,
                0.35,
              );
            }
          }

          // 单源分级双轴震屏：小爆清脆高频、大爆（圣雷/雷管/油桶）低频沉厚 + 镜头瞬间推拉冲量
          const isBig = pw >= 1.35 || e.style === 'holy' || e.style === 'dynamite';
          hitstop((0.032 + 0.03 * pw) * TUNE.hitstop);
          shake(
            Math.min(0.68, (0.18 + 0.21 * pw) * TUNE.shake),
            isBig ? 17 : 33,
            isBig ? 14 : 27
          );
          this.camZoomPunch = Math.min(0.085, 0.025 + 0.026 * pw);
          this.kickVel.set(R(-1.6, 1.6) * pw, (1.4 + pw) * 0.9, 0);
          GRADE.flashCol.setHex(e.style === 'holy' ? 0xfff6c0 : 0xffe2b0);
          GRADE.flash = Math.min(0.16, GRADE.flash + (e.style === 'holy' ? 0.14 : 0.06 * pw));
          this.platform.vibrate(pw >= 1.1 ? 'heavy' : 'medium');

          this.boomHoldX = e.x;
          this.boomHoldY = e.y;
          this.boomHoldT = Math.max(this.boomHoldT, isBig ? 1.55 : 1.25);
          this.actionFocusX = e.x;
          this.actionFocusY = e.y;
          this.panActive = false;
          // 附近未直接受创的旁观鹅鸭也会被爆炸震得缩脖惊跳！
          const startleR = e.radius + 5.2;
          for (const w of sim.worms) {
            if (w.alive && Math.hypot(w.x - e.x, w.y - e.y) < startleR) {
              this.actors.get(w.id)?.triggerStartle(e.x, w.x);
            }
          }
          this.sfx.boom(e.x, e.y, e.style === 'holy' ? 2.1 : pw);
          break;
        }

        case 'fire': {
          const shooter = sim.worms[e.wormId];
          if (shooter?.team === this.myTeam() && e.weapon !== 'jetpack') {
            this.matchShotsFired++;
            if (this.hud.showTutorial) {
              this.hud.showTutorial = false;
              this.save.tutorialDone = true;
              writeSave(this.save);
            }
          }
          this.actors.get(e.wormId)?.triggerAttack(e.weapon);
          const muzzle = V3(e.x + e.dx * 0.55, e.y + e.dy * 0.55, 0.32);
          if (e.weapon === 'airstrike') {
            const surfY = Math.max(sim.waterY, sim.terrain.surfaceY(sim.targetX));
            fxRing(V3(sim.targetX, surfY + 0.15, 0.35), 0xff4c38, 2.1, {
              billboard: true,
              life: 0.45,
              width: 0.22,
              bright: 2.4,
            });
            this.say(WEAPON_TEXT.airstrike.name, '四枚航弹呼啸俯冲！', 1.7, '#ff9d5c', true);
          } else if (e.weapon === 'dynamite') {
            fxSparks(V3(e.x, e.y + 0.4, 0.35), 0xffe066, 10, 3.8, { life: 0.32, hot: true });
            this.say(CALLOUTS.retreat, '4.2 秒引信嗤火倒数！', 1.8, '#ff785a', true);
          } else if (
            e.weapon !== 'bat' &&
            e.weapon !== 'jetpack' &&
            e.weapon !== 'firepunch' &&
            e.weapon !== 'blowtorch' &&
            e.weapon !== 'drill' &&
            e.weapon !== 'girder' &&
            e.weapon !== 'rope' &&
            e.weapon !== 'parachute' &&
            e.weapon !== 'teleport'
          ) {
            fxFlare(muzzle, 0xffd27a, 0.95, 0.14);
            fxSparks(muzzle, 0xffb84d, 8, 5.2, { dir: V3(e.dx, e.dy, 0.15), life: 0.25, hot: true });
            fxSmoke(muzzle, 0xd8cfc2, 3, { s: 0.26, r: 0.15, up: 0.5, life: 0.65, alpha: 0.34 });
          }
          this.panActive = false;
          this.sfx.fire(e.weapon, e.x, e.y, e.power, shooter?.bird ?? 'duck');
          break;
        }

        case 'shot': {
          const p0 = V3(e.x0, e.y0, 0.34);
          const p1 = V3(e.x1, e.y1, 0.34);
          const dir = p1.clone().sub(p0).normalize();
          fxFlare(p0, 0xffe898, 1.15, 0.14);
          fxSparks(p0, 0xffd468, 12, 7.2, { dir, dirK: 1.5, life: 0.24, hot: true });
          // 抛出一枚闪烁黄铜弹壳
          addDebris(
            p0.clone().add(V3(-dir.x * 0.2, 0.12, 0.18)),
            V3(-dir.x * 2.4 + R(-0.6, 0.6), R(3.2, 4.8), R(0.6, 1.4)),
            0.09,
            0xf0c240,
            0.9,
            1.1,
            0.4
          );
          trailSeg(p0, p1, 0xfff0a6, 0.15, { life: 0.22, bright: 3.2, spark: 1 });
          fxFlare(p1, 0xffb85c, 0.85, 0.16);
          fxRing(p1, 0xffe08a, 1.0, { billboard: true, life: 0.22, width: 0.18, bright: 2.0 });
          fxSparks(p1, 0xffc864, 10, 4.8, { life: 0.3, hot: true });
          hitstop(0.025 * TUNE.hitstop);
          shake(0.15 * TUNE.shake, 38, 32);
          this.platform.vibrate('light');
          if (sim.phase === 'retreat' || sim.phase === 'settle') {
            this.boomHoldX = e.x1;
            this.boomHoldY = e.y1;
            this.boomHoldT = Math.max(this.boomHoldT, 0.95);
            this.actionFocusX = e.x1;
            this.actionFocusY = e.y1;
            this.panActive = false;
          }
          break;
        }

        case 'bat': {
          this.actors.get(e.wormId)?.triggerAttack('bat');
          const hitPos = V3(e.x + e.dx * 0.45, e.y + e.dy * 0.45 + 0.25, 0.42);
          if (e.homerun) {
            hitstop(0.095 * TUNE.hitstop);
            shake(0.42 * TUNE.shake, 26, 22);
            this.camZoomPunch = 0.065;
            this.kickVel.set(e.dx * 3.2, e.dy * 2.4 + 1.2, 0);
            fxFlare(hitPos, 0xfff480, 2.25, 0.28);
            fxRing(hitPos, 0xffda58, 2.6, { billboard: true, life: 0.34, width: 0.24, bright: 2.6 });
            fxComicStars(hitPos, 16, 0xffe858);
            fxSparks(hitPos, 0xffe868, 20, 11.5, {
              dir: V3(e.dx, e.dy, 0),
              dirK: 1.3,
              life: 0.48,
              hot: true,
              stretch: 0.09,
            });
            this.platform.vibrate('heavy');
            this.boomHoldX = e.x;
            this.boomHoldY = e.y;
            this.boomHoldT = Math.max(this.boomHoldT, 0.85);
            this.actionFocusX = e.x;
            this.actionFocusY = e.y;
            this.panActive = false;
            this.say(CALLOUTS.homerun, '', 2.3, '#ffe05c');
          } else {
            fxSparks(hitPos, 0xfff0c8, 6, 3.5, { dir: V3(e.dx, e.dy, 0), life: 0.18 });
          }
          this.sfx.bat(e.x, e.y, e.homerun);
          break;
        }

        case 'firepunch': {
          const fp = V3(e.x, e.y, 0.38);
          fxFlare(fp, 0xff7c24, 1.9, 0.26);
          fxRing(fp, 0xff9438, 2.1, { billboard: true, life: 0.32, width: 0.22, bright: 2.5 });
          fxSparks(fp, 0xff8024, 24, 9.5, { dir: V3(e.dx, 1.4, 0), dirK: 1.4, life: 0.46, hot: true });
          if (e.hit) {
            fxComicStars(fp.clone().add(V3(0, 0.4, 0)), 14, 0xffa838);
            hitstop(0.08 * TUNE.hitstop);
            shake(0.38 * TUNE.shake, 24, 20);
            this.camZoomPunch = 0.06;
            this.platform.vibrate('heavy');
            this.boomHoldX = e.x;
            this.boomHoldY = e.y;
            this.boomHoldT = Math.max(this.boomHoldT, 0.85);
            this.actionFocusX = e.x;
            this.actionFocusY = e.y;
            this.panActive = false;
          } else {
            shake(0.16 * TUNE.shake, 30, 26);
          }
          this.sfx.firepunchHit(e.x, e.y, e.hit);
          break;
        }

        case 'drill': {
          const dp = V3(e.x, e.y, 0.32);
          fxSparks(dp, 0x62e8ff, 8, 5.2, { dir: V3(-e.dx, -e.dy + 0.4, 0.2), life: 0.24, hot: true });
          fxSmoke(dp, 0x7e766c, 2, { s: 0.28, r: 0.2, up: 0.8, life: 0.55, alpha: 0.36 });
          for (let i = 0; i < 3; i++) {
            addDebris(
              dp.clone(),
              V3(-e.dx * R(2, 5) + R(-1.2, 1.2), R(1.8, 4.5), R(-0.6, 0.8)),
              0.11,
              chipPalette[i % chipPalette.length],
              0.7,
              1.0,
              0.2
            );
          }
          shake(0.08 * TUNE.shake, 42, 36);
          break;
        }

        case 'pneumatic': {
          const dp = V3(e.x, e.y, 0.32);
          fxSparks(dp, 0xffdc66, 7, 4.6, { dir: V3(0, 1, 0.2), life: 0.22, hot: true });
          fxSmoke(dp, 0x8a8175, 2, { s: 0.26, r: 0.18, up: 0.9, life: 0.5, alpha: 0.34 });
          for (let i = 0; i < 3; i++) {
            addDebris(
              dp.clone(),
              V3(R(-2.8, 2.8), R(2.6, 5.4), R(-0.5, 0.7)),
              0.11,
              chipPalette[i % chipPalette.length],
              0.68,
              1.0,
              0.22,
            );
          }
          shake(0.09 * TUNE.shake, 46, 40);
          this.sfx.pneumaticTick(e.x, e.y);
          break;
        }

        case 'girder': {
          const gp = V3(e.x, e.y, 0.36);
          fxRing(gp, 0x72e6ff, 1.6, { billboard: true, life: 0.36, width: 0.22, bright: 2.2 });
          fxSparks(gp, 0xffdf72, 14, 5.2, { life: 0.35, hot: true });
          shake(0.14 * TUNE.shake, 28, 24);
          this.say(CALLOUTS.girder_built, '可当桥梁或掩体，也能被炸穿！', 1.5, '#8ee8ff', true);
          this.sfx.girderPlace(e.x, e.y);
          break;
        }

        case 'teleport': {
          const p0 = V3(e.x0, e.y0 + 0.45, 0.4);
          const p1 = V3(e.x1, e.y1 + 0.45, 0.4);
          fxRing(p0, 0x56f0ff, 1.85, { billboard: true, life: 0.4, width: 0.24, bright: 2.5 });
          fxRing(p1, 0x8ef7b0, 1.95, { billboard: true, life: 0.44, width: 0.24, bright: 2.6 });
          trailSeg(p0, p1, 0x62f2ff, 0.2, { life: 0.34, bright: 3.0, spark: 1 });
          fxSparks(p0, 0x88f4ff, 14, 5.5, { life: 0.36, hot: true });
          fxSparks(p1, 0x9efcb8, 16, 5.8, { life: 0.38, hot: true });
          this.panActive = false;
          this.turnLocateT = 1.6;
          this.say(CALLOUTS.teleport_go, '', 1.4, '#7cf4ff', true);
          this.sfx.teleport(e.x1, e.y1);
          break;
        }

        case 'rope': {
          if (e.attached) {
            const ap = V3(e.ax, e.ay, 0.36);
            fxRing(ap, 0xffe46b, 0.9, { billboard: true, life: 0.24, width: 0.16, bright: 2.1 });
            fxSparks(ap, 0xffe066, 8, 4.2, { life: 0.24, hot: true });
          }
          this.sfx.ropeHook(e.attached, e.ax, e.ay);
          break;
        }

        case 'parachute': {
          const pp = V3(e.x, e.y + 1.0, 0.35);
          fxSmoke(pp, 0xffffff, e.open ? 5 : 2, { s: 0.28, r: 0.25, up: 0.5, life: 0.42, alpha: 0.35 });
          this.sfx.parachute(e.open, e.x, e.y);
          break;
        }

        case 'turnLoss': {
          this.oscChargeActive = false;
          this.inp.latchFire();
          this.say(CALLOUTS.turn_loss, '自伤或坠伤触发回合中断！', 1.85, '#ff785a', true);
          this.sfx.turnLoss();
          break;
        }

        case 'hallelujah': {
          const hp = V3(e.x, e.y + 0.35, 0.38);
          fxRing(hp, 0xfff088, 2.2, { billboard: true, life: 0.85, width: 0.22, fill: 0.06, bright: 2.8 });
          fxComicStars(hp, 12, 0xfff088);
          this.sfx.hallelujah(e.x, e.y);
          break;
        }

        case 'skid': {
          const w = sim.worms[e.wormId];
          fxSkidDust(V3(e.x, e.y, 0.26), w ? w.vx : 2);
          this.sfx.skid(e.x, e.y, e.speed);
          break;
        }

        case 'skim': {
          this.actors.get(e.wormId)?.triggerSkim();
          const sp = V3(e.x, sim.waterY + 0.12, 0.36);
          fxRing(sp, 0x9cf0ff, 2.2, { billboard: true, life: 0.42, width: 0.22, bright: 2.4 });
          fxComicStars(sp.clone().add(V3(0, 0.2, 0)), 8, 0x7ef2ff);
          this.sfx.skim(e.x, e.y);
          break;
        }

        case 'steam': {
          fxSteam(V3(e.x, e.y, 0.28));
          this.sfx.steam(e.x, e.y);
          break;
        }

        case 'dmgSummary': {
          const sp = popPix(`总计 -${Math.round(e.totalDmg)}`, V3(e.x, e.y + 0.85, 0.62), {
            color: e.lethal ? '#ff5242' : '#ffe458',
            outline: '#160908',
            h: 0.62,
            life: 1.35,
            rise: 0.95,
            big: e.totalDmg >= 45 || e.lethal,
          });
          sp.renderOrder = 48;
          break;
        }

        case 'highlight': {
          this.highlightX = e.x;
          this.highlightY = e.y;
          this.highlightZoomT = 0.58;
          slowmo(0.36, 0.36);
          this.sfx.highlightFanfare();
          break;
        }

        case 'bark': {
          const w = sim.worms[e.wormId];
          const quotes = BARK_QUOTES[e.kind];
          if (w && quotes && quotes.length > 0) {
            const line = quotes[Math.floor(Math.random() * quotes.length)];
            const sp = popPix(line, V3(w.x, w.y + 2.25 * (w.bodyScale || 1), 0.6), {
              color: e.kind === 'holy' ? '#fff48c' : e.kind === 'bigHurt' ? '#ff9470' : '#ffffff',
              outline: '#121828',
              h: 0.38,
              life: 1.18,
              rise: 0.55,
            });
            sp.renderOrder = 47;
            // PVE 电脑大鹅按战况自动发表情嘲讽/求饶，增加单局喜剧互动感！
            if (!this.onlineMatch && w.team === 1 && w.alive && !this.emoteMuted && Math.random() < 0.55) {
              const aiEm: EmoteId | null =
                e.kind === 'kill'
                  ? 'laugh'
                  : e.kind === 'bigHurt' || e.kind === 'nearWater'
                    ? 'sweat'
                    : e.kind === 'miss'
                      ? 'question'
                      : null;
              if (aiEm) this.playBattleEmote(w.id, aiEm);
            }
          }
          break;
        }

        case 'hurt': {
          const victim = sim.worms[e.wormId];
          this.actors.get(e.wormId)?.triggerHurt(this.boomHoldX, this.boomHoldY, e.dmg, victim?.x);
          if (victim && victim.team !== this.myTeam()) {
            this.matchDamageDealt += Math.max(1, Math.round(e.dmg));
          }
          const big = e.dmg >= 45;
          const isSmash = sim.isRoastMode();
          const txt = isSmash
            ? `+${Math.max(1, Math.round(e.dmg * 1.55))}%`
            : `-${Math.max(1, Math.round(e.dmg))}`;
          const sp = popPix(txt, V3(e.x + R(-0.16, 0.16), e.y + 1.05, 0.55), {
            color: big ? '#ffe258' : isSmash ? '#ffa94d' : '#ff6c58',
            outline: '#1a0c0a',
            h: 0.52,
            life: 1.08,
            rise: 1.15,
            big,
          });
          sp.renderOrder = 45;

          const hitP = V3(e.x, e.y + 0.45, 0.36);
          const featherCols = [0xffffff, 0xfaf6e8, 0xffe478];
          const n = Math.min(14, 6 + Math.round(e.dmg * 0.15));
          for (let i = 0; i < n; i++) {
            addDebris(
              hitP.clone().add(V3(R(-0.2, 0.2), R(-0.15, 0.25), R(-0.15, 0.25))),
              V3(R(-4.2, 4.2), R(2.6, 6.8), R(-2.2, 2.5)),
              0.11 * R(0.75, 1.3),
              featherCols[i % featherCols.length],
              R(0.95, 1.55),
              0.28,
              0.55,
            );
          }
          fxSparks(hitP, 0xfff5d6, 7, 4.0, { life: 0.32 });

          this.sfx.hurt(e.x, e.y, e.dmg, victim?.bird ?? 'duck');
          break;
        }

        case 'swap': {
          const p0 = V3(e.x0, e.y0, 0.4);
          const p1 = V3(e.x1, e.y1, 0.4);
          fxRing(p0, 0xd878ff, 1.85, { billboard: true, life: 0.4, width: 0.24, bright: 2.4 });
          fxRing(p1, 0xffe066, 1.85, { billboard: true, life: 0.4, width: 0.24, bright: 2.4 });
          trailSeg(p0, p1, 0xd878ff, 0.2, { life: 0.35, bright: 2.8, spark: 1 });
          fxSparks(p0, 0xe298ff, 14, 5.5, { life: 0.38, hot: true });
          fxSparks(p1, 0xffe478, 14, 5.5, { life: 0.38, hot: true });
          this.sfx.equip(1.55);
          break;
        }

        case 'coin': {
          // 落水赏金已累计在 sim.coinsEarnedInMatch，待结算时统一入账存档！
          const cp = V3(e.x, e.y, 0.42);
          for (let i = 0; i < 8; i++) {
            addDebris(
              cp.clone(),
              V3(R(-3.2, 3.2), R(4.2, 7.6), R(-1.5, 1.8)),
              0.13,
              0xffd842,
              R(0.85, 1.35),
              1.0,
              0.52,
            );
          }
          const tag = popPix(`+${e.amount}币`, cp.clone().add(V3(0, 0.65, 0.15)), {
            color: '#ffe258',
            outline: '#1e1106',
            h: 0.5,
            life: 1.25,
            rise: 1.15,
            big: e.amount >= 30,
          });
          tag.renderOrder = 46;
          this.sfx.crate('ammo', true, e.x, e.y);
          break;
        }

        case 'splash': {
          const isMagma = sim.terrain.biome === 'magma';
          const cols = isMagma ? [0xff9c38, 0xff5420, 0xffe066] : [0xeaf8ff, 0x78d2ff, 0xffffff];
          const p = V3(e.x, sim.waterY + 0.08, 0.35);
          fxRing(p, cols[1], 1.85, { billboard: true, life: 0.42, width: 0.24, bright: 2.0 });
          fxSparks(p, cols[0], 18, 6.2, { dir: V3(0, 1, 0), dirK: 1.4, life: 0.52, grav: 12 });
          for (let i = 0; i < 10; i++) {
            addDebris(
              p.clone().add(V3(R(-0.25, 0.25), 0.05, R(-0.2, 0.25))),
              V3(R(-2.2, 2.2), R(4.2, 8.0), R(-1.2, 1.5)),
              0.12 * R(0.7, 1.2),
              cols[i % cols.length],
              R(0.55, 0.95),
              1,
              0.45,
            );
          }
          if (sim.phase !== 'turn') {
            const sy = Math.max(sim.waterY + 1.2, e.y);
            this.actionFocusX = e.x;
            this.actionFocusY = sy;
            if (sim.projs.length === 0) {
              this.boomHoldX = e.x;
              this.boomHoldY = sy;
              this.boomHoldT = Math.max(this.boomHoldT, 0.9);
            }
          }
          this.sfx.splash(e.x, e.y);
          break;
        }

        case 'die': {
          const w = sim.worms.find(item => item.id === e.wormId);
          const myTeam = this.myTeam();
          if (e.drowned && w && w.team !== myTeam) {
            this.matchGeeseDrowned++;
          }
          const dieY = Math.max(sim.waterY + 1.2, e.y);
          this.boomHoldX = e.x;
          this.boomHoldY = dieY;
          this.boomHoldT = Math.max(this.boomHoldT, 1.35);
          this.actionFocusX = e.x;
          this.actionFocusY = dieY;
          this.panActive = false;
          // 决胜绝杀瞬间：触发电影级子弹时间慢动作特写！
          const rem0 = sim.worms.some(it => it.team === 0 && it.alive);
          const rem1 = sim.worms.some(it => it.team === 1 && it.alive);
          if (!rem0 || !rem1) {
            hitstop(0.06);
            slowmo(0.52, 0.28);
            this.platform.vibrate('heavy');
          }

          const p = V3(e.x, Math.max(sim.waterY + 0.2, e.y + 0.35), 0.4);
          if (!e.drowned) {
            fxSmoke(p, 0xd8d0c5, 6, { s: 0.35, r: 0.35, up: 1.1, life: 1.1, alpha: 0.42 });
            fxSparks(p, w?.team === myTeam ? 0xff7058 : 0x64bfff, 12, 4.5, { life: 0.45, hot: true });
          }
          if (w) {
            const tag = popPix(e.drowned ? `${w.name} 落海` : `${w.name} 退场`, p.clone().add(V3(0, 0.75, 0.15)), {
              color: w.team === myTeam ? '#ff9684' : '#8fd4ff',
              outline: '#160d09',
              h: 0.44,
              life: 1.35,
              rise: 0.95,
            });
            tag.renderOrder = 45;
          }
          this.sfx.die(e.x, e.y, e.drowned);
          break;
        }

        case 'crate': {
          const p = V3(e.x, e.y + 0.4, 0.38);
          if (e.picked) {
            let picker: (typeof sim.worms)[number] | null = null;
            let bestD = 3.2;
            for (const w of sim.worms) {
              if (!w.alive) continue;
              const d = Math.hypot(w.x - e.x, w.y - e.y);
              if (d < bestD) {
                bestD = d;
                picker = w;
              }
            }
            if (picker) this.actors.get(picker.id)?.triggerPickup(e.kind);
            if (e.kind === 'heal') {
              fxHeal(p);
              const sp = popPix('+35', p.clone().add(V3(0, 0.75, 0.15)), {
                color: '#7ef59a',
                outline: '#0d2212',
                h: 0.52,
                life: 1.1,
                rise: 1.05,
              });
              sp.renderOrder = 45;
            } else {
              fxRing(p, 0xffd564, 1.5, { billboard: true, life: 0.35, width: 0.2, bright: 2.2 });
              fxSparks(p, 0xffe078, 16, 5.2, { life: 0.45, hot: true });
              const wName = e.weapon ? WEAPON_TEXT[e.weapon]?.name ?? '军火' : '军火';
              const sp = popPix(`+${wName}`, p.clone().add(V3(0, 0.75, 0.15)), {
                color: '#ffdf78',
                outline: '#1c1108',
                h: 0.48,
                life: 1.25,
                rise: 1.0,
              });
              sp.renderOrder = 45;
            }
          } else {
            fxGlow(p, e.kind === 'heal' ? 0x7ef59a : 0xffd564, 1.8, 0.45, 2.4);
            this.say(
              e.kind === 'heal' ? CALLOUTS.crate_heal : CALLOUTS.crate_ammo,
              '',
              1.8,
              e.kind === 'heal' ? '#8ef7a8' : '#ffdf78',
              true,
            );
          }
          this.sfx.crate(e.kind, e.picked, e.x, e.y);
          break;
        }

        case 'mineTick': {
          const p = V3(e.x, e.y + 0.25, 0.36);
          if (e.dud) {
            fxSmoke(p, 0x8a857e, 5, { s: 0.28, r: 0.2, up: 0.7, life: 0.9, alpha: 0.4 });
            const sp = popPix(CALLOUTS.dud, p.clone().add(V3(0, 0.65, 0.15)), {
              color: '#e8dec8',
              outline: '#18120c',
              h: 0.46,
              life: 1.25,
              rise: 0.85,
            });
            sp.renderOrder = 45;
          } else {
            fxGlow(p, 0xff2c24, 1.05, 0.16, 3.0);
            fxRing(p, 0xff3b30, 0.95, { billboard: true, life: 0.2, width: 0.18, bright: 2.2 });
          }
          this.sfx.mineTick(e.x, e.y, !!e.dud);
          break;
        }

        case 'bounce': {
          fxSparks(V3(e.x, e.y, 0.3), 0xffe28a, 4, 2.4, { life: 0.18 });
          this.sfx.bounce(e.x, e.y, e.speed);
          break;
        }

        case 'jump': {
          const w = sim.worms.find(item => item.id === e.wormId);
          if (w) {
            const p = V3(w.x, w.y + 0.1, 0.28);
            fxSmoke(p, 0xded4c3, e.backflip ? 5 : 3, { s: 0.22, r: 0.22, up: 0.35, life: 0.42, alpha: 0.34 });
            this.actors.get(e.wormId)?.triggerJump(e.backflip);
            if (e.backflip) {
              if (w.team === sim.activeTeam && this.isHumanTurn()) {
                this.hud.notifyBackflipVisual();
              }
              fxRing(p, 0xfff0b8, 0.95, { billboard: true, life: 0.28, width: 0.18, bright: 2.1 });
              fxSparks(p, 0x7ef2ff, 8, 4.2, { dir: V3(0, 1, 0), life: 0.28, hot: true });
            }
            this.sfx.jump(w.x, w.y, e.backflip);
          }
          break;
        }

        case 'waterRise': {
          shake(0.32 * TUNE.shake);
          this.say(CALLOUTS.water_rise, `水位升至 ${e.waterY.toFixed(1)}m`, 2.4, '#6ad2ff');
          this.sfx.waterRise();
          break;
        }

        case 'loot': {
          const p = V3(e.x, e.y + 0.45, 0.4);
          if (e.action === 'pick') {
            if (e.kind === 'heal') {
              fxHeal(p);
              const sp = popPix('+35', p.clone().add(V3(0, 0.72, 0.15)), {
                color: '#7ef59a',
                outline: '#0d2212',
                h: 0.52,
                life: 1.1,
                rise: 1.05,
              });
              sp.renderOrder = 45;
              this.sfx.crate('heal', true, e.x, e.y);
            } else {
              const col = e.tier === 'gold' ? 0xffd538 : e.tier === 'purple' ? 0xc864ff : 0x52c4ff;
              fxRing(p, col, 1.6, { billboard: true, life: 0.36, width: 0.22, bright: 2.4 });
              fxSparks(p, col, 16, 5.4, { life: 0.45, hot: true });
              const wName = e.weapon ? WEAPON_TEXT[e.weapon]?.name ?? '军火' : '军火';
              const sp = popPix(`+${wName}`, p.clone().add(V3(0, 0.75, 0.15)), {
                color: e.tier === 'gold' ? '#ffe052' : e.tier === 'purple' ? '#ebb0ff' : '#8ef0ff',
                outline: '#160d09',
                h: 0.5,
                life: 1.3,
                rise: 1.0,
              });
              sp.renderOrder = 46;
              this.sfx.crate('ammo', true, e.x, e.y);
            }
          } else if (e.action === 'sunk') {
            fxRing(V3(e.x, sim.waterY + 0.12, 0.35), 0x70d2ff, 1.2, { billboard: true, life: 0.35, width: 0.16, bright: 1.8 });
            this.sfx.splash(e.x, sim.waterY);
          }
          break;
        }

        case 'gadget': {
          const p = V3(e.x, e.y + 0.7, 0.45);
          const colMap: Record<string, number> = {
            freeze_sea: 0x6ce8ff,
            meteor_altar: 0xff6b2c,
            airstrike_radar: 0xff3b30,
            toxic_valve: 0xb6ff2c,
            geyser: 0x38ffd8,
            storm_tower: 0xa266ff,
          };
          const cHex = colMap[e.kind] ?? 0xffe052;
          shake(0.36 * TUNE.shake, 26, 22);
          fxRing(p, cHex, 2.8, { billboard: true, life: 0.52, width: 0.28, bright: 2.8 });
          fxSparks(p, cHex, 22, 8.2, { dir: V3(0, 1, 0), dirK: 1.1, life: 0.55, hot: true });
          this.sfx.equip(1.48);
          this.platform.vibrate('heavy');
          break;
        }

        case 'seaFreeze': {
          shake(0.42 * TUNE.shake, 22, 18);
          fxRing(V3(this.camX, e.waterY + 0.3, 0.4), 0x74f0ff, 5.5, { billboard: true, life: 0.65, width: 0.35, bright: 2.6 });
          this.sfx.waterRise();
          break;
        }

        case 'seaThaw': {
          shake(0.24 * TUNE.shake);
          this.sfx.splash(this.camX, sim.waterY);
          break;
        }

        case 'toxic': {
          const ids = e.hurtWormIds ?? [];
          for (const wid of ids) {
            const w = sim.worms.find(item => item.id === wid);
            if (!w) continue;
            const p = V3(w.x, w.y + 0.5, 0.42);
            fxSparks(p, 0x9bff2c, 12, 4.2, { life: 0.42, hot: true });
            const sp = popPix('-18 毒雾', p.clone().add(V3(0, 0.65, 0.15)), {
              color: '#c8ff4a',
              outline: '#162406',
              h: 0.48,
              life: 1.25,
              rise: 0.95,
            });
            sp.renderOrder = 46;
            this.sfx.hurt(w.x, w.y, 18);
          }
          break;
        }

        case 'turn': {
          this.panActive = false;
          this.boomHoldT = 0;
          this.actionFocusX = null;
          this.slingDragging = false;
          this.slingCancel = false;
          this.slingCamLocked = false;
          this.retreatGoalX = null;
          this.hud.toggleCrate(false);
          this.chargeHoldPower = 0;
          this.oscChargeActive = false;
          this.pendingCancelCharge = false;
          this.pendingDirectAim = null;
          this.pendingTargetX = null;
          this.pendingTargetY = null;
          this.turnLocateT = 3.6;
          this.inp.resetStick();
          this.inp.latchFire();
          const w = sim.worms.find(item => item.id === e.wormId);
          if (w) this.actors.get(w.id)?.triggerTurnStart();
          const myTeam = this.myTeam();
          const wName = w ? w.name : '';
          if (this.onlineMatch) {
            const pInfo = this.onlineMatch.info.players[e.team];
            const isMe = e.team === myTeam;
            const col = isMe ? '#75ff8e' : '#ff8a80';
            const sub = isMe ? `第 ${e.round} 轮 · 轮到你开火!` : `第 ${e.round} 轮 · 对手回合`;
            this.say(`${pInfo.nick} · ${wName}`, sub, 1.65, col, true);
            this.sfx.turn(isMe ? 0 : 1);
          } else {
            const tName = TEAM_NAMES[e.team];
            const col = e.team === 0 ? '#75ff8e' : '#ff8a80';
            const sub =
              sim.mode === 'hotseat'
                ? `第 ${e.round} 轮 · 请 ${tName} 接手操控`
                : `第 ${e.round} 轮`;
            this.say(`${tName} · ${wName}`, sub, 1.55, col, true);
            this.sfx.turn(e.team);
          }
          break;
        }

        case 'banner': {
          const col =
            e.tone === 'red' ? '#ff826e' : e.tone === 'blue' ? '#78c8ff' : e.tone === 'gold' ? '#ffe066' : '#fff5dc';
          this.say(e.text, e.sub ?? '', 2.2, col);
          break;
        }
      }
    }
  }

  private say(text: string, sub = '', life = 2.0, col = '#fff5dc', small = false): void {
    if (small && !this.banner.small && this.banner.t < this.banner.life - 0.45) return;
    this.banner = { text, sub, t: 0, life, col, small };
  }

  private drawBanner(rdt: number): void {
    const b = this.banner;
    b.t += rdt;
    const L = this.L;
    L.text.hide('worm.banner');
    L.text.hide('worm.banner.sub');

    const alpha =
      b.life <= 0 ? 0 : Math.max(0, Math.min(1, b.t / 0.14, (b.life - b.t) / 0.32));
    const visible =
      alpha > 0.01 &&
      this.appScreen === 'play' &&
      this.endT < 0 &&
      !this.hud.paused &&
      !this.slingDragging &&
      !!b.text;

    if (!visible) {
      this.qBanner.hide();
      return;
    }

    const k = Math.max(0.56, Math.min(1.0, Math.min(L.h / 720, L.w / 1280)));
    const bw = Math.round((b.small ? 340 : 496) * k);
    const bh = Math.round((b.sub ? 68 : 46) * k);
    const combatU = Math.min(L.w / 1536, L.h / (L.w / Math.max(1, L.h) > 1.6 ? 856 : 1024));
    const hasHazardPill =
      !!this.sim &&
      (this.sim.iceRoundsLeft > 0 ||
        this.sim.stormRoundsLeft > 0 ||
        this.sim.ceilingHazardY <= this.sim.terrain.worldH + 0.4 ||
        (this.sim.scavengeMode && this.sim.round === 1));
    const baseTop = (this.sim?.mutators.size ? 188 : 150) + (hasHazardPill ? 44 : 0);
    const minTopY = Math.round(baseTop * combatU + bh * 0.54);
    const by = Math.max(Math.round(L.h * (hasHazardPill ? 0.25 : this.sim?.mutators.size ? 0.235 : 0.195)), minTopY);

    this.qBanner.update(
      L,
      Math.round(L.w * 0.5),
      by,
      bw,
      bh,
      `bnC1|${b.text}|${b.sub}|${b.col}|${b.small}`,
      (ctx, w, h) => {
        ctx.beginPath();
        ctx.roundRect(10 * k, 4 * k, w - 20 * k, h - 8 * k, (h - 8 * k) * 0.5);
        const bg = ctx.createLinearGradient(0, 4 * k, 0, h - 4 * k);
        bg.addColorStop(0, 'rgba(18, 42, 92, 0.84)');
        bg.addColorStop(1, 'rgba(8, 20, 48, 0.90)');
        ctx.fillStyle = bg;
        ctx.fill();
        ctx.lineWidth = Math.max(2, 2.8 * k);
        ctx.strokeStyle = 'rgba(130, 212, 255, 0.72)';
        ctx.stroke();
        drawBrawlText(ctx, b.text, w * 0.5, b.sub ? 22 * k : h * 0.5, {
          size: Math.round((b.small ? 18 : 22) * k),
          color: b.col,
          maxWidth: w - 42 * k,
        });
        if (b.sub) {
          drawBrawlText(ctx, b.sub, w * 0.5, 46 * k, {
            size: Math.round(13 * k),
            color: '#d9eeff',
            maxWidth: w - 42 * k,
          });
        }
      },
      { alpha, scale: 0.96 + 0.04 * alpha },
    );
  }

  private dropCrateNow() {
    const c = this.sim.spawnSupplyCrate();
    if (c) {
      this.sfx.crate(c.kind, false, c.x, c.y);
      this.say(
        c.kind === 'heal' ? CALLOUTS.crate_heal : CALLOUTS.crate_ammo,
        '',
        1.8,
        c.kind === 'heal' ? '#8ef7a8' : '#ffdf78',
        true,
      );
    }
    return c;
  }

  private waterRiseNow() {
    this.sim.triggerWaterRise();
    shake(0.3 * TUNE.shake);
    this.sfx.waterRise();
    this.say(CALLOUTS.water_rise, `目标水位 ${this.sim.waterTargetY.toFixed(1)}m`, 2.2, '#6ad2ff');
    return this.sim.waterTargetY;
  }

  private installDh(): void {
    dh.add({
      screen: () => this.appScreen,
      uiCanvasCount: () => getBrawlCanvasCreatedCount(),
      save: () => ({ ...this.save }),
      onlineState: () => ({
        conn: this.net.state,
        playerId: this.net.playerId,
        onlineCount: this.net.onlineCount,
        pingMs: this.net.pingMs,
        queueStatus: this.net.queueStatus,
        queueElapsedSec: this.net.queueElapsedSec,
        keypadCode: this.onlineView.codeInput,
        room: this.net.room,
        match: this.onlineMatch
          ? {
              isQuickMatch: this.onlineMatch.info.isQuickMatch,
              roomCode: this.onlineMatch.info.roomCode,
              myTeam: this.onlineMatch.info.myTeam,
              players: this.onlineMatch.info.players,
              peerOnline: this.onlineMatch.peerOnline,
              aiTakeover: this.onlineMatch.aiTakeover,
              rematchVotes: this.onlineMatch.rematchVotes,
            }
          : null,
        lastError: this.net.lastError,
      }),
      connectWs: (wsUrl?: string) => {
        this.net.ensureConnected(wsUrl);
        return this.net.state;
      },
      setKeypadCode: (code: string) => {
        this.onlineView.codeInput = String(code ?? '').replace(/\D/g, '').slice(0, 4);
        return this.onlineView.codeInput;
      },
      createRoom: () => {
        this.openLobby(false, 'online');
        this.net.createRoom();
        return true;
      },
      joinRoom: (code: string) => {
        this.openLobby(false, 'online');
        this.onlineView.codeInput = String(code ?? '').replace(/\D/g, '').slice(0, 4);
        this.net.joinRoom(code);
        return true;
      },
      joinQueue: () => {
        this.openLobby(false, 'online');
        this.net.joinQuickQueue();
        return true;
      },
      leaveQueue: () => {
        this.net.leaveQuickQueue();
        return true;
      },
      roomAddBot: () => {
        this.net.updateRoom({ addBot: true });
        return true;
      },
      roomReady: (ready = true) => {
        this.net.updateRoom({ ready });
        return true;
      },
      roomStart: () => {
        this.net.startRoomMatch();
        return true;
      },
      pause: (on?: boolean) => {
        this.setPaused(on ?? !this.hud.paused);
        return this.hud.paused;
      },
      openLobby: (tab?: LobbySubScreen) => {
        this.openLobby(false, tab ?? 'home');
        return { screen: this.appScreen, tab: this.lobby.mode };
      },
      lobbyTab: (tab: LobbySubScreen) => {
        this.openLobby(false, tab);
        if (tab === 'chest' && !this.plaza.chestActive) {
          this.tryBeginSupplyChest();
        }
        this.snapPlazaCameraNow();
        return this.lobby.mode;
      },
      tapChest: () => {
        const res = this.plaza.tapChest();
        if (res === 'opened') this.plaza.syncRoster(this.save);
        return { res, opened: this.plaza.chestOpened, result: this.plaza.chestResult };
      },
      b1Tab: (tab: 'skins' | 'emotes' | 'graves') => {
        this.openLobby(false, 'brawlers');
        this.lobby.wardrobeTab = tab;
        this.plaza.clearHeroEmote();
        this.lobby.wardrobeBubbleTimer = 0;
        this.lobby.wardrobeBubbleEmote = null;
        if (tab === 'graves') this.plaza.syncGravePreview(this.save.equippedGrave);
        this.plaza.showGravePreview = tab === 'graves';
        this.snapPlazaCameraNow();
        return this.lobby.wardrobeTab;
      },
      previewEmote: (id: EmoteId) => {
        this.plaza.triggerHeroEmote(id);
        this.lobby.wardrobeBubbleEmote = id;
        this.lobby.wardrobeBubbleTimer = 2.6;
        return id;
      },
      chestOdds: (on: boolean) => {
        this.lobby.chestOddsOpen = on;
        return this.lobby.chestOddsOpen;
      },
      emoteWheel: (open: boolean) => {
        this.hud.emoteWheelOpen = open;
        return this.hud.emoteWheelOpen;
      },
      fireEmote: (id: EmoteId) => {
        const w = this.sim?.activeWorm;
        if (w) this.playBattleEmote(w.id, id);
        return id;
      },
      perf: () => ({
        calls: GL.renderer?.info.render.calls ?? 0,
        tris: GL.renderer?.info.render.triangles ?? 0,
        geoms: GL.renderer?.info.memory.geometries ?? 0,
      }),
      upgradeHero: (hid: HeroId) => {
        return this.tryUpgradeOrUnlockHero(hid);
      },
      openGallery: (yaw?: number) => {
        this.openGallery(yaw);
        return { screen: this.appScreen, yaw: this.gallery.yaw };
      },
      galleryYaw: (yaw: number) => {
        this.gallery.setYaw(yaw);
        return this.gallery.yaw;
      },
      roundMode: (m?: ActorRoundMode) => {
        if (m === 'bevel' || m === 'plush' || m === 'sharp') {
          return setActorRoundMode(m);
        }
        return cycleActorRoundMode();
      },
      look: (id?: RenderLookId) => {
        if (id && (RENDER_LOOK_IDS as readonly string[]).includes(id)) {
          const p = setRenderLook(id);
          return { id: p.id, label: p.label, desc: p.desc };
        }
        const p = cycleRenderLook();
        return { id: p.id, label: p.label, desc: p.desc };
      },
      startStage: (stageId = 1) => {
        const st = this.startCampaignStage(stageId);
        return {
          stage: st.id,
          name: st.name,
          mapId: st.mapId,
          biome: st.biome,
          mutators: st.fixedMutators,
        };
      },
      startMap: (mapId: MapId, seed = 101, microVariant = false) => {
        return this.startMap(mapId, seed, microVariant);
      },
      listMaps: () => MAP_IDS.map(id => {
        const spec = getMapSpec(id);
        const dims = getMapDims(id);
        return { id, name: spec.name, biome: spec.biome, size: spec.sizeClass, sizeLabel: dims.sizeLabel, worldW: dims.worldW, worldH: dims.worldH };
      }),
      openSlot: () => {
        this.openSlotMachine();
        return [...this.lobby.rolledMutators];
      },
      pullSlot: () => {
        return [...this.lobby.triggerLeverSpin()];
      },
      startBrawl: (muts?: MutatorId[]) => {
        return this.startChaosBrawl(
          muts && muts.every(m => MUTATOR_IDS.includes(m)) ? muts : undefined,
        );
      },
      startRankedDemo: (queueMode: OnlineQueueMode = 'ranked', seed = 2026, mapId?: MapId) => {
        return this.startLocalScavengeMatch(queueMode, seed, mapId);
      },
      openLoadout: (open = true) => {
        if (this.appScreen !== 'lobby') this.openLobby(false, 'home');
        this.lobby.setMode('home');
        this.lobby.loadoutModalOpen = open;
        this.lobby.rankModalOpen = false;
        return this.lobby.loadoutModalOpen;
      },
      openLeaderboard: (open = true) => {
        if (this.appScreen !== 'lobby') this.openLobby(false, 'home');
        this.lobby.setMode('home');
        this.lobby.rankModalOpen = open;
        this.lobby.loadoutModalOpen = false;
        if (open) {
          this.net.ensureConnected();
          this.net.requestLeaderboard();
        }
        return this.lobby.rankModalOpen;
      },
      triggerGadget: (idx = 0) => {
        const s = this.sim;
        const g = s.gadgets[idx];
        const aw = s.activeWorm;
        if (!g || !aw) return null;
        aw.x = g.x;
        aw.y = g.y + 0.5;
        const it = emptyIntent();
        it.activateGadget = true;
        const evs = s.step(1 / 60, it);
        this.handleEvents(evs);
        if (s.terrain.version !== this.lastTerrainVer) {
          this.lastTerrainVer = s.terrain.version;
          this.arenaView.rebuildTerrain(s.terrain);
        }
        this.arenaView.sync(s, clock.time, this.camX, this.camY);
        return {
          kind: g.kind,
          usesLeft: g.usesLeft,
          iceRoundsLeft: s.iceRoundsLeft,
          ceilingHazardY: s.ceilingHazardY,
        };
      },
      upgrade: (kind: 'atk' | 'hp' = 'atk') => {
        const ok = this.tryUpgradeCamp(kind);
        return { ok, coins: this.save.coins, atkLv: this.save.atkLv, hpLv: this.save.hpLv };
      },
      forceWin: (team: 0 | 1 = 0) => {
        const s = this.sim;
        let simDmg = 0;
        for (const w of s.worms) {
          if (w.team !== team) {
            simDmg += Math.max(0, Math.round(w.hp));
            w.alive = false;
            w.hp = 0;
          }
        }
        if (team === 0 && this.matchDamageDealt === 0) {
          this.matchDamageDealt = Math.max(360, simDmg);
          const lead = s.worms.find(w => w.team === 0);
          if (lead && lead.damageDealt === 0) lead.damageDealt = this.matchDamageDealt;
        }
        s.winner = team;
        s.phase = 'over';
        this.endT = 0.8;
        this.hud.on = false;
        this.hud.hideAllText();
        this.lastReward = this.settleMatchRewards(s);
        return this.lastReward;
      },
      match: (seed?: number, mode?: Mode) => {
        this.activeBrawlMutators = [];
        this.start(seed ?? Math.floor(1 + Math.random() * 999999), mode);
        return this.seed;
      },
      bot: (on = true) => {
        this.setBot(on);
        return this.botOn;
      },
      hotseat: (on = true) => {
        this.setHotseat(on);
        return this.humanMode === 'hotseat';
      },
      sim: () => this.sim,
      setSpecies: (sp: SpeciesId) => {
        this.setSpecies(sp, true);
        this.syncActors(0);
        return this.sim.species;
      },
      setMove: (ms: MoveStyle) => {
        this.setMoveStyle(ms, true);
        return this.sim.moveStyle;
      },
      setRule: (pr: PlayRule) => {
        this.setPlayRule(pr, true);
        return this.sim.playRule;
      },
      slingPreview: (facing: 1 | -1 = 1, aim = 0.52, power = 0.72, cancel = false) => {
        this.slingDragging = true;
        this.slingCancel = cancel;
        this.slingAimCur = { facing, aim, power };
        this.slingStartX = Math.round(this.L.w * 0.44);
        this.slingStartY = Math.round(this.L.h * 0.54);
        if (cancel) {
          this.slingLastX = Math.round(this.L.w * 0.76);
          this.slingLastY = Math.round(this.L.h * 0.13);
        } else {
          this.slingLastX = Math.round(this.slingStartX - facing * 136);
          this.slingLastY = Math.round(this.slingStartY + 86);
        }
        const w = this.sim.activeWorm;
        if (w && !cancel) {
          w.facing = facing;
          w.aim = aim;
          this.sim.charging = true;
          this.sim.charge = power;
        }
        return this.slingAimCur;
      },
      setAim: (deg: number, facing?: 1 | -1) => {
        const w = this.sim.activeWorm;
        const rad = clamp((deg * Math.PI) / 180, -1.22, 1.48);
        if (w) {
          w.aim = rad;
          if (facing) w.facing = facing;
          this.pendingDirectAim = { aim: rad, facing };
        }
        return { aimDeg: Math.round((rad * 180) / Math.PI), facing: w?.facing ?? 1 };
      },
      chargePreview: (pct = 74, cancelHover = false, lastPct?: number) => {
        const w = this.sim.activeWorm;
        const norm = clamp(pct / 100, 0.1, 1.0);
        if (lastPct !== undefined && w) {
          const lm = clamp(lastPct / 100, 0, 1);
          this.lastWormPower.set(w.id, lm);
          this.lastTeamPower[this.sim.activeTeam] = lm;
        }
        this.oscChargeActive = true;
        this.oscChargeVal = norm;
        this.inp.stick.fireDown = true;
        this.inp.stick.fireCancel = cancelHover;
        this.sim.charging = !cancelHover;
        this.sim.charge = cancelHover ? 0 : norm;
        return { pct: Math.round(norm * 100), cancelHover };
      },
      tapJump: (backflip = false) => {
        if (backflip) {
          this.hud.notifyBackflipVisual();
          this.inp.triggerBackflip();
        } else {
          this.inp.triggerJump();
        }
        return true;
      },
      state: () => {
        const s = this.sim;
        const aw = s.activeWorm;
        const lastMem = aw ? (this.lastWormPower.get(aw.id) ?? this.lastTeamPower[s.activeTeam] ?? 0) : 0;
        return {
          screen: this.appScreen,
          paused: this.hud.paused,
          stageId: s.stage?.id ?? null,
          mutators: [...s.mutators],
          seed: s.seed,
          mode: s.mode,
          species: s.species,
          moveStyle: s.moveStyle,
          playRule: s.playRule,
          biome: s.terrain.biome,
          mapId: s.terrain.mapId,
          sizeClass: s.terrain.sizeClass,
          worldW: s.terrain.worldW,
          worldH: s.terrain.worldH,
          terrainVer: s.terrain.version,
          phase: s.phase,
          round: s.round,
          totalTurns: s.totalTurns,
          activeTeam: s.activeTeam,
          activeId: s.activeId,
          weapon: s.weapon,
          aimDeg: aw ? Math.round((aw.aim * 180) / Math.PI) : 0,
          facing: aw?.facing ?? 1,
          charging: this.oscChargeActive || s.charging,
          chargePct: Math.round((this.oscChargeActive ? this.oscChargeVal : s.charge) * 100),
          chargeCancel: !!this.inp.stick.fireCancel,
          lastShotPct: Math.round(lastMem * 100),
          panActive: this.panActive,
          camX: Math.round(this.camX * 100) / 100,
          camY: Math.round(this.camY * 100) / 100,
          boomHoldT: Math.round(this.boomHoldT * 100) / 100,
          actionFocusX: this.actionFocusX === null ? null : Math.round(this.actionFocusX * 100) / 100,
          cardMana: s.cardMana,
          cardHand: [...s.cardHand],
          slingLeapArmed: s.slingLeapArmed,
          moveBudgetLeft: Math.round(s.moveBudgetLeft * 10) / 10,
          turnTimer: Math.round(s.turnTimer * 10) / 10,
          wind: Math.round(s.wind * 100) / 100,
          waterY: Math.round(s.waterY * 100) / 100,
          winner: s.winner,
          crateOpen: this.hud.crateOpen,
          overview: this.overviewOn,
          projs: s.projs.length,
          crates: s.crates.filter(c => c.alive).length,
          barrels: s.barrels.filter(b => b.alive).length,
          mines: s.mines.filter(m => m.alive).length,
          worms: s.worms.map(w => ({
            id: w.id,
            name: w.name,
            team: w.team,
            hp: Math.round(w.hp),
            smashPct: Math.round(w.smashPct),
            alive: w.alive,
            drowned: w.drowned,
            x: Math.round(w.x * 10) / 10,
            y: Math.round(w.y * 10) / 10,
          })),
        };
      },
      crate: (open?: boolean) => {
        this.hud.toggleCrate(open);
        return this.hud.crateOpen;
      },
      pickWeapon: (w: WeaponId) => {
        if (WEAPON_IDS.includes(w)) {
          this.sim.weapon = w;
          if (this.sim.phase === 'turn') {
            const it = emptyIntent();
            it.selectWeapon = w;
            const evs = this.sim.step(1 / 120, it);
            this.handleEvents(evs);
          }
          this.hud.toggleCrate(false);
        }
        return this.sim.weapon;
      },
      overview: (on?: boolean) => {
        const next = on ?? !this.overviewOn;
        this.setOverview(next, true);
        this.introCamT = 0;
        if (next) {
          this.camX = 0;
          this.camY = this.mapOverviewY();
          this.camZ = this.mapOverviewZ();
          this.applyCameraImmediate();
        } else {
          this.updateCamera(0.5);
        }
        this.syncCameraMatrixNow();
        return this.overviewOn;
      },
      fireNow: (angleDeg?: number, power = 0.78) => {
        const s = this.sim;
        const w = s.activeWorm;
        if (w && w.alive) {
          if (angleDeg !== undefined) {
            const rad = (angleDeg * Math.PI) / 180;
            if (Math.abs(angleDeg) > 90) {
              w.facing = Math.cos(rad) >= 0 ? 1 : -1;
              w.aim = Math.asin(clamp(Math.sin(rad), -0.98, 0.98));
            } else {
              w.aim = clamp(rad, -1.35, 1.45);
            }
          }
          const prevMode = s.mode;
          if (s.mode === 'bot' || (s.mode === 'ai' && s.activeTeam === 1)) {
            s.mode = 'hotseat';
          }
          const it = emptyIntent();
          if (s.weapon === 'jetpack') {
            it.toggleJet = true;
          } else {
            const shotPow = clamp(power, 0.1, 1);
            it.fireRelease = true;
            it.firePower = shotPow;
            if (WEAPONS[s.weapon].charge) {
              this.lastWormPower.set(w.id, shotPow);
              this.lastTeamPower[s.activeTeam] = shotPow;
            }
          }
          const evs = s.step(1 / 60, it);
          s.mode = prevMode;
          this.handleEvents(evs);
          this.panActive = false;
        }
        return { weapon: s.weapon, projs: s.projs.length, phase: s.phase, activeId: s.activeId };
      },
      waterRise: () => this.waterRiseNow(),
      dropCrate: () => {
        const c = this.dropCrateNow();
        return c ? { id: c.id, kind: c.kind, weapon: c.weapon, x: c.x, y: c.y } : null;
      },
      skip: (sec = 10) => {
        const s = this.sim;
        const prevMode = s.mode;
        s.mode = 'bot';
        const stepDt = 1 / 30;
        const steps = Math.max(1, Math.min(9000, Math.round(sec / stepDt)));
        for (let i = 0; i < steps; i++) {
          s.step(stepDt, null);
          if (s.phase === 'over') break;
        }
        s.mode = prevMode;
        if (s.terrain.version !== this.lastTerrainVer) {
          this.lastTerrainVer = s.terrain.version;
          this.arenaView.rebuildTerrain(s.terrain);
        }
        this.syncActors(0);
        this.syncProjectiles(0);
        if (s.phase === 'over' && this.endT < 0) {
          this.endT = 1.5;
          this.hud.on = false;
          this.hud.hideAllText();
        }
        return {
          matchTime: Math.round(s.matchTime * 10) / 10,
          round: s.round,
          phase: s.phase,
          winner: s.winner,
          terrainVer: s.terrain.version,
        };
      },
    });
  }
}
