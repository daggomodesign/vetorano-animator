// Personagens 2D com rig: gerador de personagens, bibliotecas de movimento, poses faciais.
import type { IKC, Key, LibItem, Obj, ObjType, Shot, Track, TrackMap } from '../core/types';
import { hex2rgb, rgb2hex } from '../engine/color';
import { newObj, newShot, descendants } from '../engine/scene';
import { upgradeRig } from '../core/upgrade';
import { mkPath } from '../engine/geom';
import { uid } from '../core/util';
import { WALK_ADVANCE, WALK_FRAMES, walkTracks } from './walk';

export type Cut = 'estafeta' | 'corredor' | 'estudante' | 'executivo' | 'ciclista' | 'fotografa' | 'skatista';
export interface CharStyle { name: string; skin: string; hair: string; top: string; bottom: string; shoes: string; accent: string; hairStyle: 'short' | 'long' | 'bun' | 'spiky' | 'cap'; cut?: Cut; scale?: number }
export const shade = (c: string, f: number) => { const [r, g, b] = hex2rgb(c); return rgb2hex(r * f, g * f, b * f); };
const INK = '#211b1e', PAPER = '#f4e8cf';

/* Elenco em linogravura: perfil talhado, um só olho amendoado, sombras em dentes de goiva e poucas tintas por figura.
   Cada pessoa tem de ser reconhecida só pela silhueta. */
export const CHAR_STYLES: CharStyle[] = [
  { name: 'Zenóbia', cut: 'estafeta', skin: '#d0935f', hair: INK, top: '#cf412a', bottom: '#2a3f52', shoes: INK, accent: '#e8ae3a', hairStyle: 'long' },
  { name: 'Leocádio', cut: 'corredor', skin: '#7c4a30', hair: INK, top: '#1d7d76', bottom: INK, shoes: '#e5642b', accent: '#f0c14b', hairStyle: 'spiky' },
  { name: 'Amarílis', cut: 'estudante', skin: '#edcaa0', hair: '#1d2b45', top: '#dfa12e', bottom: '#1d2b45', shoes: '#8d2f25', accent: '#c93f2c', hairStyle: 'bun' },
  { name: 'Anselmo', cut: 'executivo', skin: '#c08552', hair: INK, top: '#34404a', bottom: '#28313a', shoes: INK, accent: '#cf412a', hairStyle: 'short' },
  { name: 'Quitéria', cut: 'ciclista', skin: '#8b5231', hair: INK, top: '#f4e8cf', bottom: '#233a5c', shoes: '#cf412a', accent: '#cf412a', hairStyle: 'cap' },
  { name: 'Filomena', cut: 'fotografa', skin: '#a05f3b', hair: INK, top: '#47734f', bottom: '#d9a137', shoes: '#5a2f22', accent: '#f4e8cf', hairStyle: 'bun' },
  { name: 'Ludovico', cut: 'skatista', skin: '#dba574', hair: '#7b3a20', top: '#2f688a', bottom: '#2b2a2c', shoes: '#e27a34', accent: '#e27a34', hairStyle: 'cap' },
];

export interface Built { objects: Obj[]; tracks: TrackMap; ik: IKC[]; rootId: string }
type Pt = [number, number];
/** Sombra talhada: base recta de a a b com dentes finos que entram na forma, como o corte de uma goiva. */
const gouge = (a: Pt, b: Pt, depth: number, n: number): Pt[] => {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l, out: Pt[] = [a];
  for (let i = 0; i < n; i++) {
    const m = (i + .62) / n, e = (i + 1) / n, d = depth * (.55 + .45 * Math.sin(Math.PI * (i + .8) / (n + .6)));
    out.push([a[0] + dx * m + nx * d, a[1] + dy * m + ny * d], [a[0] + dx * e + nx * depth * .16, a[1] + dy * e + ny * depth * .16]);
  }
  out.push(b); return out;
};
/** Nomes usados até à RC17: um personagem guardado sem `cut` continua a encontrar o seu desenho. */
const CUTS: [string, Cut][] = [['Naura', 'estafeta'], ['Joel', 'corredor'], ['Yuki', 'estudante'], ['Kenji', 'executivo'], ['Hana', 'ciclista'], ['Lia', 'fotografa'], ['Davi', 'skatista']];
/** Personagem com juntas: cada parte está unida à anterior e gira nela. A arte, as medidas e os papéis (`role`) são os mesmos
 *  do esqueleto antigo, por isso ciclos, poses e expressões continuam a servir. */
export function buildCharacter(st: CharStyle): Built {
  const b = buildSkeleton(st), sh = newShot(st.name, 1); sh.objects = b.objects; sh.ik = b.ik; upgradeRig(sh, 24);
  return { objects: sh.objects, tracks: {}, ik: sh.ik, rootId: b.rootId };
}
/** O mesmo personagem com o rig antigo: ossos, controladores e IK. Fica para testar e migrar projetos de versões anteriores. */
export function buildSkeleton(st: CharStyle): Built {
  const cut: Cut = st.cut ?? CUTS.find(([n]) => st.name.startsWith(n))?.[1] ?? 'estafeta';
  const objs: Obj[] = [];
  const add = (type: ObjType, name: string, p: any, d: any, parent: Obj | null, role?: string) => {
    const o = newObj(type, name, { strokeWidth: 0, ...p }, d, parent?.id ?? null);
    if (role) o.role = role;
    objs.push(o); return o;
  };
  const shape = (name: string, pts: Pt[], fill: string, parent: Obj) => add('path', name, { fill }, { path: mkPath(pts, true) }, parent);
  const line = (name: string, pts: Pt[], stroke: string, w: number, parent: Obj) => add('path', name, { fill: 'none', stroke, strokeWidth: w }, { path: mkPath(pts), paint: { k: 'none' }, stroke: { cap: 'butt', join: 'miter', dash: '', o: 1, w2: 0, c2: '#ffffff', vs: 1, ve: 1 } }, parent);
  const dark = (c: string, k = .68) => { const [r, g, b] = hex2rgb(c); return rgb2hex(Math.min(255, r * k * 1.05), Math.min(255, g * k), Math.min(255, b * k * .93)); };

  const root = add('group', st.name, { scaleX: st.scale ?? 1, scaleY: st.scale ?? 1 }, { character: true, style: st }, null, 'root');
  const hips = add('bone', 'Ancas', { y: -135 }, { len: 16 }, root, 'hips');

  // larguras por figura: [coxa em cima, joelho, tornozelo]
  const leg: Record<Cut, [number, number, number]> = { estafeta: [25, 19, 13], corredor: [23, 16, 11], estudante: [19, 14, 10], executivo: [27, 24, 23], ciclista: [25, 17, 11], fotografa: [28, 29, 31], skatista: [32, 30, 29] };
  const bare = cut === 'corredor' || cut === 'ciclista', socks = cut === 'estudante';
  const limb = (side: 'L' | 'R') => {
    const far = side === 'R', tone = (c: string) => (far ? dark(c, .72) : c), [a, k, e] = leg[cut].map(v => v / 2), sx = side === 'L' ? 5 : -5;
    const th = add('bone', `Coxa ${side}`, { x: sx, y: 0 }, { len: 66 }, hips, 'thigh' + side);
    if (cut === 'corredor') {
      shape(`Coxa ${side} (forma)`, [[-a, -8], [a, -8], [k + 1, 62], [k - 2, 73], [-k + 2, 74], [-k - 1, 62]], tone(st.skin), th);
      shape('Calção', [[-a - 2, -10], [a + 2, -10], [a + 5, 31], [-a - 4, 36]], tone(st.bottom), th);
      if (!far) line('Risca do calção', [[1, -8], [3, 33]], st.accent, 3, th);
    } else shape(`Coxa ${side} (forma)`, [[-a, -8], [a, -8], [k + 1, 60], [k - 2, 73], [-k + 2, 74], [-k - 1, 60]], tone(st.bottom), th);
    if (!far && cut !== 'corredor') shape('Talhe da coxa', gouge([-k - 1, 62], [-a, 0], a * 1.25, 6), dark(st.bottom, st.bottom === INK ? 2.2 : .62), th);
    const sh = add('bone', `Canela ${side}`, { x: 0, y: 66 }, { len: 62 }, th, 'shin' + side);
    const low = bare ? st.skin : socks ? PAPER : st.bottom;
    shape(`Canela ${side} (forma)`, bare || socks ? [[-k + 1, -8], [k - 1, -9], [k + 1, 6], [e, 60], [-e, 61], [-k - 4, 22], [-k - 2, 6]] : [[-k + 1, -8], [k - 1, -9], [k + 1, 4], [e, 58], [-e, 60], [-k - 1, 4]], tone(low), sh);
    if (cut === 'ciclista') shape('Bainha', [[-k, -8], [k, -9], [k + 2, 12], [-k - 3, 14]], tone(st.bottom), sh);
    if (bare) shape('Meia', [[-e - 2, 40], [e + 1.5, 39], [e + 1, 60], [-e - 1, 61]], tone(PAPER), sh);
    if (socks) shape('Dobra da meia', [[-k - 4, 12], [k + 2, 10], [k + 1, 18], [-k - 4, 21]], tone(st.accent), sh);
    if (!far && !bare && !socks) shape('Talhe da canela', gouge([-e, 58], [-k - 1, 6], e * 1.35, 6), dark(st.bottom, st.bottom === INK ? 2.2 : .62), sh);
    if (cut === 'executivo' && !far) line('Vinco', [[k * .35, 0], [e * .4, 57]], dark(st.bottom, 1.5), 1.8, sh);
    const ft = add('bone', `Pé ${side}`, { x: 0, y: 62 }, { len: 24 }, sh, 'foot' + side);
    const boot = cut === 'fotografa' || cut === 'estafeta';
    shape(`Sapato ${side}`, boot ? [[-10, -15], [8, -16], [11, -6], [28, 0], [30.5, 5.5], [28.5, 7.5], [-8.5, 7.5], [-10.5, 5.5]] : cut === 'executivo' ? [[-10, -4], [8, -7], [18, -3], [30.5, 3], [30.5, 5.5], [28.5, 7.5], [-8.5, 7.5], [-10.5, 5.5]] : [[-11, -6], [8, -9], [16, -4], [28, -1], [30.5, 5.5], [28.5, 7.5], [-8.5, 7.5], [-10.5, 5.5]], tone(st.shoes), ft);
    if (cut !== 'executivo') shape('Sola', [[-10.5, 3.6], [30, 3.6], [30.5, 5.5], [28.5, 7.5], [-8.5, 7.5], [-10.5, 5.5]], tone(cut === 'estudante' ? INK : PAPER), ft);
    if (!far && (cut === 'corredor' || cut === 'ciclista')) shape('Faixa', [[2, -7.5], [7, -7.5], [15, 3.6], [9, 3.6]], PAPER, ft);
  };
  limb('R'); limb('L');
  if (cut !== 'estudante') shape('Pélvis', [[-leg[cut][0] / 2 - 6, -12], [leg[cut][0] / 2 + 6, -12], [leg[cut][0] / 2 + 5, 8], [3, 14], [-leg[cut][0] / 2 - 5, 9]], st.bottom, hips);

  const torso = add('bone', 'Tronco', { rotation: 3 }, { len: 80 }, hips, 'torso');
  const sleeve = cut === 'corredor' ? st.skin : st.top, wide = cut === 'skatista' ? 11 : cut === 'executivo' ? 10 : cut === 'estudante' ? 11 : 8;
  const arm = (side: 'L' | 'R') => {
    const far = side === 'R', tone = (c: string) => (far ? dark(c, .72) : c);
    const ua = add('bone', `Braço ${side}`, { x: 2, y: -68, rotation: side === 'L' ? 8 : -4 }, { len: 48 }, torso, 'arm' + side);
    shape(`Braço ${side} (forma)`, [[-wide + 2, -10], [wide - 3, -11], [wide, -2], [wide - 1, 46], [wide - 4, 54], [-wide + 3, 55], [-wide, 44], [-wide - 1, -2]], tone(sleeve), ua);
    if (!far) shape('Talhe da manga', gouge([-wide, 46], [-wide - 1, 0], wide * 1.15, 6), dark(sleeve, .66), ua);
    const fa = add('bone', `Antebraço ${side}`, { x: 0, y: 48, rotation: -14 }, { len: 46 }, ua, 'fore' + side);
    const long = !['corredor', 'ciclista', 'fotografa'].includes(cut), cuff = cut === 'skatista' ? 10 : cut === 'estudante' ? 11 : 6.5;
    shape(`Antebraço ${side} (forma)`, long ? [[-wide + 2, -6], [wide - 2, -7], [wide - 1, 4], [cuff, 40], [-cuff, 42], [-wide + 1, 4]] : [[-6, -6], [6, -7], [7, 6], [4.5, 46], [-4.5, 47], [-7, 8]], tone(long ? st.top : st.skin), fa);
    if (cut === 'fotografa') shape('Manga arregaçada', [[-9, -7], [9, -9], [9, 4], [-9, 6]], tone(PAPER), fa);
    if (long && cut !== 'skatista') shape('Punho', [[-cuff - .5, 34], [cuff + .5, 32], [cuff, 40], [-cuff, 42]], tone(cut === 'executivo' ? PAPER : st.accent), fa);
    const hd = add('bone', `Mão ${side}`, { x: 0, y: 46 }, { len: 14 }, fa, 'hand' + side);
    shape(`Mão ${side} (forma)`, [[-5, -7], [5, -8], [8, 0], [13, 6], [10, 10], [6, 7], [5, 18], [-3, 20], [-8, 12], [-8, 0]], tone(cut === 'ciclista' ? st.accent : st.skin), hd);
    if (!far) { line('Dedos', [[-3, 19], [-2.5, 10]], INK, 1.3, hd); line('Dedos', [[1.5, 18.5], [1.5, 10]], INK, 1.3, hd); }
  };
  arm('R');

  // ---------- atrás do tronco ----------
  if (cut === 'estafeta') {
    shape('Bolsa de entregas', [[-52, -74], [-19, -78], [-16, -22], [-55, -16]], st.accent, torso);
    shape('Talhe da bolsa', gouge([-55, -16], [-52, -74], 15, 7), dark(st.accent, .7), torso);
    shape('Aba', [[-54, -76], [-18, -81], [-17, -58], [-36, -50], [-54, -54]], INK, torso);
    shape('Fecho', [[-39, -57], [-31, -58], [-31, -48], [-39, -47]], PAPER, torso);
  }
  if (cut === 'skatista') shape('Capuz', [[-32, -72], [-12, -92], [12, -84], [8, -66], [-26, -58]], dark(st.top, .74), torso);

  // ---------- tronco ----------
  const T: Record<Cut, Pt[]> = {
    estafeta: [[-17, -82], [12, -83], [23, -66], [25, -8], [30, 9], [-27, 11], [-22, -14], [-24, -66]],
    corredor: [[-13, -82], [10, -83], [19, -62], [19, -20], [20, 2], [-19, 3], [-17, -24], [-20, -64]],
    estudante: [[-14, -83], [11, -84], [20, -68], [24, -10], [-25, -8], [-21, -66]],
    executivo: [[-23, -83], [18, -86], [31, -70], [25, -18], [30, 26], [-28, 29], [-24, -16], [-31, -68]],
    ciclista: [[-16, -82], [11, -83], [21, -62], [18, -20], [21, 3], [-21, 4], [-17, -22], [-22, -64]],
    fotografa: [[-17, -82], [12, -83], [23, -66], [22, -10], [26, 14], [-26, 16], [-22, -12], [-23, -66]],
    skatista: [[-22, -80], [17, -82], [30, -64], [32, 12], [27, 18], [-29, 20], [-33, 14], [-30, -62]],
  };
  shape('Tronco (forma)', T[cut], st.top, torso);
  if (cut === 'ciclista') for (const y of [-64, -38, -12]) shape('Lista', [[-21 + Math.abs(y + 38) * .02, y], [20, y - 3], [19, y + 8], [-19, y + 11]], st.accent, torso);
  const back = T[cut][T[cut].length - 1], hem = T[cut][T[cut].length - 3], mid = T[cut][T[cut].length - 2];
  shape('Talhe das costas', gouge([mid[0], mid[1]], [back[0], back[1]], 17, 7), dark(st.top, .66), torso);
  if (hem[1] > 8) shape('Talhe da barra', gouge([hem[0], hem[1]], [mid[0], mid[1]], 10, 4), dark(st.top, .66), torso);
  if (cut === 'estudante') { // casaco comprido: a saia fica nas ancas e cobre o topo das pernas
    const coat = shape('Saia do casaco', [[-24, -14], [25, -15], [31, 42], [14, 46], [-4, 43], [-33, 48]], st.top, hips);
    objs.splice(objs.indexOf(coat), 1); objs.splice(objs.indexOf(torso), 0, coat);
    const f = shape('Talhe do casaco', gouge([-33, 48], [-24, -10], 19, 7), dark(st.top, .66), hips); objs.splice(objs.indexOf(f), 1); objs.splice(objs.indexOf(torso), 0, f);
    line('Abertura do casaco', [[8, -80], [15, -8]], INK, 2, torso);
    for (const y of [-54, -34, -14]) shape('Botão', [[14.5, y - 3], [19, y - 3.5], [19.5, y + 1.5], [15, y + 2]], INK, torso);
  } else if (cut === 'executivo') {
    shape('Camisa', [[4, -84], [19, -85], [21, -40]], PAPER, torso);
    shape('Gravata', [[11, -84], [18, -84], [17, -76], [23, -34], [17, -27], [13, -36], [13, -76]], st.accent, torso);
    shape('Lapela', [[0, -86], [8, -84], [20, -36], [9, -48], [11, -54], [2, -58]], dark(st.top, .62), torso);
    shape('Lenço de bolso', [[-9, -55], [0, -57], [-1, -48], [-9, -47]], PAPER, torso);
  } else if (cut === 'corredor') {
    shape('Dorsal', [[-8, -58], [15, -60], [16, -32], [-7, -30]], PAPER, torso);
    line('Número', [[-1, -53], [5, -54], [1, -36]], INK, 3.5, torso); line('Número', [[9, -54], [9.5, -36]], INK, 3.5, torso);
  } else if (cut === 'fotografa') {
    shape('Camisa', [[6, -83], [13, -83], [24, -64], [24, 14], [17, 14]], PAPER, torso);
    shape('Bolso', [[-14, -14], [6, -16], [7, 3], [-14, 5]], dark(st.top, .7), torso);
    shape('Aba do bolso', [[-16, -16], [8, -18], [7, -10], [-15, -8]], INK, torso);
  } else if (cut === 'skatista') {
    shape('Bolso canguru', [[-10, -20], [18, -22], [25, 6], [-16, 8]], dark(st.top, .7), torso);
    shape('Raio', [[8, -66], [18, -67], [12, -52], [20, -53], [5, -30], [9, -46], [1, -45]], st.accent, torso);
  } else if (cut === 'estafeta') {
    line('Alça', [[-20, -72], [22, -22]], INK, 6, torso);
    shape('Fivela', [[-4, -58], [5, -50], [0, -44], [-9, -52]], st.accent, torso);
  }
  if (cut === 'estafeta' || cut === 'fotografa') shape('Cinto', [[-24, -4], [26, -6], [27, 2], [-25, 4]], INK, torso);

  // ---------- cabeça ----------
  const head = add('bone', 'Cabeça', { y: -84 }, { len: 70 }, torso, 'head');
  shape('Pescoço', [[-10, -16], [9, -14], [9, 8], [-11, 9]], dark(st.skin, .74), head);
  if (cut === 'estafeta') { // trança em losangos
    shape('Trança', [[-20, -40], [-34, -34], [-38, -20], [-32, -8], [-40, 4], [-34, 18], [-41, 32], [-34, 50], [-26, 32], [-22, 16], [-27, 4], [-20, -8], [-22, -22]], st.hair, head);
    for (const y of [-14, 12]) line('Fio da trança', [[-38, y + 4], [-24, y - 4]], PAPER, 1.6, head);
    shape('Atilho', [[-41, 30], [-27, 29], [-28, 36], [-40, 38]], st.accent, head);
    shape('Gola', [[-21, -4], [17, -7], [21, 9], [-23, 12]], st.accent, head);
  }
  if (cut === 'fotografa') { // copa redonda com contorno talhado
    const pts: Pt[] = []; for (let i = 0; i < 34; i++) { const a = i / 34 * Math.PI * 2, r = i % 2 ? 46 : 40.5; pts.push([-9 + Math.cos(a) * r, -46 + Math.sin(a) * r * .96]); }
    shape('Cabelo (trás)', pts, st.hair, head);
    for (const [x, y, r] of [[-36, -50, 0], [-26, -70, 30], [-6, -78, 70], [-34, -30, -30]] as const) { const a = r * Math.PI / 180, c = Math.cos(a), q = Math.sin(a); shape('Luz do cabelo', [[x, y], [x + 11 * c, y + 11 * q + 1.8], [x + 1, y + 2.6]], st.top, head); }
  }
  if (cut === 'estudante') shape('Cabelo (trás)', [[-34, -30], [-31, -62], [-12, -80], [12, -79], [18, -60], [0, -20], [-3, 4], [-37, 9]], st.hair, head);

  // perfil: testa, cana do nariz, lábios e queixo saem de cortes retos
  const nose = cut === 'executivo' ? 39 : cut === 'estudante' ? 33 : cut === 'corredor' ? 37 : 38, jaw = cut === 'executivo' || cut === 'skatista' ? 3 : 0;
  shape('Cabeça (forma)', [[-23, -14], [-28, -44], [-16, -70], [12, -74], [23, -60], [24, -48], [nose - 3, -31], [nose, -26], [26, -22], [31, -16], [27, -12.5], [30, -7], [26 + jaw, 3 + jaw], [12, 6 + jaw], [-8, -1]], st.skin, head);
  shape('Talhe do rosto', gouge([-23, -14], [10, 5 + jaw], -14, 7), dark(st.skin, .7), head);
  line('Asa do nariz', [[nose - 10, -26], [nose - 5, -23.8]], INK, 1.8, head);
  shape('Orelha', [[-14, -44], [-3, -46], [0, -36], [-6, -25], [-13, -30]], dark(st.skin, .84), head);
  shape('Corte da orelha', [[-10, -41], [-4, -42], [-8, -33]], dark(st.skin, .5), head);
  add('face', 'Rosto', { x: 10, y: -34, fs: 1 }, { ink: INK, faceStyle: 'gravura' }, head, 'face');
  if (cut === 'corredor') {
    const top: Pt[] = [[-25, -30], [-31, -44], [-27, -54]]; // corte alto e irregular, talhado em toda a volta
    for (let i = 0; i <= 18; i++) { const u = i / 18, x = -33 + 58 * u, y = -86 - 6 * Math.sin(u * Math.PI); top.push([x + (i % 2 ? 0 : i < 9 ? -3 : 3), y + (i % 2 ? 6 : 0)]); if (i === 0) top.splice(3, 0, [-36, -62], [-30, -67], [-37, -74], [-31, -79]); }
    shape('Cabelo', [...top, [23, -79], [27, -73], [22, -68], [23, -59], [4, -61], [-9, -56], [-13, -44], [-17, -30]], st.hair, head);
    for (const [x, y] of [[-22, -76], [-8, -82], [6, -83], [-14, -70], [2, -74], [14, -75]] as Pt[]) shape('Luz do cabelo', [[x, y], [x + 6, y - 3], [x + 2, y + 2.5]], dark(st.hair, 2.4), head);
    shape('Fita', [[-28, -55], [23, -64], [24, -58], [-28, -48]], st.accent, head);
  } else if (cut === 'estafeta') {
    shape('Franja', [[-24, -20], [-32, -48], [-20, -76], [10, -82], [27, -66], [22, -58], [6, -62], [-8, -52], [-15, -40]], st.hair, head);
    shape('Luz do cabelo', gouge([-4, -79], [-23, -70], -13, 4), st.top, head);
    shape('Brinco', [[-9, -25], [-4, -17], [-9, -9], [-14, -17]], st.accent, head);
  } else if (cut === 'estudante') {
    shape('Franja', [[-33, -8], [-34, -52], [-18, -79], [10, -82], [26, -68], [25, -47], [4, -49], [-1, -20], [-6, 7], [-20, 10]], st.hair, head);
    shape('Luz do cabelo', gouge([6, -80], [-19, -76], -15, 5), '#5b78a3', head);
    shape('Cachecol', [[-22, -2], [18, -6], [24, 4], [18, 14], [-22, 16], [-28, 6]], st.accent, head);
    shape('Ponta do cachecol', [[-20, 8], [-8, 10], [-20, 52], [-26, 45], [-32, 49]], st.accent, head);
    shape('Talhe do cachecol', gouge([-28, 6], [-6, 16], -8, 5), dark(st.accent, .62), head);
  } else if (cut === 'executivo') {
    shape('Cabelo', [[-24, -20], [-31, -46], [-27, -62], [14, -66], [10, -56], [-10, -53], [-13, -38]], st.hair, head);
    shape('Copa do chapéu', [[-27, -60], [-22, -92], [-4, -87], [15, -95], [23, -66]], st.top, head);
    shape('Talhe do chapéu', gouge([-26, -62], [-22, -92], 16, 5), dark(st.top, .55), head);
    shape('Fita do chapéu', [[-28, -61], [23, -68], [22, -76], [-25, -70]], st.accent, head);
    shape('Aba do chapéu', [[-48, -54], [-27, -63], [24, -70], [46, -63], [24, -61], [-22, -54]], INK, head);
    shape('Bigode', [[18, -22], [30, -21], [33, -16], [17, -14]], st.hair, head);
  } else if (cut === 'ciclista') {
    shape('Cabelo', [[-24, -12], [-32, -46], [-22, -62], [8, -60], [-6, -50], [-12, -38], [-17, 4], [-27, 6]], st.hair, head);
    shape('Boné', [[-40, -50], [-34, -76], [-10, -92], [14, -88], [31, -62], [22, -58], [-14, -54]], st.accent, head);
    for (const [x, y] of [[-24, -68], [-7, -75], [10, -74]]) shape('Abertura', [[x - 9, y + 9], [x + 4, y - 7], [x + 8, y - 5], [x - 3, y + 10]], INK, head);
    line('Correia', [[-7, -54], [-2, -24], [12, 5]], INK, 2.4, head);
  } else if (cut === 'fotografa') {
    shape('Franja', [[-22, -26], [-30, -52], [-16, -76], [10, -80], [27, -64], [23, -56], [14, -61], [8, -55], [0, -60], [-6, -52], [-13, -46]], st.hair, head);
    shape('Brinco', [[-13, -26], [-3, -26], [-1, -16], [-8, -10], [-15, -16]], st.bottom, head);
  } else {
    shape('Cabelo', [[-24, -14], [-31, -46], [-20, -56], [8, -56], [-8, -48], [-12, -34], [-15, -12]], st.hair, head);
    shape('Barba', [[-9, -20], [2, -10], [18, -10], [30, -9], [30, 5], [14, 13], [-6, 4]], st.hair, head);
    shape('Boné', [[-33, -52], [-32, -78], [-14, -94], [8, -93], [24, -76], [25, -60]], st.accent, head);
    shape('Talhe do gorro', gouge([-33, -56], [-31, -80], 15, 5), dark(st.accent, .66), head);
    shape('Dobra do gorro', [[-36, -46], [-36, -62], [27, -69], [28, -55]], INK, head);
  }
  if (cut === 'fotografa') {
    line('Alça da câmara', [[-8, -82], [10, -58], [16, -84]], INK, 2.6, torso);
    shape('Câmara', [[-8, -58], [2, -59], [5, -64], [18, -65], [21, -60], [33, -60], [33, -34], [-7, -32]], INK, torso);
    shape('Lente', [[18, -56], [30, -57], [38, -50], [38, -43], [30, -37], [18, -38], [13, -47]], PAPER, torso);
    shape('Vidro', [[23, -51], [32, -51], [33, -43], [24, -42], [20, -47]], st.top, torso);
  }
  arm('L');
  // controladores IK (alvos)
  const ctrl = (name: string, x: number, y: number, role: string) => { const o = newObj('ctrl', name, { x, y }, {}, root.id); o.role = role; objs.push(o); return o; };
  const cfl = ctrl('Ctrl pé L', 5, -7, 'ctrlFootL'), cfr = ctrl('Ctrl pé R', -5, -7, 'ctrlFootR');
  const chl = ctrl('Ctrl mão L', 6, -111, 'ctrlHandL'), chr = ctrl('Ctrl mão R', -2, -111, 'ctrlHandR');
  const by = (r: string) => objs.find((o) => o.role === r)!;
  const ik: IKC[] = [
    { id: uid('ik'), name: 'IK perna L', on: false, upper: by('thighL').id, lower: by('shinL').id, target: cfl.id, bend: -1 },
    { id: uid('ik'), name: 'IK perna R', on: false, upper: by('thighR').id, lower: by('shinR').id, target: cfr.id, bend: -1 },
    { id: uid('ik'), name: 'IK braço L', on: false, upper: by('armL').id, lower: by('foreL').id, target: chl.id, bend: 1 },
    { id: uid('ik'), name: 'IK braço R', on: false, upper: by('armR').id, lower: by('foreR').id, target: chr.id, bend: 1 },
  ];
  return { objects: objs, tracks: {}, ik, rootId: root.id };
}

// ---------- movimento ----------
type KF = [number, number, string?];
export interface MotionPreset { id: string; name: string; dur: number; loop: boolean; tracks: Record<string, Record<string, Track>>; license: string; builtin?: boolean;
  /** deslocamento do personagem por ciclo, na escala 1 */ advance?: number }
const mk = (rules: Record<string, Record<string, KF[]>>, rel: string[] = []): MotionPreset['tracks'] => {
  const out: MotionPreset['tracks'] = {};
  for (const role in rules) {
    out[role] = {};
    for (const prop in rules[role]) {
      const k: Key[] = rules[role][prop].map(([f, v, i]) => ({ f, v, i: (i as any) ?? 'easeInOut' }));
      out[role][prop] = { k, ...(rel.includes(role + '.' + prop) ? { rel: true } : {}) };
    }
  }
  return out;
};

const walkArm: KF[] = [[0, 30], [12, -30], [24, 30]];
const walkFore: KF[] = [[0, -20], [12, -40], [24, -20]];
const runThigh: KF[] = [[0, -58], [8, 58], [16, -58]];
const runShin: KF[] = [[0, 20], [4, 8], [8, 14], [12, 105], [16, 20]];
const runArm: KF[] = [[0, 62], [8, -62], [16, 62]];
const runFore: KF[] = [[0, -85], [8, -100], [16, -85]];

export const MOTIONS: MotionPreset[] = [
  {
    id: 'walk', name: 'Caminhada', dur: WALK_FRAMES, loop: true, license: 'Original — CC0', builtin: true, advance: WALK_ADVANCE,
    tracks: {
      ...walkTracks(),
      ...mk({
        torso: { rotation: [[0, 4], [12, 6], [24, 4]] }, head: { rotation: [[0, -2], [12, -4], [24, -2]] },
        armL: { rotation: walkArm }, armR: { rotation: [[0, -30], [12, 30], [24, -30]] },
        foreL: { rotation: walkFore }, foreR: { rotation: [[0, -40], [12, -20], [24, -40]] },
      }),
    },
  },
  {
    id: 'run', name: 'Corrida', dur: 16, loop: true, license: 'Original — CC0', builtin: true,
    tracks: mk({
      hips: { y: [[0, -140], [4, -126], [8, -140], [12, -126], [16, -140]] }, torso: { rotation: [[0, 14], [8, 16], [16, 14]] }, head: { rotation: [[0, -8], [8, -10], [16, -8]] },
      thighL: { rotation: runThigh }, thighR: { rotation: [[0, 58], [8, -58], [16, 58]] },
      shinL: { rotation: runShin }, shinR: { rotation: [[0, 14], [4, 105], [8, 20], [12, 8], [16, 14]] },
      footL: { rotation: [[0, 10], [8, -20], [16, 10]] }, footR: { rotation: [[0, -20], [8, 10], [16, -20]] },
      armL: { rotation: runArm }, armR: { rotation: [[0, -62], [8, 62], [16, -62]] },
      foreL: { rotation: runFore }, foreR: { rotation: [[0, -100], [8, -85], [16, -100]] },
    }),
  },
  {
    id: 'idle', name: 'Respiração (repouso)', dur: 48, loop: true, license: 'Original — CC0', builtin: true,
    tracks: mk({ torso: { scaleY: [[0, 1], [24, 1.03], [48, 1]] }, head: { rotation: [[0, -1.5], [24, 1.5], [48, -1.5]] }, hips: { y: [[0, -135], [24, -133.5], [48, -135]] }, armL: { rotation: [[0, 8], [24, 12], [48, 8]] }, armR: { rotation: [[0, -4], [24, -8], [48, -4]] } }),
  },
  {
    id: 'jump', name: 'Salto', dur: 32, loop: false, license: 'Original — CC0', builtin: true,
    tracks: mk({
      root: { y: [[0, 0], [6, 0, 'easeOut'], [15, -120, 'linear'], [20, -120, 'easeIn'], [28, 0], [32, 0]] },
      hips: { y: [[0, -135], [6, -116, 'easeOut'], [9, -138], [26, -138, 'easeIn'], [29, -118], [32, -135]] },
      torso: { rotation: [[0, 3], [6, 18], [10, 2], [26, 2], [29, 14], [32, 3]] },
      thighL: { rotation: [[0, 0], [6, -50], [12, -75], [22, -60], [29, -45], [32, 0]] }, thighR: { rotation: [[0, 0], [6, -40], [12, 10], [22, 25], [29, -35], [32, 0]] },
      shinL: { rotation: [[0, 4], [6, 70], [12, 95], [22, 70], [29, 60], [32, 4]] }, shinR: { rotation: [[0, 4], [6, 65], [12, 30], [22, 60], [29, 55], [32, 4]] },
      armL: { rotation: [[0, 8], [6, 50], [12, -140], [22, -120], [29, 30], [32, 8]] }, armR: { rotation: [[0, -4], [6, 40], [12, -130], [22, -100], [29, 20], [32, -4]] },
    }, ['root.y']),
  },
  {
    id: 'wave', name: 'Acenar', dur: 24, loop: true, license: 'Original — CC0', builtin: true,
    tracks: mk({ armL: { rotation: [[0, -150], [24, -150]] }, foreL: { rotation: [[0, -35], [6, -75], [12, -35], [18, -75], [24, -35]] }, head: { rotation: [[0, 3], [12, -3], [24, 3]] } }),
  },
  {id:'nod',name:'Concordar e piscar',dur:36,loop:false,license:'Original — CC0',builtin:true,tracks:mk({head:{rotation:[[0,0],[5,-5],[11,17],[18,-3],[24,9],[36,0]]},face:{eyeOpen:[[0,1],[7,1],[10,0],[13,1],[36,1]]}},['head.rotation'])},
  {id:'float',name:'Flutuar',dur:60,loop:true,license:'Original — CC0',builtin:true,tracks:mk({root:{y:[[0,0],[30,-32],[60,0]]},head:{rotation:[[0,0],[17,-5],[43,4],[60,0]]},armL:{rotation:[[0,24],[35,44],[60,24]]},armR:{rotation:[[0,-21],[34,-40],[60,-21]]}},['root.y','head.rotation'])},
];

export function applyMotion(shot: Shot, rootId: string, mp: MotionPreset, start: number, repeat: 'loop' | number) {
  const kids = descendants(shot, rootId); const root = shot.objects.find((o) => o.id === rootId)!;
  const all = [root, ...kids];
  const n = repeat === 'loop' ? 1 : Math.max(1, repeat);
  for (const role in mp.tracks) {
    const o = all.find((x) => x.role === role); if (!o) continue;
    for (const prop in mp.tracks[role]) {
      const src = mp.tracks[role][prop], base = typeof o.p[prop] === 'number' ? o.p[prop] : 0;
      const tr: Track = { k: [], cycle: repeat === 'loop' && mp.loop ? 'loop' : 'none' };
      for (let c = 0; c < n; c++) for (const k of src.k) {
        const f = start + c * mp.dur + k.f;
        if (c > 0 && k.f === 0 && tr.k.some((x) => x.f === f)) continue;
        tr.k.push({ ...k, f, v: src.rel ? base + k.v : k.v });
      }
      const t = (shot.tracks[o.id] ??= {});
      const ex = t[prop];
      if (ex && ex.k.length) { // substitui o intervalo ocupado pela nova animação, preservando o resto
        const lo = start, hi = start + n * mp.dur;
        tr.k = [...ex.k.filter((x) => x.f < lo || x.f > hi), ...tr.k].sort((a, b) => a.f - b.f);
        if (ex.cycle === 'loop' && repeat !== 'loop') tr.cycle = 'none';
      }
      t[prop] = tr;
    }
  }
  // Quem caminha leva o corpo junto, na direção em que está virado. Um deslocamento criado pelo autor é mantido.
  if (mp.advance && !shot.tracks[rootId]?.x) {
    const span = repeat === 'loop' ? Math.max(mp.dur, shot.dur - 1 - start) : n * mp.dur, x = root.p.x;
    (shot.tracks[rootId] ??= {}).x = { k: [{ f: start, v: x, i: 'linear' }, { f: start + span, v: x + (mp.advance * root.p.scaleX * span) / mp.dur, i: 'linear' }] };
  }
}
/** captura as trilhas do personagem (por papel) num preset reutilizável */
export function captureMotion(shot: Shot, rootId: string, name: string, f0: number, f1: number): MotionPreset | null {
  const all = [shot.objects.find((o) => o.id === rootId)!, ...descendants(shot, rootId)];
  const tracks: MotionPreset['tracks'] = {};
  for (const o of all) {
    if (!o.role || !shot.tracks[o.id]) continue;
    for (const [prop, tr] of Object.entries(shot.tracks[o.id])) {
      const ks = tr.k.filter((k) => k.f >= f0 && k.f <= f1).map((k) => ({ ...JSON.parse(JSON.stringify(k)), f: k.f - f0 }));
      if (!ks.length) continue;
      // A posição da raiz é guardada como deslocamento, para o preset não teletransportar outro personagem.
      const rel = o.id === rootId && (prop === 'x' || prop === 'y');
      (tracks[o.role] ??= {})[prop] = rel ? { k: ks.map((k) => ({ ...k, v: k.v - o.p[prop] })), cycle: tr.cycle, rel } : { k: ks, cycle: tr.cycle };
    }
  }
  if (!Object.keys(tracks).length) return null;
  return { id: uid('m'), name, dur: f1 - f0, loop: false, tracks, license: 'Criado pelo utilizador' };
}
export const motionToLib = (m: MotionPreset): LibItem => ({ id: m.id, kind: 'motion', name: m.name, objects: [], tracks: {}, ik: [], ext: [0, 0, 1, 1], license: m.license, data: m });

// ---------- expressões faciais ----------
export const FACE_POSES: Record<string, Record<string, number>> = {
  'Neutro': { eyeOpen: 1, brow: 0, smile: 0.3, viseme: 0, lookX: 0, lookY: 0 },
  'Feliz': { eyeOpen: 0.85, brow: -0.25, smile: 1, viseme: 0 },
  'Triste': { eyeOpen: 0.75, brow: -1, smile: -1, viseme: 0, lookY: 0.6 },
  'Zangado': { eyeOpen: 0.8, brow: 1, smile: -0.7, viseme: 0 },
  'Surpreso': { eyeOpen: 1.15, brow: -0.7, smile: 0, viseme: 4 },
  'Piscar': { eyeOpen: 0, brow: 0, smile: 0.3, viseme: 0 },
  'Concentrado': { eyeOpen: 0.7, brow: 0.5, smile: -0.1, viseme: 6, lookX: 1 },
  'Grito': { eyeOpen: 0.9, brow: 0.8, smile: 0, viseme: 1 },
};
export const VISEMES = ['Repouso', 'A', 'E', 'I', 'O', 'U', 'M/B/P'];
export function applyPose(shot: Shot, faceId: string, pose: Record<string, number>, f: number, hold = false) {
  const t = (shot.tracks[faceId] ??= {});
  for (const [prop, v] of Object.entries(pose)) {
    const tr = (t[prop] ??= { k: [] });
    const ex = tr.k.find((k) => k.f === f);
    if (ex) { ex.v = v; } else { tr.k.push({ f, v, i: hold || prop === 'viseme' ? 'hold' : 'easeInOut' }); tr.k.sort((a, b) => a.f - b.f); }
  }
}
