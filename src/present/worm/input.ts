// 三端输入合成器：把键盘、鼠标/触屏（配合 WormHud.pointer 与 StickTouchState）和浏览器标准手柄合成统一操控帧状态。
import { WEAPON_IDS, type WeaponId } from '../../core/worm/data';
import type { StickTouchState } from './hud';

export type InputDevice = 'key' | 'pad' | 'touch';

function deadzone(x: number, y: number, dz = 0.22): { x: number; y: number } {
  const d = Math.hypot(x, y);
  if (d <= dz) return { x: 0, y: 0 };
  const m = Math.min(1, (d - dz) / (1 - dz));
  return { x: (x / d) * m, y: (y / d) * m };
}

function findActiveGamepad(): Gamepad | null {
  const nav = globalThis.navigator as Navigator | undefined;
  if (!nav || typeof nav.getGamepads !== 'function') return null;
  const list = Array.from(nav.getGamepads() ?? []).filter((g): g is Gamepad => !!g && g.connected);
  if (!list.length) return null;
  const busy = list.find(
    g =>
      g.buttons.some(b => b.pressed || b.value > 0.4) ||
      Math.hypot(g.axes[0] ?? 0, g.axes[1] ?? 0) > 0.28,
  );
  return busy ?? list[0];
}

export class WormInput {
  device: InputDevice = 'key';
  /** 供 WormHud.pointer 读写的左下 C1 圆形摇杆与右下开火蓄力钮触控状态（id 使用 null 哨兵以完整兼容 iOS 负值 identifier） */
  stick: StickTouchState = {
    id: null,
    ox: 144,
    oy: 620,
    x: 144,
    y: 620,
    fireDown: false,
    fireId: null,
    fireCancel: false,
    fireCanceledPulse: false,
  };

  /** 当前帧合成后的连续轴（stickX: 左右走位 -1..+1；stickY: 喷气包/键盘上下 -1..+1） */
  stickX = 0;
  stickY = 0;
  /** 仅来自键盘 W/S 或手柄的仰角微调轴（触屏改由右侧独立调角滑杆控制仰角） */
  aimKeyY = 0;
  /** 开火钮状态与边沿（含滑出按钮松手取消脉冲 fireCanceled） */
  fireDown = false;
  firePressed = false;
  fireReleased = false;
  fireCanceled = false;
  /** 单帧脉冲动作 */
  jumpPressed = false;
  backflipPressed = false;
  crateTogglePressed = false;
  overviewTogglePressed = false;
  modeTogglePressed = false;
  cycleOptionPressed = false;
  weaponStep = 0; // -1 上一把，+1 下一把（手柄 LB/RB）
  pickedWeapon: WeaponId | null = null;
  pickedCardSlot: number | null = null;
  cycleSpeciesPressed = false;
  cycleMovePressed = false;
  cycleRulePressed = false;
  endTurnPressed = false;
  recenterPressed = false;
  restartPressed = false;
  escapePressed = false;
  galleryPressed = false;
  lookPressed = false;
  gadgetPressed = false;
  pickedHotbarIdx: number | null = null;
  /** PC 精细瞄准档：按住 Shift 键将鼠标拉弓灵敏度降至 25% */
  shiftDown = false;

  private keys = new Set<string>();
  private keyPulses = {
    jump: false,
    backflip: false,
    crate: false,
    overview: false,
    mode: false,
    option: false,
    species: false,
    moveStyle: false,
    playRule: false,
    endTurn: false,
    recenter: false,
    restart: false,
    escape: false,
    gallery: false,
    look: false,
    gadget: false,
    weaponStep: 0,
    weapon: null as WeaponId | null,
    cardSlot: null as number | null,
    hotbarIdx: null as number | null,
  };
  private prevFireDown = false;
  private padPrev: boolean[] = [];
  /** 当新回合或刚发射完时锁住仍未松开的开火键，避免跨回合误连发 */
  private fireLatched = false;

  constructor() {
    if (typeof window === 'undefined') return;
    if (window.matchMedia?.('(pointer: coarse)').matches) this.device = 'touch';

    window.addEventListener('keydown', e => {
      if (e.key === 'Shift') this.shiftDown = true;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const raw = e.key;
      const k = raw.toLowerCase();
      if ([' ', 'tab', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'backspace'].includes(k)) {
        e.preventDefault();
      }
      if (e.repeat) return;
      this.device = 'key';
      this.keys.add(k);

      if (k === 'escape') {
        this.keyPulses.escape = true;
      } else if (__DEV__ && k === 'g') {
        this.keyPulses.gallery = true;
      } else if (__DEV__ && k === 'l') {
        this.keyPulses.look = true;
      } else if (k === 'j' || k === 'enter') {
        this.keyPulses.jump = true;
        this.keyPulses.restart = true;
      } else if (k === 'k' || k === 'backspace') {
        this.keyPulses.backflip = true;
      } else if (k === 'tab' || k === 'e') {
        this.keyPulses.crate = true;
      } else if (k === 'q' || k === 'f') {
        this.keyPulses.option = true;
      } else if (k === 'v') {
        this.keyPulses.overview = true;
      } else if (__DEV__ && k === 'm') {
        this.keyPulses.mode = true;
      } else if (__DEV__ && k === 'c') {
        this.keyPulses.species = true;
      } else if (__DEV__ && k === 'z') {
        this.keyPulses.moveStyle = true;
      } else if (__DEV__ && k === 'x') {
        this.keyPulses.playRule = true;
      } else if (k === 'r') {
        this.keyPulses.endTurn = true;
      } else if (k === 'h' || k === 'home') {
        this.keyPulses.recenter = true;
      } else if (k === 't') {
        this.keyPulses.gadget = true;
      } else if (raw === '[') {
        this.keyPulses.weaponStep = -1;
      } else if (raw === ']') {
        this.keyPulses.weaponStep = 1;
      } else if (k === ' ') {
        this.keyPulses.restart = true;
      } else if (raw >= '1' && raw <= '9') {
        const idx = Number(raw) - 1;
        if (WEAPON_IDS[idx]) this.keyPulses.weapon = WEAPON_IDS[idx];
        if (idx < 4) this.keyPulses.cardSlot = idx;
        if (idx < 5) this.keyPulses.hotbarIdx = idx;
      } else if (raw === '0' && WEAPON_IDS[9]) {
        this.keyPulses.weapon = WEAPON_IDS[9];
      } else if (raw === '-' && WEAPON_IDS[10]) {
        this.keyPulses.weapon = WEAPON_IDS[10];
      } else if (raw === '=' && WEAPON_IDS[11]) {
        this.keyPulses.weapon = WEAPON_IDS[11];
      }
    });

    window.addEventListener('keyup', e => {
      if (e.key === 'Shift') this.shiftDown = false;
      this.keys.delete(e.key.toLowerCase());
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.shiftDown = false;
      this.resetStick();
    });
  }

  /** 回合切换、暂停或切回大厅时强制归零摇杆触控状态，彻底杜绝触控 ID 残留死锁 */
  resetStick(): void {
    this.stick.id = null;
    this.stick.x = this.stick.ox;
    this.stick.y = this.stick.oy;
    this.stick.fireDown = false;
    this.stick.fireId = null;
    this.stick.fireCancel = false;
    this.stick.fireCanceledPulse = false;
  }

  /** 锁住当前按住的开火键，直到玩家松手后再响应下一次开火 */
  latchFire(): void {
    this.fireLatched = true;
    this.fireDown = false;
    this.firePressed = false;
    this.fireReleased = false;
    this.fireCanceled = false;
    this.prevFireDown = false;
    this.stick.fireDown = false;
    this.stick.fireId = null;
    this.stick.fireCancel = false;
    this.stick.fireCanceledPulse = false;
  }

  /** HUD 按钮回调触发脉冲 */
  triggerJump(): void {
    this.keyPulses.jump = true;
  }
  triggerBackflip(): void {
    this.keyPulses.backflip = true;
  }
  triggerCycleOption(): void {
    this.keyPulses.option = true;
  }
  triggerSelectWeapon(w: WeaponId): void {
    this.keyPulses.weapon = w;
  }
  triggerToggleOverview(): void {
    this.keyPulses.overview = true;
  }
  triggerActivateGadget(): void {
    this.keyPulses.gadget = true;
  }

  /** 指针抬起时兜底清理触控残留 ID，防止多指手势粘连 */
  releasePointer(id: number): void {
    if (this.stick.id === id) {
      this.stick.id = null;
      this.stick.x = this.stick.ox;
      this.stick.y = this.stick.oy;
    }
    if (this.stick.fireId === id) {
      if (this.stick.fireCancel) {
        this.stick.fireCanceledPulse = true;
      }
      this.stick.fireDown = false;
      this.stick.fireId = null;
      this.stick.fireCancel = false;
    }
  }

  /** 每帧采样三端输入（stickRadius 为圆摇杆半径；allowStickVertical 仅在喷气包激活时放行纵向推力） */
  poll(stickRadius = 64, allowStickVertical = false): void {
    const has = (ks: string[]) => ks.some(k => this.keys.has(k));

    // 1. 键盘连续方向轴
    const keyX = (has(['d', 'arrowright']) ? 1 : 0) - (has(['a', 'arrowleft']) ? 1 : 0);
    const keyY = (has(['w', 'arrowup']) ? 1 : 0) - (has(['s', 'arrowdown']) ? 1 : 0);
    let sx = keyX;
    let sy = keyY;
    let aimY = keyY;

    // 2. 触屏左下 C1 圆形摇杆（定速干脆左右走位，去模拟慢爬迟滞；喷气包时启用全向推力）
    if (this.stick.id !== null) {
      const dx = this.stick.x - this.stick.ox;
      const dy = this.stick.y - this.stick.oy;
      const r = Math.max(28, stickRadius);
      const adx = Math.abs(dx);
      const ady = Math.abs(dy);
      if (allowStickVertical) {
        sx = adx > r * 0.08 ? Math.sign(dx) * Math.min(1, (adx - r * 0.08) / (r * 0.5)) : 0;
        sy = ady > r * 0.08 ? Math.sign(-dy) * Math.min(1, (ady - r * 0.08) / (r * 0.5)) : 0;
      } else {
        // 经典百战天虫定速手感：越过极小中心防误触区即全速恒定响应，松手即停零滑行
        sx = adx > r * 0.06 ? Math.sign(dx) : 0;
        sy = 0;
      }
      aimY = 0;
      this.device = 'touch';
    }
    if (this.stick.fireDown || this.stick.fireCanceledPulse) this.device = 'touch';

    // 3. 标准手柄采样
    let padFire = false;
    let padJump = false;
    let padBackflip = false;
    let padCrate = false;
    let padOverview = false;
    let padOption = false;
    let padStep = 0;
    let padRestart = false;

    const gp = findActiveGamepad();
    if (gp) {
      const b = gp.buttons.map((btn, idx) => !!btn && (btn.pressed || (idx === 7 && btn.value > 0.35)));
      const edge = (i: number) => !!b[i] && !this.padPrev[i];

      const ls = deadzone(gp.axes[0] ?? 0, gp.axes[1] ?? 0);
      if (ls.x || ls.y) {
        sx = ls.x;
        sy = -ls.y;
        aimY = -ls.y;
        this.device = 'pad';
      }
      const dpx = (b[15] ? 1 : 0) - (b[14] ? 1 : 0);
      const dpy = (b[12] ? 1 : 0) - (b[13] ? 1 : 0);
      if (dpx || dpy) {
        sx = dpx;
        sy = dpy;
        aimY = dpy;
        this.device = 'pad';
      }

      padJump = edge(0); // A 前跳
      padBackflip = edge(1); // B 后空翻
      padFire = !!(b[2] || b[7]); // X 或 RT 按住蓄力开火
      padCrate = edge(3); // Y 开关军火箱
      if (edge(4)) padStep = -1; // LB 上一把武器
      if (edge(5)) padStep = 1; // RB 下一把武器
      padOption = edge(6); // LT 切换引信/来袭方向
      padOverview = edge(8); // Select 远景总览
      padRestart = edge(0) || edge(2) || edge(9);

      if (b.some((v, i) => v && !this.padPrev[i]) || padFire) {
        this.device = 'pad';
      }
      this.padPrev = b;
    } else {
      this.padPrev = [];
    }

    this.stickX = Math.max(-1, Math.min(1, sx));
    this.stickY = Math.max(-1, Math.min(1, sy));
    this.aimKeyY = Math.max(-1, Math.min(1, aimY));

    // 4. 合成开火键状态、滑出松手取消脉冲与锁止保护
    if (this.stick.fireCanceledPulse) {
      this.stick.fireCanceledPulse = false;
      this.fireCanceled = true;
      this.fireDown = false;
      this.firePressed = false;
      this.fireReleased = false;
      this.prevFireDown = false;
    } else {
      this.fireCanceled = false;
      let rawFire = this.keys.has(' ') || this.stick.fireDown || padFire;
      if (this.fireLatched) {
        if (!rawFire) this.fireLatched = false;
        else rawFire = false;
      }
      this.firePressed = rawFire && !this.prevFireDown;
      this.fireReleased = !rawFire && this.prevFireDown;
      this.fireDown = rawFire;
      this.prevFireDown = rawFire;
    }

    // 5. 合成单帧脉冲并清空缓存
    this.jumpPressed = this.keyPulses.jump || padJump;
    this.backflipPressed = this.keyPulses.backflip || padBackflip;
    this.crateTogglePressed = this.keyPulses.crate || padCrate;
    this.overviewTogglePressed = this.keyPulses.overview || padOverview;
    this.modeTogglePressed = this.keyPulses.mode;
    this.cycleOptionPressed = this.keyPulses.option || padOption;
    this.cycleSpeciesPressed = this.keyPulses.species;
    this.cycleMovePressed = this.keyPulses.moveStyle;
    this.cycleRulePressed = this.keyPulses.playRule;
    this.endTurnPressed = this.keyPulses.endTurn;
    this.recenterPressed = this.keyPulses.recenter;
    this.pickedWeapon = this.keyPulses.weapon;
    this.pickedCardSlot = this.keyPulses.cardSlot;
    this.weaponStep = padStep || this.keyPulses.weaponStep;
    this.restartPressed = this.keyPulses.restart || padRestart;
    this.escapePressed = this.keyPulses.escape;
    this.galleryPressed = this.keyPulses.gallery;
    this.lookPressed = this.keyPulses.look;
    this.gadgetPressed = this.keyPulses.gadget;
    this.pickedHotbarIdx = this.keyPulses.hotbarIdx;

    this.keyPulses.jump = false;
    this.keyPulses.backflip = false;
    this.keyPulses.crate = false;
    this.keyPulses.overview = false;
    this.keyPulses.mode = false;
    this.keyPulses.option = false;
    this.keyPulses.species = false;
    this.keyPulses.moveStyle = false;
    this.keyPulses.playRule = false;
    this.keyPulses.endTurn = false;
    this.keyPulses.recenter = false;
    this.keyPulses.restart = false;
    this.keyPulses.escape = false;
    this.keyPulses.gallery = false;
    this.keyPulses.look = false;
    this.keyPulses.gadget = false;
    this.keyPulses.weaponStep = 0;
    this.keyPulses.weapon = null;
    this.keyPulses.cardSlot = null;
    this.keyPulses.hotbarIdx = null;
  }

  /** 是否有主动操控动作（用于自动打断手动拖拽巡看并把镜头拉回行动虫） */
  hasActiveControl(): boolean {
    return (
      Math.abs(this.stickX) > 0.08 ||
      Math.abs(this.stickY) > 0.08 ||
      Math.abs(this.aimKeyY) > 0.08 ||
      this.fireDown ||
      this.firePressed ||
      this.jumpPressed ||
      this.backflipPressed
    );
  }
}
