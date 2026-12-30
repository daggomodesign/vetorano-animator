// Creator Lab — estado da sala. Independente do editor: tem o seu próprio desfazer e um rascunho que sobrevive a fechar a app.
import { create } from 'zustand';
import type { LibItem, Shot } from '../core/types';
import { evalTrack } from '../engine/anim';
import { newShot } from '../engine/scene';
import { shotOf } from '../core/ops';
import { useApp } from '../core/store';
import { listLib, putLib } from '../io/db';
import { clone, uid } from '../core/util';
import { tLab as t } from '../i18n';
import type { ActionId, Adj, Clip, Recipe, Side, Slot, View } from './model';
import { fixRecipe, MAIN_VIEWS, measure, newClip, newRecipe, noEdits, slotDef, viewByIndex, VIEWS, viewsOf } from './model';
import { build, idOf } from './build';
import { clipRange, membersOf, OFF, write, type Scope, type Trans } from './frames';
import { actionDef, bake, clipLen, cycleDur, ground, plan, project, REST } from './motion';
import { absorb, finalTracks, mergeRecipe, place, type Report } from './sync';
import { piecesOf } from './art';

export type Room = 'home' | 'model' | 'acervo' | 'elenco';
export type LabTab = 'pieces' | 'adjust' | 'colors' | 'anim';
export interface Link { project: string; shot: string; root: string; /** receita quando o personagem foi aberto ou enviado, para juntar as mudanças dos dois lados */ r0?: Recipe }
interface L {
  room: Room; r: Recipe; undo: Recipe[]; redo: Recipe[]; view: number; tab: LabTab; slot: Slot; side: 'both' | Side; scope: 'all' | 'view'; sel: string | null; tool: 'look' | 'nodes' | 'rig' | 'pro'; /** Rig avançado: editar quadro a quadro */ pro: Pro | null; /** nós escolhidos */ nodes: number[]; /** segmento escolhido */ seg: { i: number; t: number } | null; /** 0 = contorno; 1… = traço interior */ sub: number; many: boolean; /** simetria opcional de nós na mesma forma */ nodeSym: 'none' | 'x' | 'y'; /** painel recolhido, para dar o ecrã ao desenho */ mini: boolean; part: string | null; /** seleção de várias peças no quadro a quadro (vazia: só `part`) */ picks: string[]; clip: number; reach: 'key' | 'soft' | 'all'; everyView: boolean;
  playing: boolean; frame: number; focus: boolean; /** forma de boca, mão ou olho mostrada na pose de repouso, para a poder retocar */ show: { viseme?: number; hand?: number; eye?: number }; link: Link | null; saved: string | null; report: Report | null; send: boolean; /** receita já enviada ou guardada */ sent: Recipe | null; ask: 'leave' | null;
  set: (p: Partial<L>) => void; edit: (f: (r: Recipe) => Recipe) => void; begin: () => void; live: (f: (r: Recipe) => Recipe) => void; end: () => void; cancel: () => void; doUndo: () => void; doRedo: () => void;
}
export type ProTool = 'select' | 'move' | 'rotate' | 'scale' | 'pull' | 'nodes';
export interface Pro { tool: ProTool; scope: Scope; trans: Trans; /** esticar mantém o volume */ vol: boolean; limits: boolean; onion: boolean; /** mostra a animação sem as edições */ before: boolean; hid: string[]; lock: string[]; solo: boolean; every: boolean }
export const PRO0: Pro = { tool: 'select', scope: 'on', trans: 'cut', vol: false, limits: true, onion: false, before: false, hid: [], lock: [], solo: false, every: false };
export const setPro = (p: Partial<Pro>) => useLab.setState((s) => ({ pro: { ...(s.pro ?? PRO0), ...p } }));
/** A ferramenta escolhida no quadro a quadro manda sempre: reproduzir, mudar de quadro ou de ângulo não a trocam. */
export const proTool = (pro: Pro) => (pro.tool === 'nodes' ? 'nodes' : 'pro');
/** Peças selecionadas no quadro a quadro: a lista, se houver várias, ou a peça ativa. */
export const picked = (s: { part: string | null; picks: string[] }): string[] => (s.picks.length ? s.picks : s.part ? [s.part] : []);
export function enterPro(part: string | null = null) { const s = useLab.getState(), pro = s.pro ?? { ...PRO0 }; s.set({ tab: 'anim', tool: proTool(pro), pro, part: part ?? s.part ?? 'armR', picks: [], many: false, playing: false, mini: false, nodes: [], seg: null, sel: null, show: {} }); }
export const leavePro = () => useLab.setState({ pro: null, tool: 'look', nodes: [], seg: null, sel: null, picks: [], many: false });
/** Até onde se pode editar: a sequência, ou o plano do editor de onde o personagem veio. */
export function proEnd(r: Recipe, fps: number): number { const l = useLab.getState().link, p = useApp.getState().project, sh = l && p?.id === l.project ? p.scenes.flatMap((c) => c.shots).find((x) => x.id === l.shot) : null; return Math.max(spanOf(r, fps) * (r.clips.length === 1 && !r.clips[0].times ? 2 : 1), sh?.dur ?? 0, fps * 2); }
/** Grava um ajuste na peça escolhida (todas as formas, se for um acessório) e, se pedido, nos outros ângulos. */
export function writePart(r: Recipe, v: View, part: string, objs: { d: any }[], ch: string, value: (lk: string) => any, f: number, pro: Pro, end: number, base: (lk: string) => any = () => OFF[ch] ?? 0): Recipe {
  let n = r; for (const lk of membersOf(v, part, objs)) { const x = value(lk); n = write(n, lk, ch, x, f, base(lk), pro.scope, pro.trans, end); if (pro.every && ch !== 'shape' && ch !== 'z') for (const w of viewsOf(r)) if (w !== v) { const flip = (VIEWS[w].base === 'back') !== (VIEWS[v].base === 'back') && (ch === 'aR' || ch === 'aX'); n = write(n, w + lk.slice(v.length), ch, flip ? -x : x, f, base(lk), pro.scope, pro.trans, end); } } return n;
}
let base: Recipe | null = null;
/** Desfazer mantém a ação e a forma em que se estava a trabalhar. */
const after = (s: L, r: Recipe): Partial<L> => ({ clip: Math.min(s.clip, r.clips.length - 1), nodes: [], seg: null });
export const useLab = create<L>()((set, get) => ({
  room: 'home', r: newRecipe(), undo: [], redo: [], view: 0, tab: 'pieces', slot: 'head', side: 'both', scope: 'all', sel: null, tool: 'look', pro: null, nodes: [], seg: null, sub: 0, many: false, nodeSym: 'none', mini: false, part: null, picks: [], clip: 0, reach: 'soft', everyView: false,
  playing: true, frame: 0, focus: true, show: {}, link: null, saved: null, report: null, send: false, sent: null, ask: null,
  set: (p) => set(p),
  edit: (f) => { const s = get(), n = f(s.r); if (n !== s.r) set({ r: n, undo: [...s.undo.slice(-59), s.r], redo: [] }); },
  begin: () => { base = get().r; }, live: (f) => { base ??= get().r; set({ r: f(base) }); }, end: () => { const s = get(); if (base && base !== s.r) set({ undo: [...s.undo.slice(-59), base], redo: [] }); base = null; },
  cancel: () => { if (base) set({ r: base }); base = null; },
  doUndo: () => { const s = get(); if (!s.undo.length) return; set({ r: s.undo[s.undo.length - 1], undo: s.undo.slice(0, -1), redo: [...s.redo, s.r], ...after(s, s.undo[s.undo.length - 1]) }); },
  doRedo: () => { const s = get(); if (!s.redo.length) return; set({ r: s.redo[s.redo.length - 1], redo: s.redo.slice(0, -1), undo: [...s.undo, s.r], ...after(s, s.redo[s.redo.length - 1]) }); },
}));

// rascunho
let timer: any = null;
const DRAFT = 'lab-draft';
useLab.subscribe((s, w) => { if (s.r === w.r || s.room !== 'model') return; clearTimeout(timer); timer = setTimeout(() => { void saveDraft(); }, 700); });
export const saveDraft = () => { const s = useLab.getState(); return putLib(asItem(DRAFT, 'lab-draft', s.r.name, { r: s.r, link: s.link, saved: s.saved })).catch(() => { /* sem armazenamento */ }); };
export async function loadDraft(): Promise<{ r: Recipe; link: Link | null; saved: string | null } | null> { try { const it = (await listLib()).find((x) => x.id === DRAFT); return it ? { r: fixRecipe(it.data.r), link: it.data.link ?? null, saved: it.data.saved ?? null } : null; } catch { return null; } }
const asItem = (id: string, kind: string, name: string, data: any): LibItem => ({ id, kind, name, objects: [], tracks: {}, ik: [], ext: [0, 0, 1, 1], license: 'Criado pelo utilizador', tags: ['creator-lab'], data });
export const labKind = (it: LibItem) => it.kind.startsWith('lab-');

/** Vista desenhada para o índice escolhido: sem vistas próprias, o lado oposto é o espelho. */
export const drawnView = (r: Recipe, i: number): View => { const v = viewByIndex(i); return r.mir || i < 4 ? v : VIEWS[v].base; };
/** O assento só aparece ao sentar; ao escolhê-lo, fica à vista. */
export const showSeat = (sh: Shot) => { for (const o of sh.objects) if (o.role === 'seat') { o.p.opacity = 1; delete sh.tracks[o.id]?.opacity; } return sh; };
/** Plano com um só ângulo, para a pré-visualização e as miniaturas. */
export function labShot(r: Recipe, view: number, fps: number, anim: boolean): Shot {
  const v = drawnView(r, view), sh = newShot('lab', 1e6); sh.objects = build(r, [v]); sh.objects[0].p.view = view; if (!anim) return sh; const T = finalTracks(r, fps, sh.objects[0], [v]), live = new Set(sh.objects.map((o) => o.id));
  for (const k in T) { const id = idOf(k); if (k !== 'root' && live.has(id) && Object.keys(T[k]).length) sh.tracks[id] = T[k]; } return sh;
}
/** Um ciclo de uma só ação, tal como está preparado: é sobre ele que o modo avançado trabalha. */
export function clipShot(r: Recipe, view: number, fps: number, c: Clip): Shot { const v = drawnView(r, view), sh = labShot(r, view, fps, false), b = bake(r, v, c, fps); for (const [k, t2] of Object.entries(b.tracks)) { const i = k.lastIndexOf('.'), part = k.slice(0, i), id = idOf(part === 'shadow' ? 'shadow' : part === 'rig' ? v : `${v}/${part}`); if (sh.objects.some((o) => o.id === id)) (sh.tracks[id] ??= {})[k.slice(i + 1)] = t2; } return sh; }
export const labFps = () => useApp.getState().project?.fps ?? 24;
/** Duração mostrada na pré-visualização: a sequência inteira. */
export function spanOf(r: Recipe, fps: number): number { const p = plan(r, fps), l = p.segs[p.segs.length - 1]; return Math.max(1, Math.round(!l || Number.isFinite(l.len) ? p.total : p.total + (l.a.mid || (r.clips.length > 1 && l.ci < 0) ? 0 : l.at ? l.dur : 0))); }
/** Quanto o chão corre até ao quadro f (andar e correr no lugar). */
export const groundAt = (r: Recipe, view: number, f: number, fps: number): number => ground(r, viewByIndex(view), fps)(f);

// ───────────── peças, cores e ajustes ─────────────
export const setPiece = (slot: Slot, id: string) => useLab.getState().edit((r) => (r.parts[slot] === id ? r : { ...r, parts: { ...r.parts, [slot]: id } }));
export const adjKey = (slot: Slot, side: 'both' | Side, scope: 'all' | 'view', view: View) => (scope === 'view' ? view + ':' : '') + slot + (side !== 'both' && slotDef(slot).pair ? '.' + side : '');
export const withAdj = (r: Recipe, k: string, p: Partial<Adj>): Recipe => { const a: any = { ...r.adj[k], ...p }; for (const q of ['w', 'h']) if (a[q] === 1) delete a[q]; for (const q of ['x', 'y', 'r']) if (a[q] === 0) delete a[q]; if (a.c === undefined) delete a.c; const adj = { ...r.adj }; if (Object.keys(a).length) adj[k] = a; else delete adj[k]; return { ...r, adj }; };
const PAL = { skin: ['#f6d2b3', '#f2b98f', '#d9a066', '#b97848', '#8a5533', '#5c3a26'], hair: ['#1e1716', '#5a3420', '#a3602c', '#e0a030', '#b23c2a', '#7a7f8a', '#4b3a86'], cloth: ['#e4573d', '#2f7f79', '#34538a', '#8a4fb0', '#f2b134', '#4a9a52', '#d9578b', '#28313a', '#f4f1ea', '#6bb7d6'] };
export function randomRecipe(from: Recipe): Recipe {
  const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)], PIECES = piecesOf(from.style), some = (s: Slot, p: number) => (Math.random() < p ? pick(PIECES[s].filter(([i]) => i !== 'nenhum'))[0] : 'nenhum'), any = (s: Slot, no: string[] = []) => pick(PIECES[s].filter(([i]) => !no.includes(i)))[0];
  return { ...from, parts: { ...from.parts, head: any('head'), hair: any('hair'), eyes: any('eyes'), brows: any('brows', ['nenhum']), nose: any('nose', ['nenhum']), mouth: any('mouth'), beard: some('beard', 0.22), glasses: some('glasses', 0.25), hat: some('hat', 0.25), neck: some('neck', 0.2), extra: some('extra', 0.4), body: any('body'), arms: any('arms'), legs: any('legs'), hands: any('hands'), top: any('top', ['troncoNu']), bottom: any('bottom', ['cuecas']), shoes: any('shoes', ['descalco']) }, colors: { ...from.colors, skin: pick(PAL.skin), hair: pick(PAL.hair), eye: pick(['#3a6ea5', '#5b8a3a', '#6b4424', '#7a5aa0']), top: pick(PAL.cloth), accent: pick(PAL.cloth), bottom: pick(PAL.cloth), shoes: pick(PAL.cloth), hat: pick(PAL.cloth) }, adj: {}, ed: noEdits() };
}
export const PALETTE = PAL;

// ───────────── animação ─────────────
/** Encadeia os trechos: cada um começa quando o anterior acaba (os que vieram do editor mantêm o quadro escolhido). */
export function relay(r: Recipe, clips: Clip[], fps = labFps()): Recipe { let at = 0; const loop = clips.length > 1 ? r.loop : undefined; const out = clips.map((c, i): Clip => { const n = { ...c }; if ((i < clips.length - 1 || loop) && !n.times && !n.secs) n.times = Math.max(1, cycleDur(n, fps) < fps * 1.4 ? 3 : 1); if (!n.pin || !i) { n.at = i ? at : 0; if (!i) delete n.pin; } const len = clipLen(n, fps); at = n.at + (Number.isFinite(len) ? len : 0); return n; }); return { ...r, loop, clips: out }; }
export const setClip = (i: number, p: Partial<Clip>, live = false) => { const f = (r: Recipe) => relay(r, r.clips.map((c, j) => (j === i ? { ...c, ...p } : c))); if (live) useLab.getState().live(f); else useLab.getState().edit(f); };
/** Troca a ação de um trecho sem perder o tempo que ele ocupa na sequência. */
export const swapAction = (c: Clip, a: ActionId, alone: boolean): Clip => ({ ...c, action: a, keys: undefined, preset: undefined, times: alone ? (actionDef(a).stay ? 1 : 0) : c.times });
export function setAction(a: ActionId) { const s = useLab.getState(); s.edit((r) => relay(r, r.clips.map((c, j) => (j === s.clip ? swapAction(c, a, r.clips.length === 1) : c)))); s.set({ playing: true, part: null, ...(s.r.clips.length === 1 ? { frame: 0 } : {}) }); }
/** Acrescentar a segunda ação cria uma sequência, que por omissão recomeça no fim. */
export const withClip = (r: Recipe, a: ActionId, fps = labFps()): Recipe => { const n = { ...newClip(a), times: 0 }, solo = r.clips.length === 1; return relay({ ...r, loop: solo ? r.loop ?? true : r.loop }, [...r.clips, n], fps); };
export const addClip = (a: ActionId) => { const s = useLab.getState(); s.edit((r) => withClip(r, a)); const q = useLab.getState().r; s.set({ clip: q.clips.length - 1, playing: true, frame: q.clips[q.clips.length - 1].at }); };
export const moveClip = (i: number, d: 1 | -1) => { const s = useLab.getState(), j = i + d; if (j < 0 || j >= s.r.clips.length) return; s.edit((r) => { const l = r.clips.map((c) => ({ ...c, pin: undefined })); [l[i], l[j]] = [l[j], l[i]]; return relay(r, l); }); s.set({ clip: j }); };
/** Segundos que um trecho ocupa, tenha ou não duração própria. */
export const clipSecs = (c: Clip, fps = labFps()): number => { const l = clipLen(c, fps); return Math.round(((Number.isFinite(l) ? l : cycleDur(c, fps)) / fps) * 100) / 100; };
/** Grava uma mudança de pose no trecho escolhido. A trilha retocada guarda a original, para continuar a acompanhar as medidas. */
export function poseEdit(r: Recipe, ci: number, view: View, ch: Record<string, number>, f: number, reach: 'key' | 'soft' | 'all', fps: number): Recipe {
  const c = r.clips[ci]; if (!c) return r; const clean = bake(r, view, { ...c, keys: undefined }, fps), now = bake(r, view, c, fps), rest = project(r, measure(r, view), view, REST), keys = { ...c.keys }, dur = clean.dur, F = Math.max(0, Math.min(dur, Math.round(f))), W = Math.max(3, dur / 5), loops = !(c.times === 1);
  for (const [k, v] of Object.entries(ch)) {
    const g = clean.tracks[k]?.k ?? [{ f: 0, v: rest[k] ?? 0, i: 'linear' as const }], cur = clone(now.tracks[k]?.k ?? g), d = v - (evalTrack({ k: cur }, F) ?? 0); if (Math.abs(d) < 1e-4 && cur.some((q) => q.f === F)) continue; let ks = cur;
    if (reach === 'all') ks = cur.map((q) => ({ ...q, v: q.v + d }));
    else { const at = (x: number) => evalTrack({ k: cur }, x) ?? 0, put = (x: number) => { if (!ks.some((q) => q.f === x)) { ks = [...ks, { f: x, v: at(x), i: 'easeInOut' as const }].sort((a, b) => a.f - b.f); } }; if (cur.length === 1) { put(Math.max(0, Math.round(F - W))); put(Math.min(dur, Math.round(F + W))); if (loops) { put(0); put(dur); } } put(F);
      ks = ks.map((q) => { const e = loops ? Math.min(Math.abs(q.f - F), dur - Math.abs(q.f - F)) : Math.abs(q.f - F), w = q.f === F || (loops && (F === 0 || F === dur) && (q.f === 0 || q.f === dur)) ? 1 : reach === 'soft' && e < W ? Math.cos((e / W) * (Math.PI / 2)) ** 2 : 0; return w ? { ...q, v: q.v + d * w } : q; }); }
    keys[`${view}/${k}`] = { k: ks.map((q) => ({ ...q, v: Math.round(q.v * 1000) / 1000 })), b: g, dur };
  }
  return { ...r, clips: r.clips.map((x, i) => (i === ci ? { ...x, keys } : x)) };
}

// ───────────── presets ─────────────
export interface Preset { id: string; name: string; builtin?: boolean; clip: Omit<Clip, 'id' | 'at'> }
export async function listPresets(): Promise<Preset[]> { try { return (await listLib()).filter((x) => x.kind === 'lab-preset').map((x) => ({ id: x.id, name: x.name, clip: x.data })).sort((a, b) => a.name.localeCompare(b.name)); } catch { return []; } }
/** Guarda sempre como preset novo: os de origem são calculados pela app e não podem ser alterados. */
export async function savePreset(name: string, c: Clip, id = uid('pr')): Promise<string> { const { id: _i, at: _a, pin: _p, ...data } = clone(c) as any; await putLib(asItem(id, 'lab-preset', name, { ...data, preset: name })); return id; }
export const applyPreset = (p: Preset) => {
  const s = useLab.getState(), { fe, ...clip } = clone(p.clip) as any, at = s.r.clips[s.clip]?.at ?? 0;
  s.edit((r) => { let n = relay(r, r.clips.map((c, j) => (j === s.clip ? { ...clip, id: c.id, at: c.at, pin: c.pin, preset: p.name, ...(r.clips.length > 1 && c.secs ? { secs: c.secs } : {}) } : c)));
    // retoques quadro a quadro guardados com a animação: entram no sítio onde ela começa, nos ângulos que este personagem tem
    if (fe) { const [a, b] = clipRange(n, at, 1e9), tracks: any = { ...n.ed.tracks }; for (const [k, chs] of Object.entries(fe as Record<string, any>)) for (const [ch, x] of Object.entries(chs as Record<string, any>)) { const old = tracks[k]?.[ch]?.v?.k?.filter((q: any) => q.f < a || q.f >= b) ?? [], add = x.v.k.map((q: any) => ({ ...q, f: q.f + a })); if (add.length) tracks[k] = { ...tracks[k], [ch]: { v: { k: [...old, ...add].sort((m: any, z: any) => m.f - z.f) }, b: x.b ?? null } }; } n = { ...n, ed: { ...n.ed, tracks, at: n.ed.at ?? { clips: n.clips, loop: n.loop } } }; }
    return n; });
  s.set({ playing: true, frame: 0 });
};

// ───────────── entrar e sair ─────────────
export function openNew(r = newRecipe(t('Personagem'))) { base = null; useLab.setState({ room: 'model', r, undo: [], redo: [], view: 0, tab: 'pieces', slot: 'head', sel: null, tool: 'look', pro: null, nodes: [], seg: null, sub: 0, many: false, nodeSym: 'none', clip: 0, frame: 0, playing: true, link: null, saved: null, report: null, part: null, picks: [], side: 'both', scope: 'all', show: {}, sent: r, ask: null }); }
/** Há mudanças que ainda não foram para o projeto nem para «Os meus personagens»? */
export const pending = () => { const s = useLab.getState(); return s.room === 'model' && s.undo.length > 0 && s.r !== s.sent; };
/** Antes de abrir outro personagem por cima, o trabalho não enviado fica guardado como cópia. */
export async function keepDraft() { const s = useLab.getState(); if (!(s.undo.length > 0 && s.r !== s.sent)) return; const n = s.r.name + ' ' + t('(rascunho)'); await putLib({ ...asItem(uid('ch'), 'lab-char', n, { ...s.r, name: n }), ext: [-90, -300, 90, 10] }).catch(() => { /* sem armazenamento */ }); useApp.getState().toast(t('O trabalho que estava no Lab ficou em Os meus personagens como «{n}».', { n })); }
export const goLab = (room: Room = 'home') => { const a = useApp.getState(); if (a.penActive) return a.toast(t('Termine o caminho primeiro.')); useLab.setState({ room }); a.set({ screen: 'lab', playing: false, menu: null, dialog: null, sheet: null }); };
/** Abre no Lab o personagem escolhido no editor, com tudo o que lá foi mudado. */
export function editInLab(rootId: string) {
  const a = useApp.getState(), p = a.project, s = useLab.getState(); if (!p) return; const sh = shotOf(p, a.shotId), v = Math.round(evalView(sh, rootId, a.frame));
  if (s.link?.root === rootId && s.undo.length > 0 && s.r !== s.sent && confirm(t('O Lab tem mudanças de «{n}» que ainda não foram para o projeto. Continuar a partir delas? As edições feitas no editor também se mantêm.', { n: s.r.name }))) { useLab.setState({ view: v }); goLab('model'); return; }
  void keepDraft(); const r = absorb(sh, rootId, p.fps); openNew(r); useLab.setState({ link: { project: p.id, shot: a.shotId, root: rootId, r0: r }, view: v, tab: 'pieces' }); goLab('model');
}
const evalView = (sh: Shot, id: string, f: number) => { const o = sh.objects.find((x) => x.id === id), tr = sh.tracks[id]?.view; return Number((tr?.k.length ? evalTrack(tr, f) : o?.p.view) ?? 0) || 0; };
/** O personagem aberto no Lab ainda existe no projeto que está no editor? */
export function linkAlive(l: Link | null): boolean { const p = useApp.getState().project; return !!l && p?.id === l.project && p.scenes.some((s) => s.shots.some((q) => q.id === l.shot && q.objects.some((o) => o.id === l.root))); }
/** Põe o personagem no projeto aberto: atualiza o que lá estava ou insere um novo no plano escolhido. */
export function deliver(asNew = false, into?: string): Report | null {
  const a = useApp.getState(), s = useLab.getState(), p = a.project; if (!p) return null; let rep: Report | null = null; const linked = !asNew && linkAlive(s.link), shot = linked ? s.link!.shot : into ?? a.shotId, sh0 = shotOf(p, shot), n = sh0.objects.filter((o) => o.d.lab).length;
  if (shot !== a.shotId) a.setShot(shot); const r = linked ? mergeRecipe(s.r, s.link!.r0, absorb(sh0, s.link!.root, p.fps)) : s.r;
  const scale = Math.round(((p.height * 0.6) / 270) * 100) / 100, x = p.width / 2 + (n ? (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 150 * scale * 0.7 : 0);
  a.mutate(linked ? 'Atualizar personagem' : 'Inserir personagem', (d) => { rep = place(shotOf(d, shot), r, p.fps, { x, y: Math.round(p.height * 0.86), scale, view: s.view }, linked ? s.link!.root : null); });
  const R = rep as Report | null; if (!R) return null; a.set({ sel: [R.root], focus: null, screen: 'studio', playing: false }); useLab.setState({ r, sent: r, link: { project: p.id, shot, root: R.root, r0: r }, report: R, send: false, ask: null }); void saveDraft(); return R;
}
export const viewNames = (): [number, string][] => MAIN_VIEWS.map((v) => [VIEWS[v].i, VIEWS[v].n]);
