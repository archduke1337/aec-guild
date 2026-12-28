import { z } from "zod";

const endpoint = z.url().refine((value) => {
  const url = new URL(value);
  return url.protocol === "https:" && url.pathname.replace(/\/$/, "").endsWith("/v1") && !url.username && !url.password && !url.search && !url.hash;
}, "Use an HTTPS Appwrite /v1 endpoint");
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
  const parsed = appwriteAuthConfig.safeParse(input);
  return parsed.success && (input.VERCEL !== "1" || new URL(parsed.data.APP_BASE_URL).protocol === "https:") ? parsed.data : null;
}
