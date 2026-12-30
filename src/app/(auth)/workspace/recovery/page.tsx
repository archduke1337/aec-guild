import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Button } from "@heroui/react";
import { Wordmark } from "@/components/public-shell";
import { getAuthConfig } from "@/config/appwrite-env";
import { authCookie } from "@/server/auth/cookie";
export const dynamic="force-dynamic";
export const metadata={title:"Password recovery",robots:{index:false,follow:false}};
export default async function Page({searchParams}:{searchParams:Promise<{notice?:string}>}){
  const config=getAuthConfig(process.env);
  if(!config||config.APPWRITE_RECOVERY_ENABLED!=="true")redirect("/workspace/login");
  const pending=(await cookies()).get(authCookie(config.APP_BASE_URL,"recovery").name)?.value;
  const notice=(await searchParams).notice;
  const input="w-full rounded-md border border-guild-control bg-white px-3 py-3";
  return <main className="mx-auto max-w-lg px-6 py-12"><Wordmark/><h1 className="mt-10 text-3xl font-semibold">Password recovery</h1>
    {notice&&<p role="status" className="mt-5 rounded-md border border-guild-line bg-white p-3 text-sm">{notice==="requested"?"If the account is eligible, a recovery code may arrive by email.":"Could not complete recovery. Check your code or contact your administrator."}</p>}
    {pending?<form method="post" action="/api/v1/auth/recovery" className="mt-6 space-y-3"><input type="hidden" name="step" value="reset"/><label className="block text-sm font-semibold" htmlFor="code">Six-digit code</label><input id="code" name="code" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required className={input}/><label className="block text-sm font-semibold" htmlFor="password">New password (12+ characters)</label><input id="password" name="password" autoComplete="new-password" type="password" minLength={12} maxLength={256} required className={input}/><label className="block text-sm font-semibold" htmlFor="confirm">Confirm new password</label><input id="confirm" name="confirm" autoComplete="new-password" type="password" minLength={12} maxLength={256} required className={input}/><Button type="submit" className="w-full">Reset password</Button></form>:null}
    <form method="post" action="/api/v1/auth/recovery" className="mt-6 space-y-3"><input type="hidden" name="step" value="request"/><label className="block text-sm font-semibold" htmlFor="email">Work email</label><input id="email" name="email" autoComplete="email" type="email" maxLength={254} required className={input}/><Button type="submit" variant="outline" className="w-full">{pending?"Request another code":"Request recovery code"}</Button></form>
    <Link href="/workspace/login" className="mt-6 inline-block text-sm underline">Back to sign-in</Link></main>;
}
