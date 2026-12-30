import Link from "next/link";
import { redirect } from "next/navigation";
import { Button } from "@heroui/react";
import { Wordmark } from "@/components/public-shell";
import { getAuthConfig } from "@/config/appwrite-env";
import { currentStaff } from "@/server/auth/session";
export const metadata={title:"Staff sign-in",robots:{index:false,follow:false}};
export const dynamic="force-dynamic";
const notices:Record<string,string>={
  activated:"Account activated. Sign in with your new password.",recovered:"Password reset. Sign in again with your new password.",invalid:"Enter a valid email address and password.",failed:"Could not sign in. Check your credentials or contact your administrator.",limited:"Too many sign-in attempts. Try again later.","signed-out":"You have signed out.","logout-local":"Signed out on this device. Remote revocation could not be confirmed; contact your administrator if needed.",
};
export default async function Page({searchParams}:{searchParams:Promise<{notice?:string}>}) {
  const session=await currentStaff();
  if(session.status==="authenticated") redirect("/workspace");
  const {notice}=await searchParams;
  const message=typeof notice==="string" && Object.hasOwn(notices,notice)?notices[notice]:null;
  const available=session.status!=="disabled"&&session.status!=="unavailable";
  return <main className="mx-auto max-w-lg px-6 py-12 sm:py-16">
    <Wordmark/>
    <h1 className="mt-12 text-3xl font-semibold tracking-tight">Staff workspace</h1>
    <p className="mt-3 text-guild-muted">Sign in with your approved AEC Guild staff account. Registration is invitation-only.</p>
    {message&&<p role="status" className="mt-6 rounded-md border border-guild-line bg-white p-3 text-sm">{message}</p>}
    {available?<form method="post" action="/api/v1/auth/login" className="mt-8 space-y-5">
      <div><label htmlFor="email" className="block text-sm font-semibold">Work email</label><input className="mt-2 w-full rounded-md border border-guild-control bg-white px-3 py-3" id="email" name="email" type="email" autoComplete="username" required maxLength={254}/></div>
      <div><label htmlFor="password" className="block text-sm font-semibold">Password</label><input className="mt-2 w-full rounded-md border border-guild-control bg-white px-3 py-3" id="password" name="password" type="password" autoComplete="current-password" minLength={8} maxLength={256} required/></div>
      <Button type="submit" className="w-full">Sign in</Button>
      <p className="text-sm text-guild-muted">{getAuthConfig(process.env)?.APPWRITE_RECOVERY_ENABLED==="true"?<Link className="underline" href="/workspace/recovery">Forgot password?</Link>:"Need access or password recovery? Contact your staff administrator."}</p>
    </form>:<p role="status" className="mt-6 rounded-md border border-guild-line bg-white p-4 text-sm">Staff sign-in is currently unavailable. Please contact your administrator.</p>}
    {available&&process.env.APPWRITE_API_KEY&&<Link href="/workspace/activate" className="mt-6 block text-sm underline">Activate an invited staff account</Link>}
    <Link href="/" className="mt-8 inline-block text-sm underline">Return to website</Link>
  </main>;
}
