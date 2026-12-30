// Creator Lab — edição de nós: contas puras, sem React. O palco (ui/Stage.tsx) trata dos gestos e a barra (ui/NodeBar.tsx) dos botões.
import type { Obj, PathData } from '../core/types';
import { clone } from '../core/util';
import { build, editKey, thread } from './build';
import { flipX } from './art';
import { noEdits, VIEWS, type Recipe, type View } from './model';

const r2 = (v: number) => Math.round(v * 100) / 100 + 0;
/** Os traços interiores são guardados em ida e volta (ver `thread`); aqui trabalha-se só com a ida. */
const unthread = (d: PathData): PathData => { const n = d.n.length, m = (n + 1) / 2; return d.closed || n < 5 || n % 2 === 0 || d.n[0].x !== d.n[n - 1].x || d.n[0].y !== d.n[n - 1].y ? d : { closed: false, n: d.n.slice(0, m).map((q) => ({ ...q })) }; };
/** 0 = contorno; 1… = traços interiores da mesma forma. */
export const shapePath = (o: Obj | undefined, sub: number): PathData | null => (!o || o.type !== 'path' ? null : sub ? (o.d.sub?.[sub - 1] ? unthread(o.d.sub[sub - 1]) : null) : o.d.path ?? null);
export const subCount = (o: Obj | undefined) => (o?.type === 'path' ? (o.d.sub?.length ?? 0) : 0);
/** A mesma peça do outro lado do corpo, se fizer sentido editar as duas juntas. */
export function twinOf(lk: string, v: View): { lk: string; flip: boolean } | null {
  const face = VIEWS[v].base === 'front' || VIEWS[v].base === 'back', m = /([a-z])([RL])(?=\.|$)/.exec(lk); if (!m || (!face && !/\/(arm|fore|hand|thigh|shin|foot)[RL]/.test(lk))) return null;
  return { lk: lk.slice(0, m.index + 1) + (m[2] === 'R' ? 'L' : 'R') + lk.slice(m.index + 2), flip: face };
}
export interface Hold { o: Obj; sub: number; gen: Obj[]; list: Obj[]; v: View; both: boolean }
export const grab = (r: Recipe, v: View, o: Obj, sub: number, both: boolean): Hold => ({ o, sub, v, both, gen: build({ ...r, ed: noEdits() }, [v]), list: build(r, [v]) });
/** Grava um contorno novo na receita, neste ângulo (e no outro lado do corpo, se pedido). */
export function saveShape(r: Recipe, h: Hold, d: PathData): Recipe {
  const layers = { ...r.ed.layers }, one = (lk: string, p: PathData) => { const g = h.gen.find((q) => q.d.lk === lk), o = h.list.find((q) => q.d.lk === lk); if (!g || !o || o.type !== 'path') return; const k = editKey(g); if (!h.sub) layers[k] = { ...layers[k], path: { v: p, b: clone(g.d.path) } }; else if (o.d.sub?.[h.sub - 1]) { const subs = clone(o.d.sub); subs[h.sub - 1] = thread(p); layers[k] = { ...layers[k], sub: { v: subs, b: clone(g.d.sub ?? null) } }; } };
  one(h.o.d.lk, d); const t = h.both ? twinOf(h.o.d.lk, h.v) : null; if (t) one(t.lk, t.flip ? flipX(d) : clone(d));
  return { ...r, ed: { ...r.ed, layers } };
}
export function resetShape(r: Recipe, o: Obj, v: View, both: boolean): Recipe {
  const layers = { ...r.ed.layers }, drop = (k: string) => { const e = { ...layers[k] }; delete e.path; delete e.sub; if (Object.keys(e).length) layers[k] = e; else delete layers[k]; }, t = both ? twinOf(o.d.lk, v) : null;
  drop(editKey(o)); if (t) for (const k of Object.keys(layers)) if (k === t.lk || k.startsWith(t.lk + '@')) drop(k); return { ...r, ed: { ...r.ed, layers } };
}
export const moveNodes = (p: PathData, idx: number[], dx: number, dy: number): PathData => ({ closed: p.closed, n: p.n.map((q, i) => (idx.includes(i) ? { ...q, x: r2(q.x + dx), y: r2(q.y + dy) } : q)) });
/** Puxa uma alça. Nó suave mantém a direção oposta; simétrico, também o comprimento; canto deixa cada lado livre. */
export function moveHandle(p: PathData, i: number, side: 'i' | 'o', dx: number, dy: number, free = false): PathData {
  return { closed: p.closed, n: p.n.map((q0, j) => { if (j !== i) return q0; const q: any = { ...q0 }, a = side, b = a === 'o' ? 'i' : 'o'; q[a + 'x'] = r2(q[a + 'x'] + dx); q[a + 'y'] = r2(q[a + 'y'] + dy); if (free) q.t = 'c'; if (q.t !== 'c') { const m = Math.hypot(q[a + 'x'], q[a + 'y']) || 1, l = q.t === 'y' ? m : Math.hypot(q[b + 'x'], q[b + 'y']); q[b + 'x'] = r2((-q[a + 'x'] / m) * l); q[b + 'y'] = r2((-q[a + 'y'] / m) * l); } return q; }) };
}
export const segPoint = (p: PathData, i: number, t: number): [number, number] => { const a = p.n[i], b = p.n[(i + 1) % p.n.length], u = 1 - t, f = (k: 'x' | 'y') => { const o = k === 'x' ? 'ox' : 'oy', n = k === 'x' ? 'ix' : 'iy'; return u * u * u * a[k] + 3 * u * u * t * (a[k] + a[o]) + 3 * u * t * t * (b[k] + b[n]) + t * t * t * b[k]; }; return [f('x'), f('y')]; };
export const segCount = (p: PathData) => (p.closed ? p.n.length : p.n.length - 1);
/** Puxa a própria curva: as duas alças do segmento repartem o movimento, e o ponto agarrado fica debaixo do dedo. */
export function bendSeg(p: PathData, i: number, t: number, dx: number, dy: number): PathData {
  const u = Math.min(0.85, Math.max(0.15, t)), b1 = 3 * (1 - u) ** 2 * u, b2 = 3 * (1 - u) * u * u, z = b1 * b1 + b2 * b2, j = (i + 1) % p.n.length, k1 = b1 / z, k2 = b2 / z, a = p.n[i], b = p.n[j], line = !a.ox && !a.oy && !b.ix && !b.iy, bx = line ? (b.x - a.x) / 3 : 0, by = line ? (b.y - a.y) / 3 : 0;
  let q: PathData = { closed: p.closed, n: p.n.map((n) => ({ ...n })) }; if (line) { q.n[i].ox = bx; q.n[i].oy = by; q.n[j].ix = -bx; q.n[j].iy = -by; }
  q = moveHandle(q, i, 'o', dx * k1, dy * k1); return moveHandle(q, j, 'i', dx * k2, dy * k2);
}
export function straightSeg(p: PathData, i: number): PathData { const j = (i + 1) % p.n.length; return { closed: p.closed, n: p.n.map((q, k) => (k === i ? { ...q, ox: 0, oy: 0, t: 'c' } : k === j ? { ...q, ix: 0, iy: 0, t: 'c' } : q)) }; }
export function curveSeg(p: PathData, i: number): PathData { const j = (i + 1) % p.n.length, a = p.n[i], b = p.n[j], dx = (b.x - a.x) / 3, dy = (b.y - a.y) / 3; return { closed: p.closed, n: p.n.map((q, k) => (k === i ? { ...q, ox: r2(dx - dy * 0.35), oy: r2(dy + dx * 0.35), t: 'c' } : k === j ? { ...q, ix: r2(-dx - dy * 0.35), iy: r2(-dy + dx * 0.35), t: 'c' } : q)) }; }
export const isStraight = (p: PathData, i: number) => { const a = p.n[i], b = p.n[(i + 1) % p.n.length]; return !a.ox && !a.oy && !b.ix && !b.iy; };
export type Hit = { kind: 'handle'; i: number; side: 'i' | 'o' } | { kind: 'node'; i: number } | { kind: 'seg'; i: number; t: number };
/** O alvo mais próximo do dedo, em píxeis de ecrã: nunca dois alvos sobrepostos a disputar o toque. */
export function pick(p: PathData, sel: number[], at: (x: number, y: number) => [number, number], x: number, y: number, reach: number): Hit | null {
  let best: Hit | null = null, d = reach; const n = p.n;
  for (const i of sel) { const q = n[i]; if (!q) continue; for (const s of ['i', 'o'] as const) { const hx = q[`${s}x`], hy2 = q[`${s}y`]; if (!hx && !hy2) continue; const [a, b] = at(q.x + hx, q.y + hy2), e = Math.hypot(a - x, b - y) * 0.92; if (e < d) { d = e; best = { kind: 'handle', i, side: s }; } } }
  n.forEach((q, i) => { const [a, b] = at(q.x, q.y), e = Math.hypot(a - x, b - y); if (e < d) { d = e; best = { kind: 'node', i }; } });
  if (best) return best; d = reach * 0.8;
  for (let i = 0; i < segCount(p); i++) for (let k = 1; k < 16; k++) { const q = segPoint(p, i, k / 16), [a, b] = at(q[0], q[1]), e = Math.hypot(a - x, b - y); if (e < d) { d = e; best = { kind: 'seg', i, t: k / 16 }; } }
  return best;
}
