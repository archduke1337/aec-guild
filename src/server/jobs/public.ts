import "server-only";
import { Query } from "node-appwrite";
import { getJobsConfig,type JobsConfig } from "@/config/jobs-env";
import { createRuntimeClient } from "@/server/appwrite/clients";
import { jobRow } from "@/domains/jobs/rows";
import { publicProjection } from "@/domains/jobs/policy";
import { normalizeCity,slugSchema,type JobFilters } from "@/domains/jobs/contracts";
import { JobData,conceal } from "./data";
import type { DB } from "@/server/recruitment/data";
const size=12;
export async function listPublished(db:DB,config:JobsConfig,filters:JobFilters,now:number){
  if(!config.publicEnabled)return {rows:[],page:filters.page,hasNext:false};
  const time=new Date(now).toISOString(),data=new JobData(db,config.teamId);
  const queries=[Query.equal("teamId",config.teamId),Query.equal("status","published"),Query.greaterThan("expiresAt",time),Query.limit(size),Query.offset((filters.page-1)*size),Query.orderDesc("publishedAt")];
  if(filters.discipline)queries.push(Query.equal("disciplineId",filters.discipline));
  if(filters.city)queries.push(Query.equal("normalizedCity",normalizeCity(filters.city)));
  if(filters.mode)queries.push(Query.equal("mode",filters.mode));
  if(filters.employmentType)queries.push(Query.equal("employmentType",filters.employmentType));
  if(filters.experience!==undefined){queries.push(Query.lessThanEqual("expMinMonths",filters.experience),Query.greaterThanEqual("expMaxMonths",filters.experience));}
  const result=await db.tables.listRows({databaseId:db.databaseId,tableId:"jobs",queries,total:false,ttl:0});
  const rows=await Promise.all(result.rows.map(async raw=>{
    const parsed=jobRow.safeParse(raw);
    if(!parsed.success)return null;
    const j=parsed.data;
    if(j.teamId!==config.teamId||(filters.discipline&&j.disciplineId!==filters.discipline)||(filters.city&&j.normalizedCity!==normalizeCity(filters.city))||(filters.mode&&j.mode!==filters.mode)||(filters.employmentType&&j.employmentType!==filters.employmentType)||(filters.experience!==undefined&&(j.expMinMonths>filters.experience||j.expMaxMonths<filters.experience)))return null;
    return conceal(async()=>{await data.live(j,config,now);return publicProjection(j);});
  }));
  return {rows:rows.filter(row=>row!==null),page:filters.page,hasNext:result.rows.length===size&&filters.page<100};
}
export async function readPublished(db:DB,config:JobsConfig,slug:string,now:number){
  if(!config.publicEnabled||!slugSchema.safeParse(slug).success)return null;
  return conceal(async()=>{const data=new JobData(db,config.teamId),job=await data.slug(slug);await data.live(job,config,now);return publicProjection(job);});
}
export async function publicJobs(filters:JobFilters){
  const config=getJobsConfig(process.env);
  if(!config?.publicEnabled)return {kind:"disabled" as const,rows:[],page:1,hasNext:false};
  try{return {kind:"ready" as const,...await listPublished(createRuntimeClient(),config,filters,Date.now())};}catch{return {kind:"unavailable" as const,rows:[],page:filters.page,hasNext:false};}
}
export async function publicJob(slug:string){
  const config=getJobsConfig(process.env);
  if(!config?.publicEnabled)return null;
  try{return await readPublished(createRuntimeClient(),config,slug,Date.now());}catch{return null;}
}
