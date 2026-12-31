// Som do filme: várias faixas, com corte, volume, entradas e saídas suaves, repetição e panorâmica. As mesmas contas servem a
// reprodução (nós Web Audio agendados no relógio do áudio) e a exportação (mistura em PCM): o que se ouve é o que sai.
import type { AudioClip, Project } from '../core/types';
import { clamp, uid } from '../core/util';
import { assetURL } from './assets';
import { cachedBuffer, decodeAsset, getCtx } from './audio';

export interface Pcm { sampleRate: number; numberOfChannels: number; duration?: number; length?: number; getChannelData(c: number): Float32Array }
const lenOf = (b: Pcm) => b.duration ?? b.getChannelData(0).length / b.sampleRate;
/** Faixas do projeto. Os projetos anteriores têm uma só, em `audio`. */
export function soundsOf(p: Project): AudioClip[] { if (Array.isArray(p.sounds)) return p.sounds; const a = p.audio; return a ? [{ id: 'som1', asset: a.asset, name: a.name, start: a.offset, in: 0, dur: null, vol: a.volume, mute: a.mute, fin: 0, fout: 0 }] : []; }
/** Muda as faixas. A primeira continua também em `audio`, para o projeto não ficar mudo numa versão anterior. */
export function editSounds(p: Project, fn: (l: AudioClip[]) => AudioClip[] | void) { const l = soundsOf(p).map((c) => ({ ...c })), out = fn(l) ?? l; p.sounds = out; const a = out[0]; p.audio = a ? { asset: a.asset, name: a.name, offset: a.start, volume: a.vol, mute: !!a.mute } : null; }
export const newSound = (asset: string, name: string, start: number): AudioClip => ({ id: uid('som'), asset, name, start: Math.max(0, Math.round(start)), in: 0, dur: null, vol: 1, fin: 0, fout: 0, pan: 0 });
/** As que se ouvem: «só esta» manda sobre as outras. */
export const audible = (l: AudioClip[]) => { const solo = l.some((c) => c.solo && !c.mute); return l.filter((c) => !c.mute && c.vol > 0 && (!solo || c.solo)); };
/** Duração na linha do tempo, em segundos. */
export const spanOf = (c: AudioClip, total: number) => { const rest = Math.max(0, total - c.in); return c.loop ? c.dur ?? Infinity : Math.min(c.dur ?? rest, rest); };
/** Volume no segundo `t` do trecho: entrada e saída suaves, sem estalos nas pontas. */
export function envAt(c: AudioClip, t: number, span: number): number { if (t < 0 || t > span) return 0; let k = 1; if (c.fin > 0) k = Math.min(k, t / c.fin); if (c.fout > 0 && Number.isFinite(span)) k = Math.min(k, (span - t) / c.fout); return c.vol * clamp(k, 0, 1); }

export async function loadSounds(p: Project, list = audible(soundsOf(p))): Promise<{ bufs: Map<string, AudioBuffer>; failed: string[] }> {
  const bufs = new Map<string, AudioBuffer>(), failed: string[] = []; for (const id of new Set(list.map((c) => c.asset))) { const url = assetURL(id); try { if (!url) throw new Error('ausente'); bufs.set(id, await decodeAsset(id, url)); } catch { failed.push(list.find((c) => c.asset === id)?.name ?? id); } } return { bufs, failed };
}
export const readySounds = (list: AudioClip[]) => { const m = new Map<string, AudioBuffer>(); for (const c of list) { const b = cachedBuffer(c.asset); if (!b) return null; m.set(c.asset, b); } return m; };

/** Agenda e cala as faixas. Tudo no relógio do áudio: nada depende do React, nem de quanto custa desenhar um quadro. */
export class Mixer {
  private live: { s: AudioBufferSourceNode; g: GainNode }[] = []; private bus: GainNode | null = null;
  get playing() { return this.live.length > 0; }
  /** `from` e `to`: segundos na linha do tempo; `when`: instante do relógio de áudio em que `from` se ouve. */
  schedule(list: AudioClip[], bufs: Map<string, AudioBuffer>, fps: number, from: number, to: number, when: number, rate = 1) {
    const c = getCtx(); if (!c) return; if (!this.bus) { this.bus = c.createGain(); this.bus.connect(c.destination); }
    for (const q of list) {
      const b = bufs.get(q.asset); if (!b) continue; const t0 = q.start / fps, span = spanOf(q, b.duration), end = Math.min(to, t0 + span), a = Math.max(from, t0); if (end - a < 0.004) continue;
      const s = c.createBufferSource(), g = c.createGain(), at = when + (a - from) / rate, off = a - t0, len = end - a, body = Math.max(0.02, b.duration - q.in); s.buffer = b; s.playbackRate.value = rate; let tail: AudioNode = g; s.connect(g); if (q.pan && c.createStereoPanner) { const n = c.createStereoPanner(); n.pan.value = clamp(q.pan, -1, 1); g.connect(n); tail = n; } tail.connect(this.bus);
      const v = g.gain, T = (x: number) => at + (x - off) / rate, tiny = 0.004; v.setValueAtTime(off > 0.001 || from > t0 ? 0 : envAt(q, off, span), at); v.linearRampToValueAtTime(envAt(q, off + tiny, span), at + tiny / rate);
      if (q.fin > 0 && off < q.fin) v.linearRampToValueAtTime(envAt(q, Math.min(q.fin, off + len), span), T(Math.min(q.fin, off + len))); if (q.fout > 0 && Number.isFinite(span) && off + len > span - q.fout) { const z = Math.max(off + tiny, span - q.fout); v.setValueAtTime(envAt(q, z, span), T(z)); v.linearRampToValueAtTime(envAt(q, off + len, span), T(off + len)); }
      if (q.loop) { s.loop = true; s.loopStart = q.in; s.loopEnd = b.duration; s.start(at, q.in + (off % body)); } else s.start(at, q.in + off); s.stop(at + len / rate + 0.002); const item = { s, g }; this.live.push(item); s.onended = () => { this.live = this.live.filter((x) => x !== item); g.disconnect(); };
    }
  }
  /** Cala já. Uma descida de 6 ms evita o estalo e é curta demais para se notar. */
  stop() { const c = getCtx(), l = this.live; this.live = []; if (!c) return; const t = c.currentTime; for (const { s, g } of l) { try { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, 0.0015); s.stop(t + 0.008); } catch { try { s.stop(); } catch { /* já parado */ } } } }
}

/** Mistura o intervalo [from, from+dur) em estéreo. */
export function mixDown(list: AudioClip[], bufs: Map<string, Pcm>, fps: number, from: number, dur: number, sr = 48000): Float32Array[] {
  const n = Math.max(1, Math.ceil(dur * sr)), L = new Float32Array(n), R = new Float32Array(n);
  for (const q of audible(list)) {
    const b = bufs.get(q.asset); if (!b) continue; const total = lenOf(b), t0 = q.start / fps, span = spanOf(q, total), i0 = Math.max(0, Math.ceil((t0 - from) * sr)), i1 = Math.min(n, Math.floor((Math.min(from + dur, t0 + span) - from) * sr)); if (i1 <= i0) continue;
    const l = b.getChannelData(0), r = b.numberOfChannels > 1 ? b.getChannelData(1) : l, N = l.length, body = Math.max(0.02, total - q.in), pan = clamp(q.pan ?? 0, -1, 1), stereo = b.numberOfChannels > 1, ang = (pan + 1) * Math.PI / 4; // mesmas leis do StereoPannerNode
    for (let i = i0; i < i1; i++) { const t = from + i / sr - t0, x = (q.in + (q.loop ? t % body : t)) * b.sampleRate, j = Math.floor(x), u = x - j; if (j >= N) continue; const k = j + 1 < N ? j + 1 : j, e = envAt(q, t, span), a = l[j] + (l[k] - l[j]) * u, c = r[j] + (r[k] - r[j]) * u;
      if (!pan) { L[i] += a * e; R[i] += c * e; } else if (!stereo) { L[i] += a * e * Math.cos(ang); R[i] += a * e * Math.sin(ang); } else if (pan < 0) { const h = (pan + 1) * Math.PI / 2; L[i] += (a + c * Math.cos(h)) * e; R[i] += c * Math.sin(h) * e; } else { const h = pan * Math.PI / 2; L[i] += a * Math.cos(h) * e; R[i] += (c + a * Math.sin(h)) * e; } }
  }
  let peak = 0; for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i])); if (peak > 1) { const k = 0.985 / peak; for (let i = 0; i < n; i++) { L[i] *= k; R[i] *= k; } } return [L, R]; // várias faixas altas ao mesmo tempo não podem distorcer
}
