import { labRootOf } from '../lab/sync';
import { memo, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { canAutoKey, isDrawSafe, lightPlay, setStageBusy, useApp, useStage, type Settings } from '../core/store';
import { previewShot, evalShot, flatShots, newObj, isTemporallyVisible } from '../engine/scene';
import { contentSVG } from '../engine/render';
import { ensureCamIris, irisNodeMatrix, irisPathD } from '../engine/sfx';
import { FrameDom } from './frameDom';
import { dragNodes, restVector, seenAt } from '../core/shown';
import { NODE_NEAR, NodeOverlay, nodeGap, nodeReach } from './nodeStage';
import { pickGrip, SelectionFrame, selectionGrips, type Grip } from './selection';
import { BarCord, PuppetBar } from './PuppetBar';
import { PuppetPad, type PadCtl } from './PuppetPad';
import { PuppetSheet } from './PuppetSheet';
import { PuppetFocus } from './puppetFocus';
import { PuppetReel, type ReelLine } from './PuppetReel';
import { setBarSide } from './stageInfo';
import { assetURL } from '../io/assets';
import { shapeToPath, pathD,mstr, I, ap, apv, stabilize, fitPoints, inv, localMat, mkPath, moveHandle, mul, node, pointInPoly, recenterPath, rdp, reversePath, setNodeType, decompose } from '../engine/geom';
import { localBox, corners, worldAABB, unionBox, type Box } from '../engine/bounds';
import { addObj, deleteObjs, freshName, objOf, pathOf, setPivot, setPath, setProp, shotOf, topLevel, toPath } from '../core/ops';
import { applyHandleDragSym, applyNodeDragSym, applySplitSegSym, pathAxis } from '../core/nodeSym';
import { bendProblem, hasJoints, hostOf, isBend, isPin, linked, moveAnchor, moveJoint, partOf, partUnder, pinned, pivotOf, pullTip, rigRoot, spotAt, tipOf } from '../core/joints';
import { evenScale, pieceOf } from '../core/join';
import { patchesOf, patchOf, unionOf, type Pt as XY } from '../core/shapes';
import { PivotMark } from './PivotMark';
import { centerPivot, scaleAt, scaleCentered, looseGroupPivot } from '../core/scale';
import { hollowAt, stackAt } from '../core/layers';
import { AngleTag, handleReach, JoinOverlay, nearestHandle, rigHandles, RigOverlay, Rivets, SpotOverlay, type Handle } from './rigStage';
import { layTags, placeTags, puppetItems, PuppetOptions, puppetParts, PuppetStrings, PuppetTags, spotOf, type PupItem, type PupPart, type PupTag } from './Puppet';
import { Ic } from './Icons';
import { DesignGuides } from '../design/DesignUI';
import { continuable, DRAWING, gripsOf, ownBox, recenter, stretch, StretchOverlay, stretchy } from './stretch';
import { attachTo, joinPick, makeBend } from './RigBar';
import { askName } from './naming';
import type { Evald, Obj, PathData, R, Shot } from '../core/types';
import { t } from '../i18n';
import { clamp, deg } from '../core/util';
import { editable, nodeTarget, segmentTarget } from './stageTargets';

type Pt = { x: number; y: number };
const HS = 11; // tamanho de alças em px de ecrã
/** O que interessa de um evento de ponteiro, para o poder tratar só no quadro seguinte. */
type Ptr = Pick<React.PointerEvent, 'pointerId' | 'clientX' | 'clientY' | 'pointerType' | 'shiftKey' | 'altKey' | 'pressure' | 'target'>;
/** Gestos que redesenham o projeto ou a vista: vários movimentos no mesmo quadro contam como um só. */
const PER_FRAME = new Set(['pinch', 'pan', 'move', 'rotate', 'scale', 'msc', 'mrot', 'bend', 'pull', 'rigmove', 'pupscale', 'pupcard', 'node', 'extend', 'guide', 'joinpt', 'bonerot', 'bone', 'camdrag', 'create', 'marquee']);
/** Destes, os que mexem numa peça: enquanto duram, as alças e as barras saem da frente. */
const EDITS = new Set(['move', 'rotate', 'scale', 'msc', 'mrot', 'bend', 'pull', 'rigmove', 'pupscale', 'pupcard', 'node', 'extend', 'bonerot', 'bone', 'camdrag', 'create']);
/** Só começam depois de o dedo andar mesmo: um toque que treme não muda o desenho. */
const STEADY = new Set(['rotate', 'scale', 'msc', 'mrot', 'pupscale', 'bonerot']);

// Sample the transformed stage, never the lens itself. Screen units keep the
// reticle away from the finger even when the drawing is rotated or zoomed.
function TouchLens({ at, finger, size, target }: { at: Pt; finger: Pt; size: { w: number; h: number }; target: string }) {
  const prefs=useApp(a=>a.settings), away=useRef(false); const r = Math.min(prefs.lensSize/2,(size.w-14)/4.2,(size.h-16)/3.1);
  if (r < 23) return null;
  // Lugar fixo: o canto de cima escolhido nas preferências. Só passa para o outro lado quando ia tapar o ponto ou o dedo, e
  // só volta depois de eles se afastarem bem; assim não salta de canto em canto a meio do gesto.
  const edge=r+8, home=prefs.lensSide==='right'?size.w-edge:edge, other=size.w-home, near=Math.min(Math.hypot(at.x-home,at.y-edge),Math.hypot(finger.x-home,finger.y-edge));
  away.current = away.current ? near < r+84 : near < r+34;
  const x=away.current?other:home, y=edge, shape={x:-r,y:-r,width:r*2,height:r*2,rx:prefs.lensSquare?12:r};
  return <g data-touch-lens="" data-side={x<size.w/2?'left':'right'} pointerEvents="none" aria-hidden="true" transform={`translate(${x} ${y})`}>
    <clipPath id={target + '-clip'}><rect {...shape}/></clipPath>
    <rect {...shape} fill="var(--canvas)"/>
    <g clipPath={`url(#${target}-clip)`}>
      <use href={'#' + target} transform={`scale(2.3) translate(${-at.x} ${-at.y})`}/>
      {/* véu: o papel branco ampliado encandeava, sobretudo nos temas escuros */}
      <rect {...shape} className="lensVeil"/>
    </g>
    <rect {...shape} className="lensRim" fill="none" strokeWidth="3.5"/>
    <rect {...shape} fill="none" stroke="var(--accent)" strokeWidth="1.6"/>
    {[3.4, 1.5].map(w => <path key={w} d="M-19 0h12 M7 0h12 M0 -19v12 M0 7v12" strokeWidth={w} stroke={w > 2 ? '#fff' : '#16171c'} strokeOpacity={w > 2 ? .55 : .95} strokeLinecap="round"/>)}
    <circle r="1.9" fill="#e0342b"/>
  </g>;
}

const NATIVE = new Set(['rect', 'ellipse', 'polygon', 'star']);
const nativeSeen = new WeakMap<R, R>();
/** Vista Bézier de uma forma nativa, só para mostrar os nós (o projeto não muda). */
function nativeAsPath(r: R): R { let v = nativeSeen.get(r); if (!v) nativeSeen.set(r, (v = { ...r, o: { ...r.o, type: 'path', d: { ...r.o.d, path: shapeToPath(r.o.type, r.p) } }, p: { ...r.p, shape: undefined }, def: undefined } as unknown as R)); return v; }
const FINGER = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
/** Régua da Marionete. Recebe as mãos do palco por referência: não se refaz a cada movimento do dedo. */
const Deck = memo(function Deck({ hands, parts, set, held, back, idle, phone, keyedIds }: { hands: React.RefObject<any>; parts: PupPart[]; set: Settings; held?: string; back?: boolean; /** a reproduzir: guarda o lugar, sem se ver */ idle?: boolean; /** RC10: coluna do telemóvel, com «Sair» à vista */ phone?: boolean; keyedIds?: Set<string> }) {
  const a = useApp.getState();
  return <PuppetBar fixed={phone} idle={idle} items={parts} keyedIds={keyedIds} dock={set.pupDock ?? 'top'} held={held} onDock={(d) => a.setSettings({ pupDock: d })} grips={() => []} angle={(id) => hands.current.angle(id)} onPick={(id) => a.select([id])} onNudge={(id, by) => hands.current.nudge(id, by)}
    before={phone ? <button type="button" className="puppetSwitch pupExit" aria-label={t('Sair da Marionete')} title={t('Sair da Marionete')} onClick={() => a.set({ puppet: false, puppetOpen: [], ...(back ? { focus: null } : {}) })}><Ic n="close" s={17} /><span>{t('Sair')}</span></button> : back ? <button type="button" className="puppetSwitch pupBack" aria-label={t('Voltar à Composição')} title={t('Voltar à Composição')} onClick={() => a.set({ puppet: false, puppetOpen: [], focus: null })}><Ic n="left" s={18} /><span>{t('Voltar')}</span></button> : <button type="button" className="puppetSwitch" aria-pressed="true" aria-label={t('Marionete')} title={t('Desligar a Marionete')} onClick={() => a.set({ puppet: false, puppetOpen: [] })}><Ic n="puppet" s={20} /></button>} options={phone ? null : <PuppetOptions compact set={set} onChange={a.setSettings} />}
    onPointerDown={(e) => hands.current.down(e)} onPointerMove={(e) => hands.current.move(e)} onPointerUp={(e) => hands.current.up(e)} />;
});

const poly = (pts: number[][]) => pts.map((q) => q.join(',')).join(' ');
/** Cantos do enquadramento, em unidades de cena. */
const camCorners = (c: { x: number; y: number; zoom: number; rotation: number }, W: number, H: number): number[][] => { const a = (c.rotation * Math.PI) / 180, q = Math.cos(a), n = Math.sin(a), w = W / c.zoom / 2, h = H / c.zoom / 2; return [[-w, -h], [w, -h], [w, h], [-w, h]].map(([x, y]) => [q * x - n * y + c.x, n * x + q * y + c.y]); };
export default function Canvas() {
  const S = useStage(), { focus: phone, slot } = useContext(PuppetFocus);
  const { project, shotId, frame, view, tool, sel, snap, onion, settings, mode, nodeSel, showRig, playing } = S;
  // RC9: reproduzir não muda de vista. Só a revisão pedida de propósito («Rever animação») usa o enquadramento de exportação.
  const reviewing=playing && !!S.review && !S.precision && !S.penActive;
  const viewMode=reviewing?'camera':S.viewMode;
  const wrap = useRef<HTMLDivElement>(null), sceneG = useRef<SVGGElement>(null), onionG = useRef<SVGGElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [fx, setFx] = useState<any>({}); // estado efémero de overlay: marquee, lasso, brush, guias inteligentes, gesto em curso (busy)
  const ptrs = useRef(new Map<number, Pt>());
  const G = useRef<any>(null);
  const penTouch = useRef<{previous:typeof project;dirty:boolean;pen:typeof G.current}|null>(null);
  const lastTap = useRef({ t: 0, x: 0, y: 0 });
  const lastSegment = useRef<{id:string;seg:number;t:number;x:number;y:number}|null>(null), lastSpot = useRef({ t: 0, x: 0, y: 0 }), told = useRef(false), toldCont = useRef(false);
  const stageId = useId();
  const [lens, setLens] = useState<{at:Pt;finger:Pt}|null>(null);
  const lensPointer = useRef<number | null>(null), lensOffset=useRef<Pt>({x:0,y:0});
  const hideLens = () => { lensPointer.current = null; setLens(null); };
  // Lugar do palco na página. Medido ao tocar e ao mudar de tamanho; lê-lo a cada conta obrigava o navegador a refazer o layout.
  const rect = useRef({ left: 0, top: 0, width: 800, height: 600 }), measureRect = () => { const b = wrap.current?.getBoundingClientRect(); if (b) rect.current = { left: b.left, top: b.top, width: b.width, height: b.height }; return rect.current; };
  const toScreen = (point:Pt) => {
    const v=app().view,b=rect.current,r=v.rot*Math.PI/180;
    const x=(point.x-v.x)*v.zoom,y=(point.y-v.y)*v.zoom;
    return {x:b.width/2+x*Math.cos(r)-y*Math.sin(r),y:b.height/2+x*Math.sin(r)+y*Math.cos(r)};
  };
  const follow = (e: Ptr) => {
    const b = rect.current;
    const finger={x:e.clientX-b.left,y:e.clientY-b.top};
    setLens({at:{x:finger.x+lensOffset.current.x,y:finger.y+lensOffset.current.y},finger});
  };
  const inspect = (e:Ptr,point?:Pt) => {
    if(e.pointerType!=='touch'||!settings.touchLens)return;
    const b=rect.current,f={x:e.clientX-b.left,y:e.clientY-b.top},q=point&&toScreen(point);
    lensOffset.current=q?{x:q.x-f.x,y:q.y-f.y}:{x:0,y:0};
    lensPointer.current=e.pointerId;follow(e);
  };
  const space = useRef(false);
  const shot = project ? shotOf(project, shotId) : null;
  const fps = project?.fps ?? 24, W = project?.width ?? 1280, H = project?.height ?? 720;
  // O palco mostra sempre a pose verdadeira, com qualquer ferramenta. Os nós de uma forma dobrada editam-se dobrados (core/shown.ts).
  // Modo Desenho respeita a visibilidade temporal do quadro (opacidade, revelação, efeitos), preservando as faixas.
  const ev: Evald | null = useMemo(() => (shot ? previewShot(shot, frame, fps) : null), [shot, frame, fps]);
  // Nós trabalha na forma inteira. A parte da dobra que estava escolhida fica guardada e volta a estar escolhida ao sair.
  useEffect(() => {
    if (!shot) return; const a = useApp.getState(), from = a.nodeFrom, o = sel.length === 1 ? objOf(shot, sel[0]) : null;
    if (tool === 'node') { if (o?.d.joint?.mode === 'skin') { const host = hostOf(shot, o).id; a.set({ sel: [host], nodeFrom: { part: o.id, host } }); } }
    else if (from) a.set({ nodeFrom: null, ...(o?.id === from.host && objOf(shot, from.part) ? { sel: [from.part] } : {}) });
    /* eslint-disable-next-line */
  }, [tool, sel]);
  const k = 1 / view.zoom;
  // Marionete: só no Desenho e no Rigging, com o palco parado. Na câmara, na reprodução e nas exportações não existe.
  // RC9: também na Animação. `pupReady` ignora a reprodução: a régua guarda o lugar (escondida) e o palco não muda de tamanho ao reproduzir.
  const pupReady = S.puppet && viewMode === 'edit' && !S.penActive && !S.zen && (mode === 'draw' || mode === 'rig' || mode === 'compose' || mode === 'anim') && !S.attach, pupOn = pupReady && !playing;
  // Durante um gesto as partes não mudam: a régua e os cards ficam quietos, e só a corda da parte mexida acompanha.
  // No telemóvel a Marionete usa sempre a régua: cards soltos à volta do desenho tapavam o personagem.
  const pupBar = phone || settings.pupLay !== 'loose', pupHeld = useRef<{ parts: PupPart[]; items: PupItem[] }>({ parts: [], items: [] });
  const pupParts = useMemo(() => (fx.busy && pupHeld.current.parts.length ? pupHeld.current.parts : (pupHeld.current.parts = pupReady && pupBar && shot ? puppetParts(shot, { focus: S.focus, sel, open: S.puppetOpen, rig: mode === 'rig' }) : [])), [pupReady, pupBar, shot, S.focus, sel, S.puppetOpen, mode, fx.busy]);
  const pupItems = useMemo(() => (fx.busy && pupHeld.current.items.length ? pupHeld.current.items : (pupHeld.current.items = pupOn && !pupBar && shot && ev ? puppetItems(shot, ev, { focus: S.focus, sel, open: S.puppetOpen, adjust: S.rigAdjust, rig: mode === 'rig' }) : [])), [pupOn, pupBar, shot, ev, S.focus, sel, S.puppetOpen, S.rigAdjust, mode, fx.busy]);
  const pupLast = useRef<PupTag[]>([]), reel = useRef<() => ReelLine[]>(() => []);
  // Onde se está a trabalhar (último toque no palco) e o card debaixo do mouse: decidem que cards e que seta aparecem.
  const [pupAt, setPupAt] = useState<[number, number] | null>(null), [pupHover, setPupHover] = useState<string | null>(null);
  const pupView = settings.pupView ?? 'near', pupCords = settings.pupCords ?? 'sel';
  const pupTap = (e: React.PointerEvent) => { if (!pupOn || pupBar || pupView !== 'near' || (e.target as Element).closest?.('.pupLayer,.pupPad')) return; const b = wrap.current?.getBoundingClientRect(); if (b) setPupAt([e.clientX - b.left, e.clientY - b.top]); };

  useLayoutEffect(() => { const el = wrap.current!; const fit = () => { measureRect(); setSize((q) => (q.w === el.clientWidth && q.h === el.clientHeight ? q : { w: el.clientWidth, h: el.clientHeight })); }, ro = new ResizeObserver(fit); ro.observe(el); fit(); return () => ro.disconnect(); }, []);
  // Uma barra que entra ou sai não empurra o desenho: escolher uma peça mostrava a barra de cores, o palco encolhia e a peça fugia
  // de baixo do dedo. Em mudanças maiores (abrir um painel) a vista volta a ajustar-se, se estava ajustada.
  const previous=useRef({size,rect:{...rect.current}}),auto=useRef<typeof view|null>(null);
  useLayoutEffect(()=>{
    const {size:old,rect:r0}=previous.current,r1={...measureRect()};
    previous.current={size,rect:r1};
    if(size===old||!size.w||!size.h)return;
    const fit=({w,h}:typeof size)=>Math.min(w/W,h/H)*.92;
    const a=useApp.getState(),v=a.view,whole=auto.current===v||(!v.rot&&v.x===W/2&&v.y===H/2&&Math.abs(v.zoom-fit(old))<1e-6);
    if(size.w===old.w&&Math.abs(size.h-old.h)<=64){
      const dx=(r1.left+r1.width/2-r0.left-r0.width/2)/v.zoom,dy=(r1.top+r1.height/2-r0.top-r0.height/2)/v.zoom,q=-v.rot*Math.PI/180,c=Math.cos(q),n=Math.sin(q),next={...v,x:v.x+dx*c-dy*n,y:v.y+dx*n+dy*c},top=size.h/2-next.y*v.zoom;
      if(!whole||(top>=0&&top+H*v.zoom<=size.h)){if(whole)auto.current=next;a.set({view:next});return;}
    }
    if(whole&&(v.zoom!==fit(size)||v.x!==W/2||v.y!==H/2))a.set({view:{...v,x:W/2,y:H/2,zoom:fit(size)}});
  },[size,W,H]);
  // transformações de vista
  // An episode uses the export framing, not the viewport left by the last edit.
  const vt = reviewing
    ? `translate(${size.w/2} ${size.h/2}) scale(${Math.min(size.w/W,size.h/H)*.98}) translate(${-W/2} ${-H/2})`
    : `translate(${size.w / 2} ${size.h / 2}) rotate(${view.rot}) scale(${view.zoom}) translate(${-view.x} ${-view.y})`;
  const toScene = useCallback((cx: number, cy: number): Pt => {
    const r = rect.current, v = useApp.getState().view;
    const dx = cx - r.left - r.width / 2, dy = cy - r.top - r.height / 2, a = (-v.rot * Math.PI) / 180;
    return { x: (dx * Math.cos(a) - dy * Math.sin(a)) / v.zoom + v.x, y: (dx * Math.sin(a) + dy * Math.cos(a)) / v.zoom + v.y };
  }, []);

  // ---------- conteúdo SVG ----------
  // Um só desenhador para todas as vistas: a edição (sem câmara), a vista da câmara e a revisão. A mesma composição da exportação.
  const film = useRef<FrameDom | null>(null); film.current ??= new FrameDom(); const firstOf = useRef(''), pace = useRef({ last: -1, late: 0, lite: false, told: false }), camBox = useRef<SVGPolygonElement>(null);
  const paint = (s: ReturnType<typeof useApp.getState>, cur?: Evald | null): boolean => {
    const layer = sceneG.current, P = s.project; if (!layer || !P) return false; const fl = flatShots(P), at = fl.find((x) => x.shot.id === s.shotId); if (!at) return false;
    const cam = s.viewMode === 'camera' || (s.playing && !!s.review), all = s.playing && s.playScope === 'all', base = { quality: s.settings.quality, assets: assetURL }, o = cam ? { ...base, exporting: true, transitions: true, nudge: s.camOffset, lite: s.playing && pace.current.lite } : { ...base, flat: true, solo: true, par: s.playing || s.sceneFxEdit, sfx: !s.penActive && (s.mode !== 'draw' || s.sceneFxEdit || s.playing), transitions: all };
    const whole = film.current!.draw(layer, P, at.start + s.frame, o, cur ?? undefined), nx = all && s.frame > at.shot.dur - P.fps * 0.7 ? fl[at.idx + 1] : undefined; if (nx && !film.current!.has(nx.shot.id)) film.current!.prepare(P, nx.shot, o);
    if (camBox.current && !cam) { const e = cur ?? previewShot(at.shot, s.frame, P.fps); camBox.current.setAttribute('points', poly(camCorners(e.cam, P.width, P.height))); } return whole;
  };
  useEffect(() => {
    const clear = () => { film.current?.clear(); firstOf.current = ''; const a = app(); if (a.project) a.set({ project: { ...a.project } }); };
    addEventListener('va-clear-cache', clear); return () => removeEventListener('va-clear-cache', clear);
  }, []);
  useLayoutEffect(() => {
    if (!sceneG.current || !ev) return; const s = app(), t0 = performance.now(), whole = paint(s, s.playing ? null : ev), ms = performance.now() - t0;
    // RC8: a primeira montagem de um plano (abrir, trocar de plano) é sempre a mais cara e não diz nada sobre a fluidez;
    // só as montagens seguintes contam para o aviso de lentidão.
    const sid = shot?.id ?? ''; if (whole && firstOf.current !== sid + viewMode) { firstOf.current = sid + viewMode; return; }
    if (whole && !s.playing && Math.abs(app().perf.render - ms) > 4) app().set({ perf: { render: +ms.toFixed(1) } });
    /* eslint-disable-next-line */
  }, [ev, project, viewMode, W, H, settings.quality, S.sceneFxEdit, S.camOffset, mode, playing, S.penActive]);
  // Reprodução: só o desenho muda de quadro para quadro. Refazer as pegas, as guias e o resto do palco 24 vezes por segundo custava mais do que o próprio desenho.
  // Se o aparelho perde quadros seguidos com efeitos de gravação, a reprodução dispensa os mais pesados até parar.
  useEffect(() => { if (!playing) return; const q = pace.current; q.last = -1; q.late = 0; q.lite = false; return useApp.subscribe((s, was) => { if (!(s.frame !== was.frame || s.shotId !== was.shotId) || !lightPlay(s)) return; if (s.shotId === was.shotId && s.frame > was.frame) q.late = Math.max(0, q.late + (s.frame - was.frame > 2 ? 1 : -1)); if (!q.lite && q.late > 7 && s.shot().cine?.looks.length && (s.viewMode === 'camera' || s.review)) { q.lite = true; if (!q.told) { q.told = true; s.toast(t('Reprodução aligeirada neste aparelho: halo e desfoque voltam ao parar e na exportação.')); } } paint(s); }); /* eslint-disable-next-line */ }, [playing]);
  const still = useRef(shot); if (!fx.busy) still.current = shot; // papel vegetal: os outros quadros não precisam de seguir o dedo
  const onionStr = useMemo(() => {
    const shot = still.current; if (!onion.on || playing || !shot || viewMode !== 'edit') return '';
    let s = '';
    for (let i = onion.before; i >= 1; i--) { const f = frame - i * onion.step; if (f >= 0) s += `<g opacity="${onion.opB * (1 - (i - 1) / (onion.before + 1))}">${contentSVG(previewShot(shot, f, fps), { W, H, quality: 'light', tint: onion.cB, ids: false, pre: `ob${i}_` })}</g>`; }
    for (let i = 1; i <= onion.after; i++) { const f = frame + i * onion.step; if (f < shot.dur) s += `<g opacity="${onion.opA * (1 - (i - 1) / (onion.after + 1))}">${contentSVG(previewShot(shot, f, fps), { W, H, quality: 'light', tint: onion.cA, ids: false, pre: `oa${i}_` })}</g>`; }
    return s;
  }, [onion, frame, still.current, playing, viewMode, fps, W, H]);
  useLayoutEffect(() => { if (onionG.current) onionG.current.innerHTML = onionStr; }, [onionStr]);

  // ---------- utilitários ----------
  const app = () => useApp.getState();
  const cur = () => { const a = app(); const sh = shotOf(a.project!, a.shotId); return { a, sh, ev: previewShot(sh, a.frame, a.project!.fps) }; };
  const parentM = (e: Evald, o: Obj) => (o.parent ? e.byId.get(o.parent)?.m ?? I : I);
  const autoKey = () => canAutoKey(app()); // no modo Desenho é sempre falso; na edição de chave grava sempre no quadro
  const noAnim = () => isDrawSafe(app());
  const drawWarnAt = useRef(0);
  const warnDrawLocked = (id?: string) => {
    const now = Date.now();
    if (now - drawWarnAt.current < 3200) return;
    drawWarnAt.current = now;
    const a = app(), name = id ? objOf(a.shot(), id)?.name : undefined;
    a.toast(name ? t('Modo Desenho: «{n}» já está animado — chaves preservadas. Use Animação para editar o movimento.', { n: name }) : t('Modo Desenho preserva animações existentes. Use Animação para editar o movimento.'));
  };
  const pick = (el: Element | null, deep: boolean, e: Evald, at?: Pt): string | null => {
    const g = el && (el as Element).closest?.('[data-id]'); let id = g?.getAttribute('data-id') ?? null;
    if (!id) return null;
    return rise(id, deep, e, at);
  };
  /** Do desenho tocado ao que se escolhe neste nível: o grupo, a parte articulada ou o próprio desenho. */
  const rise = (id: string, deep: boolean, e: Evald, at?: Pt): string | null => {
    const f = app().focus, hit = id;
    if (!deep) { let r = e.byId.get(id); while (r && r.o.parent !== f && r.o.parent && e.byId.get(r.o.parent)) r = e.byId.get(r.o.parent); id = r?.o.id ?? id; }
    // Num membro com dobras escolhe-se a parte tocada, não o membro inteiro: é ela que se quer mexer.
    if (at) {
      // No Rigging, nas ferramentas de rig e dentro de uma figura, o toque escolhe a parte articulada, mesmo que seja um grupo.
      const r = e.byId.get(hit), sh = app().shot(), part = partOf(sh, hit), figure = app().mode === 'rig' || ['joint', 'join'].includes(app().tool) || (!deep && !!f && !!part && rigRoot(sh, part.id)?.id === (rigRoot(sh, f)?.id ?? f)), solo = e.byId.get(id)?.o.type !== 'group';
      if (r?.skin && (solo || figure)) id = partUnder(r, at.x, at.y); else if (part && (deep ? figure : solo || figure)) id = part.id;
    }
    if (!editable(e,id)) return null;
    return id;
  };
  const within = (e: Evald, id: string, top: string) => { let r = e.byId.get(id); while (r) { if (r.o.id === top) return true; r = r.o.parent ? e.byId.get(r.o.parent) : undefined; } return false; };
  /** Forma sem preenchimento: conta a linha com folga; `inside`, também o interior vazio. Só ganha a um desenho pintado se estiver à frente dele. */
  const hollow = (e: Evald, p: Pt, touch: boolean, hit: string | null, inside: boolean, deep: boolean): string | null => {
    const reach = (touch ? 17 : 7) * k, f = app().focus, ok = (id: string) => !f || within(e, id, f), h = hollowAt(e, p.x, p.y, reach, inside && !hit, ok); if (!h) return null;
    if (hit) { const l = stackAt(e, p.x, p.y, reach), i = l.findIndex((u) => u.id === h.id), j = l.findIndex((u) => u.solid && within(e, u.id, hit)); if (!h.near || (j >= 0 && i > j)) return null; if (app().sel.includes(hit) && l[i].d > reach * 0.45) return null; }
    return rise(h.id, deep, e, p);
  };
  /** Lista do que está neste ponto, do mais à frente ao mais fundo, para escolher sem mover nem agrupar nada. */
  const chooseAt = (cx: number, cy: number, at?: Pt) => {
    const a = app(), { sh, ev: e } = cur(); measureRect(); const p = at ?? toScene(cx, cy), l = stackAt(e, p.x, p.y, 10 * k), seen = new Set<string>(), items: any[] = [];
    const put = (id: string, i: number, holder?: string) => {
      if (seen.has(id) || items.length > 13) return; seen.add(id); const o = objOf(sh, id)!; if (!editable(e, id)) return;
      items.push({ label: o.name, icon: ({ group: 'folder', path: 'pen', image: 'film' } as Record<string, string>)[o.type] ?? o.type, on: a.sel.length === 1 && a.sel[0] === id, hint: holder ? t('dentro de «{n}»', { n: holder }) : i ? t('por baixo') : t('à frente'),
        run: () => { const covered = i > 0 && l.slice(0, i).some((u) => !within(e, u.id, id)), par = o.parent ? objOf(sh, o.parent) : undefined; app().set({ tool: 'select', focus: holder && par?.type === 'group' ? par.id : a.focus, precision: false }); app().select([id]); app().set({ under: covered ? id : null }); if (covered) app().toast(t('«{n}» escolhido por baixo: arraste em cima dele à vontade.', { n: o.name })); } });
    };
    l.forEach((u, i) => { const top = rise(u.id, false, e, p); if (top) put(top, i); if (top !== u.id) put(rise(u.id, true, e, p) ?? u.id, i, top ? objOf(sh, top)?.name : undefined); });
    if (!items.length) return a.toast(t('Não há nenhum objeto neste ponto.'));
    a.set({ menu: { x: cx, y: cy, title: t('Objetos neste ponto'), items } });
  };
  useEffect(() => {
    const f = () => { const a = app(), { ev: e } = cur(), b = measureRect(), l = lastTap.current, r = a.sel.length === 1 ? e.byId.get(a.sel[0]) : undefined, inside = l.x > b.left && l.x < b.left + b.width && l.y > b.top && l.y < b.top + b.height, q = inside ? toScene(l.x, l.y) : null;
      // O último toque só serve se foi mesmo em cima da peça escolhida; senão, o centro dela.
      if (q && (!r || stackAt(e, q.x, q.y, 10 * k).some((u) => within(e, u.id, r.o.id)))) return chooseAt(l.x, l.y, q);
      const w = r && worldAABB(r); if (!w) return; const c = { x: (w.x0 + w.x1) / 2, y: (w.y0 + w.y1) / 2 }, s = toScreen(c); chooseAt(b.left + s.x, b.top + s.y, c); };
    addEventListener('va-under', f); return () => removeEventListener('va-under', f);
  });
  /** Ponto que a lupa segue: a ponta da parte que está a girar ou o pivô, onde eles estão mesmo, e não onde o dedo os deixaria. */
  const lensAim = (): Pt | null => { const g = G.current, id = g && (g.type === 'rigmove' || ['bend', 'pull'].includes(g.type)) ? g.id : null, r = id && ev ? ev.byId.get(id) : null; if (!r || !shot) return null; const q = g.type === 'rigmove' ? pivotOf(r) : tipOf(shot, ev!, r.o) ?? pivotOf(r); return toScreen({ x: q[0], y: q[1] }); };
  /** Membro da peça selecionada e os seus pontos no palco. */
  const rigNow = (e: Evald) => { const a = app(), sh = a.shot(), part = a.sel.length === 1 ? partOf(sh, a.sel[0]) : null, root = part && part.id === a.sel[0] ? rigRoot(sh, part.id) : null; return root && editable(e, root.id) ? { root, hs: rigHandles(sh, e, part!, a.rigAdjust) } : null; };
  const inFocus = (r: R) => r.o.parent === app().focus || (app().mode === 'rig');
  const snapDelta = (d: Pt, selBox: Box | null, others: Box[]): { d: Pt; lines: { x?: number; y?: number }[] } => {
    const { snap: sn, view: v, project: pr, shotId: sid } = app(); const lines: { x?: number; y?: number }[] = [];
    if (!selBox) return { d, lines };
    const th = Math.min(7, Math.hypot(d.x, d.y) * v.zoom * 0.15) / v.zoom; const b = // num movimento pequeno o ímã quase não puxa: a peça anda só o que o dedo andou
      { x0: selBox.x0 + d.x, x1: selBox.x1 + d.x, y0: selBox.y0 + d.y, y1: selBox.y1 + d.y };
    const xs = [b.x0, (b.x0 + b.x1) / 2, b.x1], ys = [b.y0, (b.y0 + b.y1) / 2, b.y1];
    const tx: number[] = [], ty: number[] = [];
    if (sn.smart) { tx.push(0, pr!.width / 2, pr!.width); ty.push(0, pr!.height / 2, pr!.height); for (const o of others) { tx.push(o.x0, (o.x0 + o.x1) / 2, o.x1); ty.push(o.y0, (o.y0 + o.y1) / 2, o.y1); } }
    if (sn.guides) for (const g of shotOf(pr!, sid).guides) (g.axis === 'v' ? tx : ty).push(g.pos);
    let bx = th, by = th, ax = 0, ay = 0;
    for (const x of xs) for (const t2 of tx) if (Math.abs(x - t2) < bx) { bx = Math.abs(x - t2); ax = t2 - x; lines[0] = { x: t2 }; }
    for (const y of ys) for (const t2 of ty) if (Math.abs(y - t2) < by) { by = Math.abs(y - t2); ay = t2 - y; lines[1] = { y: t2 }; }
    let nd = { x: d.x + (bx < th ? ax : 0), y: d.y + (by < th ? ay : 0) };
    if (sn.grid) { if (bx >= th) nd.x = Math.round((selBox.x0 + d.x) / sn.size) * sn.size - selBox.x0; if (by >= th) nd.y = Math.round((selBox.y0 + d.y) / sn.size) * sn.size - selBox.y0; }
    return { d: nd, lines: lines.filter(Boolean) };
  };
  const selBoxOf = (e: Evald, ids: string[]) => ids.reduce<Box | null>((b, id) => { const r = e.byId.get(id); return r ? unionBox(b, worldAABB(r)) : b; }, null);

  const anchors=useRef<any[]>([]), future=useRef<any[]>([]), selection=useRef<any>(null);
  const [panning,setPanning]=useState(false), padFrom = useRef<Evald | null>(null);
  const finishPen = useCallback((closed: boolean, cancel = false) => {
    const g = G.current; if (!g || g.type !== 'pen') return;
    const a = app(); if(closed && g.nodes<3)return;
    const dirty=anchors.current[0]?.dirty??a.dirty;anchors.current=[];future.current=[];a.set({penCount:0,penFuture:0});
    if (cancel || g.nodes < 2) { a.cancel(); G.current = null; a.set({ penActive: false,dirty }); return; }
    a.live((p) => {
      const sh = shotOf(p, a.shotId), o = objOf(sh, g.id)!; const pd: PathData = o.d.path;
      pd.closed = closed;
      // Linha continuada a partir de uma ponta: mantém a cor e a espessura que já tinha.
      if(g.keep){if(closed){o.d.paint={k:a.toolOpts.fillOn?'solid':'none'};o.p.fill=a.toolOpts.fill;}recenter(sh,g.id);return;}
      const {fill,stroke,strokeWidth,fillOn}=a.toolOpts;
      Object.assign(o.p,{fill,stroke,strokeWidth});
      o.d.paint={k:closed&&fillOn?'solid':'none'};
      const { path, cx, cy } = recenterPath(pd); const d = apv(localMat({ ...o.p, px: 0, py: 0 }), cx, cy);
      o.d.path = path; o.p.x += d[0]; o.p.y += d[1];
    });
    a.end('Caneta (caminho)'); a.select([g.id]); G.current = null; setFx({}); a.set({ penActive: false, tool: a.tool, precision:false });
  }, []);
  useEffect(() => {
    const f = (e: Event) => {
      const cmd=(e as CustomEvent).detail, a=app(), past=anchors.current,next=future.current;
      if(cmd!=='undo'&&cmd!=='redo')return finishPen(cmd==='close',cmd==='cancel');
      if(G.current?.type!=='pen'||G.current.drag)return;
      if(cmd==='undo'&&past.length>1)next.push(past.pop());else if(cmd==='redo'&&next.length)past.push(next.pop());else return;
      const state=past[past.length-1];G.current={...state.g};lastTap.current.t=0;setFx({});
      a.set({project:state.project,dirty:state.dirty,penCount:past.length-1,penFuture:next.length});a.rebase();
    };
    addEventListener('va-pen', f); return () => removeEventListener('va-pen', f);
  }, [finishPen]);
  useEffect(() => { if (tool !== 'pen' && G.current?.type === 'pen') finishPen(false); }, [tool, finishPen]);

  // ---------- criação de formas ----------
  const startCreate = (p: Pt) => {
    const a = app(), { sh, ev: e } = cur(); const to = a.toolOpts; const parent = a.focus && objOf(sh, a.focus) ? a.focus : null;
    const pm = parent ? e.byId.get(parent)!.m : I, lp = ap(inv(pm), p.x, p.y);
    const type = tool as 'rect' | 'ellipse' | 'polygon' | 'star' | 'line';
    const o = type === 'line' ? newObj('path', 'Linha', { x: lp[0], y: lp[1], fill: 'none', stroke: to.stroke, strokeWidth: Math.max(1, to.strokeWidth) }, { path: mkPath([[0, 0], [140, 0]]), paint: { k: 'none' } }, parent)
      : newObj(type, { rect: 'Retângulo', ellipse: 'Elipse', polygon: 'Polígono', star: 'Estrela' }[type], { x: lp[0], y: lp[1], fill: to.fill, stroke: to.stroke, strokeWidth: to.strokeWidth, sides: to.sides, points: to.points, w: 1, h: 1, rx: 1, ry: 1, radius: 1 }, to.fillOn ? {} : { paint: { k: 'none' } }, parent);
    o.name = freshName(sh, o.name);
    a.begin(); a.live((pr) => { addObj(shotOf(pr, a.shotId), o); }); a.rebase();
    G.current = { type: 'create', id: o.id, p0: p, kind: type, pm };
  };
  const updateCreate = (p: Pt, shift: boolean) => {
    const g = G.current, a = app();
    let { x: dx, y: dy } = { x: p.x - g.p0.x, y: p.y - g.p0.y };
    if (a.snap.grid) { dx = Math.round((g.p0.x + dx) / a.snap.size) * a.snap.size - g.p0.x; dy = Math.round((g.p0.y + dy) / a.snap.size) * a.snap.size - g.p0.y; }
    a.live((pr) => {
      const o = objOf(shotOf(pr, a.shotId), g.id)!, ld = apv(inv(g.pm), dx, dy), s0 = ap(inv(g.pm), g.p0.x, g.p0.y);
      if (g.kind === 'rect') { let w = Math.abs(ld[0]) , h = Math.abs(ld[1]); if (shift) w = h = Math.max(w, h); o.p.w = Math.max(1, w); o.p.h = Math.max(1, h); o.p.x = s0[0] + (ld[0] < 0 ? -w : w) / 2; o.p.y = s0[1] + (ld[1] < 0 ? -h : h) / 2; }
      else if (g.kind === 'ellipse') { let w = Math.abs(ld[0]), h = Math.abs(ld[1]); if (shift) w = h = Math.max(w, h); o.p.rx = Math.max(1, w / 2); o.p.ry = Math.max(1, h / 2); o.p.x = s0[0] + (ld[0] < 0 ? -w : w) / 2; o.p.y = s0[1] + (ld[1] < 0 ? -h : h) / 2; }
      else if (g.kind === 'line') { o.d.path = mkPath([[0, 0], [ld[0], ld[1]]]); }
      else { o.p.radius = Math.max(2, Math.hypot(ld[0], ld[1])); o.p.rotation = 0; }
    });
  };
  const endCreate = () => {
    const g = G.current, a = app(); const o = objOf(a.shot(), g.id);
    const tiny = o && ((o.type === 'rect' && o.p.w < 3 && o.p.h < 3) || (o.type === 'ellipse' && o.p.rx < 2) || ((o.type === 'polygon' || o.type === 'star') && o.p.radius < 3));
    if (tiny && o) { // toque simples: cria forma com tamanho por omissão
      a.live((pr) => { const x = objOf(shotOf(pr, a.shotId), g.id)!; if (x.type === 'rect') { x.p.w = 120; x.p.h = 80; } else if (x.type === 'ellipse') { x.p.rx = 60; x.p.ry = 45; } else x.p.radius = 60; });
    }
    // `live` parte sempre da base: sem a atualizar aqui, a linha voltava ao tamanho inicial ao soltar.
    if (o?.type === 'path') a.rebase();
    if (o?.type === 'path') a.live((pr) => { const x = objOf(shotOf(pr, a.shotId), g.id)!; const { path, cx, cy } = recenterPath(x.d.path); x.d.path = path; const d = apv(localMat({ ...x.p, px: 0, py: 0 }), cx, cy); x.p.x += d[0]; x.p.y += d[1]; });
    a.end('Criar ' + (o?.name ?? 'forma')); a.select([g.id]); G.current = null;
    if (!a.settings.stickyTool) a.set({ tool: 'select' });
  };

  // ---------- eventos ----------
  // A pinch starts with a regular pointerdown. Until the first finger lifts,
  // the pen anchor is provisional; roll back just that anchor, not the path.
  const restorePen = () => {
    const before=penTouch.current;
    if(!before)return;
    const a=app();penTouch.current=null;
    if(!before.pen)a.cancel();
    G.current=before.pen;
    a.set({project:before.previous,dirty:before.dirty,penActive:!!before.pen});
    if(before.pen)a.rebase();
    lastTap.current.t=0;setFx({});
  };
  const down = (e: React.PointerEvent) => {
    if (!project || !shot || !ev || (e.button!==0&&e.button!==1)) return;
    if (reviewing) { S.set({playing:false}); return; }
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); flush(); measureRect();
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    app().set({ menu: null });
    const a = app();
    if(ptrs.current.size===1)selection.current={sel:a.sel,nodeSel:a.nodeSel,nodeSegment:a.nodeSegment,focus:a.focus,tool:a.tool,precision:a.precision,dirty:a.dirty};
    if (ptrs.current.size === 2) { // gesto de dois dedos: zoom/rotação/pan
      restorePen();setFx({});a.set(selection.current);setPanning(false);
      hideLens(); lastTap.current.t = 0; lastSegment.current=null;
      if(G.current?.type==='pan'&&G.current.pen)G.current=G.current.pen;
      if (G.current && G.current.type !== 'pinch' && G.current.type!=='pen') { idle(); a.cancel(); a.set({dirty:selection.current.dirty}); G.current = null; }
      const [p1, p2] = [...ptrs.current.values()];
      const c = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
      G.current = { ...(G.current?.type === 'pen' ? { pen: G.current } : {}), type: 'pinch', d0: Math.hypot(p2.x - p1.x, p2.y - p1.y), a0: Math.atan2(p2.y - p1.y, p2.x - p1.x), v0: { ...a.view }, s0: toScene(c.x, c.y) };
      return;
    }
    if (ptrs.current.size > 2) return;
    const p = toScene(e.clientX, e.clientY);
    const tg = e.target as Element;
    let h = tg.closest('[data-h]')?.getAttribute('data-h') ?? '';
    if (e.button === 1 || space.current || a.tool === 'hand') { e.preventDefault();setPanning(true);G.current = { pen:G.current?.type==='pen'?G.current:null,type: 'pan', sx: e.clientX, sy: e.clientY, v0: { ...a.view } }; return; }
    if (a.viewMode === 'camera') { G.current = { type: 'pan', sx: e.clientX, sy: e.clientY, v0: { ...a.view } }; return; }
    if ((tg as any).dataset?.ruler) { const axis = (tg as any).dataset.ruler as 'h' | 'v'; const gid = 'g' + Date.now(); a.begin(); a.live((pr) => { shotOf(pr, a.shotId).guides.push({ id: gid, axis, pos: axis === 'h' ? p.y : p.x }); }); G.current = { type: 'guide', gid, axis }; return; }
    if ((tg as any).dataset?.guide) { a.begin(); G.current = { type: 'guide', gid: (tg as any).dataset.guide, axis: (tg as any).dataset.axis }; return; }
    const touch = e.pointerType === 'touch';
    if (h.startsWith('pup') && !a.penActive) {
      const again = performance.now() - lastTap.current.t < 330 && Math.hypot(e.clientX - lastTap.current.x, e.clientY - lastTap.current.y) < 24, [kind, id] = h.split(':'); lastTap.current = { t: performance.now(), x: e.clientX, y: e.clientY };
      if (kind === 'pupcard') { const g = pupLast.current.find((q) => q.id === id); G.current = { type: 'pupcard', id, x: e.clientX, y: e.clientY, dx: e.clientX - rect.current.left - (g?.x ?? 0), dy: e.clientY - rect.current.top - (g?.y ?? 0), again }; return; }
      const barEl = tg.closest('.pupBar'), listEl = barEl?.querySelector<HTMLElement>('.pupChips') ?? null, bar = barEl && tg.closest('.pupChips') ? { box: barEl.getBoundingClientRect(), list: listEl } : null;
      // O cartão puxado usa a ação ativa no painel do polegar (Arrastar, Rodar, Mover).
      const pk = kind === 'pup' && a.tool !== 'join' && a.sel.length === 1 && a.sel[0] === id ? ({ rot: 'puprot', move: 'pupmove' } as Record<string, string>)[a.settings.pupAct ?? 'pull'] ?? 'pup' : kind;
      G.current = a.tool === 'join' && kind === 'pup' ? { type: 'joinpick', piece: id, p0: p, x: e.clientX, y: e.clientY } : { type: 'pup', kind: pk, name: kind === 'pup', id, p0: p, x: e.clientX, y: e.clientY, again, was: a.sel.length === 1 && a.sel[0] === id, bar, sl0: listEl?.scrollLeft ?? 0 }; return;
    }
    // Editar pivô: o ponto agarra-se onde estiver o dedo. Com toque, arrastar em qualquer sítio leva-o; um toque simples põe-no ali.
    if (a.pivotEdit && a.sel.length === 1 && !a.penActive && editable(ev, a.sel[0])) {
      const q = ev.byId.get(a.sel[0])!, O = pivotOf(q), far = Math.hypot(O[0] - p.x, O[1] - p.y) / k > (touch ? 28 : 16), put = far && !touch; a.begin();
      G.current = { type: 'rigmove', pivot: true, far, what: linked(shot, q.o) ? 'joint' : 'anchor', id: q.o.id, r: q, ev, dx: put ? 0 : O[0] - p.x, dy: put ? 0 : O[1] - p.y, p0: p }; inspect(e, { x: O[0], y: O[1] }); if (put) moveNow(e, true); return;
    }
    if (a.tool === 'pen' && !a.penActive) { // continuar um caminho aberto, mesmo sem o ter escolhido antes
      const c = contAt(p, (touch ? 21 : 11) * k), dot = /^ext:/.test(h) ? tg.closest('[data-h]')?.getBoundingClientRect() : null, s = c && toScreen({ x: c.p[0], y: c.p[1] });
      if (c && !(dot && s && Math.hypot(dot.left + dot.width / 2 - e.clientX, dot.top + dot.height / 2 - e.clientY) < Math.hypot(s.x + rect.current.left - e.clientX, s.y + rect.current.top - e.clientY))) return resumePen(c.end, p, c.id);
    }
    if (h.startsWith('ext:') && !a.penActive) return startStretch(+h.slice(4), p, touch);
    if (h.startsWith('end:') && a.tool === 'pen' && !a.penActive) return resumePen(+h.slice(4), p);
    const mark = a.tool === 'join' ? a.join?.j : null; if (mark && Math.hypot(p.x - mark.x, p.y - mark.y) < (touch ? 26 : 14) * k) { G.current = { type: 'joinpt', dx: mark.x - p.x, dy: mark.y - p.y }; inspect(e, mark); return; }
    if (['pen','brush','ink','line','rect','ellipse','star','polygon','eyedrop','pivot'].includes(a.tool)) inspect(e);
    const repeatRadius = a.tool === 'pen' ? (touch ? 7 : 4) : 24;
    const dbl = performance.now() - lastTap.current.t < 330 && Math.hypot(e.clientX - lastTap.current.x, e.clientY - lastTap.current.y) < repeatRadius;
    lastTap.current = { t: performance.now(), x: e.clientX, y: e.clientY };
    const t0 = a.tool;
    const parts=a.parts&&t0==='select'&&a.mode==='draw'&&!a.zen;
    if(parts&&touch&&!h){
      let best=22;
      for(const el of wrap.current!.querySelectorAll('[data-part-control]')){
        const b=el.getBoundingClientRect(),d=Math.hypot(e.clientX-b.left-b.width/2,e.clientY-b.top-b.height/2);
        if(d<best){best=d;h=el.getAttribute('data-h')??'';}
      }
    }
    if (a.attach) { // o próximo toque escolhe a parte a que as peças ficam presas
      const hit = pick(tg, true, ev, p) ?? segmentTarget(ev, p, (touch ? 20 : 8) * k)?.id, to = partOf(a.shot(), hit);
      if (to) attachTo(a.attach, to.id); else a.toast(t('Toque numa parte que tenha dobra.')); return;
    }
    const rig = ['select', 'joint'].includes(t0) && !parts ? rigNow(ev) : null;
    // Com o dedo, quem decide é a distância, não o elemento: dentro da peça arrasta-se a peça; uma alça só ganha do lado de fora.
    if (touch && !parts && /^m?(sc|rot):/.test(h)) h = '';
    if (touch && !h && !parts && frameNow.current && ['select', 'marquee', 'lasso'].includes(t0)) h = pickGrip(frameNow.current.grips, frameNow.current.cs, p.x, p.y, k, a.sel.includes(pick(tg, a.mode === 'rig', ev, p) ?? ''), { any: 24, turn: 36, art: 13 });
    if (!touch && !h && !parts && !e.shiftKey && frameNow.current && ['select', 'marquee', 'lasso'].includes(t0)) h = pickGrip(frameNow.current.grips, frameNow.current.cs, p.x, p.y, k, false, { any: 9, turn: 18, art: 9 });
    // RC10: na Marionete o palco é a pega — tocar escolhe a parte, arrastar aplica a ação. Com o dedo, ganha às alças do rig.
    if (pupOn && !parts && !a.penActive && !e.shiftKey && ['select', 'marquee', 'lasso'].includes(t0) && (!h || (touch && h.startsWith('righ'))) && puppetDown(e, p, touch)) return;
    const reach = rig ? (a.rigAdjust ? 24 : handleReach(rig.hs, k)) : 0;
    if (rig && !h && touch && reach) { const i = nearestHandle(rig.hs, p.x, p.y, reach * k); if (i >= 0) h = `righ:${i}`; }
    // RC8: a lupa também acompanha os pontos do rig (antes ficava escondida precisamente onde o dedo tapa a junta).
    if (h.startsWith('righ')) { const q = rig?.hs[+h.slice(5)]; if (q) inspect(e, q); } else if (h && (!parts || !h.startsWith('part'))) inspect(e);
    if (h&&!a.penActive&&a.tool!=='pen'&&a.tool!=='eyedrop') {
      const [kind, arg] = h.split(':');
      if (kind === 'righ') { if (rig?.hs[+arg]) startHandle(rig.hs[+arg], p); return; }
      if (kind === 'partmove' && a.sel[0]) return startMove(p,a.sel[0]);
      if (kind === 'partscale') return startTransform('sc',arg,p,true);
      if (kind === 'sc' || kind === 'rot') return startTransform(kind, arg, p);
      if (kind === 'msc' || kind === 'mrot') return startMulti(kind, p);
      if (kind === 'bone-tip' || kind === 'bone-joint' || kind === 'ctrl-h') return startRig(kind, arg, p);
      if (kind === 'cam') return startCam(arg, p);
      if (kind === 'bone-sel') { a.select([arg], e.shiftKey); return; }
    }
    const ibn = (e.target as Element).closest?.('[data-iris-node]')?.getAttribute('data-iris-node');
    if (ibn !== null && ibn !== undefined && a.tool === 'camera' && shot.camIris?.path) {
      const idx = +ibn; if (!shot.camIris.path.n[idx]) return;
      const mOut = irisNodeMatrix(shot, ev.cam, W, H), cmF = mul(localMat({ x: W / 2, y: H / 2, rotation: -ev.cam.rotation, scaleX: ev.cam.zoom, scaleY: ev.cam.zoom }), localMat({ x: -ev.cam.x, y: -ev.cam.y, rotation: 0, scaleX: 1, scaleY: 1 })), wM = mul(inv(cmF), mOut);
      a.begin(); G.current = { type: 'irisnode', idx, invW: inv(wM) };
      return;
    }
    const gp = (e.target as Element).closest?.('[data-ghost-pick]')?.getAttribute('data-ghost-pick');
    if (gp && ['select', 'marquee', 'lasso', 'node'].includes(t0)) {
      if (!a.sel.includes(gp)) a.select([gp], e.shiftKey);
      if (!objOf(shot, gp)?.locked && a.tool !== 'node') startMove(p, gp);
      return;
    }
    switch (t0) {
      case 'select': case 'marquee': case 'lasso': {
        if(parts&&!e.shiftKey){G.current={type:'parts',x:e.clientX,y:e.clientY,touch};return;}
        const deep = a.mode === 'rig' || parts || (!touch && (e.ctrlKey || e.metaKey));
        // Peça escolhida por baixo: enquanto o gesto for em cima dela, é ela que mexe, esteja o que estiver à frente.
        if (a.under && !e.shiftKey && a.sel.length === 1 && a.sel[0] === a.under && stackAt(ev, p.x, p.y, (touch ? 14 : 5) * k).some((u) => within(ev, u.id, a.under!))) {
          const r = ev.byId.get(a.under)!; startMove(p, a.under); if (dbl && G.current) (G.current as any).twice = () => a.set(r.o.type === 'group' ? { focus: r.o.id, under: null } : r.o.type === 'text' ? { panel: 'props', panelOpen: true } : { tool: 'node' }); return;
        }
        if (dbl && a.settings.dblTap === 'under') { chooseAt(e.clientX, e.clientY, p); return; }
        const straight = pick(tg, deep, ev, p), own = !straight && a.sel.length === 1 ? hollow(ev, p, touch, null, true, deep) : null, loose = hollow(ev, p, touch, straight, false, deep);
        const id = loose ?? straight ?? (own && a.sel[0] === own ? own : null) ?? (touch ? segmentTarget(ev,p,10*k,undefined,id=>{let q=ev.byId.get(id);while(q&&linked(shot,q.o))q=ev.byId.get(q.o.parent!);return !!q&&q.o.parent===a.focus;})?.id : undefined);
        if (id) {
          // O segundo toque só abre (nós, grupo, texto) se levantar sem arrastar: tocar e logo puxar é mover.
          const deepId = dbl ? pick(tg, true, ev) : null, straightIn = dbl && a.settings.dblTap === 'nodes' && deepId && ['path', 'rect', 'ellipse', 'polygon', 'star'].includes(ev.byId.get(deepId)?.o.type ?? '') ? deepId : null, open = !dbl ? null : () => {
            const r = ev.byId.get(id)!; if (straightIn) { a.set({ tool: 'node', sel: [straightIn] }); return; } if (r.o.d.joint?.mode === 'skin') { const host = hostOf(shot, r.o).id; a.set({ tool: 'node', sel: [host], nodeFrom: { part: r.o.id, host } }); }
            // RC8: na Composição, dois toques numa personagem articulada abrem a Marionete dela (o botão Voltar regressa).
            else if (a.mode === 'compose' && (rigRoot(shot, id) || hasJoints(shot, r.o))) { const root = rigRoot(shot, id) ?? r.o; a.set({ puppet: true, puppetOpen: [], focus: root.id, sel: [], precision: false, parts: false, tool: 'select' }); }
            else if (r.o.type === 'group' || r.o.type === 'bone') a.set({ focus: id, sel: deepId ? [deepId] : [id] });
            else if (['path', 'rect', 'ellipse', 'polygon', 'star'].includes(r.o.type)) a.set({ tool: 'node', sel: [id] });
            else if (['text', 'image', 'face'].includes(r.o.type)) a.set({ sel: [id], panel: 'props', panelOpen: true });
          };
          if (!a.sel.includes(id) || (e.shiftKey && a.sel.includes(id))) { if (e.shiftKey && a.sel.includes(id)) { a.set({ sel: a.sel.filter((x) => x !== id) }); return; } a.select([id], e.shiftKey); }
          startMove(p, id); if (touch) holdFor(e, p); if (open) { if (G.current) (G.current as any).twice = open; else open(); } return;
        }
        if (dbl && a.focus) { a.set({ focus: null }); return; }
        // Tocar no vazio sai de dentro do personagem: o toque seguinte volta a escolhê-lo inteiro.
        const leave = t0 === 'select' && !!a.focus && !!(labRootOf(shot, a.focus) ?? rigRoot(shot, a.focus));
        if (!e.shiftKey) a.set({ sel: [], nodeSel: [], ...(leave ? { focus: null } : {}) });
        G.current = { type: t0 === 'lasso' ? 'lasso' : 'marquee', p0: p, pts: [[p.x, p.y]], add: e.shiftKey, tap: hollow(ev, p, touch, null, true, deep), x: e.clientX, y: e.clientY }; if (touch) holdFor(e, p); setFx({ marq: { x0: p.x, y0: p.y, x1: p.x, y1: p.y } });
        return;
      }
      case 'join': { // toca-se na peça e depois na base, ou arrasta-se de uma para a outra
        const hit = pick(tg, true, ev, p) ?? segmentTarget(ev, p, (touch ? 20 : 8) * k)?.id, piece = pieceOf(a.shot(), hit, a.focus);
        if (!piece) { a.set({ sel: [], join: { child: null, j: null, back: a.join?.back ?? 'select' } }); return; }
        G.current = { type: 'joinpick', piece, p0: p, x: e.clientX, y: e.clientY }; return;
      }
      case 'joint': { // arrastar uma parte dobra-a; tocar num desenho propõe uma dobra nesse ponto
        const got = pick(tg, true, ev, p), leaf = got && ev.byId.get(got)?.o.type === 'group' ? tg.closest('[data-id]')?.getAttribute('data-id') : null, id = leaf ?? got ?? segmentTarget(ev, p, (touch ? 20 : 8) * k)?.id;
        if (!id) { a.set({ spot: null, sel: [], rigAdjust: false }); return; }
        const part = partOf(a.shot(), id); G.current = { type: 'jointtap', id, part: part?.id ?? null, p0: p, x: e.clientX, y: e.clientY }; inspect(e); return;
      }
      case 'rect': case 'ellipse': case 'polygon': case 'star': case 'line': startCreate(p); return;
      case 'pen':
        penTouch.current={previous:a.project,dirty:a.dirty,pen:G.current?.type==='pen'?{...G.current}:null};
        return penDown(p,!touch&&dbl,touch,e);
      case 'eraser': G.current={type:'erase',ids:new Set<string>()};eraseAt(e.clientX,e.clientY,touch);return;
      case 'brush': case 'ink': G.current = { type: 'brush', smoothing:a.tool==='brush'?a.toolOpts.smoothing:0, pts: [[p.x, p.y]], pr: [e.pressure || 0.5] }; setFx({ stroke: [[p.x, p.y]] }); return;
      case 'node': {
        const picked = pick(tg,true,ev);
        const mine=a.sel.length===1?ev.byId.get(a.sel[0]):undefined,gap=mine&&mine.o.type==='path'?nodeGap(mine,view.zoom):1e6;
        if(mine){
          const handle=nodeReach(gap,touch)?nodeTarget(ev,mine.o.id,a.nodeSel,p,nodeReach(gap,touch)*k):undefined;
          if(handle){inspect(e,handle);return startNode(handle.kind,handle.index,p,e.shiftKey);}
          // De longe os nós não se distinguem: arrastar a forma move-a, em vez de agarrar um nó ao acaso.
          if(gap<NODE_NEAR&&(picked===mine.o.id||segmentTarget(ev,p,(touch?14:6)*k,mine.o.id,id=>id===mine.o.id)))return startMove(p,mine.o.id);
        }
        const near=segmentTarget(ev,p,(touch?16:6)*k,a.sel[0],id=>{
          if(!a.focus)return true;
          let parent=ev.byId.get(id)?.o.parent;
          while(parent){if(parent===a.focus)return true;parent=ev.byId.get(parent)?.o.parent;}
          return false;
        });
        if(near){
          if(!a.sel.includes(near.id))a.select([near.id]);
          const {id,seg,t,x,y}=near;
          a.set({nodeSegment:{id,seg,t},nodeSel:[]});inspect(e,{x,y});
          G.current={type:'segment',near,x:e.clientX,y:e.clientY};
          return;
        }
        lastSegment.current=null;
        if (picked && !a.sel.includes(picked)) { a.select([picked]); return; }
        a.set({nodeSel:[],nodeSegment:null});
        if (!picked && a.sel.length) { G.current = { type: 'marquee', p0: p, pts: [], add: false, nodesOnly: true }; setFx({ marq: { x0: p.x, y0: p.y, x1: p.x, y1: p.y } }); }
        return;
      }
      case 'text': {
        const par = a.focus; const pm = par ? ev.byId.get(par)!.m : I, lp = ap(inv(pm), p.x, p.y);
        const o = newObj('text', freshName(shot, 'Texto'), { x: lp[0], y: lp[1], fill: a.toolOpts.fill, fontSize: 56 }, {}, par);
        a.mutate('Criar texto', (pr) => addObj(shotOf(pr, a.shotId), o)); a.set({ sel: [o.id], tool: 'select', panel: 'props', panelOpen: true }); a.toast('Edite o conteúdo na secção «Texto» das propriedades.'); return;
      }
      case 'eyedrop': {
        const id = pick(tg, true, ev); if (!id) return; const r = ev.byId.get(id)!;
        const c = r.o.d.paint?.k==='none'?r.p.stroke:r.p.fill; if (!c) { a.toast('Este objeto não tem cor de preenchimento.'); return; }
        a.set({ toolOpts: { ...a.toolOpts, [a.colorTarget]: c } });
        if (a.sel.length) a.mutate('Conta-gotas', (pr) => { const sh = shotOf(pr, a.shotId); for (const s of a.sel) {setProp(sh,s,a.colorTarget,c,a.frame,autoKey(),'easeInOut',noAnim());const ob=objOf(sh,s);if(ob&&a.colorTarget==='fill'&&ob.d.paint?.k==='none')ob.d.paint={k:'solid'};if(ob&&a.colorTarget==='stroke'&&!ob.p.strokeWidth)setProp(sh,s,'strokeWidth',2,a.frame,autoKey(),'easeInOut',noAnim());} });
        a.toast('Cor ' + c + ' recolhida' + (a.sel.length ? ' e aplicada à seleção.' : '.'), 'ok'); return;
      }
      case 'pivot': { if (!a.sel.length) { a.toast('Selecione um objeto primeiro.'); return; } a.mutate('Definir pivô', (pr) => { const s = shotOf(pr, a.shotId); if (linked(s, objOf(s, a.sel[0]))) moveJoint(s, ev, a.sel[0], p.x, p.y); else setPivot(s, ev, a.sel[0], p.x, p.y); }); return; }
      case 'ctrl': { const par = a.focus; const pm = par ? ev.byId.get(par)!.m : I, lp = ap(inv(pm), p.x, p.y); const o = newObj('ctrl', 'Controlador', { x: lp[0], y: lp[1] }, {}, par); a.mutate('Criar controlador', (pr) => addObj(shotOf(pr, a.shotId), o)); a.set({ sel: [o.id], showRig: true }); return; }
      case 'bone': {
        const sid = a.sel[0] && ['bone', 'group'].includes(ev.byId.get(a.sel[0])?.o.type ?? '') ? a.sel[0] : a.focus;
        const pm = sid ? ev.byId.get(sid)!.m : I;
        const o = newObj('bone', 'Osso', {}, { len: 10 }, sid);
        const lp = ap(inv(pm), p.x, p.y); o.p.x = lp[0]; o.p.y = lp[1];
        a.begin(); a.live((pr) => { const sh = shotOf(pr, a.shotId); addObj(sh, o); sh.objects.find((x) => x.id === o.id)!.name = 'Osso ' + sh.objects.filter((x) => x.type === 'bone').length; }); a.rebase();
        G.current = { type: 'bone', id: o.id, p0: p, pm }; a.set({ showRig: true }); return;
      }
      case 'camera': {
        G.current = { type: 'camdrag', p0: p, c0: { ...ev.cam } }; return;
      }
    }
  };

  const penDown = (p: Pt, dbl: boolean, touch: boolean, pointer?: React.PointerEvent, forceAnchor=false) => {
    setFx({});const a = app(), { sh, ev: e } = cur(); let g = G.current;
    if (g?.pen) g = g.pen;
    if (!g || g.type !== 'pen'||!g.nodes) {
      if(!g?.nodes && !a.penActive){anchors.current=[{project:a.project,dirty:a.dirty,g:{type:'pen',nodes:0}}];future.current=[];}
      const to = a.toolOpts, par = a.focus && objOf(sh, a.focus) ? a.focus : null, pm = par ? e.byId.get(par)!.m : I, lp = ap(inv(pm), p.x, p.y);
      const o = newObj('path', freshName(sh, 'Caminho'), { x: lp[0], y: lp[1], fill: to.fill, stroke: to.stroke, strokeWidth: 0 }, { path: { n: [node(0, 0)], closed: false }, paint: { k: 'none' } }, par);
      a.begin(); a.live((pr) => addObj(shotOf(pr, a.shotId), o)); a.rebase();
      G.current = { type: 'pen', id: o.id, pm, o0: lp, nodes: 1, drag: true, down: p, anchor:[0,0], since:performance.now() };
      a.set({ penActive: true }); return;
    }
    const m = g.base ?? mul(g.pm, localMat({ x: g.o0[0], y: g.o0[1], px: 0, py: 0 }));
    const nodes=objOf(sh,g.id)!.d.path.n as PathData['n'],first=ap(m,nodes[0].x,nodes[0].y),dist=Math.hypot(p.x-first[0],p.y-first[1]);
    const close=!forceAnchor&&g.nodes>=3&&dist<(touch?18:7)*k&&nodes.slice(1).every(n=>{const [x,y]=ap(m,n.x,n.y);return Math.hypot(p.x-x,p.y-y)>=dist;});
    if(!forceAnchor&&(close||(dbl&&g.nodes>=2))){
      g.finish=close;g.finishDown=p;
      if(close&&pointer){inspect(pointer,{x:first[0],y:first[1]});setFx({close:true});}
      return;
    }
    const q = ap(inv(m), p.x, p.y);
    a.live((pr) => { objOf(shotOf(pr, a.shotId), g.id)!.d.path.n.push(node(q[0], q[1])); }); a.rebase();
    g.nodes++; g.drag = true; g.down = p; g.m = m;g.anchor=q;g.since=performance.now();g.edit=null;
  };

  /** Borracha vetorial: marca os traços e formas sob o ponteiro; só apaga ao soltar. */
  const eraseAt = (x:number,y:number,touch:boolean) => {
    const g=G.current;if(g?.type!=='erase'||!ev)return;
    const b=wrap.current!.getBoundingClientRect(),rad=touch?9:4;
    for(const [dx,dy] of [[0,0],[rad,0],[-rad,0],[0,rad],[0,-rad]]){
      for(const el of document.elementsFromPoint(x+dx,y+dy)){
        if(!sceneG.current?.contains(el))continue;
        const id=el.closest('[data-id]')?.getAttribute('data-id');
        if(id&&editable(ev,id)&&!['group','bone','ctrl'].includes(ev.byId.get(id)!.o.type)){g.ids.add(id);break;}
      }
    }
    const near=segmentTarget(ev,toScene(x,y),rad*k);if(near)g.ids.add(near.id);
    setFx({eraser:{x:x-b.left,y:y-b.top,r:rad+5,ids:[...g.ids]}});
  };
  /** Continua uma linha aberta a partir de uma das pontas, com a mesma cor e espessura. */
  const resumePen = (end: number, p: Pt, id = app().sel[0]) => {
    const a = app(), { sh, ev: e } = cur(), r = e.byId.get(id); if (!r || !continuable(sh, r) || !editable(e, id)) return;
    if (a.sel[0] !== id || a.sel.length > 1) a.select([id]);
    anchors.current = [{ project: a.project, dirty: a.dirty, g: { type: 'pen', nodes: 0 } }]; future.current = [];
    a.begin(); if (!end) a.live((pr) => { const o = objOf(shotOf(pr, a.shotId), id)!; o.d.path = reversePath(o.d.path); if (o.d.stroke) o.d.stroke = { ...o.d.stroke, vs: o.d.stroke.ve ?? 1, ve: o.d.stroke.vs ?? 1 }; }); a.rebase();
    const n = r.o.d.path.n.length; G.current = { type: 'pen', id, pm: parentM(e, r.o), o0: [r.p.x, r.p.y], m: r.m, base: r.m, nodes: n, drag: false, down: p, anchor: [0, 0], since: performance.now(), keep: true };
    anchors.current.push({ g: { ...G.current }, project: app().project, dirty: true }); setFx({}); a.set({ penActive: true, penCount: n, penFuture: 0, nodeSel: [] }); if (!toldCont.current) { toldCont.current = true; a.toast(t('A continuar «{n}»: toque no lugar do próximo ponto.', { n: r.o.name })); }
  };
  /** Pressão longa no palco: em vez de mover, pergunta qual dos objetos sobrepostos se quer. */
  const holding = useRef(0), holdFor = (e: React.PointerEvent, p: Pt) => {
    const g = G.current, id = e.pointerId, x = e.clientX, y = e.clientY; clearTimeout(holding.current);
    holding.current = window.setTimeout(() => {
      const now = ptrs.current.get(id); if (!g || G.current !== g || g.moved || ptrs.current.size !== 1 || !now || Math.hypot(now.x - x, now.y - y) > 9) return;
      if (stackAt(cur().ev, p.x, p.y, 10 * k).length < 2) return; // sem sobreposição não há nada a perguntar
      if (g.type === 'move') app().cancel(); app().set({ dirty: selection.current?.dirty ?? app().dirty }); G.current = null; hideLens(); lastTap.current.t = 0; setFx({}); idle(); navigator.vibrate?.(12); chooseAt(x, y, p);
    }, 480);
  };
  useEffect(() => () => clearTimeout(holding.current), []);
  /** Pontas livres dos caminhos abertos, para os continuar com a Caneta. */
  const contEnds = (e: Evald, sh: Shot) => { const f = app().focus, out: { id: string; end: number; p: [number, number]; r: R }[] = []; for (const r of e.byId.values()) { if (out.length > 60) break; if (r.o.type !== 'path' || !continuable(sh, r) || !editable(e, r.o.id) || (f && !within(e, r.o.id, f))) continue; const n = r.o.d.path.n; for (const i of [0, n.length - 1]) out.push({ id: r.o.id, end: i ? 1 : 0, p: ap(r.m, n[i].x, n[i].y) as [number, number], r }); } return out; };
  const contAt = (p: Pt, reach: number) => { const { sh, ev: e } = cur(); let best: ReturnType<typeof contEnds>[0] | null = null, d = reach; for (const c of contEnds(e, sh)) { const q = Math.hypot(c.p[0] - p.x, c.p[1] - p.y) - (c.id === app().sel[0] ? 0.01 : 0); if (q < d) { d = q; best = c; } } return best; };
  /** Puxa um canto da área: estica as linhas; o canto oposto fica preso. */
  /** RC10: a parte da régua debaixo do dedo, ou muito perto dele. As partes articuladas ganham ao cenário. */
  const puppetAt = (cx: number, cy: number, touch: boolean): string | null => {
    const a = app(), { sh, ev: e } = cur(), kinds = new Map(puppetParts(sh, { focus: a.focus, sel: a.sel, open: a.puppetOpen, rig: a.mode === 'rig' }).map((q) => [q.id, q.kind]));
    const partAt = (x: number, y: number) => {
      for (const el of document.elementsFromPoint(x, y)) {
        if (!sceneG.current?.contains(el)) continue;
        let o = objOf(sh, el.closest('[data-id]')?.getAttribute('data-id') ?? '');
        while (o && !kinds.has(o.id)) o = o.parent ? objOf(sh, o.parent) : undefined;
        if (o && editable(e, o.id)) return o.id;
      }
      return null;
    };
    const solid = (id: string | null) => !!id && (kinds.get(id) === 'part' || kinds.get(id) === 'root');
    const one = a.sel.length === 1 ? a.sel[0] : null, direct = partAt(cx, cy);
    if (solid(direct)) return direct;
    for (const r of touch ? [7, 13, 20] : [4]) { // ossos finos: procura à volta, do mais perto para o mais longe
      const near = new Map<string, number>();
      for (let i = 0; i < 8; i++) { const q = partAt(cx + r * Math.cos((i * Math.PI) / 4), cy + r * Math.sin((i * Math.PI) / 4)); if (solid(q)) near.set(q!, (near.get(q!) ?? 0) + 1); }
      if (near.size) return one && near.has(one) ? one : [...near].sort((x, y) => y[1] - x[1])[0][0];
    }
    return direct;
  };
  const puppetDown = (e: React.PointerEvent, p: Pt, touch: boolean): boolean => {
    const a = app(), one = a.sel.length === 1 ? a.sel[0] : null, hit = puppetAt(e.clientX, e.clientY, touch);
    if (!hit && !touch) return false; // com rato, o vazio continua a largar a seleção e a abrir a caixa
    const id = hit ?? one;
    if (!id) { setPanning(true); G.current = { pen: null, type: 'pan', sx: e.clientX, sy: e.clientY, v0: { ...a.view } }; if (a.sel.length) a.set({ sel: [] }); return true; }
    if (hit && hit !== one) a.select([hit]);
    const kind = ({ rot: 'puprot', move: 'pupmove', scale: 'pupscale' } as Record<string, string>)[a.settings.pupAct ?? 'pull'];
    G.current = { type: 'pup', stage: true, remote: !hit, kind: kind && hands.current.grips(id).includes(kind) ? kind : 'pup', id, p0: p, x: e.clientX, y: e.clientY, was: true, name: false };
    return true;
  };
  /** Base articulada a enquadrar: a da parte escolhida ou, sem escolha, a primeira personagem à vista. */
  const figureBox = () => {
    const a = app(), { sh, ev: e } = cur(), one = a.sel.length === 1 ? a.sel[0] : null;
    const root = (one && rigRoot(sh, one)) || sh.objects.find((o) => o.visible && !o.locked && hasJoints(sh, o) && !linked(sh, o) && !e.byId.get(o.id)?.off);
    const r = root && e.byId.get(root.id); return r ? worldAABB(r) : null;
  };
  const frameView = (what: 'figure' | 'part') => {
    const a = app(), b = measureRect(), fig = figureBox(), one = a.sel.length === 1 ? a.sel[0] : null;
    const box = what === 'part' && one ? unionOf(patchesOf(cur().sh, cur().ev, one)) ?? fig : fig; if (!box) return;
    const pad = 18, fit = (q: Box) => Math.min((b.width - pad * 2) / Math.max(1, q.x1 - q.x0), (b.height - pad * 2) / Math.max(1, q.y1 - q.y0));
    const zoom = clamp(what === 'part' && fig ? Math.min(fit(box), fit(fig) * 2.6) : fit(box), 0.05, 12);
    a.set({ view: { x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2, rot: 0, zoom } });
  };
  // Ao entrar na Marionete no telemóvel, aproxima o personagem se ele estiver pequeno; ao sair, repõe a vista se não a mexeu.
  const framed = useRef<{ before: unknown; after: unknown } | null>(null);
  useEffect(() => {
    if (!phone) return;
    const id = setTimeout(() => {
      const before = app().view, b = measureRect(), box = figureBox(); if (!box) return;
      const c = toScreen({ x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2 }), h = (box.y1 - box.y0) * before.zoom;
      if (h >= b.height * 0.78 && c.x > 0 && c.x < b.width && c.y > 0 && c.y < b.height) return;
      frameView('figure'); framed.current = { before, after: app().view };
    }, 180);
    return () => { clearTimeout(id); const f = framed.current; framed.current = null; if (f && app().view === f.after) app().set({ view: f.before as typeof view }); };
    /* eslint-disable-next-line */
  }, [phone]);

  const startStretch = (corner: number, p: Pt, touch: boolean) => {
    const a = app(), { sh, ev: e } = cur(), id = a.sel[0], r = e.byId.get(id), box = r && ownBox(r); if (!r || !box || !editable(e, id)) return;
    if (!stretchy(sh, r)) { startTransform('sc', ['nw', 'ne', 'se', 'sw'][corner], p); setFx({ grip: corner }); return; }
    const q = gripsOf(sh, e, id, k)?.dots[corner] ?? [p.x, p.y]; a.begin(); G.current = { type: 'extend', s: { id, r, box, corner }, p0: p, inv: inv(r.m), touch, off: Math.hypot(p.x - q[0], p.y - q[1]) / k }; setFx({ grip: corner, ghost: patchOf(r)?.poly ?? null });
  };
  const slidePart = (p: Pt, id: string) => { const { ev: e } = cur(), r = e.byId.get(id)!; if (!linked(app().shot(), r.o)) return startMove(p, id); app().begin(); G.current = { type: 'move', p0: p, items: [{ id, x: r.p.x, y: r.p.y, pi: inv(parentM(e, r.o)) }], box: null, others: [], moved: false }; };
  /** Corda da Marionete esticada: gira o que está preso numa junta e move o que está solto, sem tocar no desenho. */
  const pullString = (g: any) => {
    const a = app(), { sh, ev: e } = cur(), r = e.byId.get(g.id), p0: Pt = g.p0; G.current = null; if (!r) return;
    if (!editable(e, g.id)) { a.toast(t('Desbloqueie a camada para a mover.')); return; }
    if (!g.was) a.select([g.id]); if (!['select', 'joint'].includes(a.tool)) a.set({ tool: 'select' });
    const O = pivotOf(r), held = linked(sh, r.o) || (r.o.type === 'bone' && !!r.o.parent);
    if (a.rigAdjust && linked(sh, r.o) && g.kind === 'pup') { a.begin(); G.current = { type: 'rigmove', what: 'joint', id: g.id, ev: e, dx: O[0] - p0.x, dy: O[1] - p0.y }; }
    else if (g.kind === 'pupscale') { a.begin(); G.current = { type: 'pupscale', id: g.id, p0, r0: r, sx: r.p.scaleX, sy: r.p.scaleY }; }
    else if (g.kind === 'puprot') { // alavanca: gira no mesmo sentido do dedo, com curso curto mesmo que a peça esteja longe
      const L = Math.hypot(p0.x - O[0], p0.y - O[1]) || 1, R = clamp(L, 56 * k, 112 * k), V: [number, number] = [p0.x + ((O[0] - p0.x) / L) * R, p0.y + ((O[1] - p0.y) / L) * R];
      startBend(p0, g.id); if (G.current) Object.assign(G.current, { o: V, piv: O, last: Math.atan2(p0.y - V[1], p0.x - V[0]), reach: R });
    } else if (g.kind === 'pupmove' || !held) slidePart(p0, g.id);
    else {
      const tip = tipOf(sh, e, r.o) ?? [O[0], O[1] + 60 * k], off = { x: tip[0] - p0.x, y: tip[1] - p0.y };
      if (a.rigPull && pullTip(sh, e, g.id, tip, tip)) startPull(g.id, tip, off.x, off.y); else { startBend({ x: tip[0], y: tip[1] }, g.id); if (G.current) (G.current as any).off = off; }
    }
    if (G.current) (G.current as any).pup = g.id;
  };
  const startMove = (p: Pt, hitId: string) => {
    const a = app(), { sh, ev: e } = cur(); let ids = topLevel(sh, a.sel.includes(hitId) ? a.sel : [hitId]).filter((id) => !objOf(sh, id)?.locked);
    if (ids.length === 1 && linked(sh, objOf(sh, ids[0]))) return startBend(p, ids[0]); // presa pela dobra: gira, nunca se solta
    ids = ids.filter((id) => !linked(sh, objOf(sh, id)));
    const items = ids.map((id) => { const r = e.byId.get(id)!; return { id, x: r.p.x, y: r.p.y, pi: inv(parentM(e, r.o)) }; });
    const all = new Set(ids); const others: Box[] = [];
    for (const r of e.byId.values()) if (!all.has(r.o.id) && r.o.visible && r.o.parent === a.focus && r.o.type !== 'bone' && r.o.type !== 'ctrl') { const b = worldAABB(r); if (b) others.push(b); }
    G.current = { type: 'move', p0: p, items, box: selBoxOf(e, ids), others, moved: false };
    a.begin();
  };
  /** Gira uma peça em torno da sua articulação. O ângulo é somado passo a passo, para não saltar ao passar de ±180°. */
  const startBend = (p: Pt, id: string) => {
    const a = app(), { ev: e } = cur(); let r = e.byId.get(id); if (!r || !editable(e, id)) return;
    a.begin(); r = homeGroup(id) ?? r; const o = pivotOf(r), m = parentM(e, r.o);
    G.current = { type: 'bend', id, o, last: Math.atan2(p.y - o[1], p.x - o[0]), sum: 0, reach: Math.hypot(p.x - o[0], p.y - o[1]), rot: r.p.rotation, det: Math.sign(m[0] * m[3] - m[1] * m[2]) || 1, skin: r.o.d.joint?.mode === 'skin' };
  };
  const startPull = (id: string, from: [number, number], dx = 0, dy = 0) => { const { sh, ev: e } = cur(); app().begin(); G.current = { type: 'pull', id, sh, ev: e, from, dx, dy }; };
  const startHandle = (h: Handle, p: Pt) => {
    const a = app(), sh = a.shot(); a.set({ spot: null });
    if (a.rigAdjust && h.kind !== 'tip') { a.begin(); G.current = { type: 'rigmove', what: h.kind, id: h.own, ev: cur().ev, dx: h.x - p.x, dy: h.y - p.y }; return; }
    if (a.sel[0] !== h.id) a.select([h.id]);
    if (h.kind === 'anchor') return startMove(p, h.id);
    if (a.rigPull && linked(sh, objOf(sh, h.id)) && pullTip(sh, cur().ev, h.id, [h.x, h.y], [h.x, h.y])) return startPull(h.id, [h.x, h.y], h.x - p.x, h.y - p.y);
    startBend(p, h.id);
  };
  /** Grupo antigo com o pivô na origem da cena: passa para o centro do desenho antes de girar, no mesmo passo de desfazer. */
  const homeGroup = (id: string) => { const a = app(), { ev: e } = cur(); let did = false; a.live((pr) => { did = looseGroupPivot(shotOf(pr, a.shotId), e, id); }); if (!did) return null; a.rebase(); return cur().ev.byId.get(id) ?? null; };
  const startTransform = (kind: string, arg: string, p: Pt, part=false) => {
    const a = app(), { sh, ev: e } = cur(); const id = a.sel[0]; let r = e.byId.get(id); if (!r || objOf(sh, id)?.locked) return;
    if (a.sel.length > 1) return startMulti(kind === 'sc' ? 'msc' : 'mrot', p);
    const lb = localBox(r); if (!lb) return;
    a.begin(); if (kind === 'rot') { setFx((f: any) => ({ ...f, turn: true })); r = homeGroup(id) ?? r; }
    const P = mul(r.m, inv(r.lm));
    G.current = { type: kind === 'rot' ? 'rotate' : 'scale', id, r0: r, held: linked(sh, r.o), lb, arg, P, p0: p, part, sx: r.p.scaleX, sy: r.p.scaleY, x: r.p.x, y: r.p.y, rot: r.p.rotation, piv: ap(r.m, r.p.px || 0, r.p.py || 0), det: Math.sign(r.m[0] * r.m[3] - r.m[1] * r.m[2]) || 1 };
  };
  const startMulti = (kind: string, p: Pt) => {
    const a = app(), { sh, ev: e } = cur(); const ids = topLevel(sh, a.sel).filter((id) => !objOf(sh, id)?.locked);
    const box = selBoxOf(e, ids); if (!box) return; a.begin();
    G.current = { type: kind, ids, box, c: { x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2 }, p0: p, e0: e, perItem: a.settings.xform.scopeMode === 'individual' };
  };
  const startRig = (kind: string, id: string, p: Pt) => {
    const a = app(), { sh, ev: e } = cur(); const r = e.byId.get(id); if (!r) return;
    a.select([id]); a.begin();
    if (kind === 'bone-tip') { const o = ap(r.m, 0, 0); G.current = { type: 'bonerot', id, o, a0: Math.atan2(p.y - o[1], p.x - o[0]), rot0: r.p.rotation, pm: parentM(e, r.o) }; }
    else G.current = { type: 'move', p0: p, items: [{ id, x: r.p.x, y: r.p.y, pi: inv(parentM(e, r.o)) }], box: null, others: [], moved: false };
    void sh;
  };
  const startNode = (kind: string, idx: number, p: Pt, shift: boolean) => {
    const a = app(), { sh, ev: e } = cur(); const id = a.sel[0], r = e.byId.get(id), pd = r && pathOf(e, id); if (!r || !pd || !pd.n[idx] || !editable(e,id)) return;
    if (kind === 'node' && pinned(sh, r.o) && idx === (r.o.d.joint.end === 0 ? pd.n.length - 1 : 0)) { // o nó da articulação pertence à parte de cima; a de baixo segue-o
      const up = pathOf(e, r.o.parent!)!; a.select([r.o.parent!]); return startNode('node', r.o.d.joint.end === 0 ? 0 : up.n.length - 1, p, false);
    }
    lastSegment.current=null;a.set({nodeSegment:null});setFx({target:`${kind}:${idx}`});
    if (kind === 'node') a.set({ nodeSel: shift ? (a.nodeSel.includes(idx) ? a.nodeSel.filter((i) => i !== idx) : [...a.nodeSel, idx]) : a.nodeSel.includes(idx) ? a.nodeSel : [idx] });
    a.begin(); const sel = kind === 'node' ? (useApp.getState().nodeSel.includes(idx) ? useApp.getState().nodeSel : [idx]) : [];
    const sym = a.nodeSym, symCenter = sym !== 'none' ? pathAxis(pd, sym) : 0;
    G.current = { type: 'node', kind, idx, id, r, pd0: JSON.parse(JSON.stringify(pd)), inv: inv(r.m), p0: p, sel, sym, symCenter };
  };
  const startCam = (arg: string, p: Pt) => { const { ev: e } = cur(); G.current = { type: 'camdrag', arg, p0: p, c0: { ...e.cam } }; app().begin(); };

  // ---------- um movimento por quadro ----------
  const queue = useRef<{ raf: number; e: Ptr | null }>({ raf: 0, e: null }), frameNow = useRef<{ cs: XY[]; grips: Grip[] } | null>(null);
  const flush = () => { const q = queue.current, e = q.e; if (q.raf) cancelAnimationFrame(q.raf); q.raf = 0; q.e = null; if (e) replay.current(e); };
  const move = (e: React.PointerEvent) => {
    const g = G.current; if (!g || !ptrs.current.has(e.pointerId) || !PER_FRAME.has(g.type)) { flush(); moveNow(e); return; }
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    queue.current.e = { pointerId: e.pointerId, clientX: e.clientX, clientY: e.clientY, pointerType: e.pointerType, shiftKey: e.shiftKey, altKey: e.altKey, pressure: e.pressure, target: e.target }; if (!queue.current.raf) queue.current.raf = requestAnimationFrame(flush);
  };
  /** Gesto a sério em curso: alças, cards e barras saem da frente, e os painéis deixam de acompanhar cada movimento. */
  const working = useRef(false), stageOf = () => wrap.current?.closest('.stageArea');
  const busy = () => { if (working.current) return; working.current = true; setStageBusy(true); stageOf()?.setAttribute('data-busy', ''); setFx((f: any) => ({ ...f, busy: true })); };
  const idle = () => { if (!working.current) return; working.current = false; stageOf()?.removeAttribute('data-busy'); setFx((f: any) => ({ ...f, busy: false })); setStageBusy(false); };
  useEffect(() => () => { cancelAnimationFrame(queue.current.raf); setStageBusy(false); }, []);
  useEffect(() => { stageOf()?.toggleAttribute('data-lens', !!lens); }, [!!lens]);
  const moveNow = (e: Ptr, now = false) => {
    if (!ptrs.current.has(e.pointerId)) {
      if (!G.current) measureRect();
      if(G.current?.type==='pen'&&G.current.nodes&&!G.current.drag&&e.pointerType!=='touch')setFx({hover:toScene(e.clientX,e.clientY)});
      else if(tool==='pen'&&!S.penActive&&e.pointerType!=='touch'&&(()=>{const c=contAt(toScene(e.clientX,e.clientY),14*k),key=c?c.id+':'+c.end:null;if((fx.cont??null)!==key)setFx((f:any)=>({...f,cont:key,grip:null}));return !!c;})()){/* ponta livre debaixo do cursor */}
      else if(DRAWING.has(tool)&&e.pointerType==='mouse'){const q=(e.target as Element).closest?.('[data-h^="ext:"]')?.getAttribute('data-h'),grip=q?+q.slice(4):null;if((fx.grip??null)!==grip)setFx((f:any)=>({...f,grip}));}
      else if(tool==='joint'&&e.pointerType==='mouse'&&ev&&shot){ // com rato, o corte acompanha o cursor antes de clicar
        const at=toScene(e.clientX,e.clientY),id=S.attach?null:pick(e.target as Element,true,ev,at)??segmentTarget(ev,at,8*k)?.id,ghost=id&&(!partOf(shot,id)||sel[0]===id)&&!(e.target as Element).closest('[data-h]')?spotAt(shot,ev,id,[at.x,at.y]):null;
        if(ghost||fx.ghost)setFx((f:any)=>({...f,ghost}));
      }
      return;
    }
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (lensPointer.current === e.pointerId) follow(e);
    const g = G.current; const a = app();
    if (!g || !project) return;
    // Um arrasto não é meio toque duplo: dois empurrões seguidos já não abrem os nós.
    if (lastTap.current.t && g.type !== 'pen' && Math.hypot(e.clientX - lastTap.current.x, e.clientY - lastTap.current.y) > 9) lastTap.current.t = 0;
    if (g.type === 'pinch') {
      if (ptrs.current.size < 2) return;
      const [p1, p2] = [...ptrs.current.values()], c = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
      const d = Math.hypot(p2.x - p1.x, p2.y - p1.y), an = Math.atan2(p2.y - p1.y, p2.x - p1.x);
      const zoom = clamp(g.v0.zoom * (d / Math.max(1,g.d0)), 0.03, 40), rot = a.settings.gestures ? g.v0.rot + deg(an - g.a0) : g.v0.rot;
      const r = rect.current, dx = c.x - r.left - r.width / 2, dy = c.y - r.top - r.height / 2, ar = (-rot * Math.PI) / 180;
      a.set({ view: { zoom, rot, x: g.s0.x - (dx * Math.cos(ar) - dy * Math.sin(ar)) / zoom, y: g.s0.y - (dx * Math.sin(ar) + dy * Math.cos(ar)) / zoom } }); return;
    }
    if (ptrs.current.size > 1) return;
    const p = toScene(e.clientX, e.clientY);
    if (STEADY.has(g.type) && !g.moved) { if (Math.hypot(p.x - g.p0?.x, p.y - g.p0?.y) * view.zoom < 3) return; g.moved = true; }
    if (g.pup) { const b = rect.current; setFx((f: any) => ({ ...f, pup: { id: g.pup, x: e.clientX - b.left, y: e.clientY - b.top } })); }
    switch (g.type) {
      case 'pup': {
        // RC8: toque ≠ arrasto. Na régua, deslizar de lado percorre os cards e nunca mexe na parte; só puxar o card para
        // fora da régua (para dentro do palco) mexe nela. Os cards soltos pedem um curso maior com o dedo antes de puxar.
        const dx = e.clientX - g.x, dy = e.clientY - g.y, far = Math.hypot(dx, dy), touchy = e.pointerType === 'touch';
        if (g.bar) {
          if (!g.axis && far >= (touchy ? 8 : 5)) g.axis = Math.abs(dx) > Math.abs(dy) * 0.8 ? 'x' : 'y';
          if (g.axis === 'x') { const l = g.bar.list as HTMLElement | null; if (l) l.scrollLeft = g.sl0 - dx; g.scrolled = true; break; }
          if (g.axis !== 'y') break;
          const b = g.bar.box as DOMRect, out = e.clientY < b.top - 6 || e.clientY > b.bottom + 6 || e.clientX < b.left || e.clientX > b.right; if (!out) break;
        } else if (far < (g.stage ? (touchy ? 8 : 3) : touchy ? 14 : 5)) break;
        pullString(g); if (G.current) { moveNow(e); const r = !g.remote && cur().ev.byId.get(g.id); if (r) inspect(e, (() => { const sh = app().shot(), q = tipOf(sh, cur().ev, r.o); return q ? { x: q[0], y: q[1] } : { x: pivotOf(r)[0], y: pivotOf(r)[1] }; })()); }
        break;
      }
      case 'pupcard': { if (!g.moved && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 4) break; g.moved = true; const b = rect.current; a.set({ puppetSpots: { ...a.puppetSpots, [g.id]: [clamp((e.clientX - b.left - g.dx) / b.width, 0, 1), clamp((e.clientY - b.top - g.dy) / b.height, 0, 1)] } }); break; }
      case 'pupscale': { const f = clamp(Math.exp((p.x - g.p0.x - (p.y - g.p0.y)) / (190 * k)), 0.05, 20); const safe = noAnim(); a.live((pr) => { scaleCentered(shotOf(pr, a.shotId), g.r0, g.sx * f, g.sy * f, a.frame, autoKey(), safe); }); setFx((q: any) => ({ ...q, hud: `${Math.round(Math.abs(g.sx * f) * 100)}%`, pup: { ...q.pup, value: Math.round(f * 100) + '%' } })); break; }
      case 'extend': {
        if (!g.moved && Math.hypot(p.x - g.p0.x, p.y - g.p0.y) * view.zoom < 3) break; g.moved = true; const { box: b, corner: c } = g.s, [dx, dy] = apv(g.inv, p.x - g.p0.x, p.y - g.p0.y), w = b.x1 - b.x0, h = b.y1 - b.y0;
        let kx = w > 0.5 ? Math.max((w + (c === 1 || c === 2 ? dx : -dx)) / w, 0.02) : 1, ky = h > 0.5 ? Math.max((h + (c > 1 ? dy : -dy)) / h, 0.02) : 1; if (e.shiftKey) kx = ky = Math.max(kx, ky);
        a.live((pr) => stretch(shotOf(pr, a.shotId), a.frame, g.s, kx, ky, noAnim())); break;
      }
      case 'joinpt': if (a.join?.j) a.set({ join: { ...a.join, j: { ...a.join.j, x: p.x + g.dx, y: p.y + g.dy } } }); break;
      case 'joinpick': if (!g.far && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 10) break; g.far = true; setFx((f: any) => ({ ...f, link: { from: [g.p0.x, g.p0.y], to: [p.x, p.y] } })); break;
      case 'pan': { const v0 = g.v0, ar = (-v0.rot * Math.PI) / 180, dx = (e.clientX - g.sx) / v0.zoom, dy = (e.clientY - g.sy) / v0.zoom; a.set({ view: { ...v0, x: v0.x - (dx * Math.cos(ar) - dy * Math.sin(ar)), y: v0.y - (dx * Math.sin(ar) + dy * Math.cos(ar)) } }); break; }
      case 'guide': { a.live((pr) => { const gd = shotOf(pr, a.shotId).guides.find((x) => x.id === g.gid); if (gd) gd.pos = g.axis === 'h' ? p.y : p.x; }); break; }
      case 'move': {
        let d = { x: p.x - g.p0.x, y: p.y - g.p0.y }; if (!g.moved && Math.hypot(d.x, d.y) * view.zoom < 3) break; g.moved = true;
        if (e.shiftKey) { if (Math.abs(d.x) > Math.abs(d.y)) d.y = 0; else d.x = 0; }
        const sn = snapDelta(d, g.box, g.others); d = sn.d; const safe = noAnim(); let lockedId: string | undefined;
        setFx((f: any) => ({ ...f, lines: sn.lines, hud: `${d.x >= 0 ? '+' : ''}${Math.round(d.x)}, ${d.y >= 0 ? '+' : ''}${Math.round(d.y)}` }));
        a.live((pr) => { const sh = shotOf(pr, a.shotId); for (const it of g.items) { const ld = apv(it.pi, d.x, d.y); const okX = setProp(sh, it.id, 'x', it.x + ld[0], a.frame, autoKey(), 'easeInOut', safe); const okY = setProp(sh, it.id, 'y', it.y + ld[1], a.frame, autoKey(), 'easeInOut', safe); if (safe && (!okX || !okY)) lockedId = it.id; } });
        if (lockedId) warnDrawLocked(lockedId); break;
      }
      case 'rotate': {
        const an = Math.atan2(p.y - g.piv[1], p.x - g.piv[0]), an0 = Math.atan2(g.p0.y - g.piv[1], g.p0.x - g.piv[0]); let r = g.rot + deg(an - an0) * g.det;
        const rStep = (a.snap.grid || e.shiftKey) ? 15 : (a.settings.xform.angleSnap || 0);
        if (rStep > 0 && !e.altKey) r = Math.round(r / rStep) * rStep;
        const safe = noAnim(); let blocked = false;
        setFx((f: any) => ({ ...f, hud: `${Math.round(r)}°` }));
        a.live((pr) => { if (!setProp(shotOf(pr, a.shotId), g.id, 'rotation', r, a.frame, autoKey(), 'easeInOut', safe)) blocked = true; });
        if (safe && blocked) warnDrawLocked(g.id); break;
      }
      case 'scale': {
        const { lb, arg } = g, delta = apv(inv(g.r0.m), p.x-g.p0.x, p.y-g.p0.y);
        const mid = !g.part && (a.settings.scaleCenter || e.shiftKey || e.altKey);
        const ax = mid ? (lb.x0 + lb.x1) / 2 : arg.includes('w') ? lb.x1 : arg.includes('e') ? lb.x0 : (lb.x0 + lb.x1) / 2, ay = mid ? (lb.y0 + lb.y1) / 2 : arg.includes('n') ? lb.y1 : arg.includes('s') ? lb.y0 : (lb.y0 + lb.y1) / 2;
        const cx = arg.includes('w') ? lb.x0 : arg.includes('e') ? lb.x1 : ax, cy = arg.includes('n') ? lb.y0 : arg.includes('s') ? lb.y1 : ay;
        let kx = cx !== ax ? 1+delta[0]/(cx-ax) : 1, ky = cy !== ay ? 1+delta[1]/(cy-ay) : 1;
        if(g.part){
          const [dx,dy]=apv(g.r0.m,cx-ax,cy-ay), distance=Math.hypot(dx,dy)||1;
          kx=ky=clamp(1+((p.x-g.p0.x)*dx+(p.y-g.p0.y)*dy)/(distance*Math.max(distance,40*k)),.025,50);
        }else if (arg.length === 2 || e.shiftKey) { const u = cx===ax?ky:cy===ay?kx:(kx+ky)/2; kx = ky = u; }
        if (Math.abs(kx) < 0.01) kx = 0.01 * Math.sign(kx || 1); if (Math.abs(ky) < 0.01) ky = 0.01 * Math.sign(ky || 1);
        g.fixed = g.held ? null : [ax, ay];
        const safe = noAnim();
        setFx((f: any) => ({ ...f, hud: `${Math.round(Math.abs(g.sx * kx) * 100)}%` }));
        a.live((pr) => scaleAt(shotOf(pr, a.shotId), g.r0, g.sx * kx, g.sy * ky, ax, ay, a.frame, autoKey(), safe)); break;
      }
      case 'msc': case 'mrot': {
        const stepDeg = (e.shiftKey || a.snap.grid) ? 15 : (a.settings.xform.angleSnap || 0), aa = autoKey(), safeM = noAnim();
        a.live((pr) => {
          const sh = shotOf(pr, a.shotId);
          for (const id of g.ids) {
            const r0 = g.e0.byId.get(id); if (!r0) continue;
            const bb = g.perItem ? worldAABB(r0) : null, c = bb ? { x: (bb.x0 + bb.x1) / 2, y: (bb.y0 + bb.y1) / 2 } : g.c;
            let D: number[];
            if (g.type === 'msc') {
              const k2 = Math.max(0.02, Math.hypot(p.x - c.x, p.y - c.y) / (Math.hypot(g.p0.x - c.x, g.p0.y - c.y) || 1));
              D = [k2, 0, 0, k2, c.x * (1 - k2), c.y * (1 - k2)];
            } else {
              let da = Math.atan2(p.y - c.y, p.x - c.x) - Math.atan2(g.p0.y - c.y, g.p0.x - c.x);
              if (stepDeg > 0 && !e.altKey) da = Math.round(deg(da) / stepDeg) * (stepDeg * Math.PI / 180);
              const cs = Math.cos(da), sn = Math.sin(da); D = [cs, sn, -sn, cs, c.x - cs * c.x + sn * c.y, c.y - sn * c.x - cs * c.y];
            }
            applyWorld(sh, g.e0, id, D, a.frame, aa, safeM);
          }
        });
        break;
      }
      case 'jointtap': {
        if (!g.on && Math.hypot(e.clientX - g.x, e.clientY - g.y) < (e.pointerType === 'touch' ? 8 : 4)) break;
        const sh = a.shot(); setFx((f: any) => ({ ...f, ghost: null }));
        if (g.part) { a.select([g.part]); if (a.rigPull && linked(sh, objOf(sh, g.part))) startPull(g.part, [g.p0.x, g.p0.y]); else startBend(g.p0, g.part); break; }
        g.on = true; const s = spotAt(sh, ev!, g.id, [p.x, p.y]); if (s) a.set({ sel: [g.id], spot: s }); break;
      }
      case 'bend': {
        const an = Math.atan2(p.y + (g.off?.y ?? 0) - g.o[1], p.x + (g.off?.x ?? 0) - g.o[0]); let d = an - g.last; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; g.last = an; g.sum += d;
        if (!g.moved && Math.abs(g.sum) * g.reach * view.zoom < 3) break; g.moved = true;
        let r = g.rot + deg(g.sum) * g.det; if (g.skin) r = ((((r + 180) % 360) + 360) % 360) - 180; if (e.shiftKey) r = Math.round(r / 15) * 15;
        const safe = noAnim(); let blocked = false;
        a.live((pr) => { if (!setProp(shotOf(pr, a.shotId), g.id, 'rotation', r, a.frame, autoKey(), 'easeInOut', safe)) blocked = true; });
        if (safe && blocked) warnDrawLocked(g.id);
        setFx((f: any) => ({ ...f, hud: `${Math.round(r)}°`, angle: { x: (g.piv ?? g.o)[0], y: (g.piv ?? g.o)[1], v: r }, ...(f.pup ? { pup: { ...f.pup, value: Math.round(r) + '°' } } : {}) })); break;
      }
      case 'pull': { const q = pullTip(g.sh, g.ev, g.id, g.from, [p.x + g.dx, p.y + g.dy]); if (!q) break; const safe = noAnim(); a.live((pr) => { const s = shotOf(pr, a.shotId); for (const x of q) setProp(s, x.id, 'rotation', x.rotation, a.frame, autoKey(), 'easeInOut', safe); }); setFx((f: any) => ({ ...f, hud: t('Puxar 2×') })); break; }
      case 'rigmove': { if (g.pivot && !g.moved && !now) { if (Math.hypot(p.x - g.p0.x, p.y - g.p0.y) * view.zoom < 3) break; } g.moved = true; // só aceita lugares dentro do desenho; fora dele fica no último que serviu
        const snapPiv = (q: Pt): Pt => {
          if (!g.pivot || !(a.settings.xform.pivotSnap || e.shiftKey) || !g.r) return q;
          const lb = localBox(g.r); if (!lb) return q;
          const mx = (lb.x0 + lb.x1) / 2, my = (lb.y0 + lb.y1) / 2;
          const pts = [[lb.x0, lb.y0], [lb.x1, lb.y0], [lb.x1, lb.y1], [lb.x0, lb.y1], [mx, lb.y0], [mx, lb.y1], [lb.x0, my], [lb.x1, my], [mx, my]].map(([x, y]) => ap(g.r.m, x, y));
          let best: Pt = q, bd = 18 * k;
          for (const [px, py] of pts) { const d = Math.hypot(px - q.x, py - q.y); if (d < bd) { bd = d; best = { x: px, y: py }; } }
          return best;
        };
        const put = (qq: Pt) => { const q = snapPiv(qq); let done = true; a.live((pr) => { const s = shotOf(pr, a.shotId); if (g.what === 'anchor') moveAnchor(s, g.ev, g.id, q.x, q.y); else done = moveJoint(s, g.ev, g.id, q.x, q.y); }); return done; }, q = { x: p.x + g.dx, y: p.y + g.dy };
        if (put(q)) g.ok = q; else if (g.ok) put(g.ok); break;
      }
      case 'bonerot': {
        const an = Math.atan2(p.y - g.o[1], p.x - g.o[0]), det = Math.sign(g.pm[0] * g.pm[3] - g.pm[1] * g.pm[2]) || 1; let r = g.rot0 + deg(an - g.a0) * det;
        if (e.shiftKey) r = Math.round(r / 5) * 5;
        const safe = noAnim();
        a.live((pr) => setProp(shotOf(pr, a.shotId), g.id, 'rotation', r, a.frame, autoKey(), 'easeInOut', safe)); setFx((f: any) => ({ ...f, hud: `${Math.round(r)}°` })); break;
      }
      case 'bone': {
        const dx = p.x - g.p0.x, dy = p.y - g.p0.y, len = Math.hypot(dx, dy) / Math.sqrt(Math.abs(g.pm[0] * g.pm[3] - g.pm[1] * g.pm[2]) || 1); const v = apv(inv(g.pm), dx, dy);
        a.live((pr) => { const o = objOf(shotOf(pr, a.shotId), g.id)!; o.d.len = Math.max(4, len); o.p.rotation = deg(Math.atan2(v[1], v[0])) - 90; }); break;
      }
      case 'irisnode': {
        const lp = ap(g.invW, p.x, p.y);
        a.live((pr) => { const c2 = ensureCamIris(shotOf(pr, a.shotId)); if (!c2.path) return; const n = c2.path.n[g.idx]; if (n) { n.x = lp[0]; n.y = lp[1]; } });
        break;
      }
      case 'camdrag': {
        const c0 = g.c0; const aa = autoKey(); const safe = noAnim();
        if (!g.arg) { const dx = p.x - g.p0.x, dy = p.y - g.p0.y; if (!g.begun) { a.begin(); g.begun = true; } a.live((pr) => { const sh = shotOf(pr, a.shotId); setProp(sh, 'camera', 'x', c0.x - dx, a.frame, aa, 'easeInOut', safe); setProp(sh, 'camera', 'y', c0.y - dy, a.frame, aa, 'easeInOut', safe); }); }
        else if (g.arg === 'rot') { const an = Math.atan2(p.y - c0.y, p.x - c0.x), an0 = Math.atan2(g.p0.y - c0.y, g.p0.x - c0.x); a.live((pr) => setProp(shotOf(pr, a.shotId), 'camera', 'rotation', c0.rotation - deg(an - an0), a.frame, aa, 'easeInOut', safe)); }
        else { const z = clamp(c0.zoom * (Math.hypot(g.p0.x - c0.x, g.p0.y - c0.y) / (Math.hypot(p.x - c0.x, p.y - c0.y) || 1)), 0.1, 20); a.live((pr) => setProp(shotOf(pr, a.shotId), 'camera', 'zoom', z, a.frame, aa, 'easeInOut', safe)); }
        break;
      }
      case 'node': {
        if(!g.moved&&Math.hypot(p.x-g.p0.x,p.y-g.p0.y)*view.zoom<(e.pointerType==='touch'?4:1))break;
        g.moved=true;
        const lp0 = ap(g.inv, g.p0.x, g.p0.y), lp = ap(g.inv, p.x, p.y), dx = lp[0] - lp0[0], dy = lp[1] - lp0[1]; let pd: PathData;
        if (g.kind === 'node') {
          pd = dragNodes(g.r, g.pd0, g.sel, dx, dy);
          if (g.sym && g.sym !== 'none') pd = applyNodeDragSym(pd, g.pd0, g.sel, g.sym, g.symCenter);
        } else {
          const q = g.pd0.n[g.idx], [hx, hy] = restVector(g.r, g.pd0, g.idx, dx, dy);
          pd = JSON.parse(JSON.stringify(g.pd0)); if(e.altKey)pd.n[g.idx].t='c';
          pd = moveHandle(pd, g.idx, g.kind === 'hin' ? 'i' : 'o', (g.kind === 'hin' ? q.ix : q.ox) + hx, (g.kind === 'hin' ? q.iy : q.oy) + hy);
          if (g.sym && g.sym !== 'none') pd = applyHandleDragSym(pd, g.pd0, g.idx, g.kind === 'hin' ? 'in' : 'out', g.sym, g.symCenter);
        }
        const safe = noAnim(), aa = autoKey(), interp = (a.settings.interp as any) || 'easeInOut'; let blocked = false;
        a.live((pr) => { if (!setPath(shotOf(pr, a.shotId), g.id, pd, a.frame, safe, aa, interp)) blocked = true; });
        if (safe && blocked) warnDrawLocked(g.id); break;
      }
      case 'create': updateCreate(p, e.shiftKey); break;
      case 'marquee': setFx((f: any) => ({ ...f, marq: { x0: g.p0.x, y0: g.p0.y, x1: p.x, y1: p.y } })); break;
      case 'lasso': g.pts.push([p.x, p.y]); setFx((f: any) => ({ ...f, lasso: [...g.pts] })); break;
      case 'erase': eraseAt(e.clientX,e.clientY,e.pointerType==='touch'); break;
      case 'brush': g.pts.push([p.x, p.y]); g.pr.push(e.pressure || 0.5); setFx((f: any) => ({ ...f, stroke: stabilize([...g.pts],g.smoothing) })); break;
      case 'pen': {
        if(g.finish!==undefined&&Math.hypot(p.x-g.finishDown.x,p.y-g.finishDown.y)*view.zoom>10){
          const original=g.finishDown;delete g.finish;delete g.finishDown;penDown(original,false,e.pointerType==='touch',undefined,true);inspect(e,p);
        }
        if (!g.drag) break; const pp = g.m ?? mul(g.pm, localMat({ x: g.o0[0], y: g.o0[1], px: 0, py: 0 })); g.m = pp;
        const dl = apv(inv(pp), p.x - g.down.x, p.y - g.down.y); if (Math.hypot(p.x - g.down.x, p.y - g.down.y) * view.zoom < 4) break;
        lastTap.current.t = 0;
        g.edit??=e.pointerType==='touch'&&performance.now()-g.since<320?'position':'handle';
        a.live((pr) => {
          const n = objOf(shotOf(pr, a.shotId), g.id)!.d.path.n; const q = n[n.length - 1];
          if(g.edit==='position'){q.x=g.anchor[0]+dl[0];q.y=g.anchor[1]+dl[1];}
          else {q.ox = dl[0]; q.oy = dl[1]; q.ix = -dl[0]; q.iy = -dl[1]; q.t = 'y';}
        }); break;
      }
    }
    if (EDITS.has(g.type) && (g.moved || ['create', 'bone', 'camdrag'].includes(g.type))) { lastTap.current.t = 0; busy(); } // mexer numa peça também não é meio toque duplo
  };

  // Keep moving the viewport under a stationary finger, in screen pixels.
  const replay=useRef(moveNow);replay.current=moveNow;
  const inspecting=!!lens;
  useEffect(()=>{
    if(!inspecting)return;
    let raf=0, start=performance.now(),last=start;
    const tick=(now:number)=>{
      const id=lensPointer.current, b=wrap.current?.getBoundingClientRect(), pt=id!=null&&ptrs.current.get(id);
      if(!pt||!b)return;
      const dt=Math.min(32,now-last);last=now;
      const speed=(d:number,n:number)=>Math.sign(d-n/2)*Math.pow(clamp(1-Math.min(d,n-d)/42,0,1),2);
      const dx=speed(pt.x-b.left,b.width),dy=speed(pt.y-b.top,b.height);
      const a=app(),v=a.view,r=-v.rot*Math.PI/180,f=dt*.19/v.zoom*Math.min(1,(now-start-180)/320);
      if(f>0&&(dx||dy)&&a.viewMode==='edit'&&G.current?.type==='pen'&&G.current?.drag&&G.current?.edit!=='handle'){
        G.current.edit='position';
        const lim=(from:number,to:number,half:number,screen:number)=>{
          const margin=Math.max(0,(screen/2-90)/v.zoom);
          return clamp(to,Math.min(-margin,from),Math.max(half*2+margin,from));
        };
        const x=lim(v.x,v.x+f*(dx*Math.cos(r)-dy*Math.sin(r)),W/2,b.width),y=lim(v.y,v.y+f*(dx*Math.sin(r)+dy*Math.cos(r)),H/2,b.height);
        if(v.x!==x||v.y!==y){a.set({view:{...v,x,y}});
        replay.current({pointerType:'touch',pointerId:id,clientX:pt.x,clientY:pt.y,pressure:.5,shiftKey:false,altKey:false,target:wrap.current!} as Ptr);}
      }
      raf=requestAnimationFrame(tick);
    };raf=requestAnimationFrame(tick);return ()=>cancelAnimationFrame(raf);
  },[inspecting]);
  const up = (e: React.PointerEvent) => { flush(); try { release(e); } finally { if (G.current?.type !== 'pinch' && !ptrs.current.size) idle(); } };
  const release = (e: React.PointerEvent) => {
    if (lensPointer.current === e.pointerId) hideLens();
    if (!ptrs.current.has(e.pointerId)) return;
    ptrs.current.delete(e.pointerId);
    if(penTouch.current && e.type!=='pointerup'){restorePen();return;}
    penTouch.current=null;
    const g = G.current; const a = app();
    // RC8: um toque cancelado pelo sistema (o navegador assumiu o deslize) nunca conta como toque num card.
    if (g?.type === 'pup' && e.type !== 'pointerup') { G.current = null; return; }
    if (!g) return;
    if (g.type === 'parts') {
      G.current=null;
      if(e.type==='pointercancel' || Math.hypot(g.x-e.clientX,g.y-e.clientY)>12) return;
      const hits=new Set<string>();
      for(const radius of g.touch?[0,8,15]:[0]) for(let i=0;i<(radius?8:1);i++) {
        const angle=i*Math.PI/4;
        for(const el of document.elementsFromPoint(g.x+radius*Math.cos(angle),g.y+radius*Math.sin(angle))) {
          if(!sceneG.current?.contains(el)) continue;
          const id=el.closest('[data-id]')?.getAttribute('data-id');
          if(id&&editable(ev!,id)) hits.add(id);
        }
      }
      if(!hits.size&&ev){const item=segmentTarget(ev,toScene(g.x,g.y),(g.touch?15:4)*k);if(item)hits.add(item.id);}
      if(ev){const q=toScene(g.x,g.y);for(const id of [...hits]){const r=ev.byId.get(id);if(r?.skin)hits.add(partUnder(r,q.x,q.y));}}
      if(!hits.size) { a.set({sel:[],nodeSel:[],precision:false}); return; }
      for(const id of hits) {const parent=ev?.byId.get(id)?.o.parent;if(parent&&editable(ev!,parent)) hits.add(parent);}
      if(hits.size===1){a.select([...hits]);a.set({focus:null});}
      else a.set({candidates:[...hits]});
      return;
    }
    if (g.type === 'pinch') {
      if (ptrs.current.size < 2) {
        G.current=g.pen??null;
        if(g.pen)setFx({}); // Repaint the handles as soon as the pinch ends.
      }
      return;
    }
    if(e.type!=='pointerup'){
      if(!['pan','segment','brush','marquee','lasso','erase','pup','pupcard','joinpt','joinpick'].includes(g.type))a.cancel();
      a.set(selection.current??{});G.current=g.pen??null;setPanning(false);setFx({});return;
    }
    const p = toScene(e.clientX, e.clientY);
    switch (g.type) {
      case 'pan': setPanning(false);G.current = g.pen??null; break;
      case 'segment': {
        G.current=null;
        if(Math.hypot(e.clientX-g.x,e.clientY-g.y)>11){lastSegment.current=null;break;}
        const prev=lastSegment.current,now=performance.now(),{id,seg,t}=g.near;
        if(prev&&prev.id===id&&prev.seg===seg&&now-prev.t<420&&Math.hypot(g.x-prev.x,g.y-prev.y)<22){
          const {ev}=cur(),pd=pathOf(ev,id);
          if(pd&&t>.02&&t<.98){const res=applySplitSegSym(pd,seg,t,a.nodeSym);let blocked=false;a.mutate('Adicionar nó',pr=>{blocked=!setPath(shotOf(pr,a.shotId),id,res.pd,a.frame,noAnim(),autoKey(),(a.settings.interp as any)||'easeInOut');});if(blocked)warnDrawLocked(id);else a.set({nodeSel:res.sel,nodeSegment:null});}
          lastSegment.current=null;
        }else lastSegment.current={id,seg,t:now,x:g.x,y:g.y};
        break;
      }
      case 'guide': { const gd = shotOf(a.project!, a.shotId).guides.find((x) => x.id === g.gid); const off = gd && (g.axis === 'h' ? p.y < -2000 || p.y > H + 2000 : false); a.live((pr) => { const sh = shotOf(pr, a.shotId); const gg = sh.guides.find((x) => x.id === g.gid); const rw = wrap.current!.getBoundingClientRect(); if (gg && (off || (g.axis === 'h' && e.clientY < rw.top + 20) || (g.axis === 'v' && e.clientX < rw.left + 20))) sh.guides = sh.guides.filter((x) => x.id !== g.gid); }); a.end('Guia'); G.current = null; break; }
      case 'pupcard': { G.current = null; if (g.moved) break; const spots = { ...a.puppetSpots }; if (g.again && spots[g.id]) { delete spots[g.id]; a.set({ puppetSpots: spots }); } else a.toast(t('Arraste ⠿ para mudar o card de lugar; dois toques repõem.')); break; }
      case 'pup': { // toque simples no nome: escolhe a parte; outra vez, abre o grupo ou larga-a; duas vezes seguidas, muda o nome
        if (g.stage) { G.current = null; if (g.remote) a.set({ sel: [] }); break; } // RC10: toque no palco; no vazio larga a parte
        G.current = null; if (g.scrolled) break; const sh = a.shot(), o = objOf(sh, g.id), group = o?.type === 'group' && !hasJoints(sh, o) && !linked(sh, o); if (!o) break;
        if (!g.name) { const act = ({ puprot: 'rot', pupmove: 'move', pupscale: 'scale', puppull: 'pull' } as Record<string, any>)[g.kind]; if (act) a.setSettings({ pupAct: act }); break; }
        if (g.again) { a.select([o.id]); void askName(t('Nome da parte'), o.name).then((n) => { if (n && n !== o.name) app().mutate('Renomear', (pr) => { objOf(shotOf(pr, a.shotId), o.id)!.name = n; }); }); break; }
        if (g.was) a.set(group ? { puppetOpen: a.puppetOpen.includes(o.id) ? a.puppetOpen.filter((x) => x !== o.id) : [...a.puppetOpen, o.id] } : { sel: [] });
        else { a.select([o.id]); a.set({ ...(group ? { puppetOpen: [...new Set([...a.puppetOpen, o.id])] } : {}), ...(['select', 'joint'].includes(a.tool) ? {} : { tool: 'select' as const }) }); }
        break;
      }
      case 'extend':
        G.current = null;
        // Um toque ao lado do ponto é de quem está a desenhar: a Caneta põe ali o nó. Só o próprio ponto fala de extensão.
        if (!g.moved && a.tool === 'pen' && g.off > (g.touch ? 9 : 6)) { a.cancel(); a.set({ dirty: selection.current.dirty }); setFx({}); penDown(g.p0, false, g.touch); const n = G.current as any; if (n?.type === 'pen' && n.drag) { n.drag = false; a.rebase(); future.current = []; anchors.current.push({ g: { ...n }, project: app().project, dirty: true }); a.set({ penCount: n.nodes, penFuture: 0 }); } break; }
        if (!g.moved) { a.cancel(); a.set({ dirty: selection.current.dirty }); setFx({ grip: g.s.corner }); setTimeout(() => setFx((f: any) => (f.grip === g.s.corner && !G.current ? {} : f)), 1700); a.toast(t('Arraste o ponto para estender as linhas. O canto oposto fica preso.')); break; }
        a.rebase(); a.live((pr) => recenter(shotOf(pr, a.shotId), g.s.id)); a.end('Estender'); setFx({}); break;
      case 'joinpt': G.current = null; break;
      case 'joinpick': {
        G.current = null; setFx((f: any) => ({ ...f, link: null })); if (!g.far) { joinPick(g.piece); break; }
        const under = document.elementsFromPoint(e.clientX, e.clientY), tag = under.map((q) => q.closest('[data-h^="pup:"]')?.getAttribute('data-h')).find(Boolean), to = tag ? tag.slice(4) : pieceOf(a.shot(), pick(under.find((q) => sceneG.current?.contains(q)) ?? null, true, ev!, p), a.focus);
        if (to && to !== g.piece) joinPick(to, g.piece); else joinPick(g.piece); break;
      }
      case 'move': case 'rotate': case 'scale': case 'msc': case 'mrot': case 'bonerot': case 'node': case 'bend': case 'pull': case 'rigmove': case 'pupscale':
        if (g.twice && !g.moved) { a.end('Mover'); G.current = null; g.twice(); break; }
        // Base esticada num só sentido: a medida passa para o desenho, para o que está unido a ela continuar a girar rígido.
        if (g.type === 'scale') { const sh = a.shot(); if (sh.objects.some((q) => q.parent === g.id && isPin(sh, q))) { a.rebase(); a.live((pr) => { evenScale(shotOf(pr, a.shotId), g.id); }); } }
        if (g.pivot && !g.moved && g.far) { const q = p; a.live((pr) => { const s = shotOf(pr, a.shotId); if (g.what === 'anchor') moveAnchor(s, g.ev, g.id, q.x, q.y); else moveJoint(s, g.ev, g.id, q.x, q.y); }); }
        a.end(g.pivot ? 'Editar pivô' : g.type === 'move' ? 'Mover' : g.type === 'bend' || g.type === 'pull' ? 'Dobrar' : g.type === 'rigmove' ? 'Ajustar articulação' : g.type === 'rotate' || g.type === 'mrot' || g.type === 'bonerot' ? 'Rodar' : g.type === 'node' ? 'Editar nós' : 'Escalar'); G.current = null; setFx((f: any) => ({ ...f, lines: [],target:null,angle:null,pup:null,grip:null,ghost:null,turn:false }));
        // Quem começa costuma posar antes de haver chaves e estranha que tudo mude: explica uma vez.
        if ((g.type === 'bend' || g.type === 'pull') && a.mode === 'anim' && !autoKey() && !a.shot().tracks[g.id]?.rotation && !told.current) { told.current = true; a.toast(t('Ainda sem chaves: esta pose vale para todos os quadros. Toque em ◆ para a gravar neste.')); }
        break;
      case 'jointtap': {
        G.current = null; if (g.on) break; const sh = a.shot(), l = lastSpot.current, now = performance.now(), twice = a.spot && now - l.t < 420 && Math.hypot(e.clientX - l.x, e.clientY - l.y) < 22; lastSpot.current = { t: now, x: e.clientX, y: e.clientY };
        if (twice) { makeBend(a.spot); break; } // segundo toque no mesmo sítio: cria já
        if (g.part && a.sel[0] !== g.part) { a.select([g.part]); break; } // primeiro escolhe a parte; outro toque nela propõe mais uma dobra
        const s = spotAt(sh, ev!, g.id, [p.x, p.y]); if (!s) a.toast(t(bendProblem(sh, objOf(sh, g.id)) || 'Toque mais longe da ponta para criar a dobra.')); a.set({ sel: [g.part ?? g.id], spot: s }); break;
      }
      case 'irisnode': a.end('Editar nós da abertura'); G.current = null; break;
      case 'camdrag': if (g.begun || g.arg) a.end('Câmara'); G.current = null; break;
      case 'create': endCreate(); break;
      case 'erase': {
        const ids=[...g.ids] as string[];G.current=null;setFx({});
        if(ids.length){a.mutate('Borracha',pr=>{const sh=shotOf(pr,a.shotId);deleteObjs(sh,ids,a.frame,fps);});a.set({sel:a.sel.filter(id=>!ids.includes(id))});}
        break;
      }
      case 'bone': { const o = objOf(a.shot(), g.id); if (o && o.d.len < 8) a.cancel(); else { a.end('Criar osso'); a.select([g.id]); } G.current = null; break; }
      case 'marquee': case 'lasso': {
        const { ev: e2 } = cur(); setFx((f: any) => ({ ...f, marq: null, lasso: null }));
        const m = fx.marq; let hit: string[] = [];
        if (g.type === 'marquee' && m) {
          const bx = { x0: Math.min(m.x0, p.x), y0: Math.min(m.y0, p.y), x1: Math.max(m.x0, p.x), y1: Math.max(m.y0, p.y) };
          if (g.nodesOnly) { const r = e2.byId.get(a.sel[0]), pd = r && pathOf(e2, a.sel[0]); if (r && pd) a.set({ nodeSel: pd.n.map((q, i) => [i, seenAt(r, i, q.x, q.y)] as [number, number[]]).filter(([, w]) => w[0] >= bx.x0 && w[0] <= bx.x1 && w[1] >= bx.y0 && w[1] <= bx.y1).map(([i]) => i) }); G.current = null; break; }
          if (Math.abs(bx.x1 - bx.x0) * view.zoom > 4 || Math.abs(bx.y1 - bx.y0) * view.zoom > 4)
            for (const r of e2.byId.values()) { if (!r.o.visible || r.o.locked || r.o.type === 'ctrl' || !inFocus(r) || !isTemporallyVisible(e2, r.o.id)) continue; const b = worldAABB(r); if (b && b.x1 >= bx.x0 && b.x0 <= bx.x1 && b.y1 >= bx.y0 && b.y0 <= bx.y1) hit.push(r.o.id); }
        } else if (g.type === 'lasso' && g.pts.length > 3) { for (const r of e2.byId.values()) { if (!r.o.visible || r.o.locked || r.o.type === 'ctrl' || !inFocus(r) || !isTemporallyVisible(e2, r.o.id)) continue; const b = worldAABB(r); if (b && pointInPoly([(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2], g.pts)) hit.push(r.o.id); } }
        if (!hit.length && g.tap && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 6) hit = [g.tap]; // toque dentro de uma forma vazia
        if (hit.length) a.select(hit, g.add); G.current = null; break;
      }
      case 'brush': {
        const pts = stabilize(g.pts,g.smoothing); setFx((f: any) => ({ ...f, stroke: null })); G.current = null;
        if (pts.length < 2) break;
        const { sh, ev: e2 } = cur(); const par = a.focus && objOf(sh, a.focus) ? a.focus : null, pm = par ? e2.byId.get(par)!.m : I, ip = inv(pm);
        const lp = pts.map(([x, y]) => ap(ip, x, y)); const pd = fitPoints(rdp(lp as [number, number][], 1.2 * k), false, 1.5 * k);
        const ink = a.tool === 'ink', avg = g.pr.reduce((s: number, v: number) => s + v, 0) / g.pr.length, w = a.toolOpts.brush * (ink ? (e.pointerType === 'pen' ? 0.5 + avg * 1.2 : 1.3) : 1);
        const o = newObj('path', freshName(sh, ink ? 'Tinta' : 'Pincel'), { fill: 'none', stroke: a.toolOpts.stroke, strokeWidth: w }, { path: pd, paint: { k: 'none' } }, par);
        if (ink) o.d.stroke = { ...o.d.stroke, vs: 0.12, ve: 1 };
        const { path, cx, cy } = recenterPath(pd); o.d.path = path; o.p.x = cx; o.p.y = cy;
        a.mutate('Pincel', (pr) => addObj(shotOf(pr, a.shotId), o)); a.select([o.id]); break;
      }
      case 'pen':
        if(g.finish!==undefined)finishPen(g.finish);
        else if(g.drag){g.drag=false;a.rebase();future.current=[];anchors.current.push({g:{...g},project:a.project,dirty:a.dirty});a.set({penCount:g.nodes,penFuture:0});}
        break;
    }
  };
  // roda do rato: zoom
  useEffect(() => {
    const el = wrap.current!;
    const f = (e: WheelEvent) => { e.preventDefault(); measureRect(); const a = app(), s0 = toScene(e.clientX, e.clientY); const z = clamp(a.view.zoom * Math.exp(-clamp(e.deltaY*(e.deltaMode===1?24:e.deltaMode===2?100:1),-110,110)*0.00082), 0.03, 40); const r = rect.current, dx = e.clientX - r.left - r.width / 2, dy = e.clientY - r.top - r.height / 2, ar = (-a.view.rot * Math.PI) / 180; a.set({ view: { ...a.view, zoom: z, x: s0.x - (dx * Math.cos(ar) - dy * Math.sin(ar)) / z, y: s0.y - (dx * Math.sin(ar) + dy * Math.cos(ar)) / z } }); };
    el.addEventListener('wheel', f, { passive: false });
    const kd = (e: KeyboardEvent) => { if (e.code === 'Space' && !(e.target as HTMLElement)?.matches?.('input,textarea,select,button')) { space.current = true; } };
    const ku = (e: KeyboardEvent) => { if (e.code === 'Space') space.current = false; };
    addEventListener('keydown', kd); addEventListener('keyup', ku);
    return () => { el.removeEventListener('wheel', f); removeEventListener('keydown', kd); removeEventListener('keyup', ku); };
  }, [toScene]);

  const hands = useRef<any>(null);
  // Quem pega numa ferramenta de desenho com uma peça já escolhida quer desenhar outra: os cantos de extensão são só da peça
  // feita com a ferramenta na mão. (A Caneta é exceção: é ela que continua uma linha já existente.)
  const picked = useRef({ tool, sel: sel[0] }); if (picked.current.tool !== tool) picked.current = { tool, sel: sel[0] };
  // As barras flutuantes passam para o outro lado do palco quando iam tapar a peça escolhida.
  useEffect(() => {
    if (fx.busy || !ev) return; const b = viewMode === 'edit' ? sel.reduce<Box | null>((q, id) => { const r = ev.byId.get(id); return r ? unionBox(q, worldAABB(r)) : q; }, null) : null; if (!b) return setBarSide('bottom');
    const c = corners(b).map(([x, y]) => toScreen({ x, y })), y0 = Math.min(...c.map((q) => q.y)), y1 = Math.max(...c.map((q) => q.y)), across = Math.min(...c.map((q) => q.x)) < size.w / 2 + 190 && Math.max(...c.map((q) => q.x)) > size.w / 2 - 190;
    setBarSide(across && y1 > size.h - 74 && y0 < size.h && y0 > 74 ? 'top' : 'bottom');
  }, [ev, sel, view, size, viewMode, fx.busy]);

  if (!project || !shot || !ev) return null;
  // ---------- overlays ----------
  const selR = sel.map((id) => ev.byId.get(id)).filter(Boolean) as R[];
  const hs = HS * k;
  const overlay: React.ReactNode[] = [];
    /** 1 de perto; encolhe quando os nós ficam juntos no ecrã, para as marcas não taparem o caminho. */
  const markScale=(pd:PathData,m:number[])=>{
    const q=pd.n.map(n=>ap(m as any,n.x,n.y));if(q.length<2)return 1;
    let len=0;for(let i=1;i<q.length;i++)len+=Math.hypot(q[i][0]-q[i-1][0],q[i][1]-q[i-1][1]);
    return clamp(len/(q.length-1)*view.zoom/110,.28,1);
  };
  const partTools=S.parts&&mode==='draw'&&tool==='select'&&!S.zen;
  // Cordas da Marionete, em píxeis de ecrã. Durante um puxão os nomes ficam parados; só a corda puxada acompanha o dedo.
  const coarse = settings.ctl >= 38 || size.w < 700, scr = ([x, y]: [number, number]): [number, number] => { const q = toScreen({ x, y }); return [q.x, q.y]; };
  const gripsOfPart = (id: string) => { const o = objOf(shot, id); return !o || tool === 'join' ? [] : ['puprot', ...(isBend(shot, o) || o.type === 'bone' ? [] : ['pupmove']), ...((mode === 'draw' || mode === 'anim') && !isBend(shot, o) && o.type !== 'bone' && o.type !== 'ctrl' ? ['pupscale'] : [])]; };
  const pupFoot = sel.length > 0 || ['joint', 'join'].includes(tool) ? (coarse ? 58 : 54) : 4; let pup: { tags: PupTag[]; more: number } = { tags: [], more: 0 };
  /** Onde a corda da parte `id` prende neste momento, em píxeis do palco. */
  const hook = (id: string) => { const q = spotOf(shot, ev, id, S.rigAdjust); return q && scr(q); };
  if (pupOn && !pupBar && wrap.current) {
    if (fx.busy && pupLast.current.length) { const id = fx.pup?.id ?? (sel.length === 1 ? sel[0] : ''), q = id && hook(id); pup.tags = placeTags(pupLast.current, S.puppetSpots, size).map((g) => (g.id !== id || !q ? g : { ...g, ax: q[0], ay: q[1], ...(fx.pup?.id === id ? { sx: fx.pup.x, sy: fx.pup.y } : {}) })); }
    else { const dock = document.querySelector('.puppetDock'); pup = layTags(pupItems, scr, size, { touch: coarse, bottom: pupFoot, corner: 54, cornerW: dock ? Math.max(54, Math.ceil(dock.getBoundingClientRect().right - rect.current.left) + 8) : size.w < 520 ? 170 : size.w < 900 ? 256 : 122, grips: () => [], view: pupView, at: pupAt, cap: coarse ? (size.w < 520 ? 5 : 7) : 8 }); pup.tags = pupLast.current = placeTags(pup.tags, S.puppetSpots, size); }
  }
  const nudge = (id: string, by: number) => S.mutate('Rodar', (pr) => { const r = ev.byId.get(id); if (r) setProp(shotOf(pr, S.shotId), id, 'rotation', (r.p.rotation || 0) + by, frame, autoKey(), 'easeInOut', noAnim()); }), angleOf = (id: string) => ev.byId.get(id)?.p.rotation ?? 0;
  hands.current = { down, move, up, grips: gripsOfPart, angle: angleOf, nudge };
  const strung = pupOn && pupBar && !phone && sel.length === 1 && !fx.marq && pupParts.some((i) => i.id === sel[0]) ? hook(sel[0]) : null;
  // RC9: linhas que saem do botão da Marionete, uma por parte à vista (PuppetReel). As contas fazem-se quando a animação arranca.
  if (pupOn) reel.current = () => {
    const tagOf = new Map(pup.tags.map((g) => [g.id, g])), out: ReelLine[] = [], b = rect.current;
    for (const q of puppetParts(shot, { focus: S.focus, sel, open: S.puppetOpen, rig: mode === 'rig' })) {
      if (out.length >= 24) break; const tag = tagOf.get(q.id), at = tag ? ([tag.ax, tag.ay] as [number, number]) : hook(q.id); if (!at || at[0] < -24 || at[1] < -24 || at[0] > b.width + 24 || at[1] > b.height + 24) continue;
      out.push({ id: q.id, a: at, s: tag ? [tag.sx, tag.sy] : null, keep: phone ? false : pupBar ? sel.length === 1 && sel[0] === q.id : !!tag && (pupCords === 'all' || tag.sel) });
    }
    return out;
  };
  // RC9: mãos do painel flutuante — os sliders gravam como qualquer gesto do palco (desfazer, chaves automáticas).
  const padCtl: PadCtl = {
    begin: () => { padFrom.current = cur().ev; app().begin(); }, end: (label) => app().end(label),
    apply: (id, patch) => { const a = app(), r0 = padFrom.current?.byId.get(id), safe = noAnim(); a.live((pr) => { const sh = shotOf(pr, a.shotId); if (r0 && 'scaleX' in patch) { scaleCentered(sh, r0, patch.scaleX, patch.scaleY ?? patch.scaleX, a.frame, autoKey(), safe); return; } for (const [prop, v] of Object.entries(patch)) setProp(sh, id, prop, v, a.frame, autoKey(), 'easeInOut', safe); }); },
    local: (id, dx, dy) => { const { ev: e } = cur(), r = e.byId.get(id); if (!r) return [dx, dy]; const v = apv(inv(parentM(e, r.o)), dx, dy); return [v[0], v[1]]; },
  };
  const flipPivot = () => S.set({ pivotEdit: !S.pivotEdit, tool: 'select' });
  const padPose = (id: string) => { const r = ev.byId.get(id); return r ? { rot: r.p.rotation || 0, sx: r.p.scaleX ?? 1, sy: r.p.scaleY ?? 1, x: r.p.x || 0, y: r.p.y || 0 } : null; };
  const controller=(key:string,from:number[],dx:number,dy:number,handle:string,description:string)=>{
    const b=rect.current;
    const q=toScreen({x:from[0],y:from[1]}),p=toScene(b.left+clamp(q.x+dx,25,size.w-25),b.top+clamp(q.y+dy,25,size.h-25));
    const move=handle==='partmove';
    return <g key={key}><line x1={from[0]} y1={from[1]} x2={p.x} y2={p.y} stroke="var(--accent)" strokeWidth={k} pointerEvents="none"/>
      <g data-part-control="" data-h={handle} aria-label={description} className="partControl" transform={`translate(${p.x} ${p.y}) scale(${k}) rotate(${-view.rot})`} style={{cursor:move?'move':'nwse-resize'}}>
        <title>{description}</title><rect x="-21" y="-21" width="42" height="42" rx="5" fill="transparent"/>
        <rect x="-13" y="-13" width="26" height="26" rx="4" fill="var(--panel)" stroke="var(--accent)" strokeWidth="1.5"/>
        <path d={move?'M-8 0H8M0 -8V8M-8 0l3 -3m-3 3 3 3M8 0L5 -3m3 3-3 3M0 -8l-3 3m3-3 3 3M0 8l-3-3m3 3 3-3':'M-7 7L7 -7M-7 1v6h6M1 -7h6v6'} fill="none" stroke="var(--accent)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" pointerEvents="none"/>
      </g></g>;
  };
  // Membro com dobra: uma parte de baixo mostra só os pontos; a de cima mantém a caixa, que mexe o membro inteiro.
  const rigPart = viewMode === 'edit' && !playing && sel.length === 1 && ['select', 'joint', 'marquee', 'lasso'].includes(tool) ? partOf(shot, sel[0]) : null, rigTop = rigPart?.id === sel[0] ? rigRoot(shot, sel[0]) : null, lower = !!rigTop && linked(shot, rigPart) && (isBend(shot, rigPart) || mode !== 'draw');
  // Com uma ferramenta de desenho na mão, a área do objeto traz pontos para estender as linhas (ver stretch.tsx).
  const stretching = viewMode === 'edit' && !playing && mode === 'draw' && DRAWING.has(tool) && (tool === 'pen' || sel[0] !== picked.current.sel) && !fx.stroke && !S.penActive && selR.length === 1 && !['bone', 'ctrl'].includes(selR[0].o.type) && editable(ev, selR[0].o.id);
  let box: { cs: XY[]; grips: Grip[] } | null = null;
  if (viewMode === 'edit' && tool !== 'eyedrop' && tool !== 'joint' && tool !== 'join' && !stretching && !lower && !S.penActive && !(phone && playing) && selR.length && !(tool === 'node' && selR[0].o.type === 'path')) {
    const act = ['select', 'marquee', 'lasso'].includes(tool) && !fx.busy;
    if (selR.length === 1) {
      const r = selR[0], lb = r.o.type === 'ctrl' ? null : localBox(r);
      if (lb) {
        const cs = corners(lb).map(([x, y]) => ap(r.m, x, y)) as XY[], can = act && editable(ev, r.o.id), mid = (a: XY, b: XY): XY => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        box = { cs, grips: can && !partTools && !phone ? selectionGrips(cs, k, FINGER, true) : [] };
        if (can && partTools) {
          const shift = toScreen({ x: cs[2][0], y: cs[2][1] }).x > size.w - 48 ? -26 : 26;
          overlay.push(controller('part-move', mid(cs[3], cs[0]), shift < 0 ? 32 : -32, 0, 'partmove', 'Mover parte seleccionada'), controller('part-scale', cs[2], shift, 24, 'partscale:se', 'Escalar parte proporcionalmente'));
          if (Math.hypot(cs[2][0] - cs[1][0], cs[2][1] - cs[1][1]) * view.zoom > 92) overlay.push(controller('part-width', mid(cs[1], cs[2]), 22, -10, 'sc:e', 'Redimensionar largura'));
          if (Math.hypot(cs[2][0] - cs[3][0], cs[2][1] - cs[3][1]) * view.zoom > 92) overlay.push(controller('part-height', mid(cs[2], cs[3]), -15, 25, 'sc:s', 'Redimensionar altura'));
        }
        // O pivô só interessa a quem o está a pôr ou a girar a peça em torno dele.
        const pv = ap(r.m, r.p.px || 0, r.p.py || 0); if ((tool === 'pivot' || fx.turn) && !S.pivotEdit) overlay.push(<PivotMark key="pv" x={pv[0]} y={pv[1]} k={k} />);
      }
    } else {
      const b = selBoxOf(ev, topLevel(shot, sel));
      if (b) {
        const cs = corners(b) as XY[]; box = { cs, grips: act && !partTools && !phone ? selectionGrips(cs, k, FINGER, false) : [] };
        if (act && partTools) overlay.push(controller('multi-move', [b.x0, (b.y0 + b.y1) / 2], -32, 0, 'partmove', 'Mover partes seleccionadas'), controller('multi-scale', [b.x1, b.y1], 25, 24, 'msc:0', 'Escalar partes proporcionalmente'));
        if (!fx.busy && selR.length <= 40) for (const r of selR) { const q = worldAABB(r); if (q && (q.x1 - q.x0 + q.y1 - q.y0) * view.zoom > 26) overlay.push(<rect key={'s' + r.o.id} x={q.x0} y={q.y0} width={q.x1 - q.x0} height={q.y1 - q.y0} fill="none" stroke="var(--accent)" strokeOpacity=".45" strokeWidth={k} pointerEvents="none" />); }
      }
    }
    if (box) overlay.push(<SelectionFrame key="frame" cs={box.cs} grips={box.grips} k={k} touch={FINGER} dash={selR.length > 1} />);
  }
  frameNow.current = box;
  // rig: ossos e controladores — desenhados POR BAIXO das alças de seleção e sem roubar toques:
  // só o osso selecionado, o pai e os filhos ficam completos/clicáveis; o resto vira um traço fino que não intercepta toques.
  if (viewMode === 'edit' && showRig && !playing) {
    const rigMode = mode === 'rig', selSet = new Set(sel), related = new Set<string>(), rigOv: React.ReactNode[] = [];
    for (const id of sel) { const r0 = ev.byId.get(id); if (!r0) continue; related.add(id); if (r0.o.parent) related.add(r0.o.parent); for (const kid of r0.kids) related.add(kid.o.id); }
    for (const r of ev.byId.values()) {
      if (!r.o.visible) continue;
      if (r.o.type === 'bone') {
        if (r.o.d.joint) continue; // as dobras têm os seus próprios controlos
        const len = r.o.d.len ?? 50, w = Math.min(10, len * 0.18), pts = [[0, 0], [-w, len * 0.18], [0, len], [w, len * 0.18]].map(([x, y]) => ap(r.m, x, y)), on = selSet.has(r.o.id), rel = related.has(r.o.id), full = rigMode || rel, tip = ap(r.m, 0, len), o0 = ap(r.m, 0, 0);
        if (!full) { rigOv.push(<line key={'b' + r.o.id} x1={o0[0]} y1={o0[1]} x2={tip[0]} y2={tip[1]} stroke="#0e9f8e" strokeWidth={1.4 * k} strokeOpacity={0.45} strokeLinecap="round" pointerEvents="none" />); continue; }
        rigOv.push(<g key={'b' + r.o.id}><polygon data-h={`bone-sel:${r.o.id}`} points={poly(pts)} fill={on ? 'rgba(14,159,142,.55)' : 'rgba(14,159,142,.16)'} stroke="#0e9f8e" strokeWidth={1.2 * k} />
          {(on || (rel && rigMode)) && <><circle data-h={`bone-joint:${r.o.id}`} cx={o0[0]} cy={o0[1]} r={5 * k * (on ? 1.3 : 1)} fill="#fff" stroke="#0e9f8e" strokeWidth={1.5 * k} /><circle data-h={`bone-tip:${r.o.id}`} cx={tip[0]} cy={tip[1]} r={(on ? 8 : 5) * k} fill={on ? '#0e9f8e' : '#fff'} stroke="#0e9f8e" strokeWidth={1.5 * k} /></>}</g>);
      } else if (r.o.type === 'ctrl') {
        const c = ap(r.m, 0, 0), on = selSet.has(r.o.id), live = rigMode || on || mode === 'anim', s = (live ? 9 : 6) * k;
        rigOv.push(<g key={'c' + r.o.id} data-h={live ? `ctrl-h:${r.o.id}` : undefined} pointerEvents={live ? undefined : 'none'} opacity={live ? 1 : 0.55} stroke="#d6336c" strokeWidth={1.8 * k} fill={on ? 'rgba(214,51,108,.35)' : 'rgba(255,255,255,.6)'}><circle cx={c[0]} cy={c[1]} r={s} />{live && <path d={`M${c[0] - s * 1.5} ${c[1]}H${c[0] + s * 1.5}M${c[0]} ${c[1] - s * 1.5}V${c[1] + s * 1.5}`} />}</g>);
      }
    }
    overlay.unshift(...rigOv);
  }
  // nós: sempre sobre a forma como ela está, dobrada ou não
  const nodeR = viewMode === 'edit' && tool === 'node' && sel.length === 1 ? selR[0] : undefined, nodesOf = nodeR?.o.type === 'path' && editable(ev, nodeR.o.id) ? nodeR : null, farNodes = !!nodesOf && !playing && nodeGap(nodesOf, view.zoom) < NODE_NEAR;
  if (nodesOf) overlay.push(<NodeOverlay key="nodes" r={nodesOf} k={k} zoom={view.zoom} picked={nodeSel} target={fx.target} near={S.nodeSegment?.id === nodesOf.o.id ? S.nodeSegment : null} sym={S.nodeSym} />);
  // RC8: formas nativas (retângulo, elipse, polígono, estrela) mostram os nós e o contorno como um Bézier, antes mesmo de
  // serem convertidas; só a edição dos nós pede «Converter em curvas».
  const nativeR = nodeR && !nodesOf && NATIVE.has(nodeR.o.type) ? nodeR : null, nativeView = nativeR ? nativeAsPath(nativeR) : null;
  if (nativeView) overlay.push(<g key="native-nodes" data-native-nodes={nativeR!.o.type}><NodeOverlay r={nativeView} k={k} zoom={view.zoom} picked={[]} /></g>);
  const zoomTo = (id: string) => { const r = ev.byId.get(id), b = r && worldAABB(r); if (!b) return; const z = clamp(Math.min(size.w / Math.max(12, b.x1 - b.x0), size.h / Math.max(12, b.y1 - b.y0)) * 0.7, 0.05, 24); S.set({ view: { ...view, x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, zoom: Math.max(z, view.zoom) } }); };
  // Edição de chave: mostra de onde a peça vem e para onde vai (chaves vizinhas).
  let trail:React.ReactNode=null;
  if(S.keyEdit&&viewMode==='edit'&&selR.length===1&&selR[0].o.type!=='ctrl'){
    const id=selR[0].o.id,fs=[...new Set(Object.values(shot.tracks[id]||{}).flatMap(tr=>tr.k.map(q=>q.f)))].sort((a,b)=>a-b);
    const at=[[...fs].reverse().find(f=>f<frame),fs.find(f=>f>frame)];
    trail=<g pointerEvents="none" data-key-trail="">{at.map((f,i)=>{
      if(f===undefined)return null;
      const other=previewShot(shot,f,fps).byId.get(id),lb=other&&localBox(other);if(!other||!lb)return null;
      const here=ap(selR[0].m,selR[0].p.px||0,selR[0].p.py||0),there=ap(other.m,other.p.px||0,other.p.py||0),far=Math.hypot(here[0]-there[0],here[1]-there[1])*view.zoom>6;
      return <g key={i} stroke="var(--c-cam)" fill="none" opacity={i?.55:.8}><polygon points={poly(corners(lb).map(([x,y])=>ap(other.m,x,y)))} strokeWidth={1.2*k} strokeDasharray={i?`${2*k} ${3*k}`:`${5*k} ${3*k}`}/>
        {far&&<path d={`M${here[0]} ${here[1]}L${there[0]} ${there[1]}`} strokeWidth={k}/>}<circle cx={there[0]} cy={there[1]} r={3*k} fill="var(--c-cam)" stroke="#fff" strokeWidth={k}/></g>;
    })}</g>;
  }
  // câmara
  const cam = tool === 'camera' ? ev.cam0 ?? ev.cam : ev.cam, ccs = camCorners(cam, W, H); // a ferramenta edita as chaves; os movimentos de cinema somam-se depois
  const camTool = tool === 'camera';
  const camUp = ap([Math.cos((cam.rotation * Math.PI) / 180), Math.sin((cam.rotation * Math.PI) / 180), -Math.sin((cam.rotation * Math.PI) / 180), Math.cos((cam.rotation * Math.PI) / 180), cam.x, cam.y], 0, -(H / cam.zoom) / 2 - 34 * k);
  const guides = shot.guides;
  // limites da área visível (em unidades do palco), com margem: evita coordenadas gigantes, que causam artefatos de rasterização
  const vr = Math.hypot(size.w, size.h) / view.zoom + 40 * k, vx0 = Math.round(view.x - vr), vx1 = Math.round(view.x + vr), vy0 = Math.round(view.y - vr), vy1 = Math.round(view.y + vr);
  const gridId = 'gridp';
  // réguas
  const rul = snap.rulers && view.rot === 0 && viewMode === 'edit';
  const ticks = (axis: 'x' | 'y') => {
    const len = axis === 'x' ? size.w : size.h, c = axis === 'x' ? view.x : view.y, step = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].find((s) => s * view.zoom >= 38) ?? 2000, out: React.ReactNode[] = [];
    const a0 = c - len / 2 / view.zoom, a1 = c + len / 2 / view.zoom;
    for (let v = Math.ceil(a0 / step) * step; v <= a1; v += step) { const s = (v - c) * view.zoom + len / 2; out.push(axis === 'x' ? <g key={v}><line x1={s} y1={10} x2={s} y2={20} stroke="var(--mute)" /><text x={s + 3} y={11} fontSize="9" fill="var(--mute)">{v}</text></g> : <g key={v}><line x1={10} y1={s} x2={20} y2={s} stroke="var(--mute)" /><text x={2} y={s - 3} fontSize="9" fill="var(--mute)" transform={`rotate(-90 2 ${s - 3})`}>{v}</text></g>); }
    return out;
  };
  const keyedIds = useMemo(() => {
    const out = new Set<string>();
    if (!shot) return out;
    for (const [id, row] of Object.entries(shot.tracks)) if (Object.values(row).some((tr) => tr.k.some((q) => q.f === frame))) out.add(id);
    return out;
  }, [shot, frame]);
  const compactRig = mode === 'draw' || mode === 'anim';
  // Modo Desenho: contornos tracejados de peças ocultas no quadro (selecionadas sempre; todas quando o modo Fantasma está ligado)
  const ghostOutlines: React.ReactNode[] = [];
  if (mode === 'draw' && viewMode === 'edit' && !playing) {
    for (const r of ev.byId.values()) {
      if (['group', 'bone', 'ctrl'].includes(r.o.type) || isTemporallyVisible(ev, r.o.id)) continue;
      if (!S.ghostFrame && !sel.includes(r.o.id)) continue;
      const lb = localBox(r);
      if (!lb) continue;
      const cs = corners(lb).map(([x, y]) => ap(r.m, x, y));
      ghostOutlines.push(<g key={'gh' + r.o.id} data-ghost-outline={r.o.id} data-ghost-pick={r.o.id} style={{ cursor: 'pointer' }} pointerEvents="all">
        <polygon points={poly(cs)} fill="var(--accent)" fillOpacity={0.09} stroke="var(--accent)" strokeWidth={1.8 * k} strokeDasharray={`${6 * k} ${4 * k}`} />
        <circle cx={(cs[0][0] + cs[2][0]) / 2} cy={(cs[0][1] + cs[2][1]) / 2} r={3.5 * k} fill="var(--accent)" />
      </g>);
    }
  }
  const selHiddenCount = mode === 'draw' && viewMode === 'edit' && !playing ? sel.filter((id) => ev.byId.has(id) && !isTemporallyVisible(ev, id)).length : 0;
  // Iris da câmara desenhada no ecrã (coordenadas do ecrã, depois de vt) quando ferramenta Câmara ou íris visível no palco

  return (
    <div className="stageWrap">
    {pupReady && pupBar && <Deck phone={phone} idle={playing} hands={hands} parts={pupParts} keyedIds={keyedIds} set={settings} held={fx.pup?.id} back={mode === 'compose'} />}
    <div ref={wrap} onPointerDownCapture={pupTap} className={"stageCanvas relative flex-1 overflow-hidden"+(panning?" dragging":"")} style={{ touchAction: 'none', background: 'var(--canvas)', cursor: tool === 'hand' ? 'grab' : tool === 'select' ? 'default' : 'crosshair', minHeight: 120 }}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onContextMenu={(e) => { e.preventDefault(); if ((e.nativeEvent as PointerEvent).pointerType === 'touch' || playing || S.penActive || viewMode !== 'edit' || G.current || (e.target as Element).closest('[data-puppet],.pupBar,.pupPad')) return; chooseAt(e.clientX, e.clientY); }}
      onLostPointerCapture={up}>
      <svg width="100%" height="100%" style={{ position: 'absolute', inset: 0, display: 'block', overflow: 'hidden' }} role="img" aria-label={t('Área de desenho')}>
        <defs><pattern id={gridId} width={snap.size} height={snap.size} patternUnits="userSpaceOnUse"><path d={`M${snap.size} 0H0V${snap.size}`} fill="none" stroke="rgba(80,90,110,.35)" strokeWidth={k} /></pattern></defs>
        <g id={stageId} transform={vt}>
          {/* sombra simples, sem filtro CSS: filtros em áreas grandes falham na GPU de celulares ao ampliar */}
          <rect x={2 * k} y={3 * k} width={W} height={H} fill="rgba(0,0,0,.22)" pointerEvents="none" />
          <rect x={0} y={0} width={W} height={H} fill={viewMode === 'camera' ? '#000' : shot.bg} />
          <g ref={onionG} pointerEvents="none" />
          <g ref={sceneG} />
          {ghostOutlines.length > 0 && <g>{ghostOutlines}</g>}
          {S.penActive&&G.current?.type==='pen'&&(()=>{
            const r=ev.byId.get(G.current.id);if(!r)return null;
            const pd:PathData=r.o.d.path,ns=pd.n;if(!ns.length)return null;
            const last=ns[ns.length-1],pt=(x:number,y:number)=>ap(r.m,x,y);
            const [x,y]=pt(last.x,last.y),[ox,oy]=pt(last.x+last.ox,last.y+last.oy);
            return <g pointerEvents="none" data-preview="pen">
              {/* Só o traço, com a cor escolhida. O preenchimento entra quando o caminho é fechado. */}
              {G.current.keep?null:S.toolOpts.strokeWidth>0?<path data-live-paint="" transform={mstr(r.m)} d={pathD(pd)} fill="none" stroke={S.toolOpts.stroke} strokeWidth={S.toolOpts.strokeWidth} strokeLinejoin="round" strokeLinecap="round"/>
              :<path data-live-guide="" transform={mstr(r.m)} d={pathD(pd)} stroke="var(--accent)" strokeWidth="1.2" vectorEffect="non-scaling-stroke" fill="none"/>}
              {fx.hover&&<path d={`M${x} ${y} C${ox} ${oy} ${fx.hover.x} ${fx.hover.y} ${fx.hover.x} ${fx.hover.y}`} stroke="var(--accent)" strokeWidth={1.2*k} strokeDasharray={`${5*k} ${4*k}`} fill="none"/>}
              <line x1={x} y1={y} x2={ox} y2={oy} stroke="var(--accent)" strokeWidth={2*k}/>
              <circle cx={ox} cy={oy} r={4*k} fill="var(--accent)" stroke="white" strokeWidth={k}/>
              {ns.map((n,i)=>{const [cx,cy]=pt(n.x,n.y),u=markScale(pd,r.m);return <circle key={i} data-first-anchor={i===0?'':undefined} cx={cx} cy={cy} r={(i?4*u:fx.close?13:Math.max(5,8*u))*k} stroke="var(--accent)" fill={i?'white':'#ffce49'} strokeWidth={(i?2*u:2)*k}/>})}
            </g>
          })()}
          {viewMode === 'edit' && <path d={`M${vx0} ${vy0}H${vx1}V${vy1}H${vx0}Z M0 0V${H}H${W}V0Z`} fillRule="evenodd" fill="rgba(60,66,80,.28)" pointerEvents="none" />}
          {viewMode === 'edit' && snap.show && <rect x={0} y={0} width={W} height={H} fill={`url(#${gridId})`} pointerEvents="none" />}
          {viewMode === 'edit' && guides.map((g) => <g key={g.id}><line x1={g.axis === 'v' ? g.pos : vx0} x2={g.axis === 'v' ? g.pos : vx1} y1={g.axis === 'h' ? g.pos : vy0} y2={g.axis === 'h' ? g.pos : vy1} stroke="#18b6d6" strokeWidth={k} pointerEvents="none" /><line data-guide={g.id} data-axis={g.axis} x1={g.axis === 'v' ? g.pos : vx0} x2={g.axis === 'v' ? g.pos : vx1} y1={g.axis === 'h' ? g.pos : vy0} y2={g.axis === 'h' ? g.pos : vy1} stroke="transparent" strokeWidth={14 * k} style={{ cursor: g.axis === 'v' ? 'ew-resize' : 'ns-resize' }} /></g>)}
          {viewMode === 'edit' && project && <DesignGuides project={project} k={k} />}
          {viewMode === 'edit' && shot.camIris?.enabled && (tool === 'camera' || S.sceneFxEdit || mode !== 'draw') && (() => { const cmF = mul(localMat({ x: W / 2, y: H / 2, rotation: -ev.cam.rotation, scaleX: ev.cam.zoom, scaleY: ev.cam.zoom }), localMat({ x: -ev.cam.x, y: -ev.cam.y, rotation: 0, scaleX: 1, scaleY: 1 })); return <g transform={mstr(inv(cmF))} pointerEvents="none"><path data-cam-iris-edit="" d={irisPathD(shot, ev.cam, W, H)} fill="none" stroke="var(--c-cam)" strokeWidth={2.2 * k} strokeDasharray={`${7 * k} ${5 * k}`} opacity="0.85" /></g>; })()}
          {viewMode === 'edit' && tool === 'camera' && shot.camIris?.shape === 'path' && shot.camIris.path?.n.length ? (() => { const mOut = irisNodeMatrix(shot, ev.cam, W, H), cmF = mul(localMat({ x: W / 2, y: H / 2, rotation: -ev.cam.rotation, scaleX: ev.cam.zoom, scaleY: ev.cam.zoom }), localMat({ x: -ev.cam.x, y: -ev.cam.y, rotation: 0, scaleX: 1, scaleY: 1 })), wM = mul(inv(cmF), mOut); return <g>{shot.camIris.path.n.map((nd, i) => { const [wx, wy] = ap(wM, nd.x, nd.y); return <g key={i} data-iris-node={i} style={{ cursor: 'move' }}><circle cx={wx} cy={wy} r={18 * k} fill="transparent" /><circle cx={wx} cy={wy} r={6.5 * k} fill="var(--c-cam)" stroke="#fff" strokeWidth={1.6 * k} /></g>; })}</g>; })() : null}
          {viewMode === 'edit' && (
            <g>
              <polygon ref={camBox} points={poly(ccs)} fill="none" stroke="var(--c-cam)" strokeOpacity={camTool ? 1 : 0.36} strokeWidth={(camTool ? 2.2 : 1.0) * k} strokeDasharray={camTool ? undefined : `${5 * k} ${4 * k}`} pointerEvents="none" />
              {camTool && <><polygon data-h="cam:" points={poly(ccs)} fill="rgba(214,51,108,.06)" stroke="transparent" style={{ cursor: 'move' }} />
                {ccs.map((c, i) => <rect key={i} data-h="cam:zoom" x={c[0] - hs / 2} y={c[1] - hs / 2} width={hs} height={hs} fill="#fff" stroke="var(--c-cam)" strokeWidth={1.5 * k} />)}
                <circle data-h="cam:rot" cx={camUp[0]} cy={camUp[1]} r={hs * 0.65} fill="#fff" stroke="var(--c-cam)" strokeWidth={1.5 * k} /></>}
            </g>
          )}
          {overlay}
          {stretching && <StretchOverlay sh={shot} ev={ev} id={selR[0].o.id} k={k} touch={FINGER && tool !== 'brush' && tool !== 'ink'} active={fx.grip ?? null} ghost={fx.ghost && Array.isArray(fx.ghost) ? fx.ghost : null}/>}
          {/* rebites: no Rigging e ao unir, os de todas as figuras; fora disso, só os da figura escolhida. A mexer, nenhum. */}
          {viewMode==='edit'&&!playing&&!S.penActive&&!fx.busy&&!DRAWING.has(tool)&&tool!=='node'&&(mode==='rig'||tool==='join'?figures(shot):[rigRoot(shot,sel[0])]).map(root=>root&&editable(ev,root.id)&&<Rivets key={root.id} sh={shot} ev={ev} root={root} sel={sel[0]} k={k} compact={compactRig}/>)}
          {rigTop&&!partTools&&fx.busy&&fx.angle&&<AngleTag {...fx.angle} k={k}/>}
          {rigTop&&!partTools&&!fx.busy&&<RigOverlay sh={shot} ev={ev} sel={sel[0]} k={k} adjust={S.rigAdjust&&tool==='joint'} angle={fx.angle} solid={!lower&&tool!=='joint'} quiet={phone} compact={compactRig}/>}
          {!rigTop&&fx.angle&&<AngleTag {...fx.angle} k={k}/>}
          {tool==='join'&&viewMode==='edit'&&!playing&&<JoinOverlay sh={shot} ev={ev} child={S.join?.child??null} j={S.join?.j??null} k={k} link={fx.link}/>}
          {(()=>{ // sítio da próxima dobra, só com a ferramenta Dobra: ao editar nós nada disto aparece
            const s=tool==='joint'?S.spot??fx.ghost:null;
            return s&&viewMode==='edit'&&!playing&&<g opacity={S.spot?1:.55}><SpotOverlay ev={ev} spot={s} k={k}/></g>;
          })()}
          {S.pivotEdit && viewMode === 'edit' && !playing && selR.length === 1 && editable(ev, sel[0]) && (() => { const [x, y] = pivotOf(selR[0]); return <PivotMark x={x} y={y} k={k} grab touch={FINGER} />; })()}
          {fx.busy && G.current?.type === 'scale' && G.current.fixed && (() => { const [x, y] = ap(G.current.r0.m, G.current.fixed[0], G.current.fixed[1]); return <g data-scale-fixed="" pointerEvents="none"><circle cx={x} cy={y} r={5 * k} fill="#fff" fillOpacity=".85" stroke="#16171c" strokeWidth={1.2 * k} /><path d={`M${x - 2.6 * k} ${y}h${5.2 * k}M${x} ${y - 2.6 * k}v${5.2 * k}`} stroke="#16171c" strokeWidth={1.3 * k} /></g>; })()}
          {tool === 'pen' && viewMode === 'edit' && !playing && !S.penActive && !fx.busy && !fx.pinch && contEnds(ev, shot).map((c) => { const key = c.id + ':' + c.end, on = FINGER || fx.cont === key, [x, y] = c.p, u = markScale(c.r.o.d.path, c.r.m), s = (fx.cont === key ? 10 : 8.5) * Math.max(0.72, u) * k; if (stretching && selR[0].o.id === c.id && !on) return null; return <g key={'cont' + key} data-cont={key} data-on={on || undefined} style={{ cursor: 'copy' }}>
            <title>{t('Continuar esta linha')}</title><circle cx={x} cy={y} r={(FINGER ? 20 : 12) * k} fill="transparent" />
            {on ? <><circle cx={x} cy={y} r={s} fill="var(--fill)" stroke="#fff" strokeWidth={1.8 * k} /><path d={`M${x - s * 0.5} ${y}h${s}M${x} ${y - s * 0.5}v${s}`} stroke="#fff" strokeWidth={1.9 * k} strokeLinecap="round" /></> : <circle cx={x} cy={y} r={3.4 * k} fill="#fff" stroke="var(--accent)" strokeWidth={1.4 * k} />}</g>; })}
          {fx.eraser?.ids.map((id:string)=>{const q=ev.byId.get(id),b=q&&worldAABB(q);return b&&<rect key={'er'+id} x={b.x0} y={b.y0} width={b.x1-b.x0} height={b.y1-b.y0} fill="var(--danger)" fillOpacity=".16" stroke="var(--danger)" strokeWidth={1.2*k} pointerEvents="none"/>;})}
          {trail}
          {fx.lines?.map((l: any, i: number) => <line key={i} x1={l.x ?? vx0} x2={l.x ?? vx1} y1={l.y ?? vy0} y2={l.y ?? vy1} stroke="#e0342b" strokeWidth={k} strokeDasharray={`${4 * k} ${3 * k}`} pointerEvents="none" />)}
          {fx.marq && <rect x={Math.min(fx.marq.x0, fx.marq.x1)} y={Math.min(fx.marq.y0, fx.marq.y1)} width={Math.abs(fx.marq.x1 - fx.marq.x0)} height={Math.abs(fx.marq.y1 - fx.marq.y0)} fill="color-mix(in srgb,var(--accent) 12%,transparent)" stroke="var(--accent)" strokeWidth={k} strokeDasharray={`${4 * k} ${3 * k}`} pointerEvents="none" />}
          {fx.lasso && <polyline points={poly(fx.lasso)} fill="color-mix(in srgb,var(--accent) 12%,transparent)" stroke="var(--accent)" strokeWidth={k} pointerEvents="none" />}
          {fx.stroke && <polyline points={poly(fx.stroke)} fill="none" stroke={useApp.getState().toolOpts.stroke} strokeWidth={useApp.getState().toolOpts.brush} strokeLinecap="round" strokeLinejoin="round" pointerEvents="none" opacity={0.8} />}
        </g>
        
        {strung && sel[0] && <BarCord id={sel[0]} x={strung[0]} y={strung[1]} />}
        {pupOn && !pupBar && <PuppetStrings tags={pup.tags} drag={fx.pup?.id} show={pupCords} hover={pupHover}/>}
        <PuppetReel armed={S.puppet} on={pupOn} lines={reel} />
        {fx.eraser&&<circle cx={fx.eraser.x} cy={fx.eraser.y} r={fx.eraser.r} fill="#fff" fillOpacity=".5" stroke="var(--danger)" strokeWidth="1.5" pointerEvents="none"/>}
        {lens && settings.touchLens && viewMode === 'edit' && <TouchLens finger={lens.finger} at={lensAim() ?? lens.at} size={size} target={stageId}/>}
      </svg>
      {pupOn && !pupBar && <PuppetTags view={pupView} onHover={setPupHover} tags={pup.tags} more={pup.more} foot={pupFoot} grips={() => []} angle={angleOf} drag={fx.pup} onPick={(id) => S.select([id])} onNudge={nudge} onMore={() => (pupView === 'all' ? S.set({ panel: 'layers', panelOpen: true }) : S.setSettings({ pupView: 'all' }))}/>}
      {phone && pupOn && <div className="pupFrame" data-puppet="" onPointerDown={(e) => e.stopPropagation()}>
        <button type="button" aria-label={t('Ver o personagem inteiro')} title={t('Ver o personagem inteiro')} onClick={() => frameView('figure')}><Ic n="zoomfit" s={19} /></button>
        <button type="button" aria-label={t('Aproximar a parte escolhida')} title={t('Aproximar a parte escolhida')} disabled={sel.length !== 1} onClick={() => frameView('part')}><Ic n="zoomin" s={19} /></button>
      </div>}
      {!phone && pupOn && sel.length === 1 && !fx.marq && objOf(shot!, sel[0]) && (pupBar ? pupParts.some((i) => i.id === sel[0]) : true) && <PuppetPad id={sel[0]} name={objOf(shot!, sel[0])!.name} can={gripsOfPart(sel[0])} act={settings.pupAct ?? 'pull'} pose={padPose(sel[0])} left={!!settings.pupPadLeft} foot={pupFoot} pos={settings.pupPadPos} zoom={view.zoom} ctl={padCtl} onAct={(a) => { S.setSettings({ pupAct: a }); S.set({ pivotEdit: false }); }} pivot={S.pivotEdit} onPivot={flipPivot} onPos={(p) => S.setSettings({ pupPadPos: p })} />}
      {fx.busy && fx.hud && viewMode === 'edit' && !playing && <div className="stageHud" role="status" aria-live="off"><b>{fx.hud}</b>{mode !== 'draw' && (canAutoKey(S) || (sel.length === 1 && keyedIds.has(sel[0])) ? <em className="keyed">◆ Q{frame + 1}</em> : mode === 'anim' ? <em>{t('Auto Key desligado')}</em> : null)}</div>}
      {S.under && !fx.busy && !playing && viewMode === 'edit' && sel.length === 1 && sel[0] === S.under && <button type="button" className="stageHint underHint" onPointerDown={(e) => e.stopPropagation()} onClick={() => S.set({ under: null, sel: [] })}><Ic n="layersPick" s={17} /><span>{t('A editar por baixo: {n}', { n: objOf(shot, S.under)?.name ?? '' })}</span><Ic n="close" s={14} /></button>}
      {selHiddenCount > 0 && !fx.busy && !S.penActive && <div className="hiddenFrameBar" role="status" onPointerDown={(e) => e.stopPropagation()}>
        <span><Ic n="eyeoff" s={14} /> {selHiddenCount === 1 ? t('Oculto neste quadro') : t('{n} ocultos neste quadro', { n: selHiddenCount })} · Q{frame + 1}</span>
        <button type="button" className={'btn sm' + (S.ghostFrame ? ' pri' : '')} onClick={() => S.set({ ghostFrame: !S.ghostFrame })}>{t('Mostrar todos (fantasma)')}</button>
        <button type="button" className="btn sm" onClick={() => {
          const id = sel.find((x) => ev.byId.has(x) && !isTemporallyVisible(ev, x)); if (!id || !shot) return;
          let found = -1;
          for (let f = 0; f < shot.dur; f++) { if (isTemporallyVisible(evalShot(shot, f, fps), id)) { found = f; break; } }
          if (found >= 0) { S.set({ playing: false }); S.setFrame(found); S.toast(t('Primeiro quadro visível: Q{n}.', { n: found + 1 }), 'ok'); }
          else { S.set({ panel: 'props', panelOpen: true }); S.toast(t('Este objeto não aparece visível em nenhum quadro do plano. Pode editar cor/visibilidade em Propriedades.')); }
        }}>{t('1.º quadro visível')}</button>
        <button type="button" className="btn sm" onClick={() => S.set({ panel: 'props', panelOpen: true })}>{t('Editar')}</button>
      </div>}
      {farNodes && !fx.busy && <button type="button" className="stageHint" onPointerDown={(e) => e.stopPropagation()} onClick={() => zoomTo(sel[0])}><Ic n="zoomfit" s={17} />{t('Aproximar para editar os nós')}</button>}
      {rul && <svg width="100%" height="100%" style={{ position: 'absolute', inset: 0, overflow: 'hidden' }} pointerEvents="none"><rect width={size.w} height={20} fill="var(--panel)" opacity=".92" /><rect width={20} height={size.h} fill="var(--panel)" opacity=".92" />{ticks('x')}{ticks('y')}<rect data-ruler="h" width={size.w} height={20} fill="transparent" pointerEvents="all" style={{ cursor: 'ns-resize' }} /><rect data-ruler="v" width={20} height={size.h} fill="transparent" pointerEvents="all" style={{ cursor: 'ew-resize' }} /></svg>}
      {viewMode === 'camera' && !reviewing && <div className="lbl" style={{ position: 'absolute', left: 8, bottom: 6, background: 'var(--panel)', padding: '2px 8px', borderRadius: 4, opacity: 0.9, pointerEvents: 'none' }}>{t('Vista da câmera: igual ao ficheiro exportado')}</div>}
    </div>
    {/* RC10: fora do palco — os eventos de um portal sobem pela árvore do React, e um toque no painel não é um toque no desenho. */}
    {phone && slot && pupReady && createPortal(<PuppetSheet part={sel.length === 1 && pupParts.some((i) => i.id === sel[0]) ? { id: sel[0], name: pupParts.find((i) => i.id === sel[0])!.name } : null} count={sel.length} can={sel.length === 1 ? gripsOfPart(sel[0]) : []}
        act={settings.pupAct ?? 'pull'} pose={sel.length === 1 ? padPose(sel[0]) : null} zoom={view.zoom} ctl={padCtl} idle={playing} onAct={(a) => { S.setSettings({ pupAct: a }); S.set({ pivotEdit: false }); }} pivot={S.pivotEdit} onPivot={flipPivot} onCenter={sel.length === 1 && !linked(shot, objOf(shot, sel[0])) ? () => S.mutate('Centrar pivô', (pr) => { centerPivot(shotOf(pr, S.shotId), ev, sel[0]); }) : undefined} />, slot)}
    </div>
  );
}

/** Bases das figuras montadas. Uma passagem só, em vez de procurar os filhos de cada camada em todas as outras. */
function figures(sh: Shot): Obj[] { const by = new Map(sh.objects.map((o) => [o.id, o])), out = new Set<Obj>(); for (const o of sh.objects) if (o.d.joint && linked(sh, o)) { let q: Obj | undefined = o; for (let n = 0; q && linked(sh, q) && n < 500; n++) q = by.get(q.parent!); if (q) out.add(q); } return [...out]; }
/** aplica uma transformação em coordenadas de cena a um objeto, mantendo o pivô */
function applyWorld(sh: any, ev: Evald, id: string, D: number[], frame: number, auto: boolean, noAnim = false) {
  const r = ev.byId.get(id); if (!r) return;
  const P = mul(r.m, inv(r.lm)), Lp = mul(inv(P), mul(D as any, r.m)), dc = decompose(Lp), pos = ap(Lp, r.p.px || 0, r.p.py || 0);
  setProp(sh, id, 'x', pos[0], frame, auto, 'easeInOut', noAnim); setProp(sh, id, 'y', pos[1], frame, auto, 'easeInOut', noAnim); setProp(sh, id, 'rotation', dc.rotation, frame, auto, 'easeInOut', noAnim);
  setProp(sh, id, 'scaleX', dc.scaleX, frame, auto, 'easeInOut', noAnim); setProp(sh, id, 'scaleY', dc.scaleY, frame, auto, 'easeInOut', noAnim);
}
void deleteObjs; void toPath; void setNodeType;
