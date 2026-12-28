import "server-only";
import type { ProfessionalIntake } from "@/domains/intake/schemas";
import type { ValidIntake,SubmitResult } from "@/domains/intake/contracts";
import { makeIntakePlan,submissionIdentity,receiptResult } from "@/domains/intake/plan";
import type { JobsConfig } from "@/config/jobs-env";
import { createIntakeStore } from "@/server/intake/appwrite-store";
import { JobData } from "./data";
import { check,Rejected,type DB } from "@/server/recruitment/data";
import { providerCode } from "@/server/auth/resolve";

export type ApplicationResult=SubmitResult|{kind:"unavailable"};
/** Same receipt/consent/outbox contract as professional intake, plus trusted job link. */
export async function submitJobApplication(db:DB,config:JobsConfig,payload:ProfessionalIntake,slug:string,intakeSecret:string,guestEmail=false,clock=Date.now):Promise<ApplicationResult>{
  const store=createIntakeStore(db),intake:ValidIntake={kind:"professional",payload},teamId=config.teamId;
  const identity=submissionIdentity(intake,teamId,intakeSecret,slug);
  const existing=await store.readReceipt(identity.receiptId);
  // Exact replay acknowledges an already committed application even if listing
  // has closed; it never creates a new application or discloses applicant data.
  if(existing!==null)return receiptResult(existing,intake,teamId,identity);
  const duplicate=await store.hasProfessionalMatch(teamId,payload.email,payload.phone);
  const tx=await store.begin();
  let attempted=false,reference="";
  try{
    const data=new JobData(db,teamId,tx),job=await data.slug(slug);
    const now=clock(),parent=await data.live(job,config,now);
    check(job.applicationRevision<2147483647&&parent.row.revision<2147483647&&parent.lead.revision<2147483647,"conflict");
    const plan=makeIntakePlan(intake,teamId,identity,duplicate,new Date(now),undefined,guestEmail,{jobId:job.$id,ownerId:job.ownerId});reference=plan.reference;
    for(const row of plan.records)await store.stage(tx,row);
    // Shared write-fences with staff job close/relist, mandate capacity/status,
    // and verified hiring-processing withdrawal. Never count a submitted
    // application as a hire or as a reserved opening.
    await data.patch("jobs",job.$id,{applicationRevision:job.applicationRevision+1});
    await data.patch("hiring_requirements",parent.row.$id,{revision:parent.row.revision+1});
    await data.patch("employer_leads",parent.lead.$id,{revision:parent.lead.revision+1});
    // Reject expiry during staging, before issuing the commit request.
    check(clock()<Date.parse(job.expiresAt),"blocked");
    attempted=true;await store.commit(tx);
  }catch(error){
    if(!attempted)try{await store.rollback(tx);}catch{/* TTL */}
    const actual=await store.readReceipt(identity.receiptId);
    if(actual!==null)return receiptResult(actual,intake,teamId,identity);
    if(error instanceof Rejected&&["blocked","denied"].includes(error.code))return {kind:"unavailable"};
    // Write-conflict with close/relist/another application is retryable; do not
    // imply an applicant exists or present a false success.
    if(providerCode(error)===409)throw Error("Concurrent submission");
    throw Error("Submission not confirmed");
  }
  const actual=await store.readReceipt(identity.receiptId);
  if(actual===null)throw Error("Submission not confirmed");
  const result=receiptResult(actual,intake,teamId,identity);
  return result.kind==="replayed"&&result.receipt.reference===reference?{kind:"created",receipt:result.receipt}:result;
}
