import { bouncingBall } from './arte/ball';
import { walkerArt } from './arte/walker';
import { stairsArt } from './arte/stairs';
import { skeletonArt } from './arte/skeleton';
import { ATELIER_SCENES, drawAtelierScene } from './atelier-scenes';
import {featured,compose} from './collection';
import {buildTurnFoxShot} from './turnfox';
import {montarFilme} from './ponto/filme';
import { montarPasseio } from './passeio';
import { articulateProject } from './juntas';
// Criação de projetos e modelos (templates) — cada modelo é um projeto real e editável.
import type { Asset, Project } from '../core/types';
import { FORMAT, FORMAT_VERSION } from '../core/types';
import { newShot } from '../engine/scene';
import { uid } from '../core/util';

export function blankProject(name: string, w = 1280, h = 720, fps = 24, category = 'Pessoal', withShot = true): Project {
  const sh = newShot('Plano 1', fps * 5, w, h);
  return {
    format: FORMAT, version: FORMAT_VERSION, id: uid('p'), name, category, created: Date.now(), modified: Date.now(), fps, width: w, height: h, bg: '#ffffff',
    scenes: [{ id: uid('sc'), name: 'Cena 1', shots: withShot ? [sh] : [] }], audio: null, assets: {},
    palette: ['#000000', '#ffffff', '#ff3b30', '#ff9500', '#ffcc00', '#34c759', '#007aff', '#af52de'],
    meta: { author: '', license: 'Todos os direitos reservados ao autor (uso comercial permitido)', notes: '' },
  };
}
export const PRESETS = [
  { id: 'hd', name: '16:9 · 720p (1280×720)', w: 1280, h: 720 }, { id: 'sd', name: '16:9 · 480p (854×480)', w: 854, h: 480 },
  { id: 'vert', name: '9:16 · Vertical (720×1280)', w: 720, h: 1280 }, { id: 'sq', name: '1:1 · Quadrado (720×720)', w: 720, h: 720 },
];
export interface TemplateDef { id: string; name: string; desc: string; category: string; cover?: number; build: () => { project: Project; assets?: Asset[] } }

const definitions: TemplateDef[] = [
  { id: 'walker', name: 'Personagem a caminhar (rig)', desc: 'Personagem com as partes unidas por juntas e caminhada em loop que atravessa a cena com os pés apoiados no chão.', category: 'Personagens', build: () => {
    const p = blankProject('Ciclo de caminhada', 1280, 720, 24, 'Personagens'); walkerArt(p.scenes[0].shots[0]);
    p.meta.template = 'walker'; return { project: p };
  } },
  { id: 'stairs', name: 'Rapaz subindo a escada (dobras)', desc: 'Modelo de estudo das dobras: braços em linha dividida, pernas que se curvam no joelho e pés apoiados em cada degrau. Toque num membro com a ferramenta Dobra e arraste.', category: 'Personagens', cover: 82, build: () => {
    const project = blankProject('Rapaz subindo a escada', 1280, 720, 24, 'Personagens'); project.meta.template = 'stairs'; project.meta.license = 'CC0'; stairsArt(project.scenes[0].shots[0]); return { project };
  } },
  { id: 'skeleton', name: 'Esqueleto de aula (marionete)', desc: 'O esqueleto das aulas de biologia, em estilo UPA, com os ossos unidos nas articulações. Abre na Animação com a Marionete ligada: escolha um osso e pratique Rodar, Mover e Tamanho.', category: 'Personagens', cover: 34, build: () => {
    const project = blankProject('Esqueleto de aula', 1280, 720, 24, 'Personagens'); project.meta.template = 'skeleton'; project.meta.license = 'CC0'; skeletonArt(project.scenes[0].shots[0]); return { project };
  } },
  { id: 'ball', name: 'Bola saltitante (squash & stretch)', desc: 'Quedas com compressão no contato, impulso, perda de energia e repouso.', category: 'Princípios', cover: 27, build: () => {
    const project=blankProject('Bola saltitante',1280,720,24,'Princípios');project.meta.template='ball';project.meta.license='CC0';bouncingBall(project.scenes[0].shots[0]);return {project};
  } },
  ...featured.map(([id,name,category],i)=>({id,name,category,cover:[59,43][i],desc:['Montanhas recortadas, piloto e balão em deriva.','Um gato gráfico encontra um novelo inquieto.'][i],build:()=>{
    const project=blankProject(name,1280,720,24,category);project.meta.template=id;project.meta.license='CC0';compose(project.scenes[0].shots[0],i);return {project};
  }})),
  { id: 'turnaround', name: 'Faísca 360° (giro do personagem)', desc: 'Raposa com controle de giro de 0° a 360°, vistas, expressões e animação na timeline. Giro 2.5D por vistas e paralaxe, não 3D verdadeiro.', category: 'Personagens', build: () => {
    const p = blankProject('Faísca 360°', 1280, 720, 24, 'Personagens'); buildTurnFoxShot(p); p.meta.template = 'turnaround'; p.meta.license = 'CC0'; return { project: p };
  } },
  {id:'ponto',name:'Ponto de fuga',category:'Curtas',desc:'2min12s com Lia e Pingo. Explore 25 planos, expressões, curvas e trilha original com o botão Estudar. O template permanece intacto.',
    build:()=>{const film=montarFilme(blankProject('Ponto de fuga',1280,720,24,'Curtas',false));articulateProject(film.project,'ponto');return film}},
  { id: 'passeio', name: 'Um passeio (1.0)', desc: 'Quatro planos: cenário em loop preso ao passo, câmera por intervalos, linguagem visual, texto, transições e três faixas de som. Tudo editável.', category: 'Curtas', cover: 62, build: () => montarPasseio(blankProject('Um passeio', 1280, 720, 24, 'Curtas')) },
  ...ATELIER_SCENES.map(def => ({ ...def, cover:0, build: () => {
    const project = blankProject(def.name, 1280, 720, 24, def.category);
    project.meta.template = def.id;
    project.meta.license = 'CC0';
    drawAtelierScene(project.scenes[0].shots[0], def.id);
    return { project };
  } })),
];
// Continuous velocity at pass-through poses. Leave contacts, holds and custom curves intact.
export const TEMPLATES=definitions.map((def):TemplateDef=>def.id==='ponto'||def.id==='passeio'?def:{...def,build(){
 const result=def.build();articulateProject(result.project,def.id);
 for(const shot of result.project.scenes[0].shots)for(const row of Object.values(shot.tracks))for(const [prop,track] of Object.entries(row)){
  if(!['x','y','rotation','turn','scaleX','scaleY'].includes(prop))continue;
  const k=track.k, slopes=k.slice(1).map((b,i)=>(b.v-k[i].v)/(b.f-k[i].f));
  const tangent=slopes.map((v,i)=>{const u=slopes[i-1];return u*v>0&&k[i-1].i==='easeInOut'&&k[i].i==='easeInOut'?2*u*v/(u+v):0});
  slopes.forEach((v,i)=>{const a=tangent[i],b=tangent[i+1]||0;if(!v||!Number.isFinite(v)||(!a&&!b)||k[i].c)return;
    k[i].i='bezier';k[i].c=[1/3,a/(3*v)||0,2/3,1-b/(3*v)];
  });
 }
 return result;
}});
