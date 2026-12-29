import {describe,expect,it} from "vitest";
import {readFileSync} from "node:fs";
import {getAuthConfig,appwritePublicConfig} from "@/config/appwrite-env";
import {getIntakeConfig} from "@/config/intake-env";
import {getRecruitmentConfig} from "@/config/recruitment-env";
import {getApplicationConfig} from "@/config/jobs-env";
import {professionalIntake} from "@/domains/intake/schemas";
const template=Object.fromEntries(readFileSync(".env.example","utf8").split("\n").filter(l=>/^[A-Z_]+=/.test(l)).map(l=>l.split(/=(.*)/s).slice(0,2)));
const auth={...template,APPWRITE_ENDPOINT:"https://appwrite.example.invalid/v1",APPWRITE_PROJECT_ID:"test-project",APPWRITE_DATABASE_ID:"test-db",APPWRITE_STAFF_TEAM_ID:"test-staff",APPWRITE_RUNTIME_API_KEY:"test-runtime-key",APPWRITE_AUTH_API_KEY:"test-session-key",APPWRITE_LOGIN_RATE_SECRET:"x".repeat(32),APPWRITE_AUTH_ENABLED:"true",APP_BASE_URL:"http://localhost:3000"};
describe("actual environment template compatibility",()=>{
  it("renders a copied blank template as closed configuration, never throwing",()=>{
    expect(getAuthConfig(template)).toBeNull();
    expect(getIntakeConfig(template)).toBeNull();
    expect(getApplicationConfig(template)).toBeNull();
    expect(appwritePublicConfig.safeParse(template).success).toBe(false);
  });
  it("fails closed for malformed endpoint, origin and enabled consent URL",()=>{
    for(const url of ["","bad", "http://appwrite.example.invalid/v1"]){
      expect(getAuthConfig({...auth,APPWRITE_ENDPOINT:url})).toBeNull();
    }
    expect(getAuthConfig({...auth,APP_BASE_URL:""})).toBeNull();
    const configured={...auth,AEC_INTAKE_ENABLED:"true",AEC_INTAKE_STAGING_VERIFIED:"true",AEC_CONSENT_APPROVED:"true",AEC_OUTBOX_VERIFIED:"true",AEC_CONSENT_POLICY_VERSION:"test-v1",AEC_INTAKE_HMAC_SECRET:"y".repeat(32),TURNSTILE_SITE_KEY:"synthetic-site",TURNSTILE_SECRET_KEY:"synthetic-secret"};
    expect(getIntakeConfig({...configured,AEC_CONSENT_POLICY_URL:""})).toBeNull();
    expect(getIntakeConfig({...configured,AEC_CONSENT_POLICY_URL:"not a url"})).toBeNull();
    expect(getIntakeConfig({...configured,AEC_CONSENT_POLICY_URL:"https://guild.example.invalid/privacy"})).not.toBeNull();
  });
  it("permits enabled recruitment with unapproved introduction notice blank, without enabling disclosure",()=>{
    const env={...auth,AEC_RECRUITMENT_ENABLED:"true",AEC_RECRUITMENT_STAGING_VERIFIED:"true",AEC_RECRUITMENT_HMAC_SECRET:"z".repeat(32),AEC_INTRODUCTION_VERIFIED:"true",AEC_INTRODUCTION_NOTICE_VERSION:""};
    expect(getRecruitmentConfig(env)?.introductionEnabled).toBe(false);
    expect(getRecruitmentConfig({...env,AEC_INTRODUCTION_NOTICE_VERSION:"test-v1"})?.introductionEnabled).toBe(true);
  });
  it("reports an invalid portfolio URL rather than throwing during safeParse",()=>{
    const candidate={email:"synthetic@example.invalid",phone:"+919999999999",city:"Pune",discipline:"bim",consent:true,policyVersion:"test-v1",idempotencyKey:"302254dc-dfa5-4256-9e20-1ba26a7f8fab",fullName:"Synthetic Candidate",experienceMonths:12,availability:"available_now"};
    expect(professionalIntake.safeParse({...candidate,portfolioUrl:"https://example.invalid/portfolio"}).success).toBe(true);
    expect(professionalIntake.safeParse({...candidate,portfolioUrl:"broken URL"}).success).toBe(false);
  });
});
