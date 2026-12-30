import {t} from '../i18n';
export function askName(title:string,value=''):Promise<string>{
 return new Promise(resolve=>{
  const dialog=document.createElement('dialog'),form=document.createElement('form'),label=document.createElement('label'),input=document.createElement('input'),actions=document.createElement('div'),cancel=document.createElement('button'),ok=document.createElement('button');
  dialog.className='nameDialog';dialog.setAttribute('aria-label',title);label.textContent=title;
  input.value=value;input.className='inp';input.enterKeyHint='done';input.autocomplete='off';input.autofocus=true;
  cancel.type='button';cancel.textContent=t('Cancelar');cancel.className='btn';ok.type='submit';ok.className='btn pri';ok.textContent=t('Confirmar');
  label.append(input);actions.append(cancel,ok);form.append(label,actions);dialog.append(form);document.body.append(dialog);
  const view=window.visualViewport;
  function fit(){const h=view?.height??innerHeight;dialog.style.top=`${(view?.offsetTop??0)+Math.max(5,(h-dialog.offsetHeight)*.36)}px`;dialog.style.maxHeight=`${h-10}px`}
  function finish(result=''){input.blur();dialog.close();dialog.remove();view?.removeEventListener('resize',fit);view?.removeEventListener('scroll',fit);resolve(result)}
  dialog.onkeydown=e=>{e.stopPropagation();if(e.key==='Escape'&&!e.isComposing){e.preventDefault();finish()}};
  dialog.oncancel=e=>{e.preventDefault();finish()};cancel.onclick=()=>finish();form.onsubmit=e=>{e.preventDefault();finish(input.value.trim())};
  input.oninput=()=>{ok.disabled=!input.value.trim()};ok.disabled=!value.trim();dialog.showModal();fit();input.focus({preventScroll:true});input.select();view?.addEventListener('resize',fit);view?.addEventListener('scroll',fit);
 });
}
