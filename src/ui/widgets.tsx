import { isValidElement, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Ic } from './Icons';
import { t } from '../i18n';
import { createPortal } from 'react-dom';
import { useApp } from '../core/store';

export function IBtn({ icon, label, on, onClick, fam, sm, dot, disabled, onLong, className, title, text }: { icon: string; label?: string; on?: boolean; onClick?: (e: React.MouseEvent) => void; fam?: string; sm?: boolean; dot?: boolean; disabled?: boolean; onLong?: (e: { x: number; y: number }) => void; className?: string; title?: string; text?: string }) {
  const timer = useRef<any>(null), fired = useRef(false), sz = useApp((s) => s.settings.iconSize);
  const [tip,setTip] = useState<{x:number;y:number;below:boolean}|null>(null), dismiss = useRef<ReturnType<typeof setTimeout>|null>(null);
  const anchor=useRef({x:0,y:0,id:-1});
  const stop=()=>{clearTimeout(timer.current);anchor.current.id=-1};
  useEffect(()=>{const reset=()=>{stop();setTip(null)};window.addEventListener('blur',reset);return ()=>{stop();if(dismiss.current)clearTimeout(dismiss.current);window.removeEventListener('blur',reset)}},[]);
  const start=(e:React.PointerEvent)=>{
    fired.current=false;stop();setTip(null);if((!onLong&&(!label||e.pointerType!=='touch'))||!e.isPrimary||e.button!==0)return;
    const x=e.clientX,y=e.clientY;anchor.current={x,y,id:e.pointerId};
    const r=e.currentTarget.getBoundingClientRect();
    timer.current=setTimeout(()=>{fired.current=true;if(onLong){onLong({x,y});return;}const below=r.top<76;setTip({x:r.left+r.width/2,y:below?r.bottom:r.top,below});if(dismiss.current)clearTimeout(dismiss.current);dismiss.current=setTimeout(()=>setTip(null),1450);},420);
  };
  return (
    <><button type="button" className={`ib ${sm ? 'sm' : ''} ${on ? 'on' : ''} ${className ?? ''}`} style={fam ? ({ '--fam': `var(--c-${fam})` } as any) : undefined} title={title ?? label} aria-label={label} aria-pressed={on} disabled={disabled}
      aria-haspopup={onLong?'menu':undefined} onPointerDown={start} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop}
      onPointerMove={e=>{const a=anchor.current;if(a.id===e.pointerId&&Math.hypot(e.clientX-a.x,e.clientY-a.y)>12)stop()}}
      onContextMenu={e=>{const touch=(e.nativeEvent as PointerEvent).pointerType==='touch';if(touch||onLong||fired.current)e.preventDefault();if(!touch&&onLong&&!fired.current){stop();onLong({x:e.clientX,y:e.clientY});}}}
      onClick={(e) => { if (fired.current && e.detail !== 0) { fired.current = false; e.preventDefault(); e.stopPropagation(); return; } onClick?.(e); }}>
      <Ic n={icon} s={text?19:sz} />{text&&<span>{text}</span>}{dot && <span className="dot" />}
    </button>{tip && createPortal(<div className="iconTip" role="tooltip" data-below={tip.below} style={{left:`clamp(74px,${tip.x}px,100vw - 74px)`,top:tip.y}}>{label?.split(' / pressão')[0]}</div>, document.body)}</>
  );
}
export const Btn = ({ children, onClick, pri, dan, sm, disabled, icon, title, className }: { children?: ReactNode; onClick?: () => void; pri?: boolean; dan?: boolean; sm?: boolean; disabled?: boolean; icon?: string; title?: string; className?: string }) => (
  <button className={`btn ${pri ? 'pri' : ''} ${dan ? 'dan' : ''} ${sm ? 'sm' : ''} ${className ?? ''}`} onClick={onClick} disabled={disabled} title={title}>{icon && <Ic n={icon} s={16} />}{children}</button>
);
export const Seg = <T extends string | number>({ value, opts, onChange }: { value: T; opts: [T, string][]; onChange: (v: T) => void }) => (
  <div className="seg">{opts.map(([v, l]) => <button key={String(v)} aria-label={l} aria-pressed={v === value} className={v === value ? 'on' : ''} onClick={() => onChange(v)}>{l}</button>)}</div>
);
export const Section = ({ title, children, open = false, icon, right, id, dataSec }: { title: string; children: ReactNode; open?: boolean; icon?: string; right?: ReactNode; id?: string; dataSec?: string }) => {
  const [st, setSt] = useState(open), prev = useRef(open);
  useEffect(() => { if (prev.current !== open) { prev.current = open; setSt(open); } }, [open]);
  return <details id={id} data-sec={dataSec} className="sect" open={st} onToggle={(e) => { const v = e.currentTarget.open; setSt((cur) => (cur === v ? cur : v)); }}><summary>{icon && <Ic n={icon} s={16} />}<span className="flex-1">{title}</span>{right}<Ic n="chevD" s={14} /></summary><div className="body">{children}</div></details>;
};
export function Field({ label, children }: { label: string; children: ReactNode }) {
  const native = isValidElement(children) && ['input', 'select', 'textarea'].includes(String(children.type));
  const Wrapper = native ? 'label' : 'div';
  return <Wrapper className="row" role={native ? undefined : 'group'} aria-label={native ? undefined : label}><span className="lbl" style={{ width: 74, flex: 'none' }}>{label}</span>{children}</Wrapper>;
}

/** campo numérico com arrasto no rótulo e botão de keyframe */
export function Num({ label, value, onChange, step = 1, min, max, unit, keyed, onKey, anim, dec = 2, onCommit, compact = false }: { label: string; value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number; unit?: string; keyed?: boolean; onKey?: () => void; anim?: boolean; dec?: number; onCommit?: () => void; compact?: boolean }) {
  const drag = useRef<{ x: number; v: number } | null>(null);
  const [txt, setTxt] = useState<string | null>(null);
  const clampv = (v: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v));
  const shown = txt ?? String(+(+value).toFixed(dec));
  return (
    <div className={compact ? 'cnum' : 'row'} style={{ gap: 3 }}>
      <span className="lbl" style={compact ? { flex: 'none', touchAction: 'none', cursor: 'ew-resize', userSelect: 'none', fontSize: 11 } : { width: 62, flex: 'none', touchAction: 'none', cursor: 'ew-resize', userSelect: 'none' }} title={t('Arraste para ajustar')}
        onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); drag.current = { x: e.clientX, v: +value }; }}
        onPointerMove={(e) => { if (drag.current) onChange(clampv(+(drag.current.v + (e.clientX - drag.current.x) * step * (e.shiftKey ? 0.1 : 0.5)).toFixed(dec))); }}
        onPointerUp={() => { if (drag.current) { drag.current = null; onCommit?.(); } }}>{label}</span>
      <input className="inp" inputMode="decimal" aria-label={label} value={shown} style={{ textAlign: 'right', minWidth: 0 }}
        onFocus={(e) => { setTxt(String(+(+value).toFixed(dec))); e.target.select(); }}
        onChange={(e) => { setTxt(e.target.value); const v = parseFloat(e.target.value.replace(',', '.')); if (!isNaN(v)) onChange(clampv(v)); }}
        onBlur={() => { setTxt(null); onCommit?.(); }} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'ArrowUp') { e.preventDefault(); onChange(clampv(+value + step)); } if (e.key === 'ArrowDown') { e.preventDefault(); onChange(clampv(+value - step)); } }} />
      {unit && <span className="lbl" style={{ width: 14 }}>{unit}</span>}
      {anim !== false && onKey && <button className="ib sm" style={{ '--fam': 'var(--c-cam)', width: 24, height: 24 } as any} onClick={onKey} aria-label={t('Alternar keyframe')} title={t('Alternar keyframe')}><Ic n="key" s={14} style={{ fill: keyed ? 'currentColor' : 'none', color: keyed ? 'var(--c-cam)' : 'var(--mute)' }} /></button>}
    </div>
  );
}

/** Controle combinado para Propriedades: rótulo completo, slider adequado ao toque, campo digitável e chave. */
export function SliderNum({ label, value, onChange, onCommit, min, max, step = 1, unit, dec = 1, mul = 1, keyed, onKey, anim, hardMin, hardMax }: {
  label: string; value: number; onChange: (v: number) => void; onCommit?: () => void;
  min: number; max: number; step?: number; unit?: string; dec?: number; mul?: number;
  keyed?: boolean; onKey?: () => void; anim?: boolean; hardMin?: number; hardMax?: number;
}) {
  const [txt, setTxt] = useState<string | null>(null);
  const raw = Number.isFinite(+value) ? +value : 0;
  const disp = raw * mul;
  const clampHard = (d: number) => Math.min(hardMax ?? Infinity, Math.max(hardMin ?? -Infinity, d));
  const slVal = Math.min(max, Math.max(min, disp));
  const pct = max > min ? `${((slVal - min) / (max - min)) * 100}%` : '0%';
  const shown = txt ?? String(+(disp).toFixed(dec));
  return (
    <div className="snum">
      <div className="snumTop">
        <span className="snumLbl">{label}</span>
        <div className="snumVal">
          <input className="inp snumInp" inputMode="decimal" aria-label={label} value={shown}
            onFocus={(e) => { setTxt(String(+(disp).toFixed(dec))); e.target.select(); }}
            onChange={(e) => { setTxt(e.target.value); const v = parseFloat(e.target.value.replace(',', '.')); if (!isNaN(v)) onChange(clampHard(v) / mul); }}
            onBlur={() => { setTxt(null); onCommit?.(); }}
            onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'ArrowUp') { e.preventDefault(); onChange(clampHard(disp + step) / mul); } if (e.key === 'ArrowDown') { e.preventDefault(); onChange(clampHard(disp - step) / mul); } }} />
          {unit && <span className="snumUnit">{unit}</span>}
          {anim !== false && onKey && <button type="button" className={'ib sm snumKey' + (keyed ? ' on' : '')} style={{ '--fam': 'var(--c-cam)' } as any} onClick={onKey} aria-label={t('Alternar keyframe') + ': ' + label} title={t('Alternar keyframe')}><Ic n="key" s={14} style={{ fill: keyed ? 'currentColor' : 'none', color: keyed ? 'var(--c-cam)' : 'var(--mute)' }} /></button>}
        </div>
      </div>
      <input type="range" className="snumRange" aria-label={label} min={min} max={max} step={step} value={slVal}
        style={{ '--p': pct } as any}
        onChange={(e) => onChange(clampHard(+e.target.value) / mul)}
        onPointerUp={() => onCommit?.()} onPointerCancel={() => onCommit?.()} onKeyUp={() => onCommit?.()} />
    </div>
  );
}

export function useOutside(ref: React.RefObject<HTMLElement | null>, cb: () => void) {
  useEffect(() => { const f = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) cb(); }; document.addEventListener('pointerdown', f, true); return () => document.removeEventListener('pointerdown', f, true); });
}
export function Pop({ x, y, onClose, children, w = 240 }: { x: number; y: number; onClose: () => void; children: ReactNode; w?: number }) {
  const ref = useRef<HTMLDivElement>(null); useOutside(ref, onClose);
  const [pos, setPos] = useState({ left: x, top: y });
  useLayoutEffect(() => { const r = ref.current!.getBoundingClientRect(); setPos({ left: Math.max(4, Math.min(x, innerWidth - r.width - 4)), top: Math.max(4, Math.min(y, innerHeight - r.height - 4)) }); }, [x, y]);
  return <div ref={ref} className="pop" style={{ ...pos, width: w, maxHeight: '80dvh', overflow: 'auto' }}>{children}</div>;
}
export function Modal({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocus = useRef(document.activeElement as HTMLElement | null);
  useEffect(() => {
    const node = dialogRef.current;
    if (node && !node.contains(document.activeElement)) node.focus({ preventScroll: true });
    return () => { previousFocus.current?.focus({ preventScroll: true }); };
  }, []);
  useEffect(() => { const f = (e: KeyboardEvent) => {
    if (e.key === 'Escape') onClose();
    if (e.key !== 'Tab' || !dialogRef.current) return;
    const items = Array.from(dialogRef.current.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),textarea,select,summary,[tabindex="0"]')).filter(el => el.offsetParent !== null);
    const first = items[0], last = items.at(-1);
    if (e.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) { e.preventDefault(); last?.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
  }; addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, [onClose]);
  return (
    <div className="modal-bg" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal" ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} style={wide ? { width: 'min(100%, 980px)' } : undefined}>
        <div className="mh"><span className="flex-1">{title}</span><button type="button" className="closeBtn" aria-label={t('Fechar')} onClick={onClose}><Ic n="close" s={15} />{t('Fechar')}</button></div>
        <div className="mb">{children}</div>
        {footer && <div className="mf">{footer}</div>}
      </div>
    </div>
  );
}
export function ContextMenu() {
  const m = useApp((s) => s.menu), set = useApp((s) => s.set);
  const ref = useRef<HTMLDivElement>(null); useOutside(ref, () => m && set({ menu: null }));
  const [pos, setPos] = useState({ left: 0, top: 0 });
  useEffect(() => { const close = (e: KeyboardEvent) => { if (e.key === 'Escape') set({ menu: null }); }; if (m) addEventListener('keydown', close); return () => removeEventListener('keydown', close); }, [m, set]);
  useLayoutEffect(() => { if (m && ref.current) { const r = ref.current.getBoundingClientRect();
    // Com rato, o menu abre para baixo a partir do cursor; no toque continua acima do dedo.
    if (matchMedia('(pointer:fine)').matches && m.y + r.height + 4 < innerHeight) { setPos({ left: Math.max(4, Math.min(m.x, innerWidth - r.width - 4)), top: m.y + 2 }); return; }
    setPos({ left: Math.max(4, Math.min(m.x - 10, innerWidth - r.width - 4)), top: Math.max(4, Math.min(m.y - r.height - 12 < 4 ? m.y + 12 : m.y - r.height - 12, innerHeight - r.height - 4)) }); } }, [m]);
  if (!m) return null;
  return (
    <><div style={{position:'fixed',inset:0,zIndex:998}} onPointerDown={e=>{e.stopPropagation();set({menu:null})}}/><div ref={ref} className="pop quickMenu" role="menu" aria-label={m.title ?? t('Menu')} style={{ ...pos }}>
      <header className="sheetHead"><b>{m.title ?? t('Menu')}</b><button type="button" className="closeBtn quickClose" onClick={()=>set({menu:null})}><Ic n="close" s={15} />{t('Fechar')}</button></header>
      <div className="quickItems">{m.items.map((it, i) => <button key={i} type="button" role={it.on === undefined ? 'menuitem' : 'menuitemcheckbox'} aria-checked={it.on} disabled={it.off} className="btn" data-sep={it.sep || undefined} data-danger={it.danger || undefined} onClick={() => { set({ menu: null }); it.run(); }}>{it.icon && <Ic n={it.icon} s={17} />}<span>{it.label}{it.hint && <small>{it.hint}</small>}</span>{it.on && <Ic n="check2" s={15} />}</button>)}</div>
    </div></>
  );
}
export function Toasts() {
  const ts = useApp((s) => s.toasts);
  return <div className="toasts" style={{ position: 'fixed', left: 0, right: 0, bottom: 'calc(var(--ctl) * 2 + 20px)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, zIndex: 80, pointerEvents: 'none' }}>{ts.map((x) => <div key={x.id} className={`toast ${x.kind}`} role="status">{x.msg}</div>)}</div>;
}
export const Empty = ({ children }: { children: ReactNode }) => <div className="lbl" style={{ padding: 14, textAlign: 'center' }}>{children}</div>;
export function Hint({ children }: { children: ReactNode }) {
  const learn = useApp((s) => s.settings.learn);
  return learn ? <details className="hint-detail"><summary><Ic n="info" s={13} />{t('Dica')}</summary><p>{children}</p></details> : null;
}
