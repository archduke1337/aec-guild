import { makeIntakePlan,receiptResult,submissionIdentity,type StagedRow, type SubmissionIdentity } from "@/domains/intake/plan";
import type { SubmitResult,ValidIntake } from "@/domains/intake/contracts";
export interface IntakeStore{
  readReceipt:(id:string)=>Promise<unknown|null>;
  hasProfessionalMatch:(teamId:string,email:string,phone:string)=>Promise<boolean>;
  begin:()=>Promise<string>;
  stage:(transactionId:string,row:StagedRow)=>Promise<void>;
  commit:(transactionId:string)=>Promise<void>;
  rollback:(transactionId:string)=>Promise<void>;
}

/** Confirm a committed receipt outside the transaction before any acknowledgement. */
export async function submitIntake(store:IntakeStore,intake:ValidIntake,teamId:string,secret:string,guestEmailEnabled=false,identity:SubmissionIdentity=submissionIdentity(intake,teamId,secret)):Promise<SubmitResult>{
  const existing=await store.readReceipt(identity.receiptId);
  if(existing!==null)return receiptResult(existing,intake,teamId,identity);
  const duplicate=intake.kind==="professional"&&await store.hasProfessionalMatch(teamId,intake.payload.email,intake.payload.phone);
  const plan=makeIntakePlan(intake,teamId,identity,duplicate,new Date(),undefined,guestEmailEnabled);
  const tx=await store.begin();
  let commitAttempted=false;
  try{
    for(const row of plan.records)await store.stage(tx,row);
    commitAttempted=true;
    await store.commit(tx);
  }catch{
    if(!commitAttempted){try{await store.rollback(tx);}catch{/* TTL expires abandoned transaction */}}
    // A concurrent attempt or ambiguous commit may have succeeded. Never guess.
    const actual=await store.readReceipt(identity.receiptId);
    if(actual!==null)return receiptResult(actual,intake,teamId,identity);
    throw new Error("Submission not confirmed");
  }
  const actual=await store.readReceipt(identity.receiptId);
  if(actual===null)throw new Error("Submission not confirmed");
  const result=receiptResult(actual,intake,teamId,identity);
  return result.kind==="replayed"&&result.receipt.reference===plan.reference?{kind:"created",receipt:result.receipt}:result;
}
