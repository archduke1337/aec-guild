import { z } from "zod";
import { createHmac } from "node:crypto";

const endpoint = z.url().refine((value) => {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return url.protocol === "https:" && url.pathname.replace(/\/$/, "").endsWith("/v1") && !url.username && !url.password && !url.search && !url.hash;
}, "Use an HTTPS Appwrite /v1 endpoint").transform(value=>new URL(value).href.replace(/\/$/,""));
const id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,35}$/);

export const appwritePublicConfig = z.object({
  APPWRITE_ENDPOINT: endpoint,
  APPWRITE_PROJECT_ID: id,
  APPWRITE_DATABASE_ID: id,
  APPWRITE_STAFF_TEAM_ID: id,
});
export const appwriteRuntimeConfig = appwritePublicConfig.extend({
  APPWRITE_RUNTIME_API_KEY: z.string().trim().min(1),
});

/** Validate raw inputs before normalization can overwrite legacy keys. */
export function credentialConflict(input:Record<string,string|undefined>){
  const shared=input.APPWRITE_API_KEY?.trim();
  return !!shared && [input.APPWRITE_AUTH_API_KEY,input.APPWRITE_RUNTIME_API_KEY].some(k=>k?.trim()&&k.trim()!==shared);
}

/** Single service-key mode is an explicit deployment choice. Never infer it
 * from two accidentally identical legacy credentials. */
export function normalizeAppwriteEnv(input:Record<string,string|undefined>){
  const shared=input.APPWRITE_API_KEY?.trim();
  if(!shared)return input;
  return {...input,
    APPWRITE_DATABASE_ID:input.APPWRITE_DATABASE_ID||"aec_guild",
    APPWRITE_STAFF_TEAM_ID:input.APPWRITE_STAFF_TEAM_ID||"aec_staff",
    APPWRITE_RUNTIME_API_KEY:shared,
    APPWRITE_AUTH_API_KEY:shared,
    APPWRITE_AUTH_ENABLED:input.APPWRITE_AUTH_ENABLED||"true",
    APPWRITE_REQUIRE_MFA:input.APPWRITE_REQUIRE_MFA||"true",
    APP_BASE_URL:input.APP_BASE_URL||(input.VERCEL_PROJECT_PRODUCTION_URL?"https://"+input.VERCEL_PROJECT_PRODUCTION_URL:"http://localhost:3000"),
    APPWRITE_LOGIN_RATE_SECRET:input.APPWRITE_LOGIN_RATE_SECRET||createHmac("sha256",shared).update("aec-guild:login-rate:v1").digest("hex"),
  };
}

export function readRuntimeConfig(input: Record<string, string | undefined>) {
  if(credentialConflict(input))throw new Error("Invalid Appwrite configuration: conflicting service credentials");
  const result = appwriteRuntimeConfig.safeParse(normalizeAppwriteEnv(input));
  if (!result.success) {
    // Only names of missing/invalid variables, never their values.
    const fields = result.error.issues.map(issue => issue.path.join(".")).join(", ");
    throw new Error("Invalid Appwrite configuration: " + fields);
  }
  return result.data;
}

export const baseUrl = z.url().refine(value => {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  return (url.protocol === "https:" || (loopback && url.protocol === "http:")) &&
    url.pathname === "/" && !url.username && !url.password && !url.search && !url.hash;
}, "Use the exact HTTPS application origin (or local loopback HTTP)");

export const appwriteAuthConfig = appwriteRuntimeConfig.extend({
  APPWRITE_AUTH_ENABLED: z.literal("true"),
  APPWRITE_REQUIRE_MFA: z.enum(["true","false"]).default("false"),
  APPWRITE_RECOVERY_ENABLED: z.enum(["true","false"]).default("false"),
  APP_BASE_URL: baseUrl,
  APPWRITE_AUTH_API_KEY: z.string().trim().min(1),
  APPWRITE_LOGIN_RATE_SECRET: z.string().min(32),
});

/** Auth is opt-in; disabled or incomplete configuration never opens an auth path. */
export function getAuthConfig(input: Record<string, string | undefined>) {
  const shared=input.APPWRITE_API_KEY?.trim();
  if(credentialConflict(input))return null;
  input=normalizeAppwriteEnv(input);
  if(input.APPWRITE_AUTH_ENABLED!=="true")return null;
  const parsed = appwriteAuthConfig.safeParse(input);
  if(!parsed.success)return null;
  const c=parsed.data;
  // Public deployments must not authenticate with plaintext cookies, or run
  // production staff MFA by default. Explicit single-key deployments may opt out.
  const https=new URL(c.APP_BASE_URL).protocol==="https:";
  if((input.VERCEL==="1"&&!https)||((input.VERCEL_ENV==="production"||(input.NODE_ENV==="production"&&https))&&c.APPWRITE_REQUIRE_MFA!=="true"&&!(shared&&input.APPWRITE_REQUIRE_MFA==="false")))return null;
  if([c.APPWRITE_AUTH_API_KEY,c.APPWRITE_RUNTIME_API_KEY,input.APPWRITE_PROVISIONING_API_KEY,input.APPWRITE_NOTIFICATION_API_KEY,input.APPWRITE_EVIDENCE_FILES_API_KEY,input.APPWRITE_EVIDENCE_SCANNER_API_KEY,input.APPWRITE_JOB_EXPIRY_API_KEY].includes(c.APPWRITE_LOGIN_RATE_SECRET))return null;
  const keys=[c.APPWRITE_AUTH_API_KEY,...(shared?[]:[c.APPWRITE_RUNTIME_API_KEY]),input.APPWRITE_PROVISIONING_API_KEY,input.APPWRITE_NOTIFICATION_API_KEY,input.APPWRITE_EVIDENCE_FILES_API_KEY,input.APPWRITE_EVIDENCE_SCANNER_API_KEY,input.APPWRITE_JOB_EXPIRY_API_KEY].filter(k=>!!k).map(k=>k!.trim());
  if(new Set(keys).size!==keys.length)return null;
  return c;
}
