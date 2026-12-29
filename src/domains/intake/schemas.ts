import { z } from "zod";
import { specialisms } from "../../config/specialisms";

const disciplineSlugs = specialisms.map(s => s.slug);
const discipline = z.string().refine(value => disciplineSlugs.some(slug => slug === value), "Invalid discipline");
const shortText = z.string().trim().min(1).max(120);
const phone = z.string().trim().regex(/^\+?[0-9][0-9 ()-]{6,19}$/, "Invalid phone").refine(phone => {const digits=phone.replace(/\D/g,""); return digits.length>=8 && digits.length<=15;});
const common = { consent: z.literal(true), marketingConsent: z.boolean().default(false), policyVersion: z.string().trim().min(1).max(64), idempotencyKey: z.uuid() };
export const employerIntake = z.strictObject({
  ...common,
  companyName: shortText,
  contactName: shortText,
  designation: shortText.optional(),
  email: z.email().max(254),
  phone,
  discipline,
  roleTitle: shortText,
  openings: z.number().int().min(1).max(100),
  city: shortText,
  experienceMinMonths: z.number().int().min(0).max(600).optional(),
  experienceMaxMonths: z.number().int().min(0).max(600).optional(),
  urgency: z.enum(["immediate", "within_month", "flexible"]),
}).refine(v => v.experienceMinMonths === undefined || v.experienceMaxMonths === undefined || v.experienceMinMonths <= v.experienceMaxMonths, { path: ["experienceMaxMonths"], message: "Experience range is invalid" });

export const professionalIntake = z.strictObject({
  ...common,
  fullName: shortText,
  email: z.email().max(254),
  phone,
  city: shortText,
  discipline,
  experienceMonths: z.number().int().min(0).max(600),
  availability: z.enum(["available_now", "notice_period", "exploring"]),
  portfolioUrl: z.url().max(2048).refine(value => {
    if(!URL.canParse(value))return false;
    const parsed = new URL(value); return parsed.protocol === "https:" && !parsed.username && !parsed.password;
  }, "Use an HTTPS portfolio link").optional(),
});

export type EmployerIntake = z.infer<typeof employerIntake>;
export type ProfessionalIntake = z.infer<typeof professionalIntake>;

export const consentPurposes=["recruitment_processing","hiring_request_processing","marketing"] as const;
export const contactIntake=z.strictObject({
  consent:z.literal(true),policyVersion:z.string().trim().min(1).max(64),idempotencyKey:z.uuid(),
  name:shortText,email:z.email().max(254),phone:phone.optional(),
  category:z.enum(["general","hiring","privacy_withdrawal"]),
  message:z.string().trim().min(10).max(1500),
  relatedRef:z.string().regex(/^AG-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i).optional(),
  privacyPurpose:z.enum(consentPurposes).optional(),
}).superRefine((value,ctx)=>{
  if(value.category==="privacy_withdrawal"&&(!value.relatedRef||!value.privacyPurpose))ctx.addIssue({code:"custom",path:["relatedRef"],message:"Supply the original receipt reference and consent purpose."});
  if(value.category!=="privacy_withdrawal"&&(value.relatedRef||value.privacyPurpose))ctx.addIssue({code:"custom",path:["relatedRef"],message:"Privacy details only apply to withdrawal requests."});
});
export type ContactIntake=z.infer<typeof contactIntake>;
export const intakeKinds=["employer","professional","contact"] as const;
export type IntakeKind=typeof intakeKinds[number];
export type IntakePayload=EmployerIntake|ProfessionalIntake|ContactIntake;
export const intakeSchemas={employer:employerIntake,professional:professionalIntake,contact:contactIntake} as const;
