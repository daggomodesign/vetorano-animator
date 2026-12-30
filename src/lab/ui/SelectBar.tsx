// Barra da seleção no palco: o que está escolhido e o que se pode fazer com isso, sem abrir o painel.
import { Ic } from '../../ui/Icons';
import { tLab as t } from '../../i18n';
import { membersOf, PARENT, partName, resetPart } from '../frames';
import type { Obj } from '../../core/types';
import { picked, setPro, useLab } from '../store';

export function SelectBar({ view, objs }: { view: string; objs: Obj[] }) {
  const part = useLab((s) => s.part), picks = useLab((s) => s.picks), many = useLab((s) => s.many), pro = useLab((s) => s.pro), set = useLab((s) => s.set);
  if (!pro) return null;
  const list = picked({ part, picks }), one = list.length === 1 ? list[0] : null, up = one ? PARENT[one] : undefined;
  const locked = list.length > 0 && list.every((p) => pro.lock.includes(p));
  const name = one ? t(partName(one)) : list.length ? t('{n} peças', { n: list.length }) : many ? t('Toque nas peças ou desenhe um retângulo') : t('Toque numa peça');
  const B = ({ icon, label, on, off, run }: { icon: string; label: string; on?: boolean; off?: boolean; run: () => void }) => (
    <button type="button" className={on ? 'on' : ''} aria-pressed={on} disabled={off} title={label} aria-label={label} onClick={run}><Ic n={icon} s={17} /></button>
  );
  return (
    <div className="labSelBar" role="toolbar" aria-label={t('Seleção')} onPointerDown={(e) => e.stopPropagation()}>
      <span aria-live="polite">{name}</span>
      <B icon="up" label={t('Selecionar a peça de cima')} off={!up || !membersOf(view, up, objs).length} run={() => up && set({ part: up, picks: [] })} />
      <B icon="marquee" label={t('Selecionar várias')} on={many} run={() => set({ many: !many, picks: !many && part ? [part] : [] })} />
      <B icon={locked ? 'lock' : 'unlock'} label={t(locked ? 'Desbloquear' : 'Bloquear')} off={!list.length} run={() => setPro({ lock: locked ? pro.lock.filter((p) => !list.includes(p)) : [...new Set([...pro.lock, ...list])] })} />
      <B icon="eyeoff" label={t('Esconder na sala')} off={!list.length} run={() => { setPro({ hid: [...new Set([...pro.hid, ...list])] }); set({ part: null, picks: [] }); }} />
      {pro.hid.length > 0 && <B icon="eye" label={t('Mostrar escondidas')} run={() => setPro({ hid: [] })} />}
      <B icon="reset" label={t('Repor peça')} off={!list.length || locked} run={() => useLab.getState().edit((r) => resetPart(r, list.flatMap((p) => membersOf(view, p, objs))))} />
      <B icon="close" label={t('Limpar seleção')} off={!list.length} run={() => set({ part: null, picks: [], many: false })} />
    </div>
  );
}
