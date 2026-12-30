import { createHash,createHmac,randomUUID } from "node:crypto";
import { z } from "zod";
import type { ValidIntake } from "./contracts";

export const receiptPattern=/^AG-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const hash=(s:string)=>createHash("sha256").update(s).digest("hex");
export const stableRowId=(s:string)=>hash(s).slice(0,36);
export const normalizeEmail=(s:string)=>s.trim().toLowerCase();
export const normalizePhone=(s:string)=>s.replace(/\D/g,"");
export type StagedRow={tableId:string;rowId:string;data:Record<string,string|number|boolean>};

export type ApplicationContext={jobId:string;ownerId:string};
export function submissionIdentity(intake:ValidIntake,teamId:string,secret:string,jobSlug?:string){
  // UUID supplied by caller, scoped to team and independent of HMAC rotation.
  const submissionKey=hash("aec-intake-v1:"+teamId+":"+intake.payload.idempotencyKey);
  const fields=Object.entries(intake.payload).filter(([key,value])=>key!=="idempotencyKey"&&value!==undefined).sort(([a],[b])=>a.localeCompare(b));
  const payloadFingerprint=createHmac("sha256",secret).update(JSON.stringify(jobSlug===undefined?[intake.kind,fields]:[intake.kind,fields,"job_application",jobSlug])).digest("hex");
  const receiptId=stableRowId("receipt:"+submissionKey);
  return {submissionKey,payloadFingerprint,receiptId,subjectId:stableRowId("subject:"+submissionKey)};
}

/** Stable account-scoped identity. Candidate onboarding is once per Auth UID;
 * employer submissions remain independent, retryable hiring requests. */
export type SubmissionIdentity=ReturnType<typeof submissionIdentity>&{portalUserId?:string};
export const portalProfessionalId=(teamId:string,userId:string)=>stableRowId("portal-professional:"+teamId+":"+userId);
export function portalSubmissionIdentity(intake:Exclude<ValidIntake,{kind:"contact"}>,teamId:string,userId:string,secret:string):SubmissionIdentity{
  const fields=Object.entries(intake.payload).filter(([key,value])=>key!=="idempotencyKey"&&value!==undefined).sort(([a],[b])=>a.localeCompare(b));
  const submissionKey=hash(JSON.stringify(["aec-portal-v1",teamId,userId,intake.kind,intake.kind==="professional"?"onboard":intake.payload.idempotencyKey]));
  const payloadFingerprint=createHmac("sha256",secret).update(JSON.stringify([intake.kind,fields,userId])).digest("hex");
  return {submissionKey,payloadFingerprint,receiptId:stableRowId("receipt:"+submissionKey),subjectId:intake.kind==="professional"?portalProfessionalId(teamId,userId):stableRowId("subject:"+submissionKey),portalUserId:userId};
}

export const receiptRowSchema=z.object({
  $id:z.string(),teamId:z.string(),submissionKey:z.string(),portalUserId:z.string().nullish(),kind:z.enum(["employer","professional","contact"]),
  ref:z.string().regex(receiptPattern),payloadFingerprint:z.string().regex(/^[a-f0-9]{64}$/),
  status:z.enum(["received","pending_review"]),
});
export type ReceiptRow=z.infer<typeof receiptRowSchema>;

export function receiptResult(row:unknown,intake:ValidIntake,teamId:string,identity:SubmissionIdentity){
  const parsed=receiptRowSchema.safeParse(row);
  if(!parsed.success||parsed.data.$id!==identity.receiptId||parsed.data.teamId!==teamId||parsed.data.submissionKey!==identity.submissionKey||(parsed.data.portalUserId??undefined)!==identity.portalUserId)throw new Error("Invalid receipt");
  if(parsed.data.kind!==intake.kind||parsed.data.payloadFingerprint!==identity.payloadFingerprint)return {kind:"conflict" as const};
  return {kind:"replayed" as const,receipt:{reference:parsed.data.ref}};
}

/** Data mapper is allowlisted, never spread arbitrary caller keys into Appwrite. */
export function makeIntakePlan(intake:ValidIntake,teamId:string,identity:SubmissionIdentity,duplicateHint:boolean, now=new Date(),reference="AG-"+randomUUID(),guestEmailEnabled=false,application?:ApplicationContext){
  if(application&&intake.kind!=="professional")throw Error("Invalid application context");
  const date=now.toISOString(),p=intake.payload;
  const {receiptId,subjectId,submissionKey,payloadFingerprint,portalUserId}=identity;
  if(portalUserId&&(intake.kind==="contact"||application))throw Error("Invalid portal intake context");
  const accountLink:StagedRow["data"]=portalUserId?{portalUserId}:{};
  const records:StagedRow[]=[];
  const add=(tableId:string,rowId:string,data:StagedRow["data"])=>records.push({tableId,rowId,data});
  let subjectType:string,purpose:string,link:StagedRow["data"];
  if(intake.kind==="employer"){
    const p=intake.payload;
    subjectType="employer_lead";purpose="hiring_request_processing";link={employerLeadId:subjectId};
    add("employer_leads",subjectId,{
      teamId,companyName:p.companyName,contactName:p.contactName,email:normalizeEmail(p.email),phone:p.phone,
      disciplineId:p.discipline,roleTitle:p.roleTitle,openings:p.openings,city:p.city,urgency:p.urgency,status:"new",
      source:portalUserId?"portal_intake":"web_intake",submissionKey,revision:1,...accountLink,
      ...(p.designation?{designation:p.designation}:{}),
      ...(p.experienceMinMonths!==undefined?{experienceMinMonths:p.experienceMinMonths}:{}),
      ...(p.experienceMaxMonths!==undefined?{experienceMaxMonths:p.experienceMaxMonths}:{}),
    });
  }else if(intake.kind==="professional"){
    const p=intake.payload;
    subjectType="professional";purpose="recruitment_processing";link={createdProfessionalId:subjectId};
    // Never update an existing profile from an unverified guest email/phone.
    add("professionals",subjectId,{
      teamId,fullName:p.fullName,email:normalizeEmail(p.email),normalizedEmail:normalizeEmail(p.email),
      phone:p.phone,normalizedPhone:normalizePhone(p.phone),city:p.city,disciplineId:p.discipline,
      experienceMonths:p.experienceMonths,availability:p.availability,status:"new",profileSource:portalUserId?"portal_intake":application?"job_application":"guest_intake",...accountLink,...(application?{ownerId:application.ownerId,revision:1}:{}),
      ...(p.portfolioUrl?{portfolioUrl:p.portfolioUrl}:{}),
    });
  }else{
    const p=intake.payload;
    subjectType="contact_inquiry";purpose="contact_request_processing";link={contactInquiryId:subjectId};
    add("contact_inquiries",subjectId,{
      teamId,name:p.name,email:normalizeEmail(p.email),category:p.category,message:p.message,status:"new",submissionKey,
      ...(p.phone?{phone:p.phone}:{}),...(p.relatedRef?{relatedRef:"AG-"+p.relatedRef.slice(3).toLowerCase()}:{}),
      ...(p.privacyPurpose?{privacyPurpose:p.privacyPurpose}:{}),
    });
  }
  // Receipt stores only opaque links and metadata, no submitted PII.
  add("intake_submissions",receiptId,{teamId,ref:reference,submissionKey,kind:intake.kind,payloadFingerprint,status:intake.kind==="professional"?"pending_review":"received",source:portalUserId?"portal":"web",policyVersion:p.policyVersion,...link,...accountLink,...(application?{linkedJobId:application.jobId}:{}),...(intake.kind==="professional"?{duplicateHint}: {})});
  if(application)add("job_applications",stableRowId("application:"+receiptId),{teamId,jobId:application.jobId,professionalId:subjectId,intakeSubmissionId:receiptId,ownerId:application.ownerId,revision:1,status:"received",appliedAt:date});
  const grant=(purpose:string)=>add("consent_records",stableRowId(receiptId+":"+purpose),{
    teamId,subjectType,subjectId,purpose,policyVersion:p.policyVersion,grantedAt:date,source:portalUserId?"portal":"web",status:"granted",...(portalUserId?{recordedBy:portalUserId}:{}),
  });
  grant(purpose);
  if(intake.kind!=="contact"&&intake.payload.marketingConsent)grant("marketing");
  add("audit_logs",stableRowId(receiptId+":audit"),{
    actorType:portalUserId?"portal":"guest",...(portalUserId?{actorId:portalUserId}:{}),action:"intake.receive",resourceType:"intake_submission",resourceId:receiptId,outcome:"allowed",correlationId:randomUUID(),occurredAt:date,
  });
  // Durable external notification intents only; in-app receipt is the confirmation.
  add("notification_outbox",stableRowId(receiptId+":staff"),{
    teamId,eventKey:"intake:"+receiptId+":staff",channel:"staff_email",recipientRef:teamId,templateKey:"intake_received",payloadRef:receiptId,status:"pending",attempts:0,nextAttemptAt:date,
  });
  add("notification_outbox",stableRowId(receiptId+":guest"),{
    teamId,eventKey:"intake:"+receiptId+":guest",channel:"guest_email",recipientRef:subjectId,templateKey:"intake_confirmation",payloadRef:receiptId,status:guestEmailEnabled?"pending":"blocked_provider",attempts:0,nextAttemptAt:date,...(guestEmailEnabled?{}:{lastErrorCode:"NO_APPROVED_PROVIDER"}),
  });
  return {records,reference};
}
