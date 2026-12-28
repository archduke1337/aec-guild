import { z } from "zod";
import { getRecruitmentConfig } from "./recruitment-env";
import { getIntakeConfig } from "./intake-env";
import { getAuthConfig } from "./appwrite-env";
const schema=z.object({
  AEC_JOBS_ENABLED:z.literal("true"),
  AEC_JOBS_STAGING_VERIFIED:z.literal("true"),
  AEC_JOB_HMAC_SECRET:z.string().min(32),
  AEC_PUBLIC_JOBS_ENABLED:z.enum(["true","false"]).default("false"),
  AEC_JOB_APPLICATIONS_ENABLED:z.enum(["true","false"]).default("false"),
});
export function getJobsConfig(env:Record<string,string|undefined>){
  const recruitment=getRecruitmentConfig(env),auth=getAuthConfig(env),parsed=schema.safeParse(env);
  if(!recruitment||!auth||!parsed.success)return null;
  const c=parsed.data;
  if([recruitment.AEC_RECRUITMENT_HMAC_SECRET,env.AEC_INTAKE_HMAC_SECRET,auth.APPWRITE_RUNTIME_API_KEY,auth.APPWRITE_LOGIN_RATE_SECRET,auth.APPWRITE_AUTH_API_KEY].includes(c.AEC_JOB_HMAC_SECRET))return null;
  return {...c,teamId:auth.APPWRITE_STAFF_TEAM_ID,APP_BASE_URL:auth.APP_BASE_URL,publicEnabled:c.AEC_PUBLIC_JOBS_ENABLED==="true"};
}
export function getApplicationConfig(env:Record<string,string|undefined>){
  const jobs=getJobsConfig(env),intake=getIntakeConfig(env);
  return jobs?.publicEnabled&&jobs.AEC_JOB_APPLICATIONS_ENABLED==="true"&&intake?{jobs,intake}:null;
}
export type JobsConfig=NonNullable<ReturnType<typeof getJobsConfig>>;
