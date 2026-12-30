// Copiar e colar valores. Duas áreas de transferência separadas, ambas sem depender da interface:
//   · quadro  — os valores das propriedades animadas num quadro da timeline;
//   · aspeto  — cores, contorno, opacidade, efeitos e estilo de texto de um objeto para outro.
// Nenhuma das duas toca em nomes, ids, hierarquia, articulações ou geometria que não tenha sido copiada.
import type { InterpT, Obj, ObjType, Shot, Track } from './types';
import { bakeCycle, cycleFrame, evalTrack, setKey } from '../engine/anim';
import { defaultD, defaultP } from '../engine/scene';
import { objOf, setProp, type KeySel } from './ops';
import { clone } from './util';

// ───────────── valores de um quadro ─────────────
export interface FrameVal { id: string; prop: string; v: any; i: InterpT; c?: any; sp?: any }
export interface FrameClip { f: number; /** objetos de onde vieram os valores */ from: { id: string; name: string }[]; vals: FrameVal[] }
const nodes = (v: any) => (v && Array.isArray(v.n) ? v.n.length : 0);

/** Copia só as propriedades com chave neste quadro. Num quadro sem chaves, copia o valor que as animadas têm ali. */
export function copyFrame(shot: Shot, f: number, sel: string[] = [], only?: KeySel[]): FrameClip | null {
  const ids = sel.length ? sel : Object.keys(shot.tracks), vals: FrameVal[] = [];
  const all = only?.length ? only.filter((k) => k.f === f).map((k) => [k.id, k.prop] as const)
    : ids.flatMap((id) => Object.entries(shot.tracks[id] ?? {}).filter(([, tr]) => tr.k.length).map(([prop]) => [id, prop] as const));
  const keyed = all.filter(([id, prop]) => shot.tracks[id]?.[prop]?.k.some((k) => k.f === f));
  for (const [id, prop] of keyed.length ? keyed : all) {
    const tr = shot.tracks[id]?.[prop]; if (!tr) continue;
    const k = tr.k.find((q) => q.f === f), v = k ? k.v : evalTrack(tr, f); if (v === undefined) continue;
    vals.push({ id, prop, v: clone(v), i: k?.i ?? 'easeInOut', ...(k?.c ? { c: clone(k.c) } : {}), ...(k?.sp ? { sp: clone(k.sp) } : {}) });
  }
  if (!vals.length) return null;
  const from = [...new Set(vals.map((v) => v.id))].map((id) => ({ id, name: id === 'camera' ? 'Câmara' : objOf(shot, id)?.name ?? id }));
  return { f, from, vals };
}

/** Para onde iria cada valor, sem mudar nada. Com um só objeto copiado e outro escolhido, o destino é o escolhido. */
export function framePlan(shot: Shot, clip: FrameClip, sel: string[] = []): { to: string; val: FrameVal }[] {
  const ids = clip.from.map((q) => q.id), mine = sel.filter((id) => ids.includes(id));
  const other = !mine.length && sel.length === 1 && ids.length === 1 && ids[0] !== 'camera' && sel[0] !== 'camera' ? sel[0] : null;
  if (sel.length && !mine.length && !other) return [];
  const out: { to: string; val: FrameVal }[] = [];
  for (const val of clip.vals) {
    if (mine.length && !mine.includes(val.id)) continue;
    const to = other ?? val.id;
    if (to === 'camera') { out.push({ to, val }); continue; }
    const o = objOf(shot, to); if (!o || o.locked) continue;
    if (other) {
      if (val.prop === 'shape') { if (o.type !== 'path' || nodes(o.d.path) !== nodes(val.v)) continue; } // só entre caminhos com os mesmos nós
      else if (typeof o.p[val.prop] !== typeof val.v) continue; // a propriedade não existe neste tipo de objeto
      if (o.d.joint && (val.prop === 'x' || val.prop === 'y')) continue; // uma peça unida não sai da junta
    }
    out.push({ to, val });
  }
  return out;
}

/** Cola no quadro f. Só grava as propriedades copiadas; uma animação que nasça agora mantém os quadros anteriores. */
export function pasteFrame(shot: Shot, clip: FrameClip, f: number, sel: string[] = []): KeySel[] {
  const done: KeySel[] = [];
  for (const { to, val } of framePlan(shot, clip, sel)) {
    const row = (shot.tracks[to] ??= {}); let tr: Track | undefined = row[val.prop];
    if (!tr) {
      const base = to === 'camera' ? (shot.cam as any)[val.prop] : val.prop === 'shape' ? objOf(shot, to)?.d.path : objOf(shot, to)?.p[val.prop];
      tr = row[val.prop] = { k: f > 0 && base !== undefined ? [{ f: 0, v: clone(base), i: 'hold' }] : [] };
    } else if (tr.cycle && tr.cycle !== 'none' && cycleFrame(tr, f) !== f) bakeCycle(tr, shot.dur);
    const old = tr.k.find((k) => k.f === f);
    setKey(tr, f, clone(val.v), old ? undefined : val.i); // numa chave que já existia, a suavização dela fica
    if (!old) { const k = tr.k.find((q) => q.f === f)!; if (val.c) k.c = clone(val.c); if (val.sp) k.sp = clone(val.sp); }
    done.push({ id: to, prop: val.prop, f });
  }
  return done;
}

// ───────────── aspeto de um objeto ─────────────
export type StyleKind = 'fill' | 'stroke' | 'opacity' | 'fx' | 'text';
export const STYLE_KINDS: [StyleKind, string, string][] = [
  ['fill', 'Preenchimento', 'cor, degradê, padrão'], ['stroke', 'Contorno', 'cor, espessura, traço'],
  ['opacity', 'Opacidade e mistura', 'opacidade, modo de mistura'], ['fx', 'Efeitos', 'desfoque, sombra, brilho, distorção'], ['text', 'Estilo do texto', 'fonte, negrito, espaçamento'],
];
const FX = ['blur', 'shadow', 'shadowX', 'shadowY', 'shadowBlur', 'glow', 'distort'];
const PAINTED = new Set<ObjType>(['rect', 'ellipse', 'polygon', 'star', 'path', 'text']);
export interface StyleClip { name: string; type: ObjType; p: Record<string, any>; d: Record<string, any>; blend: string; kinds: StyleKind[] }
/** Que grupos de propriedades este tipo de objeto tem. */
export const kindsOf = (type: ObjType): StyleKind[] => [...(PAINTED.has(type) ? (['fill', 'stroke'] as const) : []), ...(type === 'bone' || type === 'ctrl' ? [] : (['opacity', 'fx'] as const)), ...(type === 'text' ? (['text'] as const) : [])];

/** `p`: valores resolvidos no quadro atual, para copiar o que se vê. */
export function copyStyle(o: Obj, p: Record<string, any> = o.p): StyleClip {
  const take = (ks: string[]) => Object.fromEntries(ks.filter((k) => p[k] !== undefined).map((k) => [k, clone(p[k])]));
  return { name: o.name, type: o.type, blend: o.blend || 'normal', kinds: kindsOf(o.type), p: take(['fill', 'fill2', 'stroke', 'strokeWidth', 'opacity', 'tracking', ...FX]),
    d: clone({ paint: o.d.paint, stroke: o.d.stroke, fx: o.d.fx, ...(o.type === 'text' ? { font: o.d.text?.font, bold: !!o.d.text?.bold } : {}) }) };
}
/** Cola só o aspeto. Devolve quantos objetos mudaram e que grupos foram mesmo aplicados. */
export function pasteStyle(shot: Shot, clip: StyleClip, ids: string[], want: StyleKind[], frame: number, auto = false, interp: InterpT = 'easeInOut', noAnim = false): { count: number; kinds: StyleKind[] } {
  const used = new Set<StyleKind>(); let count = 0;
  for (const id of ids) {
    const o = objOf(shot, id); if (!o || o.locked) continue;
    const can = kindsOf(o.type).filter((k) => want.includes(k) && clip.kinds.includes(k)); if (!can.length) continue;
    const put = (k: string) => { if (clip.p[k] === undefined || (!(k in o.p) && !(k in defaultP(o.type)))) return; setProp(shot, id, k, clone(clip.p[k]), frame, auto, interp, noAnim); };
    for (const k of can) {
      used.add(k);
      if (k === 'fill') { put('fill'); put('fill2'); if (clip.d.paint) o.d.paint = clone(clip.d.paint); }
      else if (k === 'stroke') {
        put('stroke'); put('strokeWidth');
        // As pontas de uma linha dividida por uma dobra pertencem à dobra: ficam como estão.
        const was = o.d.stroke ?? {}, half = o.d.joint?.mode === 'line' || shot.objects.some((q) => q.parent === id && q.d.joint?.mode === 'line');
        if (clip.d.stroke) o.d.stroke = { ...defaultD(o.type).stroke, ...clone(clip.d.stroke), ...(half ? { vs: was.vs ?? 1, ve: was.ve ?? 1 } : {}), ...(was.do !== undefined ? { do: was.do } : {}) };
      } else if (k === 'opacity') { put('opacity'); o.blend = clip.blend; }
      else if (k === 'fx') { FX.forEach(put); if (clip.d.fx) o.d.fx = clone(clip.d.fx); }
      else { put('tracking'); if (o.d.text) { if (clip.d.font) o.d.text.font = clip.d.font; o.d.text.bold = clip.d.bold; } }
    }
    count++;
  }
  return { count, kinds: STYLE_KINDS.map(([k]) => k).filter((k) => used.has(k)) };
}
