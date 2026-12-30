"use client";
import { useRef,useState,type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@heroui/react";
import type {VerificationCommand} from "@/domains/verification/contracts";
import type { JobCommand } from "@/domains/jobs/contracts";
import type { Command } from "@/domains/recruitment/contracts";
export type ActionField={name:string;label:string;kind?:"select"|"checkbox"|"datetime"|"textarea"|"number";options?:{value:string;label:string}[];optional?:boolean;max?:number;min?:number;defaultValue?:string|number};
const messages:Record<string,string>={BLOCKED:"A required approval, active consent, assignment or workflow condition is missing. Review the latest record.",CONFLICT:"The record changed, or an equivalent record already exists. Refresh and review before retrying.",INVALID:"This change is not valid for the current state or entered values.",DENIED:"The record is no longer available within your access scope.",UNAVAILABLE:"This operation is not enabled.",UNCONFIRMED:"We could not confirm the change. Keep the details unchanged and retry, or refresh and review the actual record."};
const inputClass="w-full rounded-md border border-guild-control bg-white px-3 py-2.5 text-sm";
export function RecruitmentAction({action,id,revision,fields=[],fixed={},label,help,endpoint="/api/v1/staff/recruitment"}:{action:Command["action"]|JobCommand["action"]|VerificationCommand["action"]|"retry_intake_notification";id:string;revision:number;fields?:ActionField[];fixed?:Record<string,string|number>;label:string;help?:string;endpoint?:"/api/v1/staff/recruitment"|"/api/v1/staff/jobs"|"/api/v1/staff/verification"|"/api/v1/staff/notifications"}){
  const router=useRouter();
  const [busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[done,setDone]=useState(false);
  const attempt=useRef<{payload:string;op:string}|null>(null),running=useRef(false);
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(running.current||done)return;
    setNotice("");
    const form=e.currentTarget,values=new FormData(form),payload:Record<string,unknown>={action,id,revision,...fixed};
    for(const field of fields){
      const value=String(values.get(field.name)??"").trim();
      if(field.kind==="checkbox"){payload[field.name]=value==="on";continue;}
      if(!value&&field.optional)continue;
      if(field.kind==="datetime"){
        // Explicitly IST independent of browser/device timezone.
        const instant=Date.parse(value+":00+05:30");if(!Number.isFinite(instant)){setNotice("Enter a valid IST date and time.");return;}
        payload[field.name]=new Date(instant).toISOString();
      }else if(field.kind==="number")payload[field.name]=Number(value);
      else payload[field.name]=value;
    }
    const serialized=JSON.stringify(payload);
    if(attempt.current?.payload!==serialized)attempt.current={payload:serialized,op:crypto.randomUUID()};
    running.current=true;setBusy(true);
    try{
      const response=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},cache:"no-store",credentials:"same-origin",body:JSON.stringify({...payload,op:attempt.current.op}),signal:AbortSignal.timeout(25000)});
      const result=await response.json();
      if(response.ok&&result.ok===true&&["SAVED","REPLAYED"].includes(result.code)){
        setDone(true);setNotice("Change saved and confirmed.");router.refresh();
      }else setNotice(typeof result.code==="string"&&Object.hasOwn(messages,result.code)?messages[result.code]:messages.UNCONFIRMED);
    }catch{setNotice(messages.UNCONFIRMED);}
    finally{running.current=false;setBusy(false);}
  }
  return <form action={endpoint} method="post" onSubmit={submit} className="rounded-md border border-guild-line bg-white p-4 space-y-3" aria-label={label}>
    {help&&<p className="text-sm text-guild-muted">{help}</p>}
    <fieldset disabled={busy||done} className="space-y-3">
      {fields.map(field=><label className={field.kind==="checkbox"?"flex gap-2 items-start text-sm":"block space-y-1 text-sm font-medium"} key={field.name}>
        {field.kind==="checkbox"?<><input type="checkbox" name={field.name} required className="mt-1 size-5 shrink-0 accent-guild-accent"/><span>{field.label}</span></>:<>
          <span>{field.label}</span>
          {field.kind==="select"?<select className={inputClass} name={field.name} required={!field.optional} defaultValue={field.defaultValue??""}><option value="" disabled>Choose an option</option>{field.options?.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select>:field.kind==="textarea"?<textarea className={inputClass+" min-h-20"} name={field.name} required={!field.optional} maxLength={field.max??240} defaultValue={field.defaultValue}/>:<input className={inputClass} name={field.name} type={field.kind==="datetime"?"datetime-local":field.kind==="number"?"number":"text"} required={!field.optional} defaultValue={field.defaultValue} min={field.kind==="number"?field.min??0:undefined} max={field.kind==="number"?field.max:undefined} step={field.kind==="number"?1:undefined} maxLength={field.max??120}/>}
        </>}
      </label>)}
    </fieldset>
    {notice&&<p role="status" className="text-sm text-guild-muted">{notice}</p>}
    <Button type="submit" isDisabled={busy||done} className="w-full sm:w-auto">{busy?"Saving…":label}</Button>
  </form>;
}
