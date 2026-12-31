import {askName} from './naming';
import {Precision} from './Precision';
import { copyFrame, framePlan, pasteFrame } from '../core/clip';
import type { MenuItem } from '../core/store';
import KeyDock, { startKeyEdit } from './KeyDock';
import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { DurationFields, getDurPolicy } from './DurationField';
import { setShotDuration } from '../core/duration';
import { PuppetFocus, puppetActive } from './puppetFocus';
import { docked, isDrawSafe, setAutoKeySafe, togglePlayAction, useApp, useUI } from '../core/store';
import { TimeCode } from './MenuBar';
import { IBtn, Pop, Seg, Num } from './widgets';
import { Ic } from './Icons';
import { t } from '../i18n';
import { clearTrackExpression, copyKeys, deleteKeys, keyPose, moveKeys, objOf, pasteKeys, setInterpKeys, shotOf, stretchKeys, toggleKey, type KeySel } from '../core/ops';
import { evalShot, flatShots } from '../engine/scene';
import { timecode } from '../core/util';
import { assetURL } from '../io/assets';
import { decodeAsset, peaks } from '../io/audio';
import { editSounds, soundsOf } from '../io/mixer';
import { exprValid, cycleFrame, bakeCycle, evalTrack, setKey } from '../engine/anim';
import type { InterpT, Shot } from '../core/types';
import CurveEditor from './Curves';
import TimelineInfo from './TimelineInfo';
import { HEAD, INTERP_LIST, INTERP_META, ROW, TYPE_ICON, ancestorsOf, buildRows, fmtVal, keyId, propLabel, rowCells, type Cell, type Row } from './tlModel';

import { PROP_LABEL } from './tlModel';
/** Largura do ecrã, lida só quando muda: `innerWidth` obriga o navegador a refazer o layout. */
const screenW={w:typeof innerWidth==='number'?innerWidth:390,fine:false};
if(typeof window!=='undefined'&&typeof matchMedia==='function'){const f=()=>{screenW.w=innerWidth;screenW.fine=innerWidth>=900&&matchMedia('(pointer:fine)').matches};f();addEventListener('resize',f)}
export { PROP_LABEL, propLabel } from './tlModel';

export function useSceneInfo() {
  const { project: now, shotId } = useUI(), project = now!;
  const shot = shotOf(project, shotId), fl = flatShots(project), cur = fl.find((x) => x.shot.id === shotId)!;
  return { project, shot, fl, cur };
}

/** Quadros com chaves: das camadas selecionadas, ou de todo o plano se nada estiver selecionado. */
function keyFrames(shot: ReturnType<typeof shotOf>, sel: string[]) {
  const ids = sel.length ? sel : Object.keys(shot.tracks); const fs = new Set<number>();
  for (const id of ids) for (const tr of Object.values(shot.tracks[id] || {})) for (const k of tr.k) fs.add(k.f);
  return [...fs].sort((a, b) => a - b);
}

// ───────────────────────────── Transporte ─────────────────────────────
export function Transport({keyed=false}:{keyed?:boolean}={}) {
  const S = useUI(); const { project, shot } = useSceneInfo(); const a = S;
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const go = (f: number) => {a.set({playing:false, playEnded:false});a.setFrame(f)};
  const goEnd = () => go(S.range ? S.range[1] : shot.dur - 1), goStart = () => go(S.range ? S.range[0] : 0);
  const hereKeys = useMemo(() => keysAt(shot, S.sel, S.frame).length, [shot, S.sel, S.frame]);
  const jump = (dir: 1 | -1) => {
    const fs = keyFrames(shot, S.sel); const f = dir > 0 ? fs.find((x) => x > S.frame) : [...fs].reverse().find((x) => x < S.frame);
    if (f === undefined) a.toast(dir > 0 ? t('Não há chaves à frente.') : t('Não há chaves atrás.')); else go(f);
  };
  const playToggle = () => togglePlayAction();
  return (
    <div className="row transport transportRC" style={{ padding: '0 2px', gap: 1, minHeight: 'calc(var(--ctl) + 2px)', overflowX: 'auto', flexWrap: 'nowrap' }}>
      <IBtn icon="toStart" label={t('Ir ao início (Home)')} onClick={goStart} sm />
      <IBtn icon="stepB" label={t('Quadro anterior (←)')} onClick={() => go(S.frame - 1)} sm />
      <IBtn icon={S.playing ? 'pause' : 'play'} label={S.playing ? t('Pausar (Espaço)') : t('Reproduzir (Espaço)')} on={S.playing} fam="draw" onClick={playToggle} />
      <IBtn icon="stepF" label={t('Quadro seguinte (→)')} onClick={() => go(S.frame + 1)} sm />
      <IBtn icon="toEnd" label={t('Ir ao fim (End)')} onClick={goEnd} sm />
      <div className="row frameBox" title={`${t('Quadro atual')} / ${shot.dur} · ${project.fps} fps`} style={{ gap: 2, flex: 'none', whiteSpace: 'nowrap', margin: '0 2px' }}>
        <input className="inp" style={{ width: 38, padding: '0 2px', textAlign: 'center' }} inputMode="numeric" key={S.frame} defaultValue={S.frame + 1} onFocus={e=>{a.set({playing:false});e.target.select()}} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}} onBlur={e=>{const v=parseInt(e.target.value);if(Number.isFinite(v))go(v-1);e.target.value=String(useApp.getState().frame+1)}} aria-label={t('Quadro atual')} />
        <span className="lbl" style={{ fontSize: 11 }}><span>/{shot.dur}</span><span className="frameFps"><i> · </i><span>{project.fps} fps</span></span></span>
      </div>
      <span className="keyNavBtns" style={{ display: 'contents' }}>
        <IBtn icon="keyprev" label={t('Ir à chave anterior')} onClick={() => jump(-1)} sm />
        <IBtn icon="keynext" label={t('Ir à chave seguinte')} onClick={() => jump(1)} sm />
      </span>
      {hereKeys ? <IBtn icon="key" className="keyBtn" label={t('Chaves do quadro {n}: editar ou apagar', { n: S.frame + 1 }) + ` (${hereKeys})`} fam="cam" on sm onClick={(e) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); frameActions(S.frame, r.left, r.bottom); }} />
        : <IBtn icon="keyadd" className="keyBtn" label={t('Criar chave de pose na seleção (K)')} fam="cam" sm onClick={(e) => { if (isDrawSafe(S)) return a.toast(t('Modo Desenho não cria keyframes.')); if (!S.sel.length) { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); frameActions(S.frame, r.left, r.bottom); return; } a.mutate('Keyframe de pose', (p) => keyPose(shotOf(p, S.shotId), evalShot(shot, S.frame, project.fps), S.sel, S.frame)); }} />}
      {!isDrawSafe(S) && (keyed?<span className="keyed" title={t('Este painel sempre grava chaves no quadro atual')}>◆ {t('Auto')}</span>:<button className="btn sm autoKeyBtn" onClick={() => setAutoKeySafe(!S.settings.autoKey)} title={t('Auto-key: cria chaves ao editar um objeto (nunca no modo Desenho)')} aria-pressed={S.settings.autoKey} style={{ padding: '0 6px', gap: 3, margin: '0 2px', flex: 'none', ...(S.settings.autoKey ? { background: 'var(--c-cam)', borderColor: 'var(--c-cam)', color: '#fff' } : {}) }}><Ic n="rec" s={12} />{t('Auto')}</button>)}
      <IBtn icon="more" label={t('Mais opções de reprodução')} sm on={!!menu || S.onion.on || !!S.range || S.playScope === 'all' || S.loopMode !== 'loop'} onClick={(e) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); setMenu({ x: r.right - 290, y: r.bottom + 4 }); }} />
      {menu && <TransportMenu {...menu} onClose={() => setMenu(null)} />}
    </div>
  );
}

function TransportMenu({ x, y, onClose }: { x: number; y: number; onClose: () => void }) {
  const S = useUI(); const { project, shot, cur } = useSceneInfo(); const a = S; const markerAt = shot.markers.find((m) => m.f === S.frame);
  const L = ({ c, children }: { c: string; children: React.ReactNode }) => <div className="row"><span className="lbl" style={{ width: 84, flex: 'none' }}>{c}</span>{children}</div>;
  return (
    <Pop x={x} y={y} onClose={onClose} w={290}>
      <div className="grid gap-2">
        <div className="lbl">{cur.shot.name} · {timecode(S.frame, project.fps)} · {project.fps} fps</div>
        <div className="row"><button className="btn sm" style={{ flex: 1 }} onClick={() => { a.set({ playing: false, playEnded: false }); a.setFrame(S.range ? S.range[0] : 0); onClose(); }}><Ic n="toStart" s={14} />{t('Início')}</button><button className="btn sm" style={{ flex: 1 }} onClick={() => { a.set({ playing: false, playEnded: false }); a.setFrame(S.range ? S.range[1] : shot.dur - 1); onClose(); }}>{t('Fim')}<Ic n="toEnd" s={14} /></button></div>
        <div className="row tmenuKeyNav"><button type="button" className="btn sm" style={{ flex: 1 }} onClick={() => { const fs = keyFrames(shot, S.sel); const f = [...fs].reverse().find((x) => x < S.frame); if (f !== undefined) { a.set({ playing: false }); a.setFrame(f); } onClose(); }}>{t('Chave anterior')}</button><button type="button" className="btn sm" style={{ flex: 1 }} onClick={() => { const fs = keyFrames(shot, S.sel); const f = fs.find((x) => x > S.frame); if (f !== undefined) { a.set({ playing: false }); a.setFrame(f); } onClose(); }}>{t('Chave seguinte')}</button></div>
        <L c={t('Repetição')}><Seg value={S.loopMode} opts={[['once', t('1×')], ['loop', t('Loop')], ['pingpong', t('Vai-vem')]]} onChange={(v) => a.set({ loopMode: v })} /></L>
        <L c={t('Reproduzir')}><Seg value={S.playScope} opts={[['shot', t('Este plano')], ['all', t('Episódio')]]} onChange={(v) => a.set({ playScope: v })} /></L>
        <L c={t('Velocidade')}><select className="inp" value={S.speed} onChange={(e) => a.set({ speed: +e.target.value })}>{[0.25, 0.5, 1, 1.5, 2].map((v) => <option key={v} value={v}>{v}×</option>)}</select></L>
        <div className="row">
          <button className={`btn sm ${S.range ? 'pri' : ''}`} style={{ flex: 1 }} onClick={() => a.set({ range: S.range ? null : [S.frame, Math.min(shot.dur - 1, S.frame + project.fps * 2)] })}>{S.range ? t('Limpar intervalo') : t('Intervalo de reprodução')}</button>
          <button className={`btn sm ${markerAt ? 'pri' : ''}`} style={{ flex: 1 }} onClick={() => a.mutate('Marcador', (p) => { const sh = shotOf(p, S.shotId); if (markerAt) sh.markers = sh.markers.filter((m) => m.f !== S.frame); else sh.markers.push({ f: S.frame, name: 'M' + (sh.markers.length + 1) }); })}><Ic n="flag" s={14} />{markerAt ? t('Remover marcador') : t('Marcador aqui')}</button>
        </div>
        <button className={`btn sm ${S.onion.on ? 'pri' : ''}`} onClick={() => a.set({ onion: { ...S.onion, on: !S.onion.on } })}><Ic n="onion" s={14} />{S.onion.on ? t('Onion skin ligado') : t('Onion skin desligado')}</button>
        {S.onion.on && <div className="grid gap-2" style={{ paddingLeft: 6, borderLeft: '3px solid var(--line)' }}>
          <Num label={t('Anteriores')} value={S.onion.before} onChange={(v) => a.set({ onion: { ...S.onion, before: Math.round(v) } })} min={0} max={8} anim={false} dec={0} />
          <Num label={t('Seguintes')} value={S.onion.after} onChange={(v) => a.set({ onion: { ...S.onion, after: Math.round(v) } })} min={0} max={8} anim={false} dec={0} />
          <Num label={t('Opac. ant.')} value={S.onion.opB} onChange={(v) => a.set({ onion: { ...S.onion, opB: v } })} step={0.05} min={0} max={1} anim={false} />
          <Num label={t('Opac. seg.')} value={S.onion.opA} onChange={(v) => a.set({ onion: { ...S.onion, opA: v } })} step={0.05} min={0} max={1} anim={false} />
          <Num label={t('Passo')} value={S.onion.step} onChange={(v) => a.set({ onion: { ...S.onion, step: Math.max(1, Math.round(v)) } })} min={1} max={12} anim={false} dec={0} />
          <div className="row"><span className="lbl" style={{ width: 84 }}>{t('Cores')}</span><input type="color" value={S.onion.cB} onChange={(e) => a.set({ onion: { ...S.onion, cB: e.target.value } })} /><input type="color" value={S.onion.cA} onChange={(e) => a.set({ onion: { ...S.onion, cA: e.target.value } })} /></div>
        </div>}
      </div>
    </Pop>
  );
}

// ───────────────────────────── Régua compacta ─────────────────────────────
function Scrubber() {
  const fps=useApp(s=>s.project!.fps);
  const { shot } = useSceneInfo(); const frame = useApp((s) => s.frame), sel = useApp((s) => s.sel), range = useApp((s) => s.range), setFrame = useApp((s) => s.setFrame);
  const drag = useRef(false); const last = Math.max(1, shot.dur - 1); const pct = (f: number) => `${(f / last) * 100}%`;
  const fs = useMemo(() => keyFrames(shot, sel), [shot.tracks, sel]);
  // Chaves a menos de 11 px juntam-se numa única faixa: a barra continua lisa com 5 ou com 500 chaves.
  const box = useRef<HTMLDivElement>(null), [width, setWidth] = useState(600);
  useEffect(() => { const el = box.current!; const ro = new ResizeObserver(() => setWidth(el.clientWidth || 600)); ro.observe(el); return () => ro.disconnect(); }, []);
  const runs = useMemo(() => {
    const out: [number, number][] = [], gap = 11 / (width / last);
    for (const f of fs) { const r = out[out.length - 1]; if (r && f - r[1] < gap) r[1] = f; else out.push([f, f]); }
    return out;
  }, [fs, width, last]);
  const at = (e: React.PointerEvent) => { const r = e.currentTarget.getBoundingClientRect(); setFrame(((e.clientX - r.left) / r.width) * last); };
  return (
    <div ref={box} data-key-runs={runs.length} style={{ position: 'relative', height: 42, margin: '0 14px', touchAction: 'none', flex: 1, minWidth: 0 }} role="slider" aria-label={t('Timeline')} aria-valuemin={1} aria-valuemax={shot.dur} aria-valuenow={frame + 1}
      onPointerDown={(e) => { useApp.getState().set({playing:false});drag.current = true; e.currentTarget.setPointerCapture(e.pointerId); at(e); }} onPointerMove={(e) => drag.current && at(e)} onPointerUp={() => (drag.current = false)} onPointerCancel={() => (drag.current = false)}>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 15, height: 4, background: 'var(--line)', borderRadius: 2 }} />
      <div style={{position:'absolute',top:15,left:0,height:4,background:'var(--accent)',width:pct(frame)}}/>
      {[0,.25,.5,.75,1].map(n=><span key={n} style={{position:'absolute',top:24,fontSize:10,left:`${n*100}%`,transform:`translateX(-${100*n}%)`,whiteSpace:'nowrap'}}>{(n*shot.dur/fps).toFixed(2)}s</span>)}
      {range && <div style={{ position: 'absolute', top: 12, height: 10, background: 'color-mix(in srgb,var(--accent) 35%,transparent)', left: pct(range[0]), width: `${((range[1] - range[0]) / last) * 100}%` }} />}
      {shot.markers.map((m) => <i key={'m' + m.f} className="scrubMark" style={{ left: pct(m.f) }} />)}
      {runs.map(([a, b]) => a === b
        ? <i key={a} className="scrubKey" style={{ left: pct(a) }} />
        : <i key={a} className="scrubRun" style={{ left: `calc(${pct(a)} - 3px)`, width: `calc(${((b - a) / last) * 100}% + 6px)` }} />)}
      <div style={{ position: 'absolute', left: pct(frame), top: 5, width: 7, height: 19, background: 'var(--accent)', transform: 'translateX(-2px)', borderRadius: 2, boxShadow: '0 0 0 2px var(--panel)' }} />
    </div>
  );
}

// ───────────────────────────── Estrutura principal ─────────────────────────────
/** Chaves reais no quadro n (da seleção ou de todo o plano). */
function keysAt(sh:Shot,sel:string[],n:number):KeySel[]{
  const ids=sel.length?sel:Object.keys(sh.tracks);
  return ids.flatMap(id=>Object.entries(sh.tracks[id]||{}).filter(([,tr])=>tr.k.some(k=>k.f===n)).map(([prop])=>({id,prop,f:n})));
}
/** Trilhas cujo valor no quadro n vem da repetição de um ciclo (sem chave própria). */
function cycledAt(sh:Shot,sel:string[],n:number){
  const ids=sel.length?sel:Object.keys(sh.tracks),out:{id:string,prop:string,src:number}[]=[];
  for(const id of ids)for(const [prop,tr] of Object.entries(sh.tracks[id]||{})){const src=cycleFrame(tr,n);if(src!==n&&!tr.k.some(k=>k.f===n))out.push({id,prop,src});}
  return out;
}
/** Cria chaves no quadro n com os valores atuais (a animação não muda) para poder personalizá-las. */
function keyHere(n:number):KeySel[]{
  const s=useApp.getState(),sel=s.sel,made:KeySel[]=[];
  s.mutate(t('Chave')+' · '+(n+1),p=>{
    const shot=shotOf(p,s.shotId);
    for(const id of sel.length?sel:Object.keys(shot.tracks)){
      const animated=Object.entries(shot.tracks[id]||{}).filter(([,tr])=>tr.k.length);
      if(animated.length){for(const [prop,tr] of animated){
        if(tr.cycle&&tr.cycle!=='none'&&cycleFrame(tr,n)!==n)bakeCycle(tr,shot.dur);
        const v=evalTrack(tr,n);if(v===undefined)continue;
        setKey(tr,n,JSON.parse(JSON.stringify(v)),s.settings.interp as InterpT);made.push({id,prop,f:n});
      }}else if(sel.includes(id)&&id!=='camera'){
        keyPose(shot,evalShot(shot,n,p.fps),[id],n);
        for(const [prop,tr] of Object.entries(shot.tracks[id]||{}))if(tr.k.some(k=>k.f===n))made.push({id,prop,f:n});
      }
    }
  });
  return made;
}
const editKeys=startKeyEdit;
const pausedTag=()=>puppetActive(useApp.getState())?' — '+t('pausado na Marionete'):'';
function removeKeys(keys:KeySel[]){
  const s=useApp.getState();if(!keys.length)return;
  if(keys.length>1&&!confirm(t('Apagar {n} chaves?',{n:keys.length})))return;
  s.mutate('Apagar chave',p=>deleteKeys(shotOf(p,s.shotId),keys));s.set({keySel:[]});
}
/** Copiar e colar valores de um quadro. `only`: chaves tocadas na timeline detalhada; sem elas, as da seleção ou do plano. */
function valueItems(n:number,only?:KeySel[]):MenuItem[]{
  const s=useApp.getState(),sh=s.shot(),sel=only?[...new Set(only.map(k=>k.id))]:s.sel,here=copyFrame(sh,n,sel,only),clip=s.frameClip,plan=clip?framePlan(sh,clip,sel):[];
  const names=(l:{name:string}[])=>l.slice(0,2).map(q=>q.name).join(', ')+(l.length>2?` +${l.length-2}`:''),props=(l:{prop:string}[])=>{const u=[...new Set(l.map(q=>t(PROP_LABEL[q.prop]??q.prop)))];return u.slice(0,3).join(', ')+(u.length>3?` +${u.length-3}`:'');};
  const out:MenuItem[]=[{label:t('Copiar valores do frame'),icon:'copy',sep:true,off:!here,hint:here?`${names(here.from)} · ${props(here.vals)}`:t('Nenhum valor animado aqui.'),run:()=>{const c=copyFrame(useApp.getState().shot(),n,sel,only);if(!c)return;s.set({frameClip:c});s.toast(t('Valores do Q{f} copiados: {n}. Vá a outro quadro e escolha «Colar valores no frame».',{f:n+1,n:props(c.vals)}),'ok');}}];
  out.push({label:t('Colar valores no frame'),icon:'paste',off:!plan.length,hint:!clip?t('Nada copiado ainda.'):plan.length?t('do Q{f} · {n} · {p}',{f:clip.f+1,n:plan.some(q=>q.to!==q.val.id)?`${clip.from[0].name} → ${objOf(sh,plan[0].to)?.name}`:names(clip.from.filter(q=>plan.some(z=>z.to===q.id))),p:props(plan.map(q=>q.val))}):t('Copiado de {n}: escolha esse objeto, ou nenhum.',{n:names(clip.from)}),run:()=>{
    const a=useApp.getState(),c=a.frameClip;if(!c)return;let keys:KeySel[]=[];a.mutate('Colar valores no frame',p=>{keys=pasteFrame(shotOf(p,a.shotId),c,n,sel);});a.setFrame(n);a.set({keySel:keys});a.toast(keys.length?t('{n} valores colados no Q{f}. As outras propriedades ficaram como estavam.',{n:keys.length,f:n+1}):t('Nada para colar.'),keys.length?'ok':'err');
  }});
  return out;
}
function keyActions(keys:KeySel[],x:number,y:number){
  if(!keys.length)return;
  const s=useApp.getState();
  const f=keys[0].f,same=keys.every(k=>k.f===f);
  s.set({playing:false,keySel:keys,menu:{x,y,title:same?`${t('Quadro')} ${f+1}`:t('Chaves'),items:[
    {label:t('Editar chave')+` (${keys.length})`+pausedTag(),icon:'key',run:()=>editKeys(keys)},
    ...(same?valueItems(f,keys):[]),
    {label:t('Apagar chave')+` (${keys.length})`,icon:'trash',sep:true,danger:true,run:()=>removeKeys(keys)}
  ]}});
}
/** Ações do quadro: separadas da navegação (toque duplo, pressão prolongada, botão direito ou botão ◆). */
export function frameActions(n:number,x:number,y:number){
  const s=useApp.getState(),sh=s.shot(),sel=s.sel;
  s.set({playing:false});s.setFrame(n);
  const keys=keysAt(sh,sel,n),cyc=cycledAt(sh,sel,n),items:MenuItem[]=[];
  if(keys.length){
    items.push({label:`${t('Editar chave')} · Q${n+1} (${keys.length})`+pausedTag(),icon:'key',run:()=>editKeys(keys)});
  }
  if(cyc.length){
    const src=Math.min(...cyc.map(c=>c.src));
    items.push({label:`${t('Ir à chave de origem do ciclo')} · Q${src+1}`,run:()=>{s.setFrame(src);}});
  }
  const paused=puppetActive(s); // na Marionete cria-se a chave, mas não se abre a edição
  if(!keys.length)items.push({label:`${t(paused?'Criar chave neste quadro':'Criar chave neste quadro e editar')} · Q${n+1}`,run:()=>{const made=keyHere(n);if(made.length){if(!paused)editKeys(made);}else s.toast(t('Selecione um objeto.'));}});
  else if(cyc.length)items.push({label:t('Tornar editáveis as repetições do ciclo'),run:()=>{const made=keyHere(n);if(made.length)editKeys(keysAt(useApp.getState().shot(),sel,n));}});
  items.push(...valueItems(n));
  if(keys.length)items.push({label:`${t('Apagar chave')} · Q${n+1} (${keys.length})`,icon:'trash',sep:true,danger:true,run:()=>removeKeys(keys)});
  s.set({menu:{x,y,title:`${t('Quadro')} ${n+1}`,items}});
}
function FrameStrip(){
  const s=useUI(),sh=s.shot(),f=s.frame;
  const ref=useRef<HTMLDivElement>(null);
  // Largura e posição da faixa, guardadas: lê-las a cada quadro obrigava o navegador a refazer o layout inteiro durante a reprodução.
  const geo=useRef({x:0,w:screenW.w}),fNow=useRef(f);fNow.current=f;
  const frames=useMemo(()=>new Set(keyFrames(sh,s.sel)),[sh.tracks,s.sel]);
  const [start,scroll]=useState(0);
  const hold=useRef<{timer:number,n:number,x:number,y:number,fired:boolean}|null>(null),tap=useRef({n:-1,t:0});
  // No ecrã largo com rato a faixa funciona como folha de exposição: células estreitas, número a cada 5 quadros.
  const dense=screenW.fine,step=dense?20:44;
  const follow=()=>{const el=ref.current,g=geo.current,n=fNow.current;if(el&&(n*step<g.x||(n+1)*step>g.x+g.w))el.scrollLeft=g.x=Math.max(0,(n+.5)*step-g.w/2)};
  useEffect(()=>{const el=ref.current;if(!el)return;const ro=new ResizeObserver(()=>{geo.current.w=el.clientWidth;geo.current.x=el.scrollLeft;follow()});ro.observe(el);return ()=>ro.disconnect();/* eslint-disable-next-line */},[step]);
  useEffect(follow,[f,step]);
  useEffect(()=>()=>{if(hold.current)clearTimeout(hold.current.timer)},[]);
  const stop=(drop=false)=>{const h=hold.current;if(h&&!h.fired)clearTimeout(h.timer);if(drop&&h&&!h.fired)hold.current=null;};
  const first=Math.max(0,start-4),count=Math.max(0,Math.min(sh.dur-first,Math.ceil(screenW.w/step)+10));
  return <div className={"strip"+(dense?" dense":"")} ref={ref} onScroll={e=>{geo.current.x=e.currentTarget.scrollLeft;stop(true);scroll(Math.floor(e.currentTarget.scrollLeft/step))}}>
    <div style={{position:'relative',width:sh.dur*step,height:dense?36:44}}>{Array.from({length:count},(_,i)=>{
      const n=first+i,key=frames.has(n),cur=n===f;
      return <button key={n} data-five={(n+1)%5===0||undefined} aria-haspopup="menu" aria-label={`${t('Quadro')} ${n+1}${key?' · '+t('Chave'):''}`} title={t('Toque: ir ao quadro. Toque duplo ou pressão longa: editar chaves.')} aria-current={cur} data-key={key||undefined} style={{left:n*step}}
        onPointerDown={e=>{if(e.button!==0||!e.isPrimary)return;stop();const x=e.clientX,y=e.clientY;hold.current={n,x,y,fired:false,timer:window.setTimeout(()=>{const h=hold.current;if(h&&h.n===n&&!h.fired){h.fired=true;navigator.vibrate?.(10);frameActions(n,x,y);}},450)};}}
        onPointerMove={e=>{const h=hold.current;if(h&&!h.fired&&Math.hypot(e.clientX-h.x,e.clientY-h.y)>10)stop(true);}}
        onPointerUp={()=>stop()} onPointerCancel={()=>stop(true)} onPointerLeave={()=>stop()}
        onContextMenu={e=>{e.preventDefault();const h=hold.current;if(h?.fired||(e.nativeEvent as PointerEvent).pointerType==='touch')return;stop(true);frameActions(n,e.clientX,e.clientY);}}
        onClick={e=>{
          const h=hold.current;hold.current=null;if(h?.fired&&h.n===n)return;
          const now=performance.now(),dbl=tap.current.n===n&&now-tap.current.t<450;tap.current={n:dbl?-1:n,t:now};
          if(dbl){frameActions(n,e.clientX,e.clientY);return;}
          s.set({playing:false,playEnded:false,keySel:[]});s.setFrame(n);
        }}>{!dense?n+1:n===0||(n+1)%5===0||cur?<em>{n+1}</em>:<em/>}<span>{key?'◆':dense?'':'·'}</span></button>
    })}</div>
  </div>
}
function Compact({children}:{children:React.ReactNode}){
  const s=useUI(),sh=s.shot(),id=s.sel[0],single=s.sel.length===1&&objOf(sh,id);
  const active=s.parts&&s.tool==='select'&&s.mode!=='rig'&&s.viewMode==='edit';
  // RC10: enquanto a Marionete está ligada, «Editar» fica em pausa (não abre o outro ecrã); ao sair volta ao normal.
  const {focus}=useContext(PuppetFocus),paused=puppetActive(s);
  const editing=!!s.sel.length&&s.precision&&s.tool==='select'&&s.viewMode==='edit'&&!paused;
  // RC8: Marionete na Composição. A timeline, as chaves e os controlos de cena ficam; X/Y, «Arraste» e os quadros numerados
  // só aparecem quando pedidos (Editar · Q, ou o botão dos quadros), para dar o palco ao personagem.
  const compose=s.mode==='compose'&&s.viewMode==='edit', pup=compose&&s.puppet, frames=!(pup||focus)||!!s.settings.pupFrames;
  return <section className="compactVA">
    {s.keyEdit?<KeyDock/>:<div className="partBar" data-pupfocus={focus||undefined}>
      {focus?null:compose?<button className="partsToggle" aria-label={t(s.puppet?'Voltar à Composição':'Partes (Marionete)')} aria-pressed={s.puppet} onClick={()=>{if(s.penActive)return s.toast(t('Termine o caminho primeiro.'));s.set(s.puppet?{puppet:false,puppetOpen:[],focus:null}:{puppet:true,puppetOpen:[],parts:false,tool:'select',viewMode:'edit',playing:false,precision:false,panelOpen:docked()&&s.panelOpen})}}><Ic n={s.puppet?'left':'parts'} s={16}/>{t(s.puppet?'Voltar':'Partes')}</button>
      :<button className="partsToggle" aria-label={t('Partes')} aria-pressed={active} onClick={()=>{if(s.penActive)return s.toast(t('Termine o caminho primeiro.'));s.set({parts:!active,tool:'select',viewMode:'edit',mode:s.mode==='rig'?'anim':s.mode,panelOpen:docked()&&s.panelOpen,playing:false,precision:false})}}><Ic n="parts" s={16}/>{t('Partes')}</button>}
      {/* RC9: Marionete na Animação, em alternativa ao painel de edição (um fecha o outro). */}
      {!focus&&s.mode==='anim'&&s.viewMode==='edit'&&<button className="pupAnimBtn" data-puppet-toggle="" aria-label={t('Marionete')} title={t('Marionete: mexer nas partes pelas cordas, em vez do painel de edição')} aria-pressed={s.puppet} onClick={()=>{if(s.penActive)return s.toast(t('Termine o caminho primeiro.'));s.set(s.puppet?{puppet:false,puppetOpen:[]}:{puppet:true,puppetOpen:[],parts:false,precision:false,keyEdit:null,tool:'select',viewMode:'edit',playing:false,panelOpen:docked()&&s.panelOpen})}}><Ic n="puppet" s={16}/>{!s.sel.length&&t('Marionete')}</button>}
      {!focus&&<b title={single ? single.name : t(active ? 'Toque em uma parte' : 'Todas as camadas')}>{single ? single.name : s.sel.length ? `${s.sel.length} ${t('objetos')}` : t('Timeline')}</b>}
      {s.project?.meta?.template==='ponto'&&!s.penActive&&<button onClick={()=>s.set({playing:false,dialog:'study'})} aria-label={t('Estudar')} title={t('Estudar o curta')}><Ic n="help" s={16}/>{!s.sel.length&&t('Estudar')}</button>}
      {focus ? (() => {
        const kn = keysAt(sh, s.sel, s.frame).length;
        return <span className="pupTlStatus" role="status">
          <b>Q{s.frame + 1}</b>
          {kn > 0 ? <em className="keyed">◆ {kn} {t(kn === 1 ? 'chave' : 'chaves')}</em> : <em>{s.settings.autoKey ? t('Auto ativo') : t('sem chave')}</em>}
        </span>;
      })() : (!!s.sel.length || paused) && <button className="editBtn" data-paused={paused||undefined} aria-disabled={paused||undefined} aria-pressed={paused?undefined:editing}
        title={paused?t('«Editar» fica pausado enquanto a Marionete está ligada. Saia da Marionete para editar.'):undefined}
        onClick={()=>{if(paused)return s.toast(t('«Editar» fica pausado na Marionete. Saia da Marionete para abrir a edição.'));if(!s.penActive)s.set({precision:!editing,keyEdit:null,tool:'select',viewMode:'edit',panelOpen:docked()&&s.panelOpen})}}>
        <Ic n={paused?'lock':'key'} s={16}/><span>{editing?t('Fechar'):t('Editar')} · Q{s.frame+1}</span>{paused&&<small>{t('pausado')}</small>}</button>}
      {(pup||focus)&&<button className="framesBtn" aria-pressed={frames} aria-label={t(frames?'Esconder os quadros numerados':'Mostrar os quadros numerados')} title={t('Quadros numerados')} onClick={()=>s.setSettings({pupFrames:!s.settings.pupFrames})}><Ic n="film" s={16}/>{t('Quadros')}</button>}
      {children}
    </div>}
    {editing&&<Precision key={s.sel.join(',')}/>}
    <div className="timeNav">{!focus&&<TimeCode/>}<Transport keyed={editing}/><Scrubber/></div>
    {frames&&<FrameStrip key={sh.id}/>}
  </section>
}

export default function Timeline() {
  const bottom = useApp((s) => s.bottom), tab = useApp((s) => s.tlTab), set = useApp((s) => s.set); const detail = bottom === 'detail'; void detail;
  const sh=useApp(s=>s.shot()), fps=useApp(s=>s.project!.fps),frame=useApp(s=>s.frame);
  const hide = <IBtn icon="chevD" label={t('Ocultar timeline')} onClick={() => set({ bottom: 'closed' })} className="tlSize" sm />;
  const size = <IBtn icon={detail ? 'collapse' : 'expand'} label={detail ? t('Timeline compacta') : t('Timeline detalhada')} onClick={() => set({ bottom: detail ? 'compact' : 'detail', precision:false })} className="tlSize" sm />;
  return (
    <div className={'flex flex-col timelineDock '+(detail?'expanded '+tab:'')} style={{background:'var(--panel)',borderTop:'1px solid var(--line)',minHeight:0}}>
      <div className="timeReadout timeReadoutDur"><b>Plano · {(frame/fps).toFixed(2)} / {(sh.dur/fps).toFixed(2)}s</b><span className="durTotalLbl">Q{frame+1}/{sh.dur}</span><DurationFields compact /></div>
      {!detail ? <Compact>{size}{hide}</Compact> : (
        <><KeyDock/><div className="detailHead"><TimeCode/><Transport />
          <div className="row detailTabs" style={{ padding: '2px 4px', borderTop: '1px solid var(--line)', borderBottom: '1px solid var(--line)', gap: 4 }}>
            <Seg value={tab} opts={[['layers', t('Camadas')], ['curves', t('Curvas')], ['info', t('Construção')]]} onChange={(v) => set({ tlTab: v })} />
            <span style={{ flex: 1 }} />{size}{hide}
          </div></div>
          {tab === 'layers' ? <LayersView /> : tab === 'curves' ? <CurveEditor /> : <TimelineInfo />}
        </>
      )}
    </div>
  );
}

// ───────────────────────────── Camadas × quadros ─────────────────────────────
let PXF = 10; const OPEN_MEMO = { shot: '', set: new Set<string>() };
const clampN = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const dia = (cx: number, cy: number, d: number) => `M${cx} ${cy - d}L${cx + d} ${cy}L${cx} ${cy + d}L${cx - d} ${cy}Z`;
const sq = (cx: number, cy: number, d: number) => `M${cx - d * 0.8} ${cy - d * 0.8}h${d * 1.6}v${d * 1.6}h${-d * 1.6}z`;

function PlayheadLine({ LW, pxf }: { LW: number; pxf: number }) {
  const f = useApp((s) => s.frame);
  return <div style={{ position: 'absolute', left: LW + f * pxf + pxf / 2 - 1, top: 0, bottom: 0, width: 2, background: 'var(--accent)', pointerEvents: 'none', zIndex: 3 }} />;
}
function PlayheadFlag({ LW, pxf }: { LW: number; pxf: number }) {
  const f = useApp((s) => s.frame);
  return <div style={{ position: 'absolute', left: LW + f * pxf + pxf / 2 - 17, top: 1, width: 34, height: 16, borderRadius: 2, background: 'var(--fill)', color: '#fff', fontSize: 10, fontWeight: 700, textAlign: 'center', lineHeight: '16px', pointerEvents: 'none', zIndex: 3 }}>{f + 1}</div>;
}

function LayersView() {
  const project = useApp((s) => s.project)!, shotId = useApp((s) => s.shotId), sel = useApp((s) => s.sel), keySel = useApp((s) => s.keySel), filter = useApp((s) => s.tlFilter), range = useApp((s) => s.range), set = useApp((s) => s.set);
  const shot = shotOf(project, shotId), fps = project.fps, first = soundsOf(project)[0], aud = first ? { asset: first.asset, name: soundsOf(project).length > 1 ? `${first.name} +${soundsOf(project).length - 1}` : first.name, offset: first.start, volume: first.vol, mute: !!first.mute } : null, cur = flatShots(project).find((x) => x.shot.id === shotId)!;
  const [pxf, setPxfS] = useState(PXF), [multi, setMulti] = useState(false), [wide, setWide] = useState(true), [audioSel, setAudioSel] = useState(false);
  const [open, setOpenS] = useState<Set<string>>(() => (OPEN_MEMO.shot === shotId ? new Set(OPEN_MEMO.set) : new Set()));
  const [view, setView] = useState({ top: 0, h: 300 });
  const [menu, setMenu] = useState<{ x: number; y: number; id: string; prop: string } | null>(null);
  const [pk, setPk] = useState<number[] | null>(null), [pkDur, setPkDur] = useState(120);
  const box = useRef<HTMLDivElement>(null), gest = useRef<any>(null), suppress = useRef(false), lastTap = useRef({ t: 0, x: 0, ri: -1 }), cleanup = useRef<null | (() => void)>(null);
  const LW = wide ? 150 : 84;
  const setOpen = (s: Set<string>) => { OPEN_MEMO.shot = shotId; OPEN_MEMO.set = s; setOpenS(s); };
  const setPxf = (v: number) => {
    v = clampN(v, 2, 44); const el = box.current; const f = useApp.getState().frame;
    if (el) { const off = LW + f * pxf + pxf / 2 - el.scrollLeft; requestAnimationFrame(() => { el.scrollLeft = LW + f * v + v / 2 - off; }); }
    PXF = v; setPxfS(v);
  };
  useEffect(() => { setPk(null); if (!aud) return; const d = assetURL(aud.asset); if (!d) return; decodeAsset(aud.asset, d).then((b) => { setPk(peaks(b, 400)); setPkDur(b.duration); }).catch(() => setPk(null)); }, [aud?.asset]);
  useEffect(() => { if (OPEN_MEMO.shot !== shotId) setOpenS(new Set()); }, [shotId]);

  const built = useMemo(() => buildRows(shot, { filter, open, sel, audio: !!aud }), [shot.objects, shot.tracks, filter, open, sel, aud]);
  const { rows, kids } = built;
  const P = useRef<any>({}); P.current = { pxf, LW, rows, kids, shot, multi, audioSel, fps, aud, shotId };
  const keySet = useMemo(() => new Set(keySel.map(keyId)), [keySel]);

  // janela virtual: só as linhas visíveis são desenhadas (episódios têm milhares de objetos)
  const nR = rows.length, start = Math.max(0, Math.floor(view.top / ROW) - 2), end = Math.min(nR, Math.ceil((view.top + view.h) / ROW) + 3);
  const cellsW = useMemo(() => rows.slice(start, end).map((r) => rowCells(shot, r, kids)), [rows, start, end, shot.tracks, kids]);
  const total = shot.dur * pxf, W = LW + total + 80, Hh = HEAD + nR * ROW + 60;
  const X = (f: number) => LW + f * pxf + pxf / 2;

  // abre os ancestrais da seleção e traz a linha selecionada à vista
  const selKey = sel.join(',');
  useEffect(() => {
    if (!sel.length) return; const need = new Set<string>();
    for (const id of sel) for (const an of ancestorsOf(shot, id)) if (!open.has(an)) need.add(an);
    if (need.size) setOpen(new Set([...open, ...need]));
    // eslint-disable-next-line
  }, [selKey, shotId]);
  const scrolled = useRef('');
  useEffect(() => {
    const el = box.current; if (!el || !sel.length || scrolled.current === selKey) return;
    const i = rows.findIndex((r) => r.kind === 'obj' && r.id === sel[0]); if (i < 0) return; scrolled.current = selKey;
    const y = i * ROW, h = el.clientHeight - HEAD; if (y < el.scrollTop || y + ROW > el.scrollTop + h) el.scrollTop = Math.max(0, y - h / 3);
    // eslint-disable-next-line
  }, [selKey, rows]);
  useEffect(() => { const el = box.current; if (!el) return; const f = () => setView((v) => (v.top === el.scrollTop && v.h === el.clientHeight ? v : { top: el.scrollTop, h: el.clientHeight })); f(); const ro = new ResizeObserver(f); ro.observe(el); return () => ro.disconnect(); }, []);
  // a cabeça de leitura é seguida na reprodução
  useEffect(() => useApp.subscribe((s, p) => {
    if (s.frame === p.frame) return; const el = box.current, g = gest.current; if (!el || g?.kind === 'scrub' || g?.kind === 'pan') return;
    const q = P.current, x = q.LW + s.frame * q.pxf; if (x < el.scrollLeft + q.LW + 6 || x > el.scrollLeft + el.clientWidth - 26) el.scrollLeft = Math.max(0, x - q.LW - (el.clientWidth - q.LW) * 0.3);
  }), []);
  useEffect(() => { const el = box.current; if (!el) return; const x = LW + useApp.getState().frame * pxf; if (x > el.clientWidth - 30) el.scrollLeft = x - LW - (el.clientWidth - LW) * 0.3; /* eslint-disable-next-line */ }, []);
  useEffect(() => () => cleanup.current?.(), []);

  const frameAt = (clientX: number) => { const el = box.current!, r = el.getBoundingClientRect(), q = P.current; return clampN(Math.floor((clientX - r.left + el.scrollLeft - q.LW) / q.pxf), 0, q.shot.dur - 1); };
  const addKeyAt = (row: Row, f: number) => {
    const st = useApp.getState(); const sh = shotOf(st.project!, st.shotId); const ev = evalShot(sh, f, st.project!.fps);
    if (row.kind === 'prop') { const v = row.id === 'camera' ? (ev.cam as any)[row.prop] : ev.byId.get(row.id)?.p[row.prop]; st.mutate('Criar keyframe', (p) => toggleKey(shotOf(p, st.shotId), row.id, row.prop, f, v, st.settings.interp as InterpT)); }
    else if (row.kind === 'obj' && row.id !== 'camera') st.mutate('Criar keyframe de pose', (p) => keyPose(shotOf(p, st.shotId), ev, [row.id], f));
    else return;
    st.toast(t('Chave criada no quadro {n}.', { n: f + 1 }));
  };
  const markerTap = (f: number, e: React.PointerEvent) => {
    const st = useApp.getState(), m = P.current.shot.markers.find((x: any) => x.f === f); if (!m) return;
    if (st.frame !== f) { st.setFrame(f); return; }
    st.set({ menu: { x: e.clientX, y: e.clientY, items: [{ label: t('Renomear marcador «{n}»', { n: m.name }), run: async () => { const n = await askName(t('Nome do marcador'), m.name); if (n) st.mutate('Marcador', (p) => { const mm = shotOf(p, st.shotId).markers.find((x) => x.f === f); if (mm) mm.name = n; }); } }, { label: t('Apagar marcador'), danger: true, run: () => st.mutate('Marcador', (p) => { const sh = shotOf(p, st.shotId); sh.markers = sh.markers.filter((x) => x.f !== f); }) }] } });
  };

  const onDown = (e: React.PointerEvent) => {
    if (e.button > 0 || !box.current || gest.current) return;
    const tgt = e.target as Element;
    if (tgt.closest('[data-dur-handle]')) {
      const st = useApp.getState(); st.set({ playing: false });
      gest.current = { kind: 'dur', pid: e.pointerId, oldDur: st.shot().dur, newDur: st.shot().dur, started: false };
      const mvD = (ev: PointerEvent) => {
        const g2 = gest.current; if (!g2 || g2.kind !== 'dur' || ev.pointerId !== g2.pid) return;
        const st2 = useApp.getState(), rr = box.current!.getBoundingClientRect();
        const fPos = Math.floor((ev.clientX - rr.left + box.current!.scrollLeft - P.current.LW) / P.current.pxf) + 1;
        const nd = clampN(fPos, 1, 20000);
        if (nd !== g2.newDur) { if (!g2.started) { st2.begin(); g2.started = true; } g2.newDur = nd; st2.live((p) => { setShotDuration(shotOf(p, st2.shotId), nd, getDurPolicy()); }); }
      };
      const upD = () => {
        const g2 = gest.current; if (!g2 || g2.kind !== 'dur') return;
        gest.current = null; cleanup.current?.(); cleanup.current = null;
        const st2 = useApp.getState(); if (g2.started) { st2.end('Duração do plano'); const lastD = g2.newDur - 1; if (st2.frame > lastD) st2.setFrame(lastD); st2.toast(t('Duração: {n} quadros ({s} s).', { n: g2.newDur, s: (g2.newDur / st2.project!.fps).toFixed(2) }), 'ok'); }
      };
      addEventListener('pointermove', mvD); addEventListener('pointerup', upD); addEventListener('pointercancel', upD);
      cleanup.current = () => { removeEventListener('pointermove', mvD); removeEventListener('pointerup', upD); removeEventListener('pointercancel', upD); };
      return;
    }
    if (tgt.closest('[data-nogesture]')) return;
    const el = box.current, r = el.getBoundingClientRect(), q = P.current, st = useApp.getState();
    const lx = e.clientX - r.left, ly = e.clientY - r.top, touch = e.pointerType !== 'mouse';
    let g: any = null;
    if (ly < HEAD) {
      if (lx < q.LW) return;
      const mk = tgt.closest('[data-marker]'); if (mk) { markerTap(+mk.getAttribute('data-marker')!, e); return; }
      st.setFrame(frameAt(e.clientX)); g = { kind: 'scrub' };
    } else if (lx < q.LW) { if (!touch) return; g = { kind: 'pan', region: 'label' }; }
    else {
      const ri = Math.floor((ly + el.scrollTop - HEAD) / ROW), row: Row | undefined = q.rows[ri], f = frameAt(e.clientX);
      let cell: Cell | null = null;
      if (row && (row.kind === 'obj' || row.kind === 'prop')) {
        const cx = lx + el.scrollLeft; let best = 1e9;
        for (const c of rowCells(q.shot, row, q.kids)) { const d = Math.abs(cx - (q.LW + c.f * q.pxf + q.pxf / 2)); if (d < best) { best = d; cell = c; } }
        if (best > 16) cell = null;
      }
      if (cell) {
        const was = cell.sels.every((s) => st.keySel.some((k) => k.id === s.id && k.prop === s.prop && k.f === s.f)); let nsel = st.keySel;
        if (q.multi || e.shiftKey) nsel = was ? st.keySel.filter((k) => !cell!.sels.some((s) => s.id === k.id && s.prop === k.prop && s.f === k.f)) : [...st.keySel, ...cell.sels];
        else if (!was) nsel = cell.sels;
        st.set({ playing:false,keySel: nsel }); st.setFrame(cell.f);
        g = { kind: 'key', sel: nsel.map((s) => ({ ...s })), df: 0, armed: (was || !touch) && nsel.length > 0, started: false };
      } else if (row?.kind === 'audio' && q.aud) { g = { kind: 'audio', armed: q.audioSel || !touch, off0: q.aud.offset, started: false, f }; }
      else if (touch) g = { kind: 'pan', region: 'grid', f, ri };
      else { st.setFrame(f); if (!q.multi && st.keySel.length) st.set({ keySel: [] }); g = { kind: 'scrub' }; }
      if (g) { g.row = row; g.f = g.f ?? f; g.ri = ri; }
    }
    if (!g) return;
    Object.assign(g, { pid: e.pointerId, x0: e.clientX, y0: e.clientY, sl0: el.scrollLeft, st0: el.scrollTop, moved: false, touch, samples: [{ t: performance.now(), x: e.clientX, y: e.clientY }] });
    gest.current = g;
    const mv = (ev: PointerEvent) => {
      const g2 = gest.current; if (!g2 || ev.pointerId !== g2.pid) return; const st2 = useApp.getState(), q2 = P.current;
      const dx = ev.clientX - g2.x0, dy = ev.clientY - g2.y0; if (!g2.moved && Math.hypot(dx, dy) > 6) g2.moved = true;
      if ((g2.kind === 'key' || g2.kind === 'audio') && !g2.armed && g2.moved) { g2.kind = 'pan'; g2.region = 'grid'; g2.tapCancel = true; }
      if (g2.kind === 'pan') {
        if (!g2.moved) return; el.scrollLeft = g2.sl0 - dx; el.scrollTop = g2.st0 - dy;
        g2.samples.push({ t: performance.now(), x: ev.clientX, y: ev.clientY }); if (g2.samples.length > 5) g2.samples.shift();
      } else if (g2.kind === 'scrub') {
        const rr = el.getBoundingClientRect(); if (ev.clientX > rr.right - 28) el.scrollLeft += 12; else if (ev.clientX < rr.left + q2.LW + 28) el.scrollLeft -= 12;
        st2.setFrame(frameAt(ev.clientX));
      } else if (g2.kind === 'key' && g2.armed) {
        const maxF = Math.max(...g2.sel.map((s: KeySel) => s.f)), minF = Math.min(...g2.sel.map((s: KeySel) => s.f));
        const df = clampN(Math.round(dx / q2.pxf), -minF, Math.max(0, q2.shot.dur - 1 - maxF));
        if (df !== g2.df) { if (!g2.started) { st2.begin(); g2.started = true; } g2.df = df; st2.live((p) => { moveKeys(shotOf(p, st2.shotId), g2.sel, df); }); st2.set({ keySel: g2.sel.map((s: KeySel) => ({ ...s, f: s.f + df })) }); st2.setFrame(minF + df); }
      } else if (g2.kind === 'audio' && g2.armed) {
        const df = Math.round(dx / q2.pxf); if (!g2.started) { st2.begin(); g2.started = true; } st2.live((p) => editSounds(p, (l) => { if (l[0]) l[0].start = Math.max(0, g2.off0 + df); }));
      }
    };
    const upH = (ev: PointerEvent) => {
      const g2 = gest.current; if (!g2 || ev.pointerId !== g2.pid) return; const st2 = useApp.getState();
      cleanup.current?.(); gest.current = null;
      if (g2.moved) { suppress.current = true; setTimeout(() => (suppress.current = false), 60); }
      if(g2.kind==='key'&&!g2.started&&!g2.moved&&!P.current.multi&&!ev.shiftKey&&ev.type==='pointerup')keyActions(g2.sel,ev.clientX,ev.clientY);
      if (g2.kind === 'key' && g2.started) st2.end('Mover keyframes');
      if (g2.kind === 'audio') { if (g2.started) st2.end('Posição do áudio'); else if (!g2.moved) setAudioSel((v) => !v); }
      if (g2.kind === 'pan') {
        if (!g2.moved && g2.region === 'grid' && !g2.tapCancel) {
          st2.setFrame(g2.f); if (!P.current.multi && st2.keySel.length) st2.set({ keySel: [] });
          const now = performance.now(), lt = lastTap.current;
          if (now - lt.t < 380 && lt.ri === g2.ri && Math.abs(lt.x - ev.clientX) < 24 && g2.row) addKeyAt(g2.row, g2.f);
          lastTap.current = { t: now, x: ev.clientX, ri: g2.ri };
        } else if (g2.moved && g2.touch) { // inércia
          const s = g2.samples, a0 = s[0], a1 = s[s.length - 1], dt = Math.max(1, a1.t - a0.t); if (performance.now() - a1.t < 80) {
            let vx = (a1.x - a0.x) / dt, vy = (a1.y - a0.y) / dt; const tick = () => { if (Math.hypot(vx, vy) < 0.02 || !box.current) return; box.current.scrollLeft -= vx * 16; box.current.scrollTop -= vy * 16; vx *= 0.94; vy *= 0.94; requestAnimationFrame(tick); }; requestAnimationFrame(tick);
          }
        }
      }
    };
    addEventListener('pointermove', mv); addEventListener('pointerup', upH); addEventListener('pointercancel', upH);
    cleanup.current = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', upH); removeEventListener('pointercancel', upH); };
  };
  const tap = (fn: (e: React.MouseEvent) => void) => (e: React.MouseEvent) => { if (suppress.current) return; fn(e); };
  const toggleOpen = (id: string) => { const n = new Set(open); n.has(id) ? n.delete(id) : n.add(id); setOpen(n); };
  const allOpen = built.expandable.length > 0 && built.expandable.every((id) => open.has(id));
  const fit = () => { const el = box.current; if (el) { setPxf((el.clientWidth - LW - 40) / Math.max(1, shot.dur)); requestAnimationFrame(() => { el.scrollLeft = 0; }); } };
  const selectAllVisible = () => { const out: KeySel[] = []; for (const r of rows) if (r.kind === 'prop') for (const k of r.tr.k) out.push({ id: r.id, prop: r.prop, f: k.f }); useApp.getState().set({ keySel: out }); };

  // ───── desenho ─────
  const labelEls: React.ReactNode[] = [], svgEls: React.ReactNode[] = [];
  rows.slice(start, end).forEach((row, wi) => {
    const ri = start + wi, y = wi * ROW, cy = y + ROW / 2, cells = cellsW[wi] ?? [];
    const isSelRow = row.kind === 'obj' && sel.includes(row.id), isHead = row.kind === 'obj';
    svgEls.push(<rect key={'bg' + row.key} x={0} y={y} width={W} height={ROW} fill={isSelRow ? 'color-mix(in srgb,var(--accent) 16%,var(--panel))' : isHead ? 'var(--panel2)' : ri % 2 ? 'var(--panel3)' : 'var(--panel)'} />);
    svgEls.push(<line key={'ln' + row.key} x1={0} x2={W} y1={y + ROW - 0.5} y2={y + ROW - 0.5} stroke="var(--line)" strokeOpacity={0.6} />);
    // ----- rótulo -----
    const ind = Math.min(row.kind === 'audio' ? 0 : (row as any).depth, 6) * (wide ? 11 : 6);
    const base: React.CSSProperties = { position: 'absolute', top: ri * ROW, left: 0, width: LW, height: ROW, display: 'flex', alignItems: 'center', gap: 2, paddingLeft: 3 + ind, paddingRight: 12, borderRight: '2px solid var(--line)', borderBottom: '1px solid var(--line)', background: isSelRow ? 'color-mix(in srgb,var(--accent) 16%,var(--panel))' : isHead ? 'var(--panel2)' : ri % 2 ? 'var(--panel3)' : 'var(--panel)', boxShadow: isSelRow ? 'inset 3px 0 0 var(--accent)' : undefined, overflow: 'hidden' };
    if (row.kind === 'audio') {
      labelEls.push(<div key={row.key} style={{ ...base, paddingLeft: 8, boxShadow: audioSel ? 'inset 3px 0 0 var(--c-rig)' : undefined }}><Ic n="audio" s={14} /><span style={{ fontSize: 11.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{aud?.name}</span></div>);
      if (pk && aud) { const px = (pkDur * fps * pxf) / pk.length, x0 = LW + (aud.offset - cur.start) * pxf; svgEls.push(<g key="aud" transform={`translate(${x0} ${cy})`} opacity={audioSel ? 1 : 0.75}>{pk.map((v, i) => <line key={i} x1={i * px} x2={i * px} y1={-v * 15} y2={v * 15} stroke="var(--c-rig)" strokeWidth={Math.max(1, px * 0.8)} />)}</g>); }
      else svgEls.push(<text key="audn" x={LW + 10} y={cy + 4} fontSize="11" fill="var(--mute)">{t('a carregar forma de onda…')}</text>);
    } else if (row.kind === 'obj') {
      const o = row.o, name = o ? o.name : t('Câmara'), ic = o?.d.joint ? 'joint' : TYPE_ICON[(o?.type ?? 'camera') as keyof typeof TYPE_ICON];
      labelEls.push(
        <div key={row.key} style={base} onClick={tap((e) => { if (o) useApp.getState().select([o.id], multi || e.shiftKey); else toggleOpen('camera'); })}>
          {row.expandable ? <button className="ib sm" data-nogesture style={{ width: 26, height: 30, minWidth: 0, minHeight: 0, flex: 'none' }} aria-label={row.open ? t('Recolher') : t('Expandir')} onClick={tap((e) => { e.stopPropagation(); toggleOpen(row.id); })}><Ic n={row.open ? 'chevD' : 'chevR'} s={14} /></button> : <span style={{ width: 26, flex: 'none' }} />}
          {wide && <Ic n={ic} s={14} style={{ flex: 'none', color: o?.type === 'bone' ? 'var(--c-rig)' : o?.type === 'ctrl' ? 'var(--c-cam)' : 'var(--mute)' }} />}
          <span style={{ flex: 1, minWidth: 0, fontSize: 12, fontWeight: row.nKeys || row.nKids ? 700 : 400, color: o && !o.visible ? 'var(--mute)' : undefined, textDecoration: o && !o.visible ? 'line-through' : undefined, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</span>
          {wide && row.nKeys > 0 && <span className="lbl" style={{ fontSize: 10, flex: 'none' }} title={t('{n} chaves em {m} propriedades', { n: row.nKeys, m: row.nProps })}>{row.nKeys}◆</span>}
          {wide && o?.locked && <button className="ib sm" data-nogesture style={{ width: 24, height: 30, minWidth: 0, minHeight: 0, flex: 'none' }} aria-label={t('Desbloquear')} onClick={tap((e) => { e.stopPropagation(); useApp.getState().mutate('Bloquear', (p) => { const ob = objOf(shotOf(p, shotId), o.id); if (ob) ob.locked = false; }); })}><Ic n="lock" s={13} /></button>}
          {wide && o && <button className="ib sm" data-nogesture style={{ width: 28, height: 30, minWidth: 0, minHeight: 0, flex: 'none' }} aria-label={o.visible ? t('Ocultar') : t('Mostrar')} onClick={tap((e) => { e.stopPropagation(); useApp.getState().mutate('Visibilidade', (p) => { const ob = objOf(shotOf(p, shotId), o.id); if (ob) ob.visible = !ob.visible; }); })}><Ic n={o.visible ? 'eye' : 'eyeoff'} s={15} /></button>}
        </div>);
      // barra de exposição: da primeira à última chave. Sem chaves = camada estática (linha tracejada pelo plano todo).
      if (cells.length) { svgEls.push(<rect key={'sp' + row.key} x={X(cells[0].f)} y={cy - 3} width={Math.max(2, (cells[cells.length - 1].f - cells[0].f) * pxf)} height={6} rx={3} fill="var(--ink)" opacity={0.13} />); }
      else svgEls.push(<line key={'st' + row.key} x1={X(0)} x2={X(shot.dur - 1)} y1={cy} y2={cy} stroke="var(--mute)" strokeOpacity={0.45} strokeWidth={2} strokeDasharray="2 5" />);
    } else {
      const tr = row.tr, ex = !!tr.expr, cyc = tr.cycle && tr.cycle !== 'none';
      labelEls.push(
        <div key={row.key} style={{ ...base, paddingLeft: 3 + ind + 16, gap: 4 }} onClick={tap((e) => { if (row.id !== 'camera' && !sel.includes(row.id)) useApp.getState().select([row.id]); setMenu({ x: e.clientX, y: e.clientY, id: row.id, prop: row.prop }); })}>
          <span style={{ width: 8, height: 8, borderRadius: 4, background: (INTERP_META[tr.k[0]?.i ?? 'linear'] ?? INTERP_META.linear).color, flex: 'none' }} />
          <span style={{ flex: 1, minWidth: 0, fontSize: 11.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{propLabel(row.prop)}</span>
          {cyc && <span title={t('Repete (ciclo)')} style={{ color: 'var(--c-rig)', flex: 'none', display: 'flex' }}><Ic n="loop" s={12} /></span>}
          {ex && <span title={t('Tem expressão')} style={{ fontSize: 11, color: 'var(--c-cam)', fontWeight: 700, flex: 'none' }}>ƒ</span>}
        </div>);
      const ks = tr.k;
      for (let j = 0; j < ks.length - 1; j++) { const m = INTERP_META[ks[j].i] ?? INTERP_META.linear, x0 = X(ks[j].f), x1 = X(ks[j + 1].f); if (x1 < x0) continue; svgEls.push(ks[j].i === 'hold' ? <path key={`s${row.key}${j}`} d={`M${x0} ${cy + 3}H${x1}V${cy - 3}`} fill="none" stroke={m.color} strokeWidth={2} /> : <rect key={`s${row.key}${j}`} x={x0} y={cy - 4} width={Math.max(1, x1 - x0)} height={8} rx={4} fill={m.color} opacity={0.3} />); }
      if (cyc && ks.length > 1) { const x0 = X(ks[ks.length - 1].f), x1 = X(shot.dur - 1); if (x1 > x0) svgEls.push(<g key={'cy' + row.key}><line x1={x0} x2={x1} y1={cy} y2={cy} stroke="var(--c-rig)" strokeWidth={3} strokeDasharray="6 4" opacity={0.7} /><text x={x0 + 8} y={cy - 7} fontSize="9" fill="var(--c-rig)">{tr.cycle === 'pingpong' ? '⇄' : '↻'}</text></g>); }
    }
    // ----- chaves -----
    const d0 = clampN(pxf * 0.55, 4, 8);
    for (const c of cells) {
      const cx = X(c.f), on = c.sels.length > 0 && c.sels.every((s) => keySet.has(keyId(s))), any = !on && c.sels.some((s) => keySet.has(keyId(s)));
      if (on || any) svgEls.push(<path key={`h${row.key}${c.f}`} d={dia(cx, cy, d0 + 5.5)} fill="var(--accent)" opacity={on ? 0.28 : 0.15} />);
      let el: React.ReactNode;
      if (row.kind === 'prop') { const col = (INTERP_META[c.i ?? 'linear'] ?? INTERP_META.linear).color; el = <path d={c.i === 'hold' ? sq(cx, cy, on ? d0 + 2 : d0) : dia(cx, cy, on ? d0 + 2 : d0)} fill={on ? 'var(--accent)' : col} stroke={on ? '#fff' : 'rgba(255,255,255,.9)'} strokeWidth={on ? 2 : 1} />; }
      else if (c.kind === 'own') el = <path d={dia(cx, cy, (on ? d0 + 2 : d0) + 0.5)} fill={on ? 'var(--accent)' : 'var(--ink)'} stroke="var(--panel)" strokeWidth={on ? 2 : 1.2} />;
      else el = <path d={dia(cx, cy, on ? d0 + 1.5 : d0 - 0.5)} fill={on ? 'var(--accent)' : 'var(--panel)'} stroke={on ? '#fff' : 'var(--ink)'} strokeWidth={1.5} opacity={on ? 1 : 0.8} />;
      svgEls.push(<g key={`k${row.key}${c.f}`} data-frame={c.f} style={{cursor:'pointer'}}>
        <rect x={cx-12} y={cy-16} width={24} height={32} fill="transparent"/>{el}</g>);
    }
  });

  // régua
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500].find((s) => s * pxf >= 34) ?? 1000;
  const ticks: React.ReactNode[] = [];
  for (let f = 0; f < shot.dur; f += 1) {
    const major = f % step === 0, sec = f % fps === 0; if (!major && !(pxf >= 8 && sec)) continue;
    ticks.push(<g key={f}><line x1={X(f)} x2={X(f)} y1={major ? 19 : 23} y2={HEAD} stroke="var(--mute)" strokeOpacity={major ? 1 : 0.5} />{major && <text x={X(f) + 3} y={HEAD - 11} fontSize="9.5" fill="var(--mute)">{f + 1}</text>}</g>);
  }

  return (
    <div className="flex flex-col" style={{ flex: 1, minHeight: 0 }}>
      <div className="row" style={{ padding: '2px 4px', gap: 2, overflowX: 'auto', flexWrap: 'nowrap', borderBottom: '1px solid var(--line)' }}>
        <Seg value={filter} opts={[['sel', t('Seleção')], ['anim', t('Animados')], ['all', t('Todos')]]} onChange={(v) => set({ tlFilter: v })} />
        <span style={{ flex: 1 }} />
        <IBtn icon={allOpen ? 'colall' : 'expall'} label={allOpen ? t('Recolher todas as camadas') : t('Expandir todas as camadas (mostra as propriedades animadas)')} sm onClick={() => setOpen(allOpen ? new Set() : new Set(built.expandable.slice(0, 400)))} />
        <IBtn icon="zoomout" label={t('Menos zoom')} sm onClick={() => setPxf(pxf / 1.35)} />
        <IBtn icon="zoomin" label={t('Mais zoom')} sm onClick={() => setPxf(pxf * 1.35)} />
        <IBtn icon="zoomfit" label={t('Ajustar o plano à largura')} sm onClick={fit} />
      </div>
      <KeyBar multi={multi} setMulti={setMulti} shotId={shotId} selectAll={selectAllVisible} />
      <div ref={box} onPointerDown={onDown} onScroll={() => { const el = box.current!; setView((v) => (v.top === el.scrollTop && v.h === el.clientHeight ? v : { top: el.scrollTop, h: el.clientHeight })); }}
        onWheel={(e) => { if (e.ctrlKey) { e.preventDefault(); setPxf(pxf * (e.deltaY < 0 ? 1.15 : 0.87)); } }}
        style={{ overflow: 'auto', position: 'relative', flex: 1, minHeight: 80, touchAction: 'none', overscrollBehavior: 'contain', background: 'var(--panel)' }} role="grid" aria-label={t('Camadas e keyframes')}>
        <div style={{ width: W, height: Hh, position: 'relative' }}>
          <div style={{ position: 'sticky', top: 0, zIndex: 6, height: HEAD, width: W, background: 'var(--panel2)', borderBottom: '2px solid var(--line)' }}>
            <svg width={W} height={HEAD} style={{ position: 'absolute', left: 0, top: 0, display: 'block' }}>
              <g data-dur-handle="" data-nogesture="" style={{ cursor: 'ew-resize' }}><rect x={X(shot.dur - 1) + pxf / 2} y={0} width={84} height={HEAD} fill="var(--line)" opacity={0.4} /><rect x={X(shot.dur - 1) + pxf / 2 - 3} y={2} width={8} height={HEAD - 4} rx={2} fill="var(--accent)"><title>{t('Arraste para mudar a duração do plano')}</title></rect></g>
              {range && <rect x={X(range[0]) - pxf / 2} y={HEAD - 8} width={(range[1] - range[0] + 1) * pxf} height={8} fill="var(--accent)" opacity={0.5} />}
              {ticks}
              {shot.markers.map((m) => <g key={m.f} data-marker={m.f} style={{ cursor: 'pointer' }}><path d={`M${X(m.f)} 0v${HEAD}`} stroke="var(--warn)" strokeWidth={2} /><path d={`M${X(m.f)} 1h${Math.max(30, m.name.length * 6.2 + 10)}l-5 6 5 6h-${Math.max(30, m.name.length * 6.2 + 10)}z`} fill="var(--warn)" /><text x={X(m.f) + 4} y={11} fontSize="9" fill="#000" pointerEvents="none">{m.name}</text></g>)}
            </svg>
            <PlayheadFlag LW={LW} pxf={pxf} />
            <div data-nogesture style={{ position: 'sticky', left: 0, width: LW, height: HEAD, zIndex: 4, background: 'var(--panel2)', borderRight: '2px solid var(--line)', display: 'flex', alignItems: 'center', gap: 4, padding: '0 4px'}}>
              <button className="ib sm" style={{ width: 26, height: 26, minWidth: 0, minHeight: 0 }} aria-label={wide ? t('Estreitar nomes') : t('Alargar nomes')} aria-pressed={wide} onClick={() => setWide(!wide)}><Ic n="names" s={14} /></button>
              {wide && <span className="lbl" style={{ whiteSpace: 'nowrap' }}>{nR} {nR === 1 ? t('linha') : t('linhas')}</span>}
            </div>
          </div>
          <div style={{ position: 'sticky', left: 0, width: LW, height: 0, zIndex: 5 }}>{labelEls}</div>
          <svg width={W} height={(end - start) * ROW} style={{ position: 'absolute', left: 0, top: HEAD + start * ROW, display: 'block' }}>
            <defs>
              <pattern id="tl-f" width={pxf} height={ROW} patternUnits="userSpaceOnUse" x={LW}><path d={`M${pxf - 0.5} 0V${ROW}`} stroke="var(--line)" strokeOpacity={pxf >= 9 ? 0.45 : 0} /></pattern>
              <pattern id="tl-s" width={pxf * fps} height={ROW} patternUnits="userSpaceOnUse" x={LW}><path d={`M${pxf * fps - 0.5} 0V${ROW}`} stroke="var(--mute)" strokeOpacity={0.5} /></pattern>
            </defs>
            {svgEls}
            <rect x={LW} y={0} width={total} height={(end - start) * ROW} fill="url(#tl-f)" pointerEvents="none" />
            <rect x={LW} y={0} width={total} height={(end - start) * ROW} fill="url(#tl-s)" pointerEvents="none" />
            <rect x={LW + total} y={0} width={80} height={(end - start) * ROW} fill="var(--line)" opacity={0.35} pointerEvents="none" />
          </svg>
          <PlayheadLine LW={LW} pxf={pxf} />
          {!nR && <div className="lbl" style={{ position: 'absolute', top: HEAD + 10, left: LW + 12, width: 'calc(100vw - ' + (LW + 40) + 'px)', maxWidth: 420, lineHeight: 1.5 }}>{filter === 'sel' ? t('Nenhuma camada selecionada. Toque num objeto no palco ou mude o filtro para «Animados» ou «Todos».') : filter === 'anim' ? t('Nada está animado neste plano. Mude para «Todos» para ver as camadas, selecione uma e use ◆+ (chave de pose) ou ative «Auto».') : t('Este plano ainda não tem objetos.')}</div>}
        </div>
      </div>
      {menu && <TrackMenu {...menu} onClose={() => setMenu(null)} />}
    </div>
  );
}

// ───────────────────────────── Barra de ações das chaves ─────────────────────────────
function KeyBar({ multi, setMulti, shotId, selectAll }: { multi: boolean; setMulti: (b: boolean) => void; shotId: string; selectAll: () => void }) {
  const project = useApp((s) => s.project)!, keySel = useApp((s) => s.keySel), clip = useApp((s) => s.clip), frame = useApp((s) => s.frame); const a = useApp.getState();
  const shot = shotOf(project, shotId), n = keySel.length;
  const run = (label: string, fn: (sh: any, sel: KeySel[]) => KeySel[] | void) => { let out: KeySel[] | undefined; useApp.getState().mutate(label, (p) => { out = fn(shotOf(p, shotId), keySel) || undefined; }); if (out) useApp.getState().set({ keySel: out }); };
  const validSel = keySel.filter((s) => !!shot.tracks[s.id]?.[s.prop]?.k.some((k) => k.f === s.f));
  const first = validSel[0] ?? keySel[0], tr = first && shot.tracks[first.id]?.[first.prop], key = tr?.k.find((k) => k.f === first.f);
  const interps = new Set(validSel.map((s) => shot.tracks[s.id]?.[s.prop]?.k.find((k) => k.f === s.f)?.i).filter(Boolean) as InterpT[]); const interp = interps.size === 1 ? [...interps][0] : '';
  const nudge = (df: number) => { if (Math.min(...keySel.map((s) => s.f)) + df < 0) return; run('Mover keyframes', (sh, sel) => { const o = moveKeys(sh, sel, df); return o; }); a.setFrame(Math.min(...keySel.map((s) => s.f)) + df); };
  const desc = n === 1 && first ? `${first.id === 'camera' ? t('Câmara') : objOf(shot, first.id)?.name ?? '?'} › ${propLabel(first.prop)} · q${first.f + 1}${key && typeof key.v === 'number' ? ' = ' + fmtVal(key.v) : ''}` : t('{n} chaves em {m} objetos', { n, m: new Set(keySel.map((s) => s.id)).size });
  const bar: React.CSSProperties = { padding: '0 4px', gap: 2, minHeight: 'calc(var(--ctl) + 2px)', overflowX: 'auto', flexWrap: 'nowrap', borderBottom: '1px solid var(--line)', background: n ? 'color-mix(in srgb,var(--accent) 9%,var(--panel))' : undefined, flex: 'none' };
  const paste = <IBtn icon="paste" label={t('Colar na posição atual')} sm disabled={!clip.length} onClick={() => { let out: KeySel[] = []; useApp.getState().mutate('Colar keyframes', (p) => { out = pasteKeys(shotOf(p, shotId), clip, frame, useApp.getState().sel[0]); }); useApp.getState().set({ keySel: out }); }} />;
  if (!n) return (
    <div className="row" style={bar}>
      <IBtn icon={multi ? 'check' : 'select'} on={multi} label={t('Seleção múltipla de chaves')} sm onClick={() => setMulti(!multi)} />
      <details className="hint-detail" style={{ flex: 1 }}><summary><Ic n="info" s={13} />{t('Dicas da timeline')}</summary><p>{t('Toque numa ◆ para a editar · toque duplo numa linha cria uma chave · arraste o fundo para navegar')}</p></details>
      {paste}
    </div>
  );
  return (
    <div className="row" style={bar}>
      <IBtn icon={multi ? 'check' : 'select'} on={multi} label={t('Seleção múltipla de chaves')} sm onClick={() => setMulti(!multi)} />
      <span style={{ flex: 1, minWidth: 56, fontSize: 11,  fontWeight: 700, lineHeight: 1.2, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>{desc}</span>
      <IBtn icon="stepB" label={t('Mover chave −1 quadro')} sm onClick={() => nudge(-1)} />
      <IBtn icon="stepF" label={t('Mover chave +1 quadro')} sm onClick={() => nudge(1)} />
      <select className="inp" style={{ width: 84, flex: 'none', padding: '0 2px', borderLeft: `4px solid ${interp ? INTERP_META[interp as InterpT].color : 'var(--line)'}` }} value={interp} onChange={(e) => e.target.value && run('Interpolação', (sh, sel) => { setInterpKeys(sh, sel, e.target.value as InterpT); })} aria-label={t('Interpolação')}>
        {!interp && <option value="">{t('Misto…')}</option>}{INTERP_LIST.map((v) => <option key={v} value={v}>{t(INTERP_META[v].label)}</option>)}
      </select>
      <IBtn icon="copy" label={t('Copiar chaves')} sm onClick={() => { useApp.getState().set({ clip: copyKeys(shot, keySel) }); a.toast(t('{n} chaves copiadas', { n })); }} />
      <IBtn icon="trash" label={t('Apagar chaves')} sm onClick={() => { run('Apagar keyframes', (sh, sel) => { deleteKeys(sh, sel); return []; }); }} />
      <IBtn icon="more" label={t('Mais ações com chaves')} sm onClick={(e) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); const f0 = Math.min(...keySel.map((s) => s.f));
        useApp.getState().set({ menu: { x: Math.max(8, r.right - 220), y: r.bottom + 4, items: [
          { label: t('Colar aqui (quadro atual)'), run: () => { if (!clip.length) { useApp.getState().toast(t('Nada para colar.')); return; } let out: KeySel[] = []; useApp.getState().mutate('Colar keyframes', (p) => { out = pasteKeys(shotOf(p, shotId), clip, frame, useApp.getState().sel[0]); }); useApp.getState().set({ keySel: out }); } },
          { label: t('Duplicar no quadro atual'), run: () => { let out: KeySel[] = []; useApp.getState().mutate('Duplicar keyframes', (p) => { const sh = shotOf(p, shotId); out = pasteKeys(sh, copyKeys(sh, keySel), frame); }); useApp.getState().set({ keySel: out }); } },
          { label: t('Esticar intervalo ×2'), run: () => run('Esticar intervalo', (sh, sel) => stretchKeys(sh, sel, 2, f0)) },
          { label: t('Comprimir intervalo ×0,5'), run: () => run('Comprimir intervalo', (sh, sel) => stretchKeys(sh, sel, 0.5, f0)) },
          { label: t('Selecionar todas as chaves visíveis'), run: selectAll },
          { label: t('Limpar seleção'), run: () => useApp.getState().set({ keySel: [] }) },
        ] } }); }} />
    </div>
  );
}

function TrackMenu({ x, y, id, prop, onClose }: { x: number; y: number; id: string; prop: string; onClose: () => void }) {
  const S = useUI(); const shot = shotOf(S.project!, S.shotId); const tr = shot.tracks[id]?.[prop]; const [ex, setEx] = useState(tr?.expr ?? '');
  if (!tr) return null;
  const used = [...new Set(tr.k.map((k) => k.i))];
  const start=tr.k[0]?.f??0,span=(tr.k[tr.k.length-1]?.f??0)-start;
  const stretch=(factor:number)=>{
    const frames=tr.k.map(k=>start+Math.round((k.f-start)*factor));
    if(frames.some((f,i)=>f>=shot.dur || (i>0 && f<=frames[i-1])))return S.toast(t('Sem espaço para as chaves.'),'err');
    S.mutate('Ajustar duração',p=>{shotOf(p,S.shotId).tracks[id][prop].k.forEach((k,i)=>{k.f=frames[i]})});
  };
  return (
    <Pop x={x} y={y} onClose={onClose} w={290}>
      <div className="grid gap-2">
        <div style={{ fontWeight: 700 }}>{id === 'camera' ? t('Câmara') : objOf(shot, id)?.name} › {propLabel(prop)}</div>
        <div className="lbl">{tr.k.length ? t('{n} chaves, do quadro {a} ao {b}', { n: tr.k.length, a: tr.k[0].f + 1, b: tr.k[tr.k.length - 1].f + 1 }) : t('Sem chaves')}</div>
        <div className="row" style={{ flexWrap: 'wrap', gap: 4 }}>{used.map((i) => <span key={i} className="chip" style={{ borderColor: INTERP_META[i].color, borderWidth: 2 }} title={t(INTERP_META[i].hint)}>{t(INTERP_META[i].label)}</span>)}</div>
        {span>0 && <><div className="lbl">{t('Duração da faixa')}</div>
          <div className="row">{[.5,1.5,2].map(f=><button className="btn" key={f} onClick={()=>stretch(f)}>{f}×</button>)}</div>
          <button className="btn" onClick={()=>S.mutate('Fechar ciclo',p=>{
            const track=shotOf(p,S.shotId).tracks[id][prop];const end=track.k[track.k.length-1];
            track.k.push({f:end.f+Math.max(1,Math.round(span/4)),v:JSON.parse(JSON.stringify(track.k[0].v)),i:'easeInOut'});track.cycle='loop';
          })} disabled={start+span+Math.max(1,Math.round(span/4))>=shot.dur}>{t('Fechar ciclo com a pose inicial')}</button></>}
        <div className="lbl">{t('Repetição (movimento procedural)')}</div>
        <Seg value={tr.cycle ?? 'none'} opts={[['none', t('Nenhuma')], ['loop', t('Ciclo')], ['pingpong', t('Vai-e-vem')]]} onChange={(v) => S.mutate('Ciclo de faixa', (p) => { shotOf(p, S.shotId).tracks[id][prop].cycle = v; })} />
        <div className="lbl">{t('Expressão (v = valor, t = segundos, f = quadro)')}</div>
        <input className="inp" value={ex} placeholder="v + sin(t*6)*10" onChange={(e) => setEx(e.target.value)} onBlur={() => { if (!exprValid(ex)) S.toast(t('Expressão inválida'), 'err'); else S.mutate('Expressão', (p) => { const T = shotOf(p, S.shotId).tracks[id][prop]; if (ex) T.expr = ex; else clearTrackExpression(shotOf(p, S.shotId), id, prop); }); }} />
        <div className="lbl">{t('Funções: sin cos abs min max clamp mix noise wiggle saw pulse sqrt pow floor round')}</div>
        <div className="row"><button className="btn sm dan" onClick={() => { S.mutate('Apagar faixa', (p) => { const t2 = shotOf(p, S.shotId).tracks[id]; delete t2[prop]; }); onClose(); }}>{t('Apagar trilha')}</button><button className="btn sm" onClick={onClose}>{t('Fechar')}</button></div>
      </div>
    </Pop>
  );
}
