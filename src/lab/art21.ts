// Creator Lab — geração 21 (1.0.0): os personagens aproximam-se do «Ponto de Fuga» sem deixarem de ser quem são.
// Mesmas peças, mesmas juntas, mesmas proporções; muda a tinta. O contorno preto, igual em toda a volta, dá lugar a duas linhas: um
// traço fino da cor da própria peça nos membros, e uma linha de tinta solta, fora de registro, nas massas grandes (cabeça, cabelo,
// tronco). Olhos creme em vez de branco puro, pupilas maiores, um pouco de cor nas faces, e a anca deixa de parecer roupa interior.
// Trabalha sobre as camadas prontas: não toca em nomes, ids, juntas nem trilhas, e os retoques de cada pessoa continuam a valer.
import type { Obj } from '../core/types';
import { lerpColor } from '../engine/color';
import { newObj } from '../engine/scene';
import { adjOf, measure, VIEWS, type Recipe, type View } from './model';

const CREAM = '#f8f1e1', INK = '#221c22', r2 = (v: number) => Math.round(v * 100) / 100;
/** Tintas do Ponto de Fuga: a roupa do elenco de partida aproxima-se delas. */
const INKS = ['#221c22', '#f8f1e1', '#f1e2c0', '#b9d6d2', '#4a98ad', '#2f8f88', '#1f6b74', '#d1432f', '#e3ae36', '#e7a69a', '#9b8fb8', '#54405a', '#7b4d3c', '#3d2b35', '#c9793f', '#6f8f56', '#27485c'];
const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
export function towardPonto(c: string, k = 0.55): string { if (!/^#[0-9a-f]{6}$/i.test(c)) return c; const a = rgb(c); let best = INKS[0], d = Infinity; for (const q of INKS) { const b = rgb(q), m = (a[0] + b[0]) / 2, D = (2 + m / 256) * (a[0] - b[0]) ** 2 + 4 * (a[1] - b[1]) ** 2 + (2 + (255 - m) / 256) * (a[2] - b[2]) ** 2; if (D < d) { d = D; best = q; } } return lerpColor(c, best, k); }

export function refine21(list: Obj[], r: Recipe, idOf: (k: string) => string): Obj[] {
  if (r.style !== 'upa') return list; const kids = new Map<string, Obj[]>(); for (const o of list) if (o.parent) { const l = kids.get(o.parent); if (l) l.push(o); else kids.set(o.parent, [o]); }
  const ink = r.colors.line.toLowerCase() === '#241a20' ? INK : r.colors.line, main = new Set<string>(); // a maior peça de roupa de cada tronco leva a linha solta; bolsos e golas ficam com o traço fino
  for (const o of list) if (o.role === 'torso.a') { const l = kids.get(o.id) ?? [o], q = l.find((x) => x.type === 'path' && x.p.fill !== 'none' && String(x.d.lp ?? '').startsWith('top')); if (q) main.add(q.id); }
  for (const o of list) {
    const lk = String(o.d.lk), k = lk.slice(lk.indexOf('/') + 1), slot = String(o.d.lp ?? '').split(':')[0], p = o.p; if (lk === 'shadow') { p.fill = '#4a3630'; p.opacity = 0.17; continue; } if (!slot || typeof p.strokeWidth !== 'number') continue;
    if (o.name === 'Branco do olho' || /\.white$/.test(k)) { p.fill = CREAM; p.stroke = ink; p.strokeWidth = r2(p.strokeWidth * 0.62); continue; }
    if (/pupil/i.test(k)) { p.fill = ink; if (o.type === 'ellipse') { p.rx = r2(p.rx * 1.22); p.ry = r2(p.ry * 1.2); } continue; } if (slot === 'eyes') { p.strokeWidth = r2(p.strokeWidth * 0.62); if (p.fill === 'none') p.stroke = ink; continue; }
    if (!(p.strokeWidth > 0)) continue; if (p.fill === 'none') { p.strokeWidth = r2(p.strokeWidth * 0.78); if (p.stroke === r.colors.line) p.stroke = ink; continue; }
    if (o.role === 'pelvis') { p.stroke = p.fill; p.strokeWidth = r2(p.strokeWidth * 0.5); continue; } // a anca funde-se com as coxas
    if (p.stroke !== r.colors.line) { p.strokeWidth = r2(p.strokeWidth * 0.75); continue; }
    const loose = k === 'skull' || /^hair[FB]/.test(k) || main.has(o.id) || o.role === 'skirt' || (slot === 'hat' && !/lin|band|fold/i.test(k)); if (loose) { p.stroke = ink; p.strokeWidth = r2(p.strokeWidth * 0.66); o.d.loose = k === 'skull' ? { x: 1.9, y: -1.2 } : /^hair/.test(k) ? { x: 1.7, y: -1.7 } : { x: 1.6, y: -1.2 }; }
    else { p.stroke = lerpColor(p.fill, ink, slot === 'hands' || slot === 'shoes' || slot === 'nose' || slot === 'head' ? 0.7 : 0.62); p.strokeWidth = r2(p.strokeWidth * 0.64); }
  }
  // faces: um pouco de cor, como na Lia e no Pingo. Barbas cheias e quem já escolheu bochechas ficam como estão.
  if (r.parts.extra === 'corado' || r.parts.extra === 'bochechas' || list.some((o) => /\/blush0$/.test(String(o.d.lk)))) return list; const tint = lerpColor(r.colors.skin, '#d9503c', 0.42), out: Obj[] = [];
  for (const o of list) {
    out.push(o); const m = /^([a-zA-Z]+)\/face$/.exec(String(o.d.lk)); if (!m || !(m[1] in VIEWS)) continue; const v = m[1] as View, M = measure(r, v), b = VIEWS[v].base, aM = adjOf(r, v, 'mouth'), y = M.chin - M.hh * (1 - 0.735) + (aM.y || 0) * 0.3, spots: [string, number, number][] = b === 'front' ? [['A', -0.56, 1], ['B', 0.56, 1]] : b === 'q' ? [['A', -0.2, 1], ['B', 0.67, 0.72]] : b === 'side' ? [['A', 0.22, 0.9]] : [];
    for (const [n, x, z] of spots) { const key = `${v}/rosy${n}`, q = newObj('ellipse', 'Cor da face', { x: r2(x * M.hw), y: r2(y), rx: r2(M.hw * 0.155 * z), ry: r2(M.hh * 0.062), rotation: x < 0 ? 8 : -8, fill: tint, strokeWidth: 0, opacity: r.parts.beard === 'cheia' || r.parts.beard === 'geometrico' ? 0 : 0.5 }, { lk: key, lp: 'head:' + r.parts.head }, o.id); q.id = idOf(key); out.push(q); }
  }
  return out;
}
