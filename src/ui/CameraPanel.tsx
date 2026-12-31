import { useEffect, useRef, useState } from 'react';
import { canAutoKey, isDrawSafe, useApp, useUI } from '../core/store';
import { setProp, objOf, shotOf } from '../core/ops';
import { defaultIrisPath, ensureCamIris } from '../engine/sfx';
import { previewShot } from '../engine/scene';
import { setKey } from '../engine/anim';
import { DurNum } from './DurationField';
import { Btn, Num, Seg } from './widgets';
import { ColorField } from './ColorDock';
import { t } from '../i18n';
import type { CamIris } from '../core/types';

type SubTab = 'cam' | 'iris' | 'par';

export function CameraPanel({ tab: fixed }: { tab?: SubTab } = {}) {
  const S = useUI(), sh = S.shot(), project = S.project!, fps = project.fps;
  const ev = previewShot(sh, S.frame, fps), cam = ev.cam0 ?? ev.cam, drawSafe = isDrawSafe(S), auto = canAutoKey(S);
  const [own, setTab] = useState<SubTab>('cam'), tab = fixed ?? own, [mDur, setMDur] = useState(fps), [mInt, setMInt] = useState(0.5);
  const gRef = useRef(false);

  // Simulação de parallax: desloca a câmara temporariamente (estado de sessão, nunca grava no projeto)
  const parSim = useRef<{ raf: number; active: boolean }>({ raf: 0, active: false });
  useEffect(() => () => { parSim.current.active = false; cancelAnimationFrame(parSim.current.raf); useApp.getState().set({ camOffset: null }); }, []);

  const applyCam = (prop: 'x' | 'y' | 'zoom' | 'rotation' | 'iris' | 'irisRot', v: number) => {
    if (!gRef.current) { S.begin(); gRef.current = true; }
    S.live((p) => { setProp(shotOf(p, S.shotId), 'camera', prop, v, S.frame, auto, 'easeInOut', drawSafe); });
  };
  const commitCam = () => { if (gRef.current) { gRef.current = false; S.end('Câmara'); } };
  const camKey = (prop: string) => !!sh.tracks.camera?.[prop]?.k.some((k) => k.f === S.frame);
  const toggleCamKey = (prop: string, v: number) => {
    if (drawSafe) return S.toast(t('Modo Desenho não cria keyframes. Passe para Animação para animar a câmara.'));
    S.mutate('Keyframe da câmara', (p) => {
      const sh2 = shotOf(p, S.shotId), tr = (sh2.tracks.camera ??= {}), t2 = (tr[prop] ??= { k: [] });
      if (t2.k.some((k) => k.f === S.frame)) t2.k = t2.k.filter((k) => k.f !== S.frame);
      else setKey(t2, S.frame, v, S.settings.interp as any);
    });
  };

  const setBaseCam = (fn: (sh: ReturnType<typeof shotOf>) => void, label = 'Câmara') => S.mutate(label, (p) => fn(shotOf(p, S.shotId)));

  const camField = (prop: 'x' | 'y' | 'zoom' | 'rotation', label: string, step = 1, unit = '') => (
    <Num compact key={prop} label={label} value={cam[prop]} step={step} dec={prop === 'zoom' ? 2 : 1} unit={unit} anim={!drawSafe} keyed={camKey(prop)} onKey={() => toggleCamKey(prop, cam[prop])} onChange={(v) => applyCam(prop, v)} onCommit={commitCam} />
  );

  const putKeys = (prop: string, entries: [number, number][], interp: 'easeInOut' | 'easeOut' | 'easeIn' | 'linear' = 'easeInOut') => {
    const last = sh.dur - 1;
    S.mutate(t('Movimento de câmara'), (p) => {
      const sh2 = shotOf(p, S.shotId), t2 = ((sh2.tracks.camera ??= {})[prop] ??= { k: [] });
      sh2.cam[prop as 'x'] ??= 1;
      for (const [f, v] of entries) if (f <= last) setKey(t2, Math.max(0, Math.round(f)), v, interp);
    });
  };

  const autoMove = (kind: 'panL' | 'panR' | 'panU' | 'panD' | 'zoomIn' | 'zoomOut' | 'inCine' | 'outCine') => {
    if (drawSafe) return S.toast(t('Entre no modo Animação para gravar movimentos automáticos da câmara.'));
    const f0 = kind === 'outCine' ? Math.max(0, sh.dur - 1 - mDur) : Math.min(S.frame, Math.max(0, sh.dur - 2)), f1 = Math.min(sh.dur - 1, f0 + Math.max(2, mDur));
    const dx = project.width * 0.35 * mInt * 2, dy = project.height * 0.35 * mInt * 2, zAmt = 1 + mInt;
    if (kind === 'panL' || kind === 'panR') { const a = cam.x, b = cam.x + (kind === 'panL' ? -dx : dx); putKeys('x', [[f0, a], [f1, b]]); }
    else if (kind === 'panU' || kind === 'panD') { const a = cam.y, b = cam.y + (kind === 'panU' ? -dy : dy); putKeys('y', [[f0, a], [f1, b]]); }
    else if (kind === 'zoomIn') putKeys('zoom', [[f0, cam.zoom], [f1, cam.zoom * zAmt]]);
    else if (kind === 'zoomOut') putKeys('zoom', [[f0, cam.zoom], [f1, cam.zoom / zAmt]]);
    else if (kind === 'inCine') { const z = Math.max(0.05, cam.zoom); putKeys('zoom', [[f0, z * (1 + mInt)], [f1, z]], 'easeOut'); }
    else if (kind === 'outCine') { const z = Math.max(0.05, cam.zoom); putKeys('zoom', [[f0, z], [f1, z / (1 + mInt * 0.8)]], 'easeInOut'); }
    S.set({ playing: false }); S.setFrame(f0); S.toast(t('Movimento gravado na câmara (Q{a}–Q{b}).', { a: f0 + 1, b: f1 + 1 }), 'ok');
  };

  const startIrisAnim = (shape: CamIris['shape'], dir: 'in' | 'out') => {
    setBaseCam((s) => {
      const ci = ensureCamIris(s); ci.enabled = true; ci.shape = shape;
      if (shape === 'star') { ci.points = ci.points || 5; ci.inner = ci.inner || 0.45; }
      s.cam.iris = 1; if (s.cam.irisRot === undefined) s.cam.irisRot = 0;
    }, 'Configurar abertura');
    if (drawSafe) { S.toast(t('Formato ativado! Passe para Animação e toque em «Abertura animada» para gravar a abertura do Q1.')); return; }
    const d = Math.max(4, Math.min(sh.dur - 1 || 1, mDur));
    if (dir === 'in') putKeys('iris', [[0, 0], [Math.min(sh.dur - 1, d), 1]], 'easeInOut');
    else putKeys('iris', [[Math.max(0, sh.dur - 1 - d), 1], [sh.dur - 1, 0]], 'easeIn');
    S.set({ playing: false });
  };

  // Lista raiz para parallax
  const roots = sh.objects.filter((o) => !o.parent && o.type !== 'bone' && o.type !== 'ctrl');
  const selRoots = [...new Set(S.sel.map((id) => { let o = objOf(sh, id); while (o?.parent) o = objOf(sh, o.parent); return o?.id; }).filter(Boolean) as string[])];
  const applyPar = (factor: number, label: string, planeTag?: string) => {
    const target = selRoots.length ? selRoots : roots.map((o) => o.id);
    if (!target.length) return S.toast(t('Crie ou selecione primeiro objetos de nível raiz (ou grupos de camadas).'));
    S.mutate('Parallax', (p) => {
      const dsh = shotOf(p, S.shotId);
      for (const id of target) { const o = objOf(dsh, id); if (!o || o.locked) continue; o.d.parallax = factor; if (planeTag) o.d.plane = planeTag; }
    });
    S.toast(`${label}: ${t('velocidade')} ${Math.round(factor * 100)}% · ${t('vista da câmara ou reprodução')}`, 'ok');
  };

  const toggleSimPar = () => {
    if (parSim.current.active) { parSim.current.active = false; cancelAnimationFrame(parSim.current.raf); useApp.getState().set({ camOffset: null }); return; }
    parSim.current.active = true; const t0 = performance.now(), dur = 3200;
    S.set({ viewMode: 'camera', playing: false, sceneFxEdit: true });
    const tick = (now: number) => {
      const u = (now - t0) / dur; if (u >= 1 || !parSim.current.active) { parSim.current.active = false; useApp.getState().set({ camOffset: null }); return; }
      const s = Math.sin(u * Math.PI * 2);
      useApp.getState().set({ camOffset: [s * project.width * 0.28, Math.sin(u * Math.PI * 4) * project.height * 0.06] });
      parSim.current.raf = requestAnimationFrame(tick);
    };
    parSim.current.raf = requestAnimationFrame(tick);
  };

  const ci = sh.camIris;
  const irisOpen = Math.round((cam.iris ?? 1) * 100);

  return <div className="camPanel" data-camera-panel="">
    {!fixed && <Seg value={tab} opts={[['cam', t('Câmara')], ['iris', t('Abertura (íris)')], ['par', t('Parallax')]]} onChange={setTab} />}

    {tab === 'cam' && <>
      <div className="pGrid" style={{ marginTop: 6 }}>
        {camField('x', 'X', 1, '')}{camField('y', 'Y', 1, '')}{camField('zoom', t('Zoom (escala)'), 0.05)}{camField('rotation', t('Rotação'), 1, '°')}
      </div>
      <div className="row" style={{ gap: 6, flexWrap: 'wrap', margin: '4px 0' }}>
        <button type="button" className={'btn sm' + (S.viewMode === 'camera' ? ' pri' : '')} onClick={() => S.set({ viewMode: S.viewMode === 'camera' ? 'edit' : 'camera' })}>{t(S.viewMode === 'camera' ? 'Voltar à edição' : 'Ver vista da câmara')}</button>
        <button type="button" className={'btn sm' + (S.tool === 'camera' ? ' pri' : '')} onClick={() => S.set({ tool: S.tool === 'camera' ? 'select' : 'camera' })}>{t('Ferramenta Câmara (C)')}</button>
      </div>
      <details className="advDetails" open={S.tool === 'camera'}><summary><b>{t('Movimentos automáticos e entradas/saídas')}</b></summary>
        <p className="xformHint">{t('Grava keyframes reais da câmara (visíveis na timeline e Curvas). Use a ferramenta Câmara para mover manualmente no palco.')}</p>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <DurNum compact label={t('Duração quadros')} unit="q" value={mDur} min={1} max={2000} onCommit={(v) => setMDur(Math.max(1, Math.round(v)))} />
          <span className="lbl">({(mDur / fps).toFixed(2)}s)</span>
          <label className="lbl mIntLbl">{t('Intensidade')} <input type="range" min={0.1} max={1} step={0.05} value={mInt} onChange={(e) => setMInt(+e.target.value)} style={{ width: 90 }} /> {Math.round(mInt * 100)}%</label>
        </div>
        <div className="camMovGrid">
          <button type="button" className="btn sm" onClick={() => autoMove('panL')}>{t('Mover câmara ←')}</button>
          <button type="button" className="btn sm" onClick={() => autoMove('panR')}>{t('Mover câmara →')}</button>
          <button type="button" className="btn sm" onClick={() => autoMove('panU')}>{t('Subir câmara ↑')}</button>
          <button type="button" className="btn sm" onClick={() => autoMove('panD')}>{t('Descer câmara ↓')}</button>
          <button type="button" className="btn sm" onClick={() => autoMove('zoomIn')}>{t('Aproximar (zoom)')}</button>
          <button type="button" className="btn sm" onClick={() => autoMove('zoomOut')}>{t('Afastar (zoom)')}</button>
          <button type="button" className="btn sm" onClick={() => autoMove('inCine')}>{t('Entrada cinema')}</button>
          <button type="button" className="btn sm" onClick={() => autoMove('outCine')}>{t('Saída cinema')}</button>
        </div>
        {drawSafe && <p className="lbl">{t('No modo Desenho a câmara move-se manualmente sem criar chaves; para animar, use Animação.')}</p>}
      </details>
    </>}

    {tab === 'iris' && <>
      <p className="xformHint">{t('Abertura em forma de estrela ou íris clássica de cinema (estilo Looney Tunes). É da câmara inteira, separada dos objetos; as partes de fora ficam cobertas pela cor escolhida.')}</p>
      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
        <button type="button" className={'btn sm' + (ci?.enabled ? ' pri' : '')} aria-pressed={!!ci?.enabled} onClick={() => setBaseCam((s) => { ensureCamIris(s).enabled = !ci?.enabled; }, 'Abertura da câmara')}>
          {ci?.enabled ? t('Abertura: ligada') : t('Ativar abertura')}
        </button>
        <button type="button" className="btn sm" onClick={() => S.set({ viewMode: 'camera' })}>{t('Pré-ver na câmara')}</button>
      </div>
      <div className="camMovGrid" style={{ marginTop: 6 }}>
        <button type="button" className="btn pri sm" onClick={() => startIrisAnim('star', 'in')}>{t('Abertura em estrela')}</button>
        <button type="button" className="btn sm" onClick={() => startIrisAnim('star', 'out')}>{t('Fechar em estrela (fim)')}</button>
        <button type="button" className="btn sm" onClick={() => startIrisAnim('circle', 'in')}>{t('Íris redonda: abrir')}</button>
        <button type="button" className="btn sm" onClick={() => startIrisAnim('circle', 'out')}>{t('Íris redonda: fechar')}</button>
      </div>
      <p className="lbl" style={{ marginTop: 4 }}>{t('Duração usada nos botões acima:')}</p><DurNum compact label={t('Duração quadros')} unit="q" value={mDur} min={1} max={2000} onCommit={(v) => setMDur(Math.max(1, Math.round(v)))} />

      <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
        <span className="lbl">{t('Formato')}</span>
        <select className="inp" aria-label={t('Formato da abertura')} value={ci?.shape ?? 'circle'} onChange={(e) => setBaseCam((s) => { const c2 = ensureCamIris(s); c2.shape = e.target.value as CamIris['shape']; if (c2.shape === 'path' && !c2.path) c2.path = defaultIrisPath(c2); }, 'Formato da abertura')}>
          <option value="circle">{t('Círculo (íris clássica)')}</option>
          <option value="star">{t('Estrela')}</option>
          <option value="ellipse">{t('Elipse')}</option>
          <option value="rect">{t('Retângulo')}</option>
          <option value="path">{t('Personalizado (nós editáveis)')}</option>
        </select>
      </div>

      <div className="pGrid" style={{ marginTop: 4 }}>
        <Num compact label={t('Abertura')} unit="%" value={irisOpen} min={0} max={200} dec={0} anim={!drawSafe} keyed={camKey('iris')} onKey={() => toggleCamKey('iris', cam.iris ?? 1)} onChange={(v) => applyCam('iris', v / 100)} onCommit={commitCam} />
        <Num compact label={t('Giro forma')} unit="°" value={cam.irisRot ?? 0} dec={0} anim={!drawSafe} keyed={camKey('irisRot')} onKey={() => toggleCamKey('irisRot', cam.irisRot ?? 0)} onChange={(v) => applyCam('irisRot', v)} onCommit={commitCam} />
        {(ci?.shape ?? 'circle') === 'star' && <>
          <Num compact label={t('Pontas')} value={ci?.points ?? 5} min={3} max={16} dec={0} anim={false} onChange={(v) => setBaseCam((s) => { ensureCamIris(s).points = Math.max(3, Math.round(v)); })} onCommit={() => {}} />
          <Num compact label={t('Interior')} value={ci?.inner ?? 0.45} min={0.1} max={0.95} step={0.02} anim={false} onChange={(v) => setBaseCam((s) => { ensureCamIris(s).inner = v; })} onCommit={() => {}} />
        </>}
      </div>

      <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
        <span className="lbl">{t('Cor fora')}</span><div style={{ flex: 1, minWidth: 140 }}><ColorField label={t('Cor fora da abertura')} value={ci?.matte ?? '#000000'} allowNone onChange={(c) => setBaseCam((s) => { ensureCamIris(s).matte = c; }, 'Cor fora da abertura')} /></div>
      </div>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
        <span className="lbl">{t('Contorno')}</span><div style={{ flex: 1, minWidth: 140 }}><ColorField label={t('Cor do contorno da abertura')} value={ci?.stroke ?? '#ffd166'} allowNone onChange={(c) => setBaseCam((s) => { ensureCamIris(s).stroke = c; if (s.camIris && s.camIris.strokeWidth === 0 && c !== 'none') s.camIris.strokeWidth = 6; }, 'Contorno da abertura')} /></div>
      </div>
      <Num compact label={t('Espessura do contorno')} value={ci?.strokeWidth ?? 6} min={0} max={80} step={0.5} anim={false} onChange={(v) => setBaseCam((s) => { ensureCamIris(s).strokeWidth = Math.max(0, v); })} onCommit={() => {}} />

      <div className="row" style={{ gap: 4, flexWrap: 'wrap', marginTop: 6 }}>
        <Btn sm icon="node" onClick={() => setBaseCam((s) => { const c2 = ensureCamIris(s); if (c2.shape !== 'path' || !c2.path) c2.path = defaultIrisPath(c2); c2.shape = 'path'; c2.enabled = true; }, 'Abertura por nós')}>{t('Editar nós da forma')}</Btn>
        {ci?.shape === 'path' && <>
          <Btn sm icon="add_node" onClick={() => { S.set({ tool: 'camera', viewMode: 'edit' }); S.toast(t('Toque num segmento no palco com Nós? Use Câmara: arraste os pontos azuis; aqui pode dividir ou limpar.'), 'info'); }}>{t('Modo palco (Câmara)')}</Btn>
          <Btn sm icon="plus" onClick={() => S.mutate('Adicionar nó da abertura', (p) => { const s = shotOf(p, S.shotId), c2 = ensureCamIris(s); if (!c2.path) c2.path = defaultIrisPath(c2); const ns = c2.path.n, i = Math.max(0, ns.length - 1), a = ns[i], b = ns[(i + 1) % ns.length]; ns.splice(i + 1, 0, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, ix: 0, iy: 0, ox: 0, oy: 0, t: 'c' }); })}>{t('+ Nó')}</Btn>
          <Btn sm icon="trash" onClick={() => S.mutate('Remover nó da abertura', (p) => { const c2 = shotOf(p, S.shotId).camIris; if (c2?.path && c2.path.n.length > 3) c2.path.n.pop(); })}>{t('− Nó')}</Btn>
          <Btn sm icon="reset" onClick={() => setBaseCam((s) => { const c2 = ensureCamIris(s); c2.path = defaultIrisPath(c2); })}>{t('Repor')}</Btn>
        </>}
      </div>
      {ci?.shape === 'path' && <p className="xformHint">{t('Com a ferramenta Câmara ativa na vista de edição, arraste os círculos azuis da abertura no palco para redesenhar o formato.')}</p>}
    </>}

    {tab === 'par' && <>
      <p className="xformHint">{t('Separe fundo, meio e primeiro plano com uma velocidade própria relativa à câmara. Aplica-se a camadas ou grupos de nível raiz (fora da hierarquia de objetos filhos).')}</p>
      <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
        <span className="lbl">{selRoots.length ? `${t('Selecionados')}: ${selRoots.length}` : t('Sem seleção → aplica a todo o nível raiz')}:</span>
      </div>
      <div className="camMovGrid" style={{ marginTop: 4 }}>
        <button type="button" className="btn sm" onClick={() => applyPar(0.3, t('Fundo'), 'bg')}>{t('Fundo (30%)')}</button>
        <button type="button" className="btn sm" onClick={() => applyPar(0.65, t('Plano distante'), 'bg')}>{t('Intermédio (65%)')}</button>
        <button type="button" className="btn sm" onClick={() => applyPar(1, t('Plano normal'), 'mid')}>{t('Meio (100%)')}</button>
        <button type="button" className="btn sm" onClick={() => applyPar(1.6, t('Primeiro plano'), 'fg')}>{t('Frente (160%)')}</button>
      </div>
      <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
        <button type="button" className="btn pri sm" onClick={toggleSimPar}>{t('Pré-visualizar parallax')}</button>
        <button type="button" className={'btn sm' + (S.viewMode === 'camera' ? ' pri' : '')} onClick={() => S.set({ viewMode: S.viewMode === 'camera' ? 'edit' : 'camera' })}>{t('Vista da câmara')}</button>
      </div>
      <p className="lbl" style={{ marginTop: 3 }}>{t('Na reprodução do palco o parallax também aparece automaticamente.')}</p>
      <div className="parList" style={{ marginTop: 6 }}>
        {roots.slice(0, 40).map((o) => {
          const f = typeof o.d.parallax === 'number' ? o.d.parallax : 1;
          return <div key={o.id} className="parRow">
            <button type="button" className={'parName' + (S.sel.includes(o.id) ? ' on' : '')} onClick={() => S.select([o.id])}>{o.name}</button>
            <input type="range" min={0} max={2.5} step={0.05} value={f} aria-label={t('Velocidade parallax de ') + o.name} onChange={(e) => { const v = +e.target.value; S.mutate('Parallax', (p) => { const x = objOf(shotOf(p, S.shotId), o.id); if (x && !x.locked) x.d.parallax = v; }); }} />
            <span className="parVal">{Math.round(f * 100)}%</span>
          </div>;
        })}
        {!roots.length && <p className="lbl">{t('Ainda não há camadas no plano.')}</p>}
      </div>
    </>}
  </div>;
}
