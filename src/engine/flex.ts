// União elástica: duas peças unidas continuam a ser duas (cada uma com a sua rotação, as suas chaves e os seus nós),
// mas na zona da junta o contorno de ambas acompanha o movimento, como um cotovelo.
//
// Nada disto é gravado no desenho. É calculado em cada quadro a partir de `d.joint.flex` (0 = rígida … 1 = muito macia)
// e fica em `r.def`, o mesmo sítio dos contornos das dobras; por isso o palco, as miniaturas, a reprodução e as
// exportações mostram a mesma coisa sem caso especial.
//
// Como dobra (rc.7). O eixo do membro vira por um arco de raio `rho`; cada ponto fica sempre à mesma distância do eixo
// que tinha no desenho. O resultado é o de um tubo bem dobrado:
//   · a largura do membro não muda — nem engorda, nem estrangula;
//   · por fora, o contorno segue um arco; por dentro, as duas bordas encontram-se num vinco e param ali, sem se cruzar;
//   · fora da zona da junta (|s| > h) as peças giram rigidamente, com exatamente os mesmos nós.
//
// União presa (rc.12). Quando as duas peças não são dois membros compridos (cabeça e corpo, mão e braço, pé e perna, base
// larga), não há um «tubo» para dobrar. Em vez de girar a peça inteira por cima da outra, é a própria união que se inclina:
// um único campo em torno da junta, aplicado às DUAS peças, leva a base de 0 até ao ângulo da peça presa. O que está junto
// à junta fica colado; por dentro achata-se, por fora estica; longe dela a base não se mexe e a peça presa só acompanha.
// O campo é calculado sempre a partir do desenho em repouso: voltar a 0° devolve o original, sem acumular nada.
//
// O que continua rígido: rodas (junta a meio da peça), peças pousadas por cima da base (olho, boca, braço sobre o tronco),
// bases com dobra e uniões com a elasticidade desligada.
import type { Mat, PathData, PNode, R } from '../core/types';
import { I, ap, flatten, inv, localMat, mul, pointInPoly } from './geom';

/** Elasticidade das uniões novas. As de projetos antigos não têm o campo e continuam rígidas. */
export const FLEX_DEFAULT = 0.35;
/** Até aqui (um cotovelo ou um joelho fechados) a dobra é completa. Depois desfaz-se aos poucos e a peça volta a girar rígida,
 *  para uma que roda sem parar não saltar na meia volta. */
export const FLEX_MAX_ANGLE = 140;
const FADE = 25;

type V = [number, number];
const RAD = Math.PI / 180;
const smooth = (x: number) => { const t = x <= 0 ? 0 : x >= 1 ? 1 : x; return t * t * (3 - 2 * t); };
const norm180 = (a: number) => (((a + 180) % 360) + 360) % 360 - 180;
export const flexOf = (o: { d: Record<string, any> }): number => { const v = o.d.joint?.mode === 'pin' && !o.d.joint.seam ? Number(o.d.joint.flex) : 0; return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0; };

type Paths = (r: R) => PathData[];
type Can = (t: string) => boolean;
/** Folha que acompanha uma peça: do desenho da folha para o espaço da própria peça. */
interface Leaf { r: R; rel: Mat }

/** Medidas da união em repouso, no espaço da base. Não dependem do ângulo: ficam em cache enquanto o desenho não mudar. */
interface Rest { a: V; T: number; L: number; B: number; hi: number; like: number; why: FlexWhy; /** união presa: alcance disponível em torno da junta */ reach?: number; cap?: number }
export type FlexWhy = '' | 'off' | 'child' | 'base' | 'over' | 'none';

/** Dobra pronta a aplicar neste quadro. */
export interface FlexFit {
  /** junta */ J: V; /** direção do membro em repouso, da base para a ponta */ a: V;
  /** meio comprimento da zona */ h: number; /** meia largura do membro */ T: number; /** comprimento da peça para lá da junta */ L: number;
  /** raio do eixo na curva */ rho: number;
  /** união presa: dentro de r1 as duas peças ficam coladas; para lá de r2 nada se deforma; q = achatamento por dentro */ pin?: { r1: number; r2: number; q: number };
  /** rotação em relação ao desenho, em graus (−180…180) */ delta: number; /** o mesmo, em radianos */ tau: number; /** quanto já voltou a rígida (0…1), depois de FLEX_MAX_ANGLE */ fade: number;
}

const bentPaths = (r: R, paths: Paths) => (r.skin && r.def ? r.def : paths(r));
/** O desenho que se move com a peça sem ser outra parte da figura: ela própria e o que lhe estiver colado. */
function leavesOf(c: R, can: Can): Leaf[] {
  const out: Leaf[] = [], walk = (r: R, rel: Mat, n: number) => { if (!r.o.visible || n > 40) return; if (can(r.o.type)) out.push({ r, rel }); for (const k of r.kids) if (!k.o.d.joint) walk(k, mul(rel, k.lm), n + 1); };
  walk(c, I, 0); return out;
}
/** Pontos espaçados por igual ao longo dos contornos, já no espaço pedido, com a meia espessura do traço. */
function sample(l: Leaf[], base: Mat, paths: Paths, out: V[]): number {
  let half = 0;
  for (const { r, rel } of l) {
    const m = mul(base, rel); half = Math.max(half, ((r.p.strokeWidth || 0) / 2) * Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])));
    for (const pd of bentPaths(r, paths)) {
      const f = flatten(pd, 7); if (f.length < 2) continue;
      let len = 0; for (let i = 1; i < f.length; i++) len += Math.hypot(f[i][0] - f[i - 1][0], f[i][1] - f[i - 1][1]);
      const step = Math.max(len / 80, 1e-9);
      for (let i = 1; i < f.length; i++) { const p = f[i - 1], q = f[i], k = Math.min(60, Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / step))); for (let j = 0; j < k; j++) out.push(ap(m, p[0] + ((q[0] - p[0]) * j) / k, p[1] + ((q[1] - p[1]) * j) / k)); }
    }
  }
  return half;
}
const centre = (p: V[], J: V): V => { let x = 0, y = 0; for (const q of p) { x += q[0] - J[0]; y += q[1] - J[1]; } return [x / p.length, y / p.length]; };
/** Perfil de uma peça vista da junta, ao longo de uma direção: alcance para a frente e para trás, e meia largura perto da junta. */
function profile(p: V[], J: V, u: V, extra: number) {
  let f = 0, b = 0, w0 = 0, w1 = 0; const st: V[] = p.map((q) => { const x = q[0] - J[0], y = q[1] - J[1], s = x * u[0] + y * u[1], t = -x * u[1] + y * u[0]; if (s > f) f = s; if (-s > b) b = -s; if (t < w0) w0 = t; if (t > w1) w1 = t; return [s, t]; });
  const reach = Math.max((w1 - w0) * 0.5, (f + b) * 0.12); let T = 0; for (const [s, t] of st) if (Math.abs(s) <= reach) T = Math.max(T, Math.abs(t));
  return { f, b, T: (T || Math.max(-w0, w1)) + extra };
}

/** Chave barata do que influencia as medidas: enquanto for igual, não se volta a medir. */
const ids = new WeakMap<object, number>(); let serial = 0;
const idOf = (o: object) => { let n = ids.get(o); if (!n) ids.set(o, (n = ++serial)); return n; };
const shapeKey = (r: R) => { const p = r.p, j = r.skin && r.def ? r.skin.map((b) => b.m.join()).join(';') : ''; return `${r.o.type}:${r.o.type === 'path' ? idOf(p.shape ?? r.o.d.path) : [p.w, p.h, p.r, p.rx, p.ry, p.radius, p.sides, p.points, p.inner].join()}:${r.o.d.sub ? idOf(r.o.d.sub) : ''}:${p.strokeWidth || 0}:${j}`; };
const placeKey = (r: R) => { const p = r.p; return `${p.x},${p.y},${p.px || 0},${p.py || 0},${p.scaleX},${p.scaleY},${p.skewX || 0}`; };
const cache = new Map<string, { key: string; rest: Rest }>();

const noRest = (why: FlexWhy): Rest => ({ a: [0, 1], T: 0, L: 0, B: 0, hi: 0, like: 0, why });
/** Medidas da união presa (peças que não são dois membros). */
function measurePin(c: R, P: R | undefined, paths: Paths, can: Can, lv: Leaf[]): Rest {
  if (!P || !P.o.visible || P.skin) return noRest('base');
  const under = leavesOf(P, can), J: V = [c.p.x || 0, c.p.y || 0], still = localMat({ ...c.p, rotation: Number(c.o.d.joint.r0) || 0 }), pc: V[] = [], pp: V[] = [];
  sample(lv, still, paths, pc); sample(under, I, paths, pp); if (pc.length < 4 || pp.length < 4) return noRest('none');
  const g = centre(pc, J), lg = Math.hypot(...g); let far = 0, big = 0; for (const q of pc) far = Math.max(far, Math.hypot(q[0] - J[0], q[1] - J[1])); for (const q of pp) big = Math.max(big, Math.hypot(q[0] - J[0], q[1] - J[1]));
  if (!(far > 1e-6) || !(big > 1e-6) || lg < far * 0.24) return noRest('child');
  // Peça ao lado da base (braço junto ao tronco): a base estende-se no mesmo sentido e seria arrastada com ela.
  const gp = centre(pp, J), lp = Math.hypot(...gp); if (lp > big * 0.12 && (g[0] * gp[0] + g[1] * gp[1]) / (lg * lp) > 0.2) return noRest('over');
  // Peça pousada por cima da base: inclinar a união arrastava o desenho da base atrás dela.
  const shapes: V[][] = []; for (const { r, rel } of under) for (const pd of bentPaths(r, paths)) if (pd.closed) shapes.push((flatten(pd, 4) as V[]).map(([x, y]) => ap(rel, x, y) as V));
  let inside = 0; for (const q of pc) if (shapes.some((s) => pointInPoly(q, s))) inside++;
  if (inside > pc.length * 0.6) return noRest('over');
  const reach = Math.min(far, big); let cap = Infinity;
  // As outras juntas destas peças ficam fora da zona: o que lá está preso não se deforma com elas.
  const near = (d: number) => { if (d > reach * 0.15) cap = Math.min(cap, d * 0.9); };
  for (const k of c.kids) if (k.o.d.joint) { const q = ap(still, k.p.x || 0, k.p.y || 0); near(Math.hypot(q[0] - J[0], q[1] - J[1])); }
  for (const k of P.kids) if (k !== c && k.o.d.joint) near(Math.hypot((k.p.x || 0) - J[0], (k.p.y || 0) - J[1]));
  return { a: [g[0] / lg, g[1] / lg], T: reach * 0.2, L: far, B: big, hi: 0, like: 1, why: '', reach, cap };
}
function measure(c: R, P: R | undefined, paths: Paths, can: Can, lv: Leaf[]): Rest {
  const limb = measureLimb(c, P, paths, can, lv);
  return limb.why === '' || limb.why === 'none' ? limb : measurePin(c, P, paths, can, lv);
}
function measureLimb(c: R, P: R | undefined, paths: Paths, can: Can, lv: Leaf[]): Rest {
  const none = noRest;
  if (!P || !P.o.visible || P.skin) return none('base');
  const under = can(P.o.type) ? [{ r: P, rel: I }] : leavesOf(P, can); // uma base em grupo mede-se pelo que tem dentro
  const J: V = [c.p.x || 0, c.p.y || 0], still = localMat({ ...c.p, rotation: Number(c.o.d.joint.r0) || 0 }), pc: V[] = [], pp: V[] = [];
  const hc = sample(lv, still, paths, pc), hp = sample(under, I, paths, pp); if (pc.length < 4 || pp.length < 4) return none('none');
  const gc = centre(pc, J), gp = centre(pp, J), lc = Math.hypot(...gc), lp = Math.hypot(...gp);
  let far = 0, big = 0; for (const q of pc) far = Math.max(far, Math.hypot(q[0] - J[0], q[1] - J[1])); for (const q of pp) big = Math.max(big, Math.hypot(q[0] - J[0], q[1] - J[1]));
  // Junta a meio da peça (uma roda, uma trave): não há ponta para dobrar.
  if (!(far > 1e-6) || lc < far * 0.24) return none('child'); if (!(big > 1e-6) || lp < big * 0.24) return none('base');
  const u: V = [gc[0] / lc, gc[1] / lc], v: V = [-gp[0] / lp, -gp[1] / lp], cos = u[0] * v[0] + u[1] * v[1]; if (cos < -0.2) return none('over');
  const A = profile(pc, J, u, hc), B = profile(pp, J, v, hp), T = Math.max(A.T, B.T), wide = T / Math.max(1e-6, Math.min(A.T, B.T));
  // Quão «membro» é cada peça: comprida para lá da junta, e a base a acabar pouco depois dela.
  const child = smooth((A.f / (2 * A.T) - 1.1) / 0.4), base = smooth((B.b / (2 * B.T) - 1.1) / 0.4) * (1 - smooth((B.f / B.T - 1.7) / 0.8)), even = 1 - smooth((wide - 1.7) / 0.5), n = Math.hypot(u[0] + v[0], u[1] + v[1]) || 1;
  if (child < 0.02) return none('child'); if (base < 0.02) return none('base'); if (even < 0.02) return none('base');
  const a: V = [(u[0] + v[0]) / n, (u[1] + v[1]) / n]; let hi = Math.min(A.f, B.b) * 0.42;
  // As outras partes presas a estas peças (a mão no antebraço, o ombro do braço) ficam fora da zona.
  for (const k of c.kids) if (k.o.d.joint) { const q = ap(still, k.p.x || 0, k.p.y || 0); hi = Math.min(hi, Math.hypot(q[0] - J[0], q[1] - J[1]) * 0.8); }
  for (const k of P.kids) if (k !== c && k.o.d.joint) { const d = Math.hypot((k.p.x || 0) - J[0], (k.p.y || 0) - J[1]); if (d > T * 0.5) hi = Math.min(hi, d * 0.8); }
  return { a, T, L: A.f, B: B.b, hi, like: child * base * even, why: '' };
}
function restOf(c: R, P: R | undefined, paths: Paths, can: Can, lv: Leaf[]): Rest {
  const under = P ? leavesOf(P, can).map((l) => shapeKey(l.r) + l.rel.join()).join('|') : '';
  const key = `${under}|${placeKey(c)}|${c.o.d.joint.r0 || 0}|${lv.map((l) => shapeKey(l.r) + l.rel.join()).join('|')}|${P ? P.o.id + shapeKey(P) + P.o.visible + !!P.skin + P.kids.map((k) => (k.o.d.joint ? `${k.o.id}${k.p.x},${k.p.y}` : '')).join() : ''}|${c.kids.map((k) => (k.o.d.joint ? `${k.p.x},${k.p.y}` : '')).join()}`;
  const hit = cache.get(c.o.id); if (hit?.key === key) return hit.rest;
  const rest = measure(c, P, paths, can, lv); if (cache.size > 600) cache.clear(); cache.set(c.o.id, { key, rest }); return rest;
}

/** Dobra de uma união neste quadro, ou `null` se as peças girarem rigidamente. */
export function flexFit(c: R, P: R | undefined, paths: Paths, can: Can, lv = leavesOf(c, can)): FlexFit | null {
  return flexOf(c.o) > 0 && lv.length ? fitOf(c, restOf(c, P, paths, can, lv)) : null;
}
function fitOf(c: R, q: Rest): FlexFit | null {
  const e = flexOf(c.o); if (q.why || !(q.reach || q.hi > 0)) return null;
  const delta = norm180((c.p.rotation || 0) - (Number(c.o.d.joint.r0) || 0)), x = Math.abs(delta), tau = delta * RAD, fade = smooth((x - FLEX_MAX_ANGLE) / FADE); if (fade >= 1) return null;
  if (q.reach) {
    const r2 = Math.min(q.reach * (0.32 + 0.24 * e), q.cap!), r1 = r2 * 0.45; if (!(r2 > 1e-3)) return null;
    return { J: [c.p.x || 0, c.p.y || 0], a: q.a, h: r2, T: q.T, L: q.L, rho: 0, delta, tau, fade, pin: { r1, r2, q: (0.12 + 0.1 * e) * Math.sin(Math.min(x, FLEX_MAX_ANGLE) * RAD / 2) * (1 - fade) } };
  }
  const k = Math.tan(Math.abs(tau) / 2);
  // A zona só cresce quando o vinco de dentro precisa de espaço; nunca passa de `hi`.
  const h = Math.min(q.hi, Math.max(q.T * (0.9 + 1.2 * e), q.T * k * 1.03)) * q.like; if (!(h > q.T * 0.18)) return null;
  const rho = Math.min(q.T * 2.4 * e * q.like, k > 1e-6 ? (h * 0.92) / k : Infinity);
  return { J: [c.p.x || 0, c.p.y || 0], a: q.a, h, T: q.T, L: q.L, rho, delta, tau, fade };
}
/** Para a interface: a elasticidade desta união faz efeito? Se não, porquê. */
export function flexState(c: R | undefined, P: R | undefined, paths: Paths, can: Can): FlexWhy { if (!c || c.o.d.joint?.mode !== 'pin') return 'none'; const lv = leavesOf(c, can); return lv.length ? restOf(c, P, paths, can, lv).why : 'child'; }

/** Campo da união presa, em coordenadas polares à volta da junta (φ medido a partir do eixo da peça presa). A direção de cada
 *  ponto roda uma fração `w` do ângulo: 1 do lado da peça, 0 do lado da base, contínua entre os dois. Como o ângulo de saída
 *  cresce sempre com o de entrada, o contorno não pode dobrar sobre si mesmo. */
function pinField(f: FlexFit, base: boolean) {
  const { J, a, tau, fade } = f, { r1, r2, q } = f.pin!, axis = Math.atan2(a[1], a[0]), side = Math.sign(tau);
  // Cosseno (suave) até 90°; para ângulos maiores aproxima-se de uma rampa direita, que achata sem cruzar.
  const m = 1 - 0.75 * smooth((Math.abs(tau) / RAD - 90) / 45);
  const fall = (r: number) => 1 - smooth((r - r1) / (r2 - r1));
  const wrap = (v: number) => v - 2 * Math.PI * Math.round(v / (2 * Math.PI));
  const weight = (r: number, phi: number) => {
    const w = m * (1 + Math.cos(phi)) / 2 + (1 - m) * (1 - Math.abs(phi) / Math.PI), k = fall(r), mine = base ? w * k : 1 - (1 - w) * k;
    return mine + ((base ? 0 : 1) - mine) * fade;
  };
  const squash = (r: number, phi: number) => { const s = Math.max(0, Math.sin(phi * side)); return 1 - q * s * s * fall(r); };
  const polar = (x: number, y: number): [number, number] => [Math.hypot(x - J[0], y - J[1]), wrap(Math.atan2(y - J[1], x - J[0]) - axis)];
  const at = (r: number, angle: number): V => [J[0] + r * Math.cos(axis + angle), J[1] + r * Math.sin(axis + angle)];
  return {
    bend: (x: number, y: number): V => { const [r, phi] = polar(x, y); return r < 1e-9 ? [x, y] : at(r * squash(r, phi), phi + tau * weight(r, phi)); },
    unbend: (x: number, y: number): V => {
      const [R, Phi] = polar(x, y); if (R < 1e-9) return [x, y]; let r = R, phi = 0;
      for (let step = 0; step < 24; step++) {
        const from = -Math.PI + tau * weight(r, -Math.PI), goal = from + ((((Phi - from) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI));
        let lo = -Math.PI, hi = Math.PI; for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (mid + tau * weight(r, mid) < goal) lo = mid; else hi = mid; }
        phi = (lo + hi) / 2; const next = R / squash(r, phi); if (Math.abs(next - r) < 1e-7) break; r = next;
      }
      return at(r, phi);
    },
  };
}

/** Campo da dobra, no espaço da base: recebe o ponto do desenho em repouso e devolve-o dobrado. */
export function bendAt(f: FlexFit): (x: number, y: number) => V {
  const { J, a, h, rho, tau } = f, c = a[0], q = a[1], cd = Math.cos(tau), sd = Math.sin(tau), w = Math.abs(tau), side = Math.sign(tau), k = Math.tan(w / 2), zc = Math.min(rho * k, h);
  return (x, y) => {
    const X = x - J[0], Y = y - J[1], s = X * c + Y * q, t = -X * q + Y * c; let S: number, N: number;
    if (s <= -h) return [x, y];
    if (s >= h) { S = s * cd - t * sd; N = s * sd + t * cd; }
    else {
      const ti = t * side, r = Math.max(rho - ti, 0), Z = Math.min(r > 0 ? zc : ti * k, h), arc = r * w, run = h - Z, at = ((s + h) / (2 * h)) * (2 * run + arc);
      if (at <= run) { S = -h + at; N = t; }
      else if (at >= run + arc) { const v = at - run - arc + Z; S = v * cd - t * sd; N = v * sd + t * cd; }
      else { const g = ((at - run) / r) * side, sg = Math.sin(g), cg = Math.cos(g); S = -zc + side * r * sg; N = side * (rho - r * cg); } // arcos concêntricos: a distância ao eixo mantém-se
      if (Z >= h && r <= 0) { const p = (s + h) / (2 * h), ex = h * cd - t * sd, ey = h * sd + t * cd; S = -h + (ex + h) * p; N = t + (ey - t) * p; } // vinco para lá da zona: liga as duas bordas a direito
    }
    return [J[0] + S * c - N * q, J[1] + S * q + N * c];
  };
}

/** O caminho de volta, exato: do sítio onde um ponto se vê para onde ele está no desenho em repouso. */
export function unbendAt(f: FlexFit): (x: number, y: number) => V {
  const { J, a, h, rho, tau } = f, c = a[0], q = a[1], cd = Math.cos(tau), sd = Math.sin(tau), w = Math.abs(tau), side = Math.sign(tau), k = Math.tan(w / 2), zc = Math.min(rho * k, h);
  const lay = (t: number) => { const ti = t * side, r = Math.max(rho - ti, 0), Z = Math.min(r > 0 ? zc : ti * k, h), arc = r * w, run = h - Z; return { Z, run, arc, all: 2 * run + arc || 1e-9 }; };
  return (x, y) => {
    const X = x - J[0], Y = y - J[1], S = X * c + Y * q, N = -X * q + Y * c; let s: number, t: number, at = Math.atan2(S + zc, rho - side * N) - w / 2; if (at <= -Math.PI) at += 2 * Math.PI;
    // À volta do centro da curva: o arco; de um lado da bissetriz, a base; do outro, a peça presa.
    if (Math.abs(at) <= w / 2) { const r = Math.hypot(S + zc, rho - side * N); t = side * (rho - r); const l = lay(t); s = ((l.run + r * (at + w / 2)) / l.all) * 2 * h - h; }
    else if (at < 0) { t = N; const l = lay(t); s = S <= -h ? S : (Math.min(S + h, l.run) / l.all) * 2 * h - h; }
    else { const U = S * cd + N * sd; t = -S * sd + N * cd; const l = lay(t); s = U >= h ? U : ((l.run + l.arc + Math.max(0, U - l.Z)) / l.all) * 2 * h - h; }
    return [J[0] + s * c - t * q, J[1] + s * q + t * c];
  };
}

/** Deformação de uma folha, no espaço do próprio desenho. `soft`: este troço entra na zona? */
export interface Warp { at: (x: number, y: number) => V; /** inverso de `at` (exato enquanto `fade` for 0) */ back: (x: number, y: number) => V; fade: number; soft: (c: number[]) => boolean; step: number; tol: number }
function pinWarp(f: FlexFit, rest: Mat, posed: Mat, base: boolean): Warp {
  const F = pinField(f, base), back = inv(posed), draw = inv(rest), { J } = f, { r2 } = f.pin!, scale = Math.sqrt(Math.abs(rest[0] * rest[3] - rest[1] * rest[2])) || 1;
  return {
    fade: 0, step: r2 / 14 / scale, tol: Math.max(0.05, r2 * 0.003) / scale,
    back: (x, y) => { const p = ap(posed, x, y), q = F.unbend(p[0], p[1]); return ap(draw, q[0], q[1]); },
    // Fora do círculo r2 os nós saem exatamente como entraram: a base fica parada e a peça presa gira sem se deformar.
    at: (x, y) => { const p = ap(rest, x, y); if (Math.hypot(p[0] - J[0], p[1] - J[1]) >= r2) return [x, y]; const g = F.bend(p[0], p[1]); return ap(back, g[0], g[1]); },
    soft: (c) => { let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (let i = 0; i < 8; i += 2) { const p = ap(rest, c[i], c[i + 1]); x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); } return Math.hypot(Math.max(0, x0 - J[0], J[0] - x1), Math.max(0, y0 - J[1], J[1] - y1)) < r2; },
  };
}
function warpOf(f: FlexFit, rest: Mat, posed: Mat, base: boolean): Warp {
  if (f.pin) return pinWarp(f, rest, posed, base);
  const F = bendAt(f), G = unbendAt(f), back = inv(posed), draw = inv(rest), { J, a, h } = f, plain = rest === I && posed === I, side = base ? 1 : -1, scale = Math.sqrt(Math.abs(rest[0] * rest[3] - rest[1] * rest[2])) || 1;
  const along = (x: number, y: number) => { const p = plain ? [x, y] : ap(rest, x, y); return (p[0] - J[0]) * a[0] + (p[1] - J[1]) * a[1]; };
  return {
    fade: f.fade, back: (x, y) => { const p = ap(posed, x, y), q = G(p[0], p[1]); return ap(draw, q[0], q[1]); },
    step: (h / 2.5) / scale, tol: Math.max(0.05, f.T * 0.006) / scale,
    // Base: até −h não mexe. Peça presa: a partir de +h não mexe. Os nós de fora da zona saem exatamente como entraram.
    at: (x, y) => { const s = along(x, y); if (side > 0 ? s <= -h : s >= h) return [x, y]; let q: V; if (plain) q = F(x, y); else { const p = ap(rest, x, y), g = F(p[0], p[1]); q = ap(back, g[0], g[1]); } return f.fade ? [q[0] + (x - q[0]) * f.fade, q[1] + (y - q[1]) * f.fade] : q; },
    soft: (c) => { let lo = Infinity, hi = -Infinity; for (let i = 0; i < 8; i += 2) { const s = along(c[i], c[i + 1]); if (s < lo) lo = s; if (s > hi) hi = s; } return side > 0 ? hi > -h : lo < h; },
  };
}

const halves = (c: number[]): [number[], number[]] => {
  const m = (a: number, b: number) => (a + b) / 2, q0x = m(c[0], c[2]), q0y = m(c[1], c[3]), q1x = m(c[2], c[4]), q1y = m(c[3], c[5]), q2x = m(c[4], c[6]), q2y = m(c[5], c[7]), r0x = m(q0x, q1x), r0y = m(q0y, q1y), r1x = m(q1x, q2x), r1y = m(q1y, q2y), sx = m(r0x, r1x), sy = m(r0y, r1y);
  return [[c[0], c[1], q0x, q0y, r0x, r0y, sx, sy], [sx, sy, r1x, r1y, q2x, q2y, c[6], c[7]]];
};
const point = (c: number[], t: number): V => { const u = 1 - t, a = u * u * u, b = 3 * u * u * t, d = 3 * u * t * t, e = t * t * t; return [a * c[0] + b * c[2] + d * c[4] + e * c[6], a * c[1] + b * c[3] + d * c[5] + e * c[7]]; };
export type Span = [number, number];
/** Passa um contorno pelo campo. Só a zona da junta ganha nós, e só os precisos para a curva sair limpa.
 *  `spans` diz a que troço do caminho original pertence cada pedaço (para editar nós sobre a forma dobrada). */
export function warpPath(pd: PathData, w: Warp, from?: Span[]): { pd: PathData; spans: Span[] } {
  const n = pd.n, N = n.length, cnt = pd.closed ? N : N - 1, out: { c: number[]; line: boolean; g: number; e: number }[] = []; if (N < 2) return { pd, spans: from ?? [] };
  const bent = (c: number[]): number[] => {
    const e = 1e-3, p0 = w.at(c[0], c[1]), p3 = w.at(c[6], c[7]), a = point(c, e), b = point(c, 1 - e), qa = w.at(a[0], a[1]), qb = w.at(b[0], b[1]), k = 1 / (3 * e);
    return [p0[0], p0[1], p0[0] + (qa[0] - p0[0]) * k, p0[1] + (qa[1] - p0[1]) * k, p3[0] + (qb[0] - p3[0]) * k, p3[1] + (qb[1] - p3[1]) * k, p3[0], p3[1]];
  };
  const cut = (c: number[], line: boolean, g: number, e: number, depth: number) => {
    if (!w.soft(c)) { out.push({ c, line, g, e }); return; }
    const len = Math.hypot(c[2] - c[0], c[3] - c[1]) + Math.hypot(c[4] - c[2], c[5] - c[3]) + Math.hypot(c[6] - c[4], c[7] - c[5]); let q: number[] | null = null;
    if (depth >= 8 || len <= w.step) { q = bent(c); if (depth < 8) for (const t of [0.25, 0.5, 0.75]) { const p = point(c, t), a = w.at(p[0], p[1]), b = point(q, t); if (Math.hypot(a[0] - b[0], a[1] - b[1]) > w.tol) { q = null; break; } } }
    if (q) { out.push({ c: q, line: false, g, e }); return; }
    const [a, b] = halves(c), m = (g + e) / 2; cut(a, line, g, m, depth + 1); cut(b, line, m, e, depth + 1);
  };
  for (let i = 0; i < cnt; i++) {
    const a = n[i], b = n[(i + 1) % N], line = !a.ox && !a.oy && !b.ix && !b.iy, [g, e] = from ? from[i] : [i, i + 1];
    cut(line ? [a.x, a.y, a.x + (b.x - a.x) / 3, a.y + (b.y - a.y) / 3, b.x - (b.x - a.x) / 3, b.y - (b.y - a.y) / 3, b.x, b.y] : [a.x, a.y, a.x + a.ox, a.y + a.oy, b.x + b.ix, b.y + b.iy, b.x, b.y], line, g, e, 0);
  }
  const M = out.length, nodes: PNode[] = [], hand = (p: (typeof out)[0] | null, i: 2 | 4, o: 0 | 6): V => (!p || p.line ? [0, 0] : [p.c[i] - p.c[o], p.c[i + 1] - p.c[o + 1]]);
  for (let k = 0; k < M; k++) { const cur = out[k], prev = k ? out[k - 1] : pd.closed ? out[M - 1] : null, i = hand(prev, 4, 6), o = hand(cur, 2, 0); nodes.push({ x: cur.c[0], y: cur.c[1], ix: i[0], iy: i[1], ox: o[0], oy: o[1], t: 'c' }); }
  if (!pd.closed && M) { const l = out[M - 1], i = hand(l, 4, 6); nodes.push({ x: l.c[6], y: l.c[7], ix: i[0], iy: i[1], ox: 0, oy: 0, t: 'c' }); }
  return { pd: { n: nodes, closed: pd.closed }, spans: out.map((q): Span => [q.g, q.e]) };
}

const never = (m: Mat) => m[0] === 1 && !m[1] && !m[2] && m[3] === 1 && !m[4] && !m[5];
/** Aplica as uniões elásticas do quadro: marca as peças (`flex`), guarda os contornos em `def` e o campo em `warps`. */
export function flexJoins(byId: Map<string, R>, paths: Paths, can: Can) {
  const jobs: { r: R; w: Warp; base: boolean }[] = [];
  for (const c of byId.values()) {
    if (c.o.d.joint?.mode !== 'pin' || !(flexOf(c.o) > 0) || !c.o.parent) continue;
    const P = byId.get(c.o.parent); if (!P) continue; const lv = leavesOf(c, can); if (!lv.length) continue;
    const q = restOf(c, P, paths, can, lv); if (q.why) continue; // gira rígida em qualquer ângulo: nem entra na conta
    const f = fitOf(c, q);
    for (const l of lv) l.r.flex = true; const under = leavesOf(P, can); for (const l of under) l.r.flex = true;
    if (!f || Math.abs(f.tau) < 1e-5) continue;
    const still = localMat({ ...c.p, rotation: Number(c.o.d.joint.r0) || 0 });
    for (const l of under) jobs.push({ r: l.r, w: warpOf(f, never(l.rel) ? I : l.rel, never(l.rel) ? I : l.rel, true), base: true });
    for (const l of lv) jobs.push({ r: l.r, w: warpOf(f, mul(still, l.rel), mul(c.lm, l.rel), false), base: false });
  }
  if (!jobs.length) return; jobs.sort((a, b) => Number(b.base) - Number(a.base));
  const done = new Map<R, PathData[]>();
  for (const { r, w } of jobs) { done.set(r, (done.get(r) ?? bentPaths(r, paths)).map((pd) => warpPath(pd, w).pd)); (r.warps ??= []).push(w); }
  for (const [r, def] of done) r.def = def;
}
