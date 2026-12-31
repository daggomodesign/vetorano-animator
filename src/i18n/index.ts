// i18n: o texto-fonte está em português; cada idioma adicional é um dicionário PT→idioma (ex.: en.ts). Para acrescentar um idioma, crie um ficheiro e registe-o aqui.
import { en } from './en';
import { enLab } from './en-lab';
import { en10 } from './en-10';
export const LANGS: Record<string, { name: string; dict: Record<string, string> }> = { pt: { name: 'Português', dict: {} }, en: { name: 'English', dict: { ...en10, ...enLab, ...en } } };
let cur = 'pt';
export const setLang = (l: string) => { cur = LANGS[l] ? l : 'pt'; };
export const getLang = () => cur;
/** Textos do Creator Lab: a mesma palavra portuguesa pode pedir outra tradução nesta sala («Ajustar» uma peça não é «Fit»). */
export function tLab(s: string, vars?: Record<string, string | number>): string {
  let r = cur === 'en' ? enLab[s] : undefined; if (r === undefined) return t(s, vars);
  if (vars) for (const k in vars) r = r.replace(`{${k}}`, String(vars[k])); return r;
}
export function t(s: string, vars?: Record<string, string | number>): string {
  let r = LANGS[cur].dict[s] ?? s;
  if (vars) for (const k in vars) r = r.replace(`{${k}}`, String(vars[k]));
  return r;
}
