// Creator Lab — geração 21 (1.0.0): andar e correr com peso.
// O que fazia o andar parecer de robô: os dois pés trocavam no mesmo instante (sem apoio duplo), a bacia subia e descia numa onda
// perfeita, tronco e ombros não torciam, braços e pernas marcavam o mesmo tempo, e ninguém pestanejava.
// Agora a bacia roda por cima da perna de apoio como um pêndulo invertido, o pé rola do calcanhar aos dedos, a perna de trás larga
// o chão com a velocidade que tinha, e cada articulação chega um pouco depois da anterior. As durações e a distância percorrida
// por ciclo são exatamente as de sempre: trocar de geração não mexe em nenhuma sequência nem no lugar onde o personagem para.
import type { ActDef, KF, Pose } from './motion';
import { clamp, lerp } from '../core/util';

const TAU = Math.PI * 2, wrap = (v: number) => ((v % 1) + 1) % 1, cos = (p: number, at = 0) => Math.cos(TAU * (p - at)), sin = (p: number, at = 0) => Math.sin(TAU * (p - at));
/** Curva que passa pelas chaves sem ressaltos. */
function through(k: KF[]): (t: number) => number {
  const n = k.length, x = k.map((q) => q[0]), y = k.map((q) => q[1]), d = x.slice(1).map((v, i) => (y[i + 1] - y[i]) / (v - x[i])), m = x.map((_, i) => (i === 0 || i === n - 1 ? (i ? d[n - 2] : d[0]) : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i])));
  return (t) => { if (t <= x[0]) return y[0]; if (t >= x[n - 1]) return y[n - 1]; let i = 0; while (t > x[i + 1]) i++; const h = x[i + 1] - x[i], u = (t - x[i]) / h, u2 = u * u, u3 = u2 * u; return (2 * u3 - 3 * u2 + 1) * y[i] + (u3 - 2 * u2 + u) * h * m[i] + (-2 * u3 + 3 * u2) * y[i + 1] + (u3 - u2) * h * m[i + 1]; };
}
const hermite = (u: number, a: number, ma: number, b: number, mb: number) => { const u2 = u * u, u3 = u2 * u; return (2 * u3 - 3 * u2 + 1) * a + (u3 - 2 * u2 + u) * ma + (-2 * u3 + 3 * u2) * b + (u3 - u2) * mb; };
interface Gait { st: number; off: number; lift: number; stance: (u: number) => number; swing: (u: number) => number; up: (u: number) => number }
/** Pé num ciclo. No chão anda à velocidade do corpo (não escorrega); no ar parte e chega já com essa velocidade, sem parar no meio. */
function foot(ph: number, S: number, G: Gait) {
  ph = wrap(ph); if (ph < G.st) { const u = ph / G.st; return { f: G.off + S - 2 * S * u, u: 0, p: G.stance(u), air: 0 }; }
  const u = (ph - G.st) / (1 - G.st), m = (-2 * S * (1 - G.st)) / G.st; return { f: G.off + hermite(u, -S, m, S, m), u: G.up(u) * G.lift, p: G.swing(u), air: Math.sin(Math.PI * u) };
}
const WALK: Gait = { st: 0.58, off: -0.035, lift: 0.122,
  stance: through([[0, 19], [0.07, 8], [0.15, 0], [0.48, 0], [0.68, -8], [0.86, -27], [1, -49]]), swing: through([[0, -49], [0.13, -50], [0.34, -29], [0.58, -3], [0.78, 19], [0.91, 22], [1, 19]]), up: through([[0, 0], [0.1, 0.4], [0.27, 1], [0.46, 0.88], [0.66, 0.44], [0.82, 0.3], [0.93, 0.15], [1, 0]]) };
const RUN: Gait = { st: 0.3, off: -0.11, lift: 0.5,
  stance: through([[0, 7], [0.12, 0], [0.42, 0], [0.66, -16], [0.86, -43], [1, -64]]), swing: through([[0, -64], [0.18, -84], [0.42, -58], [0.62, -15], [0.82, 9], [1, 7]]), up: through([[0, 0], [0.1, 0.36], [0.26, 0.9], [0.42, 1], [0.6, 0.72], [0.78, 0.34], [0.9, 0.12], [1, 0]]) };
const stride = (k: number, run: boolean) => (run ? 0.56 : 0.35) * clamp(0.55 + 0.45 * k, 0.45, 1.35);

/** Altura da bacia ao andar: a perna de apoio quase esticada leva o corpo num arco; o peso cede logo a seguir ao contacto. */
const hips = new Map<string, number[]>(), N = 96;
function hipDrop(p: number, k: number): number {
  const key = k.toFixed(3); let T = hips.get(key); if (!T) {
    const S = stride(k, false) * 2 * WALK.st, L = 0.984, raw = Array.from({ length: N }, (_, i) => { const at = (ph: number) => { const q = foot(ph, S, WALK); if (q.u > 0) return -1; const rise = q.p < 0 ? Math.sin((-q.p * Math.PI) / 180) * 0.19 : 0; return 1 - Math.sqrt(Math.max(0.2, L * L - q.f * q.f)) - rise; }, a = at(i / N), b = at(i / N + 0.5), hi = Math.max(a, b), lo = Math.min(a, b); return hi + 0.012 * Math.exp((lo - hi) / 0.03); });
    const dip = through([[0, 0], [0.1, 0.8], [0.2, 1], [0.42, 0.25], [0.6, 0], [1, 0]]), W = 7; T = raw.map((_, i) => { let s = 0, w = 0; for (let j = -W; j <= W; j++) { const g = Math.exp(-(j * j) / 18); s += raw[(i + j + N) % N] * g; w += g; } return s / w + 0.006 + 0.021 * clamp(k, 0.4, 1.4) * dip(((i / N) * 2) % 1); }); if (hips.size > 24) hips.clear(); hips.set(key, T);
  }
  const x = wrap(p) * N, i = Math.floor(x); return lerp(T[i % N], T[(i + 1) % N], x - i);
}
/** Um lado nunca é a cópia do outro: a mão que se usa mais balança um pouco mais. */
const LOOSE = { R: 1, L: 0.93 };
function walk(t: number, k: number): Partial<Pose> {
  const p = t / 24, S = stride(k, false) * 2 * WALK.st, G = { ...WALK, lift: WALK.lift * clamp(k, 0.55, 1.45) }, R = foot(p, S, G), L = foot(p + 0.5, S, G), e = clamp(k, 0.3, 1.5), q = (p * 2) % 1;
  const arm = (ph: number, z: number) => { const s = cos(ph, 0.035), late = cos(ph, 0.115), a = (-4.5 + 28 * s) * e * z; return { a, f: a + 13 + 6 * e + 13 * (late + 1) * e * z, h: -cos(ph, 0.2) * 12 * e * z }; }, A = arm(p + 0.5, LOOSE.R), B = arm(p, LOOSE.L);
  return { fRf: R.f, fRu: R.u, fRp: R.p, fRo: -2.8 + 3.2 * R.air, fLf: L.f, fLu: L.u * 0.97, fLp: L.p, fLo: -2.8 + 3.2 * L.air, hy: hipDrop(p, k),
    hs: -4.2 * sin(p, 0.04) * e, hr: -5.4 * sin(p, 0.06) * e, roll: 3.5 * sin(p, 0.1) * e, lean: 2.8 + 2 * e + 1.7 * cos(q, 0.24) * e, pw: -8 * cos(p, 0.02) * e, tw: 13 * cos(p, 0.06) * e,
    hp: 0.6 - 1.5 * cos(q, 0.24) * e + 1.7 * cos(q, 0.42) * e, hq: -2.2 * sin(p, 0.12) * e, hw: 0, sh: -1.7 * cos(q, 0.3) * e, br: 0.35 + 0.25 * cos(q, 0.6),
    aRp: A.a, eRp: A.f, aRb: 10.5 + 1.5 * sin(p, 0.2), eRb: 3, hRr: A.h, aLp: B.a, eLp: B.f, aLb: 10.5 - 1.5 * sin(p, 0.2), eLb: 3, hLr: B.h, by: 0.6 };
}
const LOW = through([[0, 0.074], [0.14, 0.122], [0.3, 0.146], [0.46, 0.108], [0.6, 0.05], [0.8, 0.026], [1, 0.074]]);
function run(t: number, k: number): Partial<Pose> {
  const p = t / 16, S = stride(k, true) * (RUN.st / 0.36), G = { ...RUN, lift: RUN.lift * clamp(0.45 + 0.55 * k, 0.6, 1.25) }, R = foot(p, S, G), L = foot(p + 0.5, S, G), e = clamp(0.4 + 0.6 * k, 0.5, 1.35), q = (p * 2) % 1, fl = clamp((q - 0.6) / 0.4, 0, 1), air = 4 * fl * (1 - fl);
  const arm = (ph: number, z: number) => { const s = cos(ph, 0.02), late = cos(ph, 0.09), a = (-13 + 46 * s) * e * z; return { a, f: a + 90 + 17 * late * z, h: -cos(ph, 0.16) * 9 * z }; }, A = arm(p + 0.5, LOOSE.R), B = arm(p, LOOSE.L);
  return { fRf: R.f, fRu: R.u, fRp: R.p, fRo: -2.4, fLf: L.f, fLu: L.u * 0.96, fLp: L.p, fLo: -2.4, hy: LOW(q) * lerp(1, clamp(k, 0.7, 1.3), 0.5), air: air * 0.115 * clamp(k, 0.4, 1.4),
    hs: -2.4 * sin(p, 0.05), hr: -5.5 * sin(p, 0.06) * e, roll: 4 * sin(p, 0.1) * e, lean: 12 + 5.5 * k + 2.4 * cos(q, 0.3), pw: -11 * cos(p, 0.02) * e, tw: 17 * cos(p, 0.05) * e,
    hp: -5.5 - 2 * cos(q, 0.3) + 3 * cos(q, 0.5), hq: -2.6 * sin(p, 0.12), sh: 1.6 - 2 * cos(q, 0.42), sq: (0.05 * air - 0.095 * Math.exp(-(((q - 0.27) / 0.16) ** 2))) * clamp(k, 0.4, 1.3),
    aRp: A.a, eRp: A.f, aRb: 13, eRb: -8, hRr: A.h, aLp: B.a, eLp: B.f, aLb: 13, eLb: -8, hLr: B.h };
}
/** Corrida em medidas da perna, para outros esqueletos: pé (à frente, altura, inclinação) e bacia (quanto desce, quanto voa). */
export const runFoot = (ph: number) => foot(ph, stride(1, true) * (RUN.st / 0.36), RUN);
export const runHip = (p: number) => { const q = (wrap(p) * 2) % 1, fl = clamp((q - 0.6) / 0.4, 0, 1); return { low: LOW(q), air: 4 * fl * (1 - fl) * 0.115 }; };
/** A mesma ação com o movimento desta geração. */
export function tune21(a: ActDef): ActDef {
  if (a.id === 'walk') return { ...a, kf: [0, 1, 2, 4, 6, 8, 10, 12, 13, 14, 16, 18, 20, 22, 24], pose: walk };
  if (a.id === 'run') return { ...a, kf: Array.from({ length: 17 }, (_, i) => i), pose: run }; return a;
}
/** Quem anda também pestaneja, mas não a cada passo: um ciclo próprio de quatro segundos, com um piscar duplo. */
export const BLINKS: KF[] = [[0, 0], [41, 1], [44, 0], [83, 1], [85, 0], [88, 1], [91, 0], [96, 0]];
