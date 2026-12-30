import { dropFxKey } from './textfx';
// Operações de edição sobre o projeto (funcionam sobre drafts do immer). Nenhuma depende da interface.
import type { Evald, IKC, InterpT, LibItem, Obj, ObjType, PathData, Project, Shot, Track } from './types';
import { evalTrack, setKey, sortKeys } from '../engine/anim';
import { flowPath, unflow } from '../engine/flow';
import { cloneObjects, descendants, evalProps, evalShot, isPublished, newObj, shapeToPath } from '../engine/scene';
import { I, apv, ap, decompose, inv, localMat, mul, recenterPath, transformPath, flatten } from '../engine/geom';
import { booleanOp, type BoolOp } from '../engine/boolean';
import { clone, uid } from './util';
import { worldAABB } from '../engine/bounds';
import { hostOf, isPin, linked, pinned, removeJoint, renameCopies, rigRoot } from './joints';
import { looseKids, separate, stepDepth } from './join';
import { localBox } from '../engine/bounds';
import { isDraft, original } from 'immer';

export const NON_ANIM = new Set(['px', 'py']);
export const shotOf = (p: Project, id: string): Shot => {
  for (const sc of p.scenes) for (const s of sc.shots) if (s.id === id) return s;
  return p.scenes[0].shots[0];
};
/** Num rascunho do immer, percorrer a lista criava um proxy por camada a cada movimento: procura-se no original e confirma-se. */
const byIdOf = new WeakMap<Obj[], Map<string, Obj>>();
/** Camada pelo id. Num plano congelado usa-se um índice: com quatro personagens são quase duas mil camadas. */
export const objOf = (s: Shot, id: string): Obj | undefined => {
  const src = s.objects; if (isDraft(src)) { const i = original(src)!.findIndex((o) => o.id === id), o = i < 0 ? undefined : src[i]; if (o && o.id === id) return o; }
  if (!isPublished(src)) return src.find((o) => o.id === id);
  let m = byIdOf.get(src); if (!m) { m = new Map(src.map((o: Obj) => [o.id, o])); byIdOf.set(src, m!); } return m!.get(id);
};

/** Ao remover a expressão, incorpora o deslocamento aos valores ordinários. */
export function clearTrackExpression(shot: Shot, id: string, prop: string) {
  const tr = shot.tracks[id]?.[prop];
  if (!tr) return;
  const off = Number.isFinite(tr.exprOffset) ? tr.exprOffset! : 0;
  const base: any = id === 'camera' ? shot.cam : objOf(shot, id)?.p;
  if (base && typeof base[prop] === 'number') base[prop] += off;
  for (const key of tr.k) if (typeof key.v === 'number') key.v += off;
  delete tr.expr;
  delete tr.exprOffset;
}

const inLab = (shot: Shot, id: string) => { let o = objOf(shot, id), n = 0; while (o && n++ < 500) { if (o.d.lab) return true; o = o.parent ? objOf(shot, o.parent) : undefined; } return false; };
/** `noAnim`: modo Desenho — nunca cria canais nem keyframes e preserva faixas já animadas sem alterá-las. */
const OFFS: Record<string, string> = { x: 'aX', y: 'aY', rotation: 'aR', scaleX: 'aSx', scaleY: 'aSy' };
/** O palco mostra a pose já com os ajustes por quadro; quem grava o valor visto tem de os descontar, senão somavam-se duas vezes. */
function lessOffset(shot: Shot, id: string, prop: string, value: number, frame: number): number {
  const k = OFFS[prop], o = k && objOf(shot, id); if (!o) return value; const t = shot.tracks[id]?.[k], d = Number(t?.k.length ? evalTrack(t, frame) : o.p[k]); if (!Number.isFinite(d)) return value; return /scale/.test(prop) ? value / (d || 1) : value - d;
}
export function setProp(shot: Shot, id: string, prop: string, value: any, frame: number, autoKey = false, interp: InterpT = 'easeInOut', noAnim = false): boolean {
  const camera = id === 'camera';
  const base: any = camera ? shot.cam : objOf(shot, id)?.p;
  if (!base) return false;
  if (!camera && typeof value === 'number') value = lessOffset(shot, id, prop, value, frame);
  const tr = shot.tracks[id]?.[prop];
  if (noAnim) {
    if (!NON_ANIM.has(prop) && tr && (tr.k.length > 0 || tr.expr)) return false;
    base[prop] = value;
    return true;
  }
  if (!NON_ANIM.has(prop) && (tr || autoKey)) {
    const t = ((shot.tracks[id] ??= {})[prop] ??= { k: [] });
    if (!t.k.length && !tr && frame > 0 && !camera && inLab(shot, id)) setKey(t, 0, base[prop] ?? value, interp); // primeira chave: o início fica como estava
    setKey(t, frame, value, interp);
  } else base[prop] = value;
  return true;
}
export function toggleKey(shot: Shot, id: string, prop: string, frame: number, current: any, interp: InterpT = 'easeInOut') {
  const t = (shot.tracks[id] ??= {});
  const tr = t[prop];
  if (tr?.k.some((k) => k.f === frame)) { tr.k = tr.k.filter((k) => k.f !== frame); if (!tr.k.length && !tr.expr) delete t[prop]; dropFxKey(shot, id, prop, frame); }
  else setKey((t[prop] ??= { k: [] }), frame, current, interp);
}
/** «Caminho», «Caminho 2», «Caminho 3»: nomes que se distinguem nas camadas, nas cordas da Marionete e ao unir partes. */
export function freshName(shot: Shot, base: string) { const used = new Set(shot.objects.map((o) => o.name)); if (!used.has(base)) return base; let n = 2; while (used.has(`${base} ${n}`)) n++; return `${base} ${n}`; }
export function addObj(shot: Shot, o: Obj) {
  if (o.parent) {
    const last = descendants(shot, o.parent).pop() ?? objOf(shot, o.parent);
    const idx = last ? shot.objects.indexOf(last) + 1 : shot.objects.length;
    shot.objects.splice(idx, 0, o);
  } else shot.objects.push(o);
  return o;
}
export function deleteObjs(shot: Shot, ids: string[], frame = 0, fps = 24) {
  const kill = new Set<string>(); looseKids(shot, fps, frame, ids);
  // Apagar a parte de uma forma é retirar a dobra: a forma e o que estiver preso a ela ficam.
  ids = ids.filter((id) => { const o = objOf(shot, id); if (o?.d.joint?.mode !== 'skin' || !linked(shot, o) || ids.includes(hostOf(shot, o).id)) return true; removeJoint(shot, id); return false; });
  for (const id of ids) { kill.add(id); descendants(shot, id).forEach((o) => kill.add(o.id)); }
  shot.objects = shot.objects.filter((o) => !kill.has(o.id));
  for (const id of kill) delete shot.tracks[id];
  shot.ik = shot.ik.filter((c) => !kill.has(c.upper) && !kill.has(c.lower) && !kill.has(c.target));
  for (const o of shot.objects) { if (o.d.follow && kill.has(o.d.follow)) delete o.d.follow; if (o.d.text?.onPath && kill.has(o.d.text.onPath)) o.d.text.onPath = ''; }
}
export function topLevel(shot: Shot, ids: string[]) {
  const set = new Set(ids);
  return ids.filter((id) => { let o = objOf(shot, id); while (o?.parent) { if (set.has(o.parent)) return false; o = objOf(shot, o.parent); } return true; });
}
/** Uma peça unida a outras dá uma cópia independente: fora da união, sem junta, com o que ela própria segura. O original e a
 *  união não mudam. `at`: quadro em que a cópia tem de coincidir com o que se vê. */
export function duplicateObjs(shot: Shot, ids: string[], offset = 24, at?: { frame: number; fps: number }): string[] {
  const out: string[] = [];
  for (const id of topLevel(shot, ids)) {
    const src = objOf(shot, id)!;
    if (src.d.joint?.mode === 'skin' && linked(shot, src)) continue; // a parte só existe dentro da sua forma
    const all = [src, ...descendants(shot, id)];
    const c = cloneObjects(all, shot.tracks, shot.ik);
    const root = c.objects[0]; root.parent = src.parent; root.name = src.name + ' cópia';
    if (root.d.joint && root.d.joint.mode !== 'pin') { // metade de uma linha: a cópia sai solta, no sítio da original
      const a = objOf(shot, src.parent!)?.d.path?.n, b = root.d.path?.n, e = root.d.joint.end !== 0;
      if (a?.length && b?.length) { const A = e ? a[a.length - 1] : a[0], B = e ? b[0] : b[b.length - 1]; Object.assign(root.p, { x: A.x, y: A.y, px: B.x, py: B.y }); }
      delete root.d.joint;
    }
    const free = isPin(shot, src);
    if (free) { // primeiro entra ao lado da original, com a mesma junta; depois solta-se como em «Separar»
      const last = shot.objects.indexOf(all[all.length - 1]) + 1; renameCopies(shot, c.objects);
      shot.objects.splice(last, 0, ...c.objects); Object.assign(shot.tracks, c.tracks); shot.ik.push(...c.ik);
      if (separate(shot, at?.fps ?? 24, at?.frame ?? 0, root.id)) { delete root.d.joint; delete root.d.back; }
      delete root.d.back; delete root.d.rig;
      const mine = new Set(c.objects.map((o) => o.id)), base = rigRoot(shot, id), after = base && base.parent === root.parent ? shot.objects.indexOf([base, ...descendants(shot, base.id)].sort((a, b) => shot.objects.indexOf(b) - shot.objects.indexOf(a))[0]) : shot.objects.length - 1, anchor = shot.objects[after];
      const group = shot.objects.filter((o) => mine.has(o.id)), rest = shot.objects.filter((o) => !mine.has(o.id)), i = mine.has(anchor?.id) ? rest.length : rest.indexOf(anchor) + 1;
      shot.objects.splice(0, shot.objects.length, ...rest.slice(0, i), ...group, ...rest.slice(i)); // à frente da figura, para se ver
    } else renameCopies(shot, c.objects);
    // Expressões transformam o valor de entrada: o offset deve vir depois delas.
    // Apenas a raiz é deslocada; descendentes mantêm coordenadas locais.
    const rt = free ? shot.tracks[root.id] : c.tracks[root.id];
    for (const k of ['x', 'y']) {
      const tr = rt?.[k];
      if (tr?.expr) {
        if (offset) tr.exprOffset = (Number.isFinite(tr.exprOffset) ? tr.exprOffset! : 0) + offset;
      } else {
        if (typeof root.p[k] === 'number') root.p[k] += offset;
        for (const kk of tr?.k ?? []) if (typeof kk.v === 'number') kk.v += offset;
      }
    }
    if (!free) {
      const next = shot.objects.indexOf(all[all.length - 1]) + 1;
      shot.objects.splice(next, 0, ...c.objects);
      Object.assign(shot.tracks, c.tracks); shot.ik.push(...c.ik);
    }
    out.push(root.id);
  }
  return out;
}
/** Uma peça articulada só entra num grupo com o membro inteiro; sozinha, soltava-se da articulação. */
const wholeRigs = (shot: Shot, ids: string[]) => [...new Set(ids.map((id) => (linked(shot, objOf(shot, id)) ? rigRoot(shot, id)?.id ?? id : id)))];
export function groupObjs(shot: Shot, ids: string[], name = 'Grupo'): string | null {
  const tl = topLevel(shot, wholeRigs(shot, ids));
  if (!tl.length) return null;
  const first = objOf(shot, tl[0])!;
  if(!first||tl.some(id=>objOf(shot,id)?.parent!==first.parent||objOf(shot,id)?.locked)||shot.objects.some(o=>o.solo))return null;
  const parent=first.parent&&objOf(shot,first.parent);
  if(parent&&(parent.locked||parent.d.matte||parent.d.mask||parent.d.turn||parent.type==='bone'))return null;
  const siblings=shot.objects.filter(o=>o.parent===first.parent),positions=siblings.flatMap((o,i)=>tl.includes(o.id)?[i]:[]);
  if(Math.max(...positions)-Math.min(...positions)+1!==tl.length)return null;
  const g = newObj('group', name, {}, {}, first.parent);
  const idx = Math.max(...tl.map((id) => shot.objects.findIndex((o) => o.id === id)));
  shot.objects.splice(idx + 1, 0, g);
  // first.parent changes as soon as the first sibling joins the group.
  for (const id of tl) { const o = objOf(shot, id)!; if (o.parent === g.parent) o.parent = g.id; }
  return g.id;
}
export function ungroup(shot: Shot, id: string): string[] {
  const g = objOf(shot, id);
  if (!g || (g.type !== 'group' && g.type !== 'bone')) return [];
  const kids=shot.objects.filter(o=>o.parent===id);
  const parent=g.parent&&objOf(shot,g.parent);
  if(!plainGroup(shot,g)||g.d.character||shot.objects.some(o=>o.solo)||(parent&&(parent.locked||parent.d.matte||parent.d.turn))||kids.some(o=>o.locked)||shot.objects.some(o=>o.d.follow===id)||shot.ik.some(c=>[c.upper,c.lower,c.target].includes(id)))return [id];
  const m=localMat(g.p),identity=m.every((n,i)=>Math.abs(n-I[i])<1e-8);
  const matrices=kids.map(k=>mul(m,localMat(k.p)));
  if(!identity&&kids.some((k,i)=>k.d.follow||Object.keys(shot.tracks[k.id]??{}).some(prop=>TRANSFORM_PROPS.includes(prop))||!matrixFits(matrices[i])))return [id];
  for(const k of kids){
    if(!identity){const matrix=matrices[kids.indexOf(k)],dc=decompose(matrix),[x,y]=ap(matrix,k.p.px||0,k.p.py||0);Object.assign(k.p,{...dc,x,y});}
    k.parent=g.parent;if(k.d.joint&&!linked(shot,k))delete k.d.joint;
  }
  const kidSet=new Set(kids.map(k=>k.id));shot.objects=shot.objects.flatMap(o=>o.id===id?kids:kidSet.has(o.id)?[]:[o]);delete shot.tracks[id];
  return kids.map((k) => k.id);
}
export function reorder(shot: Shot, id: string, dir: 1 | -1 | 'top' | 'bottom') {
  const o = objOf(shot, id)!; if ((dir === 1 || dir === -1) && stepDepth(shot, o, dir)) return;
  const sib = shot.objects.filter((x) => x.parent === o.parent);
  const i = sib.indexOf(o);
  let j = dir === 'top' ? sib.length - 1 : dir === 'bottom' ? 0 : i + dir;
  if (j < 0 || j >= sib.length || j === i) return;
  const target = sib[j];
  const a = shot.objects.indexOf(o), b = shot.objects.indexOf(target);
  shot.objects.splice(a, 1);
  const nb = shot.objects.indexOf(target);
  shot.objects.splice(dir === -1 || dir === 'bottom' ? nb : nb + 1, 0, o);
  void b;
}
const matrixFits=(m:ReturnType<typeof localMat>)=> localMat(decompose(m)).every((n,i)=>Number.isFinite(n)&&Math.abs(n-m[i])<1e-5);
const chain=(shot:Shot,p:string|null)=>{const arr:Obj[]=[];while(p){const a=objOf(shot,p);if(!a||arr.includes(a))break;arr.push(a);p=a.parent}return arr};
const effects=(o:Obj)=>o.p.blur||o.p.glow||o.p.shadow||o.p.distort||o.d.mask||o.d.matte||o.d.reference||(o.blend&&o.blend!=='normal');
const animated=(shot:Shot,o:Obj)=>o.d.follow||o.d.turn||o.type==='bone'||Object.keys(shot.tracks[o.id]??{}).length;
const plainGroup=(shot:Shot,o:Obj)=>o.type==='group'&&o.visible&&!o.locked&&!o.solo&&o.p.opacity===1&&!effects(o)&&!animated(shot,o);
const moveStructure = (shot:Shot,id:string,parent:string|null) => {
  const o=objOf(shot,id),dest=parent===null?null:objOf(shot,parent);
  if(!o||(parent!==null&&dest?.type!=='group'))return 'Escolha a raiz ou um grupo.';
  if(parent===o.parent)return 'A camada já está neste local.';
  const subtree=new Set([id,...descendants(shot,id).map(d=>d.id)]);
  if(parent&&subtree.has(parent))return 'Um grupo não pode conter a si mesmo.';
  const before=chain(shot,o.parent),after=chain(shot,parent);
  if(o.locked||[...before,...after].some(a=>a.locked))return 'Desbloqueie a camada e os seus grupos para mover.';
  if(shot.objects.some(a=>a.solo))return 'Desative o modo Solo antes de reorganizar.';
  if ([...before,...after].some(a=>!(before.includes(a)&&after.includes(a))&&!plainGroup(shot,a))) return 'Não é possível preservar a animação, máscara ou aparência dos grupos envolvidos.';
  if(before[0]?.d.matte||after[0]?.d.matte||shot.ik.some(c=>{const count=[c.upper,c.lower,c.target].filter(x=>subtree.has(x)).length;return count>0&&count<3;})||shot.objects.some(a=>a.d.follow&&subtree.has(a.id)!==subtree.has(a.d.follow)))return 'A camada tem vínculos de máscara, caminho ou rigging que impedem a mudança.';
  return '';
};

export function canMove(shot:Shot,id:string,parent:string|null){return !moveStructure(shot,id,parent);}

function movePlan(shot:Shot,fps:number,frame:number,id:string,newParent:string|null){
  const problem=moveStructure(shot,id,newParent);if(problem)return {problem};
  const ev=evalShot(shot,frame,fps),o=objOf(shot,id)!;
  const world=(p:string|null)=>p?ev.byId.get(p)?.m:I;
  const prev=world(o.parent),next=world(newParent);if(!prev||!next||Math.abs(next[0]*next[3]-next[1]*next[2])<1e-7)return {problem:'O grupo de destino tem escala nula.'};
  const delta=mul(inv(next),prev);
  if(!matrixFits(delta))return {problem:'A transformação não pode ser preservada neste destino.'};

  const byParent=new Map<string|null,Obj[]>();
  for(const ob of shot.objects){if(!byParent.has(ob.parent))byParent.set(ob.parent,[]);byParent.get(ob.parent)!.push(ob);}
  const dest=byParent.get(newParent)??[],moved=new Set([id,...descendants(shot,id).map(d=>d.id)]);
  const painted=(a:Obj)=>!['group','bone','ctrl'].includes(a.type);
  const prefix=(slot?:number)=>{
    const out=new Set<string>();
    const walk=(parent:string|null):boolean=>{
      const children=byParent.get(parent)??[];
      for(let i=0;i<=children.length;i++){
        if(slot!==undefined&&parent===newParent&&slot===i)return true;
        const ob=children[i];if(!ob)break;
        if(ob.id===id){if(slot===undefined)return true;continue;}
        if(painted(ob))out.add(ob.id);
        if(walk(ob.id))return true;
      }
      return false;
    };walk(null);return out;
  };
  const from=prefix(), crossing=dest.map((_,i)=>i).concat(dest.length).map(slot=>{
    const to=prefix(slot);return {slot,ids:[...[...from].filter(i=>!to.has(i)),...[...to].filter(i=>!from.has(i))]};
  }).sort((a,b)=>a.ids.length-b.ids.length);
  const dynamic=(ob:Obj)=>[ob,...chain(shot,ob.parent)].some(a=>animated(shot,a)||effects(a));
  const envelope=(ob:Obj)=>{
    const r=ev.byId.get(ob.id), b=r&&worldAABB(r); if(!b||!r)return null;
    const margin=(Math.max(r.p.strokeWidth||0,ob.d.stroke?.w2*2||0)*Math.max(Math.hypot(r.m[0],r.m[1]),Math.hypot(r.m[2],r.m[3])))+2;
    return {x0:b.x0-margin,y0:b.y0-margin,x1:b.x1+margin,y1:b.y1+margin};
  };
  const leaves=shot.objects.filter(a=>moved.has(a.id)&&painted(a));
  const check=(other:string)=>{
    const a=objOf(shot,other)!;if(dynamic(a))return false;const x=envelope(a);
    return !!x&&leaves.every(b=>{if(dynamic(b))return false;const y=envelope(b);return !!y&&(x.x1<y.x0||x.x0>y.x1||x.y1<y.y0||x.y0>y.y1);});
  };
  const safe=crossing.find(({ids})=>!leaves.length||ids.every(check));
  if(!safe)return {problem:'Mover mudaria a sobreposição entre camadas. Separe-as ou reorganize a ordem primeiro.'};
  return {problem:'',delta,before:dest[safe.slot]?.id};
}
export function reparentProblem(shot:Shot,fps:number,frame:number,id:string,parent:string|null){return movePlan(shot,fps,frame,id,parent).problem;}

/** Preserve local tracks and pivots; a static wrapper compensates the world matrix. */
export function reparent(shot:Shot,fps:number,frame:number,id:string,newParent:string|null){
  const plan=movePlan(shot,fps,frame,id,newParent);if(plan.problem||!plan.delta)return false;
  const o=objOf(shot,id)!;
  let affected=o;
  if(plan.delta.every((n,i)=>Math.abs(n-I[i])<1e-7)){
    shot.objects.splice(shot.objects.indexOf(o),1);o.parent=newParent;
  }else {
    affected=newObj('group','Ajuste · '+o.name,{...decompose(plan.delta),px:0,py:0},{},newParent);
    o.parent=affected.id;
  }
  const index=plan.before?shot.objects.findIndex(a=>a.id===plan.before):shot.objects.length;
  shot.objects.splice(index,0,affected);
  return true;
}
export function toPath(shot: Shot, id: string) {
  const o = objOf(shot, id);
  if (!o || o.type === 'path' || !['rect', 'ellipse', 'polygon', 'star'].includes(o.type)) return;
  o.d.path = shapeToPath(o.type, o.p); o.type = 'path';
  for (const k of ['w', 'h', 'r', 'rx', 'ry', 'radius', 'sides', 'inner', 'points']) delete o.p[k];
  if (!(o.p.strokeWidth > 0)) o.p.strokeWidth = 0;
}
export function setPath(shot: Shot, id: string, pd: PathData, frame: number, noAnim = false, auto = false, interp: InterpT = 'easeInOut'): boolean {
  const o = objOf(shot, id); if (!o) return false;
  if (o.d.flow && o.d.path) { const p = evalProps(o.p, shot.tracks[id], frame, 24), rest = p.shape ?? o.d.path; pd = unflow(pd, flowPath(rest, o.d.flow, p), rest, o.d.flow, p); }
  if (shot.tracks[id]?.shape) {
    if (noAnim) return false;
    const ex = shot.tracks[id].shape.k.find((k) => k.f === frame);
    setKey(shot.tracks[id].shape, frame, clone(pd), ex ? ex.i : interp);
  } else if (auto && !noAnim) {
    const tr = ((shot.tracks[id] ??= {}).shape ??= { k: [] });
    if (frame > 0 && o.d.path) setKey(tr, 0, clone(o.d.path), interp);
    setKey(tr, frame, clone(pd), interp);
  } else o.d.path = pd;
  return true;
}
export function pathOf(ev: Evald, id: string): PathData | null {
  const r = ev.byId.get(id); if (!r || r.o.type !== 'path') return null;
  return r.p.shape ?? r.o.d.path;
}
export function booleanObjs(shot: Shot, fps: number, frame: number, ids: string[], op: BoolOp): string | null {
  const ev = evalShot(shot, frame, fps);
  const items = ids.map((i) => ev.byId.get(i)).filter((r): r is NonNullable<typeof r> => !!r && ['rect', 'ellipse', 'polygon', 'star', 'path'].includes(r.o.type));
  if (items.length < 2) return null;
  const order = items.sort((a, b) => shot.objects.indexOf(a.o) - shot.objects.indexOf(b.o));
  const paths = order.map((r) => transformPath(r.def?.[0] ?? (r.o.type === 'path' ? r.p.shape ?? r.o.d.path : shapeToPath(r.o.type, r.p)), r.m));
  const res = booleanOp(op, paths);
  if (!res.length) return null;
  const base = order[0].o, no = newObj('path', `${op === 'union' ? 'União' : op === 'difference' ? 'Diferença' : op === 'intersection' ? 'Interseção' : 'Exclusão'}`, { ...base.p, x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1, skewX: 0, px: 0, py: 0 }, { ...clone(base.d) }, base.parent ? null : null);
  const { path, cx, cy } = recenterPath(res[0]);
  no.d.path = path; no.p.x = cx; no.p.y = cy;
  if (res.length > 1) { no.d.sub = res.slice(1).map((q) => ({ ...q, n: q.n.map((k) => ({ ...k, x: k.x - cx, y: k.y - cy })) })); no.d.evenodd = true; } else { delete no.d.sub; delete no.d.evenodd; }
  if (!(no.p.strokeWidth > 0)) no.p.strokeWidth = 0;
  no.p.fill = typeof base.p.fill === 'string' ? base.p.fill : '#4f8cff';
  for (const r of order) { r.o.visible = false; const t = objOf(shot, r.o.id)!; t.visible = false; t.name += ' (fonte)'; }
  shot.objects.push(no);
  return no.id;
}
export function flipObjs(shot: Shot, ids: string[], axis: 'h' | 'v', frame: number, auto: boolean, noAnim = false) {
  for (const id of ids) { const o = objOf(shot, id); if (!o) continue; const k = axis === 'h' ? 'scaleX' : 'scaleY'; setProp(shot, id, k, -(o.p[k] ?? 1), frame, auto, 'easeInOut', noAnim); }
}
export function mirrorCopy(shot: Shot, ids: string[], cx: number): string[] {
  const dup = duplicateObjs(shot, ids, 0);
  for (const id of dup) { const o = objOf(shot, id)!; if (o.parent) continue; o.p.x = 2 * cx - o.p.x; o.p.scaleX = -o.p.scaleX; o.p.rotation = -o.p.rotation; o.name = o.name.replace(' cópia', ' (espelho)'); }
  return dup;
}
/** alinhamento/distribuição com caixas AABB em coordenadas de cena */
export type Box = { x0: number; y0: number; x1: number; y1: number };
export function alignObjs(shot: Shot, ev: Evald, boxes: Record<string, Box>, how: string, frame: number, auto: boolean, stage?: Box, noAnim = false) {
  const ids = Object.keys(boxes);
  const all = ids.map((i) => boxes[i]);
  const ref: Box = stage && ids.length === 1 ? stage : { x0: Math.min(...all.map((b) => b.x0)), y0: Math.min(...all.map((b) => b.y0)), x1: Math.max(...all.map((b) => b.x1)), y1: Math.max(...all.map((b) => b.y1)) };
  const move = (id: string, dx: number, dy: number) => {
    const r = ev.byId.get(id)!, pm = r.o.parent ? ev.byId.get(r.o.parent)!.m : I, d = apv(inv(pm), dx, dy);
    setProp(shot, id, 'x', r.p.x + d[0], frame, auto, 'easeInOut', noAnim); setProp(shot, id, 'y', r.p.y + d[1], frame, auto, 'easeInOut', noAnim);
  };
  if (how.startsWith('dist')) {
    const h = how === 'distH', key = h ? ['x0', 'x1'] as const : ['y0', 'y1'] as const;
    const sorted = [...ids].sort((a, b) => boxes[a][key[0]] - boxes[b][key[0]]);
    if (sorted.length < 3) return;
    const total = boxes[sorted[sorted.length - 1]][key[1]] - boxes[sorted[0]][key[0]], sizes = sorted.reduce((s, i) => s + (boxes[i][key[1]] - boxes[i][key[0]]), 0);
    const gap = (total - sizes) / (sorted.length - 1); let pos = boxes[sorted[0]][key[1]] + gap;
    for (const id of sorted.slice(1, -1)) { const b = boxes[id], w = b[key[1]] - b[key[0]]; move(id, h ? pos - b.x0 : 0, h ? 0 : pos - b.y0); pos += w + gap; }
    return;
  }
  for (const id of ids) {
    const b = boxes[id];
    const dx = how === 'left' ? ref.x0 - b.x0 : how === 'right' ? ref.x1 - b.x1 : how === 'cx' ? (ref.x0 + ref.x1) / 2 - (b.x0 + b.x1) / 2 : 0;
    const dy = how === 'top' ? ref.y0 - b.y0 : how === 'bottom' ? ref.y1 - b.y1 : how === 'cy' ? (ref.y0 + ref.y1) / 2 - (b.y0 + b.y1) / 2 : 0;
    if (dx || dy) move(id, dx, dy);
  }
}
export function setPivot(shot: Shot, ev: Evald, id: string, sx: number, sy: number) {
  const r = ev.byId.get(id), o = objOf(shot, id); if (!r || !o) return;
  const q = ap(inv(r.m), sx, sy);
  const pv = [o.p.px || 0, o.p.py || 0], L = localMat({ ...o.p, x: 0, y: 0, px: 0, py: 0 });
  const d = apv(L, q[0] - pv[0], q[1] - pv[1]);
  o.p.x = r.p.x + d[0]; o.p.y = r.p.y + d[1]; o.p.px = q[0]; o.p.py = q[1];
}
/** Leva a raiz de um item para a origem com as trilhas de posição, preservando o deslocamento animado. */
export function toOrigin(root: Obj, tracks: Record<string, Record<string, Track>>, x: number, y: number) {
  Object.assign(root.p, { x: 0, y: 0 });
  for (const [prop, base] of [['x', x], ['y', y]] as const) tracks[root.id]?.[prop]?.k.forEach((k) => { k.v -= base; });
}
export function instantiate(shot: Shot, item: LibItem, at: [number, number], parent: string | null, frame0 = 0) {
  const c = cloneObjects(item.objects, item.tracks, item.ik); renameCopies(shot, c.objects);
  const roots = c.objects.filter((o) => !o.parent);
  for (const o of roots) { o.parent = parent; o.p.x += at[0]; o.p.y += at[1]; if (c.tracks[o.id]) for (const k of ['x', 'y']) (c.tracks[o.id][k] as Track | undefined)?.k.forEach((kk: any) => (kk.v += at[k === 'x' ? 0 : 1])); }
  if (parent) { const last = descendants(shot, parent).pop() ?? objOf(shot, parent); shot.objects.splice(last ? shot.objects.indexOf(last) + 1 : shot.objects.length, 0, ...c.objects); } else shot.objects.push(...c.objects);
  Object.assign(shot.tracks, c.tracks); shot.ik.push(...c.ik);
  void frame0;
  return roots.map((o) => o.id);
}
// ---------- chaves ----------
export type KeySel = { id: string; prop: string; f: number };
export function moveKeys(shot: Shot, sel: KeySel[], df: number): KeySel[] {
  const out: KeySel[] = [];
  const by = new Map<string, KeySel[]>();
  for (const s of sel) { const k = s.id + '|' + s.prop; (by.get(k) ?? by.set(k, []).get(k)!).push(s); }
  for (const list of by.values()) {
    const tr = shot.tracks[list[0].id]?.[list[0].prop]; if (!tr) continue;
    const fs = new Set(list.map((x) => x.f));
    const moving = tr.k.filter((k) => fs.has(k.f)), rest = tr.k.filter((k) => !fs.has(k.f));
    const nf = new Set(moving.map((k) => Math.max(0, k.f + df)));
    tr.k = rest.filter((k) => !nf.has(k.f));
    for (const k of moving) { k.f = Math.max(0, k.f + df); tr.k.push(k); out.push({ id: list[0].id, prop: list[0].prop, f: k.f }); }
    sortKeys(tr);
  }
  return out;
}
export function deleteKeys(shot: Shot, sel: KeySel[]) {
  for (const s of sel) { const t = shot.tracks[s.id]; const tr = t?.[s.prop]; if (!tr) continue; tr.k = tr.k.filter((k) => k.f !== s.f); if (!tr.k.length && !tr.expr) delete t[s.prop]; dropFxKey(shot, s.id, s.prop, s.f); }
}
export function setInterpKeys(shot: Shot, sel: KeySel[], i: InterpT) {
  for (const s of sel) { const k = shot.tracks[s.id]?.[s.prop]?.k.find((x) => x.f === s.f); if (k) { k.i = i; if (i !== 'bezier') delete k.c; } }
}
export interface ClipKey { id: string; prop: string; df: number; v: any; i: InterpT; c?: any; sp?: any }
export function copyKeys(shot: Shot, sel: KeySel[]): ClipKey[] {
  if (!sel.length) return [];
  const f0 = Math.min(...sel.map((s) => s.f)), out: ClipKey[] = [];
  for (const s of sel) { const k = shot.tracks[s.id]?.[s.prop]?.k.find((x) => x.f === s.f); if (k) out.push({ id: s.id, prop: s.prop, df: k.f - f0, v: clone(k.v), i: k.i, c: k.c, sp: k.sp }); }
  return out;
}
export function pasteKeys(shot: Shot, clip: ClipKey[], f: number, targetId?: string | null): KeySel[] {
  const out: KeySel[] = [];
  const ids = new Set(clip.map((c) => c.id));
  const single = ids.size === 1 && targetId && objOf(shot, targetId) ? targetId : null;
  for (const c of clip) {
    const id = single ?? c.id; if (id !== 'camera' && !objOf(shot, id)) continue;
    const tr = ((shot.tracks[id] ??= {})[c.prop] ??= { k: [] });
    setKey(tr, f + c.df, clone(c.v), c.i); const k = tr.k.find((x) => x.f === f + c.df)!; if (c.c) k.c = c.c; if (c.sp) k.sp = c.sp;
    out.push({ id, prop: c.prop, f: f + c.df });
  }
  return out;
}
export function stretchKeys(shot: Shot, sel: KeySel[], factor: number, anchor: number): KeySel[] {
  const out: KeySel[] = [];
  const by = new Map<string, KeySel[]>();
  for (const s of sel) { const k = s.id + '|' + s.prop; (by.get(k) ?? by.set(k, []).get(k)!).push(s); }
  for (const list of by.values()) {
    const tr = shot.tracks[list[0].id]?.[list[0].prop]; if (!tr) continue;
    const fs = new Set(list.map((x) => x.f));
    for (const k of tr.k) if (fs.has(k.f)) { k.f = Math.max(0, Math.round(anchor + (k.f - anchor) * factor)); out.push({ id: list[0].id, prop: list[0].prop, f: k.f }); }
    const seen = new Set<number>(); tr.k = tr.k.filter((k) => (seen.has(k.f) ? false : (seen.add(k.f), true))); sortKeys(tr);
  }
  return out;
}
export function bakeKeys(shot: Shot, id: string, ev: (f: number) => Evald, f0: number, f1: number, props: string[]) {
  for (const prop of props) {
    const tr: Track = { k: [] };
    for (let f = f0; f <= f1; f++) { const r = ev(f).byId.get(id); if (r) tr.k.push({ f, v: r.p[prop], i: 'linear' }); }
    (shot.tracks[id] ??= {})[prop] = tr;
  }
}
export const TRANSFORM_PROPS = ['x', 'y', 'rotation', 'scaleX', 'scaleY', 'opacity'];
export function keyPose(shot: Shot, ev: Evald, ids: string[], f: number, props = TRANSFORM_PROPS) {
  for (const id of ids) { const r = ev.byId.get(id); if (!r) continue; for (const p of props) if (typeof r.p[p] === 'number' && !((p === 'x' || p === 'y') && (pinned(shot, r.o) || (isPin(shot, r.o) && !shot.tracks[id]?.[p])))) setKey(((shot.tracks[id] ??= {})[p] ??= { k: [] }), f, r.p[p]); }
}
export function addIK(shot: Shot, upper: string, lower: string, target: string, name = 'IK'): IKC {
  const c: IKC = { id: uid('ik'), name, on: true, upper, lower, target, bend: 1 };
  shot.ik.push(c); return c;
}
export function newTypeObj(type: ObjType, name: string, p: any, d: any, parent: string | null) { return newObj(type, name, p, d, parent); }
export function pathBounds(pd: PathData) { const pts = flatten(pd, 4); return pts; }

// ───────────── Organização de camadas (painel RC2) ─────────────
/** Camadas que podem ter outras presas: grupos, ossos e peças com dobra. */
export const holdsLayers = (shot: Shot, o?: Obj | null) => !!o && (o.type === 'group' || o.type === 'bone' || linked(shot, o) || !!rigRoot(shot, o.id));
/** Motivo que impede a mudança, ou '' se for possível. Só bloqueia o que realmente estragaria o projeto. */
export function placeProblem(shot: Shot, id: string, parent: string | null): string {
  const o = objOf(shot, id), dest = parent ? objOf(shot, parent) : null;
  if (o?.d.joint?.mode === 'skin' && linked(shot, o) && parent !== o.parent) return 'Esta parte dobra a sua forma. Use «Remover dobra» para a tirar.';
  if (!o || (parent && !holdsLayers(shot, dest))) return 'Só grupos e partes com dobra podem conter camadas.';
  const subtree = new Set([id, ...descendants(shot, id).map(d => d.id)]);
  if (parent && subtree.has(parent)) return 'Um grupo não pode entrar nele próprio.';
  if (o.locked) return 'Desbloqueie a camada para a mover.';
  if (parent === o.parent) return '';
  if ([...chain(shot, parent), ...chain(shot, o.parent)].some(a => a.locked)) return 'Desbloqueie o grupo para mudar o conteúdo.';
  if ((o.parent && objOf(shot, o.parent)?.d.matte) || dest?.d.matte) return 'Desligue a máscara do grupo antes de mudar o conteúdo.';
  if (shot.ik.some(c => { const n = [c.upper, c.lower, c.target].filter(x => subtree.has(x)).length; return n > 0 && n < 3; })) return 'Esta peça faz parte do esqueleto (IK) do personagem.';
  return '';
}
/** Põe a camada exatamente onde foi largada: dentro de `parent`, por baixo de `before`… ou no topo se `before` for null.
 *  O desenho fica no mesmo sítio do palco no quadro atual; a animação própria da camada é mantida. */
export function placeLayer(shot: Shot, fps: number, frame: number, id: string, parent: string | null, before: string | null): string {
  const problem = placeProblem(shot, id, parent); if (problem) return problem;
  const o = objOf(shot, id)!; if (before === id) return '';
  let moved = o;
  if (parent !== o.parent) {
    const ev = evalShot(shot, frame, fps);
    if (o.d.joint) { const p = ev.byId.get(id)?.p; if (p && o.d.joint.mode === 'line') Object.assign(o.p, { x: p.x, y: p.y, px: p.px, py: p.py }); delete o.d.joint; delete o.d.back; } // tirar da peça de cima solta a articulação
    const world = (p: string | null) => (p ? ev.byId.get(p)?.m : I), prev = world(o.parent), next = world(parent);
    if (!prev || !next || Math.abs(next[0] * next[3] - next[1] * next[2]) < 1e-7) return 'O grupo de destino tem escala zero.';
    const delta = mul(inv(next), prev), near = (n: number, m: number) => Math.abs(n - m) < 1e-7, tr = shot.tracks[id] ?? {};
    const linear = near(delta[0], 1) && near(delta[1], 0) && near(delta[2], 0) && near(delta[3], 1);
    if (linear) {
      for (const [k, d] of [['x', delta[4]], ['y', delta[5]]] as const) {
        if (near(d, 0)) continue;
        if (typeof o.p[k] === 'number') o.p[k] += d;
        if (tr[k]?.expr) tr[k].exprOffset = (Number.isFinite(tr[k].exprOffset) ? tr[k].exprOffset! : 0) + d;
        else for (const q of tr[k]?.k ?? []) if (typeof q.v === 'number') q.v += d;
      }
      o.parent = parent;
    } else {
      const m = mul(delta, localMat(o.p));
      if (!o.d.follow && !Object.keys(tr).some(k => [...TRANSFORM_PROPS, 'skewX'].includes(k) && k !== 'opacity') && matrixFits(m)) {
        const [x, y] = ap(m, o.p.px || 0, o.p.py || 0); Object.assign(o.p, { ...decompose(m), x, y }); o.parent = parent;
      } else {
        // Animação própria num espaço girado/escalado: um grupo de ajuste preserva todos os quadros-chave.
        moved = newObj('group', 'Ajuste · ' + o.name, { ...decompose(delta), px: 0, py: 0 }, {}, parent); o.parent = moved.id;
      }
    }
  }
  else if (isPin(shot, o)) { // entre peças unidas à mesma base, o lugar também diz se fica à frente ou atrás dela
    const next = before ? objOf(shot, before) : undefined, sib = shot.objects.filter((q) => q.parent === parent && q !== o), below = sib[next ? sib.indexOf(next) - 1 : sib.length - 1];
    if (!next) delete o.d.back; else if (next.d.back) o.d.back = next.d.back; else if (!below?.d.back) delete o.d.back;
  }
  if (moved === o) shot.objects.splice(shot.objects.indexOf(o), 1);
  const at = before ? shot.objects.findIndex(a => a.id === before) : -1;
  shot.objects.splice(at < 0 ? shot.objects.length : at, 0, moved);
  return '';
}
/** Um grupo novo gira e cresce em torno do seu centro, e não da origem da cena. A posição compensa: nada se desloca. */
export function homePivot(shot: Shot, fps: number, frame: number, id: string) {
  const o = objOf(shot, id), r = evalShot(shot, frame, fps).byId.get(id), b = r && localBox(r); if (!o || !b) return;
  const x = (b.x0 + b.x1) / 2, y = (b.y0 + b.y1) / 2; Object.assign(o.p, { px: x, py: y, x, y });
}
/** Agrupa mesmo camadas afastadas ou de níveis diferentes: o grupo nasce no lugar da camada mais à frente. */
export function groupAny(shot: Shot, fps: number, frame: number, ids: string[], name = 'Grupo'): string | null {
  const tl = topLevel(shot, wholeRigs(shot, ids)).sort((a, b) => shot.objects.findIndex(o => o.id === a) - shot.objects.findIndex(o => o.id === b));
  if (!tl.length) return null;
  const easy = groupObjs(shot, tl, name); if (easy) { homePivot(shot, fps, frame, easy); return easy; }
  const top = objOf(shot, tl[tl.length - 1])!, g = newObj('group', name, {}, {}, top.parent);
  if (tl.some(id => placeProblem(shot, id, top.parent))) return null;
  shot.objects.splice(shot.objects.indexOf(top) + 1, 0, g);
  for (const id of tl) placeLayer(shot, fps, frame, id, g.id, null);
  homePivot(shot, fps, frame, g.id);
  return g.id;
}
