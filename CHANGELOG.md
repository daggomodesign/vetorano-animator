# Alterações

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
