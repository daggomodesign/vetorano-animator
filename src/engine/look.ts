// Linguagens visuais de gravação: película, televisão, vídeo doméstico, reality. Cada uma é uma receita de ingredientes reais
// (cor, grão, tremor de janela, riscos, varrimento, desvio de cor, meio-tom, relógio no ecrã…) que se doseiam e se somam.
// SVG puro e determinístico: o mesmo quadro dá sempre o mesmo grão, no palco e no ficheiro. O grão é um azulejo PNG desenhado uma
// só vez, em vez de ruído calculado a cada quadro: é o que mantém isto leve num telemóvel.
import type { LookItem, Shot } from '../core/types';
import { clamp, lerp } from '../core/util';
import { ez, sn } from './cine';
import { f2 } from './geom';

// ───────────── matrizes de cor ─────────────
type M20 = number[];
const ID: M20 = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0];
const mulC = (a: M20, b: M20): M20 => { const o: M20 = []; for (let r = 0; r < 4; r++) for (let c = 0; c < 5; c++) { let v = c === 4 ? a[r * 5 + 4] : 0; for (let k = 0; k < 4; k++) v += a[r * 5 + k] * b[k * 5 + c]; o.push(v); } return o; };
const chain = (...l: M20[]) => l.reduce((a, b) => mulC(b, a)); // aplica pela ordem escrita
const [LR, LG, LB] = [0.2126, 0.7152, 0.0722];
const sat = (s: number): M20 => [LR + (1 - LR) * s, LG * (1 - s), LB * (1 - s), 0, 0, LR * (1 - s), LG + (1 - LG) * s, LB * (1 - s), 0, 0, LR * (1 - s), LG * (1 - s), LB + (1 - LB) * s, 0, 0, 0, 0, 0, 1, 0];
const con = (c: number, at = 0.5): M20 => [c, 0, 0, 0, at * (1 - c), 0, c, 0, 0, at * (1 - c), 0, 0, c, 0, at * (1 - c), 0, 0, 0, 1, 0];
const gain = (r: number, g: number, b: number): M20 => [r, 0, 0, 0, 0, 0, g, 0, 0, 0, 0, 0, b, 0, 0, 0, 0, 0, 1, 0];
const lift = (r: number, g: number, b: number): M20 => [1 - r, 0, 0, 0, r, 0, 1 - g, 0, 0, g, 0, 0, 1 - b, 0, b, 0, 0, 0, 1, 0];
const mono = (r: number, g: number, b: number): M20 => [LR * r, LG * r, LB * r, 0, 0, LR * g, LG * g, LB * g, 0, 0, LR * b, LG * b, LB * b, 0, 0, 0, 0, 0, 1, 0];

// ───────────── receitas ─────────────
interface Prim { m: M20; grain: number; flick: number; weave: number; hand: number; slip: number; scr: number; dust: number; vig: number; rgb: number; rgbY: number; scan: number; roll: number; trk: number; leak: number; half: number; paper: number; gate: number; tube: number; bloom: number; soft: number; /** quadros por segundo da gravação (0 = os do projeto) */ fps: number; osd: { k: 'vhs' | 'rec' | 'cctv' | 'date'; a: number; txt?: string }[] }
type Rec = Partial<Omit<Prim, 'osd'>> & { osd?: Prim['osd'][number]['k'] };
export interface LookDef { id: string; n: string; hint: string; group: 'epoca' | 'ingrediente'; r: Rec; sw: [string, string, string] }
export const LOOKS: LookDef[] = [
  { id: 'silent', group: 'epoca', n: 'Cinema mudo', hint: '1915 · manivela, riscos e luz a tremer', sw: ['#1d1a16', '#8f8672', '#efe4c6'], r: { m: chain(mono(1.05, 0.98, 0.84), con(1.28), lift(0.05, 0.043, 0.03)), grain: 0.62, flick: 0.95, weave: 0.8, slip: 0.7, scr: 0.95, dust: 0.9, vig: 0.95, gate: 1, soft: 0.5, fps: 14 } },
  { id: 'noir', group: 'epoca', n: 'Filme noir', hint: '1944 · preto e branco duro, sombra nas bordas', sw: ['#0b0b0d', '#5b5c60', '#f4f4f2'], r: { m: chain(mono(1, 1, 1.02), con(1.62, 0.46)), grain: 0.4, flick: 0.18, weave: 0.18, vig: 1.25, bloom: 0.35, scr: 0.12, dust: 0.15 } },
  { id: 'techni', group: 'epoca', n: 'Technicolor', hint: '1955 · cor saturada de estúdio, halo quente', sw: ['#c3261d', '#0f8f8a', '#f3b72b'], r: { m: chain([1.12, -0.06, -0.06, 0, 0, 0.03, 0.94, 0.03, 0, 0, -0.06, 0.26, 0.8, 0, 0, 0, 0, 0, 1, 0], sat(1.32), con(1.08), gain(1.02, 0.975, 0.94)), grain: 0.2, vig: 0.42, bloom: 0.5, weave: 0.12, dust: 0.12 } },
  { id: 'super8', group: 'epoca', n: 'Super 8', hint: '1973 · filme de família, luz que entra pela janela', sw: ['#5a2f16', '#e08a34', '#f7dfa6'], r: { m: chain(sat(0.84), con(0.94), gain(1.13, 1.0, 0.8), lift(0.1, 0.055, 0.03)), grain: 0.7, flick: 0.42, weave: 0.75, slip: 0.25, scr: 0.3, dust: 0.6, vig: 0.75, leak: 0.95, gate: 1, soft: 0.7, fps: 18 } },
  { id: 'tv60', group: 'epoca', n: 'TV de válvulas', hint: '1962 · preto e branco azulado e varrimento', sw: ['#10151b', '#66747f', '#dfe9ee'], r: { m: chain(mono(0.95, 1.0, 1.05), con(1.18), lift(0.055, 0.065, 0.08)), grain: 0.45, flick: 0.28, scan: 1, roll: 1, vig: 0.85, tube: 1, soft: 0.9, rgb: 0 } },
  { id: 'vhs', group: 'epoca', n: 'VHS', hint: '1988 · cor que escorre, faixa de tracking e relógio', sw: ['#24204a', '#d23b78', '#5bd0c9'], r: { m: chain(sat(1.2), con(0.9), gain(1.05, 0.97, 1.03), lift(0.075, 0.06, 0.1)), grain: 0.34, rgb: 1, scan: 0.62, trk: 1, weave: 0.14, vig: 0.3, soft: 0.85, osd: 'vhs' } },
  { id: 'reality', group: 'epoca', n: 'Reality show', hint: 'operador na mão, REC, contraste frio', sw: ['#101820', '#e33b32', '#dfe8ef'], r: { m: chain(sat(0.9), con(1.2), gain(0.96, 1.0, 1.06)), grain: 0.24, hand: 1, vig: 0.45, osd: 'rec' } },
  { id: 'doc16', group: 'epoca', n: 'Documentário 16 mm', hint: '1968 · neutro, grão vivo, câmera ao ombro', sw: ['#25261f', '#8a8763', '#e6e2cf'], r: { m: chain(sat(0.74), con(1.06), gain(1.02, 1.02, 0.9), lift(0.045, 0.045, 0.035)), grain: 0.68, flick: 0.16, weave: 0.42, hand: 0.45, scr: 0.12, dust: 0.3, vig: 0.4 } },
  { id: 'cctv', group: 'epoca', n: 'Vigilância', hint: 'verde, aos saltos, com data e câmera', sw: ['#0b1a10', '#3f7a52', '#c5efcf'], r: { m: chain(mono(0.74, 1.04, 0.82), con(1.14), lift(0.025, 0.05, 0.035)), grain: 0.55, scan: 0.8, vig: 0.75, trk: 0.18, soft: 0.8, fps: 6, osd: 'cctv' } },
  { id: 'print', group: 'epoca', n: 'Impresso UPA', hint: 'papel, meio-tom e cor fora de registro', sw: ['#221c22', '#d1432f', '#f1e2c0'], r: { m: chain(sat(0.94), gain(1.0, 0.965, 0.88), lift(0.11, 0.085, 0.08)), half: 1, paper: 1, rgb: 0.42, rgbY: 0.4, vig: 0.16, fps: 12 } },
  { id: 'dream', group: 'epoca', n: 'Sonho', hint: 'lembrança: luz que transborda e cor lavada', sw: ['#b8a7cf', '#f4d7dc', '#fffaf0'], r: { m: chain(sat(0.76), con(0.84), gain(1.05, 1.0, 1.05), lift(0.13, 0.11, 0.145)), bloom: 1.2, soft: 0.6, vig: -0.75, leak: 0.3 } },
  { id: 'x-grain', group: 'ingrediente', n: 'Grão', hint: 'textura de película', sw: ['#444', '#888', '#ccc'], r: { grain: 1 } },
  { id: 'x-scratch', group: 'ingrediente', n: 'Riscos e pó', hint: 'fitas muito passadas', sw: ['#222', '#eee', '#999'], r: { scr: 1, dust: 1 } },
  { id: 'x-flick', group: 'ingrediente', n: 'Cintilação', hint: 'exposição que oscila', sw: ['#333', '#fff', '#aaa'], r: { flick: 1 } },
  { id: 'x-weave', group: 'ingrediente', n: 'Janela instável', hint: 'a película dança no projetor', sw: ['#555', '#bbb', '#777'], r: { weave: 1.1, slip: 0.8 } },
  { id: 'x-vig', group: 'ingrediente', n: 'Vinheta', hint: 'escurece as bordas', sw: ['#000', '#777', '#fff'], r: { vig: 1.1 } },
  { id: 'x-mono', group: 'ingrediente', n: 'Preto e branco', hint: 'só luz', sw: ['#000', '#808080', '#fff'], r: { m: chain(mono(1, 1, 1), con(1.12)) } },
  { id: 'x-sepia', group: 'ingrediente', n: 'Sépia', hint: 'fotografia antiga', sw: ['#3b2412', '#a87b45', '#f3dfb8'], r: { m: chain(mono(1.08, 0.9, 0.68), con(1.05), lift(0.07, 0.045, 0.02)) } },
  { id: 'x-fade', group: 'ingrediente', n: 'Cor desbotada', hint: 'anos ao sol', sw: ['#7a5a4a', '#d9b48c', '#f3e6cc'], r: { m: chain(sat(0.62), con(0.82), gain(1.07, 0.99, 0.88), lift(0.13, 0.09, 0.075)) } },
  { id: 'x-rgb', group: 'ingrediente', n: 'Cor deslocada', hint: 'os canais separam-se', sw: ['#f03', '#0cf', '#fff'], r: { rgb: 1.3 } },
  { id: 'x-scan', group: 'ingrediente', n: 'Linhas de varrimento', hint: 'ecrã de tubo', sw: ['#111', '#4a5a66', '#dfe'], r: { scan: 1.1, roll: 0.7 } },
  { id: 'x-track', group: 'ingrediente', n: 'Tracking', hint: 'fita mal alinhada', sw: ['#223', '#fff', '#88a'], r: { trk: 1.25 } },
  { id: 'x-leak', group: 'ingrediente', n: 'Luz vazada', hint: 'clarões quentes', sw: ['#e33', '#fa3', '#fe9'], r: { leak: 1.2 } },
  { id: 'x-half', group: 'ingrediente', n: 'Meio-tom', hint: 'pontos de gráfica', sw: ['#221c22', '#d1432f', '#f8f1e1'], r: { half: 1.2 } },
  { id: 'x-gate', group: 'ingrediente', n: 'Janela 4:3', hint: 'cantos redondos e margem preta', sw: ['#000', '#333', '#ddd'], r: { gate: 1 } },
  { id: 'x-bloom', group: 'ingrediente', n: 'Halo de luz', hint: 'os brancos transbordam', sw: ['#fff', '#ffe9b8', '#fbb'], r: { bloom: 1 } },
  { id: 'x-low', group: 'ingrediente', n: 'Poucos quadros', hint: 'movimento de animação limitada', sw: ['#222', '#d1432f', '#fff'], r: { fps: 8 } },
  { id: 'x-date', group: 'ingrediente', n: 'Data na imagem', hint: 'relógio de câmera doméstica', sw: ['#111', '#fb4', '#fd9'], r: { osd: 'date' } },
];
const byId = new Map(LOOKS.map((l) => [l.id, l]));
export const lookDef = (k: string) => byId.get(k);
/** Texto do relógio no ecrã: só estas receitas o mostram. */
export const lookText = (k: string) => { const o = byId.get(k)?.r.osd; return o === 'vhs' ? '12.06.1988' : o === 'rec' ? 'CAM 2' : o === 'cctv' ? 'CAM 04' : o === 'date' ? "12  6 '94" : null; };

/** Dose no quadro `f`, com entrada e saída suaves. */
export function doseAt(l: LookItem, f: number, dur: number, fps: number): number {
  if (l.off || !(l.a > 0)) return 0; const a = l.f || 0, whole = !(l.d > 0), b = whole ? dur : a + l.d, s = Math.max(0, l.s || 0) * fps; if (f < a || (!whole && f >= b)) return 0;
  let k = 1; if (s > 0) { if (a > 0 || !whole) k = Math.min(k, ez((f - a + 1) / (s + 1))); if (!whole && b < dur) k = Math.min(k, ez((b - f) / (s + 1))); } return l.a * k;
}
function gather(shot: Shot, f: number, fps: number): Prim | null {
  const list = shot.cine?.on === false ? [] : shot.cine?.looks ?? []; let P: Prim | null = null;
  for (const l of list) {
    const d = byId.get(l.k), a = d ? doseAt(l, f, shot.dur, fps) : 0; if (!d || a <= 0.004) continue; const { m, osd, fps: slow, ...rest } = d.r;
    P ??= { m: ID, grain: 0, flick: 0, weave: 0, hand: 0, slip: 0, scr: 0, dust: 0, vig: 0, rgb: 0, rgbY: 0, scan: 0, roll: 0, trk: 0, leak: 0, half: 0, paper: 0, gate: 0, tube: 0, bloom: 0, soft: 0, fps: 0, osd: [] };
    if (m) P.m = mulC(ID.map((v, i) => lerp(v, m[i], clamp(a, 0, 1.4))), P.m);
    for (const k in rest) { const q = k as Exclude<keyof Rec, 'm' | 'osd' | 'fps'>; P[q] = k === 'gate' || k === 'tube' ? Math.max(P[q], Math.min(1, (rest as any)[k] * a)) : P[q] + (rest as any)[k] * a; }
    if (slow && a > 0.3) { const r = lerp(fps, slow, clamp((a - 0.3) / 0.4, 0, 1)); if (r < fps - 0.5) P.fps = P.fps ? Math.min(P.fps, r) : r; }
    if (osd && a > 0.08) P.osd.push({ k: osd, a: Math.min(1, a * 1.5), txt: l.txt });
  }
  return P;
}
const speedOf = (shot: Shot) => { const l = (shot.cine?.looks ?? []).filter((q) => !q.off && q.a > 0); return l.length ? l.reduce((a, q) => a + (q.v || 1), 0) / l.length : 1; };

// ───────────── azulejos de ruído ─────────────
const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
/** PNG cinzento com transparência, sem compressão: não precisa de canvas e sai igual em qualquer navegador. */
function png(n: number, px: (i: number) => [number, number]): string {
  const raw = new Uint8Array(n * (1 + n * 2)); let o = 0; for (let y = 0; y < n; y++) { raw[o++] = 0; for (let x = 0; x < n; x++) { const [v, a] = px(y * n + x); raw[o++] = v; raw[o++] = a; } }
  let a = 1, b = 0; for (const v of raw) { a = (a + v) % 65521; b = (b + a) % 65521; }
  const blocks: number[] = [0x78, 0x01]; for (let i = 0; i < raw.length; i += 65535) { const part = raw.subarray(i, i + 65535), L = part.length; blocks.push(i + 65535 >= raw.length ? 1 : 0, L & 255, L >> 8, ~L & 255, (~L >> 8) & 255); for (const v of part) blocks.push(v); } blocks.push(b >> 8, b & 255, a >> 8, a & 255);
  const u32 = (v: number) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255], ch = (tag: string, d: number[]) => { const t = [...tag].map((c) => c.charCodeAt(0)).concat(d); let c = 0xffffffff; for (const v of t) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return [...u32(d.length), ...t, ...u32((c ^ 0xffffffff) >>> 0)]; };
  const all = [137, 80, 78, 71, 13, 10, 26, 10, ...ch('IHDR', [...u32(n), ...u32(n), 8, 4, 0, 0, 0]), ...ch('IDAT', blocks), ...ch('IEND', [])]; let s = ''; for (let i = 0; i < all.length; i += 8192) s += String.fromCharCode(...all.slice(i, i + 8192)); return 'data:image/png;base64,' + btoa(s);
}
const rng = (seed: number) => { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
export const GRAIN = 120, SNOW = 96;
let grainURL = '', snowURL = '';
export const grainTile = () => (grainURL ||= (() => { const r = rng(1964); return png(GRAIN, () => { const n = (r() + r() + r() - 1.5) / 1.5; return [n > 0 ? 255 : 0, Math.min(255, Math.round(Math.pow(Math.abs(n), 1.15) * 330))]; }); })());
export const snowTile = () => (snowURL ||= (() => { const r = rng(77); return png(SNOW, () => { const v = r(); return [Math.round(v * v * 255), 255]; }); })());

/** Definições dos azulejos usados num trecho de SVG. Ficam uma só vez no documento; cada quadro só lhes muda o lugar. */
export const tileDefs = (svg: string) => (svg.includes('#va-grain') ? `<pattern id="va-grain" patternUnits="userSpaceOnUse" width="${GRAIN}" height="${GRAIN}"><image xlink:href="${grainTile()}" width="${GRAIN}" height="${GRAIN}"/></pattern>` : '') + (svg.includes('#va-snow') ? `<pattern id="va-snow" patternUnits="userSpaceOnUse" width="${SNOW}" height="${SNOW}"><image xlink:href="${snowTile()}" width="${SNOW}" height="${SNOW}"/></pattern>` : '');

// ───────────── letras do ecrã (5 × 7) ─────────────
const GL: Record<string, string> = { '0': '3E5149453E', '1': '00427F4000', '2': '4261514946', '3': '2141454B31', '4': '1814127F10', '5': '2745454539', '6': '3C4A494930', '7': '0171090503', '8': '3649494936', '9': '064949291E', ':': '0036360000', '.': '0060600000', '-': '0808080808', '/': '2010080402', "'": '0005030000', '!': '00005F0000', '?': '0201510906', ',': '0050300000', '+': '08083E0808', '&': '3649552250', '>': '7F3E1C0800', A: '7E1111117E', B: '7F49494936', C: '3E41414122', D: '7F4141221C', E: '7F49494941', F: '7F09090901', G: '3E4149497A', H: '7F0808087F', I: '00417F4100', J: '2040413F01', K: '7F08142241', L: '7F40404040', M: '7F020C027F', N: '7F0408107F', O: '3E4141413E', P: '7F09090906', Q: '3E4151215E', R: '7F09192946', S: '4649494931', T: '01017F0101', U: '3F4040403F', V: '1F2040201F', W: '3F4038403F', X: '6314081463', Y: '0708700807', Z: '6151494543' };
/** Texto em pixéis: um só caminho, igual em qualquer aparelho e sem depender de fontes. */
export function osdPath(txt: string, x: number, y: number, s: number): string {
  let d = ''; for (const c of txt.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()) { const g = GL[c]; if (g) for (let i = 0; i < 5; i++) { const col = parseInt(g.slice(i * 2, i * 2 + 2), 16); for (let r = 0; r < 7; r++) if (col & (1 << r)) { let e = r; while (e < 6 && col & (1 << (e + 1))) e++; d += `M${f2(x + i * s)} ${f2(y + r * s)}h${f2(s * 1.04)}v${f2((e - r + 1) * s)}h${f2(-s * 1.04)}z`; r = e; } } x += (c === "'" || c === '.' || c === ':' ? 4.4 : 6) * s; } return d;
}
export const osdWidth = (txt: string, s: number) => [...txt].reduce((a, c) => a + (c === "'" || c === '.' || c === ':' ? 4.4 : 6) * s, 0) - s;
const two = (n: number) => String(Math.floor(n)).padStart(2, '0');

// ───────────── resultado ─────────────
export interface LookFrame { /** transformação do conteúdo (janela instável, câmera na mão) */ warp: string; /** primitivas de filtro, por ordem */ filter: (src: string) => { s: string; out: string } | null; /** desenhado por cima */ over: string; defs: string }
/** Quadro que a gravação mostra: a manivela do cinema mudo e a vigilância têm menos imagens por segundo. */
export function heldFrame(shot: Shot, f: number, fps: number): number { const P = shot.cine?.looks?.length ? gather(shot, f, fps) : null; if (!P?.fps) return f; const h = fps / P.fps; return Math.max(0, Math.min(f, Math.ceil(Math.floor(f / h + 1e-6) * h - 1e-6))); }
export function lookAt(shot: Shot, f: number, fps: number, W: number, H: number, pre: string, light = false): LookFrame | null {
  if (!shot.cine?.looks?.length) return null; const P = gather(shot, f, fps); if (!P) return null;
  const v = speedOf(shot), t = f / fps, j = Math.floor((f * v) / (fps > 30 ? 2 : 1)), r = rng(j * 7919 + 13), U = H / 720, id = (k: string) => pre + 'lk' + k; let over = '', defs = '', warp = '';
  // janela e operador
  const wv = P.weave * U, hd = P.hand * U; if (wv || hd || P.slip) {
    const slip = P.slip && Math.floor(t * v * 1.4) % 5 === 3 && (t * v * 1.4) % 1 < 0.09 ? P.slip * 26 * U : 0, dx = (sn(j * 0.31, 1) * 3.4 + sn(j * 0.9, 2) * 1.3) * wv + (sn(t * v * 0.7, 31) * 15 + sn(t * v * 2.2, 32) * 4) * hd, dy = (sn(j * 0.37, 3) * 3 + sn(j * 0.95, 4) * 1.6) * wv + (sn(t * v * 0.8, 33) * 11 + sn(t * v * 2.5, 34) * 4) * hd + slip, ro = sn(j * 0.21, 5) * 0.16 * P.weave + sn(t * v * 0.55, 35) * 0.75 * P.hand, z = 1 + 0.012 * P.weave + 0.05 * P.hand + 0.006 * P.slip;
    warp = `translate(${f2(W / 2 + dx)} ${f2(H / 2 + dy)}) rotate(${+ro.toFixed(3)}) scale(${+z.toFixed(4)}) translate(${f2(-W / 2)} ${f2(-H / 2)})`;
  }
  // luz vazada
  if (P.leak > 0.01) { const c = ['#ff5a1f', '#ffb02e', '#ff2f3a']; for (let i = 0; i < 3; i++) { const k = clamp(P.leak * (0.34 + 0.55 * sn(t * v * 0.55 + i * 3.7, 40 + i)), 0, 0.85); if (k < 0.02) continue; const g = id('l' + i); defs += `<radialGradient id="${g}"><stop offset="0" stop-color="${c[i]}" stop-opacity=".9"/><stop offset=".45" stop-color="${c[i]}" stop-opacity=".34"/><stop offset="1" stop-color="${c[i]}" stop-opacity="0"/></radialGradient>`; over += `<ellipse cx="${f2((i === 1 ? 1.02 : -0.03) * W + sn(t * v * 0.4, 50 + i) * W * 0.09)}" cy="${f2(H * (0.24 + 0.3 * i) + sn(t * v * 0.33, 60 + i) * H * 0.2)}" rx="${f2(W * (0.3 + 0.08 * i))}" ry="${f2(H * 0.62)}" fill="url(#${g})" opacity="${f2(k)}"/>`; } }
  // meio-tom e papel
  if (P.half > 0.01) { const s = 7.4 * U, g = id('h'); defs += `<pattern id="${g}" patternUnits="userSpaceOnUse" width="${f2(s)}" height="${f2(s)}" patternTransform="rotate(24)"><circle cx="${f2(s / 2)}" cy="${f2(s / 2)}" r="${f2(s * 0.27)}" fill="#3a1c22"/></pattern>`; over += `<rect width="${W}" height="${H}" fill="url(#${g})" opacity="${f2(clamp(P.half * 0.27, 0, 0.5))}"/>`; }
  const tile = (k: string, size: number, x: number, y: number, op: number) => { const g = id(k); defs += `<pattern id="${g}" xlink:href="#va-grain" patternTransform="translate(${Math.round(x)} ${Math.round(y)}) scale(${+(size / GRAIN).toFixed(4)})"/>`; over += `<rect width="${W}" height="${H}" fill="url(#${g})" opacity="${f2(clamp(op, 0, 1))}"/>`; };
  if (P.paper > 0.01) tile('p', 560 * U, Math.floor(j / 4) % 3 * 97, Math.floor(j / 4) % 2 * 61, P.paper * 0.2);
  if (P.grain > 0.01) tile('g', 210 * U, r() * 210 * U, r() * 210 * U, P.grain * 0.52);
  // riscos: ficam alguns quadros no mesmo sítio, a tremer
  if (P.scr > 0.01) for (let i = 0; i < 4; i++) { const life = Math.floor((j + i * 23) / (15 + i * 11)), q = rng(life * 131 + i * 977); if (q() > P.scr * 0.72) continue; const x = q() * W, w = (0.7 + q() * 1.5) * U, dark = q() < 0.3, a = sn(j * 0.8, 70 + i) * 1.6 * U; over += `<path d="M${f2(x + a)} -6C${f2(x + a + 2 * U)} ${f2(H * 0.33)} ${f2(x - a)} ${f2(H * 0.66)} ${f2(x + a * 0.4)} ${H + 6}" fill="none" stroke="${dark ? '#120c08' : '#fff8e6'}" stroke-width="${f2(w)}" opacity="${f2(clamp(0.34 + q() * 0.4, 0, 0.8) * Math.min(1, P.scr))}"/>`; }
  if (P.dust > 0.01) { const n = Math.round(P.dust * (3 + r() * 6)); let dark = '', white = ''; for (let i = 0; i < n; i++) { const x = r() * W, y = r() * H, s = (0.8 + r() * r() * 5.4) * U, hair = r() < 0.16; const d = hair ? `M${f2(x)} ${f2(y)}q${f2((r() - 0.5) * 60 * U)} ${f2((r() - 0.5) * 50 * U)} ${f2((r() - 0.5) * 80 * U)} ${f2((r() - 0.5) * 46 * U)}` : `M${f2(x - s)} ${f2(y)}q${f2(s * 0.5)} ${f2(-s * 1.3)} ${f2(s * 1.7)} ${f2(-s * 0.4)}q${f2(s * 0.6)} ${f2(s * 1.2)} ${f2(-s * 0.7)} ${f2(s * 1.1)}z`; if (hair) over += `<path d="${d}" fill="none" stroke="#17100b" stroke-width="${f2(1.3 * U)}" opacity="${f2(Math.min(0.8, 0.6 * P.dust))}"/>`; else if (r() < 0.6) dark += d; else white += d; } if (dark) over += `<path d="${dark}" fill="#17100b" opacity="${f2(Math.min(0.85, 0.7 * P.dust))}"/>`; if (white) over += `<path d="${white}" fill="#fff6e0" opacity="${f2(Math.min(0.9, 0.75 * P.dust))}"/>`; }
  // televisão e fita
  if (P.scan > 0.01) { const h = 4 * U, g = id('s'); defs += `<pattern id="${g}" patternUnits="userSpaceOnUse" width="${f2(8 * U)}" height="${f2(h)}"><rect width="${f2(8 * U)}" height="${f2(h * 0.48)}" fill="#05070a"/></pattern>`; over += `<rect width="${W}" height="${H}" fill="url(#${g})" opacity="${f2(clamp(P.scan * 0.32, 0, 0.7))}"/>`; }
  if (P.roll > 0.01) { const g = id('r'), y = (((t * v * 0.34) % 1) * 1.7 - 0.45) * H; defs += `<linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".55" stop-color="#fff" stop-opacity=".22"/><stop offset=".62" stop-color="#000" stop-opacity=".3"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient>`; over += `<rect y="${f2(y)}" width="${W}" height="${f2(H * 0.42)}" fill="url(#${g})" opacity="${f2(clamp(P.roll * 0.62, 0, 1))}"/>`; }
  const bands: [number, number, number][] = []; if (P.trk > 0.01) { // faixa que sobe devagar e soluços curtos
    const y0 = H * (1.02 - ((t * v * 0.09) % 1.22)), h0 = (26 + 12 * sn(j * 0.3, 80)) * U; bands.push([y0, h0, (18 + 16 * sn(j * 0.7, 81)) * P.trk * U]); if (sn(j * 0.12, 83) > 0.62) bands.push([H * (0.5 + 0.45 * sn(Math.floor(j / 3) * 1.7, 84)), 12 * U, 26 * P.trk * U]); bands.push([H * 0.965, H * 0.05, -22 * P.trk * U]);
    let d = ''; for (const [y, h] of bands) for (let i = 0; i < 16 * Math.min(1.4, P.trk); i++) { const q = r(); d += `M${f2(r() * W)} ${f2(y + r() * h)}h${f2((14 + q * q * 190) * U)}`; } over += `<path d="${d}" stroke="#fff" stroke-width="${f2(1.7 * U)}" fill="none" opacity="${f2(clamp(0.72 * P.trk, 0, 0.95))}"/>`;
  }
  // exposição, vinheta e janela
  if (P.flick > 0.01) { const k = clamp(P.flick * (0.05 + 0.13 * (0.5 + 0.5 * sn(j * 0.83, 90)) + (sn(j * 0.27, 91) > 0.55 ? 0.09 : 0)), 0, 0.6), w = sn(j * 1.21, 92) > 0.45 ? P.flick * 0.07 : 0; over += `<rect width="${W}" height="${H}" fill="#0a0603" opacity="${f2(k)}"/>` + (w ? `<rect width="${W}" height="${H}" fill="#fff3d6" opacity="${f2(clamp(w, 0, 0.3))}"/>` : ''); }
  if (Math.abs(P.vig) > 0.01) { const g = id('v'), w = P.vig < 0, c = w ? '#fff8ee' : '#050302'; defs += `<radialGradient id="${g}" cx="50%" cy="50%" r="71%"><stop offset="${w ? 38 : 42}%" stop-color="${c}" stop-opacity="0"/><stop offset="74%" stop-color="${c}" stop-opacity="${w ? 0.4 : 0.34}"/><stop offset="100%" stop-color="${c}" stop-opacity="${w ? 0.95 : 0.9}"/></radialGradient>`; over += `<rect width="${W}" height="${H}" fill="url(#${g})" opacity="${f2(clamp(Math.abs(P.vig), 0, 1))}"/>`; }
  for (const o of P.osd) over += osd(o, t, f, fps, W, H, U);
  const g43 = Math.max(P.gate, P.tube); if (g43 > 0.01) { const w = lerp(W, Math.min(W, (H * 4) / 3), g43), x = (W - w) / 2, m = (P.tube > P.gate ? 0.012 : 0.02) * H * g43, R = (P.tube > P.gate ? 0.13 : 0.055) * H * g43, x0 = x + m, y0 = m, x1 = W - x - m, y1 = H - m; over += `<path d="M-2 -2H${W + 2}V${H + 2}H-2Z M${f2(x0 + R)} ${f2(y0)}H${f2(x1 - R)}Q${f2(x1)} ${f2(y0)} ${f2(x1)} ${f2(y0 + R)}V${f2(y1 - R)}Q${f2(x1)} ${f2(y1)} ${f2(x1 - R)} ${f2(y1)}H${f2(x0 + R)}Q${f2(x0)} ${f2(y1)} ${f2(x0)} ${f2(y1 - R)}V${f2(y0 + R)}Q${f2(x0)} ${f2(y0)} ${f2(x0 + R)} ${f2(y0)}Z" fill="#070504" fill-rule="evenodd"/>`; }
  const colour = P.m !== ID, rgb = P.rgb * 5.2 * U, bloom = P.bloom, soft = P.soft * 0.75 * U;
  const filter = (src: string) => {
    if (!colour && !(rgb > 0.1) && !(bloom > 0.02) && !(soft > 0.1) && !bands.length) return null; let s = '', cur = src, n = 0; const put = (body: (res: string) => string) => { const res = 'k' + n++; s += body(res); cur = res; };
    if (soft > 0.1 && !light) put((q) => `<feGaussianBlur in="${cur}" stdDeviation="${f2(soft)}" result="${q}"/>`);
    if (colour) put((q) => `<feColorMatrix in="${cur}" type="matrix" values="${P.m.map((x) => +x.toFixed(3)).join(' ')}" result="${q}"/>`);
    if (bloom > 0.02 && !light) { const c = cur; put((q) => `<feGaussianBlur in="${c}" stdDeviation="${f2(11 * U)}" result="b0"/><feColorMatrix in="b0" type="matrix" values="2.1 0 0 0 -1.28 0 2.1 0 0 -1.28 0 0 2.1 0 -1.28 0 0 0 1 0" result="b1"/><feComposite in="${c}" in2="b1" operator="arithmetic" k1="${f2(-0.42 * Math.min(1, bloom))}" k2="1" k3="${f2(Math.min(1.5, bloom) * 0.52)}" k4="0" result="${q}"/>`); }
    if (rgb > 0.1 && !light) { const c = cur, y = P.rgbY * 4 * U; put((q) => `<feColorMatrix in="${c}" type="matrix" values="1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0" result="cr"/><feOffset in="cr" dx="${f2(rgb)}" dy="${f2(y)}" result="cr1"/><feColorMatrix in="${c}" type="matrix" values="0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 1 0" result="cg"/><feColorMatrix in="${c}" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 1 0" result="cb"/><feOffset in="cb" dx="${f2(-rgb)}" dy="${f2(-y)}" result="cb1"/><feBlend in="cr1" in2="cg" mode="screen" result="c2"/><feBlend in="c2" in2="cb1" mode="screen" result="${q}"/>`); }
    if (bands.length && !light) { const c = cur; let nodes = ''; bands.forEach(([y, h, dx], i) => { const y0 = clamp(y, 0, H), y1 = clamp(y + h, 0, H); if (y1 - y0 < 1) return; s += `<feOffset in="${c}" dx="${f2(dx)}" dy="0" x="0" y="${f2(y0)}" width="${W}" height="${f2(y1 - y0)}" result="t${i}"/>`; nodes += `<feMergeNode in="t${i}"/>`; }); if (nodes) put((q) => `<feMerge result="${q}"><feMergeNode in="${c}"/>${nodes}</feMerge>`); }
    return { s, out: cur };
  };
  return { warp, filter, over, defs };
}
function osd(o: Prim['osd'][number], t: number, f: number, fps: number, W: number, H: number, U: number): string {
  const s = 3.4 * U, op = f2(o.a), m = 44 * U, tx = (d: string, c: string, sh = true) => (sh ? `<path d="${d}" transform="translate(${f2(1.6 * U)} ${f2(1.8 * U)})" fill="#000" opacity="${f2(o.a * 0.6)}"/>` : '') + `<path d="${d}" fill="${c}" opacity="${op}"/>`, right = (q: string, y: number, z = s) => osdPath(q, W - m - osdWidth(q, z), y, z), hh = two(t / 3600), mm = two((t / 60) % 60), ss = two(t % 60);
  if (o.k === 'vhs') return tx(osdPath('PLAY >', m + W * 0.02, m, s * 1.25), '#f4f7ff') + tx(osdPath(o.txt ?? '12.06.1988', m + W * 0.02, H - m - 8 * s, s), '#f4f7ff') + tx(right(`SP ${hh}:${mm}:${ss}`, m), '#f4f7ff');
  if (o.k === 'date') return tx(right(o.txt ?? "12  6 '94", H - m - 8 * s, s), '#ffb144');
  if (o.k === 'cctv') return tx(osdPath(o.txt ?? 'CAM 04', m, m * 0.8, s), '#e2ffe9') + tx(right(`08-11-2003 02:${two((14 + t / 60) % 60)}:${ss}`, m * 0.8), '#e2ffe9') + (Math.floor(t * 1.4) % 2 ? '' : tx(osdPath('REC', m, H - m - 7 * s, s), '#ff8f7e'));
  const L = 46 * U, a = 26 * U, c = (x: number, y: number, dx: number, dy: number) => `M${f2(x + dx * L)} ${f2(y)}H${f2(x)}V${f2(y + dy * L)}`, on = Math.floor(t * 1.6) % 2 === 0;
  return `<path d="${c(a, a, 1, 1)}${c(W - a, a, -1, 1)}${c(a, H - a, 1, -1)}${c(W - a, H - a, -1, -1)}M${f2(W / 2 - 13 * U)} ${f2(H / 2)}h${f2(26 * U)}M${f2(W / 2)} ${f2(H / 2 - 13 * U)}v${f2(26 * U)}" fill="none" stroke="#fff" stroke-width="${f2(2.4 * U)}" opacity="${f2(o.a * 0.72)}"/>` + (on ? `<circle cx="${f2(m + 12 * U)}" cy="${f2(m + 4.6 * s)}" r="${f2(8.5 * U)}" fill="#ff3b30" opacity="${op}"/>` : '') + tx(osdPath('REC', m + 30 * U, m + s, s), '#ffffff') + tx(right(`${hh}:${mm}:${ss}:${two(f % fps)}`, m + s), '#ffffff') + tx(osdPath(o.txt ?? 'CAM 2', m, H - m - 8 * s, s), '#ffffff') + `<path d="M${f2(W - m - 40 * U)} ${f2(H - m - 7 * s)}h${f2(34 * U)}v${f2(5.6 * s)}h${f2(-34 * U)}zm${f2(34 * U)} ${f2(1.7 * s)}h${f2(5 * U)}v${f2(2.2 * s)}h${f2(-5 * U)}" fill="none" stroke="#fff" stroke-width="${f2(2.2 * U)}" opacity="${op}"/><path d="M${f2(W - m - 36 * U)} ${f2(H - m - 6 * s)}h${f2(17 * U)}v${f2(3.6 * s)}h${f2(-17 * U)}z" fill="#fff" opacity="${op}"/>`;
}
