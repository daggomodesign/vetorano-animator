// MediaRecorder produz um Segment de streaming. Só examinamos o cabeçalho EBML.
export async function withDuration(blob: Blob, seconds: number): Promise<Blob> {
  const head = new Uint8Array(await blob.slice(0, 65536).arrayBuffer());
  function element(start: number) {
    const width = (i: number) => 1 + Math.clz32(head[i]) - 24;
    const pos = start + width(start), len = width(pos), body = pos + len;
    if (pos-start > 4 || len > 8 || body > head.length) throw new Error('Cabeçalho WebM inválido');
    let id = 0;
    for (let i=start; i<pos; i++) id = id*256 + head[i];
    let size = head[pos] & (255 >> len);
    for (let i=pos+1; i<body; i++) size = size*256 + head[i];
    return {id,pos,len,body,size,end:body+size, unknown:size === 2**(7*len)-1};
  }
  function find(start: number, end: number, id: number) {
    while (start < Math.min(head.length,end)) {
      const el = element(start);
      if (el.id === id) return el;
      start = el.end;
    }
  }
  const seg = find(0, head.length, 0x18538067);
  const info = seg && find(seg.body,seg.end,0x1549a966);
  if (!info || !seg || info.end > head.length) throw new Error('WebM sem Segment/Info legível');
  const scale = find(info.body,info.end,0x2ad7b1);
  const ns = scale ? head.slice(scale.body,scale.end).reduce((v,b)=>v*256+b,0) : 1e6;
  const ticks = seconds*1e9/ns;
  const duration = find(info.body,info.end,0x4489);
  if (duration && [4,8].includes(duration.size)) {
    const view = new DataView(head.buffer);
    if (duration.size === 4) view.setFloat32(duration.body,ticks);
    else view.setFloat64(duration.body,ticks);
    return new Blob([head,blob.slice(head.length)],{type:blob.type});
  }
  if (duration || find(seg.body,info.pos-4,0x114d9b74)) throw new Error('Índice WebM não suportado');
  const field = new Uint8Array([0x44,0x89,0x88,0,0,0,0,0,0,0,0]);
  new DataView(field.buffer).setFloat64(3,ticks);
  for (const el of [info,seg]) {
    if (el.unknown) continue;
    let size = el.size + field.length;
    if (size >= 2**(7*el.len)-1) throw new Error('Tamanho EBML excedido');
    for (let i=el.body-1; i>=el.pos; i--) { head[i]=size%256; size=Math.floor(size/256); }
    head[el.pos] |= 256 >> el.len;
  }
  return new Blob([head.slice(0,info.end),field,blob.slice(info.end)],{type:blob.type});
}
