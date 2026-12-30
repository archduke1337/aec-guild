import Link from "next/link";
import { Button } from "@heroui/react";
import { Wordmark } from "./public-shell";
import type { PortalKind } from "@/server/portals/session";
import { getAuthConfig } from "@/config/appwrite-env";
const field="mt-2 w-full rounded-md border border-guild-control bg-white px-3 py-3";
export function PortalAuth({kind,register,notice}:{kind:PortalKind;register?:boolean;notice?:string}){
  const title=kind==="candidate"?"Candidate":"Employer",root="/portal/"+kind;
  const available=!!getAuthConfig(process.env)&&!!process.env.APPWRITE_API_KEY;
  return <main className="mx-auto max-w-lg px-6 py-12"><Wordmark/><h1 className="mt-10 text-3xl font-semibold tracking-tight">{title} {register?"registration":"sign-in"}</h1>
    {notice&&<p role="status" className="mt-5 rounded-md border border-guild-line bg-white p-3 text-sm">{notice==="limited"?"Too many attempts. Try again later.":notice==="signed-out"?"Signed out.":notice==="logout-local"?"Signed out locally; remote revocation not confirmed.":"Unable to continue. Check your credentials and account type. If registration partially succeeded, try signing in."}</p>}
    {available?<form action={"/api/v1/portal/"+kind} method="post" className="mt-8 space-y-4"><input type="hidden" name="step" value={register?"register":"login"}/>{register&&<label className="block text-sm font-semibold">Full name<input name="name" required maxLength={120} autoComplete="name" className={field}/></label>}<label className="block text-sm font-semibold">Email<input name="email" type="email" autoComplete="username" required maxLength={254} className={field}/></label><label className="block text-sm font-semibold">Password<input name="password" type="password" autoComplete={register?"new-password":"current-password"} required minLength={register?12:8} maxLength={256} className={field}/></label>
    {register&&<label className="flex items-start gap-2 text-sm text-guild-muted"><input type="checkbox" name="acknowledge" value="yes" required className="mt-1"/>I understand this creates a private account. My email is not verified; password recovery is currently unavailable. Recruitment submissions require separate consent.</label>}
    <Button type="submit" className="w-full">{register?"Create account":"Sign in"}</Button></form>:<p className="mt-6 text-sm">Account access is currently unavailable.</p>}
    {available&&<Link href={root+(register?"/login":"/register")} className="mt-6 block text-sm underline">{register?"Already registered? Sign in":"Create an account"}</Link>}
    <Link href="/portal" className="mt-6 inline-block text-sm underline">Choose a different account type</Link></main>;
}
