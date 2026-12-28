import Link from "next/link";
import { notFound } from "next/navigation";
import { getProfessional } from "@/server/repositories/professionals";
import { specialisms } from "@/config/specialisms";
export const metadata={title:"Candidate registration"};
export default async function Page({params}:{params:Promise<{id:string}>}){
  const row=await getProfessional((await params).id);
  if(!row)notFound();
  const fields=[["Email",row.email],["Phone",row.phone??"Not provided"],["Location",row.city],["Discipline",specialisms.find(s=>s.slug===row.discipline)?.name??"Other discipline"],["Experience",row.experienceMonths+" months"],["Availability",row.availability.replaceAll("_"," ")],["Status",row.status]];
  return <section><Link prefetch={false} className="text-sm underline" href="/workspace/professionals">Back to registrations</Link><h1 className="mt-5 break-words text-3xl font-semibold">{row.fullName}</h1>
    {row.duplicateHint&&<p role="status" className="mt-4 rounded-md border border-[#d9c7ae] bg-[#faf5ea] p-4 text-sm">Possible duplicate contact details. Review independently before linking or merging records. No profile was overwritten.</p>}
    <dl className="mt-6 grid gap-5 rounded-md border border-[#d8dfd8] bg-white p-5 sm:grid-cols-2">{fields.map(([name,value])=><div className="min-w-0" key={name}><dt className="text-sm text-[#566560]">{name}</dt><dd className="mt-1 break-words font-semibold">{value}</dd></div>)}{row.portfolioUrl&&<div className="min-w-0 sm:col-span-2"><dt className="text-sm text-[#566560]">Self-reported portfolio</dt><dd className="mt-1 break-all text-sm"><a href={row.portfolioUrl} rel="noopener noreferrer" target="_blank" className="underline">{row.portfolioUrl}</a></dd></div>}</dl>
    <p className="mt-4 text-sm text-[#566560]">Processing consent is active at the time of this request. Separate approval and specific consent are required for employer introductions.</p>
  </section>;
}
