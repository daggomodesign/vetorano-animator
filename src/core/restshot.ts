// Modo Desenho: os efeitos de texto não escondem nem encolhem o objecto, seja qual for o quadro.
import { evalProps } from '../engine/scene';
export function restShot<S extends { objects: any[]; tracks: Record<string, any> }>(shot: S, fps: number): S {
  let tracks: Record<string, any> | null = null;
  const objects = shot.objects.map((o) => {
    const tx = o.type === 'text' ? o.d.text : undefined; if (!tx || !(tx.entry || tx.exit || tx.write || tx.motion)) return o;
    // Valores do fim da entrada (ou do início da saída): o texto inteiro e à vista.
    const rest = evalProps(o.p, shot.tracks[o.id], tx.entry?.[1] ?? tx.exit?.[0] ?? 0, fps), p = { ...o.p, reveal: 1, typed: 1, phase: -1 }, row = { ...shot.tracks[o.id] };
    for (const k of [...(tx.entry?.[2] ?? []), ...(tx.exit?.[2] ?? [])]) if (['opacity', 'scaleX', 'scaleY', 'blur'].includes(k)) { p[k] = (rest as any)[k]; delete row[k]; }
    delete row.reveal; delete row.typed; delete row.phase;
    (tracks ??= { ...shot.tracks })[o.id] = row; return { ...o, p };
  });
  return tracks ? { ...shot, objects, tracks } : shot;
}
