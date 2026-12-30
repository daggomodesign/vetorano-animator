// Creator Lab — verificação de encaixes. Nunca impede nada: diz onde está o problema e oferece uma correção.
import type { Evald, Obj, R } from '../core/types';
import { ap, flatten, inv, pointInPoly } from '../engine/geom';
import type { Recipe, Side, Slot, View } from './model';
import { adjOf, measure, VIEWS } from './model';
import { editKey, idOf, PART_NAMES } from './build';
import { tLab as t } from '../i18n';

export interface Issue { id: string; text: string; tip: string; view: View; at: [number, number]; /** remove a causa sem tocar no resto */ fix: (r: Recipe) => Recipe }
const dropEdits = (r: Recipe, test: (k: string) => boolean): Recipe => ({ ...r, ed: { ...r.ed, layers: Object.fromEntries(Object.entries(r.ed.layers).filter(([k]) => !test(k))) } });
const calm = (r: Recipe, view: View, s: Slot, sides: Side[]): Recipe => { const adj = { ...r.adj }; for (const k of [s, `${view}:${s}`, ...sides.flatMap((q) => [`${s}.${q}`, `${view}:${s}.${q}`])]) if (adj[k]) { const { w = 1, h = 1, x = 0, y = 0, r: a = 0, c } = adj[k], lim = (v: number, n: number) => Math.max(1 - n, Math.min(1 + n, v)); adj[k] = { w: lim(w, 0.35), h: lim(h, 0.35), x: Math.max(-8, Math.min(8, x)), y: Math.max(-8, Math.min(8, y)), r: Math.max(-20, Math.min(20, a)), ...(c ? { c } : {}) }; } return { ...r, adj }; };
/** Distância de um ponto do palco ao contorno de uma forma (0 se estiver dentro). */
function gap(r: R | undefined, x: number, y: number): number {
  if (!r?.o.d.path) return 0; const [lx, ly] = ap(inv(r.m), x, y), poly = flatten(r.o.d.path, 6); if (poly.length < 3) return 0; if (pointInPoly([lx, ly], poly)) return 0;
  let d = Infinity; for (const q of poly) d = Math.min(d, Math.hypot(q[0] - lx, q[1] - ly)); return d;
}
export function check(r: Recipe, view: View, ev: Evald): Issue[] {
  const out: Issue[] = [], m = measure(r, view), V = VIEWS[view], id = (k: string) => idOf(`${view}/${k}`), get = (k: string) => ev.byId.get(id(k)), vn = t(V.n), pn = (k: string) => t(PART_NAMES[k]), sides: Side[] = V.base === 'side' ? [V.near] : ['R', 'L'];
  const main = (k: string): R | undefined => { const g = get(k + '.a'); return g?.o.type === 'group' ? g.kids.find((q) => q.o.d.path) : g; };
  const joint = (child: string, parent: string, slot: Slot, s: Side) => {
    const c = get(child); if (!c) return; const [x, y] = [c.m[4], c.m[5]], a = gap(main(parent), x, y), b = gap(main(child), x, y), g = Math.max(a, b); if (g < 2.2) return; const bad = a >= b ? parent : child;
    out.push({ id: view + child, view, at: [x, y], text: t('{p} afastada da peça vizinha ({v})', { p: pn(child), v: vn }), tip: 'Há um vazio na articulação: ao dobrar, vê-se o fundo.', fix: (q) => dropEdits(calm(q, view, slot, [s]), (k) => k.startsWith(`${view}/${bad}.`)) });
  };
  for (const s of sides) { joint('fore' + s, 'arm' + s, 'arms', s); joint('hand' + s, 'fore' + s, 'arms', s); joint('shin' + s, 'thigh' + s, 'legs', s); joint('foot' + s, 'shin' + s, 'legs', s); }
  // braço a sair do tronco e cabeça a sair do pescoço
  const tor = get('torso.a')?.kids.find((q) => q.o.d.lk === `${view}/torso.body`); for (const s of sides) { const a = get('arm' + s); if (!a) continue; const g = gap(tor, a.m[4], a.m[5]); if (g > m.ar[s][0] * 0.95) out.push({ id: view + 'arm' + s, view, at: [a.m[4], a.m[5]], text: t('{p} fora do ombro ({v})', { p: pn('arm' + s), v: vn }), tip: 'O braço roda longe do tronco e parece solto.', fix: (q) => dropEdits(calm(q, view, 'arms', ['R', 'L']), (k) => k.startsWith(`${view}/torso.body`)) }); }
  const head = get('head'), aH = adjOf(r, view, 'head'); if (head && (Math.abs(aH.x) > 11 || aH.y < -13)) out.push({ id: view + 'head', view, at: [head.m[4], head.m[5]], text: t('Cabeça separada do pescoço ({v})', { v: vn }), tip: 'Aproxime-a do corpo ou aumente o pescoço no editor.', fix: (q) => calm(q, view, 'head', []) });
  const skull = get('skull'); if (skull) for (const k of ['eyeR', 'eyeL', 'mouth', 'nose']) { const f = get(k); if (!f) continue; const x = f.m[4], y = f.m[5], g = gap(skull, x, y); if (g > (k === 'nose' ? 5 : 0.5)) { const s: Slot = k.startsWith('eye') ? 'eyes' : (k as Slot); out.push({ id: view + k, view, at: [x, y], text: t('{p} fora da cabeça ({v})', { p: k === 'nose' ? t('Nariz') : pn(k), v: vn }), tip: 'Nas expressões, esta peça vai mexer-se fora do rosto.', fix: (q) => calm(q, view, s, ['R', 'L']) }); } }
  for (const s of sides) { const len = m.AU[s] + m.AD[s] + 16, drop = m.hipH + m.T - m.shY; if (len > drop - 9) { const h = get('hand' + s); out.push({ id: view + 'long' + s, view, at: h ? [h.m[4], h.m[5]] : [0, 0], text: t('{p} chega ao chão ({v})', { p: pn('arm' + s), v: vn }), tip: 'A andar e parado, a mão atravessa o chão.', fix: (q) => calm(q, view, 'arms', [s]) }); } }
  if (Math.abs(m.U.R + m.D.R - m.U.L - m.D.L) > 14) out.push({ id: view + 'legs', view, at: [0, -m.hipH / 2], text: t('Pernas de comprimentos muito diferentes ({v})', { v: vn }), tip: 'A perna maior anda sempre dobrada.', fix: (q) => { const adj = { ...q.adj }; for (const k of Object.keys(adj)) if (/legs\.[RL]$/.test(k)) { const { h: _h, ...rest } = adj[k]; void _h; if (Object.keys(rest).length) adj[k] = rest; else delete adj[k]; } return { ...q, adj }; } });
  return out;
}
/** Contorno que se cruza a si próprio depois de mexer nos pontos. */
export function crossed(o: Obj): boolean { const p = o.d.path; if (!p?.closed) return false; const q = flatten(p, 3), n = q.length; if (n > 160) return false; const c = (a: any, b: any, d: any) => (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]); for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) { if (!i && j === n - 1) continue; const a = q[i], b = q[(i + 1) % n], d = q[j], e = q[(j + 1) % n]; if (c(a, b, d) * c(a, b, e) < -1e-6 && c(d, e, a) * c(d, e, b) < -1e-6) return true; } return false; }
export { editKey };
