// Rapaz subindo a escada — modelo de estudo das dobras.
// Os braços são linhas divididas (duas peças presas uma à outra); as pernas são formas inteiras que se curvam no joelho.
// Mãos, sapatos, cabeça, tronco e membros são peças inteiras unidas por juntas: giram sem se deformar.
// As dobras nascem das mesmas funções da ferramenta Dobra: abrir este modelo mostra exatamente o que o editor produz.
// Desenho na linguagem de «Ponto de fuga»: cor chapada, silhueta geométrica, olhos grandes e linha fora de registro.
import type { LibItem, Obj, Shot } from '../../core/types';
import { createJoint, flipSpot, shiftPivot, spotAt } from '../../core/joints';
import { pinGroups } from '../../core/upgrade';
import { objOf } from '../../core/ops';
import { deg } from '../../core/util';
import { fitKeys } from '../../engine/anim';
import { ap } from '../../engine/geom';
import { evalShot, newShot } from '../../engine/scene';
import { spline } from '../../rig/walk';
import { cabelo, manga, mostarda, papel, tijolo, tijoloSombra, tinta, vestido } from '../ponto/elenco';
import { art } from '../upa';

type Pt = [number, number];
const pele = '#c98a5c', sombra = '#ad7046', corar = '#d9745a', brim = '#2b5563', brimLonge = '#1f3f4b', lã = mostarda, lãLonge = '#b8842a', gola = '#f1e2c0', fio = '#5a4750';
/** Medidas da perna em repouso, a partir da anca: joelho, tornozelo e altura do tornozelo sobre a sola. */
const KNEE = 56, ANKLE = 112, SOLE = 15;

/** Dobra num ponto da peça, com a parte de baixo para baixo — o mesmo que tocar ali com a ferramenta Dobra. */
function fold(sh: Shot, o: Obj, y: number, upper: string, lower: string) {
  const ev = evalShot(sh, 0, 24); let s = spotAt(sh, ev, o.id, ap(ev.byId.get(o.id)!.m, 0, y))!;
  if (s.mode === 'skin' ? Math.sin((s.a * Math.PI) / 180) < 0 : !s.end) s = flipSpot(s);
  const r = createJoint(sh, ev, s)!, up = objOf(sh, r.upper)!, low = objOf(sh, r.lower)!; up.name = upper; low.name = lower; return { up, low };
}
export function drawRapaz(sh: Shot) {
  const { g, path, stroke, disk } = art(sh.objects, sh.tracks), root = g('Rapaz');
  const taper = (o: Obj, vs: number, ve: number) => { o.d.stroke = { ...o.d.stroke, vs, ve }; return o; };
  const pin = (o: Obj, x: number, y: number) => { Object.assign(o.p, { x, y, px: x, py: y }); return o; }; // gira em torno de (x, y) sem sair do lugar

  const leg = (side: string, x: number, cor: string, couro: string, sola: string) => {
    const o = path('Perna ' + side, 'M-17-12C-7-21 10-21 18-12C19 14 16 38 14 56C13 78 12 96 12 114L-10 114C-11 96-12 76-12 56C-14 38-19 14-17-12Z', cor, root, { x });
    const { up, low } = fold(sh, o, KNEE, 'Coxa ' + side, 'Canela ' + side); shiftPivot(sh, up, 0, 0); // a anca, não o meio da coxa
    const foot = pin(g('Sapato ' + side, 0, 0, low), 0, ANKLE);
    path('Couro', 'M-12 106L12 105C16 113 32 112 38 121L38 127L-13 127Z', couro, foot); path('Sola', 'M-13 122L38 122L38 127L-13 127Z', sola, foot);
    return { up, low, foot };
  };
  const arm = (side: string, x: number, cor: string, mão: string, parent: Obj) => {
    const o = stroke('Braço ' + side, 'M0 0C1 14 1 28 0 42C-1 56 0 68 1 80', cor, 18, parent, { x, y: -64 });
    const { up, low } = fold(sh, o, 42, 'Braço ' + side, 'Antebraço ' + side); low.p.stroke = mão; low.p.strokeWidth = 14; // manga e pele: cada parte tem a sua cor
    const hand = pin(g('Mão ' + side, 0, 0, low), 1, 80);
    path('Palma', 'M-7 74C-11 88-9 102-1 104C8 106 13 94 9 75Z', mão, hand); path('Polegar', 'M6 80C13 82 18 88 17 94C15 98 9 96 4 92Z', mão, hand);
    return { up, low, hand };
  };

  const far = leg('D', -3, brimLonge, tijoloSombra, '#d9c9a6'), near = leg('E', 3, brim, tijolo, papel);
  const torso = pin(g('Tronco', 0, 0, root), 0, -4);
  const armFar = arm('D', 9, lãLonge, sombra, torso);
  const bag = pin(g('Mochila', 0, 0, torso), -22, -62);
  path('Bolsa', 'M-20-70C-50-78-66-66-66-42L-62-10C-60 2-40 4-22-1Z', tijolo, bag); path('Bolso', 'M-63-32L-40-31-40-7C-52-4-60-6-61-14Z', tijoloSombra, bag); stroke('Pega', 'M-44-73C-46-82-34-83-32-74', tijoloSombra, 4, bag);
  path('Moletom', 'M-28 6L-24-66C-12-78 16-78 26-66L33 5C14 12-10 12-28 6Z', lã, torso); path('Barra', 'M-28.600 6L-27.500-7C-8-1 14-1 32-8L33 5C14 12-10 12-28.600 6Z', lãLonge, torso);
  path('Capuz', 'M-25-62C-20-76 18-80 27-64C22-58 14-60 8-52C0-60-14-54-25-62Z', gola, torso); stroke('Alça', 'M-16-68C-4-52-3-34-12-14', tijoloSombra, 6, torso);
  taper(stroke('Linha do moletom', 'M36-58L41 6', tinta, 3.4, torso), 1, 0.25);

  const head = pin(g('Cabeça', 0, 0, torso), 2, -72);
  path('Pescoço', 'M-10-62L13-62L14-92L-10-94Z', sombra, head);
  path('Nuca', 'M-40-112C-56-150-50-196-8-208C28-216 58-204 62-178L30-150-20-108Z', cabelo, head);
  disk('Orelha', -35, -126, 10, 13, sombra, head);
  path('Rosto', 'M-32-150C-32-186 0-196 30-190C58-184 64-154 58-124C53-98 36-84 11-84C-16-84-32-112-32-150Z', pele, head);
  disk('Corar', -10, -107, 12, 7.5, corar, head, { opacity: 0.55 }); disk('Corar', 48, -112, 6, 6, corar, head, { opacity: 0.55 });
  const hair = pin(g('Topete', 0, 0, head), 12, -186);
  path('Franja', 'M-44-128C-56-172-38-206 2-210C38-214 66-202 66-176C52-168 34-170 20-178C8-166-10-162-24-164C-28-152-30-140-33-126Z', cabelo, hair);
  path('Onda', 'M-14-206C-2-231 34-242 66-229C58-226 55-221 57-215C68-219 80-213 83-203C75-204 70-199 69-190C52-199 30-196 10-196Z', cabelo, hair); taper(stroke('Mecha', 'M-28-188C-14-201 12-213 44-216', fio, 3, hair), 0.3, 1);
  taper(stroke('Linha do rosto', 'M64-152C68-120 56-92 24-80', tinta, 3, head), 1, 0.2);
  const eyes = pin(g('Olhos', 0, 0, head), 22, -136), pupils: Obj[] = [], lids = g('Pálpebras', 0, 0, head); lids.p.opacity = 0;
  stroke('Fechado E', 'M-8-133C0-143 12-143 19-134', tinta, 4, lids); stroke('Fechado D', 'M30-137C37-146 47-146 53-138', tinta, 4, lids);
  for (const [n, x, y, rx, ry] of [['D', 41, -139, 11.5, 14.5], ['E', 5, -135, 14, 16]] as const) {
    disk('Olho ' + n, x, y, rx, ry, papel, eyes, { stroke: tinta, strokeWidth: 2.6 }); pupils.push(disk('Pupila ' + n, x + 3.500, y - 1, 4.2, 5.4, tinta, eyes));
  }
  taper(stroke('Sobrancelha E', 'M-12-160C-4-168 8-169 18-163', tinta, 4.4, head), 0.45, 1); taper(stroke('Sobrancelha D', 'M33-165C40-169 48-168 55-162', tinta, 4.4, head), 1, 0.45);
  stroke('Nariz', 'M27-126C34-120 38-114 36-111C33-109 28-109 25-110', tinta, 3.2, head);
  const smile = taper(stroke('Sorriso', 'M5-101C15-93 31-93 40-103', tinta, 3.6, head), 0.5, 1), laugh = g('Riso', 0, 0, head); laugh.p.opacity = 0;
  path('Boca aberta', 'M4-104C16-101 30-102 41-106C39-92 31-87 22-87C13-87 6-94 4-104Z', tinta, laugh); path('Língua', 'M12-92C18-98 28-98 33-93C30-88 26-87 22-87C18-87 15-88 12-92Z', tijolo, laugh); path('Dentes', 'M8-103C18-101 28-102 38-105L36-100C28-98 18-97 10-99Z', papel, laugh);
  const armNear = arm('E', -4, '#d39d2c', pele, torso);
  pinGroups(far.up, near.up, far.foot, near.foot, torso, bag, head, hair, armFar.up, armFar.hand, armNear.up, armNear.hand);
  // O braço de trás fica atrás da figura inteira. Só por trás do moletom não bastava: a mão saía pela barra e era
  // desenhada por cima da perna de perto, como se atravessasse o corpo.
  armFar.up.d.back = 'all';
  return { root, torso, head, bag, hair, eyes, lids, pupils, smile, laugh, legs: { D: far, E: near }, arms: { D: armFar, E: armNear } };
}
export type Rapaz = ReturnType<typeof drawRapaz>;

// ---------- escada ----------
const FLOOR = 652, X0 = 398, RUN = 78, RISE = 41, STEPS = 6, tread = (i: number): Pt => [X0 + (i - 1) * RUN, FLOOR - i * RISE];
/** Instante em que cada pé pousa e quanto tempo passa no ar. */
const FIRST = 33, BEAT = 12, AIR = 9, land = (k: number) => FIRST + (k - 1) * BEAT;
type Plant = { f: number; x: number; y: number };
const spot = (i: number, dx = 24): Plant => { const [x, y] = tread(i); return { f: land(i), x: x + dx, y }; };
const top = tread(STEPS), WALK: Record<'E' | 'D', Plant[]> = {
  E: [{ f: -99, x: 314, y: FLOOR }, spot(1), spot(3), spot(5), { f: land(7), x: top[0] + 24 + RUN, y: top[1] }],
  D: [{ f: -99, x: 349, y: FLOOR }, spot(2), spot(4), spot(6), { f: land(8), x: top[0] + 24 + RUN + 26, y: top[1] }],
};
const half = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180; // o caminho curto: sem voltas inteiras entre duas chaves
const END = land(8), DUR = 180, ease = (u: number) => u * u * (3 - 2 * u), clamp01 = (u: number) => Math.max(0, Math.min(1, u));
/** Tornozelo e inclinação do pé: apoiado, rolando sobre a ponta ao sair, ou no ar por cima dos degraus. */
function foot(side: 'E' | 'D', f: number): { x: number; y: number; pitch: number } {
  const p = WALK[side]; let i = 0; while (i + 1 < p.length && p[i + 1].f <= f) i++; const a = p[i], b = p[i + 1], toe = 31;
  const roll = (deg2: number, q: Plant) => { const r = (deg2 * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r); return { x: q.x + toe - (toe * c - SOLE * s), y: q.y - (toe * s + SOLE * c), pitch: deg2 }; };
  if (!b) return roll(0, a);
  const off = b.f - AIR, push = 46; if (f <= off) return roll(push * ease(clamp01((f - off + 6) / 6)), a);
  const u = (f - off) / AIR, s = roll(push, a), e = roll(0, b), up = ease(clamp01(u / 0.52)), x = s.x + (e.x - s.x) * ease(clamp01((u - 0.2) / 0.8)), lift = 20 * Math.sin(Math.PI * clamp01(u)) ** 1.3;
  return { x, y: s.y + (e.y - s.y) * up - lift, pitch: push * (1 - ease(clamp01(u / 0.36))) - 9 * Math.sin(Math.PI * clamp01((u - 0.35) / 0.65)) };
}
const hipX = spline([[0, 333], [18, 331], [FIRST - 6, 346], ...Array.from({ length: 7 }, (_, i): Pt => [land(i + 1), X0 + 24 + (i - 0.56) * RUN]), [END, top[0] + 24 + RUN + 8], [END + 10, top[0] + 24 + RUN + 12], [DUR, top[0] + 24 + RUN + 12]]);
const stand = ANKLE + SOLE - 1.5;
const hipY = (f: number) => {
  const base = spline([[0, FLOOR - stand], [12, FLOOR - stand], [21, FLOOR - stand + 11], [FIRST, FLOOR - stand + 3], ...Array.from({ length: 5 }, (_, i): Pt => [land(i + 2), FLOOR - stand + 3 - (i + 1) * RISE]), [land(7), top[1] - stand + 7], [END, top[1] - stand + 8], [END + 9, top[1] - stand], [DUR, top[1] - stand]])(f);
  return base - (f > FIRST && f < land(7) ? 3.2 * Math.sin((2 * Math.PI * (f - FIRST)) / BEAT) : 0);
};

export function stairsArt(sh: Shot) {
  sh.name = 'Rapaz na escada'; sh.bg = '#f1e2c0'; sh.dur = DUR;
  const a = art(sh.objects, sh.tracks), { g, path, stroke, disk, rect, key, wave } = a, bg = g('Cenário');
  const taper = (o: Obj, vs: number, ve: number) => { o.d.stroke = { ...o.d.stroke, vs, ve }; return o; };
  path('Parede iluminada', 'M0 0H610L388 720H0Z', papel, bg); disk('Círculo de luz', 968, 268, 236, 232, '#ecc766', bg); path('Faixa', 'M1178 0H1280V720H1034Z', '#e6cf9c', bg);
  const win = g('Janela', 176, 214, bg); path('Vidro', 'M-74-92L70-98 76 84-70 92Z', '#b9d6d2', win); stroke('Caixilho', 'M0-95L3 88M-72-2L73-8', papel, 7, win); taper(stroke('Linha da janela', 'M-82-86L-77 101 84 91', tinta, 4, win), 1, 0.3);
  const frame = g('Quadro', 470, 150, bg); frame.p.rotation = -4; rect('Moldura', 0, 0, 96, 74, manga, frame); rect('Papel', 0, 0, 76, 54, papel, frame); path('Montanhas', 'M-38 27L-14-8 2 12 16-4 38 27Z', '#4fb3a6', frame); disk('Sol', 18, -13, 7, 7, tijolo, frame);

  const st = g('Escada'), pts = Array.from({ length: STEPS }, (_, i) => tread(i + 1)), prof = pts.map(([x, y]) => `L${x} ${y + RISE}L${x} ${y}`).join('');
  path('Corpo da escada', `M${X0 - 14} ${FLOOR + 1}${prof}L1290 ${top[1]}L1290 730L${X0 - 14} 730Z`, vestido, st);
  path('Sombra', `M${X0 + 96} 730L${X0 + STEPS * RUN + 10} ${top[1] + 74}L1290 ${top[1] + 74}L1290 730Z`, manga, st);
  pts.forEach(([x, y], i) => { const w = i === STEPS - 1 ? 1290 - x : RUN; path('Degrau ' + (i + 1), `M${x - 7} ${y}L${x + w} ${y}L${x + w} ${y + 10}L${x - 7} ${y + 10}Z`, i % 2 ? '#dbe6c8' : '#c6d9b7', st); });
  taper(stroke('Linha da escada', `M${X0 + 6} ${FLOOR + 22}` + pts.map(([x, y]) => `L${x + 6} ${y + RISE + 15}L${x + 6} ${y + 15}`).join('') + `L${top[0] + 236} ${top[1] + 15}`, tinta, 3, st), 0.3, 1);
  path('Chão', `M-10 ${FLOOR}L${X0 - 2} ${FLOOR}L${X0 - 2} 730L-10 730Z`, fio, st); stroke('Linha do chão', `M-10 ${FLOOR}L${X0 - 4} ${FLOOR}`, tinta, 5, st);
  const door = g('Porta', 1118, top[1]); path('Batente', 'M-84 0L-79-372 82-379 87 0Z', papel, door); path('Folha', 'M-70 0L-66-358 68-364 73 0Z', tijolo, door); path('Sombra da folha', 'M38 0L36-362 68-364 73 0Z', tijoloSombra, door); disk('Óculo', -8, -262, 31, 33, '#b9d6d2', door, { stroke: tinta, strokeWidth: 4.5 }); path('Almofada', 'M-46-26L-44-176 18-178 20-26Z', tijoloSombra, door); disk('Maçaneta', -52, -168, 7.5, 7.5, mostarda, door); taper(stroke('Linha da porta', 'M-79 3L-74-367 79-374', tinta, 3.8, door), 0.3, 1);
  const plant = g('Vaso', 86, FLOOR); path('Barro', 'M-34-52L36-54 25 0-24 0Z', tijolo, plant); const leaves = g('Folhas', 0, -52, plant); for (const [i, r] of [-52, -20, 14, 48].entries()) path('Folha', 'M-3 2C-22-32-16-74 2-104C20-72 22-34 5 2Z', i % 2 ? vestido : '#4fb3a6', leaves, { rotation: r, scaleY: i % 3 ? 1 : 0.82 }); wave(leaves, 'rotation', 90, -1.5, 2, -1.5);
  const rail = g('Corrimão'); const rx = (i: number) => X0 + i * RUN + 52, ry = (i: number) => FLOOR - (i + 1) * RISE; for (const i of [0, 2, 4]) stroke('Balaústre', `M${rx(i)} ${ry(i)}V${ry(i) - 118}`, fio, 5, rail); stroke('Corrimão', `M${rx(0) - 34} ${ry(0) - 100}L${rx(4)} ${ry(4) - 118}L${rx(4) + 118} ${ry(4) - 159}`, tinta, 7, rail);

  // Cenário bloqueado: ao estudar, o toque apanha sempre o rapaz. Para o mudar, desbloqueie as camadas.
  const shade = disk('Sombra do rapaz', 333, FLOOR + 2, 50, 6, tinta, undefined, { opacity: 0.2 }), b = drawRapaz(sh);
  for (const o of [bg, st, door, plant, rail, shade]) o.locked = true;
  // ---------- animação: a anca avança e sobe, os pés mandam nas pernas ----------
  // Uma chave a cada três quadros: contacto, baixo, passagem e alto, sempre alinhadas com o instante em que o pé pousa ou sai.
  const beats = Array.from({ length: DUR / 3 + 1 }, (_, i) => i * 3), set = (o: Obj, prop: string, fn: (f: number) => number, fs = beats) => { (sh.tracks[o.id] ??= {})[prop] = { k: fitKeys(fn, fs) }; };
  const moving = beats.filter((f) => f >= 12 && f <= END + 12), still = [0, ...moving, DUR - 1];
  set(b.root, 'x', hipX, still); set(b.root, 'y', hipY, still);
  for (const side of ['E', 'D'] as const) {
    const { up, low, foot: shoe } = b.legs[side], K: Pt = [low.p.px, low.p.py], A: Pt = [0, ANKLE], u = Math.hypot(...K), l = Math.hypot(A[0] - K[0], A[1] - K[1]), a0 = Math.atan2(K[1], K[0]), b0 = Math.atan2(A[1] - K[1], A[0] - K[0]);
    /** Rotações da coxa, da canela e do sapato que põem o pé onde ele tem de estar. */
    const solve = (f: number) => {
      const q = foot(side, f), dx = q.x - hipX(f) - up.p.x, dy = q.y - hipY(f) - up.p.y, d = Math.min(Math.hypot(dx, dy), u + l - 0.05), base = Math.atan2(dy, dx), k = Math.acos((u * u + d * d - l * l) / (2 * u * d));
      const t = base - k, kx = u * Math.cos(t), ky = u * Math.sin(t), s = Math.atan2(d * Math.sin(base) - ky, d * Math.cos(base) - kx), thigh = deg(t - a0), shin = half(deg(s - b0) - thigh); return [thigh, shin, half(q.pitch - thigh - shin)];
    };
    set(up, 'rotation', (f) => solve(f)[0], still); set(low, 'rotation', (f) => solve(f)[1], still); set(shoe, 'rotation', (f) => solve(f)[2], still);
  }
  // Braços em oposição às pernas: basta uma chave em cada contacto, porque a curva faz o resto. No fim, um aceno.
  const climb = (f: number) => ease(clamp01((f - 18) / 14)) * (1 - ease(clamp01((f - END + 6) / 14))), phase = (f: number) => Math.cos((Math.PI * (f - FIRST)) / BEAT), hi = (f: number) => ease(clamp01((f - 134) / 9)) * (1 - ease(clamp01((f - 171) / 8)));
  const contacts = [0, 14, 24, ...Array.from({ length: 8 }, (_, i) => land(i + 1)), END + 12], halves = [0, 14, 22, ...Array.from({ length: 15 }, (_, i) => FIRST + i * 6), END + 12], tail = [134, 143, 148, 153, 158, 163, 168, 173, DUR - 1], swing = (f: number) => 17 * Math.sin(((f - 143) * Math.PI) / 5 + Math.PI / 2);
  set(b.arms.E.up, 'rotation', (f) => 4 + climb(f) * 34 * phase(f), [...contacts, DUR - 1]); set(b.arms.E.low, 'rotation', (f) => -12 - climb(f) * (44 - 26 * phase(f)), [...contacts, DUR - 1]);
  set(b.arms.D.up, 'rotation', (f) => (1 - hi(f)) * (-2 - climb(f) * 34 * phase(f)) - hi(f) * 103, [...contacts, 134, 143, 168, DUR - 1]); set(b.arms.D.low, 'rotation', (f) => -14 - climb(f) * (46 + 26 * phase(f)) - hi(f) * (18 + swing(f)), [...contacts, ...tail]);
  set(b.arms.E.hand, 'rotation', (f) => -7 * climb(f) * phase(f - 2), [...contacts, DUR - 1]); set(b.arms.D.hand, 'rotation', (f) => 7 * climb(f) * phase(f - 2) - hi(f) * 0.6 * swing(f - 2), [...contacts, ...tail]);
  const bob = (f: number, late: number) => climb(f) * Math.sin((2 * Math.PI * (f - FIRST)) / BEAT - late);
  set(b.torso, 'rotation', (f) => 1 + 8.5 * climb(f) + 1.8 * bob(f, 0.6) - 3 * hi(f), [...halves, 134, 143, 168, DUR - 1]);
  set(b.head, 'rotation', (f) => -10 * ease(clamp01((f - 5) / 9)) * (1 - ease(clamp01((f - END) / 12))) + 2.4 * bob(f, 1.8) + 5 * hi(f), [0, 5, ...halves.slice(1), 134, 143, 168, DUR - 1]);
  set(b.bag, 'rotation', (f) => 4 * bob(f, 2.4), [...halves, DUR - 1]); set(b.hair, 'rotation', (f) => 3 * bob(f, 2.8), [...halves, DUR - 1]);
  // Piscar troca os olhos por pálpebras; no aceno elas ficam fechadas de alegria.
  const shut: [number, number][] = [[7, 10], [64, 67], [126, 129], [146, 168]], lid = (on: number, off: number): [number, number, 'hold'][] => [[0, off, 'hold'], ...shut.flatMap(([p, q]): [number, number, 'hold'][] => [[p, on, 'hold'], [q, off, 'hold']])];
  key(b.eyes, 'opacity', lid(0, 1)); key(b.lids, 'opacity', lid(1, 0));
  b.pupils.forEach((o) => { const { x, y } = o.p; key(o, 'x', [[0, x - 1], [6, x - 1], [12, x + 2], [END, x + 2], [END + 14, x - 6], [DUR - 1, x - 6]]); key(o, 'y', [[0, y + 2], [6, y + 2], [12, y - 5], [END - 8, y - 4], [END + 14, y + 1], [DUR - 1, y + 1]]); });
  key(b.smile, 'opacity', [[0, 1, 'hold'], [134, 0, 'hold'], [172, 1, 'hold']]); key(b.laugh, 'opacity', [[0, 0, 'hold'], [134, 1, 'hold'], [172, 0, 'hold']]);
  // A sombra pertence ao chão: salta de degrau em degrau com o pé que apoia.
  set(shade, 'x', (f) => hipX(f) + 6, still); key(shade, 'y', [[0, FLOOR + 2, 'hold'], ...Array.from({ length: STEPS }, (_, i): [number, number, 'hold'] => [land(i + 1) + 4, tread(i + 1)[1] + 4, 'hold'])]); key(shade, 'scaleX', [[0, 1], [FIRST, 0.72], [END - 6, 0.72], [END + 8, 1]]);
  for (const [f, name] of [[0, 'Olha para o topo'], [22, 'Antecipação'], [land(1), 'Pé pousa: joelho dobrado'], [land(1) + 6, 'Passagem: a perna estica'], [land(2), 'Troca de apoio'], [land(6), 'Patamar'], [143, 'Aceno']] as const) sh.markers.push({ f, name });
}

/** O mesmo rapaz, parado, para usar em qualquer projeto. */
export function rapazLibrary(): LibItem {
  const sh = newShot('rapaz'), b = drawRapaz(sh); b.root.p.y = -(ANKLE + SOLE); b.arms.E.low.p.rotation = -16; b.arms.D.low.p.rotation = -20; b.arms.D.up.p.rotation = -8; b.arms.E.up.p.rotation = 6;
  return { id: 'rapaz-dobras', name: 'Rapaz (dobras)', kind: 'character', objects: sh.objects, tracks: {}, ik: [], ext: [-84, -364, 96, 6], license: 'Vetorano · CC0', tags: ['UPA', 'rapaz', 'menino', 'dobra', 'rig', 'personagem'] };
}
