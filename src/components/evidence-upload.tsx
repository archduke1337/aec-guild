"use client";
import {useRef,useState,type FormEvent} from "react";
import {useRouter} from "next/navigation";
import {Button} from "@heroui/react";
export function EvidenceUpload({checkId}:{checkId:string}){
  const router=useRouter(),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),running=useRef(false);
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(running.current)return;
    const file=new FormData(e.currentTarget).get("pdf");if(!(file instanceof File)||file.type!=="application/pdf"||file.size>3145728||!file.size){setMessage("Choose one PDF no larger than 3 MB.");return;}
    running.current=true;setBusy(true);setMessage("");
    try{
      const response=await fetch("/api/v1/staff/verification/"+checkId+"/evidence",{method:"POST",headers:{"Content-Type":"application/pdf"},body:file,credentials:"same-origin",cache:"no-store"});
      const result=await response.json();
      if(response.ok&&result.ok===true){setMessage("File recorded. It remains inaccessible until scanner approval.");router.refresh();}
      else setMessage(result.code==="CONFLICT"?"A different file already exists for this check. Create a new check through a manager if needed.":"Upload not confirmed. Retain the same file for retry.");
    }catch{setMessage("Upload not confirmed. Retain the same file for retry.");}
    finally{setBusy(false);running.current=false;}
  }
  return <form method="post" action={"/api/v1/staff/verification/"+checkId+"/evidence"} encType="multipart/form-data" aria-label="Upload private evidence" onSubmit={submit} className="space-y-3 rounded-md border border-guild-line bg-white p-4"><p className="text-sm">Upload only necessary approved evidence. No Aadhaar, PAN, passwords, financial or unrelated sensitive records.</p><label className="block space-y-1 text-sm font-medium"><span>PDF evidence (maximum 3 MB)</span><input required name="pdf" type="file" accept="application/pdf,.pdf" disabled={busy} className="block w-full rounded-md border border-guild-control p-3 text-sm"/></label><Button type="submit" isDisabled={busy}>{busy?"Uploading…":"Upload to quarantine"}</Button>{message&&<p role="status" className="text-sm">{message}</p>}</form>;
}
