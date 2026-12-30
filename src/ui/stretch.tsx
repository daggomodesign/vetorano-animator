// Cantos de extensão: com uma ferramenta de desenho na mão, os pontos nos cantos da área esticam as linhas do desenho
// acabado de fazer. Muda a geometria (nós, largura, altura), não a escala: o traço mantém a espessura. O canto oposto
// fica preso. Num caminho aberto, as duas pontas também continuam a linha com a Caneta.
import type { Evald, PathData, R, Shot } from '../core/types';
import { hasInside } from '../engine/scene';
import { corners, localBox, type Box } from '../engine/bounds';
import { ap, apv, localMat, recenterPath } from '../engine/geom';
import { isPin, limbParts, limbRoot } from '../core/joints';
import { objOf, setPath } from '../core/ops';
import { patchOf, type Pt } from '../core/shapes';

export const DRAWING = new Set(['pen', 'brush', 'ink', 'line', 'rect', 'ellipse', 'polygon', 'star']);
/** Só o próprio desenho: o que estiver unido a ele não entra na medida. */
export const ownBox = (r: R): Box | null => localBox({ ...r, kids: [] });
/** Formas cuja geometria se estica; as outras (texto, imagem, estrela, grupo) mudam de tamanho por inteiro. */
export const stretchy = (sh: Shot, r: R) => ['path', 'rect', 'ellipse'].includes(r.o.type) && limbParts(sh, limbRoot(sh, r.o.id) ?? r.o).length < 2;
/** Dá para continuar a linha a partir das pontas? */
export const extendable = (sh: Shot, r: R) => r.o.type === 'path' && !r.o.d.path.closed && r.o.d.path.n.length > 1 && !hasInside(r) && !sh.tracks[r.o.id]?.shape && stretchy(sh, r);

/** Continuar com a Caneta: também num traço com preenchimento. As linhas divididas por uma dobra ficam de fora, para não a desfazer. */
export const continuable = (sh: Shot, r: R) => r.o.type === 'path' && !r.o.d.path.closed && r.o.d.path.n.length > 1 && !r.o.d.sub?.length && !sh.tracks[r.o.id]?.shape && !r.def && stretchy(sh, r);

export interface Stretch { id: string; r: R; box: Box; /** 0 nw · 1 ne · 2 se · 3 sw */ corner: number }
/** Aplica a extensão medida em `k` (1 = como estava) a partir do estado guardado em `s`. */
export function stretch(sh: Shot, frame: number, s: Stretch, kx: number, ky: number, noAnim = false) {
  const o = objOf(sh, s.id)!, p = s.r.p, b = s.box, ax = s.corner === 0 || s.corner === 3 ? b.x1 : b.x0, ay = s.corner < 2 ? b.y1 : b.y0, X = (x: number) => ax + (x - ax) * kx, Y = (y: number) => ay + (y - ay) * ky;
  if (o.type === 'path') {
    const go = (pd: PathData): PathData => ({ ...pd, n: pd.n.map((q) => ({ ...q, x: X(q.x), y: Y(q.y), ix: q.ix * kx, iy: q.iy * ky, ox: q.ox * kx, oy: q.oy * ky })) });
    setPath(sh, s.id, go(p.shape ?? s.r.o.d.path), frame, noAnim); if (s.r.o.d.sub) o.d.sub = s.r.o.d.sub.map(go); return;
  }
  const w = (b.x1 - b.x0) * Math.abs(kx), h = (b.y1 - b.y0) * Math.abs(ky), d = apv(localMat({ ...p, x: 0, y: 0, px: 0, py: 0 }), (X(b.x0) + X(b.x1)) / 2, (Y(b.y0) + Y(b.y1)) / 2);
  Object.assign(o.p, o.type === 'rect' ? { w: Math.max(1, w), h: Math.max(1, h) } : { rx: Math.max(0.5, w / 2), ry: Math.max(0.5, h / 2) }, { x: p.x + d[0], y: p.y + d[1] });
}
/** No fim, o centro do caminho volta a ser o centro de giro, a não ser que alguém dependa dele. */
export function recenter(sh: Shot, id: string) {
  const o = objOf(sh, id); if (!o || o.type !== 'path' || o.p.px || o.p.py || isPin(sh, o) || o.d.sub?.length || sh.tracks[id]?.shape || sh.objects.some((k) => k.parent === id)) return;
  const { path, cx, cy } = recenterPath(o.d.path), d = apv(localMat({ ...o.p, px: 0, py: 0 }), cx, cy); o.d.path = path;
  for (const [k, v] of [['x', d[0]], ['y', d[1]]] as const) { o.p[k] += v; for (const q of sh.tracks[id]?.[k]?.k ?? []) if (typeof q.v === 'number') q.v += v; }
}

/** Pontos no palco: cantos afastados da área, para não se confundirem com os nós do desenho, e as pontas livres da linha. */
export function gripsOf(sh: Shot, ev: Evald, id: string, k: number): { box: Box; cs: Pt[]; dots: Pt[]; ends: { p: Pt; out: Pt }[] } | null {
  const r = ev.byId.get(id), box = r && ownBox(r); if (!r || !box) return null;
  const cs = corners(box).map(([x, y]) => ap(r.m, x, y)), mid: Pt = [(cs[0][0] + cs[2][0]) / 2, (cs[0][1] + cs[2][1]) / 2], dots = cs.map(([x, y]): Pt => { const dx = x - mid[0], dy = y - mid[1], l = Math.hypot(dx, dy) || 1; return [x + ((dx / l) * 6 + Math.sign(dx || 1) * 4) * k, y + ((dy / l) * 6 + Math.sign(dy || 1) * 4) * k]; }), ends: { p: Pt; out: Pt }[] = [];
  if (extendable(sh, r)) { const l = patchOf(r)?.poly ?? [], n = l.length; if (n > 1) for (const [a, b] of [[l[0], l[1]], [l[n - 1], l[n - 2]]]) { const d = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; let s = 17; while (s < 44 && dots.some((q) => Math.hypot(q[0] - a[0] - ((a[0] - b[0]) / d) * s * k, q[1] - a[1] - ((a[1] - b[1]) / d) * s * k) < 15 * k)) s += 3; ends.push({ p: a, out: [a[0] + ((a[0] - b[0]) / d) * s * k, a[1] + ((a[1] - b[1]) / d) * s * k] }); } }
  return { box, cs, dots, ends };
}

const D = (pd: Pt[], close: boolean) => 'M' + pd.map((p) => p.map((v) => v.toFixed(2)).join(' ')).join('L') + (close ? 'Z' : '');
/** Pontos e, ao tocar num canto, o que vai mudar: as linhas em destaque, o canto que fica preso e as medidas. */
export function StretchOverlay({ sh, ev, id, k, touch, active, ghost }: { sh: Shot; ev: Evald; id: string; k: number; touch: boolean; active: number | null; ghost: Pt[] | null }) {
  const g = gripsOf(sh, ev, id, k), r = ev.byId.get(id); if (!g || !r) return null;
  const line = active !== null ? patchOf(r) : null, fix = active === null ? null : g.cs[(active + 2) % 4], w = Math.hypot(g.cs[1][0] - g.cs[0][0], g.cs[1][1] - g.cs[0][1]), h = Math.hypot(g.cs[3][0] - g.cs[0][0], g.cs[3][1] - g.cs[0][1]), reach = Math.max(7, Math.min(touch ? 21 : 11, Math.min(w, h) / k / 2 + 9)) * k;
  const far = Math.max(w, h) / k < (touch ? 60 : 34) && active === null; // peça pequena no ecrã: os pontos tapavam-na e roubavam o traço seguinte
  return <g data-stretch={far ? 'far' : ''}>
    <polygon points={g.cs.map((q) => q.join(',')).join(' ')} fill="none" stroke="var(--accent)" strokeOpacity={active === null ? 0.55 : 0.9} strokeWidth={1.1 * k} strokeDasharray={`${4 * k} ${3 * k}`} pointerEvents="none" />
    {ghost && line && <path d={D(ghost, !line.open)} fill="none" stroke="var(--mute)" strokeOpacity=".7" strokeWidth={1.2 * k} strokeDasharray={`${3 * k} ${3 * k}`} pointerEvents="none" />}
    {line && <path d={D(line.poly, !line.open)} fill="none" stroke="var(--accent)" strokeWidth={2.2 * k} strokeLinejoin="round" pointerEvents="none" />}
    {fix && <g pointerEvents="none" data-stretch-fixed=""><rect x={fix[0] - 5 * k} y={fix[1] - 5 * k} width={10 * k} height={10 * k} fill="var(--panel)" stroke="var(--ink)" strokeWidth={1.5 * k} /><path d={`M${fix[0] - 2.4 * k} ${fix[1] - 2.4 * k}l${4.8 * k} ${4.8 * k}M${fix[0] + 2.4 * k} ${fix[1] - 2.4 * k}l${-4.8 * k} ${4.8 * k}`} stroke="var(--ink)" strokeWidth={1.4 * k} /></g>}
    {!far && g.dots.map(([x, y], i) => <g key={i} data-h={`ext:${i}`} className="extDot" style={{ cursor: i % 2 ? 'nesw-resize' : 'nwse-resize' }}><title>Estender</title>
      <circle cx={x} cy={y} r={reach} fill="transparent" />
      <circle cx={x} cy={y} r={(active === i ? 7 : 4.6) * k} fill={active === i ? 'var(--accent)' : 'var(--panel)'} stroke="var(--accent)" strokeWidth={1.8 * k} />
      {active === i && <path d={`M${x} ${y}m${-3.2 * k} ${(i % 2 ? 3.2 : -3.2) * k}l${6.4 * k} ${(i % 2 ? -6.4 : 6.4) * k}`} stroke="#fff" strokeWidth={1.6 * k} strokeLinecap="round" />}
    </g>)}
    {!far && g.ends.map(({ p, out }, i) => <g key={'e' + i} data-h={`end:${i}`} className="extEnd" style={{ cursor: 'copy' }}><title>Continuar a linha</title>
      <path d={`M${p[0]} ${p[1]}L${out[0]} ${out[1]}`} stroke="var(--accent)" strokeWidth={1.4 * k} strokeDasharray={`${2.5 * k} ${2.5 * k}`} pointerEvents="none" />
      <circle cx={out[0]} cy={out[1]} r={(touch ? 18 : 10) * k} fill="transparent" /><circle cx={out[0]} cy={out[1]} r={6.4 * k} fill="var(--accent)" />
      <path d={`M${out[0] - 3 * k} ${out[1]}h${6 * k}M${out[0]} ${out[1] - 3 * k}v${6 * k}`} stroke="#fff" strokeWidth={1.6 * k} strokeLinecap="round" pointerEvents="none" />
    </g>)}
  </g>;
}
