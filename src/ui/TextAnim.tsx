// Animar texto remodeado: abas por família, ritmo simples, pré-visualização fluida de um toque,
// tempos da família ativa (segundos implícitos nos quadros e duração) e opções avançadas recolhidas.
import { useEffect, useRef, useState } from 'react';
import { useApp, useUI } from '../core/store';
import { objOf, shotOf } from '../core/ops';
import { applyTextFx, clearTextFx, removeTextFx, fxRange, retimeTextFx, hasTextFx, TEXT_FX, type Pace, type TextFxId } from '../core/textfx';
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

const GROUPS: [['in', string], ['loop', string], ['out', string]] = [['in', 'Entrada'], ['loop', 'Movimento'], ['out', 'Saída']];
type Kind = 'in' | 'loop' | 'out';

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
  const tabName = tab === 'in' ? t('Entrada') : tab === 'loop' ? t('Movimento') : t('Saída');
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
        <i className="fxDemo" data-fx={q.id} aria-hidden="true"><b>A</b><b>b</b><b>c</b></i><span>{t(q.name)}</span>
      </button>)}
    </div>

    {curRange && <div className="taTimes">
      <span className="lbl"><b>{tabName}</b>:</span>
      {([0, 1] as const).map((i) => <span key={i} className="taTimeField">
        <small>{i ? t('fim') : t('ini')}</small>
        <input key={curRange[i]} className="inp" inputMode="numeric" aria-label={`${tabName} ${i ? t('termina') : t('começa')} (quadro)`} defaultValue={curRange[i] + 1}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
          onBlur={(e) => {
            const n = parseInt(e.target.value, 10) - 1; if (Number.isFinite(n) && n >= 0 && n !== curRange[i]) {
              stopPreview(); S.mutate('Duração do efeito', (p) => { const s = shotOf(p, S.shotId); for (const x of texts) { const c = fxRange(s, x, tab); if (c) retimeTextFx(s, x, tab, i ? c[0] : n, i ? n : c[1], fps); } });
            } else e.target.value = String(curRange[i] + 1);
          }} />
        <button type="button" className="btn sm" title={t('Usar o quadro atual')} onClick={() => { stopPreview(); S.mutate('Duração do efeito', (p) => { const s = shotOf(p, S.shotId); for (const x of texts) { const c = fxRange(s, x, tab); if (c) retimeTextFx(s, x, tab, i ? c[0] : useApp.getState().frame, i ? useApp.getState().frame : c[1], fps); } }); }}>Q{S.frame + 1}</button>
      </span>)}
      <span className="lbl taDurSec">({((curRange[1] - curRange[0]) / fps).toFixed(2)}s)</span>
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
