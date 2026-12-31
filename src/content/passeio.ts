// «Um passeio» — demonstração da 1.0.0: quatro planos em que cenário, passo, câmera, texto, transições e três faixas de som
// trabalham juntos. Tudo é editável, e nada aqui é especial: são as mesmas funções que os painéis usam.
import type { Asset, CamMove, LookItem, Project, Shot } from '../core/types';
import { applyTextFx } from '../core/textfx';
import { uid } from '../core/util';
import { newCine } from '../engine/cine';
import { newScenery } from '../engine/live';
import { newObj, newShot } from '../engine/scene';
import { bytesToDataURL } from '../io/assets';
import { encodeWav } from '../io/audio';
import { newClip, type ActionId } from '../lab/model';
import { STARTERS } from '../lab/starters';
import { place } from '../lab/sync';
import { putScene } from './cenario/cenas';
import type { Tone } from './cenario/kit';

const SR = 22050, FPS = 24;
const wav = (name: string, sec: number, fn: (put: (t: number, f: number, d: number, v: number, kind?: 'corda' | 'madeira' | 'baixo') => void, d: Float32Array) => void): Asset => {
  const d = new Float32Array(Math.round(sec * SR)); fn((t, f, len, v, kind = 'corda') => { const a = Math.round(t * SR), n = Math.min(d.length - a, Math.round(len * SR)); for (let i = 0; i < n; i++) { const s = i / SR, w = Math.PI * 2 * f * s, e = Math.exp(-s * (kind === 'madeira' ? 16 : kind === 'baixo' ? 3.4 : 5)) * Math.min(1, i / 60) * Math.min(1, (n - i) / 200); d[a + i] += v * e * (kind === 'corda' ? Math.sin(w) + 0.42 * Math.sin(2.003 * w) + 0.16 * Math.sin(3.01 * w) : kind === 'baixo' ? Math.sin(w) + 0.3 * Math.sin(2 * w) : Math.sin(w) + 0.5 * Math.sin(2.7 * w)); } }, d);
  let p = 0; for (const x of d) p = Math.max(p, Math.abs(x)); if (p > 0.92) for (let i = 0; i < d.length; i++) d[i] *= 0.92 / p; const bytes = encodeWav([d], SR); return { meta: { id: uid('a'), name, kind: 'audio', mime: 'audio/wav', size: bytes.length, license: 'CC0-1.0' }, data: bytesToDataURL(bytes, 'audio/wav') };
};
const hz = (n: number) => 440 * 2 ** ((n - 69) / 12);
const theme = () => wav('Um passeio.wav', 16, (put) => { const chords = [[48, 64, 67, 72], [45, 60, 64, 69], [41, 60, 65, 69], [43, 59, 62, 67]], tune = [76, 0, 79, 0, 81, 79, 76, 0, 72, 0, 76, 0, 74, 72, 69, 0, 72, 0, 77, 0, 76, 74, 72, 0, 71, 0, 74, 0, 79, 0, 0, 0]; for (let b = 0; b < 8; b++) { const c = chords[b % 4], t = b * 2; put(t, hz(c[0]), 1.4, 0.34, 'baixo'); put(t + 1, hz(c[0] + 7), 0.9, 0.24, 'baixo'); for (const k of [0.5, 1.5]) for (const n of c.slice(1)) put(t + k, hz(n), 0.42, 0.075); for (let i = 0; i < 8; i++) { const n = tune[((b % 4) * 8 + i) % 32]; if (n && (b < 7 || i < 2)) put(t + i * 0.25 + (i % 2 ? 0.03 : 0), hz(n), 0.7, b < 4 ? 0.17 : 0.2); } } });
/** Um toque no chão a cada contacto do pé: 12 quadros por passo, como a caminhada. */
const steps = () => wav('Passos.wav', 1, (put) => { for (const [t, f] of [[0, 190], [0.5, 168]]) { put(t, f, 0.12, 0.7, 'madeira'); put(t + 0.055, f * 2.4, 0.05, 0.22, 'madeira'); } });
const sea = () => wav('Mar.wav', 5, (_put, d) => { let a = 0, b = 0, s = 7; const n = d.length, X = Math.round(SR * 0.6), y = new Float32Array(n + X); for (let i = 0; i < y.length; i++) { s = (s * 16807) % 2147483647; a += (s / 1073741823.5 - 1 - a) * 0.09; b += (a - b) * 0.35; y[i] = b * 2.6; } for (let i = 0; i < n; i++) { const w = i < X ? i / X : 1; d[i] = (y[i] * w + (i < X ? y[n + i] * (1 - w) : 0)) * (0.55 + 0.45 * Math.sin((i / n) * Math.PI * 2 - 1.2)); } }); // o fim liga ao princípio

export function montarPasseio(p: Project): { project: Project; assets: Asset[] } {
  const mk = (name: string, scene: string, tone: Tone, trIn: Shot['trIn']): Shot => { const s = newShot(name, 96, p.width, p.height); putScene(s, scene, tone, p.height); s.trIn = trIn; s.cine = newCine(p.width, p.height); return s; }, who = (s: Shot, i: number, acts: [ActionId, number][], x: number, view: number, scale = 1.42) => { const r = STARTERS[i], { root } = place(s, { ...r, id: uid('lab'), clips: acts.map(([a, at], n) => ({ ...newClip(a, at), ...(n ? { pin: true } : {}) })) }, FPS, { x, y: 648, scale, view }); front(s); return root; };
  /** O primeiro plano do cenário volta para cima de quem acabou de entrar. */
  const front = (s: Shot) => { const top = new Set(s.objects.filter((o) => !o.parent && o.d.scn?.front).map((o) => o.id)), of = (o: Shot['objects'][number]): string => { let q = o; while (q.parent) q = s.objects.find((x) => x.id === q.parent)!; return q.id; }; const isTop = new Map(s.objects.map((o) => [o.id, top.has(of(o))])); s.objects = [...s.objects.filter((o) => !isTop.get(o.id)), ...s.objects.filter((o) => isTop.get(o.id))]; };
  const move = (o: Partial<CamMove> & { k: CamMove['k'] }): CamMove => ({ id: uid('mv'), f: 0, d: 0, a: 0.6, s: 0.85, ...o }), look = (k: string, a: number, txt?: string): LookItem => ({ id: uid('lk'), k, a, v: 1, f: 0, d: 0, s: 0, ...(txt ? { txt } : {}) }), title = (s: Shot, str: string, y: number, size: number, fill: string, a: Parameters<typeof applyTextFx>[2], f: number, b?: Parameters<typeof applyTextFx>[2], g?: number) => { const o = newObj('text', str, { x: 640, y, fontSize: size, fill, stroke: '#f8f1e1', strokeWidth: 10 }, { text: { text: str, font: 'sans', bold: true, anchor: 'middle', onPath: '' } }); s.objects.push(o); applyTextFx(s, o.id, a, f, FPS); if (b && g) applyTextFx(s, o.id, b, g, FPS, 'fast'); };
  const rua = mk('1. A rua', 'bairro', 'dia', { type: 'cut', dur: 12 }), t = who(rua, 0, [['walk', 0]], 640, 2); rua.scenery = { ...newScenery(0), sync: t }; rua.cine!.moves = [move({ k: 'pull', d: 42, a: 0.9, to: t, ox: 14, oy: -330 }), move({ k: 'breathe', a: 0.5, v: 1 })]; title(rua, 'Um passeio', 196, 104, '#1f6b74', 'bounceIn', 36, 'scatterOut', 82);
  const parque = mk('2. O parque', 'parque', 'tarde', { type: 'paper', dur: 18, dir: 'l', ease: 'smooth', color: '#f8f1e1' }), z = who(parque, 1, [['walk', 0], ['run', 44]], 600, 2); parque.scenery = { ...newScenery(0), sync: z }; parque.cine!.moves = [move({ k: 'handheld', a: 0.55, v: 1.3 }), move({ k: 'push', f: 40, d: 50, a: 0.28, to: z, ox: 40, oy: -240, hold: true })];
  const cidade = mk('3. A cidade', 'cidade', 'noite', { type: 'whip', dur: 11, dir: 'l', ease: 'smooth', intensity: 1 }), b = who(cidade, 2, [['talk', 0]], 640, 1, 1.5); cidade.cine!.moves = [move({ k: 'handheld', a: 0.7, v: 1 }), move({ k: 'reframe', f: 26, d: 58, a: 0.85, v: 1, s: 0.5, to: b, ox: 10, oy: -330 })]; cidade.cine!.looks = [look('reality', 0.9, 'CENTRO')];
  const mar = mk('4. O mar', 'mar', 'tarde', { type: 'irisclose', dur: 30, shape: 'circle', ease: 'smooth', color: '#0d0a0c' }); who(mar, 0, [['wave', 0]], 470, 0); who(mar, 1, [['happy', 0]], 810, 0); mar.cine!.looks = [look('super8', 0.72)]; mar.cine!.moves = [move({ k: 'push', d: 90, a: 0.09, hold: true })]; title(mar, 'Fim', 236, 140, '#d1432f', 'stamp', 52);
  p.scenes = [{ id: uid('sc'), name: 'Um passeio', shots: [rua, parque, cidade, mar] }]; p.palette = ['#221c22', '#f8f1e1', '#f1e2c0', '#b9d6d2', '#4a98ad', '#4fb3a6', '#1f6b74', '#e3ae36', '#e7a69a', '#d1432f', '#9b8fb8']; p.meta = { ...p.meta, template: 'passeio', license: 'CC0-1.0', notes: 'Quatro planos de demonstração da 1.0.0: cenário em loop preso ao passo, câmera por intervalos, texto, transições e três faixas de som. Tudo editável.' };
  const M = theme(), P = steps(), S = sea(), clip = (a: Asset, start: number, o: object) => ({ id: uid('som'), asset: a.meta.id, name: a.meta.name, start, in: 0, dur: null, vol: 1, fin: 0, fout: 0, ...o }); for (const a of [M, P, S]) p.assets[a.meta.id] = { ...a.meta };
  p.sounds = [clip(M, 0, { vol: 0.8, fout: 1.2 }), clip(P, 0, { vol: 0.5, loop: true, dur: 140 / FPS }), clip(S, 276, { vol: 0.7, loop: true, dur: 108 / FPS, fin: 0.8, fout: 1.2 })]; p.audio = { asset: M.meta.id, name: M.meta.name, offset: 0, volume: 0.8, mute: false };
  return { project: p, assets: [M, P, S] };
}
