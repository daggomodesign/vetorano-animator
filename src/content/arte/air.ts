// Pelos ares — manhã suave: céu em degradê, serras em camadas com névoa, rio refletindo o céu e um balão com volume.
import type { Shot } from '../../core/types';
import { alpha, cloud, curve, kit, pine, ridge, type Kit, type Pt } from './kit';

const INK = '#38343f', PLUM = '#6b4f86';

function balloon(k: Kit) {
  const { g, path, stroke, disk, rect, lin, rad, halo, wave } = k;
  const root = g('Balão de recortes');
  const silk = g('Envelope listrado', 0, -23, root);
  const prof: Pt[] = [[-177, 0], [-168, 62], [-146, 108], [-110, 136], [-62, 146], [-14, 130], [40, 94], [88, 56], [118, 34], [126, 28]];
  const edge = (u: number): Pt[] => prof.map(([y, hw]) => [u * hw, y]);
  const gore = (u1: number, u2: number) => curve([...edge(u1), ...edge(u2).slice(1).reverse()], true);
  lin(path('Silhueta', gore(-1, 1), '#e0674d', silk), '#e8765a', '#c24a44', 90);
  const us = [-1, -.81, -.31, .31, .81, 1], cols = ['#b93a3a', '#f2a548', '#fff0d2', '#ee7b58', '#b33a3c'];
  cols.forEach((c, i) => path(['Gomo escuro', 'Gomo ocre', 'Gomo marfim', 'Gomo coral', 'Gomo escuro'][i], gore(us[i], us[i + 1]), c, silk));
  lin(path('Volume do envelope', gore(-1, 1), '#000000', silk), alpha('#40122c', .4), alpha('#ffffff', .22), 0, alpha('#ffffff', 0));
  for (const u of [-.81, -.31, .31, .81]) stroke('Costura', curve(edge(u)), alpha('#6e2330', .28), 1.6, silk);
  rad(disk('Brilho do tecido', 66, -100, 28, 54, '#ffffff', silk, { rotation: 22 }), alpha('#ffffff', .42), alpha('#ffffff', 0));
  rect('Coroa escura', 0, 127, 60, 12, INK, silk, { r: 4, rotation: -3 });
  const glow = halo('Luz do queimador', 0, 142, 34, 28, '#ffd98a', .9, silk);
  wave(glow, 'opacity', 14, .7, 1, .7);
  const basket = g('Cesta / pêndulo', 0, 107, root);
  stroke('Cabos', 'M-21 0l-27 62M22 0l28 62M-7 0l-14 62M8 0l15 62', alpha(INK, .7), 2.4, basket);
  const pilot = g('Piloto', -7, 56, basket);
  lin(disk('Cabeça', 0, 0, 19, 22, '#d79a72', pilot), '#eab088', '#c98660', 60);
  path('Boina', 'M-21-6Q-27-28 6-30L26-21 25-10Q8-16-21-6Z', PLUM, pilot);
  stroke('Perfil', 'M4-4l11 8-6 4', '#6a3f3f', 2.4, pilot); disk('Olho', 6, -9, 2.5, 3.2, INK, pilot);
  const pennant = path('Cachecol', 'M0-1Q-29-8-67 3l11 9-15 7q43-15 71-7Z', '#f6c85a', basket, { x: -19, y: 69 });
  lin(path('Cesto', 'M-57 59L58 55Q56 90 46 117L-43 112Q-52 90-57 59Z', '#c48c5c', basket), '#d09d6b', '#8c5a3b', 90);
  lin(path('Painel do cesto', 'M-61 56L62 52Q63 60 61 68L-59 72Q-62 64-61 56Z', '#6b4545', basket), '#7d524f', '#553839', 90);
  stroke('Trama', 'M-48 88l94-4M-44 101l86-4M-37 113l72-3', '#f0c895', 2.2, basket, { opacity: .55 });
  stroke('Trama vertical', 'M-30 76v36M-8 75v38M14 74v38M36 73v36', '#8a5a3a', 2, basket, { opacity: .5 });
  stroke('Luz no cesto', 'M54 64Q52 90 44 113', '#ffe8c0', 3, basket, { opacity: .45 });
  wave(silk, 'scaleX', 96, 1, .968, 1); wave(basket, 'rotation', 80, 8, -8, 8); wave(pilot, 'rotation', 104, -5, 12, -5); wave(pennant, 'rotation', 21, -15, 16, -15);
  return root;
}

export function airArt(sh: Shot) {
  const k = kit(sh), { g, path, stroke, disk, rect, lin, rad, halo, wave, put } = k;
  sh.bg = '#cfe6e2'; sh.dur = 144;
  const bg = g('Cenário / planos de luz');
  lin(rect('Céu', 640, 360, 1280, 720, '#8fc4df', bg), '#8fc3df', '#fbe5c0', 90, '#d5e9e4');
  halo('Luz do sol', 1010, 222, 640, 560, '#fff1c4', .95, bg);
  rad(disk('Sol', 1010, 222, 74, 74, '#fffbe9', bg), '#fffdf2', '#ffe9a8');
  const fog = g('Nuvens distantes', 0, 0, bg);
  cloud(k, 'Nuvem', 216, 167, .8, fog, '#ffffff', '#f6e4d0'); cloud(k, 'Nuvem', 1090, 277, 1.24, fog, '#ffffff', '#f6e1cc'); wave(fog, 'x', 144, -22, 58, -22);
  ridge(k, 'Serra distante', [[-30, 452], [120, 352], [236, 410], [372, 318], [500, 414], [620, 372], [760, 452], [930, 340], [1080, 420], [1210, 352], [1320, 430]], '#b2d0dc', '#d6e8e8', '#7aa3bb', .4, bg);
  halo('Névoa alta', 640, 440, 820, 60, '#fff4de', .5, bg);
  ridge(k, 'Serra com neve', [[-30, 520], [160, 430], [260, 480], [500, 284], [650, 398], [760, 360], [900, 430], [1060, 330], [1180, 402], [1320, 350]], '#86b3b4', '#b6d6c8', '#3f7f8c', .42, bg);
  path('Neve em sombra', 'M500 284L506 322L484 344L468 328L439 334Z', '#cfe1ec', bg); path('Neve iluminada', 'M500 284L566 334L544 325L526 345L506 322Z', '#fffaf0', bg);
  path('Neve em sombra', 'M1060 330L1066 356L1044 378L1026 362L996 370Z', '#cfe1ec', bg); path('Neve iluminada', 'M1060 330L1127 370L1105 362L1088 380L1066 356Z', '#fffaf0', bg);
  halo('Névoa do vale', 640, 520, 820, 56, '#fff4de', .55, bg);
  lin(path('Colinas verdes', 'M-20 560C150 500 330 520 470 560S760 590 980 530S1220 480 1300 500V720H-20Z', '#7fb596', bg), '#86bb9a', '#5c9a86', 90);
  for (const [x, y, s] of [[60, 548, .22], [110, 556, .28], [300, 560, .24], [352, 552, .2], [960, 536, .26], [1010, 530, .22], [1100, 516, .24], [1200, 506, .2]] as const) pine(k, x, y, s, bg, '#6fae98', '#4f8d83');
  const river: [Pt[], Pt[]] = [[[1210, 476], [1000, 498], [880, 526], [800, 556], [700, 590], [610, 630], [548, 690], [520, 730]], [[1210, 481], [1010, 512], [920, 542], [860, 574], [790, 612], [720, 652], [706, 690], [724, 730]]];
  lin(path('Rio', curve([...river[0], ...[...river[1]].reverse()], true), '#cfe8ee', bg), '#e7f4f2', '#9fd0da', 60);
  stroke('Reflexos do rio', 'M980 512Q900 530 840 556M770 598Q700 628 650 668', alpha('#ffffff', .65), 3, bg);
  const front = g('Primeiro plano', 0, 0, bg);
  lin(path('Encosta esquerda', 'M-20 600C120 560 280 610 400 680S560 750 560 760H-20Z', '#3d7d73', front), '#468a7e', '#2a5d5e', 90);
  lin(path('Encosta direita', 'M1300 575C1140 560 980 640 900 720L880 760H1300Z', '#3a7a72', front), '#448378', '#285b5e', 90);
  for (const [x, y, s] of [[87, 619, 1.1], [186, 636, .72], [1158, 659, 1.1], [1240, 626, 1.55]] as const) pine(k, x, y, s, front, '#4f9a83', '#2c6a66', '#4a3434');
  const b = balloon(k); put(b, 626, 302, 1.22, 0);
  wave(b, 'y', 144, 304, 259, 282, 329, 304); wave(b, 'x', 144, 588, 674, 588); wave(b, 'rotation', 144, -4, -8, 1, 5, -4);
  const c = cloud(k, 'Nuvem', 881, 494, .7, undefined, '#ffffff', '#f6e1cc'); wave(c, 'x', 144, 879, 974, 879);
  sh.markers.push({ f: 37, name: 'Subida' }, { f: 82, name: 'Deriva' });
}
