// Animação de texto num toque. Cada efeito escreve chaves comuns (que se veem e editam na timeline) e, quando mexe letra a
// letra, guarda em `d.text` só o modo de o desenhar. Nada aqui precisa de filtros, bibliotecas ou medidas do navegador.
//   p.reveal  0–1  quanto do texto já apareceu           d.text.write  { unit, style, cursor }
//   p.phase   seg. tempo do movimento contínuo           d.text.motion { k, amp, speed }
import type { InterpT, Obj, Shot } from './types';
import { evalTrack, setKey } from '../engine/anim';
import { objOf } from './ops';
import { shiftPivot } from './joints';
import { typoSteps } from '../engine/typo';

export interface Write { unit: 'letter' | 'word'; style: 'cut' | 'fade' | 'rise' | 'drop'; cursor?: boolean; fix?: string; cursorColor?: string }
export interface Motion { k: 'wave' | 'bounce' | 'shake' | 'float' | 'pulse'; amp: number; speed: number }
export type TextFxId = 'type' | 'ghost' | 'words' | 'typo' | 'rise' | 'drop' | 'pop' | 'fade' | 'blur' | 'wave' | 'bounce' | 'shake' | 'float' | 'pulse' | 'untype' | 'fadeOut' | 'popOut';
export interface TextFx { id: TextFxId; kind: 'in' | 'loop' | 'out'; name: string; hint: string; write?: Write; motion?: Motion }
export const TEXT_FX: TextFx[] = [
  { id: 'ghost', kind: 'in', name: 'Ghostwriter', hint: 'as letras surgem suaves, uma a uma', write: { unit: 'letter', style: 'fade' } },
  { id: 'type', kind: 'in', name: 'Máquina de escrever', hint: 'letra a letra, com cursor', write: { unit: 'letter', style: 'cut', cursor: true } },
  { id: 'typo', kind: 'in', name: 'Errar e corrigir', hint: 'engana-se, apaga e corrige', write: { unit: 'letter', style: 'cut', cursor: true } },
  { id: 'words', kind: 'in', name: 'Palavra a palavra', hint: 'bom para legendas', write: { unit: 'word', style: 'fade' } },
  { id: 'rise', kind: 'in', name: 'Subir', hint: 'cada letra sobe ao lugar', write: { unit: 'letter', style: 'rise' } },
  { id: 'drop', kind: 'in', name: 'Cair', hint: 'cada letra cai no lugar', write: { unit: 'letter', style: 'drop' } },
  { id: 'pop', kind: 'in', name: 'Saltar', hint: 'cresce com mola' },
  { id: 'fade', kind: 'in', name: 'Aparecer', hint: 'opacidade' },
  { id: 'blur', kind: 'in', name: 'Focar', hint: 'do desfocado ao nítido' },
  { id: 'wave', kind: 'loop', name: 'Onda', hint: 'as letras ondulam', motion: { k: 'wave', amp: 1, speed: 1 } },
  { id: 'bounce', kind: 'loop', name: 'Pular', hint: 'as letras saltitam', motion: { k: 'bounce', amp: 1, speed: 1 } },
  { id: 'shake', kind: 'loop', name: 'Tremer', hint: 'susto, frio, impacto', motion: { k: 'shake', amp: 1, speed: 1 } },
  { id: 'float', kind: 'loop', name: 'Flutuar', hint: 'movimento lento', motion: { k: 'float', amp: 1, speed: 1 } },
  { id: 'pulse', kind: 'loop', name: 'Brilhar', hint: 'a luz corre pelas letras', motion: { k: 'pulse', amp: 1, speed: 1 } },
  { id: 'untype', kind: 'out', name: 'Apagar letras', hint: 'desfaz a escrita' },
  { id: 'fadeOut', kind: 'out', name: 'Desaparecer', hint: 'opacidade' },
  { id: 'popOut', kind: 'out', name: 'Encolher', hint: 'some no centro' },
];
export type Pace = 'slow' | 'normal' | 'fast';
const CPS: Record<Pace, number> = { slow: 8, normal: 15, fast: 28 }, SEC: Record<Pace, number> = { slow: 1.1, normal: 0.6, fast: 0.3 };
export const unitsOf = (text: string, unit: 'letter' | 'word') => (unit === 'word' ? text.split(/\s+/).filter(Boolean).length : [...text].length);

/** Quantos quadros dura, conforme o tamanho do texto e o ritmo; nunca passa do fim do plano. */
export function fxFrames(fx: TextFx, text: string, pace: Pace, fps: number, room: number): number {
  const w = fx.write ?? (fx.id === 'untype' ? { unit: 'letter' as const } : null), s = fx.kind === 'loop' ? room / fps : w ? Math.max(0.35, unitsOf(text, w.unit) / (w.unit === 'word' ? CPS[pace] / 4.5 : CPS[pace])) : SEC[pace];
  return Math.max(1, Math.min(Math.max(1, room), Math.round(s * fps)));
}
function span(sh: Shot, o: Obj, prop: string, f0: number, v0: any, f1: number, v1: any, i: InterpT, sp?: [number, number]) {
  const row = (sh.tracks[o.id] ??= {}), tr = (row[prop] ??= { k: [] }); tr.k = tr.k.filter((k) => k.f < f0 || k.f > f1); delete tr.cycle;
  setKey(tr, f0, v0, i); if (sp) tr.k.find((k) => k.f === f0)!.sp = sp; setKey(tr, f1, v1, 'linear');
  const mine = (o.d.text.auto ??= []) as string[]; if (!mine.includes(prop)) mine.push(prop);
}
const now = (sh: Shot, o: Obj, prop: string, f: number, d: number): number => { const tr = sh.tracks[o.id]?.[prop], v = tr ? evalTrack(tr, f) : undefined; return typeof v === 'number' ? v : typeof o.p[prop] === 'number' ? o.p[prop] : d; };

/** Aplica um efeito a partir do quadro `f`. Entrada, movimento e saída combinam-se; um novo da mesma família substitui o anterior. */
export function applyTextFx(sh: Shot, id: string, fxId: TextFxId, f: number, fps: number, pace: Pace = 'normal', opt: { end?: number; wrong?: string } = {}): { from: number; to: number } | null {
  const o = objOf(sh, id), fx = TEXT_FX.find((q) => q.id === fxId); if (!o || o.type !== 'text' || o.locked || !fx) return null;
  const last = sh.dur - 1, text = String(o.d.text?.text ?? '');
  // Trocar de efeito enquanto se experimenta: o palco para no fim da entrada, mas o novo efeito começa onde o anterior começou.
  const old = (fx.kind === 'in' ? o.d.text.entry : fx.kind === 'out' ? o.d.text.exit : undefined) as [number, number, string[]] | undefined;
  if (old && f === old[1]) f = old[0];
  const f0 = Math.max(0, Math.min(f, last - 1)), keys = fxId === 'typo' ? typoSteps(text, opt.wrong).length : 0;
  const auto1 = f0 + (keys ? Math.max(1, Math.min(last - f0, Math.round((keys / CPS[pace]) * fps))) : fxFrames(fx, text, pace, fps, last - f0));
  const f1 = opt.end === undefined ? auto1 : Math.max(f0 + 1, Math.min(last, opt.end));
  (o.d.text.on ??= {})[fx.kind] = fxId; // qual efeito está ligado em cada família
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
    else if (fxId === 'blur') { add('opacity', 0, now(sh, o, 'opacity', f1, 1), 'easeOut'); add('blur', 14, 0, 'easeOut'); }
    else { if (!o.p.px && !o.p.py && !['rotation', 'scaleX', 'scaleY'].some((k) => row?.[k])) shiftPivot(sh, o, 0, -o.p.fontSize * 0.33); const sx = now(sh, o, 'scaleX', f1, 1), sy = now(sh, o, 'scaleY', f1, 1); add('scaleX', sx * 0.01, sx, 'spring', [1.4, 0.45]); add('scaleY', sy * 0.01, sy, 'spring', [1.4, 0.45]); }
    o.d.text.entry = [f0, f1, used];
    return { from: f0, to: f1 };
  }
  // Uma saída nova substitui a anterior (a chave inicial fica: é o valor de partida).
  const out = o.d.text.exit as [number, number, string[]] | undefined, row = sh.tracks[id];
  if (row && out) for (const p of out[2]) if (row[p]) row[p].k = row[p].k.filter((k) => k.f <= out[0] || k.f > out[1]);
  o.d.text.exit = [f0, f1, fxId === 'untype' ? ['reveal'] : fxId === 'fadeOut' ? ['opacity'] : ['scaleX', 'scaleY']];
  const cursorColor: string | undefined = o.d.text.write?.cursorColor;
  if (fxId === 'untype') { if (!o.d.text.write) o.d.text.write = { unit: 'letter', style: 'cut' }; span(sh, o, 'reveal', f0, 1, f1, 0, 'linear'); }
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
  for (const p of (o.d.text.auto ?? []) as string[]) { const v = row?.[p]?.k; if (v && v.length > 1 && p !== 'reveal' && p !== 'phase' && p !== 'typed') { const vals = v.map((k) => k.v).filter((q) => typeof q === 'number'); o.p[p] = p === 'blur' ? 0 : vals.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0); } if (row) delete row[p]; }
  if (row && !Object.keys(row).length) delete sh.tracks[id]; o.p.reveal = 1; delete o.p.phase; delete o.p.typed;
  for (const k of ['auto', 'entry', 'exit', 'write', 'motion', 'on']) delete o.d.text[k];
}
export const hasTextFx = (o?: Obj | null) => !!o && o.type === 'text' && !!(o.d.text?.auto?.length || o.d.text?.motion || o.d.text?.write);
