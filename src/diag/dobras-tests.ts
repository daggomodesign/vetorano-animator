// Verificações das dobras (rig direto no desenho). Correm com as restantes em `selftests.ts`.
import { produce } from 'immer';
import type { Evald, Obj, PathData, Project, Shot } from '../core/types';
import { deleteObjs, duplicateObjs, groupAny, instantiate, objOf, placeLayer, setPath, setProp, shotOf } from '../core/ops';
import { bendProblem, bentOf, chainOf, createJoint, flipSpot, keyRig, moveJoint, partUnder, pivotOf, pullTip, removeAllJoints, removeJoint, reverseRig, rigParts, rigRoot, spotAt, spotOnSegment, spotPreview, tipOf } from '../core/joints';
import { evalShot, newObj, newShot } from '../engine/scene';
import { ap, closestOnPath, flatten, mkPath, mul, polyArea, polyLen, pathBBox, starPts, transformPath } from '../engine/geom';
import { contentSVG } from '../engine/render';
import { parsePathD } from '../io/svgimport';
import { parseProject, serializeProject, validateProject } from '../io/native';
import { deleteProject, loadProject, saveProject } from '../io/db';
import { buildAnimatedSVG, buildSvgPlusData } from '../io/export';
import { blankProject } from '../content/projects';
import { clone } from '../core/util';

const ok = (c: unknown, m: string) => { if (!c) throw new Error(m); };
const near = (a: number, b: number, e = 1e-3, m = '') => { if (!(Math.abs(a - b) <= e)) throw new Error(`${m} ${a} ≠ ${b} (±${e})`); };
const eq = (a: unknown, b: unknown, m = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m}: esperado ${JSON.stringify(b)}, obtido ${JSON.stringify(a)}`); };
const ev = (s: Shot, f = 0): Evald => evalShot(s, f, 24);
const svg = (s: Shot, f = 0) => contentSVG(ev(s, f), { W: 1280, H: 720, quality: 'full', ids: false });
const curve = () => parsePathD('M-140 40C-90-70-20-80 30-10S110 70 150-30')[0];
const lineObj = (path: PathData, p = {}, d = {}) => newObj('path', 'Linha', { x: 600, y: 300, fill: 'none', stroke: '#d1432f', strokeWidth: 14, ...p }, { path, paint: { k: 'none' }, ...d });
const stage = (...o: Obj[]) => { const s = newShot('Dobras', 48); s.objects.push(...o); return s; };
const bend = (s: Shot, id: string, at?: [number, number], f = 0) => { const e = ev(s, f), q = spotAt(s, e, id, at); ok(q, 'sem sítio para a dobra'); const r = createJoint(s, e, q!); ok(r, 'dobra não criada'); return { up: objOf(s, r!.upper)!, low: objOf(s, r!.lower)!, root: r!.root }; };
/** Linha no palco: todas as metades, na ordem do desenho. */
const drawn = (s: Shot, ids: string[], f = 0) => { const e = ev(s, f); return ids.map((id) => { const r = e.byId.get(id)!; return flatten(transformPath(r.p.shape ?? r.o.d.path, r.m), 2); }); };
/** Distância entre o fim da peça de cima e o início da de baixo: tem de ser sempre zero. */
const gap = (s: Shot, up: string, low: string, f: number) => {
  const e = ev(s, f), U = e.byId.get(up)!, L = e.byId.get(low)!, j = L.o.d.joint, a = (U.p.shape ?? U.o.d.path).n, b = (L.p.shape ?? L.o.d.path).n;
  const A = j.end === 0 ? a[0] : a[a.length - 1], B = j.end === 0 ? b[b.length - 1] : b[0], p = ap(U.m, A.x, A.y), q = ap(L.m, B.x, B.y); return Math.hypot(p[0] - q[0], p[1] - q[1]);
};
const area = (pd: PathData) => Math.abs(polyArea(flatten(pd, 1)));

function lineCase(path: PathData, at: [number, number]) {
  const o = lineObj(path), s = stage(o), before = drawn(s, [o.id])[0], whole = transformPath(path, ev(s).byId.get(o.id)!.m), { up, low } = bend(s, o.id, at);
  eq([up.name, low.name, low.parent, up.id], ['DobraA1', 'DobraA2', o.id, o.id], 'nomes e hierarquia');
  // o desenho é o mesmo: cada ponto das metades está sobre a linha original e o comprimento total não muda
  const halves = drawn(s, [up.id, low.id]); for (const h of halves) for (const [x, y] of h) near(closestOnPath(whole, x, y).d, 0, 0.35, 'ponto fora da linha original');
  near(polyLen(halves[0]) + polyLen(halves[1]), polyLen(before), 0.05, 'comprimento');
  const cut = halves[0][halves[0].length - 1]; near(closestOnPath(whole, ...at).x, cut[0], 0.5, 'corte no ponto escolhido X'); near(closestOnPath(whole, ...at).y, cut[1], 0.5, 'corte no ponto escolhido Y');
  // pivôs automáticos: ombro no início, cotovelo no corte
  const e = ev(s), P = pivotOf(e.byId.get(up.id)!), Q = pivotOf(e.byId.get(low.id)!); near(Math.hypot(P[0] - before[0][0], P[1] - before[0][1]), 0, 1e-6, 'ombro'); near(Math.hypot(Q[0] - cut[0], Q[1] - cut[1]), 0, 1e-6, 'cotovelo');
  // girar o braço leva o antebraço; girar o antebraço só mexe o antebraço
  const u0 = drawn(s, [up.id])[0]; low.p.rotation = 70; eq(drawn(s, [up.id])[0], u0, 'girar o antebraço não mexe o braço'); near(gap(s, up.id, low.id, 0), 0, 1e-6, 'antebraço solto');
  const rel = ev(s).byId.get(low.id)!.lm; up.p.rotation = -40; up.p.x += 90; eq(ev(s).byId.get(low.id)!.lm, rel, 'pose do antebraço em relação ao braço'); near(gap(s, up.id, low.id, 0), 0, 1e-6, 'antebraço solto ao girar o braço');
  return { s, up, low };
}

export const DOBRAS: { name: string; fn: () => any }[] = [
  { name: 'Dobra · linha reta: divide sem mudar o traço, nomes, pivôs e ligação', fn: () => {
    const { s, up, low } = lineCase(mkPath([[-120, 0], [120, 0]]), [640, 300]); near(up.d.path.n[1].x, 40, 0.5, 'ponto escolhido');
    // editar o nó do cotovelo leva o antebraço junto
    const pd = clone(up.d.path); pd.n[1].x += 33; pd.n[1].y -= 21; setPath(s, up.id, pd, 0); near(gap(s, up.id, low.id, 0), 0, 1e-6, 'nó editado');
    return 'traço idêntico; 0 px de folga ao girar, mover e editar o nó';
  } },
  { name: 'Dobra · curva Bézier: preserva as alças e segue chaves de forma, largura e tracejado', fn: () => {
    lineCase(curve(), [560, 235]);
    const a = curve(), b = curve(); b.n.forEach((q, i) => { q.y += i * 30 - 20; q.x += 12; q.ox *= 1.3; });
    const o = lineObj(a), s = stage(o); s.tracks[o.id] = { shape: { k: [{ f: 0, v: a, i: 'linear' }, { f: 24, v: b, i: 'linear' }] }, stroke: { k: [{ f: 0, v: '#d1432f', i: 'linear' }, { f: 24, v: '#1f6b74', i: 'linear' }] } };
    const ref = clone(s), { up, low } = bend(s, o.id, [600, 290]);
    for (const f of [0, 7, 12, 24, 40]) { const w = drawn(ref, [o.id], f)[0], h = drawn(s, [up.id, low.id], f), pd = mkPath(w); for (const p of h) for (const [x, y] of p) near(closestOnPath(pd, x, y).d, 0, 0.3, `forma animada, quadro ${f}`); near(gap(s, up.id, low.id, f), 0, 1e-6, `ligação, quadro ${f}`); eq(ev(s, f).byId.get(low.id)!.p.stroke, ev(ref, f).byId.get(o.id)!.p.stroke, 'cor animada'); }
    const t = lineObj(curve(), {}, { stroke: { cap: 'butt', join: 'round', dash: '', o: 1, w2: 0, c2: '#000000', vs: 0.2, ve: 1 } }), s2 = stage(t), r2 = bend(s2, t.id); near(r2.up.d.stroke.ve, r2.low.d.stroke.vs, 1e-9, 'afunilamento contínuo'); ok(r2.up.d.stroke.ve > 0.4 && r2.up.d.stroke.ve < 0.8, 'largura a meio'); ok(svg(s2).includes('<circle'), 'disco fecha o cotovelo sem ponta redonda');
    const k = lineObj(mkPath([[-100, 0], [100, 0]]), {}, { stroke: { cap: 'round', join: 'round', dash: '20 12', o: 1, w2: 0, c2: '#000000', vs: 1, ve: 1 } }), s3 = stage(k), r3 = bend(s3, k.id); near(r3.low.d.stroke.do, 100, 0.01, 'fase do tracejado'); ok(svg(s3).includes('stroke-dashoffset="100"'), 'tracejado continua na segunda metade');
    return 'curva igual em 5 quadros de forma animada; largura e tracejado sem salto';
  } },
  { name: 'Dobra · retângulo: continua inteiro, preenchimento e contorno intactos', fn: () => {
    const o = newObj('rect', 'Retângulo', { x: 500, y: 320, w: 46, h: 220, r: 12, fill: '#e3ae36', fill2: '#d1432f', strokeWidth: 5 }, { paint: { k: 'linear', angle: 90 } }), s = stage(o), before = svg(s), { up, low } = bend(s, o.id, [508, 330]);
    eq([up.type, up.name, low.name, low.parent], ['rect', 'DobraA1', 'DobraA2', o.id], 'peças'); eq(svg(s).replace(/<g transform="[^"]*"><\/g>/g, ''), before, 'aparência ao criar'); // só entra um grupo vazio
    near(low.p.px, 0, 1e-9, 'articulação no meio da largura'); near(low.p.py, 10, 0.01, 'altura escolhida'); near(low.d.joint.a, 90, 1e-9, 'eixo');
    const a0 = area({ closed: true, n: pathOf(s, o.id).n }); low.p.rotation = 80; const r = ev(s).byId.get(o.id)!; ok(r.def, 'forma dobrada'); near(area(r.def![0]) / a0, 1, 0.09, 'área conservada');
    const pd = r.def![0], b = bentOf(r)!, m = chainOf(r.skin!, 0), foot = ap(m, 0, 110); near(closestOnPath(pd, ...foot).d, 0, 0.05, 'a ponta de baixo é um giro rígido'); near(closestOnPath(pd, 0, -110).d, 0, 1e-6, 'a parte de cima não se mexe');
    ok(b.filled && r.def!.length === 1, 'um só contorno'); ok(/<path d="[^"]+" fill="url/.test(svg(s)), 'um só preenchimento'); eq(partUnder(r, ...ap(r.m, ...ap(m, 0, 80))), low.id, 'toque na parte de baixo'); eq(partUnder(r, ...ap(r.m, 0, -80)), o.id, 'toque na parte de cima');
    setProp(s, o.id, 'w', 60, 0); ok(pathBBox(ev(s).byId.get(o.id)!.def![0]).w > 0, 'largura ainda editável'); removeJoint(s, low.id); eq(s.objects.map((x) => [x.name, x.type]), [['Retângulo', 'rect']], 'remover devolve o retângulo'); return `área ${(area(pd) / a0).toFixed(3)}× a 80°`;
  } },
  { name: 'Dobra · círculo e elipse', fn: () => {
    const c = newObj('ellipse', 'Elipse', { x: 640, y: 360, rx: 80, ry: 80, fill: '#d1432f' }), s = stage(c), before = svg(s), { low } = bend(s, c.id); eq(svg(s).replace(/<g transform="[^"]*"><\/g>/g, ''), before, 'aparência ao criar');
    ok(low.p.py > 10, 'num círculo a dobra nasce fora do centro'); low.p.rotation = 60; const r = ev(s).byId.get(c.id)!; ok(r.def && Math.abs(pathBBox(r.def[0]).w - 160) > 1, 'a silhueta muda');
    const l = newObj('ellipse', 'Elipse', { x: 300, y: 300, rx: 130, ry: 26, fill: '#d1432f' }); s.objects.push(l); const q = bend(s, l.id, [330, 296]); near(q.low.d.joint.a, 0, 1e-9, 'elipse deitada dobra ao comprido'); near(q.low.p.px, 30, 0.01); eq([q.up.name, q.low.name], ['DobraB1', 'DobraB2'], 'letra seguinte'); return 'círculo e elipse alongada';
  } },
  { name: 'Dobra · forma personalizada, estrela e furo: só dobra o membro escolhido', fn: () => {
    const arm = parsePathD('M-160-14C-80-40-10-26 40-22C100-20 150-10 170 4C160 22 110 20 60 14C0 8-60 12-120 18C-150 22-172 4-160-14Z')[0], o = newObj('path', 'Braço', { x: 500, y: 300, fill: '#2e8c86', strokeWidth: 4 }, { path: arm }), s = stage(o), before = svg(s), { up, low } = bend(s, o.id, [530, 296]);
    eq(svg(s).replace(/<g transform="[^"]*"><\/g>/g, ''), before, 'aparência ao criar'); ok(Math.abs(Math.sin((low.d.joint.a * Math.PI) / 180)) < 0.25, 'corte perpendicular ao braço'); low.p.rotation = -75; const r = ev(s).byId.get(up.id)!; near(area(r.def![0]) / area(arm), 1, 0.08, 'área'); eq(removeJoint(s, low.id), up.id); eq([up.name, up.d.path], ['Braço', arm], 'original de volta');
    const st = newObj('star', 'Estrela', { x: 700, y: 360, radius: 120, inner: 0.45, points: 5 }), s2 = stage(st), q = bend(s2, st.id, [700, 285]); q.low.p.rotation = 50; const d = ev(s2).byId.get(st.id)!.def![0]; const tips = starPts(5, 120, 0.45); for (const i of [2, 4, 6, 8]) near(closestOnPath(d, ...tips[i]).d, 0, 0.05, `ponta ${i / 2 + 1} não se mexe`); ok(closestOnPath(d, ...tips[0]).d > 20, 'a ponta escolhida dobra');
    const ring = parsePathD('M-30-150H30V150H-30ZM-12 60H12V100H-12ZM-12-100H12V-60H-12Z'), h = newObj('path', 'Régua', { x: 300, y: 360 }, { path: ring[0], sub: ring.slice(1), evenodd: true }), s3 = stage(h), w = bend(s3, h.id, [300, 360]); w.low.p.rotation = 90; const e3 = ev(s3).byId.get(h.id)!.def!; eq(e3.length, 3, 'furos mantidos'); const cy = (pd: PathData) => { const b = pathBBox(pd); return [b.x + b.w / 2, b.y + b.h / 2]; }; near(cy(e3[1])[0], -80, 0.5, 'furo de baixo acompanha'); near(cy(e3[2])[1], -80, 0.01, 'furo de cima parado'); return 'braço, estrela de 5 pontas e forma com dois furos';
  } },
  { name: 'Dobra · casos em que dividir mudaria o desenho usam deformação; o que não dobra é explicado', fn: () => {
    const mk = (d = {}, p = {}) => { const o = lineObj(curve(), p, d), s = stage(o); return spotAt(s, ev(s), o.id)!.mode; };
    eq([mk(), mk({ paint: { k: 'solid' } }, { fill: '#e3ae36' }), mk({}, { stroke: '#d1432f80' }), mk({ stroke: { cap: 'round', join: 'round', dash: '', o: 1, w2: 4, c2: '#000000', vs: 1, ve: 1 } }), mk({ stroke: { cap: 'square', join: 'round', dash: '', o: 1, w2: 0, vs: 1, ve: 1 } })], ['line', 'skin', 'skin', 'skin', 'skin'], 'mecanismo');
    const f = lineObj(curve(), { fill: '#e3ae36' }, { paint: { k: 'solid' } }), s = stage(f), before = svg(s), q = bend(s, f.id); eq(svg(s).replace(/<g transform="[^"]*"><\/g>/g, ''), before, 'preenchimento aberto intacto'); q.low.p.rotation = 40; ok(ev(s).byId.get(f.id)!.def, 'linha com preenchimento dobra inteira');
    for (const type of ['text', 'image', 'group', 'face'] as const) ok(bendProblem(s, newObj(type)).length > 20, type + ' tem explicação'); const lock = newObj('rect'); lock.locked = true; ok(bendProblem(s, lock), 'bloqueado'); return 'traço simples divide; os outros 4 casos deformam';
  } },
  { name: 'Dobra · corrente de várias partes, remoção, inversão e ajuste do lugar', fn: () => {
    const o = lineObj(curve()), s = stage(o), src = clone(o.d.path), a = bend(s, o.id, [560, 235]), b = bend(s, a.low.id, [680, 330]), c = bend(s, a.up.id, [500, 290]);
    eq(rigParts(s, rigRoot(s, b.low.id)!).map((x) => x.name), ['DobraA1', 'DobraA4', 'DobraA2', 'DobraA3'], 'ordem da corrente'); for (const x of [a.low, b.low, c.low]) x.p.rotation = 35; for (const p of rigParts(s, o).slice(1)) near(gap(s, p.parent!, p.id, 0), 0, 1e-6, p.name);
    eq(removeAllJoints(s, b.low.id), o.id); eq(s.objects.length, 1); eq(o.name, 'Linha', 'nome original'); near(polyLen(flatten(o.d.path, 1)), polyLen(flatten(src, 1)), 0.05); eq(o.d.path.n.length, src.n.length, 'nós do corte dissolvidos');
    const l = lineObj(mkPath([[-100, 0], [100, 0]])), s2 = stage(l), q = bend(s2, l.id); q.low.p.rotation = 50; q.up.p.rotation = 15; const pts = drawn(s2, [q.up.id, q.low.id]).flat(); eq(reverseRig(s2, ev(s2), l.id), '', 'inverter linha'); const root = rigRoot(s2, l.id)!; eq([root.id, root.name, l.name, l.parent], [q.low.id, 'DobraA1', 'DobraA2', q.low.id], 'a ponta passou a ombro'); const now = drawn(s2, [q.up.id, q.low.id]).flat(); pts.forEach((p, i) => near(Math.hypot(p[0] - now[i][0], p[1] - now[i][1]), 0, 1e-6, 'pose mantida')); near(gap(s2, root.id, l.id, 0), 0, 1e-6);
    ok(moveJoint(s2, ev(s2), l.id, ...ap(ev(s2).byId.get(root.id)!.m, 60, 0)), 'mover a articulação'); near(gap(s2, root.id, l.id, 0), 0, 1e-6, 'ajuste mantém ligado');
    const r = newObj('rect', 'Perna', { x: 400, y: 300, w: 40, h: 240 }), s3 = stage(r), k = bend(s3, r.id); bend(s3, r.id, [400, 380]); s3.objects.filter((x) => x.type === 'bone').forEach((x) => (x.p.rotation = 25)); const e0 = ev(s3).byId.get(r.id)!, w0 = flatten(transformPath(e0.def![0], e0.m), 3); eq(reverseRig(s3, ev(s3), r.id), '', 'inverter forma'); const e1 = ev(s3).byId.get(r.id)!, w1 = transformPath(e1.def![0], e1.m); for (const [x, y] of w0) near(closestOnPath(w1, x, y).d, 0, 0.6, 'pose da forma mantida'); k.low.p.rotation = 0; return '4 partes ligadas; original recuperado; inversão sem salto';
  } },
  { name: 'Dobra · animação: cada parte com as suas chaves e sempre ligada', fn: () => {
    const o = lineObj(curve()), s = stage(o), { up, low } = bend(s, o.id); keyRig(s, ev(s), low.id, 0); eq([Object.keys(s.tracks[up.id]).sort(), Object.keys(s.tracks[low.id])], [['rotation', 'x', 'y'], ['rotation']], 'chaves da pose');
    setProp(s, up.id, 'rotation', -50, 24, true); setProp(s, low.id, 'rotation', 95, 12, true); setProp(s, low.id, 'rotation', -20, 36, true); setProp(s, up.id, 'x', 760, 36, true); let far = 0; for (let f = 0; f < 48; f += 0.5) far = Math.max(far, gap(s, up.id, low.id, f)); near(far, 0, 1e-6, 'folga na animação');
    const m = ev(s, 6).byId.get(low.id)!.p.rotation; ok(m > 1 && m < 94, 'interpolação entre poses'); eq(s.tracks[up.id].rotation.k.map((k) => k.f), [0, 24]); eq(s.tracks[low.id].rotation.k.map((k) => k.f), [0, 12, 36], 'faixas independentes');
    // puxar a ponta: os comprimentos não mudam e a ponta chega ao alvo
    const e = ev(s, 12), tip = tipOf(s, e, low)!, to: [number, number] = [tip[0] - 25, tip[1] - 30], q = pullTip(s, e, low.id, tip, to)!; for (const x of q) setProp(s, x.id, 'rotation', x.rotation, 12, true); const t2 = tipOf(s, ev(s, 12), low)!; near(Math.hypot(t2[0] - to[0], t2[1] - to[1]), 0, 0.05, 'a ponta chega ao dedo');
    const r = newObj('rect', 'Perna', { x: 300, y: 300, w: 40, h: 200 }), g = newObj('ellipse', 'Pé', { x: 300, y: 408, rx: 30, ry: 12 }); s.objects.push(r, g); const k = bend(s, r.id), h = placeLayer(s, 24, 0, g.id, k.low.id, null); eq(h, '', 'prender o pé'); setProp(s, k.low.id, 'rotation', 90, 24, true); setProp(s, k.low.id, 'rotation', 0, 0, true); const p0 = ev(s, 0).byId.get(g.id)!.m, p1 = ev(s, 24).byId.get(g.id)!.m; near(p0[4], 300, 1e-6); near(p1[4], 300 - 108, 1e-6, 'pé acompanha a canela'); near(p1[5], 300, 1e-6); return '96 meios-quadros sem folga; peça presa acompanha';
  } },
  { name: 'Dobra · desfazer/refazer, duplicar, agrupar, apagar e biblioteca', fn: () => {
    const p = blankProject('t'), a = lineObj(mkPath([[-100, 0], [100, 0]])), b = newObj('rect', 'Retângulo', { x: 300, y: 300, w: 40, h: 200 }); p.scenes[0].shots[0].objects.push(a, b); const before = clone(p); let id = '';
    const next = produce(p, (d) => { const s = shotOf(d, p.scenes[0].shots[0].id), e = evalShot(p.scenes[0].shots[0], 0, 24); createJoint(s, e, spotAt(p.scenes[0].shots[0], e, a.id)!); id = createJoint(s, e, spotAt(p.scenes[0].shots[0], e, b.id)!)!.lower; }); eq(p, before, 'o estado anterior fica intacto para desfazer'); eq(next.scenes[0].shots[0].objects.map((x) => x.name), ['DobraA1', 'DobraA2', 'DobraB1', 'DobraB2'], 'uma só operação');
    const s = clone(next.scenes[0].shots[0]); objOf(s, id)!.p.rotation = 40; const [c] = duplicateObjs(s, [a.id]), [d] = duplicateObjs(s, [b.id]); eq([rigParts(s, rigRoot(s, c)!).map((x) => x.name), rigParts(s, rigRoot(s, d)!).map((x) => x.name)], [['DobraC1', 'DobraC2'], ['DobraD1', 'DobraD2']], 'cópias com nomes únicos'); eq(new Set(s.objects.map((x) => x.name)).size, s.objects.length, 'sem nomes repetidos'); ok(ev(s).byId.get(d)!.def, 'a cópia da forma também dobra');
    const g = groupAny(s, 24, 0, [s.objects.find((x) => x.name === 'DobraC2')!.id, d])!; ok(g && rigRoot(s, s.objects.find((x) => x.name === 'DobraC2')!.id)?.parent === g, 'agrupar leva o membro inteiro'); deleteObjs(s, [id]); ok(objOf(s, b.id) && !objOf(s, id) && objOf(s, b.id)!.name === 'Retângulo', 'apagar a parte retira a dobra e mantém a forma'); const n = s.objects.length; deleteObjs(s, [c]); eq(s.objects.length, n - 2, 'apagar o braço apaga o antebraço');
    const item = { id: 'x', kind: 'object', name: 'x', objects: next.scenes[0].shots[0].objects, tracks: {}, ik: [], ext: [0, 0, 1, 1] as any, license: '' }; instantiate(s, item, [0, 0], null); eq(new Set(s.objects.map((x) => x.name)).size, s.objects.length, 'inserir da biblioteca não repete nomes'); return 'operações existentes preservam as ligações';
  } },
  { name: 'Dobra · guardar e reabrir (.vanim 4 e navegador), ficheiros antigos e reparação', fn: async () => {
    const p = blankProject('Dobras'), s = p.scenes[0].shots[0], a = lineObj(curve()), b = newObj('rect', 'Retângulo', { x: 300, y: 300, w: 40, h: 200, strokeWidth: 3 }); s.objects.push(a, b); const old = await parseProject((await serializeProject(clone(p), {})).bytes); eq(old.doc.version, 1, 'sem dobras, o ficheiro continua legível em versões antigas');
    const x = bend(s, a.id), y = bend(s, b.id); x.low.name = 'Antebraço'; for (const [o, v] of [[x.low, 60], [y.low, -70]] as const) { setProp(s, o.id, 'rotation', 0, 0, true); setProp(s, o.id, 'rotation', v, 20, true); } const shots = [0, 9, 20].map((f) => svg(s, f));
    const back = await parseProject((await serializeProject(p, {})).bytes); eq([back.doc.version, back.issues], [4, []], 'versão 4 sem avisos'); const same = (q: Project, m: string) => { [0, 9, 20].forEach((f, i) => eq(svg(q.scenes[0].shots[0], f), shots[i], `${m}, quadro ${f}`)); eq(q.scenes[0].shots[0].objects.map((o) => o.name), s.objects.map((o) => o.name), 'nomes'); }; same(back.doc.project, 'ficheiro');
    await saveProject(p); same((await loadProject(p.id))!, 'navegador'); await deleteProject(p.id); const bad = clone(p); bad.scenes[0].shots[0].objects.find((o) => o.id === y.low.id)!.parent = 'inexistente'; ok(validateProject(bad).some((m) => m.includes('dobra')), 'dobra órfã é avisada e mantida solta'); return 'mesmo SVG nos 3 quadros comparados, por ficheiro e por IndexedDB';
  } },
  { name: 'Dobra · exportação: SVG animado e SVG + dados levam o contorno dobrado', fn: () => {
    const p = blankProject('Dobras'), s = p.scenes[0].shots[0]; s.dur = 12; const b = newObj('rect', 'Retângulo', { x: 300, y: 300, w: 40, h: 200 }); s.objects.push(b); const { low } = bend(s, b.id); setProp(s, low.id, 'rotation', 0, 0, true); setProp(s, low.id, 'rotation', 90, 11, true); const q = buildAnimatedSVG(p, s); ok(q.svg.includes('attributeName="d"') && !q.report.unsupported.length, 'animação do contorno'); const j: any = buildSvgPlusData(p, s); const data = JSON.stringify(j); ok(data.includes('data-skin') && data.includes('shapes'), 'dados por quadro');
    // regressão do exportador: opacidade fixa numa camada animada, e camada que só aparece depois do 1.º quadro
    const sh = newObj('ellipse', 'Sombra', { x: 100, y: 500, opacity: 0.2 }), late = newObj('rect', 'Tardio', { x: 200, y: 100, opacity: 0 }); s.objects.push(sh, late); setProp(s, sh.id, 'x', 100, 0, true); setProp(s, sh.id, 'x', 300, 11, true); setProp(s, late.id, 'opacity', 0, 0, true, 'hold'); setProp(s, late.id, 'opacity', 1, 6, true, 'hold'); const a = buildAnimatedSVG(p, s).svg; ok(new RegExp(`data-id="${sh.id}" opacity="0.2"`).test(a), 'opacidade fixa mantida'); ok(a.includes(`data-id="${late.id}"`), 'camada tardia incluída'); return `${q.report.animatedProps} propriedades animadas`;
  } },
  { name: 'Dobra · sítio sugerido: lado certo, contacto com o corpo e pré-visualização', fn: () => {
    const body = newObj('rect', 'Tronco', { x: 600, y: 300, w: 120, h: 220 }), arm = lineObj(mkPath([[-200, 0], [20, 0]]), { x: 560, y: 240 }), s = stage(body, arm), e = ev(s), q = spotAt(s, e, arm.id)!; eq(q.end, 0, 'o ombro é a ponta que toca o tronco, mesmo desenhada por último'); const r = createJoint(s, e, q)!; near(pivotOf(ev(s).byId.get(r.upper)!)[0], 580, 1e-6, 'pivô no ombro'); near(gap(s, r.upper, r.lower, 0), 0, 1e-6); eq(objOf(s, r.lower)!.d.joint.end, 0);
    const v = newObj('rect', 'Perna', { x: 900, y: 300, w: 200, h: 40, rotation: 90 }), s2 = stage(v), a = spotAt(s2, ev(s2), v.id)!, w = spotPreview(ev(s2), a)!; near(w.dot[0], 900, 1e-6); ok(w.low.every(([, y]) => y > 299), 'no palco, a parte de baixo é a que mexe'); const f = spotPreview(ev(s2), flipSpot(a))!; ok(f.low.every(([, y]) => y < 301), 'trocar o lado');
    const c = lineObj(curve(), {}, { path: { ...curve(), closed: true }, paint: { k: 'solid' } }); const s3 = stage(c); ok(spotOnSegment(s3, ev(s3), c.id, 1, 0.4)?.mode === 'skin', 'segmento de forma fechada'); const g = lineObj(mkPath([[0, 0], [50, 0], [100, 40]])); const s4 = stage(g); ok(spotOnSegment(s4, ev(s4), g.id, 1, 0)?.mode === 'line', 'nó existente'); eq(spotOnSegment(s4, ev(s4), g.id, 0, 0), null, 'a ponta não dobra'); void mul; return 'ombro pelo contacto, por cima ou pelo pivô';
  } },
];
const pathOf = (s: Shot, id: string): PathData => { const r = ev(s).byId.get(id)!, b = bentOf({ ...r, skin: r.skin!.map((j) => ({ ...j, m: [1, 0, 0, 1, 0, 0] as any, rot: 0 })) } as any)!; return b.paths[0]; };
