# Vetorano Animator

Editor de desenho e animação vetorial 2D, com personagens articulados, que funciona no navegador e continua a funcionar sem internet.

**Versão 1.0.0** · ver [CHANGELOG.md](CHANGELOG.md)

## Desenvolver

```bash
npm install
npm run dev        # servidor de desenvolvimento
npm run build      # gera dist/index.html (um só ficheiro) + sw.js + icon.svg
npx tsc --noEmit   # tipos
npx tsx src/diag/run-node.ts   # testes do motor (Node)
```

Testes em navegador real (precisam de Playwright; ver `tests/e2e/LEIA-ME.md`):

```bash
node tests/e2e/prova.mjs all          # áudio, sincronia, fluidez, prévia × exportação
node tests/e2e/exportar.mjs           # um filme com tudo ligado, em todos os formatos
node tests/e2e/publicado.mjs <url>    # o dist servido por HTTP ou o HTML offline
```

## Versão offline

`node scripts/offline.mjs` transforma o `dist/index.html` num HTML independente, sem service worker e com a rede bloqueada.
Esse ficheiro é entregue em privado: não vai para `public/`, para `dist/` nem para o repositório.
