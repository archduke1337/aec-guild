import Link from "next/link";
import {notFound} from "next/navigation";
import {getCheck} from "@/server/verification/views";
import {RecruitmentAction} from "@/components/recruitment-action";
import {EvidenceUpload} from "@/components/evidence-upload";
import {methods,outcomes} from "@/domains/verification/contracts";
import {options,labelState,reason} from "@/components/recruitment-controls";
export const metadata={title:"Verification check"};
const reference={name:"reference",label:"Verified internal request reference (no personal data)",max:36};
export default async function Page({params}:{params:Promise<{id:string}>}){
  const row=await getCheck((await params).id);if(!row)notFound();
  const base={id:row.id,revision:row.revision,endpoint:"/api/v1/staff/verification" as const};
  return <section><Link className="text-sm underline" prefetch={false} href="/workspace/verification">Back to checks</Link><h1 className="mt-5 text-3xl font-semibold break-words">{labelState(row.type)} check</h1><p className="mt-3">{row.candidate}</p><div className="mt-6 space-y-3 rounded-md border border-guild-line bg-white p-5"><p className="capitalize">Status: {labelState(row.status)}</p><p>Consent validity ends {new Date(row.expiresAt).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})} IST</p>{row.completedAt&&<p>Outcome recorded {new Date(row.completedAt).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})} IST</p>}{row.method&&<p>Method: {labelState(row.method)}</p>}{row.evidenceRef&&<p>Evidence reference: {row.evidenceRef}</p>}{row.reason&&<p className="break-words">{row.reason}</p>}{row.scanStatus&&<p className="capitalize">File: {labelState(row.scanStatus)}</p>}{row.canDownload&&<a href={"/api/v1/staff/verification/"+row.id+"/evidence"} className="underline">Download approved PDF</a>}</div>
  <div className="mt-6 grid gap-4 lg:grid-cols-2">
    {row.verifier&&row.storedStatus==="pending"&&<RecruitmentAction key={"start"+row.revision} {...base} action="start_check" label="Start independent review"/>}
    {row.canUpload&&<EvidenceUpload key={row.id+":"+row.revision} checkId={row.id}/>}
    {row.verifier&&row.storedStatus==="reviewing"&&<RecruitmentAction key={"complete"+row.revision} {...base} action="complete_check" label="Record outcome" fields={[{name:"target",label:"Check outcome",kind:"select",options:options([...outcomes])},{name:"method",label:"Independent review method",kind:"select",options:options([...methods])},{name:"evidenceRef",label:"Approved evidence record reference (opaque internal ID)",max:36},reason,{name:"attested",kind:"checkbox",label:"I independently performed the approved check and recorded its supporting evidence; the result covers this check only."}]} help="An attached PDF must be scanner-approved for verified or failed outcomes. Without a file, use an independently documented approved evidence reference."/>}
    {row.canRevoke&&<RecruitmentAction key={"revoke"+row.revision} {...base} action="revoke_check" label="Revoke outcome / cancel check" fields={[reference,reason,{name:"attested",kind:"checkbox",label:"I independently reviewed this correction or cancellation request."}]} help="Preserve history; a new check is required for re-verification."/>}
    {row.canWithdraw&&<RecruitmentAction key={"withdraw"+row.revision} {...base} action="withdraw_check_consent" label="Record verified consent withdrawal" fields={[reference,{name:"attested",kind:"checkbox",label:"I independently verified this candidate's specific verification consent withdrawal request."}]} help="Stops access even after an outcome was recorded. No automatic deletion or recall of prior exports."/>}
  </div></section>;
}
