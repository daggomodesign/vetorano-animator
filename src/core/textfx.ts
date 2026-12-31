// Animação de texto num toque. Cada efeito escreve chaves comuns (que se veem e editam na timeline) e, quando mexe letra a
// letra, guarda em `d.text` só o modo de o desenhar. Nada aqui precisa de filtros, bibliotecas ou medidas do navegador.
//   p.reveal  0–1  quanto do texto já apareceu           d.text.write  { unit, style, cursor }
//   p.phase   seg. tempo do movimento contínuo           d.text.motion { k, amp, speed }
import type { InterpT, Obj, Shot } from './types';
import { evalTrack, setKey } from '../engine/anim';
import { objOf } from './ops';
import { shiftPivot } from './joints';
import { typoSteps } from '../engine/typo';

export type WriteStyle = 'cut' | 'fade' | 'rise' | 'drop' | 'slide' | 'spin' | 'scatter' | 'swing' | 'bounce';
export type TextUnit = 'letter' | 'word' | 'line' | 'all';
export type TextOrder = 'fwd' | 'rev' | 'center' | 'edges' | 'random';
/** `amt`: distância ou força; `soft`: quanto as unidades se sobrepõem (0–1); `order`: por onde começa; `dir`: lado. */
export interface Write { unit: TextUnit; style: WriteStyle; cursor?: boolean; fix?: string; cursorColor?: string; amt?: number; soft?: number; order?: TextOrder; dir?: 1 | -1 }
export interface Motion { k: 'wave' | 'bounce' | 'shake' | 'float' | 'pulse' | 'swing' | 'jelly' | 'neon' | 'rainbow'; amp: number; speed: number }
export type TextFxId = 'type' | 'ghost' | 'words' | 'typo' | 'rise' | 'drop' | 'pop' | 'fade' | 'blur' | 'slide' | 'spin' | 'scatter' | 'swingIn' | 'bounceIn' | 'lines' | 'stamp' | 'track' | 'zoomIn' | 'wave' | 'bounce' | 'shake' | 'float' | 'pulse' | 'swing' | 'jelly' | 'neon' | 'rainbow' | 'untype' | 'fadeOut' | 'popOut' | 'riseOut' | 'dropOut' | 'slideOut' | 'scatterOut' | 'spinOut' | 'wordsOut' | 'blurOut' | 'trackOut';
export interface TextFx { id: TextFxId; kind: 'in' | 'loop' | 'out'; name: string; hint: string; write?: Write; motion?: Motion; out?: Write }
export const TEXT_FX: TextFx[] = [
  { id: 'ghost', kind: 'in', name: 'Ghostwriter', hint: 'as letras surgem suaves, uma a uma', write: { unit: 'letter', style: 'fade' } },
  { id: 'type', kind: 'in', name: 'Máquina de escrever', hint: 'letra a letra, com cursor', write: { unit: 'letter', style: 'cut', cursor: true } },
  { id: 'typo', kind: 'in', name: 'Errar e corrigir', hint: 'engana-se, apaga e corrige', write: { unit: 'letter', style: 'cut', cursor: true } },
  { id: 'words', kind: 'in', name: 'Palavra a palavra', hint: 'bom para legendas', write: { unit: 'word', style: 'fade' } },
  { id: 'lines', kind: 'in', name: 'Linha a linha', hint: 'cada linha sobe ao lugar', write: { unit: 'line', style: 'rise', soft: 0.4 } },
  { id: 'rise', kind: 'in', name: 'Subir', hint: 'cada letra sobe ao lugar', write: { unit: 'letter', style: 'rise' } },
  { id: 'drop', kind: 'in', name: 'Cair', hint: 'cada letra cai no lugar', write: { unit: 'letter', style: 'drop' } },
  { id: 'bounceIn', kind: 'in', name: 'Quicar', hint: 'as letras caem e ressaltam', write: { unit: 'letter', style: 'bounce', soft: 0.7 } },
  { id: 'slide', kind: 'in', name: 'Deslizar', hint: 'chegam de lado e travam', write: { unit: 'letter', style: 'slide', soft: 0.35 } },
  { id: 'spin', kind: 'in', name: 'Girar', hint: 'cada letra endireita-se', write: { unit: 'letter', style: 'spin', soft: 0.45 } },
  { id: 'swingIn', kind: 'in', name: 'Pendurar', hint: 'balançam até parar', write: { unit: 'letter', style: 'swing', soft: 0.8 } },
  { id: 'scatter', kind: 'in', name: 'Juntar', hint: 'as letras vêm de todo o lado', write: { unit: 'letter', style: 'scatter', soft: 0.8, order: 'random' } },
  { id: 'pop', kind: 'in', name: 'Saltar', hint: 'cresce com mola' },
  { id: 'stamp', kind: 'in', name: 'Carimbo', hint: 'cai grande e bate no papel' },
  { id: 'zoomIn', kind: 'in', name: 'Aproximar', hint: 'vem do fundo' },
  { id: 'track', kind: 'in', name: 'Abrir letras', hint: 'o espaço entre letras assenta' },
  { id: 'fade', kind: 'in', name: 'Aparecer', hint: 'opacidade' },
  { id: 'blur', kind: 'in', name: 'Focar', hint: 'do desfocado ao nítido' },
  { id: 'wave', kind: 'loop', name: 'Onda', hint: 'as letras ondulam', motion: { k: 'wave', amp: 1, speed: 1 } },
  { id: 'bounce', kind: 'loop', name: 'Pular', hint: 'as letras saltitam', motion: { k: 'bounce', amp: 1, speed: 1 } },
  { id: 'swing', kind: 'loop', name: 'Balançar', hint: 'cada letra oscila', motion: { k: 'swing', amp: 1, speed: 1 } },
  { id: 'jelly', kind: 'loop', name: 'Gelatina', hint: 'mole e a tremelicar', motion: { k: 'jelly', amp: 1, speed: 1 } },
  { id: 'shake', kind: 'loop', name: 'Tremer', hint: 'susto, frio, impacto', motion: { k: 'shake', amp: 1, speed: 1 } },
  { id: 'float', kind: 'loop', name: 'Flutuar', hint: 'movimento lento', motion: { k: 'float', amp: 1, speed: 1 } },
  { id: 'pulse', kind: 'loop', name: 'Brilhar', hint: 'a luz corre pelas letras', motion: { k: 'pulse', amp: 1, speed: 1 } },
  { id: 'neon', kind: 'loop', name: 'Néon', hint: 'falha como um letreiro velho', motion: { k: 'neon', amp: 1, speed: 1 } },
  { id: 'rainbow', kind: 'loop', name: 'Arco-íris', hint: 'as cores passam pelas letras', motion: { k: 'rainbow', amp: 1, speed: 1 } },
  { id: 'untype', kind: 'out', name: 'Apagar letras', hint: 'desfaz a escrita' },
  { id: 'wordsOut', kind: 'out', name: 'Palavra a palavra', hint: 'as palavras vão-se', out: { unit: 'word', style: 'fade' } },
  { id: 'riseOut', kind: 'out', name: 'Voar', hint: 'as letras sobem e somem', out: { unit: 'letter', style: 'drop', soft: 0.4 } },
  { id: 'dropOut', kind: 'out', name: 'Cair', hint: 'as letras caem', out: { unit: 'letter', style: 'rise', soft: 0.4, amt: 1.6 } },
  { id: 'slideOut', kind: 'out', name: 'Deslizar', hint: 'saem de lado', out: { unit: 'letter', style: 'slide', soft: 0.35, dir: -1 } },
  { id: 'spinOut', kind: 'out', name: 'Girar', hint: 'caem a rodar', out: { unit: 'letter', style: 'spin', soft: 0.5, dir: -1 } },
  { id: 'scatterOut', kind: 'out', name: 'Espalhar', hint: 'cada uma para seu lado', out: { unit: 'letter', style: 'scatter', soft: 0.7, order: 'random' } },
  { id: 'fadeOut', kind: 'out', name: 'Desaparecer', hint: 'opacidade' },
  { id: 'blurOut', kind: 'out', name: 'Desfocar', hint: 'perde a nitidez' },
  { id: 'trackOut', kind: 'out', name: 'Afastar letras', hint: 'o espaço abre e some' },
  { id: 'popOut', kind: 'out', name: 'Encolher', hint: 'some no centro' },
];
export type Pace = 'slow' | 'normal' | 'fast';
const CPS: Record<Pace, number> = { slow: 8, normal: 15, fast: 28 }, SEC: Record<Pace, number> = { slow: 1.1, normal: 0.6, fast: 0.3 };
export const unitsOf = (text: string, unit: TextUnit) => (unit === 'all' ? 1 : unit === 'line' ? text.split('\n').length : unit === 'word' ? text.split(/\s+/).filter(Boolean).length : [...text].length);

/** Quantos quadros dura, conforme o tamanho do texto e o ritmo; nunca passa do fim do plano. */
export function fxFrames(fx: TextFx, text: string, pace: Pace, fps: number, room: number): number {
  const w = fx.write ?? fx.out ?? (fx.id === 'untype' ? { unit: 'letter' as const } : null), big = w && (w.unit === 'line' || w.unit === 'all'), s = fx.kind === 'loop' ? room / fps : w ? Math.max(big ? SEC[pace] : 0.35, unitsOf(text, w.unit) / (big ? CPS[pace] / 9 : w.unit === 'word' ? CPS[pace] / 4.5 : CPS[pace])) : SEC[pace];
  return Math.max(1, Math.min(Math.max(1, room), Math.round(s * fps)));
}
function span(sh: Shot, o: Obj, prop: string, f0: number, v0: any, f1: number, v1: any, i: InterpT, sp?: [number, number]) {
  const row = (sh.tracks[o.id] ??= {}), tr = (row[prop] ??= { k: [] }); tr.k = tr.k.filter((k) => k.f < f0 || k.f > f1); delete tr.cycle;
  setKey(tr, f0, v0, i); if (sp) tr.k.find((k) => k.f === f0)!.sp = sp; setKey(tr, f1, v1, 'linear');
  const mine = (o.d.text.auto ??= []) as string[]; if (!mine.includes(prop)) mine.push(prop);
}
const now = (sh: Shot, o: Obj, prop: string, f: number, d: number): number => { const tr = sh.tracks[o.id]?.[prop], v = tr ? evalTrack(tr, f) : undefined; return typeof v === 'number' ? v : typeof o.p[prop] === 'number' ? o.p[prop] : d; };

/** Aplica um efeito a partir do quadro `f`. Entrada, movimento e saída combinam-se; um novo da mesma família substitui o anterior. */
export function applyTextFx(sh: Shot, id: string, fxId: TextFxId, f: number, fps: number, pace: Pace = 'normal', opt: { end?: number; wrong?: string; amt?: number; ease?: InterpT } = {}): { from: number; to: number } | null {
  const o = objOf(sh, id), fx = TEXT_FX.find((q) => q.id === fxId); if (!o || o.type !== 'text' || o.locked || !fx) return null;
  const last = sh.dur - 1, text = String(o.d.text?.text ?? '');
  // Trocar de efeito enquanto se experimenta: o palco para no fim da entrada, mas o novo efeito começa onde o anterior começou.
  const old = (fx.kind === 'in' ? o.d.text.entry : fx.kind === 'out' ? o.d.text.exit : undefined) as [number, number, string[]] | undefined;
  if (old && f === old[1]) f = old[0];
  const f0 = Math.max(0, Math.min(f, last - 1)), keys = fxId === 'typo' ? typoSteps(text, opt.wrong).length : 0;
  const auto1 = f0 + (keys ? Math.max(1, Math.min(last - f0, Math.round((keys / CPS[pace]) * fps))) : fxFrames(fx, text, pace, fps, last - f0));
  const f1 = opt.end === undefined ? auto1 : Math.max(f0 + 1, Math.min(last, opt.end));
  (o.d.text.on ??= {})[fx.kind] = fxId; const amt = opt.amt ?? 1, ease = opt.ease; if (opt.amt !== undefined) (o.d.text.amt ??= {})[fx.kind] = opt.amt; else if (o.d.text.amt) delete o.d.text.amt[fx.kind]; // qual efeito está ligado em cada família
  if (fx.kind === 'loop') {
    const a = Math.max(0, Math.min(opt.end === undefined && f === undefined ? 0 : f, last - 1)), b = opt.end === undefined ? last : Math.max(a + 1, Math.min(last, opt.end));
    o.d.text.motion = { ...fx.motion }; if (sh.tracks[id]) delete sh.tracks[id].phase;
    span(sh, o, 'phase', a, 0, b, +((b - a) / fps).toFixed(3), 'linear');
    // Fora do intervalo o movimento fica desligado (fase negativa).
    if (a > 0) setKey(sh.tracks[id].phase, 0, -1, 'hold'); if (b < last) setKey(sh.tracks[id].phase, b + 1, -1, 'hold');
    return { from: a, to: b };
  }
  if (fx.kind === 'in') {
    const row = sh.tracks[id], auto = (o.d.text.auto ?? []) as string[], prev = o.d.text.entry as [number, number, string[]] | undefined;
    if (row && prev) for (const p of prev[2]) if (auto.includes(p) && row[p]) { row[p].k = row[p].k.filter((k) => k.f < prev[0] || k.f > prev[1]); if (!row[p].k.length) delete row[p]; } // troca de entrada
    if (!fx.write) delete o.d.text.write;
    const used: string[] = [], add = (p: string, a: number, b: number, i: InterpT, sp?: [number, number]) => { span(sh, o, p, f0, a, f1, b, i, sp); used.push(p); };
    if (fxId === 'typo') { o.d.text.write = { ...fx.write!, fix: opt.wrong ?? '' }; add('typed', 0, 1, 'linear'); }
    else if (fx.write) { o.d.text.write = { ...fx.write }; add('reveal', 0, 1, 'linear'); }
    else if (fxId === 'fade') add('opacity', 0, now(sh, o, 'opacity', f1, 1), 'easeOut');
    else if (fxId === 'blur') { add('opacity', 0, now(sh, o, 'opacity', f1, 1), 'easeOut'); add('blur', 14 * amt, 0, 'easeOut'); }
    else if (fxId === 'track') { const v = now(sh, o, 'tracking', f1, 0); add('opacity', 0, now(sh, o, 'opacity', f1, 1), 'easeOut'); add('tracking', v + o.p.fontSize * 0.9 * amt, v, ease ?? 'easeOut'); }
    else if (fxId === 'stamp' || fxId === 'zoomIn') { if (!o.p.px && !o.p.py && !['rotation', 'scaleX', 'scaleY'].some((k) => row?.[k])) shiftPivot(sh, o, 0, -o.p.fontSize * 0.33); const sx = now(sh, o, 'scaleX', f1, 1), sy = now(sh, o, 'scaleY', f1, 1), z = fxId === 'stamp' ? 1 + 1.8 * amt : Math.max(0.05, 1 - 0.75 * amt), i: InterpT = ease ?? (fxId === 'stamp' ? 'easeIn' : 'easeOut'); add('opacity', 0, now(sh, o, 'opacity', f1, 1), 'easeOut'); add('scaleX', sx * z, sx, i); add('scaleY', sy * z, sy, i); if (fxId === 'stamp') { const r = now(sh, o, 'rotation', f1, 0); add('rotation', r - 9 * amt, r, i); } }
    else { if (!o.p.px && !o.p.py && !['rotation', 'scaleX', 'scaleY'].some((k) => row?.[k])) shiftPivot(sh, o, 0, -o.p.fontSize * 0.33); const sx = now(sh, o, 'scaleX', f1, 1), sy = now(sh, o, 'scaleY', f1, 1); add('scaleX', sx * 0.01, sx, 'spring', [1.4, 0.45]); add('scaleY', sy * 0.01, sy, 'spring', [1.4, 0.45]); }
    o.d.text.entry = [f0, f1, used]; if (ease) for (const p of used) { const k = sh.tracks[id]?.[p]?.k.find((q) => q.f === f0); if (k && p !== 'opacity') { k.i = ease; delete k.sp; } }
    return { from: f0, to: f1 };
  }
  // Uma saída nova substitui a anterior (a chave inicial fica: é o valor de partida).
  const out = o.d.text.exit as [number, number, string[]] | undefined, row = sh.tracks[id];
  if (row && out) for (const p of out[2]) if (row[p]) row[p].k = row[p].k.filter((k) => k.f <= out[0] || k.f > out[1]);
  if (!fx.out) { delete o.d.text.out; delete o.p.gone; if (row) delete row.gone; }
  o.d.text.exit = [f0, f1, fx.out ? ['gone'] : fxId === 'untype' ? ['reveal'] : fxId === 'fadeOut' ? ['opacity'] : fxId === 'blurOut' ? ['opacity', 'blur'] : fxId === 'trackOut' ? ['opacity', 'tracking'] : ['scaleX', 'scaleY']];
  const cursorColor: string | undefined = o.d.text.write?.cursorColor;
  if (fx.out) { o.d.text.out = { ...fx.out }; span(sh, o, 'gone', f0, 0, f1, 1, ease ?? 'linear'); }
  else if (fxId === 'blurOut') { span(sh, o, 'opacity', f0, now(sh, o, 'opacity', f0, 1), f1, 0, 'easeIn'); span(sh, o, 'blur', f0, 0, f1, 14 * amt, 'easeIn'); }
  else if (fxId === 'trackOut') { const v = now(sh, o, 'tracking', f0, 0); span(sh, o, 'opacity', f0, now(sh, o, 'opacity', f0, 1), f1, 0, 'easeIn'); span(sh, o, 'tracking', f0, v, f1, v + o.p.fontSize * 0.9 * amt, 'easeIn'); }
  else if (fxId === 'untype') { if (!o.d.text.write) o.d.text.write = { unit: 'letter', style: 'cut' }; span(sh, o, 'reveal', f0, 1, f1, 0, 'linear'); }
  else if (fxId === 'fadeOut') span(sh, o, 'opacity', f0, now(sh, o, 'opacity', f0, 1), f1, 0, 'easeIn');
  else { const sx = now(sh, o, 'scaleX', f0, 1), sy = now(sh, o, 'scaleY', f0, 1); span(sh, o, 'scaleX', f0, sx, f1, sx * 0.01, 'easeIn'); span(sh, o, 'scaleY', f0, sy, f1, sy * 0.01, 'easeIn'); }
  if (cursorColor && o.d.text.write) o.d.text.write.cursorColor = cursorColor;
  return { from: f0, to: f1 };
}
/** Desliga uma só família (entrada, movimento ou saída); as outras ficam. */
export function removeTextFx(sh: Shot, id: string, kind: 'in' | 'loop' | 'out') {
  const o = objOf(sh, id); if (!o || o.type !== 'text' || o.locked) return; const tx = o.d.text, row = sh.tracks[id] ?? {};
  if (kind === 'loop') { delete tx.motion; delete row.phase; delete o.p.phase; }
  else {
    const mine = tx[kind === 'in' ? 'entry' : 'exit'] as [number, number, string[]] | undefined, other = tx[kind === 'in' ? 'exit' : 'entry'] as [number, number, string[]] | undefined;
    if (mine) for (const p of mine[2]) if (row[p]) {
      row[p].k = row[p].k.filter((k) => k.f < mine[0] || k.f > mine[1] || (!!other && other[2].includes(p) && k.f >= other[0] && k.f <= other[1]));
      if (!row[p].k.length) delete row[p];
    }
    delete tx[kind === 'in' ? 'entry' : 'exit'];
    if (kind === 'out') { delete tx.out; delete o.p.gone; delete row.gone; }
    if (!tx.entry) { if (kind === 'in') { delete row.typed; delete o.p.typed; } if (!row.reveal) { delete tx.write; o.p.reveal = 1; } }
  }
  if (tx.on) delete tx.on[kind];
  if (!Object.keys(row).length) delete sh.tracks[id];
  if (!tx.entry && !tx.exit && !tx.motion) clearTextFx(sh, id);
}
type Kind = 'in' | 'loop' | 'out';
/** As chaves que pertencem a uma família, lidas da timeline (contam as que foram arrastadas). */
function familyKeys(sh: Shot, id: string, kind: Kind) {
  const tx = objOf(sh, id)?.d.text, row = sh.tracks[id] ?? {}; if (!tx) return [];
  if (kind === 'loop') return tx.motion ? (row.phase?.k ?? []).filter((k) => k.v >= 0).map((k) => ({ p: 'phase', k })) : [];
  const mine = tx[kind === 'in' ? 'entry' : 'exit'], other = tx[kind === 'in' ? 'exit' : 'entry']; if (!mine) return [];
  return (mine[2] as string[]).flatMap((p) => (row[p]?.k ?? []).filter((k) => !other?.[2].includes(p) || (kind === 'in' ? k.f <= mine[1] : k.f >= mine[0])).map((k) => ({ p, k })));
}
export function fxRange(sh: Shot, id: string, kind: Kind): [number, number] | null {
  const f = familyKeys(sh, id, kind).map((x) => x.k.f); return f.length ? [Math.min(...f), Math.max(...f)] : null;
}
/** Muda onde a animação começa e termina; as chaves do meio acompanham na mesma proporção. */
export function retimeTextFx(sh: Shot, id: string, kind: Kind, from: number, to: number, fps = 24) {
  const o = objOf(sh, id), old = fxRange(sh, id, kind); if (!o || !old || o.locked) return;
  const tx = o.d.text, last = sh.dur - 1;
  // Entrada e saída não se atravessam.
  const lo = kind === 'out' && tx.entry ? fxRange(sh, id, 'in')![1] : 0, hi = kind === 'in' && tx.exit ? fxRange(sh, id, 'out')![0] : last;
  const a = Math.max(lo, Math.min(Math.round(from), hi - 1)), b = Math.max(a + 1, Math.min(Math.round(to), hi));
  if (kind === 'loop') { applyTextFx(sh, id, tx.on?.loop ?? TEXT_FX.find((q) => q.motion?.k === tx.motion.k)!.id, a, fps, 'normal', { end: b }); return; }
  for (const { k } of familyKeys(sh, id, kind)) k.f = old[1] === old[0] ? b : Math.round(a + ((k.f - old[0]) / (old[1] - old[0])) * (b - a));
  const mine = tx[kind === 'in' ? 'entry' : 'exit']; mine[0] = a; mine[1] = b;
  for (const p of mine[2] as string[]) { const tr = sh.tracks[id]?.[p]; if (tr) tr.k.sort((x, y) => x.f - y.f); }
}
/** Afina um efeito já aplicado sem o refazer: unidade, ordem, força, sobreposição, lado, curva, amplitude e velocidade. */
export function tuneTextFx(sh: Shot, id: string, kind: Kind, patch: Partial<Write> & { amp?: number; speed?: number; ease?: InterpT }, fps = 24) {
  const o = objOf(sh, id); if (!o || o.type !== 'text' || o.locked) return; const tx = o.d.text, { amp, speed, ease, ...w } = patch;
  if (kind === 'loop') { if (tx.motion) { if (amp !== undefined) tx.motion.amp = amp; if (speed !== undefined) tx.motion.speed = speed; } return; }
  const box = kind === 'in' ? tx.write : tx.out, on = tx.on?.[kind] as TextFxId | undefined, r = fxRange(sh, id, kind); if (!r) return;
  if (box) Object.assign(box, w); else if (w.amt !== undefined && on) { applyTextFx(sh, id, on, r[0], fps, 'normal', { end: r[1], amt: w.amt, ease }); return; }
  if (ease) for (const p of (kind === 'in' ? tx.entry : tx.exit)[2] as string[]) { const k = sh.tracks[id]?.[p]?.k.find((q) => q.f === r[0]); if (k) { k.i = ease; delete k.c; if (ease === 'spring') k.sp = [1.4, 0.45]; else delete k.sp; } }
}
/** Curva com que o efeito avança. */
export const easeOfFx = (sh: Shot, id: string, kind: Kind): InterpT | null => { const tx = objOf(sh, id)?.d.text, m = kind === 'in' ? tx?.entry : tx?.exit; if (!m) return null; const p = (m[2] as string[]).find((q) => q !== 'opacity') ?? m[2][0]; return sh.tracks[id]?.[p]?.k.find((k) => k.f === m[0])?.i ?? null; };
/** Um efeito precisa de todas as suas chaves: apagar uma desliga o efeito inteiro, em vez de deixar o texto preso invisível. */
export function dropFxKey(sh: Shot, id: string, prop: string, f: number) {
  const o = objOf(sh, id); if (!o || o.type !== 'text') return; const tx = o.d.text;
  if (prop === 'phase') { if (tx.motion) removeTextFx(sh, id, 'loop'); return; }
  const inn = tx.entry?.[2].includes(prop), out = tx.exit?.[2].includes(prop); if (!inn && !out) return;
  const kind = inn && (!out || f <= tx.entry[1]) ? 'in' : 'out';
  // Alarga o intervalo para apanhar também chaves que foram arrastadas na timeline.
  const mine = tx[kind === 'in' ? 'entry' : 'exit'];
  if (kind === 'in') { mine[0] = 0; mine[1] = out ? Math.max(mine[1], tx.exit[0]) : Infinity; } else { mine[0] = inn ? tx.entry[1] : 0; mine[1] = Infinity; }
  removeTextFx(sh, id, kind);
}
/** Retira só o que os efeitos criaram; movimento e poses feitos à mão ficam. */
export function clearTextFx(sh: Shot, id: string) {
  const o = objOf(sh, id); if (!o || o.type !== 'text') return; const row = sh.tracks[id];
  // O valor que fica é o que o texto tem depois de entrar (ou antes de sair), não o maior: «Carimbo» começa quase três vezes maior.
  const tx = o.d.text, rest = (p: string) => { const tr = row?.[p]; if (!tr?.k.length) return undefined; return evalTrack(tr, tx.entry?.[2].includes(p) ? tx.entry[1] : tx.exit?.[2].includes(p) ? tx.exit[0] : tr.k[tr.k.length - 1].f); };
  for (const p of (tx.auto ?? []) as string[]) { if (row?.[p] && row[p].k.length > 1 && !['reveal', 'phase', 'typed', 'gone'].includes(p)) { const v = rest(p); if (typeof v === 'number') o.p[p] = p === 'blur' ? 0 : v; } if (row) delete row[p]; }
  if (row && !Object.keys(row).length) delete sh.tracks[id]; o.p.reveal = 1; delete o.p.phase; delete o.p.typed; delete o.p.gone;
  for (const k of ['auto', 'entry', 'exit', 'write', 'out', 'motion', 'on', 'amt']) delete o.d.text[k];
}
export const hasTextFx = (o?: Obj | null) => !!o && o.type === 'text' && !!(o.d.text?.auto?.length || o.d.text?.motion || o.d.text?.write);
