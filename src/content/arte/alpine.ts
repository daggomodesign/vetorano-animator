// Horizonte alpino — vale em camadas, luz baixa de inverno vinda da direita, névoa entre os planos e pinheiros em duas tonalidades.
import type { Shot } from '../../core/types';
import { alpha, cloud, curve, kit, pine, ridge, type Pt } from './kit';

export function alpineArt(sh: Shot) {
  const k = kit(sh), { g, path, stroke, disk, rect, lin, rad, halo, wave } = k;
  sh.bg = '#b8dccc';
  const bg = g('Paisagem');
  lin(rect('Céu', 640, 360, 1280, 720, '#8fcfd8', bg), '#8fcdd8', '#fff0cc', 90, '#d9efdc');
  halo('Luz do sol', 887, 200, 600, 420, '#fff4c8', .95, bg);
  rad(disk('Sol de inverno', 887, 177, 93, 93, '#fffbe6', bg), '#fffdf3', '#ffeeb4');
  const clouds = g('Nuvens', 0, 0, bg);
  cloud(k, 'Nuvem alta', 120, 120, 1.0, clouds, '#ffffff', '#e9f0ea'); cloud(k, 'Nuvem distante', 1030, 214, .9, clouds, '#ffffff', '#f3ead8');
  wave(clouds, 'x', 143, 0, 48, 0);
  ridge(k, 'Serra distante', [[-30, 430], [110, 330], [170, 364], [330, 222], [400, 254], [500, 150], [570, 190], [700, 160], [760, 214], [900, 320], [1000, 284], [1100, 340], [1300, 300]], '#b4d8d3', '#d4eadc', '#7fb0b4', .38, bg);
  halo('Névoa distante', 640, 330, 820, 70, '#f6fbea', .55, bg);
  ridge(k, 'Picos de granito', [[-30, 500], [120, 410], [220, 432], [360, 331], [440, 360], [573, 156], [640, 228], [720, 200], [830, 326], [960, 296], [1110, 372], [1300, 330]], '#7fb7ad', '#a9d2bf', '#3f8586', .4, bg);
  path('Neve no pico', 'M573 156L638 226L618 214L600 238L580 210L558 236L542 214L527 226Z', '#cfe3ec', bg);
  path('Face iluminada', 'M573 156L638 226L618 214L600 238L580 210Z', '#fffaf0', bg);
  halo('Névoa do vale', 640, 470, 840, 64, '#f6fbea', .65, bg);
  lin(path('Encosta verde', 'M-20 548C120 500 260 520 360 560S600 600 800 548S1100 500 1300 540V720H-20Z', '#4f9a86', bg), '#5aa58f', '#33705f', 90);
  lin(path('Vale', 'M-20 470C140 430 260 450 420 480S720 505 900 470S1160 440 1300 470V720H-20Z', '#a8d49e', bg), '#b4dba6', '#6fb085', 90);
  halo('Luz rasante no vale', 900, 500, 420, 40, '#fff3c0', .5, bg);
  const L: Pt[] = [[730, 486], [700, 512], [640, 536], [560, 556], [500, 586], [486, 630], [520, 680], [560, 745]];
  const R: Pt[] = [[748, 486], [738, 514], [700, 548], [630, 574], [590, 604], [600, 640], [660, 690], [735, 745]];
  lin(path('Rio de degelo', curve([...L, ...[...R].reverse()], true), '#c9ded0', bg), '#e6f5f1', '#9fd0da', 60);
  stroke('Reflexos do rio', 'M716 500Q690 530 630 552M560 580Q510 610 520 656', alpha('#ffffff', .65), 3, bg);
  const pines = g('Pinheiros distantes', 0, 0, bg);
  for (let i = 0; i < 33; i++) { const x = (i * 139) % 1310; pine(k, x, 496 + Math.sin(x / 191) * 16, .26 + (i % 5) * .055, pines, '#6fae98', '#4b8a7d'); }
  const front = g('Floresta em primeiro plano');
  lin(path('Margem esquerda', 'M-20 520C150 548 280 630 390 700L430 760H-20Z', '#3a7a68', front), '#3f8572', '#24574f', 90);
  lin(path('Margem direita', 'M810 760C890 690 1010 620 1130 590S1260 560 1300 556V760Z', '#3a7a68', front), '#418b76', '#25594f', 90);
  for (let i = 0; i < 18; i++) {
    const x = i < 10 ? i * 34 - 43 : 1041 + (i - 10) * 35;
    pine(k, x, i < 10 ? 570 + i * 13 : 648 - (i - 10) * 7, .5 + ((i * 7) % 6) * .12, front, '#3f8a74', '#255f57');
  }
  lin(path('Primeiro plano', 'M-20 640C140 640 320 700 400 740H-20ZM980 760C1100 690 1200 650 1300 646V760Z', '#2a5f56', front), '#2f665c', '#1c463f', 90);
  pine(k, 57, 701, 2.7, front, '#3a8470', '#1f524c', '#3d2a2c'); pine(k, 159, 721, 1.4, front, '#438f78', '#26605a', '#3d2a2c');
  pine(k, 1231, 685, 2.0, front, '#3a8470', '#1f524c', '#3d2a2c'); pine(k, 1126, 721, 1.1, front, '#438f78', '#26605a', '#3d2a2c');
  const birds = g('Pássaros');
  lin(path('Asas', 'M765 121q21-9 35 6 12-18 35-15-18 6-32 26-16-13-38-17z', '#3f6f6c', birds), '#4a7f7a', '#2f5b5b', 90);
  lin(path('Asas', 'M864 90q17-5 27 5 12-13 26-11-12 6-24 20-12-10-29-14z', '#4a7f7a', birds), '#568c85', '#35625f', 90);
  wave(birds, 'x', 143, 0, 42, 0); wave(birds, 'y', 143, 0, -13, -6, 9, 0);
  wave(front, 'x', 143, 0, -13, 0); wave(pines, 'x', 143, 0, -4, 0);
}
