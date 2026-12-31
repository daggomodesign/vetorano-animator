import { useEffect, useRef, useState } from 'react';
import { StageBar } from './StageBar';
import { canAutoKey, isDrawSafe, useUI, type MenuItem } from '../core/store';
import { flipObjs, groupAny, objOf, pathOf, reorder, setPath, setProp, shotOf, toggleKey } from '../core/ops';
import { applyNodeTypeSym, applyRemoveNodesSym, type NodeSym } from '../core/nodeSym';
import { applyAlign, applyDistribute } from '../core/transform';
import { previewShot } from '../engine/scene';
import { clone } from '../core/util';
import { bendProblem, isPin, limbParts, limbRoot, partOf } from '../core/joints';
import { styleMenu } from './styleMenu';
import { canJoin, openBend, startJoin, unjoin } from './RigBar';
import { Ic } from './Icons';
import { t } from '../i18n';
import { ColorFields } from './ColorDock';
import { copyPoseAction, openEasingMenu, pastePoseAction, savePoseAction } from './AnimBar';
import type { Box } from '../engine/bounds';

const Bt = ({ icon, label, run, danger, on, off }: { icon: string; label: string; run: (e: React.MouseEvent<HTMLButtonElement>) => void; danger?: boolean; on?: boolean; off?: boolean }) => <button type="button" className={danger ? 'danger' : undefined} title={t(label)} aria-label={t(label)} aria-pressed={on} disabled={off} onClick={run}><Ic n={icon} s={19} /></button>;

function useCompact() {
  const [c, setC] = useState(() => typeof innerWidth === 'number' && innerWidth < 900);
  useEffect(() => { const f = () => setC(innerWidth < 900); addEventListener('resize', f); return () => removeEventListener('resize', f); }, []);
  return c;
}

function AnimFloatBar({ pupOnly }: { pupOnly?: boolean }) {
  const phone = useCompact(), S = useUI(), [opOpen, setOpOpen] = useState(false), popBtn = useRef<HTMLButtonElement | null>(null), liveCol = useRef(false);
  useEffect(() => { setOpOpen(false); }, [S.sel.join(','), S.frame === -999]);
  const sh = S.shot(), ev = previewShot(sh, S.frame, S.project!.fps), drawSafe = isDrawSafe(S), auto = canAutoKey(S);
  const ids = S.sel.filter((id) => objOf(sh, id));
  const r0 = ids.length ? ev.byId.get(ids[0]) : null, o0 = ids.length ? objOf(sh, ids[0]) : null;
  if (!ids.length) return null;

  const colEdit = (target: 'fill' | 'stroke', c: string) => {
    if (!liveCol.current) { S.begin(); liveCol.current = true; }
    S.live((p) => {
      const sh2 = shotOf(p, S.shotId);
      for (const id of ids) {
        const o = objOf(sh2, id); if (!o || o.locked) continue;
        if (target === 'stroke') {
          const w = c === 'none' ? 0 : (o.p.strokeWidth > 0 ? o.p.strokeWidth : 2);
          setProp(sh2, id, 'strokeWidth', w, S.frame, auto, 'easeInOut', drawSafe);
        }
        if (target === 'fill' && o.d.paint) o.d.paint = { ...o.d.paint, k: c === 'none' ? 'none' : (o.d.paint.k === 'none' ? 'solid' : o.d.paint.k) };
        if (c !== 'none') setProp(sh2, id, target, c, S.frame, auto, 'easeInOut', drawSafe);
      }
    });
  };
  const colCommit = () => { if (liveCol.current) { liveCol.current = false; S.end('Cor'); } };

  const colorEntries = (r0 && typeof r0.p.fill === 'string') ? [
    { target: 'fill' as const, label: t('Preenchimento'), value: o0!.d.paint?.k === 'none' ? 'none' : String(r0.p.fill), allowNone: true, onChange: (c: string) => colEdit('fill', c), onCommit: colCommit },
    ...(typeof r0.p.stroke === 'string' ? [{ target: 'stroke' as const, label: t('Contorno'), value: r0.p.strokeWidth > 0 ? String(r0.p.stroke) : 'none', allowNone: true, onChange: (c: string) => colEdit('stroke', c), onCommit: colCommit }] : []),
  ] : [];

  return (
    <StageBar id={pupOnly ? 'pupAcoes' : 'animAcoes'} label={pupOnly ? 'Atalhos da Marionete' : 'Ações de Animação'} short={pupOnly ? 'Cores' : 'Atalhos'} icon={pupOnly ? 'layers' : 'key'} movable start={!pupOnly && !phone /* no telemóvel começa recolhida, como no Desenho: o palco fica livre */} cls="animFloatBar">
      {colorEntries.length > 0 && <div className="ctxSwatches animFloatColors"><ColorFields compact entries={colorEntries} /></div>}
      {r0 && <button ref={popBtn} type="button" className={'quickPopBtn' + (opOpen ? ' on' : '')} title={t('Opacidade rápida')} aria-label={t('Opacidade rápida')} onClick={() => setOpOpen(!opOpen)}>{Math.round((r0.p.opacity ?? 1) * 100)}%</button>}
      {!drawSafe && <Bt icon="key" label={t('Gravar pose neste quadro (K)')} run={() => savePoseAction(false)} />}
      {!pupOnly && !drawSafe && <Bt icon="curve" label={t('Suavização')} run={(e) => { const b = e.currentTarget.getBoundingClientRect(); openEasingMenu(b.left, b.top - 6); }} />}
      {ids.length > 0 && <Bt icon="flipH" label={t('Espelhar')} run={() => S.mutate('Espelhar', (p) => flipObjs(shotOf(p, S.shotId), ids, 'h', S.frame, auto, drawSafe))} />}
      <Bt icon="onion" label={t('Onion skin')} on={S.onion.on} run={() => S.set({ onion: { ...S.onion, on: !S.onion.on } })} />
      <Bt icon="more" label={t('Mais atalhos')} run={(e) => {
        const b = e.currentTarget.getBoundingClientRect(), items: MenuItem[] = [
          ...(drawSafe ? [] : [
            { label: t('Copiar pose deste quadro'), icon: 'copy', run: () => copyPoseAction() },
            { label: t('Colar pose copiada'), icon: 'paste', off: !S.frameClip, run: () => pastePoseAction() },
          ]),
          { label: t('Rodar −15°'), icon: 'turn', run: () => rotBy(-15) },
          { label: t('Rodar +15°'), icon: 'turn', run: () => rotBy(15) },
          { label: t('Abrir Propriedades completas'), icon: 'props', sep: true, run: () => S.set({ panel: 'props', panelOpen: true }) },
        ];
        if (!pupOnly && ids.some((id) => objOf(sh, id)?.type === 'text')) items.splice(items.length - 1, 0, { label: t('Animar texto'), icon: 'textAnim', run: () => S.set({ panel: 'props', panelOpen: true, textFx: true }) });
        S.set({ menu: { x: b.left - 160, y: b.top - 12, title: t('Atalhos'), items } });
      }} />
      {opOpen && r0 && <div className="miniPropPop" role="dialog" aria-label={t('Opacidade rápida')}>
        <b>{t('Opacidade')} {Math.round((r0.p.opacity ?? 1) * 100)}%</b>
        <input type="range" min={0} max={100} step={1} value={Math.round((r0.p.opacity ?? 1) * 100)} aria-label={t('Opacidade do objeto')}
          onPointerDown={() => S.begin()} onChange={(e) => { const v = +e.target.value / 100; S.live((p) => { const sh2 = shotOf(p, S.shotId); for (const id of ids) setProp(sh2, id, 'opacity', v, S.frame, auto, 'easeInOut', drawSafe); }); }} onPointerUp={() => S.end('Opacidade')} onKeyUp={() => S.end('Opacidade')} />
        <div className="row" style={{ gap: 4 }}><button type="button" className="btn sm" onClick={() => S.set({ panel: 'props', panelOpen: true })}>{t('Mais')}</button><button type="button" className="btn sm" onClick={() => setOpOpen(false)}>{t('Fechar')}</button></div>
      </div>}
    </StageBar>
  );

  function rotBy(deg: number) {
    S.mutate('Girar seleção', (p) => { const sh2 = shotOf(p, S.shotId); for (const id of ids) setProp(sh2, id, 'rotation', (ev.byId.get(id)?.p.rotation ?? 0) + deg, S.frame, auto, 'easeInOut', drawSafe); });
  }
}

export default function QuickBar() {
  const S = useUI(), compact = useCompact(), [aligning, setAligning] = useState(false);
  const nodeShow = S.tool === 'node' && S.nodeSel.length > 0 && !S.pivotEdit && !S.penActive && S.viewMode === 'edit' && !S.playing && S.sel.length > 0 && !(compact && S.panelOpen && S.panel === 'layers');
  const drawShow = S.mode === 'draw' && !S.pivotEdit && !(S.textFx && compact) && !S.penActive && S.viewMode === 'edit' && !S.playing && S.sel.length > 0 && S.tool !== 'joint' && S.tool !== 'join' && !S.attach && (S.tool !== 'node' || (S.tool === 'node' && S.nodeSel.length > 0))
    && !(compact && S.panelOpen && S.panel === 'layers');

  useEffect(() => { setAligning(false); }, [S.tool, S.mode, S.sel.length === 0]);

  const sh = S.shot(), P = S.project!, auto = canAutoKey(S), drawSafe = isDrawSafe(S), cfg = S.settings.xform;
  const act = (label: string, fn: (s: typeof sh) => void) => S.mutate(label, p => fn(shotOf(p, S.shotId)));
  if (nodeShow) {
    const id = S.sel[0], pd = pathOf(previewShot(sh, S.frame, P.fps), id);
    if (pd) {
      const interp = (S.settings.interp as any) || 'easeInOut';
      const type = (ty: 'c' | 's' | 'y') => act('Tipo de nó', s => { setPath(s, id, applyNodeTypeSym(pd, S.nodeSel, ty, S.nodeSym), S.frame, drawSafe, auto, interp); });
      const is = (ty: string) => S.nodeSel.every(i => pd.n[i]?.t === ty);
      const nextSym: NodeSym = S.nodeSym === 'none' ? 'x' : S.nodeSym === 'x' ? 'y' : 'none';
      const symLabel = S.nodeSym === 'x' ? 'Simetria horizontal ativa (toque para vertical)' : S.nodeSym === 'y' ? 'Simetria vertical ativa (toque para desligar)' : 'Ativar simetria de nós (horizontal)';
      const keyedShape = !!sh.tracks[id]?.shape?.k.some(k => k.f === S.frame);
      return <StageBar id="nos" label="Ações dos nós" short="Nós" icon="node" movable>
        <Bt icon="trash" label="Apagar nós" danger off={pd.n.length - S.nodeSel.length < (pd.closed ? 3 : 2)} run={() => { act('Remover nó', s => { setPath(s, id, applyRemoveNodesSym(pd, S.nodeSel, S.nodeSym), S.frame, drawSafe, auto, interp); }); S.set({ nodeSel: [], nodeSegment: null }); }} />
        <Bt icon="select" label="Nó de canto" on={is('c')} run={() => type('c')} /><Bt icon="curve" label="Nó suave" on={is('s')} run={() => type('s')} /><Bt icon="mirror" label="Nó simétrico" on={is('y')} run={() => type('y')} />
        <Bt icon={S.nodeSym === 'y' ? 'flipV' : 'flipH'} label={symLabel} on={S.nodeSym !== 'none'} run={() => S.set({ nodeSym: nextSym })} />
        {!drawSafe && <Bt icon={keyedShape ? 'key' : 'keyadd'} label={keyedShape ? 'Remover chave de nós neste quadro' : 'Gravar chave de nós neste quadro'} on={keyedShape} run={() => act('Chave de forma', s => toggleKey(s, id, 'shape', S.frame, clone(pd), interp))} />}
      </StageBar>;
    }
  }

  // Animação e Marionete (também fora de `pupFocus` via inclusão em Studio)
  if (S.puppet && S.mode !== 'anim' && S.sel.length && S.viewMode === 'edit' && !S.playing && !S.penActive) return <AnimFloatBar pupOnly />;
  if (!drawShow) {
    if (S.mode === 'anim' && S.viewMode === 'edit' && !S.playing && !S.penActive && !S.precision && !S.keyEdit && !S.pivotEdit && S.sel.length) return <AnimFloatBar />;
    if (S.puppet && ['rig', 'compose'].includes(S.mode) && S.viewMode === 'edit' && !S.playing && !S.penActive && S.sel.length) return <AnimFloatBar pupOnly />;
    if (S.puppet && S.mode === 'draw' && S.sel.length && !S.penActive && S.viewMode === 'edit' && !S.playing) return <AnimFloatBar pupOnly />;
    return null;
  }

  const align = (how: 'left' | 'cx' | 'right' | 'top' | 'cy' | 'bottom') => {
    const ev = previewShot(sh, S.frame, P.fps), stage: Box = { x0: 0, y0: 0, x1: P.width, y1: P.height };
    act('Alinhar', s => { applyAlign(s, ev, S.sel, cfg, how, S.frame, auto, drawSafe, stage); });
  };
  const dist = (ax: 'h' | 'v' | 'auto') => {
    const ev = previewShot(sh, S.frame, P.fps);
    act('Distribuir', s => { applyDistribute(s, ev, S.sel, cfg, ax, S.frame, auto, drawSafe); });
  };
  const many = S.sel.length > 1, one = objOf(sh, S.sel[0]), group = !many && one?.type === 'group', path = !many && one && ['path', 'rect', 'ellipse', 'polygon', 'star'].includes(one.type);
  const canBend = !many && one && (!bendProblem(sh, one) || limbParts(sh, limbRoot(sh, one.id) ?? one).length > 1 || (one.type !== 'group' && !!partOf(sh, one.id)));
  const isPinned = !many && one && isPin(sh, one);

  const doFlip = () => act('Espelhar', s => flipObjs(s, S.sel, 'h', S.frame, auto, drawSafe));
  const doFront = () => act('Ordem', s => { for (const id of [...S.sel].reverse()) reorder(s, id, 1); });
  const doBack = () => act('Ordem', s => { for (const id of S.sel) reorder(s, id, -1); });
  const doGroup = () => { let g: string | null = null; act('Agrupar', s => { g = groupAny(s, P.fps, S.frame, S.sel); }); if (g) S.set({ sel: [g] }); };
  void doGroup;

  const openMore = (e: React.MouseEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const items: MenuItem[] = [
      { label: t('Alinhar e distribuir…'), icon: 'alignC', on: aligning, run: () => setAligning(v => !v) },
      { label: t('Trazer para a frente'), icon: 'toFront', run: doFront }, { label: t('Enviar para trás'), icon: 'toBack', run: doBack },
      { label: t('Personalizar alinhamento / distribuição…'), icon: 'settings', run: () => S.set({ panel: 'props', panelOpen: true }) },
    ];
    if (!many) items.push({ label: t('Escolher objeto por baixo'), icon: 'layersPick', on: !!S.under, run: () => dispatchEvent(new CustomEvent('va-under')) });
    if (many) items.push({ label: t('Espelhar horizontalmente'), icon: 'flipH', sep: true, run: doFlip });
    else if (path) items.push({ label: t('Editar nós'), icon: 'node', sep: true, run: () => S.set({ tool: 'node' }) });
    if (isPinned) items.push({ label: t('Separar da junta'), icon: 'apart', sep: true, run: () => unjoin(one!.id) });
    else if (canJoin()) items.push({ label: t('Unir partes (J)'), icon: 'unite', sep: true, run: () => startJoin(many ? undefined : one!.id) });
    if (canBend) items.push({ label: t('Criar ou editar dobra'), icon: 'joint', run: () => openBend(one!.id) });
    items.push({ label: t('Copiar ou colar propriedades'), icon: 'styleCopy', sep: true, run: () => styleMenu(r.left, r.top) });
    S.set({ menu: { x: r.left - 180, y: r.top - 12, title: many ? `${S.sel.length} ${t('objetos')}` : one?.name ?? t('Ações rápidas'), items } });
  };

  const alignBox = aligning ? <div className="quickAlign" role="group" aria-label={t('Alinhar')}>
    <div className="seg">
      <button type="button" className={cfg.alignTo === 'screen' ? 'on' : ''} onClick={() => S.setSettings({ xform: { ...cfg, alignTo: 'screen' } })}>{t('À tela')}</button>
      <button type="button" className={cfg.alignTo !== 'screen' ? 'on' : ''} onClick={() => S.setSettings({ xform: { ...cfg, alignTo: 'selection' } })}>{t('Entre si')}</button>
    </div>
    <div>
      <Bt icon="alignL" label="Alinhar à esquerda" run={() => align('left')} /><Bt icon="alignC" label="Centrar na horizontal" run={() => align('cx')} /><Bt icon="alignR" label="Alinhar à direita" run={() => align('right')} />
      <Bt icon="alignT" label="Alinhar ao topo" run={() => align('top')} /><Bt icon="alignM" label="Centrar na vertical" run={() => align('cy')} /><Bt icon="alignB" label="Alinhar à base" run={() => align('bottom')} />
      <Bt icon="distH" label="Distribuir (auto método)" run={() => dist('auto')} />
    </div>
  </div> : null;

  return <StageBar id="acoes" label="Ações rápidas" short="Atalhos" icon="more" movable start={!compact}>
    {alignBox}
    {many ? <>
      <Bt icon="group" label="Agrupar" run={doGroup} /><Bt icon="alignC" label="Alinhar" on={aligning} run={() => setAligning(!aligning)} />
      <Bt icon="dup" label="Duplicar (Ctrl+D)" run={() => dispatchEvent(new CustomEvent('va-cmd', { detail: 'dup' }))} />
      <Bt icon="trash" label="Apagar (Del)" danger run={() => dispatchEvent(new CustomEvent('va-cmd', { detail: 'del' }))} />
    </> : <>
      <Bt icon="dup" label="Duplicar (Ctrl+D)" run={() => dispatchEvent(new CustomEvent('va-cmd', { detail: 'dup' }))} />
      <Bt icon="flipH" label="Espelhar horizontalmente" run={doFlip} />
      <Bt icon="alignC" label="Alinhar à tela (com config global)" run={() => align('cx')} />
      {group ? <Bt icon="enterGroup" label="Entrar no grupo" run={() => S.set({ focus: one!.id, sel: [], under: null })} /> : path ? <Bt icon="node" label="Editar nós" run={() => S.set({ tool: 'node' })} /> : null}
      <Bt icon="trash" label="Apagar (Del)" danger run={() => dispatchEvent(new CustomEvent('va-cmd', { detail: 'del' }))} />
    </>}
    <Bt icon="more" label="Mais ações" run={openMore} />
  </StageBar>;
}
