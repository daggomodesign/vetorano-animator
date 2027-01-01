import { useState } from 'react';
import { Btn, Modal, Seg } from './widgets';
import { useApp } from '../core/store';
import { t } from '../i18n';

const PT: { id: string; title: string; body: React.ReactNode }[] = [
  { id: 'v101', title: 'Novidades da 1.0.1', body: <>
    <p><b>PNG do quadro.</b> Em <b>Exportar › PNG — imagem do quadro selecionado</b>, escolha <b>Fundo original</b> ou <b>Transparente</b> e a resolução (tamanho do projeto, 2×, 720p, 1080p, 4K ou personalizada até 8192 px). O enquadramento é mantido e os vetores são desenhados de novo na resolução escolhida. Guias e controlos do editor nunca entram no ficheiro.</p>
    <p><b>Design Studio.</b> No início, toque em <b>Design Studio</b> para criar thumbnails, banners, imagens de perfil, artes para redes sociais, cartazes ou um tamanho personalizado. Abre no mesmo editor, com camadas, textos, formas, imagens e a biblioteca de personagens, e grava como um projeto normal. O botão <b>Design Studio</b> no topo do editor liga e desliga as guias.</p>
    <p><b>Banner do YouTube.</b> 2560 × 1440 px com a área segura central de 1546 × 423 px e guias de TV, PC, tablet e celular. As áreas por dispositivo são aproximadas: o recorte real depende do ecrã e da janela.</p>
    <p><b>Objetos de apresentação (experimental).</b> Em <b>Inserir › Objetos de apresentação</b> (ou no menu do projeto, no telemóvel): gráficos de barras, linha e pizza, molduras com imagem recortada, caixa de destaque, seta e cartão de número. Edite-os em <b>Propriedades › Apresentação</b>; «Animar (exemplo)» cria chaves normais, que pode ajustar na timeline. «Criar plano com exemplos animados» mostra as quatro animações de exemplo.</p>
  </> },
  { id: 'v100', title: 'Novidades da 1.0.0', body: <>
    <p>Em <b>Composição</b>, o painel <b>Projeto</b> tem quatro partes: <b>Planos</b>, <b>Cenário</b>, <b>Câmera</b> e <b>Som</b>. Para ver tudo a trabalhar junto, abra o template <b>Um passeio</b>.</p>
    <p><b>Cenário.</b> Escolha um ambiente e a hora do dia. Se houver um personagem do Creator Lab a andar no lugar, o chão passa a seguir-lhe o passo. Em <b>Movimento</b> pode usar velocidade livre, e «Acertar a duração do plano ao loop» faz o último quadro ligar ao primeiro. Em <b>Camadas</b>, «Editar» abre uma camada no palco e as repetições acompanham. Em <b>Vida</b>, qualquer objeto pode balançar, girar, piscar ou boiar.</p>
    <p><b>Câmera.</b> Os movimentos têm um intervalo próprio e somam-se às chaves da câmera. <b>Seguir</b> usa uma mola com atraso, suavização e momentum. <b>Visual</b> muda a linguagem da gravação: escolha uma época, junte ingredientes e regule a dose. A <b>Vista da câmera</b> mostra exatamente o que é exportado.</p>
    <p><b>Transições.</b> Em <b>Planos</b>, toque na faixa entre dois planos. A transição ocupa os primeiros quadros do plano que entra e não muda a duração do filme. Veem-se ao reproduzir «todos os planos», na edição e na vista da câmera.</p>
    <p><b>Som.</b> Cada ficheiro é uma faixa: arraste-a, corte-a pelas pontas ou na agulha, repita-a e dê-lhe entrada e saída suaves.</p>
    <p><b>Personagens anteriores.</b> Nada muda sozinho. Para levar um personagem antigo para o traço e o andar novos, abra o menu de ações dele e toque em «Atualizar para a tinta da 1.0». Os seus retoques ficam.</p>
  </> },
  { id: 'ponto', title: 'Ponto de fuga', body: <>
    <p>Em <b>Templates</b>, toque na capa de <b>Ponto de fuga</b>. Cada abertura da capa cria uma cópia independente. Para retomar alterações, abra a miniatura em <b>Projetos</b>. O original está no próprio HTML.</p>
    <p><b>Reproduzir</b> começa com o episódio completo (2min12s). A vista mostra a câmera, inclusive entre planos. Pause para voltar ao desenho. No menu, <b>Rever animação</b> volta ao começo.</p>
    <p><b>Estudar</b> na timeline compacta ou <b>Estudar o curta</b> no menu abre um exemplo por plano. Use as setas, escolha um plano e toque em <b>Abrir quadro</b>. A parte correspondente fica selecionada na cópia. A vista aproxima detalhes. Para enquadrar tudo de novo, use <b>Ajustar ao palco</b>. Para repetir só o plano, use <b>Mais opções de reprodução</b> e <b>Este plano</b>. Para ver a montagem, volte a Estudar e use <b>Ver tudo</b>.</p>
    <p>No plano 05, observe as cinco bocas em <b>Camadas</b>. A opacidade em Hold liga uma e desliga a anterior. Em 10, as pernas repetem um ciclo enquanto o grupo faz um único salto. Em 11, a linha vermelha tem chaves de forma. Em 22, os raios giram à volta de um pivô central.</p>
    <p>No telemóvel, a lupa segue o dedo durante o desenho e a edição de nós. Solte para ocultar ou desative em <b>Preferências</b>. A pinça muda a vista sem colocar outro nó na caneta. Para precisão sem tapar o alvo, use também <b>Partes</b> e o joystick.</p>
    <p>Faça uma cópia externa em <b>Exportar</b>, no formato .vanim. Se quiser vídeo sem omissões, exporte o episódio como sequência PNG com áudio e converta o pacote fora do editor. Os PNGs em HD podem ocupar mais de 500 MB; em ecrãs pequenos, exporte de preferência uma cena de cada vez.</p>
  </> },
  { id: 'gestos', title: 'Gestos e atalhos da RC11', body: <>
    <table><tbody>
      <tr><td><b>Escolher o que está por baixo</b></td><td>Mantenha o dedo no palco (ou use o botão direito) e escolha na lista. Enquanto «A editar por baixo» estiver à vista, arrastar em cima dessa peça mexe nela, mesmo com uma luz ou outro desenho à frente. Toque no ✕ para largar.</td></tr>
      <tr><td><b>Formas sem preenchimento</b></td><td>Toque perto da linha, ou no interior vazio. Depois de escolhida, a forma arrasta-se também pelo interior.</td></tr>
      <tr><td><b>Tamanho pelo centro</b></td><td>O botão das quatro setas, na barra <b>Atalhos</b>, mantém o centro parado. No computador, segure <b>Shift</b> (proporcional) ou <b>Alt</b> durante o arrasto. Uma peça unida cresce a partir da junta.</td></tr>
      <tr><td><b>Editar pivô</b></td><td>Na barra <b>Ações</b>, em <b>Propriedades</b> e na <b>Marionete</b>. Arraste em qualquer sítio do palco para levar o ponto vermelho; um toque põe-no ali.</td></tr>
      <tr><td><b>Copiar valores de um quadro</b></td><td>Na timeline, mantenha o dedo (ou use o botão direito) num quadro: <b>Copiar valores do frame</b> e <b>Colar valores no frame</b>. Só mudam as propriedades copiadas. Com outro objeto escolhido, os valores passam para ele.</td></tr>
      <tr><td><b>Copiar propriedades</b></td><td>Cor, contorno, opacidade, efeitos e estilo do texto, de um objeto para outro (<b>Ctrl+Alt+C</b> e <b>Ctrl+Alt+V</b>). Nome, forma, tamanho e lugar não mudam.</td></tr>
      <tr><td><b>Continuar uma linha</b></td><td>Com a <b>Caneta</b>, toque no ⊕ de qualquer ponta aberta. Com mouse, o sinal aparece ao passar por cima.</td></tr>
      <tr><td><b>Animar texto</b></td><td>Selecione o texto, toque em <b>Animar texto</b> e no efeito. Uma entrada, um movimento e uma saída combinam-se; tudo fica em chaves normais.</td></tr>
      <tr><td><b>Transformar em grupo</b></td><td>O grupo toma o lugar da peça, com a mesma animação e a mesma junta, e o desenho fica lá dentro.</td></tr>
      <tr><td><b>Toque duplo</b></td><td>Em <b>Preferências → Editor</b> pode passar a abrir os nós diretamente ou a lista dos sobrepostos, em vez de entrar no grupo.</td></tr>
    </tbody></table>
  </> },
  { id: 'inicio', title: '1. Conceitos e primeiros passos', body: <>
    <p>Um <b>projeto</b> contém <b>cenas</b>; cada cena contém <b>planos</b> (shots). Cada plano tem os seus objetos (camadas, grupos, formas, texto, ossos, controladores), uma <b>câmara</b> e keyframes. O episódio é a sequência de todos os planos, com transições e uma faixa de áudio.</p>
    <ol><li>No ecrã inicial, escolha <b>Novo projeto</b> ou um <b>template</b>. Projetos em branco aceitam 12, 24, 25, 30, 48 ou 60 FPS. Templates preservam a taxa original. Cada template cria uma cópia editável, sem alterar o original.</li><li>Use as ferramentas à esquerda no computador ou na barra inferior no telemóvel. Toque novamente na ferramenta ativa ou mantenha-a pressionada para ver suas variantes.</li><li>Para animar, escolha um quadro, ative <b>Auto-key</b> e mova, gire ou redimensione um objeto. Também é possível usar o losango ao lado da propriedade.</li><li>Reproduza com Espaço. Use <b>Exportar</b> no computador ou <b>Menu → Exportar</b> no telemóvel.</li></ol>
    <p><b>Os seus ficheiros:</b> os projetos são guardados neste navegador. Para mudar de dispositivo ou de endereço, exporte um ficheiro <b>.vanim</b> e use <b>Abrir projeto</b> no destino. Se a ligação falhar depois do primeiro carregamento, o estúdio continua a funcionar neste navegador.</p>
    <h3>Gestos</h3><p>No Desenho, Seleção, Caneta, Nós, Pincel, Retângulo e Elipse ficam na barra. Use <b>Mais ferramentas</b> para ver as outras opções e fixar favoritos. Fora do Desenho, os botões marcados ainda abrem variantes por pressão longa ou ao tocar de novo na ferramenta ativa.</p><table><tbody><tr><td>1 dedo</td><td>Seleciona/move/desenha com a ferramenta ativa</td></tr><tr><td>2 dedos</td><td>Zoom, pan e rotação. Descarta o gesto provisório, não os nós já posicionados.</td></tr><tr><td>Toque longo num ícone</td><td>Mostra o nome ou abre as variantes, sem executar a ferramenta.</td></tr><tr><td>Duplo toque</td><td>Entra num grupo; num caminho abre a edição de nós; no texto abre as propriedades</td></tr><tr><td>Rato</td><td>Roda = zoom; Espaço+arrastar ou botão do meio = pan</td></tr></tbody></table></> },
  { id: 'lab', title: 'Creator Lab: criar um personagem', body: <>
    <p>O <b>Creator Lab</b> é uma sala à parte. Abre-se no início, no botão <b>Lab</b> da barra de modos, no menu do projeto ou, no computador, em <b>Inserir</b>. O que cria continua editável no editor: camadas vetoriais, juntas e quadros-chave normais.</p>
    <h3>Montar</h3><p><b>Peças</b>: escolha um grupo e toque na peça. <b>Ajustar</b>: largura, altura, posição, inclinação e espessura do traço, em <b>Todos os ângulos</b> ou só no que está à vista; nos pares, <b>Ambos</b>, <b>Direito</b> ou <b>Esquerdo</b>. <b>Editar pontos</b> mostra os pontos da forma em que tocar e muda só esse ângulo. <b>Cores</b> vale para todos os ângulos. Tocar no desenho escolhe a peça; deslizar para os lados roda entre os ângulos.</p>
    <h3>Ângulos</h3><p>Frente, 3/4, lado e costas são desenhos separados. O botão de virar mostra o lado oposto em espelho. Se o personagem for assimétrico, ligue <b>Lado oposto próprio</b> no menu: passa a haver desenhos próprios para esse lado.</p>
    <h3>Animar</h3><p>Dez ações: parado, andar, correr, saltar, sentar, acenar, alegre, triste, raiva e falar. Velocidade, intensidade e repetição mudam a ação; <b>Sequência</b> encadeia várias, com passagem suave. O <b>modo avançado</b> mostra as articulações: arraste-as e edite as chaves na régua. <b>Guardar atual</b> cria sempre um preset novo; o original não muda.</p>
    <h3>Avisos</h3><p>Se uma mudança abrir um encaixe ou fizer a mão atravessar o chão, aparece um aviso no sítio, com <b>Corrigir</b> e <b>Desfazer</b>. Pode ignorá-lo.</p>
    <h3>No editor</h3><p><b>Levar para o editor</b> põe o personagem no plano. Selecione-o para ter a barra com os ângulos (que podem ser animados), o botão <b>Ação</b>, a boca e as mãos, e <b>Lab</b> para voltar. Ao devolver, mantêm-se posição, tamanho, trilhas, pontos, cores e camadas que acrescentou. Se trocou uma peça que tinha retocado, o editor avisa e guarda esse retoque para quando voltar a ela.</p>
    <h3>Zoom e nós</h3><p>Dois dedos ampliam e deslocam o palco do Lab em qualquer altura; com mouse, a roda amplia no ponteiro e o botão do meio desloca. O número entre − e + volta a enquadrar. <b>Editar nós</b> troca o painel por uma barra curta: toque num nó para o escolher, puxe as alças, toque numa linha para a curvar ou criar um nó ali. <b>Dois lados</b> repete a mudança no outro braço, perna ou olho. No teclado, as setas ajustam, <b>Delete</b> apaga e <b>Esc</b> termina.</p>
    <h3>Sequências</h3><p>Em <b>Animar</b>, <b>+ Ação</b> cria uma sequência. Cada bloco tem a sua duração: puxe a borda, use − e + ou escreva os segundos; as outras ações reorganizam-se sozinhas. <b>Recomeçar no fim</b> liga o fim ao início sem salto. No editor, o mesmo painel abre pelo botão de película na barra do personagem, e <b>Plano = n s</b> ajusta o plano à sequência.</p>
    <h3>Ação a partir do quadro</h3><p>Leve a timeline ao quadro onde a mudança deve começar e toque em <b>Ação</b>, na barra do personagem. A folha diz o que fica como está, de que quadro a que quadro vai a ação nova e até onde dura a passagem suave; a miniatura mostra o resultado antes de o aplicar. O quadro acerta-se ali mesmo, com <b>−</b> e <b>+</b>. Se já houver ações mais à frente, elas ficam onde estão; escolha <b>Até ao fim do plano</b> para a nova as substituir. Desfazer repõe tudo.</p>
    <h3>Ângulo e cena</h3><p>Ao levar um personagem novo, escolhe o projeto e depois a cena. No editor, a barra do personagem (ou <b>Propriedades</b>) muda o ângulo no plano todo; para o mudar só a partir de um quadro, use <b>⋯ → Mudar de ângulo a partir do quadro</b>. Sem nada selecionado, uma etiqueta com o nome do personagem traz a barra de volta.</p>
    <h3>Onde ficou a Biblioteca</h3><p>Tudo o que estava em <b>Biblioteca</b> está no <b>Acervo</b>, e o painel <b>Personagens</b> chama-se <b>Elenco e movimentos</b>. Abrem-se por cima do editor, pelo menu do projeto (ou <b>Inserir</b>, no computador), pela <b>Composição → Projeto</b>, e também dentro do Creator Lab.</p></> },
  { id: 'dobras', title: 'Dobras: articular um desenho', body: <>
    <p>Uma <b>dobra</b> transforma qualquer linha ou forma num membro articulado: braço, perna, cauda, antena. Não é preciso montar ossos nem hierarquias.</p>
    <ol>
      <li>Selecione o desenho e toque em <b>Dobra</b> (tecla <b>D</b>). A dobra é sugerida no meio. Para outro sítio, toque ou arraste no próprio desenho. A parte colorida é a que vai mexer; as setas trocam o lado.</li>
      <li>Toque em <b>Criar dobra</b>. Nascem duas partes ligadas, por exemplo <b>DobraA1</b> e <b>DobraA2</b>. Toque no nome para mudar para «Braço» e «Antebraço».</li>
      <li>Arraste a parte de baixo: ela dobra. Arraste a de cima: o membro inteiro gira e a de baixo vai junto. O ponto com alvo, no ombro, move tudo.</li>
    </ol>
    <p>Se der um nome ao desenho antes («Perna»), as partes chamam-se «Perna» e «Perna 2». Para mais uma articulação, toque de novo na parte já selecionada. Ao editar <b>Nós</b> no Desenho, a dobra não aparece: use a ferramenta, o botão da seleção ou o modo Rigging.</p>
    <h3>Animar</h3>
    <p>Em <b>Animação</b>, selecione uma parte e toque em <b>◆ Gravar pose</b>. Vá a outro quadro e dobre: a chave nova é criada sozinha. Cada parte tem a sua linha na timeline, com as mesmas interpolações, ciclos e curvas de qualquer camada.</p>
    <h3>Botões da barra</h3>
    <table><tbody>
      <tr><td><b>Puxar pela ponta</b></td><td>Arraste a mão ou o pé: as duas partes dobram juntas até lá.</td></tr>
      <tr><td><b>Ajustar articulações</b></td><td>Arraste os pontos para mudar o lugar do ombro, do cotovelo ou do joelho. O desenho esticado não muda.</td></tr>
      <tr><td><b>Suavidade</b></td><td>Só em formas: de dobra seca a curva larga, tipo mangueira.</td></tr>
      <tr><td><b>Inverter partes</b></td><td>A ponta passa a ser o ombro. Faça-o antes de animar.</td></tr>
      <tr><td><b>Prender a uma parte</b></td><td>No painel Rigging, para o que acompanha mas não gira sozinho (um bolso, um botão). Selecione a peça, use este botão e toque na parte. A peça passa a acompanhar o movimento sem sair do lugar.</td></tr>
      <tr><td><b>Remover esta dobra</b></td><td>Devolve o desenho original, inteiro.</td></tr>
    </tbody></table>
    <h3>Onde funciona</h3>
    <table><tbody>
      <tr><td>Linhas e curvas abertas</td><td>Divididas em duas peças reais, cada uma com a sua cor e espessura. O traço não muda.</td></tr>
      <tr><td>Retângulo, elipse, polígono, estrela</td><td>Continuam uma só forma. Largura, altura, cantos, cor, gradiente e contorno mantêm-se editáveis.</td></tr>
      <tr><td>Caminhos fechados ou com preenchimento, linhas translúcidas ou com segundo contorno</td><td>Também continuam inteiros, porque dividi-los mudaria a aparência.</td></tr>
      <tr><td>Texto, imagem, rosto e grupos</td><td>Não dobram ao meio. Use <b>Unir partes</b>: com elasticidade, os grupos de desenhos deformam junto à junta; texto, imagem e rosto giram inteiros.</td></tr>
    </tbody></table>
    <h3>Limites</h3>
    <ul>
      <li>Um círculo perfeito quase não muda de silhueta quando dobra ao meio. Dobre-o fora do centro ou use uma elipse alongada.</li>
      <li>Formas largas aceitam bem ângulos pequenos. Acima de cerca de 120° o desenho sobrepõe-se a si próprio.</li>
      <li>Gradientes acompanham a caixa da forma dobrada; padrões e texturas não se curvam com ela.</li>
      <li>Os nós de uma forma com dobra editam-se sobre a pose: trocar de ferramenta nunca a endireita, e o nó arrastado fica debaixo do dedo.</li>
      <li>Numa linha com chaves de forma, a articulação não pode ser deslocada depois de criada.</li>
    </ul>
    <p>Para estudar, abra o template <b>Rapaz subindo a escada</b>: os braços são linhas divididas e as pernas são formas inteiras. O cenário está bloqueado, por isso o toque apanha sempre o rapaz.</p>
  </> },
  { id: 'unir', title: 'Unir partes: montar um personagem aos poucos', body: <>
    <p><b>Unir</b> prende duas peças por um ponto: uma é a base e a outra gira nela, <b>sem se deformar</b>. É diferente da <b>Dobra</b>, que curva uma peça só. Regra prática: joelho e cotovelo são dobras; tornozelo, anca, ombro e pescoço são uniões.</p>
    <ol>
      <li>Desenhe a perna. Desenhe o tronco por cima, a tocar nela.</li>
      <li>Toque em <b>Unir</b> (tecla <b>J</b>). O editor propõe quem gira em quem: a peça colorida é a que vai girar e a tracejada é a base. As setas trocam os papéis; para escolher outra base, toque nela.</li>
      <li>Arraste o ponto para o sítio da junta, se for preciso, e confirme em <b>Unir</b>. O desenho não muda e volta à ferramenta que estava a usar.</li>
      <li>Desenhe o sapato e repita. Se a perna tiver joelho, o sapato fica na canela.</li>
    </ol>
    <p>Com várias peças selecionadas, <b>Unir</b> liga todas de uma vez: a base é a que toca em mais peças.</p>
    <table><tbody>
      <tr><td><b>À frente / Atrás da base / Atrás de tudo</b></td><td>O que passa por cima do quê. «Atrás de tudo» serve ao braço de trás, que passa por trás do tronco e das pernas.</td></tr>
      <tr><td><b>Fazer desta a base</b></td><td>A peça escolhida passa a mover a figura toda. Faça-o antes de animar.</td></tr>
      <tr><td><b>Ajustar articulações</b></td><td>Muda o lugar das juntas sem mexer no desenho.</td></tr>
      <tr><td><b>Elasticidade</b></td><td>Faz a junta inclinar-se por deformação ao girar. Entre dois membros compridos (braço e antebraço, coxa e canela), curva-se como um cotovelo. Em cabeça, mão e pé, as duas peças achatam por dentro e esticam por fora junto à união; longe dela mantêm a forma. Ao voltar ao ângulo do desenho, tudo regressa ao original. Ficam rígidas as rodas, as peças ao lado ou por cima da base e as bases com dobra, e o painel diz porquê. O interruptor liga e desliga; o último valor escolhido serve para as uniões seguintes, e «Mesma elasticidade em toda a figura» aplica-o a todas. Fica no menu «…» da parte, no painel Rigging, nas Propriedades e, no celular, ao lado de «Separar».</td></tr>
      <tr><td><b>Separar</b></td><td>Solta a peça no mesmo lugar. Apagar a base também solta o que lhe estava unido.</td></tr>
    </tbody></table>
    <h3>Limites</h3>
    <ul><li>União elástica: a curva fica só na zona da junta, nunca passa de 42 % da peça nem chega à junta seguinte. É completa até 140°; daí em diante a peça volta aos poucos a girar rígida. Grupos, textos e imagens giram rígidos. Uniões de projetos anteriores à rc.6 abrem rígidas.</li><li>Una as partes antes de animar a posição ou o tamanho delas; a rotação já animada é mantida.</li><li>Uma forma base esticada só num sentido passa a ter essa medida no próprio desenho; com contorno, a espessura fica uniforme. Grupos esticados não são corrigidos e entortam o que gira neles.</li></ul>
    <p><b>Projetos antigos</b> com ossos e IK abrem como estavam. No painel Rigging, <b>Atualizar para juntas</b> converte a figura sem mudar o desenho; se a IK estiver ligada, o movimento fica gravado em chaves e os controladores saem.</p>
  </> },
  { id: 'marionete', title: 'Marionete: mexer sem tocar no desenho', body: <>
    <p>No <b>Desenho</b>, no <b>Rigging</b>, na <b>Animação</b> e na <b>Composição</b>, o botão <b>Marionete</b> (tecla <b>M</b>) mostra uma régua com o nome de todas as partes, encostada ao palco. A parte escolhida fica ligada ao desenho por uma corda. Serve para peças pequenas, apertadas ou tapadas, e não cobre o desenho.</p>
    <p><b>Painel flutuante:</b> com uma parte escolhida, aparece um painel vertical com <b>Arrastar</b>, <b>Rodar</b>, <b>Mover</b> e <b>Tamanho</b>. Tocar em Rodar, Mover ou Tamanho abre um slider ao lado: arraste-o a partir de onde tocar (o valor não salta) e use <b>−</b> e <b>+</b> para o ajuste fino. A pega <b>⠿</b> no topo leva o painel para qualquer ponto do palco; dois toques nela repõem-no no canto.</p>
    <p><b>Na Animação</b>, o botão Marionete da barra da timeline é a alternativa ao painel <b>Editar</b>: abrir um fecha o outro. O que mexer fica gravado no quadro atual quando a parte já tem chaves nessa propriedade, ou com <b>Auto</b> ligado. Para praticar, abra o template <b>Esqueleto de aula (marionete)</b>.</p>
    <table><tbody>
      <tr><td>Deslizar a régua de lado</td><td>Percorre as partes. Nunca mexe em nada.</td></tr>
      <tr><td>Tocar num nome</td><td>Escolhe a parte. Outra vez, larga-a; num grupo, abre-o. Duas vezes seguidas, muda o nome.</td></tr>
      <tr><td>Puxar um nome para dentro do palco</td><td>Puxa a corda: o que está unido gira na junta; o que está solto move-se.</td></tr>
      <tr><td>Botões junto do nome</td><td>Girar, mover e, no Desenho, mudar o tamanho: puxe-os também para dentro do palco.</td></tr>
      <tr><td>Pega <b>⠿</b> da régua</td><td>Arraste-a para encostar a régua em cima, em baixo, ou largá-la solta num ponto do palco. Um toque passa para o outro lado.</td></tr>
      <tr><td>Botão <b>…</b></td><td>Troca a régua por <b>Cards soltos</b>, um por parte à volta do desenho. A pega <b>⠿</b> de cada card muda-o de lugar e o editor guarda o sítio; dois toques, ou «Repor o lugar dos cards», voltam ao automático. Aí escolhe-se que cards aparecem (<b>Próximos</b>, <b>Todos</b>, <b>Escolhida</b>) e que setas se veem.</td></tr>
      <tr><td>Com <b>Ajustar articulações</b></td><td>A corda aponta para a junta e move-a.</td></tr>
    </tbody></table>
    <p>Enquanto se arrasta uma peça, cards, alças e barras saem da frente. Nada disto entra na reprodução, na vista da câmara ou nas exportações.</p>
  </> },
  { id: 'ferr', title: '2. Ferramentas de desenho', body: <>
    <p><b>Cantos de extensão:</b> ao acabar uma forma, com a Caneta, o Pincel ou outra ferramenta de desenho ainda ativa, os quatro pontos à volta esticam as linhas. O canto oposto fica preso e a espessura do traço não muda. Numa linha aberta, <b>⊕</b> em cada ponta continua o caminho com a mesma cor. Tocar fora dos pontos continua a desenhar.</p>
    <table><tbody>
      <tr><td><b>Seleção (V)</b>, caixa, laço</td><td>Move, escala (alças), gira (alça superior). Shift = adicionar/proporcional. Seleção profunda no modo Rigging.</td></tr>
      <tr><td><b>Retângulo, Elipse, Polígono, Estrela, Linha</b></td><td>Arraste; toque simples cria com tamanho por omissão. As propriedades (lados, pontas, cantos) são animáveis.</td></tr>
      <tr><td><b>Caneta (P)</b></td><td>Toque para posicionar um nó; arraste logo no toque para ajustar a posição, ou mantenha premido e depois arraste para criar alças. Com o rato, arrastar cria alças. Toque perto do primeiro nó ou use «Fechar caminho» para fechar; «Concluir» mantém o caminho aberto.</td></tr>
      <tr><td><b>Pincel / Tinta</b></td><td>Traço livre simplificado em nós Bézier editáveis. Tinta usa pressão (se a caneta a fornecer) e largura variável.</td></tr>
      <tr><td><b>Nós (N)</b></td><td>Toque perto de um nó ou alça e arraste. Toque perto de um segmento para realçá-lo e use «Adicionar nó», «Criar dobra» ou toque de novo para inserir o nó. Tipos canto/suave/simétrico; remover, fechar/abrir, dividir, unir, simplificar e inverter.</td></tr>
      <tr><td><b>Texto (T)</b></td><td>Texto vetorial editável, em caminho, com espaçamento e «revelar» animáveis.</td></tr>
      <tr><td><b>Conta-gotas (I)</b></td><td>Recolhe a cor e aplica à seleção.</td></tr>
    </tbody></table>
    <p><b>Preenchimentos</b>: cor, gradiente linear/radial (2–3 cores), padrões (pontos, riscas, grelha, xadrez) e texturas de imagem. <b>Contornos</b>: espessura, pontas, junções, tracejado, 2.º contorno e largura variável. <b>Efeitos</b>: sombra, desfoque, brilho e distorção (animáveis). <b>Operações</b>: união, diferença, interseção, exclusão (as fontes ficam ocultas — não destrutivo), alinhar/distribuir, agrupar, espelhar, simetria.</p>
    <p><b>Cor sem cobrir a arte:</b> o painel abre ao lado do palco no computador. No telemóvel, use as setas do cabeçalho para trocar de borda, recolher ou expandir. «A» é o alfa de cada cor: 0% conserva a cor e a geometria, enquanto «Nenhum» desliga a pintura. Paletas reúne cores recentes, guardadas no projeto e encontradas na arte.</p>
    <p><b>Partes e camadas:</b> Partes começa desligado e torna visíveis controles de movimento e escala na Seleção. Com Nós, esses controles ficam em pausa. Em Camadas, arraste uma linha: largar no meio de um grupo põe dentro, largar entre linhas muda a ordem, e puxar para a esquerda tira do grupo. No toque, mantenha a linha premida um instante ou use o puxador. «Tirar do grupo» e «Pôr em grupo» fazem o mesmo sem arrastar. O caminho no topo mostra onde está a seleção.</p>
    <p><b>Precisão</b>: grelha com snap, guias (arraste das réguas), guias inteligentes (alinha com objetos e palco), réguas, coordenadas nas propriedades.</p></> },
  { id: 'anim', title: '3. Animação', body: <>
    <p><b>Joystick:</b> em Mover ou Pivô, toque em ↔ ou ↕ para restringir o arraste a um eixo do ecrã. Toque novamente para desativar a restrição. O pivô exige um objeto. Durante a reprodução, o arraste grava no quadro em que começou. Editar um número pausa a reprodução.</p>
    <p><b>Chaves:</b> toque em ◆ para editar ou apagar. Verifique quantas propriedades estão agrupadas. Para isolar uma, expanda a camada na timeline detalhada.</p>
    <p><b>Duração da faixa:</b> na timeline detalhada, toque no nome da propriedade. Os botões 0.5×, 1.5× e 2× mudam o espaçamento entre chaves, mantendo a primeira no lugar. O editor recusa colisões e chaves fora do plano. Para repetir um gesto, use <b>Fechar ciclo com a pose inicial</b>: é acrescentada uma chave de retorno depois da última, com um quarto da duração da faixa, e o ciclo é ativado. Faça isto separadamente para cada propriedade. Use Desfazer para reverter.</p>
    <p><b>Acervo:</b> Faísca e Nino têm grupos com movimentos independentes; selecione as partes para editar as chaves. Para aplicar poses de esqueleto e movimentos como Flutuar ou Concordar e piscar, escolha uma figura humana com rigging.</p>
    <p>Qualquer propriedade numérica ou de cor pode ter keyframes: posição, escala, rotação, opacidade, cores, contorno, parâmetros de efeitos, rosto, câmara, forma (morph de caminhos), etc.</p>
    <ul><li><b>Interpolação</b>: linear, ease in/out/in-out, Bézier (editável nas Curvas), hold e mola (ciclos/amortecimento).</li><li><b>Timeline detalhada</b> (botão ⤢): faixas por propriedade, arrastar keyframes, multiseleção (botão ✓), copiar/colar/duplicar, esticar/comprimir, interpolação, marcadores, intervalo de reprodução, loop/vai-e-vem e velocidade.</li><li><b>Dope Sheet</b>: uma linha por objeto; mover um losango move todas as suas propriedades nesse quadro.</li><li><b>Editor de curvas</b>: vários canais, normalização, arrasto de pontos (quadro/valor) e alças de tangente.</li><li><b>Onion skin</b>: quantidade, opacidade, cores e intervalo (botão ▾ ao lado).</li><li><b>Movimento procedural</b>: toque no nome de uma faixa → ciclo (loop/vai-e-vem) e <b>expressões</b> como <code>v + sin(t*6)*10</code>; «Seguir caminho» com orientação.</li></ul></> },
  { id: 'rig', title: '4. Rigging e personagens', body: <>
    <p>Em <b>Elenco e movimentos</b> (menu do projeto) insira personagens com esqueleto completo (cabeça, tronco, braços, antebraços, mãos, pernas, pés; ombros, cotovelos, pulsos, ancas, joelhos, tornozelos). Em <b>Rigging</b>: crie ossos (arraste do pivô à ponta), controladores e pivôs; defina o <b>pai</b> de qualquer forma para a ligar a um osso; arraste a ponta de um osso para o rodar (FK).</p>
    <p><b>IK</b> de 2 ossos: selecione o osso inferior e um controlador → «Criar IK». <b>Deformação</b>: por chaves de forma (morph) e controladores — não há malhas (ver limitações).</p>
    <p><b>Expressões</b>: o objeto Rosto tem controladores animáveis (olhos, olhar, sobrancelhas, sorriso, boca/visema). Poses faciais reutilizáveis; <b>lip sync automática</b> a partir do áudio importado (energia + brilho do sinal → visemas) com correção manual. <b>Movimentos</b>: caminhada, corrida, repouso, salto, acenar. A caminhada leva o personagem para a frente, na direção em que está virado, com os pés apoiados no chão; para caminhar no lugar, apague a faixa X do personagem. Guarde as suas animações como presets e reutilize-as noutros projetos.</p></> },
  { id: 'cam', title: '5. Câmaras, planos e transições', body: <><p>Cada plano tem uma câmara (posição, zoom, rotação) animada independentemente. Use a ferramenta Câmara (move; canto = zoom; círculo = rotação) e o botão «vista da câmara» para pré-visualizar com transições. Movimentos por intervalo, seguimento de personagens e linguagens visuais estão em <b>Projeto → Câmera</b>; as transições, em <b>Projeto → Planos</b>, entre dois planos.</p></> },
  { id: 'aud', title: '6. Áudio', body: <><p>Várias faixas por projeto (Projeto → Som). Cada uma tem posição, corte, volume, entrada e saída suaves, repetição e lado; a primeira também aparece como onda na timeline. A reprodução é sincronizada com o relógio de áudio; o áudio entra na exportação de vídeo e é exportado separadamente em WAV na sequência PNG.</p></> },
  { id: 'exp', title: '7. Importar e exportar', body: <>
    <table><tbody>
      <tr><td><b>MP4 / WebM</b></td><td>Gravação em tempo real via MediaRecorder (se o navegador suportar H.264/VP9). O estado é verificado e comunicado.</td></tr>
      <tr><td><b>Sequência PNG</b></td><td>ZIP com <code>frames/frame_000001.png…</code>, <code>audio.wav</code>, <code>manifest.json</code> (fps, resolução, ordem, duração, sincronização), <code>converter.sh/.bat</code> e LEIA-ME.</td></tr>
      <tr><td><b>WebP animado</b></td><td>Codificação por quadro e multiplexagem própria (sem áudio).</td></tr>
      <tr><td><b>SVG animado</b></td><td>SMIL (transformações, opacidade, cores) com resumo das propriedades não animadas; alternativa: SVG estático + JSON + leitor HTML.</td></tr>
      <tr><td><b>.vanim</b></td><td>Formato nativo: JSON versionado comprimido com gzip; preserva tudo (ver formato abaixo).</td></tr>
    </tbody></table>
    <h3>Converter para MP4 externamente</h3><pre>ffmpeg -framerate 24 -i frames/frame_%06d.png -i audio.wav -c:v libx264 -pix_fmt yuv420p -crf 20 -c:a aac -shortest saida.mp4</pre>
    <h3>Formato nativo .vanim (v1)</h3><p>Ficheiro gzip (ou JSON puro) com <code>{'{ format:"VETORANIMA-PROJECT", version, project, assets, library? }'}</code>. O <code>project</code> contém <code>scenes[].shots[]</code> com <code>objects</code> (hierarquia por <code>parent</code>, <code>p</code> = propriedades animáveis, <code>d</code> = dados), <code>tracks[objeto][propriedade] = {'{k:[{f,v,i,c}], cycle, expr}'}</code>, <code>ik</code>, <code>cam</code>, <code>markers</code> e <code>trIn</code>. A versão permite migrações futuras.</p>
    <h3>Importar</h3><p>SVG (grupos, caminhos, arcos, formas, cores, gradientes, transformações, texto, imagens incorporadas; avisos para o que não é suportado) e .vanim. Para PSD/AI/PDF: exporte para SVG na aplicação de origem.</p></> },
  { id: 'save', title: '8. Guardar, recuperar, versões', body: <><p>O projeto grava um instantâneo de recuperação ~1,5 s após cada alteração e é guardado ao sair para o Gestor ou com Ctrl+S (que também cria um ponto de restauro). Em <b>Versões</b> (Gestor ou menu) restaure instantâneos não guardados e pontos de restauro, e controle o espaço ocupado. O histórico de desfazer/refazer guarda as últimas 80 operações.</p></> },
  { id: 'perf', title: '9. Modo leve e desempenho', body: <><p>Preferências → <b>Editor → Pré-visualização</b>: «Leve» desativa filtros (sombra/brilho/desfoque/distorção); «Equilibrado» só desativa a distorção. A exportação nunca é afetada.</p></> },
  { id: 'off', title: '10. Utilização offline', body: <><p>Depois do primeiro carregamento, tudo funciona sem internet: a aplicação, ícones, fontes do sistema, templates, biblioteca, documentação e episódio de demonstração são locais. <b>Atenção:</b> em modo de navegação privada ou ao limpar os dados do site no navegador, os projetos guardados perdem-se. Exporte um ficheiro <code>.vanim</code> para garantir uma cópia externa.</p></> },
  { id: 'keys', title: '11. Atalhos de teclado', body: <><table><tbody><tr><td>Espaço</td><td>Reproduzir/pausar</td></tr><tr><td>← →, Home, End</td><td>Quadro anterior/seguinte, início, fim</td></tr><tr><td>V R E L P B N T I H C</td><td>Ferramentas</td></tr><tr><td>K</td><td>Keyframe de pose na seleção</td></tr><tr><td>Ctrl+Z / Ctrl+Shift+Z</td><td>Desfazer / refazer</td></tr><tr><td>Ctrl+S</td><td>Guardar + ponto de restauro</td></tr><tr><td>Ctrl+D, Ctrl+G, Del</td><td>Duplicar, agrupar, apagar</td></tr><tr><td>Ctrl+C / Ctrl+V</td><td>Copiar/colar keyframes selecionados</td></tr><tr><td>Enter / Esc</td><td>Concluir / cancelar caneta</td></tr></tbody></table></> },
  { id: 'lim', title: '12. Estado, alternativas e limitações conhecidas', body: <>
    <h3>Substituído por alternativa</h3><ul>
      <li><b>MP4 direto</b>: depende do navegador (MediaRecorder). Se faltar → pacote PNG+WAV+manifesto+FFmpeg.</li>
      <li><b>Deformação por malha</b>: não implementada (custo em dispositivos modestos). Alternativa: morph de caminhos por chaves de forma + controladores + IK.</li>
      <li><b>SVG animado</b>: SMIL cobre transformações/opacidade/cor sólida; o resto é listado no resumo; alternativa SVG+JSON+leitor.</li>
      <li><b>Operações booleanas</b>: resultado poligonal (curvas achatadas com tolerância 0,25 px); buracos ficam como sub-contornos editáveis só no contorno principal.</li></ul>
    <h3>Ainda não implementado / limitado</h3><ul>
      <li>Gradientes livres (mesh), pinturas raster, importação direta de PSD/AI/PDF/Lottie.</li>
      <li>Exportação em lote (excluída pelo requisito) e vídeo H.264 por WebCodecs próprio.</li>
      <li>Mudar FPS/resolução depois de criar o projeto; fontes personalizadas (usam-se fontes do sistema); texto em caminho usa o caminho sem a sua transformação.</li>
      <li>O áudio é uma única faixa; a pré-visualização de áudio ao arrastar (scrub) não é reproduzida.</li>
      <li>A gravação MP4/WebM é em tempo real: dispositivos lentos omitem quadros (aviso explícito).</li></ul></> },
];
const EN_SUMMARY = [
  'New project lets you choose up to 60 fps. Templates keep their original size and frame rate. To use the library, open a project and select Compositing. Search for an item, then choose Insert or Apply.',
  'Preferences: General controls language, theme and tips. Interface adjusts sizes and labels. Editor covers preview, tools and keyframes. Touch controls rotation and the magnifier. Files controls recovery copies and automatic versions.', 
  'Vetorano is an offline-first 2D vector animation studio. Project → scenes → shots (planos). Draw with the toolbar (long-press for variants), animate with keyframes (◆ buttons or Auto-key), refine curves in the Curves editor, rig characters with bones/IK/face controllers, and export.',
  'Export: MP4/WebM (real-time MediaRecorder, only if the browser supports it), PNG sequence ZIP (+WAV, manifest.json and FFmpeg scripts — always exact), animated WebP, animated SVG (SMIL) or SVG + JSON data, native .vanim project (gzip JSON).',
  'FFmpeg: ffmpeg -framerate 24 -i frames/frame_%06d.png -i audio.wav -c:v libx264 -pix_fmt yuv420p -c:a aac -shortest out.mp4',
  'Not implemented: mesh deformation (use shape keys + IK instead), raster painting, PSD/AI/PDF import, batch export. See the Portuguese manual (section 12) for the full list of alternatives and limitations.',
];

export default function DocsModal({ onClose }: { onClose: () => void }) {
  const S = useApp(); const [tab, setTab] = useState<'manual' | 'tutorial'>('manual'); const [sec, setSec] = useState('inicio'); const cur = PT.find((x) => x.id === sec)!;
  return (
    <Modal title={t('Manual e tutorial')} onClose={onClose} wide>
      <div className="row" style={{ marginBottom: 8 }}><Seg value={tab} opts={[['manual', t('Manual')], ['tutorial', t('Tutorial interativo')]]} onChange={setTab} /></div>
      {tab === 'tutorial' ? <div className="docs"><p>{t('O tutorial interativo guia-o passo a passo no estúdio e verifica as suas ações reais (desenhar, selecionar, animar, reproduzir, inserir personagem, exportar).')}</p>
        <div className="row"><Btn pri onClick={async () => { if (!S.project) { onClose(); S.toast(t('Abra ou crie um projeto e volte a iniciar o tutorial (menu ⋯ → Tutorial).')); return; } S.setSettings({learn:true}); S.set({ tutorial: 0, dialog: null }); }}>{t('Iniciar tutorial')}</Btn><label className="row lbl"><input type="checkbox" checked={S.settings.learn} onChange={(e) => S.setSettings({ learn: e.target.checked })} />{t('Modo de aprendizagem (dicas)')}</label></div>
        <p>{t('Projetos de exemplo editáveis estão em Templates.')}</p></div>
        : S.settings.lang === 'en' ? <div className="docs">{EN_SUMMARY.map((x, i) => <p key={i}>{x}</p>)}<hr /><p><i>Full manual (Portuguese):</i></p><div>{PT.map((s) => <div key={s.id}><h2>{s.title}</h2>{s.body}</div>)}</div></div>
          : <><select className="inp docs-mobile-topic" aria-label={t('Tópico do manual')} value={sec} onChange={e => setSec(e.target.value)}>{PT.map(s => <option key={s.id} value={s.id}>{s.title}</option>)}</select><div className="row" style={{ alignItems: 'flex-start' }}>
            <div style={{ width: 170, flex: 'none', display: 'grid', gap: 3 }} className="docs-nav">{PT.map((s) => <button key={s.id} className={`btn sm ${sec === s.id ? 'pri' : ''}`} style={{ justifyContent: 'flex-start', whiteSpace: 'normal', height: 'auto', padding: '5px 8px', textAlign: 'left' }} onClick={() => setSec(s.id)}>{s.title}</button>)}</div>
            <div className="docs sel-text" style={{ flex: 1, minWidth: 0 }}><h2 style={{ marginTop: 0 }}>{cur.title}</h2>{cur.body}</div></div></>}
    </Modal>
  );
}
