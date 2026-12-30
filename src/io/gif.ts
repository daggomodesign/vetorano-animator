// GIF89a offline, paleta RGB 3:3:2, quadros opacos completos e repetição contínua.
const word=(n:number)=>[n&255,n>>8];
export function gifHeader(w:number,h:number){
  if(w<1||w>65535||h<1||h>65535) throw Error('GIF: dimensão inválida');
  const header=[71,73,70,56,57,97,...word(w),...word(h),0xf7,0,0];
  for(let i=0;i<256;i++)header.push(Math.round((i>>5)*255/7),Math.round(((i>>2)&7)*255/7),(i&3)*85);
  return new Uint8Array([...header,33,255,11,...new TextEncoder().encode('NETSCAPE2.0'),3,1,0,0,0]);
}
export function gifFrame(rgba:Uint8ClampedArray,w:number,h:number,delay:number){
  const out=[33,249,4,4,...word(delay),0,0,44,0,0,0,0,...word(w),...word(h),0,8];
  let bits=0,count=0,width=9,next=258,block=out.length;
  out.push(0);
  const byte=(v:number)=>{
    if(out[block]===255){block=out.length;out.push(0);}
    out.push(v&255);out[block]++;
  };
  const emit=(v:number)=>{
    bits|=v<<count;count+=width;
    while(count>=8){byte(bits);bits>>>=8;count-=8;}
  };
  const dictionary=new Map<number,number>();
  emit(256);
  let prefix=-1;
  for(let i=0;i<rgba.length;i+=4){
    const color=(rgba[i]&224)|((rgba[i+1]&224)>>3)|(rgba[i+2]>>6);
    if(prefix<0){prefix=color;continue;}
    const key=prefix*256+color,match=dictionary.get(key);
    if(match!==undefined){prefix=match;continue;}
    emit(prefix);
    // O descodificador adiciona a entrada um código depois do codificador.
    if(next===(1<<width)&&width<12)width++;
    if(next<4096)dictionary.set(key,next++);
    else{emit(256);dictionary.clear();next=258;width=9;}
    prefix=color;
  }
  emit(prefix);
  if(next===(1<<width)&&width<12)width++;
  emit(257);if(count)byte(bits);out.push(0);
  return new Uint8Array(out);
}
