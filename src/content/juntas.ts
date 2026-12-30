// Figuras dos templates que eram articuladas por grupos soltos, à mão. As partes abaixo passam a peças unidas: nas
// ferramentas de rig e no modo Marionete giram na junta em vez de se soltarem. Desenho, chaves e nomes não mudam.
import type { Project, Shot } from '../core/types';
import { pinGroups } from '../core/upgrade';
import { SKELETON_PARTS } from './arte/skeleton';

const PARTS: Record<string, string[]> = {
  'fox-jump': ['Cauda articulada', 'Traseira / distante', 'Dianteira / distante', 'Traseira / frente', 'Dianteira / frente', 'Canela e pata', 'Cabeça articulada', 'Orelha próxima', 'Lenço'],
  cat: ['Cauda de Nino', 'Cabeça de Nino', 'Pata que alcança'],
  sea: ['Tronco e cabeça', 'Cabeça', 'Braços na rede', 'Braços e vara', 'Ponta da vara'],
  air: ['Cesta / pêndulo', 'Piloto'],
  turnaround: ['Cauda', 'Cabeça'],
  skeleton: SKELETON_PARTS,
  ponto: ['Tronco', 'Ombro D', 'Ombro E', 'Cotovelo D', 'Cotovelo E', 'Mão D', 'Mão E', 'Cabeça', 'Coque e laço', 'Franja e estrela', 'Perna D', 'Perna E', 'Joelho D', 'Joelho E'],
};
export function articulate(shots: Shot[], figure: string) {
  const names = new Set(PARTS[figure] ?? []); if (!names.size) return;
  for (const sh of shots) { const groups = new Set(sh.objects.filter((o) => o.type === 'group').map((o) => o.id)); pinGroups(...sh.objects.filter((o) => o.type === 'group' && names.has(o.name) && !!o.parent && groups.has(o.parent))); }
}
export const articulateProject = (p: Project, id: string) => { articulate(p.scenes.flatMap((s) => s.shots), id); return p; };
/** O mesmo para um item da Biblioteca. */
export function articulateItem<T extends { objects: Shot['objects'] }>(it: T, figure: string): T { articulate([{ objects: it.objects } as Shot], figure); return it; }
