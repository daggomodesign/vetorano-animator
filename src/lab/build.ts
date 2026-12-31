// Creator Lab — da receita às camadas do editor. O resultado são grupos unidos por juntas («pin») com formas vetoriais
// normais dentro: a Marionete, o Rigging, a timeline e a ferramenta Nós tratam-no como qualquer outro desenho.
import type { Obj, PathData } from '../core/types';
import { newObj } from '../engine/scene';
import type { Edits, Meas, Recipe, Side, Slot, View } from './model';
import { adjOf, era, measure, VIEWS, viewsOf } from './model';
import { alias, bag17 } from './art17';
import * as A from './art';
import { refine21 } from './art21';
import { project, REST, SIDES } from './motion';
import * as M14 from './v14/motion';

export const idOf = (k: string) => 'lab_' + k.replace(/[^a-zA-Z0-9]/g, '_');
const LADO: Record<Side, string> = { R: 'direito', L: 'esquerdo' }, LADA: Record<Side, string> = { R: 'direita', L: 'esquerda' };
/** Nomes das partes, para avisos e para a edição de chaves. */
export const PART_NAMES: Record<string, string> = { hips: 'Ancas', torso: 'Tronco', head: 'Cabeça', face: 'Rosto', mouth: 'Boca', hairB: 'Cabelo solto', skirt: 'Saia', coat: 'Abas do casaco', pelvis: 'Anca', ...Object.fromEntries(SIDES.flatMap((s) => [['arm' + s, 'Braço ' + LADO[s]], ['fore' + s, 'Antebraço ' + LADO[s]], ['hand' + s, 'Mão ' + LADA[s]], ['thigh' + s, 'Coxa ' + LADA[s]], ['shin' + s, 'Canela ' + LADA[s]], ['foot' + s, 'Pé ' + LADO[s]], ['eye' + s, 'Olho ' + LADO[s]], ['brow' + s, 'Sobrancelha ' + LADA[s]]])) };

/** Linha interior percorrida ida e volta: sem área, não abre buracos no preenchimento da forma. */
export const thread = (d: PathData): PathData => (d.closed || d.n.length < 3 ? d : { closed: false, n: [...d.n, ...d.n.slice(0, -1).reverse().map((q) => ({ ...q, ix: q.ox, iy: q.oy, ox: q.ix, oy: q.iy }))] });
/** Constrói o personagem. `views`: só os ângulos pedidos (miniaturas); por omissão, todos. `v14`: pose de repouso da RC14, para comparar. */
export function build(r: Recipe, views: View[] = viewsOf(r), v14 = false): Obj[] {
  const K15 = A.kitOf(r.style);
  const out: Obj[] = [], lw = r.lw, ln = r.colors.line;
  const add = (type: Obj['type'], k: string, n: string, p: any, d: any, up: Obj | null, role?: string, piece?: string) => { const o = newObj(type, n, p, { lk: k, ...(piece ? { lp: piece } : {}), ...d }, up?.id ?? null); o.id = idOf(k); if (role) o.role = role; out.push(o); return o; };
  const root = add('group', 'root', r.name, { view: 0 }, { character: true, sw: 'view' }, null, 'root');
  if (r.shadow) add('ellipse', 'shadow', 'Sombra', { rx: 40, ry: 6, y: 1.5, fill: '#1c1420', opacity: 0.2, strokeWidth: 0 }, {}, root, 'shadow');
  for (const v of views) {
    const V = VIEWS[v], b = V.base, m = measure(r, v), c: A.Ctx = { r: era.old ? r : alias(r), v, b, m }, near = V.near, far: Side = near === 'R' ? 'L' : 'R', val = v14 ? M14.project(r, m, v, M14.REST) : project(r, m, v, REST);
    const K = (k: string) => `${v}/${k}`, pv = (k: string) => { const o: any = {}; for (const q in val) if (q.startsWith(k + '.') && !q.slice(k.length + 1).includes('.') && q !== 'head.z') o[q.slice(k.length + 1)] = Math.round(val[q] * 1000) / 1000; return o; };
    const pc = (s: Slot) => s + ':' + r.parts[s];
    const G = (k: string, n: string, up: Obj, p: any = {}, d: any = {}) => add('group', K(k), n, { ...p, ...pv(k) }, d, up, k);
    const pin = (k: string, n: string, up: Obj, p: any = {}, d: any = {}) => { const o = G(k, n, up, p, d); o.d.joint = { mode: 'pin', r0: o.p.rotation || 0 }; return o; };
    const shape = (up: Obj, q: A.Sh, s: Slot, k: string, p: any = {}, d: any = {}) => {
      const none = q.f === 'none', stroke = q.s === '' ? 0 : lw * (q.w ?? 1), base = { fill: none ? 'none' : q.f, stroke: q.s || ln, strokeWidth: Math.round(stroke * 100) / 100, ...p }, dd = { paint: { k: none ? 'none' : 'solid' }, ...(q.flow ? { flow: q.flow } : {}), ...d };
      if (q.e) return add('ellipse', K(k), q.n, { ...base, x: q.e[0], y: q.e[1], rx: Math.max(0.5, q.e[2]), ry: Math.max(0.5, q.e[3]) }, dd, up, undefined, pc(s));
      return add('path', K(k), q.n, base, { ...dd, path: q.d, ...(q.sub?.length ? { sub: q.sub.map(thread) } : {}) }, up, undefined, pc(s));
    };
    /** Desenho de um segmento: é ele que encurta, nunca a junta, para as peças seguintes não herdarem a deformação. */
    const art = (up: Obj, k: string, n: string, list: A.Sh[], s: Slot, d: any = {}): Obj => { const g = list.length === 1 && !d.sw ? shape(up, list[0], s, k + '.a', pv(k + '.a')) : add('group', K(k + '.a'), n, pv(k + '.a'), d, up); g.role = k + '.a'; if (g.type === 'group') for (const q of list) shape(g, q, s, `${k}.${q.k}`); return g; };

    const vg = add('group', v, V.n, {}, { si: r.mir || V.i > 3 || (v !== 'q' && v !== 'side') ? [V.i] : [V.i, V.i === 1 ? 4 : 5], ...(!r.mir && (v === 'q' || v === 'side') ? { flipOn: [V.i === 1 ? 4 : 5] } : {}) }, root, 'view-' + v);
    if (V.flip < 0) vg.p.scaleX = -1;
    const st = K15.seat(c, m.seatH); if (st.length) { const g = add('group', K('seat'), 'Assento', { opacity: 0, x: b === 'side' ? -Math.min(m.U.R, m.U.L) * 0.86 : b === 'q' ? -Math.min(m.U.R, m.U.L) * 0.55 : 0 }, {}, vg, 'seat'); for (const q of st) shape(g, q, 'seat', 'seat.' + q.k); }
    const hips = pin('hips', 'Ancas', vg), back = b === 'back';
    const leg = (s: Side) => {
      const L = K15.legArt(c, s), t = pin('thigh' + s, 'Coxa ' + LADA[s], hips, {}, back ? { back: 'all' } : {}); art(t, 'thigh' + s, 'Desenho da coxa', L.up, 'legs'); if (L.hip) shape(t, L.hip, 'legs', `thigh${s}.hip`, pv(`thigh${s}.hip`));
      const h = pin('shin' + s, 'Canela ' + LADA[s], t), low = () => art(h, 'shin' + s, 'Desenho da canela', L.lo, 'legs'); if (!L.over) low(); const f = pin('foot' + s, 'Pé ' + LADO[s], h); art(f, 'foot' + s, 'Desenho do pé', K15.shoe(c, s), 'shoes'); if (L.over) low(); /* bainha larga: cai por cima do sapato */ shape(t, L.knee, 'legs', `thigh${s}.knee`, pv(`thigh${s}.knee`));
    };
    const pel = () => { for (const q of K15.pelvis(c)) { const o = shape(hips, q, 'bottom', q.k, pv('pelvis')); o.role = 'pelvis'; } };
    if (b === 'front' || back) { leg('R'); leg('L'); pel(); } else { leg(far); pel(); leg(near); }
    for (const q of K15.skirt(c)) { const o = shape(hips, q, q.k === 'coat' || c.r.parts.top === 'vestido' ? 'top' : 'bottom', q.k, pv(q.k)); o.role = q.k; }
    const tor = pin('torso', 'Tronco', hips), T = K15.torso(c);
    const arm = (s: Side) => {
      const R = K15.armArt(c, s), u = pin('arm' + s, 'Braço ' + LADO[s], tor, {}, back ? { back: true } : (b === 'side' || b === 'q') && s === far ? { back: 'all' } : {}); art(u, 'arm' + s, 'Desenho do braço', R.up, 'arms'); if (R.shoulder) shape(u, R.shoulder, 'arms', `arm${s}.shoulder`, pv(`arm${s}.shoulder`));
      const f = pin('fore' + s, 'Antebraço ' + LADO[s], u), h = () => { const g = pin('hand' + s, 'Mão ' + LADA[s], f, {}, { sw: 'hand' }); g.p.hand = 0; // valores 7-13: a mesma forma virada sobre o pulso (o antebraço rodou e o polegar fica por cima)
        K15.handArt(c, s).forEach((q, i, all) => shape(g, q, 'hands', `hand${s}.${q.k}`, {}, q.k === 'glovecuff' ? {} : q.k === 'pointp' || q.k === 'pointf' ? { si: [10], flipOn: [10] } : q.k === 'point' && all.some((z) => z.k === 'pointp') ? { si: [i] } : era.rc17 ? { si: [i] } : { si: [i, i + 7], flipOn: [i + 7] })); return g; };
      if (R.wrist) { art(f, 'fore' + s, 'Desenho do antebraço', R.lo, 'arms'); const g = h(); if (r.parts.hands !== 'luvas') shape(g, R.wrist, 'arms', `fore${s}.wrist`); } else { h(); art(f, 'fore' + s, 'Desenho do antebraço', R.lo, 'arms'); }
      shape(u, R.elbow, 'arms', `arm${s}.elbow`, pv(`arm${s}.elbow`));
    };
    if (b === 'side' || b === 'q') arm(far);
    if (back) { arm('R'); arm('L'); }
    art(tor, 'torso', 'Desenho do tronco', [...T.back, ...T.main, ...T.over, ...T.neck], 'top');
    if (!era.old) for (const q of bag17(c)) shape(tor, q, 'bag', 'bag.' + q.k);
    head(tor, c, m, near);
    if (b === 'front') { arm('R'); arm('L'); } else if (!back) arm(near);

    function head(up: Obj, cx: A.Ctx, mm: Meas, nr: Side) {
      const aH = adjOf(r, v, 'head'), h = pin('head', 'Cabeça', up), hv = K15.hair(cx), er = K15.ears(cx), sp = K15.faceSpots(cx), covers = A.COVERS.has(r.parts.hair);
      const hb = () => { for (const q of hv.back) { const g = pin('hairB', 'Cabelo solto', h, { x: hv.pivot[0], y: hv.pivot[1], px: hv.pivot[0], py: hv.pivot[1] }, back ? {} : { back: 'all' }); shape(g, q, 'hair', 'hairB.a'); } };
      h.p.x += aH.x; h.p.y += aH.y; if (aH.r) { h.p.rotation += aH.r; h.d.joint.r0 = h.p.rotation; }
      if (!back) hb(); for (const q of er.back) shape(h, q, 'head', q.k);
      shape(h, { k: 'skull', n: 'Forma da cabeça', d: K15.headShape(cx), f: r.colors.skin }, 'head', 'skull');
      if (!back) {
        const F = G('face', 'Rosto', h), aE = (s: Side) => adjOf(r, v, 'eyes', s), aB = (s: Side) => adjOf(r, v, 'brows', s), inn = (s: Side) => (s === (b === 'front' ? 'R' : nr) ? -1 : 1), cheeks = K15.extras(cx, sp), shy = new Set(['blush0', 'blush1', 'freck0', 'freck1']);
        for (const q of cheeks) if (shy.has(q.k)) shape(F, q, 'extra', q.k);
        for (const q of K15.beard(cx)) shape(F, q, 'beard', q.k);
        for (const s of b === 'side' ? [nr] : ([far, near] as Side[])) {
          const near1 = b === 'front' ? s : s === nr ? 'R' : 'L', e0 = sp[near1], sc = near1 === 'R' ? sp.sR : sp.sL, a = aE(s), e = K15.eye(cx, near1, sc), g = G('eye' + s, 'Olho ' + LADO[s], F, { x: e0[0] + a.x * inn(s) * (b === 'side' ? 0.4 : 1), y: e0[1] + a.y, eye: 0 }, { sw: 'eye' });
          const op = add('group', K(`eye${s}.open`), 'Olho aberto', {}, { si: [0] }, g); for (const q of e.open) shape(op, q, 'eyes', `eye${s}.${q.k}`);
          const ir = G('iris' + s, 'Íris e pupila', op); for (const q of e.iris) shape(ir, q, 'eyes', `iris${s}.${q.k}`); const l = shape(op, e.lid, 'eyes', 'lid' + s, pv('lid' + s)); l.role = 'lid' + s;
          shape(g, e.closed, 'eyes', `eye${s}.closed`, {}, { si: [1] }); shape(g, e.happy, 'eyes', `eye${s}.happy`, {}, { si: [2] });
          const bw = K15.brow(cx, near1, sc), ab = aB(s); if (bw) { const o = shape(add('group', K(`brow${s}.at`), 'Lugar da sobrancelha', { x: e0[0] + (a.x + ab.x) * inn(s) * (b === 'side' ? 0.4 : 1) + (b === 'side' ? 1.5 : 0), y: e0[1] + sp.brow * mm.hh + a.y + ab.y }, {}, F), bw, 'brows', 'brow' + s, pv('brow' + s)); o.role = 'brow' + s; }
          const t = shape(F, { k: 'tear', n: 'Lágrima', d: A.spl([[0, -6, 1], [3.6, 1], [0, 5], [-3.6, 1]]), f: '#8fd3f5', w: 0.6 }, 'eyes', 'tear' + s + '.a', {}); const tg = add('group', K('tear' + s), 'Lágrima', { opacity: 0 }, {}, F, 'tear' + s); t.parent = tg.id; Object.assign(t.p, { x: e0[0] + a.x * inn(s) * -1 + (b === 'side' ? 2 : 0), y: e0[1] + a.y + 13 }); out.splice(out.indexOf(tg), 1); out.splice(out.indexOf(t), 0, tg);
        }
        const aN = adjOf(r, v, 'nose'), aM = adjOf(r, v, 'mouth'); for (const q of K15.nose(cx)) shape(F, q, 'nose', q.k, { x: sp.nose[0] + aN.x, y: sp.nose[1] + aN.y });
        for (const q of cheeks) if (!shy.has(q.k)) shape(F, q, 'extra', q.k);
        const M = G('mouth', 'Boca', F, { x: sp.mouth[0] + aM.x, y: sp.mouth[1] + aM.y, viseme: 0 }, { sw: 'viseme' });
        K15.mouths(cx).forEach((l, i) => { const n = 'Boca: ' + A.MOUTHS[i]; if (l.length === 1) { const o = shape(M, l[0], 'mouth', `mouth.${i}`, {}, { si: [i] }); o.name = n; } else { const g = add('group', K(`mouth.${i}`), n, {}, { si: [i] }, M); for (const q of l) shape(g, q, 'mouth', `mouth.${i}.${q.k}`); } });
        for (const q of K15.glasses(cx, sp)) shape(F, q, 'glasses', 'glasses.' + q.k);
      }
      if (covers) for (const q of er.front) shape(h, q, 'head', q.k);
      for (const q of hv.front) shape(h, q, 'hair', q.k);
      if (!covers) for (const q of er.front) shape(h, q, 'head', q.k);
      if (back) hb(); for (const q of K15.hat(cx)) shape(h, q, 'hat', 'hat.' + q.k);
      if (!back) { const x = (b === 'side' ? -0.5 : b === 'q' ? -0.7 : 0.78) * mm.hw, y = A.hy(mm, -0.02), g = add('group', K('fx'), 'Sinal de raiva', { x, y, opacity: 0, scaleX: 0.55, scaleY: 0.55 }, {}, h, 'fx'); shape(g, { k: 'vein', n: 'Sinal de raiva', d: A.line([[-9, -4], [-4, -4], [-4, -9]]), sub: [A.line([[4, -9], [4, -4], [9, -4]]), A.line([[9, 4], [4, 4], [4, 9]]), A.line([[-4, 9], [-4, 4], [-9, 4]])], f: 'none', s: '#d8322a', w: 1.35 }, 'extra', 'fx.vein'); }
    }
  }
  return applyLayers(era.g20 || v14 ? out : refine21(out, r, idOf), r.ed);
}

/** Aplica as edições guardadas (pontos, cores, posições) por cima do desenho gerado. */
export function applyLayers(list: Obj[], ed: Edits): Obj[] {
  if (!Object.keys(ed.layers).length) return list; const gone = new Set<string>();
  for (const o of list) {
    const e = ed.layers[editKey(o)]; if (!e) continue; if (e.gone) { gone.add(o.id); continue; }
    const was = o.type, wasP = { ...o.p }; if (e.path) o.d.path = o.d.path ? movePath(e.path.v, e.path.b, o.d.path) : structuredClone(e.path.v); // forma convertida em nós: a base não tem caminho
    if (e.sub) { const now = o.d.sub, { v, b } = e.sub; if (v) o.d.sub = b && now && v.length === b.length && b.length === now.length ? v.map((x: PathData, i: number) => movePath(x, b[i], now[i])) : v; else delete o.d.sub; }
    if (e.p) for (const k in e.p) { const { v, b } = e.p[k]; o.p[k] = typeof v === 'number' && typeof b === 'number' && typeof o.p[k] === 'number' ? Math.round((o.p[k] + v - b) * 1000) / 1000 : v; }
    if (e.d) for (const k in e.d) { if (e.d[k] === null) delete o.d[k]; else o.d[k] = e.d[k]; } if (e.o) Object.assign(o, e.o);
    if (o.type === 'path' && !o.d.path) { o.type = was; o.p = wasP; } // receita antiga sem o desenho: volta à forma original
  }
  if (!gone.size) return list; for (const o of list) if (o.parent && gone.has(o.parent)) gone.add(o.id); return list.filter((o) => !gone.has(o.id));
}
/** As edições de uma forma ficam presas à peça que estava escolhida: voltar a essa peça volta a mostrá-las. */
export const editKey = (o: Obj) => o.d.lk + (o.d.lp ? '@' + o.d.lp : '');
/** Contorno retocado, levado para as proporções atuais da peça. */
export function movePath(v: any, b: any, now: any) {
  if (!v?.n?.length) return now;
  if (!b?.n?.length || !now?.n?.length) return v;
  const same = JSON.stringify(b) === JSON.stringify(now); if (same) return v;
  if (v.n.length === b.n.length && b.n.length === now.n.length) return { closed: v.closed, n: v.n.map((q: any, i: number) => { const z: any = { t: q.t }; for (const k of ['x', 'y', 'ix', 'iy', 'ox', 'oy']) z[k] = Math.round((q[k] + now.n[i][k] - b.n[i][k]) * 100) / 100; return z; }) };
  const bb = (p: any) => { const x = p.n.map((q: any) => q.x), y = p.n.map((q: any) => q.y); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]; }, B = bb(b), N = bb(now), sx = (N[2] - N[0]) / (B[2] - B[0] || 1), sy = (N[3] - N[1]) / (B[3] - B[1] || 1);
  return { closed: v.closed, n: v.n.map((q: any) => ({ t: q.t, x: N[0] + (q.x - B[0]) * sx, y: N[1] + (q.y - B[1]) * sy, ix: q.ix * sx, iy: q.iy * sy, ox: q.ox * sx, oy: q.oy * sy })) };
}
