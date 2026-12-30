// Texto letra a letra. As letras que ainda não apareceram são desenhadas transparentes em vez de cortadas: a linha já ocupa o
// lugar final desde o início, e um título centrado não desliza enquanto é escrito.
import type { Motion, Write } from '../core/textfx';
import { clamp, esc } from '../core/util';
import { typoSteps } from './typo';

/** Indica se o texto tem pelo menos uma letra pintada neste quadro (mesma regra de `letters`). */
export function textHasInk(p: any, t: any, text: string): boolean {
  if (t?.write?.fix !== undefined && (p.typed ?? 1) < 1) {
    const right = text || '', steps = typoSteps(right, t.write.fix);
    const s = steps[Math.floor(clamp(p.typed ?? 0, 0, 1) * (steps.length - 1) + 1e-6)] ?? '';
    return s.length > 0;
  }
  return (p?.reveal ?? 1) > 0.001;
}

const n2 = (n: number) => Math.round(n * 100) / 100;
const hash = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
function lift(m: Motion, i: number, t: number, size: number): number {
  const a = size * 0.14 * m.amp, w = t * m.speed * Math.PI * 2;
  if (m.k === 'wave') return Math.sin(w * 0.8 - i * 0.55) * a;
  if (m.k === 'bounce') return -Math.abs(Math.sin(w * 0.75 - i * 0.4)) * a * 1.6;
  if (m.k === 'shake') return (hash(i * 7.3 + Math.floor(t * m.speed * 14) * 3.1) - 0.5) * a * 1.1;
  if (m.k === 'float') return Math.sin(w * 0.3 - i * 0.9) * a * 0.7;
  return 0;
}
/** Conteúdo de <text>. `inPath`: dentro de um textPath não há quebras de linha nem x="0". */
export function letters(text: string, p: any, t: { write?: Write; motion?: Motion; anchor?: string }, inPath = false): string {
  if (t.write?.fix !== undefined && (p.typed ?? 1) < 1) {
    const right = inPath ? text.replace(/\n/g, ' ') : text, steps = typoSteps(right, t.write.fix);
    const shown = [...steps[Math.floor(clamp(p.typed, 0, 1) * (steps.length - 1) + 1e-6)]], all = [...shown, ...[...right].slice(shown.length)];
    return letters(all.join(''), { ...p, typed: 1, reveal: all.length ? shown.length / all.length : 1 }, { ...t, write: { unit: 'letter', style: 'cut', cursor: true, cursorColor: t.write.cursorColor } }, inPath);
  }
  const w: Write = t.write ?? { unit: 'letter', style: 'cut' }, m = (p.phase ?? 0) < 0 ? undefined : t.motion, reveal = clamp(p.reveal ?? 1, 0, 1), phase = p.phase || 0, size = p.fontSize || 48, chars = [...(inPath ? text.replace(/\n/g, ' ') : text)];
  const plain = reveal >= 1 && !m && !w.cursor; if (plain) { const l = chars.join('').split('\n'); return l.length === 1 ? esc(l[0]) : l.map((s, i) => `<tspan x="0" dy="${i ? '1.15em' : 0}">${esc(s)}</tspan>`).join(''); }
  let unit = -1, gap = true; const at = chars.map((c) => { if (w.unit === 'letter') return ++unit; const sp = /\s/.test(c); if (!sp && gap) unit++; gap = sp; return Math.max(0, unit); }), total = unit + 1;
  const spread = w.style === 'cut' ? 0 : w.unit === 'word' ? 1.4 : 3.2, head = w.style === 'cut' ? Math.ceil(total * reveal - 1e-9) : reveal * (total + spread);
  const show = (i: number) => (reveal >= 1 ? 1 : w.style === 'cut' ? (at[i] < head ? 1 : 0) : clamp((head - at[i]) / spread, 0, 1));
  // O cursor tem sempre lugar reservado (dos dois lados, num texto centrado): a linha não anda enquanto ele avança.
  const both = !t.anchor || t.anchor === 'middle', slot = new Map<number, boolean>(), heads = new Set<number>(); let lastSeen = -1;
  if (w.cursor) {
    if (reveal > 0 && reveal < 1) for (let i = 0; i < chars.length; i++) if (show(i) > 0 && chars[i] !== '\n') lastSeen = i;
    for (let i = 0; i < chars.length; i++) { if (i && chars[i - 1] !== '\n') continue; let e = i, seen = i - 1; while (e < chars.length && chars[e] !== '\n') { if (show(e) > 0) seen = e; e++; } if (seen < i) heads.add(i); else slot.set(seen, seen === lastSeen); }
  }
  const cursor = (on: boolean, at0 = '') => `<tspan${at0}${on ? '' : ' fill-opacity="0" stroke-opacity="0"'}${w.cursorColor ? ` fill="${esc(w.cursorColor)}" stroke="${esc(w.cursorColor)}"` : ''}>|</tspan>`;
  // Letras seguidas com o mesmo aspeto partilham um só <tspan>: um texto parado custa quase o mesmo que antes.
  let out = '', run = '', key = '', open = '', y = 0, line = 0, start = true, idx = 0;
  const close = () => { if (run) out += open ? `<tspan${open}>${esc(run)}</tspan>` : esc(run); run = ''; };
  chars.forEach((c, i) => {
    if (c === '\n') { close(); key = ''; line++; start = true; return; }
    const k = show(i), e = k * k * (3 - 2 * k), op = (w.style === 'cut' ? k : e) * (m?.k === 'pulse' ? 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(phase * m.speed * Math.PI * 1.6 - idx * 0.6)) : 1);
    const dy = n2((w.style === 'rise' ? (1 - e) * size * 0.55 : w.style === 'drop' ? -(1 - e) * size * 0.8 : 0) + (m ? lift(m, idx, phase, size) : 0)); idx++;
    if (w.cursor && start && (both || heads.has(i))) { // lugar do cursor no princípio da linha
      const dy0 = n2(-y + (line ? size * 1.15 : 0)); out += cursor(false, `${line && !inPath ? ' x="0"' : ''}${dy0 ? ` dy="${dy0}"` : ''}`); y = 0; start = false; key = ''; if (both && heads.has(i)) out += cursor(false);
    }
    const move = n2(dy - y), sig = `${n2(op)}|${dy}`;
    if (sig !== key || start) {
      close(); key = sig; const dyAll = n2(move + (start && line ? size * 1.15 : 0));
      open = `${start && !inPath ? ' x="0"' : ''}${dyAll ? ` dy="${dyAll}"` : ''}${op < 1 ? ` fill-opacity="${n2(op)}" stroke-opacity="${n2(op)}"` : ''}`; if (start && !line && !inPath) open = open.replace(' x="0"', ''); y = dy; start = false;
    }
    run += c; if (slot.has(i)) { close(); key = ''; out += cursor(slot.get(i)!); }
  });
  close();
  return out;
}
