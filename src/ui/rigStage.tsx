// Controlos do rig no palco. Poucos pontos, e só no membro escolhido: o ombro move, cada dobra e a ponta giram.
// As uniões entre peças aparecem como rebites: mostram onde está a junta, sem roubar o toque ao desenho.
import type { Evald, Obj, Shot } from '../core/types';
import { bentOf, hostOf, isBend, isPin, limbParts, limbRoot, linked, pivotOf, rigParts, spotPreview, tipOf, type Spot } from '../core/joints';
import type { Join } from '../core/join';
import { patchesOf, type Patch, type Pt } from '../core/shapes';
import { ap, flatten } from '../engine/geom';
import { worldAABB } from '../engine/bounds';
import { clamp } from '../core/util';
import { PivotMark } from './PivotMark';

export interface Handle { /** tamanho da peça a que o ponto pertence, medido da junta; diz se ela é grande o bastante para o mostrar */ arm?: number; kind: 'anchor' | 'joint' | 'tip'; /** peça que gira ao arrastar */ id: string; /** articulação que o ponto representa */ own: string; x: number; y: number; pin?: boolean }

/** Pontos do membro escolhido. As uniões só se agarram ao ajustar as articulações; ao posar, ficam quietas. */
export function rigHandles(sh: Shot, ev: Evald, part: Obj, adjust = false): Handle[] {
  const out: Handle[] = [], limb = limbRoot(sh, part.id), r0 = limb && ev.byId.get(limb.id); if (!limb || !r0) return out;
  const [ax, ay] = pivotOf(r0), held = isPin(sh, limb), list = limbParts(sh, limb);
  const own = worldAABB({ ...r0, kids: [] }); if (!held) out.push({ kind: 'anchor', id: limb.id, own: limb.id, x: ax, y: ay, arm: own ? Math.hypot(own.x1 - own.x0, own.y1 - own.y0) / 2 : undefined }); else if (adjust) out.push({ kind: 'joint', id: limb.id, own: limb.id, x: ax, y: ay, pin: true });
  for (const o of list) {
    const r = ev.byId.get(o.id); if (!r) continue; const next = r.kids.filter((k) => isBend(sh, k.o));
    for (const k of next) { const [x, y] = pivotOf(k); out.push({ kind: 'joint', id: o.id, own: k.o.id, x, y }); }
    if (!next.length && (linked(sh, o) || list.length > 1)) { const p = tipOf(sh, ev, o), [jx, jy] = pivotOf(r); if (p) out.push({ kind: 'tip', id: o.id, own: o.id, x: p[0], y: p[1], arm: Math.hypot(p[0] - jx, p[1] - jy) }); }
    if (adjust) for (const k of r.kids) if (isPin(sh, k.o)) { const [x, y] = pivotOf(k); out.push({ kind: 'joint', id: k.o.id, own: k.o.id, x, y, pin: true }); }
  }
  return out;
}
/** Ponto mais próximo do dedo, com folga em píxeis de ecrã. A ponta ganha os empates: é o que mais se agarra. */
export function nearestHandle(hs: Handle[], x: number, y: number, reach: number): number {
  let best = -1, d = reach; hs.forEach((h, i) => { const e = Math.hypot(h.x - x, h.y - y) * (h.kind === 'tip' ? 0.85 : 1); if (e < d) { d = e; best = i; } }); return best;
}

/** Até onde um ponto do rig chama o dedo, em píxeis: nunca mais de metade do caminho até ao ponto vizinho. Com o membro
 *  pequeno no ecrã devolve 0: os pontos desaparecem e arrastar a peça volta a ser só arrastar a peça. */
export function handleReach(hs: Handle[], k: number): number {
  let gap = Infinity; hs.forEach((a, i) => { if (a.arm) gap = Math.min(gap, a.arm); for (let j = i + 1; j < hs.length; j++) gap = Math.min(gap, Math.hypot(a.x - hs[j].x, a.y - hs[j].y)); }); const px = gap / k; return px < 44 ? 0 : Math.min(24, px * 0.4);
}

const poly = (p: [number, number][]) => p.map((q) => q.join(',')).join(' ');
/** Contorno envolvente de uma peça feita de vários desenhos. */
export function hull(ps: Patch[]): Pt[] {
  const p = ps.flatMap((q) => q.poly).sort((a, b) => a[0] - b[0] || a[1] - b[1]); if (p.length < 3) return p;
  const cross = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), half = (l: Pt[]) => { const h: Pt[] = []; for (const q of l) { while (h.length > 1 && cross(h[h.length - 2], h[h.length - 1], q) <= 0) h.pop(); h.push(q); } h.pop(); return h; };
  return [...half(p), ...half([...p].reverse())];
}
/** Peça inteira em destaque: o próprio contorno, ou o conjunto se for feita de vários desenhos. */
function Outline({ ps, k, fill, dash }: { ps: Patch[]; k: number; fill?: number; dash?: boolean }) {
  const line = { stroke: 'var(--accent)', strokeWidth: 1.6 * k, strokeDasharray: dash ? `${5 * k} ${3 * k}` : undefined, strokeLinejoin: 'round' as const, pointerEvents: 'none' as const };
  return <>{fill !== undefined && ps.map((p, i) => (p.open ? <polyline key={i} points={poly(p.poly)} fill="none" stroke="var(--accent)" strokeOpacity={fill + 0.14} strokeWidth={p.half * 2 + 6 * k} strokeLinecap="round" strokeLinejoin="round" pointerEvents="none" /> : <polygon key={i} points={poly(p.poly)} fill="var(--accent)" fillOpacity={fill} pointerEvents="none" />))}
    {ps.length === 1 && !ps[0].open ? <polygon points={poly(ps[0].poly)} fill="none" {...line} /> : ps.length > 1 ? <polygon points={poly(hull(ps))} fill="none" {...line} /> : null}</>;
}
/** Rebite de uma junta — leve para não encobrir detalhes do personagem. */
function Rivet({ x, y, k, on, big, u = 1, compact }: { x: number; y: number; k: number; on?: boolean; big?: boolean; /** tamanho relativo */ u?: number; compact?: boolean }) {
  const base = compact ? (on ? 3.4 : 2.5) : (on ? 4.0 : 3.0);
  const r = (big ? 7.5 : base * u) * k;
  if (u < 0.62 && !big) return <circle data-rivet="" pointerEvents="none" cx={x} cy={y} r={(on ? 2.4 : 1.7) * k} fill="var(--accent)" stroke="#fff" strokeWidth={0.75 * k} />;
  return <g data-rivet="" pointerEvents="none"><circle cx={x} cy={y} r={r + 1.0 * k} fill="#fff" fillOpacity=".6" /><circle cx={x} cy={y} r={r} fill={on || big ? 'var(--accent)' : 'var(--panel)'} fillOpacity={on || big ? '.9' : '.75'} stroke="var(--accent)" strokeWidth={1.25 * k} /><path d={`M${x - r * 0.42} ${y}h${r * 0.84}`} stroke={on || big ? '#fff' : 'var(--accent)'} strokeWidth={1.1 * k} strokeLinecap="round" /></g>;
}
/** Onde as peças de uma figura estão unidas. */
export function Rivets({ sh, ev, root, sel, k, compact }: { sh: Shot; ev: Evald; root: Obj; sel?: string; k: number; compact?: boolean }) {
  const own = sel ? limbRoot(sh, sel)?.id : undefined, at = rigParts(sh, root).filter((o) => isPin(sh, o) && o.visible).flatMap((o) => { const r = ev.byId.get(o.id); return r ? [{ id: o.id, p: pivotOf(r) }] : []; });
  // Quanto mais longe está a figura, menos se vê do rig: rebites inteiros, depois pontos, depois só a junta escolhida.
  let gap = Infinity; at.forEach((a, i) => { for (let j = i + 1; j < at.length; j++) gap = Math.min(gap, Math.hypot(a.p[0] - at[j].p[0], a.p[1] - at[j].p[1])); }); const px = gap / k, u = clamp(px / 44, 0.4, 1);
  return <g data-rivets={px < 13 ? 'far' : ''}>{at.filter((a) => px >= 13 || a.id === own).map(({ id, p }) => <Rivet key={id} x={p[0]} y={p[1]} k={k} on={id === own} u={u} compact={compact} />)}</g>;
}

export function RigOverlay({ sh, ev, sel, k, adjust, angle, solid, quiet, compact }: { sh: Shot; ev: Evald; sel: string; k: number; adjust: boolean; angle?: { x: number; y: number; v: number } | null; /** já há uma caixa de seleção à volta */ solid?: boolean; /** RC10, Marionete no telemóvel: sem pontos para agarrar, só o contorno e o eixo de rotação */ quiet?: boolean; /** modos Desenho e Animação: pivô e pontos mais leves */ compact?: boolean }) {
  const part = sh.objects.find((o) => o.id === sel); if (!part) return null;
  const all = rigHandles(sh, ev, part, adjust), hs = adjust || handleReach(all, k) > 0 ? all : [], host = ev.byId.get(hostOf(sh, part).id), bent = host && bentOf(host), i = host?.skin?.findIndex((j) => j.id === sel) ?? -1, own = hs.filter((h) => !h.pin);
  // Membro pequeno no ecrã: os pontos encolhem para não o tapar. A área de toque continua igual.
  const u = clamp(Math.min(...own.slice(1).map((h, n) => Math.hypot(h.x - own[n].x, h.y - own[n].y)), 1e6) / k / 60, 0.5, 1);
  // O realce segue o próprio desenho: nada de linhas a ligar os pontos por cima da arte.
  const line = part.type === 'path' && !bent && !part.d.path.closed ? ev.byId.get(part.id) : undefined, scale = line ? Math.sqrt(Math.abs(line.m[0] * line.m[3] - line.m[1] * line.m[2])) : 1;
  const ar = (compact ? 3.8 : 4.5) * u * k, atick = (compact ? 6.6 : 7.6) * u * k;
  return <g data-rig-overlay="">
    {bent && host && i >= 0 && <polygon points={poly(bent.parts[i + 1].map(([x, y]) => ap(host.m, x, y)))} fill="none" stroke="var(--accent)" strokeWidth={1.3 * k} strokeDasharray={`${5 * k} ${3 * k}`} pointerEvents="none" />}
    {line && <polyline points={poly(flatten(line.p.shape ?? line.o.d.path, 4).map(([x, y]) => ap(line.m, x, y)))} fill="none" stroke="var(--accent)" strokeOpacity={0.28} strokeWidth={(line.p.strokeWidth || 0) * scale + 6 * k} strokeLinecap="round" strokeLinejoin="round" pointerEvents="none" />}
    {!bent && !line && !solid && isPin(sh, part) && <Outline ps={patchesOf(sh, ev, part.id)} k={k} dash />}
    {quiet && linked(sh, part) && (() => { const r = ev.byId.get(part.id); if (!r) return null; const [x, y] = pivotOf(r); return <g pointerEvents="none" data-pivot-mark=""><PivotMark x={x} y={y} k={k} /></g>; })()}
    {!quiet && hs.map((h, n) => <g key={h.kind + h.own} data-h={`righ:${n}`} data-rig-handle={h.kind} style={{ cursor: h.kind === 'anchor' ? 'move' : 'grab' }}>
      <circle cx={h.x} cy={h.y} r={16 * k} fill="transparent" />
      {adjust && h.kind !== 'tip' && <circle cx={h.x} cy={h.y} r={9.5 * u * k} fill="none" stroke="var(--accent)" strokeWidth={1.25 * k} strokeDasharray={`${3 * k} ${2.4 * k}`} />}
      {h.pin ? <Rivet x={h.x} y={h.y} k={k} on={h.own === sel} compact={compact} /> : h.kind === 'anchor' ? <>
        <path d={`M${h.x - atick} ${h.y}H${h.x - ar}M${h.x + ar} ${h.y}H${h.x + atick}M${h.x} ${h.y - atick}V${h.y - ar}M${h.x} ${h.y + ar}V${h.y + atick}`} stroke="#fff" strokeOpacity=".75" strokeWidth={2.0 * u * k} strokeLinecap="round" pointerEvents="none" />
        <path d={`M${h.x - atick} ${h.y}H${h.x - ar}M${h.x + ar} ${h.y}H${h.x + atick}M${h.x} ${h.y - atick}V${h.y - ar}M${h.x} ${h.y + ar}V${h.y + atick}`} stroke="var(--accent)" strokeOpacity=".9" strokeWidth={1.05 * u * k} strokeLinecap="round" pointerEvents="none" />
        <circle cx={h.x} cy={h.y} r={ar} fill="#fff" fillOpacity={compact ? '.26' : '.38'} stroke="#fff" strokeOpacity=".8" strokeWidth={1.9 * u * k} />
        <circle cx={h.x} cy={h.y} r={ar} fill="none" stroke="var(--accent)" strokeWidth={1.25 * u * k} />
        <circle cx={h.x} cy={h.y} r={(compact ? 1.35 : 1.6) * u * k} fill="var(--accent)" />
      </> : <circle cx={h.x} cy={h.y} r={(h.kind === 'tip' ? (compact ? 4.4 : 5.2) : (compact ? 3.8 : 4.4)) * u * k} fill={h.kind === 'tip' || h.id === sel ? 'var(--accent)' : '#fff'} fillOpacity=".88" stroke={h.kind === 'tip' || h.id === sel ? '#fff' : 'var(--accent)'} strokeWidth={1.4 * u * k} />}
    </g>)}
    {angle && <AngleTag {...angle} k={k} />}
  </g>;
}
export const AngleTag = ({ x, y, v, k }: { x: number; y: number; v: number; k: number }) => <g pointerEvents="none" data-angle="" transform={`translate(${x} ${y}) scale(${k})`}><rect x={14} y={-30} width={46} height={20} rx={4} fill="var(--accent)" /><text x={37} y={-16} textAnchor="middle" fontSize="12" fontWeight="600" fill="#fff">{Math.round(v)}°</text></g>;

/** Antes de criar: o ponto, o corte e, tingido, o pedaço que vai mexer. */
export function SpotOverlay({ ev, spot, k }: { ev: Evald; spot: Spot; k: number }) {
  const v = spotPreview(ev, spot); if (!v) return null;
  const r = ev.byId.get(spot.id)!, w = Math.max(9 * k, (r.p.strokeWidth || 0) * Math.sqrt(Math.abs(r.m[0] * r.m[3] - r.m[1] * r.m[2])) + 5 * k);
  return <g pointerEvents="none" data-joint-spot={spot.mode}>
    {v.filled ? <polygon points={poly(v.low)} fill="var(--accent)" fillOpacity={0.24} stroke="var(--accent)" strokeWidth={1.6 * k} strokeLinejoin="round" /> : <polyline points={poly(v.low)} fill="none" stroke="var(--accent)" strokeOpacity={0.34} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />}
    {v.cut && <><path d={`M${v.cut[0]}L${v.cut[1]}`} stroke="#fff" strokeWidth={3.6 * k} /><path d={`M${v.cut[0]}L${v.cut[1]}`} stroke="var(--accent)" strokeWidth={1.8 * k} strokeDasharray={`${5 * k} ${3 * k}`} /></>}
    <circle cx={v.dot[0]} cy={v.dot[1]} r={8 * k} fill="var(--accent)" stroke="#fff" strokeWidth={2.4 * k} /><circle cx={v.dot[0]} cy={v.dot[1]} r={2.4 * k} fill="#fff" />
  </g>;
}

/** União em preparação: tingida, a peça que vai girar; a tracejado, a base; e o rebite, que se arrasta para o sítio certo. */
export function JoinOverlay({ sh, ev, child, j, k, link }: { sh: Shot; ev: Evald; child: string | null; j: Join | null; k: number; link?: { from: Pt; to: Pt } | null }) {
  const moving = j?.child ?? child, limb = moving ? limbRoot(sh, moving) : null, mine = limb ? limbParts(sh, limb).flatMap((o) => patchesOf(sh, ev, o.id)) : [], base = j ? patchesOf(sh, ev, j.parent) : [];
  return <g data-join-stage="">
    <Outline ps={base} k={k} dash /><Outline ps={mine} k={k} fill={0.26} />
    {link && <path d={`M${link.from.join(' ')}L${link.to.join(' ')}`} stroke="var(--accent)" strokeWidth={2 * k} strokeDasharray={`${5 * k} ${4 * k}`} strokeLinecap="round" pointerEvents="none" />}
    {j && <g data-h="joinpt:0" style={{ cursor: 'move' }}><circle cx={j.x} cy={j.y} r={20 * k} fill="transparent" /><circle cx={j.x} cy={j.y} r={15 * k} fill="none" stroke="var(--accent)" strokeWidth={1.4 * k} strokeDasharray={`${3 * k} ${3 * k}`} pointerEvents="none" /><Rivet x={j.x} y={j.y} k={k} big /></g>}
  </g>;
}
