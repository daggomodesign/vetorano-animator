// Dobra de formas: o desenho continua a ser um só e curva-se em torno de articulações.
// Nada aqui altera a geometria guardada. Recebe os contornos em repouso e devolve os contornos dobrados.
//
// Cada articulação corta a forma por uma linha perpendicular ao membro. O corte divide o contorno em dois arcos:
// o de cima fica parado, o de baixo acompanha a parte de baixo, e o trecho junto do corte curva-se de um ao outro.
// A pertença é decidida pelo caminho do contorno, não por um semiplano: assim uma forma em «U», ou um corpo com
// dois braços, só dobra do lado certo do corte.
import type { Mat, PathData, PNode } from '../core/types';
import { clamp, rad } from '../core/util';
import { ap, apv, pointInPoly, segPoint } from './geom';

export type Pt = [number, number];
export interface Bend {
  id: string;
  /** ponto da articulação e direção (graus) da parte de cima para a de baixo, na forma em repouso */
  x: number; y: number; a: number;
  /** 0 = dobra seca (arco apertado no cotovelo); 1 = curva larga, tipo mangueira */
  soft: number;
  /** transformação da parte de baixo em relação à de cima, e o giro que a produziu (graus, sem limite de ±180) */
  m: Mat; rot: number;
  /** índice da articulação que contém esta (-1: a própria forma). As mães vêm sempre antes das filhas. */
  up: number;
}
export interface Cut { a: Pt; b: Pt; len: number; /** até onde a curva se estende para cima e para baixo do corte */ hu: number; hl: number }
export interface Bent {
  paths: PathData[];
  /** troço do caminho original (segmento + t) de cada pedaço do contorno principal, sem recorte */
  spans: [number, number][];
  /** para cada nó original, a transformação que o leva (com as alças) à posição dobrada */
  nodes: Mat[];
  /** contorno dobrado de cada parte: [0] = parte de cima, [k+1] = articulação k */
  parts: Pt[][];
  /** extremo livre de cada parte, em repouso */
  tips: Pt[];
  cuts: (Cut | null)[];
  filled: boolean;
}

const STEPS = 6; // pedaços por meia dobra: girar 180° sem facetas visíveis
const straight = (a: PNode, b: PNode) => !a.ox && !a.oy && !b.ix && !b.iy;
const mod = (v: number, n: number) => ((v % n) + n) % n;

/** Ponto do caminho no parâmetro g = segmento + t. Em segmentos retos t é a fração do comprimento, como em splitSeg. */
export function pointAt(pd: PathData, g: number): Pt {
  const n = pd.n, N = n.length; g = pd.closed ? mod(g, N) : clamp(g, 0, N);
  const i = Math.min(Math.floor(g), N - 1), t = g - i, a = n[i], b = n[(i + 1) % N];
  if (straight(a, b) || (!pd.closed && i === N - 1)) return [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t];
  return segPoint(a, b, t);
}
interface Sample { g: number; x: number; y: number }
/** Amostras ao longo do contorno. Num caminho aberto, o último troço é o fecho implícito do preenchimento. */
function trace(pd: PathData): Sample[] {
  const n = pd.n, N = n.length, S = pd.closed ? N : N - 1, out: Sample[] = [];
  for (let i = 0; i < S; i++) {
    const a = n[i], b = n[(i + 1) % N], k = straight(a, b) ? 1 : 16;
    for (let j = 0; j < k; j++) { const [x, y] = j ? segPoint(a, b, j / k) : [a.x, a.y]; out.push({ g: i + j / k, x, y }); }
  }
  const e = n[pd.closed ? 0 : N - 1]; out.push({ g: S, x: e.x, y: e.y });
  if (!pd.closed) out.push({ g: N, x: n[0].x, y: n[0].y });
  return out;
}
/** Parâmetros onde f muda de sinal ao longo do contorno. */
function roots(pd: PathData, tr: Sample[], f: (x: number, y: number) => number) {
  const out: { g: number; dir: 1 | -1 }[] = [];
  for (let i = 0; i + 1 < tr.length; i++) {
    const a = f(tr[i].x, tr[i].y) < 0, b = f(tr[i + 1].x, tr[i + 1].y) < 0; if (a === b) continue;
    let lo = tr[i].g, hi = tr[i + 1].g;
    for (let k = 0; k < 34; k++) { const m = (lo + hi) / 2; if ((f(...pointAt(pd, m)) < 0) === a) lo = m; else hi = m; }
    let g = (lo + hi) / 2; const near = Math.round(g); if (Math.abs(g - near) < 1e-6) g = near;
    out.push({ g, dir: b ? -1 : 1 });
  }
  return out;
}

type Coords = number[]; // x0 y0 x1 y1 x2 y2 x3 y3
interface Piece { g: number; e: number; c: Coords; line: boolean }
function cutCubic(c: Coords, u: number): [Coords, Coords] {
  const L = (i: number, j: number, s: Coords) => [s[i] + (s[j] - s[i]) * u, s[i + 1] + (s[j + 1] - s[i + 1]) * u];
  const q0 = L(0, 2, c), q1 = L(2, 4, c), q2 = L(4, 6, c), r0 = L(0, 2, [...q0, ...q1]), r1 = L(0, 2, [...q1, ...q2]), m = L(0, 2, [...r0, ...r1]);
  return [[c[0], c[1], ...q0, ...r0, ...m], [...m, ...r1, ...q2, c[6], c[7]]];
}
/** Parte o caminho nos parâmetros pedidos, sem mudar o desenho. */
function refine(pd: PathData, cuts: number[]): Piece[] {
  const n = pd.n, N = n.length, S = pd.closed ? N : N - 1, out: Piece[] = [], by: number[][] = Array.from({ length: S }, () => []);
  for (const v of cuts) { const g = pd.closed ? mod(v, N) : v, i = Math.floor(g + 1e-9), t = g - i; if (i >= 0 && i < S && t > 1e-6 && t < 1 - 1e-6) by[i].push(t); }
  for (let i = 0; i < S; i++) {
    const a = n[i], b = n[(i + 1) % N], line = straight(a, b);
    let c: Coords = [a.x, a.y, a.x + a.ox, a.y + a.oy, b.x + b.ix, b.y + b.iy, b.x, b.y], t0 = 0;
    for (const t of by[i].sort((x, y) => x - y)) {
      if (t - t0 < 1e-6) continue;
      const u = (t - t0) / (1 - t0); let l: Coords, r: Coords;
      if (line) { const x = c[0] + (c[6] - c[0]) * u, y = c[1] + (c[7] - c[1]) * u; l = [c[0], c[1], c[0], c[1], x, y, x, y]; r = [x, y, x, y, c[6], c[7], c[6], c[7]]; }
      else [l, r] = cutCubic(c, u);
      out.push({ g: i + t0, e: i + t, c: l, line }); c = r; t0 = t;
    }
    out.push({ g: i + t0, e: i + 1, c, line });
  }
  return out;
}

// ---------- o que acontece junto do corte ----------
function zoneOf(j: Bend, hu: number, hl: number) {
  const c = Math.cos(rad(j.a)), q = Math.sin(rad(j.a)), th = rad(j.rot), cr = Math.cos(th), sr = Math.sin(th);
  const H = hu + hl, e = ap(j.m, j.x + hl * c, j.y + hl * q), d = apv(j.m, c, q), n = apv(j.m, -q, c);
  // n sem o giro: sobra só a escala e a inclinação da parte de baixo
  return { x: j.x, y: j.y, hu, H, c, q, th, ex: e[0], ey: e[1], dx: H * d[0], dy: H * d[1], nx: cr * n[0] + sr * n[1], ny: -sr * n[0] + cr * n[1] };
}
type Zone = ReturnType<typeof zoneOf>;
/** O eixo do membro vira uma curva que sai alinhada com a parte de cima e chega alinhada com a de baixo;
 *  a largura é levada pela normal, que gira por igual. Em repouso é exatamente a identidade. */
function curl(z: Zone, x: number, y: number, vx: number, vy: number): [number, number, number, number] {
  const X = x - z.x, Y = y - z.y, s = X * z.c + Y * z.q, t = -X * z.q + Y * z.c, k = clamp((s + z.hu) / z.H, 0, 1), k2 = k * k, k3 = k2 * k;
  const a0 = 2 * k3 - 3 * k2 + 1, a1 = k3 - 2 * k2 + k, b0 = 1 - a0, b1 = k3 - k2, d0 = 6 * k2 - 6 * k, d1 = 3 * k2 - 4 * k + 1, f1 = 3 * k2 - 2 * k;
  const px = z.x - z.hu * z.c, py = z.y - z.hu * z.q, tx = z.H * z.c, ty = z.H * z.q;
  const Bx = a0 * px + a1 * tx + b0 * z.ex + b1 * z.dx, By = a0 * py + a1 * ty + b0 * z.ey + b1 * z.dy;
  const Dx = d0 * px + d1 * tx - d0 * z.ex + f1 * z.dx, Dy = d0 * py + d1 * ty - d0 * z.ey + f1 * z.dy;
  const ca = Math.cos(z.th * k), sa = Math.sin(z.th * k), wx = z.nx + z.q, wy = z.ny - z.c, mx = -z.q + k * wx, my = z.c + k * wy;
  const Nx = ca * mx - sa * my, Ny = sa * mx + ca * my, Ex = -z.th * Ny + ca * wx - sa * wy, Ey = z.th * Nx + sa * wx + ca * wy;
  const u = (vx * z.c + vy * z.q) / z.H, w = -vx * z.q + vy * z.c;
  return [Bx + t * Nx, By + t * Ny, (Dx + t * Ex) * u + Nx * w, (Dy + t * Ey) * u + Ny * w];
}

interface Hit { g: number; dir: 1 | -1; t: number; real: boolean }
interface Rest { cut: Cut; hits: Hit[]; ta: number; tb: number; low: [number, number]; runs: [number, number, number][]; side: number[]; poly: Pt[]; hu: number; hl: number; s: (x: number, y: number) => number; t: (x: number, y: number) => number }
const within = (g: number, lo: number, hi: number, N: number) => (g >= lo && g <= hi) || (g + N >= lo && g + N <= hi) || (g - N >= lo && g - N <= hi);

/** Encontra o corte da articulação no contorno e o arco que pertence à parte de baixo. */
function study(pd: PathData, tr: Sample[], j: Bend, filled: boolean, width: number): Rest | null {
  const N = pd.n.length, c = Math.cos(rad(j.a)), q = Math.sin(rad(j.a));
  const s = (x: number, y: number) => (x - j.x) * c + (y - j.y) * q, t = (x: number, y: number) => -(x - j.x) * q + (y - j.y) * c;
  const hits = roots(pd, tr, s).map((r): Hit => ({ ...r, t: t(...pointAt(pd, r.g)), real: pd.closed || r.g <= N - 1 }));
  let A: Hit | undefined, B: Hit | undefined;
  if (!pd.closed && !filled) A = hits.filter((h) => h.real).sort((p, r) => Math.abs(p.t) - Math.abs(r.t))[0];
  else for (const h of hits) { if (h.t >= -1e-6) { if (!A || h.t < A.t) A = h; } else if (!B || h.t > B.t) B = h; }
  if (!A || (filled && !B)) return null; // a articulação ficou fora da forma
  const low: [number, number] = B ? (A.dir > 0 ? [A.g, B.g] : [B.g, A.g]) : A.dir > 0 ? [A.g, N - 1] : [0, A.g];
  const isLow = (g: number) => (low[0] <= low[1] ? g >= low[0] && g <= low[1] : g >= low[0] || g <= low[1]);
  let down = 0, up = 0, total = 0; const poly: Pt[] = [];
  tr.forEach((p, i) => { const v = s(p.x, p.y); if (isLow(p.g)) down = Math.max(down, v); else up = Math.max(up, -v); if (i) total += Math.hypot(p.x - tr[i - 1].x, p.y - tr[i - 1].y); });
  const ring = tr.filter((p) => isLow(p.g)), first = ring.filter((p) => p.g >= low[0]), rest = low[0] <= low[1] ? [] : ring.filter((p) => p.g <= low[1]);
  poly.push(pointAt(pd, low[0]), ...[...first, ...rest].map((p): Pt => [p.x, p.y]), pointAt(pd, low[1]));
  const len = B ? A.t - B.t : Math.max(width, total * 0.02, 1);
  if (!(Math.min(down, up) > 1e-3)) return null;
  const pa = pointAt(pd, A.g), pb = B ? pointAt(pd, B.g) : pa, h = Math.max(0.03 * len, clamp(j.soft, 0, 1) * 1.05 * len);
  return { cut: { a: pa, b: pb, len, hu: 0, hl: 0 }, hits: [A, B].filter((h): h is Hit => !!h?.real), ta: A.t, tb: B?.t ?? A.t, low, runs: [], side: [A, B].flatMap((h, i) => (h?.real ? [i ? -1 : 1] : [])), poly,
    hu: Math.min(h, 0.92 * up), hl: Math.min(h, 0.92 * down), s, t };
}
/** Caminha pelo contorno a partir do corte até `done`: é o trecho que se curva. */
function walk(pd: PathData, tr: Sample[], g0: number, step: 1 | -1, done: (x: number, y: number) => boolean): number {
  const N = pd.n.length, last = pd.closed ? tr.length - 1 : tr.length - 2;
  let i = 0; while (i < last - 1 && tr[i + 1].g <= g0) i++;
  let k = step > 0 ? i + 1 : tr[i].g < g0 ? i : i - 1, turn = 0, prev = g0;
  for (let c = 0; c <= last; c++) {
    if (k > last || (k === last && pd.closed)) { if (!pd.closed) return N - 1; k = 0; turn += N; }
    if (k < 0) { if (!pd.closed) return 0; k = last - 1; turn -= N; }
    const g = tr[k].g + turn;
    if (done(tr[k].x, tr[k].y)) {
      let lo = prev, hi = g; for (let q = 0; q < 34; q++) { const m = (lo + hi) / 2; if (done(...pointAt(pd, m))) hi = m; else lo = m; }
      return (lo + hi) / 2;
    }
    prev = g; k += step;
  }
  return prev;
}

const flat = (c: Coords, k: number, out: Pt[]) => { for (let i = 0; i < k; i++) { const t = i / k, u = 1 - t, a = u * u * u, b = 3 * u * u * t, d = 3 * u * t * t, e = t * t * t; out.push([a * c[0] + b * c[2] + d * c[4] + e * c[6], a * c[1] + b * c[3] + d * c[5] + e * c[7]]); } };

export function bendShape(paths: PathData[], js: Bend[], o: { filled: boolean; width: number; trim: boolean }): Bent | null {
  const pd = paths[0]; if (!pd || pd.n.length < 2 || !js.length) return null;
  const N = pd.n.length, tr = trace(pd), rest = js.map((j) => study(pd, tr, j, o.filled, o.width));
  // A curva pertence ao membro. Se o contorno se afasta para o lado (outra ponta da estrela, o ombro), ela acaba ali.
  if (o.filled) for (const r of rest) if (r) r.hits.forEach((h, i) => {
    const far = Math.abs(i ? r.tb : r.ta) + 0.35 * r.cut.len, side = r.side[i];
    for (const step of [1, -1] as const) {
      const low = (step > 0) === (h.dir > 0), goal = low ? r.hl : -r.hu, g = walk(pd, tr, h.g, step, (x, y) => (low ? r.s(x, y) >= goal : r.s(x, y) <= goal) || r.t(x, y) * side > far), v = Math.max(Math.abs(r.s(...pointAt(pd, g))), 0.02 * r.cut.len);
      if (low) r.hl = Math.min(r.hl, v); else r.hu = Math.min(r.hu, v);
    }
  });
  // Duas articulações vizinhas dividem o espaço entre elas.
  js.forEach((j, k) => { const a = rest[k], b = rest[j.up]; if (!a || !b) return; const room = 0.9 * Math.hypot(j.x - js[j.up].x, j.y - js[j.up].y), sum = a.hu + b.hl; if (sum > room) { a.hu *= room / sum; b.hl *= room / sum; } });
  const cuts: number[] = [];
  for (const r of rest) if (r) {
    r.cut.hu = r.hu; r.cut.hl = r.hl; const low = (x: number, y: number) => r.s(x, y) >= r.hl, high = (x: number, y: number) => r.s(x, y) <= -r.hu;
    r.runs = r.hits.map((h) => [walk(pd, tr, h.g, -1, h.dir > 0 ? high : low), h.g, walk(pd, tr, h.g, 1, h.dir > 0 ? low : high)]);
    for (const [b, g, f] of r.runs) for (let i = 0; i <= STEPS; i++) cuts.push(b + ((g - b) * i) / STEPS, g + ((f - g) * i) / STEPS);
  }
  const zones = js.map((j, k) => (rest[k] ? zoneOf(j, rest[k]!.hu, rest[k]!.hl) : null));
  const warp = (st: number[], x: number, y: number, vx: number, vy: number): [number, number, number, number] => {
    for (let k = js.length - 1; k >= 0; k--) {
      if (!st[k]) continue;
      if (st[k] === 1) { const m = js[k].m, p = ap(m, x, y), v = apv(m, vx, vy); x = p[0]; y = p[1]; vx = v[0]; vy = v[1]; } else [x, y, vx, vy] = curl(zones[k]!, x, y, vx, vy);
    }
    return [x, y, vx, vy];
  };
  const parts: Pt[][] = [[], ...js.map((): Pt[] => [])];
  const build = (path: PathData, pieces: Piece[], states: number[][], main: boolean) => {
    const c = pieces.map((p, i): Coords => {
      const st = states[i], q = p.c, soft = st.some((v) => v === 2); let [x1, y1, x2, y2] = [q[2], q[3], q[4], q[5]];
      // Um lado reto só vira curva onde a forma realmente se dobra.
      if (p.line && soft) { x1 = q[0] + (q[6] - q[0]) / 3; y1 = q[1] + (q[7] - q[1]) / 3; x2 = q[6] - (q[6] - q[0]) / 3; y2 = q[7] - (q[7] - q[1]) / 3; }
      const a = warp(st, q[0], q[1], x1 - q[0], y1 - q[1]), b = warp(st, q[6], q[7], x2 - q[6], y2 - q[7]);
      return [a[0], a[1], a[0] + a[2], a[1] + a[3], b[0] + b[2], b[1] + b[3], b[0], b[1]];
    });
    if (main) {
      const owner = pieces.map((p, i) => {
        const [mx, my] = pointAt(path, (p.g + p.e) / 2), on = js.map(() => false); let last = -1;
        js.forEach((j, k) => { on[k] = (j.up < 0 || on[j.up]) && (states[i][k] === 1 || (states[i][k] === 2 && rest[k]!.s(mx, my) >= 0)); if (on[k]) last = k; });
        return last;
      });
      pieces.forEach((p, i) => { const q = c[i], to = parts[owner[i] + 1]; flat(q, p.line && !states[i].includes(2) ? 1 : 4, to); if (owner[i + 1] !== owner[i]) to.push([q[6], q[7]]); });
    }
    const n = c.map((q, i): PNode => { const b = c[i - 1] ?? (path.closed ? c[c.length - 1] : null); return { x: q[0], y: q[1], ix: b ? b[4] - b[6] : 0, iy: b ? b[5] - b[7] : 0, ox: q[2] - q[0], oy: q[3] - q[1], t: 'c' }; });
    if (!path.closed) { const q = c[c.length - 1]; n.push({ x: q[6], y: q[7], ix: q[4] - q[6], iy: q[5] - q[7], ox: 0, oy: 0, t: 'c' }); }
    return n;
  };

  const pieces = refine(pd, cuts);
  const states = pieces.map((p) => { const g = (p.g + p.e) / 2; return rest.map((r) => (!r ? 0 : r.runs.some(([b, , f]) => within(g, b, f, N)) ? 2 : (r.low[0] <= r.low[1] ? g >= r.low[0] && g <= r.low[1] : g >= r.low[0] || g <= r.low[1]) ? 1 : 0)); });
  let main = build(pd, pieces, states, true);
  const nodes = pd.n.map((q, i): Mat => {
    let k = pieces.findIndex((p) => p.g === i); if (k < 0) k = pieces.length - 1;
    const a = warp(states[k], q.x, q.y, 1, 0), b = warp(states[k], q.x, q.y, 0, 1);
    return [a[2], a[3], b[2], b[3], a[0] - a[2] * q.x - b[2] * q.y, a[1] - a[3] * q.x - b[3] * q.y];
  });
  if (o.trim) js.forEach((j, k) => {
    const r = rest[k]; if (!r || Math.abs(j.rot) < 2) return;
    r.hits.forEach((h, i) => {
      if (r.side[i] !== Math.sign(j.rot)) return; // só o lado de dentro do cotovelo se dobra sobre si mesmo
      const p = pointAt(pd, h.g), st = states[pieces.findIndex((q) => Math.abs(q.g - h.g) < 1e-6 || (pd.closed && Math.abs(q.g + N - h.g) < 1e-6))]; if (!st) return;
      const [x, y] = warp(st, p[0], p[1], 0, 0), at = main.findIndex((q) => Math.hypot(q.x - x, q.y - y) < 1e-4);
      if (at >= 0) main = trim(main, pd.closed, at, 8 * Math.abs(i ? r.tb : r.ta) + 3 * (r.hu + r.hl));
    });
  });
  const others = paths.slice(1).map((sub): PathData => {
    const t2 = trace(sub), near = (r: Rest, x: number, y: number) => { const t = r.t(x, y); return t <= r.ta + r.cut.len * 0.25 && t >= r.tb - r.cut.len * 0.25; }, cs: number[] = [];
    for (const r of rest) if (r && t2.some((p) => r.s(p.x, p.y) >= -r.hu && r.s(p.x, p.y) <= r.hl && near(r, p.x, p.y))) {
      for (const v of [-r.hu, 0, r.hl]) cs.push(...roots(sub, t2, (x, y) => r.s(x, y) - v).map((q) => q.g));
      const S = sub.closed ? sub.n.length : sub.n.length - 1; for (let i = 0; i < S; i++) for (let q = 1; q < 8; q++) cs.push(i + q / 8);
    }
    const ps = refine(sub, cs), st = ps.map((p) => { const [x, y] = pointAt(sub, (p.g + p.e) / 2); return rest.map((r) => (!r ? 0 : r.s(x, y) >= -r.hu && r.s(x, y) <= r.hl && near(r, x, y) ? 2 : pointInPoly([x, y], r.poly) ? 1 : 0)); });
    return { closed: sub.closed, n: build(sub, ps, st, false) };
  });
  const tips = [null, ...js].map((j, k): Pt => {
    const kid = js.findIndex((q) => q.up === k - 1); if (kid >= 0) return [js[kid].x, js[kid].y];
    const r = j && rest[k - 1]; if (!j || !r) return [j?.x ?? 0, j?.y ?? 0];
    return farEnd(r.poly, j.x, j.y, Math.cos(rad(j.a)), Math.sin(rad(j.a)));
  });
  return { paths: [{ closed: pd.closed, n: main }, ...others], spans: pieces.map((p): [number, number] => [p.g, p.e]), nodes, parts, tips, cuts: rest.map((r) => r?.cut ?? null), filled: o.filled };
}

/** Extremo de um pedaço visto da articulação: a saída em frente, ou o ponto mais distante se o membro for curvo. */
export function farEnd(poly: Pt[], x: number, y: number, ux: number, uy: number): Pt {
  let out = 0, far = 0, fx = x, fy = y;
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length], d = Math.hypot(p[0] - x, p[1] - y); if (d > far) { far = d; [fx, fy] = p; }
    const s0 = (p[0] - x) * -uy + (p[1] - y) * ux, s1 = (q[0] - x) * -uy + (q[1] - y) * ux; if ((s0 < 0) === (s1 < 0)) return;
    const k = s0 / (s0 - s1), e = (p[0] + (q[0] - p[0]) * k - x) * ux + (p[1] + (q[1] - p[1]) * k - y) * uy; if (e > out) out = e;
  });
  return out >= far * 0.55 ? [x + ux * out, y + uy * out] : [x + (fx - x) * 0.94, y + (fy - y) * 0.94];
}

/** Do lado de dentro de uma dobra fechada o contorno passa por cima de si mesmo. Corta o laço no cruzamento, para o traço sair limpo. */
function trim(n: PNode[], closed: boolean, c: number, reach: number): PNode[] {
  const N = n.length, idx = (i: number) => mod(i, N), S = closed ? N : N - 1;
  type P = { x: number; y: number; seg: number; t: number; d: number };
  const side = (dir: 1 | -1) => {
    const out: P[] = [{ x: n[c].x, y: n[c].y, seg: dir > 0 ? c : c - 1, t: dir > 0 ? 0 : 1, d: 0 }];
    for (let k = 0; k < S / 2 && out[out.length - 1].d < reach; k++) {
      const seg = dir > 0 ? c + k : c - 1 - k; if (!closed && (seg < 0 || seg >= S)) break;
      const a = n[idx(seg)], b = n[idx(seg + 1)], m = straight(a, b) ? 1 : 6;
      for (let i = 1; i <= m; i++) { const t = dir > 0 ? i / m : 1 - i / m, [x, y] = m === 1 ? (dir > 0 ? [b.x, b.y] : [a.x, a.y]) : segPoint(a, b, t), l = out[out.length - 1]; out.push({ x, y, seg, t, d: l.d + Math.hypot(x - l.x, y - l.y) }); }
    }
    return out;
  };
  const B = side(-1), F = side(1); let best: { d: number; x: number; y: number; b: P; f: P } | null = null;
  for (let i = 0; i + 1 < B.length; i++) for (let j = 0; j + 1 < F.length; j++) {
    if (!i && !j) continue; if (best && B[i].d + F[j].d >= best.d) break;
    const p = B[i], q = B[i + 1], r = F[j], s = F[j + 1], dx = q.x - p.x, dy = q.y - p.y, ex = s.x - r.x, ey = s.y - r.y, det = dx * ey - dy * ex; if (Math.abs(det) < 1e-9) continue;
    const u = ((r.x - p.x) * ey - (r.y - p.y) * ex) / det, v = ((r.x - p.x) * dy - (r.y - p.y) * dx) / det; if (u < 0 || u > 1 || v < 0 || v > 1) continue;
    const mix = (a: P, b: P, k: number, dir: 1 | -1): P => ({ ...b, t: a.seg === b.seg ? a.t + (b.t - a.t) * k : dir > 0 ? b.t * k : 1 - (1 - b.t) * k });
    const d = p.d + (q.d - p.d) * u + r.d + (s.d - r.d) * v; if (d < 1e-3 || (best && d >= best.d)) continue;
    best = { d, x: p.x + dx * u, y: p.y + dy * u, b: mix(p, q, u, -1), f: mix(r, s, v, 1) };
  }
  if (!best) return n;
  const half = (seg: number, t: number) => { const a = n[idx(seg)], b = n[idx(seg + 1)], ln = straight(a, b); return { ln, h: cutCubic([a.x, a.y, a.x + a.ox, a.y + a.oy, b.x + b.ix, b.y + b.iy, b.x, b.y], clamp(t, 0, 1)) }; };
  const l = half(best.b.seg, best.b.t), r = half(best.f.seg, best.f.t), X: PNode = { x: best.x, y: best.y, ix: l.ln ? 0 : l.h[0][4] - l.h[0][6], iy: l.ln ? 0 : l.h[0][5] - l.h[0][7], ox: r.ln ? 0 : r.h[1][2] - r.h[1][0], oy: r.ln ? 0 : r.h[1][3] - r.h[1][1], t: 'c' };
  const keep: PNode[] = [], count = closed ? N - (best.f.seg - best.b.seg) : 0;
  const start = (q: PNode): PNode => (l.ln ? { ...q } : { ...q, ox: l.h[0][2] - l.h[0][0], oy: l.h[0][3] - l.h[0][1] }), end = (q: PNode): PNode => (r.ln ? { ...q } : { ...q, ix: r.h[1][4] - r.h[1][6], iy: r.h[1][5] - r.h[1][7] });
  if (closed) {
    if (count < 2) return n;
    for (let k = 0; k < count; k++) { let q = n[idx(best.f.seg + 1 + k)]; if (!k) q = end(q); if (k === count - 1) q = start(q); keep.push(q); }
    return [...keep, X];
  }
  return [...n.slice(0, best.b.seg), start(n[best.b.seg]), X, end(n[best.f.seg + 1]), ...n.slice(best.f.seg + 2)];
}

/** Parte que está debaixo de um ponto da forma dobrada: -1 = parte de cima, k = articulação k. */
export function partAt(b: Bent, x: number, y: number): number {
  if (b.filled) for (let k = b.parts.length - 1; k >= 0; k--) if (b.parts[k].length > 2 && pointInPoly([x, y], b.parts[k])) return k - 1;
  let best = -1, d = Infinity;
  b.parts.forEach((l, k) => { for (let i = 0; i + 1 < l.length; i++) {
    const [ax, ay] = l[i], [bx, by] = l[i + 1], dx = bx - ax, dy = by - ay, t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1), e = Math.hypot(ax + dx * t - x, ay + dy * t - y);
    if (e < d) { d = e; best = k - 1; }
  } });
  return best;
}

export interface Section { x: number; y: number; a: number; len: number }
/** Secção mais estreita do desenho perto de um ponto: é por onde um membro naturalmente dobra.
 *  Ignora cortes que só tirariam uma lasca de canto. */
export function crossSection(poly: Pt[], x: number, y: number): Section | null {
  // Desenhos que se cruzam, ou muito irregulares, podem não ter um corte «limpo»: aceita então o melhor que houver.
  for (const least of [0.28, 0.14, 0.04, 0]) { const s = section(poly, x, y, least); if (s) return s; }
  return null;
}
function section(poly: Pt[], x: number, y: number, least: number): Section | null {
  const N = poly.length; if (N < 3) return null;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const [a, b] of poly) { x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, b); y1 = Math.max(y1, b); }
  const size = Math.hypot(x1 - x0, y1 - y0); if (!(size > 1e-3)) return null;
  if (!pointInPoly([x, y], poly)) { // toque na borda ou um pouco fora: entra na forma pelo ponto mais próximo
    let d = Infinity, px = x, py = y, nx = 0, ny = 0;
    poly.forEach(([ax, ay], i) => { const [bx, by] = poly[(i + 1) % N], dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1, t = clamp(((x - ax) * dx + (y - ay) * dy) / (l * l), 0, 1), qx = ax + dx * t, qy = ay + dy * t, e = Math.hypot(qx - x, qy - y); if (e < d) { d = e; px = qx; py = qy; nx = -dy / l; ny = dx / l; } });
    const e = size * 0.004, s = pointInPoly([px + nx * e, py + ny * e], poly) ? 1 : -1; x = px + nx * e * s; y = py + ny * e * s;
    if (!pointInPoly([x, y], poly)) return null;
  }
  const test = (px: number, py: number, deg: number) => {
    const c = Math.cos(rad(deg)), q = Math.sin(rad(deg)); let a = Infinity, b = -Infinity, ia = -1, ib = -1;
    for (let i = 0; i < N; i++) {
      const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % N], s0 = -(ax - px) * q + (ay - py) * c, s1 = -(bx - px) * q + (by - py) * c; if ((s0 < 0) === (s1 < 0)) continue;
      const k = s0 / (s0 - s1), e = (ax + (bx - ax) * k - px) * c + (ay + (by - ay) * k - py) * q;
      if (e >= 0) { if (e < a) { a = e; ia = i; } } else if (e > b) { b = e; ib = i; }
    }
    if (ia < 0 || ib < 0) return null;
    const ring: Pt[] = [[px + c * a, py + q * a]]; for (let i = (ia + 1) % N, g = 0; g <= N; i = (i + 1) % N, g++) { ring.push(poly[i]); if (i === ib) break; } ring.push([px + c * b, py + q * b]);
    const area = (p: Pt[]) => { let v = 0; p.forEach((u, i) => { const w = p[(i + 1) % p.length]; v += u[0] * w[1] - w[0] * u[1]; }); return Math.abs(v / 2); };
    const one = area(ring), len = a - b, ratio = Math.min(one, Math.max(0, area(poly) - one)) / (len * len);
    return ratio < least ? null : { cost: len, len, deg, x: px + (c * (a + b)) / 2, y: py + (q * (a + b)) / 2 };
  };
  type Try = NonNullable<ReturnType<typeof test>>; let best: Try | null = null;
  const look = (px: number, py: number, from: number, to: number, by: number) => { for (let d = from; d < to; d += by) { const r = test(px, py, d); if (r && (!best || r.cost < best.cost - 1e-6)) best = r; } };
  look(x, y, 0, 180, 5);
  const mid = poly.reduce((m, p) => [m[0] + p[0] / N, m[1] + p[1] / N], [0, 0]);
  for (let k = 1; k <= 12 && !best; k++) { const px = x + ((mid[0] - x) * k) / 12, py = y + ((mid[1] - y) * k) / 12; if (pointInPoly([px, py], poly)) look(px, py, 0, 180, 5); }
  if (!best) return null;
  for (let i = 0; i < 2; i++) { const b: Try = best!; look(b.x, b.y, 0, 180, 10); }
  for (const by of [2, 0.5]) { const b: Try = best!; look(b.x, b.y, b.deg - by * 3, b.deg + by * 3.1, by); }
  const b: Try = best; return { x: b.x, y: b.y, a: b.deg + 90, len: b.len };
}
