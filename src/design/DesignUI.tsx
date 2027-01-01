// Vetorano 1.0.1 — Design Studio: guias no palco, interruptores e assistente «Novo design».
import { useState } from 'react';
import { create } from 'zustand';
import type { Project } from '../core/types';
import { useApp, useUI } from '../core/store';
import { Btn, Field, Modal } from '../ui/widgets';
import { t } from '../i18n';
import { persistNew } from '../ui/Manager';
import { fitView } from '../ui/MenuBar';
import { DESIGN_PRESETS, MAX_DESIGN, designOf, designProject, guidesFor, presetOf, type GuideShape } from './presets';

interface GuideState { on: boolean; hidden: string[]; labels: boolean; toggle: () => void; flip: (id: string) => void; flipLabels: () => void }
const load = () => { try { return JSON.parse(localStorage.getItem('va-design-guides') || '{}'); } catch { return {}; } };
const save = (s: Partial<GuideState>) => { try { localStorage.setItem('va-design-guides', JSON.stringify({ on: s.on, hidden: s.hidden, labels: s.labels })); } catch { /* sem armazenamento */ } };
/** Preferência do aparelho (não do projeto): ligar/desligar guias não é uma edição e não entra no desfazer. */
export const useGuides = create<GuideState>()((set, get) => {
  const l = load();
  const put = (p: Partial<GuideState>) => { set(p); save({ ...get(), ...p }); };
  return { on: l.on ?? true, hidden: Array.isArray(l.hidden) ? l.hidden : [], labels: l.labels ?? true,
    toggle: () => put({ on: !get().on }), flip: (id) => { const h = get().hidden; put({ hidden: h.includes(id) ? h.filter((x) => x !== id) : [...h, id], on: true }); }, flipLabels: () => put({ labels: !get().labels }) };
});

/** Sobreposição em unidades do palco (escala com o canvas). Sem eventos de ponteiro: não bloqueia a seleção nem o arrasto. */
export function DesignGuides({ project, k }: { project: Project; k: number }) {
  const g = useGuides(); if (!g.on || !designOf(project)) return null;
  const list = guidesFor(project).filter((x) => !g.hidden.includes(x.id));
  if (!list.length) return null;
  const fs = Math.max(10 * k, Math.min(project.width, project.height) * 0.014);
  return <g data-design-guides="" pointerEvents="none" aria-hidden="true">
    {list.map((s, i) => <GuideMark key={s.id} s={s} k={k} fs={fs} i={i} labels={g.labels} />)}
  </g>;
}
function GuideMark({ s, k, fs, i, labels }: { s: GuideShape; k: number; fs: number; i: number; labels: boolean }) {
  const sw = 2 * k, dash = s.dash ? `${8 * k} ${6 * k}` : undefined, fill = s.fill ? s.color : 'none';
  const shape = s.kind === 'circle'
    ? <ellipse cx={s.x + s.w / 2} cy={s.y + s.h / 2} rx={s.w / 2} ry={s.h / 2} fill={fill} fillOpacity={0.1} stroke={s.color} strokeWidth={sw} strokeDasharray={dash} />
    : <rect x={s.x} y={s.y} width={s.w} height={s.h} fill={fill} fillOpacity={0.12} stroke={s.color} strokeWidth={sw} strokeDasharray={dash} />;
  // cada guia tem um lugar próprio para a etiqueta, para não se sobreporem quando as áreas partilham bordas
  const inset = s.kind === 'circle' ? 0.15 : 0, lx = s.end ? s.x + s.w : s.x + 8 * k + s.w * inset, at = s.at ?? 'in';
  const ly = at === 'above' ? s.y - fs * 0.5 : at === 'below' ? s.y + s.h + fs * 1.25 : at === 'inBottom' ? s.y + s.h - fs * 0.6 : s.y + s.h * inset + fs * 1.25;
  void i;
  const text = `${t(s.label)}${s.note ? ' · ' + t(s.note) : ''}`;
  return <g data-guide={s.id}>{shape}{labels && <text x={lx} y={ly} fontSize={fs} fontFamily="system-ui,sans-serif" fontWeight={600} textAnchor={s.end ? 'end' : 'start'} fill={s.color} stroke="rgba(255,255,255,.92)" strokeWidth={Math.min(3 * k, fs * 0.22)} strokeLinejoin="round" paintOrder="stroke">{text}</text>}</g>;
}

/** Menu das guias (desktop e toque): usa o menu de contexto do estúdio. */
export function guidesMenu(x: number, y: number) {
  const S = useApp.getState(), p = S.project; if (!p) return;
  const g = useGuides.getState(), list = guidesFor(p);
  S.set({ menu: { x, y, title: t('Guias do Design Studio'), items: [
    { label: t('Mostrar guias'), on: g.on, run: () => g.toggle() },
    { label: t('Etiquetas das guias'), on: g.labels, run: () => g.flipLabels() },
    ...list.map((s, i) => ({ label: t(s.label), hint: s.note ? t(s.note) : undefined, on: g.on && !g.hidden.includes(s.id), sep: i === 0, run: () => g.flip(s.id) })),
  ] } });
}

/** Botão do cabeçalho do editor quando o projeto é um design. */
export function DesignBadge() {
  const S = useUI(); const d = designOf(S.project); const g = useGuides();
  if (!d) return null;
  return <button type="button" className="btn sm designBadge" aria-pressed={g.on} title={t('Guias do Design Studio (toque para escolher)')} onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); guidesMenu(r.left, r.bottom + 4); }}>
    <span className="designDot" /><span className="dsLong">{t('Design Studio')}</span><span className="dsShort">{t('Guias')}</span><small>{t(presetOf(d.preset).name)}</small>
  </button>;
}

export function DesignWizard({ onClose }: { onClose: () => void }) {
  const S = useUI(); const [preset, setPreset] = useState('yt-thumb'); const [name, setName] = useState(t('Meu design')); const [w, setW] = useState(1600); const [h, setH] = useState(900); const [starter, setStarter] = useState(true); const [busy, setBusy] = useState(false);
  const pr = presetOf(preset), custom = preset === 'custom', W = custom ? w : pr.w, H = custom ? h : pr.h;
  const bad = !(W >= 16 && H >= 16 && W <= MAX_DESIGN && H <= MAX_DESIGN && W * H <= 40e6) ? t('Use entre 16 e {m} px por lado (até 40 megapíxeis).', { m: MAX_DESIGN }) : '';
  const create = async () => {
    setBusy(true);
    try {
      if (S.project) { await S.closeProject(); if (useApp.getState().project) throw new Error(t('Guarde as alterações do projeto antes de abrir outro.')); }
      const p = designProject(name.trim() || t('Meu design'), preset, W, H, starter); await persistNew(p); onClose(); await S.openProject(p);
      useApp.getState().setMode('draw'); setTimeout(fitView, 150);
    } catch (e: any) { S.toast(t('Erro: ') + e.message, 'err'); setBusy(false); }
  };
  return <Modal title={t('Novo design — Design Studio')} onClose={onClose} wide footer={<><Btn onClick={onClose}>{t('Cancelar')}</Btn><Btn pri onClick={create} disabled={busy || !!bad || !name.trim()}>{busy ? t('A criar…') : t('Criar design')}</Btn></>}>
    <div className="grid gap-3">
      <p className="lbl">{t('Thumbnails, banners, artes para redes, cartazes e composições com personagens. Usa o mesmo editor, camadas, textos, formas, imagens e a biblioteca de personagens; grava no formato .vanim de sempre.')}</p>
      <Field label={t('Nome')}><input className="inp" value={name} onChange={(e) => setName(e.target.value)} enterKeyHint="done" /></Field>
      <div className="designPresets" role="radiogroup" aria-label={t('Modelo')}>
        {DESIGN_PRESETS.map((x) => { const s = 54 / Math.max(x.w, x.h); return <label key={x.id} className={'designPreset' + (preset === x.id ? ' on' : '')}>
          <input type="radio" name="design-preset" checked={preset === x.id} onChange={() => setPreset(x.id)} />
          <span className="dpBox"><i style={{ width: Math.max(8, Math.round(x.w * s)), height: Math.max(8, Math.round(x.h * s)) }}>{x.id === 'yt-banner' && <b style={{ width: Math.round(1546 * s), height: Math.max(2, Math.round(423 * s)) }} />}</i></span>
          <span><strong>{t(x.name)}</strong><small>{t(x.desc)}</small></span></label>; })}
      </div>
      {custom && <div className="row" style={{ gap: 8 }}>
        <Field label={t('Largura (px)')}><input className="inp" type="number" inputMode="numeric" min={16} max={MAX_DESIGN} value={w} onChange={(e) => setW(Math.round(Number(e.target.value) || 0))} /></Field>
        <Field label={t('Altura (px)')}><input className="inp" type="number" inputMode="numeric" min={16} max={MAX_DESIGN} value={h} onChange={(e) => setH(Math.round(Number(e.target.value) || 0))} /></Field>
      </div>}
      {bad && <div className="lbl" style={{ color: 'var(--danger)' }}>{bad}</div>}
      {preset === 'yt-banner' && <div className="lbl">{t('Inclui guias de TV, PC, tablet, celular e da área segura central de 1546 × 423 px. As áreas por dispositivo são referências aproximadas: o recorte real varia com o ecrã e a janela.')}</div>}
      <label className="row"><input type="checkbox" checked={starter} onChange={(e) => setStarter(e.target.checked)} />{t('Começar com uma arte de exemplo editável')}</label>
    </div>
  </Modal>;
}
