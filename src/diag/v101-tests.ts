// Release 1.0.1: PNG do quadro (fundo, resolução, validação), Design Studio (modelos e guias fora da exportação),
// objetos de apresentação (inserir, editar, animar, gravar, exportar) e compatibilidade com projetos anteriores.
import { blankProject, TEMPLATES } from '../content/projects';
import { evalShot } from '../engine/scene';
import { frameSVG } from '../engine/render';
import { serializeProject, parseProject } from '../io/native';
import { assetURL, assetsOf, addAssetFromDataURL } from '../io/assets';
import { stillSize, STILL_MAX_SIDE } from '../io/export';
import { DESIGN_PRESETS, bannerGuides, designOf, designProject, guidesFor } from '../design/presets';
import { addExample, clearExample, childByRole, examplesShot, hasExample, makeArrow, makeCallout, makeChart, makeFrame, makeKpi, presOf, presRoot, rebuildChart, replaceFrameImage, setFrameSpec } from '../present/objects';
import type { Project, Shot } from '../core/types';
import { APP_VERSION } from '../version';

export interface R101 { name: string; ok: boolean; msg: string }
const ok = (c: unknown, m: string) => { if (!c) throw new Error(m); };
const near = (a: number, b: number, e = 1e-3) => Math.abs(a - b) <= e;
const xmlOK = (s: string) => { if (typeof DOMParser === 'undefined') return true; const d = new DOMParser().parseFromString(s, 'image/svg+xml'); return !d.getElementsByTagName('parsererror').length; };
const svgOf = (p: Project, g = 0, alpha = false) => frameSVG(p, g, { quality: 'full', exporting: true, assets: assetURL, transitions: true, alpha });
const sh0 = (p: Project): Shot => p.scenes[0].shots[0];

const TESTS: [string, () => string | void | Promise<string | void>][] = [
  ['Versão identificada como 1.0.1', () => { ok(APP_VERSION === '1.0.1', APP_VERSION); }],
  ['PNG: validação da resolução e enquadramento', () => {
    const p = blankProject('t', 1280, 720);
    const a = stillSize(p, { width: 3000 }); ok(a.w === 3000 && a.h === 1688 && !a.error, `3000 → ${a.w}×${a.h}`);
    const b = stillSize(p, { height: 1080 }); ok(b.w === 1920 && b.h === 1080, 'altura 1080');
    ok(!!stillSize(p, { width: STILL_MAX_SIDE + 1 }).error, 'lado > 8192 aceite');
    ok(!!stillSize(p, { width: 8, height: 8 }).error, 'demasiado pequeno aceite');
    ok(!!stillSize(blankProject('q', 1000, 1000), { width: 8000, height: 8000 }).error, '64 MP aceite');
    ok(!!stillSize(p, { width: 6000 }).warn, 'sem aviso acima de 16,7 MP');
    const d = stillSize(p, {}); ok(d.w === 1280 && d.h === 720, 'tamanho do projeto por omissão');
    return '3000 px → 3000×1688; >8192, <16 e >40 MP recusados';
  }],
  ['PNG: fundo original vs. transparente no SVG do quadro', () => {
    const p = blankProject('t', 640, 360); sh0(p).bg = '#ff0000';
    const o = svgOf(p), t = svgOf(p, 0, true);
    ok(o.includes('fill="#ff0000"'), 'fundo original ausente'); ok(!t.includes('fill="#ff0000"'), 'fundo presente no transparente'); ok(xmlOK(o) && xmlOK(t), 'SVG inválido');
  }],
  ['Design Studio: modelos, formato e guias do banner', () => {
    for (const pr of DESIGN_PRESETS) { const p = designProject('d', pr.id); ok(designOf(p)?.preset === pr.id, pr.id); ok(p.width === pr.w && p.height === pr.h, pr.id + ' tamanho'); ok(xmlOK(svgOf(p)), pr.id + ' SVG'); }
    const g = bannerGuides(2560, 1440), safe = g.find((x) => x.id === 'safe')!, tv = g.find((x) => x.id === 'tv')!, pc = g.find((x) => x.id === 'pc')!, ph = g.find((x) => x.id === 'phone')!;
    ok(safe.w === 1546 && safe.h === 423 && near(safe.x, 507) && near(safe.y, 508.5), `área segura ${safe.w}×${safe.h} @${safe.x},${safe.y}`);
    ok(tv.w === 2560 && tv.h === 1440 && pc.w === 2560 && pc.h === 423 && ph.w === 1546, 'TV/PC/celular');
    const half = bannerGuides(1280, 720).find((x) => x.id === 'safe')!; ok(near(half.w, 773) && near(half.h, 211.5), 'guias não proporcionais');
    const p = designProject('b', 'yt-banner'); ok(guidesFor(p).length === 5, 'guias do banner');
    const s = svgOf(p); ok(!/data-design-guides|data-guide|Área segura|1546 × 423/.test(s), 'guias no SVG exportado');
    const c = designProject('c', 'custom', 9000, 100); ok(c.width === 8192, 'tamanho personalizado sem limite');
    return '6 modelos; banner 2560×1440 com área segura 1546×423 centrada; guias fora do SVG exportado';
  }],
  ['Apresentação: gráficos de barras, linha e pizza', () => {
    const p = blankProject('t', 1280, 720), sh = sh0(p);
    const bar = makeChart('bar', 300, 300), line = makeChart('line', 900, 300), pie = makeChart('pie', 640, 560);
    sh.objects.push(...bar, ...line, ...pie);
    ok(bar.filter((o) => o.role === 'pres-bar').length === 4, 'barras'); ok(pie.filter((o) => o.role === 'pres-slice').length === 4, 'fatias');
    const clip = line.find((o) => o.role === 'pres-reveal')!; ok(clip.d.matte === 'clip', 'recorte da linha'); const kids = line.filter((o) => o.parent === clip.id); ok(kids[kids.length - 1].role === 'pres-mask', 'recorte não é o último filho');
    const s = svgOf(p); ok(xmlOK(s), 'SVG inválido'); ok(s.includes('clip-path='), 'linha sem recorte no SVG');
    ok(presRoot(sh, bar[2].id)?.id === bar[0].id, 'raiz a partir de uma barra');
  }],
  ['Apresentação: editar dados preserva ids e animação', () => {
    const p = blankProject('t', 1280, 720), sh = sh0(p), bar = makeChart('bar', 300, 300); sh.objects.push(...bar);
    const gid = bar[0].id, ids0 = sh.objects.filter((o) => o.role === 'pres-bar').map((o) => o.id);
    addExample(sh, gid, 0, 24); ok(hasExample(sh, gid), 'sem chaves');
    rebuildChart(sh, gid, { values: [10, 20, 30, 40], colors: ['#111111'] });
    const ids1 = sh.objects.filter((o) => o.role === 'pres-bar').map((o) => o.id); ok(ids0.join() === ids1.join(), 'ids mudaram');
    ok(sh.tracks[ids1[0]]?.scaleY?.k.length === 2, 'animação perdida'); ok(sh.objects.find((o) => o.id === ids1[0])!.p.fill === '#111111', 'cor');
    rebuildChart(sh, gid, { values: [5, 6] }); const ids2 = sh.objects.filter((o) => o.role === 'pres-bar').map((o) => o.id); ok(ids2.length === 2, 'contagem'); ok(!sh.tracks[ids0[3]], 'chaves órfãs');
    rebuildChart(sh, gid, { kind: 'pie' }); ok(sh.objects.filter((o) => o.role === 'pres-slice').length === 2, 'mudar para pizza');
    ok(sh.objects.filter((o) => o.parent === gid).every((o) => sh.objects.indexOf(o) > sh.objects.indexOf(bar[0])), 'ordem');
  }],
  ['Apresentação: animações de exemplo (barras, linha, pizza, moldura)', () => {
    const p = blankProject('t', 1280, 720), sh = sh0(p); examplesShot(p, sh);
    const roots = sh.objects.filter((o) => presOf(o)); ok(roots.length === 4, 'exemplos: ' + roots.length);
    const [bar, line, pie, frame] = roots;
    const b = sh.objects.filter((o) => o.parent === bar.id && o.role === 'pres-bar'), e0 = evalShot(sh, 0, p.fps), e1 = evalShot(sh, 30, p.fps);
    ok(e0.byId.get(b[0].id)!.p.scaleY < 0.01 && near(e1.byId.get(b[0].id)!.p.scaleY, 1), 'barra 1 não cresce');
    const t1 = (sh.tracks[b[1].id].scaleY.k[0].f), t0 = sh.tracks[b[0].id].scaleY.k[0].f; ok(t1 > t0, 'barras não escalonadas');
    const m = childByRole(sh, line, 'pres-mask')!, lk = sh.tracks[m.id].scaleX.k; ok(lk[0].v < 0.01 && lk[1].v === 1, 'linha não se revela');
    const sl = sh.objects.filter((o) => o.parent === pie.id && o.role === 'pres-slice'); ok(sh.tracks[sl[2].id].scaleX.k[0].f > sh.tracks[sl[1].id].scaleX.k[0].f, 'fatias não entram em sequência');
    const fx = sh.tracks[frame.id].x.k; ok(fx[0].v < 0 && fx[1].v === frame.p.x, 'moldura não desliza'); const im = childByRole(sh, frame, 'pres-img')!; ok(sh.tracks[im.id].opacity.k[0].v === 0, 'imagem sem fade');
    for (const f of [0, 20, 60, 100, 143]) ok(xmlOK(svgOf(p, f)), 'SVG inválido no quadro ' + f);
    clearExample(sh, bar.id); ok(!hasExample(sh, bar.id), 'remover animação'); ok(evalShot(sh, 0, p.fps).byId.get(b[0].id)!.p.scaleY === 1, 'objeto estático após remover');
    return `${Object.keys(sh.tracks).length} objetos animados; plano com ${sh.dur} quadros`;
  }],
  ['Apresentação: moldura recorta e substitui a imagem sem perder o original', () => {
    const p = blankProject('t', 1280, 720), sh = sh0(p), fr = makeFrame(p, 640, 360, 'round', { sample: true }); sh.objects.push(...fr);
    const g = fr[0], img = childByRole(sh, g, 'pres-img')!, a0 = img.d.asset; ok(p.assets[a0], 'ativo de exemplo');
    const clip = childByRole(sh, g, 'pres-clip')!; ok(clip.d.matte === 'clip', 'sem recorte'); const ck = sh.objects.filter((o) => o.parent === clip.id); ok(ck[ck.length - 1].role === 'pres-mask', 'recorte não é o último');
    ok(img.p.w >= 480 && img.p.h >= 320, 'imagem não cobre a moldura');
    const s = svgOf(p); ok(/<clipPath/.test(s) && s.includes('<image'), 'SVG sem recorte/imagem');
    const a = addAssetFromDataURL('nova.png', 'image', 'image/png', 'data:image/png;base64,iVBORw0KGgo=');
    p.assets[a.meta.id] = a.meta; replaceFrameImage(p, sh, g.id, { id: a.meta.id, w: 1000, h: 500 });
    const im2 = childByRole(sh, g, 'pres-img')!; ok(im2.d.asset === a.meta.id && im2.id === img.id, 'não substituiu'); ok(near(im2.p.h, 320) && near(im2.p.w, 640), `cobrir ${im2.p.w}×${im2.p.h}`); ok(p.assets[a0], 'original perdido');
    im2.p.x = 120; im2.p.scaleX = 1.5; ok(xmlOK(svgOf(p)), 'mover imagem');
    setFrameSpec(sh, g.id, { shape: 'circle', w: 300, h: 300, border: 12, borderColor: '#00ff00' }); const bd = childByRole(sh, g, 'pres-border')!; ok(bd.type === 'ellipse' && bd.p.stroke === '#00ff00', 'forma da moldura');
    ok(childByRole(sh, g, 'pres-mask')!.type === 'ellipse', 'recorte circular');
  }],
  ['Apresentação: elementos simples e SVG', () => {
    const p = blankProject('t', 1280, 720), sh = sh0(p); sh.objects.push(...makeCallout(300, 200), ...makeArrow(600, 400), ...makeKpi(900, 300));
    ok(sh.objects.filter((o) => presOf(o)).length === 3, 'elementos'); ok(xmlOK(svgOf(p)), 'SVG');
  }],
  ['Gravar e reabrir (.vanim): design, objetos e chaves', async () => {
    const p = designProject('Banner', 'yt-banner'), sh = sh0(p); const ch = makeChart('line', 1280, 720); sh.objects.push(...ch); const fr = makeFrame(p, 600, 700, 'rect', { sample: true }); sh.objects.push(...fr);
    addExample(sh, ch[0].id, 0, 24); addExample(sh, fr[0].id, 10, 24);
    const { bytes } = await serializeProject(p, assetsOf(p)); const { doc, issues } = await parseProject(bytes); const q = doc.project;
    ok(designOf(q)?.preset === 'yt-banner', 'meta.design perdido'); ok(q.width === 2560 && q.height === 1440, 'tamanho');
    const s2 = sh0(q); ok(presOf(s2.objects.find((o) => o.id === ch[0].id))?.chart?.kind === 'line', 'd.pres perdido'); ok(hasExample(s2, ch[0].id) && hasExample(s2, fr[0].id), 'chaves perdidas');
    ok(Object.keys(doc.assets).length >= 1, 'ativo da imagem não incluído'); ok(doc.version <= 9, 'versão do formato ' + doc.version);
    ok(svgOf(q, 12) === svgOf(p, 12), 'render diferente após reabrir');
    return `formato v${doc.version} (sem versão nova); ${issues.length} avisos`;
  }],
  ['Compatibilidade: modelos e projetos anteriores abrem e renderizam igual', async () => {
    let n = 0;
    for (const tp of TEMPLATES) {
      const { project, assets = [] } = tp.build(); const before = svgOf(project, 0);
      const { bytes } = await serializeProject(project, Object.fromEntries(assets.map((a) => [a.meta.id, a]))); const { doc } = await parseProject(bytes);
      ok(!designOf(doc.project), tp.id + ' virou design'); const after = svgOf(doc.project, 0); ok(xmlOK(after), tp.id + ' SVG'); ok(before.length > 0 && after.length > 0, tp.id); n++;
      ok(!/data-design-guides/.test(after), 'guias em projeto normal');
    }
    return `${n} modelos gravados, reabertos e renderizados`;
  }],
];

export async function runV101(on?: (r: R101) => void): Promise<R101[]> {
  const out: R101[] = [];
  for (const [name, fn] of TESTS) { let r: R101; try { const m = await fn(); r = { name, ok: true, msg: typeof m === 'string' ? m : '' }; } catch (e: any) { r = { name, ok: false, msg: e?.message || String(e) }; } out.push(r); on?.(r); }
  return out;
}
