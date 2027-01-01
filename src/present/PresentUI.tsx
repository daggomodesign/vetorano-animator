// Vetorano 1.0.1 — objetos de apresentação (experimentais): inserir e editar.
import { useRef, useState } from 'react';
import type { Project } from '../core/types';
import { useApp, useUI } from '../core/store';
import { Btn, Modal, Section } from '../ui/widgets';
import { t } from '../i18n';
import { shotOf } from '../core/ops';
import { newShot } from '../engine/scene';
import { readImage } from '../io/images';
import { registerAsset } from '../io/assets';
import { uid } from '../core/util';
import { addExample, childByRole, clearExample, examplesShot, hasExample, insertObjs, makeArrow, makeCallout, makeChart, makeFrame, makeKpi, presOf, presRoot, rebuildChart, replaceFrameImage, setFrameSpec, coverImage, type ChartKind, type ChartSpec, type FrameShape } from './objects';

type Kind = 'bar' | 'line' | 'pie' | 'frame-rect' | 'frame-round' | 'frame-circle' | 'callout' | 'arrow' | 'kpi';
const ITEMS: [Kind, string, string][] = [
  ['bar', 'Gráfico de barras', 'Barras com valores e rótulos; cores e cantos editáveis.'],
  ['line', 'Gráfico de linha', 'Linha com pontos; revela-se da esquerda para a direita.'],
  ['pie', 'Gráfico de pizza', 'Fatias proporcionais; também em anel.'],
  ['frame-rect', 'Moldura retangular com imagem', 'A imagem fica recortada dentro da moldura (como um PowerClip).'],
  ['frame-round', 'Moldura arredondada com imagem', 'Cantos suaves; imagem móvel e substituível.'],
  ['frame-circle', 'Moldura circular com imagem', 'Ideal para retratos e perfis.'],
  ['callout', 'Caixa de destaque', 'Balão com texto para chamar a atenção.'],
  ['arrow', 'Seta', 'Forma vetorial simples para apontar.'],
  ['kpi', 'Cartão de número', 'Número em destaque com legenda.'],
];
function build(p: Project, kind: Kind, x: number, y: number) {
  if (kind === 'bar' || kind === 'line' || kind === 'pie') { const k = Math.min(p.width / 1280, p.height / 720); return makeChart(kind, x, y, kind === 'pie' ? { w: 320 * k, h: 320 * k, font: 20 * k } : { w: 520 * k, h: 320 * k, font: 20 * k, line: 6 * k }); }
  if (kind.startsWith('frame-')) return makeFrame(p, x, y, kind.slice(6) as FrameShape, { sample: true });
  if (kind === 'callout') return makeCallout(x, y);
  if (kind === 'arrow') return makeArrow(x, y);
  return makeKpi(x, y);
}

export function PresentDialog({ onClose }: { onClose: () => void }) {
  const S = useUI(); const [kind, setKind] = useState<Kind>('bar'); const [anim, setAnim] = useState(S.mode !== 'draw');
  const insert = () => {
    let id = '';
    S.mutate(t('Inserir objeto de apresentação'), (p) => {
      const sh = shotOf(p, S.shotId), cam = sh.cam, objs = build(p, kind, Math.round(cam?.x ?? p.width / 2), Math.round(cam?.y ?? p.height / 2));
      id = insertObjs(sh, objs);
      if (anim) { const end = addExample(sh, id, S.frame, p.fps, p.width); if (end >= sh.dur) sh.dur = end + 12; }
    });
    S.select([id]); S.set({ panel: 'props', panelOpen: innerWidth >= 900 ? true : useApp.getState().panelOpen }); onClose();
    S.toast(t('Inserido. Edite-o em Propriedades › Apresentação.'), 'ok');
  };
  const demo = () => {
    let sid = '';
    S.mutate(t('Exemplos de apresentação'), (p) => { const sh = newShot('Exemplos', p.fps * 6, p.width, p.height); sh.cam = { x: p.width / 2, y: p.height / 2, zoom: 1, rotation: 0 }; examplesShot(p, sh); const sc = p.scenes.find((s) => s.shots.some((x) => x.id === S.shotId)) ?? p.scenes[0]; sc.shots.push(sh); sid = sh.id; });
    S.setShot(sid); S.setMode('anim'); onClose(); S.toast(t('Plano «Exemplos de apresentação» criado. Carregue em reproduzir.'), 'ok');
  };
  return <Modal title={t('Objetos de apresentação (experimental)')} onClose={onClose} wide footer={<><Btn onClick={demo}>{t('Criar plano com exemplos animados')}</Btn><Btn onClick={onClose}>{t('Cancelar')}</Btn><Btn pri onClick={insert}>{t('Inserir')}</Btn></>}>
    <div className="grid gap-2">
      <p className="lbl">{t('Elementos opcionais para quadros brancos e apresentações. São grupos de formas, textos e imagens normais: movem-se, redimensionam-se, animam-se na timeline e saem em todas as exportações.')}</p>
      <div className="presGrid" role="radiogroup" aria-label={t('Objeto')}>
        {ITEMS.map(([k, l, d]) => <label key={k} className={'presItem' + (kind === k ? ' on' : '')}><input type="radio" name="pres-kind" checked={kind === k} onChange={() => setKind(k)} /><PresIcon k={k} /><span><strong>{t(l)}</strong><small>{t(d)}</small></span></label>)}
      </div>
      <label className="row"><input type="checkbox" checked={anim} onChange={(e) => setAnim(e.target.checked)} />{t('Juntar animação de entrada de exemplo (a partir do quadro atual)')}</label>
    </div>
  </Modal>;
}
function PresIcon({ k }: { k: Kind }) {
  const c = 'var(--accent)';
  return <svg className="presIcon" viewBox="0 0 40 30" aria-hidden="true">
    {k === 'bar' && <g fill={c}><rect x="5" y="16" width="6" height="10" /><rect x="14" y="8" width="6" height="18" /><rect x="23" y="12" width="6" height="14" /><rect x="32" y="4" width="4" height="22" opacity=".6" /></g>}
    {k === 'line' && <polyline points="4,24 12,16 20,19 28,8 36,11" fill="none" stroke={c} strokeWidth="2.5" strokeLinejoin="round" />}
    {k === 'pie' && <g><circle cx="20" cy="15" r="11" fill={c} opacity=".35" /><path d="M20 15V4A11 11 0 0 1 30.4 18.6Z" fill={c} /></g>}
    {k.startsWith('frame') && <g><rect x="7" y="4" width="26" height="22" rx={k === 'frame-round' ? 6 : k === 'frame-circle' ? 11 : 1} fill="none" stroke={c} strokeWidth="2.5" /><path d="M10 23 17 14 22 19 26 15 31 22Z" fill={c} opacity=".6" /></g>}
    {k === 'callout' && <path d="M5 5H35V20H16L10 26V20H5Z" fill="none" stroke={c} strokeWidth="2.5" strokeLinejoin="round" />}
    {k === 'arrow' && <path d="M4 12H24V6L36 15 24 24V18H4Z" fill={c} />}
    {k === 'kpi' && <g><rect x="5" y="4" width="30" height="22" rx="3" fill="none" stroke={c} strokeWidth="2" /><text x="20" y="20" fontSize="11" fontWeight="700" textAnchor="middle" fill={c}>87</text></g>}
  </svg>;
}

const numList = (s: string) => s.split(/[;,\s]+/).map((x) => x.trim()).filter(Boolean).map((x) => Number(x.replace(',', '.'))).filter((x) => Number.isFinite(x)).slice(0, 24);
const strList = (s: string) => s.split(/[;,]/).map((x) => x.trim()).slice(0, 24);

/** Secção «Apresentação» do painel de Propriedades: aparece só quando o objeto escolhido (ou o grupo a que pertence) é um destes. */
export function PresentProps() {
  const S = useUI(); const p = S.project; const fileIn = useRef<HTMLInputElement>(null);
  if (!p || S.sel.length !== 1) return null;
  const shot = shotOf(p, S.shotId), root = presRoot(shot, S.sel[0]), pd = presOf(root);
  if (!root || !pd) return null;
  const rid = root.id, edit = (label: string, fn: (sh: ReturnType<typeof shotOf>, pr: Project) => void) => S.mutate(label, (pr) => fn(shotOf(pr, S.shotId), pr));
  const anim = hasExample(shot, rid);
  const animRow = <div className="row" style={{ flexWrap: 'wrap', gap: 4, marginTop: 6 }}>
    <Btn sm icon="key" onClick={() => edit(t('Animação de exemplo'), (sh, pr) => { const end = addExample(sh, rid, S.frame, pr.fps, pr.width); if (end >= sh.dur) sh.dur = end + 12; })}>{anim ? t('Refazer animação de exemplo') : t('Animar (exemplo)')}</Btn>
    {anim && <Btn sm onClick={() => edit(t('Remover animação'), (sh) => clearExample(sh, rid))}>{t('Remover animação')}</Btn>}
  </div>;
  const hint = <p className="lbl" style={{ marginTop: 4 }}>{t('As chaves criadas são normais: ajuste-as na timeline. Sem animação, o objeto funciona como arte estática.')}</p>;
  if (pd.k === 'chart' && pd.chart) {
    const c = pd.chart, set = (patch: Partial<ChartSpec>, label = t('Editar gráfico')) => edit(label, (sh) => rebuildChart(sh, rid, patch));
    return <Section title={t('Apresentação · Gráfico')} open icon="sparkle">
      <div className="presForm">
        <label><span>{t('Tipo')}</span><select className="inp" value={c.kind} onChange={(e) => set({ kind: e.target.value as ChartKind, ...(e.target.value === 'pie' ? { axis: false } : {}) })}><option value="bar">{t('Barras')}</option><option value="line">{t('Linha')}</option><option value="pie">{t('Pizza')}</option></select></label>
        <label><span>{t('Valores')}</span><input className="inp" key={'v' + c.values.join()} defaultValue={c.values.join('; ')} onBlur={(e) => { const v = numList(e.target.value); if (v.length) set({ values: v }); }} enterKeyHint="done" /></label>
        <label><span>{t('Rótulos')}</span><input className="inp" key={'l' + c.labels.join()} defaultValue={c.labels.join('; ')} onBlur={(e) => set({ labels: strList(e.target.value) })} enterKeyHint="done" /></label>
        <label><span>{t('Largura')}</span><input className="inp" type="number" inputMode="numeric" key={'w' + c.w} defaultValue={Math.round(c.w)} onBlur={(e) => { const v = Number(e.target.value); if (v >= 40 && v <= 8000) set({ w: v }); }} /></label>
        <label><span>{t('Altura')}</span><input className="inp" type="number" inputMode="numeric" key={'h' + c.h} defaultValue={Math.round(c.h)} onBlur={(e) => { const v = Number(e.target.value); if (v >= 40 && v <= 8000) set({ h: v }); }} /></label>
        <label><span>{t('Texto (px)')}</span><input className="inp" type="number" inputMode="numeric" key={'f' + c.font} defaultValue={Math.round(c.font)} onBlur={(e) => { const v = Number(e.target.value); if (v >= 6 && v <= 400) set({ font: v }); }} /></label>
        {c.kind === 'bar' && <label><span>{t('Espaço')}</span><input type="range" min={0} max={0.8} step={0.02} defaultValue={c.gap} onPointerUp={(e) => set({ gap: Number((e.target as HTMLInputElement).value) })} onKeyUp={(e) => set({ gap: Number((e.target as HTMLInputElement).value) })} /></label>}
        {c.kind === 'bar' && <label><span>{t('Cantos')}</span><input type="range" min={0} max={40} step={1} defaultValue={c.radius} onPointerUp={(e) => set({ radius: Number((e.target as HTMLInputElement).value) })} onKeyUp={(e) => set({ radius: Number((e.target as HTMLInputElement).value) })} /></label>}
        {c.kind === 'pie' && <label><span>{t('Anel')}</span><input type="range" min={0} max={0.8} step={0.05} defaultValue={c.hole} onPointerUp={(e) => set({ hole: Number((e.target as HTMLInputElement).value) })} onKeyUp={(e) => set({ hole: Number((e.target as HTMLInputElement).value) })} /></label>}
        {c.kind === 'line' && <label><span>{t('Espessura')}</span><input type="range" min={1} max={30} step={1} defaultValue={c.line} onPointerUp={(e) => set({ line: Number((e.target as HTMLInputElement).value) })} onKeyUp={(e) => set({ line: Number((e.target as HTMLInputElement).value) })} /></label>}
      </div>
      <div className="presColors" aria-label={t('Cores')}>
        {(c.kind === 'line' ? [0] : c.values.map((_, i) => i)).map((i) => <input key={i} type="color" aria-label={t('Cor {n}', { n: i + 1 })} value={c.colors[i % c.colors.length] ?? '#2f6fed'} onChange={(e) => { const cs = [...c.colors]; while (cs.length <= i) cs.push(cs[cs.length % Math.max(1, cs.length)] ?? '#2f6fed'); cs[i] = e.target.value; set({ colors: cs }, t('Cor do gráfico')); }} />)}
        <input type="color" aria-label={t('Cor do texto')} title={t('Cor do texto')} value={c.textColor} onChange={(e) => set({ textColor: e.target.value }, t('Cor do gráfico'))} />
      </div>
      <div className="row" style={{ flexWrap: 'wrap', gap: 10, marginTop: 4 }}>
        {c.kind !== 'pie' && <label className="row"><input type="checkbox" checked={c.axis} onChange={(e) => set({ axis: e.target.checked })} />{t('Eixos')}</label>}
        <label className="row"><input type="checkbox" checked={c.showValues} onChange={(e) => set({ showValues: e.target.checked })} />{t('Valores')}</label>
        <label className="row"><input type="checkbox" checked={c.showLabels} onChange={(e) => set({ showLabels: e.target.checked })} />{t('Rótulos')}</label>
      </div>
      {animRow}{hint}
    </Section>;
  }
  if (pd.k === 'frame' && pd.frame) {
    const f = pd.frame, img = childByRole(shot, root, 'pres-img');
    const pick = async (file?: File | null) => {
      if (!file) return;
      try { const info = await readImage(file); registerAsset(info.asset); edit(t('Substituir imagem'), (sh, pr) => { pr.assets[info.asset.meta.id] = info.asset.meta; replaceFrameImage(pr, sh, rid, { id: info.asset.meta.id, w: info.width, h: info.height }); }); S.toast(t('Imagem substituída. O ficheiro original fica inteiro: o recorte é só da moldura.'), 'ok'); }
      catch (e: any) { S.toast(e.message || String(e), 'err'); }
    };
    return <Section title={t('Apresentação · Moldura')} open icon="sparkle">
      <input ref={fileIn} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
      <div className="row" style={{ flexWrap: 'wrap', gap: 4 }}>
        <Btn sm pri icon="import" onClick={() => fileIn.current?.click()}>{img?.d.placeholder ? t('Inserir imagem…') : t('Substituir imagem…')}</Btn>
        {img && <Btn sm onClick={() => S.set({ sel: [img.id], parts: true })}>{t('Mover/redimensionar imagem')}</Btn>}
        <Btn sm onClick={() => S.set({ sel: [rid] })}>{t('Selecionar moldura')}</Btn>
      </div>
      <div className="row" style={{ flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
        <Btn sm onClick={() => edit(t('Preencher moldura'), (sh) => { const im = childByRole(sh, sh.objects.find((o) => o.id === rid)!, 'pres-img'); if (im) coverImage(im, f, 'cover'); })}>{t('Preencher')}</Btn>
        <Btn sm onClick={() => edit(t('Ajustar à moldura'), (sh) => { const im = childByRole(sh, sh.objects.find((o) => o.id === rid)!, 'pres-img'); if (im) coverImage(im, f, 'contain'); })}>{t('Ajustar inteira')}</Btn>
      </div>
      <div className="presForm" style={{ marginTop: 6 }}>
        <label><span>{t('Forma')}</span><select className="inp" value={f.shape} onChange={(e) => { const sh = e.target.value as FrameShape; edit(t('Forma da moldura'), (s) => setFrameSpec(s, rid, { shape: sh, radius: sh === 'round' ? Math.max(f.radius, 24) : 0, ...(sh === 'circle' ? { h: f.w } : {}) })); }}><option value="rect">{t('Retângulo')}</option><option value="round">{t('Arredondada')}</option><option value="circle">{t('Círculo/elipse')}</option></select></label>
        <label><span>{t('Largura')}</span><input className="inp" type="number" inputMode="numeric" key={'w' + f.w} defaultValue={Math.round(f.w)} onBlur={(e) => { const v = Number(e.target.value); if (v >= 10 && v <= 8000) edit(t('Tamanho da moldura'), (s) => setFrameSpec(s, rid, { w: v })); }} /></label>
        <label><span>{t('Altura')}</span><input className="inp" type="number" inputMode="numeric" key={'h' + f.h} defaultValue={Math.round(f.h)} onBlur={(e) => { const v = Number(e.target.value); if (v >= 10 && v <= 8000) edit(t('Tamanho da moldura'), (s) => setFrameSpec(s, rid, { h: v })); }} /></label>
        {f.shape === 'round' && <label><span>{t('Cantos')}</span><input type="range" min={0} max={200} step={1} defaultValue={f.radius} onPointerUp={(e) => edit(t('Cantos da moldura'), (s) => setFrameSpec(s, rid, { radius: Number((e.target as HTMLInputElement).value) }))} /></label>}
        <label><span>{t('Borda')}</span><input type="range" min={0} max={60} step={1} defaultValue={f.border} onPointerUp={(e) => edit(t('Borda da moldura'), (s) => setFrameSpec(s, rid, { border: Number((e.target as HTMLInputElement).value) }))} /></label>
        <label><span>{t('Cor da borda')}</span><input type="color" value={f.borderColor} onChange={(e) => edit(t('Borda da moldura'), (s) => setFrameSpec(s, rid, { borderColor: e.target.value }))} /></label>
      </div>
      <p className="lbl" style={{ marginTop: 4 }}>{t('Com «Mover/redimensionar imagem», arraste e use as pegas no palco: a imagem continua recortada pela moldura.')}</p>
      {animRow}{hint}
    </Section>;
  }
  return <Section title={t('Apresentação')} open={false} icon="sparkle">
    <p className="lbl">{t('Elemento de apresentação. Edite cores, textos e formas selecionando as partes (botão «Partes» ou camadas).')}</p>
    {animRow}{hint}
  </Section>;
}
export const presentUid = uid;
