import { useRef } from 'react';
import { canAutoKey, isDrawSafe, useApp, useUI, type Settings } from '../core/store';
import { applyAlign, applyDistribute, resolveUnits, rotateItems, type XformCfg } from '../core/transform';
import { setProp, objOf, shotOf, topLevel } from '../core/ops';
import { shiftPivot } from '../core/joints';
import { centerPivot } from '../core/scale';
import { localBox, worldAABB, type Box } from '../engine/bounds';
import { previewShot } from '../engine/scene';
import { ap, inv, apv } from '../engine/geom';
import { IBtn, Num, Seg } from './widgets';
import { Ic } from './Icons';
import { t } from '../i18n';

/** Painel único de Transformação exata, Alinhamento e Distribuição — usa a configuração global partilhada (`settings.xform`). */
export function TransformAlignPanel() {
  const S = useUI(), sh = S.shot(), project = S.project!, ev = previewShot(sh, S.frame, project.fps);
  const cfg: XformCfg = S.settings.xform, drawSafe = isDrawSafe(S), auto = canAutoKey(S);
  const gRef = useRef(false);
  const beginLive = () => { if (!gRef.current) { S.begin(); gRef.current = true; } };
  const endLive = (label: string) => { if (gRef.current) { gRef.current = false; S.end(label); } };

  const xUp = (patch: Partial<XformCfg>) => useApp.getState().setSettings({ xform: { ...useApp.getState().settings.xform, ...patch } } as Partial<Settings>);
  const ids = S.sel, stage: Box = { x0: 0, y0: 0, x1: project.width, y1: project.height };
  const unitsCount = resolveUnits(sh, ids, cfg).length;

  const align = (how: 'left' | 'cx' | 'right' | 'top' | 'cy' | 'bottom') => {
    let blocked = false, count = 0;
    const ev0 = previewShot(useApp.getState().shot(), useApp.getState().frame, project.fps);
    S.mutate(t('Alinhar'), (p) => { const r = applyAlign(shotOf(p, S.shotId), ev0, ids, cfg, how, S.frame, auto, drawSafe, stage); count = r.count; blocked = r.blocked; });
    if (!count) S.toast(unitsCount ? (blocked ? t('Objetos animados: edite em Animação para gravar posição.') : t('Já estão alinhados.')) : t('Nenhum objeto desbloqueado para alinhar.'), 'info');
  };
  const dist = (axisDir: 'h' | 'v' | 'auto') => {
    let count = 0, blocked = false;
    const ev0 = previewShot(useApp.getState().shot(), useApp.getState().frame, project.fps);
    S.mutate(t('Distribuir'), (p) => { const r = applyDistribute(shotOf(p, S.shotId), ev0, ids, cfg, axisDir, S.frame, auto, drawSafe); count = r.count; blocked = r.blocked; });
    if (!count) S.toast(unitsCount >= 3 ? (blocked ? t('Objetos animados: use Animação para gravar posição.') : t('Já estão distribuídos.')) : t('A distribuição precisa de pelo menos 3 objetos desbloqueados.'));
  };

  // Campos exatos (35 B) com referência ao centro do objeto (36 A) para posições
  const one = ids.length === 1 ? ev.byId.get(ids[0]) : null, r1 = one && !one.o.locked ? one : null;
  const boxOfFirst = ids.length ? (() => { for (const id of ids) { const r = ev.byId.get(id); const b = r && worldAABB(r); if (b) return b; } return null; })() : null;
  const cx0 = r1 ? (worldAABB(r1) ? (worldAABB(r1)!.x0 + worldAABB(r1)!.x1) / 2 : r1.p.x) : boxOfFirst ? (boxOfFirst.x0 + boxOfFirst.x1) / 2 : 0;
  const cy0 = r1 ? (worldAABB(r1) ? (worldAABB(r1)!.y0 + worldAABB(r1)!.y1) / 2 : r1.p.y) : boxOfFirst ? (boxOfFirst.y0 + boxOfFirst.y1) / 2 : 0;

  const moveCenterLive = (axis: 'x' | 'y', target: number) => {
    const st = useApp.getState(); beginLive();
    const curEv = previewShot(st.shot(), st.frame, project.fps), boxes: Record<string, Box> = {};
    for (const id of topLevel(st.shot(), ids)) { const r = curEv.byId.get(id); const b = r && worldAABB(r); if (b && !objOf(st.shot(), id)?.locked) boxes[id] = b; }
    const vals = Object.values(boxes); if (!vals.length) return;
    const curC = axis === 'x' ? vals.reduce((s, b) => s + (b.x0 + b.x1) / 2, 0) / vals.length : vals.reduce((s, b) => s + (b.y0 + b.y1) / 2, 0) / vals.length;
    const delta = target - curC, dx = axis === 'x' ? delta : 0, dy = axis === 'y' ? delta : 0;
    st.live((p) => {
      const dsh = shotOf(p, st.shotId);
      for (const id of Object.keys(boxes)) {
        const r = curEv.byId.get(id)!, pm = r.o.parent ? curEv.byId.get(r.o.parent)?.m ?? ([1, 0, 0, 1, 0, 0] as [number, number, number, number, number, number]) : ([1, 0, 0, 1, 0, 0] as [number, number, number, number, number, number]);
        const d = apv(inv(pm), dx, dy);
        setProp(dsh, id, 'x', r.p.x + d[0], st.frame, auto, 'easeInOut', drawSafe);
        setProp(dsh, id, 'y', r.p.y + d[1], st.frame, auto, 'easeInOut', drawSafe);
      }
    });
  };

  const pivAnchor = (ax: 0 | 0.5 | 1, ay: 0 | 0.5 | 1) => {
    S.mutate('Pivô com encaixe', (p) => {
      const dsh = shotOf(p, S.shotId);
      for (const id of ids) {
        const r = ev.byId.get(id); const b = r && localBox(r); if (!b) continue;
        const x = b.x0 + (b.x1 - b.x0) * ax, y = b.y0 + (b.y1 - b.y0) * ay;
        shiftPivot(dsh, objOf(dsh, id)!, x, y);
      }
    });
    S.toast(t('Pivô encaixado no ponto escolhido.'), 'ok');
  };

  const alignBtn = (ic: string, how: Parameters<typeof align>[0], label: string) => <IBtn icon={ic} sm label={label} disabled={!ids.length || !unitsCount} onClick={() => align(how)} />;
  void topLevel;

  return <div className="xformPanel" data-xform-panel="">
    <div className="xformRowHead"><span className="lbl">{t('Transformação')}</span><Seg value={cfg.scopeMode} opts={[['collective', t('Coletiva')], ['individual', t('Individual')]]} onChange={(v) => xUp({ scopeMode: v })} /></div>
    <p className="xformHint">{cfg.scopeMode === 'collective' ? t('Coletiva: gira e escala em torno do centro da caixa coletiva (centro coletivo).') : t('Individual: cada objeto gira e escala em torno do seu próprio centro.')}</p>
    {ids.length >= 2 && <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
      <button type="button" className="btn sm" disabled={!ids.length} onClick={() => S.mutate(t('Giro da seleção'), (p) => { rotateItems(shotOf(p, S.shotId), ev, ids, -15, cfg.scopeMode, S.frame, auto, drawSafe); })}>−15°</button>
      <button type="button" className="btn sm" onClick={() => S.mutate(t('Giro da seleção'), (p) => { rotateItems(shotOf(p, S.shotId), ev, ids, 15, cfg.scopeMode, S.frame, auto, drawSafe); })}>+15°</button>
      <span className="lbl">{t('Pivô com encaixe')}</span>
    </div>}

    <details className="advDetails"><summary><b>{t('Avançado: campos exatos e pivô')}</b></summary>
      <div className="pGrid">
        <Num compact label={t('X (centro)')} value={cx0} onChange={(v) => moveCenterLive('x', v)} onCommit={() => endLive('Posição X')} />
        <Num compact label={t('Y (centro)')} value={cy0} onChange={(v) => moveCenterLive('y', v)} onCommit={() => endLive('Posição Y')} />
        {r1 && <Num compact label={t('Rotação exata')} unit="°" value={r1.p.rotation ?? 0} onChange={(v) => { S.mutate('Rotação', (p) => setProp(shotOf(p, S.shotId), r1.o.id, 'rotation', v, S.frame, auto, 'easeInOut', drawSafe)); }} />}
        {r1 && <Num compact label={t('Escala X')} value={r1.p.scaleX ?? 1} step={0.05} onChange={(v) => S.mutate('Escala', (p) => setProp(shotOf(p, S.shotId), r1.o.id, 'scaleX', v, S.frame, auto, 'easeInOut', drawSafe))} />}
        {r1 && <Num compact label={t('Escala Y')} value={r1.p.scaleY ?? 1} step={0.05} onChange={(v) => S.mutate('Escala', (p) => setProp(shotOf(p, S.shotId), r1.o.id, 'scaleY', v, S.frame, auto, 'easeInOut', drawSafe))} />}
      </div>
      {ids.length > 1 && <Num label={t('Girar conjunto')} unit="°" value={0} anim={false} onChange={(d) => S.mutate('Girar conjunto', (p) => { rotateItems(shotOf(p, S.shotId), ev, ids, d, cfg.scopeMode, S.frame, auto, drawSafe); })} />}
      <div className="lbl" style={{ marginTop: 4 }}>{t('Pivô por encaixe na forma')}</div>
      <div className="pivotPad9" role="group" aria-label={t('Pontos do pivô')}>
        {([[0, 0], [0.5, 0], [1, 0], [0, 0.5], [0.5, 0.5], [1, 0.5], [0, 1], [0.5, 1], [1, 1]] as [0 | 0.5 | 1, 0 | 0.5 | 1][]).map(([ax, ay], i) => <button key={i} type="button" className={'pvDot' + (ax === 0.5 && ay === 0.5 ? ' mid' : '')} aria-label={t('Encaixar pivô no ponto {n}', { n: i + 1 })} title={`${t('Pivô no ponto')} ${ax}·${ay}`} onClick={() => pivAnchor(ax, ay)} />)}
      </div>
      <div className="row" style={{ gap: 4, flexWrap: 'wrap', marginTop: 4 }}>
        <button type="button" className={'btn sm' + (S.pivotEdit ? ' pri' : '')} onClick={() => S.set({ pivotEdit: !S.pivotEdit, tool: 'select' })}>{t(S.pivotEdit ? 'Concluir pivô no palco' : 'Arrastar pivô no palco')}</button>
        <button type="button" className="btn sm" onClick={() => S.mutate('Centrar pivô', (p) => { for (const id of ids) centerPivot(shotOf(p, S.shotId), ev, id); })}>{t('Centrar pivô')}</button>
      </div>
      <div className="row" style={{ gap: 4, flexWrap: 'wrap', marginTop: 4 }}>
        <label className="lbl" style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={cfg.pivotSnap} onChange={(e) => xUp({ pivotSnap: e.target.checked })} />{t('Ímã do pivô no palco')}</label>
        <div style={{ width: 140 }}><Num compact label={t('Encaixe angular')} value={cfg.angleSnap} min={0} max={90} dec={0} unit="°" anim={false} onChange={(v) => xUp({ angleSnap: Math.round(v) })} /></div>
      </div>
    </details>

    <div className="xformDiv" />
    <div className="xformRowHead"><b>{t('Alinhar')}</b><span className="lbl">{t('Ignora bloqueados · aplica já')}</span></div>
    <FieldSel label={t('Referência')}>
      <select className="inp" aria-label={t('Referência de alinhamento')} value={cfg.alignTo} onChange={(e) => xUp({ alignTo: e.target.value as XformCfg['alignTo'] })}>
        <option value="screen">{t('Tela / área de trabalho')}</option>
        <option value="selection">{t('Entre os objetos da seleção')}</option>
        <option value="key">{t('Objeto-chave explícito')}</option>
      </select>
    </FieldSel>
    {cfg.alignTo === 'key' && <FieldSel label={t('Objeto-chave')}>
      <select className="inp" aria-label={t('Escolher objeto-chave')} value={cfg.keyId} onChange={(e) => xUp({ keyId: e.target.value })}>
        <option value="">{t('— escolha um objeto —')}</option>
        {sh.objects.filter((o) => !o.locked).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
    </FieldSel>}
    {cfg.alignTo === 'key' && ids.length && !cfg.keyId && ids[0] && <button type="button" className="btn sm" style={{ marginBottom: 4 }} onClick={() => xUp({ keyId: ids[0] })}>{t('Usar «{n}» como chave', { n: objOf(sh, ids[0])?.name ?? '' })}</button>}
    <FieldSel label={t('Unidades')}>
      <Seg value={cfg.alignUnit} opts={[['elements', t('Elementos')], ['subgroups', t('Subgrupos')], ['groups', t('Grupos')]]} onChange={(v) => xUp({ alignUnit: v })} />
    </FieldSel>
    <div className="alignGrid">
      {alignBtn('alignL', 'left', t('Alinhar à esquerda da referência'))}
      {alignBtn('alignC', 'cx', t('Alinhar ao centro horizontal'))}
      {alignBtn('alignR', 'right', t('Alinhar à direita da referência'))}
      {alignBtn('alignT', 'top', t('Alinhar ao topo da referência'))}
      {alignBtn('alignM', 'cy', t('Alinhar ao centro vertical'))}
      {alignBtn('alignB', 'bottom', t('Alinhar à base da referência'))}
    </div>

    <div className="xformDiv" />
    <div className="xformRowHead"><b>{t('Distribuir')}</b><span className="lbl">{unitsCount} {t('unidades')}</span></div>
    <FieldSel label={t('Eixo')}>
      <Seg value={cfg.distAxis} opts={[['auto', t('Auto')], ['h', t('Horiz.')], ['v', t('Vert.')]]} onChange={(v) => xUp({ distAxis: v })} />
    </FieldSel>
    <FieldSel label={t('Método')}>
      <select className="inp" aria-label={t('Método de distribuição')} value={cfg.distMethod} onChange={(e) => xUp({ distMethod: e.target.value as XformCfg['distMethod'] })}>
        <option value="gaps">{t('Espaços iguais (dimensões)')}</option>
        <option value="extCenters">{t('Centros dos extremos (limites)')}</option>
        <option value="proportional">{t('Espaçamento proporcional')}</option>
      </select>
    </FieldSel>
    <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
      <button type="button" className="btn sm" disabled={unitsCount < 3} onClick={() => dist('auto')}><Ic n="distH" s={14} /> {t('Auto')}</button>
      <button type="button" className="btn sm" disabled={unitsCount < 3} onClick={() => dist('h')}><Ic n="distH" s={14} /> {t('Horizontal')}</button>
      <button type="button" className="btn sm" disabled={unitsCount < 3} onClick={() => dist('v')}><Ic n="distV" s={14} /> {t('Vertical')}</button>
    </div>
  </div>;
}
void ap;

const FieldSel = ({ label, children }: { label: string; children: React.ReactNode }) => <label className="xformField"><span className="lbl">{label}</span>{children}</label>;
