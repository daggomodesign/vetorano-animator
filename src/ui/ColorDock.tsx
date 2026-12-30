import { createContext, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../core/store';
import type { Project } from '../core/types';
import { colorAlpha, hex2rgb, hsl2hex, normColor, PALETTES, rgb2hex, rgb2hsl, rgbHex, withAlpha } from '../engine/color';
import { t } from '../i18n';
import ColorWheel from './ColorWheel';
import { Ic } from './Icons';

type Entry = { value: string; label?: string; base?: string; allowNone?: boolean; onChange: (c: string) => void; onCommit?: () => void; target?: 'fill'|'stroke' };
const Dock = createContext<{
  active: string | null; setActive: (id: string | null) => void;
  host: HTMLDivElement | null; setHost: (node: HTMLDivElement | null) => void;
  above: boolean; setAbove: (v: boolean) => void;
  mobile: boolean; side: boolean; collapsed: boolean; setCollapsed: (v: boolean) => void;
  recent: string[]; remember: (c: string) => void;
} | null>(null);

export function ColorDockProvider({ mobile, children }: { mobile: boolean; children: ReactNode }) {
  const [active, setActive] = useState<string | null>(null), [host, setHost] = useState<HTMLDivElement | null>(null);
  const [above, setAbove] = useState(false), [collapsed, setCollapsed] = useState(false);
  const [side,setSide]=useState(()=>matchMedia('(min-width:600px) and (max-height:560px)').matches);
  const [recent, setRecent] = useState<string[]>(() => {
    try { const colors = JSON.parse(localStorage.getItem('va-recent-colors') || '[]'); return Array.isArray(colors) ? colors.filter(x => typeof x === 'string').slice(0, 12) : []; } catch { return []; }
  });
  const remember = (c: string) => { if (c !== 'none') setRecent(r => [c, ...r.filter(x => x !== c)].slice(0, 12)); };
  useEffect(() => { try { localStorage.setItem('va-recent-colors', JSON.stringify(recent)); } catch { /* optional */ } }, [recent]);
  useEffect(()=>{const m=matchMedia('(min-width:600px) and (max-height:560px)'),update=()=>setSide(m.matches);m.addEventListener('change',update);return ()=>m.removeEventListener('change',update);},[]);
  return <Dock.Provider value={{ active, setActive, host, setHost, above, setAbove, mobile, side, collapsed, setCollapsed, recent, remember }}>{children}</Dock.Provider>;
}

export function ColorDockSlot() {
  const dock = useContext(Dock)!;
  return <div id="studio-colors" ref={dock.setHost} className={'colorDock' + (dock.above ? ' above' : '') + (dock.collapsed ? ' folded' : '')} hidden={!dock.active} />;
}

function useColors(project: Project | null, enabled: boolean) {
  return useMemo(() => {
    if (!project || !enabled) return [];
    const used = new Set<string>();
    const add = (v: unknown) => { if (typeof v === 'string' && v !== 'none') used.add(normColor(v)); };
    for (const scene of project.scenes) for (const shot of scene.shots) {
      add(shot.bg);
      for (const o of shot.objects) {
        if (o.d.paint?.k !== 'none') add(o.p.fill);
        if (['linear', 'radial', 'pattern'].includes(o.d.paint?.k)) { add(o.p.fill2); add(o.d.paint.mid); }
        if (o.p.strokeWidth > 0) add(o.p.stroke);
        if (o.d.stroke?.w2 > 0) add(o.d.stroke.c2);
        for (const k of ['fill', 'fill2', 'stroke']) for (const key of shot.tracks[o.id]?.[k]?.k ?? []) add(key.v);
      }
    }
    return [...used];
  }, [project, enabled]);
}

export function ColorField(props: Entry) { return <ColorFields entries={[props]} />; }

export function ColorFields({ entries, compact = false }: { entries: Entry[]; compact?: boolean }) {
  const dock = useContext(Dock), id = useId(), [selected, setSelected] = useState(0);
  const self = useRef(dock); self.current = dock;
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const active = dock?.active === id;
  useEffect(() => () => { if (self.current?.active === id) self.current.setActive(null); }, [id]);
  const choose = (i: number, keyboard = false) => {
    setSelected(i); dock?.setActive(id); dock?.setCollapsed(false);
    const target = entries[i].target;
    if (target) useApp.getState().set({colorTarget:target});
    if (keyboard) requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('#studio-colors button')?.focus());
  };
  return <>
    {entries.map((entry, i) => <button type="button" key={entry.label ?? i} ref={el => { buttons.current[i] = el; }} className={"colorSwatch btn sm" + (compact ? " compactSwatch" : "")} aria-label={entry.label || t('Cor')} aria-controls="studio-colors" aria-expanded={active && selected === i && !dock?.collapsed} title={entry.label || t('Cor')} onClick={e => choose(i, e.detail === 0)}>
      <span className={'colorSample checker' + (entry.value === 'none' ? ' noPaint' : '')}><span style={{ background: entry.value === 'none' ? 'transparent' : entry.value }} /></span>
      {entry.target && !compact && <span>{entry.label}</span>}
    </button>)}
    {active && dock?.host && createPortal(<ColorEditor entries={entries} selected={selected} choose={choose} close={() => { dock.setActive(null); buttons.current[selected]?.focus({preventScroll:true}); }} />, dock.host)}
  </>;
}

const Channel = ({ short, label, value, max, change, commit }: { short: string; label: string; value: number; max: number; change: (v: number) => void; commit: () => void }) => (
  <label className="colorChannel"><span>{short}</span><input type="range" aria-label={label} min="0" max={max} value={Math.round(value)} onChange={e => change(+e.target.value)} onPointerUp={commit} onPointerCancel={commit} onBlur={commit} onKeyUp={commit} /><output>{Math.round(value)}{max === 100 ? '%' : ''}</output></label>
);

function ColorEditor({ entries, selected, choose, close }: { entries: Entry[]; selected: number; choose: (i: number) => void; close: () => void }) {
  const dock = useContext(Dock)!, entry = entries[selected] ?? entries[0], ref = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<'color'|'channels'|'palettes'>('color'), [draft, setDraft] = useState<string|null>(null);
  const latest = useRef({entry,dock,close}); latest.current = {entry,dock,close};
  const pending = useRef<string | null>(null);
  const commit = useRef(() => {
    if (pending.current === null) return;
    const color = pending.current; pending.current = null;
    latest.current.entry.onCommit?.(); latest.current.dock.remember(color);
  }).current;
  useEffect(() => {
    const outside = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) commit(); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && ref.current?.contains(e.target as Node)) { e.stopImmediatePropagation(); commit(); latest.current.close(); } };
    document.addEventListener('pointerdown', outside, true); window.addEventListener('keydown', esc, true);
    return () => { commit(); document.removeEventListener('pointerdown', outside, true); window.removeEventListener('keydown', esc, true); };
  }, [commit]);
  const apply = (color: string, immediate = false) => { pending.current = color; entry.onChange(color); if (immediate) commit(); };
  const project = useApp(s => s.project);
  const used = useColors(project, tab === 'palettes' && !dock.collapsed);
  const value = entry.value, rgbOnly = rgbHex(value === 'none' ? entry.base || '#000000' : value);
  const rgb = hex2rgb(rgbOnly), hsl = rgb2hsl(...rgb), alpha = value === 'none' ? colorAlpha(entry.base || '#000000') : colorAlpha(value);
  const chroma = (c: string) => apply(withAlpha(c, alpha));
  const moveLabel = dock.side ? (dock.above?'Mover painel para a direita':'Mover painel para a esquerda') : (dock.above?'Mover painel para baixo':'Mover painel para cima');
  const swatches = (colors: string[], label: string) => colors.length > 0 && <div className="colorSwatches"><span className="lbl">{label}</span><div>{[...new Set(colors)].map(c => <button key={c} type="button" className="checker" title={c} aria-label={`${label}: ${c}`} onClick={() => apply(c, true)}><i style={{ background:c }} /></button>)}</div></div>;
  return <section className="colorEditor" ref={ref} aria-label={t('Editor de cores')}>
    <header className="colorHead">
      <div className="colorTargets">
        {entries.length > 1 ? entries.map((field,i) => <button type="button" key={field.label} aria-pressed={selected === i} onClick={() => { commit(); setDraft(null); choose(i); }}>{field.label}</button>) : <strong>{entry.label || t('Cor')}</strong>}
      </div>
      {dock.mobile && <button type="button" className="colorIcon" title={moveLabel} aria-label={moveLabel} onClick={() => dock.setAbove(!dock.above)}><Ic n={dock.side?(dock.above?'right':'left'):(dock.above?'down':'up')} s={17}/></button>}
      <button type="button" className="colorIcon" title={dock.collapsed ? 'Expandir cores' : 'Recolher cores'} aria-label={dock.collapsed ? 'Expandir cores' : 'Recolher cores'} aria-expanded={!dock.collapsed} onClick={() => { commit();setDraft(null);dock.setCollapsed(!dock.collapsed); }}><Ic n={dock.collapsed ? 'chevR' : 'chevD'} s={17}/></button>
      <button type="button" className="colorIcon" aria-label="Fechar cores" title="Fechar cores" onClick={() => { commit();close(); }}><Ic n="close" s={17}/></button>
    </header>
    {!dock.collapsed && <>
      <div className="colorSections" role="group" aria-label="Controles de cor">{([['color','Cor'],['channels','RGB / HSL'],['palettes','Paletas']] as const).map(([key,label]) => <button type="button" key={key} aria-pressed={key === tab} onClick={() => { commit();setDraft(null);setTab(key); }}>{t(label)}</button>)}</div>
      <div className="colorScroll" key={tab}>
        {tab === 'color' && <div className="colorMain">
          <ColorWheel value={rgbOnly} change={chroma} commit={commit}/>
          <div className="colorInputs">
            <div className="colorHex"><label className="lbl" htmlFor="paint-hex">HEX</label><input type="color" value={rgbOnly} onChange={e => chroma(e.target.value)} onBlur={commit} onInput={e=>chroma(e.currentTarget.value)} aria-label={t('Seletor de cor')} /><input id="paint-hex" className="inp" autoCapitalize="off" spellCheck={false} value={draft ?? value} onChange={e => { const v = e.target.value; setDraft(v); if (/^#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/i.test(v.trim())) apply(normColor(v)); }} onBlur={() => { commit(); setDraft(null); }} onKeyDown={e => { if(e.key === 'Enter') e.currentTarget.blur(); }} aria-label="HEX" /></div>
            <Channel short="A" label="Alfa da cor" value={alpha * 100} max={100} change={v => apply(withAlpha(rgbOnly,v/100))} commit={commit}/>
            {entry.allowNone && <button type="button" className="btn sm withoutPaint" aria-pressed={value === 'none'} onClick={() => apply('none',true)}>{t('Nenhum')}</button>}
            {swatches(dock.recent.slice(0,4),'Recentes')}
          </div>
        </div>}
        {tab === 'channels' && <div className="colorChannels">
          {['Vermelho','Verde','Azul'].map((label,i) => <Channel key={label} short={['R','G','B'][i]} label={label} value={rgb[i]} max={255} change={v => { const next = [...rgb] as typeof rgb; next[i]=v; chroma(rgb2hex(...next)); }} commit={commit}/>)}
          {['Matiz','Saturação','Luminosidade'].map((label,i) => <Channel key={label} short={['H','S','L'][i]} label={label} value={hsl[i]} max={i === 0 ? 360 : 100} change={v => { const next = [...hsl] as typeof hsl; next[i]=v; chroma(hsl2hex(...next)); }} commit={commit}/>)}
        </div>}
        {tab === 'palettes' && <div className="colorPalettes">
          {swatches(dock.recent,'Recentes')}{swatches(project?.palette ?? [],t('Cores do projeto'))}{swatches(used,'Usadas na arte')}
          {project && <button className="btn sm" disabled={value==='none'} onClick={() => { commit();useApp.getState().mutate('Adicionar cor à paleta', p => { if (!p.palette.includes(value)) p.palette.push(value); }); }}>{t('Guardar cor no projeto')}</button>}
          {Object.entries(PALETTES).map(([name,colors]) => <div key={name}>{swatches(colors,name)}</div>)}
        </div>}
      </div>
    </>}
  </section>;
}