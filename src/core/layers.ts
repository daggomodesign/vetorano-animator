// Camadas: ordem da lista, conversão em grupo, sobreposições. A lista guarda os objetos numa só fila; quem manda na pintura
// é a ordem entre irmãos e o «atrás» das peças unidas (engine/order.ts). Depois de unir, soltar e duplicar, os filhos podiam
// ficar espalhados na fila, longe da peça a que pertencem: pintava bem, mas a lista e as operações seguintes baralhavam-se.
import type { Evald, Obj, R, Shot } from './types';
import { layersOf, paintOrder, twigs } from '../engine/order';
import { newObj } from '../engine/scene';
import { worldAABB } from '../engine/bounds';
import { pointInPoly } from '../engine/geom';
import { hostOf, isBend, linked } from './joints';
import { patchOf, toOutline, type Pt } from './shapes';
import { objOf } from './ops';
import { uid } from './util';

/** A fila arrumada: cada peça seguida das suas, e em cada nível primeiro as de trás. null se já estiver arrumada
 *  ou se arrumá-la mudasse alguma coisa na pintura. */
export function tidied(sh: Pick<Shot, 'objects'>): Obj[] | null {
  const { roots, byId } = twigs(sh.objects), L = layersOf(byId), out: Obj[] = [];
  const rank = (t: (typeof roots)[0]) => (L.moved.has(t) ? (t.o.d.back === 'all' ? 0 : 1) : 2);
  const walk = (l: typeof roots) => { for (const t of l.map((q, i) => [rank(q), i, q] as const).sort((a, b) => a[0] - b[0] || a[1] - b[1])) { out.push(t[2].o); walk(t[2].kids); } };
  walk(roots); if (out.length !== sh.objects.length || out.every((o, i) => o === sh.objects[i])) return null;
  const a = paintOrder(roots, byId), n = twigs(out), b = paintOrder(n.roots, n.byId);
  return a.length === b.length && a.every((t, i) => t.o.id === b[i].o.id) ? out : null;
}
export function tidyShot(sh: Shot): boolean { const l = tidied(sh); if (!l) return false; sh.objects.splice(0, sh.objects.length, ...l); return true; }

const PLAIN = /^(Linha|Caminho|Retângulo|Elipse|Polígono|Estrela|Pincel|Tinta|Grupo|Dobra[A-Z]+\d+|path|rect|ellipse|polygon|star|group|bone)( \d+)?( cópia)*( \d+)?$/;
/** Nomes que distinguem as peças: as partes sem nome próprio, ou com o nome repetido, recebem o da peça a que estão presas
 *  («PERE», «PERE 2», «PERE 3»). Devolve as mudanças; nada mais é alterado. */
export function tidyNames(sh: Shot): { from: string; to: string }[] {
  const used = new Set(sh.objects.map((o) => o.name)), seen = new Set<string>(), out: { from: string; to: string }[] = [];
  for (const o of sh.objects) {
    const again = seen.has(o.name); seen.add(o.name);
    if (!linked(sh, o)) { if (!again) continue; let n = 2; while (used.has(`${o.name} ${n}`)) n++; const to = `${o.name} ${n}`; out.push({ from: o.name, to }); o.name = to; used.add(to); seen.add(to); continue; }
    if (!again && !PLAIN.test(o.name)) continue;
    let base = objOf(sh, o.parent!)!; base = isBend(sh, base) ? hostOf(sh, base) : base; const stem = base.name.replace(/ \d+$/, ''); if (PLAIN.test(stem)) continue;
    let n = 2; while (used.has(`${stem} ${n}`)) n++; const to = `${stem} ${n}`; out.push({ from: o.name, to }); o.name = to; used.add(to); seen.add(to);
  }
  return out;
}

// ───────────── transformar objeto em grupo ─────────────
export function toGroupProblem(sh: Shot, id: string): string {
  const o = objOf(sh, id); if (!o) return 'Selecione um objeto.';
  if (o.type === 'group') return 'Já é um grupo.';
  if (o.type === 'bone' || o.type === 'ctrl') return 'Ossos e controladores não podem ser transformados em grupo.';
  if (o.locked) return 'Desbloqueie a camada para a mover.';
  if (o.d.joint?.mode === 'line' || sh.objects.some((k) => k.parent === id && isBend(sh, k))) return 'Esta peça tem uma dobra. Remova a dobra antes de a transformar em grupo.';
  if (o.parent && objOf(sh, o.parent)?.d.matte) return 'Desligue a máscara do grupo antes de mudar o conteúdo.';
  return '';
}
const PLACE = ['x', 'y', 'rotation', 'scaleX', 'scaleY', 'skewX', 'px', 'py', 'opacity', 'pathPos'];
/** O grupo toma o lugar do objeto: mesmo sítio, mesma animação de movimento, mesma junta, mesmo id (o que lhe estava preso
 *  continua preso). O desenho fica lá dentro, com a sua cor, contorno e forma. */
export function objToGroup(sh: Shot, id: string): string | null {
  if (toGroupProblem(sh, id)) return null;
  const o = objOf(sh, id)!, inner = newObj(o.type, o.name, {}, {}, id), g = newObj('group', o.name);
  inner.id = uid(); inner.p = { ...o.p, x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1, skewX: 0, px: 0, py: 0, opacity: 1 };
  const d: Record<string, any> = {}, art: Record<string, any> = {}; for (const [k, v] of Object.entries(o.d)) (/^(joint|back|rig|tw|follow\w*|orient\w*)$/.test(k) ? d : art)[k] = v; inner.d = art;
  const p: Record<string, any> = { ...g.p }; for (const k of PLACE) if (o.p[k] !== undefined) p[k] = o.p[k];
  const row = sh.tracks[id]; if (row) { const mine: any = {}, art2: any = {}; for (const [k, t] of Object.entries(row)) (PLACE.includes(k) ? mine : art2)[k] = t; if (Object.keys(mine).length) sh.tracks[id] = mine; else delete sh.tracks[id]; if (Object.keys(art2).length) sh.tracks[inner.id] = art2; }
  // Quem segue este desenho (trajetória, texto em caminho) precisa do caminho, não do grupo.
  for (const q of sh.objects) { if (q.d.follow === id) q.d.follow = inner.id; if (q.d.text?.onPath === id) q.d.text.onPath = inner.id; }
  o.type = 'group'; o.p = p; o.d = d;
  sh.objects.splice(sh.objects.indexOf(o) + 1, 0, inner); // por baixo do que já estava preso à peça, como antes
  return id;
}

// ───────────── o que está debaixo do dedo ─────────────
export interface Under { id: string; /** acertou em tinta (e não só no interior vazio ou perto da linha) */ solid: boolean; d: number; group: string | null }
/** Todos os desenhos neste ponto, do mais à frente para o mais fundo, pela geometria: uma luz transparente não esconde o cenário. */
export function stackAt(ev: Evald, x: number, y: number, reach: number): Under[] {
  const out: Under[] = [];
  for (const r of paintOrder(ev.roots, ev.byId).reverse()) {
    let q: R | undefined = r, ok = true; while (q) { if (!q.o.visible || q.o.locked || (q.p.opacity ?? 1) <= 0.001) { ok = false; break; } q = q.o.parent ? ev.byId.get(q.o.parent) : undefined; } if (!ok) continue;
    const b = worldAABB({ ...r, kids: [] }); if (!b || x < b.x0 - reach || x > b.x1 + reach || y < b.y0 - reach || y > b.y1 + reach) continue;
    const p: Pt = [x, y], painted = r.o.d.paint?.k !== 'none' && r.p.fill !== 'none'; let inside = false, d = Infinity;
    for (let k = 0; k <= (r.skin?.length ?? 0); k++) { const pc = patchOf(r, k); if (!pc) continue; inside ||= !pc.open && pointInPoly(p, pc.poly); d = Math.min(d, Math.max(0, toOutline(p, pc).d - (r.p.strokeWidth > 0 ? pc.half : 0))); }
    if (inside || d <= reach) out.push({ id: r.o.id, solid: (inside && painted) || d <= 0, d: inside ? 0 : d, group: r.o.parent });
  }
  return out;
}
/** Forma sem preenchimento mais próxima: conta a linha com folga e, se `inside`, também o interior vazio (ganha a mais pequena). */
export function hollowAt(ev: Evald, x: number, y: number, reach: number, inside: boolean, ok: (id: string) => boolean = () => true): { id: string; near: boolean } | null {
  let best: { id: string; near: boolean; score: number } | null = null;
  for (const u of stackAt(ev, x, y, reach)) {
    const r = ev.byId.get(u.id)!; if (!ok(u.id) || r.o.type === 'text' || r.o.type === 'image' || r.o.type === 'face') continue;
    if (r.o.d.paint?.k !== 'none' && r.p.fill !== 'none') continue;
    const pc = patchOf(r); if (!pc) continue; const near = toOutline([x, y], pc).d - pc.half <= reach; if (!near && !(inside && !pc.open)) continue;
    const area = (pc.box.x1 - pc.box.x0) * (pc.box.y1 - pc.box.y0), score = near ? -1e12 + toOutline([x, y], pc).d : area;
    if (!best || score < best.score) best = { id: u.id, near, score };
  }
  return best && { id: best.id, near: best.near };
}
