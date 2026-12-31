// Gera a versão offline a partir do dist já compilado: um único HTML, sem servidor, sem service worker e sem pedidos à rede.
// Uso: node scripts/offline.mjs [dist/index.html] [destino.html]
// O resultado é privado: não o ponha em `public/`, em `dist/` nem no repositório público.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const src = process.argv[2] ?? 'dist/index.html', version = /APP_VERSION = '([^']+)'/.exec(readFileSync('src/version.ts', 'utf8'))[1], out = process.argv[3] ?? `entrega/Vetorano-Animator-${version}-offline.html`;
let html = readFileSync(src, 'utf8'); const fail = (m) => { console.error('ERRO: ' + m); process.exit(1); };
const loose = [...html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '').matchAll(/(?:src|href)="(?!data:|#)([^"]+)"/g)].map((m) => m[1]); if (loose.length) fail('o HTML depende de ficheiros externos: ' + loose.join(', '));
// Aberta por ficheiro, a página não tem origem própria: sem service worker, e uma política que impede qualquer pedido à rede.
const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data: blob:; connect-src data: blob:; worker-src blob:" />`, mark = `<meta name="vetorano-edition" content="offline ${version}" />`;
if (!/<meta charset="UTF-8" \/>/i.test(html)) fail('cabeçalho inesperado'); html = html.replace(/<meta charset="UTF-8" \/>/i, (m) => `${m}\n    ${csp}\n    ${mark}`);
writeFileSync(out, html); console.log(`${out}\n${(html.length / 1048576).toFixed(2)} MB · sha256 ${createHash('sha256').update(html).digest('hex')}`);
