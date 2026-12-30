// Cenários e letreiros na direção UPA: campos de cor chapada, poucos objetos, planos inclinados
// e linha solta, deslocada da mancha de cor. Tudo continua sendo objeto vetorial editável.
import type {Obj} from '../../core/types';
import { Plano, blue, cream, ice, ink, lilac, mint, pink, red, shade, white, yellow } from './plano';

export function lettering(s:Plano,str:string,x:number,y:number,z:number,c:string,angle=0,parent?:Obj,start?:number){
  const g=s.group(str,x,y,z,parent);g.p.rotation=angle;
  const widths=Array.from(str,l=>l==='I'?56:l==='M'?128:110);
  let offset=-widths.reduce((a,b)=>a+b,0)/2;
  [...str].forEach((l,i)=>{
    const cx=offset+(l==='I'?50:55),cy=[0,-4,2,-3,1][i%5];
    const cell=s.group(l+' '+(i+1),cx,cy,1,g);
    cell.p.rotation=[-4,3,-2,3,-3][i%5];
    // Mancha de cor sem contorno e, por cima, a linha fora de registro.
    const letter=s.part(l,0,0,1,cell);
    letter.all[1].p.fill=c;letter.all.slice(1).forEach(o=>{o.p.strokeWidth=0});
    const line=s.part(l,7,-6,1,cell);
    line.all.slice(1).forEach((o,j)=>{
      if(j){s.sh.objects.splice(s.sh.objects.indexOf(o),1);return}
      o.name=l+' linha';o.p.fill='none';o.d.paint={k:'none'};o.p.stroke=c===ink?red:ink;o.p.strokeWidth=4;
    });
    if(start!==undefined)s.pop(cell,start+4*i,undefined,9);
    offset+=widths[i];
  });
  return g;
}

export function speech(s:Plano,text:string,x:number,y:number,w:number,f:number,until?:number,tail=-1,size=46,fill=white){
  const lines=text.split('\n').length,h=size*(lines===1?1.24:1.85),a=w/2;
  const g=s.group('Fala: '+text.replace('\n',' '),x,y);
  for (const outline of [false,true]){
    const o=s.path(outline?'Contorno':'Bal\u00e3o',[
      [0,-h,a*.63,-1],[a,0,0,h*.64],[0,h,-a*.35,0],[-a*.37,h*.96],[-a*.77,h+47],[-a*.59,h*.79],[-a,0,0,-h*.5],
    ],fill,outline?8:0,g);
    if(tail>0){o.p.scaleX=-1;o.p.x*=-1}
    if(outline){o.p.fill='none';o.d.paint={k:'none'};o.p.x+=8;o.p.y-=6}
  }
  s.text(text,0,(lines===1?.35:-.22)*size,size,ink,g);
  s.pop(g,f,until,9);
  s.spin(g,[[f,-7*tail],[f+7,3*tail],[f+16,1.5*tail],[until?until-5:s.end,-1.5*tail]]);
  return g;
}

export function sound(s:Plano,str:string,x:number,y:number,f:number,angle=-9,size=80,color=ink,span=26){
  const group=s.group(str,x,y);
  s.text(str,6,.33*size+6,size,ink,group);
  s.text(str,0,.33*size,size,color===ink?white:color,group);
  s.pop(group,f,f+span,9);s.t(group,'y',[[f,y+34,'easeOut'],[f+8,y],[f+span,y-16]]);s.spin(group,[[f,angle-12],[f+7,angle+4],[f+span-3,angle]]);
  return group;
}

export function rays(s:Plano,x:number,y:number,r:number,count:number,color:string,par?:Obj){
  const g=s.group('Raios',x,y,1,par);
  for(let j=0;j<count;j++){
    const a=2*Math.PI*j/count,dx=Math.sin(a),dy=Math.cos(a),v=j%2?.78:1;
    s.line('Raio',[[r*dx,r*dy],[(r+r*.52*v)*dx,(r+r*.52*v)*dy]],Math.max(4,r*.07),color,g);
  }
  return g;
}

export function chapter(no:number,name:string,title:string,color:string){
  const s=new Plano(name,3,color,'wipe',6);
  s.path('Plano de cor',[[-200,-100],[470,-100],[250,900],[-200,900]],ink,0).p.opacity=.12;
  const sun=s.oval('C\u00edrculo',640,337,320,320,white);s.pop(sun,0);
  const n=s.part(String(no),640,274,3.06).root;
  const burst=rays(s,640,272,250,16,ink);burst.p.scaleY=.91;s.spin(burst,[[0,3,'linear'],[71,34]]);
  s.scale(burst,[[0,.2],[14,1.03],[21,.87],[55,.92],[68,1.9]]);
  s.move(n,[[0,638,-300,'easeIn'],[12,640,320],[19,640,238],[28,640,262],[57,640,257],[66,640,225],[71,640,366]]);
  s.scale(n,[[0,2.2,3.7],[12,3.65,2.02],[19,2.55,3.5],[25,3],[54,3.1],[66,3.45],[71,1.85]]);
  s.spin(n,[[0,-40],[13,10],[22,-8],[54,4],[68,-4]]);
  const band=s.group('Cartela',640,541);band.p.rotation=-4;
  const w=title.length*24+76;
  s.path('Pincelada',[[-w,-52],[w+12,-55],[w-17,-9],[w,47],[-w,53],[-w+16,0]],ink,0,band);
  s.text(title,0,22,65,white,band);s.pop(band,15,71);
  s.note(12,'Impacto: achatar o n\u00famero');s.note(19,'Esticar no retorno');return s.sh;
}

// Sala econômica: um segundo plano de cor inclinado, a linha do chão e um ou dois objetos em linha.
export function sala(s:Plano,o:{plano?:[number,string];chao?:number;janela?:[number,number];lampada?:[number,number]}={}){
  const g=s.group('Sala');
  if(o.plano)s.path('Plano de cor',[[o.plano[0],-300],[1900,-300],[1900,1000],[o.plano[0]-170,1000]],o.plano[1],0,g);
  if(o.chao)s.line('Ch\u00e3o',[[-400,o.chao],[1700,o.chao]],4,ink,g);
  if(o.janela){
    const w=s.group('Janela',o.janela[0],o.janela[1],1,g);w.p.rotation=-3;
    s.rect('Vidro',-13,11,176,226,'#b9d6d2',w);
    s.rect('Caixilho',0,0,176,226,'',w,4);
    s.line('Travessa',[[-88,-14],[88,-14]],4,ink,w);s.line('Montante',[[0,-113],[0,113]],4,ink,w);
  }
  if(o.lampada){
    const l=s.group('L\u00e2mpada',o.lampada[0],o.lampada[1],1,g);
    s.line('Fio',[[0,-900],[0,-30]],3,ink,l);
    s.path('C\u00fapula',[[-15,-34],[15,-34],[66,20],[-66,20]],ink,0,l);
    s.oval('Bulbo',9,27,30,9,'#e3ae36',l);
  }
  return g;
}

export function desk(s:Plano){
  const g=s.group('Mesa de trabalho');
  s.rect('Tampo',640,360,2350,1490,'#6f9c9f',g);
  s.path('Plano de cor',[[-600,820],[1900,170],[1900,1200],[-600,1200]],'#5d8a8e',0,g);
  for(const [x,y,rot] of [[119,516,-8],[1240,416,8]]){
    const o=s.rect('Papel de rascunho',x,y,292,840,cream,g);o.p.rotation=rot;
    const l=s.rect('Linha do papel',x+9,y-8,292,840,'',g,3);l.p.rotation=rot;
  }
  const spiral=s.part('Espiral',87,443,.5,g).root;spiral.p.stroke=blue;
  const eraser=s.group('Borracha',1199,180,.89,g);eraser.p.rotation=28;
  s.rect('Goma',0,0,106,178,pink,eraser,0,10);
  s.rect('Cinta',0,-14,110,81,white,eraser,0,4);
  s.rect('Marca',0,-14,70,32,shade,eraser,0,3);
  s.rect('Linha da borracha',8,-7,106,178,'',eraser,3,10);
  const pencil=s.part('L\u00e1pis',20,276,.87,g).root;pencil.p.rotation=-69;
  s.oval('Fita',1242,661,108,108,yellow,g);
  s.oval('Miolo',1242,661,65,65,'#6f9c9f',g);
  s.oval('Linha da fita',1250,654,108,108,'',g,3);
  return g;
}

export function clouds(s:Plano,x:number,y:number,k:number,parent?:Obj,outlined=false){
  const o=s.path('Nuvem',[[0,0],[21,-35,21,-7],[44,-31],[103,-88,49,0],[165,-36],[192,-39,23,8],[218,0]],white,outlined?6:0,parent);
  Object.assign(o.p,{x,y,scaleX:k,scaleY:k});return o;
}

// Same drawing for the unfinished comic, the view inside the page and its final panel.
// Em cor: campos chapados sem contorno e poucas linhas soltas. Sem cor: o desenho a traço do gibi.
export function coast(s:Plano,color:boolean,x=0,y=0,k=1,parent?:Obj,animate=false){
  const g=s.group('Ilha do farol',x,y,k,parent),paint=(c:string)=>color?c:white,w=(n:number)=>color?0:n;
  s.rect('C\u00e9u',640,360,1280,720,paint('#8fc4c0'),g);
  const cloudsLayer=s.group('Vento',0,0,1,g);
  for(const [x,y,z] of [[207,138,.91],[550,209,.57],[1101,156,.86],[1027,314,.48]])clouds(s,x,y,z,cloudsLayer,!color);
  if(animate)s.t(cloudsLayer,'x',[[0,-67,'linear'],[s.end,64]]);
  const ridge=s.path('Cost\u00f5es',[[0,391],[121,315],[178,342],[355,298],[483,390],[583,363],[683,409],[836,337],[934,368],[1106,275],[1208,297],[1280,271],[1280,485],[0,485]],paint('#7fa8a4'),w(6),g);
  s.path('Morro',[[0,411],[178,357,84,3],[427,384,138,35],[701,446],[880,398,109,-16],[1112,374,119,-28],[1280,336],[1280,484],[0,484]],paint('#4d8a94'),w(6),g);
  s.rect('Mar',640,585,1280,270,paint(mint),g);
  s.line('Horizonte',[[0,450],[1280,450]],4,color?'#1a5961':ink,g);
  if(color)for(let i=0;i<8;i++){
    const bar=s.rect('Reflexo do sol',800+Math.sin(i*4)*33,469+i*30,Math.max(56,266-i*30),9,cream,g,0,2);bar.p.opacity=.78;
    if(animate)s.loop(bar,'scaleX',28+i,[1,.51,1]);
  }
  // Lighthouse.
  const farol=s.group('Farol',315,390,1,g);
  s.path('Torre',[[-79,21],[-45,-206],[48,-206],[82,21]],white,w(8),farol);
  for(const [lw,h] of [[51,-171],[65,-77]])s.path('Listra',[[-lw,h],[lw,h],[lw+7,h+42],[-lw-7,h+42]],paint(red),w(6),farol);
  s.rect('Sala',1,-233,84,70,paint(yellow),farol,w(7),4);
  s.path('Telhado',[[-65,-263],[0,-313],[64,-263]],ink,0,farol);
  s.rect('Varanda',1,-197,135,18,ink,farol,0,4);
  s.rect('Janela',0,-105,21,28,ink,farol,0,4);
  s.rect('Porta',-12,-1,37,59,ink,farol,0,10);
  if(color){
    s.line('Linha do farol',[[58,-212],[94,24]],4,ink,farol);
    for(const i of [1,-1]){
      const beam=s.path('Facho',[[i*48,-235],[i*238,-285],[i*238,-190]],'#f0d98c',0,farol);beam.p.opacity=.6;
      if(animate)s.loop(beam,'opacity',76,[.75,.21,.75]);
    }
  }
  s.path('Ilha',[[54,483],[118,422],[205,401],[234,379],[345,389],[400,363],[478,385],[544,437],[610,478]],paint(shade),w(8),g);
  s.line('Rochas',[[172,457],[250,426],[343,434],[391,415]],4,color?'#1a5961':ink,g);
  const boat=s.group('Barquinho',912,541,1,g);
  s.path('Casco',[[-125,-45],[138,-45],[85,4],[-76,6]],paint(red),w(8),boat);
  s.line('Mastro',[[0,-50],[0,-240]],5,ink,boat);
  s.path('Bandeira',[[4,-238],[83,-225],[4,-207]],paint(red),w(6),boat);
  s.path('Vela grande',[[-13,-221],[-124,-66],[-13,-66]],white,w(7),boat);
  s.path('Vela pequena',[[14,-181],[108,-67],[14,-67]],paint(yellow),w(7),boat);
  if(color)s.line('Linha do casco',[[-112,-53],[150,-53]],4,ink,boat);
  for(const [xx,yy,sc] of [[221,547,.4],[543,620,.47],[77,662,.2],[1036,674,.41],[1165,495,.25],[766,564,.22]]){
    const wave=s.part('Onda',xx,yy,sc,g).root;wave.p.stroke=color?white:ink;wave.p.strokeWidth=14;
    if(animate)s.loop(wave,'x',59+Math.floor(sc*51),[xx-27,xx+27,xx-27]);
  }
  for(const [xx,yy,sc] of [[508,120,.23],[586,93,.16]]){
    const gull=s.part('Gaivota',xx,yy,sc,g).root;gull.p.rotation=-7;
    if(animate){s.loop(gull,'scaleY',22,[sc,-sc*.45,sc]);s.move(gull,[[0,xx-100,yy+24,'linear'],[s.end,xx+114,yy-25]])}
  }
  if(animate){s.loop(boat,'rotation',61,[-5,6,-5]);s.loop(boat,'y',52,[542,554,542]);s.t(boat,'x',[[0,970,'linear'],[s.end,817]])}
  return {g,boat,ridge,farol};
}

export function page(s:Plano,color=false,x=640,y=360,k=1,angle=-3,animate=false){
  const paper=s.group('P\u00e1gina',x,y,k);paper.p.rotation=angle;
  s.rect('Sombra',9,11,956,677,'#3f6468',paper,0,3);
  s.rect('Papel',0,0,956,677,white,paper,0,3);
  for(let i=0;i<10;i++){
    const y=i*62-279;
    s.oval('Furo',-436,y,12,12,ink,paper);s.rect('Espiral',-471,y,70,11,ice,paper,0,5);
  }
  const view=coast(s,color,-388,-290,.633,paper,animate);
  s.rect('Vinheta',17,-62,813,458,'',paper,7);
  if(color){
    const p=s.part('Pingo',800,178,1.26,view.g).root;
    const glow=rays(s,800,178,129,14,yellow,view.g);glow.p.scaleY=.94;
    if(animate){s.loop(p,'rotation',86,[-6,7,-6]);s.spin(glow,[[0,0,'linear'],[s.end,48]])}
  }
  const tape=s.rect('Fita adesiva',402,-291,231,45,color?yellow:lilac,paper,0);tape.p.rotation=30;tape.p.opacity=.85;
  s.line('Margem',[[ -389,289],[-235,289]],4,ink,paper);
  s.line('Margem',[[254,289],[411,289]],4,ink,paper);
  return {paper,view};
}

export function jar(s:Plano,x:number,y:number,k=1){
  const jar=s.part('Pote',x,y,k);
  jar.get('Vidro').p.opacity=.38;jar.get('Vidro').p.strokeWidth=0;
  const outline=jar.get('Vidro');
  // Contorno fora de registro: a linha do vidro não coincide com a mancha.
  s.add('path','Contorno de vidro',{...outline.p,x:outline.p.x+6,y:outline.p.y-5,opacity:1,strokeWidth:4},jar.root,{paint:{k:'none'},path:structuredClone(outline.d.path)});
  jar.get('Borda').p.fill='#a9d0cc';return jar.root;
}
