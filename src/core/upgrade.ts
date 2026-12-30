// Do rig antigo (ossos, controladores e IK) para as juntas.
//
// Cada osso passa a ser uma peça unida à anterior, no mesmo ponto e com as mesmas chaves: o desenho é igual em todos os
// quadros. Uma IK ligada não existe nas juntas; o movimento que ela calculava é gravado em chaves de rotação.
// Os personagens novos nascem por aqui e os projetos antigos só mudam quando o utilizador pede.
import type { Key, Obj, Shot } from './types';
import { defaultP, descendants, evalShot } from '../engine/scene';
import { objOf } from './ops';

const isOld = (o: Obj) => o.type === 'bone' && !o.d.joint;
/** Camada mais alta da figura a que pertence `id`. */
export function topOf(sh: Shot, id?: string | null): Obj | null { let o = id ? objOf(sh, id) : undefined, n = 0; while (o?.parent && n++ < 500) { const p = objOf(sh, o.parent); if (!p) break; if (o.d.character) break; o = p; } return o ?? null; }
/** Ossos antigos da figura de `id`, ou do plano inteiro. */
export function oldBones(sh: Shot, id?: string | null): Obj[] {
  const top = id ? topOf(sh, id) : null; if (id && !top) return [];
  return (top ? [top, ...descendants(sh, top.id)] : sh.objects).filter(isOld);
}

/** Menos chaves para a mesma curva: só ficam os quadros que uma reta entre vizinhos não reproduz. */
function thin(v: number[], tol = 0.05): Key[] {
  const keep = new Set([0, v.length - 1]), stack: [number, number][] = [[0, v.length - 1]];
  while (stack.length) { const [a, b] = stack.pop()!; let worst = tol, at = -1; for (let i = a + 1; i < b; i++) { const d = Math.abs(v[i] - (v[a] + ((v[b] - v[a]) * (i - a)) / (b - a))); if (d > worst) { worst = d; at = i; } } if (at > 0) { keep.add(at); stack.push([a, at], [at, b]); } }
  return [...keep].sort((a, b) => a - b).map((f) => ({ f, v: +v[f].toFixed(3), i: 'linear' as const }));
}

export interface Upgrade { /** ossos convertidos */ parts: number; /** membros cuja IK virou chaves */ baked: string[]; /** controladores retirados */ ctrls: number }
export function upgradeRig(sh: Shot, fps: number, id?: string | null): Upgrade {
  const bones = oldBones(sh, id), set = new Set(bones.map((b) => b.id)), out: Upgrade = { parts: bones.length, baked: [], ctrls: 0 }; if (!bones.length) return out;
  const mine = sh.ik.filter((c) => set.has(c.upper) && set.has(c.lower)), live = mine.filter((c) => c.on);
  if (live.length) {
    const evs = Array.from({ length: Math.max(1, sh.dur) }, (_, f) => evalShot(sh, f, fps));
    for (const c of live) {
      out.baked.push(c.name);
      for (const bone of [c.upper, c.lower]) {
        const v = evs.map((e) => e.byId.get(bone)!.p.rotation as number); for (let i = 1; i < v.length; i++) while (Math.abs(v[i] - v[i - 1]) > 180) v[i] += v[i] < v[i - 1] ? 360 : -360; // sem saltos de volta inteira
        const o = objOf(sh, bone)!, row = (sh.tracks[bone] ??= {}); delete row.rotation;
        if (v.every((x) => Math.abs(x - v[0]) < 1e-3)) o.p.rotation = v[0]; else row.rotation = { k: thin(v) };
        if (!Object.keys(row).length) delete sh.tracks[bone];
      }
    }
  }
  sh.ik = sh.ik.filter((c) => !mine.includes(c));
  const wanted = new Set(sh.ik.map((c) => c.target)), idle = new Set(mine.map((c) => c.target).filter((t) => !wanted.has(t) && !sh.objects.some((o) => o.parent === t || o.d.follow === t)));
  out.ctrls = idle.size; if (idle.size) { for (const t of idle) delete sh.tracks[t]; sh.objects.splice(0, sh.objects.length, ...sh.objects.filter((o) => !idle.has(o.id))); }
  for (const b of bones) {
    const p = b.parent ? objOf(sh, b.parent) : undefined, held = !!p && (set.has(p.id) || !!p.d.character);
    b.type = 'group'; b.p = { ...defaultP('group'), ...b.p }; delete b.d.len; if (held) b.d.joint = { mode: 'pin', r0: b.p.rotation || 0 };
  }
  return out;
}
/** Marca grupos já articulados à mão como peças unidas: passam a girar nas ferramentas de rig. Não muda desenho nem chaves. */
export const pinGroups = (...os: (Obj | undefined | null)[]) => { for (const o of os) if (o?.parent && !o.d.joint) o.d.joint = { mode: 'pin', r0: o.p.rotation || 0 }; };
