import { useApp } from '../core/store';

import type { Panel } from '../core/store';
export interface LayoutSpec { panel: Panel; panelOpen: boolean; bottom: 'closed' | 'compact' | 'detail'; tlTab: 'layers' | 'curves' | 'info'; density: 'compact' | 'normal' | 'comfy'; modeLabels: boolean; inspW?: number; panelH?: number }
interface Saved { name: string; spec: LayoutSpec }
const KEY = 'va-layouts-user-v1';

export function readUserLayouts(): Saved[] {
  try { const j = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(j) ? j.filter((x) => x && x.name && x.spec) : []; } catch { return []; }
}
function writeUserLayouts(l: Saved[]) { try { localStorage.setItem(KEY, JSON.stringify(l)); } catch { /* */ } }

export const BUILTIN_LAYOUTS: { name: string; spec: LayoutSpec }[] = [
  { name: 'Clássico', spec: { panel: 'layers', panelOpen: typeof innerWidth !== 'undefined' && innerWidth >= 1200, bottom: 'compact', tlTab: 'layers', density: 'normal', modeLabels: true } },
  { name: 'Desenho limpo', spec: { panel: 'layers', panelOpen: false, bottom: 'closed', tlTab: 'layers', density: 'normal', modeLabels: true } },
  { name: 'Animação ampla', spec: { panel: 'props', panelOpen: true, bottom: 'detail', tlTab: 'layers', density: 'compact', modeLabels: true } },
];

export function applyLayout(spec: LayoutSpec) {
  const a = useApp.getState();
  a.set({ panel: ['layers', 'props', 'rig', 'proj'].includes(spec.panel) ? spec.panel : 'layers' /* «Biblioteca» e «Personagens» saíram na RC14 */, panelOpen: spec.panelOpen, bottom: spec.bottom, tlTab: spec.tlTab, precision: false });
  if (a.settings) a.setSettings({ density: spec.density, modeLabels: spec.modeLabels });
  if (spec.inspW) { try { localStorage.setItem('va-inspectorW', String(spec.inspW)); } catch { /* */ } }
  if (spec.panelH) { try { localStorage.setItem('va-panelH', String(spec.panelH)); } catch { /* */ } }
  dispatchEvent(new CustomEvent('va-layout-applied'));
}

export function saveUserLayout(name: string) {
  const a = useApp.getState();
  const spec: LayoutSpec = { panel: a.panel, panelOpen: a.panelOpen, bottom: a.bottom, tlTab: a.tlTab, density: (a.settings?.density ?? 'normal'), modeLabels: (a.settings?.modeLabels ?? true) };
  try { const w = Number(localStorage.getItem('va-inspectorW') || '0'), h = Number(localStorage.getItem('va-panelH') || '0'); if (w) spec.inspW = w; if (h) spec.panelH = h; } catch { /* */ }
  writeUserLayouts([...readUserLayouts().filter((x) => x.name !== name), { name, spec }]);
}
export function deleteUserLayout(name: string) { writeUserLayouts(readUserLayouts().filter((x) => x.name !== name)); }
