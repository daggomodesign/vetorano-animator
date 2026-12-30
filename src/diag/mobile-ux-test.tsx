// Teste automatizado de interface mobile (390×844, pointer: coarse) em JSDOM:
// valida Desenho, Rigging, Animação e Marionete, proteção do modo Desenho contra Auto Key,
// preservação de animações existentes, seleção, pivôs leves, propriedades, timeline e reprodução.
import 'fake-indexeddb/auto';
import { register } from 'node:module';
register('data:text/javascript,' + encodeURIComponent(`
  export async function load(url, context, next) {
    if (url.endsWith('.css')) return { format: 'module', shortCircuit: true, source: '' };
    const result = await next(url, context);
    if (url.endsWith('/ui/Manager.tsx')) return { ...result, source: 'import.meta.glob = () => ({});' + result.source };
    if (url.endsWith('/src/App.tsx')) return { ...result, source: 'import.meta.env = { PROD: false, DEV: true };' + result.source };
    return result;
  }
`));

import { JSDOM } from 'jsdom';
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { pretendToBeVisual: true, url: 'http://localhost/' });
const w: any = dom.window;
for (const k of ['window', 'document', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'HTMLCanvasElement', 'DOMParser', 'MouseEvent', 'Event', 'CustomEvent', 'KeyboardEvent', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'localStorage', 'Image', 'Blob', 'FileReader', 'URL']) {
  try { (globalThis as any)[k] = w[k] ?? (globalThis as any)[k]; } catch { /* ok */ }
}
Object.defineProperty(globalThis, 'navigator', { value: w.navigator, configurable: true });
(globalThis as any).innerWidth = 390; w.innerWidth = 390;
(globalThis as any).innerHeight = 844; w.innerHeight = 844;
(globalThis as any).matchMedia = w.matchMedia = (q: string) => ({
  matches: q.includes('pointer: coarse') || q.includes('max-width'),
  media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return false; },
});
(globalThis as any).CSS = { escape: (s: string) => s.replace(/([^\w-])/g, '\\$1') };
(globalThis as any).addEventListener = w.addEventListener.bind(w);
(globalThis as any).removeEventListener = w.removeEventListener.bind(w);
(globalThis as any).dispatchEvent = w.dispatchEvent.bind(w);
(globalThis as any).requestAnimationFrame = w.requestAnimationFrame = (cb: FrameRequestCallback) => setTimeout(() => cb(performance.now()), 16);
(globalThis as any).cancelAnimationFrame = w.cancelAnimationFrame = (id: any) => clearTimeout(id);
(globalThis as any).ResizeObserver = class { observe() {} disconnect() {} unobserve() {} };
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = false;
w.Element.prototype.setPointerCapture = () => {};
w.Element.prototype.releasePointerCapture = () => {};
w.HTMLElement.prototype.scrollTo = () => {};
w.Element.prototype.getBoundingClientRect = function () { return { left: 0, top: 0, width: 390, height: 340, right: 390, bottom: 340, x: 0, y: 0 } as any; };
Object.defineProperty(w.HTMLElement.prototype, 'clientWidth', { get: () => 390 });
Object.defineProperty(w.HTMLElement.prototype, 'clientHeight', { get: () => 340 });
w.confirm = () => true; w.prompt = (_m: string, d?: string) => d ?? 'x';
(globalThis as any).confirm = w.confirm; (globalThis as any).prompt = w.prompt;

const errors: string[] = [];
const origErr = console.error;
console.error = (...a: any[]) => { errors.push(a.map(String).join(' ').slice(0, 300)); origErr(...a); };

const { createRoot } = await import('react-dom/client');
const React = await import('react');
const { default: App } = await import('../App');
const { useApp, canAutoKey, isDrawSafe } = await import('../core/store');
const ops = await import('../core/ops');
const { blankProject } = await import('../content/projects');
const { newObj } = await import('../engine/scene');
const { BUILTIN_LIBRARY } = await import('../content/library');
const { persistNew } = await import('../ui/Manager');

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (cond: any, msg: string) => {
  if (!cond) { fails++; console.log('FAIL:', msg); }
  else console.log(' OK :', msg);
};
const S = () => useApp.getState();

const root = createRoot(w.document.getElementById('root')!);
root.render(React.createElement(App));
await sleep(100);

const p = blankProject('Mobile UX Test');
await persistNew(p);
await S().openProject(p);
await sleep(100);

const chr = BUILTIN_LIBRARY.find((x) => x.kind === 'character')!;
let charIds: string[] = [];
S().mutate('Inserir personagem', (pr) => {
  charIds = ops.instantiate(ops.shotOf(pr, S().shotId), chr, [640, 500], null);
});
const rect = newObj('rect', 'Caixa', { x: 250, y: 260, w: 100, h: 80, fill: '#4f8cff', stroke: '#111111', strokeWidth: 2 });
S().mutate('Add rect', (pr) => ops.addObj(ops.shotOf(pr, S().shotId), rect));
await sleep(80);

// ───────── 1. MODO ANIMAÇÃO: AUTO KEY, CONTROLES DIRETOS, TIMELINE, REPRODUÇÃO ─────────
S().setMode('anim');
S().setSettings({ autoKey: true });
S().select([rect.id]);
S().setFrame(0);
await sleep(80);

const autoBtn = w.document.querySelector('.autoKeyBtn') as HTMLButtonElement | null;
check(autoBtn && autoBtn.getAttribute('aria-pressed') === 'true', 'Animação: botão Auto Key ativo (aria-pressed=true)');
check(!!w.document.querySelector('.vtoolsCompact'), 'Celular: barra de vista ultra-compacta (.vtoolsCompact) presente');
check(!w.document.querySelector('.vtools'), 'Celular: barra lateral larga antiga (.vtools) removida no mobile');
(w.document.querySelector('.vtoolsCompact button[aria-label="Opções de vista"]') as HTMLButtonElement).click();
await sleep(40);
check(S().menu !== null && S().menu!.items.length >= 8, `Celular: menu «Opções de vista» preserva todas as opções de vista (${S().menu?.items.length} itens)`);
S().set({ menu: null });
await sleep(30);

const animBar = w.document.querySelector('.animBar');
check(!!animBar, 'Animação: AnimBar contextual renderizada com objeto selecionado');
check(!!animBar?.textContent?.includes('Chave') && !!animBar?.textContent?.includes('Onion'), 'AnimBar traz Chave rápida, controles diretos e Onion Skin');

(animBar!.querySelector('.animChip.key') as HTMLButtonElement).click();
await sleep(50);
S().setFrame(14);
await sleep(50);
const rotBtn = [...animBar!.querySelectorAll('.animChip')].find((b) => b.textContent?.includes('°')) as HTMLButtonElement;
rotBtn.click();
await sleep(50);
const quickPop = w.document.querySelector('.animQuickPop');
check(!!quickPop && !S().panelOpen, 'Animação: popover rápido de Rotação abre sem precisar abrir Propriedades');
(quickPop!.querySelector('button[aria-label="Aumentar"]') as HTMLButtonElement).click();
await sleep(50);
const rotTrack = S().shot().tracks[rect.id]?.rotation;
check(rotTrack && rotTrack.k.length >= 2 && rotTrack.k.some((k) => k.f === 14 && k.v === 5), 'Animação: ajuste direto pelo popover gravou keyframe no Q15');
(quickPop!.querySelector('button[aria-label="Fechar"]') as HTMLButtonElement).click();
await sleep(40);

const tracksBeforeDraw = JSON.stringify(S().shot().tracks);

// Reprodução na timeline
S().setFrame(0);
S().set({ playing: true });
await sleep(320);
const framePlayed = S().frame;
S().set({ playing: false });
await sleep(40);
check(framePlayed > 0, `Animação: reprodução avança quadros (chegou ao frame ${framePlayed})`);

// ───────── 2. MODO DESENHO: PROTEÇÃO CONTRA ANIMAÇÃO ACIDENTAL + QUICKBAR COMPACTA + PIVÔ ─────────
S().setMode('draw');
await sleep(80);
check(S().mode === 'draw' && isDrawSafe(S()) && !canAutoKey(S()), 'Desenho: isDrawSafe=true e canAutoKey=false mesmo com settings.autoKey=true');
check(S().settings.autoKey === true, 'Desenho: preferência settings.autoKey preservada');
check(!!w.document.querySelector('.drawAutoPaused'), 'Desenho: indicador visível «Auto Key pausado» exibido no celular');

w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'k', bubbles: true }));
await sleep(40);
check(JSON.stringify(S().shot().tracks) === tracksBeforeDraw, 'Desenho: tecla K bloqueada — zero chaves criadas');

S().set({ panel: 'props', panelOpen: true });
await sleep(60);
check(!!w.document.querySelector('.drawSafeBanner'), 'Desenho/Propriedades: exibe aviso de Auto Key pausado');
S().set({ panelOpen: false });
await sleep(60);

const barTab = w.document.querySelector('.barTab') as HTMLButtonElement | null;
if (barTab) { barTab.click(); await sleep(50); }
const quickCompact = w.document.querySelector('.quickBar.quickCompact');
check(!!quickCompact, 'Desenho mobile: QuickBar usa modo compacto de fila única (.quickCompact)');
const quickBtns = quickCompact!.querySelectorAll(':scope > button').length;
check(quickBtns <= 7, `Desenho mobile: QuickBar tem poucos botões primários (${quickBtns} botões)`);
const moreQuickBtn = quickCompact!.querySelector('button[aria-label="Mais ações"]') as HTMLButtonElement;
moreQuickBtn.click();
await sleep(40);
check(S().menu !== null && S().menu!.items.length >= 8, `Desenho mobile: menu secundário «Mais ações» preserva todas as ações agrupadas (${S().menu?.items.length} itens)`);
S().set({ menu: null });
await sleep(40);

S().set({ pivotEdit: true });
await sleep(50);
const pivotGrab = w.document.querySelector('[data-pivot-grab]');
const zNow = S().view.zoom;
const pivotHitPx = Number(pivotGrab?.querySelector('circle[data-h="pivot"]')?.getAttribute('r') || 0) * zNow;
const pivotVisPx = [...(pivotGrab?.querySelectorAll(':scope > g > circle') || [])].map((c) => Number(c.getAttribute('r')) * zNow);
check(!!pivotGrab && pivotHitPx >= 24 && Math.max(...pivotVisPx) <= 6, `Desenho: PivotMark compacto em px de tela (alvo toque=${pivotHitPx.toFixed(1)}px, círculo visível=${Math.max(...pivotVisPx).toFixed(1)}px)`);
S().set({ pivotEdit: false });
await sleep(40);

const rect2 = newObj('rect', 'NovoDesenho', { x: 100, y: 100, w: 60, h: 60, fill: '#ff0000' });
S().mutate('Criar forma', (pr) => ops.addObj(ops.shotOf(pr, S().shotId), rect2));
S().select([rect2.id]);
await sleep(40);
S().mutate('Mover e espelhar no Desenho', (pr) => {
  const sh = ops.shotOf(pr, S().shotId);
  ops.setProp(sh, rect2.id, 'x', 180, S().frame, canAutoKey(S()), 'easeInOut', isDrawSafe(S()));
  ops.flipObjs(sh, [rect2.id], 'h', S().frame, canAutoKey(S()), isDrawSafe(S()));
});
check(S().shot().tracks[rect2.id] === undefined, 'Desenho: editar objeto novo cria ZERO canais/keyframes mesmo com Auto Key ligado');
check(JSON.stringify(S().shot().tracks) === tracksBeforeDraw, 'Desenho: animações existentes 100% preservadas');

// ───────── 3. MODO RIGGING EM TELA ESTREITA ─────────
S().setMode('rig');
S().select([charIds[0]]);
await sleep(80);
check(S().mode === 'rig', 'Rigging: entra sem erros em tela estreita');
const rigOverlay = w.document.querySelector('[data-rig-overlay]');
check(!!rigOverlay || !!w.document.querySelector('[data-rivets]'), 'Rigging: marcadores de junta/rig renderizados sobre personagem');

// ───────── 4. VOLTAR PARA ANIMAÇÃO E ENTRAR NA MARIONETE ─────────
S().setMode('anim');
S().select([charIds[0]]);
await sleep(80);
check(canAutoKey(S()) === true && w.document.querySelector('.autoKeyBtn')?.getAttribute('aria-pressed') === 'true', 'Troca de modos: Auto Key preservado e reativado ao voltar para Animação');
check(S().shot().tracks[rect.id]?.rotation?.k.length === 2, 'Troca de modos: animação anterior preservada após Desenho → Rigging → Animação');
check(!!w.document.querySelector('.animBar')?.textContent?.includes('Movimentos'), 'Animação com personagem: atalho contextual «Movimentos» disponível na AnimBar');

const pupToggle = w.document.querySelector('[data-puppet-toggle]') as HTMLButtonElement;
pupToggle.click();
await sleep(100);
check(!!w.document.querySelector('.studio[data-pupfocus]'), 'Marionete mobile: coluna dedicada ativa ([data-pupfocus])');
check(!!w.document.querySelector('.pupBar[data-fixed]'), 'Marionete mobile: régua fixa no topo com botão Sair');
const pupSheet = w.document.querySelector('.pupSheet');
check(!!pupSheet, 'Marionete mobile: PuppetSheet montado fora do palco');
const sheetText = pupSheet!.textContent || '';
check(sheetText.includes('Chave') && sheetText.includes('Onion') && sheetText.includes('Movim.'), 'Marionete mobile: PuppetSheet enriquecido com Chave, Onion, Movimentos e leitura ao vivo');
check(!!w.document.querySelector('.pupTlStatus'), 'Marionete timeline: status útil de quadro/chaves substituiu o botão «Editar pausado»');

(pupSheet!.querySelector('.pupMini.key') as HTMLButtonElement).click();
await sleep(60);
check(!!w.document.querySelector('.pupKeyDot'), 'Marionete régua: indicador ◆ aparece no chip da parte com chave no quadro atual');

(pupSheet!.querySelector('.pupActs button[data-act="rot"]') as HTMLButtonElement).click();
await sleep(50);
check(!!w.document.querySelector('.pupTrayDocked'), 'Marionete: ação Rodar abre slider fino encostado com atalhos rápidos');
(pupSheet!.querySelector('.pupActs button[data-act="pivot"]') as HTMLButtonElement).click();
await sleep(50);
check(!!w.document.querySelector('[data-pivot-grab]'), 'Marionete: ação Pivô exibe PivotMark leve editável');
(w.document.querySelector('.pupExit') as HTMLButtonElement).click();
await sleep(60);
check(!w.document.querySelector('.studio[data-pupfocus]') && S().mode === 'anim', 'Marionete: botão Sair retorna ao modo Animação sem perda de estado');

const realErrors = errors.filter((e) => !/not wrapped in act|Warning: ReactDOM|ResizeObserver|Not implemented/.test(e));
check(realErrors.length === 0, 'Zero erros de runtime/React no console (' + realErrors.join(' | ') + ')');

console.log(fails ? `\n${fails} FALHA(S)` : '\nTODOS OS TESTES MOBILE (390×844) PASSARAM COM SUCESSO!');
process.exit(fails ? 1 : 0);
