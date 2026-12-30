import Link from "next/link";
import { StaffLifecycleControls } from "@/components/staff-lifecycle";
import { getStaffLifecycleConfig } from "@/config/account-governance-env";
import { StaffInvite } from "@/components/staff-invite";
import { notFound } from "next/navigation";
import { listStaffProfiles } from "@/server/repositories/staff";
export const metadata={title:"Staff directory"};
export default async function Page({searchParams}:{searchParams:Promise<{notice?:string;cursor?:string}>}){
  const {notice,cursor}=await searchParams;
  const result=await listStaffProfiles(cursor);
  if(!result)notFound();
  const lifecycle=!!getStaffLifecycleConfig(process.env);
  const message=notice==="saved"?"Staff access updated.":notice==="suspended-local"?"Workspace access suspended; provider session revocation was not confirmed.":notice?"Change not confirmed or permitted. Refresh and review the account status.":null;
  return <section>
    <h1 className="text-3xl font-semibold tracking-tight">Staff directory</h1>
    <p className="mt-3 text-guild-muted">Roles are read from confirmed Appwrite Team membership. Suspended profiles cannot access the workspace. Pending invitations must be activated with their code.</p>
    {message&&<p role="status" className="mt-4 rounded-md border bg-white p-3 text-sm">{message}</p>}
    <ul className="mt-6 divide-y divide-guild-line rounded-md border border-guild-line bg-white">
      {result.profiles.map(profile=><li key={profile.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="min-w-0"><p className="break-words font-semibold">{profile.name}</p><p className="mt-1 text-xs text-guild-muted">{profile.roles?.length?profile.roles.join(" · "):"Membership unavailable"} · {profile.timezone}</p><p className="mt-1 text-sm">{profile.active?"Profile active":profile.enrolled?"Suspended":"Inactive / pending activation"}</p></div>
        {process.env.APPWRITE_API_KEY&&profile.manageable&&(profile.active||profile.enrolled)&&<form method="post" action="/api/v1/staff/status"><input type="hidden" name="userId" value={profile.id}/><input type="hidden" name="action" value={profile.active?"suspend":"reactivate"}/><button type="submit" className="rounded-md border px-3 py-2 text-sm font-semibold">{profile.active?"Suspend access":"Reactivate access"}</button></form>}
        {lifecycle&&profile.manageable&&!profile.active&&profile.pending&&<StaffLifecycleControls id={profile.id} mode="reissue"/>}
        {lifecycle&&profile.manageable&&!profile.active&&profile.enrolled&&profile.roles?.length===1&&<StaffLifecycleControls id={profile.id} mode="role" role={profile.roles[0]}/>}
      </li>)}
      {!result.profiles.length&&<li className="p-4 text-sm">No staff profiles.</li>}
    </ul>
    <nav aria-label="Staff pagination" className="mt-4 flex gap-4 text-sm">{cursor&&<Link prefetch={false} className="underline" href="/workspace/staff">First page</Link>}{result.nextCursor&&<Link prefetch={false} className="underline" href={"/workspace/staff?cursor="+encodeURIComponent(result.nextCursor)}>Next page</Link>}</nav>
    {process.env.APPWRITE_API_KEY&&<StaffInvite/>}
  </section>;
}
