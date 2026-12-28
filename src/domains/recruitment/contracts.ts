import { z } from "zod";
import { appwriteId as id } from "@/domains/identity/staff";
export const revision=z.number().int().min(1).max(2147483646);
const reason=z.string().trim().min(3).max(240);
const ref=z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9._/-]{2,119}$/);
const datetime=z.iso.datetime({offset:true});
const base={op:z.uuid(),id,revision};
export const leadStates=["new","contacted","qualified","converted","closed","spam"] as const;
export const professionalStates=["new","reviewed","active","inactive","archived","withdrawn"] as const;
export const requirementStates=["draft","approved","active","on_hold","filled","cancelled","closed"] as const;
export const submissionStages=["sourced","screened","shortlisted","introduced","interviewing","offer","hired","rejected","withdrawn"] as const;
export const commandSchema=z.discriminatedUnion("action",[
  z.strictObject({...base,action:z.literal("assign_lead"),assignee:id}),
  z.strictObject({...base,action:z.literal("lead_stage"),target:z.enum(leadStates),reason}),
  z.strictObject({...base,action:z.literal("assign_candidate"),assignee:id}),
  z.strictObject({...base,action:z.literal("candidate_status"),target:z.enum(professionalStates),reason}),
  z.strictObject({...base,action:z.literal("convert_lead"),attested:z.literal(true)}),
  z.strictObject({...base,action:z.literal("approve_organization"),reference:ref,attested:z.literal(true)}),
  z.strictObject({...base,action:z.literal("requirement_stage"),target:z.enum(requirementStates),reason,reference:ref.optional()}),
  z.strictObject({...base,action:z.literal("link_candidate"),candidateId:id}),
  z.strictObject({...base,action:z.literal("submission_stage"),target:z.enum(submissionStages),reason,screening:z.string().trim().min(3).max(512).optional()}),
  z.strictObject({...base,action:z.literal("approve_introduction"),reference:ref,attested:z.literal(true),expiresAt:datetime}),
  z.strictObject({...base,action:z.literal("record_introduction"),reference:ref,attested:z.literal(true)}),
  z.strictObject({...base,action:z.literal("revoke_introduction"),reference:ref,attested:z.literal(true)}),
  z.strictObject({...base,action:z.literal("schedule_interview"),scheduledAt:datetime,format:z.enum(["video","in_person","phone"]),reference:ref,attested:z.literal(true)}),
  z.strictObject({...base,action:z.literal("interview_status"),target:z.enum(["completed","cancelled"]),reason}),
  z.strictObject({...base,action:z.literal("create_followup"),entityType:z.enum(["employer_lead","professional","hiring_requirement","candidate_submission"]),dueAt:datetime,summary:z.string().trim().min(3).max(240)}),
  z.strictObject({...base,action:z.literal("followup_status"),target:z.enum(["completed","cancelled"]),reason}),
]);
export type Command=z.infer<typeof commandSchema>;
export type LeadStatus=typeof leadStates[number];
export type ProfessionalStatus=typeof professionalStates[number];
export type RequirementStatus=typeof requirementStates[number];
export type SubmissionStage=typeof submissionStages[number];
export const transitions={
  lead:{new:["contacted","closed","spam"],contacted:["qualified","closed","spam"],qualified:["closed","spam"],converted:[],closed:[],spam:[]},
  professional:{new:["reviewed"],reviewed:["active"],active:["inactive"],inactive:["active"],archived:[],withdrawn:[]},
  requirement:{draft:["approved"],approved:["active","cancelled"],active:["on_hold","cancelled","closed"],on_hold:["active","cancelled","closed"],filled:[],cancelled:[],closed:[]},
  submission:{sourced:["screened","rejected","withdrawn"],screened:["shortlisted","rejected","withdrawn"],shortlisted:["rejected","withdrawn"],introduced:["rejected","withdrawn"],interviewing:["offer","rejected","withdrawn"],offer:["hired","rejected","withdrawn"],hired:[],rejected:[],withdrawn:[]},
} as const;
export function allows(kind:keyof typeof transitions,from:string,to:string){
  const map=transitions[kind] as Record<string,readonly string[]>;
  return Object.hasOwn(map,from)&&map[from].includes(to);
}
export const shareFields="fullName,disciplineId,experienceMonths,city,availability";
export const canonicalDate=(value:string)=>new Date(value).toISOString();
export const validFuture=(value:string,now:number,maxDays:number)=>Number.isFinite(Date.parse(value))&&Date.parse(value)>now&&Date.parse(value)<=now+maxDays*86400000;
