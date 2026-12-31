import { repairShapes, labRootOf } from '../lab/sync';
import { create } from 'zustand';
import { useSyncExternalStore } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { produce, setAutoFreeze } from 'immer';
import type { Project, Shot } from './types';
import { loadFonts } from '../io/fonts';
import { setLang, t } from '../i18n';
import { addVersion, clearRecovery, saveProject, saveRecovery } from '../io/db';
import { assetURL, loadProjectAssets, persistAssets } from '../io/assets';
import { frameSVG } from '../engine/render';
import type { KeySel, ClipKey } from './ops';
import { shotOf } from './ops';
import { tidied } from './layers';
import type { FrameClip, StyleClip } from './clip';
import type { Spot } from './joints';
import type { Join } from './join';
import { FLEX_DEFAULT } from '../engine/flex';
import { DEF_XFORM, type XformCfg } from './transform';
import { clearPreviewCache, isPublished, publishProject, flatShots } from '../engine/scene';

setAutoFreeze(false);

export type ToolId = 'select' | 'marquee' | 'lasso' | 'rect' | 'ellipse' | 'polygon' | 'star' | 'line' | 'pen' | 'brush' | 'ink' | 'eraser' | 'node' | 'joint' | 'join' | 'text' | 'eyedrop' | 'bone' | 'ctrl' | 'pivot' | 'camera' | 'hand';
export type Mode = 'draw' | 'rig' | 'anim' | 'curves' | 'compose';
export type Quality = 'full' | 'balanced' | 'light';
/** No modo Desenho o Auto Key fica inativo para proteger contra keyframes/canais acidentais. */
export const isDrawSafe = (s: { mode: Mode }) => s.mode === 'draw';
export const canAutoKey = (s: { mode: Mode; settings: { autoKey: boolean }; keyEdit?: { f: number } | null; project?: Project | null; shotId?: string; sel?: string[] }) => s.mode !== 'draw' && (s.settings.autoKey || !!s.keyEdit || (s.mode === 'anim' && labAnimated(s)));
/** Personagem do Creator Lab já animado: o que se transforma no editor fica em chaves, mesmo com o Auto Key desligado. */
const labAnimated = (s: { project?: Project | null; shotId?: string; sel?: string[] }) => { if (!s.sel?.length || !s.project) return false; const sh = shotOf(s.project, s.shotId ?? ''); if (!sh) return false; const live = animatedLabs(sh); return live.size > 0 && s.sel.some((id) => { const r = labRootOf(sh, id); return !!r && live.has(r.id); }); };
const labsOf = new WeakMap<Shot, Set<string>>();
/** Personagens do Lab com chaves neste plano. Conta-se uma vez por versão do plano: a pergunta é feita por todas as barras a cada atualização. */
function animatedLabs(sh: Shot): Set<string> { const hit = labsOf.get(sh); if (hit) return hit; const out = new Set<string>(); if (sh.objects.some((o) => o.d.lab)) for (const id in sh.tracks) { let any = false; for (const _ in sh.tracks[id]) { any = true; break; } if (!any) continue; const r = labRootOf(sh, id); if (r) out.add(r.id); } if (isPublished(sh)) labsOf.set(sh, out); return out; }
/** Ecrã largo com rato: o inspetor fica acoplado, como nas aplicações de secretária. */
export const docked = () => typeof innerWidth === 'number' && innerWidth >= 1200;
const finePointer = () => typeof matchMedia === 'function' && innerWidth >= 900 && matchMedia('(pointer: fine)').matches;
export interface Settings {
  modeLabels: boolean; lang: string; theme: 'light' | 'dark' | 'navy' | 'amoled'; density: 'compact' | 'normal' | 'comfy'; ctl: number; iconSize: number; accent: string;
  quality: Quality; learn: boolean; favTools: ToolId[]; autoKey: boolean; interp: string; versionsMax: number; autosave: number; stickyTool: boolean;
  gestures: boolean; previewScale: number; touchLens: boolean; lensSize:number; lensSquare:boolean; /** canto onde a lupa fica; só troca de lado quando ia tapar o ponto */ lensSide: 'left' | 'right';
  /** alças de tamanho: o centro fica parado (no computador, Shift ou Alt faz o mesmo sem ligar isto) */ scaleCenter: boolean;
  /** toque duplo ou clique duplo num objeto */ dblTap: 'edit' | 'nodes' | 'under';
  /** Marionete: que partes ganham card (as próximas de onde se trabalha, todas, só a escolhida) e que setas se veem */ pupView: 'near' | 'all' | 'sel'; pupCords: 'sel' | 'all';
  /** Marionete: régua de partes (não tapa o desenho) ou cards soltos; e onde fica a régua — encostada em cima, em baixo, ou solta num ponto do palco (0–1) */ pupLay: 'bar' | 'loose'; pupDock: 'top' | 'bottom' | [number, number]; /** RC8: ação ativa do painel do polegar na Marionete */ pupAct?: 'pull' | 'rot' | 'move' | 'scale'; /** RC8: painel do polegar à esquerda (canhotos) */ pupPadLeft?: boolean; /** RC9: lugar do painel flutuante no palco, de 0 a 1; ausente = canto de baixo */ pupPadPos?: [number, number] | null; /** RC8: quadros numerados visíveis na Marionete da Composição */ pupFrames?: boolean;
  /** elasticidade com que nascem as uniões novas (0 = rígidas) */ flexNew: number;
  /** Ferramentas na barra do modo Desenho (composição e ordem personalizáveis, separadas de favoritos). */
  drawTools: ToolId[];
  toolProfiles: { id: string; name: string; tools: ToolId[] }[];
  /** Configuração global partilhada de transformação, alinhamento e distribuição. */
  xform: XformCfg;
  /** Aplica fade automático em planos novos criados pelo painel Projeto quando ligado. */
  autoSceneFade: boolean;
}
export const DEF_MOB_DRAW: ToolId[] = ['select', 'pen', 'node', 'brush', 'eraser', 'rect', 'ellipse'];
export const DEF_DESK_DRAW: ToolId[] = ['select', 'pen', 'node', 'join', 'joint', 'brush', 'eraser', 'rect', 'ellipse'];
export const defaultDrawTools = (): ToolId[] => (typeof innerWidth === 'number' && innerWidth >= 900 ? [...DEF_DESK_DRAW] : [...DEF_MOB_DRAW]);
export const DEF: Settings = { modeLabels: true, lang: 'pt', theme: 'light', density: 'normal', ctl: finePointer() ? 32 : 40, iconSize: finePointer() ? 17 : 20, accent: '#70508e', quality: 'full', learn: true, favTools: ['select', 'pen', 'rect', 'node'], autoKey: false, interp: 'easeInOut', versionsMax: 12, autosave: 1500, stickyTool: false, gestures: true, previewScale: 1, touchLens: true, lensSize:112, lensSquare:false, lensSide:'left', scaleCenter: !finePointer(), dblTap: 'edit', pupView: 'near', pupCords: 'sel', pupLay: 'bar', pupDock: 'top', flexNew: FLEX_DEFAULT, drawTools: defaultDrawTools(), toolProfiles: [], xform: { ...DEF_XFORM }, autoSceneFade: false };
/** Depois de cada operação, a lista de camadas do plano fica na ordem da hierarquia. Só mexe na fila, nunca no que se vê. */
function neat(p: Project, shotId: string): Project {
  const sh = shotOf(p, shotId), l = sh && tidied(sh); if (!l) return p;
  return { ...p, scenes: p.scenes.map((sc) => (sc.shots.includes(sh) ? { ...sc, shots: sc.shots.map((q) => (q === sh ? { ...sh, objects: l } : q)) } : sc)) };
}
const loadSettings = (): Settings => {
  try {
    const j = JSON.parse(localStorage.getItem('va-settings') || '{}');
    const n = { ...DEF, ...j, xform: { ...DEF_XFORM, ...(j.xform || {}) } } as Settings;
    const valid = new Set<string>(['select','marquee','lasso','rect','ellipse','polygon','star','line','pen','brush','ink','eraser','node','joint','join','text','eyedrop','bone','ctrl','pivot','camera','hand']);
    if (!Array.isArray(n.drawTools) || !n.drawTools.every((x) => valid.has(x))) n.drawTools = defaultDrawTools();
    if (!Array.isArray(n.toolProfiles)) n.toolProfiles = [];
    return n;
  } catch { return { ...DEF, drawTools: defaultDrawTools(), xform: { ...DEF_XFORM } }; }
};

export interface ToolOpts { fill: string; stroke: string; strokeWidth: number; sides: number; points: number; brush: number; smoothing: number; fillOn: boolean }
export interface Onion { on: boolean; before: number; after: number; opB: number; opA: number; cB: string; cA: string; step: number }
export interface Snap { grid: boolean; size: number; show: boolean; guides: boolean; smart: boolean; rulers: boolean }
export interface Toast { id: number; msg: string; kind: 'info' | 'ok' | 'err' }
export type Panel = 'layers' | 'props' | 'rig' | 'proj' | 'audio';

export interface MenuItem { label: string; run: () => void; danger?: boolean; /** segunda linha, mais pequena */ hint?: string; icon?: string; on?: boolean; off?: boolean; /** linha de separação antes deste */ sep?: boolean }
export interface Menu { x: number; y: number; title?: string; items: MenuItem[] }
export interface S {
  /** edição de chave no palco: quadro da chave em edição */ keyEdit: { f: number } | null;
  parts: boolean; candidates: string[] | null; precision: boolean;
  screen: 'manager' | 'studio' | 'lab'; /** folha sobre o editor com os recursos que tinham aba própria até à RC13 */ sheet: 'acervo' | 'elenco' | 'seq' | /** ação a partir de um quadro */ 'from' | null; project: Project | null; shotId: string;
  sel: string[]; focus: string | null; tool: ToolId; toolOpts: ToolOpts; mode: Mode; prevMode: Mode;
  frame: number; playing: boolean; loopMode: 'once' | 'loop' | 'pingpong'; speed: number; range: [number, number] | null; playScope: 'shot' | 'all';
  /** RC9: revisão do episódio, pedida de propósito («Rever animação»). Só ela usa o enquadramento de exportação; acaba quando a reprodução para e devolve o âmbito anterior. Reproduzir nunca muda de vista sozinho. */ review: { scope: 'shot' | 'all' } | null;
  viewMode: 'edit' | 'camera'; view: { x: number; y: number; zoom: number; rot: number }; onion: Onion; snap: Snap;
  undo: Project[]; redo: Project[]; labels: string[]; dirty: boolean; lastSaved: number; saving: boolean;
  settings: Settings; panel: Panel; panelOpen: boolean; bottom: 'closed' | 'compact' | 'detail'; tlTab: 'layers' | 'curves' | 'info'; tlFilter: 'sel' | 'anim' | 'all'; zen: boolean;
  keySel: KeySel[]; clip: ClipKey[]; nodeSel: number[]; showRig: boolean; toasts: Toast[]; showSettings: boolean; dialog: string | null; dialogArg: any; tutorial: number; menu: Menu | null; frameClip: FrameClip | null; styleClip: StyleClip | null; /** a arrastar o pivô da peça escolhida */ pivotEdit: boolean; /** folha «Animar texto» aberta */ textFx: boolean; /** peça escolhida por baixo de outra: os gestos no palco são dela até a largar */ under: string | null;
  nodeSegment: {id:string;seg:number;t:number}|null;
  /** Simetria opcional na edição de nós ('none' | 'x' | 'y'). Nunca é imposta. */
  nodeSym: 'none' | 'x' | 'y';
  /** dobras: sítio proposto, puxar pela ponta, ajustar as articulações, e peças à espera de serem presas a uma parte */
  spot: Spot|null; rigPull: boolean; /** Unir partes: peça escolhida, união proposta e a ferramenta a que se volta */ join: { child: string|null; j: Join|null; back: ToolId }|null;
  /** Marionete: cordas com o nome de cada parte (Desenho e Rigging) e os grupos abertos nela */ puppet: boolean; puppetOpen: string[]; /** cards soltos que foram arrastados: lugar no palco, de 0 a 1 */ puppetSpots: Record<string, [number, number]>; /** parte de uma dobra que estava escolhida ao entrar em Nós: volta a estar ao sair */ nodeFrom: { part: string; host: string } | null;  rigAdjust: boolean; attach: string[]|null;
  penActive: boolean; penCount:number; penFuture:number; colorTarget:'stroke'|'fill'; perf: { render: number };
  /** Reprodução 1x terminou naturalmente: o próximo Play começa do início sem arrastar a timeline. */
  playEnded: boolean;
  /** Deslocamento temporário da câmara para simular parallax sem gravar chaves. */
  camOffset: [number, number] | null;
  /** Modo Desenho: mostra contornos «fantasma» das peças ocultas neste quadro para as selecionar/editar. */
  ghostFrame: boolean;
  /** Mostra os efeitos da cena também no palco de edição (além da reprodução/vista da câmara). */
  sceneFxEdit: boolean;
}
interface A {
  set: (p: Partial<S>) => void; toast: (msg: string, kind?: Toast['kind']) => void;
  mutate: (label: string, fn: (p: Project) => void) => void; begin: () => void; live: (fn: (p: Project) => void) => void; end: (label: string) => void;
  cancel: () => void; rebase: () => void; doUndo: () => void; doRedo: () => void; openProject: (p: Project) => Promise<void>; closeProject: () => Promise<void>;
  select: (ids: string[], add?: boolean) => void; setSettings: (p: Partial<Settings>) => void; saveNow: (label?: string) => Promise<void>; shot: () => Shot;
  setShot: (id: string) => void; setMode: (m: Mode) => void; backMode: () => void; setFrame: (f: number) => void; openDialog: (d: string | null, arg?: any) => void;
}
// Session-only metadata: restoring an edit must not leave nonexistent IDs selected.
const selectionBySnapshot=new WeakMap<Project,{shotId:string;sel:string[];focus:string|null}>();
function rememberSelection(s:S){
  if(s.project)selectionBySnapshot.set(s.project,{shotId:s.shotId,sel:s.sel,focus:s.focus});
}
function restoreSelection(p:Project,s:S){
  rememberSelection(s);
  const shotId=ensureShot(p,s.shotId),sh=shotOf(p,shotId),old=selectionBySnapshot.get(p);
  const ref=old?.shotId===shotId?old:s;
  const exists=(id:string)=>sh.objects.some(o=>o.id===id);
  return {shotId,sel:ref.sel.filter(exists),focus:ref.focus&&exists(ref.focus)?ref.focus:null,nodeSel:[],keySel:[],precision:false,spot:null,attach:null,join:null};
}
let base: Project | null = null;
let undoBase: Project | null = null;
let saveQueue=Promise.resolve();
// Selections and edit handles belong to the old shot, even during a cut.
export function shotCursor(shotId:string,frame=0):Partial<S>{
  return {shotId,frame,sel:[],focus:null,keySel:[],nodeSel:[],nodeSegment:null,precision:false,keyEdit:null,candidates:null,range:null,spot:null,rigAdjust:false,attach:null,join:null,puppetOpen:[],puppetSpots:{},nodeFrom:null,pivotEdit:false,under:null,playEnded:false};
}
export function togglePlayAction() {
  const s = useApp.getState(); if (!s.project) return;
  if (s.penActive) return s.toast(t('Termine o caminho primeiro.'));
  if (s.playing) { s.set({ playing: false }); return; }
  const p = s.project, fl = flatShots(p), cur = fl.find((x) => x.shot.id === s.shotId) ?? fl[0], total = fl.reduce((m, x) => m + x.shot.dur, 0);
  const sc = s.playScope === 'all', lo = s.range ? s.range[0] : 0, hi = s.range ? s.range[1] : (sc ? total - 1 : cur.shot.dur - 1);
  const curG = sc ? cur.start + s.frame : s.frame;
  if (s.playEnded || (s.loopMode === 'once' && curG >= hi) || curG < lo || curG > hi) {
    if (sc) { const flc = fl.find((x) => lo >= x.start && lo < x.end) ?? fl[0]; s.set({ frame: Math.max(0, lo - flc.start), shotId: flc.shot.id, playing: true, playEnded: false }); }
    else s.set({ frame: lo, playing: true, playEnded: false });
    return;
  }
  s.set({ playing: true, playEnded: false });
}

export function reviewEpisode(){
  const s=useApp.getState(),first=s.project?.scenes.flatMap(sc=>sc.shots)[0];
  if(!first)return;
  if(s.penActive)return s.toast('Termine o caminho primeiro.');
  s.set({...shotCursor(first.id),tool:'select',review:s.review??{scope:s.playScope},playScope:'all',playing:true,dialog:null,menu:null,panelOpen:docked()&&s.panelOpen,bottom:'compact'});
}
const ONION_DEF: Onion = { on: false, before: 2, after: 1, opB: 0.35, opA: 0.25, cB: '#ff3b30', cA: '#34c759', step: 1 };
/** Todos os modos e estados temporários que NÃO passam de um projeto para outro. */
export function freshSession(): Partial<S> {
  return {
    mode: 'draw', prevMode: 'draw', tool: 'select', sheet: null, puppet: false, puppetOpen: [], puppetSpots: {}, parts: false,
    precision: false, keyEdit: null, textFx: false, zen: false, onion: { ...ONION_DEF }, viewMode: 'edit',
    tlTab: 'layers', tlFilter: 'anim', panel: 'layers', bottom: 'compact', showRig: true, loopMode: 'loop',
    range: null, review: null, playEnded: false, camOffset: null, ghostFrame: false, sceneFxEdit: false, playing: false,
    pivotEdit: false, under: null, penActive: false, penCount: 0, penFuture: 0, frameClip: null, styleClip: null,
    keySel: [], clip: [], undo: [], redo: [], labels: [], rigAdjust: false, rigPull: false, attach: null,
    candidates: null, menu: null, nodeSel: [], nodeSegment: null, nodeSym: 'none', spot: null, join: null, nodeFrom: null,
    sel: [], focus: null, frame: 0,
  };
}
/** Auto Key nunca fica ligado nem pode ser ligado no modo Desenho. */
export function setAutoKeySafe(on: boolean) {
  const a = useApp.getState();
  if (on && a.mode === 'draw') { a.setSettings({ autoKey: false }); a.toast(t('Auto Key não está disponível no modo Desenho.')); return; }
  a.setSettings({ autoKey: !!on });
}

export const useApp = create<S & A>()((set, get) => ({
  keyEdit: null, parts: false, candidates:null, precision:false,
  screen: 'manager', sheet: null, project: null, shotId: '', sel: [], focus: null, tool: 'select',
  toolOpts: { fill: '#4f8cff', stroke: '#1a1a1a', strokeWidth: 3, sides: 5, points: 5, brush: 6, smoothing: 0, fillOn: true }, mode: 'draw', prevMode: 'draw',
  frame: 0, playing: false, loopMode: 'loop', speed: 1, range: null, playScope: 'shot', review: null, viewMode: 'edit', view: { x: 640, y: 360, zoom: 0.5, rot: 0 },
  onion: { on: false, before: 2, after: 1, opB: 0.35, opA: 0.25, cB: '#ff3b30', cA: '#34c759', step: 1 }, snap: { grid: false, size: 20, show: false, guides: true, smart: true, rulers: false },
  undo: [], redo: [], labels: [], dirty: false, lastSaved: 0, saving: false, settings: loadSettings(), panel: 'layers', panelOpen: false, bottom: 'compact', tlTab: 'layers', tlFilter: 'anim', zen: false,
  keySel: [], clip: [], frameClip: null, styleClip: null, pivotEdit: false, textFx: false, under: null, nodeSel: [], nodeSegment:null, nodeSym:'none', spot:null, join:null, puppet:false, puppetOpen:[], puppetSpots:{}, nodeFrom:null, rigPull:false, rigAdjust:false, attach:null, showRig: true, toasts: [], showSettings: false, dialog: null, dialogArg: null, tutorial: -1, menu: null, penActive: false, penCount:0, penFuture:0, colorTarget:"fill", perf: { render: 0 }, playEnded: false, camOffset: null, ghostFrame: false, sceneFxEdit: false,

  set: (p) => set(p as any),
  toast: (msg, kind = 'info') => { const id = Date.now() + Math.random(); set((s) => ({ toasts: [...s.toasts.slice(-3), { id, msg, kind }] })); setTimeout(() => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })), kind === 'err' ? 7000 : 2800); },
  shot: () => { const s = get(); return shotOf(s.project!, s.shotId); },
  mutate: (label, fn) => {
    const s = get(); if (!s.project) return;
    if(s.penActive)return s.toast('Termine o caminho primeiro.');
    rememberSelection(s);
    const next = neat(produce(s.project, (d) => { fn(d); }), s.shotId);
    if(next===s.project)return;
    set({ project: next, undo: [...s.undo.slice(-79), s.project], redo: [], labels: [...s.labels.slice(-79), label], dirty: true });
  },
  begin: () => { rememberSelection(get());base = get().project; undoBase = base; },
  rebase: () => { if (base) base = get().project; },
  live: (fn) => { if (!base) { base = get().project; undoBase = base; } if (base) set({ project: produce(base, (d) => { fn(d); }), dirty: true }); },
  end: (label) => {
    const s = get(); if (!base || !undoBase) { base = null; undoBase = null; return; }
    if (s.project !== undoBase) set({ undo: [...s.undo.slice(-79), undoBase], redo: [], labels: [...s.labels.slice(-79), label] });
    base = null; undoBase = null;
  },
  cancel: () => { if (undoBase) { set({ project: undoBase }); } base = null; undoBase = null; },
  doUndo: () => { const s = get(); if(s.penActive){dispatchEvent(new CustomEvent('va-pen',{detail:'undo'}));return;} if (!s.undo.length || !s.project) return; const p = s.undo[s.undo.length - 1]; set({ project: p, undo: s.undo.slice(0, -1), redo: [...s.redo, s.project], labels: s.labels.slice(0, -1), dirty: true, ...restoreSelection(p,s) }); },
  doRedo: () => { const s = get(); if(s.penActive){dispatchEvent(new CustomEvent('va-pen',{detail:'redo'}));return;} if (!s.redo.length || !s.project) return; const p = s.redo[s.redo.length - 1]; set({ project: p, redo: s.redo.slice(0, -1), undo: [...s.undo, s.project], dirty: true, ...restoreSelection(p,s) }); },
  openProject: async (p) => {
    await loadProjectAssets(p);
    const missing = await loadFonts(p);
    if (missing.length) get().toast(t('Fonte indisponível: {name}. Usando a fonte do sistema.', {name:missing.join(', ')}), 'err');
    for (const sh of p.scenes.flatMap((s) => s.shots)) { repairShapes(sh); const l = tidied(sh); if (l) sh.objects = l; } // filhos espalhados na fila voltam para junto da peça; a pintura não muda
    const first = p.scenes.flatMap((s) => s.shots)[0];
    setLang(get().settings.lang);
    base=undoBase=null;
    clearPreviewCache();
    const s0 = get();
    s0.setSettings({ autoKey: false, xform: { ...s0.settings.xform, keyId: '' } });
    set({ ...freshSession(), settings: { ...get().settings, autoKey: false }, project: p, screen: 'studio', ...shotCursor(first?.id??''), panelOpen:docked(), playScope:p.meta?.template==='ponto'?'all':'shot', dirty: false, view: { x: p.width / 2, y: p.height / 2, zoom: 0.5, rot: 0 }, lastSaved: Date.now() });
  },
  closeProject: async () => {
    if(get().penActive)return get().toast('Conclua ou cancele o caminho antes de sair.');
    const id=get().project?.id;
    if(get().saving)await saveQueue;
    if(get().project?.id!==id)return;
    if(get().dirty)await get().saveNow();
    if(get().dirty||get().project?.id!==id)return;
    clearPreviewCache();
    const s0 = get();
    s0.setSettings({ autoKey: false, xform: { ...s0.settings.xform, keyId: '' } });
    set({ ...freshSession(), settings: { ...get().settings, autoKey: false }, screen: 'manager', project: null });
  },
  select: (ids, add) => set((s) => ({ under: ids.length === 1 && ids[0] === s.under && !add ? s.under : null, sel: add ? [...new Set([...s.sel, ...ids])] : ids, nodeSel: [],nodeSegment:null,spot:null })),
  setSettings: (p) => { const n = { ...get().settings, ...p }; try { localStorage.setItem('va-settings', JSON.stringify(n)); } catch { /* sem armazenamento */ } if (p.lang) setLang(p.lang); set({ settings: n }); },
  saveNow: async (label) => {
    if(get().penActive)return get().toast('Conclua ou cancele o caminho antes de guardar.');
    const p = get().project; if (!p) return;
    set({ saving: true });
    // A large film can still be encoding its thumbnail when the next edit
    // arrives. Serialize writes and only mark the saved snapshot as clean.
    const job=saveQueue.then(async()=>{
      const bytes = await persistAssets(p);
      const thumb = await makeThumb(p);
      await saveProject(p, thumb, bytes);
      if (label) await addVersion(p, label, false); else if (Date.now() - lastVersion > 600000) { await addVersion(p, 'Automático', true, get().settings.versionsMax); lastVersion = Date.now(); }
      if(get().project===p)await clearRecovery(p.id);
      if(get().project===p)set({ dirty:false,lastSaved:Date.now() });
      if (label) get().toast('Projeto guardado — ponto de restauro «' + label + '» criado.', 'ok');
    }).catch((e:Error)=>get().toast('Erro ao guardar: '+e.message,'err'));
    saveQueue=job;await job;
    if(job===saveQueue)set({saving:false});
  },
  setShot: (id) => set({ ...shotCursor(id),playing:false }),
  setMode: (mode) => {
    const s=get();
    if(s.penActive) return s.toast('Termine o caminho primeiro.');
    if(mode==='draw'&&s.settings.autoKey) get().setSettings({autoKey:false});
    const panels:Record<Mode,Panel>={draw:'layers',rig:'rig',anim:'props',curves:'props',compose:'proj'};
    const curves=mode==='curves';
    set({mode,prevMode:mode===s.mode?s.prevMode:s.mode,parts:mode==='draw'&&s.mode!=='draw'?false:s.parts,panel:panels[mode],playing:false,panelOpen:docked()&&s.panelOpen||!curves && mode!=="anim" && mode!=="draw",
      bottom:curves?'detail':'compact',tlTab:curves?'curves':'layers',precision:false,keyEdit:null,
      candidates:null,menu:null,keySel:[],nodeSel:[],nodeSegment:null,spot:null,join:null,rigAdjust:false,attach:null,pivotEdit:false,under:null,tool:'select',showRig:mode==='rig'||s.showRig});
  },
  backMode: () => get().setMode(get().prevMode),
  setFrame: (f) => { const s = get(), sh = s.project ? shotOf(s.project, s.shotId) : null; if (sh) set({ frame: Math.max(0, Math.min(sh.dur - 1, Math.round(f))), playEnded: false }); },
  openDialog: (d, arg) => set({ dialog: d, dialogArg: arg ?? null }),
}));

// ───────────── quem se atualiza, e quando ─────────────
// Durante um gesto no palco o projeto muda a cada movimento. O palco acompanha-o; painéis e barras, que mostram o mesmo
// projeto em texto, chegam atualizar-se umas vezes por segundo e, sem falta, quando o dedo levanta. Antes, todo o editor
// (barras, ícones, painéis, linha do tempo) era refeito a cada movimento, e também ao aproximar ou deslocar a vista.
const gesture = { on: false }, listeners = new Set<() => void>(); let calm = useApp.getState(), calmTimer: ReturnType<typeof setTimeout> | null = null;
/** Quanto custa atualizar barras e painéis neste aparelho: na reprodução nunca levam mais de um décimo do tempo. */
let uiCost = 0;
function publish() { if (calmTimer) { clearTimeout(calmTimer); calmTimer = null; } const s = useApp.getState(); if (s === calm) return; calm = s; const t0 = performance.now(); listeners.forEach((f) => f()); if (s.playing) setTimeout(() => { uiCost = Math.min(80, performance.now() - t0); }, 0); }
export const stageBusy = () => gesture.on;
export function setStageBusy(on: boolean) { if (gesture.on === on) return; gesture.on = on; if (!on) publish(); }
useApp.subscribe((s, was) => {
  if (s.project !== was.project) publishProject(s.project);
  let now = false, later = false;
  for (const k in s) { const key = k as keyof S; if (s[key] === was[key] || key === 'view' || key === 'perf') continue; if ((gesture.on && (key === 'project' || key === 'dirty')) || (key === 'frame' && s.playing && was.playing)) later = true; else { now = true; break; } }
  if (now) publish(); else if (later && !calmTimer) calmTimer = setTimeout(publish, s.playing ? Math.max(160, uiCost * 9) : 180);
});
const listen = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; }, snapshot = () => calm;
/** Estado para painéis e barras. Não traz a vista em dia: quem a usa lê `useApp((s) => s.view)`. */
export const useUI = () => useSyncExternalStore(listen, snapshot, snapshot);
/** Reprodução leve: o palco troca os quadros por fora do React (ver Canvas). Fora disso, na vista da câmara e com efeitos de cena, desenha-se como sempre. */
export const lightPlay = (s: S) => { if (!s.playing || s.review || s.viewMode !== 'edit' || s.sceneFxEdit || !s.project) return false; const sh = shotOf(s.project, s.shotId) as any; return !sh?.sceneFx && !sh?.camIris; };
let heldFrame = 0, heldShot = '';
const stageFrame = (s: S) => { if (!lightPlay(s) || heldShot !== s.shotId) { heldFrame = s.frame; heldShot = s.shotId; } return heldFrame; };
/** Só o que o palco desenha: avisos, gravação e histórico não o voltam a desenhar. */
export const useStage = () => useApp(useShallow((s) => { const { toasts: _t, undo: _u, redo: _r, labels: _l, saving: _s, lastSaved: _a, dirty: _d, perf: _p, menu: _m, dialog: _g, dialogArg: _h, showSettings: _w, tutorial: _o, panel: _n, panelOpen: _b, bottom: _c, tlTab: _e, tlFilter: _f, keySel: _k, clip: _i, ...rest } = s; rest.frame = stageFrame(s); return rest; }));

let lastVersion = 0;
const ensureShot = (p: Project, id: string) => (p.scenes.some((s) => s.shots.some((x) => x.id === id)) ? id : p.scenes.flatMap((s) => s.shots)[0]?.id ?? '');

export async function makeThumb(p: Project, assets=assetURL): Promise<string | undefined> {
  try {
    if (typeof document === 'undefined') return undefined;
    const scale=768/Math.max(p.width,p.height);
    const w=Math.max(1,Math.round(p.width*scale)),h=Math.max(1,Math.round(p.height*scale));
    const first=p.scenes.flatMap(sc=>sc.shots).find(sh=>sh.objects.length);
    // «O salto» mostra a pose inicial: a miniatura do projeto também não antecipa a ação.
    const still=p.meta?.template==='fox-jump';
    let frame=0;
    for(const sh of p.scenes.flatMap(sc=>sc.shots)){if(sh===first){frame+=still?0:Math.min(Math.floor(sh.dur/2),Math.round(p.fps*1.5));break}frame+=sh.dur}
    const svg = frameSVG(p, first?frame:0, { quality: 'full', assets, transitions: false, outW: w, outH: h });
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    const img = new Image();
    await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error('thumb')); img.src = url; }).finally(()=>URL.revokeObjectURL(url));
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d')!.drawImage(img, 0, 0, w, h);
    return cv.toDataURL('image/webp', .94);
  } catch { return undefined; }
}

// auto-guardar (recuperação) após alterações
let timer: any = null;
let inited = false;
export function initPersistence() {
  if (inited) return; inited = true;
  useApp.subscribe((s, prev) => {
    if (s.screen === 'manager' || !s.project || (s.project === prev.project && s.penActive===prev.penActive)) return;
    clearTimeout(timer);
    timer = setTimeout(() => { const p = useApp.getState().project; if (p && useApp.getState().dirty) saveRecovery(useApp.getState().penActive&&undoBase?undoBase:p).catch(() => {}); }, s.settings.autosave);
  });
  window.addEventListener('beforeunload', () => { const p = useApp.getState().project; if (p && useApp.getState().dirty) saveRecovery(useApp.getState().penActive&&undoBase?undoBase:p).catch(() => {}); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { const st = useApp.getState(); if (st.project && st.dirty) saveRecovery(st.penActive&&undoBase?undoBase:st.project).catch(() => {}); } });
}
