import { z } from "zod";
import { appwriteId } from "@/domains/identity/staff";
export type ConsentSubject="professional"|"employer_lead"|"contact_inquiry";
export type ConsentPurpose="recruitment_processing"|"hiring_request_processing"|"contact_request_processing"|"marketing";
export const consentRow=z.object({
  $id:appwriteId,teamId:appwriteId,subjectType:z.enum(["professional","employer_lead","contact_inquiry"]),
  subjectId:appwriteId,scopeRef:appwriteId.nullish(),purpose:z.enum(["recruitment_processing","hiring_request_processing","contact_request_processing","marketing"]),
  policyVersion:z.string().min(1).max(64),status:z.enum(["granted","withdrawn"]),
  grantedAt:z.iso.datetime({offset:true}).nullish(),withdrawnAt:z.iso.datetime({offset:true}).nullish(),eventOf:appwriteId.nullish(),
  verificationRef:appwriteId.nullish(),recordedBy:appwriteId.nullish(),reasonCode:z.string().nullish(),
});
export type ConsentRow=z.infer<typeof consentRow>;
export type ConsentScope={teamId:string;subjectType:ConsentSubject;subjectId:string;purpose:ConsentPurpose};
/** One grant per intake/purpose; any withdrawal or ambiguous history denies active processing. */
export function currentGrant(rows:unknown[],scope:ConsentScope):ConsentRow|null{
  if(!rows.length)return null;
  const parsed=rows.map(row=>consentRow.safeParse(row));
  if(parsed.some(row=>!row.success))return null;
  const events=parsed.flatMap(row=>row.success?[row.data]:[]);
  if(events.some(row=>row.teamId!==scope.teamId||row.subjectType!==scope.subjectType||row.subjectId!==scope.subjectId||row.purpose!==scope.purpose||!!row.scopeRef))return null;
  const grants=events.filter(row=>row.status==="granted"&&row.grantedAt&&Date.parse(row.grantedAt)<=Date.now()&&!row.withdrawnAt&&!row.eventOf);
  if(grants.length!==1||events.length!==1)return null;
  return grants[0];
}
export const verificationMethods=["verified_email_control","verified_offline_contact"] as const;
export type VerificationMethod=typeof verificationMethods[number];
