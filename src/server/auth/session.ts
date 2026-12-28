import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { getAuthConfig } from "@/config/appwrite-env";
import { staffCookie } from "./cookie";
import { MfaRequired,resolveStaff } from "./resolve";
import type { StaffIdentity } from "@/domains/identity/staff";

export type StaffSession = {status:"disabled"|"anonymous"|"unavailable"} | {status:"authenticated"; actor:StaffIdentity};
/** Request-local React memoization only. Never cache membership across requests. */
export const currentStaff = cache(async (): Promise<StaffSession> => {
  const config=getAuthConfig(process.env);
  if (!config) return {status:"disabled"};
  const secret=(await cookies()).get(staffCookie(config.APP_BASE_URL).name)?.value;
  if (!secret) return {status:"anonymous"};
  try {
    const actor=await resolveStaff(secret,config.APPWRITE_STAFF_TEAM_ID);
    return actor ? {status:"authenticated",actor} : {status:"anonymous"};
  } catch (error) { return {status:error instanceof MfaRequired?"anonymous":"unavailable"}; }
});
