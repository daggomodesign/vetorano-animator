// Barra flutuante do palco: recolhível (o editor lembra-se), muda de lado quando ia tapar a peça e, com `movable`,
// pode ser arrastada por qualquer ponto do palco pelo punho ⠿ (posição guardada por barra, sem tocar no desenho).
import { useRef, useState, type ReactNode } from 'react';
import { t } from '../i18n';
import { Ic } from './Icons';
import { useStageInfo } from './stageInfo';

const read = (id: string, initial: boolean) => { try { const v = localStorage.getItem('va-barra-' + id); return v === null ? initial : v === '1'; } catch { return initial; } };
const readPos = (id: string): { x: number; y: number } | null => { try { const v = JSON.parse(localStorage.getItem('va-barpos-' + id) || 'null'); return v && typeof v.x === 'number' ? v : null; } catch { return null; } };

export function StageBar({ id, label, short, icon, cls = '', keep, start = true, movable = false, children }: { id: string; label: string; short: string; icon: string; cls?: string; keep?: boolean; start?: boolean; movable?: boolean; children: ReactNode }) {
  const side = useStageInfo((s) => s.side), [open, setOpen] = useState(() => read(id, start)), [pos, setPos] = useState(() => movable ? readPos(id) : null);
  const drag = useRef<{ dx: number; dy: number; pid: number } | null>(null);
  const turn = (v: boolean) => { setOpen(v); try { localStorage.setItem('va-barra-' + id, v ? '1' : '0'); } catch { /* sem armazenamento */ } };
  const style = pos ? { position: 'fixed' as const, left: pos.x, top: pos.y, right: 'auto', bottom: 'auto', zIndex: 28 } : undefined;
  const grip = movable ? (
    <button type="button" className="barMoveGrip" aria-label={t('Arrastar barra')} title={t('Arraste para mover a barra · dois toques repõem no lado')}
      style={{ touchAction: 'none' }}
      onDoubleClick={() => { setPos(null); try { localStorage.removeItem('va-barpos-' + id); } catch { /* */ } }}
      onPointerDown={(e) => {
        const r = e.currentTarget.parentElement!.getBoundingClientRect(); drag.current = { dx: r.left - e.clientX, dy: r.top - e.clientY, pid: e.pointerId };
        e.currentTarget.setPointerCapture(e.pointerId); e.stopPropagation();
      }}
      onPointerMove={(e) => {
        if (!drag.current || drag.current.pid !== e.pointerId) return;
        const x = Math.max(4, Math.min(innerWidth - 64, e.clientX + drag.current.dx)), y = Math.max(50, Math.min(innerHeight - 70, e.clientY + drag.current.dy));
        setPos({ x, y });
      }}
      onPointerUp={() => { if (drag.current) { drag.current = null; setPos((cur) => { try { if (cur) localStorage.setItem('va-barpos-' + id, JSON.stringify(cur)); } catch { /* */ } return cur; }); } }}
      onPointerCancel={() => { drag.current = null; }}
    >⠿</button>
  ) : null;

  if (!keep && !open) return <button type="button" className="barTab" style={pos ? { ...style, position: 'fixed' } : undefined} data-side={side} aria-expanded="false" aria-label={t('Mostrar: {n}', { n: t(label) })} title={t('Mostrar: {n}', { n: t(label) })} onClick={() => turn(true)}><Ic n={icon} s={17} /><span>{t(short)}</span></button>;
  return <div className={('quickBar ' + cls).trim()} style={style} data-side={side} data-free={pos ? '1' : undefined} role="toolbar" aria-label={t(label)}>
    {grip}{children}
    {!keep && <button type="button" className="barFold" aria-expanded="true" aria-label={t('Recolher: {n}', { n: t(label) })} title={t('Recolher')} onClick={() => turn(false)}><Ic n="chevR" s={16} /></button>}
  </div>;
}
