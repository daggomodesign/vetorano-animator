import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../core/store';
import { importFont, fontAvailable, loadBuiltinFonts } from '../io/fonts';
import { BUILTIN_FONTS, builtinFamily } from '../engine/fonts';
import { FONTS } from '../engine/render';
import { Ic } from './Icons';
import { t } from '../i18n';

interface Item { id: string; name: string; family: string; note?: string; disabled?: boolean }

const SYS_FONTS: [string, string][] = [['sans', 'Sans (sistema)'], ['serif', 'Serif (sistema)'], ['mono', 'Monoespaçada'], ['display', 'Display (Impact)'], ['hand', 'Manuscrita (sistema)']];

export function FontPicker({ fontId, sample, bold, onPick }: { fontId: string; sample: string; bold?: boolean; onPick: (id: string) => void }) {
  const project = useApp((s) => s.project)!;
  const [q, setQ] = useState(''), [open, setOpen] = useState(false);
  useEffect(() => { loadBuiltinFonts().catch(() => {}); }, []);

  const items = useMemo<Item[]>(() => {
    const list: Item[] = [];
    for (const [id, name, use] of BUILTIN_FONTS) list.push({ id, name, family: `${builtinFamily(id)}, sans-serif`, note: t(use) });
    for (const a of Object.values(project.assets)) if (a.kind === 'font') list.push({ id: a.id, name: a.name.replace(/\.(ttf|otf|woff2)$/i, ''), family: a.id, note: t('Importada'), disabled: !fontAvailable(a.id) });
    for (const [id, name] of SYS_FONTS) list.push({ id, name, family: FONTS[id] ?? FONTS.sans, note: t('Do aparelho') });
    return list;
  }, [project.assets]);

  const cur = items.find((x) => x.id === fontId);
  const curFamily = cur?.family ?? (fontId && !items.some((x) => x.id === fontId) ? fontId : undefined) ?? FONTS.sans;
  const txt = sample.trim() || t('Amostra Vetorano');
  const qq = q.trim().toLowerCase();
  const filtered = items.filter((it) => !qq || `${it.name} ${it.note ?? ''} ${it.id}`.toLowerCase().includes(qq));

  return <div className="fontPicker">
    <div className="fontPrevCard">
      <div className="fontPrevSample" style={{ fontFamily: curFamily, fontWeight: bold ? 700 : 400 }} data-font-preview="">{txt}</div>
      <div className="fontPrevMeta"><span>{cur?.name ?? fontId}</span>{cur?.note && <small> · {cur.note}</small>}</div>
    </div>
    <div className="row" style={{ gap: 4, flexWrap: 'nowrap' }}>
      <label className="fontSearch">
        <Ic n="search" s={15} />
        <input type="search" className="inp" aria-label={t('Pesquisar fonte')} placeholder={t('Pesquisar fonte…')} value={q} onFocus={() => setOpen(true)} onChange={(e) => { setQ(e.target.value); setOpen(true); }} />
      </label>
      <button type="button" className={'btn sm fontListToggle' + (open ? ' pri' : '')} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? t('Recolher') : t('Fontes')}</button>
    </div>
    {open && <div className="fontList" role="listbox" aria-label={t('Fontes disponíveis')}>
      {filtered.map((it) => (
        <button key={it.id} type="button" role="option" aria-selected={fontId === it.id} disabled={it.disabled} className={'fontItem' + (fontId === it.id ? ' on' : '')} onClick={() => { onPick(it.id); setOpen(false); }}>
          <span className="fontItemGlyph" style={{ fontFamily: it.family, fontWeight: bold ? 700 : 400 }}>{txt.slice(0, 22)}</span>
          <span className="fontItemLabel"><b>{it.name}</b><small>{it.disabled ? t('Indisponível neste projeto') : it.note}</small></span>
        </button>
      ))}
      {!filtered.length && <p className="lbl" style={{ padding: 8 }}>{t('Nenhuma fonte encontrada para «{q}».', { q })}</p>}
    </div>}
    <button type="button" className="btn sm fontImportBtn" onClick={() => {
      const input = document.createElement('input'); input.type = 'file'; input.accept = '.ttf,.otf,.woff2';
      input.onchange = async () => {
        const file = input.files?.[0]; if (!file) return;
        try { const { meta } = await importFont(file); onPick(meta.id); useApp.getState().toast(t('Fonte importada: ') + meta.name, 'ok'); }
        catch (e) { useApp.getState().toast((e as Error).message, 'err'); }
      };
      input.click();
    }}><Ic n="import" s={14} />{t('Importar fonte (TTF, OTF, WOFF2)')}</button>
  </div>;
}
