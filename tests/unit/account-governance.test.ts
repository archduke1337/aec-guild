import {describe,it,expect,vi} from "vitest";
import {randomUUID} from "node:crypto";
vi.mock("server-only",()=>({}));
vi.mock("@/server/auth/session",()=>({currentStaff:vi.fn()}));
import {fixture,manager,recruiter,date} from "../helpers/recruitment-fixture";
import type {PortalIdentity} from "@/server/portals/session";
import {professionalIntake,employerIntake} from "@/domains/intake/schemas";
import {submitAccountIntake,portalHistory} from "@/server/portals/recruitment";
import {portalConsentState,withdrawPortalConsent} from "@/server/portals/privacy";
import {changeOrganizationAccess,employerOrganizations,membershipId,organizationAccessRegister} from "@/server/organizations/access";
import {portalProfessionalId,stableRowId} from "@/domains/intake/plan";
import {getPortalPrivacyConfig,getOrganizationAccessConfig,getOrganizationGovernanceConfig,getStaffLifecycleConfig} from "@/config/account-governance-env";
const team="team",secret="synthetic-intake-key".repeat(4);
const actor=(uid:string,kind:PortalIdentity["profile"]["kind"]):PortalIdentity=>({userId:uid,email:uid+"@example.invalid",emailVerified:false,profile:{$id:uid,authUserId:uid,kind,displayName:"Synthetic"}});
const candidate=actor("candidate-account","candidate"),employer=actor("employer-account","employer"),colleague=actor("colleague-account","employer"),outsider=actor("outsider-account","employer");
const common=(a:PortalIdentity)=>({email:a.email,phone:"+919999999999",city:"Pune",discipline:"bim",consent:true,policyVersion:"test",idempotencyKey:randomUUID()});
const prof=()=>({kind:"professional" as const,payload:professionalIntake.parse({...common(candidate),fullName:"Synthetic Candidate",experienceMonths:12,availability:"available_now"})});
const emp=(a:PortalIdentity)=>({kind:"employer" as const,payload:employerIntake.parse({...common(a),companyName:"Synthetic Studio",contactName:"Synthetic Employer",roleTitle:"BIM coordinator",openings:1,urgency:"flexible"})});
const withdrawal={reference:"candidate",purpose:"processing",confirm:"yes"} as const;
async function employerEnrollment(f:ReturnType<typeof fixture>,a:PortalIdentity){
  f.set("portal_profiles",a.userId,{authUserId:a.userId,kind:"employer",displayName:"Synthetic"});
  const r=await submitAccountIntake(f.db,a,emp(a),team,secret);expect(r.kind).toBe("created");if(r.kind!=="created")throw Error();
  const row=[...f.committed.values()].find(x=>x.ref===r.receipt.reference)!;const id=String(row.employerLeadId);
  return {reference:r.receipt.reference,id};
}
async function approved(){
  const f=fixture(),owner=await employerEnrollment(f,employer),member=await employerEnrollment(f,colleague),outside=await employerEnrollment(f,outsider),org=stableRowId("org:"+owner.id),req=stableRowId("requirement:"+owner.id);
  f.set("employer_leads",owner.id,{...f.get("employer_leads",owner.id),status:"converted",ownerId:"recruiter",revision:1,convertedRequirementId:req,organizationId:org});
  f.set("employer_leads",member.id,{...f.get("employer_leads",member.id),status:"qualified",revision:1,ownerId:"recruiter"});
  f.set("organizations",org,{teamId:team,revision:1,ownerId:"recruiter",legalDisplayName:"Synthetic Studio",city:"Pune",legitimacyStatus:"approved",reviewRef:"REVIEW-1",reviewedAt:date});
  f.set("hiring_requirements",req,{teamId:team,revision:1,ownerId:"recruiter",organizationId:org,employerLeadId:owner.id,title:"BIM coordinator",disciplineId:"bim",openings:1,filledCount:0,city:"Pune",urgency:"flexible",status:"active",agreementRef:"PRIVATE AGREEMENT",activatedAt:date});
  const grant=(reference:string)=>({action:"grant",organizationId:org,reference,reviewRef:"Verified authority 001",attested:"yes"} as const);
  return {...f,owner,member,outside,org,req,grant};
}
describe("account privacy: authenticated ownership and durable ledger",()=>{
  it("withdraws exact candidate scope, increments revision, is idempotent and blocks candidate access",async()=>{
    const f=fixture();await submitAccountIntake(f.db,candidate,prof(),team,secret);
    const id=portalProfessionalId(team,candidate.userId),prior=Number(f.get("professionals",id)?.revision??1);
    expect(await portalConsentState(f.db,candidate,team,withdrawal)).toBe("active");
    expect(await withdrawPortalConsent(f.db,actor("other","candidate"),team,withdrawal)).toBe("denied");
    expect(await withdrawPortalConsent(f.db,candidate,"other-team",withdrawal)).toBe("denied");
    expect(await withdrawPortalConsent(f.db,candidate,team,withdrawal)).toBe("withdrawn");
    expect(f.get("professionals",id)?.revision).toBe(prior+1);
    expect(await withdrawPortalConsent(f.db,candidate,team,withdrawal)).toBe("withdrawn");
    expect(f.get("professionals",id)?.revision).toBe(prior+1);
    expect(await portalConsentState(f.db,candidate,team,{...withdrawal,purpose:"marketing"})).toBe("none");
    expect((await portalHistory(f.db,candidate,team)).rows[0]?.status).toBe("processing restricted");
  });
  it("does not acknowledge rollback or a guessed employer receipt; confirms ambiguous committed result",async()=>{
    const f=fixture(),e=await employerEnrollment(f,employer),input={...withdrawal,reference:e.reference};
    expect(await withdrawPortalConsent(f.db,outsider,team,input)).toBe("denied");
    expect(await withdrawPortalConsent(f.db,candidate,team,input)).toBe("denied");
    f.state.failOn="audit_logs";
    expect(await withdrawPortalConsent(f.db,employer,team,input)).toBe("unconfirmed");
    expect(await portalConsentState(f.db,employer,team,input)).toBe("active");
    f.state.failOn="";f.state.ambiguous=true;
    expect(await withdrawPortalConsent(f.db,employer,team,input)).toBe("withdrawn");
  });
  it("fails closed on malformed or ambiguous consent histories, never treats a missing grant as withdrawn",async()=>{
    const f=fixture();await submitAccountIntake(f.db,candidate,prof(),team,secret);
    const subjectId=portalProfessionalId(team,candidate.userId),grant=[...f.committed.values()].find(r=>r.subjectId===subjectId)!;
    f.set("consent_records","bad",{...grant,$id:"bad",teamId:team,status:"withdrawn",eventOf:grant.$id,withdrawnAt:date});
    expect(await portalConsentState(f.db,candidate,team,withdrawal)).toBe("unknown");
    expect(await withdrawPortalConsent(f.db,candidate,team,withdrawal)).toBe("unconfirmed");
  });
});
describe("explicit employer organization membership ABAC",()=>{
  it("only managers can grant, membership is unique and projection excludes all internal details",async()=>{
    const f=await approved();expect(await employerOrganizations(f.db,employer,team)).toEqual([]);
    expect(await changeOrganizationAccess(f.db,recruiter,f.grant(f.owner.reference))).toBe("denied");
    expect(await changeOrganizationAccess(f.db,{...manager,teamId:"other-team"},f.grant(f.owner.reference))).toBe("denied");
    expect(await changeOrganizationAccess(f.db,manager,f.grant(f.owner.reference))).toBe("saved");
    expect(await changeOrganizationAccess(f.db,manager,f.grant(f.owner.reference))).toBe("conflict");
    expect(await changeOrganizationAccess(f.db,manager,f.grant(f.member.reference))).toBe("saved");
    const expected=[{name:"Synthetic Studio",mandates:[{title:"BIM coordinator",status:"active",openings:1}]}];
    expect(await employerOrganizations(f.db,employer,team)).toEqual(expected);
    expect(await employerOrganizations(f.db,colleague,team)).toEqual(expected);
    expect(await employerOrganizations(f.db,outsider,team)).toEqual([]);
    expect(await employerOrganizations(f.db,candidate,team)).toEqual([]);
    expect(await employerOrganizations(f.db,employer,"other-team")).toEqual([]);
    expect(await organizationAccessRegister(f.db,recruiter,f.org)).toBeNull();
    expect((await organizationAccessRegister(f.db,manager,f.org))?.members).toHaveLength(2);
    expect(JSON.stringify(await employerOrganizations(f.db,employer,team))).not.toContain("PRIVATE AGREEMENT");
  });
  it("immediately denies revoked membership and source withdrawal; wrong org and stale revisions cannot revoke",async()=>{
    const f=await approved();await changeOrganizationAccess(f.db,manager,f.grant(f.owner.reference));await changeOrganizationAccess(f.db,manager,f.grant(f.member.reference));
    const id=membershipId(team,f.org,colleague.userId),revoke={action:"revoke",organizationId:f.org,memberId:id,revision:1} as const;
    expect(await changeOrganizationAccess(f.db,manager,{...revoke,organizationId:"other-org"})).toBe("denied");
    expect(await changeOrganizationAccess(f.db,manager,{...revoke,revision:2})).toBe("conflict");
    expect(await changeOrganizationAccess(f.db,manager,revoke)).toBe("saved");
    expect(await employerOrganizations(f.db,colleague,team)).toEqual([]);
    expect(await changeOrganizationAccess(f.db,manager,f.grant(f.member.reference))).toBe("conflict");
    expect(await withdrawPortalConsent(f.db,employer,team,{...withdrawal,reference:f.owner.reference})).toBe("withdrawn");
    expect(await employerOrganizations(f.db,employer,team)).toEqual([]);
  });
  it("rejects unqualified request, mismatch or unsafe permissions and rolls back on audit failure",async()=>{
    const f=await approved();expect(await changeOrganizationAccess(f.db,manager,f.grant(f.outside.reference))).toBe("denied");
    f.set("employer_leads",f.member.id,{...f.get("employer_leads",f.member.id),status:"converted",organizationId:"foreign-org"});
    expect(await changeOrganizationAccess(f.db,manager,f.grant(f.member.reference))).toBe("denied");
    f.state.failOn="audit_logs";expect(await changeOrganizationAccess(f.db,manager,f.grant(f.owner.reference))).toBe("unconfirmed");
    expect(await employerOrganizations(f.db,employer,team)).toEqual([]);
    f.state.failOn="";await changeOrganizationAccess(f.db,manager,f.grant(f.owner.reference));
    const id=membershipId(team,f.org,employer.userId);f.set("organization_memberships",id,{...f.get("organization_memberships",id),$permissions:["read(any)"]});
    expect(await employerOrganizations(f.db,employer,team)).toEqual([]);
  });
});
describe("release isolation",()=>{
  const env={APPWRITE_ENDPOINT:"https://example.invalid/v1",APPWRITE_PROJECT_ID:"test",APPWRITE_API_KEY:"synthetic-key",APP_BASE_URL:"https://guild.example.invalid",APPWRITE_REQUIRE_MFA:"false",AEC_PORTAL_RECRUITMENT_STAGING_VERIFIED:"true",AEC_PORTAL_PRIVACY_STAGING_VERIFIED:"true",AEC_ORGANIZATION_ACCESS_STAGING_VERIFIED:"true",AEC_ORGANIZATION_ACCESS_ENABLED:"false",AEC_STAFF_LIFECYCLE_STAGING_VERIFIED:"true",AEC_RECRUITMENT_ENABLED:"false"};
  it("withdrawal/revocation stay available when new ingestion or access is disabled",()=>{
    expect(getPortalPrivacyConfig({...env,AEC_PORTAL_RECRUITMENT_STAGING_VERIFIED:"false",AEC_INTAKE_ENABLED:"false"})).not.toBeNull();
    expect(getPortalPrivacyConfig(env)).not.toBeNull();expect(getOrganizationGovernanceConfig(env)).not.toBeNull();
    expect(getOrganizationAccessConfig(env)).toBeNull();expect(getStaffLifecycleConfig(env)).not.toBeNull();
    expect(getPortalPrivacyConfig({...env,AEC_PORTAL_PRIVACY_STAGING_VERIFIED:"false"})).toBeNull();
    expect(getStaffLifecycleConfig({...env,AEC_STAFF_LIFECYCLE_STAGING_VERIFIED:"false"})).toBeNull();
  });
});
