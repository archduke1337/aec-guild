import Link from "next/link";
import { notFound,redirect } from "next/navigation";
import { currentPortal,portalKind } from "@/server/portals/session";
import { getPortalIntakeConfig } from "@/config/portal-env";
import { createRuntimeClient } from "@/server/appwrite/clients";
import { portalCandidate } from "@/server/portals/recruitment";
import { IntakeForm } from "@/components/intake-form";
export const dynamic="force-dynamic";
export const metadata={title:"Recruitment onboarding",robots:{index:false,follow:false}};
export default async function Page({params}:{params:Promise<{kind:string}>}){
  const kind=portalKind.safeParse((await params).kind);if(!kind.success)notFound();
  const root="/portal/"+kind.data,actor=await currentPortal(kind.data);
  if(!actor)redirect(root+"/login");
  const cfg=getPortalIntakeConfig(process.env),candidate=kind.data==="candidate";
  const registered=cfg&&candidate?!!await portalCandidate(createRuntimeClient(),actor,cfg.APPWRITE_STAFF_TEAM_ID):false;
  return <main className="mx-auto max-w-4xl px-5 py-10">
    <Link className="text-sm underline" href={root}>Back to dashboard</Link>
    <h1 className="mt-6 text-3xl font-semibold">{candidate?"Join the talent network":"Submit a hiring requirement"}</h1>
    {!cfg?<p className="mt-5 rounded-lg border p-5">Account-linked recruitment is not open yet. Your account remains available.</p>:registered?<p className="mt-5 rounded-lg border p-5">You already have a linked recruitment profile. View its status from your dashboard; do not create a second registration.</p>:<div className="mt-6">
      <p className="mb-4 text-sm text-guild-muted">This submission will be linked to your signed-in account. We do not automatically claim existing guest records by email.</p>
      <IntakeForm kind={candidate?"professional":"employer"} account={{kind:kind.data,email:actor.email}} policyVersion={cfg.AEC_CONSENT_POLICY_VERSION} policyUrl={cfg.AEC_CONSENT_POLICY_URL} siteKey={cfg.TURNSTILE_SITE_KEY}/>
    </div>}
  </main>;
}
