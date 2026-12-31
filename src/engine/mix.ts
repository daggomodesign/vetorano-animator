// Transições: como dois planos já prontos (cada um com a sua câmara, íris, efeitos e linguagem visual) se misturam num quadro.
// O resultado é uma descrição simples — transformação, opacidade, recorte, desfoque — que o desenho em texto (exportação) e o
// palco (atributos no DOM) aplicam da mesma maneira. Por isso o que se vê ao rever é o que sai no ficheiro.
import type { Dir4, Transition, TransType } from '../core/types';
import { clamp, lerp } from '../core/util';
import { f2 } from './geom';
import { SNOW } from './look';
import { sn } from './cine';

export interface Side { t?: string; op?: number; /** conteúdo de um clipPath */ clip?: string; /** conteúdo de uma máscara */ mask?: string; /** desfoque [x, y] */ blur?: [number, number]; hide?: boolean }
export interface Mix { a: Side; b: Side; /** o plano que sai fica por cima */ aTop?: boolean; between?: string; over?: string; defs?: string }
export const TRANS: Record<TransType, { n: string; hint: string; dirs?: boolean; soft?: boolean; color?: string; shape?: boolean; amount?: string; sec: number }> = {
  cut: { n: 'Corte seco', hint: 'troca imediata', sec: 0.5 },
  fade: { n: 'Fusão', hint: 'um plano dissolve-se no outro', sec: 0.7 },
  dip: { n: 'Fusão por cor', hint: 'passa por preto ou pela cor escolhida', color: '#000000', sec: 0.9 },
  wipe: { n: 'Cortina', hint: 'uma borda varre o quadro', dirs: true, soft: true, sec: 0.7 },
  slide: { n: 'Deslize', hint: 'entra a empurrar devagar o plano de trás', dirs: true, amount: 'Percurso', sec: 0.6 },
  push: { n: 'Empurrar', hint: 'os dois planos andam colados', dirs: true, sec: 0.6 },
  cover: { n: 'Cobrir', hint: 'o plano novo desliza por cima', dirs: true, sec: 0.6 },
  reveal: { n: 'Destapar', hint: 'o plano antigo sai e revela o novo', dirs: true, sec: 0.6 },
  iris: { n: 'Íris', hint: 'abre a partir do centro', shape: true, sec: 0.8 },
  irisclose: { n: 'Íris de desenho', hint: 'fecha no preto e volta a abrir', shape: true, color: '#0d0a0c', sec: 1.3 },
  zoom: { n: 'Zoom entre planos', hint: 'atravessa um plano para o outro', amount: 'Força', sec: 0.7 },
  whip: { n: 'Chicote', hint: 'varrimento rápido com arrasto', dirs: true, amount: 'Arrasto', sec: 0.45 },
  blur: { n: 'Desfoque', hint: 'perde o foco e reencontra-o', amount: 'Desfoque', sec: 0.8 },
  flash: { n: 'Clarão', hint: 'uma luz esconde a troca', color: '#ffffff', amount: 'Clarão', sec: 0.5 },
  blinds: { n: 'Persianas', hint: 'tiras que viram ao mesmo tempo', dirs: true, sec: 0.8 },
  clock: { n: 'Relógio', hint: 'um ponteiro destapa o plano', sec: 0.9 },
  paper: { n: 'Papel recortado', hint: 'borda rasgada com linha solta, à UPA', dirs: true, color: '#f8f1e1', sec: 0.9 },
  brush: { n: 'Pinceladas', hint: 'faixas de tinta que chegam desencontradas', dirs: true, sec: 0.9 },
  burn: { n: 'Película queimada', hint: 'o filme derrete e o plano novo aparece', amount: 'Calor', sec: 1 },
  static: { n: 'Chuvisco de TV', hint: 'perde o sinal e troca de canal', amount: 'Ruído', sec: 0.6 },
};
export const TRANS_ORDER = Object.keys(TRANS) as TransType[];
/** Quadros que a transição ocupa de facto: nunca passa do fim do plano, para acabar sempre completa. */
export const transLen = (tr: Transition, dur: number) => (tr.type === 'cut' ? 0 : Math.max(1, Math.min(Math.round(tr.dur) || 1, Math.max(1, dur - 1))));
export function easeTr(tr: Transition, u: number): number {
  const t = clamp(u, 0, 1); switch (tr.ease) { case 'smooth': return t * t * t * (t * (t * 6 - 15) + 10); case 'in': return t * t * t; case 'out': return 1 - (1 - t) ** 3; case 'back': { const q = t - 1; return 1 + 2.4 * q * q * q + 1.4 * q * q; } default: return t; }
}
const V: Record<Dir4, [number, number]> = { l: [-1, 0], r: [1, 0], u: [0, -1], d: [0, 1] };
const move = (x: number, y: number) => (x || y ? `translate(${f2(x)} ${f2(y)})` : undefined);
const about = (W: number, H: number, s: number, r = 0) => `translate(${f2(W / 2)} ${f2(H / 2)})${r ? ` rotate(${f2(r)})` : ''} scale(${+s.toFixed(4)}) translate(${f2(-W / 2)} ${f2(-H / 2)})`;
function hole(shape: Transition['shape'], r: number, W: number, H: number): string {
  const x = W / 2, y = H / 2; if (r < 0.05) return `<path d="M${x} ${y}h.01Z"/>`;
  if (shape === 'star') { let d = ''; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, q = r * (i % 2 ? 1.02 : 2.35); d += `${i ? 'L' : 'M'}${f2(x + Math.cos(a) * q)} ${f2(y + Math.sin(a) * q)}`; } return `<path d="${d}Z"/>`; }
  if (shape === 'diamond') { const q = r * 1.75; return `<path d="M${f2(x)} ${f2(y - q)}L${f2(x + q)} ${f2(y)}L${f2(x)} ${f2(y + q)}L${f2(x - q)} ${f2(y)}Z"/>`; }
  if (shape === 'heart') { const s = r / 42, p = (a: number, b: number) => `${f2(x + a * s)} ${f2(y + (b - 6) * s)}`; return `<path d="M${p(0, 92)}C${p(-118, 14)} ${p(-86, -86)} ${p(0, -34)}C${p(86, -86)} ${p(118, 14)} ${p(0, 92)}Z"/>`; }
  return `<circle cx="${f2(x)}" cy="${f2(y)}" r="${f2(r)}"/>`;
}
/** Borda irregular, sempre a mesma, para o papel e para as pinceladas. */
const rough = (i: number, k: number) => sn(i * 0.9, 100 + k) * 0.7 + sn(i * 2.6, 110 + k) * 0.3;
/** Mistura no avanço `u` (0–1, antes da curva). `f`: quadro, para o que vibra. */
export function mixOf(tr: Transition, u: number, W: number, H: number, f: number, pre = ''): Mix {
  const p = easeTr(tr, u), q = clamp(p, 0, 1), k = clamp(tr.intensity ?? 1, 0, 2), D = Math.hypot(W, H), dir = tr.dir ?? (tr.type === 'wipe' ? 'r' : 'l'), [dx, dy] = V[dir];
  switch (tr.type) {
    case 'fade': return { a: {}, b: { op: q } };
    case 'dip': { const c = tr.color ?? '#000000', op = q < 0.5 ? q * 2 : (1 - q) * 2; return { a: { hide: q >= 0.5 }, b: { hide: q < 0.5 }, over: `<rect width="${W}" height="${H}" fill="${c}" opacity="${f2(op)}"/>` }; }
    case 'flash': { const c = tr.color ?? '#ffffff'; return { a: {}, b: { op: clamp((q - 0.38) / 0.24, 0, 1) }, over: `<rect width="${W}" height="${H}" fill="${c}" opacity="${f2(clamp(Math.sin(Math.PI * q) ** 1.4 * Math.min(1, k) * 1.02, 0, 1))}"/>` }; }
    case 'wipe': {
      const soft = clamp(tr.soft ?? 0, 0, 1) * 0.4, id = pre + 'wg'; if (soft < 0.01) { const w = W * q, h = H * q; return { a: {}, b: { clip: dx ? `<rect x="${f2(dx > 0 ? 0 : W - w)}" width="${f2(w)}" height="${H}"/>` : `<rect y="${f2(dy > 0 ? 0 : H - h)}" width="${W}" height="${f2(h)}"/>` } }; }
      const e = q * (1 + soft), s0 = e - soft, x1 = dx < 0 ? 1 : 0, x2 = dx > 0 ? 1 : 0, y1 = dy < 0 ? 1 : 0, y2 = dy > 0 ? 1 : 0; return { a: {}, b: { mask: `<rect width="${W}" height="${H}" fill="url(#${id})"/>` }, defs: `<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"><stop offset="${+clamp(s0, 0, 1).toFixed(4)}" stop-color="#fff" stop-opacity="${s0 < 0 ? f2(clamp(e / soft, 0, 1)) : 1}"/><stop offset="${+clamp(e, 0, 1).toFixed(4)}" stop-color="#fff" stop-opacity="${e > 1 ? f2(clamp((e - 1) / soft, 0, 1)) : 0}"/></linearGradient>` };
    }
    case 'slide': { const amt = 0.35 + 0.65 * clamp(k, 0, 1), sa = k === 1 ? 0.35 : amt, sb = k === 1 ? 1 : amt; return { a: { t: move(dx * W * p * sa, dy * H * p * sa) }, b: { t: move(-dx * W * sb * (1 - p), -dy * H * sb * (1 - p)), op: sb < 0.999 ? clamp(q / 0.5, 0, 1) : undefined } }; }
    case 'push': return { a: { t: move(dx * W * p, dy * H * p) }, b: { t: move(-dx * W * (1 - p), -dy * H * (1 - p)) } };
    case 'cover': case 'reveal': {
      const over = tr.type === 'cover', ox = over ? -dx * W * (1 - p) : dx * W * p, oy = over ? -dy * H * (1 - p) : dy * H * p, id = pre + 'sg', w = W * 0.035, off = over ? 1 : -1, sx = dx ? (off * dx > 0 ? ox + W : ox - w) : ox, sy = dy ? (off * dy > 0 ? oy + H : oy - w) : oy, flip = dx ? off * dx > 0 : off * dy > 0;
      const sh = `<rect x="${f2(sx)}" y="${f2(sy)}" width="${f2(dx ? w : W)}" height="${f2(dy ? w : H)}" fill="url(#${id})"/>`, defs = `<linearGradient id="${id}" ${dx ? 'x1="0" x2="1" y1="0" y2="0"' : 'x1="0" x2="0" y1="0" y2="1"'}><stop offset="0" stop-color="#120a10" stop-opacity="${flip ? 0.34 : 0}"/><stop offset="1" stop-color="#120a10" stop-opacity="${flip ? 0 : 0.34}"/></linearGradient>`;
      return over ? { a: {}, b: { t: move(ox, oy) }, between: sh, defs } : { a: { t: move(ox, oy) }, b: {}, aTop: true, between: sh, defs };
    }
    case 'iris': return { a: {}, b: { clip: hole(tr.shape, (q * D) / 2, W, H) } };
    case 'irisclose': { const c = tr.color ?? '#0d0a0c', bg = `<rect width="${W}" height="${H}" fill="${c}"/>`, r = ((q < 0.46 ? 1 - q / 0.46 : q > 0.54 ? (q - 0.54) / 0.46 : 0) * D) / 2; return q < 0.5 ? { a: { clip: hole(tr.shape, r, W, H) }, b: { hide: true }, defs: '', between: bg, aTop: true } : { a: { hide: true }, b: { clip: hole(tr.shape, r, W, H) }, between: bg }; }
    case 'zoom': { const s = 0.4 + 0.9 * Math.min(1.4, k); return { a: { t: about(W, H, 1 + s * 1.3 * p), op: 1 - clamp((q - 0.25) / 0.6, 0, 1) }, b: { t: about(W, H, lerp(1 / (1 + s * 0.8), 1, p)), op: clamp(q / 0.55, 0, 1) }, aTop: true }; }
    case 'whip': { const at = (x: number) => { const t = clamp(x, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); }, e = at(u), v = Math.min(70, Math.sin(Math.PI * clamp(u, 0, 1)) ** 2 * 62 * k) * (H / 720), bl: [number, number] = [Math.abs(dx) * v, Math.abs(dy) * v]; return { a: { t: move(dx * W * e, dy * H * e), blur: bl }, b: { t: move(-dx * W * (1 - e), -dy * H * (1 - e)), blur: bl } }; }
    case 'blur': { const v = 24 * k * (H / 720), a = v * clamp(q / 0.55, 0, 1), b = v * clamp((1 - q) / 0.55, 0, 1); return { a: { blur: [a, a] }, b: { blur: [b, b], op: clamp((q - 0.3) / 0.4, 0, 1) } }; }
    case 'blinds': { const n = 9, hz = !!dy, L = (hz ? H : W) / n; let d = ''; for (let i = 0; i < n; i++) { const c = clamp(q * 1.5 - (((dx || dy) > 0 ? i : n - 1 - i) / n) * 0.5, 0, 1), w = L * c + (c > 0 ? 0.6 : 0); d += hz ? `<rect y="${f2(i * L)}" width="${W}" height="${f2(w)}"/>` : `<rect x="${f2(i * L)}" width="${f2(w)}" height="${H}"/>`; } return { a: {}, b: { clip: d } }; }
    case 'clock': { const a = q * 359.99, r = D, e = (a * Math.PI) / 180 - Math.PI / 2; return { a: {}, b: { clip: q >= 0.999 ? `<rect width="${W}" height="${H}"/>` : `<path d="M${W / 2} ${H / 2}V${f2(H / 2 - r)}A${f2(r)} ${f2(r)} 0 ${a > 180 ? 1 : 0} 1 ${f2(W / 2 + Math.cos(e) * r)} ${f2(H / 2 + Math.sin(e) * r)}Z"/>` } }; }
    case 'paper': {
      const c = tr.color ?? '#f8f1e1', hz = !!dx, span = hz ? W : H, across = hz ? H : W, tilt = across * 0.16, sg = hz ? dx : dy, lip = span * 0.035, at = lerp(-tilt - lip * 2.4, span + tilt + lip * 2.4, q), n = 26, edge = (off: number, amp: number, s: number) => Array.from({ length: n + 1 }, (_, i) => { const y = (i / n) * across * 1.08 - across * 0.04, x = at + off + ((i / n) * 2 - 1) * tilt * 0.6 + rough(i, s) * amp; return [sg > 0 ? x : span - x, y] as const; });
      const pt = ([a, b]: readonly [number, number]) => (hz ? `${f2(a)} ${f2(b)}` : `${f2(b)} ${f2(a)}`), poly = (e: (readonly [number, number])[]) => { const z = sg > 0 ? -span * 0.5 : span * 1.5; return `M${pt([z, -across * 0.1])}L${e.map(pt).join('L')}L${pt([z, across * 1.1])}Z`; }, cut = edge(0, 15 * (H / 720), 1), rip = edge(lip, 24 * (H / 720), 2), ln = edge(lip * 1.55, 10 * (H / 720), 3);
      return { a: {}, b: { clip: `<path d="${poly(cut)}"/>` }, between: `<path d="${poly(rip)}" fill="${c}"/><path d="M${ln.map(pt).join('L')}" fill="none" stroke="#221c22" stroke-width="${f2(3.2 * (H / 720))}" stroke-linejoin="round"/>` };
    }
    case 'brush': { const n = 6, hz = !!dx, span = hz ? W : H, L = (hz ? H : W) / n, sg = hz ? dx : dy; let d = ''; const order = [2, 0, 4, 1, 5, 3]; for (let i = 0; i < n; i++) { const e = clamp(q * 1.62 - order[i] * 0.124, 0, 1), end = lerp(-span * 0.16, span * 1.16, e), a = i * L - L * 0.09, b = (i + 1) * L + L * 0.09; if (e <= 0) continue; let s = ''; for (let j = 0; j <= 8; j++) { const y = lerp(a, b, j / 8), x = end + rough(j + i * 9, 4) * span * 0.045 - Math.abs(j / 8 - 0.5) * span * 0.06, X = sg > 0 ? x : span - x; s += `L${hz ? `${f2(X)} ${f2(y)}` : `${f2(y)} ${f2(X)}`}`; } const z = sg > 0 ? -span * 0.3 : span * 1.3; d += `<path d="M${hz ? `${f2(z)} ${f2(a)}` : `${f2(a)} ${f2(z)}`}${s}L${hz ? `${f2(z)} ${f2(b)}` : `${f2(b)} ${f2(z)}`}Z"/>`; } return { a: {}, b: { clip: d || '<path d="M0 0h.01Z"/>' } }; }
    case 'burn': {
      const h = Math.sin(Math.PI * q), id = pre + 'bg', n = 5; let s = ''; for (let i = 0; i < n; i++) { const x = W * (0.5 + 0.44 * sn(i * 3.1 + 0.4, 120)), y = H * (0.5 + 0.42 * sn(i * 2.3 + 0.7, 121)), r = D * (0.1 + 0.62 * clamp(q * 1.9 - i * 0.12, 0, 1)) * (1 + 0.05 * sn(f * 0.7 + i, 122)); s += `<circle cx="${f2(x)}" cy="${f2(y)}" r="${f2(r)}" fill="url(#${id})" opacity="${f2(clamp(h * 1.5 * Math.min(1.2, k), 0, 1))}"/>`; }
      return { a: {}, b: { op: clamp((q - 0.42) / 0.2, 0, 1) }, over: `${s}<rect width="${W}" height="${H}" fill="#fff4d2" opacity="${f2(clamp((h - 0.62) * 2.5 * Math.min(1.2, k), 0, 1))}"/>`, defs: `<radialGradient id="${id}"><stop offset="0" stop-color="#fffbe6"/><stop offset=".42" stop-color="#ffd26a" stop-opacity=".95"/><stop offset=".7" stop-color="#f0641e" stop-opacity=".82"/><stop offset=".88" stop-color="#5a1408" stop-opacity=".55"/><stop offset="1" stop-color="#2a0a05" stop-opacity="0"/></radialGradient>` };
    }
    case 'static': {
      const h = Math.sin(Math.PI * q), n = clamp(h * 1.55 * Math.min(1.3, k), 0, 1), id = pre + 'sn', z = 300 * (H / 720), jx = (q < 0.5 ? 1 : -1) * h * 46 * sn(f * 0.9, 130) * (H / 720), roll = q < 0.5 ? 0 : (1 - clamp((q - 0.5) / 0.3, 0, 1)) * H * 0.28, sd = (i: number) => sn(f * 1.7 + i, 131);
      const s: Side = { t: move(jx, 0) }; return { a: { ...s, hide: q >= 0.5 }, b: { t: move(jx, -roll), hide: q < 0.5 }, over: `<rect width="${W}" height="${H}" fill="url(#${id})" opacity="${f2(n)}"/><path d="${[0, 1, 2].map((i) => `M0 ${f2(H * (0.5 + 0.5 * sd(i * 7)))}h${W}v${f2(H * 0.05 * (1 + sd(i)))}H0z`).join('')}" fill="#f4f6fa" opacity="${f2(n * 0.5)}"/>`, defs: `<pattern id="${id}" xlink:href="#va-snow" patternTransform="translate(${Math.round((sd(3) + 1) * z)} ${Math.round((sd(5) + 1) * z)}) scale(${+(z / SNOW).toFixed(4)})"/>` };
    }
    default: return { a: { hide: true }, b: {} };
  }
}
