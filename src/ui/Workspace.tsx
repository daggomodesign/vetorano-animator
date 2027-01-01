import {askName} from './naming';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp, makeThumb } from '../core/store';
import { listProjects, loadProject, deleteProject, deleteProjects, saveProject, copyAssets, getAssets, updateMeta, listRecovery, storageKind, type ProjMeta } from '../io/db';
import { PRESETS, TEMPLATES } from '../content/projects';
import { ATELIER_SCENES } from '../content/atelier-scenes';
import { TemplateTile } from './Atelier';
import FoxMark from '../brand/FoxMark';
import { createFromTemplate, persistNew } from './Manager';
import { bytesFmt, download, uid } from '../core/util';
import { serializeProject } from '../io/native';
import { safeName } from '../io/export';
import { getLang, t } from '../i18n';
import { Ic } from './Icons';
import { Modal } from './widgets';
import {Edition} from './Edition';
import { goLab } from '../lab/store';

type Tab = 'home' | 'projects' | 'templates';
const tabs: [Tab, string, string][] = [['home', 'Início', 'home'], ['projects', 'Projetos', 'folder'], ['templates', 'Templates', 'layers2']];
const featured = ['ponto','air','cat','fox-jump'];
const catalogue = [...new Set([...featured,'skeleton','stairs','ball',...ATELIER_SCENES.map(x=>x.id),...TEMPLATES.map(x=>x.id)])];

export default function Workspace() {
  const S = useApp();
  const [tab, setTab] = useState<Tab>('home');
  const [list, setList] = useState<ProjMeta[]>([]);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('Todos');
  const [recovery, setRecovery] = useState(0);
  const [kind, setKind] = useState('');
  const [online, setOnline] = useState(navigator.onLine);
  const [busy, setBusy] = useState('');
  /** projetos marcados; `null`: fora do modo de seleção */ const [picks, setPicks] = useState<string[] | null>(null);
  const [asking, setAsking] = useState(false);
  const hold = useRef<{ timer: number; x: number; y: number; fired: boolean } | null>(null);
  const lock = useRef(false);
  const scroll = useRef<HTMLElement>(null);
  const reload = useCallback(async () => {
    const [projects, snapshots] = await Promise.all([listProjects(), listRecovery()]);
    setList(projects.sort((a, b) => b.modified - a.modified));
    setRecovery(snapshots.filter(r => !projects.some(p => p.id === r.id && p.modified >= r.ts)).length);
  }, []);
  useEffect(() => {
    void storageKind().then(setKind);
    const networkChange = () => setOnline(navigator.onLine);
    addEventListener('online', networkChange); addEventListener('offline', networkChange);
    return () => { removeEventListener('online', networkChange); removeEventListener('offline', networkChange); };
  }, []);
  useEffect(() => { if (!S.dialog) void reload(); }, [S.dialog, reload]);
  useEffect(() => {
    let stopped = false;
    async function refreshOldThumbnails() {
      for (const m of list.filter(p => p.thumbVersion !== 2)) {
        await new Promise<void>(resolve => window.requestIdleCallback ? window.requestIdleCallback(() => resolve(), { timeout: 1300 }) : setTimeout(resolve, 140));
        if (stopped) return;
        try {
          const p = await loadProject(m.id);
          if (!p || p.modified !== m.modified) continue;
          const a = new Map((await getAssets(m.id)).map(x => [x.meta.id, x.data]));
          const thumb = await makeThumb(p, id => a.get(id));
          if (!thumb || stopped) continue;
          await updateMeta(m.id, { thumb, thumbVersion: 2 });
          if (!stopped) setList(old => old.map(x => x.id === m.id ? { ...x, thumb, thumbVersion: 2 } : x));
        } catch { /* Existing artwork remains usable if thumbnail rendering fails. */ }
      }
    }
    void refreshOldThumbnails();
    return () => { stopped = true; };
  }, [list]);
  useEffect(() => {
    const shortcut = (e: KeyboardEvent) => {
      if (S.dialog || S.menu || asking || e.ctrlKey || e.metaKey || e.altKey || e.repeat || (e.target as HTMLElement).matches('input,textarea,select,[contenteditable]')) return;
      if (e.key === 'Escape' && picks) { e.preventDefault(); setPicks(null); return; }
      if (e.key.toLowerCase() === 'n') { e.preventDefault(); S.openDialog('new'); }
      if (e.key.toLowerCase() === 'o') { e.preventDefault(); S.openDialog('import'); }
    };
    addEventListener('keydown', shortcut);
    return () => removeEventListener('keydown', shortcut);
  }, [S.dialog, S.menu, S.openDialog, picks, asking]);
  const navigate = (next: Tab) => { setTab(next); setPicks(null); setQ(''); setCategory('Todos'); scroll.current?.scrollTo({ top: 0 }); scroll.current?.closest('.atelier')?.scrollTo({ top: 0 }); };
  const run = async (message: string, action: () => Promise<void>) => {
    if (lock.current) return;
    lock.current = true; setBusy(t(message));
    try { await new Promise(r => setTimeout(r, 30)); await action(); }
    catch (error) { S.toast(t('Erro: ') + (error instanceof Error ? error.message : String(error)), 'err'); }
    finally { lock.current = false; setBusy(''); }
  };
  const openTemplate = (id: string) => run('A preparar o palco…', async () => {
    const p = await createFromTemplate(id); await persistNew(p); await S.openProject(p);
    // RC9: o esqueleto de aula abre pronto para praticar — Animação com a Marionete ligada.
    if (id === 'skeleton') { const a = useApp.getState(); a.setMode('anim'); a.set({ puppet: true, puppetOpen: [] }); }
  });
  const openProject = (id: string) => run('A abrir o projeto…', async () => {
    const p = await loadProject(id); if (!p) throw new Error(t('Projeto não encontrado.')); await S.openProject(p);
  });
  const categories = useMemo(() => ['Todos', ...new Set((tab === 'templates' ? TEMPLATES : list).map(x => x.category))], [tab, list]);
  const matches = (name: string, cat: string) => (name+' '+t(name)).toLocaleLowerCase().includes(q.trim().toLocaleLowerCase()) && (category === 'Todos' || category === cat);
  const filteredProjects = list.filter(x => matches(x.name, x.category));
  const allTemplates = catalogue.filter(id => { const tp = TEMPLATES.find(x => x.id === id)!; return matches(tp.name, tp.category); });
  const selected = picks ? list.filter(p => picks.includes(p.id)) : [];
  const pick = (id: string) => setPicks(old => { const now = old ?? []; return now.includes(id) ? now.filter(x => x !== id) : [...now, id]; });
  const allShown = filteredProjects.length > 0 && filteredProjects.every(p => picks?.includes(p.id));
  const pickAll = () => setPicks(old => { const now = old ?? [], ids = filteredProjects.map(p => p.id); return allShown ? now.filter(x => !ids.includes(x)) : [...new Set([...now, ...ids])]; });
  const removePicked = () => { const ids = selected.map(p => p.id); setAsking(false); void run('A apagar…', async () => {
    const { done, failed } = await deleteProjects(ids); await reload(); setPicks(failed.length ? failed : null);
    if (failed.length) S.toast(t('{n} projetos não puderam ser apagados e continuam selecionados.', { n: failed.length }), 'err');
    else S.toast(done.length === 1 ? t('1 projeto apagado.') : t('{n} projetos apagados.', { n: done.length }), 'ok');
  }); };
  // Toque longo numa linha começa a seleção; deslizar para percorrer a lista cancela-o.
  const press = (id: string) => ({
    onPointerDown: (e: React.PointerEvent) => { if (picks || e.button) return; const h = { timer: 0, x: e.clientX, y: e.clientY, fired: false }; h.timer = window.setTimeout(() => { h.fired = true; setPicks([id]); navigator.vibrate?.(12); }, 480); hold.current = h; },
    onPointerMove: (e: React.PointerEvent) => { const h = hold.current; if (h && Math.hypot(e.clientX - h.x, e.clientY - h.y) > 8) clearTimeout(h.timer); },
    onPointerUp: () => clearTimeout(hold.current?.timer), onPointerCancel: () => clearTimeout(hold.current?.timer), onPointerLeave: () => clearTimeout(hold.current?.timer),
    onContextMenu: (e: React.MouseEvent) => { if (hold.current?.fired) e.preventDefault(); },
  });
  const tapRow = (id: string) => { if (hold.current?.fired) { hold.current = null; return; } hold.current = null; if (picks) pick(id); else void openProject(id); };
  function projectMenu(e: React.MouseEvent, m: ProjMeta) {
    const rect = e.currentTarget.getBoundingClientRect();
    S.set({ menu: { x: rect.right - 170, y: rect.bottom, title: m.name, items: [
      { label: t('Abrir projeto'), icon: 'folderOpen', run: () => openProject(m.id) },
      { label: t('Renomear'), icon: 'rename', run: async () => { const n = await askName(t('Novo nome'), m.name); if (n) void run('A guardar…', async () => { const p = await loadProject(m.id); if (p) { p.name = n; await saveProject(p); } await reload(); }); } },
      { label: t('Duplicar'), icon: 'dup', run: () => run('A duplicar…', async () => { const p = await loadProject(m.id); if (!p) return; const c = structuredClone(p); c.id = uid('p'); c.name += ' (cópia)'; c.created = c.modified = Date.now(); await saveProject(c, m.thumb); await copyAssets(m.id, c.id); await reload(); S.toast(t('Projeto duplicado.'), 'ok'); }) },
      { label: t('Organizar (categoria)'), icon: 'folder', run: async () => { const cat = await askName(t('Categoria'), m.category); if (cat) void run('A guardar…', async () => { const p = await loadProject(m.id); if (p) { p.category = cat; await saveProject(p, m.thumb); } await reload(); }); } },
      { label: t('Exportar (.vanim)'), icon: 'export', run: () => run('A preparar o ficheiro…', async () => { const p = await loadProject(m.id); if (!p) return; const a = Object.fromEntries((await getAssets(m.id)).map(x => [x.meta.id, x])); const { bytes } = await serializeProject(p, a); download(new Blob([bytes as BlobPart]), safeName(p.name) + '.vanim'); S.toast(t('Projeto exportado.'), 'ok'); }) },
      { label: t('Versões e recuperação'), icon: 'undo', run: () => S.openDialog('recover', { id: m.id }) },
      { label: t('Selecionar vários'), icon: 'check', run: () => setPicks([m.id]) },
      { label: t('Apagar'), icon: 'trash', sep: true, danger: true, run: () => { if (confirm(t('Apagar o projeto «{n}» definitivamente (incluindo versões)?', { n: m.name }))) void run('A apagar…', async () => { await deleteProject(m.id); await reload(); }); } },
    ] } });
  }
  const projectRow = (m: ProjMeta) => <article className={'project-row' + (picks?.includes(m.id) ? ' picked' : '')} key={m.id}>
    <button className="project-open" {...press(m.id)} onClick={() => tapRow(m.id)} {...(picks ? { role: 'checkbox', 'aria-checked': picks.includes(m.id), 'aria-label': t('Selecionar') + ' ' + m.name } : { 'aria-label': t('Abrir ') + m.name })}>
      {picks && <span className="project-check" aria-hidden="true">{picks.includes(m.id) && <Ic n="check" s={16} />}</span>}
      <span className="project-thumb">{m.thumb ? <img src={m.thumb} alt="" /> : <Ic n="film" s={22} />}</span>
      <span className="project-title"><strong>{m.name}</strong><small className="project-meta">{m.w} × {m.h} <i>·</i> {m.fps} fps <i>·</i> {t(m.category)}</small></span>
      <span className="pc">{m.w} × {m.h}</span><span className="pc">{m.fps}</span><span className="pc">{t(m.category)}</span>
      <span className="project-date">{new Date(m.modified).toLocaleDateString(getLang(), { day: '2-digit', month: 'short', year: 'numeric' })}</span><span className="pc num">{bytesFmt(m.size)}</span>
    </button>
    {!picks && <button className="desk-icon" title={t('Ações do projeto')} aria-label={t('Ações do projeto') + ': ' + m.name} onClick={e => projectMenu(e, m)}><Ic n="more" s={17} /></button>}
  </article>;
  const projectTable = (rows: ProjMeta[]) => <div className={'project-list' + (picks ? ' picking' : '')}>
    <div className="project-cols" aria-hidden="true"><span className="cName">{t('Nome')}</span><span>{t('Dimensões')}</span><span>FPS</span><span>{t('Categoria')}</span><span>{t('Modificado')}</span><span className="num">{t('Tamanho')}</span></div>
    {rows.map(projectRow)}
  </div>;
  const formats = <div className="formats" role="group" aria-label={t('Novo projeto')}>{PRESETS.map(p => { const k = 26 / Math.max(p.w, p.h); return <button key={p.id} onClick={() => S.openDialog('new', { preset: p.id })}>
    <span className="fmtBox"><i style={{ width: Math.round(p.w * k), height: Math.round(p.h * k) }} /></span><span><strong>{t(p.name.split(' (')[0])}</strong><small>{p.w} × {p.h} px</small></span></button>; })}</div>;
  const actions = <div className="start-actions"><button className="desk-button primary" onClick={() => S.openDialog('new')}><Ic n="plus" s={15} />{t('Novo projeto')}<kbd>N</kbd></button><button className="desk-button" onClick={() => S.openDialog('import')}><Ic n="folderOpen" s={15} />{t('Abrir projeto')}<kbd>O</kbd></button></div>;
  const empty = <div className="none-yet"><Ic n="folder" s={18}/>{t('Os seus projetos aparecerão aqui')}</div>;
  const filters = <div className="desk-filters"><label><Ic n="search" s={17} /><input aria-label={t('Pesquisar')} placeholder={t(tab === 'templates' ? 'Pesquisar templates…' : 'Pesquisar projetos…')} value={q} onChange={e => setQ(e.target.value)} type="search" /></label><select aria-label={t('Categoria')} value={category} onChange={e => setCategory(e.target.value)}>{categories.map(c => <option key={c} value={c}>{c === 'Todos' ? t('Todas as categorias') : t(c)}</option>)}</select></div>;
  const noResults = <div className="no-results"><Ic n="search" s={25} /><strong>{t('Nenhum resultado encontrado.')}</strong><button className="text-action" onClick={() => { setQ(''); setCategory('Todos'); }}>{t('Limpar filtros')}</button></div>;
  function helpMenu(e: React.MouseEvent) {
    const r = e.currentTarget.getBoundingClientRect();
    S.set({ menu: { x: r.right - 220, y: r.bottom, title: t('Menu'), items: [
      { label: 'Creator Lab', icon: 'lab', hint: t('Monte um personagem e anime-o'), run: () => goLab() },
      { label: 'Design Studio', icon: 'rect', hint: t('Thumbnails, banners, cartazes e artes com personagens'), run: () => S.openDialog('design') },
      { label: t('Manual e tutorial'), icon: 'help', sep: true, hint: t('como desenhar, animar e usar a Marionete'), run: () => S.openDialog('docs') },
      { label: t('Preferências…'), icon: 'props', hint: t('idioma, tema, toque, lupa'), run: () => S.openDialog('settings') },
      { label: t('Versões e recuperação'), icon: 'undo', hint: t('recuperar trabalho não guardado'), run: () => S.openDialog('recover') },
    ] } });
  }
  return <div className={'atelier tab-' + tab + (picks ? ' picking' : '')}>
    <Edition/>
    <div className="workspace">
      <header className="desk-header">
        <h1 className="desk-brand"><FoxMark size={24} /><span>Vetorano <em>Animator</em></span></h1>
        <nav aria-label={t('Navegação principal')}>{tabs.map(([id, name, icon]) => <button key={id} className={tab === id ? 'active' : ''} aria-current={tab === id ? 'page' : undefined} onClick={() => navigate(id)}><Ic n={icon} s={15} /><span>{t(name)}</span></button>)}</nav>
        <div className="header-utils"><button className="desk-icon" title={t('Ajuda e recursos')} aria-label={t('Ajuda e recursos')} onClick={() => S.openDialog('docs')}><Ic n="help" s={17} /></button><button className="desk-icon" title={t('Preferências')} aria-label={t('Preferências')} onClick={() => S.openDialog('settings')}><Ic n="settings" s={17} /></button><button className="desk-icon" title={t('Mais opções')} aria-label={t('Mais opções')} onClick={helpMenu}><Ic n="more" s={17} /></button></div>
      </header>
      <main className="desk-scroll" ref={scroll}>
        <div className={'desk-content content-' + tab} key={tab}>
          {tab === 'home' ? <>
            {/* RC8: início simples — logótipo, Novo projeto, Continuar o último e formatos. O resto fica recolhido, sem perder acesso. */}
            <section className="home-simple">
              <div className="home-logo"><FoxMark size={56} /><h2>Vetorano <em>Animator</em></h2></div>
              <div className="home-main">
                <button className="desk-button primary home-new" onClick={() => S.openDialog('new')}><Ic n="plus" s={17} />{t('Novo projeto')}<kbd>N</kbd></button>
                {list[0] && <button className="desk-button home-last" onClick={() => openProject(list[0].id)} aria-label={t('Continuar o último') + ': ' + list[0].name}>
                  <span className="home-last-thumb">{list[0].thumb ? <img src={list[0].thumb} alt="" /> : <Ic n="film" s={18} />}</span>
                  <span className="home-last-text"><strong>{t('Continuar o último')}</strong><small>{list[0].name}</small></span><Ic n="right" s={17} /></button>}
                <button className="desk-button home-lab" onClick={() => goLab()}><Ic n="lab" s={17} /><span className="home-last-text"><strong>Creator Lab</strong><small>{t('Monte um personagem e anime-o')}</small></span><Ic n="right" s={17} /></button>
                <button className="desk-button home-lab home-design" onClick={() => S.openDialog('design')}><Ic n="rect" s={17} /><span className="home-last-text"><strong>Design Studio</strong><small>{t('Thumbnails, banners, cartazes e artes com personagens')}</small></span><Ic n="right" s={17} /></button>
              </div>
              {formats}
            </section>
            <details className="home-more">
              <summary><span>{t('Mais')}</span><Ic n="chevD" s={16} /></summary>
              {/* RC9: só duas opções. Projetos e Templates continuam nos separadores do topo; o layout antigo não volta por aqui. */}
              <div className="home-more-body home-more-two">
                <button className="desk-button" onClick={() => S.openDialog('import')}><Ic n="folderOpen" s={15} />{t('Abrir projeto')}<kbd>O</kbd></button>
                <button className="guide-link" onClick={() => S.openDialog('docs')}><span className="guide-icon"><Ic n="book" s={16} /></span><span>{t('Primeiros passos')}<small>{t('Conheça as ferramentas do estúdio')}</small></span><Ic n="right" s={18} /></button>
              </div>
            </details>
          </> : <>
            <div className="page-heading"><div><h2>{t(tab === 'projects' ? 'Projetos' : 'Templates de animações')}</h2><p>{t(tab === 'projects' ? 'Os seus projetos guardados' : 'Use com sabedoria')}</p></div>{tab === 'projects' && actions}</div>
            {tab === 'projects' && <>{list.length > 0 && filters}<div className="section-heading projects-heading"><h3>{t('Todos os projetos')}</h3><div className="heading-actions">{list.length > 0 && <button className="text-action" aria-pressed={!!picks} onClick={() => setPicks(picks ? null : [])}><Ic n={picks ? 'close' : 'check'} s={16} />{t(picks ? 'Cancelar seleção' : 'Selecionar')}</button>}{!picks && <button className="text-action" onClick={() => S.openDialog('recover')}><Ic n="hist" s={16} />{t('Versões')}{recovery > 0 && ` (${recovery})`}</button>}</div></div>{list.length ? filteredProjects.length ? projectTable(filteredProjects) : noResults : empty}</>}
            {tab === 'templates' && <>{filters}<div className="template-grid catalog-grid">{allTemplates.map(id => <div key={id}><TemplateTile id={id} open={openTemplate} />{id === 'ponto' && <button className="model-download" onClick={() => run('A preparar o ficheiro…', async () => { const { project, assets = [] } = TEMPLATES.find(x => x.id === id)!.build(); const { bytes } = await serializeProject(project, Object.fromEntries(assets.map(a => [a.meta.id, a]))); download(new Blob([bytes as BlobPart]), 'Ponto-de-fuga.vanim'); })}><Ic n="import" s={14} />{t('Template .vanim')}</button>}</div>)}</div>{!allTemplates.length && noResults}</>}
          </>}
        </div>
      </main>
      {picks && <div className="pick-bar" role="toolbar" aria-label={t('Projetos selecionados')}>
        <strong aria-live="polite">{selected.length === 1 ? t('1 selecionado') : t('{n} selecionados', { n: selected.length })}</strong>
        <button className="desk-button" disabled={!filteredProjects.length} onClick={pickAll}>{t(allShown ? 'Limpar' : 'Selecionar todos')}</button>
        <button className="desk-button danger" disabled={!selected.length} onClick={() => setAsking(true)}><Ic n="trash" s={16} />{t('Apagar')}</button>
      </div>}
      <footer className="desk-footer"><span title={online ? t('Não é precisa ligação à internet para editar.') : t('Sem ligação à internet.')}><i className={kind === 'memory' ? 'volatile' : ''} />{kind === 'memory' ? t('Sem persistência: exporte o seu projeto') : t('Armazenamento local')}<span className="foot-separator">/</span><span className="network-label">{online ? t('Pronto para criar') : 'Sem ligação'}</span></span></footer>
    </div>
    {asking && <Modal title={selected.length === 1 ? t('Apagar 1 projeto?') : t('Apagar {n} projetos?', { n: selected.length })} onClose={() => setAsking(false)} footer={<><button type="button" className="btn" onClick={() => setAsking(false)}>{t('Cancelar')}</button><button type="button" className="btn danger" onClick={removePicked}><Ic n="trash" s={15} />{t('Apagar definitivamente')}</button></>}>
      <p className="pick-warn">{t('Estes projetos são apagados deste aparelho, com as versões e as cópias de recuperação. Não é possível desfazer.')}</p>
      <ul className="pick-list">{selected.map(m => <li key={m.id}><span className="project-thumb">{m.thumb ? <img src={m.thumb} alt="" /> : <Ic n="film" s={18} />}</span><span><b>{m.name}</b><small>{new Date(m.modified).toLocaleDateString(getLang(), { day: '2-digit', month: 'short', year: 'numeric' })} · {bytesFmt(m.size)}</small></span></li>)}</ul>
    </Modal>}
    {busy && <div className="busy-overlay" role="status"><div><span className="spinner" />{busy}</div></div>}
  </div>;
}
