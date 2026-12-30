// Direção de arte da beta.4: elenco redesenhado com princípios UPA (cor chapada, silhueta
// geométrica, linha econômica e registro deslocado entre cor e contorno). Desenhos originais.
// Os nomes das partes e os pivôs das juntas são os mesmos das pranchas do editor, por isso as
// chaves gravadas no ensaio (plano 05) e a guia de estudo continuam valendo.
import type { Obj, PathData, TrackMap } from '../../core/types';
import { newObj } from '../../engine/scene';
import { node, recenterPath } from '../../engine/geom';

export const tinta = '#221c22', papel = '#f8f1e1', pele = '#eebf9b', peleSombra = '#d99f7c', cabelo = '#3b2a33',
  vestido = '#2e8c86', manga = '#1f6b74', tijolo = '#d1432f', tijoloSombra = '#a8321f', mostarda = '#e3ae36', rosa = '#e7a69a';
// Paleta antiga das pranchas -> paleta UPA.
export const troca: Record<string, string> = {
  '#19182e': tinta, '#ffffff': papel, '#fff9e9': '#f1e2c0', '#c6eaf7': '#b9d6d2', '#74c7f9': '#4a98ad', '#63e2d6': '#4fb3a6',
  '#289ba8': manga, '#ff545f': tijolo, '#ffcd45': mostarda, '#ffaba0': rosa, '#c4b5fa': '#9b8fb8', '#454069': '#5a4750',
  '#736b9f': '#5a4750', '#ffdfa2': '#e8c79a', '#f69739': '#b8842a', '#d72a4c': tijoloSombra, '#9bf4e6': '#7cc7bb',
};
type Pt = [number, number, number?, number?];
type Prancha = { objects: Obj[]; tracks: TrackMap };
type Banco = Record<string, Prancha>;
const traço = (vs = 1, ve = 1) => ({ cap: 'round', join: 'round', dash: '', o: 1, w2: 0, c2: '#000000', vs, ve });

class Folha {
  objects: Obj[] = [];
  private put(o: Obj) { this.objects.push(o); return o; }
  group(name: string, x: number, y: number, parent?: Obj) {
    return this.put(newObj('group', name, { x, y, px: x, py: y }, {}, parent?.id ?? null));
  }
  private pd(pts: Pt[], closed: boolean) {
    const pd: PathData = { closed, n: pts.map(([x, y, dx = 0, dy = 0]) => ({ ...node(x, y, dx || dy ? 'y' : 'c'), ix: -dx, iy: -dy, ox: dx, oy: dy })) };
    return recenterPath(pd);
  }
  shape(name: string, pts: Pt[], fill: string, parent?: Obj, stroke = tinta, width = 0) {
    const { path, cx, cy } = this.pd(pts, true);
    return this.put(newObj('path', name, { x: cx, y: cy, fill, stroke, strokeWidth: width }, { path, paint: { k: 'solid' } }, parent?.id ?? null));
  }
  line(name: string, pts: Pt[], width: number, parent?: Obj, color = tinta, vs = 1, ve = 1) {
    const { path, cx, cy } = this.pd(pts, false);
    return this.put(newObj('path', name, { x: cx, y: cy, fill: 'none', stroke: color, strokeWidth: width },
      { path, paint: { k: 'none' }, stroke: traço(vs, ve) }, parent?.id ?? null));
  }
  oval(name: string, x: number, y: number, rx: number, ry: number, fill: string, parent?: Obj, stroke = tinta, width = 0) {
    return this.put(newObj('ellipse', name, { x, y, rx, ry, fill: fill || 'none', stroke, strokeWidth: width }, fill ? {} : { paint: { k: 'none' } }, parent?.id ?? null));
  }
}

// Faixa afilada entre duas juntas: braços e pernas viram formas simples, sem contorno.
function membro(a: [number, number], b: [number, number], wa: number, wb: number): Pt[] {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy), nx = -dy / l, ny = dx / l;
  return [[a[0] + nx * wa, a[1] + ny * wa], [a[0] - nx * wa, a[1] - ny * wa], [b[0] - nx * wb, b[1] - ny * wb], [b[0] + nx * wb, b[1] + ny * wb]];
}

function desenharLia() {
  const d = new Folha(), lia = d.group('Lia', 500, 648);
  // Pernas: a de trás primeiro. Cada uma tem coxa e canela, com o joelho como pivô.
  for (const [lado, x, cor] of [['D', 552, '#4a3a44'], ['E', 449, tinta]] as const) {
    const perna = d.group('Perna ' + lado, x, 532, lia);
    d.shape('Coxa ' + lado, membro([x, 520], [x, 588], 9, 7.5), cor, perna);
    const joelho = d.group('Joelho ' + lado, x, 586, perna);
    d.shape('Canela ' + lado, membro([x, 582], [x, 636], 7.5, 6), cor, joelho);
    d.shape('Sapato ' + lado, [[x - 10, 626], [x + 9, 626], [x + 38, 643, 5, 5], [x - 10, 648]], tijolo, joelho);
  }
  const tronco = d.group('Tronco', 500, 531, lia);
  d.shape('Pesco\u00e7o', [[481, 384], [523, 384], [527, 432], [477, 432]], peleSombra, tronco);
  d.shape('Bermuda', [[436, 506], [570, 504], [596, 550], [416, 553]], manga, tronco);
  // Braço de trás (lado direito da tela): fica sob a roupa.
  const ombroD = d.group('Ombro D', 569, 431, tronco);
  d.shape('Manga D', membro([569, 431], [654, 464], 15, 11), manga, ombroD);
  const cotoveloD = d.group('Cotovelo D', 654, 464, ombroD);
  d.shape('Antebra\u00e7o D', membro([654, 464], [714, 416], 10, 8), pele, cotoveloD);
  const maoD = d.group('M\u00e3o D', 718, 406, cotoveloD);
  d.shape('M\u00e3o aberta', [[707, 411], [711, 372, 4, -18], [738, 345, 10, -2], [749, 366, 0, 14], [728, 415, -8, 6]], pele, maoD);
  d.shape('Polegar D', [[713, 394], [693, 373], [703, 365], [721, 381]], pele, maoD);
  d.line('Palma', [[724, 400], [736, 370]], 3, maoD, peleSombra);
  const roupa = d.group('Roupa', 500, 500, tronco);
  d.shape('Moletom', [[434, 424], [500, 405, 32, -2], [574, 421], [608, 538], [406, 543]], vestido, roupa);
  d.shape('Barra', [[411, 521], [602, 516], [608, 538], [406, 543]], manga, roupa);
  d.shape('Capuz', [[468, 410], [534, 408], [524, 442], [501, 428], [480, 444]], '#f1e2c0', roupa);
  d.shape('Bolso', [[526, 468], [560, 466], [563, 498], [528, 500]], mostarda, roupa);
  d.oval('N\u00f3 E', 500, 456, 5, 5, tinta, roupa);
  d.oval('N\u00f3 D', 501, 484, 5, 5, tinta, roupa);
  // Linha deslocada da mancha de cor, como numa impressão fora de registro.
  d.line('Linha da roupa', [[584, 418], [620, 536]], 4, roupa, tinta, 1, .25);
  // Braço da frente: desenhado sobre a roupa, com a mão em tom de pele para ler contra o vestido.
  const ombroE = d.group('Ombro E', 415, 429, tronco);
  d.shape('Manga E', membro([415, 429], [350, 466], 15, 11), manga, ombroE);
  const cotoveloE = d.group('Cotovelo E', 350, 466, ombroE);
  d.shape('Antebra\u00e7o E', membro([350, 466], [355, 525], 10, 8), pele, cotoveloE);
  const maoE = d.group('M\u00e3o E', 357, 533, cotoveloE);
  d.shape('M\u00e3o fechada', [[346, 523], [364, 521], [372, 556, 0, 10], [358, 579, -8, 0], [344, 556, 0, -10]], pele, maoE);
  d.shape('Polegar', [[364, 535], [381, 548], [375, 559], [362, 550]], pele, maoE);

  const cabeça = d.group('Cabe\u00e7a', 500, 380, lia);
  const coque = d.group('Coque e la\u00e7o', 367, 153, cabeça);
  d.oval('Coque', 330, 120, 52, 48, cabelo, coque);
  d.line('Volta do coque', [[300, 112], [326, 92, 16, -4], [356, 104]], 4, coque, '#5a4750', 1, .3);
  d.shape('El\u00e1stico', [[350, 130], [392, 138], [386, 176], [346, 160]], tijolo, coque);
  d.shape('Cabelo', [[400, 356], [352, 250, 0, -50], [430, 106, 55, -30], [560, 82, 50, 5], [662, 150, 20, 35], [640, 210], [420, 230]], cabelo, cabeça);
  d.oval('Orelha', 374, 300, 20, 25, peleSombra, cabeça);
  d.oval('Brinco', 366, 336, 9, 9, mostarda, cabeça);
  d.shape('Rosto', [[392, 250, 0, -60], [510, 150, 70, 0], [648, 240, 0, 60], [628, 340, -14, 34], [545, 404, -45, 6], [430, 372, -30, -30]], pele, cabeça);
  d.line('Linha do rosto', [[656, 250], [635, 345, -14, 34], [552, 410, -45, 6], [486, 400]], 4, cabeça, tinta, 1, .2);
  const franja = d.group('Franja e estrela', 489, 151, cabeça);
  d.shape('Franja', [[384, 204], [410, 120, 25, -30], [540, 84, 55, 0], [660, 128, 25, 18], [716, 120], [610, 146], [430, 172]], cabelo, franja);
  d.shape('Topete', [[536, 88], [574, 46], [586, 92]], cabelo, franja);
  d.line('Mecha', [[452, 116], [556, 100, 40, -4], [640, 124]], 4, franja, '#5a4750', .3, 1);
  d.shape('Presilha', [[402, 172], [409, 189], [426, 196], [409, 203], [402, 220], [395, 203], [378, 196], [395, 189]], mostarda, franja);
  const corar = d.group('Sardas', 514, 328, cabeça);
  d.oval('Corar E', 422, 340, 24, 17, rosa, corar);
  d.oval('Corar D', 630, 324, 13, 12, rosa, corar);
  const olhos = d.group('Olhos', 530, 268, cabeça);
  for (const [lado, x, y, rx, ry, px, py, prx, cil] of [
    ['D', 589, 261, 32, 37, 597, 265, 10, [[611, 231], [626, 218]]],
    ['E', 472, 271, 38, 41, 480, 275, 11, [[442, 242], [427, 229]]]] as const) {
    const olho = d.group('Olho aberto ' + lado, x, y, olhos);
    d.oval('Olho ' + lado, x, y, rx, ry, papel, olho, tinta, 3);
    const pupila = d.group('Pupila ' + lado, px, py, olho);
    d.oval('Tinta ' + lado, px, py, prx, prx + 3, tinta, pupila);
    d.line('C\u00edlios ' + lado, cil as unknown as Pt[], 5, olho);
  }
  d.line('Sobrancelha E', [[413, 199.5], [434, 188.5, 6.3, -2.5], [451, 184.5, 5.8, -.2], [469, 187.5]], 7, cabeça, tinta, .45, 1);
  d.line('Sobrancelha D', [[564, 172], [583, 166, 6, -1], [600, 167, 6, 1], [616, 176]], 7, cabeça, tinta, 1, .45);
  d.line('Nariz', [[557, 294], [574, 322], [551, 327]], 5, cabeça);
  const bocas = d.group('Bocas', 538, 351, cabeça);
  d.line('Sorriso', [[502, 346], [538, 363, 22, 2], [576, 339]], 6, bocas, tinta, .5, 1);
  const riso = d.group('Riso', 537, 346, bocas);
  d.shape('Boca aberta', [[498, 338], [578, 334], [566, 372, -14, 10], [516, 374, -12, -8]], tinta, riso);
  d.shape('L\u00edngua', [[522, 367], [540, 357, 10, 0], [560, 367], [540, 376, -10, 0]], tijolo, riso);
  d.shape('Dentes', [[506, 340], [570, 337], [568, 346], [508, 349]], papel, riso);
  d.oval('Espanto', 543, 355, 13, 16, tinta, bocas);
  d.line('S\u00e9ria', [[506, 357], [530, 352, 10, -1], [556, 355]], 6, bocas);
  d.shape('Careta', [[504, 340], [574, 338], [570, 366], [508, 368]], papel, bocas, tinta, 5);
  for (const n of ['Riso', 'Espanto', 'S\u00e9ria', 'Careta']) d.objects.find(o => o.name === n)!.p.opacity = 0;
  return d.objects;
}

function desenharPingo() {
  const d = new Folha(), g = d.group('Pingo', 948, 314);
  d.oval('Gota', 948, 314, 79, 79, tijolo, g);
  d.shape('Contraluz', [[882, 340], [904, 372, 10, 14], [958, 384, 26, 2], [1004, 358], [954, 366, -26, 4], [906, 348, -12, -8]], tijoloSombra, g);
  d.oval('Reflexo', 955, 307, 79, 79, '', g, tinta, 4); // contorno fora de registro
  const pinta = d.oval('Pinta', 992, 268, 11, 6, '#f1e2c0', g); pinta.p.rotation = 40;
  const cara = d.group('Carinha', 927, 315, g);
  d.oval('Olho de Pingo E', 903, 309, 7, 12, tinta, cara);
  d.oval('Olho de Pingo D', 951, 309, 8, 12, tinta, cara);
  d.line('Risinho', [[909, 328], [927, 338, 10, 0], [945, 328]], 5, cara);
  return d.objects;
}

function desenharLapis() {
  const d = new Folha(), g = d.group('L\u00e1pis', 475, 524);
  d.shape('Madeira', [[478, 524], [558, 498], [558, 550]], '#e8c79a', g);
  d.shape('Grafite', [[475, 524], [508, 513], [508, 535]], tinta, g);
  d.shape('Corpo amarelo', [[558, 498], [792, 498], [792, 550], [558, 550]], mostarda, g);
  d.line('Vinco', [[566, 534], [786, 534]], 8, g, '#b8842a');
  d.shape('Anel', [[792, 498], [824, 498], [824, 550], [792, 550]], '#b9d6d2', g);
  d.shape('Borracha', [[824, 498], [866, 498, 12, 10], [866, 550, -12, 10], [824, 550]], rosa, g);
  d.line('Friso', [[808, 500], [808, 548]], 4, g, manga);
  d.line('Linha do l\u00e1pis', [[520, 490], [884, 490]], 3, g, tinta, .2, 1);
  return d.objects;
}

// As chaves do ensaio continuam nas mesmas partes: a correspondência é feita pelo nome.
function herdar(antiga: Prancha, nova: Obj[]): Prancha {
  const tracks: TrackMap = {};
  for (const [id, props] of Object.entries(antiga.tracks)) {
    const name = antiga.objects.find(o => o.id === id)?.name, dst = nova.find(o => o.name === name);
    if (dst) tracks[dst.id] = JSON.parse(JSON.stringify(props));
  }
  return { objects: nova, tracks };
}

export function recolorir(o: Obj) {
  for (const k of ['fill', 'fill2', 'stroke']) {
    const v = typeof o.p[k] === 'string' ? troca[o.p[k].toLowerCase()] : undefined;
    if (v) o.p[k] = v;
  }
  const filled = o.type !== 'group' && o.p.fill && o.p.fill !== 'none' && o.d.paint?.k !== 'none';
  if (o.p.strokeWidth) o.p.strokeWidth = filled ? Math.max(3, Math.round(o.p.strokeWidth * .5)) : Math.max(3, Math.round(o.p.strokeWidth * .7));
}

export function direcaoUPA(pranchas: Banco): Banco {
  const out: Banco = {};
  for (const [name, src] of Object.entries(pranchas)) {
    const copy: Prancha = JSON.parse(JSON.stringify(src));
    copy.objects.forEach(recolorir);
    out[name] = copy;
  }
  out.Lia = herdar(pranchas.Lia, desenharLia());
  out.Pingo = herdar(pranchas.Pingo, desenharPingo());
  out['L\u00e1pis'] = herdar(pranchas['L\u00e1pis'], desenharLapis());
  for (const n of ['Reflexo do vidro', 'Risco']) { const o = out.Pote.objects.find(v => v.name === n); if (o) { o.p.stroke = '#f1e2c0'; o.p.strokeWidth = n === 'Risco' ? 4 : 7; } }
  return out;
}
