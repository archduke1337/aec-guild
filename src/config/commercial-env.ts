import { getAuthConfig } from "./appwrite-env";
import { getRecruitmentConfig } from "./recruitment-env";
/** External commercial recordkeeping only; no checkout, pricing or tax logic. */
export function getCommercialReadConfig(env:Record<string,string|undefined>){
  return env.AEC_COMMERCIAL_STAGING_VERIFIED==="true"&&env.AEC_COMMERCIAL_PROCESS_APPROVED==="true"?getAuthConfig(env):null;
}
export function getCommercialWriteConfig(env:Record<string,string|undefined>){
  return env.AEC_COMMERCIAL_ENABLED==="true"?getCommercialReadConfig(env):null;
}
export function getPlacementConfig(env:Record<string,string|undefined>){
  return getRecruitmentConfig(env)?getCommercialWriteConfig(env):null;
}
