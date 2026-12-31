// «Ação a partir do quadro»: a mesma conta para o aviso, para a pré-visualização e para aplicar. Não toca no plano.
import type { ActionId, Clip, Recipe } from './model';
import { newClip } from './model';
import { actionDef, plan } from './motion';

/** `keep`: as ações que começam depois ficam onde estão. `rest`: a nova vai até ao fim e as seguintes saem da sequência. */
export type Until = 'keep' | 'rest';
export interface FromPlan {
  next: Recipe; /** a ação nova, já na receita */ clip: Clip;
  /** ação que se vê antes do quadro (null: pausa ou início do plano) */ before: Clip | null;
  /** ação que começava exatamente aqui e é trocada */ swapped: Clip | null;
  /** ações que começam depois deste quadro */ later: Clip[];
  /** primeiro quadro da ação nova, último em que ainda se mistura com a anterior, e quadro em que acaba (null: até ao fim) */ start: number; settled: number; end: number | null;
}
export function actionFrom(r: Recipe, action: ActionId, frame: number, until: Until, fps: number): FromPlan {
  const at = Math.max(0, Math.round(frame)), clips = [...r.clips].sort((a, b) => a.at - b.at), kept = clips.filter((c) => c.at < at), later = clips.filter((c) => c.at > at), swapped = clips.find((c) => c.at === at) ?? null, start = kept.length ? at : 0;
  const clip: Clip = { ...newClip(action, start), pin: start > 0, times: actionDef(action).stay ? 1 : 0, travel: false };
  const tail = until === 'keep' ? later.map((c, i) => (i ? c : { ...c, pin: true })) : []; // a seguinte fica presa ao seu quadro: a nova não a empurra
  const next: Recipe = { ...r, clips: [...kept, clip, ...tail], loop: tail.length ? r.loop : false };
  const segs = plan(next, fps).segs, own = segs.find((s) => s.c.id === clip.id), prev = plan(r, fps).segs.filter((s) => s.at < at).pop();
  return { next, clip, before: start && prev && prev.ci >= 0 ? prev.c : null, swapped, later, start, settled: start + (own?.w ?? 0), end: tail.length ? tail[0].at : null };
}
