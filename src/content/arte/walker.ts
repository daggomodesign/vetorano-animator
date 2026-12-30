// Personagem a caminhar — atravessa a cena com os pés apoiados no caminho de terra, numa manhã de sol suave.
// A figura é a mesma da Biblioteca (linogravura); o ciclo vem de rig/walk.ts.
import type { Shot } from '../../core/types';
import { newObj } from '../../engine/scene';
import { CHAR_STYLES, MOTIONS, applyMotion, buildCharacter } from '../../rig/characters';
import { WALK_ADVANCE, WALK_FRAMES } from '../../rig/walk';
import { alpha, cloud, kit } from './kit';

const SCALE = 1.5, CYCLES = 5;


export function walkerArt(s: Shot) {
  const k = kit(s), { g, path, disk, rect, key, wave, lin, halo } = k;
  s.bg = '#dff3ff'; s.dur = CYCLES * WALK_FRAMES;
  // — cenário: manhã aberta, colinas suaves e um caminho de terra
  lin(rect('Céu', 640, 300, 1280, 600, '#aedcee', undefined), '#9fd5ea', '#fff0d0', 90, '#d4eef0');
  halo('Luz do sol', 1010, 150, 560, 380, '#fff3c4', .95);
  k.rad(disk('Sol', 1010, 150, 52, 52, '#fffbe8'), '#fffdf2', '#ffecaa');
  const clouds = g('Nuvens');
  for (const [x, y, sc, c] of [[236, 130, .9, 0], [700, 82, .6, 1], [1100, 244, .75, 2]] as const) wave(cloud(k, 'Nuvem', x, y, sc, clouds, '#ffffff', '#e4eef6'), 'x', s.dur, x, x + 26 * (c % 2 ? -1 : 1), x);
  const hills = g('Colinas');
  lin(path('Colina distante', 'M-20 520Q160 440 340 500T700 484T1040 470T1300 492V720H-20Z', '#b9dec8', hills), '#b9dec8', '#9bcdab', 90);
  lin(path('Colina próxima', 'M-20 566Q220 500 470 550T900 538T1300 522V720H-20Z', '#90c99b', hills), '#93cb9d', '#6fb185', 90);
  for (const [x, y, sc] of [[176, 548, 1.05], [1072, 536, 1.2], [1190, 556, .8], [420, 566, .7]] as const) {
    const t = g('Árvore', x, y, hills); t.p.scaleX = t.p.scaleY = sc;
    path('Tronco', 'M-5 0L-4-52 5-52 7 0Z', '#8a5f48', t);
    halo('Sombra da copa', 0, 6, 54, 8, '#2f5c3b', .35, t);
    lin(disk('Copa', 0, -86, 48, 54, '#5fae6b', t), '#67b671', '#3f8f58', 40);
    lin(disk('Copa em luz', 14, -98, 30, 34, '#86c97f', t), '#a8dc8c', '#7cc17a', 60);
  }
  lin(rect('Chão', 640, 662, 1500, 148, '#8fcb78'), '#97d27b', '#5fa65a', 90);
  lin(path('Caminho de terra', 'M-20 636Q420 606 1300 622V720H-20Z', '#f3e2b8'), '#f6e7bf', '#dcc190', 90);
  path('Borda do caminho', 'M-20 636Q420 606 1300 622L1300 630Q420 614-20 646Z', alpha('#b59560', .3));
  for (const [x, y, sc] of [[70, 618, 1], [250, 607, .8], [560, 603, 1.1], [880, 606, .9], [1130, 612, 1.2], [1236, 620, .8]] as const) {
    const tuft = path('Tufo de capim', 'M0 0L-8-18-2-8 1-24 6-8 13-16 10 0Z', '#4f9c55'); k.put(tuft, x, y, sc);
  }
  for (const [x, y] of [[148, 614], [700, 604], [972, 609], [1180, 616]] as const) {
    const fl = g('Florzinha', x, y);
    for (let i = 0; i < 5; i++) disk('Pétala', Math.cos(i * 1.2566) * 4, Math.sin(i * 1.2566) * 4 - 6, 3, 3, '#fff7ee', fl);
    disk('Miolo', 0, -6, 2.4, 2.4, '#f2b84b', fl);
  }
  // — personagem (rig com esqueleto, IK desligado e ciclo em loop)
  const b = buildCharacter({ ...CHAR_STYLES[2], scale: SCALE }), root = b.objects[0];
  root.p.x = 640; root.p.y = 640;
  const objects = b.objects.slice();
  // a sombra pertence ao personagem: anda com ele, abre na passada e fecha quando as pernas se cruzam
  const shadow = newObj('ellipse', 'Sombra', { y: 1.5, rx: 76, ry: 7.5, fill: alpha('#35502f', .55), fill2: alpha('#35502f', 0), strokeWidth: 0 }, { paint: { k: 'radial' } }, root.id);
  objects.splice(1, 0, shadow); wave(shadow, 'scaleX', WALK_FRAMES / 2, 1.06, .8, 1.06);
  s.objects.push(...objects); s.ik.push(...b.ik);
  // Avanço constante, igual ao comprimento da passada. O plano abre com o personagem no centro; quando ele sai pela
  // direita, recomeça fora do quadro à esquerda e chega ao centro no fim do ciclo. A volta acontece fora da vista.
  const step = WALK_ADVANCE * SCALE / WALK_FRAMES, end = s.dur, turn = end / 2 - 2;
  key(root, 'x', [[0, 640, 'linear'], [turn - 1, 640 + step * (turn - 1), 'hold'], [turn, 640 + step * (turn - end), 'linear'], [end, 640, 'linear']], true);
  applyMotion(s, b.rootId, MOTIONS[0], 0, 'loop');
  s.markers.push({ f: 0, name: 'Calcanhar toca o chão' }, { f: 7, name: 'Corpo sobre a perna de apoio' }, { f: 12, name: 'Troca de apoio' }, { f: turn, name: 'Volta pela esquerda' });
  const head = s.objects.find(o => o.role === 'head');
  if (head) s.tracks[head.id] = { ...s.tracks[head.id], rotation: { cycle: 'loop', k: [0, 4, 11, 16, 24].map((f, i) => ({ f, v: [-2, -1, -4, -5, -2][i], i: 'easeInOut' as const })) } };
}
