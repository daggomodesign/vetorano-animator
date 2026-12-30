import type { Shot } from '../core/types';
import { foxJumpArt } from './arte/foxjump';
import { alpineArt } from './arte/alpine';

export const ATELIER_SCENES = [
  { id: 'alpine', name: 'Horizonte alpino', category: 'Cenário', seconds: 6, desc: 'Um vale em camadas, com nuvens que atravessam as montanhas.' },
  { id: 'fox-jump', name: 'O salto', category: 'Personagem', seconds: 4, desc: 'Antecipação, impulso e pouso de uma raposa de recortes articulados.' },
] as const;

export function drawAtelierScene(sh: Shot, id: string) {
  const def = ATELIER_SCENES.find(x => x.id === id)!;
  sh.dur = def.seconds * 24;
  sh.name = def.name;
  if (id === 'fox-jump') foxJumpArt(sh);
  else if (id === 'alpine') alpineArt(sh);
}
