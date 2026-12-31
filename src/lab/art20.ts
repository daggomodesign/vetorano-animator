// Creator Lab — geração 20: a mesma contagem de dedos em todas as poses e bocas mais contidas.
import type { PathData } from '../core/types';
import { adjOf } from './model';
import { line, oval, spl, warp, type Ctx, type Q, type Sh } from './v14/art';

/** Dedos de cada tipo de mão, sem o polegar. Todas as poses partem daqui: a mão não ganha nem perde dedos ao mexer-se. */
export const fingersOf = (hands: string): number => (hands === 'cinco' ? 4 : hands === 'simples' ? 1 : 3);
/** Dedos da mão em repouso [x, y, ângulo, comprimento, meia largura]: a silhueta de sempre, com a contagem da mão aberta. */
export const RELAXED: Record<number, [number, number, number, number, number][]> = {
  1: [[-0.8, 8, -3, 9.4, 5]],
  3: [[-3.95, 8.3, -10, 7, 1.75], [-0.6, 8.9, -3, 8.3, 1.75], [2.65, 8.4, 3, 7.5, 1.75]],
  4: [[-4.65, 7.9, -15, 6.5, 1.45], [-1.85, 8.6, -6, 8, 1.45], [0.95, 8.7, 1, 8.3, 1.45], [3.55, 8.1, 8, 7.2, 1.45]],
};
/** Riscos que separam os dedos fechados da mão a apontar: um a menos do que os dedos dobrados. */
export const pointFolds = (hands: string): PathData[] => { const n = fingersOf(hands) - 1, x0 = -5.6, w = 6 / Math.max(1, n); return Array.from({ length: Math.max(0, n - 1) }, (_, i) => { const x = x0 + (i + 1) * w; return line([[x, 7.7], [x + 0.2, 10.1]]); }); };

/** Formas de boca acrescentadas às doze da sincronia labial. Entram no fim da lista: os números antigos não mudam de sentido. */
export const SMILE = 12, DOUBT = 13, MOUTHS20 = ['Sorriso', 'Dúvida'];
/** Bocas da geração 20. O repouso deixa de sorrir, o riso fica mais pequeno, e há um sorriso discreto e uma boca de dúvida para os
 *  momentos que os pedem. `fit` leva as formas à escala do rosto; `soft`: o repouso do estilo UPA, que nunca foi escalado. */
export function mouths20(c: Ctx, base: Sh[][], fit: (d: PathData) => PathData = (d) => d, soft = false): Sh[][] {
  const st = c.r.parts.mouth, a = adjOf(c.r, c.v, 'mouth'), S = c.b === 'side', q = c.b === 'q', small = st === 'pequena' ? 0.72 : st === 'larga' ? 1.22 : 1, kx = small * (S ? 0.66 : q ? 0.88 : 1);
  const own = (d: PathData) => warp(d, { ...a, x: 0, y: 0 }), W = (d: PathData) => fit(own(d)), X = (x: number) => (S ? (x + 9) * kx - 6 : x * kx), pt = (p: Q[]): Q[] => p.map(([x, y, k]) => [X(x), y, k]);
  const lips = st === 'labios', ln = (p: Q[], w = 1.15): Sh => ({ k: 'line', n: 'Boca', d: W(line(pt(p))), f: 'none', w: lips ? w * 1.7 : w, ...(lips ? { s: '#b8433f' } : {}) });
  const out = base.slice(), buck = st === 'dentes' ? base[0].filter((s) => s.k === 'buck') : [];
  if (soft && st === 'classica' && !S) out[0] = [{ k: 'line', n: 'Boca', d: own(line(q ? [[-4.6, 0.1], [0.4, 0.9], [4.6, -0.7]] : [[-5.4, 0], [-0.6, 1], [5.4, -0.7]])), f: 'none', w: 1.15 }];
  else if (st !== 'biquinho') out[0] = [ln(S ? [[-7.6, -0.3], [-1.6, 0.9], [4.6, 0.2]] : [[-7, 0], [-1, 1.2], [7, -0.6]]), ...buck];
  // riso: três quartos do anterior, com os cantos menos puxados
  const w = 10.8, rest = -3.2, up = 3.9, dn = 8.6, cav: Q[] = S ? [[-w, rest, 1], [-w * 0.2, -up], [w * 0.72, -up * 1.04, 1], [w * 0.62, dn * 0.86, 1], [-w * 0.1, dn]] : [[-w, rest], [-w * 0.55, -up], [w * 0.55, -up], [w, rest], [w * 0.55, dn], [-w * 0.55, dn]], t = 8.4;
  out[9] = [
    { k: 'cav', n: 'Boca aberta', d: W(spl(pt(cav))), f: '#6d1f2c', ...(lips ? { s: '#b8433f', w: 1.5 } : {}) },
    { k: 'teeth', n: 'Dentes', d: W(spl(pt(S ? [[-t * 0.6, -3.1, 1], [t * 0.98, -3.1, 1], [t * 0.94, -0.4, 1], [-t * 0.4, -0.4, 1]] : [[-t, -3.1, 1], [t, -3.1, 1], [t * 0.86, -0.4], [-t * 0.86, -0.4]]))), f: '#ffffff', s: '' },
    { k: 'tongue', n: 'Língua', d: W(oval(X(S ? 0.5 : 0), 5.2, 5.2 * kx, 2.5)), f: '#e2766f', s: '' },
  ];
  out[SMILE] = [ln(S ? [[-8.4, -1.7], [-1.4, 1.9], [5.6, 0.5]] : [[-7.8, -1.7], [-2.6, 1.7], [2.8, 1.6], [7.8, -2]]), ...buck];
  out[DOUBT] = [ln(S ? [[-8, 1.6], [-2.6, -0.5], [4.8, 0.5]] : [[-7, 1.7], [-2.4, -0.5], [2, 0.6], [7, -1.2]], 1.25)];
  return out;
}
