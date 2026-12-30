// Escala com um ponto fixo escolhido. A escala do objeto acontece em torno do pivô; quando o pivô não está no ponto que se
// quer parado (um grupo com o pivô na origem da cena, por exemplo), a posição tem de compensar, senão o desenho «foge».
import type { Evald, Obj, R, Shot } from './types';
import { localBox } from '../engine/bounds';
import { ap, apv, inv, localMat, mul } from '../engine/geom';
import { linked, shiftPivot } from './joints';
import { objOf, setProp } from './ops';

/** Centro do desenho, no espaço dele. */
export function centerOf(r: R): [number, number] { const b = localBox(r); return b ? [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2] : [r.p.px || 0, r.p.py || 0]; }

/** Muda a posição junto com a escala. Se só a escala for animada, a posição ganha chaves nos mesmos quadros e com a mesma
 *  suavização: os outros quadros ficam como estavam e o ponto fixo não oscila pelo meio. */
function place(sh: Shot, r0: R, k: 'x' | 'y', v: number, frame: number, auto: boolean, noAnim = false) {
  const id = r0.o.id, was = r0.p[k] ?? 0, row = sh.tracks[id]; if (!row?.[k] && Math.abs(v - was) < 1e-9) return;
  const lead = row?.scaleX ?? row?.scaleY;
  if (!noAnim && row && !row[k] && lead?.k.length) row[k] = { k: lead.k.map((q) => ({ f: q.f, v: was, i: q.i, ...(q.c ? { c: q.c } : {}), ...(q.sp ? { sp: q.sp } : {}) })) };
  setProp(sh, id, k, v, frame, auto, 'easeInOut', noAnim);
}
/** Aplica `sx`/`sy` a partir do estado `r0`, com o ponto (lx, ly) do desenho parado no palco. Uma peça unida mantém a junta. */
export function scaleAt(sh: Shot, r0: R, sx: number, sy: number, lx: number, ly: number, frame: number, auto: boolean, noAnim = false) {
  const id = r0.o.id, o = r0.p, P = mul(r0.m, inv(r0.lm));
  const okX = setProp(sh, id, 'scaleX', sx, frame, auto, 'easeInOut', noAnim), okY = setProp(sh, id, 'scaleY', sy, frame, auto, 'easeInOut', noAnim);
  if (noAnim && !okX && !okY) return;
  if (linked(sh, objOf(sh, id))) return;
  const L = localMat({ ...o, x: 0, y: 0, px: 0, py: 0, scaleX: sx, scaleY: sy }), A = ap(inv(P), ...(ap(r0.m, lx, ly) as [number, number])), off = apv(L, lx - (o.px || 0), ly - (o.py || 0));
  place(sh, r0, 'x', A[0] - off[0], frame, auto, noAnim); place(sh, r0, 'y', A[1] - off[1], frame, auto, noAnim);
}
export const scaleCentered = (sh: Shot, r0: R, sx: number, sy: number, frame: number, auto: boolean, noAnim = false) => scaleAt(sh, r0, sx, sy, ...centerOf(r0), frame, auto, noAnim);

const TURN = ['rotation', 'scaleX', 'scaleY', 'skewX', 'px', 'py'];
/** Um grupo cujo pivô ficou na origem da cena, longe do desenho, gira em arco. Só esse caso é corrigido: um pivô escolhido
 *  à mão, uma personagem, uma peça unida ou um grupo já animado ficam como estão. Não muda o que se vê. */
export function looseGroupPivot(sh: Shot, ev: Evald, id: string): boolean {
  const o = objOf(sh, id), r = ev.byId.get(id); if (!o || !r || o.type !== 'group' || o.p.px || o.p.py || o.d.character || o.d.turn || o.d.follow || linked(sh, o) || TURN.some((k) => sh.tracks[id]?.[k])) return false;
  const b = localBox(r); if (!b || (b.x0 <= 0 && b.x1 >= 0 && b.y0 <= 0 && b.y1 >= 0)) return false;
  shiftPivot(sh, o as Obj, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, r.p); return true;
}
/** Leva o pivô para o centro do desenho sem o deslocar. */
export function centerPivot(sh: Shot, ev: Evald, id: string): boolean {
  const o = objOf(sh, id), r = ev.byId.get(id); if (!o || !r || linked(sh, o)) return false; shiftPivot(sh, o, ...centerOf(r), r.p); return true;
}
