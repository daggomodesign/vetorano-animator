// Chromium fMP4: descartar somente o fragmento de preparação. Os demais
// começam em quadros-chave e usam offsets relativos ao próprio moof.
export class UnsupportedPreroll extends Error {}
export async function trimPreroll(blob: Blob) {
  const bytes=await blob.arrayBuffer(), v=new DataView(bytes);
  function boxes(start:number,end:number) {
    const result:{type:string;at:number;end:number}[]=[];
    while(start<end){
      if(start+8>end) throw new UnsupportedPreroll();
      const n=v.getUint32(start);
      if(n<8 || start+n>end) throw new UnsupportedPreroll();
      const type=String.fromCharCode(...new Uint8Array(bytes,start+4,4));
      result.push({type,at:start,end:start+n}); start+=n;
    }
    return result;
  }
  const all=boxes(0,bytes.byteLength);
  if(!/^ftypmoov(?:moofmdat){2,}(?:mfra)?$/.test(all.map(x=>x.type).join(''))) throw new UnsupportedPreroll();
  const bases=new Map<number,bigint>();
  let sequence=0;
  for(const block of all.slice(4)) {
    if(block.type!=='moof') continue;
    for(const child of boxes(block.at+8,block.end)) {
      if(child.type==='mfhd') v.setUint32(child.at+12,++sequence);
      if(child.type!=='traf') continue;
      const fields=boxes(child.at+8,child.end);
      const hdr=fields.find(f=>f.type==='tfhd'),time=fields.find(f=>f.type==='tfdt');
      if(!hdr || !time || !(v.getUint32(hdr.at+8)&0x20000) || v.getUint8(time.at+8)!==1) throw new UnsupportedPreroll();
      const id=v.getUint32(hdr.at+12), stamp=v.getBigUint64(time.at+12);
      if(!bases.has(id)) bases.set(id,stamp);
      v.setBigUint64(time.at+12,stamp-bases.get(id)!);
    }
  }
  const last=all[all.length-1];
  return new Blob([bytes.slice(0,all[2].at), bytes.slice(all[4].at,last.type==='mfra'?last.at:last.end)],{type:blob.type});
}
