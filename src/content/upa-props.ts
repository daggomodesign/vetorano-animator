import type { LibItem, Obj, TrackMap } from '../core/types';
import { clone } from '../core/util';
import { art, GOLD, INK, LAKE, PAPER, PLUM, RUST } from './upa';

type Bounds = [number,number,number,number];
type Build = (a:ReturnType<typeof art>,g:Obj)=>void;
const make = (id:string,kind:string,name:string,ext:Bounds,build:Build,tags:string[]=[]):LibItem=>{
  const objects:Obj[]=[],tracks:TrackMap={},a=art(objects,tracks),root=a.g(name);
  build(a,root);return {id,name,kind,ext,objects,tracks,ik:[],tags:['UPA',...tags],license:'Vetorano · CC0'};
};
const prop = (id:string,name:string,ext:Bounds,build:Build,tags:string[]=[],kind='object')=>make('p-'+id,kind,name,ext,build,tags);

export const upaProps:LibItem[]=[
  prop('building','Edifício com janelas',[-121,-361,130,15],(a,g)=>{
    a.path('Fachada em perspectiva','M-111-315L36-349 116-293 126 4-113 7Z',LAKE,g);
    a.path('Face lateral','M36-349L116-293 126 4 47 7Z',INK,g);
    for(let r=0;r<5;r++)for(let c=0;c<3;c++)a.path('Janela em recorte','M-12-11L14-14 14 11-12 13Z',(r+c)%4?PAPER:GOLD,g,{x:-84+c*43,y:-278+r*48});
    a.path('Entrada','M-61 4L-58-68 12-75 13 2Z',PLUM,g);a.stroke('Antena','M33-349l3-12',RUST,4,g);
  },['cidade','tóquio','edifício']),
  prop('tower','Torre de Tóquio (silhueta)',[-121,-363,124,20],(a,g)=>{
    a.path('Estrutura de recorte','M-112 0L-64-105-26-220-8-326 14-336 31-208 68-95 121 8 72 10 32-79 0-114-41-66-72 4Z',RUST,g);
    a.stroke('Ponta','M4-339l-2-21',INK,5,g);
    a.path('Plataforma inclinada','M-46-175L51-191 54-171-39-150Z',PAPER,g);
    a.path('Travessa','M-70-91L72-107 92-87-84-69Z',GOLD,g);
  },['tóquio','ponto de referência'],'scenery'),
  prop('torii','Portão Torii',[-132,-239,132,11],(a,g)=>{
    a.path('Pilar esquerdo','M-84 8L-76-207-56-209-58 11Z',RUST,g);a.path('Pilar direito','M58 6L57-206 80-210 86 5Z',RUST,g);
    a.path('Trave','M-105-153L112-167 110-142-108-129Z','#d68255',g);
    a.path('Travessa escura','M-132-226Q-23-211 131-239L115-211-114-191Z',INK,g);
    a.rect('Placa',-3,-170,29,45,GOLD,g,{rotation:-5});
  },['templo','japão']),
  prop('sakura','Cerejeira em flor',[-130,-273,130,15],(a,g)=>{
    a.path('Tronco gestual','M-20 12L-8-97-56-160-43-169-1-132 34-200 48-188 22-127 17 9Z',PLUM,g);
    a.path('Copa de papel','M-130-151Q-116-196-71-213-67-259-21-257 14-273 44-246 107-252 111-206 155-153 104-137 73-110-14-133-91-113-130-151Z','#dc9190',g);
    a.path('Copa iluminada','M-97-174Q-48-199-39-240 12-265 58-229 99-234 104-201 42-192-2-161Z','#edb1a2',g);
    for(const [x,y] of [[-76,-181],[-16,-226],[21,-182],[85,-176]])a.disk('Mancha florida',x,y,8,5,PAPER,g,{rotation:-22});
  },['natureza','primavera']),
  prop('lamp','Candeeiro de rua',[-71,-249,72,9],(a,g)=>{
    a.path('Poste','M-29 8L-33-179-11-183-6 7Z',INK,g);a.stroke('Braço','M-25-171Q-25-225 31-211',INK,9,g);
    a.path('Cone da lâmpada','M9-198L68-204 62-185 4-177Z',PLUM,g);a.path('Luz','M12-180L64-187 71-98-39-106Z',GOLD,g,{opacity:.41});
    a.disk('Lâmpada',35,-183,14,7,PAPER,g);
  },['cidade','rua']),
  prop('vending','Máquina de venda',[-78,-180,78,12],(a,g)=>{
    a.path('Gabinete','M-72 5L-78-157 53-179 75-157 68 3Z',RUST,g);a.path('Face lateral','M53-179L75-157 68 3 47-9Z',PLUM,g);
    a.path('Vitrine','M-64-146L43-159 40-64-60-56Z',PAPER,g);
    for(let i=0;i<6;i++)a.rect('Lata',-45+i%3*31,-127+Math.floor(i/3)*31,16,20,[LAKE,GOLD,PLUM][i%3],g,{rotation:-4});
    a.rect('Retirada',-5,-24,79,15,INK,g,{rotation:-4});
  },['cidade','bebidas']),
  prop('lantern','Lanterna (chōchin)',[-68,-92,70,93],(a,g)=>{
    a.path('Papel','M-45-62L27-67Q88-38 66 22 53 60 17 66L-37 58Q-83 25-66-28Z',RUST,g);
    a.stroke('Varetas','M-66-23Q5-13 65-35M-70 12Q2 24 71 0M-59 40Q13 50 58 36','#f1af75',4,g);
    a.stroke('Suspensão','M-47-64l78-5M-37 59l55 8m-28-1-4 23M-9-65l4-23',INK,6,g);
  },['lanterna','japão']),
  prop('neon','Letreiro néon',[-118,-76,118,76],(a,g)=>{
    a.path('Placa','M-116-54L115-74 109 67-100 74Z',PLUM,g);
    const light=a.stroke('Grafismo luminoso','M-78 25L-55-29-22 23-5-32 31 13 76-36m-8 65 18-2', '#efd492',9,g);
    a.wave(light,'opacity',47,1,.84,1);
  },['luz','tóquio']),
  prop('cloud','Nuvem',[-126,-76,130,58],(a,g)=>{
    a.path('Vapor oblíquo','M-125 13Q-110-35-59-38-33-81 21-70 42-66 58-33 112-45 130-2Q67 49-125 13Z',PAPER,g);a.path('Borda fria','M-125 13Q-43 27 130-2 69 62-76 42Z','#99b9a7',g);
  },['céu','tempo']),
  prop('moon','Lua cheia',[-76,-76,76,76],(a,g)=>{
    a.disk('Disco',0,0,69,64,'#e3bd88',g,{rotation:-18});a.path('Plano iluminado','M-56-33Q-11-95 52-45 23-23 4 12L-52 36Q-80 7-56-33Z',PAPER,g);
    for(const [x,y,r] of [[-28,-12,11],[31,25,17],[19,-41,7]])a.disk('Cratera cortada',x,y,r,r*.43,'#b38a71',g,{rotation:-21});
  },['céu','noite']),
  prop('sun','Sol nascente',[-127,-111,129,74],(a,g)=>{
    a.path('Disco nascente','M-91 35Q-98-63-33-89 24-123 73-60 96-36 93 25Z',GOLD,g);a.stroke('Horizonte','M-119 41L121 27M-96 62l185-8',RUST,6,g);
  },['céu','dia']),
  prop('car','Carro',[-142,-116,150,25],(a,g)=>{
    a.path('Carroceria','M-138-24L-127-61-77-68-50-108 58-96 83-60 135-54 148-15-73 0Z','#d98956',g);
    a.path('Vidro traseiro','M-65-67L-45-96-11-92-11-60Z','#a3c3ab',g);a.path('Vidro dianteiro','M1-91L53-87 72-60 0-59Z','#99bda7',g);
    a.stroke('Friso','M-129-36l225 4',PAPER,5,g);for(const x of [-81,91]){a.disk('Roda',x,-2,26,26,INK,g);a.disk('Cubo',x,-2,9,9,GOLD,g);}
  },['veículo','rua']),
  prop('bench','Banco de jardim',[-97,-101,100,14],(a,g)=>{
    a.path('Pés','M-71 10L-79-74-65-74-55 7ZM67 9L64-82 79-81 85 8Z',INK,g);
    a.path('Encosto','M-91-85L87-99 91-63-89-57Z','#be764e',g);a.path('Assento','M-91-39L89-44 98-24-97-18Z',GOLD,g);
  },['parque']),
  prop('crosswalk','Passadeira',[-211,-61,211,68],(a,g)=>{
    a.path('Asfalto','M-208-61L193-40 207 65-209 46Z','#48605d',g);
    for(let j=0;j<6;j++)a.path('Faixa','M-21-42L12-38 25 37-37 34Z',PAPER,g,{x:j*65-155,y:j*3-3});
  },['rua']),
  prop('train','Comboio (carruagem)',[-295,-131,306,35],(a,g)=>{
    a.path('Carruagem longilínea','M-294-9L-278-100Q-30-137 233-122 282-117 303-66L300-4Z','#ccc9a5',g);
    a.path('Faixa lateral','M-289-38L302-40 300-4-294-9Z',LAKE,g);
    for(let j=0;j<7;j++)a.path('Janela','M-22-21L28-24 31 21-24 18Z',INK,g,{x:j*76-235,y:-72});
    for(const x of [-181,181])a.disk('Roda',x,7,28,26,INK,g);
  },['veículo','japão']),
  prop('speed','Linhas de velocidade',[-164,-88,164,88],(a,g)=>{
    for(let i=0;i<7;i++)a.path('Traço afilado',`M${-155+(i%3)*20} ${i*22-78}L${153-(i%4)*25} ${i*22-65}l-106 ${-3-i%3}Z`,i%2?LAKE:INK,g);
  },['efeito','ação'],'effect'),
];

const part=(id:string,name:string,ext:Bounds,build:Build,tags:string[])=>make('part-'+id,'part',name,ext,build,tags);
export const upaParts:LibItem[]=[
  part('hand-open','Mão aberta',[-46,-76,52,58],(a,g)=>{
    a.path('Palma recortada','M-20 53L-27 28-45 1Q-45-9-35-9L-21 4-26-46Q-27-58-16-57L-10-20-9-65Q-8-78 2-72L7-21 15-63Q22-70 27-60L21-17 36-42Q45-46 49-38L38-4Q56 26 29 47Z','#da9468',g);
    a.stroke('Vinco','M-19 22Q-5 5 25 10M-5 35q7-13 18-16','#985950',2.9,g);
  },['mão']),
  part('hand-fist','Punho',[-45,-45,50,49],(a,g)=>{
    a.path('Nó dos dedos','M-40 23L-42-19-26-37Q-18-47-2-39 4-45 15-39 27-44 36-30L49-14 42 21 9 43Z','#dba078',g);
    a.path('Polegar','M42-8Q16-30-7-7-14 6 6 16L-3 40 32 32Z','#b5725b',g);
    a.stroke('Dobras','M-27-21l7 12m9-17 7 9m12-12 6 8',INK,3,g);
  },['mão']),
  part('head-round','Cabeça redonda',[-60,-73,63,59],(a,g)=>{
    a.path('Silhueta inclinada','M-55 0C-69-54 7-91 42-52S66 43 25 54-53 39-55 0Z','#e9a982',g);
    a.path('Cabelo gráfico','M-57-10Q-71-72-14-72 33-72 51-36L5-48-22-23-19-45Z',PLUM,g);
    a.add('face','Rosto articulável',{x:9,y:9,fs:.9},{ink:INK,faceStyle:'upa'},g).role='face';
  },['cabeça','rosto']),
  part('head-square','Cabeça quadrada',[-63,-74,72,67],(a,g)=>{
    a.path('Silhueta angular','M-46-59L37-57 57-23 65 32 34 61-28 56-57 16Z','#b97d57',g);
    a.path('Cabelo serrilhado','M-55-7L-61-58-39-74 32-61 49-36 13-46 3-30-17-45-29-24-36-38Z',INK,g);
    a.add('face','Rosto articulável',{x:13,y:9,fs:.88},{ink:INK,faceStyle:'upa'},g).role='face';
  },['cabeça','rosto']),
  part('robot','Cabeça de robô',[-81,-88,81,63],(a,g)=>{
    a.path('Carcaça','M-71-40L59-53 76 16 42 61-59 46Z','#92b5a7',g);a.path('Placa facial','M-55-25L51-31 58 37-42 32Z',PAPER,g);
    a.stroke('Antena','M-21-46l-8-30',INK,6,g);a.disk('Sinal luminoso',-31,-78,10,8,RUST,g);
    a.add('face','Rosto articulável',{fs:.89},{ink:PLUM,faceStyle:'upa'},g).role='face';
  },['cabeça','rosto']),
];

export const upaStreet:LibItem[]=[
  ['Torre de Tóquio',upaProps[1]],['Máquina de bebidas',upaProps[5]],['Poste de luz',upaProps[4]],['Edifício néon',upaProps[0]],['Cerejeira',upaProps[3]],['Rua ao anoitecer',upaProps[13]],
].map(([name,base],i)=>{
  const source=base as LibItem;
  const objects=clone(source.objects).map(o=>({...o,id:'rua'+i+'-'+o.id,parent:o.parent?'rua'+i+'-'+o.parent:null,p:{...o.p,...(o.p.fill===LAKE?{fill:PLUM}:o.p.fill===PAPER?{fill:'#efb8a0'}:{})}}));
  const tracks:TrackMap={},a=art(objects,tracks),root=objects[0];root.name=String(name);
  if(i===3){const sign=a.g('Letreiro de rua',91,-229,root);a.path('Placa','M0 0L67-10 63 157-7 163Z',RUST,sign);const lamp=a.stroke('Grafismo','M10 31l39-5m-24-16-1 69M9 76l39-5m-36 26 29-3-5 31-29 3Z',PAPER,4,sign);a.wave(lamp,'opacity',38,1,.7,1);}
  if(i===5)a.stroke('Traço de passeio','M-209-45l404 20',GOLD,7,root);
  return {id:'rua-'+i,name:String(name),kind:'scenery',objects,tracks,ik:[],ext:i===3?[-121,-361,166,15]:source.ext,license:'Vetorano · CC0',tags:['UPA','Tóquio','rua']};
});