import { z } from "zod";
import { specialisms } from "../../config/specialisms";

const disciplineSlugs = specialisms.map(s => s.slug);
const discipline = z.string().refine(value => disciplineSlugs.some(slug => slug === value), "Invalid discipline");
const shortText = z.string().trim().min(1).max(120);
const phone = z.string().trim().regex(/^\+?[0-9][0-9 ()-]{6,19}$/, "Invalid phone").refine(phone => {const digits=phone.replace(/\D/g,""); return digits.length>=8 && digits.length<=15;});
const common = { consent: z.literal(true), policyVersion: z.string().trim().min(1).max(64), idempotencyKey: z.uuid() };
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
    const parsed = new URL(value); return parsed.protocol === "https:" && !parsed.username && !parsed.password;
  }, "Use an HTTPS portfolio link").optional(),
});

export type EmployerIntake = z.infer<typeof employerIntake>;
export type ProfessionalIntake = z.infer<typeof professionalIntake>;
