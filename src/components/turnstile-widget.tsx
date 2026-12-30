"use client";

import { useEffect,useRef,useState } from "react";
import Script from "next/script";
type TurnstileAPI={
  render:(container:HTMLElement,options:Record<string,unknown>)=>string;
  reset:(id:string)=>void;
  remove:(id:string)=>void;
};
declare global { interface Window {turnstile?:TurnstileAPI} }

export function TurnstileWidget({siteKey,action,onToken,reset}:{siteKey:string;action:string;onToken:(value:string|null)=>void;reset:number}){
  const container=useRef<HTMLDivElement>(null),widget=useRef<string|null>(null);
  const [ready,setReady]=useState(false);
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    if(!ready||!container.current||!window.turnstile)return;
    const api=window.turnstile;
    let disposed=false;
    queueMicrotask(()=>{
      if(disposed||!container.current)return;
      try{
      widget.current=api.render(container.current,{sitekey:siteKey,action,theme:"light",size:"flexible",
        callback:(token:string)=>{setFailed(false);onToken(token);},
        "expired-callback":()=>onToken(null),
        "timeout-callback":()=>{setFailed(true);onToken(null);},
        "error-callback":()=>{setFailed(true);onToken(null);},
      });
    }catch{setFailed(true);onToken(null);}
    });
    return ()=>{disposed=true;if(widget.current){try{api.remove(widget.current);}catch{/* no remaining widget */}widget.current=null;}};
  },[ready,siteKey,action,onToken]);
  useEffect(()=>{
    if(reset>0&&widget.current){try{window.turnstile?.reset(widget.current);}catch{queueMicrotask(()=>setFailed(true));}}
  },[reset,onToken]);
  return <div className="space-y-2">
    <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" strategy="afterInteractive" onReady={()=>setReady(true)} onError={()=>{setFailed(true);onToken(null);}}/>
    <div ref={container} className="min-h-[65px] w-full" aria-label="Spam prevention verification"/>
    {failed&&<p role="status" className="text-sm text-guild-warning">Verification could not load or expired. <button type="button" className="underline" onClick={()=>{if(widget.current)window.turnstile?.reset(widget.current);else window.location.reload();setFailed(false);}}>Try again</button>.</p>}
    {!ready&&!failed&&<p className="text-sm text-guild-muted">Loading verification…</p>}
  </div>;
}
