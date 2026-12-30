// Copiar e colar propriedades: o mesmo menu na barra rápida, no menu Editar e nos atalhos.
import { canAutoKey, isDrawSafe, useApp, type MenuItem } from '../core/store';
import { copyStyle, kindsOf, pasteStyle, STYLE_KINDS, type StyleKind } from '../core/clip';
import { objOf, shotOf } from '../core/ops';
import { previewShot } from '../engine/scene';
import type { InterpT } from '../core/types';
import { t } from '../i18n';

const nameOf = (k: StyleKind) => t(STYLE_KINDS.find(([x]) => x === k)![1]).toLocaleLowerCase();
const listOf = (ks: StyleKind[]) => ks.map(nameOf).join(', ');
export function copyLook() {
  const s = useApp.getState(), id = s.sel[0], o = id && s.project ? objOf(s.shot(), id) : null; if (!o) return s.toast(t('Selecione um objeto.'));
  if (!kindsOf(o.type).length) return s.toast(t('Esta camada não tem propriedades de aspeto para copiar.'));
  const p = previewShot(s.shot(), s.frame, s.project!.fps).byId.get(id)!.p, clip = copyStyle(o, p); s.set({ styleClip: clip });
  s.toast(t('Copiado de «{n}»: {l}.', { n: o.name, l: listOf(clip.kinds) }), 'ok');
}
export function pasteLook(want?: StyleKind[]) {
  const s = useApp.getState(), clip = s.styleClip; if (!clip) return s.toast(t('Copie primeiro as propriedades de um objeto.')); if (!s.sel.length) return s.toast(t('Selecione um objeto.'));
  let r = { count: 0, kinds: [] as StyleKind[] }; s.mutate('Colar propriedades', (p) => { r = pasteStyle(shotOf(p, s.shotId), clip, s.sel, want ?? clip.kinds, s.frame, canAutoKey(s), s.settings.interp as InterpT, isDrawSafe(s)); });
  s.toast(r.count ? t('Colado em {c}: {l}. Forma, tamanho e nome não mudam.', { c: r.count > 1 ? `${r.count} ${t('objetos')}` : `«${objOf(s.shot(), s.sel[0])?.name}»`, l: listOf(r.kinds) }) : t('Este objeto não tem as propriedades copiadas ou está bloqueado.'), r.count ? 'ok' : 'err');
}
export function styleItems(): MenuItem[] {
  const s = useApp.getState(), sh = s.shot(), clip = s.styleClip, o = objOf(sh, s.sel[0]), can = clip ? clip.kinds.filter((k) => s.sel.some((id) => { const q = objOf(sh, id); return q && kindsOf(q.type).includes(k); })) : [];
  return [
    { label: t('Copiar propriedades'), icon: 'copy', hint: o ? listOf(kindsOf(o.type)) : undefined, off: !o || !kindsOf(o.type).length, run: copyLook },
    { label: t('Colar propriedades'), icon: 'paste', sep: true, off: !can.length, hint: clip ? t('de «{n}»: {l}', { n: clip.name, l: can.length ? listOf(can) : '—' }) : t('nada copiado ainda'), run: () => pasteLook() },
    ...(can.length > 1 ? can.map((k): MenuItem => ({ label: t('Colar só: {n}', { n: nameOf(k) }), hint: t(STYLE_KINDS.find(([x]) => x === k)![2]), run: () => pasteLook([k]) })) : []),
  ];
}
export function styleMenu(x: number, y: number) { useApp.getState().set({ menu: { x, y, title: t('Propriedades de aspeto'), items: styleItems() } }); }
