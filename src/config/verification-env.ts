import {z} from "zod";
import {getAuthConfig,normalizeAppwriteEnv} from "./appwrite-env";
import {getRecruitmentConfig} from "./recruitment-env";
const gate=z.object({AEC_VERIFICATION_ENABLED:z.literal("true"),AEC_VERIFICATION_STAGING_VERIFIED:z.literal("true"),AEC_VERIFICATION_CONSENT_APPROVED:z.literal("true"),AEC_VERIFICATION_POLICY_VERSION:z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/),AEC_VERIFICATION_HMAC_SECRET:z.string().min(32)});
export function getVerificationConfig(env:Record<string,string|undefined>){
  const auth=getAuthConfig(env),recruitment=getRecruitmentConfig(env),parsed=gate.safeParse(env);
  if(!auth||!recruitment||!parsed.success)return null;
  const c=parsed.data;
  if([auth.APPWRITE_RUNTIME_API_KEY,auth.APPWRITE_AUTH_API_KEY,auth.APPWRITE_LOGIN_RATE_SECRET,recruitment.AEC_RECRUITMENT_HMAC_SECRET,env.AEC_JOB_HMAC_SECRET,env.AEC_INTAKE_HMAC_SECRET].includes(c.AEC_VERIFICATION_HMAC_SECRET))return null;
  return {...c,teamId:auth.APPWRITE_STAFF_TEAM_ID,APP_BASE_URL:auth.APP_BASE_URL};
}
const evidence=z.object({AEC_EVIDENCE_UPLOADS_ENABLED:z.literal("true"),AEC_EVIDENCE_SCANNER_VERIFIED:z.literal("true"),APPWRITE_VERIFICATION_BUCKET_ID:z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,35}$/),APPWRITE_EVIDENCE_FILES_API_KEY:z.string().min(1),AEC_EVIDENCE_SCAN_SECRET:z.string().min(32)});
export function getEvidenceConfig(env:Record<string,string|undefined>){
  const verification=getVerificationConfig(env),auth=getAuthConfig(env);
  if(!verification||!auth)return null;
  env=normalizeAppwriteEnv(env);
  const parsed=evidence.safeParse(env);
  if(!parsed.success)return null;
  const c=parsed.data;
  if([env.APPWRITE_RUNTIME_API_KEY,env.APPWRITE_AUTH_API_KEY,env.APPWRITE_PROVISIONING_API_KEY,env.APPWRITE_NOTIFICATION_API_KEY,env.APPWRITE_EVIDENCE_SCANNER_API_KEY].includes(c.APPWRITE_EVIDENCE_FILES_API_KEY)||[verification.AEC_VERIFICATION_HMAC_SECRET,env.AEC_JOB_HMAC_SECRET,env.AEC_INTAKE_HMAC_SECRET,env.AEC_RECRUITMENT_HMAC_SECRET,env.APPWRITE_LOGIN_RATE_SECRET,c.APPWRITE_EVIDENCE_FILES_API_KEY,env.APPWRITE_RUNTIME_API_KEY,env.APPWRITE_AUTH_API_KEY].includes(c.AEC_EVIDENCE_SCAN_SECRET)||c.APPWRITE_VERIFICATION_BUCKET_ID===env.APPWRITE_PRIVATE_INTAKE_BUCKET_ID||c.APPWRITE_VERIFICATION_BUCKET_ID===env.APPWRITE_PUBLIC_ASSETS_BUCKET_ID)return null;
  return {...verification,...c,endpoint:auth.APPWRITE_ENDPOINT,projectId:auth.APPWRITE_PROJECT_ID};
}
export type VerificationConfig=NonNullable<ReturnType<typeof getVerificationConfig>>;
export type EvidenceConfig=NonNullable<ReturnType<typeof getEvidenceConfig>>;
export function notificationMonitorEnabled(env:Record<string,string|undefined>){return env.AEC_NOTIFICATION_MONITOR_ENABLED==="true"&&!!getAuthConfig(env);}
