// Geração 20: palmas que se encontram, contagem de dedos, vista de costas, expressões, fala, personagens anteriores e «ação a partir do quadro».
import type { Evald, R, Shot } from '../core/types';
import { clone } from '../core/util';
import { ap, flatten } from '../engine/geom';
import { paintOrder } from '../engine/order';
import { evalShot, newShot } from '../engine/scene';
import { build, idOf } from '../lab/build';
import { actionFrom } from '../lab/from';
import { GEN, inGen, newClip, newRecipe, noEdits, VIEWS, type ActionId, type Recipe, type Style, type View } from '../lab/model';
import { ACTIONS, cycleDur, plan } from '../lab/motion';
import { fingersOf, SMILE } from '../lab/art20';
import { labShot } from '../lab/store';
import { absorb, place, tracksOf } from '../lab/sync';

const ok = (c: any, m: string) => { if (!c) throw new Error(m); };
const STYLES: Style[] = ['upa', 'cartoon'], BODIES = ['magro', 'medio', 'crianca', 'pera', 'redondo', 'forte'], ARMS = ['normal', 'fino', 'forte'], VS: View[] = ['front', 'q', 'side', 'back'], HITS = [6, 17, 28, 39];
const rec = (action: ActionId, parts: Partial<Recipe['parts']> = {}, style: Style = 'upa'): Recipe => { const r = newRecipe('Teste'); return { ...r, style, parts: { ...r.parts, ...parts }, clips: [newClip(action)] }; };
const get = (ev: Evald, v: View, k: string): R => ev.byId.get(idOf(`${v}/${k}`))!;
/** Centro da palma no palco. */
const palm = (ev: Evald, v: View, q: 'R' | 'L') => ap(get(ev, v, 'hand' + q).m, 0, 7);
/** Desenho da mão que está à vista, em coordenadas do palco. */
const drawn = (ev: Evald, v: View, q: 'R' | 'L') => get(ev, v, 'hand' + q).kids.filter((k) => !k.off && k.o.d.path?.closed).flatMap((k) => flatten(k.o.d.path, 5).map(([x, y]) => ap(k.m, x, y)));
/** Plano tal como a geração `g` o deixou no projeto. */
function oldShot(r: Recipe, g: number, dur = 120): { sh: Shot; id: string } {
  const sh = newShot('antigo', dur); sh.objects = inGen(g, () => build({ ...r, ed: noEdits() })); const root = sh.objects[0]; root.p.x = 300; root.p.y = 500; root.d.lab = { ...clone(r), v: 2, g };
  const T = inGen(g, () => tracksOf(r, 24, root)); for (const k in T) { const o = k === 'root' ? root : sh.objects.find((x) => x.id === idOf(k)); if (o) sh.tracks[o.id] = clone(T[k]); } return { sh, id: root.id };
}
const mouthOf = (a: ActionId, f: number) => { const sh = labShot(rec(a), 0, 24, true); return Math.round(Number(get(evalShot(sh, f, 24), 'front', 'mouth').p.viseme) || 0); };

export const GEN20: { name: string; fn: () => string | Promise<string> }[] = [
  { name: 'G20 · Aplauso: as palmas encontram-se e nunca se atravessam (corpos, estilos e vistas)', fn: () => {
    let n = 0, worst = 0; for (const style of STYLES) for (const body of BODIES) for (const arms of ARMS) for (const [i, v] of VS.entries()) {
      const sh = labShot(rec('clap', { body, arms }, style), i, 24, true), tag = `${style} ${body} ${arms} ${v}`; let far = 0;
      for (let f = 0; f < 48; f++) {
        const ev = evalShot(sh, f, 24), R = palm(ev, v, 'R'), L = palm(ev, v, 'L'), d = Math.hypot(R[0] - L[0], R[1] - L[1]); far = Math.max(far, d); n++;
        if (HITS.includes(f)) ok(d < 17, `${tag} quadro ${f}: palmas a ${d.toFixed(1)} no contacto`);
        if (v === 'front') { const over = Math.max(...drawn(ev, v, 'R').map((p) => p[0])) - Math.min(...drawn(ev, v, 'L').map((p) => p[0])); worst = Math.max(worst, over); ok(over < 2.6, `${tag} quadro ${f}: as mãos cruzam-se ${over.toFixed(1)}`); if (HITS.includes(f)) ok(over > -3, `${tag} quadro ${f}: as mãos não chegam a tocar-se (${over.toFixed(1)})`); }
        if (v === 'back') { const s = R[0] - L[0]; ok(s > -1, `${tag} quadro ${f}: mãos trocadas de lado`); }
      }
      ok(far > (v === 'side' ? 11 : 15), `${tag}: a mão quase não abre (${far.toFixed(1)})`);
    } return `${n} quadros; sobreposição máxima ${worst.toFixed(1)}`;
  } },
  { name: 'G20 · Mãos: a mesma contagem de dedos em repouso, aberta e a apontar', fn: () => {
    let n = 0; for (const style of STYLES) for (const hands of ['quatro', 'cinco', 'simples', 'luvas']) for (const [i, v] of VS.entries()) for (const q of ['R', 'L']) {
      const objs = labShot(rec('idle', { hands }, style), i, 24, false).objects, of = (k: string) => objs.find((o) => o.d.lk === `${v}/hand${q}.${k}`)!, tag = `${style} ${hands} ${v} ${q}`, nodes = (k: string) => of(k).d.path!.n.length;
      ok(nodes('relax') === nodes('open'), `${tag}: ${nodes('relax')} nós em repouso e ${nodes('open')} aberta`); ok((of('relax').d.path!.n.length - 7) / 4 === fingersOf(hands), `${tag}: ${(nodes('relax') - 7) / 4} dedos`);
      ok((of('point').d.sub?.length ?? 0) === Math.max(0, fingersOf(hands) - 2), `${tag}: riscos dos dedos fechados`); n++;
    } return `${n} mãos`;
  } },
  { name: 'G20 · De costas: quem se inclina para a frente afasta-se de quem vê', fn: () => {
    const at = (a: ActionId, f: number) => { const ev = evalShot(labShot(rec(a), 3, 24, true), f, 24), L = paintOrder(ev.roots, ev.byId).map((r) => String(r.o.d.lk)); return { y: get(ev, 'back', 'head').m[5], head: L.indexOf('back/skull'), body: L.indexOf('back/torso.body'), hands: ['R', 'L'].map((q) => L.findIndex((k) => k.startsWith(`back/hand${q}.`))), ev }; }, up = at('idle', 0);
    ok(up.head > up.body, 'de pé, a cabeça fica à frente do tronco');
    for (const [a, fs] of [['bow', [24, 30, 40]], ['sad', [0, 30, 54, 90, 110]]] as [ActionId, number[]][]) for (const f of fs) { const x = at(a, f); ok(x.head >= 0 && x.head < x.body, `${a} ${f}: cabeça à frente das costas`); ok(x.y > up.y + (a === 'bow' ? 18 : 3), `${a} ${f}: a cabeça não baixa`); }
    for (const a of ['clap', 'laugh', 'bow'] as ActionId[]) for (let f = 0; f < 48; f += 3) { const x = at(a, f); ok(x.hands.every((h) => h < x.body), `${a} ${f}: mão pintada por cima das costas`); }
    // a mão no peito não pode aparecer do outro lado do corpo
    for (const f of [24, 30, 40]) { const { ev } = at('bow', f), R = palm(ev, 'back', 'R'); ok(R[0] > -4, `bow ${f}: a mão direita saiu pelo lado esquerdo`); } return 'tristeza, vénia, riso e aplauso';
  } },
  { name: 'G20 · Expressões: o sorriso só aparece onde faz sentido, e é mais pequeno', fn: () => {
    const seen = new Map<ActionId, Set<number>>(); for (const a of ACTIONS) { const s = new Set<number>(), sh = labShot(rec(a.id), 0, 24, true); for (let f = 0; f < a.dur; f += 2) s.add(Math.round(Number(get(evalShot(sh, f, 24), 'front', 'mouth').p.viseme) || 0)); seen.set(a.id, s); }
    const smiles = (a: ActionId) => seen.get(a)!.has(9) || seen.get(a)!.has(SMILE);
    for (const a of ['idle', 'walk', 'run', 'sad', 'angry', 'surprise', 'point', 'shrug'] as ActionId[]) ok(!smiles(a), a + ' não devia sorrir'); for (const a of ['wave', 'happy', 'clap', 'laugh', 'dance', 'bow'] as ActionId[]) ok(smiles(a), a + ' devia sorrir');
    const kinds = new Set([...seen.values()].map((s) => [...s].sort((x, y) => x - y).join())); ok(kinds.size >= 14, `só ${kinds.size} combinações de boca em ${ACTIONS.length} ações`);
    const wide = (g: number, i: number) => { const o = inGen(g, () => build(rec('idle'), ['front'])).find((x) => x.d.lk === (i === 9 ? 'front/mouth.9.cav' : `front/mouth.${i}`))!, xs = o.d.path!.n.map((q: any) => q.x), ys = o.d.path!.n.map((q: any) => q.y); return [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)]; }, a = wide(19, 9), b = wide(20, 9), c = wide(19, 0), d = wide(20, 0);
    ok(b[0] < a[0] * 0.8 && b[1] < a[1] * 0.8, 'o riso não encolheu'); ok(d[1] < c[1] * 0.5 && d[0] < c[0], 'o repouso ainda sorri'); return `${kinds.size} rostos diferentes; riso ${Math.round((b[0] / a[0]) * 100)}% da largura anterior`;
  } },
  { name: 'G20 · Fala: gestos sem saltos nem repetição, e com descanso', fn: () => {
    let top = 0; for (const [i, v] of VS.entries()) {
      const sh = labShot(rec('talk'), i, 24, true), rows = Array.from({ length: 121 }, (_, f) => evalShot(sh, f, 24)); let flips = 0, rest = 0;
      for (const q of ['R', 'L']) for (const part of ['arm', 'fore', 'hand']) for (let f = 1; f <= 120; f++) { let d = Math.abs(Number(get(rows[f], v, part + q).p.rotation) - Number(get(rows[f - 1], v, part + q).p.rotation)) % 360; if (d > 180) d = 360 - d; top = Math.max(top, d); ok(d < 30, `${v} ${part}${q} quadro ${f}: salto de ${d.toFixed(0)}°`); }
      for (const q of ['R', 'L']) for (let f = 1; f <= 120; f++) if (get(rows[f], v, 'hand' + q).p.hand !== get(rows[f - 1], v, 'hand' + q).p.hand) flips++;
      for (let f = 0; f < 120; f++) if (['R', 'L'].some((q) => palm(rows[f], v, q as 'R')[1] > get(rows[f], v, 'hips').m[5] - 4)) rest++; ok(flips <= 14, `${v}: ${flips} trocas de desenho da mão`); ok(rest >= 40, `${v}: só ${rest} quadros de descanso`);
    } return `rotação máxima ${top.toFixed(0)}° por quadro`;
  } },
  { name: 'G20 · Tempos: nenhuma ação mudou de duração em relação à geração anterior', fn: () => {
    for (const a of ACTIONS) { const c = newClip(a.id), was = inGen(19, () => [cycleDur(c, 24), plan({ ...rec(a.id), clips: [c, { ...newClip('idle', 90), pin: true }] }, 24).total]), now = [cycleDur(c, 24), plan({ ...rec(a.id), clips: [c, { ...newClip('idle', 90), pin: true }] }, 24).total]; ok(was.join() === now.join(), `${a.id}: ${was} → ${now}`); } return `${ACTIONS.length} ações`;
  } },
  { name: 'G20 · Personagens da RC19 e da RC20: nada muda sozinho e os retoques ficam', fn: () => {
    let n = 0; for (const a of ['idle', 'clap', 'talk', 'bow', 'laugh', 'sad'] as ActionId[]) for (const style of STYLES) {
      const r = { ...rec(a, { body: 'redondo', hands: 'cinco' }, style), name: 'Baltazar' }, { sh, id } = oldShot(r, 19), clean = absorb(sh, id, 24), tag = `${a} ${style}`; ok(!Object.keys(clean.ed.layers).length && !Object.keys(clean.ed.tracks).length, tag + ': o desenho antigo foi tomado por retoque: ' + Object.keys({ ...clean.ed.layers, ...clean.ed.tracks }).slice(0, 3));
      const o = (k: string) => sh.objects.find((x) => x.d.lk === k)!; o('front/handR.relax').p.fill = '#00ff00'; o('front/skull').p.fill = '#ff0000'; (sh.tracks[o('front/head').id] ??= {}).rotation = { k: [{ f: 0, v: 11, i: 'linear' }] }; const arm = o('front/armR').id, rep = place(sh, absorb(sh, id, 24), 24, { x: 0, y: 0, scale: 1 }, id);
      ok(!rep.notes.length, tag + ': ' + rep.notes[0]); ok(o('front/armR').id === arm, tag + ': ids'); ok(o('front/handR.relax').p.fill === '#00ff00' && o('front/skull').p.fill === '#ff0000', tag + ': cores'); ok(sh.tracks[o('front/head').id]?.rotation?.k.length, tag + ': chaves da cabeça'); ok(sh.objects.find((x) => x.id === id)!.d.lab.g === GEN, tag + ': geração'); n++;
    } return `${n} personagens`;
  } },
  { name: 'Ação a partir do quadro: antes não muda, as seguintes ficam, e o retoque à mão sobrevive', fn: () => {
    const fps = 24, r = { ...rec('idle'), clips: [newClip('idle'), { ...newClip('clap', 40), pin: true }, { ...newClip('laugh', 80), pin: true }] }, make = () => { const sh = newShot('seq', 120); const { root } = place(sh, clone(r), fps, { x: 300, y: 500, scale: 1 }); return { sh, root }; };
    const shot = (sh: Shot, f: number) => { const ev = evalShot(sh, f, fps); return VS.flatMap((v) => ['armR', 'foreL', 'handR', 'torso', 'head', 'hips'].map((k) => { const x = [...ev.byId.values()].find((q) => q.o.d.lk === `${v}/${k}`)!; return x.m.map((n) => Math.round(n * 50) / 50); })).flat(); }, near = (a: number[], b: number[]) => a.every((x, i) => Math.abs(x - b[i]) < 0.35);
    const { sh, root } = make(), head = sh.objects.find((o) => o.d.lk === 'front/head')!, tr = ((sh.tracks[head.id] ??= {}).rotation ??= { k: [] }); tr.k = [...tr.k.filter((k) => k.f !== 8), { f: 8, v: 23, i: 'linear' as const }].sort((a, b) => a.f - b.f); const was = clone(sh), keep = actionFrom(absorb(sh, root, fps), 'talk', 20, 'keep', fps);
    ok(keep.before?.action === 'idle' && keep.start === 20 && keep.end === 40 && keep.later.length === 2 && keep.settled > 20 && keep.settled <= 40, 'aviso errado: ' + JSON.stringify([keep.start, keep.end, keep.settled])); ok(keep.next.clips.map((c) => c.action + c.at).join() === 'idle0,talk20,clap40,laugh80', 'sequência: ' + keep.next.clips.map((c) => c.action + c.at)); ok(near(shot(sh, 10), shot(was, 10)), 'calcular o aviso mexeu no plano');
    place(sh, keep.next, fps, { x: 0, y: 0, scale: 1 }, root); for (const f of [0, 5, 8, 13, 19, 20]) ok(near(shot(sh, f), shot(was, f)), `quadro ${f} mudou antes da ação`); for (const f of [70, 78, 100, 115]) ok(near(shot(sh, f), shot(was, f)), `quadro ${f} mudou depois da ação seguinte`); ok(!near(shot(sh, 34), shot(was, 34)), 'a ação nova não se vê');
    ok(Math.abs(Number(sh.tracks[sh.objects.find((o) => o.d.lk === 'front/head')!.id].rotation.k.find((k) => k.f === 8)?.v) - 23) < 0.5, 'perdeu a chave feita à mão');
    const b = make(), rest = actionFrom(absorb(b.sh, b.root, fps), 'talk', 20, 'rest', fps); ok(rest.next.clips.map((c) => c.action + c.at).join() === 'idle0,talk20' && rest.end === null && rest.later.length === 2, 'até ao fim'); const swap = actionFrom(r, 'wave', 40, 'keep', fps); ok(swap.swapped?.action === 'clap' && swap.next.clips.map((c) => c.action + c.at).join() === 'idle0,wave40,laugh80', 'trocar a que começa aqui'); const zero = actionFrom(r, 'sad', 0, 'keep', fps); ok(zero.start === 0 && !zero.clip.pin && zero.next.clips.length === 3, 'desde o início'); return 'manter, substituir, trocar e início';
  } },
  { name: 'G20 · Boca: a tristeza é triste, a raiva cerra os dentes e a dúvida não sorri', fn: () => { ok(mouthOf('sad', 8) === 10 && mouthOf('angry', 8) === 11 && mouthOf('surprise', 20) === 4 && mouthOf('shrug', 40) === 13 && mouthOf('clap', 8) === SMILE && mouthOf('idle', 40) === 0, 'boca trocada'); void VIEWS; return 'seis emoções'; } },
];
