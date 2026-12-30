// Ordem de desenho. A hierarquia diz quem leva quem; `d.back` diz o que é pintado por baixo do quê.
//
//  · `back: true`  — a peça fica atrás daquela a que está presa (o antebraço que passa por trás do braço).
//  · `back: 'all'` — atrás da figura inteira: o braço de trás passa por trás do tronco E das pernas, mesmo que
//    as pernas estejam noutro ramo da hierarquia.
//
// A peça continua a receber as transformações de quem a segura. Só muda o momento em que é pintada.
import type { Obj } from '../core/types';

export interface Branch<N> { o: Obj; kids: N[] }
export interface Slot<N> { r: N; /** quem está entre o sítio onde é pintada e a peça: empresta só a transformação */ via: N[]; /** pintada no meio de outra peça: a transformação sai das matrizes, não da hierarquia */ free?: boolean }
export interface Layers<N> { /** peças pintadas antes do conteúdo de cada nó */ under: Map<N, Slot<N>[]>; /** peças que já não são pintadas no lugar da hierarquia */ moved: Set<N>; /** peças pintadas depois de tudo o que está em cada nó */ over: Map<N, Slot<N>[]>; /** ordem escolhida à mão, para saber quando muda */ key: string }

const box = (o: Obj) => o.type === 'group' || o.type === 'bone';

export function layersOf<N extends Branch<N>>(byId: Map<string, N>, /** ignora a ordem escolhida para esta peça */ plain?: N, /** só «à frente» e «atrás de tudo»: no SVG animado uma peça não pode andar dentro de outra */ ends = false): Layers<N> {
  const under = new Map<N, Slot<N>[]>(), moved = new Set<N>(), far: [N, Slot<N>][] = [], near: [N, Slot<N>][] = [];
  const up = (r: N) => (r.o.parent ? byId.get(r.o.parent) : undefined);
  for (const r of byId.values()) {
    const back = r.o.d.back, holder = back ? up(r) : undefined; if (!holder) continue;
    // Num grupo comum a ordem das camadas já basta; só as peças articuladas mudam de lugar.
    if (!r.o.d.joint && (box(holder.o) || back === 'all')) continue;
    let top = holder; const via: N[] = [];
    if (back === 'all') while (top.o.d.joint && up(top) && via.length < 500) { via.unshift(top); top = up(top)!; }
    else while (top.o.d.joint?.mode === 'skin' && up(top)) { via.unshift(top); top = up(top)!; } // a parte de uma forma dobrada fica atrás da própria forma
    if (via.some((v) => v.o.d.matte)) continue; // dentro de uma máscara não se sai do recorte
    moved.add(r); (back === 'all' ? far : near).push([top, { r, via }]);
  }
  for (const [top, slot] of [...far, ...near]) { const l = under.get(top); if (l) l.push(slot); else under.set(top, [slot]); }
  const L: Layers<N> = { under, moved, over: new Map(), key: '' }; restack(byId, L, up, plain, ends); return L;
}

// ───────────── ordem escolhida (`p.z`) ─────────────
// `p.z` conta passos a partir do lugar natural: +1 passa por cima da peça seguinte, -1 por baixo da anterior; ±99 é à frente ou atrás de tudo.
// Pode ter chaves «hold», por isso a ordem muda a meio de uma animação. O número é por vista: cada ângulo tem as suas camadas.
export const Z_ALL = 99;
interface Live { p?: any; off?: boolean }
const isView = (o: Obj) => typeof o.role === 'string' && o.role.startsWith('view-');
/** Peças pintadas dentro de uma vista, da mais funda para a mais à frente: os desenhos presos diretamente a cada articulação. */
export function tokens<N extends Branch<N>>(view: N, L: Layers<N>, skip?: N): N[] {
  const out: N[] = [], visit = (r: N) => {
    if (r === skip) return; const q = r as N & Live; if (q.off || q.p?.opacity <= 0.001 || !r.o.visible) return;
    for (const s of L.under.get(r) ?? []) visit(s.r);
    if (r === view || r.o.d.joint) { for (const k of r.kids) if (!L.moved.has(k)) visit(k); } else out.push(r);
    for (const s of L.over.get(r) ?? []) visit(s.r);
  }; visit(view); return out;
}
const viewOf = <N extends Branch<N>>(r: N, up: (r: N) => N | undefined) => { const via: N[] = []; let v = up(r); while (v && !isView(v.o)) { via.unshift(v); v = up(v); } return v && { v, via }; };
const firstOf = <N extends Branch<N>>(l: N[], r: N, up: (r: N) => N | undefined) => l.findIndex((t) => { for (let q: N | undefined = t; q; q = up(q)) if (q === r) return true; return false; });
function restack<N extends Branch<N>>(byId: Map<string, N>, L: Layers<N>, up: (r: N) => N | undefined, skip?: N, ends = false) {
  const list: N[] = []; for (const r of byId.values()) { const q = r as N & Live; if (q.p?.z && !q.off && r !== skip && r.o.d.lk) list.push(r); } if (!list.length) return; const front = new Map<N, number>();
  for (const r of list.sort((a, b) => (a as Live).p.z - (b as Live).p.z)) {
    const z = Math.round((r as Live).p.z), w = viewOf(r, up); if (!w) continue; const { v, via } = w, first = firstOf(tokens(v, L), r, up), rest = tokens(v, L, r), at = ends ? (z > 0 ? rest.length : 0) : (first < 0 ? rest.length : first) + z;
    for (const m of [L.under, L.over]) for (const [k, l] of m) if (l.some((s) => s.r === r)) m.set(k, l.filter((s) => s.r !== r)); L.moved.add(r); L.key += r.o.id + ':' + z + ';';
    const put = (m: Map<N, Slot<N>[]>, k: N, s: Slot<N>, i = 1e9) => { const l = [...(m.get(k) ?? [])]; l.splice(i, 0, s); m.set(k, l); };
    if (at <= 0) { const i = front.get(v) ?? 0; front.set(v, i + 1); put(L.under, v, { r, via }, i); } else if (at >= rest.length) put(L.over, v, { r, via }); else put(L.under, rest[at], { r, via, free: true });
  }
}
/** Onde está uma peça na pilha: as outras por ordem, o lugar natural e o atual. É o que os botões «à frente» e «atrás» usam. */
export function stackOf<N extends Branch<N>>(byId: Map<string, N>, id: string): { rest: N[]; nat: number; at: number } | null {
  const r = byId.get(id), up = (q: N) => (q.o.parent ? byId.get(q.o.parent) : undefined), w = r && viewOf(r, up); if (!r || !w) return null; const L = layersOf(byId), rest = tokens(w.v, L, r), at = Math.max(0, firstOf(tokens(w.v, L), r, up)), L0 = layersOf(byId, r), nat = Math.max(0, firstOf(tokens(w.v, L0), r, up)); return { rest, nat, at };
}
/** Folhas pintadas, da mais funda para a mais à frente — a mesma ordem do renderizador. */
export function paintOrder<N extends Branch<N>>(roots: N[], byId: Map<string, N>): N[] {
  const L = layersOf(byId), out: N[] = [];
  const visit = (r: N) => {
    for (const s of L.under.get(r) ?? []) visit(s.r);
    if (!box(r.o) && r.o.type !== 'ctrl') out.push(r);
    for (const k of r.kids) if (!L.moved.has(k)) visit(k);
    for (const s of L.over.get(r) ?? []) visit(s.r);
  };
  roots.forEach(visit); return out;
}

/** Árvore só com a estrutura, para comparar ordens de desenho sem avaliar a animação. */
export interface Twig { o: Obj; kids: Twig[] }
export function twigs(objects: Obj[]): { roots: Twig[]; byId: Map<string, Twig> } {
  const byId = new Map<string, Twig>(), roots: Twig[] = [];
  for (const o of objects) byId.set(o.id, { o, kids: [] });
  for (const t of byId.values()) { const p = t.o.parent ? byId.get(t.o.parent) : undefined; if (p) p.kids.push(t); else roots.push(t); }
  return { roots, byId };
}
