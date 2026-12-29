import {describe,expect,it,vi,beforeEach} from "vitest";
import {createHash} from "node:crypto";
import {getAuthConfig,readRuntimeConfig} from "@/config/appwrite-env";
import {establishIdentity} from "@/domains/identity/staff";
import {matchesInvite,activationSchema,inviteInput} from "@/server/auth/invites";
import {profileInput,resolvePortal,updatePortal} from "@/server/portals/session";
const mocks=vi.hoisted(()=>({get:vi.fn(),getSession:vi.fn(),getRow:vi.fn(),createRow:vi.fn(),updateRow:vi.fn()}));
vi.mock("server-only",()=>({}));
vi.mock("@/server/appwrite/clients",()=>({
  createSessionClient:()=>({account:{get:mocks.get,getSession:mocks.getSession}}),
  createRuntimeClient:()=>({databaseId:"db",tables:{getRow:mocks.getRow,createRow:mocks.createRow,updateRow:mocks.updateRow}}),
}));
vi.mock("next/headers",()=>({cookies:async()=>({get:()=>undefined})}));
const env={APPWRITE_ENDPOINT:"https://provider.example.invalid/v1",APPWRITE_PROJECT_ID:"synthetic",APPWRITE_API_KEY:"synthetic-service-key",APP_BASE_URL:"https://guild.example.invalid",APPWRITE_REQUIRE_MFA:"false",VERCEL:"1",VERCEL_ENV:"production"};
describe("explicit shared-key mode",()=>{
  it("supports three operator inputs and default resource IDs, with explicit password-only mode",()=>{
    const c=getAuthConfig(env);
    expect(c).toMatchObject({APPWRITE_AUTH_API_KEY:env.APPWRITE_API_KEY,APPWRITE_RUNTIME_API_KEY:env.APPWRITE_API_KEY,APPWRITE_DATABASE_ID:"aec_guild",APPWRITE_STAFF_TEAM_ID:"aec_staff",APPWRITE_REQUIRE_MFA:"false"});
    expect(c?.APPWRITE_LOGIN_RATE_SECRET).toHaveLength(64);
    expect(readRuntimeConfig(env).APPWRITE_RUNTIME_API_KEY).toBe(env.APPWRITE_API_KEY);
    expect(getAuthConfig({...env,APPWRITE_AUTH_ENABLED:"false"})).toBeNull();
    expect(getAuthConfig({...env,APPWRITE_PROVISIONING_API_KEY:env.APPWRITE_API_KEY})).toBeNull();
    expect(getAuthConfig({...env,APPWRITE_AUTH_API_KEY:"different"})).toBeNull();
    expect(getAuthConfig({...env,APP_BASE_URL:"http://localhost:3000"})).toBeNull();
  });
});
describe("operator invite, not email verification",()=>{
  it("allows operator-enrolled profile only with confirmed membership and original identity",()=>{
    const user={$id:"u",status:true,emailVerification:false},m={userId:"u",teamId:"staff",confirm:true,roles:["owner"]},p={$id:"u",authUserId:"u",teamId:"staff",displayName:"Synthetic",active:true,timezone:"Asia/Kolkata"};
    expect(establishIdentity(user,[m],p,"staff")).toBeNull();
    expect(establishIdentity(user,[m],{...p,operatorEnrolled:true},"staff")?.roles).toEqual(["owner"]);
    expect(establishIdentity(user,[{...m,confirm:false}],{...p,operatorEnrolled:true},"staff")).toBeNull();
    expect(establishIdentity(user,[m],{...p,operatorEnrolled:true,active:false},"staff")).toBeNull();
  });
  it("requires expiring matching invite code and disallows issuing an owner invite",()=>{
    const code="u."+"x".repeat(43),hash=createHash("sha256").update(code).digest("hex");
    expect(matchesInvite(code,hash,new Date(Date.now()+60000).toISOString())).toBe(true);
    expect(matchesInvite(code+"a",hash,new Date(Date.now()+60000).toISOString())).toBe(false);
    expect(matchesInvite(code,hash,new Date(Date.now()-1000).toISOString())).toBe(false);
    expect(activationSchema.safeParse({code,password:"synthetic-good-password",confirm:"different-password"}).success).toBe(false);
    expect(inviteInput.safeParse({email:"a@example.invalid",name:"A",role:"owner"}).success).toBe(false);
  });
});
const row={$id:"u",authUserId:"u",kind:"candidate",displayName:"Synthetic",headline:"BIM",city:"Pune",$permissions:[]};
beforeEach(()=>{
  vi.resetAllMocks();mocks.get.mockResolvedValue({$id:"u",status:true,email:"u@example.invalid",emailVerification:false,name:"Synthetic"});
  mocks.getSession.mockResolvedValue({userId:"u",$createdAt:new Date(Date.now()-1000).toISOString(),expire:new Date(Date.now()+60000).toISOString()});
  mocks.getRow.mockImplementation(async({tableId}:{tableId:string})=>{if(tableId==="staff_profiles")throw {code:404};return row;});
});
describe("portal UID-bound ABAC",()=>{
  it("reads only the session owner's profile and never calls email verified",async()=>{
    expect(await resolvePortal("secret","candidate")).toMatchObject({userId:"u",emailVerified:false});
    expect(mocks.getRow).toHaveBeenCalledWith({databaseId:"db",tableId:"portal_profiles",rowId:"u"});
    expect(await resolvePortal("secret","employer")).toBeNull();
  });
  it("denies staff and inconsistent provider session UID without profile writes",async()=>{
    mocks.getRow.mockResolvedValue(row);expect(await resolvePortal("secret","candidate",true)).toBeNull();
    mocks.getSession.mockResolvedValue({userId:"other",expire:new Date(Date.now()+60000).toISOString()});
    expect(await resolvePortal("secret","candidate",true)).toBeNull();expect(mocks.createRow).not.toHaveBeenCalled();
  });
  it("rejects supplied identity or role, writes only to own existing profile",async()=>{
    expect(profileInput.safeParse({displayName:"Synthetic",headline:"BIM",city:"Pune",kind:"employer"}).success).toBe(false);
    expect(await updatePortal("secret","candidate",{displayName:"Synthetic",headline:"BIM",city:"Pune"})).toBe(true);
    expect(mocks.updateRow).toHaveBeenCalledWith({databaseId:"db",tableId:"portal_profiles",rowId:"u",permissions:[],data:{displayName:"Synthetic",headline:"BIM",city:"Pune"}});
    expect(await updatePortal("secret","employer",{displayName:"Synthetic",headline:"BIM",city:"Pune"})).toBe(false);
    expect(mocks.updateRow).toHaveBeenCalledTimes(1);
  });
});
