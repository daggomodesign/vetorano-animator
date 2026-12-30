// Unir partes: duas peças inteiras presas por um ponto. Uma é a base; a outra gira nela sem se deformar.
//
// Não confundir com a dobra (joints.ts), que curva uma peça só: o joelho é uma dobra, o tornozelo é uma união.
// A união usa rotação, pivô e hierarquia comuns, por isso timeline, desfazer, duplicar e exportar não precisam de
// caso especial. O desenho não muda ao unir nem ao separar: posição, tamanho e o que fica à frente do quê mantêm-se.
import type { Evald, Mat, Obj, PathData, Shot } from './types';
import { descendants, evalShot } from '../engine/scene';
import { paintOrder, twigs } from '../engine/order';
import { ap, decompose, det, I, inv, localMat, mul, pointInPoly } from '../engine/geom';
import { hasJoints, hostOf, isBend, isPin, limbParts, limbRoot, linked, partOf, partUnder, pivotOf, rigParts, rigRoot } from './joints';
import { objOf, toPath } from './ops';
import { areaOf, axisOf, crossing, patchesOf, toOutline, type Patch, type Pt } from './shapes';
import { FLEX_DEFAULT } from '../engine/flex';

/** União proposta: `child` gira em `parent`, no ponto (x, y) do palco. */
export interface Join { child: string; parent: string; x: number; y: number }

const kids = (sh: Shot, id: string) => sh.objects.filter((o) => o.parent === id);
const chain = (sh: Shot, id: string | null) => { const out: Obj[] = []; let o = id ? objOf(sh, id) : undefined; while (o && out.length < 500) { out.push(o); o = o.parent ? objOf(sh, o.parent) : undefined; } return out; };
/** Uma peça só se move inteira: a parte de baixo de uma dobra responde pela peça toda. */
const whole = (sh: Shot, id: string) => limbRoot(sh, id) ?? objOf(sh, id);

// ---------- que peças existem ----------
/** Peça a que pertence uma camada tocada: a parte articulada, ou a camada deste nível. */
export function pieceOf(sh: Shot, id: string | null | undefined, focus: string | null = null): string | null {
  const part = partOf(sh, id); if (part && !(part.d.character && part.id === id)) return part.id;
  let o = id ? objOf(sh, id) : undefined; while (o && o.parent && o.parent !== focus) o = objOf(sh, o.parent);
  return o?.id ?? null;
}
const usable = (sh: Shot, o: Obj) => o.type !== 'ctrl' && !(o.type === 'bone' && !o.d.joint) && chain(sh, o.id).every((a) => a.visible && !a.locked);
/** Todas as peças que se podem unir neste nível, da mais funda para a mais à frente. */
export function piecesOf(sh: Shot, focus: string | null = null): string[] {
  const out: string[] = [];
  for (const o of sh.objects) if (o.parent === focus && usable(sh, o)) out.push(...(hasJoints(sh, o) ? rigParts(sh, o).filter((q) => usable(sh, q)).map((q) => q.id) : [o.id]));
  return out;
}

// ---------- onde se tocam ----------
export interface Meet { /** folga entre as peças; 0 se se tocam */ gap: number; /** quanto da menor está sobreposto (0–1) */ over: number; x: number; y: number }
const apart = (a: Patch, b: Patch) => Math.hypot(Math.max(0, a.box.x0 - b.box.x1, b.box.x0 - a.box.x1), Math.max(0, a.box.y0 - b.box.y1, b.box.y0 - a.box.y1));
function closest(a: Patch, b: Patch) {
  let best = { d: Infinity, x: 0, y: 0 };
  for (const [p, q] of [[a, b], [b, a]]) for (const v of p.poly) { const c = toOutline(v, q); if (c.d < best.d) best = { d: c.d, x: (c.x + v[0]) / 2, y: (c.y + v[1]) / 2 }; }
  return best;
}
/** Centro e tamanho da zona comum a duas formas com interior. */
function common(a: Patch, b: Patch): { x: number; y: number; area: number } | null {
  const x0 = Math.max(a.box.x0, b.box.x0), x1 = Math.min(a.box.x1, b.box.x1), y0 = Math.max(a.box.y0, b.box.y0), y1 = Math.min(a.box.y1, b.box.y1); if (x1 <= x0 || y1 <= y0) return null;
  const n = 26, dx = (x1 - x0) / n, dy = (y1 - y0) / n, hit: Pt[] = []; let sx = 0, sy = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const p: Pt = [x0 + (i + 0.5) * dx, y0 + (j + 0.5) * dy]; if (pointInPoly(p, a.poly) && pointInPoly(p, b.poly)) { hit.push(p); sx += p[0]; sy += p[1]; } }
  if (!hit.length) return null;
  const cx = sx / hit.length, cy = sy / hit.length, q = hit.reduce((m, p) => (Math.hypot(p[0] - cx, p[1] - cy) < Math.hypot(m[0] - cx, m[1] - cy) ? p : m)); // numa zona em «U», o centro podia cair fora
  return { x: q[0], y: q[1], area: hit.length * dx * dy };
}
export function meet(A: Patch[], B: Patch[]): Meet | null {
  let best: Meet | null = null, area = 0, sx = 0, sy = 0, main: { x: number; y: number; area: number } | null = null;
  const take = (m: Meet) => { if (!best || m.gap < best.gap - 1e-6 || (m.gap < best.gap + 1e-6 && m.y < best.y)) best = m; };
  for (const a of A) for (const b of B) {
    if (best && apart(a, b) > (best as Meet).gap) continue;
    if (a.open || b.open) {
      // Um traço prende-se pela ponta: é a ponta que fica mais perto da outra peça que faz de ombro.
      for (const [l, o] of [[a, b], [b, a]]) if (l.open) for (const e of [l.poly[0], l.poly[l.poly.length - 1]]) {
        const inside = !o.open && pointInPoly(e, o.poly); take({ gap: inside ? 0 : Math.max(0, toOutline(e, o).d - l.half - o.half), over: 0, x: e[0], y: e[1] });
      }
      const c = closest(a, b); take({ gap: Math.max(0, c.d - a.half - b.half) + 6, over: 0, x: c.x, y: c.y }); continue;
    }
    const w = common(a, b);
    if (w) { area += w.area; sx += w.x * w.area; sy += w.y * w.area; if (!main || w.area > main.area) main = w; } else { const c = closest(a, b); take({ gap: c.d, over: 0, x: c.x, y: c.y }); }
  }
  if (!main) return best;
  const big = main as { x: number; y: number }, mid: Pt = [sx / area, sy / area], ok = [...A, ...B].some((p) => !p.open && pointInPoly(mid, p.poly)), over = Math.min(1, area / (Math.min(areaOf(A), areaOf(B)) || 1));
  return { gap: 0, over, x: ok ? mid[0] : big.x, y: ok ? mid[1] : big.y };
}
/** Onde pôr a junta entre duas peças. Um membro quase todo por cima da base prende-se pela ponta de cima, não pelo meio. */
export function jointAt(child: Patch[], parent: Patch[]): Meet | null {
  const m = meet(child, parent); if (!m || m.gap > 0 || m.over < 0.5) return m;
  const a = axisOf(child); if (a.len < a.wide * 1.7) return m;
  const k = a.len / 2 - a.wide * 0.45, e: Pt[] = [[a.c[0] + a.u[0] * k, a.c[1] + a.u[1] * k], [a.c[0] - a.u[0] * k, a.c[1] - a.u[1] * k]], on = e.map((p) => parent.some((q) => !q.open && pointInPoly(p, q.poly)));
  const pick = on[0] !== on[1] ? (on[0] ? 0 : 1) : Math.abs(a.u[1]) > 0.35 ? (e[0][1] < e[1][1] ? 0 : 1) : Math.hypot(e[0][0] - m.x, e[0][1] - m.y) < Math.hypot(e[1][0] - m.x, e[1][1] - m.y) ? 0 : 1;
  return { ...m, x: e[pick][0], y: e[pick][1] };
}
const limbPatches = (sh: Shot, ev: Evald, id: string) => { const c = whole(sh, id); return c ? limbParts(sh, c).flatMap((o) => patchesOf(sh, ev, o.id)) : []; };

// ---------- propor ----------
/** Quem se move quando `a` se prende a `b`: a própria peça, ou a figura inteira se `b` pertencer a outra. */
function mover(sh: Shot, a: string, b: string): Obj | null {
  const c = whole(sh, a), ra = rigRoot(sh, a), rb = rigRoot(sh, b); if (!c) return null;
  if (!ra || (rb && ra.id === rb.id)) return c;
  return ra;
}
function propose(sh: Shot, ev: Evald, a: string, b: string): Join | null {
  const c = mover(sh, a, b); if (!c || joinProblem(sh, c.id, b)) return null;
  const m = jointAt(limbPatches(sh, ev, c.id), patchesOf(sh, ev, b)); return m && { child: c.id, parent: b, x: m.x, y: m.y };
}
/** Sugestão para a peça escolhida. Sem `target`, procura a peça em que ela toca; `target` diz a quem se quer unir. */
export function suggestJoin(sh: Shot, ev: Evald, id: string, focus: string | null = null, target?: string): Join | null {
  const me = whole(sh, id); if (!me) return null; const mine = limbPatches(sh, ev, id), own = new Set(limbParts(sh, me).map((o) => o.id)); let to = target ?? null;
  if (!to) {
    let best = Infinity; const size = Math.sqrt(areaOf(mine)) || 1, held = me.parent;
    for (const p of piecesOf(sh, focus)) {
      if (own.has(p) || (isPin(sh, me) && p === held)) continue; const m = meet(mine, patchesOf(sh, ev, p)); if (!m) continue;
      const cost = m.gap - m.over * size * 0.2; if (m.gap <= Math.max(40, size * 0.7) && cost < best) { best = cost; to = p; }
    }
  }
  if (!to || own.has(to)) return null;
  // Uma perna com joelho tem duas partes: prende-se à que estiver debaixo da peça, não à que foi tocada.
  const limb = whole(sh, to), near = limb ? limbParts(sh, limb).map((o) => ({ id: o.id, m: meet(mine, patchesOf(sh, ev, o.id)) })).filter((q) => q.m) : []; if (near.length > 1) to = near.reduce((a, b) => (b.m!.gap - b.m!.over < a.m!.gap - a.m!.over ? b : a)).id;
  const one = propose(sh, ev, id, to), two = propose(sh, ev, to, id); if (!one || !two) return one ?? two;
  // A peça maior costuma ser a base. Se já houver figura, a peça solta é que se prende a ela.
  const other = whole(sh, to)!, loose = (o: Obj) => !rigRoot(sh, o.id) || (!isPin(sh, o) && !kids(sh, o.id).some((k) => isPin(sh, k))), A = areaOf(mine), B = areaOf(limbPatches(sh, ev, to));
  if (loose(me) !== loose(other)) return loose(me) && A < B * 1.6 ? one : !loose(me) && B < A * 1.6 ? two : A < B ? one : two;
  return A > B * 1.6 ? two : one;
}
/** Troca os papéis: a base passa a girar na outra. */
export function flipJoin(sh: Shot, ev: Evald, j: Join): Join | null {
  const back = propose(sh, ev, j.parent, whole(sh, j.child)!.id); return back && { ...back, x: j.x, y: j.y };
}

/** Motivo que impede a união, ou '' se for possível. */
export function joinProblem(sh: Shot, child: string, parent: string): string {
  const c = whole(sh, child), p = objOf(sh, parent); if (!c || !p) return 'Escolha as duas peças.';
  if (c.id === whole(sh, parent)?.id) return 'São partes da mesma peça. Para a dobrar ao meio, use a Dobra.';
  if (p.type === 'ctrl') return 'Um controlador não pode segurar peças.';
  const mine = new Set([c.id, ...descendants(sh, c.id).map((o) => o.id)]); if (mine.has(p.id)) return 'A base já está presa a esta peça. Use «Trocar a base».';
  if ([...chain(sh, c.id), ...chain(sh, p.id)].some((o) => o.locked)) return 'Desbloqueie as camadas para as unir.';
  if ((c.parent && objOf(sh, c.parent)?.d.matte) || p.d.matte) return 'Desligue a máscara do grupo antes de mudar o conteúdo.';
  if (c.d.follow) return 'Esta peça segue um caminho. Desligue «Seguir caminho» antes de a unir.';
  if (sh.ik.some((k) => { const n = [k.upper, k.lower, k.target].filter((x) => mine.has(x)).length; return n > 0 && n < 3; })) return 'Esta peça faz parte do esqueleto (IK) do personagem.';
  if (['x', 'y', 'scaleX', 'scaleY', 'skewX'].some((k) => sh.tracks[c.id]?.[k])) return 'Esta peça já tem posição ou tamanho animados. Una as partes antes de animar.';
  return '';
}

// ---------- ordem de desenho ----------
/** O que está por cima do quê, só entre desenhos que realmente se cruzam. */
function overlaps(sh: Shot, ev: Evald, moved: Set<string>) {
  const list = paintOrder(ev.roots, ev.byId), box = list.map((r) => { const l = patchesOf(sh, ev, r.o.id).filter((p) => p.id === r.o.id); return l[0]?.box; }), at = new Map(list.map((r, i) => [r.o.id, i])), pairs: { m: string; q: string; above: boolean }[] = [];
  list.forEach((a, i) => { if (!moved.has(a.o.id) || !box[i]) return; list.forEach((b, j) => { if (moved.has(b.o.id) || !box[j] || !crossing(box[i]!, box[j]!)) return; pairs.push({ m: a.o.id, q: b.o.id, above: i > j }); }); });
  return { at, pairs };
}
/** Coloca `c` dentro de `parent` no ponto da pilha que mantém o desenho como estava. */
function settle(sh: Shot, c: Obj, parent: string | null, was: ReturnType<typeof overlaps>) {
  const rest = sh.objects.filter((o) => o.id !== c.id), sib = rest.filter((o) => o.parent === parent), p = parent ? objOf(sh, parent) : undefined, boxed = !p || p.type === 'group' || (p.type === 'bone' && p.d.joint?.mode !== 'skin');
  const top = p ? rigRoot(sh, p.id) : null, wide = !!c.d.joint && !!top && (boxed ? top.id !== p!.id : true), backs: (true | 'all' | undefined)[] = !c.d.joint ? [undefined] : [undefined, ...(boxed ? [] : [true as const]), ...(wide ? ['all' as const] : [])];
  const spots = [...sib.map((s) => rest.indexOf(s)), rest.length], mine = Math.min(...[c, ...descendants(sh, c.id)].map((o) => was.at.get(o.id) ?? Infinity)), home = p && !boxed ? was.at.get(hostOf(sh, p).id) ?? -1 : -1;
  c.parent = parent; let best: { cost: number; back: true | 'all' | undefined; list: Obj[] } | null = null;
  for (const back of backs) for (const s of spots) {
    if (back) c.d.back = back; else delete c.d.back;
    const list = [...rest.slice(0, s), c, ...rest.slice(s)], t = twigs(list), now = new Map(paintOrder(t.roots, t.byId).map((r, i) => [r.o.id, i]));
    let cost = 0; for (const k of was.pairs) if (now.get(k.m)! > now.get(k.q)! !== k.above) cost += 100;
    // Empate: mantém o lado em que estava em relação à base e a ordem entre irmãos; «atrás de tudo» só quando faz falta.
    cost += back === 'all' ? 6 : (!!back !== (home >= 0 && mine < home) ? 4 : 0);
    const next = sib.find((o) => rest.indexOf(o) >= s), prev = [...sib].reverse().find((o) => rest.indexOf(o) < s), pos = (o?: Obj) => (o ? was.at.get(o.id) ?? Math.min(...descendants(sh, o.id).map((q) => was.at.get(q.id) ?? Infinity)) : undefined);
    if ((pos(next) ?? Infinity) < mine) cost += 1; if ((pos(prev) ?? -1) > mine) cost += 1;
    if (!best || cost < best.cost) best = { cost, back, list };
  }
  if (best!.back) c.d.back = best!.back; else delete c.d.back;
  sh.objects.splice(0, sh.objects.length, ...best!.list);
}

/** Uma base esticada só num sentido entortava tudo o que girasse nela. A medida passa para o próprio desenho (largura, nós)
 *  e a escala volta a 1: vê-se o mesmo e as peças unidas giram rígidas. Não se aplica a grupos nem a peças com dobra. */
export function evenScale(sh: Shot, id: string): boolean {
  const o = objOf(sh, id), sx = o?.p.scaleX ?? 1, sy = o?.p.scaleY ?? 1; if (!o || Math.abs(Math.abs(sx) - Math.abs(sy)) < 1e-4 * Math.abs(sx) || !['path', 'rect', 'ellipse', 'polygon', 'star'].includes(o.type) || limbParts(sh, whole(sh, id)!).length > 1) return false;
  if (['scaleX', 'scaleY', 'w', 'h', 'rx', 'ry', 'r', 'shape', 'radius', 'inner'].some((k) => sh.tracks[id]?.[k])) return false;
  const ax = Math.abs(sx), ay = Math.abs(sy), scale = (pd: PathData): PathData => ({ ...pd, n: pd.n.map((q) => ({ ...q, x: q.x * ax, y: q.y * ay, ix: q.ix * ax, iy: q.iy * ay, ox: q.ox * ax, oy: q.oy * ay })) });
  if (o.type === 'polygon' || o.type === 'star') toPath(sh, id);
  if (o.type === 'rect') Object.assign(o.p, { w: o.p.w * ax, h: o.p.h * ay, r: (o.p.r || 0) * Math.min(ax, ay) }); else if (o.type === 'ellipse') Object.assign(o.p, { rx: o.p.rx * ax, ry: o.p.ry * ay }); else { o.d.path = scale(o.d.path); if (o.d.sub) o.d.sub = o.d.sub.map(scale); }
  Object.assign(o.p, { scaleX: Math.sign(sx) || 1, scaleY: Math.sign(sy) || 1, px: (o.p.px || 0) * ax, py: (o.p.py || 0) * ay, strokeWidth: (o.p.strokeWidth || 0) * Math.sqrt(ax * ay) });
  const S = [ax, 0, 0, ay, 0, 0] as Mat; for (const k of kids(sh, id)) { const m = mul(S, localMat(k.p)), [x, y] = ap(m, k.p.px || 0, k.p.py || 0), was = k.p.rotation || 0, dc = decompose(m); for (const q of sh.tracks[k.id]?.rotation?.k ?? []) if (typeof q.v === 'number') q.v += dc.rotation - was; Object.assign(k.p, dc, { x, y }); }
  return true;
}

/** Leva a peça para dentro de `parent` sem a deslocar no palco; as chaves de rotação acompanham a mudança de referência. */
function rehang(sh: Shot, ev: Evald, c: Obj, parent: string | null, pivot: Pt): string {
  const C = ev.byId.get(c.id)!, P = parent ? ev.byId.get(parent)!.m : I, Q = c.parent ? ev.byId.get(c.parent)?.m ?? I : I; if (Math.abs(det(P)) < 1e-7) return 'O grupo de destino tem escala zero.';
  const m = mul(inv(P), C.m), dc = decompose(m); if (localMat(dc).some((v, i) => !Number.isFinite(v) || Math.abs(v - m[i]) > 1e-4)) return 'A escala desta peça não permite unir sem deformar.';
  const [px, py] = ap(inv(C.m), ...pivot), [x, y] = ap(inv(P), ...pivot), was = C.p.rotation || 0, flip = det(P) * det(Q) < 0 ? -1 : 1, tr = sh.tracks[c.id]?.rotation;
  if (tr) for (const k of tr.k) if (typeof k.v === 'number') k.v = dc.rotation + flip * (k.v - was);
  Object.assign(c.p, dc, { x, y, px, py }); return '';
}

// ---------- unir, separar, trocar ----------
/** Une as peças. O desenho fica igual; daí em diante `child` gira no ponto e acompanha a base. Devolve '' ou o motivo. */
export function joinPieces(sh: Shot, fps: number, frame: number, j: Join, flex: number = FLEX_DEFAULT): string {
  const why = joinProblem(sh, j.child, j.parent); if (why) return why;
  evenScale(sh, j.parent); const ev = evalShot(sh, frame, fps), c = whole(sh, j.child)!; let p = objOf(sh, j.parent)!;
  // Numa forma com dobra, a junta pertence à parte que está debaixo dela: o sapato acompanha a canela, não a coxa.
  const host = ev.byId.get(hostOf(sh, p).id); if (host?.skin) p = objOf(sh, partUnder(host, j.x, j.y)) ?? p;
  const was = overlaps(sh, ev, new Set([c.id, ...descendants(sh, c.id).map((o) => o.id)])), bad = rehang(sh, ev, c, p.id, [j.x, j.y]); if (bad) return bad;
  c.d.joint = { mode: 'pin', r0: c.p.rotation, flex: Math.min(1, Math.max(0, Number.isFinite(flex) ? flex : 0)) }; if (c.d.rig) delete c.d.rig.auto; settle(sh, c, p.id, was); return '';
}
/** Solta a peça da base, no mesmo sítio do palco. O que estiver preso a ela vai junto. */
export function separate(sh: Shot, fps: number, frame: number, id: string): string {
  const c = whole(sh, id); if (!c || !isPin(sh, c)) return 'Esta peça não está unida a outra.';
  if (chain(sh, c.id).some((o) => o.locked)) return 'Desbloqueie as camadas para as separar.';
  const ev = evalShot(sh, frame, fps), root = rigRoot(sh, id)!, was = overlaps(sh, ev, new Set([c.id, ...descendants(sh, c.id).map((o) => o.id)])), out = root.type === 'group' && root.d.character ? root.id : root.parent, bad = rehang(sh, ev, c, out, pivotOf(ev.byId.get(c.id)!)); if (bad) return bad;
  delete c.d.joint; settle(sh, c, out, was); return '';
}
/** A peça passa a ser a base da figura; as antigas bases ficam presas a ela, nos mesmos pontos. */
export function rebase(sh: Shot, fps: number, frame: number, id: string): string {
  const c = whole(sh, id); if (!c || !isPin(sh, c)) return 'Esta peça já é a base da figura.';
  const path = [c]; for (let q = c; isPin(sh, q); ) { const holder = objOf(sh, q.parent!)!, base = whole(sh, holder.id)!; if (base.id !== holder.id) return 'A junta está na parte de baixo de uma dobra. Separe e una pela parte de cima.'; path.push(base); q = base; }
  if (path.some((o) => o.d.character)) return 'O grupo do personagem é sempre a base.';
  if (path.some((o) => ['x', 'y', 'rotation', 'scaleX', 'scaleY', 'skewX'].some((k) => sh.tracks[o.id]?.[k]))) return 'Troque a base antes de animar: as chaves atuais dependem desta ordem.';
  const ev = evalShot(sh, frame, fps), at = path.slice(0, -1).map((o) => pivotOf(ev.byId.get(o.id)!)), soft = path.slice(0, -1).map((o) => Number(o.d.joint?.flex) || 0); let why = separate(sh, fps, frame, c.id);
  for (let i = 1; i < path.length && !why; i++) why = joinPieces(sh, fps, frame, { child: path[i].id, parent: path[i - 1].id, x: at[i - 1][0], y: at[i - 1][1] }, soft[i - 1]);
  return why;
}

/** Une várias peças de uma vez: a que toca em mais peças (ou a maior) é a base; cada uma prende-se à que lhe está mais perto. */
export function joinMany(sh: Shot, fps: number, frame: number, ids: string[], flex: number = FLEX_DEFAULT): { joined: string[]; base: string; why: string } {
  const ev = evalShot(sh, frame, fps), set = [...new Set(ids.map((id) => (rigRoot(sh, id) ?? whole(sh, id))?.id).filter((x): x is string => !!x))]; if (set.length < 2) return { joined: [], base: set[0] ?? '', why: 'Escolha pelo menos duas peças separadas.' };
  const parts = set.map((id) => { const o = objOf(sh, id)!, l = hasJoints(sh, o) ? rigParts(sh, o) : [o]; return { id, area: areaOf(limbPatches(sh, ev, id)), list: l.map((q) => ({ id: q.id, ps: patchesOf(sh, ev, q.id) })) }; });
  const link = (a: (typeof parts)[0], b: (typeof parts)[0]) => { let best: { m: Meet; to: string } | null = null; const mine = limbPatches(sh, ev, a.id); for (const q of b.list) { const m = meet(mine, q.ps); if (m && (!best || m.gap - m.over < best.m.gap - best.m.over)) best = { m, to: q.id }; } return best; };
  const touches = parts.map((a) => parts.filter((b) => b !== a && (link(a, b)?.m.gap ?? Infinity) < 2).length), most = Math.max(...parts.map((p) => p.area)), score = parts.map((p, i) => (p.area / most) * (1 + touches[i] * 0.6)), base = parts[score.indexOf(Math.max(...score))];
  const done = [base], left = parts.filter((p) => p !== base), plan: Join[] = [];
  while (left.length) {
    let best: { i: number; to: string; cost: number } | null = null;
    left.forEach((a, i) => { for (const b of done) { const l = link(a, b); if (!l) continue; const cost = l.m.gap - l.m.over * 0.5; if (!best || cost < best.cost) best = { i, to: l.to, cost }; } });
    if (!best) break; const b = best as { i: number; to: string }, [a] = left.splice(b.i, 1), m = jointAt(limbPatches(sh, ev, a.id), patchesOf(sh, ev, b.to)); if (m) plan.push({ child: a.id, parent: b.to, x: m.x, y: m.y }); done.push(a);
  }
  const joined: string[] = []; let why = ''; for (const j of plan) { const bad = joinPieces(sh, fps, frame, j, flex); if (bad) why = bad; else joined.push(j.child); }
  return { joined, base: base.id, why };
}

// ---------- frente e trás ----------
export type Depth = 'front' | 'back' | 'all';
export const depthOf = (o: Obj): Depth => (o.d.back === 'all' ? 'all' : o.d.back ? 'back' : 'front');
/** Níveis que fazem diferença para esta peça: atrás da base e, se a figura for maior do que isso, atrás de tudo. */
export function depthsOf(sh: Shot, o: Obj): Depth[] {
  if (!linked(sh, o) || o.d.joint.mode === 'skin') return []; const p = objOf(sh, o.parent!)!, root = rigRoot(sh, o.id), boxed = p.type === 'group' || (p.type === 'bone' && p.d.joint?.mode !== 'skin');
  return ['front', 'back', ...(root && root.id !== hostOf(sh, p).id && !(boxed && root.id === p.id) ? ['all' as const] : [])];
}
export function setDepth(sh: Shot, id: string, d: Depth) { const o = objOf(sh, id); if (!o || !linked(sh, o)) return; if (d === 'front') delete o.d.back; else o.d.back = d === 'all' ? 'all' : true; }
/** «Trazer para a frente» e «Enviar para trás» numa peça unida: primeiro entre irmãs do mesmo lado, depois passa a base. */
export function stepDepth(sh: Shot, o: Obj, dir: 1 | -1): boolean {
  if (!isPin(sh, o)) return false; const p = objOf(sh, o.parent!)!, boxed = p.type === 'group' || (p.type === 'bone' && p.d.joint?.mode !== 'skin'), all = depthsOf(sh, o), order = all.filter((d) => !(boxed && d === 'back')).reverse() as Depth[], now = depthOf(o);
  const same = sh.objects.filter((k) => k.parent === o.parent && (boxed || (linked(sh, k) ? depthOf(k) : 'front') === now)), i = same.indexOf(o); if (same[i + dir]) return false; // ainda há irmãs para ultrapassar: vale a regra comum
  const next = order[order.indexOf(now) + dir]; if (!next) return true;
  setDepth(sh, o.id, next); sh.objects.splice(sh.objects.indexOf(o), 1); if (dir < 0) sh.objects.push(o); else { const first = sh.objects.findIndex((k) => k.parent === o.parent); sh.objects.splice(first < 0 ? sh.objects.length : first, 0, o); }
  return true;
}
/** Bases apagadas largam o que lhes estava unido, no mesmo sítio: refazer a perna não leva o sapato. */
export function looseKids(sh: Shot, fps: number, frame: number, ids: string[]) {
  const doomed = new Set(ids);
  for (const id of ids) { const o = objOf(sh, id); if (!o || o.type === 'group') continue; for (const part of isBend(sh, o) ? [o] : limbParts(sh, o)) for (const k of kids(sh, part.id)) if (isPin(sh, k) && !doomed.has(k.id)) separate(sh, fps, frame, k.id); }
}
