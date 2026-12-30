import {getPortalPrivacyConfig,getOrganizationAccessConfig,getOrganizationGovernanceConfig,getStaffLifecycleConfig} from "./account-governance-env";
import {getCommercialReadConfig,getCommercialWriteConfig,getPlacementConfig} from "./commercial-env";
import {getAuthConfig} from "./appwrite-env";
import {getIntakeConfig} from "./intake-env";
import {getPortalIntakeConfig,getPortalApplicationConfig,getPortalReadConfig} from "./portal-env";
import {getRecruitmentConfig} from "./recruitment-env";
import {getJobsConfig,getApplicationConfig} from "./jobs-env";
import {getVerificationConfig,getEvidenceConfig,notificationMonitorEnabled} from "./verification-env";

/** Pure gate metadata, not provider/UAT certification. Never return secrets. */
export function releaseStatus(env:Record<string,string|undefined>){
  const auth=getAuthConfig(env),job=getJobsConfig(env);
  return [
    {name:"Account authentication",enabled:!!auth,blocker:"Appwrite credentials / authentication configuration"},
    {name:"Guest intake",enabled:!!getIntakeConfig(env),blocker:"Intake staging, consent, challenge and outbox gates"},
    {name:"Account-linked recruitment",enabled:!!getPortalIntakeConfig(env),blocker:"Schema v8 / portal staging and intake gates"},
    {name:"Staff lifecycle management",enabled:!!getStaffLifecycleConfig(env),blocker:"Staff lifecycle v9 staging attestation"},
    {name:"Portal consent withdrawal",enabled:!!getPortalPrivacyConfig(env),blocker:"Portal privacy staging attestation"},
    {name:"Employer organization access",enabled:!!getOrganizationAccessConfig(env),blocker:"Schema v9, organization staging and recruitment gates"},
    {name:"Organization access revocation",enabled:!!getOrganizationGovernanceConfig(env),blocker:"Organization governance staging attestation"},
    {name:"Account status tracking",enabled:!!getPortalReadConfig(env),blocker:"Schema v8 / portal staging attestation"},
    {name:"Recruitment / ATS",enabled:!!getRecruitmentConfig(env),blocker:"Recruitment staging and authentication gates"},
    {name:"Job management",enabled:!!job,blocker:"Jobs staging / recruitment gates"},
    {name:"Public job board",enabled:!!job?.publicEnabled,blocker:"Public job release gate"},
    {name:"Guest job application",enabled:!!getApplicationConfig(env),blocker:"Public jobs / applications / intake gates"},
    {name:"Account job application",enabled:!!getPortalApplicationConfig(env),blocker:"Account recruitment and application gates"},
    {name:"Commercial register",enabled:!!getCommercialReadConfig(env),blocker:"Schema v10, approved commercial procedure and staging"},
    {name:"Commercial record writes",enabled:!!getCommercialWriteConfig(env),blocker:"Commercial write release gate"},
    {name:"Placement confirmation",enabled:!!getPlacementConfig(env),blocker:"Commercial and recruitment gates"},
    {name:"Verification",enabled:!!getVerificationConfig(env),blocker:"Verification staging and consent gates"},
    {name:"Evidence upload",enabled:!!getEvidenceConfig(env),blocker:"Evidence storage / scanner verification"},
    {name:"Notification monitoring",enabled:notificationMonitorEnabled(env),blocker:"Notification monitor gate"},
  ];
}
