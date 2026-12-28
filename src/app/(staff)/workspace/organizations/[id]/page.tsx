import Link from "next/link";
import { notFound } from "next/navigation";
import { getOrganization } from "@/server/recruitment/views";
export const metadata={title:"Organization"};
export default async function Page({params}:{params:Promise<{id:string}>}){
  const org=await getOrganization((await params).id);
  if(!org)notFound();
  return <section><Link prefetch={false} className="text-sm underline" href="/workspace/requirements">Back to mandates</Link><h1 className="mt-5 break-words text-3xl font-semibold">{org.name}</h1><dl className="mt-6 grid gap-5 rounded-md border border-[#d8dfd8] bg-white p-5 sm:grid-cols-2"><div><dt className="text-sm text-[#566560]">Location</dt><dd className="font-semibold">{org.city}</dd></div><div><dt className="text-sm text-[#566560]">Legitimacy review</dt><dd className="font-semibold capitalize">{org.status}</dd></div></dl><div className="mt-6 flex flex-wrap gap-4"><Link prefetch={false} className="underline" href={"/workspace/requirements/"+org.requirementId}>Related mandate and approval</Link><Link prefetch={false} className="underline" href={"/workspace/leads/"+org.leadId}>Consented employer contact</Link></div><p className="mt-4 text-sm text-[#566560]">Private organization record. Review status is not a public verification badge.</p></section>;
}
