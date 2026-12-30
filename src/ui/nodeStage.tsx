// Nós no palco. Trabalha-se sobre a forma como ela está — dobrada, se estiver dobrada — e um só elemento desenha todas as
// marcas: um traço a lápis com 200 nós deixava de caber em 60 quadros por segundo com um elemento por nó.
import type { PathData, R } from '../core/types';
import { seenAt, seenSegment, shownOf } from '../core/shown';
import { ap } from '../engine/geom';
import { clamp } from '../core/util';

const toD = (pd: PathData, m: R['m']) => {
  const f = (x: number, y: number) => { const q = ap(m, x, y); return `${q[0].toFixed(1)} ${q[1].toFixed(1)}`; }, n = pd.n, c = pd.closed ? n.length : n.length - 1; if (!n.length) return '';
  let d = 'M' + f(n[0].x, n[0].y); for (let i = 0; i < c; i++) { const a = n[i], b = n[(i + 1) % n.length]; d += `C${f(a.x + a.ox, a.y + a.oy)} ${f(b.x + b.ix, b.y + b.iy)} ${f(b.x, b.y)}`; } return d + (pd.closed ? 'Z' : '');
};
/** Distância média entre nós vizinhos, em píxeis de ecrã. */
export function nodeGap(r: R, zoom: number): number {
  const n = shownOf(r) ? (r.p.shape ?? r.o.d.path as PathData).n : []; if (n.length < 2) return 1e6; let len = 0, was = seenAt(r, 0, n[0].x, n[0].y);
  for (let i = 1; i < n.length; i++) { const q = seenAt(r, i, n[i].x, n[i].y); len += Math.hypot(q[0] - was[0], q[1] - was[1]); was = q; } return (len / (n.length - 1)) * zoom;
}
/** Com os nós a menos disto uns dos outros, nenhum dedo acerta num só: pede-se para aproximar em vez de adivinhar. */
export const NODE_NEAR = 11;
/** Alcance do dedo (ou do mouse) à volta de um nó, em píxeis: nunca invade o nó vizinho. */
export const nodeReach = (gap: number, touch: boolean) => (gap < NODE_NEAR ? 0 : clamp(gap * 0.46, 7, touch ? 18 : 9));

export function NodeOverlay({ r, k, zoom, picked, target, near, sym = 'none' }: { r: R; k: number; zoom: number; picked: number[]; /** nó ou alça em arrasto */ target?: string | null; near?: { seg: number; t: number } | null; sym?: 'none' | 'x' | 'y' }) {
  const s = shownOf(r); if (!s) return null; const n: PathData['n'] = (r.p.shape ?? r.o.d.path).n, gap = nodeGap(r, zoom), u = clamp(gap / 110, 0.32, 1), far = gap < NODE_NEAR, on = new Set(picked), ink = (r.p.strokeWidth || 0) * Math.sqrt(Math.abs(r.m[0] * r.m[3] - r.m[1] * r.m[2])) * zoom, drag = !!target;
  const mark = (i: number, z: number) => { const [x, y] = seenAt(r, i, n[i].x, n[i].y); return n[i].t === 'c' ? `M${x - z} ${y - z}h${2 * z}v${2 * z}h${-2 * z}z` : `M${x - z * 1.12} ${y}a${z * 1.12} ${z * 1.12} 0 1 0 ${z * 2.24} 0a${z * 1.12} ${z * 1.12} 0 1 0 ${-z * 2.24} 0z`; };
  let all = ''; if (!far) for (let i = 0; i < n.length; i++) if (!on.has(i)) all += mark(i, 5.4 * u * k);
  const arms = drag ? picked.slice(0, 1) : picked.length ? picked : u > 0.62 && n.length <= 24 && !far ? n.map((_, i) => i) : [], hit = near ? seenSegment(r, near.seg, near.t) : null;
  let symLine: [[number, number], [number, number]] | null = null;
  if (sym !== 'none' && n.length >= 2) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const q of n) { if (q.x < x0) x0 = q.x; if (q.x > x1) x1 = q.x; if (q.y < y0) y0 = q.y; if (q.y > y1) y1 = q.y; }
    const pad = Math.max(18, Math.max(x1 - x0, y1 - y0) * 0.16);
    symLine = sym === 'x'
      ? [ap(r.m, (x0 + x1) / 2, y0 - pad), ap(r.m, (x0 + x1) / 2, y1 + pad)]
      : [ap(r.m, x0 - pad, (y0 + y1) / 2), ap(r.m, x1 + pad, (y0 + y1) / 2)];
  }
  return <g data-nodes={far ? 'far' : ''}>
    {symLine && <line data-node-sym={sym} x1={symLine[0][0]} y1={symLine[0][1]} x2={symLine[1][0]} y2={symLine[1][1]} stroke="var(--c-cam)" strokeWidth={1.4 * k} strokeDasharray={`${5 * k} ${4 * k}`} opacity={0.78} pointerEvents="none" />}
    {/* O guia nunca esconde a cor real: com contorno visível, só aparece quando o traço é largo o bastante para o conter. */}
    {(ink === 0 || ink >= 7) && <path data-node-guide="" d={toD(s.pd, r.m)} fill="none" stroke="var(--accent)" strokeWidth={(ink ? 1.2 : Math.max(0.6, 1.2 * u)) * k} strokeOpacity={ink ? 1 : 0.45 + 0.55 * u} pointerEvents="none" />}
    {hit && <g data-segment-target="" pointerEvents="none"><path d={toD(hit.d, r.m)} fill="none" stroke="white" strokeWidth={5 * k} /><path d={toD(hit.d, r.m)} fill="none" stroke="var(--accent)" strokeWidth={3 * k} />{(([x, y]) => <circle cx={x} cy={y} r={5 * k} fill="var(--accent)" stroke="white" strokeWidth={1.6 * k} />)(ap(r.m, hit.at[0], hit.at[1]))}</g>}
    {all && <path data-node-marks={n.length} d={all} fill="#fff" stroke="var(--accent)" strokeWidth={1.4 * u * k} opacity={drag ? 0.45 : 1} pointerEvents="none" />}
    {arms.map((i) => { const q = n[i]; if (!q) return null; const P = seenAt(r, i, q.x, q.y); return ([['hin', q.ix, q.iy], ['hout', q.ox, q.oy]] as const).map(([w, hx, hy]) => { if (!hx && !hy) return null; const H = seenAt(r, i, q.x + hx, q.y + hy), hot = target === `${w}:${i}`; return <g key={w + i} pointerEvents="none"><line x1={P[0]} y1={P[1]} x2={H[0]} y2={H[1]} stroke="var(--accent)" strokeWidth={(hot ? 2 : 1) * k} />{hot && <circle cx={H[0]} cy={H[1]} r={13 * k} fill="var(--accent)" opacity=".18" />}<circle data-handle={`${w}:${i}`} cx={H[0]} cy={H[1]} r={5.2 * Math.max(u, 0.7) * k} fill={hot ? 'var(--accent)' : '#fff'} stroke="var(--accent)" strokeWidth={1.4 * k} /></g>; }); })}
    {picked.map((i) => { if (!n[i]) return null; const P = seenAt(r, i, n[i].x, n[i].y); return <g key={i} pointerEvents="none" data-node={i}>{target === `node:${i}` && <circle cx={P[0]} cy={P[1]} r={15 * k} fill="var(--accent)" opacity=".18" />}<path d={mark(i, 5.4 * Math.max(u, 0.74) * k)} fill="var(--accent)" stroke="#fff" strokeWidth={1.2 * k} /></g>; })}
  </g>;
}
