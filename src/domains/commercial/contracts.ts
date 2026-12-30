import {z} from "zod";
import {appwriteId as id} from "@/domains/identity/staff";
import {stableRowId} from "@/domains/intake/plan";
export const maxMoney=2147483647;
export const money=z.number().int().min(1).max(maxMoney);
const revision=z.number().int().min(1).max(2147483646);
const reference=z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9._/-]{2,119}$/);
const base={op:z.uuid(),id,revision,reference,amountPaise:money,attested:z.literal(true)};
export const commercialCommand=z.discriminatedUnion("action",[
  z.strictObject({...base,action:z.literal("confirm"),agreementRef:reference,joiningDate:z.iso.date()}),
  z.strictObject({...base,action:z.literal("invoice")}),
  z.strictObject({...base,action:z.literal("payment")}),
]);
export type CommercialCommand=z.infer<typeof commercialCommand>;
export const caseId=(teamId:string,submissionId:string)=>stableRowId(JSON.stringify(["commercial-placement-v1",teamId,submissionId]));
export const commercialStates=["confirmed","invoiced","partially_paid","paid"] as const;
export const commercialActions=["confirm","invoice","payment"] as const;
export const caseRow=z.object({
  $id:id,$permissions:z.array(z.string()).length(0),teamId:id,submissionId:id,requirementId:id,organizationId:id,
  organizationName:z.string().min(1).max(120),mandateTitle:z.string().min(1).max(120),revision:z.number().int().min(1).max(2147483647),
  status:z.enum(commercialStates),currency:z.literal("INR"),feePaise:money,invoicePaise:money.nullish(),paidPaise:z.number().int().min(0).max(maxMoney),
  agreementRef:reference,joiningRef:reference,joiningDate:z.iso.date(),confirmedBy:id,confirmedAt:z.iso.datetime({offset:true}),invoiceRef:reference.nullish(),invoicedBy:id.nullish(),invoicedAt:z.iso.datetime({offset:true}).nullish(),
}).refine(r=>r.$id===caseId(r.teamId,r.submissionId)&&(
  r.status==="confirmed"?!r.invoicePaise&&!r.invoiceRef&&!r.invoicedBy&&!r.invoicedAt&&r.paidPaise===0:
  !!r.invoicePaise&&!!r.invoiceRef&&!!r.invoicedBy&&!!r.invoicedAt&&(r.status==="invoiced"?r.paidPaise===0:r.status==="partially_paid"?r.paidPaise>0&&r.paidPaise<r.invoicePaise:r.paidPaise===r.invoicePaise)
));
export const commercialEvent=z.object({$id:id,$permissions:z.array(z.string()).length(0),teamId:id,caseId:id,actorId:id,action:z.enum(commercialActions),operationKey:z.uuid(),fingerprint:z.string().regex(/^[a-f0-9]{64}$/),reference,referenceKey:z.string().regex(/^[a-f0-9]{64}$/),amountPaise:money,revision:z.number().int().min(1).max(2147483647),occurredAt:z.iso.datetime({offset:true})});
export type CommercialCase=z.infer<typeof caseRow>;
/** Parse operator-entered INR exactly through decimal digits, not binary floats. */
export function parseRupees(value:unknown){
  if(typeof value!=="string"||!/^\d{1,8}(?:\.\d{1,2})?$/.test(value))return null;
  const [whole,fraction=""]=value.split("."),paise=Number(whole)*100+Number(fraction.padEnd(2,"0"));
  return money.safeParse(paise).success?paise:null;
}
export const formatRupees=(paise:number)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",minimumFractionDigits:2,maximumFractionDigits:2}).format(paise/100);
