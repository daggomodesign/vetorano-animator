import { useEffect, useMemo, useRef, useState } from 'react';
import { useUI } from '../core/store';
import { deleteObjs, duplicateObjs, groupAny, holdsLayers, objOf, placeLayer, placeProblem, reorder, shotOf, topLevel, ungroup } from '../core/ops';
import { objToGroup, tidyNames, tidyShot, toGroupProblem } from '../core/layers';
import { linked } from '../core/joints';
import { descendants, newObj } from '../engine/scene';
import type { Obj, Shot } from '../core/types';
import { askName } from './naming';
import { Ic } from './Icons';
import { t } from '../i18n';

const ICON: Record<string, string> = { group: 'folder', rect: 'rect', ellipse: 'ellipse', polygon: 'polygon', star: 'star', path: 'pen', text: 'text', image: 'film', bone: 'bone', ctrl: 'ctrl', face: 'face' };
type Row = { o: Obj; depth: number; kids: number; open: boolean };
type Drop = { kind: 'into' | 'gap'; parent: string | null; before: string | null; gap: number; depth: number; problem: string };
const memo = { shot: '', open: new Set<string>() };

function pathOfLayer(sh: Shot, id: string | undefined, index?: Map<string, Obj>) { const out: Obj[] = [], get = (x: string) => (index ? index.get(x) : objOf(sh, x)); for (let o = id ? get(id) : undefined; o; o = o.parent ? get(o.parent) : undefined) out.unshift(o); return out; }

const Act = ({ icon, label, run, off, danger, on }: { icon: string; label: string; run: () => void; off?: boolean; danger?: boolean; on?: boolean }) => <button className={danger ? 'danger' : undefined} disabled={off} aria-pressed={on} onClick={run}><Ic n={icon} s={18} /><span>{t(label)}</span></button>;

export default function LayersPanel() {
  const S = useUI(), sh = shotOf(S.project!, S.shotId), fps = S.project!.fps, holds = (o: Obj) => holdsLayers(sh, o);
  if (memo.shot !== sh.id) { memo.shot = sh.id; memo.open = new Set(); }
  const [open, setOpenState] = useState(memo.open), [multi, setMulti] = useState(false), [picking, setPicking] = useState(false), [query, setQuery] = useState<string | null>(null), [tall, setTall] = useState(false);
  const [drag, setDrag] = useState<{ ids: string[]; x: number; y: number; drop: Drop | null } | null>(null);
  const list = useRef<HTMLDivElement>(null), press = useRef<{ id: string; x: number; y: number; pid: number; timer: number; live: boolean; grip: boolean; moved: boolean } | null>(null), lastTap = useRef({ id: '', at: 0 }), auto = useRef(0);
  const setOpen = (fn: (s: Set<string>) => void) => { const n = new Set(memo.open); fn(n); memo.open = n; setOpenState(n); };
  const act = <T,>(label: string, fn: (s: Shot) => T): T | undefined => { let out: T | undefined; S.mutate(label, p => { out = fn(shotOf(p, S.shotId)); }); return out; };

  const tree = useMemo(() => { const m = new Map<string | null, Obj[]>(); for (const o of sh.objects) { const l = m.get(o.parent); l ? l.push(o) : m.set(o.parent, [o]); } for (const l of m.values()) l.reverse(); return m; }, [sh.objects]);
  const index = useMemo(() => new Map(sh.objects.map(o => [o.id, o])), [sh.objects]);
  const q = query?.trim().toLowerCase() ?? '';
  const rows = useMemo(() => {
    const out: Row[] = [], rig = S.showRig || S.mode === 'rig';
    const visible = (o: Obj): boolean => rig || !!o.d.joint || (o.type !== 'bone' && o.type !== 'ctrl') || (tree.get(o.id) ?? []).some(visible);
    const walk = (parent: string | null, depth: number) => { for (const o of tree.get(parent) ?? []) {
      if (!visible(o)) continue; const kids = (tree.get(o.id) ?? []).filter(visible).length;
      if (picking && !holds(o)) continue;
      if (q) { if (o.name.toLowerCase().includes(q)) out.push({ o, depth: 0, kids, open: false }); walk(o.id, 0); continue; }
      const isOpen = kids > 0 && open.has(o.id); out.push({ o, depth, kids, open: isOpen }); if (isOpen) walk(o.id, depth + 1);
    } };
    walk(null, 0); return out;
  }, [tree, open, S.showRig, S.mode, q, picking]);

  const sel = S.sel.filter(id => objOf(sh, id)), one = sel.length === 1 ? objOf(sh, sel[0]) : undefined, crumbs = pathOfLayer(sh, sel[0]), inside = new Set(crumbs.slice(0, -1).map(o => o.id));
  // Selecionou no palco? A lista abre o caminho até à camada e mostra-a.
  useEffect(() => {
    if (!sel.length || drag) return;
    const need = crumbs.slice(0, -1).filter(o => !memo.open.has(o.id)); if (need.length) setOpen(s => need.forEach(o => s.add(o.id)));
    const id = setTimeout(() => list.current?.querySelector(`[data-layer="${CSS.escape(sel[0])}"]`)?.scrollIntoView({ block: 'nearest' }), 30);
    return () => clearTimeout(id);
  }, [sel[0], crumbs.map(o => o.id).join()]);
  // Durante o arrasto o dedo não pode deslocar a lista.
  useEffect(() => { const el = list.current!; const f = (e: TouchEvent) => { if (press.current?.live) e.preventDefault(); }; el.addEventListener('touchmove', f, { passive: false }); return () => el.removeEventListener('touchmove', f); }, []);
  useEffect(() => () => { clearTimeout(press.current?.timer); cancelAnimationFrame(auto.current); }, []);

  const rename = async (o: Obj) => { if (document.querySelector('.nameDialog')) return; const n = await askName(t('Nome da camada'), o.name); if (n && n !== o.name) act('Renomear', s => { objOf(s, o.id)!.name = n; }); };
  const flag = (ids: string[], key: 'visible' | 'locked' | 'solo', label: string) => { const v = !objOf(sh, ids[0])?.[key]; act(label, s => { for (const id of ids) (objOf(s, id) as any)[key] = v; }); };
  const move = (ids: string[], parent: string | null, before: string | null) => {
    const order = topLevel(sh, ids).sort((a, b) => sh.objects.findIndex(o => o.id === a) - sh.objects.findIndex(o => o.id === b));
    const problem = order.map(id => placeProblem(sh, id, parent)).find(Boolean); if (problem) { S.toast(t(problem), 'err'); return false; }
    let fail = ''; act('Mover camada', s => { for (const id of order) fail = placeLayer(s, fps, S.frame, id, parent, before === id ? null : before) || fail; });
    if (fail) { S.toast(t(fail), 'err'); return false; }
    if (parent) setOpen(s => { for (const o of pathOfLayer(sh, parent)) s.add(o.id); });
    return true;
  };
  /** Só a lista muda: ordem da fila e nomes. A pintura, o rig e as chaves ficam iguais. */
  const organise = () => { let n = 0, moved = false; act('Organizar camadas', s => { moved = tidyShot(s); n = tidyNames(s).length; }); S.toast(n || moved ? t('Camadas organizadas: {n} nomes distinguidos. O desenho e a animação não mudaram.', { n }) : t('As camadas já estão organizadas.'), 'ok'); };
  const leave = () => { // sai um nível e fica logo por cima do grupo de onde saiu
    const parent = one?.parent ? objOf(sh, one.parent) : sel[0] ? objOf(sh, objOf(sh, sel[0])!.parent ?? '') : null; if (!parent) return;
    const sib = sh.objects.filter(o => o.parent === parent.parent), above = sib[sib.indexOf(parent) + 1];
    if (move(sel, parent.parent, above?.id ?? null)) S.toast(parent.parent ? t('Agora está em «{n}»', { n: objOf(sh, parent.parent)!.name }) : t('Agora está fora de grupos'), 'ok');
  };

  // ───────── arrastar ─────────
  const locate = (x: number, y: number, ids: string[]): Drop | null => {
    const el = list.current!, els = [...el.querySelectorAll<HTMLElement>('[data-layer]')]; if (!els.length) return null;
    const b = el.getBoundingClientRect(), indent = parseFloat(getComputedStyle(el).getPropertyValue('--lx-indent')) || 16;
    let i = els.findIndex(e => y < e.getBoundingClientRect().bottom); if (i < 0) i = els.length - 1;
    const r = els[i].getBoundingClientRect(), frac = (y - r.top) / r.height, row = rows[i], problem = (parent: string | null) => ids.map(id => placeProblem(sh, id, parent)).find(Boolean) ?? '';
    if (row && holds(row.o) && frac > .24 && frac < .76 && !ids.includes(row.o.id)) return { kind: 'into', parent: row.o.id, before: null, gap: i, depth: row.depth + 1, problem: problem(row.o.id) };
    const gap = frac < .5 ? i : i + 1, up = rows[gap - 1], down = rows[gap]; if (!up) return { kind: 'gap', parent: null, before: null, gap, depth: 0, problem: problem(null) };
    const max = up.open ? up.depth + 1 : up.depth, min = up.open ? max : Math.min(down?.depth ?? 0, max), depth = Math.max(min, Math.min(max, Math.round((x - b.left - 34) / indent)));
    if (up.open) return { kind: 'gap', parent: up.o.id, before: null, gap, depth, problem: problem(up.o.id) };
    let above = up.o, d = up.depth; while (d > depth) { above = objOf(sh, above.parent!)!; d--; }
    return { kind: 'gap', parent: above.parent, before: above.id, gap, depth, problem: problem(above.parent) };
  };
  const track = (x: number, y: number) => setDrag(d => d && { ...d, x, y, drop: locate(x, y, d.ids) });
  const begin = (id: string, x: number, y: number) => {
    const p = press.current; if (!p || q || picking) return; if (objOf(sh, id)?.locked) { S.toast(t('Desbloqueie a camada para a mover.'), 'err'); return; }
    p.live = true; navigator.vibrate?.(12); const ids = sel.includes(id) ? topLevel(sh, sel) : [id]; if (!sel.includes(id)) S.select([id]);
    setDrag({ ids, x, y, drop: null });
    const roll = () => { const el = list.current, c = press.current; if (!el || !c?.live) return; const b = el.getBoundingClientRect(), v = c.y > b.bottom - 34 ? 5 : c.y < b.top + 34 ? -5 : 0; if (v) { el.scrollTop += v; track(c.x, c.y); } auto.current = requestAnimationFrame(roll); };
    auto.current = requestAnimationFrame(roll);
  };
  const down = (e: React.PointerEvent, id: string, grip: boolean) => {
    if (e.button !== 0 || (!grip && (e.target as HTMLElement).closest('button'))) return;
    const { clientX: x, clientY: y, pointerId: pid } = e; clearTimeout(press.current?.timer);
    press.current = { id, x, y, pid, live: false, grip, moved: false, timer: grip || e.pointerType === 'mouse' ? 0 : window.setTimeout(() => { if (press.current?.id === id && !press.current.moved) begin(id, x, y); }, 340) };
    e.currentTarget.setPointerCapture(pid);
  };
  const motion = (e: React.PointerEvent) => {
    const p = press.current; if (!p || p.pid !== e.pointerId) return; const d = Math.hypot(e.clientX - p.x, e.clientY - p.y);
    if (!p.live) { if (d < 6) return; p.moved = true; clearTimeout(p.timer); if (p.grip || e.pointerType === 'mouse') begin(p.id, e.clientX, e.clientY); if (!p.live) return; }
    p.x = e.clientX; p.y = e.clientY; track(e.clientX, e.clientY);
  };
  const finish = (e: React.PointerEvent, cancel = false) => {
    const p = press.current; if (!p || p.pid !== e.pointerId) return; clearTimeout(p.timer); cancelAnimationFrame(auto.current); press.current = null;
    if (p.live) { const d = drag?.drop; setDrag(null); if (!cancel && d) { if (d.problem) S.toast(t(d.problem), 'err'); else if (!drag!.ids.includes(d.before ?? '')) move(drag!.ids, d.parent, d.before); } return; }
    if (cancel || p.moved || p.grip) return;
    if (picking) { if (holds(objOf(sh, p.id)!)) { if (move(sel, p.id, null)) setPicking(false); } return; }
    const at = performance.now(), twice = lastTap.current.id === p.id && at - lastTap.current.at < 360; lastTap.current = { id: twice ? '' : p.id, at };
    if (twice && !multi) { void rename(objOf(sh, p.id)!); return; }
    if (multi || e.ctrlKey || e.metaKey) S.set({ sel: sel.includes(p.id) ? sel.filter(i => i !== p.id) : [...sel, p.id], nodeSel: [] });
    else if (e.shiftKey && sel.length) { const a = rows.findIndex(r => r.o.id === sel[0]), b = rows.findIndex(r => r.o.id === p.id); S.select(rows.slice(Math.min(a, b), Math.max(a, b) + 1).map(r => r.o.id)); }
    else S.select([p.id]);
  };

  const drop = drag?.drop, dropName = drop?.parent ? objOf(sh, drop.parent)?.name ?? '' : '';
  const canLeave = sel.length > 0 && !!objOf(sh, sel[0])?.parent, groups = sel.filter(id => objOf(sh, id)?.type === 'group');
  return <div className="lx" data-tall={tall || undefined} data-dragging={!!drag || undefined}>
    <header className="lx-top">
      {picking ? <><b className="lx-pick">{t('Pôr em qual grupo?')}</b><button className="btn sm" onClick={() => { const g = act('Agrupar', s => groupAny(s, fps, S.frame, sel)); setPicking(false); g ? S.set({ sel: [g] }) : S.toast(t('Não foi possível agrupar estas camadas.'), 'err'); }}><Ic n="plus" s={14} />{t('Grupo novo')}</button><button className="ib sm" aria-label={t('Cancelar')} onClick={() => setPicking(false)}><Ic n="close" s={16} /></button></>
        : query !== null ? <><label className="lx-search"><Ic n="search" s={15} /><input autoFocus value={query} onChange={e => setQuery(e.target.value)} placeholder={t('Procurar camada')} aria-label={t('Procurar camada')} /></label><button className="ib sm" aria-label={t('Fechar pesquisa')} onClick={() => setQuery(null)}><Ic n="close" s={16} /></button></>
          : <><span className="lx-here" aria-hidden="true"><Ic n="layers" s={17} /></span><nav className="lx-path" aria-label={t('Onde está a seleção')}><button onClick={() => S.set({ sel: [], focus: null })}>{t('Plano')}</button>{sel.length > 1 ? <span>{sel.length} {t('selecionadas')}</span> : crumbs.map((o, i) => <span key={o.id}><i>›</i><button aria-current={i === crumbs.length - 1 || undefined} onClick={() => S.select([o.id])}>{o.name}</button></span>)}</nav>
            <button className="ib sm" aria-label={t('Procurar camada')} title={t('Procurar camada')} onClick={() => setQuery('')}><Ic n="search" s={16} /></button>
            <button className="ib sm" aria-label={t('Selecionar várias')} title={t('Selecionar várias')} aria-pressed={multi} onClick={() => setMulti(!multi)}><Ic n="check2" s={16} /></button>
            <button className="ib sm" aria-label={t('Organizar camadas')} title={t('Organizar camadas: junta as peças às suas bases e distingue nomes repetidos')} onClick={organise}><Ic n="simplify" s={16} /></button>
            <button className="ib sm" aria-label={t('Novo grupo')} title={t('Novo grupo')} onClick={() => { const g = newObj('group', t('Grupo'), {}, {}, null); act('Novo grupo', s => { s.objects.push(g); }); S.set({ sel: [g.id] }); }}><Ic n="plus" s={17} /></button>
            <button className="ib sm lx-size" aria-label={t(tall ? 'Diminuir painel' : 'Aumentar painel')} aria-pressed={tall} onClick={() => setTall(!tall)} title={t(tall ? 'Diminuir painel' : 'Aumentar painel')}><Ic n={tall ? 'shorter' : 'taller'} s={17} /></button></>}
      <button className="ib sm lx-close" aria-label={t('Fechar painel')} title={t('Fechar painel')} onClick={() => S.set({ panelOpen: false })}><Ic n="close" s={18} /></button>
    </header>
    <div className="lx-list" ref={list} role="tree" aria-label={t('Camadas')} aria-multiselectable="true">
      {picking && canLeave && <button className="lx-root" onClick={() => { if (move(sel, null, null)) setPicking(false); }}><Ic n="exitGroup" s={17} />{t('Fora de grupos')}</button>}
      {rows.map(({ o, depth, kids, open: isOpen }, i) => {
        const on = sel.includes(o.id), fill = typeof o.p.fill === 'string' && o.p.fill.startsWith('#') && o.d.paint?.k !== 'none' ? o.p.fill : typeof o.p.stroke === 'string' && o.p.strokeWidth > 0 ? o.p.stroke : '', container = kids > 0 || o.type === 'group', dead = drag?.ids.some(id => id === o.id || descendants(sh, id).some(d => d.id === o.id)) || (picking && sel.some(id => placeProblem(sh, id, o.id)));
        return <div key={o.id} data-layer={o.id} role="treeitem" aria-level={depth + 1} aria-selected={on} aria-expanded={kids ? isOpen : undefined} tabIndex={on || (!sel.length && !i) ? 0 : -1} className="lx-row" data-group={container || undefined} data-inside={inside.has(o.id) || undefined} data-hidden={!o.visible || undefined} data-dead={dead || undefined} data-drop={drop?.kind === 'into' && drop.parent === o.id ? (drop.problem ? 'no' : 'yes') : undefined} style={{ ['--d' as string]: depth }}
          title={pathOfLayer(sh, o.id, index).map(x => x.name).join(' › ') + (o.d.back && linked(sh, o) ? ' — ' + t(o.d.back === 'all' ? 'pintada atrás da figura inteira' : 'pintada atrás de «{n}»', { n: index.get(o.parent!)?.name ?? '' }) : '')} onPointerDown={e => down(e, o.id, false)} onPointerMove={motion} onPointerUp={finish} onPointerCancel={e => finish(e, true)} onContextMenu={e => e.preventDefault()}
          onKeyDown={e => { if (e.target !== e.currentTarget) return; if (e.key === 'F2') { e.preventDefault(); void rename(o); } else if (e.key === 'Enter') S.select([o.id]); else if (e.key === 'ArrowRight' && kids) { e.stopPropagation(); setOpen(s => s.add(o.id)); } else if (e.key === 'ArrowLeft') { e.stopPropagation(); setOpen(s => s.delete(o.id)); } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const n = rows[i + (e.key === 'ArrowDown' ? 1 : -1)]; if (n) { S.select([n.o.id]); setTimeout(() => list.current?.querySelector<HTMLElement>(`[data-layer="${CSS.escape(n.o.id)}"]`)?.focus(), 40); } } }}>
          <span className="lx-rails" aria-hidden="true">{Array.from({ length: depth }, (_, k) => <i key={k} />)}</span>
          {kids ? <button className="lx-open" aria-label={t(isOpen ? 'Recolher' : 'Abrir') + ' ' + o.name} onClick={() => setOpen(s => { s.has(o.id) ? s.delete(o.id) : s.add(o.id); })}><Ic n={isOpen ? 'chevD' : 'chevR'} s={15} /></button> : <span className="lx-open" />}
          {multi ? <span className="lx-check" data-on={on || undefined}>{on && <Ic n="check2" s={14} />}</span> : <span className="lx-chip" style={container || !fill ? undefined : { background: fill }}><Ic n={o.d.joint ? (o.d.joint.mode === 'pin' ? 'unite' : 'joint') : ICON[o.type] ?? 'rect'} s={14} /></span>}
          <span className="lx-name">{o.name}{container && <small>{kids || t('vazio')}</small>}</span>
          {!!o.d.back && linked(sh, o) && <Ic n="toBack" s={13} className="lx-mark lx-back" />}{o.locked && <Ic n="lock" s={13} className="lx-mark" />}{o.solo && <Ic n="solo" s={13} className="lx-mark" />}{Object.keys(sh.tracks[o.id] ?? {}).length > 0 && <i className="lx-anim" title={t('Tem animação')} />}
          {!picking && <><button className="lx-eye" aria-label={t(o.visible ? 'Esconder' : 'Mostrar') + ' ' + o.name} aria-pressed={!o.visible} onClick={() => flag([o.id], 'visible', 'Visibilidade')}><Ic n={o.visible ? 'eye' : 'eyeoff'} s={16} /></button>
            {!q && <button className="lx-grip" aria-label={t('Arrastar') + ' ' + o.name} onPointerDown={e => { e.stopPropagation(); down(e, o.id, true); }} onPointerMove={e => { e.stopPropagation(); motion(e); }} onPointerUp={e => { e.stopPropagation(); finish(e); }} onPointerCancel={e => { e.stopPropagation(); finish(e, true); }}><svg width="12" height="14" fill="currentColor"><path d="M1 3h10v1.5H1zM1 6.5h10V8H1zM1 10h10v1.5H1z" /></svg></button>}</>}
          {drop?.kind === 'gap' && drop.gap === i && <hr className="lx-line" data-bad={!!drop.problem || undefined} style={{ ['--d' as string]: drop.depth }} />}
          {drop?.kind === 'gap' && drop.gap === rows.length && i === rows.length - 1 && <hr className="lx-line end" data-bad={!!drop.problem || undefined} style={{ ['--d' as string]: drop.depth }} />}
        </div>;
      })}
      {!rows.length && <p className="lx-empty">{t(q ? 'Nenhuma camada com esse nome.' : picking ? 'Ainda não há grupos neste plano.' : 'Desenhe uma forma e ela aparece aqui.')}</p>}
    </div>
    {drag && <div className="lx-ghost" style={{ left: drag.x, top: drag.y }} data-bad={!!drop?.problem || undefined}><b>{drag.ids.length > 1 ? `${drag.ids.length} ${t('camadas')}` : objOf(sh, drag.ids[0])?.name}</b><span>{drop?.problem ? t(drop.problem) : drop ? (drop.parent ? t('dentro de «{n}»', { n: dropName }) : t('fora de grupos')) : t('arraste para o lugar')}</span></div>}
    {!picking && !!sel.length && <footer className="lx-acts" role="toolbar" aria-label={t('Ações da camada')}>
      {canLeave && <Act icon="exitGroup" label="Tirar do grupo" run={leave} />}
      <Act icon="intoGroup" label="Pôr em grupo" run={() => { setQuery(null); setPicking(true); }} />
      {one && one.type !== 'group' && one.type !== 'bone' && one.type !== 'ctrl' && <Act icon="toGroup" label="Virar grupo" run={() => { const why = toGroupProblem(sh, one.id); if (why) { S.toast(t(why), 'err'); return; } act('Transformar em grupo', s => objToGroup(s, one.id)); setOpen(s => s.add(one.id)); S.set({ sel: [one.id] }); }} />}
      {groups.length > 0 && <Act icon="ungroup" label="Desagrupar" run={() => {
        const k = act('Desagrupar', s => groups.flatMap(id => { const r = ungroup(s, id); if (!r.includes(id)) return r; const kids = s.objects.filter(o => o.parent === id), g = objOf(s, id)!, sib = s.objects.filter(o => o.parent === g.parent), above = sib[sib.indexOf(g) + 1]?.id ?? null; if (g.d.character || Object.keys(s.tracks[id] ?? {}).length || kids.some(c => placeProblem(s, c.id, g.parent))) return [id]; for (const c of kids) placeLayer(s, fps, S.frame, c.id, g.parent, above); deleteObjs(s, [id]); return kids.map(c => c.id); })) ?? [];
        S.set({ sel: k }); if (k.some(id => groups.includes(id))) S.toast(t('O grupo tem animação própria. Tire as camadas uma a uma para o manter.')); }} />}
      <Act icon="up" label="Subir" run={() => { act('Ordem', s => { for (const id of [...topLevel(s, sel)].reverse()) reorder(s, id, 1); }); }} />
      <Act icon="down" label="Descer" run={() => { act('Ordem', s => { for (const id of topLevel(s, sel)) reorder(s, id, -1); }); }} />
      <Act icon="rename" label="Nome" off={!one} run={() => { if (one) void rename(one); }} />
      <Act icon="dup" label="Duplicar" run={() => { const n = act('Duplicar', s => duplicateObjs(s, sel, 24, { frame: S.frame, fps })); if (n) S.set({ sel: n }); }} />
      <Act icon={objOf(sh, sel[0])!.locked ? 'lock' : 'unlock'} label={objOf(sh, sel[0])!.locked ? 'Desbloquear' : 'Bloquear'} on={objOf(sh, sel[0])!.locked} run={() => flag(sel, 'locked', 'Bloquear')} />
      <Act icon="solo" label="Isolar" on={!!objOf(sh, sel[0])!.solo} run={() => flag(sel, 'solo', 'Isolar')} />
      <Act icon="trash" label="Apagar" danger run={() => { act('Apagar', s => deleteObjs(s, sel, S.frame, fps)); S.set({ sel: [] }); }} />
    </footer>}
  </div>;
}
