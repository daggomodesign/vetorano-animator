// Bola saltitante — estúdio claro com luz de cima, sombra de contato suave e uma bola com volume.
import type { Shot } from '../../core/types';
import { alpha, kit } from './kit';

const INK = '#3d2e35', TEAL = '#3f7f86', CORAL = '#ee5a3d', CREAM = '#fff0d2', NAVY = '#33407a';

/** Faixa de latitude de uma esfera de raio r (centro na origem), entre as alturas a e b, levemente curva. */
function band(r: number, a: number, b: number, bow: number) {
  const xa = Math.sqrt(r * r - a * a), xb = Math.sqrt(r * r - b * b);
  return `M${-xa} ${a}Q0 ${a + bow} ${xa} ${a}A${r} ${r} 0 0 1 ${xb} ${b}Q0 ${b + bow} ${-xb} ${b}A${r} ${r} 0 0 1 ${-xa} ${a}Z`;
}

export function bouncingBall(sh: Shot) {
  const k = kit(sh), { g, disk, path, stroke, rect, key, lin, rad, halo } = k;
  sh.name = 'Bola saltitante'; sh.bg = '#f7ead2'; sh.dur = 96;
  const bg = g('Estúdio / referência de altura');
  lin(rect('Parede', 640, 272, 1280, 548, '#fdf6e6', bg), '#fdf7e8', '#f4e3c3', 90);
  halo('Luz de estúdio', 700, 250, 780, 430, '#fffaf0', .95, bg);
  lin(rect('Piso', 640, 630, 1280, 180, '#e9cfa5', bg), '#ecd4ab', '#d9b987', 90);
  lin(rect('Rodapé de sombra', 640, 541, 1280, 22, '#c9a878', bg), alpha('#b99366', .0), alpha('#b99366', .38), 90);
  halo('Reflexo de luz no piso', 700, 600, 720, 70, '#fff6e0', .7, bg);
  stroke('Linha de contato', 'M78 554H1202', '#a98660', 2.5, bg, { opacity: .5 });
  const guide = stroke('Trajetória das quedas', 'M269 171Q354 171 440 502M440 502Q549 124 658 502M658 502Q721 302 785 502M785 502Q821 408 858 502M858 502Q884 464 911 502', TEAL, 3, bg, { opacity: .38 });
  guide.d.stroke.dash = 'dot';
  const height = g('Marcações da queda', 113, 0, bg);
  rect('Fundo da régua', 10, 366, 62, 384, '#ffffff', height, { r: 18, opacity: .38 });
  stroke('Régua gráfica', 'M0 183V553m0-334h27m-27 80h15m-15 80h27m-27 80h15', TEAL, 3.2, height, { opacity: .85 });
  const shadow = rad(disk('Sombra de contato', 269, 559, 72, 10, '#4a3328', bg, { opacity: .2 }), '#4a3328', alpha('#4a3328', 0));
  const ball = g('Bola / pivô no contato', 269, 223);
  const face = g('Superfície da bola', 0, -52, ball);
  rad(disk('Disco coral', 0, 0, 52, 52, CORAL, face), '#f46c4a', '#e9503a');
  path('Marca pintada', band(52, -28, -11, 9), CREAM, face);
  path('Faixa azul', band(52, 14, 25, 8), NAVY, face);
  disk('Pequena marca', 29, 4, 5.5, 4, CREAM, face, { rotation: -24, opacity: .9 });
  // luz fixa sobre a superfície: a bola gira, a luz não
  const volume = path('Sombra de forma', 'M45-78A52 52 0 0 1-45-26C-7-29 23-47 45-78Z', '#7d1e2e', ball);
  lin(volume, alpha('#7d1e2e', .0), alpha('#7d1e2e', .42), 45); volume.p.y = 0;
  halo('Meia-luz', -14, -68, 34, 30, '#ffffff', .4, ball);
  disk('Brilho', -17, -77, 11, 6.5, '#ffffff', ball, { rotation: -32, opacity: .8 });
  const impact = [17, 38, 54, 65, 73], floor = 554;
  const X: [[number, number], ...[number, number][]] = [[0, 269], [17, 440], [38, 658], [54, 785], [65, 858], [73, 911], [82, 955], [90, 968], [95, 971]];
  key(ball, 'x', X.map(([f, x]) => [f, x, f < 73 ? 'linear' : 'easeOut'])); key(shadow, 'x', X.map(([f, x]) => [f, x, f < 73 ? 'linear' : 'easeOut']));
  key(ball, 'y', [[0, 223, 'easeIn'], [17, floor, 'hold'], [18, floor, 'easeOut'], [27, 365, 'easeIn'], [38, floor, 'hold'], [39, floor, 'easeOut'], [46, 454, 'easeIn'], [54, floor, 'hold'], [55, floor, 'easeOut'], [60, 507, 'easeIn'], [65, floor, 'easeOut'], [69, 535, 'easeIn'], [73, floor], [95, floor]]);
  key(ball, 'scaleX', [[0, 1], [14, .86], [16, .75], [17, 1.44], [18, 1.35], [20, .87], [27, 1], [37, .84], [38, 1.3], [39, 1.23], [42, .92], [46, 1], [53, .92], [54, 1.19], [55, 1.17], [57, .95], [60, 1], [64, .96], [65, 1.12], [69, 1], [73, 1.055], [77, .981], [82, 1.007], [92, 1]]);
  key(ball, 'scaleY', [[0, 1], [14, 1.2], [16, 1.32], [17, .56], [18, .63], [20, 1.19], [27, 1], [37, 1.18], [38, .69], [39, .78], [42, 1.1], [46, 1], [53, 1.08], [54, .81], [55, .83], [57, 1.04], [60, 1], [64, 1.04], [65, .88], [69, 1], [73, .943], [77, 1.014], [82, .994], [92, 1]]);
  key(face, 'rotation', [[0, -27, 'linear'], [20, 41, 'linear'], [40, 132, 'linear'], [65, 262, 'linear'], [73, 309, 'easeOut'], [90, 393], [95, 391]]);
  const size = impact.flatMap((f, i) => [[f - 3, .86 + i * .028], [f, 1.24 - i * .045], [f + 2, 1 - i * .013]] as [number, number][]);
  key(shadow, 'scaleX', [[0, .55], ...size, [95, .98]]);
  key(shadow, 'opacity', [[0, .12], ...impact.flatMap(f => [[f - 3, .24], [f, .62], [f + 2, .33]] as [number, number][]), [95, .36]]);
  for (const [i, f] of impact.slice(0, 3).entries()) {
    const x = [440, 658, 785][i], r = g('Acento de impacto ' + (i + 1), x, 549);
    const rays = stroke('Traços de impacto', 'M-86 5l-17-7m31-4-12-17m161 13 16-14m-11 24 23-5', CORAL, 3.4 + i * .1, r); rays.p.opacity = 0;
    key(rays, 'opacity', [[0, 0, 'hold'], [f, .85], [f + 3, 0]]); key(r, 'scaleX', [[0, .78, 'hold'], [f, .8], [f + 4, 1.19]]);
  }
  impact.forEach((f, i) => sh.markers.push({ f, name: `Impacto ${i + 1}` })); sh.markers.push({ f: 85, name: 'Assentamento' });
  void INK;
}
