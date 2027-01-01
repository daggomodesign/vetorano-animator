// Vetorano 1.0.1 — objetos de apresentação (experimentais).
// Nada aqui cria um tipo novo de objeto: um gráfico é um grupo de retângulos, caminhos e textos; uma moldura é um grupo com
// recorte (d.matte='clip', o último filho é a forma que recorta) e uma imagem dentro. Assim tudo se move, anima, grava e exporta
// com as ferramentas que já existem, e os projetos continuam a abrir em versões anteriores (os dados extra ficam em `d.pres`).
import type { Obj, PathData, PNode, Project, Shot } from '../core/types';
import { newObj } from '../engine/scene';
import { setKey } from '../engine/anim';
import { uid } from '../core/util';
import { addAssetFromDataURL } from '../io/assets';

export type ChartKind = 'bar' | 'line' | 'pie';
export interface ChartSpec {
  kind: ChartKind; values: number[]; labels: string[]; colors: string[];
  w: number; h: number; /** barras: espaço entre barras 0–0,8 */ gap: number; /** barras: canto arredondado */ radius: number;
  /** pizza: furo central 0–0,8 (anel) */ hole: number; /** linha: espessura */ line: number;
  axis: boolean; axisColor: string; showValues: boolean; showLabels: boolean; textColor: string; font: number;
}
export type FrameShape = 'rect' | 'round' | 'circle';
export interface FrameSpec { shape: FrameShape; w: number; h: number; border: number; borderColor: string; radius: number }
export interface PresData { k: 'chart' | 'frame' | 'callout' | 'arrow' | 'kpi'; v: 1; chart?: ChartSpec; frame?: FrameSpec }

export const PALETTE = ['#2f6fed', '#e5732f', '#34a853', '#a142f4', '#f2b705', '#e8455a', '#14a3b8', '#6b7280'];
const n = (x: number, y: number, ix = 0, iy = 0, ox = 0, oy = 0, t: PNode['t'] = 'c'): PNode => ({ x, y, ix, iy, ox, oy, t });
const r2 = (v: number) => Math.round(v * 100) / 100;

export function defaultChart(kind: ChartKind): ChartSpec {
  const base = { w: 520, h: 320, gap: 0.32, radius: 6, hole: 0, line: 6, axis: true, axisColor: '#3d3d45', showValues: true, showLabels: true, textColor: '#2b2b33', font: 20, colors: [...PALETTE] };
  if (kind === 'pie') return { ...base, kind, w: 320, h: 320, values: [40, 25, 20, 15], labels: ['A', 'B', 'C', 'D'], axis: false };
  if (kind === 'line') return { ...base, kind, values: [12, 28, 22, 40, 36, 55], labels: ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun'], colors: ['#2f6fed'] };
  return { ...base, kind, values: [30, 55, 42, 70], labels: ['T1', 'T2', 'T3', 'T4'] };
}
export const presOf = (o: Obj | undefined | null): PresData | undefined => (o?.d?.pres && typeof o.d.pres === 'object' ? o.d.pres : undefined);
/** O objeto de apresentação a que pertence `id` (ele próprio ou um antepassado). */
export function presRoot(shot: Shot, id: string | undefined): Obj | undefined {
  let o = id ? shot.objects.find((x) => x.id === id) : undefined;
  for (let i = 0; o && i < 40; i++) { if (presOf(o)) return o; o = o.parent ? shot.objects.find((x) => x.id === o!.parent) : undefined; }
  return undefined;
}
const descendants = (shot: Shot, id: string): Obj[] => { const out: Obj[] = []; const walk = (pid: string) => { for (const o of shot.objects) if (o.parent === pid) { out.push(o); walk(o.id); } }; walk(id); return out; };
export const childByRole = (shot: Shot, root: Obj, role: string, i = 0) => descendants(shot, root.id).filter((o) => o.role === role)[i];

const txt = (name: string, text: string, x: number, y: number, size: number, fill: string, bold = false, anchor: 'start' | 'middle' | 'end' = 'middle') =>
  newObj('text', name, { x, y, fontSize: size, fill }, { text: { text, font: 'sans', bold, anchor, onPath: '' } });
const shapeP = (fill: string, stroke = '#1a1a1a', strokeWidth = 0) => ({ fill, stroke, strokeWidth });
const noFill = () => ({ paint: { k: 'none' } });

/** Arco (centro 0,0) em segmentos Bézier ≤ 90°. Devolve os nós do início ao fim, com as asas já postas. */
function arcNodes(r: number, a0: number, a1: number): PNode[] {
  const segs = Math.max(1, Math.ceil(Math.abs(a1 - a0) / (Math.PI / 2))), d = (a1 - a0) / segs, k = (4 / 3) * Math.tan(d / 4) * r, out: PNode[] = [];
  for (let i = 0; i <= segs; i++) {
    const a = a0 + d * i, x = r * Math.cos(a), y = r * Math.sin(a), tx = -Math.sin(a) * k, ty = Math.cos(a) * k;
    out.push(n(r2(x), r2(y), i > 0 ? r2(-tx) : 0, i > 0 ? r2(-ty) : 0, i < segs ? r2(tx) : 0, i < segs ? r2(ty) : 0, 's'));
  }
  return out;
}
export function wedgePath(R: number, hole: number, a0: number, a1: number): PathData {
  const outer = arcNodes(R, a0, a1);
  if (hole <= 0.01) return { n: [n(0, 0, 0, 0, 0, 0, 'c'), ...outer], closed: true };
  const inner = arcNodes(R * hole, a1, a0);
  return { n: [...outer, ...inner], closed: true };
}

/** Peças do gráfico, em coordenadas do grupo (centro = 0,0). `prev` permite reaproveitar ids (e com eles a animação). */
function chartKids(c: ChartSpec, gid: string, prev: Obj[]): Obj[] {
  const used = new Set<string>();
  const reuse = (o: Obj, role: string, i: number): Obj => {
    const old = prev.filter((q) => q.role === role)[i];
    o.role = role; o.d.pi = i; o.parent = gid;
    if (old && !used.has(old.id)) { used.add(old.id); o.id = old.id; o.name = old.name; o.visible = old.visible; o.locked = old.locked; for (const k of ['opacity', 'rotation', 'skewX']) if (old.p[k] !== undefined) o.p[k] = old.p[k]; if (role !== 'pres-bar' && role !== 'pres-slice' && role !== 'pres-mask') { o.p.scaleX = old.p.scaleX; o.p.scaleY = old.p.scaleY; } if (old.d.fx) o.d.fx = old.d.fx; }
    return o;
  };
  const vals = c.values.length ? c.values.map((v) => (Number.isFinite(v) ? v : 0)) : [0];
  const color = (i: number) => c.colors[i % Math.max(1, c.colors.length)] || PALETTE[i % PALETTE.length];
  const out: Obj[] = [], W = c.w, H = c.h, x0 = -W / 2, y0 = H / 2;
  if (c.kind === 'pie') {
    const R = Math.min(W, H) / 2, tot = vals.reduce((s, v) => s + Math.max(0, v), 0) || 1; let a = -Math.PI / 2;
    vals.forEach((v, i) => {
      const da = (Math.max(0, v) / tot) * Math.PI * 2, s = newObj('path', `Fatia ${i + 1}`, shapeP(color(i), '#ffffff', 2), { path: wedgePath(R, c.hole, a, a + Math.max(da, 0.0001)) });
      out.push(reuse(s, 'pres-slice', i));
      if (c.showValues && da > 0.18) { const m = a + da / 2, rr = R * (c.hole > 0.01 ? (1 + c.hole) / 2 : 0.64); out.push(reuse(txt(`Valor ${i + 1}`, `${Math.round((Math.max(0, v) / tot) * 100)}%`, r2(Math.cos(m) * rr), r2(Math.sin(m) * rr + c.font * 0.35), c.font, '#ffffff', true), 'pres-value', i)); }
      a += da;
    });
    if (c.showLabels) vals.forEach((_, i) => { const y = -R + i * (c.font + 10) + c.font; out.push(reuse(newObj('rect', `Legenda ${i + 1}`, { ...shapeP(color(i)), x: R + 30, y: y - c.font * 0.35, w: c.font * 0.8, h: c.font * 0.8, r: 3 }), 'pres-key', i)); out.push(reuse(txt(`Rótulo ${i + 1}`, c.labels[i] ?? '', R + 30 + c.font, y, c.font, c.textColor, false, 'start'), 'pres-label', i)); });
    return out;
  }
  const max = Math.max(1, ...vals.map((v) => Math.abs(v))), lab = c.showLabels ? c.font + 12 : 0, plotH = H - lab - (c.showValues ? c.font + 8 : 0), base = y0 - lab;
  if (c.axis) out.push(reuse(newObj('path', 'Eixos', { ...shapeP('#000000', c.axisColor, 2) }, { ...noFill(), path: { n: [n(x0, base - plotH - 6), n(x0, base), n(x0 + W, base)], closed: false } }), 'pres-axis', 0));
  const step = W / vals.length;
  if (c.kind === 'bar') {
    vals.forEach((v, i) => {
      const bw = Math.max(2, step * (1 - c.gap)), bh = Math.max(1, (Math.abs(v) / max) * plotH), cx = x0 + step * (i + 0.5);
      out.push(reuse(newObj('rect', `Barra ${i + 1}`, { ...shapeP(color(i)), x: r2(cx), y: r2(base), w: r2(bw), h: r2(bh), r: Math.min(c.radius, bw / 2), px: 0, py: r2(bh / 2) }), 'pres-bar', i));
      if (c.showValues) out.push(reuse(txt(`Valor ${i + 1}`, String(v), r2(cx), r2(base - bh - 8), c.font, c.textColor, true), 'pres-value', i));
      if (c.showLabels) out.push(reuse(txt(`Rótulo ${i + 1}`, c.labels[i] ?? '', r2(cx), r2(base + c.font + 4), c.font, c.textColor), 'pres-label', i));
    });
    return out;
  }
  // linha: a linha e os pontos ficam dentro de um grupo recortado; o recorte (último filho) cresce da esquerda para a direita
  const pts = vals.map((v, i) => [x0 + step * (i + 0.5), base - (Math.abs(v) / max) * plotH] as const);
  const clip = reuse(newObj('group', 'Linha (revelação)', {}, { matte: 'clip' }), 'pres-reveal', 0);
  out.push(clip);
  const lineKids: Obj[] = [];
  const line = reuse(newObj('path', 'Linha', { ...shapeP('#000000', color(0), c.line) }, { ...noFill(), path: { n: pts.map(([x, y]) => n(r2(x), r2(y))), closed: false } }), 'pres-line', 0); line.parent = clip.id; lineKids.push(line);
  pts.forEach(([x, y], i) => { const dot = reuse(newObj('ellipse', `Ponto ${i + 1}`, { ...shapeP('#ffffff', color(0), Math.max(2, c.line * 0.6)), x: r2(x), y: r2(y), rx: c.line + 3, ry: c.line + 3 }), 'pres-dot', i); dot.parent = clip.id; lineKids.push(dot); });
  const pad = c.line * 2 + 12, mw = W + pad * 2, mask = reuse(newObj('rect', 'Recorte da linha', { ...shapeP('#ffffff'), x: r2(x0 - pad), y: r2(base - plotH / 2 - c.font / 2), w: r2(mw), h: r2(plotH + pad * 2 + c.font), px: r2(-mw / 2), py: 0 }), 'pres-mask', 0); mask.parent = clip.id;
  out.push(...lineKids, mask);
  vals.forEach((v, i) => {
    if (c.showValues) out.push(reuse(txt(`Valor ${i + 1}`, String(v), r2(pts[i][0]), r2(pts[i][1] - c.line - 12), c.font, c.textColor, true), 'pres-value', i));
    if (c.showLabels) out.push(reuse(txt(`Rótulo ${i + 1}`, c.labels[i] ?? '', r2(pts[i][0]), r2(base + c.font + 4), c.font, c.textColor), 'pres-label', i));
  });
  return out;
}

const kindName: Record<ChartKind, string> = { bar: 'Gráfico de barras', line: 'Gráfico de linha', pie: 'Gráfico de pizza' };
export function makeChart(kind: ChartKind, x: number, y: number, spec?: Partial<ChartSpec>): Obj[] {
  const c = { ...defaultChart(kind), ...spec, kind };
  const g = newObj('group', kindName[kind], { x, y }, { pres: { k: 'chart', v: 1, chart: c } satisfies PresData });
  return [g, ...chartKids(c, g.id, [])];
}
/** Refaz as peças a partir dos dados, guardando ids (e chaves) das peças que continuam a existir. */
export function rebuildChart(shot: Shot, gid: string, patch: Partial<ChartSpec>) {
  const g = shot.objects.find((o) => o.id === gid), pd = presOf(g); if (!g || !pd?.chart) return;
  const c: ChartSpec = { ...pd.chart, ...patch }; g.d.pres = { ...pd, chart: c };
  const old = descendants(shot, gid), kids = chartKids(c, gid, old), keep = new Set(kids.map((k) => k.id));
  for (const o of old) if (!keep.has(o.id)) delete shot.tracks[o.id];
  const oldIds = new Set(old.map((o) => o.id)); shot.objects = shot.objects.filter((o) => !oldIds.has(o.id));
  const at = shot.objects.indexOf(g) + 1; shot.objects.splice(at, 0, ...kids);
}

// ───────────── moldura com imagem (recorte, como um PowerClip) ─────────────
const esc = (s: string) => s.replace(/[<&>"]/g, (m) => ({ '<': '&lt;', '&': '&amp;', '>': '&gt;', '"': '&quot;' }[m]!));
export function placeholderSVG(w: number, h: number, label = 'Inserir imagem') {
  const s = Math.min(w, h);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs><pattern id="p" width="24" height="24" patternUnits="userSpaceOnUse"><rect width="24" height="24" fill="#e9ebef"/><rect width="12" height="12" fill="#e1e4ea"/><rect x="12" y="12" width="12" height="12" fill="#e1e4ea"/></pattern></defs><rect width="${w}" height="${h}" fill="url(#p)"/><g transform="translate(${w / 2} ${h / 2 - s * 0.06}) scale(${s / 300})" fill="none" stroke="#8a90a0" stroke-width="7" stroke-linejoin="round"><rect x="-60" y="-44" width="120" height="88" rx="8"/><circle cx="-24" cy="-14" r="11"/><path d="M-52 34 -12 -4 12 18 28 4 52 30"/></g><text x="${w / 2}" y="${h / 2 + s * 0.2}" font-family="sans-serif" font-size="${Math.round(s * 0.075)}" fill="#6b7180" text-anchor="middle">${esc(label)}</text></svg>`;
}
export function sampleSVG(w = 800, h = 520) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 800 520" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7cc4f2"/><stop offset="1" stop-color="#fde6b8"/></linearGradient></defs><rect width="800" height="520" fill="url(#s)"/><circle cx="600" cy="150" r="62" fill="#ffd25a"/><path d="M0 380 170 210 300 330 430 190 620 360 800 250V520H0Z" fill="#5b7fa6"/><path d="M0 430 210 320 380 420 560 330 800 440V520H0Z" fill="#3d6b4f"/><path d="M0 470Q200 430 400 470T800 465V520H0Z" fill="#2c4f3a"/></svg>`;
}
const svgURL = (s: string) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s);
/** Cria um ativo de imagem (SVG) e regista-o no projeto. */
export function svgAsset(p: Project, name: string, svg: string): string {
  const a = addAssetFromDataURL(name, 'image', 'image/svg+xml', svgURL(svg), 'Gerado pelo Vetorano (CC0)');
  p.assets[a.meta.id] = a.meta; return a.meta.id;
}
export function makeFrame(p: Project, x: number, y: number, shape: FrameShape = 'rect', opts: { w?: number; h?: number; sample?: boolean } = {}): Obj[] {
  const w = opts.w ?? (shape === 'circle' ? 360 : 480), h = opts.h ?? (shape === 'circle' ? 360 : 320);
  const f: FrameSpec = { shape, w, h, border: 8, borderColor: '#ffffff', radius: shape === 'round' ? 28 : 0 };
  const g = newObj('group', 'Moldura com imagem', { x, y, shadow: 0.25, shadowX: 0, shadowY: 8, shadowBlur: 18 }, { pres: { k: 'frame', v: 1, frame: f } satisfies PresData });
  const clip = newObj('group', 'Conteúdo recortado', {}, { matte: 'clip' }, g.id); clip.role = 'pres-clip';
  const natW = opts.sample ? 800 : w, natH = opts.sample ? 520 : h;
  const asset = svgAsset(p, opts.sample ? 'Imagem de exemplo.svg' : 'Espaço para imagem.svg', opts.sample ? sampleSVG() : placeholderSVG(w, h));
  const img = newObj('image', 'Imagem', { w, h }, { asset, natW, natH, placeholder: !opts.sample }, clip.id); img.role = 'pres-img';
  coverImage(img, f);
  const kids = [clip, img, ...frameShapes(f, g.id, clip.id)];
  return [g, ...kids];
}
function frameShapes(f: FrameSpec, gid: string, clipId: string): Obj[] {
  const mk = (name: string, role: string, parent: string, paint: Record<string, any>, extra: Record<string, any>) => {
    const o = f.shape === 'circle' ? newObj('ellipse', name, { rx: f.w / 2, ry: f.h / 2, ...extra }, paint, parent) : newObj('rect', name, { w: f.w, h: f.h, r: f.radius, ...extra }, paint, parent);
    o.role = role; return o;
  };
  const mask = mk('Forma do recorte', 'pres-mask', clipId, {}, { fill: '#ffffff' });
  const border = mk('Borda', 'pres-border', gid, noFill(), { fill: '#ffffff', stroke: f.borderColor, strokeWidth: f.border });
  border.visible = f.border > 0;
  return [mask, border];
}
/** Imagem a cobrir a moldura (sem deformar). O original não é cortado: o recorte é só de apresentação. */
export function coverImage(img: Obj, f: FrameSpec, mode: 'cover' | 'contain' = 'cover') {
  const nw = Number(img.d.natW) || img.p.w, nh = Number(img.d.natH) || img.p.h, k = mode === 'cover' ? Math.max(f.w / nw, f.h / nh) : Math.min(f.w / nw, f.h / nh);
  Object.assign(img.p, { w: r2(nw * k), h: r2(nh * k), x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 });
}
export function setFrameSpec(shot: Shot, gid: string, patch: Partial<FrameSpec>) {
  const g = shot.objects.find((o) => o.id === gid), pd = presOf(g); if (!g || !pd?.frame) return;
  const f = { ...pd.frame, ...patch }; g.d.pres = { ...pd, frame: f };
  const clip = childByRole(shot, g, 'pres-clip'); if (!clip) return;
  for (const role of ['pres-mask', 'pres-border']) {
    const old = childByRole(shot, g, role); if (!old) continue;
    const fresh = frameShapes(f, gid, clip.id).find((o) => o.role === role)!;
    fresh.id = old.id; fresh.name = old.name; fresh.parent = old.parent; fresh.locked = old.locked;
    for (const k of ['x', 'y', 'rotation', 'scaleX', 'scaleY', 'opacity']) fresh.p[k] = old.p[k];
    if (role === 'pres-border') fresh.visible = f.border > 0;
    shot.objects[shot.objects.indexOf(old)] = fresh;
  }
}
export function replaceFrameImage(p: Project, shot: Shot, gid: string, asset: { id: string; w: number; h: number }) {
  const g = shot.objects.find((o) => o.id === gid), pd = presOf(g); if (!g || !pd?.frame) return;
  const img = childByRole(shot, g, 'pres-img'); if (!img) return;
  img.d = { ...img.d, asset: asset.id, natW: asset.w, natH: asset.h, placeholder: false }; void p;
  coverImage(img, pd.frame);
}

// ───────────── elementos simples ─────────────
export function makeCallout(x: number, y: number, text = 'Ponto importante'): Obj[] {
  const g = newObj('group', 'Caixa de destaque', { x, y }, { pres: { k: 'callout', v: 1 } satisfies PresData });
  const box = newObj('rect', 'Caixa', { ...shapeP('#fff6d6', '#e0a800', 3), w: 360, h: 110, r: 16 }, {}, g.id); box.role = 'pres-box';
  const tail = newObj('path', 'Ponta', { ...shapeP('#fff6d6', '#e0a800', 3) }, { path: { n: [n(-120, 52), n(-90, 100), n(-70, 52)], closed: false } }, g.id); tail.role = 'pres-tail';
  const label = txt('Texto', text, 0, 12, 34, '#3a2f00', true); label.parent = g.id; label.role = 'pres-text';
  return [g, box, tail, label];
}
export function makeArrow(x: number, y: number, color = '#e8455a'): Obj[] {
  const a = newObj('path', 'Seta', { x, y, ...shapeP(color, '#1a1a1a', 0) }, { pres: { k: 'arrow', v: 1 } satisfies PresData, path: { n: [n(-120, -18), n(40, -18), n(40, -48), n(120, 0), n(40, 48), n(40, 18), n(-120, 18)], closed: true } });
  return [a];
}
export function makeKpi(x: number, y: number, value = '87%', label = 'Satisfação'): Obj[] {
  const g = newObj('group', 'Cartão de número', { x, y, shadow: 0.2, shadowX: 0, shadowY: 6, shadowBlur: 14 }, { pres: { k: 'kpi', v: 1 } satisfies PresData });
  const card = newObj('rect', 'Cartão', { ...shapeP('#ffffff', '#d5d9e2', 2), w: 280, h: 180, r: 18 }, {}, g.id); card.role = 'pres-card';
  const bar = newObj('rect', 'Faixa', { ...shapeP('#2f6fed'), y: -84, w: 280, h: 12, r: 0 }, {}, g.id); bar.role = 'pres-band';
  const num = txt('Número', value, 0, 20, 72, '#1d2a44', true); num.parent = g.id; num.role = 'pres-num';
  const lab = txt('Legenda', label, 0, 64, 26, '#5b6475'); lab.parent = g.id; lab.role = 'pres-text';
  return [g, card, bar, num, lab];
}

// ───────────── animações de exemplo (chaves normais, editáveis na timeline) ─────────────
const key = (shot: Shot, id: string, prop: string, f: number, v: any, i: 'linear' | 'easeOut' | 'easeInOut' | 'easeIn' = 'easeOut') => { const row = (shot.tracks[id] ??= {}); const tr = (row[prop] ??= { k: [] }); setKey(tr, Math.max(0, Math.round(f)), v, i); };
const ANIM_PROPS = ['scaleX', 'scaleY', 'opacity', 'x', 'rotation'];
export function clearExample(shot: Shot, rootId: string) {
  for (const o of [shot.objects.find((q) => q.id === rootId)!, ...descendants(shot, rootId)]) { if (!o) continue; const row = shot.tracks[o.id]; if (!row) continue; for (const p of ANIM_PROPS) delete row[p]; if (!Object.keys(row).length) delete shot.tracks[o.id]; }
}
/** Junta uma animação de entrada simples ao objeto, a começar em `f0`. Devolve o último quadro usado. */
export function addExample(shot: Shot, rootId: string, f0 = 0, fps = 24, stageW = 1280): number {
  const root = shot.objects.find((o) => o.id === rootId), pd = presOf(root); if (!root || !pd) return f0;
  clearExample(shot, rootId);
  const kids = descendants(shot, rootId), by = (role: string) => kids.filter((o) => o.role === role).sort((a, b) => (a.d.pi ?? 0) - (b.d.pi ?? 0));
  const s = Math.round(fps * 0.35), d = Math.round(fps * 0.6); let end = f0;
  if (pd.k === 'chart' && pd.chart?.kind === 'bar') {
    by('pres-bar').forEach((b, i) => { const a = f0 + i * s; key(shot, b.id, 'scaleY', a, 0.001, 'easeOut'); key(shot, b.id, 'scaleY', a + d, 1); end = a + d; });
    by('pres-value').forEach((t, i) => { const a = f0 + i * s + d - 4; key(shot, t.id, 'opacity', a, 0, 'easeOut'); key(shot, t.id, 'opacity', a + 6, 1); });
  } else if (pd.k === 'chart' && pd.chart?.kind === 'line') {
    const m = by('pres-mask')[0], L = Math.round(fps * 1.6); if (m) { key(shot, m.id, 'scaleX', f0, 0.001, 'easeInOut'); key(shot, m.id, 'scaleX', f0 + L, 1); end = f0 + L; }
    const vals = by('pres-value'); vals.forEach((t, i) => { const a = f0 + Math.round(((i + 0.5) / vals.length) * L); key(shot, t.id, 'opacity', a, 0, 'easeOut'); key(shot, t.id, 'opacity', a + 5, 1); });
  } else if (pd.k === 'chart' && pd.chart?.kind === 'pie') {
    by('pres-slice').forEach((sl, i) => { const a = f0 + i * s; for (const p of ['scaleX', 'scaleY']) { key(shot, sl.id, p, a, 0.001, 'easeOut'); key(shot, sl.id, p, a + d, 1); } key(shot, sl.id, 'opacity', a, 0, 'easeOut'); key(shot, sl.id, 'opacity', a + Math.round(d / 2), 1); end = a + d; });
    by('pres-value').forEach((t, i) => { const a = f0 + i * s + d - 3; key(shot, t.id, 'opacity', a, 0); key(shot, t.id, 'opacity', a + 6, 1); });
    for (const role of ['pres-key', 'pres-label']) by(role).forEach((t, i) => { const a = f0 + i * s; key(shot, t.id, 'opacity', a, 0, 'easeOut'); key(shot, t.id, 'opacity', a + Math.round(d / 2), 1); });
  } else if (pd.k === 'frame') {
    const x1 = root.p.x, w = pd.frame?.w ?? 400, from = -w * 0.7 - 40, L = Math.round(fps * 0.8);
    key(shot, root.id, 'x', f0, from, 'easeOut'); key(shot, root.id, 'x', f0 + L, x1); void stageW;
    const img = by('pres-img')[0]; if (img) { key(shot, img.id, 'opacity', f0 + L - 4, 0, 'easeInOut'); key(shot, img.id, 'opacity', f0 + L + Math.round(fps * 0.7), 1); }
    end = f0 + L + Math.round(fps * 0.7);
  } else {
    for (const p of ['scaleX', 'scaleY']) { key(shot, root.id, p, f0, 0.6, 'easeOut'); key(shot, root.id, p, f0 + d, root.p[p] ?? 1); }
    key(shot, root.id, 'opacity', f0, 0, 'easeOut'); key(shot, root.id, 'opacity', f0 + Math.round(d * 0.6), root.p.opacity ?? 1); end = f0 + d;
  }
  return end;
}
export const hasExample = (shot: Shot, rootId: string) => [rootId, ...descendants(shot, rootId).map((o) => o.id)].some((id) => ANIM_PROPS.some((p) => shot.tracks[id]?.[p]?.k.length));

/** Insere objetos no plano (no topo da pilha) e devolve o id da raiz. */
export function insertObjs(shot: Shot, objs: Obj[]): string { shot.objects.push(...objs); return objs[0].id; }

/** Plano de demonstração com os quatro exemplos animados. */
export function examplesShot(p: Project, shot: Shot) {
  const W = p.width, H = p.height, k = Math.min(W / 1280, H / 720), fps = p.fps;
  shot.name = 'Exemplos de apresentação'; shot.bg = '#f7f5ef'; shot.dur = Math.max(shot.dur, fps * 6);
  const title = txt('Título', 'Resultados do trimestre', W / 2, 70 * k, 44 * k, '#24242c', true); insertObjs(shot, [title]);
  const bars = makeChart('bar', W * 0.27, H * 0.38, { w: 420 * k, h: 240 * k, font: 18 * k }); insertObjs(shot, bars);
  const line = makeChart('line', W * 0.73, H * 0.38, { w: 420 * k, h: 240 * k, font: 18 * k, line: 5 * k }); insertObjs(shot, line);
  const pie = makeChart('pie', W * 0.2, H * 0.77, { w: 200 * k, h: 200 * k, font: 16 * k, hole: 0.45 }); insertObjs(shot, pie);
  const frame = makeFrame(p, W * 0.7, H * 0.77, 'round', { w: 380 * k, h: 230 * k, sample: true }); insertObjs(shot, frame);
  addExample(shot, bars[0].id, 6, fps); addExample(shot, line[0].id, Math.round(fps * 1.4), fps); addExample(shot, pie[0].id, Math.round(fps * 2.6), fps); addExample(shot, frame[0].id, Math.round(fps * 3.4), fps, W);
  return shot;
}
export const freshId = () => uid();
