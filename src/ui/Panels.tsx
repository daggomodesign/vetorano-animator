import { autoSceneFadeItems } from '../engine/sfx';
import { DurationFields } from './DurationField';
import { AssetCachePanel } from './Layouts';
import {InlineText} from './InlineText';
import {askName} from './naming';
import { Fragment, useEffect, useState } from 'react';
import { CinePanel } from './CinePanel';
import { SceneryPanel } from './SceneryPanel';
import { SoundPanel } from './SoundPanel';
import { TransEditor, transIcon, transName } from './TransEditor';
import { setHub, useHub, type HubTab } from './hub';
import { isDrawSafe, useUI } from '../core/store';
import { Btn, Empty, Field, Hint, IBtn, Num, Section, Seg } from './widgets';
import { Ic } from './Icons';
import { t } from '../i18n';
import { addIK, holdsLayers, instantiate, objOf, placeLayer, reparent, setProp, shotOf, toOrigin } from '../core/ops';
import { linked } from '../core/joints';
import { JointSection } from './RigBar';
import { descendants, evalShot, flatShots, newShot } from '../engine/scene';
import { applyMotion, applyPose, buildCharacter, CHAR_STYLES, captureMotion, FACE_POSES, motionToLib, MOTIONS, VISEMES, type MotionPreset } from '../rig/characters';
import { lipSync, decodeAsset } from '../io/audio';
import { assetURL } from '../io/assets';
import { putLib } from '../io/db';
import type { LibItem, Obj, Project } from '../core/types';
import { audible, soundsOf } from '../io/mixer';
import { BUILTIN_LIBRARY, thumbSVG } from '../content/library';
import { clone, uid } from '../core/util';
import { applyAction } from '../lab/ui/LabBar';
import { editInLab, goLab } from '../lab/store';
import { ACTIONS } from '../lab/motion';
import { labFace, labMouths } from '../lab/legacy';
import { setKey } from '../engine/anim';

const HUB: [HubTab, string, string][] = [['planos', 'Planos', 'film'], ['cena', 'Cenário', 'scene'], ['cam', 'Câmera', 'camera'], ['som', 'Som', 'audio']];
/** Composição: tudo o que é do filme e não de um objeto, a um toque de distância. */
export function ProjPanel() {
  const tab = useHub(); return <div style={{ overflowY: 'auto', flex: 1, minHeight: 0 }}><nav className="v1Hub" aria-label={t('Composição')}>{HUB.map(([k, n, ic]) => <button key={k} type="button" data-hub={k} className={tab === k ? 'on' : ''} aria-pressed={tab === k} onClick={() => setHub(k)}><Ic n={ic} s={17} />{t(n)}</button>)}</nav>{tab === 'planos' ? <ShotsPanel /> : tab === 'cena' ? <SceneryPanel /> : tab === 'cam' ? <CinePanel /> : <SoundPanel />}</div>;
}
function ShotsPanel() {
  const [cut, setCut] = useState<string | null>(null); const S = useUI(); const project = S.project!; const fl = flatShots(project); const cur = fl.find((x) => x.shot.id === S.shotId)!;
  const ren = async (cur0: string, cb: (n: string) => void) => { const n = await askName(t('Nome'), cur0); if (n) cb(n); };
  return (
    <div>
      {S.mode === 'compose' && <div className="row" style={{ padding: 8, flexWrap: 'wrap' }}><Btn sm icon="lib" onClick={() => S.set({ sheet: 'acervo' })}>{t('Acervo: objetos, cenários e efeitos…')}</Btn><Btn sm icon="sparkle" onClick={() => S.set({ playing: false, dialog: 'present' })}>{t('Objetos de apresentação…')}</Btn><Btn sm icon="lab" onClick={() => goLab()}>Creator Lab</Btn></div>}
      <Section title={t('Cenas e planos')} open icon="scene">
        {project.scenes.map((sc) => (
          <div key={sc.id} style={{ border: '1px solid var(--line)', borderRadius: 4 }}>
            <div className="row" style={{ background: 'var(--panel2)', padding: '2px 6px' }}><Ic n="scene" s={14} /><b style={{ flex: 1 }} onDoubleClick={() => ren(sc.name, (n) => S.mutate('Renomear cena', (p) => { p.scenes.find((x) => x.id === sc.id)!.name = n; }))}>{sc.name}</b>
              <IBtn icon="plus" sm label={t('Novo plano nesta cena')} onClick={() => { const sh = newShot('Plano ' + (sc.shots.length + 1), project.fps * 5, project.width, project.height); if (S.settings.autoSceneFade) sh.sceneFx = autoSceneFadeItems(project.fps, sh.dur); S.mutate('Novo plano', (p) => { p.scenes.find((x) => x.id === sc.id)!.shots.push(sh); }); S.setShot(sh.id); }} />
              <IBtn icon="trash" sm label={t('Apagar cena')} disabled={project.scenes.length < 2} onClick={() => { if (confirm(t('Apagar a cena «{n}» e todos os seus planos?', { n: sc.name }))) { S.mutate('Apagar cena', (p) => { p.scenes = p.scenes.filter((x) => x.id !== sc.id); }); if (sc.shots.some((x) => x.id === S.shotId)) S.setShot(fl.find((x) => x.scene !== sc)!.shot.id); } }} /></div>
            {sc.shots.map((sh, i) => { const gi = fl.findIndex((x) => x.shot.id === sh.id); return (<Fragment key={sh.id}>
              {gi > 0 && <><button type="button" className="v1Cut" data-cut={sh.id} aria-expanded={cut === sh.id} aria-label={t('Transição para «{n}»', { n: sh.name })} onClick={() => setCut(cut === sh.id ? null : sh.id)}><i dangerouslySetInnerHTML={{ __html: transIcon(sh.trIn) }} /><span>{t('Transição')}: <b>{transName(sh.trIn, project.fps)}</b></span></button>{cut === sh.id && <div className="v1CutBox"><TransEditor shotId={sh.id} /></div>}</>}
              <div className={`row ${sh.id === S.shotId ? 'row-sel' : ''}`} style={{ padding: '3px 6px', gap: 3 }} onClick={() => S.setShot(sh.id)} onDoubleClick={() => ren(sh.name, (n) => S.mutate('Renomear plano', (p) => { shotOf(p, sh.id).name = n; }))}>
                <Ic n="film" s={14} /><span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{sh.name}</span><span className="lbl">{(sh.dur / project.fps).toFixed(1)}s</span>
                <IBtn icon="up" sm label={t('Mover para cima')} disabled={i === 0} onClick={(e) => { e.stopPropagation(); S.mutate('Reordenar planos', (p) => { const a = p.scenes.find((x) => x.id === sc.id)!.shots; [a[i - 1], a[i]] = [a[i], a[i - 1]]; }); }} />
                <IBtn icon="down" sm label={t('Mover para baixo')} disabled={i === sc.shots.length - 1} onClick={(e) => { e.stopPropagation(); S.mutate('Reordenar planos', (p) => { const a = p.scenes.find((x) => x.id === sc.id)!.shots; [a[i + 1], a[i]] = [a[i], a[i + 1]]; }); }} />
                <IBtn icon="dup" sm label={t('Duplicar plano')} onClick={(e) => { e.stopPropagation(); const c = clone(sh); c.id = uid('s'); c.name += ' (cópia)'; const idmap = new Map<string, string>(); c.objects.forEach((o: Obj) => idmap.set(o.id, uid())); c.objects.forEach((o: Obj) => { o.id = idmap.get(o.id)!; if (o.parent) o.parent = idmap.get(o.parent) ?? null; if (o.d.follow) o.d.follow = idmap.get(o.d.follow) ?? o.d.follow; if (o.d.text?.onPath) o.d.text.onPath = idmap.get(o.d.text.onPath) ?? ''; }); const nt: any = {}; for (const [k, v] of Object.entries(sh.tracks)) nt[k === 'camera' ? k : idmap.get(k) ?? k] = clone(v); c.tracks = nt; c.ik = c.ik.map((q: any) => ({ ...q, id: uid('ik'), upper: idmap.get(q.upper), lower: idmap.get(q.lower), target: idmap.get(q.target) })); S.mutate('Duplicar plano', (p) => { p.scenes.find((x) => x.id === sc.id)!.shots.splice(i + 1, 0, c); }); }} />
                <IBtn icon="trash" sm label={t('Apagar plano')} disabled={fl.length < 2} onClick={(e) => { e.stopPropagation(); if (!confirm(t('Apagar o plano «{n}»?', { n: sh.name }))) return; const other = fl.find((x) => x.shot.id !== sh.id)!.shot.id; S.mutate('Apagar plano', (p) => { const sc2 = p.scenes.find((x) => x.id === sc.id)!; sc2.shots = sc2.shots.filter((x) => x.id !== sh.id); if (!sc2.shots.length && p.scenes.length > 1) p.scenes = p.scenes.filter((x) => x !== sc2); }); if (sh.id === S.shotId) S.setShot(other); }} />
              </div></Fragment>); })}
          </div>
        ))}
        <Btn sm icon="plus" onClick={() => { const sh = newShot('Plano 1', project.fps * 5, project.width, project.height); if (S.settings.autoSceneFade) sh.sceneFx = autoSceneFadeItems(project.fps, sh.dur); S.mutate('Nova cena', (p) => { p.scenes.push({ id: uid('sc'), name: 'Cena ' + (p.scenes.length + 1), shots: [sh] }); }); S.setShot(sh.id); }}>{t('Nova cena')}</Btn>
        <div className="lbl">{t('Plano {a} de {b} · início global no quadro {c}', { a: cur.idx + 1, b: fl.length, c: cur.start })}</div>
      </Section>
      <Section title={t('Cores do projeto')} icon="props">
        <div className="row" style={{ flexWrap: 'wrap', gap: 4 }}>{project.palette.map((c) => <button key={c} title={t('Tocar para usar como preenchimento; pressão longa remove')} onClick={() => S.set({ toolOpts: { ...S.toolOpts, fill: c, fillOn: true } })} onContextMenu={(e) => { e.preventDefault(); S.mutate('Remover cor', (p) => { p.palette = p.palette.filter((x) => x !== c); }); }} style={{ width: 28, height: 28, background: c, border: '1px solid var(--line)', borderRadius: 3 }} />)}</div>
      </Section>
      <Section title={t('Duração do plano atual (segundos e quadros)')} open icon="film"><DurationFields withPolicy /></Section>
      <Section title={t('Recursos, cache e memória')} icon="folder"><AssetCachePanel /></Section>
      <Section title={t('Informação do projeto')} icon="info">
        <InlineText label={t('Nome')} value={project.name} change={v=>S.mutate('Renomear projeto',p=>{p.name=v})}/>
        <div className="lbl">{project.width}×{project.height} · {project.fps} fps · {fl.reduce((a, x) => a + x.shot.dur, 0)} {t('quadros')}</div>
        <InlineText label={t('Autor')} value={project.meta.author} change={v=>S.mutate('Metadados',p=>{p.meta.author=v})}/>
        <InlineText label={t('Licença')} value={project.meta.license} change={v=>S.mutate('Metadados',p=>{p.meta.license=v})}/>
        <InlineText label={t('Notas')} value={project.meta.notes} change={v=>S.mutate('Metadados',p=>{p.meta.notes=v})} multi/>
      </Section>
    </div>
  );
}

/** Faixa que serve de voz ao plano: a que está em «só esta», a que tem nome de fala, ou a primeira que o cobre. */
function voiceOf(p: Project, shotId: string): { asset: string; offset: number } | null { const at = flatShots(p).find((x) => x.shot.id === shotId), l = audible(soundsOf(p)); if (!at || !l.length) return null; const over = l.filter((c) => c.start < at.end && (c.dur === null || c.start + c.dur * p.fps > at.start)), c = over.find((q) => /voz|fala|voice|vocal|di[aá]logo/i.test(q.name)) ?? over[0] ?? l[0]; return { asset: c.asset, offset: Math.round(c.start - c.in * p.fps) }; }
export function charRootOf(shot: any, id: string | undefined): Obj | null {
  let o = id ? objOf(shot, id) : null;
  while (o) { if (o.d.character) return o; o = o.parent ? objOf(shot, o.parent) : null; }
  return null;
}

export function RigPanel() {
  const S = useUI(); const project = S.project!; const shot = shotOf(project, S.shotId); const o = S.sel[0] ? objOf(shot, S.sel[0]) : null;
  const paths = shot.objects.filter((x) => x.type === 'path');
  return (
    <div style={{ overflowY: 'auto', flex: 1 }}>
      <JointSection />
      <Section title={t('Ossos e controladores (rig antigo)')} icon="rig">
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <Btn sm icon="bone" onClick={() => S.set({ tool: 'bone' })}>{t('Osso')}</Btn><Btn sm icon="ctrl" onClick={() => S.set({ tool: 'ctrl' })}>{t('Controlador')}</Btn><Btn sm icon="pivot" onClick={() => S.set({ tool: 'pivot' })}>{t('Pivô')}</Btn>
          <label className="row lbl"><input type="checkbox" checked={S.showRig} onChange={(e) => S.set({ showRig: e.target.checked })} />{t('Mostrar ossos')}</label>
        </div>
        <Hint>{t('Osso: arraste do pivô até à ponta. Arraste a ponta de um osso para a girar (FK). Ligue formas a ossos escolhendo o «pai» abaixo.')}</Hint>
      </Section>
      {o && !linked(shot, o) && <Section title={t('Hierarquia pai/filho')} icon="link">
        <Field label={t('Pai de «{n}»', { n: o.name })}><select className="inp" value={o.parent ?? ''} onChange={(e) => { const to = e.target.value || null; let why = ''; S.mutate('Definir pai', (p) => { const sh = shotOf(p, S.shotId), dest = to ? objOf(sh, to) : null; /* grupos: regra antiga, que protege a sobreposição; ossos e partes: prende sem deslocar */ if (dest && dest.type !== 'group') why = holdsLayers(sh, dest) ? placeLayer(sh, project.fps, S.frame, o.id, to, null) : 'Só grupos e partes com dobra podem conter camadas.'; else if (!reparent(sh, project.fps, S.frame, o.id, to)) why = placeLayer(sh, project.fps, S.frame, o.id, to, null); }); if (why) S.toast(t(why), 'err'); }}><option value="">{t('— raiz —')}</option>{shot.objects.filter((x) => x.id !== o.id && (holdsLayers(shot, x) || x.id === o.parent) && !descendants(shot, o.id).some((d) => d.id === x.id)).map((x) => <option key={x.id} value={x.id}>{x.type === 'bone' ? t('Osso')+' · ' : x.type === 'group' ? t('Grupo')+' · ' : ''}{x.name}</option>)}</select></Field>
        <div className="row"><Btn sm onClick={() => S.mutate('Pivô', (p) => { const x = objOf(shotOf(p, S.shotId), o.id)!; x.p.px = 0; x.p.py = 0; })}>{t('Repor pivô')}</Btn>{o.type === 'bone' && <Num label={t('Compr.')} anim={false} value={o.d.len ?? 50} onChange={(v) => S.mutate('Comprimento do osso', (p) => { objOf(shotOf(p, S.shotId), o.id)!.d.len = Math.max(2, v); })} />}</div>
      </Section>}
      <Section title={t('Cinemática inversa (IK de 2 ossos)')} open={shot.ik.length > 0} icon="ik">
        {shot.ik.map((c) => (
          <div key={c.id} className="row" style={{ gap: 3 }}>
            <input type="checkbox" checked={c.on} onChange={(e) => S.mutate('IK', (p) => { shotOf(p, S.shotId).ik.find((x) => x.id === c.id)!.on = e.target.checked; })} aria-label={t('Ativar IK')} />
            <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} onClick={() => S.set({ sel: [c.target] })}>{c.name}</span>
            <button className="btn sm" onClick={() => S.mutate('IK', (p) => { const x = shotOf(p, S.shotId).ik.find((q) => q.id === c.id)!; x.bend = (x.bend === 1 ? -1 : 1); })}>{t('Dobra')} {c.bend > 0 ? '↺' : '↻'}</button>
            <IBtn icon="trash" sm label={t('Apagar IK')} onClick={() => S.mutate('Apagar IK', (p) => { const sh = shotOf(p, S.shotId); sh.ik = sh.ik.filter((x) => x.id !== c.id); })} />
          </div>
        ))}
        {!shot.ik.length && <div className="lbl">{t('Sem restrições IK neste plano.')}</div>}
        <Btn sm icon="plus" onClick={() => { const [a, b] = S.sel.map((i) => objOf(shot, i)); const bone = [a, b].find((x) => x?.type === 'bone'), ctl = [a, b].find((x) => x?.type === 'ctrl'); const up = bone?.parent ? objOf(shot, bone.parent) : null; if (!bone || !ctl || !up || up.type !== 'bone') { S.toast(t('Selecione o osso INFERIOR (filho de outro osso) e um controlador.'), 'err'); return; } S.mutate('Criar IK', (p) => { addIK(shotOf(p, S.shotId), up.id, bone.id, ctl.id, `IK ${up.name} → ${bone.name}`); }); }}>{t('Criar IK da seleção')}</Btn>
        <Hint>{t('Com IK ativo, a rotação dos dois ossos é calculada para o pé/mão alcançar o controlador; anime o controlador.')}</Hint>
      </Section>
      {o && o.type === 'path' && <Section title={t('Deformação')} icon="morph"><Hint>{t('Sem malha: a deformação faz-se por «chaves de forma» (morph de curvas) nas Propriedades e por controladores.')}</Hint></Section>}
      <Section title={t('Trajetórias')} icon="route"><div className="lbl">{paths.length} {t('caminhos disponíveis; configure «Seguir caminho» nas Propriedades de um objeto.')}</div></Section>
    </div>
  );
}

function applyBodyPose(shot: any, root: Obj, data: Record<string, Record<string, number>>, frame: number) {
  const all = [root, ...descendants(shot, root.id)];
  for (const [role, props] of Object.entries(data)) { const o = all.find((x) => x.role === role); if (!o) continue; for (const [prop, v] of Object.entries(props)) setKey(((shot.tracks[o.id] ??= {})[prop] ??= { k: [] }), frame, v); }
}
export { applyBodyPose };

export function CharsPanel() {
  const S = useUI(); const project = S.project!; const shot = shotOf(project, S.shotId); const root = charRootOf(shot, S.sel[0]);
  const [userMotions, setUserMotions] = useState<MotionPreset[]>([]); const [mp, setMp] = useState('walk'); const [rep, setRep] = useState<'loop' | number>('loop');
  const lab = !!root?.d.lab, mouths = lab ? labMouths(shot, root!) : [], face = root ? [root, ...descendants(shot, root.id)].find((x) => x.type === 'face') ?? mouths[0] : null;
  useEffect(() => { import('../io/db').then((d) => d.listLib()).then((l) => setUserMotions(l.filter((x) => x.kind === 'motion').map((x) => x.data))); }, []);
  const motions = [...MOTIONS, ...userMotions];
  const at = (): [number, number] => [S.view.x, S.view.y + 140];
  const addChar = (i: number) => { const b = buildCharacter({ ...CHAR_STYLES[i], scale: 1.1 }); let ids: string[] = []; S.mutate('Inserir personagem', (p) => { ids = instantiate(shotOf(p, S.shotId), { id: 'x', kind: 'character', name: '', objects: b.objects, tracks: b.tracks, ik: b.ik, ext: [0, 0, 0, 0], license: '' }, at(), S.focus); }); S.set({ sel: ids }); };
  const lip = async () => {
    if (!face) return S.toast(t('Selecione um personagem com rosto.'), 'err'); const aud = voiceOf(project, S.shotId); if (!aud) return S.toast(t('Importe áudio no painel Projeto primeiro.'), 'err');
    try {
      const buf = await decodeAsset(aud.asset, assetURL(aud.asset)!); const fl = flatShots(project), cur = fl.find((x) => x.shot.id === S.shotId)!, start = aud.offset - cur.start;
      const f0 = Math.max(0, -start), keys = lipSync({ sampleRate: buf.sampleRate, getChannelData: (c: number) => buf.getChannelData(c) }, project.fps, 0, Math.floor(buf.duration * project.fps)).map((k) => ({ ...k, f: k.f + start })).filter((k) => k.f >= 0 && k.f < shot.dur);
      void f0; if (!keys.length) return S.toast(t('O áudio não cobre este plano.'), 'err');
      S.mutate('Lip sync automática', (p) => { const sh = shotOf(p, S.shotId); for (const target of lab ? mouths : [face]) { const tr = ((sh.tracks[target.id] ??= {}).viseme ??= { k: [] }); if (lab) { delete tr.cycle; delete tr.from; } const lo = keys[0].f, hi = keys[keys.length - 1].f; tr.k = [...tr.k.filter((k) => k.f < lo || k.f > hi), ...clone(keys)].sort((a, b) => a.f - b.f); } });
      S.toast(t('Lip sync: {n} chaves de boca criadas. Corrija manualmente nos visemas abaixo ou na timeline.', { n: keys.length }), 'ok');
    } catch (e: any) { S.toast(t('Lip sync falhou: ') + e.message, 'err'); }
  };
  const saveChar = async () => { if (!root) return; const all = [root, ...descendants(shot, root.id)], objects: Obj[] = clone(all), tracks = clone(Object.fromEntries(all.filter((o) => shot.tracks[o.id]).map((o) => [o.id, shot.tracks[o.id]]))), at = evalShot(shot, S.frame, project.fps).byId.get(root.id)!.p; objects[0].parent = null; toOrigin(objects[0], tracks, at.x, at.y); const it: LibItem = { id: uid('u'), kind: 'character', name: root.name, objects, tracks, ik: clone(shot.ik.filter((c) => all.some((o) => o.id === c.upper))), ext: [-90, -330, 90, 10], license: 'Criado pelo utilizador', tags: ['personagem'] }; await putLib(it); S.toast(t('Personagem guardado no acervo, em Meus itens (reutilizável entre projetos).'), 'ok'); };
  return (
    <div style={{ overflowY: 'auto', flex: 1 }}>
      <Section title={t('Creator Lab')} open icon="lab"><Btn pri icon="lab" onClick={() => goLab()}>{t('Criar um personagem com peças')}</Btn></Section>
      <Section title={t('Elenco pronto (um perfil)')} open icon="chars">
        <div className="castGrid">{CHAR_STYLES.map((s, i) => { const it = BUILTIN_LIBRARY.find(x => x.id === 'char-' + i); return <button key={s.name} onClick={() => addChar(i)} title={s.name} aria-label={t('Inserir') + ' ' + s.name}>{it && <span dangerouslySetInnerHTML={{ __html: thumbSVG(it, 96) }} />}<b>{s.name.split(' ')[0]}</b></button>; })}</div>
        <Hint>{t('Personagens prontos, com as partes unidas por juntas: ombros, cotovelos, pulsos, ancas, joelhos e tornozelos. Arraste uma parte no Rigging para a posar.')}</Hint>
      </Section>
      {!root ? <Empty>{t('Selecione um personagem (ou uma das suas partes) para ver ciclos, poses e lip sync.')}</Empty> : <>
        <Section title={`${t('Personagem')}: ${root.name}`} open icon="chars">
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <Btn sm onClick={() => S.mutate('Inverter', (p) => { const x = objOf(shotOf(p, S.shotId), root.id)!; x.p.scaleX = -x.p.scaleX; })}>{t('Inverter direção')}</Btn>
            <Btn sm onClick={saveChar}>{t('Guardar no acervo')}</Btn>
          </div>
          {shot.ik.some((c) => descendants(shot, root.id).some((d) => d.id === c.upper)) && <div className="lbl">{t('IK rápido')}</div>}
          <div className="row" style={{ flexWrap: 'wrap' }}>{shot.ik.filter((c) => descendants(shot, root.id).some((d) => d.id === c.upper)).map((c) => <button key={c.id} className={`chip ${c.on ? 'on' : ''}`} onClick={() => S.mutate('IK', (p) => { const x = shotOf(p, S.shotId).ik.find((q) => q.id === c.id)!; x.on = !x.on; })}>{c.name}</button>)}</div>
        </Section>
        {lab && <Section title={t('Ações do Creator Lab')} open icon="play"><div className="row" style={{ flexWrap: 'wrap' }}>{ACTIONS.map((a) => <Btn key={a.id} sm icon={a.icon} onClick={() => { if (isDrawSafe(S)) return S.toast(t('Modo Desenho não cria animações. Troque para Animação ou Composição para aplicar.')); applyAction(root.id, a.id, S.frame); }}>{t(a.n)}</Btn>)}</div><Btn sm icon="lab" onClick={() => editInLab(root.id)}>{t('Editar no Creator Lab')}</Btn></Section>}
        {!lab && <Section title={t('Ciclos e movimentos')} open icon="rig">
          <select className="inp" value={mp} onChange={(e) => setMp(e.target.value)}>{motions.map((m) => <option key={m.id} value={m.id}>{m.name}{m.builtin ? '' : ' ★'} ({m.dur}q)</option>)}</select>
          <Seg value={rep === 'loop' ? 'loop' : 'n'} opts={[['loop', t('Ciclo infinito')], ['n', t('Repetições')]]} onChange={(v) => setRep(v === 'loop' ? 'loop' : 2)} />
          {rep !== 'loop' && <Num label={t('Vezes')} anim={false} dec={0} value={rep} min={1} max={50} onChange={(v) => setRep(Math.max(1, Math.round(v)))} />}
          <Btn pri icon="play" onClick={() => { if (isDrawSafe(S)) return S.toast(t('Modo Desenho não cria animações. Troque para Animação ou Composição para aplicar.')); const m = motions.find((x) => x.id === mp)!; S.mutate('Aplicar movimento', (p) => applyMotion(shotOf(p, S.shotId), root.id, m, S.frame, rep)); S.toast(t('Movimento «{n}» aplicado a partir do quadro {f}.', { n: m.name, f: S.frame + 1 }), 'ok'); }}>{t('Aplicar no quadro atual')}</Btn>
          <Btn sm onClick={async () => { const n = await askName(t('Nome do preset de movimento'), t('Meu movimento')); if (!n) return; const lo = S.range?.[0] ?? 0, hi = S.range?.[1] ?? shot.dur - 1; const m = captureMotion(shot, root.id, n, lo, hi); if (!m) return S.toast(t('Este personagem ainda não tem keyframes para guardar.'), 'err'); await putLib(motionToLib(m)); setUserMotions((u) => [...u, m]); S.toast(t('Movimento guardado como preset (quadros {a}–{b}).', { a: lo + 1, b: hi + 1 }), 'ok'); }}>{t('Guardar animação atual como preset')}</Btn>
        </Section>}
        {face && <Section title={t('Expressões e boca')} open icon="face">
          <div className="lbl">{t('Poses faciais (keyframe no quadro atual)')}</div>
          <div className="row" style={{ flexWrap: 'wrap' }}>{Object.keys(FACE_POSES).map((n) => <Btn key={n} sm onClick={() => { if (isDrawSafe(S)) return S.toast(t('Modo Desenho não cria keyframes. Troque para Animação para aplicar poses faciais.')); S.mutate('Pose facial', (p) => { const sh = shotOf(p, S.shotId); if (lab) labFace(sh, objOf(sh, root.id)!, FACE_POSES[n], S.frame); else applyPose(sh, face.id, FACE_POSES[n], S.frame); }); }}>{t(n)}</Btn>)}</div>
          <div className="lbl">{t('Visemas (animação de boca manual)')}</div>
          <div className="row" style={{ flexWrap: 'wrap' }}>{VISEMES.map((n, i) => <Btn key={n} sm onClick={() => { if (isDrawSafe(S)) return S.toast(t('Modo Desenho não cria keyframes. Troque para Animação para animar visemas.')); S.mutate('Visema', (p) => { const sh = shotOf(p, S.shotId); for (const q of lab ? mouths : [face]) setKey(((sh.tracks[q.id] ??= {}).viseme ??= { k: [] }), S.frame, i, 'hold'); }); }}>{n}</Btn>)}</div>
          <Btn pri icon="audio" onClick={() => { if (isDrawSafe(S)) return S.toast(t('Modo Desenho não cria keyframes. Troque para Animação para usar Lip sync.')); void lip(); }}>{t('Lip sync automática (do áudio)')}</Btn>
          <Hint>{t('Analisa a energia e o brilho do áudio importado e cria chaves de visema (hold). Corrija à mão com os botões acima ou arrastando as chaves na timeline.')}</Hint>
          <Btn sm onClick={() => { if (isDrawSafe(S)) return S.toast(t('Modo Desenho não cria keyframes. Troque para Animação para piscar.')); S.mutate('Piscar', (p) => { const sh = shotOf(p, S.shotId); if (lab) { for (const [df, v] of [[0, 1], [2, 0], [4, 1]]) labFace(sh, objOf(sh, root.id)!, { eyeOpen: v }, S.frame + df, true); return; } for (const [df, v] of [[0, 1], [2, 0], [4, 1]]) toggleKeyForce(sh, face.id, 'eyeOpen', S.frame + df, v); }); }}>{t('Piscar (3 chaves)')}</Btn>
        </Section>}
      </>}
    </div>
  );
}
function toggleKeyForce(sh: any, id: string, prop: string, f: number, v: number) { setKey(((sh.tracks[id] ??= {})[prop] ??= { k: [] }), f, v, 'linear'); }
void setProp;
