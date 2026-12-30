// Creator Lab — edição quadro a quadro. Um ajuste não apaga a animação: soma-se a ela em trilhas próprias (aX, aY, aR, aSx, aSy, z, shape)
// e vale do quadro em que foi feito até ao ajuste seguinte. Vivem em `r.ed.tracks`, a mesma gaveta das chaves feitas no editor, por isso
// sobrevivem a trocar de ação, a atualizar no editor e a guardar. Aqui só há funções puras sobre a receita.
import type { Evald, Key, PathData, R, Track } from '../core/types';
import { evalTrack } from '../engine/anim';
import { ap } from '../engine/geom';
import { stackOf, Z_ALL } from '../engine/order';
import { clone } from '../core/util';
import { idOf, PART_NAMES } from './build';
import { cycleDur, handTurn, supinate } from './motion';
import { VIEWS, type Recipe, type Side, type View } from './model';

export type Scope = 'one' | 'on' | 'all';
export type Trans = 'cut' | 'soft' | 'elastic';
export const OFF: Record<string, number> = { aX: 0, aY: 0, aR: 0, aSx: 1, aSy: 1 };
export const CHANNELS = [...Object.keys(OFF), 'z', 'shape'];
/** Trilhas de formas: já existem na animação; só conta como edição a chave que difere dela. */
const FORMS = ['hand', 'viseme', 'eye'];
const BACK: Record<string, string> = { aX: 'x', aY: 'y', aR: 'rotation', aSx: 'scaleX', aSy: 'scaleY' };
export const CHAN: Record<string, string> = Object.fromEntries(Object.entries(BACK).map(([a, b]) => [b, a]));
const r3 = (v: number) => Math.round(v * 1000) / 1000;
type Tracks = Recipe['ed']['tracks'];

const row = (r: Recipe, lk: string, ch: string): Track | null => r.ed.tracks[lk]?.[ch]?.v ?? null;
const put = (r: Recipe, lk: string, ch: string, v: Track | null, b: Track | null = null): Recipe => { const tracks: Tracks = { ...r.ed.tracks, [lk]: { ...r.ed.tracks[lk] } }; if (v?.k.length) tracks[lk][ch] = { v, b }; else delete tracks[lk][ch]; if (!Object.keys(tracks[lk]).length) delete tracks[lk]; return { ...r, ed: { ...r.ed, tracks } }; };
/** Uma rampa é a chave que prepara a transição suave ou elástica para a edição seguinte. */
const isRamp = (k: Key[], i: number) => i > 0 && i < k.length - 1 && k[i].i !== 'hold' && k[i].i !== 'linear' && k[i + 1].i === 'hold';
/** Limites da ação onde está o quadro: `a` incluído, `b` excluído. */
export function clipRange(r: Recipe, f: number, end: number): [number, number, number] { const l = [...r.clips].sort((x, y) => x.at - y.at); let i = 0; while (i < l.length - 1 && l[i + 1].at <= f) i++; return [l[i]?.at ?? 0, l[i + 1]?.at ?? end, r.clips.indexOf(l[i])]; }

/** Grava um valor num quadro. `base` é o valor de quem não tem ajuste. */
export function write(r: Recipe, lk: string, ch: string, value: any, f: number, base: any, scope: Scope, trans: Trans, end: number): Recipe {
  const t = row(r, lk, ch), num = typeof value === 'number', V = num ? r3(value) : value, at = (k: Key[], x: number) => { let v = base; for (const q of k) if (q.f <= x && q.i !== undefined && !(q.f > x)) v = q.v; return v; }; let k: Key[] = (t?.k ?? []).map((q) => ({ ...q })).filter((_, i, l) => !isRamp(l, i));
  if (scope === 'all') {
    const [a, b] = clipRange(r, f, end), was = at(k, f), mul = /^aS/.test(ch), shift = (v: any) => (num && typeof v === 'number' && ch !== 'z' ? r3(mul ? (v * V) / (was || 1) : v + V - was) : V), after = at(k, b), inside = k.filter((q) => q.f >= a && q.f < b), start = at(k, a);
    k = [...k.filter((q) => q.f < a || q.f >= b), ...inside.map((q) => ({ ...q, v: shift(q.v) }))]; if (!inside.some((q) => q.f === a)) k.push({ f: a, v: shift(start), i: 'hold' }); if (b < end && !k.some((q) => q.f === b)) k.push({ f: b, v: after, i: 'hold' }); if (a > 0 && !k.some((q) => q.f < a)) k.push({ f: 0, v: base, i: 'hold' });
  } else {
    const before = at(k, f - 1), next = at(k, f + 1); if (f > 0 && !k.some((q) => q.f < f)) k.push({ f: 0, v: base, i: 'hold' }); k = [...k.filter((q) => q.f !== f), { f, v: V, i: 'hold' }]; if (scope === 'one' && !k.some((q) => q.f === f + 1)) k.push({ f: f + 1, v: next, i: 'hold' });
    k.sort((x, y) => x.f - y.f); if (trans !== 'cut' && f > 0 && ch !== 'z') { const i = k.findIndex((q) => q.f === f), prev = k[i - 1]?.f ?? 0, s = Math.max(prev, f - (trans === 'soft' ? 6 : 10)), ramp: Key = { f: s, v: before, i: trans === 'soft' ? 'easeInOut' : 'spring' }; k = [...k.filter((q) => q.f !== s), ramp]; }
  }
  k.sort((x, y) => x.f - y.f); const same = (a2: any, b2: any) => a2 === b2 || JSON.stringify(a2) === JSON.stringify(b2); if (k.every((q) => same(q.v, base))) return put(r, lk, ch, null);
  return put(r, lk, ch, { k });
}
/** Valor do ajuste num quadro. */
export const offAtF = (r: Recipe, lk: string, ch: string, f: number): any => { const t = row(r, lk, ch); return t?.k.length ? evalTrack(t, f) : OFF[ch]; };

/** Quadros com edições numa vista (de uma peça ou de todas). As voltas ao normal e as rampas não contam. */
export function marks(r: Recipe, v: View, only?: string[]): number[] {
  const out = new Set<number>(); for (const [lk, chs] of Object.entries(r.ed.tracks)) { if (!lk.startsWith(v + '/') || (only && !only.includes(lk))) continue; for (const ch of CHANNELS) { const k = chs[ch]?.v?.k; if (k) k.forEach((q, i) => { const back = i > 0 && k[i - 1].f === q.f - 1 && (i > 1 ? JSON.stringify(k[i - 2].v) === JSON.stringify(q.v) : neutral(ch, q.v)); if (!back && !isRamp(k, i) && !(i === 0 && q.f === 0 && k.length > 1 && (ch === 'shape' || neutral(ch, q.v)))) out.add(q.f); }); } for (const ch of FORMS) { const x = chs[ch]; if (x?.v && ch !== 'eye') for (const q of x.v.k) if (q.f > 0 && (x.b?.k.length ? evalTrack(x.b, q.f) : 0) !== q.v) out.add(q.f); } } return [...out].sort((a, b) => a - b);
}
const neutral = (ch: string, v: any) => (ch in OFF ? Math.abs(v - OFF[ch]) < 1e-3 : ch === 'z' ? !v : false);
export type Pose = Record<string, Record<string, any>>;
/** Ajustes em vigor num quadro, para copiar. */
export function poseOffsets(r: Recipe, v: View, f: number, only?: string[]): Pose { const out: Pose = {}; for (const [lk, chs] of Object.entries(r.ed.tracks)) { if (!lk.startsWith(v + '/') || (only && !only.includes(lk))) continue; for (const ch of CHANNELS) { const x = chs[ch]?.v; if (x?.k.length) (out[lk.slice(v.length + 1)] ??= {})[ch] = clone(evalTrack(x, f)); } } return out; }
/** Tira as edições de um quadro: o que vinha de trás continua. */
export function resetFrame(r: Recipe, v: View, f: number, only?: string[]): Recipe {
  let n = r; for (const [lk, chs] of Object.entries(r.ed.tracks)) { if (!lk.startsWith(v + '/') || (only && !only.includes(lk))) continue; for (const ch of [...CHANNELS, ...FORMS]) { const k = chs[ch]?.v?.k; if (!k?.some((q) => q.f === f)) continue; if (FORMS.includes(ch)) { const g = chs[ch].b, l = k.filter((q) => q.f !== f); n = put(n, lk, ch, l.every((q) => (g?.k.length ? evalTrack(g, q.f) : 0) === q.v) ? null : { k: l }, g); continue; } let l = k.filter((q, i) => !isRamp(k, i) && q.f !== f); const i = l.findIndex((q) => q.f === f + 1), prev = l.filter((q) => q.f < f).pop(); if (i >= 0 && prev && JSON.stringify(prev.v) === JSON.stringify(l[i].v)) l = l.filter((_, j) => j !== i); n = put(n, lk, ch, l.length && !l.every((q) => neutral(ch, q.v)) ? { k: l } : null); } } return n;
}
export function resetPart(r: Recipe, lks: string[]): Recipe { let n = r; for (const lk of lks) for (const ch of [...CHANNELS, ...FORMS]) if (r.ed.tracks[lk]?.[ch]) n = put(n, lk, ch, null); return n; }
/** Repete o retoque deste quadro em todos os ciclos da ação, com a volta ao normal que ele tiver. */
export function repeatCycles(r: Recipe, v: View, f: number, fps: number, end: number, only?: string[]): { r: Recipe; n: number } {
  const [a, b, ci] = clipRange(r, f, end), span = r.clips[ci] ? cycleDur(r.clips[ci], fps) : 0; let n = r, count = 0; if (span < 2) return { r, n: 0 }; const at: number[] = []; for (let x = f - Math.floor((f - a) / span) * span; x < b && at.length < 80; x += span) at.push(x); count = at.length;
  for (const [lk, chs] of Object.entries(r.ed.tracks)) { if (!lk.startsWith(v + '/') || (only && !only.includes(lk))) continue; for (const ch of CHANNELS) { const k = chs[ch]?.v?.k, i = k?.findIndex((q) => q.f === f) ?? -1; if (!k || i < 0) continue; const from = i > 0 && isRamp(k, i - 1) ? i - 1 : i; let to = i; while (to + 1 < k.length && k[to + 1].f - f < span && !isRamp(k, to + 1)) to++; const block = k.slice(from, to + 1), S = block[0].f - f, E = Math.max(1, block[block.length - 1].f - f), keep = k.filter((q) => !at.some((x) => q.f >= x + S && q.f <= x + E)); const l = [...keep, ...at.flatMap((x) => block.map((q) => ({ ...clone(q), f: x + q.f - f })))].filter((q) => q.f >= 0).sort((x, y) => x.f - y.f), base = ch === 'shape' ? k[0].v : OFF[ch] ?? 0; if (l[0].f > 0) l.unshift({ f: 0, v: base, i: 'hold' }); n = put(n, lk, ch, { k: l.filter((q, j) => !j || q.f !== l[j - 1].f) }); } }
  return { r: n, n: count };
}

// ───────────── camadas (A2) ─────────────
/** Peças que se podem escolher: as articulações e os acessórios que têm mais do que uma forma. */
export const EXTRA_PARTS: [string, string, string[]][] = [['hairF', 'Cabelo da frente', ['hairF']], ['hat', 'Chapéu', ['hat.']], ['glasses', 'Óculos', ['glasses.']], ['beard', 'Barba', ['beard', 'must', 'goat']], ['neckwear', 'Pescoço', ['torso.tie', 'torso.tknot', 'torso.bow', 'torso.tails', 'torso.bowtie', 'torso.scarf', 'torso.chain', 'torso.pend']], ['bag', 'Mala', ['bag.']]];
export const LIMBS = ['head', 'hairB', 'face', 'mouth', 'torso', 'hips', 'skirt', 'coat', 'armR', 'foreR', 'handR', 'armL', 'foreL', 'handL', 'thighR', 'shinR', 'footR', 'thighL', 'shinL', 'footL', 'eyeR', 'eyeL', 'browR', 'browL'];
/** Peça a que cada uma está presa: para subir na seleção e no caminho de migalhas. */
export const PARENT: Record<string, string> = { eyeR: 'head', eyeL: 'head', browR: 'head', browL: 'head', head: 'torso', hairF: 'head', hairB: 'head', hat: 'head', glasses: 'head', beard: 'head', mouth: 'head', neckwear: 'torso', bag: 'torso', torso: 'hips', armR: 'torso', armL: 'torso', foreR: 'armR', foreL: 'armL', handR: 'foreR', handL: 'foreL', skirt: 'hips', coat: 'hips', thighR: 'hips', thighL: 'hips', shinR: 'thighR', shinL: 'thighL', footR: 'shinR', footL: 'shinL' };
export const partName = (p: string) => PART_NAMES[p] ?? EXTRA_PARTS.find((x) => x[0] === p)?.[1] ?? p;
interface Named { d: any }
export function membersOf(v: string, part: string, objs: Named[]): string[] { const x = EXTRA_PARTS.find((q) => q[0] === part); if (!x) return objs.some((o) => o.d.lk === `${v}/${part}`) ? [`${v}/${part}`] : []; return objs.map((o) => o.d.lk as string).filter((k) => k?.startsWith(v + '/') && x[2].some((q) => { const n = k.slice(v.length + 1); return q.endsWith('.') ? n.startsWith(q) : n === q || n.startsWith(q); })); }
export const partsIn = (v: string, objs: Named[]): string[] => [...EXTRA_PARTS.map((x) => x[0]), ...LIMBS].filter((p) => membersOf(v, p, objs).length);
/** Peça escolhível a que pertence uma camada. */
export function partOfLayer(lk: string, up: (lk: string) => string | null): string | null { for (let k: string | null = lk; k; k = up(k)) { const n = k.split('/')[1]; if (!n) return null; const x = EXTRA_PARTS.find((q) => q[2].some((z) => (z.endsWith('.') ? n.startsWith(z) : n === z || (z !== 'beard' && z.startsWith('torso.') && n.startsWith(z))))); if (x) return x[0]; if (LIMBS.includes(n) && n !== 'face') return n; } return null; }
type Box = [number, number, number, number];
const boxOf = (r: R): Box => { const b: Box = [1e9, 1e9, -1e9, -1e9], go = (q: R) => { if (q.off || q.p.opacity <= 0.001) return; if (q.o.type === 'path') for (const n of (q.p.shape ?? q.o.d.path).n) { const [x, y] = ap(q.m, n.x, n.y); b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); } q.kids.forEach(go); }; go(r); return b; };
const touch = (a: Box, b: Box) => a[0] < b[2] - 1 && b[0] < a[2] - 1 && a[1] < b[3] - 1 && b[1] < a[3] - 1;
export type Move = 'front' | 'up' | 'down' | 'back' | 'reset';
/** Novo `z` de uma peça. Um passo passa por cima (ou por baixo) da próxima peça que ela toca: carregar no botão vê-se sempre. */
export function nextZ(ev: Evald, id: string, how: Move): number {
  if (how === 'front') return Z_ALL; if (how === 'back') return -Z_ALL; if (how === 'reset') return 0; const s = stackOf(ev.byId, id), me = ev.byId.get(id); if (!s || !me) return 0; const b = boxOf(me); let i = s.at;
  if (how === 'up') { while (i < s.rest.length && !touch(boxOf(s.rest[i]), b)) i++; i = Math.min(s.rest.length, i + 1); return i >= s.rest.length ? Z_ALL : i - s.nat; }
  i--; while (i >= 0 && !touch(boxOf(s.rest[i]), b)) i--; return i <= 0 ? -Z_ALL : i - s.nat;
}
/** Entre que peças está: «à frente de Tronco · atrás de Cabeça». */
export function placeOf(ev: Evald, id: string): { over: string | null; under: string | null } {
  const s = stackOf(ev.byId, id), me = ev.byId.get(id); if (!s || !me) return { over: null, under: null }; const b = boxOf(me), name = (r?: R) => { for (let q = r; q; q = q.o.parent ? ev.byId.get(q.o.parent) : undefined) { const n = String(q.o.d.lk ?? '').split('/')[1]; if (n && PART_NAMES[n]) return PART_NAMES[n]; } return null; };
  return { over: name(s.rest.slice(0, s.at).reverse().find((q) => touch(boxOf(q), b))), under: name(s.rest.slice(s.at).find((q) => touch(boxOf(q), b))) };
}

// ───────────── pose ─────────────
/** Rotação própria da peça sem o ajuste, que é a que a animação dá. */
export const baseRot = (q: R) => q.p.rotation - (q.p.aR || 0);
/** Valor a gravar para uma forma de mão: com o braço erguido, ou ao apontar de frente, a mão roda e mostra a palma (valores 7 a 13). */
export function handValue(angle: (part: string) => number, v: string, part: string, i: number): number {
  const q = part.slice(-1) as Side, base = VIEWS[v as View].base; if (base === 'front' && i === 3) return 10;
  const rot: Record<string, number> = {}; for (const p of ['torso', 'arm' + q, 'fore' + q, 'hand' + q]) rot[p + '.rotation'] = angle(p) || 0;
  return i + (supinate(handTurn(rot, q, base)) ? 7 : 0);
}
export const byKey = (ev: Evald, v: string, part: string) => ev.byId.get(idOf(`${v}/${part}`));
/** Joelhos e cotovelos não dobram ao contrário. Só de lado e a 3/4: de frente, o encurtamento muda o sentido do ângulo. */
export function limit(part: string, rot: number, base: string): number { const a = ((((rot + 180) % 360) + 360) % 360) - 180; if (base !== 'side' && base !== 'q') return a; if (part.startsWith('shin')) return Math.max(-4, Math.min(152, a)); if (part.startsWith('fore')) return Math.max(-156, Math.min(6, a)); if (part === 'head') return Math.max(-58, Math.min(58, a)); if (part.startsWith('foot')) return Math.max(-75, Math.min(60, a)); return a; }
/** Espelha a pose: direita ↔ esquerda. De frente e de costas os ângulos trocam de sinal; de lado mantêm-se. */
export function mirrored(ev: Evald, v: string, base: string): Record<string, number> { const out: Record<string, number> = {}, s = base === 'front' || base === 'back' ? -1 : 1; for (const p of ['arm', 'fore', 'hand', 'thigh', 'shin', 'foot']) for (const [a, b] of [['R', 'L'], ['L', 'R']]) { const q = byKey(ev, v, p + a), w = byKey(ev, v, p + b); if (q && w) out[p + a] = r3(w.p.rotation * s - baseRot(q)); } if (s < 0) for (const p of ['torso', 'head']) { const q = byKey(ev, v, p); if (q) out[p] = r3(-q.p.rotation - baseRot(q)); } return out; }
export type { PathData };
