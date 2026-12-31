// Modelo de dados do projeto (formato nativo VAS — ver docs). Tudo é JSON serializável.
import type { Bend } from '../engine/bend';
import type { Warp } from '../engine/flex';
export const FORMAT = 'VETORANIMA-PROJECT';
/** 9: câmara de cinema, cenário em loop, várias faixas de som e transições com comportamento (1.0.0). Só os projetos que usam algum destes recursos são gravados com ele. */
export const FORMAT_VERSION = 9;

export type Mat = [number, number, number, number, number, number];
export interface PNode { x: number; y: number; ix: number; iy: number; ox: number; oy: number; t: 'c' | 's' | 'y' }
export interface PathData { n: PNode[]; closed: boolean }

export type ObjType = 'group' | 'path' | 'rect' | 'ellipse' | 'polygon' | 'star' | 'text' | 'image' | 'bone' | 'ctrl' | 'face';
export type InterpT = 'linear' | 'easeIn' | 'easeOut' | 'easeInOut' | 'bezier' | 'hold' | 'spring';

export interface Paint { k: 'none' | 'solid' | 'linear' | 'radial' | 'pattern' | 'image'; angle?: number; pat?: 'dots' | 'stripes' | 'grid' | 'checker'; scale?: number; asset?: string; mid?: string }
export interface StrokeStyle { cap: 'butt' | 'round' | 'square'; join: 'miter' | 'round' | 'bevel'; dash: string; o: number; w2: number; c2: string; vs: number; ve: number }

export interface Obj {
  id: string; name: string; type: ObjType; parent: string | null;
  visible: boolean; locked: boolean; solo?: boolean; blend: string; role?: string;
  /** propriedades animáveis (número | cor | PathData) */
  p: Record<string, any>;
  /** dados não animáveis. `d.joint` liga a peça à anterior por uma dobra (ver core/joints.ts). */
  d: Record<string, any>;
}

export interface Key { f: number; v: any; i: InterpT; c?: [number, number, number, number]; sp?: [number, number] }
export interface Track { k: Key[]; cycle?: 'none' | 'loop' | 'pingpong'; /** quadro onde o ciclo recomeça (entrada + repetição); ausente = primeira chave */ from?: number; expr?: string; exprOffset?: number; rel?: boolean }
export type TrackMap = Record<string, Record<string, Track>>;

export interface IKC { id: string; on: boolean; upper: string; lower: string; target: string; bend: 1 | -1; name: string }
export interface Marker { f: number; name: string }
export type TransType = 'cut' | 'fade' | 'dip' | 'wipe' | 'slide' | 'iris' | 'zoom' | 'flash' | 'push' | 'cover' | 'reveal' | 'irisclose' | 'whip' | 'blur' | 'blinds' | 'clock' | 'paper' | 'brush' | 'burn' | 'static';
export type Dir4 = 'l' | 'r' | 'u' | 'd';
/** Entrada de um plano. O plano anterior continua a mexer-se por baixo (a não ser com `freeze`) e a duração total do filme não muda. */
export interface Transition { type: TransType; dur: number; intensity?: number; dir?: Dir4; /** sem valor: velocidade constante, como até à RC20 */ ease?: 'linear' | 'smooth' | 'in' | 'out' | 'back'; /** borda suave, 0–1 */ soft?: number; color?: string; shape?: 'circle' | 'star' | 'heart' | 'diamond'; /** segura o último quadro do plano que sai */ freeze?: boolean }
export interface Cam { x: number; y: number; zoom: number; rotation: number; iris?: number; irisRot?: number; /** desfoque de movimento ou de foco (px), criado pelos movimentos de cinema */ bx?: number; by?: number }
export type MoveKind = 'enter' | 'exit' | 'push' | 'pull' | 'crash' | 'reframe' | 'pan' | 'whip' | 'arc' | 'dutch' | 'handheld' | 'shake' | 'breathe' | 'focus';
/** Movimento de câmara por intervalo. Soma-se às chaves da câmara e aos outros movimentos, sem as alterar. */
export interface CamMove { id: string; k: MoveKind; /** quadro inicial e duração */ f: number; d: number; /** intensidade (1 = 100%) */ a: number; /** suavização 0–1 */ s: number; /** velocidade dos movimentos contínuos */ v?: number; dir?: Dir4 | 'in' | 'out'; /** objeto para onde a câmara vai */ to?: string; ox?: number; oy?: number; /** fica no enquadramento novo; sem isto, vai e volta */ hold?: boolean; off?: boolean }
/** Seguimento de um objeto por uma mola: `lag` atraso (s), `sm` suavização (s), `mo` momentum 0–1, `lead` antecipação 0–1, `dz` zona livre 0–0,6. */
export interface CamFollow { to: string; on?: boolean; f: number; /** 0: até ao fim */ d: number; lag: number; sm: number; mo: number; lead: number; dz: number; ax: 'xy' | 'x' | 'y'; ox: number; oy: number; z: number }
/** Linguagem visual da gravação. `a`: dose, `v`: velocidade, `s`: entrada e saída suaves (s). */
export interface LookItem { id: string; k: string; a: number; v: number; f: number; /** 0: o plano inteiro */ d: number; s: number; txt?: string; off?: boolean }
export interface Cine { w: number; h: number; on?: boolean; moves: CamMove[]; follow?: CamFollow | null; looks: LookItem[] }
/** Camada que se repete sem emenda: `w` largura do módulo, `k` velocidade em relação ao chão, `v` deriva própria (px/s). */
export interface LoopSpec { w: number; k: number; v?: number; on?: boolean }
export type LiveKind = 'sway' | 'bob' | 'spin' | 'pulse' | 'blink' | 'glow' | 'drift' | 'cross' | 'flap' | 'wave' | 'puff' | 'fall' | 'jitter';
/** Movimento próprio de um elemento: `a` amplitude, `t` duração de um ciclo (s), `ph` fase 0–1. */
export interface Live { k: LiveKind; a: number; t: number; ph?: number; w?: number; dir?: 1 | -1; on?: boolean }
/** Movimento do cenário: `v` velocidade do chão (px/s), `sync` personagem cujo passo manda no chão, `snap` fecha todos os loops no fim do plano. */
export interface Scenery { on?: boolean; v: number; dir: 1 | -1; sync?: string | null; snap?: boolean; life: number; f0?: number; f1?: number; ramp?: number }
/** Abertura/íris da câmara (separada dos objetos). `size` animável fica em cam.iris. */
export interface CamIris { enabled: boolean; shape: 'rect' | 'circle' | 'ellipse' | 'star' | 'path'; points: number; inner: number; matte: string; stroke: string; strokeWidth: number; path?: PathData; ox?: number; oy?: number }
/** Efeito aplicado ao plano/cena inteiro, separado dos efeitos de cada objeto. */
export interface SceneFxItem { id: string; type: 'fadeIn' | 'fadeOut' | 'flash' | 'zoomIn' | 'zoomOut' | 'shake' | 'letterbox' | 'vignette'; start: number; dur: number; intensity: number; color?: string }
export interface Guide { id: string; axis: 'h' | 'v'; pos: number }

export interface Shot {
  id: string; name: string; dur: number; bg: string;
  objects: Obj[]; tracks: TrackMap; ik: IKC[]; markers: Marker[];
  trIn: Transition; cam: Cam; guides: Guide[];
  sceneFx?: SceneFxItem[]; camIris?: CamIris;
  cine?: Cine; scenery?: Scenery;
}
export interface Scene { id: string; name: string; shots: Shot[] }
export interface AssetMeta { id: string; name: string; kind: 'audio' | 'image' | 'font'; mime: string; size: number; license?: string }
export interface AudioTrack { asset: string; name: string; offset: number; volume: number; mute: boolean }
/** Som na linha do tempo do filme. `start`: quadro global; `in`: corte inicial (s); `dur`: duração usada (s; null = até ao fim do ficheiro). */
export interface AudioClip { id: string; asset: string; name: string; start: number; in: number; dur: number | null; vol: number; mute?: boolean; solo?: boolean; fin: number; fout: number; loop?: boolean; pan?: number }

export interface Project {
  format: string; version: number;
  id: string; name: string; category: string; created: number; modified: number;
  fps: number; width: number; height: number; bg: string;
  scenes: Scene[]; audio: AudioTrack | null; /** várias faixas (1.0.0); sem valor, vale `audio` */ sounds?: AudioClip[];
  assets: Record<string, AssetMeta>; palette: string[];
  meta: { author: string; license: string; notes: string; template?: string };
}

export interface LibItem { id: string; kind: string; name: string; objects: Obj[]; tracks: TrackMap; ik: IKC[]; ext: [number, number, number, number]; license: string; tags?: string[]; data?: any }
export interface Asset { meta: AssetMeta; data: string /* dataURL */ }

// Valores resolvidos por quadro
export interface R { o: Obj; p: any; m: Mat; lm: Mat; kids: R[]; /** articulações desta forma */ skin?: Bend[]; /** contornos já dobrados; ausente se nada estiver dobrado */ def?: PathData[]; /** peça de uma união elástica: o contorno pode mudar de quadro para quadro (engine/flex.ts) */ flex?: boolean; /** campos das uniões elásticas que atuam nesta peça, no espaço do desenho dela */ warps?: Warp[]; /** desligada por um interruptor (d.sw): não se avalia nem se desenha */ off?: boolean; /** propriedades com o movimento do cenário (loop e elementos vivos) por cima; `p` fica como a pessoa a deixou */ q?: any }
export interface Evald { byId: Map<string, R>; roots: R[]; /** câmara final, com movimentos de cinema */ cam: Cam; /** câmara das chaves: é esta que se edita */ cam0?: Cam }
