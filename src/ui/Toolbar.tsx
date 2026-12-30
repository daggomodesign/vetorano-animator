import { defaultDrawTools, useApp, useUI, type Mode, type ToolId } from '../core/store';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { IBtn, Modal, Section } from './widgets';
import { Ic } from './Icons';
import { t } from '../i18n';

export const TOOLS: Record<ToolId, { icon: string; label: string; fam: string; key?: string }> = {
  select: { icon: 'select', label: 'Seleção (V)', fam: 'select', key: 'v' }, marquee: { icon: 'marquee', label: 'Seleção por caixa', fam: 'select' }, lasso: { icon: 'lasso', label: 'Laço', fam: 'select' },
  rect: { icon: 'rect', label: 'Retângulo (R)', fam: 'shape', key: 'r' }, ellipse: { icon: 'ellipse', label: 'Elipse (E)', fam: 'shape', key: 'e' }, polygon: { icon: 'polygon', label: 'Polígono', fam: 'shape' }, star: { icon: 'star', label: 'Estrela', fam: 'shape' }, line: { icon: 'line', label: 'Linha (L)', fam: 'shape', key: 'l' },
  pen: { icon: 'pen', label: 'Caneta Bézier (P)', fam: 'draw', key: 'p' }, brush: { icon: 'brush', label: 'Pincel vetorial (B)', fam: 'draw', key: 'b' }, ink: { icon: 'ink', label: 'Tinta (pressão/afunilamento)', fam: 'draw' },
  eraser: { icon: 'eraser', label: 'Borracha (X)', fam: 'draw', key: 'x' },
  node: { icon: 'node', label: 'Edição de nós (N)', fam: 'draw', key: 'n' }, text: { icon: 'text', label: 'Texto (T)', fam: 'text', key: 't' }, eyedrop: { icon: 'eyedrop', label: 'Conta-gotas (I)', fam: 'util', key: 'i' },
  joint: { icon: 'joint', label: 'Dobra (D)', fam: 'rig', key: 'd' }, join: { icon: 'unite', label: 'Unir partes (J)', fam: 'rig', key: 'j' },
  bone: { icon: 'bone', label: 'Osso', fam: 'rig' }, ctrl: { icon: 'ctrl', label: 'Controlador', fam: 'rig' }, pivot: { icon: 'pivot', label: 'Pivô', fam: 'rig' },
  camera: { icon: 'camera', label: 'Câmara (C)', fam: 'cam', key: 'c' }, hand: { icon: 'hand', label: 'Mão / mover vista (H)', fam: 'util', key: 'h' },
};
const GROUPS: ToolId[][] = [['select', 'marquee', 'lasso'], ['rect', 'ellipse', 'polygon', 'star', 'line'], ['pen', 'brush', 'ink', 'eraser'], ['node'], ['text'], ['eyedrop'], ['bone', 'ctrl', 'pivot'], ['camera'], ['hand'], ['joint'], ['join']];
const MODE_GROUPS: Record<Mode, number[]> = { draw: [0, 1, 2, 3, 4, 5, 8], rig: [0, 10, 9, 6, 3, 8], anim: [0, 3, 9, 6, 7, 8], curves: [0, 8], compose: [0, 1, 4, 7, 8] };
const lastVariant: Record<number, ToolId> = {};

export const ALL_TOOL_IDS = Object.keys(TOOLS) as ToolId[];
/** Agrupamento completo das 23 ferramentas para adicionar qualquer uma à barra do Desenho. */
export const DRAW_CATALOG: [string, ToolId[]][] = [
  ['Seleção e vista', ['select', 'marquee', 'lasso', 'hand', 'eyedrop']],
  ['Formas', ['rect', 'ellipse', 'polygon', 'star', 'line']],
  ['Desenho e traço', ['pen', 'brush', 'ink', 'eraser', 'node']],
  ['Texto', ['text']],
  ['Articulação e rig', ['joint', 'join', 'pivot', 'bone', 'ctrl']],
  ['Câmara', ['camera']],
];
const DRAW_MORE: [string, ToolId[]][] = [['Seleção', ['marquee', 'lasso', 'hand']], ['Formas', ['line', 'polygon', 'star']], ['Desenho', ['ink', 'text', 'eyedrop']], ['Rig e câmara', ['joint', 'join', 'pivot', 'camera']]];

export const toolName = (id: ToolId) => t(TOOLS[id].label.split(' (')[0]);

type Fly = { gi: number; left: number; bottom: number };
function ToolFlyout({ fly, cur, fav, close, pick, toggleFav }: { fly: Fly; cur: ToolId; fav: ToolId[]; close: () => void; pick: (id: ToolId) => void; toggleFav: (id: ToolId) => void }) {
  const ref = useRef<HTMLDivElement>(null); const g = GROUPS[fly.gi];
  useEffect(() => {
    const out = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) close(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    const t0 = setTimeout(() => document.addEventListener('pointerdown', out, true), 0);
    addEventListener('keydown', key, true); addEventListener('resize', close);
    (ref.current?.querySelector('[aria-checked=true]') as HTMLElement | null)?.focus({ preventScroll: true });
    return () => { clearTimeout(t0); document.removeEventListener('pointerdown', out, true); removeEventListener('keydown', key, true); removeEventListener('resize', close); };
  }, [close]);
  const w = g.length * 40 + 86, left = Math.max(6, Math.min(innerWidth - w - 6, fly.left - 20));
  return (
    <div ref={ref} className="toolFly" role="menu" aria-label={t('Variantes da ferramenta')} style={{ left, bottom: fly.bottom }}>
      {g.map((id) => <button key={id} role="menuitemradio" aria-checked={id === cur} className={'ib' + (id === cur ? ' on' : '')} style={{ ['--fam' as any]: `var(--c-${TOOLS[id].fam})` }} aria-label={t(TOOLS[id].label)} title={t(TOOLS[id].label)} onClick={() => pick(id)}><Ic n={TOOLS[id].icon} s={19} />{fav.includes(id) && <i className="favDot" aria-hidden="true">★</i>}</button>)}
      <span className="flySep" />
      <button className="ib" role="menuitemcheckbox" aria-checked={fav.includes(cur)} aria-label={(fav.includes(cur) ? t('Remover dos favoritos: ') : t('Adicionar aos favoritos: ')) + t(TOOLS[cur].label)} title={t('Favorito')} onClick={() => toggleFav(cur)}><span style={{ fontSize: 17, lineHeight: 1 }}>{fav.includes(cur) ? '★' : '☆'}</span></button>
      <button className="ib" aria-label={t('Fechar variantes')} title={t('Fechar')} onClick={close}><Ic n="close" s={16} /></button>
    </div>
  );
}

/** Editor completo da barra de Desenho: adicionar/remover (incluindo padrão), arrastar e soltar, perfis e original. */
export function DrawToolsModal({ onClose }: { onClose: () => void }) {
  const settings = useApp((s) => s.settings), tool = useApp((s) => s.tool);
  const list = settings.drawTools, profiles = settings.toolProfiles;
  const setSettings = useApp((s) => s.setSettings);
  const [profName, setProfName] = useState(''), [dragIdx, setDragIdx] = useState<number | null>(null);
  const rowRefs = useRef<(HTMLDivElement | null)[]>([]), touchDrag = useRef<{ from: number; pid: number } | null>(null);

  const setList = (tools: ToolId[]) => setSettings({ drawTools: tools });
  const move = (from: number, to: number) => {
    if (to < 0 || to >= list.length || from === to) return;
    const n = [...list]; const [it] = n.splice(from, 1); n.splice(to, 0, it); setList(n);
  };
  const remove = (id: ToolId) => setList(list.filter((x) => x !== id));
  const toggle = (id: ToolId) => setList(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  const onHandleDown = (i: number) => (e: React.PointerEvent) => {
    e.preventDefault(); e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    touchDrag.current = { from: i, pid: e.pointerId }; setDragIdx(i);
  };
  const onHandleMove = (e: React.PointerEvent) => {
    const td = touchDrag.current; if (!td || td.pid !== e.pointerId) return;
    const over = rowRefs.current.findIndex((el) => { if (!el) return false; const r = el.getBoundingClientRect(); return e.clientY >= r.top && e.clientY <= r.bottom; });
    if (over >= 0 && over !== td.from) { move(td.from, over); td.from = over; setDragIdx(over); }
  };
  const onHandleUp = () => { touchDrag.current = null; setDragIdx(null); };

  const saveProfile = () => {
    const name = profName.trim() || t('Perfil {n}', { n: profiles.length + 1 });
    const exists = profiles.find((p) => p.name.toLowerCase() === name.toLowerCase());
    const next = exists ? profiles.map((p) => (p.id === exists.id ? { ...p, tools: [...list] } : p)) : [...profiles, { id: 'tp' + Date.now().toString(36), name, tools: [...list] }];
    setSettings({ toolProfiles: next }); setProfName('');
    useApp.getState().toast(t('Perfil «{n}» guardado.', { n: name }), 'ok');
  };

  return (
    <Modal title={t('Personalizar barra de Desenho')} onClose={onClose} wide footer={<><button type="button" className="btn" onClick={() => { setList(defaultDrawTools()); }}><Ic n="reset" s={15} />{t('Restaurar original')}</button><button type="button" className="btn pri" onClick={onClose}>{t('Concluir')}</button></>}>
      <div className="dtm">
        <p className="lbl">{t('Adicione ou remova qualquer ferramenta (incluindo as padrão). Arraste pela pega ⠿ ou use ↑ ↓ para mudar a ordem. As alterações não mudam os perfis guardados.')}</p>
        <Section title={`${t('Na sua barra')} (${list.length})`} open icon="menu">
          <div className="dtmRows">
            {list.map((id, i) => (
              <div key={id} ref={(el) => { rowRefs.current[i] = el; }} data-dtm-row={i} className={'dtmRow' + (dragIdx === i ? ' dragging' : '')}
                draggable onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(i)); setDragIdx(i); }}
                onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }}
                onDrop={(e) => { e.preventDefault(); const from = Number(e.dataTransfer.getData('text/plain')); if (Number.isInteger(from)) move(from, i); setDragIdx(null); }}
                onDragEnd={() => setDragIdx(null)}>
                <button type="button" className="dtmGrip" aria-label={t('Arrastar {n}', { n: toolName(id) })} title={t('Arraste para ordenar')} style={{ touchAction: 'none' }} onPointerDown={onHandleDown(i)} onPointerMove={onHandleMove} onPointerUp={onHandleUp} onPointerCancel={onHandleUp}>⠿</button>
                <Ic n={TOOLS[id].icon} s={18} />
                <span className="dtmName">{toolName(id)}</span>
                <div className="dtmArrows">
                  <button type="button" className="ib sm" aria-label={t('Mover para a esquerda/antes: ') + toolName(id)} disabled={i === 0} onClick={() => move(i, i - 1)}><Ic n="up" s={15} /></button>
                  <button type="button" className="ib sm" aria-label={t('Mover para depois: ') + toolName(id)} disabled={i === list.length - 1} onClick={() => move(i, i + 1)}><Ic n="down" s={15} /></button>
                  <button type="button" className="ib sm dtmDel" aria-label={t('Remover da barra: ') + toolName(id)} title={t('Remover da barra')} onClick={() => remove(id)}><Ic n="close" s={15} /></button>
                </div>
              </div>
            ))}
            {!list.length && <p className="lbl">{t('A barra está vazia. Adicione ferramentas abaixo; «Mais» continua sempre disponível.')}</p>}
          </div>
        </Section>

        <Section title={t('Todas as ferramentas')} open icon="grid">
          <div className="dtmCatalog">
            {ALL_TOOL_IDS.map((id) => <button key={id} type="button" className={'dtmCatBtn' + (list.includes(id) ? ' on' : '') + (tool === id ? ' cur' : '')} aria-pressed={list.includes(id)} onClick={() => toggle(id)}>
              <Ic n={TOOLS[id].icon} s={20} /><span>{toolName(id)}</span><small>{list.includes(id) ? t('Na barra') : t('Adicionar')}</small>
            </button>)}
          </div>
        </Section>

        <Section title={t('Perfis guardados')} open icon="save">
          <div className="dtmProfSave">
            <input className="inp" value={profName} placeholder={t('Nome do perfil (ex.: Meu traço)')} aria-label={t('Nome do perfil')} onChange={(e) => setProfName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); saveProfile(); } }} />
            <button type="button" className="btn pri" onClick={saveProfile}><Ic n="save" s={15} />{t('Guardar perfil')}</button>
          </div>
          <div className="dtmProfs">
            {profiles.map((p) => (
              <div key={p.id} className="dtmProfRow">
                <button type="button" className="btn dtmProfApply" onClick={() => { setList([...p.tools]); useApp.getState().toast(t('Perfil «{n}» aplicado.', { n: p.name }), 'ok'); }}><span>{p.name}</span><small>{p.tools.length} {t('ferramentas')}</small></button>
                <button type="button" className="ib sm" aria-label={t('Apagar perfil: ') + p.name} onClick={() => setSettings({ toolProfiles: profiles.filter((x) => x.id !== p.id) })}><Ic n="trash" s={14} /></button>
              </div>
            ))}
            {!profiles.length && <p className="lbl">{t('Ainda não há perfis guardados. Monte a barra do seu jeito e toque em «Guardar perfil».')}</p>}
          </div>
          <button type="button" className="btn" onClick={() => setList(defaultDrawTools())}><Ic n="reset" s={15} />{t('Restaurar configuração original da barra')}</button>
        </Section>
      </div>
    </Modal>
  );
}

function DrawToolbar({ extension }: { extension?: ReactNode }) {
  const tool = useApp((s) => s.tool), drawTools = useApp((s) => s.settings.drawTools), mode = useApp((s) => s.mode), pid = useApp((s) => s.project?.id);
  const [menu, setMenu] = useState<{ top: number; left: number; maxHeight: number } | null>(null), [editing, setEditing] = useState(false);
  const [tempRecent, setTempRecent] = useState<ToolId | null>(null);
  const anchor = useRef<HTMLSpanElement>(null), popup = useRef<HTMLDivElement>(null);

  // Ferramenta temporária (1.3): ferramentas fora da barra aparecem destacadas enquanto relevantes, sem tocar no perfil.
  useEffect(() => { if (!drawTools.includes(tool)) setTempRecent(tool); }, [tool, drawTools]);
  useEffect(() => { setTempRecent(null); setMenu(null); }, [pid]);
  useEffect(() => { setTempRecent(null); }, [mode]);

  const choose = (id: ToolId) => useApp.getState().set({ tool: id, precision: false, spot: null, rigAdjust: false });
  const setSettings = useApp((s) => s.setSettings);
  const inBar = (id: ToolId) => drawTools.includes(id);
  const toggleBar = (id: ToolId) => setSettings({ drawTools: inBar(id) ? drawTools.filter((x) => x !== id) : [...drawTools, id] });

  useEffect(() => {
    if (!menu) return;
    const outside = (e: PointerEvent) => { if (!popup.current?.contains(e.target as Node) && !anchor.current?.contains(e.target as Node)) setMenu(null); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); setMenu(null); anchor.current?.querySelector('button')?.focus(); } };
    const close = () => setMenu(null);
    document.addEventListener('pointerdown', outside, true); window.addEventListener('keydown', key, true); window.addEventListener('resize', close);
    popup.current?.querySelector('button')?.focus({ preventScroll: true });
    return () => { document.removeEventListener('pointerdown', outside, true); window.removeEventListener('keydown', key, true); window.removeEventListener('resize', close); };
  }, [menu]);

  const more = () => {
    const r = anchor.current!.getBoundingClientRect(), desk = innerWidth >= 900, h = Math.min(desk ? 460 : Math.round(innerHeight * 0.58), innerHeight - 20, desk ? innerHeight - 20 : Math.max(170, r.top - 12));
    setMenu((old) => old ? null : { top: desk ? Math.min(r.top, innerHeight - h - 8) : Math.max(8, r.top - h - 6), left: Math.max(8, Math.min(innerWidth - 304, desk ? r.right + 7 : r.right - 296)), maxHeight: h });
  };

  const onDesktop = innerWidth >= 900 && Boolean(document.querySelector('aside.desktop-toolrail'));
  void onDesktop;
  // Lista da barra (já inclui defaults específicos de desktop/mobile e edições guardadas).
  const items = drawTools;
  const tempId = tempRecent && !inBar(tempRecent) ? tempRecent : (!inBar(tool) ? tool : null);

  const button = (id: ToolId) => <IBtn key={id} icon={TOOLS[id].icon} label={t(TOOLS[id].label)} fam={TOOLS[id].fam} on={tool === id}
    onClick={() => { choose(id); setMenu(null); }}
    onLong={(p) => {
      useApp.getState().set({ menu: { x: p.x, y: p.y, title: toolName(id), items: [
        inBar(id) ? { label: t('Remover esta ferramenta da barra'), icon: 'trash', run: () => toggleBar(id) } : { label: t('Fixar na barra de Desenho'), icon: 'plus', run: () => toggleBar(id) },
        { label: t('Personalizar barra e perfis…'), icon: 'settings', run: () => setEditing(true) },
      ] } });
    }} />;

  return <>
    <div className="bar bottom drawTools" role="toolbar" aria-label={t('Ferramentas')}>
      <div className="drawToolItems">{items.map(button)}</div>
      {tempId && <span className={'tempToolSlot' + (tool === tempId ? ' active' : '')} title={t('{n} (temporária — pressão longa para fixar ou remover)', { n: toolName(tempId) })}>
        <IBtn icon={TOOLS[tempId].icon} label={toolName(tempId) + ' (' + t('temporária') + ')'} fam={TOOLS[tempId].fam} on={tool === tempId} className="tempToolBtn"
          onClick={() => choose(tempId)} onLong={(p) => useApp.getState().set({ menu: { x: p.x, y: p.y, title: toolName(tempId) + ' · ' + t('temporária'), items: [
            { label: t('Fixar permanentemente na barra'), icon: 'plus', run: () => toggleBar(tempId) },
            { label: t('Personalizar barra e perfis…'), icon: 'settings', run: () => setEditing(true) },
            { label: t('Ocultar slot temporário'), icon: 'close', run: () => setTempRecent(null) },
          ] } })} />
      </span>}
      <span ref={anchor} className="moreTools"><IBtn icon="more" label={t('Mais ferramentas')} on={!!menu || !inBar(tool)} onClick={more} onLong={() => setEditing(true)} /></span>
      {extension}
      {menu && createPortal(<div className="drawToolMenu" role="dialog" aria-label={t('Mais ferramentas de desenho')} ref={popup} style={menu}>
        <header className="sheetHead drawToolMenuTitle"><b>{t('Mais ferramentas')}</b><button type="button" className="closeBtn" aria-label={t('Fechar ferramentas')} onClick={() => setMenu(null)}><Ic n="close" s={15} />{t('Fechar')}</button></header>
        {DRAW_MORE.map(([name, ids]) => <section key={name}><h3>{t(name)}</h3><div className="toolCells">{ids.map((id) => <div className="drawToolOption" key={id}>
          <button type="button" aria-pressed={tool === id} onClick={() => { choose(id); setMenu(null); anchor.current?.querySelector('button')?.focus({ preventScroll: true }); }}><Ic n={TOOLS[id].icon} s={20} /><span>{toolName(id)}</span></button>
          <button type="button" className={'barToggleBtn' + (inBar(id) ? ' on' : '')} aria-pressed={inBar(id)} aria-label={(inBar(id) ? t('Tirar da barra: ') : t('Adicionar à barra: ')) + toolName(id)} title={inBar(id) ? t('Na barra (toque para remover)') : t('Adicionar à sua barra')} onClick={() => toggleBar(id)}><Ic n={inBar(id) ? 'check' : 'plus'} s={15} /></button>
        </div>)}</div></section>)}
        <footer className="dtmFoot"><button type="button" className="btn pri" style={{ width: '100%' }} onClick={() => { setMenu(null); setEditing(true); }}><Ic n="settings" s={15} />{t('Personalizar barra e perfis…')}</button></footer>
      </div>, document.body)}
    </div>
    {editing && <DrawToolsModal onClose={() => setEditing(false)} />}
  </>;
}

export default function Toolbar({ extension }: { extension?: ReactNode }) {
  const mode = useApp((s) => s.mode);
  return mode === 'draw' ? <DrawToolbar extension={extension} /> : <VariantToolbar />;
}

function VariantToolbar() {
  const S = useUI(); const groups = MODE_GROUPS[S.mode]; const fav = S.settings.favTools.filter((id) => groups.some((i) => GROUPS[i].includes(id)) && !groups.some((i) => (GROUPS[i].includes(S.tool) ? S.tool : lastVariant[i] ?? GROUPS[i][0]) === id));
  const [fly, setFly] = useState<Fly | null>(null);
  const set = (id: ToolId) => { S.set({ tool: id, precision: false, spot: null, rigAdjust: false }); };
  const closeFly = useRef(() => setFly(null)).current;
  useEffect(() => { setFly(null); }, [S.mode]);
  return (
    <div className="bar bottom" style={{ overflowX: 'auto', flexWrap: 'nowrap', borderTop: '1px solid var(--line)', borderBottom: 0 }} role="toolbar" aria-label={t('Ferramentas')}>
      {fav.map((id) => <IBtn key={'f' + id} icon={TOOLS[id].icon} label={t(TOOLS[id].label)} fam={TOOLS[id].fam} on={S.tool === id} onClick={() => set(id)} dot />)}
      <div style={{ width: 1, height: 24, background: 'var(--line)', flex: 'none' }} />
      {MODE_GROUPS[S.mode].map((gi) => {
        const g = GROUPS[gi]; const cur = g.includes(S.tool) ? S.tool : lastVariant[gi] ?? g[0];
        const open = () => { const b = document.querySelector(`[data-tool-group="${gi}"] .ib`)?.getBoundingClientRect(); if (!b) return; setFly((v) => v?.gi === gi ? null : { gi, left: innerWidth >= 900 ? b.right + 26 : b.left, bottom: Math.max(6, innerWidth >= 900 ? innerHeight - b.bottom : innerHeight - b.top + 6) }); };
        return <span key={gi} data-tool-group={gi} style={{ display: 'contents' }}><IBtn icon={TOOLS[cur].icon} label={t(TOOLS[cur].label) + (g.length > 1 ? ' / ' + t('pressão longa: variantes') : '')} fam={TOOLS[cur].fam} on={g.includes(S.tool)} className={g.length > 1 ? 'hasVariants' : undefined} onClick={() => { if (g.length > 1 && cur === S.tool) return open(); lastVariant[gi] = cur; set(cur); setFly(null); }} onLong={g.length > 1 ? open : undefined} dot={g.length > 1} /></span>;
      })}
      {fly && <ToolFlyout fly={fly} cur={GROUPS[fly.gi].includes(S.tool) ? S.tool : lastVariant[fly.gi] ?? GROUPS[fly.gi][0]} fav={S.settings.favTools} close={closeFly}
        pick={(id) => { lastVariant[fly.gi] = id; set(id); setFly(null); }}
        toggleFav={(id) => { const all = S.settings.favTools; S.setSettings({ favTools: all.includes(id) ? all.filter((x) => x !== id) : [...all, id] }); }} />}
    </div>
  );
}
