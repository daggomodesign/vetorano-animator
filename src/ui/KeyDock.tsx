import { useEffect, useMemo, useState } from 'react';
import { docked, useApp, useUI } from '../core/store';
import { deleteKeys, moveKeys, objOf, setInterpKeys, setProp, shotOf, type KeySel } from '../core/ops';
import { pinned } from '../core/joints';
import { previewShot } from '../engine/scene';
import type { InterpT, Shot } from '../core/types';
import { INTERP_LIST, INTERP_META } from './tlModel';
import { Num } from './widgets';
import { Ic } from './Icons';
import { puppetActive } from './puppetFocus';
import { t } from '../i18n';

/** Todas as chaves reais no quadro f. */
export function keysOn(sh: Shot, f: number): KeySel[] {
  return Object.entries(sh.tracks).flatMap(([id, row]) => Object.entries(row).filter(([, tr]) => tr.k.some(k => k.f === f)).map(([prop]) => ({ id, prop, f })));
}
/** Abre a edição no palco: vai ao quadro, escolhe a peça e grava nessa chave tudo o que for mexido. */
export function startKeyEdit(keys: KeySel[]) {
  const s = useApp.getState(); if (!keys.length) return;
  // RC10: a edição de chave é um ecrã de edição; com a Marionete ligada fica em pausa, como o botão «Editar».
  if (puppetActive(s)) { s.set({ menu: null }); return s.toast(t('«Editar» fica pausado na Marionete. Saia da Marionete para abrir a edição.')); }
  const f = keys[0].f, ids = [...new Set(keys.filter(k => k.f === f).map(k => k.id))], objs = ids.filter(id => id !== 'camera');
  const kept = s.sel.filter(id => objs.includes(id));
  s.setFrame(f);
  s.set({
    playing: false, keySel: keys, menu: null, dialog: null, precision: false, viewMode: 'edit', keyEdit: { f },
    tool: !objs.length ? 'camera' : 'select', sel: kept.length ? kept : objs.length === 1 ? objs : [], panelOpen: docked() && s.panelOpen,
  });
}
const CURVE: Partial<Record<InterpT, string>> = { linear: 'M3 15L19 3', easeInOut: 'M3 15C12 15 10 3 19 3', easeIn: 'M3 15C13 15 17 10 19 3', easeOut: 'M3 15C5 8 9 3 19 3', hold: 'M3 15H18V3' };
const FIELDS: [string, string, number, number, string?][] = [['x', 'X', 1, 1], ['y', 'Y', 1, 1], ['rotation', 'Giro', 1, 1, '°'], ['scaleX', 'Larg.', 100, 1, '%'], ['scaleY', 'Alt.', 100, 1, '%'], ['opacity', 'Opac.', 100, 1, '%']];

export function KeyBadge() {
  const edit = useApp(s => s.keyEdit), any = useApp(s => s.sel.length > 0 || s.tool === 'camera');
  return edit && <div className="keyBadge" role="status"><b>◆ Q{edit.f + 1}</b>{t(any ? 'Mova, gire ou escale no palco' : 'Toque na peça que quer mudar')}</div>;
}

export default function KeyDock() {
  const s = useUI(), sh = s.shot(), f = s.keyEdit?.f ?? -1, fps = s.project!.fps;
  const [values, showValues] = useState(false);
  const all = useMemo(() => (f < 0 ? [] : keysOn(sh, f)), [sh, f]);
  // Navegar para outra chave continua a edição; sair para um quadro sem chave ou reproduzir termina.
  useEffect(() => {
    if (f < 0) return;
    if (s.playing) s.set({ keyEdit: null });
    else if (s.frame !== f) s.set({ keyEdit: keysOn(sh, s.frame).length ? { f: s.frame } : null });
  }, [s.frame, s.playing, f]);
  if (f < 0) return null;
  const cam = s.tool === 'camera', parts = [...new Set(all.map(k => k.id))].filter(id => id !== 'camera' && objOf(sh, id));
  const mine = all.filter(k => (cam ? k.id === 'camera' : s.sel.includes(k.id)));
  const id = cam ? 'camera' : s.sel[0], name = cam ? t('Câmara') : s.sel.length > 1 ? `${s.sel.length} ${t('objetos')}` : id ? objOf(sh, id)?.name : '';
  const scope = (mine.length ? mine : s.sel.length ? [] : all).filter((k) => !!sh.tracks[k.id]?.[k.prop]?.k.some((x) => x.f === f));
  const interps = new Set(scope.map((k) => sh.tracks[k.id]?.[k.prop]?.k.find((x) => x.f === f)?.i).filter(Boolean) as InterpT[]), interp = interps.size === 1 ? [...interps][0] : null;
  const frames = [...new Set((s.sel.length ? s.sel : Object.keys(sh.tracks)).flatMap(i => Object.values(sh.tracks[i] || {}).flatMap(tr => tr.k.map(k => k.f))))].sort((a, b) => a - b);
  const go = (n?: number) => { if (n !== undefined) { s.setFrame(n); s.set({ keyEdit: { f: n } }); } };
  const prev = [...frames].reverse().find(x => x < f), next = frames.find(x => x > f);
  const shift = (df: number) => {
    const to = f + df; if (!scope.length || to < 0 || to >= sh.dur) return;
    if (scope.some((k) => sh.tracks[k.id]?.[k.prop]?.k.some((x) => x.f === to))) return s.toast(t('Já existe uma chave nesse quadro.'));
    s.mutate('Mover chave', p => { moveKeys(shotOf(p, sh.id), scope, df); });
    s.set({ frame: to, keyEdit: { f: to }, keySel: scope.map(k => ({ ...k, f: to })) });
  };
  const r = !cam && id ? previewShot(sh, f, fps).byId.get(id) : null, p: any = r ? (r as any).raw ?? r.p : null;
  const live = (prop: string, v: any) => { s.live(pr => { for (const i of s.sel) setProp(shotOf(pr, sh.id), i, prop, v, f, true, s.settings.interp as InterpT); }); };
  const done = () => s.set({ keyEdit: null, keySel: [] });
  return <section className="keyDock" aria-label={t('Editar chave')}>
    <div className="keyDockHead">
      <button className="ib" aria-label={t('Ir à chave anterior')} disabled={prev === undefined} onClick={() => go(prev)}><Ic n="chevL" s={16} /></button>
      <b className="keyDockFrame">◆ Q{f + 1}</b>
      <button className="ib" aria-label={t('Ir à chave seguinte')} disabled={next === undefined} onClick={() => go(next)}><Ic n="chevR" s={16} /></button>
      <span className="keyDockName">{name || t('Escolha a peça')}{!!id && !mine.length && <small>{t('sem chave aqui: mexer cria uma')}</small>}</span>
      <button className="ib" aria-label={t('Apagar chave')} title={t('Apagar chave')} disabled={!scope.length} onClick={() => { s.mutate('Apagar chave', pr => deleteKeys(shotOf(pr, sh.id), scope)); s.toast(t('Chave apagada. Use Desfazer para recuperar.')); done(); }}><Ic n="trash" s={16} /></button>
      <button className="btn pri" onClick={done}>{t('Concluir')}</button>
    </div>
    <div className="keyDockTools">
      {parts.length > 1 && <select className="inp" aria-label={t('Peças com chave neste quadro')} value={parts.includes(id) && s.sel.length === 1 ? id : ''} onChange={e => e.target.value && s.set({ sel: [e.target.value], tool: 'select' })}>
        <option value="">{t('Peças com chave')} ({parts.length})</option>{parts.map(i => <option key={i} value={i}>{objOf(sh, i)!.name}</option>)}</select>}
      <div className="keyCurves" role="group" aria-label={t('Interpolação')}>{INTERP_LIST.filter(k => CURVE[k] || k === interp).map(k => <button key={k} aria-pressed={k === interp} aria-label={t(INTERP_META[k].label)} title={t(INTERP_META[k].label)} disabled={!scope.length} onClick={() => s.mutate('Interpolação', pr => setInterpKeys(shotOf(pr, sh.id), scope, k))}>
        {CURVE[k] ? <svg width="22" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={CURVE[k]} /></svg> : t(INTERP_META[k].label)}</button>)}</div>
      <div className="keyShift" role="group" aria-label={t('Mudar a chave de quadro')}><button aria-label={t('Um quadro antes')} disabled={!scope.length} onClick={() => shift(-1)}>−1</button><span>{t('Tempo')}</span><button aria-label={t('Um quadro depois')} disabled={!scope.length} onClick={() => shift(1)}>+1</button></div>
      {r && mine.some(k => k.prop === 'shape') && <button className="btn" onClick={() => s.set({ tool: 'node', sel: [id] })}><Ic n="node" s={15} />{t('Editar forma')}</button>}
      {p && <button className="btn" aria-expanded={values} onClick={() => showValues(!values)}>{t('Valores')}<Ic n={values ? 'chevD' : 'chevR'} s={13} /></button>}
    </div>
    {values && p && <div className="keyDockValues">
      {FIELDS.filter(([k]) => typeof p[k] === 'number' && !((k === 'x' || k === 'y') && id && pinned(sh, objOf(sh, id)))).map(([k, label, mul, step, unit]) => <Num key={k} label={t(label)} value={p[k] * mul} step={step} unit={unit} dec={1} anim={false} min={k === 'opacity' ? 0 : undefined} max={k === 'opacity' ? 100 : undefined} onChange={v => live(k, v / mul)} onCommit={() => s.end('Editar chave')} />)}
      {['fill', 'stroke'].filter(k => sh.tracks[id]?.[k] && /^#[0-9a-f]{6}$/i.test(p[k])).map(k => <label key={k} className="row lbl">{t(k === 'fill' ? 'Preenchimento' : 'Contorno')}<input type="color" value={p[k]} onChange={e => live(k, e.target.value)} onBlur={() => s.end('Editar chave')} /></label>)}
    </div>}
  </section>;
}
