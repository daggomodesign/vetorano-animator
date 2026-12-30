import { useEffect, useState } from 'react';
import { useApp } from '../core/store';
import { clearPreviewCache } from '../engine/scene';
import { bytesFmt } from '../core/util';
import { Ic } from './Icons';
import { t } from '../i18n';
import { applyLayout, readUserLayouts, saveUserLayout, deleteUserLayout, BUILTIN_LAYOUTS } from './layoutsUtil';
import { usedAssetIds } from '../io/assets';

export function LayoutPresetsBar() {
  const [list, setList] = useState(readUserLayouts), [name, setName] = useState('');
  const refresh = () => setList(readUserLayouts());
  return <div className="prefBlock layoutsBlock" style={{ padding: '8px 2px' }}>
    <div className="lbl" style={{ marginBottom: 4 }}><b>{t('Layouts guardáveis')}</b> — {t('painéis abertos, timeline, densidade e larguras')}</div>
    <div className="row" style={{ flexWrap: 'wrap', gap: 4 }}>
      {BUILTIN_LAYOUTS.map((l) => <button key={l.name} type="button" className="btn sm" onClick={() => applyLayout(l.spec)}>{l.name}</button>)}
    </div>
    {!!list.length && <div className="row" style={{ flexWrap: 'wrap', gap: 4, marginTop: 6 }}>
      {list.map((l) => <span key={l.name} className="row" style={{ gap: 0, border: '1px solid var(--line)', borderRadius: 4, paddingRight: 2 }}>
        <button type="button" className="btn sm" style={{ border: 0 }} onClick={() => applyLayout(l.spec)}>{l.name}</button>
        <button type="button" className="ib sm" aria-label={t('Apagar layout ') + l.name} onClick={() => { deleteUserLayout(l.name); refresh(); }}><Ic n="close" s={13} /></button>
      </span>)}
    </div>}
    <div className="row" style={{ gap: 4, marginTop: 6 }}>
      <input className="inp" style={{ flex: 1 }} placeholder={t('Nome para este layout')} aria-label={t('Nome do layout')} value={name} onChange={(e) => setName(e.target.value)} />
      <button type="button" className="btn sm pri" onClick={() => { if (!name.trim()) return; saveUserLayout(name.trim()); setName(''); refresh(); useApp.getState().toast(t('Layout guardado.'), 'ok'); }}>{t('Guardar layout atual')}</button>
    </div>
  </div>;
}

function isAssetUsed(p: NonNullable<ReturnType<typeof useApp.getState>['project']>, id: string): boolean {
  const meta = p.assets[id]; if (!meta) return false;
  const base = usedAssetIds(p); if (base.has(id) && meta.kind !== 'font') return true;
  if (p.audio?.asset === id) return true;
  for (const sc of p.scenes) for (const sh of sc.shots) for (const o of sh.objects) {
    if (o.d.asset === id || o.d.paint?.asset === id || (o.d.text && o.d.text.font === id)) return true;
    for (const tr of Object.values(sh.tracks[o.id] || {})) for (const k of tr.k) if (k?.v && typeof k.v === 'object' && JSON.stringify(k.v).includes(id)) return true;
  }
  return false;
}

export function AssetCachePanel() {
  const project = useApp((s) => s.project)!;
  const [est, setEst] = useState<{ usage: number; quota: number } | null>(null);
  const refreshEst = () => { try { navigator.storage?.estimate?.().then((r) => setEst({ usage: r.usage || 0, quota: r.quota || 0 })).catch(() => {}); } catch { /* */ } };
  useEffect(refreshEst, [project.modified]);
  const assets = Object.values(project.assets);
  const unusedIds = assets.filter((a) => !isAssetUsed(project, a.id)).map((a) => a.id);

  return <div className="assetCachePanel">
    <div className="lbl" style={{ lineHeight: 1.4 }}>{t('Recursos no projeto:')} <b>{assets.length}</b>{unusedIds.length ? ` · ${unusedIds.length} ${t('sem uso')}` : ` · ${t('todos em uso')}`}</div>
    {assets.slice(0, 30).map((a) => <div key={a.id} className="row" style={{ gap: 4, fontSize: 12, minHeight: 30 }}>
      <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.name}</span>
      <small className="lbl">{a.kind === 'image' ? t('img') : a.kind === 'audio' ? t('áudio') : t('fonte')} · {bytesFmt(a.size || 0)}</small>
      {!isAssetUsed(project, a.id) && <button type="button" className="ib sm" title={t('Remover recurso não usado')} aria-label={t('Remover recurso não usado ') + a.name} onClick={() => useApp.getState().mutate('Remover recurso não usado', (p) => { if (p.assets[a.id]) delete p.assets[a.id]; })}><Ic n="trash" s={13} /></button>}
    </div>)}
    {unusedIds.length > 0 && <button type="button" className="btn sm" onClick={() => useApp.getState().mutate('Limpar recursos não usados', (p) => { for (const id of unusedIds) if (p.assets[id]) delete p.assets[id]; })}>{t('Remover todos os recursos sem uso')}</button>}
    <hr style={{ borderColor: 'var(--line)', margin: '8px 0' }} />
    {est && <div className="lbl">{t('Armazenamento do navegador:')} {bytesFmt(est.usage)}{est.quota ? ` / ${bytesFmt(est.quota)}` : ''}</div>}
    <button type="button" className="btn sm" style={{ marginTop: 4 }} onClick={() => { clearPreviewCache(); dispatchEvent(new CustomEvent('va-clear-cache')); refreshEst(); useApp.getState().toast(t('Cache de pré-visualização libertada; projetos intactos.'), 'ok'); }}><Ic n="reset" s={14} />{t('Libertar cache de pré-visualização')}</button>
    <small className="lbl" style={{ display: 'block', marginTop: 3 }}>{t('Só limpa memória temporária de renderização. Não apaga projetos nem assets guardados.')}</small>
  </div>;
}
