// Duração do plano (unidade temporal da timeline): campos em segundos e quadros, independente das faixas animadas.
import type { Shot, Track } from './types';
import { evalTrack } from '../engine/anim';
import { removeTextFx, retimeTextFx } from './textfx';

export type DurPolicy = 'trim' | 'scale';
/** Guarda a preferência do comportamento ao encurtar (B/D configurável): cortar fora do fim ou reajustar proporções. */
export const framesToSec = (frames: number, fps: number) => +((frames) / Math.max(1, fps)).toFixed(2);
export const secToFrames = (sec: number, fps: number) => Math.max(1, Math.round(sec * Math.max(1, fps)));

/** Aumentar preserva todas as chaves no sítio. Encurtar trata com segurança chaves, marcadores, transição e efeitos de texto. */
export function setShotDuration(sh: Shot, rawDur: number, policy: DurPolicy = 'trim'): { oldDur: number; dur: number; removedKeys: number; scaled: boolean } {
  const oldDur = Math.max(1, sh.dur | 0) || 1;
  const dur = Math.max(1, Math.min(20000, Math.round(rawDur) || 1));
  let removedKeys = 0, scaled = false;
  if (dur === oldDur) return { oldDur, dur, removedKeys, scaled };

  if (dur > oldDur) {
    // Aumento: chaves ficam exatamente onde estão; as animações mantêm a sua própria duração.
    sh.dur = dur;
    sh.trIn.dur = Math.max(0, Math.min(sh.trIn.dur, sh.dur));
    return { oldDur, dur, removedKeys, scaled };
  }

  const last = dur - 1;
  if (policy === 'scale' && oldDur > 1) {
    // Modo opcional «reajustar»: comprime as chaves proporcionalmente para caberem no novo tempo do plano.
    const seenByTr = new Map<Track, Map<number, number>>();
    for (const row of Object.values(sh.tracks)) for (const tr of Object.values(row)) {
      const map = new Map<number, number>();
      const ks: typeof tr.k = [];
      for (const k of tr.k) {
        const nf = Math.min(last, Math.max(0, Math.round((k.f / (oldDur - 1)) * last)));
        const prev = map.get(nf);
        const item = { ...k, f: nf };
        if (prev !== undefined) ks[prev] = item; else { map.set(nf, ks.length); ks.push(item); }
      }
      ks.sort((a, b) => a.f - b.f);
      tr.k = ks; scaled = true;
      void seenByTr;
    }
  } else {
    // Modo padrão («preservar tempos das animações»): remove só chaves fora do novo intervalo, no sítio exato das que ficam.
    for (const [id, row] of Object.entries(sh.tracks)) {
      for (const [p, tr] of Object.entries(row)) {
        const before = tr.k.length;
        tr.k = tr.k.filter((k) => k.f <= last);
        removedKeys += before - tr.k.length;
        if (!tr.k.length && !tr.expr) delete row[p];
      }
      if (!Object.keys(row).length && id !== 'camera') delete sh.tracks[id];
      else if (!Object.keys(row).length) delete sh.tracks[id];
    }
  }
  sh.dur = dur;

  // Marcadores fora do novo fim saem (ficam acessíveis com Desfazer).
  sh.markers = sh.markers.filter((m) => m.f >= 0 && m.f <= last);
  if (sh.trIn) sh.trIn.dur = Math.max(1, Math.min(sh.trIn.dur || 1, Math.max(1, dur)));

  // Efeitos de texto: ajusta intervalos de forma segura para não prenderem o texto invisível.
  for (const o of sh.objects) {
    if (o.type !== 'text' || !o.d.text) continue;
    const tx = o.d.text;

    const ranges: [ 'in' | 'loop' | 'out', [number, number, string[]] | undefined ][] = [['in', tx.entry], ['out', tx.exit], ['loop', undefined]];
    for (const [kind, span] of ranges) {
      if (kind === 'loop') {
        if (tx.motion) {
          const keys = sh.tracks[o.id]?.phase?.k ?? [];
          const vis = keys.filter((k) => k.v >= 0).map((k) => k.f);
          if (vis.length) {
            const a = Math.min(...vis), b = Math.max(...vis);
            if (a <= last) { try { retimeTextFx(sh, o.id, 'loop', Math.min(a, Math.max(0, last - 1)), Math.max(Math.min(a, Math.max(0, last - 1)) + 1, Math.min(last, b)), 24); } catch { removeTextFx(sh, o.id, kind); } }
            else removeTextFx(sh, o.id, kind);
          } else removeTextFx(sh, o.id, kind);
        }
        continue;
      }
      if (!span) continue;
      const [a, b] = span;
      if (a > last) removeTextFx(sh, o.id, kind);
      else if (b > last || a < 0) { try { retimeTextFx(sh, o.id, kind, Math.max(0, Math.min(a, last - 1)), Math.max(Math.max(0, Math.min(a, last - 1)) + 1, Math.min(last, b)), 24); } catch { removeTextFx(sh, o.id, kind); } }
    }
    // Garantia final: texto não fica bloqueado com reveal/opacity zero residual depois do corte.
    const rr = sh.tracks[o.id]?.reveal;
    if (rr) rr.k = rr.k.filter((k) => k.f <= last);
    void evalTrack;
  }
  return { oldDur, dur, removedKeys, scaled };
}
