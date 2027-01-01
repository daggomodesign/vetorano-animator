// Vetorano 1.0.1 — Design Studio: modelos de peças gráficas e as suas guias.
// Um design é um projeto .vanim normal (mesmo formato, mesma versão) com `meta.design`. Abre no mesmo editor, com as mesmas
// ferramentas, biblioteca de personagens, camadas e exportações. As guias são só sobreposição de edição (ui/Canvas.tsx):
// nunca entram no SVG/PNG/vídeo exportado, porque a exportação não passa pelo palco.
import type { Obj, Project } from '../core/types';
import { blankProject } from '../content/projects';
import { newObj } from '../engine/scene';

export type GuideShape = { id: string; label: string; note?: string; kind: 'rect' | 'circle'; x: number; y: number; w: number; h: number; color: string; dash?: boolean; fill?: boolean; /** onde fica a etiqueta: dentro em cima (omissão), por cima, por baixo ou dentro em baixo */ at?: 'in' | 'above' | 'below' | 'inBottom'; /** etiqueta encostada à direita da área */ end?: boolean };
export interface DesignPreset { id: string; name: string; desc: string; w: number; h: number; guides: (w: number, h: number) => GuideShape[] }
export interface DesignMeta { preset: string; v: 1 }

const centered = (W: number, H: number, w: number, h: number) => ({ x: (W - w) / 2, y: (H - h) / 2, w, h });
const margin = (W: number, H: number, k: number): GuideShape => ({ id: 'margin', label: 'Margem de segurança', note: `${Math.round(k * 100)}%`, kind: 'rect', ...centered(W, H, W * (1 - 2 * k), H * (1 - 2 * k)), color: '#18b6d6', dash: true });

/** Banner do YouTube, referência 2560 × 1440. As áreas escalam se o canvas tiver outro tamanho. */
export function bannerGuides(W: number, H: number): GuideShape[] {
  const sx = W / 2560, sy = H / 1440;
  const z = (w: number, h: number) => centered(W, H, w * sx, h * sy);
  return [
    { id: 'tv', label: 'TV', note: '2560 × 1440 (imagem inteira)', kind: 'rect', ...z(2560, 1440), color: '#7c4dff' },
    { id: 'pc', label: 'PC', note: '≈ 2560 × 423 (varia com a largura da janela)', kind: 'rect', ...z(2560, 423), color: '#1e88e5', at: 'above' },
    { id: 'tablet', label: 'Tablet', note: '≈ 1855 × 423', kind: 'rect', ...z(1855, 423), color: '#00897b', dash: true, at: 'below' },
    { id: 'phone', label: 'Celular', note: '≈ 1546 × 423 (aprox.; o app pode recortar mais)', kind: 'rect', ...z(1546, 423), color: '#f4511e', dash: true, at: 'inBottom' },
    { id: 'safe', label: 'Área segura para todos', note: '1546 × 423 — textos e logótipos aqui', kind: 'rect', ...z(1546, 423), color: '#16a34a', fill: true },
  ];
}

export const DESIGN_PRESETS: DesignPreset[] = [
  { id: 'yt-thumb', name: 'Thumbnail do YouTube', desc: '1280 × 720 · 16:9', w: 1280, h: 720, guides: (W, H) => [margin(W, H, 0.04), { id: 'time', label: 'Duração do vídeo', note: 'canto coberto pelo YouTube (aprox.)', kind: 'rect', x: W * 0.84, y: H * 0.86, w: W * 0.14, h: H * 0.1, color: '#f4511e', fill: true, at: 'above', end: true }] },
  { id: 'yt-banner', name: 'Banner do YouTube', desc: '2560 × 1440 · área segura 1546 × 423', w: 2560, h: 1440, guides: bannerGuides },
  { id: 'avatar', name: 'Imagem de perfil', desc: '800 × 800 · recorte circular', w: 800, h: 800, guides: (W, H) => [{ id: 'circle', label: 'Recorte circular', note: 'como aparece nas redes', kind: 'circle', x: 0, y: 0, w: W, h: H, color: '#1e88e5' }, { id: 'safe', label: 'Área segura', note: '≈ 80%', kind: 'circle', ...centered(W, H, W * 0.8, H * 0.8), color: '#16a34a', dash: true }] },
  { id: 'social', name: 'Arte para redes sociais', desc: '1080 × 1350 · 4:5', w: 1080, h: 1350, guides: (W, H) => [margin(W, H, 0.05), { id: 'square', label: 'Recorte quadrado da grelha', note: '1:1 (aprox.)', kind: 'rect', ...centered(W, H, W, W), color: '#f4511e', dash: true }] },
  { id: 'poster', name: 'Cartaz', desc: '1240 × 1754 · A4 a 150 ppp', w: 1240, h: 1754, guides: (W, H) => [margin(W, H, 0.05), { id: 'bleed', label: 'Linha de corte', note: '≈ 3 mm', kind: 'rect', ...centered(W, H, W - 36, H - 36), color: '#e8455a', dash: true }] },
  { id: 'custom', name: 'Tamanho personalizado', desc: 'largura e altura à escolha', w: 1600, h: 900, guides: (W, H) => [margin(W, H, 0.05)] },
];
export const designOf = (p: Project | null | undefined): DesignMeta | undefined => { const d = (p?.meta as any)?.design; return d && typeof d === 'object' && typeof d.preset === 'string' ? d : undefined; };
export const presetOf = (id: string) => DESIGN_PRESETS.find((x) => x.id === id) ?? DESIGN_PRESETS[DESIGN_PRESETS.length - 1];
export const guidesFor = (p: Project) => { const d = designOf(p); return d ? presetOf(d.preset).guides(p.width, p.height) : []; };
export const MAX_DESIGN = 8192;

const txt = (name: string, text: string, x: number, y: number, size: number, fill: string, bold = true) => newObj('text', name, { x, y, fontSize: size, fill }, { text: { text, font: 'sans', bold, anchor: 'middle', onPath: '' } });
const rect = (name: string, x: number, y: number, w: number, h: number, fill: string, r = 0, extra: Record<string, any> = {}) => newObj('rect', name, { x, y, w, h, r, fill, ...extra });

/** Arte inicial simples e editável: fundo, faixa, título e subtítulo dentro das áreas seguras. */
function starter(id: string, W: number, H: number): { bg: string; objs: Obj[] } {
  const k = Math.min(W, H) / 720;
  if (id === 'yt-banner') { const sy = H / 1440; return { bg: '#1d2340', objs: [
    rect('Fundo', W / 2, H / 2, W, H, '#2a3a7a'), rect('Faixa central', W / 2, H / 2, W, 423 * sy, '#f2b705', 0, { opacity: 0.95 }),
    txt('Nome do canal', 'O MEU CANAL', W / 2, H / 2 + 30 * sy, 110 * sy, '#1d2340'), txt('Frase', 'Vídeos novos todas as semanas', W / 2, H / 2 + 120 * sy, 44 * sy, '#1d2340', false)] }; }
  if (id === 'avatar') return { bg: '#f2b705', objs: [newObj('ellipse', 'Círculo', { x: W / 2, y: H / 2, rx: W * 0.36, ry: H * 0.36, fill: '#1d2340' }), txt('Iniciais', 'VA', W / 2, H / 2 + W * 0.09, W * 0.26, '#ffffff')] };
  if (id === 'poster' || id === 'social') return { bg: '#f7f5ef', objs: [rect('Bloco de cor', W / 2, H * 0.3, W, H * 0.6, '#2f6fed'), txt('Título', 'GRANDE TÍTULO', W / 2, H * 0.68, 96 * k, '#1d2340'), txt('Subtítulo', 'Data · Local · Informação', W / 2, H * 0.76, 40 * k, '#3d4559', false)] };
  if (id === 'yt-thumb') return { bg: '#ffcf33', objs: [rect('Faixa', W * 0.36, H * 0.5, W * 0.72, H * 0.42, '#1d2340', 18 * k, { rotation: -3 }), txt('Título', 'TÍTULO FORTE', W * 0.36, H * 0.5 + 34 * k, 96 * k, '#ffffff'), txt('Destaque', 'NOVO!', W * 0.8, H * 0.24, 70 * k, '#e8455a')] };
  return { bg: '#ffffff', objs: [txt('Título', 'Composição', W / 2, H / 2, 72 * k, '#24242c')] };
}

export function designProject(name: string, presetId: string, w?: number, h?: number, withStarter = true): Project {
  const pr = presetOf(presetId), W = Math.round(Math.min(MAX_DESIGN, Math.max(16, w ?? pr.w))), H = Math.round(Math.min(MAX_DESIGN, Math.max(16, h ?? pr.h)));
  const p = blankProject(name, W, H, 24, 'Design Studio');
  (p.meta as any).design = { preset: pr.id, v: 1 } satisfies DesignMeta;
  const sh = p.scenes[0].shots[0]; sh.name = pr.name; sh.dur = 48;
  if (withStarter) { const s = starter(pr.id, W, H); sh.bg = s.bg; p.bg = s.bg; sh.objects.push(...s.objs); }
  return p;
}
