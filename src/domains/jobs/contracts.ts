import { z } from "zod";
import { appwriteId as id } from "@/domains/identity/staff";
import { specialisms } from "@/config/specialisms";
export const workModes=["onsite","hybrid","remote"] as const;
export const employmentTypes=["permanent","contract","internship","part_time"] as const;
export const jobStatuses=["draft","review_requested","approved","published","closed","expired"] as const;
export const applicationStatuses=["received","reviewed","progressing","rejected","withdrawn"] as const;
export const slugSchema=z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(120);
export const disciplineSchema=z.enum(specialisms.map(s=>s.slug) as [(typeof specialisms)[number]["slug"],...(typeof specialisms)[number]["slug"][]]);
const text=z.string().trim().min(3).max(120);
const reason=z.string().trim().min(3).max(240);
const base={op:z.uuid(),id,revision:z.number().int().min(1).max(2147483646)};
const fields={publicTitle:text,city:text,mode:z.enum(workModes),employmentType:z.enum(employmentTypes),expMinMonths:z.number().int().min(0).max(600),expMaxMonths:z.number().int().min(0).max(600),publicDescription:z.string().trim().min(30).max(4000),expiresAt:z.iso.datetime({offset:true})};
export const jobCommandSchema=z.discriminatedUnion("action",[
  z.strictObject({...base,action:z.literal("create_job"),...fields}),
  z.strictObject({...base,action:z.literal("edit_job"),...fields}),
  z.strictObject({...base,action:z.literal("request_review")}),
  z.strictObject({...base,action:z.literal("approve_job"),attested:z.literal(true)}),
  z.strictObject({...base,action:z.literal("return_draft"),reason}),
  z.strictObject({...base,action:z.literal("publish_job"),attested:z.literal(true)}),
  z.strictObject({...base,action:z.literal("close_job"),reason}),
  z.strictObject({...base,action:z.literal("reopen_job"),reason,expiresAt:z.iso.datetime({offset:true})}),
  z.strictObject({...base,action:z.literal("review_application"),target:z.enum(["reviewed","rejected","withdrawn"]),reason,attested:z.boolean().optional()}),
  z.strictObject({...base,action:z.literal("convert_application"),candidateRevision:z.number().int().min(1).max(2147483646),attested:z.literal(true)}),
]).superRefine((c,ctx)=>{
  if((c.action==="create_job"||c.action==="edit_job")&&c.expMinMonths>c.expMaxMonths)ctx.addIssue({code:"custom",path:["expMaxMonths"],message:"Invalid experience range"});
  if(c.action==="review_application"&&c.target==="withdrawn"&&c.attested!==true)ctx.addIssue({code:"custom",path:["attested"],message:"Independently verify withdrawal"});
});
export type JobCommand=z.infer<typeof jobCommandSchema>;
const filterSchema=z.object({discipline:disciplineSchema.optional(),city:z.string().trim().min(1).max(120).optional(),mode:z.enum(workModes).optional(),employmentType:z.enum(employmentTypes).optional(),experience:z.number().int().min(0).max(600).optional(),page:z.number().int().min(1).max(100).default(1)});
export type JobFilters=z.infer<typeof filterSchema>;
export function parseJobFilters(raw:Record<string,string|string[]|undefined>):JobFilters|null{
  const allowed=["discipline","city","mode","employmentType","experience","page"];
  const values=Object.fromEntries(allowed.filter(k=>raw[k]!==undefined&&raw[k]!=="").map(k=>[k,typeof raw[k]==="string"&&["experience","page"].includes(k)?(/^\d{1,3}$/.test(raw[k])?Number(raw[k]):NaN):raw[k]]));
  const parsed=filterSchema.safeParse(values);return parsed.success?parsed.data:null;
}
export const normalizeCity=(v:string)=>v.normalize("NFKC").trim().toLowerCase();
