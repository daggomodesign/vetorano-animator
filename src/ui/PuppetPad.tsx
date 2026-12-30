// RC9 — Painel flutuante da Marionete: o utilitário que comanda as cordas.
//
//   · a pega ⠿ no topo leva o painel para qualquer ponto do palco (dois toques repõem no canto);
//   · tocar em Rodar, Mover ou Tamanho escolhe a ação e abre uma gaveta com o slider dela, ao lado do painel;
//   · o slider não salta para o dedo: arrasta-se a partir de onde se toca, com − e + para o ajuste fino.
//
// Nada disto vive no SVG da cena: não aparece na reprodução, na câmara nem nas exportações.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { clamp } from '../core/util';
import { t } from '../i18n';
import { Ic } from './Icons';
import { Dots } from './PuppetBar';

export type PadAct = 'pull' | 'rot' | 'move' | 'scale';
export const PAD: [act: PadAct, handle: string, icon: string, label: string][] = [
  ['pull', 'puppull', 'puppet', 'Arrastar'], ['rot', 'puprot', 'turnPart', 'Rodar'], ['move', 'pupmove', 'movePart', 'Mover'], ['scale', 'pupscale', 'sizePart', 'Tamanho'],
];
export interface PadPose { rot: number; sx: number; sy: number; x: number; y: number }
/** Mãos do palco: o painel pede, o palco grava (com desfazer e chaves, como qualquer gesto). */
export interface PadCtl {
  begin: () => void; apply: (id: string, patch: Record<string, number>) => void; end: (label: string) => void;
  /** um passo no ecrã (em unidades da cena) visto do espaço da peça-mãe */ local: (id: string, dx: number, dy: number) => [number, number];
}

const SCALE_MIN = 0.1, SCALE_MAX = 4;

function Slider({ label, text, min, max, value, step, onStart, onChange, onEnd, nudge }: {
  label: string; text: string; min: number; max: number; value: number; step: number; onStart: () => void; onChange: (v: number) => void; onEnd: () => void; /** valor depois de um passo de − ou + */ nudge?: (dir: 1 | -1, fast: boolean) => number;
}) {
  const track = useRef<HTMLDivElement>(null), st = useRef<{ id: number; x: number; v: number; w: number } | null>(null), [held, setHeld] = useState(false);
  const frac = max > min ? clamp((value - min) / (max - min), 0, 1) : 0.5;
  const once = (dir: 1 | -1, fast = false) => { onStart(); onChange(clamp(nudge ? nudge(dir, fast) : value + dir * step * (fast ? 10 : 1), min, max)); onEnd(); };
  // O curso é relativo: tocar na calha não faz o valor saltar para o dedo.
  const down = (e: React.PointerEvent) => { if (e.button) return; e.stopPropagation(); const el = track.current!; try { el.setPointerCapture(e.pointerId); } catch { /* ponteiro já solto */ } st.current = { id: e.pointerId, x: e.clientX, v: value, w: Math.max(40, el.clientWidth - 32) }; setHeld(true); onStart(); };
  const move = (e: React.PointerEvent) => { const s = st.current; if (!s || s.id !== e.pointerId) return; e.stopPropagation(); onChange(clamp(s.v + ((e.clientX - s.x) / s.w) * (max - min), min, max)); };
  const up = (e: React.PointerEvent) => { const s = st.current; if (!s || s.id !== e.pointerId) return; e.stopPropagation(); st.current = null; setHeld(false); onEnd(); };
  const key = (e: React.KeyboardEvent) => { const d = ({ ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 } as Record<string, 1 | -1>)[e.key]; if (!d) return; e.preventDefault(); e.stopPropagation(); once(d, e.shiftKey); };
  return <div className="padRow">
    <button type="button" className="padStep" data-step="-1" aria-label={`${label}: ${t('menos')}`} onClick={(e) => once(-1, e.shiftKey)}><Ic n="minus" s={16} /></button>
    <div ref={track} className="padTrack" role="slider" tabIndex={0} aria-label={label} aria-valuemin={Math.round(min * 100) / 100} aria-valuemax={Math.round(max * 100) / 100} aria-valuenow={Math.round(value * 100) / 100} aria-valuetext={text} data-held={held || undefined}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up} onKeyDown={key}>
      <i className="padRail" /><i className="padMid" /><i className="padThumb" style={{ left: `calc(16px + (100% - 32px) * ${frac.toFixed(4)})` }} />
    </div>
    <button type="button" className="padStep" data-step="1" aria-label={`${label}: ${t('mais')}`} onClick={(e) => once(1, e.shiftKey)}><Ic n="plus" s={16} /></button>
  </div>;
}

/** Gaveta com o slider da ação escolhida. `docked` (RC10): encostada por baixo do palco, no telemóvel. */
export function Tray({ id, name, act, pose, zoom, ctl, side = 'l', up = true, width, docked }: { id: string; name: string; act: PadAct; pose: PadPose; zoom: number; ctl: PadCtl; side?: 'l' | 'r'; up?: boolean; width?: number; docked?: boolean }) {
  // Durante o arrasto a janela do slider fica parada; fora dele acompanha o valor real (também o que se muda no palco).
  const hold = useRef<{ s: PadPose; ex: [number, number]; ey: [number, number]; lo: number } | null>(null), [jog, setJog] = useState<{ ax: 'x' | 'y'; v: number } | null>(null);
  const win = (r: number) => Math.floor((r + 180) / 360) * 360 - 180;
  const start = () => { if (hold.current) return; hold.current = { s: { ...pose }, ex: ctl.local(id, 1, 0), ey: ctl.local(id, 0, 1), lo: win(pose.rot) }; ctl.begin(); };
  const stop = (label: string) => () => { if (!hold.current) return; hold.current = null; setJog(null); ctl.end(label); };
  const [icon, title] = act === 'rot' ? ['turnPart', 'Rodar'] : act === 'move' ? ['movePart', 'Mover'] : ['sizePart', 'Tamanho'];
  let value = '', body: React.ReactNode = null;
  if (act === 'rot') {
    const lo = hold.current?.lo ?? win(pose.rot); value = `${Math.round(pose.rot)}°`;
    body = <Slider label={t('Rodar {n}', { n: name })} text={value} min={lo} max={lo + 360} value={clamp(pose.rot, lo, lo + 360)} step={1} onStart={start} onEnd={stop('Rodar')}
      onChange={(v) => ctl.apply(id, { rotation: Math.round(v) })} />;
  } else if (act === 'scale') {
    const m = Math.abs(pose.sx) || 1, lv = Math.log(clamp(m, SCALE_MIN, SCALE_MAX)); value = `${Math.round(m * 100)}%`;
    body = <Slider label={t('Tamanho de {n}', { n: name })} text={value} min={Math.log(SCALE_MIN)} max={Math.log(SCALE_MAX)} value={lv} step={0.01} onStart={start} onEnd={stop('Escalar')}
      nudge={(d, fast) => Math.log(clamp((Math.round(m * 100) + d * (fast ? 10 : 1)) / 100, SCALE_MIN, SCALE_MAX))}
      onChange={(v) => { const h = hold.current; if (!h) return; const to = Math.round(Math.exp(v) * 100) / 100, k = to / (Math.abs(h.s.sx) || 1); ctl.apply(id, { scaleX: +(h.s.sx * k).toFixed(4), scaleY: +(h.s.sy * k).toFixed(4) }); }} />;
  } else {
    // Mover: slider de passo — parte do centro, leva a peça até ±70 px de ecrã (perto de 1:1 com o dedo) e volta ao centro ao largar.
    // − e + andam cerca de 1 px de ecrã, nunca menos de 1 unidade da cena.
    const R = 70 / Math.max(0.02, zoom), q = zoom > 2 ? 10 : 1, unit = Math.max(1, Math.round(1 / Math.max(0.02, zoom))), show = (ax: 'x' | 'y') => { const v = jog?.ax === ax ? jog.v : 0; return (v > 0 ? '+' : '') + Math.round(v * q) / q; };
    const axis = (ax: 'x' | 'y') => <div className="padAxis" data-axis={ax}><span aria-hidden="true">{ax === 'x' ? '↔' : '↕'}</span><Slider label={t(ax === 'x' ? 'Mover {n} na horizontal' : 'Mover {n} na vertical', { n: name })} text={show(ax)} min={-R} max={R} value={jog?.ax === ax ? jog.v : 0} step={unit} onStart={start} onEnd={stop('Mover')}
      onChange={(raw) => { const h = hold.current; if (!h) return; const v = Math.round(raw * q) / q, e = ax === 'x' ? h.ex : h.ey; setJog({ ax, v }); ctl.apply(id, { x: +(h.s.x + e[0] * v).toFixed(3), y: +(h.s.y + e[1] * v).toFixed(3) }); }} /></div>;
    value = jog ? `${jog.ax === 'x' ? '↔' : '↕'} ${show(jog.ax)}` : `${Math.round(pose.x)} · ${Math.round(pose.y)}`;
    body = <>{axis('x')}{axis('y')}</>;
  }
  // Encostado ao palco, «Mover» usa setas: um toque dá um passo pequeno, manter carregado repete. Arrastar no palco faz o percurso grande.
  if (docked && act === 'move') body = <Nudger name={name} step={Math.max(1, Math.round(2 / Math.max(0.02, zoom)))} onStart={start} onEnd={stop('Mover')}
    onMove={(dx, dy) => { const h = hold.current; if (!h) return; ctl.apply(id, { x: +(h.s.x + h.ex[0] * dx + h.ey[0] * dy).toFixed(3), y: +(h.s.y + h.ex[1] * dx + h.ey[1] * dy).toFixed(3) }); }} />;
  if (docked) return <div className="pupTray pupTrayDocked" data-act={act} role="group" aria-label={t(title)}>
    <div className="pupTrayHead"><span className="pupSheetName">{name}</span><b aria-live="off">{value}</b></div>
    {body}
  </div>;
  return <div className="pupTray" data-act={act} data-side={side} role="group" aria-label={t(title)} style={{ width, [side === 'l' ? 'right' : 'left']: 'calc(100% + 6px)', [up ? 'bottom' : 'top']: -1 }}>
    <div className="pupTrayHead"><Ic n={icon} s={16} /><span>{t(title)}</span><b aria-live="off">{value}</b></div>
    {body}
  </div>;
}

const ARROWS: [string, number, number, string][] = [['←', -1, 0, 'Mover {n} para a esquerda'], ['↑', 0, -1, 'Mover {n} para cima'], ['↓', 0, 1, 'Mover {n} para baixo'], ['→', 1, 0, 'Mover {n} para a direita']];
/** Setas de passo: um gesto (mesmo longo) é uma só entrada de desfazer. */
function Nudger({ name, step, onStart, onEnd, onMove }: { name: string; step: number; onStart: () => void; onEnd: () => void; onMove: (dx: number, dy: number) => void }) {
  const run = useRef<{ wait: number; rep: number; x: number; y: number } | null>(null);
  const stop = () => { const r = run.current; if (!r) return; clearTimeout(r.wait); clearInterval(r.rep); run.current = null; onEnd(); };
  const live = useRef(stop); live.current = stop;
  useEffect(() => () => live.current(), []);
  const go = (dx: number, dy: number) => { if (run.current) return; onStart(); const r = { wait: 0, rep: 0, x: dx * step, y: dy * step }; run.current = r; onMove(r.x, r.y);
    r.wait = window.setTimeout(() => { r.rep = window.setInterval(() => { r.x += dx * step; r.y += dy * step; onMove(r.x, r.y); }, 70); }, 380); };
  return <div className="pupNudge">{ARROWS.map(([sym, dx, dy, label]) => <button key={sym} type="button" data-nudge={`${dx},${dy}`} aria-label={t(label, { n: name })}
    onPointerDown={(e) => { if (e.button) return; e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); go(dx, dy); }} onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop}
    onClick={(e) => { if (e.detail === 0) { go(dx, dy); stop(); } }}>{sym}</button>)}</div>;
}

export function PuppetPad({ id, name, can, act, pose, left, foot, pos, zoom, ctl, onAct, onPos, pivot, onPivot }: {
  /** a mudar o pivô */ pivot?: boolean; onPivot: () => void;
  id: string; name: string; can: string[]; act: string; pose: PadPose | null; left?: boolean; /** altura das barras em baixo */ foot: number; /** lugar no palco, de 0 a 1; ausente = canto de baixo */ pos?: [number, number] | null; zoom: number; ctl: PadCtl;
  onAct: (a: PadAct) => void; onPos: (p: [number, number] | null) => void;
}) {
  const list = PAD.filter(([a, h]) => (a === 'pull' ? can.includes('puprot') : can.includes(h)));
  const box = useRef<HTMLDivElement>(null), grab = useRef<{ id: number; x: number; y: number; l: number; t: number; moved: boolean; px: number; py: number } | null>(null), tap = useRef(0);
  const [at, setAt] = useState<{ x: number; y: number } | null>(null), [lay, setLay] = useState<{ side: 'l' | 'r'; up: boolean; w: number }>({ side: left ? 'r' : 'l', up: true, w: 250 });
  // A gaveta abre para o lado do palco com mais espaço e nunca sai dele.
  useLayoutEffect(() => {
    const el = box.current, host = el?.parentElement; if (!el || !host) return; const b = el.getBoundingClientRect(), h = host.getBoundingClientRect();
    const side = b.left + b.width / 2 > h.left + h.width / 2 ? 'l' : 'r', up = b.top + b.height / 2 > h.top + h.height / 2, w = Math.round(clamp((side === 'l' ? b.left - h.left : h.right - b.right) - 14, 132, 292));
    if (side !== lay.side || up !== lay.up || w !== lay.w) setLay({ side, up, w });
  });
  if (!list.length) return null;
  const cur = (list.some(([a]) => a === act) ? act : list[0][0]) as PadAct, free = !!at || !!pos;
  const room = () => { const el = box.current!, host = el.parentElement!; return { w: Math.max(1, host.clientWidth - el.offsetWidth), h: Math.max(1, host.clientHeight - foot - el.offsetHeight) }; };
  const down = (e: React.PointerEvent) => { if (e.button) return; e.stopPropagation(); const el = box.current!, b = el.getBoundingClientRect(), h = el.parentElement!.getBoundingClientRect(); grab.current = { id: e.pointerId, x: e.clientX, y: e.clientY, l: b.left - h.left, t: b.top - h.top, moved: false, px: b.left - h.left, py: b.top - h.top }; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ponteiro já solto */ } };
  const move = (e: React.PointerEvent) => {
    const g = grab.current; if (!g || g.id !== e.pointerId) return; e.stopPropagation(); const dx = e.clientX - g.x, dy = e.clientY - g.y; if (!g.moved && Math.hypot(dx, dy) < 5) return; g.moved = true;
    const r = room(); g.px = clamp(g.l + dx, Math.min(4, r.w), Math.max(0, r.w - 4)); g.py = clamp(g.t + dy, Math.min(4, r.h), Math.max(0, r.h - 4)); setAt({ x: g.px, y: g.py });
  };
  const up = (e: React.PointerEvent) => {
    const g = grab.current; if (!g || g.id !== e.pointerId) return; e.stopPropagation(); grab.current = null; setAt(null); if (e.type !== 'pointerup') return;
    if (g.moved) { const r = room(); onPos([+clamp(g.px / r.w, 0, 1).toFixed(4), +clamp(g.py / r.h, 0, 1).toFixed(4)]); return; }
    const now = performance.now(); if (now - tap.current < 380) { tap.current = 0; onPos(null); } else tap.current = now; // dois toques: volta ao canto
  };
  const key = (e: React.KeyboardEvent) => {
    const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key]; if (!d) return; e.preventDefault(); e.stopPropagation();
    const el = box.current!, b = el.getBoundingClientRect(), h = el.parentElement!.getBoundingClientRect(), r = room(); onPos([+clamp((b.left - h.left) / r.w + d[0] * 0.08, 0, 1).toFixed(4), +clamp((b.top - h.top) / r.h + d[1] * 0.08, 0, 1).toFixed(4)]);
  };
  const style: React.CSSProperties = at ? { left: at.x, top: at.y } : pos ? { left: `${pos[0] * 100}%`, top: `calc((100% - ${foot}px) * ${pos[1]})`, transform: `translate(${-pos[0] * 100}%,${-pos[1] * 100}%)` } : { bottom: foot + 8 };
  return <div ref={box} className="pupPad" data-puppet="" data-left={(!free && left) || undefined} data-free={free || undefined} data-moving={!!at || undefined} role="toolbar" aria-label={t('Ações da parte {n}', { n: name })} style={style}
    onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
    <button type="button" className="pupPadGrab" aria-label={t('Mudar o painel da Marionete de lugar')} title={t('Arraste para levar o painel para onde quiser; dois toques repõem no canto')} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key}><Dots /><b className="pupPadName" title={name}>{name}</b></button>
    {list.map(([a, , ic, l]) => <button key={a} type="button" className="pupPadBtn" data-act={a} aria-pressed={!pivot && cur === a} title={t(a === 'pull' ? 'Puxe o card da parte para dentro do palco' : 'Toque para abrir o slider')} onClick={() => onAct(a)}><Ic n={ic} s={20} /><span>{t(l)}</span></button>)}
    <button type="button" className="pupPadBtn" data-act="pivot" aria-pressed={!!pivot} aria-label={t('Editar pivô')} title={t('Editar pivô: arraste o ponto vermelho no palco')} onClick={onPivot}><Ic n="pivot" s={20} /><span>{t('Pivô')}</span></button>
    {!pivot && cur !== 'pull' && pose && !at && <Tray key={id + cur} id={id} name={name} act={cur} pose={pose} zoom={zoom} ctl={ctl} side={lay.side} up={lay.up} width={lay.w} />}
  </div>;
}
