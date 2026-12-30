import { useMemo } from 'react';
import { TEMPLATES, blankProject, type TemplateDef } from '../content/projects';
import { abertura } from '../content/ponto/abertura';
import { frameSVG } from '../engine/render';
import { totalFrames } from '../engine/scene';
import { t } from '../i18n';


const previews = new Map<string, { src: string; seconds: number }>();
function preview(tp: TemplateDef) {
  const existing = previews.get(tp.id);
  if (existing) return existing;
  const p = tp.id === 'ponto' ? blankProject(tp.name) : tp.build().project;
  if (tp.id === 'ponto') p.scenes[0].shots = [abertura()];
  const src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(frameSVG(p, tp.id === 'ponto' ? 32 : tp.cover ?? 0, { quality: 'full', ids: false }));
  const result = { src, seconds: tp.id === 'ponto' ? 132 : Math.round(totalFrames(p) / p.fps) };
  previews.set(tp.id, result);
  return result;
}

export function TemplateTile({ id, open }: { id: string; open: (id: string) => void }) {
  const tp = TEMPLATES.find(x => x.id === id)!;
  const cover = useMemo(() => preview(tp), [tp]);
  return <button className={'template-tile tile-' + id} onClick={() => open(id)} title={t(tp.name)} aria-label={t('Criar projeto editável') + ': ' + t(tp.name)}>
    <div className="tile-art">
      <img src={cover.src} alt="" loading="lazy" />
    </div>
    <div className="tile-content"><strong>{t(tp.name)}</strong><span>{t(tp.category)}<time>{Math.floor(cover.seconds / 60)}:{String(cover.seconds % 60).padStart(2, '0')}</time></span></div>
  </button>;
}
