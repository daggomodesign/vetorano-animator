// Tira de quadros do «quadro a quadro»: uma célula por quadro, com miniatura. Desliza-se com o dedo para percorrer,
// toca-se para ir ao quadro. Só as células à vista são desenhadas, por isso sequências longas continuam leves.
import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Shot } from '../../core/types';
import { evalShot } from '../../engine/scene';
import { contentSVG } from '../../engine/render';
import { tLab as t } from '../../i18n';
import { measure, type Recipe, type View } from '../model';
import { actionDef } from '../motion';

export const CELL = 46;

/** Miniaturas já desenhadas, por plano e quadro. */
const cache = new WeakMap<Shot, Map<number, string>>();
function thumbOf(sh: Shot, f: number, fps: number, box: string): string {
  let m = cache.get(sh);
  if (!m) cache.set(sh, (m = new Map()));
  let u = m.get(f);
  if (!u) {
    const body = contentSVG(evalShot(sh, f, fps), { W: 1, H: 1, quality: 'light', ids: false });
    u = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" width="80" height="100">${body}</svg>`);
    m.set(f, u);
  }
  return u;
}

interface Props {
  r: Recipe; view: View; sh: Shot; fps: number; end: number; f: number; playing: boolean;
  /** quadros com edições (todas as peças) e da peça escolhida */ all: number[]; mine: Set<number>;
  go: (f: number) => void;
}

export const FrameStrip = memo(function FrameStrip({ r, view, sh, fps, end, f, playing, all, mine, go }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [win, setWin] = useState<[number, number]>(() => [Math.max(0, f - 8), Math.min(end, f + 8)]);
  const [snap, setSnap] = useState(sh);
  const [, setDone] = useState(0);
  const followed = useRef(-1);

  const look = () => {
    const b = box.current;
    if (!b) return;
    const a = Math.max(0, Math.floor(b.scrollLeft / CELL) - 3), z = Math.min(end, Math.ceil((b.scrollLeft + b.clientWidth) / CELL) + 3);
    setWin((w) => (w[0] === a && w[1] === z ? w : [a, z]));
  };
  useLayoutEffect(() => {
    const b = box.current;
    if (!b) return;
    const ro = new ResizeObserver(look);
    ro.observe(b);
    look();
    return () => ro.disconnect();
  }, [end]);

  // o quadro atual fica sempre à vista
  useLayoutEffect(() => {
    const b = box.current;
    if (!b || !b.clientWidth) return;
    const x = f * CELL, pad = CELL * 1.2, first = followed.current < 0;
    followed.current = f;
    if (first || x < b.scrollLeft + pad || x + CELL > b.scrollLeft + b.clientWidth - pad) b.scrollTo({ left: x - b.clientWidth / 2 + CELL / 2, behavior: first || playing ? 'auto' : 'smooth' });
  }, [f, end]);

  // enquanto se arrasta uma peça, as miniaturas esperam: desenham-se quando o gesto sossega
  useEffect(() => { const id = setTimeout(() => setSnap(sh), 160); return () => clearTimeout(id); }, [sh]);

  const m = measure(r, view);
  const h = m.hipH + m.T + m.nl + m.hh * (r.parts.hat === 'toque' || r.parts.hat === 'cartola' ? 2 : 1.5) + 14;
  const vb = `${-h * 0.4} ${-h} ${h * 0.8} ${h + 8}`;

  // uma miniatura de cada vez, para o toque nunca ficar preso
  useEffect(() => {
    if (playing) return;
    let live = true, id = 0;
    const list: number[] = [];
    for (let i = win[0]; i <= win[1]; i++) if (!cache.get(snap)?.has(i)) list.push(i);
    list.sort((a, b) => Math.abs(a - f) - Math.abs(b - f));
    const step = () => {
      if (!live) return;
      const t0 = performance.now();
      while (list.length && performance.now() - t0 < 12) thumbOf(snap, list.shift()!, fps, vb);
      setDone((n) => n + 1);
      if (list.length) id = window.setTimeout(step, 4);
    };
    if (list.length) id = window.setTimeout(step, 0);
    return () => { live = false; clearTimeout(id); };
  }, [snap, win[0], win[1], playing]);

  const clips = [...r.clips].sort((a, b) => a.at - b.at);
  const marked = new Set(all);
  const ready = cache.get(snap);
  const cells = [];
  for (let i = win[0]; i <= Math.min(win[1], end); i++) {
    const src = ready?.get(i) ?? cache.get(sh)?.get(i);
    const clip = clips.find((c) => c.at === i);
    const edit = mine.has(i) ? 'mine' : marked.has(i) ? 'other' : '';
    cells.push(
      <button key={i} type="button" data-f={i} className={'fsCell' + (i === f ? ' on' : '') + (clip ? ' first' : '')} style={{ left: i * CELL }} aria-current={i === f ? 'true' : undefined} aria-label={t('Quadro {n}', { n: i + 1 }) + (edit ? ' · ' + t('com edições') : '')} onClick={() => go(i)}>
        <span className="fsImg">{src ? <img src={src} alt="" draggable={false} /> : null}</span>
        <b>{i + 1}</b>
        {edit && <i className={'fsKey ' + edit} />}
        {clip && <em>{t(actionDef(clip.action).n)}</em>}
      </button>,
    );
  }

  return (
    <div
      className="fsScroll"
      ref={box}
      onScroll={look}
      role="group"
      aria-label={t('Quadros')}
      onKeyDown={(e) => {
        const to = e.key === 'ArrowRight' ? f + 1 : e.key === 'ArrowLeft' ? f - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? end : null;
        if (to !== null) { e.preventDefault(); go(to); }
      }}
    >
      <div className="fsTrack" style={{ width: (end + 1) * CELL }}>{cells}</div>
    </div>
  );
});
