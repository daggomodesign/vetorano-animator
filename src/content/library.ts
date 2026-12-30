import { turnFoxItem } from './turnfox';
import { articulateItem } from './juntas';
import { foxLibrary } from './upa';
import { rapazLibrary } from './arte/stairs';
import { upaProps, upaParts } from './upa-props';
import {collection,streetKit} from './collection';
// Biblioteca global offline (assets originais, licença CC0) + miniaturas.
import type { LibItem, Obj, ObjType, Shot } from '../core/types';
import { newObj, newShot, evalShot } from '../engine/scene';
import { contentSVG } from '../engine/render';
import { CHAR_STYLES, buildCharacter, FACE_POSES, MOTIONS, motionToLib } from '../rig/characters';

const LIC = 'Original Vetorano — CC0 (domínio público)';
export class B {
  objs: Obj[] = [];
  a(type: ObjType, name: string, p: any = {}, d: any = {}, parent: Obj | null = null, role?: string) {
    const o = newObj(type, name, { strokeWidth: 0, ...p }, d, parent?.id ?? null);
    if (role) o.role = role; this.objs.push(o); return o;
  }
}
const item = (id: string, kind: string, name: string, ext: [number, number, number, number], f: (b: B) => void, tags: string[] = []): LibItem => {
  const b = new B(); f(b);
  return { id, kind, name, objects: b.objs, tracks: {}, ik: [], ext, license: LIC, tags };
};
const BODY_POSES: Record<string, Record<string, Record<string, number>>> = {
  'De pé': { armL: { rotation: 8 }, armR: { rotation: -4 }, foreL: { rotation: -14 }, foreR: { rotation: -14 }, thighL: { rotation: 0 }, thighR: { rotation: 0 }, shinL: { rotation: 0 }, shinR: { rotation: 0 }, torso: { rotation: 3 } },
  'Braços para cima': { armL: { rotation: -165 }, armR: { rotation: -160 }, foreL: { rotation: -10 }, foreR: { rotation: -10 }, torso: { rotation: -4 } },
  'Afastar-se (alerta)': { thighL: { rotation: -22 }, thighR: { rotation: 18 }, shinL: { rotation: 6 }, shinR: { rotation: 30 }, armL: { rotation: -40 }, foreL: { rotation: -70 }, armR: { rotation: -50 }, foreR: { rotation: -80 }, torso: { rotation: 10 } },
  'Agachado': { thighL: { rotation: -75 }, thighR: { rotation: -70 }, shinL: { rotation: 120 }, shinR: { rotation: 115 }, hips: { y: -85 }, torso: { rotation: 25 }, armL: { rotation: -30 }, foreL: { rotation: -60 } },
  'Pensativo': { armL: { rotation: -70 }, foreL: { rotation: -130 }, head: { rotation: 8 }, torso: { rotation: 2 } },
};
const poses = Object.entries(BODY_POSES).map(([n, d]): LibItem => ({ id: 'pose-' + n, kind: 'pose', name: 'Pose: ' + n, objects: [], tracks: {}, ik: [], ext: [0, 0, 1, 1], license: LIC, data: d }));
const faces = Object.entries(FACE_POSES).map(([n, d]): LibItem => ({ id: 'face-' + n, kind: 'expression', name: 'Expressão: ' + n, objects: [], tracks: {}, ik: [], ext: [-30, -40, 30, 40], license: LIC, data: d }));
const chars = CHAR_STYLES.map((s, i): LibItem => { const b = buildCharacter(s); return { id: 'char-' + i, kind: 'character', name: s.name.split(' (')[0], objects: b.objects, tracks: b.tracks, ik: b.ik, ext: [-90, -330, 90, 10], license: LIC, tags: ['personagem','rig',s.name] }; });
const tex = (id: string, name: string, p: any, paint: any): LibItem => item(id, 'texture', name, [-100, -100, 100, 100], (b) => b.a('rect', name, { w: 200, h: 200, ...p }, { paint }), ['textura', 'preenchimento']);
const textures = [
  tex('t-dots', 'Pontos', { fill: '#ff2e93', fill2: '#fff0f6' }, { k: 'pattern', pat: 'dots', scale: 20 }),
  tex('t-stripes', 'Riscas', { fill: '#00a0e9', fill2: '#ffffff' }, { k: 'pattern', pat: 'stripes', scale: 24 }),
  tex('t-grid', 'Grelha', { fill: '#34408a', fill2: '#e8ecff' }, { k: 'pattern', pat: 'grid', scale: 28 }),
  tex('t-check', 'Xadrez', { fill: '#222222', fill2: '#f2f2f2' }, { k: 'pattern', pat: 'checker', scale: 32 }),
  tex('t-sunset', 'Gradiente pôr do sol', { fill: '#ff7a59', fill2: '#3a2a6b' }, { k: 'linear', angle: 90 }),
  tex('t-radial', 'Gradiente radial néon', { fill: '#fff1b8', fill2: '#ff2e93' }, { k: 'radial' }),
];
const FX: Record<string, any> = {
  'Brilho néon': { p: { glow: 0.9 } }, 'Sombra suave': { p: { shadow: 0.5, shadowX: 6, shadowY: 10, shadowBlur: 14 } },
  'Desfoque de profundidade': { p: { blur: 4 } }, 'Distorção ondulada': { p: { distort: 14 } }, 'Sem efeitos': { p: { glow: 0, shadow: 0, blur: 0, distort: 0 } },
};
const fxs = Object.entries(FX).map(([n, d]): LibItem => ({ id: 'fx-' + n, kind: 'effect-preset', name: n, objects: [], tracks: {}, ik: [], ext: [0, 0, 1, 1], license: LIC, data: d }));

export const BUILTIN_LIBRARY: LibItem[] = [...chars, rapazLibrary(), articulateItem(foxLibrary(), 'fox-jump'), articulateItem(turnFoxItem(), 'turnaround'), ...collection.map((it) => (it.kind === 'character' ? articulateItem(it, 'cat') : it)), ...streetKit, ...upaProps, ...upaParts, ...faces, ...poses, ...MOTIONS.map(motionToLib), ...textures, ...fxs];
export const CATEGORIES: { id: string; pt: string; kinds: string[] }[] = [
  { id: 'all', pt: 'Tudo', kinds: [] }, { id: 'character', pt: 'Personagens', kinds: ['character'] }, { id: 'part', pt: 'Partes do corpo', kinds: ['part'] },
  { id: 'pose', pt: 'Poses', kinds: ['pose'] }, { id: 'expression', pt: 'Expressões', kinds: ['expression'] }, { id: 'motion', pt: 'Movimentos', kinds: ['motion'] },
  { id: 'object', pt: 'Objetos', kinds: ['object'] }, { id: 'scenery', pt: 'Cenários', kinds: ['scenery'] }, { id: 'texture', pt: 'Texturas', kinds: ['texture'] },
  { id: 'effect', pt: 'Efeitos', kinds: ['effect', 'effect-preset'] },
];

const thumbCache = new WeakMap<LibItem, Map<number,string>>();
export function thumbSVG(it: LibItem, size = 96): string {
  let sizes=thumbCache.get(it);if(!sizes){sizes=new Map();thumbCache.set(it,sizes);}
  const hit = sizes.get(size); if (hit) return hit;
  let body = '', vb = '0 0 100 100';
  const ink = '#6b7280';
  if (it.kind === 'motion') body = `<g fill="none" stroke="#0e9f8e" stroke-width="5" stroke-linecap="round"><circle cx="50" cy="22" r="10"/><path d="M50 32V62M50 40L32 54M50 40L68 52M50 62L34 86M50 62L70 82"/></g>`;
  else if (it.kind === 'pose') body = `<g fill="none" stroke="#7c4dff" stroke-width="5" stroke-linecap="round"><circle cx="50" cy="22" r="10"/><path d="M50 32V62M50 40L28 30M50 40L72 30M50 62L38 88M50 62L62 88"/></g>`;
  else if (it.kind === 'effect-preset') body = `<circle cx="50" cy="50" r="22" fill="#ffd24a" opacity=".35"/><circle cx="50" cy="50" r="12" fill="#ff9500"/>`;
  else if (it.kind === 'expression') {
    const s: Shot = newShot('t'); const f = newObj('face', 'f', { ...it.data }, {faceStyle:'gravura',ink:'#211b1e'}); s.objects.push(f);
    body = `<g transform="translate(50 50) scale(1.5)"><path d="M-33 20L-38-10-26-36 2-40 13-26 14-14 25 3 28 8 16 12 21 18 17 21.5 20 27 16 37 2 40-18 33Z" fill="#d0935f"/>${contentSVG(evalShot(s, 0, 24), { W: 1, H: 1, quality: 'light', ids: false })}</g>`;
  } else {
    const [x0, y0, x1, y1] = it.ext, w = x1 - x0, h = y1 - y0, m = Math.max(w, h) * 0.06;
    vb = `${x0 - m - (Math.max(w, h) - w) / 2} ${y0 - m - (Math.max(w, h) - h) / 2} ${Math.max(w, h) + 2 * m} ${Math.max(w, h) + 2 * m}`;
    const s = newShot('t'); s.objects = it.objects; s.tracks = it.tracks;
    body = contentSVG(evalShot(s, 0, 24), { W: 100, H: 100, quality: 'light', ids: false });
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="${vb}" width="${size}" height="${size}" color="${ink}">${body}</svg>`;
  sizes.set(size, svg);
  return svg;
}
