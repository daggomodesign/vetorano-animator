// Tecido que acompanha as pernas. Uma saia (ou a aba de um casaco) não roda inteira: a frente sobe com a coxa que avança e
// as costas ficam com a que recua. As pernas entram como ângulos (graus, + para a frente); o contorno é curvado a partir do repouso,
// por isso continua a ser um caminho normal, com os nós que a pessoa editou.
import type { PathData } from '../core/types';
export interface Flow { /** comprimento */ L: number; /** ângulo a partir do qual a coxa encosta no tecido */ a: number }
const RAD = Math.PI / 180, r2 = (v: number) => Math.round(v * 100) / 100;
/** Ângulo livre: até onde a coxa (raio R) anda sem tocar num tecido com meia largura `o` à distância `L`. */
export function slack(o: number, L: number, R: number): number { if (o <= R) return 0; let lo = 0, hi = 60; for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (o * Math.cos(m * RAD) - L * Math.sin(m * RAD) > R) lo = m; else hi = m; } return r2(lo); }
export function flowTurn(fl: Flow, p: { fa?: number; fb?: number; fs?: number }): [number, number] { const A = p.fa || 0, B = p.fb || 0, s = p.fs || 0; const back = B < -fl.a ? B : -fl.a + (Math.max(-fl.a, B - 8) + fl.a) * s; return [Math.max(0, A - fl.a), back + fl.a]; }
export function flowPath(d: PathData, fl: Flow, p: { fa?: number; fb?: number; fs?: number; fl?: number }, wide: PathData = d): PathData {
  const [F, B] = flowTurn(fl, p), len = p.fl ?? 1; if (Math.abs(F) < 0.05 && Math.abs(B) < 0.05 && len > 0.995) return d;
  let W = 1; for (const q of wide.n) if (q.y > fl.L * 0.5) W = Math.max(W, Math.abs(q.x));
  return { closed: d.closed, n: d.n.map((q) => {
    if (q.y <= 0) return q; const t = Math.min(1, q.y / fl.L), u = Math.max(-1, Math.min(1, q.x / (W * (0.45 + 0.55 * t)))), g = (B + (F - B) * ((u + 1) / 2)) * Math.min(1, t * 1.5) * RAD, c = Math.cos(g), s = Math.sin(g), k = g > 0 ? 1 - (1 - len) * t * Math.min(1, g * 1.4) : 1;
    const R = (x: number, y: number, z = 1): [number, number] => [r2((x * c + y * s) * 1), r2((-x * s + y * c) * z)], y = q.y * k, [x1, y1] = R(q.x, y), [ix, iy] = R(q.ix, q.iy), [ox, oy] = R(q.ox, q.oy); return { ...q, x: x1, y: y1, ix, iy, ox, oy };
  }) };
}
/** Volta de um contorno desenhado ao repouso: editar os nós com a saia em movimento não a deforma duas vezes. */
export function unflow(shown: PathData, was: PathData, rest: PathData, fl: Flow, p: any): PathData {
  if (was === rest || shown.n.length !== rest.n.length || was.n.length !== rest.n.length) return shown;
  let W = 1; for (const q of rest.n) if (q.y > fl.L * 0.5) W = Math.max(W, Math.abs(q.x)); const [F, B] = flowTurn(fl, p);
  return { closed: shown.closed, n: shown.n.map((q, i) => {
    const a = was.n[i], b = rest.n[i]; if (b.y <= 0) return q; const t = Math.min(1, b.y / fl.L), u = Math.max(-1, Math.min(1, b.x / (W * (0.45 + 0.55 * t)))), g = -(B + (F - B) * ((u + 1) / 2)) * Math.min(1, t * 1.5) * RAD, c = Math.cos(g), s = Math.sin(g), R = (x: number, y: number): [number, number] => [r2(x * c + y * s), r2(-x * s + y * c)], [dx, dy] = R(q.x - a.x, q.y - a.y), [ix, iy] = R(q.ix, q.iy), [ox, oy] = R(q.ox, q.oy);
    return { ...q, x: r2(b.x + dx), y: r2(b.y + dy), ix, iy, ox, oy };
  }) };
}
