import Link from "next/link";
import { notFound } from "next/navigation";
import { getLead } from "@/server/repositories/leads";
export const metadata={title:"Lead detail"};
export default async function Page({params}:{params:Promise<{id:string}>}){
  const lead=await getLead((await params).id);
  if(!lead)notFound();
  const fields=[["Contact",lead.contactName],["Email",lead.email],["Phone",lead.phone],["Role",lead.roleTitle],["Location",lead.city],["Openings",String(lead.openings)],["Urgency",lead.urgency],["Status",lead.status]];
  return <section><Link prefetch={false} href="/workspace/leads" className="text-sm underline">Back to leads</Link><h1 className="mt-5 break-words text-3xl font-semibold tracking-tight">{lead.companyName}</h1><dl className="mt-6 grid gap-5 rounded-md border border-[#d8dfd8] bg-white p-5 sm:grid-cols-2">{fields.map(([title,value])=><div className="min-w-0" key={title}><dt className="text-sm text-[#566560]">{title}</dt><dd className="mt-1 break-words font-semibold">{value}</dd></div>)}</dl></section>;
}
