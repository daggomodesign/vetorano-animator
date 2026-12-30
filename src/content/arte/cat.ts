// Patinhas — sala aconchegante com luz de janela, gato de pelagem escura com luz de contorno e um novelo travesso.
import type { Obj, Shot } from '../../core/types';
import { alpha, kit, type Kit } from './kit';

const INK = '#232436', FUR = '#2f3149', PLUM = '#5b4a7e';

function cat(k: Kit) {
  const { g, path, disk, stroke, key, lin, rad } = k;
  const root = g('Nino, o gato');
  const tail = g('Cauda de Nino', -82, 35, root);
  stroke('Cauda', 'M0 0C-75 22-172 17-162-60q9-49 46-20', FUR, 24, tail);
  stroke('Luz na cauda', 'M-8-6C-75 14-160 10-170-56', alpha('#b7a2d6', .5), 3, tail, { x: -3, y: -8 });
  key(tail, 'rotation', [[0, 8], [26, -13], [52, 8]], true);
  lin(path('Silhueta agachada', 'M-146 36C-160-14-120-46-80-50-30-54 20-60 70-18L134 65C70 100-60 104-122 79Q-142 62-146 36Z', FUR, root), '#3a3c58', '#1e1f2e', 90);
  stroke('Luz no lombo', 'M-140 18C-146-12-112-40-74-48', alpha('#b7a2d6', .55), 3, root);
  path('Peito', 'M26 23L108-1 128 63Q89 86 42 75Z', '#4a4d6a', root);
  lin(disk('Pata traseira', -94, 70, 62, 29, '#2c2e44', root, { rotation: -8 }), '#383a55', '#1c1d2c', 90);
  const head = g('Cabeça de Nino', 41, -37, root);
  path('Orelha esquerda', 'M-100-10C-108-60-104-110-96-134C-70-116-36-86-16-52Z', FUR, head); path('Orelha direita', 'M30-60C60-94 90-112 108-120C116-80 116-36 112 0Z', '#282a3f', head);
  path('Interior esquerdo', 'M-92-104C-72-90-52-70-40-52L-90-30Z', '#d98a8a', head); path('Interior direito', 'M96-90C98-62 98-44 94-30L58-52Z', '#cf7f82', head);
  lin(path('Cabeça arredondada', 'M-112-14C-108-66-50-80 6-74 66-80 122-58 130-6 136 46 70 72 6 74-60 78-114 44-112-14Z', FUR, head), '#3c3e5a', '#252638', 90);
  stroke('Luz no rosto', 'M-110-12C-107-46-84-68-46-75', alpha('#b7a2d6', .55), 3, head);
  for (const [j, x, y] of [[0, -48, -8], [1, 57, -14]] as const) {
    const eye = g(j ? 'Olho direito' : 'Olho esquerdo', x, y, head);
    rad(disk('Íris', 0, 0, j ? 30 : 34, j ? 30 : 34, '#f4cf68', eye, { rotation: -18 }), '#ffe58a', '#e9b43d');
    const pupil = g('Pupila móvel', 9, 0, eye);
    disk('Pupila', 8, 0, j ? 6 : 7.5, j ? 20 : 23, INK, pupil, { rotation: -8 });
    disk('Reflexo', 2, -11, 5, 5, '#ffffff', pupil, { opacity: .9 });
    key(eye, 'scaleY', [[0, 1], [23, 1], [25, .1], [28, 1], [81, 1], [84, .08], [88, 1], [96, 1]], true);
    key(pupil, 'x', [[0, 0], [22, 9], [55, -12], [66, 9], [96, 0]], true);
  }
  path('Nariz rosa', 'M-14 22C-4 17 18 17 29 18C24 30 18 37 14 38C6 34-6 30-14 22Z', '#ec9e91', head);
  stroke('Sorriso', 'M13 35q4 20 25 10M13 35q-5 19-21 12', '#f6e8cf', 3, head);
  for (const side of [-1, 1]) stroke('Bigodes', `M${side * 70} 24l${side * 76} -9m${-side * 70} 16 ${side * 62} 16`, alpha('#f6e8cf', .85), 2.4, head);
  const paw = g('Pata que alcança', 76, 63, root);
  lin(path('Braço longo', 'M-24-17Q16-42 92-23 134-25 145-11L143 8Q49 29-25 22Z', '#35374f', paw), '#3d3f5a', '#272839', 90);
  stroke('Sulcos da pata', 'M121-8v13m11-14-1 12', '#8e86ab', 2.6, paw);
  key(paw, 'scaleX', [[0, .64], [30, .69], [46, 1.22], [51, 1.26], [64, .72], [84, .64], [96, .64]], true);
  key(paw, 'rotation', [[0, 8], [32, -4], [48, -12], [56, 10], [64, 19], [80, 8]], true);
  key(head, 'rotation', [[0, -10], [23, 3], [41, -13], [51, 6], [70, -6], [96, -10]], true);
  return root;
}

export function catArt(sh: Shot) {
  const k = kit(sh), { g, path, disk, stroke, key, lin, rad, halo, put } = k;
  sh.bg = '#e8a99f'; sh.dur = 96;
  const bg = g('Cenário / formas planas');
  lin(path('Parede', 'M0 0H1280V500L0 488Z', '#f0b8a8', bg), '#f4c3b0', '#e39a93', 90);
  halo('Calor da janela', 280, 220, 520, 360, '#ffe6b8', .7, bg);
  lin(path('Janela oblíqua', 'M106 0L494 0 426 346 78 317Z', '#fde8c2', bg), '#fff0cf', '#f8d4a4', 90);
  stroke('Divisória da janela', 'M248 4l-40 320M91 170l358 24', '#b86f73', 7, bg);
  stroke('Moldura da janela', 'M106 0L78 317 426 346 494 0', '#b86f73', 9, bg);
  lin(path('Chão', 'M0 488L1280 524V720H0Z', '#c97d79', bg), '#d08683', '#a45a66', 90);
  stroke('Rodapé', 'M0 486L1280 522', '#f5d3c2', 6, bg);
  stroke('Tábuas do piso', 'M0 560L1280 590M0 640L1280 672M300 500L240 720M760 512L820 720', alpha('#7d3f56', .22), 3, bg);
  lin(path('Luz na parede', 'M78 317L426 346L508 502L158 492Z', '#ffe9b8', bg), alpha('#ffe9b8', .55), alpha('#ffe9b8', .18), 90);
  lin(path('Luz no chão', 'M158 492L508 502L613 672L232 645Z', '#ffe9b8', bg), alpha('#ffe9b8', .5), alpha('#ffe9b8', 0), 90);
  lin(path('Tapete ocre', 'M192 535L937 530 1175 648 85 678Z', '#e4ab65', bg), '#f3be76', '#d98f52', 90);
  path('Borda do tapete', 'M222 549L918 545 1112 638 134 664Z', 'none', bg, { stroke: alpha('#a8505c', .6), strokeWidth: 3 });
  stroke('Listras do tapete', 'M166 649l918-24m-879 9 851-24', '#a35962', 4, bg, { opacity: .8 });
  const plant = g('Planta do canto', 1076, 482, bg);
  stroke('Ramos', 'M2-74L-26-227M4-75L45-248M-3-71l-66-80M3-74L-14-160M3-74L26-170', '#2d3a3c', 5, plant);
  for (const [x, y, rot, sc] of [[-26, -227, -70, 1], [45, -248, -25, 1.05], [-69, -151, 200, .95], [-14, -160, 190, .8], [26, -170, -10, .85], [-26, -227, 15, .8], [45, -248, -150, .75]] as const) {
    const leaf = g('Folha', x, y, plant); leaf.p.rotation = rot; leaf.p.scaleX = leaf.p.scaleY = sc;
    lin(path('Limbo', 'M0 0C18-17 50-17 70 0C50 17 18 17 0 0Z', '#6fb08e', leaf), '#7cbd98', '#4a8a76', 60);
    stroke('Nervura', 'M4 0H58', alpha('#ffffff', .35), 2, leaf);
  }
  halo('Sombra do vaso', 1076, 540, 80, 12, '#6b3a4c', .5, bg);
  lin(path('Vaso', 'M-59-75L59-72 38 54-35 57Z', PLUM, plant), '#74609a', '#463a68', 0);
  path('Borda do vaso', 'M-64-82L64-79 62-62-62-65Z', '#86729f', plant);
  halo('Sombra do gato', 603, 562, 259, 20, '#7b3d51', .55, bg);
  const c = cat(k); put(c, 529, 443, 1.27, 0);
  key(c, 'x', [[0, 528], [30, 510], [44, 575], [52, 586], [68, 546], [96, 528]], true); key(c, 'scaleY', [[0, 1.27], [26, 1.21], [35, 1.14], [46, 1.32], [54, 1.22], [70, 1.3], [86, 1.27], [96, 1.27]], true); key(c, 'rotation', [[0, 0], [31, -3], [48, 4], [60, -1], [82, 0], [96, 0]], true);
  const thread = stroke('Fio solto', 'M737 543q36 23 88 5t71-2q14-21-12-19c-27 2-1 17 29 11', '#9c4960', 3.5);
  key(thread, 'opacity', [[0, .8], [45, 1], [90, .8]], true);
  const yarn = g('Novelo / alvo', 891, 527);
  halo('Sombra do novelo', 4, 28, 40, 8, '#6b3a4c', .5, yarn);
  rad(disk('Novelo', 0, 0, 35, 34, '#d9475f', yarn), '#ee6a7e', '#bf3b55');
  stroke('Voltas do fio', 'M-26-17Q-2-26 27-12M-33-5Q3-17 33 1M-25 21Q3 6 30 14M-4-33Q-22-2 5 33', '#f7c3b2', 2.8, yarn, { opacity: .85 });
  disk('Brilho do novelo', -11, -13, 8, 5, '#ffffff', yarn, { rotation: -30, opacity: .5 });
  key(yarn, 'x', [[0, 891], [46, 891, 'easeOut'], [58, 939], [69, 947], [86, 897], [96, 891]], true); key(yarn, 'rotation', [[0, 0], [46, 0, 'easeOut'], [64, 104], [88, 10], [96, 0]], true); key(yarn, 'y', [[0, 527], [46, 527, 'easeOut'], [52, 507, 'easeIn'], [59, 527], [96, 527]], true);
  sh.markers.push({ f: 29, name: 'O gato mira' }, { f: 48, name: 'A patinha alcança' }, { f: 59, name: 'O novelo escapa' });
  void (null as unknown as Obj);
}
