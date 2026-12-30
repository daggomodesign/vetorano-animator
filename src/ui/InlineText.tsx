import {useRef,useState,useEffect} from 'react';
import {t} from '../i18n';
export function InlineText({label,value,change,commit,multi=false}:{label:string;value:string;change:(v:string)=>void;commit?:()=>void;multi?:boolean}){
 const initial=useRef(value),host=useRef<HTMLDivElement>(null),[active,set]=useState(false);
 useEffect(()=>{if(!active)return;const v=visualViewport;const fit=()=>host.current?.scrollIntoView({block:'nearest',inline:'nearest'});fit();v?.addEventListener('resize',fit);return()=>v?.removeEventListener('resize',fit)},[active]);
 function finish(cancel=false){if(cancel&&initial.current!==value)change(initial.current);(document.activeElement as HTMLElement)?.blur()}
 const Tag=multi?'textarea':'input';
 return <div ref={host} className="inlineText" onBlur={e=>{if(e.currentTarget.contains(e.relatedTarget))return;commit?.();set(false)}} onKeyDown={e=>{if(e.nativeEvent.isComposing)return;if(e.key==='Escape'){e.stopPropagation();e.preventDefault();finish(true)}else if(e.key==='Enter'&&e.target instanceof HTMLInputElement){e.preventDefault();finish()}}}>
 <label>{label}<Tag value={value} className="inp" aria-label={label} onFocus={()=>{if(!active)initial.current=value;set(true)}} onChange={e=>change(e.target.value)} /></label>
 {active&&<div className="row"><button type="button" className="btn" onMouseDown={e=>e.preventDefault()} onClick={()=>finish(true)}>{t('Cancelar')}</button><button type="button" className="btn pri" onMouseDown={e=>e.preventDefault()} onClick={()=>finish()}>{t('Confirmar')}</button></div>}</div>
}
