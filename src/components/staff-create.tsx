"use client";
import {useState} from "react";
import {Button} from "@heroui/react";
import {useRouter} from "next/navigation";
const field="mt-2 w-full rounded-md border border-guild-control bg-white px-3 py-3";
export function StaffCreate(){
  const [busy,setBusy]=useState(false),[message,setMessage]=useState("");
  const router=useRouter();
  return <section className="mt-8 rounded-lg border border-guild-line bg-white p-5">
    <h2 className="text-xl font-semibold">Create staff account</h2>
    <p className="mt-2 text-sm text-guild-muted">Set a strong initial password and share it privately. Staff sign in directly with email and password. Only a project operator can reset passwords in Appwrite.</p>
    <form className="mt-5 space-y-4" onSubmit={async event=>{
      event.preventDefault();if(busy)return;
      const form=event.currentTarget,body=new URLSearchParams();
      for(const [key,value] of new FormData(form))if(typeof value==="string")body.set(key,value);
      setBusy(true);setMessage("");
      try{
        const response=await fetch("/api/v1/staff/create",{method:"POST",body});
        if(response.status!==201)throw Error(response.status===409?"That email already has an account.":"Account creation could not be confirmed. Review the directory before retrying.");
        form.reset();setMessage("Staff account created. The employee can sign in.");router.refresh();
      }catch(error){setMessage(error instanceof Error?error.message:"Account creation could not be confirmed.");}
      finally{const password=form.elements.namedItem("password");if(password instanceof HTMLInputElement)password.value="";setBusy(false);}
    }}>
      <label className="block text-sm font-semibold">Name<input name="name" required maxLength={120} className={field}/></label>
      <label className="block text-sm font-semibold">Email<input name="email" type="email" required maxLength={254} autoComplete="off" className={field}/></label>
      <label className="block text-sm font-semibold">Role<select name="role" required className={field}><option value="recruiter">Recruiter</option><option value="manager">Manager</option><option value="verifier">Verifier</option><option value="publisher">Publisher</option><option value="finance">Finance</option></select></label>
      <label className="block text-sm font-semibold">Initial password<input name="password" type="password" required minLength={12} maxLength={256} autoComplete="new-password" className={field}/></label>
      <Button type="submit" isDisabled={busy}>{busy?"Creating…":"Create staff account"}</Button>
    </form>
    {message&&<p role="status" className="mt-4 text-sm">{message}</p>}
  </section>;
}
