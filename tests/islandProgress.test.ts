import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CAMPAIGN_STAGES,
  HERO_IDS,
  HERO_SPECS,
  HERO_UNLOCK_STAGE,
  buildFairSquadDeployList,
  buildSquadDeployList,
  defaultSave,
  equipEmoteToSlot,
  isFriendBrawlUnlocked,
  loadSave,
  recordStageClear,
  totalStarsEarned,
  writeSave,
} from '../src/core/worm/campaign';
import { EMOTE_IDS, GRAVE_IDS } from '../src/core/worm/cosmetics';

describe('海岛闯关与旧存档兼容', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('前三章通关招募队长，表情和墓碑随对应关卡发放，末关不越界', () => {
    const save = defaultSave();
    expect(save.lobbyPrimaryMode).toBe('campaign');
    expect(isFriendBrawlUnlocked(save)).toBe(true);
    expect(HERO_IDS.filter(id => save.heroes[id].unlocked)).toEqual(['snowball', 'squeaky', 'mallard']);
    expect(equipEmoteToSlot(save, 'yawn', 0)).toBe(false);
    for (const { id } of CAMPAIGN_STAGES) {
      const unlocked = recordStageClear(save, id, 1);
      expect(unlocked).toEqual(id === 3 ? ['chonker'] : id === 6 ? ['white_boss'] : id === 9 ? ['lion_king'] : []);
      expect(save.selectedStage).toBe(Math.min(12, id + 1));
      expect(save.unlockedStage).toBe(save.selectedStage);
      for (const hero of HERO_IDS) {
        const threshold = HERO_UNLOCK_STAGE[hero];
        expect(save.heroes[hero].unlocked).toBe(threshold <= id);
        if (threshold) expect(HERO_SPECS[hero].unlockHint).toContain(`第${threshold}关`);
      }
      if (id === 1) expect(equipEmoteToSlot(save, 'yawn', 0)).toBe(true);
      expect(save.unlockedGraves.crown_duck).toBe(id === 12);
    }
    expect(EMOTE_IDS.every(id => save.unlockedEmotes[id])).toBe(true);
    expect(GRAVE_IDS.every(id => save.unlockedGraves[id])).toBe(true);
    expect(save.equippedEmotes[0]).toBe('yawn');
    expect(save.equippedGrave).toBe('classic');
    expect(save.captainId).toBe('snowball');
    expect(totalStarsEarned(save)).toBe(12);
    expect(save).toMatchObject({ chests: 0, passTokens: 0, trophies: 0, dailyWins: 0, coins: 0 });
  });

  it('失败与非法结算不改变存档，重玩只提高星数，不重复解锁', () => {
    const save = defaultSave();
    const before = JSON.stringify(save);
    for (const [stage, stars] of [[1, 0], [-1, 1], [13, 2], [1, 4], [1.2, 2], [1, NaN]]) {
      expect(recordStageClear(save, stage, stars)).toEqual([]);
    }
    expect(JSON.stringify(save)).toBe(before);
    for (const id of [1, 2, 3, 4]) recordStageClear(save, id, 2);
    expect(recordStageClear(save, 3, 3)).toEqual([]);
    expect(recordStageClear(save, 3, 1)).toEqual([]);
    expect(save.unlockedStage).toBe(5);
    expect(save.selectedStage).toBe(5);
    expect(totalStarsEarned(save)).toBe(9);
    expect(save.stageStars[3]).toBe(3);
  });

  it('旧网页存档按关卡补发，保留已拥有的角色、装备和历史记录', () => {
    const old = defaultSave();
    old.heroes.lion_king = { unlocked: true, level: 9, cards: 45 };
    old.unlockedEmotes.dizzy = true;
    old.unlockedGraves.crown_duck = true;
    old.equippedEmotes[2] = 'dizzy';
    old.journeyClaimed[3] = true;
    const retained = {
      playerName: '岛上摸鱼',
      captainId: 'lion_king',
      equippedGrave: 'crown_duck',
      equippedEmotes: old.equippedEmotes,
      loadoutPrimary: 'bat',
      loadoutUtility: 'parachute',
      stageStars: { 1: 3, 3: 2 },
      unlockedStage: 7,
      selectedStage: 5,
      rankedRp: 801,
      rankedGames: 53,
      rankedWins: 19,
      trophies: 301,
      journeyClaimed: old.journeyClaimed,
      coins: 460,
      chests: 2,
      passTierClaimed: 9,
      passTokens: 1400,
      dailyDay: 10,
      dailyWins: 2,
    };
    const storage = new Map([['gaga_boom_save_v2', JSON.stringify({ ...old, ...retained, eventMode: 'boss' })]]);
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key),
      setItem: (key: string, val: string) => storage.set(key, val),
    });
    const save = loadSave();
    expect(save).toMatchObject(retained);
    expect(save.eventMode).toBe('campaign');
    expect(save.heroes.chonker.unlocked).toBe(true);
    expect(save.heroes.white_boss.unlocked).toBe(true);
    expect(save.heroes.lion_king).toEqual(old.heroes.lion_king);
    expect(save.unlockedGraves.gold_toilet).toBe(true);
    expect(save.unlockedEmotes.bye).toBe(true);
    expect(buildSquadDeployList(save, 4)).toEqual(buildFairSquadDeployList(save, 4));
    writeSave(save);
    storage.set('gaga_boom_save_v2', '{broken');
    expect(loadSave()).toEqual(save);
  });

  it('微信旧版对象档仅有星数时恢复可进入的关卡，丢弃越界关卡，双槽保存', () => {
    const storage = new Map<string, unknown>([['gaga_boom_save_v1', {
      stageStars: { 1: 2, 3: 3, 27: 3 },
      selectedStage: 12,
      heroes: { mallard: { unlocked: false } },
    }]]);
    vi.stubGlobal('wx', {
      getStorageSync: (key: string) => storage.get(key),
      setStorageSync: (key: string, val: string) => storage.set(key, val),
    });
    const save = loadSave();
    expect(save.stageStars).toEqual({ 1: 2, 3: 3 });
    expect(save.unlockedStage).toBe(4);
    expect(save.selectedStage).toBe(4);
    expect(save.heroes.mallard.unlocked).toBe(true);
    expect(save.heroes.chonker.unlocked).toBe(true);
    expect(save.heroes.white_boss.unlocked).toBe(false);
    writeSave(save);
    expect(storage.get('gaga_boom_save_v2')).toBe(JSON.stringify(save));
    expect(storage.get('gaga_boom_save_v2_bak')).toBe(JSON.stringify(save));
  });
});
