# Alterações

## 1.0.1

Base: Vetorano Animator 1.0.0 (`a6743ba`, ZIP «release-preparation»).

### Novo
- **PNG do quadro selecionado** (a mesma função `exportStillPNG`, ampliada — sem exportador duplicado): fundo original ou transparente (canal alfa); resolução do projeto, 2×, 720p, 1080p, 4K ou personalizada, sempre com a proporção do palco para preservar o enquadramento; validação (16–8192 px por lado, até 40 MP, aviso acima de 16,7 MP para telemóveis) e erro claro se o navegador não conseguir criar a imagem. Vetores e textos são rasterizados diretamente na resolução pedida. Guias e controlos do editor nunca entram no ficheiro.
- **Design Studio**: entrada própria no início (separada do Creator Lab) para thumbnail do YouTube (1280×720), banner do YouTube (2560×1440), imagem de perfil (800×800), arte para redes sociais (1080×1350), cartaz (A4 a 150 ppp) e tamanho personalizado. Cada design é um projeto `.vanim` normal com `meta.design`, aberto no mesmo editor (camadas, textos, formas, imagens, vetores, biblioteca de personagens, exportações).
- **Guias do banner do YouTube**: TV (2560×1440), PC (≈2560×423), tablet (≈1855×423), celular (≈1546×423) e área segura para todos (1546×423, centrada), proporcionais ao canvas, identificadas por cor e etiqueta, ligáveis uma a uma no botão «Design Studio» do editor ou em Ver. São só sobreposição: sem eventos de ponteiro e fora de qualquer exportação. Outros modelos têm margens, recorte circular, linha de corte ou o canto da duração do vídeo.
- **Objetos de apresentação (experimental)** em Inserir › Objetos de apresentação (e no menu do projeto, no telemóvel): gráficos de barras, linha e pizza/anel; molduras retangular, arredondada e circular com imagem recortada (tipo PowerClip — mover, redimensionar, preencher/ajustar ou substituir a imagem sem perder o original); caixa de destaque, seta e cartão de número. Edição em Propriedades › Apresentação (valores, rótulos, cores, tamanho, espaço, cantos, anel, espessura, eixos, borda).
- **Animações de exemplo** com chaves normais da timeline: barras a crescer uma após a outra, linha a revelar-se, fatias a entrar em sequência, moldura a deslizar com a imagem a aparecer. «Criar plano com exemplos animados» monta as quatro num plano novo.

### Compatibilidade
- Nenhum tipo de objeto novo: os objetos de apresentação são grupos de retângulos, caminhos, textos e imagens, com o recorte que já existia (`d.matte`). O formato `.vanim` não mudou de versão; projetos 1.0.1 sem recursos 1.0.0 continuam a gravar em versões anteriores do formato.
- Animator, Creator Lab e projetos anteriores sem alterações de comportamento (94/94 autotestes anteriores passam).

## 1.0.0

Base: RC20, commit `2f1ad93d6247ed835eaab7bbebe8fb0ee1a5171f`.

### Novo
- **Câmera de cinema**: 14 movimentos por intervalo que se somam às chaves; seguimento por mola com atraso, suavização, momentum, antecipação e zona livre; 11 linguagens visuais (cinema mudo, noir, Technicolor, Super 8, TV de válvulas, VHS, reality, 16 mm, vigilância, impresso UPA, sonho) e 17 ingredientes, com dose, velocidade e intervalo.
- **Cenário**: 9 ambientes em 3 horas do dia, 24 peças, camadas em loop sem emenda, elementos vivos, chão preso ao passo do personagem e fecho exato do loop no fim do plano.
- **Som**: várias faixas com corte, volume, entradas e saídas suaves, repetição, lado, «só esta» e corte na agulha.
- **Transições**: 19 tipos com duração, curva, sentido, borda, cor e forma.
- **Texto**: 38 efeitos de entrada, permanência e saída, com força, sobreposição, ordem, unidade e andamento.
- **Vídeo quadro a quadro** (WebCodecs) em MP4 e WebM, sem omitir quadros; o gravador em tempo real fica como alternativa.
- Template «Um passeio», com tudo a trabalhar junto.

### Corrigido
- As transições só apareciam na revisão; os efeitos do plano que entrava caíam também sobre o que saía, e este congelava e perdia o seu fade ou a sua íris.
- O som continuava depois de pausar (esperava por um redesenho do editor) e começava atrasado quando o áudio ainda estava a ser descodificado.
- Camadas sem animação não obedeciam à velocidade de profundidade quando a câmera andava.
- O zoom da câmera andava aos degraus de 1%.
- «Pré-visualizar parallax» não fazia nada.
- A vista da câmera refazia o desenho inteiro a cada quadro e mostrava imagens de referência que a exportação esconde.
- «Animar texto» ficava sem altura útil no telemóvel deitado.
- O nome da cache do service worker ainda era o da RC18: quem já tinha aberto a aplicação podia ficar com ficheiros antigos.

### Personagens
- Geração 21 do Creator Lab: traço fino da cor da peça e linha solta nas massas grandes, olhos creme, cor nas faces; andar e correr com apoio duplo, pé que rola, torção de ombros e bacia e pestanejar.
- Personagens gravados antes não mudam sozinhos. Atualizam-se a pedido, e os retoques ficam.
- Corrida do elenco clássico refeita com os pés assentes.

### Formato
- `.vanim` versão 9 só para projetos que usam recursos da 1.0.0; os outros continuam nas versões anteriores.
