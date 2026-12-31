// O passo do personagem manda no chão: diz ao cenário quanto o corpo avança em cada quadro, com arranques, paragens e corridas
// incluídos. Trechos que já deslocam o personagem pelo palco não contam: aí quem se mexe é ele, não o cenário.
import { setGround } from '../engine/live';
import type { Obj, Shot } from '../core/types';
import { fixRecipe, viewByIndex, VIEWS } from './model';
import { actionDef, ground, plan } from './motion';

const memo = new WeakMap<object, Map<string, (f: number) => number>>();
export function groundOf(root: Obj, fps: number): ((f: number) => number) | null {
  const lab = root.d.lab; if (!lab) return null; const view = viewByIndex(Math.round(root.p.view || 0)), k = root.p.scaleX ?? 1, key = `${fps}|${view}|${k}`; let m = memo.get(lab); if (!m) memo.set(lab, (m = new Map())); const hit = m.get(key); if (hit) return hit;
  const r = fixRecipe(lab), all = ground(r, view, fps), own = r.clips.some((c) => c.travel) ? ground(r, view, fps, true) : null, g = own ? (f: number) => (all(f) - own(f)) * k : (f: number) => all(f) * k; if (m.size > 8) m.clear(); m.set(key, g); return g;
}
setGround(groundOf);
/** Personagens do plano que andam ou correm sem sair do lugar, e se o ângulo em que estão mostra esse andar. */
export function walkersOf(sh: Shot): { o: Obj; turned: boolean }[] { return sh.objects.filter((o) => o.d.lab && (o.d.lab.clips ?? []).some((c: any) => !c.travel && !!actionDef(c.action).advance)).map((o) => ({ o, turned: Math.abs(Math.sin((VIEWS[viewByIndex(Math.round(o.p.view || 0))].psi * Math.PI) / 180)) > 0.2 })); }
/** Quadros de um ciclo completo do andar principal, para o plano poder acabar no mesmo passo em que começou. */
export function strideFrames(o: Obj, fps: number): number { const r = fixRecipe(o.d.lab), p = plan(r, fps); if (p.loop) return p.total; const s = [...p.segs].reverse().find((q) => q.a.advance); return s ? s.dur : fps; }
