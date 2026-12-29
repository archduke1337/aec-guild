import { StaffInvite } from "@/components/staff-invite";
import { notFound } from "next/navigation";
import { listStaffProfiles } from "@/server/repositories/staff";
export const metadata={title:"Staff directory"};
export default async function Page(){
  const result=await listStaffProfiles();
  if(!result)notFound();
  return <section><h1 className="text-3xl font-semibold tracking-tight">Staff directory</h1><p className="mt-3 text-[#566560]">Staff access requires both an active profile and confirmed Appwrite Team membership. Role and account changes are managed by an authorized administrator.</p><ul className="mt-6 divide-y divide-[#d8dfd8] rounded-md border border-[#d8dfd8] bg-white">{result.profiles.map(profile=><li key={profile.id} className="flex flex-wrap justify-between gap-3 p-4"><div><p className="font-semibold">{profile.name}</p><p className="mt-1 text-xs text-[#566560]">{profile.timezone}</p></div><span className="text-sm">{profile.active?"Profile active":"Profile disabled"}</span></li>)}{!result.profiles.length&&<li className="p-4 text-sm">No staff profiles.</li>}</ul>{result.truncated&&<p className="mt-4 text-sm">First 50 profiles are shown. Use Appwrite Console for the full directory.</p>}{process.env.APPWRITE_API_KEY&&<StaffInvite/>}</section>;
}
