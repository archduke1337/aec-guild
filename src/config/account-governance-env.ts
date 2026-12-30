import { getAuthConfig } from "./appwrite-env";
import { getPortalReadConfig } from "./portal-env";
import { getRecruitmentConfig } from "./recruitment-env";

/** Withdrawal must not require processing, intake, publication or marketing gates. */
export function getPortalPrivacyConfig(env:Record<string,string|undefined>){
  return env.AEC_PORTAL_PRIVACY_STAGING_VERIFIED==="true"?getPortalReadConfig(env):null;
}
/** Revocation/read of the operator register remains possible after access closes. */
export function getOrganizationGovernanceConfig(env:Record<string,string|undefined>){
  return env.AEC_ORGANIZATION_ACCESS_STAGING_VERIFIED==="true"?getAuthConfig(env):null;
}
export function getOrganizationAccessConfig(env:Record<string,string|undefined>){
  const auth=getOrganizationGovernanceConfig(env);
  return auth&&env.AEC_ORGANIZATION_ACCESS_ENABLED==="true"&&getPortalReadConfig(env)&&getRecruitmentConfig(env)?auth:null;
}

/** Once staged migration is attested, all invitation redemption and staff status mutations share a lifecycle lock. */
export function getStaffLifecycleConfig(env:Record<string,string|undefined>){
  return env.AEC_STAFF_LIFECYCLE_STAGING_VERIFIED==="true"&&env.APPWRITE_API_KEY?.trim()?getAuthConfig(env):null;
}
