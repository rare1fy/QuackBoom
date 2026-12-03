// 《嘎嘎乱炸 · QuackBoom!》服务端排位档案与赛季全服排行榜轻量持久化引擎
// 采用零原生依赖的原子 JSON 落盘（Windows/Ubuntu 跨平台 0 编译坑，单测可传 storePath: null 纯内存运行）
import fs from 'node:fs';
import path from 'node:path';
import type { HeroId } from '../src/core/worm/campaign';
import type { LeaderboardEntry, RankedProfileSync } from '../src/core/net/protocol';
import {
  calcRankedDelta,
  type RankTierId,
  type RankedSettleResult,
} from '../src/core/worm/ranked';

export interface RankedAccount {
  playerId: string;
  nick: string;
  captainId: HeroId;
  rp: number;
  peakRp: number;
  mmr: number;
  wins: number;
  games: number;
  streak: number;
  maxStreak: number;
  lossStreak: number;
  shieldUsedTiers: Partial<Record<RankTierId, boolean>>;
  updatedAt: number;
}

interface StoreFileFormat {
  version: number;
  season: number;
  accounts: Record<string, RankedAccount>;
}

export class RankedStore {
  readonly accounts = new Map<string, RankedAccount>();
  private readonly filePath: string | null;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(storePath?: string | null) {
    this.filePath =
      storePath === undefined
        ? path.resolve(process.cwd(), 'data/ranked_store.json')
        : storePath;
    this.loadFromDisk();
  }

  private loadFromDisk(): void {
    if (!this.filePath) return;
    try {
      if (!fs.existsSync(this.filePath)) return;
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<StoreFileFormat>;
      if (parsed.accounts && typeof parsed.accounts === 'object') {
        for (const [id, acc] of Object.entries(parsed.accounts)) {
          if (!acc || typeof acc !== 'object') continue;
          this.accounts.set(id, {
            playerId: id,
            nick: String(acc.nick ?? '肥鸭炮手').slice(0, 12),
            captainId: (acc.captainId ?? 'snowball') as HeroId,
            rp: Math.max(0, Math.floor(Number(acc.rp) || 0)),
            peakRp: Math.max(0, Math.floor(Number(acc.peakRp) || Number(acc.rp) || 0)),
            mmr: Math.max(0, Math.floor(Number(acc.mmr) || Number(acc.rp) || 200)),
            wins: Math.max(0, Math.floor(Number(acc.wins) || 0)),
            games: Math.max(0, Math.floor(Number(acc.games) || 0)),
            streak: Math.max(0, Math.floor(Number(acc.streak) || 0)),
            maxStreak: Math.max(0, Math.floor(Number(acc.maxStreak) || 0)),
            lossStreak: Math.max(0, Math.floor(Number(acc.lossStreak) || 0)),
            shieldUsedTiers:
              acc.shieldUsedTiers && typeof acc.shieldUsedTiers === 'object'
                ? { ...acc.shieldUsedTiers }
                : {},
            updatedAt: Number(acc.updatedAt) || Date.now(),
          });
        }
      }
    } catch {
      /* 忽略损坏旧文件，重新构建干净存储 */
    }
  }

  private scheduleSave(): void {
    if (!this.filePath) return;
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.flushSync();
    }, 600);
  }

  flushSync(): void {
    if (!this.filePath) return;
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const payload: StoreFileFormat = {
        version: 1,
        season: 1,
        accounts: Object.fromEntries(this.accounts.entries()),
      };
      const tmp = `${this.filePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(payload), 'utf8');
      fs.renameSync(tmp, this.filePath);
    } catch {
      /* 忽略磁盘写入瞬时异常 */
    }
  }

  ensureAccount(
    playerId: string,
    nick: string,
    captainId: HeroId,
    hintRp = 0,
  ): RankedAccount {
    let acc = this.accounts.get(playerId);
    if (!acc) {
      const initRp = Math.max(0, Math.min(600, Math.floor(hintRp)));
      acc = {
        playerId,
        nick,
        captainId,
        rp: initRp,
        peakRp: initRp,
        mmr: Math.max(180, initRp + 180),
        wins: 0,
        games: 0,
        streak: 0,
        maxStreak: 0,
        lossStreak: 0,
        shieldUsedTiers: {},
        updatedAt: Date.now(),
      };
      this.accounts.set(playerId, acc);
      this.scheduleSave();
    } else {
      acc.nick = nick;
      acc.captainId = captainId;
      acc.updatedAt = Date.now();
    }
    return acc;
  }

  toProfileSync(acc: RankedAccount): RankedProfileSync {
    return {
      rp: acc.rp,
      peakRp: acc.peakRp,
      wins: acc.wins,
      games: acc.games,
      streak: acc.streak,
      maxStreak: acc.maxStreak,
      shieldUsedTiers: { ...acc.shieldUsedTiers },
    };
  }

  recordRankedMatch(
    playerId: string,
    oppRp: number,
    outcome: 'win' | 'loss' | 'draw',
    perf?: {
      myDamage?: number;
      oppDamage?: number;
      myKills?: number;
      gadgetsTriggered?: number;
      roundsPlayed?: number;
    },
  ): RankedSettleResult | null {
    const acc = this.accounts.get(playerId);
    if (!acc) return null;

    const settle = calcRankedDelta({
      rp: acc.rp,
      oppRp,
      outcome,
      streakBefore: acc.streak,
      shieldUsedTiers: acc.shieldUsedTiers,
      myDamage: perf?.myDamage,
      oppDamage: perf?.oppDamage,
      myKills: perf?.myKills,
      gadgetsTriggered: perf?.gadgetsTriggered,
      roundsPlayed: perf?.roundsPlayed,
    });

    acc.rp = settle.rpAfter;
    if (acc.rp > acc.peakRp) acc.peakRp = acc.rp;
    acc.games++;
    if (outcome === 'win') {
      acc.wins++;
      acc.streak = settle.streakAfter;
      acc.lossStreak = 0;
      if (acc.streak > acc.maxStreak) acc.maxStreak = acc.streak;
      acc.mmr = Math.min(4500, acc.mmr + Math.max(14, Math.round(settle.rpDelta * 0.85)));
    } else if (outcome === 'loss') {
      acc.streak = 0;
      acc.lossStreak++;
      acc.mmr = Math.max(80, acc.mmr - Math.max(12, Math.abs(settle.rpDelta) + 4));
    }
    if (settle.shieldConsumedTier) {
      acc.shieldUsedTiers[settle.shieldConsumedTier] = true;
    }
    acc.updatedAt = Date.now();
    this.scheduleSave();
    return settle;
  }

  getLeaderboard(
    limit = 20,
    myPlayerId?: string,
  ): { entries: LeaderboardEntry[]; myRank?: number } {
    const all = [...this.accounts.values()].filter((a) => a.games > 0 || a.rp > 0);
    all.sort((a, b) => b.rp - a.rp || b.peakRp - a.peakRp || b.wins - a.wins);
    const entries: LeaderboardEntry[] = all.slice(0, limit).map((a, idx) => ({
      rank: idx + 1,
      playerId: a.playerId,
      nick: a.nick,
      captainId: a.captainId,
      rp: a.rp,
      peakRp: a.peakRp,
      wins: a.wins,
      games: a.games,
      streak: a.streak,
    }));
    let myRank: number | undefined;
    if (myPlayerId) {
      const idx = all.findIndex((a) => a.playerId === myPlayerId);
      if (idx >= 0) myRank = idx + 1;
    }
    return { entries, myRank };
  }
}
