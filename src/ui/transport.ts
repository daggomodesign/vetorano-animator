// Transporte: o relógio da reprodução. Vive fora do React e reage à loja no mesmo instante em que ela muda.
// Até à RC20 a pausa esperava pelo efeito do Estúdio, que só corre depois de o editor se redesenhar: com um plano pesado o som
// continuava. E, quando o áudio ainda estava a ser descodificado, começava na posição de partida e ficava atrasado até ao fim.
// Com som, manda o relógio do áudio (já com o atraso da saída, importante em auriculares Bluetooth); sem som, o do sistema.
import { shotCursor, useApp } from '../core/store';
import type { AudioClip, Project } from '../core/types';
import { flatShots, locateFlat, type FlatShot } from '../engine/scene';
import { getCtx } from '../io/audio';
import { audible, loadSounds, Mixer, readySounds, soundsOf } from '../io/mixer';
import { t } from '../i18n';

const mixer = new Mixer(), app = () => useApp.getState();
/** Instante do áudio que se está a ouvir agora. */
export function heardAt(c: AudioContext): number {
  const lat = c.outputLatency || c.baseLatency || 0, plain = c.currentTime - lat; try { const s = c.getOutputTimestamp?.(); if (s?.performanceTime && s.contextTime) { const x = s.contextTime + (performance.now() - s.performanceTime) / 1000; if (Math.abs(x - plain) < 0.25) return x; } } catch { /* navegador sem este relógio */ } return plain;
}
interface Run { fl: FlatShot[]; fps: number; rate: number; all: boolean; lo: number; hi: number; /** âncora: posição `pos` (quadros) no instante `at` do relógio */ pos: number; at: number; clock: 'sys' | 'audio'; list: AudioClip[]; bufs: Map<string, AudioBuffer> | null; next: number; last: number; /** maior posição já mostrada nesta volta */ top: number; project: Project; token: number }
let run: Run | null = null, raf = 0, inside = false, token = 0, resume: { key: string; pos: number } | null = null, warned = '';
const hiEnd = (r: Run) => r.hi + 1, globalOf = (r: Run, f: number, id: string) => (r.fl.find((x) => x.shot.id === id)?.start ?? 0) + f;
/** Segundos do filme correspondentes a uma posição do intervalo em reprodução. */
const film = (r: Run, pos: number) => (r.all ? pos : globalOf(r, pos, app().shotId)) / r.fps;
const now = (r: Run) => (r.clock === 'audio' ? heardAt(getCtx()!) : performance.now() / 1000), posNow = (r: Run) => r.pos + Math.max(0, now(r) - r.at) * r.rate * r.fps;
/** Posição exata (com fração de quadro): serve para medir e para retomar no mesmo ponto. */
export const playhead = (): number | null => (run ? posNow(run) : null);
export const soundClock = () => run?.clock ?? null;

function pass(r: Run, from: number, when: number) { mixer.schedule(r.list, r.bufs!, r.fps, film(r, from), film(r, hiEnd(r)), when, r.rate); r.next = when + (hiEnd(r) - from) / (r.fps * r.rate); }
/** Liga o som a uma reprodução já em curso, sem mexer na imagem: entra na posição que ela tiver nesse instante. */
function join(r: Run, fresh: boolean) {
  const c = getCtx(); if (!c || c.state !== 'running' || !r.bufs || !r.list.length || app().loopMode === 'pingpong') return; mixer.stop();
  if (fresh) { const when = c.currentTime + 0.045; r.clock = 'audio'; r.at = when; pass(r, r.pos, when); return; } // no arranque a imagem espera pelo primeiro som
  const p = posNow(r), heard = heardAt(c), when = c.currentTime + 0.05, at = p + (when - heard) * r.rate * r.fps; r.clock = 'audio'; r.pos = p; r.at = heard; if (at < hiEnd(r)) pass(r, at, when); else r.next = heard + (hiEnd(r) - p) / (r.fps * r.rate);
}
function show(r: Run, pos: number) {
  const f = Math.max(r.lo, Math.min(r.hi, Math.floor(pos + 1e-6))); if (f === r.last) return; r.last = f; inside = true; const s = app();
  if (r.all) { const l = locateFlat(r.fl, f); if (l) { if (l.fs.shot.id !== s.shotId) useApp.setState(shotCursor(l.fs.shot.id, l.f)); else useApp.setState({ frame: l.f }); } } else useApp.setState({ frame: f }); inside = false;
}
function tick() {
  const r = run; if (!r) return; const mode = app().loopMode, c = getCtx(); if (r.clock === 'audio' && c?.state !== 'running') { r.pos = Math.max(r.lo, r.top); r.at = performance.now() / 1000; r.clock = 'sys'; mixer.stop(); } // chamada ou outra app levou o som: a imagem continua
  let p = (r.top = Math.max(r.top, posNow(r))); const len = Math.max(1, r.hi - r.lo + 1);
  if (mode === 'pingpong') { const s = Math.max(1, r.hi - r.lo), m = (p - r.lo) % (2 * s); show(r, len === 1 ? r.lo : r.lo + Math.min(m, 2 * s - m)); raf = requestAnimationFrame(tick); return; }
  if (mode === 'loop' && r.clock === 'audio' && r.bufs && c!.currentTime > r.next - 0.22) pass(r, r.lo, r.next); // a volta seguinte é agendada antes de acabar esta: o som não tem emenda
  if (p >= hiEnd(r)) {
    if (mode === 'once') { show(r, r.hi); stop(); inside = true; useApp.setState({ playing: false, playEnded: true }); inside = false; resume = null; endReview(); return; }
    const over = (p - r.lo) % len; r.at = now(r) - over / (r.fps * r.rate); r.pos = r.lo; p = r.top = r.lo + over; r.last = -1; // a nova âncora é o instante exato em que a volta fechou
  }
  show(r, p); raf = requestAnimationFrame(tick);
}
function stop() { cancelAnimationFrame(raf); raf = 0; mixer.stop(); run = null; token++; }
const endReview = () => { const v = app().review; if (v) useApp.setState({ review: null, playScope: v.scope }); };

function start(at?: number) {
  const s = app(), P = s.project; if (!P) return; stop(); const fl = flatShots(P), all = s.playScope === 'all', total = fl.reduce((a, x) => a + x.shot.dur, 0), lo = s.range ? s.range[0] : 0, hi = Math.max(lo, s.range ? s.range[1] : all ? total - 1 : s.shot().dur - 1);
  const list = audible(soundsOf(P)), r: Run = { fl, fps: P.fps, rate: s.speed || 1, all, lo, hi, pos: 0, at: performance.now() / 1000, clock: 'sys', list, bufs: null, next: Infinity, last: -1, top: -Infinity, project: P, token: ++token }; const here = all ? globalOf(r, s.frame, s.shotId) : s.frame, key = `${P.id}|${s.shotId}|${s.frame}|${all}`;
  r.pos = at ?? (resume?.key === key ? resume.pos : here); if (s.playEnded || r.pos < lo || r.pos >= hi + 1) r.pos = lo; resume = null; run = r; const c = list.length ? getCtx() : null, my = r.token, alive = () => run === r && r.token === my;
  if (c) {
    r.bufs = readySounds(list); const wake = c.state === 'running' ? null : c.resume().catch(() => {}); // dentro do toque: o iOS só deixa abrir o som assim
    if (r.bufs && !wake) join(r, at === undefined); else { const need = r.bufs ? Promise.resolve(null) : loadSounds(P, list); Promise.all([wake, need]).then(([, got]) => { if (!alive()) return; if (got) { r.bufs = got.bufs; if (got.failed.length && warned !== P.id + got.failed.join()) { warned = P.id + got.failed.join(); app().toast(t('Não foi possível ler o som: {n}.', { n: got.failed.join(', ') }), 'err'); } } join(r, false); }); }
  }
  show(r, r.pos); raf = requestAnimationFrame(tick);
}
/** Guarda a fração de quadro em que parou: pausar e retomar várias vezes não vai comendo nem repetindo som. */
function pause() { if (!run) return; const p = Math.min(posNow(run), hiEnd(run) - 1e-3), r = run; stop(); const s = app(); if (s.loopMode !== 'pingpong' && Math.abs(p - r.last) < 1.5 && s.project) resume = { key: `${s.project.id}|${s.shotId}|${s.frame}|${r.all}`, pos: Math.max(p, r.last) }; }

/** Liga o transporte à loja. Devolve a função que o desliga. */
export function attachTransport(): () => void {
  const off = useApp.subscribe((s, was) => {
    if (inside) return; if (!s.playing) { if (was.playing) { pause(); endReview(); } return; }
    if (!was.playing) { start(); return; } if (!run) return;
    if (s.speed !== was.speed || s.playScope !== was.playScope || s.range !== was.range || s.loopMode !== was.loopMode) { const p = posNow(run), g = run.all ? p : globalOf(run, p, was.shotId), all = s.playScope === 'all'; start(all ? g : Math.max(0, g - (run.fl.find((x) => x.shot.id === s.shotId)?.start ?? 0))); return; }
    if (s.frame !== was.frame || s.shotId !== was.shotId) { if (s.playEnded) useApp.setState({ playEnded: false }); start(s.playScope === 'all' ? globalOf(run, s.frame, s.shotId) : s.frame); return; } // arrastar a agulha a tocar
    if (s.project !== was.project && s.project) { const a = JSON.stringify(soundsOf(s.project)), b = JSON.stringify(soundsOf(was.project!)); if (a !== b || flatShots(s.project).some((x, i) => x.end !== run!.fl[i]?.end)) start(posNow(run)); }
  });
  const hide = () => { if (document.visibilityState === 'hidden' && app().playing) useApp.setState({ playing: false }); }, wake = () => { const c = getCtx(); if (run && c?.state === 'running' && run.clock === 'sys') join(run, false); }, c0 = getCtx();
  document.addEventListener('visibilitychange', hide); c0?.addEventListener?.('statechange', wake); if (app().playing) start();
  return () => { off(); stop(); document.removeEventListener('visibilitychange', hide); c0?.removeEventListener?.('statechange', wake); };
}
/** Descodifica o som antes de ser preciso: o primeiro toque em «Reproduzir» já o encontra pronto. */
export function warmSounds() { const P = app().project; if (P) loadSounds(P).catch(() => {}); }
/** Quadro global em que está a agulha. */
export const globalFrame = () => { const s = app(); return s.project ? (flatShots(s.project).find((x) => x.shot.id === s.shotId)?.start ?? 0) + s.frame : 0; };

let undoView: (() => void) | null = null;
/** Mostra um trecho uma vez, com som e à velocidade certa, e devolve o editor exatamente como estava: agulha, seleção, vista e repetição. */
export function previewFilm(o: { from: number; to: number; /** quadros do filme inteiro, em vez do plano */ all?: boolean; /** na vista da câmara */ cam?: boolean }) {
  undoView?.(); const s = app(), P = s.project; if (!P || s.penActive) return; if (s.playing) useApp.setState({ playing: false }); const n = app(), keep = { range: n.range, loopMode: n.loopMode, playScope: n.playScope, viewMode: n.viewMode, frame: n.frame, shotId: n.shotId, sel: n.sel, focus: n.focus, speed: n.speed }, id = P.id;
  const off = useApp.subscribe((a, b) => { if (a.screen !== 'studio' || a.project?.id !== id) { off(); undoView = null; } else if (b.playing && !a.playing) back(); }), back = () => { off(); undoView = null; useApp.setState({ ...keep, playEnded: false }); }; undoView = back;
  const from = Math.max(0, Math.round(o.from)), to = Math.max(from + 1, Math.round(o.to)), at = o.all ? locateFlat(flatShots(P), from) : null; resume = null;
  useApp.setState({ ...(at ? { shotId: at.fs.shot.id, frame: at.f } : { frame: from }), range: [from, to], loopMode: 'once', playScope: o.all ? 'all' : 'shot', viewMode: o.cam ? 'camera' : 'edit', speed: 1, playEnded: false, playing: true });
}
