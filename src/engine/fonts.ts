import type { Project } from '../core/types';
import { FONT_DATA } from '../content/fonts/data';

export const customFont = (id: string) => /^font_[a-z0-9]+$/.test(id);
export const fontKey = (name: string) => name.replace(/\.(ttf|otf|woff2)$/i,'').toLowerCase().replace(/[\s_'"-]/g,'').replace(/regular$/,'');
/** Fontes incluídas na aplicação: licenças OFL 1.1 ou Apache 2.0 (src/content/fonts/LICENCAS-FONTES.txt). Funcionam sem rede. */
export const BUILTIN_FONTS: [id: string, name: string, use: string][] = [
  ['bangers', 'Bangers', 'Banda desenhada'], ['luckiest-guy', 'Luckiest Guy', 'Desenho animado'], ['fredoka', 'Fredoka', 'Arredondada'], ['comic-neue', 'Comic Neue', 'Balões e diálogos'],
  ['patrick-hand', 'Patrick Hand', 'Manuscrita'], ['permanent-marker', 'Permanent Marker', 'Marcador'], ['pacifico', 'Pacifico', 'Cursiva'],
  ['bebas-neue', 'Bebas Neue', 'Título condensado'], ['anton', 'Anton', 'Título forte'], ['press-start-2p', 'Press Start 2P', 'Videojogo'], ['creepster', 'Creepster', 'Terror'],
];
export const builtinFont = (id?: string): id is string => !!id && Object.prototype.hasOwnProperty.call(FONT_DATA, id);
/** Nome próprio na página: não colide com uma fonte igual instalada no aparelho. */
export const builtinFamily = (id: string) => 'vt-' + id;
export const builtinURL = (id: string) => 'data:font/woff2;base64,' + FONT_DATA[id];
const used = new WeakMap<Project, string>();
/** Só as fontes que o projeto usa vão dentro do SVG exportado. */
function builtinStyles(p: Project) {
  const hit = used.get(p); if (hit !== undefined) return hit; const ids = new Set<string>();
  for (const sc of p.scenes) for (const sh of sc.shots) for (const o of sh.objects) if (o.type === 'text' && builtinFont(o.d.text?.font)) ids.add(o.d.text.font);
  const css = [...ids].map((id) => `@font-face{font-family:${builtinFamily(id)};src:url('${builtinURL(id)}')}`).join(''); used.set(p, css); return css;
}
export function fontStyles(project: Project, asset?: (id: string) => string | undefined) {
  let css = builtinStyles(project);
  if (!asset) return css ? `<style>${css}</style>` : '';
  for (const a of Object.values(project.assets)) {
    if (a.kind !== 'font' || !customFont(a.id)) continue;
    const data = asset(a.id);
    if (data && /^data:font\/(ttf|otf|woff2);base64,[A-Za-z0-9+/]+=*$/.test(data))
      css += `@font-face{font-family:${a.id};src:url('${data}')}`;
  }
  return css ? `<style>${css}</style>` : '';
}
