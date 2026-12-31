// Creator Lab — geração 20: palmas que se encontram, gestos de fala com intenção, corpo coerente visto de costas e um rosto
// para cada ação. As durações são as de sempre: trocar de geração não mexe nos tempos de nenhuma sequência.
import type { ActDef, Chan, KF, VB } from './motion';
import type { ActionId } from './model';
import { DOUBT, SMILE } from './art20';

type Chs = Partial<Record<Chan, KF[]>>;
/** `whole`: as curvas novas substituem todas as anteriores; sem ela, só trocam os canais indicados. */
export interface Fix20 { whole?: true; kf?: number[]; ch: Chs; vch?: Partial<Record<VB, Chs>> }
const every = (n: number, step: number) => Array.from({ length: Math.floor(n / step) + 1 }, (_, i) => i * step);
const still = (v: number, end: number): KF[] => [[0, v], [end, v]];
const blink = (...f: number[]): KF[] => [[0, 0], ...f.flatMap((x): KF[] => [[x, 1], [x + 3, 0]])];
/** Braços pendurados por baixo do alvo: é o alvo que leva a mão, sempre pelo caminho mais curto a partir do repouso. */
const hang = (end: number): Chs => ({ aRp: still(-3, end), aRb: still(13, end), eRp: still(13, end), eRb: still(8, end), aLp: still(-3, end), aLb: still(13, end), eLp: still(13, end), eLb: still(8, end) });
const squint = (...f: number[]): KF[] => [[0, 1], ...f.flatMap((x): KF[] => [[x - 2, 1], [x - 1, 0.42], [x + 3, 0.5], [x + 5, 1]])];

// ───────────── aplauso ─────────────
// Quatro palmas e uma respiração. As mãos fecham depressa, ficam um instante encostadas e abrem devagar, cada vez com outra
// amplitude. [quadro, abertura 0…1, palma a que pertence]
const HITS = [6, 17, 28, 39], WIDE = [0.82, 0.68, 0.8, 1];
const CLAP: [number, number, number][] = [[0, 0.97, 3], ...HITS.flatMap((c, i): [number, number, number][] => [[c - 2, 0.62, (i + 3) % 4], [c - 1, 0.24, (i + 3) % 4], [c, 0, i], [c + 1, 0.03, i], [c + 3, 0.46, i], [c + (i === 3 ? 7 : 6), 1, i]]), [48, 0.97, 3]];
/** Curva que acompanha as palmas: `f` recebe a abertura (já com a amplitude da palma) e o quanto as mãos estão fechadas. */
const beat = (f: (open: number, shut: number) => number): KF[] => CLAP.map(([t, u, i]) => [t, f(u * WIDE[i], 1 - u)]);
/** Metade do tempo em cada lado, com a mesma curva atrasada: ombros e cabeça chegam depois das mãos. */
const late = (k: KF[], by: number, end: number): KF[] => { const o = k.slice(0, -1).map(([t, v]): KF => [(t + by) % end, v]).sort((a, b) => a[0] - b[0]), v0 = o[0][0] ? o[o.length - 1][1] + ((o[0][1] - o[o.length - 1][1]) * (end - o[o.length - 1][0])) / (end - o[o.length - 1][0] + o[0][0]) : o[0][1]; return [...(o[0][0] ? [[0, v0] as KF] : []), ...o, [end, v0]]; };

export const V20: Partial<Record<ActionId, Fix20>> = {
  clap: { whole: true, kf: CLAP.map((q) => q[0]), ch: {
    // braços: cotovelos soltos, mãos diante do peito; a direita vem um pouco de cima e a esquerda de baixo
    kR: [[0, 1]], kL: [[0, 1]], pm: [[0, 1]], ko: beat((o) => 0.42 + o * 0.3),
    xR: beat((o) => o * 0.86), xL: beat((o) => o * 0.76), yR: beat((o) => 0.72 + o * 0.07), yL: beat((o) => 0.7 - o * 0.06), zR: beat((o) => 0.37 - o * 0.07), zL: beat((o) => 0.38 - o * 0.04),
    ...hang(48), hRr: late(beat((o) => o * 9 - 3), 1, 48), hLr: late(beat((o) => o * 8 - 3), 2, 48), hRs: [[0, 0]], hLs: [[0, 0]],
    // corpo: o peso acompanha cada palma e a cabeça acena logo a seguir
    hy: late(beat((_, s) => 0.012 + s * 0.013), 1, 48), sh: beat((o, s) => o * 1.7 - s * 0.7), lean: late(beat((_, s) => 2.4 + s * 1.3), 1, 48), hp: late(beat((_, s) => s * 3.6 - 1.4), 1, 48),
    hq: [[0, -3], [24, 3.5], [48, -3]], roll: [[0, -1.1], [24, 1.2], [48, -1.1]], hs: [[0, -1.3], [24, 1.4], [48, -1.3]], hw: [[0, -2], [24, 3], [48, -2]],
    em: [[0, 0], [27, 2], [45, 0]], mo: [[0, SMILE], [26, 9], [43, SMILE]], by: [[0, 2], [28, 3.6], [48, 2]] },
    // de lado, as mãos afastam-se na altura: é o que se vê de um aplauso em perfil
    vch: { side: { yR: beat((o) => 0.73 + o * 0.25), yL: beat((o) => 0.7 - o * 0.2), zR: beat((o) => 0.38 - o * 0.09), zL: beat((o) => 0.38 + o * 0.02) }, q: { yR: beat((o) => 0.72 + o * 0.12), yL: beat((o) => 0.7 - o * 0.1), zR: beat((o) => 0.42 - o * 0.06), zL: beat((o) => 0.43 - o * 0.02) } } },

  // ───────────── fala ─────────────
  // Uma mão explica, a outra comenta mais abaixo, e no fim as duas abrem-se para concluir. Entre gestos há descanso.
  talk: { whole: true, kf: every(120, 4), ch: {
    mo: ([6, 1, 1, 3, 2, 7, 4, 4, 8, 2, 6, 5, 4, 0, 0, 6, 1, 3, 8, 1, 1, 7, 2, 3, 5, 4, 6, 2, SMILE, 0, 0, 3, 2, 8, 1, 6, 4, 5, 2, 0] as number[]).map((v, i): KF => [i * 3, v]),
    hp: [[0, 0], [8, 4], [16, -1], [24, 2.6], [32, -1.4], [42, 1], [52, 4], [62, -1], [72, 1], [82, -3], [92, 2.4], [104, 0.6], [120, 0]], hq: [[0, 0], [18, 4], [40, 1.6], [54, -4], [74, -2], [88, 3], [106, 1], [120, 0]], hw: [[0, 0], [20, 4], [46, -3], [66, 2], [90, -3], [120, 0]],
    lean: [[0, 1.5], [15, 3.4], [36, 1.6], [52, 3.2], [72, 1], [90, 3], [120, 1.5]], roll: [[0, 0], [18, 1.4], [54, -1.7], [88, 0.8], [120, 0]], hs: [[0, 0], [20, 1.3], [56, -1.6], [90, 0.8], [120, 0]], hy: [[0, 0.01], [15, 0.017], [36, 0.006], [52, 0.018], [74, 0.006], [92, 0.016], [120, 0.01]], br: [[0, 0], [38, 0.7], [50, 0], [76, 0.8], [90, 0], [120, 0]], sh: [[0, 0], [15, 1], [38, 0], [82, 1.7], [98, 0.3], [120, 0]],
    // mão direita: sobe por fora, marca duas palavras com pequenos toques e desce; volta a meio para concluir
    kR: [[0, 0], [2, 0], [19, 1], [40, 1], [58, 0], [69, 0], [87, 1], [98, 1], [117, 0], [120, 0]], xR: [[0, 2.9], [10, 2.8], [19, 1.92], [24, 1.86], [30, 2.1], [36, 1.96], [42, 2.15], [50, 2.7], [60, 2.9], [78, 2.8], [88, 1.9], [95, 2.2], [99, 2.2], [108, 2.7], [120, 2.9]], yR: [[0, 0.5], [18, 0.86], [23, 0.7], [29, 0.84], [35, 0.71], [41, 0.66], [56, 0.5], [70, 0.46], [86, 0.72], [94, 0.62], [99, 0.6], [120, 0.5]], zR: [[0, 0], [10, 0.06], [19, 0.36], [30, 0.3], [41, 0.26], [52, 0.06], [78, 0.06], [87, 0.34], [95, 0.26], [100, 0.24], [110, 0.05], [120, 0]],
    // mão esquerda: entra mais tarde e mais baixa, e chega ao gesto final um instante depois da direita
    kL: [[0, 0], [33, 0], [51, 1], [62, 1], [76, 0.42], [91, 1], [101, 1], [119, 0], [120, 0]], xL: [[0, 2.9], [42, 2.8], [51, 1.9], [56, 1.86], [63, 2.1], [72, 2.6], [82, 2.6], [92, 1.95], [98, 2.2], [103, 2.18], [112, 2.7], [120, 2.9]], yL: [[0, 0.46], [50, 0.7], [56, 0.57], [62, 0.67], [76, 0.48], [90, 0.65], [98, 0.56], [103, 0.54], [120, 0.46]], zL: [[0, 0], [42, 0.06], [51, 0.34], [63, 0.26], [73, 0.08], [82, 0.08], [91, 0.33], [98, 0.26], [103, 0.24], [113, 0.05], [120, 0]],
    ko: [[0, 0.24], [30, 0.36], [60, 0.24], [94, 0.4], [120, 0.24]],
    ...hang(120),
    // pulsos: atrasam-se em relação ao braço, como uma mão com peso
    hRr: [[0, 0], [11, 11], [21, -8], [26, 7], [32, -6], [38, 5], [49, 8], [62, 0], [80, 8], [90, -8], [97, 5], [109, 5], [120, 0]], hLr: [[0, 0], [43, 9], [53, -7], [59, 6], [66, -4], [79, 3], [86, 5], [95, -8], [101, 5], [112, 5], [120, 0]],
    hRs: [[0, 0], [88, 1], [105, 0]], hLs: [[0, 0], [92, 1], [108, 0]],
    em: blink(26, 64, 100), eo: squint(26, 64, 100), by: [[0, 0], [10, 2.6], [20, 0.6], [33, 2.4], [46, 0], [82, 4], [96, 1], [120, 0]], bt: [[0, 0], [50, 6], [62, 0], [120, 0]], lx: [[0, 0], [16, 0.4], [42, 0], [62, -0.4], [86, 0], [120, 0]], ly: still(0, 120) },
    // de perfil, os gestos precisam de vir mais à frente do que para os lados
    vch: { side: { xR: still(1.3, 120), xL: still(1.3, 120), zR: [[0, 0.2], [19, 0.5], [24, 0.54], [30, 0.48], [41, 0.42], [70, 0.24], [87, 0.48], [95, 0.54], [99, 0.5], [120, 0.2]], zL: [[0, 0.2], [51, 0.44], [56, 0.48], [63, 0.4], [76, 0.26], [91, 0.42], [98, 0.48], [103, 0.44], [120, 0.2]] }, q: { xR: [[0, 1.9], [19, 1.5], [30, 1.75], [42, 1.8], [60, 1.9], [87, 1.4], [95, 1.85], [120, 1.9]], xL: [[0, 1.9], [51, 1.5], [63, 1.75], [76, 1.8], [91, 1.45], [98, 1.85], [120, 1.9]], zR: [[0, 0.2], [19, 0.46], [30, 0.4], [41, 0.35], [70, 0.24], [87, 0.44], [95, 0.38], [120, 0.2]], zL: [[0, 0.2], [51, 0.42], [63, 0.36], [76, 0.25], [91, 0.42], [98, 0.4], [120, 0.2]] } } },

  // ───────────── riso ─────────────
  // Gargalhadas que vão perdendo força, uma inspiração, e a última dobra o corpo. As mãos seguram a barriga.
  laugh: { whole: true, kf: every(48, 3), ch: {
    kR: [[0, 1]], kL: [[0, 1]], xR: still(0.34, 48), xL: still(0.3, 48), yR: [[0, 0.44], [3, 0.41], [6, 0.44], [9, 0.41], [12, 0.43], [15, 0.41], [18, 0.43], [30, 0.46], [36, 0.39], [42, 0.4], [48, 0.44]], yL: [[0, 0.33], [3, 0.3], [6, 0.33], [9, 0.3], [12, 0.32], [15, 0.3], [18, 0.32], [30, 0.35], [36, 0.28], [42, 0.29], [48, 0.33]], zR: still(0.03, 48), zL: still(0.05, 48), ko: [[0, 1], [3, 0.8], [6, 1], [9, 0.8], [12, 0.98], [15, 0.82], [18, 0.96], [21, 0.86], [30, 1], [36, 0.78], [39, 0.95], [42, 0.8], [48, 1]],
    ...hang(48), hRr: still(0, 48), hLr: still(0, 48), hRs: [[0, 0]], hLs: [[0, 0]],
    lean: [[0, -5], [9, -3.6], [21, -6], [30, -10], [36, 4], [42, 6], [48, -5]], hp: [[0, -9], [3, -4], [6, -10], [9, -5], [12, -11], [15, -6], [18, -12], [21, -8], [30, -16], [36, 5], [39, 1], [42, 7], [45, -3], [48, -9]], hq: [[0, -3], [24, 4], [36, 5], [48, -3]], roll: [[0, -1], [24, 2], [36, 2.4], [48, -1]],
    sh: [[0, 3.6], [3, 0], [6, 3.4], [9, 0], [12, 3], [15, 0.2], [18, 2.4], [21, 0.5], [30, 5], [36, -1], [39, 3.6], [42, 0], [45, 3.9], [48, 3.6]], hy: [[0, 0.02], [3, 0.048], [6, 0.02], [9, 0.046], [12, 0.02], [15, 0.042], [18, 0.022], [21, 0.036], [30, 0.008], [36, 0.072], [39, 0.04], [42, 0.064], [45, 0.026], [48, 0.02]], sq: [[0, 0.03], [3, -0.05], [6, 0.03], [9, -0.05], [12, 0.024], [15, -0.04], [18, 0.02], [21, -0.03], [30, 0.06], [36, -0.08], [39, 0], [42, -0.05], [45, 0.03], [48, 0.03]],
    fRo: still(4, 48), fLo: still(4, 48), em: [[0, 2]], mo: [[0, 9], [9, 2], [14, 9], [23, 8], [34, 9], [40, 2], [44, 9]], by: [[0, 3], [30, 6], [48, 3]] },
    // de costas não há rosto: os ombros, a nuca e os cotovelos é que riem
    vch: { back: { sh: [[0, 6.4], [3, 0], [6, 6], [9, 0], [12, 5.4], [15, 0.4], [18, 4.4], [21, 0.8], [30, 7.4], [36, -1.6], [39, 6], [42, 0], [45, 6.6], [48, 6.4]], roll: [[0, -1.8], [12, 1.8], [24, -1.4], [36, 3], [48, -1.8]], hq: [[0, -5], [12, 3], [24, -3], [36, 6], [48, -5]] } } },

  // ───────────── vénia ─────────────
  bow: { ch: {
    aRp: [[0, -4], [8, -8], [20, -3], [46, -3], [60, -6], [72, -4]], aRb: [[0, 13], [8, 20], [20, 13], [60, 14], [72, 13]], eRp: [[0, 12], [8, 6], [20, 13], [60, 14], [72, 12]], eRb: [[0, 8], [8, 18], [20, 8], [72, 8]],
    kR: [[0, 0], [4, 0], [20, 1], [45, 1], [61, 0], [72, 0]], xR: [[0, 0.9], [20, 0.2], [45, 0.2], [61, 0.9], [72, 0.9]], yR: [[0, 0.5], [18, 0.76], [46, 0.76], [59, 0.5], [72, 0.5]], zR: [[0, 0.12], [18, 0.03], [46, 0.03], [59, 0.12], [72, 0.12]], ko: still(0.5, 72),
    hRs: [[0, 0]], hLs: [[0, 0], [12, 1], [54, 0]], mo: [[0, 0], [5, SMILE], [20, 0], [52, SMILE], [67, 0]], em: [[0, 0], [15, 1], [49, 0]], by: [[0, 0], [8, 2.4], [24, 0.6], [52, 3], [72, 0]] } },

  // ───────────── tristeza ─────────────
  sad: { ch: { mo: [[0, 10], [28, 5], [38, 10], [67, 6], [82, 10]] }, vch: { back: {
    // a cabeça cai para a frente e afasta-se de quem vê; os soluços leem-se nos ombros
    sh: [[0, -4], [28, 3.4], [34, 3.4], [52, -5.4], [66, -4.6], [69, 2], [72, -5], [75, 2], [78, -5], [81, 0], [84, -4], [98, -3], [120, -4]], lean: [[0, 17], [30, 12], [50, 21], [66, 19], [69, 15], [72, 20], [75, 15], [78, 20], [84, 17], [120, 17]], roll: [[0, 0], [30, -1], [58, 1.4], [84, -0.6], [120, 0]] } } },

  // ───────────── rostos ─────────────
  run: { ch: { mo: [[0, 7], [8, 5]], bt: still(9, 16), by: still(-0.6, 16) } },
  jump: { ch: { mo: [[0, 0], [5, 6], [12, 4], [18, SMILE], [29, 7], [34, 6], [40, 0]] } },
  sit: { ch: { mo: [[0, 0], [20, 5], [28, 0], [46, SMILE], [84, 0]] } },
  wave: { ch: { mo: [[0, 0], [7, SMILE], [15, 9], [36, SMILE], [62, 0]], em: [[0, 0], [20, 2], [38, 0]] } },
  happy: { ch: { mo: [[0, SMILE], [7, 9], [18, SMILE], [31, 9], [42, SMILE]], em: [[0, 0], [8, 2], [18, 0], [32, 2], [42, 0]] } },
  think: { ch: { mo: [[0, DOUBT], [50, 6], [72, DOUBT], [96, 5], [106, SMILE], [132, DOUBT]] } },
  surprise: { ch: { mo: [[0, 0], [7, 4], [40, 5], [56, 0]] } },
  point: { ch: { mo: [[0, 0], [8, 3], [14, 7], [18, 0], [52, 2], [57, 6], [62, 0]], bt: still(5, 96) } },
  shrug: { ch: { mo: [[0, 0], [13, 6], [21, DOUBT], [70, 0]] } },
  dance: { ch: { mo: [[0, SMILE], [18, 9], [30, SMILE]], em: [[0, 2], [21, 0], [39, 2]] } },
};
/** A mesma ação com as curvas desta geração. */
export function tune(a: ActDef): ActDef {
  const n = V20[a.id]; if (!n) return a; const views: VB[] = ['front', 'q', 'side', 'back'], vch: ActDef['vch'] = {};
  for (const v of views) { const x = n.whole ? n.vch?.[v] : { ...a.vch?.[v], ...a.v18?.vch?.[v], ...n.vch?.[v] }; if (x && Object.keys(x).length) vch[v] = x; }
  return { ...a, kf: n.kf ?? a.kf, ch: n.whole ? n.ch : { ...a.ch, ...a.v18?.ch, ...n.ch }, vch, v18: undefined };
}
