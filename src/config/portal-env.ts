import { getAuthConfig } from "./appwrite-env";
import { getIntakeConfig } from "./intake-env";
import { getApplicationConfig } from "./jobs-env";

/** Enrollment/ATS schema v8 is additive; account-only pilot stays available.
 * Both explicit attestation and existing consent/intake gates are mandatory. */
export function getPortalReadConfig(env:Record<string,string|undefined>){
  return env.AEC_PORTAL_RECRUITMENT_STAGING_VERIFIED==="true"?getAuthConfig(env):null;
}
export function getPortalIntakeConfig(env:Record<string,string|undefined>){
  if(env.AEC_PORTAL_RECRUITMENT_ENABLED!=="true"||!getPortalReadConfig(env))return null;
  return getIntakeConfig(env);
}
export function getPortalApplicationConfig(env:Record<string,string|undefined>){
  return getPortalIntakeConfig(env)?getApplicationConfig(env):null;
}
