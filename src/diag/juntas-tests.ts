// Verificações das uniões entre peças, da ordem de desenho e da migração do rig antigo. Correm em `selftests.ts`.
import { FLEX_DEFAULT } from '../engine/flex';
import type { Obj, PathData, Shot } from '../core/types';
import { deleteObjs, duplicateObjs, objOf, reorder } from '../core/ops';
import { createJoint, isPin, limbParts, moveJoint, partOf, pivotOf, pullTip, rigParts, rigRoot, spotAt, straighten, tipOf } from '../core/joints';
import { joinMany, joinPieces, joinProblem, rebase, separate, setDepth, suggestJoin } from '../core/join';
import { oldBones, upgradeRig } from '../core/upgrade';
import { paintOrder } from '../engine/order';
import { patchOf } from '../core/shapes';
import { evalShot, newObj, newShot } from '../engine/scene';
import { contentSVG } from '../engine/render';
import { ap, mkPath } from '../engine/geom';
import { parsePathD } from '../io/svgimport';
import { parseProject, serializeProject, validateProject } from '../io/native';
import { buildAnimatedSVG, buildSvgPlusData } from '../io/export';
import { applyMotion, buildCharacter, buildSkeleton, CHAR_STYLES, MOTIONS } from '../rig/characters';
import { blankProject, TEMPLATES } from '../content/projects';
import { buildTokyoChase } from '../content/tokyo';
import { clone } from '../core/util';

const ok = (c: unknown, m: string) => { if (!c) throw new Error(m); };
const eq = (a: unknown, b: unknown, m = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m}: esperado ${JSON.stringify(b)}, obtido ${JSON.stringify(a)}`); };
const near = (a: number, b: number, e = 1e-3, m = '') => { if (!(Math.abs(a - b) <= e)) throw new Error(`${m} ${a} ≠ ${b} (±${e})`); };
const ev = (s: Shot, f = 0) => evalShot(s, f, 24);
const shape = (name: string, d: string, x: number, y: number, p = {}, extra = {}) => newObj('path', name, { x, y, fill: '#d1432f', strokeWidth: 0, ...p }, { path: parsePathD(d)[0], ...extra });
const line = (name: string, path: PathData, x: number, y: number, p = {}) => newObj('path', name, { x, y, fill: 'none', stroke: '#1f6b74', strokeWidth: 16, ...p }, { path, paint: { k: 'none' } });
const stage = (...o: Obj[]) => { const s = newShot('Juntas', 48); s.objects.push(...o); return s; };

/** O que se vê: onde está cada desenho e, entre os que se cruzam, qual fica por cima. */
function look(s: Shot, f = 0) { const e = ev(s, f), order = paintOrder(e.roots, e.byId).map((r) => r.o.id); return { order, m: new Map(order.map((id) => [id, (patchOf(e.byId.get(id)!)?.poly ?? []).flat()])) }; }
function same(a: ReturnType<typeof look>, b: ReturnType<typeof look>, touching: [string, string][], msg: string) {
  for (const [id, m] of a.m) { const n = b.m.get(id); ok(n, msg + ': desenho em falta'); eq(n!.length, m.length, msg); m.forEach((v, i) => near(v, n![i], 1e-3, `${msg}: ${id}`)); }
  for (const [p, q] of touching) ok(a.order.indexOf(p) < a.order.indexOf(q) === b.order.indexOf(p) < b.order.indexOf(q), msg + ': ordem trocada');
}
/** Personagem desenhado aos poucos: perna, tronco por cima, sapato, dois braços e cabeça. */
function doll() {
  const leg = shape('Perna', 'M-16-90H16L12 90H-12Z', 600, 430), torso = shape('Tronco', 'M-60-90H60L50 90H-50Z', 600, 280, { fill: '#e3ae36' }), shoe = shape('Sapato', 'M-16-14H16L46 14H-16Z', 604, 522, { fill: '#333333' });
  const far = line('Braço de trás', mkPath([[0, 0], [0, 130]]), 640, 215), near2 = line('Braço da frente', mkPath([[0, 0], [0, 130]]), 565, 215), head = newObj('ellipse', 'Cabeça', { x: 600, y: 140, rx: 52, ry: 60, fill: '#c98a5c' });
  return { s: stage(far, leg, torso, shoe, near2, head), leg, torso, shoe, far, near: near2, head };
}
const crossings = (d: ReturnType<typeof doll>): [string, string][] => [[d.leg.id, d.torso.id], [d.leg.id, d.shoe.id], [d.far.id, d.torso.id], [d.torso.id, d.near.id], [d.torso.id, d.head.id]];
const join = (s: Shot, a: Obj, b: Obj, f = 0) => { const e = ev(s, f), j = suggestJoin(s, e, a.id, null, b.id); ok(j, `sem sugestão para ${a.name} → ${b.name}`); eq(joinPieces(s, 24, f, j!), '', 'unir'); return j!; };

export const JUNTAS: { name: string; fn: () => any }[] = [
  { name: 'União · perna, tronco e sapato: o desenho não muda e a hierarquia fica certa', fn: () => {
    const d = doll(), { s, leg, torso, shoe } = d, before = look(s);
    const auto = suggestJoin(s, ev(s), shoe.id)!; eq([auto.child, auto.parent], [shoe.id, leg.id], 'o sapato procura a perna sozinho'); near(auto.y, 514, 12, 'junta no tornozelo');
    // desenhar o tronco e unir: a perna é que se prende a ele, por ser menor
    const j = suggestJoin(s, ev(s), torso.id, null, leg.id)!; eq([j.child, j.parent], [leg.id, torso.id], 'a peça maior é a base'); eq(joinPieces(s, 24, 0, j), '', 'perna no tronco'); join(s, shoe, leg);
    same(before, look(s), crossings(d), 'ao unir'); eq([leg.parent, shoe.parent, torso.parent], [torso.id, leg.id, null], 'hierarquia'); eq(rigRoot(s, shoe.id)!.id, torso.id, 'base da figura'); eq([leg.name, shoe.name], ['Perna', 'Sapato'], 'nomes mantidos');
    // girar o sapato: rígido, em torno do tornozelo; a perna não se mexe
    const at = pivotOf(ev(s).byId.get(shoe.id)!), m0 = ev(s).byId.get(leg.id)!.m; shoe.p.rotation += 35; const r = ev(s).byId.get(shoe.id)!, at1 = pivotOf(r); near(at1[0], at[0], 1e-6); near(at1[1], at[1], 1e-6); eq(ev(s).byId.get(leg.id)!.m, m0, 'a perna fica'); ok(!r.skin, 'o sapato não ganha dobras');
    // rc.12: a união nova nasce com a elasticidade padrão; o sapato deforma junto à junta (união presa). Com 0 gira inteiro.
    ok(shoe.d.joint.flex === FLEX_DEFAULT && !!r.def, 'união nova: elasticidade padrão, e a junta do sapato deforma'); shoe.d.joint.flex = 1; ok(!!ev(s).byId.get(shoe.id)!.def, 'no máximo a junta do sapato continua a deformar'); shoe.d.joint.flex = FLEX_DEFAULT; const drawn = JSON.stringify(shoe.p) + JSON.stringify(shoe.d.path ?? null); ev(s); ok(JSON.stringify(shoe.p) + JSON.stringify(shoe.d.path ?? null) === drawn, 'a deformação não é escrita no desenho');
    const soft = shoe.d.joint.flex; shoe.d.joint.flex = 0; const stiff = ev(s).byId.get(shoe.id)!; ok(!stiff.def && !stiff.skin, 'com elasticidade 0, o sapato não se deforma'); shoe.d.joint.flex = soft;
    // girar a perna leva o sapato; girar o tronco leva tudo
    leg.p.rotation -= 40; const moved = pivotOf(ev(s).byId.get(shoe.id)!); ok(Math.hypot(moved[0] - at[0], moved[1] - at[1]) > 40, 'o sapato acompanha a perna'); torso.p.x += 100; near(pivotOf(ev(s).byId.get(shoe.id)!)[0], moved[0] + 100, 1e-6, 'a base move tudo');
    return 'aparência igual; sapato gira 35° sem deformar';
  } },
  { name: 'União · várias de uma vez escolhe a base e liga cada peça à vizinha', fn: () => {
    const d = doll(), { s } = d, before = look(s), r = joinMany(s, 24, 0, s.objects.map((o) => o.id)); eq([r.base, r.joined.length, r.why], [d.torso.id, 5, ''], 'base e uniões');
    eq([d.leg.parent, d.shoe.parent, d.far.parent, d.near.parent, d.head.parent], [d.torso.id, d.leg.id, d.torso.id, d.torso.id, d.torso.id], 'cada peça na vizinha'); same(before, look(s), crossings(d), 'ao unir tudo');
    const a = pivotOf(ev(s).byId.get(d.near.id)!); near(a[1], 215, 1, 'o braço prende-se pela ponta de cima'); eq(rigParts(s, d.torso).length, 6, 'figura'); return 'tronco é a base; 5 uniões; nenhum desenho mudou';
  } },
  { name: 'União · joelho (dobra) e tornozelo (união) na mesma perna', fn: () => {
    const d = doll(), { s, leg, shoe } = d; let e = ev(s); const made = createJoint(s, e, spotAt(s, e, leg.id, [600, 430])!)!, shin = objOf(s, made.lower)!; eq([leg.name, shin.name], ['Perna', 'Perna 2'], 'o nome escolhido fica'); if (shin.d.joint.a > 180) throw new Error('lado errado');
    const j = join(s, shoe, leg); eq(shoe.parent, shin.id, 'o sapato fica na parte de baixo'); ok(j.y > 480, 'no tornozelo'); const p0 = pivotOf(ev(s).byId.get(shoe.id)!); shin.p.rotation = 60; const p1 = pivotOf(ev(s).byId.get(shoe.id)!); ok(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) > 50, 'o sapato acompanha o joelho');
    eq(limbParts(s, leg).map((o) => o.id), [leg.id, shin.id], 'o sapato não é uma dobra da perna'); shoe.p.rotation += 20; straighten(s, shoe.id, 0, false); near(shoe.p.rotation, shoe.d.joint.r0, 1e-9, 'volta ao ângulo do desenho');
    // puxar o sapato dobra o joelho e mantém a inclinação do pé
    e = ev(s); const from = pivotOf(e.byId.get(shoe.id)!), to: [number, number] = [from[0] + 24, from[1] - 30], a0 = Math.atan2(e.byId.get(shoe.id)!.m[1], e.byId.get(shoe.id)!.m[0]), q = pullTip(s, e, shoe.id, from, to)!; eq(q.length, 3, 'coxa, canela e sapato'); for (const x of q) objOf(s, x.id)!.p.rotation = x.rotation;
    const r = ev(s).byId.get(shoe.id)!, got = pivotOf(r); near(got[0], to[0], 0.05, 'pé no sítio pedido X'); near(got[1], to[1], 0.05, 'pé no sítio pedido Y'); near(Math.atan2(r.m[1], r.m[0]), a0, 1e-6, 'inclinação do pé'); return 'sapato rígido na canela; puxar resolve as duas partes';
  } },
  { name: 'União · separar, trocar a base, ajustar a junta e apagar', fn: () => {
    const d = doll(), { s, leg, torso, shoe } = d; join(s, torso, leg); join(s, shoe, leg); const before = look(s);
    eq(separate(s, 24, 0, shoe.id), '', 'separar'); same(before, look(s), crossings(d), 'ao separar'); eq([shoe.parent, shoe.d.joint, shoe.d.back], [null, undefined, undefined], 'solta'); join(s, shoe, leg);
    eq(rebase(s, 24, 0, leg.id), '', 'trocar a base'); same(before, look(s), crossings(d), 'ao trocar a base'); eq([leg.parent, torso.parent, shoe.parent], [null, leg.id, leg.id], 'perna é a base'); eq(joinProblem(s, leg.id, shoe.id) !== '', true, 'sem ciclos');
    const m0 = ev(s).byId.get(shoe.id)!.m; ok(moveJoint(s, ev(s), shoe.id, 610, 505), 'mover junta'); ev(s).byId.get(shoe.id)!.m.forEach((v, i) => near(v, m0[i], 1e-6, 'mover a junta não desloca a peça')); const p = pivotOf(ev(s).byId.get(shoe.id)!); near(p[0], 610, 1e-6); near(p[1], 505, 1e-6);
    // apagar a base não apaga o que lhe estava unido
    deleteObjs(s, [leg.id]); eq(s.objects.map((o) => o.name).sort(), ['Braço da frente', 'Braço de trás', 'Cabeça', 'Sapato', 'Tronco'], 'apagar a perna'); eq([torso.parent, shoe.parent], [null, null], 'peças soltas no lugar'); look(s).m.get(torso.id)!.forEach((v, i) => near(v, before.m.get(torso.id)![i], 1e-3, 'tronco no lugar'));
    return 'nada se desloca';
  } },
  { name: 'União · peças giradas, em grupo, animadas e duplicadas', fn: () => {
    const base = newObj('rect', 'Corpo', { x: 500, y: 300, w: 160, h: 220, rotation: 25, scaleX: 1.2, fill: '#e3ae36' }), g = newObj('group', 'Mão', { x: 560, y: 420, rotation: -30, scaleX: 0.8, scaleY: 0.8 }), a = shape('Palma', 'M-30-30H30V30H-30Z', 0, 0), b = shape('Dedo', 'M-6 20H6V60H-6Z', 10, 0); a.parent = b.parent = g.id;
    const s = stage(base, g, a, b); s.tracks[g.id] = { rotation: { k: [{ f: 0, v: -30, i: 'linear' }, { f: 24, v: 40, i: 'linear' }] } }; const w0 = look(s, 0), w1 = look(s, 24); eq(joinPieces(s, 24, 0, { child: g.id, parent: base.id, x: 545, y: 400 }), '', 'unir grupo'); same(w0, look(s, 0), [[base.id, a.id]], 'quadro 0');
    // a rotação animada continua a ser a mesma, agora em torno da junta
    const e = ev(s, 24).byId.get(a.id)!.m; near(Math.atan2(e[1], e[0]), (40 * Math.PI) / 180, 1e-6, 'rotação animada'); near(e[0] * e[2] + e[1] * e[3], 0, 1e-9, 'a peça gira sem entortar, mesmo numa base esticada'); void w1; eq(partOf(s, b.id)!.id, g.id, 'tocar no dedo escolhe a mão'); ok(tipOf(s, ev(s), g), 'ponta do grupo');
    const [copy] = duplicateObjs(s, [g.id]); ok(!isPin(s, objOf(s, copy)) && objOf(s, copy)!.parent === null, 'RC11: a cópia nasce solta, fora da união'); ok(isPin(s, objOf(s, g.id)), 'e a original continua unida'); const t = stage(newObj('rect', 'Corpo', { x: 0, y: 0 }), newObj('rect', 'Peça', { x: 50, y: 0 })); t.tracks[t.objects[1].id] = { x: { k: [{ f: 0, v: 0, i: 'linear' }] } }; ok(/animad/.test(joinProblem(t, t.objects[1].id, t.objects[0].id)), 'posição animada é recusada com aviso'); return 'grupo inteiro unido sem se deslocar';
  } },
  { name: 'Ordem · «atrás de tudo» passa por trás das pernas e do tronco, em todas as saídas', fn: () => {
    const p = blankProject('t'), s = p.scenes[0].shots[0], g = newObj('group', 'Figura', { x: 300, y: 200 }), leg = newObj('rect', 'Perna', { w: 20, h: 100, y: 80 }, {}, g.id), body = newObj('group', 'Tronco', {}, { joint: { mode: 'pin' } }, g.id), cloth = newObj('rect', 'Roupa', { w: 60, h: 90 }, {}, body.id), arm = newObj('rect', 'Braço', { w: 14, h: 120, py: -50, y: -50 }, { joint: { mode: 'pin' } }, body.id);
    s.objects = [g, leg, body, cloth, arm]; s.dur = 12; s.tracks[body.id] = { rotation: { k: [{ f: 0, v: 0, i: 'linear' }, { f: 11, v: 40, i: 'linear' }] } }; const names = () => { const e = ev(s, 5); return paintOrder(e.roots, e.byId).map((r) => r.o.name); };
    eq(names(), ['Perna', 'Roupa', 'Braço'], 'à frente'); setDepth(s, arm.id, 'all'); eq(names(), ['Braço', 'Perna', 'Roupa'], 'atrás de tudo');
    const svg = contentSVG(ev(s, 5), { W: 1280, H: 720, quality: 'full' }), pos = (id: string) => svg.indexOf(`data-id="${id}"`); ok(pos(arm.id) > 0 && pos(arm.id) < pos(leg.id), 'pintado antes da perna'); eq(svg.split(`data-id="${arm.id}"`).length, 2, 'uma só vez'); ok(svg.includes(`data-ghost="${body.id}"`), 'segue o tronco'); ok(!contentSVG(ev(s, 5), { W: 1, H: 1, quality: 'full', ids: false }).includes('data-'), 'sem marcas quando não pedidas');
    const smil = buildAnimatedSVG(p, s).svg; ok(smil.split('type="rotate"').length >= 3, 'SVG animado: a transformação emprestada também se move'); ok(buildSvgPlusData(p, s).html.includes('data-ghost'), 'leitor de dados'); reorder(s, arm.id, 1); eq(names(), ['Perna', 'Braço', 'Roupa'], '«Trazer para a frente»: um passo'); reorder(s, arm.id, 1); eq(names()[2], 'Braço', '«Trazer para a frente»: dois passos'); reorder(s, arm.id, -1); reorder(s, arm.id, -1); eq(names()[0], 'Braço', '«Enviar para trás» repetido leva para trás de tudo'); return 'SVG, SVG animado e SVG com dados';
  } },
  { name: 'Migração · personagens com juntas são iguais ao esqueleto antigo em todos os quadros', fn: () => {
    let n = 0; const strip = (s: Shot, f: number) => contentSVG(ev(s, f), { W: 1, H: 1, quality: 'full', ids: false });
    for (const st of CHAR_STYLES) for (const m of MOTIONS) { const mk = (b: ReturnType<typeof buildCharacter>) => { const s = newShot('t', 40); s.objects = b.objects; s.ik = b.ik; applyMotion(s, b.rootId, m, 0, 'loop'); return s; }, a = mk(buildSkeleton(st)), b = mk(buildCharacter(st)); for (const f of [0, 5, 11, 19, 33]) { eq(strip(b, f) === strip(a, f), true, `${st.name} · ${m.name} · quadro ${f}`); n++; } }
    const c = buildCharacter(CHAR_STYLES[0]); eq([c.objects.filter((o) => o.type === 'bone' || o.type === 'ctrl').length, c.ik.length], [0, 0], 'sem ossos'); return `${n} quadros idênticos, 7 personagens × ${MOTIONS.length} movimentos`;
  } },
  { name: 'Migração · projeto antigo abre como estava; atualizar mantém o movimento, mesmo com IK', fn: async () => {
    const { project } = buildTokyoChase(), old = await parseProject((await serializeProject(clone(project), {})).bytes); eq(old.doc.version < 4, true, 'gravado no formato antigo'); eq(old.issues, [], 'sem reparos'); const shots = old.doc.project.scenes.flatMap((s) => s.shots); let bones = 0, worst = 0, baked = 0;
    for (const s of shots) {
      const n = oldBones(s).length; if (!n) continue; bones += n; const was = clone(s), leaves = s.objects.filter((o) => !['bone', 'ctrl', 'group'].includes(o.type)).map((o) => o.id), r = upgradeRig(s, 24); baked += r.baked.length; eq([oldBones(s).length, s.ik.length], [0, 0], s.name);
      for (let f = 0; f < s.dur; f += Math.max(1, Math.floor(s.dur / 12))) { const a = ev(was, f), b = ev(s, f); for (const id of leaves) { const p = ap(a.byId.get(id)!.m, 0, 60), q = ap(b.byId.get(id)!.m, 0, 60); worst = Math.max(worst, Math.hypot(p[0] - q[0], p[1] - q[1])); } }
    }
    ok(bones > 50, 'ossos'); ok(baked > 0, 'há IK ligada no exemplo'); ok(worst < 0.6, `desvio de ${worst.toFixed(2)} px`); eq(validateProject(old.doc.project), [], 'projeto válido depois'); return `${bones} ossos, ${baked} IK gravadas em chaves, desvio máximo ${worst.toFixed(2)} px`;
  } },
  { name: 'Templates · nenhum usa ossos ou IK; guardar e reabrir mantém as uniões', fn: async () => {
    let pins = 0; for (const t of TEMPLATES) { const { project } = t.build(), shots = project.scenes.flatMap((s) => s.shots); for (const s of shots) { eq([oldBones(s).length, s.ik.length], [0, 0], t.id); pins += s.objects.filter((o) => isPin(s, o)).length; } if (!['walker', 'stairs', 'fox-jump'].includes(t.id)) continue;
      const r = await parseProject((await serializeProject(project, {})).bytes); eq([r.doc.version, r.issues.length], [5, 0], t.id + ': formato'); const a = shots[0], b = r.doc.project.scenes[0].shots[0]; for (const f of [0, 20, 45, 70]) eq(contentSVG(ev(b, f), { W: 1, H: 1, quality: 'full' }) === contentSVG(ev(a, f), { W: 1, H: 1, quality: 'full' }), true, `${t.id} reaberto, quadro ${f}`); }
    return `${pins} uniões nos templates`;
  } },
  { name: 'Rapaz na escada · a Mão D fica atrás do corpo em todos os quadros', fn: () => {
    const s = TEMPLATES.find((t) => t.id === 'stairs')!.build().project.scenes[0].shots[0], body = ['Moletom', 'Barra', 'Bolsa', 'Coxa D', 'Coxa E', 'Couro', 'Rosto'], hand = objOf(s, s.objects.find((o) => o.name === 'Mão D')!.id)!, mine = new Set(s.objects.filter((o) => o.parent === hand.id).map((o) => o.id));
    for (let f = 0; f < s.dur; f++) { const e = ev(s, f), l = paintOrder(e.roots, e.byId), last = Math.max(...l.map((r, i) => (mine.has(r.o.id) ? i : -1))), first = Math.min(...l.map((r, i) => (body.includes(r.o.name) ? i : Infinity))); ok(last < first, `quadro ${f}: a mão passa à frente`); }
    eq(rigRoot(s, hand.id)!.name, 'Rapaz', 'uma só figura'); return `${s.dur} quadros`;
  } },
];
