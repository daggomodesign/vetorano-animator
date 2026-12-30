// Palco do Creator Lab: pré-visualização ao vivo, zoom e deslocamento, toque para escolher a peça, nós das formas e articulações.
// Gestos: dois dedos movem e ampliam sempre; um dedo trabalha. Rato: roda amplia no ponteiro, botão do meio (ou direito) desloca.
// Usa o palco incremental do editor (ui/sceneDom.ts): na reprodução só mudam transformações.
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { evalShot } from '../../engine/scene';
import { evalTrack } from '../../engine/anim';
import { ap, apv, inv } from '../../engine/geom';
import type { Evald, Obj, PathData, Shot } from '../../core/types';
import { bendSeg, grab, moveHandle, moveNodes, pick, saveShape, segPoint, shapePath, type Hold } from '../nodes';
import { applyHandleDragSym, applyNodeDragSym, pathAxis } from '../../core/nodeSym';
import { SceneDom } from '../../ui/sceneDom';
import { Ic } from '../../ui/Icons';
import { tLab as t } from '../../i18n';
import { deg } from '../../core/util';
import { bake } from '../motion';
import { idOf } from '../build';
import { check, crossed, type Issue } from '../check';
import { measure, slotDef, VIEWS, type Recipe, type Side, type Slot } from '../model';
import { clipShot, drawnView, groundAt, labFps, labShot, picked, poseEdit, proEnd, proTool, showSeat, spanOf, useLab, writePart } from '../store';
import { contentSVG } from '../../engine/render';
import { flowPath, unflow } from '../../engine/flow';
import { baseRot, CHAN, EXTRA_PARTS, LIMBS, limit, marks, membersOf, offAtF, PARENT, partOfLayer, resetPart, write } from '../frames';
import { SelectBar } from './SelectBar';
import { switchedOff } from '../../engine/scene';

/** Quadro em reprodução, para a régua de chaves acompanhar sem redesenhar a sala. */
const subs = new Set<(f: number) => void>(); export const ticker = { f: 0, on(cb: (f: number) => void) { subs.add(cb); return () => { subs.delete(cb); }; }, set(f: number) { this.f = f; subs.forEach((s) => s(f)); } };

const prevObjs = new Map<string, { s: string; o: Obj }>();
/** Mantém a identidade das camadas que não mudaram: só a peça mexida volta a ser desenhada. */
function reuse(sh: Shot): Shot { for (let i = 0; i < sh.objects.length; i++) { const o = sh.objects[i], s = JSON.stringify(o), p = prevObjs.get(o.id); if (p && p.s === s) sh.objects[i] = p.o; else prevObjs.set(o.id, { s, o }); } if (prevObjs.size > 900) prevObjs.clear(); return sh; }

/** Comandos do enquadramento, para botões e teclado. */
export const camera = { zoom: (_k: number) => { /* sem palco */ }, fit: () => { /* sem palco */ } };
export function usePreview() {
  const r = useLab((s) => s.r), view = useLab((s) => s.view), tab = useLab((s) => s.tab), tool = useLab((s) => s.tool), clip = useLab((s) => s.clip), playing = useLab((s) => s.playing), show = useLab((s) => s.show), seat = useLab((s) => s.slot === 'seat' && s.tab !== 'anim'), pro = useLab((s) => s.pro), part = useLab((s) => (s.pro?.solo ? s.part : null)), fps = labFps(), rig = tool === 'rig' && !!r.clips[clip], anim = playing || tab === 'anim';
  const sh = useMemo(() => { const s = rig ? clipShot(r, view, fps, r.clips[clip]) : labShot(pro?.before ? resetPart(r, Object.keys(r.ed.tracks)) : r, view, fps, anim); if (pro && !playing) veil(s, drawnView(r, view), pro.hid, part); if (!anim) for (const o of s.objects) { const q = o.d.sw as 'viseme' | 'hand' | 'eye' | undefined; if (q && show[q]) o.p[q] = q === 'hand' && show[q] === 3 && drawnView(r, view) === 'front' ? 10 : show[q]; } if (seat) showSeat(s); return reuse(s); }, [r, view, fps, anim, show, seat, rig, clip, pro?.before, pro?.hid, part, !!pro, playing]);
  const total = useMemo(() => (pro ? proEnd(r, fps) : rig ? bake(r, drawnView(r, view), r.clips[clip], fps).dur : spanOf(r, fps)), [r, rig, clip, view, fps, !!pro]);
  return { r, sh, total, fps, anim, rig };
}
/** Noutro quadro a mão, a boca ou o olho podem mostrar outro desenho: a forma equivalente que está à vista. */
function standIn(o: Obj | undefined, sh: Shot, ev: Evald): string | null {
  const by = new Map(sh.objects.map((q) => [q.id, q]));
  for (let x = o; x?.parent; x = by.get(x.parent)) {
    const up = by.get(x.parent)!, R = ev.byId.get(up.id);
    if (!up.d.sw || !x.d.si || !R || R.off) continue;
    const val = Number(R.p[up.d.sw as string]) || 0;
    if (!switchedOff(x, val)) continue;
    const shown = sh.objects.find((q) => q.parent === up.id && !switchedOff(q, val));
    if (!shown) return null;
    if (shown.type === 'path') return shown.d.lk;
    const inside = (q: Obj) => { for (let y: Obj | undefined = q; y; y = y.parent ? by.get(y.parent) : undefined) if (y.id === shown.id) return true; return false; };
    const size = (d: PathData) => { const xs = d.n.map((n) => n.x), ys = d.n.map((n) => n.y); return (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys)); };
    return sh.objects.filter((q) => q.type === 'path' && inside(q)).sort((a, b) => size(b.d.path) - size(a.d.path))[0]?.d.lk ?? null;
  }
  return null;
}
/** Peças escondidas ou isoladas enquanto se trabalha: só na sala, nunca no personagem. */
function veil(sh: Shot, v: string, hid: string[], solo: string | null) {
  const by = new Map(sh.objects.map((o) => [o.id, o])), keep = new Set<string>(); if (solo) { const m = new Set(membersOf(v, solo, sh.objects)); for (const o of sh.objects) { let q: Obj | undefined = o; while (q && !m.has(q.d.lk)) q = q.parent ? by.get(q.parent) : undefined; if (q) keep.add(o.id); } }
  const gone = new Set(hid.flatMap((p) => membersOf(v, p, sh.objects))); for (const o of sh.objects) if (gone.has(o.d.lk) || (solo && keep.size && o.type !== 'group' && !keep.has(o.id))) o.visible = false;
}
type Cam = [number, number, number];
/** Altura que o personagem ocupa, com cabelo e salto. */
const tall = (r: Recipe, v: ReturnType<typeof drawnView>, jump: boolean) => { const m = measure(r, v); return m.hipH + m.T + m.nl + m.hh * 1.34 + (r.parts.hat === 'cartola' || r.parts.hat === 'toque' ? m.hh * 0.5 : 0) + (jump ? (m.U.R + m.D.R) * 0.42 : 0); };
const REGION: Record<string, (r: Recipe, v: ReturnType<typeof drawnView>) => [number, number, number, number]> = { // [centro x, centro y, altura, largura]
  all: (r, v) => { const h = tall(r, v, r.clips.some((c) => c.action === 'jump' || c.action === 'happy')); return [0, -h / 2 + 8, h * 1.1 + 26, Math.max(210, h * 0.74)]; }, head: (r, v) => { const m = measure(r, v); return [VIEWS[v].base === 'side' ? 5 : 2, -(m.hipH + m.T + m.nl + m.hh * 0.5), m.hh * 2.05, m.hw * 3.7]; }, body: (r, v) => { const m = measure(r, v); return [0, -(m.hipH + m.T * 0.42), m.T * 2.4, 136]; }, legs: (r, v) => { const m = measure(r, v); return [0, -m.hipH * 0.5, m.hipH * 1.4, 120]; }, seat: (r, v) => { const m = measure(r, v); return [VIEWS[v].base === 'front' || VIEWS[v].base === 'back' ? 0 : -m.U.R * 0.4, -m.seatH * 0.6, 150, 150]; }, hand: (r, v) => { const m = measure(r, v); return [0, -m.hipH * 0.92, 130, 130]; },
};
const HANDLES = ['hips', 'torso', 'head', 'foreR', 'foreL', 'handR', 'handL', 'shinR', 'shinL', 'footR', 'footL'];
/** Parte cujas chaves mudam ao puxar cada ponto. */
export const HANDLE_PART: Record<string, string> = { hips: 'hips', torso: 'torso', head: 'head', foreR: 'armR', foreL: 'armL', handR: 'foreR', handL: 'foreL', shinR: 'thighR', shinL: 'thighL', footR: 'shinR', footL: 'shinL' };
const clampH = (h: number) => Math.min(1100, Math.max(9, h));

export const Stage = memo(function Stage() {
  const { r, sh, total, fps, anim, rig } = usePreview(), playing = useLab((s) => s.playing), frame = useLab((s) => s.frame), view = useLab((s) => s.view), tab = useLab((s) => s.tab), chosen = useLab((s) => s.tool), picks = useLab((s) => s.picks), many = useLab((s) => s.many), slot = useLab((s) => s.slot), sel = useLab((s) => s.sel), nodes = useLab((s) => s.nodes), seg = useLab((s) => s.seg), sub = useLab((s) => s.sub), nodeSym = useLab((s) => s.nodeSym), focus = useLab((s) => s.focus), part = useLab((s) => s.part), pro = useLab((s) => s.pro), set = useLab((s) => s.set);
  const box = useRef<HTMLDivElement>(null), svg = useRef<SVGSVGElement>(null), layer = useRef<SVGGElement>(null), ground = useRef<SVGGElement>(null), dom = useRef(new SceneDom()), cam = useRef<Cam | null>(null), auto = useRef(true), G = useRef<any>(null), ptrs = useRef(new Map<number, [number, number]>()), space = useRef(false), latest = useRef({ sh, r, view }), raf = useRef(0), dims = useRef({ w: 390, h: 320 });
  const [size, setSize] = useState({ w: 390, h: 320 }), [k, setK] = useState(1), [ev, setEv] = useState<Evald | null>(null), [issues, setIssues] = useState<Issue[]>([]), [open, setOpen] = useState(false), [free, setFree] = useState(false), [loupe, setLoupe] = useState<{ x: number; y: number; right: boolean } | null>(null), [band, setBand] = useState<[number, number, number, number] | null>(null);
  latest.current = { sh, r, view }; dims.current = size; const v = drawnView(r, view);
  const tool = pro && (chosen === 'pro' || chosen === 'nodes') ? proTool(pro) : chosen, selecting = tool === 'pro' && pro?.tool === 'select';
  useEffect(() => { const el = box.current!, ro = new ResizeObserver(() => setSize({ w: el.clientWidth || 390, h: el.clientHeight || 320 })); ro.observe(el); return () => ro.disconnect(); }, []);
  const draw = (f: number) => { const c = latest.current, e = evalShot(c.sh, f, fps); if (layer.current) dom.current.draw(layer.current, e, { W: 1, H: 1, quality: 'full', stage: true }); ground.current?.setAttribute('transform', `translate(${(-(rig ? 0 : groundAt(c.r, c.view, f, fps)) % 24).toFixed(2)} 0)`); return e; };
  // relógio: as trilhas repetem-se sozinhas, por isso o quadro corre sem voltar a zero e a reprodução nunca salta
  useEffect(() => {
    if (!playing) { const f = anim ? Math.min(frame, total) : 0; setEv(draw(f)); ticker.set(f); return; }
    let id = 0, last = -1; const t0 = performance.now() - ((anim ? Math.min(Math.max(ticker.f, 0), total) : 0) / fps) * 1000, wrap = r.loop && r.clips.length > 1 ? (f: number) => f % total : r.clips.length > 1 ? (f: number) => Math.min(f, total) : (f: number) => f % Math.max(1, total);
    const loop = (now: number) => { const f = Math.floor(((now - t0) / 1000) * fps); if (f !== last) { last = f; draw(rig ? f % Math.max(1, total) : f); ticker.set(wrap(f)); } id = requestAnimationFrame(loop); }; id = requestAnimationFrame(loop); setEv(null); return () => cancelAnimationFrame(id);
  }, [playing, sh, frame, total, fps, anim]);
  useEffect(() => { const d = dom.current; return () => d.clear(); }, []);
  // papel vegetal: a edição anterior e a seguinte (ou quatro quadros para cada lado)
  const ghosts = useRef<SVGGElement>(null); useEffect(() => { if (!pro?.onion || playing || !ghosts.current) return; const l = marks(r, v), f = Math.min(frame, total), a = [...l].reverse().find((x) => x < f) ?? f - 4, b = l.find((x) => x > f) ?? f + 4; ghosts.current.innerHTML = ([[a, '#c0392b'], [b, '#1f7a4d']] as const).filter(([x]) => x >= 0 && x <= total && x !== f).map(([x, tint], i) => contentSVG(evalShot(sh, x, fps), { W: 1, H: 1, quality: 'light', tint, ids: false, pre: `gh${i}_` })).join(''); }, [pro?.onion, playing, sh, frame, v]);

  // enquadramento: segue a peça escolhida até a pessoa ampliar ou deslocar; a partir daí manda ela
  const put = (c: Cam) => { cam.current = c; const { w, h } = dims.current, a = w / h; svg.current?.setAttribute('viewBox', `${c[0] - (c[2] * a) / 2} ${c[1] - c[2] / 2} ${c[2] * a} ${c[2]}`); if (!raf.current) raf.current = requestAnimationFrame(() => { raf.current = 0; setK(cam.current![2] / dims.current.h); }); };
  const high = r.clips.some((c) => c.action === 'jump' || c.action === 'happy'), region = tab === 'anim' || !focus ? 'all' : slotDef(slot).crop, goalOf = (name = region): Cam => { const [x, y, h0, w0] = (REGION[name] ?? REGION.all)(r, v); const top = pro ? 106 : 52, low = name === 'all' ? (pro ? 12 : 30) : 6, H = Math.max((h0 * size.h) / Math.max(80, size.h - top - low), w0 / (size.w / size.h)); return [x, y - (((top - low) / 2) * H) / size.h, H]; }, whole = goalOf('all')[2];
  const glide = (to: Cam) => { const from = cam.current ?? to, t0 = performance.now(), calm = matchMedia('(prefers-reduced-motion: reduce)').matches; let id = 0; const go = (now: number) => { const u = calm ? 1 : Math.min(1, (now - t0) / 260), e = 1 - (1 - u) ** 3; put(from.map((q, i) => q + (to[i] - q) * e) as Cam); if (u < 1) id = requestAnimationFrame(go); }; go(t0); id = requestAnimationFrame(go); return () => cancelAnimationFrame(id); };
  const was = useRef(''); useEffect(() => { const key = size.w + 'x' + size.h; if (!auto.current && cam.current) { put(cam.current); was.current = key; return; } if (tool === 'nodes' && cam.current && was.current === key) return; was.current = key; return glide(goalOf()); }, [region, size, v, r.adj, r.parts.body, r.parts.hat, r.style, high, tool, !!pro]);
  const own = () => { auto.current = false; setFree(true); };
  const zoomAt = (cx: number, cy: number, f: number) => { const c = cam.current; if (!c) return; const b = svg.current!.getBoundingClientRect(), u = c[2] / b.height, wx = c[0] + (cx - b.left - b.width / 2) * u, wy = c[1] + (cy - b.top - b.height / 2) * u, h = clampH(c[2] / f), q = h / c[2]; own(); put([wx + (c[0] - wx) * q, wy + (c[1] - wy) * q, h]); };
  const pan = (dx: number, dy: number) => { const c = cam.current; if (!c) return; const u = c[2] / dims.current.h; own(); put([c[0] - dx * u, c[1] - dy * u, c[2]]); };
  camera.zoom = (f) => { const b = svg.current?.getBoundingClientRect(), n = selPoint(); if (b) { if (n && f > 1) { const c = cam.current!, h = clampH(c[2] / f); own(); glide([c[0] + (n[0] - c[0]) * 0.7, c[1] + (n[1] - c[1]) * 0.7, h]); } else zoomAt(b.left + b.width / 2, b.top + b.height / 2, f); } };
  camera.fit = () => { auto.current = true; setFree(false); glide(goalOf()); };
  useEffect(() => { const el = svg.current!, f = (e: WheelEvent) => { e.preventDefault(); if (e.shiftKey) pan(-(e.deltaX || e.deltaY), 0); else zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : e.deltaMode ? 0.05 : 0.0016))); }; el.addEventListener('wheel', f, { passive: false }); const kd = (e: KeyboardEvent) => { if (e.code === 'Space') space.current = e.type === 'keydown'; }; addEventListener('keydown', kd); addEventListener('keyup', kd); return () => { el.removeEventListener('wheel', f); removeEventListener('keydown', kd); removeEventListener('keyup', kd); }; });

  // encaixes: verificados na pose de repouso, com a mão levantada do ecrã
  useEffect(() => { const id = setTimeout(() => { const s = labShot(r, view, fps, false); setIssues(check(r, v, evalShot(s, 0, fps))); }, 180); return () => clearTimeout(id); }, [r, view]);
  useEffect(() => { if (!issues.length) setOpen(false); }, [issues.length]);

  const pt = (e: { clientX: number; clientY: number }): [number, number] => { const m = svg.current!.getScreenCTM()!.inverse(); return [m.a * e.clientX + m.c * e.clientY + m.e, m.b * e.clientX + m.d * e.clientY + m.f]; };
  const obj = sel ? sh.objects.find((o) => o.d.lk === sel) : undefined, R = obj && ev?.byId.get(obj.id), path: PathData | null = R && !R.off ? (pro ? (obj!.type === 'path' ? R.p.shape ?? obj!.d.path : null) : shapePath(obj, sub)) : null, edit = tool === 'nodes' && !!path && !playing;
  const selPoint = (): [number, number] | null => { if (!edit || !R) return null; if (nodes.length) { const q = nodes.map((i) => path!.n[i]).filter(Boolean); if (q.length) return ap(R.m, q.reduce((a, b) => a + b.x, 0) / q.length, q.reduce((a, b) => a + b.y, 0) / q.length); } return seg ? ap(R.m, ...segPoint(path!, seg.i, seg.t)) : null; };
  const joint = (h: string): [number, number] | null => { if (!ev) return null; const g = (n: string) => ev.byId.get(idOf(`${v}/${n}`)), q = g(h === 'torso' ? 'head' : h); if (!q || q.off) return null; if (h === 'head') { const m = measure(r, v); return ap(q.m, 0, -m.hh * 0.95); } return [q.m[4], q.m[5]]; };
  /** Forma debaixo do ponteiro. No toque, uma falha por pouco procura à volta do dedo. */
  const under = (x: number, y: number, touch: boolean): Obj | undefined => { const look = (a: number, b: number) => { const ids = document.elementsFromPoint(a, b).filter((q) => layer.current?.contains(q)).map((q) => q.closest('[data-id]')?.getAttribute('data-id')); return sh.objects.find((q) => q.id === ids.find((i) => i && sh.objects.some((z) => z.id === i && z.d.lp))); }; const o = look(x, y); if (o || !touch) return o; for (const d of [8, 15]) for (let i = 0; i < 8; i++) { const q = look(x + Math.cos((i * Math.PI) / 4) * d, y + Math.sin((i * Math.PI) / 4) * d); if (q) return q; } return undefined; };
  const drop = () => { const g = G.current; if (g?.live) useLab.getState().cancel(); G.current = null; setLoupe(null); setBand(null); };

  // a forma escolhida para os nós deixou de estar à vista neste quadro: passa à equivalente e volta quando ela reaparecer
  const wanted = useRef<{ want: string; shown: string } | null>(null);
  useEffect(() => {
    if (!pro || tool !== 'nodes' || playing || !ev || !sel) return;
    let w = wanted.current; if (!w || w.shown !== sel) w = wanted.current = { want: sel, shown: sel };
    const byLk = (lk: string) => sh.objects.find((o) => o.d.lk === lk), on = (lk: string) => { const o = byLk(lk), q = o && ev.byId.get(o.id); return !!q && !q.off; };
    const next = on(w.want) ? w.want : on(sel) ? sel : standIn(byLk(w.want), sh, ev);
    if (next && next !== sel) { w.shown = next; set({ sel: next, nodes: [], seg: null, sub: 0 }); }
  }, [ev, sel, tool, playing]);
  // teclado da seleção: setas empurram, Esc larga
  useEffect(() => {
    if (!selecting) return;
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement; if (e.defaultPrevented || e.ctrlKey || e.metaKey || el.matches?.('input,textarea,select') || el.closest?.('.proTop,[role="slider"]')) return;
      const st = useLab.getState(), list = picked(st); if (!list.length || !pro) return;
      if (e.key === 'Escape') { set({ part: null, picks: [], many: false }); return; }
      const z = e.shiftKey ? 5 : 1, d = ({ ArrowLeft: [-z, 0], ArrowRight: [z, 0], ArrowUp: [0, -z], ArrowDown: [0, z] } as Record<string, number[]>)[e.key]; if (!d) return;
      e.preventDefault(); const f = Math.min(ticker.f, total);
      st.edit((q) => list.filter((p) => !pro.lock.includes(p) && !(PARENT[p] && list.includes(PARENT[p]))).reduce((n, p) => writePart(writePart(n, v, p, sh.objects, 'aX', (lk) => offAtF(n, lk, 'aX', f) + d[0], f, pro, total), v, p, sh.objects, 'aY', (lk) => offAtF(n, lk, 'aY', f) + d[1], f, pro, total), q));
    };
    addEventListener('keydown', key); return () => removeEventListener('keydown', key);
  });

  // ── Rig avançado ──
  const upOf = (lk: string): string | null => { const o = sh.objects.find((q) => q.d.lk === lk), u = o?.parent ? sh.objects.find((q) => q.id === o.parent) : undefined; return (u?.d.lk as string) ?? null; };
  const partR = pro && ev && part ? ev.byId.get(sh.objects.find((o) => o.d.lk === membersOf(v, part, sh.objects)[0])?.id ?? '') : undefined;
  /** Peças da seleção que não vão já arrastadas por outra: mover o braço já leva o antebraço. */
  const roots = (list: string[]) => list.filter((p) => { for (let q = PARENT[p]; q; q = PARENT[q]) if (list.includes(q)) return false; return true; });
  /** Um gesto grava ajustes na peça (ou peças) escolhida, no quadro atual. Parte sempre do valor que ela tinha ao pousar o dedo. */
  const proMove = (g: any, p: [number, number]) => {
    const P = pro!, L = useLab.getState(), mode: string = g.mode ?? P.tool, b = VIEWS[v].base, was = (lk: string, ch: string) => offAtF(g.r, lk, ch, g.f);
    if (mode === 'pull') { const ch = rigMove(g.ev, v, g.j, g.p0, p); if (!ch) return; L.live((r0) => { let n = r0; for (const [kk, val] of Object.entries(ch)) { const [who, prop] = kk.split('.'), c = CHAN[prop], q: any = g.ev.byId.get(idOf(`${v}/${who}`)); if (!c || !q) continue; const b0 = prop === 'rotation' ? baseRot(q) : q.p[prop] - (q.p[c] || 0); n = writePart(n, v, who, sh.objects, c, () => (prop === 'rotation' && P.limits ? limit(who, val, b) : val) - b0, g.f, P, total); } return n; }); return; }
    const parts: string[] = g.parts ?? [g.part], group = parts.length > 1 || mode === 'uscale';
    L.live((r0) => parts.reduce((acc, part) => {
      const lks = membersOf(v, part, sh.objects), q0: any = g.ev.byId.get(sh.objects.find((o) => o.d.lk === lks[0])?.id ?? ''); if (!q0) return acc;
      const W = (n: Recipe, ch: string, fn: (lk: string) => any) => writePart(n, v, part, sh.objects, ch, fn, g.f, P, total), sgn = Math.sign(q0.m[0] * q0.m[3] - q0.m[1] * q0.m[2]) || 1, piv: [number, number] = ap(q0.m, q0.p.pvx ?? q0.p.px ?? 0, q0.p.pvy ?? q0.p.py ?? 0), c: [number, number] = group && g.center ? g.center : piv, ang = (a: number[]) => deg(Math.atan2(a[1] - c[1], a[0] - c[0]));
      if (mode === 'move') { const up = q0.o.parent ? g.ev.byId.get(q0.o.parent) : null, [dx, dy] = up ? apv(inv(up.m), p[0] - g.p0[0], p[1] - g.p0[1]) : [p[0] - g.p0[0], p[1] - g.p0[1]]; return W(W(acc, 'aX', (lk) => was(lk, 'aX') + dx), 'aY', (lk) => was(lk, 'aY') + dy); }
      if (mode === 'rotate') { let a = (ang(p) - ang(g.p0)) * sgn; a = ((((a + 180) % 360) + 360) % 360) - 180; return W(acc, 'aR', (lk) => { const x = was(lk, 'aR') + a; return P.limits ? limit(part, baseRot(q0) + x, b) - baseRot(q0) : x; }); }
      const d0 = Math.max(8, Math.hypot(g.p0[0] - c[0], g.p0[1] - c[1])), k0 = Math.max(0.2, Math.min(4, Math.hypot(p[0] - c[0], p[1] - c[1]) / d0));
      return W(W(acc, 'aSy', (lk) => was(lk, 'aSy') * k0), 'aSx', (lk) => was(lk, 'aSx') * (mode === 'scale' && P.vol ? 1 / k0 : k0));
    }, r0));
  };
  // ── Selecionar ──
  const sel2 = pro && selecting ? picked({ part, picks }) : [];
  const partRoot = (p: string) => { const lk = membersOf(v, p, sh.objects)[0], o = lk ? sh.objects.find((q) => q.d.lk === lk) : undefined; return o ? ev?.byId.get(o.id) : undefined; };
  /** Contornos de uma peça (todas as formas, se for um acessório). */
  const shapesOf = (p: string): [PathData, any, string][] => membersOf(v, p, sh.objects).flatMap((lk) => { const o = sh.objects.find((q) => q.d.lk === lk), R0 = o && ev?.byId.get(o.id); return R0 ? outlineOf(R0) : []; });
  const boundsOf = (list: string[]): [number, number, number, number] | null => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const p of list) for (const [d, m] of shapesOf(p)) for (const n of d.n) { const [x, y] = ap(m, n.x, n.y); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } return x1 < x0 ? null : [x0, y0, x1, y1]; };
  const selBox = !playing && sel2.length ? boundsOf(sel2) : null;
  /** A caixa tem um tamanho mínimo, para as alças não taparem peças pequenas. */
  const handleBox = (b: [number, number, number, number]): [number, number, number, number] => { const min = 40 * k, gx = Math.max(6 * k, (min - (b[2] - b[0])) / 2), gy = Math.max(6 * k, (min - (b[3] - b[1])) / 2); return [b[0] - gx, b[1] - gy, b[2] + gx, b[3] + gy]; };
  /** Todas as peças debaixo do dedo, da de cima para a de baixo. */
  const partsAt = (x: number, y: number, touch: boolean): string[] => {
    const look = (a: number, b: number) => [...new Set(document.elementsFromPoint(a, b).filter((q) => layer.current?.contains(q)).map((q) => q.closest('[data-id]')?.getAttribute('data-id')).map((id) => sh.objects.find((z) => z.id === id && z.d.lp)).filter(Boolean).map((o) => partOfLayer(o!.d.lk, upOf)).filter(Boolean) as string[])];
    let out = look(x, y); if (out.length || !touch) return out;
    for (const d of [9, 17]) for (let i = 0; i < 8; i++) { out = look(x + Math.cos((i * Math.PI) / 4) * d, y + Math.sin((i * Math.PI) / 4) * d); if (out.length) return out; }
    return [];
  };
  const selectDown = (e: React.PointerEvent, base: any) => {
    const m = svg.current!.getScreenCTM()!, near = (q: [number, number], d: number) => Math.hypot(m.a * q[0] + m.e - e.clientX, m.d * q[1] + m.f - e.clientY) < d, free = sel2.filter((p) => !pro!.lock.includes(p)), r0 = { ...base, ev, r, f: Math.min(ticker.f, total) };
    if (selBox && free.length) {
      const [x0, y0, x1, y1] = handleBox(selBox), c: [number, number] = [(x0 + x1) / 2, (y0 + y1) / 2], reach = base.touch ? 21 : 10, parts = roots(free);
      if (near([c[0], y0 - 22 * k], reach)) return { ...r0, type: 'pro', mode: 'rotate', parts, center: c, part: parts[0] };
      for (const q of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]] as [number, number][]) if (near(q, reach)) return { ...r0, type: 'pro', mode: 'uscale', parts, center: c, part: parts[0] };
    }
    const stack = partsAt(e.clientX, e.clientY, base.touch), mine = stack.find((p) => sel2.includes(p));
    if (stack.length) return { ...r0, type: 'sel', hit: mine ?? stack[0], stack, was: !!mine };
    if (selBox && base.p0[0] >= selBox[0] && base.p0[0] <= selBox[2] && base.p0[1] >= selBox[1] && base.p0[1] <= selBox[3]) return { ...r0, type: 'sel', hit: null, stack, was: true, inside: true };
    return many ? { ...r0, type: 'selband' } : { ...base, type: 'tap', empty: true, lx: e.clientX, ly: e.clientY };
  };
  const selectDrag = (g: any) => {
    const list = picked(useLab.getState()), next = g.hit && !list.includes(g.hit) ? (many ? [...list, g.hit] : [g.hit]) : list, parts = roots(next.filter((p) => !pro!.lock.includes(p)));
    if (next !== list) set({ part: g.hit, picks: many ? next : [] });
    if (!parts.length) return { ...g, type: 'pan', lx: g.x, ly: g.y };
    return { ...g, type: 'pro', mode: 'move', parts, part: parts[0] };
  };
  const selectTap = (g: any) => {
    const list = picked(useLab.getState());
    if (g.inside) return;
    if (many) { const next = list.includes(g.hit) ? list.filter((p) => p !== g.hit) : [...list, g.hit]; set({ picks: next, part: next[next.length - 1] ?? null }); return; }
    // segundo toque no mesmo sítio passa à peça que está por baixo
    const i = g.stack.indexOf(list[0]), to = g.was && g.stack.length > 1 ? g.stack[(i + 1) % g.stack.length] : g.hit;
    set({ part: to, picks: [] });
  };
  const proShape = (r0: Recipe, o: Obj, d: PathData): Recipe => { const q: any = ev!.byId.get(o.id), t = r0.ed.tracks[o.d.lk]?.shape?.v, rest0 = t ? evalAtShape(t.k, Math.min(ticker.f, total)) : o.d.path, d1 = o.d.flow ? unflow(d, flowPath(rest0, o.d.flow, q.p), rest0, o.d.flow, q.p) : d; return writeShape(r0, o, d1); };
  const writeShape = (r0: Recipe, o: Obj, d1: PathData) => write(r0, o.d.lk, 'shape', d1, Math.min(ticker.f, total), o.d.path, pro!.scope, pro!.trans, total);
  const down = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button > 2) return; (e.currentTarget as Element).setPointerCapture(e.pointerId); ptrs.current.set(e.pointerId, [e.clientX, e.clientY]); const touch = e.pointerType !== 'mouse';
    if (ptrs.current.size === 2) { drop(); const [a, b] = [...ptrs.current.values()]; G.current = { type: 'pinch', d: Math.hypot(a[0] - b[0], a[1] - b[1]), c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }; return; } if (ptrs.current.size > 2) return;
    const p = pt(e), base = { x: e.clientX, y: e.clientY, p0: p, touch, moved: false };
    if (e.button || space.current) { G.current = { ...base, type: 'pan', lx: e.clientX, ly: e.clientY }; return; }
    if (edit && R) {
      const m = svg.current!.getScreenCTM()!, at = (x: number, y: number): [number, number] => { const [a, b] = ap(R.m, x, y); return [m.a * a + m.c * b + m.e, m.b * a + m.d * b + m.f]; }, h = pick(path!, nodes, at, e.clientX, e.clientY, touch ? 24 : 11), S = useLab.getState(), plus = e.shiftKey || S.many;
      if (h) {
        const g = { ...base, hit: h, path: path!, inv: inv(R.m), o: obj!, sub, m: R.m };
        if (h.kind === 'handle') { G.current = { ...g, type: 'edit', free: e.altKey }; return; }
        if (h.kind === 'node') { const has = nodes.includes(h.i), idx = plus ? (has ? nodes : [...nodes, h.i]) : has ? nodes : [h.i]; if (!has) set({ nodes: idx, seg: null }); G.current = { ...g, type: 'edit', idx, off: plus && has, solo: has && !plus }; return; }
        const same = seg?.i === h.i; if (!touch || same) { G.current = { ...g, type: 'edit', segHit: true, same }; if (!touch) set({ seg: { i: h.i, t: h.t }, nodes: [] }); return; } G.current = { ...g, type: 'tap', segHit: h }; return;
      }
      if (!touch || S.many) { G.current = { ...base, type: 'band', keep: plus ? nodes : [], at }; return; }
    }
    if (selecting && ev && !playing) { G.current = selectDown(e, base); return; }
    if (tool === 'pro' && pro && ev && !playing && part && !pro.lock.includes(part)) {
      let j = '', who = part; if (pro.tool === 'pull') { let d = touch ? 40 : 18; const m = svg.current!.getScreenCTM()!; for (const h of HANDLES) { const q = joint(h); if (!q) continue; const x = Math.hypot(m.a * q[0] + m.e - e.clientX, m.d * q[1] + m.f - e.clientY); if (x < d) { d = x; j = h; } } if (!j) j = HANDLES.includes(part) ? part : ''; if (j) who = j; }
      if (pro.tool !== 'pull' || j) { G.current = { ...base, type: 'pro', part: who, j, ev, r, f: Math.min(ticker.f, total) }; return; }
    }
    if (tool === 'rig' && ev && !playing) { let best = '', d = touch ? 26 : 14; const m = svg.current!.getScreenCTM()!; for (const h of HANDLES) { const q = joint(h); if (!q) continue; const x = Math.hypot(m.a * q[0] + m.e - e.clientX, m.d * q[1] + m.f - e.clientY); if (x < d) { d = x; best = h; } } if (best) { set({ part: HANDLE_PART[best] }); useLab.getState().begin(); G.current = { ...base, type: 'rig', live: true, j: best, ev, f: Math.min(ticker.f, total) }; return; } }
    G.current = { ...base, type: 'tap', lx: e.clientX, ly: e.clientY };
  };
  const move = (e: React.PointerEvent) => {
    if (!ptrs.current.has(e.pointerId)) return; ptrs.current.set(e.pointerId, [e.clientX, e.clientY]); const g = G.current; if (!g) return;
    if (g.type === 'pinch') { const l = [...ptrs.current.values()]; if (l.length < 2) return; const [a, b] = l, d = Math.hypot(a[0] - b[0], a[1] - b[1]), c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; pan(c[0] - g.c[0], c[1] - g.c[1]); if (g.d > 12) zoomAt(c[0], c[1], d / g.d); g.d = d; g.c = c; return; }
    if (!g.moved && Math.hypot(e.clientX - g.x, e.clientY - g.y) < (g.touch ? 6 : 2.5)) return;
    if (g.type === 'pan' || (g.type === 'tap' && (tool !== 'look' || !auto.current))) { if (!g.moved) { g.moved = true; g.type = 'pan'; } pan(e.clientX - (g.lx ?? g.x), e.clientY - (g.ly ?? g.y)); g.lx = e.clientX; g.ly = e.clientY; return; }
    const p = pt(e); g.moved = true;
    if (g.type === 'sel') { const n = selectDrag(g); G.current = n; if (n.type === 'pro') { n.live = true; useLab.getState().begin(); proMove(n, p); } return; }
    if (g.type === 'selband') { setBand([g.p0[0], g.p0[1], p[0], p[1]]); return; }
    if (g.type === 'pro') { if (!g.live) { g.live = true; useLab.getState().begin(); if (!g.parts && g.part !== part) set({ part: g.part }); } proMove(g, p); return; }
    if (g.type === 'band') { setBand([g.p0[0], g.p0[1], p[0], p[1]]); return; }
    if (g.type === 'edit') {
      if (!g.live) { g.live = true; const q = useLab.getState(); q.begin(); g.hold = grab(q.r, v, g.o, g.sub, q.side === 'both') as Hold; g.sym = q.nodeSym; g.symCenter = q.nodeSym !== 'none' ? pathAxis(g.path, q.nodeSym) : 0; }
      const [dx, dy] = apv(g.inv, p[0] - g.p0[0], p[1] - g.p0[1]), h = g.hit;
      let d = h.kind === 'handle' ? moveHandle(g.path, h.i, h.side, dx, dy, g.free) : h.kind === 'node' ? moveNodes(g.path, g.idx, dx, dy) : bendSeg(g.path, h.i, h.t, dx, dy);
      if (g.sym && g.sym !== 'none') {
        if (h.kind === 'node') d = applyNodeDragSym(d, g.path, g.idx, g.sym, g.symCenter);
        else if (h.kind === 'handle') d = applyHandleDragSym(d, g.path, h.i, h.side === 'i' ? 'in' : 'out', g.sym, g.symCenter);
      }
      useLab.getState().live((q) => (pro ? proShape(q, g.o, d) : saveShape(q, g.hold, d))); if (g.touch) { const n = h.kind === 'seg' ? segPoint(d, h.i, h.t) : h.kind === 'node' ? [d.n[h.i].x, d.n[h.i].y] : [d.n[h.i].x + d.n[h.i][h.side === 'i' ? 'ix' : 'ox'], d.n[h.i].y + d.n[h.i][h.side === 'i' ? 'iy' : 'oy']], w = ap(g.m, n[0], n[1]), b = svg.current!.getBoundingClientRect(); setLoupe({ x: w[0], y: w[1], right: e.clientX - b.left < b.width / 2 }); } return;
    }
    if (g.type === 'rig') { const ch = rigMove(g.ev, v, g.j, g.p0, p); if (!ch) return; const s = useLab.getState(); s.live((q) => { let n = poseEdit(q, s.clip, v, ch, g.f, s.reach, fps); if (s.everyView) for (const w of Object.keys(VIEWS).filter((x) => x !== v && VIEWS[x as keyof typeof VIEWS].i < (r.mir ? 6 : 4)) as (typeof v)[]) { const was2 = bake(q, w, q.clips[s.clip], fps), now: Record<string, number> = {}; for (const [kk, val] of Object.entries(ch)) if (/rotation$/.test(kk)) { const mine = g.ev.byId.get(idOf(`${v}/${kk.split('.')[0]}`))!.p.rotation, base2 = evalAt(was2.tracks[kk]?.k, g.f); if (base2 !== null) now[kk] = base2 + (val - mine); } n = poseEdit(n, s.clip, w, now, g.f, s.reach, fps); } return n; }); }
  };
  const up = (e: React.PointerEvent) => {
    ptrs.current.delete(e.pointerId); const g = G.current; if (!g) return; if (e.type === 'pointercancel') { drop(); return; } if (g.type === 'pinch') { if (!ptrs.current.size) G.current = null; return; } G.current = null; setLoupe(null);
    if (g.live) { useLab.getState().end(); return; } if (g.type === 'pan') { if (!g.moved && e.button === 2) camera.fit(); return; }
    if (g.type === 'sel') { selectTap(g); return; }
    if (g.type === 'selband') { setBand(null); if (!g.moved) return; const b = pt(e), x0 = Math.min(g.p0[0], b[0]), x1 = Math.max(g.p0[0], b[0]), y0 = Math.min(g.p0[1], b[1]), y1 = Math.max(g.p0[1], b[1]), hit = LIMBS.concat(EXTRA_PARTS.map((q) => q[0])).filter((id) => { const bb = membersOf(v, id, sh.objects).length ? boundsOf([id]) : null; if (!bb) return false; const cx = (bb[0] + bb[2]) / 2, cy = (bb[1] + bb[3]) / 2; return cx >= x0 && cx <= x1 && cy >= y0 && cy <= y1; }), next = [...new Set([...picked(useLab.getState()), ...hit])]; set({ picks: next, part: next[next.length - 1] ?? null }); return; }
    if (g.empty) { if (!g.moved && Math.hypot(e.clientX - g.x, e.clientY - g.y) <= 9) set({ part: null, picks: [] }); return; }
    if (g.type === 'pro' && g.mode) return;
    if (g.type === 'band') { setBand(null); if (!g.moved) { if (!useLab.getState().many) tap(e, g); return; } const b = pt(e), x0 = Math.min(g.p0[0], b[0]), x1 = Math.max(g.p0[0], b[0]), y0 = Math.min(g.p0[1], b[1]), y1 = Math.max(g.p0[1], b[1]), hit = path && R ? path.n.map((q, i) => [i, ap(R.m, q.x, q.y)] as const).filter(([, w]) => w[0] >= x0 && w[0] <= x1 && w[1] >= y0 && w[1] <= y1).map(([i]) => i) : []; set({ nodes: [...new Set([...g.keep, ...hit])], seg: null }); return; }
    if (g.type === 'edit') { if (g.off) set({ nodes: nodes.filter((i) => i !== g.hit.i) }); else if (g.solo) set({ nodes: [g.hit.i] }); return; }
    if (g.segHit) { set({ seg: { i: g.segHit.i, t: g.segHit.t }, nodes: [] }); return; }
    const dx = e.clientX - g.x, dy = e.clientY - g.y; if (g.type === 'tap' && Math.abs(dx) > 46 && Math.abs(dx) > Math.abs(dy) * 1.4 && tool === 'look') { const l = ['front', 'q', 'side', 'back'], i = l.indexOf(VIEWS[v].base); set({ view: (i + (dx > 0 ? 1 : 3)) % 4, nodes: [], seg: null }); return; } // deslizar roda entre os ângulos
    if (Math.hypot(dx, dy) <= 9 || g.type === 'pro') tap(e, g);
  };
  const tap = (e: React.PointerEvent, g: any) => {
    const o = under(e.clientX, e.clientY, g.touch); if (!o) { if (tool === 'nodes') set(nodes.length || seg ? { nodes: [], seg: null } : { sel: null }); return; } const s = (o.d.lp as string).split(':')[0] as Slot;
    if (tool === 'pro') { const w = partOfLayer(o.d.lk, upOf); if (w && !pro?.lock.includes(w)) set({ part: w }); return; }
    if (tool === 'rig') { let q: Obj | undefined = o; while (q && !q.d.joint) q = sh.objects.find((x) => x.id === q!.parent); if (q) set({ part: (q.d.lk as string).split('/')[1] }); return; }
    if (tool === 'nodes' && o.d.lk === sel) { set({ nodes: [], seg: null }); return; } const side = /[RL](\.|$)/.exec(o.d.lk)?.[0][0] as Side | undefined; set({ slot: s, sel: o.d.lk, nodes: [], seg: null, sub: 0, ...(slotDef(s).pair && useLab.getState().side !== 'both' && side ? { side } : {}) });
  };
  /** Duplo clique: num nó troca canto ↔ curva; numa linha, cria um nó ali. */
  const twice = () => { if (edit) dispatchEvent(new CustomEvent('lab-node', { detail: nodes.length ? 'swap' : seg ? 'add' : '' })); };
  const at = (x: number, y: number) => ap(R!.m, x, y), rad = 5 * k, bad = !!(obj && edit && crossed(obj)), pct = Math.round((whole / (k * size.h || whole)) * 100), box4 = (x: number, y: number, z: number) => `M${x - z} ${y - z}h${2 * z}v${2 * z}h${-2 * z}z`;
  return (
    <div className="labStage" ref={box} data-tool={tool} data-free={free || undefined}>
      <svg ref={svg} role="img" aria-label={t('Pré-visualização de {n}', { n: r.name })} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onDoubleClick={twice} onContextMenu={(e) => e.preventDefault()}>
        <g id="labArt"><g className="labGround"><path d="M-900 0H900" /><g ref={ground}><path d={Array.from({ length: 76 }, (_, i) => `M${(i - 38) * 24} 2l-5 6`).join('')} /></g></g>{pro?.onion && !playing && <g ref={ghosts} opacity={0.28} pointerEvents="none" />}<g ref={layer} /></g>
        {selecting && selBox && (() => { const [x0, y0, x1, y1] = handleBox(selBox), cx = (x0 + x1) / 2, locked = sel2.every((p) => pro!.lock.includes(p)), one = sel2.length === 1 ? partRoot(sel2[0]) : undefined, pv = one ? ap(one.m, one.p.pvx ?? one.p.px ?? 0, one.p.pvy ?? one.p.py ?? 0) : null; return <g className={'labSel' + (locked ? ' locked' : '')} pointerEvents="none">{sel2.flatMap((p) => shapesOf(p).map(([d, m, id]) => <path key={p + id} className="ol" d={pathWorld(d, m)} strokeWidth={1.6 * k} />))}<rect className="bx" x={x0} y={y0} width={x1 - x0} height={y1 - y0} strokeWidth={1.2 * k} strokeDasharray={`${5 * k} ${3 * k}`} />{pv && <circle className="pv" cx={pv[0]} cy={pv[1]} r={4 * k} strokeWidth={1.4 * k} />}{!locked && <><path className="bx" d={`M${cx} ${y0}v${-22 * k}`} strokeWidth={1.2 * k} /><circle className="hd" data-sel="rotate" cx={cx} cy={y0 - 22 * k} r={8 * k} strokeWidth={1.8 * k} />{([[x0, y0], [x1, y0], [x0, y1], [x1, y1]] as const).map(([x, y], i) => <rect key={i} className="hd" data-sel="scale" x={x - 6 * k} y={y - 6 * k} width={12 * k} height={12 * k} strokeWidth={1.8 * k} />)}</>}</g>; })()}
        {selecting && band && <rect className="labSelBand" x={Math.min(band[0], band[2])} y={Math.min(band[1], band[3])} width={Math.abs(band[2] - band[0])} height={Math.abs(band[3] - band[1])} strokeWidth={k} strokeDasharray={`${4 * k} ${3 * k}`} />}
        {pro && tool === 'pro' && pro.tool !== 'select' && partR && !playing && <g className="labNodes proSel" pointerEvents="none">{outlineOf(partR).map(([d, m, id]) => <path key={id} className="ol" d={pathWorld(d, m)} strokeWidth={1.6 * k} />)}{(() => { const [x, y] = ap(partR.m, partR.p.pvx ?? partR.p.px ?? 0, partR.p.pvy ?? partR.p.py ?? 0), z = 7 * k; return <><circle className="nd on" cx={x} cy={y} r={z} strokeWidth={1.6 * k} /><path className="hl" d={`M${x - z * 1.8} ${y}h${z * 3.6}M${x} ${y - z * 1.8}v${z * 3.6}`} strokeWidth={1.4 * k} /></>; })()}{pro.tool === 'pull' && ['handR', 'handL', 'footR', 'footL', 'foreR', 'foreL', 'shinR', 'shinL', 'head', 'torso', 'hips'].map((h) => { const q = joint(h); return q && <circle key={h} className={'nd' + (part === h ? ' on' : '')} cx={q[0]} cy={q[1]} r={9 * k} strokeWidth={1.8 * k} />; })}</g>}
        {edit && R && <g className="labNodes" id="labNodeLayer" pointerEvents="none">
          {nodeSym !== 'none' && path!.n.length >= 2 && (() => {
            const sym = nodeSym as 'x' | 'y';
            let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
            for (const q of path!.n) { if (q.x < x0) x0 = q.x; if (q.x > x1) x1 = q.x; if (q.y < y0) y0 = q.y; if (q.y > y1) y1 = q.y; }
            const pad = Math.max(12, Math.max(x1 - x0, y1 - y0) * 0.18);
            const [p1, p2] = sym === 'x' ? [at((x0 + x1) / 2, y0 - pad), at((x0 + x1) / 2, y1 + pad)] : [at(x0 - pad, (y0 + y1) / 2), at(x1 + pad, (y0 + y1) / 2)];
            return <line x1={p1[0]} y1={p1[1]} x2={p2[0]} y2={p2[1]} stroke="var(--c-cam)" strokeWidth={1.3 * k} strokeDasharray={`${5 * k} ${4 * k}`} opacity={0.8} />;
          })()}
          <path className="ol" d={pathWorld(path!, R.m)} strokeWidth={1.5 * k} />
          {seg && seg.i < path!.n.length && (() => { const a = path!.n[seg.i], b = path!.n[(seg.i + 1) % path!.n.length], q = at(...segPoint(path!, seg.i, seg.t)), P = [at(a.x, a.y), at(a.x + a.ox, a.y + a.oy), at(b.x + b.ix, b.y + b.iy), at(b.x, b.y)]; return <><path className="sg" d={`M${P[0].join(' ')}C${P.slice(1).map((z) => z.join(' ')).join(' ')}`} strokeWidth={3.4 * k} /><circle className="add" cx={q[0]} cy={q[1]} r={rad * 1.25} strokeWidth={1.6 * k} /><path className="plus" d={`M${q[0] - rad * 0.6} ${q[1]}h${rad * 1.2}M${q[0]} ${q[1] - rad * 0.6}v${rad * 1.2}`} strokeWidth={1.6 * k} /></>; })()}
          {nodes.map((i) => { const q = path!.n[i]; if (!q) return null; const [x, y] = at(q.x, q.y); return ([['i', q.ix, q.iy], ['o', q.ox, q.oy]] as const).map(([w, hx, hy]) => { if (!hx && !hy) return null; const [a, b] = at(q.x + hx, q.y + hy); return <g key={w + i}><path className="hl" d={`M${x} ${y}L${a} ${b}`} strokeWidth={1.2 * k} /><circle className="hd" data-n={`${i}:${w}`} cx={a} cy={b} r={rad * 0.92} strokeWidth={1.5 * k} /></g>; }); })}
          {path!.n.map((q, i) => { const [x, y] = at(q.x, q.y), on = nodes.includes(i), z = rad * (on ? 1.12 : 0.92); return q.t === 'c' ? <path key={i} data-n={`${i}:a`} className={'nd' + (on ? ' on' : '')} d={box4(x, y, z * 0.92)} strokeWidth={1.6 * k} /> : <circle key={i} data-n={`${i}:a`} className={'nd' + (on ? ' on' : '')} cx={x} cy={y} r={z} strokeWidth={1.6 * k} />; })}
          {band && <rect className="band" x={Math.min(band[0], band[2])} y={Math.min(band[1], band[3])} width={Math.abs(band[2] - band[0])} height={Math.abs(band[3] - band[1])} strokeWidth={k} strokeDasharray={`${4 * k} ${3 * k}`} />}
        </g>}
        {tool === 'rig' && !playing && ev && <g className="labRig">{HANDLES.map((h) => { const p = joint(h); if (!p) return null; const on = HANDLE_PART[h] === part, far = VIEWS[v].base === 'side' && h.endsWith(VIEWS[v].near === 'R' ? 'L' : 'R'); return <circle key={h} data-j={h} opacity={far ? 0.62 : 1} className={'jt' + (on ? ' on' : '')} cx={p[0]} cy={p[1]} r={rad * (on ? 1.6 : 1.3)} strokeWidth={2 * k} />; })}</g>}
        {!playing && tool !== 'nodes' && issues.map((q) => <g key={q.id} className="labWarn" transform={`translate(${q.at[0]} ${q.at[1]}) scale(${k})`}><circle r={11} /><path d="M0 -5V1.6M0 5V5.2" /></g>)}
      </svg>
      {loupe && <svg className="labLoupe" data-side={loupe.right ? 'right' : 'left'} viewBox={`${loupe.x - 26 * k} ${loupe.y - 26 * k} ${52 * k} ${52 * k}`} aria-hidden="true"><use href="#labArt" /><use href="#labNodeLayer" /><path className="cross" d={`M${loupe.x - 5 * k} ${loupe.y}h${10 * k}M${loupe.x} ${loupe.y - 5 * k}v${10 * k}`} strokeWidth={0.6 * k} /></svg>}
      {selecting && !playing && <SelectBar view={v} objs={sh.objects} />}
      <div className="labZoom" role="group" aria-label={t('Zoom')}><button type="button" aria-label={t('Afastar')} title={t('Afastar')} onClick={() => camera.zoom(1 / 1.4)}><Ic n="minus" s={16} /></button><button type="button" className="pc" data-free={free || undefined} title={t('Ajustar ao desenho')} aria-label={t('Ajustar ao desenho')} onClick={() => camera.fit()}>{pct}%</button><button type="button" aria-label={t('Aproximar')} title={t('Aproximar')} onClick={() => camera.zoom(1.4)}><Ic n="plus" s={16} /></button></div>
      <div className="labIssues">
        {bad && <span className="labNote">{t('O contorno cruza-se a si próprio')}</span>}
        {issues.length > 0 && tool !== 'nodes' && <button type="button" className="labWarnBtn" aria-expanded={open} onClick={() => { setOpen(!open); set({ playing: false }); }}><Ic n="warn" s={15} />{issues.length === 1 ? t('1 aviso') : t('{n} avisos', { n: issues.length })}</button>}
        {open && <ul role="list">{issues.map((q) => <li key={q.id}><div><b>{q.text}</b><small>{t(q.tip)}</small></div><button type="button" className="btn sm" onClick={() => useLab.getState().edit(q.fix)}>{t('Corrigir')}</button></li>)}<li className="end"><button type="button" className="btn sm" disabled={!useLab.getState().undo.length} onClick={() => useLab.getState().doUndo()}><Ic n="undo" s={14} />{t('Desfazer última mudança')}</button></li></ul>}
      </div>
    </div>
  );
});
/** Contornos da peça e do que vai presa a ela, para se ver o que está escolhido. */
const outlineOf = (r: any): [PathData, any, string][] => { const out: [PathData, any, string][] = [], go = (q: any) => { if (q.off || q.p.opacity <= 0.001 || !q.o.visible) return; if (q.o.type === 'path' && out.length < 26) out.push([q.p.shape ?? q.o.d.path, q.m, q.o.id]); q.kids.forEach(go); }; go(r); return out.filter(([d]) => d.n.length > 1); };
const evalAtShape = (k: { f: number; v: any }[], f: number): PathData => evalTrack({ k: k as any }, f);
const evalAt = (ks: { f: number; v: any }[] | undefined, f: number): number | null => { if (!ks?.length) return null; let a = ks[0]; for (const q of ks) { if (q.f > f) { const b = q, u = b.f === a.f ? 0 : (f - a.f) / (b.f - a.f); return a.f > f ? a.v : a.v + (b.v - a.v) * Math.max(0, u); } a = q; } return a.v; };
const pathWorld = (p: PathData, m: any) => { const q = p.n.map((n) => ({ a: ap(m, n.x, n.y), i: ap(m, n.x + n.ix, n.y + n.iy), o: ap(m, n.x + n.ox, n.y + n.oy) })); let d = `M${q[0].a.join(' ')}`; for (let i = 1; i <= (p.closed ? q.length : q.length - 1); i++) { const a = q[i - 1], b = q[i % q.length]; d += `C${a.o.join(' ')} ${b.i.join(' ')} ${b.a.join(' ')}`; } return d; };

/** Puxar uma articulação → novas rotações. Mãos e pés levam o membro inteiro; os outros pontos rodam só a sua peça. */
export function rigMove(ev: Evald, v: string, j: string, p0: [number, number], p: [number, number]): Record<string, number> | null {
  const g = (n: string) => ev.byId.get(idOf(`${v}/${n}`)), pos = (n: string): [number, number] => { const q = g(n)!; return [q.m[4], q.m[5]]; }, sgn = (n: string) => { const m = g(n)!.m; return Math.sign(m[0] * m[3] - m[1] * m[2]) || 1; }, rot = (n: string) => Number(g(n)!.p.rotation) || 0, ang = (a: number[], b: number[]) => deg(Math.atan2(b[1] - a[1], b[0] - a[0])), wrap = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180, d = [p[0] - p0[0], p[1] - p0[1]];
  const spin = (n: string, from: [number, number]): Record<string, number> => { const o = pos(n), to = [from[0] + d[0], from[1] + d[1]]; return { [n + '.rotation']: rot(n) + wrap(ang(o, to) - ang(o, from)) * sgn(n) }; };
  const ik = (up: string, lo: string, tip: string, to: [number, number], A = pos(up)): Record<string, number> => { const A0 = pos(up), E = pos(lo), W = pos(tip), a = Math.hypot(E[0] - A0[0], E[1] - A0[1]), b = Math.hypot(W[0] - E[0], W[1] - E[1]), side = Math.sign((E[0] - A0[0]) * (W[1] - A0[1]) - (E[1] - A0[1]) * (W[0] - A0[0])) || 1, L = Math.min(a + b - 0.05, Math.max(Math.abs(a - b) + 0.05, Math.hypot(to[0] - A[0], to[1] - A[1]))), dir = Math.atan2(to[1] - A[1], to[0] - A[0]), q = Math.acos(Math.max(-1, Math.min(1, (a * a + L * L - b * b) / (2 * a * L)))), th = dir - side * q, E2 = [A[0] + a * Math.cos(th), A[1] + a * Math.sin(th)], W2 = [A[0] + L * Math.cos(dir), A[1] + L * Math.sin(dir)], s = sgn(up), d1 = wrap(ang(A, E2) - ang(A0, E)) * s, d2 = wrap(ang(E2, W2) - ang(E, W)) * s; return { [up + '.rotation']: rot(up) + d1, [lo + '.rotation']: rot(lo) + d2 - d1, _: d2 }; };
  if (!g('hips')) return null; const S = j.slice(-1);
  if (j === 'head') { const h = pos('head'); return spin('head', [h[0] + (p0[0] - h[0]), p0[1]]); } if (j === 'torso') return spin('torso', pos('head')); if (j.startsWith('fore')) return spin('arm' + S, pos(j)); if (j.startsWith('shin')) return spin('thigh' + S, pos(j));
  if (j.startsWith('hand')) { const { _, ...o } = ik('arm' + S, 'fore' + S, j, [pos(j)[0] + d[0], pos(j)[1] + d[1]]); void _; return o; }
  if (j.startsWith('foot')) { const { _, ...o } = ik('thigh' + S, 'shin' + S, j, [pos(j)[0] + d[0], pos(j)[1] + d[1]]); return { ...o, [j + '.rotation']: rot(j) - _ }; }
  const s = sgn('hips'), out: Record<string, number> = { 'hips.x': g('hips')!.p.x + d[0] * s, 'hips.y': g('hips')!.p.y + d[1] }; for (const q of ['R', 'L']) { const A = pos('thigh' + q), { _, ...o } = ik('thigh' + q, 'shin' + q, 'foot' + q, pos('foot' + q), [A[0] + d[0], A[1] + d[1]]); Object.assign(out, o, { [`foot${q}.rotation`]: rot('foot' + q) - _ }); } return out;
}
