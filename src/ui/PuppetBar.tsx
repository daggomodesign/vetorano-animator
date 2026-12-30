// Régua de partes: a cruzeta da Marionete. Todos os cards numa só faixa, encostada ao palco em vez de por cima dele: o
// desenho encolhe um pouco e nunca fica tapado. A pega ⠿ leva a régua para cima, para baixo ou para um ponto do palco.
//
//   · deslizar de lado percorre as partes; tocar escolhe; puxar um card para dentro do palco puxa a corda;
//   · a parte escolhida traz girar, mover e tamanho, para mexer nela sem pôr o dedo em cima do desenho.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Settings } from '../core/store';
import { clamp } from '../core/util';
import { t } from '../i18n';
import { Ic } from './Icons';
import type { PupPart } from './Puppet';

export const GRIPS: Record<string, [string, string]> = { puprot: ['turnPart', 'Girar'], pupmove: ['movePart', 'Mover'], pupscale: ['sizePart', 'Tamanho'] };
export const Dots = () => <svg width="10" height="16" fill="currentColor" aria-hidden="true"><path d="M1 2h3v3H1zM6 2h3v3H6zM1 7h3v3H1zM6 7h3v3H6zM1 12h3v3H1zM6 12h3v3H6z" /></svg>;
type Dock = Settings['pupDock'];

export function PuppetBar({ items, dock, onDock, grips, angle, held, idle, keyedIds, onPick, onNudge, before, options, fixed, onPointerDown, onPointerMove, onPointerUp }: {
  items: PupPart[]; dock: Dock; onDock: (d: Dock) => void; grips: (id: string) => string[]; angle: (id: string) => number; /** parte a ser puxada */ held?: string | null; /** a reproduzir: ocupa o lugar mas não se vê nem responde */ idle?: boolean; /** partes com chave no quadro atual */ keyedIds?: Set<string>; onPick: (id: string) => void; onNudge: (id: string, by: number) => void; before?: ReactNode; options: ReactNode; /** RC10, telemóvel: presa em cima, sem pega de mudar de lugar */ fixed?: boolean;
  onPointerDown: (e: React.PointerEvent) => void; onPointerMove: (e: React.PointerEvent) => void; onPointerUp: (e: React.PointerEvent) => void;
}) {
  const box = useRef<HTMLDivElement>(null), list = useRef<HTMLDivElement>(null), from = useRef<{ x: number; y: number; id: number } | null>(null), [move, setMove] = useState<{ x: number; y: number; near: 'top' | 'bottom' | null } | null>(null);
  const at: Dock = fixed ? 'top' : dock, picked = items.find((i) => i.sel)?.id, free = Array.isArray(at), where = free ? 'free' : at;
  // Escolheu a parte no palco: a régua vai até ela.
  useEffect(() => { const l = list.current, el = picked && l?.querySelector<HTMLElement>(`[data-part="${CSS.escape(picked)}"]`); if (l && el) l.scrollTo({ left: el.offsetLeft - Math.max(8, (l.clientWidth - el.offsetWidth) / 2), behavior: 'smooth' }); }, [picked, items.length]);
  const spot = (e: React.PointerEvent) => { const s = box.current!.parentElement!.getBoundingClientRect(); return { y: e.clientY - s.top, h: s.height }; };
  const grab = (e: React.PointerEvent) => { if (e.button) return; from.current = { x: e.clientX, y: e.clientY, id: e.pointerId }; e.currentTarget.setPointerCapture(e.pointerId); setMove({ x: 0, y: 0, near: null }); };
  const drag = (e: React.PointerEvent) => { const f = from.current; if (!f || f.id !== e.pointerId) return; const { y, h } = spot(e); setMove({ x: e.clientX - f.x, y: e.clientY - f.y, near: y < 58 ? 'top' : y > h - 58 ? 'bottom' : null }); };
  const drop = (e: React.PointerEvent) => {
    const f = from.current; if (!f || f.id !== e.pointerId) return; from.current = null; const m = move; setMove(null); if (e.type !== 'pointerup' || !m) return;
    if (Math.hypot(m.x, m.y) < 6) return onDock(dock === 'top' ? 'bottom' : 'top'); // toque simples: passa para o outro lado
    if (m.near) return onDock(m.near); const s = box.current!.parentElement!.getBoundingClientRect(), b = box.current!.getBoundingClientRect();
    onDock([clamp((b.left - s.left) / Math.max(1, s.width - b.width), 0, 1), clamp((b.top - s.top) / Math.max(1, s.height - b.height), 0, 1)]);
  };
  const key = (e: React.KeyboardEvent) => { const d = ({ ArrowUp: 'top', ArrowDown: 'bottom' } as const)[e.key as 'ArrowUp']; if (d) { e.preventDefault(); e.stopPropagation(); onDock(d); } };
  return <>
    {move?.near && <i className="pupEdge" data-side={move.near} aria-hidden="true" />}
    <div ref={box} className="pupBar" data-puppet="" data-fixed={fixed || undefined} data-dock={where} data-moving={!!move || undefined} data-idle={idle || undefined} role="group" aria-label={t('Marionete')} style={{ ...(Array.isArray(at) ? { left: `calc((100% - var(--pup-w)) * ${at[0]})`, top: `calc((100% - 46px) * ${at[1]})` } : {}), ...(move ? { transform: `translate(${move.x}px,${move.y}px)` } : {}) }}
      onPointerDown={(e) => { if ((e.target as Element).closest('[data-h^="pup"]')) onPointerDown(e); }} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onLostPointerCapture={onPointerUp}>
      {before}
      <div className="pupChips" ref={list} onWheel={(e) => { if (list.current && !e.shiftKey) list.current.scrollLeft += e.deltaY; }}>
        {items.map((g) => { const l = g.sel ? grips(g.id) : []; return <div key={g.id} className="pupChip" data-part={g.id} data-sel={g.sel || undefined} data-kin={g.kin || undefined} data-kind={g.kind} data-held={held === g.id || undefined}>
          {l.length > 0 && <button type="button" className="pupGrip" data-h={`${l[0]}:${g.id}`} aria-label={`${t(GRIPS[l[0]][1])} ${g.name} (${Math.round(angle(g.id))}°)`} title={t('Puxe para dentro do palco para girar')}><Ic n={GRIPS[l[0]][0]} s={17} /></button>}
          <button type="button" className="pupName" data-h={`pup:${g.id}`} aria-pressed={g.sel} title={g.name} aria-label={t('Parte: {n}', { n: g.name })} onClick={(e) => { if (e.detail === 0) onPick(g.id); }} onKeyDown={(e) => { if (!g.sel || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return; e.preventDefault(); e.stopPropagation(); onNudge(g.id, (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 1 : 5)); }}>
            {g.kind === 'root' && <Ic n="puppet" s={14} />}<span>{g.name}</span>{keyedIds?.has(g.id) && <i className="pupKeyDot" aria-label={t('Chave neste quadro')}>◆</i>}{g.kids && <Ic n={g.open ? 'chevD' : 'chevR'} s={12} />}</button>
          {l.slice(1).map((q) => <button type="button" key={q} className="pupGrip" data-h={`${q}:${g.id}`} aria-label={`${t(GRIPS[q][1])} ${g.name}`} title={t(q === 'pupmove' ? 'Puxe para dentro do palco para mover' : 'Puxe para dentro do palco para mudar o tamanho')}><Ic n={GRIPS[q][0]} s={17} /></button>)}
        </div>; })}
        {!items.length && <span className="pupNone">{t('Desenhe ou monte uma figura para ver as partes aqui.')}</span>}
      </div>
      {options}
      {!fixed && <button type="button" className="pupMove" aria-label={t('Mudar a régua de lugar')} title={t('Arraste para mudar de lugar; toque para passar para o outro lado')} onPointerDown={grab} onPointerMove={drag} onPointerUp={drop} onPointerCancel={drop} onKeyDown={key}><Dots /></button>}
    </div>
  </>;
}
/** Corda da parte escolhida: sai do card dela na régua e prende no desenho. Lê o lugar do card, porque a régua desliza. */
export function BarCord({ id, x, y }: { id: string; /** onde prende, em píxeis do palco */ x: number; y: number }) {
  const ref = useRef<SVGGElement>(null);
  useLayoutEffect(() => {
    const draw = () => {
      const g = ref.current, svg = g?.ownerSVGElement, chip = document.querySelector(`.pupBar [data-part="${CSS.escape(id)}"]`), row = chip?.parentElement; if (!g || !svg || !chip || !row) return;
      const c = chip.getBoundingClientRect(), s = svg.getBoundingClientRect(), w = row.getBoundingClientRect(), sx = clamp(c.left + c.width / 2, w.left + 12, w.right - 12) - s.left, up = c.bottom - s.top, down = c.top - s.top, sy = up <= y ? Math.max(0, up) : Math.min(s.height, down), dy = y - sy, a = Math.atan2(dy * 0.42, (x - sx) * 0.02), p = (l: number, z: number) => `${x - Math.cos(a) * l + Math.sin(a) * z} ${y - Math.sin(a) * l - Math.cos(a) * z}`;
      const d = `M${sx} ${sy}C${sx} ${sy + dy * 0.45} ${x} ${y - dy * 0.42} ${x} ${y}`, tip = `M${x} ${y}L${p(10, 4)}L${p(7, 0)}L${p(10, -4)}Z`; g.querySelectorAll('path').forEach((q, i) => q.setAttribute('d', i < 2 ? d : tip));
    };
    draw(); const row = document.querySelector('.pupChips'); row?.addEventListener('scroll', draw, { passive: true }); return () => row?.removeEventListener('scroll', draw);
  });
  return <g className="pupStrings" data-puppet="" pointerEvents="none" aria-hidden="true"><g ref={ref} data-cord={id} data-on=""><path className="pupHalo" /><path className="pupCord" /><path className="pupHalo" /><path className="pupTip" /><circle className="pupKnot" cx={x} cy={y} r="6" /></g></g>;
}

// RC9: o painel do polegar passou a painel flutuante com sliders — ver PuppetPad.tsx.
