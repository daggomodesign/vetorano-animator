// Faísca 360° — palco de estúdio e acabamento da raposa para o template.
// O rig (turnFox) não muda: aqui só entram o cenário e camadas de volume por cima das partes existentes.
import type { Obj, Shot, TrackMap } from '../../core/types';
import { newObj } from '../../engine/scene';
import { alpha } from './kit';

type Built = { objects: Obj[]; tracks: TrackMap; rootId: string };
const SHADOW = '#8a2f1f';

export function turnStage(s: Shot) {
  const lin = (o: Obj, c1: string, c2: string, angle = 90, mid?: string) => { o.p.fill = c1; o.p.fill2 = c2; o.d.paint = { k: 'linear', angle, ...(mid ? { mid } : {}) }; return o; };
  const rad = (o: Obj, c1: string, c2: string) => { o.p.fill = c1; o.p.fill2 = c2; o.d.paint = { k: 'radial' }; return o; };
  const add = (o: Obj) => { s.objects.push(o); return o; };
  const N = (type: Obj['type'], name: string, p: Record<string, any>, d: Record<string, any> = {}) => newObj(type, name, { strokeWidth: 0, ...p }, d);
  lin(add(N('rect', 'Fundo do estúdio', { x: 640, y: 330, w: 1300, h: 680, fill: '#f3efff' })), '#f6f2ff', '#ddd3f6', 90);
  rad(add(N('ellipse', 'Luz de estúdio', { x: 640, y: 330, rx: 640, ry: 420, fill: '#ffffff' })), alpha('#ffffff', .95), alpha('#ffffff', 0));
  for (const [x, y, r, o] of [[170, 150, 62, .35], [1130, 120, 40, .3], [1090, 330, 80, .22], [230, 400, 46, .28], [980, 70, 26, .35]] as const)
    rad(add(N('ellipse', 'Bolha de luz', { x, y, rx: r, ry: r, fill: '#ffffff', opacity: o })), alpha('#ffffff', .9), alpha('#cfc4f5', .15));
  lin(add(N('rect', 'Chão', { w: 1500, h: 190, x: 640, y: 700, fill: '#cfc4f2' })), '#d8cef6', '#b5a6e4', 90);
  rad(add(N('ellipse', 'Brilho do chão', { x: 640, y: 628, rx: 520, ry: 70, fill: '#ffffff' })), alpha('#ffffff', .7), alpha('#ffffff', 0));
  const side = add(N('path', 'Borda da plataforma', { fill: '#9d8fd6' }, { path: { n: [{ x: 458, y: 650, ix: 0, iy: 0, ox: 0, oy: 0, t: 'c' }, { x: 458, y: 668, ix: 0, iy: 0, ox: 0, oy: 0, t: 'c' }, { x: 822, y: 668, ix: -182, iy: 34, ox: 0, oy: 0, t: 'c' }, { x: 822, y: 650, ix: 0, iy: 0, ox: 0, oy: 0, t: 'c' }], closed: true }, paint: { k: 'solid' } }));
  side.d.path.n[1].ox = 0; side.d.path.n[1].oy = 34; side.d.path.n[2].ix = 0; side.d.path.n[2].iy = 34;
  lin(side, '#a89ae0', '#7e6fc2', 0);
  lin(add(N('ellipse', 'Plataforma giratória', { x: 640, y: 650, rx: 182, ry: 32, fill: '#f4f0ff' })), '#fbf9ff', '#e3dbf8', 90);
  add(N('ellipse', 'Aro da plataforma', { x: 640, y: 650, rx: 168, ry: 28, fill: 'none', stroke: alpha('#b6a8e6', .7), strokeWidth: 2.5 }, { paint: { k: 'none' } }));
  rad(add(N('ellipse', 'Sombra', { x: 640, y: 646, rx: 118, ry: 17, fill: '#2b2340' })), alpha('#2b2340', .42), alpha('#2b2340', 0));
}

/** Camadas de volume sobre as partes do rig (sem alterar nomes, giro, expressões nem trilhas). */
export function refineTurnFox(b: Built): Built {
  const out: Obj[] = [];
  const shadeOver = (src: Obj, name: string, a: number, hl: number) => {
    const o = newObj('path', name, { fill: alpha(SHADOW, a), fill2: alpha('#ffffff', hl), strokeWidth: 0 }, { path: JSON.parse(JSON.stringify(src.d.path)), paint: { k: 'linear', angle: 0, mid: alpha('#ffffff', 0) } }, src.parent);
    if (src.d.tw) o.d.tw = src.d.tw; if (src.d.sub) o.d.sub = src.d.sub;
    return o;
  };
  for (const o of b.objects) {
    if (o.p.fill === '#ff9c2b') o.p.fill = '#ffaa42'; if (o.p.fill2 === '#f24818') o.p.fill2 = '#e9592a';
    out.push(o);
    if (o.name === 'Corpo') out.push(shadeOver(o, 'Volume do corpo', .34, .18));
    if (o.name === 'Cabeça (base)') out.push(shadeOver(o, 'Volume da cabeça', .26, .16));
    if (o.name === 'Cauda (pelo)') out.push(shadeOver(o, 'Volume da cauda', .3, .12));
    if (o.name === 'Corpo') {
      const chin = newObj('ellipse', 'Sombra sob o queixo', { x: 0, y: -146, rx: 52, ry: 12, fill: alpha(SHADOW, .32), fill2: alpha(SHADOW, 0), strokeWidth: 0 }, { paint: { k: 'radial' } }, o.parent);
      out.push(chin);
    }
  }
  return { ...b, objects: out };
}
