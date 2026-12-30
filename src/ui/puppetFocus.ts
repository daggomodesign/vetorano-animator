// RC10 — Marionete em ecrãs pequenos. Enquanto está ligada, o editor passa a uma coluna sem sobreposições:
// régua de partes (com «Sair») · palco · painel de ações encostado · timeline compacta.
import { createContext } from 'react';

/** Modos em que a Marionete existe. Fora deles a marca `puppet` pode ficar ligada sem efeito. */
export const PUPPET_MODES: readonly string[] = ['draw', 'rig', 'anim', 'compose'];

/** A Marionete está ativa (e, por isso, o painel «Editar» fica em pausa). */
export const puppetActive = (s: { puppet: boolean; mode: string }) => s.puppet && PUPPET_MODES.includes(s.mode);

/** `focus`: coluna do telemóvel ligada; `slot`: onde o palco monta o painel de ações, por baixo do desenho. */
export const PuppetFocus = createContext<{ focus: boolean; slot: HTMLElement | null }>({ focus: false, slot: null });
