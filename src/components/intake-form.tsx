"use client";

import { useCallback,useRef,useState,type FormEvent,type ReactNode } from "react";
import Link from "next/link";
import { Button } from "@heroui/react";
import { specialisms } from "@/config/specialisms";
import { intakeSchemas,type IntakeKind } from "@/domains/intake/schemas";
import { challengeActions } from "@/domains/intake/contracts";
import { TurnstileWidget } from "./turnstile-widget";

const inputClass="w-full rounded-md border border-guild-control bg-white px-3 py-3 text-base text-guild-ink focus:border-guild-accent";
function Field({id,label,hint,children}:{id:string;label:string;hint?:string;children:ReactNode}){
  return <div className="min-w-0"><label htmlFor={id} className="mb-2 block text-sm font-semibold text-guild-ink">{label}</label>{children}{hint&&<p className="mt-1 text-xs text-guild-muted" id={id+"-hint"}>{hint}</p>}</div>;
}
function TextField({name,label,type="text",required=true,maxLength=120,autoComplete,hint,value}:{name:string;label:string;type?:string;required?:boolean;maxLength?:number;autoComplete?:string;hint?:string;value?:string}){
  return <Field id={name} label={label} hint={hint}><input className={inputClass} id={name} name={name} type={type} required={required} maxLength={maxLength} autoComplete={autoComplete} defaultValue={value} readOnly={value!==undefined} aria-describedby={hint?name+"-hint":undefined}/></Field>;
}
function SelectField({name,label,options}:{name:string;label:string;options:ReadonlyArray<readonly [string,string]>}){
  return <Field id={name} label={label}><select className={inputClass} id={name} name={name} required defaultValue=""><option value="" disabled>Select an option</option>{options.map(([value,label])=><option value={value} key={value}>{label}</option>)}</select></Field>;
}
function NumberField({name,label,min,max,required=true}:{name:string;label:string;min:number;max:number;required?:boolean}){
  return <Field id={name} label={label}><input className={inputClass} id={name} name={name} type="number" inputMode="numeric" min={min} max={max} step={1} required={required}/></Field>;
}
type Props={kind:IntakeKind;policyVersion:string;policyUrl:string;siteKey:string;jobSlug?:string;account?:{kind:"candidate"|"employer";email:string}};
const titles:Record<IntakeKind,string>={employer:"Hire talent",professional:"Join the talent network",contact:"Contact AEC Guild"};
const purposes:Record<IntakeKind,string>={
  employer:"I agree to AEC Guild processing the information I provide to assess and respond to my hiring requirement.",
  professional:"I agree to AEC Guild processing my information to review my registration and contact me about relevant recruitment opportunities. This is not permission to share my profile with any employer.",
  contact:"I agree to AEC Guild processing my information to respond to my inquiry or review my privacy request.",
};

function collect(form:FormData,kind:IntakeKind,policyVersion:string){
  const str=(name:string)=>String(form.get(name)??"").trim();
  const optional=(name:string)=>str(name)||undefined;
  const number=(name:string)=>str(name)===""?undefined:Number(str(name));
  const base={email:str("email"),consent:form.get("consent")==="on",policyVersion};
  if(kind==="employer")return {...base,companyName:str("companyName"),contactName:str("contactName"),designation:optional("designation"),phone:str("phone"),discipline:str("discipline"),roleTitle:str("roleTitle"),openings:number("openings"),city:str("city"),experienceMinMonths:number("experienceMinMonths"),experienceMaxMonths:number("experienceMaxMonths"),urgency:str("urgency"),marketingConsent:form.get("marketingConsent")==="on"};
  if(kind==="professional")return {...base,fullName:str("fullName"),phone:str("phone"),city:str("city"),discipline:str("discipline"),experienceMonths:number("experienceMonths"),availability:str("availability"),portfolioUrl:optional("portfolioUrl"),marketingConsent:form.get("marketingConsent")==="on"};
  const category=str("category");
  return {...base,name:str("name"),phone:optional("phone"),category,message:str("message"),...(category==="privacy_withdrawal"?{relatedRef:optional("relatedRef"),privacyPurpose:optional("privacyPurpose")}:{})};
}
export function IntakeForm({kind,policyVersion,policyUrl,siteKey,jobSlug,account}:Props){
  const endpoint=account?"/api/v1/portal/"+account.kind+"/intake":jobSlug?"/api/v1/jobs/"+encodeURIComponent(jobSlug)+"/apply":"/api/v1/intake/"+kind;
  const [token,setToken]=useState<string|null>(null);
  const [reset,setReset]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState(""),[receipt,setReceipt]=useState<string|null>(null);
  const [category,setCategory]=useState("");
  const attempt=useRef<{payload:string;key:string}|null>(null),submitting=useRef(false);
  const onToken=useCallback((value:string|null)=>setToken(value),[]);
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(submitting.current||!token)return;
    setError("");
    const payload=collect(new FormData(event.currentTarget),kind,policyVersion);
    const fingerprint=JSON.stringify(payload);
    if(attempt.current?.payload!==fingerprint)attempt.current={payload:fingerprint,key:crypto.randomUUID()};
    const parsed=intakeSchemas[kind].safeParse({...payload,idempotencyKey:attempt.current.key});
    if(!parsed.success){setError("Check the required fields, email, phone, experience and consent before submitting.");return;}
    submitting.current=true;setBusy(true);
    try{
      const response=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({payload:parsed.data,challengeToken:token}),cache:"no-store",credentials:"same-origin",signal:AbortSignal.timeout(20000)});
      const result=await response.json();
      if(response.ok&&result?.ok===true&&typeof result.referenceId==="string"&&/^AG-[a-f0-9-]{36}$/i.test(result.referenceId)){
        attempt.current=null;setReceipt(result.referenceId);
      }else {
        const allowedMessages:Record<string,string>={
          POLICY_CHANGED:"The consent notice changed. Reload the page and review it.",
          RATE_LIMITED:"Too many submissions. Please try again later.",
          CHALLENGE:"Complete the verification again.",
          VALIDATION:"Please check the form details.",
          CONFLICT:"Your submission key has already been used for different details. Reload or revise your form before submitting again.",
          TEMPORARY_FAILURE:"We could not confirm your submission. Keep your details unchanged and retry.",
          INTAKE_UNAVAILABLE:"Submissions are temporarily unavailable.",
          JOB_UNAVAILABLE:"This opening is no longer accepting applications. Return to the job board.",
        };
        setError(typeof result?.code==="string"&&Object.hasOwn(allowedMessages,result.code)?allowedMessages[result.code]:"We could not confirm your submission. Try again without changing your details.");
      }
    }catch{setError("We could not confirm your submission. Check your connection and retry without changing your details.");}
    finally{setToken(null);setReset(value=>value+1);submitting.current=false;setBusy(false);}
  }
  if(receipt)return <section role="status" className="rounded-md border border-guild-line bg-white p-6 sm:p-8">
    <h2 className="text-2xl font-semibold tracking-tight">Submission received.</h2>
    <p className="mt-3 text-sm text-guild-muted">Your details were saved for review. Keep this reference for any follow-up. It does not indicate acceptance, placement or a verified profile.</p>
    <p className="mt-5 text-xs font-semibold uppercase tracking-wide text-guild-muted">Reference</p>
    <p className="mt-2 break-all font-mono text-sm font-semibold" data-testid="intake-receipt">{receipt}</p>
    <p className="mt-4 text-sm text-guild-muted">We do not confirm that an email has been sent. For corrections or privacy requests, use the contact form.</p>
    <Link href={account?"/portal/"+account.kind:"/contact"} className="mt-6 inline-block text-sm underline">{account?"Return to dashboard":"Contact AEC Guild"}</Link>
  </section>;
  return <form method="post" action={endpoint} onSubmit={submit} className="rounded-md border border-guild-line bg-white p-5 sm:p-8" aria-label={jobSlug?"Job application form":titles[kind]+" form"}>
    <fieldset disabled={busy} className="space-y-6">
      <legend className="sr-only">{titles[kind]} details</legend>
      {kind==="employer"?<>
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField name="companyName" label="Company name" autoComplete="organization"/>
          <TextField name="contactName" label="Contact name" autoComplete="name"/>
          <TextField name="designation" label="Designation (optional)" required={false} autoComplete="organization-title"/>
          <TextField name="email" label="Work email" type="email" maxLength={254} autoComplete="email" value={account?.email}/>
          <TextField name="phone" label="Phone number" type="tel" maxLength={20} autoComplete="tel"/>
          <TextField name="city" label="Hiring location"/>
        </div>
        <div className="border-t border-guild-line pt-6">
          <h2 className="mb-4 text-xl font-semibold">Role requirements</h2>
          <div className="grid gap-5 sm:grid-cols-2">
            <SelectField name="discipline" label="Discipline" options={specialisms.map(s=>[s.slug,s.name] as const)}/>
            <TextField name="roleTitle" label="Role title"/>
            <NumberField name="openings" label="Openings" min={1} max={100}/>
            <SelectField name="urgency" label="Hiring timeline" options={[["immediate","As soon as possible"],["within_month","Within a month"],["flexible","Flexible"]]}/>
            <NumberField name="experienceMinMonths" label="Minimum experience, months (optional)" min={0} max={600} required={false}/>
            <NumberField name="experienceMaxMonths" label="Maximum experience, months (optional)" min={0} max={600} required={false}/>
          </div>
        </div>
      </>:kind==="professional"?
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField name="fullName" label="Full name" autoComplete="name"/>
          <TextField name="email" label="Email" type="email" maxLength={254} autoComplete="email" value={account?.email}/>
          <TextField name="phone" label="Phone number" type="tel" maxLength={20} autoComplete="tel"/>
          <TextField name="city" label="Current city" autoComplete="address-level2"/>
          <SelectField name="discipline" label="Primary discipline" options={specialisms.map(s=>[s.slug,s.name] as const)}/>
          <NumberField name="experienceMonths" label="Relevant experience (months)" min={0} max={600}/>
          <SelectField name="availability" label="Availability" options={[["available_now","Available now"],["notice_period","Serving notice period"],["exploring","Exploring opportunities"]]}/>
          <TextField name="portfolioUrl" label="Portfolio link (optional)" type="url" maxLength={2048} required={false} hint="HTTPS link only. Do not upload sensitive documents."/>
        </div>:<>
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField name="name" label="Name" autoComplete="name"/>
          <TextField name="email" label="Email" type="email" maxLength={254} autoComplete="email" value={account?.email}/>
          <TextField name="phone" label="Phone (optional)" type="tel" maxLength={20} required={false} autoComplete="tel"/>
          <Field id="category" label="Inquiry type"><select className={inputClass} id="category" name="category" required value={category} onChange={event=>setCategory(event.target.value)}><option value="" disabled>Select an option</option><option value="general">General inquiry / correction</option><option value="hiring">Hiring inquiry</option><option value="privacy_withdrawal">Withdraw consent</option></select></Field>
        </div>
        {category==="privacy_withdrawal"&&<div className="grid gap-5 sm:grid-cols-2"><TextField name="relatedRef" label="Original submission reference" maxLength={39} hint="Use the reference from your original receipt."/><SelectField name="privacyPurpose" label="Consent to withdraw" options={[["recruitment_processing","Recruitment processing"],["hiring_request_processing","Hiring request processing"],["marketing","Marketing updates"]]}/><p className="text-sm text-guild-muted sm:col-span-2">We will verify your identity before changing a consent record. Submitting this request does not automatically withdraw consent.</p></div>}
        <Field id="message" label="Message" hint="Do not include identity documents, passwords or financial information."><textarea className={inputClass+" min-h-28"} id="message" name="message" minLength={10} maxLength={1500} required aria-describedby="message-hint"/></Field>
      </>}
      <div className="space-y-4 border-t border-guild-line pt-6">
        <h2 className="text-xl font-semibold">Your consent</h2>
        <p className="text-sm leading-relaxed text-guild-muted">Read the <a href={policyUrl} target="_blank" rel="noopener noreferrer" className="font-semibold underline">privacy notice</a> (version {policyVersion}) before continuing.</p>
        <label className="flex items-start gap-3 text-sm leading-relaxed"><input name="consent" type="checkbox" required className="mt-1 size-5 shrink-0 accent-guild-accent"/><span>{jobSlug?"I agree to AEC Guild processing my details to review this application and contact me about recruitment. This does not authorize sharing my profile with an employer.":purposes[kind]} (Required)</span></label>
        {kind!=="contact"&&<label className="flex items-start gap-3 text-sm leading-relaxed"><input name="marketingConsent" type="checkbox" className="mt-1 size-5 shrink-0 accent-guild-accent"/><span>I would also like to receive marketing updates. (Optional)</span></label>}
      </div>
    </fieldset>
    <div className="mt-6 space-y-4">
      <TurnstileWidget siteKey={siteKey} action={jobSlug?"job_application":challengeActions[kind]} onToken={onToken} reset={reset}/>
      {error&&<p role="alert" className="rounded-md border border-guild-warning-line bg-guild-warning-bg p-3 text-sm text-guild-warning">{error}</p>}
      <Button type="submit" isDisabled={busy||!token} className="w-full sm:w-auto">{busy?"Submitting…":kind==="employer"?"Submit requirement":kind==="professional"?(jobSlug?"Submit application":"Submit registration"):"Send inquiry"}</Button>
    </div>
  </form>;
}
