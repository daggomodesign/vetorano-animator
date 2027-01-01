import { useEffect, useRef, useState } from 'react';
import { reviewEpisode, setAutoKeySafe, togglePlayAction, useApp, useUI, type Panel } from '../core/store';
import { totalFrames } from '../engine/scene';
import { timecode } from '../core/util';
import { shotOf } from '../core/ops';
import { t } from '../i18n';
import { TOOLS } from './Toolbar';
import { copyLook, pasteLook } from './styleMenu';
import { objToGroup, toGroupProblem } from '../core/layers';
import { goLab } from '../lab/store';
import { useGuides } from '../design/DesignUI';
import { designOf, guidesFor } from '../design/presets';

type Item = { label: string; keys?: string; on?: boolean; off?: boolean; danger?: boolean; run: () => unknown } | null;
type Menu = { name: string; items: Item[] };

/** Reaproveita os atalhos do estúdio, para que menu e teclado executem sempre a mesma ação. */
const press = (key: string, ctrlKey = false) => window.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey }));

export function fitView() {
  const S = useApp.getState(), p = S.project, el = document.querySelector('.stageCanvas');
  if (!p || !el) return;
  S.set({ viewMode: 'edit', view: { x: p.width / 2, y: p.height / 2, rot: 0, zoom: .92 * Math.min(el.clientWidth / p.width, el.clientHeight / p.height) } });
}

const PANEL_ITEMS: [Panel, string][] = [['layers', 'Camadas'], ['props', 'Propriedades'], ['rig', 'Rigging'], ['proj', 'Projeto']];

function useMenus(): Menu[] {
  const S = useUI(), project = S.project!, shot = shotOf(project, S.shotId); const G = useGuides();
  const pen = S.penActive, none = !S.sel.length || pen, drawing = S.mode === 'draw';
  const snap = (p: Partial<typeof S.snap>) => S.set({ snap: { ...S.snap, ...p } });
  const startNew = async () => { await S.closeProject(); if (!useApp.getState().project) S.openDialog('new'); };
  return [
    { name: 'Ficheiro', items: [
      { label: 'Novo projeto…', run: startNew },
      { label: 'Importar SVG / projeto…', run: () => S.set({ playing: false, dialog: 'import' }) },
      null,
      { label: 'Guardar + ponto de restauro', keys: 'Ctrl+S', run: () => S.saveNow(t('Ponto manual')) },
      { label: 'Versões e recuperação…', run: () => S.openDialog('recover', { id: project.id }) },
      null,
      { label: 'Exportar…', run: () => S.set({ playing: false, dialog: 'export' }) },
      null,
      { label: 'Guardar e voltar aos projetos', run: () => S.closeProject() },
    ] },
    { name: 'Editar', items: [
      { label: 'Desfazer', keys: 'Ctrl+Z', off: pen ? !S.penCount : !S.undo.length, run: () => S.doUndo() },
      { label: 'Refazer', keys: 'Ctrl+Shift+Z', off: pen ? !S.penFuture : !S.redo.length, run: () => S.doRedo() },
      null,
      { label: 'Copiar keyframes', keys: 'Ctrl+C', off: !S.keySel.length, run: () => press('c', true) },
      { label: 'Colar keyframes', keys: 'Ctrl+V', off: !S.clip.length || pen, run: () => press('v', true) },
      null,
      { label: 'Copiar propriedades', keys: 'Ctrl+Alt+C', off: none, run: copyLook },
      { label: 'Colar propriedades', keys: 'Ctrl+Alt+V', off: none || !S.styleClip, run: () => pasteLook() },
      null,
      { label: 'Duplicar', keys: 'Ctrl+D', off: none, run: () => press('d', true) },
      { label: 'Agrupar', keys: 'Ctrl+G', off: none, run: () => press('g', true) },
      { label: 'Transformar em grupo', off: none || S.sel.length !== 1 || !!toGroupProblem(shot, S.sel[0]), run: () => S.mutate('Transformar em grupo', p => { objToGroup(shotOf(p, S.shotId), S.sel[0]); }) },
      { label: 'Apagar', keys: 'Del', off: none && !S.keySel.length, danger: true, run: () => press('Delete') },
      null,
      { label: 'Preferências…', run: () => S.openDialog('settings') },
    ] },
    { name: 'Inserir', items: [
      { label: 'Creator Lab…', off: pen, run: () => goLab() },
      null,
      { label: 'Acervo: objetos, cenários e efeitos…', on: S.sheet === 'acervo', off: pen, run: () => S.set({ sheet: S.sheet === 'acervo' ? null : 'acervo' }) },
      { label: 'Elenco e movimentos…', on: S.sheet === 'elenco', off: pen, run: () => S.set({ sheet: S.sheet === 'elenco' ? null : 'elenco' }) },
      { label: 'Objetos de apresentação (experimental)…', off: pen, run: () => S.set({ playing: false, dialog: 'present' }) },
      null,
      { label: 'Importar SVG / projeto…', run: () => S.set({ playing: false, dialog: 'import' }) },
    ] },
    { name: 'Ver', items: [
      { label: 'Ajustar ao palco', run: fitView },
      { label: 'Tamanho real (100%)', run: () => S.set({ view: { ...useApp.getState().view, zoom: 1 } }) },
      { label: 'Marionete', keys: 'M', on: S.puppet, off: !['draw', 'rig', 'anim', 'compose'].includes(S.mode), run: () => S.set({ puppet: !S.puppet, puppetOpen: [] }) },
      { label: 'Vista da câmara', on: S.viewMode === 'camera', run: () => S.set({ viewMode: S.viewMode === 'camera' ? 'edit' : 'camera' }) },
      null,
      { label: 'Mostrar grelha', on: S.snap.show, run: () => snap({ show: !S.snap.show }) },
      { label: 'Alinhar à grelha', on: S.snap.grid, run: () => snap({ grid: !S.snap.grid }) },
      { label: 'Guias inteligentes', on: S.snap.smart, run: () => snap({ smart: !S.snap.smart }) },
      { label: 'Réguas', on: S.snap.rulers, run: () => snap({ rulers: !S.snap.rulers }) },
      { label: 'Onion skin', on: S.onion.on, run: () => S.set({ onion: { ...S.onion, on: !S.onion.on } }) },
      ...(designOf(project) ? [null, { label: 'Guias do Design Studio', on: G.on, run: () => G.toggle() }, ...guidesFor(project).map((g): Item => ({ label: '   ' + g.label, on: G.on && !G.hidden.includes(g.id), run: () => G.flip(g.id) }))] : []),
      null,
      { label: 'Modo leve (pré-visualização)', on: S.settings.quality === 'light', run: () => S.setSettings({ quality: S.settings.quality === 'light' ? 'full' : 'light' }) },
      { label: 'Canvas sem distrações', run: () => S.set({ zen: true }) },
    ] },
    { name: 'Animação', items: [
      { label: S.playing ? 'Pausar' : 'Reproduzir', keys: 'Espaço', off: drawing || pen, run: () => togglePlayAction() },
      { label: 'Rever animação completa', off: pen, run: reviewEpisode },
      null,
      { label: 'Primeiro quadro', keys: 'Home', run: () => { S.set({ playing: false, playEnded: false }); S.setFrame(0); } },
      { label: 'Último quadro', keys: 'End', run: () => { S.set({ playing: false, playEnded: false }); S.setFrame(S.range ? S.range[1] : shot.dur - 1); } },
      null,
      { label: 'Criar keyframe de pose', keys: 'K', off: none || drawing, run: () => press('k') },
      { label: 'Efeitos da cena e transições…', icon: 'sparkle' as any, run: () => S.set({ panel: 'props', panelOpen: true }) } as any,
      { label: 'Auto-key', on: S.settings.autoKey && !drawing, off: drawing || pen, run: () => setAutoKeySafe(!S.settings.autoKey) },
    ] },
    { name: 'Janela', items: [
      ...PANEL_ITEMS.map(([id, label]): Item => ({ label, on: S.panelOpen && S.panel === id, run: () => S.set({ panel: id, panelOpen: S.panel !== id || !S.panelOpen, precision: false }) })),
      null,
      { label: 'Timeline compacta', on: !drawing && S.bottom === 'compact', off: drawing, run: () => S.set({ bottom: 'compact' }) },
      { label: 'Timeline detalhada', on: !drawing && S.bottom === 'detail', off: drawing, run: () => S.set({ bottom: 'detail', precision: false }) },
      { label: 'Ocultar timeline', on: !drawing && S.bottom === 'closed', off: drawing, run: () => S.set({ bottom: 'closed' }) },
      { label: 'Layouts guardáveis…', run: () => S.openDialog('settings', { tab: 1 }) },
    ] },
    { name: 'Ajuda', items: [
      { label: 'Manual…', run: () => S.openDialog('docs') },
      { label: 'Tutorial interativo', run: () => { S.setSettings({ learn: true }); S.set({ tutorial: 0 }); } },
      ...(project.meta?.template === 'ponto' ? [{ label: 'Estudar o curta', off: pen, run: () => S.set({ playing: false, dialog: 'study' }) }] : []),
    ] },
  ];
}

export function MenuBar() {
  const menus = useMenus(), [open, setOpen] = useState(-1), root = useRef<HTMLDivElement>(null);
  const tops = () => [...root.current!.querySelectorAll<HTMLButtonElement>('.mbTop')];
  useEffect(() => {
    if (open < 0) return;
    const outside = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(-1); };
    const away = () => setOpen(-1);
    addEventListener('pointerdown', outside, true); addEventListener('blur', away);
    return () => { removeEventListener('pointerdown', outside, true); removeEventListener('blur', away); };
  }, [open]);
  const focusItem = (dir: 1 | -1, from?: Element | null) => {
    const items = [...root.current!.querySelectorAll<HTMLButtonElement>('.mbDrop button:not(:disabled)')];
    if (!items.length) return;
    const i = items.indexOf(from as HTMLButtonElement);
    items[i < 0 ? (dir > 0 ? 0 : items.length - 1) : (i + dir + items.length) % items.length].focus();
  };
  const onKey = (e: React.KeyboardEvent) => {
    const at = open >= 0 ? open : tops().indexOf(e.target as HTMLButtonElement);
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      const next = (at + (e.key === 'ArrowRight' ? 1 : -1) + menus.length) % menus.length;
      tops()[next].focus(); if (open >= 0) setOpen(next);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const dir = e.key === 'ArrowDown' ? 1 : -1, from = e.target as Element;
      if (open < 0) { setOpen(at); requestAnimationFrame(() => focusItem(dir)); } else focusItem(dir, from);
    } else if (e.key === 'Escape' && open >= 0) { tops()[open].focus(); setOpen(-1); }
    else if (e.key === 'Tab') { setOpen(-1); return; }
    else if (open < 0 && e.key !== 'Enter' && e.key !== ' ') return;
    else { e.stopPropagation(); return; }
    e.preventDefault(); e.stopPropagation();
  };
  return <div className="menubar" role="menubar" aria-label={t('Menu')} ref={root} onKeyDown={onKey}>
    {menus.map((m, i) => <div className="mbMenu" key={m.name} onPointerEnter={() => { if (open >= 0 && open !== i) setOpen(i); }}>
      <button className="mbTop" role="menuitem" aria-haspopup="menu" aria-expanded={open === i} onClick={() => setOpen(open === i ? -1 : i)}>{t(m.name)}</button>
      {open === i && <div className="mbDrop" role="menu" aria-label={t(m.name)}>
        {m.items.map((it, n) => it ? <button key={n} role={it.on === undefined ? 'menuitem' : 'menuitemcheckbox'} aria-checked={it.on} disabled={it.off} className={it.danger ? 'danger' : undefined}
          onPointerEnter={e => e.currentTarget.focus({ preventScroll: true })}
          onClick={e => { e.currentTarget.blur(); setOpen(-1); void it.run(); }}>
          <i aria-hidden="true">{it.on ? '✓' : ''}</i><span>{t(it.label)}</span>{it.keys && <kbd>{t(it.keys)}</kbd>}
        </button> : <hr key={n} />)}
      </div>}
    </div>)}
  </div>;
}

function Zoom() { return <>{useApp((s) => Math.round(s.view.zoom * 100))}%</>; }
export function StatusBar() {
  const S = useUI(), p = S.project!, shot = shotOf(p, S.shotId);
  const zoom = (k: number) => { const v = useApp.getState().view; S.set({ view: { ...v, zoom: Math.max(.05, Math.min(16, v.zoom * k)) } }); };
  const one = S.sel.length === 1 ? shot.objects.find(o => o.id === S.sel[0])?.name : null;
  return <footer className="statusBar">
    <span className="sbTool">{t(TOOLS[S.tool].label).split(' (')[0]}{S.parts && <b> · {t(S.tool === 'select' ? 'Partes ativo' : 'Partes em pausa')}</b>}</span>
    <span className="sbSel" aria-live="polite">{one ?? (S.sel.length ? `${S.sel.length} ${t('objetos')}` : t('Sem seleção'))}</span>
    <span className="sbGap" />
    <span title={t('Quadro atual')}>{t('Quadro')} {S.frame + 1} / {shot.dur}</span>
    <span title={t('Duração total')}>{timecode(totalFrames(p), p.fps)}</span>
    <span>{p.width} × {p.height}</span><span>{p.fps} fps</span>
    <span className="sbZoom"><button aria-label={t('Reduzir zoom')} title={t('Reduzir zoom')} onClick={() => zoom(1 / 1.25)}>−</button>
      <button className="sbPct" title={t('Ajustar ao palco')} onClick={fitView}><Zoom /></button>
      <button aria-label={t('Aumentar zoom')} title={t('Aumentar zoom')} onClick={() => zoom(1.25)}>+</button></span>
  </footer>;
}

/** Contador ao lado do transporte: visível só no ecrã largo. */
export function TimeCode() {
  const f = useApp(s => s.frame), fps = useApp(s => s.project!.fps);
  return <output className="timeCode" aria-label={t('Quadro atual')}>{timecode(f, fps)}</output>;
}
