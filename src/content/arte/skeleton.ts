// Esqueleto de aula — o modelo das aulas de biologia, pendurado no suporte, ao centro do quadro, em estilo UPA:
// formas cheias e expressivas, poucas cores chapadas, uma mancha fora de registo e nada a competir com a figura.
// Foi feito para praticar a Marionete: cada osso (ou grupo de ossos) é uma parte com nome, unida à anterior na
// articulação certa — ombro, cotovelo, pulso, anca, joelho, tornozelo, coluna, pescoço e mandíbula.
// As uniões são marcadas em content/juntas.ts, como nos outros templates.
//
// «D» e «E» são o lado direito e o esquerdo do próprio esqueleto (como nos atlas): o D fica à esquerda de quem olha.
// RC10: o cenário é uma só camada bloqueada (não aparece na régua da Marionete nem rouba toques).
import type { Obj, Shot } from '../../core/types';
import { art } from '../upa';

const BONE = '#fbf3dc', SHADE = '#e3cc9b', HOLE = '#1d3436', BOARD = '#2f6466', ACCENT = '#eab65a', WALL = '#f1e4c3', FLOOR = '#c4644a', INK = '#1d3436';
/** Partes que giram numa articulação. A pelve é a base da figura. */
export const SKELETON_PARTS = ['Coluna lombar', 'Caixa torácica', 'Coluna cervical', 'Crânio', 'Mandíbula', 'Úmero D', 'Úmero E', 'Rádio e ulna D', 'Rádio e ulna E', 'Mão D', 'Mão E', 'Fêmur D', 'Fêmur E', 'Tíbia e fíbula D', 'Tíbia e fíbula E', 'Pé D', 'Pé E'];

const n = (v: number) => String(Math.round(v * 10) / 10);
/** Osso de desenho animado, de (0,0) a (0,L): dois bolbos redondos em cada ponta e uma haste. A articulação fica em (0,0). */
function bone(L: number, r: number, w: number) {
  return `M${n(-w)} ${n(r * 1.5)}C${n(-r * 1.7)} ${n(r * 1.1)} ${n(-r * 1.9)} ${n(-r)} ${n(-r * 0.7)} ${n(-r)}Q0 ${n(-r)} 0 ${n(-r * 0.45)}`
    + `Q0 ${n(-r)} ${n(r * 0.7)} ${n(-r)}C${n(r * 1.9)} ${n(-r)} ${n(r * 1.7)} ${n(r * 1.1)} ${n(w)} ${n(r * 1.5)}`
    + `L${n(w * 0.85)} ${n(L - r * 1.5)}C${n(r * 1.7)} ${n(L - r * 1.1)} ${n(r * 1.9)} ${n(L + r)} ${n(r * 0.7)} ${n(L + r)}Q0 ${n(L + r)} 0 ${n(L + r * 0.45)}`
    + `Q0 ${n(L + r)} ${n(-r * 0.7)} ${n(L + r)}C${n(-r * 1.9)} ${n(L + r)} ${n(-r * 1.7)} ${n(L - r * 1.1)} ${n(-w * 0.85)} ${n(L - r * 1.5)}Z`;
}

export function skeletonArt(sh: Shot) {
  const a = art(sh.objects, sh.tracks), { g, path, stroke, disk, rect, key } = a;
  sh.name = 'Aula de anatomia'; sh.bg = WALL; sh.dur = 96;

  // — cenário mínimo: parede, um quadro com a mancha fora de registo, chão e o suporte. Bloqueado.
  const room = g('Cenário');
  rect('Parede', 640, 360, 1280, 720, WALL, room);
  path('Mancha fora de registo', 'M392 70L850 52 866 646 404 662Z', ACCENT, room);
  path('Quadro', 'M416 40L872 52 858 636 402 628Z', BOARD, room);
  path('Chão', 'M0 646L1280 632V720H0Z', FLOOR, room);
  disk('Sombra no chão', 640, 672, 128, 10, INK, room, { opacity: 0.24 });
  stroke('Suporte', 'M806 668V56Q806 30 778 30H668Q640 30 640 54V72', INK, 7, room);
  path('Base do suporte', 'M766 674Q806 646 846 674Z', INK, room);
  room.locked = true;

  // — esqueleto: a pelve é a base; tudo o resto gira numa articulação
  const root = g('Esqueleto (pelve)', 640, 404);
  path('Sacro', 'M-15-24H15L7 16Q0 23-7 16Z', SHADE, root);
  path('Pelve', 'M0-12C-14-34-64-42-75-16C-83 5-66 22-50 30C-34 39-16 32-10 16Q0 24 10 16C16 32 34 39 50 30C66 22 83 5 75-16C64-42 14-34 0-12Z', BONE, root);
  disk('Forame D', -22, 5, 8.5, 9, HOLE, root, { rotation: -20 }); disk('Forame E', 22, 5, 8.5, 9, HOLE, root, { rotation: 20 });

  const lumbar = g('Coluna lombar', 0, -16, root);
  for (let i = 0; i < 3; i++) rect('Vértebra L' + (3 - i), i === 1 ? 1.5 : 0, -7 - i * 15, 32 - i * 3, 12, BONE, lumbar, { r: 6 });

  const chest = g('Caixa torácica', 0, -50, lumbar);
  rect('Coluna torácica', 0, -64, 12, 130, SHADE, chest, { r: 6 });
  // quatro arcos cheios em vez de catorze traços: lê-se ao primeiro olhar e não se confunde com os braços
  [46, 57, 54, 40].forEach((w, i) => {
    const y = -105 + i * 24;
    stroke('Costela ' + (i + 1), `M${-w * 0.82} ${y + 18}C${-w - 8} ${y + 8} ${-w * 0.86} ${y - 10} 0 ${y}C${w * 0.86} ${y - 10} ${w + 8} ${y + 8} ${w * 0.82} ${y + 18}`, BONE, 11.5, chest);
  });
  path('Esterno', 'M-10-118Q0-124 10-118L6-52Q0-40-6-52Z', BONE, chest);
  stroke('Clavículas', 'M-72-119Q-40-135 0-121Q40-135 72-119', BONE, 11, chest);

  const neck = g('Coluna cervical', 0, -128, chest);
  for (let i = 0; i < 3; i++) rect('Vértebra C' + (3 - i), 0, -5 - i * 12.5, 24 - i * 1.5, 10, BONE, neck, { r: 5 });

  const skull = g('Crânio', 0, -41, neck);
  path('Calota', 'M0-102C39-102 62-76 57-46C55-32 45-27 39-18L33-1Q0 9-33-1L-39-18C-45-27-55-32-57-46C-62-76-39-102 0-102Z', BONE, skull);
  path('Plano de sombra', 'M23-97C47-87 60-68 57-46C55-32 45-27 39-18L33-1Q26 2 17 3C31-22 44-52 23-97Z', SHADE, skull);
  disk('Órbita D', -20, -49, 15, 19, HOLE, skull, { rotation: 10 }); disk('Órbita E', 19, -52, 13, 16, HOLE, skull, { rotation: -10 });
  disk('Brilho D', -16, -54, 4.5, 5, BONE, skull); disk('Brilho E', 22, -56, 3.8, 4.2, BONE, skull);
  path('Nariz', 'M0-31C-3-26-10-21-6-17Q-2-15 0-20Q2-15 6-17C10-21 3-26 0-31Z', HOLE, skull);
  path('Boca', 'M-25-7Q0 1 25-7L21 12Q0 22-21 12Z', HOLE, skull);
  path('Dentes de cima', 'M-21-9Q0 0 21-9L19-3Q13-1 12 2Q7-2 6 4Q1 0 0 5Q-1 0-6 4Q-7-2-12 2Q-13-1-19-3Z', BONE, skull);
  const jaw = g('Mandíbula', 0, -4, skull);
  path('Arco da mandíbula', 'M-34-7C-36 17-22 31 0 31C22 31 36 17 34-7Q29-12 24-6C25 8 15 14 0 14C-15 14-25 8-24-6Q-29-12-34-7Z', BONE, jaw);
  path('Dentes de baixo', 'M-14 16Q-10 9-6 15Q-3 8 0 15Q3 8 6 15Q10 9 14 16Z', BONE, jaw);

  const arms: Record<string, Obj> = {}, legs: Record<string, Obj> = {};
  for (const [side, s] of [['D', -1], ['E', 1]] as const) {
    const upper = g('Úmero ' + side, s * 76, -119, chest); upper.p.rotation = -s * 10;
    path('Úmero', bone(100, 9.5, 5.5), BONE, upper);
    const fore = g('Rádio e ulna ' + side, 0, 100, upper); fore.p.rotation = -s * 3;
    path('Ulna', bone(92, 4.6, 2.8), SHADE, fore, { x: -s * 6 }); path('Rádio', bone(92, 5.6, 3.4), BONE, fore, { x: s * 4.5 });
    const hand = g('Mão ' + side, 0, 96, fore);
    stroke('Dedos', `M${-7} 16L${-11} 36M0 18V42M7 16L11 36`, BONE, 7.6, hand);
    stroke('Polegar', `M${s * 9} 8L${s * 21} 23`, BONE, 8, hand);
    path('Carpo', 'M-11 0Q0-6 11 0L13 17Q0 25-13 17Z', BONE, hand);
    arms[side] = upper; arms['f' + side] = fore; arms['h' + side] = hand;

    const thigh = g('Fêmur ' + side, s * 51, 14, root); thigh.p.rotation = -s * 3;
    path('Fêmur', bone(118, 12, 7.5), BONE, thigh);
    const shin = g('Tíbia e fíbula ' + side, 0, 120, thigh); shin.p.rotation = s * 2;
    path('Fíbula', bone(94, 4.4, 2.6), SHADE, shin, { x: s * 10, y: 6 }); path('Tíbia', bone(104, 10, 6.2), BONE, shin, { x: -s });
    const foot = g('Pé ' + side, 0, 108, shin);
    path('Tarso e dedos', `M${-s * 10}-3Q${-s * 16} 20 ${s * 4} 21H${s * 33}Q${s * 47} 20 ${s * 41} 9Q${s * 34} 1 ${s * 15} 1Q${s * 7} 0 ${s * 8}-5Z`, BONE, foot);
    stroke('Falanges', `M${s * 32} 11V21M${s * 23} 9V21`, INK, 2.2, foot);
    legs[side] = thigh;
  }

  // — um aceno em loop (4 s): dá para ver a figura a funcionar e para a desmontar, chave a chave
  key(arms.E, 'rotation', [[0, -10], [16, -132], [70, -132], [92, -10], [95, -10]], true);
  key(arms.fE, 'rotation', [[0, -3], [16, -28], [24, -72], [32, -24], [40, -72], [48, -24], [56, -66], [70, -30], [92, -3], [95, -3]], true);
  key(arms.hE, 'rotation', [[0, 0], [24, -14], [32, 10], [40, -14], [48, 10], [56, -10], [70, 0], [95, 0]], true);
  key(arms.D, 'rotation', [[0, 10], [40, 15], [95, 10]], true);
  key(skull, 'rotation', [[0, 0], [20, 7], [48, -5], [72, 5], [95, 0]], true);
  key(jaw, 'y', [[0, -4], [58, -4], [61, 5], [64, -4], [67, 5], [70, -4], [95, -4]], true);
  key(chest, 'rotation', [[0, 0], [24, 2.5], [60, -2], [95, 0]], true);
  key(lumbar, 'rotation', [[0, 0], [30, -1.5], [64, 1.5], [95, 0]], true);

  sh.markers.push({ f: 0, name: 'Repouso' }, { f: 16, name: 'Braço levantado' }, { f: 24, name: 'Aceno' }, { f: 58, name: 'Bate a mandíbula' });
}
