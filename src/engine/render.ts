// Renderizador: cena avaliada → SVG. Separa a representação interna da apresentação.
import type { Cam, Evald, Obj, Project, R, Shot } from '../core/types';
import { builtinFamily, builtinFont, customFont, fontStyles } from './fonts';
import { letters, textHasInk } from './letters';
import { esc, clamp, rad } from '../core/util';
import { evalShot, evalProps, flatShots, locate, restPaths } from './scene';
import { irisPathD, parallaxTranslate, sceneFxMoveTransform, sceneFxOverlaySVG } from './sfx';
import { layersOf } from './order';
import { inv, mul, transformPath, flatten, f2, mstr, pathD, polygonPts, starPts, varWidthPolygon } from './geom';

export interface SmilData { shape?: string; matte?: string; pos?: string; rot?: string; skew?: string; sc?: string; op?: string; fill?: string; stroke?: string; /** texto letra a letra, um grupo por estado */ frames?: string }
export interface RenderOpts {
  W: number; H: number; quality: 'full' | 'balanced' | 'light';
  tint?: string; assets?: (id: string) => string | undefined; pre?: string;
  exporting?: boolean; nest?: boolean; smil?: Map<string, SmilData>; solo?: boolean; ids?: boolean;
  /** formas articuladas saem sempre como <path data-skin>, mesmo esticadas, para o contorno poder ser trocado quadro a quadro */
  skins?: boolean;
  /** ângulos de personagens já mostrados: os restantes ficam vazios até serem precisos */ shown?: Set<string>;
  /** modo palco incremental: mantém nós montados com display="none" para trocar sem refazer innerHTML */
  stage?: boolean;
  /** parallax integrado à câmara: aplica-se a camadas de nível raiz */
  parallaxCam?: Cam; parallaxRef?: Cam;
}

export const stageHidden = (r: R, keep: Set<string> | null): boolean =>
  !r.o.visible || (r.p.opacity ?? 1) <= 0.001 || (keep !== null && !keep.has(r.o.id)) || (r.o.type === 'text' && !textHasInk(r.p, r.o.d.text, String(r.o.d.text?.text ?? '')));

export const stageKeepSet = (ev: Evald, o: RenderOpts): Set<string> | null => (o.solo && hasSolo(ev) ? soloKeep(ev) : null);

export function rootStageTransform(r: R, o: RenderOpts): string {
  const [dx, dy] = parallaxTranslate(r, o.parallaxCam, o.parallaxRef);
  return (dx || dy ? `translate(${f2(dx)} ${f2(dy)}) ` : '') + mstr(r.lm);
}
export const FONTS: Record<string, string> = {
  sans: "'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif", serif: "Georgia,'Times New Roman',serif",
  mono: "ui-monospace,Menlo,Consolas,monospace", display: "Impact,'Arial Black','Segoe UI',sans-serif", hand: "'Segoe Print','Comic Sans MS',cursive",
};
export const BLENDS = ['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'soft-light', 'difference'];

const VIS: Record<number, [number, number]> = { 1: [9, 10], 2: [11, 6], 3: [12, 3.2], 4: [6.5, 8], 5: [4.5, 5] };
/** Rosto de perfil em linogravura: um olho amendoado, sobrancelha em cunha e boca aberta a corte na borda do rosto. */
function gravuraSVG(p: any, ink: string): string {
  const eo = clamp(p.eyeOpen ?? 1, 0, 1.2), lx = clamp(p.lookX || 0, -1, 1) * 4, ly = clamp(p.lookY || 0, -1, 1) * 1.6, b = clamp(p.brow || 0, -1, 1), sm = clamp(p.smile ?? 0, -1, 1), v = Math.round(p.viseme || 0);
  let g = '';
  if (eo < 0.12) g += `<path d="M-10 -5Q1 1 11 -7" fill="none" stroke="${ink}" stroke-width="3.2"/>`;
  else {
    const up = 13 * eo, lo = 6 * eo;
    g += `<path d="M-10 -5Q-1 ${f2(-6 - up)} 11 -8Q3 ${f2(-5 + lo)} -10 -5Z" fill="#f6ecd4"/><ellipse cx="${f2(2.5 + lx)}" cy="${f2(-7.6 + ly - eo)}" rx="3.7" ry="${f2(Math.min(4.4, 4.6 * eo))}" fill="${ink}"/>`;
    g += `<path d="M-14 -3Q-1 ${f2(-8.5 - up)} 13 -8Q-1 ${f2(-4.5 - up)} -10 -5Z" fill="${ink}"/>`;
  }
  const o = -17 + 3 * b, i = -20 + 7 * b;
  g += `<path d="M-13 ${f2(o)}L2 ${f2(-25 + 2 * b)}L14 ${f2(i)}L2 ${f2(-19 + 3 * b)}Z" fill="${ink}"/>`;
  g += '<g transform="translate(-2.5 3.4)">';
  const open: Record<number, [number, number]> = { 1: [12, 12], 2: [14, 7], 3: [14, 4.5], 4: [8, 9], 5: [6, 5.5] };
  if (open[v]) { const [w, h] = open[v], y = 17.5, x = 19.5 - w, c = f2(y - sm * 3); g += `<path d="M20 ${f2(y - h * .45)}L${x} ${c}L18.5 ${f2(y + h * .6)}Z" fill="${ink}"/>${h > 6 ? `<path d="M19 ${f2(y - h * .36)}L${f2(x + w * .42)} ${f2(y - h * .12)}L18.5 ${f2(y - h * .08)}Z" fill="#f6ecd4"/>` : ''}`; }
  else if (v === 6) g += `<path d="M19.5 18.5L6 17.5" stroke="${ink}" stroke-width="3.2"/>`;
  else { const y = f2(18.5 - sm * 7); g += `<path d="M20 17.2L10 ${f2(19.5 - sm * 1.5)}L3 ${y}L10 ${f2(21.5 - sm * .5)}L19 19.4Z" fill="${ink}"/>`; }
  g += '</g>';
  return `<g transform="scale(${p.fs ?? 1})">${g}</g>`;
}
export function faceSVG(p: any, ink: string, style: string | boolean = ''): string {
  if (style === 'gravura') return gravuraSVG(p, ink);
  const upa = style === true || style === 'upa';
  const eo = clamp(p.eyeOpen ?? 1, 0, 1.2), lx = (p.lookX || 0) * 3.5, ly = (p.lookY || 0) * 3, brow = clamp(p.brow || 0, -1, 1);
  let g = '';
  for (const s of [-1, 1]) {
    const ex = s * 15, ey = upa ? -4+s*2 : -4;
    if (eo < 0.12) g += `<path d="M${ex - 8} ${ey}Q${ex} ${ey + 3} ${ex + 8} ${ey}" fill="none" stroke="${ink}" stroke-width="2.6" stroke-linecap="round"/>`;
    else if(upa) {
      g+=`<ellipse cx="${ex}" cy="${ey}" rx="${s<0?8:9.5}" ry="${f2(10*eo)}" fill="#f8edce" transform="rotate(${s<0?-16:11} ${ex} ${ey})"/><ellipse cx="${f2(ex+lx)}" cy="${f2(ey+ly)}" rx="3.8" ry="${f2(5.5*eo)}" fill="${ink}"/>`;
    } else {
      g += `<ellipse cx="${ex}" cy="${ey}" rx="8.5" ry="${f2(9.5 * Math.min(eo, 1))}" fill="#fff" stroke="${ink}" stroke-width="1.6"/>`;
      g += `<ellipse cx="${f2(ex + lx)}" cy="${f2(ey + ly)}" rx="4.2" ry="${f2(4.8 * Math.min(1, eo + 0.25))}" fill="${ink}"/><circle cx="${f2(ex + lx + 1.3)}" cy="${f2(ey + ly - 1.5)}" r="1.2" fill="#fff"/>`;
    }
    const by = -21, xo = ex + s * 9, xi = ex - s * 9;
    g += `<path d="M${xo} ${f2(by - 3 * brow)}L${xi} ${f2(by + 6 * brow)}" stroke="${ink}" stroke-width="3" stroke-linecap="round"/>`;
  }
  if(upa)g+=`<path d="M-1 1L7 11-3 10Z" fill="${ink}"/>`;
  const v = Math.round(p.viseme || 0), sm = clamp(p.smile ?? 0, -1, 1);
  if (VIS[v]) g += `<ellipse cx="0" cy="17" rx="${VIS[v][0]}" ry="${VIS[v][1]}" fill="#7a1f2b" stroke="${ink}" stroke-width="2.2"/>`;
  else if (v === 6) g += `<path d="M-9 17L9 17" stroke="${ink}" stroke-width="3" stroke-linecap="round"/>`;
  else g += `<path d="M-12 15Q0 ${f2(15 + sm * 14)} 12 15" fill="none" stroke="${ink}" stroke-width="2.8" stroke-linecap="round"/>`;
  return `<g transform="scale(${p.fs ?? 1})">${g}</g>`;
}

function patternDef(id: string, pt: any, c1: string, c2: string, o: RenderOpts): string {
  const s = pt.scale || 16;
  if (pt.k === 'image') {
    const href = pt.asset && o.assets?.(pt.asset);
    return href ? `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${s * 8}" height="${s * 8}"><image xlink:href="${href}" width="${s * 8}" height="${s * 8}" preserveAspectRatio="xMidYMid slice"/></pattern>` : '';
  }
  let inner = '';
  switch (pt.pat) {
    case 'dots': inner = `<rect width="${s}" height="${s}" fill="${c2}"/><circle cx="${s / 2}" cy="${s / 2}" r="${s / 4}" fill="${c1}"/>`; break;
    case 'stripes': inner = `<rect width="${s}" height="${s}" fill="${c2}"/><rect width="${s / 2}" height="${s}" fill="${c1}"/>`; break;
    case 'grid': inner = `<rect width="${s}" height="${s}" fill="${c2}"/><path d="M0 0H${s}M0 0V${s}" stroke="${c1}" stroke-width="${Math.max(1, s / 8)}"/>`; break;
    default: inner = `<rect width="${s}" height="${s}" fill="${c2}"/><rect width="${s / 2}" height="${s / 2}" fill="${c1}"/><rect x="${s / 2}" y="${s / 2}" width="${s / 2}" height="${s / 2}" fill="${c1}"/>`;
  }
  return `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${s}" height="${s}" patternTransform="rotate(${pt.angle || 0})">${inner}</pattern>`;
}

function fillRef(r: R, defs: string[], o: RenderOpts): string {
  const pt = r.o.d.paint || { k: 'solid' }, p = r.p;
  if (pt.k === 'none') return 'none';
  if (o.tint) return o.tint;
  const id = `${o.pre || ''}f${r.o.id}`;
  if (pt.k === 'linear') {
    const a = rad(pt.angle ?? 90), dx = Math.cos(a) / 2, dy = Math.sin(a) / 2;
    defs.push(`<linearGradient id="${id}" x1="${f2(0.5 - dx)}" y1="${f2(0.5 - dy)}" x2="${f2(0.5 + dx)}" y2="${f2(0.5 + dy)}"><stop offset="0" stop-color="${p.fill}"/>${pt.mid ? `<stop offset="0.5" stop-color="${pt.mid}"/>` : ''}<stop offset="1" stop-color="${p.fill2}"/></linearGradient>`);
    return `url(#${id})`;
  }
  if (pt.k === 'radial') {
    defs.push(`<radialGradient id="${id}" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="${p.fill}"/>${pt.mid ? `<stop offset="0.5" stop-color="${pt.mid}"/>` : ''}<stop offset="1" stop-color="${p.fill2}"/></radialGradient>`);
    return `url(#${id})`;
  }
  if (pt.k === 'pattern' || pt.k === 'image') {
    const d = patternDef(id, pt, p.fill, p.fill2, o);
    if (!d) return p.fill;
    defs.push(d);
    return `url(#${id})`;
  }
  return p.fill ?? 'none';
}
function strokeAttrs(r: R, o: RenderOpts, widthExtra = 0, color?: string): string {
  const p = r.p, st = r.o.d.stroke || {}, w = (p.strokeWidth || 0) + widthExtra;
  if (!(w > 0)) return 'stroke="none"';
  let dash = '';
  if (st.dash === 'dash') dash = `${w * 3} ${w * 2}`; else if (st.dash === 'dot') dash = `0.1 ${w * 2}`; else if (st.dash) dash = st.dash;
  return `stroke="${o.tint || color || p.stroke}" stroke-width="${f2(w)}" stroke-linecap="${st.dash === 'dot' ? 'round' : st.cap || 'round'}" stroke-linejoin="${st.join || 'round'}"${dash ? ` stroke-dasharray="${dash}"${st.do ? ` stroke-dashoffset="${f2(st.do)}"` : ''}` : ''}${st.o != null && st.o < 1 ? ` stroke-opacity="${st.o}"` : ''}`;
}
/** Contorno completo da forma articulada, dobrada ou não. */
export const skinD = (r: R) => (r.def ?? restPaths(r)).map(pathD).join('');
function geom(r: R, attrs: string, inner = '', skins = false): string {
  const { o, p } = r;
  if (r.def || (skins && (r.skin || r.flex))) return `<path${skins && (r.skin || r.flex) ? ` data-skin="${o.id}"` : ''} d="${skinD(r)}"${o.d.sub && o.d.evenodd ? ' fill-rule="evenodd"' : ''} ${attrs}>${inner}</path>`;
  switch (o.type) {
    case 'rect': return `<rect x="${f2(-p.w / 2)}" y="${f2(-p.h / 2)}" width="${Math.max(0, f2(p.w))}" height="${Math.max(0, f2(p.h))}" rx="${f2(clamp(p.r || 0, 0, Math.min(p.w, p.h) / 2))}" ${attrs}>${inner}</rect>`;
    case 'ellipse': return `<ellipse rx="${Math.max(0, f2(p.rx))}" ry="${Math.max(0, f2(p.ry))}" ${attrs}>${inner}</ellipse>`;
    case 'polygon': return `<polygon points="${polygonPts(p.sides ?? 5, p.radius).map((q) => q.map(f2).join(',')).join(' ')}" ${attrs}>${inner}</polygon>`;
    case 'star': return `<polygon points="${starPts(p.points ?? 5, p.radius, p.inner ?? 0.45).map((q) => q.map(f2).join(',')).join(' ')}" ${attrs}>${inner}</polygon>`;
    case 'path': return `<path d="${pathD(p.shape ?? o.d.path)}${((p.sub ?? o.d.sub) || []).map(pathD).join('')}"${o.d.sub && o.d.evenodd ? ' fill-rule="evenodd"' : ''} ${attrs}>${inner}</path>`;
  }
  return '';
}

function filterDef(r: R, id: string, o: RenderOpts): string {
  if (o.quality === 'light') return '';
  const p = r.p, fx = r.o.d.fx || {};
  let s = '', cur = 'SourceGraphic';
  if (p.distort > 0 && o.quality === 'full') {
    s += `<feTurbulence type="fractalNoise" baseFrequency="0.015" numOctaves="2" seed="3" result="n"/><feDisplacementMap in="${cur}" in2="n" scale="${f2(p.distort)}" result="d"/>`;
    cur = 'd';
  }
  if (p.blur > 0) { s += `<feGaussianBlur in="${cur}" stdDeviation="${f2(p.blur)}" result="b"/>`; cur = 'b'; }
  if (p.shadow > 0) {
    s += `<feDropShadow in="${cur}" dx="${f2(p.shadowX)}" dy="${f2(p.shadowY)}" stdDeviation="${f2(p.shadowBlur / 2)}" flood-color="${fx.shadowColor || '#000'}" flood-opacity="${f2(clamp(p.shadow, 0, 1))}" result="s"/>`;
    cur = 's';
  }
  if (p.glow > 0) {
    s += `<feGaussianBlur in="${cur}" stdDeviation="${f2(4 + p.glow * 8)}" result="gb"/><feFlood flood-color="${fx.glowColor || '#ffd24a'}" flood-opacity="${f2(clamp(p.glow, 0, 1))}"/><feComposite in2="gb" operator="in" result="gc"/><feMerge><feMergeNode in="gc"/><feMergeNode in="${cur}"/></feMerge>`;
  }
  if (!s) return '';
  return `<filter id="${id}" x="-50%" y="-50%" width="200%" height="200%" color-interpolation-filters="sRGB">${s}</filter>`;
}

function textEl(r: R, ev: Evald, defs: string[], o: RenderOpts, fill: string, anim = ''): string {
  const t = r.o.d.text || {}, p = r.p;
  const txt = String(t.text ?? '');
  const base = `font-family="${(customFont(t.font) ? t.font + ',' + FONTS.sans : builtinFont(t.font) ? builtinFamily(t.font) + ',' + FONTS.sans : Object.prototype.hasOwnProperty.call(FONTS,t.font) ? FONTS[t.font] : FONTS.sans).replace(/"/g, "'")}" font-size="${f2(p.fontSize)}" font-weight="${t.bold ? 700 : 400}" letter-spacing="${f2(p.tracking || 0)}" text-anchor="${t.anchor || 'middle'}" fill="${fill}" ${strokeAttrs(r, o)} paint-order="stroke"`;
  const tp = t.onPath && ev.byId.get(t.onPath);
  if (tp && tp.o.type === 'path') {
    const id = `${o.pre || ''}tp${r.o.id}`;
    defs.push(`<path id="${id}" d="${pathD(tp.def?.[0] ?? tp.p.shape ?? tp.o.d.path)}"/>`);
    return `<text ${base}><textPath xlink:href="#${id}" startOffset="${t.anchor === 'start' ? '0%' : t.anchor === 'end' ? '100%' : '50%'}">${letters(txt, p, t, true)}</textPath>${anim}</text>`;
  }
  return `<text ${base}>${letters(txt, p, t)}${anim}</text>`;
}

/** Texto que muda letra a letra num SVG animado: cada estado diferente é um grupo que só se vê nos seus quadros. */
export function textFrames(o: Obj, evs: Evald[], attrs: string): string | null {
  const l = evs.map((e) => { const r = e.byId.get(o.id)!, defs: string[] = [], s = textEl(r, e, defs, { W: 0, H: 0 } as RenderOpts, fillRef(r, defs, { W: 0, H: 0 } as RenderOpts)); return defs.length ? null : s; });
  if (l.some((s) => s === null) || l.every((s) => s === l[0])) return null;
  return [...new Set(l as string[])].map((s) => `<g opacity="${l[0] === s ? 1 : 0}"><animate attributeName="opacity" values="${l.map((q) => (q === s ? 1 : 0)).join(';')}" ${attrs.replace('linear', 'discrete')}/>${s}</g>`).join('');
}
/** Numa linha dividida com ponta reta ou largura variável, um disco fecha o cotovelo. Com ponta redonda o próprio traço já o faz. */
function jointDisc(r: R, o: RenderOpts): string {
  const j = r.o.d.joint, st = r.o.d.stroke || {}, w = r.p.strokeWidth || 0, taper = (st.vs ?? 1) !== 1 || (st.ve ?? 1) !== 1;
  if (j?.mode !== 'line' || !(w > 0) || st.dash || (!taper && (st.cap || 'round') === 'round')) return '';
  return `<circle cx="${f2(r.p.px)}" cy="${f2(r.p.py)}" r="${f2((w / 2) * (j.end === 0 ? st.ve ?? 1 : st.vs ?? 1))}" fill="${o.tint || r.p.stroke}"/>`;
}
function shapeInner(r: R, ev: Evald, defs: string[], o: RenderOpts): string {
  const { o: ob, p } = r, sm = o.smil?.get(ob.id);
  const fill = fillRef(r, defs, o);
  const fillAnim = sm?.fill || '', strokeAnim = sm?.stroke || '';
  switch (ob.type) {
    case 'face': return faceSVG(p, o.tint || ob.d.ink || '#2b1b17',ob.d.faceStyle);
    case 'image': {
      const href = ob.d.asset && o.assets?.(ob.d.asset);
      return href ? `<image xlink:href="${href}" x="${-p.w / 2}" y="${-p.h / 2}" width="${p.w}" height="${p.h}" preserveAspectRatio="none"/>` : `<rect x="${-p.w / 2}" y="${-p.h / 2}" width="${p.w}" height="${p.h}" fill="#ddd" stroke="#999"/>`;
    }
    case 'text': return sm?.frames ?? textEl(r, ev, defs, o, fill, fillAnim);
    default: {
      let s = '';
      const st = ob.d.stroke || {};
      if (st.w2 > 0 && p.strokeWidth > 0) s += geom(r, `fill="none" ${strokeAttrs(r, o, st.w2 * 2, st.c2)}`, sm?.shape || '', o.skins);
      if (ob.type === 'path' && (st.vs !== 1 || st.ve !== 1) && p.strokeWidth > 0) {
        const pts = flatten(r.def?.[0] ?? p.shape ?? ob.d.path, 3);
        s += jointDisc(r, o) + `<polygon points="${varWidthPolygon(pts, p.strokeWidth, st.vs ?? 1, st.ve ?? 1)}" fill="${o.tint || p.stroke}">${strokeAnim ? strokeAnim.replace(/attributeName="stroke"/g, 'attributeName="fill"') : ''}</polygon>`;
        if (fill !== 'none') s += geom(r, `fill="${fill}" stroke="none"`, fillAnim + (sm?.shape || ''), o.skins);
        return s;
      }
      const inner = (fillAnim || '') + (strokeAnim || '') + (sm?.shape || '');
      s += jointDisc(r, o) + geom(r, `fill="${fill}" ${strokeAttrs(r, o)}`, inner, o.skins);
      return s;
    }
  }
}

/** Só a própria peça, sem filhos: é o que o palco troca quando uma camada muda (ver ui/sceneDom.ts). */
export interface Piece { body: string; defs: string; blend: string; filter: string; opacity: string }
export function pieceSVG(r: R, ev: Evald, o: RenderOpts): Piece {
  const defs: string[] = [], fxId = `${o.pre || ''}x${r.o.id}`, fd = o.quality === 'light' ? '' : filterDef(r, fxId, o); if (fd) defs.push(fd);
  const body = r.o.type === 'group' || r.o.type === 'bone' || r.o.type === 'ctrl' ? '' : shapeInner(r, ev, defs, o);
  return { body, defs: defs.join(''), blend: r.o.blend && r.o.blend !== 'normal' ? r.o.blend : '', filter: fd ? `url(#${fxId})` : '', opacity: r.p.opacity < 1 ? String(f2(r.p.opacity)) : '' };
}

function hasSolo(ev: Evald) { for (const r of ev.byId.values()) if (r.o.solo) return true; return false; }
function soloKeep(ev: Evald): Set<string> {
  const keep = new Set<string>();
  const mark = (r: R) => { keep.add(r.o.id); r.kids.forEach(mark); };
  for (const r of ev.byId.values()) if (r.o.solo) {
    mark(r);
    let c: R | undefined = r;
    while (c && c.o.parent) { c = ev.byId.get(c.o.parent); if (c) keep.add(c.o.id); }
  }
  return keep;
}

/** A última forma deve ser uma folha direta do grupo. */
export function matteSource(group:R) {
  if(group.o.type!=='group' || group.kids.length<2) return;
  const source=group.kids[group.kids.length-1];
  if(source.o.visible && source.kids.every(k=>k.o.type==='bone'&&k.o.d.joint&&!k.kids.length) && ['rect','ellipse','star','polygon','path'].includes(source.o.type)) return source;
}
export function mattePath(r:R) {
  return (r.def??restPaths(r)).map(pd=>pathD(transformPath(pd,r.lm))).join('');
}
/** Leva uma peça do sítio onde está presa para dentro de `at`, sem a mexer no ecrã. */
export const relMat = (at: R, k: R, ev: Evald): string => { const u = k.o.parent ? ev.byId.get(k.o.parent)?.m : undefined, i = inv(at.m); return mstr(u ? mul(i, u) : i); };
export function contentSVG(ev: Evald, o: RenderOpts): string {
  const defs: string[] = [];
  const keep = o.solo && hasSolo(ev) ? soloKeep(ev) : null, L = layersOf(ev.byId, undefined, !!o.smil);
  const frame = (r: R, attrs: string, inner: string): string => {
    const p = r.p, sm = o.smil?.get(r.o.id);
    if (attrs && !attrs.endsWith(' ')) attrs += ' '; // atributos colados invalidavam o SVG lido como imagem (miniaturas)
    if (!o.nest) return `<g ${attrs}transform="${o.parallaxCam && !r.o.parent ? rootStageTransform(r, o) : mstr(r.lm)}">${inner}</g>`;
    return `<g ${attrs}${sm?.op ? `opacity="${f2(p.opacity)}"` : ''}>${sm?.op || ''}<g transform="translate(${f2(p.x)} ${f2(p.y)})">${sm?.pos || ''}<g transform="rotate(${f2(p.rotation)})">${sm?.rot || ''}<g transform="skewX(${f2(p.skewX || 0)})">${sm?.skew || ''}<g transform="scale(${f2(p.scaleX)} ${f2(p.scaleY)})">${sm?.sc || ''}<g transform="translate(${f2(-(p.px || 0))} ${f2(-(p.py || 0))})">${inner}</g></g></g></g></g></g>`;
  };
  const under = (r: R): string => slots(r, L.under.get(r));
  const over = (r: R): string => slots(r, L.over.get(r));
  const slots = (r: R, list: typeof L.under extends Map<any, infer S> ? S | undefined : never): string => (list ?? []).map(({ r: k, via, free }) => {
    if (via.some((v) => !v.o.visible || (keep && !keep.has(v.o.id)) || (v.p.opacity <= 0 && !o.skins && !o.stage))) return '';
    if (free && !o.smil) { const s = node(k); return s && `<g ${o.ids === false ? '' : `data-rel="${r.o.id}|${k.o.id}" `}transform="${relMat(r, k, ev)}">${s}</g>`; } // no SVG animado cada peça segue a hierarquia
    return via.reduceRight((s, v) => s && frame(v, `${o.ids === false ? '' : `data-ghost="${v.o.id}" `}${!o.smil?.get(v.o.id)?.op && v.p.opacity < 1 ? `opacity="${f2(v.p.opacity)}" ` : ''}`, s), node(k));
  }).join('');
  const wrapMatte = (r: R, source: R | undefined, inner: string): string => {
    if (!source) return inner;
    const ob = r.o, alpha = ob.d.matte === 'alpha';
    const id = `${o.pre || ''}matte${defs.length}_${ob.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
    const rule = source.o.d.evenodd ? 'evenodd' : 'nonzero';
    const silhouette = `<path ${o.ids === false ? '' : `data-matte="${esc(source.o.id)}"`} d="${mattePath(source)}" fill="white" clip-rule="${rule}" fill-rule="${rule}" opacity="${alpha ? f2(source.p.opacity) : 1}">${o.smil?.get(source.o.id)?.matte || ''}</path>`;
    defs.push(alpha ? `<mask id="${id}" mask-type="alpha">${silhouette}</mask>` : `<clipPath id="${id}">${silhouette}</clipPath>`);
    return `<g ${alpha ? 'mask' : 'clip-path'}="url(#${id})">${inner}</g>`;
  };
  const node = (r: R, parentHidden = false): string => {
    const ob = r.o, p = r.p;
    if (o.exporting && ob.type === 'image' && ob.d.reference) return '';
    if (ob.type === 'ctrl') return '';
    const source = (ob.d.matte === 'clip' || ob.d.matte === 'alpha') ? matteSource(r) : undefined;
    let attrs = o.ids === false ? '' : `data-id="${ob.id}" `;
    if (ob.blend && ob.blend !== 'normal') attrs += `style="mix-blend-mode:${ob.blend}" `;
    const fxId = `${o.pre || ''}x${ob.id}`;
    const fd = o.quality === 'light' ? '' : filterDef(r, fxId, o);
    if (fd) { defs.push(fd); attrs += `filter="url(#${fxId})" `; }
    if (o.stage) {
      if (r.off && o.shown && ob.role?.startsWith('view-') && !o.shown.has(ob.id)) return frame(r, attrs + 'display="none" pointer-events="none" ', '');
      if (stageHidden(r, keep) || parentHidden) attrs += 'display="none" pointer-events="none" ';
      else if (p.opacity < 1) attrs += `opacity="${f2(p.opacity)}" `;
      let inner = ob.type === 'group' || ob.type === 'bone' ? under(r) + r.kids.filter(k => k !== source && !L.moved.has(k)).map(k => node(k)).join('') + over(r) : under(r) + shapeInner(r, ev, defs, o);
      inner = wrapMatte(r, source, inner);
      if (ob.type !== 'group' && ob.type !== 'bone' && r.kids.length) inner = inner + r.kids.filter((k) => !L.moved.has(k)).map((k) => node(k)).join('');
      return frame(r, attrs, inner);
    }
    if (!ob.visible || parentHidden || (keep && !keep.has(ob.id))) return '';
    if (p.opacity <= 0 && !o.skins) return '';
    if (p.opacity < 1 && !o.smil?.get(ob.id)?.op) attrs += `opacity="${f2(p.opacity)}"`;
    let inner = ob.type === 'group' || ob.type === 'bone' ? under(r) + r.kids.filter(k => k !== source && !L.moved.has(k)).map(k => node(k)).join('') + over(r) : under(r) + shapeInner(r, ev, defs, o);
    inner = wrapMatte(r, source, inner);
    if (ob.type !== 'group' && ob.type !== 'bone' && r.kids.length) inner = inner + r.kids.filter((k) => !L.moved.has(k)).map((k) => node(k)).join('');
    return frame(r, attrs, inner);
  };
  const body = ev.roots.map((r) => node(r)).join('');
  return `<defs>${defs.join('')}</defs>${body}`;
}

export function camMat(cam: { x: number; y: number; zoom: number; rotation: number }, W: number, H: number) {
  return `translate(${W / 2} ${H / 2}) rotate(${f2(-cam.rotation)}) scale(${f2(cam.zoom)}) translate(${f2(-cam.x)} ${f2(-cam.y)})`;
}
export function shotLayer(project: Project, shot: Shot, f: number, o: RenderOpts, camera = true, ev?: Evald): string {
  ev = ev ?? evalShot(shot, f, project.fps);
  const oo = camera && o.tint === undefined ? { ...o, parallaxCam: ev.cam, parallaxRef: shot.cam } : o;
  const content = contentSVG(ev, oo);
  return camera ? `<rect width="${o.W}" height="${o.H}" fill="${o.tint ? 'none' : shot.bg}"/><g transform="${camMat(ev.cam, o.W, o.H)}">${content}</g>` : content;
}
const NS = 'xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"';
export function svgWrap(W: number, H: number, body: string, outW = W, outH = H) {
  return `<svg ${NS} viewBox="0 0 ${W} ${H}" width="${outW}" height="${outH}">${body}</svg>`;
}
/** Quadro completo do episódio (com câmara, parallax, íris da câmara, efeitos de cena e transições). */
export function frameSVG(project: Project, g: number, o: Omit<RenderOpts, 'W' | 'H'> & { transitions?: boolean; outW?: number; outH?: number }, current?:Evald): string {
  const W = project.width, H = project.height;
  const loc = locate(project, g);
  if (!loc) return svgWrap(W, H, `<rect width="${W}" height="${H}" fill="#fff"/>`, o.outW ?? W, o.outH ?? H);
  const { fs, f } = loc;
  const oo: RenderOpts = { ...o, W, H };
  const B = shotLayer(project, fs.shot, f, { ...oo, pre: 'b_' }, true, current);
  const tr = fs.shot.trIn;
  const fl = flatShots(project);
  let out = `<g clip-path="url(#clipall)">${B}</g>`;
  const inten = tr.intensity ?? 1;
  if (o.transitions !== false && tr.type !== 'cut' && f < tr.dur && fs.idx > 0) {
    const prev = fl[fs.idx - 1].shot;
    const A = shotLayer(project, prev, prev.dur - 1, { ...oo, pre: 'a_' });
    const pr = (f + 1) / (tr.dur + 1);
    switch (tr.type) {
      case 'fade': out = `<g>${A}</g><g opacity="${f2(pr)}">${B}</g>`; break;
      case 'dip': out = pr < 0.5 ? `<g>${A}</g><rect width="${W}" height="${H}" fill="#000" opacity="${f2(pr * 2)}"/>` : `<g>${B}</g><rect width="${W}" height="${H}" fill="#000" opacity="${f2((1 - pr) * 2)}"/>`; break;
      case 'wipe': out = `<g>${A}</g><clipPath id="trc"><rect width="${f2(W * pr)}" height="${H}"/></clipPath><g clip-path="url(#trc)">${B}</g>`; break;
      case 'slide': { const amt = (0.35 + 0.65 * clamp(inten, 0, 1)); out = inten === 1 ? `<g transform="translate(${f2(-W * pr * 0.35)} 0)">${A}</g><g transform="translate(${f2(W * (1 - pr))} 0)">${B}</g>` : `<g transform="translate(${f2(-W * pr * amt)} 0)">${A}</g><g transform="translate(${f2(W * amt * (1 - pr))} 0)">${B}</g>`; break; }
      case 'iris': out = `<g>${A}</g><clipPath id="trc"><circle cx="${W / 2}" cy="${H / 2}" r="${f2(pr * Math.hypot(W, H) / 2)}"/></clipPath><g clip-path="url(#trc)">${B}</g>`; break;
      case 'zoom': { const sc = 1.5 - 0.5 * pr; out = `<g opacity="${f2(1 - pr * 0.7)}">${A}</g><g opacity="${f2(pr)}" transform="translate(${W / 2} ${H / 2}) scale(${f2(0.65 + 0.35 * pr)}) translate(${-W / 2} ${-H / 2})">${B}</g>`; void sc; break; }
      case 'flash': { const fl = Math.sin(Math.PI * pr) * clamp(inten, 0, 1); out = `<g>${A}</g><g opacity="${f2(pr)}">${B}</g><rect width="${W}" height="${H}" fill="#ffffff" opacity="${f2(fl)}"/>`; break; }
    }
  }

  const ci = fs.shot.camIris, useIris = !o.tint && !!ci?.enabled, useSfx = !o.tint && !!(fs.shot.sceneFx && fs.shot.sceneFx.length);
  if (!useIris && !useSfx) return svgWrap(W, H, `${fontStyles(project,o.assets)}<clipPath id="clipall"><rect width="${W}" height="${H}"/></clipPath>${out}`, o.outW ?? W, o.outH ?? H);

  const camNow = (current ? current.cam : evalProps(fs.shot.cam, fs.shot.tracks.camera, f, project.fps)) as Cam;
  let inner = out;
  if (useSfx) { const mv = sceneFxMoveTransform(fs.shot, f, W, H); if (mv) inner = `<g transform="${mv}">${inner}</g>`; }
  let irisDefs = '';
  if (useIris && ci) {
    const id = 'sfxIris';
    const ip = irisPathD(fs.shot, camNow, W, H);
    irisDefs = `<clipPath id="${id}"><path d="${ip}"/></clipPath>`;
    inner = `<g clip-path="url(#${id})">${inner}</g>`;
    if (ci.matte && ci.matte !== 'none') inner += `<path d="M0 0H${W}V${H}H0Z ${ip}" fill="${ci.matte}" fill-rule="evenodd"/>`;
    if (ci.stroke && ci.stroke !== 'none' && ci.strokeWidth > 0) inner += `<path d="${ip}" fill="none" stroke="${ci.stroke}" stroke-width="${f2(ci.strokeWidth)}"/>`;
  }
  if (useSfx) inner += sceneFxOverlaySVG(fs.shot, f, W, H);
  return svgWrap(W, H, `${fontStyles(project,o.assets)}<defs><clipPath id="clipall"><rect width="${W}" height="${H}"/></clipPath>${irisDefs}</defs><g clip-path="url(#clipall)">${inner}</g>`, o.outW ?? W, o.outH ?? H);
}
