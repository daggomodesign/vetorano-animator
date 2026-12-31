// No editor: barra do personagem do Creator Lab (ângulo, ações, voltar ao Lab) e folha com o Acervo e o Elenco.
import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { isDrawSafe, useApp, useUI, type MenuItem } from '../../core/store';
import { objOf, shotOf } from '../../core/ops';
import { previewShot } from '../../engine/scene';
import { setKey } from '../../engine/anim';
import type { Shot } from '../../core/types';
import { Ic } from '../../ui/Icons';
import { IBtn } from '../../ui/widgets';
import { PuppetFocus } from '../../ui/puppetFocus';
import LibraryPanel from '../../ui/Library';
import { CharsPanel } from '../../ui/Panels';
import { tLab as t } from '../../i18n';
import { GEN, VIEWS, viewByIndex, type ActionId, type Clip, type Recipe } from '../model';
import { actionFrom, type Until } from '../from';
import { openActionFrom } from './ActionFrom';
import { ACTIONS, actionDef, plan } from '../motion';
import { HANDS, MOUTHS } from '../art';
import { absorb, labRootOf, place, recipeOf } from '../sync';
import { handValue, membersOf, nextZ, partName, partOfLayer, type Move } from '../frames';
import { editInLab, enterPro, goLab, relay, swapAction, useLab, viewNames } from '../store';
import { Slide } from './Panels';
import { secs, Sequence } from './Sequence';
import { labMouths } from '../legacy';
import { descendants } from '../../engine/scene';
import '../lab.css';

/** Aplica uma ação a partir de um quadro, com passagem suave. O que está antes não muda e os quadros-chave feitos à mão ficam por
 *  cima. As ações que começam depois ficam onde estão, a não ser que se peça `rest` (a nova vai até ao fim). */
export function applyAction(rootId: string, action: ActionId, at: number, until: Until = 'keep') {
  const S = useApp.getState(), p = S.project; if (!p) return;
  const sh = shotOf(p, S.shotId), root = objOf(sh, rootId);
  if (!root || !root.d.lab) return;
  const frameAt = Math.max(0, Math.min(Math.max(0, sh.dur - 1), Math.round(at)));
  try {
    const a = actionDef(action), { next, start, end, later } = actionFrom(absorb(sh, rootId, p.fps), action, frameAt, until, p.fps), n = t(a.n);
    let notes: string[] = [];
    S.mutate('Ação: ' + a.n, (d) => { notes = place(shotOf(d, S.shotId), next, p.fps, { x: 0, y: 0, scale: 1 }, rootId).notes; });
    const after = useApp.getState(), shAfter = after.project ? shotOf(after.project, after.shotId) : null;
    if (shAfter) {
      const keptSel = after.sel.filter((id) => !!objOf(shAfter, id));
      after.set({ sel: keptSel.length ? keptSel : [rootId], keySel: [], keyEdit: null, nodeSel: [], nodeSegment: null });
    }
    const say = end ? t('«{n}» do quadro {a} ao {b}. O resto ficou como estava.', { n, a: start + 1, b: end }) : start ? t('«{n}» do quadro {a} até ao fim.', { n, a: start + 1 }) : t('«{n}» aplicada desde o início.', { n });
    useApp.getState().toast(notes[0] ?? say + (until === 'rest' && later.length ? ' ' + t('Desfazer repõe as ações que saíram.') : ''), 'ok');
  } catch (err: any) {
    useApp.getState().toast(t('Não foi possível aplicar a ação: ') + (err?.message || String(err)), 'err');
  }
}
/** Camadas do personagem no editor: a peça escolhida passa para a frente ou para trás, no plano todo ou a partir do quadro atual. */
export function moveLayer(objId: string, how: Move, here: boolean) {
  const S = useApp.getState(), p = S.project; if (!p) return; const sh = shotOf(p, S.shotId), root = labRootOf(sh, objId), o = objOf(sh, objId); if (!root || !o) return; const up = (lk: string) => { const q = objs.find((x) => x.d.lk === lk), u = q?.parent ? objOf(sh, q.parent) : undefined; return (u?.d.lk as string) ?? null; }, objs = descendants(sh, root.id), part = partOfLayer(o.d.lk ?? '', up), v = String(o.d.lk ?? '').split('/')[0]; if (!part) return S.toast(t('Escolha uma peça do personagem.'));
  const ids = membersOf(v, part, objs).map((k) => objs.find((q) => q.d.lk === k)!.id), z = nextZ(previewShot(sh, S.frame, p.fps), ids[0], how);
  S.mutate('Camadas: ' + partName(part), (d) => { const q = shotOf(d, S.shotId); for (const id of ids) { const x = objOf(q, id)!; if (how === 'reset' || !here) { if (z) x.p.z = z; else delete x.p.z; if (q.tracks[id]) delete q.tracks[id].z; continue; } const tr = ((q.tracks[id] ??= {}).z ??= { k: [] }); if (S.frame > 0 && !tr.k.length) setKey(tr, 0, x.p.z ?? 0, 'hold'); setKey(tr, S.frame, z, 'hold'); } });
}
export function layerItems(objId: string): MenuItem[] {
  const S = useApp.getState(), here = S.frame > 0 && !isDrawSafe(S), L: [Move, string, string][] = [['front', 'À frente de tudo', 'toFront'], ['up', 'Um passo para a frente', 'up'], ['down', 'Um passo para trás', 'down'], ['back', 'Atrás de tudo', 'toBack']];
  return [...L.map(([m, n, icon]): MenuItem => ({ label: t(n), icon, hint: t('em toda a animação'), run: () => moveLayer(objId, m, false) })), ...(here ? L.map(([m, n, icon], i): MenuItem => ({ label: t(n) + ' · ' + t('só daqui em diante'), icon, sep: !i, run: () => moveLayer(objId, m, true) })) : []), { label: t('Ordem original'), icon: 'undo', sep: true, run: () => moveLayer(objId, 'reset', false) }];
}
export function labActionItems(rootId: string): MenuItem[] {
  const S = useApp.getState(), f = S.frame, off = isDrawSafe(S); return [...ACTIONS.map((a): MenuItem => ({ label: t(a.n), icon: a.icon, hint: t(a.hint), off, run: () => applyAction(rootId, a.id, f) })), { label: t('Mais opções no Creator Lab…'), icon: 'lab', sep: true, run: () => editInLab(rootId) }, ...((objOf(S.shot(), rootId)?.d.lab?.g ?? 0) < GEN ? [{ label: t('Atualizar para a tinta da 1.0'), hint: t('traço, faces e andar novos; os seus retoques ficam'), icon: 'sparkle', run: () => renewLab(rootId) }] : [])];
}
/** Leva um personagem de uma versão anterior para o desenho e o movimento atuais. Só acontece quando a pessoa pede. */
export function renewLab(rootId: string) { const S = useApp.getState(), n = objOf(S.shot(), rootId)?.name ?? ''; S.mutate('Atualizar personagem', (p) => { const sh = shotOf(p, S.shotId); place(sh, absorb(sh, rootId, p.fps), p.fps, { x: 0, y: 0, scale: 1 }, rootId); }); S.toast(t('«{n}» usa agora o desenho e o andar da 1.0.', { n }), 'ok'); }
/** Personagem do Lab em foco: o da seleção ou, sem nada escolhido, o do plano (o último usado, se houver vários). */
let lastRoot = '';
export function target(sh: Shot, sel: string[]) { const r = labRootOf(sh, sel[0]); if (r) { lastRoot = r.id; return { root: r, picked: true }; } const l = sh.objects.filter((o) => o.d.lab && o.visible); return l.length ? { root: l.find((o) => o.id === lastRoot) ?? l[0], picked: false } : null; }
export const viewAt = (sh: Shot, id: string, f: number, fps: number) => Math.round(Number(previewShot(sh, f, fps).byId.get(id)?.p.view) || 0);
/** Muda o ângulo no plano todo ou só a partir do quadro atual. Os quatro ângulos viajam com o personagem, por isso qualquer um serve,
 *  tenha ou não sido o de origem. O deslocamento no cenário é refeito para o ângulo novo; o que foi editado à mão fica. */
export function turnTo(rootId: string, v: number, from: 'all' | 'here') {
  const S = useApp.getState(), p = S.project; if (!p) return; const sh = shotOf(p, S.shotId), o = objOf(sh, rootId); if (!o) return; const was = viewAt(sh, rootId, S.frame, p.fps), name = t(VIEWS[viewByIndex(v)].n);
  if (from === 'here') { S.mutate('Ângulo: ' + VIEWS[viewByIndex(v)].n, (d) => { const q = shotOf(d, sh.id), T = ((q.tracks[rootId] ??= {}).view ??= { k: [] }); if (!T.k.length && S.frame > 0) setKey(T, 0, o.p.view || 0, 'hold'); setKey(T, S.frame, v, 'hold'); }); S.toast(t('Ângulo «{n}» a partir do quadro {f}.', { n: name, f: S.frame + 1 }), 'ok'); return; }
  const r = absorb(sh, rootId, p.fps), base = VIEWS[viewByIndex(was)].base, nb = VIEWS[viewByIndex(v)].base, mine = base === nb ? 0 : Object.keys(r.ed.layers).filter((k) => k.startsWith(base + '/')).length + Object.keys(r.ed.tracks).filter((k) => k.startsWith(base + '/')).length, path = !!r.ed.tracks.root?.x; if (r.ed.tracks.root) { const { view: _v, ...rest } = r.ed.tracks.root; void _v; if (Object.keys(rest).length) r.ed.tracks.root = rest; else delete r.ed.tracks.root; }
  S.mutate('Ângulo: ' + VIEWS[viewByIndex(v)].n, (d) => { const q = shotOf(d, sh.id), z = objOf(q, rootId)!; z.p.view = v; if (q.tracks[rootId]) delete q.tracks[rootId].view; place(q, r, p.fps, { x: 0, y: 0, scale: 1 }, rootId); });
  const say = [mine ? t(mine === 1 ? '1 retoque feito em {v} fica guardado nesse ângulo e não aparece em {n}.' : '{q} retoques feitos em {v} ficam guardados nesse ângulo e não aparecem em {n}.', { q: mine, v: t(VIEWS[viewByIndex(was)].n), n: name }) : '', path ? t('O trajeto foi editado à mão e ficou como estava.') : ''].filter(Boolean); if (say.length) S.toast(say.join(' '), 'ok');
}
/** Escolha de ângulo, igual na barra e em Propriedades. */
function Angles({ id, inline }: { id: string; inline?: boolean }) {
  const s = useUI(), sh = s.shot(), cur = viewAt(sh, id, s.frame, s.project!.fps), V = VIEWS[viewByIndex(cur)], turned = cur > 3, tr = sh.tracks[id]?.view, moves = tr && tr.k.length > 1 ? tr.k.length : tr?.k.length ? 1 : 0;
  const ask = (e: React.MouseEvent, v: number) => { if (v === cur && !moves) return; if (!moves) return turnTo(id, v, 'all'); const b = e.currentTarget.getBoundingClientRect(), n = t(VIEWS[viewByIndex(v)].n); s.set({ menu: { x: b.left, y: b.bottom, title: t('O ângulo muda durante este plano'), items: [{ label: t('«{n}» só a partir do quadro {f}', { n, f: s.frame + 1 }), icon: 'keyadd', off: isDrawSafe(s), hint: isDrawSafe(s) ? t('no modo Animação') : undefined, run: () => turnTo(id, v, 'here') }, { label: t('«{n}» no plano todo', { n }), icon: 'film', hint: t('apaga as mudanças de ângulo deste plano; pode desfazer'), run: () => turnTo(id, v, 'all') }] } }); };
  return <div className={'labAngles in' + (inline ? ' full' : '')} role="group" aria-label={t('Ângulos')}>{viewNames().map(([i, n]) => <button key={i} type="button" className={VIEWS[viewByIndex(i)].base === V.base ? 'on' : ''} aria-pressed={VIEWS[viewByIndex(i)].base === V.base} onClick={(e) => ask(e, turned && (i === 1 || i === 2) ? i + 3 : i)}>{t(n)}</button>)}<button type="button" className={'mir' + (turned ? ' on' : '')} aria-pressed={turned} aria-label={t('Virar para o outro lado')} title={t('Virar para o outro lado')} disabled={V.base === 'front' || V.base === 'back'} onClick={(e) => ask(e, turned ? cur - 3 : cur + 3)}><Ic n="flipH" s={16} /></button></div>;
}
/** Secção do personagem em Propriedades. */
export function LabProps() {
  const s = useUI(); if (!s.project) return null;
  const root = labRootOf(s.shot(), s.sel[0]); if (!root) return null;
  return <div className="labProps"><header><Ic n="chars" s={15} /><b>{t('Personagem do Creator Lab')}</b></header><Angles id={root.id} inline /><div className="labRow wrap"><button type="button" className="btn sm" onClick={() => s.set({ sheet: 'seq', panelOpen: false })}><Ic n="film" s={14} />{t('Ações e sequência')}</button><button type="button" className="btn sm" onClick={() => editInLab(root.id)}><Ic n="lab" s={14} />{t('Editar no Lab')}</button></div></div>;
}
/** Ecrã estreito: a barra fica com o essencial, em botões largos, e o resto passa para «…». */
function usePhone() { const [v, set] = useState(() => innerWidth < 900); useEffect(() => { const f = () => set(innerWidth < 900); addEventListener('resize', f); return () => removeEventListener('resize', f); }, []); return v; }
export default function LabBar() {
  const s = useUI(), phone = usePhone(), rep = useLab((x) => x.report), [open, setOpen] = useState(() => { try { return localStorage.getItem('va-labbar') !== '0'; } catch { return true; } });
  // na Marionete do telemóvel começa sempre recolhida: o palco é para posar, e a etiqueta traz a barra quando fizer falta
  const { focus } = useContext(PuppetFocus), [peek, setPeek] = useState(false), shown = focus ? peek : open; useEffect(() => { if (!focus) setPeek(false); }, [focus]);
  if (!s.project) return null;
  const sh = s.shot(), hit = target(sh, s.sel);
  const notes = rep && objOf(sh, rep.root) ? rep.notes : [], flip = (v: boolean) => { if (focus) return setPeek(v); setOpen(v); try { localStorage.setItem('va-labbar', v ? '1' : '0'); } catch { /* sem armazenamento */ } };
  const warn = notes.length > 0 && <div className="labReport" role="alert"><header><Ic n="warn" s={16} /><b>{t('Personagem atualizado — precisa da sua atenção')}</b></header><ul>{notes.map((n) => <li key={n}>{n}</li>)}</ul><div className="labRow"><button type="button" className="btn sm" onClick={() => { s.doUndo(); useLab.setState({ report: null }); }}>{t('Desfazer')}</button><button type="button" className="btn sm" onClick={() => { useLab.setState({ report: null }); goLab('model'); }}>{t('Voltar ao Lab')}</button><button type="button" className="btn sm pri" onClick={() => useLab.setState({ report: null })}>{t('Entendi')}</button></div></div>;
  if (!hit || s.zen || s.playing || s.pivotEdit || s.penActive) return <>{warn}</>; const { root, picked } = hit, id = root.id, cur = viewAt(sh, id, s.frame, s.project.fps), V = VIEWS[viewByIndex(cur)];
  // recolhida ou sem seleção: etiqueta compacta no canto que devolve a barra num toque
  if (!shown || !picked) return <>{warn}{(s.sel.length === 0 || picked) && <button type="button" className="labPill" title={t('Abrir barra do personagem') + ': ' + root.name} aria-label={t('Abrir barra do personagem') + ': ' + root.name + ' — ' + t(V.n)} aria-expanded={false} onClick={() => { if (!picked) s.set({ sel: [id], focus: null }); flip(true); }}><Ic n="chars" s={15} /><span>{root.name}</span><em>{t(V.n)}</em><Ic n="chevD" s={13} /></button>}</>;
  const subPos = (b: DOMRect) => ({ x: Math.max(8, Math.min(b.left, innerWidth - 260)), y: Math.max(56, Math.min(b.bottom + 4, innerHeight - 240)) });
  const pop = (e: React.MouseEvent, title: string, items: MenuItem[]) => { const b = e.currentTarget.getBoundingClientRect(); s.set({ menu: { x: b.left, y: b.bottom, title, items } }); }, drawing = isDrawSafe(s);
  const sw = (list: string[], prop: string, find: (o: any) => boolean): MenuItem[] => list.map((n, i) => ({ label: t(n), off: drawing, run: () => s.mutate(t(n), (p) => { const q = shotOf(p, sh.id), r = objOf(q, id); if (!r) return; const ev = prop === 'hand' ? previewShot(sh, s.frame, s.project!.fps) : null, val = (o: any): number => { if (!ev) return i; const [v, part] = String(o.d.lk).split('/'), at = (p: string) => descendants(sh, id).find((x) => x.d.lk === `${v}/${p}`); const n = handValue((p) => Number(ev.byId.get(at(p)?.id ?? '')?.p.rotation), v, part, i); return q.objects.some((x) => x.parent === o.id && x.d.si?.includes(n)) ? n : i; /* personagem de uma versão sem mãos viradas */ }; for (const o of prop === 'viseme' ? labMouths(q, r) : descendants(q, id).filter(find)) setKey(((q.tracks[o.id] ??= {})[prop] ??= { k: [] }), s.frame, val(o), 'hold'); }) }));
  const seqSheet = () => s.set({ sheet: s.sheet === 'seq' ? null : 'seq', panelOpen: false }), layerMenu = (at: { x: number; y: number }) => { const x = s.sel[0]; if (!x || x === id) return s.toast(t('Escolha primeiro uma peça: dois toques no personagem.')); s.set({ menu: { ...at, title: t('Camadas') + ': ' + (objOf(sh, x)?.name ?? ''), items: layerItems(x) } }); };
  // só as bocas que este personagem tem: um desenho de uma versão anterior não traz as acrescentadas depois
  const mouths = (() => { const m = labMouths(sh, root)[0]; return m ? MOUTHS.filter((_, i) => sh.objects.some((x) => x.parent === m.id && x.d.si?.includes(i))) : MOUTHS; })();
  const more = (e: React.MouseEvent) => {
    const pos = subPos(e.currentTarget.getBoundingClientRect());
    pop(e, root.name, [
      { label: t('Ação a partir do quadro {f}…', { f: s.frame + 1 }), icon: 'play', off: drawing, hint: drawing ? t('no modo Animação') : t('escolher, ver e aplicar'), run: openActionFrom },
      ...(phone ? [{ label: t('Ações e sequência'), icon: 'film', on: s.sheet === 'seq', hint: t('ordem, duração, velocidade e intensidade'), run: seqSheet }] : []),
      { label: t('Mudar de ângulo a partir do quadro {f}…', { f: s.frame + 1 }), icon: 'keyadd', off: drawing, hint: drawing ? t('no modo Animação') : undefined, run: () => useApp.getState().set({ menu: { ...pos, title: t('Ângulo a partir do quadro {f}', { f: useApp.getState().frame + 1 }), items: [...viewNames(), [4, VIEWS.qL.n] as [number, string], [5, VIEWS.sideL.n] as [number, string]].map(([i, n]) => ({ label: t(n), on: i === cur, run: () => turnTo(id, i, 'here') })) } }) },
      { label: t('Boca neste quadro…'), icon: 'face', sep: true, off: drawing, run: () => useApp.getState().set({ menu: { ...pos, title: t('Boca neste quadro'), items: sw(mouths, 'viseme', () => false) } }) }, ...(['R', 'L'] as const).map((q): MenuItem => ({ label: t(q === 'R' ? 'Mão direita…' : 'Mão esquerda…'), icon: 'hand', off: drawing, run: () => useApp.getState().set({ menu: { ...pos, title: t('Mão neste quadro'), items: sw(HANDS, 'hand', (o) => o.role === 'hand' + q) } }) })),
      ...(phone ? [{ label: t('Camadas do personagem'), icon: 'layers2', sep: true, run: () => layerMenu(pos) }, { label: t('Editar no Creator Lab'), icon: 'lab', run: () => editInLab(id) }] : []),
      { label: t('Rig avançado, quadro a quadro…'), icon: 'rig', sep: !phone, run: () => { const f = useApp.getState().frame; editInLab(id); enterPro(); useLab.setState({ frame: f }); } },
      { label: t('Recolher esta barra'), icon: 'chevU', sep: true, run: () => flip(false) } ]);
  };
  return <>{warn}<div className="labBar" role="group" aria-label={t('Personagem') + ': ' + root.name}>
    <Angles id={id} />{!drawing && <button type="button" className={'labFrom' + (s.sheet === 'from' ? ' on' : '')} aria-expanded={s.sheet === 'from'} aria-label={t('Ação a partir do quadro {f}', { f: s.frame + 1 })} title={t('Ação a partir do quadro {f}', { f: s.frame + 1 })} onClick={() => (s.sheet === 'from' ? s.set({ sheet: null }) : openActionFrom())}><Ic n="play" s={15} /><span>{t('Ação')}<small>{t('do Q{f}', { f: s.frame + 1 })}</small></span></button>}
    {!phone && <><IBtn icon="film" sm on={s.sheet === 'seq'} label={t('Ações e sequência')} onClick={seqSheet} /><IBtn icon="layers2" sm label={t('Camadas do personagem')} onClick={(e) => { const b = e.currentTarget.getBoundingClientRect(); layerMenu({ x: b.left, y: b.bottom }); }} /><IBtn icon="lab" sm label={t('Editar no Creator Lab')} onClick={() => editInLab(id)} /></>}<IBtn icon="more" sm label={t('Mais opções do personagem')} onClick={more} /><IBtn icon="chevU" sm className="labBarFold" label={t('Recolher barra do personagem')} onClick={() => flip(false)} />
  </div></>;
}
/** Muda a receita de um personagem do plano sem perder o que foi editado à mão. */
export function editRecipe(rootId: string, label: string, f: (r: Recipe) => Recipe) {
  const S = useApp.getState(), p = S.project; if (!p) return; const sh = shotOf(p, S.shotId); if (!objOf(sh, rootId)) return; const r = f(absorb(sh, rootId, p.fps)); let notes: string[] = []; S.mutate(label, (d) => { notes = place(shotOf(d, S.shotId), r, p.fps, { x: 0, y: 0, scale: 1 }, rootId).notes; }); if (notes.length) S.toast(notes[0]);
}
/** Ações e sequência no editor: fica por baixo do palco, nunca por cima dele. */
export function SeqPanel() {
  const s = useUI(), sh = s.shot(), hit = target(sh, s.sel), root = hit?.root, lab = root?.d.lab, r = useMemo(() => (root ? recipeOf(root) : null), [lab]), [ci, setCi] = useState(0), [slow, setSlow] = useState<{ speed?: number; power?: number; blend?: number }>({}), fps = s.project!.fps, sid = sh.id, subs = useRef(new Set<(f: number) => void>());
  useEffect(() => { subs.current.forEach((f) => f(s.frame)); }, [s.frame, lab]); useEffect(() => setSlow({}), [lab, ci]); const onTick = useMemo(() => (cb: (f: number) => void) => { subs.current.add(cb); cb(useApp.getState().frame); return () => { subs.current.delete(cb); }; }, []); const close = () => s.set({ sheet: null });
  if (!root || !r || !r.clips.length) return <section className="labSeqPanel"><header><b>{t('Ações e sequência')}</b><span className="flex1" /><IBtn icon="close" sm label={t('Fechar')} onClick={close} /></header><p className="labHint">{t('Este plano não tem personagens do Creator Lab.')}</p></section>;
  const i = Math.min(ci, r.clips.length - 1), c = r.clips[i], a = actionDef(c.action), many = r.clips.length > 1, pl = plan(r, fps), total = Math.round(pl.total), edit = (f: (r: Recipe) => Recipe) => editRecipe(root.id, 'Sequência', f), one = (p: Partial<Clip>) => edit((z) => relay(z, z.clips.map((x, j) => (j === i ? { ...x, ...p } : x)), fps));
  const act = (e: React.MouseEvent) => { const b = e.currentTarget.getBoundingClientRect(); s.set({ menu: { x: b.left, y: b.top, title: t('Trocar ação'), items: ACTIONS.map((q) => ({ label: t(q.n), icon: q.icon, on: q.id === c.action, hint: t(q.hint), run: () => edit((z) => relay(z, z.clips.map((x, j) => (j === i ? swapAction(x, q.id, !many) : x)), fps)) })) } }); };
  return <section className="labSeqPanel" aria-label={t('Ações e sequência')}><header><Ic n="film" s={16} /><b>{root.name}</b><button type="button" className="btn sm" onClick={act}><Ic n={a.icon} s={14} />{t(a.n)}<Ic n="chevD" s={12} /></button><span className="flex1" /><IBtn icon="lab" sm label={t('Editar no Creator Lab')} onClick={() => editInLab(root.id)} /><IBtn icon="close" sm label={t('Fechar')} onClick={close} /></header>
    <div className="labBody">
      <Sequence r={r} ci={i} fps={fps} onTick={onTick} pick={(n) => { setCi(n); const q = recipeOf(objOf(useApp.getState().shot(), root.id)!).clips[n]; if (q && !useApp.getState().playing) s.setFrame(Math.min(q.at, useApp.getState().shot().dur - 1)); }} edit={edit}>
        {total !== sh.dur && <button type="button" className="btn sm" title={t('O plano passa a ter a duração da sequência')} onClick={() => { s.mutate('Duração do plano', (p) => { shotOf(p, sid).dur = Math.max(2, total); }); s.set({ range: null }); }}><Ic n="timeline" s={14} />{t('Plano = {n} s', { n: secs(total / fps) })}</button>}</Sequence>
      <Slide label={t('Velocidade')} value={slow.speed ?? c.speed} min={0.4} max={2.5} step={0.05} base={1} fmt={(x) => x.toFixed(2) + '×'} onLive={(x) => { held.current.speed = x; setSlow((q) => ({ ...q, speed: x })); }} onEnd={() => { if (held.current.speed !== undefined && held.current.speed !== c.speed) one({ speed: held.current.speed }); held.current = {}; }} />
      <Slide label={t('Intensidade')} value={slow.power ?? c.power} min={0.3} max={1.8} step={0.05} base={1} fmt={(x) => Math.round(x * 100) + '%'} onLive={(x) => { held.current.power = x; setSlow((q) => ({ ...q, power: x })); }} onEnd={() => { if (held.current.power !== undefined && held.current.power !== c.power) one({ power: held.current.power }); held.current = {}; }} />
      {many && i > 0 && <Slide label={t('Passagem')} value={slow.blend ?? c.blend} min={4} max={30} step={1} base={12} fmt={(x) => (x / 24).toFixed(2) + ' s'} onLive={(x) => { held.current.blend = x; setSlow((q) => ({ ...q, blend: x })); }} onEnd={() => { if (held.current.blend !== undefined && held.current.blend !== c.blend) one({ blend: held.current.blend }); held.current = {}; }} />}
      {a.advance && <div className="labRow wrap"><button type="button" className={'btn sm ' + (c.travel ? 'pri' : '')} aria-pressed={!!c.travel} onClick={() => one({ travel: !c.travel })}><Ic n="route" s={15} />{t('Avança no cenário')}</button>{c.travel && Math.abs(Math.sin((VIEWS[viewByIndex(Number(root.p.view) || 0)].psi * Math.PI) / 180)) < 0.2 && <small className="labHint">{t('De frente e de costas não se desloca: escolha 3/4 ou Lado.')}</small>}</div>}
    </div></section>;
}
const held: { current: { speed?: number; power?: number; blend?: number } } = { current: {} };
/** Acervo e Elenco por cima do editor: o palco e a seleção continuam utilizáveis por trás. */
export function ResourceSheet() {
  const sheet = useApp((s) => s.sheet), pen = useApp((s) => s.penActive), set = useApp((s) => s.set);
  useEffect(() => { if (!sheet) return; const f = (e: KeyboardEvent) => { if (e.key === 'Escape' && !useApp.getState().menu) set({ sheet: null }); }; addEventListener('keydown', f, true); return () => removeEventListener('keydown', f, true); }, [sheet, set]);
  if (!sheet || sheet === 'seq' || sheet === 'from' || pen) return null;
  return <section className="resSheet" role="region" aria-label={t(sheet === 'acervo' ? 'Acervo' : 'Elenco e movimentos')}><header><div className="labSeg">{([['acervo', 'Acervo'], ['elenco', 'Elenco e movimentos']] as const).map(([k, n]) => <button key={k} type="button" className={sheet === k ? 'on' : ''} aria-pressed={sheet === k} onClick={() => set({ sheet: k })}>{t(n)}</button>)}</div><span className="flex1" /><button type="button" className="ib sm" aria-label={t('Fechar')} onClick={() => set({ sheet: null })}><Ic n="close" s={18} /></button></header><div className="resBody">{sheet === 'acervo' ? <LibraryPanel /> : <CharsPanel />}</div></section>;
}
