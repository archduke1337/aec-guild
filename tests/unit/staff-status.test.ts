import {describe,it,expect,vi} from "vitest";
vi.mock("server-only",()=>({}));
vi.mock("@/server/auth/session",()=>({currentStaff:vi.fn()}));
import {fixture,manager} from "../helpers/recruitment-fixture";
import {manageableStaff,setStaffStatus} from "@/server/auth/staff-status";
import type {createRuntimeClient} from "@/server/appwrite/clients";
import type {StaffIdentity} from "@/domains/identity/staff";
const owner:StaffIdentity={...manager,userId:"owner",roles:["owner"]};
const membership={$id:"membership",userId:"recruiter",teamId:"team",confirm:true,roles:["recruiter"]};
function setup(){
  const f=fixture(),teams={listMemberships:vi.fn(async()=>({total:1,memberships:[membership]}))},users={get:vi.fn(async()=>({$id:"recruiter",status:true,emailVerification:false})),deleteSessions:vi.fn(async()=>({}))};
  const db={...f.db,teams,users} as unknown as ReturnType<typeof createRuntimeClient>;
  return {...f,db,teams,users};
}
describe("Owner-only staff lifecycle",()=>{
  it("cannot self-suspend, modify owners, or use foreign/unconfirmed membership",()=>{
    expect(manageableStaff(owner,"recruiter",membership)).toBe(true);
    expect(manageableStaff(manager,"recruiter",membership)).toBe(false);
    expect(manageableStaff(owner,"owner",{...membership,userId:"owner"})).toBe(false);
    expect(manageableStaff(owner,"recruiter",{...membership,roles:["owner","recruiter"]})).toBe(false);
    expect(manageableStaff(owner,"recruiter",{...membership,teamId:"other"})).toBe(false);
    expect(manageableStaff(owner,"recruiter",{...membership,confirm:false})).toBe(false);
  });
  it("suspends active access with audit and revokes sessions; refuses reactivation of pending invite",async()=>{
    const f=setup();
    expect(await setStaffStatus(f.db,manager,{userId:"recruiter",action:"suspend"})).toBe("denied");
    expect(await setStaffStatus(f.db,owner,{userId:"recruiter",action:"suspend"})).toBe("saved");
    expect(f.get("staff_profiles","recruiter")?.active).toBe(false);
    expect(f.users.deleteSessions).toHaveBeenCalledWith({userId:"recruiter"});
    expect(await setStaffStatus(f.db,owner,{userId:"recruiter",action:"reactivate"})).toBe("denied");
    f.set("staff_profiles","recruiter",{...f.get("staff_profiles","recruiter"),operatorEnrolled:true});
    expect(await setStaffStatus(f.db,owner,{userId:"recruiter",action:"reactivate"})).toBe("saved");
    expect(f.get("staff_profiles","recruiter")?.active).toBe(true);
  });
  it("revocation failure still locks workspace, reports partial outcome; audit write failure rolls back",async()=>{
    const f=setup();f.users.deleteSessions.mockRejectedValueOnce(Error("unavailable"));
    expect(await setStaffStatus(f.db,owner,{userId:"recruiter",action:"suspend"})).toBe("suspended-local");
    expect(f.get("staff_profiles","recruiter")?.active).toBe(false);
    f.set("staff_profiles","recruiter",{...f.get("staff_profiles","recruiter"),active:true});
    f.state.failOn="audit_logs";
    expect(await setStaffStatus(f.db,owner,{userId:"recruiter",action:"suspend"})).toBe("unconfirmed");
    expect(f.get("staff_profiles","recruiter")?.active).toBe(true);
  });
});
