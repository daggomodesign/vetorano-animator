// RC9 — As cordas da Marionete saem do botão. Ao ligar, cada linha nasce no botão que foi tocado e estende-se até à
// parte dela; as que ficam ligadas a um card (ou à régua) levam depois a outra ponta até ele, e as restantes recolhem-se
// para dentro da peça. Ao desligar, o filme corre ao contrário e as linhas voltam para o botão.
//
// É só um efeito de ecrã, desenhado por cima do palco em píxeis: não entra na cena, na reprodução nem nas exportações.
// Com «reduzir movimento» ligado no sistema, não há animação nenhuma.
import { useEffect, useLayoutEffect, useRef } from 'react';

export interface ReelLine { id: string; /** onde prende no desenho, em píxeis do palco */ a: [number, number]; /** de onde sai a corda definitiva, se a houver */ s: [number, number] | null; /** fica à vista depois da animação */ keep: boolean }
type P = [number, number];

const TOGGLES = '.puppetDock .puppetSwitch,.pupBar .puppetSwitch,.puppetBtn,[data-puppet-toggle]';
// Que botão foi tocado: é dele que as linhas saem e é para ele que voltam.
let last: { x: number; y: number; t: number } | null = null;
if (typeof document !== 'undefined') document.addEventListener('pointerdown', (e) => {
  const b = (e.target as Element | null)?.closest?.(TOGGLES); if (!b) return; const r = b.getBoundingClientRect(); last = { x: r.left + r.width / 2, y: r.top + r.height / 2, t: performance.now() };
}, true);

function origin(box: DOMRect): P {
  const all = [...document.querySelectorAll<HTMLElement>(TOGGLES)].map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0).map((r): P => [r.left + r.width / 2, r.top + r.height / 2]);
  const near = last && performance.now() - last.t < 1500 ? last : null, far = (p: P) => (near ? Math.hypot(p[0] - near.x, p[1] - near.y) : 0);
  const p: P | null = all.length ? all.reduce((a, b) => (far(a) <= far(b) ? a : b)) : near ? [near.x, near.y] : null;
  return p ? [p[0] - box.left, p[1] - box.top] : [28, 28];
}

const T1 = 380, GAP = 50, T2 = 240;
const sat = (x: number) => Math.max(0, Math.min(1, x)), out3 = (x: number) => 1 - (1 - x) ** 3, inOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
const mix = (a: P, b: P, k: number): P => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
/** A mesma barriga das cordas dos cards: pesa um pouco, como um fio. */
function curve(p: P, q: P) {
  const dx = q[0] - p[0], dy = q[1] - p[1], sag = Math.min(22, Math.hypot(dx, dy) * 0.14), f = (n: number) => n.toFixed(1);
  return `M${f(p[0])} ${f(p[1])}C${f(p[0] + dx * 0.35)} ${f(p[1] + dy * 0.2 + sag)} ${f(p[0] + dx * 0.72)} ${f(p[1] + dy * 0.66 + sag)} ${f(q[0])} ${f(q[1])}`;
}

export function PuppetReel({ armed, on, lines }: { /** a Marionete está ligada */ armed: boolean; /** e à vista no palco */ on: boolean; lines: React.RefObject<() => ReelLine[]> }) {
  const ref = useRef<SVGGElement>(null), was = useRef({ armed, on }), raf = useRef(0);
  const stop = () => { cancelAnimationFrame(raf.current); ref.current?.replaceChildren(); ref.current?.ownerSVGElement?.parentElement?.removeAttribute('data-reel'); };
  const play = (dir: 1 | -1) => {
    const g = ref.current, svg = g?.ownerSVGElement, stage = svg?.parentElement; if (!g || !svg || !stage) return;
    const box = svg.getBoundingClientRect(), B = origin(box), list = (lines.current?.() ?? []).map((l) => ({ ...l }));
    if (!list.length) { stop(); return; }
    // Na régua, a corda definitiva sai do card da parte escolhida.
    for (const l of list) if (l.keep && !l.s) { const c = document.querySelector(`.pupBar [data-part="${CSS.escape(l.id)}"]`)?.getBoundingClientRect(); if (c && c.width) l.s = [c.left + c.width / 2 - box.left, (c.bottom - box.top <= l.a[1] ? c.bottom : c.top) - box.top]; else l.keep = false; }
    const NS = 'http://www.w3.org/2000/svg', mk = (n: string, c: string) => { const el = document.createElementNS(NS, n); el.setAttribute('class', c); return el; };
    g.replaceChildren();
    const step = Math.min(26, 300 / list.length), total = T1 + GAP + T2 + step * (list.length - 1);
    const items = list.map((l) => { const grp = mk('g', 'reelLine'), halo = mk('path', 'pupHalo'), cord = mk('path', 'pupCord'), knot = mk('circle', 'pupKnot'); grp.setAttribute('data-reel-id', l.id); knot.setAttribute('r', '4'); grp.append(halo, cord, knot); g.append(grp); return { l, grp, halo, cord, knot }; });
    const spool = mk('circle', 'reelSpool'); spool.setAttribute('cx', B[0].toFixed(1)); spool.setAttribute('cy', B[1].toFixed(1)); g.append(spool);
    const draw = (ms: number) => {
      items.forEach(({ l, grp, halo, cord, knot }, i) => {
        const p1 = sat((ms - i * step) / T1), p2 = sat((ms - i * step - T1 - GAP) / T2);
        if (p1 <= 0) { grp.setAttribute('visibility', 'hidden'); return; } grp.removeAttribute('visibility');
        const q = mix(B, l.a, out3(p1)), e2 = inOut(p2), p = mix(B, l.keep && l.s ? l.s : l.a, e2), d = curve(p, q);
        halo.setAttribute('d', d); cord.setAttribute('d', d); knot.setAttribute('cx', q[0].toFixed(1)); knot.setAttribute('cy', q[1].toFixed(1)); grp.setAttribute('opacity', (l.keep ? 1 : 1 - e2).toFixed(3));
      });
      const k = sat(ms / (T1 + step * (items.length - 1))); spool.setAttribute('r', (3 + 5 * Math.sin(Math.PI * k)).toFixed(2)); spool.setAttribute('opacity', k >= 1 ? '0' : '0.9');
      g.setAttribute('data-progress', (ms / total).toFixed(3));
    };
    stage.setAttribute('data-reel', dir > 0 ? 'in' : 'out');
    const t0 = performance.now(), span = dir > 0 ? total : total * 0.8;
    const tick = (now: number) => { const u = Math.min(1, (now - t0) / span); draw((dir > 0 ? u : 1 - u) * total); if (u < 1) raf.current = requestAnimationFrame(tick); else stop(); };
    draw(dir > 0 ? 0 : total); raf.current = requestAnimationFrame(tick);
  };
  useLayoutEffect(() => {
    const prev = was.current; was.current = { armed, on };
    const dir = armed && on && !prev.armed ? 1 : !armed && prev.armed && prev.on ? -1 : 0; if (!dir) return;
    stop(); if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // As cordas verdadeiras esperam escondidas; dois quadros depois o palco já assentou (a régua entra e sai) e as contas batem certo.
    if (dir > 0) ref.current?.ownerSVGElement?.parentElement?.setAttribute('data-reel', 'in');
    raf.current = requestAnimationFrame(() => { raf.current = requestAnimationFrame(() => play(dir)); });
    /* eslint-disable-next-line */
  }, [armed, on]);
  useEffect(() => stop, []); // eslint-disable-line
  return <g ref={ref} className="pupStrings pupReel" data-puppet="" pointerEvents="none" aria-hidden="true" />;
}
