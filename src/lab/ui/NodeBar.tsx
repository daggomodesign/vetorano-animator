// Barra de nós do Creator Lab: ocupa o lugar do painel enquanto se edita, para o desenho ficar com o ecrã.
import { useEffect, useMemo } from 'react';
import type { PathData } from '../../core/types';
import { applyNodeDragSym, applyNodeTypeSym, applyRemoveNodesSym, applySplitSegSym, pathAxis, type NodeSym } from '../../core/nodeSym';
import { Ic } from '../../ui/Icons';
import { tLab as t } from '../../i18n';
import { build, editKey } from '../build';
import { VIEWS } from '../model';
import { curveSeg, grab, isStraight, moveNodes, resetShape, saveShape, segCount, shapePath, straightSeg, subCount, twinOf } from '../nodes';
import { drawnView, useLab } from '../store';

const B = ({ icon, label, on, off, run, k }: { icon?: string; label: string; on?: boolean; off?: boolean; run: () => void; k?: string }) => <button type="button" className={'nb' + (on ? ' on' : '')} aria-pressed={on} disabled={off} title={label} data-k={k} onClick={run}>{icon ? <Ic n={icon} s={18} /> : null}<span>{label}</span></button>;
export function NodeBar() {
  const s = useLab(), v = drawnView(s.r, s.view), list = useMemo(() => build(s.r, [v]), [s.r, v]), o = s.sel ? list.find((q) => q.d.lk === s.sel) : undefined, p = shapePath(o, s.sub), sel = s.nodes.filter((i) => p && i < p.n.length), seg = p && s.seg && s.seg.i < segCount(p) ? s.seg : null, both = s.side === 'both', twin = o ? twinOf(o.d.lk, v) : null, subs = subCount(o), edited = !!o && !!(s.r.ed.layers[editKey(o)]?.path || s.r.ed.layers[editKey(o)]?.sub);
  const sym = s.nodeSym, nextSym: NodeSym = sym === 'none' ? 'x' : sym === 'x' ? 'y' : 'none';
  const put = (d: PathData) => o && s.edit((r) => saveShape(r, grab(r, v, o, s.sub, both), d));
  const type = (ty: 'c' | 's' | 'y') => { if (!p) return; put(applyNodeTypeSym(p, sel, ty, sym)); };
  const add = () => { if (!p) return; const c = segCount(p), at = seg ?? (sel.length ? { i: sel[0] < c ? sel[0] : sel[0] - 1, t: 0.5 } : null); if (!at) return; const res = applySplitSegSym(p, at.i, at.t, sym); put(res.pd); s.set({ nodes: res.sel, seg: null }); };
  const del = () => { if (!p || !sel.length) return; put(applyRemoveNodesSym(p, sel, sym)); s.set({ nodes: [], seg: null }); };
  const nudge = (dx: number, dy: number) => { if (!p || !sel.length) return; const moved = moveNodes(p, sel, dx, dy); put(sym !== 'none' ? applyNodeDragSym(moved, p, sel, sym, pathAxis(p, sym)) : moved); }, is = (ty: string) => sel.length > 0 && sel.every((i) => p!.n[i].t === ty), min = p?.closed ? 3 : 2, done = () => s.set({ tool: 'look', nodes: [], seg: null, sub: 0, many: false, nodeSym: 'none' });
  useEffect(() => {
    const f = (e: Event) => { const d = (e as CustomEvent).detail; if (d === 'add') add(); if (d === 'swap' && sel.length) type(is('c') ? 's' : 'c'); };
    const key = (e: KeyboardEvent) => { if ((e.target as HTMLElement).matches?.('input,textarea,select') || e.ctrlKey || e.metaKey) return; const z = e.shiftKey ? 5 : e.altKey ? 0.1 : 0.5, m: Record<string, [number, number]> = { ArrowLeft: [-z, 0], ArrowRight: [z, 0], ArrowUp: [0, -z], ArrowDown: [0, z] }; if (m[e.key] && sel.length) { e.preventDefault(); nudge(...m[e.key]); } else if ((e.key === 'Delete' || e.key === 'Backspace') && sel.length && p && p.n.length - sel.length >= min) { e.preventDefault(); del(); } else if (e.key === 'Escape') { if (sel.length || seg) s.set({ nodes: [], seg: null }); else done(); } };
    addEventListener('lab-node', f); addEventListener('keydown', key); return () => { removeEventListener('lab-node', f); removeEventListener('keydown', key); };
  });
  return <section className="labPane nodes" role="toolbar" aria-label={t('Editar nós')}>
    <header><div className="nm"><b>{o ? t(o.name) : t('Editar nós')}</b><small>{!p ? t('Toque numa forma do desenho.') : seg ? t('Linha escolhida: arraste para a curvar.') : sel.length ? (sel.length === 1 ? t('1 nó') : t('{n} nós', { n: sel.length })) : t('{n} nós · dois dedos ampliam', { n: p.n.length })}</small></div>
      {subs > 0 && <button type="button" className="btn sm" onClick={() => s.set({ sub: (s.sub + 1) % (subs + 1), nodes: [], seg: null })}><Ic n="swap" s={15} />{s.sub ? t('Traço {n}', { n: s.sub }) : t('Contorno')}</button>}
      <button type="button" className="btn pri" onClick={done}>{t('Concluir')}</button></header>
    <div className="nbRow">
      <B k="corner" icon="polygon" label={t('Canto')} on={is('c')} off={!sel.length} run={() => type('c')} /><B k="smooth" icon="curve" label={t('Suave')} on={is('s')} off={!sel.length} run={() => type('s')} /><B k="sym" icon="mirror" label={t('Simétrico')} on={is('y')} off={!sel.length} run={() => type('y')} /><i />
      <B k="add" icon="plus" label={t('Nó')} off={!p || (!seg && !sel.length)} run={add} /><B k="del" icon="trash" label={t('Apagar')} off={!p || !sel.length || p.n.length - sel.length < min} run={del} />
      <B k="seg" icon={p && seg && !isStraight(p, seg.i) ? 'straight' : 'route'} label={p && seg && !isStraight(p, seg.i) ? t('Reta') : t('Curva')} off={!p || !seg} run={() => p && seg && put(isStraight(p, seg.i) ? curveSeg(p, seg.i) : straightSeg(p, seg.i))} /><i />
      <B k="many" icon="marquee" label={t('Vários')} on={s.many} off={!p} run={() => s.set({ many: !s.many })} /><B k="all" icon="select" label={t('Todos')} off={!p} run={() => p && s.set({ nodes: p.n.map((_, i) => i), seg: null })} />
      {twin && <B k="both" icon="flipH" label={t('Dois lados')} on={both} run={() => s.set({ side: both ? (/[a-z]L(\.|$)/.test(s.sel ?? '') ? 'L' : 'R') : 'both' })} />}
      <B k="axisSym" icon={sym === 'y' ? 'flipV' : 'mirror'} label={sym === 'x' ? t('Espelho ↔') : sym === 'y' ? t('Espelho ↕') : t('Espelho')} on={sym !== 'none'} off={!p} run={() => s.set({ nodeSym: nextSym })} /><i />
      <B k="left" icon="left" label={t('Esquerda')} off={!sel.length} run={() => nudge(-0.5, 0)} /><B k="up" icon="up" label={t('Cima')} off={!sel.length} run={() => nudge(0, -0.5)} /><B k="down" icon="down" label={t('Baixo')} off={!sel.length} run={() => nudge(0, 0.5)} /><B k="right" icon="right" label={t('Direita')} off={!sel.length} run={() => nudge(0.5, 0)} /><i />
      <B k="reset" icon="reset" label={t('Repor')} off={!edited} run={() => { if (o) s.edit((r) => resetShape(r, o, v, both)); s.set({ nodes: [], seg: null }); }} />
    </div>
    <p className="labHint">{t('Só muda o ângulo {n}. Os outros ficam como estão.', { n: t(VIEWS[v].n) })}</p>
  </section>;
}
