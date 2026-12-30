import { useEffect, useRef, useState } from 'react';
import { isDrawSafe, useApp, useUI } from '../core/store';
import { shotOf } from '../core/ops';
import { flatShots, locateFlat } from '../engine/scene';
import { autoSceneFadeItems } from '../engine/sfx';
import type { SceneFxItem, Transition } from '../core/types';
import { DurNum } from './DurationField';
import { ColorField } from './ColorDock';
import { Num, Seg } from './widgets';
import { Ic } from './Icons';
import { t } from '../i18n';
import { uid } from '../core/util';
import { previewSpan, stopPreview } from './TextAnim';

export const SCENE_FX_INFO: Record<SceneFxItem['type'], { label: string; hint: string }> = {
  fadeIn: { label: 'Fade in (aparece)', hint: 'fade in' },
  fadeOut: { label: 'Fade out (desaparece)', hint: 'fade out' },
  flash: { label: 'Flash de luz', hint: 'flash' },
  zoomIn: { label: 'Entrada em zoom (cinema)', hint: 'cinema in' },
  zoomOut: { label: 'Saída com zoom (cinema)', hint: 'cinema out' },
  shake: { label: 'Tremor de impacto', hint: 'shake' },
  letterbox: { label: 'Bandas de cinema', hint: 'letterbox' },
  vignette: { label: 'Vinheta (escurecer bordas)', hint: 'vignette' },
};

const TR_LIST: [Transition['type'], string][] = [['cut', 'Corte seco'], ['fade', 'Fusão (crossfade)'], ['dip', 'Fusão por preto'], ['wipe', 'Cortina lateral'], ['slide', 'Deslize'], ['iris', 'Íris redonda'], ['zoom', 'Zoom entre planos'], ['flash', 'Flash de transição']];

export function SceneFxPanel() {
  const S = useUI(), sh = S.shot(), project = S.project!, fps = project.fps;
  const items = sh.sceneFx ?? [];
  const [fxTab, setFxTab] = useState<'fx' | 'tr'>('fx');
  const [prevOn, setPrevOn] = useState(false);
  const trPrev = useRef<{ raf: number; active: boolean }>({ raf: 0, active: false });

  useEffect(() => () => { trPrev.current.active = false; cancelAnimationFrame(trPrev.current.raf); stopPreview(); }, []);
  useEffect(() => { if (S.playing || S.penActive) { trPrev.current.active = false; cancelAnimationFrame(trPrev.current.raf); setPrevOn(false); } }, [S.playing, S.penActive]);

  const addItem = (type: SceneFxItem['type'], place?: 'in' | 'out' | 'now', quiet = false) => {
    const d = Math.max(4, Math.round(fps)), start = place === 'in' ? 0 : place === 'out' ? Math.max(0, sh.dur - d) : Math.min(Math.max(0, sh.dur - 2), S.frame);
    const it: SceneFxItem = { id: uid('fx'), type, start, dur: place === 'in' || place === 'out' ? Math.min(d, sh.dur) : Math.min(d, Math.max(1, sh.dur - start)), intensity: 1, color: type === 'flash' ? '#ffffff' : '#000000' };
    S.mutate('Efeito da cena', (p) => { const s = shotOf(p, S.shotId); (s.sceneFx ??= []).push(it); });
    S.set({ sceneFxEdit: true });
    if (!quiet) previewSpan(it.start, Math.min(sh.dur - 1, it.start + it.dur), it.start);
  };

  const applyCinemaPreset = (which: 'in' | 'out' | 'autoFades') => {
    const d = Math.max(4, Math.round(fps));
    S.mutate('Pacote de efeitos da cena', (p) => {
      const s = shotOf(p, S.shotId); s.sceneFx ??= [];
      if (which === 'in') {
        s.sceneFx.push({ id: uid('fx'), type: 'fadeIn', start: 0, dur: d, intensity: 1, color: '#000000' });
        s.sceneFx.push({ id: uid('fx'), type: 'zoomIn', start: 0, dur: d, intensity: 0.8 });
      } else if (which === 'out') {
        s.sceneFx.push({ id: uid('fx'), type: 'fadeOut', start: Math.max(0, s.dur - d), dur: Math.min(d, s.dur), intensity: 1, color: '#000000' });
        s.sceneFx.push({ id: uid('fx'), type: 'zoomOut', start: Math.max(0, s.dur - d), dur: Math.min(d, s.dur), intensity: 0.8 });
      } else {
        s.sceneFx.push(...autoSceneFadeItems(p.fps, s.dur));
      }
    });
    S.set({ sceneFxEdit: true, playing: false }); S.setFrame(0);
    previewSpan(0, Math.min(sh.dur - 1, d + Math.round(fps * 0.4)), 0);
  };

  const previewTransition = () => {
    stopPreview(); trPrev.current.active = false; cancelAnimationFrame(trPrev.current.raf);
    const prevF = flatShots(project).find((x) => x.shot.id === sh.id), prev = prevF && prevF.idx > 0 ? flatShots(project)[prevF.idx - 1] : null;
    const back = prev ? Math.min(prev.shot.dur - 6, Math.round(fps * 0.6)) : 0, span = sh.trIn.dur + Math.round(fps * 0.5);
    const totalG = prevF ? prevF.start : 0, g0 = Math.max(0, totalG - back), g1 = Math.min(project.scenes.reduce((a, c) => a + c.shots.reduce((m, s) => m + s.dur, 0), 0) - 1, totalG + span);
    const fl = flatShots(project), prevView = S.viewMode, t0 = performance.now(), durMs = Math.max(300, ((g1 - g0) / fps) * 1000);
    trPrev.current.active = true; S.set({ playing: false });
    if (prev) S.set({ viewMode: 'camera' });
    const step = (now: number) => {
      if (!trPrev.current.active) { setPrevOn(false); return; }
      const u = Math.min(1, (now - t0) / durMs), g = Math.round(g0 + (g1 - g0) * u), loc = locateFlat(fl, g);
      if (loc) useApp.getState().set({ shotId: loc.fs.shot.id, frame: loc.f });
      if (u < 1) trPrev.current.raf = requestAnimationFrame(step);
      else { trPrev.current.active = false; setPrevOn(false); useApp.getState().set({ viewMode: prevView }); }
    };
    setPrevOn(true);
    trPrev.current.raf = requestAnimationFrame(step);
  };

  const editItem = (id: string, fn: (it: SceneFxItem) => void) => S.mutate('Efeito da cena', (p) => { const s = shotOf(p, S.shotId), it = (s.sceneFx ?? []).find((x) => x.id === id); if (it) fn(it); });

  return <div className="sceneFxPanel" data-scene-fx-panel="">
    <Seg value={fxTab} opts={[['fx', t('Efeitos da cena')], ['tr', t('Transições')]]} onChange={setFxTab} />

    {fxTab === 'fx' && <>
      <p className="xformHint">{t('Aplicados ao quadro/cena inteira, separados dos efeitos de cada objeto. Entram nos vídeos, WebP, GIF, PNG e na pré-visualização.')}</p>
      <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
        <label className="lbl" style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}><input type="checkbox" checked={S.sceneFxEdit} onChange={(e) => S.set({ sceneFxEdit: e.target.checked })} />{t('Ver no palco ao editar')}</label>
        <button type="button" className={'btn sm' + (S.viewMode === 'camera' ? ' pri' : '')} onClick={() => S.set({ viewMode: S.viewMode === 'camera' ? 'edit' : 'camera' })}>{t('Vista da câmara')}</button>
      </div>

      <div className="lbl" style={{ marginTop: 6 }}>{t('Aplicação rápida (automática no lugar certo)')}</div>
      <div className="camMovGrid">
        <button type="button" className="btn sm" onClick={() => addItem('fadeIn', 'in')}>{t('Fade in no início')}</button>
        <button type="button" className="btn sm" onClick={() => addItem('fadeOut', 'out')}>{t('Fade out no fim')}</button>
        <button type="button" className="btn pri sm" onClick={() => applyCinemaPreset('in')}>{t('Entrada cinema')}</button>
        <button type="button" className="btn pri sm" onClick={() => applyCinemaPreset('out')}>{t('Saída cinema')}</button>
      </div>
      <details className="advDetails"><summary><b>{t('Mais efeitos manuais (a partir de Q{n})', { n: S.frame + 1 })}</b></summary>
        <div className="camMovGrid">
          <button type="button" className="btn sm" onClick={() => addItem('fadeIn', 'now')}>{t('Fade in aqui')}</button>
          <button type="button" className="btn sm" onClick={() => addItem('fadeOut', 'now')}>{t('Fade out aqui')}</button>
          <button type="button" className="btn sm" onClick={() => addItem('flash', 'now')}>{t('Flash')}</button>
          <button type="button" className="btn sm" onClick={() => addItem('shake', 'now')}>{t('Tremor')}</button>
          <button type="button" className="btn sm" onClick={() => addItem('letterbox', 'now')}>{t('Bandas cinema')}</button>
          <button type="button" className="btn sm" onClick={() => addItem('vignette', 'now')}>{t('Vinheta')}</button>
        </div>
      </details>

      <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
        <label className="lbl" style={{ display: 'inline-flex', gap: 5, alignItems: 'center' }}>
          <input type="checkbox" checked={S.settings.autoSceneFade} onChange={(e) => S.setSettings({ autoSceneFade: e.target.checked })} />{t('Auto em planos novos')}
        </label>
        <button type="button" className="btn sm" onClick={() => applyCinemaPreset('autoFades')}>{t('Aplicar fades automáticos agora')}</button>
      </div>

      {items.map((it) => (
        <div key={it.id} className="sceneFxCard" data-scenefx={it.type}>
          <div className="sceneFxHead">
            <b>{t(SCENE_FX_INFO[it.type].label)}</b>
            <button type="button" className="ib sm" aria-label={t('Pré-visualizar efeito')} title={t('Pré-visualizar')} onClick={() => { S.set({ sceneFxEdit: true, playing: false }); previewSpan(it.start, Math.min(sh.dur - 1, it.start + it.dur), it.start); }}><Ic n="play" s={15} /></button>
            <button type="button" className="ib sm" aria-label={t('Remover efeito da cena')} onClick={() => S.mutate('Remover efeito da cena', (p) => { const s = shotOf(p, S.shotId); s.sceneFx = (s.sceneFx ?? []).filter((x) => x.id !== it.id); })}><Ic n="trash" s={15} /></button>
          </div>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <DurNum compact short={t('Início')} label={t('Início em quadros')} unit="q" value={it.start} min={0} max={20000} onCommit={(v) => editItem(it.id, (x) => { x.start = Math.max(0, Math.round(v)); })} />
            <DurNum compact short={t('Duração')} label={t('Duração do efeito')} unit="q" value={it.dur} min={1} max={20000} onCommit={(v) => editItem(it.id, (x) => { x.dur = Math.max(1, Math.round(v)); })} />
            <span className="lbl">{(it.dur / fps).toFixed(2)} s</span>
          </div>
          <div className="row" style={{ gap: 6, marginTop: 4 }}>
            <span className="lbl">{t('Intens.')}</span>
            <input type="range" min={0.05} max={1} step={0.05} value={it.intensity} aria-label={t('Intensidade do efeito')} onChange={(e) => editItem(it.id, (x) => { x.intensity = +e.target.value; })} style={{ flex: 1 }} />
            <span className="lbl" style={{ minWidth: 34 }}>{Math.round(it.intensity * 100)}%</span>
          </div>
          {(it.type === 'fadeIn' || it.type === 'fadeOut' || it.type === 'flash') && <div className="row" style={{ gap: 6, marginTop: 4 }}><span className="lbl">{t('Cor')}</span><ColorField label={t('Cor do efeito')} value={it.color || '#000000'} onChange={(c) => editItem(it.id, (x) => { x.color = c; })} /></div>}
        </div>
      ))}
      {!items.length && <p className="lbl" style={{ marginTop: 6 }}>{t('Nenhum efeito de cena neste plano. Use os botões rápidos acima — cada efeito tem duração e intensidade ajustáveis.')}</p>}
    </>}

    {fxTab === 'tr' && <>
      <p className="xformHint">{t('Transição de entrada deste plano (aparece quando a reprodução chega a ele a partir de outro plano/cena).')}</p>
      <select className="inp" aria-label={t('Transição de entrada')} value={sh.trIn.type} onChange={(e) => S.mutate('Transição', (p) => { shotOf(p, S.shotId).trIn.type = e.target.value as Transition['type']; })}>
        {TR_LIST.map(([v, l]) => <option key={v} value={v}>{t(l)}</option>)}
      </select>
      {sh.trIn.type !== 'cut' && <>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 6 }}>
          <DurNum compact short={t('Duração')} label={t('Duração da transição')} unit="q" value={sh.trIn.dur} min={2} max={600} onCommit={(v) => S.mutate('Duração da transição', (p) => { shotOf(p, S.shotId).trIn.dur = Math.max(2, Math.round(v)); })} />
          <span className="lbl">({(sh.trIn.dur / fps).toFixed(2)} s)</span>
        </div>
        {(sh.trIn.type === 'slide' || sh.trIn.type === 'flash' || sh.trIn.type === 'zoom') && <Num compact label={t('Intensidade')} value={sh.trIn.intensity ?? 1} min={0.2} max={1} step={0.05} anim={false} onChange={(v) => S.mutate('Intensidade da transição', (p) => { shotOf(p, S.shotId).trIn.intensity = v; })} />}
        <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
          <button type="button" className="btn sm pri" onClick={prevOn ? () => { trPrev.current.active = false; setPrevOn(false); } : previewTransition}>{prevOn ? t('Parar') : t('Pré-visualizar transição')}</button>
        </div>
      </>}
      <div className="xformDiv" />
      <div className="lbl">{t('Aplicação automática entre todas as cenas')}</div>
      <p className="xformHint">{t('Coloca esta transição e duração na entrada do primeiro plano de cada Cena (exceto a primeira do episódio), para fundir entre cenas automaticamente.')}</p>
      <button type="button" className="btn sm" onClick={() => {
        S.mutate('Transição automática entre cenas', (p) => {
          let first = true;
          for (const sc of p.scenes) { const sh0 = sc.shots[0]; if (!sh0) continue; if (first) { first = false; continue; } sh0.trIn = { type: sh.trIn.type === 'cut' ? 'fade' : sh.trIn.type, dur: sh.trIn.dur || 12, intensity: sh.trIn.intensity }; }
        });
        S.toast(t('Transição aplicada entre as cenas do projeto.'), 'ok');
      }}>{t('Aplicar esta transição entre cenas')}</button>
      {isDrawSafe(S) && <p className="lbl" style={{ marginTop: 4 }}>{t('Dica: no modo Animação também vê a câmara e o tempo ao lado do transporte.')}</p>}
    </>}
  </div>;
}
