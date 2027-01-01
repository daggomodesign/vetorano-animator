# Provas em navegador real

Precisam de `npm i -D playwright` (fora do projeto serve) e de `npx playwright install chromium`; para MP4 com H.264, também `npx playwright install chrome`.
As que importam módulos usam o servidor de desenvolvimento em `http://127.0.0.1:5173/`. As que comparam com a RC20 esperam o commit
`2f1ad93` servido em `http://127.0.0.1:5174/`, com uma `cacheDir` própria (duas versões não podem partilhar `node_modules/.vite`).

| Ficheiro | O que mede |
| --- | --- |
| `prova.mjs audio\|sync\|fps\|pix` | atraso do som ao iniciar e ao pausar, erro som × agulha, fluidez, e diferença pixel a pixel entre a prévia e a exportação em todas as transições e linguagens visuais; também se os loops fecham |
| `exportar.mjs` | um filme com cenário, câmera, texto, transição e duas faixas, em WebM, MP4, PNG, GIF, WebP e SVG; compara o vídeo com a prévia |
| `publicado.mjs <url>` | o dist por HTTP ou o offline por `file://`, só pela interface, num ecrã de 390 × 844 (`CHANNEL=chrome` para MP4) |
| `resistencia.mjs` | o template «Um passeio» com o processador a um quarto: quadros por segundo, saltos a tocar, sincronia no fim e memória |
| `compatibilidade.mjs` | projetos gravados pela RC20 abertos na 1.0, quadro a quadro |
| `perfil.mjs` | onde se gasta o tempo da reprodução |
| `v101.mjs` | 1.0.1: PNG (fundo original/transparente, píxeis, 2×, 3000 px, recusa de 9000 px, nitidez vetorial, guias fora do ficheiro, quadro animado, recorte da moldura) e a interface no desktop e por toque (Design Studio, guias, objetos, exportação pela interface, gravar/reabrir, template antigo) |
