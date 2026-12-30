import {notFound} from "next/navigation";
import {Query} from "node-appwrite";
import {currentStaff} from "@/server/auth/session";
import {authorize} from "@/server/authorization/policy";
import {createRuntimeClient} from "@/server/appwrite/clients";
import {releaseStatus} from "@/config/release-status";
export const metadata={title:"System readiness"};
export const dynamic="force-dynamic";
export default async function Page(){
  const session=await currentStaff();
  if(session.status!=="authenticated"||!authorize(session.actor,"staff.manage"))notFound();
  const modules=releaseStatus(process.env);
  const probes=await Promise.all(["staff_profiles","portal_profiles","staff_invites","rate_limit_buckets"].map(async table=>{
    try{
      const {tables,databaseId}=createRuntimeClient();
      await tables.listRows({databaseId,tableId:table,queries:[Query.select(["$id"]),Query.limit(1)],total:false,ttl:0});
      return {table,ok:true};
    }catch{return {table,ok:false};}
  }));
  return <section>
    <h1 className="text-3xl font-semibold tracking-tight">System readiness</h1>
    <p className="mt-3 text-sm text-guild-muted">Configuration availability and provider read probes only. Neither is evidence of successful recruitment workflows or a release approval.</p>
    <div className="mt-6 grid gap-4 md:grid-cols-2">
      <section className="rounded-lg border border-guild-line bg-white p-5"><h2 className="font-semibold">Module release gates</h2><ul className="mt-3 divide-y">{modules.map(m=><li key={m.name} className="py-3"><div className="flex justify-between gap-2 text-sm"><span className="font-semibold">{m.name}</span><span>{m.enabled?"Configured":"Closed"}</span></div>{!m.enabled&&<p className="mt-1 text-xs text-guild-muted">{m.blocker}</p>}</li>)}</ul></section>
      <section className="rounded-lg border border-guild-line bg-white p-5"><h2 className="font-semibold">Appwrite read probes</h2><ul className="mt-3 divide-y">{probes.map(p=><li key={p.table} className="flex flex-wrap justify-between gap-2 py-3 text-sm"><span className="break-all">{p.table}</span><span>{p.ok?"Read confirmed":"Unavailable"}</span></li>)}</ul><p className="mt-4 text-sm text-guild-muted">Schema migration, authorization matrix, backup, workers and business UAT still require separate verification.</p></section>
    </div>
  </section>;
}
