// Efeitos da cena (plano inteiro), abertura/íris da câmara (círculo, estrela…) e parallax de camadas.
// Tudo é SVG puro e determinístico por quadro: funciona no palco, na vista da câmara, na pré-visualização e nos ficheiros exportados.
import type { Cam, CamIris, Mat, SceneFxItem, Shot } from '../core/types';
import type { R } from '../core/types';
import { clamp } from '../core/util';
import { ap, f2, pathD, shapeToPath, transformPath } from './geom';

const RADF = Math.PI / 180;
const easeOut = (t: number) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const easeIn = (t: number) => Math.pow(clamp(t, 0, 1), 2);
const smooth = (t: number) => { const u = clamp(t, 0, 1); return u * u * (3 - 2 * u); };

export function ensureCamIris(shot: Shot): CamIris {
  if (!shot.camIris) shot.camIris = { enabled: false, shape: 'circle', points: 5, inner: 0.45, matte: '#000000', stroke: '#ffd166', strokeWidth: 6, ox: 0, oy: 0 };
  if (typeof shot.cam.iris !== 'number') shot.cam.iris = 1;
  if (typeof shot.cam.irisRot !== 'number') shot.cam.irisRot = 0;
  return shot.camIris;
}

export function irisEnabled(shot: Shot): boolean { return !!shot.camIris?.enabled; }

/** Caminho `d` da abertura da câmara em coordenadas do quadro de saída (W × H). `cam.iris` é a escala da abertura (1 = abre o quadro todo). */
export function irisPathD(shot: Shot, cam: Cam, W: number, H: number): string {
  const ci = shot.camIris; if (!ci) return '';
  const cx = W / 2 + (ci.ox || 0), cy = H / 2 + (ci.oy || 0);
  const size = Math.max(0, Number(cam.iris ?? 1)), rot = ((cam.irisRot || 0) * RADF);
  const cs = Math.cos(rot), sn = Math.sin(rot), halfDiag = Math.hypot(W, H) / 2;
  const place = (x: number, y: number) => `${f2(cx + x * cs - y * sn)} ${f2(cy + x * sn + y * cs)}`;
  if (ci.shape === 'path' && ci.path?.n.length) {
    const k = (halfDiag * 1.15 / 100) * size, a = rot, co = Math.cos(a), si = Math.sin(a);
    const m: Mat = [co * k, si * k, -si * k, co * k, cx, cy];
    return pathD(transformPath(ci.path, m));
  }
  if (ci.shape === 'star') {
    const pts = starRing(ci.points || 5, halfDiag * 1.16 * size, clamp(ci.inner ?? 0.45, 0.05, 0.98));
    return pts.map(([x, y], i) => `${i ? 'L' : 'M'}${place(x, y)}`).join('') + 'Z';
  }
  if (ci.shape === 'rect') {
    const hw = (W / 2) * size, hh = (H / 2) * size;
    return `M${place(-hw, -hh)}L${place(hw, -hh)}L${place(hw, hh)}L${place(-hw, hh)}Z`;
  }
  // circle ou ellipse (rotacionável): elipse com eixos rx/ry
  const rx = (ci.shape === 'circle' ? halfDiag : (W / 2) * Math.SQRT2) * size, ry = (ci.shape === 'circle' ? halfDiag : (H / 2) * Math.SQRT2) * size;
  if (rx < 0.05 || ry < 0.05) return `M${f2(cx)} ${f2(cy)}h0.01Z`;
  const degR = cam.irisRot || 0;
  return `M${f2(cx - rx * Math.cos(rot))} ${f2(cy - rx * Math.sin(rot))}A${f2(rx)} ${f2(ry)} ${f2(degR)} 1 0 ${place(rx, 0)}A${f2(rx)} ${f2(ry)} ${f2(degR)} 1 0 ${place(-rx, 0)}Z`;
}

function starRing(points: number, r1: number, ratio: number): [number, number][] {
  const n = Math.max(3, Math.round(points)), out: [number, number][] = [];
  for (let i = 0; i < n * 2; i++) { const a = -Math.PI / 2 + (i * Math.PI) / n, r = i % 2 ? r1 * ratio : r1; out.push([Math.cos(a) * r, Math.sin(a) * r]); }
  return out;
}

/** Caminho inicial em repouso (raio ~100) para editar nós da abertura personalizada. */
export function defaultIrisPath(ci: Pick<CamIris, 'shape' | 'points' | 'inner'>): ReturnType<typeof shapeToPath> {
  if (ci.shape === 'star') return shapeToPath('star', { points: ci.points || 5, radius: 100, inner: ci.inner ?? 0.45 });
  if (ci.shape === 'rect') return shapeToPath('rect', { w: 200, h: 200, r: 0 });
  return shapeToPath('ellipse', { rx: 100, ry: ci.shape === 'circle' ? 100 : 82 });
}

/** Deslocamento horizontal/vertical em unidades de cena para camadas de nível raiz com parallax. */
export function parallaxTranslate(r: R, cam?: Cam, refCam?: Cam): [number, number] {
  const pf = r.o.d.parallax;
  if (!cam || r.o.parent || typeof pf !== 'number' || Math.abs(pf - 1) < 1e-6) return [0, 0];
  const dx = (cam.x - (refCam?.x ?? cam.x)) * (1 - pf), dy = (cam.y - (refCam?.y ?? cam.y)) * (1 - pf);
  return Math.abs(dx) < 1e-4 && Math.abs(dy) < 1e-4 ? [0, 0] : [dx, dy];
}

/** Nó raiz da câmara com o movimento dos efeitos de cena (escala, deslize, tremer). */
export function sceneFxMoveTransform(shot: Shot, f: number, W: number, H: number): string {
  const list = shot.sceneFx ?? []; if (!list.length) return '';
  let dx = 0, dy = 0, s = 1;
  for (const it of list) {
    const d = Math.max(1, it.dur), t = (f - it.start) / d; if (t < 0 || t >= 1) continue;
    const k = it.intensity ?? 1;
    if (it.type === 'zoomIn') s *= 1 + 0.38 * k * (1 - easeOut(t));         // entra chegando perto e assenta
    else if (it.type === 'zoomOut') s *= 1 + 0.45 * k * easeIn(t);            // sai afastando ou aproximando forte
    else if (it.type === 'shake') { const amp = 18 * k * (1 - t); dx += Math.sin(f * 2.6) * amp; dy += Math.cos(f * 3.8) * amp; s *= 1 + (2.4 * amp) / W; } // um pouco mais perto, para o tremor nunca mostrar a borda do cenário
  }
  if (Math.abs(s - 1) < 1e-5 && Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return '';
  const cx = W / 2, cy = H / 2;
  return `${dx || dy ? `translate(${f2(dx)} ${f2(dy)}) ` : ''}${s !== 1 ? `translate(${cx} ${cy}) scale(${+s.toFixed(5)}) translate(${-cx} ${-cy})` : ''}`.trim();
}

/** Camadas de cor da cena inteira (fade in/out, flash, letterbox) — desenhadas por cima da composição. */
export function sceneFxOverlaySVG(shot: Shot, f: number, W: number, H: number, pre = ''): string {
  const list = shot.sceneFx ?? []; if (!list.length) return '';
  let out = '', defs = '';
  for (const it of list) {
    const k = clamp(it.intensity ?? 1, 0, 1), d = Math.max(1, it.dur), raw = (f - it.start) / d;
    if (raw < 0) continue;
    const t = clamp(raw, 0, 1);
    if (it.type === 'fadeIn') { const op = (1 - easeOut(t)) * k; if (op > 0.002 && raw < 1) out += `<rect width="${W}" height="${H}" fill="${it.color || '#000000'}" opacity="${f2(op)}"/>`; }
    else if (it.type === 'fadeOut') { const op = easeIn(t) * k; if (op > 0.002) out += `<rect width="${W}" height="${H}" fill="${it.color || '#000000'}" opacity="${f2(op)}"/>`; }
    else if (it.type === 'flash') { const op = Math.pow(1 - t, 2) * k; if (op > 0.002) out += `<rect width="${W}" height="${H}" fill="${it.color || '#ffffff'}" opacity="${f2(op)}"/>`; }
    else if (it.type === 'letterbox') { const bh = H * 0.13 * k * smooth(t); if (bh > 0.4) out += `<rect width="${W}" height="${f2(bh)}" fill="#000000"/><rect y="${f2(H - bh)}" width="${W}" height="${f2(bh)}" fill="#000000"/>`; }
    else if (it.type === 'vignette') {
      const op = smooth(t) * k; if (op < 0.01) continue;
      if (!defs) defs = `<defs><radialGradient id="${pre}sfxVig" cx="50%" cy="50%" r="72%"><stop offset="45%" stop-color="#000000" stop-opacity="0"/><stop offset="100%" stop-color="#000000" stop-opacity="0.85"/></radialGradient></defs>`;
      out += `<rect width="${W}" height="${H}" fill="url(#${pre}sfxVig)" opacity="${f2(op)}"/>`;
    }
  }
  return defs ? defs + out : out;
}

/** Proposta automática de fade de entrada/saída quando o recurso automático está ligado. */
export function autoSceneFadeItems(fps: number, dur: number): SceneFxItem[] {
  const d = Math.max(6, Math.min(Math.round(fps), Math.floor(dur / 3)));
  const items: SceneFxItem[] = [{ id: 'fx-in-' + Date.now().toString(36), type: 'fadeIn', start: 0, dur: d, intensity: 1, color: '#000000' }];
  if (dur > d * 2) items.push({ id: 'fx-out-' + Date.now().toString(36) + 'o', type: 'fadeOut', start: dur - d, dur: d, intensity: 1, color: '#000000' });
  return items;
}

/** Chamado por exports auxiliares para obter a posição de parallax em `lm`. */
export const shiftLM = (lm: Mat, dx: number, dy: number): Mat => [lm[0], lm[1], lm[2], lm[3], lm[4] + dx, lm[5] + dy];
void ap;

/** Matriz que leva os nós da abertura personalizada (`camIris.path`) para coordenadas de saída (0..W, 0..H). */
export function irisNodeMatrix(shot: Shot, cam: Cam, W: number, H: number): Mat {
  const ci = shot.camIris, cx = W / 2 + (ci?.ox || 0), cy = H / 2 + (ci?.oy || 0);
  const size = Math.max(0, Number(cam.iris ?? 1)), k = (Math.hypot(W, H) / 2 * 1.15 / 100) * size, a = ((cam.irisRot || 0) * Math.PI) / 180;
  const co = Math.cos(a) * k, si = Math.sin(a) * k;
  return [co, si, -si, co, cx, cy];
}
