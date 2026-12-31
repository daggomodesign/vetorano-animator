// Animar texto remodeado: abas por família, ritmo simples, pré-visualização fluida de um toque,
// tempos da família ativa (segundos implícitos nos quadros e duração) e opções avançadas recolhidas.
import { useEffect, useRef, useState } from 'react';
import { useApp, useUI } from '../core/store';
import { objOf, shotOf } from '../core/ops';
import { applyTextFx, clearTextFx, easeOfFx, removeTextFx, fxRange, retimeTextFx, hasTextFx, TEXT_FX, tuneTextFx, type Pace, type TextFx, type TextFxId, type Write } from '../core/textfx';
import type { Project } from '../core/types';
import { letters } from '../engine/letters';
import { Chips, Slide, SpanBar } from './controls';
import { Seg } from './widgets';
import { Ic } from './Icons';
import { t } from '../i18n';

let raf = 0, origin = 0, token = 0;
export function stopPreview() { token++; cancelAnimationFrame(raf); raf = 0; }

/** Mostra um trecho uma vez e para em `rest`, sem mudar o modo nem os ajustes de reprodução. */
export function previewSpan(from: number, to: number, rest = to) {
  stopPreview(); origin = from; const s = useApp.getState(); if (!s.project) return;
  const fps = s.project.fps, id = s.shotId, t0 = performance.now(), my = token; let last = -1;
  s.set({ playing: false }); s.setFrame(from);
  const step = () => {
    if (my !== token) return;
    const a = useApp.getState(); if (a.shotId !== id || a.playing || a.screen !== 'studio' || (last >= 0 && a.frame !== last)) { raf = 0; return; }
    const f = Math.min(to, from + Math.floor(((performance.now() - t0) / 1000) * fps));
    if (f !== a.frame) a.setFrame(f);
    last = f;
    if (f >= to) { raf = 0; a.setFrame(rest); return; }
    raf = requestAnimationFrame(step);
  };
  last = from; raf = requestAnimationFrame(step);
}

const GROUPS: [['in', string], ['loop', string], ['out', string]] = [['in', 'Entrada'], ['loop', 'Permanência'], ['out', 'Saída']];
type Kind = 'in' | 'loop' | 'out';

const icons = new Map<string, string>();
/** Amostra a meio do efeito, desenhada pelo mesmo motor que anima o texto. */
function fxIcon(q: TextFx): string {
  const hit = icons.get(q.id); if (hit) return hit; const p = { fontSize: 20, reveal: q.write ? 0.56 : q.id === 'untype' ? 0.5 : 1, gone: q.out ? 0.46 : 0, phase: 0.34 }, tx = { write: q.write ? { ...q.write, fix: undefined } : q.id === 'untype' ? { unit: 'letter' as const, style: 'cut' as const, cursor: true } : undefined, out: q.out, motion: q.motion, anchor: 'middle' }, X: Partial<Record<TextFxId, string>> = { pop: 'transform="translate(42 20) scale(1.18) translate(-42 -20)"', popOut: 'transform="translate(42 20) scale(.55) translate(-42 -20)" opacity=".7"', stamp: 'transform="rotate(-9 42 20) translate(42 20) scale(1.35) translate(-42 -20)" opacity=".75"', zoomIn: 'transform="translate(42 20) scale(.62) translate(-42 -20)" opacity=".6"', track: 'letter-spacing="6" opacity=".7"', trackOut: 'letter-spacing="9" opacity=".4"', fade: 'opacity=".45"', fadeOut: 'opacity=".3"', blur: 'style="filter:blur(1.1px)"', blurOut: 'style="filter:blur(1.8px)" opacity=".6"' };
  const svg = `<svg viewBox="0 0 84 32"><g ${X[q.id] ?? ''}><text x="0" y="0" transform="translate(42 24)" text-anchor="middle" font-size="20" font-weight="700" fill="currentColor">${letters('Abcd', p, tx)}</text></g></svg>`; icons.set(q.id, svg); return svg;
}
export function TextAnimator({ ids }: { ids: string[] }) {
  const S = useUI(), sh = S.shot(), fps = S.project!.fps;
  const texts = ids.filter((id) => objOf(sh, id)?.type === 'text'), one = objOf(sh, texts[0] ?? '');
  const [pace, setPace] = useState<Pace>('normal'), [wrong, setWrong] = useState<string | null>(null), [tab, setTab] = useState<Kind>('in'), [prevBusy, setPrevBusy] = useState(false);
  const prevTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => () => { stopPreview(); if (prevTimer.current) clearInterval(prevTimer.current); }, []);
  useEffect(() => {
    if (!one?.d.text?.on) return; const on = one.d.text.on as Record<string, string>;
    if (!on[tab] && on.in) setTab('in');
  }, [one?.id]);

  if (!one || !texts.length) return <p className="lbl" style={{ padding: '4px 0' }}>{t('Selecione um texto para o animar.')}</p>;
  const onMap = (one.d.text?.on ?? {}) as Record<string, string | undefined>;
  const write = one.d.text?.write;
  const motion = one.d.text?.motion?.k;
  const on = hasTextFx(one);

  const active = (id: TextFxId): boolean => {
    const fx = TEXT_FX.find((q) => q.id === id)!;
    if (one.d.text?.on) return onMap[fx.kind] === id;
    return id === 'typo' ? write?.fix !== undefined : fx.motion ? motion === fx.motion.k : fx.write ? write?.fix === undefined && !!sh.tracks[one.id]?.reveal && write?.style === fx.write.style && write?.unit === fx.write.unit : false;
  };

  const trackPreviewBusy = (until: number) => {
    setPrevBusy(true); if (prevTimer.current) clearInterval(prevTimer.current);
    prevTimer.current = setInterval(() => { if (Date.now() >= until || raf === 0) { setPrevBusy(false); if (prevTimer.current) clearInterval(prevTimer.current); } }, 150);
  };

  const run = (id: TextFxId, start?: number) => {
    if (start === undefined && active(id)) {
      stopPreview(); setPrevBusy(false); const k = TEXT_FX.find((q) => q.id === id)!.kind; setWrong(null);
      return S.mutate('Tirar efeito do texto', (p) => { for (const x of texts) removeTextFx(shotOf(p, S.shotId), x, k); });
    }
    const running = raf !== 0; stopPreview();
    let span: { from: number; to: number } | null = null;
    const cur = running ? origin : useApp.getState().frame, kind = TEXT_FX.find((q) => q.id === id)!.kind;
    const f = start ?? (kind === 'loop' ? 0 : cur);
    S.mutate('Animar texto', (p) => { const s = shotOf(p, S.shotId); for (const x of texts) { const r = applyTextFx(s, x, id, f, fps, pace, { wrong: (wrong ?? write?.fix) || undefined }); if (r) span = r; } });
    const r = span as unknown as { from: number; to: number } | null;
    if (!r) return S.toast(t('Desbloqueie a camada para a mover.'), 'err');
    setTab(kind);
    const to = kind === 'loop' ? Math.min(r.to, f + fps * 2) : Math.min(r.to + Math.round(fps * 0.3), sh.dur - 1);
    previewSpan(r.from, to, kind === 'out' ? r.from : r.to);
    trackPreviewBusy(Date.now() + ((to - r.from) / fps) * 1000 + 1200);
  };

  const replay = () => {
    const k = tab, r = fxRange(shotOf(S.project!, S.shotId), one.id, k);
    if (!r) return S.toast(t('Escolha um efeito nesta aba primeiro.'), 'info');
    stopPreview(); S.set({ playing: false });
    if (k === 'loop') previewSpan(r[0], Math.min(r[1], r[0] + fps * 2), r[0]); else previewSpan(r[0], Math.min(sh.dur - 1, r[1] + Math.round(fps * 0.3)), k === 'out' ? r[0] : r[1]);
    setPrevBusy(true); setTimeout(() => setPrevBusy(false), 2600);
  };

  const curRange = fxRange(shotOf(S.project!, S.shotId), one.id, tab);
  const box = (tab === 'in' ? one.d.text?.write : tab === 'out' ? one.d.text?.out : undefined) as Write | undefined, inR = fxRange(sh, one.id, 'in'), outR = fxRange(sh, one.id, 'out'), hold = inR && outR ? Math.max(0, outR[0] - inR[1]) / fps : null;
  const tune = (f: (v: number) => Parameters<typeof tuneTextFx>[3]) => (p: Project, v: number) => { const s = shotOf(p, S.shotId); for (const x of texts) tuneTextFx(s, x, tab, f(v), fps); }, set = (q: Parameters<typeof tuneTextFx>[3]) => { stopPreview(); S.mutate('Ajustar animação do texto', (p) => { const s = shotOf(p, S.shotId); for (const x of texts) tuneTextFx(s, x, tab, q, fps); }); };
  const tabName = tab === 'in' ? t('Entrada') : tab === 'loop' ? t('Permanência') : t('Saída');
  const fxList = TEXT_FX.filter((q) => q.kind === tab);

  return <div className="textAnim textAnimV2" data-text-anim="">
    <div className="taTopRow">
      <Seg value={tab} opts={GROUPS.map(([k, name]) => [k, (onMap[k] || (k === tab && curRange)) ? `• ${t(name)}` : t(name)] as [Kind, string])} onChange={(v) => setTab(v)} />
    </div>
    <div className="taSubRow">
      <span className="lbl">{t('Ritmo')}</span>
      <Seg<Pace> value={pace} opts={[['slow', t('Lento')], ['normal', t('Normal')], ['fast', t('Rápido')]]} onChange={setPace} />
      {curRange && <button type="button" className="btn sm taPlayBtn" aria-label={t('Pré-visualizar animação do texto')} onClick={replay}><Ic n={prevBusy ? 'play' : 'play'} s={14} />{t('Ver')}</button>}
    </div>

    <div className="textAnimGrid" role="group" aria-label={t(tabName)}>
      {fxList.map((q) => <button key={q.id} type="button" data-textfx={q.id} aria-pressed={active(q.id)} title={t(q.hint) + ' · ' + t('Toque para aplicar e ver; toque de novo para desligar')} onClick={() => run(q.id)}>
        <i className="fxReal" aria-hidden="true" dangerouslySetInnerHTML={{ __html: fxIcon(q) }} /><span>{t(q.name)}</span>
      </button>)}
    </div>

    {curRange && <div className="taFine">
      <SpanBar label={`${tabName}: ${t('Intervalo')}`} total={sh.dur} from={curRange[0]} len={Math.max(1, curRange[1] - curRange[0])} fps={fps} head={S.frame} min={1} end="Tempo do efeito" on={(p, f, l) => { const s = shotOf(p, S.shotId); for (const x of texts) if (fxRange(s, x, tab)) retimeTextFx(s, x, tab, f, f + l, fps); }} />
      {tab === 'loop' && one.d.text.motion && <><Slide label={t('Amplitude')} value={one.d.text.motion.amp} min={0} max={3} mul={100} unit="%" on={tune((v) => ({ amp: v }))} end="Amplitude do texto" /><Slide label={t('Velocidade')} value={one.d.text.motion.speed} min={0.2} max={4} dec={2} unit="×" on={tune((v) => ({ speed: v }))} end="Velocidade do texto" /></>}
      {tab !== 'loop' && <>
        {box && box.style !== 'cut' && box.style !== 'fade' && <Slide label={t('Força')} value={box.amt ?? 1} min={0} max={3} mul={100} unit="%" on={tune((v) => ({ amt: v }))} end="Força do efeito" />}
        {!box && onMap[tab] && !['fade', 'fadeOut', 'untype', 'pop', 'popOut'].includes(onMap[tab]!) && <Slide label={t('Força')} value={one.d.text.amt?.[tab] ?? 1} min={0.1} max={2.5} mul={100} unit="%" on={tune((v) => ({ amt: v }))} end="Força do efeito" />}
        {box && box.style !== 'cut' && <Slide label={t('Sobreposição')} hint={t('Quanto uma letra começa antes de a anterior acabar')} value={box.soft ?? 0.2} min={0} max={1} mul={100} unit="%" on={tune((v) => ({ soft: v }))} end="Sobreposição do efeito" />}
        {box && box.fix === undefined && <><div className="v1Lbl">{t('Por partes')}</div><Chips small label={t('Por partes')} value={box.unit} opts={[['letter', t('Letra')], ['word', t('Palavra')], ['line', t('Linha')], ['all', t('Tudo')]] as const} onChange={(v) => set({ unit: v })} /></>}
        {box && !box.cursor && box.unit !== 'all' && <><div className="v1Lbl">{t('Começa por')}</div><Chips small label={t('Começa por')} value={box.order ?? 'fwd'} opts={[['fwd', t('Início')], ['rev', t('Fim')], ['center', t('Centro')], ['edges', t('Pontas')], ['random', t('Acaso')]] as const} onChange={(v) => set({ order: v })} /></>}
        {box && ['slide', 'spin', 'swing'].includes(box.style) && <Chips small label={t('Lado')} value={String(box.dir ?? 1) as '1' | '-1'} opts={[['1', '→'], ['-1', '←']] as const} onChange={(v) => set({ dir: v === '1' ? 1 : -1 })} />}
        <div className="v1Lbl">{t('Andamento')}</div><Chips small label={t('Andamento')} value={easeOfFx(sh, one.id, tab)} opts={[['linear', t('Constante')], ['easeOut', t('Trava')], ['easeIn', t('Acelera')], ['easeInOut', t('Suave')], ['spring', t('Mola')]] as const} onChange={(v) => set({ ease: v })} />
      </>}
      {hold !== null && <p className="v1Info">{t('Fica parado {s} s entre a entrada e a saída.', { s: hold.toFixed(2).replace('.', ',') })}</p>}
    </div>}

    <details className="taAdv"><summary>{t('Ajustes finos do efeito')}</summary>
      {tab === 'in' && write?.fix !== undefined && <div className="row" style={{ marginTop: 6, flexWrap: 'wrap', gap: 4 }}><span className="lbl">{t('Erro')}</span><input className="inp" style={{ flex: 1, minWidth: 110 }} aria-label={t('Como sai errado')} placeholder={t('Como sai errado (vazio = automático)')} value={wrong ?? write.fix} onChange={(e) => setWrong(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} onBlur={() => { if (wrong !== null && wrong !== write.fix) run('typo', one.d.text.entry?.[0]); }} /></div>}
      {write?.cursor && <div className="row" style={{ marginTop: 6, gap: 6, alignItems: 'center' }}><span className="lbl">{t('Cursor')}</span><input type="color" aria-label={t('Cor da linha do cursor')} value={write.cursorColor ?? '#ff3b30'} onChange={(e) => { const c = e.target.value; S.mutate('Cor do cursor', (p) => { for (const x of texts) { const w = objOf(shotOf(p, S.shotId), x)?.d.text?.write; if (w) w.cursorColor = c; } }); }} />{write.cursorColor && <button type="button" className="btn sm" onClick={() => S.mutate('Cor do cursor', (p) => { for (const x of texts) delete objOf(shotOf(p, S.shotId), x)?.d.text?.write?.cursorColor; })}>{t('Igual ao texto')}</button>}</div>}
      {!curRange && <p className="lbl">{t('Sem efeito ativo em «{n}». Escolha um cartão acima.', { n: tabName })}</p>}
    </details>

    {on && <div className="taFoot"><span className="lbl">{t('Começa em Q{n}', { n: (one.d.text?.entry?.[0] ?? S.frame) + 1 })}</span><button type="button" className="btn sm" onClick={() => { stopPreview(); setPrevBusy(false); S.mutate('Tirar animação do texto', (p) => { for (const x of texts) clearTextFx(shotOf(p, S.shotId), x); }); }}><Ic n="reset" s={14} />{t('Limpar efeitos')}</button></div>}
  </div>;
}

export function TextAnimSheet() {
  const S = useUI(), id = S.sel.length ? objOf(S.shot(), S.sel[0]) : undefined;
  const embeddedVisible = S.panelOpen && S.panel === 'props';
  const show = S.textFx && id?.type === 'text' && !S.penActive && !embeddedVisible;
  useEffect(() => { if (S.textFx && id?.type !== 'text') S.set({ textFx: false }); }, [S.textFx, id?.type]);
  if (!show) return null;
  return <section className="textAnimSheet" role="dialog" aria-label={t('Animar texto')} onPointerDown={(e) => e.stopPropagation()}>
    <header className="sheetHead"><Ic n="textAnim" s={18} /><b>{t('Animar texto')}</b><button type="button" className="closeBtn" onClick={() => S.set({ textFx: false })}><Ic n="close" s={15} />{t('Fechar')}</button></header>
    <div className="sheetBody"><TextAnimator ids={S.sel} /></div>
  </section>;
}
