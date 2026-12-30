// Palco incremental: monta o SVG uma vez e só altera o que mudou de quadro para quadro.
// Em `stage: true` os nós ocultos no quadro (opacidade 0, visibilidade temporal, revelação 0) continuam no DOM com
// `display="none"` — voltar ao quadro 0 ou passar fades não obriga a destruir e reconstruir todo o innerHTML.
import type { Evald, Obj, R } from '../core/types';
import { layersOf } from '../engine/order';
import { contentSVG, mattePath, pieceSVG, relMat, rootStageTransform, stageHidden, stageKeepSet, type RenderOpts } from '../engine/render';
import { f2, mstr } from '../engine/geom';

interface Cell { r?: R; o: Obj; p: any; def: R['def']; el: Element | null; body: string | null; disp: boolean; turn: string }
const PLACE = new Set(['x', 'y', 'scaleX', 'scaleY', 'rotation', 'px', 'py', 'skewX', 'pathPos', 'turn', 'expr', 'opacity']);
const NS = 'http://www.w3.org/2000/svg';
const looks = (a: any, b: any) => { for (const k in a) if (a[k] !== b[k] && !PLACE.has(k)) return true; for (const k in b) if (!(k in a) && !PLACE.has(k)) return true; return false; };
const set = (el: Element, name: string, v: string) => { if (v) { if (el.getAttribute(name) !== v) el.setAttribute(name, v); } else if (el.hasAttribute(name)) el.removeAttribute(name); };
const order = (r: R): string => r.kids.map((k) => k.o.id + (k.kids.length ? `(${order(k)})` : '')).join();
const simpleLeaf = (r: R) => r.o.type !== 'group' && r.o.type !== 'bone' && r.o.type !== 'ctrl' && !r.o.d.matte && !r.kids.length && !r.o.d.turn;
const same = (a: Obj, b: Obj, stage: boolean) => a.parent === b.parent && a.type === b.type && (stage || a.visible === b.visible) && a.solo === b.solo && (a.d === b.d || (a.d.back === b.d.back && a.d.matte === b.d.matte && a.d.reference === b.d.reference && !a.d.turn === !b.d.turn && a.d.joint?.mode === b.d.joint?.mode && a.d.evenodd === b.d.evenodd));

/** Camada de um ângulo que ainda não foi montado? */
const keepless = (r: R, ev: Evald, shown: Set<string>): boolean => { let q: R | undefined = r; while (q) { if (q.o.role?.startsWith('view-')) return !shown.has(q.o.id); q = q.o.parent ? ev.byId.get(q.o.parent) : undefined; } return false; };

export class SceneDom {
  private cells = new Map<string, Cell>();
  private ghosts: [Element, string][] = [];
  private mattes: [Element, string][] = [];
  private layer: Element | null = null;
  private key = '';
  private key2 = '';
  private rels: [Element, string, string][] = [];
  /** ângulos já mostrados: os outros só se montam quando forem precisos */
  private shown = new Set<string>();
  stats = { full: 0, touched: 0 };
  clear() { this.layer = null; this.shown.clear(); this.cells.clear(); this.ghosts = []; this.mattes = []; }

  draw(layer: Element, ev: Evald, o: RenderOpts): boolean {
    const key = `${o.quality}|${o.W}|${o.H}|${o.stage ? 1 : 0}|${o.parallaxCam ? 1 : 0}`;
    if (this.layer === layer && this.key === key && this.patch(ev, o)) return false;
    this.build(layer, ev, o); this.layer = layer; this.key = key; this.stats.full++; return true;
  }

  private build(layer: Element, ev: Evald, o: RenderOpts) {
    for (const r of ev.byId.values()) if (!r.off && r.o.role?.startsWith('view-')) this.shown.add(r.o.id);
    layer.innerHTML = contentSVG(ev, o.stage ? { ...o, shown: this.shown } : o); this.cells.clear(); this.key2 = layersOf(ev.byId).key; this.rels = []; this.ghosts = []; this.mattes = [];
    const els = new Map<string, Element>();
    layer.querySelectorAll('[data-rel]').forEach((el) => { const [a, b] = el.getAttribute('data-rel')!.split('|'); this.rels.push([el, a, b]); });
    layer.querySelectorAll('[data-id],[data-ghost],[data-matte]').forEach((el) => {
      const id = el.getAttribute('data-id'), g = el.getAttribute('data-ghost'), m = el.getAttribute('data-matte');
      if (id && !els.has(id)) els.set(id, el); else if (g) this.ghosts.push([el, g]); else if (m) this.mattes.push([el, m]);
    });
    const stage = !!o.stage;
    for (const r of ev.byId.values()) {
      const el = els.get(r.o.id) ?? null;
      const leaf = simpleLeaf(r);
      this.cells.set(r.o.id, { r, o: r.o, p: r.p, def: r.def, el, body: el && leaf ? pieceSVG(r, ev, o).body : null, disp: stage ? (el?.getAttribute('display') === 'none') : el === null, turn: r.o.d.turn ? order(r) : '' });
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
      const obj = r.o !== c.o, props = r.p !== c.p;
      if (stage) {
        if (r.o.type === 'ctrl') { c.o = r.o; c.p = r.p; continue; }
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
      const el = c.el; if (!el) continue;
      if (stage && disp !== c.disp) { set(el, 'display', disp ? 'none' : ''); set(el, 'pointer-events', disp ? 'none' : ''); }
      if (body) {
        const now = pieceSVG(r, ev, o);
        if (!this.redefPiece(r.o.id, now.defs, o.pre || '')) return false;
        if (simpleLeaf(r) && now.body !== c.body) { if (!this.swap(el, now.body)) return false; c.body = now.body; }
        if (o.quality !== 'light' && now.filter) el.setAttribute('filter', now.filter); else el.removeAttribute('filter');
        if (now.blend) el.setAttribute('style', `mix-blend-mode:${now.blend}`); else el.removeAttribute('style');
        set(el, 'opacity', r.p.opacity < 1 ? String(f2(r.p.opacity)) : '');
        c.turn = r.o.d.turn ? order(r) : '';
      } else {
        if (r.p !== c.p) set(el, 'opacity', r.p.opacity < 1 ? String(f2(r.p.opacity)) : '');
      }
      if (r.p !== c.p || o.parallaxCam) set(el, 'transform', o.parallaxCam && !r.o.parent ? rootStageTransform(r, o) : mstr(r.lm));
      c.o = r.o; c.p = r.p; c.def = r.def; c.disp = stage ? disp : c.disp;
      this.stats.touched++;
    }
    if (work.length) {
      for (const [el, a, b] of this.rels) { const x = ev.byId.get(a), y = ev.byId.get(b); if (x && y) set(el, 'transform', relMat(x, y, ev)); }
      for (const [el, id] of this.ghosts) { const r = ev.byId.get(id); if (r) { set(el, 'transform', mstr(r.lm)); set(el, 'opacity', r.p.opacity < 1 ? String(f2(r.p.opacity)) : ''); } }
      for (const [el, id] of this.mattes) { const r = ev.byId.get(id); if (r) { set(el, 'd', mattePath(r)); if (el.parentElement?.tagName === 'mask') set(el, 'opacity', String(f2(r.p.opacity))); } }
    }
    return true;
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
    const own = [...el.children].filter((k) => !k.hasAttribute('data-id') && !k.hasAttribute('data-ghost'));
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
