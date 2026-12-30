import type { InterpT, LibItem, Obj, Shot, TrackMap } from '../core/types';
import { newObj } from '../engine/scene';
import { parsePathD } from '../io/svgimport';

export const INK='#25393b', OLIVE='#637766', PAPER='#f9ebcc', RUST='#c64d37', GOLD='#edb24f', LAKE='#3d7879', PLUM='#57466a';
type XY=[number,number];
type Keys=([number, number]|[number, number, InterpT])[];

export function art(objects:Obj[], tracks:TrackMap) {
  const add=(type:Obj['type'],name:string,p={},d={},parent?:Obj)=>{
    const o=newObj(type,name,{strokeWidth:0,...p},d,parent?.id??null);objects.push(o);return o;
  };
  const g=(name:string,x=0,y=0,parent?:Obj)=>add('group',name,{x,y},{},parent);
  const path=(name:string,d:string,fill:string,parent?:Obj,p={})=>{
    const pieces=parsePathD(d);if(!pieces.length)throw new Error(name);
    return add('path',name,{fill,...p},{path:pieces[0],...(pieces.length>1?{sub:pieces.slice(1)}:{}),paint:{k:fill==='none'?'none':'solid'}},parent);
  };
  const stroke=(name:string,d:string,color:string,w:number,parent?:Obj,p={})=>path(name,d,'none',parent,{stroke:color,strokeWidth:w,...p});
  const disk=(name:string,x:number,y:number,rx:number,ry:number,fill:string,parent?:Obj,p={})=>add('ellipse',name,{x,y,rx,ry,fill,...p},{},parent);
  const rect=(name:string,x:number,y:number,w:number,h:number,fill:string,parent?:Obj,p={})=>add('rect',name,{x,y,w,h,fill,...p},{},parent);
  const text=(name:string,value:string,x:number,y:number,fontSize:number,fill:string,parent?:Obj,opts:{bold?:boolean;anchor?:'start'|'middle'|'end'}={})=>add('text',name,{x,y,fontSize,fill},{text:{text:value,font:'sans',bold:opts.bold??false,anchor:opts.anchor??'start',onPath:''}},parent);
  const key=(o:Obj,prop:string,values:Keys,loop=false)=>{
    (tracks[o.id]??={})[prop]={k:values.map(([f,v,i='easeInOut'])=>({f,v,i})),...(loop?{cycle:'loop'}:{})};
  };
  const wave=(o:Obj,prop:string,frames:number,...values:number[])=>key(o,prop,values.map((v,i)=>[Math.round(i*frames/(values.length-1)),v]),true);
  return {add,g,path,stroke,disk,rect,text,key,wave};
}
type Art=ReturnType<typeof art>;
const mark=(a:Art,sh:Shot,f:number,name:string)=>{sh.markers.push({f,name});void a;};
const place=(o:Obj,x:number,y:number,s=1)=>Object.assign(o.p,{x,y,scaleX:s,scaleY:s});
const spark=(a:Art,x:number,y:number,s:number,c:string,parent?:Obj)=>a.path('Asterisco','M0-21L5-6 21 0 5 5 0 21-5 5-21 0-5-6Z',c,parent,{x,y,scaleX:s,scaleY:s});

export function foxCutout(a:Art) {
  const {g,path,disk,stroke}=a,root=g('Faísca / raposa');
  const tail=g('Cauda articulada',-89,13,root);
  path('Cauda / silhueta','M9 21C-38 52-109 34-147-3L-197-54C-134-79-98-56-60-18Q-23 10 9-5Z',RUST,tail);
  path('Ponta de marfim','M-197-54Q-161-69-127-58L-144-49-128-40-143-33-122-27Q-155-22-174-33Z',PAPER,tail);
  path('Plano de sombra','M-162-19Q-77 14-52 3L9 9 9 21Q-78 62-162-19Z','#ab4638',tail);
  const leg=(name:string,x:number,y:number,front:boolean,distant:boolean)=>{
    const upper=g(name,x,y,root);
    path('Coxa',front?'M-15-6L19-9 13 40-10 43Z':'M-31-9Q-1-25 28-1L17 47-20 42Z',distant?'#9f4f44':front?'#df7445':RUST,upper);
    const lower=g('Canela e pata',front?2:-6,38,upper);
    path('Canela','M-13-6L12-6 6 32-11 35Z',distant?'#9f4f44':'#cf603b',lower);
    path('Pata','M-12 24L6 25Q35 28 33 37L-15 37Z',INK,lower);
    return {upper,lower};
  };
  const backFar=leg('Traseira / distante',-61,20,false,true),frontFar=leg('Dianteira / distante',52,17,true,true);
  const body=g('Tronco',0,0,root);
  path('Silhueta do corpo','M-112 5C-112-38-52-48 14-30Q55-29 86-63L116-12Q96 42 18 48L-68 44Q-116 39-112 5Z','#dc6339',body);
  path('Ventre','M-98 22Q-44 43 34 29L81-12 105-16Q100 29 64 39 7 58-68 44Z','#bf5038',body);
  path('Peito','M66-39L93-57 109-17 89 26 49 41 61 22 50 25 69 3 61 8Z',PAPER,body);
  const back=leg('Traseira / frente',-63,16,false,false),front=leg('Dianteira / frente',65,15,true,false);
  const head=g('Cabeça articulada',74,-35,root),ear=g('Orelha próxima',-25,-34,head);
  path('Orelha distante','M15-28L56-85 50-19Z','#a34536',head);
  path('Orelha externa','M-7 21L-22-60Q9-46 34 10Z','#cf5b38',ear);
  path('Orelha interna','M-7-35L20 5-2 9Z','#eb9b67',ear);
  path('Cabeça / cunha','M-49 8L-31-33Q-6-61 33-40L62-16 111-6 74 27Q36 48-13 32Z','#e77a43',head);
  path('Bochecha e focinho','M-39 13Q-4 21 25-1L46-14 61-4 111-6 74 27Q23 53-22 28Z',PAPER,head);
  path('Nariz','M92-10L114-9 105 4 96 4Z',INK,head);
  const eye=g('Olho / piscar',40,-21,head);
  disk('Olho',0,0,6,8,INK,eye,{rotation:-18});
  const brow=stroke('Sobrancelha','M30-35q10-7 19-1',INK,3,head);
  stroke('Sorriso','M70 12q12 6 22-5',INK,2.3,head);
  const scarf=g('Lenço',58,-17,root);
  path('Fita','M12 1Q-21 3-50-19L-44-6-64 0Q-22 22 19 12Z',PLUM,scarf);
  path('Nó','M-2-3Q14-12 20 0L16 16-5 12Z','#86719a',scarf);
  return {root,body,tail,head,ear,eye,brow,scarf,back,front,backFar,frontFar};
}

export function foxJump(sh:Shot) {
  const a=art(sh.objects,sh.tracks),{g,path,disk,stroke,key}=a;
  sh.name='O salto';sh.bg='#f5e5be';sh.dur=96;
  const hills=g('Pradaria / recortes');
  disk('Sol de papel',924,222,170,161,'#edbd60',hills,{rotation:-12});
  path('Colina de argila','M0 464Q278 387 594 471 913 425 1280 444V720H0Z','#c6aa78',hills);
  path('Colina de sálvia','M0 489Q191 421 465 482 662 527 837 465 1062 416 1280 494V720H0Z','#a3a078',hills);
  path('Solo / plano de ação','M0 572L258 565 700 573 1280 556V720H0Z','#6f825f',hills);
  path('Margem escura','M0 694Q455 648 731 688L1280 657V720H0Z','#526e5c',hills);
  stroke('Estrias da colina','M90 519l124-14m813-13 141 13M814 530l87-10','#77886a',5,hills);
  const obstacle=g('Pedra e capim',632,564);
  path('Pedra','M-86 2L-59-28-4-41 47-30 80 6Z','#71846e',obstacle);
  path('Face da pedra','M-59-28L-4-41 29-24-34-12-86 2Z','#9d9b79',obstacle);
  for(const [x,y,z] of [[99,596,.8],[542,588,.52],[1145,580,1],[1211,649,1.1],[188,659,.76]])path('Capim','M-21 0L-28-31-10-18-13-51 5-22 22-37 17-13 34-19 19 2Z','#354f4e',undefined,{x,y,scaleX:z,scaleY:z});
  const shadow=disk('Sombra / peso',348,566,124,11,'#354f4e',undefined,{opacity:.45});
  const fox=foxCutout(a);place(fox.root,348,470,1.17);
  const {root,body,head,tail,ear,eye,brow,scarf}=fox;
  const X:Keys=[[0,348],[17,329],[22,331,'easeIn'],[27,421,'linear'],[41,663,'linear'],[55,843,'easeOut'],[60,908],[65,943],[78,941],[95,941]];
  key(root,'x',X);key(shadow,'x',X);
  key(root,'y',[[0,470],[12,471],[21,504,'easeIn'],[25,463,'easeOut'],[41,282,'easeIn'],[57,464,'easeOut'],[62,502,'easeOut'],[68,461],[76,470],[95,470]]);
  key(root,'rotation',[[0,0],[12,4],[21,10],[26,-21],[41,-5],[56,18],[62,8],[71,-4],[83,0]]);
  key(root,'scaleX',[[0,1.17],[20,1.25],[26,1.31],[33,1.14],[51,1.24],[61,1.30],[69,1.12],[81,1.17]]);
  key(root,'scaleY',[[0,1.17],[20,.91],[26,1.20],[40,1.12],[53,1.20],[61,.84],[67,1.18],[81,1.17]]);
  key(body,'x',[[0,0],[21,-9],[29,8],[50,3],[62,11],[76,0]]);
  key(head,'rotation',[[0,-7],[8,1],[18,-6],[23,-16],[35,9],[55,-10],[62,22],[70,-11],[77,1],[84,-4],[95,1]]);
  key(ear,'rotation',[[0,-4],[21,13],[28,-21],[44,-4],[57,7],[64,18],[70,-13],[83,0]]);
  key(scarf,'rotation',[[0,8],[21,5],[27,32],[38,21],[50,-5],[59,29],[65,-15],[73,9],[95,8]]);
  key(tail,'rotation',[[0,12],[12,2],[21,-21],[27,-4],[42,20],[50,12],[59,-28],[65,-36],[72,5],[80,17],[89,8],[95,11]]);
  key(eye,'scaleY',[[0,1],[11,1],[13,.12],[16,1],[56,1],[61,.11],[65,1],[85,1],[87,.1],[90,1]]);
  key(brow,'y',[[0,0],[17,-4],[22,-8],[48,0],[63,3],[78,-1]]);
  for(const [i,part] of [fox.front,fox.back,fox.frontFar,fox.backFar].entries()){
    const forward=i%2===0,s=i<2?1:.8,delay=i<2?0:2;
    key(part.upper,'rotation',[[0,(i-1)*9],[20,forward?28:-66],[26,forward?-69:42],[37+delay,forward?-87:-50],[51,forward?-43:48],[58,forward?-11:31],[62,forward?34:-45],[73,(i-1)*9]]);
    key(part.lower,'rotation',[[0,0],[20,(forward? -46:80)*s],[28,(forward? -5:-38)*s],[38+delay,(forward?80:-34)*s],[50,(forward?16:49)*s],[60,(forward?-32:15)*s],[66,(forward? -40:60)*s],[76,0]]);
  }
  key(shadow,'scaleX',[[0,1],[22,.94],[42,.52],[60,1.12],[76,1]]);key(shadow,'opacity',[[0,.45],[22,.5],[42,.14],[60,.52],[76,.45]]);
  for(const [i,[x,y]] of ([[866,549],[901,572],[958,559],[980,546],[835,559]] as XY[]).entries()){
    const dust=disk('Poeira de aterrissagem',x,y,10+i%3*5,4+i%2*3,PAPER,undefined,{opacity:0});
    key(dust,'opacity',[[0,0,'hold'],[59+(i%2),.94],[66,.62],[74+i,0]]);key(dust,'x',[[0,x,'hold'],[60,x,'easeOut'],[76,x+(i-2)*26]]);key(dust,'y',[[0,y,'hold'],[60,y,'easeOut'],[76,y-27-i*2]]);
  }
  [[10,'Preparação'],[21,'Compressão'],[26,'Impulso'],[41,'Ápice'],[58,'Contato'],[63,'Aterrissagem'],[80,'Recuperação']].forEach(([f,n])=>mark(a,sh,+f,String(n)));
}

function cutout(a:Art,i:number) {
  const {g,path,disk,rect,stroke,key,wave}=a;
  const root=g(['Balão de recortes','Nino, o gato','Foguete Aurora','Veleiro','Nuvem de papel','Planeta com anéis','Pinheiro de recorte','Gaivota','Estrela de luz'][i]);
  if(i===0){
    const silk=g('Envelope listrado',0,-23,root);
    path('Silhueta','M-29 126C-52 73-145 33-141-58S-70-184 8-177C94-189 151-120 142-53S54 80 27 126Z',RUST,silk);
    path('Gomo ocre','M6-177C-108-172-129-69-88 8  -62 61-40 96-25 125L-5 126C-42 24-67-124 6-177Z','#ecac53',silk);
    path('Gomo marfim','M8-177Q-51-147-39-51-34 31-5 126H10C53 34 85-110 8-177Z',PAPER,silk);
    path('Gomo rosa','M8-177Q120-173 114-59 112 37 17 126H10C46 39 69-91 8-177Z','#df855f',silk);
    rect('Coroa escura',0,127,60,12,INK,silk,{rotation:-3});
    const basket=g('Cesta / pêndulo',0,107,root);
    stroke('Cabos','M-21 0l-27 67M22 0l28 67',INK,4,basket);
    const pilot=g('Piloto',-7,56,basket);
    disk('Cabeça',0,0,20,23,'#b77550',pilot);path('Boina','M-22-7Q-28-29 9-30L27-22 26-10Z',PLUM,pilot);
    stroke('Perfil','M4-5l12 8-7 4',INK,2.8,pilot);disk('Olho',6,-9,2.7,3.4,INK,pilot);
    const pennant=path('Cachecol','M0-1Q-29-8-67 3l11 9-15 7q43-15 71-7Z','#f3c455',basket,{x:-19,y:69});
    path('Cesto','M-57 59L58 55 44 117-43 112Z','#93634c',basket);path('Painel do cesto','M-57 59L58 55 53 75-52 81Z',INK,basket);
    stroke('Trama','M-35 93l66-6M-27 103l46-3','#d39969',3,basket);
    wave(silk,'scaleX',96,1,.968,1);wave(basket,'rotation',80,8,-8,8);wave(pilot,'rotation',104,-5,12,-5);wave(pennant,'rotation',21,-15,16,-15);
  }else if(i===1){
    const tail=g('Cauda de Nino',-82,35,root);
    stroke('Cauda','M0 0C-75 22-172 17-162-60q9-49 46-20',INK,24,tail);wave(tail,'rotation',52,8,-13,8);
    path('Silhueta agachada','M-146 36Q-159-21-90-48 2-70 73-11L134 65Q5 105-122 79Z',INK,root);
    path('Peito','M26 23L108-1 128 63Q89 86 42 75Z','#4a6963',root);
    disk('Pata traseira',-94,70,62,29,'#294848',root,{rotation:-8});
    const head=g('Cabeça de Nino',41,-37,root);
    path('Orelha esquerda','M-97-1L-101-139-13-42Z',INK,head);path('Orelha direita','M26-58L106-115 112 7Z',INK,head);
    path('Interior esquerdo','M-91-112L-48-63-89-49Z','#ce786a',head);path('Interior direito','M92-93L55-56 97-41Z','#ce786a',head);
    path('Cabeça em cunha','M-110-17Q-90-79-7-71 84-76 125-24 134 51 49 68-60 79-110 32Z',INK,head);
    for(const [j,x,y] of [[0,-48,-8],[1,57,-14]]){
      const eye=g(j?'Olho direito':'Olho esquerdo',x,y,head);
      disk('Íris',0,0,j?32:38,j?31:37,'#f4cf68',eye,{rotation:-18});
      const pupil=g('Pupila móvel',9,0,eye);
      disk('Pupila',8,0,j?6:8,j?21:25,INK,pupil,{rotation:-8});
      key(eye,'scaleY',[[0,1],[23,1],[25,.1],[28,1],[81,1],[84,.08],[88,1],[96,1]],true);
      key(pupil,'x',[[0,0],[22,9],[55,-12],[66,9],[96,0]],true);
    }
    path('Nariz rosa','M-14 22L29 17 14 37Z','#ec9e91',head);
    stroke('Sorriso','M13 35q4 20 25 10M13 35q-5 19-21 12',PAPER,3,head);
    for (const side of [-1,1])stroke('Bigodes',`M${side*70} 24l${side*76} -9m${-side*70} 16  ${side*62} 16`,PAPER,2.7,head);
    const paw=g('Pata que alcança',76,63,root);
    path('Braço longo','M-24-17Q16-42 92-23 134-25 145-11L143 8Q49 29-25 22Z','#355351',paw);
    stroke('Sulcos da pata','M121-8v13m11-14-1 12','#77907a',2.6,paw);
    key(paw,'scaleX',[[0,.64],[30,.69],[46,1.22],[51,1.26],[64,.72],[84,.64],[96,.64]],true);
    key(paw,'rotation',[[0,8],[32,-4],[48,-12],[56,10],[64,19],[80,8]],true);
    key(head,'rotation',[[0,-10],[23,3],[41,-13],[51,6],[70,-6],[96,-10]],true);
  }else if(i===2){
    const fire=g('Chama animada',0,99,root);
    path('Chama exterior','M-40-3Q-33 25-37 54L-17 40-3 142 19 48 37 73Q38 28 43-3Z','#e88949',fire);
    path('Chama interior','M-23-1L1 91 22-1Z','#f5ce65',fire);wave(fire,'scaleY',11,.82,1.17,.82);
    path('Aleta de fuga','M44-12Q104 31 103 95L51 74 26 53Z','#85968b',root);
    path('Fuselagem','M-51 80Q-56-10-35-99L13-168Q52-127 63-69 78 5 45 100Z','#edddad',root);
    path('Faixa lateral','M13-168Q74-102 67-7L33-23 16-116Z','#ddb771',root);
    path('Nariz laranja','M-35-98L13-168Q47-130 58-97L24-110Z',RUST,root);
    path('Aleta de proa','M-42-22Q-92 14-109 96L-28 66-15 35Z',RUST,root);
    path('Motor','M-51 80L45 86 39 109-44 111Z',INK,root);
    const glass=g('Escotilha',6,-46,root);
    disk('Aro',0,0,39,43,INK,glass,{rotation:-13});disk('Vidro',0,0,29,34,'#75aaa1',glass,{rotation:-13});
    path('Astronauta','M-21 16Q-15-18 10-14 23-5 23 15 2 41-21 16Z',PLUM,glass);
    disk('Viseira',7,-4,14,10,PAPER,glass,{rotation:12});stroke('Reflexo','M-15-19l22-10','#d6e3bf',3,glass);
    stroke('Marca na cabine','M-34 51l48 3',RUST,5,root);
  }else if(i===3){
    const sail=g('Velas e bandeirola',-23,5,root);
    stroke('Mastro','M0 29L21-222',INK,7,sail);
    path('Vela maior','M14-208Q-13-105-118-14L-8 3Z',PAPER,sail);
    path('Sombra na vela','M14-208Q-13-105-118-14L-57-4Q-17-79 14-208Z','#daba80',sail);
    path('Vela de proa','M24-172Q71-68 146-11L8-7Z','#e8b356',sail);
    path('Recorte vermelho','M24-172L59-103 81-80 13-86Z',RUST,sail);
    const pennant=path('Bandeira','M0 0L82 4 43 16 57 28 0 20Z',RUST,sail,{x:20,y:-226});wave(pennant,'scaleY',18,1,.6,1);
    wave(sail,'rotation',68,-4,4,-4);
    for(const [x,y,c] of [[-52,12,'#b67954'],[28,16,'#f1b78d']] as const){
      const sailor=g('Tripulante',x,y,root);
      disk('Cabeça',0,-17,15,18,c,sailor);path('Gorro','M-15-21Q-7-46 8-39L23-24 12-18Z',PLUM,sailor);stroke('Braço','M2 5l25-8',INK,6,sailor);
      wave(sailor,'rotation',40,-11,11,-11);
    }
    path('Casco','M-167 20Q-14 11 170 12L112 69-104 70Z',INK,root);
    path('Friso coral','M-167 20Q-14 11 170 12L155 27-153 35Z',RUST,root);
    stroke('Filete pintado','M-95 49L106 44','#edbf82',4,root);
  }else if(i===4){
    path('Nuvem / contorno','M-139 24Q-120-23-72-17-57-63-9-49 23-56 43-22 119-29 145 12Q50 42-139 24Z','#f2eacb',root);
    path('Nuvem / recorte','M-139 24Q-42 13 22 23L145 12Q50 44-139 24Z','#a6b9a3',root);
  }else if(i===5){
    const planet=g('Plano orbital',0,0,root);planet.p.rotation=-15;
    stroke('Anel ao fundo','M-157 0C-157-54 157-54 157 0','#e6ba69',14,planet);
    disk('Esfera irregular',0,0,100,93,'#d88075',planet,{rotation:13});
    path('Faixa creme','M-90-35Q9-15 97-45L96-21Q-7 15-98-6Z','#f2bb82',planet);
    path('Faixa escura','M-95 29Q10 57 89 21L78 53Q0 97-79 55Z','#a7677a',planet);
    stroke('Anel em primeiro plano','M-157 0C-152 55 151 65 157 0','#f1cd7b',15,planet);
    stroke('Filete orbital','M-172-3C-170 65 166 78 172-8','#e4a374',3,planet);
  }else if(i===6){
    path('Tronco','M-11 67L14 57 17 115-8 113Z',INK,root);
    path('Copa assimétrica','M-94 76L-45 21-62 19-20-31-33-35 3-133 42-45 25-42 85 29 62 30 110 64Z',LAKE,root);
    path('Plano iluminado','M3-133L17 7 43 63-23 74-3 28-24 34Z','#7a9c80',root);
  }else if(i===7){
    for(const [j,d] of [-1,1].entries()){
      const wing=g(j?'Asa próxima':'Asa distante',0,0,root);wing.p.scaleX=d;
      path('Asa recortada','M-3 7Q34-42 108-40 65-23 50-7 17 18-3 7Z',INK,wing);wave(wing,'rotation',31,d*24,d*-17,d*24);
    }
    disk('Corpo',6,7,26,10,PAPER,root,{rotation:-8});path('Bico','M24 4L45 7 25 11Z','#d28354',root);
  }else spark(a,0,0,2.7,GOLD,root);
  return root;
}

export const UPA_COLLECTION: LibItem[]=Array.from({length:9},(_,i)=>{
  const objects:Obj[]=[],tracks:TrackMap={},root=cutout(art(objects,tracks),i);
  const ext:[number,number,number,number][]=[[-151,-213,151,235],[-250,-190,271,110],[-120,-170,120,245],[-180,-245,180,75],[-147,-63,149,38],[-178,-110,178,112],[-114,-139,114,118],[-114,-58,114,38],[-60,-60,60,60]];
  const oldNames=['Balão listrado','Nino, o gato','Foguete Aurora','Veleiro','Nuvem','Planeta com anéis','Pinheiro','Gaivota','Estrela de luz'];
  return {id:'atelier-'+i,name:oldNames[i]??root.name,kind:i===1?'character':i===8?'effect':i===4||i===6?'scenery':'object',objects,tracks,ik:[],ext:ext[i],license:'Vetorano · CC0',tags:['UPA','recorte','vetor']};
});

export function foxLibrary():LibItem {
  const objects:Obj[]=[],tracks:TrackMap={},a=art(objects,tracks),f=foxCutout(a);
  a.wave(f.tail,'rotation',48,9,-12,9);a.wave(f.scarf,'rotation',36,0,17,0);a.wave(f.head,'rotation',80,-9,3,-9);
  a.key(f.eye,'scaleY',[[0,1],[43,1],[46,.12],[50,1],[80,1]],true);
  return {id:'atelier-fox',name:'Faísca, a raposa',kind:'character',objects,tracks,ik:[],ext:[-300,-160,200,110],license:'Vetorano · CC0',tags:['UPA','raposa','recorte']};
}

export function upaFeature(sh:Shot,i:number) {
  const a=art(sh.objects,sh.tracks),{g,path,rect,disk,stroke,key,wave}=a;
  const placeItem=(id:number,x:number,y:number,s=1,parent?:Obj)=>{const root=cutout(a,id);place(root,x,y,s);if(parent)root.parent=parent.id;return root;};
  sh.bg=['#a3c7b5','#e5a39b','#302e47','#eab696'][i];sh.dur=[144,96,96,144][i];
  const bg=g('Cenário / formas planas');
  if(i===0){
    disk('Sol rasante',1012,202,138,125,'#edcc79',bg,{rotation:-18});
    path('Papel celeste','M0 0H1280L935 81 378 122 0 75Z','#bcd2bb',bg);
    const fog=g('Nuvens distantes',0,0,bg);
    placeItem(4,216,167,.8,fog);placeItem(4,1090,277,1.24,fog);wave(fog,'x',144,-22,58,-22);
    path('Serra longa','M-13 511L259 309 353 348 503 268 734 409 1052 290 1280 412V720H-13Z','#80a494',bg);
    path('Neve no recorte','M345 358L503 268 644 354 567 333 518 352 474 322 431 349Z','#dce1bf',bg);
    path('Encosta','M0 490L235 426 564 535 784 504 1107 386 1280 437V720H0Z','#638e7d',bg);
    path('Ribeira / recorte','M1280 452L805 504 745 542 875 571 574 635 612 720H479L437 640 738 573 653 541 714 506 1152 450Z','#a1bc9c',bg);
    path('Campo dianteiro','M0 587Q196 529 446 652L615 720H0Z','#3e6b69',bg);
    path('Margem dianteira','M1280 558Q1063 574 836 718H1280Z','#386369',bg);
    for(const [x,y,s] of [[87,619,.77],[186,636,.5],[1158,659,.78],[1240,626,1.12]])placeItem(6,x,y,s,bg);
    const balloon=placeItem(0,626,302,1.22);wave(balloon,'y',144,304,259,282,329,304);wave(balloon,'x',144,588,674,588);wave(balloon,'rotation',144,-4,-8,1,5,-4);
    const cloud=placeItem(4,881,494,.7);wave(cloud,'x',144,879,974,879);
    mark(a,sh,37,'Subida');mark(a,sh,82,'Deriva');
  }else if(i===1){
    path('Janela oblíqua','M106 0L494 0 426 346 78 317Z','#ebba91',bg);
    path('Raio de luz','M78 317L425 345 613 672 232 645Z','#eeb993',bg);
    stroke('Divisória da janela','M248 4l-40 320M91 170l358 24','#b97374',7,bg);
    path('Chão','M0 488L1280 524V720H0Z','#b97472',bg);
    path('Tapete ocre','M192 535L937 530 1175 648 85 678Z','#e4ab65',bg);
    stroke('Listras do tapete','M166 649l918-24m-879 9 851-24','#a35962',4,bg);
    const plant=g('Planta do canto',1076,482,bg);
    path('Vaso','M-59-75L59-72 38 54-35 57Z',PLUM,plant);
    stroke('Ramos','M2-74L-26-227M4-75L45-248M-3-71l-66-80',INK,7,plant);
    path('Folhagem','M-26-205Q-109-206-103-263-39-269-26-205ZM40-190Q25-270 110-277 114-215 40-190ZM-16-143Q35-214 83-173 44-133-16-143Z','#60897a',plant);
    disk('Sombra do gato',603,560,259,18,'#844e58',bg,{opacity:.43});
    const cat=placeItem(1,529,443,1.27);key(cat,'x',[[0,528],[30,510],[44,575],[52,586],[68,546],[96,528]],true);key(cat,'scaleY',[[0,1.27],[26,1.21],[35,1.14],[46,1.32],[54,1.22],[70,1.3],[86,1.27],[96,1.27]],true);key(cat,'rotation',[[0,0],[31,-3],[48,4],[60,-1],[82,0],[96,0]],true);
    const thread=stroke('Fio solto','M737 543q36 23 88 5t71-2q14-21-12-19c-27 2-1 17 29 11','#763f54',4,undefined);key(thread,'opacity',[[0,.8],[45,1],[90,.8]],true);
    const yarn=g('Novelo / alvo',891,527);disk('Novelo',0,0,35,34,'#b54855',yarn);
    stroke('Voltas do fio','M-26-17Q-2-26 27-12M-33-5Q3-17 33 1M-25 21Q3 6 30 14M-4-33Q-22-2 5 33','#edb3a0',3,yarn);
    key(yarn,'x',[[0,891],[46,891,'easeOut'],[58,939],[69,947],[86,897],[96,891]],true);key(yarn,'rotation',[[0,0],[46,0,'easeOut'],[64,104],[88,10],[96,0]],true);key(yarn,'y',[[0,527],[46,527,'easeOut'],[52,507,'easeIn'],[59,527],[96,527]],true);
    mark(a,sh,29,'O gato mira');mark(a,sh,48,'A patinha alcança');mark(a,sh,59,'O novelo escapa');
  }else if(i===2){
    path('Plano violeta','M0 594L1280 241V720H0Z','#3a3752',bg);
    path('Plano noturno','M0 659L1280 514V720H0Z','#45405c',bg);
    for(const [x,y,s] of [[182,115,1],[480,184,.52],[886,100,.61],[1077,374,.72],[982,549,.4],[690,606,.46],[356,628,.61],[1198,164,.46]])wave(spark(a,x,y,s,'#eed088',bg),'opacity',52,.92,.42,.92);
    for(let j=0;j<20;j++)disk('Ponto estelar',90+(j*349)%1110,71+(j*203)%580,2+j%4,2+j%2,j%3?'#c4aab2':'#ffe3aa',bg);
    const planet=placeItem(5,331,422,1.6,bg);wave(planet,'rotation',96,-3,4,-3);
    stroke('Trajetória desenhada','M537 630q145-69 286-246t336-228','#b592a4',3,bg,{opacity:.75});
    const ship=placeItem(2,829,365,1.04);key(ship,'x',[[0,757],[24,813],[52,924],[75,857],[96,757]],true);key(ship,'y',[[0,445],[18,388],[37,294],[52,265],[69,289],[82,368],[96,445]],true);key(ship,'rotation',[[0,39],[24,53],[52,63],[75,45],[96,39]],true);
    const streaks=g('Sinais de propulsão',685,507);for(const [x,y] of [[-26,41],[4,81],[52,46]])stroke('Rastro','M0 0l37-27',GOLD,4,streaks,{x,y});wave(streaks,'opacity',24,.1,.72,.1);wave(streaks,'y',24,488,514,488);
    mark(a,sh,25,'Propulsão');mark(a,sh,52,'Passagem orbital');
  }else {
    disk('Sol baixo',963,331,189,179,'#fae0a0',bg,{rotation:-8});
    path('Ilhas','M0 395L110 362 243 374 443 446 559 463 0 498ZM1014 463L1280 381V514L941 514Z','#aa7580',bg);
    rect('Mar',640,597,1280,266,'#549492',bg);
    stroke('Reflexo do sol','M780 496l332-6m-268 28 272-4m-247 31 198-6m-133 33 136 3','#ecd296',8,bg);
    path('Corrente ao longe','M-66 553Q132 518 318 567 485 611 698 567 992 498 1340 562V743H-66Z','#397c82',bg);
    const ship=placeItem(3,610,469,1.32);wave(ship,'x',144,577,674,577);wave(ship,'y',72,469,442,469);wave(ship,'rotation',72,-6,-3,5,1,-6);
    const wave1=path('Crista dianteira','M-119 604Q123 568 311 611 512 660 687 617 948 545 1399 602V765H-119Z','#2c6471');wave(wave1,'x',72,-46,57,-46);
    const wave2=path('Mar profundo','M-108 660Q100 619 315 673 549 705 772 657 1118 620 1375 678V774H-108Z','#234f62');wave(wave2,'x',144,46,-47,46);
    for(const [i,[x,y,s]] of [[242,213,.8],[336,165,.55],[1044,202,.54]].entries()){const bird=placeItem(7,x,y,s);wave(bird,'x',144,x-25,x+99,x-25);wave(bird,'y',72,y,y-12-i*5,y+3,y-4,y);}
    for(const [j,[x,y,w]] of [[275,582,89],[1070,612,122],[836,597,104],[119,676,64],[629,694,143]].entries()){const foam=stroke('Espuma oblíqua',`M0 0l${w} -6`,'#93b6a3',5,undefined,{x,y});wave(foam,'x',72+j*8,x-24,x+17,x-24);}
    mark(a,sh,31,'Balanço da vela');mark(a,sh,73,'Crista da onda');
  }
}