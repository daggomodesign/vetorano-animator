import { t } from '../i18n';
import { uid } from '../core/util';
import type { Asset } from '../core/types';
import { bytesToDataURL } from './assets';

export async function readImage(file:File) {
  const bytes=new Uint8Array(await file.arrayBuffer());
  const tag=(at:number)=>String.fromCharCode(...bytes.slice(at,at+4));
  const mime=tag(0)==='\x89PNG'?'image/png':bytes[0]===255 && bytes[1]===216?'image/jpeg':tag(0)==='RIFF' && tag(8)==='WEBP'?'image/webp':'';
  try {
    if(mime){
      const data=bytesToDataURL(bytes,mime);
      const img=new Image();img.src=data;await img.decode();
      const asset:Asset={meta:{kind:'image',name:file.name,id:uid('a'),size:file.size,mime},data};
      return {kind:'image',name:file.name,asset,width:img.naturalWidth,height:img.naturalHeight};
    }
  } catch { /* apresentar erro de formato */ }
  throw new Error(t('Imagem inválida. Escolha PNG, JPG ou WebP.'));
}
