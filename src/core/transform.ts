// Transformações coletivas/individuais, alinhamento e distribuição: motor puro e configuração GLOBAL partilhada.
// Implementa as decisões do questionário (13–18 e 32–50) sem tocar em objetos bloqueados.
import type { Evald, Mat, Shot } from './types';
import { apv, decompose, inv, mul } from '../engine/geom';
import { worldAABB, type Box } from '../engine/bounds';
import { objOf, setProp, topLevel } from './ops';

export interface XformCfg {
  scopeMode: 'collective' | 'individual';
  alignTo: 'screen' | 'selection' | 'key';
  keyId: string;
  alignUnit: 'elements' | 'subgroups' | 'groups';
  distAxis: 'auto' | 'h' | 'v';
  distMethod: 'gaps' | 'extCenters' | 'proportional';
  pivotSnap: boolean;
  angleSnap: number;
}

export const DEF_XFORM: XformCfg = {
  scopeMode: 'collective',      // 16 C: alternar coletivo e individual
  alignTo: 'screen',            // 17 C / 39 C: alinhar à tela / área de trabalho
  keyId: '',                    // 45 A: objeto-chave explícito (id por projeto; repõe-se ao abrir)
  alignUnit: 'elements',        // 47 D: escolher grupos, subgrupos ou elementos
  distAxis: 'auto',             // 42 A: deteção automática do eixo
  distMethod: 'gaps',           // 40 A / 18 A: espaços iguais considerando dimensões (alternativas 41 C e 43 C)
  pivotSnap: true,              // 14 C: pivô com encaixe
  angleSnap: 15,                // 34 C: rotação livre com encaixe angular (0 desliga o encaixe)
};

export function isLockedDeep(sh: Shot, id: string): boolean {
  let o = objOf(sh, id), guard = 0;
  while (o && guard++ < 500) { if (o.locked) return true; o = o.parent ? objOf(sh, o.parent) : undefined; }
  return false;
}

/** Conjunto de unidades para alinhar/distribuir (47 D + 46 A ignorar bloqueados). */
export function resolveUnits(sh: Shot, sel: string[], cfg: XformCfg): string[] {
  let out: string[] = [];
  if (cfg.alignUnit === 'groups') {
    const ids = new Set<string>();
    for (const id of sel) {
      let p = objOf(sh, id), nearG: string | null = null, guard = 0;
      while (p && guard++ < 500) { if (p.type === 'group') { nearG = p.id; break; } p = p.parent ? objOf(sh, p.parent) : undefined; }
      if (nearG) ids.add(nearG);
    }
    out = ids.size ? topLevel(sh, [...ids]) : topLevel(sh, sel);
  } else if (cfg.alignUnit === 'subgroups') {
    const ids = new Set<string>();
    for (const id of topLevel(sh, sel)) {
      const o = objOf(sh, id); if (!o) continue;
      if (o.type === 'group') { for (const c of sh.objects) if (c.parent === id) ids.add(c.id); }
      else ids.add(id);
    }
    out = [...ids];
  } else {
    // elementos: objetos individuais (grupos selecionados são expandidos nas suas peças finais)
    const leaves = (id: string, guard = 0): string[] => {
      const o = objOf(sh, id); if (!o || guard > 100) return [];
      if (o.type === 'group' || o.type === 'bone') return sh.objects.filter((c) => c.parent === id).flatMap((c) => leaves(c.id, guard + 1));
      return o.type === 'ctrl' ? [] : [id];
    };
    out = [...new Set(sel.flatMap((id) => leaves(id)))];
  }
  return out.filter((id) => !isLockedDeep(sh, id));
}

/** Caixas AABB das unidades (apenas das unidades respeitadas: respeita a área selecionada, 44 A). */
export function unitBoxes(ev: Evald, units: string[]): Record<string, Box> {
  const b: Record<string, Box> = {};
  for (const id of units) { const r = ev.byId.get(id), q = r && worldAABB(r); if (q) b[id] = q; }
  return b;
}

export function referenceBox(boxes: Record<string, Box>, cfg: XformCfg, stage: Box): Box {
  if (cfg.alignTo === 'screen') return stage;
  if (cfg.alignTo === 'key' && boxes[cfg.keyId]) return boxes[cfg.keyId];
  const all = Object.values(boxes);
  if (!all.length) return stage;
  return { x0: Math.min(...all.map((b) => b.x0)), y0: Math.min(...all.map((b) => b.y0)), x1: Math.max(...all.map((b) => b.x1)), y1: Math.max(...all.map((b) => b.y1)) };
}

/** Vetores (dx, dy) a aplicar a cada id para alinhar — geometria pura. */
export function alignDeltas(boxes: Record<string, Box>, cfg: XformCfg, stage: Box, how: 'left' | 'cx' | 'right' | 'top' | 'cy' | 'bottom'): Record<string, [number, number]> {
  const keys = Object.keys(boxes), out: Record<string, [number, number]> = {};
  if (!keys.length) return out;
  const ref = referenceBox(boxes, cfg, stage);
  for (const id of keys) {
    const b = boxes[id];
    let dx = 0, dy = 0;
    if (cfg.alignTo === 'key' && id === cfg.keyId) { out[id] = [0, 0]; continue; } // objeto-chave fica parado
    if (how === 'left') dx = ref.x0 - b.x0;
    else if (how === 'right') dx = ref.x1 - b.x1;
    else if (how === 'cx') dx = (ref.x0 + ref.x1) / 2 - (b.x0 + b.x1) / 2;
    if (how === 'top') dy = ref.y0 - b.y0;
    else if (how === 'bottom') dy = ref.y1 - b.y1;
    else if (how === 'cy') dy = (ref.y0 + ref.y1) / 2 - (b.y0 + b.y1) / 2;
    out[id] = [dx, dy];
  }
  return out;
}

export function detectAxis(boxes: Record<string, Box>): 'h' | 'v' {
  const all = Object.values(boxes);
  if (all.length < 2) return 'h';
  const cx = all.map((b) => (b.x0 + b.x1) / 2), cy = all.map((b) => (b.y0 + b.y1) / 2);
  return Math.max(...cx) - Math.min(...cx) >= Math.max(...cy) - Math.min(...cy) ? 'h' : 'v';
}

/** Vetores (dx, dy) para distribuir — geometria pura, considerando dimensões e método global (40 A, 41 C, 43 C, 44 A). */
export function distributeDeltas(boxes: Record<string, Box>, cfg: XformCfg, methodOverride?: string): Record<string, [number, number]> {
  const keys = Object.keys(boxes), out: Record<string, [number, number]> = {};
  if (keys.length < 3) return out;
  const axis = cfg.distAxis === 'auto' ? detectAxis(boxes) : cfg.distAxis, h = axis === 'h';
  const k0 = h ? 'x0' : 'y0', k1 = h ? 'x1' : 'y1';
  const center = (b: Box) => h ? (b.x0 + b.x1) / 2 : (b.y0 + b.y1) / 2;
  const size = (b: Box) => b[k1] - b[k0];
  const sorted = [...keys].sort((a, b) => center(boxes[a]) - center(boxes[b]));
  const method = methodOverride ?? cfg.distMethod;

  if (method === 'extCenters') {
    // 41 C: centros dos objetos extremos definem os limites; passos iguais de centro a centro.
    const c0 = center(boxes[sorted[0]]), c1 = center(boxes[sorted[sorted.length - 1]]), n = sorted.length;
    sorted.forEach((id, i) => { const target = c0 + (c1 - c0) * (i / (n - 1)), d = target - center(boxes[id]); out[id] = h ? [d, 0] : [0, d]; });
    return out;
  }
  if (method === 'proportional') {
    // 43 C: espaçamento proporcional aos tamanhos entre os centros dos extremos.
    const c0 = center(boxes[sorted[0]]), c1 = center(boxes[sorted[sorted.length - 1]]), span = c1 - c0;
    const w = sorted.slice(0, -1).map((id, i) => Math.max(0.001, (size(boxes[id]) + size(boxes[sorted[i + 1]])) / 2)), totW = w.reduce((a, b) => a + b, 0);
    let acc = 0;
    sorted.forEach((id, i) => {
      if (i > 0) acc += w[i - 1] / totW;
      const target = c0 + span * acc, d = target - center(boxes[id]); out[id] = h ? [d, 0] : [0, d];
    });
    return out;
  }
  // 40 A / 18 A / 44 A: espaços iguais entre extremidades (dimensões consideradas), limites da área selecionada.
  const lo = Math.min(...keys.map((k) => boxes[k][k0])), hi = Math.max(...keys.map((k) => boxes[k][k1]));
  const used = keys.reduce((s, k) => s + size(boxes[k]), 0), gap = (hi - lo - used) / (sorted.length - 1);
  let cur = lo;
  for (const id of sorted) { const b = boxes[id], d = cur - b[k0]; out[id] = h ? [d, 0] : [0, d]; cur += size(b) + gap; }
  return out;
}

function moveWorld(sh: Shot, ev: Evald, id: string, dx: number, dy: number, frame: number, auto: boolean, noAnim: boolean): boolean {
  const r = ev.byId.get(id); if (!r || isLockedDeep(sh, id)) return false;
  const pm = r.o.parent ? ev.byId.get(r.o.parent)?.m ?? ([1, 0, 0, 1, 0, 0] as Mat) : ([1, 0, 0, 1, 0, 0] as Mat);
  const d = apv(inv(pm), dx, dy);
  const okX = setProp(sh, id, 'x', r.p.x + d[0], frame, auto, 'easeInOut', noAnim), okY = setProp(sh, id, 'y', r.p.y + d[1], frame, auto, 'easeInOut', noAnim);
  return okX && okY;
}

export function applyAlign(sh: Shot, ev: Evald, sel: string[], cfg: XformCfg, how: 'left' | 'cx' | 'right' | 'top' | 'cy' | 'bottom', frame: number, auto: boolean, noAnim: boolean, stage: Box): { count: number; blocked: boolean } {
  const units = resolveUnits(sh, sel, cfg).filter((id) => !(cfg.alignTo === 'key' && id === cfg.keyId));
  const boxes = unitBoxes(ev, units);
  if (cfg.alignTo === 'key' && cfg.keyId && ev.byId.get(cfg.keyId)) boxes[cfg.keyId] = worldAABB(ev.byId.get(cfg.keyId)!) ?? { x0: 0, y0: 0, x1: 0, y1: 0 };
  const dels = alignDeltas(boxes, cfg, stage, how);
  let blocked = false, count = 0;
  for (const [id, [dx, dy]] of Object.entries(dels)) { if (dx || dy) { if (moveWorld(sh, ev, id, dx, dy, frame, auto, noAnim)) count++; else if (noAnim) blocked = true; } }
  return { count, blocked };
}

export function applyDistribute(sh: Shot, ev: Evald, sel: string[], cfg: XformCfg, axisDir: 'h' | 'v' | 'auto', frame: number, auto: boolean, noAnim: boolean): { count: number; blocked: boolean } {
  const units = resolveUnits(sh, sel, cfg), boxes = unitBoxes(ev, units);
  const useCfg = { ...cfg, distAxis: axisDir === 'auto' ? cfg.distAxis : axisDir };
  const dels = distributeDeltas(boxes, useCfg);
  let blocked = false, count = 0;
  for (const [id, [dx, dy]] of Object.entries(dels)) { if (dx || dy) { if (moveWorld(sh, ev, id, dx, dy, frame, auto, noAnim)) count++; else if (noAnim) blocked = true; } }
  return { count, blocked };
}

/** Aplica uma matriz de cena D aos objetos (coletivo ou individual em torno dos próprios centros — 16 C / 33 A / 38 B). */
export function applyTransformDeltas(sh: Shot, ev: Evald, ids: string[], makeD: (ownCenter: [number, number]) => Mat, frame: number, auto: boolean, noAnim: boolean): number {
  let changed = 0;
  for (const id of topLevel(sh, ids)) {
    const r = ev.byId.get(id); if (!r || isLockedDeep(sh, id) || r.o.type === 'ctrl') continue;
    const b = worldAABB(r), c: [number, number] = b ? [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2] : [r.m[4], r.m[5]];
    const D = makeD(c), pm = r.o.parent ? ev.byId.get(r.o.parent)?.m ?? ([1, 0, 0, 1, 0, 0] as Mat) : ([1, 0, 0, 1, 0, 0] as Mat);
    const Lp = mul(inv(pm), mul(D, r.m)), dc = decompose(Lp), pos = apOfLocal(Lp, r.p.px || 0, r.p.py || 0);
    const ok = setProp(sh, id, 'scaleX', dc.scaleX, frame, auto, 'easeInOut', noAnim);
    setProp(sh, id, 'scaleY', dc.scaleY, frame, auto, 'easeInOut', noAnim);
    setProp(sh, id, 'rotation', dc.rotation, frame, auto, 'easeInOut', noAnim);
    setProp(sh, id, 'x', pos[0], frame, auto, 'easeInOut', noAnim);
    setProp(sh, id, 'y', pos[1], frame, auto, 'easeInOut', noAnim);
    if (ok) changed++;
  }
  return changed;
}
const apOfLocal = (m: Mat, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/** Escala exata (kx, ky) individual (próprio centro — 38 B) ou coletiva (centro da caixa coletiva — 13 A / 33 A). */
export function scaleItems(sh: Shot, ev: Evald, ids: string[], kx: number, ky: number, mode: 'collective' | 'individual', frame: number, auto: boolean, noAnim: boolean): number {
  const clean = topLevel(sh, ids).filter((id) => !isLockedDeep(sh, id));
  const boxes = unitBoxes(ev, clean), all = Object.values(boxes);
  const cc: [number, number] = all.length ? [(Math.min(...all.map((b) => b.x0)) + Math.max(...all.map((b) => b.x1))) / 2, (Math.min(...all.map((b) => b.y0)) + Math.max(...all.map((b) => b.y1))) / 2] : [0, 0];
  return applyTransformDeltas(sh, ev, clean, (own) => {
    const c = mode === 'individual' ? own : cc;
    return [kx, 0, 0, ky, c[0] * (1 - kx), c[1] * (1 - ky)];
  }, frame, auto, noAnim);
}

export function rotateItems(sh: Shot, ev: Evald, ids: string[], degAngle: number, mode: 'collective' | 'individual', frame: number, auto: boolean, noAnim: boolean): number {
  const clean = topLevel(sh, ids).filter((id) => !isLockedDeep(sh, id)), boxes = unitBoxes(ev, clean), all = Object.values(boxes);
  const cc: [number, number] = all.length ? [(Math.min(...all.map((b) => b.x0)) + Math.max(...all.map((b) => b.x1))) / 2, (Math.min(...all.map((b) => b.y0)) + Math.max(...all.map((b) => b.y1))) / 2] : [0, 0];
  const rad = (degAngle * Math.PI) / 180, cs = Math.cos(rad), sn = Math.sin(rad);
  return applyTransformDeltas(sh, ev, clean, (own) => {
    const c = mode === 'individual' ? own : cc;
    return [cs, sn, -sn, cs, c[0] - (cs * c[0] - sn * c[1]), c[1] - (sn * c[0] + cs * c[1])];
  }, frame, auto, noAnim);
}
