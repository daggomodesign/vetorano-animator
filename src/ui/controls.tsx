// Controlos partilhados pelos painéis da 1.0.0, pensados primeiro para o dedo: alvos de 40 px ou mais, valores que se arrastam,
// se acertam passo a passo (− +) ou se escrevem, e um único passo no histórico por gesto.
import { useRef, useState, type ReactNode } from 'react';
import { useApp } from '../core/store';
import type { Project } from '../core/types';
import { clamp } from '../core/util';
import { t } from '../i18n';
import { Ic } from './Icons';

const st = () => useApp.getState();
/** `mul`: fator entre o valor guardado e o que se mostra (100 para percentagens). */
export function Slide({ label, value, min, max, step = 0.05, mul = 1, dec = 0, unit = '', on, end, hint, zero }: { label: string; value: number; min: number; max: number; step?: number; mul?: number; dec?: number; unit?: string; on: (p: Project, v: number) => void; end: string; hint?: string; /** texto para o valor zero */ zero?: string }) {
  const live = useRef(false), [txt, setTxt] = useState<string | null>(null), show = zero && Math.abs(value) < step / 2 ? zero : `${(value * mul).toFixed(dec).replace('.', ',')}${unit}`;
  const go = (v: number) => { if (!live.current) { st().begin(); live.current = true; } st().live((p) => on(p, v)); }, done = () => { if (live.current) { live.current = false; st().end(end); } };
  const nudge = (d: number) => { const v = clamp(Math.round((value + d * step) / step) * step, min, max); st().mutate(end, (p) => on(p, +v.toFixed(5))); };
  return <div className="v1Slide" title={hint}>
    <div className="v1SlideTop"><span>{label}</span>{txt === null ? <button type="button" className="v1Val" aria-label={`${label}: ${show}. ${t('Escrever valor')}`} onClick={() => setTxt((value * mul).toFixed(dec))}>{show}</button>
      : <input className="inp v1ValIn" autoFocus inputMode="decimal" aria-label={label} value={txt} onFocus={(e) => e.target.select()} onChange={(e) => setTxt(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setTxt(null); }} onBlur={() => { const n = parseFloat(txt.replace(',', '.')); setTxt(null); if (Number.isFinite(n)) st().mutate(end, (p) => on(p, clamp(n / mul, min, max))); }} />}</div>
    <div className="v1SlideRow"><button type="button" className="v1Step" aria-label={`${label} −`} disabled={value <= min + 1e-9} onClick={() => nudge(-1)}>−</button>
      <input type="range" min={min} max={max} step={step} value={clamp(value, min, max)} aria-label={label} aria-valuetext={show} style={{ '--p': `${((clamp(value, min, max) - min) / (max - min)) * 100}%` } as any} onChange={(e) => go(+e.target.value)} onPointerUp={done} onPointerCancel={done} onKeyUp={done} onBlur={done} />
      <button type="button" className="v1Step" aria-label={`${label} +`} disabled={value >= max - 1e-9} onClick={() => nudge(1)}>+</button></div>
  </div>;
}
export function Chips<T extends string>({ value, opts, onChange, label, small }: { value: T | null; opts: readonly (readonly [T, string, string?])[]; onChange: (v: T) => void; label: string; small?: boolean }) {
  return <div className={'v1Chips' + (small ? ' small' : '')} role="group" aria-label={label}>{opts.map(([v, n, ic]) => <button key={v} type="button" className={value === v ? 'on' : ''} aria-pressed={value === v} onClick={() => onChange(v)}>{ic && <Ic n={ic} s={16} />}{n}</button>)}</div>;
}
export const Toggle = ({ on, label, onChange, hint }: { on: boolean; label: string; onChange: (v: boolean) => void; hint?: string }) => <button type="button" className={'v1Toggle' + (on ? ' on' : '')} role="switch" aria-checked={on} title={hint} onClick={() => onChange(!on)}><i /><span>{label}{hint && <small>{hint}</small>}</span></button>;
export const Row = ({ children }: { children: ReactNode }) => <div className="v1Row">{children}</div>;
const sec = (f: number, fps: number) => (f / fps).toFixed(2).replace('.', ',');

/** Faixa de tempo: arrasta-se inteira ou pelas pontas. `len` 0 significa «até ao fim». */
export function SpanBar({ total, from, len, fps, head, on, end, min = 1, wave, label, base = 0, free }: { total: number; from: number; len: number; fps: number; head?: number | null; on: (p: Project, from: number, len: number, edge: 'a' | 'b' | 'm') => void; end: string; min?: number; wave?: number[] | null; label: string; /** primeiro quadro mostrado */ base?: number; /** pode ultrapassar as bordas */ free?: boolean }) {
  const box = useRef<HTMLDivElement>(null), g = useRef<{ m: 'a' | 'b' | 'm'; x: number; f: number; l: number; on: boolean } | null>(null), L = len > 0 ? len : Math.max(min, total - from), T = Math.max(1, total), a = ((from - base) / T) * 100, w = (L / T) * 100;
  const down = (m: 'a' | 'b' | 'm') => (e: React.PointerEvent) => { if (e.button) return; e.preventDefault(); e.stopPropagation(); (e.currentTarget as Element).setPointerCapture(e.pointerId); g.current = { m, x: e.clientX, f: from, l: L, on: false }; };
  const move = (e: React.PointerEvent) => { const q = g.current; if (!q) return; const d = Math.round(((e.clientX - q.x) / (box.current?.clientWidth || 1)) * T); if (!q.on) { if (Math.abs(e.clientX - q.x) < 3) return; q.on = true; st().begin(); } const hi = free ? Infinity : base + T; let f = q.f, l = q.l; if (q.m === 'a') { f = clamp(q.f + d, 0, q.f + q.l - min); l = q.l + q.f - f; } else if (q.m === 'b') l = clamp(q.l + d, min, hi - q.f); else f = clamp(q.f + d, 0, Math.max(0, hi - q.l)); st().live((p) => on(p, f, l, q.m)); };
  const up = () => { const q = g.current; g.current = null; if (q?.on) st().end(end); }, set = (f: number, l: number, m: 'a' | 'b' | 'm') => st().mutate(end, (p) => on(p, Math.max(0, f), Math.max(min, l), m));
  const ev = { onPointerMove: move, onPointerUp: up, onPointerCancel: up }, tick = Math.max(1, Math.ceil(T / fps / 12));
  return <div className="v1Span">
    <div className="v1Track" ref={box} aria-label={label} role="group">{Array.from({ length: Math.floor(T / fps / tick) + 1 }, (_, i) => <i key={i} className="v1Tick" style={{ left: `${((i * tick * fps) / T) * 100}%` }} />)}
      <div className="v1Clip" style={{ left: `${a}%`, width: `${w}%` }} onPointerDown={down('m')} {...ev}>{wave && <svg viewBox={`0 0 ${wave.length} 20`} preserveAspectRatio="none" aria-hidden="true"><path d={wave.map((v, i) => `M${i} ${10 - v * 9}V${10 + v * 9}`).join('')} stroke="currentColor" strokeWidth=".8" vectorEffect="non-scaling-stroke" /></svg>}</div>
      <b className="v1Grip" style={{ left: `${clamp(a, 0, 100)}%` }} onPointerDown={down('a')} {...ev} /><b className="v1Grip end" style={{ left: `${clamp(a + w, 0, 100)}%` }} onPointerDown={down('b')} {...ev} />{head !== undefined && head !== null && head >= base && head <= base + T && <u style={{ left: `${((head - base) / T) * 100}%` }} />}</div>
    <div className="v1SpanNums"><Nudge label={t('Começa')} text={`Q${from + 1} · ${sec(from, fps)} s`} dec={() => set(from - 1, len > 0 ? L + 1 : 0, 'a')} inc={() => set(from + 1, len > 0 ? Math.max(min, L - 1) : 0, 'a')} /><Nudge label={t('Dura')} text={len > 0 ? `${L} q · ${sec(L, fps)} s` : t('até ao fim')} dec={() => set(from, L - 1, 'b')} inc={() => set(from, L + 1, 'b')} /></div>
  </div>;
}
export const Nudge = ({ label, text, dec, inc }: { label: string; text: string; dec: () => void; inc: () => void }) => <span className="v1Nudge"><button type="button" aria-label={`${label} −`} onClick={dec}>−</button><span><small>{label}</small>{text}</span><button type="button" aria-label={`${label} +`} onClick={inc}>+</button></span>;
/** Cartão que se abre: um de cada vez, para o painel nunca ficar maior do que o ecrã. */
export function Card({ title, sub, open, onOpen, right, children, dim, kind }: { title: ReactNode; sub?: ReactNode; open: boolean; onOpen: () => void; right?: ReactNode; children?: ReactNode; dim?: boolean; kind?: string }) {
  return <section className={'v1Card' + (open ? ' open' : '') + (dim ? ' dim' : '')} data-card={kind}><header><button type="button" className="v1CardHead" aria-expanded={open} onClick={onOpen}><Ic n={open ? 'chevD' : 'chevR'} s={15} /><span><b>{title}</b>{sub && <small>{sub}</small>}</span></button>{right}</header>{open && <div className="v1CardBody">{children}</div>}</section>;
}
