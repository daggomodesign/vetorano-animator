// Sequência de ações: a mesma tira no Creator Lab e no editor. Cada bloco tem a largura do seu tempo; a borda direita puxa-se.
import { useEffect, useRef, useState } from 'react';
import { useApp } from '../../core/store';
import { Ic } from '../../ui/Icons';
import { tLab as t } from '../../i18n';
import type { Clip, Recipe } from '../model';
import { ACTIONS, actionDef, clipLen, plan } from '../motion';
import { clipSecs, relay, withClip } from '../store';

export const secs = (v: number) => (Math.round(v * 100) / 100).toLocaleString('pt', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
const MIN = 0.3, MAX = 30, snap = (v: number) => Math.min(MAX, Math.max(MIN, Math.round(v * 20) / 20));
export interface SeqProps { r: Recipe; ci: number; fps: number; /** quadro atual, para o cursor */ onTick?: (cb: (f: number) => void) => () => void; pick: (i: number) => void; /** mudança definitiva */ edit: (f: (r: Recipe) => Recipe) => void; /** mudança em curso (arrasto); sem ela, só se grava no fim */ live?: (f: (r: Recipe) => Recipe) => void; end?: () => void; children?: React.ReactNode }
const swap = (r: Recipe, i: number, p: Partial<Clip>, fps: number) => relay(r, r.clips.map((c, j) => (j === i ? { ...c, ...p } : c)), fps);
export function Sequence({ r, ci, fps, onTick, pick, edit, live, end, children }: SeqProps) {
  const [draft, setDraft] = useState<number | null>(null), box = useRef<HTMLDivElement>(null), head = useRef<HTMLElement>(null), many = r.clips.length > 1, c = r.clips[ci], g = useRef<{ x: number; s: number; i: number; v: number } | null>(null), px = 34;
  const q = draft !== null && !live ? swap(r, ci, { secs: draft }, fps) : r, pl = plan(q, fps), total = pl.total, len = (x: Clip) => clipLen(x, fps), own = c && !!c.secs, cur = draft ?? (c ? clipSecs(c, fps) : 1);
  const wide = (x: Clip) => Math.max(56, (clipSecs(x, fps)) * px);
  // cursor: posição do quadro dentro do bloco correspondente
  useEffect(() => { if (!onTick) return; return onTick((f) => { const el = head.current, b = box.current; if (!el || !b) return; const l = q.clips; let i = l.length - 1; while (i && l[i].at > f) i--; const d = b.querySelector<HTMLElement>(`[data-i="${i}"]`); if (!d) return; const n = len(l[i]), u = Math.min(1, (f - l[i].at) / (Number.isFinite(n) ? n : clipSecs(l[i], fps) * fps)); el.style.transform = `translateX(${d.offsetLeft + d.offsetWidth * Math.max(0, u)}px)`; }); });
  useEffect(() => { const d = box.current?.querySelector<HTMLElement>(`[data-i="${ci}"]`), b = box.current; if (d && b && (d.offsetLeft < b.scrollLeft || d.offsetLeft + d.offsetWidth > b.scrollLeft + b.clientWidth)) b.scrollTo({ left: d.offsetLeft - 20, behavior: 'smooth' }); }, [ci, r.clips.length]);
  const setSecs = (i: number, v: number, done: boolean) => { v = snap(v); if (live) { live((z) => swap(z, i, { secs: v }, fps)); if (done) end?.(); return; } if (done) { setDraft(null); edit((z) => swap(z, i, { secs: v }, fps)); } else setDraft(v); };
  const grab = (e: React.PointerEvent, i: number) => { e.stopPropagation(); e.preventDefault(); pick(i); (e.currentTarget as Element).setPointerCapture(e.pointerId); g.current = { x: e.clientX, s: clipSecs(r.clips[i], fps), i, v: clipSecs(r.clips[i], fps) }; };
  const drag = (e: React.PointerEvent) => { const d = g.current; if (!d) return; d.v = snap(d.s + (e.clientX - d.x) / px); setSecs(d.i, d.v, false); }, drop = () => { const d = g.current; g.current = null; if (d) { if (Math.abs(d.v - d.s) > 0.001) setSecs(d.i, d.v, true); else setDraft(null); } };
  const menu = (e: React.MouseEvent, title: string, run: (id: (typeof ACTIONS)[number]['id']) => void) => { const b = e.currentTarget.getBoundingClientRect(); useApp.getState().set({ menu: { x: b.left, y: b.top, title, items: ACTIONS.map((a) => ({ label: t(a.n), icon: a.icon, hint: t(a.hint), run: () => run(a.id) })) } }); };
  const move = (d: 1 | -1) => { const j = ci + d; if (j < 0 || j >= r.clips.length) return; edit((z) => { const l = z.clips.map((x) => ({ ...x, pin: undefined })); [l[ci], l[j]] = [l[j], l[ci]]; return relay(z, l, fps); }); pick(j); };
  if (!c) return null; const a = actionDef(c.action);
  return <div className="labSeqBox">
    <div className="labSeq" ref={box} role="list" aria-label={t('Sequência')}>
      {q.clips.map((x, i) => <div key={x.id} data-i={i} role="listitem" className={i === ci ? 'on' : ''} style={{ width: many ? wide(x) : undefined }}><button type="button" onClick={() => pick(i)}><b>{t(actionDef(x.action).n)}</b><em>{Number.isFinite(len(x)) ? secs(clipSecs(x, fps)) + ' s' : '∞'}</em></button>{many && <button type="button" className="grip" tabIndex={-1} aria-label={t('Puxar para mudar a duração')} title={t('Puxar para mudar a duração')} onPointerDown={(e) => grab(e, i)} onPointerMove={drag} onPointerUp={drop} onPointerCancel={drop} />}</div>)}
      <button type="button" className="add" onClick={(e) => menu(e, t('Acrescentar ação'), (id) => { edit((z) => withClip(z, id, fps)); pick(r.clips.length); })}><Ic n="plus" s={16} />{t('Ação')}</button>
      {many && onTick && <i className="seqHead" ref={head} />}
    </div>
    {many && <>
      <div className="labDur"><span>{t('Duração')}</span><button type="button" className="st" aria-label={t('Encurtar')} onClick={() => setSecs(ci, cur - 0.25, true)}><Ic n="minus" s={17} /></button>
        <label className="num"><input key={c.id + cur} inputMode="decimal" defaultValue={secs(cur)} aria-label={t('Duração de {n}, em segundos', { n: t(a.n) })} onFocus={(e) => e.currentTarget.select()} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} onBlur={(e) => { const v = parseFloat(e.currentTarget.value.replace(',', '.')); if (Number.isFinite(v) && Math.abs(v - cur) > 0.004) setSecs(ci, v, true); else e.currentTarget.value = secs(cur); }} />s</label>
        <button type="button" className="st" aria-label={t('Alongar')} onClick={() => setSecs(ci, cur + 0.25, true)}><Ic n="plus" s={17} /></button>
        <button type="button" className="btn sm" disabled={!own} title={t('Voltar ao tempo próprio da ação')} onClick={() => edit((z) => swap(z, ci, { secs: undefined }, fps))}>{t('Auto')}</button><small className="labHint">{t('Total: {n} s', { n: secs(total / fps) })}</small></div>
      <div className="labRow wrap labSeqOpt"><button type="button" className={'btn sm ' + (r.loop ? 'pri' : '')} aria-pressed={!!r.loop} onClick={() => edit((z) => relay({ ...z, loop: !z.loop }, z.loop ? z.clips.map((x, i) => (i === z.clips.length - 1 && !x.secs ? { ...x, times: 0 } : x)) /* sem repetição, a última ação continua */ : z.clips, fps))}><Ic n="loop" s={15} />{t('Recomeçar no fim')}</button><button type="button" className="st" aria-label={t('Mover para antes')} disabled={!ci} onClick={() => move(-1)}><Ic n="left" s={17} /></button><button type="button" className="st" aria-label={t('Mover para depois')} disabled={ci === r.clips.length - 1} onClick={() => move(1)}><Ic n="right" s={17} /></button><button type="button" className="st" aria-label={t('Retirar da sequência')} onClick={() => { edit((z) => { const l = z.clips.filter((_, j) => j !== ci).map((x) => ({ ...x, pin: undefined })); if (l.length === 1) { l[0] = { ...l[0], secs: undefined, times: actionDef(l[0].action).stay ? 1 : 0 }; } return relay(z, l, fps); }); pick(Math.max(0, ci - 1)); }}><Ic n="trash" s={16} /></button>{children}</div>
    </>}
  </div>;
}
