import { afterEach, describe, expect, it, vi } from 'vitest';

type Perf = typeof import('../src/present/look/perf');

async function boot(mobile = true): Promise<Perf> {
  vi.resetModules();
  vi.stubGlobal('navigator', {
    userAgent: mobile ? 'Android Mobile' : 'Windows NT 10.0',
    hardwareConcurrency: 8,
    deviceMemory: 8,
  });
  return import('../src/present/look/perf');
}

function runFrames(perf: Perf, fps: number, seconds: number) {
  for (let i = 0; i < fps * seconds; i++) perf.tickPerfGovernor(1 / fps, 1000 / fps);
}

afterEach(() => vi.unstubAllGlobals());

describe('海岛界面与场景分辨率', () => {
  it('高分屏手机的高清和极致档保持原生 UI，独立控制 3D 像素数', async () => {
    const { PERF, computeRenderResolution, setQualityTier } = await boot();
    expect(PERF.tier).toBe('balanced');
    for (const tier of ['balanced', 'ultra'] as const) {
      setQualityTier(tier, false);
      const { uiDpr, worldW, worldH } = computeRenderResolution(844, 390, 3, false);
      expect([844 * uiDpr, 390 * uiDpr]).toEqual([2532, 1170]);
      if (tier === 'balanced') expect([worldW, worldH]).toEqual([1688, 780]);
      expect(worldW * worldH).toBeLessThanOrEqual(PERF.spec.maxWorldPixels);
      const portrait = computeRenderResolution(390, 844, 3, false);
      expect(portrait).toMatchObject({ uiDpr, worldW: worldH, worldH: worldW });
    }
  });

  it('极速档保留 2 倍界面和 1.35 倍场景，大尺寸或超宽手机不超过各档预算', async () => {
    const { computeRenderResolution, setQualityTier, QUALITY_TIERS } = await boot();
    setQualityTier('smooth', false);
    expect(computeRenderResolution(844, 390, 3, false)).toMatchObject({ uiDpr: 2, worldDpr: 1.35 });
    for (const tier of QUALITY_TIERS) {
      const spec = setQualityTier(tier, false);
      for (const [w, h] of [[1280, 1024], [1440, 390]]) {
        const { uiDpr, worldW, worldH } = computeRenderResolution(w, h, 4, false);
        expect(Math.floor(w * uiDpr) * Math.floor(h * uiDpr)).toBeLessThanOrEqual(spec.maxUiPixels);
        expect(Math.floor(w * uiDpr)).toBeLessThanOrEqual(spec.uiMaxCanvasSide);
        expect(worldW * worldH).toBeLessThanOrEqual(spec.maxWorldPixels);
      }
    }
  });

  it('普通桌面保持 1080p，1440p 高分屏的文字也不降采样', async () => {
    const perf = await boot(false);
    expect(perf.PERF.tier).toBe('ultra');
    runFrames(perf, 20, 16);
    expect(perf.computeRenderResolution(1920, 1080, 1, false)).toMatchObject({
      uiDpr: 1, worldW: 1920, worldH: 1080,
    });
    expect(perf.computeRenderResolution(1280, 720, 2, false).uiDpr).toBe(2);
  });
});

describe('自动分辨率', () => {
  it('锁定 30Hz、短时掉帧和切到后台均不触发连降', async () => {
    const perf = await boot();
    const onChange = vi.fn();
    perf.onDrsChange(onChange);
    runFrames(perf, 30, 20);
    runFrames(perf, 20, 2);
    perf.tickPerfGovernor(1, 1000);
    runFrames(perf, 20, 2);
    runFrames(perf, 60, 6);
    expect(onChange).not.toHaveBeenCalled();
    expect(perf.PERF.drsScale).toBe(1);
  });

  it.each([30, 60])('持续过载只降低 3D 目标，回到 %i Hz 后恢复原档', async fps => {
    const perf = await boot();
    const changes: number[] = [];
    perf.onDrsChange(scale => changes.push(scale));
    const resolution = () => perf.computeRenderResolution(844, 390, 3, false);
    const initial = resolution();
    runFrames(perf, 20, 20);
    expect(changes).toEqual([0.9, 0.8]);
    expect(perf.PERF.tier).toBe('balanced');
    expect(resolution().worldW).toBeLessThan(initial.worldW);
    expect(resolution().uiDpr).toBe(initial.uiDpr);
    runFrames(perf, fps, 11);
    expect(changes).toEqual([0.9, 0.8, 0.9, 1]);
    expect(resolution()).toEqual(initial);
  });

  it('手动指定画质立即重置缩放，后续保持玩家的选择', async () => {
    const perf = await boot();
    runFrames(perf, 20, 12);
    expect(perf.PERF.drsScale).toBeLessThan(1);
    perf.setQualityTier('ultra');
    runFrames(perf, 20, 30);
    expect(perf.PERF).toMatchObject({ tier: 'ultra', drsScale: 1 });
  });
});
