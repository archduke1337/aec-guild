import { createHmac,timingSafeEqual } from "node:crypto";
import type { Job,PublicJob } from "./rows";
import { normalizeCity } from "./contracts";
/** HMAC covers every field whose public disclosure was approved; not mutable counters. */
export function approvalDigest(job:Job,secret:string){
  return createHmac("sha256",secret).update(JSON.stringify([job.$id,job.teamId,job.requirementId,job.ownerId,job.slug,job.publicTitle,job.disciplineId,job.city,job.normalizedCity,job.mode,job.employmentType,job.expMinMonths,job.expMaxMonths,job.publicDescription,new Date(job.expiresAt).toISOString(),job.approvedBy??null,job.approvedAt?new Date(job.approvedAt).toISOString():null])).digest("hex");
}
export function approved(job:Job,secret:string){
  if(!job.approvedBy||!job.approvedAt||!job.approvalDigest||job.normalizedCity!==normalizeCity(job.city))return false;
  const stored=Buffer.from(job.approvalDigest,"hex"),expected=Buffer.from(approvalDigest(job,secret),"hex");
  return stored.length===expected.length&&timingSafeEqual(stored,expected);
}
export function liveJob(job:Job,now:number,secret:string){
  return job.status==="published"&&approved(job,secret)&&!!job.publishedBy&&job.publishedBy!==job.approvedBy&&!!job.publishedAt&&!!job.approvedAt&&Date.parse(job.approvedAt)<=Date.parse(job.publishedAt)&&Date.parse(job.publishedAt)<=now&&now<Date.parse(job.expiresAt)&&!job.closedAt;
}
export function effectiveJobStatus(job:Job,now:number){
  return job.status==="published"&&Date.parse(job.expiresAt)<=now?"expired":job.status;
}
export function publicProjection(job:Job):PublicJob{
  return {slug:job.slug,title:job.publicTitle,discipline:job.disciplineId,city:job.city,mode:job.mode,employmentType:job.employmentType,experienceMin:job.expMinMonths,experienceMax:job.expMaxMonths,description:job.publicDescription,postedAt:job.publishedAt!,expiresAt:job.expiresAt};
}
