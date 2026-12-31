// Creator Lab — modelo de dados. Uma «receita» descreve o personagem; o desenho, o rig e as animações saem dela
// (art.ts, build.ts, motion.ts). A receita viaja dentro do projeto, na raiz do personagem (`d.lab`), por isso o editor
// consegue sempre voltar ao Lab sem depender de nada guardado neste aparelho.
import type { Key, Obj, PathData, Track, TrackMap } from '../core/types';
import { uid } from '../core/util';

/** Personagens gravados até versões anteriores comparam-se com o desenho que essa versão gerava; só assim se sabe o que a pessoa mudou à mão.
 *  `old`: até à RC16. `rc17`: desenho e movimento da RC17 original (mãos, acenar, fala), antes da geração 18. */
export const era = { old: false, rc17: false, /** até à geração 18: antes dos ombros encaixados, das barbas novas e da palma a apontar */ rc18: false, /** até à geração 19 (RC19 e RC20): antes das mãos com alvo, das bocas contidas e da cabeça que se afasta de costas */ rc20: false, /** até à geração 20 (RC20): antes do andar com peso e da tinta do Ponto de Fuga */ g20: false };
export function inEra<T>(old: boolean, f: () => T, rc17 = old, rc18 = rc17, rc20 = rc18, g20 = rc20): T { const was = { ...era }; era.old = old; era.rc17 = old || rc17; era.rc18 = old || rc17 || rc18; era.rc20 = era.rc18 || rc20; era.g20 = era.rc20 || g20; try { return f(); } finally { Object.assign(era, was); } }
/** Geração atual das camadas escritas no plano. */
export const GEN = 21;
/** Corre `f` com o desenho da geração `g` (sem valor: até à RC16). */
export const inGen = <T,>(g: number | undefined, f: () => T): T => inEra(!(g && g >= 17), f, !(g && g >= 18), !(g && g >= 19), !(g && g >= 20), !(g && g >= 21));
export type Side = 'R' | 'L';
export type View = 'front' | 'q' | 'side' | 'back' | 'qL' | 'sideL';
export interface ViewDef { i: number; n: string; psi: number; flip: 1 | -1; near: Side; base: 'front' | 'q' | 'side' | 'back' }
/** psi: quanto o corpo está virado para a direita de quem vê. As vistas «L» são o lado oposto, com assimetrias próprias. */
export const VIEWS: Record<View, ViewDef> = {
  front: { i: 0, n: 'Frente', psi: 0, flip: 1, near: 'R', base: 'front' },
  q: { i: 1, n: '3/4', psi: 42, flip: 1, near: 'R', base: 'q' },
  side: { i: 2, n: 'Lado', psi: 90, flip: 1, near: 'R', base: 'side' },
  back: { i: 3, n: 'Costas', psi: 180, flip: 1, near: 'R', base: 'back' },
  qL: { i: 4, n: '3/4 (oposto)', psi: -42, flip: -1, near: 'L', base: 'q' },
  sideL: { i: 5, n: 'Lado (oposto)', psi: -90, flip: -1, near: 'L', base: 'side' },
};
export const MAIN_VIEWS: View[] = ['front', 'q', 'side', 'back'];
export const viewsOf = (r: Recipe): View[] => (r.mir ? [...MAIN_VIEWS, 'qL', 'sideL'] : MAIN_VIEWS);
export const viewByIndex = (i: number): View => (Object.keys(VIEWS) as View[]).find((v) => VIEWS[v].i === i) ?? 'front';

export type Slot = 'head' | 'hair' | 'eyes' | 'brows' | 'nose' | 'mouth' | 'beard' | 'glasses' | 'hat' | 'neck' | 'bag' | 'extra' | 'body' | 'arms' | 'hands' | 'legs' | 'top' | 'bottom' | 'shoes' | 'seat';
export type ColorId = 'skin' | 'hair' | 'eye' | 'top' | 'accent' | 'bottom' | 'shoes' | 'hat' | 'line';
export type Colors = Record<ColorId, string>;
/** w/h: multiplicadores; x/y: deslocamento; r: graus; c: cor própria (assimetrias) */
export interface Adj { w?: number; h?: number; x?: number; y?: number; r?: number; c?: string }
export const ADJ0: Required<Omit<Adj, 'c'>> = { w: 1, h: 1, x: 0, y: 0, r: 0 };

export type ActionId = 'idle' | 'walk' | 'run' | 'jump' | 'sit' | 'wave' | 'happy' | 'sad' | 'angry' | 'talk' | 'clap' | 'think' | 'surprise' | 'point' | 'shrug' | 'laugh' | 'dance' | 'bow';
/** Um trecho de animação. `at` é o quadro em que começa; o seguinte entra com uma passagem de `blend` quadros. */
export interface Clip {
  id: string; action: ActionId; speed: number; power: number;
  /** 0 = repete sem fim */ times: number; at: number; blend: number;
  /** desloca o personagem pelo cenário ao andar e correr */ travel?: boolean;
  /** nome do preset de onde veio */ preset?: string;
  /** começa num quadro escolhido no editor: não se encadeia sozinho */ pin?: boolean;
  /** duração escolhida para este trecho, em segundos; sem valor, vale a da própria ação e a repetição */ secs?: number;
  /** retoques do modo avançado, por «vista/parte.propriedade» */ keys?: Record<string, KeyEdit>;
}
/** Trilha retocada: guarda também a trilha gerada na altura, para o retoque acompanhar velocidade, intensidade e proporções. */
export interface KeyEdit { k: Key[]; b: Key[]; dur: number }

/** Edição feita sobre uma camada gerada (no Lab ou no editor). `v`: valor escolhido; `b`: valor gerado quando foi editado. */
export interface LayerEdit { p?: Record<string, { v: any; b: any }>; path?: { v: PathData; b: PathData }; sub?: { v: any; b: any }; d?: Record<string, any>; o?: Record<string, any>; gone?: boolean }
export interface Extra { obj: Obj; up: string; after: string | null }
export interface Edits { layers: Record<string, LayerEdit>; extras: Extra[]; extraTracks: TrackMap; tracks: Record<string, Record<string, { v: Track | null; b: Track | null }>>; /** tempos da sequência quando os retoques foram recolhidos */ at?: { clips: Clip[]; loop?: boolean } }
export const noEdits = (): Edits => ({ layers: {}, extras: [], extraTracks: {}, tracks: {} });

export type Style = 'upa' | 'cartoon';
export interface Recipe {
  /** 1: RC14; 2: desde a RC15 */ v: 1 | 2; /** versão do desenho com que as camadas do plano foram geradas (sem valor: até à RC16; 17: RC17 original) */ g?: number; id: string; name: string; /** upa: linguagem da RC15; cartoon: desenho Clássico da RC14 */ style: Style;
  parts: Record<Slot, string>; colors: Colors;
  /** espessura do traço */ lw: number;
  /** chaves: `slot`, `slot.R`, `vista:slot`, `vista:slot.L` */ adj: Record<string, Adj>;
  /** vistas próprias para o lado oposto (assimetrias) */ mir: boolean;
  shadow: boolean; clips: Clip[]; /** a sequência recomeça no fim, com passagem suave para o início */ loop?: boolean; ed: Edits;
}

export const uidClip = () => uid('cl');
export const newClip = (action: ActionId = 'idle', at = 0): Clip => ({ id: uidClip(), action, speed: 1, power: 1, times: 0, at, blend: 12 });

export const DEFAULT_PARTS: Record<Slot, string> = { head: 'coracao', hair: 'lado', eyes: 'redondos', brows: 'cunha', nose: 'botao', mouth: 'classica', beard: 'nenhum', glasses: 'nenhum', hat: 'nenhum', neck: 'nenhum', bag: 'nenhum', extra: 'nenhum', body: 'medio', arms: 'normal', hands: 'quatro', legs: 'normal', top: 'tshirt', bottom: 'calcas', shoes: 'tenis', seat: 'banco' };
export const DEFAULT_COLORS: Colors = { skin: '#f0b890', hair: '#4a2a1c', eye: '#2f7f79', top: '#d9512c', accent: '#f4c84a', bottom: '#2f4a6d', shoes: '#f6f1e4', hat: '#2f7f79', line: '#241a20' };
export function newRecipe(name = 'Personagem'): Recipe {
  return { v: 2, id: uid('lab'), name, style: 'upa', parts: { ...DEFAULT_PARTS }, colors: { ...DEFAULT_COLORS }, lw: 2.5, adj: {}, mir: false, shadow: true, clips: [newClip()], ed: noEdits() };
}
/** Completa receitas antigas ou incompletas: um ficheiro nunca impede o Lab de abrir. */
export function fixRecipe(r: any): Recipe {
  const b = newRecipe(r?.name);
  return { ...b, ...r, v: r?.v === 2 ? 2 : 1, style: r?.style === 'upa' ? 'upa' : 'cartoon', parts: { ...b.parts, ...r?.parts }, colors: { ...b.colors, ...r?.colors }, adj: { ...r?.adj }, clips: r?.clips?.length ? r.clips : b.clips, ed: { ...noEdits(), ...r?.ed } };
}

/** Ajuste efetivo de um grupo de peças numa vista e num lado. */
export function adjOf(r: Recipe, view: View, slot: Slot, side?: Side): Required<Omit<Adj, 'c'>> & { c?: string } {
  const out: any = { ...ADJ0 };
  const keys = [slot, side && `${slot}.${side}`, `${view}:${slot}`, side && `${view}:${slot}.${side}`];
  for (const k of keys) { const a = k ? r.adj[k] : undefined; if (!a) continue; out.w *= a.w ?? 1; out.h *= a.h ?? 1; out.x += a.x ?? 0; out.y += a.y ?? 0; out.r += a.r ?? 0; if (a.c) out.c = a.c; }
  return out;
}

export interface SlotDef { id: Slot; n: string; group: 'rosto' | 'corpo' | 'roupa' | 'extra'; pair?: boolean; colors: ColorId[]; /** nomes dos controlos disponíveis */ ctl: Partial<Record<'w' | 'h' | 'x' | 'y' | 'r', string>>; crop: 'head' | 'body' | 'all' | 'legs' | 'hand' | 'seat' }
export const SLOTS: SlotDef[] = [
  { id: 'head', n: 'Cabeça', group: 'rosto', colors: ['skin'], ctl: { w: 'Largura', h: 'Altura', x: 'Posição ↔', y: 'Posição ↕', r: 'Inclinação' }, crop: 'head' },
  { id: 'hair', n: 'Cabelo', group: 'rosto', colors: ['hair'], ctl: { w: 'Volume ↔', h: 'Volume ↕', x: 'Posição ↔', y: 'Posição ↕', r: 'Inclinação' }, crop: 'head' },
  { id: 'eyes', n: 'Olhos', group: 'rosto', pair: true, colors: ['eye'], ctl: { w: 'Largura', h: 'Altura', x: 'Afastamento', y: 'Posição ↕', r: 'Inclinação' }, crop: 'head' },
  { id: 'brows', n: 'Sobrancelhas', group: 'rosto', pair: true, colors: ['hair'], ctl: { w: 'Comprimento', h: 'Espessura', x: 'Afastamento', y: 'Posição ↕', r: 'Inclinação' }, crop: 'head' },
  { id: 'nose', n: 'Nariz', group: 'rosto', colors: ['skin'], ctl: { w: 'Largura', h: 'Altura', x: 'Posição ↔', y: 'Posição ↕', r: 'Inclinação' }, crop: 'head' },
  { id: 'mouth', n: 'Boca', group: 'rosto', colors: [], ctl: { w: 'Largura', h: 'Altura', x: 'Posição ↔', y: 'Posição ↕', r: 'Inclinação' }, crop: 'head' },
  { id: 'beard', n: 'Barba', group: 'rosto', colors: ['hair'], ctl: { w: 'Largura', h: 'Altura', y: 'Posição ↕' }, crop: 'head' },
  { id: 'body', n: 'Corpo', group: 'corpo', colors: ['skin', 'top'], ctl: { w: 'Largura', h: 'Altura do tronco' }, crop: 'all' },
  { id: 'arms', n: 'Braços', group: 'corpo', pair: true, colors: ['skin', 'top'], ctl: { w: 'Espessura', h: 'Comprimento', x: 'Abertura dos ombros', y: 'Altura dos ombros' }, crop: 'all' },
  { id: 'hands', n: 'Mãos', group: 'corpo', pair: true, colors: ['skin'], ctl: { w: 'Largura', h: 'Tamanho', r: 'Rotação' }, crop: 'hand' },
  { id: 'legs', n: 'Pernas', group: 'corpo', pair: true, colors: ['skin', 'bottom'], ctl: { w: 'Espessura', h: 'Comprimento', x: 'Abertura das pernas' }, crop: 'all' },
  { id: 'top', n: 'Roupa de cima', group: 'roupa', colors: ['top', 'accent'], ctl: { w: 'Folga', h: 'Comprimento' }, crop: 'body' },
  { id: 'bottom', n: 'Roupa de baixo', group: 'roupa', colors: ['bottom', 'accent'], ctl: { w: 'Folga', h: 'Comprimento' }, crop: 'legs' },
  { id: 'shoes', n: 'Sapatos', group: 'roupa', pair: true, colors: ['shoes', 'accent'], ctl: { w: 'Comprimento', h: 'Altura' }, crop: 'legs' },
  { id: 'hat', n: 'Chapéus', group: 'extra', colors: ['hat', 'accent'], ctl: { w: 'Largura', h: 'Altura', x: 'Posição ↔', y: 'Posição ↕', r: 'Inclinação' }, crop: 'head' },
  { id: 'glasses', n: 'Óculos', group: 'extra', colors: ['accent', 'line'], ctl: { w: 'Largura', h: 'Altura', x: 'Posição ↔', y: 'Posição ↕', r: 'Inclinação' }, crop: 'head' },
  { id: 'neck', n: 'Pescoço', group: 'extra', colors: ['accent'], ctl: { w: 'Largura', h: 'Altura', y: 'Posição ↕' }, crop: 'body' },
  { id: 'bag', n: 'Mala', group: 'extra', colors: ['accent'], ctl: { w: 'Largura', h: 'Altura', x: 'Posição ↔', y: 'Posição ↕' }, crop: 'body' },
  { id: 'extra', n: 'Detalhes', group: 'extra', colors: ['accent'], ctl: { w: 'Largura', h: 'Altura', x: 'Posição ↔', y: 'Posição ↕' }, crop: 'head' },
  { id: 'seat', n: 'Assento', group: 'extra', colors: ['accent'], ctl: { w: 'Largura' }, crop: 'seat' },
];
export const slotDef = (s: Slot) => SLOTS.find((x) => x.id === s)!;
export const COLOR_NAMES: Record<ColorId, string> = { skin: 'Pele', hair: 'Cabelo', eye: 'Olhos', top: 'Roupa de cima', accent: 'Destaque', bottom: 'Roupa de baixo', shoes: 'Sapatos', hat: 'Chapéu', line: 'Traço' };

/** Medidas do corpo numa vista, já com os ajustes. Tudo o que se move usa estes números, nunca o desenho. */
export interface Meas {
  U: Record<Side, number>; D: Record<Side, number>; foot: number; T: number; SW: number; WA: number; HB: number; belly: number; dep: number; hipS: number; shS: number; shY: number;
  AU: Record<Side, number>; AD: Record<Side, number>; hw: number; hh: number; /** meia largura do pescoço */ neck: number; /** altura do pescoço à vista */ nl: number; /** queixo abaixo do eixo da cabeça */ chin: number;
  ar: Record<Side, [number, number, number]>; lr: Record<Side, [number, number, number]>; bulge: number; hipH: number; seatH: number;
  /** abertura mínima (graus) do braço e do antebraço pendurados, para ficarem ao lado do corpo e não por cima dele */ ab?: Record<Side, number>; eb?: Record<Side, number>;
}
interface BodyDef { SW: number; WA: number; HB: number; belly: number; dep: number; T: number; /** pernas */ lk: number; /** cabeça */ hk: number; nl: number; nw: number }
const BODY14: Record<string, Omit<BodyDef, 'lk' | 'hk' | 'nl' | 'nw'>> = {
  medio: { SW: 25, WA: 20.5, HB: 21, belly: 0, dep: 15, T: 64 }, magro: { SW: 21, WA: 16, HB: 17, belly: 0, dep: 12, T: 66 },
  forte: { SW: 32, WA: 23, HB: 21, belly: 0, dep: 17.5, T: 66 }, redondo: { SW: 26, WA: 31, HB: 28, belly: 14, dep: 20, T: 64 },
  pera: { SW: 21, WA: 23, HB: 28, belly: 5, dep: 17, T: 62 }, crianca: { SW: 21, WA: 20, HB: 20, belly: 4, dep: 14.5, T: 50 },
};
/** UPA: a silhueta diz logo quem é — triângulo, ovo, pera, vara — e as pernas e a cabeça entram na mesma ideia. */
const BODY: Record<string, BodyDef> = {
  medio: { SW: 21.5, WA: 14.5, HB: 16.5, belly: 0, dep: 11.5, T: 60, lk: 1, hk: 1, nl: 10, nw: 5.2 }, magro: { SW: 17, WA: 10.5, HB: 12.5, belly: 0, dep: 9, T: 63, lk: 1.12, hk: 0.95, nl: 14, nw: 4.2 },
  forte: { SW: 36, WA: 18, HB: 16.5, belly: 0, dep: 16, T: 68, lk: 0.9, hk: 0.92, nl: 6, nw: 8.4 }, redondo: { SW: 20, WA: 30, HB: 25, belly: 13, dep: 18, T: 66, lk: 0.76, hk: 0.98, nl: 4, nw: 6.4 },
  pera: { SW: 15.5, WA: 18, HB: 26, belly: 3, dep: 14, T: 58, lk: 0.94, hk: 0.98, nl: 9, nw: 4.8 }, crianca: { SW: 15.5, WA: 14.5, HB: 16, belly: 3, dep: 11.5, T: 42, lk: 0.58, hk: 1.06, nl: 6, nw: 4.4 },
};
const ARM14: Record<string, [number, number, number, number]> = { normal: [8.6, 7.2, 5.9, 0], fino: [5.4, 4.8, 4.2, 0], forte: [11.4, 9, 6.8, 3], cone: [6.8, 7.8, 9.2, 0], fofo: [10.4, 9.6, 7.6, 1.2] };
const LEG14: Record<string, [number, number, number, number]> = { normal: [12, 9.6, 7.8, 0], fino: [7.4, 6.2, 5.4, 0], forte: [15, 11.4, 8.6, 2.4], cone: [10.4, 10.8, 12.4, 0], fofo: [14, 12.2, 10, 1.4] };
const ARM: Record<string, [number, number, number, number]> = { normal: [6, 4.9, 3.9, 0], fino: [3.7, 3.2, 2.7, 0], forte: [10.4, 7.6, 5, 2.4], cone: [4.4, 5.4, 7.2, 0], fofo: [8.2, 7.4, 5.8, 0.8] };
const LEG: Record<string, [number, number, number, number]> = { normal: [8.8, 6.6, 4.8, 0], fino: [5.2, 4.2, 3.4, 0], forte: [12.6, 8.8, 5.8, 2.2], cone: [7, 7.6, 9.4, 0], fofo: [11.6, 9.8, 7.4, 1.2] };
/** Meia largura dos ombros dos corpos em que o tronco é mais largo em baixo: sem isto os braços nasciam no meio do peito. */
const BROAD: Record<Style, Record<string, number>> = { upa: { redondo: 27, pera: 19.5, crianca: 16.5 }, cartoon: { redondo: 30, pera: 25 } };
const clampDeg = (rad: number) => Math.round((rad * 1800) / Math.PI) / 10;
export function measure(r: Recipe, view: View): Meas {
  const old = r.style === 'cartoon', kid = r.parts.body === 'crianca', b: BodyDef = old ? { lk: kid ? 0.74 : 1, hk: 1, nl: 7, nw: 7.4, ...(BODY14[r.parts.body] ?? BODY14.medio) } : BODY[r.parts.body] ?? BODY.medio, aB = adjOf(r, view, 'body'), aH = adjOf(r, view, 'head'), side = VIEWS[view].base === 'side';
  const AT = old ? ARM14 : ARM, LT = old ? LEG14 : LEG, arm = AT[r.parts.arms] ?? AT.normal, leg = LT[r.parts.legs] ?? LT.normal, two = <T,>(f: (s: Side) => T) => ({ R: f('R'), L: f('L') });
  const aA = two((s) => adjOf(r, view, 'arms', s)), aL = two((s) => adjOf(r, view, 'legs', s)), foot = 12, len = old ? [43, 42, kid ? 27 : 33, kid ? 25 : 31] : [58, 56, kid ? 23 : 35, kid ? 22 : 33];
  const U = two((s) => len[0] * b.lk * Math.max(0.3, aL[s].h)), D = two((s) => len[1] * b.lk * Math.max(0.3, aL[s].h));
  // As duas pernas partem da mesma anca: a mais curta manda na altura e a outra fica ligeiramente dobrada.
  // Ombro: a junta fica na borda da silhueta, e o tronco alarga o suficiente para dois braços grossos não se juntarem no peito.
  const now = !era.rc18, r0 = arm[0] * Math.max(aA.R.w, aA.L.w), SW = now ? Math.max((BROAD[old ? 'cartoon' : 'upa'][r.parts.body] ?? b.SW) * aB.w, b.nw + 1.6 + r0 * 1.45) : b.SW * aB.w, shS = SW - (now ? Math.min(r0 * 0.4, 4.4) : arm[0] * (old ? 0.55 : 0.5)) + (aA.R.x + aA.L.x) / 2;
  const hang = now ? { ab: two((s) => { const L = len[2] * aA[s].h, edge = b.WA * aB.w + arm[1] * aA[s].w * 0.35; return clampDeg(Math.asin(Math.min(0.75, Math.max(0, (edge - shS) / L)))); }), eb: two(() => 0) } : null;
  if (hang) for (const s of ['R', 'L'] as Side[]) { const L = len[3] * aA[s].h, el = shS + Math.sin((Math.max(13, hang.ab[s]) * Math.PI) / 180) * len[2] * aA[s].h, edge = b.HB * aB.w + arm[2] * aA[s].w * 0.7; hang.eb[s] = clampDeg(Math.asin(Math.min(0.7, Math.max(-0.35, (edge - el) / L)))); }
  const hipH = Math.min(U.R + D.R, U.L + D.L) + foot - 0.08;
  return {
    U, D, foot, T: b.T * aB.h, SW, WA: b.WA * aB.w, HB: b.HB * aB.w, belly: b.belly * aB.w, dep: b.dep * 1.08 * aB.w,
    hipS: Math.max(4, b.HB * aB.w * (old ? 0.58 : 0.53) + (aL.R.x + aL.L.x) / 2), shS, shY: (old ? (side ? 14 : 11.5) : side ? 11 : 4.5 + arm[0] * 0.72) + (aA.R.y + aA.L.y) / 2,
    AU: two((s) => len[2] * aA[s].h), AD: two((s) => len[3] * aA[s].h), hw: (old ? 43 : 36 * b.hk) * aH.w, hh: (old ? 82 : 67 * b.hk) * aH.h, neck: b.nw, nl: b.nl, chin: old ? 6 : 4,
    ar: two((s) => [arm[0] * aA[s].w, arm[1] * aA[s].w, arm[2] * aA[s].w]), lr: two((s) => [leg[0] * aL[s].w, leg[1] * aL[s].w, leg[2] * aL[s].w]), bulge: Math.max(arm[3], leg[3]),
    hipH, seatH: Math.min(D.R, D.L) + foot - 1, ...(hang ?? {}),
  };
}
