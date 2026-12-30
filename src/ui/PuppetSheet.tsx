// RC10+ — Painel de ações da Marionete no telemóvel. Fica encostado por baixo do palco (nunca por cima do desenho):
//   · em cima, o que o dedo faz no palco — Arrastar, Rodar, Mover, Tamanho ou Pivô;
//   · em baixo, leitura ao vivo da parte + atalhos contextuais de animação (chave, puxar 2×, endireitar,
//     copiar/colar pose, onion skin, movimentos de personagem e suavização) ou o slider fino da ação escolhida.
import { useState } from 'react';
import { canAutoKey, isDrawSafe, useUI, type MenuItem } from '../core/store';
import { flipObjs, objOf, setProp, shotOf } from '../core/ops';
import { isBend, isPin, linked, rigParts, rigRoot, straighten } from '../core/joints';
import { charRootOf } from './Panels';
import { copyPoseAction, openCharQuickMenu, openEasingMenu, pastePoseAction, QuickValuePopover, savePoseAction, selKeysAt } from './AnimBar';
import { t } from '../i18n';
import { Ic } from './Icons';
import { PAD, Tray, type PadAct, type PadCtl, type PadPose } from './PuppetPad';

export function PuppetSheet({ part, count, can, act, pose, zoom, ctl, onAct, idle, pivot, onPivot, onCenter }: {
  /** a mudar o pivô */ pivot?: boolean; onPivot: () => void; onCenter?: () => void;
  part: { id: string; name: string } | null; /** peças escolhidas */ count: number; can: string[]; act: PadAct; pose: PadPose | null; zoom: number; ctl: PadCtl;
  onAct: (a: PadAct) => void; /** a reproduzir */ idle?: boolean;
}) {
  const S = useUI();
  const [opPop, setOpPop] = useState(false);
  const sh = S.shot(), drawSafe = isDrawSafe(S), auto = canAutoKey(S);
  const able = (a: PadAct, handle: string) => !part || (a === 'pull' ? can.includes('puprot') : can.includes(handle));
  const cur: PadAct = PAD.some(([a, h]) => a === act && able(a, h)) ? act : 'pull';

  const obj = part ? objOf(sh, part.id) : null;
  const isJoint = !!obj && (isBend(sh, obj) || isPin(sh, obj));
  const hasRig = !!(part && rigRoot(sh, part.id)) || sh.objects.some((o) => o.visible && !o.locked && rigParts(sh, o).length > 1);
  const hasChar = !!(part ? charRootOf(sh, part.id) : sh.objects.find((o) => o.visible && o.d.character));
  const partKeys = part ? selKeysAt(sh, [part.id], S.frame) : [];

  const doReset = () => {
    if (!part || !obj) return;
    if (isJoint) {
      S.mutate('Endireitar', (p) => straighten(shotOf(p, S.shotId), part.id, S.frame, auto, drawSafe));
    } else if (cur === 'scale') {
      S.mutate('Tamanho 100%', (p) => { const s = shotOf(p, S.shotId); setProp(s, part.id, 'scaleX', 1, S.frame, auto, 'easeInOut', drawSafe); setProp(s, part.id, 'scaleY', 1, S.frame, auto, 'easeInOut', drawSafe); });
    } else {
      S.mutate('Zerar giro', (p) => setProp(shotOf(p, S.shotId), part.id, 'rotation', 0, S.frame, auto, 'easeInOut', drawSafe));
    }
  };

  const openMore = (e: React.MouseEvent<HTMLButtonElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    const items: MenuItem[] = [];
    if (!drawSafe && hasRig) {
      items.push({ label: t('Gravar pose da figura inteira'), icon: 'key', hint: t('Cria chaves em todas as juntas no Q{f}', { f: S.frame + 1 }), run: () => savePoseAction(true) });
    }
    if (!drawSafe) {
      items.push({ label: t('Suavização (easing)…'), icon: 'curve', run: () => openEasingMenu(b.left - 180, b.top - 12, part ? [part.id] : undefined) });
    }
    if (part) {
      items.push({ label: t('Opacidade da parte…'), icon: 'onion', sep: items.length > 0, run: () => setOpPop(true) });
      items.push({ label: t('Espelhar horizontalmente'), icon: 'flipH', run: () => S.mutate('Espelhar', (p) => flipObjs(shotOf(p, S.shotId), [part.id], 'h', S.frame, auto, drawSafe)) });
    }
    if (hasChar) {
      items.push({ label: t('Movimentos e expressões…'), icon: 'chars', sep: true, run: () => openCharQuickMenu(b.left - 180, b.top - 12) });
    }
    items.push({ label: t('Abrir Propriedades completas'), icon: 'props', sep: true, run: () => S.set({ puppet: false, puppetOpen: [], panel: 'props', panelOpen: true }) });
    S.set({ menu: { x: b.left - 180, y: b.top - 12, title: part ? part.name : t('Marionete'), items } });
  };

  const summary = pose
    ? `${Math.round(pose.rot)}°` + (Math.round(Math.abs(pose.sx) * 100) !== 100 ? ` · ${Math.round(Math.abs(pose.sx) * 100)}%` : '')
    : '';

  return <div className="pupSheet" data-puppet="" data-idle={idle || undefined} role="group" aria-label={part ? t('Ações da parte {n}', { n: part.name }) : t('Ações da Marionete')}>
    {opPop && part && <QuickValuePopover prop="opacity" onClose={() => setOpPop(false)} />}
    <div className="pupActs" role="toolbar" aria-label={t('O que o dedo faz no palco')}>
      {PAD.map(([a, h, ic, label]) => <button key={a} type="button" data-act={a} aria-pressed={!pivot && cur === a} disabled={!able(a, h)} onClick={() => onAct(a)}><Ic n={ic} s={19} /><span>{t(label)}</span></button>)}
      <button type="button" data-act="pivot" aria-label={t('Editar pivô')} aria-pressed={!!pivot} disabled={!part} onClick={onPivot}><Ic n="pivot" s={19} /><span>{t('Pivô')}</span></button>
    </div>
    <div className="pupSheetBody">
      {!part || !pose ? <div className="pupEmptyTools">
        <p className="pupSheetHint">{count > 1 ? t('{n} peças escolhidas: toque numa só para a ajustar.', { n: count }) : t('Toque numa parte no palco ou na régua acima.')}</p>
        <div className="pupQuickRow">
          {!drawSafe && hasRig && <button type="button" className="pupMini" onClick={() => savePoseAction(true)}><Ic n="keyadd" s={14} /><span>{t('Gravar figura')}</span></button>}
          {!drawSafe && S.frameClip && <button type="button" className="pupMini accent" onClick={() => pastePoseAction()}><Ic n="paste" s={14} /><span>{t('Colar pose')}</span></button>}
          <button type="button" className={'pupMini' + (S.onion.on ? ' active' : '')} aria-pressed={S.onion.on} onClick={() => S.set({ onion: { ...S.onion, on: !S.onion.on } })}><Ic n="onion" s={14} /><span>{t('Onion')}</span></button>
          {hasChar && <button type="button" className="pupMini accent" onClick={(e) => { const b = e.currentTarget.getBoundingClientRect(); openCharQuickMenu(b.left, b.top - 12); }}><Ic n="chars" s={14} /><span>{t('Movimentos')}</span></button>}
          <button type="button" className="pupMini" aria-label={t('Mais ações da Marionete')} onClick={openMore}><Ic n="more" s={14} /><span>{t('Mais')}</span></button>
        </div>
      </div>
        : pivot ? <div className="pupSheetPivot"><p><b className="pupSheetName">{part.name}</b>{t('Arraste no palco para levar o pivô ao sítio onde a peça gira.')}</p>{onCenter && <button type="button" className="btn" onClick={onCenter}>{t('Centrar')}</button>}<button type="button" className="btn pri" onClick={onPivot}>{t('Concluir')}</button></div>
        : cur === 'pull' ? <div className="pupPullRich">
          <div className="pupMetaRow">
            <b className="pupSheetName">{part.name}</b>
            <span className="pupStat">{summary}</span>
            {drawSafe ? <span className="pupBadge safe">{t('Desenho · sem chaves')}</span>
              : partKeys.length > 0 ? <span className="pupBadge keyed">◆ Q{S.frame + 1}</span>
              : <span className="pupBadge">{auto ? t('Auto ON') : t('Sem chave')}</span>}
          </div>
          <div className="pupQuickRow">
            {!drawSafe && <button type="button" className={'pupMini key' + (partKeys.length ? ' on' : '')} aria-pressed={partKeys.length > 0} title={t('Gravar chave desta parte no Q{f}', { f: S.frame + 1 })} onClick={() => savePoseAction(false)}><Ic n={partKeys.length ? 'key' : 'keyadd'} s={14} /><span>{partKeys.length ? t('Chave ✓') : t('Chave')}</span></button>}
            {obj && linked(sh, obj) && <button type="button" className={'pupMini' + (S.rigPull ? ' active' : '')} aria-pressed={S.rigPull} title={t('Dobra duas partes juntas ao arrastar')} onClick={() => S.set({ rigPull: !S.rigPull })}><Ic n="pull" s={14} /><span>{t('Puxar 2×')}</span></button>}
            <button type="button" className="pupMini" title={t(isJoint ? 'Endireitar articulação' : 'Zerar giro')} onClick={doReset}><Ic n="straight" s={14} /><span>{isJoint ? t('Endir.') : '0°'}</span></button>
            <button type="button" className="pupMini" title={t('Copiar pose deste quadro')} onClick={() => copyPoseAction([part.id])}><Ic n="copy" s={14} /><span>{t('Copiar')}</span></button>
            {!drawSafe && S.frameClip && <button type="button" className="pupMini accent" title={t('Colar pose no quadro atual')} onClick={() => pastePoseAction([part.id])}><Ic n="paste" s={14} /><span>{t('Colar')}</span></button>}
            <button type="button" className={'pupMini' + (S.onion.on ? ' active' : '')} aria-pressed={S.onion.on} title={t('Mostrar quadros anteriores/seguintes')} onClick={() => S.set({ onion: { ...S.onion, on: !S.onion.on } })}><Ic n="onion" s={14} /><span>{t('Onion')}</span></button>
            {hasChar && <button type="button" className="pupMini accent" title={t('Movimentos e expressões do personagem')} onClick={(e) => { const b = e.currentTarget.getBoundingClientRect(); openCharQuickMenu(b.left, b.top - 12); }}><Ic n="chars" s={14} /><span>{t('Movim.')}</span></button>}
            <button type="button" className="pupMini" aria-label={t('Mais ações da parte')} onClick={openMore}><Ic n="more" s={14} /></button>
          </div>
        </div>
        : <div className="pupTrayRich">
          <Tray key={part.id + cur} docked id={part.id} name={part.name} act={cur} pose={pose} zoom={zoom} ctl={ctl} />
          <div className="pupTrayQuick">
            {!drawSafe && <button type="button" className={'pupMini key' + (partKeys.length ? ' on' : '')} aria-label={t('Gravar chave')} title={t('Gravar chave')} onClick={() => savePoseAction(false)}><Ic n={partKeys.length ? 'key' : 'keyadd'} s={14} /></button>}
            <button type="button" className="pupMini" aria-label={t('Redefinir')} title={t('Redefinir')} onClick={doReset}><Ic n="straight" s={14} /></button>
            <button type="button" className="pupMini" aria-label={t('Mais ações')} title={t('Mais ações')} onClick={openMore}><Ic n="more" s={14} /></button>
          </div>
        </div>}
    </div>
  </div>;
}
