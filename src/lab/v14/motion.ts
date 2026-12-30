// Movimento da RC14, congelado: serve só para reconhecer o que foi mudado à mão em personagens guardados por essa versão (sync.ts).
// Creator Lab — movimento. Uma ação descreve a pose do corpo no espaço (para a frente, para o lado, para cima); cada vista
// recebe a projeção dessa pose, com encurtamento dos membros. Os pés são colocados por cinemática inversa com as medidas
// do próprio personagem: mudar pernas, braços ou tronco muda a animação sem ninguém refazer chaves.
import type { InterpT, Key, Track } from '../../core/types';
import { evalTrack } from '../../engine/anim';
import { clamp, lerp } from '../../core/util';
import type { ActionId, Clip, Meas, Recipe, Side, View } from '../model';
import { measure, VIEWS, viewByIndex, viewsOf } from '../model';

const RAD = Math.PI / 180, r3 = (v: number) => Math.round(v * 1000) / 1000 + 0;
export const SIDES: Side[] = ['R', 'L'];
/** Pose. Pernas e altura em frações da perna; ângulos em graus. p = para a frente, b = para fora, contados a partir de «pendurado». */
export const REST = {
  hy: 0, hf: 0, hs: 0, hr: 0, air: 0, lean: 1.5, roll: 0, hp: 0, hq: 0, hw: 0, sh: 0, br: 0, sq: 0,
  fRf: 0, fRu: 0, fRo: 0, fRp: 0, fLf: 0, fLu: 0, fLo: 0, fLp: 0,
  aRp: -4, aRb: 13, eRp: 12, eRb: 8, hRr: 0, hRs: 0, aLp: -4, aLb: 13, eLp: 12, eLb: 8, hLr: 0, hLs: 0,
  by: 0, bt: 0, eo: 1, em: 0, ld: 0, lt: 0, lx: 0, ly: 0, mo: 0, te: 0, si: 0, se: 0, fx: 0,
};
export type Pose = typeof REST; type Chan = keyof Pose;
const HOLD = new Set<Chan>(['hRs', 'hLs', 'em', 'mo']);
type KF = [number, number];

// ───────────── curvas ─────────────
/** Tangentes monótonas: a curva passa pelas chaves sem ressaltos nem paragens. */
function slopes(x: number[], y: number[], loop: boolean): number[] {
  const n = x.length, d = x.slice(1).map((v, i) => (y[i + 1] - y[i]) / (v - x[i] || 1)), m = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    const a = i > 0 ? d[i - 1] : loop ? d[n - 2] : undefined, b = i < n - 1 ? d[i] : loop ? d[0] : undefined;
    if (a === undefined || b === undefined) { m[i] = 0; continue; }
    if (a * b <= 0) { m[i] = 0; continue; }
    const ha = i > 0 ? x[i] - x[i - 1] : x[n - 1] - x[n - 2], hb = i < n - 1 ? x[i + 1] - x[i] : x[1] - x[0], w1 = 2 * hb + ha, w2 = hb + 2 * ha;
    m[i] = (w1 + w2) / (w1 / a + w2 / b);
  }
  return m;
}
function curve(k: KF[], loop: boolean): (t: number) => number {
  if (k.length === 1) return () => k[0][1];
  const x = k.map((q) => q[0]), y = k.map((q) => q[1]), m = slopes(x, y, loop);
  return (t) => {
    if (t <= x[0]) return y[0]; if (t >= x[x.length - 1]) return y[y.length - 1];
    let i = 0; while (t > x[i + 1]) i++;
    const h = x[i + 1] - x[i], u = (t - x[i]) / h, u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * y[i] + (u3 - 2 * u2 + u) * h * m[i] + (-2 * u3 + 3 * u2) * y[i + 1] + (u3 - u2) * h * m[i + 1];
  };
}
/** Chaves Bézier com a mesma suavidade, para a timeline mostrar poucas chaves e o movimento continuar redondo. */
export function smoothKeys(x: number[], y: number[], loop: boolean): Key[] {
  const m = slopes(x, y, loop);
  return x.map((f, i): Key => {
    const v = r3(y[i]); if (i === x.length - 1) return { f, v, i: 'linear' };
    const dv = y[i + 1] - y[i], h = x[i + 1] - f; if (Math.abs(dv) < 1e-3) return { f, v, i: 'linear' };
    return { f, v, i: 'bezier', c: [0.3333, r3(clamp((m[i] * h) / 3 / dv, 0, 1)), 0.6667, r3(clamp(1 - (m[i + 1] * h) / 3 / dv, 0, 1))] };
  });
}

// ───────────── projeção ─────────────
export type Vals = Record<string, number>;
const MINF = 0.36;
/** Vetor 2D → rotação de um membro pendurado e encurtamento; perto de zero, o membro aponta para quem vê e fica com um mínimo. */
function aim(x: number, y: number, L: number): { x: number; y: number; rot: number; k: number } {
  let l = Math.hypot(x, y); const min = MINF * L; if (l < min) { const s = y < -min * 0.45 ? -1 : 1; x = clamp(x, -min * 0.9, min * 0.9); y = s * Math.sqrt(min * min - x * x); l = min; }
  return { x, y, rot: -Math.atan2(x, y) / RAD, k: l / L };
}
export function project(r: Recipe, m: Meas, view: View, P: Pose): Vals {
  const V = VIEWS[view], c = Math.cos(V.psi * RAD), s = Math.sin(V.psi * RAD), fl = V.flip, sp = s * fl, X = (f: number, o: number) => (o * c + f * s) * fl, o: Vals = {}, leg = Math.min(m.U.R + m.D.R, m.U.L + m.D.L), sg = (q: Side) => (q === 'L' ? 1 : -1);
  const seatHip = m.seatH + m.lr.R[0] * 0.8, H = lerp(m.hipH - P.hy * leg, seatHip - P.hy * leg * 0.4, P.si), hf = lerp(P.hf * leg, -Math.min(m.U.R, m.U.L) * 0.93, P.si), hx = X(hf, P.hs);
  o['hips.x'] = hx; o['hips.y'] = -H - P.air * leg; o['pelvis.rotation'] = P.hr * c;
  // pernas
  for (const q of SIDES) {
    const U = m.U[q], D = m.D[q], pf = P[`f${q}p`], heel = pf < 0 ? Math.sin(-pf * RAD) * 15 : Math.sin(pf * RAD) * 7, fwd = pf < 0 ? (1 - Math.cos(pf * RAD)) * 10 : 0;
    let dx = P[`f${q}f`] * leg + fwd - hf, dy = H - m.foot - P[`f${q}u`] * leg - heel, ds = sg(q) * P[`f${q}o`] - P.hs;
    const R = (U + D) * 0.9995, d0 = Math.hypot(dx, dy, ds), d = clamp(d0, Math.abs(U - D) + 2, R), kk = d / (d0 || 1); dx *= kk; dy *= kk; ds *= kk;
    const pd = Math.hypot(dx, dy), th = Math.atan2(dx, dy) + Math.acos(clamp((U * U + d * d - D * D) / (2 * U * d), -1, 1)), om = Math.atan2(ds, pd);
    const K = aim(X(U * Math.sin(th) * Math.cos(om), U * Math.sin(om)), U * Math.cos(th) * Math.cos(om), U), S = aim(X(dx, ds) - K.x, Math.abs(sp) < 0.2 ? Math.max(dy - K.y, MINF * D * 0.95) : dy - K.y, D), dep = V.base === 'side' ? (q === V.near ? -1 : 2) : 0;
    o[`thigh${q}.x`] = X(0, sg(q) * m.hipS) + dep; o[`thigh${q}.rotation`] = K.rot; o[`thigh${q}.a.scaleY`] = K.k; o[`shin${q}.y`] = o[`thigh${q}.knee.y`] = U * K.k; o[`thigh${q}.hip.rotation`] = -K.rot; o[`shin${q}.rotation`] = S.rot - K.rot; o[`shin${q}.a.scaleY`] = S.k; o[`foot${q}.y`] = D * S.k;
    o[`foot${q}.rotation`] = -pf * Math.abs(sp) - S.rot; const z = (dx + hf) / leg * c, tip = Math.sin(-pf * RAD) * Math.abs(c);
    o[`foot${q}.a.scaleY`] = clamp(1 + tip * (c > 0 ? 0.75 : 0.4) + z * 0.12, 0.6, 1.7); o[`foot${q}.a.scaleX`] = clamp(1 + z * 0.14, 0.85, 1.2);
  }
  // tronco
  const tx = X(Math.sin(P.lean * RAD), Math.sin(P.roll * RAD)), ty = Math.cos(P.lean * RAD) * Math.cos(P.roll * RAD), T = Math.atan2(tx, ty) / RAD, tk = Math.hypot(tx, ty) * (1 + P.br * 0.03 + P.sq * 0.1);
  o['torso.rotation'] = T; o['torso.a.scaleY'] = tk; o['torso.a.scaleX'] = 1 + P.br * 0.014 - P.sq * 0.05;
  const headAbs = P.hq * c + P.hp * sp + T * 0.35; o['head.rotation'] = headAbs - T; o['head.y'] = (-m.T - m.nl) * tk - P.sh * 0.5; o['head.x'] = V.base === 'side' ? 3 : V.base === 'q' ? 2.4 : 0;
  // braços
  for (const q of SIDES) {
    const dir = (p: number, b: number) => { const f = Math.sin(p * RAD) * Math.cos(b * RAD), u = sg(q) * Math.sin(b * RAD), y = Math.cos(p * RAD) * Math.cos(b * RAD); return { x: X(f, u), y, z: f * c - u * s }; };
    const a = dir(P[`a${q}p`], P[`a${q}b`]), e = dir(P[`e${q}p`], P[`e${q}b`]), A = aim(a.x, a.y, 1), E = aim(e.x, e.y, 1), hz = clamp(1 + (a.z + e.z) * 0.06, 0.86, 1.14);
    o[`arm${q}.x`] = X(0, sg(q) * m.shS) + (V.base === 'side' ? (q === V.near ? -1.5 : 2) : 0); o[`arm${q}.y`] = (-m.T + m.shY) * tk - P.sh; o[`arm${q}.rotation`] = A.rot - T; o[`arm${q}.a.scaleY`] = A.k; o[`fore${q}.y`] = o[`arm${q}.elbow.y`] = m.AU[q] * A.k; o[`arm${q}.shoulder.rotation`] = T - A.rot; o[`fore${q}.rotation`] = E.rot - A.rot; o[`fore${q}.a.scaleY`] = E.k;
    o[`hand${q}.y`] = m.AD[q] * E.k; o[`hand${q}.rotation`] = P[`h${q}r`] * (V.base === 'back' ? -1 : 1) * (V.base === 'front' || V.base === 'back' ? -sg(q) : 1); o[`hand${q}.hand`] = P[`h${q}s`]; o[`hand${q}.scaleX`] = hz; o[`hand${q}.scaleY`] = hz;
  }
  // rosto
  if (V.base !== 'back') {
    o['face.x'] = V.base === 'side' ? 0 : P.hw * 0.2; o['face.y'] = P.hp * Math.max(0, c) * 0.2; o['mouth.viseme'] = P.mo;
    for (const q of V.base === 'side' ? [V.near] : SIDES) {
      const inn = q === (V.base === 'front' ? 'R' : V.near) ? 1 : -1; let ld = P.ld; if (r.parts.eyes === 'sono') ld = Math.max(ld, 0.52);
      o[`brow${q}.y`] = -P.by; o[`brow${q}.rotation`] = P.bt * inn; o[`eye${q}.scaleY`] = P.eo; o[`eye${q}.eye`] = P.em; o[`iris${q}.x`] = P.lx * 2.6 * (V.base === 'side' ? 0.6 : 1); o[`iris${q}.y`] = P.ly * 3.2;
      o[`lid${q}.opacity`] = ld > 0.04 ? 1 : 0; o[`lid${q}.y`] = -(1 - ld) * 12.5; o[`lid${q}.rotation`] = P.lt * inn; o[`tear${q}.opacity`] = P.te > 0.02 && P.te < 0.98 ? 1 : 0; o[`tear${q}.y`] = P.te * 27;
    }
  }
  const spread = Math.abs(P.fRf - P.fLf) * Math.abs(sp) + (Math.abs(P.fRo) + Math.abs(P.fLo)) * 0.012 + Math.abs(P.fRu - P.fLu) * 0.3;
  o['skirt.scaleX'] = (1 + spread * 0.42) * lerp(1, V.base === 'side' ? 0.62 : V.base === 'q' ? 0.84 : 1.16, P.si); o['skirt.scaleY'] = lerp(1, V.base === 'side' ? 0.98 : 0.62, P.si); o['skirt.rotation'] = -P.si * 80 * Math.abs(sp) + T * 0.2;
  o['shadow.scaleX'] = clamp(1 - P.air * 0.4 + spread * 0.18, 0.4, 1.4); o['shadow.x'] = hx * 0.7; o['seat.opacity'] = P.se > 0.5 ? 1 : 0; o['rig.scaleY'] = 1 + P.sq * 0.42; o['rig.scaleX'] = (1 - P.sq * 0.26) * fl; /* as vistas opostas são espelhadas pelo próprio grupo */ o['fx.opacity'] = P.fx > 0.04 ? 1 : 0; o['fx.scaleX'] = o['fx.scaleY'] = 0.55 + P.fx * 0.55;
  return o;
}

// ───────────── ações ─────────────
export interface ActDef { id: ActionId; n: string; dur: number; icon: string; kf: number[]; ch: Partial<Record<Chan, KF[]>>; /** canais que a intensidade não altera */ fixed?: Chan[]; /** gestos redesenhados para um ângulo, quando a projeção direta taparia o rosto */ vch?: Partial<Record<'front' | 'q' | 'side' | 'back', Partial<Record<Chan, KF[]>>>>; pose?: (t: number, k: number) => Partial<Pose>; /** quadro da pose em que fica quando não repete */ stay?: number; /** passada por ciclo, em pernas */ advance?: (k: number) => number; hint: string }
const every = (n: number, step: number) => Array.from({ length: Math.floor(n / step) + 1 }, (_, i) => i * step);
const TAU = Math.PI * 2, wrap = (v: number) => ((v % 1) + 1) % 1, sm = (t: number) => t * t * (3 - 2 * t);
const blink = (...f: number[]): KF[] => [[0, 0], ...f.flatMap((x): KF[] => [[x, 1], [x + 3, 0]])];
const squint = (...f: number[]): KF[] => [[0, 1], ...f.flatMap((x): KF[] => [[x - 2, 1], [x - 1, 0.42], [x + 3, 0.5], [x + 5, 1]])];
/** Caminho do pé num ciclo: apoio linear (não escorrega) e balanço em arco. */
function foot(ph: number, S: number, stance: number, lift: number, run: boolean) {
  ph = wrap(ph); if (ph < stance) { const u = ph / stance; return { f: lerp(S, -S, u), u: 0, p: run ? (u < 0.18 ? lerp(6, 0, u / 0.18) : u > 0.5 ? lerp(0, -58, sm((u - 0.5) / 0.5)) : 0) : u < 0.16 ? lerp(20, 0, u / 0.16) : u > 0.62 ? lerp(0, -34, sm((u - 0.62) / 0.38)) : 0 }; }
  const u = (ph - stance) / (1 - stance), e = sm(u); return { f: lerp(-S, S, run ? lerp(u, e, 0.6) : e), u: Math.sin(Math.PI * Math.pow(u, run ? 0.72 : 0.8)) * lift, p: run ? lerp(-58, 6, sm(clamp(u * 1.15, 0, 1))) - Math.sin(Math.PI * u) * 34 : lerp(-34, 20, sm(clamp(u * 1.1, 0, 1))) - Math.sin(Math.PI * u) * 14 };
}
const stride = (k: number, run: boolean) => (run ? 0.56 : 0.35) * clamp(0.55 + 0.45 * k, 0.45, 1.35);
export const ACTIONS: ActDef[] = [
  { id: 'idle', n: 'Parado', icon: 'chars', dur: 96, hint: 'Respira, muda o peso e olha em volta', kf: [0, 8, 16, 24, 32, 40, 48, 56, 64, 72, 80, 88, 96], ch: {
    br: [[0, 0], [22, 1], [48, 0], [70, 1], [96, 0]], sh: [[0, 0], [24, 1.6], [48, 0], [72, 1.6], [96, 0]], hy: [[0, 0.002], [24, 0.005], [48, 0.002], [72, 0.005], [96, 0.002]], hs: [[0, 0], [30, 2.4], [52, 2], [78, -2.2], [96, 0]], roll: [[0, 0], [30, -1.4], [52, -1.2], [78, 1.3], [96, 0]], hr: [[0, 0], [30, 2.4], [78, -2.4], [96, 0]],
    hq: [[0, 0], [34, 3.4], [54, 2.8], [80, -2.6], [96, 0]], hp: [[0, 0], [24, -1.6], [48, 0.6], [72, -1.6], [96, 0]], hw: [[0, 0], [34, 6], [54, 5], [70, -8], [84, -7], [96, 0]], lx: [[0, 0], [30, 0], [34, 0.8], [56, 0.8], [62, -0.9], [84, -0.9], [90, 0], [96, 0]], ly: [[0, 0], [96, 0]],
    aRp: [[0, -4], [26, -1], [50, -4], [74, -1], [96, -4]], aRb: [[0, 13], [28, 15], [52, 13], [76, 15], [96, 13]], eRp: [[0, 12], [30, 17], [54, 12], [78, 17], [96, 12]], aLp: [[0, -4], [28, -1], [52, -4], [76, -1], [96, -4]], aLb: [[0, 13], [30, 15], [54, 13], [78, 15], [96, 13]], eLp: [[0, 12], [32, 17], [56, 12], [80, 17], [96, 12]], hRr: [[0, 0], [34, 4], [60, 0], [96, 0]], hLr: [[0, 0], [38, 4], [64, 0], [96, 0]],
    em: blink(20, 60, 66), eo: squint(20, 60), by: [[0, 0], [34, 1.6], [56, 1], [66, 0], [96, 0]] } },
  { id: 'walk', n: 'Andar', icon: 'route', dur: 24, hint: 'Passada com os pés presos ao chão', kf: every(24, 2), advance: (k) => stride(k, false) * 4, ch: { em: [[0, 0]], mo: [[0, 0]] }, pose: (t, k) => {
    const p = t / 24, S = stride(k, false), R = foot(p, S, 0.5, 0.17 * clamp(k, 0.5, 1.5), false), L = foot(p + 0.5, S, 0.5, 0.17 * clamp(k, 0.5, 1.5), false), c = Math.cos(TAU * p), s2 = Math.cos(TAU * 2 * (p - 0.07)), a = 25 * k, lag = Math.cos(TAU * (p - 0.06));
    return { fRf: R.f, fRu: R.u, fRp: R.p, fLf: L.f, fLu: L.u, fLp: L.p, hy: 0.055 + S * 0.09 + s2 * 0.026 * k, hs: Math.sin(TAU * p) * -2.6 * k, hr: -Math.sin(TAU * p) * 4 * k, roll: Math.sin(TAU * p) * 2.6 * k, lean: 4 + 2 * k - s2 * 1.2, hp: 1 + Math.cos(TAU * 2 * (p - 0.16)) * 2 * k, hq: -Math.sin(TAU * p) * 2 * k, sh: -Math.cos(TAU * 2 * (p - 0.12)) * 1.3 * k,
      aRp: -c * a - 2, eRp: -lag * a * 1.05 + 20 + 9 * k, aRb: 11, eRb: 2, aLp: c * a - 2, eLp: lag * a * 1.05 + 20 + 9 * k, aLb: 11, eLb: 2, hRr: -Math.cos(TAU * (p - 0.12)) * 9 * k, hLr: Math.cos(TAU * (p - 0.12)) * 9 * k, by: 0.6 };
  } },
  { id: 'run', n: 'Correr', icon: 'stepF', dur: 16, hint: 'Corrida com fase no ar e impulso', kf: every(16, 2), advance: (k) => stride(k, true) * 2 / 0.36, ch: { em: [[0, 0]], hRs: [[0, 2]], hLs: [[0, 2]], mo: [[0, 0]] }, pose: (t, k) => {
    const p = t / 16, S = stride(k, true), st = 0.36, R = foot(p, S, st, 0.56, true), L = foot(p + 0.5, S, st, 0.56, true), c = Math.cos(TAU * (p - 0.04)), b2 = Math.cos(TAU * 2 * (p - 0.17)), a = 46 * clamp(0.5 + k * 0.5, 0.6, 1.4);
    return { fRf: R.f - 0.06, fRu: R.u, fRp: R.p, fLf: L.f - 0.06, fLu: L.u, fLp: L.p, hy: 0.1 + b2 * 0.05, air: Math.max(0, -b2) * 0.13 * k, hs: Math.sin(TAU * p) * -1.8, hr: -Math.sin(TAU * p) * 5, roll: Math.sin(TAU * p) * 3.4 * k, lean: 13 + 5 * k + b2 * 2, hp: -4 + Math.cos(TAU * 2 * (p - 0.27)) * 3, hq: -Math.sin(TAU * p) * 2.6, sh: 2 - Math.cos(TAU * 2 * (p - 0.24)) * 1.8,
      aRp: -c * a - 14, eRp: -c * a * 0.8 + 74, aRb: 13, eRb: -6, aLp: c * a - 14, eLp: c * a * 0.8 + 74, aLb: 13, eLb: -6, bt: 6, by: 0.4, sq: -b2 * 0.12 * k };
  } },
  { id: 'jump', n: 'Saltar', icon: 'up', dur: 48, hint: 'Antecipação, voo e queda amortecida', vch: {
    side: { aRp: [[0, -4], [8, -58], [10, -40], [14, 92], [21, 100], [27, 66], [33, -30], [40, 6], [48, -4]], eRp: [[0, 12], [8, -30], [10, 0], [14, 108], [21, 118], [27, 92], [33, 24], [40, 22], [48, 12]], aLp: [[0, -4], [8, -58], [10, -40], [14, 104], [21, 112], [27, 74], [33, -30], [40, 6], [48, -4]], eLp: [[0, 12], [8, -30], [10, 0], [14, 120], [21, 130], [27, 100], [33, 24], [40, 22], [48, 12]] },
    q: { aRp: [[0, -4], [8, -58], [10, -40], [14, 24], [21, 28], [27, 20], [33, -30], [40, 6], [48, -4]], aRb: [[0, 13], [8, 14], [14, 104], [21, 112], [28, 70], [33, 22], [48, 13]], eRp: [[0, 12], [8, -30], [10, 0], [14, 20], [21, 24], [27, 40], [33, 24], [40, 22], [48, 12]], eRb: [[0, 8], [14, 128], [21, 138], [28, 80], [33, 10], [48, 8]] } }, kf: [0, 4, 8, 10, 12, 14, 17, 20, 23, 26, 29, 31, 33, 35, 38, 42, 48], fixed: ['em', 'mo'], ch: {
    hy: [[0, 0], [8, 0.34], [10, 0.32], [12, 0.02], [14, -0.004], [20, 0.12], [28, 0.02], [30, 0.04], [33, 0.36], [36, 0.3], [41, 0.0], [48, 0]], hf: [[0, 0], [8, -0.14], [12, 0.02], [20, 0], [30, 0], [33, -0.13], [41, 0], [48, 0]], air: [[0, 0], [12, 0], [14, 0.2], [17, 0.5], [21, 0.66], [25, 0.5], [28, 0.2], [30, 0], [48, 0]], sq: [[0, 0], [8, -0.16], [12, 0.3], [16, 0.2], [21, 0], [27, 0.2], [30, 0.1], [33, -0.3], [38, 0.07], [42, 0], [48, 0]],
    lean: [[0, 1.5], [8, 30], [12, -4], [20, 8], [28, 4], [33, 28], [40, -2], [48, 1.5]], hp: [[0, 0], [8, 6], [10, -14], [14, -16], [21, 2], [28, 12], [33, 14], [40, -4], [48, 0]],
    aRp: [[0, -4], [8, -58], [10, -40], [14, 120], [21, 128], [27, 70], [33, -30], [40, 6], [48, -4]], aRb: [[0, 13], [8, 14], [14, 30], [21, 42], [28, 40], [33, 22], [48, 13]], eRp: [[0, 12], [8, -30], [10, 0], [14, 146], [21, 152], [27, 104], [33, 24], [40, 22], [48, 12]], eRb: [[0, 8], [14, 16], [21, 30], [33, 10], [48, 8]],
    aLp: [[0, -4], [8, -58], [10, -40], [14, 120], [21, 128], [27, 70], [33, -30], [40, 6], [48, -4]], aLb: [[0, 13], [8, 14], [14, 30], [21, 42], [28, 40], [33, 22], [48, 13]], eLp: [[0, 12], [8, -30], [10, 0], [14, 146], [21, 152], [27, 104], [33, 24], [40, 22], [48, 12]], eLb: [[0, 8], [14, 16], [21, 30], [33, 10], [48, 8]],
    fRu: [[0, 0], [13, 0], [17, 0.08], [21, 0.3], [26, 0.1], [30, 0], [48, 0]], fLu: [[0, 0], [13, 0], [17, 0.16], [21, 0.42], [26, 0.12], [30, 0], [48, 0]], fRf: [[0, 0], [14, -0.06], [21, -0.16], [27, 0.04], [30, 0], [48, 0]], fLf: [[0, 0], [14, -0.02], [21, 0.12], [27, 0.05], [30, 0], [48, 0]], fRp: [[0, 0], [9, 0], [13, -48], [21, -30], [28, -8], [31, 0], [48, 0]], fLp: [[0, 0], [9, 0], [13, -48], [21, -12], [28, -8], [31, 0], [48, 0]],
    fRo: [[0, 0], [33, 3], [48, 0]], fLo: [[0, 0], [33, 3], [48, 0]], hRs: [[0, 0], [8, 2], [13, 1], [30, 0]], hLs: [[0, 0], [8, 2], [13, 1], [30, 0]], mo: [[0, 0], [7, 6], [13, 9], [30, 4], [36, 0]], em: [[0, 0], [31, 1], [35, 0]], by: [[0, 0], [8, -2], [14, 5], [26, 4], [32, -1], [42, 0], [48, 0]], bt: [[0, 0], [8, 12], [13, 0], [31, 8], [40, 0], [48, 0]], ly: [[0, 0], [9, -0.8], [18, -0.4], [26, 0.9], [38, 0], [48, 0]] } },
  { id: 'sit', n: 'Sentar', icon: 'down', dur: 120, stay: 86, hint: 'Senta-se, descansa e volta a levantar-se', kf: [0, 5, 10, 14, 18, 22, 26, 30, 36, 44, 52, 60, 68, 76, 86, 92, 97, 102, 107, 112, 120], fixed: ['si', 'se', 'hf', 'hy', 'em', 'mo', 'fRf', 'fLf'], ch: {
    se: [[0, 1], [120, 1]], si: [[0, 0], [6, 0.02], [14, 0.42], [21, 1], [92, 1], [98, 0.72], [106, 0.06], [110, 0], [120, 0]], hy: [[0, 0], [6, 0.03], [20, 0], [22, 0.12], [27, -0.03], [32, 0], [92, 0], [106, 0.06], [112, 0], [120, 0]], fRf: [[0, 0], [120, 0]], fLf: [[0, 0], [120, 0]],
    lean: [[0, 1.5], [7, 14], [15, 34], [21, 20], [28, -5], [36, 1], [60, 3], [86, 1], [90, 8], [97, 36], [106, 12], [112, -2], [120, 1.5]], hp: [[0, 0], [5, 12], [15, 0], [22, 10], [30, -5], [40, 2], [60, 0], [86, 1], [97, -10], [110, 0], [120, 0]], hw: [[0, 0], [5, 10], [14, 4], [40, -8], [56, 8], [74, 0], [120, 0]], hq: [[0, 0], [5, 5], [18, 0], [44, 5], [62, -5], [80, 0], [120, 0]],
    aRp: [[0, -4], [10, -26], [18, -34], [26, 24], [34, 30], [86, 30], [94, 6], [102, 26], [112, -6], [120, -4]], aRb: [[0, 13], [18, 20], [28, 12], [86, 12], [100, 18], [120, 13]], eRp: [[0, 12], [10, -8], [18, -12], [27, 60], [36, 66], [60, 63], [86, 66], [95, 54], [104, 36], [120, 12]], eRb: [[0, 8], [28, -6], [86, -6], [120, 8]], hRr: [[0, 0], [30, -26], [86, -26], [100, -8], [120, 0]],
    aLp: [[0, -4], [10, -26], [18, -34], [26, 24], [34, 30], [86, 30], [94, 6], [102, 26], [112, -6], [120, -4]], aLb: [[0, 13], [18, 20], [28, 12], [86, 12], [100, 18], [120, 13]], eLp: [[0, 12], [10, -8], [18, -12], [27, 60], [36, 66], [60, 63], [86, 66], [95, 54], [104, 36], [120, 12]], eLb: [[0, 8], [28, -6], [86, -6], [120, 8]], hLr: [[0, 0], [30, -26], [86, -26], [100, -8], [120, 0]],
    br: [[0, 0], [36, 0], [48, 1], [60, 0], [72, 1], [86, 0], [120, 0]], sh: [[0, 0], [22, -2], [30, 1], [48, 1.6], [60, 0], [72, 1.6], [86, 0], [120, 0]], sq: [[0, 0], [20, 0.06], [23, -0.12], [28, 0.04], [33, 0], [120, 0]], fRo: [[0, 0], [6, 2], [22, 9], [86, 9], [104, 3], [120, 0]], fLo: [[0, 0], [6, 2], [22, 9], [86, 9], [104, 3], [120, 0]], fRp: [[0, 0], [16, 0], [21, 16], [26, 0], [60, 0], [66, 14], [72, 0], [120, 0]], fLp: [[0, 0], [16, 0], [22, 14], [27, 0], [120, 0]],
    em: blink(24, 50, 80, 98), eo: squint(24, 50, 80), mo: [[0, 0], [21, 4], [27, 0]], lx: [[0, 0], [4, -0.8], [14, 0], [40, -0.8], [54, 0.8], [74, 0], [120, 0]], ly: [[0, 0], [5, 0.8], [18, 0.4], [30, 0], [120, 0]], by: [[0, 0], [8, 2], [22, 3], [32, 0], [120, 0]] } },
  { id: 'wave', n: 'Acenar', icon: 'hand', dur: 72, hint: 'Levanta o braço, acena e volta ao repouso', vch: { side: { aRp: [[0, -4], [4, -14], [12, 98], [54, 96], [64, 22], [72, -4]], aRb: [[0, 13], [72, 13]], eRp: [[0, 12], [4, 4], [12, 136], [18, 160], [24, 112], [30, 162], [36, 112], [42, 162], [48, 114], [54, 142], [64, 40], [72, 12]], eRb: [[0, 8], [72, 8]] } }, kf: [0, 3, 6, 9, 12, 15, 18, 21, 24, 27, 30, 33, 36, 39, 42, 45, 48, 51, 54, 57, 60, 63, 66, 72], ch: {
    aRp: [[0, -4], [4, -12], [12, 22], [54, 22], [64, 4], [72, -4]], aRb: [[0, 13], [4, 8], [12, 112], [16, 106], [54, 108], [64, 24], [72, 13]], eRp: [[0, 12], [4, 10], [12, 10], [54, 10], [66, 18], [72, 12]], eRb: [[0, 8], [4, 2], [12, 152], [18, 178], [24, 130], [30, 180], [36, 130], [42, 180], [48, 132], [54, 158], [64, 40], [72, 8]], hRr: [[0, 0], [12, 8], [18, -18], [24, 18], [30, -18], [36, 18], [42, -18], [48, 18], [54, 0], [72, 0]],
    aLp: [[0, -4], [14, -8], [56, -8], [72, -4]], aLb: [[0, 13], [14, 18], [56, 18], [72, 13]], eLp: [[0, 12], [16, 18], [56, 18], [72, 12]], roll: [[0, 0], [4, -2], [14, 5], [54, 4.4], [68, -0.6], [72, 0]], hq: [[0, 0], [6, 2], [16, -9], [28, -6], [40, -9.5], [54, -7], [72, 0]], hs: [[0, 0], [14, 3], [54, 3], [72, 0]], hr: [[0, 0], [14, 3], [54, 3], [72, 0]], hy: [[0, 0], [4, 0.035], [13, -0.004], [24, 0.012], [36, 0], [48, 0.012], [64, 0.02], [72, 0]], fRp: [[0, 0], [14, -14], [54, -14], [66, 0], [72, 0]], fRu: [[0, 0], [72, 0]], sh: [[0, 0], [13, 3], [54, 2.4], [70, 0], [72, 0]], sq: [[0, 0], [4, -0.05], [12, 0.07], [20, 0], [72, 0]],
    hRs: [[0, 0], [9, 1], [62, 0]], mo: [[0, 0], [8, 9], [56, 0]], em: [[0, 0], [14, 2], [44, 0]], by: [[0, 0], [10, 5], [52, 4], [66, 0], [72, 0]], eo: [[0, 1], [72, 1]] } },
  { id: 'happy', n: 'Alegre', icon: 'sparkle', dur: 48, hint: 'Festeja aos pulos, de braços no ar', vch: { side: { aRp: [[0, 52], [5, 30], [10, 104], [16, 108], [21, 60], [24, 52], [29, 30], [34, 104], [40, 108], [48, 52]], aRb: [[0, 12], [48, 12]], eRp: [[0, 128], [5, 112], [10, 134], [16, 140], [21, 132], [24, 128], [29, 112], [34, 134], [40, 140], [48, 128]], eRb: [[0, 8], [48, 8]], aLp: [[0, 60], [5, 38], [10, 112], [16, 116], [21, 68], [24, 60], [29, 38], [34, 112], [40, 116], [48, 60]], aLb: [[0, 12], [48, 12]], eLp: [[0, 136], [5, 120], [10, 142], [16, 148], [21, 140], [24, 136], [29, 120], [34, 142], [40, 148], [48, 136]], eLb: [[0, 8], [48, 8]] } }, kf: [0, 3, 6, 8, 10, 12, 14, 16, 18, 21, 24, 27, 30, 32, 34, 36, 38, 40, 42, 45, 48], ch: {
    hy: [[0, 0.2], [4, 0.23], [8, 0], [12, 0.03], [16, 0.02], [19, 0.2], [24, 0.2], [28, 0.23], [32, 0], [36, 0.03], [40, 0.02], [43, 0.2], [48, 0.2]], air: [[0, 0], [7, 0], [9, 0.12], [12, 0.27], [15, 0.12], [17, 0], [31, 0], [33, 0.12], [36, 0.27], [39, 0.12], [41, 0], [48, 0]], sq: [[0, -0.12], [4, -0.14], [8, 0.18], [12, 0.05], [16, 0.12], [19, -0.16], [24, -0.12], [28, -0.14], [32, 0.18], [36, 0.05], [40, 0.12], [43, -0.16], [48, -0.12]],
    lean: [[0, 8], [5, 10], [9, -5], [13, -3], [19, 8], [24, 8], [29, 10], [33, -5], [37, -3], [43, 8], [48, 8]], roll: [[0, 0], [12, 5], [24, 0], [36, -5], [48, 0]], hq: [[0, 0], [12, 8], [24, 0], [36, -8], [48, 0]], hp: [[0, 2], [5, 6], [11, -10], [19, 5], [24, 2], [29, 6], [35, -10], [43, 5], [48, 2]],
    aRp: [[0, 12], [5, 4], [10, 20], [16, 18], [21, 12], [24, 12], [29, 4], [34, 20], [40, 18], [48, 12]], aRb: [[0, 78], [5, 56], [10, 138], [15, 142], [20, 88], [24, 78], [29, 56], [34, 138], [39, 142], [44, 88], [48, 78]], eRp: [[0, 26], [10, 14], [24, 26], [34, 14], [48, 26]], eRb: [[0, 150], [5, 128], [10, 166], [16, 174], [20, 160], [24, 150], [29, 128], [34, 166], [40, 174], [48, 150]],
    aLp: [[0, 12], [5, 4], [10, 20], [16, 18], [21, 12], [24, 12], [29, 4], [34, 20], [40, 18], [48, 12]], aLb: [[0, 78], [5, 56], [10, 138], [15, 142], [20, 88], [24, 78], [29, 56], [34, 138], [39, 142], [44, 88], [48, 78]], eLp: [[0, 26], [10, 14], [24, 26], [34, 14], [48, 26]], eLb: [[0, 150], [5, 128], [10, 166], [16, 174], [20, 160], [24, 150], [29, 128], [34, 166], [40, 174], [48, 150]],
    fRu: [[0, 0], [8, 0], [12, 0.12], [16, 0], [32, 0], [36, 0.3], [40, 0], [48, 0]], fLu: [[0, 0], [8, 0], [12, 0.3], [16, 0], [32, 0], [36, 0.12], [40, 0], [48, 0]], fRf: [[0, 0], [32, 0], [36, -0.14], [41, 0], [48, 0]], fLf: [[0, 0], [8, 0], [12, -0.14], [17, 0], [48, 0]], fRp: [[0, 0], [6, 0], [9, -38], [13, -26], [18, 0], [30, 0], [33, -38], [37, -34], [42, 0], [48, 0]], fLp: [[0, 0], [6, 0], [9, -38], [13, -34], [18, 0], [30, 0], [33, -38], [37, -26], [42, 0], [48, 0]],
    sh: [[0, 1], [11, 4], [20, 0], [24, 1], [35, 4], [44, 0], [48, 1]], hRs: [[0, 2], [8, 1], [20, 2], [32, 1], [44, 2]], hLs: [[0, 2], [8, 1], [20, 2], [32, 1], [44, 2]], mo: [[0, 9]], em: [[0, 2]], by: [[0, 3], [11, 7], [21, 3], [35, 7], [48, 3]] } },
  { id: 'sad', n: 'Triste', icon: 'chevD', dur: 120, hint: 'Ombros caídos, suspiro, soluços e lágrimas', kf: [0, 8, 16, 24, 32, 40, 48, 54, 60, 66, 69, 72, 75, 78, 81, 84, 90, 98, 106, 114, 120], ch: {
    lean: [[0, 15], [30, 10], [50, 18], [66, 16], [69, 13], [72, 17], [75, 13], [78, 17], [84, 15], [120, 15]], hp: [[0, 27], [26, 18], [34, 17], [52, 31], [66, 29], [69, 25], [72, 30], [75, 25], [78, 30], [90, 27], [120, 27]], hq: [[0, 0], [40, 0], [56, 5], [62, -5], [68, 4], [80, 0], [100, -3], [120, 0]], hw: [[0, 0], [52, 0], [57, 8], [62, -8], [67, 6], [74, 0], [120, 0]],
    sh: [[0, -4], [28, 3], [34, 3], [52, -5], [66, -4], [69, 0.6], [72, -4.4], [75, 0.6], [78, -4.4], [84, -4], [120, -4]], br: [[0, 0], [30, 1.8], [35, 1.7], [54, -0.6], [70, 0], [96, 0.6], [120, 0]], hy: [[0, 0.055], [30, 0.03], [54, 0.08], [69, 0.055], [72, 0.075], [75, 0.055], [78, 0.075], [120, 0.055]], hf: [[0, -0.05], [54, -0.07], [120, -0.05]],
    aRp: [[0, 14], [30, 9], [54, 19], [84, 15], [120, 14]], aRb: [[0, 5], [30, 8], [54, 3], [120, 5]], eRp: [[0, 22], [30, 17], [54, 28], [84, 24], [120, 22]], eRb: [[0, -4], [120, -4]], aLp: [[0, 14], [32, 9], [56, 19], [86, 15], [120, 14]], aLb: [[0, 5], [32, 8], [56, 3], [120, 5]], eLp: [[0, 22], [32, 17], [56, 28], [86, 24], [120, 22]], eLb: [[0, -4], [120, -4]], hRr: [[0, 6], [120, 6]], hLr: [[0, 6], [120, 6]],
    fRo: [[0, -2.5], [120, -2.5]], fLo: [[0, -2.5], [120, -2.5]], ld: [[0, 0.5], [30, 0.36], [54, 0.62], [120, 0.5]], lt: [[0, -11], [120, -11]], bt: [[0, -17], [30, -21], [54, -15], [70, -22], [120, -17]], by: [[0, 2.4], [30, 4], [54, 1.6], [70, 3.6], [120, 2.4]], ly: [[0, 0.75], [26, 0.3], [54, 0.9], [120, 0.75]], lx: [[0, 0], [54, 0], [58, 0.5], [63, -0.5], [70, 0], [120, 0]], em: [[0, 0], [16, 1], [19, 0], [66, 1], [82, 0], [104, 1], [107, 0]], mo: [[0, 10], [28, 5], [38, 10]], te: [[0, 0], [62, 0], [66, 0.05], [92, 0.99], [93, 0], [120, 0]] } },
  { id: 'angry', n: 'Raiva', icon: 'warn', dur: 72, hint: 'Punhos cerrados, treme e bate o pé', kf: [...every(72, 2)], fixed: ['em', 'mo'], ch: {
    lean: [[0, 9], [20, 12], [26, -4], [31, 20], [36, 14], [52, 8], [72, 9]], hp: [[0, 7], [20, 9], [26, -9], [31, 16], [38, 6], [44, 8], [72, 7]], hq: [[0, 0], [38, 0], [42, 6], [47, -6], [52, 5], [57, -4], [62, 0], [72, 0]], hw: [[0, 0], [38, 0], [42, 9], [47, -9], [52, 8], [57, -6], [62, 0], [72, 0]], hs: [[0, 0], [22, 4], [28, 4], [34, 0], [72, 0]], roll: [[0, 0], [22, -3], [28, -4], [34, 1], [72, 0]],
    sh: [[0, 4], [20, 5.5], [26, 6.5], [31, 1], [38, 4], [72, 4]], hy: [[0, 0.06], [20, 0.075], [26, 0.02], [31, 0.13], [38, 0.065], [72, 0.06]], sq: [[0, 0], [26, 0.07], [31, -0.13], [36, 0.03], [42, 0], [72, 0]], br: [[0, 0], [20, 1.6], [31, -0.6], [50, 1], [72, 0]],
    aRp: [[0, -20], [20, -26], [26, 10], [31, -30], [40, -20], [72, -20]], aRb: [[0, 27], [20, 32], [26, 42], [31, 24], [40, 28], [72, 27]], eRp: [[0, 38], [20, 34], [26, 74], [31, 18], [40, 38], [72, 38]], eRb: [[0, -6], [26, 8], [31, 6], [72, -6]], aLp: [[0, -20], [20, -26], [26, 10], [31, -30], [40, -20], [72, -20]], aLb: [[0, 27], [20, 32], [26, 42], [31, 24], [40, 28], [72, 27]], eLp: [[0, 38], [20, 34], [26, 74], [31, 18], [40, 38], [72, 38]], eLb: [[0, -6], [26, 8], [31, 6], [72, -6]],
    fRo: [[0, 5], [72, 5]], fLo: [[0, 5], [72, 5]], fRu: [[0, 0], [20, 0], [26, 0.36], [31, 0], [72, 0]], fRf: [[0, 0], [20, 0], [26, 0.2], [31, 0.03], [72, 0]], fRp: [[0, 0], [20, 0], [26, 14], [31, 0], [72, 0]], hRs: [[0, 2]], hLs: [[0, 2]], mo: [[0, 11], [24, 1], [38, 11], [48, 2], [58, 11]], bt: [[0, 21], [20, 24], [31, 27], [50, 22], [72, 21]], by: [[0, -3.4], [26, -1.6], [31, -4.4], [72, -3.4]], ld: [[0, 0.34], [31, 0.42], [72, 0.34]], lt: [[0, 13], [72, 13]], em: blink(12, 64), fx: [[0, 0.5], [6, 0.9], [12, 0.5], [18, 0.9], [26, 0.6], [32, 1.15], [40, 0.6], [48, 0.95], [56, 0.55], [64, 0.9], [72, 0.5]] }, pose: (t, k) => { const w = Math.sin((t / 72) * TAU * 18) * 0.75 * k; return { hf: w * 0.006, lx: 0, hRr: w * 3, hLr: -w * 3 }; } },
  { id: 'talk', n: 'Falar', icon: 'audio', dur: 120, hint: 'Doze formas de boca, gestos e acenos de cabeça', kf: [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100, 105, 110, 115, 120], ch: {
    mo: ([6, 1, 1, 3, 2, 7, 4, 4, 8, 2, 6, 5, 4, 0, 0, 6, 1, 3, 8, 1, 1, 7, 2, 3, 5, 4, 6, 9, 9, 0, 0, 3, 2, 8, 1, 6, 4, 5, 2, 0] as number[]).map((v, i): KF => [i * 3, v]),
    hp: [[0, 0], [6, 5], [12, -2], [22, 3], [30, -3], [38, 1], [48, 6], [56, -3], [68, 2], [78, -5], [88, 1], [96, 5], [106, -1], [120, 0]], hq: [[0, 0], [18, 5], [38, 2], [52, -5], [74, -3], [84, 4], [104, 2], [120, 0]], hw: [[0, 0], [20, 5], [44, -4], [66, 4], [90, -4], [120, 0]], lean: [[0, 1.5], [14, 4.5], [36, 1], [50, 5], [72, 0], [94, 4], [120, 1.5]], roll: [[0, 0], [16, 2], [52, -2.4], [84, 1.6], [120, 0]], hs: [[0, 0], [18, 1.6], [54, -2], [88, 1.4], [120, 0]], hy: [[0, 0.01], [14, 0.02], [36, 0.004], [50, 0.024], [74, 0.004], [96, 0.02], [120, 0.01]], br: [[0, 0], [36, 0.8], [48, 0], [76, 0.9], [90, 0], [120, 0]], sh: [[0, 0], [14, 1.6], [36, 0], [78, 3], [88, 0.4], [120, 0]],
    aRp: [[0, -4], [6, -6], [16, 24], [30, 20], [42, 26], [56, -2], [72, -4], [82, 22], [94, 24], [108, 0], [120, -4]], aRb: [[0, 13], [16, 18], [30, 26], [42, 16], [56, 13], [74, 13], [82, 34], [94, 32], [108, 14], [120, 13]], eRp: [[0, 12], [6, 14], [16, 104], [22, 88], [30, 108], [36, 90], [42, 106], [56, 20], [72, 12], [82, 96], [90, 90], [96, 98], [108, 20], [120, 12]], eRb: [[0, 8], [16, 12], [30, 40], [42, 6], [56, 8], [72, 8], [82, 54], [96, 50], [108, 10], [120, 8]], hRr: [[0, 0], [16, -14], [24, 12], [32, -14], [42, 6], [56, 0], [82, -20], [96, -14], [108, 0], [120, 0]],
    aLp: [[0, -4], [40, -4], [50, 22], [66, 24], [76, 20], [82, 22], [94, 24], [108, 0], [120, -4]], aLb: [[0, 13], [40, 13], [50, 20], [66, 24], [82, 34], [94, 32], [108, 14], [120, 13]], eLp: [[0, 12], [40, 14], [50, 102], [58, 86], [66, 100], [74, 84], [82, 96], [96, 98], [108, 20], [120, 12]], eLb: [[0, 8], [50, 14], [66, 34], [82, 54], [96, 50], [108, 10], [120, 8]], hLr: [[0, 0], [50, -14], [58, 12], [66, -12], [82, -20], [96, -14], [108, 0], [120, 0]],
    hRs: [[0, 0], [12, 1], [34, 3], [50, 0], [79, 1], [102, 0]], hLs: [[0, 0], [46, 1], [102, 0]], em: blink(26, 64, 100), eo: squint(26, 64, 100), by: [[0, 0], [8, 3.4], [18, 0.6], [34, 4], [46, 0], [78, 5], [92, 1], [120, 0]], bt: [[0, 0], [48, 7], [60, 0], [120, 0]], lx: [[0, 0], [16, 0.5], [42, 0], [62, -0.5], [86, 0], [120, 0]], ly: [[0, 0], [120, 0]] } },
];
export const actionDef = (id: ActionId) => ACTIONS.find((a) => a.id === id) ?? ACTIONS[0];

type VB = 'front' | 'q' | 'side' | 'back';
const curves = new Map<string, Partial<Record<Chan, (t: number) => number>>>();
export function poseAt(a: ActDef, t: number, k: number, vb: VB = 'front'): Pose {
  let cv = curves.get(a.id + vb); if (!cv) { cv = {}; for (const [c, q] of Object.entries({ ...a.ch, ...a.vch?.[vb] }) as [Chan, KF[]][]) cv[c] = HOLD.has(c) ? (x) => { let v = q[0][1]; for (const [f, w] of q) if (f <= x + 1e-6) v = w; return v; } : curve(q, Math.abs(q[0][1] - q[q.length - 1][1]) < 1e-6); curves.set(a.id + vb, cv); }
  const P: Pose = { ...REST }; for (const c in cv) { const ch = c as Chan, v = cv[ch]!(t); P[ch] = HOLD.has(ch) || a.fixed?.includes(ch) || ch === 'si' || ch === 'se' || ch === 'te' || ch === 'eo' ? v : REST[ch] + (v - REST[ch]) * (['hy', 'air', 'hf'].includes(ch) ? clamp(k, 0.3, 1.45) : /^[ae]/.test(ch) ? clamp(0.35 + 0.65 * k, 0.4, 1.3) : k); }
  if (a.pose) Object.assign(P, a.pose(t, k));
  if (P.ld) P.ld = clamp(P.ld, 0, 0.72); return P;
}

// ───────────── trilhas ─────────────
export type PartTracks = Record<string, Track>; // «parte.propriedade» → trilha
export interface Baked { tracks: PartTracks; dur: number; /** duração de um ciclo */ span: number }
const DISCRETE = /\.(hand|eye|viseme|opacity)$/;
const REF: Record<string, number> = {}; for (const p of ['scaleX', 'scaleY', 'opacity']) REF[p] = 1;
const memo = new WeakMap<Recipe['parts'], Map<string, Baked>>();
/** Uma ação numa vista, do quadro 0 ao fim do ciclo. */
export function bake(r: Recipe, view: View, c: Clip, fps: number): Baked {
  const m = measure(r, view), key = [view, c.action, c.speed, c.power, fps, JSON.stringify(m), r.parts.hair, r.parts.eyes].join('|'), at = memo.get(r.parts) ?? new Map<string, Baked>(); memo.set(r.parts, at);
  let b = at.get(key);
  if (!b) {
    const a = actionDef(c.action), dur = Math.max(4, Math.round((a.dur * fps) / 24 / clamp(c.speed, 0.2, 4))), F = [...new Set(a.kf.map((f) => Math.round((f / a.dur) * dur)))].sort((x, y) => x - y), T = (f: number) => (f / dur) * a.dur, rest = project(r, m, view, REST);
    const rows = F.map((f) => project(r, m, view, poseAt(a, T(f), c.power, VIEWS[view].base))), hair = r.parts.hair !== 'careca' ? sway(r, m, view, a, c.power, dur, T) : null; if (hair) rows.forEach((q, i) => { q['hairB.rotation'] = hair[F[i]]; }), (rest['hairB.rotation'] = 0);
    const tracks: PartTracks = {};
    for (const k of Object.keys(rows[0])) {
      let v = rows.map((q) => q[k]); const base = rest[k] ?? 0;
      if (DISCRETE.test(k)) { // trocas de desenho: chaves «hold» nos quadros exatos da ação
        const all = Array.from({ length: dur + 1 }, (_, f) => project(r, m, view, poseAt(a, T(f), c.power, VIEWS[view].base))[k]), ks: Key[] = []; all.forEach((x, f) => { if (!f || x !== all[f - 1]) ks.push({ f, v: r3(x), i: 'hold' }); });
        if (ks.length === 1 && Math.abs(ks[0].v - base) < 1e-6) continue; if (ks.length > 1 && ks[ks.length - 1].f !== dur) ks.push({ f: dur, v: ks[ks.length - 1].v, i: 'hold' }); tracks[k] = { k: ks }; continue;
      }
      if (/rotation$/.test(k)) { v = v.slice(); for (let i = 0; i < v.length; i++) { const p = i ? v[i - 1] : base; while (v[i] - p > 180) v[i] -= 360; while (v[i] - p < -180) v[i] += 360; } }
      const lo = Math.min(...v), hi = Math.max(...v), tol = /scale/.test(k) ? 0.004 : 0.06;
      if (hi - lo < tol) { if (Math.abs(v[0] - base) < tol) continue; tracks[k] = { k: [{ f: 0, v: r3(v[0]), i: 'linear' }] }; continue; }
      tracks[k] = { k: smoothKeys(F, v, Math.abs(v[0] - v[v.length - 1]) < tol * 2) };
    }
    b = { tracks, dur, span: dur }; if (at.size > 160) at.clear(); at.set(key, b);
  }
  if (!c.keys) return b;
  const out = { ...b, tracks: { ...b.tracks } }, pre = view + '/';
  for (const [k, e] of Object.entries(c.keys)) if (k.startsWith(pre)) out.tracks[k.slice(pre.length)] = carry(e.k, e.b, out.tracks[k.slice(pre.length)]?.k ?? e.b, b.dur / (e.dur || b.dur));
  return out;
}
/** Leva um retoque para a trilha nova: o que a pessoa mudou soma-se ao que a ação passou a pedir. */
export function carry(mine: Key[], was: Key[], now: Key[], stretch = 1): Track {
  const B: Track = { k: was }, N: Track = { k: now }, used = new Set<number>();
  return { k: mine.map((k) => { const f = Math.max(0, Math.round(k.f * stretch)), a = was.length ? evalTrack(B, k.f) : undefined, n = now.length ? evalTrack(N, f) : undefined; return { ...k, f, v: typeof k.v === 'number' && typeof a === 'number' && typeof n === 'number' && k.i !== 'hold' ? r3(k.v + n - a) : k.v }; }).filter((k) => !used.has(k.f) && used.add(k.f)) };
}
/** Cabelo solto: uma mola presa à cabeça, com atraso e peso. */
function sway(r: Recipe, m: Meas, view: View, a: ActDef, k: number, dur: number, T: (f: number) => number): number[] {
  const n = dur, X: number[] = [], H: number[] = []; for (let f = 0; f <= n; f++) { const q = project(r, m, view, poseAt(a, T(f), k, VIEWS[view].base)), t = q['torso.rotation']; X.push(q['hips.x'] + Math.sin(t * RAD) * -q['head.y']); H.push(q['head.rotation'] + t); }
  const loop = Math.abs(X[0] - X[n]) < 0.5 && Math.abs(H[0] - H[n]) < 0.5, out = new Array(n + 1).fill(0); let v = 0, w = 0; const st = 24 / Math.max(8, dur / (a.dur / 24)), g = clamp(st, 0.4, 1.6);
  for (let pass = 0; pass < (loop ? 3 : 1); pass++) for (let f = 0; f <= n; f++) { const i = (j: number) => (loop ? X[((j % n) + n) % n] : X[clamp(j, 0, n)]), ax = i(f + 1) - 2 * i(f) + i(f - 1); w += (-(v + H[f] * 0.45) * 0.075 * g - w * 0.2 * g + ax * 0.9); v += w * g; out[f] = clamp(v, -26, 26); }
  const e = loop ? out[n] - out[0] : 0; return out.map((x, f) => x - (e * f) / n);
}
export function clipEnd(c: Clip, r: Recipe, fps: number): number { const b = bake(r, 'front', c, fps); return c.times ? endOf(c, b) : Infinity; }
const endOf = (c: Clip, b: Baked) => { const a = actionDef(c.action); return c.times === 1 && a.stay ? Math.round((a.stay / a.dur) * b.dur) : b.dur * Math.max(1, c.times); };

/** Todas as trilhas do personagem: «vista/parte» → propriedade → trilha. `facing`: vista em uso, para o deslocamento no cenário. */
export function compose(r: Recipe, fps: number, facing = 0, views: View[] = viewsOf(r)): Record<string, Record<string, Track>> {
  const out: Record<string, Record<string, Track>> = {}, cl = r.clips.length ? [...r.clips].sort((a, b) => a.at - b.at) : [], put = (part: string, prop: string, t: Track) => { (out[part] ??= {})[prop] = t; };
  if (!cl.length) return out; let shared: View | null = null;
  for (const v of views) {
    const bk = cl.map((c) => bake(r, v, c, fps)), m = measure(r, v), rest = project(r, m, v, REST), keys = new Set(bk.flatMap((b) => Object.keys(b.tracks)));
    for (const k of keys) {
      const i = k.lastIndexOf('.'), part = k.slice(0, i), prop = k.slice(i + 1); if (part === 'shadow' && shared && shared !== v) continue;
      const t = join(cl, bk, k, rest[k] ?? REF[prop] ?? 0); if (t) put(part === 'shadow' ? 'shadow' : part === 'rig' ? v : `${v}/${part}`, prop, t);
    }
    shared ??= v;
  }
  const V = VIEWS[viewByIndex(facing)], sp = Math.sin(V.psi * RAD), m = measure(r, viewByIndex(facing)), leg = Math.min(m.U.R + m.D.R, m.U.L + m.D.L), xs: KF[] = []; let x = 0;
  cl.forEach((c, i) => { const a = actionDef(c.action), b = bake(r, 'side', c, fps), end = i < cl.length - 1 ? cl[i + 1].at : c.at + (c.times ? endOf(c, b) : b.dur * 40); if (!c.travel || !a.advance || Math.abs(sp) < 0.2) { if (xs.length) xs.push([c.at, x], [end, x]); return; } xs.push([c.at, x]); x += ((a.advance(c.power) * leg * sp) / b.dur) * (end - c.at); xs.push([end, x]); });
  if (xs.length) put('root', 'x', { k: xs.filter(([f], i) => !i || f !== xs[i - 1][0]).map(([f, v]) => ({ f, v: r3(v), i: 'linear' as InterpT })) });
  return out;
}
/** Une os trechos de uma trilha. Nas passagens as duas ações continuam a mexer enquanto uma dá lugar à outra. */
function join(cl: Clip[], bk: Baked[], key: string, rest: number): Track | null {
  const src = bk.map((b) => b.tracks[key]), disc = DISCRETE.test(key), val = (i: number, f: number): number => { const t = src[i]; if (!t) return rest; const c = cl[i], b = bk[i], end = c.times ? endOf(c, b) : Infinity, l = Math.min(Math.max(0, f - c.at), end); return evalTrack({ k: t.k }, l >= end && end % b.dur === 0 ? b.dur : l % b.dur) ?? rest; };
  if (cl.length === 1 && cl[0].at === 0) { const t = src[0], c = cl[0], b = bk[0]; if (!t) return null; if (t.k.length === 1) return { k: t.k.map((k) => ({ ...k })) }; if (!c.times) return { k: t.k.map((k) => ({ ...k })), cycle: 'loop' }; return { k: repeat(t.k, b.dur, 0, endOf(c, b), disc, (f) => val(0, f)) }; }
  if (src.every((t) => !t)) return null; const out: Key[] = []; let loop: number | null = null;
  cl.forEach((c, i) => {
    const b = bk[i], next = cl[i + 1]?.at ?? Infinity, w = i || c.at ? Math.min(c.blend, Math.max(1, b.dur * 0.6), next - c.at - 1) : 0, a = c.at, end = Math.min(next, a + (c.times ? endOf(c, b) : Infinity)), last = i === cl.length - 1, prev = (f: number) => (i ? val(i - 1, f) : rest);
    if (w > 0) {
      if (disc) { const h = a + Math.round(w / 2); out.push({ f: h, v: val(i, h), i: 'hold' }); }
      else for (let s = 0; s <= 4; s++) { const f = Math.round(a + (w * s) / 4); if (out.length && out[out.length - 1].f >= f) continue; out.push({ f, v: r3(lerp(prev(f), val(i, f), sm((f - a) / w))), i: 'linear' }); }
    }
    const from = w > 0 ? a + w : a - 1, stop = Number.isFinite(end) ? end : a + b.dur * 2, t = src[i];
    if (t) for (const k of repeat(t.k, b.dur, a, stop - a, disc, (f) => val(i, f))) { if (k.f <= from || k.f >= next || (out.length && out[out.length - 1].f >= k.f)) continue; out.push(k); }
    else if (last && w <= 0) out.push({ f: a, v: rest, i: 'linear' });
    if (last && !c.times && t && t.k.length > 1) loop = a + b.dur;
  });
  if (!out.length) return null; if (loop !== null && out.length > 1) { const L = loop, i = out.findIndex((k) => k.f >= L); if (i >= 0 && out[i].f !== L) out.splice(i, 0, { f: L, v: r3(val(cl.length - 1, L)), i: disc ? 'hold' : 'linear' }); return { k: out, cycle: 'loop', from: L }; }
  return { k: out };
}
function repeat(k: Key[], dur: number, at: number, len: number, disc: boolean, val: (f: number) => number): Key[] {
  if (k.length === 1) return [{ ...k[0], f: at }]; const o: Key[] = [];
  for (let c = 0; c * dur < len; c++) for (const q of k) { const f = at + c * dur + q.f; if (f > at + len) break; if (o.length && o[o.length - 1].f >= f) { if (o[o.length - 1].f === f) o[o.length - 1] = { ...q, f }; continue; } o.push({ ...q, f }); }
  if (o.length && o[o.length - 1].f < at + len) { const l = o[o.length - 1]; if (l.i === 'bezier') { l.i = 'linear'; delete l.c; } o.push({ f: at + len, v: r3(val(at + len)), i: disc ? 'hold' : 'linear' }); }
  return o;
}
