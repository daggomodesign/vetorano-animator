// Modo Marionete: uma corda fina liga o nome de cada parte ao desenho. O nome é a pega: escolhe a parte e, arrastado,
// puxa a corda. Serve para mexer em peças pequenas, tapadas ou apertadas sem lhes tocar.
//
// Tudo aqui é auxílio de edição, em píxeis de ecrã, por cima do palco. Nada entra no SVG da cena, por isso não aparece
// na reprodução, na vista da câmara, nas miniaturas nem nas exportações.
import type { Evald, Obj, Shot } from '../core/types';
import { hasJoints, linked, pivotOf, rigParts, tipOf } from '../core/joints';
import { axisOf, covers, patchOf, patchesOf, unionOf, type Patch, type Pt } from '../core/shapes';
import { corners, worldAABB, type Box } from '../engine/bounds';
import { paintOrder } from '../engine/order';
import { clamp } from '../core/util';
import { useEffect, useRef, useState } from 'react';
import { useApp, type Settings } from '../core/store';
import { offAt } from '../engine/scene';
import { Dots, GRIPS } from './PuppetBar';
import { t } from '../i18n';
import { Ic } from './Icons';

type Kind = 'root' | 'part' | 'group' | 'piece';
export interface PupItem {
  id: string; name: string; kind: Kind; sel: boolean; /** grupo com partes para mostrar */ kids: boolean; open: boolean; /** gira na junta; as outras movem-se */ held: boolean; /** vizinha da parte escolhida: a base em que ela gira ou uma parte presa a ela */ kin: boolean;
  /** pontos do desenho onde a corda pode prender, do melhor para o pior; só os que estão à vista */ spots: Pt[]; /** tapada por outras peças */ hidden: boolean; box: Box;
}

let OFF: Set<string> = new Set(); // ângulos do Creator Lab que não estão à vista neste quadro
const alive = (o: Obj) => o.visible && !o.locked && !OFF.has(o.id);
const oldBone = (o: Obj) => o.type === 'bone' && !o.d.joint;

interface Want { focus: string | null; sel: string[]; open: string[]; /** Rigging: só as figuras, sem o cenário */ rig?: boolean }
/** Uma parte sem geometria nenhuma: chega para a régua, e não custa nada durante um gesto. */
export interface PupPart { id: string; name: string; kind: Kind; sel: boolean; kids: boolean; open: boolean; kin: boolean }
/** Partes com nome neste momento: figuras com todas as articulações, grupos fechados e formas soltas. */
function listParts(sh: Shot, o: Want) {
  { const a = useApp.getState(); OFF = offAt(sh, a.frame, a.project?.fps ?? 24); }
  const by = new Map<string | null, Obj[]>(); for (const x of sh.objects) { const l = by.get(x.parent); if (l) l.push(x); else by.set(x.parent, [x]); }
  const list: { o: Obj; kind: Kind; kids: boolean; open: boolean }[] = [], sel = new Set(o.sel), holds = (x: Obj): boolean => (by.get(x.id) ?? []).some((k) => sel.has(k.id) || holds(k));
  const put = (x: Obj, kind: Kind, kids = false, open = false) => list.push({ o: x, kind, kids, open });
  const bones = (x: Obj) => { for (const k of by.get(x.id) ?? []) if (alive(k)) { if (oldBone(k)) { put(k, 'part'); bones(k); } else if (k.type === 'ctrl') visit(k, false); } };
  const memo = new Map<string, boolean>(), figure = (x: Obj): boolean => { let v = memo.get(x.id); if (v === undefined) { v = !!x.d.character || oldBone(x) || hasJoints(sh, x) || (by.get(x.id) ?? []).some(figure); memo.set(x.id, v); } return v; };
  /** No Rigging interessam as figuras; o cenário só ganha corda se estiver escolhido, ou se não houver nenhuma figura. */
  const wanted = (l: Obj[]) => { const live = l.filter(alive), f = o.rig ? live.filter(figure) : []; return f.length ? live.filter((x) => f.includes(x) || sel.has(x.id) || holds(x)) : live; };
  const visit = (x: Obj, auto: boolean) => {
    if (!alive(x)) return; if (x.type === 'ctrl') { if (sh.ik.some((c) => c.on && c.target === x.id)) put(x, 'piece'); return; }
    if (hasJoints(sh, x)) { put(x, 'root'); const dead = new Set<string>(); for (const q of rigParts(sh, x).slice(1)) { if (!alive(q) || dead.has(q.parent!)) dead.add(q.id); else put(q, 'part'); } return; }
    if (x.d.lab) { for (const k of by.get(x.id) ?? []) if (alive(k) && hasJoints(sh, k)) visit(k, false); return; } // Creator Lab: as partes estão dentro do ângulo à vista
    if (oldBone(x) || x.d.character) { put(x, 'root'); bones(x); return; }
    if (x.type === 'group') { const inside = wanted(by.get(x.id) ?? []), open = auto || o.open.includes(x.id) || holds(x) || (!!o.rig && figure(x)); put(x, 'group', inside.length > 0, open); if (open) inside.forEach((k) => visit(k, false)); return; }
    put(x, 'piece'); for (const k of by.get(x.id) ?? []) visit(k, false);
  };
  const level = wanted(by.get(o.focus) ?? []); level.forEach((x) => visit(x, level.length === 1));
  const total = new Map<string, number>(), kin = new Set<string>(); for (const { o: x } of list) { total.set(x.name, (total.get(x.name) ?? 0) + 1); if (sel.has(x.id) && x.parent) kin.add(x.parent); if (x.parent && sel.has(x.parent)) kin.add(x.id); }
  return { list, sel, total, kin };
}
export function puppetParts(sh: Shot, o: Want): PupPart[] {
  const { list, sel, total, kin } = listParts(sh, o), seen = new Map<string, number>();
  return list.map(({ o: x, kind, kids, open }) => { const n = (seen.get(x.name) ?? 0) + 1; seen.set(x.name, n); return { id: x.id, name: (total.get(x.name) ?? 0) > 1 ? `${x.name} ${n}` : x.name, kind, sel: sel.has(x.id), kids, open, kin: kin.has(x.id) }; });
}
/** Onde a corda prende numa só parte, no palco. */
export function spotOf(sh: Shot, ev: Evald, id: string, adjust = false): Pt | null {
  const r = ev.byId.get(id); if (!r) return null; const a = pivotOf(r), held = linked(sh, r.o) || (oldBone(r.o) && !!r.o.parent); if (r.o.type === 'ctrl' || (adjust && held)) return a;
  const b = held ? tipOf(sh, ev, r.o) : null; if (b) return [a[0] + (b[0] - a[0]) * 0.55, a[1] + (b[1] - a[1]) * 0.55];
  const box = unionOf(patchesOf(sh, ev, id)) ?? worldAABB(r); return box ? [(box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2] : a;
}
/** Cards soltos: além do nome, onde cada parte está e se há desenho por cima dela. */
export function puppetItems(sh: Shot, ev: Evald, o: Want & { adjust: boolean }): PupItem[] {
  const { list, sel, total, kin } = listParts(sh, o);

  // Quem tapa quem: a corda aponta para um sítio que se veja.
  const order = paintOrder(ev.roots, ev.byId), rank = new Map(order.map((r, i) => [r.o.id, i])), cover: { p: Patch; i: number }[] = [];
  order.forEach((r, i) => { if (!r.o.visible || r.p.opacity <= 0) return; const n = r.skin && r.def ? r.skin.length : 0; for (let k = 0; k <= n; k++) { const p = patchOf(r, k); if (p) cover.push({ p, i }); } });
  const inside = (id: string): Patch[] => { const r = ev.byId.get(id); if (!r || !r.o.visible) return []; return [...patchesOf(sh, ev, id), ...r.kids.flatMap((k) => (linked(sh, k.o) ? inside(k.o.id) : []))]; };
  const seen = new Map<string, number>();
  const out: PupItem[] = [];
  for (const { o: x, kind, kids, open } of list) {
    const r = ev.byId.get(x.id); if (!r) continue;
    if (x.type === 'ctrl') { const [cx, cy] = pivotOf(r); out.push({ id: x.id, name: x.name, kind, sel: sel.has(x.id), kids, open, held: false, kin: kin.has(x.id), spots: [[cx, cy]], hidden: false, box: { x0: cx - 9, y0: cy - 9, x1: cx + 9, y1: cy + 9 } }); continue; }
    const own = patchesOf(sh, ev, x.id), all = kind === 'root' && !own.length ? inside(x.id) : own, box = unionOf(all); if (!all.length || !box) continue;
    const n = (seen.get(x.name) ?? 0) + 1; seen.set(x.name, n); const mine = new Set(all.map((p) => p.id)), held = linked(sh, x) || (oldBone(x) && !!x.parent), cand: Pt[] = [];
    if (o.adjust && held) cand.push(pivotOf(r));
    else if (kind === 'root' && !own.length) cand.push([(box.x0 + box.x1) / 2, box.y0]);
    else {
      const a = pivotOf(r), b = held ? tipOf(sh, ev, x) : null; if (b) for (const k of [0.62, 0.45, 0.8, 0.3, 0.92]) cand.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]);
      const main = all.reduce((p, q) => ((q.box.x1 - q.box.x0) * (q.box.y1 - q.box.y0) > (p.box.x1 - p.box.x0) * (p.box.y1 - p.box.y0) ? q : p));
      if (main.open) { const l = main.poly; for (const k of [0.5, 0.3, 0.7, 0.12, 0.88]) cand.push(l[Math.round((l.length - 1) * k)]); }
      else { const { c, u, len, wide } = axisOf([main]); for (const [s, w] of [[0, 0], [0.2, 0], [-0.2, 0], [0.38, 0], [-0.38, 0], [0, 0.32], [0, -0.32], [0.3, 0.3], [-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3]]) cand.push([c[0] + u[0] * len * s - u[1] * wide * w, c[1] + u[1] * len * s + u[0] * wide * w]); }
    }
    const loose = o.adjust || (kind === 'root' && !own.length), on = loose ? cand : cand.filter(([px, py]) => all.some((p) => covers(p, px, py, 0.5))), pool = on.length ? on : cand;
    const free = loose ? pool : pool.filter(([px, py]) => { const top = Math.max(...all.filter((p) => covers(p, px, py, 0.5)).map((p) => rank.get(p.id) ?? -1), -1); return !cover.some((q) => q.i > top && !mine.has(q.p.id) && covers(q.p, px, py)); });
    out.push({ id: x.id, name: (total.get(x.name) ?? 0) > 1 ? `${x.name} ${n}` : x.name, kind, sel: sel.has(x.id), kids, open, held, kin: kin.has(x.id), spots: free.length ? free : pool.slice(0, 1), hidden: !free.length, box });
  }
  return out;
}

// ---------- disposição dos nomes ----------
type Side = 't' | 'b' | 'l' | 'r';
export interface PupTag extends PupItem { side: Side; x: number; y: number; w: number; h: number; /** onde a corda sai do nome */ sx: number; sy: number; /** onde prende no desenho */ ax: number; ay: number; over: boolean; /** o utilizador pôs este card aqui */ put?: boolean }
let ruler: CanvasRenderingContext2D | null | undefined; const widths = new Map<string, number>();
function textWidth(s: string) {
  let w = widths.get(s); if (w !== undefined) return w;
  if (ruler === undefined) { ruler = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d'); if (ruler) ruler.font = '600 12.5px "DM Sans", system-ui, sans-serif'; }
  w = ruler?.measureText(s).width || s.length * 6.9; widths.set(s, w); return w;
}
/** Afasta o que se sobrepõe com o menor desvio possível, sem sair de [lo, hi]. */
function spread(ideal: number[], size: number[], lo: number, hi: number, gap: number): number[] {
  const n = ideal.length, p = ideal.map((v, i) => clamp(v, lo, Math.max(lo, hi - size[i])));
  for (let it = 0; it < 60; it++) { let moved = false; for (let i = 1; i < n; i++) { const d = p[i - 1] + size[i - 1] + gap - p[i]; if (d > 0.3) { p[i - 1] -= d / 2; p[i] += d / 2; moved = true; } } if (n) { p[0] = Math.max(lo, p[0]); p[n - 1] = Math.min(hi - size[n - 1], p[n - 1]); } if (!moved) break; }
  for (let i = 1; i < n; i++) p[i] = Math.max(p[i], p[i - 1] + size[i - 1] + gap); let end = hi; for (let i = n - 1; i >= 0; i--) { p[i] = Math.min(p[i], end - size[i]); end = p[i] - gap; }
  return p;
}
export type PupView = 'near' | 'all' | 'sel';
export type PupCords = 'sel' | 'all';
export interface Lay { /** que partes ganham card */ view?: PupView; /** onde se está a trabalhar, em píxeis do palco (último toque); a parte escolhida tem prioridade */ at?: Pt | null; /** quantos cards no modo «próximos» */ cap?: number; /** largura ocupada pelos botões do canto de cima */ cornerW?: number; touch: boolean; /** altura ocupada em baixo pelas barras flutuantes */ bottom: number; /** canto de cima ocupado por botões */ corner: number; /** controlos da parte escolhida */ grips: (i: PupItem) => string[] }
/** Põe os nomes à volta do desenho, nunca por cima dele enquanto houver espaço livre. Alvos de toque sem sobreposição. */
export function layTags(items: PupItem[], screen: (p: Pt) => Pt, size: { w: number; h: number }, o: Lay): { tags: PupTag[]; more: number } {
  const r = arrange(items, screen, size, o); return r.more ? { ...arrange(items, screen, size, { ...o, bottom: o.bottom + 32 }) } : r; // o aviso «+N» tem uma linha só para ele
}
function arrange(items: PupItem[], screen: (p: Pt) => Pt, size: { w: number; h: number }, o: Lay): { tags: PupTag[]; more: number } {
  const H = o.touch ? 32 : 24, PITCH = o.touch ? 40 : 28, GRIP = o.touch ? 40 : 28, pad = 6, W = size.w, base = size.h - o.bottom, inView = ([x, y]: Pt, m = 10) => x >= m && x <= W - m && y >= m && y <= size.h - m;
  const near = items.flatMap((i) => { const q = i.spots.map(screen), at = q.find((p) => inView(p)) ?? (i.sel ? ([clamp(q[0][0], 14, W - 14), clamp(q[0][1], 14, base - 14)] as Pt) : null); if (!at) return []; const c = corners(i.box).map(([x, y]) => screen([x, y])); return [{ i, ax: at[0], ay: at[1], x0: Math.min(...c.map((p) => p[0])), x1: Math.max(...c.map((p) => p[0])), y0: Math.min(...c.map((p) => p[1])), y1: Math.max(...c.map((p) => p[1])) }]; });
  if (!near.length) return { tags: [], more: items.length };
  const B = { x0: clamp(Math.min(...near.map((n) => n.x0)), 0, W), x1: clamp(Math.max(...near.map((n) => n.x1)), 0, W), y0: clamp(Math.min(...near.map((n) => n.y0)), 0, base), y1: clamp(Math.max(...near.map((n) => n.y1)), 0, base) };
  const max = o.touch ? 128 : 152, widthOf = (i: PupItem) => (o.touch ? 26 : 18) + Math.ceil(Math.min(max, textWidth(i.name) + 22 + (i.kids ? 14 : 0) + (i.kind === 'root' ? 18 : 0))) + (i.sel ? o.grips(i).length * GRIP + 6 : 0), picked = near.filter((n) => n.i.sel);
  // Quais ganham card. O desenho inteiro continua a contar para a moldura (B): os cards nunca vão para cima de partes sem card.
  // «Próximos»: a parte escolhida, as vizinhas dela na figura e depois as que estão mais perto de onde se trabalha.
  const view = o.view ?? 'all', at: Pt = picked.length ? [picked.reduce((s, n) => s + n.ax, 0) / picked.length, picked.reduce((s, n) => s + n.ay, 0) / picked.length] : o.at && inView(o.at, 0) ? o.at : [W / 2, base / 2];
  const rank = (n: (typeof near)[0]) => (n.i.sel ? 0 : n.i.kin ? 1 : 2), away = (n: (typeof near)[0]) => Math.hypot(n.ax - at[0], n.ay - at[1]);
  const tight = B.x0 < 82 && W - B.x1 < 82 && B.y0 < PITCH + 20 && base - B.y1 < PITCH + 20;
  const shown = view === 'sel' ? picked : tight && view === 'near' ? (picked.length ? picked : [...near].sort((a, b) => away(a) - away(b)).slice(0, 2)) : view === 'near' ? [...near].sort((a, b) => rank(a) - rank(b) || away(a) - away(b)).slice(0, Math.max(o.cap ?? 6, picked.length)) : near;
  if (!shown.length) return { tags: [], more: items.length };
  const cells = shown.map((n) => ({ ...n, w: widthOf(n.i), h: n.i.sel ? Math.max(H, GRIP) : H }));
  const span = W - pad * 2, count = Math.floor((base - pad * 2) / PITCH), rowsT = clamp(Math.floor((B.y0 - pad - 14) / PITCH), 0, 5), rowsB = clamp(Math.floor((base - pad - B.y1 - 14) / PITCH), 0, 5);
  const room = { t: rowsT * span, b: rowsB * span, l: B.x0 - pad - 14 >= 82 ? count : 0, r: W - pad - B.x1 - 14 >= 82 ? count : 0 }, mean = cells.reduce((s, c) => s + c.w, 0) / cells.length + 6;
  // Desenho a encher o ecrã: sobram as margens laterais, com nomes translúcidos por cima.
  const fits = Math.floor(room.t / mean) + Math.floor(room.b / mean) + room.l + room.r, over = { l: false, r: false }; if (fits < Math.min(cells.length, count * 2)) { if (!room.l) { room.l = count; over.l = true; } if (!room.r) { room.r = count; over.r = true; } }
  const cost = (c: (typeof cells)[0]): Record<Side, number> => ({ t: (c.ay - B.y0) * 0.8, b: (B.y1 - c.ay) * 1.15 + 8, l: (over.l ? 1.4 * c.ax + 50 : c.ax - B.x0), r: over.r ? 1.4 * (W - c.ax) + 50 : B.x1 - c.ax });
  const side: Record<Side, typeof cells> = { t: [], b: [], l: [], r: [] }; let more = items.length - cells.length;
  for (const c of [...cells].sort((a, b) => Number(b.i.sel) - Number(a.i.sel) || Math.min(...Object.values(cost(a))) - Math.min(...Object.values(cost(b))))) {
    const k = cost(c), all = (Object.keys(k) as Side[]).sort((a, b) => k[a] - k[b]), fit = (need: number) => all.find((q) => (q === 't' || q === 'b' ? room[q] >= c.w + 6 : room[q] >= 1 && (over[q] || (q === 'l' ? B.x0 - pad - 14 : W - pad - B.x1 - 14) >= need))), s = (c.i.sel ? fit(c.w) : undefined) ?? fit(Math.min(c.w, 82)); // a parte escolhida leva os controlos: procura primeiro um lado onde caiba inteira
    if (!s) { more++; continue; } room[s] -= s === 't' || s === 'b' ? c.w + 6 : c.h > H ? 1.4 : 1; side[s].push(c);
  }
  const tags: PupTag[] = [], add = (c: (typeof cells)[0], s: Side, x: number, y: number, w = c.w) => {
    const top = s === 't', flat = top || s === 'b';
    tags.push({ ...c.i, side: s, x, y, w, h: c.h, ax: c.ax, ay: c.ay, sx: flat ? clamp(c.ax, x + 12, x + w - 12) : s === 'l' ? x + w : x, sy: flat ? (top ? y + c.h : y) : y + c.h / 2, over: s === 'l' || s === 'r' ? over[s] : false });
  };
  // As filas de cima e de baixo já têm lugar: as colunas usam só a altura entre elas.
  let hi = pad + (o.corner ? o.corner - 8 : 0), lo = base - pad;
  const columns = () => { for (const s of ['l', 'r'] as const) {
    const l = side[s].sort((a, b) => Number(b.i.sel) - Number(a.i.sel) || cost(a)[s] - cost(b)[s]); let need = 0; const n = l.findIndex((c) => (need += c.h + PITCH - H) > lo - hi + (PITCH - H)); if (n >= 0) { more += l.length - n; l.length = n; }
    l.sort((a, b) => a.ay - b.ay || a.ax - b.ax); const y = spread(l.map((c) => c.ay - c.h / 2 - 6), l.map((c) => c.h), hi, lo, PITCH - H);
    l.forEach((c, i) => { const free = s === 'l' ? B.x0 - pad - 12 : W - pad - B.x1 - 12, w = c.i.sel ? c.w : over[s] ? Math.min(c.w, 104) : Math.min(c.w, Math.max(82, free)); add(c, s, s === 'l' ? (over.l ? pad : Math.max(pad, B.x0 - 34 - w)) : over.r ? W - pad - w : Math.min(W - pad - w, B.x1 + 34), y[i], w); });
  } };
  for (const s of ['t', 'b'] as const) {
    const l = side[s].sort((a, b) => a.ax - b.ax); if (!l.length) continue; const cap = s === 't' ? rowsT : rowsB, need = l.reduce((q, c) => q + c.w + 6, 0), rows: (typeof cells)[] = Array.from({ length: clamp(Math.ceil(need / (span * 0.9)), 1, cap) }, () => []);
    // Vizinhas ficam em filas alternadas: as cordas descem entre os nomes, sem se cruzarem.
    l.forEach((c, i) => { let best = i % rows.length; for (let j = 0; j < rows.length; j++) { const q = (i + j) % rows.length; if (rows[q].reduce((v, d) => v + d.w + 6, c.w) <= span) { best = q; break; } } rows[best].push(c); });
    const free = (s === 't' ? B.y0 - pad : base - pad - B.y1) - rows.length * PITCH, away = clamp(free * 0.45, 14, 58);
    rows.forEach((row, k) => { const y = s === 't' ? Math.max(pad, B.y0 - away - (k + 1) * PITCH + (PITCH - H)) : Math.min(base - pad - H, B.y1 + away + k * PITCH), edge = s === 't' && y < o.corner - 4 ? o.cornerW ?? o.corner : pad, x = spread(row.map((c) => c.ax - c.w / 2), row.map((c) => c.w), edge, W - edge, 6); row.forEach((c, i) => { const v = c.h > H ? y - (s === 't' ? c.h - H : 0) : y; add(c, s, x[i], v); if (s === 't') hi = Math.max(hi, v + c.h + PITCH - H); else lo = Math.min(lo, v - (PITCH - H)); }); });
  }
  columns();
  return { tags, more };
}

// ---------- desenho ----------
/** Corda: desce a direito dos nomes de cima e faz uma barriga, com o próprio peso, a partir dos lados. */
function cord(g: PupTag, drag: boolean) {
  const { sx, sy, ax, ay } = g, d = Math.hypot(ax - sx, ay - sy) || 1; let c1: Pt, c2: Pt;
  if (drag) { c1 = [sx + (ax - sx) / 3, sy + (ay - sy) / 3]; c2 = [ax - (ax - sx) / 3, ay - (ay - sy) / 3]; }
  else if (g.side === 't' || g.side === 'b') { const dy = ay - sy; c1 = [sx, sy + dy * 0.45]; c2 = [ax, ay - dy * 0.42]; }
  else { const sag = Math.min(20, d * 0.13); c1 = [sx + (ax - sx) * 0.35, sy + (ay - sy) * 0.2 + sag]; c2 = [sx + (ax - sx) * 0.72, sy + (ay - sy) * 0.66 + sag]; }
  const a = Math.atan2(ay - c2[1], ax - c2[0]), tip = (l: number, w: number) => `M${ax} ${ay}L${ax - Math.cos(a) * l + Math.sin(a) * w} ${ay - Math.sin(a) * l - Math.cos(a) * w}L${ax - Math.cos(a) * l * 0.72} ${ay - Math.sin(a) * l * 0.72}L${ax - Math.cos(a) * l - Math.sin(a) * w} ${ay - Math.sin(a) * l + Math.cos(a) * w}Z`;
  return { d: `M${sx} ${sy}C${c1.join(' ')} ${c2.join(' ')} ${ax} ${ay}`, tip };
}
/** Setas: por omissão só a da parte escolhida (e a do card debaixo do mouse ou do dedo); `show: 'all'` liga todas. */
export function PuppetStrings({ tags, drag, show = 'sel', hover }: { tags: PupTag[]; drag?: string | null; show?: PupCords; hover?: string | null }) {
  return <g className="pupStrings" data-puppet="" data-show={show} pointerEvents="none" aria-hidden="true">{tags.filter((g) => show === 'all' || g.sel || g.id === drag || g.id === hover).sort((a, b) => Number(a.sel) - Number(b.sel)).map((g) => {
    const { d, tip } = cord(g, drag === g.id), on = g.sel || drag === g.id;
    return <g key={g.id} data-cord={g.id} data-on={on || undefined} data-peek={(!on && g.id === hover) || undefined} data-hidden={g.hidden || undefined}>
      <path className="pupHalo" d={d} /><path className="pupCord" d={d} />
      <path className="pupHalo" d={tip(on ? 10 : 8, on ? 4 : 3.2)} /><path className="pupTip" d={tip(on ? 10 : 8, on ? 4 : 3.2)} />
      {on && <circle className="pupKnot" cx={g.ax} cy={g.ay} r="6.5" />}
    </g>;
  })}</g>;
}

export function PuppetTags({ tags, more, foot, grips, angle, drag, onPick, onNudge, onMore, view = 'all', onHover }: { view?: PupView; /** card debaixo do mouse: mostra a seta dele sem escolher a parte */ onHover?: (id: string | null) => void; tags: PupTag[]; more: number; /** altura das barras em baixo */ foot: number; grips: (i: PupItem) => string[]; angle: (id: string) => number; drag?: { id: string; x: number; y: number; value?: string } | null; onPick: (id: string) => void; onNudge: (id: string, by: number) => void; onMore: () => void }) {
  return <div className="pupLayer" data-puppet="" role="group" aria-label={t('Marionete')}>
    {tags.map((g) => {
      const held = drag?.id === g.id, l = g.sel ? grips(g) : [], name = <button type="button" className="pupName" data-h={`pup:${g.id}`} aria-pressed={g.sel} title={g.name} aria-label={t('Parte: {n}', { n: g.name })}
        onClick={(e) => { if (e.detail === 0) onPick(g.id); }} onKeyDown={(e) => { if (!g.sel || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return; e.preventDefault(); e.stopPropagation(); onNudge(g.id, (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 1 : 5)); }}>
        {g.kind === 'root' && <Ic n="puppet" s={14} />}<span>{held && drag?.value ? drag.value : g.name}</span>{g.kids && <Ic n={g.open ? 'chevD' : 'chevR'} s={12} />}</button>;
      return <div key={g.id} className="pupTag" data-part={g.id} data-kin={g.kin || undefined} onPointerEnter={(e) => { if (e.pointerType === 'mouse') onHover?.(g.id); }} onPointerLeave={(e) => { if (e.pointerType === 'mouse') onHover?.(null); }} data-side={g.side} data-kind={g.kind} data-sel={g.sel || undefined} data-over={g.over || undefined} data-held={held || undefined} data-put={g.put || undefined} style={{ transform: `translate(${Math.round(held ? drag!.x - g.w / 2 : g.x)}px,${Math.round(held ? drag!.y - g.h / 2 : g.y)}px)`, width: g.w, height: g.h }}>
        <button type="button" className="pupLift" data-h={`pupcard:${g.id}`} aria-label={t('Mudar o card «{n}» de lugar', { n: g.name })} title={t('Arraste para mudar o card de lugar; dois toques repõem')}><Dots /></button>
        {l.length > 0 && <button type="button" className="pupGrip" data-h={`${l[0]}:${g.id}`} aria-label={`${t(GRIPS[l[0]][1])} ${g.name} (${Math.round(angle(g.id))}°)`} title={t('Arraste para girar')}><Ic n={GRIPS[l[0]][0]} s={17} /></button>}
        {name}
        {l.slice(1).map((q) => <button type="button" key={q} className="pupGrip" data-h={`${q}:${g.id}`} aria-label={`${t(GRIPS[q][1])} ${g.name}`} title={t(q === 'pupmove' ? 'Arraste para mover' : 'Arraste para mudar o tamanho')}><Ic n={GRIPS[q][0]} s={17} /></button>)}
      </div>;
    })}
    {more > 0 && <button type="button" className="pupMore" style={{ bottom: foot + 3 }} title={t(view === 'all' ? 'Aproxime o palco para ver mais nomes, ou use Camadas' : 'Mostrar os cards de todas as partes')} onClick={onMore} onPointerDown={(e) => e.stopPropagation()}>+{more} {t(view === 'all' ? 'fora da vista' : more === 1 ? 'parte' : 'partes')}</button>}
  </div>;
}

/** Aplica os lugares que o utilizador escolheu para os cards. O resto continua arrumado sozinho. */
export function placeTags(tags: PupTag[], spots: Record<string, [number, number]>, size: { w: number; h: number }): PupTag[] {
  return tags.map((g) => { const p = spots[g.id]; if (!p) return g; const x = clamp(p[0] * size.w, 4, Math.max(4, size.w - g.w - 4)), y = clamp(p[1] * size.h, 4, Math.max(4, size.h - g.h - 4)), cy = y + g.h / 2, flat = g.ax > x - 20 && g.ax < x + g.w + 20; return { ...g, x, y, put: true, over: false, side: flat ? (g.ay > cy ? 't' : 'b') : g.ax > x ? 'l' : 'r', sx: flat ? clamp(g.ax, x + 12, x + g.w - 12) : g.ax > x ? x + g.w : x, sy: flat ? (g.ay > cy ? y + g.h : y) : cy }; });
}

// ---------- opções ----------
type Opt = Partial<Pick<Settings, 'pupView' | 'pupCords' | 'pupLay' | 'pupDock'>>;
const VIEWS: [PupView, string, string][] = [['near', 'Próximos', 'Só as partes perto de onde está trabalhando. A parte escolhida e as vizinhas dela vêm primeiro.'], ['all', 'Todos', 'Um card para cada parte que está à vista.'], ['sel', 'Escolhida', 'Só o card da parte escolhida. Toque no desenho para escolher outra.']];
const CORDS: [PupCords, string, string][] = [['sel', 'Da escolhida', 'Só a parte escolhida fica ligada ao card. Com mouse, passe sobre um card para ver a seta dele.'], ['all', 'Todas', 'Cada card fica ligado à sua parte.']];
function Pick<T extends string>({ name, list, value, run, attr }: { name: string; list: [T, string][]; value: T; run: (v: T) => void; attr: string }) {
  return <><b>{t(name)}</b><div className="seg" role="radiogroup" aria-label={t(name)}>{list.map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={value === k} {...{ [attr]: k }} className={value === k ? 'on' : ''} onClick={() => run(k)}>{t(l)}</button>)}</div></>;
}
/** Como arrumar a Marionete. Alvos de toque de 40 px; fecha ao tocar fora ou com Esc. */
export function PuppetOptions({ set: S, onChange, moved = 0, onReset, compact }: { set: Settings; onChange: (p: Opt) => void; /** cards soltos fora do lugar automático */ moved?: number; onReset?: () => void; /** dentro da régua: só o ícone */ compact?: boolean }) {
  const [open, setOpen] = useState(false), box = useRef<HTMLDivElement>(null), bar = S.pupLay !== 'loose', view = S.pupView ?? 'near', cords = S.pupCords ?? 'sel', cur = VIEWS.find((v) => v[0] === view) ?? VIEWS[0], label = bar ? 'Régua' : cur[1], dock = Array.isArray(S.pupDock) ? 'free' : S.pupDock ?? 'top';
  useEffect(() => {
    if (!open) return; const out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); }, esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); box.current?.querySelector('button')?.focus(); } }; // Esc fecha só este painel: não chega ao atalho do editor que larga a seleção
    document.addEventListener('pointerdown', out, true); document.addEventListener('keydown', esc, true); return () => { document.removeEventListener('pointerdown', out, true); document.removeEventListener('keydown', esc, true); };
  }, [open]);
  return <div className="pupOpts" ref={box} data-puppet="" data-compact={compact || undefined}>
    <button type="button" className="pupOptsBtn" aria-haspopup="dialog" aria-expanded={open} title={t('Organizar os cards da Marionete')} aria-label={t('Organizar os cards da Marionete') + ': ' + t(label)} onClick={() => setOpen(!open)}>{compact ? <Ic n="more" s={18} /> : <><span>{t(label)}</span><Ic n="chevD" s={13} /></>}</button>
    {open && <div className="pupOptsPop" role="dialog" aria-label={t('Organizar os cards da Marionete')}>
      <Pick name="Partes" attr="data-lay" value={bar ? 'bar' : 'loose'} list={[['bar', 'Régua'], ['loose', 'Cards soltos']]} run={(k) => onChange({ pupLay: k })} />
      <small>{t(bar ? 'Uma faixa com todas as partes, encostada ao palco: não tapa o desenho.' : 'Um card por parte à volta do desenho. Arraste a pega ⠿ de um card para o pôr onde quiser.')}</small>
      {bar ? <Pick name="Lugar da régua" attr="data-dock-to" value={dock} list={[['top', 'Em cima'], ['bottom', 'Em baixo'], ['free', 'Solta']]} run={(k) => onChange({ pupDock: k === 'free' ? [0.5, 0.86] : k })} /> : <>
        <Pick name="Cards" attr="data-view" value={view} list={VIEWS.map(([k, l]) => [k, l])} run={(k) => onChange({ pupView: k })} /><small>{t(cur[2])}</small>
        <Pick name="Setas" attr="data-cords" value={cords} list={CORDS.map(([k, l]) => [k, l])} run={(k) => onChange({ pupCords: k })} />
        {moved > 0 && <button type="button" className="btn sm pupReset" onClick={onReset}>{t('Repor o lugar dos cards')} ({moved})</button>}
      </>}
    </div>}
  </div>;
}
