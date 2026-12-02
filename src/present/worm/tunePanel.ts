// 调参面板：按反引号键 ` 打开/收起，网址带 ?tune 时也在右上角露出「调」快捷钮。
// 顶部提供观战、热座、换岛、补弹药、空投、涨水等快捷操作；滑条实时改写 TUNE 与 SIM_CFG。
import { TUNE, TUNE_UI, type TuneKey } from './tune';

export interface TuneAction {
  label: () => string;
  run: () => void;
}

export let toggleWormTune = (): void => {};
export let refreshWormTune = (): void => {};

export function installWormTune(actions: TuneAction[] = [], getPerfText?: () => string): void {
  if (typeof document === 'undefined') return;
  const qs = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;
  const hasTuneFlag = !!qs?.has('tune');

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.setAttribute('aria-label', '打开调参');
  btn.hidden = !hasTuneFlag;
  btn.textContent = '调';
  Object.assign(btn.style, {
    position: 'fixed',
    right: '8px',
    top: '8px',
    width: '30px',
    height: '30px',
    lineHeight: '28px',
    textAlign: 'center',
    padding: '0',
    font: '14px/28px system-ui,"Microsoft YaHei",sans-serif',
    color: '#fff2d6',
    background: '#241911',
    border: '1px solid #b88a44',
    cursor: 'pointer',
    zIndex: '30',
    userSelect: 'none',
  });

  const pane = document.createElement('div');
  Object.assign(pane.style, {
    position: 'fixed',
    right: '8px',
    top: '44px',
    width: '276px',
    maxHeight: '82vh',
    overflowY: 'auto',
    padding: '8px 10px',
    background: '#1e150f',
    border: '1px solid #b88a44',
    font: '12px/1.45 system-ui,"Microsoft YaHei",sans-serif',
    color: '#fff2d6',
    accentColor: '#e6b24c',
    zIndex: '30',
    display: qs?.get('tune') === 'open' ? 'block' : 'none',
  });

  const fps = document.createElement('div');
  fps.style.margin = '0 0 6px';
  fps.style.color = '#f2c97d';
  pane.append(fps);
  let fpsRaf = 0;
  let fpsCount = 0;
  let fpsT0 = 0;
  const tickFps = () => {
    if (pane.style.display === 'none') {
      fpsRaf = 0;
      return;
    }
    fpsCount++;
    const t = performance.now();
    if (t - fpsT0 >= 500) {
      const extra = getPerfText ? ` · ${getPerfText()}` : '';
      fps.textContent = `帧率：${Math.round((fpsCount * 1000) / (t - fpsT0))}${extra}`;
      fpsCount = 0;
      fpsT0 = t;
    }
    fpsRaf = requestAnimationFrame(tickFps);
  };
  const syncFpsLoop = () => {
    if (pane.style.display !== 'none') {
      if (!fpsRaf) {
        fpsCount = 0;
        fpsT0 = performance.now();
        fpsRaf = requestAnimationFrame(tickFps);
      }
    } else if (fpsRaf) {
      cancelAnimationFrame(fpsRaf);
      fpsRaf = 0;
    }
  };
  syncFpsLoop();

  const actionBtns: Array<{ el: HTMLButtonElement; act: TuneAction }> = [];
  for (const a of actions) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = a.label();
    Object.assign(b.style, {
      width: '100%',
      margin: '2px 0 5px',
      padding: '4px 6px',
      font: '12px/1.3 system-ui,"Microsoft YaHei",sans-serif',
      color: '#fff2d6',
      background: '#342419',
      border: '1px solid #8c6834',
      cursor: 'pointer',
    });
    b.onclick = () => {
      a.run();
      refreshAll();
    };
    pane.append(b);
    actionBtns.push({ el: b, act: a });
  }

  const sliderRefreshers: Array<() => void> = [];
  for (const [k, name, lo, hi, step] of TUNE_UI) {
    const row = document.createElement('div');
    row.style.margin = '4px 0';
    const lab = document.createElement('div');
    const inp = document.createElement('input');
    inp.type = 'range';
    inp.min = String(lo);
    inp.max = String(hi);
    inp.step = String(step);
    inp.value = String(TUNE[k]);
    inp.style.width = '100%';
    const digits = step < 0.1 ? 2 : step < 1 ? 1 : 0;
    const show = () => {
      inp.value = String(TUNE[k]);
      lab.textContent = `${name}：${(+TUNE[k]).toFixed(digits)}`;
    };
    inp.oninput = () => {
      (TUNE as Record<TuneKey, number>)[k] = +inp.value;
      show();
    };
    show();
    sliderRefreshers.push(show);
    row.append(lab, inp);
    pane.append(row);
  }

  const copy = document.createElement('button');
  copy.type = 'button';
  copy.textContent = '复制当前数值';
  Object.assign(copy.style, {
    marginTop: '6px',
    width: '100%',
    padding: '4px 6px',
    font: '12px/1.3 system-ui,"Microsoft YaHei",sans-serif',
    color: '#fff2d6',
    background: '#342419',
    border: '1px solid #8c6834',
    cursor: 'pointer',
  });
  copy.onclick = () => {
    const s = JSON.stringify(TUNE);
    void navigator.clipboard?.writeText(s);
    copy.textContent = '已复制';
    setTimeout(() => {
      copy.textContent = '复制当前数值';
    }, 1200);
  };
  pane.append(copy);

  function refreshAll() {
    for (const item of actionBtns) item.el.textContent = item.act.label();
    for (const fn of sliderRefreshers) fn();
  }
  refreshWormTune = refreshAll;

  const toggle = () => {
    const next = pane.style.display === 'none' ? 'block' : 'none';
    pane.style.display = next;
    if (next === 'block') refreshAll();
    syncFpsLoop();
  };
  toggleWormTune = toggle;

  btn.onclick = toggle;
  btn.onpointerdown = e => e.stopPropagation();
  pane.onpointerdown = e => e.stopPropagation();
  pane.onwheel = e => e.stopPropagation();

  window.addEventListener('keydown', e => {
    if (e.key === '`' || e.code === 'Backquote') {
      e.preventDefault();
      toggle();
    }
  });

  document.body.append(btn, pane);
}
