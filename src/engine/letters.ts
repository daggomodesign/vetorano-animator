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
  return (p?.reveal ?? 1) > 0.001 && (p?.gone ?? 0) < 0.999;
}

const n2 = (n: number) => Math.round(n * 100) / 100;
const hash = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
function lift(m: Motion, i: number, t: number, size: number): number {
  const a = size * 0.14 * m.amp, w = t * m.speed * Math.PI * 2;
  if (m.k === 'wave') return Math.sin(w * 0.8 - i * 0.55) * a;
  if (m.k === 'bounce') return -Math.abs(Math.sin(w * 0.75 - i * 0.4)) * a * 1.6;
  if (m.k === 'shake') return (hash(i * 7.3 + Math.floor(t * m.speed * 14) * 3.1) - 0.5) * a * 1.1;
  if (m.k === 'float') return Math.sin(w * 0.3 - i * 0.9) * a * 0.7;
  if (m.k === 'jelly') return Math.sin(w * 1.1 - i * 0.7) * a * 0.5;
  return 0;
}
/** Rotação de cada letra nos movimentos contínuos. */
const turn = (m: Motion, i: number, t: number) => { const w = t * m.speed * Math.PI * 2; return m.k === 'swing' ? Math.sin(w * 0.55 - i * 0.35) * 13 * m.amp : m.k === 'jelly' ? Math.sin(w * 1.1 - i * 0.7 + 0.9) * 9 * m.amp : m.k === 'shake' ? (hash(i * 3.1 + Math.floor(t * m.speed * 14) * 5.7) - 0.5) * 9 * m.amp : 0; };
const e5 = (k: number) => k * k * (3 - 2 * k), pop = (k: number) => { const q = k - 1; return 1 + 2.7 * q * q * q + 1.7 * q * q; };
/** Vez de cada unidade: em ordem, ao contrário, do centro, das pontas ou ao acaso (sempre o mesmo acaso). */
function ranks(n: number, how: Write['order']): number[] { const id = Array.from({ length: n }, (_, i) => i), c = (n - 1) / 2; if (!how || how === 'fwd') return id; const key = how === 'rev' ? (i: number) => -i : how === 'center' ? (i: number) => Math.abs(i - c) : how === 'edges' ? (i: number) => -Math.abs(i - c) : (i: number) => hash(i * 5.31 + 2.7), out: number[] = []; if (how === 'center' || how === 'edges') { const m = Math.max(1, c); return id.map((i) => (how === 'center' ? Math.abs(i - c) / m : 1 - Math.abs(i - c) / m) * (n - 1)); } [...id].sort((a, b) => key(a) - key(b)).forEach((i, r) => { out[i] = r; }); return out; }
/** Quanto falta a uma letra para estar no lugar (`e` 0–1): deslocamento e rotação do estilo. */
function pose(w: Write, k: number, i: number, size: number): { dx: number; dy: number; r: number } {
  const a = w.amt ?? 1, q = 1 - e5(k), d = w.dir ?? 1; switch (w.style) {
    case 'rise': return { dx: 0, dy: q * size * 0.55 * a, r: 0 }; case 'drop': return { dx: 0, dy: -q * size * 0.8 * a, r: 0 }; case 'slide': return { dx: -(1 - pop(k)) * size * 1.5 * a * d, dy: 0, r: 0 };
    case 'spin': return { dx: 0, dy: q * size * 0.25 * a, r: -q * 130 * a * d }; case 'scatter': return { dx: q * (hash(i * 1.9 + 4) - 0.5) * size * 5 * a, dy: q * (hash(i * 2.7 + 9) - 0.5) * size * 3.4 * a, r: q * (hash(i * 3.3 + 1) - 0.5) * 260 * a }; case 'swing': return { dx: 0, dy: 0, r: Math.sin((1 - k) * 8.5) * (1 - k) * 46 * a * d }; case 'bounce': { const z = 1 - Math.abs(Math.cos(k * k * 8.2)) * (1 - k); return { dx: 0, dy: -(1 - z) * size * 1.1 * a, r: 0 }; } }
  return { dx: 0, dy: 0, r: 0 };
}
/** Conteúdo de <text>. `inPath`: dentro de um textPath não há quebras de linha nem x="0". */
export function letters(text: string, p: any, t: { write?: Write; out?: Write; motion?: Motion; anchor?: string }, inPath = false): string {
  if (t.write?.fix !== undefined && (p.typed ?? 1) < 1) {
    const right = inPath ? text.replace(/\n/g, ' ') : text, steps = typoSteps(right, t.write.fix);
    const shown = [...steps[Math.floor(clamp(p.typed, 0, 1) * (steps.length - 1) + 1e-6)]], all = [...shown, ...[...right].slice(shown.length)];
    return letters(all.join(''), { ...p, typed: 1, reveal: all.length ? shown.length / all.length : 1 }, { ...t, write: { unit: 'letter', style: 'cut', cursor: true, cursorColor: t.write.cursorColor } }, inPath);
  }
  const w: Write = t.write ?? { unit: 'letter', style: 'cut' }, m = (p.phase ?? 0) < 0 ? undefined : t.motion, reveal = clamp(p.reveal ?? 1, 0, 1), gone = t.out ? clamp(p.gone ?? 0, 0, 1) : 0, phase = p.phase || 0, size = p.fontSize || 48, chars = [...(inPath ? text.replace(/\n/g, ' ') : text)];
  const plain = reveal >= 1 && !gone && !m && !w.cursor; if (plain) { const l = chars.join('').split('\n'); return l.length === 1 ? esc(l[0]) : l.map((s, i) => `<tspan x="0" dy="${i ? '1.15em' : 0}">${esc(s)}</tspan>`).join(''); }
  const cutUp = (q: Write) => { let unit = -1, gap = true, ln = 0; const at = chars.map((c) => { if (q.unit === 'all') return 0; if (q.unit === 'line') return c === '\n' ? ln++ : ln; if (q.unit === 'letter') return ++unit; const sp = /\s/.test(c); if (!sp && gap) unit++; gap = sp; return Math.max(0, unit); }), total = Math.max(1, ...at.map((v) => v + 1)), R = ranks(total, q.order); return { rank: at.map((v) => R[v]), total }; };
  const I = cutUp(w), total = I.total, few = w.unit === 'line' || w.unit === 'all', spread = w.style === 'cut' ? 0 : w.soft !== undefined ? 0.7 + w.soft * Math.max(few ? 1 : 3, total * 0.9) : few ? 1 : w.unit === 'word' ? 1.4 : 3.2, head = w.style === 'cut' ? Math.ceil(total * reveal - 1e-9) : reveal * (total - 1 + spread) + (spread > 0 ? 0 : 1);
  const show = (i: number) => (reveal >= 1 ? 1 : w.style === 'cut' ? (I.rank[i] < head ? 1 : 0) : clamp((head - I.rank[i]) / spread, 0, 1));
  const X = gone > 0 ? cutUp(t.out!) : null, xs = X ? (t.out!.style === 'cut' ? 0.001 : t.out!.soft !== undefined ? 0.7 + t.out!.soft * Math.max(3, X.total * 0.9) : X.total < 3 ? 1 : t.out!.unit === 'word' ? 1.4 : 3.2) : 1, left = (i: number) => (X ? 1 - clamp((gone * (X.total - 1 + xs) - X.rank[i]) / xs, 0, 1) : 1);
  // O cursor tem sempre lugar reservado (dos dois lados, num texto centrado): a linha não anda enquanto ele avança.
  const both = !t.anchor || t.anchor === 'middle', slot = new Map<number, boolean>(), heads = new Set<number>(); let lastSeen = -1;
  if (w.cursor) {
    if (reveal > 0 && reveal < 1) for (let i = 0; i < chars.length; i++) if (show(i) > 0 && chars[i] !== '\n') lastSeen = i;
    for (let i = 0; i < chars.length; i++) { if (i && chars[i - 1] !== '\n') continue; let e = i, seen = i - 1; while (e < chars.length && chars[e] !== '\n') { if (show(e) > 0) seen = e; e++; } if (seen < i) heads.add(i); else slot.set(seen, seen === lastSeen); }
  }
  const cursor = (on: boolean, at0 = '') => `<tspan${at0}${on ? '' : ' fill-opacity="0" stroke-opacity="0"'}${w.cursorColor ? ` fill="${esc(w.cursorColor)}" stroke="${esc(w.cursorColor)}"` : ''}>|</tspan>`;
  // Letras seguidas com o mesmo aspeto partilham um só <tspan>: um texto parado custa quase o mesmo que antes.
  let out = '', run = '', key = '', open = '', y = 0, x = 0, line = 0, start = true, idx = 0;
  const close = () => { if (run) out += open ? `<tspan${open}>${esc(run)}</tspan>` : esc(run); run = ''; };
  chars.forEach((c, i) => {
    if (c === '\n') { close(); if (x) out += `<tspan dx="${n2(-x)}">\u200b</tspan>`; x = 0; key = ''; line++; start = true; return; }
    const k = show(i), z = left(i), e = e5(k), A = pose(w, k, i, size), B = X && z < 1 ? pose(t.out!, z, i, size) : null, glow = m?.k === 'neon' ? (hash(Math.floor(idx / 3) * 7.7 + Math.floor(phase * m.speed * 9)) < 0.1 * Math.min(2, m.amp) ? 0.25 : 1) : 1, hue = m?.k === 'rainbow' ? ` fill="hsl(${Math.round((((phase * m.speed * 90 - idx * 24) % 360) + 360) % 360)} 74% 54%)"` : '', rot = n2(A.r + (B?.r ?? 0) + (m ? turn(m, idx, phase) : 0)), dx = n2(A.dx + (B?.dx ?? 0)), op = glow * (X ? (t.out!.style === 'cut' ? (z > 0.5 ? 1 : 0) : e5(z)) : 1) * (w.style === 'cut' ? k : e) * (m?.k === 'pulse' ? 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(phase * m.speed * Math.PI * 1.6 - idx * 0.6)) : 1);
    const dy = n2(A.dy + (B?.dy ?? 0) + (m ? lift(m, idx, phase, size) : 0)); idx++;
    if (w.cursor && start && (both || heads.has(i))) { // lugar do cursor no princípio da linha
      const dy0 = n2(-y + (line ? size * 1.15 : 0)); out += cursor(false, `${line && !inPath ? ' x="0"' : ''}${dy0 ? ` dy="${dy0}"` : ''}`); y = 0; start = false; key = ''; if (both && heads.has(i)) out += cursor(false);
    }
    const move = n2(dy - y), slide = n2(dx - (start ? 0 : x)), sig = `${n2(op)}|${dy}|${dx}|${rot}|${hue}`;
    if (sig !== key || start) {
      close(); key = sig; const dyAll = n2(move + (start && line ? size * 1.15 : 0));
      open = `${start && !inPath ? ' x="0"' : ''}${slide ? ` dx="${slide}"` : ''}${dyAll ? ` dy="${dyAll}"` : ''}${rot ? ` rotate="${rot}"` : ''}${hue}${op < 1 ? ` fill-opacity="${n2(op)}" stroke-opacity="${n2(op)}"` : ''}`; if (start && !line && !inPath) open = open.replace(' x="0"', ''); y = dy; x = dx; start = false;
    }
    run += c; if (slot.has(i)) { close(); key = ''; out += cursor(slot.get(i)!); }
  });
  close(); if (x) out += `<tspan dx="${n2(-x)}">\u200b</tspan>`; // a última letra deslocada não puxa o centro da linha
  return out;
}
