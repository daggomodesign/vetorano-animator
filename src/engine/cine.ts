// Câmara de cinema: movimentos por intervalo e seguimento de personagens. Tudo se soma às chaves da câmara sem as alterar, e é
// função do quadro: o mesmo quadro dá sempre a mesma câmara, no palco, na revisão e no ficheiro exportado.
import type { Cam, CamFollow, CamMove, Cine, MoveKind, Obj, Shot } from '../core/types';
import { clamp, lerp } from '../core/util';
import { ap, I, localMat, mul } from './geom';
import { shiftOf, shifted } from './live';
import { evalProps, isPublished } from './scene';

const h1 = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; };
/** Ruído suave em [−1, 1], sem quinas: é o que separa uma câmara na mão de um tremor de computador. */
export const sn = (x: number, seed = 0) => { const i = Math.floor(x), u = x - i, w = u * u * u * (u * (u * 6 - 15) + 10); return lerp(h1(i + seed * 57.31), h1(i + 1 + seed * 57.31), w); };
/** 0: velocidade constante; 1: arranque e chegada muito suaves. */
export const ez = (t: number, s = 1) => { const u = clamp(t, 0, 1); return lerp(u, u * u * u * (u * (u * 6 - 15) + 10), clamp(s, 0, 1)); };
const back = (t: number, o = 1.5) => { const u = clamp(t, 0, 1) - 1; return 1 + (o + 1) * u * u * u + o * u * u; };

export const newCine = (w: number, h: number): Cine => ({ w, h, on: true, moves: [], follow: null, looks: [] });
export const MOVE_INFO: Record<MoveKind, { n: string; hint: string; target?: boolean; dirs?: CamMove['dir'][]; hold?: boolean; speed?: boolean; def: Partial<CamMove> & { sec: number } }> = {
  enter: { n: 'Entrada de câmera', hint: 'chega de fora e assenta no enquadramento', dirs: ['l', 'r', 'u', 'd', 'in', 'out'], def: { a: 0.7, s: 0.9, dir: 'l', sec: 1.6 } },
  exit: { n: 'Saída de câmera', hint: 'deixa a cena no fim do intervalo', dirs: ['l', 'r', 'u', 'd', 'in', 'out'], def: { a: 0.7, s: 0.9, dir: 'r', sec: 1.6 } },
  push: { n: 'Zoom progressivo', hint: 'aproxima-se do personagem', target: true, hold: true, def: { a: 0.8, s: 0.85, sec: 3, hold: true } },
  pull: { n: 'Abrir do detalhe', hint: 'começa no personagem e revela a cena', target: true, def: { a: 1, s: 0.85, sec: 3 } },
  crash: { n: 'Zoom de impacto', hint: 'salta para o rosto, com ressalto', target: true, hold: true, def: { a: 1.4, s: 0.5, sec: 0.45, hold: true } },
  reframe: { n: 'Zoom de reality', hint: 'reenquadra aos solavancos, como um operador à procura da reação', target: true, hold: true, speed: true, def: { a: 0.9, s: 0.5, v: 1, sec: 2.4, hold: false } },
  pan: { n: 'Panorâmica', hint: 'desliza para um lado', dirs: ['l', 'r', 'u', 'd'], hold: true, def: { a: 0.5, s: 0.85, dir: 'r', sec: 3, hold: true } },
  whip: { n: 'Chicote', hint: 'chega num golpe, com arrasto', dirs: ['l', 'r', 'u', 'd'], def: { a: 1, s: 0.6, dir: 'l', sec: 0.6 } },
  arc: { n: 'Arco', hint: 'contorna a ação e endireita', dirs: ['l', 'r'], def: { a: 0.8, s: 0.9, dir: 'l', sec: 3 } },
  dutch: { n: 'Plano inclinado', hint: 'tensão: o mundo entorta', dirs: ['l', 'r'], hold: true, def: { a: 0.7, s: 0.9, dir: 'r', sec: 1.6, hold: true } },
  handheld: { n: 'Câmera na mão', hint: 'respiração e peso de operador', speed: true, def: { a: 0.7, s: 0.6, v: 1, sec: 0 } },
  shake: { n: 'Impacto', hint: 'treme e assenta', speed: true, def: { a: 0.8, s: 0.4, v: 1, sec: 0.7 } },
  breathe: { n: 'Respirar', hint: 'vai e vem quase invisível', speed: true, def: { a: 0.6, s: 1, v: 1, sec: 0 } },
  focus: { n: 'Foco', hint: 'entra ou sai do desfoque', dirs: ['in', 'out'], def: { a: 0.7, s: 0.8, dir: 'in', sec: 1.2 } },
};

// ───────────── onde está o alvo ─────────────
const chainOf = (shot: Shot, id: string): Obj[] => { const out: Obj[] = []; let o = shot.objects.find((q) => q.id === id), n = 0; while (o && n++ < 80) { out.unshift(o); const up: string | null = o.parent; o = up ? shot.objects.find((q) => q.id === up) : undefined; } return out; };
/** Posição do alvo no quadro `f`, só pela corrente de grupos que o segura: barata o bastante para simular o plano inteiro. */
function pointOf(shot: Shot, chain: Obj[], f: number, fps: number): [number, number] | null {
  if (!chain.length) return null; let m = I, p: any = null;
  for (const o of chain) { p = evalProps(o.p, shot.tracks[o.id], f, fps); if (p.aX || p.aY || p.aR) p = { ...p, x: p.x + (p.aX || 0), y: p.y + (p.aY || 0), rotation: p.rotation + (p.aR || 0) }; const s = o.d.live || o.d.loop ? shiftOf(o, shot, f, fps) : null; if (s) p = shifted(p, s); m = mul(m, localMat(p)); }
  return ap(m, p.px || 0, p.py || 0);
}
export const targetAt = (shot: Shot, id: string, f: number, fps: number) => pointOf(shot, chainOf(shot, id), f, fps);

// ───────────── seguimento ─────────────
interface Path { key: string; f0: number; X: Float64Array; Y: Float64Array; Z: Float64Array }
const paths = new WeakMap<Shot, Path>();
/** Percorre o plano desde o início do seguimento: a mola parte do enquadramento das chaves, parada, e por isso nunca salta. */
function followPath(shot: Shot, fl: CamFollow, fps: number): Path | null {
  const key = JSON.stringify(fl) + fps, hit = paths.get(shot); if (hit?.key === key) return hit;
  const chain = chainOf(shot, fl.to); if (!chain.length) return null;
  const C = shot.cine!, W = C.w || 1280, H = C.h || 720, f0 = Math.max(0, Math.round(fl.f)), end = Math.min(shot.dur + 60, fl.d > 0 ? f0 + Math.round(fl.d) : shot.dur + 60), n = Math.max(1, end - f0 + 1);
  const base = (f: number) => evalProps(shot.cam, shot.tracks.camera, f, fps) as Cam, P: [number, number][] = Array.from({ length: n }, (_, i) => { const q = pointOf(shot, chain, f0 + i, fps)!; return [q[0] + (fl.ox || 0), q[1] + (fl.oy || 0)]; });
  const at = (i: number): [number, number] => { const q = clamp(i, 0, n - 1), a = Math.floor(q), b = Math.min(n - 1, a + 1), u = q - a; return [lerp(P[a][0], P[b][0], u), lerp(P[a][1], P[b][1], u)]; };
  const X = new Float64Array(n), Y = new Float64Array(n), Z = new Float64Array(n), b0 = base(f0), lag = Math.max(0, fl.lag) * fps, w = 2 / Math.max(0.05, fl.sm), zeta = 1 - 0.74 * clamp(fl.mo, 0, 1), SUB = 4, dt = 1 / fps / SUB; let x = b0.x, y = b0.y, vx = 0, vy = 0;
  for (let i = 0; i < n; i++) {
    const z = lerp(1, Math.max(0.1, fl.z || 1), ez(i / fps / (0.4 + fl.sm * 1.8))), zz = Math.max(0.05, b0.zoom * z); X[i] = x; Y[i] = y; Z[i] = z;
    for (let k = 0; k < SUB; k++) {
      const q = i - lag + k / SUB, [tx0, ty0] = at(q), [px, py] = at(q - 2), look = fl.lead * 0.55 * (fps / 2); let tx = tx0 + (tx0 - px) * look, ty = ty0 + (ty0 - py) * look * 0.5;
      const dx = (fl.dz * W) / 2 / zz, dy = (fl.dz * H) / 2 / zz; tx = Math.abs(tx - x) <= dx ? x : tx - Math.sign(tx - x) * dx; ty = Math.abs(ty - y) <= dy ? y : ty - Math.sign(ty - y) * dy;
      vx += (w * w * (tx - x) - 2 * zeta * w * vx) * dt; vy += (w * w * (ty - y) - 2 * zeta * w * vy) * dt; x += vx * dt; y += vy * dt;
    }
  }
  const out = { key, f0, X, Y, Z }; if (isPublished(shot)) paths.set(shot, out); return out;
}
function followAt(shot: Shot, fl: CamFollow, base: Cam, f: number, fps: number): { x: number; y: number; z: number } | null {
  if (f < fl.f) return null; const q = followPath(shot, fl, fps); if (!q) return null; const n = q.X.length, i = clamp(f - q.f0, 0, n - 1), a = Math.floor(i), b = Math.min(n - 1, a + 1), u = i - a;
  let x = lerp(q.X[a], q.X[b], u), y = lerp(q.Y[a], q.Y[b], u), z = lerp(q.Z[a], q.Z[b], u);
  if (fl.d > 0 && f > q.f0 + n - 1) { const out = ez((f - q.f0 - n + 1) / (fps * (0.5 + fl.sm * 1.6))); x = lerp(x, base.x, out); y = lerp(y, base.y, out); z = lerp(z, 1, out); } // devolve o enquadramento às chaves
  return { x: fl.ax === 'y' ? base.x : x, y: fl.ax === 'x' ? base.y : y, z };
}

// ───────────── movimentos ─────────────
/** 0 → 1 dentro do intervalo. Com `hold` fica em 1; sem ele, vai, demora-se e volta. */
const go = (m: CamMove, t: number) => (m.hold ? ez(t, m.s) : t <= 0 || t >= 1 ? 0 : t < 0.42 ? ez(t / 0.42, m.s) : t < 0.58 ? 1 : ez((1 - t) / 0.42, m.s));
const DX: Record<string, [number, number]> = { l: [-1, 0], r: [1, 0], u: [0, -1], d: [0, 1] };
export function camAt(shot: Shot, base: Cam, f: number, fps: number): Cam {
  const C = shot.cine; if (!C || C.on === false || (!C.moves?.length && !C.follow)) return base;
  const W = C.w || 1280, H = C.h || 720; let { x, y, zoom: z, rotation: r } = base, bx = 0, by = 0;
  if (C.follow && C.follow.on !== false) { const q = followAt(shot, C.follow, base, f, fps); if (q) { x = q.x; y = q.y; z *= q.z; } }
  for (const m of C.moves ?? []) {
    if (m.off) continue; const len = m.d > 0 ? m.d : Math.max(1, shot.dur - m.f), t = (f - m.f) / Math.max(1, len), A = m.a, live = t >= 0 && t <= 1, v = m.v ?? 1, [dx, dy] = DX[m.dir ?? ''] ?? [0, 0];
    const env = live ? ez(((f - m.f) / fps) / 0.45) * (m.d > 0 ? ez(((m.f + len - f) / fps) / 0.45) : 1) : 0;
    const aim = (k: number, amt: number) => { if (!k) return; const q = m.to ? targetAt(shot, m.to, f, fps) : null, tx = q ? q[0] + (m.ox || 0) : x, ty = q ? q[1] + (m.oy || 0) : y, kk = clamp(k, 0, 1.25); x = lerp(x, tx, kk); y = lerp(y, ty, kk); z *= Math.pow(1 + amt, kk); };
    switch (m.k) {
      case 'enter': { const e = 1 - ez(t, m.s); if (e <= 0) break; if (m.dir === 'in') z *= Math.pow(1 / (1 + 1.6 * A), e); else if (m.dir === 'out') z *= Math.pow(1 + 1.6 * A, e); else { x += (dx * W * 1.15 * A * e) / z; y += (dy * H * 1.15 * A * e) / z; } break; }
      case 'exit': { const e = ez(t, m.s); if (e <= 0) break; if (m.dir === 'in') z *= Math.pow(1 + 1.6 * A, e); else if (m.dir === 'out') z *= Math.pow(1 / (1 + 1.6 * A), e); else { x += (dx * W * 1.15 * A * e) / z; y += (dy * H * 1.15 * A * e) / z; } break; }
      case 'push': aim(go(m, t), A * 1.25); break;
      case 'pull': aim(1 - ez(t, m.s), A * 1.25); break;
      case 'crash': { const k = m.hold ? back(t, 1.1 + (1 - m.s) * 1.6) : t <= 0 || t >= 1 ? 0 : t < 0.3 ? back(t / 0.3, 1.8) : t < 0.72 ? 1 : 1 - ez((t - 0.72) / 0.28, m.s); if (t > 0) { aim(k, A); const b = live ? Math.sin(Math.PI * clamp(t * (m.hold ? 1.5 : 4), 0, 1)) * 5 * A : 0; bx += b; by += b; } break; }
      case 'reframe': { if (t <= 0) break; const n = clamp(Math.round(2 * v), 1, 5), snap = Math.max(3, (0.24 * fps) / Math.max(0.4, v)); let k = 0; for (let i = 0; i < n; i++) k += back((f - m.f - (i * len * 0.82) / n) / snap, 1.7) / n * (f > m.f + (i * len * 0.82) / n ? 1 : 0); if (!m.hold) k *= 1 - back((f - m.f - len + snap) / snap, 1.2) * (f > m.f + len - snap ? 1 : 0); aim(k, A); const q = env * A; x += (sn(f * 0.11 * v, 3) * W * 0.006 * q) / z; y += (sn(f * 0.13 * v, 5) * H * 0.008 * q) / z; r += sn(f * 0.07 * v, 8) * 0.55 * q; break; }
      case 'pan': { const k = go(m, t); x += (dx * W * 0.62 * A * k) / z; y += (dy * H * 0.62 * A * k) / z; break; }
      case 'whip': { if (t >= 1) break; const at = (q: number) => 1 - (q <= 0 ? 0 : back(q, 0.55 + (1 - m.s) * 1.1)), e = at(t), sp = Math.abs(at(t + 0.5 / len) - at(t - 0.5 / len)); x += (dx * W * 1.7 * A * e) / z; y += (dy * H * 1.7 * A * e) / z; if (live) { bx += Math.abs(dx) * Math.min(64, sp * W * 0.34 * A); by += Math.abs(dy) * Math.min(64, sp * H * 0.34 * A); } break; }
      case 'arc': { if (t >= 1) break; const e = 1 - ez(t, m.s), s = Math.sin(Math.PI * ez(t, m.s)); x += (dx * W * 0.3 * A * e) / z; y += (-H * 0.045 * A * s) / z; r += dx * 7 * A * e; z *= 1 + 0.12 * A * s; break; }
      case 'dutch': r += dx * 13 * A * go(m, t); break;
      case 'handheld': { if (!env) break; const q = A * env, u = (f / fps) * v; x += ((sn(u * 0.75, 1) * 0.017 + sn(u * 2.3, 2) * 0.0045) * W * q) / z; y += ((sn(u * 0.85, 4) * 0.02 + sn(u * 2.7, 6) * 0.006) * H * q) / z; r += (sn(u * 0.6, 9) * 0.85 + sn(u * 2.1, 11) * 0.2) * q; z *= 1 + 0.012 * q + sn(u * 0.4, 13) * 0.01 * q; break; }
      case 'shake': { if (!live) break; const q = A * Math.pow(1 - t, 1.2 + m.s * 2) * Math.min(1, (f - m.f + 1) / 2), u = f * 0.62 * v; x += (sn(u, 21) * W * 0.026 * q) / z; y += (sn(u, 23) * H * 0.036 * q) / z; r += sn(u, 25) * 1.7 * q; z *= 1 + 0.03 * q; break; }
      case 'breathe': { if (!live) break; const n = Math.max(1, Math.round((len / fps / 4.5) * v)); z *= 1 + 0.045 * A * (0.5 - 0.5 * Math.cos(Math.PI * 2 * n * t)); break; }
      case 'focus': { const e = m.dir === 'out' ? ez(t, m.s) : 1 - ez(t, m.s); bx += 16 * A * e; by += 16 * A * e; break; }
    }
  }
  return { ...base, x, y, zoom: clamp(z, 0.02, 60), rotation: r, bx, by };
}
/** Há câmara de cinema a trabalhar neste plano? */
export const hasCine = (s: Shot) => !!s.cine && s.cine.on !== false && (s.cine.moves.some((m) => !m.off) || (!!s.cine.follow && s.cine.follow.on !== false) || s.cine.looks.some((l) => !l.off && l.a > 0));
