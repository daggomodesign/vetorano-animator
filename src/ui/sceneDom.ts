// Palco incremental: monta o SVG uma vez e só altera o que mudou de quadro para quadro.
// Em `stage: true` os nós ocultos no quadro (opacidade 0, visibilidade temporal, revelação 0) continuam no DOM com
// `display="none"` — voltar ao quadro 0 ou passar fades não obriga a destruir e reconstruir todo o innerHTML.
import type { Evald, Obj, R } from '../core/types';
import { layersOf } from '../engine/order';
import { contentSVG, loopCopies, loopUses, mattePath, pieceSVG, relMat, rootStageTransform, stageHidden, stageKeepSet, type RenderOpts } from '../engine/render';
import { f2, mstr } from '../engine/geom';

interface Cell { r?: R; o: Obj; p: any; q?: any; def: R['def']; el: Element | null; body: string | null; disp: boolean; turn: string }
const PLACE = new Set(['x', 'y', 'scaleX', 'scaleY', 'rotation', 'px', 'py', 'skewX', 'pathPos', 'turn', 'expr', 'opacity']);
const NS = 'http://www.w3.org/2000/svg';
const looks = (a: any, b: any) => { for (const k in a) if (a[k] !== b[k] && !PLACE.has(k)) return true; for (const k in b) if (!(k in a) && !PLACE.has(k)) return true; return false; };
const set = (el: Element, name: string, v: string) => { if (v) { if (el.getAttribute(name) !== v) el.setAttribute(name, v); } else if (el.hasAttribute(name)) el.removeAttribute(name); };
const order = (r: R): string => r.kids.map((k) => k.o.id + (k.kids.length ? `(${order(k)})` : '')).join();
const simpleLeaf = (r: R) => r.o.type !== 'group' && r.o.type !== 'bone' && r.o.type !== 'ctrl' && !r.o.d.matte && !r.kids.length && !r.o.d.turn;
const same = (a: Obj, b: Obj, stage: boolean) => a.parent === b.parent && a.type === b.type && (stage || a.visible === b.visible) && a.solo === b.solo && (a.d === b.d || (a.d.back === b.d.back && a.d.matte === b.d.matte && a.d.reference === b.d.reference && !a.d.turn === !b.d.turn && a.d.joint?.mode === b.d.joint?.mode && a.d.evenodd === b.d.evenodd && a.d.loop?.w === b.d.loop?.w && !a.d.loop === !b.d.loop));

const camOf = (o: RenderOpts) => (o.parallaxCam ? `${o.parallaxCam.x}|${o.parallaxCam.y}|${o.parallaxRef?.x}|${o.parallaxRef?.y}` : '');
/** Camada de um ângulo que ainda não foi montado? */
const keepless = (r: R, ev: Evald, shown: Set<string>): boolean => { let q: R | undefined = r; while (q) { if (q.o.role?.startsWith('view-')) return !shown.has(q.o.id); q = q.o.parent ? ev.byId.get(q.o.parent) : undefined; } return false; };

export class SceneDom {
  private cells = new Map<string, Cell>();
  private ghosts: [Element, string][] = [];
  private mattes: [Element, string][] = [];
  /** camadas em loop: sítio das cópias, camada, cópias que lá estão. São nós verdadeiros e não <use>: com <use>, o navegador voltava a
   *  clonar a camada inteira a cada quadro em que uma árvore abanava, e era isso que mais pesava na reprodução. */
  private loops: { host: Element; id: string; key: string; at: Map<number, Element> }[] = [];
  /** as irmãs de cada peça nas repetições */
  private twins = new Map<string, Element[]>();
  private camKey = '';
  private layer: Element | null = null;
  private key = '';
  private key2 = '';
  private rels: [Element, string, string][] = [];
  /** ângulos já mostrados: os outros só se montam quando forem precisos */
  private shown = new Set<string>();
  stats = { full: 0, touched: 0 };
  clear() { this.layer = null; this.shown.clear(); this.cells.clear(); this.ghosts = []; this.mattes = []; this.loops = []; this.twins.clear(); this.camKey = ''; }

  draw(layer: Element, ev: Evald, o: RenderOpts): boolean {
    const key = `${o.quality}|${o.W}|${o.H}|${o.stage ? 1 : 0}|${o.parallaxCam ? 1 : 0}|${o.solo ? 1 : 0}|${o.exporting ? 1 : 0}`;
    if (this.layer === layer && this.key === key && this.patch(ev, o)) return false;
    this.build(layer, ev, o); this.layer = layer; this.key = key; this.stats.full++; return true;
  }

  private build(layer: Element, ev: Evald, o: RenderOpts) {
    for (const r of ev.byId.values()) if (!r.off && r.o.role?.startsWith('view-')) this.shown.add(r.o.id);
    layer.innerHTML = contentSVG(ev, o.stage ? { ...o, shown: this.shown } : o); this.cells.clear(); this.key2 = layersOf(ev.byId).key; this.rels = []; this.ghosts = []; this.mattes = []; this.loops = []; this.twins.clear(); this.camKey = camOf(o);
    const els = new Map<string, Element>();
    layer.querySelectorAll('[data-rel]').forEach((el) => { const [a, b] = el.getAttribute('data-rel')!.split('|'); this.rels.push([el, a, b]); });
    layer.querySelectorAll('[data-id],[data-ghost],[data-matte]').forEach((el) => {
      const id = el.getAttribute('data-id'), g = el.getAttribute('data-ghost'), m = el.getAttribute('data-matte');
      if (id && !els.has(id)) els.set(id, el); else if (g) this.ghosts.push([el, g]); else if (m) this.mattes.push([el, m]);
    });
    layer.querySelectorAll('[data-loop]').forEach((el) => { const l = { host: el, id: el.getAttribute('data-loop')!, key: '', at: new Map<number, Element>() }, r = ev.byId.get(l.id); this.loops.push(l); if (r) this.fill(l, r, o); });
    const stage = !!o.stage;
    for (const r of ev.byId.values()) {
      const el = els.get(r.o.id) ?? null;
      const leaf = simpleLeaf(r);
      this.cells.set(r.o.id, { r, o: r.o, p: r.p, q: r.q, def: r.def, el, body: el && leaf ? pieceSVG(r, ev, o).body : null, disp: stage ? (el?.getAttribute('display') === 'none') : el === null, turn: r.o.d.turn ? order(r) : '' });
    }
  }

  private patch(ev: Evald, o: RenderOpts): boolean {
    if (ev.byId.size !== this.cells.size) return false;
    for (const r of ev.byId.values()) if (r.p.z || this.key2) { if (layersOf(ev.byId).key !== this.key2) return false; break; }
    const it = this.cells.entries(), work: [R, Cell, boolean, boolean][] = [], stage = !!o.stage;
    const keep = stage ? stageKeepSet(ev, o) : null;
    for (const [id, r] of ev.byId) {
      const nx = it.next(); if (nx.done) return false;
      const [was, c] = nx.value; if (was !== id) return false;
      if (stage && r.off && c.r === r) continue; c.r = r;
      const obj = r.o !== c.o, props = r.p !== c.p || r.q !== c.q;
      if (stage) {
        if (r.o.type === 'ctrl' || (o.exporting && r.o.type === 'image' && r.o.d.reference)) { c.o = r.o; c.p = r.p; continue; }
        if (!c.el) { if (!r.off || !keepless(r, ev, this.shown)) return false; c.o = r.o; c.p = r.p; c.def = r.def; continue; }
        if (obj && !same(r.o, c.o, true)) return false;
        if (r.o.d.turn && order(r) !== c.turn) return false;
        const disp = stageHidden(r, keep);
        const body = r.def !== c.def || (obj && (r.o.d !== c.o.d || r.o.blend !== c.o.blend)) || (props && looks(r.p, c.p)) || !!r.o.d.text?.onPath;
        if (!body && !props && disp === c.disp) continue;
        if (body && !simpleLeaf(r) && r.o.type !== 'group' && r.o.type !== 'bone') return false;
        work.push([r, c, body, disp]);
        continue;
      }
      if (!c.el && r.o.visible && r.p.opacity > 0) return false;
      if (c.el && (!r.o.visible || (r.p.opacity <= 0 && !o.skins))) return false;
      if (!obj && !props && r.def === c.def && !r.o.d.text?.onPath && !r.o.d.turn) continue;
      if ((obj && !same(r.o, c.o, false)) || (props && (r.p.opacity <= 0) !== (c.p.opacity <= 0)) || (r.o.d.turn && order(r) !== c.turn)) return false;
      const body = r.def !== c.def || (obj && (r.o.d !== c.o.d || r.o.blend !== c.o.blend)) || (props && looks(r.p, c.p)) || !!r.o.d.text?.onPath;
      if (body && !simpleLeaf(r) && r.o.type !== 'group' && r.o.type !== 'bone') return false;
      work.push([r, c, body, false]);
    }

    for (const [r, c, body, disp] of work) {
      if (!c.el) continue; const now = body ? pieceSVG(r, ev, o) : null, swap = !!now && simpleLeaf(r) && now.body !== c.body, moved = r.p !== c.p || r.q !== c.q || !!o.parallaxCam, at = moved ? (o.parallaxCam && !r.o.parent ? rootStageTransform(r, o) : mstr(r.lm)) : '', op = r.p.opacity < 1 ? String(f2(r.p.opacity)) : '';
      if (now && !this.redefPiece(r.o.id, now.defs, o.pre || '')) return false;
      const dress = (el: Element): boolean => { // a mesma mudança na peça e nas suas repetições
        if (stage && disp !== c.disp) { set(el, 'display', disp ? 'none' : ''); set(el, 'pointer-events', disp ? 'none' : ''); }
        if (now) { if (swap && !this.swap(el, now.body)) return false; if (o.quality !== 'light' && now.filter) el.setAttribute('filter', now.filter); else el.removeAttribute('filter'); if (now.blend) el.setAttribute('style', `mix-blend-mode:${now.blend}`); else el.removeAttribute('style'); set(el, 'opacity', op); } else if (r.p !== c.p) set(el, 'opacity', op);
        if (moved) set(el, 'transform', at); return true;
      };
      if (!dress(c.el)) return false; const tw = this.twins.get(r.o.id); if (tw) for (const t of tw) if (!dress(t)) return false; if (swap) c.body = now!.body; if (now) c.turn = r.o.d.turn ? order(r) : '';
      c.o = r.o; c.p = r.p; c.q = r.q; c.def = r.def; c.disp = stage ? disp : c.disp;
      this.stats.touched++;
    }
    // A câmara andou: as camadas com velocidade própria mudam de lugar mesmo que nada nelas esteja animado. Antes eram saltadas e a profundidade não se via.
    const ck = camOf(o); if (ck !== this.camKey) { this.camKey = ck; for (const r of ev.roots) if (typeof r.o.d.parallax === 'number') { const el = this.cells.get(r.o.id)?.el; if (el) set(el, 'transform', rootStageTransform(r, o)); } }
    for (const l of this.loops) { const r = ev.byId.get(l.id); if (r) this.fill(l, r, o); }
    if (work.length) {
      for (const [el, a, b] of this.rels) { const x = ev.byId.get(a), y = ev.byId.get(b); if (x && y) set(el, 'transform', relMat(x, y, ev)); }
      for (const [el, id] of this.ghosts) { const r = ev.byId.get(id); if (r) { set(el, 'transform', mstr(r.lm)); set(el, 'opacity', r.p.opacity < 1 ? String(f2(r.p.opacity)) : ''); } }
      for (const [el, id] of this.mattes) { const r = ev.byId.get(id); if (r) { set(el, 'd', mattePath(r)); if (el.parentElement?.tagName === 'mask') set(el, 'opacity', String(f2(r.p.opacity))); } }
    }
    return true;
  }

  /** Acerta as repetições de uma camada com o que se vê neste quadro. */
  private fill(l: (typeof this.loops)[number], r: R, o: RenderOpts) {
    const ks = loopCopies(r, o), key = ks.join() + '|' + r.o.d.loop.w; if (key === l.key) return; const own = l.host.previousElementSibling; l.key = key; if (!own) return;
    if (own.querySelector('[data-rel],[data-ghost],[data-matte]')) { l.host.innerHTML = loopUses(r, o); return; } // recortes e peças entrelaçadas: aqui o <use> é que sabe
    for (const [k, el] of l.at) if (!ks.includes(k)) { el.querySelectorAll('[data-twin]').forEach((q) => { const id = q.getAttribute('data-twin')!, t = this.twins.get(id); if (t) this.twins.set(id, t.filter((x) => x !== q)); }); el.remove(); l.at.delete(k); }
    for (const k of ks) { let el = l.at.get(k); if (!el) { el = own.cloneNode(true) as Element; el.removeAttribute('id'); el.querySelectorAll('[data-id]').forEach((q) => { const id = q.getAttribute('data-id')!, t = this.twins.get(id); q.removeAttribute('data-id'); q.setAttribute('data-twin', id); if (t) t.push(q); else this.twins.set(id, [q]); }); l.host.appendChild(el); l.at.set(k, el); } set(el, 'transform', `translate(${f2(k * r.o.d.loop.w)} 0)`); }
  }
  private redefPiece(id: string, defs: string, pre: string): boolean {
    const d = this.layer?.firstElementChild; if (!d || d.tagName !== 'defs') return false;
    const mine = new Set([`${pre}x${id}`, `${pre}f${id}`, `${pre}tp${id}`]);
    const box = document.createElementNS(NS, 'g'); if (defs) box.innerHTML = defs;
    // Se a peça passa a precisar de defs que não existiam antes (ou passa a não precisar), faz montagem completa
    // para garantir a mesma ordem exacta de <defs> que o contentSVG, sem correr atrás de ordem parcial.
    const existingIds = [...d.children].map((k) => k.getAttribute('id') || '').filter((x) => mine.has(x)).sort().join(',');
    const nextIds = [...box.children].map((k) => k.getAttribute('id') || '').sort().join(',');
    if (existingIds !== nextIds) return false;
    for (const k of [...box.children]) {
      const kid = k.getAttribute('id')!;
      for (const old of [...d.children]) if (old.getAttribute('id') === kid) { old.replaceWith(k); break; }
    }
    return true;
  }

  private swap(el: Element, body: string): boolean {
    const box = document.createElementNS(NS, 'g'); box.innerHTML = body;
    const next = [...box.children];
    const own = [...el.children].filter((k) => !k.hasAttribute('data-id') && !k.hasAttribute('data-twin') && !k.hasAttribute('data-ghost'));
    if (own.length === next.length && own.every((k, i) => k.outerHTML === next[i].outerHTML)) return true;
    if (own.length === 1 && next.length === 1 && own[0].tagName === next[0].tagName && own[0].tagName.toLowerCase() !== 'g') {
      own[0].replaceWith(next[0]); return true;
    }
    const anchor = own[0] ?? [...el.children].find((k) => k.hasAttribute('data-id')) ?? null;
    for (const k of next) el.insertBefore(k, anchor);
    for (const k of own) k.remove();
    return true;
  }
}
