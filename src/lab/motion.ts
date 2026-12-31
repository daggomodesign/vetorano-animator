// Creator Lab — movimento. Uma ação descreve a pose do corpo no espaço (para a frente, para o lado, para cima); cada vista
// recebe a projeção dessa pose, com encurtamento dos membros. Os pés são colocados por cinemática inversa com as medidas
// do próprio personagem: mudar pernas, braços ou tronco muda a animação sem ninguém refazer chaves.
import type { Key, Track } from '../core/types';
import { evalTrack } from '../engine/anim';
import { clamp, lerp } from '../core/util';
import type { ActionId, Clip, Meas, Recipe, Side, View } from './model';
import { era, measure, VIEWS, viewByIndex, viewsOf } from './model';
import { tune } from './motion20';
import { BLINKS, tune21 } from './motion21';

const RAD = Math.PI / 180, r3 = (v: number) => Math.round(v * 1000) / 1000 + 0;
export const SIDES: Side[] = ['R', 'L'];
/** Pose. Pernas e altura em frações da perna; ângulos em graus. p = para a frente, b = para fora, contados a partir de «pendurado». */
export const REST = {
  hy: 0, hf: 0, hs: 0, hr: 0, air: 0, lean: 1.5, roll: 0, hp: 0, hq: 0, hw: 0, sh: 0, br: 0, sq: 0,
  fRf: 0, fRu: 0, fRo: 0, fRp: 0, fLf: 0, fLu: 0, fLo: 0, fLp: 0,
  aRp: -4, aRb: 13, eRp: 12, eRb: 8, hRr: 0, hRs: 0, aLp: -4, aLb: 13, eLp: 12, eLb: 8, hLr: 0, hLs: 0,
  by: 0, bt: 0, eo: 1, em: 0, ld: 0, lt: 0, lx: 0, ly: 0, mo: 0, te: 0, si: 0, se: 0, fx: 0,
  /** 1: a mão vai tocar o rosto de propósito, por isso o antebraço não se afasta dele */ ft: 0,
  /** geração 20 — mão levada a um ponto do corpo: k = quanto o alvo manda (0…1), x = para fora (0 meio do peito, 1 ombro, depois em braços), y = altura (0 anca, 1 ombro), z = à frente do corpo */
  kR: 0, xR: 1, yR: 0.5, zR: 0.2, kL: 0, xL: 1, yL: 0.5, zL: 0.2, /** cotovelos afastados */ ko: 0.5, /** palmas viradas uma para a outra */ pm: 0,
  /** geração 21 — torção dos ombros e da bacia em graus: positivo leva o lado esquerdo à frente */ tw: 0, pw: 0,
};
export type Pose = typeof REST; export type Chan = keyof Pose;
const HOLD = new Set<Chan>(['hRs', 'hLs', 'em', 'mo']);
export type KF = [number, number];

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
function aim(x: number, y: number, L: number, least = MINF): { x: number; y: number; rot: number; k: number } {
  let l = Math.hypot(x, y); const min = least * L; if (l < min) { const s = y < -min * 0.45 ? -1 : 1; x = clamp(x, -min * 0.9, min * 0.9); y = s * Math.sqrt(min * min - x * x); l = min; }
  return { x, y, rot: -Math.atan2(x, y) / RAD, k: l / L };
}
/** Espelho da arte da mão (ver art17.ts): na frente e nas costas, com o braço caído, o polegar fica para o lado do corpo. */
export const handInner = (vb: VB, q: Side) => (vb === 'back' ? (q === 'R' ? -1 : 1) : vb === 'front' ? (q === 'R' ? 1 : -1) : 1);
/** Quanto a mão se abre para o lado em que o polegar ficaria por baixo (graus, -180…180). */
export function handTurn(v: Vals, q: Side, vb: VB): number { const a = handInner(vb, q) * ((v['torso.rotation'] ?? 0) + (v[`arm${q}.rotation`] ?? 0) + (v[`fore${q}.rotation`] ?? 0) + (v[`hand${q}.rotation`] ?? 0)); return ((((a + 180) % 360) + 360) % 360) - 180; }
/** O antebraço roda sobre si (supinação) quando o braço sobe ou se abre: a mão vira-se e o polegar fica por cima. Com `was`, há folga para não tremer. */
export function supinate(turn: number, was?: boolean): boolean { const lo = was === undefined ? 42 : was ? 32 : 52, hi = was === undefined ? -135 : was ? -125 : -145; return turn > lo || turn < hi; }
type V3 = [number, number, number];
/** Braço que leva a mão a um ponto do corpo, resolvido com as medidas do personagem: as palmas encontram-se em qualquer proporção.
 *  Devolve as direções do braço, do antebraço e da mão no espaço: [para a frente, para a esquerda do personagem, para baixo]. */
function reach(m: Meas, P: Pose, q: Side): { a: V3; e: V3; h: V3 } {
  const sg = q === 'L' ? 1 : -1, up = m.T - m.shY, U = m.AU[q], D = m.AD[q], y = P[`y${q}`], cl = Math.cos(P.lean * RAD), sl = Math.sin(P.lean * RAD), cr = Math.cos(P.roll * RAD), sr = Math.sin(P.roll * RAD);
  const world = ([f, o, u]: V3): V3 => { const f1 = f * cl + u * sl, u1 = u * cl - f * sl, s1 = o * sg; return [f1, s1 * cr + u1 * sr, s1 * sr - u1 * cr]; }; // o alvo inclina-se com o tronco
  const skin = m.dep * 0.85 + m.belly * clamp(1 - Math.abs(y - 0.34) / 0.5, 0, 1), palm = 5.45 * (0.72 + (0.38 * m.ar[q][2]) / 3.9), R = (U + D) * 0.985;
  const w = P[`x${q}`]; let d: V3 = [skin + P[`z${q}`] * (U + D), (w <= 1 ? (w - 1) * m.shS : (w - 1) * 0.45 * (U + D)) + palm, (y - 1) * up]; const flat = d[1] * d[1] + d[2] * d[2], far = Math.hypot(...d);
  if (far > R) d = flat < R * R * 0.96 ? [Math.sqrt(R * R - flat), d[1], d[2]] : (d.map((v) => (v * R) / far) as V3); // braço curto: chega onde pode, sem descruzar as mãos
  const L = Math.max(Math.hypot(...d), Math.abs(U - D) + 1), n = d.map((v) => v / L), c = clamp((U * U + L * L - D * D) / (2 * U * L), -1, 1), s = Math.sqrt(1 - c * c), pole = [-0.25, 0.2 + 0.8 * P.ko, -0.8], pn = pole[0] * n[0] + pole[1] * n[1] + pole[2] * n[2], o = pole.map((v, i) => v - pn * n[i]), ol = Math.hypot(...o) || 1;
  const a = n.map((v, i) => v * c + (o[i] / ol) * s) as V3, e = d.map((v, i) => (v - a[i] * U) / D) as V3; return { a: world(a), e: world(e), h: world(q === 'R' ? [0.4, -0.03, 0.91] : [0.6, -0.03, 0.8]) };
}
export function project(r: Recipe, m: Meas, view: View, P: Pose): Vals {
  const V = VIEWS[view], c = Math.cos(V.psi * RAD), s = Math.sin(V.psi * RAD), fl = V.flip, sp = s * fl, X = (f: number, o: number) => (o * c + f * s) * fl, o: Vals = {}, leg = Math.min(m.U.R + m.D.R, m.U.L + m.D.L), sg = (q: Side) => (q === 'L' ? 1 : -1);
  const seatHip = m.seatH + (era.old ? m.lr.R[0] * 0.8 : Math.max(9, m.lr.R[0], m.lr.L[0]) + 1.4 + r.lw * 0.9 + (r.parts.seat === 'pufe' ? 1.6 : 0)), H = lerp(m.hipH - P.hy * leg, seatHip - P.hy * leg * 0.4, P.si), hf = lerp(P.hf * leg, -Math.min(m.U.R, m.U.L) * 0.93, P.si), hx = X(hf, P.hs);
  o['hips.x'] = hx; o['hips.y'] = -H - P.air * leg; o['pelvis.rotation'] = P.hr * c;
  // pernas
  for (const q of SIDES) {
    const U = m.U[q], D = m.D[q], pf = P[`f${q}p`], heel = pf < 0 ? (era.old ? Math.sin(-pf * RAD) * 15 : Math.max(Math.sin(-pf * RAD) * 15, (Math.sin(-pf * RAD) * 25 - (1 - Math.cos(pf * RAD)) * 12.8) * Math.abs(sp) + 0.4)) : Math.sin(pf * RAD) * 7, fwd = pf < 0 ? (1 - Math.cos(pf * RAD)) * 10 : 0;
    const twist = P.pw ? sg(q) * Math.sin(P.pw * RAD) * m.hipS * 1.5 : 0; let dx = P[`f${q}f`] * leg + fwd - hf - twist, dy = H - m.foot - P[`f${q}u`] * leg - heel, ds = sg(q) * P[`f${q}o`] - P.hs;
    const R = (U + D) * 0.9995, d0 = Math.hypot(dx, dy, ds), d = clamp(d0, Math.abs(U - D) + 2, R), kk = d / (d0 || 1); dx *= kk; dy *= kk; ds *= kk;
    const pd = Math.hypot(dx, dy), th = Math.atan2(dx, dy) + Math.acos(clamp((U * U + d * d - D * D) / (2 * U * d), -1, 1)), om = Math.atan2(ds, pd);
    const K = aim(X(U * Math.sin(th) * Math.cos(om), U * Math.sin(om)), U * Math.cos(th) * Math.cos(om), U), S = aim(X(dx, ds) - K.x, Math.abs(sp) < 0.2 ? Math.max(dy - K.y, MINF * D * 0.95) : dy - K.y, D), dep = V.base === 'side' ? (q === V.near ? -1 : 2) : 0;
    o[`thigh${q}.x`] = X(twist, sg(q) * m.hipS) + dep; o[`thigh${q}.rotation`] = K.rot; o[`thigh${q}.a.scaleY`] = K.k; o[`shin${q}.y`] = o[`thigh${q}.knee.y`] = U * K.k; o[`thigh${q}.hip.rotation`] = -K.rot; o[`shin${q}.rotation`] = S.rot - K.rot; o[`shin${q}.a.scaleY`] = S.k; o[`foot${q}.y`] = D * S.k;
    o[`foot${q}.rotation`] = -pf * Math.abs(sp) - S.rot; const z = (dx + hf) / leg * c, tip = Math.sin(-pf * RAD) * Math.abs(c);
    o[`foot${q}.a.scaleY`] = clamp(1 + tip * (c > 0 ? 0.75 : 0.4) + z * 0.12, 0.6, 1.7); o[`foot${q}.a.scaleX`] = clamp(1 + z * 0.14, 0.85, 1.2);
  }
  // tronco
  const tx = X(Math.sin(P.lean * RAD), Math.sin(P.roll * RAD)), ty = Math.cos(P.lean * RAD) * Math.cos(P.roll * RAD), T = Math.atan2(tx, ty) / RAD, tk = Math.hypot(tx, ty) * (1 + P.br * 0.03 + P.sq * 0.1);
  o['torso.rotation'] = T; o['torso.a.scaleY'] = tk; o['torso.a.scaleX'] = 1 + P.br * 0.014 - P.sq * 0.05;
  const headAbs = P.hq * c + P.hp * sp + T * 0.35; o['head.rotation'] = headAbs - T; o['head.y'] = (-m.T - m.nl) * tk - P.sh * 0.5; o['head.x'] = V.base === 'side' ? 3 : V.base === 'q' ? 2.4 : 0;
  // de costas, a cabeça que cai para a frente afasta-se de quem vê: baixa e passa para trás dos ombros; atirada para trás, tapa a nuca
  if (!era.rc20 && V.base === 'back') { const al = clamp(P.hp + P.lean * 0.35, -40, 70), z = al * RAD; o['head.y'] += al > 0 ? m.hh * (0.46 * (1 - Math.cos(z)) + 0.13 * Math.sin(z)) : -al * 0.26; o['head.z'] = al > 9 ? -99 : 0; o['torso.neck.opacity'] = al > 9 ? 0 : 1; }
  // braços. A mão erguida contorna a cabeça: com braços curtos ou cabeça grande, o antebraço abre só o necessário para não tapar o rosto
  const ha = headAbs * RAD, tr = T * RAD, spin = (x: number, y: number) => [x * Math.cos(tr) - y * Math.sin(tr), x * Math.sin(tr) + y * Math.cos(tr)], ho = spin(o['head.x'], o['head.y']), cx = ho[0] + Math.sin(ha) * m.hh * 0.46, cy = ho[1] - Math.cos(ha) * m.hh * 0.46, pad = V.base === 'side' ? 13 : V.base === 'q' ? 8 : 5, rx = m.hw * (V.base === 'side' ? 0.94 : 1.02) + pad, ry = m.hh * 0.56 + pad;
  const clear = (q: Side, A: ReturnType<typeof aim>, E: ReturnType<typeof aim>, free = 1) => {
    if (E.y > 0.25) return E; const f = clamp((0.25 - E.y) / 0.5, 0, 1) * (1 - clamp(P.ft, 0, 1)) * free, sh = spin(X(0, sg(q) * m.shS), (-m.T + m.shY) * tk - P.sh), ex = sh[0] + A.x * m.AU[q], ey = sh[1] + A.y * m.AU[q], L = (m.AD[q] + 9) * E.k, base = Math.atan2(E.x, E.y), way = V.base === 'side' || (V.base === 'q' && ex > 4) ? 1 : Math.sign(ex - cx) || 1, turn = Math.cos(base) < 0 ? -way : way; // sentido em que a mão se afasta do rosto
    const inside = (d: number) => { const x = ex + Math.sin(base + turn * d) * L - cx, y = ey + Math.cos(base + turn * d) * L - cy; return (x * x) / (rx * rx) + (y * y) / (ry * ry) < 1; }; if (!inside(0)) return E;
    let lo = 0, hi = 0; while (hi < 1.7 && inside(hi)) { lo = hi; hi += 0.12; } for (let i = 0; i < 7; i++) { const c2 = (lo + hi) / 2; if (inside(c2)) lo = c2; else hi = c2; } const n = base + turn * hi * f; return { x: Math.sin(n) * E.k, y: Math.cos(n) * E.k, rot: E.rot - (turn * hi * f) / RAD, k: E.k };
  };
  for (const q of SIDES) {
    const floor = (p: number, b: number, min: number | undefined) => (min === undefined || b >= min ? b : b + (min - b) * clamp((Math.cos(p * RAD) * Math.cos(b * RAD) - 0.62) / 0.3, 0, 1) * clamp((b + 8) / 14, 0, 1)); // só o braço pendurado se afasta: os gestos à frente do corpo ficam como são
    const ab = floor(P[`a${q}p`], P[`a${q}b`], m.ab?.[q]), eb = m.eb && m.ab![q] > 13 ? floor(P[`e${q}p`], P[`e${q}b`], m.eb[q]) : P[`e${q}b`];
    const hold = era.rc20 ? 0 : clamp(P[`k${q}`], 0, 1), to = hold > 0 ? reach(m, P, q) : null;
    const dir = (p: number, b: number, t?: V3) => { let f = Math.sin(p * RAD) * Math.cos(b * RAD), u = sg(q) * Math.sin(b * RAD), y = Math.cos(p * RAD) * Math.cos(b * RAD); if (t) { const w = Math.acos(clamp(f * t[0] + u * t[1] + y * t[2], -1, 1)), k = Math.sin(w), i = k < 0.02 ? 1 - hold : Math.sin((1 - hold) * w) / k, j = k < 0.02 ? hold : Math.sin(hold * w) / k; f = f * i + t[0] * j; u = u * i + t[1] * j; y = y * i + t[2] * j; } return { x: X(f, u), y, z: f * c - u * s }; };
    const a = dir(P[`a${q}p`], ab, to?.a), e = dir(P[`e${q}p`], eb, to?.e), least = lerp(MINF, 0.12, hold) /* com alvo, o encurtamento é o verdadeiro: senão a mão falhava o ponto de encontro */, A = aim(a.x, a.y, 1, least), E = clear(q, A, aim(e.x, e.y, 1, least), 1 - hold), pm = hold * clamp(P.pm, 0, 1), H = pm && to ? aim(X(to.h[0], to.h[1]), to.h[2], 1) : null, hz = clamp(1 + (a.z + e.z) * 0.06, 0.86, 1.14);
    o[`arm${q}.x`] = X(P.tw ? sg(q) * Math.sin(P.tw * RAD) * m.shS : 0, sg(q) * m.shS) + (V.base === 'side' ? (q === V.near ? -1.5 : 2) : 0); o[`arm${q}.y`] = (-m.T + m.shY) * tk - P.sh; o[`arm${q}.rotation`] = A.rot - T; o[`arm${q}.a.scaleY`] = A.k; o[`fore${q}.y`] = o[`arm${q}.elbow.y`] = m.AU[q] * A.k; o[`arm${q}.shoulder.rotation`] = T - A.rot; o[`fore${q}.rotation`] = E.rot - A.rot; o[`fore${q}.a.scaleY`] = E.k;
    o[`hand${q}.y`] = m.AD[q] * E.k; o[`hand${q}.rotation`] = P[`h${q}r`] * (V.base === 'back' ? -1 : 1) * (V.base === 'front' || V.base === 'back' ? -sg(q) : 1); o[`hand${q}.hand`] = P[`h${q}s`] + (!era.rc17 && (supinate(handTurn(o, q, V.base)) || (!era.rc18 && V.base === 'front' && P[`h${q}s`] === 3)) ? 7 : 0); if (H) o[`hand${q}.rotation`] += pm * ((((H.rot - E.rot) % 360) + 540) % 360 - 180); // palmas uma contra a outra: a mão tem direção própria
    o[`hand${q}.scaleX`] = hz * (H ? lerp(1, 0.56 + 0.44 * Math.abs(s), pm) : 1); o[`hand${q}.scaleY`] = hz * (era.rc17 ? 1 : 0.74 + 0.26 * Math.min(1, H ? lerp(E.k, H.k, pm) : E.k)); // o antebraço que aponta para quem vê encurta também a mão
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
  if (era.old || V.base === 'front' || V.base === 'back') { o['skirt.scaleX'] = (1 + spread * 0.42) * lerp(1, V.base === 'side' ? 0.62 : V.base === 'q' ? 0.84 : 1.16, P.si); o['skirt.scaleY'] = lerp(1, V.base === 'side' ? 0.98 : 0.62, P.si); o['skirt.rotation'] = -P.si * 80 * Math.abs(sp) + T * 0.2; }
  else { // de lado, o tecido segue as coxas em vez de rodar inteiro
    const A = SIDES.map((q) => -o[`thigh${q}.rotation`]), f = A[0] > A[1] ? 0 : 1; o['skirt.fa'] = clamp(A[f], -40, 118); o['skirt.fb'] = clamp(A[1 - f], -70, 100); o['skirt.fs'] = P.si; o['skirt.fl'] = clamp(0.3 + 0.7 * o[`thigh${SIDES[f]}.a.scaleY`], 0.5, 1); }
  if (!era.old && (r.parts.top === 'sobretudo' || r.parts.top === 'bata')) for (const q of ['scaleX', 'scaleY', 'rotation', 'fa', 'fb', 'fs', 'fl']) if (o['skirt.' + q] !== undefined) o['coat.' + q] = o['skirt.' + q];
  o['shadow.scaleX'] = clamp(1 - P.air * 0.4 + spread * 0.18, 0.4, 1.4); o['shadow.x'] = hx * 0.7; o['seat.opacity'] = clamp(P.se, 0, 1); o['rig.scaleY'] = 1 + P.sq * 0.42; o['rig.scaleX'] = (1 - P.sq * 0.26) * fl; /* as vistas opostas são espelhadas pelo próprio grupo */ o['fx.opacity'] = P.fx > 0.04 ? 1 : 0; o['fx.scaleX'] = o['fx.scaleY'] = 0.55 + P.fx * 0.55;
  return o;
}

// ───────────── ações ─────────────
export interface ActDef { /** duas ações ao mesmo tempo: corpo de `a`, braços e rosto de `b` */ mix?: { a: ActDef; b: ActDef; m: number; n: number }; id: ActionId; n: string; dur: number; icon: string; kf: number[]; ch: Partial<Record<Chan, KF[]>>; /** canais que a intensidade não altera */ fixed?: Chan[]; /** gestos redesenhados para um ângulo, quando a projeção direta taparia o rosto */ vch?: Partial<Record<'front' | 'q' | 'side' | 'back', Partial<Record<Chan, KF[]>>>>; /** poses corrigidas na geração 18; a RC17 original continua a comparar-se com as antigas */ v18?: { ch?: Partial<Record<Chan, KF[]>>; vch?: Partial<Record<'front' | 'q' | 'side' | 'back', Partial<Record<Chan, KF[]>>>> }; pose?: (t: number, k: number) => Partial<Pose>; /** quadro da pose em que fica quando não repete */ stay?: number; /** ação inteira que não se corta a meio: com duração própria, o ritmo ajusta-se */ whole?: boolean; /** [entra até, sai a partir de]: entre os dois fica em repetição pelo tempo que for preciso */ mid?: [number, number]; /** passada por ciclo, em pernas */ advance?: (k: number) => number; hint: string }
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
    const p = t / 24, S = stride(k, false), R = foot(p, S, 0.5, 0.17 * clamp(k, 0.5, 1.5), false), L = foot(p + 0.5, S, 0.5, 0.17 * clamp(k, 0.5, 1.5), false), c = Math.cos(TAU * p), s2 = Math.cos(TAU * 2 * (p - 0.07)), a = 29 * k, lag = Math.cos(TAU * (p - 0.06));
    return { fRf: R.f, fRu: R.u, fRp: R.p, fLf: L.f, fLu: L.u, fLp: L.p, fRo: -2.6, fLo: -2.6, hy: S * S * 0.52 + s2 * 0.03 * k, hs: Math.sin(TAU * p) * -3.4 * k, hr: -Math.sin(TAU * p) * 5 * k, roll: Math.sin(TAU * p) * 3.2 * k, lean: 2.6 + 1.8 * k - s2 * 1.4, hp: 1 + Math.cos(TAU * 2 * (p - 0.16)) * 2 * k, hq: -Math.sin(TAU * p) * 2 * k, sh: -Math.cos(TAU * 2 * (p - 0.12)) * 1.3 * k,
      aRp: -c * a - 2, eRp: -lag * a * 1.05 + 20 + 9 * k, aRb: 11, eRb: 2, aLp: c * a - 2, eLp: lag * a * 1.05 + 20 + 9 * k, aLb: 11, eLb: 2, hRr: -Math.cos(TAU * (p - 0.12)) * 9 * k, hLr: Math.cos(TAU * (p - 0.12)) * 9 * k, by: 0.6 };
  } },
  { id: 'run', n: 'Correr', icon: 'stepF', dur: 16, hint: 'Corrida com fase no ar e impulso', kf: every(16, 2), advance: (k) => stride(k, true) * 2 / 0.36, ch: { em: [[0, 0]], hRs: [[0, 2]], hLs: [[0, 2]], mo: [[0, 0]] }, pose: (t, k) => {
    const p = t / 16, S = stride(k, true), st = 0.36, R = foot(p, S, st, 0.56, true), L = foot(p + 0.5, S, st, 0.56, true), c = Math.cos(TAU * (p - 0.04)), b2 = Math.cos(TAU * 2 * (p - 0.17)), a = 46 * clamp(0.5 + k * 0.5, 0.6, 1.4);
    return { fRf: R.f - 0.06, fRu: R.u, fRp: R.p, fLf: L.f - 0.06, fLu: L.u, fLp: L.p, hy: 0.1 + b2 * 0.05, air: Math.max(0, -b2) * 0.13 * k, hs: Math.sin(TAU * p) * -1.8, hr: -Math.sin(TAU * p) * 5, roll: Math.sin(TAU * p) * 3.4 * k, lean: 13 + 5 * k + b2 * 2, hp: -4 + Math.cos(TAU * 2 * (p - 0.27)) * 3, hq: -Math.sin(TAU * p) * 2.6, sh: 2 - Math.cos(TAU * 2 * (p - 0.24)) * 1.8,
      aRp: -c * a - 14, eRp: -c * a * 0.8 + 74, aRb: 13, eRb: -6, aLp: c * a - 14, eLp: c * a * 0.8 + 74, aLb: 13, eLb: -6, bt: 6, by: 0.4, sq: -b2 * 0.12 * k };
  } },
  { id: 'jump', n: 'Saltar', icon: 'up', dur: 48, whole: true, hint: 'Antecipação, voo e queda amortecida', vch: {
    side: { aRp: [[0, -4], [7, -52], [10, -30], [17, 84], [22, 92], [28, 58], [35, -22], [41, 4], [48, -4]], eRp: [[0, 12], [7, -26], [10, 2], [17, 100], [22, 110], [28, 84], [35, 22], [41, 20], [48, 12]], aLp: [[0, -4], [7, -52], [10, -30], [17, 96], [22, 104], [28, 66], [35, -22], [41, 4], [48, -4]], eLp: [[0, 12], [7, -26], [10, 2], [17, 112], [22, 122], [28, 92], [35, 22], [41, 20], [48, 12]] },
    q: { aRp: [[0, -4], [8, -58], [10, -40], [14, 24], [21, 28], [27, 20], [33, -30], [40, 6], [48, -4]], aRb: [[0, 13], [9, 16], [17, 98], [22, 106], [28, 72], [36, 22], [48, 13]], eRp: [[0, 12], [8, -30], [10, 0], [14, 20], [21, 24], [27, 40], [33, 24], [40, 22], [48, 12]], eRb: [[0, 8], [9, 14], [17, 120], [22, 132], [28, 86], [36, 12], [48, 8]] } }, kf: [0, 4, 8, 10, 12, 14, 17, 20, 23, 26, 29, 31, 33, 35, 38, 42, 48], fixed: ['em', 'mo'], ch: {
    hy: [[0, 0], [8, 0.34], [10, 0.32], [12, 0.02], [14, -0.004], [20, 0.12], [28, 0.02], [30, 0.04], [33, 0.36], [36, 0.3], [41, 0.0], [48, 0]], hf: [[0, 0], [8, -0.14], [12, 0.02], [20, 0], [30, 0], [33, -0.13], [41, 0], [48, 0]], air: [[0, 0], [12, 0], [14, 0.16], [17, 0.39], [21, 0.5], [25, 0.39], [28, 0.16], [30, 0], [48, 0]], sq: [[0, 0], [8, -0.16], [12, 0.3], [16, 0.2], [21, 0], [27, 0.2], [30, 0.1], [33, -0.3], [38, 0.07], [42, 0], [48, 0]],
    lean: [[0, 1.5], [8, 30], [12, -4], [20, 8], [28, 4], [33, 28], [40, -2], [48, 1.5]], hp: [[0, 0], [8, 6], [10, -14], [14, -16], [21, 2], [28, 12], [33, 14], [40, -4], [48, 0]],
    aRp: [[0, -4], [7, -52], [10, -30], [17, 108], [22, 120], [28, 72], [35, -22], [41, 4], [48, -4]], aRb: [[0, 13], [8, 14], [14, 30], [21, 42], [28, 40], [33, 22], [48, 13]], eRp: [[0, 12], [7, -26], [10, 2], [17, 132], [22, 144], [28, 100], [35, 22], [41, 20], [48, 12]], eRb: [[0, 8], [14, 16], [21, 30], [33, 10], [48, 8]],
    aLp: [[0, -4], [7, -52], [10, -30], [17, 108], [22, 120], [28, 72], [35, -22], [41, 4], [48, -4]], aLb: [[0, 13], [8, 14], [14, 30], [21, 42], [28, 40], [33, 22], [48, 13]], eLp: [[0, 12], [7, -26], [10, 2], [17, 132], [22, 144], [28, 100], [35, 22], [41, 20], [48, 12]], eLb: [[0, 8], [14, 16], [21, 30], [33, 10], [48, 8]],
    fRu: [[0, 0], [13, 0], [17, 0.08], [21, 0.3], [26, 0.1], [30, 0], [48, 0]], fLu: [[0, 0], [13, 0], [17, 0.16], [21, 0.42], [26, 0.12], [30, 0], [48, 0]], fRf: [[0, 0], [14, -0.06], [21, -0.16], [27, 0.04], [30, 0], [48, 0]], fLf: [[0, 0], [14, -0.02], [21, 0.12], [27, 0.05], [30, 0], [48, 0]], fRp: [[0, 0], [9, 0], [13, -48], [21, -30], [28, -8], [31, 0], [48, 0]], fLp: [[0, 0], [9, 0], [13, -48], [21, -12], [28, -8], [31, 0], [48, 0]],
    fRo: [[0, 0], [33, 3], [48, 0]], fLo: [[0, 0], [33, 3], [48, 0]], hRs: [[0, 0], [8, 2], [13, 1], [30, 0]], hLs: [[0, 0], [8, 2], [13, 1], [30, 0]], mo: [[0, 0], [7, 6], [13, 9], [30, 4], [36, 0]], em: [[0, 0], [31, 1], [35, 0]], by: [[0, 0], [8, -2], [14, 5], [26, 4], [32, -1], [42, 0], [48, 0]], bt: [[0, 0], [8, 12], [13, 0], [31, 8], [40, 0], [48, 0]], ly: [[0, 0], [9, -0.8], [18, -0.4], [26, 0.9], [38, 0], [48, 0]] } },
  { id: 'sit', n: 'Sentar', icon: 'down', dur: 120, stay: 86, mid: [36, 86], hint: 'Senta-se, descansa e volta a levantar-se', kf: [0, 5, 10, 14, 18, 22, 26, 30, 36, 44, 52, 60, 68, 76, 86, 92, 97, 102, 107, 112, 120], fixed: ['si', 'se', 'hf', 'hy', 'em', 'mo', 'fRf', 'fLf'], ch: {
    se: [[0, 1], [120, 1]], si: [[0, 0], [6, 0.02], [14, 0.42], [21, 1], [92, 1], [98, 0.72], [106, 0.06], [110, 0], [120, 0]], hy: [[0, 0], [6, 0.03], [20, 0], [22, 0.12], [27, -0.03], [32, 0], [92, 0], [106, 0.06], [112, 0], [120, 0]], fRf: [[0, 0], [120, 0]], fLf: [[0, 0], [120, 0]],
    lean: [[0, 1.5], [7, 14], [15, 34], [21, 20], [28, -5], [36, 1], [60, 3], [86, 1], [90, 8], [97, 36], [106, 12], [112, -2], [120, 1.5]], hp: [[0, 0], [5, 12], [15, 0], [22, 10], [30, -5], [40, 2], [60, 0], [86, 1], [97, -10], [110, 0], [120, 0]], hw: [[0, 0], [5, 10], [14, 4], [40, -8], [56, 8], [74, 0], [120, 0]], hq: [[0, 0], [5, 5], [18, 0], [44, 5], [62, -5], [80, 0], [120, 0]],
    aRp: [[0, -4], [10, -26], [18, -34], [26, 24], [34, 30], [86, 30], [94, 6], [102, 26], [112, -6], [120, -4]], aRb: [[0, 13], [18, 20], [28, 12], [86, 12], [100, 18], [120, 13]], eRp: [[0, 12], [10, -8], [18, -12], [27, 60], [36, 66], [60, 63], [86, 66], [95, 54], [104, 36], [120, 12]], eRb: [[0, 8], [28, -6], [86, -6], [120, 8]], hRr: [[0, 0], [30, -26], [86, -26], [100, -8], [120, 0]],
    aLp: [[0, -4], [10, -26], [18, -34], [26, 24], [34, 30], [86, 30], [94, 6], [102, 26], [112, -6], [120, -4]], aLb: [[0, 13], [18, 20], [28, 12], [86, 12], [100, 18], [120, 13]], eLp: [[0, 12], [10, -8], [18, -12], [27, 60], [36, 66], [60, 63], [86, 66], [95, 54], [104, 36], [120, 12]], eLb: [[0, 8], [28, -6], [86, -6], [120, 8]], hLr: [[0, 0], [30, -26], [86, -26], [100, -8], [120, 0]],
    br: [[0, 0], [36, 0], [48, 1], [60, 0], [72, 1], [86, 0], [120, 0]], sh: [[0, 0], [22, -2], [30, 1], [48, 1.6], [60, 0], [72, 1.6], [86, 0], [120, 0]], sq: [[0, 0], [20, 0.06], [23, -0.12], [28, 0.04], [33, 0], [120, 0]], fRo: [[0, 0], [6, 2], [22, 9], [86, 9], [104, 3], [120, 0]], fLo: [[0, 0], [6, 2], [22, 9], [86, 9], [104, 3], [120, 0]], fRp: [[0, 0], [16, 0], [21, 16], [26, 0], [60, 0], [66, 14], [72, 0], [120, 0]], fLp: [[0, 0], [16, 0], [22, 14], [27, 0], [120, 0]],
    em: blink(24, 50, 80, 98), eo: squint(24, 50, 80), mo: [[0, 0], [21, 4], [27, 0]], lx: [[0, 0], [4, -0.8], [14, 0], [40, -0.8], [54, 0.8], [74, 0], [120, 0]], ly: [[0, 0], [5, 0.8], [18, 0.4], [30, 0], [120, 0]], by: [[0, 0], [8, 2], [22, 3], [32, 0], [120, 0]] } },
  { id: 'wave', n: 'Acenar', icon: 'hand', dur: 72, hint: 'Levanta o braço, acena e volta ao repouso', vch: { side: { aRp: [[0, -4], [4, -12], [14, 74], [54, 74], [64, 20], [72, -4]], aRb: [[0, 13], [72, 13]], eRp: [[0, 12], [4, 6], [14, 150], [19, 172], [25, 138], [31, 173], [37, 138], [43, 173], [49, 140], [54, 154], [64, 44], [72, 12]], eRb: [[0, 8], [72, 8]] } },
    // de lado, a mão acenava em cima da boca e do nariz: agora acena à frente do peito e da face
    v18: { vch: { side: { aRp: [[0, -4], [4, -12], [14, 76], [54, 76], [64, 20], [72, -4]], eRp: [[0, 12], [4, 6], [14, 118], [19, 140], [25, 108], [31, 141], [37, 108], [43, 141], [49, 110], [54, 124], [64, 44], [72, 12]] } } }, kf: [0, 3, 6, 9, 12, 15, 18, 21, 24, 27, 30, 33, 36, 39, 42, 45, 48, 51, 54, 57, 60, 63, 66, 72], ch: {
    aRp: [[0, -4], [4, -10], [13, 20], [54, 20], [64, 4], [72, -4]], aRb: [[0, 13], [4, 9], [15, 100], [19, 97], [53, 98], [64, 28], [72, 13]], eRp: [[0, 12], [4, 10], [12, 10], [54, 10], [66, 18], [72, 12]], eRb: [[0, 8], [4, 4], [14, 144], [20, 178], [26, 142], [32, 180], [38, 142], [44, 180], [50, 146], [55, 150], [65, 42], [72, 8]], hRr: [[0, 0], [12, 8], [18, -18], [24, 18], [30, -18], [36, 18], [42, -18], [48, 18], [54, 0], [72, 0]],
    aLp: [[0, -4], [14, -8], [56, -8], [72, -4]], aLb: [[0, 13], [14, 18], [56, 18], [72, 13]], eLp: [[0, 12], [16, 18], [56, 18], [72, 12]], roll: [[0, 0], [4, -2], [14, 5], [54, 4.4], [68, -0.6], [72, 0]], hq: [[0, 0], [6, 2], [16, -9], [28, -6], [40, -9.5], [54, -7], [72, 0]], hs: [[0, 0], [14, 3], [54, 3], [72, 0]], hr: [[0, 0], [14, 3], [54, 3], [72, 0]], hy: [[0, 0], [4, 0.035], [13, -0.004], [24, 0.012], [36, 0], [48, 0.012], [64, 0.02], [72, 0]], fRp: [[0, 0], [14, -14], [54, -14], [66, 0], [72, 0]], fRu: [[0, 0], [72, 0]], sh: [[0, 0], [13, 3], [54, 2.4], [70, 0], [72, 0]], sq: [[0, 0], [4, -0.05], [12, 0.07], [20, 0], [72, 0]],
    hRs: [[0, 0], [9, 1], [62, 0]], mo: [[0, 0], [8, 9], [56, 0]], em: [[0, 0], [14, 2], [44, 0]], by: [[0, 0], [10, 5], [52, 4], [66, 0], [72, 0]], eo: [[0, 1], [72, 1]] } },
  { id: 'happy', n: 'Alegre', icon: 'sparkle', dur: 48, hint: 'Festeja aos pulos, de braços no ar', vch: { side: { aRp: [[0, 52], [5, 30], [10, 104], [16, 108], [21, 60], [24, 52], [29, 30], [34, 104], [40, 108], [48, 52]], aRb: [[0, 12], [48, 12]], eRp: [[0, 128], [5, 112], [10, 134], [16, 140], [21, 132], [24, 128], [29, 112], [34, 134], [40, 140], [48, 128]], eRb: [[0, 8], [48, 8]], aLp: [[0, 60], [5, 38], [10, 112], [16, 116], [21, 68], [24, 60], [29, 38], [34, 112], [40, 116], [48, 60]], aLb: [[0, 12], [48, 12]], eLp: [[0, 136], [5, 120], [10, 142], [16, 148], [21, 140], [24, 136], [29, 120], [34, 142], [40, 148], [48, 136]], eLb: [[0, 8], [48, 8]] } }, kf: [0, 3, 6, 8, 10, 12, 14, 16, 18, 21, 24, 27, 30, 32, 34, 36, 38, 40, 42, 45, 48], ch: {
    hy: [[0, 0.2], [4, 0.23], [8, 0], [12, 0.03], [16, 0.02], [19, 0.2], [24, 0.2], [28, 0.23], [32, 0], [36, 0.03], [40, 0.02], [43, 0.2], [48, 0.2]], air: [[0, 0], [7, 0], [9, 0.12], [12, 0.27], [15, 0.12], [17, 0], [31, 0], [33, 0.12], [36, 0.27], [39, 0.12], [41, 0], [48, 0]], sq: [[0, -0.12], [4, -0.14], [8, 0.18], [12, 0.05], [16, 0.12], [19, -0.16], [24, -0.12], [28, -0.14], [32, 0.18], [36, 0.05], [40, 0.12], [43, -0.16], [48, -0.12]],
    lean: [[0, 8], [5, 10], [9, -5], [13, -3], [19, 8], [24, 8], [29, 10], [33, -5], [37, -3], [43, 8], [48, 8]], roll: [[0, 0], [12, 5], [24, 0], [36, -5], [48, 0]], hq: [[0, 0], [12, 8], [24, 0], [36, -8], [48, 0]], hp: [[0, 2], [5, 6], [11, -10], [19, 5], [24, 2], [29, 6], [35, -10], [43, 5], [48, 2]],
    aRp: [[0, 12], [5, 4], [10, 20], [16, 18], [21, 12], [24, 12], [29, 4], [34, 20], [40, 18], [48, 12]], aRb: [[0, 76], [5, 66], [12, 126], [16, 128], [21, 86], [24, 76], [29, 66], [36, 126], [40, 128], [45, 86], [48, 76]], eRp: [[0, 26], [10, 14], [24, 26], [34, 14], [48, 26]], eRb: [[0, 146], [5, 134], [12, 164], [16, 170], [21, 156], [24, 146], [29, 134], [36, 164], [40, 170], [48, 146]],
    aLp: [[0, 12], [5, 4], [10, 20], [16, 18], [21, 12], [24, 12], [29, 4], [34, 20], [40, 18], [48, 12]], aLb: [[0, 76], [5, 66], [12, 126], [16, 128], [21, 86], [24, 76], [29, 66], [36, 126], [40, 128], [45, 86], [48, 76]], eLp: [[0, 26], [10, 14], [24, 26], [34, 14], [48, 26]], eLb: [[0, 146], [5, 134], [12, 164], [16, 170], [21, 156], [24, 146], [29, 134], [36, 164], [40, 170], [48, 146]],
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
  { id: 'talk', n: 'Falar', icon: 'audio', dur: 120, hint: 'Doze formas de boca, gestos e acenos de cabeça',
    // no gesto a duas mãos, a esquerda fica mais baixa: de lado deixam de se sobrepor como uma só
    v18: { ch: { aLp: [[0, -4], [40, -4], [50, 22], [66, 24], [76, 14], [84, 6], [94, 8], [108, 0], [120, -4]], eLp: [[0, 12], [40, 14], [50, 102], [58, 86], [66, 100], [74, 80], [82, 66], [90, 74], [96, 68], [108, 20], [120, 12]] } }, kf: [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100, 105, 110, 115, 120], ch: {
    mo: ([6, 1, 1, 3, 2, 7, 4, 4, 8, 2, 6, 5, 4, 0, 0, 6, 1, 3, 8, 1, 1, 7, 2, 3, 5, 4, 6, 9, 9, 0, 0, 3, 2, 8, 1, 6, 4, 5, 2, 0] as number[]).map((v, i): KF => [i * 3, v]),
    hp: [[0, 0], [6, 5], [12, -2], [22, 3], [30, -3], [38, 1], [48, 6], [56, -3], [68, 2], [78, -5], [88, 1], [96, 5], [106, -1], [120, 0]], hq: [[0, 0], [18, 5], [38, 2], [52, -5], [74, -3], [84, 4], [104, 2], [120, 0]], hw: [[0, 0], [20, 5], [44, -4], [66, 4], [90, -4], [120, 0]], lean: [[0, 1.5], [14, 4.5], [36, 1], [50, 5], [72, 0], [94, 4], [120, 1.5]], roll: [[0, 0], [16, 2], [52, -2.4], [84, 1.6], [120, 0]], hs: [[0, 0], [18, 1.6], [54, -2], [88, 1.4], [120, 0]], hy: [[0, 0.01], [14, 0.02], [36, 0.004], [50, 0.024], [74, 0.004], [96, 0.02], [120, 0.01]], br: [[0, 0], [36, 0.8], [48, 0], [76, 0.9], [90, 0], [120, 0]], sh: [[0, 0], [14, 1.6], [36, 0], [78, 3], [88, 0.4], [120, 0]],
    aRp: [[0, -4], [6, -6], [16, 24], [30, 20], [42, 26], [56, -2], [72, -4], [82, 22], [94, 24], [108, 0], [120, -4]], aRb: [[0, 13], [16, 18], [30, 26], [42, 16], [56, 13], [74, 13], [82, 34], [94, 32], [108, 14], [120, 13]], eRp: [[0, 12], [6, 14], [16, 104], [22, 88], [30, 108], [36, 90], [42, 106], [56, 20], [72, 12], [82, 96], [90, 90], [96, 98], [108, 20], [120, 12]], eRb: [[0, 8], [16, 12], [30, 40], [42, 6], [56, 8], [72, 8], [82, 54], [96, 50], [108, 10], [120, 8]], hRr: [[0, 0], [16, -14], [24, 12], [32, -14], [42, 6], [56, 0], [82, -20], [96, -14], [108, 0], [120, 0]],
    aLp: [[0, -4], [40, -4], [50, 22], [66, 24], [76, 20], [82, 22], [94, 24], [108, 0], [120, -4]], aLb: [[0, 13], [40, 13], [50, 20], [66, 24], [82, 34], [94, 32], [108, 14], [120, 13]], eLp: [[0, 12], [40, 14], [50, 102], [58, 86], [66, 100], [74, 84], [82, 96], [96, 98], [108, 20], [120, 12]], eLb: [[0, 8], [50, 14], [66, 34], [82, 54], [96, 50], [108, 10], [120, 8]], hLr: [[0, 0], [50, -14], [58, 12], [66, -12], [82, -20], [96, -14], [108, 0], [120, 0]],
    hRs: [[0, 0], [12, 1], [34, 3], [50, 0], [79, 1], [102, 0]], hLs: [[0, 0], [46, 1], [102, 0]], em: blink(26, 64, 100), eo: squint(26, 64, 100), by: [[0, 0], [8, 3.4], [18, 0.6], [34, 4], [46, 0], [78, 5], [92, 1], [120, 0]], bt: [[0, 0], [48, 7], [60, 0], [120, 0]], lx: [[0, 0], [16, 0.5], [42, 0], [62, -0.5], [86, 0], [120, 0]], ly: [[0, 0], [120, 0]] } },
  // ── novas nesta versão: as mãos e o rosto foram acertados para os quatro ângulos ──
  { id: 'clap', n: 'Aplaudir', icon: 'clap', dur: 48, hint: 'Palmas ritmadas diante do peito', kf: every(48, 3), ch: (() => {
    const beat = (open: number, shut: number): KF[] => [...[0, 1, 2, 3].flatMap((i): KF[] => [[i * 12, open], [i * 12 + 6, shut]]), [48, open]];
    return { aRp: beat(-12, 8), aRb: beat(16, 9), eRp: beat(127, 143), eRb: beat(8, -40), aLp: beat(-12, 8), aLb: beat(16, 9), eLp: beat(127, 143), eLb: beat(8, -40), ft: [[0, 0]], hRs: [[0, 1]], hLs: [[0, 1]],
      hy: beat(0.012, 0.03), sh: beat(0, 1.4), lean: [[0, 3], [48, 3]], hp: beat(-1, 3), hq: [[0, -3], [24, 4], [48, -3]], em: [[0, 2]], mo: [[0, 9]], by: [[0, 3], [48, 3]] };
  })() },
  { id: 'think', n: 'Pensar', icon: 'think', dur: 144, hint: 'Mão no queixo, olhar para cima e uma ideia', kf: every(144, 6), ch: {
    aRp: [[0, 46], [72, 49], [144, 46]], aRb: [[0, -34], [144, -34]], eRp: [[0, 183], [52, 183], [58, 176], [64, 184], [70, 176], [76, 183], [144, 183]], eRb: [[0, 9], [144, 9]], hRs: [[0, 2]], hRr: [[0, 0]], ft: [[0, 1]],
    aLp: [[0, -1], [144, -1]], aLb: [[0, 6], [144, 6]], eLp: [[0, 118], [144, 118]], eLb: [[0, -70], [144, -70]], hLs: [[0, 0]],
    hp: [[0, 3], [40, -4], [72, 6], [96, -8], [104, -6], [144, 3]], hq: [[0, -7], [40, -9], [72, 3], [96, 8], [144, -7]], hw: [[0, 0], [30, 4], [70, -3], [110, 2], [144, 0]], lean: [[0, 1.5], [72, 3], [100, -1], [144, 1.5]], roll: [[0, -1.5], [144, -1.5]], hs: [[0, 2], [144, 2]], br: [[0, 0], [36, 0.8], [60, 0], [120, 0.6], [144, 0]],
    ly: [[0, -0.8], [40, -0.9], [60, -0.2], [76, 0], [96, -0.8], [144, -0.8]], lx: [[0, 0.7], [40, 0.7], [60, -0.7], [76, -0.6], [96, 0], [144, 0.7]], eo: [[0, 1], [90, 1], [98, 1.12], [120, 1], [144, 1]], em: blink(46, 128), by: [[0, 1], [40, 3], [72, 0], [96, 6], [120, 4], [144, 1]], bt: [[0, -6], [72, 6], [96, -4], [144, -6]], mo: [[0, 6], [96, 4], [120, 6]] } },
  { id: 'surprise', n: 'Susto', icon: 'surprise', dur: 72, whole: true, hint: 'Salta para trás, de mãos abertas, e recompõe-se', kf: [0, 3, 6, 9, 11, 14, 18, 22, 26, 30, 36, 42, 48, 54, 60, 66, 72], fixed: ['em', 'mo'], ch: {
    hy: [[0, 0], [4, 0.09], [8, -0.004], [14, 0], [18, 0.09], [26, 0.04], [48, 0.04], [60, 0], [72, 0]], air: [[0, 0], [6, 0], [10, 0.1], [14, 0.09], [18, 0], [72, 0]], hf: [[0, 0], [6, 0.01], [12, -0.09], [18, -0.11], [50, -0.1], [66, 0], [72, 0]], sq: [[0, 0], [4, -0.14], [9, 0.16], [14, 0.04], [18, -0.14], [24, 0.04], [30, 0], [72, 0]],
    lean: [[0, 1.5], [4, 9], [10, -14], [18, -9], [26, -11], [48, -8], [62, 3], [72, 1.5]], hp: [[0, 0], [4, 6], [10, -12], [20, -5], [48, -6], [62, 4], [72, 0]], sh: [[0, 0], [4, -2], [9, 6], [20, 4.5], [48, 3], [64, 0], [72, 0]],
    aRp: [[0, -4], [4, -14], [10, 34], [16, 28], [46, 26], [62, -2], [72, -4]], aRb: [[0, 13], [4, 8], [10, 62], [16, 54], [46, 50], [62, 16], [72, 13]], eRp: [[0, 12], [4, 6], [10, 128], [16, 112], [20, 122], [24, 114], [46, 116], [62, 18], [72, 12]], eRb: [[0, 8], [4, 4], [10, 112], [16, 96], [46, 96], [62, 10], [72, 8]],
    aLp: [[0, -4], [4, -14], [10, 34], [16, 28], [46, 26], [62, -2], [72, -4]], aLb: [[0, 13], [4, 8], [11, 62], [17, 54], [46, 50], [62, 16], [72, 13]], eLp: [[0, 12], [4, 6], [11, 128], [17, 112], [21, 122], [25, 114], [46, 116], [62, 18], [72, 12]], eLb: [[0, 8], [4, 4], [11, 112], [17, 96], [46, 96], [62, 10], [72, 8]],
    hRs: [[0, 0], [7, 1], [58, 0]], hLs: [[0, 0], [7, 1], [58, 0]], fRu: [[0, 0], [6, 0], [11, 0.1], [17, 0], [72, 0]], fLu: [[0, 0], [6, 0], [11, 0.06], [17, 0], [72, 0]], fRf: [[0, 0], [8, 0], [16, -0.12], [50, -0.12], [66, 0], [72, 0]], fLf: [[0, 0], [72, 0]], fRo: [[0, 0], [14, 4], [50, 4], [66, 0], [72, 0]], fLo: [[0, 0], [14, 4], [50, 4], [66, 0], [72, 0]],
    mo: [[0, 0], [7, 4], [46, 6], [58, 0]], eo: [[0, 1], [6, 0.7], [9, 1.22], [44, 1.18], [54, 0.85], [62, 1], [72, 1]], em: [[0, 0], [52, 1], [56, 0]], by: [[0, 0], [4, -2], [9, 8], [44, 7], [60, 0], [72, 0]], bt: [[0, 0], [9, -10], [46, -10], [62, 0], [72, 0]] },
    vch: { side: { aRp: [[0, -4], [4, -14], [10, 66], [16, 56], [46, 52], [62, -2], [72, -4]], eRp: [[0, 12], [4, 6], [10, 150], [16, 134], [20, 144], [24, 136], [46, 138], [62, 18], [72, 12]], eRb: [[0, 8], [4, 4], [10, 30], [46, 26], [62, 10], [72, 8]], aLp: [[0, -4], [4, -14], [11, 78], [17, 68], [46, 64], [62, -2], [72, -4]], eLp: [[0, 12], [4, 6], [11, 142], [17, 126], [21, 136], [25, 128], [46, 130], [62, 18], [72, 12]], eLb: [[0, 8], [4, 4], [11, 30], [46, 26], [62, 10], [72, 8]] } } },
  { id: 'point', n: 'Apontar', icon: 'point', dur: 96, hint: 'Estende o braço, aponta e olha para lá', kf: every(96, 4), ch: {
    aRp: [[0, 48], [8, 58], [48, 56], [96, 48]], aRb: [[0, 56], [8, 62], [52, 58], [96, 56]], eRp: [[0, 66], [8, 84], [14, 76], [20, 82], [50, 78], [56, 86], [62, 76], [70, 80], [96, 66]], eRb: [[0, 72], [8, 96], [14, 90], [20, 94], [96, 72]], hRs: [[0, 3]], hRr: [[0, 0], [8, -6], [20, 0], [56, -8], [66, 0], [96, 0]], ft: [[0, 0]],
    aLp: [[0, -36], [96, -36]], aLb: [[0, 44], [48, 46], [96, 44]], eLp: [[0, 24], [96, 24]], eLb: [[0, -36], [96, -36]], hLs: [[0, 2]],
    lean: [[0, 3], [10, 7], [24, 5], [58, 7], [96, 3]], roll: [[0, -1], [10, -3], [96, -1]], hs: [[0, -2], [10, -3.5], [96, -2]], hq: [[0, -3], [10, -8], [50, -6], [58, -9], [96, -3]], hp: [[0, 0], [10, 3], [20, -1], [56, 3], [70, -1], [96, 0]], hw: [[0, -3], [10, -6], [96, -3]],
    fRf: [[0, 0.06], [96, 0.06]], fRo: [[0, 1], [96, 1]], sh: [[0, 0], [10, 2], [96, 0]], em: blink(40, 84), mo: [[0, 0], [8, 1], [16, 0], [52, 6], [56, 2], [62, 0]], by: [[0, 2], [10, 5], [30, 3], [58, 6], [96, 2]] }, vch: { side: { aRp: [[0, 72], [8, 84], [48, 82], [96, 72]], aRb: [[0, 8], [96, 8]], eRp: [[0, 82], [8, 100], [14, 92], [20, 98], [50, 94], [56, 102], [62, 92], [96, 82]], eRb: [[0, 6], [96, 6]] }, q: { aRp: [[0, 88], [8, 100], [48, 98], [96, 88]], aRb: [[0, -24], [96, -24]], eRp: [[0, 92], [8, 108], [14, 100], [20, 106], [50, 102], [56, 110], [62, 100], [96, 92]], eRb: [[0, -20], [96, -20]] } } },
  { id: 'shrug', n: 'Encolher os ombros', icon: 'shrug', dur: 96, stay: 48, mid: [30, 62], hint: '«Sei lá»: ombros para cima e palmas abertas', kf: every(96, 4), ch: {
    sh: [[0, 0], [8, -1.5], [20, 8], [30, 6.5], [62, 6.5], [80, -0.5], [96, 0]], aRp: [[0, -4], [8, -6], [22, 4], [62, 4], [80, -4], [96, -4]], aRb: [[0, 13], [8, 8], [22, 24], [30, 22], [62, 22], [80, 14], [96, 13]], eRp: [[0, 12], [8, 8], [22, 74], [30, 68], [62, 68], [80, 14], [96, 12]], eRb: [[0, 8], [8, 6], [22, 74], [30, 68], [62, 68], [80, 12], [96, 8]],
    aLp: [[0, -4], [8, -6], [22, 4], [62, 4], [80, -4], [96, -4]], aLb: [[0, 13], [8, 8], [22, 24], [30, 22], [62, 22], [80, 14], [96, 13]], eLp: [[0, 12], [8, 8], [22, 74], [30, 68], [62, 68], [80, 14], [96, 12]], eLb: [[0, 8], [8, 6], [22, 74], [30, 68], [62, 68], [80, 12], [96, 8]],
    hRs: [[0, 0], [12, 1], [76, 0]], hLs: [[0, 0], [12, 1], [76, 0]], hq: [[0, 0], [22, 11], [30, 9], [62, 9], [82, 0], [96, 0]], hp: [[0, 0], [8, 3], [22, -3], [62, -3], [82, 1], [96, 0]], lean: [[0, 1.5], [22, -2], [62, -2], [84, 2], [96, 1.5]], hw: [[0, 0], [30, -4], [46, 4], [62, -3], [96, 0]],
    by: [[0, 0], [20, 7], [62, 6], [80, 0], [96, 0]], bt: [[0, 0], [20, -12], [62, -12], [80, 0], [96, 0]], mo: [[0, 0], [16, 6], [40, 10], [70, 0]], eo: [[0, 1], [22, 1.08], [62, 1.08], [96, 1]], em: blink(44, 72) } },
  { id: 'laugh', n: 'Rir', icon: 'laugh', dur: 48, hint: 'Gargalhada de mãos na barriga', kf: every(48, 3), ch: {
    lean: [[0, -8], [6, 2], [12, -9], [18, 1], [24, -10], [30, 3], [36, -11], [42, 6], [48, -8]], hp: [[0, -14], [6, -4], [12, -16], [18, -6], [24, -16], [30, -2], [36, -12], [42, 8], [48, -14]], hq: [[0, -3], [24, 5], [48, -3]], roll: [[0, -1], [24, 2], [48, -1]],
    hy: [[0, 0.02], [6, 0.055], [12, 0.02], [18, 0.055], [24, 0.02], [30, 0.06], [36, 0.02], [42, 0.08], [48, 0.02]], sh: [[0, 4], [6, 0], [12, 4.5], [18, 0], [24, 4.5], [30, 0], [36, 4], [42, -1], [48, 4]], sq: [[0, 0.05], [6, -0.07], [12, 0.05], [18, -0.07], [24, 0.06], [30, -0.08], [36, 0.05], [42, -0.1], [48, 0.05]],
    aRp: [[0, 7], [48, 7]], aRb: [[0, 22], [12, 26], [24, 22], [36, 26], [48, 22]], eRp: [[0, 76], [6, 80], [12, 74], [18, 80], [24, 74], [30, 82], [36, 74], [42, 84], [48, 76]], eRb: [[0, -58], [48, -58]], aLp: [[0, 7], [48, 7]], aLb: [[0, 22], [12, 26], [24, 22], [36, 26], [48, 22]], eLp: [[0, 76], [6, 80], [12, 74], [18, 80], [24, 74], [30, 82], [36, 74], [42, 84], [48, 76]], eLb: [[0, -58], [48, -58]],
    fRo: [[0, 4], [48, 4]], fLo: [[0, 4], [48, 4]], em: [[0, 2]], mo: [[0, 9], [6, 1], [12, 9], [18, 1], [24, 9], [30, 1], [36, 9], [42, 2]], by: [[0, 4], [24, 6], [48, 4]] } },
  { id: 'dance', n: 'Dançar', icon: 'dance', dur: 48, hint: 'Balança as ancas e marca o compasso com os braços', kf: every(48, 3), ch: {
    hs: [[0, -7], [12, 7], [24, -7], [36, 7], [48, -7]], hr: [[0, 8], [12, -8], [24, 8], [36, -8], [48, 8]], roll: [[0, -6], [12, 6], [24, -6], [36, 6], [48, -6]], hq: [[0, 8], [12, -8], [24, 8], [36, -8], [48, 8]], hp: [[0, 4], [6, -3], [12, 4], [18, -3], [24, 4], [30, -3], [36, 4], [42, -3], [48, 4]],
    hy: [[0, 0.07], [6, 0.015], [12, 0.07], [18, 0.015], [24, 0.07], [30, 0.015], [36, 0.07], [42, 0.015], [48, 0.07]], sh: [[0, 0], [6, 3], [12, 0], [18, 3], [24, 0], [30, 3], [36, 0], [42, 3], [48, 0]],
    aRb: [[0, 100], [12, 112], [24, 22], [36, 30], [48, 100]], eRb: [[0, 160], [12, 176], [24, -20], [36, -30], [48, 160]], aRp: [[0, 14], [24, 8], [48, 14]], eRp: [[0, 30], [24, 96], [36, 108], [48, 30]],
    aLb: [[0, 22], [12, 30], [24, 100], [36, 112], [48, 22]], eLb: [[0, -20], [12, -30], [24, 160], [36, 176], [48, -20]], aLp: [[0, 8], [24, 14], [48, 8]], eLp: [[0, 96], [12, 108], [24, 30], [48, 96]],
    hRs: [[0, 1], [24, 2]], hLs: [[0, 2], [24, 1]], fRu: [[0, 0], [6, 0], [12, 0], [30, 0], [36, 0.09], [42, 0], [48, 0]], fLu: [[0, 0], [6, 0], [12, 0.09], [18, 0], [48, 0]], fRo: [[0, 5], [48, 5]], fLo: [[0, 5], [48, 5]], fRp: [[0, 0], [36, -18], [42, 0], [48, 0]], fLp: [[0, 0], [12, -18], [18, 0], [48, 0]],
    em: [[0, 2]], mo: [[0, 9], [24, 1], [30, 9]], by: [[0, 3], [48, 3]] } },
  { id: 'bow', n: 'Vénia', icon: 'bow', dur: 72, whole: true, hint: 'Agradece com uma vénia, de mão ao peito', kf: [0, 4, 8, 12, 16, 20, 24, 30, 36, 42, 48, 52, 56, 60, 66, 72], fixed: ['em', 'mo'], ch: {
    lean: [[0, 1.5], [8, -5], [24, 46], [30, 49], [44, 47], [58, -3], [66, 2], [72, 1.5]], hp: [[0, 0], [8, -6], [24, 20], [44, 22], [58, -5], [66, 1], [72, 0]], hy: [[0, 0], [8, -0.004], [26, 0.05], [44, 0.05], [58, 0], [72, 0]], hf: [[0, 0], [26, -0.09], [44, -0.09], [60, 0], [72, 0]],
    aRp: [[0, -4], [8, -14], [22, -34], [44, -34], [60, -6], [72, -4]], aRb: [[0, 13], [8, 24], [22, 4], [44, 4], [60, 14], [72, 13]], eRp: [[0, 12], [8, 26], [22, 96], [44, 96], [60, 14], [72, 12]], eRb: [[0, 8], [8, 30], [22, -46], [44, -46], [60, 8], [72, 8]],
    aLp: [[0, -4], [22, -26], [44, -26], [60, -4], [72, -4]], aLb: [[0, 13], [8, 24], [22, 38], [44, 38], [60, 14], [72, 13]], eLp: [[0, 12], [22, 10], [44, 10], [72, 12]], eLb: [[0, 8], [22, 26], [44, 26], [72, 8]],
    hRs: [[0, 0], [10, 1], [56, 0]], hLs: [[0, 0], [10, 1], [56, 0]], fRf: [[0, 0], [72, 0]], fLf: [[0, 0], [72, 0]], mo: [[0, 0], [6, 9], [20, 0], [52, 9], [66, 0]], em: [[0, 2], [20, 1], [46, 2], [68, 0]], by: [[0, 0], [8, 3], [24, 0], [52, 4], [72, 0]] } },
];
const byAction = new Map<string, ActDef>(), gen = () => (era.rc17 ? 'p' : '') + (era.rc20 ? 'r' : '') + (era.g20 ? 's' : ''), inUse = (a: ActDef) => (era.rc20 ? a : era.g20 ? tune(a) : tune21(tune(a)));
/** Ações que se podem juntar por cima de outra, só com os braços e o rosto: «walk+wave» anda e acena. */
export const OVER: ActionId[] = ['wave', 'talk', 'happy', 'sad', 'angry', 'clap', 'think', 'point', 'laugh'];
export const splitAction = (id: string): [ActionId, ActionId | null] => { const [a, b] = id.split('+'); return [a as ActionId, (b as ActionId) || null]; };
export function actionDef(id: ActionId): ActDef {
  const key = id + '|' + (era.rc20 ? 'r' : '') + (era.g20 ? 's' : ''); let d = byAction.get(key); if (d) return d; const [a, b] = splitAction(id), A = inUse(ACTIONS.find((x) => x.id === a) ?? ACTIONS[0]), B0 = b ? ACTIONS.find((x) => x.id === b) : undefined, B = B0 && (B0.id === A.id ? A : inUse(B0)); d = A;
  if (B && B !== A && !A.whole && !A.mid) { // o ciclo passa a ser um número inteiro de passos, para as pernas não saltarem quando os braços recomeçam
    const m = Math.max(1, Math.round(B.dur / A.dur)), n = Math.max(1, Math.round((A.dur * m) / B.dur)), dur = A.dur * m, kf = [...new Set([...Array.from({ length: m }, (_, i) => A.kf.map((f) => f + i * A.dur)).flat(), ...Array.from({ length: n }, (_, i) => B.kf.map((f) => Math.round(((f + i * B.dur) / (n * B.dur)) * dur))).flat()])].sort((x, y) => x - y), adv = A.advance;
    d = { ...A, id: id as ActionId, n: `${A.n} + ${B.n}`, dur, kf, ch: {}, vch: undefined, fixed: undefined, pose: undefined, mix: { a: A, b: B, m, n }, ...(adv ? { advance: (k: number) => adv(k) * m } : {}) };
  }
  byAction.set(key, d); return d;
}

export type VB = 'front' | 'q' | 'side' | 'back';
const curves = new Map<string, Partial<Record<Chan, (t: number) => number>>>();
export function poseAt(a: ActDef, t: number, k: number, vb: VB = 'front'): Pose {
  if (a.mix) { const { a: A, b: B, n } = a.mix, P = { ...poseAt(A, t >= a.dur ? A.dur : t % A.dur, k, vb) }, u = (t / a.dur) * n, Q = poseAt(B, t >= a.dur ? B.dur : (u % 1) * B.dur, k, vb), one = B.id === 'wave'; for (const c in P) if ((one ? /^([aehkxyz]R|ft)/ : /^([aehkxyz][RL]|ft|ko|pm)/).test(c) || /^(em|mo|by|bt|ld|lt|eo|te|fx)$/.test(c)) P[c as Chan] = Q[c as Chan]; return P; }
  const ck = a.id + vb + gen(), fix = era.rc17 ? undefined : a.v18; let cv = curves.get(ck); if (!cv) { cv = {}; for (const [c, q] of Object.entries({ ...a.ch, ...fix?.ch, ...a.vch?.[vb], ...fix?.vch?.[vb] }) as [Chan, KF[]][]) cv[c] = HOLD.has(c) ? (x) => { let v = q[0][1]; for (const [f, w] of q) if (f <= x + 1e-6) v = w; return v; } : curve(q, Math.abs(q[0][1] - q[q.length - 1][1]) < 1e-6); curves.set(ck, cv); }
  const P: Pose = { ...REST }; for (const c in cv) { const ch = c as Chan, v = cv[ch]!(t); P[ch] = HOLD.has(ch) || a.fixed?.includes(ch) || ch === 'si' || ch === 'se' || ch === 'te' || ch === 'eo' || /^(k[RL]|ko|pm|[yz][RL])$/.test(ch) ? v : /^x[RL]$/.test(ch) ? v * clamp(0.35 + 0.65 * k, 0.4, 1.3) : REST[ch] + (v - REST[ch]) * (['hy', 'air', 'hf'].includes(ch) ? clamp(k, 0.3, 1.45) : /^[ae]/.test(ch) ? clamp(0.35 + 0.65 * k, 0.4, 1.3) : k); }
  if (a.pose) Object.assign(P, a.pose(t, k));
  if (P.ld) P.ld = clamp(P.ld, 0, 0.72); return P;
}

// ───────────── trilhas ─────────────
export type PartTracks = Record<string, Track>; // «parte.propriedade» → trilha
export interface Baked { tracks: PartTracks; dur: number; /** duração de um ciclo */ span: number }
const prop0 = (k: string) => k.slice(k.lastIndexOf('.') + 1);
const DISCRETE = /\.(hand|eye|viseme)$|(lid[RL]|tear[RL]|fx)\.opacity$|^head\.z$|neck\.opacity$/;
const REF: Record<string, number> = {}; for (const p of ['scaleX', 'scaleY', 'opacity']) REF[p] = 1;
const memo = new WeakMap<Recipe['parts'], Map<string, Baked>>();
/** Quadros de um ciclo. Nas ações inteiras (saltar), uma duração escolhida muda o ritmo em vez de cortar o movimento. */
export function cycleDur(c: Clip, fps: number): number {
  const a = actionDef(c.action), base = Math.max(4, Math.round((a.dur * fps) / 24 / clamp(c.speed, 0.2, 4))); if (!a.whole || !c.secs) return base;
  const len = Math.max(4, Math.round(c.secs * fps)), n = Math.max(1, Math.round(len / base)); return Math.round(clamp(len / n, base * 0.5, base * 1.9));
}
/** Quadros que o trecho ocupa na sequência (Infinity: sem fim). */
export const clipLen = (c: Clip, fps: number): number => (c.secs ? Math.max(6, Math.round(c.secs * fps)) : c.times ? cycleDur(c, fps) * Math.max(1, c.times) : Infinity);
/** Uma ação numa vista, do quadro 0 ao fim do ciclo. */
export function bake(r: Recipe, view: View, c: Clip, fps: number): Baked {
  const m = measure(r, view), dur = cycleDur(c, fps), key = [view, c.action, dur, c.power, fps, JSON.stringify(m), r.parts.hair, r.parts.eyes, r.parts.top, r.parts.seat, (era.old ? 'o' : '') + (era.rc18 ? 'q' : '') + gen()].join('|'), at = memo.get(r.parts) ?? new Map<string, Baked>(); memo.set(r.parts, at);
  let b = at.get(key);
  if (!b) {
    const a = actionDef(c.action), F = [...new Set((era.old || a.id !== 'jump' ? a.kf : [...a.kf, 9, 11, 13, 15, 32, 34, 36, 40, 45]).map((f) => Math.round((f / a.dur) * dur)))].sort((x, y) => x - y), T = (f: number) => (f / dur) * a.dur, rest = project(r, m, view, REST);
    const rows = F.map((f) => project(r, m, view, poseAt(a, T(f), c.power, VIEWS[view].base))), hair = r.parts.hair !== 'careca' ? sway(r, m, view, a, c.power, dur, T) : null; if (hair) rows.forEach((q, i) => { q['hairB.rotation'] = hair[F[i]]; }), (rest['hairB.rotation'] = 0);
    const tracks: PartTracks = {}; let dense: Vals[] | null = null; // todos os quadros do ciclo, projetados uma vez só
    for (const k of Object.keys(rows[0])) {
      let v = rows.map((q) => q[k]); const base = rest[k] ?? 0;
      if (DISCRETE.test(k)) { // trocas de desenho: chaves «hold» nos quadros exatos da ação
        let all = (dense ??= Array.from({ length: dur + 1 }, (_, f) => project(r, m, view, poseAt(a, T(f), c.power, VIEWS[view].base)))).map((q) => q[k]); const ks: Key[] = [];
        if (!era.rc17 && /^hand[RL]\.hand$/.test(k)) { const q = k[4] as Side, on: boolean[] = []; let was: boolean | undefined; for (let pass = 0; pass < 2; pass++) dense.forEach((row, f) => { was = supinate(handTurn(row, q, VIEWS[view].base), was); on[f] = was; }); all = all.map((x, f) => { const h = Math.round(x) % 7; return h + (on[f] || (h === 3 && !era.rc18 && VIEWS[view].base === 'front') ? 7 : 0); }); /* de frente, quem aponta mostra a palma */ }
        all.forEach((x, f) => { if (!f || x !== all[f - 1]) ks.push({ f, v: r3(x), i: 'hold' }); });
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

// ───────────── sequências ─────────────
/** Um trecho já colocado no tempo. `w`: quadros da passagem de entrada; `exit`: tem de sair antes do trecho seguinte (levantar-se). */
export interface Seg { c: Clip; a: ActDef; dur: number; at: number; len: number; w: number; exit: boolean; /** posição na receita; -1 = pausa automática */ ci: number; /** geração 21: quadros já andados no ciclo quando o trecho começa, para o pé entrar no passo certo */ ph?: number }
export interface Plan { segs: Seg[]; loop: boolean; /** fim da sequência; com repetição, é o período */ total: number; /** passagem do fim para o início */ tail: number }
/** Tempo da ação (nas unidades dela) no quadro local `l`. Fora do trecho a ação continua, para a passagem nunca partir de uma pose parada. */
function timeIn(s: Seg, l: number): number {
  const { a, dur, len } = s, k = dur / a.dur || 1;
  if (!a.mid) { if (a.whole) { if (l <= 0) return 0; const n = Number.isFinite(len) ? Math.max(1, Math.floor((len + 1) / dur)) : Infinity; if (l >= n * dur) return a.dur; } const x = (((l + (s.ph ?? 0)) % dur) + dur) % dur; return x / k; }
  if (l <= 0) return 0; const [m0, m1] = a.mid, q = midOf(s); if (l < q.i) return q.i > 0 ? (l / q.i) * m0 : m0;
  if (s.exit && l >= len - q.o) return q.o > 0 ? Math.min(a.dur, m1 + ((l - (len - q.o)) / q.o) * (a.dur - m1)) : a.dur; return q.b > 0 ? m0 + (((l - q.i) % q.b) / q.b) * (m1 - m0) : m0;
}
/** Entrar, permanecer e sair, em quadros: a permanência leva um número inteiro de repetições para não haver emendas. */
function midOf(s: Seg): { i: number; b: number; n: number; o: number } {
  const k = s.dur / s.a.dur, [m0, m1] = s.a.mid!, B = (m1 - m0) * k; let i = m0 * k, o = s.exit ? (s.a.dur - m1) * k : 0; if (!Number.isFinite(s.len)) return { i: Math.round(i), b: Math.round(B), n: Infinity, o: 0 };
  if (i + o > s.len) { const z = s.len / (i + o); i *= z; o *= z; } i = Math.round(i); o = Math.round(o); const left = s.len - i - o, n = left < B * 0.4 ? 0 : Math.max(1, Math.round(left / B)); return { i, b: n ? left / n : 0, n, o };
}
const poseOf = (s: Seg, f: number, vb: VB): Pose => poseAt(s.a, timeIn(s, f - s.at), s.c.power, vb);
/** Quadros que a passagem precisa para nenhum membro disparar, conforme a distância entre as duas poses. */
function need(A: Pose, B: Pose, fps: number): number {
  let q = 0; for (const c in A) { const h = c as Chan, d = Math.abs(A[h] - B[h]); if (HOLD.has(h)) continue; if (/^[ae][RL]/.test(c)) q = Math.max(q, d / 9.5); else if (/^k[RL]$/.test(c)) q = Math.max(q, d * 13); else if (h === 'si') q = Math.max(q, d * 20); else if (h === 'lean' || h === 'hp') q = Math.max(q, d / 3.4); else if (/^f[RL][fu]$/.test(c) || h === 'hf' || h === 'air' || h === 'hy') q = Math.max(q, 6 + d * 17); else if (/^h[qw]$|roll/.test(c)) q = Math.max(q, d / 2); }
  return Math.round((clamp(q, 6, 24) * fps) / 24);
}
/** Entrar no passo: de andar para correr, os dois ciclos cruzam-se com o mesmo pé no chão; de parado, a passagem acaba no primeiro contacto. */
function enter(A: Seg, B: Seg) {
  if (!B.a.advance || B.a.whole || B.a.mid) return; const half = B.w / 2; if (A.a.advance && !A.a.whole && !A.a.mid) { const f = ((B.at + half - A.at + (A.ph ?? 0)) / A.dur) % 1; B.ph = Math.round((((f * B.dur - half) % B.dur) + B.dur) % B.dur); } else B.ph = (B.dur - (B.w % B.dur)) % B.dur;
}
export function plan(r: Recipe, fps: number): Plan {
  const src = r.clips.map((c, ci) => ({ c, ci })).sort((a, b) => a.c.at - b.c.at), segs: Seg[] = [], put = (c: Clip, ci: number, at: number, len: number) => segs.push({ c, a: actionDef(c.action), dur: cycleDur(c, fps), at, len, w: 0, exit: false, ci }), pause = (at: number, len: number) => put({ id: 'pausa', action: 'idle', speed: 1, power: 1, times: 0, at, blend: 14 }, -1, at, len), loop = !!r.loop && src.length > 1;
  if (!src.length) return { segs, loop: false, total: fps * 2, tail: 0 };
  if (src[0].c.at > 0) pause(0, src[0].c.at);
  src.forEach(({ c, ci }, i) => {
    const last = i === src.length - 1, next = last ? Infinity : src[i + 1].c.at, a = actionDef(c.action); let len = clipLen(c, fps); if (!last) { const room = Math.max(1, next - c.at); if (len < room - fps * 0.4) { put(c, ci, c.at, Math.max(1, len)); pause(c.at + Math.max(1, len), Math.max(1, room - Math.max(1, len))); return; } len = room; }
    else if (loop) { if (!Number.isFinite(len)) len = cycleDur(c, fps); } else if (a.mid) len = Infinity;
    put(c, ci, c.at, last ? Math.max(2, len) : Math.max(1, len)); if (last && !loop && Number.isFinite(len)) pause(c.at + Math.max(2, len), Infinity); // acaba e fica a respirar, em vez de congelar
  });
  segs.forEach((s, i) => { s.exit = !!s.a.mid && Number.isFinite(s.len) && (i < segs.length - 1 || loop); });
  const wOf = (A: Seg, B: Seg, f: number, bat: number) => { const x = Math.max(((B.ci < 0 ? 14 : B.c.blend || 12) * fps) / 24, need(poseOf(A, f, 'side'), poseAt(B.a, timeIn(B, 0), B.c.power, 'side'), fps)); void bat; return Math.round(x); };
  segs.forEach((s, i) => { if (i) s.w = Math.max(1, Math.round(Math.min(wOf(segs[i - 1], s, s.at, s.at), s.a.mid ? midOf(s).i : Infinity, s.a.whole ? s.dur * 0.14 + 4 : Infinity, s.len * 0.7))); if (i && !era.g20) enter(segs[i - 1], s); });
  const L = segs[segs.length - 1], total = Number.isFinite(L.len) ? L.at + L.len : L.at + (L.a.mid ? midOf(L).i + midOf(L).b : L.dur * Math.max(1, Math.ceil(L.w / L.dur))); let tail = 0;
  if (loop) { tail = Math.round(Math.min(wOf(L, segs[0], total, total), (L.len - L.w) * 0.8, L.a.whole ? L.dur * 0.2 : Infinity)); if (segs[0].a.mid || segs[0].a.whole || L.exit) tail = Math.max(2, Math.min(tail, 14)); }
  return { segs, loop, total, tail };
}
/** Mistura duas poses como um corpo faria: a cabeça vai à frente, os braços seguem, e os pés dão passos em vez de deslizar. */
export function mixPose(A: Pose, B: Pose, t: number): Pose {
  if (t <= 0) return A; if (t >= 1) return B; const P: Pose = { ...B }, body = sm(t), head = sm(clamp(t * 1.2, 0, 1)), arm = sm(clamp((t - 0.05) / 0.95, 0, 1));
  for (const c in P) { const h = c as Chan; if (/^f[RL]/.test(c)) continue; P[h] = HOLD.has(h) ? (t < 0.5 ? A[h] : B[h]) : lerp(A[h], B[h], /^(hp|hq|hw|by|bt|ld|lt|lx|ly)$/.test(c) ? head : /^([aehkxyz][RL]|ko|pm)/.test(c) ? arm : body); }
  const at = (X: Pose, q: Side) => ({ f: X[`f${q}f`], u: X[`f${q}u`], o: X[`f${q}o`], p: X[`f${q}p`] }), dist = (q: Side) => Math.hypot(B[`f${q}f`] - A[`f${q}f`], (B[`f${q}o`] - A[`f${q}o`]) / 100), seated = Math.max(A.si, B.si), order = [...SIDES].sort((x, y) => A[`f${y}u`] - A[`f${x}u`] || A[`f${x}f`] - A[`f${y}f`]), both = dist('R') > 0.03 && dist('L') > 0.03; let step = 0;
  order.forEach((q, i) => {
    const a = at(A, q), b = at(B, q), d = dist(q), tt = both ? clamp((t - (i ? 0.3 : 0)) / 0.7, 0, 1) : t, e = sm(tt), hop = Math.sin(Math.PI * tt), ground = a.u < 0.03 && b.u < 0.03, lift = d > 0.03 && ground ? Math.min(0.12, 0.035 + d * 0.3) * (1 - seated * 0.8) : 0; step = Math.max(step, lift * hop);
    P[`f${q}f`] = lerp(a.f, b.f, e); P[`f${q}o`] = lerp(a.o, b.o, e); P[`f${q}u`] = Math.max(0, lerp(a.u, b.u, e) + lift * hop); P[`f${q}p`] = lerp(a.p, b.p, e) - lift * hop * 110;
  });
  P.hy += step * 0.22; return P;
}
/** Quadros da ação já preparada (`bake`) que caem em cada intervalo do plano. */
function pieces(s: Seg, b: Baked): [number, number, number, number][] { // [origem0, origem1, destino0, destino1]
  const o: [number, number, number, number][] = [], end = Number.isFinite(s.len) ? s.at + s.len : s.at + (s.a.mid ? midOf(s).i + midOf(s).b : s.dur * (Math.max(1, Math.ceil(s.w / s.dur)) + 1));
  if (s.a.mid) { const q = midOf(s), k = b.dur / s.a.dur, [m0, m1] = s.a.mid; o.push([0, m0 * k, s.at, s.at + q.i]); for (let i = 0; i < (Number.isFinite(q.n) ? q.n : 1); i++) o.push([m0 * k, m1 * k, s.at + q.i + i * q.b, s.at + q.i + (i + 1) * q.b]); if (q.o) o.push([m1 * k, b.dur, s.at + s.len - q.o, s.at + s.len]); return o; }
  for (let x = s.at - (s.ph ?? 0); x < end; x += s.dur) o.push([0, b.dur, x, x + s.dur]); return o;
}
/** Passagens já projetadas: mudar a duração de uma ação não refaz as das outras. */
const passes = new Map<string, Vals[]>();
/** Tira as chaves que a reta entre as vizinhas já explica: a timeline fica limpa e o projeto leve, sem diferença visível. */
function thin(k: Key[], tol: number, keep: Set<number>): Key[] {
  const o: Key[] = []; let i = 0; while (i < k.length) { o.push(k[i]); if (k[i].i !== 'linear') { i++; continue; } let e = i + 1; while (e + 1 < k.length && k[e].i === 'linear' && !keep.has(k[e].f)) { const a = k[i], b = k[e + 1]; let fine = true; for (let j = i + 1; j <= e; j++) if (Math.abs(k[j].v - lerp(a.v, b.v, (k[j].f - a.f) / (b.f - a.f))) > tol) { fine = false; break; } if (!fine) break; e++; } i = e; } return o;
}
/** Todas as trilhas do personagem: «vista/parte» → propriedade → trilha. `facing`: vista em uso, para o deslocamento no cenário. */
export function compose(r: Recipe, fps: number, facing = 0, views: View[] = viewsOf(r)): Record<string, Record<string, Track>> {
  const out: Record<string, Record<string, Track>> = {}, put = (part: string, prop: string, t: Track) => { (out[part] ??= {})[prop] = t; }, pl = plan(r, fps), S = pl.segs, N = S.length; if (!N) return out; let shared: View | null = null;
  for (const v of views) {
    const bk = S.map((s) => bake(r, v, s.c, fps)), clean = S.map((s) => (s.c.keys ? bake(r, v, { ...s.c, keys: undefined }, fps) : null)), m = measure(r, v), rest = project(r, m, v, REST), vb = VIEWS[v].base, mk = JSON.stringify(m) + r.parts.eyes + r.parts.top + r.parts.seat + (era.old ? 'o' : '') + gen(), keys = new Set(bk.flatMap((b) => Object.keys(b.tracks)));
    const raw = (b: Baked, i: number, k: string, f: number): number => { const t = b.tracks[k]; return t ? evalTrack({ k: t.k }, (timeIn(S[i], f - S[i].at) / S[i].a.dur) * b.dur) ?? 0 : rest[k] ?? REF[k.slice(k.lastIndexOf('.') + 1)] ?? 0; }, val = (i: number, k: string, f: number) => raw(bk[i], i, k, f), own = (i: number, k: string, f: number) => (clean[i] && S[i].c.keys![`${v}/${k}`] ? val(i, k, f) - raw(clean[i]!, i, k, f) : 0);
    // passagens: pose misturada, projetada com as medidas do personagem, mais o que foi retocado à mão em cada ação
    const passage = (ia: number, ib: number, a: number, w: number, shift: number) => { const F: number[] = []; for (let f = a; f < a + w; f += w > 6 ? 2 : 1) F.push(f); F.push(a + w); const A = S[ia], B = S[ib], sig = (s: Seg, l: number) => [s.a.id, s.dur, s.len, s.exit, s.c.power, l].join(','), id = [v, mk, sig(A, a - A.at), sig(B, a - shift - B.at), w].join('|'); let rows = passes.get(id); if (!rows) { rows = F.map((f) => project(r, m, v, mixPose(poseOf(A, f, vb), poseOf(B, f - shift, vb), (f - a) / w))); if (passes.size > 240) passes.clear(); passes.set(id, rows); } return { ia, ib, a, w, shift, F, rows }; };
    const pass = S.map((s, i) => (i && s.w ? passage(i - 1, i, s.at, s.w, 0) : null)), tail = pl.loop && pl.tail ? passage(N - 1, 0, pl.total - pl.tail, pl.tail, pl.total) : null;
    for (const k of keys) {
      const i = k.lastIndexOf('.'), part = k.slice(0, i), prop = k.slice(i + 1); if (part === 'shadow' && shared && shared !== v) continue;
      const t = line(k); if (t) put(part === 'shadow' ? 'shadow' : part === 'rig' ? v : `${v}/${part}`, prop, t);
    }
    if (!era.g20 && vb !== 'back') for (const q of vb === 'side' ? [VIEWS[v].near] : SIDES) { const row = out[`${v}/eye${q}`] ??= {}, has = row.eye, spots = S.filter((s) => s.a.advance && !s.a.mix); if (!spots.length) { if (!Object.keys(row).length) delete out[`${v}/eye${q}`]; continue; } const z = fps / 24; if (N === 1 && !pl.loop) { if (!has) row.eye = { k: BLINKS.map(([f, x]) => ({ f: Math.round(f * z), v: x, i: 'hold' })), cycle: 'loop' }; continue; } const keys = new Map((has?.k ?? [{ f: 0, v: 0, i: 'hold' as const }]).map((k) => [k.f, { ...k }])); for (const s of spots) { const a = s.at + s.w + 4, b = Math.min(s.at + s.len, pl.total) - 8; for (let c = a; c < b; c += 96 * z) for (const [f, x] of BLINKS) { const g = Math.round(c + f * z); if (g < b && !keys.has(g)) keys.set(g, { f: g, v: x, i: 'hold' }); } } row.eye = { ...(has ?? {}), k: [...keys.values()].sort((x, y) => x.f - y.f) }; }
    shared ??= v;
    function line(k: string): Track | null {
      const disc = DISCRETE.test(k), rot = /rotation$/.test(k), one = N === 1 && !pl.loop; // a viragem da mão segue o braço também durante as passagens
      const turns = !era.rc17 && /^hand[RL]\.hand$/.test(k) && !S.some((s) => s.c.keys?.[`${v}/${k}`]), late = disc && !turns; if (one && !S[0].a.mid) { const t = bk[0].tracks[k]; if (!t) return null; return t.k.length === 1 ? { k: t.k.map((q) => ({ ...q })) } : { k: t.k.map((q) => ({ ...q })), cycle: 'loop' }; }
      const o: Key[] = []; let turn = 0; const push = (f: number, x: number, how: Partial<Key> = {}) => { f = Math.round(f); if (o.length && o[o.length - 1].f >= f) return; o.push({ f, v: r3(x + (disc ? 0 : turn)), i: disc ? 'hold' : 'linear', ...how }); };
      const mix = (p: NonNullable<(typeof pass)[0]>) => {
        const A = (f: number) => val(p.ia, k, f), B = (f: number) => val(p.ib, k, f - p.shift), e = p.a + p.w;
        if (turns) { p.F.forEach((f, j) => push(f, p.rows[j][k] ?? 0)); return; }
        if (disc) { const h = p.a + Math.round(p.w / 2), x = B(h); if (/\.eye$/.test(k) && p.w >= 9 && !x && !A(h - 2)) { push(h - 2, 1); push(h + 1, B(h + 1)); } else push(h, x); return; }
        if (k === 'hairB.rotation') { for (const f of p.F) push(f, lerp(A(f), B(f), sm((f - p.a) / p.w))); return; }
        const near = (x: number, y: number) => { if (rot) { while (x - y > 180) x -= 360; while (x - y < -180) x += 360; } return x; }, y0 = A(p.a), base = rest[k] ?? REF[k.slice(k.lastIndexOf('.') + 1)] ?? 0; let prev = y0; const ys = p.F.map((f, j) => { const s = sm((f - p.a) / p.w), x = near((p.rows[j][k] ?? base) + lerp(own(p.ia, k, f), own(p.ib, k, f - p.shift), s), prev); prev = x; return x; });
        const d0 = y0 - ys[0], y1 = B(e), end = near(y1, ys[ys.length - 1]), d1 = end - ys[ys.length - 1]; p.F.forEach((f, j) => push(f, ys[j] + lerp(d0, d1, (f - p.a) / p.w))); turn += end - y1; // meia-volta de diferença: o resto da trilha segue a mesma contagem
      };
      const body = (si: number, from: number, to: number) => {
        const t = bk[si].tracks[k]; if (!t || t.k.length === 1) { const x = t ? t.k[0].v : rest[k] ?? REF[k.slice(k.lastIndexOf('.') + 1)] ?? 0; push(from, x); if (N > 1 || pl.loop) push(to, x); return; }
        push(from, val(si, k, from)); for (const [s0, s1, d0, d1] of pieces(S[si], bk[si])) { if (d1 <= from || d0 >= to) continue; const z = (d1 - d0) / (s1 - s0 || 1), F = (x: number) => d0 + (x - s0) * z;
          for (let j = 0; j < t.k.length; j++) { const q = t.k[j], n = t.k[j + 1], a = F(q.f), b = n ? F(n.f) : a; if (disc) { if (q.f >= s0 - 1e-6 && q.f < s1 - 1e-6 && a > from && a < to) push(a, q.v); continue; } if (!n || b <= Math.max(from, d0) || a >= Math.min(to, d1)) continue;
            const x0 = Math.max(a, from, d0), x1 = Math.min(b, to, d1); if (x0 === a && x1 === b) { if (o.length && o[o.length - 1].f === Math.round(a)) Object.assign(o[o.length - 1], { i: q.i, c: q.c }); else push(a, q.v, { i: q.i, c: q.c }); } else for (let f = Math.ceil(x0); f < x1; f += 2) push(f, val(si, k, f)); } }
        if (!disc) push(to, val(si, k, to - 1e-4));
      };
      S.forEach((s, i) => { const p = pass[i]; if (p) mix(p); const last = i === N - 1, nx = S[i + 1], from = p ? (late ? s.at + Math.round(s.w / 2) + 1 : s.at + s.w + (turns ? 1 : 0)) : s.at, stop = nx ? nx.at + (late ? Math.max(0, Math.round(nx.w / 2) - 2) : 0) : pl.loop ? pl.total - (late ? Math.round(pl.tail / 2) + 2 : pl.tail) : pl.total + (s.a.mid ? 0 : s.dur); if (stop > from) body(i, from, stop); if (last && tail) mix(tail); });
      if (!o.length) return null; const lo = Math.min(...o.map((q) => q.v)), hi = Math.max(...o.map((q) => q.v)); if (hi - lo < 1e-3) return { k: [{ f: 0, v: o[0].v, i: disc ? 'hold' : 'linear' }] };
      const K = disc ? o.filter((q, i) => !i || q.v !== o[i - 1].v || q.f === pl.total) : thin(o, /scale|opacity/.test(prop0(k)) ? 0.0025 : rot ? 0.12 : 0.08, new Set([pl.total]));
      if (pl.loop) { const e = K[K.length - 1]; if (e.f < pl.total) K.push({ f: pl.total, v: disc ? e.v : r3(val(0, k, 0) + turn), i: disc ? 'hold' : 'linear' }); return { k: K, cycle: 'loop' }; }
      const s = S[N - 1], L = Math.round(s.a.mid ? s.at + midOf(s).i : pl.total), e = Math.round(s.a.mid ? pl.total : pl.total + s.dur);
      if (K[K.length - 1].f < e) K.push({ f: e, v: K[K.length - 1].v, i: disc ? 'hold' : 'linear' });
      if (!K.some((q) => q.f === L)) {
        const j = K.findIndex((q) => q.f > L), idx = j < 0 ? K.length : j, prevV = idx > 0 ? K[idx - 1].v : K[0].v;
        K.splice(idx, 0, { f: L, v: disc ? prevV : r3(val(N - 1, k, L) + turn), i: disc ? 'hold' : 'linear' });
      }
      return e > L && K.length > 1 ? { k: K, cycle: 'loop', from: L } : { k: K };
    }
  }
  // deslocamento no cenário: a velocidade cresce e abranda dentro das passagens
  if (r.clips.some((c) => c.travel && actionDef(c.action).advance)) {
    const V = VIEWS[viewByIndex(facing)], g = ground(r, viewByIndex(facing), fps, true), sp = Math.sin(V.psi * RAD), steady: number = pl.total, span = pl.loop ? Math.min(steady * 24, Math.max(steady * 2, fps * 60)) : steady; if (Math.abs(sp) >= 0.2) {
      const ks: Key[] = []; let lastV = NaN; for (let f = 0; f <= span; f++) { const w = g(f + 1) - g(f); if (!f || Math.abs(w - lastV) > 1e-3) { if (!f || f - ks[ks.length - 1].f >= 2 || Math.abs(w) < 1e-6) ks.push({ f, v: r3(g(f)), i: 'linear' }); } lastV = w; }
      ks.push({ f: span, v: r3(g(span)), i: 'linear' }); if (!pl.loop) { const s = S[N - 1], more = s.dur * 40; ks.push({ f: span + more, v: r3(g(span + more)), i: 'linear' }); } put('root', 'x', { k: ks.filter((q, i) => !i || q.f > ks[i - 1].f) });
    }
  }
  return out;
}
const cums = new WeakMap<Clip[], Map<string, (f: number) => number>>();
/** Quanto o corpo avança até ao quadro f. `only`: conta só os trechos que se deslocam no cenário. */
export function ground(r: Recipe, view: View, fps: number, only = false): (f: number) => number {
  const V = VIEWS[view], sp = Math.sin(V.psi * RAD), m = measure(r, view), leg = Math.min(m.U.R + m.D.R, m.U.L + m.D.L), key = [view, fps, only, leg, !!r.loop, r.v].join(), box = cums.get(r.clips) ?? new Map(); cums.set(r.clips, box); let g = box.get(key); if (g) return g;
  const pl = plan(r, fps), S = pl.segs, vel = S.map((s) => (s.a.advance && (!only || s.c.travel) ? (s.a.advance(s.c.power) * leg * sp) / s.dur : 0)), at = (f: number) => { if (!S.length) return 0; let i = S.length - 1; while (i && S[i].at > f) i--; const s = S[i]; if (i && f < s.at + s.w) return lerp(vel[i - 1], vel[i], sm((f - s.at) / s.w)); if (pl.loop && f > pl.total - pl.tail) return lerp(vel[S.length - 1], vel[0], sm((f - pl.total + pl.tail) / pl.tail)); return vel[i]; };
  const n = Math.max(1, Math.round(pl.total)), cum = [0]; for (let f = 0; f < n; f++) cum.push(cum[f] + at(f + 0.5)); const all = cum[n], z = vel[S.length - 1] ?? 0; g = (f: number) => { if (f <= 0) return 0; if (pl.loop) { const c = Math.floor(f / n), q = f - c * n, i = Math.floor(q); return c * all + cum[i] + ((cum[i + 1] ?? cum[i]) - cum[i]) * (q - i); } if (f >= n) return all + (f - n) * z; const i = Math.floor(f); return cum[i] + (cum[i + 1] - cum[i]) * (f - i); };
  if (box.size > 12) box.clear(); box.set(key, g); return g;
}

/** Para onde vai cada quadro quando os tempos da sequência mudam: os retoques feitos numa ação acompanham essa ação. */
export function shiftMap(was: { clips: Clip[]; loop?: boolean } | undefined, r: Recipe, fps: number): ((f: number) => number | null) | null {
  if (!was?.clips?.length) return null; const A = plan({ ...r, clips: was.clips, loop: was.loop }, fps).segs, B = plan(r, fps).segs, sig = (S: Seg[]) => JSON.stringify(S.map((s) => [s.c.id, s.at, s.len, s.dur])); if (sig(A) === sig(B)) return null;
  return (f) => { let i = A.length - 1; while (i && A[i].at > f) i--; const a = A[i], b = B.find((q) => q.ci >= 0 && q.c.id === a.c.id); if (!b) return null; const l = f - a.at; if (a.a.mid && b.a.mid) { const p = midOf(a), q = midOf(b); if (l <= p.i) return Math.round(b.at + (l / p.i) * q.i); if (Number.isFinite(a.len) && l >= a.len - p.o) return Number.isFinite(b.len) ? Math.round(b.at + b.len - (a.len - l)) : null; const x = l - p.i; return !Number.isFinite(b.len) || x <= b.len - q.i - q.o ? Math.round(b.at + q.i + x) : null; } const x = a.a.whole && Number.isFinite(a.len) && Number.isFinite(b.len) ? (l * b.len) / a.len : (l * b.dur) / a.dur; return Number.isFinite(b.len) && x > b.len ? null : Math.round(b.at + x); };
}
/** Leva um retoque para a trilha nova: fica a trilha nova inteira, mais a diferença que a pessoa fez em cada quadro. */
export function carryOver(v: Track, b: Track, now: Track, map: ((f: number) => number | null) | null): Track {
  if (!v.k.length || !b.k.length || !now.k.length || v.k.some((q) => typeof q.v !== 'number')) return { ...v, k: v.k.map((q) => ({ ...q })) }; const to = (f: number) => (map ? map(f) : f), held = v.k.some((q) => q.i === 'hold') && b.k.every((q) => q.i === 'hold');
  const D = v.k.map((q) => ({ q, f: to(q.f), d: q.v - (evalTrack({ k: b.k }, q.f) ?? 0) })).filter((x): x is { q: Key; f: number; d: number } => x.f !== null).sort((x, y) => x.f - y.f), own = D.filter((x) => Math.abs(x.d) > 1e-3); if (!own.length) return { ...now, k: now.k.map((q) => ({ ...q })) };
  if (held) { const at = new Set(own.map((x) => x.f)); return { ...now, k: [...now.k.filter((q) => !at.has(q.f)), ...own.map((x) => ({ ...x.q, f: x.f }))].sort((x, y) => x.f - y.f) }; }
  const off = (f: number) => { if (f <= D[0].f) return D[0].d; const z = D[D.length - 1]; if (f >= z.f) return z.d; let i = 0; while (D[i + 1].f < f) i++; const p = D[i], n = D[i + 1]; return p.d + ((n.d - p.d) * (f - p.f)) / (n.f - p.f || 1); }, have = new Set(now.k.map((q) => q.f));
  return { ...now, k: [...now.k.map((q) => ({ ...q, v: r3(q.v + off(q.f)) })), ...own.filter((x) => !have.has(x.f) && x.f >= 0).map((x) => ({ ...x.q, f: x.f, v: r3((evalTrack({ k: now.k }, x.f) ?? 0) + x.d) }))].sort((x, y) => x.f - y.f) };
}
