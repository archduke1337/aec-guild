import { z } from "zod";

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

export function readRuntimeConfig(input: Record<string, string | undefined>) {
  const result = appwriteRuntimeConfig.safeParse(input);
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
}).refine(config => config.APPWRITE_AUTH_API_KEY !== config.APPWRITE_RUNTIME_API_KEY, { path: ["APPWRITE_AUTH_API_KEY"], message: "Use separate auth and runtime keys" });

/** Auth is opt-in; disabled or incomplete configuration never opens an auth path. */
export function getAuthConfig(input: Record<string, string | undefined>) {
  if(input.APPWRITE_AUTH_ENABLED!=="true")return null;
  const parsed = appwriteAuthConfig.safeParse(input);
  if(!parsed.success)return null;
  const c=parsed.data;
  // Public deployments must not authenticate with plaintext cookies, or run
  // production staff access without enforced MFA.
  const https=new URL(c.APP_BASE_URL).protocol==="https:";
  if((input.VERCEL==="1"&&!https)||((input.VERCEL_ENV==="production"||(input.NODE_ENV==="production"&&https))&&c.APPWRITE_REQUIRE_MFA!=="true"))return null;
  if([c.APPWRITE_AUTH_API_KEY,c.APPWRITE_RUNTIME_API_KEY,input.APPWRITE_PROVISIONING_API_KEY,input.APPWRITE_NOTIFICATION_API_KEY,input.APPWRITE_EVIDENCE_FILES_API_KEY,input.APPWRITE_EVIDENCE_SCANNER_API_KEY,input.APPWRITE_JOB_EXPIRY_API_KEY].includes(c.APPWRITE_LOGIN_RATE_SECRET))return null;
  const keys=[c.APPWRITE_AUTH_API_KEY,c.APPWRITE_RUNTIME_API_KEY,input.APPWRITE_PROVISIONING_API_KEY,input.APPWRITE_NOTIFICATION_API_KEY,input.APPWRITE_EVIDENCE_FILES_API_KEY,input.APPWRITE_EVIDENCE_SCANNER_API_KEY,input.APPWRITE_JOB_EXPIRY_API_KEY].filter(k=>!!k).map(k=>k!.trim());
  if(new Set(keys).size!==keys.length)return null;
  return c;
}
