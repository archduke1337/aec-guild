import Link from "next/link";
import { notFound } from "next/navigation";
import { getOrganizationAccessConfig,getOrganizationGovernanceConfig } from "@/config/account-governance-env";
import { currentStaff } from "@/server/auth/session";
import { authorize } from "@/server/authorization/policy";
import { createRuntimeClient } from "@/server/appwrite/clients";
import { organizationAccessRegister } from "@/server/organizations/access";
export const metadata={title:"Employer organization access"};
export const dynamic="force-dynamic";
export default async function Page({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{notice?:string}>}){
  const cfg=getOrganizationGovernanceConfig(process.env),session=await currentStaff(),{id}=await params;
  if(!cfg||session.status!=="authenticated"||!authorize(session.actor,"recruitment.manage",{confirmedTeamAccess:true}))notFound();
  const register=await organizationAccessRegister(createRuntimeClient(),session.actor,id);if(!register)notFound();
  const {notice}=await searchParams,grant=!!getOrganizationAccessConfig(process.env)&&register.approved;
  return <section><Link href={"/workspace/organizations/"+id} className="text-sm underline">Back to organization</Link><h1 className="mt-5 break-words text-3xl font-semibold">{register.name} — member access</h1><p className="mt-3 text-sm text-guild-muted">Only verified employer accounts receive access to approved mandate status. Verify the recipient&apos;s identity and company authority independently; email/domain matches are not proof. No candidate details or commercial records are shared.</p>
  {notice&&<p role="status" className="mt-4 rounded border bg-white p-3 text-sm">{notice==="saved"?"Review the current membership state below.":"Change not confirmed or permitted. Review the register."}</p>}
  <div className="mt-5 rounded-md border bg-white p-4"><h2 className="font-semibold">Membership register</h2><ul className="mt-3 divide-y">{register.members.map(m=><li key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="break-all text-sm font-medium">{m.reference}</p><p className="text-xs text-guild-muted">{m.status} · Review: {m.reviewRef}</p></div>{m.status==="active"&&<form method="post" action="/api/v1/staff/organization-access"><input type="hidden" name="action" value="revoke"/><input type="hidden" name="organizationId" value={id}/><input type="hidden" name="memberId" value={m.id}/><input type="hidden" name="revision" value={m.revision}/><button className="rounded border px-3 py-2 text-sm font-semibold">Revoke access</button></form>}</li>)}</ul>{!register.members.length&&<p className="mt-3 text-sm">No verified memberships.</p>}{register.truncated&&<p className="mt-3 text-sm">Register limited to 50 rows. Contact an operator for additional records.</p>}</div>
  {grant?<form method="post" action="/api/v1/staff/organization-access" className="mt-6 space-y-4 rounded-md border bg-white p-4"><h2 className="font-semibold">Approve organization member</h2><input type="hidden" name="action" value="grant"/><input type="hidden" name="organizationId" value={id}/><label className="block text-sm">Account-linked employer request reference<input required name="reference" maxLength={64} placeholder="AG-…" className="mt-2 w-full rounded border p-2"/></label><label className="block text-sm">Independent identity and authority review reference<input required name="reviewRef" maxLength={120} className="mt-2 w-full rounded border p-2"/></label><label className="flex gap-2 text-sm"><input required type="checkbox" name="attested" value="yes"/>I have verified that this account holder is authorized by this organization.</label><button className="rounded bg-guild-primary px-4 py-2 text-sm font-semibold text-white">Grant access</button></form>:<p className="mt-5 rounded border p-4 text-sm">New grants are closed. Existing memberships may still be revoked.</p>}
  </section>;
}
