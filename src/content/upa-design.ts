import type { Obj, Shot } from '../core/types';
import { art, GOLD, INK, LAKE, PAPER, PLUM, RUST } from './upa';

export function bouncingBall(sh:Shot) {
  const a=art(sh.objects,sh.tracks),{g,disk,path,stroke,rect,key}=a;
  sh.name='Bola saltitante';sh.bg='#f6e9cb';sh.dur=96;
  const bg=g('Estúdio / referência de altura');
  rect('Piso',640,637,1280,166,'#dfc9a0',bg);
  stroke('Linha de contato','M78 554H1202',INK,3,bg);
  const height=g('Marcações da queda',113,0,bg);
  stroke('Régua gráfica','M0 183V553m0-334h27m-27 80h15m-15 80h27m-27 80h15',LAKE,3,height);
  const shadow=disk('Sombra de contato',269,559,72,9,'#696556',bg,{opacity:.2});
  const ball=g('Bola / pivô no contato',269,223);
  const face=g('Superfície da bola',0,-52,ball);
  disk('Disco coral',0,0,52,52,RUST,face);
  path('Marca pintada','M-46-22Q-10-36 35-35l9 12q-55 4-87 21Z','#f0bd73',face);
  disk('Pequena marca',28,15,7,5,'#8b4440',face,{rotation:-24});
  const impact=[17,38,54,65,73], floor=554;
  const X:[[number,number],...[number,number][]]=[[0,269],[17,440],[38,658],[54,785],[65,858],[73,911],[82,955],[90,968],[95,971]];
  key(ball,'x',X.map(([f,x])=>[f,x,f<73?'linear':'easeOut']));key(shadow,'x',X.map(([f,x])=>[f,x,f<73?'linear':'easeOut']));
  key(ball,'y',[[0,223,'easeIn'],[17,floor,'hold'],[18,floor,'easeOut'],[27,365,'easeIn'],[38,floor,'hold'],[39,floor,'easeOut'],[46,454,'easeIn'],[54,floor,'hold'],[55,floor,'easeOut'],[60,507,'easeIn'],[65,floor,'easeOut'],[69,535,'easeIn'],[73,floor],[95,floor]]);
  key(ball,'scaleX',[[0,1],[14,.86],[16,.75],[17,1.44],[18,1.35],[20,.87],[27,1],[37,.84],[38,1.3],[39,1.23],[42,.92],[46,1],[53,.92],[54,1.19],[55,1.17],[57,.95],[60,1],[64,.96],[65,1.12],[69,1],[73,1.055],[77,.981],[82,1.007],[92,1]]);
  key(ball,'scaleY',[[0,1],[14,1.2],[16,1.32],[17,.56],[18,.63],[20,1.19],[27,1],[37,1.18],[38,.69],[39,.78],[42,1.1],[46,1],[53,1.08],[54,.81],[55,.83],[57,1.04],[60,1],[64,1.04],[65,.88],[69,1],[73,.943],[77,1.014],[82,.994],[92,1]]);
  key(face,'rotation',[[0,-27,'linear'],[20,41,'linear'],[40,132,'linear'],[65,262,'linear'],[73,309,'easeOut'],[90,393],[95,391]]);
  const size=impact.flatMap((f,i)=>[[f-3,.86+i*.028],[f,1.24-i*.045],[f+2,1-i*.013]] as [number,number][]);
  key(shadow,'scaleX',[[0,.55],...size,[95,.98]]);
  key(shadow,'opacity',[[0,.12],...impact.flatMap(f=>[[f-3,.24],[f,.55],[f+2,.29]] as [number,number][]),[95,.32]]);
  for (const [i,f] of impact.slice(0,3).entries()) {
    const x=[440,658,785][i],r=g('Acento de impacto '+(i+1),x,549);
    const rays=stroke('Traços de impacto','M-86 5l-17-7m31-4-12-17m161 13 16-14m-11 24 23-5',RUST,3+i*.12,r);rays.p.opacity=0;
    key(rays,'opacity',[[0,0,'hold'],[f,.9],[f+3,0]]);key(r,'scaleX',[[0,.78,'hold'],[f,.8],[f+4,1.19]]);
  }
  impact.forEach((f,i)=>sh.markers.push({f,name:`Impacto ${i+1}`}));sh.markers.push({f:85,name:'Assentamento'});
}

export function socialCut(sh:Shot) {
  sh.name='Estúdio em movimento';sh.bg='#e4e4b1';sh.dur=150;
  const a=art(sh.objects,sh.tracks),{g,path,rect,disk,stroke,text,key,wave}=a;
  const bg=g('Base editorial 9:16');
  rect('Folha',360,640,720,1280,'#e4e4b1',bg);
  stroke('Guias editoriais','M56 143H664M56 1044H664',INK,2,bg);
  rect('Sinal de edição',62,97,12,12,INK,bg);
  text('Série','ESTÚDIO / EM FOCO',83,105,19,INK,bg,{bold:true});
  text('Edição','01 / 03',664,105,19,INK,bg,{anchor:'end'});
  const headline=g('Título e chamada');
  text('Título / linha 1','Formas em',52,254,88,INK,headline,{bold:true});
  text('Título / linha 2','movimento.',52,349,91,INK,headline,{bold:true});
  const plate=g('Ilustração modular',360,700);
  path('Chapa escura','M-302-243L297-248 305 256-291 277Z','#284846',plate);
  stroke('Eixo da composição','M-257 213L257-191M-231-179h440M-231 173h440','#72907a',2.5,plate,{opacity:.8});
  const orbit=g('Disco com recorte',-14,-8,plate);
  disk('Disco lima',0,0,171,171,'#d7dd78',orbit);
  path('Sombra geométrica','M0-171A171 171 0 0 1 0 171L0-171Z','#ecb65a',orbit);
  const ribbon=g('Oblíqua em movimento',0,7,plate);
  path('Fita lilás','M-222-95L224-35 234 47-191 27Z','#a48caf',ribbon);
  path('Dobra coral','M-299 91L46-195 132-140-233 168Z','#db805f',ribbon);
  path('Marca branca','M109 58L218 33 193 126Z','#f5ecbb',ribbon);
  const star=g('Sinal de foco',-187,-162,plate);
  path('Asterisco','M0-30L7-8 29 0 7 7 0 30-7 7-29 0-7-8Z','#f5ecbb',star);
  for(const [x,y] of [[-259,228],[246,-198],[-243,198],[212,-198]])disk('Ponto gráfico',x,y,4,4,'#bdcb9c',plate);
  const footer=g('Rodapé e assinatura');
  text('Subtítulo','Experimentos em animação 2D',55,1104,27,INK,footer,{bold:true});
  text('Complemento','Volume 01  /  Cor, ritmo e contraste',55,1149,19,INK,footer);
  stroke('Seta de avanço','M616 1102h50m-21-19 21 19-21 19',INK,3,footer);
  text('Crédito','SEU ESTÚDIO',56,1205,17,INK,footer,{bold:true});
  text('Formato','9:16',663,1205,17,INK,footer,{anchor:'end'});
  key(headline,'y',[[0,58,'easeOut'],[20,0],[132,0,'easeIn'],[149,-20]]);key(headline,'opacity',[[0,0,'easeOut'],[13,1],[137,1],[149,.22]]);
  key(plate,'y',[[0,745,'easeOut'],[26,700],[131,700],[149,730]]);key(plate,'opacity',[[0,.4],[16,1],[139,1],[149,.37]]);
  key(footer,'opacity',[[0,0,'hold'],[25,0],[43,1],[144,1]]);
  key(orbit,'rotation',[[0,-92,'easeOut'],[42,23],[83,90],[127,174],[149,229]]);
  wave(ribbon,'rotation',126,-13,11,-13);wave(star,'rotation',72,0,90,180);
  sh.markers.push({f:0,name:'Entrada do título'},{f:42,name:'Assinatura'},{f:135,name:'Encerramento'});
}

export function explainerCut(sh:Shot) {
  sh.name='Do traço ao quadro';sh.bg='#f0e3c2';sh.dur=168;
  const a=art(sh.objects,sh.tracks),{g,path,rect,disk,stroke,text,key}=a;
  const base=g('Sistema editorial');
  rect('Bloco de título',640,130,1280,260,'#284646',base);
  text('Série','GUIA VISUAL  /  01',74,65,17,'#a7c4a8',base,{bold:true});
  text('Título','Do traço ao quadro',68,157,81,'#f8edce',base,{bold:true});
  text('Introdução','Três passos para criar uma animação vetorial.',74,214,25,'#d7dbb5',base);
  stroke('Regra superior','M74 298H1206',INK,2,base);
  stroke('Regra inferior','M74 648H1206',INK,2,base);
  text('Notas de rodapé','VETOR /  FERRAMENTAS E PROCESSO',74,687,15,INK,base,{bold:true});
  text('Índice','01 / 03',1207,687,15,INK,base,{anchor:'end'});

  for(const [i,name] of ['Desenhar','Animar','Publicar'].entries()){
    const left=74+i*394, panel=g('Etapa '+(i+1)+' / '+name,left,0);
    const color=[RUST,LAKE,PLUM][i];
    text('Passo','0'+(i+1),0,353,34,color,panel,{bold:true});
    text('Título da etapa',name,0,551,36,INK,panel,{bold:true});
    text('Instrução',['Edite as formas e os nós.','Dê ritmo com quadros-chave.','Exporte no formato certo.'][i],0,598,20,INK,panel);
    if(i<2)stroke('Divisor','M350 318v300','#b2aa8c',1.6,panel);
    const icon=g('Ilustração da etapa',133,449,panel);
    if(i===0){
      path('Fundo ocre','M-123 51L-109-55 106-60 110 56Z',GOLD,icon);
      stroke('Curva Bézier','M-81 28C-19-10-72-74 12-33 55-10 70-13 91-44',INK,5,icon);
      stroke('Tangentes','M-35-53L49-20',INK,2,icon);
      for(const [x,y] of [[-81,28],[12,-33],[91,-44],[-35,-53],[49,-20]])rect('Nó gráfico',x,y,12,12,PAPER,icon,{stroke:INK,strokeWidth:2,rotation:9});
    }else if(i===1){
      path('Fundo jade','M-120-46L112-60 116 55-132 60Z','#8eac95',icon);
      stroke('Trajetória','M-90 30Q-21-81 30-18L82 28',INK,3,icon);
      for(const [j,[x,y]] of [[-89,29],[-12,-24],[78,25]].entries())rect('Quadro-chave',x,y,24,24,j===1?GOLD:PAPER,icon,{rotation:45,stroke:INK,strokeWidth:2});
      const accent=disk('Ponto animado',-89,29,7,7,RUST,icon);
      key(accent,'x',[[54,-89],[78,-12],[105,78]]);key(accent,'y',[[54,29,'easeOut'],[78,-24,'easeIn'],[105,25]]);
    }else{
      path('Fundo lavanda','M-121-39L113-62 111 54-111 57Z','#a990aa',icon);
      rect('Janela de saída',-11,4,133,77,PAPER,icon,{rotation:-8});
      path('Imagem da saída','M-65 37L-33-10-9 6 18-27 57 19 59 35Z',PLUM,icon);
      stroke('Seta de saída','M44-33l52-26m-24 1 24-1-11 22',INK,5,icon);
    }
    const q=16+i*30;
    key(panel,'opacity',[[0,0,'hold'],[q,0,'easeOut'],[q+17,1]]);key(panel,'y',[[0,32,'hold'],[q,32,'easeOut'],[q+22,0]]);
    key(icon,'rotation',[[q,-9,'easeOut'],[q+17,4],[q+32,0]]);
    sh.markers.push({f:q,name});
  }
}

export function refineLibraryRig(objects:Obj[]) {
  for(const o of objects){
    if (o.type==='face') {o.d.faceStyle='upa';o.d.ink=INK;continue;}
    if (o.type==='bone'||o.type==='group'||o.type==='ctrl')continue;
    o.p.strokeWidth=0;
    if (/\(forma\)/.test(o.name)&&o.type==='rect') {
      const w=o.p.w/2,h=o.p.h/2;
      const d=`M${-w*.86} ${-h}L${w} ${-h*.94} ${w*.62} ${h*.92} ${-w*.65} ${h}Z`;
      const shapes:Obj[]=[],tmp=art(shapes,{});
      const geom=tmp.path('Recorte',d,String(o.p.fill));o.type='path';o.d.path=geom.d.path;
    }
    if (/Crânio|Cabeça/.test(o.name)) {o.p.skewX=-8;o.p.scaleX=1.1;}
    if (/Sapato/.test(o.name)&&o.type==='rect') {o.p.r=3;o.p.skewX=-14;}
  }
}