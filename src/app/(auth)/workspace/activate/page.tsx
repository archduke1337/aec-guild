import Link from "next/link";
import { Button } from "@heroui/react";
import { Wordmark } from "@/components/public-shell";
import { getAuthConfig } from "@/config/appwrite-env";
export const dynamic="force-dynamic";
export const metadata={title:"Activate staff account",robots:{index:false,follow:false}};
export default async function Page({searchParams}:{searchParams:Promise<{notice?:string}>}){
  const {notice}=await searchParams,available=!!getAuthConfig(process.env)&&!!process.env.APPWRITE_API_KEY;
  const field="mt-2 w-full rounded-md border border-guild-control bg-white px-3 py-3";
  return <main className="mx-auto max-w-lg px-6 py-12"><Wordmark/><h1 className="mt-10 text-3xl font-semibold">Activate staff account</h1><p className="mt-3 text-sm text-guild-muted">Use the one-time invitation code provided by your administrator. Set a password you will remember.</p>
    {notice&&<p role="status" className="mt-5 rounded-md border border-guild-line bg-white p-3 text-sm">{notice==="limited"?"Too many attempts. Try later.":"Unable to activate. Check the code or ask for a replacement."}</p>}
    {available?<form method="post" action="/api/v1/auth/activate" className="mt-8 space-y-4"><label className="block text-sm font-semibold">Invitation code<input name="code" required autoComplete="off" className={field} maxLength={80}/></label><label className="block text-sm font-semibold">New password<input name="password" type="password" required minLength={12} maxLength={256} autoComplete="new-password" className={field}/></label><label className="block text-sm font-semibold">Confirm password<input name="confirm" type="password" required minLength={12} maxLength={256} autoComplete="new-password" className={field}/></label><Button type="submit" className="w-full">Activate account</Button></form>:<p className="mt-6 text-sm">Activation is unavailable.</p>}
    <Link href="/workspace/login" className="mt-6 inline-block text-sm underline">Back to staff sign-in</Link></main>;
}
