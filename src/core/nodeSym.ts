// Simetria opcional para edição de nós Bézier (horizontal X ou vertical Y).
// Nunca é imposta: quando desligada ('none'), a edição vetorial mantém o comportamento original.
import type { PathData } from './types';
import { removeNode, setNodeType, splitSeg } from '../engine/geom';

export type NodeSym = 'none' | 'x' | 'y';

const r2 = (v: number) => Math.round(v * 100) / 100 + 0;

/** Centro da caixa envolvente dos nós ao longo do eixo escolhido. */
export function pathAxis(pd: PathData, axis: 'x' | 'y'): number {
  if (!pd.n.length) return 0;
  let lo = Infinity, hi = -Infinity;
  for (const q of pd.n) {
    const v = axis === 'x' ? q.x : q.y;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return (lo + hi) / 2;
}

function axisSpan(pd: PathData, axis: 'x' | 'y'): number {
  if (pd.n.length < 2) return 0;
  let lo = Infinity, hi = -Infinity;
  for (const q of pd.n) {
    const v = axis === 'x' ? q.x : q.y;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return hi - lo;
}

/** Encontra o nó espelhado correspondente a `idx` em relação a `center`, ou -1 se não houver par simétrico. */
export function mirrorPartner(pd: PathData, idx: number, axis: 'x' | 'y', center: number, tol?: number): number {
  const p = pd.n[idx];
  if (!p) return -1;
  const tx = axis === 'x' ? 2 * center - p.x : p.x;
  const ty = axis === 'y' ? 2 * center - p.y : p.y;
  // Nó sobre o próprio eixo de simetria não tem par distinto.
  if (Math.hypot(tx - p.x, ty - p.y) < 1.5) return -1;
  const limit = tol ?? Math.max(4, axisSpan(pd, axis) * 0.08);
  let best = -1, bestD = limit;
  for (let j = 0; j < pd.n.length; j++) {
    if (j === idx) continue;
    const q = pd.n[j];
    const d = Math.hypot(q.x - tx, q.y - ty);
    if (d < bestD) { bestD = d; best = j; }
  }
  return best;
}

/** Espelha o movimento de nós já aplicados em `pd` (comparando com `pd0`). */
export function applyNodeDragSym(pd: PathData, pd0: PathData, moved: number[], axis: NodeSym, center: number): PathData {
  if (axis === 'none' || !moved.length || pd.n.length !== pd0.n.length) return pd;
  const movedSet = new Set(moved);
  const out = pd.n.map((q) => ({ ...q }));
  for (const i of moved) {
    const j = mirrorPartner(pd0, i, axis, center);
    if (j < 0 || movedSet.has(j)) continue;
    const dx = pd.n[i].x - pd0.n[i].x;
    const dy = pd.n[i].y - pd0.n[i].y;
    out[j] = {
      ...out[j],
      x: r2(pd0.n[j].x + (axis === 'x' ? -dx : dx)),
      y: r2(pd0.n[j].y + (axis === 'y' ? -dy : dy)),
    };
  }
  return { closed: pd.closed, n: out };
}

/** Espelha o ajuste de uma alça Bézier no nó par (ou na alça oposta se o nó estiver no eixo). */
export function applyHandleDragSym(pd: PathData, pd0: PathData, idx: number, handle: 'in' | 'out', axis: NodeSym, center: number): PathData {
  if (axis === 'none' || pd.n.length !== pd0.n.length) return pd;
  const p0 = pd0.n[idx], p1 = pd.n[idx];
  if (!p0 || !p1) return pd;
  const out = pd.n.map((q) => ({ ...q }));
  const mx = (v: number) => (axis === 'x' ? -v : v);
  const my = (v: number) => (axis === 'y' ? -v : v);
  const j = mirrorPartner(pd0, idx, axis, center);
  if (j < 0) {
    // Nó em cima do eixo: espelha a alça na outra ponta do mesmo nó
    const distAxis = Math.abs((axis === 'x' ? p0.x : p0.y) - center);
    if (distAxis < 2.5) {
      const q = { ...out[idx] };
      if (handle === 'in') { q.ox = r2(mx(q.ix)); q.oy = r2(my(q.iy)); }
      else { q.ix = r2(mx(q.ox)); q.iy = r2(my(q.oy)); }
      out[idx] = q;
    }
    return { closed: pd.closed, n: out };
  }
  // Numa forma espelhada o contorno percorre o lado oposto em sentido inverso: in ↔ out
  const q = { ...out[j] };
  q.t = p1.t;
  q.ix = r2(mx(p1.ox));
  q.iy = r2(my(p1.oy));
  q.ox = r2(mx(p1.ix));
  q.oy = r2(my(p1.iy));
  out[j] = q;
  return { closed: pd.closed, n: out };
}

/** Aplica tipo de nó (canto/suave/simétrico) aos nós selecionados e respetivos pares espelhados. */
export function applyNodeTypeSym(pd: PathData, idxs: number[], ty: 'c' | 's' | 'y', axis: NodeSym, fixedCenter?: number): PathData {
  const all = new Set(idxs);
  if (axis !== 'none') {
    const c = fixedCenter ?? pathAxis(pd, axis);
    for (const i of idxs) {
      const j = mirrorPartner(pd, i, axis, c);
      if (j >= 0) all.add(j);
    }
  }
  let q = pd;
  for (const i of all) q = setNodeType(q, i, ty);
  return q;
}

/** Insere um nó no segmento e, com simetria ativa, também no segmento espelhado. */
export function applySplitSegSym(pd: PathData, seg: number, t: number, axis: NodeSym, fixedCenter?: number): { pd: PathData; sel: number[] } {
  if (axis === 'none') return { pd: splitSeg(pd, seg, t), sel: [seg + 1] };
  const n = pd.n.length, c = fixedCenter ?? pathAxis(pd, axis);
  const a = seg, b = (seg + 1) % n;
  const pa = mirrorPartner(pd, a, axis, c), pb = mirrorPartner(pd, b, axis, c);
  // Procura segmento espelhado (normalmente pb -> pa em contorno fechado)
  let mSeg = -1, mT = 1 - t;
  const segCount = pd.closed ? n : n - 1;
  if (pa >= 0 && pb >= 0) {
    for (let s = 0; s < segCount; s++) {
      if (s === seg) continue;
      const sa = s, sb = (s + 1) % n;
      if (sa === pb && sb === pa) { mSeg = s; mT = 1 - t; break; }
      if (sa === pa && sb === pb) { mSeg = s; mT = t; break; }
    }
  }
  if (mSeg < 0) return { pd: splitSeg(pd, seg, t), sel: [seg + 1] };
  // Divide primeiro o segmento de índice maior para não deslocar o índice do outro
  if (mSeg > seg) {
    let q = splitSeg(pd, mSeg, mT);
    q = splitSeg(q, seg, t);
    return { pd: q, sel: [seg + 1, mSeg + 2] };
  }
  let q = splitSeg(pd, seg, t);
  q = splitSeg(q, mSeg, mT);
  return { pd: q, sel: [mSeg + 1, seg + 2] };
}

/** Remove nós selecionados e respetivos pares espelhados, preservando o mínimo de nós. */
export function applyRemoveNodesSym(pd: PathData, idxs: number[], axis: NodeSym, fixedCenter?: number): PathData {
  const all = new Set(idxs);
  if (axis !== 'none') {
    const c = fixedCenter ?? pathAxis(pd, axis);
    for (const i of idxs) {
      const j = mirrorPartner(pd, i, axis, c);
      if (j >= 0) all.add(j);
    }
  }
  const min = pd.closed ? 3 : 2;
  let q = pd;
  for (const i of [...all].sort((a, b) => b - a)) {
    if (q.n.length <= min) break;
    q = removeNode(q, i);
  }
  return q;
}
