// Creator Lab — a sala. A entrada lista oficinas (LAB_ROOMS): a Modelagem 2D é a primeira; outras criações acrescentam-se
// aqui com uma linha e o seu componente, sem mexer no editor.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { LibItem, Project } from '../../core/types';
import { newShot } from '../../engine/scene';
import { useApp } from '../../core/store';
import { delLib, listLib, listProjects, loadProject, putLib, type ProjMeta } from '../../io/db';
import { uid } from '../../core/util';
import { tLab as t } from '../../i18n';
import { Ic } from '../../ui/Icons';
import { IBtn, Modal } from '../../ui/widgets';
import { askName } from '../../ui/naming';
import LibraryPanel from '../../ui/Library';
import { CharsPanel } from '../../ui/Panels';
import { shotOf } from '../../core/ops';
import { fixRecipe, newRecipe, VIEWS, viewByIndex, type Recipe, type Slot } from '../model';
import { piecesOf } from '../art';
import { STARTERS } from '../starters';
import { deliver, editInLab, keepDraft, linkAlive, loadDraft, openNew, pending, proTool, randomRecipe, saveDraft, useLab, viewNames, type Room as RoomId } from '../store';
import { recipeOf } from '../sync';
import { camera, Stage, ticker } from './Stage';
import { AdjustTab, AnimTab, ColorsTab, editNodes, PiecesTab, Thumb } from './Panels';
import { NodeBar } from './NodeBar';
import { RigPro } from './RigPro';
import '../lab.css';

export const LAB_ROOMS: { id: RoomId; n: string; hint: string; icon: string }[] = [
  { id: 'model', n: 'Modelagem 2D', hint: 'Monte um personagem com peças e anime-o em quatro ângulos.', icon: 'chars' },
  { id: 'acervo', n: 'Acervo', hint: 'Objetos, cenários, texturas, efeitos, poses, expressões e os seus itens guardados.', icon: 'lib' },
  { id: 'elenco', n: 'Elenco e movimentos', hint: 'Personagens de um só perfil, ciclos, expressões e sincronia labial.', icon: 'rig' },
];
const small = (r: Recipe) => JSON.stringify([r.style, r.parts, r.colors, r.adj, r.lw]);

/** Pausa no quadro em que está, sem voltar ao início. */
export const togglePlay = () => { const s = useLab.getState(); s.set(s.playing ? { playing: false, frame: ticker.f, ...(s.pro ? { tool: proTool(s.pro) } : {}) } : { playing: true, tool: s.pro ? proTool(s.pro) : s.tool === 'nodes' ? 'look' : s.tool, nodes: [], seg: null }); };
export default function LabRoom() {
  const room = useLab((s) => s.room), project = useApp((s) => s.project), S = useApp.getState();
  const leave = () => { void saveDraft(); S.set({ screen: useApp.getState().project ? 'studio' : 'manager' }); }, link = useLab((s) => s.link), back = room === 'model' && linkAlive(link);
  useEffect(() => { const f = (e: KeyboardEvent) => { if ((e.target as HTMLElement).matches?.('input,textarea,select') || useApp.getState().dialog) return; const L = useLab.getState(), k = e.key.toLowerCase(), c = e.ctrlKey || e.metaKey; if (L.room !== 'model') return; if (c && k === 'z') { e.preventDefault(); e.shiftKey ? L.doRedo() : L.doUndo(); } else if (c && k === 'y') { e.preventDefault(); L.doRedo(); } else if (e.code === 'Space') { e.preventDefault(); if (L.tool === 'look') togglePlay(); } else if (!c && (k === '+' || k === '=')) camera.zoom(1.3); else if (!c && k === '-') camera.zoom(1 / 1.3); else if (!c && k === '0') camera.fit(); }; addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, []);
  const title = room === 'home' ? 'Creator Lab' : t(LAB_ROOMS.find((r) => r.id === room)!.n);
  return <div className="app labRoom" data-room={room}>
    <header className="labTop"><IBtn icon="left" sm label={room === 'home' ? t(project ? 'Voltar ao editor' : 'Voltar ao início') : t(back ? 'Voltar ao editor' : 'Voltar ao Creator Lab')} onClick={() => { if (room === 'home') leave(); else if (back) { if (pending()) useLab.setState({ ask: 'leave', playing: false }); else leave(); } else { void saveDraft(); useLab.setState({ room: 'home', tool: 'look' }); } }} />
      {room === 'model' ? <ModelTop /> : <><span className="labBrand"><Ic n="lab" s={19} /><b>{title}</b></span><span className="flex1" />{project && <button type="button" className="btn" onClick={leave}><Ic n="pen" s={15} />{t('Editor')}</button>}</>}</header>
    {room === 'home' ? <Home /> : room === 'model' ? <Model /> : <main className="labPage"><Resource id={room} /></main>}
    <SendSheet /><LeaveSheet leave={leave} />
  </div>;
}

/** Recursos das antigas abas, com a indicação de onde vão parar. */
function Resource({ id }: { id: 'acervo' | 'elenco' }) {
  const p = useApp((s) => s.project), sid = useApp((s) => s.shotId), n = useApp((s) => s.sel.length), sh = p && shotOf(p, sid);
  return <><p className="labDest">{p ? <><b>{p.name}</b> · {sh!.name} · {n ? (n === 1 ? t('1 selecionado') : t('{n} selecionados', { n })) : t('nada selecionado')}</> : t('Sem projeto aberto: os itens inseridos criam um projeto novo.')}</p>
    {id === 'elenco' && !p ? <div className="labEmpty"><p>{t('Os movimentos e as expressões aplicam-se a personagens de um projeto. Abra ou crie um projeto para os usar.')}</p><button type="button" className="btn pri" onClick={() => { useApp.getState().set({ screen: 'manager' }); useApp.getState().openDialog('new'); }}>{t('Novo projeto')}</button></div>
      : <div className="labRes">{id === 'acervo' ? <LibraryPanel /> : <CharsPanel />}</div>}</>;
}

function Home() {
  const p = useApp((s) => s.project), sid = useApp((s) => s.shotId), [mine, setMine] = useState<LibItem[]>([]), [draft, setDraft] = useState<Awaited<ReturnType<typeof loadDraft>>>(null), S = useApp.getState();
  const reload = useCallback(() => { void listLib().then((l) => setMine(l.filter((x) => x.kind === 'lab-char'))).catch(() => { /* memória */ }); void loadDraft().then(setDraft); }, []); useEffect(reload, [reload]);
  const here = p ? shotOf(p, sid).objects.filter((o) => o.d.lab) : [], open = (it: LibItem) => { openNew({ ...fixRecipe(it.data), id: uid('lab') }); useLab.setState({ saved: it.id }); };
  const menu = (e: React.MouseEvent, it: LibItem) => { const b = e.currentTarget.getBoundingClientRect(); S.set({ menu: { x: b.left, y: b.bottom, title: it.name, items: [{ label: t('Abrir'), icon: 'folderOpen', run: () => open(it) }, { label: t('Renomear'), icon: 'rename', run: async () => { const n = await askName(t('Nome do personagem'), it.name); if (n) { await putLib({ ...it, name: n, data: { ...it.data, name: n } }); reload(); } } }, { label: t('Duplicar'), icon: 'dup', run: async () => { await putLib({ ...it, id: uid('ch'), name: it.name + ' ' + t('(cópia)') }); reload(); } }, { label: t('Apagar'), icon: 'trash', danger: true, sep: true, run: async () => { if (!confirm(t('Apagar «{n}» dos seus personagens? Os que já estão em projetos não mudam.', { n: it.name }))) return; await delLib(it.id); reload(); } }] } }); };
  /** Começar outro personagem não deita fora um rascunho que não está guardado em lado nenhum. */
  const begin = async (r?: Recipe) => { if (draft && !draft.saved && !draft.link && confirm(t('O rascunho «{n}» não está guardado. Guardar em Os meus personagens antes de começar outro?', { n: draft.r.name }))) await putLib({ id: uid('ch'), kind: 'lab-char', name: draft.r.name, objects: [], tracks: {}, ik: [], ext: [-90, -300, 90, 10], license: 'Criado pelo utilizador', tags: ['personagem', 'creator-lab'], data: draft.r }).catch(() => { /* sem armazenamento */ }); openNew(r); };
  const card = (r: Recipe, n: string, run: () => void, k: string, extra?: React.ReactNode, sub?: string) => <div className="labCard" key={k}><button type="button" onClick={run}><Thumb r={r} view={0} crop="all" k={'card' + small(r)} /><b>{n}</b>{sub && <small>{sub}</small>}</button>{extra}</div>;
  return <main className="labPage labHome">
    <section className="labHero"><div><h1>{t('Modelagem 2D')}</h1><p>{t('Escolha as peças, veja o resultado ao vivo e leve o personagem para o editor já com rig e animação.')}</p><div className="labRow wrap"><button type="button" className="btn pri big" onClick={() => void begin()}><Ic n="plus" s={17} />{t('Criar personagem')}</button>{draft && <button type="button" className="btn big" onClick={() => { openNew(draft.r); useLab.setState({ link: linkAlive(draft.link) ? draft.link : null, saved: draft.saved }); }}><Ic n="hist" s={16} />{t('Continuar «{n}»', { n: draft.r.name })}</button>}</div></div><div className="labCast" aria-hidden="true">{[STARTERS[1], STARTERS[0], STARTERS[3]].map((s) => <Thumb key={s.name} r={s} view={0} crop="all" k={'card' + small(s)} />)}</div></section>
    {here.length > 0 && <section><h2>{t('Neste plano')}</h2><div className="labCards">{here.map((o) => card(recipeOf(o), o.name, () => editInLab(o.id), o.id, undefined, t('Editar e devolver ao plano')))}</div></section>}
    {mine.length > 0 && <section><h2>{t('Os meus personagens')}</h2><div className="labCards">{mine.map((it) => card(fixRecipe(it.data), it.name, () => open(it), it.id, <IBtn icon="more" sm label={t('Opções de {n}', { n: it.name })} onClick={(e) => menu(e, it)} />))}</div></section>}
    <section><h2>{t('Começar de um modelo')}</h2><div className="labCards">{STARTERS.map((s) => card(s, t(s.name), () => void begin({ ...structuredClone(s), id: uid('lab') }), s.name))}</div></section>
    <section><h2>{t('Recursos do editor')}</h2><div className="labRooms">{LAB_ROOMS.filter((r) => r.id !== 'model').map((r) => <button key={r.id} type="button" onClick={() => useLab.setState({ room: r.id })}><Ic n={r.icon} s={22} /><span><b>{t(r.n)}</b><small>{t(r.hint)}</small></span><Ic n="right" s={17} /></button>)}</div></section>
  </main>;
}

async function saveCharacter(copy = false) {
  const s = useLab.getState(), S = useApp.getState(), id = !copy && s.saved ? s.saved : uid('ch'); let r = s.r;
  if (!s.saved || copy) { const n = await askName(t('Nome do personagem'), copy ? r.name + ' ' + t('(cópia)') : r.name); if (!n) return; r = { ...r, name: n }; s.edit(() => r); }
  try { await putLib({ id, kind: 'lab-char', name: r.name, objects: [], tracks: {}, ik: [], ext: [-90, -300, 90, 10], license: 'Criado pelo utilizador', tags: ['personagem', 'creator-lab'], data: r }); useLab.setState({ saved: id, sent: useLab.getState().r }); S.toast(t('«{n}» guardado em Os meus personagens.', { n: r.name }), 'ok'); } catch { S.toast(t('Não foi possível guardar o item.'), 'err'); }
}
/** Um personagem que já está no projeto é atualizado no sítio; um novo pergunta para que projeto e cena vai. */
export function sendNow(asNew = false) { if (!asNew && linkAlive(useLab.getState().link)) { finish(deliver(false), false); return; } useLab.setState({ send: true, playing: false }); }
function finish(rep: ReturnType<typeof deliver>, fresh: boolean, where?: string) { const S = useApp.getState(); if (!rep) return; S.setMode('anim'); S.set({ sel: [rep.root] }); if (rep.notes.length) return; if (where) return S.toast(t('«{n}» entrou em {w}. Rig, ângulos e animação prontos a editar.', { n: useLab.getState().r.name, w: where }), 'ok'); S.toast(fresh || !rep.kept ? t('Personagem no editor: rig, ângulos e animação prontos a editar.') : rep.kept === 1 ? t('Personagem atualizado. 1 edição mantida.') : t('Personagem atualizado. {n} edições mantidas.', { n: rep.kept }), 'ok'); }

function ModelTop() {
  const r = useLab((s) => s.r), un = useLab((s) => s.undo.length), re = useLab((s) => s.redo.length), link = useLab((s) => s.link), L = useLab.getState(), S = useApp.getState(), alive = linkAlive(link);
  const rename = async () => { const n = await askName(t('Nome do personagem'), r.name); if (n) L.edit((q) => ({ ...q, name: n })); };
  const menu = (e: React.MouseEvent) => { const b = e.currentTarget.getBoundingClientRect(); S.set({ menu: { x: b.right - 250, y: b.bottom, title: r.name, items: [
    { label: t('Guardar em Os meus personagens'), icon: 'save', run: () => void saveCharacter() }, { label: t('Guardar como cópia…'), icon: 'dup', run: () => void saveCharacter(true) }, { label: t('Mudar o nome…'), icon: 'rename', run: () => void rename() },
    { label: t('Surpreenda-me'), icon: 'sparkle', sep: true, hint: t('peças e cores ao acaso; pode desfazer'), run: () => L.edit(randomRecipe) },
    ...(r.style === 'cartoon' ? [{ label: t('Passar para o estilo UPA'), icon: 'swap', hint: t('novo desenho e proporções; as cores e as peças mantêm-se e pode desfazer'), run: () => { const n = Object.keys(r.ed.layers).length; if (n && !confirm(t('{n} retoques foram feitos sobre o desenho Clássico e podem não assentar no novo. Continuar? Pode desfazer.', { n }))) return; L.edit((q) => ({ ...q, style: 'upa', lw: 2.5 })); } }] : [{ label: t('Usar o estilo Clássico'), icon: 'swap', hint: t('o desenho da versão anterior'), run: () => L.edit((q) => ({ ...q, style: 'cartoon', lw: 3, parts: Object.fromEntries(Object.entries(q.parts).map(([k, v]) => [k, piecesOf('cartoon')[k as Slot].some(([i]) => i === v) ? v : piecesOf('cartoon')[k as Slot][0][0]])) as typeof q.parts })) }]),
    { label: t('Lado oposto próprio'), icon: 'mirror', on: r.mir, hint: t('desenhos separados para 3/4 e lado virados à esquerda, para assimetrias'), run: () => L.edit((q) => ({ ...q, mir: !q.mir })) },
    { label: t('Sombra no chão'), icon: 'ellipse', on: r.shadow, run: () => L.edit((q) => ({ ...q, shadow: !q.shadow })) },
    ...(alive ? [{ label: t('Inserir como personagem novo'), icon: 'plus', sep: true, run: () => sendNow(true) }] : []),
    { label: t('Novo personagem'), icon: 'plus', sep: !alive, run: () => { void keepDraft(); openNew(newRecipe(t('Personagem'))); } },
  ] } }); };
  return <><button type="button" className="labName" onClick={rename} title={t('Mudar o nome…')}>{r.name}</button><span className="flex1 gap0" /><IBtn icon="undo" sm label={t('Desfazer')} disabled={!un} onClick={L.doUndo} /><IBtn icon="redo" sm label={t('Refazer')} disabled={!re} onClick={L.doRedo} /><IBtn icon="menu" sm label={t('Opções do personagem')} onClick={menu} /><button type="button" className="btn pri labSend" onClick={() => sendNow()}><Ic n="export" s={15} /><span>{t(alive ? 'Atualizar no editor' : 'Levar para o editor')}</span></button></>;
}

const TABS = [['pieces', 'Peças', 'layers2'], ['adjust', 'Ajustar', 'props'], ['colors', 'Cores', 'eyedrop'], ['anim', 'Animar', 'play']] as const;
const PANE = 'va-lab-pane';
function Model() {
  const s = useLab(), base = VIEWS[viewByIndex(s.view)].base, turned = s.view > 3, body = useRef<HTMLDivElement>(null), pane = useRef<HTMLElement>(null), pull = useRef<{ y: number; h: number; moved: boolean } | null>(null); useEffect(() => { body.current?.scrollTo({ top: 0 }); }, [s.tab]);
  const [h, setH] = useState<number | null>(() => { try { return Number(localStorage.getItem(PANE)) || null; } catch { return null; } }), nodes = s.tool === 'nodes' && !s.pro;
  const go = (tab: typeof s.tab) => (s.tab === tab ? s.set({ mini: !s.mini }) : s.set({ tab, mini: false, nodes: [], seg: null, pro: null, picks: [], ...(s.pro ? { tool: 'look' as const } : {}), ...(tab === 'anim' ? { playing: s.tool === 'rig' ? s.playing : true, tool: s.tool === 'rig' ? 'rig' as const : 'look' as const, sel: null, show: {} } : { tool: 'look' }) }));
  const look = (view: number) => { const keep = s.tool === 'nodes'; s.set({ view, nodes: [], seg: null, ...(keep ? {} : { sel: null }), ...(keep && s.sel ? { sel: s.sel.replace(/^[^/]+/, viewByIndex(!s.r.mir && view > 3 ? view - 3 : view)) } : {}) }); };
  const grip = { onPointerDown: (e: React.PointerEvent) => { e.currentTarget.setPointerCapture(e.pointerId); pull.current = { y: e.clientY, h: pane.current!.offsetHeight, moved: false }; }, onPointerMove: (e: React.PointerEvent) => { const p = pull.current; if (!p) return; const d = p.y - e.clientY; if (Math.abs(d) > 4) p.moved = true; if (!p.moved) return; const n = p.h + d; if (n < (s.pro ? p.h - 60 : 150)) { if (!s.mini) s.set({ mini: true }); } else { if (s.mini) s.set({ mini: false }); setH(Math.min(Math.round(innerHeight * 0.66), Math.max(170, n))); } }, onPointerUp: () => { const p = pull.current; pull.current = null; if (p && !p.moved) s.set({ mini: !s.mini }); else try { if (h) localStorage.setItem(PANE, String(h)); } catch { /* sem armazenamento */ } } };
  return <main className="labModel" data-mini={s.mini || undefined} data-tool={s.tool} data-pro={s.pro ? true : undefined}>
    <div className="labView"><Stage />
      <div className="labAngles" role="group" aria-label={t('Ângulos')}>{viewNames().map(([i, n]) => <button key={i} type="button" aria-pressed={VIEWS[viewByIndex(i)].base === base} className={VIEWS[viewByIndex(i)].base === base ? 'on' : ''} onClick={() => look(turned && (i === 1 || i === 2) ? i + 3 : i)}>{t(n)}</button>)}
        <button type="button" className={'mir' + (turned ? ' on' : '')} aria-pressed={turned} disabled={base === 'front' || base === 'back'} title={t('Virar para o outro lado')} aria-label={t('Virar para o outro lado')} onClick={() => look(turned ? s.view - 3 : s.view + 3)}><Ic n="flipH" s={17} /></button></div>
      {!nodes && <div className="labPlay" data-pro={!!s.pro || undefined}><IBtn icon={s.playing ? 'pause' : 'play'} label={t(s.playing ? 'Pausar' : 'Reproduzir')} on={s.playing} onClick={togglePlay} />{s.tab !== 'anim' && <IBtn icon="node" label={t('Editar nós')} onClick={() => editNodes()} />}<IBtn icon={s.mini ? 'chevU' : 'chevD'} className="labMiniBtn" label={t(s.mini ? 'Abrir painel' : 'Recolher painel')} onClick={() => s.set({ mini: !s.mini })} /></div>}
    </div>
    {nodes ? <NodeBar /> : <section className="labPane" ref={pane} style={h && !s.mini ? { ['--pane' as any]: h + 'px' } : undefined}><div className="labGrip" role="separator" aria-label={t('Arraste para mudar a altura do painel; toque para o recolher')} {...grip}><i /></div><nav className="labTabs" role="tablist" aria-label={t('Etapas')}>{TABS.map(([id, n, ic]) => <button key={id} type="button" role="tab" aria-selected={s.tab === id} aria-expanded={s.tab === id && !s.mini} className={s.tab === id ? 'on' : ''} onClick={() => go(id)}><Ic n={ic} s={18} /><span>{t(n)}</span></button>)}</nav>
      <div className="labScroll" ref={body}>{s.tab === 'pieces' ? <PiecesTab /> : s.tab === 'adjust' ? <AdjustTab /> : s.tab === 'colors' ? <ColorsTab /> : s.pro ? <RigPro /> : <AnimTab />}</div></section>}
  </main>;
}

/** Sair com mudanças por enviar: nada se perde em nenhuma das escolhas. */
function LeaveSheet({ leave }: { leave: () => void }) {
  const ask = useLab((s) => s.ask), name = useLab((s) => s.r.name); if (ask !== 'leave') return null; const close = () => useLab.setState({ ask: null });
  return <Modal title={t('Voltar ao editor')} onClose={close}><p className="labHint">{t('«{n}» tem mudanças que ainda não foram para o projeto.', { n: name })}</p><div className="labStack"><button type="button" className="btn pri big" onClick={() => { close(); finish(deliver(false), false); }}><Ic n="export" s={16} />{t('Atualizar no editor e voltar')}</button><button type="button" className="btn big" onClick={() => { close(); leave(); }}>{t('Voltar sem atualizar (o rascunho fica no Lab)')}</button><button type="button" className="btn big" onClick={close}>{t('Continuar no Lab')}</button></div></Modal>;
}

type Dest = { p: Project; open: boolean };
/** Para onde vai o personagem: primeiro o projeto, depois a cena e o plano. */
function SendSheet() {
  const send = useLab((s) => s.send), name = useLab((s) => s.r.name), cur = useApp((s) => s.project), curShot = useApp((s) => s.shotId), [list, setList] = useState<ProjMeta[]>([]), [busy, setBusy] = useState(false), [dest, setDest] = useState<Dest | null>(null), [shot, setShot] = useState(''), S = useApp.getState(), close = () => { useLab.setState({ send: false }); setDest(null); };
  useEffect(() => { if (!send) return; void listProjects().then(setList).catch(() => setList([])); if (cur) { setDest({ p: cur, open: true }); setShot(curShot); } else setDest(null); }, [send]); if (!send) return null;
  const run = async (f: () => Promise<void>) => { if (busy) return; setBusy(true); try { await f(); } catch (e) { S.toast(t('Erro: ') + (e instanceof Error ? e.message : String(e)), 'err'); } finally { setBusy(false); } };
  const fresh = (w: number, h: number) => run(async () => { if (S.project) { await S.closeProject(); if (useApp.getState().project) return; } const [{ blankProject }, { persistNew }] = await Promise.all([import('../../content/projects'), import('../../ui/Manager')]); const p = blankProject(name, w, h, 24); await persistNew(p); await S.openProject(p); finish(deliver(true), true, p.name); close(); });
  const choose = (m: ProjMeta) => run(async () => { const p = cur?.id === m.id ? cur : await loadProject(m.id); if (!p) throw new Error(t('Projeto não encontrado.')); setDest({ p, open: cur?.id === m.id }); setShot(cur?.id === m.id ? curShot : p.scenes[0]?.shots[0]?.id ?? ''); });
  const insert = () => run(async () => {
    if (!dest) return; if (!dest.open) { if (S.project) { await S.closeProject(); if (useApp.getState().project) return; } await S.openProject(dest.p); } let id = shot; const p = useApp.getState().project!;
    if (id === 'new') { const sh = newShot('Plano 1', p.fps * 5, p.width, p.height); id = sh.id; S.mutate('Nova cena', (d) => { d.scenes.push({ id: uid('sc'), name: t('Cena {n}', { n: d.scenes.length + 1 }), shots: [sh] }); }); }
    const q = useApp.getState().project!, sc = q.scenes.find((x) => x.shots.some((y) => y.id === id)), where = `${q.name} · ${sc?.name ?? ''} · ${sc?.shots.find((y) => y.id === id)?.name ?? ''}`; finish(deliver(true, id), true, where); close();
  });
  const row = (m: ProjMeta) => <button key={m.id} type="button" disabled={busy} onClick={() => void choose(m)}>{m.thumb ? <img src={m.thumb} alt="" /> : <Ic n="film" s={20} />}<span><b>{m.name}</b><small>{m.w} × {m.h} · {m.fps} fps{cur?.id === m.id ? ' · ' + t('aberto agora') : ''}</small></span><Ic n="right" s={16} /></button>;
  if (dest) return <Modal title={t('Escolher a cena')} onClose={close} footer={<><button type="button" className="btn" disabled={busy} onClick={() => setDest(null)}><Ic n="left" s={15} />{t('Outro projeto')}</button><button type="button" className="btn pri" disabled={busy || !shot} onClick={() => void insert()}>{t('Inserir aqui')}</button></>}>
    <p className="labHint">{t('«{n}» vai entrar em', { n: name })} <b>{dest.p.name}</b></p>
    <div className="labScenes" role="radiogroup" aria-label={t('Cena de destino')}>{dest.p.scenes.map((sc) => sc.shots.map((sh) => <button key={sh.id} type="button" role="radio" aria-checked={shot === sh.id} className={shot === sh.id ? 'on' : ''} onClick={() => setShot(sh.id)}><i /><span><b>{sc.name} · {sh.name}</b><small>{(sh.dur / (dest.p.fps || 24)).toFixed(1)} s · {(() => { const n = sh.objects.filter((o) => !o.parent).length, l = sh.objects.filter((o) => o.d.lab).map((o) => o.name); return (n === 0 ? t('vazia') : n === 1 ? t('1 objeto') : t('{n} objetos', { n })) + (l.length ? ' · ' + l.join(', ') : ''); })()}{dest.open && sh.id === curShot ? ' · ' + t('à vista agora') : ''}</small></span></button>))}
      <button type="button" role="radio" aria-checked={shot === 'new'} className={shot === 'new' ? 'on' : ''} onClick={() => setShot('new')}><i /><span><b>{t('Nova cena')}</b><small>{t('criada no fim do projeto, com 5 segundos')}</small></span></button></div></Modal>;
  return <Modal title={t('Levar para o editor')} onClose={close}><p className="labHint">{t('Projeto novo')}</p><div className="labFmt">{([[1280, 720, '16:9'], [720, 1280, '9:16'], [1080, 1080, '1:1']] as const).map(([w, h, n]) => <button key={n} type="button" className="btn big" disabled={busy} onClick={() => void fresh(w, h)}><i style={{ width: w / 60, height: h / 60 }} />{n}<small>{w}×{h}</small></button>)}</div>
    {list.length > 0 && <><p className="labHint">{t('Ou num projeto guardado: a seguir escolhe a cena')}</p><div className="labProj">{list.slice(0, 40).map(row)}</div></>}</Modal>;
}
