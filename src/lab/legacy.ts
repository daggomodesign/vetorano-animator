// Movimentos, poses e expressões do acervo aplicados a personagens do Creator Lab. Esses recursos foram feitos para um só
// perfil e para outro esqueleto: aqui passam para as partes equivalentes de cada ângulo, em relação à pose de repouso.
import type { Obj, Shot, Track } from '../core/types';
import { setKey } from '../engine/anim';
import { descendants } from '../engine/scene';
import type { MotionPreset } from '../rig/characters';
import type { ActionId, Side, View } from './model';
import { VIEWS } from './model';
import { ACTIONS } from './motion';

const REST: Record<string, number> = { armL: 8, armR: -4, foreL: -14, foreR: -14, torso: 3 };
const partsOf = (sh: Shot, root: Obj) => { const m = new Map<string, Obj>(); for (const o of descendants(sh, root.id)) if (o.d.lk && !m.has(o.d.lk)) m.set(o.d.lk, o); return m; };
const views = (m: Map<string, Obj>) => (Object.keys(VIEWS) as View[]).filter((v) => m.has(v));
/** Os ciclos com equivalente no Lab usam a ação do Lab, que conhece os quatro ângulos. */
export const labAction = (id: string): ActionId | null => (ACTIONS.some((a) => a.id === id) ? (id as ActionId) : null);
const twin = (role: string, v: View): string => { const s = role.slice(-1), n = VIEWS[v].near, f: Side = n === 'R' ? 'L' : 'R'; return /[LR]$/.test(role) && role !== 'ctrl' ? role.slice(0, -1) + (s === 'L' ? n : f) : role; };
export function legacyMotion(sh: Shot, root: Obj, mp: MotionPreset, start: number, loop: boolean) {
  const m = partsOf(sh, root), put = (o: Obj | undefined, prop: string, src: Track, f: (v: number) => number) => { if (!o) return; const row = (sh.tracks[o.id] ??= {}), ks = src.k.map((k) => ({ ...k, f: k.f + start, v: typeof k.v === 'number' ? Math.round(f(k.v) * 1000) / 1000 : k.v })); row[prop] = start ? { k: [...(row[prop]?.k ?? []).filter((k) => k.f < start), ...ks] } : { k: ks, ...(loop && mp.loop ? { cycle: 'loop' as const } : {}) }; };
  for (const [role, row] of Object.entries(mp.tracks)) for (const [prop, tr] of Object.entries(row)) {
    if (role === 'root') { put(root, prop, tr, (v) => (tr.rel ? (root.p[prop] ?? 0) + v : v)); continue; }
    if (role === 'face') { for (const k of tr.k) if (typeof k.v === 'number') labFace(sh, root, { [prop]: k.v }, start + k.f); continue; }
    for (const v of views(m)) { const V = VIEWS[v], side = V.base === 'side' ? 1 : V.base === 'q' ? 0.75 : 0.35, o = m.get(`${v}/${twin(role, v)}`); if (!o) continue; if (prop === 'rotation') put(o, prop, tr, (x) => o.p.rotation + (tr.rel ? x : x - (REST[role] ?? 0)) * (role === 'head' && V.base === 'front' ? 0.5 : side)); else if (role === 'hips' && prop === 'y') put(o, prop, tr, (x) => (o.p.y * x) / -135); }
  }
}
export function legacyPose(sh: Shot, root: Obj, data: Record<string, Record<string, number>>, f: number) {
  const m = partsOf(sh, root); for (const [role, row] of Object.entries(data)) for (const [prop, val] of Object.entries(row)) for (const v of views(m)) { const V = VIEWS[v], o = m.get(`${v}/${twin(role, v)}`); if (!o) continue; const k = V.base === 'side' ? 1 : V.base === 'q' ? 0.75 : 0.45; if (prop === 'rotation') setKey(((sh.tracks[o.id] ??= {}).rotation ??= { k: [] }), f, Math.round((o.p.rotation + (val - (REST[role] ?? 0)) * k) * 100) / 100); else if (role === 'hips' && prop === 'y') setKey(((sh.tracks[o.id] ??= {}).y ??= { k: [] }), f, (o.p.y * val) / -135); }
}
/** Bocas de todos os ângulos: recebem as mesmas chaves de visema, por isso a sincronia labial serve qualquer vista. */
export const labMouths = (sh: Shot, root: Obj) => descendants(sh, root.id).filter((o) => o.d.sw === 'viseme');
export function labFace(sh: Shot, root: Obj, pose: Record<string, number>, f: number, hold = false) {
  const m = partsOf(sh, root), key = (o: Obj | undefined, p: string, v: number, h = hold) => { if (o) setKey(((sh.tracks[o.id] ??= {})[p] ??= { k: [] }), f, v, h ? 'hold' : 'easeInOut'); };
  for (const v of views(m)) { const V = VIEWS[v]; if (V.base === 'back') continue;
    for (const s of ['R', 'L'] as Side[]) { const inn = s === (V.base === 'front' ? 'R' : V.near) ? 1 : -1, brow = m.get(`${v}/brow${s}`), eye = m.get(`${v}/eye${s}`), iris = m.get(`${v}/iris${s}`), lid = m.get(`${v}/lid${s}`);
      if (pose.brow !== undefined) { key(brow, 'rotation', pose.brow * 21 * inn); key(brow, 'y', pose.brow > 0 ? pose.brow * 3 : pose.brow * 3.4); key(lid, 'opacity', Math.abs(pose.brow) > 0.6 ? 1 : 0, true); key(lid, 'y', -7.5); key(lid, 'rotation', pose.brow * 13 * inn); }
      if (pose.eyeOpen !== undefined) { key(eye, 'eye', pose.eyeOpen < 0.15 ? 1 : pose.smile !== undefined && pose.smile > 0.8 ? 2 : 0, true); key(eye, 'scaleY', Math.max(0.4, pose.eyeOpen)); }
      if (pose.lookX !== undefined) key(iris, 'x', pose.lookX * 2.6); if (pose.lookY !== undefined) key(iris, 'y', pose.lookY * 3); }
    const mo = m.get(`${v}/mouth`), vis = pose.viseme || (pose.smile === undefined ? pose.viseme : pose.smile > 0.7 ? 9 : pose.smile < -0.6 ? (pose.brow > 0 ? 11 : 10) : 0); if (vis !== undefined) key(mo, 'viseme', vis, true); }
}
