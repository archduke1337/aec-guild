import { z } from "zod";
import { getAuthConfig } from "./appwrite-env";

const configSchema=z.object({
  AEC_RECRUITMENT_ENABLED:z.literal("true"),
  AEC_RECRUITMENT_STAGING_VERIFIED:z.literal("true"),
  AEC_RECRUITMENT_HMAC_SECRET:z.string().min(32),
  AEC_INTRODUCTION_VERIFIED:z.enum(["true","false"]).default("false"),
  AEC_INTRODUCTION_NOTICE_VERSION:z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/).optional(),
});
export function getRecruitmentConfig(env:Record<string,string|undefined>){
  const auth=getAuthConfig(env),parsed=configSchema.safeParse(env);
  if(!auth||!parsed.success)return null;
  const config=parsed.data;
  if([auth.APPWRITE_RUNTIME_API_KEY,auth.APPWRITE_AUTH_API_KEY,auth.APPWRITE_LOGIN_RATE_SECRET,env.AEC_INTAKE_HMAC_SECRET].includes(config.AEC_RECRUITMENT_HMAC_SECRET))return null;
  return {...config,APP_BASE_URL:auth.APP_BASE_URL,introductionEnabled:config.AEC_INTRODUCTION_VERIFIED==="true"&&Boolean(config.AEC_INTRODUCTION_NOTICE_VERSION)};
}
