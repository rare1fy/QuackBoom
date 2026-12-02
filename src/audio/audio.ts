// Audio: Web Audio graph + WeChat Mini-Game WebAudio adapter + Procedural Arcade Brawl BGM Synthesizer.
// Samples are bundled inline (mp3 -> base64) and decoded on first unlock; works seamlessly in Browser & WeChat Mini-Game.
import { setCueHandler, type Cue } from './cues';
import { DEVICE } from '../present/look/perf';

const files = import.meta.glob('../assets/audio/*.mp3', { eager: true, query: '?inline', import: 'default' }) as Record<string, string>;
const byName: Record<string, string> = {};
for (const [p, url] of Object.entries(files)) byName[p.split('/').pop()!.replace('.mp3', '')] = url;
const variants = (prefix: string) => Object.keys(byName).filter(n => n.startsWith(prefix));
const MAX_VOICES = 12;
const AUDIO_PREF_KEY = 'gaga_boom_audio_v1';

/** Dual Promise + Callback decodeAudioData wrapper (100% compatible with WeChat wx.createWebAudioContext and standard browsers) */
function decodeAudioCompat(ctx: BaseAudioContext, ab: ArrayBuffer): Promise<AudioBuffer> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const ok = (buf: AudioBuffer) => {
      if (!settled) {
        settled = true;
        resolve(buf);
      }
    };
    const ng = (err: unknown) => {
      if (!settled) {
        settled = true;
        reject(err);
      }
    };
    try {
      const ret = (ctx as any).decodeAudioData(ab, ok, ng);
      if (ret && typeof ret.then === 'function') {
        ret.then(ok, ng);
      }
    } catch (e) {
      ng(e);
    }
  });
}

/** Pure-JS Base64 decoder (works even in WeChat Mini-Game runtimes lacking globalThis.atob) */
function decodeBase64ToArrayBuffer(b64: string): ArrayBuffer {
  if (typeof globalThis.atob === 'function') {
    const bin = globalThis.atob(b64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr.buffer;
  }
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const lookup = new Uint8Array(256);
  for (let i = 0; i < chars.length; i++) lookup[chars.charCodeAt(i)] = i;
  const clean = b64.replace(/[^A-Za-z0-9+/]/g, '');
  const pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  const byteLen = Math.max(0, Math.floor((clean.length * 3) / 4) - pad);
  const out = new Uint8Array(byteLen);
  let p = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = lookup[clean.charCodeAt(i)];
    const c1 = lookup[clean.charCodeAt(i + 1) || 65];
    const c2 = lookup[clean.charCodeAt(i + 2) || 65];
    const c3 = lookup[clean.charCodeAt(i + 3) || 65];
    const trip = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    if (p < byteLen) out[p++] = (trip >> 16) & 0xff;
    if (p < byteLen) out[p++] = (trip >> 8) & 0xff;
    if (p < byteLen) out[p++] = trip & 0xff;
  }
  return out.buffer;
}

function readAudioPref(): { sfxOn: boolean; musicOn: boolean } {
  try {
    const wxApi = (globalThis as any).wx;
    const raw =
      wxApi && typeof wxApi.getStorageSync === 'function'
        ? wxApi.getStorageSync(AUDIO_PREF_KEY)
        : globalThis.localStorage?.getItem(AUDIO_PREF_KEY);
    if (raw) {
      const p = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return { sfxOn: p.sfxOn !== false, musicOn: p.musicOn !== false };
    }
  } catch {
    /* ignore */
  }
  return { sfxOn: true, musicOn: true };
}

function saveAudioPref(sfxOn: boolean, musicOn: boolean): void {
  const payload = JSON.stringify({ sfxOn, musicOn });
  try {
    const wxApi = (globalThis as any).wx;
    if (wxApi && typeof wxApi.setStorageSync === 'function') {
      wxApi.setStorageSync(AUDIO_PREF_KEY, payload);
      return;
    }
    globalThis.localStorage?.setItem(AUDIO_PREF_KEY, payload);
  } catch {
    /* ignore */
  }
}

export type ArcadeBgmTheme = 'none' | 'lobby' | 'battle' | 'boss';

const midiHz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

// Brawl Stars × Tropical Duck Island arcade synth patterns (16th-note step sequencer)
const BGM_PATTERNS: Record<
  Exclude<ArcadeBgmTheme, 'none'>,
  {
    bpm: number;
    lead: number[];
    bass: number[];
    chords: number[][];
    kick: number[];
    snare: number[];
    hat: number[];
  }
> = {
  // Sunny upbeat tropical brass & marimba plaza theme (C major / Mixolydian)
  lobby: {
    bpm: 118,
    lead: [
      72, 0, 76, 79, 81, 0, 79, 0, 76, 74, 72, 0, 67, 0, 72, 0,
      74, 0, 77, 81, 79, 0, 76, 0, 74, 72, 71, 74, 72, 0, 0, 0,
    ],
    bass: [
      48, 0, 48, 55, 53, 0, 53, 60, 55, 0, 55, 62, 48, 0, 55, 52,
      50, 0, 50, 57, 53, 0, 53, 60, 55, 0, 59, 55, 48, 0, 55, 48,
    ],
    chords: [
      [60, 64, 67],
      [65, 69, 72],
      [67, 71, 74],
      [60, 64, 67],
      [62, 65, 69],
      [65, 69, 72],
      [67, 71, 74],
      [60, 64, 67],
    ],
    kick: [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1],
    hat: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1],
  },
  // Punchy tactical artillery skirmish groove (A minor / Dorian arcade action)
  battle: {
    bpm: 132,
    lead: [
      69, 0, 72, 76, 79, 76, 74, 0, 72, 0, 74, 76, 72, 0, 69, 0,
      69, 0, 72, 76, 81, 0, 79, 76, 74, 76, 74, 72, 69, 0, 0, 0,
    ],
    bass: [
      45, 45, 0, 52, 45, 0, 48, 50, 53, 53, 0, 60, 55, 0, 52, 50,
      45, 45, 0, 52, 48, 0, 55, 48, 50, 0, 52, 0, 45, 0, 52, 45,
    ],
    chords: [
      [57, 60, 64],
      [57, 60, 64],
      [65, 69, 72],
      [67, 71, 74],
      [57, 60, 64],
      [60, 64, 67],
      [62, 65, 69],
      [64, 68, 71],
    ],
    kick: [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1],
    hat: [1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 1],
  },
  // High-stakes Boss Showdown (D minor Phrygian brass + heavy double-kick)
  boss: {
    bpm: 144,
    lead: [
      74, 74, 77, 74, 81, 0, 80, 79, 77, 0, 75, 74, 73, 0, 69, 0,
      74, 0, 77, 81, 86, 0, 84, 81, 79, 77, 75, 74, 74, 0, 0, 0,
    ],
    bass: [
      38, 38, 50, 38, 39, 39, 51, 39, 38, 38, 50, 38, 37, 0, 45, 37,
      38, 38, 50, 38, 43, 43, 55, 43, 41, 0, 39, 0, 38, 38, 45, 38,
    ],
    chords: [
      [62, 65, 69],
      [63, 67, 70],
      [62, 65, 69],
      [61, 64, 69],
      [62, 65, 69],
      [67, 70, 74],
      [65, 69, 72],
      [62, 65, 69],
    ],
    kick: [1, 0, 1, 0, 0, 0, 1, 1, 1, 0, 1, 0, 0, 1, 1, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0],
    hat: [1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 1],
  },
};

class AudioEngine {
  ctx: AudioContext | null = null;
  master!: GainNode;
  sfx!: GainNode;
  music!: GainNode;
  voice!: GainNode;
  lp!: BiquadFilterNode;
  duck!: GainNode;
  hero!: GainNode;
  hush!: GainNode;
  musicHush!: GainNode;
  send: GainNode | null = null;
  wet: GainNode | null = null;
  conv: ConvolverNode | null = null;

  recent: string[] = [];
  buf = new Map<string, AudioBuffer>();
  musicSrc: AudioBufferSourceNode | null = null;
  musicName = '';
  ready = false;
  muted = false;
  sfxEnabled = true;
  musicEnabled = true;

  private bgmTheme: ArcadeBgmTheme = 'none';
  private bgmTimer: ReturnType<typeof setInterval> | null = null;
  private bgmNextNoteTime = 0;
  private bgmStep = 0;
  private noiseHatBuf: AudioBuffer | null = null;
  private lifecycleBound = false;

  constructor() {
    const pref = readAudioPref();
    this.sfxEnabled = pref.sfxOn;
    this.musicEnabled = pref.musicOn;
    this.muted = !this.sfxEnabled && !this.musicEnabled;
  }

  private syncBusGains(): void {
    this.muted = !this.sfxEnabled && !this.musicEnabled;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.sfx.gain.setTargetAtTime(this.sfxEnabled ? 0.72 : 0, t, 0.03);
    this.hero.gain.setTargetAtTime(this.sfxEnabled ? 0.85 : 0, t, 0.03);
    this.music.gain.setTargetAtTime(this.musicEnabled ? 0.34 : 0, t, 0.05);
  }

  setSfxEnabled(on: boolean): void {
    this.sfxEnabled = on;
    saveAudioPref(this.sfxEnabled, this.musicEnabled);
    this.syncBusGains();
  }

  setMusicEnabled(on: boolean): void {
    this.musicEnabled = on;
    saveAudioPref(this.sfxEnabled, this.musicEnabled);
    this.syncBusGains();
    if (on && this.bgmTheme !== 'none') {
      this.ensureBgmScheduler();
    }
  }

  toggleAllAudio(): boolean {
    const next = !(this.sfxEnabled || this.musicEnabled);
    this.sfxEnabled = next;
    this.musicEnabled = next;
    saveAudioPref(this.sfxEnabled, this.musicEnabled);
    this.syncBusGains();
    if (next && this.bgmTheme !== 'none') {
      this.ensureBgmScheduler();
    }
    return next;
  }

  private bindLifecycleOnce(): void {
    if (this.lifecycleBound) return;
    this.lifecycleBound = true;
    const wxApi = (globalThis as any).wx;
    if (wxApi && typeof wxApi.onHide === 'function') {
      wxApi.onHide(() => {
        Promise.resolve(this.ctx?.suspend?.()).catch(() => {});
      });
      wxApi.onShow?.(() => {
        if (this.sfxEnabled || this.musicEnabled) {
          Promise.resolve(this.ctx?.resume?.()).catch(() => {});
          if (this.ctx) this.bgmNextNoteTime = this.ctx.currentTime + 0.06;
        }
      });
    }
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', () => {
        if (!this.ctx) return;
        if (document.hidden) {
          Promise.resolve(this.ctx.suspend?.()).catch(() => {});
        } else if (this.sfxEnabled || this.musicEnabled) {
          Promise.resolve(this.ctx.resume?.()).catch(() => {});
          this.bgmNextNoteTime = this.ctx.currentTime + 0.06;
        }
      });
    }
  }

  async unlock() {
    this.bindLifecycleOnce();
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        await Promise.resolve(this.ctx.resume?.()).catch(() => {});
      }
      this.syncBusGains();
      if (this.bgmTheme !== 'none') this.ensureBgmScheduler();
      return;
    }
    const wxApi = (globalThis as any).wx;
    const AC = (globalThis as any).AudioContext || (globalThis as any).webkitAudioContext;
    const ctx: AudioContext | null =
      wxApi && typeof wxApi.createWebAudioContext === 'function'
        ? wxApi.createWebAudioContext()
        : AC
          ? new AC()
          : null;
    if (!ctx) return;
    this.ctx = ctx;

    this.master = ctx.createGain();
    this.master.gain.value = 0.9;
    if (typeof ctx.createDynamicsCompressor === 'function') {
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -2.5;
      comp.knee.value = 0;
      comp.ratio.value = 20;
      comp.attack.value = 0.001;
      comp.release.value = 0.12;
      this.master.connect(comp);
      comp.connect(ctx.destination);
    } else {
      this.master.connect(ctx.destination);
    }

    this.duck = ctx.createGain();
    this.duck.connect(this.master);
    this.hush = ctx.createGain();
    this.hush.connect(this.duck);
    this.sfx = ctx.createGain();
    this.sfx.gain.value = this.sfxEnabled ? 0.72 : 0;
    this.sfx.connect(this.hush);
    this.hero = ctx.createGain();
    this.hero.gain.value = this.sfxEnabled ? 0.85 : 0;
    this.hero.connect(this.duck);

    // 移动端跳过 ConvolverNode 实时卷积混响（省音频线程 CPU 占用且街机直通音效更干脆）
    if (!DEVICE.isMobile && typeof ctx.createConvolver === 'function') {
      try {
        this.conv = ctx.createConvolver();
        this.send = ctx.createGain();
        this.wet = ctx.createGain();
        this.wet.gain.value = 0;
        this.sfx.connect(this.send);
        this.hero.connect(this.send);
        this.send.connect(this.conv);
        this.conv.connect(this.wet);
        this.wet.connect(this.duck);
      } catch {
        this.conv = null;
      }
    }

    this.musicHush = ctx.createGain();
    this.musicHush.connect(this.duck);
    this.music = ctx.createGain();
    this.music.gain.value = this.musicEnabled ? 0.34 : 0;
    if (typeof ctx.createBiquadFilter === 'function') {
      this.lp = ctx.createBiquadFilter();
      this.lp.type = 'lowpass';
      this.lp.frequency.value = 18000;
      this.lp.Q.value = 0.7;
      this.music.connect(this.lp);
      this.lp.connect(this.musicHush);
    } else {
      this.music.connect(this.musicHush);
    }
    this.setRoom(this.room);

    this.voice = ctx.createGain();
    this.voice.gain.value = 1.0;
    this.voice.connect(this.master);

    // Pre-build short noise buffer for arcade hi-hat & snare
    const hatSamples = Math.max(1, Math.floor(ctx.sampleRate * 0.14));
    this.noiseHatBuf = ctx.createBuffer(1, hatSamples, ctx.sampleRate);
    const hd = this.noiseHatBuf.getChannelData(0);
    for (let i = 0; i < hatSamples; i++) {
      hd[i] = (Math.random() * 2 - 1) * Math.exp((-i / hatSamples) * 5.5);
    }

    // 立即就绪并启动街机 BGM；音效样本分批错峰解码（每批 4 个并让出主线程），避免手机首次点击卡顿 400ms+
    this.ready = true;
    if (this.bgmTheme !== 'none') {
      this.ensureBgmScheduler();
    }
    const entries = Object.entries(byName).filter(([n]) => !n.startsWith('bgm_'));
    const batchSize = DEVICE.isMobile ? 4 : 12;
    const decodeBatch = async (start: number) => {
      const slice = entries.slice(start, start + batchSize);
      await Promise.all(
        slice.map(async ([n, url]) => {
          try {
            let ab: ArrayBuffer;
            if (!url.startsWith('data:')) {
              ab = await (await fetch(url)).arrayBuffer();
            } else {
              ab = decodeBase64ToArrayBuffer(url.slice(url.indexOf(',') + 1));
            }
            this.buf.set(n, await decodeAudioCompat(ctx, ab));
          } catch {
            /* skip broken sample */
          }
        }),
      );
      if (start + batchSize < entries.length) {
        setTimeout(() => {
          void decodeBatch(start + batchSize);
        }, DEVICE.isMobile ? 16 : 0);
      }
    };
    void decodeBatch(0);
  }

  /** Switch procedural Supercell-style arcade BGM ('lobby' | 'battle' | 'boss' | 'none') */
  setArcadeBgm(theme: ArcadeBgmTheme): void {
    if (this.bgmTheme === theme) return;
    this.bgmTheme = theme;
    this.bgmStep = 0;
    if (theme === 'none') {
      if (this.bgmTimer) {
        clearInterval(this.bgmTimer);
        this.bgmTimer = null;
      }
      return;
    }
    this.ensureBgmScheduler();
  }

  private ensureBgmScheduler(): void {
    if (!this.ctx || this.bgmTheme === 'none') return;
    if (this.bgmTimer) return;
    this.bgmNextNoteTime = this.ctx.currentTime + 0.05;
    this.bgmTimer = setInterval(() => this.tickBgmScheduler(), 45);
  }

  private tickBgmScheduler(): void {
    const ctx = this.ctx;
    if (!ctx || this.bgmTheme === 'none') return;
    if (ctx.state !== 'running' || !this.musicEnabled) {
      this.bgmNextNoteTime = ctx.currentTime + 0.08;
      return;
    }
    const pat = BGM_PATTERNS[this.bgmTheme];
    const stepDur = 60 / pat.bpm / 4;
    if (this.bgmNextNoteTime < ctx.currentTime - 0.15) {
      this.bgmNextNoteTime = ctx.currentTime + 0.03;
    }
    while (this.bgmNextNoteTime < ctx.currentTime + 0.14) {
      this.scheduleBgmStep(pat, this.bgmStep, this.bgmNextNoteTime, stepDur);
      this.bgmNextNoteTime += stepDur;
      this.bgmStep = (this.bgmStep + 1) % 32;
    }
  }

  private scheduleBgmStep(
    pat: (typeof BGM_PATTERNS)['lobby'],
    step: number,
    t: number,
    stepDur: number,
  ): void {
    const ctx = this.ctx!;
    const s16 = step % 16;

    // 1) Kick drum
    if (pat.kick[s16]) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(138, t);
      osc.frequency.exponentialRampToValueAtTime(38, t + 0.11);
      g.gain.setValueAtTime(0.32, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
      osc.connect(g);
      g.connect(this.music);
      osc.start(t);
      osc.stop(t + 0.14);
    }

    // 2) Snare / rimshot
    if (pat.snare[s16] && this.noiseHatBuf) {
      const ns = ctx.createBufferSource();
      ns.buffer = this.noiseHatBuf;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      if (typeof ctx.createBiquadFilter === 'function') {
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1850;
        bp.Q.value = 0.9;
        ns.connect(bp);
        bp.connect(g);
      } else {
        ns.connect(g);
      }
      g.connect(this.music);
      ns.start(t);
    }

    // 3) Crisp hi-hat
    if (pat.hat[s16] && this.noiseHatBuf) {
      const ns = ctx.createBufferSource();
      ns.buffer = this.noiseHatBuf;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.065, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
      if (typeof ctx.createBiquadFilter === 'function') {
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 6800;
        ns.connect(hp);
        hp.connect(g);
      } else {
        ns.connect(g);
      }
      g.connect(this.music);
      ns.start(t);
    }

    // 4) Bouncy arcade bassline
    const bassNote = pat.bass[step];
    if (bassNote > 0) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(midiHz(bassNote), t);
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + stepDur * 1.75);
      if (typeof ctx.createBiquadFilter === 'function') {
        const flt = ctx.createBiquadFilter();
        flt.type = 'lowpass';
        flt.frequency.setValueAtTime(620, t);
        flt.frequency.exponentialRampToValueAtTime(190, t + stepDur * 1.6);
        osc.connect(flt);
        flt.connect(g);
      } else {
        osc.connect(g);
      }
      g.connect(this.music);
      osc.start(t);
      osc.stop(t + stepDur * 1.85);
    }

    // 5) Off-beat tropical marimba / brass chord stabs (steps 2, 6, 10, 14...)
    if (step % 4 === 2) {
      const chord = pat.chords[Math.floor(step / 4) % pat.chords.length];
      for (const m of chord) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(midiHz(m), t);
        g.gain.setValueAtTime(0.055, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + stepDur * 1.5);
        osc.connect(g);
        g.connect(this.music);
        osc.start(t);
        osc.stop(t + stepDur * 1.6);
      }
    }

    // 6) Hooky arcade brass / marimba lead melody
    const leadNote = pat.lead[step];
    if (leadNote > 0) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = this.bgmTheme === 'lobby' ? 'triangle' : 'square';
      osc.frequency.setValueAtTime(midiHz(leadNote), t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(this.bgmTheme === 'lobby' ? 0.13 : 0.095, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, t + stepDur * 1.9);
      if (typeof ctx.createBiquadFilter === 'function') {
        const flt = ctx.createBiquadFilter();
        flt.type = 'lowpass';
        flt.frequency.setValueAtTime(this.bgmTheme === 'lobby' ? 2800 : 2100, t);
        osc.connect(flt);
        flt.connect(g);
      } else {
        osc.connect(g);
      }
      g.connect(this.music);
      osc.start(t);
      osc.stop(t + stepDur * 2.0);
    }
  }

  private now() {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  private vo = new Map<string, Promise<AudioBuffer | null>>();
  private voSrc: AudioBufferSourceNode | null = null;
  async voiceLine(url: string) {
    const ctx = this.ctx;
    if (!ctx || !this.sfxEnabled) return;
    let p = this.vo.get(url);
    if (!p) {
      p = (async () => {
        try {
          const ab = !url.startsWith('data:')
            ? await (await fetch(url)).arrayBuffer()
            : decodeBase64ToArrayBuffer(url.slice(url.indexOf(',') + 1));
          return await decodeAudioCompat(ctx, ab);
        } catch {
          return null;
        }
      })();
      this.vo.set(url, p);
    }
    const b = await p;
    if (!b) return;
    this.stopVoice();
    const src = ctx.createBufferSource();
    src.buffer = b;
    src.connect(this.voice);
    const t = this.now();
    src.start(t);
    this.voSrc = src;
    this.duck.gain.cancelScheduledValues(t);
    this.duck.gain.setTargetAtTime(0.55, t, 0.06);
    this.duck.gain.setTargetAtTime(1, t + b.duration, 0.25);
    src.onended = () => {
      if (this.voSrc === src) this.voSrc = null;
    };
  }
  get voicing() {
    return !!this.voSrc;
  }
  stopVoice() {
    if (this.voSrc) {
      try {
        this.voSrc.stop();
      } catch {
        /* ended */
      }
      this.voSrc = null;
      if (this.ctx) this.duck.gain.setTargetAtTime(1, this.now(), 0.2);
    }
  }

  private live: Array<{ src: AudioBufferSourceNode; pri: number; t: number }> = [];
  play(
    name: string,
    o: { gain?: number; rate?: number; jitter?: number; delay?: number; bus?: 'sfx' | 'voice' | 'hero'; pri?: number } = {},
  ) {
    const ctx = this.ctx,
      b = this.buf.get(name);
    if (!ctx || !b || !this.sfxEnabled) return null;
    const pri = o.pri ?? (o.bus === 'hero' ? 2 : 1),
      now = this.now();
    if (o.bus !== 'voice' && this.live.length >= MAX_VOICES) {
      let worst = -1;
      for (let i = 0; i < this.live.length; i++) {
        const v = this.live[i];
        if (
          v.pri <= pri &&
          (worst < 0 || v.pri < this.live[worst].pri || (v.pri === this.live[worst].pri && v.t < this.live[worst].t))
        )
          worst = i;
      }
      if (worst < 0) return null;
      const v = this.live.splice(worst, 1)[0];
      try {
        v.src.stop();
      } catch {
        /* ended */
      }
    }
    const src = ctx.createBufferSource();
    src.buffer = b;
    const j = o.jitter ?? 0.08;
    src.playbackRate.value = (o.rate ?? 1) * (1 + (Math.random() * 2 - 1) * j);
    const g = ctx.createGain();
    g.gain.value = (o.gain ?? 1) * (1 + (Math.random() * 2 - 1) * j * 0.6);
    src.connect(g);
    g.connect(o.bus === 'voice' ? this.voice : o.bus === 'hero' ? this.hero : this.sfx);
    src.start(now + (o.delay ?? 0));
    if (o.bus !== 'voice') {
      const e = { src, pri, t: now };
      this.live.push(e);
      src.onended = () => {
        const i = this.live.indexOf(e);
        if (i >= 0) this.live.splice(i, 1);
      };
    }
    this.recent.push(name);
    if (this.recent.length > 40) this.recent.shift();
    return src;
  }

  hitDuck(k = 1) {
    if (!this.ctx) return;
    const t = this.now();
    for (const [g, d] of [
      [this.hush, 0.6],
      [this.musicHush, 0.72],
    ] as Array<[GainNode, number]>) {
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(g.gain.value, t);
      g.gain.linearRampToValueAtTime(1 - (1 - d) * k, t + 0.01);
      g.gain.setTargetAtTime(1, t + 0.12, 0.06);
    }
  }

  stillness(s: number) {
    if (!this.ctx) return;
    const t = this.now();
    for (const [g, d] of [
      [this.hush, 0.12],
      [this.musicHush, 0.25],
    ] as Array<[GainNode, number]>) {
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(g.gain.value, t);
      g.gain.linearRampToValueAtTime(d, t + 0.04);
      g.gain.setValueAtTime(d, t + s);
      g.gain.linearRampToValueAtTime(1, t + s + 0.35);
    }
  }

  private room: [number, number] = [0.6, 0.16];
  setRoom(r: [number, number]) {
    this.room = r;
    const [decay, w] = r,
      ctx = this.ctx;
    if (!ctx || !this.conv || !this.wet) return;
    const sr = ctx.sampleRate,
      n = Math.max(1, Math.floor(sr * decay)),
      ir = ctx.createBuffer(2, n, sr),
      pre = Math.floor(sr * 0.012);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      let lp = 0;
      for (let i = pre; i < n; i++) {
        const t = (i - pre) / sr,
          a = Math.exp((-6.9 * t) / decay),
          k = 0.55 - 0.4 * (t / decay);
        lp += (Math.random() * 2 - 1 - lp) * k;
        d[i] = lp * a;
      }
    }
    this.conv.buffer = ir;
    this.wet.gain.setTargetAtTime(w, this.now(), 0.1);
  }

  private humSrc: AudioBufferSourceNode | null = null;
  private humG: GainNode | null = null;
  hum(level: number, beat = 0) {
    const ctx = this.ctx;
    if (!ctx || !this.sfxEnabled) return;
    const t = this.now();
    if (level <= 0) {
      if (this.humSrc && this.humG) {
        const s = this.humSrc;
        this.humG.gain.setTargetAtTime(0, t, 0.03);
        s.stop(t + 0.2);
        this.humSrc = null;
        this.humG = null;
      }
      return;
    }
    if (!this.humSrc) {
      const name = variants('ub_hum_')[0],
        b = name ? this.buf.get(name) : null;
      if (!b) return;
      const src = ctx.createBufferSource();
      src.buffer = b;
      src.loop = true;
      const g = ctx.createGain();
      g.gain.value = 0;
      src.connect(g);
      g.connect(this.hero);
      src.start(t, Math.random() * Math.max(0, b.duration - 1));
      this.humSrc = src;
      this.humG = g;
    }
    const pulse = beat > 0 ? 0.75 + 0.25 * Math.cos(t * Math.PI * 2 * 1.6) : 1;
    this.humG!.gain.setTargetAtTime((0.12 + 0.4 * level) * pulse, t, 0.04);
    this.humSrc.playbackRate.setTargetAtTime(0.82 + 0.34 * level, t, 0.05);
  }

  any(prefix: string, o: Parameters<AudioEngine['play']>[1] = {}) {
    const v = variants(prefix);
    if (v.length) this.play(v[Math.floor(Math.random() * v.length)], o);
  }

  noise(dur: number, o: { from: number; to: number; gain: number; type?: BiquadFilterType; q?: number; delay?: number }) {
    const ctx = this.ctx;
    if (!ctx || !this.sfxEnabled) return;
    const n = Math.floor(ctx.sampleRate * dur),
      b = ctx.createBuffer(1, n, ctx.sampleRate),
      d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = b;
    const t = this.now() + (o.delay ?? 0);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.gain), t + dur * 0.15);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    if (typeof ctx.createBiquadFilter === 'function') {
      const f = ctx.createBiquadFilter();
      f.type = o.type ?? 'bandpass';
      f.Q.value = o.q ?? 1.2;
      f.frequency.setValueAtTime(o.from, t);
      f.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t + dur);
      src.connect(f);
      f.connect(g);
    } else {
      src.connect(g);
    }
    g.connect(this.sfx);
    src.start(t);
  }

  tone(freq: number, dur: number, o: { to?: number; gain?: number; type?: OscillatorType; delay?: number } = {}) {
    const ctx = this.ctx;
    if (!ctx || !this.sfxEnabled) return;
    const t = this.now() + (o.delay ?? 0),
      osc = ctx.createOscillator();
    osc.type = o.type ?? 'sine';
    osc.frequency.setValueAtTime(freq, t);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.gain ?? 0.3), t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(this.sfx);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  private decodeName(n: string) {
    const ctx = this.ctx,
      url = byName[n];
    if (!ctx || !url) return Promise.resolve(null);
    if (!url.startsWith('data:'))
      return fetch(url)
        .then(r => r.arrayBuffer())
        .then(ab => decodeAudioCompat(ctx, ab))
        .catch(() => null);
    const ab = decodeBase64ToArrayBuffer(url.slice(url.indexOf(',') + 1));
    return decodeAudioCompat(ctx, ab).catch(() => null);
  }

  private musicWant = '';
  async playMusic(name: string, fade = 1.6, offset = 0) {
    const ctx = this.ctx;
    if (!ctx || this.musicWant === name) return;
    this.musicWant = name;
    let b = this.buf.get(name);
    if (!b) {
      const d = await this.decodeName(name);
      if (!d) return;
      b = d;
      this.buf.set(name, d);
    }
    if (this.musicWant !== name) return;
    const t = this.now();
    if (this.musicSrc) {
      const old = this.musicSrc,
        og = (old as any)._g as GainNode;
      og.gain.cancelScheduledValues(t);
      og.gain.setValueAtTime(og.gain.value, t);
      og.gain.linearRampToValueAtTime(0, t + fade);
      old.stop(t + fade + 0.05);
    }
    const src = ctx.createBufferSource();
    src.buffer = b;
    src.loop = true;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(1, t + fade);
    (src as any)._g = g;
    src.connect(g);
    g.connect(this.music);
    src.start(t, Math.min(offset, Math.max(0, b.duration - 1)));
    this.musicSrc = src;
    this.musicName = name;
    for (const k of [...this.buf.keys()]) if (k.startsWith('bgm_') && k !== name && k !== this.musicPrev) this.buf.delete(k);
    this.musicPrev = name;
  }
  private musicPrev = '';
  stopMusic(fade = 1.5) {
    if (!this.ctx || !this.musicSrc) return;
    const t = this.now(),
      old = this.musicSrc,
      og = (old as any)._g as GainNode;
    og.gain.cancelScheduledValues(t);
    og.gain.setValueAtTime(og.gain.value, t);
    og.gain.linearRampToValueAtTime(0, t + fade);
    old.stop(t + fade + 0.05);
    this.musicSrc = null;
    this.musicName = '';
    this.musicWant = '';
  }
  duckMusic(k: number, hold: number, back = 0.8) {
    if (!this.ctx || !this.musicEnabled) return;
    const t = this.now(),
      g = this.music.gain,
      base = 0.34;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(base * k, t + 0.12);
    g.setValueAtTime(base * k, t + hold);
    g.linearRampToValueAtTime(base, t + hold + back);
  }
  muffle(k: number) {
    if (!this.ctx) return;
    this.lp.frequency.setTargetAtTime(18000 * Math.pow(1 - k * 0.92, 2) + 600 * k, this.now(), 0.4);
  }
  async speak(kind: string) {
    if (!this.ctx) return 0;
    const b = this.buf.get('vo_lich_' + kind);
    if (!b) return 0;
    const t = this.now();
    this.duck.gain.setTargetAtTime(0.35, t, 0.08);
    this.play('vo_lich_' + kind, { bus: 'voice', jitter: 0, gain: 1.3 });
    this.duck.gain.setTargetAtTime(1, t + b.duration, 0.3);
    return b.duration;
  }
}
export const audio = new AudioEngine();

let count = 0,
  countT = 0;
const ub = (id: string, o: Parameters<AudioEngine['play']>[1] = {}) => audio.any('ub_' + id + '_', o);
const hb = (id: string, o: Parameters<AudioEngine['play']>[1] = {}) =>
  audio.any('ub_' + id + '_', { jitter: 0.03, bus: 'hero', pri: 3, ...o });
const wood = (g: number, rate: number) => {
  ub('cut_light', { gain: g, rate, jitter: 0.04, bus: 'hero', pri: 3 });
  audio.tone(150 * rate, 0.06, { to: 85, gain: 0.12 });
};
const COOLDOWN: Partial<Record<Cue, number>> = {
  flurry: 0.03,
  count: 0,
  coin: 0.03,
  tick: 0,
  swingLight: 0.04,
  hitLight: 0.04,
  hitStab: 0.03,
  bodyFall: 0.08,
  dartHit: 0.04,
};
const lastCue: Partial<Record<Cue, number>> = {};
const H: Partial<Record<Cue, (k: number, x?: number) => void>> = {
  clack: k => audio.any('ui_tap', { gain: 0.3 + k * 0.5, rate: 0.9 + k * 0.2 }),
  select: () => audio.any('ui_tap', { gain: 0.6, rate: 1.25 }),
  deselect: () => audio.any('ui_tap', { gain: 0.5, rate: 0.8 }),
  count: k => {
    const now = performance.now();
    if (now - countT > 900) count = 0;
    countT = now;
    audio.any('ui_tap', { gain: 0.6 + k * 0.3, rate: 1 + Math.min(10, count++) * 0.07, jitter: 0.01 });
  },
  click: () => audio.any('ui_tap', { gain: 0.6 }),
  deny: () => audio.any('ui_tap', { gain: 0.6, rate: 0.6 }),
  tick: () => audio.any('ui_tap', { gain: 0.3, rate: 1.4 }),
  impact: k => hb(k > 0.85 ? 'hit_heavy' : 'hit_light', { gain: 0.55 + 0.4 * k }),
  heal: () => audio.any('heal', { gain: 0.5 }),
  hitLight: (k, x) => {
    if (x === 0) return wood(0.5 + 0.3 * k, 1);
    hb('hit_light', { gain: 0.72 + 0.2 * k });
    audio.hitDuck(0.6);
  },
  hitHeavy: (k, x) => {
    if (x === 0) return wood(0.7 + 0.3 * k, 0.85);
    hb('hit_heavy', { gain: 0.85 + 0.15 * k });
    audio.hitDuck(1);
  },
  boom: k => {
    ub('boom', { gain: 0.9 + 0.3 * k, rate: 0.85 });
    audio.tone(55, 0.7, { to: 28, gain: 0.6 });
    audio.noise(0.8, { from: 1200, to: 60, gain: 0.35, type: 'lowpass' });
  },
  stingWin: () => ub('sting_win', { gain: 0.9, jitter: 0 }),
  stingLose: () => ub('sting_lose', { gain: 0.9, jitter: 0 }),
};
setCueHandler((name, k, x) => {
  const now = performance.now() / 1000,
    cd = COOLDOWN[name] ?? 0.05;
  if (cd > 0 && now - (lastCue[name] ?? -9) < cd) return;
  lastCue[name] = now;
  H[name]?.(k, x);
});
