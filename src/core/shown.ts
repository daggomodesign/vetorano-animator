// O que se vê e o que se edita. Uma forma com dobra, ou numa união elástica, aparece deformada no palco, mas os nós
// guardados são os do desenho em repouso. Aqui passa-se de um lado para o outro, para a ferramenta Nós trabalhar
// diretamente sobre a pose: nada é esticado ao trocar de ferramenta e o nó arrastado fica debaixo do dedo.
import type { Mat, PathData, R } from './types';
import { bentOf } from './joints';
import { warpPath, type Span, type Warp } from '../engine/flex';
import { I, ap, apv, mul } from '../engine/geom';

export interface Shown {
  /** contorno como está no palco, no espaço do desenho */ pd: PathData;
  /** troço do caminho original de cada pedaço; null se nada estiver deformado */ spans: Span[] | null;
  /** para cada nó original, a transformação que o leva (com as alças) ao sítio onde se vê */ mats: Mat[] | null;
}
const cache = new WeakMap<R, Shown>();
const restOf = (r: R): PathData => r.p.shape ?? r.o.d.path;

function slope(w: Warp, x: number, y: number): Mat {
  const e = 0.05, o = w.at(x, y), a = w.at(x + e, y), b = w.at(x - e, y), c = w.at(x, y + e), d = w.at(x, y - e), k = 1 / (2 * e), m0 = (a[0] - b[0]) * k, m1 = (a[1] - b[1]) * k, m2 = (c[0] - d[0]) * k, m3 = (c[1] - d[1]) * k;
  return [m0, m1, m2, m3, o[0] - m0 * x - m2 * y, o[1] - m1 * x - m3 * y];
}
function solve(r: R, rest: PathData): Shown {
  let pd = rest, spans: Span[] | null = null, mats: Mat[] | null = null;
  if (r.skin?.some((j) => j.m.some((v, i) => Math.abs(v - I[i]) > 1e-6))) { const b = bentOf(rest === restOf(r) ? r : { ...r, p: { ...r.p, shape: rest } }); if (b) { pd = b.paths[0]; spans = b.spans; mats = b.nodes; } }
  for (const w of r.warps ?? []) {
    const q = warpPath(pd, w, spans ?? undefined), was: Mat[] | null = mats; pd = q.pd; spans = q.spans;
    mats = rest.n.map((n, i) => { const m = was?.[i] ?? I, [x, y] = ap(m, n.x, n.y); return mul(slope(w, x, y), m); });
  }
  return { pd, spans, mats };
}
/** Contorno visível de um caminho. Avaliado uma vez por quadro; só o caminho pedido paga o cálculo. */
export function shownOf(r: R): Shown | null {
  if (r.o.type !== 'path' || !restOf(r).n.length) return null; let s = cache.get(r); if (!s) cache.set(r, (s = solve(r, restOf(r)))); return s;
}
/** Ponto do desenho em repouso, perto do nó `i`, no sítio do palco onde se vê. */
export function seenAt(r: R, i: number, x: number, y: number): [number, number] { const m = shownOf(r)?.mats?.[i], p = m ? ap(m, x, y) : [x, y]; return ap(r.m, p[0], p[1]); }

/** Inverso amortecido: no vinco de uma dobra fechada a deformação achata-se e o inverso exato disparava. */
function back(m: Mat, x: number, y: number): [number, number] {
  const a = m[0] * m[0] + m[1] * m[1] + 0.01, b = m[0] * m[2] + m[1] * m[3], c = m[2] * m[2] + m[3] * m[3] + 0.01, u = m[0] * x + m[1] * y, v = m[2] * x + m[3] * y, d = a * c - b * b;
  return [(c * u - b * v) / d, (a * v - b * u) / d];
}
/** Desloca nós como se veem no palco (dx, dy no espaço do desenho) e devolve o caminho em repouso que dá esse resultado. */
export function dragNodes(r: R, from: PathData, picks: number[], dx: number, dy: number): PathData {
  const out: PathData = { closed: from.closed, n: from.n.map((q) => ({ ...q })) }, first = solve(r, from).mats;
  if (!first) { for (const i of picks) { out.n[i].x += dx; out.n[i].y += dy; } return out; }
  // As uniões elásticas têm inverso exato: tira-se primeiro o que elas fizeram. Sobra a dobra da própria forma, que se resolve
  // por aproximações, porque mexer num nó também muda, um pouco, o sítio por onde a forma dobra.
  const exact = !r.warps?.some((w) => w.fade), under = exact ? { ...r, warps: undefined } : r, goal = picks.map((i) => {
    const n = from.n[i], p = ap(first[i], n.x, n.y); let to: [number, number] = [p[0] + dx, p[1] + dy]; if (exact) for (const w of [...(r.warps ?? [])].reverse()) to = w.back(to[0], to[1]); return { i, to, best: Infinity, x: n.x, y: n.y };
  });
  for (let step = 0; step < 7; step++) {
    const mats = solve(under, out).mats; let off = 0;
    for (const g of goal) {
      const n = out.n[g.i], m = mats?.[g.i] ?? I, p = ap(m, n.x, n.y), ex = g.to[0] - p[0], ey = g.to[1] - p[1], e = Math.hypot(ex, ey); if (e < g.best) { g.best = e; g.x = n.x; g.y = n.y; } off = Math.max(off, e);
      const d = mats ? back(m, ex, ey) : [ex, ey]; n.x += d[0]; n.y += d[1];
    }
    if (off < 0.03) break;
  }
  const reach = Math.hypot(dx, dy) * 0.3 + 0.5;
  for (const g of goal) {
    const n = out.n[g.i]; n.x = g.x; n.y = g.y; if (g.best <= reach) continue;
    // Nó dentro do vinco de uma dobra muito fechada: não há resposta única. Anda no sentido do dedo, com o giro da parte.
    const m = first[g.i], a = -Math.atan2(m[1] - m[2], m[0] + m[3]), c = Math.cos(a), q = Math.sin(a); n.x = from.n[g.i].x + dx * c - dy * q; n.y = from.n[g.i].y + dx * q + dy * c;
  }
  return out;
}
/** Deslocamento de uma alça, do que se vê para o que se guarda. */
export function restVector(r: R, from: PathData, i: number, dx: number, dy: number): [number, number] { const m = solve(r, from).mats?.[i]; return m ? back(m, dx, dy) : [dx, dy]; }
/** Alça de um nó como se vê (vetor, no espaço do desenho). */
export const seenVector = (r: R, i: number, x: number, y: number): [number, number] => { const m = shownOf(r)?.mats?.[i]; return m ? apv(m, x, y) : [x, y]; };
/** Pedaços visíveis de um segmento do caminho original, e o ponto `t` dele. */
export function seenSegment(r: R, seg: number, t: number): { d: PathData; at: [number, number] } | null {
  const s = shownOf(r); if (!s) return null; const pd = s.pd, N = pd.n.length, S = pd.closed ? N : N - 1, g = seg + t, n: PathData['n'] = []; let at: [number, number] = [0, 0];
  for (let i = 0; i < S; i++) {
    const [a, b] = s.spans?.[i] ?? [i, i + 1]; if (a < seg - 1e-9 || b > seg + 1 + 1e-9) continue; const p = pd.n[i], q = pd.n[(i + 1) % N]; if (!n.length) n.push(p); n.push(q);
    if (g >= a - 1e-9 && g <= b + 1e-9) { const u = b > a ? (g - a) / (b - a) : 0, v = 1 - u, k = [v * v * v, 3 * v * v * u, 3 * v * u * u, u * u * u], line = !p.ox && !p.oy && !q.ix && !q.iy; at = line ? [p.x + (q.x - p.x) * u, p.y + (q.y - p.y) * u] : [k[0] * p.x + k[1] * (p.x + p.ox) + k[2] * (q.x + q.ix) + k[3] * q.x, k[0] * p.y + k[1] * (p.y + p.oy) + k[2] * (q.y + q.iy) + k[3] * q.y]; }
  }
  return n.length ? { d: { n, closed: false }, at } : null;
}
