import { z } from "zod";
import { appwriteRuntimeConfig, baseUrl, getAuthConfig, normalizeAppwriteEnv } from "./appwrite-env";

/**
 * Explicit release gates. These are operator attestations, not a substitute
 * for actual staging verification or client-approved consent/privacy materials.
 */
export const intakeConfig = appwriteRuntimeConfig.extend({
  APP_BASE_URL:baseUrl,
  AEC_INTAKE_ENABLED:z.literal("true"),
  AEC_INTAKE_STAGING_VERIFIED:z.literal("true"),
  AEC_CONSENT_APPROVED:z.literal("true"),
  AEC_OUTBOX_VERIFIED:z.literal("true"),
  AEC_GUEST_EMAIL_VERIFIED:z.enum(["true","false"]).default("false"),
  AEC_CONSENT_POLICY_VERSION:z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/),
  AEC_CONSENT_POLICY_URL:z.url().refine(value=>{
    if(!URL.canParse(value))return false;
    const url=new URL(value);return url.protocol==="https:"&&!url.username&&!url.password&& !url.search && !url.hash;
  }),
  AEC_INTAKE_HMAC_SECRET:z.string().min(32),
  TURNSTILE_SITE_KEY:z.string().min(8).max(128),
  TURNSTILE_SECRET_KEY:z.string().min(8),
});
export type IntakeConfig=z.infer<typeof intakeConfig>;
export function getIntakeConfig(env:Record<string,string|undefined>):IntakeConfig|null{
  const auth=getAuthConfig(env);
  if(!auth)return null;
  env=normalizeAppwriteEnv(env);
  if(env.AEC_INTAKE_ENABLED!=="true")return null;
  const parsed=intakeConfig.safeParse(env);
  if(!parsed.success)return null;
  const config=parsed.data;
  if(env.VERCEL==="1" && new URL(config.APP_BASE_URL).protocol!=="https:")return null;
  // Do not use publicly known vendor test credentials on a deployed site.
  if(env.VERCEL==="1" && (/^[123]x0{18,}/.test(config.TURNSTILE_SITE_KEY)||/^[123]x0{18,}/.test(config.TURNSTILE_SECRET_KEY)))return null;
  if(config.AEC_INTAKE_HMAC_SECRET===env.APPWRITE_LOGIN_RATE_SECRET || [config.APPWRITE_RUNTIME_API_KEY,env.APPWRITE_AUTH_API_KEY,env.APPWRITE_PROVISIONING_API_KEY,env.APPWRITE_NOTIFICATION_API_KEY,env.APPWRITE_EVIDENCE_FILES_API_KEY,env.APPWRITE_EVIDENCE_SCANNER_API_KEY,env.APPWRITE_JOB_EXPIRY_API_KEY,config.TURNSTILE_SECRET_KEY].includes(config.AEC_INTAKE_HMAC_SECRET))return null;
  return config;
}
