import {describe,it,expect,vi} from "vitest";
vi.mock("server-only",()=>({}));
vi.mock("@/server/auth/session",()=>({currentStaff:vi.fn()}));
import {fixture,manager} from "../helpers/recruitment-fixture";
import type {StaffIdentity} from "@/domains/identity/staff";
import type {createRuntimeClient} from "@/server/appwrite/clients";
import {directStaffInput,issueDirectStaffAccount} from "@/server/auth/staff-provisioning";
const owner:StaffIdentity={...manager,userId:"owner",roles:["owner"]};
const data=directStaffInput.parse({email:"staff@example.invalid",name:"Synthetic Staff",role:"recruiter",password:"Synthetic-password-123!"});
function setup(){
 const f=fixture();
 const users={list:vi.fn(async()=>({total:0,users:[]})),create:vi.fn(async({userId,email}:{userId:string;email:string})=>({$id:userId,email,status:true}))};
 const teams={createMembership:vi.fn(async({userId,teamId,roles}:{userId:string;teamId:string;roles:string[]})=>({$id:"member",userId,teamId,roles,confirm:true}))};
 return {...f,users,teams,db:{...f.db,users,teams} as unknown as ReturnType<typeof createRuntimeClient>};
}
describe("owner-managed direct staff signup",()=>{
 it("creates an active private profile only after confirmed Auth and role, no activation row",async()=>{
   const f=setup(),r=await issueDirectStaffAccount(f.db,owner,data);
   expect(r.kind).toBe("saved");if(r.kind!=="saved")throw Error("Not saved");
   expect(f.get("staff_profiles",r.userId)).toMatchObject({authUserId:r.userId,teamId:"team",active:true,operatorEnrolled:true,$permissions:[]});
   expect(f.get("staff_invites",r.userId)).toBeUndefined();
   expect(f.get("staff_lifecycle_locks",r.userId)).toBeUndefined();
   expect(f.users.create).toHaveBeenCalledWith(expect.objectContaining({email:data.email,password:data.password}));
   expect(f.teams.createMembership).toHaveBeenCalledWith({teamId:"team",userId:r.userId,roles:["recruiter"]});
 });
 it("denies owner-role injection, non-owner and existing email",async()=>{
   const f=setup();
   expect(directStaffInput.safeParse({...data,role:"owner"}).success).toBe(false);
   expect((await issueDirectStaffAccount(f.db,manager,data)).kind).toBe("denied");
   f.users.list.mockResolvedValue({total:1,users:[]} as never);
   expect((await issueDirectStaffAccount(f.db,owner,data)).kind).toBe("conflict");
   expect(f.users.create).not.toHaveBeenCalled();
 });
 it("leaves a failed membership inactive, not an active staff account",async()=>{
   const f=setup();f.teams.createMembership.mockRejectedValue(Error("provider unavailable"));
   expect((await issueDirectStaffAccount(f.db,owner,data)).kind).toBe("unconfirmed");
   const userId=f.users.create.mock.calls[0][0].userId;
   expect(f.get("staff_profiles",userId)).toMatchObject({active:false,operatorEnrolled:false});
   expect(f.get("staff_lifecycle_locks",userId)).toBeDefined();
 });
});
