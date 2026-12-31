// Cenário vivo: camadas que se repetem sem emenda (loop) e pequenos elementos que se mexem sozinhos.
// Nada aqui grava chaves. O deslocamento é função do quadro, por isso o palco, a vista da câmara e todas as exportações mostram
// o mesmo, e a posição que a pessoa edita (`o.p`) nunca fica contaminada pelo movimento.
import type { Live, LoopSpec, Obj, Scenery, Shot } from '../core/types';
import { clamp } from '../core/util';

export interface Shift { x: number; y: number; r: number; sx: number; sy: number; op: number }
const TAU = Math.PI * 2;
export const moves = (o: Obj): boolean => !!(o.d.loop || o.d.live);
/** Propriedades com o deslocamento por cima. */
export const shifted = (p: any, s: Shift) => ({ ...p, x: (p.x || 0) + s.x, y: (p.y || 0) + s.y, rotation: (p.rotation || 0) + s.r, scaleX: (p.scaleX ?? 1) * s.sx, scaleY: (p.scaleY ?? 1) * s.sy });

// ───────────── deslocamento do chão ─────────────
type Ground = (root: Obj, fps: number) => ((f: number) => number) | null;
let provider: Ground | null = null;
/** O Creator Lab diz quanto cada personagem avança a cada quadro (lab/ground.ts): o chão anda exatamente o mesmo e o pé não escorrega. */
export const setGround = (g: Ground) => { provider = g; };
export const newScenery = (v = 120): Scenery => ({ on: true, v, dir: 1, life: 1, snap: false, ramp: 0 });

/** Área de uma rampa suave (3u²−2u³) de `r` quadros seguida de velocidade constante. */
const area = (x: number, r: number) => { if (x <= 0) return 0; if (r <= 0 || x >= r) return Math.max(0, r) / 2 + x - Math.max(0, r); const u = x / r; return r * (u * u * u - (u * u * u * u) / 2); };
/** Distância percorrida pelo plano do chão até ao quadro `f`, em unidades de cena. Positivo: quem anda vai para a direita. */
export function travel(shot: Shot, f: number, fps: number): number {
  const s = shot.scenery; if (!s || s.on === false) return 0;
  if (s.sync && provider) { const root = shot.objects.find((o) => o.id === s.sync), g = root ? provider(root, fps) : null; if (g) return g(f); }
  const a = s.f0 ?? 0, b = s.f1, r = Math.max(0, (s.ramp ?? 0) * fps);
  return ((s.dir ?? 1) * (s.v || 0) / fps) * (area(f - a, r) - (b === undefined ? 0 : area(f - Math.max(a, b - r), r)));
}
/** Fator que faz uma camada dar um número inteiro de voltas no plano. 0: a camada fica parada (não chegava a meia volta). */
function closing(total: number, w: number): number { const n = Math.round(Math.abs(total) / w); if (n) return (n * w) / Math.abs(total); return Math.abs(total) > w * 0.3 ? w / Math.abs(total) : 0; }
/** Quanto a camada em loop está deslocada neste quadro: sempre dentro de uma volta, em (−w, 0]. */
export function loopOffset(o: Obj, shot: Shot, f: number, fps: number): number {
  const L = o.d.loop as LoopSpec | undefined; if (!L || L.on === false || shot.scenery?.on === false) return 0;
  const w = L.w * Math.abs(o.p.scaleX ?? 1); if (!(w > 1)) return 0; const k = L.k ?? 1, at = (q: number) => travel(shot, q, fps) * k + ((L.v || 0) * q) / fps;
  let D = at(f); if (shot.scenery?.snap && !(shot.scenery.sync && Math.abs(k - 1) < 0.02 && !L.v)) { const all = at(shot.dur); if (Math.abs(all) > 1e-6) D *= closing(all, w); }
  const m = ((-D % w) + w) % w; return m > 1e-7 ? m - w : 0;
}

// ───────────── elementos vivos ─────────────
const hash = (n: number) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
const seedOf = (id: string) => { let h = 7; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 9973; return h; };
const sm = (t: number) => { const u = clamp(t, 0, 1); return u * u * (3 - 2 * u); };
/** Duração real de um ciclo: com os loops fechados no plano, cabe um número inteiro de ciclos. */
export function livePeriod(q: Live, shot: Shot, fps: number): number { const T = Math.max(0.1, q.t || 1); if (!shot.scenery?.snap) return T; const D = shot.dur / fps; return D / Math.max(1, Math.round(D / T)); }
export function liveShift(o: Obj, shot: Shot, f: number, fps: number): Shift | null {
  const list = o.d.live as Live[] | undefined, life = shot.scenery?.on === false ? 0 : shot.scenery?.life ?? 1; if (!list?.length || !(life > 0)) return null;
  const s: Shift = { x: 0, y: 0, r: 0, sx: 1, sy: 1, op: 1 }, sec = f / fps; let any = false;
  for (const q of list) {
    if (q.on === false) continue; any = true;
    const T = livePeriod(q, shot, fps), u = sec / T + (q.ph ?? 0), w = TAU * u, A = q.a * life, v = ((u % 1) + 1) % 1, d = q.dir ?? 1;
    switch (q.k) {
      case 'sway': s.r += A * 5 * (Math.sin(w) + 0.32 * Math.sin(2 * w + 1.3)) * d; break;
      case 'bob': s.y += A * 7 * Math.sin(w); s.r += A * 1.6 * Math.sin(w + 1.1) * d; break;
      case 'spin': s.r += 360 * u * d; break;
      case 'pulse': { const z = 1 + 0.07 * A * Math.sin(w); s.sx *= z; s.sy *= z; break; }
      case 'glow': s.op *= clamp(1 - 0.5 * Math.min(1.8, A) * (0.5 - 0.5 * Math.cos(w)), 0, 1); break;
      case 'blink': { // acende e apaga sem ritmo certo, sempre igual em cada quadro
        const n = shot.scenery?.snap ? Math.max(1, Math.round(shot.dur / fps / T)) : 0, sd = seedOf(o.id), i = Math.floor(u), on = (j: number) => hash(sd + (n ? ((j % n) + n) % n : j) * 3.7) > 0.42 ? 1 : 1 - Math.min(1, A), e = sm(v / 0.12); s.op *= on(i - 1) + (on(i) - on(i - 1)) * e; break; }
      case 'drift': s.x += A * 26 * Math.sin(w) * d; break;
      case 'cross': s.x += (v - 0.5) * (q.w ?? 1900) * d; s.y += A * 9 * Math.sin(w * 3); break;
      case 'flap': s.sy *= 1 - Math.min(1.5, A) * (0.62 - 0.62 * Math.cos(w)); break;
      case 'wave': s.x += A * 13 * Math.sin(w) * d; s.y += A * 3.2 * Math.cos(w); break;
      case 'puff': { const z = 0.35 + 0.95 * v; s.y -= (q.w ?? 90) * v * (0.6 + 0.4 * A); s.x += A * 9 * Math.sin(v * 5.2 + (q.ph ?? 0) * 9) + v * 14 * d; s.sx *= z; s.sy *= z; s.op *= sm(v / 0.18) * sm((1 - v) / 0.55); break; }
      case 'fall': s.y += (q.w ?? 620) * v; s.x += A * 22 * Math.sin(v * 9 + (q.ph ?? 0) * 17); s.r += A * 46 * Math.sin(v * 7 + (q.ph ?? 0) * 23); s.op *= sm(v / 0.06) * sm((1 - v) / 0.08); break;
      case 'jitter': { const j = Math.floor(sec / Math.max(0.03, T / 8)); s.x += A * 1.6 * (hash(j + 3) - 0.5); s.y += A * 2.6 * (hash(j * 1.7) - 0.5); break; }
    }
  }
  return any ? s : null;
}
/** Deslocamento total de uma camada (loop e vida própria) no quadro `f`. */
export function shiftOf(o: Obj, shot: Shot, f: number, fps: number): Shift | null {
  const a = o.d.live ? liveShift(o, shot, f, fps) : null, x = o.d.loop ? loopOffset(o, shot, f, fps) : 0; if (!a) return x ? { x, y: 0, r: 0, sx: 1, sy: 1, op: 1 } : null; a.x += x; return a;
}
export const LIVE_INFO: Record<Live['k'], { n: string; hint: string }> = {
  sway: { n: 'Balançar', hint: 'árvores, roupa no varal, letreiros' }, bob: { n: 'Boiar', hint: 'barcos, balões' }, spin: { n: 'Girar', hint: 'cata-ventos, rodas, raios de sol' }, pulse: { n: 'Pulsar', hint: 'cresce e encolhe' },
  glow: { n: 'Brilhar', hint: 'luz que respira' }, blink: { n: 'Piscar', hint: 'janelas e néon' }, drift: { n: 'Deriva', hint: 'vai e vem lento' }, cross: { n: 'Atravessar', hint: 'aves, carros, aviões' },
  flap: { n: 'Bater', hint: 'asas' }, wave: { n: 'Ondular', hint: 'mar e bandeiras' }, puff: { n: 'Soprar', hint: 'fumo e vapor' }, fall: { n: 'Cair', hint: 'folhas, neve e chuva' }, jitter: { n: 'Tremer', hint: 'motores' },
};
