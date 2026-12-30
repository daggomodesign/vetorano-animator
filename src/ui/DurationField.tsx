import { useEffect, useState } from 'react';
import { useApp } from '../core/store';
import { framesToSec, secToFrames, setShotDuration, type DurPolicy } from '../core/duration';
import { shotOf } from '../core/ops';
import { t } from '../i18n';

export function getDurPolicy(): DurPolicy {
  try { return localStorage.getItem('va-dur-policy') === 'scale' ? 'scale' : 'trim'; } catch { return 'trim'; }
}
export function setDurPolicy(p: DurPolicy) { try { localStorage.setItem('va-dur-policy', p); } catch { /* privado */ } dispatchEvent(new CustomEvent('va-dur-policy')); }

/** Campo numérico simples que aceita digitar livremente (ponto ou vírgula) e só aplica valores válidos. */
export function DurNum({ value, onCommit, label, unit, step = 1, min = 1, max = 20000, compact = false, short }: { value: number; onCommit: (v: number) => void; label: string; unit: string; step?: number; min?: number; max?: number; compact?: boolean; short?: string }) {
  const [txt, setTxt] = useState<string | null>(null);
  useEffect(() => setTxt(null), [value]);
  return (
    <label className={'durNum' + (compact ? ' compact' : '')} title={label}>
      <span className="durNumLbl">{short ?? (compact ? unit : label)}</span>
      <span className="durNumIn">
        <input className="inp" inputMode="decimal" aria-label={label} value={txt ?? String(value)} min={min} max={max}
          onFocus={(e) => { useApp.getState().set({ playing: false }); setTxt(e.target.value); e.target.select(); }}
          onChange={(e) => setTxt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); }
            if (e.key === 'Escape') { setTxt(null); e.currentTarget.blur(); }
            if (e.key === 'ArrowUp') { e.preventDefault(); onCommit(Math.min(max, Math.round((txt ? Number(txt.replace(',', '.')) : value) + step))); }
            if (e.key === 'ArrowDown') { e.preventDefault(); onCommit(Math.max(min, Math.round((txt ? Number(txt.replace(',', '.')) : value) - step))); }
          }}
          onBlur={() => {
            if (txt !== null) { const n = parseFloat(txt.replace(',', '.')); if (Number.isFinite(n)) onCommit(Math.max(min, Math.min(max, n))); }
            setTxt(null);
          }} />
        <span className="durUnit">{unit}</span>
      </span>
    </label>
  );
}

/** Edita `shot.dur` (plano/cena na timeline) com a política global partilhada e limpa estados fora do intervalo. */
export function commitShotDur(frames: number) {
  const s = useApp.getState(); if (!s.project) return;
  const nf = Math.max(1, Math.min(20000, Math.round(frames)));
  const curSh = shotOf(s.project, s.shotId), old = curSh.dur; if (nf === old) return;
  let removed = 0;
  s.mutate('Duração do plano', (p) => { const r = setShotDuration(shotOf(p, s.shotId), nf, getDurPolicy()); removed = r.removedKeys; });
  const a = useApp.getState();
  const patch: Partial<ReturnType<typeof useApp.getState>> = {};
  if (a.frame > nf - 1) (patch as any).frame = nf - 1;
  if (a.range && (a.range[0] >= nf || a.range[1] >= nf)) (patch as any).range = a.range[0] >= nf ? null : [a.range[0], nf - 1];
  if (a.keySel.length) (patch as any).keySel = a.keySel.filter((k) => a.shot().tracks[k.id]?.[k.prop]?.k.some((kk) => kk.f === k.f));
  if (Object.keys(patch).length) a.set(patch as any);
  if (removed > 0) a.toast(t('{n} chaves fora do novo fim foram removidas (Desfazer repõe).', { n: removed }), 'info');
}

export function DurationFields({ compact = false, withPolicy = false }: { compact?: boolean; withPolicy?: boolean }) {
  const project = useApp((s) => s.project)!, dur = useApp((s) => s.shot().dur);
  const [pol, setPol] = useState<DurPolicy>(getDurPolicy);
  useEffect(() => { const f = () => setPol(getDurPolicy()); addEventListener('va-dur-policy', f); return () => removeEventListener('va-dur-policy', f); }, []);
  const fps = project.fps;
  return <div className={'durFields' + (compact ? ' compact' : '')} data-dur-fields="">
    <DurNum compact={compact} label={t('Duração em quadros')} unit="q" value={dur} step={1} onCommit={(v) => commitShotDur(Math.round(v))} />
    <DurNum compact={compact} label={t('Duração em segundos')} unit="s" value={framesToSec(dur, fps)} step={+(1 / fps).toFixed(3)} min={+(1 / fps).toFixed(3)} max={20000} onCommit={(v) => commitShotDur(secToFrames(v, fps))} />
    <span className="lbl durFps">{fps} fps</span>
    {withPolicy && <label className="durPolRow lbl"><span>{t('Ao diminuir a duração')}</span><select className="inp" aria-label={t('Comportamento ao diminuir a duração')} value={pol} onChange={(e) => { setDurPolicy(e.target.value as DurPolicy); setPol(e.target.value as DurPolicy); }}><option value="trim">{t('Manter posições das chaves e cortar o que passa do fim')}</option><option value="scale">{t('Reajustar animações proporcionalmente ao novo tempo')}</option></select></label>}
  </div>;
}
