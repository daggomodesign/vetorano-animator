// Avaliação de uma cena (plano) num dado quadro: animação → propriedades → matrizes → IK.
import type { Cam, Evald, IKC, Obj, ObjType, PathData, Project, R, Scene, Shot, Track } from '../core/types';
import { evalTrack, evalExpr } from './anim';
import { I, ap, apv, flatten, inv, localMat, mul, pathD, pointAtFrac, shapeToPath } from './geom';
import { clamp, deg, uid } from '../core/util';
import { bendShape, type Bend } from './bend';
import { textHasInk } from './letters';
import { flexJoins } from './flex';
import { seamJoins } from './seam';
import { flowPath } from './flow';
import { moves, shiftOf, shifted } from './live';
import { camAt } from './cine';

export function defaultP(type: ObjType): Record<string, any> {
  const base: Record<string, any> = { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1, skewX: 0, px: 0, py: 0, opacity: 1 };
  const fx = { blur: 0, shadow: 0, shadowX: 6, shadowY: 6, shadowBlur: 6, glow: 0, distort: 0 };
  const paint = { fill: '#4f8cff', fill2: '#1b3a8a', stroke: '#1a1a1a', strokeWidth: 0 };
  switch (type) {
    case 'rect': return { ...base, ...fx, ...paint, w: 120, h: 80, r: 0 };
    case 'ellipse': return { ...base, ...fx, ...paint, rx: 60, ry: 40 };
    case 'polygon': return { ...base, ...fx, ...paint, radius: 60, sides: 5 };
    case 'star': return { ...base, ...fx, ...paint, radius: 60, inner: 0.45, points: 5 };
    case 'path': return { ...base, ...fx, ...paint, strokeWidth: 3 };
    case 'text': return { ...base, ...fx, ...paint, fill: '#222222', fontSize: 48, tracking: 0, reveal: 1 };
    case 'image': return { ...base, ...fx, w: 200, h: 150 };
    case 'face': return { ...base, ...fx, eyeOpen: 1, lookX: 0, lookY: 0, brow: 0, viseme: 0, smile: 0.3, fs: 1 };
    case 'group': return { ...base, ...fx };
    default: return { ...base };
  }
}
export function defaultD(type: ObjType): Record<string, any> {
  const d: Record<string, any> = {};
  if (['rect', 'ellipse', 'polygon', 'star', 'path', 'text'].includes(type)) {
    d.paint = { k: 'solid' };
    d.stroke = { cap: 'round', join: 'round', dash: '', o: 1, w2: 0, c2: '#000000', vs: 1, ve: 1 };
    d.fx = { shadowColor: '#000000', glowColor: '#ffd24a' };
  }
  if (type === 'text') d.text = { text: 'Texto', font: 'sans', bold: false, anchor: 'middle', onPath: '' };
  if (type === 'path') d.path = { n: [], closed: false };
  if (type === 'bone') d.len = 60;
  if (type === 'face') d.ink = '#2b1b17';
  return d;
}
export function newObj(type: ObjType, name?: string, p?: Record<string, any>, d?: Record<string, any>, parent: string | null = null): Obj {
  return {
    id: uid(), name: name ?? type, type, parent, visible: true, locked: false, blend: 'normal',
    p: { ...defaultP(type), ...p }, d: { ...defaultD(type), ...d },
  };
}
export function newShot(name = 'Plano 1', dur = 120, W = 1280, H = 720): Shot {
  return {
    id: uid('s'), name, dur, bg: '#ffffff', objects: [], tracks: {}, ik: [], markers: [],
    trIn: { type: 'cut', dur: 12 }, cam: { x: W / 2, y: H / 2, zoom: 1, rotation: 0 }, guides: [],
  };
}

export function evalProps(base: any, tracks: Record<string, Track> | undefined, f: number, fps: number) {
  if (!tracks) return base;
  let out: any = null;
  for (const k in tracks) {
    const tr = tracks[k];
    let v = evalTrack(tr, f);
    if (v === undefined && !tr.expr) continue;
    if (!out) out = { ...base };
    if (v === undefined) v = base[k];
    if (tr.expr && typeof v === 'number') {
      v = evalExpr(tr.expr, { v, t: f / fps, f, fps });
      if (Number.isFinite(tr.exprOffset)) v += tr.exprOffset!;
    }
    out[k] = v;
  }
  return out || base;
}

// ---------- dobras ----------
export const BENDABLE = new Set<ObjType>(['path', 'rect', 'ellipse', 'polygon', 'star']);
/** Contornos da forma sem dobra: o principal e os furos ou ilhas. */
export const restPaths = (r: { o: Obj; p: any }): PathData[] => [r.o.type === 'path' ? r.p.shape ?? r.o.d.path : shapeToPath(r.o.type, r.p), ...(r.o.d.sub ?? [])];
export const hasInside = (r: { o: Obj; p: any }) => r.o.type !== 'path' || !!r.o.d.path.closed || (r.o.d.paint?.k !== 'none' && r.p.fill !== 'none');
/** Linha dividida: a peça de baixo fica sempre na ponta da de cima, mesmo que esta mude de forma ou de tamanho. */
function pinLines(byId: Map<string, R>) {
  for (const r of byId.values()) {
    const j = r.o.d.joint, up = j?.mode === 'line' && r.o.type === 'path' && r.o.parent ? byId.get(r.o.parent) : undefined;
    if (up?.o.type !== 'path') continue;
    const a = (up.p.shape ?? up.o.d.path).n, b = (r.p.shape ?? r.o.d.path).n; if (!a.length || !b.length) continue;
    const A = a[j.end === 0 ? 0 : a.length - 1], B = b[j.end === 0 ? b.length - 1 : 0];
    r.p = { ...r.p, x: A.x, y: A.y, px: B.x, py: B.y };
  }
}
/** Forma articulada: cada parte (osso com `d.joint`) curva o contorno da forma a que pertence. */
function bendSkins(byId: Map<string, R>) {
  for (const r of byId.values()) {
    if (r.off || !r.kids.length || !BENDABLE.has(r.o.type)) continue;
    const js: Bend[] = [], add = (k: R, up: number) => {
      const d = k.o.d.joint; if (k.o.type !== 'bone' || d?.mode !== 'skin') return;
      const i = js.push({ id: k.o.id, x: k.p.px || 0, y: k.p.py || 0, a: d.a ?? 90, soft: d.soft ?? 0.4, m: localMat(k.p), rot: k.p.rotation || 0, up }) - 1;
      for (const q of k.kids) add(q, i);
    };
    for (const k of r.kids) add(k, -1);
    if (!js.length) continue;
    r.skin = js;
    r.def = js.every((j) => j.m.every((v, i) => Math.abs(v - I[i]) < 1e-6)) ? undefined
      : bendShape(restPaths(r), js, { filled: hasInside(r), width: r.p.strokeWidth || 0, trim: r.p.strokeWidth > 0 || !!r.o.d.evenodd })?.paths;
  }
}

// ---------- interruptores ----------
// Um grupo com `d.sw` mostra só os filhos cujo `d.si` contém o valor (inteiro) da propriedade com esse nome: ângulos,
// formas de boca e de mão do Creator Lab. O que está desligado não é animado nem dobrado, por isso não pesa na reprodução.
const offP = new WeakMap<object, any>();
const hidden = (p: any) => { let h = offP.get(p); if (!h) { h = { ...p, opacity: 0 }; offP.set(p, h); } return h; };
/** Camadas desligadas por interruptores num quadro (os ângulos que não estão à vista). */
export function offAt(shot: Shot, f: number, fps: number): Set<string> { const out = new Set<string>(); if (shot.objects.some((o) => o.d.sw)) for (const r of previewShot(shot, f, fps).byId.values()) if (r.off) out.add(r.o.id); return out; }
/** Filho desligado neste quadro? */
export const switchedOff = (o: Obj, value: number) => Array.isArray(o.d.si) && !o.d.si.includes(Math.round(value));
/** Estrutura do plano (quem está dentro de quem). Só se guarda para planos imutáveis: um rascunho a meio de uma edição muda por dentro. */
interface Knot { o: Obj; i: number; kids: Knot[] }
interface Tree { roots: Knot[]; at: Map<string, Knot>; off: Map<Knot, R> }
const trees = new WeakMap<Obj[], Tree>(), published = new WeakSet<object>();
/** O estado publicado pelo editor é imutável: cada edição cria outro. Só para esses planos se guardam índices. */
export function publishProject(p: Project | null) { if (p && !published.has(p)) { published.add(p); for (const c of p.scenes) for (const sh of c.shots) { published.add(sh); published.add(sh.objects); } } }
export const isPublished = (x: object) => published.has(x) || Object.isFrozen(x);
function structure(objects: Obj[], stable = isPublished(objects)): Tree {
  const hit = trees.get(objects); if (hit) return hit; const at = new Map<string, Knot>(), roots: Knot[] = [], list = objects.map((o, i): Knot => ({ o, i, kids: [] })); for (const k of list) at.set(k.o.id, k);
  for (const k of list) { const up = k.o.parent ? at.get(k.o.parent) : undefined; (up ? up.kids : roots).push(k); }
  const f: Tree = { roots, at, off: new Map() }; if (stable) trees.set(objects, f); return f;
}
/** O que está desligado é sempre igual: usa-se o mesmo nó em todos os quadros, sem o avaliar, e o palco reconhece-o e passa à frente. */
function offTree(S: Tree, k: Knot): R { let r = S.off.get(k); if (!r) { r = { o: k.o, p: hidden(k.o.p), m: I, lm: localMat(k.o.p), kids: k.kids.map((q) => offTree(S, q)), off: true } as R; S.off.set(k, r); } return r; }
function evalTree(shot: Shot, S: Tree, f: number, fps: number, out: R[]): R[] {
  const mark = (k: Knot, r: R) => { out[k.i] = r; for (let i = 0; i < k.kids.length; i++) mark(k.kids[i], r.kids[i]); };
  const visit = (k: Knot): R => {
    const o = k.o, r: R = { o, p: evalProps(o.p, shot.tracks[o.id], f, fps), m: I, lm: I, kids: [] }, sw = o.d.sw, v = sw ? Math.round(Number(r.p[sw]) || 0) : 0; out[k.i] = r;
    for (const q of k.kids) { if (sw && switchedOff(q.o, v)) { const h = offTree(S, q); r.kids.push(h); mark(q, h); continue; } const c = visit(q); if (sw && q.o.d.flipOn?.includes(v)) c.p = { ...c.p, scaleX: -(c.p.scaleX ?? 1) }; r.kids.push(c); } return r;
  };
  return S.roots.map(visit);
}

/** Ajustes por quadro (`aX`, `aY`, `aR`, `aSx`, `aSy`): somam-se à animação, que continua por baixo. E o tecido que segue as pernas. */
function settle(r: R) {
  const p = r.p; if (p.aX !== undefined || p.aY !== undefined || p.aR !== undefined || p.aSx !== undefined || p.aSy !== undefined) r.p = { ...p, x: p.x + (p.aX || 0), y: p.y + (p.aY || 0), rotation: p.rotation + (p.aR || 0), scaleX: p.scaleX * (p.aSx ?? 1), scaleY: p.scaleY * (p.aSy ?? 1) };
  if ((p.pvx || p.pvy) && r.p !== p) { // ponto de rotação escolhido: o ajuste roda e estica à volta dele; a animação continua a rodar na junta
    const q = r.p, X = (p.pvx || 0) - (p.px || 0), Y = (p.pvy || 0) - (p.py || 0), at = (t: number, a: number, b: number) => { const c = Math.cos((t * Math.PI) / 180), s = Math.sin((t * Math.PI) / 180); return [X * a * c - Y * b * s, X * a * s + Y * b * c]; }, [x0, y0] = at(p.rotation, p.scaleX, p.scaleY), [x1, y1] = at(q.rotation, q.scaleX, q.scaleY); q.x += x0 - x1; q.y += y0 - y1;
  }
  const fl = r.o.d.flow; if (fl && r.o.type === 'path') { const d = r.p.shape ?? r.o.d.path, q = flowPath(d, fl, r.p); if (q !== d) r.p = { ...r.p, shape: q, ...(r.o.d.sub ? { sub: r.o.d.sub.map((k: PathData) => flowPath(k, fl, r.p, d)) } : {}) }; }
}
export function evalShot(shot: Shot, f: number, fps: number, /** o plano não vai mudar por dentro */ stable = false): Evald {
  const list: R[] = new Array(shot.objects.length), roots = evalTree(shot, structure(shot.objects, stable || isPublished(shot.objects)), f, fps, list), byId = new Map<string, R>();
  for (const r of list) if (r) byId.set(r.o.id, r); // sempre pela ordem das camadas
  for (const r of byId.values()) if (!r.off) settle(r);
  pinLines(byId); bendSkins(byId);
  // seguir trajetória
  for (const r of byId.values()) {
    const fo = r.o.d.follow && byId.get(r.o.d.follow);
    if (fo && fo.o.type === 'path') {
      const pd = fo.def?.[0] ?? fo.p.shape ?? fo.o.d.path;
      const poly = flatten(pd, 6);
      const pt = pointAtFrac(poly, r.p.pathPos ?? 0);
      const lm = localMat(fo.p);
      const [x, y] = ap(lm, pt.x, pt.y);
      r.p = { ...r.p, x: x + (r.o.d.followDX || 0), y: y + (r.o.d.followDY || 0) };
      if (r.o.d.orient) r.p.rotation = deg(Math.atan2(lm[1] * Math.cos(pt.a * Math.PI / 180) + lm[3] * Math.sin(pt.a * Math.PI / 180), lm[0] * Math.cos(pt.a * Math.PI / 180) + lm[2] * Math.sin(pt.a * Math.PI / 180))) + (r.o.d.orientOffset || 0);
    }
  }
  // giro 2.5D: grupos com d.turn controlam vistas, paralaxe e ordem de desenho dos descendentes
  for (const r of byId.values()) if (r.o.d.turn) applyTurn(r);
  // cenário: camadas em loop e elementos vivos. O deslocamento fica à parte de `p`, para arrastar uma peça nunca o gravar.
  for (const r of byId.values()) if (!r.off && moves(r.o)) { const s = shiftOf(r.o, shot, f, fps); if (s) { if (s.op !== 1) r.p = { ...r.p, opacity: (r.p.opacity ?? 1) * s.op }; r.q = shifted(r.p, s); } }
  const place = (r: R, pm: typeof I) => {
    if (r.off) return; r.lm = localMat(r.q ?? r.p); r.m = mul(pm, r.lm);
    for (const k of r.kids) place(k, r.m);
  };
  for (const r of roots) place(r, I);
  if (shot.ik?.length) {
    let any = false;
    for (const c of shot.ik) if (c.on && solveIK(c, byId)) any = true;
    if (any) { bendSkins(byId); for (const r of roots) place(r, I); }
  }
  // Uniões elásticas: depois das matrizes e do IK, porque dependem do ângulo final de cada peça.
  flexJoins(byId, restPaths, (t) => BENDABLE.has(t as ObjType));
  // RC8: uniões contínuas (um só contorno; só a junta estica).
  seamJoins(byId, restPaths, (t) => BENDABLE.has(t as ObjType));
  const cam0 = evalProps(shot.cam, shot.tracks.camera, f, fps) as Cam, cam = shot.cine ? camAt(shot, cam0, f, fps) : cam0;
  return { byId, roots, cam, cam0 };
}

const sc = (m: typeof I) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
export function solveIK(c: IKC, byId: Map<string, R>): boolean {
  const U = byId.get(c.upper), L = byId.get(c.lower), Tg = byId.get(c.target);
  if (!U || !L || !Tg) return false;
  const pm = U.o.parent ? byId.get(U.o.parent)?.m ?? I : I;
  const P = ap(pm, U.p.x, U.p.y);
  const Tp = [Tg.m[4], Tg.m[5]];
  const a = Math.hypot(L.p.x, L.p.y) * sc(U.m), b = (L.o.d.len ?? 50) * sc(L.m);
  if (a < 1e-6 || b < 1e-6) return false;
  const dx = Tp[0] - P[0], dy = Tp[1] - P[1];
  const dist = Math.hypot(dx, dy);
  const dd = clamp(dist, Math.abs(a - b) + 1e-3, a + b - 1e-3);
  const A = Math.acos(clamp((a * a + dd * dd - b * b) / (2 * a * dd), -1, 1));
  const alpha = Math.atan2(dy, dx) + c.bend * A;
  const E = [P[0] + a * Math.cos(alpha), P[1] + a * Math.sin(alpha)];
  const beta = Math.atan2(Tp[1] - E[1], Tp[0] - E[0]);
  const rotFor = (parentM: typeof I, ang: number) => {
    const v = apv(inv(parentM), Math.cos(ang), Math.sin(ang));
    return deg(Math.atan2(v[1], v[0])) - 90;
  };
  U.p = { ...U.p, rotation: rotFor(pm, alpha) };
  const um = mul(pm, localMat(U.p));
  L.p = { ...L.p, rotation: rotFor(um, beta) };
  return true;
}

// ---------- utilitários de projeto ----------
export interface FlatShot { scene: Scene; shot: Shot; start: number; end: number; idx: number }
export function flatShots(p: Project): FlatShot[] {
  const out: FlatShot[] = [];
  let t = 0;
  for (const scene of p.scenes) for (const shot of scene.shots) { out.push({ scene, shot, start: t, end: t + shot.dur, idx: out.length }); t += shot.dur; }
  return out;
}
export const totalFrames = (p: Project) => p.scenes.reduce((a, s) => a + s.shots.reduce((b, sh) => b + sh.dur, 0), 0);
export function locateFlat(fl: FlatShot[], g: number): { fs: FlatShot; f: number } | null {
  if (!fl.length) return null;
  g = clamp(Math.floor(g), 0, Math.max(0, fl[fl.length - 1].end - 1));
  const fs = fl.find((x) => g >= x.start && g < x.end) ?? fl[fl.length - 1];
  return { fs, f: g - fs.start };
}
export function locate(p: Project, g: number): { fs: FlatShot; f: number } | null {
  return locateFlat(flatShots(p), g);
}
/** Visibilidade temporal do objeto no quadro avaliado: respeita olho da camada, pais, opacidade e revelação do texto. */
export function isTemporallyVisible(ev: Evald, id: string): boolean {
  let r = ev.byId.get(id); if (!r) return false;
  let guard = 0;
  while (r && guard++ < 1000) {
    if (!r.o.visible || (r.p.opacity ?? 1) <= 0.001) return false;
    r = r.o.parent ? ev.byId.get(r.o.parent) : undefined;
  }
  const self = ev.byId.get(id)!;
  if (self.o.type === 'text') return textHasInk(self.p, self.o.d.text, String(self.o.d.text?.text ?? ''));
  return true;
}
export function descendants(shot: Shot, id: string): Obj[] {
  const out: Obj[] = [], k = structure(shot.objects).at.get(id), walk = (q: Knot) => { for (const c of q.kids) { out.push(c.o); walk(c); } };
  if (k) walk(k);
  return out;
}
export function isAncestor(shot: Shot, anc: string, id: string): boolean {
  let cur = shot.objects.find((o) => o.id === id);
  while (cur?.parent) { if (cur.parent === anc) return true; cur = shot.objects.find((o) => o.id === cur!.parent); }
  return false;
}
/** copia profunda de objetos com novos ids, preservando hierarquia, trilhas e IK */
export function cloneObjects(objs: Obj[], tracks: Record<string, any>, ik: IKC[] = []) {
  const map = new Map<string, string>();
  for (const o of objs) map.set(o.id, uid());
  const no = objs.map((o) => {
    const c: Obj = JSON.parse(JSON.stringify(o));
    c.id = map.get(o.id)!;
    c.parent = o.parent && map.has(o.parent) ? map.get(o.parent)! : null;
    for (const k of ['follow']) if (c.d[k] && map.has(c.d[k])) c.d[k] = map.get(c.d[k]);
    if (c.d.text?.onPath && map.has(c.d.text.onPath)) c.d.text.onPath = map.get(c.d.text.onPath);
    return c;
  });
  const nt: Record<string, any> = {};
  for (const o of objs) if (tracks[o.id]) nt[map.get(o.id)!] = JSON.parse(JSON.stringify(tracks[o.id]));
  const nik = ik.filter((c) => map.has(c.upper) && map.has(c.lower) && map.has(c.target))
    .map((c) => ({ ...c, id: uid('ik'), upper: map.get(c.upper)!, lower: map.get(c.lower)!, target: map.get(c.target)! }));
  return { objects: no, tracks: nt, ik: nik, map };
}
export { shapeToPath, pathD };

// Only for immutable UI snapshots, never for mutable drafts or export jobs.
// Cache por plano com vários quadros (LRU simples, limitado): voltar ao início e avançar de novo
// reutiliza os quadros já avaliados em vez de recalcular tudo e expulsar o quadro anterior.
let preview = new WeakMap<Shot, Map<string, Evald>>();
export function clearPreviewCache() { preview = new WeakMap(); }
export function previewShot(shot:Shot, frame:number, fps:number): Evald {
  let m = preview.get(shot);
  if (!m) { m = new Map(); preview.set(shot, m); }
  const k = frame + '|' + fps;
  const hit = m.get(k);
  if (hit) { m.delete(k); m.set(k, hit); return hit; }
  const value = evalShot(shot, frame, fps, true);
  m.set(k, value);
  if (m.size > Math.max(6, Math.min(96, 24000 / (shot.objects.length || 1)))) m.delete(m.keys().next().value!);
  return value;
}

// ───────────── Giro 2.5D (rig de vistas para personagens) ─────────────
// Não é 3D verdadeiro: cada parte é um desenho 2D colocado num cilindro imaginário.
// O grupo raiz tem d.turn e as propriedades animáveis p.turn (graus) e p.expr (expressão).
// Cada parte pode ter d.tw (TurnSpec). Partes sem d.tw não se movem e ficam na profundidade 0.
export interface TurnSpec {
  /** azimute da posição em graus (0 = virado para a câmara) */ az?: number;
  /** azimute para onde a superfície aponta (escorço e visibilidade); padrão = az */ fa?: number;
  /** raio do cilindro: deslocamento horizontal = r·sen(az−giro) */ r?: number;
  /** escala mínima do escorço: scaleX × (cx + (1−cx)·|cos|) */ cx?: number;
  /** alongamento de perfil: scaleX × (1 + sx·|sen|) */ sx?: number;
  /** espelhar conforme o lado: scaleX × clamp(flip·sen(az−giro), −1, 1) */ flip?: number;
  /** visível só de frente ou só de costas, com transição suave */ show?: 'front' | 'back';
  /** largura da transição em graus (padrão 14) */ fade?: number;
  /** desvio de profundidade */ z?: number;
  /** inclinação extra conforme o lado: rotation + rot·sen(az−giro) */ rot?: number;
  /** expressões (valores inteiros de p.expr) em que a parte aparece */ ex?: number[];
}
export const TURN_VIEWS: [number, string][] = [[0, 'Frente'], [45, '¾ olhando à esquerda'], [90, 'Perfil olhando à esquerda'], [135, '¾ de costas'], [180, 'Costas'], [225, '¾ de costas (outro lado)'], [270, 'Perfil olhando à direita'], [315, '¾ olhando à direita']];
const RAD = Math.PI / 180;
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export function turnSides(spec: TurnSpec, turn: number) {
  const az = spec.az ?? 0, fa = spec.fa ?? az, d = (az - turn) * RAD, e = (fa - turn) * RAD;
  return { s: Math.sin(d), c: Math.cos(d), sf: Math.sin(e), cf: Math.cos(e) };
}
function applyTurn(root: R) {
  const th = Number(root.p.turn) || 0, ex = Math.round(Number(root.p.expr) || 0);
  const depth = new Map<R, number>();
  const walk = (r: R) => {
    let moved = false;
    for (const k of r.kids) {
      const tw = k.o.d.tw as TurnSpec | undefined;
      if (tw && !k.o.d.turn) {
        const { s, c, sf, cf } = turnSides(tw, th), p = { ...k.p };
        if (tw.az !== undefined && tw.r) p.x = (Number(p.x) || 0) + tw.r * s;
        if (tw.rot) p.rotation = (Number(p.rotation) || 0) + tw.rot * s;
        let sx = 1;
        if (tw.cx !== undefined) sx *= tw.cx + (1 - tw.cx) * Math.abs(cf);
        if (tw.sx) sx *= 1 + tw.sx * Math.abs(sf);
        if (tw.flip) sx *= clamp(tw.flip * s, -1, 1);
        if (sx !== 1) p.scaleX = (p.scaleX ?? 1) * (Math.abs(sx) < 0.02 ? (sx < 0 ? -0.02 : 0.02) : sx);
        let op = 1; const fade = Math.sin((tw.fade ?? 14) * RAD);
        if (tw.show === 'front') op *= smooth(-fade, fade, cf); else if (tw.show === 'back') op *= smooth(-fade, fade, -cf);
        if (tw.ex && !tw.ex.includes(ex)) op = 0;
        if (op < 1) p.opacity = (p.opacity ?? 1) * op;
        (k as any).raw = k.p; k.p = p; depth.set(k, (tw.az !== undefined ? (tw.r || 0) * c : 0) + (tw.z || 0)); moved = true;
      }
      if (!k.o.d.turn) walk(k);
    }
    if (moved) r.kids.sort((a, b) => (depth.get(a) ?? 0) - (depth.get(b) ?? 0));
  };
  walk(root);
}
/** Raiz de giro que contém o objeto (ou o próprio objeto). */
export function turnRootOf(shot: Shot, id: string | undefined | null): string | null {
  let o = id ? shot.objects.find((x) => x.id === id) : undefined; let guard = 0;
  while (o && guard++ < 200) { if (o.d.turn) return o.id; o = o.parent ? shot.objects.find((x) => x.id === o!.parent) : undefined; }
  return null;
}
