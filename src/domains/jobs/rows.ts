import { z } from "zod";
import { appwriteId as id } from "@/domains/identity/staff";
import { applicationStatuses,disciplineSchema,employmentTypes,jobStatuses,slugSchema,workModes } from "./contracts";
const rev=z.number().int().min(1).max(2147483647),dt=z.iso.datetime({offset:true}),text=z.string().min(1).max(120);
export const jobRow=z.object({
  $id:id,teamId:id,requirementId:id,ownerId:id,slug:slugSchema,revision:rev,applicationRevision:z.number().int().min(0).max(2147483647),
  publicTitle:text,disciplineId:disciplineSchema,city:text,normalizedCity:text,mode:z.enum(workModes),employmentType:z.enum(employmentTypes),
  expMinMonths:z.number().int().min(0).max(600),expMaxMonths:z.number().int().min(0).max(600),publicDescription:z.string().min(30).max(4000),
  expiresAt:dt,status:z.enum(jobStatuses),createdBy:id,
  approvedBy:id.nullish(),approvedAt:dt.nullish(),approvalDigest:z.string().regex(/^[a-f0-9]{64}$/).nullish(),publishedBy:id.nullish(),publishedAt:dt.nullish(),closedAt:dt.nullish(),closureReason:z.string().max(240).nullish(),
}).refine(r=>r.expMinMonths<=r.expMaxMonths);
export const applicationRow=z.object({
  $id:id,teamId:id,jobId:id,professionalId:id,intakeSubmissionId:id,ownerId:id,revision:rev,status:z.enum(applicationStatuses),appliedAt:dt,
  reviewedBy:id.nullish(),reviewedAt:dt.nullish(),reviewReason:z.string().max(240).nullish(),convertedSubmissionId:id.nullish(),
});
export type Job=z.infer<typeof jobRow>;
export type Application=z.infer<typeof applicationRow>;
export type PublicJob={slug:string;title:string;discipline:string;city:string;mode:string;employmentType:string;experienceMin:number;experienceMax:number;description:string;postedAt:string;expiresAt:string};
