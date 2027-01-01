# Vetorano Animator 1.0.0 — relatório de entrega

**Base:** `2f1ad93d6247ed835eaab7bbebe8fb0ee1a5171f` (HEAD do repositório; o conteúdo do ZIP indicado é idêntico a este commit).
**Nada foi publicado.** O repositório remoto continua em `2f1ad93`.

## Ficheiros desta pasta

| Ficheiro | O que é |
| --- | --- |
| `vetorano-animator-1.0.0.patch` | 72 ficheiros (33 novos, 39 alterados). Aplica com `git apply` sobre o commit de base. Não contém o offline nem mexe em `package.json` ou no lock. |
| `Vetorano-Animator-1.0.0-projeto.zip` | Projeto completo. Ficaram de fora os artefactos antigos da RC18 (`entrega/` e o ZIP original), que continuam no repositório. Não contém nenhum offline. |
| `Vetorano-Animator-1.0.0-dist.zip` | Versão web compilada (`index.html`, `sw.js`, `icon.svg`). |
| `Vetorano-Animator-1.0.0-offline.html` | **Privado.** Um só ficheiro, com a rede bloqueada por política de segurança. |
| `SHA256SUMS.txt` | Somas de verificação. |

**Como foram gerados:** clone limpo do GitHub → commit de base → `git apply` do patch → `npm ci` com o lock original → `npm run build` → `node scripts/offline.mjs`. O dist e o offline saíram desse clone, não da pasta de trabalho.

## Causas encontradas

- **Transições:** só eram compostas na revisão e na vista da câmara; a reprodução na edição nunca as mostrava. Além disso, os efeitos do plano que entra caíam sobre o que sai, e este perdia o seu fade ou a sua íris e congelava. Agora cada plano é acabado sozinho e só depois se misturam (`engine/frame.ts`, `engine/mix.ts`).
- **Som ao pausar:** a paragem estava num efeito do React, que só corre depois de o editor se redesenhar. **Som ao iniciar:** começava na posição de partida depois de descodificar, já atrasado. O transporte vive agora fora do React e segue o relógio do áudio (`ui/transport.ts`, `io/mixer.ts`).
- **Outros:** camadas estáticas ignoravam a profundidade quando a câmara andava; o zoom era arredondado a 1%; «Pré-visualizar parallax» não estava ligado a nada; a vista da câmara mostrava imagens de referência que a exportação esconde; «Animar texto» ficava com 42 px de altura no telemóvel deitado; a cache do service worker ainda se chamava `rc.18`.

## Decisões

- **Uma só descrição do quadro** serve o palco e a exportação. Movimentos, cenário vivo e linguagens visuais são função do quadro: não gravam chaves nem contaminam posições.
- **Personagens:** geração 21 do Creator Lab, com durações e distâncias por ciclo iguais às anteriores. Os antigos não mudam sozinhos; atualizam-se no menu de ações, com os retoques preservados.
- **Transições não alteram a duração do filme:** ocupam os primeiros quadros do plano que entra. As antigas mantêm a velocidade constante que tinham.
- **Formato 9** só para projetos que usam recursos novos. Os outros continuam a abrir na RC20.
- **Vídeo quadro a quadro** (WebCodecs) quando o navegador o permite; senão, o gravador em tempo real de antes.
- **Reprodução aligeirada:** se o aparelho perde quadros seguidos com efeitos de gravação, halo, desfoque e desvio de cor saem só enquanto toca, com aviso. Parado e exportado ficam completos.

## Testes realizados

Ambiente: Linux sem placa gráfica, Chromium 131 e Google Chrome, ecrãs simulados de 390×844, 412×860, 360×640, 844×390 e 1440×900, toque simulado e processador a um quarto onde indicado.

| Prova | Resultado |
| --- | --- |
| Testes do motor | 94/94 (80 da RC20 + 14 novos), também no clone limpo |
| Tipos (`tsc`) | sem erros |
| Prévia × exportação, pixel a pixel (19 transições × 5 quadros, 28 linguagens × 2) | diferença 0 |
| Loop fechado: quadro final × quadro 0, nos 9 ambientes | 0 em oito; 0,09/255 na Cidade |
| Som ao pausar (processador ÷4) | RC20: 64–248 ms → 1.0: 0,3–2,6 ms |
| Atraso do som ao iniciar | RC20: 333–375 ms → 1.0: 0 ms |
| Som × agulha, 6 pausas e retomas | erro máximo 0,1 ms; após 27 s em loop, trocas de plano e saltos, 1,1 ms |
| Ponto de fuga na vista da câmara (÷4) | RC20: 10,6–11,5 q/s → 1.0: 22,4–22,8 de 24 |
| «Um passeio», tudo ligado (÷4) | 15,5 q/s na câmara, 18,3 na edição |
| Sola em apoio | escorrega no máximo 0,42 px por quadro ao andar e 0,30 a correr, em 6 corpos |
| Solavanco entre estados (RC20 → 1.0) | andar→correr 32→28; correr→parado 45→29; parado→andar 12→14 |
| Projetos gravados pela RC20 abertos na 1.0 | iguais em 5 templates e 8 personagens do Lab; Ponto de fuga difere só pelo zoom que deixou de ser arredondado (confirmado) |
| Filme com cenário, câmera, texto, transição e 2 faixas | WebM e MP4 com 72 de 72 quadros, 3,00 s, som a 0 ms; PNG, GIF, WebP e SVG válidos |
| dist (HTTP) e offline (`file://`, sem rede), só pela interface | abrir, exportar, reproduzir, pausar, mudar transição, cenário e efeito: tudo certo, sem erros |

As provas estão em `src/diag/v100-tests.ts` e `tests/e2e/`.

## Não testado e pendente

1. **Nenhum aparelho físico.** Toque, fluidez, calor e bateria foram só simulados.
2. **Safari (iPhone/iPad) e Firefox** não foram testados.
3. **Som:** medido no relógio de áudio e nos ficheiros, não de ouvido nem em Bluetooth. O **AAC** não pôde ser validado: o Chrome de Linux não o codifica e o MP4 saiu com Opus.
4. **Fluidez no pior caso:** com o processador a um quarto e sem placa gráfica, o filme mais pesado não chega a 24 q/s. O som mantém-se certo; a imagem salta quadros.
5. **Arte e movimento** foram revistos em quadros lado a lado; o juízo final sobre naturalidade é seu.
6. Os templates antigos (caminhada, gato, montanha…) mantêm a arte que tinham. O estilo «Clássico» do Lab recebeu o andar novo, não a tinta nova.
7. **SVG animado** não leva linguagens visuais, íris, efeitos da cena nem profundidade; agora avisa no relatório da exportação.
8. A timeline mostra a onda só da primeira faixa; as outras estão em Projeto → Som.
9. As suites antigas `smoke-ui` e `mobile-ux-test` já não corriam na RC20 e não foram reparadas.
10. A ajuda da 1.0.0 está só em português. `package.json` continua com a versão `0.0.0`.

## Ficheiros alterados
- alterado: `.gitignore`
- novo: `CHANGELOG.md`
- alterado: `README.md`
- alterado: `public/sw.js`
- novo: `scripts/offline.mjs`
- alterado: `src/App.tsx`
- novo: `src/content/cenario/cenas.ts`
- novo: `src/content/cenario/kit.ts`
- novo: `src/content/passeio.ts`
- alterado: `src/content/projects.ts`
- alterado: `src/core/store.ts`
- alterado: `src/core/textfx.ts`
- alterado: `src/core/types.ts`
- alterado: `src/diag/selftests.ts`
- novo: `src/diag/v100-tests.ts`
- novo: `src/engine/cine.ts`
- novo: `src/engine/frame.ts`
- alterado: `src/engine/letters.ts`
- novo: `src/engine/live.ts`
- novo: `src/engine/look.ts`
- novo: `src/engine/mix.ts`
- alterado: `src/engine/render.ts`
- alterado: `src/engine/scene.ts`
- alterado: `src/engine/sfx.ts`
- novo: `src/i18n/en-10.ts`
- alterado: `src/i18n/index.ts`
- alterado: `src/io/assets.ts`
- alterado: `src/io/audio.ts`
- novo: `src/io/encode.ts`
- alterado: `src/io/export.ts`
- novo: `src/io/mixer.ts`
- alterado: `src/io/native.ts`
- novo: `src/lab/art21.ts`
- alterado: `src/lab/build.ts`
- novo: `src/lab/ground.ts`
- alterado: `src/lab/model.ts`
- alterado: `src/lab/motion.ts`
- novo: `src/lab/motion21.ts`
- alterado: `src/lab/starters.ts`
- alterado: `src/lab/sync.ts`
- alterado: `src/lab/ui/LabBar.tsx`
- alterado: `src/rig/characters.ts`
- alterado: `src/rig/walk.ts`
- alterado: `src/ui/CameraPanel.tsx`
- alterado: `src/ui/Canvas.tsx`
- novo: `src/ui/CinePanel.tsx`
- alterado: `src/ui/Docs.tsx`
- alterado: `src/ui/Panels.tsx`
- alterado: `src/ui/Props.tsx`
- alterado: `src/ui/SceneFxPanel.tsx`
- novo: `src/ui/SceneryPanel.tsx`
- novo: `src/ui/SoundPanel.tsx`
- alterado: `src/ui/Studio.tsx`
- alterado: `src/ui/TextAnim.tsx`
- alterado: `src/ui/Timeline.tsx`
- alterado: `src/ui/TimelineInfo.tsx`
- novo: `src/ui/TransEditor.tsx`
- alterado: `src/ui/Wizards.tsx`
- novo: `src/ui/controls.tsx`
- novo: `src/ui/frameDom.ts`
- novo: `src/ui/hub.ts`
- novo: `src/ui/rc100.css`
- alterado: `src/ui/sceneDom.ts`
- novo: `src/ui/transport.ts`
- alterado: `src/version.ts`
- novo: `tests/e2e/LEIA-ME.md`
- novo: `tests/e2e/compatibilidade.mjs`
- novo: `tests/e2e/exportar.mjs`
- novo: `tests/e2e/perfil.mjs`
- novo: `tests/e2e/prova.mjs`
- novo: `tests/e2e/publicado.mjs`
- novo: `tests/e2e/resistencia.mjs`
