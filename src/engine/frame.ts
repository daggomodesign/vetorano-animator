// Quadro final do filme. Cada plano é acabado primeiro — conteúdo, câmara, efeitos da cena, íris, linguagem visual — e só depois
// os dois se misturam. Até à RC20 os efeitos do plano que entra caíam também sobre o que sai, e este voltava a aparecer sem o seu
// fade ou a sua íris: era isso que partia as transições.
// `composeFrame` descreve; `frameSVG` escreve (exportação e miniaturas); ui/frameDom.ts desenha a mesma descrição no palco.
import type { CamIris, Evald, Project, Shot } from '../core/types';
import { evalShot, flatShots, isPublished, locate, previewShot } from './scene';
import { camMat, contentSVG, svgWrap, type RenderOpts } from './render';
import { fontStyles } from './fonts';
import { irisPathD, sceneFxMoveTransform, sceneFxOverlaySVG } from './sfx';
import { heldFrame, lookAt, tileDefs } from './look';
import { mixOf, transLen, type Mix, type Side } from './mix';
import { f2 } from './geom';

export type FrameOpts = Omit<RenderOpts, 'W' | 'H'> & { transitions?: boolean; /** 1.0.1: sem o fundo do plano (PNG com transparência) */ alpha?: boolean; outW?: number; outH?: number; /** palco de edição: sem câmara, íris nem linguagem visual, só a mistura dos planos */ flat?: boolean; /** palco de edição: aplica a velocidade das camadas em relação à câmara */ par?: boolean; /** palco de edição: mostra os efeitos da cena */ sfx?: boolean; /** só durante a reprodução num aparelho que não acompanha: sem halo, desfoque nem desvio de cor. Parado e exportado, nunca. */ lite?: boolean; /** desvio passageiro da câmara, para ver a profundidade sem gravar nada */ nudge?: [number, number] | null };
export interface Plate { pre: string; shot: Shot; f: number; ev: Evald; bg: string; cam: string; warp: string; /** primitivas do filtro do plano inteiro */ filter: string; defs: string; iris: { d: string; ci: CamIris } | null; over: string }
export interface Composite { W: number; H: number; A?: Plate; B: Plate; mix?: Mix; flat: boolean }

const evalAt = (sh: Shot, f: number, fps: number) => (isPublished(sh) && f < sh.dur + 60 ? previewShot(sh, f, fps) : evalShot(sh, f, fps));
/** Um plano acabado no quadro `f` (pode passar do fim: é o que sai durante uma transição). */
export function plateOf(project: Project, shot: Shot, f: number, o: FrameOpts, pre: string, current?: Evald): Plate {
  const W = project.width, H = project.height, fps = project.fps, fx = Math.min(f, shot.dur - 1), plain = !!o.flat || o.tint !== undefined, off = (e: Evald): Evald => (o.nudge ? { ...e, cam: { ...e.cam, x: e.cam.x + o.nudge[0], y: e.cam.y + o.nudge[1] } } : e);
  if (plain) { const ev = off(current ?? evalAt(shot, f, fps)), sfx = !!o.flat && o.sfx !== false; return { pre, shot, f, ev, bg: o.tint ? 'none' : shot.bg, cam: o.flat ? '' : camMat(ev.cam, W, H), warp: sfx ? sceneFxMoveTransform(shot, fx, W, H) : '', filter: '', defs: '', iris: null, over: sfx ? sceneFxOverlaySVG(shot, fx, W, H, pre) : '' }; }
  const h = heldFrame(shot, f, fps), ev = off(current && h === f ? current : evalAt(shot, h, fps)), thin = o.quality === 'light' || !!o.lite, look = lookAt(shot, f, fps, W, H, pre, thin), move = sceneFxMoveTransform(shot, fx, W, H), { bx = 0, by = 0 } = ev.cam;
  let filter = '', cur = 'SourceGraphic'; if ((bx > 0.15 || by > 0.15) && !thin) { filter += `<feGaussianBlur in="${cur}" stdDeviation="${f2(bx)} ${f2(by)}" result="mb"/>`; cur = 'mb'; } const lk = look?.filter(cur); if (lk) filter += lk.s;
  const ci = shot.camIris; return { pre, shot, f, ev, bg: shot.bg, cam: camMat(ev.cam, W, H), warp: [look?.warp, move].filter(Boolean).join(' '), filter, defs: look?.defs ?? '', iris: ci?.enabled ? { d: irisPathD(shot, ev.cam, W, H), ci } : null, over: sceneFxOverlaySVG(shot, fx, W, H, pre) + (look?.over ?? '') };
}
/** `preOf`: prefixo dos identificadores de cada plano (o palco guarda planos montados e precisa que sejam sempre os mesmos). */
export function composeFrame(project: Project, g: number, o: FrameOpts, current?: Evald, preOf: (sh: Shot, out: boolean) => string = (_, out) => (out ? 'a_' : 'b_')): Composite | null {
  const loc = locate(project, g); if (!loc) return null; const { fs, f } = loc, W = project.width, H = project.height, flat = !!o.flat, B = plateOf(project, fs.shot, f, o, preOf(fs.shot, false), current), tr = fs.shot.trIn, n = transLen(tr, fs.shot.dur);
  if (o.transitions === false || !n || f >= n || fs.idx === 0) return { W, H, B, flat };
  const prev = flatShots(project)[fs.idx - 1].shot, A = plateOf(project, prev, prev.dur - 1 + (tr.freeze ? 0 : f + 1), o, preOf(prev, true)); return { W, H, A, B, flat, mix: mixOf(tr, (f + 1) / (n + 1), W, H, f, 'mx_') };
}

/** Atributos e definições de um dos lados da mistura. */
export function sideAttrs(s: Side | undefined, id: string, W: number, H: number): { attrs: Record<string, string>; defs: string } {
  const attrs: Record<string, string> = {}; let defs = ''; if (!s) return { attrs, defs };
  if (s.hide) attrs.display = 'none'; if (s.t) attrs.transform = s.t; if (s.op !== undefined && s.op < 0.9995) attrs.opacity = String(+s.op.toFixed(4));
  if (s.clip) { defs += `<clipPath id="${id}c" clipPathUnits="userSpaceOnUse">${s.clip}</clipPath>`; attrs['clip-path'] = `url(#${id}c)`; }
  if (s.mask) { defs += `<mask id="${id}m" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}">${s.mask}</mask>`; attrs.mask = `url(#${id}m)`; }
  if (s.blur && (s.blur[0] > 0.15 || s.blur[1] > 0.15)) { defs += `<filter id="${id}f" filterUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="${f2(s.blur[0])} ${f2(s.blur[1])}"/></filter>`; attrs.filter = `url(#${id}f)`; }
  return { attrs, defs };
}
export const plateDefs = (p: Plate, W: number, H: number) => p.defs + (p.filter ? `<filter id="${p.pre}pf" filterUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}" color-interpolation-filters="sRGB">${p.filter}</filter>` : '') + (p.iris ? `<clipPath id="${p.pre}iris"><path d="${p.iris.d}"/></clipPath>` : '');
/** Moldura e contorno da íris, desenhados por cima do plano. */
export const irisSVG = (p: Plate, W: number, H: number) => { if (!p.iris) return ''; const { d, ci } = p.iris; return (ci.matte && ci.matte !== 'none' ? `<path d="M0 0H${W}V${H}H0Z ${d}" fill="${ci.matte}" fill-rule="evenodd"/>` : '') + (ci.stroke && ci.stroke !== 'none' && ci.strokeWidth > 0 ? `<path d="${d}" fill="none" stroke="${ci.stroke}" stroke-width="${f2(ci.strokeWidth)}"/>` : ''); };
export const contentOpts = (p: Plate, o: FrameOpts, W: number, H: number): RenderOpts => ({ ...o, W, H, pre: p.pre, ...(o.tint === undefined ? { parallaxCam: o.flat && !o.par ? p.shot.cam : p.ev.cam, parallaxRef: p.shot.cam } : {}) });
const attrStr = (a: Record<string, string>) => Object.entries(a).map(([k, v]) => ` ${k}="${v}"`).join('');
function plateSVG(p: Plate, o: FrameOpts, W: number, H: number): string {
  const bg = o.alpha ? '' : `<rect width="${W}" height="${H}" fill="${p.bg}"/>`, content = contentSVG(p.ev, contentOpts(p, o, W, H)), body = `${bg}<g${p.warp ? ` transform="${p.warp}"` : ''}><g${p.cam ? ` transform="${p.cam}"` : ''}>${content}</g></g>`;
  const wrap = p.filter || p.iris ? `<g${p.iris ? ` clip-path="url(#${p.pre}iris)"` : ''}><g${p.filter ? ` filter="url(#${p.pre}pf)"` : ''}>${body}</g></g>` : body; return wrap + irisSVG(p, W, H) + p.over;
}
/** Quadro completo do episódio, pronto a guardar ou a rasterizar. */
export function frameSVG(project: Project, g: number, o: FrameOpts, current?: Evald): string {
  const W = project.width, H = project.height, c = composeFrame(project, g, o, current); if (!c) return svgWrap(W, H, o.alpha ? '' : `<rect width="${W}" height="${H}" fill="#fff"/>`, o.outW ?? W, o.outH ?? H);
  const { A, B, mix } = c, sb = sideAttrs(mix?.b, 'mxb', W, H), sa = sideAttrs(mix?.a, 'mxa', W, H); let defs = plateDefs(B, W, H) + sb.defs, body = '';
  const put = (p: Plate, a: Record<string, string>) => (a.display === 'none' ? '' : `<g${attrStr(a)}>${plateSVG(p, o, W, H)}</g>`);
  if (A && mix) { defs += plateDefs(A, W, H) + sa.defs + (mix.defs ?? ''); const a = put(A, sa.attrs), b = put(B, sb.attrs), mid = mix.between ?? ''; body = (mix.aTop ? b + mid + a : a + mid + b) + (mix.over ?? ''); } else body = plateSVG(B, o, W, H);
  return svgWrap(W, H, `${fontStyles(project, o.assets)}<defs><clipPath id="clipall"><rect width="${W}" height="${H}"/></clipPath>${tileDefs(defs)}${defs}</defs><g clip-path="url(#clipall)">${body}</g>`, o.outW ?? W, o.outH ?? H);
}
