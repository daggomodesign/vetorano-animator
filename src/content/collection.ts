import type { Shot } from '../core/types';
import { UPA_COLLECTION, upaFeature } from './upa';
import { airArt } from './arte/air';
import { catArt } from './arte/cat';
export { upaStreet as streetKit } from './upa-props';

export const collection=UPA_COLLECTION;
// RC8: Literalmente Espaço e Pescadores saíram do catálogo (travavam a reprodução). Projetos já guardados continuam a abrir.
export const featured=[['air','Pelos ares','Cenários',6],['cat','Patinhas','Personagens',4]] as const;
// Os quatro templates em destaque usam arte própria (src/content/arte); a Biblioteca segue com os recortes originais.
const drawings:Record<number,(sh:Shot)=>void>={0:airArt,1:catArt};
export function compose(sh:Shot,i:number){(drawings[i]??((s:Shot)=>upaFeature(s,i)))(sh);}
