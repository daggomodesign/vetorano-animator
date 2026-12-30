import {useRef,useState,useEffect} from 'react';
import {Info} from 'lucide-react';
import {APP_VERSION,edition} from '../version';
import {t} from '../i18n';
/** Identificação da edição. O texto só abre quando a pessoa toca no botão. */
export function Edition(){
 const [open,set]=useState(false),button=useRef<HTMLButtonElement>(null),box=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  if(!open)return;
  const outside=(e:Event)=>{if(!(e.target instanceof Node)||!box.current?.contains(e.target))set(false)};
  const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'){set(false);button.current?.focus({preventScroll:true})}};
  window.addEventListener('pointerdown',outside,true);window.addEventListener('keydown',escape,true);
  return()=>{window.removeEventListener('pointerdown',outside,true);window.removeEventListener('keydown',escape,true)};
 },[open]);
 return <div className="edition" ref={box} data-open={open}><span title={APP_VERSION}>{edition(APP_VERSION)}</span><button ref={button} onClick={()=>set(x=>!x)} aria-label={t('Sobre a Centauro Edition')} aria-expanded={open} aria-controls="tribute"><Info size={17}/></button><i/><i/><i/><div id="tribute" aria-hidden={!open}><b>{t('Sobre esta edição')}</b>{t('Em homenagem às máquinas que trabalharam lado a lado conosco nessa obra.')}</div></div>
}
