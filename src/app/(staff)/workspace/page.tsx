import Link from "next/link";
import {redirect} from "next/navigation";
import {currentStaff} from "@/server/auth/session";
import {workspaceModules} from "@/config/workspace-modules";
export default async function Page(){
  const session=await currentStaff();
  if(session.status!=="authenticated")redirect("/workspace/login");
  const actor=session.actor,modules=workspaceModules(actor,process.env);
  return <section><h1 className="text-3xl font-semibold tracking-tight">Welcome, {actor.displayName}</h1><p className="mt-3 text-guild-muted">Your workspace is determined by your current staff membership and permissions.</p>
    <div className="mt-8 grid gap-4 sm:grid-cols-2">
      {modules.map(m=><Link key={m.path} prefetch={false} href={"/workspace/"+m.path} className="rounded-md border border-guild-line bg-white p-5 hover:border-guild-accent"><h2 className="font-semibold">{m.label}</h2><p className="mt-2 text-sm text-guild-muted">{m.description}</p></Link>)}
    </div>
    {!modules.length&&<p className="mt-6 rounded-md border border-guild-line bg-white p-4 text-sm">No operational modules are available for your current role yet.</p>}
  </section>;
}
