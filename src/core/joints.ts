// Dobras: articulações criadas diretamente no desenho, sem montar hierarquia à mão.
//
//  · Linha aberta → é dividida no ponto escolhido em duas peças reais. A de baixo é filha da de cima e fica presa à
//    ponta dela (`d.joint.mode = 'line'`). Girar a de cima leva a de baixo; girar a de baixo só move a de baixo.
//  · Forma (retângulo, elipse, polígono, estrela, caminho fechado ou com preenchimento) → continua inteira. Uma «parte»
//    filha (osso com `d.joint.mode = 'skin'`) curva o contorno a partir do corte. Apagar a parte devolve a forma original.
//  · Peças inteiras → unidas por um ponto (`d.joint.mode = 'pin'`, criadas em join.ts). A de cima da hierarquia é a base;
//    a outra gira na junta e nunca se deforma: o sapato no tornozelo, a perna na anca.
//
// Uma peça com as suas dobras é um «membro» (limb*); membros unidos formam a «figura» (rig*).
//
// Todas usam rotação, pivô e quadros-chave comuns. Timeline, desfazer, duplicar e guardar não precisam de caso especial.
import type { Evald, InterpT, Mat, Obj, PathData, R, Shot, Track } from './types';
import { evalTrack, setKey } from '../engine/anim';
import { bendShape, crossSection, farEnd, partAt, pointAt, type Bend, type Bent, type Pt } from '../engine/bend';
import { worldAABB } from '../engine/bounds';
import { I, ap, apv, closestOnPath, decompose, flatten, inv, localMat, mul, polyArea, polyLen, splitSeg, transformPath } from '../engine/geom';
import { BENDABLE, hasInside, newObj, restPaths } from '../engine/scene';
import { addObj, objOf, setProp } from './ops';
import { clamp, clone, deg, rad } from './util';
import { axisOf, patchesOf } from './shapes';

export interface Joint {
  mode: 'line' | 'skin' | 'pin'; /** letra da série: DobraA1, DobraA2… */ set?: string; /** união — rotação que a peça tinha ao ser unida */ r0?: number; /** união — elasticidade da zona da junta: 0 rígida … 1 muito flexível (engine/flex.ts) */ flex?: number;
  /** linha — 1: a 1.ª ponta desta peça prende-se ao fim da peça-mãe; 0: a última ponta prende-se ao início dela */ end?: 0 | 1;
  /** forma — direção do membro (graus) e suavidade (0–1) */ a?: number; soft?: number;
}
/** Sítio escolhido para uma dobra, em coordenadas da peça em repouso. */
export interface Spot { id: string; mode: 'line' | 'skin'; /** peça que recebe a dobra */ up: string; seg: number; t: number; end: 0 | 1; x: number; y: number; a: number; len: number }

const kids = (sh: Shot, id: string) => sh.objects.filter((o) => o.parent === id);
export const linked = (sh: Shot, o?: Obj | null): boolean => {
  const j = o?.d.joint as Joint | undefined, p = j && o!.parent ? objOf(sh, o!.parent) : undefined; if (!j || !p) return false;
  if (j.mode === 'pin') return true;
  return j.mode === 'line' ? o!.type === 'path' && p.type === 'path' : o!.type === 'bone' && (BENDABLE.has(p.type) || p.d.joint?.mode === 'skin');
};
export const hasJoints = (sh: Shot, o: Obj) => sh.objects.some((k) => k.parent === o.id && linked(sh, k));
/** Metade de baixo de uma linha dividida: a posição vem da articulação, não de X/Y. */
export const pinned = (sh: Shot, o?: Obj | null) => o?.d.joint?.mode === 'line' && linked(sh, o);
/** Parte criada por uma dobra: pertence ao mesmo desenho que a de cima. */
export const isBend = (sh: Shot, o?: Obj | null) => !!o?.d.joint && o.d.joint.mode !== 'pin' && linked(sh, o);
/** Peça inteira, unida a outra por um ponto. */
export const isPin = (sh: Shot, o?: Obj | null) => o?.d.joint?.mode === 'pin' && linked(sh, o);
const hasBends = (sh: Shot, o: Obj) => sh.objects.some((k) => k.parent === o.id && isBend(sh, k));
/** Peça de cima do membro a que `id` pertence (a própria, se não tiver dobras). */
export function limbRoot(sh: Shot, id?: string | null): Obj | null { let o = id ? objOf(sh, id) : undefined, n = 0; while (o && isBend(sh, o) && n++ < 500) o = objOf(sh, o.parent!); return o ?? null; }
/** Partes do mesmo desenho, da raiz para as pontas. */
export function limbParts(sh: Shot, root: Obj): Obj[] { const out: Obj[] = [], walk = (o: Obj) => { out.push(o); for (const k of kids(sh, o.id)) if (isBend(sh, k)) walk(k); }; walk(root); return out; }
/** Base da figura (o que move tudo), ou null se a camada não tiver dobras nem uniões. */
export function rigRoot(sh: Shot, id?: string | null): Obj | null {
  let o = id ? objOf(sh, id) : undefined, n = 0;
  while (o && linked(sh, o) && n++ < 500) o = objOf(sh, o.parent!);
  return o && hasJoints(sh, o) ? o : null;
}
/** Peças articuladas, da raiz para as pontas. */
export function rigParts(sh: Shot, root: Obj): Obj[] {
  const out: Obj[] = [], walk = (o: Obj) => { out.push(o); for (const k of kids(sh, o.id)) if (linked(sh, k)) walk(k); };
  walk(root); return out;
}
/** Peça articulada a que uma camada pertence: ela própria ou aquela a que está presa. */
export function partOf(sh: Shot, id?: string | null): Obj | null {
  let o = id ? objOf(sh, id) : undefined, n = 0;
  while (o && n++ < 500) { if (linked(sh, o) || hasJoints(sh, o)) return o; o = o.parent ? objOf(sh, o.parent) : undefined; }
  return null;
}
/** Forma que uma parte curva (a própria peça, nas linhas). */
export function hostOf(sh: Shot, o: Obj): Obj { let h = o, n = 0; while (h.d.joint?.mode === 'skin' && h.parent && n++ < 500) h = objOf(sh, h.parent) ?? h; return h; }

// ---------- o que pode dobrar ----------
const translucent = (c: unknown) => typeof c === 'string' && /^#[0-9a-f]{8}$/i.test(c) && c.slice(7).toLowerCase() !== 'ff';
/** Dá para dividir sem mudar o que se vê? Só um traço aberto, opaco e simples. Tudo o resto dobra por deformação. */
export function splits(sh: Shot, o: Obj): boolean {
  if (o.type !== 'path' || o.d.sub?.length || hasInside({ o, p: o.p })) return false;
  const st = o.d.stroke ?? {}, up = o.parent ? objOf(sh, o.parent) : undefined;
  if (st.w2 > 0 || (st.o ?? 1) < 1 || st.cap === 'square' || translucent(o.p.stroke) || sh.tracks[o.id]?.stroke?.k.some((k) => translucent(k.v))) return false;
  if (sh.objects.some((x) => x.d.follow === o.id || x.d.text?.onPath === o.id || (x.parent === o.id && x.d.joint?.mode === 'skin'))) return false;
  return !(up?.d.matte && kids(sh, up.id).pop()?.id === o.id);
}
/** Motivo que impede a dobra, ou '' se for possível. */
export function bendProblem(sh: Shot, o?: Obj | null): string {
  if (!o) return 'Toque numa linha ou forma.';
  if (o.type === 'text') return 'Texto não dobra. Prenda-o a uma parte para ele acompanhar o movimento.';
  if (o.type === 'image') return 'Imagem não dobra. Prenda-a a uma parte para ela acompanhar o movimento.';
  if (o.type === 'group') return 'Um grupo não dobra inteiro. Toque numa linha ou forma dentro dele.';
  if (!BENDABLE.has(o.type)) return 'Esta camada não pode ser dobrada.';
  if (o.locked) return 'Desbloqueie a camada para criar uma dobra.';
  if (o.type === 'path' && o.d.path.n.length < 2) return 'Este caminho é curto demais para dobrar.';
  if ((o.d.joint?.mode === 'line' || kids(sh, o.id).some((k) => k.d.joint?.mode === 'line')) && !splits(sh, o)) return 'Esta linha já está dividida. Para outra dobra nela, retire o preenchimento e a transparência.';
  return '';
}

// ---------- nomes ----------
const NAME = /^Dobra([A-Z]+)(\d+)$/;
const letters = (i: number) => { let s = ''; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };
export function nextSet(sh: Shot, taken: Iterable<string> = []): string {
  const used = new Set<string>(taken);
  for (const o of sh.objects) { const m = NAME.exec(o.name); if (m) used.add(m[1]); if (o.d.joint?.set) used.add(o.d.joint.set); if (o.d.rig?.set) used.add(o.d.rig.set); }
  let i = 0; while (used.has(letters(i))) i++; return letters(i);
}
/** Um nome escolhido pelo utilizador fica: «Perna» dobra em «Perna» e «Perna 2». Os automáticos dão lugar a DobraA1, DobraA2… */
const PLAIN = /^(Linha|Caminho|Retângulo|Elipse|Polígono|Estrela|Pincel|Tinta|path|rect|ellipse|polygon|star)( \d+)?( cópia)?$/;
const named = (o: Obj) => !PLAIN.test(o.name) && !NAME.test(o.name);
function nextName(sh: Shot, set: string, root: Obj) {
  if (named(root)) return `${root.name} ${limbParts(sh, root).length + 1}`;
  let n = 1 + sh.objects.filter((o) => o.d.joint?.set === set).length;
  for (const o of sh.objects) { const m = NAME.exec(o.name); if (m && m[1] === set) n = Math.max(n, +m[2]); }
  return `Dobra${set}${n + 1}`;
}
/** Cópias de peças com dobras recebem uma letra nova; nomes que o utilizador escolheu ficam como estão. */
export function renameCopies(sh: Shot, objs: Obj[]) {
  const map = new Map<string, string>();
  for (const o of objs) {
    const set = o.d.rig?.set ?? o.d.joint?.set; if (!set) continue;
    if (!map.has(set)) map.set(set, nextSet(sh, map.values()));
    const to = map.get(set)!, m = NAME.exec(o.name.replace(/ cópia$/, '')); if (m && m[1] === set) o.name = `Dobra${to}${m[2]}`;
    if (o.d.rig) o.d.rig.set = to; if (o.d.joint) o.d.joint.set = to;
  }
}

// ---------- pivô ----------
const TURNED = ['rotation', 'scaleX', 'scaleY', 'skewX', 'px', 'py'];
const turned = (sh: Shot, o: Obj) => TURNED.some((k) => sh.tracks[o.id]?.[k]);
const slide = (sh: Shot, o: Obj, dx: number, dy: number) => {
  for (const [k, d] of [['x', dx], ['y', dy]] as const) {
    if (!d) continue; o.p[k] = (o.p[k] || 0) + d; const tr = sh.tracks[o.id]?.[k]; if (!tr) continue;
    if (tr.expr) tr.exprOffset = (Number.isFinite(tr.exprOffset) ? tr.exprOffset! : 0) + d; else for (const q of tr.k) if (typeof q.v === 'number') q.v += d;
  }
};
/** Muda o pivô sem deslocar o desenho no quadro avaliado em `p`. */
export function shiftPivot(sh: Shot, o: Obj, x: number, y: number, p: any = o.p) {
  const [dx, dy] = apv(localMat(p), x - (p.px || 0), y - (p.py || 0));
  o.p.px = x; o.p.py = y; slide(sh, o, dx, dy);
}

// ---------- linhas ----------
const copy = (pd: PathData): PathData => ({ closed: false, n: pd.n.map((q) => ({ ...q })) });
/** Divide um caminho aberto; as duas metades juntas desenham exatamente a mesma curva. */
function cutLine(pd: PathData, seg: number, t: number): [PathData, PathData] | null {
  const q = t < 0.004 || t > 0.996 ? pd : splitSeg(pd, seg, t), i = t < 0.004 ? seg : seg + 1;
  if (i < 1 || i > q.n.length - 2) return null;
  const a = copy({ closed: false, n: q.n.slice(0, i + 1) }), b = copy({ closed: false, n: q.n.slice(i) });
  Object.assign(a.n[i], { ox: 0, oy: 0, t: 'c' }); Object.assign(b.n[0], { ix: 0, iy: 0, t: 'c' });
  return [a, b];
}
/** Retira o nó i se ele só existir por causa de um corte, ou seja, se a curva for igual sem ele. */
function dissolve(pd: PathData, i: number): PathData {
  const a = pd.n[i - 1], m = pd.n[i], b = pd.n[i + 1]; if (!a || !b) return pd;
  const li = Math.hypot(m.ix, m.iy), lo = Math.hypot(m.ox, m.oy), L = !a.ox && !a.oy && !li, Q = !lo && !b.ix && !b.iy, size = Math.hypot(b.x - a.x, b.y - a.y) || 1, tol = size * 1e-4 + 1e-3;
  let A = { ...a }, B = { ...b };
  if (L && Q) { const t = ((m.x - a.x) * (b.x - a.x) + (m.y - a.y) * (b.y - a.y)) / (size * size); if (t < 0 || t > 1 || Math.hypot(a.x + (b.x - a.x) * t - m.x, a.y + (b.y - a.y) * t - m.y) > tol) return pd; }
  else {
    if (L || Q) return pd; const t = li / (li + lo); if (!(t > 0.001 && t < 0.999)) return pd;
    A = { ...a, ox: a.ox / t, oy: a.oy / t }; B = { ...b, ix: b.ix / (1 - t), iy: b.iy / (1 - t) };
    const q = splitSeg({ closed: false, n: [A, B] }, 0, t).n[1]; if (Math.max(Math.hypot(q.x - m.x, q.y - m.y), Math.hypot(q.ix - m.ix, q.iy - m.iy), Math.hypot(q.ox - m.ox, q.oy - m.oy)) > tol) return pd;
  }
  return { closed: pd.closed, n: [...pd.n.slice(0, i - 1), A, B, ...pd.n.slice(i + 2)] };
}
/** Volta a unir as duas metades nas coordenadas da de cima. */
function weld(up: PathData, low: PathData, end: 0 | 1): PathData {
  const A = end ? up.n[up.n.length - 1] : up.n[0], B = end ? low.n[0] : low.n[low.n.length - 1], dx = A.x - B.x, dy = A.y - B.y;
  const l = low.n.map((q) => ({ ...q, x: q.x + dx, y: q.y + dy })), u = up.n.map((q) => ({ ...q })), [f, s] = end ? [u, l] : [l, u], e = f[f.length - 1], i = f.length - 1;
  const straightOn = Math.abs(e.ix * s[0].oy - e.iy * s[0].ox) < 1e-3 * Math.hypot(e.ix, e.iy) * Math.hypot(s[0].ox, s[0].oy) && e.ix * s[0].ox + e.iy * s[0].oy < 0;
  return dissolve({ closed: false, n: [...f.slice(0, -1), { ...e, ox: s[0].ox, oy: s[0].oy, t: straightOn ? 's' : 'c' }, ...s.slice(1)] }, i);
}
const lineLen = (pd: PathData) => polyLen(flatten(pd, 3));
/** Largura variável e tracejado continuam sem salto de uma metade para a outra. */
function shareStroke(st: any, a: PathData, b: PathData): [any, any] {
  const la = lineLen(a), f = la / (la + lineLen(b) || 1), vs = st.vs ?? 1, ve = st.ve ?? 1, mid = vs + (ve - vs) * f;
  return [{ ...st, ve: mid }, { ...st, vs: mid, ...(st.dash ? { do: (st.do || 0) + la } : {}) }];
}
const joinStroke = (up: any, low: any, end: 0 | 1) => (end ? { ...up, ve: low.ve ?? 1 } : { ...up, vs: low.vs ?? 1, ...(up.dash ? { do: low.do || 0 } : {}) });

function splitLine(sh: Shot, ev: Evald, s: Spot) {
  const o = objOf(sh, s.id)!, r = ev.byId.get(s.id)!, h = cutLine(clone(r.p.shape ?? o.d.path), s.seg, s.t); if (!h) return null;
  const pick = (q: [PathData, PathData]) => (s.end ? { up: q[0], low: q[1] } : { up: q[1], low: q[0] }), { up, low } = pick(h);
  const first = !isBend(sh, o) && !hasBends(sh, o), set = (isBend(sh, o) ? o.d.joint.set : o.d.rig?.set) ?? nextSet(sh);
  if (first) { o.d.rig = { set, was: o.name, px: o.p.px || 0, py: o.p.py || 0 }; if (!named(o)) o.name = `Dobra${set}1`; }
  const J = s.end ? low.n[0] : low.n[low.n.length - 1], d = clone(o.d), [sa, sb] = shareStroke(o.d.stroke ?? {}, h[0], h[1]);
  for (const k of ['joint', 'rig', 'follow', 'followDX', 'followDY', 'orient', 'orientOffset', 'tw', 'turn', 'back', 'path', 'stroke', 'character']) delete d[k];
  // Opacidade e efeitos ficam na peça de cima e valem para as duas, porque a de baixo é desenhada dentro dela.
  const n = newObj('path', nextName(sh, set, limbRoot(sh, o.id)!), { fill: o.p.fill, fill2: o.p.fill2, stroke: o.p.stroke, strokeWidth: o.p.strokeWidth, x: J.x, y: J.y, px: J.x, py: J.y }, { ...d, path: low, stroke: s.end ? sb : sa, joint: { mode: 'line', set, end: s.end } }, o.id);
  o.d.path = up; o.d.stroke = s.end ? sa : sb;
  const tr = sh.tracks[o.id];
  if (tr) {
    const mine: Record<string, Track> = {};
    for (const k of ['stroke', 'strokeWidth', 'fill', 'fill2']) if (tr[k]) mine[k] = clone(tr[k]);
    // Chaves de forma: cortar cada pose no mesmo ponto dá, quadro a quadro, a mesma curva de antes.
    if (tr.shape) { mine.shape = clone(tr.shape); tr.shape.k.forEach((k, i) => { const q = cutLine(k.v, s.seg, s.t); if (!q) return; const p = pick(q); k.v = p.up; mine.shape.k[i].v = p.low; }); }
    if (Object.keys(mine).length) sh.tracks[n.id] = mine;
  }
  for (const k of kids(sh, o.id)) {
    // Quem já estava preso segue com a metade certa: outra dobra pela ponta, um desenho pelo lugar.
    const go = k.d.joint?.mode === 'line' && k.type === 'path' ? (k.d.joint.end === 0 ? 0 : 1) === s.end : closestOnPath(low, k.p.x, k.p.y).d < closestOnPath(up, k.p.x, k.p.y).d;
    if (go) k.parent = n.id;
  }
  sh.objects.splice(sh.objects.findIndex((x) => x.id === o.id) + 1, 0, n);
  if (first && !isPin(sh, o) && !o.p.px && !o.p.py && !turned(sh, o)) { const e = s.end ? up.n[0] : up.n[up.n.length - 1]; shiftPivot(sh, o, e.x, e.y); o.d.rig.auto = true; }
  return { root: rigRoot(sh, o.id)!.id, upper: o.id, lower: n.id };
}

// ---------- formas ----------
const restBends = (r: R): Bend[] => (r.skin ?? []).map((j) => ({ ...j, m: I, rot: 0 }));
const bendOpts = (r: R, trim = false) => ({ filled: hasInside(r), width: r.p.strokeWidth || 0, trim });
/** Transformação acumulada da parte k, nas coordenadas da forma em repouso. */
export function chainOf(js: Bend[], k: number): Mat { let m = I; while (k >= 0) { m = mul(js[k].m, m); k = js[k].up; } return m; }
const bentCache = new WeakMap<R, Bent | null>();
/** Contornos por parte, extremos e nós já dobrados; serve para escolher e para desenhar os controlos. */
export function bentOf(r: R): Bent | null {
  if (!r.skin) return null; let b = bentCache.get(r); if (b === undefined) { b = bendShape(restPaths(r), r.skin, bendOpts(r)); bentCache.set(r, b); } return b;
}
/** O mesmo plano com as dobras de uma forma esticadas. Os nós editam-se assim: é aí que eles realmente estão. */
export function straightView(sh: Shot, id: string): Shot { return rigidView(straightSkin(sh, id), id); }
/** O mesmo plano com as uniões elásticas desta peça rígidas: os nós ficam exatamente sobre o contorno que se vê. */
export function rigidView(sh: Shot, id: string): Shot {
  let top = objOf(sh, id), n = 0; while (top && !top.d.joint && top.parent && n++ < 500) top = objOf(sh, top.parent);
  const stiff = new Set<string>(); if (top?.d.joint?.mode === 'pin' && top.d.joint.flex > 0) stiff.add(top.id);
  for (const k of kids(sh, id)) if (k.d.joint?.mode === 'pin' && k.d.joint.flex > 0) stiff.add(k.id);
  return stiff.size ? { ...sh, objects: sh.objects.map((o) => (stiff.has(o.id) ? { ...o, d: { ...o.d, joint: { ...o.d.joint, flex: 0 } } } : o)) } : sh;
}
function straightSkin(sh: Shot, id: string): Shot {
  const host = objOf(sh, id); if (!host || !kids(sh, id).some((k) => k.d.joint?.mode === 'skin')) return sh;
  const ids = new Set(limbParts(sh, host).slice(1).map((o) => o.id));
  return { ...sh, objects: sh.objects.map((o) => (ids.has(o.id) ? { ...o, p: { ...o.p, x: o.p.px, y: o.p.py, rotation: 0, scaleX: 1, scaleY: 1, skewX: 0 } } : o)), tracks: Object.fromEntries(Object.entries(sh.tracks).filter(([k]) => !ids.has(k))) };
}
/** Parte da forma debaixo de um ponto do palco (id da parte, ou da própria forma). */
export function partUnder(r: R, x: number, y: number): string { const b = bentOf(r); if (!b) return r.o.id; const [lx, ly] = ap(inv(r.m), x, y), k = partAt(b, lx, ly); return k < 0 ? r.o.id : r.skin![k].id; }

function addPart(sh: Shot, ev: Evald, s: Spot) {
  const o = objOf(sh, s.id)!, r = ev.byId.get(s.id)!, js = restBends(r), up = js.findIndex((j) => j.id === s.up), first = !hasBends(sh, o);
  const trial = bendShape(restPaths(r), [...js, { id: '', x: s.x, y: s.y, a: s.a, soft: 0.4, m: I, rot: 0, up }], bendOpts(r)); if (!trial?.cuts[js.length]) return null;
  const set = (first ? undefined : o.d.rig?.set) ?? nextSet(sh);
  if (first) { o.d.rig = { set, was: o.name, px: o.p.px || 0, py: o.p.py || 0 }; if (!named(o)) o.name = `Dobra${set}1`; }
  const tip = trial.tips[js.length + 1], n = newObj('bone', nextName(sh, set, o), { x: s.x, y: s.y, px: s.x, py: s.y }, { len: Math.hypot(tip[0] - s.x, tip[1] - s.y), joint: { mode: 'skin', set, a: s.a, soft: 0.4 } }, s.up);
  // Tudo o que estava para lá do corte (outras dobras, uma mão presa) passa a acompanhar a parte nova.
  for (const k of kids(sh, s.up)) { const [x, y] = k.d.joint?.mode === 'skin' ? [k.p.px || 0, k.p.py || 0] : [k.p.x, k.p.y]; if (partAt(trial, x, y) === js.length) k.parent = n.id; }
  addObj(sh, n);
  if (first && !isPin(sh, o) && !o.p.px && !o.p.py && !turned(sh, o)) {
    const c = Math.cos(rad(s.a)), q = Math.sin(rad(s.a)), e = farEnd(trial.parts[0], s.x, s.y, -c, -q), d = Math.hypot(e[0] - s.x, e[1] - s.y), k = Math.min(s.len / 2, d * 0.25) / (d || 1);
    shiftPivot(sh, o, e[0] + (s.x - e[0]) * k, e[1] + (s.y - e[1]) * k); o.d.rig.auto = true;
  }
  return { root: o.id, upper: s.up, lower: n.id };
}

// ---------- escolher o sítio ----------
/** Que extremo está preso ao corpo? 1: só `a` toca noutra peça; -1: só `b`; 0: sem pista. */
function contact(ev: Evald, id: string, a: Pt, b: Pt): number {
  let n = 0; const has = (x: { x0: number; y0: number; x1: number; y1: number }, p: Pt) => p[0] > x.x0 && p[0] < x.x1 && p[1] > x.y0 && p[1] < x.y1;
  const own = (r: R) => { let q: R | undefined = r; while (q) { if (q.o.id === id) return true; q = q.o.parent ? ev.byId.get(q.o.parent) : undefined; } return false; };
  for (const r of ev.byId.values()) {
    if (!r.o.visible || r.kids.length || !BENDABLE.has(r.o.type) || own(r)) continue;
    const w = worldAABB(r); if (w) n += Number(has(w, a)) - Number(has(w, b));
  }
  return Math.sign(n);
}
/** Sítio para a dobra junto de um ponto do palco; sem ponto, no meio do membro. */
export function spotAt(sh: Shot, ev: Evald, id: string, at?: Pt | null): Spot | null {
  let r = ev.byId.get(id); if (r?.o.d.joint?.mode === 'skin') r = ev.byId.get(hostOf(sh, r.o).id);
  const o = r?.o; if (!r || !o || bendProblem(sh, o)) return null;
  if (splits(sh, o)) {
    const pd: PathData = r.p.shape ?? o.d.path; let seg = 0, t = 0.5;
    if (at) { const c = closestOnPath(transformPath(pd, r.m), at[0], at[1]); if (c.seg < 0) return null; seg = c.seg; t = c.t; }
    else { const L = lineLen(pd); let acc = 0; for (let i = 0; i + 1 < pd.n.length; i++) { const l = lineLen({ closed: false, n: [pd.n[i], pd.n[i + 1]] }); if (acc + l >= L / 2) { seg = i; t = clamp((L / 2 - acc) / (l || 1), 0.05, 0.95); break; } acc += l; } }
    return lineSpot(sh, ev, r, seg, t);
  }
  if (!at) return shapeSpot(ev, r, null);
  const p = ap(inv(r.m), at[0], at[1]), b = bentOf(r); return shapeSpot(ev, r, b ? ap(inv(chainOf(r.skin!, partAt(b, ...p))), ...p) : p);
}
/** Sítio num segmento já escolhido com a ferramenta Nós, ou num nó (t = 0). */
export function spotOnSegment(sh: Shot, ev: Evald, id: string, seg: number, t: number): Spot | null {
  const r = ev.byId.get(id), o = r?.o; if (!r || !o || o.type !== 'path' || bendProblem(sh, o)) return null;
  if (splits(sh, o)) return lineSpot(sh, ev, r, seg, t);
  return shapeSpot(ev, r, pointAt(r.p.shape ?? o.d.path, seg + t));
}
function lineSpot(sh: Shot, ev: Evald, r: R, seg: number, t: number): Spot | null {
  const o = r.o, pd: PathData = r.p.shape ?? o.d.path, h = cutLine(pd, seg, t); if (!h) return null;
  const la = lineLen(h[0]), lb = lineLen(h[1]); if (Math.min(la, lb) < Math.max(1, (la + lb) * 0.015)) return null;
  const [x, y] = pointAt(pd, seg + t), N = pd.n.length, near = kids(sh, o.id).filter((k) => k.d.joint?.mode === 'line');
  // Numa corrente já montada, o lado de baixo é o que se afasta da raiz.
  let end: 0 | 1; if (pinned(sh, o)) end = o.d.joint.end === 0 ? 0 : 1; else if (near.length) end = near.some((k) => k.d.joint.end !== 0) ? 1 : 0;
  else if (o.p.px || o.p.py) end = Math.hypot(pd.n[0].x - o.p.px, pd.n[0].y - o.p.py) <= Math.hypot(pd.n[N - 1].x - o.p.px, pd.n[N - 1].y - o.p.py) ? 1 : 0;
  else { const a = ap(r.m, pd.n[0].x, pd.n[0].y), b = ap(r.m, pd.n[N - 1].x, pd.n[N - 1].y); end = contact(ev, o.id, a, b) < 0 ? 0 : 1; } // sem pista, vale a ordem em que a linha foi desenhada
  return { id: o.id, mode: 'line', up: o.id, seg, t, end, x, y, a: 0, len: r.p.strokeWidth || 0 };
}
function shapeSpot(ev: Evald, r: R, at: Pt | null): Spot | null {
  const o = r.o, js = r.skin ?? [], path = restPaths(r)[0], poly = flatten({ ...path, closed: true }, 4) as Pt[]; let up = -1, [x, y] = at ?? [0, 0], sec: { x: number; y: number; a: number; len: number } | null;
  if (o.type === 'rect' || o.type === 'ellipse') {
    const w = o.type === 'rect' ? r.p.w / 2 : r.p.rx, h = o.type === 'rect' ? r.p.h / 2 : r.p.ry, wide = w > h * 1.12 || (h <= w * 1.12 && Math.abs(x / w) > Math.abs(y / h) * 1.2), L = wide ? w : h, T = wide ? h : w;
    // Num quase-círculo, dobrar exatamente ao meio quase não muda a silhueta: por omissão a dobra nasce um pouco abaixo.
    const v = clamp(at ? (wide ? x : y) : o.type === 'ellipse' && L < T * 1.2 ? L * 0.3 : 0, -L * 0.88, L * 0.88);
    sec = { x: wide ? v : 0, y: wide ? 0 : v, a: wide ? 0 : 90, len: 2 * T * (o.type === 'ellipse' ? Math.sqrt(1 - (v / L) ** 2) : 1) };
  } else {
    if (!at) { let n = 0; x = 0; y = 0; for (const [px, py] of poly) { x += px; y += py; n++; } x /= n; y /= n; }
    if (!hasInside(r)) { const c = closestOnPath(path, x, y), a = pointAt(path, c.seg + Math.max(0, c.t - 0.02)), b = pointAt(path, c.seg + Math.min(1, c.t + 0.02)); sec = { x: c.x, y: c.y, a: deg(Math.atan2(b[1] - a[1], b[0] - a[0])), len: r.p.strokeWidth || 0 }; }
    else sec = crossSection(poly, x, y);
  }
  if (!sec) return null;
  if (js.length) { const b = bendShape(restPaths(r), restBends(r), bendOpts(r)); if (b) up = partAt(b, sec.x, sec.y); }
  const c = Math.cos(rad(sec.a)), q = Math.sin(rad(sec.a)), along = (p: Pt) => (p[0] - sec!.x) * c + (p[1] - sec!.y) * q; let down: boolean;
  if (up >= 0) down = along([js[up].x, js[up].y]) <= 0;
  else if (o.p.px || o.p.py) down = along([o.p.px || 0, o.p.py || 0]) <= 0;
  else { let lo = 0, hi = 0; for (const p of poly) { lo = Math.min(lo, along(p)); hi = Math.max(hi, along(p)); } const e = (k: number): Pt => ap(r.m, sec!.x + c * k * 0.9, sec!.y + q * k * 0.9); const p = e(lo), g = e(hi), k = contact(ev, o.id, p, g) || bulk(r, sec);
    // Sem contacto com outra peça nem um corpo maior de um dos lados: o ombro é o extremo de cima, ou o da esquerda num membro deitado.
    down = k ? k > 0 : Math.abs(g[1] - p[1]) >= Math.abs(g[0] - p[0]) * 0.5 ? p[1] <= g[1] : p[0] <= g[0]; }
  return { id: o.id, mode: 'skin', up: up < 0 ? o.id : js[up].id, seg: 0, t: 0, end: 1, x: sec.x, y: sec.y, a: (((down ? sec.a : sec.a + 180) % 360) + 360) % 360, len: sec.len };
}
/** O corte separa um corpo de um membro (a ponta de uma estrela, o braço de uma silhueta)? Então quem mexe é o membro.
 *  1: o corpo está para trás do corte; -1: para a frente; 0: os dois lados são parecidos. */
function bulk(r: R, s: { x: number; y: number; a: number; len: number }): number {
  const b = hasInside(r) && bendShape(restPaths(r), [{ id: '', x: s.x, y: s.y, a: s.a, soft: 0, m: I, rot: 0, up: -1 }], bendOpts(r)); if (!b || !b.cuts[0]) return 0;
  // Um membro, mesmo curvo, tem área próxima de largura × comprimento; um corpo tem bem mais do que isso.
  const [back, front] = b.parts.map((p) => ({ area: Math.abs(polyArea(p)), far: Math.max(...p.map(([x, y]) => Math.hypot(x - s.x, y - s.y))) })), body = (u: typeof back, v: typeof back) => u.area > v.area * 1.3 && u.area > s.len * u.far * 1.6; return body(back, front) ? 1 : body(front, back) ? -1 : 0;
}
/** Troca o lado que vai mexer. */
export const flipSpot = (s: Spot): Spot => ({ ...s, end: s.end ? 0 : 1, a: (s.a + 180) % 360 });
/** O que mostrar no palco antes de criar: o ponto, o corte e o pedaço que vai dobrar. */
export function spotPreview(ev: Evald, s: Spot): { dot: Pt; cut: [Pt, Pt] | null; low: Pt[]; filled: boolean } | null {
  const r = ev.byId.get(s.id); if (!r) return null;
  if (s.mode === 'line') { const h = cutLine(r.p.shape ?? r.o.d.path, s.seg, s.t); return h && { dot: ap(r.m, s.x, s.y), cut: null, low: flatten(h[s.end], 4).map(([x, y]) => ap(r.m, x, y)), filled: false }; }
  const js = r.skin ?? [], up = js.findIndex((j) => j.id === s.up), b = bendShape(restPaths(r), [...js, { id: '', x: s.x, y: s.y, a: s.a, soft: 0.4, m: I, rot: 0, up }], bendOpts(r)), cut = b?.cuts[js.length]; if (!b || !cut) return null;
  const m = mul(r.m, chainOf(js, up));
  return { dot: ap(m, s.x, s.y), cut: hasInside(r) ? [ap(m, ...cut.a), ap(m, ...cut.b)] : null, low: b.parts[js.length + 1].map(([x, y]) => ap(r.m, x, y)), filled: b.filled };
}

export function createJoint(sh: Shot, ev: Evald, s: Spot): { root: string; upper: string; lower: string } | null { return s.mode === 'line' ? splitLine(sh, ev, s) : addPart(sh, ev, s); }

// ---------- desfazer a dobra, ajustar, inverter ----------
/** Endireita e retira uma dobra. Uma linha volta a ser uma só; uma forma volta a ser a original. Devolve a peça que ficou. */
export function removeJoint(sh: Shot, id: string): string | null {
  const o = objOf(sh, id); if (!o || !isBend(sh, o)) return null;
  const up = objOf(sh, o.parent!)!, j = o.d.joint as Joint, end = j.end === 0 ? 0 : 1; let dx = 0, dy = 0;
  if (j.mode === 'line') {
    const a: PathData = up.d.path, b: PathData = o.d.path, A = end ? a.n[a.n.length - 1] : a.n[0], B = end ? b.n[0] : b.n[b.n.length - 1]; dx = A.x - B.x; dy = A.y - B.y;
    const tu = sh.tracks[up.id]?.shape, tl = sh.tracks[id]?.shape;
    if (tu || tl) { const fs = [...new Set([...(tu?.k ?? []), ...(tl?.k ?? [])].map((k) => k.f))].sort((p, q) => p - q); const k = fs.map((f) => ({ f, v: weldRaw((tu && evalTrack(tu, f)) ?? a, (tl && evalTrack(tl, f)) ?? b, end), i: (tu?.k.find((q) => q.f === f) ?? tl?.k.find((q) => q.f === f))?.i ?? ('linear' as InterpT) })); (sh.tracks[up.id] ??= {}).shape = { ...(tu ?? {}), k }; }
    up.d.path = tu || tl ? weldRaw(a, b, end) : weld(a, b, end); up.d.stroke = joinStroke(up.d.stroke ?? {}, o.d.stroke ?? {}, end);
  }
  for (const k of kids(sh, id)) { k.parent = up.id; if (!isBend(sh, k)) slide(sh, k, dx, dy); }
  sh.objects.splice(sh.objects.findIndex((x) => x.id === id), 1); delete sh.tracks[id];
  tidy(sh, up); return up.id;
}
const weldRaw = (a: PathData, b: PathData, end: 0 | 1): PathData => { // com chaves de forma, todas as poses têm de manter o mesmo número de nós
  const A = end ? a.n[a.n.length - 1] : a.n[0], B = end ? b.n[0] : b.n[b.n.length - 1], l = b.n.map((q) => ({ ...q, x: q.x + A.x - B.x, y: q.y + A.y - B.y })), u = a.n.map((q) => ({ ...q })), [f, s] = end ? [u, l] : [l, u];
  return { closed: false, n: [...f.slice(0, -1), { ...f[f.length - 1], ox: s[0].ox, oy: s[0].oy }, ...s.slice(1)] };
};
/** Sem dobras, a camada volta ao nome e ao pivô que tinha (se ninguém os mudou entretanto). */
function tidy(sh: Shot, o: Obj) {
  const g = o.d.rig; if (!g || isBend(sh, o) || hasBends(sh, o)) return;
  if (NAME.test(o.name) && g.was) o.name = g.was;
  if (g.auto && !turned(sh, o) && !isPin(sh, o)) shiftPivot(sh, o, g.px || 0, g.py || 0);
  delete o.d.rig;
}
export const removeAllJoints = (sh: Shot, id: string) => { const root = limbRoot(sh, id); if (!root) return null; for (const o of limbParts(sh, root).slice(1).reverse()) removeJoint(sh, o.id); return root.id; };

/** Muda o lugar da articulação sem mudar o desenho em repouso. Devolve false se o novo lugar não servir. */
export function moveJoint(sh: Shot, ev: Evald, id: string, wx: number, wy: number): boolean {
  const o = objOf(sh, id); if (!o || !linked(sh, o)) return false;
  if (o.d.joint.mode === 'pin') { const r = ev.byId.get(id); if (!r) return false; shiftPivot(sh, o, ...ap(inv(r.m), wx, wy), r.p); return true; }
  if (o.d.joint.mode === 'line') {
    const up = objOf(sh, o.parent!)!, r = ev.byId.get(up.id)!, end = o.d.joint.end === 0 ? 0 : 1; if (sh.tracks[id]?.shape || sh.tracks[up.id]?.shape) return false;
    const whole = weld(up.d.path, o.d.path, end), c = closestOnPath(whole, ...ap(inv(r.m), wx, wy)), h = cutLine(whole, c.seg, c.t); if (!h) return false;
    const a = lineLen(h[0]), b = lineLen(h[1]); if (Math.min(a, b) < (a + b) * 0.03) return false;
    const st = shareStroke(joinStroke(up.d.stroke ?? {}, o.d.stroke ?? {}, end), h[0], h[1]);
    up.d.path = h[end ? 0 : 1]; o.d.path = h[end]; up.d.stroke = st[end ? 0 : 1]; o.d.stroke = st[end]; return true;
  }
  const r = ev.byId.get(hostOf(sh, o).id)!, js = r.skin ?? [], k = js.findIndex((j) => j.id === id); if (k < 0) return false;
  let [x, y] = ap(inv(mul(r.m, chainOf(js, js[k].up))), wx, wy);
  const c = Math.cos(rad(js[k].a)), q = Math.sin(rad(js[k].a)), ahead = (p: { x: number; y: number }) => (p.x - x) * c + (p.y - y) * q;
  if ((js[k].up >= 0 && ahead(js[js[k].up]) > -1) || js.some((j) => j.up === k && ahead(j) < 1)) return false; // não passa por cima da articulação vizinha
  const cut = bendShape(restPaths(r), restBends(r).map((j, i) => (i === k ? { ...j, x, y } : j)), bendOpts(r))?.cuts[k]; if (!cut) return false;
  const mx = (cut.a[0] + cut.b[0]) / 2, my = (cut.a[1] + cut.b[1]) / 2; if (hasInside(r) && Math.hypot(mx - x, my - y) < cut.len * 0.16) { x = mx; y = my; } // íman para o meio do membro
  slide(sh, o, x - (o.p.px || 0), y - (o.p.py || 0)); o.p.px = x; o.p.py = y; return true;
}
/** Muda o ponto em torno do qual a peça inteira gira (o ombro). */
export function moveAnchor(sh: Shot, ev: Evald, id: string, wx: number, wy: number) { const o = objOf(sh, id), r = ev.byId.get(id); if (!o || !r) return; shiftPivot(sh, o, ...ap(inv(r.m), wx, wy), r.p); if (o.d.rig) delete o.d.rig.auto; }

/** Inverte a corrente: a ponta passa a ser o ombro. Só antes de animar e sem ramificações. */
export function reverseRig(sh: Shot, ev: Evald, id: string): string {
  const root = limbRoot(sh, id); if (!root || !hasBends(sh, root)) return 'Selecione uma peça com dobra.';
  if (isPin(sh, root)) return 'Separe esta peça da base antes de inverter.';
  const ps = limbParts(sh, root), n = ps.length - 1;
  if (ps.some((o) => kids(sh, o.id).filter((k) => isBend(sh, k)).length > 1)) return 'Esta forma tem mais de um membro. Escolha o lado antes de criar cada dobra.';
  if (ps.some((o) => ['x', 'y', ...TURNED].some((k) => sh.tracks[o.id]?.[k]))) return 'Inverta antes de animar: as chaves atuais dependem desta ordem.';
  const L = ps.map((o) => (pinned(sh, o) ? ev.byId.get(o.id)!.lm : localMat(o.p))), total = L.reduce((m, l) => mul(m, l), I), dc = decompose(total);
  if (localMat(dc).some((v, i) => Math.abs(v - total[i]) > 1e-3)) return 'A escala desta peça não permite inverter sem deformar.';
  const names = ps.map((o) => o.name), auto = names.every((v) => NAME.test(v));
  if (ps[1].d.joint.mode === 'line') {
    const tail = ps[n], turns = ps.map((o) => ({ rotation: o.p.rotation, scaleX: o.p.scaleX, scaleY: o.p.scaleY, skewX: o.p.skewX })), ends = ps.map((o) => (o.d.joint?.end === 0 ? 0 : 1));
    if (turns.slice(1).some((t) => Math.abs(t.scaleX - 1) + Math.abs(t.scaleY - 1) + Math.abs(t.skewX) > 1e-6)) return 'A escala desta peça não permite inverter sem deformar.';
    for (const k of ['opacity', 'blur', 'shadow', 'shadowX', 'shadowY', 'shadowBlur', 'glow', 'distort']) { const v = root.p[k]; root.p[k] = tail.p[k] ?? v; tail.p[k] = v; }
    [root.blend, tail.blend] = [tail.blend, root.blend]; tail.d.rig = { ...root.d.rig, auto: true, px: 0, py: 0 }; delete root.d.rig; delete tail.d.joint;
    const parent = root.parent, at = sh.objects.findIndex((o) => o.id === root.id);
    for (let i = n - 1; i >= 0; i--) { ps[i].parent = ps[i + 1].id; ps[i].d.joint = { mode: 'line', set: tail.d.rig.set, end: ends[i + 1] ? 0 : 1 }; Object.assign(ps[i].p, { rotation: -turns[i + 1].rotation, scaleX: 1, scaleY: 1, skewX: 0 }); }
    tail.parent = parent; Object.assign(tail.p, dc, { px: 0, py: 0 });
    sh.objects.splice(at, 0, ...sh.objects.splice(sh.objects.findIndex((o) => o.id === tail.id), 1));
    const p = tail.d.path.n, e = ends[n] ? p[p.length - 1] : p[0]; shiftPivot(sh, tail, e.x, e.y);
    if (auto) [...ps].reverse().forEach((o, i) => { o.name = names[i]; });
    return '';
  }
  // Forma: os cortes ficam onde estão; muda só de que lado cada um puxa.
  const bones = ps.slice(1), js = bones.map((o) => ({ px: o.p.px, py: o.p.py, a: o.d.joint.a, soft: o.d.joint.soft, rot: o.p.rotation, name: o.name }));
  if (bones.some((o) => Math.abs(o.p.scaleX - 1) + Math.abs(o.p.scaleY - 1) + Math.abs(o.p.skewX) + Math.hypot(o.p.x - o.p.px, o.p.y - o.p.py) > 1e-3)) return 'A escala desta peça não permite inverter sem deformar.';
  const extra = ps.map((o) => kids(sh, o.id).filter((k) => !isBend(sh, k)));
  bones.forEach((o, i) => { const j = js[n - 1 - i]; Object.assign(o.p, { x: j.px, y: j.py, px: j.px, py: j.py, rotation: -j.rot }); o.d.joint = { ...o.d.joint, a: j.a + 180, soft: j.soft }; });
  extra.forEach((l, i) => l.forEach((k) => { k.parent = ps[n - i].id; }));
  Object.assign(root.p, dc, { px: 0, py: 0 }); const r = ev.byId.get(root.id)!, tip = bentOf(r)?.tips[n] ?? [0, 0], j = js[n - 1], d = Math.hypot(tip[0] - j.px, tip[1] - j.py), k = Math.min(0.25, (bentOf(r)?.cuts[n - 1]?.len ?? 0) / 2 / (d || 1));
  shiftPivot(sh, root, tip[0] + (j.px - tip[0]) * k, tip[1] + (j.py - tip[1]) * k); return '';
}

// ---------- posar ----------
/** Ponta livre de uma peça no palco: a articulação seguinte ou o fim do desenho. */
export function tipOf(sh: Shot, ev: Evald, o: Obj): Pt | null {
  const r = ev.byId.get(o.id); if (!r) return null; const next = r.kids.find((k) => isBend(sh, k.o)); if (next) return ap(next.m, next.p.px || 0, next.p.py || 0);
  if (o.type === 'path' && o.d.joint?.mode === 'line') { const n = (r.p.shape ?? o.d.path).n, q = o.d.joint.end === 0 ? n[0] : n[n.length - 1]; return ap(r.m, q.x, q.y); }
  const h = ev.byId.get(hostOf(sh, o).id), b = h && bentOf(h), k = h?.skin?.findIndex((j) => j.id === o.id) ?? -1; if (!h || !b || k < 0) return endOf(sh, ev, o);
  return ap(mul(h.m, chainOf(h.skin!, k)), ...b.tips[k + 1]);
}
/** Peça rígida: o extremo do desenho visto da junta, em frente e não pelo canto. */
function endOf(sh: Shot, ev: Evald, o: Obj): Pt | null {
  const ps = patchesOf(sh, ev, o.id), P = pivotOf(ev.byId.get(o.id)!); if (!ps.length) return null; const a = axisOf(ps), d = Math.hypot(a.c[0] - P[0], a.c[1] - P[1]);
  let u: Pt = d > a.wide * 0.12 ? [(a.c[0] - P[0]) / d, (a.c[1] - P[1]) / d] : a.u[1] < 0 ? a.u : [-a.u[0], -a.u[1]]; if (a.len > a.wide * 1.6 && d > a.wide * 0.12) { const s = u[0] * a.u[0] + u[1] * a.u[1]; u = [a.u[0] * Math.sign(s || 1), a.u[1] * Math.sign(s || 1)]; }
  const far = Math.max(...ps.flatMap((p) => p.poly.map(([x, y]) => (x - P[0]) * u[0] + (y - P[1]) * u[1])), 1); return [P[0] + u[0] * far * 0.94, P[1] + u[1] * far * 0.94];
}
export const pivotOf = (r: R): Pt => ap(r.m, r.p.px || 0, r.p.py || 0);
const wrap = (a: number) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
/** Puxar a ponta: dobra a peça e a anterior para que a ponta chegue ao dedo, sem mudar o comprimento. */
export function pullTip(sh: Shot, ev: Evald, id: string, from: Pt, to: Pt, side = 0): { id: string; rotation: number }[] | null {
  const S = ev.byId.get(id); if (!S || !S.o.parent || !linked(sh, S.o)) return null; const seg = (r?: R) => !!r && linked(sh, r.o) && r.kids.filter((k) => linked(sh, k.o)).length < 2;
  // Uma peça rígida no fim de um membro (a mão, o sapato) puxa as duas partes de cima e mantém a sua inclinação.
  const over = ev.byId.get(S.o.parent), end = isPin(sh, S.o) && !S.kids.some((k) => linked(sh, k.o)) && !!over && seg(over) && (isBend(sh, over.o) || seg(ev.byId.get(over.o.parent!)));
  const L = end ? over! : S, U = L.o.parent ? ev.byId.get(L.o.parent) : undefined; if (!U || (isPin(sh, L.o) && !seg(U))) return null;
  if (end) { const w = pivotOf(S); to = [to[0] - from[0] + w[0], to[1] - from[1] + w[1]]; from = w; }
  const A = pivotOf(U), B = pivotOf(L), a = Math.hypot(B[0] - A[0], B[1] - A[1]), b = Math.hypot(from[0] - B[0], from[1] - B[1]); if (a < 1e-3 || b < 1e-3) return null;
  const ang = (p: Pt, q: Pt) => Math.atan2(q[1] - p[1], q[0] - p[0]), turn = (B[0] - A[0]) * (from[1] - B[1]) - (B[1] - A[1]) * (from[0] - B[0]), s = side || (turn < 0 ? -1 : 1);
  const d = clamp(Math.hypot(to[0] - A[0], to[1] - A[1]), Math.abs(a - b) + 0.5, a + b - 0.02), base = ang(A, to), k = Math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1));
  const B2: Pt = [A[0] + a * Math.cos(base - s * k), A[1] + a * Math.sin(base - s * k)], T: Pt = [A[0] + d * Math.cos(base), A[1] + d * Math.sin(base)], du = wrap(ang(A, B2) - ang(A, B)), dl = wrap(ang(B2, T) - ang(B, from));
  const det = (m: Mat) => (m[0] * m[3] - m[1] * m[2] < 0 ? -1 : 1), pm = U.o.parent ? ev.byId.get(U.o.parent)?.m ?? I : I;
  return [{ id: U.o.id, rotation: U.p.rotation + deg(du) * det(pm) }, { id: L.o.id, rotation: L.p.rotation + deg(wrap(dl - du)) * det(U.m) }, ...(end ? [{ id: S.o.id, rotation: S.p.rotation - deg(dl) * det(L.m) }] : [])];
}
/** Uma chave por peça no quadro: guarda a pose inteira de uma vez. */
export function keyRig(sh: Shot, ev: Evald, id: string, f: number, i?: InterpT) {
  const root = rigRoot(sh, id); if (!root) return 0; let n = 0;
  for (const o of rigParts(sh, root)) {
    const r = ev.byId.get(o.id); if (!r) continue; const p = (r as any).raw ?? r.p, tr = sh.tracks[o.id];
    for (const k of o === root ? ['x', 'y', 'rotation'] : ['rotation']) { if (k !== 'rotation' && o.parent && !tr?.[k]) continue; setKey(((sh.tracks[o.id] ??= {})[k] ??= { k: [] }), f, p[k], i); n++; }
  }
  return n;
}
/** Endireita as dobras do membro; uma peça unida volta ao ângulo em que foi desenhada. */
export const straighten = (sh: Shot, id: string, f: number, auto: boolean, noAnim = false) => { const o = objOf(sh, id), root = limbRoot(sh, id); if (o && isPin(sh, o)) setProp(sh, id, 'rotation', o.d.joint.r0 ?? 0, f, auto, 'easeInOut', noAnim); if (root) for (const q of limbParts(sh, root).slice(1)) setProp(sh, q.id, 'rotation', 0, f, auto, 'easeInOut', noAnim); };

/** Ao abrir um ficheiro: uma dobra sem peça de cima vira camada comum, com aviso. */
export function repairJoints(sh: Shot): string[] {
  const out: string[] = [];
  for (const o of sh.objects) {
    const j = o.d.joint; if (!j) continue;
    if (!linked(sh, o)) { out.push(j.mode === 'pin' ? `«${o.name}» (${sh.name}): união sem peça de base — a peça foi mantida, solta.` : `«${o.name}» (${sh.name}): dobra sem peça de cima — a camada foi mantida, solta.`); delete o.d.joint; if (o.d.back === 'all') delete o.d.back; continue; }
    if (j.mode === 'skin') { for (const k of ['px', 'py']) if (!Number.isFinite(o.p[k])) o.p[k] = 0; if (!Number.isFinite(j.a)) j.a = 90; if (!Number.isFinite(j.soft)) j.soft = 0.4; }
  }
  return out;
}
