"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
const roles=["manager","recruiter","verifier","publisher","finance"];
export function StaffLifecycleControls({id,role}:{id:string;role?:string}){
  const router=useRouter(),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
  return <div className="w-full border-t pt-3"><form className="flex flex-wrap items-center gap-2" onSubmit={async event=>{
    event.preventDefault();if(busy)return;setBusy(true);setMessage("");
    const body=new URLSearchParams();
    for(const [key,value] of new FormData(event.currentTarget))if(typeof value==="string")body.set(key,value);
    try{
      const response=await fetch("/api/v1/staff/lifecycle",{method:"POST",body});
      const result=await response.json();if(!response.ok||!result.ok)throw Error();
      setMessage("Role updated. Review the account before reactivating access.");router.refresh();
    }catch{setMessage("Change not confirmed. Review the account; an operator may need to reconcile a pending operation.");}
    finally{setBusy(false);}
  }}>
    <input type="hidden" name="action" value="role"/><input type="hidden" name="userId" value={id}/>
    <label className="text-sm">New role <select name="role" required defaultValue="" className="rounded border p-2"><option disabled value="">Select role</option>{roles.filter(r=>r!==role).map(r=><option key={r} value={r}>{r}</option>)}</select></label>
    <label className="flex items-center gap-2 text-xs"><input type="checkbox" name="attested" required value="yes"/>I reviewed assigned work and handoff.</label>
    <button disabled={busy} className="rounded-md border px-3 py-2 text-sm font-semibold">{busy?"Working…":"Replace role"}</button>
  </form>{message&&<p role="status" className="mt-2 text-sm">{message}</p>}</div>;
}
