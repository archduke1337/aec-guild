"use client";
import { useState } from "react";
import { Button } from "@heroui/react";
const field="mt-2 w-full rounded-md border border-guild-control bg-white px-3 py-3";
export function StaffInvite(){
  const [busy,setBusy]=useState(false),[code,setCode]=useState(""),[message,setMessage]=useState("");
  return <section className="mt-8 rounded-lg border border-guild-line bg-white p-5"><h2 className="text-xl font-semibold">Invite staff</h2><p className="mt-2 text-sm text-guild-muted">Invite an employee without email delivery. Share the one-time code privately. The invitation expires after 24 hours.</p>
  <form className="mt-5 space-y-4" onSubmit={async event=>{event.preventDefault();if(busy)return;setBusy(true);setCode("");setMessage("");const form=new FormData(event.currentTarget);const body=new URLSearchParams();for(const [key,value] of form)if(typeof value==="string")body.set(key,value);try{const result=await fetch("/api/v1/staff/invite",{method:"POST",body});const data=await result.json();if(!result.ok||!data.ok||typeof data.code!=="string")throw Error();setCode(data.code);setMessage("Invitation created. Copy and share the code now.");}catch{setMessage("Invitation could not be confirmed. Check whether the email already exists before retrying.");}finally{setBusy(false);}}}>
  <label className="block text-sm font-semibold">Name<input name="name" required maxLength={120} className={field}/></label>
  <label className="block text-sm font-semibold">Email<input name="email" type="email" required maxLength={254} className={field}/></label>
  <label className="block text-sm font-semibold">Role<select name="role" required className={field}><option value="recruiter">Recruiter</option><option value="manager">Manager</option><option value="verifier">Verifier</option><option value="publisher">Publisher</option><option value="finance">Finance</option></select></label><Button type="submit" isDisabled={busy}>{busy?"Creating…":"Create invitation"}</Button></form>
  {message&&<p role="status" className="mt-4 text-sm">{message}</p>}
  {code&&<div className="mt-3 space-y-2"><label htmlFor="invite-code" className="text-sm font-semibold">One-time invitation code</label><input id="invite-code" readOnly value={code} className={field}/><p className="text-sm">Activation page: /workspace/activate</p><Button variant="outline" onPress={()=>navigator.clipboard.writeText(code).then(()=>setMessage("Copied. Share it privately.")).catch(()=>setMessage("Please select and copy the code manually."))}>Copy code</Button></div>}
  </section>;
}
