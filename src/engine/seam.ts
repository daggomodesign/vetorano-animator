// União contínua (RC8). Duas peças unidas por uma junta passam a ter um só contorno: a borda do fim da base liga-se à
// borda do início da peça, sem espaço e sem sobreposição. Ao rodar, as peças continuam rígidas — não há nó que mude de
// sítio na perna nem no sapato —; só a junta estica.
//
// Como funciona, em cada quadro, no espaço da base:
//   1. Linha de corte. Em repouso (ângulo do desenho), a direção do membro na junta é a bissetriz entre o eixo da base e o
//      eixo da peça. A linha perpendicular a ela, pela junta, separa as duas peças. A base perde o que passa para lá
//      dessa linha (perto da junta); a peça perde o que fica para cá. Em repouso as duas linhas coincidem: o desenho fica
//      exatamente igual, mas sem a sobreposição das duas pontas.
//   2. Ponte. Quando a peça roda, a linha de corte dela roda com ela. As duas bordas cortadas ligam-se por duas curvas
//      tangentes aos eixos (por fora um arco, por dentro um vinco), que formam a «junta» elástica.
//   3. Um só contorno. Base, ponte e peça unem-se numa forma (polygon-clipping). Se a peça tiver outra cor (perna e
//      sapato), a ponte fica com a cor da base e a peça mantém a sua, cortada; o contorno exterior continua sem saltos.
//
// Nada é gravado no desenho: o resultado vai para `r.def`, como as dobras e a elasticidade. Desligar a união contínua
// (ou Separar) devolve as peças intactas. Peças que são grupos, peças com dobras/pele e juntas a meio de uma peça
// ficam rígidas como antes.
import polygonClipping from 'polygon-clipping';
import type { Mat, PathData, R } from '../core/types';
import { ap, flatten, inv, localMat, mkPath } from './geom';

type V = [number, number];
type Paths = (r: R) => PathData[];
type Ring = V[];
export const seamOf = (o: { d: Record<string, any> }) => o.d.joint?.mode === 'pin' && !!o.d.joint.seam;

const lin = (m: Mat, x: number, y: number): V => [m[0] * x + m[2] * y, m[1] * x + m[3] * y];
const unit = (v: V): V => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1];

/** Contornos de uma peça, achatados, no espaço pedido. Só formas fechadas contam para a união. */
function rings(r: R, paths: Paths, m: Mat | null): Ring[] {
  const out: Ring[] = [];
  for (const pd of r.def ?? paths(r)) { if (!pd.closed || pd.n.length < 2) continue; const f = flatten(pd, 4); if (f.length < 3) continue; out.push(f.map(([x, y]) => (m ? ap(m, x, y) : [x, y]) as V)); }
  return out;
}
const close = (r: Ring): Ring => (r.length && (r[0][0] !== r[r.length - 1][0] || r[0][1] !== r[r.length - 1][1]) ? [...r, r[0]] : r);
/** Retângulo do lado `dir` da linha (J, normal `a`), com meia largura `w` e profundidade `d`. */
function slab(J: V, a: V, w: number, d: number, dir: 1 | -1): Ring {
  const n: V = [-a[1], a[0]], p = (s: number, t: number): V => [J[0] + a[0] * s + n[0] * t, J[1] + a[1] * s + n[1] * t];
  return dir > 0 ? [p(0, -w), p(d, -w), p(d, w), p(0, w), p(0, -w)] : [p(0, -w), p(0, w), p(-d, w), p(-d, -w), p(0, -w)];
}
/** Pontos extremos onde a forma toca a linha de corte (meia largura de cada lado). */
function edge(polys: polygonClipping.MultiPolygon, J: V, a: V, w: number): [V, V] | null {
  const n: V = [-a[1], a[0]]; let lo: V | null = null, hi: V | null = null, tl = Infinity, th = -Infinity;
  for (const poly of polys) for (const ring of poly) for (const q of ring) {
    const x = q[0] - J[0], y = q[1] - J[1], s = x * a[0] + y * a[1], t = x * n[0] + y * n[1];
    if (Math.abs(s) > Math.max(0.5, w * 0.02) || Math.abs(t) > w) continue;
    if (t < tl) { tl = t; lo = [q[0], q[1]]; } if (t > th) { th = t; hi = [q[0], q[1]]; }
  }
  return lo && hi && th - tl > 1e-3 ? [lo, hi] : null;
}
function curve(p0: V, t0: V, p1: V, t1: V, out: Ring) {
  const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) * 0.42, c0: V = [p0[0] + t0[0] * L, p0[1] + t0[1] * L], c1: V = [p1[0] - t1[0] * L, p1[1] - t1[1] * L];
  for (let i = 1; i < 12; i++) { const u = i / 12, v = 1 - u; out.push([v * v * v * p0[0] + 3 * v * v * u * c0[0] + 3 * v * u * u * c1[0] + u * u * u * p1[0], v * v * v * p0[1] + 3 * v * v * u * c0[1] + 3 * v * u * u * c1[1] + u * u * u * p1[1]]); }
}
const toPaths = (mp: polygonClipping.MultiPolygon, back: Mat | null): PathData[] => mp.flatMap((poly) => poly.map((ring) => mkPath(ring.slice(0, -1).map(([x, y]) => (back ? ap(back, x, y) : [x, y]) as V), true)));

interface Rest { a: V; w: number; db: number; dc: number; /** recuo do corte em cada peça: onde ela já tem a largura toda (pontas arredondadas não fazem «cintura») */ g: number }
const cache = new Map<string, { key: string; rest: Rest | null }>();
const last = new Map<string, { key: string; base: PathData[]; kid: PathData[] }>();

/** Medidas em repouso: direção do corte, meia largura na junta e quanto cortar de cada lado. */
function measure(P: R, c: R, paths: Paths): Rest | null {
  const J: V = [c.p.x || 0, c.p.y || 0], still = localMat({ ...c.p, rotation: Number(c.o.d.joint.r0) || 0 });
  const pb = rings(P, paths, null).flat(), pc = rings(c, paths, still).flat(); if (pb.length < 3 || pc.length < 3) return null;
  const mid = (p: V[]): V => { let x = 0, y = 0; for (const q of p) { x += q[0]; y += q[1]; } return [x / p.length - J[0], y / p.length - J[1]]; };
  const gb = mid(pb), gc = mid(pc); if (Math.hypot(...gb) < 1e-6 || Math.hypot(...gc) < 1e-6) return null;
  const u = unit(gc), v = unit([-gb[0], -gb[1]]); if (dot(u, v) < -0.3) return null; // junta a meio de uma peça: nada a ligar
  const a = unit([u[0] + v[0], u[1] + v[1]]), n: V = [-a[1], a[0]];
  // Meia largura: a maior das duas peças perto da junta.
  let w = 0, fb = 0, fc = 0; const near = (p: V[], keep: (s: number) => boolean) => { let reach = 0; for (const q of p) { const s = (q[0] - J[0]) * a[0] + (q[1] - J[1]) * a[1]; reach = Math.max(reach, Math.abs(s)); } const band = reach * 0.18; for (const q of p) { const x = q[0] - J[0], y = q[1] - J[1], s = x * a[0] + y * a[1]; if (Math.abs(s) < band && keep(s)) w = Math.max(w, Math.abs(x * n[0] + y * n[1])); } };
  near(pb, () => true); near(pc, () => true); if (!(w > 0)) return null;
  for (const q of pb) fb = Math.max(fb, (q[0] - J[0]) * a[0] + (q[1] - J[1]) * a[1]);
  for (const q of pc) fc = Math.max(fc, -((q[0] - J[0]) * a[0] + (q[1] - J[1]) * a[1]));
  // Só se corta a ponta que passa da junta, nunca mais do que 2,5 larguras (o resto da peça fica intacto).
  // Recuo: até onde as pontas se estreitam (cantos arredondados), medido nas duas peças; nunca mais de 40 % de cada uma.
  const reachB = Math.max(...pb.map((q) => -((q[0] - J[0]) * a[0] + (q[1] - J[1]) * a[1]))), reachC = Math.max(...pc.map((q) => (q[0] - J[0]) * a[0] + (q[1] - J[1]) * a[1]));
  const widthAt = (p: V[], s0: number) => { let m = 0; for (const q of p) { const x = q[0] - J[0], y = q[1] - J[1], s = x * a[0] + y * a[1]; if (Math.abs(s - s0) < w * 0.08) m = Math.max(m, Math.abs(x * n[0] + y * n[1])); } return m; };
  let g = 0; for (let i = 1; i <= 12; i++) { const x = (w * 1.2 * i) / 12; g = x; if (widthAt(pb, -x) >= w * 0.94 && widthAt(pc, x) >= w * 0.94) break; }
  g = Math.min(g, reachB * 0.4, reachC * 0.4);
  return { a, w: w * 1.15, db: Math.min(Math.max(fb, 0) + 1, w * 2.5) + g, dc: Math.min(Math.max(fc, 0) + 1, w * 2.5) + g, g };
}

const shapeKey = (r: R) => { const p = r.p; return `${r.o.type}:${r.o.type === 'path' ? (p.shape ?? r.o.d.path)?.n?.length + ':' + JSON.stringify((p.shape ?? r.o.d.path)?.n?.[0] ?? '') : [p.w, p.h, p.r, p.rx, p.ry, p.radius, p.sides, p.points, p.inner].join()}:${r.def ? r.def.length : ''}`; };

/** Aplica as uniões contínuas do quadro. Chamado depois das matrizes, do IK e das uniões elásticas. */
export function seamJoins(byId: Map<string, R>, paths: Paths, can: (t: string) => boolean) {
  for (const c of byId.values()) {
    if (!seamOf(c.o) || !c.o.parent || !c.o.visible) continue;
    const P = byId.get(c.o.parent); if (!P || !P.o.visible || !can(P.o.type) || !can(c.o.type) || P.skin || c.skin) continue;
    const restKey = `${P.o.id}|${shapeKey(P)}|${shapeKey(c)}|${c.p.x},${c.p.y},${c.p.px || 0},${c.p.py || 0},${c.p.scaleX},${c.p.scaleY}|${c.o.d.joint.r0 || 0}`;
    let hit = cache.get(c.o.id); if (hit?.key !== restKey) { hit = { key: restKey, rest: measure(P, c, paths) }; if (cache.size > 600) cache.clear(); cache.set(c.o.id, hit); }
    const q = hit.rest; if (!q) continue;
    const same = P.p.fill === c.p.fill && (P.o.d.paint?.k ?? 'solid') === (c.o.d.paint?.k ?? 'solid') && (c.p.opacity ?? 1) === 1 && (P.p.opacity ?? 1) === 1;
    const frameKey = `${restKey}|${(c.p.rotation || 0).toFixed(2)}|${same}|${P.def ? 'd' : ''}`;
    const was = last.get(c.o.id); if (was?.key === frameKey) { P.def = was.base; c.def = was.kid; continue; }
    try {
      const J: V = [c.p.x || 0, c.p.y || 0], still = localMat({ ...c.p, rotation: Number(c.o.d.joint.r0) || 0 }), now = c.lm;
      // direção do corte da peça, já rodada com ela
      const back = inv(still), ac = unit(lin(now, ...lin(back, q.a[0], q.a[1])));
      const base = rings(P, paths, null).map(close), kid = rings(c, paths, now).map(close);
      const Jb: V = [J[0] - q.a[0] * q.g, J[1] - q.a[1] * q.g], Jc: V = [J[0] + ac[0] * q.g, J[1] + ac[1] * q.g];
      const bCut = polygonClipping.difference(base.map((r) => [r]) as any, [slab(Jb, q.a, q.w, q.db, 1)]);
      const cCut = polygonClipping.difference(kid.map((r) => [r]) as any, [slab(Jc, ac, q.w, q.dc, -1)]);
      const eb = edge(bCut, Jb, q.a, q.w), ec = edge(cCut, Jc, ac, q.w); if (!eb || !ec) continue;
      // Ponte: borda da base → curva → borda da peça → curva → de volta. Tangentes ao eixo de cada lado.
      const bridge: Ring = [eb[0]]; curve(eb[0], q.a, ec[0], ac, bridge); bridge.push(ec[0], ec[1]); curve(ec[1], [-ac[0], -ac[1]], eb[1], [-q.a[0], -q.a[1]], bridge); bridge.push(eb[1], eb[0]);
      const body = polygonClipping.union(bCut, [bridge] as any, ...(same ? [cCut] : []));
      const out = { key: frameKey, base: toPaths(body, null), kid: same ? [] : toPaths(cCut, inv(now)) };
      last.set(c.o.id, out); if (last.size > 600) last.clear();
      P.def = out.base; c.def = out.kid;
    } catch { /* geometria degenerada: as peças ficam como estão */ }
  }
}
