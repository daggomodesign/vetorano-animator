// Creator Lab — geração 19: barbas que emolduram o rosto (pele à volta da boca, bigode à parte) e a palma da mão que aponta.
import type { PathData, PNode } from '../core/types';
import { hex2rgb, rgb2hex } from '../engine/color';
import { shade } from '../rig/characters';
import type { Side } from './model';
import { adjOf } from './model';
import { HN, hy, line, spl, tone, warp, type Ctx, type Q, type Sh } from './v14/art';

/** Contorno do queixo por ângulo. `front`: metade direita, de cima para baixo; `q` e `side`: do lado da cara para a nuca. */
export interface Jaw { front: Q[]; q: Q[]; side: Q[]; /** centro da boca */ mx: number; my: number; /** frente do rosto, de lado */ sx: number }

/** Pelo muito escuro clareia um pouco: tem de se distinguir do traço, senão a barba, o contorno e a boca viram uma mancha só. */
export function beardTone(hair: string, ink: string): string {
  const lum = (h: string) => { const [r, g, b] = hex2rgb(h); return (r * 0.299 + g * 0.587 + b * 0.114) / 255; }, gap = lum(hair) - lum(ink), k = gap >= 0.13 || gap < -0.13 ? 0 : 0.13 - gap;
  if (!k) return hair; const [r, g, b] = hex2rgb(hair); return rgb2hex(...([r, g, b].map((v, i) => Math.min(255, v + 255 * k * [1.12, 1, 0.94][i])) as [number, number, number]));
}

export function beard19(c: Ctx, jaw: Jaw): Sh[] {
  const t = c.r.parts.beard; if (t === 'nenhum' || c.b === 'back') return [];
  const a0 = adjOf(c.r, c.v, 'beard'), H = HN(c.m), S = c.b === 'side', q = c.b === 'q', { mx, my, sx } = jaw, f = beardTone(c.r.colors.hair, c.r.colors.line), cy = hy(c.m, my);
  // Os controlos aumentam a barba para baixo e para os lados. Para cima, ela nunca passa das maçãs do rosto.
  const W = (d: PathData): PathData => { const p = warp(d, { ...a0, h: 1 }, 0, cy); return a0.h === 1 ? p : { ...p, n: p.n.map((n) => { const y = n.y - a0.y - cy, k = y > 0 ? a0.h : Math.min(1, a0.h); return { ...n, y: Math.round((cy + a0.y + y * k) * 100) / 100, iy: Math.round(n.iy * k * 100) / 100, oy: Math.round(n.oy * k * 100) / 100 }; }) }; };
  const P = (p: Q[]) => W(spl(H(p))), L = (p: Q[]) => W(line(H(p)));
  const w = q ? 0.86 : 1, geo = t === 'geometrico' || t === 'bloco', top = my - 0.108, low = my - 0.012;
  const must: Sh = { k: 'must', n: 'Bigode', f, d: P(geo
    ? S ? [[mx - 0.22, low + 0.02, 1], [mx + 0.12, top, 1], [mx + 0.29, top + 0.02, 1], [mx + 0.23, low - 0.014, 1]] : [[mx - 0.43 * w, low + 0.016, 1], [mx - 0.05, top, 1], [mx + 0.05, top, 1], [mx + 0.38 * w, low - 0.012, 1], [mx + 0.03, low - 0.034, 1]]
    : S ? [[mx - 0.26, low + 0.028, 1], [mx - 0.02, top + 0.012], [mx + 0.27, top + 0.004, 1], [mx + 0.25, low - 0.02, 1], [mx + 0.02, low - 0.026]] : [[mx - 0.39 * w, low + 0.03, 1], [mx - 0.21 * w, top + 0.02], [mx, top + 0.022, 1], [mx + 0.19 * w, top + 0.014], [mx + 0.37 * w, low + 0.012, 1], [mx + 0.17 * w, low - 0.024], [mx, low - 0.034, 1], [mx - 0.18 * w, low - 0.02]]) };
  if (t === 'bigode' || t === 'geometrico') return [must];
  const strands = (p: Q[][]): Sh => ({ k: 'tufts', n: 'Fios da barba', f: 'none', s: shade(f, 0.62), w: 0.62, d: L(p[0]), sub: p.slice(1).map(L) });
  if (t === 'cavanhaque') { const b = my + 0.115; return [{ k: 'goat', n: 'Cavanhaque', f, d: P(S ? [[mx - 0.12, b, 1], [mx + 0.08, b - 0.02], [sx - 0.06, b, 1], [mx + 0.18, b + 0.14], [mx + 0.05, b + 0.29, 1], [mx - 0.08, b + 0.15]] : [[mx - 0.19 * w, b - 0.02, 1], [mx, b + 0.012], [mx + 0.19 * w, b - 0.03, 1], [mx + 0.16 * w, b + 0.12], [mx + 0.03, b + 0.29, 1], [mx - 0.15 * w, b + 0.13]]) }, must]; }

  const block = t === 'bloco', rim = c.b === 'front' ? jaw.front : q ? jaw.q : jaw.side, jx = rim[0][0], out = (p: Q[], k: number, dy: number): Q[] => p.map(([x, y, z]) => [x + (x - mx * 0.6) * k, y + dy * Math.max(0, (y - 0.62) / 0.4), z]);
  // Linha de cima: patilha estreita, desce pela face e contorna a boca por baixo. A boca fica sempre sobre a pele.
  const under = my + 0.128, lip: Q[] = S ? [[mx - 0.27, my - 0.03, 1], [mx - 0.2, my + 0.075], [mx + 0.02, under], [sx - 0.06, under - 0.012, 1]] : [[mx - 0.4 * w, my - 0.022, 1], [mx - 0.31 * w, my + 0.085], [mx - 0.02, under], [mx + 0.29 * w, my + 0.078], [mx + 0.38 * w, my - 0.032, 1]];
  if (c.b === 'front') {
    const cheek = Math.max(0.46, jx * 0.74), left: Q[] = [[-jx * 1.02, 0.53, 1], [-jx * 0.86, 0.565, 1], [-cheek, my - 0.06]], right: Q[] = [[cheek, my - 0.07], [jx * 0.86, 0.565, 1], [jx * 1.02, 0.53, 1]], side = out(rim.slice(1), 0.05, 0.07).filter(([x]) => x > 0.05);
    const under2: Q[] = block ? [[jx * 0.84, 1.17, 1], [-jx * 0.74, 1.225, 1]] : [...side, [0.2, 1.135], [0.03, 1.19, 1], [-0.24, 1.125], ...side.slice().reverse().map(([x, y, z]): Q => [-x, y, z])];
    return [{ k: 'beard', n: block ? 'Barba em bloco' : 'Barba', f, d: P([...left, ...lip, ...right, ...under2]) }, strands(block ? [[[-0.36, 1.02], [-0.33, 1.12]], [[0.02, 1.04], [0.03, 1.12]], [[0.38, 1.0], [0.36, 1.08]]] : [[[-0.34, 0.965], [-0.24, 1.035]], [[-0.02, 1.02], [0.01, 1.1]], [[0.32, 0.955], [0.23, 1.03]]]), must];
  }
  if (q) {
    const ear = Math.max(-0.62, rim[rim.length - 1][0] * 0.96), body = out(rim.slice(1).filter(([x]) => x > ear + 0.12), 0.05, 0.07);
    return [{ k: 'beard', n: block ? 'Barba em bloco' : 'Barba', f, d: P([[ear, 0.55, 1], [ear + 0.13, 0.575, 1], [ear + 0.2, my - 0.05], ...lip, [jx * 0.92, my - 0.1], [jx * 1.0, 0.66, 1], ...(block ? ([[jx * 0.94, 1.12, 1], [mx - 0.16, 1.22, 1], [ear + 0.12, 1.1, 1]] as Q[]) : ([...body.filter(([x, y]) => x > mx + 0.18 && y < 1.03), [mx + 0.02, 1.165, 1], [mx - 0.24, 1.1], ...body.filter(([x, y]) => x < mx - 0.36 && y < 1.03)] as Q[]))]) }, strands([[[mx - 0.36, 0.955], [mx - 0.26, 1.03]], [[mx - 0.02, 1.02], [mx, 1.09]], [[mx + 0.26, 0.95], [mx + 0.18, 1.02]]]), must];
  }
  const low2 = out(rim.filter(([x, y]) => y > my + 0.05 && x > -0.24), 0.05, 0.07);
  return [{ k: 'beard', n: block ? 'Barba em bloco' : 'Barba', f, d: P([[-0.2, 0.54, 1], [-0.05, 0.56, 1], [0.0, my - 0.06], ...lip, ...(block ? ([[sx + 0.01, my + 0.13, 1], [sx - 0.05, 1.19, 1], [0, 1.12, 1]] as Q[]) : [...low2.filter(([x]) => x > mx), [mx - 0.02, 1.16, 1], ...low2.filter(([x]) => x < mx - 0.12), [-0.16, 0.8]] as Q[])]) }, strands([[[mx - 0.3, 0.93], [mx - 0.22, 1.01]], [[mx + 0.02, 0.99], [mx, 1.07]]]), must];
}

/** Mão a apontar vista do lado da palma: os dedos dobrados deitam-se sobre ela, com as pontas viradas para o pulso. */
export function palmPoint(c: Ctx, s: Side, outline: Sh, W: (d: PathData) => PathData): Sh[] {
  const t = c.r.parts.hands, n = t === 'cinco' ? 3 : t === 'simples' ? 1 : 2, x0 = -6.4, x1 = 1.3, y0 = 4.6, y1 = 12.5, w = (x1 - x0) / n, r = Math.min(w / 2, 2.4), p: PNode[] = [], K = 0.5523;
  const nd = (x: number, y: number, ix = 0, iy = 0, ox = 0, oy = 0): PNode => ({ x, y, ix, iy, ox, oy, t: ix || iy || ox || oy ? 's' : 'c' });
  // cada dedo é um rolo de ponta redonda; em baixo, os nós dos dedos arredondam a borda da mão
  for (let i = 0; i < n; i++) { const x = x0 + i * w; p.push(nd(x, y0 + r, 0, 0, 0, -r * K), nd(x + w / 2, y0 - i * 0.3, -w * 0.5 * K, 0, w * 0.5 * K, 0), nd(x + w, y0 + r, 0, -r * K, 0, 0)); }
  for (let i = n - 1; i >= 0; i--) { const x = x0 + i * w; p.push(nd(x + w, y1 - 1.6, 0, 0, 0, 1.6 * K), nd(x + w / 2, y1, w * 0.5 * K, 0, -w * 0.5 * K, 0), nd(x, y1 - 1.6, 0, 1.6 * K, 0, 0)); }
  const gaps = Array.from({ length: n - 1 }, (_, i) => W(line([[x0 + (i + 1) * w, y0 + r], [x0 + (i + 1) * w, y1 - 1.6]])));
  return [{ ...outline, k: 'pointp', n: 'Mão a apontar (palma)', sub: undefined }, { k: 'pointf', n: 'Dedos dobrados', f: tone(c, s, outline.f), w: 0.58, d: W({ closed: true, n: p }), ...(gaps.length ? { sub: gaps } : {}) }];
}
