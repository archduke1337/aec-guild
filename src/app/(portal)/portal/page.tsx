import Link from "next/link";
import { Wordmark } from "@/components/public-shell";
export const metadata={title:"Sign in"};
export default function Page(){
  return <main className="mx-auto max-w-4xl px-5 py-12">
    <Wordmark/>
    <h1 className="mt-8 text-3xl font-semibold tracking-tight">Choose your account</h1>
    <p className="mt-3 text-guild-muted">Access the workspace that matches your role.</p>
    <div className="mt-8 grid gap-4 sm:grid-cols-3">
      {[
        {title:"Candidate",description:"Manage your recruitment profile and applications.",href:"/portal/candidate/login",register:"/portal/candidate/register"},
        {title:"Employer",description:"Manage your own hiring requests and account.",href:"/portal/employer/login",register:"/portal/employer/register"},
        {title:"Staff",description:"Access the AEC Guild operations workspace.",href:"/workspace/login"},
      ].map(item=><section key={item.title} className="flex flex-col rounded-lg border border-guild-line bg-white p-5"><h2 className="text-lg font-semibold">{item.title}</h2><p className="mt-2 flex-1 text-sm text-guild-muted">{item.description}</p><Link href={item.href} className="mt-5 rounded-md bg-guild-primary px-4 py-3 text-center text-sm font-semibold text-white">Sign in</Link>{item.register&&<Link href={item.register} className="mt-3 text-center text-sm underline">Create account</Link>}</section>)}
    </div>
  </main>;
}
