import {describe,it,expect,vi} from "vitest";
vi.mock("server-only",()=>({}));
vi.mock("@/server/auth/session",()=>({currentStaff:vi.fn()}));
import {fixture,manager,recruiter,date} from "../helpers/recruitment-fixture";
import {inquiryInput,progressInquiry} from "@/server/governance/privacy";
const open={requestId:"request",current:"new",target:"in_progress",attested:true} as const;
const close={...open,current:"in_progress",target:"closed"} as const;
function setup(category="general",teamId="team"){
  const f=fixture();
  f.set("contact_inquiries","request",{teamId,name:"Synthetic",email:"synthetic@example.invalid",category,message:"Please respond.",status:"new",submissionKey:"synthetic", $createdAt:date});
  f.grant("request","contact_inquiry","contact_request_processing");
  return f;
}
describe("contact inquiry lifecycle",()=>{
 it("requires manager scope and keeps privacy withdrawal separate",async()=>{
   const f=setup("privacy_withdrawal");expect(await progressInquiry(f.db,manager,open)).toBe("denied");
   expect(await progressInquiry(f.db,recruiter,open)).toBe("denied");
   const other=setup("general","other");expect(await progressInquiry(other.db,manager,open)).toBe("denied");
   expect(inquiryInput.safeParse({...open,target:"closed"}).success).toBe(false);
 });
 it("supports audited monotonic follow-up, without sending messages",async()=>{
   const f=setup();
   expect(await progressInquiry(f.db,manager,open)).toBe("inquiry-updated");
   expect(f.get("contact_inquiries","request")?.status).toBe("in_progress");
   expect(await progressInquiry(f.db,manager,open)).toBe("denied");
   expect(await progressInquiry(f.db,manager,close)).toBe("inquiry-updated");
   expect(f.get("contact_inquiries","request")?.status).toBe("closed");
   expect([...f.committed.keys()].filter(k=>k.startsWith("audit_logs:"))).toHaveLength(2);
 });
 it("rolls back when audit fails; reconciles an uncertain acknowledgement",async()=>{
   const f=setup();f.state.failOn="audit_logs";
   expect(await progressInquiry(f.db,manager,open)).toBe("unconfirmed");
   expect(f.get("contact_inquiries","request")?.status).toBe("new");
   f.state.failOn="";f.state.ambiguous=true;
   expect(await progressInquiry(f.db,manager,open)).toBe("inquiry-updated");
 });
});
