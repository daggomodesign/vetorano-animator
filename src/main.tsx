import { Component,StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import "./brand/dm-sans.css";
import "./brand/identity.css";
import App from "./App";

class Recovery extends Component<{children:React.ReactNode}>{
 state={failed:false,info:''};
 static getDerivedStateFromError(e:any){return {failed:true,info:String(e?.message||e)+'\n'+String(e?.stack||'').slice(0,900)}}
 componentDidCatch(_e:any,i:any){this.setState((s:any)=>({info:s.info+'\n'+String(i?.componentStack||'').slice(0,500)}))}
 render(){const en=document.documentElement.lang==='en';return this.state.failed?<div role="alert" style={{padding:24}}><p>{en?'The editor could not display this screen. Reload and check Versions and recovery.':'Não foi possível mostrar este ecrã. Recarregue o editor e verifique «Versões e recuperação».'}</p><pre style={{whiteSpace:'pre-wrap',wordBreak:'break-all',fontSize:11,userSelect:'text'}}>{this.state.info}</pre><button className="btn pri" onClick={()=>location.reload()}>{en?'Reload':'Recarregar'}</button></div>:this.props.children}
}
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Recovery><App /></Recovery>
  </StrictMode>
);
