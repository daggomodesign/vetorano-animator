// Contornos das peças no palco, para medir, unir e apontar. Só lê; nada aqui altera o projeto.
import type { Evald, R, Shot } from './types';
import { corners, localBox, type Box } from '../engine/bounds';
import { ap, flatten, pointInPoly, polyArea, polyLen } from '../engine/geom';
import { BENDABLE, hasInside, restPaths } from '../engine/scene';
import { bentOf, hostOf, linked } from './joints';

export type Pt = [number, number];
/** Um contorno em coordenadas do palco. `open`: traço sem interior, com meia largura `half`. */
export interface Patch { id: string; poly: Pt[]; open: boolean; half: number; box: Box }

export const boxOfPts = (p: Pt[], m = 0): Box => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of p) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return { x0: x0 - m, y0: y0 - m, x1: x1 + m, y1: y1 + m };
};
const PAINTED = new Set(['text', 'image', 'face']);

/** Contorno de uma só folha. Numa forma com dobra, o da parte k (0 = a de cima), já dobrado. */
export function patchOf(r: R, k = 0): Patch | null {
  const { o, m } = r, half = ((r.p.strokeWidth || 0) / 2) * Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
  const mk = (p: Pt[], open: boolean, h = half): Patch | null => { if (p.length < 2) return null; const poly = p.map(([x, y]) => ap(m, x, y)); return { id: o.id, poly, open, half: h, box: boxOfPts(poly, h) }; };
  if (BENDABLE.has(o.type)) {
    const b = bentOf(r); if (b) return b.parts[k] ? mk(b.parts[k], !b.filled) : null;
    return k ? null : mk(flatten((r.def ?? restPaths(r))[0], 7) as Pt[], !hasInside(r));
  }
  const b = PAINTED.has(o.type) ? localBox({ ...r, kids: [] }) : null;
  return b ? mk(corners(b) as Pt[], false, 0) : null;
}

/** Tudo o que se move com a peça sem ser outra parte da figura: o próprio desenho e o que estiver colado a ele. */
export function patchesOf(sh: Shot, ev: Evald, id: string): Patch[] {
  const out: Patch[] = [], start = ev.byId.get(id); if (!start) return out;
  const add = (p: Patch | null) => { if (p) out.push(p); };
  const walk = (r: R) => { if (!r.o.visible) return; add(patchOf(r)); for (const k of r.kids) if (!linked(sh, k.o)) walk(k); };
  if (start.o.d.joint?.mode === 'skin') {
    const host = ev.byId.get(hostOf(sh, start.o).id), k = host?.skin?.findIndex((j) => j.id === id) ?? -1;
    if (host && k >= 0) add(patchOf(host, k + 1));
    for (const q of start.kids) if (!linked(sh, q.o)) walk(q);
  } else walk(start);
  return out;
}

export const areaOf = (ps: Patch[]) => ps.reduce((s, p) => s + (p.open ? polyLen(p.poly) * p.half * 2 : Math.abs(polyArea(p.poly))), 0);
export const unionOf = (ps: Patch[]): Box | null => ps.reduce<Box | null>((b, { box: q }) => (b ? { x0: Math.min(b.x0, q.x0), y0: Math.min(b.y0, q.y0), x1: Math.max(b.x1, q.x1), y1: Math.max(b.y1, q.y1) } : { ...q }), null);
export const crossing = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/** Ponto do contorno mais próximo de p, e a que distância fica. */
export function toOutline(p: Pt, q: Patch): { d: number; x: number; y: number } {
  let best = { d: Infinity, x: p[0], y: p[1] }; const n = q.poly.length, last = q.open ? n - 1 : n;
  for (let i = 0; i < last; i++) {
    const [ax, ay] = q.poly[i], [bx, by] = q.poly[(i + 1) % n], dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / (dx * dx + dy * dy || 1))), x = ax + dx * t, y = ay + dy * t, d = Math.hypot(x - p[0], y - p[1]);
    if (d < best.d) best = { d, x, y };
  }
  return best;
}
/** O ponto está pintado por este contorno? */
export const covers = (q: Patch, x: number, y: number, slack = 0) =>
  x >= q.box.x0 - slack && x <= q.box.x1 + slack && y >= q.box.y0 - slack && y <= q.box.y1 + slack && ((!q.open && pointInPoly([x, y], q.poly)) || (q.half + slack > 0 && toOutline([x, y], q).d <= q.half + slack));

/** Eixo mais comprido de uma peça: centro, direção e medidas. É por ele que se distingue um membro de um corpo. */
export function axisOf(ps: Patch[]): { c: Pt; u: Pt; len: number; wide: number } {
  // Pontos espaçados por igual: um contorno com muitos nós de um lado não puxa o eixo para lá.
  const pts: Pt[] = [];
  for (const p of ps) { const n = p.poly.length, last = p.open ? n - 1 : n, step = Math.max(2, polyLen(p.poly) / 60); for (let i = 0; i < last; i++) { const a = p.poly[i], b = p.poly[(i + 1) % n], k = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); for (let j = 0; j < k; j++) pts.push([a[0] + ((b[0] - a[0]) * j) / k, a[1] + ((b[1] - a[1]) * j) / k]); } }
  if (!pts.length) return { c: [0, 0], u: [0, 1], len: 0, wide: 0 };
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length; let xx = 0, yy = 0, xy = 0;
  for (const [x, y] of pts) { xx += (x - cx) ** 2; yy += (y - cy) ** 2; xy += (x - cx) * (y - cy); }
  const a = Math.atan2(2 * xy, xx - yy) / 2, u: Pt = [Math.cos(a), Math.sin(a)]; let l0 = 0, l1 = 0, w0 = 0, w1 = 0;
  for (const [x, y] of pts) { const s = (x - cx) * u[0] + (y - cy) * u[1], t = -(x - cx) * u[1] + (y - cy) * u[0]; l0 = Math.min(l0, s); l1 = Math.max(l1, s); w0 = Math.min(w0, t); w1 = Math.max(w1, t); }
  const half = Math.max(...ps.map((p) => p.half)), mid = (l0 + l1) / 2, off = (w0 + w1) / 2;
  return { c: [cx + u[0] * mid - u[1] * off, cy + u[1] * mid + u[0] * off], u, len: l1 - l0 + half * 2, wide: w1 - w0 + half * 2 };
}
