// @ts-ignore clipper-lib exposes a CommonJS geometry API
import Clipper from 'clipper-lib';
import {flatten,node,shapeToPath} from '../engine/geom';
import {newObj} from '../engine/scene';
import type {Shot} from './types';
import {objOf} from './ops';

export function outline(sh:Shot,id:string){
  const o=objOf(sh,id);if(!o||!['path','rect','ellipse','polygon','star'].includes(o.type)||o.d.joint||sh.objects.some(k=>k.parent===id&&k.d.joint))return;
  const st=o.d.stroke||{},w=o.p.strokeWidth;
  if(!(w>0)||st.dash||st.w2||(st.vs??1)!==1||(st.ve??1)!==1||Object.keys(sh.tracks[id]??{}).some(k=>['shape','w','h','rx','ry','radius','stroke','strokeWidth','r','sides','inner','points'].includes(k)))return;
  const pd=o.type==='path'?o.d.path:shapeToPath(o.type,o.p),pts=flatten(pd,3);
  if(pd.closed)pts.pop();if(pts.length<2)return;
  const offset=new Clipper.ClipperOffset(4,12),paths:any[][]=[];
  const j=Clipper.JoinType,e=Clipper.EndType;
  offset.AddPath(pts.map(([x,y])=>({X:Math.round(100*x),Y:Math.round(100*y)})),st.join==='miter'?j.jtMiter:st.join==='bevel'?j.jtSquare:j.jtRound,pd.closed?e.etClosedLine:st.cap==='butt'?e.etOpenButt:st.cap==='square'?e.etOpenSquare:e.etOpenRound);
  offset.Execute(paths,w*50);if(!paths.length)return;
  // Opposite winding keeps holes transparent. Traverse each bridge both ways.
  const nodes=paths.flatMap((ring,i)=>i?[...ring,ring[0],paths[0][0]]:[...ring,ring[0]]).map(p=>node(p.X/100,p.Y/100));
  const path=newObj('path',o.name+' · Contorno',{...o.p,strokeWidth:0,fill:o.p.stroke,opacity:(o.p.opacity??1)*(st.o??1)},{paint:{k:'solid'},path:{closed:true,n:nodes}},o.parent);
  if(sh.tracks[id])sh.tracks[path.id]=JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(sh.tracks[id]).filter(([k])=>['x','y','rotation','scaleX','scaleY','skewX','opacity'].includes(k)))));
  sh.objects.splice(sh.objects.indexOf(o)+1,0,path);o.p.strokeWidth=0;return path.id;
}
