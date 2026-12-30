// Rig no palco e no painel, com palavras de quem desenha. Duas ideias, sempre separadas:
//   · Unir partes — duas peças que giram numa junta (o sapato no tornozelo).
//   · Dobra       — uma peça que se dobra ao meio (o joelho).
import { seamOf } from '../engine/seam';
import { useEffect, useRef, useState } from 'react';
import { canAutoKey, isDrawSafe, useApp, useUI } from '../core/store';
import { objOf, pathOf, placeLayer, setPath, setProp, shotOf, toggleKey } from '../core/ops';
import { bendProblem, createJoint, flipSpot, hostOf, isBend, isPin, keyRig, limbParts, limbRoot, linked, partOf, pinned, removeAllJoints, removeJoint, reverseRig, rigParts, rigRoot, spotAt, spotOnSegment, straighten, type Spot } from '../core/joints';
import { depthOf, depthsOf, flipJoin, joinMany, joinPieces, joinProblem, piecesOf, rebase, separate, setDepth, suggestJoin, type Depth, type Join } from '../core/join';
import { oldBones, topOf, upgradeRig, type Upgrade } from '../core/upgrade';
import type { InterpT, Obj } from '../core/types';
import { BENDABLE, previewShot, restPaths } from '../engine/scene';
import { splitSeg } from '../engine/geom';
import { FLEX_DEFAULT, flexOf, flexState, type FlexWhy } from '../engine/flex';
import { StageBar } from './StageBar';
import { askName } from './naming';
import { Btn, Hint, IBtn, Num, Section } from './widgets';
import { Ic } from './Icons';
import { t } from '../i18n';

const now = () => { const S = useApp.getState(), sh = S.shot(); return { S, sh, ev: previewShot(sh, S.frame, S.project!.fps) }; };
export const spotFor = (id: string, at?: [number, number]) => { const { sh, ev } = now(); return spotAt(sh, ev, id, at); };
export const spotOn = (id: string, seg: number, at: number) => { const { sh, ev } = now(); return spotOnSegment(sh, ev, id, seg, at); };
const act = (label: string, fn: (sh: ReturnType<typeof shotOf>) => void) => { const S = useApp.getState(); S.mutate(label, (p) => fn(shotOf(p, S.shotId))); };

// ───────────── dobras ─────────────
/** Cria a dobra e deixa a parte de baixo pronta para ser arrastada. */
export function makeBend(spot: Spot | null) {
  const { S, sh, ev } = now(); if (!spot) return S.toast(t('Não há espaço para uma dobra aqui. Toque mais longe da ponta.'), 'err');
  let made: ReturnType<typeof createJoint> = null; S.mutate('Criar dobra', (p) => { made = createJoint(shotOf(p, sh.id), ev, spot); });
  const r = made as ReturnType<typeof createJoint>; if (!r) return S.toast(t('Não há espaço para uma dobra aqui. Toque mais longe da ponta.'), 'err');
  const after = useApp.getState().shot(); S.set({ tool: 'joint', spot: null, sel: [r.lower], focus: null, nodeSel: [], nodeSegment: null, rigAdjust: false, precision: false, parts: false });
  S.toast(t('{a} e {b} estão ligadas. Arraste para dobrar.', { a: objOf(after, r.upper)!.name, b: objOf(after, r.lower)!.name }), 'ok');
}
/** Abre a ferramenta Dobra já com um sítio sugerido no meio do desenho selecionado. */
export function openBend(id?: string) {
  const { S, sh } = now(), o = id ? objOf(sh, id) : null, part = partOf(sh, id); S.set({ tool: 'joint', precision: false, rigAdjust: false, attach: null });
  if (o && !(part && limbParts(sh, limbRoot(sh, part.id)!).length > 1)) { const why = bendProblem(sh, o); if (why) S.toast(t(why)); else S.set({ sel: [o.id], spot: spotFor(o.id) }); }
}
const addNode = (g: { id: string; seg: number; t: number }) => {
  const { S, sh, ev } = now(), pd = pathOf(ev, g.id); if (!pd || g.t < 0.02 || g.t > 0.98) return S.toast(t('Já existe um nó neste ponto.'));
  S.mutate('Adicionar nó', (p) => setPath(shotOf(p, sh.id), g.id, splitSeg(pd, g.seg, g.t), S.frame)); S.set({ nodeSel: [g.seg + 1], nodeSegment: null });
};
const rename = async (o: Obj) => { const n = await askName(t('Nome da parte'), o.name); if (n && n !== o.name) useApp.getState().mutate('Renomear', (p) => { objOf(shotOf(p, useApp.getState().shotId), o.id)!.name = n; }); };
const unbend = (id: string) => { let left: string | null = null; act('Remover dobra', (s) => { left = removeJoint(s, id); }); if (left) useApp.getState().set({ sel: [left], spot: null }); };
const reverse = (id: string) => { const { S, sh, ev } = now(); let why = ''; act('Inverter partes', (s) => { why = reverseRig(s, ev, id); }); if (why) S.toast(t(why)); else { const root = rigRoot(S.shot(), id) ?? rigRoot(sh, id); S.set({ sel: [root?.id ?? id] }); } };
const savePose = (id: string) => { const { S, ev } = now(); if (isDrawSafe(S)) return S.toast(t('Modo Desenho não cria keyframes. Troque para Animação para gravar poses.')); let n = 0; act('Gravar pose', (s) => { n = keyRig(s, ev, id, S.frame, S.settings.interp as InterpT); }); if (n) S.toast(t('Pose gravada no quadro {f}. Vá a outro quadro e dobre: a chave é criada sozinha.', { f: S.frame + 1 }), 'ok'); };
const turn = (id: string, v: number) => { const S = useApp.getState(); S.live((p) => setProp(shotOf(p, S.shotId), id, 'rotation', v, S.frame, canAutoKey(S), 'easeInOut', isDrawSafe(S))); };

// ───────────── uniões ─────────────
/** Há com quem unir o que está selecionado? */
export const canJoin = () => { const { S, sh } = now(); return S.sel.length > 1 || piecesOf(sh, S.focus).length > 1; };
/** «Unir»: com uma peça escolhida, propõe logo a vizinha; com várias, liga-as todas de uma vez. */
export function startJoin(id?: string) {
  const { S, sh, ev } = now(), back = S.tool === 'join' ? S.join?.back ?? 'select' : S.tool;
  if (S.sel.length > 1 && !id) {
    let r = { joined: [] as string[], base: '', why: '' }; act('Unir partes', (s) => { r = joinMany(s, S.project!.fps, S.frame, S.sel, S.settings.flexNew); });
    if (!r.joined.length) return S.toast(t(r.why || 'Escolha pelo menos duas peças separadas.'), 'err');
    S.set({ sel: [r.base], tool: 'select' }); return S.toast(t('{n} partes unidas. A base é «{b}»: arraste-a para mover tudo.', { n: r.joined.length + 1, b: objOf(useApp.getState().shot(), r.base)!.name }), 'ok');
  }
  const child = id ?? S.sel[0] ?? null; S.set({ tool: 'join', join: { child, j: child ? suggestJoin(sh, ev, child, S.focus) : null, back }, spot: null, rigAdjust: false, precision: false, nodeSel: [], nodeSegment: null, attach: null, parts: false });
}
/** Peça tocada com a ferramenta Unir. `from`: arrastada de uma peça para a outra. */
export function joinPick(piece: string, from?: string) {
  const { S, sh, ev } = now(), J = S.join ?? { child: null, j: null, back: 'select' as const }, child = from ?? J.child;
  if (!child || child === piece) return S.set({ sel: [piece], join: { ...J, child: piece, j: suggestJoin(sh, ev, piece, S.focus) } });
  const j = suggestJoin(sh, ev, child, S.focus, piece); if (!j) return S.toast(t(joinProblem(sh, child, piece) || 'Estas peças não se podem unir.'), 'err');
  S.set({ sel: [child], join: { ...J, child, j } });
}
function confirmJoin(j: Join, back: ReturnType<typeof useApp.getState>['tool']) {
  const { S, sh } = now(); let why = ''; act('Unir partes', (s) => { why = joinPieces(s, S.project!.fps, S.frame, j, S.settings.flexNew); }); if (why) return S.toast(t(why), 'err');
  // Quem estava a desenhar volta à mesma ferramenta, para continuar a montar.
  const draws = ['pen', 'brush', 'ink'].includes(back) && S.mode === 'draw'; S.set({ join: null, tool: draws ? back : 'select', sel: draws ? [] : [j.child] });
  S.toast(t(draws ? '«{a}» gira em «{b}». Pode continuar a desenhar.' : '«{a}» gira em «{b}». Arraste-a para experimentar.', { a: objOf(sh, j.child)!.name, b: objOf(sh, j.parent)!.name }), 'ok');
}
export function unjoin(id: string) { const { S } = now(); let why = ''; act('Separar', (s) => { why = separate(s, S.project!.fps, S.frame, id); }); if (why) S.toast(t(why), 'err'); else S.toast(t('Peça solta, no mesmo lugar.'), 'ok'); }
const makeBase = (id: string) => { const { S } = now(); let why = ''; act('Trocar a base', (s) => { why = rebase(s, S.project!.fps, S.frame, id); }); S.toast(t(why || 'Esta peça passou a ser a base: arraste-a para mover a figura toda.'), why ? 'err' : 'ok'); };
const WHY: Partial<Record<FlexWhy, string>> = { child: 'Junta a meio da peça: gira inteira, sem se deformar.', base: 'A base tem uma dobra ou está oculta: esta peça gira inteira.', over: 'A peça está ao lado ou por cima da base: gira inteira.', none: 'Sem contorno para dobrar: gira inteira.' };
const setFlex = (sh: ReturnType<typeof shotOf>, id: string, v: number) => { const q = objOf(sh, id); if (q?.d.joint?.mode === 'pin') q.d.joint.flex = v; };
/** Elasticidade de uma união: ligar, dosear e saber quando não se aplica. Só dobra entre dois membros compridos; o resto gira
 *  inteiro, e aqui diz-se porquê. O último valor escolhido serve para as uniões seguintes. */
/** RC8: União contínua — um só contorno entre as duas peças; só a junta estica ao rodar. Desligar separa os contornos
 *  (as peças continuam unidas pela junta); «Separar» desfaz a união. */
export function SeamSwitch({ o, cls = 'rigSoft' }: { o: Obj; cls?: string }) {
  const on = seamOf(o), sh = useUI().shot(), root = rigRoot(sh, o.id), pins = root ? rigParts(sh, root).filter((q) => isPin(sh, q)) : [];
  const flip = () => act(on ? 'Separar contornos' : 'União contínua', (s) => { const q = objOf(s, o.id); if (!q?.d.joint) return; if (on) delete q.d.joint.seam; else q.d.joint.seam = true; });
  const all = () => act('União contínua na figura', (s) => { for (const q of pins) { const w = objOf(s, q.id); if (w?.d.joint) w.d.joint.seam = true; } });
  return <div className={cls + ' rigFlex rigSeam'}><button type="button" className="flexSwitch" role="switch" aria-checked={on} aria-label={t('União contínua')} title={t(on ? 'Desligar: cada peça volta ao seu contorno' : 'Ligar: um só contorno, só a junta estica')} onClick={flip}><i /></button><span>{t('União contínua')}</span>
    {pins.length > 1 && <button type="button" className="btn sm" onClick={all}>{t('Toda a figura')}</button>}</div>;
}
export function FlexRange({ o, cls = 'rigSoft' }: { o: Obj; cls?: string }) {
  const S = useUI(), sh = S.shot(), ev = previewShot(sh, S.frame, S.project!.fps), v = flexOf(o), on = v > 0, why = flexState(ev.byId.get(o.id), o.parent ? ev.byId.get(o.parent) : undefined, restPaths, (k) => BENDABLE.has(k as Obj['type'])), last = useRef(0), say = v ? Math.round(v * 100) + ' %' : t('Rígida'); if (v) last.current = v;
  if (why && why !== 'off') return <div className={cls + ' rigFlex'} data-off=""><Ic n="curve" s={17} /><span><b>{t('Gira rígida')}</b><small>{t(WHY[why] ?? WHY.none!)}</small></span></div>;
  const put = (n: number) => S.live((p) => setFlex(shotOf(p, S.shotId), o.id, n)), done = () => { S.end('Elasticidade da união'); const q = objOf(useApp.getState().shot(), o.id); if (q) S.setSettings({ flexNew: flexOf(q) }); };
  const flip = () => { const n = on ? 0 : last.current || FLEX_DEFAULT; act('Elasticidade da união', (s) => setFlex(s, o.id, n)); S.setSettings({ flexNew: n }); };
  return <div className={cls + ' rigFlex'}><button type="button" className="flexSwitch" role="switch" aria-checked={on} aria-label={t('Elasticidade da união')} title={t(on ? 'Desligar: a união fica rígida' : 'Ligar: a zona da junta curva-se')} onClick={flip}><i /></button><span>{t('Elasticidade')}</span>
    <input type="range" min={0} max={1} step={0.05} value={v} aria-label={t('Quanto a junta se curva')} aria-valuetext={say} onPointerDown={() => S.begin()} onChange={(e) => put(+e.target.value)} onPointerUp={done} onKeyUp={done} />
    <output>{say}</output></div>;
}
/** O mesmo valor em todas as uniões da figura. */
const flexAll = (id: string, v: number) => { const { S, sh } = now(), root = rigRoot(sh, id); if (!root) return; act('Elasticidade da figura', (s) => { for (const q of rigParts(s, root)) if (isPin(s, q)) setFlex(s, q.id, v); }); S.setSettings({ flexNew: v }); S.toast(v ? t('Elasticidade de {n} em toda a figura.', { n: Math.round(v * 100) + ' %' }) : t('Todas as uniões da figura ficaram rígidas.'), 'ok'); };
const DEPTH: Record<Depth, string> = { front: 'À frente', back: 'Atrás da base', all: 'Atrás de tudo' };
const layerPart = (id: string, d: Depth) => act('Ordem das partes', (s) => setDepth(s, id, d));
function DepthSeg({ o }: { o: Obj }) { const sh = useApp.getState().shot(), l = depthsOf(sh, o); return l.length < 2 ? null : <div className="seg depthSeg" role="group" aria-label={t('Ordem das partes')}>{l.map((d) => <button key={d} className={depthOf(o) === d ? 'on' : ''} aria-pressed={depthOf(o) === d} onClick={() => layerPart(o.id, d)}>{t(DEPTH[d])}</button>)}</div>; }

function JoinBar() {
  const S = useUI(), sh = S.shot(), J = S.join, j = J?.j, name = (x?: string | null) => (x ? objOf(sh, x)?.name ?? '' : ''), quit = () => S.set({ join: null, tool: J && J.back !== 'join' ? J.back : 'select' });
  if (!j) return <StageBar id="passo" short="" icon="more" keep cls="rigBar joinBar" label="Unir partes"><span className="rigSay">{J?.child ? t('Agora toque na peça onde «{n}» se prende', { n: name(J.child) }) : t('Toque na peça que vai ser presa: um pé, um braço, a cabeça')}</span><button className="btn" onClick={quit}>{t('Cancelar')}</button></StageBar>;
  return <StageBar id="passo" short="" icon="more" keep cls="rigBar joinBar" label="Unir partes">
    <span className="rigSay"><b className="mov">{name(j.child)}</b> {t('gira em')} <b className="fix">{name(j.parent)}</b><small>{t('Arraste o ponto para o sítio da junta')}</small></span>
    <IBtn icon="swap" label={t('Trocar: a outra é que gira')} onClick={() => { const { ev } = now(), f = flipJoin(sh, ev, j); if (f) S.set({ sel: [f.child], join: { ...J!, child: f.child, j: f } }); else S.toast(t('Não dá para trocar estas duas.')); }} />
    <button className="btn pri" onClick={() => confirmJoin(j, J!.back)}><Ic n="unite" s={17} />{t('Unir')}</button>
    <IBtn icon="close" label={t('Cancelar')} onClick={quit} />
  </StageBar>;
}

// ───────────── barra junto ao palco ─────────────
export default function RigBar() {
  const S = useUI(), [more, setMore] = useState(false), id = S.sel.length === 1 ? S.sel[0] : undefined; useEffect(() => setMore(false), [id, S.tool, S.mode, !!S.spot]);
  // Entrar numa ferramenta com um desenho já selecionado: sugere logo o que fazer. Ao sair, nada fica pendente.
  useEffect(() => {
    if (S.tool !== 'join' && S.join) S.set({ join: null }); if (S.tool === 'join' && !S.join) startJoin(id);
    if (S.tool !== 'joint') { if (S.spot || S.rigAdjust) S.set({ spot: null, rigAdjust: false }); return; }
    if (!id || S.spot || S.rigAdjust) return; const sh = S.shot(); if (!partOf(sh, id) && !bendProblem(sh, objOf(sh, id))) S.set({ spot: spotFor(id) }); /* eslint-disable-next-line */
  }, [S.tool]);
  if (S.viewMode !== 'edit' || S.playing || S.penActive || S.zen || S.precision) return null;
  const sh = S.shot(), name = (x?: string) => (x ? objOf(sh, x)?.name ?? '' : '');
  if (S.attach) return <StageBar id="passo" short="" icon="more" keep cls="rigBar" label="Prender a uma parte"><span className="rigSay">{t('Toque na parte onde «{n}» deve ficar presa', { n: S.attach.length > 1 ? S.attach.length + ' ' + t('camadas') : name(S.attach[0]) })}</span><button className="btn" onClick={() => S.set({ attach: null })}>{t('Cancelar')}</button></StageBar>;
  if (S.tool === 'join') return <JoinBar />;
  // Ferramenta Nós: no segmento tocado oferece-se só o que serve à edição. A dobra tem lugar próprio (ferramenta, seleção e
  // painel); aqui só aparece no modo Rigging, como segunda opção.
  if (S.tool === 'node') {
    const g = S.nodeSegment; if (!g || id !== g.id || S.nodeSel.length) return null;
    return <StageBar id="passo" short="" icon="more" keep cls="rigBar" label="Ponto da linha"><button className="btn" onClick={() => addNode(g)}><Ic n="add_node" s={17} />{t('Adicionar nó')}</button>{S.mode === 'rig' && <button className="btn" onClick={() => makeBend(spotOn(g.id, g.seg, g.t))}><Ic n="joint" s={17} />{t('Criar dobra')}</button>}</StageBar>;
  }
  const near = partOf(sh, id), part = near?.id === id ? near : null, root = part && rigRoot(sh, part.id); // uma peça presa (a sola do sapato) não é a parte: mantém os controlos dela
  if (S.tool !== 'joint' && !(root && S.tool === 'select' && ['rig', 'anim', 'chars'].includes(S.mode))) return null;
  if (S.spot) { const s = S.spot; return <StageBar id="passo" short="" icon="more" keep cls="rigBar" label="Nova dobra">
    <span className="rigSay">{t('Parte que vai mexer')}</span>
    <IBtn icon="swap" label={t('Mexer o outro lado')} onClick={() => S.set({ spot: flipSpot(s) })} />
    <button className="btn pri" onClick={() => makeBend(s)}><Ic n="joint" s={17} />{t('Criar dobra')}</button>
    <IBtn icon="close" label={t('Cancelar')} onClick={() => S.set({ spot: null })} /></StageBar>; }
  if (!root || !part) return <StageBar id="passo" short="" icon="more" keep cls="rigBar" label="Dobra">
    <span className="rigSay">{t(id ? 'Toque no ponto do desenho que deve dobrar' : 'Toque numa linha ou forma, no ponto que deve dobrar')}</span><button className="btn" onClick={() => S.set({ tool: 'select', spot: null })}>{t('Concluir')}</button></StageBar>;
  const bend = isBend(sh, part), pin = isPin(sh, part), skin = part.d.joint?.mode === 'skin', limb = limbParts(sh, limbRoot(sh, part.id)!), parts = rigParts(sh, root), timed = S.mode !== 'draw', pins = parts.filter((q) => isPin(sh, q)).length, row = (icon: string, label: string, run: () => void, danger = false, off = false) => <button key={label} className={danger ? 'danger' : undefined} disabled={off} onClick={() => { setMore(false); run(); }}><Ic n={icon} s={17} /><span>{t(label)}</span></button>;
  // No celular, se um painel inferior estiver aberto (ex.: Rigging), recolhe a barra flutuante para libertar a arte.
  const tightPhone = typeof innerWidth === 'number' && innerWidth < 900 && S.panelOpen && S.tool !== 'joint';
  return <StageBar id="parte" label="Partes com dobra" short={part.name} icon="joint" cls="rigBar" keep={S.tool === 'joint'} start={!tightPhone}>
    {more && <div className="rigMore" role="menu">
      {(bend || pin) && row('straight', pin ? 'Voltar ao ângulo do desenho' : 'Endireitar', () => act('Endireitar', (s) => straighten(s, part.id, S.frame, canAutoKey(S), isDrawSafe(S))))}
      <DepthSeg o={part} />
      {pin && row('anchor', 'Fazer desta a base', () => makeBase(part.id))}
      {limb.length > 1 && !pin && row('swap', 'Inverter partes', () => reverse(part.id))}
      {skin && <label className="rigSoft"><Ic n="curve" s={17} /><span>{t('Suavidade')}</span><input type="range" min={0} max={1} step={0.05} value={part.d.joint.soft} aria-label={t('Suavidade da dobra')} onPointerDown={() => S.begin()} onChange={(e) => { const v = +e.target.value; S.live((p) => { objOf(shotOf(p, S.shotId), part.id)!.d.joint.soft = v; }); }} onPointerUp={() => S.end('Suavidade da dobra')} onKeyUp={() => S.end('Suavidade da dobra')} /></label>}
      {pin && <SeamSwitch o={part} />}
      {pin && !seamOf(part) && <FlexRange o={part} />}
      {pins > 1 && row('curve', flexOf(part) > 0 && pin ? 'Mesma elasticidade em toda a figura' : 'Figura toda rígida', () => flexAll(part.id, pin ? flexOf(part) : 0))}
      {limb.length < 2 && !bendProblem(sh, part) && row('joint', 'Dobrar esta peça ao meio', () => { S.set({ tool: 'joint', spot: spotFor(part.id) }); })}
      {pin && row('apart', 'Separar', () => unjoin(part.id), true)}
      {bend && row('trash', 'Remover esta dobra', () => unbend(part.id), true)}
      {limb.length > 2 && row('trash', 'Remover todas', () => { act('Remover dobras', (s) => { removeAllJoints(s, part.id); }); S.set({ sel: [limb[0].id] }); }, true)}
    </div>}
    <button className="rigName" title={t('Renomear')} aria-label={t('Renomear') + ' ' + part.name} onClick={() => void rename(part)}>{part.name}<Ic n="rename" s={13} /></button>
    {timed && <IBtn icon="key" label={t('Gravar pose no quadro {f}', { f: S.frame + 1 })} fam="cam" on={parts.some((o) => sh.tracks[o.id]?.rotation?.k.some((q) => q.f === S.frame))} onClick={() => savePose(part.id)} />}
    <IBtn icon="pull" label={t('Puxar pela ponta (dobra duas partes)')} on={S.rigPull} onClick={() => { S.set({ rigPull: !S.rigPull }); if (!S.rigPull) S.toast(t('Arraste a ponta: as duas partes dobram juntas.')); }} />
    <IBtn icon="pivot" label={t('Ajustar articulações')} on={S.rigAdjust} onClick={() => { S.set({ rigAdjust: !S.rigAdjust, tool: 'joint' }); if (!S.rigAdjust) S.toast(t('Arraste os pontos para mudar o lugar do ombro e das dobras.')); }} />
    <IBtn icon="more" label={t(pin ? 'Mais opções da união' : 'Mais opções da dobra')} on={more} onClick={() => setMore(!more)} />
    {S.tool === 'joint' && <IBtn icon="check2" label={t('Concluir')} onClick={() => S.set({ tool: 'select', rigAdjust: false })} />}
  </StageBar>;
}

/** Prende camadas a uma parte sem as deslocar e sem articulação: acompanham o movimento, mas não giram sozinhas. */
export function attachTo(ids: string[], part: string) {
  const { S, sh } = now(); let why = ''; const list = ids.filter((x) => x !== part && !rigRootHas(part, x)); if (!list.length) return S.toast(t('Uma peça não pode ser presa a si própria.'), 'err');
  S.mutate('Prender a uma parte', (p) => { const s = shotOf(p, sh.id); for (const x of list) why = placeLayer(s, S.project!.fps, S.frame, x, part, null) || why; });
  if (why) S.toast(t(why), 'err'); else S.toast(t('Presa a «{n}». Agora acompanha o movimento.', { n: objOf(sh, part)!.name }), 'ok');
  S.set({ attach: null, sel: list });
}
const rigRootHas = (part: string, x: string) => { const { sh } = now(); let o = objOf(sh, part); while (o?.parent) { if (o.parent === x) return true; o = objOf(sh, o.parent); } return false; };

// ───────────── painel Rigging ─────────────
const WHERE: [string, string][] = [
  ['Linhas e curvas', 'Divididas no ponto escolhido em duas peças ligadas. O traço fica igual.'],
  ['Retângulos, círculos, polígonos e estrelas', 'Continuam uma só forma, com largura, cor e contorno editáveis. O contorno é que se curva.'],
  ['Formas da Caneta, fechadas ou com preenchimento', 'Também continuam inteiras. A dobra segue a parte mais estreita junto do toque.'],
  ['Texto, imagem, rosto e grupos', 'Não dobram ao meio, mas podem ser unidos à junta.'],
];
/** Rig de versões anteriores: continua a funcionar e só muda quando se pede. */
function OldRig() {
  const S = useUI(), sh = S.shot(), one = S.sel[0] ? topOf(sh, S.sel[0]) : null, sel = one ? oldBones(sh, one.id).length : 0, all = sel || oldBones(sh).length; if (!all) return null;
  const go = () => { let r: Upgrade = { parts: 0, baked: [], ctrls: 0 }; act('Atualizar rig', (s) => { r = upgradeRig(s, S.project!.fps, sel ? one!.id : null); }); const cur = useApp.getState().shot(); S.set({ sel: S.sel.filter((x) => objOf(cur, x)) }); S.toast(t('{n} partes passaram a juntas.', { n: r.parts }) + (r.baked.length ? ' ' + t('O movimento da IK ficou gravado em chaves.') : ''), 'ok'); };
  return <div className="oldRig" role="note"><Ic n="bone" s={18} /><p><b>{t(sel ? 'Esta figura usa o rig antigo' : 'Este plano tem figuras com o rig antigo')}</b><span>{t('{n} ossos. Continua a funcionar assim. Atualizar mantém o desenho e a animação.', { n: all })}</span></p><Btn sm pri onClick={go}>{t('Atualizar para juntas')}</Btn></div>;
}
export function JointSection() {
  const S = useUI(), sh = S.shot(), id = S.sel.length === 1 ? S.sel[0] : undefined, part = partOf(sh, id), root = part && rigRoot(sh, part.id), ev = previewShot(sh, S.frame, S.project!.fps), rigs = sh.objects.some((o) => o.d.joint);
  const o = id ? objOf(sh, id) : undefined, why = o && !(part && root) ? bendProblem(sh, o) : '', depth = (q: Obj) => { let n = 0, p: Obj | undefined = q; while (p && p.id !== root?.id && n < 12) { p = p.parent ? objOf(sh, p.parent) : undefined; n++; } return n; };
  return <Section title={t('Montar e articular')} open icon="unite">
    <OldRig />
    <div className="rigPairs">
      <button className="rigChoice" onClick={() => startJoin()}><Ic n="unite" s={22} /><b>{t(S.sel.length > 1 ? 'Unir {n} partes' : 'Unir partes', { n: S.sel.length })}</b><span>{t('Duas peças que giram numa junta: perna e tronco, sapato e perna.')}</span></button>
      <button className="rigChoice" onClick={() => openBend(id)}><Ic n="joint" s={22} /><b>{t('Criar dobra')}</b><span>{t('Uma peça que se dobra ao meio: joelho, cotovelo, cauda.')}</span></button>
    </div>
    {why && <div className="lbl">{t(why)}</div>}
    {root && <div className="rigTree" role="list" aria-label={t('Partes da figura')}>{rigParts(sh, root).map((q) => { const on = q.id === part!.id, r = ev.byId.get(q.id)!, key = sh.tracks[q.id]?.rotation?.k.some((k) => k.f === S.frame); return <div key={q.id} className="rigRow" role="listitem" data-on={on || undefined} style={{ marginLeft: Math.min(depth(q), 6) * 9 }}>
      <button className="rigPick" onClick={() => S.select([q.id])} title={isPin(sh, q) ? t('Gira em «{n}»', { n: objOf(sh, q.parent!)!.name }) : undefined}><Ic n={q === root ? 'anchor' : isPin(sh, q) ? 'unite' : 'joint'} s={14} /><b>{q.name}</b><i>{Math.round(r.p.rotation || 0)}°</i></button>{on && <IBtn icon="rename" sm label={t('Renomear') + ' ' + q.name} onClick={() => void rename(q)} />}
      {on && <Num label={t('Giro')} value={r.p.rotation} dec={1} unit="°" anim={!isDrawSafe(S)} keyed={key} onKey={() => S.mutate('Keyframe', (p) => toggleKey(shotOf(p, S.shotId), q.id, 'rotation', S.frame, r.p.rotation))} onChange={(v) => turn(q.id, v)} onCommit={() => S.end('Dobrar')} />}
      {on && <DepthSeg o={q} />}
      {on && isPin(sh, q) && <FlexRange o={q} cls="propFlex" />}
    </div>; })}</div>}
    {root && <div className="row" style={{ flexWrap: 'wrap' }}><Btn sm icon="key" onClick={() => savePose(root.id)}>{t('Gravar pose')}</Btn>{isPin(sh, part!) && <><Btn sm icon="anchor" onClick={() => makeBase(part!.id)}>{t('Fazer desta a base')}</Btn><Btn sm dan icon="apart" onClick={() => unjoin(part!.id)}>{t('Separar')}</Btn></>}{limbParts(sh, limbRoot(sh, part!.id)!).length > 1 && !isPin(sh, limbRoot(sh, part!.id)) && <Btn sm icon="swap" onClick={() => reverse(part!.id)}>{t('Inverter partes')}</Btn>}{isBend(sh, part!) && <Btn sm dan icon="trash" onClick={() => unbend(part!.id)}>{t('Remover esta dobra')}</Btn>}</div>}
    {rigs && o && !linked(sh, o) && !root && <Btn sm icon="link" onClick={() => S.set({ attach: S.sel, tool: 'select', spot: null })}>{t('Prender a uma parte…')}</Btn>}
    <details className="rigWhere"><summary>{t('Onde funciona a dobra')}</summary><dl>{WHERE.map(([a, b]) => <div key={a}><dt>{t(a)}</dt><dd>{t(b)}</dd></div>)}</dl></details>
    <Hint>{t('Arraste uma parte para a girar na junta; a base move tudo. Para animar, grave a pose, mude de quadro e posicione de novo.')}</Hint>
  </Section>;
}
/** Bloco do inspetor para uma parte articulada. */
export function JointProps({ o }: { o: Obj }) {
  const S = useUI(), sh = S.shot(); if (!linked(sh, o)) return null; const up = objOf(sh, o.parent!)!, skin = o.d.joint.mode === 'skin', pin = isPin(sh, o);
  return <Section title={t(pin ? 'Junta' : 'Dobra')} open icon={pin ? 'unite' : 'joint'}>
    <div className="lbl">{t(pin ? 'Gira em «{n}».' : skin ? 'Dobra a forma «{n}».' : 'Presa à ponta de «{n}».', { n: skin ? hostOf(sh, o).name : up.name })}</div>
    {skin && <Num label={t('Suavidade')} anim={false} value={o.d.joint.soft} step={0.05} min={0} max={1} onChange={(v) => S.live((p) => { objOf(shotOf(p, S.shotId), o.id)!.d.joint.soft = v; })} onCommit={() => S.end('Suavidade da dobra')} />}
    {pin && <SeamSwitch o={o} cls="propFlex" />}
    {pin && !seamOf(o) && <FlexRange o={o} cls="propFlex" />}
    {pin && rigParts(sh, rigRoot(sh, o.id)!).filter((q) => isPin(sh, q)).length > 1 && <div className="row"><Btn sm icon="curve" onClick={() => flexAll(o.id, flexOf(o))}>{t(flexOf(o) > 0 ? 'Mesma elasticidade em toda a figura' : 'Figura toda rígida')}</Btn></div>}
    <DepthSeg o={o} />
    <div className="row" style={{ flexWrap: 'wrap' }}><Btn sm icon="pivot" onClick={() => S.set({ tool: 'joint', rigAdjust: true })}>{t('Ajustar articulações')}</Btn>{pin ? <><Btn sm icon="anchor" onClick={() => makeBase(o.id)}>{t('Fazer desta a base')}</Btn><Btn sm dan icon="apart" onClick={() => unjoin(o.id)}>{t('Separar')}</Btn></> : <Btn sm dan icon="trash" onClick={() => unbend(o.id)}>{t('Remover esta dobra')}</Btn>}</div>
    {pinned(sh, o) && <div className="lbl">{t('A posição vem da articulação: use Rotação para mexer esta parte.')}</div>}
  </Section>;
}
