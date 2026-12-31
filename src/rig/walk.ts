// Caminhada com os pés apoiados.
// Cada pé percorre calcanhar → planta → ponta → balanço, e a cinemática inversa devolve as rotações da coxa,
// da canela e do pé. No apoio, o pé recua em relação ao corpo com a mesma velocidade em que o personagem
// avança; por isso, no palco, ele fica parado no chão.
import type { Track } from '../core/types';
import { fitKeys } from '../engine/anim';
import { runFoot, runHip } from '../lab/motion21';

export const WALK_FRAMES = 24;
/** Avanço por ciclo (dois passos), em unidades do personagem na escala 1. */
export const WALK_ADVANCE = 204;

// Medidas do esqueleto criado em buildCharacter: coxa, canela e altura do tornozelo sobre a sola.
const THIGH = 66, SHIN = 62, SOLE = 7.55;
// Pontos da sola em torno dos quais o pé rola, medidos a partir do tornozelo.
const HEEL = -9, TOE = 29;
// Distância entre o quadril e o tornozelo no toque do calcanhar, e quadro em que a ponta do pé deixa o chão.
const REACH = 48.3, OFF = 13.65;

const RAD = Math.PI / 180, SPEED = WALK_ADVANCE / WALK_FRAMES;
/** Curva sem ultrapassagens que passa por todos os pontos (Hermite monótona). */
export function spline(pts: [number, number][]) {
  const last = pts.length - 1, d = pts.slice(1).map((p, i) => (p[1] - pts[i][1]) / (p[0] - pts[i][0]));
  const m = pts.map((_, i) => (i === 0 || i === last || d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i])));
  return (x: number) => {
    let i = 0; while (i < last - 1 && pts[i + 1][0] <= x) i++;
    const h = pts[i + 1][0] - pts[i][0], t = Math.max(0, Math.min(1, (x - pts[i][0]) / h)), u = 1 - t;
    return pts[i][1] * (1 + 2 * t) * u * u + m[i] * h * t * u * u + pts[i + 1][1] * t * t * (3 - 2 * t) - m[i + 1] * h * t * t * u;
  };
}
/** Inclinação do pé no palco: negativa com a ponta para cima, positiva com o calcanhar no ar. */
const pitch = spline([[0, -20], [3.1, 0], [9.5, 0], [12, 15], [OFF, 38.9], [15.65, 49.5], [19.2, 14.3], [21.8, -5.6], [WALK_FRAMES, -20]]);

/** Tornozelo em relação ao quadril durante o apoio, com a sola rolando sobre um ponto fixo do chão. */
function planted(f: number): [number, number] {
  const a = pitch(f) * RAD, s = Math.sin(a), c = Math.cos(a), px = a < 0 ? HEEL : TOE;
  return [REACH - SPEED * f + px * (1 - c) + SOLE * s, -(px * s + SOLE * c)];
}
const [offX, offY] = planted(OFF), [landX, landY] = planted(0);
const lift = spline([[OFF, offY], [15.95, -31.1], [19.5, -17], [22, -11.8], [WALK_FRAMES, landY]]);
function ankle(f: number): [number, number] {
  if (f <= OFF) return planted(f);
  // No palco, o pé sai devagar, acelera e chega ao chão quase parado.
  const air = WALK_FRAMES - OFF, t = (f - OFF) / air, ease = 0.56 * t * (1 - t) * (1 - t) + t * t * (3 - 2 * t);
  return [offX - SPEED * (f - OFF) + (landX - offX + SPEED * air) * ease, lift(f)];
}
/** Altura do quadril: baixa no toque do calcanhar, alta quando o corpo passa sobre a perna de apoio. */
const hipY = (f: number) => -131.1 + 3.2 * Math.cos((Math.PI * f) / 6) + 0.7 * Math.cos((Math.PI * (f - 5)) / 3);

/** Rotações locais de coxa, canela e pé que levam o tornozelo ao ponto pedido. */
function leg(f: number): [number, number, number] {
  const [x, y] = ankle(f), dy = y - hipY(f), dist = Math.min(Math.hypot(x, dy), THIGH + SHIN - 0.02);
  const bend = Math.acos((THIGH * THIGH + dist * dist - SHIN * SHIN) / (2 * THIGH * dist)), thigh = Math.atan2(-x, dy) - bend;
  const shin = Math.atan2(-Math.sin(thigh) * THIGH - x, dy - Math.cos(thigh) * THIGH);
  return [thigh / RAD, (shin - thigh) / RAD, pitch(f) - shin / RAD];
}

/** Trilhas do quadril e das pernas para um ciclo, separadas pelo papel de cada osso. */
export function walkTracks(): Record<string, Record<string, Track>> {
  const out: Record<string, Record<string, Track>> = { hips: { y: { k: fitKeys(hipY, [0, 3, 6, 9, 12, 15, 18, 21, 24]) } } };
  for (const [side, shift] of [['L', 0], ['R', WALK_FRAMES / 2]] as const) {
    // Uma chave a cada dois quadros, e quadro a quadro na saída da ponta do pé, onde a perna muda de rumo mais depressa.
    const frames = Array.from({ length: WALK_FRAMES + 1 }, (_, f) => f).filter((f) => f % 2 === 0 || Math.abs(((f + shift) % WALK_FRAMES) - OFF - 0.2) < 1.5);
    (['thigh', 'shin', 'foot'] as const).forEach((bone, i) => {
      out[bone + side] = { rotation: { k: fitKeys((f) => leg(f + shift > WALK_FRAMES ? f + shift - WALK_FRAMES : f + shift)[i], frames) } };
    });
  }
  return out;
}

export const RUN_FRAMES = 16;
/** Corrida com apoio curto, impulso dos dedos e fase no ar. Antes, as coxas abriam e fechavam como uma tesoura e os pés nunca assentavam à mesma altura. */
export function runTracks(): Record<string, Record<string, Track>> {
  const L = THIGH + SHIN, frames = Array.from({ length: RUN_FRAMES + 1 }, (_, f) => f), hip = (f: number) => { const h = runHip(f / RUN_FRAMES); return -(SOLE + L * (1 - h.low)) - h.air * L; };
  const bones = (f: number): [number, number, number] => { const q = runFoot(f / RUN_FRAMES), a = -q.p, s = Math.sin(a * RAD), c = Math.cos(a * RAD), px = a < 0 ? HEEL : TOE, x = q.f * L + px * (1 - c) + SOLE * s, y = -(px * s + SOLE * c) - q.u * L - runHip(f / RUN_FRAMES).air * L, dy = y - hip(f), d = Math.min(Math.hypot(x, dy), L - 0.02), th = Math.atan2(-x, dy) - Math.acos(Math.max(-1, Math.min(1, (THIGH * THIGH + d * d - SHIN * SHIN) / (2 * THIGH * d)))), sh = Math.atan2(-Math.sin(th) * THIGH - x, dy - Math.cos(th) * THIGH); return [th / RAD, (sh - th) / RAD, a - sh / RAD]; };
  const out: Record<string, Record<string, Track>> = { hips: { y: { k: fitKeys(hip, frames) } } }; for (const [side, shift] of [['L', 0], ['R', RUN_FRAMES / 2]] as const) (['thigh', 'shin', 'foot'] as const).forEach((b, i) => { out[b + side] = { rotation: { k: fitKeys((f) => bones(f + shift)[i], frames) } }; }); return out;
}
