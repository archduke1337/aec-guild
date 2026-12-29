import {z} from "zod";
import {appwriteId as id} from "@/domains/identity/staff";
export const checkTypes=["education","employment","skills","portfolio"] as const;
export const methods=["issuer_confirmation","employer_confirmation","approved_assessment","documented_portfolio_review","unable_to_verify"] as const;
export const outcomes=["verified","failed","inconclusive"] as const;
export const states=["pending","reviewing",...outcomes,"revoked"] as const;
const base={id,revision:z.number().int().min(1).max(2147483646),op:z.uuid()};
const evidenceRef=id; // opaque internal approved record reference, not identity numbers or URLs
export const commandSchema=z.discriminatedUnion("action",[
  z.strictObject({...base,action:z.literal("create_check"),type:z.enum(checkTypes),assignee:id,consentRef:evidenceRef,expiresAt:z.iso.datetime({offset:true}),attested:z.literal(true)}),
  z.strictObject({...base,action:z.literal("start_check")}),
  z.strictObject({...base,action:z.literal("complete_check"),target:z.enum(outcomes),method:z.enum(methods),evidenceRef,reason:z.string().trim().min(3).max(240),attested:z.literal(true)}),
  z.strictObject({...base,action:z.literal("revoke_check"),reference:evidenceRef,reason:z.string().trim().min(3).max(240),attested:z.literal(true)}),
  z.strictObject({...base,action:z.literal("withdraw_check_consent"),reference:evidenceRef,attested:z.literal(true)}),
]);
export type VerificationCommand=z.infer<typeof commandSchema>;
export function validMethod(type:typeof checkTypes[number],method:typeof methods[number],result:typeof outcomes[number]){
  if(method==="unable_to_verify")return result==="inconclusive";
  return method===({education:"issuer_confirmation",employment:"employer_confirmation",skills:"approved_assessment",portfolio:"documented_portfolio_review"} as const)[type];
}
