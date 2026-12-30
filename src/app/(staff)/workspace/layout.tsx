import type { ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Wordmark } from "@/components/public-shell";
import { currentStaff } from "@/server/auth/session";
import { authorize } from "@/server/authorization/policy";
import { workspaceModules } from "@/config/workspace-modules";
export const dynamic="force-dynamic";
export const metadata={title:"Staff workspace",robots:{index:false,follow:false}};
export default async function WorkspaceLayout({children}:{children:ReactNode}) {
  const session=await currentStaff();
  if(session.status!=="authenticated" || !authorize(session.actor,"workspace.enter")) redirect("/workspace/login");
  const actor=session.actor;
  const modules=workspaceModules(actor,process.env);
  return <div className="min-h-screen">
    <a href="#workspace-main" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:bg-white focus:p-2">Skip to workspace content</a>
    <header className="border-b border-guild-line bg-white"><div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-4"><Wordmark/><form action="/api/v1/auth/logout" method="post"><button type="submit" className="rounded-md border border-guild-control px-4 py-2 text-sm font-semibold hover:bg-guild-soft">Sign out</button></form></div></header>
    <div className="mx-auto grid max-w-6xl gap-6 px-5 py-8 md:grid-cols-[200px_1fr] md:gap-10">
      <aside className="min-w-0"><p className="text-xs font-semibold uppercase tracking-wider text-guild-muted">Workspace</p><nav aria-label="Staff navigation" className="mt-3 flex flex-wrap gap-2 md:flex-col">
        <Link prefetch={false} className="rounded-md px-3 py-2 text-sm font-semibold hover:bg-white" href="/workspace">Overview</Link>
        {modules.map(m=><Link key={m.path} prefetch={false} className="rounded-md px-3 py-2 text-sm font-semibold hover:bg-white" href={"/workspace/"+m.path}>{m.label}</Link>)}
      </nav><div className="mt-5 border-t border-guild-line pt-4 text-sm"><p className="break-words font-semibold">{actor.displayName}</p><p className="mt-1 break-words text-guild-muted">{actor.roles.join(" · ")}</p></div></aside>
      <main id="workspace-main" className="min-w-0">{children}</main>
    </div>
  </div>;
}
