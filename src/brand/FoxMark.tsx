/** Raposa em V: a cauda é a haste esquerda da letra; pescoço e cabeça são a direita. */
export const MARK = {
  tip: 'M3.9 21.2C4.2 15 6 9 9 4 13 8 16.3 12.5 18.6 17.8Z',
  tail: 'M30.5 60C22 57.5 11 50 6 37 4.5 33 3.7 29 3.7 25L20.5 21.5C27.5 32 30.5 45 30.5 60Z',
  head: 'M34.5 60C33.5 46 35.5 34 40.5 25.5L39.5 6 48.5 13 57 5.5 57 18.5 63.5 27.5C61 30.5 57.5 32 53.5 32.2 53 45 46.5 55.5 34.5 60Z',
};
export default function FoxMark({ size = 42 }: { size?: number }) {
  return <svg className="fox-mark" width={size} height={size} viewBox="0 0 66 64" fill="currentColor" aria-hidden="true">
    <path d={MARK.tip} opacity=".55" /><path d={MARK.tail} /><path d={MARK.head} />
  </svg>;
}
/** Ícone de aplicação com o fundo na cor pedida (usado no separador do navegador). */
export const markIcon = (bg: string, tip = '#ffffff99') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${bg}"/><g transform="translate(7 7.4) scale(.75)" fill="#fff"><path d="${MARK.tip}" fill="${tip}"/><path d="${MARK.tail}"/><path d="${MARK.head}"/></g></svg>`;
