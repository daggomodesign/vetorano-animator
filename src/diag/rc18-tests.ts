// RC18: apagar vários projetos, palma ao apontar, ombros em corpos largos, barbas com a boca à vista, nomes e personagens de gerações anteriores.
import type { Shot } from '../core/types';
import { clone } from '../core/util';
import { evalShot, newShot } from '../engine/scene';
import { blankProject } from '../content/projects';
import { deleteProjects, listProjects, loadProject, saveProject } from '../io/db';
import { buildSkeleton, CHAR_STYLES } from '../rig/characters';
import { build, idOf } from '../lab/build';
import { byKey, handValue } from '../lab/frames';
import { fixRecipe, GEN, inGen, measure, newClip, newRecipe, noEdits, type ActionId, type Recipe, type Style } from '../lab/model';
import { STARTERS } from '../lab/starters';
import { labShot } from '../lab/store';
import { absorb, place, tracksOf } from '../lab/sync';

const ok = (c: any, m: string) => { if (!c) throw new Error(m); };
const rec = (parts: Partial<Recipe['parts']>, style: Style = 'upa', action: ActionId = 'idle', w = 1): Recipe => { const r = newRecipe('Teste'); return { ...r, style, parts: { ...r.parts, ...parts }, adj: w === 1 ? {} : { body: { w } }, clips: [newClip(action)] }; };
const BODIES = ['magro', 'medio', 'crianca', 'pera', 'redondo', 'forte'], ARMS = ['normal', 'fino', 'forte', 'cone', 'fofo'], STYLES: Style[] = ['upa', 'cartoon'];
/** Plano tal como a versão da geração `g` o deixou no projeto. */
function oldShot(r: Recipe, g: number): { sh: Shot; id: string } {
  const sh = newShot('antigo', 96); sh.objects = inGen(g, () => build({ ...r, ed: noEdits() })); const root = sh.objects[0]; root.p.x = 300; root.p.y = 500; root.d.lab = { ...clone(r), v: 2, g };
  const T = inGen(g, () => tracksOf(r, 24, root)); for (const k in T) { const o = k === 'root' ? root : sh.objects.find((x) => x.id === idOf(k)); if (o) sh.tracks[o.id] = clone(T[k]); } return { sh, id: root.id };
}

export const RC18: { name: string; fn: () => string | Promise<string> }[] = [
  { name: 'RC18 · Projetos: apagar vários de uma vez só mexe nos escolhidos', fn: async () => {
    const ps = ['a', 'b', 'c'].map((n) => blankProject('lote ' + n)); for (const p of ps) await saveProject(p);
    const r = await deleteProjects([ps[0].id, ps[2].id]), left = new Set((await listProjects()).map((m) => m.id));
    ok(r.done.length === 2 && !r.failed.length, 'resposta'); ok(!left.has(ps[0].id) && left.has(ps[1].id) && !left.has(ps[2].id), 'ficou o que não foi escolhido'); ok(await loadProject(ps[0].id) === null, 'dados apagados'); await deleteProjects([ps[1].id]); return '2 de 3 apagados';
  } },
  { name: 'RC18 · Apontar de frente mostra a palma em todos os quadros', fn: () => {
    let n = 0; for (const style of STYLES) for (const hands of ['quatro', 'cinco', 'simples', 'luvas']) { const sh = labShot(rec({ hands }, style, 'point'), 0, 24, true); for (let f = 0; f <= 96; f += 4) { const ev = evalShot(sh, f, 24), on = (k: string) => { const q = ev.byId.get(idOf(`front/handR.${k}`)); return !!q && !q.off; }; ok(on('pointp') && on('pointf') && !on('point'), `${style} ${hands} quadro ${f}`); n++; } }
    const sh = labShot(rec({}), 0, 24, false), ev = evalShot(sh, 0, 24); ok(handValue((p) => Number(byKey(ev, 'front', p)?.p.rotation), 'front', 'handR', 3) === 10, 'galeria de mãos'); return `${n} quadros`;
  } },
  { name: 'RC18 · Ombros: os braços nascem na borda do tronco e pendem ao lado do corpo', fn: () => {
    let n = 0; for (const style of STYLES) for (const body of BODIES) for (const arms of ARMS) for (const w of [0.7, 1, 1.3, 1.6]) {
      const r = rec({ body, arms }, style, 'idle', w), m = measure(r, 'front'), ev = evalShot(labShot(r, 0, 24, true), 0, 24), S = byKey(ev, 'front', 'armR')!, E = byKey(ev, 'front', 'foreR')!, tag = `${style} ${body} ${arms} ×${w}`;
      ok(m.shS >= m.SW - 4.5 && m.shS < m.SW, tag + ': ombro fora da borda'); ok(m.shS - m.ar.R[0] > 0.5, tag + ': braços juntam-se no peito'); ok(Math.abs(E.m[4]) >= Math.abs(S.m[4]) && Math.abs(E.m[4]) + m.ar.R[1] > m.WA, tag + ': cotovelo sobre a barriga'); n++;
    } return `${n} proporções`;
  } },
  { name: 'RC18 · Barbas: a boca fica sobre a pele e os olhos livres', fn: () => {
    let n = 0; for (const style of STYLES) for (const head of ['redonda', 'oval', 'quadrada', 'coracao', 'pera']) for (const beard of ['cheia', 'bloco', 'cavanhaque', 'bigode', 'geometrico']) for (const [i, v] of ['front', 'q', 'side'].entries()) for (const h of [0.6, 1, 1.6]) {
      const r = rec({ head, beard }, style); r.adj = { beard: { h } }; const objs = labShot(r, i, 24, false).objects, get = (k: string) => objs.find((o) => o.d.lk === `${v}/${k}`)!, eye = get('eyeR').p.y, mouth = get('mouth').p, tag = `${style} ${head} ${beard} ${v} ×${h}`;
      const hair = objs.filter((o) => /\/(beard|must|goat)$/.test(o.d.lk ?? '')); ok(hair.length, tag + ': sem barba');
      for (const o of hair) { const p: { x: number; y: number }[] = o.d.path!.n; ok(p.every((q) => Number.isFinite(q.x) && Number.isFinite(q.y)), tag + ': caminho inválido'); if (!o.d.lk.endsWith('beard')) ok(p.every((q) => q.y > eye + 4), tag + ': tapa os olhos'); let inside = false; for (let a = 0, b = p.length - 1; a < p.length; b = a++) if (p[a].y > mouth.y + 1 !== p[b].y > mouth.y + 1 && mouth.x < ((p[b].x - p[a].x) * (mouth.y + 1 - p[a].y)) / (p[b].y - p[a].y) + p[a].x) inside = !inside; ok(!inside, tag + ': tapa a boca (' + o.name + ')'); } n++;
    } return `${n} combinações`;
  } },
  { name: 'RC18 · Personagens das gerações 17 e 18: nada muda sozinho, retoques e nome preservados', fn: () => {
    let n = 0; for (const g of [17, 18]) for (const a of ['idle', 'point', 'walk'] as const) for (const r0 of [rec({ body: 'redondo', beard: 'cheia' }, 'upa', a), rec({ body: 'forte', beard: 'bloco' }, 'cartoon', a)]) {
      const r = { ...r0, name: 'Baltazar' }, { sh, id } = oldShot(r, g), clean = absorb(sh, id, 24), tag = `g${g} ${a} ${r.style}`;
      ok(!Object.keys(clean.ed.layers).length && !Object.keys(clean.ed.tracks).length, tag + ': o desenho antigo foi tomado por retoque: ' + Object.keys({ ...clean.ed.layers, ...clean.ed.tracks }).slice(0, 3));
      const at = (k: string) => sh.objects.find((o) => o.d.lk === k)!; at('front/handR.point').p.fill = '#00ff00'; at('front/beard').p.fill = '#ff0000'; const ids = new Set(sh.objects.map((o) => o.id)), arm = at('front/armR').id, back = absorb(sh, id, 24), rep = place(sh, back, 24, { x: 0, y: 0, scale: 1 }, id);
      ok(!rep.notes.length, tag + ': ' + rep.notes[0]); const root = sh.objects.find((o) => o.id === id)!; ok(root && root.name === 'Baltazar' && root.p.x === 300, tag + ': nome ou lugar mudou'); ok(at('front/armR').id === arm && ids.has(arm), tag + ': ids'); ok(at('front/beard').p.fill === '#ff0000', tag + ': cor da barba'); ok(at('front/handR.pointp').p.fill === '#00ff00', tag + ': cor da mão no lado da palma'); ok(root.d.lab.g === GEN, tag + ': geração'); n++;
    } return `${n} personagens antigos`;
  } },
  { name: 'RC18 · Nomes: sem rótulos nem repetições; os nomes antigos continuam a abrir', fn: () => {
    const names = [...CHAR_STYLES.map((s) => s.name), ...STARTERS.map((s) => s.name)]; ok(new Set(names).size === names.length, 'nome repetido'); ok(names.every((n) => /^\p{Lu}\p{Ll}{4,}$/u.test(n)), 'nome com título, sigla ou rótulo');
    const now = buildSkeleton(CHAR_STYLES[3]).objects.map((o) => o.d.path), was = buildSkeleton({ ...CHAR_STYLES[3], cut: undefined, name: 'Kenji (executivo)' }).objects.map((o) => o.d.path); ok(JSON.stringify(now) === JSON.stringify(was), 'desenho do nome antigo'); ok(fixRecipe({ name: 'Dona Flor' }).name === 'Dona Flor', 'receita antiga'); return names.join(', ');
  } },
];
