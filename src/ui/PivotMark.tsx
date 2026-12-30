// Pivô da peça. As cores são fixas de propósito: a marca fica sobre a arte, não sobre os painéis, e com a cor de destaque
// do tema sumia no papel claro (temas escuros) ou na arte escura (tema claro). Contorno escuro, halo branco e centro
// vermelho leem-se em qualquer fundo e em qualquer tema.
export const PIVOT_RED = '#e0342b', PIVOT_INK = '#16171c';
export function PivotMark({ x, y, k, grab, touch }: { x: number; y: number; k: number; /** pega para arrastar */ grab?: boolean; touch?: boolean }) {
  // Visual leve e translúcido para não tapar detalhes da arte, mantendo alvo de toque amplo e fácil de arrastar.
  const r = (grab ? 5.2 : 3.2) * k, a = (grab ? 11.2 : 6.8) * k;
  return <g data-pivot="" data-pivot-grab={grab || undefined} pointerEvents={grab ? undefined : 'none'} style={grab ? { cursor: 'move' } : undefined}>
    {grab && <circle data-h="pivot" cx={x} cy={y} r={(touch ? 26 : 16) * k} fill="transparent" />}
    <g pointerEvents="none" fill="none" strokeLinecap="round">
      {[[grab ? 2.8 : 2.1, '#fff', 0.78], [grab ? 1.25 : 0.95, PIVOT_INK, 0.9]].map(([w, c, o]) => <path key={String(c)} d={`M${x - a} ${y}H${x - r}M${x + r} ${y}H${x + a}M${x} ${y - a}V${y - r}M${x} ${y + r}V${y + a}`} stroke={c as string} strokeOpacity={o as number} strokeWidth={(w as number) * k} />)}
      <circle cx={x} cy={y} r={r} fill="#fff" fillOpacity={grab ? '.28' : '.18'} stroke="#fff" strokeOpacity=".82" strokeWidth={(grab ? 2.2 : 1.7) * k} />
      <circle cx={x} cy={y} r={r} fill="none" stroke={grab ? PIVOT_RED : PIVOT_INK} strokeOpacity=".92" strokeWidth={(grab ? 1.25 : 0.95) * k} />
      <circle cx={x} cy={y} r={(grab ? 2.1 : 1.35) * k} fill={PIVOT_RED} />
    </g>
  </g>;
}
