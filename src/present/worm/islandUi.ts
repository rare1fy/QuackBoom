// Shared sticker shapes. Coordinates are local design pixels, independent of game resolution.
import { makeUiViewport } from './brawlUiKit';

export const INK = '#063f4e';
export const CREAM = '#fff9e6';
export const SUN = '#ffce31';
export const CORAL = '#ff7156';
type C = CanvasRenderingContext2D;
export function box(c: C, x: number, y: number, w: number, h: number, r: number) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}
export function circle(c: C, x: number, y: number, r: number, color: string) {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
}
export function label(c: C, str: string, x: number, y: number, size: number, color = INK, maxWidth = 2400) {
  if (!str) return;
  c.save();
  c.translate(x, y);
  c.font = 'bold ' + size + 'px "Microsoft YaHei","PingFang SC",UBSans,sans-serif';
  c.textBaseline = 'middle';
  c.textAlign = 'center';
  c.lineCap = c.lineJoin = 'round';
  c.fillStyle = c.strokeStyle = color;
  c.lineWidth = size * 0.014;
  const sx = Math.min(1, maxWidth / Math.max(1, c.measureText(str).width));
  c.scale(sx, 1);
  c.strokeText(str, 0, size * 0.045);
  c.fillText(str, 0, size * 0.045);
  c.restore();
}
export function panel(c: C, x: number, y: number, w: number, h: number, r: number, fill = CREAM, depth = 8) {
  if (depth) {
    box(c, x, y + depth, w, h, r);
    c.fillStyle = INK;
    c.fill();
  }
  box(c, x, y, w, h, r);
  c.fillStyle = fill;
  c.fill();
}
// A pressed-looking lower lip, a single glint, no continuous border.
export function button(c: C, x: number, y: number, w: number, h: number, str: string, primary = false) {
  c.save();
  if (primary) {
    c.translate(x + w / 2, y + h / 2);
    c.transform(1, 0, -0.085, 1, 0, 0);
    x = -w / 2;
    y = -h / 2;
    const r = Math.min(h * 0.29, 58);
    panel(c, x, y, w, h, r, '#ffa821', Math.round(h * 0.07));
    const g = c.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, '#ffda56');
    g.addColorStop(0.58, '#ffcf31');
    g.addColorStop(1, '#ffc721');
    box(c, x, y, w, h * 0.94, r);
    c.fillStyle = g;
    c.fill();
    c.strokeStyle = '#ffe584';
    c.lineWidth = h * 0.024;
    c.stroke();
    c.lineWidth = h * 0.056;
    c.lineCap = 'round';
    c.strokeStyle = '#fff7d7';
    c.beginPath();
    c.moveTo(x + h * 0.09, y + h * 0.26);
    c.quadraticCurveTo(x + h * 0.14, y + h * 0.08, x + h * 0.32, y + h * 0.09);
    c.stroke();
    const arrow = str.endsWith('！') || str === '下一关';
    const sz = Math.min(h * 0.56, (w * 0.77) / (str.length + (arrow ? 0.53 : 0)));
    label(c, str, arrow ? -w * 0.077 : 0, -h * 0.01, sz, INK, w * (arrow ? 0.62 : 0.8));
    if (arrow) icon(c, 'next', w * (str.endsWith('！') ? 0.3 : 0.35), 0, sz * 0.64);
  } else {
    panel(c, x, y, w, h, h * 0.46, CREAM, h * 0.074);
    label(c, str, x + w / 2, y + h * 0.49, h * 0.46, INK, w * 0.87);
  }
  c.restore();
}

export type Icon =
  | 'left'
  | 'right'
  | 'next'
  | 'gear'
  | 'duck'
  | 'friends'
  | 'swap'
  | 'map'
  | 'home'
  | 'ok'
  | 'lock'
  | 'flag'
  | 'close'
  | 'plus';
export function icon(c: C, key: Icon, x: number, y: number, sz: number, ink = INK) {
  c.save();
  c.translate(x, y);
  c.scale(sz / 64, sz / 64);
  c.lineJoin = c.lineCap = 'round';
  c.strokeStyle = c.fillStyle = ink;
  c.lineWidth = 7;
  function path(pts: number[], fill = false) {
    c.beginPath();
    c.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
    if (fill) {
      c.closePath();
      c.fill();
    }
    c.stroke();
  }
  switch (key) {
    case 'left':
    case 'right':
      if (key === 'right') c.scale(-1, 1);
      c.lineWidth = 11;
      path([24, 0, -23, 0, -4, -18]);
      path([-23, 0, -4, 18]);
      break;
    case 'next':
      c.lineWidth = 6;
      path([-29, -23, -7, 0, -29, 23], true);
      path([0, -23, 24, 0, 0, 23], true);
      break;
    case 'ok':
      c.lineWidth = 11;
      path([-23, 1, -7, 17, 22, -16]);
      break;
    case 'gear':
      for (let i = 0; i < 8; i++) {
        c.rotate(Math.PI / 4);
        box(c, -6, -30, 12, 17, 4);
        c.fill();
      }
      circle(c, 0, 0, 24, ink);
      circle(c, 0, 0, 10, CREAM);
      break;
    case 'duck':
      c.lineWidth = 5;
      c.beginPath();
      c.moveTo(-22, 5);
      c.bezierCurveTo(-27, -28, 21, -33, 21, -2);
      c.lineTo(29, 5);
      c.lineTo(21, 10);
      c.lineTo(21, 23);
      c.lineTo(-15, 23);
      c.lineTo(-18, 13);
      c.lineTo(-29, 11);
      c.lineTo(-30, 6);
      c.closePath();
      c.stroke();
      circle(c, -11, 0, 3.5, ink);
      break;
    case 'friends':
      for (const i of [1, -1]) {
        const x = i * 13;
        circle(c, x, -13, 11, ink);
        c.beginPath();
        c.arc(x, 20, 15, Math.PI, Math.PI * 2);
        c.fill();
      }
      break;
    case 'map':
      c.lineWidth = 5;
      path([-27, -16, -10, -25, 9, -16, 27, -25, 27, 16, 9, 25, -10, 16, -27, 25, -27, -16]);
      path([-10, -24, -10, 15]);
      path([9, -15, 9, 25]);
      break;
    case 'swap':
      path([-24, -10, 21, -10, 10, -21]);
      path([24, 10, -21, 10, -10, 21]);
      break;
    case 'home':
      path([-27, -2, 0, -25, 27, -2]);
      path([-19, -8, -19, 23, -5, 23, -5, 7, 5, 7, 5, 23, 19, 23, 19, -8]);
      break;
    case 'lock':
      c.beginPath();
      c.arc(0, -7, 13, Math.PI, 2 * Math.PI);
      c.lineTo(13, 1);
      c.stroke();
      box(c, -20, -6, 40, 30, 6);
      c.fill();
      circle(c, 0, 7, 4, CREAM);
      break;
    case 'flag':
      c.lineWidth = 5;
      path([-18, 24, -12, -22]);
      c.fillStyle = '#199ad7';
      c.beginPath();
      c.moveTo(-11, -22);
      c.bezierCurveTo(3, -29, 12, -13, 25, -19);
      c.lineTo(21, 6);
      c.bezierCurveTo(4, 12, 2, -4, -15, 3);
      c.fill();
      break;
    case 'close':
    case 'plus':
      if (key === 'close') c.rotate(Math.PI / 4);
      path([-18, 0, 18, 0]);
      path([0, -18, 0, 18]);
      break;
  }
  c.restore();
}

export function stamp(c: C, str: string, x: number, y: number, sz: number, split: number) {
  c.save();
  c.translate(x, y);
  c.rotate(-0.038);
  c.font = 'bold ' + sz + 'px "Microsoft YaHei","PingFang SC",UBSans,sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineJoin = c.lineCap = 'round';
  const chars = Array.from(str);
  for (const pass of [0, 1, 2])
    chars.forEach((ch, i) => {
      c.save();
      const col = i < split ? CREAM : SUN;
      c.translate((i - (chars.length - 1) * 0.5) * sz * 1.036, i % 2 ? sz * 0.025 : -sz * 0.018);
      c.rotate(i % 2 ? 0.065 : -0.07);
      c.fillStyle = c.strokeStyle = pass === 0 ? '#022d3d' : pass === 1 ? INK : col;
      c.lineWidth = (pass === 2 ? 0.006 : 0.32) * sz;
      const py = pass === 0 ? sz * 0.105 : 0;
      c.strokeText(ch, 0, py);
      c.fillText(ch, 0, py);
      c.restore();
    });
  c.translate(sz * chars.length * 0.5 - sz * 0.04, -sz * 0.47);
  c.strokeStyle = CORAL;
  c.lineWidth = sz * 0.115;
  for (let i = 0; i < 3; i++) {
    c.beginPath();
    c.moveTo(0, -sz * 0.13);
    c.lineTo(0, -sz * (i === 1 ? 0.38 : 0.29));
    c.stroke();
    c.rotate(0.62);
  }
  c.restore();
}
export function star(c: C, x: number, y: number, r: number, active = true) {
  c.save();
  c.translate(x, y);
  c.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5,
      s = r * (i % 2 ? 0.58 : 1);
    c.lineTo(s * Math.sin(a), -s * Math.cos(a));
  }
  c.closePath();
  c.lineWidth = r * 0.16;
  c.lineJoin = 'round';
  c.strokeStyle = active ? '#f49316' : INK;
  c.stroke();
  const g = c.createLinearGradient(0, -r, 0, r);
  g.addColorStop(0, '#ffed91');
  g.addColorStop(1, '#ffba15');
  c.fillStyle = active ? g : CREAM;
  c.fill();
  c.restore();
}
export function islandSize(w: number, h: number) {
  const vp = makeUiViewport(w, h);
  const u = Math.min(w / 1520, h / 940);
  return {
    u,
    W: w / u,
    H: h / u,
    left: Math.max(46, vp.safeL / u + 12),
    right: Math.max(46, vp.safeR / u + 12),
    top: Math.max(39, vp.safeT / u + 5),
  };
}
