import {describe,it,expect,vi} from "vitest";
vi.mock("server-only",()=>({}));
vi.mock("@/server/auth/session",()=>({currentStaff:vi.fn()}));
import {fixture,manager} from "../helpers/recruitment-fixture";
import type {createRuntimeClient} from "@/server/appwrite/clients";
import type {StaffIdentity} from "@/domains/identity/staff";
import {changeStaffLifecycle,staffLifecycleInput} from "@/server/auth/staff-lifecycle";
import {withStaffLifecycleLock} from "@/server/auth/staff-lifecycle-lock";
import {matchesInvite} from "@/server/auth/invites";
import {setStaffStatus} from "@/server/auth/staff-status";
const owner:StaffIdentity={...manager,userId:"owner",roles:["owner"]};
function setup(enrolled=false){
  const f=fixture();f.set("staff_profiles","recruiter",{...f.get("staff_profiles","recruiter"),active:false,operatorEnrolled:enrolled});
  const member={$id:"membership",userId:"recruiter",teamId:"team",confirm:true,roles:["recruiter"]};
  const teams={listMemberships:vi.fn(async()=>({total:1,memberships:[member]})),updateMembership:vi.fn(async({roles}:{roles:string[]})=>{member.roles=roles;return member;})};
  const users={get:vi.fn(async()=>({$id:"recruiter",status:true,emailVerification:false})),deleteSessions:vi.fn(async()=>({}))};
  const db={...f.db,teams,users} as unknown as ReturnType<typeof createRuntimeClient>;
  return {...f,db,teams,users,member};
}
const reissue={action:"reissue",userId:"recruiter"} as const,role={action:"role",userId:"recruiter",role:"publisher",attested:"yes"} as const;
describe("staff lifecycle lock and invitation replacement",()=>{
  it("does not allow owners, non-owners or cross-team records, including role injection",async()=>{
    const f=setup();expect(staffLifecycleInput.safeParse({...role,role:"owner"}).success).toBe(false);
    expect(await changeStaffLifecycle(f.db,manager,reissue)).toEqual({kind:"denied"});
    expect(await changeStaffLifecycle(f.db,owner,{...reissue,userId:"owner"})).toEqual({kind:"denied"});
    f.member.roles=["owner"];expect(await changeStaffLifecycle(f.db,owner,reissue)).toEqual({kind:"denied"});
    f.member.roles=["recruiter"];f.member.teamId="foreign";expect(await changeStaffLifecycle(f.db,owner,reissue)).toEqual({kind:"denied"});
    expect(f.get("staff_lifecycle_locks","recruiter")).toBeUndefined();
  });
  it("reissues a pending invite with a new hash and invalidates the old code; cannot reset enrolled account",async()=>{
    const f=setup(),first=await changeStaffLifecycle(f.db,owner,reissue);expect(first.kind).toBe("reissued");if(first.kind!=="reissued")throw Error();
    const hash=f.get("staff_invites","recruiter")!;expect(matchesInvite(first.code,String(hash.codeHash),String(hash.expiresAt))).toBe(true);expect(JSON.stringify(hash)).not.toContain(first.code);
    const second=await changeStaffLifecycle(f.db,owner,reissue);expect(second.kind).toBe("reissued");if(second.kind!=="reissued")throw Error();
    const latest=f.get("staff_invites","recruiter")!;expect(matchesInvite(first.code,String(latest.codeHash),String(latest.expiresAt))).toBe(false);expect(matchesInvite(second.code,String(latest.codeHash),String(latest.expiresAt))).toBe(true);
    expect(f.get("staff_profiles","recruiter")?.active).toBe(false);expect(f.get("staff_lifecycle_locks","recruiter")).toBeUndefined();
    f.set("staff_profiles","recruiter",{...f.get("staff_profiles","recruiter"),operatorEnrolled:true});expect(await changeStaffLifecycle(f.db,owner,reissue)).toEqual({kind:"denied"});
  });
  it("serializes activation/status/reissue and leaves uncertain provider operations locked",async()=>{
    const f=setup();let release!:()=>void,entered!:()=>void;
    const wait=new Promise<void>(r=>{release=r;}),ready=new Promise<void>(r=>{entered=r;});
    const ongoing=withStaffLifecycleLock(f.db,"team","recruiter","activate",async()=>{entered();await wait;return true;});await ready;
    expect(await changeStaffLifecycle(f.db,owner,reissue)).toEqual({kind:"busy"});release();expect(await ongoing).toEqual({kind:"ok",value:true});
    expect(await withStaffLifecycleLock(f.db,"team","recruiter","test",async()=>{throw Error("timeout");})).toEqual({kind:"unconfirmed"});
    expect(await changeStaffLifecycle(f.db,owner,reissue)).toEqual({kind:"busy"});
  });
  it("fails closed on audit write and retains lock for explicit reconciliation",async()=>{
    const f=setup();f.state.failOn="audit_logs";
    expect(await changeStaffLifecycle(f.db,owner,reissue)).toEqual({kind:"unconfirmed"});
    expect(f.get("staff_invites","recruiter")).toBeUndefined();expect(f.get("staff_lifecycle_locks","recruiter")).toBeTruthy();
  });
});
describe("role replacement: suspend first, keep suspended, confirm provider",()=>{
  it("replaces one operational role only for enrolled suspended staff",async()=>{
    const f=setup(true);f.set("staff_profiles","recruiter",{...f.get("staff_profiles","recruiter"),active:true});
    expect(await changeStaffLifecycle(f.db,owner,role)).toEqual({kind:"denied"});expect(f.teams.updateMembership).not.toHaveBeenCalled();
    await setStaffStatus(f.db,owner,{action:"suspend",userId:"recruiter"});
    expect(await changeStaffLifecycle(f.db,owner,role)).toEqual({kind:"saved"});expect(f.member.roles).toEqual(["publisher"]);
    expect(f.users.deleteSessions).toHaveBeenCalled();expect(f.get("staff_profiles","recruiter")?.active).toBe(false);
    expect([...f.committed.values()].some(r=>r.action==="staff.role.recruiter.to.publisher")).toBe(true);
    expect(await setStaffStatus(f.db,owner,{action:"reactivate",userId:"recruiter"})).toBe("saved");
  });
  it("a lost membership update does not reactivate or release the lock",async()=>{
    const f=setup(true);f.teams.updateMembership.mockRejectedValueOnce(Error("provider lost response"));
    expect(await changeStaffLifecycle(f.db,owner,role)).toEqual({kind:"unconfirmed"});expect(f.get("staff_profiles","recruiter")?.active).toBe(false);expect(f.get("staff_lifecycle_locks","recruiter")).toBeTruthy();
  });
});

import {issueReservedStaffInvite} from "@/server/auth/staff-provisioning";
describe("initial staff reservation",()=>{
  function setupProvision(){
    const f=fixture(),users={list:vi.fn(async()=>({total:0,users:[]})),create:vi.fn(async({userId,email}:{userId:string;email:string})=>({$id:userId,email,status:true}))},teams={createMembership:vi.fn(async({teamId,userId,roles}:{teamId:string;userId:string;roles:string[]})=>({$id:"membership",teamId,userId,confirm:true,roles}))};
    const db={...f.db,users,teams} as unknown as ReturnType<typeof createRuntimeClient>;
    return {...f,db,users,teams};
  }
  const input={email:"new@example.invalid",name:"Synthetic Employee",role:"recruiter"} as const;
  it("reserves the immutable UID and inactive profile before creating Auth, returns only a confirmed code",async()=>{
    const f=setupProvision(),r=await issueReservedStaffInvite(f.db,owner,input),uid=r.code.split(".")[0],profile=f.get("staff_profiles",uid)!;
    expect(profile).toMatchObject({authUserId:uid,active:false,operatorEnrolled:false});
    const call=f.tables.createRow.mock.calls.findIndex(([p])=>p.tableId==="staff_profiles");
    expect(f.tables.createRow.mock.invocationCallOrder[call]).toBeLessThan(f.users.create.mock.invocationCallOrder[0]);
    expect(f.users.create).toHaveBeenCalledWith(expect.objectContaining({userId:uid,email:input.email}));
    const invite=f.get("staff_invites",uid)!;expect(matchesInvite(r.code,String(invite.codeHash),String(invite.expiresAt))).toBe(true);
    expect(f.get("staff_lifecycle_locks",uid)).toBeUndefined();
  });
  it("retains an inactive reserved profile and lock after provider failure; never issues an activation code",async()=>{
    const f=setupProvision();f.teams.createMembership.mockRejectedValueOnce(Error("provider timeout"));
    await expect(issueReservedStaffInvite(f.db,owner,input)).rejects.toThrow("Invite not confirmed");
    const uid=f.users.create.mock.calls[0][0].userId;
    expect(f.get("staff_profiles",uid)?.active).toBe(false);expect(f.get("staff_invites",uid)).toBeUndefined();expect(f.get("staff_lifecycle_locks",uid)).toBeTruthy();
    await expect(issueReservedStaffInvite(f.db,manager,input)).rejects.toThrow("Denied");
  });
});
