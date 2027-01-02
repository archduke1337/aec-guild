import Link from "next/link";
import {redirect} from "next/navigation";
import {currentStaff} from "@/server/auth/session";
import {workspaceCapabilities} from "@/config/workspace-modules";
import {staffDashboard} from "@/server/dashboard/staff";
export default async function Page(){
  const session=await currentStaff();
  if(session.status!=="authenticated")redirect("/workspace/login");
  const actor=session.actor,modules=workspaceCapabilities(actor,process.env);
  const dashboard=await staffDashboard(modules);
  return <section><h1 className="text-3xl font-semibold tracking-tight">Welcome, {actor.displayName}</h1><p className="mt-3 text-guild-muted">Roles: {actor.roles.join(" · ")}. Your workspace is determined by your current staff membership and permissions.</p>
    <div className="mt-8 grid gap-4 sm:grid-cols-2">
      {modules.map(m=>m.ready?<article key={m.path} className="rounded-md border border-guild-line bg-white p-5"><h2 className="font-semibold"><Link prefetch={false} href={"/workspace/"+m.path} className="underline">{m.label}</Link></h2><p className="mt-2 text-sm text-guild-muted">{m.description}</p>{dashboard[m.path]&&<div className="mt-4">{dashboard[m.path].state==="unavailable"?<p role="status" className="text-sm">Could not load records. Open the module to retry.</p>:dashboard[m.path].items.length?<><p className="text-xs text-guild-muted">Preview from your first page of accessible records</p><ul className="mt-2 divide-y divide-guild-line">{dashboard[m.path].items.map(row=><li key={row.id} className="py-3"><Link prefetch={false} href={row.href} className="text-sm underline">{row.label}</Link><p className="mt-1 text-xs capitalize text-guild-muted">{row.status.replaceAll("_"," ")}</p></li>)}</ul></>:<p className="text-sm text-guild-muted">No accessible records on this page.</p>}</div>}</article>:<article key={m.path} className="rounded-md border border-guild-line bg-white p-5"><h2 className="font-semibold">{m.label}</h2><p className="mt-2 text-sm text-guild-muted">{m.description}</p><p className="mt-3 text-sm font-semibold text-guild-warning">Setup required — this module has not been released.</p></article>)}
    </div>
    {!modules.length&&<p className="mt-6 rounded-md border border-guild-line bg-white p-4 text-sm">No operational modules are available for your current role yet.</p>}
  </section>;
}
