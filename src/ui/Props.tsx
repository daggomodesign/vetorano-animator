import { useEffect, useRef, useState } from 'react';
import { outline } from '../core/outline';
import type { Evald, Obj } from '../core/types';
import { canAutoKey, isDrawSafe, useApp, useUI } from '../core/store';
import { Btn, Field, Hint, Num, Section, Seg, IBtn } from './widgets';
import { ColorField, ColorFields } from './ColorDock';
import { t } from '../i18n';
import { booleanObjs, flipObjs, groupAny, mirrorCopy, objOf, pathOf, setPath, setProp, shotOf, toggleKey, toPath, ungroup, type Box } from '../core/ops';
import { previewShot } from '../engine/scene';
import { worldAABB } from '../engine/bounds';
import { BLENDS } from '../engine/render';
import { joinPaths, reversePath, setNodeType, simplifyPath, splitPathAt, splitSeg, removeNode, transformPath, inv, mul } from '../engine/geom';
import { clone } from '../core/util';
import { bendProblem, isPin, partOf, pinned } from '../core/joints';
import { canJoin, JointProps, makeBend, openBend, spotOn, startJoin, unjoin } from './RigBar';
import { centerPivot, scaleCentered } from '../core/scale';
import { styleMenu } from './styleMenu';
import { fontAvailable } from '../io/fonts';
import { customFont } from '../engine/fonts';
import { fileToDataURL, addAssetFromDataURL } from '../io/assets';
import { PresentProps } from '../present/PresentUI';
import { FontPicker } from './FontPicker';
import { CinePanel } from './CinePanel';
import { SceneFxPanel } from './SceneFxPanel';
import { TransformAlignPanel } from './TransformAlign';
import { DurationFields } from './DurationField';
import { TextAnimator } from './TextAnim';
import { LabProps } from '../lab/ui/LabBar';

/** Edição com agrupamento de gestos (um único passo de histórico por arrasto/digitação). */
function useEdit() {
  const S = useUI(); const g = useRef(false), was = useRef<Evald | null>(null);
  const apply = (fn: (sh: any, from: Evald) => void) => { if (!g.current) { S.begin(); g.current = true; const a = useApp.getState(); was.current = previewShot(a.shot(), a.frame, a.project!.fps); } S.live((p) => fn(shotOf(p, S.shotId), was.current!)); };
  const commit = (label = 'Propriedade') => { if (g.current) { g.current = false; S.end(label); } };
  return { apply, commit };
}

/** Campo de texto direto no painel: escreve e vê no canvas na hora, 1 desfazer por sessão, sem janelas a meio. */
function LiveText({ label, value, onLive, multi, placeholder }: { label: string; value: string; onLive: (v: string) => void; multi?: boolean; placeholder?: string }) {
  const [txt, setTxt] = useState<string | null>(null), startRef = useRef<string>('');
  const st = () => useApp.getState();
  const Tag = multi ? 'textarea' : 'input';
  return <div className={'liveTextWrap' + (multi ? ' multi' : '')} onBlur={(e) => { if (e.currentTarget.contains(e.relatedTarget as Node)) return; st().end('Texto'); setTxt(null); }}>
    <label className={multi ? 'liveLblCol' : 'liveLblRow'}><span className="lbl">{label}</span><Tag rows={multi ? 2 : undefined} className="inp" aria-label={label} placeholder={placeholder} value={txt ?? value}
      onFocus={(e) => { startRef.current = value; st().begin(); setTxt(e.currentTarget.value); }}
      onChange={(e) => { setTxt(e.target.value); onLive(e.target.value); }}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); st().cancel(); setTxt(null); (e.currentTarget as HTMLInputElement).blur(); }
        if (e.key === 'Enter' && !multi) { e.preventDefault(); (e.currentTarget as HTMLInputElement).blur(); }
        if (e.key === 'Enter' && multi && (e.ctrlKey || e.metaKey)) { e.preventDefault(); (e.currentTarget as HTMLTextAreaElement).blur(); }
      }} />
    </label>
    {multi && <small className="lbl">{t('Atualização imediata no palco · Esc cancela')}</small>}
  </div>;
}

export function ContextBar() {
  const S = useUI(); const shot = shotOf(S.project!, S.shotId); const ev = previewShot(shot, S.frame, S.project!.fps); const E = useEdit();
  const r = S.sel.length ? ev.byId.get(S.sel[0]) : null; const key = (p: string) => !!shot.tracks[S.sel[0]]?.[p]?.k.some((k) => k.f === S.frame);
  const drawTool = ['rect', 'ellipse', 'polygon', 'star', 'line', 'pen', 'brush', 'ink', 'text'].includes(S.tool);
  const to = S.toolOpts;
  const drawSafe = isDrawSafe(S), auto = canAutoKey(S);
  const [adv, setAdv] = useState(false);
  useEffect(() => { setAdv(false); }, [S.tool]);
  const setAll = (prop: string, v: any) => E.apply((sh) => { for (const id of S.sel) setProp(sh, id, prop, v, S.frame, auto, 'easeInOut', drawSafe); });
  const pickTarget = <button type="button" className={'btn sm ' + (S.tool === 'eyedrop' ? 'pri' : '')} onClick={() => S.set({ tool: 'eyedrop' })} title={t('Conta-gotas: toque para tirar cor')}>{t('Conta-gotas')}</button>;

  if (S.tool === 'eyedrop') {
    return <div className="bar ctxCompact" role="toolbar" aria-label={t('Opções da ferramenta')}><button type="button" className="btn sm" onClick={() => S.set({ colorTarget: S.colorTarget === 'stroke' ? 'fill' : 'stroke' })}>{t('Conta-gotas')}: {S.colorTarget === 'stroke' ? t('Contorno') : t('Preench.')}</button><span className="lbl">{t('Toque numa cor do palco')}</span></div>;
  }
  if (!r && !drawTool && S.tool !== 'node') return <div className="bar ctxCompact ctxMiniInfo" style={{ minHeight: 'calc(var(--ctl) * .7)' }}><span className="lbl">{t('Toque num objeto para o selecionar')}</span></div>;
  if (r?.o.d.joint?.mode === 'skin' && S.tool !== 'node') {
    const host = r.o.parent ? objOf(shot, r.o.parent) : null;
    return <div className="bar ctxCompact" style={{ flexWrap: 'wrap', overflowX: 'visible' }}><span className="lbl">{t('Parte da dobra')} {host ? `(${host.name})` : ''}</span><div className="ctxNum"><Num compact label={t('Giro')} value={r.p.rotation} dec={1} unit="°" keyed={key('rotation')} anim={S.mode !== 'draw'} onKey={() => S.mutate('Keyframe', (p) => toggleKey(shotOf(p, S.shotId), r.o.id, 'rotation', S.frame, r.p.rotation))} onChange={(v) => setAll('rotation', v)} onCommit={() => E.commit('Dobrar')} /></div>{host && <button type="button" className="btn sm" onClick={() => S.select([host.id])}>{t('Forma')}</button>}</div>;
  }

  const colored = r && typeof r.p.fill === 'string';
  function color(prop: 'stroke' | 'fill', c: string) {
    E.apply(sh => {
      for (const id of S.sel) {
        const o = objOf(sh, id); if (!o || o.locked) continue;
        if (prop === 'stroke' && (c === 'none' || !ev.byId.get(id)?.p.strokeWidth)) setProp(sh, id, 'strokeWidth', c === 'none' ? 0 : Math.max(1, to.strokeWidth), S.frame, auto, 'easeInOut', drawSafe);
        if (prop === 'fill' && (c === 'none' || o.d.paint?.k === 'none')) o.d.paint = { k: c === 'none' ? 'none' : 'solid' };
        if (c !== 'none') setProp(sh, id, prop, c, S.frame, auto, 'easeInOut', drawSafe);
      }
    });
  }
  const presets = drawTool && !(S.tool === 'pen' && !S.penActive && colored);
  const optsColor = (target: 'fill' | 'stroke', c: string) => {
    const a = useApp.getState(), opts = a.toolOpts;
    a.set({ toolOpts: target === 'fill' ? { ...opts, fill: c === 'none' ? opts.fill : c, fillOn: c !== 'none' } : { ...opts, stroke: c === 'none' ? opts.stroke : c, strokeWidth: c === 'none' ? 0 : opts.strokeWidth || 2 } });
  };
  const colors = (presets || colored) && (
    <div className="ctxSwatches" data-ctx-colors="">
      <ColorFields compact entries={(['fill', 'stroke'] as const).map(target => ({
        target, label: t(target === 'fill' ? 'Preenchimento' : 'Contorno'), allowNone: true,
        base: presets ? to[target] : r!.p[target],
        value: presets ? (target === 'fill' ? to.fillOn : to.strokeWidth) ? to[target] : 'none' : (target === 'fill' ? r!.o.d.paint?.k !== 'none' : r!.p.strokeWidth) ? r!.p[target] : 'none',
        onChange: c => presets ? optsColor(target, c) : color(target, c), onCommit: () => E.commit('Cor'),
      }))} />
    </div>
  );

  return (
    <div className="bar toolContext ctxCompact" data-context-bar="" role="toolbar" aria-label={t('Propriedades rápidas da ferramenta')}>
      <div className="ctxMain">
        {colors}
        {S.tool === 'node' ? <div className="ctxNodeWrap"><NodeBar inline /></div> : presets ? <>
          <div className="ctxNum"><Num compact label={t(S.tool === 'brush' || S.tool === 'ink' ? 'Traço' : 'Esp.')} value={S.tool === 'brush' || S.tool === 'ink' ? to.brush : to.strokeWidth} step={0.5} min={0} max={80} anim={false} onChange={(v) => S.set({ toolOpts: S.tool === 'brush' || S.tool === 'ink' ? { ...to, brush: v } : { ...to, strokeWidth: v } })} /></div>
          {S.tool === 'polygon' && <div className="ctxNum"><Num compact label={t('Lados')} value={to.sides} dec={0} min={3} max={20} anim={false} onChange={(v) => S.set({ toolOpts: { ...to, sides: Math.round(v) } })} /></div>}
          {S.tool === 'star' && <div className="ctxNum"><Num compact label={t('Pontas')} value={to.points} dec={0} min={3} max={20} anim={false} onChange={(v) => S.set({ toolOpts: { ...to, points: Math.round(v) } })} /></div>}
        </> : r && <>
          {colored && <div className="ctxNum"><Num compact label={t('Esp.')} value={r.p.strokeWidth ?? 0} step={0.5} min={0} max={80} anim={false} onChange={(v) => setAll('strokeWidth', v)} onCommit={() => E.commit()} /></div>}
          <div className="ctxNum"><Num compact label={t('Opac.')} value={r.p.opacity} step={0.02} min={0} max={1} dec={2} anim={S.mode !== 'draw'} keyed={key('opacity')} onKey={() => S.mutate('Keyframe', (p) => { for (const id of S.sel) toggleKey(shotOf(p, S.shotId), id, 'opacity', S.frame, ev.byId.get(id)!.p.opacity); })} onChange={(v) => setAll('opacity', v)} onCommit={() => E.commit()} /></div>
        </>}
        <button type="button" className={'btn sm ctxAdvBtn' + (adv ? ' pri' : '')} aria-expanded={adv} aria-label={t('Mais opções da ferramenta')} onClick={() => setAdv(!adv)}><span>{adv ? t('Menos') : t('Mais')}</span><span className="chevMini">{adv ? '▴' : '▾'}</span></button>
      </div>

      {adv && <div className="ctxAdvRow">
        {presets && <>
          {S.tool === 'pen' && <span className="lbl ctxTip">{t('Toque: nó · arraste: posicionar · premido: curva')}</span>}
          {S.tool === 'brush' && <label className="lbl ctxSmooth">{t('Estabil.')}<input type="range" aria-label={t('Estabilização')} min={0} max={100} value={to.smoothing} onChange={(e) => S.set({ toolOpts: { ...to, smoothing: +e.target.value } })} /><output>{to.smoothing}%</output></label>}
          <button type="button" className={'btn sm' + (to.fillOn ? ' pri' : '')} onClick={() => S.set({ toolOpts: { ...to, fillOn: !to.fillOn } })}>{t('Preenchimento')}</button>
          <button type="button" className={'btn sm' + (S.snap.grid ? ' pri' : '')} onClick={() => S.set({ snap: { ...S.snap, grid: !S.snap.grid, show: !S.snap.grid } })}>{t('Grelha')}</button>
        </>}
        {r && !presets && <>
          {S.mode === 'draw' && !S.penActive && !['node', 'joint', 'join'].includes(S.tool) && (isPin(shot, r.o) && S.sel.length === 1 ? <button type="button" className="btn sm" onClick={() => unjoin(r.o.id)}><IcInline n="apart" />{t('Separar')}</button> : canJoin() ? <button type="button" className="btn sm" onClick={() => startJoin(S.sel.length > 1 ? undefined : r.o.id)}><IcInline n="unite" />{t('Unir')}</button> : null)}
          {S.mode === 'draw' && !S.penActive && !['node', 'joint', 'join'].includes(S.tool) && S.sel.length === 1 && (partOf(shot, r.o.id) || !bendProblem(shot, r.o)) && <button type="button" className="btn sm" onClick={() => openBend(r.o.id)}>{t('Dobra')}</button>}
          {S.tool === 'pen' && !S.penActive && <span className="lbl ctxTip">{t(r.o.type === 'path' && !r.o.d.path.closed ? 'Cantos: estender · ponta: continuar linha' : 'Cantos estendem as linhas')}</span>}
          {r.o.type === 'text' && <button type="button" className="btn sm pri" onClick={() => { S.set({ textFx: !S.textFx, ...(S.textFx ? {} : {}) }); if (!S.panelOpen || S.panel !== 'props') S.set({ textFx: true }); }}>{t('Animar texto')}</button>}
          {pickTarget}
          <button type="button" className="btn sm" onClick={() => S.set({ panel: 'props', panelOpen: true })}>{t('Aparência')}</button>
          <button type="button" className="btn sm" disabled={S.sel.length !== 1 || !r.p.strokeWidth} onClick={() => { let id: string | undefined; S.mutate('Converter contorno', p => { id = outline(shotOf(p, S.shotId), r.o.id); }); if (id) { S.select([id]); S.set({ tool: 'node' }); } else S.toast('Use um contorno sólido simples, sem animação de forma ou traço.'); }}>{t('Contorno em caminho')}</button>
          <button type="button" className="btn sm" onClick={() => S.mutate('Espelhar', (p) => flipObjs(shotOf(p, S.shotId), S.sel, 'h', S.frame, auto, drawSafe))}>{t('Espelhar')}</button>
          <IBtn icon="dup" label={t('Duplicar')} sm onClick={() => dispatchEvent(new CustomEvent('va-cmd', { detail: 'dup' }))} />
          <IBtn icon="trash" label={t('Apagar')} sm onClick={() => dispatchEvent(new CustomEvent('va-cmd', { detail: 'del' }))} />
        </>}
      </div>}
    </div>
  );
}

import { Ic } from './Icons';
const IcInline = ({ n }: { n: string }) => <Ic n={n} s={15} />;

export function NodeBar({ inline = false }: { inline?: boolean } = {}) {
  const S = useUI(); const shot = shotOf(S.project!, S.shotId); const ev = previewShot(shot, S.frame, S.project!.fps);
  const id = S.sel[0], o = id ? objOf(shot, id) : null, pd = id ? pathOf(ev, id) : null;
  const act = (label: string, fn: (pd: any) => { pd: any; sel?: number[] } | null) => {
    if (!o || o.locked) return;
    let src = pd;
    if (!src) { if (!['rect', 'ellipse', 'polygon', 'star'].includes(o.type)) return; S.mutate('Converter em caminho', (p) => toPath(shotOf(p, S.shotId), id)); return; }
    const res = fn(src); if (!res) return; let blocked = false; S.mutate(label, (p) => { blocked = !setPath(shotOf(p, S.shotId), id, res.pd, S.frame, isDrawSafe(S)); }); if (blocked) return S.toast(t('Esta forma já tem chaves de morph. Edite no modo Animação para preservar a animação.')); S.set({ nodeSegment: null, ...(res.sel ? { nodeSel: res.sel } : {}) });
  };
  const ns = S.nodeSel, target = S.nodeSegment?.id === id ? S.nodeSegment : null;
  const needNode = () => { if (!ns.length) { S.toast(t('Toque num nó para o selecionar.')); return false; } return true; };
  if (!o) return <div className="ctxNodeMsg lbl">{t('Nós: selecione um caminho para editar os seus nós.')}</div>;
  if (!pd) return <div className="ctxNodeMsg">{['rect', 'ellipse', 'polygon', 'star'].includes(o.type) ? <Btn sm pri icon="curve" onClick={() => act('Converter', () => null)}>{t('Converter em caminho para editar nós')}</Btn> : <span className="lbl">{t('Esta camada não tem nós para editar.')}</span>}</div>;
  return (
    <div className={inline ? 'row nodeActions' : 'bar'} style={{ flexWrap: 'wrap', minHeight: 'calc(var(--ctl) * .8)', overflowX: 'visible' }}>
      {target && <Btn sm pri icon="add_node" onClick={() => act('Adicionar nó', p => ({ pd: splitSeg(p, target.seg, target.t), sel: [target.seg + 1] }))}>Inserir nó</Btn>}
      {target && S.mode === 'rig' && <Btn sm icon="joint" onClick={() => makeBend(spotOn(id!, target.seg, target.t))}>{t('Criar dobra')}</Btn>}
      {([['c', 'Canto', 'select'], ['s', 'Suave', 'curve'], ['y', 'Simétrico', 'mirror']] as const).map(([ty, l, ic]) => <IBtn key={ty} icon={ic} label={t('Tipo de nó: ') + t(l)} sm on={ns.length > 0 && ns.every((i) => pd.n[i]?.t === ty)} onClick={() => needNode() && act('Tipo de nó', (p) => { let q = p; for (const i of ns) q = setNodeType(q, i, ty); return { pd: q }; })} />)}
      <IBtn icon="add_node" label={t('Adicionar nó após o selecionado')} sm onClick={() => needNode() && act('Adicionar nó', (p) => { const i = ns[0], seg = p.closed || i < p.n.length - 1 ? i : i - 1; return { pd: splitSeg(p, seg, 0.5), sel: [seg + 1] }; })} />
      <IBtn icon="del_node" label={t('Remover nós selecionados')} sm onClick={() => needNode() && act('Remover nó', (p) => { let q = p; [...ns].sort((a, b) => b - a).forEach((i) => (q = removeNode(q, i))); return { pd: q, sel: [] }; })} />
      <IBtn icon="close_path" label={pd.closed ? t('Abrir caminho') : t('Fechar caminho')} sm on={pd.closed} onClick={() => act('Abrir/fechar', (p) => ({ pd: { ...p, closed: !p.closed } }))} />
      <IBtn icon="split" label={t('Dividir caminho no nó')} sm onClick={() => needNode() && act('Dividir caminho', (p) => { const parts = splitPathAt(p, ns[0]); if (parts.length === 1) return { pd: parts[0], sel: [] }; S.mutate('Dividir caminho', (pr) => { const sh = shotOf(pr, S.shotId); const o2 = objOf(sh, id)!; const copy: Obj = { ...clone(o2), id: 'sp' + Date.now().toString(36), name: o2.name + ' (parte 2)' }; o2.d.path = parts[0]; copy.d.path = parts[1]; delete sh.tracks[id]?.shape; sh.objects.splice(sh.objects.indexOf(o2) + 1, 0, copy); }); return null; })} />
      <IBtn icon="join" label={t('Unir dois caminhos abertos (selecione 2)')} sm onClick={() => { const [a, b] = S.sel; if (S.sel.length !== 2) return S.toast(t('Selecione exatamente 2 caminhos abertos (use Seleção).')); const ra = ev.byId.get(a), rb = ev.byId.get(b), pa = pathOf(ev, a), pb = pathOf(ev, b); if (!ra || !rb || !pa || !pb || pa.closed || pb.closed) return S.toast(t('Ambos têm de ser caminhos abertos.'), 'err'); const pbA = transformPath(pb, mul(inv(ra.m), rb.m)); S.mutate('Unir caminhos', (p) => { const sh = shotOf(p, S.shotId); setPath(sh, a, joinPaths(pa, pbA), S.frame); sh.objects = sh.objects.filter((x) => x.id !== b); delete sh.tracks[b]; }); S.set({ sel: [a] }); }} />
      <IBtn icon="simplify" label={t('Simplificar caminho')} sm onClick={() => act('Simplificar', (p) => { const q = simplifyPath(p, 2); S.toast(t('Nós: {a} → {b}', { a: p.n.length, b: q.n.length })); return { pd: q, sel: [] }; })} />
      <IBtn icon="up" label={t('Inverter direção')} sm onClick={() => act('Inverter', (p) => ({ pd: reversePath(p), sel: [] }))} />
      <span className="lbl">{pd.n.length} {t('nós')}</span>
    </div>
  );
}

export default function PropsPanel() {
  const S = useUI(); const E = useEdit(); const project = S.project!; const shot = shotOf(project, S.shotId); const ev = previewShot(shot, S.frame, project.fps);
  const ids = S.sel.filter((i) => ev.byId.has(i)); const r = ids.length ? ev.byId.get(ids[0])! : null;
  const drawSafe = isDrawSafe(S), auto = canAutoKey(S);
  const keyed = (p: string, id = ids[0]) => !!shot.tracks[id]?.[p]?.k.some((k) => k.f === S.frame);
  const setAll = (prop: string, v: any) => E.apply((sh, from) => {
    for (const id of ids) {
      const r0 = from.byId.get(id);
      if ((prop === 'scaleX' || prop === 'scaleY') && r0 && r0.o.type !== 'bone') {
        if (prop === 'scaleX') scaleCentered(sh, r0, v, r0.p.scaleY, S.frame, auto, drawSafe); else scaleCentered(sh, r0, r0.p.scaleX, v, S.frame, auto, drawSafe);
      } else setProp(sh, id, prop, v, S.frame, auto, 'easeInOut', drawSafe);
    }
  });
  const setBase = (fn: (o: Obj) => void) => E.apply((sh) => { for (const id of ids) { const o = objOf(sh, id); if (o) fn(o); } });
  const N = (prop: string, label: string, o: { step?: number; min?: number; max?: number; dec?: number; unit?: string } = {}) => r && typeof r.p[prop] === 'number' ? (
    <Num compact key={prop} label={label} value={r.p[prop]} step={o.step ?? 1} min={o.min} max={o.max} dec={o.dec} unit={o.unit} anim={!drawSafe} keyed={keyed(prop)} onKey={() => S.mutate('Keyframe', (p) => { for (const id of ids) toggleKey(shotOf(p, S.shotId), id, prop, S.frame, ev.byId.get(id)!.p[prop]); })} onChange={(v) => setAll(prop, v)} onCommit={() => E.commit()} />
  ) : null;
  const C = (prop: string, label: string, allowNone = false) => r && typeof r.p[prop] === 'string' ? (
    <div className="row" key={prop} style={{ gap: 4 }}><span className="lbl" style={{ width: 74, flex: 'none' }}>{label}</span><div style={{ flex: 1, minWidth: 0 }}><ColorField label={label} value={r.p[prop]} allowNone={allowNone} onChange={(c) => setAll(prop, c)} onCommit={() => E.commit('Cor')} /></div>
      {!drawSafe && <button type="button" className="ib sm" style={{ width: 28, height: 28, flex: 'none' }} aria-label={t('Alternar keyframe')} onClick={() => S.mutate('Keyframe', (p) => { for (const id of ids) toggleKey(shotOf(p, S.shotId), id, prop, S.frame, ev.byId.get(id)!.p[prop]); })}><span style={{ width: 10, height: 10, background: keyed(prop) ? 'var(--c-cam)' : 'var(--mute)', transform: 'rotate(45deg)', display: 'block' }} /></button>}</div>
  ) : null;

  const o = r?.o; const d = o?.d ?? {};
  const activeFxCount = (o ? (['blur', 'shadow', 'glow', 'distort'] as const).filter((k) => (r!.p[k] ?? 0) > 0).length : 0) + (o?.blend && o.blend !== 'normal' ? 1 : 0);

  return (
    <div className="propsV2" data-props-v2="" style={{ overflowY: 'auto', flex: 1, minHeight: 0 }}>
      {drawSafe && <div className="drawSafeBanner slim" role="status"><span>{t('Modo Desenho: ajusta a arte sem criar keyframes.')}</span></div>}
      {r && o ? <>
        {ids.length === 1 && <LabProps />}
        {ids.length === 1 && <PresentProps />}
        <Section title={t('Objeto')} open icon="props">
          <LiveText label={t('Nome')} value={o.name} onLive={(v) => E.apply((sh) => { for (const id of ids) { const x = objOf(sh, id); if (x) x.name = v; } })} />
          <div className="row" style={{ flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
            <span className="chip">{o.type}</span>{o.role && <span className="chip">{t('papel')}: {o.role}</span>}
            <IBtn icon={o.visible ? 'eye' : 'eyeoff'} label={t('Visível')} sm on={o.visible} onClick={() => S.mutate('Visibilidade', (p) => { for (const id of ids) { const x = objOf(shotOf(p, S.shotId), id)!; x.visible = !x.visible; } })} />
            <IBtn icon={o.locked ? 'lock' : 'unlock'} label={t('Bloqueado')} sm on={o.locked} onClick={() => S.mutate('Bloquear', (p) => { for (const id of ids) { const x = objOf(shotOf(p, S.shotId), id)!; x.locked = !x.locked; } })} />
            <IBtn icon="solo" label={t('Isolar')} sm on={!!o.solo} onClick={() => S.mutate('Isolar', (p) => { for (const id of ids) { const x = objOf(shotOf(p, S.shotId), id)!; x.solo = !x.solo; } })} />
          </div>
          {!o.visible && <p className="lbl" style={{ marginTop: 4 }}>{t('Camada oculta à mão (olho desligado em Camadas).')}</p>}
        </Section>

        {ids.length === 1 && <JointProps o={o} />}

        <Section title={t('Transformação')} open icon="select">
          {!pinned(shot, o) && <div className="pGrid">{N('x', 'X', { step: 1, dec: 1 })}{N('y', 'Y', { step: 1, dec: 1 })}</div>}
          <div className="pGrid">
            {N('rotation', t('Rotação'), { step: 1, unit: '°', dec: 1 })}{N('scaleX', t('Escala X'), { step: 0.05 })}{N('scaleY', t('Escala Y'), { step: 0.05 })}{N('skewX', t('Inclinação'), { step: 0.5, unit: '°', dec: 1 })}{N('opacity', t('Opacidade'), { step: 0.05, min: 0, max: 1 })}
          </div>
          <div className="row" style={{ flexWrap: 'wrap', gap: 3, marginTop: 4 }}>
            <IBtn icon="flipH" label={t('Espelhar H')} sm onClick={() => S.mutate('Espelhar', (p) => flipObjs(shotOf(p, S.shotId), ids, 'h', S.frame, auto, drawSafe))} />
            <IBtn icon="flipV" label={t('Espelhar V')} sm onClick={() => S.mutate('Espelhar', (p) => flipObjs(shotOf(p, S.shotId), ids, 'v', S.frame, auto, drawSafe))} />
            <IBtn icon="mirror" label={t('Simetria: duplicar espelhado')} sm onClick={() => { const b = ids.map((id) => ev.byId.get(id)).map((x) => x && worldAABB(x)).filter(Boolean) as Box[]; if (!b.length) return; const cx = (Math.min(...b.map((x) => x.x0)) + Math.max(...b.map((x) => x.x1))) / 2; let n: string[] = []; S.mutate('Simetria', (p) => { n = mirrorCopy(shotOf(p, S.shotId), ids, cx); }); S.set({ sel: n }); }} />
            <Btn sm icon="pivot" pri={S.pivotEdit} onClick={() => S.set({ pivotEdit: !S.pivotEdit, tool: 'select' })}>{t(S.pivotEdit ? 'Concluir pivô' : 'Pivô no palco')}</Btn>
            <Btn sm onClick={() => S.mutate('Centrar pivô', (p) => { for (const id of ids) centerPivot(shotOf(p, S.shotId), ev, id); })}>{t('Centrar pivô')}</Btn>
          </div>
        </Section>

        {['rect', 'ellipse', 'polygon', 'star', 'path', 'image', 'face', 'bone'].includes(o.type) && <Section title={t('Forma')} open icon="rect">
          <div className="pGrid">
            {o.type === 'rect' && <>{N('w', t('Largura'), { min: 1 })}{N('h', t('Altura'), { min: 1 })}{N('r', t('Cantos'), { min: 0 })}</>}
            {o.type === 'ellipse' && <>{N('rx', t('Raio X'), { min: 1 })}{N('ry', t('Raio Y'), { min: 1 })}</>}
            {(o.type === 'polygon' || o.type === 'star') && <>{N('radius', t('Raio'), { min: 1 })}{o.type === 'polygon' ? N('sides', t('Lados'), { min: 3, max: 24, dec: 0 }) : <>{N('points', t('Pontas'), { min: 3, max: 24, dec: 0 })}{N('inner', t('Interior'), { step: 0.02, min: 0.1, max: 0.95 })}</>}</>}
            {o.type === 'image' && <>{N('w', t('Largura'), { min: 1 })}{N('h', t('Altura'), { min: 1 })}</>}
          </div>
          {o.type === 'image' && <label className="row lbl"><input type="checkbox" checked={!!d.reference} onChange={(e) => { const en = e.target.checked; setBase((x) => { x.d.reference = en; }); E.commit('Referência'); }} />{t('Referência (não exportar)')}</label>}
          <div className="row" style={{ flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
            {['rect', 'ellipse', 'polygon', 'star'].includes(o.type) && <Btn sm icon="curve" onClick={() => S.mutate('Converter em caminho', (p) => { for (const id of ids) toPath(shotOf(p, S.shotId), id); })}>{t('Converter em caminho editável')}</Btn>}
            {o.type === 'path' && !drawSafe && <Btn sm icon="morph" onClick={() => S.mutate('Keyframe de forma', (p) => toggleKey(shotOf(p, S.shotId), o.id, 'shape', S.frame, clone(r.p.shape ?? o.d.path), 'linear'))}>{keyed('shape') ? t('Remover chave de forma') : t('Chave de forma (morph)')}</Btn>}
            {o.type === 'image' && <Btn sm icon="import" onClick={() => { const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*'; inp.onchange = async () => { const f = inp.files?.[0]; if (!f) return; const a = addAssetFromDataURL(f.name, 'image', f.type, await fileToDataURL(f)); S.mutate('Trocar imagem', (p) => { p.assets[a.meta.id] = a.meta; for (const id of ids) { const x = objOf(shotOf(p, S.shotId), id); if (x) x.d.asset = a.meta.id; } }); }; inp.click(); }}>{t('Trocar imagem…')}</Btn>}
          </div>
          {o.type === 'bone' && !d.joint && <Num compact label={t('Comprimento')} anim={false} value={d.len ?? 50} onChange={(v) => setBase((x) => { x.d.len = Math.max(2, v); })} onCommit={() => E.commit()} />}
        </Section>}

        {o.type === 'text' && <Section title={t('Texto')} open icon="text">
          <LiveText label={t('Escrever no texto')} value={d.text?.text ?? ''} multi placeholder={t('Escreva aqui o texto do título…')} onLive={(v) => { setBase((x) => { if (x.d.text) x.d.text.text = v; }); }} />
          <FontPicker fontId={d.text?.font ?? 'sans'} sample={d.text?.text ?? ''} bold={!!d.text?.bold} onPick={(fid) => { S.mutate('Fonte do texto', (p) => { const s = shotOf(p, S.shotId); for (const id of ids) { const tx = objOf(s, id)?.d.text; if (tx) tx.font = fid; } }); }} />
          {customFont(d.text?.font) && !fontAvailable(d.text.font) && <div role="alert" className="lbl">{t('Fonte indisponível: {name}. Usando a fonte do sistema.', { name: project.assets[d.text.font]?.name || d.text.font })}</div>}
          <div className="pGrid" style={{ marginTop: 4 }}>{N('fontSize', t('Tamanho'), { min: 4 })}{N('tracking', t('Espaçam.'), { step: 0.5 })}{N('reveal', t('Revelar'), { step: 0.02, min: 0, max: 1 })}</div>
          <div className="row" style={{ flexWrap: 'wrap', gap: 6, alignItems: 'center', marginTop: 4 }}>
            <Seg value={d.text?.anchor ?? 'middle'} opts={[['start', t('Esq.')], ['middle', t('Centro')], ['end', t('Dir.')]]} onChange={(v) => { setBase((x) => { if (x.d.text) x.d.text.anchor = v; }); E.commit('Alinhamento'); }} />
            <label className="lbl" style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}><input type="checkbox" checked={!!d.text?.bold} onChange={(e) => { const v = e.target.checked; setBase((x) => { if (x.d.text) x.d.text.bold = v; }); E.commit('Negrito'); }} />{t('Negrito')}</label>
          </div>
          <details className="advDetails"><summary><b>{t('Texto sobre caminho')}</b></summary><Field label={t('Em caminho')}><select className="inp" value={d.text?.onPath ?? ''} onChange={(e) => { const v = e.target.value; setBase((x) => { if (x.d.text) x.d.text.onPath = v; }); E.commit('Texto em caminho'); }}><option value="">{t('— nenhum —')}</option>{shot.objects.filter((x) => x.type === 'path').map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field></details>
          <div className="txAnimInline"><div className="txAnimInlineHead"><b>{t('Animar texto')}</b>{S.mode === 'draw' && <small className="lbl">{t('efeitos criam as suas chaves ao aplicar')}</small>}</div><TextAnimator ids={ids} /></div>
        </Section>}

        {o.type === 'face' && <Section title={t('Rosto (controladores faciais)')} open icon="face">
          <div className="pGrid">{N('eyeOpen', t('Olhos'), { step: 0.05, min: 0, max: 1.2 })}{N('lookX', t('Olhar X'), { step: 0.1, min: -1, max: 1 })}{N('lookY', t('Olhar Y'), { step: 0.1, min: -1, max: 1 })}{N('brow', t('Sobranc.'), { step: 0.1, min: -1, max: 1 })}{N('smile', t('Sorriso'), { step: 0.1, min: -1, max: 1 })}{N('viseme', t('Boca 0–6'), { step: 1, min: 0, max: 6, dec: 0 })}{N('fs', t('Tamanho'), { step: 0.05, min: 0.3 })}</div>
          <Field label={t('Cor do traço')}><ColorField value={d.ink ?? '#2b1b17'} onChange={(c) => setBase((x) => { x.d.ink = c; })} onCommit={() => E.commit('Cor')} /></Field>
        </Section>}

        {['rect', 'ellipse', 'polygon', 'star', 'path', 'text'].includes(o.type) && <Section title={t('Preenchimento e contorno')} open icon="props">
          <Seg value={d.paint?.k ?? 'solid'} opts={[['none', t('Nenhum')], ['solid', t('Cor')], ['linear', t('Linear')], ['radial', t('Radial')], ['pattern', t('Padrão')], ['image', t('Textura')]]} onChange={(k) => { setBase((x) => { x.d.paint = { ...(x.d.paint || {}), k }; if (k === 'pattern' && !x.d.paint.pat) { x.d.paint.pat = 'dots'; x.d.paint.scale ||= 20; } }); E.commit('Preenchimento'); }} />
          {d.paint?.k !== 'none' && C('fill', t('Cor 1'))}
          {['linear', 'radial', 'pattern'].includes(d.paint?.k) && C('fill2', t('Cor 2'))}
          {C('stroke', t('Contorno'))}
          <div className="pGrid">{N('strokeWidth', t('Espessura'), { step: 0.5, min: 0 })}</div>
          <details className="advDetails" open={S.tool === 'eyedrop'}><summary><b>{t('Opções avançadas de cor e traço')}</b></summary>
            {d.paint?.k === 'linear' && <Num compact label={t('Ângulo')} anim={false} value={d.paint.angle ?? 90} step={1} unit="°" onChange={(v) => setBase((x) => { x.d.paint.angle = v; })} onCommit={() => E.commit()} />}
            {['linear', 'radial'].includes(d.paint?.k) && <Field label={t('Cor central')}><ColorField value={d.paint.mid ?? 'none'} allowNone onChange={(c) => setBase((x) => { if (c === 'none') delete x.d.paint.mid; else x.d.paint.mid = c; })} onCommit={() => E.commit('Cor')} /></Field>}
            {d.paint?.k === 'pattern' && <><Num compact label={t('Escala padrão')} anim={false} value={d.paint.scale ?? 20} onChange={(v) => setBase((x) => { x.d.paint.scale = Math.max(4, v); })} onCommit={() => E.commit()} /><Seg value={d.paint.pat ?? 'dots'} opts={[['dots', '•••'], ['stripes', '|||'], ['grid', '▦'], ['checker', '▚']]} onChange={(v) => { setBase((x) => { x.d.paint.pat = v; }); E.commit('Padrão'); }} /></>}
            <button type="button" className="btn sm" onClick={() => { setAll('strokeWidth', 0); E.commit(); }}>{t('Remover contorno')}</button>
            <Num compact label="Opac. traço" anim={false} value={d.stroke?.o ?? 1} step={0.05} min={0} max={1} onChange={(v) => setBase((x) => { x.d.stroke = { ...x.d.stroke, o: v }; })} onCommit={() => E.commit('Opacidade do contorno')} />
            <Field label={t('Pontas')}><Seg value={d.stroke?.cap ?? 'round'} opts={[['butt', t('Reta')], ['round', t('Redonda')], ['square', t('Quadr.')]]} onChange={(v) => { setBase((x) => { x.d.stroke.cap = v; }); E.commit('Pontas'); }} /></Field>
            <Field label={t('Junções')}><Seg value={d.stroke?.join ?? 'round'} opts={[['miter', t('Bico')], ['round', t('Redonda')], ['bevel', t('Chanfro')]]} onChange={(v) => { setBase((x) => { x.d.stroke.join = v; }); E.commit('Junções'); }} /></Field>
            <Field label={t('Tracejado')}><Seg value={d.stroke?.dash ?? ''} opts={[['', t('Sólido')], ['dash', t('Traços')], ['dot', t('Pontos')]]} onChange={(v) => { setBase((x) => { x.d.stroke.dash = v; }); E.commit('Tracejado'); }} /></Field>
            <Num compact label={t('2.º contorno')} anim={false} value={d.stroke?.w2 ?? 0} step={0.5} min={0} onChange={(v) => setBase((x) => { x.d.stroke.w2 = v; })} onCommit={() => E.commit()} />
            {(d.stroke?.w2 ?? 0) > 0 && <Field label={t('Cor 2.º')}><ColorField value={d.stroke.c2} onChange={(c) => setBase((x) => { x.d.stroke.c2 = c; })} onCommit={() => E.commit('Cor')} /></Field>}
            {o.type === 'path' && <><Num compact label={t('Início (larg.)')} anim={false} value={d.stroke?.vs ?? 1} step={0.05} min={0.02} max={2} onChange={(v) => setBase((x) => { x.d.stroke.vs = v; })} onCommit={() => E.commit()} /><Num compact label={t('Fim (larg.)')} anim={false} value={d.stroke?.ve ?? 1} step={0.05} min={0.02} max={2} onChange={(v) => setBase((x) => { x.d.stroke.ve = v; })} onCommit={() => E.commit()} /></>}
          </details>
        </Section>}

        {!['bone', 'ctrl'].includes(o.type) && <Section title={t('Efeitos e mistura')} icon="onion" open={false} right={activeFxCount > 0 ? <small className="sectTag">{activeFxCount}</small> : undefined}>
          <Field label={t('Mistura')}><select className="inp" value={o.blend} onChange={(e) => { setBase((x) => { x.blend = e.target.value; }); E.commit('Modo de mistura'); }}>{BLENDS.map((b) => <option key={b} value={b}>{b}</option>)}</select></Field>
          <div className="pGrid">{N('blur', t('Desfoque'), { step: 0.5, min: 0, max: 60 })}{N('shadow', t('Sombra'), { step: 0.05, min: 0, max: 1 })}{N('glow', t('Brilho'), { step: 0.05, min: 0, max: 1 })}{N('distort', t('Distorção'), { step: 1, min: 0, max: 80 })}</div>
          {(r.p.shadow ?? 0) > 0 && <><div className="pGrid">{N('shadowX', 'X sombra')}{N('shadowY', 'Y sombra')}{N('shadowBlur', t('Sombra desf.'), { min: 0 })}</div><Field label={t('Cor sombra')}><ColorField value={d.fx?.shadowColor ?? '#000000'} onChange={(c) => setBase((x) => { (x.d.fx ??= {}).shadowColor = c; })} onCommit={() => E.commit('Cor')} /></Field></>}
          {(r.p.glow ?? 0) > 0 && <Field label={t('Cor brilho')}><ColorField value={d.fx?.glowColor ?? '#ffd24a'} onChange={(c) => setBase((x) => { (x.d.fx ??= {}).glowColor = c; })} onCommit={() => E.commit('Cor')} /></Field>}
          <Hint>{t('Efeitos pesados são omitidos no modo leve; a exportação usa qualidade total.')}</Hint>
        </Section>}

        {!['bone', 'ctrl'].includes(o.type) && <Section title={t('Movimento procedural')} icon="route" open={false} right={d.follow ? <small className="sectTag">ƒ</small> : undefined}>
          <Field label={t('Seguir caminho')}><select className="inp" value={d.follow ?? ''} onChange={(e) => { const v = e.target.value; setBase((x) => { if (v) { x.d.follow = v; x.p.pathPos ??= 0; } else delete x.d.follow; }); E.commit('Trajetória'); }}><option value="">{t('— nenhum —')}</option>{shot.objects.filter((x) => x.type === 'path' && x.id !== o.id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
          {d.follow && <div className="row" style={{ flexWrap: 'wrap', gap: 6, alignItems: 'center' }}><div className="ctxNum">{N('pathPos', t('Posição'), { step: 0.01, min: 0, max: 1 })}</div><label className="lbl"><input type="checkbox" checked={!!d.orient} onChange={(e) => { const v = e.target.checked; setBase((x) => { x.d.orient = v; }); E.commit('Orientação'); }} />{t('Orientar')}</label></div>}
          <Hint>{t('Ciclos e expressões: toque no nome de uma faixa na timeline detalhada.')}</Hint>
        </Section>}

        {o.type === 'group' && ids.length === 1 && <Section title={t('Máscara e recorte')} icon="layers" open={false} right={d.matte ? <small className="sectTag">●</small> : undefined}>
          <MaskGroupQuick o={o} />
        </Section>}

        {ids.length >= 1 && <Section title={ids.length > 1 ? t(`Alinhar, distribuir e precisão (${ids.length})`) : t('Alinhar e precisão')} open={ids.length >= 2} icon="alignC">
          <TransformAlignPanel />
          {ids.length >= 2 && <><div className="lbl" style={{ marginTop: 6 }}>{t('Operações booleanas (formas selecionadas)')}</div><div className="row" style={{ flexWrap: 'wrap', gap: 3 }}>{([['union', 'union', 'União'], ['difference', 'diff', 'Diferença'], ['intersection', 'inter', 'Interseção'], ['xor', 'xor', 'Exclusão']] as const).map(([op, ic, l]) => <IBtn key={op} icon={ic} label={t(l)} onClick={() => { let n: string | null = null; S.mutate(t(l), (p) => { n = booleanObjs(shotOf(p, S.shotId), project.fps, S.frame, ids, op); }); if (n) S.set({ sel: [n] }); else S.toast(t('Operação sem resultado (use formas que se sobreponham).'), 'err'); }} />)}</div></>}
          <div className="row" style={{ gap: 4, marginTop: 6, flexWrap: 'wrap' }}>
            <IBtn icon="group" label={t('Agrupar')} sm onClick={() => { let g: string | null = null; S.mutate('Agrupar', (p) => { g = groupAny(shotOf(p, S.shotId), project.fps, S.frame, ids); }); if (g) S.set({ sel: [g] }); }} />
            <IBtn icon="ungroup" label={t('Desagrupar')} sm onClick={() => { let k: string[] = []; S.mutate('Desagrupar', (p) => { k = ids.flatMap((i) => ungroup(shotOf(p, S.shotId), i)); }); S.set({ sel: k }); }} />
            <button type="button" className="btn sm" onClick={() => styleMenu(innerWidth - 280, innerHeight / 2)}>{t('Copiar/colar estilo')}</button>
          </div>
        </Section>}
      </> : null}

      <Section title={t('Estúdio de câmera')} open={!r || S.tool === 'camera'} icon="camera" dataSec="camera">
        <CinePanel />
      </Section>
      <Section title={t('Efeitos da cena e transições')} open={!r} icon="sparkle" dataSec="scenefx">
        <SceneFxPanel />
      </Section>
      <Section title={t('Plano e duração')} open={!r} icon="film" dataSec="shotdur">
        <LiveText label={t('Nome do plano')} value={shot.name} onLive={(v) => E.apply((sh) => { sh.name = v; })} />
        <div style={{ marginTop: 6 }}><DurationFields withPolicy /></div>
        <Field label="FPS"><select className="inp" aria-label="FPS do projeto" value={project.fps} onChange={(e) => { const f = +e.target.value; S.mutate('FPS do projeto', (p) => { p.fps = f; }); }}>{[12, 24, 25, 30, 48, 60].map((f) => <option key={f} value={f}>{f} fps{f === 48 || f === 60 ? ' ★' : ''}</option>)}</select></Field>
        <div className="row" style={{ gap: 6, marginTop: 4 }}><span className="lbl" style={{ width: 60 }}>{t('Fundo')}</span><ColorField label={t('Cor de fundo do plano')} value={shot.bg} onChange={(c) => E.apply((sh) => { sh.bg = c; })} onCommit={() => E.commit('Fundo')} /></div>
      </Section>
    </div>
  );
}

function MaskGroupQuick({ o }: { o: Obj }) {
  const S = useUI();
  return <select className="inp" aria-label={t('Máscara e recorte')} value={o.d.matte || 'none'} onChange={(e) => {
    const mode = e.target.value;
    S.mutate(t('Máscara e recorte'), p => {
      const sh = shotOf(p, S.shotId), group = objOf(sh, o.id)!;
      if (mode === 'none') delete group.d.matte; else { group.d.matte = mode; }
    });
  }}><option value="none">{t('Sem máscara')}</option><option value="clip">{t('Recorte vetorial (clip)')}</option><option value="alpha">{t('Transparência alfa (alpha)')}</option></select>;
}
