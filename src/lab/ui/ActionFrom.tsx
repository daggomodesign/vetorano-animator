// Folha «A partir do quadro»: escolhe-se o quadro e a ação, vê-se o resultado em miniatura e só depois se aplica.
// Fica por baixo do palco, como a sequência: o desenho e a timeline continuam à vista e a funcionar.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Shot } from '../../core/types';
import { isDrawSafe, useApp, useUI } from '../../core/store';
import { objOf } from '../../core/ops';
import { contentSVG } from '../../engine/render';
import { evalShot } from '../../engine/scene';
import { Ic } from '../../ui/Icons';
import { IBtn } from '../../ui/widgets';
import { tLab as t } from '../../i18n';
import { actionFrom, type FromPlan, type Until } from '../from';
import { GEN, type ActionId, type Recipe } from '../model';
import { ACTIONS, actionDef, plan } from '../motion';
import { labShot } from '../store';
import { absorb, recipeOf } from '../sync';
import { applyAction, target, viewAt } from './LabBar';
import { secs } from './Sequence';

/** Valor que só muda quando a pessoa para de mexer: arrastar a timeline não refaz a miniatura a cada quadro. */
function useSettled<T>(v: T, ms = 170): T { const [x, setX] = useState(v); useEffect(() => { const id = setTimeout(() => setX(v), ms); return () => clearTimeout(id); }, [v, ms]); return x; }

/** O próprio personagem, com os seus retoques, a fazer a ação nova. Só o ângulo que está à vista, e calculado depois do toque:
 *  num telemóvel lento, a escolha acende logo e a miniatura chega a seguir. */
function Trial({ shot, rootId, action, at, until, fps }: { shot: Shot; rootId: string; action: ActionId; at: number; until: Until; fps: number }) {
  const svg = useRef<SVGSVGElement>(null), own = useRef<{ shot: Shot; r: Recipe } | null>(null), [trial, setTrial] = useState<{ sh: Shot; p: FromPlan } | null>(null), flip = (objOf(shot, rootId)?.p.scaleX ?? 1) < 0;
  useEffect(() => {
    const id = setTimeout(() => {
      try { if (own.current?.shot !== shot) own.current = { shot, r: absorb(shot, rootId, fps) }; const p = actionFrom(own.current!.r, action, at, until, fps); setTrial({ p, sh: labShot(p.next, viewAt(shot, rootId, at, fps), fps, true) }); } catch { setTrial(null); }
    }, 40); return () => clearTimeout(id);
  }, [shot, rootId, action, at, until, fps]);
  useEffect(() => {
    if (!trial) return; const { sh, p } = trial, cycle = Math.round((actionDef(p.clip.action).dur * fps) / 24), lead = p.start ? Math.min(p.start, Math.round(fps * 0.5)) : 0, from = p.start - lead, to = Math.min(p.end ?? Infinity, p.settled + Math.max(cycle, fps)), n = Math.max(2, to - from), still = matchMedia('(prefers-reduced-motion: reduce)').matches; let raf = 0, last = -1; const t0 = performance.now();
    const draw = (f: number) => { const el = svg.current; if (!el) return; el.innerHTML = contentSVG(evalShot(sh, f, fps, true), { W: 184, H: 326, quality: 'balanced', pre: 'af_' }); el.dataset.new = f >= p.start ? '1' : ''; };
    if (still) { draw(p.settled + Math.round(cycle / 3)); return; }
    const tick = (now: number) => { const f = from + (Math.floor(((now - t0) / 1000) * fps) % n); if (f !== last) { last = f; draw(f); } raf = requestAnimationFrame(tick); }; raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf);
  }, [trial, fps]);
  return <svg ref={svg} className="afTrial" viewBox="-92 -312 184 326" style={flip ? { transform: 'scaleX(-1)' } : undefined} role="img" aria-label={t('Pré-visualização de «{n}»', { n: t(actionDef(action).n) })} preserveAspectRatio="xMidYMax meet" />;
}
/** Sequência depois de aplicar, à escala do plano: o que fica, o que é novo e onde começa. */
function Strip({ r, id, dur, fps }: { r: Recipe; id: string; dur: number; fps: number }) {
  const segs = plan(r, fps).segs.filter((x) => x.at < dur), pc = (f: number) => (Math.max(0, Math.min(dur, f)) / dur) * 100;
  return <div className="afStrip" aria-hidden="true">{segs.map((x, i) => { const end = segs[i + 1]?.at ?? dur; return <i key={i} data-new={x.c.id === id || undefined} data-gap={x.ci < 0 || undefined} style={{ left: pc(x.at) + '%', width: pc(end) - pc(x.at) + '%' }}><span>{x.ci < 0 ? '' : t(x.a.n)}</span></i>; })}</div>;
}
export default function ActionFrom() {
  const s = useUI(), sh = s.shot(), fps = s.project!.fps, root = target(sh, s.sel)?.root ?? null, lab = root?.d.lab, r = useMemo(() => (root ? recipeOf(root) : null), [lab]), [pick, setPick] = useState<ActionId | null>(null), [until, setUntil] = useState<Until>('keep');
  const close = () => s.set({ sheet: null }), at = s.frame, calm = useSettled(at), list = useRef<HTMLDivElement>(null), drawing = isDrawSafe(s);
  const now = r && [...r.clips].sort((a, b) => a.at - b.at).filter((c) => c.at <= at).pop(), action = pick ?? (now?.action === 'wave' ? 'happy' : 'wave');
  useEffect(() => { const l = list.current, b = l?.querySelector<HTMLElement>('[aria-checked=true]'); if (l && b) l.scrollLeft = b.offsetLeft - l.offsetLeft - (l.clientWidth - b.offsetWidth) / 2; }, []); // só de lado: a explicação fica à vista
  if (!root || !r) return <section className="labSeqPanel actFrom"><header><b>{t('Ação a partir do quadro')}</b><span className="flex1" /><IBtn icon="close" sm label={t('Fechar')} onClick={close} /></header><p className="labHint">{t('Este plano não tem personagens do Creator Lab.')}</p></section>;
  const p = actionFrom(r, action, at, until, fps), nm = (id: ActionId) => t(actionDef(id).n), go = (f: number) => { s.set({ playing: false }); s.setFrame(Math.max(0, Math.min(sh.dur - 1, f))); }, F = p.start + 1, names = p.later.map((c) => `«${nm(c.action)}» (${c.at + 1})`).join(', ');
  // um personagem de uma versão anterior passa inteiro para o desenho e os movimentos novos: não se diz que «não muda»
  const old = (lab.g ?? 0) < GEN, same = old ? null : <em>{t('não muda')}</em>;
  const apply = () => { if (drawing) return; applyAction(root.id, action, at, until); close(); };
  return <section className="labSeqPanel actFrom" aria-label={t('Ação a partir do quadro')}>
    <header><Ic n="play" s={16} /><b><span className="afLong">{t('Ação a partir do quadro')}</span><span className="afShort">{t('A partir do quadro')}</span></b>
      <div className="afStep" role="group" aria-label={t('Quadro onde a ação começa')}><button type="button" aria-label={t('Um quadro antes')} disabled={at <= 0} onClick={() => go(at - 1)}>−</button><input className="inp" inputMode="numeric" aria-label={t('Quadro onde a ação começa')} key={at} defaultValue={at + 1} onFocus={(e) => e.target.select()} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} onBlur={(e) => { const v = parseInt(e.target.value); if (Number.isFinite(v)) go(v - 1); }} /><button type="button" aria-label={t('Um quadro depois')} disabled={at >= sh.dur - 1} onClick={() => go(at + 1)}>+</button></div>
      <span className="flex1" /><IBtn icon="close" sm label={t('Fechar')} onClick={close} /></header>
    <div className="afBody">
      <div className="afInfo"><Trial shot={sh} rootId={root.id} action={action} at={calm} until={until} fps={fps} />
        <div className="afSay" aria-live="polite">
          <p>{p.start ? <>{t('Até ao quadro {f}', { f: F - 1 })}: <b>{p.before ? `«${nm(p.before.action)}»` : t('Pausa')}</b> {same}</> : <>{t('Desde o início do plano')}{p.swapped && <>: {t('troca')} <b>«{nm(p.swapped.action)}»</b></>}</>}</p>
          <p className="afNew">{p.end ? t('Do quadro {a} ao {b}', { a: F, b: p.end }) : t('Do quadro {a} até ao fim', { a: F })}: <b>«{nm(action)}»</b>{p.settled > p.start && <small>{t('passagem suave até ao quadro {f} ({s} s)', { f: p.settled + 1, s: secs((p.settled - p.start) / fps) })}</small>}</p>
          {p.later.length > 0 && <p>{until === 'keep' ? <>{t('Depois')}: {names} {same}</> : <>{t('Sai da sequência')}: <b className="afOut">{names}</b></>}</p>}
          {old && <small className="afNote">{t('Personagem de versão anterior: passa para os movimentos novos. Os seus retoques ficam.')}</small>}
          <Strip r={p.next} id={p.clip.id} dur={sh.dur} fps={fps} />
        </div></div>
      {p.later.length > 0 && <div className="labSeg afUntil" role="radiogroup" aria-label={t('Até onde vai a ação')}>{([['keep', 'Até à próxima ação'], ['rest', 'Até ao fim do plano']] as const).map(([k, n]) => <button key={k} type="button" role="radio" aria-checked={until === k} className={until === k ? 'on' : ''} onClick={() => setUntil(k)}>{t(n)}</button>)}</div>}
      <div className="afList" ref={list} role="radiogroup" aria-label={t('Ações')}>{ACTIONS.map((a) => <button key={a.id} type="button" role="radio" aria-checked={a.id === action} title={t(a.hint)} onClick={() => setPick(a.id)} onDoubleClick={apply}><Ic n={a.icon} s={18} /><span>{t(a.n)}</span></button>)}</div>
    </div>
    <footer>{drawing ? <small className="labHint">{t('As ações aplicam-se no modo Animação.')}</small> : null}<button type="button" className="btn pri" disabled={drawing} onClick={apply}><Ic n="check2" s={16} />{t('Aplicar «{n}» a partir do quadro {f}', { n: nm(action), f: F })}</button></footer>
  </section>;
}
/** Abre a folha com a reprodução parada: o quadro que se vê é o quadro onde a ação começa. */
export const openActionFrom = () => { const s = useApp.getState(); s.set({ sheet: 'from', panelOpen: false, playing: false, menu: null, ...(innerWidth < 900 && s.bottom === 'detail' ? { bottom: 'compact' as const } : {}) }); };
