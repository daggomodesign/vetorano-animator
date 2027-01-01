# Vetorano Animator 1.0.1 — relatório de entrega

**Base:** Vetorano Animator 1.0.0, ZIP `vetorano-animator-release-preparation (1).zip` do commit `a6743bafd5399326cbe161acf60ac8974473be95`.
**Nada foi publicado** no repositório remoto.

## Ficheiros

| Ficheiro | O que é |
| --- | --- |
| `Vetorano-Animator-1.0.1-offline.html` | Um só ficheiro, sem servidor e com a rede bloqueada por política de segurança (gerado por `scripts/offline.mjs`). |
| `SHA256SUMS.txt` | Somas de verificação. |
| `anterior-1.0.0/` | Relatório, patch e somas da 1.0.0, guardados como histórico. |

O ZIP do projeto completo (`Vetorano-Animator-1.0.1-projeto.zip`) contém todo o código-fonte, `public/`, `scripts/`, `tests/`, esta pasta e o `dist/` compilado. Não contém `node_modules` (instale com `npm install`).

## O que mudou e onde

| Área | Ficheiros |
| --- | --- |
| PNG do quadro (função existente ampliada) | `src/io/export.ts` (`exportStillPNG`, `stillSize`), `src/engine/frame.ts` (opção `alpha`), `src/ui/Wizards.tsx` (passo de definições do PNG) |
| Design Studio | `src/design/presets.ts` (modelos, guias, arte inicial), `src/design/DesignUI.tsx` (assistente, guias no palco, botão/menus), `src/ui/Workspace.tsx`, `src/ui/Canvas.tsx`, `src/ui/Studio.tsx`, `src/ui/MenuBar.tsx` |
| Objetos de apresentação | `src/present/objects.ts` (construção, edição, animações de exemplo), `src/present/PresentUI.tsx` (diálogo e secção em Propriedades), `src/ui/Props.tsx`, `src/ui/Panels.tsx` |
| Versão e documentação | `src/version.ts`, `public/sw.js` (cache `vetorano-1.0.1`), `index.html`, `src/ui/Docs.tsx`, `CHANGELOG.md`, `README.md` |
| Testes | `src/diag/v101-tests.ts`, `src/diag/run-v101.ts`, `tests/e2e/v101.mjs` |
| Estilo | `src/ui/rc100.css` (poucas regras, com as variáveis e a linguagem visual existentes) |

## Decisões

- **Sem exportador duplicado.** O PNG continua a ser `exportStillPNG`; aceita o antigo parâmetro numérico (altura) e um objeto com largura/altura/fundo. A proporção do palco é sempre mantida, para o enquadramento não mudar. A rasterização é feita a partir do SVG do quadro já no tamanho final (nitidez vetorial).
- **Guias nunca exportadas por construção.** Vivem só no SVG do palco (`ui/Canvas.tsx`) com `pointer-events="none"`; todas as exportações e miniaturas passam por `frameSVG`, que não as conhece. O estado (ligadas/desligadas por guia) é preferência do aparelho, não edição do projeto, e não entra no desfazer.
- **Design = projeto normal.** `meta.design = { preset, v: 1 }`. Versões anteriores abrem estes projetos como projetos comuns (ficam só sem guias).
- **Objetos de apresentação sem tipo novo.** Grupos de objetos existentes, marcados com `d.pres`. A linha revela-se por um recorte que cresce (`d.matte='clip'`), a moldura usa o mesmo recorte com a imagem dentro. Editar dados refaz as peças guardando ids, por isso a animação feita à mão sobrevive. Tudo é animável com a timeline, as curvas e o auto-key.

## Testes executados

| Bateria | Resultado |
| --- | --- |
| Autotestes anteriores (`src/diag/run-node.ts`, Node + jsdom) | **94/94** |
| Testes 1.0.1 em Node (`src/diag/run-v101.ts`) | **11/11** — validação de resolução, fundo original/transparente no SVG, 6 modelos de design, guias do banner (1546×423 centrada em 507,508.5; proporcionais a 1280×720), guias ausentes do SVG exportado, gráficos, edição que preserva ids/chaves, quatro animações de exemplo, moldura (recorte, substituir sem perder o original, mudar forma), elementos simples, gravar/reabrir `.vanim` com render idêntico, 11 modelos anteriores gravados/reabertos |
| Navegador real, Chromium headless (`tests/e2e/v101.mjs`) | **18/18**, 0 erros na página — PNG com píxeis verificados (fundo original opaco, transparente com alfa 0, 1280×720, 3000×1688, 9000 px recusado), nitidez a 4×, banner 2560×1440 exportado sem nenhum píxel de guia, quadro animado correto, imagem recortada pela moldura; desktop 1366×900: criar banner, 5 guias, seleção através da área segura, ligar/desligar guias, inserir gráfico pelo menu, editar valores, inserir moldura e substituir imagem por ficheiro, exportar PNG transparente 1000×563 pela interface (RGBA) com 20 000 px bloqueado, gravar e reabrir da base local, plano de exemplos, abrir template antigo; telemóvel 390×844 com toque: criar thumbnail, menu das guias, inserir moldura, arrastar objeto com o dedo |
| `npm run build` | sem erros; `tsc --noEmit` sem erros |

## Limitações conhecidas

- As áreas de PC, tablet e celular do banner são **referências aproximadas** (o YouTube recorta conforme a largura da janela e o aparelho); só a área segura de 1546×423 é a recomendação fixa.
- O recorte da moldura é visual: a caixa de seleção da moldura inclui a parte escondida da imagem quando esta é maior do que a moldura.
- O PNG mantém sempre a proporção do palco; para outra proporção, crie o design com o tamanho certo.
- Limites de imagem (8192 px por lado, 40 MP) são conservadores; alguns telemóveis falham acima de 16,7 MP (é mostrado aviso e, se falhar, um erro claro).
- «Animar (exemplo)» cria chaves mesmo no modo Desenho, porque é uma ação explícita; ao inserir em modo Desenho, a opção vem desligada.
- Os testes em navegador foram feitos em Chromium (headless) no Linux; não houve teste em aparelho Android físico nem em Safari/Firefox. O toque foi simulado com eventos de toque reais do Chromium (CDP).
- Novos textos da interface estão em português; no idioma inglês aparecem em português até haver tradução.
