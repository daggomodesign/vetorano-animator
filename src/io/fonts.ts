import type { Asset, Project } from '../core/types';
import { uid } from '../core/util';
import { BUILTIN_FONTS, builtinFamily, customFont } from '../engine/fonts';
import { FONT_DATA } from '../content/fonts/data';
import { t } from '../i18n';
import { bytesToDataURL, dataURLToBytes, getAsset, registerAsset } from './assets';

const limit = 5 * 1024 * 1024;
const loaded = new Map<string,FontFace>();
export const fontAvailable = (id: string) => loaded.has(id);
async function activate(a: Asset) {
  const id = a.meta.id;
  if (!customFont(id) || a.data.length > limit*4/3+64 || !/^data:font\/(ttf|otf|woff2);base64,/.test(a.data)) return false;
  const bytes = dataURLToBytes(a.data);
  if (bytes.length > limit) return false;
  const face = await new FontFace(id,bytes.slice().buffer).load();
  const prev = loaded.get(id);
  if (prev) document.fonts.delete(prev);
  document.fonts.add(face);
  loaded.set(id,face);
  return true;
}
let builtin: Promise<unknown> | null = null;
/** Regista as fontes incluídas na página. Vêm dentro da aplicação: não há pedido de rede. */
export function loadBuiltinFonts() {
  if (typeof document === 'undefined' || !document.fonts || typeof FontFace === 'undefined') return Promise.resolve();
  return (builtin ??= Promise.all(BUILTIN_FONTS.map(async ([id]) => { try { document.fonts.add(await new FontFace(builtinFamily(id), dataURLToBytes('data:font/woff2;base64,' + FONT_DATA[id]).slice().buffer).load()); } catch { /* fica a fonte do sistema */ } })));
}
export async function importFont(file: File): Promise<Asset> {
  if (file.size > limit) throw new Error(t('A fonte excede o limite de 5 MiB.'));
  const ext = file.name.match(/\.(ttf|otf|woff2)$/i)?.[1].toLowerCase();
  if (!ext) throw new Error(t('Escolha uma fonte TTF, OTF ou WOFF2.'));
  try {
    const mime = 'font/'+ext;
    const a: Asset = {meta:{id:uid('font_'),name:file.name,kind:'font',size:file.size,mime},data:bytesToDataURL(new Uint8Array(await file.arrayBuffer()),mime)};
    if (await activate(a)) { registerAsset(a); return a; }
  } catch { /* O parser do navegador rejeitou os dados. */ }
  throw new Error(t('Fonte inválida ou não suportada pelo navegador.'));
}
export async function loadFonts(p: Project) {
  await loadBuiltinFonts();
  for (const face of loaded.values()) document.fonts.delete(face);
  loaded.clear();
  const missing = new Set<string>();
  for (const meta of Object.values(p.assets)) {
    if (meta.kind !== 'font') continue;
    const a = getAsset(meta.id);
    try { if (a && await activate(a)) continue; } catch { /* avisar sem bloquear a abertura */ }
    missing.add(meta.name);
  }
  for (const sc of p.scenes) for (const sh of sc.shots) for (const o of sh.objects) {
    const id = o.d.text?.font;
    if (customFont(id) && !p.assets[id]) missing.add(id);
  }
  return [...missing];
}
