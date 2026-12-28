import { z } from "zod";

const endpoint = z.url().refine((value) => {
  const url = new URL(value);
  return url.protocol === "https:" && url.pathname.replace(/\/$/, "").endsWith("/v1") && !url.username && !url.password && !url.search && !url.hash;
}, "Use an HTTPS Appwrite /v1 endpoint");
const id = z.string().trim().min(1).max(36);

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
