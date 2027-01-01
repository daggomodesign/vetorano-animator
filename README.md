# Vetorano Animator

Editor de desenho e animação vetorial 2D, com personagens articulados, que funciona no navegador e continua a funcionar sem internet.

**Versão 1.0.1** · ver [CHANGELOG.md](CHANGELOG.md)

## Novidades da 1.0.1

- **PNG do quadro** com fundo original ou transparente e resolução configurável (validada).
- **Design Studio** para thumbnails, banners (com guias de TV, PC, tablet, celular e área segura 1546 × 423), perfis, artes para redes e cartazes.
- **Objetos de apresentação (experimental)**: gráficos, molduras com imagem recortada, destaque, seta e cartão de número, com animações de exemplo.

## Testes

```bash
# autotestes (Node + jsdom)
npx esbuild src/diag/run-node.ts --bundle --platform=node --format=esm --packages=external --loader:.css=empty --outfile=.t.mjs && node .t.mjs
npx esbuild src/diag/run-v101.ts --bundle --platform=node --format=esm --packages=external --loader:.css=empty --outfile=.t.mjs && node .t.mjs
# navegador real (precisa de playwright e de `npm run dev`)
node tests/e2e/v101.mjs
```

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
