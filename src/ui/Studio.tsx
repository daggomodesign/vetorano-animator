import { PuppetOptions } from './Puppet';
import { PuppetFocus, puppetActive, PUPPET_MODES } from './puppetFocus';
import {askName} from './naming';
import FoxMark from '../brand/FoxMark';
import {PartList, Precision} from './Precision';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { isDrawSafe, reviewEpisode, shotCursor, togglePlayAction, useApp, useUI, type MenuItem, type Mode, type Panel, type ToolId } from '../core/store';
import Canvas from './Canvas';
import Timeline, { Transport } from './Timeline';
import Toolbar, { TOOLS, toolName } from './Toolbar';
import PropsPanel, { ContextBar } from './Props';
import LayersPanel from './LayersPanel';
import { ProjPanel, RigPanel } from './Panels';
import LabBar, { ResourceSheet, SeqPanel } from '../lab/ui/LabBar';
import ActionFrom from '../lab/ui/ActionFrom';
import { goLab } from '../lab/store';
import TurnBar from './TurnBar';
import { KeyBadge } from './KeyDock';
import QuickBar from './QuickBar';
import RigBar from './RigBar';
import { IBtn } from './widgets';
import { t } from '../i18n';
import { MenuBar, StatusBar, fitView } from './MenuBar';
import { Ic } from './Icons';
import { ColorDockProvider, ColorDockSlot } from './ColorDock';
import { flatShots, evalShot, locateFlat } from '../engine/scene';
import { clearPreviewCache } from '../engine/scene';
import { assetURL } from '../io/assets';
import { centerPivot } from '../core/scale';
import { decodeAsset, Player } from '../io/audio';
import { copyLook, pasteLook } from './styleMenu';
import { TextAnimSheet } from './TextAnim';
import { copyKeys, deleteObjs, deleteKeys, duplicateObjs, groupAny, keyPose, pasteKeys, shotOf, topLevel } from '../core/ops';
import { TOOLS as _T } from './Toolbar';
void _T;

const MODES: [Mode, string, string][] = [['draw', 'Desenho', 'pen'], ['rig', 'Rigging', 'rig'], ['anim', 'Animação', 'key'], ['curves', 'Curvas', 'curve'], ['compose', 'Composição', 'scene']];
const PANELS: [Panel, string, string][] = [['layers', 'Camadas', 'layers'], ['props', 'Propriedades', 'props'], ['rig', 'Rigging', 'rig'], ['proj', 'Projeto', 'folder']];

// Zonas do editor. Cada uma assina só o que mostra; o Estúdio, ao refazer-se, não as arrasta consigo.
const Stage = memo(Canvas), Tools = memo(Toolbar), Quick = memo(QuickBar), Rig = memo(RigBar), Turn = memo(TurnBar), Badge = memo(KeyBadge), Context = memo(ContextBar), Time = memo(Timeline), Play = memo(Transport), Menus = memo(MenuBar), Status = memo(StatusBar), Parts = memo(PartList);
const BODY = { layers: memo(LayersPanel), props: memo(PropsPanel), rig: memo(RigPanel), proj: memo(ProjPanel) }, Lab = memo(LabBar), Sheet = memo(ResourceSheet);

function useWide() { const [w, setW] = useState(innerWidth >= 900); useEffect(() => { const f = () => setW(innerWidth >= 900); addEventListener('resize', f); return () => removeEventListener('resize', f); }, []); return w; }

function usePlayback() {
  const playing = useApp((s) => s.playing), playSpeed = useApp((s) => s.speed), scope = useApp((s) => s.playScope), repeat = useApp((s) => s.loopMode), range = useApp((s) => s.range);
  const player = useRef(new Player());
  useEffect(() => {
    const cur0 = useApp.getState();
    if (!playing || !cur0.project) {
      player.current.stop();
      const r = cur0.review; if (r && !playing) useApp.setState({ review: null, playScope: r.scope });
      return;
    }
    const S0 = useApp.getState(), project0 = S0.project!, fps = project0.fps, speed = S0.speed, sc = S0.playScope === 'all';
    let fl = flatShots(project0);
    const total = fl.reduce((a, x) => a + x.shot.dur, 0);
    const lo = S0.range ? S0.range[0] : 0, hi = S0.range ? S0.range[1] : (sc ? total - 1 : S0.shot().dur - 1), len = Math.max(1, hi - lo + 1);
    const toGlobal = (f: number, sid: string) => (fl.find((x) => x.shot.id === sid)?.start ?? 0) + f;
    let pos0 = sc ? toGlobal(S0.frame, S0.shotId) : S0.frame;
    if (S0.playEnded || pos0 < lo || pos0 >= hi + 1) pos0 = lo;
    let t0 = performance.now(), raf = 0, lastApplied = -1, alive = true, internal = false, curShot = S0.shotId;
    const aud = project0.audio; let buf: AudioBuffer | null = null;
    const startAudio = (gpos: number) => { if (buf && aud && !aud.mute && useApp.getState().loopMode !== 'pingpong') player.current.start(buf, aud.offset / fps, gpos / fps, aud.volume, undefined, speed); };
    if (aud && !aud.mute) { const d = assetURL(aud.asset); if (d) decodeAsset(aud.asset, d).then((b) => { buf = b; if (alive && useApp.getState().playing) startAudio(sc ? pos0 : toGlobal(pos0, curShot)); }).catch((e) => useApp.getState().toast('Áudio: ' + e.message, 'err')); }

    // Se a pessoa arrasta ou salta na timeline enquanto toca, o relógio acompanha o novo quadro (não puxa para trás).
    const unsub = useApp.subscribe((s, prev) => {
      if (!alive || internal || !s.playing || !s.project) return;
      if (s.frame === prev.frame && s.shotId === prev.shotId) return;
      fl = flatShots(s.project);
      pos0 = sc ? toGlobal(s.frame, s.shotId) : s.frame; t0 = performance.now(); lastApplied = Math.floor(pos0); curShot = s.shotId;
      if (s.playEnded) useApp.setState({ playEnded: false });
      startAudio(sc ? pos0 : toGlobal(pos0, curShot));
    });

    const tick = (now: number) => {
      if (!alive) return;
      const sNow = useApp.getState(), modeNow = sNow.loopMode;
      const el = ((now - t0) / 1000) * speed * fps; let pos = pos0 + Math.max(0, el);
      if (modeNow === 'pingpong') { const span = Math.max(1, hi - lo), m = Math.floor(pos - lo) % (2 * span); pos = len === 1 ? lo : lo + Math.min(m, 2 * span - m); }
      else if (pos >= hi + 1) {
        if (modeNow === 'once') {
          internal = true;
          if (sc) { const loc = locateFlat(fl, hi); if (loc) useApp.setState({ playing: false, playEnded: true, frame: loc.f, shotId: loc.fs.shot.id }); else useApp.setState({ playing: false, playEnded: true }); }
          else useApp.setState({ playing: false, playEnded: true, frame: hi });
          internal = false;
          player.current.stop();
          return;
        }
        pos = lo + ((pos - lo) % len); pos0 = pos; t0 = now; startAudio(sc ? pos : toGlobal(pos, curShot));
      }
      const f = Math.floor(pos);
      if (f !== lastApplied) {
        lastApplied = f;
        internal = true;
        if (sc) {
          const loc = locateFlat(fl, f);
          if (loc && loc.fs.shot.id !== useApp.getState().shotId) useApp.setState({ ...shotCursor(loc.fs.shot.id, loc.f) });
          else if (loc) useApp.setState({ frame: loc.f });
        } else useApp.setState({ frame: f });
        internal = false;
      }
      raf = requestAnimationFrame(tick);
    };
    internal = true;
    if (pos0 !== (sc ? toGlobal(S0.frame, S0.shotId) : S0.frame)) {
      if (sc) { const loc = locateFlat(fl, pos0); if (loc) useApp.setState({ frame: loc.f, shotId: loc.fs.shot.id }); }
      else useApp.setState({ frame: pos0 });
    }
    lastApplied = Math.floor(pos0); curShot = useApp.getState().shotId;
    internal = false;
    raf = requestAnimationFrame(tick);
    return () => { alive = false; cancelAnimationFrame(raf); unsub(); player.current.stop(); };
  }, [playing, playSpeed, scope, repeat, range]);
}

function useKeys() {
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement; if (el.matches?.('input,textarea,select') && e.key !== 'Escape') return;
      const S = useApp.getState(); if (S.screen !== 'studio' || !S.project || S.dialog) return; const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
      if(S.menu)return;
      if(S.candidates){if(k==='escape') S.set({candidates:null}); return;}
      const shot = shotOf(S.project, S.shotId);
      if (ctrl && k === 'z') { e.preventDefault(); e.shiftKey ? S.doRedo() : S.doUndo(); return; }
      if (ctrl && k === 'y') { e.preventDefault(); S.doRedo(); return; }
      if(S.penActive&&k!=='escape'){if(k==='enter')dispatchEvent(new CustomEvent('va-pen',{detail:'finish'}));return;}
      if (ctrl && k === 's') { e.preventDefault(); S.saveNow(t('Ponto manual')); return; }
      if (ctrl && k === 'd') { e.preventDefault(); dispatchEvent(new CustomEvent('va-cmd', { detail: 'dup' })); return; }
      if (ctrl && k === 'g') { e.preventDefault(); let g: string | null = null; S.mutate('Agrupar', (p) => { g = groupAny(shotOf(p, S.shotId), p.fps, S.frame, S.sel); }); if (g) S.set({ sel: [g] }); return; }
      if (ctrl && e.altKey && (k === 'c' || k === 'v')) { e.preventDefault(); k === 'c' ? copyLook() : pasteLook(); return; }
      if (ctrl && k === 'c') { if (S.keySel.length) { e.preventDefault(); S.set({ clip: copyKeys(shot, S.keySel) }); S.toast(t('Keyframes copiados')); } return; }
      if (ctrl && k === 'v') { if (S.clip.length) { e.preventDefault(); let out: any[] = []; S.mutate('Colar keyframes', (p) => { out = pasteKeys(shotOf(p, S.shotId), S.clip, S.frame, S.sel[0]); }); S.set({ keySel: out }); } return; }
      if (ctrl) return;
      if (e.code === 'Space') { e.preventDefault(); if(S.mode==='draw')return; togglePlayAction(); return; }
      if (k === 'arrowright') { S.set({ playing: false }); S.setFrame(S.frame + 1); return; } if (k === 'arrowleft') { S.set({ playing: false }); S.setFrame(S.frame - 1); return; }
      if (k === 'home') { S.set({ playing: false }); S.setFrame(S.range ? S.range[0] : 0); return; } if (k === 'end') { S.set({ playing: false }); S.setFrame(S.range ? S.range[1] : shot.dur - 1); return; }
      if (k === 'delete' || k === 'backspace') { dispatchEvent(new CustomEvent('va-cmd', { detail: 'del' })); return; }
      if (k === 'escape') { if (S.penActive) dispatchEvent(new CustomEvent('va-pen', { detail: 'cancel' })); else S.set(S.pivotEdit ? { pivotEdit: false } : S.textFx ? { textFx: false } : S.keyEdit ? { keyEdit: null } : S.join ? { join: null, tool: S.join.back === 'join' ? 'select' : S.join.back } : S.spot || S.attach || S.rigAdjust ? { spot: null, attach: null, rigAdjust: false } : { sel: [], nodeSel: [], nodeSegment: null, keySel: [], menu: null }); return; }
      if (k === 'enter' && S.penActive) { dispatchEvent(new CustomEvent('va-pen', { detail: 'finish' })); return; }
      if (k === 'm' && ['draw', 'rig', 'anim', 'compose'].includes(S.mode)) { S.set({ puppet: !S.puppet, puppetOpen: [], ...(!S.puppet && S.mode === 'anim' ? { precision: false, parts: false, keyEdit: null } : {}) }); return; }
      if (k === 'k') { if (isDrawSafe(S)) { S.toast(t('Modo Desenho não cria keyframes. Troque para Animação para gravar poses.')); return; } if (S.sel.length) S.mutate('Keyframe de pose', (p) => keyPose(shotOf(p, S.shotId), evalShot(shot, S.frame, S.project!.fps), S.sel, S.frame)); return; }
      const tool = (Object.entries(TOOLS) as [ToolId, any][]).find(([, v]) => v.key === k); if (tool) S.set({ tool: tool[0] });
    };
    const cmd = (e: Event) => {
      const S = useApp.getState(); if (!S.project) return; const d = (e as CustomEvent).detail;
      if (d === 'dup' && S.sel.length) { let n: string[] = []; S.mutate('Duplicar', (p) => { n = duplicateObjs(shotOf(p, S.shotId), S.sel, 24, { frame: S.frame, fps: p.fps }); }); S.set({ sel: n }); }
      if (d === 'del') {
        if (S.tlTab !== 'curves' && S.bottom === 'detail' && S.keySel.length) { S.mutate('Apagar keyframes', (p) => deleteKeys(shotOf(p, S.shotId), S.keySel)); S.set({ keySel: [] }); }
        else if (S.tool === 'node' && S.nodeSel.length && S.sel.length === 1) { /* nós: usar a barra de nós */ S.toast(t('Use o botão «Remover nós» na barra.')); }
        else if (S.sel.length) { const ids = topLevel(shotOf(S.project, S.shotId), S.sel); S.mutate('Apagar', (p) => deleteObjs(shotOf(p, S.shotId), ids, S.frame, S.project!.fps)); S.set({ sel: [] }); }
      }
    };
    addEventListener('keydown', f); addEventListener('va-cmd', cmd);
    return () => { removeEventListener('keydown', f); removeEventListener('va-cmd', cmd); };
  }, []);
}

const TUTORIAL: [string, (s: any, shot: any) => boolean][] = [
  ['Escolha a ferramenta Retângulo e arraste no palco para desenhar uma forma.', (_s, sh) => sh.objects.some((o: any) => o.type === 'rect')],
  ['Com a ferramenta Seleção (V), toque na forma para a selecionar. Use as alças para a escalar ou rodar.', (s) => s.tool === 'select' && s.sel.length > 0],
  ['Entre em Animação, ative «Auto-key» na timeline, avance para o quadro 25 (→ ou toque na barra) e mova a forma: criou animação!', (s, sh) => s.sel.some((id: string) => Object.values(sh.tracks[id] || {}).some((tr: any) => tr.k.length >= 2))],
  ['Prima Reproduzir ou Espaço para reproduzir a animação.', (s) => s.playing],
  ['Abra o Creator Lab, monte um personagem, escolha «Andar» e toque em «Levar para o editor».', (_s, sh) => sh.objects.some((o: any) => o.d.character)],
  ['Abra o menu ⋯ → Exportar para ver os formatos disponíveis neste dispositivo.', (s) => s.dialog === 'export'],
];
function Tutorial() {
  const S = useUI(); const i = S.tutorial; const shot = shotOf(S.project!, S.shotId); const played = useRef(false); if (S.playing) played.current = true;
  useEffect(() => { if (i >= 0 && i < TUTORIAL.length && (TUTORIAL[i][1](S, shot) || (i === 3 && played.current))) { const id = setTimeout(() => S.set({ tutorial: i + 1 }), 500); return () => clearTimeout(id); } });
  if (i < 0 || !S.settings.learn) return null;
  const done = i >= TUTORIAL.length;
  return (
    <div style={{ position: 'fixed', top: 'calc(var(--ctl) + 10px)', left: 8, right: 8, margin: '0 auto', maxWidth: 430, zIndex: 40, background: 'var(--panel)', color: 'var(--ink)', borderRadius: 3, padding: '10px 12px', border: '1px solid var(--line)', boxShadow: '0 4px 14px rgba(20,14,28,.18)' }} role="status">
      <div className="row"><b style={{ flex: 1 }}>{done ? t('Tutorial concluído!') : `${t('Tutorial')} ${i + 1}/${TUTORIAL.length}`}</b><button className="btn sm" onClick={() => S.set({ tutorial: -1 })}>{done ? t('Fechar') : t('Sair')}</button>{!done && <button className="btn sm" onClick={() => S.set({ tutorial: i + 1 })}>{t('Saltar')}</button>}</div>
      <div style={{ marginTop: 4, lineHeight: 1.4 }}>{done ? t('Consulte o Manual para as restantes funcionalidades: rigging, IK, câmaras, áudio, exportação.') : t(TUTORIAL[i][0])}</div>
    </div>
  );
}

function usePinchGuard() {
  // Impede o zoom da página inteira por pinça/gesto fora do palco (o palco trata a sua própria pinça).
  useEffect(() => {
    const o: AddEventListenerOptions = { passive: false };
    const move = (e: TouchEvent) => { if (e.touches.length > 1 && !(e.target as Element | null)?.closest?.('.stageCanvas')) e.preventDefault(); };
    const gesture = (e: Event) => e.preventDefault();
    document.addEventListener('touchmove', move, o); document.addEventListener('gesturestart', gesture, o); document.addEventListener('gesturechange', gesture, o);
    return () => { document.removeEventListener('touchmove', move, o); document.removeEventListener('gesturestart', gesture, o); document.removeEventListener('gesturechange', gesture, o); };
  }, []);
}
/** Cabeçalho do painel no telemóvel: diz qual está aberto e fecha no ✕ ou puxando para baixo. */
function PanelHead({ icon, title }: { icon: string; title: string }) {
  const set = useApp((s) => s.set), from = useRef<number | null>(null), close = () => set({ panelOpen: false }), stop = () => { from.current = null; };
  return <header className="panelHead" onPointerDown={(e) => { if ((e.target as Element).closest('button')) return; from.current = e.clientY; e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={(e) => { if (from.current !== null && e.clientY - from.current > 34) { stop(); close(); } }} onPointerUp={stop} onPointerCancel={stop}>
    <Ic n={icon} s={16} /><b>{title}</b><button type="button" className="ib" aria-label={t('Fechar painel')} title={t('Fechar painel')} onClick={close}><Ic n="close" s={18} /></button></header>;
}


export default function Studio() {
  const S = useUI(); const wide = useWide(); const project = S.project!; usePlayback(); useKeys(); usePinchGuard();
  const studying=project.meta?.template==='ponto';
  const toldStrings=useRef(false);
  const openViewMenu = (e: React.MouseEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const items: MenuItem[] = [
      { label: t('Ajustar ao palco'), icon: 'zoomfit', run: fitView },
      { label: S.viewMode === 'camera' ? t('Voltar à vista de edição') : t('Vista da câmara'), icon: 'camera', on: S.viewMode === 'camera', run: () => S.set({ viewMode: S.viewMode === 'camera' ? 'edit' : 'camera' }) },
      ...(S.mode !== 'draw' ? [{ label: t('Onion skin'), icon: 'onion', on: S.onion.on, run: () => S.set({ onion: { ...S.onion, on: !S.onion.on } }) }] : []),
      { label: t('Grelha e snap'), icon: 'grid', sep: true, on: S.snap.grid || S.snap.show, run: () => S.set({ snap: { ...S.snap, grid: !S.snap.grid, show: !S.snap.grid } }) },
      { label: t('Guias inteligentes'), on: S.snap.smart, run: () => S.set({ snap: { ...S.snap, smart: !S.snap.smart } }) },
      { label: t('Réguas'), on: S.snap.rulers, run: () => S.set({ snap: { ...S.snap, rulers: !S.snap.rulers } }) },
      { label: t('Tamanho da grelha: {n}px', { n: S.snap.size }), run: async () => { const n = parseInt(await askName(t('Tamanho da grelha (px)'), String(S.snap.size)) || ''); if (n > 2) S.set({ snap: { ...S.snap, size: n } }); } },
      { label: t('Apagar guias do plano'), danger: true, run: () => S.mutate('Apagar guias', (p) => { shotOf(p, S.shotId).guides = []; }) },
      ...(S.mode === 'draw' ? [{ label: t('Contornos de objetos ocultos no quadro'), icon: 'eyeoff', on: S.ghostFrame, run: () => S.set({ ghostFrame: !S.ghostFrame }) }] : []),
      { label: t('Efeitos e câmara da cena no palco'), icon: 'scene', on: S.sceneFxEdit, run: () => S.set({ sceneFxEdit: !S.sceneFxEdit }) },
      { label: t('Câmara, abertura, parallax e efeitos…'), icon: 'camera', sep: true, run: () => { S.set({ panel: 'props', panelOpen: true }); setTimeout(() => { const el = document.querySelector('[data-sec="camera"]') as HTMLDetailsElement | null; if (el) { el.open = true; el.scrollIntoView({ block: 'start' }); } }, 60); } },
      { label: t('Recuperar fluidez da pré-visualização'), icon: 'lite', run: () => recoverFluidity() },
      { label: t('Modo leve (pré-visualização)'), icon: 'lite', sep: true, on: S.settings.quality === 'light', run: () => S.setSettings({ quality: S.settings.quality === 'light' ? 'full' : 'light' }) },
      { label: t('Canvas sem distrações'), icon: 'zen', run: () => S.set({ zen: true }) },
      ...(S.prevMode !== S.mode ? [{ label: t('Voltar ao modo anterior: ') + t(MODES.find((x) => x[0] === S.prevMode)![1]), icon: 'left', sep: true, run: () => S.backMode() }] : []),
    ];
    S.set({ menu: { x: r.right - 260, y: r.bottom + 6, title: t('Opções de vista'), items } });
  };
  const viewMenuActive = S.viewMode === 'camera' || S.snap.grid || S.snap.show || S.settings.quality === 'light' || (S.mode !== 'draw' && S.onion.on);
  // RC10: no telemóvel a Marionete tem uma coluna própria — régua, palco, painel de ações e timeline, sem nada por cima do desenho.
  const pupFocus = !wide && !S.zen && !S.penActive && !S.attach && S.viewMode === 'edit' && puppetActive(S);
  /** Sequência aberta: no telemóvel troca de lugar com ferramentas e painéis, e o palco fica sempre à vista. */
  const seq = S.sheet === 'seq' && !S.zen && !S.penActive, low = !!S.sheet && !S.zen && !S.penActive;
  const hadSeq = useRef(false); useEffect(() => { if (hadSeq.current === low) return; hadSeq.current = low; if (!wide) { const id = setTimeout(fitView, 90); return () => clearTimeout(id); } }, [low, wide]); // o palco muda de altura: volta a enquadrar
  const [pupSlot, setPupSlot] = useState<HTMLDivElement | null>(null);
  const [panelH, setPanelH] = useState<number | null>(() => { try { return Number(localStorage.getItem('va-panelH')) || null; } catch { return null; } }), [inspW, setInspW] = useState(() => { try { return Number(localStorage.getItem('va-inspectorW')) || 288; } catch { return 288; } });
  useEffect(() => {
    const f = () => { try { setPanelH(Number(localStorage.getItem('va-panelH')) || null); setInspW(Number(localStorage.getItem('va-inspectorW')) || 288); } catch { /* */ } };
    addEventListener('va-layout-applied', f); return () => removeEventListener('va-layout-applied', f);
  }, []);
  const focusValue = useMemo(() => ({ focus: pupFocus, slot: pupFocus ? pupSlot : null }), [pupFocus, pupSlot]);
  // Com a Marionete ligada, o painel «Editar» e a edição de chave ficam fechados (e não reaparecem sozinhos ao sair).
  useEffect(() => { if (puppetActive(S) && (S.precision || S.keyEdit)) S.set({ precision: false, keyEdit: null }); }, [S.puppet, S.mode, S.precision, S.keyEdit]);
  // Na coluna do telemóvel não há barra de ferramentas: o palco trabalha com a Seleção.
  useEffect(() => { if (pupFocus && (S.tool !== 'select' || S.parts)) S.set({ tool: 'select', parts: false }); }, [pupFocus, S.tool, S.parts]);
  const fl = flatShots(project); const cur = fl.find((x) => x.shot.id === S.shotId) ?? fl[0];
  const goMode = (m: Mode) => S.setMode(m);
  const menu = (p: { x: number; y: number }) => S.set({ menu: { x: p.x, y: p.y - 6, title: t('Opções do projeto'), items: [
    { label: t('Guardar e voltar aos projetos'), icon: 'left', run: () => S.closeProject() },
    { label: t('Guardar + ponto de restauro'), icon: 'save', run: () => S.saveNow(t('Ponto manual')) }, { label: t('Versões e recuperação…'), icon: 'undo', run: () => S.openDialog('recover', { id: project.id }) },
    { label: t('Exportar…'), icon: 'export', sep: true, run: () => S.set({ playing: false, dialog: 'export' }) }, { label: t('Importar SVG / projeto…'), icon: 'import', run: () => S.set({ playing: false, dialog: 'import' }) }, { label: t('Creator Lab…'), icon: 'lab', sep: true, run: () => goLab() }, { label: t('Acervo: objetos, cenários e efeitos…'), icon: 'lib', run: () => S.set({ sheet: 'acervo', panelOpen: wide && S.panelOpen }) }, { label: t('Elenco e movimentos…'), icon: 'chars', run: () => S.set({ sheet: 'elenco', panelOpen: wide && S.panelOpen }) },
    { label: t('Rever animação completa'), icon: 'play', sep: true, run: reviewEpisode },
    ...(studying ? [{ label: t('Estudar o curta'), icon: 'film', run: () => { if (S.penActive) return S.toast(t('Termine o caminho primeiro.')); S.set({ playing: false, dialog: 'study' }); } }] : []),
    { label: t('Preferências…'), icon: 'props', sep: true, run: () => S.openDialog('settings') }, { label: t('Manual…'), icon: 'help', run: () => S.openDialog('docs') }, { label: t('Tutorial interativo'), icon: 'info', run: () => (S.setSettings({ learn: true }), S.set({ tutorial: 0 })) },
  ] } });
  const Body = BODY[S.panel as keyof typeof BODY] ?? BODY.proj;
  const panelBody = S.penActive?<p style={{padding:14}}>{t('Conclua ou cancele o caminho para editar o painel.')}</p>:<Body />;
  const tabs = (
    <div className={'panelTabs'+(wide&&!S.panelOpen?' rail':'')} role="toolbar" aria-label={t('Painéis')}>
      {PANELS.map(([id,l,ic])=><IBtn key={id} icon={ic} label={t(l)} title={S.panel===id&&S.panelOpen?t('Fechar {n}',{n:t(l)}):t(l)} text={t(l)} on={S.panel===id&&S.panelOpen} onClick={()=>S.set({panel:id,...(!wide?{bottom:'compact' as const}:{}),panelOpen:S.panel!==id||!S.panelOpen,precision:false,...(S.sheet&&!wide?{sheet:null}:{})})}/>)}
      {S.panelOpen&&wide&&<IBtn icon="close" className="tabClose" label={t('Fechar painel')} onClick={()=>S.set({panelOpen:false})}/>}

    </div>
  );
  const toggleParts = useMemo(() => <button className={'btn sm partsSwitch '+(S.parts?'pri':'')} aria-pressed={S.parts} disabled={S.penActive} title={t('Selecionar e transformar partes internas')} onClick={()=>S.set({parts:!S.parts,candidates:null,...(!S.parts?{tool:'select' as const}:{} )})}>Partes</button>, [S.parts, S.penActive]);
  // Marionete: cordas com o nome de cada parte, no Desenho e no Rigging.
  const strings=S.mode==='draw'||S.mode==='rig'||S.mode==='compose'||S.mode==='anim',flipStrings=()=>{S.set({puppet:!S.puppet,puppetOpen:[],...(!S.puppet&&S.mode==='anim'?{precision:false,parts:false,keyEdit:null,tool:'select' as const}:{})});if(!S.puppet&&!toldStrings.current){toldStrings.current=true;S.toast(t(wide?'Toque num nome para escolher a parte; puxe-o para dentro do palco para mexer nela. A pega ⠿ muda a régua de lugar.':'Toque numa parte para a escolher e arraste no palco para posar. «Sair» volta à edição.'));}};
  // O interruptor flutuante só aparece onde a barra da timeline não tem já o botão da Marionete (sem botões repetidos).
  const barHasPuppet = (S.mode === 'anim' || S.mode === 'compose') && S.bottom === 'compact' && !(S.panelOpen && S.mode !== 'anim');
  const viewBtns = (<>{wide&&strings&&<button className={'btn sm puppetBtn '+(S.puppet?'pri':'')} aria-pressed={S.puppet} title={t('Marionete: cordas com o nome de cada parte (M)')} onClick={flipStrings}><Ic n="puppet" s={15}/>{t('Marionete')}</button>}{wide&&S.mode==='draw'&&toggleParts}
      <IBtn icon="camera" label={S.viewMode === 'camera' ? t('Voltar à vista de edição') : t('Vista da câmara')} on={S.viewMode === 'camera'} fam="cam" onClick={() => S.set({ viewMode: S.viewMode === 'camera' ? 'edit' : 'camera' })} sm />
      <IBtn icon="grid" label={t('Grelha/snap (pressão longa: guias, réguas)')} on={S.snap.grid || S.snap.show} onClick={() => S.set({ snap: { ...S.snap, grid: !S.snap.grid, show: !S.snap.grid } })} onLong={(p) => S.set({ menu: { x: p.x, y: p.y, items: [{ label: (S.snap.rulers ? '✓ ' : '') + t('Réguas'), run: () => S.set({ snap: { ...S.snap, rulers: !S.snap.rulers } }) }, { label: (S.snap.smart ? '✓ ' : '') + t('Guias inteligentes'), run: () => S.set({ snap: { ...S.snap, smart: !S.snap.smart } }) }, { label: (S.snap.show ? '✓ ' : '') + t('Mostrar grelha'), run: () => S.set({ snap: { ...S.snap, show: !S.snap.show } }) }, { label: t('Tamanho da grelha: {n}px', { n: S.snap.size }), run: async () => { const n = parseInt(await askName(t('Tamanho da grelha (px)'), String(S.snap.size)) || ''); if (n > 2) S.set({ snap: { ...S.snap, size: n } }); } }, { label: t('Apagar guias do plano'), danger: true, run: () => S.mutate('Apagar guias', (p) => { shotOf(p, S.shotId).guides = []; }) }] } })} sm />
      <button className="btn sm" title={t('Ajustar ao palco')} onClick={fitView}>{t('Ajustar')}</button>
      <IBtn icon="lite" on={S.settings.quality === 'light'} label={t('Modo leve (pré-visualização)')} fam="rig" onClick={() => S.setSettings({ quality: S.settings.quality === 'light' ? 'full' : 'light' })} sm />
      <IBtn icon="zen" label={t('Canvas sem distrações')} onClick={() => S.set({ zen: true })} sm />
  </>);
  const modeRow = !wide && (
    <div className="modes" role="tablist" aria-label={t('Modos')}>
      {MODES.map(([m, l, ic]) => <button key={m} title={t(l)} aria-label={t(l)} role="tab" aria-selected={S.mode === m} className={`modeb ${S.mode === m ? 'on' : ''}`} onClick={() => goMode(m)}><Ic n={ic} s={S.settings.iconSize} />{S.settings.modeLabels&&<span>{t(l)}</span>}</button>)}
      <button type="button" className="modeb labEntry" title="Creator Lab" aria-label="Creator Lab" onClick={() => goLab()}><Ic n="lab" s={S.settings.iconSize} />{S.settings.modeLabels&&<span>{t('Lab')}</span>}</button>
    </div>
  );
  const shotPicker = <select className="inp studio-shot" value={S.shotId} onChange={e => S.setShot(e.target.value)} aria-label={t('Plano')} disabled={S.penActive}>
    {fl.map(x => <option key={x.shot.id} value={x.shot.id}>{studying ? x.shot.name : x.scene.name.split('—')[0] + ' · ' + x.shot.name}</option>)}
  </select>;
  const top = !S.zen && <>
    <header className="editor-heading projectTools">
      <button className="editor-brand" aria-label={t('Gestor de projetos')} title={t('Voltar ao estúdio')} onClick={() => S.closeProject()}><FoxMark size={wide ? 22 : 27} />{!wide && <span>Vetorano <em>Animator</em></span>}</button>
      {wide && <><Menus /><i className="editor-divider" /><button className="crumb" onClick={() => S.closeProject()}>{t('Projetos')}</button><i className="crumbSep" aria-hidden="true">/</i></>}
      <button className="project-name" aria-label={t('Nome do projeto')} title={project.name} onClick={async () => { const name = await askName(t('Nome do projeto'), project.name); if (name) S.mutate('Renomear projeto', p => { p.name = name; }); }}>{project.name}</button>
      {!wide && shotPicker}
      <div className="editor-actions">
        <span className="editor-save-state"><i className={S.dirty ? 'unsaved' : ''} />{t(S.saving ? 'A guardar…' : S.dirty ? 'Alterado' : 'Guardado')}</span>
        <IBtn icon="undo" label={t('Desfazer (Ctrl+Z)')} onClick={() => S.doUndo()} disabled={S.penActive?!S.penCount:!S.undo.length} sm />
        <IBtn icon="redo" label={t('Refazer (Ctrl+Shift+Z)')} onClick={() => S.doRedo()} disabled={S.penActive?!S.penFuture:!S.redo.length} sm />
        <IBtn icon="save" label={t('Guardar (Ctrl+S)')} on={S.dirty} onClick={() => S.saveNow(t('Ponto manual'))} sm dot={S.saving} />
        {wide && <button className="btn pri editor-export" onClick={() => S.openDialog('export')}><Ic n="export" s={14} />{t('Exportar')}</button>}
        {!wide && <IBtn icon="menu" label={t('Menu')} onClick={e => { const r = e.currentTarget.getBoundingClientRect(); menu({ x: r.left, y: r.bottom }); }} sm />}
      </div>
    </header>
    {wide ? <div className="studio-modebar">
      <div className="desktopModes" role="group" aria-label={t('Modos')}>{MODES.map(([m, l, ic]) => <button key={m} className={'modeb' + (S.mode === m ? ' on' : '')} aria-label={t(l)} title={t(l)} aria-pressed={S.mode === m} onClick={() => goMode(m)}><Ic n={ic} s={S.settings.iconSize} />{S.settings.modeLabels && <span>{t(l)}</span>}</button>)}<button type="button" className="modeb labEntry" title="Creator Lab" aria-label="Creator Lab" onClick={() => goLab()}><Ic n="lab" s={S.settings.iconSize} />{S.settings.modeLabels && <span>Creator Lab</span>}</button></div>
      {S.prevMode !== S.mode && <IBtn icon="left" label={t('Voltar ao modo anterior: ') + t(MODES.find(x => x[0] === S.prevMode)![1])} sm onClick={() => S.backMode()} />}
      <div className="view-group" role="group" aria-label={t('Vista')}>{viewBtns}</div>{shotPicker}
    </div> : !pupFocus && modeRow}
  </>;
  const bottomBar = S.mode==='draw'?null:(!wide && !pupFocus && S.panelOpen && S.mode!=='anim') || S.bottom === 'closed' ? (
    <div className="bar transportOnly" style={{ borderTop: '1px solid var(--line)' }}><IBtn icon="chevU" label={t('Mostrar timeline')} onClick={() => S.set({ bottom: S.mode==='curves'&&!S.panelOpen?'detail':'compact', panelOpen:false })} sm /><Play /></div>
  ) : <Time />;
  const fitOnce = useRef(false);
  useEffect(() => { if (!fitOnce.current) { fitOnce.current = true; setTimeout(() => { const el = document.querySelector('.stageCanvas > svg') as SVGElement | null; if (el) S.set({ view: { x: project.width / 2, y: project.height / 2, rot: 0, zoom: Math.min((el.clientWidth || 800) / project.width, (el.clientHeight || 500) / project.height) * 0.92 } }); }, 60); } /* eslint-disable-next-line */ }, []);
  void cur;
  return (
    <PuppetFocus.Provider value={focusValue}><ColorDockProvider mobile={!wide}><div className="app studio" data-mode={S.mode} data-pupfocus={pupFocus || undefined}>
      {top}
      <div style={{ display: 'flex', flex: 1, minHeight: 0 }}>
        {wide && !S.zen && <aside className="desktop-toolrail"><Tools /></aside>}
        <div className="editColumn" data-pupfocus={pupFocus || undefined} style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, position: 'relative' }}>
          <div className="stageArea"><Stage />
          {S.zen && <div style={{ position: 'absolute', top: 8, right: 8, display: 'flex', gap: 4, background: 'var(--panel)', borderRadius: 3, border: '1px solid var(--line)', padding: 2 }}><IBtn icon="play" label={t('Reproduzir')} on={S.playing} onClick={() => S.set({ playing: !S.playing })} sm /><IBtn icon="collapse" label={t('Sair do modo sem distrações')} onClick={() => S.set({ zen: false })} sm /></div>}
          {!wide && !pupFocus && !S.zen && !(S.playing&&S.review) && <div className="vtoolsCompact" role="toolbar" aria-label={t('Vista')}>
            <IBtn icon="zoomfit" label={t('Ajustar ao palco')} onClick={fitView} sm />
            <IBtn icon="more" label={t('Opções de vista')} on={viewMenuActive} dot={viewMenuActive} onClick={openViewMenu} sm />
          </div>}
          {strings&&!S.zen&&!S.playing&&S.viewMode==='edit'&&!pupFocus&&(S.puppet?S.settings.pupLay==='loose':!wide&&!barHasPuppet)&&<div className="puppetDock">{!wide&&<button type="button" className="puppetSwitch" aria-pressed={S.puppet} aria-label={t('Marionete')} title={t('Marionete')} onClick={flipStrings}><Ic n="puppet" s={21}/>{S.puppet&&<span>{t('Marionete')}</span>}</button>}{S.puppet&&<PuppetOptions set={S.settings} onChange={S.setSettings} moved={Object.keys(S.puppetSpots).length} onReset={()=>S.set({puppetSpots:{}})}/>}</div>}
          {pupFocus && <Lab />}{!pupFocus && <><Turn /><Lab /><Badge />{!S.zen && !S.pivotEdit && <Rig />}</>}
          {!S.zen && !S.pivotEdit && !(low && !wide) && <Quick />}
          {wide && <Sheet />}
          {wide && <TextAnimSheet />}
          {S.pivotEdit&&!pupFocus&&!S.playing&&S.sel.length===1&&<div className="quickBar pivotFloat" data-side="bottom" role="toolbar" aria-label={t('Editar pivô')}><span>{t('Arraste o ponto vermelho')}</span><button className="btn" onClick={()=>S.mutate('Centrar pivô',p=>{centerPivot(shotOf(p,S.shotId),evalShot(S.shot(),S.frame,S.project!.fps),S.sel[0]);})}>{t('Centrar')}</button><button className="btn pri" onClick={()=>S.set({pivotEdit:false})}>{t('Concluir')}</button></div>}
          {!S.zen&&S.penActive&&<div className="quickBar penFloat" data-side="bottom" role="toolbar" aria-label={t('Caminho em andamento')}>
            <span aria-live="polite" className="penCount">{S.penCount} {t('nós')}</span>
            <button className="btn" disabled={S.penCount<3} onClick={()=>dispatchEvent(new CustomEvent('va-pen',{detail:'close'}))}>{t('Fechar caminho')}</button>
            <button className="btn pri" disabled={S.penCount<2} onClick={()=>dispatchEvent(new CustomEvent('va-pen',{detail:'finish'}))}>{t('Concluir')}</button>
            <button className="btn" onClick={()=>dispatchEvent(new CustomEvent('va-pen',{detail:'cancel'}))}>{t('Cancelar')}</button>
          </div>}
          </div>
          {seq && <SeqPanel />}{low && S.sheet === 'from' && <ActionFrom />}{!wide && <Sheet />}
          {pupFocus && <div className="pupSlot" ref={setPupSlot} />}
          {pupFocus && PUPPET_MODES.includes(S.mode) && bottomBar}
          {!S.zen && !pupFocus && <>
            {!(seq || (low && !wide)) && !S.precision && !(S.mode !== 'draw' && (S.tool === 'joint' || S.tool === 'join')) && (S.tool!=='select'||(S.mode==='draw'&&!!S.sel.length))&&<Context />}
            {!wide && <TextAnimSheet />}
            {!wide && <ColorDockSlot />}
            {/* Ferramenta Pivô com um objeto: joystick de pivô sempre disponível, mesmo com painel aberto */}
            {S.tool==='pivot'&&S.sel.length===1&&S.viewMode==='edit'&&!S.penActive&&<section className="compactVA pivotPad" aria-label={t('Joystick do pivô')}><Precision key={'pv'+S.sel[0]} pivotOnly/></section>}
            {!wide && !low && S.panelOpen && <div className="panel mobilePanel" data-panel={S.panel} style={{ height: S.panel === 'layers' ? 'auto' : panelH ? panelH : S.panel === 'props' ? 'clamp(200px,30dvh,310px)' : 'clamp(160px,25dvh,250px)', borderLeft: 0, borderTop: '1px solid var(--line)', display: 'flex', flexDirection: 'column' }}>
              {S.panel !== 'layers' && <div className="panelResGrip" role="separator" aria-label={t('Redimensionar painel')} title={t('Arraste para mudar a altura do painel')} onPointerDown={(e) => { e.preventDefault(); const y0 = e.clientY, h0 = e.currentTarget.parentElement!.getBoundingClientRect().height; e.currentTarget.setPointerCapture(e.pointerId); const mv = (ev: PointerEvent) => setPanelH(Math.max(130, Math.min(Math.round(innerHeight * 0.68), Math.round(h0 + (y0 - ev.clientY))))); const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); try { const h = document.querySelector('.mobilePanel')?.clientHeight; if (h) localStorage.setItem('va-panelH', String(h)); } catch { /* */ } }; addEventListener('pointermove', mv); addEventListener('pointerup', up); }} />}{S.panel!=='layers'&&(()=>{const [,l,ic]=PANELS.find(([id])=>id===S.panel)??PANELS[0];return <PanelHead icon={ic} title={t(l)}/>})()}{panelBody}</div>}
            {bottomBar}
            {!wide && S.mode==='draw' && !S.panelOpen && <div className="drawStatus" aria-live="polite"><span>{toolName(S.tool)}</span>{S.parts&&<b>{S.tool==='select'?'Partes ativo':'Partes em pausa'}</b>}</div>}
            {!wide && !low && <Tools extension={S.mode==='draw'?toggleParts:undefined} />}
            {!wide && !low && tabs}</>}
        </div>
        {wide && !S.zen && <><ColorDockSlot /><div className="panel studioInspector" style={{ width: S.panelOpen ? inspW : undefined, flex: 'none', position: 'relative' }}><div className="inspResGrip" title={t('Arrastar para redimensionar painel')} onPointerDown={(e) => { e.preventDefault(); const x0 = e.clientX, w0 = inspW; const mv = (ev: PointerEvent) => setInspW(Math.max(230, Math.min(540, Math.round(w0 + (x0 - ev.clientX))))); const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); setInspW((w) => { try { localStorage.setItem('va-inspectorW', String(w)); } catch { /* */ } return w; }); }; addEventListener('pointermove', mv); addEventListener('pointerup', up); }} /><div style={{ height: '100%', overflow: 'auto' }}>{tabs}{S.panelOpen && panelBody}</div></div></>}
      </div>
      {wide && !S.zen && <Status />}
      <Parts /><Tutorial />
      <SlowNotice />
    </div></ColorDockProvider></PuppetFocus.Provider>
  );
}

/** RC8: aviso de lentidão passageiro. Aparece uma vez por projeto e sessão, fecha sozinho ao fim de 6 s ou pelo ✕, e
 *  oferece o modo leve num toque. Antes era um elemento fixo que ficava no editor enquanto a última medida passasse de 60 ms. */
export function recoverFluidity() {
  clearPreviewCache();
  dispatchEvent(new CustomEvent('va-clear-cache'));
  const a = useApp.getState(); a.set({ perf: { render: 0 } });
  a.toast(t('Cache de pré-visualização limpa. O projeto e as chaves continuam iguais.'), 'ok');
}

function SlowNotice() {
  const ms = useApp((s) => s.perf.render), learn = useApp((s) => s.settings.learn), light = useApp((s) => s.settings.quality === 'light'), playing = useApp((s) => s.playing), pid = useApp((s) => s.project?.id ?? '');
  const [open, setOpen] = useState(false), seen = useRef(new Set<string>());
  useEffect(() => { if (!learn || light || playing || ms <= 60 || seen.current.has(pid)) return; seen.current.add(pid); setOpen(true); }, [ms, learn, light, playing, pid]);
  useEffect(() => { if (!open) return; const id = setTimeout(() => setOpen(false), 6000); return () => clearTimeout(id); }, [open]);
  useEffect(() => { if (light || playing) setOpen(false); }, [light, playing]);
  if (!open) return null;
  return <div className="toast slowNotice" role="status">
    <span>{t('Renderização lenta ({n} ms). Experimente o modo leve.', { n: ms })}</span>
    <button className="slowAct" onClick={() => { recoverFluidity(); setOpen(false); }}>{t('Limpar cache')}</button><button className="slowAct" onClick={() => { const a = useApp.getState(); a.setSettings({ quality: 'light' }); setOpen(false); }}>{t('Modo leve')}</button>
    <button className="slowX" aria-label={t('Fechar')} onClick={() => setOpen(false)}>✕</button>
  </div>;
}
