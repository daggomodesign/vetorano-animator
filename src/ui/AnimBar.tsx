// Barra contextual de animação direta: permite ajustar pose, chaves, suavização, opacidade,
// onion skin e movimentos de personagem sem abrir Propriedades ou Personagens a todo momento.
import { labActionItems } from '../lab/ui/LabBar';
import { useEffect, useMemo, useRef, useState } from 'react';
import { canAutoKey, isDrawSafe, useApp, useUI, type MenuItem } from '../core/store';
import { copyFrame, framePlan, pasteFrame } from '../core/clip';
import { flipObjs, keyPose, objOf, setInterpKeys, setProp, shotOf, toggleKey, type KeySel } from '../core/ops';
import { isBend, isPin, keyRig, linked, rigParts, rigRoot, straighten } from '../core/joints';
import { scaleCentered } from '../core/scale';
import { descendants, evalShot, previewShot } from '../engine/scene';
import { setKey } from '../engine/anim';
import { applyMotion, applyPose, FACE_POSES, MOTIONS } from '../rig/characters';
import { charRootOf } from './Panels';
import { INTERP_LIST, INTERP_META } from './tlModel';
import { clamp } from '../core/util';
import type { InterpT, Shot } from '../core/types';
import { Ic } from './Icons';
import { t } from '../i18n';

/** Chaves dos objetos indicados no quadro atual. */
export function selKeysAt(sh: Shot, ids: string[], f: number): KeySel[] {
  return ids.flatMap((id) => Object.entries(sh.tracks[id] || {}).filter(([, tr]) => tr.k.some((k) => k.f === f)).map(([prop]) => ({ id, prop, f })));
}

/** Copia os valores do quadro atual (da seleção ou da figura articulada) para colar noutro quadro. */
export function copyPoseAction(ids?: string[]) {
  const s = useApp.getState(), sh = s.shot();
  const baseIds = ids?.length ? ids : s.sel;
  const root = baseIds.length === 1 ? rigRoot(sh, baseIds[0]) : null;
  const target = root ? rigParts(sh, root).map((o) => o.id) : baseIds;
  const clip = copyFrame(sh, s.frame, target);
  if (!clip) {
    // Se ainda não existem chaves, grava uma pose temporária só no clipboard a partir dos valores avaliados.
    const ev = previewShot(sh, s.frame, s.project!.fps);
    const list = target.length ? target : s.sel;
    if (!list.length) return s.toast(t('Selecione um objeto ou parte primeiro.'));
    const from: { id: string; name: string }[] = [];
    const vals: { id: string; prop: string; v: any; i: InterpT }[] = [];
    for (const id of list) {
      const r = ev.byId.get(id); if (!r) continue;
      from.push({ id, name: r.o.name });
      for (const prop of linked(sh, r.o) ? ['rotation'] : ['x', 'y', 'rotation', 'scaleX', 'scaleY', 'opacity']) {
        if (typeof r.p[prop] === 'number') vals.push({ id, prop, v: r.p[prop], i: (s.settings.interp as InterpT) || 'easeInOut' });
      }
    }
    if (!vals.length) return s.toast(t('Nada para copiar neste quadro.'));
    s.set({ frameClip: { f: s.frame, from, vals } });
    return s.toast(t('Pose do Q{f} copiada. Vá a outro quadro e toque em «Colar pose».', { f: s.frame + 1 }), 'ok');
  }
  s.set({ frameClip: clip });
  s.toast(t('Pose do Q{f} copiada ({n} valores). Vá a outro quadro para colar.', { f: s.frame + 1, n: clip.vals.length }), 'ok');
}

/** Cola a pose copiada no quadro atual. */
export function pastePoseAction(ids?: string[]) {
  const s = useApp.getState();
  if (isDrawSafe(s)) return s.toast(t('Modo Desenho não cria keyframes. Troque para Animação para colar poses.'));
  const clip = s.frameClip;
  if (!clip) return s.toast(t('Copie uma pose primeiro.'));
  const sh = s.shot();
  const baseIds = ids?.length ? ids : s.sel;
  const plan = framePlan(sh, clip, baseIds);
  const useIds = plan.length ? baseIds : [];
  let keys: KeySel[] = [];
  s.mutate('Colar pose', (p) => { keys = pasteFrame(shotOf(p, s.shotId), clip, s.frame, useIds); });
  if (keys.length) {
    s.set({ keySel: keys });
    s.toast(t('Pose colada no Q{f} ({n} valores).', { f: s.frame + 1, n: keys.length }), 'ok');
  } else {
    s.toast(t('Nenhum objeto correspondente para colar esta pose.'), 'err');
  }
}

/** Grava chave de pose na seleção ou em toda a figura articulada. */
export function savePoseAction(wholeRig = false) {
  const s = useApp.getState();
  if (isDrawSafe(s)) return s.toast(t('Modo Desenho não cria keyframes. Troque para Animação para gravar poses.'));
  const sh = s.shot(), ev = evalShot(sh, s.frame, s.project!.fps);
  if (wholeRig) {
    const root = (s.sel[0] && rigRoot(sh, s.sel[0])) || sh.objects.find((o) => o.visible && !o.locked && rigParts(sh, o).length > 1);
    if (root) {
      let n = 0;
      s.mutate('Gravar pose da figura', (p) => { n = keyRig(shotOf(p, s.shotId), ev, root.id, s.frame, s.settings.interp as InterpT); });
      if (n) return s.toast(t('Pose da figura gravada no Q{f} ({n} chaves).', { f: s.frame + 1, n }), 'ok');
    }
  }
  if (!s.sel.length) return s.toast(t('Selecione um objeto ou parte.'));
  s.mutate('Keyframe de pose', (p) => keyPose(shotOf(p, s.shotId), ev, s.sel, s.frame));
  s.toast(t('Chave gravada no Q{f}.', { f: s.frame + 1 }), 'ok');
}

/** Abre menu contextual de suavização (easing) para as chaves no quadro atual ou interpolação padrão. */
export function openEasingMenu(x: number, y: number, ids?: string[]) {
  const s = useApp.getState(), sh = s.shot();
  const target = ids?.length ? ids : s.sel;
  const keys = selKeysAt(sh, target.length ? target : Object.keys(sh.tracks), s.frame);
  const current = keys.length ? sh.tracks[keys[0].id]?.[keys[0].prop]?.k.find((k) => k.f === s.frame)?.i : (s.settings.interp as InterpT);
  const items: MenuItem[] = INTERP_LIST.filter((k) => k !== 'bezier').map((k) => ({
    label: t(INTERP_META[k].label),
    hint: keys.length ? t('Aplicar às {n} chaves do Q{f}', { n: keys.length, f: s.frame + 1 }) : t('Definir como padrão das próximas chaves'),
    on: current === k,
    run: () => {
      s.setSettings({ interp: k });
      if (keys.length && !isDrawSafe(s)) {
        s.mutate('Suavização', (p) => setInterpKeys(shotOf(p, s.shotId), keys, k));
        s.toast(t('Suavização «{n}» aplicada ao Q{f}.', { n: t(INTERP_META[k].label), f: s.frame + 1 }), 'ok');
      } else {
        s.toast(t('Próximas chaves usarão «{n}».', { n: t(INTERP_META[k].label) }), 'ok');
      }
    },
  }));
  s.set({ menu: { x, y, title: keys.length ? t('Suavização · Q{f}', { f: s.frame + 1 }) : t('Suavização padrão'), items } });
}

/** Abre menu contextual rápido de movimentos e expressões do personagem sem abrir o painel Personagens. */
export function openCharQuickMenu(x: number, y: number) {
  const s = useApp.getState(), sh = s.shot();
  const root = charRootOf(sh, s.sel[0]) || sh.objects.find((o) => o.visible && o.d.character) || null;
  if (!root) return s.toast(t('Nenhum personagem encontrado neste plano.'));
  if (root.d.lab) return s.set({ menu: { x, y, title: t('Ação a partir do quadro {f}', { f: s.frame + 1 }), items: labActionItems(root.id) } });
  const face = [root, ...descendants(sh, root.id)].find((o) => o.type === 'face') ?? null;
  const drawSafe = isDrawSafe(s);
  const items: MenuItem[] = MOTIONS.slice(0, 6).map((m) => ({
    label: t(m.name),
    icon: 'play',
    hint: t('{n} quadros · loop a partir de Q{f}', { n: m.dur, f: s.frame + 1 }),
    off: drawSafe,
    run: () => {
      s.mutate('Aplicar movimento', (p) => applyMotion(shotOf(p, s.shotId), root.id, m, s.frame, 'loop'));
      s.toast(t('Movimento «{n}» aplicado no Q{f}.', { n: m.name, f: s.frame + 1 }), 'ok');
    },
  }));
  if (face) {
    items.push({
      label: t('Piscar olhos'),
      icon: 'eye',
      sep: true,
      off: drawSafe,
      hint: t('3 chaves a partir de Q{f}', { f: s.frame + 1 }),
      run: () => {
        s.mutate('Piscar', (p) => {
          const shot = shotOf(p, s.shotId);
          const tr = ((shot.tracks[face.id] ??= {}).eyeOpen ??= { k: [] });
          for (const [df, v] of [[0, 1], [2, 0], [4, 1]]) setKey(tr, s.frame + df, v, 'linear');
        });
        s.toast(t('Piscar gravado no Q{f}.', { f: s.frame + 1 }), 'ok');
      },
    });
    for (const poseName of Object.keys(FACE_POSES).slice(0, 4)) {
      items.push({
        label: t('Expressão: {n}', { n: t(poseName) }),
        icon: 'face',
        off: drawSafe,
        run: () => {
          s.mutate('Pose facial', (p) => applyPose(shotOf(p, s.shotId), face.id, FACE_POSES[poseName], s.frame));
          s.toast(t('Expressão «{n}» gravada no Q{f}.', { n: t(poseName), f: s.frame + 1 }), 'ok');
        },
      });
    }
  }
  items.push(
    {
      label: t('Inverter direção do personagem'),
      icon: 'flipH',
      sep: true,
      run: () => s.mutate('Inverter direção', (p) => { const o = objOf(shotOf(p, s.shotId), root.id); if (o) o.p.scaleX = -(o.p.scaleX ?? 1); }),
    },
    {
      label: t('Abrir Elenco e movimentos…'),
      icon: 'chars',
      run: () => s.set({ sheet: 'elenco', puppet: false }),
    },
  );
  s.set({ menu: { x, y, title: root.name, items } });
}

type SliderProp = 'rotation' | 'scale' | 'opacity';

/** Popover leve de slider de toque para ajustar Giro, Escala ou Opacidade sem cobrir o palco. */
export function QuickValuePopover({ prop, onClose }: { prop: SliderProp; onClose: () => void }) {
  const S = useUI(), sh = S.shot(), ev = previewShot(sh, S.frame, S.project!.fps);
  const id = S.sel[0], r = id ? ev.byId.get(id) : null;
  const fromRef = useRef<typeof ev | null>(null), dragging = useRef(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) onClose(); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    const tm = setTimeout(() => document.addEventListener('pointerdown', out, true), 0);
    document.addEventListener('keydown', esc, true);
    return () => { clearTimeout(tm); document.removeEventListener('pointerdown', out, true); document.removeEventListener('keydown', esc, true); };
  }, [onClose]);
  if (!r) return null;
  const auto = canAutoKey(S), drawSafe = isDrawSafe(S);
  const start = () => { if (dragging.current) return; dragging.current = true; fromRef.current = previewShot(S.shot(), S.frame, S.project!.fps); S.begin(); };
  const stop = (label: string) => { if (!dragging.current) return; dragging.current = false; fromRef.current = null; S.end(label); };

  const curRot = Math.round(r.p.rotation || 0);
  const curScale = Math.round((Math.abs(r.p.scaleX ?? 1) || 1) * 100);
  const curOp = Math.round((r.p.opacity ?? 1) * 100);
  const keyed = prop === 'scale'
    ? !!(sh.tracks[id]?.scaleX?.k.some((k) => k.f === S.frame) || sh.tracks[id]?.scaleY?.k.some((k) => k.f === S.frame))
    : !!sh.tracks[id]?.[prop]?.k.some((k) => k.f === S.frame);

  const applyVal = (v: number) => {
    const a = useApp.getState(), autoNow = canAutoKey(a), safeNow = isDrawSafe(a);
    const r0 = fromRef.current?.byId.get(id) ?? r;
    a.live((p) => {
      const shot = shotOf(p, a.shotId);
      if (prop === 'rotation') setProp(shot, id, 'rotation', v, a.frame, autoNow, a.settings.interp as InterpT, safeNow);
      else if (prop === 'opacity') setProp(shot, id, 'opacity', clamp(v / 100, 0, 1), a.frame, autoNow, a.settings.interp as InterpT, safeNow);
      else {
        const sgnX = (r0.p.scaleX ?? 1) < 0 ? -1 : 1, sgnY = (r0.p.scaleY ?? 1) < 0 ? -1 : 1;
        const f = clamp(v / 100, 0.05, 5);
        scaleCentered(shot, r0, sgnX * f, sgnY * f, a.frame, autoNow, safeNow);
      }
    });
  };
  const stepBy = (delta: number) => {
    start();
    applyVal(prop === 'rotation' ? curRot + delta : prop === 'scale' ? clamp(curScale + delta, 10, 400) : clamp(curOp + delta, 0, 100));
    stop(prop === 'rotation' ? 'Rodar' : prop === 'scale' ? 'Escalar' : 'Opacidade');
  };
  const resetVal = () => {
    start();
    applyVal(prop === 'rotation' ? 0 : 100);
    stop('Redefinir');
  };
  const toggleHere = () => {
    if (drawSafe) return S.toast(t('Modo Desenho não cria keyframes.'));
    S.mutate('Keyframe', (p) => {
      const shot = shotOf(p, S.shotId);
      if (prop === 'scale') { toggleKey(shot, id, 'scaleX', S.frame, r.p.scaleX ?? 1, S.settings.interp as InterpT); toggleKey(shot, id, 'scaleY', S.frame, r.p.scaleY ?? 1, S.settings.interp as InterpT); }
      else toggleKey(shot, id, prop, S.frame, r.p[prop], S.settings.interp as InterpT);
    });
  };

  const title = prop === 'rotation' ? t('Rotação') : prop === 'scale' ? t('Tamanho') : t('Opacidade');
  const display = prop === 'rotation' ? `${curRot}°` : prop === 'scale' ? `${curScale}%` : `${curOp}%`;
  const min = prop === 'rotation' ? -180 : prop === 'scale' ? 10 : 0;
  const max = prop === 'rotation' ? 180 : prop === 'scale' ? 300 : 100;
  const val = clamp(prop === 'rotation' ? curRot : prop === 'scale' ? curScale : curOp, min, max);
  const stepAmt = prop === 'rotation' ? 5 : 10;

  return <div ref={box} className="animQuickPop" role="dialog" aria-label={title}>
    <div className="animQuickPopHead">
      <b>{title}</b>
      <output>{display}</output>
      <button type="button" className="btn sm" onClick={resetVal}>{prop === 'rotation' ? '0°' : '100%'}</button>
      {!drawSafe && <button type="button" className={'btn sm' + (keyed ? ' pri' : '')} aria-pressed={keyed} title={t('Alternar keyframe')} onClick={toggleHere}><Ic n={keyed ? 'key' : 'keyadd'} s={14} /></button>}
      <button type="button" className="ib sm" aria-label={t('Fechar')} onClick={onClose}><Ic n="close" s={15} /></button>
    </div>
    <div className="animQuickPopBody">
      <button type="button" className="btn sm" aria-label={t('Diminuir')} onClick={() => stepBy(-stepAmt)}>−{stepAmt}</button>
      <input type="range" min={min} max={max} step={1} value={val} aria-label={title}
        onPointerDown={start} onChange={(e) => applyVal(+e.target.value)}
        onPointerUp={() => stop(title)} onPointerCancel={() => stop(title)} onKeyUp={() => stop(title)} />
      <button type="button" className="btn sm" aria-label={t('Aumentar')} onClick={() => stepBy(stepAmt)}>+{stepAmt}</button>
    </div>
    {!drawSafe && !auto && !keyed && <small className="animQuickHint">{t('Auto Key desligado: toque em ◆ para gravar neste quadro.')}</small>}
  </div>;
}

/** Faixa contextual de animação direta: aparece em Animação quando há seleção (fora da Marionete/Editar). */
export default function AnimBar() {
  const S = useUI();
  const [pop, setPop] = useState<SliderProp | null>(null);
  const sh = S.shot(), ev = useMemo(() => previewShot(sh, S.frame, S.project!.fps), [sh, S.frame, S.project]);
  useEffect(() => { setPop(null); }, [S.sel.join(','), S.mode, S.tool]);

  if (S.mode !== 'anim' || S.viewMode !== 'edit' || S.playing || S.penActive || S.precision || S.keyEdit || !S.sel.length) return null;
  if (S.tool === 'joint' || S.tool === 'join' || S.tool === 'pivot') return null;

  const one = S.sel.length === 1 ? objOf(sh, S.sel[0]) : null;
  const r = one ? ev.byId.get(one.id) : null;
  const hereKeys = selKeysAt(sh, S.sel, S.frame);
  const hasChar = !!charRootOf(sh, S.sel[0]);
  const isJoint = !!one && (isBend(sh, one) || isPin(sh, one));
  const isText = one?.type === 'text';
  const canScale = !!one && !isBend(sh, one) && one.type !== 'bone' && one.type !== 'ctrl';
  const curRot = r ? Math.round(r.p.rotation || 0) : 0;
  const curScale = r ? Math.round((Math.abs(r.p.scaleX ?? 1) || 1) * 100) : 100;
  const curOp = r ? Math.round((r.p.opacity ?? 1) * 100) : 100;

  return <div className="animBarWrap">
    {pop && <QuickValuePopover prop={pop} onClose={() => setPop(null)} />}
    <div className="bar animBar" role="toolbar" aria-label={t('Animação rápida')}>
      <button type="button" className={'animChip key' + (hereKeys.length ? ' on' : '')} aria-pressed={hereKeys.length > 0}
        title={t('Gravar pose no quadro {f} (K)', { f: S.frame + 1 })} onClick={() => savePoseAction(false)}>
        <Ic n={hereKeys.length ? 'key' : 'keyadd'} s={15} />
        <span>{hereKeys.length ? `Q${S.frame + 1} (${hereKeys.length})` : t('Chave')}</span>
      </button>

      {r && <>
        <button type="button" className={'animChip' + (pop === 'rotation' ? ' active' : '')} aria-pressed={pop === 'rotation'}
          title={t('Ajustar rotação rapidamente')} onClick={() => setPop((v) => v === 'rotation' ? null : 'rotation')}>
          <Ic n="turnPart" s={14} /><span>{curRot}°</span>
        </button>
        {canScale && <button type="button" className={'animChip' + (pop === 'scale' ? ' active' : '')} aria-pressed={pop === 'scale'}
          title={t('Ajustar tamanho rapidamente')} onClick={() => setPop((v) => v === 'scale' ? null : 'scale')}>
          <Ic n="sizePart" s={14} /><span>{curScale}%</span>
        </button>}
        <button type="button" className={'animChip' + (pop === 'opacity' ? ' active' : '')} aria-pressed={pop === 'opacity'}
          title={t('Ajustar opacidade rapidamente')} onClick={() => setPop((v) => v === 'opacity' ? null : 'opacity')}>
          <span>{t('Opac.')} {curOp}%</span>
        </button>
      </>}

      <button type="button" className="animChip" title={t('Suavização / interpolação')}
        onClick={(e) => { const b = e.currentTarget.getBoundingClientRect(); openEasingMenu(b.left, b.top - 8); }}>
        <Ic n="curve" s={14} /><span>{t(INTERP_META[(S.settings.interp as InterpT) || 'easeInOut']?.label ?? 'Suave')}</span>
      </button>

      <button type="button" className="animChip" title={t('Copiar pose deste quadro')} onClick={() => copyPoseAction()}>
        <Ic n="copy" s={14} /><span>{t('Copiar')}</span>
      </button>
      {S.frameClip && <button type="button" className="animChip accent" title={t('Colar pose copiada no quadro atual')} onClick={() => pastePoseAction()}>
        <Ic n="paste" s={14} /><span>{t('Colar')}</span>
      </button>}

      {hasChar && <button type="button" className="animChip accent" title={t('Movimentos e expressões do personagem')}
        onClick={(e) => { const b = e.currentTarget.getBoundingClientRect(); openCharQuickMenu(b.left, b.top - 8); }}>
        <Ic n="chars" s={14} /><span>{t('Movimentos')}</span>
      </button>}

      {isJoint && one && <>
        <button type="button" className={'animChip' + (S.rigPull ? ' active' : '')} aria-pressed={S.rigPull} title={t('Puxar pela ponta (dobra duas partes)')}
          onClick={() => S.set({ rigPull: !S.rigPull })}>
          <Ic n="pull" s={14} /><span>{t('Puxar 2×')}</span>
        </button>
        <button type="button" className="animChip" title={t('Endireitar articulação')}
          onClick={() => S.mutate('Endireitar', (p) => straighten(shotOf(p, S.shotId), one.id, S.frame, canAutoKey(S), isDrawSafe(S)))}>
          <Ic n="straight" s={14} /><span>{t('0°')}</span>
        </button>
      </>}

      {isText && <button type="button" className="animChip accent" title={t('Animar texto')} onClick={() => S.set({ textFx: !S.textFx })}>
        <Ic n="textAnim" s={14} /><span>{t('Animar texto')}</span>
      </button>}

      <button type="button" className={'animChip' + (S.onion.on ? ' active' : '')} aria-pressed={S.onion.on} title={t('Ligar/desligar Onion skin')}
        onClick={() => S.set({ onion: { ...S.onion, on: !S.onion.on } })}>
        <Ic n="onion" s={14} /><span>{t('Onion')}</span>
      </button>

      <button type="button" className="animChip" title={t('Espelhar horizontalmente')}
        onClick={() => S.mutate('Espelhar', (p) => flipObjs(shotOf(p, S.shotId), S.sel, 'h', S.frame, canAutoKey(S), isDrawSafe(S)))}>
        <Ic n="flipH" s={14} />
      </button>

      <button type="button" className="animChip" title={t('Abrir todas as Propriedades')}
        onClick={() => S.set({ panel: 'props', panelOpen: !(S.panelOpen && S.panel === 'props') })}>
        <Ic n="props" s={14} /><span>{t('Mais')}</span>
      </button>
    </div>
  </div>;
}
