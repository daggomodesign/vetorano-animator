import { evalTrack } from '../engine/anim';
// Creator Lab ↔ editor. O personagem que está no plano é comparado com o que a receita geraria: tudo o que for diferente
// foi escolha de alguém e tem de sobreviver. `absorb` recolhe essas escolhas; `place` volta a aplicá-las sobre o personagem
// novo, com as mesmas camadas (mesmos ids), para seleções, máscaras e trajetos continuarem ligados.
import type { Obj, Shot, Track } from '../core/types';
import { descendants } from '../engine/scene';
import { objOf } from '../core/ops';
import { clone, uid } from '../core/util';
import type { Edits, LayerEdit, Recipe } from './model';
import { era, fixRecipe, GEN, inGen, newRecipe, noEdits, slotDef, VIEWS, type Slot, type View } from './model';
import { applyLayers, build, editKey, PART_NAMES } from './build';
import { carryOver, compose, shiftMap } from './motion';
import { compose as compose14 } from './v14/motion';
import { tLab as tr } from '../i18n';

/** Iguais a menos do arredondamento: dois navegadores calculam o mesmo seno com a última casa diferente, e isso não é um retoque. */
const eq = (a: any, b: any, tol = 0.0021): boolean => {
  if (a === b || (a ?? null) === (b ?? null)) return true; if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) <= tol; if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b) || (Array.isArray(a) && a.length !== b.length)) return false; for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (!eq(a[k], b[k], tol)) return false; return true;
};
const PT = 0.012; // pontos guardados às centésimas
const SKIP_D = new Set(['lk', 'lp', 'path', 'sub', 'lab']), OWN = ['name', 'visible', 'locked', 'blend', 'solo'] as const;
/** Raiz de um personagem do Lab a que `id` pertence. */
export function labRootOf(sh: Shot, id?: string | null): Obj | null { let o = id ? objOf(sh, id) : undefined, n = 0; while (o && n++ < 500) { if (o.d.lab) return o; o = o.parent ? objOf(sh, o.parent) : undefined; } return null; }
export const recipeOf = (root: Obj): Recipe => fixRecipe(clone(root.d.lab));
/** Nome legível de uma camada gerada: «Braço direito (Lado)». */
export function labelOf(lk: string): string { const [v, part = ''] = lk.split('/'), base = part.split('.')[0]; return `${tr(PART_NAMES[base] ?? base.replace(/\d+$/, ''))}${VIEWS[v as View] ? ` (${tr(VIEWS[v as View].n)})` : ''}`; }

/** Trilhas geradas pela receita, já no sítio do personagem (a raiz anda a partir de onde está). */
export function tracksOf(r: Recipe, fps: number, root: { p: any }, views?: View[], v14 = false): Record<string, Record<string, Track>> {
  const t = (v14 ? compose14 : compose)(r, fps, Math.round(root.p.view || 0), views); if (t.root?.x) t.root.x = { k: t.root.x.k.map((k) => ({ ...k, v: Math.round((root.p.x + k.v * (root.p.scaleX ?? 1)) * 100) / 100 })) }; return t;
}
// O que a receita gera, sem as edições. Aplicar uma ação compara primeiro o plano com isto e gera-o outra vez a seguir: guardar as últimas poupa metade do trabalho.
const made = new Map<string, any>(), sig = (r: Recipe) => JSON.stringify([r.v, r.style, r.parts, r.colors, r.adj, r.lw, r.mir, r.shadow, r.name]);
function once<T>(k: string, f: () => T): T { const hit = made.get(k); if (hit) { made.delete(k); made.set(k, hit); return hit; } const v = f(); made.set(k, v); if (made.size > 14) made.delete(made.keys().next().value!); return v; }
const bare = (r: Recipe, g: number, v14: boolean): Obj[] => once(`b${g}${v14}${sig(r)}`, () => inGen(g, () => build({ ...r, ed: noEdits() }, undefined, v14)));
const played = (r: Recipe, fps: number, root: { p: any }, g: number, v14: boolean): Record<string, Record<string, Track>> => once(`t${g}${v14}${fps}|${root.p.x}|${root.p.scaleX}|${root.p.view}|${JSON.stringify([r.clips, r.loop])}${sig(r)}`, () => inGen(g, () => tracksOf({ ...r, ed: noEdits() }, fps, root, undefined, v14)));
/** Receita com tudo o que foi mudado no editor. Não altera o plano. */
export function absorb(sh: Shot, rootId: string, fps: number): Recipe {
  const root = objOf(sh, rootId); if (!root || !root.d.lab) return newRecipe();
  const r = recipeOf(root), v14 = r.v === 1, old = r.ed, g = r.g ?? 0, base = bare(r, g, v14), byKey = new Map(base.map((o) => [o.d.lk as string, o])), keyOfId = new Map(base.map((o) => [o.id, o.d.lk as string])), gen = played(r, fps, root, g, v14); // um personagem da RC14 compara-se com o que a RC14 gerava
  const mine = [root, ...descendants(sh, root.id)], seen = new Map<string, Obj>(), ed: Edits = noEdits(), idKey = new Map<string, string>();
  for (const o of mine) { const k = o === root ? 'root' : (o.d.lk as string | undefined); if (k && byKey.has(k) && !seen.has(k)) { seen.set(k, o); idKey.set(o.id, k); } }
  for (const [k, b] of byKey) {
    const o = seen.get(k); if (k === 'root') continue;
    if (!o) { const up = b.parent ? keyOfId.get(b.parent) : null; if (!up || seen.has(up)) ed.layers[editKey(b)] = { gone: true }; continue; }
    const e: LayerEdit = {};
    for (const q of new Set([...Object.keys(o.p), ...Object.keys(b.p)])) if (!eq(o.p[q], b.p[q])) (e.p ??= {})[q] = { v: clone(o.p[q]), b: b.p[q] };
    if (o.d.path && !eq(o.d.path, b.d.path, PT)) e.path = { v: clone(o.d.path), b: b.d.path ?? clone(o.d.path) };
    if (!eq(o.d.sub ?? null, b.d.sub ?? null, PT)) e.sub = { v: clone(o.d.sub ?? null), b: b.d.sub ?? null };
    for (const q of new Set([...Object.keys(o.d), ...Object.keys(b.d)])) if (!SKIP_D.has(q) && !eq(o.d[q], b.d[q])) (e.d ??= {})[q] = o.d[q] === undefined ? null : clone(o.d[q]);
    for (const q of OWN) if (!eq(o[q] ?? null, b[q] ?? null)) (e.o ??= {})[q] = o[q]; if (o.type !== b.type) (e.o ??= {}).type = o.type;
    if (Object.keys(e).length) ed.layers[editKey(b)] = e;
  }
  const live = new Set(base.map(editKey)); for (const [k, e] of Object.entries(old.layers)) if (!live.has(k) && !ed.layers[k]) ed.layers[k] = e; // guardadas para a peça que lhes deu origem
  mine.forEach((o) => { if (idKey.has(o.id)) return; const sib = mine.filter((q) => q.parent === o.parent), i = sib.indexOf(o), prev = sib[i - 1]; ed.extras.push({ obj: clone(o), up: idKey.get(o.parent!) ?? o.parent!, after: prev ? idKey.get(prev.id) ?? prev.id : null }); if (sh.tracks[o.id]) ed.extraTracks[o.id] = clone(sh.tracks[o.id]); });
  for (const [k, o] of seen) {
    const a = sh.tracks[o.id] ?? {}, b = gen[k] ?? {};
    for (const q of new Set([...Object.keys(a), ...Object.keys(b)])) if (!eq(a[q] ?? null, b[q] ?? null)) (ed.tracks[k] ??= {})[q] = { v: a[q] ? clone(a[q]) : null, b: b[q] ?? null };
  }
  // Até à geração 18, a mão que aponta tinha um só desenho: os retoques dela passam também para o lado da palma.
  if (g < 19) for (const [k, e] of Object.entries(ed.layers)) { const m = /^(front\/hand[RL])\.point(@.*)?$/.exec(k); if (!m) continue; const to = `${m[1]}.pointp${m[2] ?? ''}`; ed.layers[to] ??= clone(e); const fill = e.p?.fill; if (e.path || e.gone) ed.layers[`${m[1]}.pointf${m[2] ?? ''}`] ??= { gone: true }; else if (fill) ed.layers[`${m[1]}.pointf${m[2] ?? ''}`] ??= { p: { fill: clone(fill) } }; }
  ed.at = { clips: clone(r.clips), loop: r.loop }; return { ...r, v: 2, g: GEN, name: root.name, ed };
}
/** Mãos: um retoque só vale enquanto a ação onde foi feito lá estiver. Ação nova traz o seu próprio estado de mãos. */
function handTrack(v: Track | null, b: Track | null, now: Track | undefined, r: Recipe, map: ((f: number) => number | null) | null): Track | undefined {
  const at = (cs: Recipe['clips'], f: number) => [...cs].sort((x, y) => x.at - y.at).filter((c) => c.at <= f).pop()?.action;
  const same = (f: number, to: number) => at(r.ed.at!.clips, f) === at(r.clips, to);
  if (!v) return r.ed.at!.clips.every((c) => same(c.at, c.at)) && r.clips.every((c) => same(c.at, c.at)) ? undefined : now && clone(now);
  const was = (f: number) => (b?.k.length ? evalTrack(b, f) : undefined);
  const own = v.k.filter((q) => q.v !== was(q.f)).map((q) => ({ q, f: map ? map(q.f) : q.f })).filter((x) => x.f !== null && same(x.q.f, x.f)).map((x) => ({ ...x.q, f: x.f as number }));
  if (!own.length) return now && clone(now);
  const keys = new Map<number, any>((now?.k ?? [{ f: 0, v: 0, i: 'hold' as const }]).map((q) => [q.f, { ...q }])); for (const q of own) keys.set(q.f, q);
  for (const c of r.clips) if (c.at > 0 && !keys.has(c.at) && own.some((q) => q.f < c.at && at(r.clips, q.f) !== c.action)) keys.set(c.at, { f: c.at, v: now ? evalTrack(now, c.at) : 0, i: 'hold' }); // a ação seguinte recomeça com as mãos dela
  return { ...(now ?? {}), k: [...keys.values()].sort((x, y) => x.f - y.f) };
}

/** Trilhas finais: as da receita com os quadros-chave que a pessoa mexeu, levados para as medidas atuais. */
export function finalTracks(r: Recipe, fps: number, root: { p: any }, views?: View[]): Record<string, Record<string, Track>> {
  const T: Record<string, Record<string, Track>> = views ? tracksOf(r, fps, root, views) : Object.fromEntries(Object.entries(played(r, fps, root, era.old ? 0 : era.rc17 ? 17 : era.rc18 ? 18 : era.rc20 ? 19 : era.g20 ? 20 : GEN, false)).map(([k, v]) => [k, { ...v }])), map = shiftMap(r.ed.at, r, fps);
  for (const [k, row] of Object.entries(r.ed.tracks)) for (const [q, { v, b }] of Object.entries(row)) {
    if (views && k.includes('/') && !views.includes(k.split('/')[0] as View)) continue;
    if (q === 'hand' && r.ed.at?.clips.length) { const h = handTrack(v, b, T[k]?.[q], r, map); if (h) (T[k] ??= {})[q] = h; else if (T[k]) delete T[k][q]; continue; }
    if (!v) { if (T[k]) delete T[k][q]; continue; } const now = T[k]?.[q];
    (T[k] ??= {})[q] = !b || !now || eq(b, now) ? clone(v) : carryOver(v, b, now, map);
  }
  return T;
}
export interface Report { root: string; kept: number; notes: string[] }
/** Põe o personagem no plano. Com `rootId`, substitui o que lá está sem mexer em posição, tamanho, ids nem trilhas próprias. */
export function place(sh: Shot, r: Recipe, fps: number, at: { x: number; y: number; scale: number; view?: number; parent?: string | null }, rootId?: string | null): Report {
  const old = rootId ? objOf(sh, rootId) : undefined, list = applyLayers(clone(bare(r, GEN, false)), r.ed), notes: string[] = [], ids = new Map<string, string>(); let index = sh.objects.length;
  if (old) { const mine = [old, ...descendants(sh, old.id)], seen = new Set<string>(); for (const o of mine) { const k = o === old ? 'root' : (o.d.lk as string | undefined); if (k && !seen.has(k)) { seen.add(k); ids.set(k, o.id); } } index = sh.objects.indexOf(old); const kill = new Set(mine.map((o) => o.id)); sh.objects.splice(0, sh.objects.length, ...sh.objects.filter((o) => !kill.has(o.id))); for (const id of kill) delete sh.tracks[id]; }
  const map = new Map<string, string>(); for (const o of list) { const id = ids.get(o.d.lk) ?? uid(); map.set(o.id, id); ids.set(o.d.lk, id); }
  for (const o of list) { o.id = map.get(o.id)!; o.parent = o.parent ? map.get(o.parent)! : null; }
  const root = list[0]; if (old) { root.p = { ...clone(old.p), view: old.p.view ?? 0 }; root.parent = old.parent; for (const k of ['visible', 'locked', 'blend'] as const) (root as any)[k] = old[k]; root.d = { ...clone(old.d), ...root.d }; } else { Object.assign(root.p, { x: at.x, y: at.y, scaleX: at.scale, scaleY: at.scale, view: at.view ?? 0 }); root.parent = at.parent ?? null; }
  root.name = r.name; root.d.lab = { ...clone(r), v: 2, g: GEN };
  for (const e of r.ed.extras) { // camadas que a pessoa acrescentou dentro do personagem
    const o = clone(e.obj), up = ids.get(e.up) ?? (list.some((q) => q.id === e.up) ? e.up : null); if (!up) notes.push(tr('«{n}» estava presa a uma parte que já não existe e ficou na raiz do personagem.', { n: o.name })); o.parent = up ?? root.id; if (list.some((q) => q.id === o.id) || sh.objects.some((q) => q.id === o.id)) { const n = uid(); for (const q of r.ed.extras) if (q.up === o.id) ids.set(o.id, n); if (r.ed.extraTracks[o.id]) sh.tracks[n] = clone(r.ed.extraTracks[o.id]); o.id = n; } else if (r.ed.extraTracks[o.id]) sh.tracks[o.id] = clone(r.ed.extraTracks[o.id]);
    const af = e.after ? ids.get(e.after) ?? e.after : null, i = af ? list.findIndex((q) => q.id === af) : -1, p = list.findIndex((q) => q.id === o.parent); list.splice((i >= 0 ? i : p) + 1, 0, o);
  }
  sh.objects.splice(Math.min(index, sh.objects.length), 0, ...list);
  let kept = Object.keys(r.ed.layers).length + r.ed.extras.length; const T = finalTracks(r, fps, root), here = new Set(list.map((o) => o.d.lk as string));
  for (const [k, row] of Object.entries(T)) {
    const id = ids.get(k); if (!id || !here.has(k)) continue;
    const clean: Record<string, Track> = {};
    for (const [prop, tr] of Object.entries(row)) {
      if (!tr?.k?.length) continue;
      const ks = tr.k.filter((q) => Number.isFinite(q.f) && (typeof q.v !== 'number' || Number.isFinite(q.v)));
      if (ks.length) clean[prop] = { ...tr, k: ks };
    }
    if (Object.keys(clean).length) sh.tracks[id] = clean;
  }
  for (const k of Object.keys(r.ed.tracks)) { kept += Object.keys(r.ed.tracks[k]).length; if (!here.has(k)) notes.push(tr('Os quadros-chave de {n} não têm onde ficar: essa parte já não existe.', { n: labelOf(k) })); }
  const live = new Set(list.filter((o) => o.d.lk).map(editKey)), lost = new Map<string, Set<string>>();
  for (const k of Object.keys(r.ed.layers)) if (!live.has(k) && !r.ed.layers[k].gone) { kept--; const [lk, piece = ''] = k.split('@'), [s] = piece.split(':'), v = lk.split('/')[0] as View; if (s) (lost.get(s) ?? lost.set(s, new Set()).get(s)!).add(VIEWS[v]?.n ?? ''); }
  for (const [s, v] of lost) notes.push(tr('A peça de «{n}» foi trocada: os retoques feitos na anterior ({v}) ficam guardados e voltam se a escolher de novo.', { n: tr(slotDef(s as Slot)?.n ?? s), v: [...v].filter(Boolean).map((x) => tr(x)).join(', ') }));
  return { root: root.id, kept, notes };
}
/** Junta o que mudou no Lab com o que entretanto mudou no editor. `was`: a receita quando o Lab abriu este personagem. */
export function mergeRecipe(lab: Recipe, was: Recipe | undefined, fresh: Recipe): Recipe {
  if (!was) return { ...lab, ed: { ...fresh.ed, layers: { ...fresh.ed.layers, ...lab.ed.layers } } }; const j = JSON.stringify, layers: Edits['layers'] = {};
  for (const k of new Set([...Object.keys(lab.ed.layers), ...Object.keys(was.ed.layers), ...Object.keys(fresh.ed.layers)])) { const e = j(lab.ed.layers[k]) !== j(was.ed.layers[k]) ? lab.ed.layers[k] : fresh.ed.layers[k]; if (e) layers[k] = e; }
  const same = j([lab.clips, lab.loop]) === j([was.clips, was.loop]), kept = j(lab.ed.tracks) === j(was.ed.tracks);
  return { ...lab, name: lab.name === was.name ? fresh.name : lab.name, clips: same ? fresh.clips : lab.clips, loop: same ? fresh.loop : lab.loop, ed: { layers, extras: fresh.ed.extras, extraTracks: fresh.ed.extraTracks, tracks: kept ? fresh.ed.tracks : lab.ed.tracks, at: fresh.ed.at } };
}

/** Repõe peças gravadas como caminho sem desenho (projetos estragados antes da correção). */
export function repairShapes(sh: Shot): number {
  let n = 0;
  for (const root of sh.objects.filter((o) => o.d.lab)) {
    const broken = [root, ...descendants(sh, root.id)].filter((o) => o.type === 'path' && !o.d.path); if (!broken.length) continue;
    const rr = recipeOf(root), base = inGen(rr.g, () => build({ ...rr, ed: noEdits() }));
    for (const o of broken) {
      const b = base.find((q) => q.d.lk === o.d.lk);
      if (b) { o.type = b.type; o.p = { ...b.p, ...Object.fromEntries(Object.entries(o.p).filter(([, v]) => v !== undefined)) }; if (b.d.path) o.d.path = clone(b.d.path); n++; }
    }
  }
  for (const o of sh.objects) if (o.type === 'path' && !o.d.path) { o.d.path = { n: [], closed: false }; n++; }
  return n;
}
