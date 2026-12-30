// Kit de arte dos templates: gradientes, halos de luz suave e pequenos elementos reutilizáveis.
// Tudo continua sendo vetor editável (caminhos, elipses, retângulos e grupos); nenhuma imagem é embutida.
import type { Obj, Shot } from '../../core/types';
import { fitKeys } from '../../engine/anim';
import { art } from '../upa';

export type Pt = [number, number];
const hex2 = (n: number) => Math.round(Math.max(0, Math.min(1, n)) * 255).toString(16).padStart(2, '0');
const r1 = (n: number) => Math.round(n * 10) / 10;
/** Cor #rrggbb com opacidade (0–1) embutida. */
export const alpha = (c: string, a: number) => c.slice(0, 7) + hex2(a);

/** Curva suave (Catmull-Rom convertida em Bézier cúbica) passando por todos os pontos. */
export function curve(pts: Pt[], closed = false): string {
  const n = pts.length, P = (i: number): Pt => closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))];
  let d = `M${r1(pts[0][0])} ${r1(pts[0][1])}`;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    d += `C${r1(p1[0] + (p2[0] - p0[0]) / 6)} ${r1(p1[1] + (p2[1] - p0[1]) / 6)} ${r1(p2[0] - (p3[0] - p1[0]) / 6)} ${r1(p2[1] - (p3[1] - p1[1]) / 6)} ${r1(p2[0])} ${r1(p2[1])}`;
  }
  return d + (closed ? 'Z' : '');
}

export function kit(sh: Shot) {
  const a = art(sh.objects, sh.tracks);
  /** Gradiente linear: ângulo 90° vai de cima (c1) para baixo (c2); 0° vai da esquerda para a direita. */
  const lin = <T extends Obj>(o: T, c1: string, c2: string, angle = 90, mid?: string): T => {
    o.p.fill = c1; o.p.fill2 = c2; o.d.paint = { k: 'linear', angle, ...(mid ? { mid } : {}) }; return o;
  };
  /** Gradiente radial: c1 no centro, c2 na borda. */
  const rad = <T extends Obj>(o: T, c1: string, c2: string, mid?: string): T => {
    o.p.fill = c1; o.p.fill2 = c2; o.d.paint = { k: 'radial', ...(mid ? { mid } : {}) }; return o;
  };
  /** Halo de luz ou sombra suave: elipse com gradiente radial que desaparece na borda (sem filtros). */
  // RC8: o brilho radial ficou mais discreto (intensidade a 55 %, zona a 85 %). Os halos enormes, quase opacos, lavavam
  // a cena e eram das áreas mais caras de rasterizar em cada quadro.
  const halo = (name: string, x: number, y: number, rx: number, ry: number, color: string, strength: number, parent?: Obj, p = {}) =>
    rad(a.disk(name, x, y, rx * HALO_SIZE, ry * HALO_SIZE, color, parent, p), alpha(color, strength * HALO_STRENGTH), alpha(color, 0));
  const put = <T extends Obj>(o: T, x: number, y: number, s = 1, rotation = 0): T => { Object.assign(o.p, { x, y, scaleX: s, scaleY: s, rotation }); return o; };
  /** Trilha em ciclo que acompanha uma função contínua, com tangentes corretas em cada chave. */
  const follow = (o: Obj, prop: string, period: number, fn: (f: number) => number, step = period / 8) => {
    (sh.tracks[o.id] ??= {})[prop] = { k: fitKeys(fn, Array.from({ length: Math.round(period / step) + 1 }, (_, i) => i * step)), cycle: 'loop' };
  };
  const k = { ...a, lin, rad, halo, put, follow };
  return k;
}
export const HALO_STRENGTH = 0.55, HALO_SIZE = 0.85;
export type Kit = ReturnType<typeof kit>;

/** Nuvem de base reta, com a luz vindo de cima e uma sombra suave por baixo. */
export function cloud(k: Kit, name: string, x: number, y: number, s: number, parent?: Obj, top = '#ffffff', bottom = '#dfe9f1') {
  const o = k.lin(k.path(name, 'M-92 22C-112 22-114-14-84-14C-86-44-48-52-30-32C-20-62 30-66 42-34C60-48 92-34 86-8C112-8 116 22 90 22Z', top, parent), top, bottom, 90);
  return k.put(o, x, y, s);
}

/** Pinheiro em três andares, metade iluminada e metade em sombra. */
export function pine(k: Kit, x: number, y: number, s: number, parent: Obj | undefined, lit: string, shade: string, trunk = '#5b3d38', name = 'Pinheiro') {
  const tree = k.g(name, x, y, parent); tree.p.scaleX = tree.p.scaleY = s;
  const tiers = [[-152, -86, 30], [-122, -48, 41], [-88, -8, 54]];
  k.path('Tronco', 'M-5-10h10v16h-10Z', trunk, tree);
  k.path('Lado iluminado', tiers.map(([t, b, w]) => `M0 ${t}L${w} ${b}Q${w / 2} ${b + 6} 0 ${b + 3}Z`).join(''), lit, tree);
  k.path('Lado sombreado', tiers.map(([t, b, w]) => `M0 ${t}L0 ${b + 3}Q${-w / 2} ${b + 6} ${-w} ${b}Z`).join(''), shade, tree);
  return tree;
}

/** Estrela de quatro pontas (brilho). */
export const sparkle = (k: Kit, name: string, x: number, y: number, s: number, color: string, parent?: Obj) =>
  k.put(k.path(name, 'M0-20Q2-3 20 0Q2 3 0 20Q-2 3-20 0Q-2-3 0-20Z', color, parent), x, y, s);

/**
 * Cordilheira de picos com cantos levemente arredondados.
 * `pts` percorre a crista da esquerda para a direita; cada pico recebe uma faceta de sombra à esquerda
 * (a luz vem da direita), que se dissolve para baixo para não deixar emendas visíveis.
 */
export function ridge(k: Kit, name: string, pts: Pt[], top: string, bottom: string, shade: string, shadeAlpha: number, parent?: Obj, base = 760) {
  const body = k.path(name, `M${pts.map(p => p.join(' ')).join('L')}L${pts[pts.length - 1][0]} ${base}L${pts[0][0]} ${base}Z`, top, parent, { stroke: top, strokeWidth: 10 });
  k.lin(body, top, bottom, 90);
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i], [lx, ly] = pts[i - 1];
    if (!(py < ly && py < pts[i + 1][1])) continue;
    const bot = Math.max(ly, py) + 150;
    k.lin(k.path('Faceta em sombra', `M${px} ${py}L${lx} ${ly}L${lx} ${bot}L${px + 12} ${bot}Z`, alpha(shade, shadeAlpha), parent), alpha(shade, shadeAlpha), alpha(shade, 0), 90);
  }
  return body;
}

/** Faixa de latitude de uma esfera de raio r (centro na origem) entre as alturas a e b, levemente curva (bow). */
export function band(r: number, a: number, b: number, bow: number) {
  const xa = Math.sqrt(r * r - a * a), xb = Math.sqrt(r * r - b * b);
  return `M${r1(-xa)} ${a}Q0 ${a + bow} ${r1(xa)} ${a}A${r} ${r} 0 0 1 ${r1(xb)} ${b}Q0 ${b + bow} ${r1(-xb)} ${b}A${r} ${r} 0 0 1 ${r1(-xa)} ${a}Z`;
}

/** Sombra de forma de uma esfera: a parte escura cai do lado `dirDeg` (0° = direita, 90° = baixo); `inset` é o quanto o terminador avança. */
export function terminator(r: number, dirDeg: number, inset = .3) {
  const t = dirDeg * Math.PI / 180, ux = Math.cos(t), uy = Math.sin(t), px = -uy, py = ux, kk = r * inset * 4 / 3;
  const A: Pt = [px * r, py * r], B: Pt = [-px * r, -py * r];
  const c1: Pt = [B[0] + (A[0] - B[0]) / 3 + ux * kk, B[1] + (A[1] - B[1]) / 3 + uy * kk], c2: Pt = [B[0] + 2 * (A[0] - B[0]) / 3 + ux * kk, B[1] + 2 * (A[1] - B[1]) / 3 + uy * kk];
  const f3 = (n: number) => Math.round(n * 1000) / 1000, M: Pt = [ux * r, uy * r];
  // dois quartos de círculo (e não um semicírculo) para o arco não depender de arredondamentos
  return `M${f3(A[0])} ${f3(A[1])}A${r} ${r} 0 0 0 ${f3(M[0])} ${f3(M[1])}A${r} ${r} 0 0 0 ${f3(B[0])} ${f3(B[1])}C${r1(c1[0])} ${r1(c1[1])} ${r1(c2[0])} ${r1(c2[1])} ${f3(A[0])} ${f3(A[1])}Z`;
}
