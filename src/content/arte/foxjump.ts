// O salto — mesma articulação e mesmas trilhas; pelagem com volume, luz de amanhecer e pradaria em camadas.
import type { InterpT, Shot } from '../../core/types';
import { alpha, kit, type Kit } from './kit';

const INK = '#3a2a3a', PAPER = '#fff1d6', PLUM = '#7a5cc8';
type Keys = ([number, number] | [number, number, InterpT])[];

function fox(k: Kit) {
  const { g, path, disk, stroke, lin } = k;
  const root = g('Faísca / raposa');
  const tail = g('Cauda articulada', -89, 13, root);
  lin(path('Cauda / silhueta', 'M9 22C-40 56-120 40-165-6C-182-24-194-44-200-64C-150-76-100-56-62-20C-30 6-8 4 9-6Z', '#e8693a', tail), '#f68e4d', '#cf552c', 90);
  path('Plano de sombra', 'M-160-14C-110 20-50 18 9 10V22C-50 52-120 38-160-14Z', alpha('#a8402a', .4), tail);
  path('Ponta de marfim', 'M-200-64Q-164-78-128-66L-145-57-129-48-144-41-123-35Q-156-30-177-41Z', PAPER, tail);
  stroke('Luz na cauda', 'M-58-20C-96-52-150-72-192-62', alpha('#ffd9a8', .55), 3, tail);
  const leg = (name: string, x: number, y: number, front: boolean, distant: boolean) => {
    const upper = g(name, x, y, root);
    const c1 = distant ? '#a6492e' : front ? '#ee7f4a' : '#e46a38', c2 = distant ? '#8f3d2a' : front ? '#d9602f' : '#c9532c';
    lin(path('Coxa', front ? 'M-14-8C-2-14 14-12 19-8L14 40Q2 46-10 42Z' : 'M-32-8C-8-30 22-20 29-2L18 46Q0 52-20 42Z', c1, upper), c1, c2, 90);
    const lower = g('Canela e pata', front ? 2 : -6, 38, upper);
    path('Canela', 'M-12-6H12L7 32Q-2 37-11 34Z', distant ? '#a6492e' : '#d9602f', lower);
    path('Pata', 'M-12 24L6 25C26 26 36 31 33 38H-15Z', distant ? '#2a1f2e' : INK, lower);
    return { upper, lower };
  };
  const backFar = leg('Traseira / distante', -61, 20, false, true), frontFar = leg('Dianteira / distante', 52, 17, true, true);
  const body = g('Tronco', 0, 0, root);
  lin(path('Silhueta do corpo', 'M-112 6C-114-36-56-50 12-32C44-26 66-40 88-62L118-12C100 40 30 50 18 49L-68 45C-104 40-112 26-112 6Z', '#f08545', body), '#f89352', '#d65d2e', 90);
  path('Ventre', 'M-98 24C-44 44 8 46 40 30L84-12 108-16C100 30 64 44 20 49L-68 45C-90 40-98 34-98 24Z', alpha('#a8402a', .32), body);
  lin(path('Peito', 'M70-36C84-50 96-58 100-58L112-14C106 10 96 28 80 36 66 42 56 44 50 42 60 30 62 24 56 18 66 12 70 4 66-4Z', PAPER, body), '#fffaf0', '#f6dcb8', 90);
  stroke('Luz no lombo', 'M-96-18C-70-40-20-46 14-30', alpha('#ffd9a8', .55), 3, body);
  const back = leg('Traseira / frente', -63, 16, false, false), front = leg('Dianteira / frente', 65, 15, true, false);
  const head = g('Cabeça articulada', 74, -35, root), ear = g('Orelha próxima', -25, -34, head);
  path('Orelha distante', 'M16-30C28-52 44-74 56-86C58-62 56-40 50-18Z', '#a6492e', head);
  lin(path('Orelha externa', 'M-8 22C-24-18-30-44-24-64C6-52 28-24 36 10Z', '#e9733d', ear), '#f58a4a', '#d65d2e', 90);
  path('Orelha interna', 'M-14-38C6-26 18-8 22 4L-2 10Z', '#f6b27a', ear);
  path('Ponta da orelha', 'M-24-64C-14-60-6-54 2-46L-14-40Z', INK, ear);
  lin(path('Cabeça / cunha', 'M-49 10C-48-14-38-34-18-44C6-56 30-48 48-30L64-16C78-10 96-8 112-6C100 14 90 24 72 30C44 46 4 44-14 32Z', '#ef8044', head), '#f89352', '#df6a36', 90);
  lin(path('Bochecha e focinho', 'M-38 14C-6 24 24 2 44-14L62-4C76 0 98-2 111-6C100 14 90 24 72 30C46 46 4 46-18 32Z', PAPER, head), '#fffaf0', '#f6dcb8', 90);
  path('Nariz', 'M92-11C100-14 112-12 115-8C114-2 108 4 100 5C94 4 90-4 92-11Z', INK, head);
  disk('Rubor', 54, 6, 9, 5, '#f08f86', head, { opacity: .35 });
  const eye = g('Olho / piscar', 40, -21, head);
  disk('Olho', 0, 0, 6, 8, INK, eye, { rotation: -18 }); disk('Brilho do olho', 1.8, -3, 2, 2, '#ffffff', eye);
  const brow = stroke('Sobrancelha', 'M30-35q10-7 19-1', INK, 3, head);
  stroke('Sorriso', 'M70 12q12 6 22-5', INK, 2.3, head);
  const scarf = g('Lenço', 58, -17, root);
  lin(path('Fita', 'M12 1Q-21 3-50-19L-44-6-64 0Q-22 22 19 12Z', PLUM, scarf), '#8a6cd6', '#5e43ab', 90);
  lin(path('Nó', 'M-2-3Q14-12 20 0L16 16-5 12Z', '#9a80e0', scarf), '#ab94ec', '#7a5cc8', 90);
  return { root, body, tail, head, ear, eye, brow, scarf, back, front, backFar, frontFar };
}

export function foxJumpArt(sh: Shot) {
  const k = kit(sh), { g, path, disk, stroke, rect, key, lin, rad, halo, put } = k;
  sh.name = 'O salto'; sh.bg = '#f5e5be'; sh.dur = 96;
  const hills = g('Pradaria / recortes');
  lin(rect('Céu', 640, 300, 1280, 600, '#f7d3a2', hills), '#f6cc98', '#fdf0cf', 90);
  halo('Luz do amanhecer', 924, 250, 620, 420, '#fff0c0', .9, hills);
  rad(disk('Sol de papel', 924, 222, 170, 161, '#ffe2a0', hills), '#ffeab8', '#ffd27a');
  lin(path('Colina de argila', 'M0 464Q278 387 594 471 913 425 1280 444V720H0Z', '#d9c08a', hills), '#e4cc96', '#cfae72', 90);
  halo('Névoa da colina', 640, 470, 760, 44, '#fff3d6', .5, hills);
  lin(path('Colina de sálvia', 'M0 489Q191 421 465 482 662 527 837 465 1062 416 1280 494V720H0Z', '#b3b676', hills), '#bcc07f', '#98a468', 90);
  lin(path('Solo / plano de ação', 'M0 572L258 565 700 573 1280 556V720H0Z', '#7ea35f', hills), '#8cb066', '#6a9356', 90);
  lin(path('Margem escura', 'M0 694Q455 648 731 688L1280 657V720H0Z', '#4f7a52', hills), '#58865a', '#3d6446', 90);
  stroke('Estrias da colina', 'M90 519l124-14m813-13 141 13M814 530l87-10', alpha('#7d8c58', .7), 5, hills);
  const obstacle = g('Pedra e capim', 632, 564);
  halo('Sombra da pedra', 0, 4, 100, 9, '#34503c', .5, obstacle);
  lin(path('Pedra', 'M-86 2L-59-28-4-41 47-30 80 6Z', '#7d8f78', obstacle), '#8a9b84', '#62745f', 90);
  lin(path('Face da pedra', 'M-59-28L-4-41 29-24-34-12-86 2Z', '#c3c9a5', obstacle), '#d5d9b6', '#b3bb94', 90);
  for (const [x, y, z] of [[99, 596, .8], [542, 588, .52], [1145, 580, 1], [1211, 649, 1.1], [188, 659, .76]]) lin(put(path('Capim', 'M-21 0L-28-31-10-18-13-51 5-22 22-37 17-13 34-19 19 2Z', '#3f6b4a'), x, y, z), '#4e8456', '#2f5a42', 90);
  for (const [x, y] of [[300, 640], [760, 626], [1010, 604], [60, 700]]) { const fl = g('Florzinha', x, y); for (let i = 0; i < 5; i++) disk('Pétala', Math.cos(i * 1.2566) * 4.5, Math.sin(i * 1.2566) * 4.5, 3.2, 3.2, '#fff7ee', fl); disk('Miolo', 0, 0, 2.6, 2.6, '#f2b84b', fl); }
  const shadow = halo('Sombra / peso', 348, 566, 124, 11, '#34503c', .75, undefined, { opacity: .45 });
  const f = fox(k); put(f.root, 348, 470, 1.17, 0);
  const { root, body, head, tail, ear, eye, brow, scarf } = f;
  const X: Keys = [[0, 348], [17, 329], [22, 331, 'easeIn'], [27, 421, 'linear'], [41, 663, 'linear'], [55, 843, 'easeOut'], [60, 908], [65, 943], [78, 941], [95, 941]];
  key(root, 'x', X); key(shadow, 'x', X);
  key(root, 'y', [[0, 470], [12, 471], [21, 504, 'easeIn'], [25, 463, 'easeOut'], [41, 282, 'easeIn'], [57, 464, 'easeOut'], [62, 502, 'easeOut'], [68, 461], [76, 470], [95, 470]]);
  key(root, 'rotation', [[0, 0], [12, 4], [21, 10], [26, -21], [41, -5], [56, 18], [62, 8], [71, -4], [83, 0]]);
  key(root, 'scaleX', [[0, 1.17], [20, 1.25], [26, 1.31], [33, 1.14], [51, 1.24], [61, 1.30], [69, 1.12], [81, 1.17]]);
  key(root, 'scaleY', [[0, 1.17], [20, .91], [26, 1.20], [40, 1.12], [53, 1.20], [61, .84], [67, 1.18], [81, 1.17]]);
  key(body, 'x', [[0, 0], [21, -9], [29, 8], [50, 3], [62, 11], [76, 0]]);
  key(head, 'rotation', [[0, -7], [8, 1], [18, -6], [23, -16], [35, 9], [55, -10], [62, 22], [70, -11], [77, 1], [84, -4], [95, 1]]);
  key(ear, 'rotation', [[0, -4], [21, 13], [28, -21], [44, -4], [57, 7], [64, 18], [70, -13], [83, 0]]);
  key(scarf, 'rotation', [[0, 8], [21, 5], [27, 32], [38, 21], [50, -5], [59, 29], [65, -15], [73, 9], [95, 8]]);
  key(tail, 'rotation', [[0, 12], [12, 2], [21, -21], [27, -4], [42, 20], [50, 12], [59, -28], [65, -36], [72, 5], [80, 17], [89, 8], [95, 11]]);
  key(eye, 'scaleY', [[0, 1], [11, 1], [13, .12], [16, 1], [56, 1], [61, .11], [65, 1], [85, 1], [87, .1], [90, 1]]);
  key(brow, 'y', [[0, 0], [17, -4], [22, -8], [48, 0], [63, 3], [78, -1]]);
  for (const [i, part] of [f.front, f.back, f.frontFar, f.backFar].entries()) {
    const forward = i % 2 === 0, s = i < 2 ? 1 : .8, delay = i < 2 ? 0 : 2;
    key(part.upper, 'rotation', [[0, (i - 1) * 9], [20, forward ? 28 : -66], [26, forward ? -69 : 42], [37 + delay, forward ? -87 : -50], [51, forward ? -43 : 48], [58, forward ? -11 : 31], [62, forward ? 34 : -45], [73, (i - 1) * 9]]);
    key(part.lower, 'rotation', [[0, 0], [20, (forward ? -46 : 80) * s], [28, (forward ? -5 : -38) * s], [38 + delay, (forward ? 80 : -34) * s], [50, (forward ? 16 : 49) * s], [60, (forward ? -32 : 15) * s], [66, (forward ? -40 : 60) * s], [76, 0]]);
  }
  key(shadow, 'scaleX', [[0, 1], [22, .94], [42, .52], [60, 1.12], [76, 1]]); key(shadow, 'opacity', [[0, .45], [22, .5], [42, .14], [60, .52], [76, .45]]);
  for (const [i, [x, y]] of ([[866, 549], [901, 572], [958, 559], [980, 546], [835, 559]] as [number, number][]).entries()) {
    const dust = rad(disk('Poeira de aterrissagem', x, y, 10 + i % 3 * 5, 4 + i % 2 * 3, PAPER, undefined, { opacity: 0 }), alpha('#fff6e0', 1), alpha('#fff6e0', 0));
    key(dust, 'opacity', [[0, 0, 'hold'], [59 + (i % 2), .94], [66, .62], [74 + i, 0]]); key(dust, 'x', [[0, x, 'hold'], [60, x, 'easeOut'], [76, x + (i - 2) * 26]]); key(dust, 'y', [[0, y, 'hold'], [60, y, 'easeOut'], [76, y - 27 - i * 2]]);
  }
  ([[10, 'Preparação'], [21, 'Compressão'], [26, 'Impulso'], [41, 'Ápice'], [58, 'Contato'], [63, 'Aterrissagem'], [80, 'Recuperação']] as const).forEach(([fr, n]) => sh.markers.push({ f: fr, name: n }));
  void INK;
}
