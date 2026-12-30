// Moldura da seleção. Mover é o gesto mais comum, por isso manda no desenho inteiro: as alças ficam do lado de fora e só
// existem quando a peça tem tamanho no ecrã para elas serem úteis. De longe vê-se só o contorno, e arrastar move.
import type { Pt } from '../core/shapes';

export interface Grip { h: string; kind: 'corner' | 'edge' | 'turn'; x: number; y: number; cursor: string }
const unit = (a: Pt, b: Pt): Pt | null => { const x = b[0] - a[0], y = b[1] - a[1], l = Math.hypot(x, y); return l > 1e-6 ? [x / l, y / l] : null; };
/** Eixos e medidas da moldura em píxeis de ecrã (também para uma linha direita, sem altura). */
function frame(cs: Pt[], k: number) {
  let u = unit(cs[0], cs[1]), v = unit(cs[0], cs[3]); if (!u && !v) { u = [1, 0]; v = [0, 1]; } else if (!u) u = [v![1], -v![0]]; else if (!v) v = [-u[1], u[0]];
  return { u: u!, v: v!, w: Math.hypot(cs[1][0] - cs[0][0], cs[1][1] - cs[0][1]) / k, h: Math.hypot(cs[3][0] - cs[0][0], cs[3][1] - cs[0][1]) / k };
}
/** Que alças mostrar. `one`: um só objeto (tem lados e cantos próprios); em conjunto só há tamanho e giro. */
export function selectionGrips(cs: Pt[], k: number, touch: boolean, one: boolean): Grip[] {
  const { u, v, w, h } = frame(cs, k), big = Math.max(w, h), small = Math.min(w, h), tiny = big < (touch ? 92 : 56); if (big < (touch ? 40 : 26)) return [];
  const thin = small < (touch ? 40 : 20), out = (touch ? (thin ? 14 : 10) : 4) * k, put = (p: Pt, a: number, b: number): Pt => [p[0] + (u[0] * a + v[0] * b) * out, p[1] + (u[1] * a + v[1] * b) * out], mid = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], l: Grip[] = [];
  const add = (h: string, kind: Grip['kind'], p: Pt, cursor: string) => l.push({ h, kind, x: p[0], y: p[1], cursor });
  if (tiny) { /* peça pequena: só o giro, que fica fora dela; o resto do espaço é para a mover */ } else if (one) {
    ([['nw', -1, -1], ['ne', 1, -1], ['se', 1, 1], ['sw', -1, 1]] as const).forEach(([n, a, b], i) => { if (!thin || n === 'se') add('sc:' + n, 'corner', put(cs[i], a, b), i % 2 ? 'nesw-resize' : 'nwse-resize'); });
    const side = touch ? 124 : 64; if (h > side) { add('sc:e', 'edge', put(mid(cs[1], cs[2]), 1, 0), 'ew-resize'); add('sc:w', 'edge', put(mid(cs[3], cs[0]), -1, 0), 'ew-resize'); } if (w > side) { add('sc:n', 'edge', put(mid(cs[0], cs[1]), 0, -1), 'ns-resize'); add('sc:s', 'edge', put(mid(cs[2], cs[3]), 0, 1), 'ns-resize'); }
  } else add('msc:0', 'corner', put(cs[2], 1, 1), 'nwse-resize');
  { const t = mid(cs[0], cs[1]), d = (touch ? 28 : 24) * k; add(one ? 'rot:0' : 'mrot:0', 'turn', [t[0] - v[0] * d, t[1] - v[1] * d], 'grab'); }
  return l;
}
/** Alça debaixo do dedo. Dentro da moldura o toque é do desenho; `art`: o dedo está em cima da própria peça. */
export function pickGrip(l: Grip[], cs: Pt[], x: number, y: number, k: number, art: boolean, reach = { any: 24, turn: 24, art: 13 }): string {
  if (!l.length) return ''; const { u, v, w, h } = frame(cs, k), dx = (x - cs[0][0]) / k, dy = (y - cs[0][1]) / k, det = u[0] * v[1] - u[1] * v[0], ok = Math.abs(det) > 0.05, a = ok ? (dx * v[1] - dy * v[0]) / det : dx * u[0] + dy * u[1], b = ok ? (dy * u[0] - dx * u[1]) / det : dx * v[0] + dy * v[1], /* eixos oblíquos: numa peça inclinada, projetar trocava o lado de fora pelo de dentro */ m = Math.min(9, Math.min(w, h) * 0.18);
  if (a > m && a < w - m && b > m && b < h - m) return ''; let best = '', d = 1; for (const g of l) { const max = art ? reach.art : g.kind === 'turn' ? reach.turn : reach.any, e = Math.hypot(g.x - x, g.y - y) / k / max; if (e < d) { d = e; best = g.h; } } return best; // medido em relação ao alcance de cada alça: o giro chama de mais longe
}
export function SelectionFrame({ cs, grips, k, touch, dash }: { cs: Pt[]; grips: Grip[]; k: number; touch: boolean; dash?: boolean }) {
  const { w, h } = frame(cs, k), far = Math.max(w, h) < (touch ? 92 : 56), s = (touch ? 8.5 : 7.5) * k, turn = grips.find((g) => g.kind === 'turn'), t: Pt = [(cs[0][0] + cs[1][0]) / 2, (cs[0][1] + cs[1][1]) / 2], pts = cs.map((q) => q.join(',')).join(' ');
  return <g data-selection={far ? 'far' : ''}>
    {/* contorno claro por baixo: vê-se sobre qualquer cor sem precisar de ser grosso */}
    <polygon points={pts} fill="none" stroke="#fff" strokeOpacity=".65" strokeWidth={(far ? 2.0 : 2.5) * k} pointerEvents="none" />
    <polygon points={pts} fill="none" stroke="var(--accent)" strokeOpacity=".92" strokeWidth={(far ? 1.0 : 1.25) * k} strokeDasharray={dash ? `${5 * k} ${3 * k}` : undefined} pointerEvents="none" />
    {turn && <line x1={t[0]} y1={t[1]} x2={turn.x} y2={turn.y} stroke="var(--accent)" strokeOpacity=".8" strokeWidth={k} pointerEvents="none" />}
    {grips.map((g) => g.kind === 'turn' ? <g key={g.h} data-h={g.h} style={{ cursor: g.cursor }}><circle cx={g.x} cy={g.y} r={(touch ? 7.8 : 6.4) * k} fill="#fff" fillOpacity=".92" stroke="var(--accent)" strokeWidth={1.35 * k} /><path d={`M${g.x - 3.0 * k} ${g.y + 1.0 * k}a${3.1 * k} ${3.1 * k} 0 1 1 ${2.1 * k} ${2.0 * k}m${-3.4 * k} ${-0.2 * k}l${1.3 * k} ${-1.8 * k}`} fill="none" stroke="var(--accent)" strokeWidth={1.2 * k} strokeLinecap="round" strokeLinejoin="round" pointerEvents="none" /></g>
      : <rect key={g.h} data-h={g.h} rx={1.4 * k} x={g.x - (g.kind === 'edge' ? s * 0.28 : s / 2)} y={g.y - (g.kind === 'edge' ? s * 0.28 : s / 2)} width={g.kind === 'edge' ? s * 0.56 : s} height={g.kind === 'edge' ? s * 0.56 : s} fill={g.kind === 'edge' ? 'var(--accent)' : '#fff'} fillOpacity=".92" stroke={g.kind === 'edge' ? '#fff' : 'var(--accent)'} strokeWidth={(g.kind === 'edge' ? 0.9 : 1.3) * k} style={{ cursor: g.cursor }} />)}
  </g>;
}
