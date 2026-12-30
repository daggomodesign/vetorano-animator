import { pathOf } from '../core/ops';
import { seenAt, shownOf } from '../core/shown';
import type { Evald } from '../core/types';
import { worldAABB } from '../engine/bounds';
import { closestOnPath, transformPath } from '../engine/geom';

type Point = { x: number; y: number };
type Hit = { kind: 'node'|'hin'|'hout'; index: number; x: number; y: number };
export function editable(ev: Evald, id: string) {
  let ob = ev.byId.get(id);
  if (!ob) return false;
  while (ob) {
    if (!ob.o.visible || ob.o.locked || (ob.p.opacity ?? 1) <= 0.001) return false;
    ob = ob.o.parent ? ev.byId.get(ob.o.parent) : undefined;
  }
  return true;
}

/** Nó ou alça debaixo do dedo, onde eles se veem: sobre a forma dobrada, se estiver dobrada. */
export function nodeTarget(ev: Evald, id: string, selection: number[], point: Point, radius: number) {
  const r = ev.byId.get(id), pd = r && pathOf(ev, id);
  if (!r || !pd || !editable(ev,id)) return undefined;
  let best: (Hit & { score: number }) | undefined;
  const check = (kind: Hit['kind'], index: number, xx: number, yy: number) => {
    const [x,y] = seenAt(r,index,xx,yy), d = Math.hypot(x-point.x,y-point.y);
    if (d > radius) return;
    // Stable ties prefer a node, then the lowest index. The closest tip still wins.
    const score = d + (kind === 'node' ? 0 : radius*.09) - (selection.includes(index) ? radius*.04 : 0);
    if (!best || score < best.score) best = {kind,index,x,y,score};
  };
  pd.n.forEach((n,i)=> {
    check('node',i,n.x,n.y);
    if (!selection.length || selection.includes(i)) {
      if (n.ix || n.iy) check('hin',i,n.x+n.ix,n.y+n.iy);
      if (n.ox || n.oy) check('hout',i,n.x+n.ox,n.y+n.oy);
    }
  });
  return best as Hit | undefined;
}

export type SegmentHit = { id: string; seg: number; t: number; x: number; y: number; d: number };
export function segmentTarget(ev: Evald, point: Point, radius: number, selected?: string, filter = (_id: string) => true): SegmentHit | undefined {
  let best: SegmentHit | undefined;
  const check = (id: string) => {
    const r = ev.byId.get(id);
    if (!r || !['rect','ellipse','path','star','polygon'].includes(r.o.type) || !editable(ev,id) || !filter(id)) return;
    const b = worldAABB(r);
    if (!b || point.x < b.x0-radius || point.x > b.x1+radius || point.y < b.y0-radius || point.y > b.y1+radius) return;
    const shown = shownOf(r);
    if (!shown) return;
    // Measure after all transforms (rotation, skew and nonuniform scale), not in local coordinates.
    const near = closestOnPath(transformPath(shown.pd,r.m),point.x,point.y);
    if (near.seg < 0 || near.d > radius || (best && near.d >= best.d-radius*.025)) return;
    // Numa forma dobrada, o pedaço tocado devolve o segmento e o t do caminho original: é nele que o nó entra.
    const span = shown.spans?.[near.seg]; if (!span) { best = {id,...near}; return; }
    const g = span[0]+(span[1]-span[0])*near.t, last = (pathOf(ev,id)?.n.length ?? 1)-1, seg = Math.min(Math.floor(g+1e-9),last);
    best = {id,...near,seg,t:Math.max(0,g-seg)};
  };
  if (selected) { check(selected); if(best) return best; }
  for (const id of [...ev.byId.keys()].reverse()) check(id);
  return best;
}