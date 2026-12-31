// Transição de entrada de um plano. As miniaturas usam a mesma conta do filme (engine/mix.ts): o desenho é o que se vai ver.
import { useMemo } from 'react';
import { useApp, useUI } from '../core/store';
import { shotOf } from '../core/ops';
import type { Dir4, Transition, TransType } from '../core/types';
import { sideAttrs } from '../engine/frame';
import { mixOf, TRANS, TRANS_ORDER, transLen } from '../engine/mix';
import { tileDefs } from '../engine/look';
import { flatShots } from '../engine/scene';
import { t } from '../i18n';
import { ColorField } from './ColorDock';
import { Chips, Row, Slide, Toggle } from './controls';
import { Ic } from './Icons';
import { previewFilm } from './transport';

const W = 640, H = 360, A = '<rect width="640" height="360" fill="#e3ae36"/><circle cx="210" cy="190" r="92" fill="#d1432f"/>', B = '<rect width="640" height="360" fill="#1f6b74"/><path d="M430 70L560 290H300Z" fill="#f8f1e1"/>', minis = new Map<string, string>();
/** Miniatura a meio caminho. */
export function transIcon(tr: Transition): string {
  const key = JSON.stringify([tr.type, tr.dir, tr.shape, tr.color, tr.soft]), hit = minis.get(key); if (hit) return hit; const pre = 'ti' + minis.size, u = tr.type === 'irisclose' ? 0.3 : tr.type === 'dip' ? 0.36 : tr.type === 'burn' ? 0.42 : 0.5, m = mixOf({ ...tr, ease: 'linear' }, tr.type === 'cut' ? 1 : u, W, H, 7, pre), a = sideAttrs(m.a, pre + 'a', W, H), b = sideAttrs(m.b, pre + 'b', W, H), g = (x: string, q: Record<string, string>) => (q.display ? '' : `<g ${Object.entries(q).map(([k, v]) => `${k}="${v}"`).join(' ')}>${x}</g>`), la = g(A, a.attrs), lb = g(B, b.attrs), defs = a.defs + b.defs + (m.defs ?? ''), body = tr.type === 'cut' ? A + `<path d="M320 0H640V360H320Z" fill="#1f6b74"/><path d="M480 90L590 280H370Z" fill="#f8f1e1"/>` : (m.aTop ? lb + (m.between ?? '') + la : la + (m.between ?? '') + lb) + (m.over ?? ''), svg = `<svg viewBox="0 0 640 360" aria-hidden="true"><defs>${tileDefs(defs)}${defs}</defs>${body}</svg>`; minis.set(key, svg); return svg;
}
export const transName = (tr: Transition, fps: number) => (tr.type === 'cut' ? t('Corte seco') : `${t(TRANS[tr.type]?.n ?? tr.type)} · ${(tr.dur / fps).toFixed(1).replace('.', ',')} s`);
/** Mostra o corte com um pouco de cada lado, já na vista da câmera. */
export function seeCut(shotId: string, p: ReturnType<typeof useUI>['project']) { if (!p) return; const fl = flatShots(p), i = fl.findIndex((x) => x.shot.id === shotId); if (i < 1) return; const n = transLen(fl[i].shot.trIn, fl[i].shot.dur), pad = Math.round(p.fps * 0.7); previewFilm({ from: Math.max(0, fl[i].start - pad), to: Math.min(fl[fl.length - 1].end - 1, fl[i].start + n + pad), all: true, cam: true }); }

export function TransEditor({ shotId }: { shotId: string }) {
  const S = useUI(), P = S.project!, sh = shotOf(P, shotId), tr = sh.trIn, fps = P.fps, fl = flatShots(P), i = fl.findIndex((x) => x.shot.id === shotId), I = TRANS[tr.type] ?? TRANS.fade, most = Math.max(2, sh.dur - 1), icons = useMemo(() => TRANS_ORDER.map((k) => [k, transIcon({ type: k, dur: 12, dir: k === 'wipe' ? 'r' : 'l', shape: 'circle' })] as const), []);
  const edit = (label: string, fn: (q: Transition) => void) => S.mutate(label, (p) => fn(shotOf(p, shotId).trIn)), at = (fn: (q: Transition, v: number) => void) => (p: Parameters<Parameters<typeof S.mutate>[1]>[0], v: number) => fn(shotOf(p, shotId).trIn, v);
  if (i < 1) return <p className="v1Hint">{t('Este é o primeiro plano do filme: não há plano anterior para fundir. Escolha outro plano ou use «Entrada de câmera».')}</p>;
  const choose = (k: TransType) => { edit('Transição', (q) => { const was = q.type; q.type = k; if (k !== 'cut' && (was === 'cut' || !q.dur)) q.dur = Math.max(2, Math.min(most, Math.round(TRANS[k].sec * fps))); if (was === 'cut' && !q.ease) q.ease = 'smooth'; if (TRANS[k].dirs) q.dir ??= k === 'wipe' ? 'r' : 'l'; if (TRANS[k].color) q.color = TRANS[k].color; else delete q.color; if (TRANS[k].shape) q.shape ??= 'circle'; }); if (k !== 'cut') setTimeout(() => seeCut(shotId, useApp.getState().project), 40); };
  return <div className="v1Trans" data-trans-editor="">
    <p className="v1Lbl">{t('De «{a}» para «{b}»', { a: fl[i - 1].shot.name, b: sh.name })}</p>
    <div className="v1Grid trans">{icons.map(([k, svg]) => <button key={k} type="button" className={'v1Look' + (tr.type === k ? ' on' : '')} aria-pressed={tr.type === k} data-trans={k} title={t(TRANS[k].hint)} onClick={() => choose(k)}><i dangerouslySetInnerHTML={{ __html: svg }} /><b>{t(TRANS[k].n)}</b></button>)}</div>
    {tr.type !== 'cut' && <>
      <Row><button type="button" className="btn pri" data-see-cut="" onClick={() => seeCut(shotId, P)}><Ic n="play" s={16} />{t('Ver a passagem')}</button><span className="v1Hint">{t(I.hint)}</span></Row>
      <Toggle on={S.playScope === 'all'} label={t('Reproduzir todos os planos seguidos')} hint={t('com um plano só, o corte não chega a passar')} onChange={(v) => S.set({ playScope: v ? 'all' : 'shot', range: null })} />
      <Slide label={t('Duração')} value={Math.min(tr.dur, most)} min={2} max={Math.min(most, Math.round(fps * 5))} step={1} mul={1 / fps} dec={2} unit=" s" on={at((q, v) => { q.dur = Math.round(v); })} end="Duração da transição" />
      <div className="v1Lbl">{t('Comportamento')}</div><Chips small label={t('Comportamento')} value={tr.ease ?? 'linear'} opts={[['smooth', t('Suave')], ['linear', t('Constante')], ['in', t('Acelera')], ['out', t('Trava')], ['back', t('Ressalto')]] as const} onChange={(v) => edit('Comportamento da transição', (q) => { q.ease = v; })} />
      {I.dirs && <><div className="v1Lbl">{t('Sentido')}</div><Chips small label={t('Sentido')} value={tr.dir ?? (tr.type === 'wipe' ? 'r' : 'l')} opts={[['l', '←'], ['r', '→'], ['u', '↑'], ['d', '↓']] as const} onChange={(v) => edit('Sentido da transição', (q) => { q.dir = v as Dir4; })} /></>}
      {I.shape && <Chips small label={t('Forma')} value={tr.shape ?? 'circle'} opts={[['circle', t('Círculo')], ['star', t('Estrela')], ['heart', t('Coração')], ['diamond', t('Losango')]] as const} onChange={(v) => edit('Forma da íris', (q) => { q.shape = v; })} />}
      {I.soft && <Slide label={t('Borda suave')} value={tr.soft ?? 0} min={0} max={1} mul={100} unit="%" on={at((q, v) => { q.soft = v; })} end="Borda da transição" />}
      {I.amount && <Slide label={t(I.amount)} value={tr.intensity ?? 1} min={0.2} max={1.6} mul={100} unit="%" on={at((q, v) => { q.intensity = v; })} end="Intensidade da transição" />}
      {I.color && <Row><span className="lbl">{t('Cor')}</span><ColorField label={t('Cor da transição')} value={tr.color ?? I.color} onChange={(c) => edit('Cor da transição', (q) => { q.color = c; })} /></Row>}
      <Toggle on={!tr.freeze} label={t('O plano que sai continua a mexer-se')} hint={t('desligado: congela no último quadro')} onChange={(v) => edit('Movimento na transição', (q) => { if (v) delete q.freeze; else q.freeze = true; })} />
      <Row><button type="button" className="btn sm" onClick={() => { S.mutate('Transição em todos os cortes', (p) => { flatShots(p).forEach((x, j) => { if (j) x.shot.trIn = { ...tr, dur: Math.max(2, Math.min(tr.dur, x.shot.dur - 1)) }; }); }); S.toast(t('Transição aplicada a todos os cortes.'), 'ok'); }}>{t('Usar em todos os cortes')}</button><button type="button" className="btn sm" onClick={() => { S.mutate('Transição automática entre cenas', (p) => { p.scenes.forEach((c, j) => { if (j && c.shots[0]) c.shots[0].trIn = { ...tr, dur: Math.max(2, Math.min(tr.dur, c.shots[0].dur - 1)) }; }); }); S.toast(t('Transição aplicada entre as cenas do projeto.'), 'ok'); }}>{t('Só entre cenas')}</button></Row></>}
  </div>;
}
