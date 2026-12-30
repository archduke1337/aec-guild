import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Button } from "@heroui/react";
import { Wordmark } from "@/components/public-shell";
import { getAuthConfig } from "@/config/appwrite-env";
import { authCookie } from "@/server/auth/cookie";

export const dynamic="force-dynamic";
export const metadata={title:"Verify staff sign-in",robots:{index:false,follow:false}};
export default async function Page({searchParams}:{searchParams:Promise<{notice?:string}>}){
  const config=getAuthConfig(process.env);
  if(!config)redirect("/workspace/login");
  const jar=await cookies();
  if(!jar.get(authCookie(config.APP_BASE_URL,"mfa").name)?.value)redirect("/workspace/login");
  const challenge=jar.get(authCookie(config.APP_BASE_URL,"challenge").name)?.value;
  const {notice}=await searchParams;
  return <main className="mx-auto max-w-lg px-6 py-12"><Wordmark/><h1 className="mt-10 text-3xl font-semibold">Verify sign-in</h1><p className="mt-3 text-sm text-guild-muted">Complete your second factor to access the workspace.</p>
  {notice&&<p role="status" className="mt-5 rounded-md border border-guild-line bg-white p-3 text-sm">{notice==="limited"?"Too many attempts. Try again later.":"Could not verify. Check your factor and try again."}</p>}
  {challenge?<form action="/api/v1/auth/mfa" method="post" className="mt-6 space-y-4"><input type="hidden" name="step" value="verify"/><label className="block text-sm font-semibold" htmlFor="otp">Authenticator or recovery code</label><input id="otp" name="otp" autoComplete="one-time-code" required minLength={6} maxLength={128} className="w-full rounded-md border border-guild-control bg-white px-3 py-3"/><Button type="submit" className="w-full">Verify</Button></form>:null}
  <form action="/api/v1/auth/mfa" method="post" className="mt-6 space-y-3"><input type="hidden" name="step" value="start"/><label htmlFor="factor" className="block text-sm font-semibold">{challenge?"Try a different factor":"Verification method"}</label><select id="factor" name="factor" className="w-full rounded-md border border-guild-control bg-white p-3"><option value="totp">Authenticator app (TOTP)</option><option value="recoverycode">Recovery code</option></select><Button type="submit" variant="outline" className="w-full">Start challenge</Button></form>
  <form method="post" action="/api/v1/auth/logout" className="mt-5"><button type="submit" className="text-sm underline">Cancel sign-in</button></form></main>;
}
