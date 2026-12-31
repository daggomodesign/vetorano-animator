// Creator Lab — RC17: mãos redesenhadas e vinte peças novas no estilo UPA (formas simples, silhueta forte, assimetria, cor chapada).
// As peças novas reaproveitam o corpo das que já existem («alias») e só acrescentam o que lhes dá silhueta: menos caminhos por personagem.
import type { PathData, PNode } from '../core/types';
import { shade } from '../rig/characters';
import type { Recipe, Side } from './model';
import { adjOf, era } from './model';
import { palmPoint } from './art19';
import { fingersOf, pointFolds, RELAXED } from './art20';
import { line, oval, spl, tone, warp, wave, type Ctx, type HairDef, type Q, type Sh } from './v14/art';

const r2 = (v: number) => Math.round(v * 100) / 100 + 0, K = 0.5523;
const N = (x: number, y: number, ix = 0, iy = 0, ox = 0, oy = 0): PNode => ({ x: r2(x), y: r2(y), ix: r2(ix), iy: r2(iy), ox: r2(ox), oy: r2(oy), t: ix || iy || ox || oy ? 's' : 'c' });

// ───────────── mãos ─────────────
/** Um dedo é um retângulo de ponta redonda: lados paralelos, nunca afunila para dentro da palma. */
interface Finger { x: number; y: number; a: number; l: number; w: number }
const finger = ({ x, y, a, l, w }: Finger): PNode[] => { const t = (a * Math.PI) / 180, dx = Math.sin(t), dy = Math.cos(t), nx = -dy, ny = dx, h = Math.max(0.1, l - w), X = (d: number, s: number): [number, number] => [x + dx * d + nx * s, y + dy * d + ny * s], [ax, ay] = X(h, w), [bx, by] = X(l, 0), [cx, cy] = X(h, -w); return [N(ax, ay, 0, 0, dx * w * K, dy * w * K), N(bx, by, nx * w * K, ny * w * K, -nx * w * K, -ny * w * K), N(cx, cy, dx * w * K, dy * w * K, 0, 0)]; };
/** Contorno único: pulso, dedos de fora para dentro com um vale entre cada dois, e o polegar. Nenhuma linha se cruza. */
function palm(fs: Finger[], thumb: Finger | null, W = 4, side = 6.4): PathData {
  const n: PNode[] = [N(-W, -3)], corner = (f: Finger, s: number): [number, number] => { const t = (f.a * Math.PI) / 180; return [f.x - Math.cos(t) * f.w * s, f.y + Math.sin(t) * f.w * s]; };
  fs.forEach((f, i) => { const [ax, ay] = corner(f, 1); if (!i) n.push(N(Math.min(-side, ax), ay - 2.4, 0.2, -3.2, -0.1, 1.6)); n.push(...finger(f)); const g = fs[i + 1]; if (g) { const [bx, by] = corner(f, -1), [cx, cy] = corner(g, 1); n.push(N((bx + cx) / 2, (by + cy) / 2)); } });
  const last = corner(fs[fs.length - 1], -1);
  if (thumb) { const [ax, ay] = corner(thumb, 1), [bx, by] = corner(thumb, -1); n.push(N((last[0] + ax) / 2, Math.min(last[1], ay + 1.2)), ...finger(thumb), N(bx, by - 0.6)); } else n.push(N(Math.max(side - 0.6, last[0]), last[1] - 2.4, 0.1, 1.6, -0.2, -3.2));
  return { closed: true, n: [...n, N(W, -3)] };
}
export const HANDS = ['Relaxada', 'Aberta', 'Punho', 'A apontar', 'Vitória', 'Polegar', 'A agarrar'];
export function handArt(c: Ctx, s: Side, classic = false): Sh[] {
  const { r, m } = c, a = adjOf(r, c.v, 'hands', s), t = r.parts.hands, glove = t === 'luvas', col = tone(c, s, a.c ?? (glove ? '#fbfaf6' : r.colors.skin)), k = classic ? Math.max(0.7, m.ar[s][2] / 4.6) : 0.72 + 0.38 * (m.ar[s][2] / 3.9), five = t === 'cinco', mit = t === 'simples';
  const inn = c.b === 'back' ? (s === 'R' ? -1 : 1) : c.b === 'front' ? (s === 'R' ? 1 : -1) : 1, A = { w: a.w * inn * k, h: a.h * k, x: 0, y: 0, r: a.r * inn }, W = (d: PathData) => warp(d, A);
  const H = (kk: string, n: string, d: PathData, sub: PathData[] = []): Sh => ({ k: kk, n, f: col, w: 0.8, d: W(d), ...(sub.length ? { sub: sub.map(W) } : {}) });
  const F = (x: number, y: number, a2: number, l: number, w: number): Finger => ({ x, y, a: a2, l, w });
  // relaxada: dedos juntos, só a ponta de cada um recortada na silhueta
  const relaxed = palm(!era.rc20 ? RELAXED[fingersOf(t)].map((f) => F(...f)) : mit ? [F(-0.8, 8, -3, 9.4, 5)] : five ? [F(-4, 8.6, -8, 6.8, 1.75), F(-0.6, 9, -3, 8.6, 1.75), F(2.7, 8.4, 3, 7.2, 1.75)] : [F(-3.2, 8.6, -7, 7.4, 2.5), F(1.6, 8.8, 1, 8.2, 2.5)], F(4.4, 3.6, 22, 7.8, 2.1), 3.8, 5.6);
  const open = palm(mit ? [F(-1.2, 8, -8, 10.6, 5.2)] : five ? [F(-5.2, 6.4, -44, 9.6, 2.05), F(-2, 8.6, -16, 11.4, 2.1), F(2, 8.8, 11, 11.4, 2.1), F(5, 7, 38, 9.8, 2.05)] : [F(-4.6, 6.8, -36, 10.2, 2.5), F(-0.2, 9, -3, 11.6, 2.6), F(4.4, 7.4, 29, 10.4, 2.5)], F(4.6, 1.8, 84, 9.6, 2.3), 3.8, 6);
  const fist: PathData = { closed: true, n: [N(-3.8, -3), N(-6.8, 4.6, 0.4, -4.4, -0.3, 3.4), N(-3.2, 11.6, -2.6, 0.2, 1.6, -0.1), N(0.8, 11.9, -1.4, -0.1, 1.4, 0.1), N(4.6, 11.2, -1.4, 0.4, 2.2, -0.6), N(6.8, 5.2, 0, 3, 0, -4), N(3.8, -3)] }, knuckle = [line([[-1.2, 5], [3, 6.2], [6.4, 5.4]])];
  // dedos dobrados com 3,0 de meia largura: com 3,4 o contorno cruzava o do indicador; as duas linhas dizem que são três dedos fechados
  const point = palm([F(-2.6, 8, 0, 4.4, era.rc17 ? 3.4 : 3), F(3, 7.6, 2, 15.4, 2.3)], F(4.8, 2.8, 44, 6.6, 2.1), 3.8, 6), folds = era.rc17 ? [] : !era.rc20 ? pointFolds(t) : [line([[-3.9, 7.6], [-3.6, 9.8]]), line([[-1.7, 7.8], [-1.5, 10.2]])];
  const vic = palm([F(-3, 6.8, -24, 14, 2.3), F(2.4, 7, 17, 14.4, 2.3)], F(4.8, 2.6, 30, 6.2, 2.1), 3.8, 5.4);
  const thumbUp: PathData = palm([F(-1, 7, 0, 5.6, 5.4)], F(4, 2.4, 112, 11, 2.5), 3.8, 6.2);
  const grab: PathData = { closed: true, n: [N(-3.8, -3), N(-6.4, 4.6, 0.3, -3.8, -0.4, 4.6), N(-1.2, 13.2, -3.6, 0, 3, 0), N(5.4, 11, -1.6, 1.8, 1.2, -1.4), N(3.8, 8.6, 1.6, 0.6, -1.6, -0.6), N(1, 7.4), N(4.6, 5.4, -1.6, 0.8, 1.2, -0.6), N(7.4, 3.6, -0.4, 1.4, 0.4, -1.6), N(4, -3)] };
  const out = [H('relax', 'Mão relaxada', relaxed), H('open', 'Mão aberta', open), H('fist', 'Punho fechado', fist, knuckle), H('point', 'Mão a apontar', point, folds), H('vic', 'Sinal de vitória', vic), H('thumb', 'Polegar para cima', thumbUp, [line([[-2, 5.4], [3.4, 5.8]])]), H('grab', 'Mão a agarrar', grab)];
  if (!era.rc18 && c.b === 'front') out.push(...palmPoint(c, s, out[3], W));
  if (glove) out.push({ k: 'glovecuff', n: 'Punho da luva', f: col, w: 0.8, d: warp(spl([[-6.6, -5, 1], [6.6, -5, 1], [5.8, 1.4, 1], [0, 2.2], [-5.8, 1.4, 1]]), { w: a.w * k, h: a.h * k, x: 0, y: 0, r: 0 }) });
  return out;
}

// ───────────── peças que assentam noutras ─────────────
const TOP: Record<string, string> = { sobretudo: 'casaco', acolchoado: 'colete', trapezio: 'vestido', inteirico: 'camisa', avental: 'camisa', bata: 'casaco' };
/** Roupas de cima com abas compridas que acompanham as pernas. */
export const LONG_COAT = new Set(['sobretudo', 'bata']);
const BASE: Record<string, Record<string, string>> = { top: TOP, bottom: { plissada: 'saia' }, shoes: { canoalto: 'sapatilhas' }, neck: { gravatao: 'nenhum', lavaliere: 'nenhum' } };
export type Aliased = Recipe & { p0?: Recipe['parts'] };
/** Receita com as peças novas trocadas pela base de onde partem; `p0` guarda as escolhidas. */
export function alias(r: Recipe): Aliased {
  const p: any = { ...r.parts }; let any = false; for (const s in BASE) { const q = BASE[s][p[s]]; if (q) { p[s] = q; any = true; } } if (r.parts.top === 'inteirico') p.bottom = 'calcas';
  return any ? { ...r, parts: p, p0: r.parts, colors: r.parts.top === 'inteirico' ? { ...r.colors, bottom: r.colors.top } : r.colors } : r;
}
export const p0 = (r: Aliased) => r.p0 ?? r.parts;
export const HATS_CLOSED = new Set(['bone', 'gorro', 'cartola', 'fedora', 'boina', 'pompom', 'capulana', 'toque']);
/** Debaixo de um chapéu fechado o cabelo achata-se: não fura a copa nem sai por cima da aba. */
export const underHat = (q: Q[]): Q[] => q.map(([x, y, z]): Q => (y < 0.16 ? [Math.max(-0.96, Math.min(0.96, x)), 0.16 + (y - 0.16) * 0.12, z] : [y < 0.4 ? Math.max(-1.12, Math.min(1.12, x)) : x, y, z]));

type H4 = Record<'front' | 'q' | 'side' | 'back', { F?: Q[]; B?: Q[]; pv?: [number, number]; lines?: Q[][] }>;
const cap = (H: any): H4 => H;
/** Penteados. Partem da testa e da nuca dos existentes; o volume é que muda. */
export function hair17(base: Record<string, HairDef>): Record<string, HairDef> {
  const C = base.coque as any, T = base.trancas as any, D = Math.PI / 180, twin = (a: number, b: number, y1: number, y2: number): Q[] => [...wave(6, a, 0.07, -0.98, y1, 62 * D, 322 * D, 0.56), [-0.3, -0.06, 1], [0.3, -0.06, 1], ...wave(6, b, 0.07, 0.98, y2, 218 * D, 478 * D, 0.56), [0, 0.3, 1]], puff = (x: number, y: number, rx: number, ry = rx) => wave(6, rx, 0.07, x, y, 0, Math.PI * 2 * (1 - 1 / 12), 0.56 * ry / rx);
  const strand = (x: number, y0: number, w: number, y1: number, lean = 0): Q[] => [[x - w, y0, 1], [x - w * 1.25 + lean * 0.5, (y0 + y1) / 2], [x - w + lean, y1, 1], [x + lean, y1 + 0.09], [x + w + lean, y1, 1], [x + w * 1.25 + lean * 0.5, (y0 + y1) / 2], [x + w, y0, 1]];
  // tranças compridas: um pente de madeixas numa só forma
  const comb = (x0: number, x1: number, n: number, y0: number, y1: number): Q[] => { const o: Q[] = [[x0, y0, 1]], w = (x1 - x0) / n; for (let i = 0; i < n; i++) { const a = x0 + i * w, y = y1 + (i % 2 ? -0.14 : 0) + (i === 0 ? 0.12 : 0); o.push([a - 0.02, y - 0.1, 1], [a + w / 2, y + 0.06], [a + w - 0.05, y - 0.1, 1]); if (i < n - 1) o.push([a + w - 0.02, y1 - 0.52, 1]); } o.push([x1, y0, 1]); return o; };
  return {
    puxos: cap({ front: { F: C.front.F, B: twin(0.62, 0.54, -0.2, -0.26), pv: [0, 0] }, q: { F: C.q.F, B: puff(-0.86, -0.24, 0.62), pv: [-0.5, 0] }, side: { F: C.side.F, B: puff(-0.82, -0.22, 0.66), pv: [-0.6, 0] }, back: { F: C.back.F, B: twin(0.54, 0.62, -0.26, -0.2), pv: [0, 0.1], lines: [[[0, 0.02], [0.05, 0.84]]] } }) as any,
    nago: cap({ front: { F: T.front.F, B: [...comb(-1.18, -0.56, 3, 0.3, 1.9), [0, 0.7], ...comb(0.56, 1.18, 3, 0.3, 1.72)], pv: [0, 0.3], lines: [[[-0.5, -0.1], [-0.62, 0.24]], [[0, -0.14], [0, 0.0]], [[0.5, -0.1], [0.62, 0.24]]] }, q: { F: T.q.F, B: comb(-1.2, -0.3, 4, 0.2, 1.86), pv: [-0.7, 0.3], lines: [[[-0.3, -0.12], [-0.62, 0.3]], [[0.2, -0.13], [-0.1, 0.24]]] }, side: { F: T.side.F, B: comb(-1.16, -0.24, 4, 0.2, 1.86), pv: [-0.7, 0.3], lines: [[[-0.2, -0.13], [-0.6, 0.36]], [[0.24, -0.14], [-0.14, 0.28]]] }, back: { F: T.back.F, B: comb(-1.06, 1.06, 7, 0.3, 1.86), pv: [0, 0.3] } }) as any,
    coqueAlto: cap({ front: { F: C.front.F, B: [[-0.2, -0.04, 1], [-0.3, -0.24], [-0.56, -0.5], [-0.36, -0.7], [0.16, -0.76], [0.6, -0.72], [0.52, -0.38], [0.26, -0.22], [0.24, -0.04, 1]], pv: [0, -0.1] }, q: { F: C.q.F, B: [[-0.36, -0.04, 1], [-0.46, -0.24], [-0.76, -0.48], [-0.6, -0.68], [-0.1, -0.76], [0.34, -0.74], [0.3, -0.4], [0.06, -0.22], [0.04, -0.06, 1]], pv: [-0.2, -0.1] }, side: { F: C.side.F, B: [[-0.56, -0.02, 1], [-0.64, -0.24], [-0.96, -0.44], [-0.86, -0.66], [-0.36, -0.76], [0.1, -0.76], [0.08, -0.4], [-0.16, -0.22], [-0.16, -0.08, 1]], pv: [-0.36, -0.1] }, back: { F: C.back.F, B: [[-0.24, 0.02, 1], [-0.28, -0.22], [-0.54, -0.4], [-0.58, -0.74], [-0.14, -0.76], [0.38, -0.68], [0.54, -0.5], [0.3, -0.22], [0.2, 0.02, 1]], pv: [0, -0.1] } }) as any,
    lateral: cap({ front: { F: T.front.F, B: strand(0.98, 0.42, 0.2, 1.74, 0.12), pv: [0.98, 0.42] }, q: { F: T.q.F, B: strand(-0.78, 0.5, 0.21, 1.86, -0.12), pv: [-0.78, 0.5] }, side: { F: T.side.F, B: strand(-0.7, 0.5, 0.21, 1.86, -0.14), pv: [-0.7, 0.5] }, back: { F: T.back.F, B: strand(-0.9, 0.46, 0.2, 1.76, -0.1), pv: [-0.9, 0.46] } }) as any,
  };
}
export function hat17(c: Ctx, W: (p: Q[]) => PathData, L: (p: Q[]) => PathData): Sh[] | null {
  const t = c.r.parts.hat, S = c.b === 'side', q = c.b === 'q', B = c.b === 'back', col = c.r.colors.hat, acc = c.r.colors.accent, dk = shade(col, 0.78), m = B ? -1 : 1, X = (p: Q[]): Q[] => p.map(([x, y, z]) => [x * m, y, z]);
  if (t === 'toque') return [ // chapéu alto e fofo de cozinheiro
    { k: 'puff', n: 'Copa fofa', f: col, d: W(S ? [[-0.92, -0.08, 1], [-1.34, -0.42], [-1.04, -0.92], [-0.52, -0.86], [-0.2, -1.14], [0.3, -0.92], [0.78, -0.96], [1.08, -0.52], [0.82, -0.1, 1]] : X([[-0.92, -0.08, 1], [-1.3, -0.46], [-0.98, -0.92], [-0.46, -0.86], [0, -1.16], [0.48, -0.88], [1.0, -0.94], [1.3, -0.46], [0.92, -0.08, 1]])), sub: [L(S ? [[-0.56, -0.56], [-0.5, -0.2]] : X([[-0.5, -0.58], [-0.44, -0.2]])), L(S ? [[0.3, -0.62], [0.26, -0.2]] : X([[0.46, -0.6], [0.4, -0.2]]))] },
    { k: 'band', n: 'Banda do chapéu', f: dk === col ? col : shade(col, 0.93), d: W(S ? [[-0.98, -0.16, 1], [0, -0.22], [0.86, -0.16, 1], [0.9, 0.14, 1], [0, 0.08], [-1.0, 0.16, 1]] : X([[-0.98, -0.14, 1], [0, -0.24], [0.98, -0.14, 1], [0.98, 0.14, 1], [0, 0.04], [-0.98, 0.14, 1]])) }];
  if (t === 'fedora') return [
    { k: 'crown', n: 'Copa', f: col, d: W(S ? [[-0.86, 0.1, 1], [-0.88, -0.4], [-0.56, -0.62], [0.1, -0.52], [0.7, -0.44, 1], [0.8, 0.06, 1], [0, 0.12]] : X([[-0.8, 0.08, 1], [-0.84, -0.42], [-0.44, -0.62], [0, -0.48], [0.4, -0.66], [0.82, -0.4], [0.8, 0.08, 1], [0, 0.12]])) },
    { k: 'band', n: 'Fita', f: acc, d: W(S ? [[-0.88, -0.14, 1], [0, -0.1], [0.78, -0.16, 1], [0.8, 0.06, 1], [0, 0.12], [-0.86, 0.1, 1]] : X([[-0.84, -0.14, 1], [0, -0.1], [0.84, -0.14, 1], [0.8, 0.08, 1], [0, 0.12], [-0.8, 0.08, 1]])) },
    { k: 'brim', n: 'Aba', f: dk, d: W(S ? [[-1.5, -0.12, 1], [-0.7, 0.06], [0.6, 0.06], [1.62, 0.2, 1], [1.0, 0.26], [0, 0.22], [-0.9, 0.22]] : q ? [[-1.42, -0.1, 1], [-0.6, 0.06], [0.7, 0.05], [1.6, 0.16, 1], [1.0, 0.28], [0, 0.24], [-0.9, 0.2]] : X([[-1.5, -0.1, 1], [-0.7, 0.05], [0.7, 0.05], [1.42, 0.12, 1], [0.8, 0.26], [0, 0.24], [-0.86, 0.2]])) }];
  if (t === 'boina') return [
    { k: 'cap', n: 'Boina', f: col, d: W(S ? [[-1.04, 0.16, 1], [-1.34, -0.12], [-1.0, -0.4], [-0.1, -0.44], [0.74, -0.24], [0.96, 0.14, 1], [0, 0.08]] : X([[-1.06, 0.18, 1], [-1.42, -0.06], [-1.18, -0.36], [-0.2, -0.46], [0.74, -0.34], [1.06, 0.06, 1], [0, 0.04]])) },
    { k: 'band', n: 'Debrum', f: dk, d: W(S ? [[-1.06, 0.12, 1], [0, 0.04], [0.96, 0.1, 1], [0.96, 0.22, 1], [0, 0.16], [-1.06, 0.26, 1]] : X([[-1.08, 0.14, 1], [0, 0.02], [1.07, 0.02, 1], [1.08, 0.14, 1], [0, 0.14], [-1.08, 0.28, 1]])) },
    { k: 'stem', n: 'Pontinha', f: 'none', s: col, w: 1.8, d: L(S ? [[-0.2, -0.44], [-0.12, -0.58]] : X([[-0.24, -0.46], [-0.14, -0.6]])) }];
  if (t === 'pompom') return [
    { k: 'pom', n: 'Pompom', f: acc, d: W(wave(6, 0.36, 0.05, S ? -0.36 : 0.16 * m, -0.76, 0, Math.PI * 2 * (1 - 1 / 12), 0.62)) },
    { k: 'cap', n: 'Gorro', f: col, d: W(S ? [[-1.14, 0.2, 1], [-1.06, -0.22], [-0.56, -0.62], [-0.16, -0.62], [0.7, -0.24], [0.98, 0.18, 1], [0, 0.1]] : X([[-1.1, 0.18, 1], [-0.94, -0.28], [-0.1, -0.64], [0.36, -0.62], [0.96, -0.24], [1.1, 0.18, 1], [0, 0.1]])) },
    { k: 'band', n: 'Dobra', f: dk, d: W([[S ? -1.2 : -1.18, 0.06, 1], [0, -0.04], [S ? 1.04 : 1.18, 0.06, 1], [S ? 1.02 : 1.15, 0.32, 1], [0, 0.22], [-1.15, 0.34, 1]]) }];
  if (t === 'capulana') return [
    { k: 'tail', n: 'Pontas do nó', f: dk, d: W(S ? [[-0.7, -0.24, 1], [-1.42, -0.62, 1], [-1.2, -0.12, 1], [-1.52, 0.12, 1], [-0.82, 0.06, 1]] : X([[0.3, -0.36, 1], [0.24, -0.92, 1], [0.6, -0.72, 1], [1.02, -0.86, 1], [0.66, -0.3, 1]])) },
    { k: 'wrap', n: 'Capulana', f: col, d: W(S ? [[-0.72, 0.62, 1], [-1.16, 0.44], [-1.2, 0.0], [-0.84, -0.36], [-0.1, -0.44], [0.62, -0.28], [0.94, 0.16, 1], [0.3, 0.16], [-0.2, 0.42]] : B ? [[-1.1, 0.4], [-1.12, 0.02], [-0.76, -0.34], [0, -0.44], [0.76, -0.34], [1.12, 0.02], [1.1, 0.4], [0.5, 0.74], [0, 0.82, 1], [-0.5, 0.74]] : [[-1.1, 0.42, 1], [-1.14, 0.0], [-0.76, -0.34], [0.06, -0.44], [0.78, -0.32], [1.12, 0.0], [1.08, 0.38, 1], [0.7, 0.14], [0, 0.08], [-0.7, 0.18]]), sub: [L(S ? [[0.5, -0.26], [-0.2, 0.06], [-0.94, 0.2]] : [[-0.94, -0.1], [0, -0.14], [0.94, 0.02]])] },
    { k: 'dots', n: 'Padrão', f: acc, s: '', d: W(S ? [[-0.3, -0.3, 1], [-0.1, -0.2, 1], [-0.3, -0.1, 1], [-0.5, -0.2, 1]] : [[-0.4, -0.36, 1], [-0.2, -0.26, 1], [-0.4, -0.16, 1], [-0.6, -0.26, 1]]), sub: S ? [W([[-0.8, 0.14, 1], [-0.62, 0.24, 1], [-0.8, 0.34, 1], [-0.98, 0.24, 1]])] : [W([[0.14, -0.38, 1], [0.32, -0.29, 1], [0.14, -0.2, 1], [-0.04, -0.29, 1]]), W([[0.66, -0.28, 1], [0.84, -0.18, 1], [0.66, -0.08, 1], [0.48, -0.18, 1]])] },
    { k: 'knot', n: 'Nó', f: acc, d: W(S ? [[-0.62, -0.28], [-0.92, -0.28], [-0.96, 0.04], [-0.64, 0.06]] : X([[0.24, -0.44], [0.66, -0.46], [0.74, -0.22], [0.3, -0.18]])) }];
  return null;
}
/** Bigode geométrico (dois triângulos desiguais) e barba em bloco. */
export function beard17(c: Ctx, H: (p: Q[]) => Q[], W: (d: PathData) => PathData, cx: number, sx: number, jaw: Q[]): Sh[] | null {
  const t = c.r.parts.beard, S = c.b === 'side', q = c.b === 'q', f = c.r.colors.hair; if (t !== 'geometrico' && t !== 'bloco') return null; const kk = q ? 0.8 : 1;
  const mu = (n = 'Bigode'): Sh => ({ k: 'must', n, f, d: W(spl(H(S ? [[cx - 0.22, 0.83, 1], [cx + 0.14, 0.7, 1], [cx + 0.3, 0.72, 1], [cx + 0.24, 0.8, 1]] : [[cx - 0.46 * kk, 0.82, 1], [cx - 0.04, 0.7, 1], [cx + 0.06, 0.7, 1], [cx + 0.4 * kk, 0.79, 1], [cx + 0.04, 0.775, 1]]))) });
  if (t === 'geometrico') return [mu()];
  const x1 = jaw.reduce((a, [x]) => Math.max(a, x), 0);
  return [{ k: 'beard', n: 'Barba em bloco', f, d: W(spl(H(S ? [[-0.2, 0.56, 1], [0.02, 0.72, 1], [cx - 0.12, 0.87, 1], [sx - 0.12, 0.87, 1], [sx + 0.04, 0.95, 1], [sx - 0.02, 1.26, 1], [-0.02, 1.18, 1]] : q ? [[-0.62, 0.56, 1], [-0.4, 0.72, 1], [0, 0.88, 1], [0.6, 0.88, 1], [0.82, 0.62, 1], [0.84, 1.18, 1], [0.1, 1.27, 1], [-0.52, 1.16, 1]] : [[-x1 * 1.02, 0.56, 1], [-0.5, 0.74, 1], [-0.34, 0.89, 1], [0.34, 0.89, 1], [0.5, 0.74, 1], [x1 * 1.02, 0.56, 1], [x1 * 0.86, 1.22, 1], [-x1 * 0.74, 1.28, 1]]))) }, mu()];
}
/** Camadas próprias das roupas novas, por cima do corpo da peça de base. */
export function top17(c: Ctx, box: { hem: number; WA: number; HB: number; D: number; T: number; SW: number; cx: number; bl: number }): Sh[] {
  const t = p0(c.r as Aliased).top, { hem, WA, HB, D, T, SW, cx, bl } = box, S = c.b === 'side', bk = c.b === 'back', C = c.r.colors, dk = shade(C.top, 0.78);
  if (t === 'acolchoado') { const y = [-T * 0.68, -T * 0.42, -T * 0.16], w = (i: number) => [SW * 0.8, WA * 0.9, HB * 0.86][i], l = (i: number) => line(S ? [[-D * 0.8, y[i]], [0, y[i] + 2.6], [D * 0.86 + bl * 0.6, y[i] - 0.6]] : [[-w(i), y[i]], [0, y[i] + 2.8], [w(i), y[i] - 0.6]]); return [{ k: 'quilt', n: 'Acolchoado', f: 'none', s: dk, w: 0.9, d: l(0), sub: [l(1), l(2)] }]; }
  if (t === 'inteirico') { const y = -T * 0.24, w = S ? D * 0.9 : (WA + HB) / 2; return [{ k: 'belt', n: 'Cinto', f: C.accent, d: spl([[-w * 1.02, y - 3, 1], [w * 1.0 + bl * 0.8, y - 3, 1], [w * 1.04 + bl * 0.8, y + 3.4, 1], [-w * 1.04, y + 3.4, 1]]) }, ...(bk || S ? [] : [{ k: 'patch', n: 'Bolso', f: dk, s: '', d: spl([[cx + 4, -T * 0.72, 1], [cx + 12, -T * 0.74, 1], [cx + 12, -T * 0.54, 1], [cx + 4, -T * 0.52, 1]]) } as Sh])]; }
  if (t === 'trapezio') return [{ k: 'yoke', n: 'Gola redonda', f: C.accent, d: spl(S ? [[-6, -T - 2, 1], [6, -T - 2, 1], [D * 0.62, -T + 6, 1], [0, -T + 10], [-D * 0.7, -T + 6, 1]] : [[-7.4, -T - 2, 1], [7.4, -T - 2, 1], [cx * 0.4 + 12, -T + 6, 1], [cx * 0.4, -T + 12], [cx * 0.4 - 12, -T + 6, 1]]) }];
  if (t === 'avental') { // peitilho, alças, cós com laço e um bolso; a cor vem do «Destaque»
    const f = C.accent, d = shade(f, 0.78), top = -T * 0.68, waist = -T * 0.2, low = 25;
    if (bk) return [{ k: 'straps', n: 'Alças do avental', f: 'none', s: f, w: 2.2, d: line([[-SW * 0.56, -T + 2], [0, waist - 2], [SW * 0.56, -T + 2]]), sub: [line([[-WA * 1.02, waist], [WA * 1.02, waist]])] }, { k: 'tie', n: 'Laço do avental', f, d: spl([[0, waist, 1], [-9, waist - 5], [-10, waist + 2], [-2, waist + 2, 1], [-6, waist + 14, 1], [-2, waist + 14, 1], [1, waist + 3, 1], [5, waist + 13, 1], [8, waist + 12, 1], [3, waist + 1, 1], [10, waist + 2], [9, waist - 5]]) }];
    const x = S ? D * 0.7 + bl * 0.5 : cx;
    return [{ k: 'apron', n: 'Avental', f, d: spl(S ? [[D * 0.42, top, 1], [D * 0.98 + bl * 0.3, top + 2, 1], [D * 0.9 + bl, waist, 1], [D * 1.12 + bl * 0.6, low, 1], [D * 0.3, low + 1, 1], [D * 0.3, waist, 1]] : [[cx - SW * 0.46, top, 1], [cx + SW * 0.46, top, 1], [cx + SW * 0.56, waist, 1], [cx + HB * 1.02, waist + 3, 1], [cx + HB * 0.94, low, 1], [cx, low + 3], [cx - HB * 0.94, low, 1], [cx - HB * 1.02, waist + 3, 1], [cx - SW * 0.56, waist, 1]]) },
      { k: 'straps', n: 'Alças do avental', f: 'none', s: f, w: 2.2, d: line(S ? [[D * 0.5, top], [2, -T - 1]] : [[cx - SW * 0.4, top], [cx - 7, -T]]), sub: [line(S ? [[D * 0.34, waist], [-D * 0.96, waist - 2]] : [[cx + SW * 0.4, top], [cx + 7, -T]])] },
      { k: 'pocket', n: 'Bolso do avental', f: d, d: spl([[x - (S ? 4 : 9), 2, 1], [x + (S ? 8 : 9), 2, 1], [x + (S ? 9 : 8), 13, 1], [x - (S ? 3 : 8), 13, 1]]) },
      { k: 'waist', n: 'Cós do avental', f: 'none', s: d, w: 1.2, d: line(S ? [[D * 0.3, waist + 2], [D * 0.9 + bl, waist + 2]] : [[cx - SW * 0.56, waist + 1], [cx, waist + 3], [cx + SW * 0.56, waist + 1]]) }]; }
  if (t === 'bata') { // bata de laboratório: bolso com canetas e botões; as abas são as do casaco comprido
    if (bk) return [{ k: 'seam', n: 'Costura', f: 'none', s: dk, w: 0.9, d: line([[0, -T + 10], [0, hem]]) }];
    const px = S ? D * 0.3 : cx + SW * 0.34, py = -T * 0.56, pen = C.accent;
    return [{ k: 'pens', n: 'Canetas', f: 'none', s: pen, w: 1.7, d: line([[px + 2, py - 7], [px + 2, py + 3]]), sub: [line([[px + 6, py - 5], [px + 6, py + 3]])] }, { k: 'patch', n: 'Bolso', f: C.top, d: spl([[px - 3, py, 1], [px + 10, py - 1, 1], [px + 9, py + 12, 1], [px - 2, py + 13, 1]]) }, ...(S ? [] : [{ k: 'btns', n: 'Botões', f: dk, s: '', d: oval(cx - 11, -T * 0.4, 1.8, 1.8), sub: [oval(cx - 11.4, -T * 0.18, 1.8, 1.8)] } as Sh])]; }
  void hem; return [];
}
export function neck17(c: Ctx, cx: number, nx: number, T: number, W: (d: PathData) => PathData): Sh[] {
  const t = p0(c.r as Aliased).neck, S = c.b === 'side', f = c.r.colors.accent; if (c.b === 'back') return []; const x = cx * 0.7 + nx * 0.3, bl = S ? c.m.belly * 0.6 : 0;
  if (t === 'gravatao') return [{ k: 'tie', n: 'Gravata larga', f, d: W(spl([[x - 3, -T + 8, 1], [x + 3, -T + 8, 1], [cx + 7.4 + bl, -T * 0.52, 1], [cx + bl, -T * 0.42, 1], [cx - 6.6 + bl, -T * 0.53, 1]])) }, { k: 'tknot', n: 'Nó da gravata', f: shade(f, 0.8), d: W(spl([[x - 4.6, -T + 2, 1], [x + 4.6, -T + 2, 1], [x + 3, -T + 8.6, 1], [x - 3, -T + 8.6, 1]])) }];
  if (t === 'lavaliere') return [{ k: 'tails', n: 'Pontas do laço', f: shade(f, 0.82), d: W(spl([[x - 1, -T + 4, 1], [x - 8, -T + 22, 1], [x - 2.4, -T + 20, 1], [x + 0.6, -T + 9, 1], [x + 5.6, -T + 25, 1], [x + 9.4, -T + 20, 1], [x + 2, -T + 4, 1]])) }, { k: 'bow', n: 'Laço grande', f, d: W(spl([[x, -T + 2.6, 1], [x + 7, -T - 3.4], [x + 13, -T + 0.4], [x + 10, -T + 9], [x, -T + 5.4, 1], [x - 8, -T + 10.6], [x - 14, -T + 4.6], [x - 9, -T - 2.6]])) }];
  return [];
}
/** Mala a tiracolo: a alça cruza o tronco e a mala fica na anca de trás, por baixo do braço. */
export function bag17(c: Ctx): Sh[] {
  if (c.r.parts.bag !== 'tiracolo') return []; const { m, r, b } = c, a = adjOf(r, c.v, 'bag'), S = b === 'side', q = b === 'q', T = m.T, f = r.colors.accent, x = S ? -m.dep * 0.3 : (b === 'back' ? -1 : 1) * (m.HB + 1) * (q ? -0.72 : 1), s = S ? 0 : -Math.sign(x), y = 2, W = (d: PathData) => warp(d, { ...a, x: a.x, y: a.y }, x, y);
  return [{ k: 'strap', n: 'Alça da mala', f: 'none', s: shade(f, 0.66), w: 1.7, d: line(S ? [[m.dep * 0.34, -T + 5], [m.dep * 0.2, -T * 0.5], [x + 3, y - 8]] : [[s * m.SW * 0.56, -T + 3], [0, -T * 0.45], [x, y - 8]]) },
    { k: 'box', n: 'Mala', f, d: W(spl([[x - 10, y - 9, 1], [x + 9.4, y - 10, 1], [x + 11.4, y + 9, 1], [x, y + 12], [x - 11, y + 10, 1]])) }, { k: 'flap', n: 'Aba da mala', f: shade(f, 0.82), d: W(spl([[x - 10.4, y - 9, 1], [x + 9.8, y - 10, 1], [x + 8, y - 1, 1], [x + 1, y + 3.4, 1], [x - 9.4, y, 1]])) }];
}
export const EXTRA17 = { glasses: new Set(['solredondos', 'gatinho']) };
export const PIECES17: Record<string, [string, string][]> = {
  hat: [['fedora', 'Fedora'], ['boina', 'Boina'], ['pompom', 'Gorro com pompom'], ['capulana', 'Capulana'], ['toque', 'Chapéu de cozinheiro']], glasses: [['solredondos', 'Redondos de sol'], ['gatinho', 'De gatinho']], beard: [['geometrico', 'Bigode geométrico'], ['bloco', 'Barba em bloco']],
  hair: [['puxos', 'Afro em dois puxos'], ['nago', 'Tranças nagô'], ['lateral', 'Trança lateral'], ['coqueAlto', 'Coque alto']], top: [['sobretudo', 'Casaco comprido'], ['acolchoado', 'Colete acolchoado'], ['trapezio', 'Vestido trapézio'], ['inteirico', 'Macacão inteiriço'], ['avental', 'Camisa com avental'], ['bata', 'Bata de laboratório']],
  bottom: [['plissada', 'Saia plissada']], shoes: [['salto', 'Saltos'], ['canoalto', 'Botas de cano alto']], neck: [['gravatao', 'Gravata larga'], ['lavaliere', 'Laço grande']],
};
