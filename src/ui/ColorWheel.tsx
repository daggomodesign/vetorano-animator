import {useRef,useState,useLayoutEffect} from 'react';
import {hsl2rgb,rgb2hex,rgb2hsl,hex2rgb} from '../engine/color';

// Barycentric weights at the hue, white and black vertices respectively.
function weights(x:number,y:number,angle:number){
  const a=(x*Math.cos(angle)+y*Math.sin(angle))/76,b=(y*Math.cos(angle)-x*Math.sin(angle))/76;
  const c=(1+2*a)/3,w=(1-c)/2+b/Math.sqrt(3);
  return [c,w,1-c-w];
}
export default function ColorWheel({value,change,commit}:{value:string;change:(s:string)=>void;commit?:()=>void}){
  const canvas=useRef<HTMLCanvasElement>(null),drag=useRef('');
  const rgb=hex2rgb(value==='none'?'#000000':value),[h,s]=rgb2hsl(...rgb);
  const [last,setLast]=useState(h);
  const hue=s&&drag.current!=='ring'?h:last,angle=hue*Math.PI/180;
  const white=Math.min(...rgb)/255,chroma=Math.max(...rgb)/255-white;
  useLayoutEffect(()=>{if(s&&!drag.current)setLast(h)},[h,s]);
  useLayoutEffect(()=>{
    const ctx=canvas.current!.getContext('2d')!,im=ctx.createImageData(232,232),color=hsl2rgb(hue,100,50);
    for(let x=-77;x<=77;x++)for(let y=-77;y<=77;y++){
      const [c,w,b]=weights(x,y,angle);if(Math.min(c,w,b)<0)continue;
      const i=4*((116+y)*232+x+116);
      for(let k=0;k<3;k++)im.data[i+k]=c*color[k]+255*w;
      im.data[i+3]=255;
    }
    ctx.putImageData(im,0,0);
    function marker(x:number,y:number){ctx.beginPath();ctx.arc(116+x,116+y,6,0,2*Math.PI);ctx.lineWidth=4;ctx.strokeStyle='#232031';ctx.stroke();ctx.lineWidth=2;ctx.strokeStyle='white';ctx.stroke()}
    marker(99*Math.cos(angle),99*Math.sin(angle));
    const x=38*(3*chroma-1),y=38*Math.sqrt(3)*(2*white+chroma-1);
    marker(x*Math.cos(angle)-y*Math.sin(angle),x*Math.sin(angle)+y*Math.cos(angle));
  },[angle,chroma,white]);
  function move(e:React.PointerEvent<HTMLCanvasElement>){
    const r=e.currentTarget.getBoundingClientRect(),x=(e.clientX-r.left)*232/r.width-116,y=(e.clientY-r.top)*232/r.height-116;
    if(e.type==='pointerdown'){e.currentTarget.setPointerCapture(e.pointerId);drag.current=Math.hypot(x,y)>81?'ring':'triangle'}
    if(!drag.current)return;
    let c=chroma,w=white,a=hue;
    if(drag.current==='ring'){a=(Math.atan2(y,x)*180/Math.PI+360)%360;setLast(a);if(!c){c=1;w=0}}
    else {const v=weights(x,y,angle).map(n=>Math.max(0,n)),sum=v[0]+v[1]+v[2];c=v[0]/sum;w=v[1]/sum}
    const pure=hsl2rgb(a,100,50);change(rgb2hex(pure[0]*c+255*w,pure[1]*c+255*w,pure[2]*c+255*w));
  }
  return <canvas ref={canvas} width={232} height={232} aria-label="Matiz e triângulo de cor" className="colorWheel" onPointerDown={move} onPointerMove={move} onLostPointerCapture={()=>{drag.current='';commit?.()}}/>;
}
