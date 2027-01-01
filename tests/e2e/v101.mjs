// Vetorano 1.0.1 — provas em navegador real (Chromium). Precisa do servidor de desenvolvimento em http://127.0.0.1:5173/
// e de `playwright` instalado (fora do projeto serve). Uso: node tests/e2e/v101.mjs
import { chromium } from 'playwright';
import { writeFileSync, mkdirSync } from 'fs';
const URL = process.env.URL || 'http://127.0.0.1:5173/', OUT = process.env.OUT || 'test-shots';
mkdirSync(OUT, { recursive: true });
const results = []; const log = (ok, name, msg = '') => { results.push({ ok, name, msg }); console.log(`${ok ? ' OK ' : 'FAIL'}  ${name}  ${msg}`); };
const step = async (name, fn) => { try { const m = await fn(); log(true, name, m || ''); } catch (e) { log(false, name, (e && e.message) || String(e)); } };
const browser = await chromium.launch();
const errors = [];

async function open(ctxOpts) {
  const ctx = await browser.newContext({ acceptDownloads: true, ...ctxOpts });
  await ctx.addInitScript(() => { try { if (!localStorage.getItem('va-settings')) localStorage.setItem('va-settings', JSON.stringify({ learn: false })); } catch {} });
  const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(String(e))); page.on('console', (m) => { if (m.type() === 'error' && !/favicon|sw\.js|404/.test(m.text())) errors.push(m.text()); });
  await page.goto(URL); await page.waitForSelector('.home-design', { timeout: 60000 });
  return { ctx, page };
}

// ───────── 1. PNG do quadro (funções reais, píxeis reais) ─────────
const { ctx, page } = await open({ viewport: { width: 1366, height: 900 } });
await step('PNG: fundo original, resolução 2× e píxeis', () => page.evaluate(async () => {
  const { blankProject } = await import('/src/content/projects.ts'); const { newObj } = await import('/src/engine/scene.ts'); const { exportStillPNG } = await import('/src/io/export.ts');
  const p = blankProject('png', 640, 360); const sh = p.scenes[0].shots[0]; sh.bg = '#ff0000'; sh.objects.push(newObj('rect', 'r', { x: 320, y: 180, w: 200, h: 100, fill: '#0000ff' }));
  const px = async (blob, pts) => { const b = await createImageBitmap(blob); const c = new OffscreenCanvas(b.width, b.height), x = c.getContext('2d'); x.drawImage(b, 0, 0); return { w: b.width, h: b.height, v: pts.map(([a, q]) => [...x.getImageData(a, q, 1, 1).data]) }; };
  const o = await exportStillPNG(p, 0, { width: 1280, bg: 'original' }), r = await px(o.blob, [[5, 5], [640, 360]]);
  if (r.w !== 1280 || r.h !== 720) throw new Error(`tamanho ${r.w}×${r.h}`);
  if (r.v[0].join() !== '255,0,0,255') throw new Error('canto ' + r.v[0]); if (r.v[1].join() !== '0,0,255,255') throw new Error('centro ' + r.v[1]);
  const t = await exportStillPNG(p, 0, { width: 1280, bg: 'transparent' }), s = await px(t.blob, [[5, 5], [640, 360]]);
  if (s.v[0][3] !== 0) throw new Error('canto não transparente: ' + s.v[0]); if (s.v[1].join() !== '0,0,255,255') throw new Error('centro transparente ' + s.v[1]);
  const c = await exportStillPNG(p, 0, { width: 3000 }), cs = await px(c.blob, [[1500, 844]]); if (cs.w !== 3000 || cs.h !== 1688) throw new Error(`personalizada ${cs.w}×${cs.h}`);
  let refused = ''; try { await exportStillPNG(p, 0, { width: 9000 }); } catch (e) { refused = e.message; } if (!refused) throw new Error('9000 px aceite');
  return `original 1280×720 (canto vermelho opaco, centro azul) · transparente (canto alfa 0) · personalizada 3000×1688 · 9000 px recusado: «${refused}»`;
}));
await step('PNG: nitidez vetorial (4× desenhado de novo, não ampliado)', () => page.evaluate(async () => {
  const { blankProject } = await import('/src/content/projects.ts'); const { newObj } = await import('/src/engine/scene.ts'); const { exportStillPNG } = await import('/src/io/export.ts');
  const p = blankProject('v', 200, 200); const sh = p.scenes[0].shots[0]; sh.bg = '#ffffff'; sh.objects.push(newObj('ellipse', 'c', { x: 100, y: 100, rx: 60, ry: 60, fill: '#000000' }));
  const grab = async (w) => { const o = await exportStillPNG(p, 0, { width: w }); const b = await createImageBitmap(o.blob); const c = new OffscreenCanvas(b.width, b.height), x = c.getContext('2d'); x.drawImage(b, 0, 0); return x.getImageData(0, 0, b.width, b.height); };
  const big = await grab(800); const row = 400 * 4 * 800; let grey = 0; for (let i = 0; i < 800; i++) { const v = big.data[row + i * 4]; if (v > 10 && v < 245) grey++; }
  if (grey > 6) throw new Error('borda desfocada: ' + grey + ' píxeis intermédios');
  return `${grey} píxeis de transição na borda a 800 px (um bitmap ampliado 4× teria ~8)`;
}));
await step('PNG: guias do banner nunca entram na exportação', () => page.evaluate(async () => {
  const { designProject } = await import('/src/design/presets.ts'); const { exportStillPNG } = await import('/src/io/export.ts');
  const p = designProject('b', 'yt-banner', undefined, undefined, false); p.scenes[0].shots[0].bg = '#ffffff';
  const o = await exportStillPNG(p, 0, { width: 2560, bg: 'original' }); const b = await createImageBitmap(o.blob); const c = new OffscreenCanvas(b.width, b.height), x = c.getContext('2d'); x.drawImage(b, 0, 0);
  const d = x.getImageData(0, 0, b.width, b.height).data; let bad = 0; for (let i = 0; i < d.length; i += 4) if (d[i] !== 255 || d[i + 1] !== 255 || d[i + 2] !== 255) bad++;
  if (bad) throw new Error(bad + ' píxeis não brancos (guias?)'); return '2560×1440 totalmente branco: sem linhas nem etiquetas de guias';
}));
await step('PNG: objetos de apresentação e animação no quadro escolhido', () => page.evaluate(async () => {
  const { blankProject } = await import('/src/content/projects.ts'); const { examplesShot, presOf } = await import('/src/present/objects.ts'); const { exportStillPNG } = await import('/src/io/export.ts'); const { evalShot } = await import('/src/engine/scene.ts');
  const p = blankProject('e', 1280, 720); const sh = p.scenes[0].shots[0]; examplesShot(p, sh);
  const bar = sh.objects.find((o) => presOf(o)?.chart?.kind === 'bar'); const b1 = sh.objects.find((o) => o.parent === bar.id && o.role === 'pres-bar');
  const pt = (f) => { const r = evalShot(sh, f, p.fps).byId.get(b1.id); const [a, , , dd, e, ff] = r.m; return [Math.round(e), Math.round(ff - 8 * dd)]; };
  const at = async (f, xy) => { const o = await exportStillPNG(p, f, { width: 1280 }); const b = await createImageBitmap(o.blob); const c = new OffscreenCanvas(b.width, b.height), x = c.getContext('2d'); x.drawImage(b, 0, 0); return [...x.getImageData(xy[0], xy[1], 1, 1).data]; };
  const xy = pt(60), early = await at(0, xy), late = await at(60, xy);
  if (early.join() === late.join()) throw new Error('barra igual no quadro 0 e 60: ' + early);
  if (late.join() !== '47,111,237,255') throw new Error('cor da barra ' + late);
  return `barra 1 no quadro 0 = fundo ${early.slice(0, 3)} · no quadro 60 = ${late.slice(0, 3)}`;
}));
await step('PNG: imagem recortada pela moldura', () => page.evaluate(async () => {
  const { blankProject } = await import('/src/content/projects.ts'); const { makeFrame, childByRole } = await import('/src/present/objects.ts'); const { exportStillPNG } = await import('/src/io/export.ts');
  const p = blankProject('f', 1280, 720); const sh = p.scenes[0].shots[0]; sh.bg = '#ffffff'; const fr = makeFrame(p, 640, 360, 'rect', { sample: true, w: 400, h: 200 }); fr[0].p.shadow = 0; sh.objects.push(...fr);
  const img = childByRole(sh, fr[0], 'pres-img'); img.p.scaleX = 2; img.p.scaleY = 2; // imagem maior do que a moldura
  const o = await exportStillPNG(p, 0, { width: 1280 }); const b = await createImageBitmap(o.blob); const c = new OffscreenCanvas(b.width, b.height), x = c.getContext('2d'); x.drawImage(b, 0, 0);
  const g = (a, q) => [...x.getImageData(a, q, 1, 1).data].slice(0, 3).join();
  if (g(640, 360) === '255,255,255') throw new Error('sem imagem dentro'); if (g(640, 200) !== '255,255,255' || g(300, 360) !== '255,255,255') throw new Error('imagem fora da moldura: ' + g(640, 200) + ' / ' + g(300, 360));
  return 'dentro: imagem · fora (imagem ampliada 2×): fundo branco';
}));

// ───────── 2. Interface no desktop: Design Studio, guias, objetos, exportação, gravação ─────────
await step('Desktop: criar banner no Design Studio com guias', async () => {
  await page.click('.home-design'); await page.waitForSelector('.designPreset');
  await page.locator('.designPreset', { hasText: 'Banner do YouTube' }).click();
  await page.getByRole('button', { name: 'Criar design' }).click();
  await page.waitForSelector('[data-design-guides]', { timeout: 30000 }); await page.waitForTimeout(600);
  const n = await page.locator('[data-design-guides] [data-guide]').count(); const pe = await page.locator('[data-design-guides]').getAttribute('pointer-events');
  await page.screenshot({ path: `${OUT}/desktop-banner-guias.png` });
  if (n !== 5 || pe !== 'none') throw new Error(`guias ${n}, pointer-events ${pe}`); return `${n} guias (TV, PC, tablet, celular, área segura), pointer-events=none`;
});
await step('Desktop: guias não bloqueiam a seleção de objetos', async () => {
  const box = await page.locator('[data-design-guides] [data-guide="safe"] rect').boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2 + 2); await page.waitForTimeout(300);
  const sel = await page.evaluate(async () => { const { useApp } = await import('/src/core/store.ts'); const s = useApp.getState(); const sh = s.project.scenes[0].shots[0]; return s.sel.map((id) => sh.objects.find((o) => o.id === id)?.name); });
  if (!sel.length) throw new Error('nada selecionado por baixo da área segura'); return 'selecionado: ' + sel.join(', ');
});
await step('Desktop: desligar e ligar guias pelo botão Design Studio', async () => {
  await page.click('.designBadge'); await page.getByRole('menuitem', { name: /Mostrar guias/ }).or(page.getByText('Mostrar guias')).first().click(); await page.waitForTimeout(200);
  const off = await page.locator('[data-design-guides]').count();
  await page.click('.designBadge'); await page.getByText('Mostrar guias').first().click(); await page.waitForTimeout(200);
  const on = await page.locator('[data-design-guides]').count(); if (off !== 0 || on !== 1) throw new Error(`off=${off} on=${on}`); return 'desligadas → 0 nós; ligadas → visíveis';
});
await step('Desktop: inserir gráfico de barras animado pelo menu Inserir', async () => {
  await page.locator('.mbTop', { hasText: 'Inserir' }).click(); await page.getByRole('menuitem', { name: /Objetos de apresentação/ }).click();
  await page.waitForSelector('.presItem'); await page.locator('.presItem', { hasText: 'Gráfico de barras' }).click();
  const cb = page.getByLabel(/Juntar animação/); if (!(await cb.isChecked())) await cb.check();
  await page.getByRole('button', { name: 'Inserir', exact: true }).click(); await page.waitForTimeout(500);
  const r = await page.evaluate(async () => { const { useApp } = await import('/src/core/store.ts'); const s = useApp.getState(); const sh = s.project.scenes[0].shots[0]; const g = sh.objects.find((o) => o.id === s.sel[0]); return { pres: g?.d?.pres?.k, tracks: Object.keys(sh.tracks).length }; });
  await page.screenshot({ path: `${OUT}/desktop-grafico.png` });
  if (r.pres !== 'chart' || !r.tracks) throw new Error(JSON.stringify(r)); if (!(await page.getByText('Apresentação · Gráfico').count())) throw new Error('secção Apresentação não aparece');
  return `gráfico selecionado; ${r.tracks} objetos com chaves`;
});
await step('Desktop: editar valores do gráfico no painel', async () => {
  const inp = page.locator('.presForm label', { hasText: 'Valores' }).locator('input'); await inp.fill('10; 20; 30'); await inp.press('Tab'); await page.waitForTimeout(300);
  const n = await page.evaluate(async () => { const { useApp } = await import('/src/core/store.ts'); const s = useApp.getState(); return s.project.scenes[0].shots[0].objects.filter((o) => o.role === 'pres-bar').length; });
  if (n !== 3) throw new Error('barras: ' + n); return '3 barras após editar';
});
await step('Desktop: inserir moldura e substituir a imagem', async () => {
  await page.evaluate(async () => { const { useApp } = await import('/src/core/store.ts'); useApp.getState().set({ dialog: 'present' }); });
  await page.locator('.presItem', { hasText: 'Moldura arredondada' }).click(); await page.getByRole('button', { name: 'Inserir', exact: true }).click(); await page.waitForTimeout(400);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAEUlEQVR4nGP4z8DwHwyBNAMAGfUD/YBhEJ8AAAAASUVORK5CYII=', 'base64');
  await page.locator('input[type=file][accept*="image/png"]').setInputFiles({ name: 'foto.png', mimeType: 'image/png', buffer: png }); await page.waitForTimeout(600);
  const r = await page.evaluate(async () => { const { useApp } = await import('/src/core/store.ts'); const s = useApp.getState(); const sh = s.project.scenes[0].shots[0]; const img = sh.objects.filter((o) => o.role === 'pres-img').pop(); return { natW: img.d.natW, natH: img.d.natH, w: img.p.w, h: img.p.h, assets: Object.keys(s.project.assets).length }; });
  if (r.natW !== 2 || r.natH !== 1) throw new Error(JSON.stringify(r)); return `imagem 2×1 a cobrir a moldura (${r.w}×${r.h}); ${r.assets} ativos no projeto (original mantido)`;
});
await step('Desktop: exportar PNG transparente com resolução personalizada pela interface', async () => {
  await page.evaluate(async () => { const { useApp } = await import('/src/core/store.ts'); useApp.getState().set({ dialog: 'export' }); });
  await page.getByRole('button', { name: 'Seguinte' }).click();
  await page.getByRole('button', { name: 'Transparente' }).click();
  await page.getByLabel('Resolução').selectOption('custom'); await page.getByLabel('Largura (px)').fill('1000');
  const big = page.getByLabel('Largura (px)'); await big.fill('20000'); const disabled = await page.getByRole('button', { name: 'Exportar agora' }).isDisabled(); const msg = await page.getByRole('alert').textContent(); await big.fill('1000');
  await page.screenshot({ path: `${OUT}/desktop-exportar-png.png` });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exportar agora' }).click()]);
  const path = `${OUT}/${dl.suggestedFilename()}`; await dl.saveAs(path);
  const { readFileSync } = await import('fs'); const b = readFileSync(path); const w = b.readUInt32BE(16), h = b.readUInt32BE(20), colorType = b[25];
  if (!disabled) throw new Error('20000 px não bloqueado'); if (w !== 1000 || h !== 563 || colorType !== 6) throw new Error(`PNG ${w}×${h} tipo ${colorType}`);
  await page.locator('.btn.pri', { hasText: 'Fechar' }).click();
  return `${dl.suggestedFilename()} — ${w}×${h} RGBA; 20000 px bloqueado («${msg}»)`;
});
await step('Desktop: gravar, fechar e reabrir o design', async () => {
  const r = await page.evaluate(async () => {
    const { useApp } = await import('/src/core/store.ts'); const { loadProject } = await import('/src/io/db.ts'); const s = useApp.getState(); const id = s.project.id; await s.saveNow('teste');
    const back = await loadProject(id); const sh = back.scenes[0].shots[0];
    return { design: back.meta.design?.preset, pres: sh.objects.filter((o) => o.d.pres).length, tracks: Object.keys(sh.tracks).length };
  });
  if (r.design !== 'yt-banner' || r.pres < 2 || !r.tracks) throw new Error(JSON.stringify(r)); return `meta.design=${r.design}; ${r.pres} objetos de apresentação; ${r.tracks} faixas animadas`;
});
await step('Desktop: plano de exemplos animados e reprodução', async () => {
  await page.evaluate(async () => { const { useApp } = await import('/src/core/store.ts'); useApp.getState().set({ dialog: 'present' }); });
  await page.getByRole('button', { name: /Criar plano com exemplos animados/ }).click(); await page.waitForTimeout(800);
  await page.evaluate(async () => { const { useApp } = await import('/src/core/store.ts'); useApp.getState().setFrame(40); }); await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/desktop-exemplos-q40.png` });
  const n = await page.evaluate(async () => { const { useApp } = await import('/src/core/store.ts'); const s = useApp.getState(); const sh = s.project.scenes.flatMap((x) => x.shots).find((x) => x.id === s.shotId); return sh.name + ':' + sh.objects.filter((o) => o.d.pres).length; });
  return n;
});
await step('Desktop: abrir projeto anterior (template) continua a funcionar', async () => {
  const r = await page.evaluate(async () => { const { useApp } = await import('/src/core/store.ts'); const { createFromTemplate } = await import('/src/ui/Manager.tsx'); const s = useApp.getState(); await s.closeProject(); const p = await createFromTemplate('walker'); await useApp.getState().openProject(p); await new Promise((r) => setTimeout(r, 800)); return { name: useApp.getState().project?.name, guides: document.querySelectorAll('[data-design-guides]').length, badge: document.querySelectorAll('.designBadge').length }; });
  await page.screenshot({ path: `${OUT}/desktop-template-antigo.png` });
  if (!r.name || r.guides || r.badge) throw new Error(JSON.stringify(r)); return `«${r.name}» aberto sem guias nem distintivo de design`;
});
await ctx.close();

// ───────── 3. Telemóvel com toque (390 × 844) ─────────
const m = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
await step('Toque: criar thumbnail no Design Studio', async () => {
  await m.page.tap('.home-design'); await m.page.locator('.designPreset', { hasText: 'Thumbnail' }).tap(); await m.page.getByRole('button', { name: 'Criar design' }).tap();
  await m.page.waitForSelector('[data-design-guides]', { timeout: 30000 }); await m.page.waitForTimeout(700); await m.page.screenshot({ path: `${OUT}/mobile-thumbnail.png` });
  if (!(await m.page.locator('.designBadge').isVisible())) throw new Error('distintivo invisível'); return 'editor aberto com guias e botão Design Studio visível';
});
await step('Toque: menu das guias e inserção de moldura', async () => {
  await m.page.locator('.designBadge').tap(); await m.page.waitForTimeout(200); await m.page.screenshot({ path: `${OUT}/mobile-menu-guias.png` });
  const items = await m.page.getByText('Duração do vídeo').count(); await m.page.keyboard.press('Escape'); await m.page.mouse.click(5, 300);
  await m.page.evaluate(async () => { const { useApp } = await import('/src/core/store.ts'); useApp.getState().set({ menu: null, dialog: 'present' }); });
  await m.page.locator('.presItem', { hasText: 'Moldura circular' }).tap(); await m.page.screenshot({ path: `${OUT}/mobile-objetos.png` }); await m.page.getByRole('button', { name: 'Inserir', exact: true }).tap(); await m.page.waitForTimeout(500);
  const k = await m.page.evaluate(async () => { const { useApp } = await import('/src/core/store.ts'); const s = useApp.getState(); return s.project.scenes[0].shots[0].objects.find((o) => o.id === s.sel[0])?.d?.pres?.k; });
  await m.page.screenshot({ path: `${OUT}/mobile-moldura.png` });
  if (!items || k !== 'frame') throw new Error(`menu=${items} k=${k}`); return 'menu com guias por item; moldura inserida e selecionada por toque';
});
await step('Toque: arrastar o objeto no palco', async () => {
  const before = await m.page.evaluate(async () => { const { useApp } = await import('/src/core/store.ts'); const s = useApp.getState(); return s.project.scenes[0].shots[0].objects.find((o) => o.id === s.sel[0]).p.x; });
  const cdp = await m.ctx.newCDPSession(m.page); const box = await m.page.locator('.stageCanvas').boundingBox(); const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const tp = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  await tp('touchStart', cx, cy); for (let i = 1; i <= 8; i++) { await tp('touchMove', cx + i * 6, cy); await m.page.waitForTimeout(16); } await tp('touchEnd'); await m.page.waitForTimeout(300);
  const after = await m.page.evaluate(async () => { const { useApp } = await import('/src/core/store.ts'); const s = useApp.getState(); return s.project.scenes[0].shots[0].objects.find((o) => o.id === s.sel[0])?.p.x; });
  if (!(after > before)) throw new Error(`x ${before} → ${after}`); return `x ${Math.round(before)} → ${Math.round(after)}`;
});
await m.ctx.close();
await browser.close();
const bad = results.filter((r) => !r.ok);
writeFileSync(`${OUT}/v101-report.json`, JSON.stringify({ when: new Date().toISOString(), results, pageErrors: errors.slice(0, 20) }, null, 2));
console.log(`\n${results.length - bad.length}/${results.length} passaram · erros na página: ${errors.length}`); if (errors.length) console.log(errors.slice(0, 8).join('\n'));
process.exit(bad.length ? 1 : 0);
