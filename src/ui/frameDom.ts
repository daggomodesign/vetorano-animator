// Palco do filme: aplica no DOM a mesma descrição que a exportação escreve em texto (engine/frame.ts).
// Os planos ficam montados e só se mexe no que mudou: reproduzir com câmara, transições e linguagem visual deixa de refazer o SVG
// inteiro a cada quadro. O plano seguinte é preparado pouco antes do corte, para a troca não prender a imagem.
import type { Evald, Project, Shot } from '../core/types';
import { composeFrame, contentOpts, irisSVG, plateDefs, plateOf, sideAttrs, type FrameOpts, type Plate } from '../engine/frame';
import { tileDefs } from '../engine/look';
import { SceneDom } from './sceneDom';

const NS = 'http://www.w3.org/2000/svg';
const make = (n: string, up: Element) => up.appendChild(document.createElementNS(NS, n));
interface Slot { id: string; pre: string; wrap: Element; defs: Element; clipG: Element; filtG: Element; bg: Element; warp: Element; cam: Element; iris: Element; over: Element; dom: SceneDom; used: number }
const SIDE = ['display', 'transform', 'opacity', 'clip-path', 'mask', 'filter'];

export class FrameDom {
  private host: Element | null = null; private root: Element | null = null; private tiles: Element | null = null; private defs: Element | null = null; private body: Element | null = null; private mid: Element | null = null; private over: Element | null = null; private slots = new Map<string, Slot>(); private n = 0; private tick = 0; private memo = new WeakMap<Element, Map<string, string>>(); private seen = '';
  clear() { this.root?.remove(); this.host = this.root = null; this.slots.clear(); this.seen = ''; }
  private set(el: Element, k: string, v: string | undefined) { let m = this.memo.get(el); if (!m) this.memo.set(el, (m = new Map())); if (m.get(k) === (v ?? '')) return; m.set(k, v ?? ''); if (k === '#') this.kids(el, v ?? ''); else if (v) el.setAttribute(k, v); else el.removeAttribute(k); }
  /** Troca só o que mudou. Recriar um filtro a cada quadro, por causa do grão que se desloca ao lado, obrigava a refazer o plano inteiro. */
  private kids(el: Element, html: string) {
    if (!html || !el.firstElementChild) { el.innerHTML = html; return; } const box = document.createElementNS(NS, 'g'); box.innerHTML = html; const a = [...el.children], b = [...box.children];
    b.forEach((n, i) => { const o = a[i]; if (!o) { el.appendChild(n); return; } if (o.outerHTML === n.outerHTML) return; if (o.tagName !== n.tagName || o.firstChild || n.firstChild) { o.replaceWith(n); return; } for (const q of [...o.attributes]) if (!n.hasAttribute(q.name)) o.removeAttribute(q.name); for (const q of [...n.attributes]) if (o.getAttribute(q.name) !== q.value) { if (q.namespaceURI) o.setAttributeNS(q.namespaceURI, q.name, q.value); else o.setAttribute(q.name, q.value); } }); for (let i = b.length; i < a.length; i++) a[i].remove();
  }
  private mount(host: Element, W: number, H: number) {
    this.clear(); host.innerHTML = ''; this.host = host; const r = (this.root = make('g', host)); this.tiles = make('defs', r); const c = make('defs', r); c.innerHTML = `<clipPath id="va-film"><rect width="${W}" height="${H}"/></clipPath>`; this.defs = make('defs', r); this.body = make('g', r); this.mid = document.createElementNS(NS, 'g'); this.over = make('g', r);
  }
  private slot(id: string): Slot {
    let s = this.slots.get(id); if (!s) {
      const wrap = make('g', this.body!), defs = make('defs', wrap), clipG = make('g', wrap), filtG = make('g', clipG), bg = make('rect', filtG), warp = make('g', filtG), cam = make('g', warp), iris = make('g', wrap), over = make('g', wrap); wrap.setAttribute('display', 'none'); iris.setAttribute('pointer-events', 'none'); over.setAttribute('pointer-events', 'none'); bg.setAttribute('pointer-events', 'none'); s = { id, pre: `s${this.n++}_`, wrap, defs, clipG, filtG, bg, warp, cam, iris, over, dom: new SceneDom(), used: 0 }; this.slots.set(id, s);
      if (this.slots.size > 3) { const old = [...this.slots.values()].filter((q) => q.id !== id).sort((a, b) => a.used - b.used)[0]; old.wrap.remove(); this.slots.delete(old.id); }
    } s.used = ++this.tick; return s;
  }
  private plate(s: Slot, p: Plate, o: FrameOpts, W: number, H: number, bg: boolean): boolean {
    const d = plateDefs(p, W, H); this.tile(d); this.set(s.defs, '#', d); this.set(s.bg, 'width', String(W)); this.set(s.bg, 'height', String(H)); this.set(s.bg, 'fill', bg ? p.bg : 'none'); this.set(s.warp, 'transform', p.warp); this.set(s.cam, 'transform', p.cam); this.set(s.filtG, 'filter', p.filter ? `url(#${p.pre}pf)` : ''); this.set(s.clipG, 'clip-path', p.iris ? `url(#${p.pre}iris)` : ''); this.set(s.iris, '#', irisSVG(p, W, H)); this.set(s.over, '#', p.over);
    return s.dom.draw(s.cam, p.ev, { ...contentOpts(p, o, W, H), ids: true, stage: true });
  }
  /** Os azulejos de grão entram uma vez e ficam: uma imagem nova a cada quadro só apareceria no quadro seguinte. */
  private tile(svg: string) { for (const k of ['#va-grain', '#va-snow']) if (svg.includes(k) && !this.seen.includes(k)) { this.seen += k; const g = document.createElementNS(NS, 'g'); g.innerHTML = tileDefs(k); while (g.firstChild) this.tiles!.appendChild(g.firstChild); } }
  /** Desenha o quadro global `g`. Devolve verdadeiro quando foi preciso montar o plano de novo. */
  draw(host: Element, project: Project, g: number, o: FrameOpts, current?: Evald): boolean {
    const W = project.width, H = project.height; if (this.host !== host || this.root?.parentNode !== host) this.mount(host, W, H); const c = composeFrame(project, g, o, current, (sh) => this.slot(sh.id).pre); if (!c) return false;
    const B = this.slot(c.B.shot.id), A = c.A ? this.slot(c.A.shot.id) : null, sb = sideAttrs(c.mix?.b, 'mxb', W, H), sa = sideAttrs(c.mix?.a, 'mxa', W, H), whole = this.plate(B, c.B, o, W, H, !o.flat || !!A); if (A && !sa.attrs.display) this.plate(A, c.A!, o, W, H, true);
    this.set(this.root!, 'clip-path', !o.flat || A ? 'url(#va-film)' : ''); for (const k of SIDE) { this.set(B.wrap, k, sb.attrs[k]); if (A) this.set(A.wrap, k, sa.attrs[k]); } for (const s of this.slots.values()) if (s !== A && s !== B) this.set(s.wrap, 'display', 'none');
    const mix = A && c.mix, d = mix ? sa.defs + sb.defs + (mix.defs ?? '') : ''; this.tile(d); this.set(this.defs!, '#', d); this.set(this.over!, '#', mix ? mix.over ?? '' : ''); this.over!.setAttribute('pointer-events', 'none');
    if (mix) { this.set(this.mid!, '#', mix.between ?? ''); const [lo, hi] = mix.aTop ? [B.wrap, A!.wrap] : [A!.wrap, B.wrap]; if (this.body!.lastChild !== hi || this.mid!.nextSibling !== hi || this.mid!.previousSibling !== lo) this.body!.append(lo, this.mid!, hi); } else if (this.mid!.parentNode) this.mid!.remove(); return whole;
  }
  /** Monta um plano que vem a seguir, sem o mostrar. */
  prepare(project: Project, shot: Shot, o: FrameOpts) { if (!this.root || this.slots.has(shot.id)) return; const s = this.slot(shot.id), W = project.width, H = project.height; this.set(s.wrap, 'display', 'none'); this.plate(s, plateOf(project, shot, 0, o, s.pre), o, W, H, true); }
  has(id: string) { return this.slots.has(id); }
}
