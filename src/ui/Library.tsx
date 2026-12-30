import {askName} from './naming';
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { canAutoKey, isDrawSafe, useApp } from '../core/store';
import { BUILTIN_LIBRARY, CATEGORIES, thumbSVG } from '../content/library';
import { delLib, listLib, putLib } from '../io/db';
import { Btn, Empty } from './widgets';
import { t } from '../i18n';
import { instantiate, objOf, setProp, shotOf, toOrigin, topLevel } from '../core/ops';
import { applyMotion } from '../rig/characters';
import { applyPose } from '../rig/characters';
import { applyBodyPose, charRootOf } from './Panels';
import { descendants, evalShot } from '../engine/scene';
import { worldAABB } from '../engine/bounds';
import type { LibItem, Obj } from '../core/types';
import { clone, uid } from '../core/util';
import { importSVG } from '../io/svgimport';
import { addAssetFromDataURL, fileToDataURL } from '../io/assets';
import { Ic } from './Icons';
import { applyAction } from '../lab/ui/LabBar';
import { labKind } from '../lab/store';
import { labAction, labFace, legacyMotion, legacyPose } from '../lab/legacy';

const thumbURLs=new WeakMap<LibItem,string>();
const thumbJobs=new Set<()=>void>();
let scheduled=false;
function scheduleThumbs(){
  if(scheduled||!thumbJobs.size)return;
  scheduled=true;
  const paint=()=>{
    scheduled=false;
    const next=thumbJobs.values().next().value;
    if(next){thumbJobs.delete(next);next();}
    scheduleThumbs();
  };
  // Work in small batches and give playback a paint before generating another image.
  requestAnimationFrame(()=>{
    if('requestIdleCallback' in window)window.requestIdleCallback(paint,{timeout:150});else setTimeout(paint,0);
  });
}

const LibraryTile=memo(function LibraryTile({it,selected,load,index,total,choose,insert}: {it:LibItem;selected:boolean;load:boolean;index:number;total:number;choose:(it:LibItem)=>void;insert:(it:LibItem)=>void}){
  const [src,setSrc]=useState(()=>thumbURLs.get(it));
  useEffect(()=>{
    if(src||!load)return;
    const task=()=>{
      let url=thumbURLs.get(it);
      if(!url){
        try{url='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(thumbSVG(it,80));thumbURLs.set(it,url);}
        catch{return;}
      }
      setSrc(url);
    };
    thumbJobs.add(task);scheduleThumbs();
    return ()=>{thumbJobs.delete(task);};
  },[it,src,load]);
  return <button type="button" className="libTile" data-index={index} aria-posinset={index+1} aria-setsize={total} aria-pressed={selected} onClick={()=>choose(it)} onDoubleClick={()=>insert(it)}>
    <span className="checker libPreview">{src ? <img src={src} alt="" draggable={false} decoding="async"/> : <Ic n="layers2" s={19}/>}</span>
    <span className="libTileName">{it.name}</span>
  </button>;
});

const ROW=107;
function WindowedLibrary({items,sel,choose,insert}:{items:LibItem[];sel:LibItem|null;choose:(it:LibItem)=>void;insert:(it:LibItem)=>void}){
  const ref=useRef<HTMLDivElement>(null), focus=useRef(-1);
  const [box,setBox]=useState({columns:3,top:0,height:210});
  const resize=useCallback(()=>{
    const el=ref.current;if(!el)return;
    const width=el.clientWidth, next={columns:Math.max(1,Math.floor((width-6)/91)),top:el.scrollTop,height:el.clientHeight};
    setBox(prev=>prev.columns===next.columns&&prev.top===next.top&&prev.height===next.height?prev:next);
  },[]);
  useLayoutEffect(()=>{const el=ref.current!;const ro=new ResizeObserver(resize);ro.observe(el);resize();return ()=>ro.disconnect();},[resize]);
  useLayoutEffect(()=>{if(ref.current)ref.current.scrollTop=0;resize();},[items,resize]);
  const rows=Math.ceil(items.length/box.columns), first=Math.min(Math.max(0,rows-1),Math.floor(box.top/ROW)), last=Math.min(rows,Math.ceil((box.top+box.height)/ROW)+1);
  const start=Math.max(0,first-1)*box.columns, end=Math.min(items.length,(last+1)*box.columns);
  useLayoutEffect(()=>{
    if(focus.current<0)return;
    const target=ref.current?.querySelector<HTMLButtonElement>(`button[data-index="${focus.current}"]`);
    if(target){focus.current=-1;target.focus({preventScroll:true});}
  });
  return <div className="libraryGrid" ref={ref} onScroll={resize} role="group" aria-label={`${t('Acervo')}: ${items.length}`} onKeyDown={e=>{
    const index=Number((e.target as HTMLElement).closest<HTMLElement>('[data-index]')?.dataset.index);
    if(!Number.isFinite(index))return;
    const delta=({ArrowRight:1,ArrowLeft:-1,ArrowUp:-box.columns,ArrowDown:box.columns,Home:-items.length,End:items.length} as Record<string,number>)[e.key];
    if(delta===undefined)return;e.preventDefault();
    const target=Math.max(0,Math.min(items.length-1,index+delta)),y=Math.floor(target/box.columns)*ROW,el=ref.current!;
    const button=el.querySelector<HTMLButtonElement>(`button[data-index="${target}"]`);
    if(y<el.scrollTop)el.scrollTop=y;
    else if(y+ROW>el.scrollTop+box.height)el.scrollTop=y+ROW-box.height;
    if(button)button.focus({preventScroll:true});else {focus.current=target;resize();}
  }}>
    {items.length ? <div className="libraryWindow" style={{gridTemplateColumns:`repeat(${box.columns},minmax(0,1fr))`,paddingTop:Math.max(0,first-1)*ROW,paddingBottom:(rows-Math.ceil(end/box.columns))*ROW}}>
      {items.slice(start,end).map((it,i)=><LibraryTile key={it.id} it={it} index={start+i} total={items.length} selected={sel===it} load={Math.floor((start+i)/box.columns)>=first&&start+i<last*box.columns} choose={choose} insert={insert}/>)}
    </div> : <Empty>{t('Nenhum item encontrado.')}</Empty>}
  </div>;
}

export default memo(function LibraryPanel() {
  const has = useApp(s=>!!s.project);
  const [cat, setCat] = useState('all'); const [q, setQ] = useState(''); const [user, setUser] = useState<LibItem[]>([]); const [sel, setSel] = useState<LibItem | null>(null);
  const reload = () => listLib().then(l => setUser(l.filter(x => !labKind(x)))).catch(() => setUser([]));
  useEffect(() => { let mounted=true;listLib().then(items=>{if(mounted)setUser(items.filter(x => !labKind(x)));}).catch(()=>{});return ()=>{mounted=false;}; }, []);
  const items = useMemo(() => {
    const kinds = CATEGORIES.find((c) => c.id === cat)?.kinds ?? [], uq = q.toLowerCase();
    return (cat==='mine'?user:[...BUILTIN_LIBRARY, ...user]).filter((it) => (!kinds.length || kinds.includes(it.kind)) && (!uq || (it.name + ' ' + (it.tags ?? []).join(' ')).toLowerCase().includes(uq)));
  }, [cat, q, user]);
  const choose=useCallback((it:LibItem)=>setSel(old=>old===it?null:it),[]);
  const insert = useCallback((it: LibItem) => {
    const S = useApp.getState();
    if (!S.project) { if (!it.objects.length) return S.toast(t('Este recurso aplica-se a objetos de um projeto. Abra ou crie um projeto primeiro.'), 'err'); void (async () => { const [{ blankProject }, { persistNew }] = await Promise.all([import('../content/projects'), import('./Manager')]); const p = blankProject(it.name); await persistNew(p); await S.openProject(p); insertRef.current(it); })(); return; }
    const shot = shotOf(S.project, S.shotId), root = charRootOf(shot, S.sel[0]);
    if (root?.d.lab && ['pose', 'expression', 'motion'].includes(it.kind)) { // personagem do Creator Lab: quatro ângulos de uma vez
      if (isDrawSafe(S)) return S.toast(t('Modo Desenho não cria animações. Troque para Animação ou Composição para aplicar.')); const act = it.kind === 'motion' ? labAction(it.id) : null; if (act) return applyAction(root.id, act, S.frame);
      S.mutate('Aplicar ' + it.name, (p) => { const sh = shotOf(p, S.shotId), o = objOf(sh, root.id)!; if (it.kind === 'pose') legacyPose(sh, o, it.data, S.frame); else if (it.kind === 'expression') labFace(sh, o, it.data, S.frame); else legacyMotion(sh, o, it.data, S.frame, true); }); return S.toast(t('«{n}» aplicado em todos os ângulos.', { n: it.name }), 'ok');
    }
    if (it.kind === 'pose') { if (!root) return S.toast(t('Selecione um personagem.'), 'err'); S.mutate('Aplicar pose', (p) => applyBodyPose(shotOf(p, S.shotId), objOf(shotOf(p, S.shotId), root.id)!, it.data, S.frame)); return S.toast(t('Pose aplicada no quadro {f}.', { f: S.frame + 1 }), 'ok'); }
    if (it.kind === 'expression') { const face = root ? [root, ...descendants(shot, root.id)].find((x) => x.type === 'face') : S.sel.map((i) => objOf(shot, i)).find((x) => x?.type === 'face'); if (!face) return S.toast(t('Selecione um personagem ou rosto.'), 'err'); S.mutate('Aplicar expressão', (p) => applyPose(shotOf(p, S.shotId), face.id, it.data, S.frame)); return S.toast(t('Expressão aplicada.'), 'ok'); }
    if (it.kind === 'motion') { if (!root) return S.toast(t('Selecione um personagem.'), 'err'); S.mutate('Aplicar movimento', (p) => applyMotion(shotOf(p, S.shotId), root.id, it.data, S.frame, 'loop')); return S.toast(t('Movimento aplicado em ciclo.'), 'ok'); }
    if (it.kind === 'effect-preset') { if (!S.sel.length) return S.toast(t('Selecione objetos.'), 'err'); S.mutate('Aplicar efeito', (p) => { const sh = shotOf(p, S.shotId); for (const id of S.sel) for (const [k, v] of Object.entries(it.data.p)) setProp(sh, id, k, v, S.frame, canAutoKey(S), 'easeInOut', isDrawSafe(S)); }); return S.toast(t('Efeito aplicado.'), 'ok'); }
    const at: [number, number] = [S.view.x, S.view.y + (it.objects.some(o=>o.d.character) ? 140 : 0)]; let ids: string[] = [];
    S.mutate('Inserir ' + it.name, (p) => { ids = instantiate(shotOf(p, S.shotId), it, at, S.focus && objOf(shotOf(p, S.shotId), S.focus) ? S.focus : null); });
    S.set({ sel: ids }); S.toast(t('«{n}» inserido — todos os elementos são editáveis.', { n: it.name }), 'ok');
  },[]);
  const insertRef = useRef(insert); insertRef.current = insert;
  const saveSel = async () => {
    const S = useApp.getState();
    if (!S.project || !S.sel.length) return S.toast(t('Selecione objetos para guardar.'), 'err');
    const shot = shotOf(S.project, S.shotId), ev = evalShot(shot, S.frame, S.project.fps), roots = topLevel(shot, S.sel);
    const name = await askName(t('Nome do item'), objOf(shot, roots[0])?.name ?? 'Item'); if (!name) return;
    const all: Obj[] = roots.flatMap((id) => [objOf(shot, id)!, ...descendants(shot, id)]);
    const objs = clone(all); let g: Obj | null = null;
    if (roots.length > 1) { g = { id: uid(), name, type: 'group', parent: null, visible: true, locked: false, blend: 'normal', p: { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1, skewX: 0, px: 0, py: 0, opacity: 1, blur: 0, shadow: 0, shadowX: 6, shadowY: 6, shadowBlur: 6, glow: 0, distort: 0 }, d: {} }; for (const o of objs) if (roots.includes(o.id)) o.parent = g.id; }
    else { objs[0].parent = null; }
    let b: any = null; for (const id of roots) { const r = ev.byId.get(id), bb = r && worldAABB(r); if (bb) b = b ? { x0: Math.min(b.x0, bb.x0), y0: Math.min(b.y0, bb.y0), x1: Math.max(b.x1, bb.x1), y1: Math.max(b.y1, bb.y1) } : bb; }
    const r0 = ev.byId.get(roots[0])!; const ox = roots.length === 1 ? r0.p.x : 0, oy = roots.length === 1 ? r0.p.y : 0; const tracks = clone(Object.fromEntries(all.filter((o) => shot.tracks[o.id]).map((o) => [o.id, shot.tracks[o.id]]))); if (roots.length === 1) toOrigin(objs[0], tracks, ox, oy);
    const it: LibItem = { id: uid('u'), kind: objs.some((o) => o.d.character) ? 'character' : 'object', name, objects: g ? [g, ...objs] : objs, tracks, ik: clone(shot.ik.filter((c) => all.some((o) => o.id === c.upper))), ext: b ? [b.x0 - ox, b.y0 - oy, b.x1 - ox, b.y1 - oy] : [-50, -50, 50, 50], license: t('Item pessoal'), tags: ['meu'] };
    await putLib(it); await reload(); S.toast(t('Guardado no acervo, em Meus itens (disponível em todos os projetos).'), 'ok');
  };
  const importFile = () => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = '.svg,image/*'; i.onchange = async () => {
      const S = useApp.getState();
      const f = i.files?.[0]; if (!f || !S.project) return;
      try {
        if (f.name.toLowerCase().endsWith('.svg') || f.type === 'image/svg+xml') { S.openDialog('import-svg', { text: await f.text(), name: f.name }); return; }
        const data = await fileToDataURL(f), a = addAssetFromDataURL(f.name, 'image', f.type, data); const im = await new Promise<HTMLImageElement>((res, rej) => { const x = new Image(); x.onload = () => res(x); x.onerror = () => rej(new Error('imagem inválida')); x.src = data; });
        const s = Math.min(1, 500 / Math.max(im.width, im.height)); const o: Obj = { id: uid(), name: f.name, type: 'image', parent: null, visible: true, locked: false, blend: 'normal', p: { x: S.view.x, y: S.view.y, rotation: 0, scaleX: 1, scaleY: 1, skewX: 0, px: 0, py: 0, opacity: 1, w: im.width * s, h: im.height * s, blur: 0, shadow: 0, shadowX: 6, shadowY: 6, shadowBlur: 6, glow: 0, distort: 0 }, d: { asset: a.meta.id } };
        S.mutate('Importar imagem', (p) => { p.assets[a.meta.id] = a.meta; shotOf(p, S.shotId).objects.push(o); }); S.set({ sel: [o.id] }); S.toast(t('Imagem importada (referência/cenário).'), 'ok');
      } catch (e: any) { S.toast(t('Falha ao importar: ') + e.message, 'err'); }
    }; i.click();
  };
  void importSVG;
  return (
    <div className="flex flex-col libraryPane" style={{ flex: 1, minHeight: 0 }}>
      <div className="row" style={{ padding: 6 }}><Ic n="search" s={16} /><input className="inp" placeholder={t('Pesquisar no acervo…')} value={q} onChange={(e) => {setQ(e.target.value);setSel(null)}} aria-label={t('Pesquisar')} /></div>
      <div className="libFilters"><select className="inp" value={cat} aria-label={t('Categoria')} onChange={e=>{setCat(e.target.value);setSel(null)}}>{CATEGORIES.map(c=><option key={c.id} value={c.id}>{t(c.pt)}</option>)}<option value="mine">{t('Meus itens')}</option></select></div>
      <WindowedLibrary items={items} sel={sel} choose={choose} insert={insert}/>
      <div style={{ borderTop: '1px solid var(--line)', padding: 6, display: 'grid', gap: 5 }}>
        {sel ? <div className="row"><div style={{ flex: 1, minWidth: 0 }}><b>{sel.name}</b><div className="lbl">{sel.license?.includes('CC0')?'CC0':sel.license}</div></div>
          <Btn sm onClick={()=>setSel(null)}>{t('Fechar')}</Btn>
          <Btn pri sm onClick={() => insert(sel)} disabled={!has}>{['pose', 'expression', 'motion', 'effect-preset'].includes(sel.kind) ? t('Aplicar') : t('Inserir')}</Btn>
          {user.includes(sel) && <Btn sm onClick={async()=>{const name=await askName(t('Nome do item'),sel.name);if(!name)return;try{const item={...sel,name};await putLib(item);setUser(items=>items.map(i=>i.id===item.id?item:i));setSel(item);setQ('')}catch{useApp.getState().toast(t('Não foi possível guardar o item.'),'err')}}}>{t('Renomear')}</Btn>}
          {user.includes(sel) && <Btn sm dan onClick={async () => { await delLib(sel.id); setSel(null); reload(); }}>{t('Apagar')}</Btn>}</div> : !has && <small>{t('Toque para ver detalhes.')}</small>}
        {has && <div className="row libActions"><Btn sm icon="import" title={t('Importar SVG/imagem…')} onClick={importFile}>{t('Importar')}</Btn><Btn sm icon="save" onClick={saveSel}>{t('Guardar seleção')}</Btn></div>}
      </div>
    </div>
  );
});
