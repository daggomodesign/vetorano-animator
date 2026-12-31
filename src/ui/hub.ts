// Que parte da composição está aberta no painel «Projeto»: planos, cenário, câmera ou som.
import { useSyncExternalStore } from 'react';
import { useApp } from '../core/store';
export type HubTab = 'planos' | 'cena' | 'cam' | 'som';
let tab: HubTab = 'planos'; const subs = new Set<() => void>();
export const setHub = (t: HubTab) => { tab = t; subs.forEach((f) => f()); };
export const openHub = (t: HubTab) => { setHub(t); useApp.getState().set({ panel: 'proj', panelOpen: true, sheet: null }); };
export const useHub = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => tab, () => tab);
